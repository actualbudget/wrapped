import type {
  Transaction,
  Account,
  AccountBalance,
  BudgetAmount,
  BudgetType,
  Category,
} from '../types';
import {
  DatabaseError,
  FileValidationError,
  getErrorMessage,
  isFileApiError,
} from '../types/errors';
import { MAX_FILE_SIZE } from '../utils/constants';
import { getCurrencySymbolFromCode } from '../utils/currency';

/**
 * Reads an exported budget with Actual's own API (`@actual-app/api`, browser build). The
 * API runs Actual's budget engine in a web worker, so queries go through the same code as
 * the Actual app: merged categories and payees are resolved, split transactions are
 * handled, and budget figures come from Actual's own budget calculation.
 */

type ActualApi = typeof import('@actual-app/api');
type Engine = Awaited<ReturnType<ActualApi['init']>>;

let apiPromise: Promise<{ api: ActualApi; engine: Engine }> | null = null;
let budgetId: string | null = null; // The imported budget, while one is open

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/**
 * Start the API once. It is loaded on demand because it is large, and the first page does
 * not need it.
 */
function startApi(): Promise<{ api: ActualApi; engine: Engine }> {
  if (!apiPromise) {
    apiPromise = (async () => {
      const api = await import('@actual-app/api');
      const engine = await api.init({});
      // The API keeps imported budgets in the browser's storage. Remove any left behind by
      // an earlier visit (a closed tab never gets to tidy up), so nothing is kept.
      const leftovers = await api.getBudgets().catch(() => []);
      for (const budget of leftovers) {
        if (budget.id) {
          await engine.send('delete-budget', { id: budget.id }).catch(() => {});
        }
      }
      // Best effort: remove the open budget as the tab closes. If the browser does not give
      // it time to finish, the clean-up above catches it on the next visit.
      if (typeof window !== 'undefined') {
        window.addEventListener('pagehide', () => {
          void removeBudget();
        });
      }
      return { api, engine };
    })();
    apiPromise.catch(() => {
      apiPromise = null;
    });
  }
  return apiPromise;
}

/** The API with a budget open, or an error when `initialize()` has not been called */
async function openApi(): Promise<ActualApi> {
  if (!budgetId || !apiPromise) {
    throw new DatabaseError('Database not loaded. Call initialize() first.');
  }
  return (await apiPromise).api;
}

/** Run an ActualQL query and return its rows */
async function rows(
  api: ActualApi,
  query: Parameters<ActualApi['aqlQuery']>[0],
): Promise<Record<string, unknown>[]> {
  const result = (await api.aqlQuery(query)) as { data: Record<string, unknown>[] };
  return result.data;
}

/** Remove the open budget from the browser's storage */
async function removeBudget(): Promise<void> {
  if (!budgetId || !apiPromise) {
    return;
  }
  const id = budgetId;
  budgetId = null;
  const { engine } = await apiPromise;
  await engine.send('delete-budget', { id }).catch(() => {});
}

/** Turn the API's import failure into a message that says what to do about it */
function importError(error: unknown): Error {
  const message = getErrorMessage(error);
  if (message.includes('not-zip-file') || message.includes('invalid-zip-file')) {
    return new FileValidationError(
      'This file is not an Actual Budget export. Export your budget from Actual (Settings → Export data) and choose that .zip file.',
      error,
    );
  }
  if (message.includes('invalid-metadata-file')) {
    return new FileValidationError('metadata.json in the zip file could not be read', error);
  }
  if (message.includes('out-of-sync-migrations')) {
    return new DatabaseError(
      'This budget was exported from a newer version of Actual than this app supports yet.',
      error,
    );
  }
  return new DatabaseError(`Failed to open the budget: ${message}`, error);
}

/**
 * Open an exported budget (.zip). Must be called before any other function here.
 */
export async function initialize(file: File): Promise<void> {
  if (file.size > MAX_FILE_SIZE) {
    throw new FileValidationError(
      `File size (${(file.size / 1024 / 1024).toFixed(2)}MB) exceeds maximum allowed size (${MAX_FILE_SIZE / 1024 / 1024}MB)`,
    );
  }
  if (file.size === 0) {
    throw new FileValidationError('File is empty');
  }

  let api: ActualApi;
  try {
    ({ api } = await startApi());
    await removeBudget();
  } catch (error) {
    throw new DatabaseError(`Failed to start Actual: ${getErrorMessage(error)}`, error);
  }

  try {
    const contents = new Uint8Array(await file.arrayBuffer());
    const imported = await api.importBudget(contents, { type: 'actual', filename: file.name });
    budgetId = imported.id;
  } catch (error) {
    throw isFileApiError(error) ? error : importError(error);
  }
}

/**
 * Get accounts (closed ones included, deleted ones not)
 */
export async function getAccounts(): Promise<Account[]> {
  const api = await openApi();
  try {
    const accounts = await api.getAccounts();
    return accounts.map(account => ({
      id: account.id,
      name: account.name,
      offbudget: Boolean(account.offbudget),
    }));
  } catch (error) {
    throw new DatabaseError('Failed to get accounts', error);
  }
}

async function getCategoryGroups(api: ActualApi) {
  const groups = await rows(
    api,
    api.q('category_groups').withDead().select(['id', 'name', 'sort_order', 'tombstone']),
  );
  return groups.map(group => ({
    id: String(group.id),
    name: String(group.name),
    sortOrder: group.sort_order == null ? undefined : Number(group.sort_order),
    tombstone: Boolean(group.tombstone),
  }));
}

/**
 * Get category group sort orders (group name -> sort_order)
 */
export async function getCategoryGroupSortOrders(): Promise<Map<string, number>> {
  const api = await openApi();
  const sortOrders = new Map<string, number>();
  (await getCategoryGroups(api)).forEach(group => {
    if (!group.tombstone && group.sortOrder !== undefined) {
      sortOrders.set(group.name, group.sortOrder);
    }
  });
  return sortOrders;
}

/**
 * Get category group tombstone status (group name -> tombstone boolean)
 */
export async function getCategoryGroupTombstones(): Promise<Map<string, boolean>> {
  const api = await openApi();
  return new Map((await getCategoryGroups(api)).map(group => [group.name, group.tombstone]));
}

/**
 * Get categories, deleted ones included
 */
export async function getCategories(): Promise<Category[]> {
  const api = await openApi();
  try {
    const groupNames = new Map((await getCategoryGroups(api)).map(g => [g.id, g.name]));
    const categories = await rows(
      api,
      api.q('categories').withDead().select(['id', 'name', 'is_income', 'group', 'tombstone']),
    );
    return categories.map(category => ({
      id: String(category.id),
      name: String(category.name),
      group: category.group ? groupNames.get(String(category.group)) : undefined,
      is_income: Boolean(category.is_income),
      tombstone: Boolean(category.tombstone),
    }));
  } catch (error) {
    throw new DatabaseError('Failed to get categories', error);
  }
}

/**
 * Get all transactions for a year across all accounts. Split transactions come back as the
 * parent and its children (`parent_id` set on the children). Categories and payees that
 * were merged into another are already resolved to the one they were merged into; deleted
 * ones are kept and flagged, so they can be labelled.
 */
export async function getAllTransactionsForYear(year: number): Promise<Transaction[]> {
  const api = await openApi();
  try {
    const transactions = await rows(
      api,
      api
        .q('transactions')
        .withoutValidatedRefs()
        .options({ splits: 'all' })
        .filter({
          $and: [{ date: { $gte: `${year}-01-01` } }, { date: { $lte: `${year}-12-31` } }],
        })
        .select([
          'id',
          'account',
          'date',
          'amount',
          'payee',
          'payee.name',
          'payee.tombstone',
          'category',
          'category.name',
          'category.tombstone',
          'notes',
          'cleared',
          'reconciled',
          'parent_id',
          'schedule',
        ]),
    );
    // Transactions of deleted accounts are not part of the budget any more
    const accountIds = new Set((await getAccounts()).map(account => account.id));

    const text = (value: unknown) => (value ? String(value) : undefined);
    return transactions
      .filter(t => t.date && accountIds.has(String(t.account)))
      .map(t => ({
        id: String(t.id),
        account: String(t.account),
        date: String(t.date),
        amount: Number(t.amount),
        payee: text(t.payee),
        payee_name: t.payee && t['payee.name'] != null ? String(t['payee.name']) : undefined,
        payee_tombstone: Boolean(t['payee.tombstone']),
        notes: text(t.notes),
        category: text(t.category),
        category_name: text(t['category.name']),
        category_tombstone: Boolean(t['category.tombstone']),
        cleared: Boolean(t.cleared),
        reconciled: Boolean(t.reconciled),
        parent_id: text(t.parent_id),
        schedule: text(t.schedule),
      }));
  } catch (error) {
    throw new DatabaseError('Failed to get all transactions', error);
  }
}

/**
 * Get payees, deleted ones included
 */
export async function getPayees(): Promise<
  Array<{ id: string; name: string; tombstone?: boolean; transfer_acct?: string }>
> {
  const api = await openApi();
  try {
    const payees = await rows(
      api,
      api.q('payees').withDead().select(['id', 'name', 'tombstone', 'transfer_acct']),
    );
    return payees.map(payee => ({
      id: String(payee.id),
      name: String(payee.name),
      tombstone: Boolean(payee.tombstone),
      transfer_acct: payee.transfer_acct ? String(payee.transfer_acct) : undefined,
    }));
  } catch (error) {
    throw new DatabaseError('Failed to get payees', error);
  }
}

/**
 * Close the budget and stop the API. The imported copy is removed from the browser.
 */
export async function shutdown(): Promise<void> {
  if (!apiPromise) {
    return;
  }
  const starting = apiPromise;
  await removeBudget();
  apiPromise = null;
  const { api } = await starting;
  await api.shutdown();
}

/**
 * Close the open budget, removing the imported copy from the browser
 */
export async function clearBudget(): Promise<void> {
  await removeBudget();
}

/**
 * Which kind of budget the file uses. Actual stores this in the `budgetType` preference:
 * "rollover"/"envelope" for envelope budgeting (the default) and "report"/"tracking" for
 * tracking budgets.
 */
export async function getBudgetType(): Promise<BudgetType> {
  const api = await openApi();
  try {
    const preferences = (await api.getPreferences()) as Record<string, unknown>;
    const value = String(preferences.budgetType || '').toLowerCase();
    return value === 'report' || value === 'tracking' ? 'tracking' : 'envelope';
  } catch {
    return 'envelope';
  }
}

interface BudgetMonthCategory {
  id: string;
  budgeted: number;
  balance: number;
  carryover: boolean;
}

/**
 * One month of the budget as Actual itself works it out: what each spending category was
 * given, and what it had left at the end of the month. Empty for a month outside the budget.
 */
async function getBudgetMonthCategories(
  api: ActualApi,
  month: string,
): Promise<BudgetMonthCategory[]> {
  const months = await api.getBudgetMonths();
  if (!months.includes(month)) {
    return [];
  }
  const budget = await api.getBudgetMonth(month);
  return budget.categoryGroups
    .filter(group => !group.is_income)
    .flatMap(group => group.categories || [])
    .filter(category => !category.is_income)
    .map(category => ({
      id: String(category.id),
      budgeted: Number(category.budgeted || 0),
      balance: Number(category.balance || 0),
      carryover: Boolean(category.carryover),
    }));
}

/**
 * What each spending category was budgeted in each month of the year. The figures are
 * Actual's own, so they follow the budget type and already include the budgets of
 * categories that were merged in.
 */
export async function getBudgetedAmounts(year: number): Promise<BudgetAmount[]> {
  const api = await openApi();
  try {
    const result: BudgetAmount[] = [];
    for (let month = 1; month <= 12; month++) {
      const categories = await getBudgetMonthCategories(
        api,
        `${year}-${String(month).padStart(2, '0')}`,
      );
      categories.forEach(category => {
        // A zero budget still matters when it rolls over
        if (category.budgeted === 0 && !category.carryover) {
          return;
        }
        result.push({
          categoryId: category.id,
          month: MONTH_NAMES[month - 1],
          budgetedAmount: integerToAmount(category.budgeted),
          carryover: category.carryover,
        });
      });
    }
    return result;
  } catch (error) {
    // The page then shows "No budget data available"
    console.warn('Failed to fetch budget data:', error);
    return [];
  }
}

/**
 * What each category had left over (or, with rollover on, was overspent by) at the end of
 * the year before `year`, in currency units. This is the balance a category starts January
 * with, taken from Actual's own figures for the December before.
 */
export async function getBudgetCarryIn(year: number): Promise<Map<string, number>> {
  const api = await openApi();
  const carryIn = new Map<string, number>();
  try {
    const tracking = (await getBudgetType()) === 'tracking';
    const december = await getBudgetMonthCategories(api, `${year - 1}-12`);
    december.forEach(category => {
      // Envelope budgets always keep leftover money, and keep overspending only with
      // rollover on. Tracking budgets carry a balance over only with rollover on.
      const carries = category.carryover || (!tracking && category.balance > 0);
      if (carries && category.balance !== 0) {
        carryIn.set(category.id, integerToAmount(category.balance));
      }
    });
  } catch (error) {
    console.warn('Failed to work out budget balances carried in:', error);
    return new Map();
  }
  return carryIn;
}

/**
 * Years that have any transactions, newest first
 */
export async function getAvailableYears(): Promise<number[]> {
  const api = await openApi();
  try {
    const years = await rows(
      api,
      api
        .q('transactions')
        .groupBy({ $year: '$date' })
        .select({ year: { $year: '$date' } }),
    );
    return years
      .map(row => Number(row.year))
      .filter(year => year > 1900)
      .sort((a, b) => b - a);
  } catch {
    return [];
  }
}

/**
 * Balance of every account at the start and end of a year, in currency units. These are
 * plain balances, the same figures Actual's own net worth report shows.
 *
 * `addedBalance` is the part of the year's change that came from starting balances dated
 * inside the year, i.e. accounts added to the budget part-way through. It cannot be known
 * whether such an account is new money (a loan just taken out) or money that already
 * existed (a pension only now being tracked), so it is reported separately, not guessed at.
 */
export async function getAccountBalances(year: number): Promise<AccountBalance[]> {
  const api = await openApi();
  try {
    const start = `${year}-01-01`;
    const end = `${year}-12-31`;
    const totalByAccount = async (filter: Record<string, unknown>) => {
      const totals = await rows(
        api,
        api
          .q('transactions')
          .filter(filter)
          .groupBy('account')
          .select(['account', { total: { $sum: '$amount' } }]),
      );
      return new Map(totals.map(row => [String(row.account), Number(row.total || 0)]));
    };

    const opening = await totalByAccount({ date: { $lt: start } });
    const closing = await totalByAccount({ date: { $lte: end } });
    const added = await totalByAccount({
      $and: [
        { date: { $gte: start } },
        { date: { $lte: end } },
        { $or: [{ starting_balance_flag: true }, { 'payee.name': { $like: 'starting balance' } }] },
      ],
    });

    const accounts = await rows(
      api,
      api.q('accounts').select(['id', 'name', 'offbudget', 'closed', 'sort_order']),
    );
    return accounts
      .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0))
      .map(account => {
        const id = String(account.id);
        return {
          accountId: id,
          accountName: String(account.name),
          offbudget: Boolean(account.offbudget),
          closed: Boolean(account.closed),
          opening: integerToAmount(opening.get(id) || 0),
          closing: integerToAmount(closing.get(id) || 0),
          addedBalance: integerToAmount(added.get(id) || 0),
        };
      });
  } catch (error) {
    console.warn('Failed to fetch account balances:', error);
    return [];
  }
}

/**
 * Currency symbol for the budget's `defaultCurrencyCode` preference ("$" when unset)
 */
export async function getCurrencySymbol(): Promise<string> {
  const api = await openApi();
  try {
    const preferences = (await api.getPreferences()) as Record<string, unknown>;
    const code = String(preferences.defaultCurrencyCode || '').trim();
    return getCurrencySymbolFromCode(code || null);
  } catch (error) {
    console.warn('Failed to fetch currency symbol from preferences, defaulting to $:', error);
    return '$';
  }
}

/**
 * Utility functions for amount conversion
 */
export function integerToAmount(amount: number): number {
  return amount / 100;
}

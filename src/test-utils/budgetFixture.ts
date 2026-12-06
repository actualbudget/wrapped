import {
  getAccounts,
  getAllTransactionsForYear,
  getBudgetCarryIn,
  getBudgetedAmounts,
  getBudgetType,
  getCategories,
  getPayees,
  initialize,
  shutdown,
} from '../services/fileApi';
import type { BudgetComparisonData, BudgetType } from '../types';
import { transformToWrappedData } from '../utils/dataTransform';

/**
 * Builds small but real Actual budgets for tests, by driving Actual's own API the way a
 * person would use the app (add accounts and categories, enter transactions, set budgets,
 * merge a category), then exporting the result. It needs a real browser, so it is run from
 * the Playwright tests in `e2e/budgets.spec.ts`, which load this module in the page.
 */

export interface BudgetFixture {
  /** Left out for a budget that never recorded its type */
  budgetType?: 'envelope' | 'tracking';
  accounts: Array<{ id: string; name: string; offbudget?: boolean }>;
  groups: Array<{ id: string; name: string; isIncome?: boolean }>;
  categories: Array<{ id: string; name: string; group: string; isIncome?: boolean }>;
  transactions: Array<{
    account: string;
    date: string; // yyyy-MM-dd
    amount: number; // In currency units; negative is spending
    category?: string;
    payee?: string;
    /** Makes this a split transaction; the parts must add up to `amount` */
    split?: Array<{ amount: number; category: string }>;
  }>;
  budgets: Array<{
    month: string; // yyyy-MM
    category: string;
    amount: number; // In currency units
    carryover?: boolean;
    /** Set the amount while the budget is switched to this type, leaving a stray row */
    whileType?: 'envelope' | 'tracking';
  }>;
  /** Categories deleted after everything else, optionally merged into another */
  deletions?: Array<{ category: string; mergeInto?: string }>;
}

const cents = (amount: number) => Math.round(amount * 100);

/** Create the budget in Actual and return its export, as a person would download it */
export async function buildBudgetFile(fixture: BudgetFixture): Promise<File> {
  const api = await import('@actual-app/api');
  await api.init({});
  let contents: Uint8Array;
  const categoryIds = new Map<string, string>();
  const categoryId = (id?: string) => (id ? categoryIds.get(id) : undefined);
  try {
    await api.runImport(`fixture-${Date.now()}`, async () => {
      const setType = (type?: 'envelope' | 'tracking') =>
        type ? api.setPreference('budgetType', type) : Promise.resolve();
      await setType(fixture.budgetType);

      const accountIds = new Map<string, string>();
      for (const account of fixture.accounts) {
        const id = await api.createAccount({
          name: account.name,
          offbudget: Boolean(account.offbudget),
        });
        accountIds.set(account.id, id);
      }
      const groupIds = new Map<string, string>();
      for (const group of fixture.groups) {
        const id = await api.createCategoryGroup({
          name: group.name,
          is_income: Boolean(group.isIncome),
        });
        groupIds.set(group.id, id);
      }
      for (const category of fixture.categories) {
        const id = await api.createCategory({
          name: category.name,
          group_id: groupIds.get(category.group)!,
          is_income: Boolean(category.isIncome),
        });
        categoryIds.set(category.id, id);
      }

      for (const [account, id] of accountIds) {
        const transactions = fixture.transactions
          .filter(transaction => transaction.account === account)
          .map(transaction => ({
            date: transaction.date,
            amount: cents(transaction.amount),
            category: categoryId(transaction.category),
            payee_name: transaction.payee,
            subtransactions: transaction.split?.map(part => ({
              amount: cents(part.amount),
              category: categoryId(part.category),
            })),
          }));
        if (transactions.length > 0) {
          await api.addTransactions(id, transactions);
        }
      }

      for (const budget of fixture.budgets) {
        const id = categoryId(budget.category)!;
        await setType(budget.whileType);
        await api.setBudgetAmount(budget.month, id, cents(budget.amount));
        // Actual applies a change of rollover to that month and every month after it
        if (budget.carryover !== undefined) {
          await api.setBudgetCarryover(budget.month, id, budget.carryover);
        }
        if (budget.whileType) {
          await setType(fixture.budgetType ?? 'envelope');
        }
      }
    });
    // Deleting happens once the budget is open, as it would in the app: a merge moves the
    // old category's budgets across month by month, and the months only exist by then
    for (const deletion of fixture.deletions || []) {
      await api.deleteCategory(categoryId(deletion.category)!, categoryId(deletion.mergeInto));
    }
    contents = await api.exportBudget();
  } finally {
    await api.shutdown();
  }
  return new File([contents as BlobPart], 'test-budget.zip', { type: 'application/zip' });
}

export interface LoadedBudgetPage {
  budgetType: BudgetType;
  /** Category name -> balance brought into the year */
  carryIn: Record<string, number>;
  comparison: BudgetComparisonData;
  /** Spending category name -> amount spent in the year */
  spending: Record<string, number>;
}

/**
 * Run a fixture through the same steps the app runs: open the export, read the budget and
 * what was carried in, and build the budget page data.
 */
export async function loadBudgetPage(fixture: BudgetFixture, year = 2026) {
  await initialize(await buildBudgetFile(fixture));
  try {
    const budgetType = await getBudgetType();
    const budgetCarryIn = await getBudgetCarryIn(year);
    const categories = await getCategories();
    const data = transformToWrappedData(
      await getAllTransactionsForYear(year),
      categories,
      await getPayees(),
      await getAccounts(),
      year,
      false,
      true,
      false,
      '$',
      await getBudgetedAmounts(year),
      new Map(),
      new Map(),
      true,
      { budgetCarryIn, budgetType },
    );
    const names = new Map(categories.map(category => [category.id, category.name]));
    const carryIn: Record<string, number> = {};
    budgetCarryIn.forEach((amount, id) => {
      carryIn[names.get(id) || id] = amount;
    });
    const loaded: LoadedBudgetPage = {
      budgetType,
      carryIn,
      comparison: data.budgetComparison!,
      spending: Object.fromEntries(data.topCategories.map(c => [c.categoryName, c.amount])),
    };
    return loaded;
  } finally {
    await shutdown();
  }
}

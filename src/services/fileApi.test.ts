import { describe, it, expect, vi, beforeEach } from 'vitest';

import { isDatabaseError, isFileValidationError } from '../types/errors';
import { MAX_FILE_SIZE } from '../utils/constants';
import {
  initialize,
  getAccounts,
  getCategories,
  getPayees,
  getAllTransactionsForYear,
  getCategoryGroupSortOrders,
  getCategoryGroupTombstones,
  getAccountBalances,
  getAvailableYears,
  getBudgetCarryIn,
  getBudgetedAmounts,
  getBudgetType,
  getCurrencySymbol,
  shutdown,
  clearBudget,
  integerToAmount,
} from './fileApi';

/**
 * These tests replace `@actual-app/api` with a fake, to check how its answers are turned
 * into the app's own shapes. The real API is exercised against whole budgets in
 * `e2e/budgets.spec.ts`, since it needs a browser.
 */

type Row = Record<string, unknown>;

interface FakeQuery {
  table: string;
  filters: Row[];
  dead: boolean;
  rawRefs: boolean;
  splits?: string;
}

const fake = vi.hoisted(() => ({
  /** Rows returned for a query, chosen by the test */
  answer: (_query: unknown): unknown[] => [],
  preferences: {} as Record<string, unknown>,
  budgetMonths: [] as string[],
  budgetMonth: (_month: string): unknown => ({ categoryGroups: [] }),
  leftovers: [] as Array<{ id: string }>,
  accounts: [] as unknown[],
  init: vi.fn(),
  send: vi.fn(),
  importBudget: vi.fn(),
  shutdown: vi.fn(),
}));

vi.mock('@actual-app/api', () => {
  const q = (table: string) => {
    const query = {
      table,
      filters: [] as unknown[],
      dead: false,
      rawRefs: false,
      splits: undefined as string | undefined,
      withDead: () => ((query.dead = true), query),
      withoutValidatedRefs: () => ((query.rawRefs = true), query),
      options: (options: { splits?: string }) => ((query.splits = options.splits), query),
      filter: (filter: unknown) => (query.filters.push(filter), query),
      select: () => query,
      groupBy: () => query,
    };
    return query;
  };
  return {
    q,
    init: fake.init,
    shutdown: fake.shutdown,
    importBudget: fake.importBudget,
    getBudgets: async () => fake.leftovers,
    getAccounts: async () => fake.accounts,
    getPreferences: async () => fake.preferences,
    getBudgetMonths: async () => fake.budgetMonths,
    getBudgetMonth: async (month: string) => fake.budgetMonth(month),
    aqlQuery: async (query: unknown) => ({ data: fake.answer(query) }),
  };
});

const budgetFile = (): File => {
  const file = new File(['budget'], 'budget.zip', { type: 'application/zip' });
  file.arrayBuffer = vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3]).buffer);
  return file;
};

/** Answer queries by table name */
const answerByTable = (tables: Record<string, Row[] | ((query: FakeQuery) => Row[])>) => {
  fake.answer = query => {
    const asked = query as FakeQuery;
    const rows = tables[asked.table] ?? [];
    return typeof rows === 'function' ? rows(asked) : rows;
  };
};

const month = (categories: Row[], incomeCategories: Row[] = []) => ({
  categoryGroups: [
    { id: 'living', is_income: false, categories },
    { id: 'income', is_income: true, categories: incomeCategories },
  ],
});

describe('fileApi', () => {
  beforeEach(async () => {
    await shutdown();
    vi.clearAllMocks();
    fake.answer = () => [];
    fake.preferences = {};
    fake.budgetMonths = [];
    fake.budgetMonth = () => ({ categoryGroups: [] });
    fake.leftovers = [];
    fake.accounts = [];
    fake.init.mockResolvedValue({ send: fake.send });
    fake.send.mockResolvedValue('ok');
    fake.importBudget.mockResolvedValue({ id: 'budget-1' });
    fake.shutdown.mockResolvedValue(undefined);
  });

  describe('integerToAmount', () => {
    it('converts cents to currency units', () => {
      expect(integerToAmount(12345)).toBe(123.45);
      expect(integerToAmount(-50)).toBe(-0.5);
      expect(integerToAmount(0)).toBe(0);
    });
  });

  describe('initialize', () => {
    it('hands the file to Actual as an Actual export', async () => {
      await initialize(budgetFile());

      expect(fake.init).toHaveBeenCalledTimes(1);
      expect(fake.importBudget).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]), {
        type: 'actual',
        filename: 'budget.zip',
      });
    });

    it('rejects a file that is too large or empty before starting Actual', async () => {
      const large = budgetFile();
      Object.defineProperty(large, 'size', { value: MAX_FILE_SIZE + 1 });
      await expect(initialize(large)).rejects.toSatisfy(isFileValidationError);

      const empty = new File([], 'empty.zip');
      await expect(initialize(empty)).rejects.toThrow('File is empty');
      expect(fake.init).not.toHaveBeenCalled();
    });

    it('says so when the file is not an Actual export', async () => {
      fake.importBudget.mockRejectedValue(new Error('Error importing budget: not-zip-file'));

      const error = await initialize(budgetFile()).catch(e => e);
      expect(isFileValidationError(error)).toBe(true);
      expect(error.message).toContain('not an Actual Budget export');
    });

    it('says so when the budget comes from a newer Actual', async () => {
      fake.importBudget.mockRejectedValue(
        new Error('Error importing budget: out-of-sync-migrations'),
      );

      const error = await initialize(budgetFile()).catch(e => e);
      expect(isDatabaseError(error)).toBe(true);
      expect(error.message).toContain('newer version of Actual');
    });

    it('reports any other failure with its cause', async () => {
      fake.importBudget.mockRejectedValue(new Error('disk full'));

      await expect(initialize(budgetFile())).rejects.toThrow(
        'Failed to open the budget: disk full',
      );
    });

    it('removes budgets left in the browser by an earlier visit', async () => {
      fake.leftovers = [{ id: 'old-1' }, { id: 'old-2' }];

      await initialize(budgetFile());

      expect(fake.send).toHaveBeenCalledWith('delete-budget', { id: 'old-1' });
      expect(fake.send).toHaveBeenCalledWith('delete-budget', { id: 'old-2' });
    });

    it('removes the previous budget when another file is opened', async () => {
      await initialize(budgetFile());
      fake.importBudget.mockResolvedValue({ id: 'budget-2' });
      await initialize(budgetFile());

      expect(fake.init).toHaveBeenCalledTimes(1);
      expect(fake.send).toHaveBeenCalledWith('delete-budget', { id: 'budget-1' });
    });
  });

  describe('before a budget is open', () => {
    it('every query fails with a database error', async () => {
      await expect(getAccounts()).rejects.toSatisfy(isDatabaseError);
      await expect(getCategories()).rejects.toSatisfy(isDatabaseError);
      await expect(getAllTransactionsForYear(2026)).rejects.toSatisfy(isDatabaseError);
      await expect(getBudgetedAmounts(2026)).rejects.toSatisfy(isDatabaseError);
    });

    it('fails again once the budget has been cleared', async () => {
      await initialize(budgetFile());
      await clearBudget();

      expect(fake.send).toHaveBeenCalledWith('delete-budget', { id: 'budget-1' });
      await expect(getAccounts()).rejects.toThrow('Database not loaded');
    });
  });

  describe('shutdown', () => {
    it('removes the budget from the browser and stops Actual', async () => {
      await initialize(budgetFile());
      await shutdown();

      expect(fake.send).toHaveBeenCalledWith('delete-budget', { id: 'budget-1' });
      expect(fake.shutdown).toHaveBeenCalledTimes(1);
    });

    it('does nothing when Actual was never started', async () => {
      await shutdown();
      expect(fake.shutdown).not.toHaveBeenCalled();
    });
  });

  describe('with a budget open', () => {
    beforeEach(async () => {
      await initialize(budgetFile());
    });

    it('getAccounts keeps the id, name and whether it is off-budget', async () => {
      fake.accounts = [
        { id: 'a1', name: 'Checking', offbudget: false, closed: false },
        { id: 'a2', name: 'Pension', offbudget: true, closed: true },
      ];

      expect(await getAccounts()).toEqual([
        { id: 'a1', name: 'Checking', offbudget: false },
        { id: 'a2', name: 'Pension', offbudget: true },
      ]);
    });

    it('getCategories includes deleted categories and names their group', async () => {
      let categoriesQuery: FakeQuery | undefined;
      answerByTable({
        category_groups: [
          { id: 'g1', name: 'Living', sort_order: 1, tombstone: false },
          { id: 'g2', name: 'Old', sort_order: 2, tombstone: true },
        ],
        categories: query => {
          categoriesQuery = query;
          return [
            { id: 'c1', name: 'Food', is_income: false, group: 'g1', tombstone: false },
            { id: 'c2', name: 'Pets', is_income: false, group: 'g2', tombstone: true },
            { id: 'c3', name: 'Salary', is_income: true, group: null, tombstone: false },
          ];
        },
      });

      expect(await getCategories()).toEqual([
        { id: 'c1', name: 'Food', group: 'Living', is_income: false, tombstone: false },
        { id: 'c2', name: 'Pets', group: 'Old', is_income: false, tombstone: true },
        { id: 'c3', name: 'Salary', group: undefined, is_income: true, tombstone: false },
      ]);
      expect(categoriesQuery?.dead).toBe(true);
    });

    it('reads group sort orders (live groups) and tombstones (all groups)', async () => {
      answerByTable({
        category_groups: [
          { id: 'g1', name: 'Living', sort_order: 16384, tombstone: false },
          { id: 'g2', name: 'Old', sort_order: 2, tombstone: true },
        ],
      });

      expect(await getCategoryGroupSortOrders()).toEqual(new Map([['Living', 16384]]));
      expect(await getCategoryGroupTombstones()).toEqual(
        new Map([
          ['Living', false],
          ['Old', true],
        ]),
      );
    });

    it('getPayees includes deleted payees and transfer accounts', async () => {
      answerByTable({
        payees: [
          { id: 'p1', name: 'Shop', tombstone: false, transfer_acct: null },
          { id: 'p2', name: '', tombstone: true, transfer_acct: 'a2' },
        ],
      });

      expect(await getPayees()).toEqual([
        { id: 'p1', name: 'Shop', tombstone: false, transfer_acct: undefined },
        { id: 'p2', name: '', tombstone: true, transfer_acct: 'a2' },
      ]);
    });

    describe('getAllTransactionsForYear', () => {
      it('asks for the year, with split parts and deleted categories kept', async () => {
        let asked: FakeQuery | undefined;
        answerByTable({
          transactions: query => {
            asked = query;
            return [];
          },
        });

        await getAllTransactionsForYear(2026);

        expect(asked?.filters).toEqual([
          { $and: [{ date: { $gte: '2026-01-01' } }, { date: { $lte: '2026-12-31' } }] },
        ]);
        expect(asked?.splits).toBe('all');
        expect(asked?.rawRefs).toBe(true);
      });

      it('turns rows into transactions', async () => {
        fake.accounts = [{ id: 'a1', name: 'Checking', offbudget: false }];
        answerByTable({
          transactions: [
            {
              id: 't1',
              account: 'a1',
              date: '2026-03-04',
              amount: -1250,
              payee: 'p1',
              'payee.name': 'Shop',
              'payee.tombstone': false,
              category: 'c1',
              'category.name': 'Food',
              'category.tombstone': true,
              notes: 'weekly shop',
              cleared: true,
              reconciled: false,
              parent_id: 't0',
              schedule: 's1',
            },
            {
              id: 't2',
              account: 'a1',
              date: '2026-03-05',
              amount: 500,
              payee: null,
              'payee.name': null,
              'payee.tombstone': null,
              category: null,
              'category.name': null,
              'category.tombstone': null,
              notes: null,
              cleared: false,
              reconciled: false,
              parent_id: null,
              schedule: null,
            },
          ],
        });

        expect(await getAllTransactionsForYear(2026)).toEqual([
          {
            id: 't1',
            account: 'a1',
            date: '2026-03-04',
            amount: -1250,
            payee: 'p1',
            payee_name: 'Shop',
            payee_tombstone: false,
            notes: 'weekly shop',
            category: 'c1',
            category_name: 'Food',
            category_tombstone: true,
            cleared: true,
            reconciled: false,
            parent_id: 't0',
            schedule: 's1',
          },
          {
            id: 't2',
            account: 'a1',
            date: '2026-03-05',
            amount: 500,
            payee: undefined,
            payee_name: undefined,
            payee_tombstone: false,
            notes: undefined,
            category: undefined,
            category_name: undefined,
            category_tombstone: false,
            cleared: false,
            reconciled: false,
            parent_id: undefined,
            schedule: undefined,
          },
        ]);
      });

      it('leaves out transactions of deleted accounts', async () => {
        fake.accounts = [{ id: 'a1', name: 'Checking', offbudget: false }];
        answerByTable({
          transactions: [
            { id: 't1', account: 'a1', date: '2026-01-01', amount: -100 },
            { id: 't2', account: 'gone', date: '2026-01-02', amount: -200 },
          ],
        });

        const transactions = await getAllTransactionsForYear(2026);
        expect(transactions.map(t => t.id)).toEqual(['t1']);
      });
    });

    it('getAvailableYears lists years newest first', async () => {
      answerByTable({ transactions: [{ year: '2024' }, { year: '2026' }, { year: '2025' }] });

      expect(await getAvailableYears()).toEqual([2026, 2025, 2024]);
    });

    describe('getBudgetType', () => {
      it.each([
        ['report', 'tracking'],
        ['tracking', 'tracking'],
        ['rollover', 'envelope'],
        ['envelope', 'envelope'],
        [undefined, 'envelope'],
      ])('reads %s as %s', async (value, expected) => {
        fake.preferences = { budgetType: value };
        expect(await getBudgetType()).toBe(expected);
      });
    });

    describe('getCurrencySymbol', () => {
      it("uses the budget's currency, or $ when none is set", async () => {
        fake.preferences = { defaultCurrencyCode: 'GBP' };
        expect(await getCurrencySymbol()).toBe('£');

        fake.preferences = { defaultCurrencyCode: '' };
        expect(await getCurrencySymbol()).toBe('$');
      });
    });

    describe('getBudgetedAmounts', () => {
      it("takes each month's budgets from Actual, leaving out income and empty budgets", async () => {
        fake.budgetMonths = ['2026-01', '2026-02'];
        fake.budgetMonth = asked =>
          asked === '2026-01'
            ? month(
                [
                  { id: 'food', budgeted: 30000, balance: 0, carryover: false },
                  { id: 'fun', budgeted: 0, balance: 0, carryover: false },
                  { id: 'car', budgeted: 0, balance: -500, carryover: true },
                ],
                [{ id: 'salary', is_income: true, budgeted: 500000 }],
              )
            : month([{ id: 'food', budgeted: 25050, balance: 0, carryover: false }]);

        expect(await getBudgetedAmounts(2026)).toEqual([
          { categoryId: 'food', month: 'January', budgetedAmount: 300, carryover: false },
          // A zero budget still matters when it rolls over
          { categoryId: 'car', month: 'January', budgetedAmount: 0, carryover: true },
          { categoryId: 'food', month: 'February', budgetedAmount: 250.5, carryover: false },
        ]);
      });

      it('is empty for a year the budget does not cover', async () => {
        fake.budgetMonths = ['2026-01'];
        const getBudgetMonth = vi.fn();
        fake.budgetMonth = getBudgetMonth;

        expect(await getBudgetedAmounts(2024)).toEqual([]);
        expect(getBudgetMonth).not.toHaveBeenCalled();
      });
    });

    describe('getBudgetCarryIn', () => {
      const december = month([
        { id: 'food', budgeted: 0, balance: 4000, carryover: false },
        { id: 'fun', budgeted: 0, balance: -5000, carryover: false },
        { id: 'car', budgeted: 0, balance: -5000, carryover: true },
        { id: 'trip', budgeted: 0, balance: 15000, carryover: true },
        { id: 'spent', budgeted: 0, balance: 0, carryover: true },
      ]);

      beforeEach(() => {
        fake.budgetMonths = ['2025-12', '2026-01'];
        fake.budgetMonth = asked => (asked === '2025-12' ? december : month([]));
      });

      it('envelope: keeps leftover money, and overspending only with rollover on', async () => {
        fake.preferences = { budgetType: 'envelope' };

        expect(await getBudgetCarryIn(2026)).toEqual(
          new Map([
            ['food', 40],
            ['car', -50],
            ['trip', 150],
          ]),
        );
      });

      it('tracking: carries a balance only with rollover on', async () => {
        fake.preferences = { budgetType: 'tracking' };

        expect(await getBudgetCarryIn(2026)).toEqual(
          new Map([
            ['car', -50],
            ['trip', 150],
          ]),
        );
      });

      it('is empty when the budget did not exist the December before', async () => {
        expect(await getBudgetCarryIn(2025)).toEqual(new Map());
      });
    });

    describe('getAccountBalances', () => {
      it('gives each account its balance at the start and end of the year', async () => {
        answerByTable({
          accounts: [
            { id: 'a2', name: 'Loan', offbudget: true, closed: true, sort_order: 2 },
            { id: 'a1', name: 'Checking', offbudget: false, closed: false, sort_order: 1 },
          ],
          transactions: query => {
            const filter = JSON.stringify(query.filters[0]);
            if (filter.includes('starting_balance_flag')) {
              return [{ account: 'a2', total: -500000 }];
            }
            if (filter.includes('$lt"')) {
              return [{ account: 'a1', total: 100000 }];
            }
            return [
              { account: 'a1', total: 150050 },
              { account: 'a2', total: -450000 },
            ];
          },
        });

        expect(await getAccountBalances(2026)).toEqual([
          {
            accountId: 'a1',
            accountName: 'Checking',
            offbudget: false,
            closed: false,
            opening: 1000,
            closing: 1500.5,
            addedBalance: 0,
          },
          {
            accountId: 'a2',
            accountName: 'Loan',
            offbudget: true,
            closed: true,
            opening: 0,
            closing: -4500,
            addedBalance: -5000,
          },
        ]);
      });

      it('is empty when the balances cannot be read', async () => {
        fake.answer = () => {
          throw new Error('no such table');
        };
        vi.spyOn(console, 'warn').mockImplementation(() => {});

        expect(await getAccountBalances(2026)).toEqual([]);
      });
    });
  });
});

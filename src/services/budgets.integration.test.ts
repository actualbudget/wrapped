import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildBudgetFile, loadSqlJs, type BudgetFixture } from '../test-utils/budgetFixture';
import { transformToWrappedData } from '../utils/dataTransform';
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
} from './fileApi';

// The app loads sql.js's WebAssembly from a URL. Under Node it has to come from disk.
vi.mock('sql.js', () => ({ default: () => loadSqlJs() }));

/**
 * Whole budgets, built as real Actual databases, run through the same steps the app runs:
 * open the export, read the budget and what was carried in, and build the budget page data.
 * The expected figures are worked out by hand in the comments.
 */

const accounts = [
  { id: 'checking', name: 'Checking' },
  { id: 'investments', name: 'Investments', offbudget: true },
];
const groups = [
  { id: 'living', name: 'Living' },
  { id: 'income', name: 'Income', isIncome: true },
];
const categories = [
  { id: 'food', name: 'Food', group: 'living' },
  { id: 'fun', name: 'Fun', group: 'living' },
  { id: 'car', name: 'Car', group: 'living' },
  { id: 'trip', name: 'Trip', group: 'living' },
  { id: 'salary', name: 'Salary', group: 'income', isIncome: true },
];

// The same money moves in every budget below; only how it was budgeted differs
const transactions: BudgetFixture['transactions'] = [
  // 2025
  { id: 'n1', account: 'checking', date: '2025-11-10', amount: -250, category: 'food' },
  // A split: only the children carry categories, and the parent must not be counted again
  { id: 'd0', account: 'checking', date: '2025-12-05', amount: -310, isParent: true },
  {
    id: 'd1',
    account: 'checking',
    date: '2025-12-05',
    amount: -300,
    category: 'food',
    parentId: 'd0',
  },
  {
    id: 'd2',
    account: 'checking',
    date: '2025-12-05',
    amount: -10,
    category: 'food',
    parentId: 'd0',
  },
  { id: 'd3', account: 'checking', date: '2025-12-12', amount: -150, category: 'fun' },
  { id: 'd4', account: 'checking', date: '2025-12-15', amount: -150, category: 'car' },
  { id: 'd5', account: 'checking', date: '2025-12-20', amount: -50, category: 'trip' },
  // Off-budget accounts never count against a budget
  { id: 'd6', account: 'investments', date: '2025-12-21', amount: -999, category: 'food' },
  // 2026
  { id: 'j1', account: 'checking', date: '2026-01-08', amount: -320, category: 'food' },
  { id: 'j2', account: 'checking', date: '2026-01-25', amount: 5000, category: 'salary' },
  { id: 'f1', account: 'checking', date: '2026-02-08', amount: -100, category: 'food' },
];

const budgetRows = (table: 'zero_budgets' | 'reflect_budgets'): BudgetFixture['budgets'] => [
  { table, month: '2025-11', category: 'food', amount: 300 },
  { table, month: '2025-12', category: 'food', amount: 300 },
  { table, month: '2025-12', category: 'fun', amount: 100 },
  { table, month: '2025-12', category: 'car', amount: 100, carryover: true },
  { table, month: '2025-12', category: 'trip', amount: 200, carryover: true },
  { table, month: '2026-01', category: 'food', amount: 300 },
  { table, month: '2026-01', category: 'fun', amount: 100 },
  { table, month: '2026-01', category: 'car', amount: 100 },
  { table, month: '2026-01', category: 'trip', amount: 100, carryover: true },
  // Actual stores a row for income categories too; it is not a spending budget
  { table, month: '2026-01', category: 'salary', amount: 5000 },
  { table, month: '2026-02', category: 'food', amount: 300 },
];

async function loadBudgetPage(fixture: BudgetFixture, year = 2026) {
  await initialize(await buildBudgetFile(fixture));
  const budgetType = await getBudgetType();
  const budgetCarryIn = await getBudgetCarryIn(year);
  const data = transformToWrappedData(
    await getAllTransactionsForYear(year),
    await getCategories(),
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
  const comparison = data.budgetComparison!;
  const category = (name: string) => {
    const found = comparison.categoryBudgets.find(c => c.categoryName === name);
    if (!found) throw new Error(`No budget for ${name}`);
    const month = (monthName: string) => found.monthlyBudgets.find(m => m.month === monthName)!;
    return { ...found, january: month('January'), february: month('February') };
  };
  return { budgetType, budgetCarryIn, comparison, category };
}

describe('whole budgets through the budget page', () => {
  afterEach(async () => {
    await shutdown();
  });

  describe('envelope budget', () => {
    const fixture: BudgetFixture = {
      budgetType: 'rollover',
      accounts,
      groups,
      categories,
      transactions,
      // Rows in the tracking table are leftovers from another mode and must be ignored
      budgets: [
        ...budgetRows('zero_budgets'),
        { table: 'reflect_budgets', month: '2026-01', category: 'food', amount: 9999 },
      ],
    };

    it('brings in what each category had left at the end of last year', async () => {
      const { budgetType, budgetCarryIn } = await loadBudgetPage(fixture);

      expect(budgetType).toBe('envelope');
      // Food: Nov 300 - 250 = 50 left, Dec 50 + 300 - 310 = 40 left
      expect(budgetCarryIn.get('food')).toBe(40);
      // Fun overspent by 50 without rollover, so it starts again from nothing
      expect(budgetCarryIn.get('fun') || 0).toBe(0);
      // Car overspent by 50 with rollover on, so the debt follows it
      expect(budgetCarryIn.get('car')).toBe(-50);
      // Trip: 200 - 50 = 150 left
      expect(budgetCarryIn.get('trip')).toBe(150);
    });

    it('rolls balances through the months of the year', async () => {
      const { category, comparison } = await loadBudgetPage(fixture);

      const food = category('Food');
      expect(food.carryIn).toBe(40);
      expect(food.january).toMatchObject({
        budgetedAmount: 300,
        actualAmount: 320,
        carryForward: 40,
        effectiveBudget: 340,
        remaining: 20,
      });
      expect(food.february).toMatchObject({
        budgetedAmount: 300,
        actualAmount: 100,
        carryForward: 20,
        remaining: 220,
      });

      expect(category('Fun').january).toMatchObject({ carryForward: 0, effectiveBudget: 100 });
      expect(category('Car').january).toMatchObject({ carryForward: -50, effectiveBudget: 50 });
      expect(category('Trip').january).toMatchObject({ carryForward: 150, effectiveBudget: 250 });

      // Year totals are the year's own budget and spending, whatever was carried in
      expect(comparison.overallBudgeted).toBe(900); // food 600, fun 100, car 100, trip 100
      expect(comparison.overallActual).toBe(420); // food 320 + 100
      expect(comparison.categoryBudgets.map(c => c.categoryName)).not.toContain('Salary');
    });
  });

  describe('tracking budget', () => {
    const fixture: BudgetFixture = {
      budgetType: 'report',
      accounts,
      groups,
      categories,
      transactions,
      budgets: [
        ...budgetRows('reflect_budgets'),
        { table: 'zero_budgets', month: '2026-01', category: 'food', amount: 9999 },
      ],
    };

    it('only carries a balance for categories with rollover switched on', async () => {
      const { budgetType, budgetCarryIn } = await loadBudgetPage(fixture);

      expect(budgetType).toBe('tracking');
      // Leftover food money is not kept in a tracking budget
      expect(budgetCarryIn.get('food') || 0).toBe(0);
      expect(budgetCarryIn.get('fun') || 0).toBe(0);
      // Rollover on: both the debt and the surplus follow the category
      expect(budgetCarryIn.get('car')).toBe(-50);
      expect(budgetCarryIn.get('trip')).toBe(150);
    });

    it('reads the tracking table and starts most months afresh', async () => {
      const { category, comparison } = await loadBudgetPage(fixture);

      const food = category('Food');
      expect(food.january).toMatchObject({
        budgetedAmount: 300,
        actualAmount: 320,
        carryForward: 0,
        remaining: -20,
      });
      // January's overspending is not held against February
      expect(food.february).toMatchObject({ carryForward: 0, remaining: 200 });

      // Trip has rollover on in January, so 150 + 100 unspent moves into February
      const trip = category('Trip');
      expect(trip.january).toMatchObject({ carryForward: 150, remaining: 250 });
      expect(trip.february).toMatchObject({ carryForward: 250 });

      // Car brought its debt in, but rollover is off in January, so it stops there
      const car = category('Car');
      expect(car.january).toMatchObject({ carryForward: -50, remaining: 50 });
      expect(car.february).toMatchObject({ carryForward: 0 });

      expect(comparison.overallBudgeted).toBe(900);
      expect(comparison.overallActual).toBe(420);
    });
  });

  it('treats a budget with no type recorded as an envelope budget', async () => {
    const { budgetType, budgetCarryIn } = await loadBudgetPage({
      accounts,
      groups,
      categories,
      transactions,
      budgets: budgetRows('zero_budgets'),
    });

    expect(budgetType).toBe('envelope');
    expect(budgetCarryIn.get('food')).toBe(40);
  });

  it('counts a merged category under the one it was merged into', async () => {
    const { budgetCarryIn, category, comparison } = await loadBudgetPage({
      budgetType: 'rollover',
      accounts,
      groups,
      categories: [
        ...categories,
        { id: 'groceries', name: 'Groceries', group: 'living', deleted: true, mergedInto: 'food' },
      ],
      transactions: [
        { id: 'a', account: 'checking', date: '2025-12-03', amount: -60, category: 'groceries' },
        { id: 'b', account: 'checking', date: '2026-01-03', amount: -70, category: 'groceries' },
        { id: 'c', account: 'checking', date: '2026-01-04', amount: -30, category: 'food' },
      ],
      // On a merge Actual adds the old category's budgets to the new one (so Food already
      // holds Groceries' 100 and 50) and leaves the old rows where they were
      budgets: [
        { table: 'zero_budgets', month: '2025-12', category: 'groceries', amount: 100 },
        { table: 'zero_budgets', month: '2025-12', category: 'food', amount: 100 },
        { table: 'zero_budgets', month: '2026-01', category: 'groceries', amount: 50 },
        { table: 'zero_budgets', month: '2026-01', category: 'food', amount: 350 },
      ],
    });

    // December: 100 budgeted, 60 spent (as Groceries), so Food brings in 40
    expect(budgetCarryIn.get('food')).toBe(40);
    expect(category('Food').january).toMatchObject({
      budgetedAmount: 350,
      actualAmount: 100,
      carryForward: 40,
      remaining: 290,
    });
    // The rows left on Groceries are not a second budget
    expect(comparison.categoryBudgets.map(c => c.categoryName)).toEqual(['Food']);
    expect(comparison.overallBudgeted).toBe(350);
    expect(budgetCarryIn.has('groceries')).toBe(false);
  });

  it('has nothing to carry in for the first year of a budget', async () => {
    const { budgetCarryIn, category } = await loadBudgetPage({
      budgetType: 'rollover',
      accounts,
      groups,
      categories,
      transactions: transactions.filter(t => t.date >= '2026'),
      budgets: budgetRows('zero_budgets').filter(b => b.month >= '2026'),
    });

    expect(budgetCarryIn.size).toBe(0);
    expect(category('Food').january).toMatchObject({ carryForward: 0, remaining: -20 });
  });
});

import { test, expect, type Page } from '@playwright/test';

import type { BudgetFixture, LoadedBudgetPage } from '../src/test-utils/budgetFixture';

/**
 * Whole budgets, created in a real browser through Actual's own API and exported, then run
 * through the same steps the app runs: open the export, read the budget and what was
 * carried in, and build the budget page data. The expected figures are worked out by hand
 * in the comments.
 */

const accounts = [
  { id: 'checking', name: 'Checking' },
  { id: 'investments', name: 'Investments', offbudget: true },
];
const groups = [
  { id: 'living', name: 'Living' },
  { id: 'income', name: 'Earnings', isIncome: true },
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
  { account: 'checking', date: '2025-11-10', amount: -250, category: 'food' },
  // A split: only the parts carry categories, and the whole must not be counted again
  {
    account: 'checking',
    date: '2025-12-05',
    amount: -310,
    split: [
      { amount: -300, category: 'food' },
      { amount: -10, category: 'food' },
    ],
  },
  { account: 'checking', date: '2025-12-12', amount: -150, category: 'fun' },
  { account: 'checking', date: '2025-12-15', amount: -150, category: 'car' },
  { account: 'checking', date: '2025-12-20', amount: -50, category: 'trip' },
  // Off-budget accounts never count against a budget
  { account: 'investments', date: '2025-12-21', amount: -999, category: 'food' },
  // 2026
  { account: 'checking', date: '2026-01-08', amount: -320, category: 'food' },
  { account: 'checking', date: '2026-01-25', amount: 5000, category: 'salary' },
  { account: 'checking', date: '2026-02-08', amount: -100, category: 'food' },
];

const budgets: BudgetFixture['budgets'] = [
  { month: '2025-11', category: 'food', amount: 300 },
  { month: '2025-12', category: 'food', amount: 300 },
  { month: '2025-12', category: 'fun', amount: 100 },
  { month: '2025-12', category: 'car', amount: 100, carryover: true },
  { month: '2025-12', category: 'trip', amount: 200, carryover: true },
  { month: '2026-01', category: 'food', amount: 300 },
  { month: '2026-01', category: 'fun', amount: 100 },
  // Rollover stays on from the month it was switched on, so it is switched off again here
  { month: '2026-01', category: 'car', amount: 100, carryover: false },
  { month: '2026-01', category: 'trip', amount: 100, carryover: true },
  { month: '2026-02', category: 'food', amount: 300 },
];

async function loadBudgetPage(page: Page, fixture: BudgetFixture, year = 2026) {
  await page.goto('/');
  // The dev server serves the app's modules, so the page can run the real code directly
  const loaded = (await page.evaluate(
    `import('/src/test-utils/budgetFixture.ts').then(m => m.loadBudgetPage(${JSON.stringify(fixture)}, ${year}))`,
  )) as LoadedBudgetPage;
  const category = (name: string) => {
    const found = loaded.comparison.categoryBudgets.find(c => c.categoryName === name);
    if (!found) throw new Error(`No budget for ${name}`);
    const month = (monthName: string) => found.monthlyBudgets.find(m => m.month === monthName)!;
    return { ...found, january: month('January'), february: month('February') };
  };
  return { ...loaded, category };
}

test.describe('whole budgets through the budget page', () => {
  test.describe('envelope budget', () => {
    const fixture: BudgetFixture = {
      budgetType: 'envelope',
      accounts,
      groups,
      categories,
      transactions,
      budgets: [
        ...budgets,
        // An amount set while the budget was a tracking budget must be ignored
        { month: '2026-01', category: 'food', amount: 9999, whileType: 'tracking' },
      ],
    };

    test('brings in what each category had left and rolls it through the year', async ({
      page,
    }) => {
      const { budgetType, carryIn, category, comparison } = await loadBudgetPage(page, fixture);

      expect(budgetType).toBe('envelope');
      // Food: Nov 300 - 250 = 50 left, Dec 50 + 300 - 310 = 40 left
      expect(carryIn.Food).toBe(40);
      // Fun overspent by 50 without rollover, so it starts again from nothing
      expect(carryIn.Fun || 0).toBe(0);
      // Car overspent by 50 with rollover on, so the debt follows it
      expect(carryIn.Car).toBe(-50);
      // Trip: 200 - 50 = 150 left
      expect(carryIn.Trip).toBe(150);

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

  test.describe('tracking budget', () => {
    const fixture: BudgetFixture = {
      budgetType: 'tracking',
      accounts,
      groups,
      categories,
      transactions,
      budgets: [
        ...budgets,
        // A tracking budget also budgets income; that is not a spending budget
        { month: '2026-01', category: 'salary', amount: 5000 },
        { month: '2026-01', category: 'food', amount: 9999, whileType: 'envelope' },
      ],
    };

    test('only carries a balance for categories with rollover switched on', async ({ page }) => {
      const { budgetType, carryIn, category, comparison } = await loadBudgetPage(page, fixture);

      expect(budgetType).toBe('tracking');
      // Leftover food money is not kept in a tracking budget
      expect(carryIn.Food || 0).toBe(0);
      expect(carryIn.Fun || 0).toBe(0);
      // Rollover on: both the debt and the surplus follow the category
      expect(carryIn.Car).toBe(-50);
      expect(carryIn.Trip).toBe(150);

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
      expect(comparison.categoryBudgets.map(c => c.categoryName)).not.toContain('Salary');
    });
  });

  test('treats a budget with no type recorded as an envelope budget', async ({ page }) => {
    const { budgetType, carryIn } = await loadBudgetPage(page, {
      accounts,
      groups,
      categories,
      transactions,
      budgets,
    });

    expect(budgetType).toBe('envelope');
    expect(carryIn.Food).toBe(40);
  });

  test('counts a merged category under the one it was merged into', async ({ page }) => {
    const { carryIn, category, comparison } = await loadBudgetPage(page, {
      budgetType: 'envelope',
      accounts,
      groups,
      categories: [
        { id: 'food', name: 'Food', group: 'living' },
        { id: 'groceries', name: 'Groceries', group: 'living' },
        { id: 'salary', name: 'Salary', group: 'income', isIncome: true },
      ],
      transactions: [
        { account: 'checking', date: '2025-12-03', amount: -60, category: 'groceries' },
        { account: 'checking', date: '2026-01-03', amount: -70, category: 'groceries' },
        { account: 'checking', date: '2026-01-04', amount: -30, category: 'food' },
      ],
      budgets: [
        { month: '2025-12', category: 'groceries', amount: 100 },
        { month: '2026-01', category: 'groceries', amount: 50 },
        { month: '2026-01', category: 'food', amount: 300 },
      ],
      // Actual moves Groceries' budgets and transactions onto Food as it merges
      deletions: [{ category: 'groceries', mergeInto: 'food' }],
    });

    // December: 100 budgeted, 60 spent (as Groceries), so Food brings in 40
    expect(carryIn.Food).toBe(40);
    expect(category('Food').january).toMatchObject({
      budgetedAmount: 350,
      actualAmount: 100,
      carryForward: 40,
      remaining: 290,
    });
    // Groceries is not a second budget
    expect(comparison.categoryBudgets.map(c => c.categoryName)).toEqual(['Food']);
    expect(comparison.overallBudgeted).toBe(350);
    expect(carryIn.Groceries).toBeUndefined();
  });

  test('keeps the spending of a deleted category, labelled as deleted', async ({ page }) => {
    const { comparison, spending } = await loadBudgetPage(page, {
      budgetType: 'envelope',
      accounts,
      groups,
      categories,
      transactions: [
        ...transactions,
        { account: 'checking', date: '2026-03-01', amount: -45, category: 'fun' },
      ],
      budgets,
      // Deleted outright, not merged into anything
      deletions: [{ category: 'fun' }],
    });

    expect(spending).toMatchObject({ Food: 420, 'deleted: Fun': 45 });
    // Actual drops the budget of a deleted category, so it is not on the budget page
    expect(comparison.categoryBudgets.map(c => c.categoryName)).not.toContain('Fun');
    expect(comparison.overallBudgeted).toBe(800);
  });

  test('has nothing to carry in for the first year of a budget', async ({ page }) => {
    const { carryIn, category } = await loadBudgetPage(page, {
      budgetType: 'envelope',
      accounts,
      groups,
      categories,
      transactions: transactions.filter(t => t.date >= '2026'),
      budgets: budgets.filter(b => b.month >= '2026'),
    });

    expect(Object.keys(carryIn)).toHaveLength(0);
    expect(category('Food').january).toMatchObject({ carryForward: 0, remaining: -20 });
  });
});

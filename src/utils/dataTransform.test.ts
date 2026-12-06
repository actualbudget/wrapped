import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

import type { Transaction, Account, Category } from '../types';
import { transformToWrappedData } from './dataTransform';

// Mock the fileApi function
vi.mock('../services/fileApi', () => ({
  integerToAmount: (amount: number) => amount / 100, // Convert cents to dollars
}));

describe('transformToWrappedData', () => {
  // Fixtures are dated 2026. Pin "today" to after that year so it counts as complete;
  // the in-progress behaviour has its own tests below.
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 15));
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  const createMockTransaction = (overrides?: Partial<Transaction>): Transaction => ({
    id: 't1',
    account: 'acc1',
    date: '2026-01-15',
    amount: -10000, // -$100.00 in cents
    ...overrides,
  });

  const createMockAccount = (overrides?: Partial<Account>): Account => ({
    id: 'acc1',
    name: 'Checking',
    type: 'checking',
    ...overrides,
  });

  const createMockCategory = (overrides?: Partial<Category>): Category => ({
    id: 'cat1',
    name: 'Groceries',
    ...overrides,
  });

  describe('Basic Data Transformation', () => {
    it('transforms empty transactions array', () => {
      const result = transformToWrappedData([], [], [], []);

      expect(result.year).toBe(2026);
      expect(result.totalIncome).toBe(0);
      expect(result.totalExpenses).toBe(0);
      expect(result.netSavings).toBe(0);
      expect(result.savingsRate).toBe(0);
      expect(result.monthlyData).toHaveLength(12);
      expect(result.topCategories).toHaveLength(0);
      expect(result.topPayees).toHaveLength(0);
      expect(result.transactionStats.totalCount).toBe(0);
    });

    it('calculates total income and expenses correctly', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', amount: 50000 }), // $500 income
        createMockTransaction({ id: 't2', amount: -30000 }), // $300 expense
        createMockTransaction({ id: 't3', amount: 20000 }), // $200 income
        createMockTransaction({ id: 't4', amount: -10000 }), // $100 expense
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.totalIncome).toBe(700); // $500 + $200
      expect(result.totalExpenses).toBe(400); // $300 + $100
      expect(result.netSavings).toBe(300); // $700 - $400
    });

    it('calculates savings rate correctly', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', amount: 100000 }), // $1000 income
        createMockTransaction({ id: 't2', amount: -60000 }), // $600 expense
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.savingsRate).toBe(40); // (1000 - 600) / 1000 * 100
    });

    it('handles zero income for savings rate', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', amount: -10000 }), // $100 expense
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.savingsRate).toBe(0);
    });
  });

  describe('Date Filtering', () => {
    it('filters transactions to 2026 only', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2025-12-31', amount: -10000 }),
        createMockTransaction({ id: 't2', date: '2026-01-01', amount: -20000 }),
        createMockTransaction({ id: 't3', date: '2026-12-31', amount: -30000 }),
        createMockTransaction({ id: 't4', date: '2027-01-01', amount: -40000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.transactionStats.totalCount).toBe(2);
      expect(result.totalExpenses).toBe(500); // $200 + $300
    });

    it('handles transactions at year boundaries', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-01T00:00:00Z', amount: -10000 }),
        createMockTransaction({ id: 't2', date: '2026-12-31T23:59:59Z', amount: -20000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.transactionStats.totalCount).toBe(2);
    });
  });

  describe('Monthly Data', () => {
    it('calculates monthly income and expenses', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', amount: 50000 }), // Jan income
        createMockTransaction({ id: 't2', date: '2026-01-20', amount: -30000 }), // Jan expense
        createMockTransaction({ id: 't3', date: '2026-02-10', amount: 40000 }), // Feb income
        createMockTransaction({ id: 't4', date: '2026-02-25', amount: -20000 }), // Feb expense
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      const january = result.monthlyData.find(m => m.month === 'January');
      const february = result.monthlyData.find(m => m.month === 'February');

      expect(january?.income).toBe(500);
      expect(january?.expenses).toBe(300);
      expect(january?.netSavings).toBe(200);

      expect(february?.income).toBe(400);
      expect(february?.expenses).toBe(200);
      expect(february?.netSavings).toBe(200);
    });

    it('handles months with no transactions', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', amount: -10000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      const february = result.monthlyData.find(m => m.month === 'February');
      expect(february?.income).toBe(0);
      expect(february?.expenses).toBe(0);
      expect(february?.netSavings).toBe(0);
    });

    it('includes all 12 months', () => {
      const result = transformToWrappedData([], [], [], []);

      expect(result.monthlyData).toHaveLength(12);
      const months = result.monthlyData.map(m => m.month);
      expect(months).toEqual([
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
      ]);
    });
  });

  describe('Category Processing', () => {
    it('groups expenses by category', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', category: 'cat1', amount: -10000 }),
        createMockTransaction({ id: 't2', category: 'cat1', amount: -20000 }),
        createMockTransaction({ id: 't3', category: 'cat2', amount: -30000 }),
      ];

      const categories: Category[] = [
        createMockCategory({ id: 'cat1', name: 'Groceries' }),
        createMockCategory({ id: 'cat2', name: 'Rent' }),
      ];

      const result = transformToWrappedData(transactions, categories, [], []);

      expect(result.topCategories).toHaveLength(2);
      expect(result.topCategories[0].categoryName).toBe('Groceries');
      expect(result.topCategories[0].amount).toBe(300); // $100 + $200
      expect(result.topCategories[1].categoryName).toBe('Rent');
      expect(result.topCategories[1].amount).toBe(300);
    });

    it('handles uncategorized transactions', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', category: '', amount: -10000 }),
        createMockTransaction({ id: 't2', category: undefined, amount: -20000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      const uncategorized = result.topCategories.find(c => c.categoryId === 'uncategorized');
      expect(uncategorized).toBeDefined();
      expect(uncategorized?.amount).toBe(300);
    });

    it('shows transfers as "Transfer: {accountName}" instead of "Uncategorized" when transfers are enabled', () => {
      const transactions: Transaction[] = [
        createMockTransaction({
          id: 't1',
          account: 'acc1',
          payee: 'payee1',
          category: '',
          amount: -10000,
        }),
        createMockTransaction({
          id: 't2',
          account: 'acc1',
          payee: 'payee2',
          category: '',
          amount: -20000,
        }),
      ];

      const accounts: Account[] = [
        createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
        createMockAccount({ id: 'acc2', name: 'Savings Account', offbudget: true }), // off-budget
        createMockAccount({ id: 'acc3', name: 'Investment', offbudget: true }), // off-budget
      ];

      const payees = [
        { id: 'payee1', name: 'Transfer', transfer_acct: 'acc2' }, // transfer on->off to Savings Account
        { id: 'payee2', name: 'Transfer', transfer_acct: 'acc3' }, // transfer on->off to Investment
      ];

      const result = transformToWrappedData(
        transactions,
        [],
        payees,
        accounts,
        2026,
        false,
        true, // includeOnBudgetTransfers = true
        false, // includeAllTransfers = false
      );

      // Should have transfer categories instead of uncategorized
      const transferToSavings = result.topCategories.find(
        c => c.categoryName === 'Transfer: Savings Account',
      );
      const transferToInvestment = result.topCategories.find(
        c => c.categoryName === 'Transfer: Investment',
      );

      expect(transferToSavings).toBeDefined();
      expect(transferToSavings?.amount).toBe(100);
      expect(transferToInvestment).toBeDefined();
      expect(transferToInvestment?.amount).toBe(200);

      // Should not have uncategorized
      const uncategorized = result.topCategories.find(c => c.categoryId === 'uncategorized');
      expect(uncategorized).toBeUndefined();
    });

    it('groups multiple transfers to the same account together', () => {
      const transactions: Transaction[] = [
        createMockTransaction({
          id: 't1',
          account: 'acc1',
          payee: 'payee1',
          category: '',
          amount: -10000,
        }),
        createMockTransaction({
          id: 't2',
          account: 'acc1',
          payee: 'payee1',
          category: '',
          amount: -20000,
        }),
        createMockTransaction({
          id: 't3',
          account: 'acc1',
          payee: 'payee1',
          category: '',
          amount: -30000,
        }),
      ];

      const accounts: Account[] = [
        createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
        createMockAccount({ id: 'acc2', name: 'Investment', offbudget: true }), // off-budget destination
      ];

      const payees = [
        { id: 'payee1', name: 'Transfer', transfer_acct: 'acc2' }, // all transfers from Checking to Investment (on->off)
      ];

      const result = transformToWrappedData(
        transactions,
        [],
        payees,
        accounts,
        2026,
        false,
        true, // includeOnBudgetTransfers = true
        false,
      );

      const transferCategory = result.topCategories.find(
        c => c.categoryName === 'Transfer: Investment',
      );
      expect(transferCategory).toBeDefined();
      expect(transferCategory?.amount).toBe(600); // $100 + $200 + $300
      expect(transferCategory?.categoryId).toContain('transfer:');
    });

    it('excludes off-budget account transactions', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', account: 'acc1', category: '', amount: -10000 }),
      ];

      const accounts: Account[] = [createMockAccount({ id: 'acc1', offbudget: true })];

      const result = transformToWrappedData(transactions, [], [], accounts);

      // Off-budget transactions should be excluded
      expect(result.transactionStats.totalCount).toBe(0);
      expect(result.totalExpenses).toBe(0);
      expect(result.topCategories).toHaveLength(0);
    });

    it('handles deleted categories', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', category: 'cat1', amount: -10000 }),
      ];

      const categories: Category[] = [
        createMockCategory({ id: 'cat1', name: 'Old Category', tombstone: true }),
      ];

      const result = transformToWrappedData(transactions, categories, [], []);

      const deleted = result.topCategories.find(c => c.categoryId === 'cat1');
      expect(deleted?.categoryName).toBe('deleted: Old Category');
    });

    it('handles merged categories - transactions appear under merged category', () => {
      // Category cat1 was merged into cat2
      // Transaction originally had category 'cat1', but after resolution should use 'cat2'
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', category: 'cat2', amount: -10000 }), // Already resolved to cat2
      ];

      const categories: Category[] = [
        createMockCategory({ id: 'cat1', name: 'Old Category', tombstone: true }),
        createMockCategory({ id: 'cat2', name: 'New Category', tombstone: false }),
      ];

      const result = transformToWrappedData(transactions, categories, [], []);

      // Transaction should appear under merged category (cat2), not as "deleted: Old Category"
      const merged = result.topCategories.find(c => c.categoryId === 'cat2');
      expect(merged?.categoryName).toBe('New Category'); // Should show merged category name
      expect(merged?.amount).toBe(100);
      expect(result.topCategories.find(c => c.categoryId === 'cat1')).toBeUndefined();
    });

    it('handles merged categories - non-merged deleted categories still show deleted prefix', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', category: 'cat1', amount: -10000 }),
      ];

      const categories: Category[] = [
        createMockCategory({ id: 'cat1', name: 'Deleted Category', tombstone: true }),
      ];

      const result = transformToWrappedData(transactions, categories, [], []);

      // Non-merged deleted category should still show "deleted: " prefix
      const deleted = result.topCategories.find(c => c.categoryId === 'cat1');
      expect(deleted?.categoryName).toBe('deleted: Deleted Category');
    });

    it('sorts categories by amount descending', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', category: 'cat1', amount: -10000 }),
        createMockTransaction({ id: 't2', category: 'cat2', amount: -50000 }),
        createMockTransaction({ id: 't3', category: 'cat3', amount: -30000 }),
      ];

      const categories: Category[] = [
        createMockCategory({ id: 'cat1', name: 'Small' }),
        createMockCategory({ id: 'cat2', name: 'Large' }),
        createMockCategory({ id: 'cat3', name: 'Medium' }),
      ];

      const result = transformToWrappedData(transactions, categories, [], []);

      expect(result.topCategories[0].categoryName).toBe('Large');
      expect(result.topCategories[1].categoryName).toBe('Medium');
      expect(result.topCategories[2].categoryName).toBe('Small');
    });

    it('limits to top 10 categories', () => {
      const transactions: Transaction[] = [];
      const categories: Category[] = [];

      for (let i = 1; i <= 15; i++) {
        transactions.push(
          createMockTransaction({
            id: `t${i}`,
            category: `cat${i}`,
            amount: -(i * 1000), // Decreasing amounts
          }),
        );
        categories.push(createMockCategory({ id: `cat${i}`, name: `Category ${i}` }));
      }

      const result = transformToWrappedData(transactions, categories, [], []);

      expect(result.topCategories).toHaveLength(10);
    });

    it('calculates category percentages', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', category: 'cat1', amount: -30000 }), // $300
        createMockTransaction({ id: 't2', category: 'cat2', amount: -70000 }), // $700
      ];

      const categories: Category[] = [
        createMockCategory({ id: 'cat1', name: 'Category 1' }),
        createMockCategory({ id: 'cat2', name: 'Category 2' }),
      ];

      const result = transformToWrappedData(transactions, categories, [], []);

      expect(result.topCategories[0].percentage).toBe(70); // $700 / $1000 * 100
      expect(result.topCategories[1].percentage).toBe(30); // $300 / $1000 * 100
    });

    it('includes income transactions in category totals when includeIncomeInCategories is true (new mode)', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', category: 'cat1', amount: -10000 }), // -$100 expense
        createMockTransaction({ id: 't2', category: 'cat1', amount: 5000 }), // +$50 income (refund)
      ];

      const categories: Category[] = [createMockCategory({ id: 'cat1', name: 'Food' })];

      // New mode: includeIncomeInCategories = true (default)
      const result = transformToWrappedData(transactions, categories, [], []);

      const foodCategory = result.topCategories.find(c => c.categoryId === 'cat1');
      expect(foodCategory).toBeDefined();
      expect(foodCategory?.amount).toBe(50); // $100 - $50 = $50 (net spending)
    });

    it('excludes income transactions from category totals when includeIncomeInCategories is false (old mode)', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', category: 'cat1', amount: -10000 }), // -$100 expense
        createMockTransaction({ id: 't2', category: 'cat1', amount: 5000 }), // +$50 income (refund)
      ];

      const categories: Category[] = [createMockCategory({ id: 'cat1', name: 'Food' })];

      // Old mode: includeIncomeInCategories = false
      const result = transformToWrappedData(
        transactions,
        categories,
        [],
        [],
        2026,
        false,
        true,
        false,
        '$',
        undefined,
        new Map(),
        new Map(),
        false, // includeIncomeInCategories = false
      );

      const foodCategory = result.topCategories.find(c => c.categoryId === 'cat1');
      expect(foodCategory).toBeDefined();
      expect(foodCategory?.amount).toBe(100); // Only $100 (absolute spending, ignores income)
    });

    it('handles multiple income and expense transactions in same category (new mode)', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', category: 'cat1', amount: -10000 }), // -$100 expense
        createMockTransaction({ id: 't2', category: 'cat1', amount: -5000 }), // -$50 expense
        createMockTransaction({ id: 't3', category: 'cat1', amount: 3000 }), // +$30 income
        createMockTransaction({ id: 't4', category: 'cat1', amount: 2000 }), // +$20 income
      ];

      const categories: Category[] = [createMockCategory({ id: 'cat1', name: 'Food' })];

      // New mode: includeIncomeInCategories = true (default)
      const result = transformToWrappedData(transactions, categories, [], []);

      const foodCategory = result.topCategories.find(c => c.categoryId === 'cat1');
      expect(foodCategory).toBeDefined();
      expect(foodCategory?.amount).toBe(100); // ($100 + $50) - ($30 + $20) = $100 (net spending)
    });

    it('handles categories with only income transactions (new mode)', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', category: 'cat1', amount: 5000 }), // +$50 income
        createMockTransaction({ id: 't2', category: 'cat1', amount: 3000 }), // +$30 income
      ];

      const categories: Category[] = [createMockCategory({ id: 'cat1', name: 'Returns' })];

      // New mode: includeIncomeInCategories = true (default)
      const result = transformToWrappedData(transactions, categories, [], []);

      const returnsCategory = result.topCategories.find(c => c.categoryId === 'cat1');
      expect(returnsCategory).toBeDefined();
      expect(returnsCategory?.amount).toBe(-80); // -($50 + $30) = -$80 (negative means net income)
    });
  });

  describe('Category Trends', () => {
    it('calculates monthly trends for top categories', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', category: 'cat1', amount: -10000 }),
        createMockTransaction({ id: 't2', date: '2026-02-15', category: 'cat1', amount: -20000 }),
        createMockTransaction({ id: 't3', date: '2026-01-20', category: 'cat2', amount: -30000 }),
      ];

      const categories: Category[] = [
        createMockCategory({ id: 'cat1', name: 'Category 1' }),
        createMockCategory({ id: 'cat2', name: 'Category 2' }),
      ];

      const result = transformToWrappedData(transactions, categories, [], []);

      expect(result.categoryTrends).toHaveLength(2);
      const cat1Trend = result.categoryTrends.find(t => t.categoryId === 'cat1');
      expect(cat1Trend?.monthlyData.find(m => m.month === 'January')?.amount).toBe(100);
      expect(cat1Trend?.monthlyData.find(m => m.month === 'February')?.amount).toBe(200);
    });
  });

  describe('Payee Processing', () => {
    it('groups expenses by payee', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', payee: 'payee1', amount: -10000 }),
        createMockTransaction({ id: 't2', payee: 'payee1', amount: -20000 }),
        createMockTransaction({ id: 't3', payee: 'payee2', amount: -30000 }),
      ];

      const payees = [
        { id: 'payee1', name: 'Store A' },
        { id: 'payee2', name: 'Store B' },
      ];

      const result = transformToWrappedData(transactions, [], payees, []);

      expect(result.topPayees).toHaveLength(2);
      // Results are sorted by amount descending, so Store B ($300) comes first
      // Both have same total ($300), so order may vary, but amounts should be correct
      const storeB = result.topPayees.find(p => p.payee === 'Store B');
      const storeA = result.topPayees.find(p => p.payee === 'Store A');

      expect(storeB?.amount).toBe(300);
      expect(storeB?.transactionCount).toBe(1);
      expect(storeA?.amount).toBe(300);
      expect(storeA?.transactionCount).toBe(2);
    });

    it('handles transactions without payees', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', payee: undefined, amount: -10000 }),
        createMockTransaction({ id: 't2', payee: '', amount: -20000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      const unknown = result.topPayees.find(p => p.payee === 'Unknown');
      expect(unknown).toBeDefined();
      expect(unknown?.amount).toBe(300);
    });

    it('handles deleted payees', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', payee: 'payee1', amount: -10000 }),
      ];

      const payees = [{ id: 'payee1', name: 'Old Store', tombstone: true }];

      const result = transformToWrappedData(transactions, [], payees, []);

      const deleted = result.topPayees.find(p => p.payee.includes('deleted:'));
      expect(deleted).toBeDefined();
    });

    it('limits to top 10 payees', () => {
      const transactions: Transaction[] = [];
      const payees = [];

      for (let i = 1; i <= 15; i++) {
        transactions.push(
          createMockTransaction({
            id: `t${i}`,
            payee: `payee${i}`,
            amount: -(i * 1000),
          }),
        );
        payees.push({ id: `payee${i}`, name: `Payee ${i}` });
      }

      const result = transformToWrappedData(transactions, [], payees, []);

      expect(result.topPayees).toHaveLength(10);
    });

    it('shows transfers as "Transfer: {accountName}" in payees list when transfers are enabled', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', account: 'acc1', payee: 'payee1', amount: -10000 }),
        createMockTransaction({ id: 't2', account: 'acc1', payee: 'payee2', amount: -20000 }),
      ];

      const accounts: Account[] = [
        createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
        createMockAccount({ id: 'acc2', name: 'Savings Account', offbudget: true }), // off-budget
        createMockAccount({ id: 'acc3', name: 'Investment', offbudget: true }), // off-budget
      ];

      const payees = [
        { id: 'payee1', name: 'Transfer', transfer_acct: 'acc2' }, // transfer on->off to Savings Account
        { id: 'payee2', name: 'Transfer', transfer_acct: 'acc3' }, // transfer on->off to Investment
      ];

      const result = transformToWrappedData(
        transactions,
        [],
        payees,
        accounts,
        2026,
        false,
        true, // includeOnBudgetTransfers = true
        false,
      );

      // Should have transfer payees with account names
      const transferToSavings = result.topPayees.find(p => p.payee === 'Transfer: Savings Account');
      const transferToInvestment = result.topPayees.find(p => p.payee === 'Transfer: Investment');

      expect(transferToSavings).toBeDefined();
      expect(transferToSavings?.amount).toBe(100);
      expect(transferToInvestment).toBeDefined();
      expect(transferToInvestment?.amount).toBe(200);

      // Should not have "Unknown" payees for transfers
      const unknown = result.topPayees.find(p => p.payee === 'Unknown');
      // Unknown might exist for other transactions, but transfers should not be Unknown
      if (unknown) {
        // If there are other transactions without payees, that's fine
        // But transfers should not be in the Unknown category
        expect(transferToSavings).toBeDefined();
        expect(transferToInvestment).toBeDefined();
      }
    });

    it('groups multiple transfers to the same account in payees list', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', account: 'acc1', payee: 'payee1', amount: -10000 }),
        createMockTransaction({ id: 't2', account: 'acc1', payee: 'payee1', amount: -20000 }),
        createMockTransaction({ id: 't3', account: 'acc1', payee: 'payee1', amount: -30000 }),
      ];

      const accounts: Account[] = [
        createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
        createMockAccount({ id: 'acc2', name: 'Investment', offbudget: true }), // off-budget destination
      ];

      const payees = [
        { id: 'payee1', name: 'Transfer', transfer_acct: 'acc2' }, // all transfers from Checking to Investment (on->off)
      ];

      const result = transformToWrappedData(
        transactions,
        [],
        payees,
        accounts,
        2026,
        false,
        true, // includeOnBudgetTransfers = true
        false,
      );

      const transferPayee = result.topPayees.find(p => p.payee === 'Transfer: Investment');
      expect(transferPayee).toBeDefined();
      expect(transferPayee?.amount).toBe(600); // $100 + $200 + $300
      expect(transferPayee?.transactionCount).toBe(3);
    });

    it('includes income transactions in payee totals when includeIncomeInCategories is true (new mode)', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', payee: 'payee1', amount: -10000 }), // -$100 expense
        createMockTransaction({ id: 't2', payee: 'payee1', amount: 5000 }), // +$50 income (refund)
      ];

      const payees = [{ id: 'payee1', name: 'Store A' }];

      // New mode: includeIncomeInCategories = true (default)
      const result = transformToWrappedData(transactions, [], payees, []);

      const storeA = result.topPayees.find(p => p.payee === 'Store A');
      expect(storeA).toBeDefined();
      expect(storeA?.amount).toBe(50); // $100 - $50 = $50 (net spending)
      expect(storeA?.transactionCount).toBe(2);
    });

    it('excludes income transactions from payee totals when includeIncomeInCategories is false (old mode)', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', payee: 'payee1', amount: -10000 }), // -$100 expense
        createMockTransaction({ id: 't2', payee: 'payee1', amount: 5000 }), // +$50 income (refund)
      ];

      const payees = [{ id: 'payee1', name: 'Store A' }];

      // Old mode: includeIncomeInCategories = false
      const result = transformToWrappedData(
        transactions,
        [],
        payees,
        [],
        2026,
        false,
        true,
        false,
        '$',
        undefined,
        new Map(),
        new Map(),
        false, // includeIncomeInCategories = false
      );

      const storeA = result.topPayees.find(p => p.payee === 'Store A');
      expect(storeA).toBeDefined();
      expect(storeA?.amount).toBe(100); // Only $100 (absolute spending, ignores income)
      expect(storeA?.transactionCount).toBe(2); // Count still includes both
    });

    it('uses receiving account name for transfer payees, not the source account', () => {
      const transactions: Transaction[] = [
        // Transfer FROM Checking (on-budget) TO Investment (off-budget) - should show "Transfer: Investment"
        createMockTransaction({ id: 't1', account: 'acc1', payee: 'payee1', amount: -10000 }),
        // Transfer FROM Investment (off-budget) TO Savings (on-budget) - should show "Transfer: Savings"
        createMockTransaction({ id: 't2', account: 'acc3', payee: 'payee2', amount: -20000 }),
      ];

      const accounts: Account[] = [
        createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }), // Source for t1
        createMockAccount({ id: 'acc2', name: 'Savings', offbudget: false }), // Destination for t2
        createMockAccount({ id: 'acc3', name: 'Investment', offbudget: true }), // Source for t2
      ];

      const payees = [
        { id: 'payee1', name: 'Transfer', transfer_acct: 'acc3' }, // Checking (on) -> Investment (off)
        { id: 'payee2', name: 'Transfer', transfer_acct: 'acc2' }, // Investment (off) -> Savings (on)
      ];

      const result = transformToWrappedData(
        transactions,
        [],
        payees,
        accounts,
        2026,
        true, // includeOffBudget = true (needed for off->on transfer)
        true, // includeOnBudgetTransfers = true
        true, // includeAllTransfers = true (on<->off transfers are internal otherwise)
      );

      // Should show receiving account names, not source account names
      const transferToInvestment = result.topPayees.find(p => p.payee === 'Transfer: Investment');
      const transferToSavings = result.topPayees.find(p => p.payee === 'Transfer: Savings');

      expect(transferToInvestment).toBeDefined();
      expect(transferToInvestment?.amount).toBe(100);
      expect(transferToSavings).toBeDefined();
      expect(transferToSavings?.amount).toBe(200);

      // Should NOT show source account names
      const transferFromChecking = result.topPayees.find(p => p.payee === 'Transfer: Checking');
      expect(transferFromChecking).toBeUndefined();
    });
  });

  describe('Transaction Stats', () => {
    it('calculates total transaction count', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', amount: -10000 }),
        createMockTransaction({ id: 't2', amount: -20000 }),
        createMockTransaction({ id: 't3', amount: 30000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.transactionStats.totalCount).toBe(3);
    });

    it('calculates average transaction amount', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', amount: -10000 }), // $100
        createMockTransaction({ id: 't2', amount: -20000 }), // $200
        createMockTransaction({ id: 't3', amount: -30000 }), // $300
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.transactionStats.averageAmount).toBe(200); // ($100 + $200 + $300) / 3
    });

    it('finds largest transaction', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', amount: -10000 }),
        createMockTransaction({ id: 't2', amount: -50000 }),
        createMockTransaction({ id: 't3', amount: -20000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.transactionStats.largestTransaction?.id).toBe('t2');
      expect(result.transactionStats.largestTransaction?.amount).toBe(-50000);
    });

    it('handles empty transactions for stats', () => {
      const result = transformToWrappedData([], [], [], []);

      expect(result.transactionStats.totalCount).toBe(0);
      expect(result.transactionStats.averageAmount).toBe(0);
      expect(result.transactionStats.largestTransaction).toBeNull();
    });
  });

  describe('Top Months', () => {
    it('calculates top 3 spending months', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', amount: -10000 }),
        createMockTransaction({ id: 't2', date: '2026-02-15', amount: -50000 }),
        createMockTransaction({ id: 't3', date: '2026-03-15', amount: -30000 }),
        createMockTransaction({ id: 't4', date: '2026-04-15', amount: -20000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.topMonths).toHaveLength(3);
      expect(result.topMonths[0].month).toBe('February');
      expect(result.topMonths[0].spending).toBe(500);
      expect(result.topMonths[1].month).toBe('March');
      expect(result.topMonths[1].spending).toBe(300);
      expect(result.topMonths[2].month).toBe('April');
      expect(result.topMonths[2].spending).toBe(200);
    });
  });

  describe('Calendar Data', () => {
    it('creates calendar data for all days in year', () => {
      const result = transformToWrappedData([], [], [], []);

      expect(result.calendarData).toHaveLength(365); // 2026 is not a leap year
    });

    it('counts transactions per day', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', amount: -10000 }),
        createMockTransaction({ id: 't2', date: '2026-01-15', amount: -20000 }),
        createMockTransaction({ id: 't3', date: '2026-01-16', amount: -30000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      const jan15 = result.calendarData.find(d => d.date === '2026-01-15');
      expect(jan15?.count).toBe(2);
      expect(jan15?.amount).toBe(300);

      const jan16 = result.calendarData.find(d => d.date === '2026-01-16');
      expect(jan16?.count).toBe(1);
      expect(jan16?.amount).toBe(300);
    });
  });

  describe('Transfer Filtering', () => {
    it('excludes transfer transactions', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', payee: 'payee1', amount: -10000 }),
        createMockTransaction({ id: 't2', payee: 'payee2', amount: -20000 }),
      ];

      const payees = [
        { id: 'payee1', name: 'Regular Payee' },
        { id: 'payee2', name: 'Transfer', transfer_acct: 'acc2' },
      ];

      // Explicitly disable includeOnBudgetTransfers to test exclusion
      const result = transformToWrappedData(
        transactions,
        [],
        payees,
        [],
        2026,
        false,
        false, // includeOnBudgetTransfers = false
        false,
      );

      expect(result.transactionStats.totalCount).toBe(1);
      expect(result.totalExpenses).toBe(100);
    });

    describe('On-Budget Transfers Toggle', () => {
      it('excludes transfers between on-budget accounts when includeOnBudgetTransfers is true but includeAllTransfers is false', () => {
        const transactions: Transaction[] = [
          createMockTransaction({ id: 't1', account: 'acc1', payee: 'payee1', amount: -10000 }),
          createMockTransaction({ id: 't2', account: 'acc1', payee: 'payee2', amount: -20000 }), // transfer on->on
        ];

        const accounts: Account[] = [
          createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
          createMockAccount({ id: 'acc2', name: 'Savings', offbudget: false }),
        ];

        const payees = [
          { id: 'payee1', name: 'Regular Payee' },
          { id: 'payee2', name: 'Transfer', transfer_acct: 'acc2' }, // on-budget to on-budget
        ];

        // With includeOnBudgetTransfers = true but includeAllTransfers = false
        const result = transformToWrappedData(
          transactions,
          [],
          payees,
          accounts,
          2026,
          false,
          true, // includeOnBudgetTransfers = true
          false, // includeAllTransfers = false
        );

        // On-budget to on-budget transfers should be excluded (only on->off and off->on are included)
        expect(result.transactionStats.totalCount).toBe(1);
        expect(result.totalExpenses).toBe(100);
      });

      it('excludes transfers between on-budget accounts when includeOnBudgetTransfers is false', () => {
        const transactions: Transaction[] = [
          createMockTransaction({ id: 't1', account: 'acc1', payee: 'payee1', amount: -10000 }),
          createMockTransaction({ id: 't2', account: 'acc1', payee: 'payee2', amount: -20000 }), // transfer on->on
        ];

        const accounts: Account[] = [
          createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
          createMockAccount({ id: 'acc2', name: 'Savings', offbudget: false }),
        ];

        const payees = [
          { id: 'payee1', name: 'Regular Payee' },
          { id: 'payee2', name: 'Transfer', transfer_acct: 'acc2' }, // on-budget to on-budget
        ];

        // With includeOnBudgetTransfers = false
        const result = transformToWrappedData(
          transactions,
          [],
          payees,
          accounts,
          2026,
          false,
          false, // includeOnBudgetTransfers = false
          false,
        );

        // All transfers should be excluded when toggle is off
        expect(result.transactionStats.totalCount).toBe(1);
        expect(result.totalExpenses).toBe(100);
      });

      it('excludes transfers between on-budget accounts when includeOnBudgetTransfers is true but includeAllTransfers is false', () => {
        const transactions: Transaction[] = [
          createMockTransaction({ id: 't1', account: 'acc1', payee: 'payee1', amount: -10000 }),
          createMockTransaction({ id: 't2', account: 'acc1', payee: 'payee2', amount: -20000 }), // transfer on->on
        ];

        const accounts: Account[] = [
          createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
          createMockAccount({ id: 'acc2', name: 'Savings', offbudget: false }),
        ];

        const payees = [
          { id: 'payee1', name: 'Regular Payee' },
          { id: 'payee2', name: 'Transfer', transfer_acct: 'acc2' }, // on-budget to on-budget
        ];

        const result = transformToWrappedData(
          transactions,
          [],
          payees,
          accounts,
          2026,
          false,
          true, // includeOnBudgetTransfers = true
          false, // includeAllTransfers = false
        );

        // On->on transfers should be excluded when only includeOnBudgetTransfers is true
        // Only on->off and off->on transfers are included
        expect(result.transactionStats.totalCount).toBe(1);
        expect(result.totalExpenses).toBe(100);
      });

      it('includes transfers from on-budget to off-budget accounts by default (includeOnBudgetTransfers defaults to true)', () => {
        const transactions: Transaction[] = [
          createMockTransaction({ id: 't1', account: 'acc1', payee: 'payee1', amount: -10000 }),
          createMockTransaction({ id: 't2', account: 'acc1', payee: 'payee2', amount: -20000 }), // transfer on->off
        ];

        const accounts: Account[] = [
          createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
          createMockAccount({ id: 'acc2', name: 'Investment', offbudget: true }),
        ];

        const payees = [
          { id: 'payee1', name: 'Regular Payee' },
          { id: 'payee2', name: 'Transfer', transfer_acct: 'acc2' }, // on-budget to off-budget
        ];

        // Test with default (includeOnBudgetTransfers = true)
        const result1 = transformToWrappedData(transactions, [], payees, accounts);

        // Transfers between on-budget and off-budget are included by default
        expect(result1.transactionStats.totalCount).toBe(2);
        expect(result1.totalExpenses).toBe(300);
      });

      it('includes transfers from on-budget to off-budget accounts when includeAllTransfers is on', () => {
        const transactions: Transaction[] = [
          createMockTransaction({ id: 't1', account: 'acc1', payee: 'payee1', amount: -10000 }),
          createMockTransaction({ id: 't2', account: 'acc1', payee: 'payee2', amount: -20000 }), // transfer on->off
        ];

        const accounts: Account[] = [
          createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
          createMockAccount({ id: 'acc2', name: 'Investment', offbudget: true }),
        ];

        const payees = [
          { id: 'payee1', name: 'Regular Payee' },
          { id: 'payee2', name: 'Transfer', transfer_acct: 'acc2' }, // on-budget to off-budget
        ];

        const result = transformToWrappedData(
          transactions,
          [],
          payees,
          accounts,
          2026,
          false,
          false, // includeOnBudgetTransfers = false
          true, // includeAllTransfers = true
        );

        expect(result.transactionStats.totalCount).toBe(2);
        expect(result.totalExpenses).toBe(300);
      });

      it('handles transfers from off-budget to on-budget accounts correctly', () => {
        const transactions: Transaction[] = [
          createMockTransaction({ id: 't1', account: 'acc2', payee: 'payee1', amount: -10000 }),
          createMockTransaction({ id: 't2', account: 'acc2', payee: 'payee2', amount: -20000 }), // transfer off->on
        ];

        const accounts: Account[] = [
          createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
          createMockAccount({ id: 'acc2', name: 'Investment', offbudget: true }),
        ];

        const payees = [
          { id: 'payee1', name: 'Regular Payee' },
          { id: 'payee2', name: 'Transfer', transfer_acct: 'acc1' }, // off-budget to on-budget
        ];

        // With includeOffBudget = false, off-budget transactions are excluded
        const result1 = transformToWrappedData(transactions, [], payees, accounts, 2026, false);

        expect(result1.transactionStats.totalCount).toBe(0);
        expect(result1.totalExpenses).toBe(0);

        // With includeOffBudget = true, off-budget transactions are included, but the
        // transfer now runs between two counted accounts, so it is not spending
        const result2 = transformToWrappedData(transactions, [], payees, accounts, 2026, true);

        expect(result2.transactionStats.totalCount).toBe(1);
        expect(result2.totalExpenses).toBe(100);
      });

      it('does not count both legs of a transfer when off-budget accounts are included', () => {
        const transactions: Transaction[] = [
          createMockTransaction({ id: 't1', account: 'acc1', payee: 'payee1', amount: 300000 }),
          // 1,000 moved from Checking to Investment: one leg in each account
          createMockTransaction({ id: 't2', account: 'acc1', payee: 'toInv', amount: -100000 }),
          createMockTransaction({ id: 't3', account: 'acc2', payee: 'toChk', amount: 100000 }),
        ];
        const accounts: Account[] = [
          createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
          createMockAccount({ id: 'acc2', name: 'Investment', offbudget: true }),
        ];
        const payees = [
          { id: 'payee1', name: 'Employer' },
          { id: 'toInv', name: '', transfer_acct: 'acc2' },
          { id: 'toChk', name: '', transfer_acct: 'acc1' },
        ];

        const result = transformToWrappedData(transactions, [], payees, accounts, 2026, true);

        expect(result.totalIncome).toBe(3000);
        expect(result.totalExpenses).toBe(0);
        expect(result.transactionStats.totalCount).toBe(1);

        // "All transfers" still asks for everything
        const everything = transformToWrappedData(
          transactions,
          [],
          payees,
          accounts,
          2026,
          true,
          true,
          true,
        );
        expect(everything.transactionStats.totalCount).toBe(3);
      });

      it('includes transfers from off-budget to on-budget when includeAllTransfers is on', () => {
        const transactions: Transaction[] = [
          createMockTransaction({ id: 't1', account: 'acc2', payee: 'payee1', amount: -10000 }),
          createMockTransaction({ id: 't2', account: 'acc2', payee: 'payee2', amount: -20000 }), // transfer off->on
        ];

        const accounts: Account[] = [
          createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
          createMockAccount({ id: 'acc2', name: 'Investment', offbudget: true }),
        ];

        const payees = [
          { id: 'payee1', name: 'Regular Payee' },
          { id: 'payee2', name: 'Transfer', transfer_acct: 'acc1' }, // off-budget to on-budget
        ];

        // With includeOffBudget = true and includeAllTransfers = true
        const result = transformToWrappedData(
          transactions,
          [],
          payees,
          accounts,
          2026,
          true,
          false, // includeOnBudgetTransfers = false
          true, // includeAllTransfers = true
        );

        expect(result.transactionStats.totalCount).toBe(2);
        // Both accounts are counted, so the transfer is listed but adds nothing to the total
        expect(result.totalExpenses).toBe(100);
      });
    });

    describe('Include All Transfers Toggle', () => {
      it('includes transfers between on-budget and off-budget accounts by default (includeOnBudgetTransfers defaults to true)', () => {
        const transactions: Transaction[] = [
          createMockTransaction({ id: 't1', account: 'acc1', payee: 'payee1', amount: -10000 }),
          createMockTransaction({ id: 't2', account: 'acc1', payee: 'payee2', amount: -20000 }), // transfer on->off
        ];

        const accounts: Account[] = [
          createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
          createMockAccount({ id: 'acc2', name: 'Investment', offbudget: true }),
        ];

        const payees = [
          { id: 'payee1', name: 'Regular Payee' },
          { id: 'payee2', name: 'Transfer', transfer_acct: 'acc2' }, // on-budget to off-budget
        ];

        const result = transformToWrappedData(transactions, [], payees, accounts);

        // Transfers between on-budget and off-budget are included by default
        expect(result.transactionStats.totalCount).toBe(2);
        expect(result.totalExpenses).toBe(300);
      });

      it('includes transfers between on-budget and off-budget accounts when toggle is on', () => {
        const transactions: Transaction[] = [
          createMockTransaction({ id: 't1', account: 'acc1', payee: 'payee1', amount: -10000 }),
          createMockTransaction({ id: 't2', account: 'acc1', payee: 'payee2', amount: -20000 }), // transfer on->off
        ];

        const accounts: Account[] = [
          createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
          createMockAccount({ id: 'acc2', name: 'Investment', offbudget: true }),
        ];

        const payees = [
          { id: 'payee1', name: 'Regular Payee' },
          { id: 'payee2', name: 'Transfer', transfer_acct: 'acc2' }, // on-budget to off-budget
        ];

        const result = transformToWrappedData(
          transactions,
          [],
          payees,
          accounts,
          2026,
          false,
          false, // includeOnBudgetTransfers = false
          true, // includeAllTransfers = true
        );

        expect(result.transactionStats.totalCount).toBe(2);
        expect(result.totalExpenses).toBe(300);
      });

      it('automatically enables includeOnBudgetTransfers when includeAllTransfers is on', () => {
        const transactions: Transaction[] = [
          createMockTransaction({ id: 't1', account: 'acc1', payee: 'payee1', amount: -10000 }),
          createMockTransaction({ id: 't2', account: 'acc1', payee: 'payee2', amount: -20000 }), // transfer on->on
          createMockTransaction({ id: 't3', account: 'acc1', payee: 'payee3', amount: -30000 }), // transfer on->off
        ];

        const accounts: Account[] = [
          createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
          createMockAccount({ id: 'acc2', name: 'Savings', offbudget: false }),
          createMockAccount({ id: 'acc3', name: 'Investment', offbudget: true }),
        ];

        const payees = [
          { id: 'payee1', name: 'Regular Payee' },
          { id: 'payee2', name: 'Transfer On->On', transfer_acct: 'acc2' }, // on-budget to on-budget
          { id: 'payee3', name: 'Transfer On->Off', transfer_acct: 'acc3' }, // on-budget to off-budget
        ];

        // includeAllTransfers = true should automatically enable includeOnBudgetTransfers
        const result = transformToWrappedData(
          transactions,
          [],
          payees,
          accounts,
          2026,
          false,
          false, // includeOnBudgetTransfers = false (but should be treated as true)
          true, // includeAllTransfers = true
        );

        // All transfers should be included
        expect(result.transactionStats.totalCount).toBe(3);
        // The on->on transfer is listed but moves nothing; the one leaving the budget is spending
        expect(result.totalExpenses).toBe(400);
      });

      it('handles transfers in both directions (on->off and off->on)', () => {
        const transactions: Transaction[] = [
          createMockTransaction({ id: 't1', account: 'acc1', payee: 'payee1', amount: -10000 }),
          createMockTransaction({ id: 't2', account: 'acc1', payee: 'payee2', amount: -20000 }), // transfer on->off
          createMockTransaction({ id: 't3', account: 'acc3', payee: 'payee3', amount: -30000 }), // transfer off->on
        ];

        const accounts: Account[] = [
          createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
          createMockAccount({ id: 'acc2', name: 'Investment', offbudget: true }),
          createMockAccount({ id: 'acc3', name: 'Brokerage', offbudget: true }),
        ];

        const payees = [
          { id: 'payee1', name: 'Regular Payee' },
          { id: 'payee2', name: 'Transfer On->Off', transfer_acct: 'acc2' }, // on-budget to off-budget
          { id: 'payee3', name: 'Transfer Off->On', transfer_acct: 'acc1' }, // off-budget to on-budget
        ];

        // With includeOffBudget = true and includeAllTransfers = true
        const result = transformToWrappedData(
          transactions,
          [],
          payees,
          accounts,
          2026,
          true, // includeOffBudget = true (needed for off->on transfers)
          false, // includeOnBudgetTransfers = false
          true, // includeAllTransfers = true
        );

        // All transactions should be included
        expect(result.transactionStats.totalCount).toBe(3);
        // Every account is counted, so the transfers are listed but add nothing to the total
        expect(result.totalExpenses).toBe(100);
      });

      it('includes transfers between two off-budget accounts when includeOffBudget is true', () => {
        const transactions: Transaction[] = [
          createMockTransaction({ id: 't1', account: 'acc2', payee: 'payee1', amount: -10000 }),
          createMockTransaction({ id: 't2', account: 'acc2', payee: 'payee2', amount: -20000 }), // transfer off->off
        ];

        const accounts: Account[] = [
          createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
          createMockAccount({ id: 'acc2', name: 'Investment', offbudget: true }),
          createMockAccount({ id: 'acc3', name: 'Brokerage', offbudget: true }),
        ];

        const payees = [
          { id: 'payee1', name: 'Regular Payee' },
          { id: 'payee2', name: 'Transfer Off->Off', transfer_acct: 'acc3' }, // off-budget to off-budget
        ];

        // With includeOffBudget = true but includeOnBudgetTransfers = false, transfers are still excluded
        const result = transformToWrappedData(
          transactions,
          [],
          payees,
          accounts,
          2026,
          true, // includeOffBudget = true
          false, // includeOnBudgetTransfers = false (excludes ALL transfers)
          false, // includeAllTransfers = false
        );

        // When includeOnBudgetTransfers is false, ALL transfers are excluded, even off->off
        expect(result.transactionStats.totalCount).toBe(1);
        expect(result.totalExpenses).toBe(100);
      });

      it('includes transfers between two off-budget accounts when includeAllTransfers is true (even without includeOffBudget)', () => {
        const transactions: Transaction[] = [
          createMockTransaction({ id: 't1', account: 'acc2', payee: 'payee1', amount: -10000 }),
          createMockTransaction({ id: 't2', account: 'acc2', payee: 'payee2', amount: -20000 }), // transfer off->off
        ];

        const accounts: Account[] = [
          createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
          createMockAccount({ id: 'acc2', name: 'Investment', offbudget: true }),
          createMockAccount({ id: 'acc3', name: 'Brokerage', offbudget: true }),
        ];

        const payees = [
          { id: 'payee1', name: 'Regular Payee' },
          { id: 'payee2', name: 'Transfer Off->Off', transfer_acct: 'acc3' }, // off-budget to off-budget
        ];

        // With includeAllTransfers = true, ALL transfers should be included, even off->off
        // This should work even without includeOffBudget = true
        const result = transformToWrappedData(
          transactions,
          [],
          payees,
          accounts,
          2026,
          false, // includeOffBudget = false
          false, // includeOnBudgetTransfers = false
          true, // includeAllTransfers = true (should include ALL transfers including off->off)
        );

        // Transfer between two off-budget accounts should be included when includeAllTransfers is true
        // Regular transaction from off-budget account should be excluded (includeOffBudget = false)
        expect(result.transactionStats.totalCount).toBe(1); // Only the transfer, not the regular transaction
        // Listed, but neither account is counted, so it is not spending
        expect(result.totalExpenses).toBe(0);
      });

      it('handles mixed transfer scenarios correctly', () => {
        const transactions: Transaction[] = [
          createMockTransaction({ id: 't1', account: 'acc1', payee: 'payee1', amount: -10000 }), // regular
          createMockTransaction({ id: 't2', account: 'acc1', payee: 'payee2', amount: -20000 }), // transfer on->on
          createMockTransaction({ id: 't3', account: 'acc1', payee: 'payee3', amount: -30000 }), // transfer on->off
          createMockTransaction({ id: 't4', account: 'acc2', payee: 'payee4', amount: -40000 }), // transfer off->on
        ];

        const accounts: Account[] = [
          createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
          createMockAccount({ id: 'acc2', name: 'Investment', offbudget: true }),
          createMockAccount({ id: 'acc3', name: 'Savings', offbudget: false }),
          createMockAccount({ id: 'acc4', name: 'Brokerage', offbudget: true }),
        ];

        const payees = [
          { id: 'payee1', name: 'Regular Payee' },
          { id: 'payee2', name: 'Transfer On->On', transfer_acct: 'acc3' },
          { id: 'payee3', name: 'Transfer On->Off', transfer_acct: 'acc2' },
          { id: 'payee4', name: 'Transfer Off->On', transfer_acct: 'acc1' },
        ];

        // With includeOffBudget = true, includeOnBudgetTransfers = true, includeAllTransfers = true
        const result = transformToWrappedData(
          transactions,
          [],
          payees,
          accounts,
          2026,
          true, // includeOffBudget = true
          true, // includeOnBudgetTransfers = true
          true, // includeAllTransfers = true
        );

        // All transactions should be included
        expect(result.transactionStats.totalCount).toBe(4);
        // Every account is counted, so the transfers are listed but add nothing to the total
        expect(result.totalExpenses).toBe(100);
      });
    });
  });

  describe('Off-Budget Filtering', () => {
    const accounts: Account[] = [
      createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
      createMockAccount({ id: 'acc2', name: 'Savings', offbudget: false }),
      createMockAccount({ id: 'acc3', name: 'Investment', offbudget: true }),
    ];
    const transferPayees = [
      { id: 'employer', name: 'Employer' },
      { id: 'shop', name: 'Shop' },
      { id: 'to-acc1', name: 'Checking', transfer_acct: 'acc1' },
      { id: 'to-acc2', name: 'Savings', transfer_acct: 'acc2' },
      { id: 'to-acc3', name: 'Investment', transfer_acct: 'acc3' },
    ];
    // 1,000 earned, 200 spent, 300 moved to savings and 400 to an off-budget investment
    const bothLegs: Transaction[] = [
      createMockTransaction({ id: 'pay', account: 'acc1', payee: 'employer', amount: 100000 }),
      createMockTransaction({ id: 'shop', account: 'acc1', payee: 'shop', amount: -20000 }),
      createMockTransaction({ id: 's-out', account: 'acc1', payee: 'to-acc2', amount: -30000 }),
      createMockTransaction({ id: 's-in', account: 'acc2', payee: 'to-acc1', amount: 30000 }),
      createMockTransaction({ id: 'i-out', account: 'acc1', payee: 'to-acc3', amount: -40000 }),
      createMockTransaction({ id: 'i-in', account: 'acc3', payee: 'to-acc1', amount: 40000 }),
    ];
    const totals = (includeOffBudget: boolean, includeAllTransfers: boolean) => {
      const result = transformToWrappedData(
        bothLegs,
        [],
        transferPayees,
        accounts,
        2026,
        includeOffBudget,
        true,
        includeAllTransfers,
      );
      return { income: result.totalIncome, expenses: result.totalExpenses };
    };

    it('counts money moved to an off-budget account as saved once off-budget is included', () => {
      expect(totals(false, false)).toEqual({ income: 1000, expenses: 600 });
      expect(totals(true, false)).toEqual({ income: 1000, expenses: 200 });
    });

    it('does not let "all transfers" add both legs of a transfer to the totals', () => {
      // Off-budget left out: the money sent to the investment has left what is counted
      expect(totals(false, true)).toEqual({ income: 1000, expenses: 600 });
      // Off-budget included: nothing has left, so only the shop is spending
      expect(totals(true, true)).toEqual({ income: 1000, expenses: 200 });
    });

    it('still lists the transfers and keeps the category shares within 100%', () => {
      const result = transformToWrappedData(
        bothLegs,
        [],
        transferPayees,
        accounts,
        2026,
        true,
        true,
        true,
      );
      expect(result.transactionStats.totalCount).toBe(6);
      expect(result.uncountedTransfersIn).toBe(700);
      const shares = (result.allCategorySpending || [])
        .filter(category => category.amount > 0)
        .reduce((sum, category) => sum + category.percentage, 0);
      expect(shares).toBeLessThanOrEqual(100);
    });

    it('nets balance updates in off-budget accounts over the year', () => {
      const updates: Transaction[] = [
        createMockTransaction({ id: 'pay', account: 'acc1', payee: 'employer', amount: 100000 }),
        createMockTransaction({ id: 'up1', account: 'acc3', date: '2026-02-01', amount: 50000 }),
        createMockTransaction({ id: 'down', account: 'acc3', date: '2026-03-01', amount: -45000 }),
        createMockTransaction({ id: 'up2', account: 'acc3', date: '2026-04-01', amount: 15000 }),
      ];
      const result = transformToWrappedData(updates, [], transferPayees, accounts, 2026, true);
      // A gain of 200 over the year, not 650 of income and 450 of spending
      expect(result.totalIncome).toBe(1200);
      expect(result.totalExpenses).toBe(0);
    });

    it('excludes transactions from off-budget accounts', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', account: 'acc1', amount: -10000 }),
        createMockTransaction({ id: 't2', account: 'acc2', amount: -20000 }),
      ];

      const accounts: Account[] = [
        createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
        createMockAccount({ id: 'acc2', name: 'Home Value Tracking', offbudget: true }),
      ];

      const result = transformToWrappedData(transactions, [], [], accounts);

      expect(result.transactionStats.totalCount).toBe(1);
      expect(result.totalExpenses).toBe(100);
    });

    it('includes on-budget transactions', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', account: 'acc1', amount: -10000 }),
        createMockTransaction({ id: 't2', account: 'acc2', amount: -20000 }),
      ];

      const accounts: Account[] = [
        createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
        createMockAccount({ id: 'acc2', name: 'Savings', offbudget: false }),
      ];

      const result = transformToWrappedData(transactions, [], [], accounts);

      expect(result.transactionStats.totalCount).toBe(2);
      expect(result.totalExpenses).toBe(300);
    });
  });

  describe('Starting Balance Filtering', () => {
    it('excludes starting balance transactions by payee name', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', payee: 'payee1', amount: -10000 }),
        createMockTransaction({ id: 't2', payee: 'payee2', amount: -20000 }),
      ];

      const payees = [
        { id: 'payee1', name: 'Regular Payee' },
        { id: 'payee2', name: 'Starting Balance' },
      ];

      const result = transformToWrappedData(transactions, [], payees, []);

      expect(result.transactionStats.totalCount).toBe(1);
      expect(result.totalExpenses).toBe(100);
    });

    it('excludes starting balance transactions case-insensitively', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', payee: 'payee1', amount: -10000 }),
        createMockTransaction({ id: 't2', payee: 'payee2', amount: -20000 }),
        createMockTransaction({ id: 't3', payee: 'payee3', amount: -30000 }),
      ];

      const payees = [
        { id: 'payee1', name: 'Regular Payee' },
        { id: 'payee2', name: 'starting balance' },
        { id: 'payee3', name: 'STARTING BALANCE' },
      ];

      const result = transformToWrappedData(transactions, [], payees, []);

      expect(result.transactionStats.totalCount).toBe(1);
      expect(result.totalExpenses).toBe(100);
    });

    it('excludes starting balance transactions from payee_name field', () => {
      const transactions: Transaction[] = [
        createMockTransaction({
          id: 't1',
          payee: undefined,
          payee_name: 'Regular Payee',
          amount: -10000,
        }),
        createMockTransaction({
          id: 't2',
          payee: undefined,
          payee_name: 'Starting Balance',
          amount: -20000,
        }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.transactionStats.totalCount).toBe(1);
      expect(result.totalExpenses).toBe(100);
    });
  });

  describe('Split Transaction Filtering', () => {
    it('excludes parent split transactions (no category, no parent_id)', () => {
      const transactions: Transaction[] = [
        createMockTransaction({
          id: 'parent1',
          date: '2026-01-15',
          category: undefined,
          parent_id: undefined,
          amount: -10000, // Parent split - should be excluded
        }),
        createMockTransaction({
          id: 'child1',
          date: '2026-01-15',
          category: 'cat1',
          parent_id: 'parent1',
          amount: -5000, // Child split - should be included
        }),
        createMockTransaction({
          id: 'child2',
          date: '2026-01-15',
          category: 'cat2',
          parent_id: 'parent1',
          amount: -5000, // Child split - should be included
        }),
      ];

      const categories: Category[] = [
        createMockCategory({ id: 'cat1', name: 'Groceries' }),
        createMockCategory({ id: 'cat2', name: 'Gas' }),
      ];

      const result = transformToWrappedData(transactions, categories, [], []);

      // Parent split should be excluded, only child splits included
      expect(result.transactionStats.totalCount).toBe(2);
      expect(result.totalExpenses).toBe(100); // $50 + $50 from child splits
      expect(result.topCategories).toHaveLength(2);
    });

    it('includes child split transactions (has category, has parent_id)', () => {
      const transactions: Transaction[] = [
        createMockTransaction({
          id: 'child1',
          date: '2026-01-15',
          category: 'cat1',
          parent_id: 'parent1',
          amount: -10000,
        }),
        createMockTransaction({
          id: 'child2',
          date: '2026-01-15',
          category: 'cat1',
          parent_id: 'parent1',
          amount: -20000,
        }),
      ];

      const categories: Category[] = [createMockCategory({ id: 'cat1', name: 'Groceries' })];

      const result = transformToWrappedData(transactions, categories, [], []);

      expect(result.transactionStats.totalCount).toBe(2);
      expect(result.totalExpenses).toBe(300); // $100 + $200
      expect(result.topCategories).toHaveLength(1);
      expect(result.topCategories[0].amount).toBe(300);
    });

    it('includes regular transactions (has category, no parent_id)', () => {
      const transactions: Transaction[] = [
        createMockTransaction({
          id: 'regular1',
          date: '2026-01-15',
          category: 'cat1',
          parent_id: undefined,
          amount: -10000,
        }),
        createMockTransaction({
          id: 'regular2',
          date: '2026-01-15',
          category: 'cat2',
          parent_id: undefined,
          amount: -20000,
        }),
      ];

      const categories: Category[] = [
        createMockCategory({ id: 'cat1', name: 'Groceries' }),
        createMockCategory({ id: 'cat2', name: 'Gas' }),
      ];

      const result = transformToWrappedData(transactions, categories, [], []);

      expect(result.transactionStats.totalCount).toBe(2);
      expect(result.totalExpenses).toBe(300); // $100 + $200
      expect(result.topCategories).toHaveLength(2);
    });

    it('handles mixed split and regular transactions correctly', () => {
      const transactions: Transaction[] = [
        // Parent split - should be excluded
        createMockTransaction({
          id: 'parent1',
          date: '2026-01-15',
          category: undefined,
          parent_id: undefined,
          amount: -30000,
        }),
        // Child splits - should be included
        createMockTransaction({
          id: 'child1',
          date: '2026-01-15',
          category: 'cat1',
          parent_id: 'parent1',
          amount: -10000,
        }),
        createMockTransaction({
          id: 'child2',
          date: '2026-01-15',
          category: 'cat2',
          parent_id: 'parent1',
          amount: -20000,
        }),
        // Regular transaction - should be included
        createMockTransaction({
          id: 'regular1',
          date: '2026-01-15',
          category: 'cat1',
          parent_id: undefined,
          amount: -15000,
        }),
      ];

      const categories: Category[] = [
        createMockCategory({ id: 'cat1', name: 'Groceries' }),
        createMockCategory({ id: 'cat2', name: 'Gas' }),
      ];

      const result = transformToWrappedData(transactions, categories, [], []);

      // Parent split excluded, 2 child splits + 1 regular = 3 transactions
      expect(result.transactionStats.totalCount).toBe(3);
      expect(result.totalExpenses).toBe(450); // $100 + $200 + $150
      expect(result.topCategories).toHaveLength(2);
      // cat1 should have $100 (child) + $150 (regular) = $250
      const cat1 = result.topCategories.find(c => c.categoryId === 'cat1');
      expect(cat1?.amount).toBe(250);
    });

    it('handles split transactions with income categories', () => {
      const transactions: Transaction[] = [
        // Parent split - should be excluded
        createMockTransaction({
          id: 'parent1',
          date: '2026-01-15',
          category: undefined,
          parent_id: undefined,
          amount: 50000,
        }),
        // Child split income - should be included
        createMockTransaction({
          id: 'child1',
          date: '2026-01-15',
          category: 'cat1',
          parent_id: 'parent1',
          amount: 30000,
        }),
        createMockTransaction({
          id: 'child2',
          date: '2026-01-15',
          category: 'cat2',
          parent_id: 'parent1',
          amount: 20000,
        }),
      ];

      const categories: Category[] = [
        createMockCategory({ id: 'cat1', name: 'Salary', is_income: true }),
        createMockCategory({ id: 'cat2', name: 'Freelance', is_income: true }),
      ];

      const result = transformToWrappedData(transactions, categories, [], []);

      expect(result.transactionStats.totalCount).toBe(2);
      expect(result.totalIncome).toBe(500); // $300 + $200 from child splits
    });
  });

  describe('Budget balances and budget types', () => {
    const categories = [{ id: 'holiday', name: 'Holiday', is_income: false }];
    const spend = (month: string, amount: number) =>
      createMockTransaction({
        id: `t-${month}`,
        date: `2026-${month}-10`,
        category: 'holiday',
        amount,
      });
    const budget = (month: string, budgetedAmount: number, carryover = false) => ({
      categoryId: 'holiday',
      month,
      budgetedAmount,
      carryover,
    });
    const run = (
      transactions: Transaction[],
      budgets: ReturnType<typeof budget>[],
      options: Parameters<typeof transformToWrappedData>[13],
    ) =>
      transformToWrappedData(
        transactions,
        categories,
        [],
        [],
        2026,
        false,
        true,
        false,
        '$',
        budgets,
        new Map(),
        new Map(),
        true,
        options,
      ).budgetComparison!.categoryBudgets[0];

    it('starts January with the balance left at the end of last year', () => {
      const result = run([spend('01', -150000)], [budget('January', 500)], {
        budgetCarryIn: new Map([['holiday', 1200]]),
      });

      expect(result.carryIn).toBe(1200);
      expect(result.monthlyBudgets[0]).toMatchObject({
        carryForward: 1200,
        effectiveBudget: 1700,
        remaining: 200,
      });
      // The year's totals still compare this year's spending with this year's budget
      expect(result.totalBudgeted).toBe(500);
      expect(result.totalVariance).toBe(1000);
    });

    it('does not keep leftover money in a tracking budget unless rollover is on', () => {
      const budgets = [budget('January', 500), budget('February', 500)];
      const envelope = run([spend('01', -10000)], budgets, { budgetType: 'envelope' });
      const tracking = run([spend('01', -10000)], budgets, { budgetType: 'tracking' });
      const trackingWithRollover = run(
        [spend('01', -10000)],
        [budget('January', 500, true), budget('February', 500)],
        { budgetType: 'tracking' },
      );

      expect(envelope.monthlyBudgets[1].carryForward).toBe(400);
      expect(tracking.monthlyBudgets[1].carryForward).toBe(0);
      expect(trackingWithRollover.monthlyBudgets[1].carryForward).toBe(400);
    });
  });

  describe('Highlights and full category list', () => {
    it('includes every category and the stand-out purchase', () => {
      const transactions = Array.from({ length: 12 }, (_, index) =>
        createMockTransaction({
          id: `t${index}`,
          category: `cat${index}`,
          payee: 'shop',
          amount: -(index + 1) * 1000,
        }),
      );

      const result = transformToWrappedData(transactions, [], [{ id: 'shop', name: 'Shop' }], []);

      expect(result.topCategories).toHaveLength(10);
      expect(result.allCategorySpending).toHaveLength(12);
      expect(result.highlights?.biggestPurchase).toMatchObject({ payee: 'Shop', amount: 120 });
    });
  });

  describe('Largest transaction', () => {
    it('is never a transfer or a starting balance', () => {
      const accounts: Account[] = [
        createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
        createMockAccount({ id: 'isa', name: 'ISA', offbudget: true }),
      ];
      const payees = [
        { id: 'toIsa', name: '', transfer_acct: 'isa' },
        { id: 'sb', name: 'Starting Balance' },
        { id: 'garage', name: 'Garage' },
      ];
      const transactions: Transaction[] = [
        createMockTransaction({ id: 'move', account: 'acc1', payee: 'toIsa', amount: -900000 }),
        createMockTransaction({
          id: 'opening',
          account: 'acc1',
          payee: 'sb',
          category: 'loan',
          amount: -5000000,
        }),
        createMockTransaction({ id: 'repair', account: 'acc1', payee: 'garage', amount: -40000 }),
      ];

      const result = transformToWrappedData(transactions, [], payees, accounts);

      expect(result.transactionStats.largestTransaction?.id).toBe('repair');
    });
  });

  describe('Split transactions paid partly to another account', () => {
    it('counts the children once and not the parent, even when the parent is a transfer', () => {
      const accounts: Account[] = [
        createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
        createMockAccount({ id: 'car', name: 'Car', offbudget: true }),
      ];
      const payees = [
        { id: 'toCar', name: '', transfer_acct: 'car' },
        { id: 'dealer', name: 'Dealer' },
      ];
      const transactions: Transaction[] = [
        // Parent: 4,718 in total, with the transfer payee
        createMockTransaction({ id: 'parent', account: 'acc1', payee: 'toCar', amount: -471800 }),
        createMockTransaction({
          id: 'child1',
          parent_id: 'parent',
          account: 'acc1',
          payee: 'toCar',
          category: 'carFund',
          amount: -454900,
        }),
        createMockTransaction({
          id: 'child2',
          parent_id: 'parent',
          account: 'acc1',
          payee: 'dealer',
          category: 'fees',
          amount: -16900,
        }),
      ];

      const result = transformToWrappedData(transactions, [], payees, accounts);

      expect(result.totalExpenses).toBe(4718);
      expect(result.transactionStats.totalCount).toBe(2);
    });
  });

  describe('Starting balances filed under a category', () => {
    const payees = [
      { id: 'dad', name: 'Dad' },
      { id: 'sb', name: 'Starting Balance' },
    ];
    const categories = [
      { id: 'family', name: 'Family', is_income: false },
      { id: 'starting', name: 'Starting Balances', is_income: true },
    ];

    it('counts one in a spending category, so a loan received nets to zero', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', payee: 'dad', category: 'family', amount: 5000000 }),
        createMockTransaction({ id: 't2', payee: 'sb', category: 'family', amount: -5000000 }),
      ];

      const result = transformToWrappedData(transactions, categories, payees, []);

      expect(result.transactionStats.totalCount).toBe(2);
      expect(result.totalIncome).toBe(0);
      expect(result.totalExpenses).toBe(0);
      expect(result.netSavings).toBe(0);
      // It is real for the totals but it is not a purchase
      expect(result.highlights?.biggestPurchase).toBeNull();
      // ...and it did not happen at a spending pace
      expect(result.spendingVelocity.spendingDays).toBe(0);
      expect(Math.max(...result.spendingVelocity.weeklyData.map(w => w.totalSpending))).toBe(0);
    });

    it('still excludes one in an income category', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', payee: 'sb', category: 'starting', amount: 5000000 }),
      ];

      const result = transformToWrappedData(transactions, categories, payees, []);

      expect(result.transactionStats.totalCount).toBe(0);
      expect(result.totalIncome).toBe(0);
    });
  });

  describe('Combined Filtering', () => {
    it('excludes transfers, off-budget, and starting balance together', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', account: 'acc1', payee: 'payee1', amount: -10000 }),
        createMockTransaction({ id: 't2', account: 'acc2', payee: 'payee2', amount: -20000 }), // off-budget
        createMockTransaction({ id: 't3', account: 'acc1', payee: 'payee3', amount: -30000 }), // transfer on->off
        createMockTransaction({ id: 't4', account: 'acc1', payee: 'payee4', amount: -40000 }), // starting balance
      ];

      const accounts: Account[] = [
        createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
        createMockAccount({ id: 'acc2', name: 'Car Value', offbudget: true }),
        createMockAccount({ id: 'acc3', name: 'Investment', offbudget: true }),
      ];

      const payees = [
        { id: 'payee1', name: 'Regular Payee' },
        { id: 'payee2', name: 'Regular Payee 2' },
        { id: 'payee3', name: 'Transfer', transfer_acct: 'acc3' }, // on->off transfer
        { id: 'payee4', name: 'Starting Balance' },
      ];

      // Explicitly disable includeOnBudgetTransfers to test exclusion
      const result = transformToWrappedData(
        transactions,
        [],
        payees,
        accounts,
        2026,
        false, // includeOffBudget = false
        false, // includeOnBudgetTransfers = false (explicitly disabled)
        false, // includeAllTransfers = false
      );

      // Only regular transaction should be included (transfer, off-budget, and starting balance excluded)
      expect(result.transactionStats.totalCount).toBe(1);
      expect(result.totalExpenses).toBe(100);
    });
  });

  describe('Include Off-Budget Toggle', () => {
    it('excludes off-budget transactions by default', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', account: 'acc1', amount: -10000 }),
        createMockTransaction({ id: 't2', account: 'acc2', amount: -20000 }),
      ];

      const accounts: Account[] = [
        createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
        createMockAccount({ id: 'acc2', name: 'Home Value', offbudget: true }),
      ];

      const result = transformToWrappedData(transactions, [], [], accounts);

      expect(result.transactionStats.totalCount).toBe(1);
      expect(result.totalExpenses).toBe(100);
    });

    it('includes off-budget transactions when includeOffBudget is true', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', account: 'acc1', amount: -10000 }),
        createMockTransaction({ id: 't2', account: 'acc2', amount: -20000 }),
      ];

      const accounts: Account[] = [
        createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
        createMockAccount({ id: 'acc2', name: 'Home Value', offbudget: true }),
      ];

      const result = transformToWrappedData(transactions, [], [], accounts, 2026, true);

      expect(result.transactionStats.totalCount).toBe(2);
      expect(result.totalExpenses).toBe(300);
    });

    it('still excludes starting balance transactions when includeOffBudget is true', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', account: 'acc1', payee: 'payee1', amount: -10000 }),
        createMockTransaction({ id: 't2', account: 'acc2', payee: 'payee2', amount: -20000 }),
        createMockTransaction({ id: 't3', account: 'acc2', payee: 'payee3', amount: -30000 }),
      ];

      const accounts: Account[] = [
        createMockAccount({ id: 'acc1', name: 'Checking', offbudget: false }),
        createMockAccount({ id: 'acc2', name: 'Home Value', offbudget: true }),
      ];

      const payees = [
        { id: 'payee1', name: 'Regular Payee' },
        { id: 'payee2', name: 'Store' },
        { id: 'payee3', name: 'Starting Balance' },
      ];

      const result = transformToWrappedData(transactions, [], payees, accounts, 2026, true);

      expect(result.transactionStats.totalCount).toBe(2);
      expect(result.totalExpenses).toBe(300);
    });
  });

  describe('Edge Cases', () => {
    it('handles very large transaction amounts', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', amount: -100000000 }), // $1,000,000
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.totalExpenses).toBe(1000000);
    });

    it('handles transactions with missing fields', () => {
      const transactions: Transaction[] = [
        { id: 't1', account: 'acc1', date: '2026-01-15', amount: -10000 } as Transaction,
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.transactionStats.totalCount).toBe(1);
    });

    it('handles duplicate category IDs', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', category: 'cat1', amount: -10000 }),
      ];

      const categories: Category[] = [
        createMockCategory({ id: 'cat1', name: 'First' }),
        createMockCategory({ id: 'cat1', name: 'Second' }), // Duplicate ID
      ];

      const result = transformToWrappedData(transactions, categories, [], []);

      // Should use the last category name in the array
      const category = result.topCategories.find(c => c.categoryId === 'cat1');
      expect(category).toBeDefined();
    });
  });

  describe('Spending Velocity', () => {
    it('calculates daily average spending', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', amount: -36500 }), // $365 expense
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.spendingVelocity.dailyAverage).toBeGreaterThan(0);
      expect(result.spendingVelocity.weeklyData.length).toBeGreaterThan(0);
    });

    it('identifies fastest and slowest spending periods', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', amount: -10000 }),
        createMockTransaction({ id: 't2', date: '2026-06-15', amount: -50000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.spendingVelocity.fastestPeriod.period).toBeDefined();
      expect(result.spendingVelocity.slowestPeriod.period).toBeDefined();
    });

    it('handles empty transactions for velocity', () => {
      const result = transformToWrappedData([], [], [], []);

      expect(result.spendingVelocity.dailyAverage).toBe(0);
      expect(result.spendingVelocity.weeklyData.length).toBeGreaterThan(0);
    });
  });

  describe('Day of Week Spending', () => {
    it('calculates spending by day of week', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', amount: -10000 }), // Wednesday
        createMockTransaction({ id: 't2', date: '2026-01-18', amount: -20000 }), // Saturday
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.dayOfWeekSpending).toHaveLength(7);
      expect(result.dayOfWeekSpending[0].dayName).toBe('Sunday');
      expect(result.dayOfWeekSpending[6].dayName).toBe('Saturday');
    });

    it('calculates average transaction size per day', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-14', amount: -10000 }),
        createMockTransaction({ id: 't2', date: '2026-01-14', amount: -20000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      const wednesday = result.dayOfWeekSpending.find(d => d.dayName === 'Wednesday');
      expect(wednesday?.averageTransactionSize).toBe(150); // (100 + 200) / 2
    });
  });

  describe('Account Breakdown', () => {
    it('calculates spending per account', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', account: 'acc1', amount: -10000 }),
        createMockTransaction({ id: 't2', account: 'acc2', amount: -20000 }),
      ];

      const accounts: Account[] = [
        createMockAccount({ id: 'acc1', name: 'Checking' }),
        createMockAccount({ id: 'acc2', name: 'Credit Card' }),
      ];

      const result = transformToWrappedData(transactions, [], [], accounts);

      expect(result.accountBreakdown).toHaveLength(2);
      expect(result.accountBreakdown[0].accountName).toBe('Credit Card');
      expect(result.accountBreakdown[0].totalSpending).toBe(200);
    });

    it('calculates percentage of total spending per account', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', account: 'acc1', amount: -10000 }),
        createMockTransaction({ id: 't2', account: 'acc2', amount: -10000 }),
      ];

      const accounts: Account[] = [
        createMockAccount({ id: 'acc1', name: 'Checking' }),
        createMockAccount({ id: 'acc2', name: 'Credit Card' }),
      ];

      const result = transformToWrappedData(transactions, [], [], accounts);

      expect(result.accountBreakdown[0].percentage).toBe(50);
      expect(result.accountBreakdown[1].percentage).toBe(50);
    });

    it('includes income transactions in account breakdown when includeIncomeInCategories is true (new mode)', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', account: 'acc1', amount: -10000 }), // -$100 expense
        createMockTransaction({ id: 't2', account: 'acc1', amount: 5000 }), // +$50 income (refund)
      ];

      const accounts: Account[] = [createMockAccount({ id: 'acc1', name: 'Checking' })];

      // New mode: includeIncomeInCategories = true (default)
      const result = transformToWrappedData(transactions, [], [], accounts);

      const checking = result.accountBreakdown.find(a => a.accountId === 'acc1');
      expect(checking).toBeDefined();
      expect(checking?.totalSpending).toBe(50); // $100 - $50 = $50 (net spending)
      expect(checking?.transactionCount).toBe(2);
    });

    it('excludes income transactions from account breakdown when includeIncomeInCategories is false (old mode)', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', account: 'acc1', amount: -10000 }), // -$100 expense
        createMockTransaction({ id: 't2', account: 'acc1', amount: 5000 }), // +$50 income (refund)
      ];

      const accounts: Account[] = [createMockAccount({ id: 'acc1', name: 'Checking' })];

      // Old mode: includeIncomeInCategories = false
      const result = transformToWrappedData(
        transactions,
        [],
        [],
        accounts,
        2026,
        false,
        true,
        false,
        '$',
        undefined,
        new Map(),
        new Map(),
        false, // includeIncomeInCategories = false
      );

      const checking = result.accountBreakdown.find(a => a.accountId === 'acc1');
      expect(checking).toBeDefined();
      expect(checking?.totalSpending).toBe(100); // Only $100 (absolute spending, ignores income)
      expect(checking?.transactionCount).toBe(2); // Count still includes both
    });
  });

  describe('Spending Streaks', () => {
    it('calculates longest spending streak', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-01', amount: -10000 }),
        createMockTransaction({ id: 't2', date: '2026-01-02', amount: -10000 }),
        createMockTransaction({ id: 't3', date: '2026-01-03', amount: -10000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.spendingStreaks.longestSpendingStreak.days).toBeGreaterThanOrEqual(3);
    });

    it('calculates longest no-spending streak', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-01', amount: -10000 }),
        createMockTransaction({ id: 't2', date: '2026-01-10', amount: -10000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.spendingStreaks.longestNoSpendingStreak.days).toBeGreaterThan(0);
    });

    it('handles empty transactions for streaks', () => {
      const result = transformToWrappedData([], [], [], []);

      expect(result.spendingStreaks.totalSpendingDays).toBe(0);
      expect(result.spendingStreaks.totalNoSpendingDays).toBeGreaterThan(0);
    });
  });

  describe('Transaction Size Distribution', () => {
    it('creates histogram buckets', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', amount: -500 }), // $5
        createMockTransaction({ id: 't2', amount: -5000 }), // $50
        createMockTransaction({ id: 't3', amount: -10000 }), // $100
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.transactionSizeDistribution.buckets.length).toBeGreaterThan(0);
      expect(result.transactionSizeDistribution.median).toBeGreaterThan(0);
    });

    it('calculates median transaction size', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', amount: -1000 }), // $10
        createMockTransaction({ id: 't2', amount: -2000 }), // $20
        createMockTransaction({ id: 't3', amount: -3000 }), // $30
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.transactionSizeDistribution.median).toBe(20);
    });

    it('identifies most common range', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', amount: -1000 }), // $10
        createMockTransaction({ id: 't2', amount: -2000 }), // $20
        createMockTransaction({ id: 't3', amount: -3000 }), // $30
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.transactionSizeDistribution.mostCommonRange).toBeDefined();
    });
  });

  describe('Quarterly Comparison', () => {
    it('groups monthly data into quarters', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', amount: -10000 }),
        createMockTransaction({ id: 't2', date: '2026-04-15', amount: -10000 }),
        createMockTransaction({ id: 't3', date: '2026-07-15', amount: -10000 }),
        createMockTransaction({ id: 't4', date: '2026-10-15', amount: -10000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.quarterlyData).toHaveLength(4);
      expect(result.quarterlyData[0].quarter).toBe('Q1');
      expect(result.quarterlyData[1].quarter).toBe('Q2');
      expect(result.quarterlyData[2].quarter).toBe('Q3');
      expect(result.quarterlyData[3].quarter).toBe('Q4');
    });

    it('calculates totals per quarter', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', amount: -10000 }),
        createMockTransaction({ id: 't2', date: '2026-02-15', amount: -10000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.quarterlyData[0].expenses).toBeGreaterThan(0);
    });
  });

  describe('Category Growth', () => {
    it('calculates category growth for top categories', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', category: 'cat1', amount: -10000 }),
        createMockTransaction({ id: 't2', date: '2026-12-15', category: 'cat1', amount: -20000 }),
      ];

      const categories: Category[] = [createMockCategory({ id: 'cat1', name: 'Groceries' })];

      const result = transformToWrappedData(transactions, categories, [], []);

      expect(result.categoryGrowth.length).toBeGreaterThan(0);
      const category = result.categoryGrowth.find(c => c.categoryId === 'cat1');
      if (category) {
        expect(category.percentageChange).toBeDefined();
        expect(category.monthlyChanges.length).toBe(12);
      }
    });
  });

  describe('Savings Milestones', () => {
    it('tracks savings milestones based on cumulative savings', () => {
      // Create transactions that result in high cumulative savings
      const transactions: Transaction[] = [];
      // Add income transactions to build up savings
      for (let i = 0; i < 12; i++) {
        const month = i + 1;
        transactions.push(
          createMockTransaction({
            id: `income-${i}`,
            date: `2026-${month.toString().padStart(2, '0')}-01`,
            amount: 5000000, // $50,000 income per month
          }),
        );
        // Small expenses
        transactions.push(
          createMockTransaction({
            id: `expense-${i}`,
            date: `2026-${month.toString().padStart(2, '0')}-15`,
            amount: -1000000, // $10,000 expenses per month
          }),
        );
      }

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.savingsMilestones.length).toBeGreaterThan(0);
      expect(result.savingsMilestones.some(m => m.milestone === '$10k')).toBe(true);
      expect(result.savingsMilestones.some(m => m.milestone === '$25k')).toBe(true);
    });

    it("handles data that doesn't reach milestones", () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', amount: 100000 }), // $1,000 income
        createMockTransaction({ id: 't2', date: '2026-01-16', amount: -50000 }), // $500 expenses
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.savingsMilestones.length).toBe(0);
    });

    it('records milestone dates correctly based on monthly data', () => {
      // Create transactions that result in reaching $10k savings milestone
      const transactions: Transaction[] = [];
      for (let i = 0; i < 3; i++) {
        const month = i + 1;
        transactions.push(
          createMockTransaction({
            id: `income-${i}`,
            date: `2026-${month.toString().padStart(2, '0')}-01`,
            amount: 5000000, // $50,000 income per month
          }),
        );
        transactions.push(
          createMockTransaction({
            id: `expense-${i}`,
            date: `2026-${month.toString().padStart(2, '0')}-15`,
            amount: -1000000, // $10,000 expenses per month
          }),
        );
      }

      const result = transformToWrappedData(transactions, [], [], []);

      const milestone = result.savingsMilestones.find(m => m.milestone === '$10k');
      if (milestone) {
        expect(milestone.cumulativeSavings).toBeGreaterThanOrEqual(10000);
      }
    });
  });

  describe('Future Projection', () => {
    it('calculates daily averages for projection', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', amount: 50000 }), // $500 income
        createMockTransaction({ id: 't2', date: '2026-01-15', amount: -30000 }), // $300 expense
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.futureProjection.dailyAverageIncome).toBeGreaterThan(0);
      expect(result.futureProjection.dailyAverageExpenses).toBeGreaterThan(0);
      expect(result.futureProjection.dailyNetSavings).toBeDefined();
    });

    it('projects monthly data for next year', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', amount: 50000 }),
        createMockTransaction({ id: 't2', date: '2026-01-15', amount: -30000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.futureProjection.monthlyProjections).toHaveLength(12);
      expect(result.futureProjection.monthlyProjections[0].month).toBe('January');
      expect(result.futureProjection.monthlyProjections[0].projectedIncome).toBeGreaterThan(0);
      expect(result.futureProjection.monthlyProjections[0].projectedExpenses).toBeGreaterThan(0);
    });

    it('calculates cumulative savings over time', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', amount: 50000 }),
        createMockTransaction({ id: 't2', date: '2026-01-15', amount: -30000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      const projections = result.futureProjection.monthlyProjections;
      expect(projections[0].cumulativeSavings).toBeDefined();
      // Cumulative savings should generally increase if net savings is positive
      if (result.futureProjection.dailyNetSavings > 0) {
        expect(projections[projections.length - 1].cumulativeSavings).toBeGreaterThan(
          projections[0].cumulativeSavings,
        );
      }
    });

    it('calculates months until zero when expenses exceed income', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', amount: 10000 }), // $100 income
        createMockTransaction({ id: 't2', date: '2026-01-15', amount: -50000 }), // $500 expense
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      // If expenses exceed income, monthsUntilZero should be calculated
      if (result.futureProjection.dailyNetSavings < 0) {
        expect(result.futureProjection.monthsUntilZero).not.toBeNull();
      }
    });

    it('sets monthsUntilZero to null when savings continue growing', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', amount: 50000 }), // $500 income
        createMockTransaction({ id: 't2', date: '2026-01-15', amount: -10000 }), // $100 expense
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      // If income exceeds expenses, monthsUntilZero should be null
      if (result.futureProjection.dailyNetSavings > 0) {
        expect(result.futureProjection.monthsUntilZero).toBeNull();
      }
    });

    it('calculates projected year end savings', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', amount: 50000 }),
        createMockTransaction({ id: 't2', date: '2026-01-15', amount: -30000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      expect(result.futureProjection.projectedYearEndSavings).toBeDefined();
      const lastMonth =
        result.futureProjection.monthlyProjections[
          result.futureProjection.monthlyProjections.length - 1
        ];
      expect(result.futureProjection.projectedYearEndSavings).toBe(lastMonth.cumulativeSavings);
    });
  });

  describe('Budget Comparison with Deleted Categories', () => {
    it('formats deleted category names with "Deleted: " prefix', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', category: 'cat1', amount: -10000 }),
      ];

      const categories: Category[] = [
        createMockCategory({ id: 'cat1', name: 'Old Category', tombstone: true }),
      ];

      const budgetData = [{ categoryId: 'cat1', month: 'January', budgetedAmount: 500 }];

      const groupTombstones = new Map<string, boolean>();

      const result = transformToWrappedData(
        transactions,
        categories,
        [],
        [],
        2026,
        false,
        true,
        false,
        '$',
        budgetData,
        new Map(),
        groupTombstones,
      );

      expect(result.budgetComparison).toBeDefined();
      const deletedCategory = result.budgetComparison?.categoryBudgets.find(
        cat => cat.categoryId === 'cat1',
      );
      expect(deletedCategory?.categoryName).toBe('Deleted: Old Category');
    });

    it('includes group tombstone map in budget comparison', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', category: 'cat1', amount: -10000 }),
      ];

      const categories: Category[] = [
        createMockCategory({
          id: 'cat1',
          name: 'Category',
          group: 'Deleted Group',
          tombstone: false,
        }),
      ];

      const budgetData = [{ categoryId: 'cat1', month: 'January', budgetedAmount: 500 }];

      const groupTombstones = new Map<string, boolean>([['Deleted Group', true]]);

      const result = transformToWrappedData(
        transactions,
        categories,
        [],
        [],
        2026,
        false,
        true,
        false,
        '$',
        budgetData,
        new Map(),
        groupTombstones,
      );

      expect(result.budgetComparison).toBeDefined();
      expect(result.budgetComparison?.groupTombstones).toBeDefined();
      expect(result.budgetComparison?.groupTombstones?.get('Deleted Group')).toBe(true);
    });

    it('handles non-deleted categories normally', () => {
      const transactions: Transaction[] = [
        createMockTransaction({ id: 't1', date: '2026-01-15', category: 'cat1', amount: -10000 }),
      ];

      const categories: Category[] = [
        createMockCategory({ id: 'cat1', name: 'Active Category', tombstone: false }),
      ];

      const budgetData = [{ categoryId: 'cat1', month: 'January', budgetedAmount: 500 }];

      const groupTombstones = new Map<string, boolean>();

      const result = transformToWrappedData(
        transactions,
        categories,
        [],
        [],
        2026,
        false,
        true,
        false,
        '$',
        budgetData,
        new Map(),
        groupTombstones,
      );

      expect(result.budgetComparison).toBeDefined();
      const category = result.budgetComparison?.categoryBudgets.find(
        cat => cat.categoryId === 'cat1',
      );
      expect(category?.categoryName).toBe('Active Category');
    });
  });

  describe('Calculation accuracy', () => {
    const budgetFor = (
      transactions: Transaction[],
      categories: Category[],
      budgetData: Array<{
        categoryId: string;
        month: string;
        budgetedAmount: number;
        carryover?: boolean;
      }>,
    ) =>
      transformToWrappedData(
        transactions,
        categories,
        [],
        [createMockAccount()],
        2026,
        false,
        true,
        false,
        '$',
        budgetData,
      ).budgetComparison!;

    it('reports transfer categories in category trends', () => {
      const accounts = [
        createMockAccount({ id: 'acc1', name: 'Checking' }),
        createMockAccount({ id: 'acc2', name: 'Savings', offbudget: true }),
      ];
      const payees = [{ id: 'p-transfer', name: '', transfer_acct: 'acc2' }];
      const transactions = [
        createMockTransaction({
          id: 't1',
          date: '2026-03-10',
          amount: -50000,
          payee: 'p-transfer',
        }),
        createMockTransaction({ id: 't2', date: '2026-03-11', amount: -2000 }),
      ];

      const result = transformToWrappedData(transactions, [], payees, accounts);

      const transferTrend = result.categoryTrends.find(t => t.categoryId === 'transfer:acc2');
      expect(transferTrend?.monthlyData[2].amount).toBe(500);
      const uncategorizedTrend = result.categoryTrends.find(t => t.categoryId === 'uncategorized');
      expect(uncategorizedTrend?.monthlyData[2].amount).toBe(20);
    });

    it('numbers weeks from 1 and averages a short first week over its own days', () => {
      // 1 January 2026 is a Thursday, so the first Sunday-to-Saturday week has 3 days
      const transactions = [createMockTransaction({ date: '2026-01-02', amount: -30000 })];

      const result = transformToWrappedData(transactions, [], [], []);

      const [firstWeek] = result.spendingVelocity.weeklyData;
      expect(firstWeek.week).toBe('Week 1');
      expect(firstWeek.range).toMatch(/^1(–\d+)? Jan$/);
      expect(firstWeek.totalSpending).toBe(300);
      expect(firstWeek.averagePerDay).toBe(100);
    });

    it('averages day-of-week spending over expenses only when income is not netted', () => {
      const transactions = [
        createMockTransaction({ id: 't1', date: '2026-01-14', amount: -10000 }),
        createMockTransaction({ id: 't2', date: '2026-01-14', amount: -20000 }),
        createMockTransaction({ id: 't3', date: '2026-01-14', amount: 500000 }),
      ];

      const result = transformToWrappedData(
        transactions,
        [],
        [],
        [],
        2026,
        false,
        true,
        false,
        '$',
        undefined,
        new Map(),
        new Map(),
        false,
      );

      const wednesday = result.dayOfWeekSpending.find(d => d.dayName === 'Wednesday');
      expect(wednesday?.transactionCount).toBe(3);
      expect(wednesday?.averageTransactionSize).toBe(150);
    });

    it('projects twelve full months of savings for next year', () => {
      const transactions = [
        createMockTransaction({ id: 't1', date: '2026-06-01', amount: 3650000 }),
        createMockTransaction({ id: 't2', date: '2026-06-02', amount: -1825000 }),
      ];

      const result = transformToWrappedData(transactions, [], [], []);

      const { monthlyProjections, projectedYearEndSavings, dailyNetSavings } =
        result.futureProjection;
      expect(dailyNetSavings).toBeCloseTo(50);
      const monthly = 50 * 30.44;
      expect(monthlyProjections[0].cumulativeSavings).toBeCloseTo(18250 + monthly);
      expect(projectedYearEndSavings).toBeCloseTo(18250 + 12 * monthly);
      expect(result.futureProjection.monthsUntilZero).toBeNull();
    });

    it('reports zero months until zero when the year ended overspent', () => {
      const overspent = transformToWrappedData(
        [
          createMockTransaction({ id: 't1', date: '2026-01-05', amount: 100000 }),
          createMockTransaction({ id: 't2', date: '2026-01-06', amount: -500000 }),
        ],
        [],
        [],
        [],
      );
      expect(overspent.futureProjection.monthsUntilZero).toBe(0);
    });

    it('measures category growth between the first and last months with activity', () => {
      const categories = [createMockCategory({ id: 'cat1', name: 'Groceries' })];
      const transactions = [
        createMockTransaction({ id: 't1', date: '2026-03-10', amount: -10000, category: 'cat1' }),
        createMockTransaction({ id: 't2', date: '2026-05-10', amount: -12000, category: 'cat1' }),
        createMockTransaction({ id: 't3', date: '2026-08-10', amount: -15000, category: 'cat1' }),
      ];

      const result = transformToWrappedData(transactions, categories, [], []);

      const growth = result.categoryGrowth.find(c => c.categoryId === 'cat1');
      expect(growth?.firstMonthAmount).toBe(100);
      expect(growth?.lastMonthAmount).toBe(150);
      expect(growth?.percentageChange).toBe(50);
    });

    it('does not count carry forward twice in yearly budget variance', () => {
      const categories = [createMockCategory({ id: 'cat1', name: 'Groceries' })];
      const budget = budgetFor(
        [createMockTransaction({ date: '2026-03-10', amount: -25000, category: 'cat1' })],
        categories,
        [
          { categoryId: 'cat1', month: 'January', budgetedAmount: 100 },
          { categoryId: 'cat1', month: 'February', budgetedAmount: 100 },
          { categoryId: 'cat1', month: 'March', budgetedAmount: 100 },
        ],
      );

      const groceries = budget.categoryBudgets.find(c => c.categoryId === 'cat1')!;
      expect(groceries.monthlyBudgets[2].carryForward).toBe(200);
      expect(groceries.monthlyBudgets[2].effectiveBudget).toBe(300);
      expect(groceries.totalBudgeted).toBe(300);
      expect(groceries.totalActual).toBe(250);
      expect(groceries.totalVariance).toBe(-50);
      expect(budget.overallVariance).toBe(-50);
    });

    it('nets refunds against category spending in the budget comparison', () => {
      const categories = [
        createMockCategory({ id: 'cat1', name: 'Clothing' }),
        createMockCategory({ id: 'inc', name: 'Salary', is_income: true }),
      ];
      const budget = budgetFor(
        [
          createMockTransaction({ id: 't1', date: '2026-02-03', amount: -8000, category: 'cat1' }),
          createMockTransaction({ id: 't2', date: '2026-02-20', amount: 3000, category: 'cat1' }),
          createMockTransaction({ id: 't3', date: '2026-02-25', amount: 200000, category: 'inc' }),
        ],
        categories,
        [{ categoryId: 'cat1', month: 'February', budgetedAmount: 100 }],
      );

      const clothing = budget.categoryBudgets.find(c => c.categoryId === 'cat1')!;
      expect(clothing.monthlyBudgets[1].actualAmount).toBe(50);
      expect(budget.categoryBudgets.find(c => c.categoryId === 'inc')).toBeUndefined();
    });

    it('carries overspending forward only when rollover is switched on', () => {
      const categories = [createMockCategory({ id: 'cat1', name: 'Groceries' })];
      const transactions = [
        createMockTransaction({ date: '2026-01-10', amount: -15000, category: 'cat1' }),
      ];
      const months = (carryover: boolean) => [
        { categoryId: 'cat1', month: 'January', budgetedAmount: 100, carryover },
        { categoryId: 'cat1', month: 'February', budgetedAmount: 100 },
      ];

      const withoutRollover = budgetFor(transactions, categories, months(false));
      expect(withoutRollover.categoryBudgets[0].monthlyBudgets[1].carryForward).toBe(0);

      const withRollover = budgetFor(transactions, categories, months(true));
      expect(withRollover.categoryBudgets[0].monthlyBudgets[1].carryForward).toBe(-50);
      expect(withRollover.categoryBudgets[0].monthlyBudgets[1].effectiveBudget).toBe(50);
    });

    describe('refunds and income classification', () => {
      const categories = [
        createMockCategory({ id: 'groceries', name: 'Groceries' }),
        createMockCategory({ id: 'salary', name: 'Salary', is_income: true }),
      ];
      const transactions = [
        createMockTransaction({ id: 't1', date: '2026-02-01', amount: 300000, category: 'salary' }),
        createMockTransaction({
          id: 't2',
          date: '2026-02-05',
          amount: -20000,
          category: 'groceries',
        }),
        createMockTransaction({
          id: 't3',
          date: '2026-02-09',
          amount: 5000,
          category: 'groceries',
        }),
        createMockTransaction({ id: 't4', date: '2026-02-12', amount: -10000, category: 'salary' }),
      ];

      it('treats a refund as lower spending rather than income', () => {
        const result = transformToWrappedData(transactions, categories, [], []);

        expect(result.totalExpenses).toBe(150);
        expect(result.totalIncome).toBe(2900);
        expect(result.netSavings).toBe(2750);
        expect(result.monthlyData[1]).toMatchObject({ income: 2900, expenses: 150 });
      });

      it('counts a spending category that took in more than it paid out as income', () => {
        const result = transformToWrappedData(
          [
            createMockTransaction({
              id: 't1',
              date: '2026-03-01',
              amount: -20000,
              category: 'groceries',
            }),
            // e.g. sale proceeds or a withdrawal filed under an ordinary category
            createMockTransaction({
              id: 't2',
              date: '2026-04-01',
              amount: 5000000,
              category: 'house',
            }),
            createMockTransaction({
              id: 't3',
              date: '2026-05-01',
              amount: -100000,
              category: 'house',
            }),
            createMockTransaction({
              id: 't4',
              date: '2026-06-01',
              amount: 300000,
              category: 'salary',
            }),
          ],
          [...categories, createMockCategory({ id: 'house', name: 'House' })],
          [],
          [],
        );

        expect(result.totalExpenses).toBe(200);
        expect(result.totalIncome).toBe(52000);
        expect(result.savingsRate).toBeLessThanOrEqual(100);
        expect(result.savingsRate).toBeCloseTo((51800 / 52000) * 100);
      });

      it('falls back to the sign for transactions without a category', () => {
        const result = transformToWrappedData(
          [
            createMockTransaction({ id: 't1', date: '2026-02-01', amount: 40000 }),
            createMockTransaction({ id: 't2', date: '2026-02-02', amount: -10000 }),
            createMockTransaction({ id: 't3', date: '2026-02-03', amount: 2500, category: 'gone' }),
          ],
          categories,
          [],
          [],
        );

        expect(result.totalIncome).toBe(425);
        expect(result.totalExpenses).toBe(100);
      });

      it('uses gross spending as the percentage base when totals are not netted', () => {
        const result = transformToWrappedData(
          transactions,
          categories,
          [],
          [],
          2026,
          false,
          true,
          false,
          '$',
          undefined,
          new Map(),
          new Map(),
          false,
        );

        const groceries = result.topCategories.find(c => c.categoryId === 'groceries');
        expect(groceries?.amount).toBe(200);
        // Gross spending is 200 (groceries) + 100 (taken back out of salary)
        expect(groceries?.percentage).toBeCloseTo((200 / 300) * 100);
      });
    });

    describe('while the year is still in progress', () => {
      beforeAll(() => {
        vi.setSystemTime(new Date(2026, 3, 10, 12)); // 10 April 2026, day 100 of the year
      });

      afterAll(() => {
        vi.setSystemTime(new Date(2027, 0, 15));
      });

      const transactions = [
        createMockTransaction({ id: 't1', date: '2026-01-10', amount: 2000000 }),
        createMockTransaction({ id: 't2', date: '2026-02-10', amount: -400000, category: 'cat1' }),
        createMockTransaction({ id: 't3', date: '2026-03-10', amount: -600000, category: 'cat1' }),
        createMockTransaction({ id: 't4', date: '2026-04-05', amount: -100000, category: 'cat1' }),
      ];

      it('reports the median day, which a single large purchase does not move', () => {
        const everyDay = Array.from({ length: 100 }, (_, index) => {
          const date = new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10);
          return createMockTransaction({
            id: `day${index}`,
            date,
            // 20 a day, apart from one 5,000 purchase
            amount: index === 50 ? -500000 : -2000,
            category: 'cat1',
          });
        });

        const result = transformToWrappedData(everyDay, [], [], []);

        expect(result.spendingVelocity.dailyMedian).toBe(20);
        expect(result.spendingVelocity.spendingDays).toBe(100);
        expect(result.spendingVelocity.dailyAverage).toBeCloseTo(69.8, 1);
      });

      it('bases daily averages and projections on the days elapsed', () => {
        const result = transformToWrappedData(transactions, [], [], []);

        expect(result.daysElapsed).toBe(100);
        expect(result.spendingVelocity.dailyAverage).toBe(110);
        expect(result.futureProjection.dailyAverageIncome).toBe(200);
        expect(result.futureProjection.dailyNetSavings).toBe(90);
      });

      it('does not treat future days as a no-spending streak', () => {
        const result = transformToWrappedData(transactions, [], [], []);

        expect(result.spendingStreaks.totalNoSpendingDays).toBe(97);
        expect(result.spendingStreaks.longestNoSpendingStreak.days).toBe(40);
        expect(result.spendingStreaks.longestNoSpendingStreak.endDate).toBe('2026-02-09');
        const { weeklyData } = result.spendingVelocity;
        const lastWeek = weeklyData[weeklyData.length - 1];
        expect(lastWeek.week).toBe('Week 15');
      });

      it('ignores the unfinished month when measuring category growth', () => {
        const result = transformToWrappedData(
          transactions,
          [createMockCategory({ id: 'cat1', name: 'Groceries' })],
          [],
          [],
        );

        // First active month is January (income only), last finished month is March
        const growth = result.categoryGrowth.find(c => c.categoryId === 'cat1');
        expect(growth?.firstMonthAmount).toBe(0);
        expect(growth?.lastMonthAmount).toBe(6000);
      });
    });
  });
});

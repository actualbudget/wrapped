import { describe, it, expect } from 'vitest';

import { createMockWrappedData } from '../test-utils/mockData';
import { calculateYearComparison } from './yearComparison';

const category = (categoryId: string, amount: number) => ({
  categoryId,
  categoryName: categoryId,
  amount,
  percentage: 0,
});

const current = createMockWrappedData({
  year: 2026,
  totalIncome: 50000,
  totalExpenses: 33000,
  netSavings: 17000,
  savingsRate: 34,
  allCategorySpending: [
    category('Rent', 12000),
    category('Travel', 4000),
    category('Food', 3000),
    category('Salary', -50000),
  ],
});
const previous = createMockWrappedData({
  year: 2025,
  totalIncome: 40000,
  totalExpenses: 30000,
  netSavings: 10000,
  savingsRate: 25,
  allCategorySpending: [
    category('Rent', 12000),
    category('Travel', 1000),
    category('Food', 4000),
    category('Hobby', 500),
    category('Salary', -40000),
  ],
});

describe('calculateYearComparison', () => {
  it('compares the headline figures', () => {
    const comparison = calculateYearComparison(current, previous);

    expect(comparison.previousYear).toBe(2025);
    expect(comparison.samePeriod).toBe(false);
    expect(comparison.expenses).toEqual({
      current: 33000,
      previous: 30000,
      change: 3000,
      percentageChange: 10,
    });
    expect(comparison.income.percentageChange).toBe(25);
    expect(comparison.netSavings.change).toBe(7000);
    expect(comparison.savingsRate.change).toBe(9);
  });

  it('ranks the categories that moved most, ignoring unchanged and income categories', () => {
    const comparison = calculateYearComparison(current, previous);

    expect(comparison.biggestIncreases.map(c => [c.categoryId, c.change])).toEqual([
      ['Travel', 3000],
    ]);
    expect(comparison.biggestIncreases[0].percentageChange).toBe(300);
    expect(comparison.biggestDecreases.map(c => [c.categoryId, c.change])).toEqual([
      ['Food', -1000],
      ['Hobby', -500],
    ]);
  });

  it('has no percentage for a category with no spending last year', () => {
    const comparison = calculateYearComparison(
      { ...current, allCategorySpending: [category('New', 200)] },
      { ...previous, allCategorySpending: [] },
    );

    expect(comparison.biggestIncreases[0]).toMatchObject({ change: 200, percentageChange: null });
  });

  it('pairs up spending month by month', () => {
    const comparison = calculateYearComparison(current, previous, true);

    expect(comparison.samePeriod).toBe(true);
    expect(comparison.monthly).toHaveLength(12);
    expect(comparison.monthly[0]).toEqual({
      month: 'January',
      current: current.monthlyData[0].expenses,
      previous: previous.monthlyData[0].expenses,
    });
  });
});

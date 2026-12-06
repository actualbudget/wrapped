import type { WrappedData, YearComparison, YearComparisonCategory } from '../types';

function percentageChange(current: number, previous: number): number | null {
  return previous > 0 ? ((current - previous) / previous) * 100 : null;
}

/**
 * Compare a year with the one before it. Both sides must come from transformToWrappedData
 * with the same settings. `samePeriod` records that last year was cut off at today's date
 * because the current year is not over.
 */
export function calculateYearComparison(
  current: WrappedData,
  previous: WrappedData,
  samePeriod: boolean = false,
): YearComparison {
  // A category that took in more than it paid out (income, or one with net refunds) has a
  // negative total. It is not spending, so it counts as zero here rather than as a saving.
  const spending = (amount: number) => Math.max(0, amount);

  const categories = new Map<string, YearComparisonCategory>();
  (current.allCategorySpending || current.topCategories).forEach(category => {
    categories.set(category.categoryId, {
      categoryId: category.categoryId,
      categoryName: category.categoryName,
      current: spending(category.amount),
      previous: 0,
      change: 0,
      percentageChange: null,
    });
  });
  (previous.allCategorySpending || previous.topCategories).forEach(category => {
    const existing = categories.get(category.categoryId);
    categories.set(category.categoryId, {
      categoryId: category.categoryId,
      categoryName: existing?.categoryName || category.categoryName,
      current: existing?.current || 0,
      previous: spending(category.amount),
      change: 0,
      percentageChange: null,
    });
  });

  const changes = Array.from(categories.values())
    .map(category => ({
      ...category,
      change: category.current - category.previous,
      percentageChange: percentageChange(category.current, category.previous),
    }))
    .filter(category => Math.abs(category.change) >= 0.005);

  return {
    previousYear: previous.year,
    samePeriod,
    income: {
      current: current.totalIncome,
      previous: previous.totalIncome,
      change: current.totalIncome - previous.totalIncome,
      percentageChange: percentageChange(current.totalIncome, previous.totalIncome),
    },
    expenses: {
      current: current.totalExpenses,
      previous: previous.totalExpenses,
      change: current.totalExpenses - previous.totalExpenses,
      percentageChange: percentageChange(current.totalExpenses, previous.totalExpenses),
    },
    netSavings: {
      current: current.netSavings,
      previous: previous.netSavings,
      change: current.netSavings - previous.netSavings,
    },
    savingsRate: {
      current: current.savingsRate,
      previous: previous.savingsRate,
      change: current.savingsRate - previous.savingsRate,
    },
    monthly: current.monthlyData.map((month, index) => ({
      month: month.month,
      current: month.expenses,
      previous: previous.monthlyData[index]?.expenses || 0,
    })),
    biggestIncreases: changes
      .filter(category => category.change > 0)
      .sort((a, b) => b.change - a.change)
      .slice(0, 5),
    biggestDecreases: changes
      .filter(category => category.change < 0)
      .sort((a, b) => a.change - b.change)
      .slice(0, 5),
  };
}

import { describe, it, expect, vi } from 'vitest';

import { createMockWrappedData, createMockSpendingVelocity } from '../test-utils/mockData';
import {
  budgetHeadline,
  calendarHeadline,
  categoriesHeadline,
  highlightsHeadline,
  monthlyHeadline,
  netWorthHeadline,
  payeesHeadline,
  savingsHeadline,
} from './headlines';

const base = createMockWrappedData({ currencySymbol: '£' });

describe('page headlines', () => {
  it('says whether money was kept or overspent', () => {
    expect(
      savingsHeadline({
        ...base,
        totalIncome: 1000,
        totalExpenses: 600,
        netSavings: 400,
        savingsRate: 40,
      }),
    ).toEqual({
      headline: 'You kept 40% of what came in',
      detail: '£400 saved from £1,000 of income',
    });
    expect(
      savingsHeadline({
        ...base,
        totalIncome: 1000,
        totalExpenses: 1250,
        netSavings: -250,
        savingsRate: -25,
      }).headline,
    ).toBe('You spent £250 more than came in');
    expect(
      savingsHeadline({
        ...base,
        totalIncome: 0,
        totalExpenses: 300,
        netSavings: -300,
        savingsRate: 0,
      }).headline,
    ).toBe('You spent £300 this year');
  });

  it('names the payee paid most, and the one paid most often', () => {
    const payees = [
      { payee: 'Landlord', amount: 9600, transactionCount: 12 },
      { payee: 'Cafe', amount: 400, transactionCount: 90 },
      { payee: 'Transfer: Savings', amount: 20000, transactionCount: 200 },
      { payee: 'Unknown', amount: 50000, transactionCount: 300 },
      { payee: 'Starting Balance', amount: 50000, transactionCount: 1 },
    ];

    expect(payeesHeadline({ ...base, allPayees: payees, topPayees: payees })).toEqual({
      headline: 'You paid Landlord £9,600, more than anyone else',
      detail: 'But you paid Cafe most often: 90 times',
    });
    expect(
      payeesHeadline({ ...base, allPayees: [payees[0]], topPayees: [payees[0]] })?.detail,
    ).toBe('It was also who you paid most often: 12 times');
    expect(payeesHeadline({ ...base, allPayees: [], topPayees: [] })).toBeNull();
  });

  it('describes net worth, the budget and the biggest category', () => {
    expect(netWorthHeadline({ ...base, netWorth: undefined })).toBeNull();
    expect(
      budgetHeadline({
        ...base,
        budgetComparison: { ...base.budgetComparison!, overallBudgeted: 1000, overallActual: 1300 },
      })?.headline,
    ).toBe('You went £300 over budget');
    expect(
      categoriesHeadline({
        ...base,
        topCategories: [
          { categoryId: 'rent', categoryName: 'Rent', amount: 9600, percentage: 41.6 },
        ],
      }),
    ).toEqual({
      headline: 'Rent was your biggest category',
      detail: '£9,600, 42% of everything you spent',
    });
  });

  it('picks out the priciest month and counts spending days', () => {
    const monthlyData = [
      { month: 'January', income: 0, expenses: 500, netSavings: -500 },
      { month: 'February', income: 0, expenses: 1200, netSavings: -1200 },
      { month: 'March', income: 0, expenses: 0, netSavings: 0 },
    ];
    expect(monthlyHeadline({ ...base, monthlyData })).toEqual({
      headline: 'February was your most expensive month',
      detail: '£1,200 went out. January was the quietest, at £500',
    });
    expect(
      calendarHeadline({
        ...base,
        daysElapsed: 100,
        spendingVelocity: createMockSpendingVelocity({ spendingDays: 64 }),
      }),
    ).toEqual({
      headline: 'You spent money on 64 of 100 days',
      detail: 'That leaves 36 days when nothing went out',
    });
  });

  it('does not call a month that is still in progress the quietest', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 6)); // 6 December 2026
    const monthlyData = [
      { month: 'October', income: 0, expenses: 900, netSavings: -900 },
      { month: 'November', income: 0, expenses: 1200, netSavings: -1200 },
      { month: 'December', income: 0, expenses: 315, netSavings: -315 },
    ];
    try {
      expect(monthlyHeadline({ ...base, year: 2026, monthlyData })?.detail).toBe(
        '£1,200 went out. October was the quietest, at £900',
      );
      // Last year's December was a whole month
      expect(monthlyHeadline({ ...base, year: 2025, monthlyData })?.detail).toBe(
        '£1,200 went out. December was the quietest, at £315',
      );
      // With no other completed month there is no quietest to name
      expect(monthlyHeadline({ ...base, year: 2026, monthlyData: monthlyData.slice(1) })).toEqual({
        headline: 'November was your most expensive month',
        detail: '£1,200 went out',
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('has nothing to say about highlights without a purchase', () => {
    expect(highlightsHeadline({ ...base, highlights: undefined })).toBeNull();
  });
});

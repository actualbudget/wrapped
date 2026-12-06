import { describe, it, expect } from 'vitest';

import { calculateHighlights, findRecurringPayments, type HighlightExpense } from './highlights';

const expense = (overrides: Partial<HighlightExpense>): HighlightExpense => ({
  date: '2026-01-15',
  amount: 10,
  payee: 'Shop',
  category: 'General',
  isTransfer: false,
  ...overrides,
});

const monthly = (payee: string, amount: number, months: number): HighlightExpense[] =>
  Array.from({ length: months }, (_, index) =>
    expense({ payee, amount, date: `2026-${String(index + 1).padStart(2, '0')}-01` }),
  );

const context = { totalIncome: 1000, totalExpenses: 900, savingsRate: 10, daysElapsed: 365 };

describe('findRecurringPayments', () => {
  it('finds payees paid about monthly for a similar amount', () => {
    const recurring = findRecurringPayments([
      ...monthly('Landlord', 800, 12),
      ...monthly('Streaming', 10, 7),
    ]);

    expect(recurring).toEqual([
      { payee: 'Landlord', monthlyAmount: 800, months: 12, total: 9600 },
      { payee: 'Streaming', monthlyAmount: 10, months: 7, total: 70 },
    ]);
  });

  it('ignores payees paid in too few months, too often, or for varying amounts', () => {
    const groceries = Array.from({ length: 40 }, (_, index) =>
      expense({
        payee: 'Grocer',
        date: `2026-${String((index % 10) + 1).padStart(2, '0')}-0${(index % 4) + 1}`,
      }),
    );
    const varying = monthly('Energy', 50, 8).map((e, index) => ({ ...e, amount: 50 + index * 20 }));

    expect(findRecurringPayments([...monthly('Gym', 30, 5), ...groceries, ...varying])).toEqual([]);
  });

  it('ignores transfers and unnamed payees', () => {
    const transfers = monthly('Transfer: Savings', 500, 12).map(e => ({ ...e, isTransfer: true }));

    expect(findRecurringPayments([...transfers, ...monthly('Unknown', 20, 12)])).toEqual([]);
  });
});

describe('calculateHighlights', () => {
  it('picks the biggest purchase and the most expensive day, leaving out transfers', () => {
    const highlights = calculateHighlights(
      [
        expense({ date: '2026-03-01', amount: 400, payee: 'Garage', category: 'Car' }),
        expense({ date: '2026-05-05', amount: 250, payee: 'Hotel' }),
        expense({ date: '2026-05-05', amount: 200, payee: 'Airline' }),
        expense({ date: '2026-06-01', amount: 5000, payee: 'Transfer: ISA', isTransfer: true }),
      ],
      context,
    );

    expect(highlights.biggestPurchase).toEqual({
      payee: 'Garage',
      category: 'Car',
      amount: 400,
      date: '2026-03-01',
    });
    expect(highlights.mostExpensiveDay).toEqual({
      date: '2026-05-05',
      amount: 450,
      transactionCount: 2,
    });
  });

  it('copes with no spending at all', () => {
    const highlights = calculateHighlights([], { ...context, totalExpenses: 0 });

    expect(highlights.biggestPurchase).toBeNull();
    expect(highlights.mostExpensiveDay).toBeNull();
    expect(highlights.recurringTotal).toBe(0);
    expect(highlights.personality.title).toBeTruthy();
  });

  it('chooses a personality from the shape of the year', () => {
    const title = (
      expenses: HighlightExpense[],
      overrides: Partial<Parameters<typeof calculateHighlights>[1]> = {},
    ) => calculateHighlights(expenses, { ...context, ...overrides }).personality.title;

    expect(title([expense({})], { savingsRate: 45 })).toBe('The Squirrel');
    expect(title([expense({})], { savingsRate: -5 })).toBe('The Big Spender');
    expect(title([expense({})], { topCategory: { name: 'Rent', percentage: 55 } })).toBe(
      'The Specialist',
    );
    // 2026-01-17 is a Saturday
    expect(title([expense({ date: '2026-01-17', amount: 90 }), expense({ amount: 10 })])).toBe(
      'The Weekend Warrior',
    );
    expect(title(monthly('Landlord', 50, 12), { totalExpenses: 600 })).toBe(
      'The Creature of Habit',
    );
    expect(title([expense({})], { daysElapsed: 30 })).toBe('The Minimalist');
  });
});

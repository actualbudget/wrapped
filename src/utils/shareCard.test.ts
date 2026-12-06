import { describe, it, expect } from 'vitest';

import { createMockWrappedData } from '../test-utils/mockData';
import { buildShareCardModel, drawShareCard } from './shareCard';

const data = createMockWrappedData({
  year: 2026,
  currencySymbol: '£',
  totalIncome: 60000,
  totalExpenses: 36000,
  netSavings: 24000,
  savingsRate: 40,
  topCategories: [
    { categoryId: 'c1', categoryName: 'Rent', amount: 18000, percentage: 50 },
    { categoryId: 'c2', categoryName: 'Groceries', amount: 9000, percentage: 25 },
    { categoryId: 'c3', categoryName: 'Salary', amount: -60000, percentage: -166 },
  ],
  allPayees: [
    { payee: 'Landlord', amount: 18000, transactionCount: 12 },
    { payee: 'Corner Shop', amount: 4000, transactionCount: 150 },
    { payee: 'Transfer: Savings', amount: 9000, transactionCount: 300 },
    { payee: 'Unknown', amount: 500, transactionCount: 400 },
    { payee: 'Employer', amount: -60000, transactionCount: 500 },
  ],
});

describe('buildShareCardModel', () => {
  it('carries the spending personality when there is one', () => {
    const highlights = {
      biggestPurchase: null,
      mostExpensiveDay: null,
      recurringPayments: [],
      recurringTotal: 0,
      personality: { title: 'The Squirrel', description: 'You kept 47% of everything.' },
    };

    expect(buildShareCardModel(createMockWrappedData({ highlights })).personality).toBe(
      'The Squirrel',
    );
    expect(
      buildShareCardModel(createMockWrappedData({ highlights: undefined })).personality,
    ).toBeUndefined();
  });

  it('leads with the savings rate and includes the money totals', () => {
    const model = buildShareCardModel(data);

    expect(model.year).toBe(2026);
    expect(model.hero).toEqual({ value: '+40.0%', label: 'savings rate' });
    expect(model.moneyStats.map(s => `${s.label}: ${s.value}`)).toEqual([
      'Income: £60,000',
      'Spent: £36,000',
      'Saved: £24,000',
    ]);
    expect(model.moneyStats[2].tone).toBe('positive');
  });

  it('lists only categories with net spending, scaled to the largest', () => {
    const model = buildShareCardModel(data);

    expect(model.topCategories).toEqual([
      { name: 'Rent', barFraction: 1, percentage: '50%', amount: '£18,000' },
      { name: 'Groceries', barFraction: 0.5, percentage: '25%', amount: '£9,000' },
    ]);
  });

  it('picks the most-visited real payee, ignoring transfers, unknowns and income', () => {
    const model = buildShareCardModel(data);

    expect(model.funStats).toContainEqual({ label: 'Most visited', value: 'Corner Shop' });
  });

  it('includes no sums of money when amounts are hidden', () => {
    const model = buildShareCardModel(data, { hideAmounts: true });

    expect(model.moneyStats).toEqual([]);
    expect(model.topCategories.every(c => c.amount === undefined)).toBe(true);
    expect(model.hero.value).toBe('+40.0%');
    expect(JSON.stringify(model)).not.toContain('£');
  });

  it('labels a year that ended overspent', () => {
    const model = buildShareCardModel({
      ...data,
      totalExpenses: 70000,
      netSavings: -10000,
      savingsRate: -16.7,
    });

    expect(model.hero.value).toBe('-16.7%');
    expect(model.moneyStats[2]).toEqual({
      label: 'Overspent',
      value: '£10,000',
      tone: 'negative',
    });
  });

  it('falls back to the transaction count when there is no income', () => {
    const model = buildShareCardModel({ ...data, totalIncome: 0, savingsRate: 0 });

    expect(model.hero.label).toBe('transactions tracked');
    expect(model.funStats.some(s => s.label === 'Transactions')).toBe(false);
  });
});

describe('drawShareCard', () => {
  it('sizes the canvas and tolerates a missing 2D context', () => {
    const canvas = document.createElement('canvas');
    canvas.getContext = () => null;

    expect(() => drawShareCard(canvas, buildShareCardModel(data))).not.toThrow();
    expect(canvas.width).toBe(1080);
    expect(canvas.height).toBe(1350);
  });
});

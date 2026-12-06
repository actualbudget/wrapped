import { describe, it, expect } from 'vitest';

import type { AccountBalance } from '../types';
import { calculateNetWorth } from './netWorth';

const account = (overrides: Partial<AccountBalance>): AccountBalance => ({
  accountId: 'a',
  accountName: 'Account',
  offbudget: false,
  closed: false,
  opening: 0,
  closing: 0,
  addedBalance: 0,
  ...overrides,
});

describe('calculateNetWorth', () => {
  it('returns undefined when no account ever held a balance', () => {
    expect(calculateNetWorth([])).toBeUndefined();
    expect(calculateNetWorth([account({})])).toBeUndefined();
  });

  it('adds up opening and closing balances across every account', () => {
    const netWorth = calculateNetWorth([
      account({ accountId: 'chk', opening: 1000, closing: 400 }),
      account({
        accountId: 'isa',
        offbudget: true,
        opening: 10000,
        closing: 13000,
      }),
      account({ accountId: 'loan', offbudget: true, opening: -5000, closing: -4000 }),
    ])!;

    expect(netWorth.opening).toBe(6000);
    expect(netWorth.closing).toBe(9400);
    expect(netWorth.change).toBe(3400);
    expect(netWorth.changePercentage).toBeCloseTo(56.67, 1);
    expect(netWorth.onBudgetChange).toBe(-600);
    expect(netWorth.offBudgetChange).toBe(4000);
  });

  it('reports the starting balances of accounts added during the year', () => {
    const netWorth = calculateNetWorth([
      account({ accountId: 'chk', opening: 1000, closing: 16000 }),
      // A loan entered as a starting balance this year, then part repaid
      account({
        accountId: 'loan',
        offbudget: true,
        opening: 0,
        closing: -14000,
        addedBalance: -15000,
      }),
    ])!;

    expect(netWorth.opening).toBe(1000);
    expect(netWorth.change).toBe(1000);
    expect(netWorth.addedDuringYear).toBe(-15000);
  });

  it('lists accounts by size of change and drops ones that were always empty', () => {
    const netWorth = calculateNetWorth([
      account({ accountId: 'small', opening: 100, closing: 150 }),
      account({ accountId: 'empty' }),
      account({ accountId: 'big', opening: 5000, closing: 1000 }),
      account({ accountId: 'closed', closed: true, opening: 300, closing: 0 }),
    ])!;

    expect(netWorth.accounts.map(a => a.accountId)).toEqual(['big', 'closed', 'small']);
  });

  it('gives no percentage when the year started at or below zero', () => {
    expect(
      calculateNetWorth([account({ opening: -100, closing: 500 })])!.changePercentage,
    ).toBeNull();
  });
});

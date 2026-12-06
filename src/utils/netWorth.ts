import type { AccountBalance, NetWorthData } from '../types';

const isZero = (amount: number) => Math.abs(amount) < 0.005;

/**
 * Turn start- and end-of-year account balances into the net worth story for the year.
 * Returns undefined when no account ever held a balance.
 */
export function calculateNetWorth(balances: AccountBalance[]): NetWorthData | undefined {
  const accounts = balances
    .filter(account => !isZero(account.opening) || !isZero(account.closing))
    .map(account => ({ ...account, change: account.closing - account.opening }))
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));

  if (accounts.length === 0) {
    return undefined;
  }

  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const opening = sum(accounts.map(a => a.opening));
  const closing = sum(accounts.map(a => a.closing));
  const change = closing - opening;
  const offBudgetChange = sum(accounts.filter(a => a.offbudget).map(a => a.change));

  return {
    opening,
    closing,
    change,
    changePercentage: opening > 0 ? (change / opening) * 100 : null,
    onBudgetChange: change - offBudgetChange,
    offBudgetChange,
    addedDuringYear: sum(accounts.map(a => a.addedBalance)),
    accounts,
  };
}

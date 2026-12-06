import type { PayeeSpending, WrappedData } from '../types';
import { formatMoney } from './format';

/**
 * The sentence each page leads with. A page's headline says the one thing worth knowing;
 * the chart beneath backs it up. Each returns null when the data cannot support a sentence,
 * and the page falls back to its plain title.
 */

interface Headline {
  headline: string;
  detail?: string;
}

export function netWorthHeadline(data: WrappedData): Headline | null {
  const netWorth = data.netWorth;
  if (!netWorth) return null;
  const amount = formatMoney(Math.abs(netWorth.change), data.currencySymbol);
  if (Math.round(netWorth.change) === 0) {
    return { headline: `Your net worth held steady in ${data.year}` };
  }
  return {
    headline:
      netWorth.change > 0 ? `Your net worth grew by ${amount}` : `Your net worth fell by ${amount}`,
    detail: 'Everything you own, less what you owe',
  };
}

export function savingsHeadline(data: WrappedData): Headline {
  const symbol = data.currencySymbol;
  if (data.totalIncome <= 0) {
    return { headline: `You spent ${formatMoney(data.totalExpenses, symbol)} this year` };
  }
  if (data.netSavings >= 0) {
    return {
      headline: `You kept ${Math.round(data.savingsRate)}% of what came in`,
      detail: `${formatMoney(data.netSavings, symbol)} saved from ${formatMoney(data.totalIncome, symbol)} of income`,
    };
  }
  return {
    headline: `You spent ${formatMoney(-data.netSavings, symbol)} more than came in`,
    detail: `${formatMoney(data.totalExpenses, symbol)} out against ${formatMoney(data.totalIncome, symbol)} in`,
  };
}

export function categoriesHeadline(data: WrappedData): Headline | null {
  const top = data.topCategories.find(category => category.amount > 0);
  if (!top) return null;
  return {
    headline: `${top.categoryName} was your biggest category`,
    detail: `${formatMoney(top.amount, data.currencySymbol)}, ${Math.round(top.percentage)}% of everything you spent`,
  };
}

/** A starting balance is how an account was opened, not someone who was paid */
export const isStartingBalance = (payee: string) =>
  payee.trim().toLowerCase() === 'starting balance';

/** Transfers are labelled with the account they went to: "Transfer: Savings" */
export const isTransferPayee = (payee: string) => payee.startsWith('Transfer: ');

/** Payees worth naming in a sentence: real ones that were paid something */
function namedPayees(data: WrappedData): PayeeSpending[] {
  return (data.allPayees || data.topPayees).filter(
    payee =>
      payee.amount > 0 &&
      payee.payee.trim() !== '' &&
      payee.payee !== 'Unknown' &&
      !isStartingBalance(payee.payee) &&
      !isTransferPayee(payee.payee) &&
      !payee.payee.startsWith('deleted: '),
  );
}

const times = (count: number) => (count === 1 ? 'once' : `${count.toLocaleString('en-US')} times`);

export function payeesHeadline(data: WrappedData): Headline | null {
  const payees = namedPayees(data);
  if (payees.length === 0) return null;
  const mostSpent = payees.reduce((max, payee) => (payee.amount > max.amount ? payee : max));
  const mostVisited = payees.reduce((max, payee) =>
    payee.transactionCount > max.transactionCount ? payee : max,
  );
  const headline = `You paid ${mostSpent.payee} ${formatMoney(mostSpent.amount, data.currencySymbol)}, more than anyone else`;
  if (mostVisited.payee === mostSpent.payee) {
    return {
      headline,
      detail: `It was also who you paid most often: ${times(mostVisited.transactionCount)}`,
    };
  }
  return {
    headline,
    detail: `But you paid ${mostVisited.payee} most often: ${times(mostVisited.transactionCount)}`,
  };
}

const MONTH_NAMES = [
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
];

export function monthlyHeadline(data: WrappedData): Headline | null {
  const spendingMonths = data.monthlyData.filter(month => month.expenses > 0);
  if (spendingMonths.length < 2) return null;
  const priciest = spendingMonths.reduce((max, month) =>
    month.expenses > max.expenses ? month : max,
  );
  // A month still in progress can already be the most expensive, but it is only quiet
  // because it has not finished, so the quietest is chosen from completed months
  const today = new Date();
  const monthInProgress = today.getFullYear() === data.year ? today.getMonth() : 12;
  const completedMonths = spendingMonths.filter(
    month => MONTH_NAMES.indexOf(month.month) < monthInProgress && month !== priciest,
  );
  const symbol = data.currencySymbol;
  const spent = `${formatMoney(priciest.expenses, symbol)} went out`;
  if (completedMonths.length === 0) {
    return { headline: `${priciest.month} was your most expensive month`, detail: spent };
  }
  const cheapest = completedMonths.reduce((min, month) =>
    month.expenses < min.expenses ? month : min,
  );
  return {
    headline: `${priciest.month} was your most expensive month`,
    detail: `${spent}. ${cheapest.month} was the quietest, at ${formatMoney(cheapest.expenses, symbol)}`,
  };
}

export function calendarHeadline(data: WrappedData): Headline | null {
  const spendingDays = data.spendingVelocity.spendingDays;
  const days = data.daysElapsed || data.calendarData.length;
  if (spendingDays === undefined || !days) return null;
  const quiet = Math.max(0, days - spendingDays);
  return {
    headline: `You spent money on ${spendingDays} of ${days} days`,
    detail:
      quiet > 0
        ? `That leaves ${quiet} ${quiet === 1 ? 'day' : 'days'} when nothing went out`
        : 'Not a single day went by without spending',
  };
}

export function budgetHeadline(data: WrappedData): Headline | null {
  const budget = data.budgetComparison;
  if (!budget || budget.overallBudgeted <= 0) return null;
  const symbol = data.currencySymbol;
  const difference = budget.overallBudgeted - budget.overallActual;
  const detail = `${formatMoney(budget.overallActual, symbol)} spent of ${formatMoney(budget.overallBudgeted, symbol)} budgeted`;
  if (Math.round(difference) === 0) {
    return { headline: 'You spent exactly what you budgeted', detail };
  }
  return {
    headline:
      difference > 0
        ? `You came in ${formatMoney(difference, symbol)} under budget`
        : `You went ${formatMoney(-difference, symbol)} over budget`,
    detail,
  };
}

export function highlightsHeadline(data: WrappedData): Headline | null {
  const biggest = data.highlights?.biggestPurchase;
  if (!biggest) return null;
  const amount = formatMoney(biggest.amount, data.currencySymbol);
  const where = biggest.payee === 'Unknown' ? biggest.category : biggest.payee;
  return {
    headline: `Your biggest purchase was ${amount}`,
    detail: where ? `It went to ${where}` : undefined,
  };
}

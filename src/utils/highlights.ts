import { getDay, parseISO } from 'date-fns';

import type { Highlights, RecurringPayment } from '../types';

export interface HighlightExpense {
  date: string; // yyyy-MM-dd
  amount: number; // Positive, in currency units
  payee: string;
  category: string;
  isTransfer: boolean;
}

interface HighlightContext {
  totalIncome: number;
  totalExpenses: number;
  savingsRate: number;
  daysElapsed: number;
  topCategory?: { name: string; percentage: number };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

/**
 * Payees paid about once a month for a similar amount: rent, bills, subscriptions.
 * A payee qualifies when it was paid in at least six different months, no more than about
 * once a month on average, and every payment is within 25% of the typical one.
 */
export function findRecurringPayments(expenses: HighlightExpense[]): RecurringPayment[] {
  const byPayee = new Map<string, HighlightExpense[]>();
  expenses.forEach(expense => {
    if (expense.isTransfer || !expense.payee || expense.payee === 'Unknown') return;
    const list = byPayee.get(expense.payee) || [];
    list.push(expense);
    byPayee.set(expense.payee, list);
  });

  const recurring: RecurringPayment[] = [];
  byPayee.forEach((payments, payee) => {
    const months = new Set(payments.map(p => p.date.slice(0, 7))).size;
    if (months < 6 || payments.length > months * 1.5) return;
    const typical = median(payments.map(p => p.amount));
    if (typical <= 0) return;
    if (payments.some(p => Math.abs(p.amount - typical) > typical * 0.25)) return;
    recurring.push({
      payee,
      monthlyAmount: typical,
      months,
      total: payments.reduce((sum, p) => sum + p.amount, 0),
    });
  });

  return recurring.sort((a, b) => b.total - a.total);
}

function pickPersonality(
  expenses: HighlightExpense[],
  recurringTotal: number,
  context: HighlightContext,
): Highlights['personality'] {
  const { totalIncome, totalExpenses, savingsRate, daysElapsed, topCategory } = context;
  const purchases = expenses.filter(e => !e.isTransfer);
  const spent = purchases.reduce((sum, e) => sum + e.amount, 0);
  const weekendSpent = purchases
    .filter(e => {
      const day = getDay(parseISO(e.date));
      return day === 0 || day === 6;
    })
    .reduce((sum, e) => sum + e.amount, 0);
  const weekendShare = spent > 0 ? (weekendSpent / spent) * 100 : 0;
  const spendingDays = new Set(purchases.map(e => e.date)).size;
  const quietDays = Math.max(0, daysElapsed - spendingDays);

  if (totalIncome > 0 && savingsRate >= 40) {
    return {
      title: 'The Squirrel',
      description: `You kept ${Math.round(savingsRate)}% of everything that came in.`,
    };
  }
  if (totalIncome > 0 && savingsRate < 0) {
    return {
      title: 'The Big Spender',
      description: 'More went out than came in this year.',
    };
  }
  if (topCategory && topCategory.percentage >= 40) {
    return {
      title: 'The Specialist',
      description: `${topCategory.name} took ${Math.round(topCategory.percentage)}% of your spending.`,
    };
  }
  if (weekendShare >= 45) {
    return {
      title: 'The Weekend Warrior',
      description: `${Math.round(weekendShare)}% of your spending happened on Saturdays and Sundays.`,
    };
  }
  if (totalExpenses > 0 && recurringTotal / totalExpenses >= 0.5) {
    return {
      title: 'The Creature of Habit',
      description: 'Over half of your spending went on the same regular payments.',
    };
  }
  if (daysElapsed > 0 && purchases.length / daysElapsed >= 2) {
    return {
      title: 'The Little-and-Often Spender',
      description: `${purchases.length.toLocaleString('en-US')} purchases, about ${(purchases.length / daysElapsed).toFixed(1)} a day.`,
    };
  }
  if (daysElapsed > 0 && quietDays / daysElapsed >= 0.5) {
    return {
      title: 'The Minimalist',
      description: `You spent nothing at all on ${quietDays} days.`,
    };
  }
  return {
    title: 'The Steady Hand',
    description: 'No extremes: a balanced year of spending.',
  };
}

/**
 * The stand-out moments of the year. Transfers between accounts are not purchases, so
 * they are left out of everything here.
 */
export function calculateHighlights(
  expenses: HighlightExpense[],
  context: HighlightContext,
): Highlights {
  const purchases = expenses.filter(e => !e.isTransfer);

  const biggest = purchases.reduce<HighlightExpense | null>(
    (max, e) => (!max || e.amount > max.amount ? e : max),
    null,
  );

  const byDay = new Map<string, { amount: number; transactionCount: number }>();
  purchases.forEach(e => {
    const day = byDay.get(e.date) || { amount: 0, transactionCount: 0 };
    byDay.set(e.date, {
      amount: day.amount + e.amount,
      transactionCount: day.transactionCount + 1,
    });
  });
  let mostExpensiveDay: Highlights['mostExpensiveDay'] = null;
  byDay.forEach((day, date) => {
    if (!mostExpensiveDay || day.amount > mostExpensiveDay.amount) {
      mostExpensiveDay = { date, ...day };
    }
  });

  const recurringPayments = findRecurringPayments(expenses);
  const recurringTotal = recurringPayments.reduce((sum, p) => sum + p.total, 0);

  return {
    biggestPurchase: biggest
      ? {
          payee: biggest.payee,
          category: biggest.category,
          amount: biggest.amount,
          date: biggest.date,
        }
      : null,
    mostExpensiveDay,
    recurringPayments,
    recurringTotal,
    personality: pickPersonality(expenses, recurringTotal, context),
  };
}

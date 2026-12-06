import { getDay, parseISO } from 'date-fns';

import type { Highlights, PersonalityTrait, RecurringPayment } from '../types';

export interface HighlightExpense {
  date: string; // yyyy-MM-dd
  amount: number; // Positive, in currency units
  payee: string;
  category: string;
  isTransfer: boolean;
  schedule?: string; // Id of the Actual schedule that made the payment, if any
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

const MIN_SCHEDULED_MONTHS = 3;
const MIN_UNSCHEDULED_MONTHS = 6;
const AMOUNT_TOLERANCE = 0.25;
const DAY_TOLERANCE = 5;

const monthsOf = (payments: HighlightExpense[]) => new Set(payments.map(p => p.date.slice(0, 7)));

/** Whether every payment falls within a few days of the same day of the month */
function sameTimeOfMonth(payments: HighlightExpense[]): boolean {
  const days = payments.map(p => Number(p.date.slice(8, 10)));
  // Distance wraps round the month end, so the 30th and the 2nd are close
  const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 31 - Math.abs(a - b));
  return days.some(anchor => days.every(day => apart(anchor, day) <= DAY_TOLERANCE));
}

/** Split one payee's payments into groups of a similar amount (separate subscriptions) */
function groupBySimilarAmount(payments: HighlightExpense[]): HighlightExpense[][] {
  const groups: HighlightExpense[][] = [];
  [...payments]
    .sort((a, b) => a.amount - b.amount)
    .forEach(payment => {
      const current = groups[groups.length - 1];
      if (current && payment.amount <= current[0].amount * (1 + AMOUNT_TOLERANCE)) {
        current.push(payment);
      } else {
        groups.push([payment]);
      }
    });
  return groups;
}

const firstDate = (payments: HighlightExpense[]) =>
  payments.reduce((min, p) => (p.date < min ? p.date : min), payments[0].date);
const lastDate = (payments: HighlightExpense[]) =>
  payments.reduce((max, p) => (p.date > max ? p.date : max), payments[0].date);

/**
 * A subscription whose price changed shows up as two groups, one ending before the other
 * starts. Join those when together they still land at the same time of the month.
 */
function joinPriceChanges(groups: HighlightExpense[][]): HighlightExpense[][] {
  const ordered = groups
    .filter(group => group.length >= 2)
    .sort((a, b) => firstDate(a).localeCompare(firstDate(b)));
  const singles = groups.filter(group => group.length < 2);
  const joined: HighlightExpense[][] = [];
  ordered.forEach(group => {
    const earlier = joined.find(
      candidate =>
        lastDate(candidate) < firstDate(group) &&
        sameTimeOfMonth(candidate) &&
        sameTimeOfMonth([...candidate, ...group]),
    );
    if (earlier) {
      earlier.push(...group);
    } else {
      joined.push([...group]);
    }
  });
  return [...joined, ...singles];
}

function toRecurring(payee: string, payments: HighlightExpense[]): RecurringPayment {
  return {
    payee,
    monthlyAmount: median(payments.map(p => p.amount)),
    months: monthsOf(payments).size,
    payments: payments.length,
    total: payments.reduce((sum, p) => sum + p.amount, 0),
  };
}

/**
 * Regular payments: rent, bills, subscriptions. Two ways to qualify:
 * - payments made from one of Actual's schedules, in at least three different months
 * - otherwise, payments to one payee for a similar amount, at the same time of the month,
 *   about once a month, in at least six different months. A payee can have several of
 *   these (separate subscriptions), and a price change part-way through is allowed.
 * Transfers are never regular payments.
 */
export function findRecurringPayments(expenses: HighlightExpense[]): RecurringPayment[] {
  const purchases = expenses.filter(
    expense => !expense.isTransfer && expense.payee && expense.payee !== 'Unknown',
  );
  const recurring: RecurringPayment[] = [];

  const bySchedule = new Map<string, HighlightExpense[]>();
  purchases.forEach(expense => {
    if (!expense.schedule) return;
    bySchedule.set(expense.schedule, [...(bySchedule.get(expense.schedule) || []), expense]);
  });
  const scheduled = new Set<HighlightExpense>();
  bySchedule.forEach(payments => {
    if (monthsOf(payments).size < MIN_SCHEDULED_MONTHS) return;
    payments.forEach(payment => scheduled.add(payment));
    // The latest payment carries the payee's current name
    const latest = payments.reduce((a, b) => (b.date > a.date ? b : a));
    recurring.push(toRecurring(latest.payee, payments));
  });

  const byPayee = new Map<string, HighlightExpense[]>();
  purchases.forEach(expense => {
    if (scheduled.has(expense)) return;
    byPayee.set(expense.payee, [...(byPayee.get(expense.payee) || []), expense]);
  });
  byPayee.forEach((payments, payee) => {
    joinPriceChanges(groupBySimilarAmount(payments)).forEach(group => {
      const months = monthsOf(group).size;
      if (months < MIN_UNSCHEDULED_MONTHS || group.length > months * 1.5) return;
      if (!sameTimeOfMonth(group)) return;
      recurring.push(toRecurring(payee, group));
    });
  });

  return recurring.sort((a, b) => b.total - a.total);
}

/** The measurements the personality is chosen from */
function spendingShape(expenses: HighlightExpense[], daysElapsed: number) {
  const purchases = expenses.filter(e => !e.isTransfer);
  const spent = purchases.reduce((sum, e) => sum + e.amount, 0);
  const weekendSpent = purchases
    .filter(e => {
      const day = getDay(parseISO(e.date));
      return day === 0 || day === 6;
    })
    .reduce((sum, e) => sum + e.amount, 0);
  const spendingDays = new Set(purchases.map(e => e.date)).size;
  return {
    purchases,
    weekendShare: spent > 0 ? (weekendSpent / spent) * 100 : 0,
    quietDays: Math.max(0, daysElapsed - spendingDays),
  };
}

/**
 * How the year scored on each thing a personality can be based on, so the page can show
 * what the others would have needed. `share` is 0-1, for drawing a bar.
 */
function personalityTraits(
  expenses: HighlightExpense[],
  recurringTotal: number,
  context: HighlightContext,
): PersonalityTrait[] {
  const { totalIncome, totalExpenses, savingsRate, daysElapsed, topCategory } = context;
  const { purchases, weekendShare, quietDays } = spendingShape(expenses, daysElapsed);
  const percent = (value: number) => `${Math.round(value)}%`;
  const share = (value: number) => Math.min(1, Math.max(0, value / 100));
  const traits: PersonalityTrait[] = [];

  if (totalIncome > 0) {
    traits.push({
      label: 'Kept of what came in',
      value: percent(savingsRate),
      share: share(savingsRate),
    });
  }
  if (topCategory) {
    traits.push({
      // Not named here: the bar is about how concentrated spending was, whichever category
      label: 'Went on your biggest category',
      value: percent(topCategory.percentage),
      share: share(topCategory.percentage),
    });
  }
  if (purchases.length > 0) {
    traits.push({
      label: 'Spent at weekends',
      value: percent(weekendShare),
      share: share(weekendShare),
    });
  }
  if (totalExpenses > 0) {
    const regularShare = (recurringTotal / totalExpenses) * 100;
    traits.push({
      label: 'Went on regular payments',
      value: percent(regularShare),
      share: share(regularShare),
    });
  }
  if (daysElapsed > 0) {
    const quietShare = (quietDays / daysElapsed) * 100;
    const perDay = purchases.length / daysElapsed;
    traits.push({
      label: 'Days with no spending',
      value: percent(quietShare),
      share: share(quietShare),
    });
    // Three purchases a day fills the bar
    traits.push({
      label: 'Purchases a day',
      value: perDay.toFixed(1),
      share: Math.min(1, perDay / 3),
    });
  }
  return traits;
}

function pickPersonality(
  expenses: HighlightExpense[],
  recurringTotal: number,
  context: HighlightContext,
): Highlights['personality'] {
  const { totalIncome, totalExpenses, savingsRate, daysElapsed, topCategory } = context;
  const { purchases, weekendShare, quietDays } = spendingShape(expenses, daysElapsed);

  if (totalIncome > 0 && savingsRate >= 40) {
    return {
      title: 'The Squirrel',
      emoji: '🐿️',
      description: `You kept ${Math.round(savingsRate)}% of everything that came in.`,
    };
  }
  if (totalIncome > 0 && savingsRate < 0) {
    return {
      title: 'The Big Spender',
      emoji: '💸',
      description: 'More went out than came in this year.',
    };
  }
  if (topCategory && topCategory.percentage >= 40) {
    return {
      title: 'The Specialist',
      emoji: '🎯',
      description: `${topCategory.name} took ${Math.round(topCategory.percentage)}% of your spending.`,
    };
  }
  if (weekendShare >= 45) {
    return {
      title: 'The Weekend Warrior',
      emoji: '🎉',
      description: `${Math.round(weekendShare)}% of your spending happened on Saturdays and Sundays.`,
    };
  }
  if (totalExpenses > 0 && recurringTotal / totalExpenses >= 0.5) {
    return {
      title: 'The Creature of Habit',
      emoji: '🔁',
      description: 'Over half of your spending went on the same regular payments.',
    };
  }
  if (daysElapsed > 0 && purchases.length / daysElapsed >= 2) {
    return {
      title: 'The Little-and-Often Spender',
      emoji: '☕',
      description: `${purchases.length.toLocaleString('en-US')} purchases, about ${(purchases.length / daysElapsed).toFixed(1)} a day.`,
    };
  }
  if (daysElapsed > 0 && quietDays / daysElapsed >= 0.5) {
    return {
      title: 'The Minimalist',
      emoji: '🧘',
      description: `You spent nothing at all on ${quietDays} days.`,
    };
  }
  return {
    title: 'The Steady Hand',
    emoji: '⚖️',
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

  // Between equal amounts (the same rent every month) the earliest is named, so the answer
  // does not depend on the order the transactions arrive in
  const biggest = purchases.reduce<HighlightExpense | null>(
    (max, e) =>
      !max || e.amount > max.amount || (e.amount === max.amount && e.date < max.date) ? e : max,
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
    personality: {
      ...pickPersonality(expenses, recurringTotal, context),
      traits: personalityTraits(expenses, recurringTotal, context),
    },
  };
}

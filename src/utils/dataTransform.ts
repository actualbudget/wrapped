import {
  format,
  parseISO,
  startOfYear,
  endOfYear,
  eachDayOfInterval,
  getDay,
  endOfWeek,
  eachWeekOfInterval,
  differenceInDays,
  endOfMonth,
  endOfDay,
} from 'date-fns';

import { integerToAmount } from '../services/fileApi';
import type {
  Transaction,
  MonthlyData,
  CategorySpending,
  PayeeSpending,
  CategoryTrend,
  TransactionStats,
  CalendarDay,
  WrappedData,
  Account,
  SpendingVelocity,
  DayOfWeekSpending,
  AccountBreakdown,
  SpendingStreaks,
  TransactionSizeDistribution,
  QuarterlyData,
  CategoryGrowth,
  SavingsMilestone,
  FutureProjection,
  BudgetAmount,
  BudgetComparisonData,
  BudgetType,
  CategoryBudget,
} from '../types';
import { DataTransformError, getErrorMessage, isDataTransformError } from '../types/errors';
import { SAVINGS_MILESTONE_THRESHOLDS, DEFAULT_YEAR, DAYS_PER_MONTH } from './constants';
import { calculateHighlights } from './highlights';

/** Extra inputs that only some callers have */
export interface TransformOptions {
  /** Category balances brought in from the end of the previous year (categoryId -> amount) */
  budgetCarryIn?: Map<string, number>;
  /** Envelope budgets keep leftover money month to month; tracking budgets do not */
  budgetType?: BudgetType;
}

const MONTHS = [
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

/**
 * Calculate budget comparison data
 */
function calculateBudgetComparison(
  expenseTransactions: Transaction[],
  incomeTransactions: Transaction[],
  transferTransactions: Transaction[],
  categories: Array<{
    id: string;
    name: string;
    tombstone?: boolean;
    group?: string;
    is_income?: boolean;
  }>,
  budgetData: BudgetAmount[],
  accountOffbudgetMap: Map<string, boolean>,
  categoryIdToName: Map<string, string>,
  categoryIdToGroup: Map<string, string>,
  payeeIdToTransferAcct: Map<string, string>,
  accountIdToName: Map<string, string>,
  categoryIdToTombstone: Map<string, boolean>,
  groupNameToTombstone: Map<string, boolean>,
  budgetCarryIn: Map<string, number> = new Map(),
  budgetType: BudgetType = 'envelope',
): BudgetComparisonData | undefined {
  if (!budgetData || budgetData.length === 0) {
    return undefined;
  }

  // Create a map of budget data: categoryId -> month -> budgetedAmount
  const budgetMap = new Map<string, Map<string, number>>();
  // Category/month pairs where Actual's "rollover overspending" option is switched on
  const rolloverOverspending = new Set<string>();
  budgetData.forEach(budget => {
    if (!budgetMap.has(budget.categoryId)) {
      budgetMap.set(budget.categoryId, new Map());
    }
    const categoryBudgets = budgetMap.get(budget.categoryId)!;
    categoryBudgets.set(budget.month, budget.budgetedAmount);
    if (budget.carryover) {
      rolloverOverspending.add(`${budget.categoryId}:${budget.month}`);
    }
  });

  // Calculate actual spending per category per month
  const actualSpendingMap = new Map<string, Map<string, number>>(); // categoryId -> month -> actualAmount

  // Include regular expense transactions
  expenseTransactions.forEach(t => {
    const date = parseISO(t.date);
    const monthName = MONTHS[date.getMonth()];
    const isOffBudget = accountOffbudgetMap.get(t.account) || false;

    let categoryId: string;
    if (!t.category || t.category === '') {
      // Check if this is a transfer
      const isTransfer = t.payee && payeeIdToTransferAcct.has(t.payee);
      if (isTransfer && t.payee) {
        const destinationAccountId = payeeIdToTransferAcct.get(t.payee);
        const destinationAccountName = destinationAccountId
          ? accountIdToName.get(destinationAccountId) || destinationAccountId
          : 'Unknown Account';
        categoryId = `transfer:${destinationAccountId || 'unknown'}`;
        // Store the display name in the categoryIdToName map for later use
        categoryIdToName.set(categoryId, `Transfer: ${destinationAccountName}`);
      } else if (isOffBudget) {
        categoryId = 'off-budget';
      } else {
        categoryId = 'uncategorized';
      }
    } else {
      categoryId = t.category;
    }

    if (!actualSpendingMap.has(categoryId)) {
      actualSpendingMap.set(categoryId, new Map());
    }
    const categorySpending = actualSpendingMap.get(categoryId)!;
    const currentAmount = categorySpending.get(monthName) || 0;
    categorySpending.set(monthName, currentAmount + integerToAmount(Math.abs(t.amount)));
  });

  // Create a Set of transaction IDs from expenseTransactions to avoid double-counting
  const expenseTransactionIds = new Set(expenseTransactions.map(t => t.id));

  // Include transfer transactions (only expense transfers, i.e., negative amounts)
  // BUT exclude transfers that are already in expenseTransactions to avoid double-counting
  transferTransactions.forEach(t => {
    // Only include transfers that are expenses (negative amounts)
    if (t.amount >= 0) return;

    // Skip if this transfer is already in expenseTransactions (to avoid double-counting)
    if (expenseTransactionIds.has(t.id)) return;

    const date = parseISO(t.date);
    const monthName = MONTHS[date.getMonth()];
    const isOffBudget = accountOffbudgetMap.get(t.account) || false;

    let categoryId: string;
    if (!t.category || t.category === '') {
      // This is a transfer, get the destination account name
      const destinationAccountId = t.payee ? payeeIdToTransferAcct.get(t.payee) : undefined;
      if (destinationAccountId) {
        const destinationAccountName =
          accountIdToName.get(destinationAccountId) || destinationAccountId;
        categoryId = `transfer:${destinationAccountId}`;
        // Store the display name in the categoryIdToName map for later use
        categoryIdToName.set(categoryId, `Transfer: ${destinationAccountName}`);
      } else if (isOffBudget) {
        categoryId = 'off-budget';
      } else {
        categoryId = 'uncategorized';
      }
    } else {
      categoryId = t.category;
    }

    if (!actualSpendingMap.has(categoryId)) {
      actualSpendingMap.set(categoryId, new Map());
    }
    const categorySpending = actualSpendingMap.get(categoryId)!;
    const currentAmount = categorySpending.get(monthName) || 0;
    categorySpending.set(monthName, currentAmount + integerToAmount(Math.abs(t.amount)));
  });

  // Refunds and other inflows into a spending category reduce what was spent in it,
  // matching how Actual reports a category's spending. Income categories are left alone.
  const incomeCategoryIds = new Set(categories.filter(c => c.is_income).map(c => c.id));
  incomeTransactions.forEach(t => {
    if (!t.category || incomeCategoryIds.has(t.category)) return;
    const monthName = MONTHS[parseISO(t.date).getMonth()];
    if (!actualSpendingMap.has(t.category)) {
      actualSpendingMap.set(t.category, new Map());
    }
    const categorySpending = actualSpendingMap.get(t.category)!;
    const currentAmount = categorySpending.get(monthName) || 0;
    categorySpending.set(monthName, currentAmount - integerToAmount(Math.abs(t.amount)));
  });

  // Get all unique category IDs from both budget and actual spending
  const allCategoryIds = new Set<string>();
  budgetMap.forEach((_, categoryId) => allCategoryIds.add(categoryId));
  actualSpendingMap.forEach((_, categoryId) => allCategoryIds.add(categoryId));

  // Build category budgets
  // Filter out categories that don't exist in the database (unless they're special categories)
  const categoryBudgets: CategoryBudget[] = Array.from(allCategoryIds)
    .filter(categoryId => {
      // Keep special categories (uncategorized, off-budget, transfers)
      if (
        categoryId === 'uncategorized' ||
        categoryId === 'off-budget' ||
        categoryId.startsWith('transfer:')
      ) {
        return true;
      }
      // Filter out categories that don't exist in the database
      return categoryIdToName.has(categoryId);
    })
    .map(categoryId => {
      let baseCategoryName: string;
      if (categoryId === 'uncategorized') {
        baseCategoryName = 'Uncategorized';
      } else if (categoryId === 'off-budget') {
        baseCategoryName = 'Off Budget';
      } else {
        baseCategoryName = categoryIdToName.get(categoryId) || categoryId;
      }

      // Check if category is deleted and prefix with "Deleted: "
      const isDeleted = categoryIdToTombstone.get(categoryId) || false;
      const categoryName = isDeleted ? `Deleted: ${baseCategoryName}` : baseCategoryName;

      const categoryGroup = categoryIdToGroup.get(categoryId);

      const budgetMapForCategory = budgetMap.get(categoryId) || new Map();
      const actualMapForCategory = actualSpendingMap.get(categoryId) || new Map();

      // Calculate monthly budgets with carry forward logic
      // January starts with whatever the category had left at the end of last year
      const carryIn = budgetCarryIn.get(categoryId) || 0;
      let carryForwardFromPrevious = carryIn;
      const monthlyBudgets = MONTHS.map(monthName => {
        const budgetedAmount = budgetMapForCategory.get(monthName) || 0;
        const actualAmount = actualMapForCategory.get(monthName) || 0;
        const carryForward = carryForwardFromPrevious;
        const effectiveBudget = budgetedAmount + carryForward; // Available to spend this month
        const remaining = effectiveBudget - actualAmount; // What's left after spending
        const variance = actualAmount - effectiveBudget; // Variance against effective budget
        const variancePercentage = effectiveBudget !== 0 ? (variance / effectiveBudget) * 100 : 0;

        // Envelope budgets always carry leftover money into next month, and carry
        // overspending only when the category has rollover switched on for this month.
        // Tracking budgets carry a balance either way only with rollover switched on.
        const rollsOver = rolloverOverspending.has(`${categoryId}:${monthName}`);
        const keepsLeftover = budgetType === 'envelope' && remaining > 0;
        carryForwardFromPrevious = keepsLeftover || rollsOver ? remaining : 0;

        return {
          month: monthName,
          budgetedAmount,
          actualAmount,
          carryForward,
          effectiveBudget,
          remaining,
          variance,
          variancePercentage,
        };
      });

      const totalBudgeted = monthlyBudgets.reduce((sum, m) => sum + m.budgetedAmount, 0);
      const totalActual = monthlyBudgets.reduce((sum, m) => sum + m.actualAmount, 0);
      // Compare the year's spending with the year's budget. Carry forward only moves money
      // between months, so adding up each month's effective budget would count it repeatedly.
      const totalVariance = totalActual - totalBudgeted;
      const totalVariancePercentage =
        totalBudgeted !== 0 ? (totalVariance / totalBudgeted) * 100 : 0;

      return {
        categoryId,
        categoryName,
        categoryGroup,
        monthlyBudgets,
        carryIn,
        totalBudgeted,
        totalActual,
        totalVariance,
        totalVariancePercentage,
      };
    });

  // Calculate monthly totals (using effective budgets which include carry forward)
  const monthlyTotals = MONTHS.map(monthName => {
    let totalBudgeted = 0;
    let totalEffectiveBudget = 0;
    let totalActual = 0;

    categoryBudgets.forEach(cat => {
      const monthlyData = cat.monthlyBudgets.find(m => m.month === monthName);
      if (monthlyData) {
        totalBudgeted += monthlyData.budgetedAmount;
        totalEffectiveBudget += monthlyData.effectiveBudget;
        totalActual += monthlyData.actualAmount;
      }
    });

    return {
      month: monthName,
      totalBudgeted,
      totalActual,
      variance: totalActual - totalEffectiveBudget, // Variance against effective budget
    };
  });

  // Calculate overall totals for the year
  const overallBudgeted = categoryBudgets.reduce((sum, cat) => sum + cat.totalBudgeted, 0);
  const overallActual = categoryBudgets.reduce((sum, cat) => sum + cat.totalActual, 0);
  const overallVariance = overallActual - overallBudgeted;
  const overallVariancePercentage =
    overallBudgeted !== 0 ? (overallVariance / overallBudgeted) * 100 : 0;

  return {
    categoryBudgets,
    monthlyTotals,
    overallBudgeted,
    overallActual,
    overallVariance,
    overallVariancePercentage,
    groupSortOrder: undefined, // Will be set by transformToWrappedData
    groupTombstones: groupNameToTombstone,
  };
}

export function transformToWrappedData(
  transactions: Transaction[],
  categories: Array<{
    id: string;
    name: string;
    tombstone?: boolean;
    group?: string;
    is_income?: boolean;
  }> = [],
  payees: Array<{ id: string; name: string; tombstone?: boolean; transfer_acct?: string }> = [],
  accounts: Account[] = [],
  year: number = DEFAULT_YEAR,
  includeOffBudget: boolean = false,
  includeOnBudgetTransfers: boolean = true, // Default to true (on by default)
  includeAllTransfers: boolean = false,
  currencySymbol: string = '$',
  budgetData?: BudgetAmount[],
  groupSortOrders: Map<string, number> = new Map(),
  groupTombstones: Map<string, boolean> = new Map(),
  includeIncomeInCategories: boolean = true, // Default to true (new net calculation mode)
  options: TransformOptions = {},
): WrappedData {
  try {
    const yearStart = startOfYear(new Date(year, 0, 1));
    const yearEnd = endOfYear(new Date(year, 0, 1));

    // Averages, streaks and projections only cover days that have happened. While the year
    // is still in progress the period stops at today instead of assuming a full year.
    const today = endOfDay(new Date());
    const periodEnd = today >= yearEnd ? yearEnd : today < yearStart ? endOfDay(yearStart) : today;
    const yearIsComplete = periodEnd >= yearEnd;

    // Create map of account ID to offbudget status
    const accountOffbudgetMap = new Map<string, boolean>();
    // Create map of account ID to account name
    const accountIdToName = new Map<string, string>();
    accounts.forEach(acc => {
      accountOffbudgetMap.set(acc.id, acc.offbudget || false);
      accountIdToName.set(acc.id, acc.name);
    });

    // Build payee mapping early to identify transfers and starting balances
    const payeeIdToTransferAcct = new Map<string, string>(); // payee_id -> transfer_account_id
    const payeeIdToName = new Map<string, string>(); // payee_id -> payee_name
    payees.forEach(p => {
      // Store transfer_acct if present (indicates this payee is a transfer)
      if (p.transfer_acct) {
        payeeIdToTransferAcct.set(p.id, p.transfer_acct);
      }
      // Store payee name for starting balance detection
      payeeIdToName.set(p.id, p.name);
    });

    // Collect transfer transactions separately for budget comparison
    const transferTransactions: Transaction[] = [];

    // Build a set of parent transaction IDs that have child splits
    // A parent split is identified by having child transactions pointing to it
    const parentSplitIds = new Set<string>();
    transactions.forEach(t => {
      if (t.parent_id) {
        parentSplitIds.add(t.parent_id);
      }
    });

    // A starting balance is money that already existed, not income or spending for the year,
    // so it is left out. The exception is one deliberately filed under a spending category:
    // that is how the other side of a loan or an opening debt is recorded, and dropping it
    // would leave the money received looking like a windfall.
    const spendingCategoryIds = new Set(categories.filter(c => !c.is_income).map(c => c.id));
    const isExcludedStartingBalance = (t: Transaction): boolean => {
      const payeeName = t.payee ? payeeIdToName.get(t.payee) || t.payee_name : t.payee_name;
      if (!payeeName || payeeName.toLowerCase() !== 'starting balance') {
        return false;
      }
      return !(t.category && spendingCategoryIds.has(t.category));
    };

    // Filter transactions for the selected year and exclude transfers, off-budget (conditionally), and starting balance
    const yearTransactions = transactions.filter(t => {
      const date = parseISO(t.date);
      if (date < yearStart || date > yearEnd) {
        return false;
      }
      // Collect transfer transactions (payees with transfer_acct field) - check early for parent split logic
      const isTransfer = t.payee && payeeIdToTransferAcct.has(t.payee);

      // A split's parent only carries the total: its children carry the amounts, categories
      // and payees, so counting the parent as well would count the money twice. This holds
      // even when the parent's payee is a transfer (a split where part goes to another
      // account), because the transfer itself is one of the children.
      if (!t.parent_id && parentSplitIds.has(t.id)) {
        return false;
      }
      if (isTransfer) {
        // Check off-budget status of source account (needed for transferTransactions collection)
        const sourceIsOffBudget = accountOffbudgetMap.get(t.account) || false;
        // Get destination account ID from transfer payee
        const destinationAccountId = t.payee ? payeeIdToTransferAcct.get(t.payee) : undefined;
        const destinationIsOffBudget = destinationAccountId
          ? accountOffbudgetMap.get(destinationAccountId) || false
          : false;

        // Determine transfer types (only need on->off and off->on for filtering)
        const isOnBudgetToOffBudget =
          !sourceIsOffBudget && destinationAccountId && destinationIsOffBudget;
        const isOffBudgetToOnBudget =
          sourceIsOffBudget && destinationAccountId && !destinationIsOffBudget;

        // Apply includeAllTransfers filter first (highest priority)
        // When includeAllTransfers is true, include ALL transfers (on->on, on->off, off->on, off->off)
        if (includeAllTransfers) {
          // Include all transfers - continue processing (don't return false)
        } else {
          // includeAllTransfers is false - apply includeOnBudgetTransfers filter
          // If includeOnBudgetTransfers is false, exclude ALL transfers
          if (!includeOnBudgetTransfers) {
            return false;
          }

          // When includeOnBudgetTransfers is true but includeAllTransfers is false:
          // Only include transfers between on-budget and off-budget accounts (on->off and off->on)
          // Exclude: on->on transfers and off->off transfers
          if (includeOnBudgetTransfers && !includeAllTransfers) {
            // Only include on->off and off->on transfers
            if (!(isOnBudgetToOffBudget || isOffBudgetToOnBudget)) {
              // Exclude on->on and off->off transfers
              return false;
            }
          }
        }

        if (isExcludedStartingBalance(t)) {
          return false;
        }

        // With off-budget accounts included, both ends of an on<->off transfer are accounts
        // being counted, so the money has not gone anywhere. Counting the two legs would add
        // the same amount to income and to spending. They are left out of the totals (unless
        // "all transfers" asks for everything) but the on-budget leg still reaches the budget
        // comparison, because Actual counts it against its category.
        if (includeOffBudget && !includeAllTransfers) {
          if (!sourceIsOffBudget) {
            transferTransactions.push(t);
          }
          return false;
        }

        // Include transfer in transferTransactions for budget comparison if applicable
        // Include transfer if:
        // - (includeOffBudget is true) OR (source account is not off-budget) OR
        // - (includeAllTransfers is true - includes ALL transfers regardless of off-budget status)
        if (includeOffBudget || !sourceIsOffBudget || includeAllTransfers) {
          transferTransactions.push(t);
        }

        // Include transfer in regular transactions if the toggles allow it
        // Continue processing (don't return false) so it's included in yearTransactions
        // The transfer will be processed as a regular transaction below
        // Note: We've already checked the toggles above, so if we reach here, the transfer should be included
        // The off-budget check below will handle transfers with includeAllTransfers enabled
      }
      // Exclude off-budget transactions (unless includeOffBudget is true OR it's a transfer with includeAllTransfers enabled)
      // When includeAllTransfers is true, ALL transfers should be included regardless of off-budget status
      if (!includeOffBudget) {
        const isOffBudget = accountOffbudgetMap.get(t.account) || false;
        if (isOffBudget) {
          // Check if this is a transfer and includeAllTransfers is enabled
          const isTransfer = t.payee && payeeIdToTransferAcct.has(t.payee);
          if (!isTransfer || !includeAllTransfers) {
            // Not a transfer, or transfer but includeAllTransfers is false - apply normal off-budget exclusion
            return false;
          }
          // It's a transfer and includeAllTransfers is true - include it even if from off-budget account
        }
      }
      return !isExcludedStartingBalance(t);
    });

    // Calculate income and expenses
    let totalIncome = 0;
    let totalExpenses = 0;

    const incomeTransactions: Transaction[] = [];
    const expenseTransactions: Transaction[] = [];

    // Headline income and expenses follow what each category did over the year rather than
    // the sign of each transaction. A category that paid out more than it received is
    // spending, so a refund into it lowers expenses instead of counting as income. A category
    // that received more than it paid out is income, so money taken back out of it lowers
    // income instead of counting as spending. Each category therefore adds a positive amount
    // to one side only, and neither total can go negative. Transactions without a category
    // fall back to their own sign.
    //
    // A transfer only counts when it crosses the edge of what is being counted (on-budget
    // accounts, plus off-budget ones when they are included). Between two counted accounts
    // the money has gone nowhere, and the leg sitting in an account that is not counted is
    // not ours to count. "All transfers" still lists those in the breakdowns, but adding
    // both legs to the totals would inflate income and spending by the same amount and
    // drag the savings rate towards zero.
    const isCounted = (accountId: string) =>
      includeOffBudget || !accountOffbudgetMap.get(accountId);
    const movesNothing = (t: Transaction): boolean => {
      const otherAccount = t.payee ? payeeIdToTransferAcct.get(t.payee) : undefined;
      return otherAccount !== undefined && (!isCounted(t.account) || isCounted(otherAccount));
    };
    // Uncategorised entries in off-budget accounts are mostly balance updates (an investment
    // revalued every week), so they are netted over the year like a category, rather than
    // every rise counting as income and every fall as spending.
    const headlineKey = (t: Transaction): string =>
      t.category || (accountOffbudgetMap.get(t.account) ? 'off-budget' : '');
    const categoryNetAmounts = new Map<string, number>();
    yearTransactions.forEach(t => {
      const key = headlineKey(t);
      if (key && !movesNothing(t)) {
        categoryNetAmounts.set(key, (categoryNetAmounts.get(key) || 0) + t.amount);
      }
    });
    const headlineAmounts = (t: Transaction): { income: number; expenses: number } => {
      if (movesNothing(t)) {
        return { income: 0, expenses: 0 };
      }
      const amount = integerToAmount(t.amount);
      const key = headlineKey(t);
      const countsAsIncome = key ? (categoryNetAmounts.get(key) || 0) > 0 : t.amount >= 0;
      return countsAsIncome ? { income: amount, expenses: 0 } : { income: 0, expenses: -amount };
    };

    // Spending before refunds, used as the base for percentages when totals are not netted
    let grossExpenses = 0;

    // Transfers listed in the breakdowns without counting towards the totals
    let uncountedTransfersIn = 0;
    let uncountedTransfersOut = 0;

    yearTransactions.forEach(t => {
      const { income, expenses } = headlineAmounts(t);
      totalIncome += income;
      totalExpenses += expenses;
      if (movesNothing(t)) {
        if (t.amount < 0) {
          uncountedTransfersOut += integerToAmount(-t.amount);
        } else {
          uncountedTransfersIn += integerToAmount(t.amount);
        }
      }
      // The per-category, payee and account breakdowns still split by sign; whether inflows
      // are netted against them is controlled by includeIncomeInCategories
      if (t.amount < 0) {
        grossExpenses += integerToAmount(Math.abs(t.amount));
        expenseTransactions.push(t);
      } else {
        incomeTransactions.push(t);
      }
    });

    // Net breakdowns are shares of net spending, gross breakdowns of gross spending
    const percentageBase = includeIncomeInCategories
      ? totalExpenses + uncountedTransfersOut
      : grossExpenses;

    const netSavings = totalIncome - totalExpenses;
    const savingsRate = totalIncome > 0 ? (netSavings / totalIncome) * 100 : 0;

    // Monthly breakdown
    const monthlyData: MonthlyData[] = MONTHS.map((monthName, index) => {
      const monthTransactions = yearTransactions.filter(t => {
        const date = parseISO(t.date);
        return date.getMonth() === index;
      });

      let monthIncome = 0;
      let monthExpenses = 0;

      monthTransactions.forEach(t => {
        const { income, expenses } = headlineAmounts(t);
        monthIncome += income;
        monthExpenses += expenses;
      });

      return {
        month: monthName,
        income: monthIncome,
        expenses: monthExpenses,
        netSavings: monthIncome - monthExpenses,
      };
    });

    // Top categories by spending - create ID to name mapping (including deleted)
    const categoryIdToName = new Map<string, string>();
    const categoryIdToTombstone = new Map<string, boolean>();
    categories.forEach(c => {
      categoryIdToName.set(c.id, c.name);
      categoryIdToTombstone.set(c.id, c.tombstone || false);
    });

    const categoryMap = new Map<string, { name: string; amount: number }>();

    // Work out which category a transaction is reported under. Uncategorised transfers are
    // grouped by destination account, other uncategorised transactions by on/off budget.
    const resolveCategory = (t: Transaction): { categoryId: string; categoryName: string } => {
      if (!t.category || t.category === '') {
        const destinationAccountId = t.payee ? payeeIdToTransferAcct.get(t.payee) : undefined;
        if (destinationAccountId) {
          const destinationAccountName =
            accountIdToName.get(destinationAccountId) || destinationAccountId;
          return {
            categoryId: `transfer:${destinationAccountId}`,
            categoryName: `Transfer: ${destinationAccountName}`,
          };
        }
        if (accountOffbudgetMap.get(t.account)) {
          return { categoryId: 'off-budget', categoryName: 'Off Budget' };
        }
        return { categoryId: 'uncategorized', categoryName: 'Uncategorized' };
      }

      const categoryId = t.category;
      // Get category name from mapping, or use category_name from transaction, or fallback
      const baseCategoryName =
        categoryIdToName.get(categoryId) || t.category_name || categoryId || 'Uncategorized';
      // Check if category is deleted (from mapping or transaction)
      const isDeleted = categoryIdToTombstone.get(categoryId) || t.category_tombstone || false;
      return {
        categoryId,
        categoryName: isDeleted ? `deleted: ${baseCategoryName}` : baseCategoryName,
      };
    };

    // Monthly totals per category, used for the trend and growth charts
    const categoryMonthlyAmounts = new Map<string, number[]>();

    // Helper function to process a transaction and update category map
    const processTransactionForCategory = (
      t: Transaction,
      isExpense: boolean, // true for expense (negative), false for income (positive)
    ) => {
      const { categoryId, categoryName } = resolveCategory(t);

      const amount = integerToAmount(Math.abs(t.amount));

      const existing = categoryMap.get(categoryId) || { name: categoryName, amount: 0 };
      categoryMap.set(categoryId, {
        name: categoryName, // Always use the resolved name
        // For expenses (negative amounts): add to category total
        // For income (positive amounts): subtract from category total (when includeIncomeInCategories is true)
        amount: existing.amount + (isExpense ? amount : -amount),
      });

      const monthly = categoryMonthlyAmounts.get(categoryId) || new Array<number>(12).fill(0);
      monthly[parseISO(t.date).getMonth()] += isExpense ? amount : -amount;
      categoryMonthlyAmounts.set(categoryId, monthly);
    };

    // Process expense transactions (always included)
    expenseTransactions.forEach(t => {
      processTransactionForCategory(t, true);
    });

    // Process income transactions (only when includeIncomeInCategories is true)
    if (includeIncomeInCategories) {
      incomeTransactions.forEach(t => {
        processTransactionForCategory(t, false);
      });
    }

    const groupOfCategory = new Map(
      categories.filter(cat => cat.group).map(cat => [cat.id, cat.group as string]),
    );
    const allCategorySpending: CategorySpending[] = Array.from(categoryMap.entries())
      .map(([id, data]) => ({
        categoryId: id,
        categoryName: data.name,
        group: groupOfCategory.get(id),
        amount: data.amount,
        percentage: percentageBase > 0 ? (data.amount / percentageBase) * 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const topCategories: CategorySpending[] = allCategorySpending.slice(0, 10);

    // Category trends
    const categoryTrends: CategoryTrend[] = topCategories.slice(0, 10).map(cat => {
      const amounts = categoryMonthlyAmounts.get(cat.categoryId);
      const monthlyAmounts = MONTHS.map((monthName, monthIndex) => ({
        month: monthName,
        amount: amounts ? amounts[monthIndex] : 0,
      }));

      return {
        categoryId: cat.categoryId,
        categoryName: cat.categoryName,
        monthlyData: monthlyAmounts,
      };
    });

    // Top payees - map payee IDs to tombstone status (payeeIdToName already built earlier)
    // Note: transfer_acct mapping was already built earlier for filtering
    const payeeIdToTombstone = new Map<string, boolean>();
    payees.forEach(p => {
      payeeIdToTombstone.set(p.id, p.tombstone || false);
    });

    const payeeMap = new Map<string, { amount: number; count: number; name: string }>();

    // The name a transaction's payee is reported under: transfers by the account at the
    // other end, deleted payees with a "deleted: " prefix, and never a raw ID.
    const resolvePayeeName = (t: Transaction): string => {
      const payeeId = t.payee;
      let basePayeeName = 'Unknown';

      if (payeeId && payeeIdToTransferAcct.has(payeeId)) {
        const otherAccountId = payeeIdToTransferAcct.get(payeeId);
        if (otherAccountId) {
          basePayeeName = `Transfer: ${accountIdToName.get(otherAccountId) || otherAccountId}`;
        }
      } else if (payeeId && payeeIdToName.has(payeeId)) {
        basePayeeName = payeeIdToName.get(payeeId)!;
      } else if (t.payee_name && t.payee_name.trim() !== '') {
        if (t.payee_name.trim().toLowerCase() !== 'unknown') {
          // payee_name sometimes holds an ID rather than a name
          const looksLikeId = t.payee_name === payeeId || payeeIdToName.has(t.payee_name);
          if (!looksLikeId) {
            basePayeeName = t.payee_name;
          } else if (payeeIdToName.has(t.payee_name)) {
            basePayeeName = payeeIdToName.get(t.payee_name)!;
          }
        }
      }

      const isDeleted = (payeeId && payeeIdToTombstone.get(payeeId)) || t.payee_tombstone || false;
      return isDeleted ? `deleted: ${basePayeeName}` : basePayeeName;
    };

    // Expenses add to a payee's total. Inflows are always counted as transactions, and
    // reduce the total only when net totals are on.
    const processTransactionForPayee = (t: Transaction, amountChange: number) => {
      const payeeName = resolvePayeeName(t);
      const existing = payeeMap.get(payeeName) || { amount: 0, count: 0, name: payeeName };
      payeeMap.set(payeeName, {
        ...existing,
        amount: existing.amount + amountChange,
        count: existing.count + 1,
      });
    };

    expenseTransactions.forEach(t => {
      processTransactionForPayee(t, integerToAmount(Math.abs(t.amount)));
    });
    incomeTransactions.forEach(t => {
      processTransactionForPayee(
        t,
        includeIncomeInCategories ? -integerToAmount(Math.abs(t.amount)) : 0,
      );
    });

    // Create all payees list (sorted by amount for default display)
    const allPayees: PayeeSpending[] = Array.from(payeeMap.values())
      .map(data => ({
        payee: data.name && data.name.trim() !== '' ? data.name : 'Unknown',
        amount: data.amount,
        transactionCount: data.count,
      }))
      .sort((a, b) => b.amount - a.amount);

    // Top 10 by amount (for backward compatibility and default view)
    const topPayees: PayeeSpending[] = allPayees.slice(0, 10);

    // Transaction stats
    // Moving money between your own accounts, or opening an account, is not a transaction
    // anyone would call their largest
    const realTransactions = yearTransactions.filter(
      t =>
        !(t.payee && payeeIdToTransferAcct.has(t.payee)) &&
        resolvePayeeName(t).toLowerCase() !== 'starting balance',
    );
    const transactionStats: TransactionStats = {
      totalCount: yearTransactions.length,
      averageAmount:
        yearTransactions.length > 0
          ? integerToAmount(
              Math.abs(
                yearTransactions.reduce((sum, t) => sum + Math.abs(t.amount), 0) /
                  yearTransactions.length,
              ),
            )
          : 0,
      largestTransaction:
        realTransactions.length > 0
          ? realTransactions.reduce((max, t) =>
              Math.abs(t.amount) > Math.abs(max.amount) ? t : max,
            )
          : null,
    };

    // Top spending months
    const topMonths = monthlyData
      .map(m => ({ month: m.month, spending: m.expenses }))
      .sort((a, b) => b.spending - a.spending)
      .slice(0, 3);

    // Calendar data
    const allDays = eachDayOfInterval({ start: yearStart, end: yearEnd });
    const calendarData: CalendarDay[] = allDays.map(day => {
      const dayStr = format(day, 'yyyy-MM-dd');
      const dayTransactions = yearTransactions.filter(t => t.date === dayStr);

      return {
        date: dayStr,
        count: dayTransactions.length,
        amount: dayTransactions.reduce((sum, t) => sum + integerToAmount(Math.abs(t.amount)), 0),
      };
    });

    // Spending Velocity
    const totalDays = differenceInDays(periodEnd, yearStart) + 1;
    const dailyAverage = totalDays > 0 ? totalExpenses / totalDays : 0;

    // The median day says more about a typical day than the mean, which one big purchase
    // drags up. Only days with spending count: with the empty days in, most budgets would
    // have a median of nothing.
    // A starting balance that counts towards the totals (the other side of a loan) is not
    // spending that happened on a day, so it is left out of the pace
    const paceTransactions = expenseTransactions.filter(
      t => resolvePayeeName(t).toLowerCase() !== 'starting balance',
    );
    const spentByDay = new Map<string, number>();
    paceTransactions.forEach(t => {
      spentByDay.set(t.date, (spentByDay.get(t.date) || 0) + integerToAmount(Math.abs(t.amount)));
    });
    const dailyTotals = [...spentByDay.values()].sort((a, b) => a - b);
    const middle = Math.floor(dailyTotals.length / 2);
    const dailyMedian =
      dailyTotals.length === 0
        ? 0
        : dailyTotals.length % 2 === 0
          ? (dailyTotals[middle - 1] + dailyTotals[middle]) / 2
          : dailyTotals[middle];

    // Calculate weekly data for velocity. Weeks run Sunday to Saturday and are clipped to the
    // period, so a short first or last week is averaged over the days it actually contains.
    const weeks = eachWeekOfInterval({ start: yearStart, end: periodEnd }, { weekStartsOn: 0 });
    const weeklyData = weeks.map((calendarWeekStart, weekIndex) => {
      const calendarWeekEnd = endOfWeek(calendarWeekStart, { weekStartsOn: 0 });
      const weekStart = calendarWeekStart < yearStart ? yearStart : calendarWeekStart;
      const weekEnd = calendarWeekEnd > periodEnd ? periodEnd : calendarWeekEnd;
      const weekTransactions = paceTransactions.filter(t => {
        const date = parseISO(t.date);
        return date >= weekStart && date <= weekEnd;
      });
      const weekSpending = weekTransactions.reduce(
        (sum, t) => sum + integerToAmount(Math.abs(t.amount)),
        0,
      );
      const weekDays = differenceInDays(weekEnd, weekStart) + 1;
      return {
        week: `Week ${weekIndex + 1}`,
        // The dates mean more to a reader than a week number: "1–7 Jun", "29 Jun – 5 Jul"
        range:
          weekDays <= 1
            ? format(weekStart, 'd MMM')
            : weekStart.getMonth() === weekEnd.getMonth()
              ? `${format(weekStart, 'd')}–${format(weekEnd, 'd MMM')}`
              : `${format(weekStart, 'd MMM')} – ${format(weekEnd, 'd MMM')}`,
        startLabel: format(weekStart, 'd MMM'),
        totalSpending: weekSpending,
        averagePerDay: weekDays > 0 ? weekSpending / weekDays : 0,
      };
    });

    const fastestPeriod = weeklyData.reduce(
      (max, week) => (week.averagePerDay > max.averagePerDay ? week : max),
      weeklyData[0] || {
        week: 'N/A',
        range: 'N/A',
        startLabel: '',
        totalSpending: 0,
        averagePerDay: 0,
      },
    );
    const slowestPeriod = weeklyData.reduce(
      (min, week) => (week.averagePerDay < min.averagePerDay ? week : min),
      weeklyData[0] || {
        week: 'N/A',
        range: 'N/A',
        startLabel: '',
        totalSpending: 0,
        averagePerDay: 0,
      },
    );

    const spendingVelocity: SpendingVelocity = {
      dailyAverage,
      dailyMedian,
      spendingDays: spentByDay.size,
      fastestPeriod: {
        period: fastestPeriod.week,
        range: fastestPeriod.range,
        amount: fastestPeriod.totalSpending,
        averagePerDay: fastestPeriod.averagePerDay,
      },
      slowestPeriod: {
        period: slowestPeriod.week,
        range: slowestPeriod.range,
        amount: slowestPeriod.totalSpending,
        averagePerDay: slowestPeriod.averagePerDay,
      },
      weeklyData,
    };

    // Day of Week Analysis
    const dayOfWeekMap = new Map<number, { totalSpending: number; transactionCount: number }>();
    const dayOfWeekExpenseCount = new Map<number, number>();
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

    // Process expense transactions (always included)
    expenseTransactions.forEach(t => {
      const date = parseISO(t.date);
      const dayOfWeek = getDay(date);
      const amount = integerToAmount(Math.abs(t.amount));
      const existing = dayOfWeekMap.get(dayOfWeek) || { totalSpending: 0, transactionCount: 0 };
      dayOfWeekMap.set(dayOfWeek, {
        totalSpending: existing.totalSpending + amount,
        transactionCount: existing.transactionCount + 1,
      });
      dayOfWeekExpenseCount.set(dayOfWeek, (dayOfWeekExpenseCount.get(dayOfWeek) || 0) + 1);
    });

    // Process income transactions
    // When includeIncomeInCategories is true: subtract from amount and increment count
    // When includeIncomeInCategories is false: only increment count (don't affect amount)
    incomeTransactions.forEach(t => {
      const date = parseISO(t.date);
      const dayOfWeek = getDay(date);
      const existing = dayOfWeekMap.get(dayOfWeek) || { totalSpending: 0, transactionCount: 0 };
      if (includeIncomeInCategories) {
        const amount = integerToAmount(Math.abs(t.amount));
        dayOfWeekMap.set(dayOfWeek, {
          // For expenses: add to day total
          // For income: subtract from day total (when includeIncomeInCategories is true)
          totalSpending: existing.totalSpending - amount,
          transactionCount: existing.transactionCount + 1,
        });
      } else {
        // Only increment count, don't affect amount
        dayOfWeekMap.set(dayOfWeek, {
          totalSpending: existing.totalSpending, // Keep amount unchanged
          transactionCount: existing.transactionCount + 1,
        });
      }
    });

    const dayOfWeekSpending: DayOfWeekSpending[] = dayNames.map((dayName, index) => {
      const data = dayOfWeekMap.get(index) || { totalSpending: 0, transactionCount: 0 };
      const expenseCount = dayOfWeekExpenseCount.get(index) || 0;
      return {
        dayOfWeek: index,
        dayName,
        totalSpending: data.totalSpending,
        transactionCount: data.transactionCount,
        // In net mode the total and the count both cover every transaction. Otherwise the
        // total is expenses only, so it is averaged over the expense transactions alone.
        averageTransactionSize: includeIncomeInCategories
          ? data.transactionCount > 0
            ? data.totalSpending / data.transactionCount
            : 0
          : expenseCount > 0
            ? data.totalSpending / expenseCount
            : 0,
      };
    });

    // Account Breakdown
    const accountMap = new Map<string, { totalSpending: number; transactionCount: number }>();

    // Process expense transactions (always included)
    expenseTransactions.forEach(t => {
      const amount = integerToAmount(Math.abs(t.amount));
      const existing = accountMap.get(t.account) || { totalSpending: 0, transactionCount: 0 };
      accountMap.set(t.account, {
        totalSpending: existing.totalSpending + amount,
        transactionCount: existing.transactionCount + 1,
      });
    });

    // Process income transactions
    // When includeIncomeInCategories is true: subtract from amount and increment count
    // When includeIncomeInCategories is false: only increment count (don't affect amount)
    incomeTransactions.forEach(t => {
      const existing = accountMap.get(t.account) || { totalSpending: 0, transactionCount: 0 };
      if (includeIncomeInCategories) {
        const amount = integerToAmount(Math.abs(t.amount));
        accountMap.set(t.account, {
          // For expenses: add to account total
          // For income: subtract from account total (when includeIncomeInCategories is true)
          totalSpending: existing.totalSpending - amount,
          transactionCount: existing.transactionCount + 1,
        });
      } else {
        // Only increment count, don't affect amount
        accountMap.set(t.account, {
          totalSpending: existing.totalSpending, // Keep amount unchanged
          transactionCount: existing.transactionCount + 1,
        });
      }
    });

    const accountBreakdown: AccountBreakdown[] = Array.from(accountMap.entries())
      .map(([accountId, data]) => ({
        accountId,
        accountName: accountIdToName.get(accountId) || accountId,
        totalSpending: data.totalSpending,
        transactionCount: data.transactionCount,
        percentage: 0, // Will calculate after sorting
      }))
      .sort((a, b) => b.totalSpending - a.totalSpending)
      .map(acc => ({
        ...acc,
        percentage: percentageBase > 0 ? (acc.totalSpending / percentageBase) * 100 : 0,
      }));

    // Spending Streaks
    const daysWithTransactions = new Set<string>();
    expenseTransactions.forEach(t => {
      daysWithTransactions.add(t.date);
    });

    let longestSpendingStreak = { days: 0, startDate: '', endDate: '' };
    let longestNoSpendingStreak = { days: 0, startDate: '', endDate: '' };
    let currentSpendingStreak = 0;
    let currentNoSpendingStreak = 0;
    let currentSpendingStart = '';
    let currentNoSpendingStart = '';

    // Days that have not happened yet are not a no-spending streak
    const elapsedDays = allDays.filter(day => day <= periodEnd);
    elapsedDays.forEach(day => {
      const dayStr = format(day, 'yyyy-MM-dd');
      const hasTransaction = daysWithTransactions.has(dayStr);

      if (hasTransaction) {
        if (currentSpendingStreak === 0) {
          currentSpendingStart = dayStr;
        }
        currentSpendingStreak++;
        currentNoSpendingStreak = 0;
        currentNoSpendingStart = '';

        if (currentSpendingStreak > longestSpendingStreak.days) {
          longestSpendingStreak = {
            days: currentSpendingStreak,
            startDate: currentSpendingStart,
            endDate: dayStr,
          };
        }
      } else {
        if (currentNoSpendingStreak === 0) {
          currentNoSpendingStart = dayStr;
        }
        currentNoSpendingStreak++;
        currentSpendingStreak = 0;
        currentSpendingStart = '';

        if (currentNoSpendingStreak > longestNoSpendingStreak.days) {
          longestNoSpendingStreak = {
            days: currentNoSpendingStreak,
            startDate: currentNoSpendingStart,
            endDate: dayStr,
          };
        }
      }
    });

    const spendingStreaks: SpendingStreaks = {
      longestSpendingStreak,
      longestNoSpendingStreak,
      totalSpendingDays: daysWithTransactions.size,
      totalNoSpendingDays: Math.max(0, totalDays - daysWithTransactions.size),
    };

    // Transaction Size Distribution
    const transactionAmounts = expenseTransactions
      .map(t => integerToAmount(Math.abs(t.amount)))
      .sort((a, b) => a - b);

    const buckets = [
      { range: `${currencySymbol}0-${currencySymbol}10`, min: 0, max: 10 },
      { range: `${currencySymbol}10-${currencySymbol}50`, min: 10, max: 50 },
      { range: `${currencySymbol}50-${currencySymbol}100`, min: 50, max: 100 },
      { range: `${currencySymbol}100-${currencySymbol}500`, min: 100, max: 500 },
      { range: `${currencySymbol}500+`, min: 500, max: Infinity },
    ].map(bucket => {
      const count = transactionAmounts.filter(
        amt => amt >= bucket.min && (bucket.max === Infinity || amt < bucket.max),
      ).length;
      return {
        ...bucket,
        count,
        percentage: transactionAmounts.length > 0 ? (count / transactionAmounts.length) * 100 : 0,
      };
    });

    const median =
      transactionAmounts.length > 0
        ? transactionAmounts.length % 2 === 0
          ? (transactionAmounts[transactionAmounts.length / 2 - 1] +
              transactionAmounts[transactionAmounts.length / 2]) /
            2
          : transactionAmounts[Math.floor(transactionAmounts.length / 2)]
        : 0;

    // Calculate mode (most common value range)
    const modeBucket = buckets.reduce(
      (max, bucket) => (bucket.count > max.count ? bucket : max),
      buckets[0],
    );
    const mode =
      modeBucket.min + (modeBucket.max === Infinity ? 500 : (modeBucket.max - modeBucket.min) / 2);

    const transactionSizeDistribution: TransactionSizeDistribution = {
      buckets,
      median,
      mode,
      mostCommonRange: modeBucket.range,
    };

    // Quarterly Comparison
    const quarterlyData: QuarterlyData[] = [
      {
        quarter: 'Q1',
        months: ['January', 'February', 'March'],
        income: 0,
        expenses: 0,
        netSavings: 0,
      },
      {
        quarter: 'Q2',
        months: ['April', 'May', 'June'],
        income: 0,
        expenses: 0,
        netSavings: 0,
      },
      {
        quarter: 'Q3',
        months: ['July', 'August', 'September'],
        income: 0,
        expenses: 0,
        netSavings: 0,
      },
      {
        quarter: 'Q4',
        months: ['October', 'November', 'December'],
        income: 0,
        expenses: 0,
        netSavings: 0,
      },
    ];

    quarterlyData.forEach(quarter => {
      quarter.months.forEach(monthName => {
        const monthData = monthlyData.find(m => m.month === monthName);
        if (monthData) {
          quarter.income += monthData.income;
          quarter.expenses += monthData.expenses;
          quarter.netSavings += monthData.netSavings;
        }
      });
    });

    // Category Growth/Decline
    // Compare the first month that has any transactions with the last finished month that
    // has any, so a year that starts late or is still in progress is not measured against
    // empty months.
    const monthHasActivity = MONTHS.map((_, monthIndex) =>
      yearTransactions.some(t => parseISO(t.date).getMonth() === monthIndex),
    );
    const lastFinishedMonthIndex = yearIsComplete
      ? 11
      : periodEnd.getTime() === endOfMonth(periodEnd).getTime()
        ? periodEnd.getMonth()
        : periodEnd.getMonth() - 1;
    const firstActiveMonthIndex = monthHasActivity.indexOf(true);
    const lastActiveMonthIndex =
      lastFinishedMonthIndex < 0 ? -1 : monthHasActivity.lastIndexOf(true, lastFinishedMonthIndex);
    const hasGrowthWindow =
      firstActiveMonthIndex !== -1 && lastActiveMonthIndex > firstActiveMonthIndex;

    const categoryGrowth: CategoryGrowth[] = topCategories.map(cat => {
      const isSpecialCategory =
        cat.categoryId === 'uncategorized' || cat.categoryId === 'off-budget';
      const trendMonths = categoryTrends.find(t => t.categoryId === cat.categoryId)?.monthlyData;
      const amountForMonth = (monthIndex: number) =>
        isSpecialCategory || !hasGrowthWindow ? 0 : trendMonths?.[monthIndex]?.amount || 0;
      const firstMonth = {
        month: MONTHS[hasGrowthWindow ? firstActiveMonthIndex : 0],
        amount: amountForMonth(firstActiveMonthIndex),
      };
      const lastMonth = {
        month: MONTHS[hasGrowthWindow ? lastActiveMonthIndex : 11],
        amount: amountForMonth(lastActiveMonthIndex),
      };

      const monthlyChanges = MONTHS.map((monthName, monthIndex) => {
        const monthAmount =
          cat.categoryId === 'uncategorized' || cat.categoryId === 'off-budget'
            ? 0
            : categoryTrends
                .find(t => t.categoryId === cat.categoryId)
                ?.monthlyData.find(m => m.month === monthName)?.amount || 0;
        const prevMonthAmount =
          monthIndex > 0
            ? cat.categoryId === 'uncategorized' || cat.categoryId === 'off-budget'
              ? 0
              : categoryTrends
                  .find(t => t.categoryId === cat.categoryId)
                  ?.monthlyData.find(m => m.month === MONTHS[monthIndex - 1])?.amount || 0
            : 0;
        const change = monthAmount - prevMonthAmount;
        const percentageChange = prevMonthAmount > 0 ? (change / prevMonthAmount) * 100 : 0;

        return {
          month: monthName,
          amount: monthAmount,
          change,
          percentageChange,
        };
      });

      const totalChange = lastMonth.amount - firstMonth.amount;
      const percentageChange = firstMonth.amount > 0 ? (totalChange / firstMonth.amount) * 100 : 0;

      return {
        categoryId: cat.categoryId,
        categoryName: cat.categoryName,
        firstMonthAmount: firstMonth.amount,
        lastMonthAmount: lastMonth.amount,
        totalChange,
        percentageChange,
        monthlyChanges,
      };
    });

    // Savings Milestones - Calculate based on cumulative savings from monthly data
    const savingsMilestones: SavingsMilestone[] = [];
    let cumulativeSavingsForMilestones = 0;

    // Track cumulative savings month by month to find when milestones are reached
    monthlyData.forEach(monthData => {
      const previousCumulative = cumulativeSavingsForMilestones;
      cumulativeSavingsForMilestones += monthData.netSavings;

      // Check each threshold to see if we crossed it this month
      SAVINGS_MILESTONE_THRESHOLDS.forEach(threshold => {
        if (
          previousCumulative < threshold &&
          cumulativeSavingsForMilestones >= threshold &&
          !savingsMilestones.find(m => m.amount === threshold)
        ) {
          // Use the last day of the month as the milestone date
          const monthIndex = MONTHS.indexOf(monthData.month);
          const milestoneDate = format(endOfMonth(new Date(year, monthIndex, 1)), 'yyyy-MM-dd');
          savingsMilestones.push({
            milestone: `${currencySymbol}${(threshold / 1000).toFixed(0)}k`,
            amount: threshold,
            date: milestoneDate,
            cumulativeSavings: cumulativeSavingsForMilestones,
          });
        }
      });
    });

    // Future Projection
    // Reuse totalDays from Spending Velocity calculation above
    const dailyAverageIncome = totalDays > 0 ? totalIncome / totalDays : 0;
    const dailyAverageExpenses = totalDays > 0 ? totalExpenses / totalDays : 0;
    const dailyNetSavings = dailyAverageIncome - dailyAverageExpenses;

    // Calculate actual cumulative savings by month
    let actualCumulativeSavings = 0;
    const actualData = monthlyData.map(monthData => {
      actualCumulativeSavings += monthData.netSavings;
      return {
        month: monthData.month,
        cumulativeSavings: actualCumulativeSavings,
      };
    });

    // Project the next 12 months (the following year)
    // Start from December's cumulative savings (last actual month)
    const decemberCumulativeSavings =
      actualData.length > 0 ? actualData[actualData.length - 1].cumulativeSavings : netSavings;

    const nextYearMonths = [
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
    const daysPerMonth = DAYS_PER_MONTH;
    let cumulativeSavings = decemberCumulativeSavings; // Start from December
    const projectedIncome = dailyAverageIncome * daysPerMonth;
    const projectedExpenses = dailyAverageExpenses * daysPerMonth;
    const projectedNetSavings = projectedIncome - projectedExpenses;

    // Every month of next year, January included, adds one month of projected savings
    const monthlyProjections = nextYearMonths.map(month => {
      cumulativeSavings += projectedNetSavings;

      return {
        month,
        projectedIncome,
        projectedExpenses,
        projectedNetSavings,
        cumulativeSavings,
      };
    });

    // The projection starts from this year's net savings and moves at this year's pace, so
    // the two always share a sign: savings either keep growing (null) or the year already
    // ended overspent and there is nothing left to run down (0).
    const monthsUntilZero: number | null = projectedNetSavings < 0 ? 0 : null;

    const projectedYearEndSavings = cumulativeSavings;

    const futureProjection: FutureProjection = {
      dailyAverageIncome,
      dailyAverageExpenses,
      dailyNetSavings,
      actualData,
      monthlyProjections,
      monthsUntilZero,
      projectedYearEndSavings,
    };

    // Create map of category ID to group name
    const categoryIdToGroup = new Map<string, string>();
    categories.forEach(cat => {
      if (cat.group) {
        categoryIdToGroup.set(cat.id, cat.group);
      }
    });

    // Calculate budget comparison if budget data is available
    const budgetComparison = calculateBudgetComparison(
      expenseTransactions,
      incomeTransactions,
      transferTransactions,
      categories,
      budgetData || [],
      accountOffbudgetMap,
      categoryIdToName,
      categoryIdToGroup,
      payeeIdToTransferAcct,
      accountIdToName,
      categoryIdToTombstone,
      groupTombstones,
      options.budgetCarryIn,
      options.budgetType,
    );

    // Stand-out moments: biggest purchase, priciest day, regular payments, personality
    const highlights = calculateHighlights(
      expenseTransactions.map(t => ({
        date: t.date,
        amount: integerToAmount(Math.abs(t.amount)),
        payee: resolvePayeeName(t),
        category: resolveCategory(t).categoryName,
        schedule: t.schedule,
        // A starting balance that counts (see above) is the other side of a loan or an
        // opening debt: real for the totals, but not something that was bought
        isTransfer:
          Boolean(t.payee && payeeIdToTransferAcct.has(t.payee)) ||
          resolvePayeeName(t).toLowerCase() === 'starting balance',
      })),
      {
        totalIncome,
        totalExpenses,
        savingsRate,
        daysElapsed: totalDays,
        topCategory:
          topCategories.length > 0 && topCategories[0].amount > 0
            ? { name: topCategories[0].categoryName, percentage: topCategories[0].percentage }
            : undefined,
      },
    );

    // Add group sort orders to budget comparison if available
    if (budgetComparison && groupSortOrders.size > 0) {
      budgetComparison.groupSortOrder = groupSortOrders;
    }

    return {
      year,
      daysElapsed: totalDays,
      totalIncome,
      totalExpenses,
      netSavings,
      savingsRate,
      monthlyData,
      topCategories,
      categoryTrends,
      topPayees,
      allPayees, // Include all payees for re-sorting
      transactionStats,
      topMonths,
      calendarData,
      fetchedAt: new Date(),
      allTransactions: yearTransactions, // Store transactions for filtering (selected year only)
      allCategories: categories, // Store all categories for transfer detection
      spendingVelocity,
      dayOfWeekSpending,
      accountBreakdown,
      spendingStreaks,
      transactionSizeDistribution,
      quarterlyData,
      categoryGrowth,
      savingsMilestones,
      futureProjection,
      budgetComparison,
      allCategorySpending,
      uncountedTransfersIn,
      highlights,
      currencySymbol,
    };
  } catch (error) {
    if (isDataTransformError(error)) {
      throw error;
    }
    const errorMessage = getErrorMessage(error);
    throw new DataTransformError(`Failed to transform data: ${errorMessage}`, error);
  }
}

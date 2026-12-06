export interface Transaction {
  id: string;
  account: string;
  date: string;
  amount: number;
  payee?: string;
  payee_name?: string;
  payee_tombstone?: boolean; // Whether the payee is deleted
  notes?: string;
  category?: string;
  category_name?: string; // Category name if available directly from transaction
  category_tombstone?: boolean; // Whether the category is deleted
  cleared?: boolean;
  reconciled?: boolean;
  parent_id?: string; // ID of parent transaction for split transactions
  schedule?: string; // ID of the schedule that created the transaction, if any
}

export interface Category {
  id: string;
  name: string;
  group?: string;
  is_income?: boolean;
  tombstone?: boolean; // Whether the category is deleted
}

export interface Account {
  id: string;
  name: string;
  type?: string;
  offbudget?: boolean;
}

export interface MonthlyData {
  month: string;
  income: number;
  expenses: number;
  netSavings: number;
}

export interface CategorySpending {
  categoryId: string;
  categoryName: string;
  group?: string; // Name of the category group, when the category has one
  amount: number;
  percentage: number;
}

export interface PayeeSpending {
  payee: string;
  amount: number;
  transactionCount: number;
}

export interface CategoryTrend {
  categoryId: string;
  categoryName: string;
  monthlyData: Array<{ month: string; amount: number }>;
}

export interface TransactionStats {
  totalCount: number;
  averageAmount: number;
  largestTransaction: Transaction | null;
}

export interface CalendarDay {
  date: string;
  count: number;
  amount: number;
}

export interface SpendingVelocity {
  dailyAverage: number; // Mean spending per day
  dailyMedian?: number; // Spending on the middle day, of the days that had any
  spendingDays?: number; // Number of days with spending
  // `range` is the week's dates, e.g. "1–7 Jun"; `period`/`week` its number, e.g. "Week 23"
  fastestPeriod: { period: string; range?: string; amount: number; averagePerDay: number };
  slowestPeriod: { period: string; range?: string; amount: number; averagePerDay: number };
  weeklyData: Array<{
    week: string;
    range?: string;
    startLabel?: string; // First day of the week, e.g. "1 Jun"
    totalSpending: number;
    averagePerDay: number;
  }>;
}

export interface DayOfWeekSpending {
  dayOfWeek: number; // 0 = Sunday, 6 = Saturday
  dayName: string;
  totalSpending: number;
  transactionCount: number;
  averageTransactionSize: number;
}

export interface AccountBreakdown {
  accountId: string;
  accountName: string;
  totalSpending: number;
  transactionCount: number;
  percentage: number;
}

export interface SpendingStreaks {
  longestSpendingStreak: { days: number; startDate: string; endDate: string };
  longestNoSpendingStreak: { days: number; startDate: string; endDate: string };
  totalSpendingDays: number;
  totalNoSpendingDays: number;
}

export interface TransactionSizeDistribution {
  buckets: Array<{ range: string; min: number; max: number; count: number; percentage: number }>;
  median: number;
  mode: number;
  mostCommonRange: string;
}

export interface QuarterlyData {
  quarter: string; // "Q1", "Q2", "Q3", "Q4"
  income: number;
  expenses: number;
  netSavings: number;
  months: string[];
}

export interface CategoryGrowth {
  categoryId: string;
  categoryName: string;
  firstMonthAmount: number;
  lastMonthAmount: number;
  totalChange: number;
  percentageChange: number;
  monthlyChanges: Array<{
    month: string;
    amount: number;
    change: number;
    percentageChange: number;
  }>;
}

export interface SavingsMilestone {
  milestone: string; // "$10k", "$25k", etc.
  amount: number;
  date: string;
  cumulativeSavings: number;
}

export interface FutureProjection {
  dailyAverageIncome: number;
  dailyAverageExpenses: number;
  dailyNetSavings: number;
  actualData: Array<{
    month: string;
    cumulativeSavings: number;
  }>;
  monthlyProjections: Array<{
    month: string;
    projectedIncome: number;
    projectedExpenses: number;
    projectedNetSavings: number;
    cumulativeSavings: number;
  }>;
  monthsUntilZero: number | null; // null if never reaches zero
  projectedYearEndSavings: number;
}

export interface BudgetAmount {
  categoryId: string;
  month: string;
  budgetedAmount: number;
  carryover?: boolean; // Actual's "rollover overspending" flag for this category and month
}

export type BudgetType = 'envelope' | 'tracking';

export interface AccountBalance {
  accountId: string;
  accountName: string;
  offbudget: boolean;
  closed: boolean;
  opening: number; // Balance at the start of the year
  closing: number; // Balance at the end of the year
  addedBalance: number; // Starting balances dated inside the year (account added part-way through)
}

export interface NetWorthData {
  opening: number;
  closing: number;
  change: number;
  changePercentage: number | null; // null when the opening figure is zero or negative
  onBudgetChange: number;
  offBudgetChange: number;
  /** Starting balances of accounts added during the year, already part of `change` */
  addedDuringYear: number;
  accounts: Array<AccountBalance & { change: number }>; // Largest change first
}

export interface YearComparisonCategory {
  categoryId: string;
  categoryName: string;
  current: number;
  previous: number;
  change: number;
  percentageChange: number | null; // null when there was no spending last year
}

export interface YearComparison {
  previousYear: number;
  /** True when the current year is unfinished and last year is cut off at the same date */
  samePeriod: boolean;
  income: { current: number; previous: number; change: number; percentageChange: number | null };
  expenses: { current: number; previous: number; change: number; percentageChange: number | null };
  netSavings: { current: number; previous: number; change: number };
  savingsRate: { current: number; previous: number; change: number }; // change in percentage points
  monthly: Array<{ month: string; current: number; previous: number }>; // Spending by month
  biggestIncreases: YearComparisonCategory[];
  biggestDecreases: YearComparisonCategory[];
}

export interface RecurringPayment {
  payee: string;
  monthlyAmount: number; // Typical amount per payment
  months: number; // Number of months it was paid in
  payments: number; // Number of payments
  total: number; // Total paid over the year
}

export interface PersonalityTrait {
  label: string;
  value: string; // Formatted for display, e.g. "47%"
  share: number; // 0-1, for drawing a bar
}

export interface Highlights {
  biggestPurchase: { payee: string; category: string; amount: number; date: string } | null;
  mostExpensiveDay: { date: string; amount: number; transactionCount: number } | null;
  recurringPayments: RecurringPayment[]; // Largest yearly total first
  recurringTotal: number;
  personality: {
    title: string;
    description: string;
    emoji?: string;
    traits?: PersonalityTrait[]; // What the personality was chosen from
  };
}

export interface CategoryBudget {
  categoryId: string;
  categoryName: string;
  categoryGroup?: string;
  monthlyBudgets: Array<{
    month: string;
    budgetedAmount: number;
    actualAmount: number;
    carryForward: number; // Amount carried forward from previous month
    effectiveBudget: number; // budgetedAmount + carryForward (available to spend)
    remaining: number; // effectiveBudget - actualAmount (carries forward to next month)
    variance: number; // actualAmount - effectiveBudget
    variancePercentage: number;
  }>;
  carryIn?: number; // Balance brought in from the end of the previous year
  totalBudgeted: number;
  totalActual: number;
  totalVariance: number;
  totalVariancePercentage: number;
}

export interface BudgetComparisonData {
  categoryBudgets: CategoryBudget[];
  monthlyTotals: Array<{
    month: string;
    totalBudgeted: number;
    totalActual: number;
    variance: number;
  }>;
  overallBudgeted: number;
  overallActual: number;
  overallVariance: number;
  overallVariancePercentage: number;
  groupSortOrder?: Map<string, number>; // Map of group name to sort_order
  groupTombstones?: Map<string, boolean>; // Map of group name to tombstone status
}

export interface WrappedData {
  year: number;
  daysElapsed?: number; // Days of the year covered so far (the full year once it has ended)
  totalIncome: number;
  totalExpenses: number;
  netSavings: number;
  savingsRate: number;
  monthlyData: MonthlyData[];
  topCategories: CategorySpending[];
  categoryTrends: CategoryTrend[];
  topPayees: PayeeSpending[];
  allPayees?: PayeeSpending[]; // Optional: all payees for re-sorting by different metrics
  transactionStats: TransactionStats;
  topMonths: Array<{ month: string; spending: number }>;
  calendarData: CalendarDay[];
  fetchedAt: Date;
  allTransactions?: Transaction[]; // Optional: store raw transactions for filtering
  allCategories?: Array<{ id: string; name: string }>; // Optional: store all categories for filtering
  spendingVelocity: SpendingVelocity;
  dayOfWeekSpending: DayOfWeekSpending[];
  accountBreakdown: AccountBreakdown[];
  spendingStreaks: SpendingStreaks;
  transactionSizeDistribution: TransactionSizeDistribution;
  quarterlyData: QuarterlyData[];
  categoryGrowth: CategoryGrowth[];
  savingsMilestones: SavingsMilestone[];
  futureProjection: FutureProjection;
  budgetComparison?: BudgetComparisonData;
  allCategorySpending?: CategorySpending[]; // Every category, not just the top ten
  /** Money that arrived by transfers which are listed in the categories but not counted as income */
  uncountedTransfersIn?: number;
  /** Last year's spending personality, when last year has spending */
  previousPersonality?: { year: number; title: string; emoji?: string };
  highlights?: Highlights;
  netWorth?: NetWorthData; // Added by useActualData from account balances
  yearComparison?: YearComparison; // Added by useActualData when last year has data
  currencySymbol: string; // Currency symbol from preferences table (defaults to "$")
}

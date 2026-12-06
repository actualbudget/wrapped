# Agents.md - Tool Usage Guide

This document explains how to use the tools and utilities available in the Actual Budget Wrapped project.

## Table of Contents

- [CHANGELOG Maintenance](#changelog-maintenance)
- [File API Service](#file-api-service)
- [React Hooks](#react-hooks)
- [Data Transformation Utilities](#data-transformation-utilities)
- [Type Definitions](#type-definitions)

## CHANGELOG Maintenance

**IMPORTANT**: Agents MUST update `CHANGELOG.md` after making any code changes to the project.

### Update Requirements

1. **When to Update**: Update `CHANGELOG.md` after making any changes to:
   - Source code files (`.ts`, `.tsx`, `.js`, `.jsx`)
   - Configuration files (e.g., `package.json`, `vite.config.ts`, `tsconfig.json`)
   - Documentation files (e.g., `README.md`, `AGENTS.md`)
   - Test files that represent new functionality
   - Build or deployment configurations

2. **Format**: Use date-based format with entries grouped by date (YYYY-MM-DD)
   - Most recent entries appear at the top
   - Each date section should be formatted as: `## YYYY-MM-DD`
   - **Getting Today's Date**: Use the CLI command to get the current date in the correct format:
     ```bash
     date +%Y-%m-%d
     ```
     This will output the date in YYYY-MM-DD format (e.g., `2026-01-08`)

3. **Categories**: Use appropriate categories under each date:
   - **Added**: New features, components, utilities, or functionality
   - **Changed**: Changes to existing functionality or behavior
   - **Fixed**: Bug fixes or corrections
   - **Removed**: Removed features, code, or functionality
   - **Security**: Security-related updates

4. **Entry Format**:
   - Add entries under the current date (YYYY-MM-DD)
   - If a date section doesn't exist for today, create it at the top of the file
   - Each entry should be concise but descriptive
   - Use bullet points for multiple entries under the same category
   - Example:

     ```
     ## 2026-01-04

     ### Added
     - New feature description

     ### Fixed
     - Bug fix description
     ```

5. **Placement**: Always add new entries to the top of the file, under the current date. If today's date section already exists, add your entry to the appropriate category within that section.

### Example

```markdown
## 2026-01-04

### Added

- New calendar heatmap visualization component
- Support for currency override in settings

### Changed

- Updated data transformation logic to handle transfers more efficiently

### Fixed

- Resolved issue with off-budget transaction filtering
```

Remember: The CHANGELOG serves as a historical record of all project changes. Keep entries clear and meaningful for future reference.

## File API Service

The File API service (`src/services/fileApi.ts`) opens an exported budget (zip file) in the browser and reads it through Actual's own API, `@actual-app/api` (browser build). The API runs Actual's budget engine in a web worker; it is imported on demand (it is a large chunk) and started once. Queries use ActualQL (`api.q(...)` with `api.aqlQuery`), so merged categories and payees are already resolved, and budget figures come from `api.getBudgetMonth`, Actual's own calculation. Do not read the SQLite file directly.

Things to know when changing it:

- The API keeps the imported budget in the browser's storage. `initialize()` removes the previous budget, `shutdown()`/`clearBudget()` remove the open one, and starting the API removes any left by an earlier visit, so nothing is kept
- `q('table').withDead()` includes deleted rows; `q('transactions').withoutValidatedRefs()` keeps the ids of deleted categories and payees (otherwise they come back as `null`)
- A budget exported from a newer Actual than the installed `@actual-app/api` fails to import (`out-of-sync-migrations`); keep the dependency up to date
- The worker is created from a `blob:` URL, which the Content-Security-Policy in `netlify.toml` allows with `worker-src 'self' blob:`
- The package also lists `better-sqlite3` for its Node build, which this app never uses; `dependenciesMeta` in `package.json` stops it being compiled on install

### `initialize(file: File): Promise<void>`

Starts Actual's API if needed and imports the exported budget zip file with `api.importBudget`. Throws a `FileValidationError` when the file is too large, empty or not an Actual export, and a `DatabaseError` when it comes from a newer version of Actual.

**Parameters:**

- `file`: A File object containing the exported budget zip file

**Example:**

```typescript
import { initialize } from '../services/fileApi';

const fileInput = document.querySelector('input[type="file"]');
const file = fileInput.files[0];
await initialize(file);
```

**Important:** Must be called before any other fileApi functions. Closes any existing database before loading a new one.

### `getAccounts(): Promise<Account[]>`

Retrieves all accounts from the database.

**Returns:** Array of Account objects with:

- `id`: Account ID
- `name`: Account name
- `type`: Account type
- `offbudget`: Boolean indicating if account is off-budget

**Example:**

```typescript
import { getAccounts } from '../services/fileApi';

const accounts = await getAccounts();
console.log(accounts); // [{ id: '...', name: 'Checking', type: 'checking', offbudget: false }, ...]
```

### `getCategories(): Promise<Category[]>`

Retrieves all categories from the database (including deleted categories).

**Returns:** Array of Category objects with:

- `id`: Category ID
- `name`: Category name
- `group`: Category group name (optional)
- `is_income`: Boolean indicating if category is income
- `tombstone`: Boolean indicating if category is deleted

**Example:**

```typescript
import { getCategories } from '../services/fileApi';

const categories = await getCategories();
const incomeCategories = categories.filter(cat => cat.is_income);
```

### `getPayees(): Promise<Array<{id: string, name: string, tombstone?: boolean, transfer_acct?: string}>>`

Retrieves all payees from the database (including deleted payees).

**Returns:** Array of payee objects with:

- `id`: Payee ID
- `name`: Payee name
- `tombstone`: Boolean indicating if payee is deleted
- `transfer_acct`: Account ID if this payee represents a transfer (optional)

**Example:**

```typescript
import { getPayees } from '../services/fileApi';

const payees = await getPayees();
const transferPayees = payees.filter(p => p.transfer_acct);
```

### `getAllTransactionsForYear(year: number): Promise<Transaction[]>`

Retrieves all transactions for a specific year across all accounts.

**Parameters:**

- `year`: The year (e.g., 2026)

**Returns:** Array of Transaction objects with full details including payee names, category names, and tombstone flags.

**Example:**

```typescript
import { getAllTransactionsForYear } from '../services/fileApi';

const transactions2026 = await getAllTransactionsForYear(2026);
const expenses = transactions2026.filter(t => t.amount < 0);
```

**Note:** This function returns all transactions. Filtering (transfers, off-budget transactions, and starting balances) is handled by `transformToWrappedData()`.

### Year, balance and budget queries

- `getAvailableYears(): Promise<number[]>`: years that have transactions, newest first
- `getAccountBalances(year): Promise<AccountBalance[]>`: each account's balance at the start and end of the year. These are plain balances, matching Actual's net worth report. `addedBalance` is the part of the change that came from starting balances dated inside the year (accounts added part-way through), reported separately because it may or may not be new money
- `getBudgetType(): Promise<'envelope' | 'tracking'>`: from the `budgetType` preference (`rollover`/`envelope` or `report`/`tracking`)
- `getBudgetedAmounts(year)`: what each spending category was budgeted in each month, from `api.getBudgetMonth` (income categories skipped). Being Actual's own figures, they follow the budget type and include the budgets of merged categories; a deleted category has no budget
- `getBudgetCarryIn(year): Promise<Map<string, number>>`: what each category had left at the end of the previous year, from Actual's figures for that December (kept when positive in an envelope budget, or whenever rollover is on)

### `integerToAmount(amount: number): number`

Utility function to convert integer amounts (stored as cents) to decimal amounts (dollars).

**Parameters:**

- `amount`: Amount in cents (integer)

**Returns:** Amount in dollars (decimal)

**Example:**

```typescript
import { integerToAmount } from '../services/fileApi';

const cents = 12345;
const dollars = integerToAmount(cents); // 123.45
```

### `shutdown(): Promise<void>`

Shuts down and cleans up the database connection. Should be called when done with the database or when the component unmounts.

**Example:**

```typescript
import { shutdown } from '../services/fileApi';

// In cleanup or component unmount
await shutdown();
```

### `clearBudget(): Promise<void>`

Clears the current budget data by closing the database. Useful when loading a new budget file.

**Example:**

```typescript
import { clearBudget, initialize } from '../services/fileApi';

// Clear old data before loading new file
await clearBudget();
await initialize(newFile);
```

## React Hooks

### `useActualData()`

A React hook that manages loading and processing Actual Budget data from a zip file.

**Returns:** Object with:

- `data`: `WrappedData | null` - The processed wrapped data
- `loading`: `boolean` - Loading state
- `error`: `string | null` - Error message if loading failed
- `progress`: `number` - Loading progress (0-100)
- `fetchData`: `(file: File, includeOffBudget?: boolean, includeBudgetedTransfers?: boolean, includeAllTransfers?: boolean, overrideCurrencySymbol?: string) => Promise<void>` - Function to load data from a file
- `refreshData`: `(includeOffBudget?: boolean, includeBudgetedTransfers?: boolean, includeAllTransfers?: boolean, overrideCurrencySymbol?: string) => Promise<void>` - Function to reload data from the last loaded file
- `retransformData`: `(includeOffBudget: boolean, includeBudgetedTransfers: boolean, includeAllTransfers: boolean, overrideCurrencySymbol?: string) => void` - Function to re-transform data with new filter settings
- `retry`: `() => Promise<void> | undefined` - Function to retry loading the last file
- `year`: `number | null` - The year being shown
- `availableYears`: `number[]` - Years the budget has transactions in, newest first
- `changeYear`: `(year: number) => Promise<void>` - Load another year from the open budget, keeping the current settings

The hook picks the year with `pickYear(availableYears, getDefaultYear())` (`src/utils/constants.ts`): the current year from November, otherwise the previous one, falling back to the latest year with data. It also adds `netWorth` and, when last year has spending, `yearComparison` to the data. Tests that depend on the default year should pin the clock.

**Example:**

```typescript
import { useActualData } from '../hooks/useActualData';

function MyComponent() {
  const { data, loading, error, fetchData } = useActualData();

  const handleFileUpload = async (file: File) => {
    await fetchData(file);
  };

  if (loading) return <div>Loading...</div>;
  if (error) return <div>Error: {error}</div>;
  if (!data) return <div>No data loaded</div>;

  return <div>Total Income: ${data.totalIncome}</div>;
}
```

**Usage Pattern:**

1. Call `fetchData(file, includeOffBudget, includeBudgetedTransfers, includeAllTransfers, overrideCurrencySymbol)` when a user uploads a budget zip file
2. The hook automatically initializes the database, fetches all data, and transforms it
3. Access the processed `data` once loading completes
4. Use `retransformData()` to re-process data when filter toggles change (without reloading from file)
5. The hook automatically cleans up the database on component unmount

**Filter Parameters:**

- `includeOffBudget`: Include transactions from off-budget accounts (default: `false`)
- `includeBudgetedTransfers`: Include transfers between on-budget and off-budget accounts (on→off or off→on) (default: `true`). When `true` but `includeAllTransfers` is `false`, excludes transfers between two on-budget accounts (on→on) and transfers between two off-budget accounts (off→off)
- `includeAllTransfers`: Include all transfers including between two on-budget accounts and between two off-budget accounts (default: `false`). When enabled, automatically enables `includeBudgetedTransfers` and includes ALL transfer types
- `overrideCurrencySymbol`: Override the currency symbol from the database (optional)

### `useAnimatedNumber(target: number, duration?: number, decimals?: number): number`

A React hook that animates a number from 0 to a target value over a specified duration.

**Parameters:**

- `target`: Target number to animate to
- `duration`: Animation duration in milliseconds (default: 1000)
- `decimals`: Number of decimal places (default: 0)

**Returns:** The current animated value

**Example:**

```typescript
import { useAnimatedNumber } from '../hooks/useAnimatedNumber';

function AnimatedCounter({ value }: { value: number }) {
  const animatedValue = useAnimatedNumber(value, 1500, 2);

  return <div>${animatedValue.toFixed(2)}</div>;
}
```

**Use Cases:**

- Animating currency values
- Counting up statistics
- Smooth number transitions

### `useIsMobile(): boolean` and `useChartLayout()`

`useIsMobile` is true on screens up to 768px wide (the breakpoint used in the stylesheets). `useChartLayout` builds on it for Recharts sizing:

- `height(desktop)`: the desktop height, capped on phones
- `margin(desktop)`: the desktop margin with side gutters trimmed on phones
- `radius(desktop)`: pie radius, shrunk on phones
- `isMobile`: for anything else that needs to differ

New charts should take their height, margin and radius from this hook rather than fixed numbers.

### `useSwipeNavigation(onNext, onPrevious): void`

Listens for quick horizontal swipes on touch screens and calls `onNext` (swipe left) or `onPrevious` (swipe right). Swipes that start on a chart (`.recharts-wrapper`), inside a sideways-scrolling element, on a form control, or on anything marked `data-no-swipe` are ignored so those keep their own drag behaviour.

### `useLocalStorage<T>(key: string, initialValue: T): [T, (value: T | ((val: T) => T)) => void]`

A React hook that syncs state with localStorage, similar to `useState` but persists values across page reloads.

**Parameters:**

- `key`: LocalStorage key name
- `initialValue`: Initial value if key doesn't exist

**Returns:** Tuple `[value, setValue]` similar to `useState`

**Example:**

```typescript
import { useLocalStorage } from '../hooks/useLocalStorage';

function Settings() {
  const [theme, setTheme] = useLocalStorage('theme', 'light');

  return (
    <select value={theme} onChange={(e) => setTheme(e.target.value)}>
      <option value="light">Light</option>
      <option value="dark">Dark</option>
    </select>
  );
}
```

**Features:**

- Automatically syncs with localStorage
- Handles JSON serialization/deserialization
- Supports functional updates: `setValue(prev => prev + 1)`
- Gracefully handles errors (returns initialValue on parse errors)

## Data Transformation Utilities

### `transformToWrappedData(transactions, categories, payees, accounts, year?, includeOffBudget?, includeBudgetedTransfers?, includeAllTransfers?, currencySymbol?, budgetData?, groupSortOrders?): WrappedData`

Transforms raw transaction data into a structured `WrappedData` object with all calculated metrics and aggregations.

**Parameters:**

- `transactions`: Array of Transaction objects
- `categories`: Array of Category objects
- `payees`: Array of Payee objects
- `accounts`: Array of Account objects
- `year`: Optional year number (defaults to 2026)
- `includeOffBudget`: Optional boolean to include off-budget transactions (defaults to `false`)
- `includeBudgetedTransfers`: Optional boolean to include transfers between on-budget and off-budget accounts (on→off or off→on) (defaults to `true`). When `true` but `includeAllTransfers` is `false`, excludes transfers between two on-budget accounts (on→on) and transfers between two off-budget accounts (off→off). When `false`, excludes ALL transfers
- `includeAllTransfers`: Optional boolean to include all transfers including between two on-budget accounts and between two off-budget accounts (defaults to `false`). When `true`, automatically enables `includeBudgetedTransfers` and includes ALL transfer types
- `currencySymbol`: Optional currency symbol string (defaults to `'$'`)
- `budgetData`: Optional array of budget data for budget comparison
- `groupSortOrders`: Optional map of category group sort orders
- `groupTombstones`, `includeIncomeInCategories`: see the hook's filter parameters
- `options`: Optional `{ budgetCarryIn?: Map<string, number>; budgetType?: 'envelope' | 'tracking' }`. `budgetCarryIn` is each category's balance at the end of the previous year (from `getBudgetCarryIn`); `budgetType` selects the carry-over rule

**Returns:** `WrappedData` object containing:

- Year summary (income, expenses, savings rate)
- Monthly breakdowns
- Top categories and trends
- Top payees
- Transaction statistics
- Calendar heatmap data
- Spending velocity metrics
- Day of week analysis
- Account breakdowns
- Spending streaks
- Transaction size distributions
- Quarterly comparisons
- Category growth/decline
- Savings milestones
- Future projections

**Example:**

```typescript
import {
  getAllTransactionsForYear,
  getCategories,
  getPayees,
  getAccounts,
} from '../services/fileApi';
import { transformToWrappedData } from '../utils/dataTransform';

const transactions = await getAllTransactionsForYear(2026);
const categories = await getCategories();
const payees = await getPayees();
const accounts = await getAccounts();

const wrappedData = transformToWrappedData(
  transactions,
  categories,
  payees,
  accounts,
  2026,
  false, // includeOffBudget
  true, // includeBudgetedTransfers (default: true)
  false, // includeAllTransfers
  '$', // currencySymbol
);

console.log(wrappedData.totalIncome);
console.log(wrappedData.topCategories);
console.log(wrappedData.monthlyData);
```

**Important Notes:**

- Automatically filters transactions to the specified year (defaults to 2026)
- **Transfer Filtering**:
  - By default (`includeBudgetedTransfers = true`, `includeAllTransfers = false`): Includes transfers between on-budget and off-budget accounts (on→off or off→on). Excludes transfers between two on-budget accounts (on→on) and transfers between two off-budget accounts (off→off)
  - When `includeBudgetedTransfers = false`: Excludes ALL transfers regardless of account types
  - When `includeAllTransfers = true`: Includes ALL transfers (on→on, on→off, off→on, off→off). Automatically enables `includeBudgetedTransfers`
- **Transfer Labeling**: When transfers are included:
  - **Categories**: Transfers without categories are automatically labeled with the destination account name (e.g., "Transfer: Savings Account") instead of showing as "Uncategorized"
  - **Payees**: Transfer payees are automatically labeled with the destination account name (e.g., "Transfer: Savings Account") instead of showing as "Unknown"
  - Multiple transfers to the same account are grouped together in both categories and payees
- **Transfers and the totals**: a transfer leg only adds to `totalIncome`/`totalExpenses` when it sits in a counted account (on-budget, or any account with `includeOffBudget`) and the other end does not. `includeAllTransfers` lists the rest in the categories and payees without counting them; `uncountedTransfersIn` is what those brought in, used to balance the money flow chart
- **Off-Budget Filtering**: Excludes off-budget transactions by default (the app itself turns `includeOffBudget` on by default, in `src/App.tsx`). Set `includeOffBudget = true` to include them. Uncategorised entries in off-budget accounts are then netted over the year as one "Off Budget" line. Transfers between an on-budget and an off-budget account are then internal and are left out of the totals (unless `includeAllTransfers`), so they are not counted as both income and spending
- Excludes starting balance transactions (transactions where payee name is "Starting Balance"), unless one is filed under a spending (non-income) category: that is the other side of a loan or opening debt, and counts so the money received does not look like income
- **Category Merges**: When a category is deleted and merged into another category, transactions are automatically resolved through the `category_mapping` table:
  - Transactions from merged categories appear under the merged (target) category name
  - Handles transitive merges (Category A → B → C resolves to C)
  - A merged category's budgets are part of the target category's, because Actual adds them when it merges
  - Only non-merged deleted categories show the "deleted: " prefix
- Handles deleted categories/payees (marks with "deleted: " prefix for non-merged deleted categories)
- Converts amounts from cents to dollars
- **Income vs expenses**: headline totals follow each category's net over the year, not the sign of each transaction. A category that paid out more than it received counts as spending (refunds reduce `totalExpenses`); one that received more than it paid out counts as income. Neither total can be negative. Transactions without a category fall back to their sign
- **Year in progress**: when the selected year has not ended, daily averages, weekly velocity, streaks and the future projection only cover days up to today (`daysElapsed` in the result). Tests should pin the clock with `vi.setSystemTime`
- Calculates all derived metrics automatically

### Other calculations

- `calculateHighlights(expenses, context)` (`src/utils/highlights.ts`): biggest purchase, most expensive day, regular payments and a spending personality. Called inside `transformToWrappedData`; transfers are never purchases
- `buildMoneyFlow(data, options?)` (`src/utils/moneyFlow.ts`): nodes and links for the Sankey chart on the categories page (income sources, category groups, largest categories, saved or drawn from savings); `null` when nothing was spent
- `calculateNetWorth(balances)` (`src/utils/netWorth.ts`): totals and per-account changes from `getAccountBalances`
- `calculateYearComparison(current, previous, samePeriod?)` (`src/utils/yearComparison.ts`): compares two `WrappedData` results produced with the same settings
- `formatMoney` / `formatPercentageChange` (`src/utils/format.ts`): shared formatting for the newer pages

Pages that need optional data (`netWorth`, `yearComparison`, `highlights`) declare `isAvailable` in the `PAGES` list in `src/App.tsx` and are skipped when it is missing.

Each entry in `PAGES` also names its `chapter` (the big picture, where it went, when it went, the plan, the fun bit), shown beside the progress bar; keep pages of one chapter together. A page leads with a sentence from `src/utils/headlines.ts` (one function per page, returning `null` when the data cannot support one) and shows its plain title as a small label above (`styles.eyebrow`). New pages should follow the same pattern.

### Share card (`src/utils/shareCard.ts`)

The shareable summary image on the final page is built in two steps so its content can be tested without a canvas:

- `buildShareCardModel(data, { hideAmounts? })` picks the content (hero figure, money stats, highlights, top spending categories). With `hideAmounts`, nothing that reveals a sum of money is included
- `drawShareCard(canvas, model)` draws that model onto a 1080×1350 canvas; `shareCardToFile(canvas, year)` turns it into a PNG `File`

The `ShareCard` component (`src/components/ShareCard.tsx`) renders the preview and the download/share buttons. Change what appears on the card in `buildShareCardModel`, and how it looks in `drawShareCard`.

## Type Definitions

All TypeScript types are defined in `src/types/index.ts`. Key types include:

### Core Data Types

**`Transaction`**

- Represents a single financial transaction
- Fields: id, account, date, amount, payee, payee_name, category, category_name, notes, cleared, reconciled, schedule
- `amount` is stored in cents (negative for expenses, positive for income)

**`Account`**

- Represents a budget account
- Fields: id, name, type, offbudget

**`Category`**

- Represents a budget category
- Fields: id, name, group, is_income, tombstone

**`WrappedData`**

- Main data structure containing all processed budget data
- Includes all calculated metrics, trends, and aggregations
- Used throughout the application to display wrapped pages

### Aggregated Data Types

**`MonthlyData`**: Income, expenses, and net savings per month

**`CategorySpending`**: Total spending per category with percentage

**`PayeeSpending`**: Total spending per payee with transaction count

**`CategoryTrend`**: Monthly spending trends for a category

**`TransactionStats`**: Summary statistics (count, average, largest)

**`CalendarDay`**: Daily transaction count and amount for heatmap

**`SpendingVelocity`**: Daily averages and fastest/slowest spending periods

**`DayOfWeekSpending`**: Spending patterns by day of week

**`AccountBreakdown`**: Spending breakdown by account

**`SpendingStreaks`**: Longest spending and no-spending streaks

**`TransactionSizeDistribution`**: Distribution of transaction amounts by size buckets

**`QuarterlyData`**: Aggregated data by quarter (Q1-Q4)

**`CategoryGrowth`**: Category growth/decline metrics over time

**`SavingsMilestone`**: Milestone achievements for savings thresholds

**`FutureProjection`**: Projected savings and income/expenses for the next year

## Common Usage Patterns

### Loading and Processing Budget Data

```typescript
import { useActualData } from '../hooks/useActualData';

function BudgetViewer() {
  const { data, loading, error, progress, fetchData, retry } = useActualData();

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      await fetchData(file);
    }
  };

  if (loading) return <LoadingSpinner />;
  if (error) return <ErrorMessage error={error} />;
  if (!data) return <FileUploadForm onFileSelect={handleFileSelect} />;

  return <WrappedPages data={data} />;
}
```

### Direct File API Usage (Advanced)

```typescript
import {
  initialize,
  getAllTransactionsForYear,
  getCategories,
  getPayees,
  getAccounts,
  shutdown,
  integerToAmount,
} from '../services/fileApi';

async function processBudgetFile(file: File) {
  try {
    // Initialize database
    await initialize(file);

    // Fetch data
    const [transactions, categories, payees, accounts] = await Promise.all([
      getAllTransactionsForYear(2026),
      getCategories(),
      getPayees(),
      getAccounts(),
    ]);

    // Process transactions
    const expenses = transactions
      .filter(t => t.amount < 0)
      .map(t => ({
        ...t,
        amount: integerToAmount(Math.abs(t.amount)),
      }));

    return { expenses, categories, payees, accounts };
  } finally {
    // Cleanup
    await shutdown();
  }
}
```

### Animating Numbers

```typescript
import { useAnimatedNumber } from '../hooks/useAnimatedNumber';

function AnimatedStat({ label, value }: { label: string; value: number }) {
  const animated = useAnimatedNumber(value, 1000, 0);

  return (
    <div>
      <div>{label}</div>
      <div className="big-number">{animated.toLocaleString()}</div>
    </div>
  );
}
```

## Testing Against Whole Budgets

Actual's API needs a real browser, so whole budgets are tested with Playwright in `e2e/budgets.spec.ts`. `buildBudgetFile(fixture)` (`src/test-utils/budgetFixture.ts`) creates a budget from a short description by driving Actual's API as a person would use the app (accounts, categories, transactions, budgets and rollover, then deleting or merging categories) and exports it. `loadBudgetPage(fixture)` runs that export through `initialize()`, the real queries and `transformToWrappedData`. The spec loads the module in the page from the dev server and checks the results against figures worked out by hand. Add a fixture there when a budget behaves differently from what the app shows.

`src/services/fileApi.test.ts` replaces `@actual-app/api` with a fake and only checks how its answers are turned into the app's types.

## Error Handling

All fileApi functions throw errors if:

- Database is not initialized (call `initialize()` first)
- The file is not an Actual export, or comes from a newer version of Actual
- A query fails

Always wrap fileApi calls in try-catch blocks:

```typescript
try {
  await initialize(file);
  const accounts = await getAccounts();
} catch (error) {
  console.error('Failed to load budget:', error);
  // Handle error appropriately
}
```

The `useActualData` hook automatically handles errors and exposes them via the `error` return value.

## Performance Considerations

- `getAllTransactionsForYear()` loads all transactions for the year - can be slow for large datasets
- `transformToWrappedData()` performs many calculations - consider memoizing if called frequently
- Database initialization (`initialize()`) only needs to happen once per file upload
- Use `shutdown()` to free memory when done with the database

## Browser Compatibility

- Requires browsers with WebAssembly support (all modern browsers)
- Uses `@actual-app/api`'s browser build: a web worker with SQLite compiled to WebAssembly, all inlined in the package (nothing to copy or serve, no cross-origin isolation needed). It stores the open budget in the origin private file system, or IndexedDB where that is unavailable
- Uses localStorage API for `useLocalStorage` hook
- Uses `requestAnimationFrame` for `useAnimatedNumber` hook

# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and this project adheres to date-based versioning with entries grouped by date.

## 2026-12-06

### Added

- New year fireworks behind the pages (`Fireworks` component): a canvas drawn in the app's colours that sits behind the content, ignores clicks, is hidden from assistive technology, pauses while the tab is in the background, and shows a single still frame when reduced motion is requested
- Categories page: a flow (Sankey) chart of the year's money, from the categories it came in under, through the category groups, to the largest categories, with what was saved or drawn from savings (`buildMoneyFlow` in `src/utils/moneyFlow.ts`, `MoneyFlowChart`). Small groups and categories are folded together, and a phone shows groups only. `CategorySpending` now carries the category's `group`
- Whole-budget tests for envelope, tracking, untyped, merged-category, deleted-category and first-year budgets, run through the same steps as the app with the expected figures worked out by hand (now `e2e/budgets.spec.ts`, see Changed)
- The intro page teases the spending personality without giving it away, and the personality page says what last year's was (`previousPersonality`, from the whole of the previous year)
- Personality page: the spending personality gets its own reveal as the last page before the outro, with bars for each thing a personality is chosen from (share kept, top category, weekends, regular payments, no-spend days, purchases a day), and appears under the year on the share card. The Highlights page keeps the stand-out purchases and regular payments
- Net Worth page: change in the balance of every account over the year, with the start and end totals and the split between on-budget and off-budget accounts (`getAccountBalances`, `calculateNetWorth`). Balances match Actual's net worth report; starting balances of accounts added during the year are part of the change and are called out separately. Hovering an account shows its start and end balance, the change in money and percent, and whether it is on- or off-budget
- Year-on-year page, shown when the previous year has spending: spending, income and savings rate against last year, spending month by month, and the categories that rose and fell most (`calculateYearComparison`). While the year is in progress, last year is cut off at the same date
- Highlights page: a spending personality, the biggest purchase, the most expensive day and regular payments (payees paid about monthly for a similar amount) (`calculateHighlights`)
- Year picker in the settings menu, listing every year the budget has transactions in
- Shareable summary card on the final page: a 1080×1350 image with the savings rate, income/spent/saved, a few highlights and the top five spending categories, drawn in the browser (`src/utils/shareCard.ts`, `ShareCard` component). It can be downloaded as a PNG or sent to the system share sheet where the browser supports sharing files, and a "Hide amounts" option leaves only rates, shares, counts and names on the card
- Mobile support: swipe left and right to move between pages (`useSwipeNavigation`; drags that start on a chart, a sideways-scrolling area or a form control are left alone), and `useIsMobile` / `useChartLayout` hooks that give charts phone-appropriate heights, margins and pie sizes

### Changed

- Off-budget accounts are included by default, so money moved into off-budget savings and investment accounts counts as saved rather than spent (the app's default; `transformToWrappedData` itself still defaults to leaving them out). Anyone who has already used the toggle keeps their choice
- The export instructions on the upload form and in the README point to Settings → Export data, since Actual no longer keeps the export under Advanced
- The browser tab title follows the year being shown ("Actual Budget 2026 Wrapped"), and is "Actual Budget Wrapped" before a budget is loaded; the README no longer names a year
- Budget files are now opened with Actual's own API (`@actual-app/api`, browser build) instead of reading the SQLite file with sql.js. `src/services/fileApi.ts` keeps the same functions but asks Actual's engine: transactions through ActualQL (merged categories and payees resolved by Actual), budgets and the balances carried into the year from `getBudgetMonth`. A deleted category no longer shows a budget, as in Actual. The API is loaded only when a file is opened, and the imported copy is removed from the browser's storage when another file is loaded, the tab closes, or on the next visit
- Content-Security-Policy in `netlify.toml` allows `worker-src 'self' blob:`, which the API's web worker needs
- Whole-budget tests moved to Playwright (`e2e/budgets.spec.ts`): the test budgets are now created through Actual's API in the browser (including a real category merge and a deleted category) instead of hand-written database tables
- When several purchases tie for the biggest, the earliest is named
- README and AGENTS.md describe the new way budgets are read, and what is kept in the browser while a budget is open
- README screenshot (`demo.png`) retaken from the demo budget to show the current intro page
- The fastest and slowest weeks, and the pace chart, show the week's dates ("1–7 Jun") instead of a week number
- The payees chart leaves out transfers between your own accounts
- Pages lead with a sentence drawn from the data (for example "You paid Landlord £9,600, more than anyone else") with the old title as a small label above it (`src/utils/headlines.ts`). The payee views are now "Most spent" and "Most visited", and the headline names both. Starting balances are no longer listed as a payee
- The daily spending figure is now the median day (`spendingVelocity.dailyMedian`, the median of the days that had spending), with the number of spending days and the mean shown beneath it, so one large purchase no longer sets the pace
- Category Trends is now part of the Top Spending Categories page, and Spending Velocity part of the calendar page, so each subject is told on one page (`CategoryTrendsChart`, `SpendingPaceChart`)
- Pages are grouped into chapters (the big picture, where it went, when it went, the plan, the fun bit) and reordered to match; the chapter name is shown beside the progress bar
- Highlights page: regular payments are found far more reliably. Payments made from one of Actual's schedules count after three months; otherwise payments are grouped by payee and amount (so several subscriptions from one payee are found separately), must fall at the same time of the month, and may change price part-way through the year. The list shows pence and the number of payments
- The year shown is no longer fixed in code: it defaults to the current year from November and the previous year before that (`getDefaultYear`), falling back to the latest year the budget has transactions in (`pickYear`). `useActualData` now also returns `year`, `availableYears` and `changeYear`
- `transformToWrappedData` takes a final `options` argument (`budgetCarryIn`, `budgetType`) and returns `allCategorySpending` and `highlights`
- The "budgeted transfers" toggle is disabled while off-budget accounts are included, where it has no effect
- Phone layout (screens up to 768px wide): navigation is a single compact row of previous, progress and next that clears the home indicator; the settings button is an icon in the corner that no longer covers page titles; stat cards sit two to a row; chart cards use the full width; the calendar legend stays pinned while the year scrolls sideways
- Pages use dynamic viewport height and the viewport covers device safe areas

- While the selected year is still in progress, daily averages, weekly velocity, spending streaks, the future projection and the calendar's average per day now cover only the days elapsed so far instead of assuming a full 365 days (`WrappedData.daysElapsed` exposes the count)
- Category growth compares the first month with any transactions against the last finished month with any, instead of always January against December
- Budget comparison nets refunds and other inflows against a category's spending (income categories excluded) and honours Actual's "rollover overspending" flag (`carryover`) when carrying balances between months; `getBudgetedAmounts` now returns that flag
- Future Projection shows the monthly shortfall when spending exceeds income, replacing the "Months Until Zero Savings" card (`monthsUntilZero` is now `0` when overspent, `null` otherwise)
- Added a shared `BudgetAmount` type for budget rows
- Headline income and expenses (totals, monthly breakdown, savings rate and everything derived from them) are now classified by what each category did over the year instead of by the sign of each transaction: a category that paid out more than it received is spending (so refunds lower expenses rather than counting as income), and one that received more than it paid out is income. Neither total can go negative, so the savings rate never exceeds 100%. Transactions without a category still go by sign

### Removed

- `sql.js` and `jszip` dependencies, the WebAssembly copy plugin (`vite-plugin-copy-wasm.ts`), `public/sql-wasm-browser.wasm`, the sql.js type declarations and `getCategoryMappings`
- Account Breakdown page: spending per account said little, and the Net Worth page now tells the story of each account

### Fixed

- "Include all transfers" no longer counts both legs of a transfer as income and spending, which inflated both totals and dragged the savings rate towards zero. A transfer now only counts towards the totals when it crosses the edge of the accounts being counted; the others are still listed in the categories and payees, and the money flow chart balances them (`uncountedTransfersIn`)
- With off-budget accounts included, uncategorised entries in them (weekly balance updates of an investment, say) are netted over the year instead of every rise counting as income and every fall as spending. Income less spending then matches the change in net worth, apart from starting balances
- Monthly page headline: the quietest month is chosen from completed months only, so the month in progress is no longer named for having little spending so far
- The "Largest Transaction" on the monthly page could be a transfer between your own accounts or a starting balance; it is now always a real payment or receipt
- Budget page: when a category is merged, Actual adds its budgets to the category it merged into and leaves the old rows behind. Those rows were shown as a second "Deleted" budget, counting the money twice in the totals and in what was carried in; they are now ignored
- Budget page: a budget row for an income category is skipped in envelope budgets too, not only tracking ones
- A starting balance that counts towards the totals (the other side of a loan) no longer appears as a week of enormous spending on the pace chart, or in the typical spending day
- A split transaction whose parent has a transfer payee (part of the payment going to another account) was counted twice: the parent's total and its children. Split parents are now always left out
- Long account names no longer wrap over each other on the account charts: axis labels are cut to one line (`truncateLabel`), with the full name in the tooltip and legend
- With off-budget accounts included, a transfer between an on-budget and an off-budget account was counted twice: once as spending and once as income. Both ends are now accounts being counted, so the transfer is left out of the totals (the "all transfers" setting still includes everything). The on-budget leg still counts against its category on the budget page
- Budget page: categories now start January with the balance they had at the end of the previous year (worked out by replaying earlier months), instead of starting from zero
- Budget page: tracking budgets are now read (from `reflect_budgets`, chosen by the `budgetType` preference), with their rule that a balance only carries over when rollover is on. Previously a tracking budget showed no budget data
- `BudgetVsActualPage` no longer calls hooks after an early return
- A starting balance filed under a spending category is no longer discarded. Recording a loan as money received plus a negative starting balance on a loan account made the whole loan count as savings
- Account Breakdown chart was blank with net totals on: an account that received more than it spent has a negative total, which a pie chart cannot draw. Those cases now render as a bar chart around a zero line
- Future projection added only 11 months of savings to next year (January was held flat), understating the projected year-end figure
- Yearly budget variance (per category and overall) summed each month's effective budget, counting carry forward repeatedly; it is now actual minus budgeted
- Category trends showed nothing for transfer categories and counted those transfers under "Uncategorized"
- Spending velocity labelled the first week "Week 0" and averaged partial first and last weeks over 7 days
- Intro page always said "12 months"; it now counts months that have transactions
- Top category percentage was `NaN` or `Infinity` when there were no expenses
- Day-of-week average transaction size divided expense totals by a count that included income when net totals are off
- Busiest day and milestone dates were parsed as UTC and could display a day early in timezones behind UTC

## 2026-12-05

### Changed

- Updated all dependencies to their latest releases, including major upgrades: Vite 7 → 8, Vitest 4 → 5, TypeScript 5 → 7, `@vitejs/plugin-react` 5 → 6, framer-motion 12 → 15, jsdom 27 → 31, knip 5 → 6, lint-staged 16 → 17, `@testing-library/jest-dom` 6 → 8; plus React 19.3, recharts 3.11, sql.js 1.17, Playwright 1.65, oxlint 1.96 and oxfmt 0.81
- Updated Yarn from 4.12.0 to 4.19.0
- Raised the minimum Node.js version to 22.22.2 (required by Vitest 5, jsdom 31 and lint-staged 17); CI and Netlify now build with Node 22
- React Compiler now runs through `@rolldown/plugin-babel` with `reactCompilerPreset()`, since `@vitejs/plugin-react` 6 removed its `babel` option (added `@rolldown/plugin-babel`, `@babel/core` and `rolldown` dev dependencies)
- Vite config: renamed `build.rollupOptions` to `build.rolldownOptions`, raised `chunkSizeWarningLimit` to 1200 and added the `.ts` extension to the local plugin import
- Test setup imports `@testing-library/jest-dom/vitest` so matcher types register with Vitest
- Recharts tooltip formatters no longer annotate `value` as `number`, matching the widened `Formatter` type
- oxlint config: removed rules that no longer exist (`react/jsx-uses-react`, `react/jsx-uses-vars`, `react/no-deprecated`, `react/no-unused-state`, `react/prefer-stateless-function`) and turned off rules that newly flag existing code (`react/no-array-index-key`, `react/purity`, `react/set-state-in-effect`, `react/static-components`, `jsx-a11y/prefer-tag-over-role`)
- Reformatted files with the new oxfmt (import ordering, code blocks in Markdown)
- Simplified `knip.config.ts` by removing entries knip 6 reports as redundant
- Wrapped now covers 2026: `DEFAULT_YEAR` is 2026, and the page title, upload form heading, README and docs follow it
- The upload form heading and `CalendarHeatmap` default year read `DEFAULT_YEAR` instead of a hardcoded year
- Future Projection chart series are named from the data's year (e.g. "2026 Actual" / "2027 Projected") instead of hardcoded "2025 Actual" / "2026 Projected"
- Renamed `FutureProjection.actual2025Data` to `actualData`
- Demo budget (`demo-budget.zip`) dates shifted forward one year so it contains 2026 data; `demo.png` regenerated
- Test fixtures moved from 2025 to 2026

### Fixed

- Calendar heatmap alignment is computed from the weekday of January 1st instead of assuming 2025's two leading blank cells
- Calendar heatmap no longer renders cells with duplicate React keys
- Budget loading with sql.js 1.17: the browser build now requests `sql-wasm-browser.wasm`, so the WASM copy plugin ships that file instead of `sql-wasm.wasm`

## 2026-01-09

### Added

- Net totals calculation: Added `includeIncomeInCategories` parameter to `transformToWrappedData` function (default: `true`) to include income transactions when calculating net totals for categories, payees, accounts, and day of week spending (expenses minus income)
- CategoryIncomeToggle component: New toggle in settings menu (renamed to "Net Totals") to switch between net calculation mode (includes income) and absolute spending mode (expenses only)

### Changed

- Renamed toggle from "Net Category Totals" to "Net Totals" to reflect that it applies to all aggregations (categories, payees, accounts, day of week)
- Net totals calculation logic: When `includeIncomeInCategories` is `true` (new mode), all aggregations (categories, payees, account breakdown, day of week spending, category trends) now calculate net spending by subtracting income transactions from expense transactions. When `false` (old mode), only expense transactions are included (absolute spending only), but income transactions are still counted in transaction counts
- Updated payee calculations: Payees now respect the `includeIncomeInCategories` toggle - income transactions reduce payee totals when the toggle is enabled
- Updated account breakdown calculations: Account breakdown now respects the `includeIncomeInCategories` toggle - income transactions reduce account totals when the toggle is enabled
- Updated day of week spending calculations: Day of week spending now respects the `includeIncomeInCategories` toggle - income transactions reduce day totals when the toggle is enabled
- Updated category trends calculations: Category trends now respect the `includeIncomeInCategories` toggle - income transactions reduce monthly category totals when the toggle is enabled
- Updated `useActualData` hook: Added `includeIncomeInCategories` parameter to `fetchData`, `refreshData`, and `retransformData` functions to support the new net totals calculation mode

### Fixed

- Fixed category totals calculation bug where income transactions (e.g., refunds) in the same category as expenses were not reducing the category total. Now correctly shows net spending (e.g., -$100 expense + $50 income = $50 net spending)
- Fixed payee totals calculation: Income transactions (e.g., refunds) now reduce payee totals when net totals mode is enabled
- Fixed account breakdown totals: Income transactions now reduce account totals when net totals mode is enabled
- Fixed day of week spending totals: Income transactions now reduce day totals when net totals mode is enabled

### Tests

- Added comprehensive unit tests for net totals calculation mode, covering categories, payees, and account breakdown in both new mode (with income) and old mode (expenses only), including scenarios with multiple income and expense transactions

## 2026-01-05

### Added

- Split transaction support: Added `parent_id` field to Transaction interface to track split transaction relationships
- Parent split transaction filtering: Automatically excludes parent split transactions (transactions with no category and child splits pointing to them) while including child split transactions in the wrapped data
- Comprehensive unit tests for split transaction filtering covering parent splits, child splits, regular transactions, and mixed scenarios

## 2026-01-04

### Added

- Created CHANGELOG.md file to track project changes

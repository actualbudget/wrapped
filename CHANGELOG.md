# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and this project adheres to date-based versioning with entries grouped by date.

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

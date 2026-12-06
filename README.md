# Actual Budget Wrapped

A beautiful year-in-review application for your Actual Budget data, styled like Spotify Wrapped. View your income, expenses, top categories, transaction patterns, and more with stunning visualizations and animations.

[![Demo of Actual Budget Wrapped](demo.png)](https://wrapped.actualbudget.org)

> ⚠️ **Note**: This project was vibe coded - it was built for fun and to scratch a personal itch. Don't expect production-grade code quality, extensive error handling, or perfect architecture. It works, but it's not perfect. Use at your own discretion! 😅

## Features

- 📊 **Comprehensive Statistics**: Income vs expenses, top categories, top payees, transaction statistics
- 📅 **Calendar Heatmap**: GitHub-style contribution graph showing transaction frequency
- 📈 **Beautiful Charts**: Interactive charts powered by Recharts
- 🎨 **Spotify Wrapped Style**: Vibrant gradients, bold typography, smooth animations
- 🔒 **Privacy First**: All processing happens in your browser - your data never leaves your device
- ⌨️ **Keyboard Navigation**: Navigate with arrow keys (← →)
- 📱 **Responsive Design**: Works on desktop and mobile devices, with swipe navigation on touch screens
- 💰 **Net Worth**: How every account's balance changed over the year, on-budget and off
- 📆 **Year on Year**: Spending, income and savings rate compared with the previous year
- ✨ **Highlights**: Spending personality, biggest purchase, most expensive day and regular payments
- 🗓️ **Any Year**: Pick any year your budget has transactions in from the settings menu
- 🖼️ **Shareable Summary**: Download or share a summary image of your year, with an option to hide amounts
- 🧪 **Well Tested**: Unit tests with Vitest and E2E tests with Playwright
- ⚙️ **Flexible Filtering**: Toggle to include/exclude off-budget transactions, on-budget transfers, and cross-account transfers
- 💱 **Currency Override**: Change currency display without modifying your budget data
- 🔄 **Smart Transfer Labeling**: Transfers are automatically labeled with destination account names (e.g., "Transfer: Savings Account") in both categories and payees lists, instead of showing as uncategorized or unknown

See [CHANGELOG.md](CHANGELOG.md) for a detailed history of changes.

## Prerequisites

- Node.js 22.22.2+ and Yarn 4.19.0+
- An exported Actual Budget file (zip format)

## Architecture

This application runs entirely in the browser with no backend server required. The app:

- Uses Actual's own API (**@actual-app/api**, browser build) to open the exported zip file. It runs Actual's budget engine in a web worker, so figures such as budgets and merged categories are worked out by Actual itself
- Requires no server, no API calls, and no internet connection after initial load
- All your financial data stays completely private on your device

## Getting Started

### Installation

1. Clone or download this repository
2. Install dependencies:

```bash
yarn install
```

### Exporting Your Budget

Before you can use the app, you need to export your budget from Actual Budget:

1. Open Actual Budget
2. Go to **Settings** and click **Export data**
3. Save the exported `.zip` file to your computer

### Running the Application

Start the development server:

```bash
yarn dev
```

The app will open at `http://localhost:5173` (or the next available port).

### Building for Production

```bash
yarn build
```

The built files will be in the `dist` directory and can be deployed to any static hosting service.

### Preview Production Build

Preview the production build locally:

```bash
yarn preview
```

## Usage

1. **Upload Your Budget**: Click "Choose File" and select your exported Actual Budget `.zip` file
2. **Wait for Processing**: The app will extract and process your budget data for the year (this happens entirely in your browser)
3. **Adjust Settings** (optional): Click the settings menu (☰) in the top-right corner to:
   - Include/exclude off-budget accounts (included by default, so money moved into off-budget savings and investments counts as saved rather than spent)
   - Include/exclude budgeted transfers (transfers between on-budget and off-budget accounts)
   - Include all transfers (lists every transfer among the categories and payees; a transfer between two accounts that are both counted never adds to income or spending)
   - Override currency display
   - Choose which year to view

4. **Navigate Through Pages**: Use the Next/Previous buttons or arrow keys (← →) to navigate through the wrapped pages

## Technology Stack

- **React 19** with TypeScript
- **Vite 8** for build tooling
- **Framer Motion** for animations
- **Recharts** for data visualization
- **@actual-app/api** (browser build) to open and query the exported budget
- **date-fns** for date utilities

## Development

### Testing

Run unit tests:

```bash
yarn test
```

Run tests in watch mode:

```bash
yarn test:watch
```

Run E2E tests:

```bash
yarn test:e2e
```

### Linting

Format and lint code:

```bash
yarn lint
```

Check linting without fixing:

```bash
yarn lint:check
```

### Type Checking

The build script automatically runs TypeScript type checking. To check types manually:

```bash
npx tsc --noEmit
```

## Privacy & Security

This application is designed with privacy as a core principle:

- **No Server Required**: All processing happens locally in your browser
- **No Data Transmission**: Your budget file is never sent to any server
- **No Tracking**: No analytics, no cookies, no tracking scripts
- **Open Source**: You can audit the code yourself

Your exported budget file never leaves your device. While it is open, Actual's engine keeps a working copy in this site's private browser storage (the origin private file system, or IndexedDB). That copy is removed when you load another file or close the tab; if the browser closes before that finishes, it is removed the next time you open the app. Clearing the site's data in your browser removes it too.

## Troubleshooting

### File Upload Issues

- Ensure you're uploading a `.zip` file exported from Actual Budget
- The file must be an unmodified Actual export (it contains `db.sqlite` and `metadata.json`)
- A budget exported from a newer version of Actual than this app supports cannot be opened until the app's `@actual-app/api` dependency is updated
- Check browser console for detailed error messages

### Missing Data

- Ensure you have transactions in the year you expect. The app opens on the current year from November and on the previous year before that, falling back to the latest year with transactions; other years are in the settings menu
- Verify your exported budget file is complete and not corrupted
- Try re-exporting your budget from Actual Budget

### Chart Not Displaying

- Check browser console for errors
- Ensure you have data for the selected year
- Try uploading your budget file again

### Performance Issues

- Large budget files may take longer to process
- The app processes data in your browser, so performance depends on your device
- For very large budgets, consider closing other browser tabs to free up memory

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Credits

Built for Actual Budget users who want to see their financial year in review. Inspired by Spotify Wrapped.

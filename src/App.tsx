import { useEffect, useState } from 'react';

import { CategoryIncomeToggle } from './components/CategoryIncomeToggle';
import { ConnectionForm } from './components/ConnectionForm';
import { CurrencySelector } from './components/CurrencySelector';
import { Fireworks } from './components/Fireworks';
import { Navigation } from './components/Navigation';
import { OffBudgetToggle } from './components/OffBudgetToggle';
import { AllTransfersToggle } from './components/OffBudgetTransfersToggle';
import { OnBudgetTransfersToggle } from './components/OnBudgetTransfersToggle';
import { BudgetVsActualPage } from './components/pages/BudgetVsActualPage';
import { CalendarHeatmapPage } from './components/pages/CalendarHeatmapPage';
import { FutureProjectionPage } from './components/pages/FutureProjectionPage';
import { HighlightsPage } from './components/pages/HighlightsPage';
import { IntroPage } from './components/pages/IntroPage';
import { MonthlyBreakdownPage } from './components/pages/MonthlyBreakdownPage';
import { NetWorthPage } from './components/pages/NetWorthPage';
import { OutroPage } from './components/pages/OutroPage';
import { PersonalityPage } from './components/pages/PersonalityPage';
import { SavingsRatePage } from './components/pages/SavingsRatePage';
import { TopCategoriesPage } from './components/pages/TopCategoriesPage';
import { TopPayeesPage } from './components/pages/TopPayeesPage';
import { YearComparisonPage } from './components/pages/YearComparisonPage';
import { SettingsMenu } from './components/SettingsMenu';
import { YearSelector } from './components/YearSelector';
import { useActualData } from './hooks/useActualData';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useSwipeNavigation } from './hooks/useSwipeNavigation';
import type { WrappedData } from './types';

import styles from './App.module.css';

interface PageDefinition {
  component: React.ComponentType<{ data: WrappedData }>;
  id: string;
  /** Shown beside the progress bar; pages in a row with the same chapter belong together */
  chapter?: string;
  /** Pages that need data a budget may not have are skipped when it is missing */
  isAvailable?: (data: WrappedData) => boolean;
}

// Pages are grouped into chapters so the year reads as a story: the overall result, where
// the money went, when it went, how it compared with the plan, then the fun part
const PAGES: PageDefinition[] = [
  { component: IntroPage, id: 'intro' },
  {
    component: NetWorthPage,
    id: 'net-worth',
    chapter: 'The big picture',
    isAvailable: data => Boolean(data.netWorth),
  },
  { component: SavingsRatePage, id: 'savings-rate', chapter: 'The big picture' },
  {
    component: YearComparisonPage,
    id: 'year-comparison',
    chapter: 'The big picture',
    isAvailable: data => Boolean(data.yearComparison),
  },
  { component: TopCategoriesPage, id: 'top-categories', chapter: 'Where it went' },
  { component: TopPayeesPage, id: 'top-payees', chapter: 'Where it went' },
  { component: MonthlyBreakdownPage, id: 'monthly-breakdown', chapter: 'When it went' },
  { component: CalendarHeatmapPage, id: 'calendar-heatmap', chapter: 'When it went' },
  { component: BudgetVsActualPage, id: 'budget-vs-actual', chapter: 'The plan' },
  { component: FutureProjectionPage, id: 'future-projection', chapter: 'The plan' },
  {
    component: HighlightsPage,
    id: 'highlights',
    chapter: 'The fun bit',
    isAvailable: data => Boolean(data.highlights),
  },
  {
    component: PersonalityPage,
    id: 'personality',
    chapter: 'The fun bit',
    isAvailable: data => Boolean(data.highlights),
  },
  { component: OutroPage, id: 'outro' },
];

function App() {
  const [currentPage, setCurrentPage] = useState(0);
  const [includeOffBudget, setIncludeOffBudget] = useLocalStorage('includeOffBudget', true);
  const [includeOnBudgetTransfers, setIncludeOnBudgetTransfers] = useLocalStorage(
    'includeOnBudgetTransfers',
    true, // Default to true (on by default)
  );
  const [includeAllTransfers, setIncludeAllTransfers] = useLocalStorage(
    'includeAllTransfers',
    false,
  );
  const [overrideCurrency, setOverrideCurrency] = useLocalStorage<string | null>(
    'overrideCurrency',
    null,
  );
  const [includeIncomeInCategories, setIncludeIncomeInCategories] = useLocalStorage(
    'includeIncomeInCategories',
    true, // Default to true (new net calculation mode)
  );
  const {
    data,
    loading,
    error,
    progress,
    year,
    availableYears,
    fetchData,
    retransformData,
    changeYear,
    retry,
  } = useActualData();

  // The browser tab names the year being shown, so nothing needs editing each new year
  const shownYear = data ? (year ?? data.year) : null;
  useEffect(() => {
    document.title = shownYear ? `Actual Budget ${shownYear} Wrapped` : 'Actual Budget Wrapped';
  }, [shownYear]);

  const pages = data ? PAGES.filter(page => !page.isAvailable || page.isAvailable(data)) : PAGES;
  // The page list can shrink when the year or settings change
  const pageIndex = Math.min(currentPage, pages.length - 1);

  const handleConnect = async (file: File) => {
    await fetchData(
      file,
      includeOffBudget,
      includeOnBudgetTransfers,
      includeAllTransfers,
      overrideCurrency || undefined,
      includeIncomeInCategories,
    );
  };

  const handleOffBudgetToggle = (value: boolean) => {
    setIncludeOffBudget(value);
    retransformData(
      value,
      includeOnBudgetTransfers,
      includeAllTransfers,
      overrideCurrency || undefined,
      includeIncomeInCategories,
    );
  };

  const handleOnBudgetTransfersToggle = (value: boolean) => {
    setIncludeOnBudgetTransfers(value);
    retransformData(
      includeOffBudget,
      value,
      includeAllTransfers,
      overrideCurrency || undefined,
      includeIncomeInCategories,
    );
  };

  const handleAllTransfersToggle = (value: boolean) => {
    setIncludeAllTransfers(value);
    // When "Include All Transfers" is enabled, automatically enable "Include Budgeted Transfers"
    const effectiveIncludeOnBudgetTransfers = value ? true : includeOnBudgetTransfers;
    if (value && !includeOnBudgetTransfers) {
      setIncludeOnBudgetTransfers(true);
    }
    retransformData(
      includeOffBudget,
      effectiveIncludeOnBudgetTransfers, // If includeAllTransfers is true, also enable on-budget transfers
      value,
      overrideCurrency || undefined,
      includeIncomeInCategories,
    );
  };

  const handleCurrencyChange = (currencySymbol: string) => {
    // If the selected currency matches the default from database, clear the override
    const defaultCurrency = data?.currencySymbol || '$';
    if (currencySymbol === defaultCurrency) {
      setOverrideCurrency(null);
      retransformData(
        includeOffBudget,
        includeOnBudgetTransfers,
        includeAllTransfers,
        undefined,
        includeIncomeInCategories,
      );
    } else {
      setOverrideCurrency(currencySymbol);
      retransformData(
        includeOffBudget,
        includeOnBudgetTransfers,
        includeAllTransfers,
        currencySymbol,
        includeIncomeInCategories,
      );
    }
  };

  const handleCategoryIncomeToggle = (value: boolean) => {
    setIncludeIncomeInCategories(value);
    retransformData(
      includeOffBudget,
      includeOnBudgetTransfers,
      includeAllTransfers,
      overrideCurrency || undefined,
      value,
    );
  };

  const handleNext = () => {
    if (pageIndex < pages.length - 1) {
      setCurrentPage(pageIndex + 1);
    }
  };

  const handlePrevious = () => {
    if (pageIndex > 0) {
      setCurrentPage(pageIndex - 1);
    }
  };

  const handleYearChange = (newYear: number) => {
    setCurrentPage(0);
    void changeYear(newYear);
  };

  // Swipe between pages on touch screens (only once the pages are showing)
  useSwipeNavigation(
    () => data && handleNext(),
    () => data && handlePrevious(),
  );

  // Show connection form if no data loaded
  if (!data && !loading) {
    return (
      <ConnectionForm
        onConnect={handleConnect}
        loading={loading}
        error={error}
        progress={progress}
        onRetry={retry}
      />
    );
  }

  // Show loading state
  if (loading) {
    return (
      <div className={styles.loadingContainer}>
        <div className={styles.loader}>
          <div className={styles.spinner}></div>
          <p>Loading your budget data...</p>
        </div>
      </div>
    );
  }

  // Show error state
  if (error && !data) {
    return <ConnectionForm onConnect={handleConnect} loading={false} error={error} />;
  }

  // Show wrapped pages
  if (data) {
    const CurrentPageComponent = pages[pageIndex].component;
    const isIntroPage = pageIndex === 0;

    const effectiveCurrency = overrideCurrency || data.currencySymbol || '$';

    return (
      <div className={styles.app}>
        <Fireworks />
        <SettingsMenu>
          {availableYears.length > 1 && (
            <YearSelector
              year={year ?? data.year}
              availableYears={availableYears}
              onYearChange={handleYearChange}
            />
          )}
          <CategoryIncomeToggle
            includeIncomeInCategories={includeIncomeInCategories}
            onToggle={handleCategoryIncomeToggle}
          />
          <OffBudgetToggle includeOffBudget={includeOffBudget} onToggle={handleOffBudgetToggle} />
          <OnBudgetTransfersToggle
            includeOnBudgetTransfers={includeAllTransfers || includeOnBudgetTransfers}
            onToggle={handleOnBudgetTransfersToggle}
            // No effect with all transfers on, or with off-budget accounts included (those
            // transfers are then between two counted accounts)
            disabled={includeAllTransfers || includeOffBudget}
          />
          <AllTransfersToggle
            includeAllTransfers={includeAllTransfers}
            onToggle={handleAllTransfersToggle}
          />
          <CurrencySelector
            selectedCurrency={effectiveCurrency}
            defaultCurrency={data.currencySymbol || '$'}
            onCurrencyChange={handleCurrencyChange}
          />
        </SettingsMenu>
        {isIntroPage ? (
          <IntroPage
            data={
              effectiveCurrency !== data.currencySymbol
                ? { ...data, currencySymbol: effectiveCurrency }
                : data
            }
            onNext={handleNext}
          />
        ) : (
          <CurrentPageComponent
            data={
              effectiveCurrency !== data.currencySymbol
                ? { ...data, currencySymbol: effectiveCurrency }
                : data
            }
          />
        )}
        <Navigation
          currentPage={pageIndex}
          totalPages={pages.length}
          chapter={pages[pageIndex].chapter}
          onNext={handleNext}
          onPrevious={handlePrevious}
        />
      </div>
    );
  }

  return null;
}

export default App;

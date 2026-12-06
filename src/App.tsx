import { useState } from 'react';

import { CategoryIncomeToggle } from './components/CategoryIncomeToggle';
import { ConnectionForm } from './components/ConnectionForm';
import { CurrencySelector } from './components/CurrencySelector';
import { Navigation } from './components/Navigation';
import { OffBudgetToggle } from './components/OffBudgetToggle';
import { AllTransfersToggle } from './components/OffBudgetTransfersToggle';
import { OnBudgetTransfersToggle } from './components/OnBudgetTransfersToggle';
import { AccountBreakdownPage } from './components/pages/AccountBreakdownPage';
import { BudgetVsActualPage } from './components/pages/BudgetVsActualPage';
import { CalendarHeatmapPage } from './components/pages/CalendarHeatmapPage';
import { CategoryTrendsPage } from './components/pages/CategoryTrendsPage';
import { FutureProjectionPage } from './components/pages/FutureProjectionPage';
import { IntroPage } from './components/pages/IntroPage';
import { MonthlyBreakdownPage } from './components/pages/MonthlyBreakdownPage';
import { OutroPage } from './components/pages/OutroPage';
import { SavingsRatePage } from './components/pages/SavingsRatePage';
import { SpendingVelocityPage } from './components/pages/SpendingVelocityPage';
import { TopCategoriesPage } from './components/pages/TopCategoriesPage';
import { TopPayeesPage } from './components/pages/TopPayeesPage';
import { SettingsMenu } from './components/SettingsMenu';
import { useActualData } from './hooks/useActualData';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useSwipeNavigation } from './hooks/useSwipeNavigation';

import styles from './App.module.css';

const PAGES = [
  { component: IntroPage, id: 'intro' },
  { component: SavingsRatePage, id: 'savings-rate' },
  { component: AccountBreakdownPage, id: 'account-breakdown' },
  { component: MonthlyBreakdownPage, id: 'monthly-breakdown' },
  { component: TopCategoriesPage, id: 'top-categories' },
  { component: CategoryTrendsPage, id: 'category-trends' },
  { component: TopPayeesPage, id: 'top-payees' },
  { component: BudgetVsActualPage, id: 'budget-vs-actual' },
  { component: CalendarHeatmapPage, id: 'calendar-heatmap' },
  { component: SpendingVelocityPage, id: 'spending-velocity' },
  { component: FutureProjectionPage, id: 'future-projection' },
  { component: OutroPage, id: 'outro' },
];

function App() {
  const [currentPage, setCurrentPage] = useState(0);
  const [includeOffBudget, setIncludeOffBudget] = useLocalStorage('includeOffBudget', false);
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
  const { data, loading, error, progress, fetchData, retransformData, retry } = useActualData();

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
    if (currentPage < PAGES.length - 1) {
      setCurrentPage(currentPage + 1);
    }
  };

  const handlePrevious = () => {
    if (currentPage > 0) {
      setCurrentPage(currentPage - 1);
    }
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
    const CurrentPageComponent = PAGES[currentPage].component;
    const isIntroPage = currentPage === 0;

    const effectiveCurrency = overrideCurrency || data.currencySymbol || '$';

    return (
      <div className={styles.app}>
        <SettingsMenu>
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
          currentPage={currentPage}
          totalPages={PAGES.length}
          onNext={handleNext}
          onPrevious={handlePrevious}
        />
      </div>
    );
  }

  return null;
}

export default App;

import { format } from 'date-fns';
import { useState, useEffect, useCallback, useRef } from 'react';

import {
  initialize,
  getAllTransactionsForYear,
  getCategories,
  getPayees,
  getAccounts,
  getAccountBalances,
  getAvailableYears,
  getBudgetedAmounts,
  getBudgetCarryIn,
  getBudgetType,
  getCategoryGroupSortOrders,
  getCategoryGroupTombstones,
  getCurrencySymbol,
  shutdown,
  clearBudget,
} from '../services/fileApi';
import type { AccountBalance, BudgetAmount, BudgetType, WrappedData } from '../types';
import { getErrorMessage, isFileApiError } from '../types/errors';
import { getDefaultYear, pickYear } from '../utils/constants';
import { transformToWrappedData } from '../utils/dataTransform';
import { calculateNetWorth } from '../utils/netWorth';
import { calculateYearComparison } from '../utils/yearComparison';

/** Everything read from the budget file for one year */
interface LoadedYear {
  year: number;
  transactions: Awaited<ReturnType<typeof getAllTransactionsForYear>>;
  previousTransactions: Awaited<ReturnType<typeof getAllTransactionsForYear>>;
  categories: Awaited<ReturnType<typeof getCategories>>;
  payees: Awaited<ReturnType<typeof getPayees>>;
  accounts: Awaited<ReturnType<typeof getAccounts>>;
  accountBalances: AccountBalance[];
  budgetData?: BudgetAmount[];
  budgetCarryIn: Map<string, number>;
  budgetType: BudgetType;
  groupSortOrders: Map<string, number>;
  groupTombstones: Map<string, boolean>;
  currencySymbol: string;
}

interface TransformSettings {
  includeOffBudget: boolean;
  includeOnBudgetTransfers: boolean;
  includeAllTransfers: boolean;
  overrideCurrencySymbol?: string;
  includeIncomeInCategories: boolean;
}

/** Run an optional query, falling back when the file (or a test double) cannot answer it */
async function optional<T>(load: () => Promise<T>, fallback: T, what: string): Promise<T> {
  try {
    return await load();
  } catch (error) {
    console.warn(`Failed to fetch ${what}:`, error);
    return fallback;
  }
}

async function loadYear(year: number, onProgress: (progress: number) => void = () => {}) {
  onProgress(50);
  const transactions = await getAllTransactionsForYear(year);
  onProgress(60);
  const categories = await getCategories();
  const payees = await getPayees();
  const accounts = await getAccounts();
  onProgress(70);

  const currencySymbol = await optional(() => getCurrencySymbol(), '$', 'currency symbol');
  const budgetData = await optional(() => getBudgetedAmounts(year), [], 'budget data');
  const groupSortOrders = await optional(
    () => getCategoryGroupSortOrders(),
    new Map<string, number>(),
    'group sort orders',
  );
  const groupTombstones = await optional(
    () => getCategoryGroupTombstones(),
    new Map<string, boolean>(),
    'group tombstones',
  );
  const budgetCarryIn = await optional(
    () => getBudgetCarryIn(year),
    new Map<string, number>(),
    'budget balances carried in',
  );
  const budgetType = await optional(() => getBudgetType(), 'envelope' as BudgetType, 'budget type');
  onProgress(78);
  const previousTransactions = await optional(
    () => getAllTransactionsForYear(year - 1),
    [],
    'last year',
  );
  const accountBalances = await optional(() => getAccountBalances(year), [], 'account balances');

  const loaded: LoadedYear = {
    year,
    transactions,
    previousTransactions: previousTransactions || [],
    categories,
    payees,
    accounts,
    accountBalances: accountBalances || [],
    budgetData: budgetData && budgetData.length > 0 ? budgetData : undefined,
    budgetCarryIn: budgetCarryIn || new Map(),
    budgetType: budgetType || 'envelope',
    groupSortOrders: groupSortOrders || new Map(),
    groupTombstones: groupTombstones || new Map(),
    currencySymbol: currencySymbol || '$',
  };
  return loaded;
}

function buildWrappedData(loaded: LoadedYear, settings: TransformSettings): WrappedData {
  const currencySymbol = settings.overrideCurrencySymbol || loaded.currencySymbol;
  const transform = (
    transactions: LoadedYear['transactions'],
    year: number,
    budgetData?: BudgetAmount[],
  ) =>
    transformToWrappedData(
      transactions,
      loaded.categories,
      loaded.payees,
      loaded.accounts,
      year,
      settings.includeOffBudget,
      settings.includeOnBudgetTransfers,
      settings.includeAllTransfers,
      currencySymbol,
      budgetData,
      loaded.groupSortOrders,
      loaded.groupTombstones,
      settings.includeIncomeInCategories,
      { budgetCarryIn: loaded.budgetCarryIn, budgetType: loaded.budgetType },
    );

  const wrappedData = transform(loaded.transactions, loaded.year, loaded.budgetData);
  if (!wrappedData) {
    return wrappedData;
  }

  const netWorth = calculateNetWorth(loaded.accountBalances);

  // Compare with last year when it has data. While this year is unfinished, last year is
  // cut off at the same date so the two cover the same stretch.
  let yearComparison: WrappedData['yearComparison'];
  let previousPersonality: WrappedData['previousPersonality'];
  if (loaded.previousTransactions.length > 0) {
    const today = new Date();
    const samePeriod = today.getFullYear() === loaded.year;
    const cutoff = `${loaded.year - 1}-${format(today, 'MM-dd')}`;
    const previousTransactions = samePeriod
      ? loaded.previousTransactions.filter(t => t.date <= cutoff)
      : loaded.previousTransactions;
    const previous = transform(previousTransactions, loaded.year - 1);
    // Without any spending last year there is nothing meaningful to compare against
    if (previous && previous.totalExpenses > 0) {
      yearComparison = calculateYearComparison(wrappedData, previous, samePeriod);
      // The personality describes a whole year, so it is taken from all of last year even
      // when the comparison above only covers part of it
      const previousYear = samePeriod
        ? transform(loaded.previousTransactions, loaded.year - 1)
        : previous;
      const personality = previousYear?.highlights?.personality;
      if (personality) {
        previousPersonality = {
          year: loaded.year - 1,
          title: personality.title,
          emoji: personality.emoji,
        };
      }
    }
  }

  return { ...wrappedData, netWorth, yearComparison, previousPersonality };
}

export function useActualData() {
  const [data, setData] = useState<WrappedData | null>(null);
  const [loaded, setLoaded] = useState<LoadedYear | null>(null);
  const [availableYears, setAvailableYears] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number>(0);
  // The settings last used, so a change of year keeps them
  const settingsRef = useRef<TransformSettings>({
    includeOffBudget: false,
    includeOnBudgetTransfers: true,
    includeAllTransfers: false,
    includeIncomeInCategories: true,
  });

  const fetchData = useCallback(
    async (
      uploadedFile: File,
      includeOffBudget: boolean = false,
      includeOnBudgetTransfers: boolean = true, // Default to true (on by default)
      includeAllTransfers: boolean = false,
      overrideCurrencySymbol?: string,
      includeIncomeInCategories: boolean = true, // Default to true (new net calculation mode)
    ) => {
      setLoading(true);
      setError(null);
      setFile(uploadedFile);
      setProgress(0);
      const settings: TransformSettings = {
        includeOffBudget,
        includeOnBudgetTransfers,
        includeAllTransfers,
        overrideCurrencySymbol,
        includeIncomeInCategories,
      };
      settingsRef.current = settings;

      try {
        // Clear old database before initializing new file to ensure fresh data
        setProgress(10);
        await clearBudget();

        // Initialize file API (loads and parses the zip file)
        setProgress(30);
        await initialize(uploadedFile);

        // Show the most relevant year the budget actually has transactions in
        const years = (await optional(() => getAvailableYears(), [], 'available years')) || [];
        setAvailableYears(years);
        const year = pickYear(years, getDefaultYear());

        const loadedYear = await loadYear(year, setProgress);
        setLoaded(loadedYear);

        setProgress(85);
        setData(buildWrappedData(loadedYear, settings));

        setProgress(100);
        setLoading(false);
      } catch (err) {
        let errorMessage: string;
        if (isFileApiError(err)) {
          errorMessage = err.message;
        } else {
          errorMessage = getErrorMessage(err);
        }
        setError(errorMessage);
        setLoading(false);
        setProgress(0);
      }
    },
    [],
  );

  const refreshData = useCallback(
    async (
      includeOffBudget: boolean = false,
      includeOnBudgetTransfers: boolean = true, // Default to true (on by default)
      includeAllTransfers: boolean = false,
      overrideCurrencySymbol?: string,
      includeIncomeInCategories: boolean = true, // Default to true (new net calculation mode)
    ) => {
      if (!file) {
        throw new Error('No file available');
      }
      await fetchData(
        file,
        includeOffBudget,
        includeOnBudgetTransfers,
        includeAllTransfers,
        overrideCurrencySymbol,
        includeIncomeInCategories,
      );
    },
    [file, fetchData],
  );

  const retransformData = useCallback(
    (
      includeOffBudget: boolean,
      includeOnBudgetTransfers: boolean,
      includeAllTransfers: boolean,
      overrideCurrencySymbol?: string,
      includeIncomeInCategories: boolean = true, // Default to true (new net calculation mode)
    ) => {
      const settings: TransformSettings = {
        includeOffBudget,
        includeOnBudgetTransfers,
        includeAllTransfers,
        overrideCurrencySymbol,
        includeIncomeInCategories,
      };
      settingsRef.current = settings;
      if (loaded) {
        setData(buildWrappedData(loaded, settings));
      }
    },
    [loaded],
  );

  // Switch to another year of the budget that is already open
  const changeYear = useCallback(
    async (year: number) => {
      if (!loaded || year === loaded.year) {
        return;
      }
      try {
        const loadedYear = await loadYear(year);
        setLoaded(loadedYear);
        setData(buildWrappedData(loadedYear, settingsRef.current));
      } catch (err) {
        setError(isFileApiError(err) ? err.message : getErrorMessage(err));
      }
    },
    [loaded],
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      shutdown().catch(console.error);
    };
  }, []);

  const retry = useCallback(() => {
    if (file) {
      return fetchData(file);
    }
  }, [file, fetchData]);

  return {
    data,
    loading,
    error,
    progress,
    year: loaded?.year ?? null,
    availableYears,
    fetchData,
    refreshData,
    retransformData,
    changeYear,
    retry,
  };
}

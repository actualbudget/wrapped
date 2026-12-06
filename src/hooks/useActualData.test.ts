import { renderHook, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { createMockWrappedData } from '../test-utils/mockData';
import { useActualData } from './useActualData';

// Mock the fileApi module
const mockInitialize = vi.fn();
const mockGetAllTransactionsForYear = vi.fn();
const mockGetCategories = vi.fn();
const mockGetPayees = vi.fn();
const mockGetAccounts = vi.fn();
const mockShutdown = vi.fn(() => Promise.resolve());
const mockClearBudget = vi.fn();
const mockGetAvailableYears = vi.fn();
const mockGetAccountBalances = vi.fn();

vi.mock('../services/fileApi', () => ({
  initialize: (file: File) => mockInitialize(file),
  getAllTransactionsForYear: (year: number) => mockGetAllTransactionsForYear(year),
  getCategories: () => mockGetCategories(),
  getPayees: () => mockGetPayees(),
  getAccounts: () => mockGetAccounts(),
  shutdown: () => mockShutdown(),
  clearBudget: () => mockClearBudget(),
  getAvailableYears: () => mockGetAvailableYears(),
  getAccountBalances: (year: number) => mockGetAccountBalances(year),
}));

// Mock transformToWrappedData
const mockTransformToWrappedData = vi.fn();
vi.mock('../utils/dataTransform', () => ({
  transformToWrappedData: (
    transactions: unknown[],
    categories: unknown[],
    payees: unknown[],
    accounts: unknown[],
    year?: number,
  ) => mockTransformToWrappedData(transactions, categories, payees, accounts, year),
}));

describe('useActualData', () => {
  const createMockFile = (): File => {
    return new File(['test content'], 'test.zip', { type: 'application/zip' });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    // The year shown by default follows the calendar, so pin it
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 15));
    mockInitialize.mockResolvedValue(undefined);
    mockGetAllTransactionsForYear.mockResolvedValue([]);
    mockGetCategories.mockResolvedValue([]);
    mockGetPayees.mockResolvedValue([]);
    mockGetAccounts.mockResolvedValue([]);
    // mockShutdown already returns a promise from the mock definition
    mockClearBudget.mockResolvedValue(undefined);
    mockGetAvailableYears.mockResolvedValue([]);
    mockGetAccountBalances.mockResolvedValue([]);
    mockTransformToWrappedData.mockReturnValue(createMockWrappedData());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('Initial State', () => {
    it('starts with null data', () => {
      const { result } = renderHook(() => useActualData());

      expect(result.current.data).toBeNull();
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBeNull();
      expect(result.current.progress).toBe(0);
    });
  });

  describe('fetchData', () => {
    it('sets loading to true when fetching', async () => {
      const { result } = renderHook(() => useActualData());
      const file = createMockFile();

      // Make the async operations take some time to ensure loading state is visible
      let resolveClearBudget: () => void;
      const clearBudgetPromise = new Promise<void>(resolve => {
        resolveClearBudget = resolve;
      });
      mockClearBudget.mockReturnValue(clearBudgetPromise);

      // Start fetch (don't await)
      let fetchPromise: Promise<void>;
      await act(async () => {
        fetchPromise = result.current.fetchData(file);
      });

      // Loading should be true after state update
      await waitFor(() => {
        expect(result.current.loading).toBe(true);
      });

      // Resolve the promise to allow completion
      resolveClearBudget!();

      // Wait for completion
      await act(async () => {
        await fetchPromise!;
      });
      expect(result.current.loading).toBe(false);
      expect(result.current.progress).toBe(100);
    });

    it('fetches and transforms data successfully', async () => {
      const { result } = renderHook(() => useActualData());
      const file = createMockFile();
      const mockData = createMockWrappedData();
      mockTransformToWrappedData.mockReturnValue(mockData);

      await result.current.fetchData(file);

      await waitFor(() => {
        expect(result.current.data).toEqual(mockData);
        expect(result.current.loading).toBe(false);
        expect(result.current.error).toBeNull();
        expect(result.current.progress).toBe(100);
      });
    });

    it('calls clearBudget and initialize', async () => {
      const { result } = renderHook(() => useActualData());
      const file = createMockFile();

      await result.current.fetchData(file);

      expect(mockClearBudget).toHaveBeenCalled();
      expect(mockInitialize).toHaveBeenCalled();
    });

    it('calls initialize with file', async () => {
      const { result } = renderHook(() => useActualData());
      const file = createMockFile();

      await result.current.fetchData(file);

      expect(mockInitialize).toHaveBeenCalled();
    });

    it('fetches all required data', async () => {
      const { result } = renderHook(() => useActualData());
      const file = createMockFile();

      await result.current.fetchData(file);

      expect(mockGetAllTransactionsForYear).toHaveBeenCalledWith(2026);
      expect(mockGetCategories).toHaveBeenCalled();
      expect(mockGetPayees).toHaveBeenCalled();
      expect(mockGetAccounts).toHaveBeenCalled();
    });

    it('transforms data with fetched values', async () => {
      const { result } = renderHook(() => useActualData());
      const file = createMockFile();
      const mockTransactions = [{ id: 't1', account: 'acc1', date: '2026-01-01', amount: -10000 }];
      const mockCategories = [{ id: 'cat1', name: 'Test' }];
      const mockPayees = [{ id: 'payee1', name: 'Payee' }];
      const mockAccounts = [{ id: 'acc1', name: 'Account', type: 'checking' }];

      mockGetAllTransactionsForYear.mockResolvedValue(mockTransactions);
      mockGetCategories.mockResolvedValue(mockCategories);
      mockGetPayees.mockResolvedValue(mockPayees);
      mockGetAccounts.mockResolvedValue(mockAccounts);

      await result.current.fetchData(file);

      expect(mockTransformToWrappedData).toHaveBeenCalledWith(
        mockTransactions,
        mockCategories,
        mockPayees,
        mockAccounts,
        2026, // DEFAULT_YEAR
      );
    });

    it('handles errors during fetch', async () => {
      const { result } = renderHook(() => useActualData());
      const file = createMockFile();
      const errorMessage = 'Failed to load file';
      mockInitialize.mockRejectedValue(new Error(errorMessage));

      await result.current.fetchData(file);

      await waitFor(() => {
        expect(result.current.error).toBe(errorMessage);
        expect(result.current.loading).toBe(false);
        expect(result.current.data).toBeNull();
        expect(result.current.progress).toBe(0);
      });
    });

    it('handles errors during data fetching', async () => {
      const { result } = renderHook(() => useActualData());
      const file = createMockFile();
      const errorMessage = 'Failed to get transactions';
      mockGetAllTransactionsForYear.mockRejectedValue(new Error(errorMessage));

      await result.current.fetchData(file);

      await waitFor(() => {
        expect(result.current.error).toBe(errorMessage);
        expect(result.current.loading).toBe(false);
        expect(result.current.progress).toBe(0);
      });
    });

    it('handles non-Error exceptions', async () => {
      const { result } = renderHook(() => useActualData());
      const file = createMockFile();
      mockInitialize.mockRejectedValue('String error');

      await result.current.fetchData(file);

      await waitFor(() => {
        // getErrorMessage returns the string as-is for string errors
        expect(result.current.error).toBe('String error');
        expect(result.current.loading).toBe(false);
        expect(result.current.progress).toBe(0);
      });
    });

    it('stores file reference', async () => {
      const { result } = renderHook(() => useActualData());
      const file = createMockFile();

      await result.current.fetchData(file);

      // Wait for state to update
      await waitFor(() => {
        expect(result.current.data).not.toBeNull();
      });

      // File is stored internally, we can verify by calling refreshData
      await expect(result.current.refreshData()).resolves.not.toThrow();
    });
  });

  describe('refreshData', () => {
    it('refreshes data using stored file', async () => {
      const { result } = renderHook(() => useActualData());
      const file = createMockFile();

      await result.current.fetchData(file);

      // Wait for state to update
      await waitFor(() => {
        expect(result.current.data).not.toBeNull();
      });

      vi.clearAllMocks();

      await result.current.refreshData();

      expect(mockInitialize).toHaveBeenCalled();
      expect(mockGetAllTransactionsForYear).toHaveBeenCalled();
    });

    it('throws error if no file available', async () => {
      const { result } = renderHook(() => useActualData());

      await expect(result.current.refreshData()).rejects.toThrow('No file available');
    });
  });

  describe('retry', () => {
    it('retries loading when file is available', async () => {
      const { result } = renderHook(() => useActualData());
      const file = createMockFile();

      await result.current.fetchData(file);

      // Wait for state to update
      await waitFor(() => {
        expect(result.current.data).not.toBeNull();
      });

      // Set an error state
      mockInitialize.mockRejectedValueOnce(new Error('Test error'));
      vi.clearAllMocks();
      mockInitialize.mockResolvedValue(undefined);

      await result.current.retry?.();

      expect(mockInitialize).toHaveBeenCalled();
    });

    it('does nothing when no file is available', () => {
      const { result } = renderHook(() => useActualData());

      expect(result.current.retry).toBeDefined();
      // Should not throw when no file
      expect(() => result.current.retry?.()).not.toThrow();
    });

    it('updates data after refresh', async () => {
      const { result } = renderHook(() => useActualData());
      const file = createMockFile();
      const initialData = createMockWrappedData({ year: 2026 });
      const refreshedData = createMockWrappedData({ year: 2026, totalIncome: 99999 });

      mockTransformToWrappedData.mockReturnValueOnce(initialData);
      await result.current.fetchData(file);

      // Wait for initial data to be set
      await waitFor(() => {
        expect(result.current.data).not.toBeNull();
      });

      mockTransformToWrappedData.mockReturnValueOnce(refreshedData);
      await result.current.refreshData();

      await waitFor(() => {
        expect(result.current.data?.totalIncome).toBe(99999);
      });
    });
  });

  describe('Cleanup', () => {
    it('calls shutdown on unmount', () => {
      const { unmount } = renderHook(() => useActualData());

      unmount();

      expect(mockShutdown).toHaveBeenCalled();
    });

    it('handles shutdown errors gracefully', async () => {
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockShutdown.mockRejectedValue(new Error('Shutdown error'));

      const { unmount } = renderHook(() => useActualData());

      unmount();

      // Wait for async cleanup
      await new Promise(resolve => setTimeout(resolve, 100));

      // Should not throw, error is caught and logged
      expect(consoleErrorSpy).toHaveBeenCalled();
      consoleErrorSpy.mockRestore();
    });
  });

  describe('Multiple Calls', () => {
    it('handles multiple fetchData calls', async () => {
      const { result } = renderHook(() => useActualData());
      const file1 = createMockFile();
      const file2 = createMockFile();

      await result.current.fetchData(file1);
      await result.current.fetchData(file2);

      expect(mockInitialize).toHaveBeenCalledTimes(2);
    });

    it('handles rapid successive calls', async () => {
      const { result } = renderHook(() => useActualData());
      const file = createMockFile();

      const promises = [
        result.current.fetchData(file),
        result.current.fetchData(file),
        result.current.fetchData(file),
      ];

      await Promise.all(promises);

      expect(mockInitialize).toHaveBeenCalled();
    });
  });

  describe('Years, net worth and comparison', () => {
    it('shows the latest year with data when the default year has none', async () => {
      mockGetAvailableYears.mockResolvedValue([2024, 2023]);
      const { result } = renderHook(() => useActualData());

      await act(async () => {
        await result.current.fetchData(createMockFile());
      });

      expect(mockGetAllTransactionsForYear).toHaveBeenCalledWith(2024);
      expect(result.current.year).toBe(2024);
      expect(result.current.availableYears).toEqual([2024, 2023]);
    });

    it('reloads another year on request', async () => {
      mockGetAvailableYears.mockResolvedValue([2026, 2025]);
      const { result } = renderHook(() => useActualData());
      await act(async () => {
        await result.current.fetchData(createMockFile());
      });
      expect(result.current.year).toBe(2026);

      await act(async () => {
        await result.current.changeYear(2025);
      });

      expect(result.current.year).toBe(2025);
      expect(mockGetAccountBalances).toHaveBeenLastCalledWith(2025);
      expect(mockTransformToWrappedData).toHaveBeenLastCalledWith([], [], [], [], 2025);
    });

    it('attaches net worth and a comparison with last year', async () => {
      const lastYear = [{ id: 'old', account: 'a', date: '2025-03-01', amount: -1000 }];
      mockGetAllTransactionsForYear.mockImplementation((year: number) =>
        Promise.resolve(year === 2025 ? lastYear : []),
      );
      mockGetAccountBalances.mockResolvedValue([
        {
          accountId: 'a',
          accountName: 'Checking',
          offbudget: false,
          closed: false,
          opening: 100,
          closing: 250,
          addedBalance: 0,
        },
      ]);
      mockTransformToWrappedData.mockImplementation((_t, _c, _p, _a, year) =>
        createMockWrappedData({
          year,
          totalExpenses: year === 2025 ? 30000 : 36000,
          highlights: {
            biggestPurchase: null,
            mostExpensiveDay: null,
            recurringPayments: [],
            recurringTotal: 0,
            personality: {
              title: year === 2025 ? 'The Squirrel' : 'The Big Spender',
              description: '',
            },
          },
        }),
      );
      const { result } = renderHook(() => useActualData());

      await act(async () => {
        await result.current.fetchData(createMockFile());
      });

      expect(result.current.data?.netWorth?.change).toBe(150);
      expect(result.current.data?.yearComparison).toMatchObject({
        previousYear: 2025,
        samePeriod: false,
        expenses: { current: 36000, previous: 30000, percentageChange: 20 },
      });
      expect(result.current.data?.previousPersonality).toMatchObject({
        year: 2025,
        title: 'The Squirrel',
      });
    });
  });
});

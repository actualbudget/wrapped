/**
 * Application constants
 */

/**
 * Savings milestone thresholds in dollars
 */
export const SAVINGS_MILESTONE_THRESHOLDS = [10000, 25000, 50000, 100000, 250000, 500000] as const;

/**
 * Maximum file size in bytes (50MB)
 */
export const MAX_FILE_SIZE = 50 * 1024 * 1024;

/**
 * Default year for data processing
 */
export const DEFAULT_YEAR = 2026;

/**
 * Average days per month for calculations
 */
export const DAYS_PER_MONTH = 30.44;

/**
 * The year a wrapped is most likely wanted for: the current year once November arrives,
 * otherwise the year that has just finished.
 */
export function getDefaultYear(today: Date = new Date()): number {
  return today.getMonth() >= 10 ? today.getFullYear() : today.getFullYear() - 1;
}

/**
 * Choose which year to show from the years a budget has transactions in: the preferred
 * year if it has data, otherwise the latest earlier year, otherwise the latest year at all.
 */
export function pickYear(availableYears: number[], preferred: number = getDefaultYear()): number {
  if (availableYears.length === 0 || availableYears.includes(preferred)) {
    return preferred;
  }
  const earlier = availableYears.filter(year => year < preferred);
  return Math.max(...(earlier.length > 0 ? earlier : availableYears));
}

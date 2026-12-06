import { describe, it, expect } from 'vitest';

import { getDefaultYear, pickYear } from './constants';
import { formatMoney, formatPercentageChange, truncateLabel } from './format';

describe('getDefaultYear', () => {
  it('is the current year from November', () => {
    expect(getDefaultYear(new Date(2026, 10, 1))).toBe(2026);
    expect(getDefaultYear(new Date(2026, 11, 31))).toBe(2026);
  });

  it('is the year just finished for the rest of the year', () => {
    expect(getDefaultYear(new Date(2027, 0, 1))).toBe(2026);
    expect(getDefaultYear(new Date(2027, 9, 31))).toBe(2026);
  });
});

describe('pickYear', () => {
  it('uses the preferred year when it has data, or when nothing is known', () => {
    expect(pickYear([2026, 2025], 2026)).toBe(2026);
    expect(pickYear([], 2026)).toBe(2026);
  });

  it('falls back to the latest earlier year, then to the latest year at all', () => {
    expect(pickYear([2027, 2025, 2024], 2026)).toBe(2025);
    expect(pickYear([2028, 2027], 2026)).toBe(2028);
  });
});

describe('formatting', () => {
  it('formats money with optional sign', () => {
    expect(formatMoney(1234.5, '£')).toBe('£1,235');
    expect(formatMoney(-1234.5, '£')).toBe('-£1,235');
    expect(formatMoney(1234.5, '£', true)).toBe('+£1,235');
    expect(formatMoney(0.2, '£', true)).toBe('£0');
  });

  it('formats percentage changes', () => {
    expect(formatPercentageChange(12.4)).toBe('+12%');
    expect(formatPercentageChange(-3.6)).toBe('-4%');
    expect(formatPercentageChange(null)).toBe('new');
  });

  it('cuts long labels to one line without splitting an emoji', () => {
    expect(truncateLabel('Cash', 14)).toBe('Cash');
    expect(truncateLabel('💸 Dad Premium Bonds Loan', 14)).toBe('💸 Dad Premium…');
    expect(Array.from(truncateLabel('💳💳💳💳💳💳', 4))).toHaveLength(4);
  });
});

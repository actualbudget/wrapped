/**
 * Format a whole-unit money amount, e.g. "£1,235" or "-£1,235". With `signed`, positive
 * amounts get a leading plus.
 */
export function formatMoney(amount: number, currencySymbol: string, signed = false): string {
  const rounded = Math.round(Math.abs(amount));
  const sign = amount < 0 && rounded !== 0 ? '-' : signed && rounded !== 0 ? '+' : '';
  return `${sign}${currencySymbol}${rounded.toLocaleString('en-US')}`;
}

/** Format a percentage change, e.g. "+12%" or "-3%"; "new" when there is nothing to compare */
export function formatPercentageChange(percentage: number | null): string {
  if (percentage === null) return 'new';
  const rounded = Math.round(percentage);
  return `${rounded > 0 ? '+' : ''}${rounded}%`;
}

/**
 * Shorten a label to at most `maxLength` characters so it fits on one line of a chart axis.
 * Counts by code point, so an emoji at the start of an account name is not cut in half.
 */
export function truncateLabel(label: string, maxLength: number): string {
  const characters = Array.from(label);
  return characters.length > maxLength
    ? `${characters
        .slice(0, maxLength - 1)
        .join('')
        .trimEnd()}…`
    : label;
}

import styles from './CurrencySelector.module.css';

interface YearSelectorProps {
  year: number;
  availableYears: number[];
  onYearChange: (year: number) => void;
}

export function YearSelector({ year, availableYears, onYearChange }: YearSelectorProps) {
  const years = availableYears.includes(year) ? availableYears : [year, ...availableYears];

  return (
    <div className={styles.selector}>
      <label htmlFor="year-select" className={styles.label}>
        <span className={styles.labelText}>Year</span>
        <select
          id="year-select"
          className={styles.select}
          value={year}
          onChange={event => onYearChange(Number(event.target.value))}
          aria-label="Select year"
        >
          {years.map(option => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

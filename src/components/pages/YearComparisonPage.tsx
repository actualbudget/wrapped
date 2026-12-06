import { motion } from 'framer-motion';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  Legend,
} from 'recharts';

import { useChartLayout } from '../../hooks/useChartLayout';
import type { WrappedData, YearComparisonCategory } from '../../types';
import { formatMoney, formatPercentageChange } from '../../utils/format';
import { PageContainer } from '../PageContainer';

import styles from './Page.module.css';

interface YearComparisonPageProps {
  data: WrappedData;
}

function CategoryList({
  title,
  categories,
  symbol,
  empty,
}: {
  title: string;
  categories: YearComparisonCategory[];
  symbol: string;
  empty: string;
}) {
  return (
    <div className={styles.listCard}>
      <div className={styles.listTitle}>{title}</div>
      {categories.length === 0 && <div className={styles.listEmpty}>{empty}</div>}
      {categories.map(category => (
        <div key={category.categoryId} className={styles.listRow}>
          <span className={styles.listName}>{category.categoryName}</span>
          <span className={`${styles.listValue} ${category.change > 0 ? styles.up : styles.down}`}>
            {formatMoney(category.change, symbol, true)}
            {category.percentageChange !== null &&
              ` (${formatPercentageChange(category.percentageChange)})`}
          </span>
        </div>
      ))}
    </div>
  );
}

export function YearComparisonPage({ data }: YearComparisonPageProps) {
  const chart = useChartLayout();
  const comparison = data.yearComparison;
  const symbol = data.currencySymbol;

  if (!comparison) {
    return (
      <PageContainer id="year-comparison-page">
        <div className={styles.content}>
          <h2 className={styles.sectionTitle}>Year on Year</h2>
          <p className={styles.sectionSubtitle}>No data for {data.year - 1} to compare with</p>
        </div>
      </PageContainer>
    );
  }

  const { previousYear, expenses, income, savingsRate } = comparison;
  const period = comparison.samePeriod ? `the same part of ${previousYear}` : `${previousYear}`;
  const headline =
    expenses.percentageChange === null
      ? `You spent ${formatMoney(expenses.current, symbol)} this year`
      : Math.round(expenses.percentageChange) === 0
        ? `You spent about the same as ${period}`
        : `You spent ${Math.abs(Math.round(expenses.percentageChange))}% ${
            expenses.change > 0 ? 'more' : 'less'
          } than ${period}`;

  const chartData = comparison.monthly.map(month => ({
    month: month.month.slice(0, 3),
    [String(previousYear)]: month.previous,
    [String(data.year)]: month.current,
  }));

  return (
    <PageContainer id="year-comparison-page">
      <motion.div
        className={styles.content}
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
      >
        <h2 className={styles.sectionTitle}>
          {data.year} vs {previousYear}
        </h2>
        <p className={styles.sectionSubtitle}>{headline}</p>

        <div className={styles.statsGrid}>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{formatMoney(expenses.current, symbol)}</div>
            <div className={styles.statLabel}>Spent</div>
            <div className={styles.statDetail}>
              {formatMoney(expenses.previous, symbol)} in {previousYear} (
              {formatPercentageChange(expenses.percentageChange)})
            </div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{formatMoney(income.current, symbol)}</div>
            <div className={styles.statLabel}>Income</div>
            <div className={styles.statDetail}>
              {formatMoney(income.previous, symbol)} in {previousYear} (
              {formatPercentageChange(income.percentageChange)})
            </div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{savingsRate.current.toFixed(1)}%</div>
            <div className={styles.statLabel}>Savings rate</div>
            <div className={styles.statDetail}>
              {savingsRate.previous.toFixed(1)}% in {previousYear} (
              {savingsRate.change >= 0 ? '+' : ''}
              {savingsRate.change.toFixed(1)} points)
            </div>
          </div>
        </div>

        <div className={styles.chartContainer}>
          <ResponsiveContainer width="100%" height={chart.height(380)}>
            <BarChart
              data={chartData}
              margin={chart.margin({ top: 20, right: 30, bottom: 10, left: 20 })}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255, 255, 255, 0.1)" />
              <XAxis dataKey="month" stroke="rgba(255, 255, 255, 0.8)" />
              <YAxis
                stroke="rgba(255, 255, 255, 0.8)"
                width={chart.isMobile ? 48 : 70}
                tick={{ fontSize: chart.isMobile ? 11 : 13 }}
                tickFormatter={value => formatMoney(Number(value), symbol)}
              />
              <Tooltip
                cursor={{ fill: 'rgba(255, 255, 255, 0.1)' }}
                contentStyle={{
                  backgroundColor: 'rgba(0, 0, 0, 0.9)',
                  border: 'none',
                  borderRadius: '8px',
                  color: 'white',
                }}
                formatter={value => formatMoney(Number(value ?? 0), symbol)}
              />
              <Legend />
              <Bar dataKey={String(previousYear)} fill="#a78bfa" animationDuration={1000} />
              <Bar dataKey={String(data.year)} fill="#4facfe" animationDuration={1000} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className={styles.listColumns}>
          <CategoryList
            title="Spent more on"
            categories={comparison.biggestIncreases}
            symbol={symbol}
            empty="Nothing went up"
          />
          <CategoryList
            title="Spent less on"
            categories={comparison.biggestDecreases}
            symbol={symbol}
            empty="Nothing went down"
          />
        </div>

        {comparison.samePeriod && (
          <p className={styles.note}>
            {data.year} is still in progress, so {previousYear} is counted up to the same date.
          </p>
        )}
      </motion.div>
    </PageContainer>
  );
}

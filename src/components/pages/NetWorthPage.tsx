import { motion } from 'framer-motion';
import { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  ReferenceLine,
  Cell,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';

import { useChartLayout } from '../../hooks/useChartLayout';
import type { WrappedData } from '../../types';
import { formatMoney, truncateLabel } from '../../utils/format';
import { netWorthHeadline } from '../../utils/headlines';
import { PageContainer } from '../PageContainer';

import styles from './Page.module.css';

interface NetWorthPageProps {
  data: WrappedData;
}

const MAX_ACCOUNTS = 10;

interface AccountTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: {
      fullName: string;
      opening: number;
      closing: number;
      change: number;
      offbudget: boolean;
      closed: boolean;
      addedBalance: number;
    };
  }>;
  currencySymbol: string;
  year: number;
  endLabel: string;
}

function AccountTooltip({ active, payload, currencySymbol, year, endLabel }: AccountTooltipProps) {
  const account = payload?.[0]?.payload;
  if (!active || !account) {
    return null;
  }

  const percentage = account.opening > 0 ? (account.change / account.opening) * 100 : null;
  const row = { margin: '4px 0', display: 'flex', justifyContent: 'space-between', gap: '1.5rem' };

  return (
    <div
      style={{
        backgroundColor: 'rgba(0, 0, 0, 0.9)',
        borderRadius: '8px',
        padding: '12px',
        color: 'white',
        textAlign: 'left',
        minWidth: '200px',
      }}
    >
      <p style={{ margin: '0 0 2px 0', fontWeight: 'bold' }}>{account.fullName}</p>
      <p style={{ margin: '0 0 8px 0', fontSize: '0.8rem', color: 'rgba(255, 255, 255, 0.6)' }}>
        {account.offbudget ? 'Off-budget' : 'On-budget'}
        {account.closed ? ' · closed' : ''}
      </p>
      <p style={row}>
        <span>Start of {year}</span>
        <span>{formatMoney(account.opening, currencySymbol)}</span>
      </p>
      <p style={row}>
        <span>{endLabel}</span>
        <span>{formatMoney(account.closing, currencySymbol)}</span>
      </p>
      <p style={{ ...row, fontWeight: 'bold', color: account.change >= 0 ? '#4ade80' : '#f87171' }}>
        <span>Change</span>
        <span>
          {formatMoney(account.change, currencySymbol, true)}
          {percentage !== null && ` (${percentage >= 0 ? '+' : ''}${percentage.toFixed(1)}%)`}
        </span>
      </p>
      {Math.abs(account.addedBalance) >= 0.5 && (
        <p style={{ margin: '8px 0 0 0', fontSize: '0.8rem', color: 'rgba(255, 255, 255, 0.6)' }}>
          Added in {year} with a starting balance of{' '}
          {formatMoney(account.addedBalance, currencySymbol)}
        </p>
      )}
    </div>
  );
}

export function NetWorthPage({ data }: NetWorthPageProps) {
  const chart = useChartLayout();
  const netWorth = data.netWorth;
  const symbol = data.currencySymbol;

  // Memoised so a re-render does not hand the chart new data and restart its animation
  const chartData = useMemo(
    () =>
      (netWorth?.accounts || [])
        .filter(account => Math.abs(account.change) >= 0.5)
        .slice(0, MAX_ACCOUNTS)
        .map(account => ({
          name: account.accountName,
          fullName: account.accountName,
          opening: account.opening,
          offbudget: account.offbudget,
          closed: account.closed,
          addedBalance: account.addedBalance,
          change: account.change,
          closing: account.closing,
        })),
    [netWorth],
  );

  if (!netWorth) {
    return (
      <PageContainer id="net-worth-page">
        <div className={styles.content}>
          <h2 className={styles.sectionTitle}>Net Worth</h2>
          <p className={styles.sectionSubtitle}>No account balances available</p>
        </div>
      </PageContainer>
    );
  }

  const lead = netWorthHeadline(data);
  const endLabel = data.daysElapsed && data.daysElapsed < 365 ? 'Now' : `End of ${data.year}`;
  const hasOffBudget = netWorth.accounts.some(account => account.offbudget);

  return (
    <PageContainer id="net-worth-page">
      <motion.div
        className={styles.content}
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
      >
        <p className={styles.eyebrow}>Net Worth</p>
        <h2 className={styles.sectionTitle}>{lead?.headline ?? 'Net Worth'}</h2>
        <p className={styles.sectionSubtitle}>
          {lead?.detail ?? 'Everything you own, less what you owe'}
        </p>

        <motion.div
          className={styles.percentage}
          style={{
            background: 'none',
            WebkitTextFillColor: netWorth.change >= 0 ? '#4ade80' : '#f87171',
          }}
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.3, type: 'spring', stiffness: 200 }}
        >
          {formatMoney(netWorth.change, symbol, true)}
        </motion.div>

        <div className={styles.statsGrid}>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{formatMoney(netWorth.opening, symbol)}</div>
            <div className={styles.statLabel}>Start of {data.year}</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{formatMoney(netWorth.closing, symbol)}</div>
            <div className={styles.statLabel}>{endLabel}</div>
            {netWorth.changePercentage !== null && (
              <div className={styles.statDetail}>
                {netWorth.changePercentage >= 0 ? '+' : ''}
                {netWorth.changePercentage.toFixed(1)}% over the year
              </div>
            )}
          </div>
          {hasOffBudget && (
            <div className={styles.statCard}>
              <div className={styles.statValue}>
                {formatMoney(netWorth.offBudgetChange, symbol, true)}
              </div>
              <div className={styles.statLabel}>In off-budget accounts</div>
              <div className={styles.statDetail}>
                {formatMoney(netWorth.onBudgetChange, symbol, true)} in on-budget accounts
              </div>
            </div>
          )}
        </div>

        {chartData.length > 0 && (
          <div className={styles.chartContainer}>
            <ResponsiveContainer
              width="100%"
              height={Math.max(240, chartData.length * (chart.isMobile ? 34 : 44) + 60)}
            >
              <BarChart
                data={chartData}
                layout="vertical"
                margin={chart.margin({ top: 10, right: 30, bottom: 10, left: 20 })}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255, 255, 255, 0.1)" />
                <XAxis
                  type="number"
                  stroke="rgba(255, 255, 255, 0.8)"
                  tickFormatter={value => formatMoney(Number(value), symbol)}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  stroke="rgba(255, 255, 255, 0.8)"
                  width={chart.isMobile ? 104 : 170}
                  tick={{ fontSize: chart.isMobile ? 11 : 13 }}
                  tickFormatter={name => truncateLabel(String(name), chart.isMobile ? 14 : 22)}
                  interval={0}
                />
                <ReferenceLine x={0} stroke="rgba(255, 255, 255, 0.5)" />
                <Tooltip
                  cursor={{ fill: 'rgba(255, 255, 255, 0.1)' }}
                  content={
                    <AccountTooltip currencySymbol={symbol} year={data.year} endLabel={endLabel} />
                  }
                />
                <Bar dataKey="change" animationDuration={1000}>
                  {chartData.map(entry => (
                    <Cell
                      key={`cell-${entry.fullName}`}
                      fill={entry.change >= 0 ? '#43e97b' : '#f87171'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        <p className={styles.note}>
          Change in each account&apos;s balance over the year. Every account counts here, on-budget
          or off, whatever the settings.
          {Math.abs(netWorth.addedDuringYear) >= 0.5 &&
            ` Accounts added during ${data.year} brought starting balances of ${formatMoney(
              netWorth.addedDuringYear,
              symbol,
              true,
            )}, which is included in the change.`}
        </p>
      </motion.div>
    </PageContainer>
  );
}

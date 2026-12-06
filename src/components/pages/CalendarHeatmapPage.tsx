import { parseISO } from 'date-fns';
import { motion } from 'framer-motion';
import { useState } from 'react';

import type { WrappedData } from '../../types';
import { calendarHeadline } from '../../utils/headlines';
import { CalendarHeatmap } from '../charts/CalendarHeatmap';
import { SpendingPaceChart } from '../charts/SpendingPaceChart';
import { PageContainer } from '../PageContainer';

import heatmapStyles from '../charts/CalendarHeatmap.module.css';
import styles from './Page.module.css';

interface CalendarHeatmapPageProps {
  data: WrappedData;
}

export function CalendarHeatmapPage({ data }: CalendarHeatmapPageProps) {
  const lead = calendarHeadline(data);
  const [viewMode, setViewMode] = useState<'count' | 'amount'>('count');
  const totalTransactions = data.calendarData.reduce((sum, day) => sum + day.count, 0);
  // Average over the days that have happened so far, not always a full year
  const daysElapsed = data.daysElapsed || data.calendarData.length || 365;
  const velocity = data.spendingVelocity;
  const busiestDay = data.calendarData.reduce(
    (max, day) => (day.count > max.count ? day : max),
    data.calendarData[0] || { date: '', count: 0, amount: 0 },
  );

  return (
    <PageContainer id="calendar-heatmap-page">
      <motion.div
        className={styles.content}
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
      >
        <p className={styles.eyebrow}>Your Year, Day by Day</p>
        <motion.h2
          className={styles.sectionTitle}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2 }}
        >
          {lead?.headline ?? 'Your Year, Day by Day'}
        </motion.h2>
        <motion.p
          className={styles.sectionSubtitle}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
        >
          {lead?.detail ?? 'When you spent, and how fast'}
        </motion.p>

        {/* Toggle buttons - centered and outside scrollable area */}
        <motion.div
          className={heatmapStyles.toggleContainer}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.35 }}
        >
          <button
            className={`${heatmapStyles.toggleButton} ${viewMode === 'count' ? heatmapStyles.active : ''}`}
            onClick={() => setViewMode('count')}
          >
            Count
          </button>
          <button
            className={`${heatmapStyles.toggleButton} ${viewMode === 'amount' ? heatmapStyles.active : ''}`}
            onClick={() => setViewMode('amount')}
          >
            Amount
          </button>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.4 }}
          style={{
            width: '100%',
            overflowX: 'auto',
            overflowY: 'hidden',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          <CalendarHeatmap
            data={data.calendarData}
            year={data.year}
            viewMode={viewMode}
            currencySymbol={data.currencySymbol}
          />
        </motion.div>

        <motion.div
          className={styles.statsGrid}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.6 }}
        >
          <div className={styles.statCard}>
            <div className={styles.statValue}>{totalTransactions}</div>
            <div className={styles.statLabel}>Total Transactions</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{busiestDay.count}</div>
            <div className={styles.statLabel}>Busiest Day</div>
            <div
              style={{ fontSize: '0.9rem', color: 'rgba(255, 255, 255, 0.6)', marginTop: '0.5rem' }}
            >
              {parseISO(busiestDay.date).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
              })}
            </div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>{(totalTransactions / daysElapsed).toFixed(1)}</div>
            <div className={styles.statLabel}>Avg Transactions/Day</div>
          </div>
        </motion.div>

        {velocity.weeklyData.length > 0 && (
          <>
            <h3 className={styles.subheading}>Your spending pace</h3>
            <SpendingPaceChart data={data} />
            <div className={styles.statsGrid}>
              <div className={styles.statCard}>
                <div className={styles.statValue}>
                  {data.currencySymbol}
                  {(velocity.dailyMedian ?? velocity.dailyAverage).toFixed(2)}
                </div>
                <div className={styles.statLabel}>On a typical spending day</div>
                <div className={styles.statDetail}>
                  {velocity.spendingDays !== undefined &&
                    `You spent on ${velocity.spendingDays} of ${daysElapsed} days. `}
                  Across every day it averages {data.currencySymbol}
                  {velocity.dailyAverage.toFixed(2)}
                </div>
              </div>
              <div className={styles.statCard}>
                <div className={styles.statValue}>
                  {velocity.fastestPeriod.range ?? velocity.fastestPeriod.period}
                </div>
                <div className={styles.statLabel}>Fastest week</div>
                <div className={styles.statDetail}>
                  {data.currencySymbol}
                  {velocity.fastestPeriod.averagePerDay.toFixed(2)}/day
                </div>
              </div>
              <div className={styles.statCard}>
                <div className={styles.statValue}>
                  {velocity.slowestPeriod.range ?? velocity.slowestPeriod.period}
                </div>
                <div className={styles.statLabel}>Slowest week</div>
                <div className={styles.statDetail}>
                  {data.currencySymbol}
                  {velocity.slowestPeriod.averagePerDay.toFixed(2)}/day
                </div>
              </div>
            </div>
          </>
        )}
      </motion.div>
    </PageContainer>
  );
}

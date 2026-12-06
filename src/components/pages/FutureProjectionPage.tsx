import { parseISO } from 'date-fns';
import { motion } from 'framer-motion';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Label,
} from 'recharts';

import { useAnimatedNumber } from '../../hooks/useAnimatedNumber';
import { useChartLayout } from '../../hooks/useChartLayout';
import type { WrappedData } from '../../types';
import { PageContainer } from '../PageContainer';

import styles from './Page.module.css';

interface FutureProjectionPageProps {
  data: WrappedData;
}

export function FutureProjectionPage({ data }: FutureProjectionPageProps) {
  const chart = useChartLayout();
  const animatedProjectedSavings = useAnimatedNumber(
    data.futureProjection.projectedYearEndSavings,
    1500,
    0,
  );

  // Series names shown in the legend and tooltip, e.g. "2026 Actual" and "2027 Projected"
  const actualKey = `${data.year} Actual`;
  const projectedKey = `${data.year + 1} Projected`;

  // Get December's value for the connecting point
  const decemberValue =
    data.futureProjection.actualData.length > 0
      ? data.futureProjection.actualData[data.futureProjection.actualData.length - 1]
          .cumulativeSavings
      : 0;

  // Prepare this year's actual data (first 11 months, only actual values)
  const actualChartData = data.futureProjection.actualData.slice(0, -1).map(item => ({
    month: item.month.substring(0, 3),
    fullMonth: item.month,
    [actualKey]: item.cumulativeSavings,
    [projectedKey]: null as number | null,
  }));

  // Add December as a connecting point with both values equal
  const decemberPoint = {
    month: 'Dec',
    fullMonth: 'December',
    [actualKey]: decemberValue,
    [projectedKey]: decemberValue,
  };

  // Prepare next year's projected data (all 12 months starting from January)
  const projectedData = data.futureProjection.monthlyProjections.map(projection => ({
    month: projection.month.substring(0, 3),
    fullMonth: projection.month,
    [actualKey]: null as number | null,
    [projectedKey]: projection.cumulativeSavings,
  }));

  // Combine both datasets with the connecting point
  const chartData = [...actualChartData, decemberPoint, ...projectedData];

  // Find milestone points on the chart - map milestones to chart data points
  const milestonePoints = data.savingsMilestones
    .map(milestone => {
      // Find the month when the milestone was reached by checking actualData
      const milestoneDate = parseISO(milestone.date);
      const monthNames = [
        'Jan',
        'Feb',
        'Mar',
        'Apr',
        'May',
        'Jun',
        'Jul',
        'Aug',
        'Sep',
        'Oct',
        'Nov',
        'Dec',
      ];
      const milestoneMonth = monthNames[milestoneDate.getMonth()];

      // Find the corresponding data point in chartData where the milestone was reached
      // Check actualData first, then projected data
      const actualDataPoint = chartData.find(
        point => point.month === milestoneMonth && point[actualKey] !== null,
      );

      if (actualDataPoint) {
        return {
          ...milestone,
          month: milestoneMonth,
          value: actualDataPoint[actualKey] ?? 0,
          dataPoint: actualDataPoint,
        };
      }

      // If not found in actual data, check projected data
      const projectedDataPoint = chartData.find(
        point => point.month === milestoneMonth && point[projectedKey] !== null,
      );

      if (projectedDataPoint) {
        return {
          ...milestone,
          month: milestoneMonth,
          value: projectedDataPoint[projectedKey] ?? 0,
          dataPoint: projectedDataPoint,
        };
      }

      return null;
    })
    .filter((point): point is NonNullable<typeof point> => point !== null);

  return (
    <PageContainer id="future-projection-page">
      <motion.div
        className={styles.content}
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
      >
        <motion.h2
          className={styles.sectionTitle}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2 }}
        >
          Future Projection
        </motion.h2>
        <motion.p
          className={styles.sectionSubtitle}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
        >
          If you continue at this pace, here&apos;s what the next year looks like
        </motion.p>

        <div className={styles.chartContainer}>
          <ResponsiveContainer width="100%" height={chart.height(500)}>
            <LineChart
              data={chartData}
              margin={chart.margin({ top: 20, right: 80, left: 20, bottom: 5 })}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255, 255, 255, 0.1)" />
              <XAxis dataKey="month" stroke="rgba(255, 255, 255, 0.8)" />
              <YAxis
                stroke="rgba(255, 255, 255, 0.8)"
                tickFormatter={value =>
                  `${data.currencySymbol}${Math.round(value).toLocaleString('en-US')}`
                }
              />
              <Tooltip
                content={() => null}
                cursor={{ stroke: 'rgba(255, 255, 255, 0.3)', strokeWidth: 1 }}
              />
              <ReferenceLine y={0} stroke="rgba(255, 255, 255, 0.3)" strokeDasharray="3 3" />
              {/* Add reference lines and labels for savings milestones */}
              {milestonePoints.map(milestone => (
                <ReferenceLine
                  key={milestone.milestone}
                  y={milestone.amount}
                  stroke="rgba(255, 215, 0, 0.5)"
                  strokeDasharray="2 2"
                  strokeWidth={2}
                >
                  <Label
                    value={milestone.milestone}
                    position="right"
                    fill="rgba(255, 215, 0, 0.9)"
                    style={{ fontSize: '12px', fontWeight: 'bold' }}
                  />
                </ReferenceLine>
              ))}
              <Line
                type="monotone"
                dataKey={actualKey}
                stroke="#43e97b"
                strokeWidth={3}
                dot={(props: {
                  cx?: number;
                  cy?: number;
                  payload?: { month?: string } & Record<string, unknown>;
                }) => {
                  // Add custom dots for milestone points
                  if (!props.cx || !props.cy) return null;
                  const isMilestone = milestonePoints.some(
                    mp =>
                      mp.dataPoint.month === props.payload?.month &&
                      Math.abs(Number(props.payload?.[actualKey] ?? 0) - mp.amount) < 500,
                  );
                  if (isMilestone) {
                    return (
                      <g>
                        <circle
                          cx={props.cx}
                          cy={props.cy}
                          r={6}
                          fill="#ffd700"
                          stroke="#fff"
                          strokeWidth={2}
                        />
                      </g>
                    );
                  }
                  return null;
                }}
                activeDot={false}
                connectNulls={false}
                animationDuration={1000}
              />
              <Line
                type="monotone"
                dataKey={projectedKey}
                stroke="#43e97b"
                strokeWidth={3}
                strokeDasharray="5 5"
                dot={(props: {
                  cx?: number;
                  cy?: number;
                  payload?: { month?: string } & Record<string, unknown>;
                }) => {
                  // Add custom dots for milestone points on projected line
                  if (!props.cx || !props.cy) return null;
                  const isMilestone = milestonePoints.some(
                    mp =>
                      mp.dataPoint.month === props.payload?.month &&
                      Math.abs(Number(props.payload?.[projectedKey] ?? 0) - mp.amount) < 500,
                  );
                  if (isMilestone) {
                    return (
                      <g>
                        <circle
                          cx={props.cx}
                          cy={props.cy}
                          r={6}
                          fill="#ffd700"
                          stroke="#fff"
                          strokeWidth={2}
                        />
                      </g>
                    );
                  }
                  return null;
                }}
                activeDot={false}
                connectNulls={false}
                animationDuration={1000}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <motion.div
          className={styles.statsGrid}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
        >
          <div className={styles.statCard}>
            <div
              className={`${styles.statValue} ${animatedProjectedSavings >= 0 ? styles.positive : styles.negative}`}
            >
              {data.currencySymbol}
              {Math.abs(animatedProjectedSavings).toLocaleString('en-US', {
                maximumFractionDigits: 0,
              })}
            </div>
            <div className={styles.statLabel}>Projected Savings (Next Year End)</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statValue}>
              {data.currencySymbol}
              {data.futureProjection.dailyNetSavings.toFixed(2)}
            </div>
            <div className={styles.statLabel}>Daily Net Savings</div>
            <div
              style={{
                fontSize: '0.9rem',
                color: 'rgba(255, 255, 255, 0.6)',
                marginTop: '0.5rem',
              }}
            >
              {data.currencySymbol}
              {data.futureProjection.dailyAverageIncome.toFixed(2)} income - {data.currencySymbol}
              {data.futureProjection.dailyAverageExpenses.toFixed(2)} expenses
            </div>
          </div>
          {data.futureProjection.monthsUntilZero !== null ? (
            <div className={styles.statCard}>
              <div className={styles.statValue} style={{ color: '#f87171' }}>
                {data.currencySymbol}
                {Math.abs(
                  data.futureProjection.monthlyProjections[0]?.projectedNetSavings ?? 0,
                ).toLocaleString('en-US', { maximumFractionDigits: 0 })}
              </div>
              <div className={styles.statLabel}>Overspent Per Month At This Pace</div>
            </div>
          ) : (
            <div className={styles.statCard}>
              <div className={styles.statValue} style={{ color: '#4ade80' }}>
                ∞
              </div>
              <div className={styles.statLabel}>Savings Will Continue Growing</div>
            </div>
          )}
        </motion.div>
      </motion.div>
    </PageContainer>
  );
}

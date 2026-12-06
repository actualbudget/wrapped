import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

import { useChartLayout } from '../../hooks/useChartLayout';
import type { WrappedData } from '../../types';

import styles from '../pages/Page.module.css';

interface SpendingPaceChartProps {
  data: WrappedData;
}

/** Average spending per day, week by week */
export function SpendingPaceChart({ data }: SpendingPaceChartProps) {
  const chart = useChartLayout();

  const chartData = data.spendingVelocity.weeklyData.map(week => ({
    week: week.startLabel || week.week.replace('Week ', 'W'),
    range: week.range || week.week,
    averagePerDay: week.averagePerDay,
  }));

  return (
    <div className={styles.chartContainer}>
      <ResponsiveContainer width="100%" height={chart.height(340)}>
        <LineChart
          data={chartData}
          margin={chart.margin({ top: 20, right: 30, left: 20, bottom: 5 })}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255, 255, 255, 0.1)" />
          <XAxis dataKey="week" stroke="rgba(255, 255, 255, 0.8)" minTickGap={24} />
          <YAxis
            stroke="rgba(255, 255, 255, 0.8)"
            tickFormatter={value =>
              `${data.currencySymbol}${Math.round(value).toLocaleString('en-US')}`
            }
          />
          <Tooltip
            contentStyle={{
              backgroundColor: 'rgba(0, 0, 0, 0.9)',
              border: 'none',
              borderRadius: '8px',
              color: 'white',
            }}
            labelFormatter={(label, payload) => payload?.[0]?.payload?.range ?? label}
            formatter={value => [
              `${data.currencySymbol}${Math.round(Number(value ?? 0) * 100) / 100}`,
              'Avg/Day',
            ]}
          />
          <Line
            type="monotone"
            dataKey="averagePerDay"
            stroke="#667eea"
            strokeWidth={3}
            dot={{ r: 4 }}
            animationDuration={1000}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

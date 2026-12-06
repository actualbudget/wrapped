import { describe, it, expect, vi } from 'vitest';

import { createMockWrappedData, createMockSpendingVelocity } from '../../test-utils/mockData';
import { render, screen } from '../../test-utils/test-utils';
import { CalendarHeatmapPage } from './CalendarHeatmapPage';

// Mock framer-motion
vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }: React.ComponentProps<'div'>) => <div {...props}>{children}</div>,
    h2: ({ children, ...props }: React.ComponentProps<'h2'>) => <h2 {...props}>{children}</h2>,
    p: ({ children, ...props }: React.ComponentProps<'p'>) => <p {...props}>{children}</p>,
  },
  AnimatePresence: ({ children }: React.PropsWithChildren) => children,
}));

// Mock recharts
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: React.PropsWithChildren) => (
    <div data-testid="responsive-container">{children}</div>
  ),
  LineChart: ({ children }: React.PropsWithChildren) => (
    <div data-testid="line-chart">{children}</div>
  ),
  Line: () => <div data-testid="line" />,
  XAxis: () => <div data-testid="x-axis" />,
  YAxis: () => <div data-testid="y-axis" />,
  CartesianGrid: () => <div data-testid="cartesian-grid" />,
  Tooltip: () => <div data-testid="tooltip" />,
}));

describe('CalendarHeatmapPage', () => {
  it('shows the calendar and the spending pace on one page', () => {
    const { container } = render(<CalendarHeatmapPage data={createMockWrappedData()} />);

    expect(container.querySelector('#calendar-heatmap-page')).toBeInTheDocument();
    expect(screen.getByText('Total Transactions')).toBeInTheDocument();
    expect(screen.getByText('Your spending pace')).toBeInTheDocument();
    expect(screen.getByTestId('line-chart')).toBeInTheDocument();
  });

  it('shows the fastest and slowest weeks', () => {
    const mockData = createMockWrappedData({
      spendingVelocity: createMockSpendingVelocity({
        fastestPeriod: { period: 'Week 10', amount: 2000, averagePerDay: 285.71 },
        slowestPeriod: { period: 'Week 2', amount: 500, averagePerDay: 71.43 },
      }),
    });
    render(<CalendarHeatmapPage data={mockData} />);

    expect(screen.getByText('$40.00')).toBeInTheDocument();
    expect(
      screen.getByText(/You spent on 200 of \d+ days\. Across every day it averages \$100\.00/),
    ).toBeInTheDocument();
    expect(screen.getByText('Week 10')).toBeInTheDocument();
    expect(screen.getByText('$285.71/day')).toBeInTheDocument();
    expect(screen.getByText('Week 2')).toBeInTheDocument();
  });

  it('leaves the pace section out when there are no weeks to show', () => {
    const mockData = createMockWrappedData({
      spendingVelocity: createMockSpendingVelocity({ weeklyData: [] }),
    });
    render(<CalendarHeatmapPage data={mockData} />);

    expect(screen.queryByText('Your spending pace')).not.toBeInTheDocument();
  });
});

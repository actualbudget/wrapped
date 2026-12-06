import { describe, it, expect, vi } from 'vitest';

import { createMockWrappedData } from '../../test-utils/mockData';
import { render, screen } from '../../test-utils/test-utils';
import { YearSelector } from '../YearSelector';
import { HighlightsPage } from './HighlightsPage';
import { NetWorthPage } from './NetWorthPage';
import { PersonalityPage } from './PersonalityPage';
import { YearComparisonPage } from './YearComparisonPage';

vi.mock('recharts', () => {
  const Stub = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    ResponsiveContainer: Stub,
    BarChart: Stub,
    Bar: Stub,
    XAxis: () => null,
    YAxis: () => null,
    CartesianGrid: () => null,
    ReferenceLine: () => null,
    Tooltip: () => null,
    Legend: () => null,
    Cell: () => null,
  };
});

describe('NetWorthPage', () => {
  it('shows the change, both ends of the year and the on/off-budget split', () => {
    const data = createMockWrappedData({
      currencySymbol: '£',
      netWorth: {
        opening: 20000,
        closing: 26500,
        change: 6500,
        changePercentage: 32.5,
        onBudgetChange: -500,
        offBudgetChange: 7000,
        addedDuringYear: 0,
        accounts: [
          {
            accountId: 'isa',
            accountName: 'ISA',
            offbudget: true,
            closed: false,
            opening: 10000,
            closing: 17000,
            addedBalance: 0,
            change: 7000,
          },
        ],
      },
    });

    render(<NetWorthPage data={data} />);

    expect(screen.getByText('+£6,500')).toBeInTheDocument();
    expect(screen.getByText('£20,000')).toBeInTheDocument();
    expect(screen.getByText('£26,500')).toBeInTheDocument();
    expect(screen.getByText('+32.5% over the year')).toBeInTheDocument();
    expect(screen.getByText('+£7,000')).toBeInTheDocument();
    expect(screen.getByText('-£500 in on-budget accounts')).toBeInTheDocument();
  });

  it('says so when there are no balances', () => {
    render(<NetWorthPage data={createMockWrappedData()} />);

    expect(screen.getByText('No account balances available')).toBeInTheDocument();
  });
});

describe('YearComparisonPage', () => {
  const yearComparison = {
    previousYear: 2025,
    samePeriod: false,
    income: { current: 50000, previous: 40000, change: 10000, percentageChange: 25 },
    expenses: { current: 33000, previous: 30000, change: 3000, percentageChange: 10 },
    netSavings: { current: 17000, previous: 10000, change: 7000 },
    savingsRate: { current: 34, previous: 25, change: 9 },
    monthly: [{ month: 'January', current: 3000, previous: 2500 }],
    biggestIncreases: [
      {
        categoryId: 'travel',
        categoryName: 'Travel',
        current: 4000,
        previous: 1000,
        change: 3000,
        percentageChange: 300,
      },
    ],
    biggestDecreases: [],
  };

  it('summarises the change in spending and lists the categories that moved', () => {
    render(<YearComparisonPage data={createMockWrappedData({ yearComparison })} />);

    expect(screen.getByText('2026 vs 2025')).toBeInTheDocument();
    expect(screen.getByText('You spent 10% more than 2025')).toBeInTheDocument();
    expect(screen.getByText('Travel')).toBeInTheDocument();
    expect(screen.getByText('+$3,000 (+300%)')).toBeInTheDocument();
    expect(screen.getByText('Nothing went down')).toBeInTheDocument();
  });

  it('explains the cut-off while the year is in progress', () => {
    render(
      <YearComparisonPage
        data={createMockWrappedData({ yearComparison: { ...yearComparison, samePeriod: true } })}
      />,
    );

    expect(screen.getByText('You spent 10% more than the same part of 2025')).toBeInTheDocument();
    expect(screen.getByText(/2025 is counted up to the same date/)).toBeInTheDocument();
  });
});

describe('HighlightsPage', () => {
  it('shows the personality, the stand-out purchases and regular payments', () => {
    const data = createMockWrappedData({
      highlights: {
        biggestPurchase: { payee: 'Garage', category: 'Car', amount: 1200, date: '2026-03-04' },
        mostExpensiveDay: { date: '2026-07-03', amount: 1500, transactionCount: 4 },
        recurringPayments: [
          { payee: 'Landlord', monthlyAmount: 800, months: 12, payments: 12, total: 9600 },
        ],
        recurringTotal: 9600,
        personality: { title: 'The Squirrel', description: 'You kept 47% of everything.' },
      },
    });

    render(<HighlightsPage data={data} />);

    expect(screen.queryByText('The Squirrel')).not.toBeInTheDocument();
    expect(screen.getByText('Garage · 4 March')).toBeInTheDocument();
    expect(screen.getByText('Friday 3 July · 4 purchases')).toBeInTheDocument();
    expect(screen.getByText('$9,600')).toBeInTheDocument();
    expect(screen.getByText('$800.00 × 12')).toBeInTheDocument();
  });
});

describe('PersonalityPage', () => {
  it('reveals the personality with its description', () => {
    const data = createMockWrappedData({
      highlights: {
        biggestPurchase: null,
        mostExpensiveDay: null,
        recurringPayments: [],
        recurringTotal: 0,
        personality: {
          title: 'The Squirrel',
          description: 'You kept 47% of everything.',
          traits: [{ label: 'Spent at weekends', value: '31%', share: 0.31 }],
        },
      },
    });

    const { container } = render(<PersonalityPage data={data} />);

    expect(container.querySelector('#personality-page')).toBeInTheDocument();
    expect(screen.getByText('The Squirrel')).toBeInTheDocument();
    expect(screen.getByText('You kept 47% of everything.')).toBeInTheDocument();
    expect(screen.getByText('Spent at weekends')).toBeInTheDocument();
    expect(screen.getByText('31%')).toBeInTheDocument();
  });

  it('says what last year was, or that nothing changed', () => {
    const highlights = {
      biggestPurchase: null,
      mostExpensiveDay: null,
      recurringPayments: [],
      recurringTotal: 0,
      personality: { title: 'The Squirrel', description: 'You kept 47% of everything.' },
    };
    const { unmount } = render(
      <PersonalityPage
        data={createMockWrappedData({
          highlights,
          previousPersonality: { year: 2025, title: 'The Big Spender', emoji: '💸' },
        })}
      />,
    );
    expect(screen.getByText('In 2025 you were 💸 The Big Spender.')).toBeInTheDocument();
    unmount();

    render(
      <PersonalityPage
        data={createMockWrappedData({
          highlights,
          previousPersonality: { year: 2025, title: 'The Squirrel' },
        })}
      />,
    );
    expect(screen.getByText("Just like 2025. Some things don't change.")).toBeInTheDocument();
  });
});

describe('YearSelector', () => {
  it('offers the available years and reports a change', async () => {
    const onYearChange = vi.fn();
    render(<YearSelector year={2026} availableYears={[2026, 2025]} onYearChange={onYearChange} />);

    const select = screen.getByLabelText('Select year') as HTMLSelectElement;
    expect(Array.from(select.options).map(o => o.value)).toEqual(['2026', '2025']);

    const { fireEvent } = await import('../../test-utils/test-utils');
    fireEvent.change(select, { target: { value: '2025' } });
    expect(onYearChange).toHaveBeenCalledWith(2025);
  });
});

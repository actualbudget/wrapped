import { ResponsiveContainer, Sankey, Tooltip } from 'recharts';

import { useChartLayout } from '../../hooks/useChartLayout';
import type { WrappedData } from '../../types';
import { formatMoney } from '../../utils/format';
import { buildMoneyFlow, type FlowNodeKind } from '../../utils/moneyFlow';

import styles from '../pages/Page.module.css';

interface MoneyFlowChartProps {
  data: WrappedData;
}

const NODE_COLORS: Record<FlowNodeKind, string> = {
  income: '#43e97b',
  shortfall: '#fa709a',
  total: '#ffffff',
  group: '#667eea',
  category: '#4facfe',
  saved: '#43e97b',
};

interface NodeShapeProps {
  x: number;
  y: number;
  width: number;
  height: number;
  payload: { name: string; kind: FlowNodeKind; value: number };
}

// An emoji, including one built from several joined together, or any other single character
const CHARACTER = /\p{Extended_Pictographic}(?:\ufe0f|\u200d\p{Extended_Pictographic})*|./gsu;

/** Cut a long name short, counting an emoji (however it is built) as one character */
function shorten(name: string, max: number): string {
  const characters = name.match(CHARACTER) ?? [];
  return characters.length > max
    ? `${characters
        .slice(0, max - 1)
        .join('')
        .trimEnd()}…`
    : name;
}

/**
 * The year's money from where it came in, through the category groups, to the categories
 * (groups only on a phone, where there is no room for a third column)
 */
export function MoneyFlowChart({ data }: MoneyFlowChartProps) {
  const chart = useChartLayout();
  const flow = buildMoneyFlow(data, { showCategories: !chart.isMobile });
  if (!flow) {
    return null;
  }

  const money = (value: number) => formatMoney(value, data.currencySymbol);
  // Room beside the chart for the labels, and how much of a name fits in it. A phone always
  // puts the amount on a second line; a wide screen only does so beside a tall enough box.
  const labelWidth = chart.isMobile ? 96 : 210;
  const nameLength = chart.isMobile ? 13 : 20;
  const firstColumn = flow.nodes.some(node => node.kind === 'income' || node.kind === 'shortfall');
  const rows = Math.max(
    flow.nodes.filter(node => node.kind === 'category' || node.kind === 'saved').length,
    flow.nodes.filter(node => node.kind === 'group' || node.kind === 'saved').length,
  );

  const renderNode = ({ x, y, width, height, payload }: NodeShapeProps) => {
    // Labels sit outside the first column and inside the chart's right gutter otherwise
    const onLeft = payload.kind === 'income' || payload.kind === 'shortfall';
    const isTotal = payload.kind === 'total';
    // On a phone the next column is too close for the total's label to sit beside it
    const above = isTotal && chart.isMobile;
    // Centred over the total, unless it is the first column and that would run off the edge
    const centred = above && firstColumn;
    const labelX = centred ? x + width / 2 : above ? x : onLeft ? x - 8 : x + width + 8;
    const anchor = centred ? 'middle' : onLeft ? 'end' : 'start';
    const centre = above ? y - 22 : y + height / 2;
    const tall = chart.isMobile || height >= 26;
    return (
      <g>
        <rect
          x={x}
          y={y}
          width={width}
          height={Math.max(height, 1)}
          rx={2}
          fill={NODE_COLORS[payload.kind]}
          fillOpacity={0.9}
        />
        <text
          x={labelX}
          y={tall ? centre - 3 : centre + 4}
          textAnchor={anchor}
          fill="white"
          fontSize={chart.isMobile ? 11 : 12}
          fontWeight={isTotal ? 700 : 500}
        >
          {shorten(payload.name, nameLength)}
          {!tall && ` · ${money(payload.value)}`}
        </text>
        {tall && (
          <text
            x={labelX}
            y={centre + 12}
            textAnchor={anchor}
            fill="rgba(255, 255, 255, 0.7)"
            fontSize={11}
          >
            {money(payload.value)}
          </text>
        )}
      </g>
    );
  };

  return (
    <div className={styles.chartContainer} data-testid="money-flow-chart">
      <ResponsiveContainer
        width="100%"
        height={Math.max(chart.isMobile ? 320 : 420, rows * (chart.isMobile ? 52 : 34))}
      >
        <Sankey
          data={flow}
          nodeWidth={10}
          nodePadding={chart.isMobile ? 30 : 16}
          iterations={64}
          margin={{
            top: chart.isMobile ? 44 : 10,
            bottom: 10,
            left: firstColumn ? labelWidth : 8,
            right: labelWidth,
          }}
          node={renderNode as never}
          link={{ stroke: 'rgba(255, 255, 255, 0.28)' }}
        >
          <Tooltip
            formatter={value => money(Number(value))}
            contentStyle={{
              backgroundColor: 'rgba(0, 0, 0, 0.9)',
              border: '1px solid rgba(255, 255, 255, 0.3)',
              borderRadius: '8px',
              color: 'white',
            }}
            itemStyle={{ color: 'white' }}
          />
        </Sankey>
      </ResponsiveContainer>
    </div>
  );
}

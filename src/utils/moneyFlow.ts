import type { WrappedData } from '../types';

/**
 * The year's money as a flow, for a Sankey chart: where it came from on the left, the
 * category groups it went to in the middle, and the categories on the right.
 */

export type FlowNodeKind = 'income' | 'shortfall' | 'total' | 'group' | 'category' | 'saved';

interface FlowNode {
  name: string;
  kind: FlowNodeKind;
}

interface FlowLink {
  source: number;
  target: number;
  value: number;
}

export interface MoneyFlow {
  nodes: FlowNode[];
  links: FlowLink[];
}

interface MoneyFlowOptions {
  /** Show the categories inside each group (left out where there is no room) */
  showCategories?: boolean;
  maxIncomeSources?: number;
  maxGroups?: number;
  maxCategories?: number;
}

const UNGROUPED = 'Other';
const TRANSFERS = 'Transfers';

/** Keep the largest `max` entries and fold the rest into one */
function foldSmallest<T extends { amount: number }>(
  entries: T[],
  max: number,
  fold: (rest: T[], amount: number) => T,
): T[] {
  const sorted = [...entries].sort((a, b) => b.amount - a.amount);
  if (sorted.length <= max) {
    return sorted;
  }
  const rest = sorted.slice(max - 1);
  return [
    ...sorted.slice(0, max - 1),
    fold(
      rest,
      rest.reduce((sum, entry) => sum + entry.amount, 0),
    ),
  ];
}

/**
 * Returns `null` when there is no spending to show. Amounts are whole-year net figures per
 * category, the same ones the rest of the page uses: a category that paid out more than it
 * received is spending, and one that received more is a source of income.
 */
export function buildMoneyFlow(
  data: WrappedData,
  options: MoneyFlowOptions = {},
): MoneyFlow | null {
  const {
    showCategories = true,
    maxIncomeSources = 5,
    maxGroups = 7,
    maxCategories = 12,
  } = options;
  const all = data.allCategorySpending ?? data.topCategories;
  const spending = all.filter(category => category.amount > 0);
  const spent = spending.reduce((sum, category) => sum + category.amount, 0);
  if (spent <= 0) {
    return null;
  }

  const nodes: FlowNode[] = [];
  const links: FlowLink[] = [];
  const addNode = (name: string, kind: FlowNodeKind) => nodes.push({ name, kind }) - 1;
  const addLink = (source: number, target: number, value: number) => {
    if (value > 0) {
      links.push({ source, target, value });
    }
  };

  // Transfers listed among the categories ("all transfers") are not income or spending, but
  // the chart has to balance: what they add to the spending side also flowed in, which
  // leaves the amount saved as it is without them
  const viaTransfers = Math.min(
    data.uncountedTransfersIn ?? 0,
    Math.max(0, spent - data.totalExpenses),
  );
  const income = Math.max(0, data.totalIncome) + viaTransfers;
  const total = addNode(income >= spent ? 'Income' : 'Spending', 'total');

  // Left: the categories money came in under, when the settings keep track of them
  const incomeCategories = all
    .filter(category => category.amount < 0)
    .map(category => ({ name: category.categoryName, amount: -category.amount }));
  const named = incomeCategories.reduce((sum, category) => sum + category.amount, 0);
  const sources =
    named > 0 && named <= income * 1.001
      ? [...incomeCategories, { name: 'Other income', amount: income - named }]
      : [{ name: 'Income', amount: income }];
  const visibleSources = foldSmallest(
    sources.filter(source => source.amount >= 0.5),
    maxIncomeSources,
    (_, amount) => ({ name: 'Other income', amount }),
  );
  // One source called "Income" flowing into a total called "Income" says nothing
  if (!(visibleSources.length === 1 && nodes[total].name === 'Income')) {
    visibleSources.forEach(source => {
      addLink(addNode(source.name, 'income'), total, source.amount);
    });
  }
  if (spent > income) {
    addLink(addNode('From savings', 'shortfall'), total, spent - income);
  }

  // Middle: category groups
  const byGroup = new Map<string, Array<{ name: string; amount: number }>>();
  spending.forEach(category => {
    const group =
      category.group ?? (category.categoryId.startsWith('transfer:') ? TRANSFERS : UNGROUPED);
    byGroup.set(group, [
      ...(byGroup.get(group) || []),
      { name: category.categoryName, amount: category.amount },
    ]);
  });
  const groups = foldSmallest(
    Array.from(byGroup, ([name, categories]) => ({
      name,
      categories,
      amount: categories.reduce((sum, category) => sum + category.amount, 0),
    })),
    maxGroups,
    (rest, amount) => ({
      name: 'Other groups',
      categories: rest.flatMap(group => group.categories),
      amount,
    }),
  );

  // Right: the largest categories by name, the rest of each group as one
  const largest = new Set(
    [...spending]
      .sort((a, b) => b.amount - a.amount)
      .slice(0, maxCategories)
      .map(category => category.categoryName),
  );
  groups.forEach(group => {
    const groupNode = addNode(group.name, 'group');
    addLink(total, groupNode, group.amount);
    if (!showCategories) {
      return;
    }
    const shown = group.categories.filter(category => largest.has(category.name));
    const rest = group.amount - shown.reduce((sum, category) => sum + category.amount, 0);
    // A group that is a single category of the same name needs no second box
    if (shown.length === 1 && rest < 0.5 && shown[0].name === group.name) {
      return;
    }
    shown
      .sort((a, b) => b.amount - a.amount)
      .forEach(category => {
        addLink(groupNode, addNode(category.name, 'category'), category.amount);
      });
    if (rest >= 0.5 && shown.length > 0) {
      addLink(groupNode, addNode(`Other ${group.name}`, 'category'), rest);
    }
  });

  if (income > spent) {
    addLink(total, addNode('Saved', 'saved'), income - spent);
  }

  return { nodes, links };
}

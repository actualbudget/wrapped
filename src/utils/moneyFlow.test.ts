import { describe, expect, it } from 'vitest';

import { createMockWrappedData } from '../test-utils/mockData';
import type { CategorySpending } from '../types';
import { buildMoneyFlow, type MoneyFlow } from './moneyFlow';

const category = (name: string, amount: number, group?: string, id = name): CategorySpending => ({
  categoryId: id,
  categoryName: name,
  amount,
  percentage: 0,
  group,
});

/** Links as readable "From -> To: amount" lines */
const describeFlow = (flow: MoneyFlow | null) =>
  (flow?.links ?? []).map(
    link => `${flow!.nodes[link.source].name} -> ${flow!.nodes[link.target].name}: ${link.value}`,
  );

const dataWith = (
  categories: CategorySpending[],
  totalIncome: number,
  totalExpenses = categories.filter(c => c.amount > 0).reduce((sum, c) => sum + c.amount, 0),
) =>
  createMockWrappedData({
    totalIncome,
    totalExpenses,
    allCategorySpending: categories,
    topCategories: categories.slice(0, 10),
  });

describe('buildMoneyFlow', () => {
  it('flows income through groups to categories, with the rest saved', () => {
    const flow = buildMoneyFlow(
      dataWith(
        [
          category('Rent', 600, 'Home'),
          category('Power', 100, 'Home'),
          category('Food', 300, 'Living'),
        ],
        1500,
      ),
    );

    expect(describeFlow(flow)).toEqual([
      'Income -> Home: 700',
      'Home -> Rent: 600',
      'Home -> Power: 100',
      'Income -> Living: 300',
      'Living -> Food: 300',
      'Income -> Saved: 500',
    ]);
    expect(flow?.nodes.find(node => node.name === 'Saved')?.kind).toBe('saved');
  });

  it('names where income came from when categories record it', () => {
    const flow = buildMoneyFlow(
      dataWith(
        [category('Food', 400, 'Living'), category('Salary', -900), category('Interest', -50)],
        1000,
      ),
    );

    expect(describeFlow(flow).slice(0, 3)).toEqual([
      'Salary -> Income: 900',
      'Interest -> Income: 50',
      // Income that came in without an income category
      'Other income -> Income: 50',
    ]);
  });

  it('shows money drawn from savings when more went out than came in', () => {
    const flow = buildMoneyFlow(dataWith([category('Food', 1000, 'Living')], 600));

    expect(describeFlow(flow)).toEqual([
      'Income -> Spending: 600',
      'From savings -> Spending: 400',
      'Spending -> Living: 1000',
      'Living -> Food: 1000',
    ]);
    expect(flow?.nodes.some(node => node.name === 'Saved')).toBe(false);
  });

  it('groups transfers together and other ungrouped spending as Other', () => {
    const flow = buildMoneyFlow(
      dataWith(
        [
          category('Transfer: Savings', 200, undefined, 'transfer:abc'),
          category('Uncategorized', 50, undefined, 'uncategorized'),
        ],
        250,
      ),
    );

    expect(describeFlow(flow)).toEqual([
      'Income -> Transfers: 200',
      'Transfers -> Transfer: Savings: 200',
      'Income -> Other: 50',
      'Other -> Uncategorized: 50',
    ]);
  });

  it('folds small categories and groups into one box each', () => {
    const categories = [
      category('A1', 500, 'A'),
      category('A2', 5, 'A'),
      category('A3', 4, 'A'),
      category('B1', 300, 'B'),
      category('C1', 20, 'C'),
      category('D1', 10, 'D'),
    ];
    const flow = buildMoneyFlow(dataWith(categories, 839), { maxGroups: 3, maxCategories: 2 });

    expect(describeFlow(flow)).toEqual([
      'Income -> A: 509',
      'A -> A1: 500',
      'A -> Other A: 9',
      'Income -> B: 300',
      'B -> B1: 300',
      // C and D are folded together, and have no category large enough to name
      'Income -> Other groups: 30',
    ]);
  });

  it('can leave the categories out', () => {
    const flow = buildMoneyFlow(
      dataWith([category('Rent', 600, 'Home'), category('Food', 300, 'Living')], 900),
      { showCategories: false },
    );

    expect(describeFlow(flow)).toEqual(['Income -> Home: 600', 'Income -> Living: 300']);
  });

  it('does not repeat a group that is one category of the same name', () => {
    const flow = buildMoneyFlow(dataWith([category('Rent', 600, 'Rent')], 600));

    expect(describeFlow(flow)).toEqual(['Income -> Rent: 600']);
  });

  it('is null when nothing was spent', () => {
    expect(buildMoneyFlow(dataWith([category('Salary', -900)], 900))).toBeNull();
  });
  it('keeps the amount saved when transfers between accounts are listed', () => {
    const data = dataWith(
      [
        category('Food', 400, 'Living'),
        category('Transfer: Savings', 300, undefined, 'transfer:savings'),
        category('Salary', -1000),
        category('Transfer: Checking', -300, undefined, 'transfer:checking'),
      ],
      1000,
      400,
    );
    const flow = buildMoneyFlow({ ...data, uncountedTransfersIn: 300 });

    expect(describeFlow(flow)).toContain('Transfer: Checking -> Income: 300');
    expect(describeFlow(flow)).toContain('Income -> Transfers: 300');
    expect(describeFlow(flow)).toContain('Income -> Saved: 600');
  });
});

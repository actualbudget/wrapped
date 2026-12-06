import JSZip from 'jszip';
import { vi } from 'vitest';

/**
 * Builds small but real Actual budget exports for tests: a SQLite database with Actual's own
 * table definitions, zipped the way an export is. Tests run the whole pipeline over them instead of mocking each query.
 */

export interface BudgetFixture {
  /** Value of the `budgetType` preference; left out of the file when undefined */
  budgetType?: 'rollover' | 'report' | 'envelope' | 'tracking';
  accounts: Array<{ id: string; name: string; offbudget?: boolean }>;
  groups: Array<{ id: string; name: string; isIncome?: boolean }>;
  categories: Array<{
    id: string;
    name: string;
    group: string;
    isIncome?: boolean;
    deleted?: boolean;
    /** The category this one was merged into when it was deleted */
    mergedInto?: string;
  }>;
  payees?: Array<{ id: string; name: string; transferAccount?: string }>;
  transactions: Array<{
    id: string;
    account: string;
    date: string; // yyyy-MM-dd
    amount: number; // In currency units; negative is spending
    category?: string;
    payee?: string;
    isParent?: boolean;
    parentId?: string;
    startingBalance?: boolean;
  }>;
  budgets: Array<{
    /** zero_budgets holds envelope budgets, reflect_budgets tracking budgets */
    table: 'zero_budgets' | 'reflect_budgets';
    month: string; // yyyy-MM
    category: string;
    amount: number; // In currency units
    carryover?: boolean;
  }>;
}

type SqlJs = Awaited<ReturnType<typeof import('sql.js').default>>;

// The tables the app reads, as Actual defines them (taken from an exported budget's
// sqlite_master). Update these if Actual's schema changes.
const ACTUAL_TABLES = [
  'CREATE TABLE accounts (id TEXT PRIMARY KEY, account_id TEXT, name TEXT, balance_current INTEGER, balance_available INTEGER, balance_limit INTEGER, mask TEXT, official_name TEXT, subtype TEXT, bank TEXT, offbudget INTEGER DEFAULT 0, closed INTEGER DEFAULT 0, tombstone INTEGER DEFAULT 0, sort_order REAL, type TEXT, account_sync_source TEXT, last_sync text, last_reconciled text)',
  'CREATE TABLE transactions (id TEXT PRIMARY KEY, isParent INTEGER DEFAULT 0, isChild INTEGER DEFAULT 0, acct TEXT, category TEXT, amount INTEGER, description TEXT, notes TEXT, date INTEGER, financial_id TEXT, type TEXT, location TEXT, error TEXT, imported_description TEXT, starting_balance_flag INTEGER DEFAULT 0, transferred_id TEXT, sort_order REAL, tombstone INTEGER DEFAULT 0, cleared INTEGER DEFAULT 1, pending INTEGER DEFAULT 0, parent_id TEXT, schedule TEXT, reconciled INTEGER DEFAULT 0, raw_synced_data text)',
  'CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, is_income INTEGER DEFAULT 0, cat_group TEXT, sort_order REAL, tombstone INTEGER DEFAULT 0, hidden BOOLEAN NOT NULL DEFAULT 0, goal_def TEXT DEFAULT null, template_settings JSON DEFAULT \'{"source": "notes"}\')',
  'CREATE TABLE category_groups (id TEXT PRIMARY KEY, name TEXT, is_income INTEGER DEFAULT 0, sort_order REAL, tombstone INTEGER DEFAULT 0, hidden BOOLEAN NOT NULL DEFAULT 0)',
  'CREATE TABLE category_mapping (id TEXT PRIMARY KEY, transferId TEXT)',
  'CREATE TABLE payees (id TEXT PRIMARY KEY, name TEXT, category TEXT, tombstone INTEGER DEFAULT 0, transfer_acct TEXT, favorite INTEGER DEFAULT 0 DEFAULT FALSE, learn_categories BOOLEAN DEFAULT 1)',
  'CREATE TABLE payee_mapping (id TEXT PRIMARY KEY, targetId TEXT)',
  'CREATE TABLE zero_budgets (id TEXT PRIMARY KEY, month INTEGER, category TEXT, amount INTEGER DEFAULT 0, carryover INTEGER DEFAULT 0, goal INTEGER DEFAULT null, long_goal INTEGER DEFAULT null)',
  'CREATE TABLE reflect_budgets (id TEXT PRIMARY KEY, month INTEGER, category TEXT, amount INTEGER DEFAULT 0, carryover INTEGER DEFAULT 0, goal INTEGER DEFAULT null, long_goal INTEGER DEFAULT null)',
  'CREATE TABLE preferences (id TEXT PRIMARY KEY, value TEXT)',
];

/**
 * sql.js as Node loads it. The app's own loader points at a URL, which only works in a
 * browser; with no options sql.js finds its WebAssembly file beside its script.
 */
export async function loadSqlJs(): Promise<SqlJs> {
  const { default: initSqlJs } = await vi.importActual<typeof import('sql.js')>('sql.js');
  return initSqlJs();
}

const cents = (amount: number) => Math.round(amount * 100);
const flag = (value?: boolean) => (value ? 1 : 0);

export async function buildBudgetFile(fixture: BudgetFixture): Promise<File> {
  const SQL = await loadSqlJs();
  const db = new SQL.Database();
  ACTUAL_TABLES.forEach(table => db.run(table));

  if (fixture.budgetType) {
    db.run("INSERT INTO preferences (id, value) VALUES ('budgetType', ?)", [fixture.budgetType]);
  }
  fixture.accounts.forEach((account, index) => {
    db.run('INSERT INTO accounts (id, name, offbudget, sort_order) VALUES (?, ?, ?, ?)', [
      account.id,
      account.name,
      flag(account.offbudget),
      index,
    ]);
  });
  fixture.groups.forEach((group, index) => {
    db.run('INSERT INTO category_groups (id, name, is_income, sort_order) VALUES (?, ?, ?, ?)', [
      group.id,
      group.name,
      flag(group.isIncome),
      index,
    ]);
  });
  fixture.categories.forEach((category, index) => {
    db.run(
      'INSERT INTO categories (id, name, is_income, cat_group, sort_order, tombstone) VALUES (?, ?, ?, ?, ?, ?)',
      [
        category.id,
        category.name,
        flag(category.isIncome),
        category.group,
        index,
        flag(category.deleted),
      ],
    );
    db.run('INSERT INTO category_mapping (id, transferId) VALUES (?, ?)', [
      category.id,
      category.mergedInto || category.id,
    ]);
  });
  (fixture.payees || []).forEach(payee => {
    db.run('INSERT INTO payees (id, name, transfer_acct) VALUES (?, ?, ?)', [
      payee.id,
      payee.name,
      payee.transferAccount ?? null,
    ]);
    db.run('INSERT INTO payee_mapping (id, targetId) VALUES (?, ?)', [payee.id, payee.id]);
  });
  fixture.transactions.forEach(transaction => {
    db.run(
      `INSERT INTO transactions
         (id, acct, date, amount, category, description, isParent, isChild, parent_id, starting_balance_flag)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        transaction.id,
        transaction.account,
        Number(transaction.date.split('-').join('')),
        cents(transaction.amount),
        transaction.category ?? null,
        transaction.payee ?? null,
        flag(transaction.isParent),
        flag(Boolean(transaction.parentId)),
        transaction.parentId ?? null,
        flag(transaction.startingBalance),
      ],
    );
  });
  fixture.budgets.forEach(budget => {
    const month = Number(budget.month.replace('-', ''));
    db.run(
      `INSERT INTO ${budget.table} (id, month, category, amount, carryover) VALUES (?, ?, ?, ?, ?)`,
      [
        `${month}-${budget.category}`,
        month,
        budget.category,
        cents(budget.amount),
        flag(budget.carryover),
      ],
    );
  });

  const zip = new JSZip();
  zip.file('db.sqlite', db.export());
  zip.file('metadata.json', JSON.stringify({ id: 'test-budget', budgetName: 'Test Budget' }));
  db.close();
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  return new File([bytes as BlobPart], 'test-budget.zip', { type: 'application/zip' });
}

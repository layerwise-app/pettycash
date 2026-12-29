import { and, eq, getTableColumns, gte, notInArray, or, sql } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import { addMonths, dayAt } from '~/core/dates';
import type { Plan } from '~/core/commands';
import type { Book, Tables } from '~/core/types';
import * as schema from '~/db/schema';
import { petty } from '~/petty.config';

export type Db = DrizzleD1Database;

const tables = {
  members: schema.members,
  projects: schema.projects,
  categories: schema.categories,
  rules: schema.rules,
  claims: schema.claims,
  expenses: schema.expenses,
  receipts: schema.receipts,
  approvals: schema.approvals,
  comments: schema.comments,
  rates: schema.rates,
  exports: schema.exports,
  changes: schema.changes
} satisfies Record<keyof Tables, SQLiteTable>;

/** The history of these can only grow. No statement updates or deletes it. */
const addOnly = new Set<keyof Tables>(['approvals', 'changes', 'comments', 'rates', 'receipts', 'claims']);

/**
 * 1 company's book, always filtered by its id. Paid lines older than the
 * configured months stay out unless `all` is set.
 */
export async function loadBook(
  db: Db,
  companyId: string,
  now: number,
  all = false
): Promise<Book | null> {
  const since = addMonths(dayAt(now, 'UTC'), -petty.limits.monthsShown);
  const e = schema.expenses;
  const kept = all
    ? eq(e.companyId, companyId)
    : and(
        eq(e.companyId, companyId),
        or(gte(e.date, since), notInArray(e.step, ['paid', 'void']))
      );
  const by = <T extends { companyId: typeof e.companyId }>(table: T) =>
    eq(table.companyId, companyId);
  const [
    company,
    members,
    projects,
    categories,
    rules,
    claims,
    expenses,
    receipts,
    approvals,
    comments,
    rates,
    exports,
    changes
  ] = await db.batch([
    db.select().from(schema.companies).where(eq(schema.companies.id, companyId)),
    db.select().from(schema.members).where(by(schema.members as never)),
    db.select().from(schema.projects).where(by(schema.projects as never)),
    db.select().from(schema.categories).where(by(schema.categories as never)),
    db.select().from(schema.rules).where(by(schema.rules as never)),
    db.select().from(schema.claims).where(by(schema.claims as never)),
    db.select().from(e).where(kept),
    db.select().from(schema.receipts).where(by(schema.receipts as never)),
    db.select().from(schema.approvals).where(by(schema.approvals as never)),
    db.select().from(schema.comments).where(by(schema.comments as never)),
    db.select().from(schema.rates).where(by(schema.rates as never)),
    db.select().from(schema.exports).where(by(schema.exports as never)),
    db.select().from(schema.changes).where(by(schema.changes as never))
  ]);
  if (!company[0]) return null;
  const bySort = (a: { sort: number }, b: { sort: number }) => a.sort - b.sort;
  return {
    company: company[0],
    members: members.sort((a, b) => a.name.localeCompare(b.name)),
    projects: projects.sort(bySort),
    categories: categories.sort(bySort),
    rules: rules.sort(bySort),
    claims,
    expenses,
    receipts,
    approvals,
    comments,
    rates,
    exports,
    changes,
    doubles: []
  };
}

function columnsOf(table: SQLiteTable) {
  return Object.entries(getTableColumns(table)).map(([key, column]) => ({
    name: sql.identifier(column.name),
    from: sql.raw(`json_extract(value, '$.${key}')`)
  }));
}

/** Any number of rows in 1 statement with 1 parameter. */
export function insertRows(db: Db, table: SQLiteTable, rows: object[]) {
  const columns = columnsOf(table);
  return db.run(
    sql`insert into ${table} (${sql.join(
      columns.map((c) => c.name),
      sql`, `
    )}) select ${sql.join(
      columns.map((c) => c.from),
      sql`, `
    )} from json_each(${JSON.stringify(rows)})`
  );
}

function updateRows(
  db: Db,
  table: SQLiteTable,
  companyId: string,
  rows: object[]
) {
  const columns = columnsOf(table).slice(2);
  return db.run(
    sql`update ${table} set ${sql.join(
      columns.map((c, i) => sql`${c.name} = j.${sql.raw(`c${i}`)}`),
      sql`, `
    )} from (select json_extract(value, '$.id') as id, ${sql.join(
      columns.map((c, i) => sql`${c.from} as ${sql.raw(`c${i}`)}`),
      sql`, `
    )} from json_each(${JSON.stringify(rows)})) as j where ${table}.id = j.id and ${table}.company_id = ${companyId}`
  );
}

/** Writes a plan in 1 transaction: all of it, or nothing. */
export async function savePlan(db: Db, companyId: string, plan: Plan) {
  const statements = [];
  for (const name of Object.keys(tables) as (keyof Tables)[]) {
    const mine = plan.writes.filter((w) => w.table === name);
    const inserts = mine.filter((w) => w.op === 'insert').map((w) => w.row);
    const updates = mine.filter((w) => w.op === 'update').map((w) => w.row);
    if ([...inserts, ...updates].some((r) => r.companyId !== companyId))
      throw new Error('A plan can only write to its own company.');
    if (updates.length && addOnly.has(name))
      throw new Error(`Rows of ${name} can only be added.`);
    if (inserts.length) statements.push(insertRows(db, tables[name], inserts));
    if (updates.length)
      statements.push(updateRows(db, tables[name], companyId, updates));
  }
  if (!statements.length && !plan.company) return;
  await db.batch([
    db
      .update(schema.companies)
      .set({ ...plan.company, version: sql`${schema.companies.version} + 1` })
      .where(eq(schema.companies.id, companyId)),
    ...statements
  ]);
}

export const isTaken = (error: unknown): boolean =>
  error instanceof Error &&
  (/UNIQUE constraint failed|SQLITE_CONSTRAINT/i.test(error.message) ||
    isTaken(error.cause));

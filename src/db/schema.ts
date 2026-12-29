import {
  sqliteTable,
  text,
  integer,
  index,
  uniqueIndex
} from 'drizzle-orm/sqlite-core';
import type { Facts, Flag, Rate, Role, RuleKind, Split, Step } from '~/core/types';

// Better Auth tables. After adding an auth plugin, run
// `pnpm run auth:generate --yes`, copy only its new tables and columns from the
// generated `auth-schema.ts` into this section, then delete that file.

export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' })
    .notNull()
    .default(false),
  image: text('image'),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
  role: text('role'),
  banned: integer('banned', { mode: 'boolean' }).default(false),
  banReason: text('ban_reason'),
  banExpires: integer('ban_expires', { mode: 'timestamp' })
});

export const session = sqliteTable('session', {
  id: text('id').primaryKey(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  impersonatedBy: text('impersonated_by')
});

export const account = sqliteTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: integer('access_token_expires_at', {
    mode: 'timestamp'
  }),
  refreshTokenExpiresAt: integer('refresh_token_expires_at', {
    mode: 'timestamp'
  }),
  scope: text('scope'),
  password: text('password'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
});

export const verification = sqliteTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  )
});

// Petty Cash tables. Money is whole cents (or the currency's own smallest
// unit), days are "2026-05-14", and moments are milliseconds. Column names in
// code match `src/core/types.ts` exactly, so a row and its type are the same.

const flag = (name: string) => integer(name, { mode: 'boolean' }).notNull();

export const companies = sqliteTable('company', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  currency: text('currency').notNull(),
  timeZone: text('time_zone').notNull(),
  distanceUnit: text('distance_unit').$type<'mi' | 'km'>().notNull(),
  ownerLimit: integer('owner_limit').notNull(),
  nextClaimNo: integer('next_claim_no').notNull(),
  nextExportNo: integer('next_export_no').notNull(),
  csvColumns: text('csv_columns', { mode: 'json' }).$type<string[]>().notNull(),
  version: integer('version').notNull(),
  createdAt: integer('created_at').notNull()
});

const companyId = () =>
  text('company_id')
    .notNull()
    .references(() => companies.id);

export const members = sqliteTable(
  'member',
  {
    id: text('id').primaryKey(),
    companyId: companyId(),
    userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    email: text('email').notNull(),
    role: text('role').$type<Role>().notNull(),
    managerId: text('manager_id'),
    active: flag('active'),
    awayUntil: text('away_until'),
    standInId: text('stand_in_id'),
    openedAt: integer('opened_at').notNull(),
    createdAt: integer('created_at').notNull()
  },
  (t) => [
    uniqueIndex('member_company_user').on(t.companyId, t.userId),
    index('member_user').on(t.userId)
  ]
);

export const invitations = sqliteTable(
  'invitation',
  {
    id: text('id').primaryKey(),
    companyId: companyId(),
    email: text('email').notNull(),
    role: text('role').$type<Role>().notNull(),
    managerId: text('manager_id'),
    tokenHash: text('token_hash').notNull().unique(),
    invitedBy: text('invited_by').notNull(),
    expiresAt: integer('expires_at').notNull(),
    usedAt: integer('used_at'),
    canceledAt: integer('canceled_at'),
    createdAt: integer('created_at').notNull()
  },
  (t) => [index('invitation_company').on(t.companyId)]
);

export const projects = sqliteTable(
  'project',
  {
    id: text('id').primaryKey(),
    companyId: companyId(),
    name: text('name').notNull(),
    active: flag('active'),
    sort: integer('sort').notNull()
  },
  (t) => [index('project_company').on(t.companyId)]
);

export const categories = sqliteTable(
  'category',
  {
    id: text('id').primaryKey(),
    companyId: companyId(),
    name: text('name').notNull(),
    account: text('account').notNull(),
    asks: text('asks').$type<'people' | 'nights' | 'distance' | 'days'>(),
    active: flag('active'),
    sort: integer('sort').notNull()
  },
  (t) => [index('category_company').on(t.companyId)]
);

export const rules = sqliteTable(
  'rule',
  {
    id: text('id').primaryKey(),
    companyId: companyId(),
    words: text('words').notNull(),
    kind: text('kind').$type<RuleKind>().notNull(),
    categoryId: text('category_id'),
    limit: integer('limit_amount').notNull(),
    active: flag('active'),
    sort: integer('sort').notNull()
  },
  (t) => [index('rule_company').on(t.companyId)]
);

export const claims = sqliteTable(
  'claim',
  {
    id: text('id').primaryKey(),
    companyId: companyId(),
    memberId: text('member_id')
      .notNull()
      .references(() => members.id),
    no: integer('no').notNull(),
    sentAt: integer('sent_at').notNull()
  },
  (t) => [uniqueIndex('claim_company_no').on(t.companyId, t.no)]
);

export const receipts = sqliteTable(
  'receipt',
  {
    id: text('id').primaryKey(),
    companyId: companyId(),
    memberId: text('member_id')
      .notNull()
      .references(() => members.id),
    hash: text('hash').notNull(),
    type: text('type').$type<'image/jpeg' | 'application/pdf'>().notNull(),
    size: integer('size').notNull(),
    key: text('key').notNull(),
    name: text('name').notNull(),
    createdAt: integer('created_at').notNull()
  },
  (t) => [index('receipt_company').on(t.companyId)]
);

export const expenses = sqliteTable(
  'expense',
  {
    id: text('id').primaryKey(),
    companyId: companyId(),
    memberId: text('member_id')
      .notNull()
      .references(() => members.id),
    claimId: text('claim_id').references(() => claims.id),
    date: text('date').notNull(),
    shop: text('shop').notNull(),
    purpose: text('purpose').notNull(),
    categoryId: text('category_id').notNull(),
    currency: text('currency').notNull(),
    amount: integer('amount').notNull(),
    homeAmount: integer('home_amount'),
    rateMicros: integer('rate_micros'),
    rateDate: text('rate_date'),
    rateBy: text('rate_by'),
    splits: text('splits', { mode: 'json' }).$type<Split[]>().notNull(),
    people: integer('people').notNull(),
    nights: integer('nights').notNull(),
    days: integer('days').notNull(),
    fromPlace: text('from_place').notNull(),
    toPlace: text('to_place').notNull(),
    distanceTenths: integer('distance_tenths').notNull(),
    receiptId: text('receipt_id').references(() => receipts.id),
    statement: text('statement').notNull(),
    reason: text('reason').notNull(),
    flags: text('flags', { mode: 'json' }).$type<Flag[]>().notNull(),
    shareGroup: text('share_group'),
    correctsId: text('corrects_id'),
    step: text('step').$type<Step>().notNull(),
    stepSince: integer('step_since').notNull(),
    ownerOk: flag('owner_ok'),
    returnReason: text('return_reason').notNull(),
    returnedBy: text('returned_by'),
    account: text('account').notNull(),
    exportId: text('export_id'),
    rev: integer('rev').notNull(),
    createdAt: integer('created_at').notNull()
  },
  (t) => [
    index('expense_company_date').on(t.companyId, t.date),
    index('expense_claim').on(t.claimId),
    index('expense_receipt').on(t.receiptId)
  ]
);

/** Who decided what, and when. Rows are only ever added. */
export const approvals = sqliteTable(
  'approval',
  {
    id: text('id').primaryKey(),
    companyId: companyId(),
    claimId: text('claim_id').notNull(),
    expenseId: text('expense_id').notNull(),
    memberId: text('member_id').notNull(),
    forId: text('for_id'),
    step: text('step').$type<'manager' | 'owner' | 'books'>().notNull(),
    decision: text('decision').$type<'approved' | 'returned'>().notNull(),
    note: text('note').notNull(),
    amount: integer('amount').notNull(),
    currency: text('currency').notNull(),
    at: integer('at').notNull()
  },
  (t) => [index('approval_company').on(t.companyId)]
);

export const comments = sqliteTable(
  'comment',
  {
    id: text('id').primaryKey(),
    companyId: companyId(),
    claimId: text('claim_id').notNull(),
    expenseId: text('expense_id'),
    memberId: text('member_id').notNull(),
    body: text('body').notNull(),
    at: integer('at').notNull()
  },
  (t) => [index('comment_company').on(t.companyId)]
);

export const rates = sqliteTable(
  'rate',
  {
    id: text('id').primaryKey(),
    companyId: companyId(),
    kind: text('kind').$type<Rate['kind']>().notNull(),
    code: text('code').notNull(),
    from: text('from_date').notNull(),
    micros: integer('micros').notNull(),
    typedBy: text('typed_by').notNull(),
    at: integer('at').notNull()
  },
  (t) => [index('rate_company').on(t.companyId)]
);

export const exports = sqliteTable(
  'export',
  {
    id: text('id').primaryKey(),
    companyId: companyId(),
    no: integer('no').notNull(),
    status: text('status').$type<'open' | 'exported' | 'paid'>().notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: integer('created_at').notNull(),
    exportedAt: integer('exported_at'),
    paidOn: text('paid_on'),
    paidBy: text('paid_by'),
    rev: integer('rev').notNull()
  },
  (t) => [uniqueIndex('export_company_no').on(t.companyId, t.no)]
);

/**
 * The history. Rows are only ever added, and (entity, entityId, seq) is
 * unique: when 2 people decide at once, the database lets 1 of them through.
 */
export const changes = sqliteTable(
  'change',
  {
    id: text('id').primaryKey(),
    companyId: companyId(),
    entity: text('entity').notNull(),
    entityId: text('entity_id').notNull(),
    seq: integer('seq').notNull(),
    expenseId: text('expense_id'),
    memberId: text('member_id').notNull(),
    kind: text('kind').notNull(),
    before: text('before', { mode: 'json' }).$type<Facts>(),
    after: text('after', { mode: 'json' }).$type<Facts>(),
    at: integer('at').notNull()
  },
  (t) => [
    uniqueIndex('change_entity_seq').on(t.entity, t.entityId, t.seq),
    index('change_company').on(t.companyId, t.at)
  ]
);

/** 1 row for each email, counted for the daily limit before it is sent. */
export const emails = sqliteTable(
  'email',
  {
    id: text('id').primaryKey(),
    day: text('day').notNull(),
    kind: text('kind').notNull(),
    /** Stops a second one: a manager gets 1 "arrived" email a day. */
    once: text('once').unique(),
    status: text('status').$type<'counted' | 'sent' | 'failed'>().notNull(),
    at: integer('at').notNull()
  },
  (t) => [index('email_day').on(t.day)]
);

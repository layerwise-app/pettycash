import { longDay } from './dates';
import { distanceText } from './rules';
import { allocate, plainMoney, rateText } from './money';
import { nameOf } from './book';
import type { Book, Expense, Split } from './types';

type Row = { line: Expense; split: Split; home: number | null; part: number };

type Column = {
  id: string;
  name: string;
  value: (book: Book, row: Row) => string;
};

const claimOf = (book: Book, line: Expense) =>
  book.claims.find((c) => c.id === line.claimId);

/** Every column an export can have. People choose which, and the order. */
export const columns: Column[] = [
  { id: 'date', name: 'Date', value: (_, { line }) => line.date },
  { id: 'person', name: 'Person', value: (b, { line }) => nameOf(b, line.memberId) },
  { id: 'shop', name: 'Shop', value: (_, { line }) => line.shop },
  { id: 'purpose', name: 'What for', value: (_, { line }) => line.purpose },
  {
    id: 'category',
    name: 'Category',
    value: (b, { line }) =>
      b.categories.find((c) => c.id === line.categoryId)?.name ?? ''
  },
  { id: 'account', name: 'Account', value: (_, { line }) => line.account },
  {
    id: 'project',
    name: 'Project',
    value: (b, { split }) =>
      b.projects.find((p) => p.id === split.projectId)?.name ?? ''
  },
  {
    id: 'amount',
    name: 'Amount',
    value: (b, { home }) =>
      home === null ? '' : plainMoney(home, b.company.currency)
  },
  { id: 'currency', name: 'Currency', value: (b) => b.company.currency },
  {
    id: 'original',
    name: 'Original amount',
    value: (_, { line, split }) => plainMoney(split.amount, line.currency)
  },
  {
    id: 'originalCurrency',
    name: 'Original currency',
    value: (_, { line }) => line.currency
  },
  {
    id: 'rate',
    name: 'Rate',
    value: (_, { line }) => (line.rateMicros ? rateText(line.rateMicros) : '')
  },
  { id: 'rateDate', name: 'Rate from', value: (_, { line }) => line.rateDate ?? '' },
  {
    id: 'rateBy',
    name: 'Rate typed by',
    value: (b, { line }) => (line.rateBy ? nameOf(b, line.rateBy) : '')
  },
  {
    id: 'distance',
    name: 'Distance',
    value: (_, { line }) =>
      line.distanceTenths ? distanceText(line.distanceTenths) : ''
  },
  {
    id: 'claim',
    name: 'Claim',
    value: (b, { line }) => String(claimOf(b, line)?.no ?? '')
  },
  {
    id: 'receipt',
    name: 'Receipt file',
    value: (b, { line }) =>
      line.receiptId ? receiptName(b, line) : line.statement ? 'Statement' : ''
  },
  {
    id: 'rule',
    name: 'Rule and reason',
    value: (_, { line }) =>
      [...line.flags.map((f) => `${f.words} ${f.was}`), line.reason || line.statement]
        .filter(Boolean)
        .join(' ')
  },
  {
    id: 'approved',
    name: 'Approved by',
    value: (b, { line }) => {
      const yes = b.approvals
        .filter((a) => a.expenseId === line.id && a.step === 'manager')
        .sort((x, y) => y.at - x.at)[0];
      return yes?.decision === 'approved' ? nameOf(b, yes.memberId) : '';
    }
  },
  { id: 'line', name: 'Line', value: (_, { line }) => line.id }
];

export const defaultColumns = [
  'date',
  'person',
  'shop',
  'purpose',
  'category',
  'account',
  'project',
  'amount',
  'currency',
  'original',
  'originalCurrency',
  'rate',
  'claim',
  'receipt',
  'rule'
];

/**
 * A spreadsheet runs a cell that starts like a formula. An apostrophe in front
 * makes it text. Real negative numbers stay numbers.
 */
export function safeCell(value: string): string {
  const text = value.replace(/\r\n?|\n/g, ' ');
  const number = /^-?\d+(\.\d+)?$/.test(text);
  const risky = /^[\s\u00a0]*[=+\-@\t|%＝＋－＠]/.test(text) && !number;
  const safe = risky ? `'${text}` : text;
  return /[",;\t]/.test(safe) || safe !== safe.trim()
    ? `"${safe.replaceAll('"', '""')}"`
    : safe;
}

/** 1 row for each project a line is split over. Rows add up to the line. */
export function csvRows(book: Book, lines: Expense[]): Row[] {
  return [...lines]
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        nameOf(book, a.memberId).localeCompare(nameOf(book, b.memberId)) ||
        a.createdAt - b.createdAt
    )
    .flatMap((line) => {
      const homes =
        line.homeAmount === null
          ? null
          : allocate(line.homeAmount, line.splits.map((s) => Math.abs(s.amount)));
      return line.splits.map((split, part) => ({
        line,
        split,
        part,
        home: homes ? homes[part]! : null
      }));
    });
}

export function makeCsv(book: Book, lines: Expense[], ids: string[]): string {
  const chosen = ids.flatMap((id) => columns.find((c) => c.id === id) ?? []);
  const head = chosen.map((c) => safeCell(c.name)).join(',');
  const body = csvRows(book, lines).map((row) =>
    chosen.map((c) => safeCell(c.value(book, row))).join(',')
  );
  // The mark at the start lets Excel read names like Zoë correctly.
  return `\ufeff${[head, ...body].join('\r\n')}\r\n`;
}

const slug = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'x';

/** "2026-05-14_Nico-Baca_61.00-USD_claim-31.jpg": date, person, amount. */
export function receiptName(book: Book, line: Expense): string {
  const receipt = book.receipts.find((r) => r.id === line.receiptId);
  const ending = receipt?.type === 'application/pdf' ? 'pdf' : 'jpg';
  const base = (l: Expense) =>
    `${l.date}_${slug(nameOf(book, l.memberId))}_${plainMoney(l.amount, l.currency)}-${l.currency}`;
  const mine = base(line);
  // 2 receipts can share a date, person, and amount. Both have to fit.
  const twins = book.expenses
    .filter((l) => l.receiptId && l.step !== 'void' && base(l) === mine)
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  const index = twins.findIndex((l) => l.id === line.id);
  return `${mine}${index > 0 ? `_${index + 1}` : ''}.${ending}`;
}

export const exportTitle = (no: number, day: string) =>
  `Batch ${no}, ${longDay(day)}`;

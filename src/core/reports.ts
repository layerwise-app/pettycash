import { isApproved, isSent, nameOf } from './book';
import { longMonth, monthOf } from './dates';
import { add, allocate } from './money';
import type { Book, Expense, Sheet } from './types';
import { sheetOf } from './book';

export type Filters = {
  person?: string;
  project?: string;
  category?: string;
  month?: string;
  sheet?: Sheet;
  /** 'approved' leaves out what a manager hasn't said yes to. */
  only?: 'approved' | 'sent' | 'flagged' | 'doubles' | 'returned' | 'paid';
  text?: string;
};

export type Part = { line: Expense; amount: number; home: number | null };

/**
 * What a line counts for. With a project, only that project's part, and the
 * company-currency parts of a line always add up to the line.
 */
export function partOf(line: Expense, projectId?: string): Part | null {
  if (!projectId)
    return { line, amount: line.amount, home: line.homeAmount };
  const index = line.splits.findIndex((s) => s.projectId === projectId);
  if (index < 0) return null;
  const homes =
    line.homeAmount === null
      ? null
      : allocate(
          line.homeAmount,
          line.splits.map((s) => Math.abs(s.amount))
        );
  return {
    line,
    amount: line.splits[index]!.amount,
    home: homes ? homes[index]! : null
  };
}

/** The lines behind any number in the app. Lists and reports both use it. */
export function selectLines(book: Book, filters: Filters): Part[] {
  const text = filters.text?.trim().toLowerCase();
  const doubled = new Set(book.doubles.map((d) => d.lineId));
  return book.expenses
    .filter((line) => {
      if (line.step === 'void') return false;
      if (filters.person && line.memberId !== filters.person) return false;
      if (filters.category && line.categoryId !== filters.category) return false;
      if (filters.month && monthOf(line.date) !== filters.month) return false;
      if (filters.sheet && sheetOf(line.step) !== filters.sheet) return false;
      if (filters.only === 'approved' && !isApproved(line)) return false;
      if (filters.only === 'sent' && !isSent(line)) return false;
      if (filters.only === 'flagged' && !line.flags.length) return false;
      if (filters.only === 'doubles' && !doubled.has(line.id)) return false;
      if (filters.only === 'returned' && line.step !== 'returned') return false;
      if (filters.only === 'paid' && line.step !== 'paid') return false;
      if (
        text &&
        !`${line.shop} ${line.purpose} ${nameOf(book, line.memberId)} ${line.account}`
          .toLowerCase()
          .includes(text)
      )
        return false;
      return true;
    })
    .flatMap((line) => partOf(line, filters.project) ?? [])
    .sort(
      (a, b) =>
        b.line.date.localeCompare(a.line.date) ||
        b.line.createdAt - a.line.createdAt
    );
}

export type ReportBy = 'project' | 'category' | 'person' | 'month';
export type ReportRow = {
  id: string;
  name: string;
  total: number;
  count: number;
  filters: Filters;
};
export type Report = {
  rows: ReportRow[];
  total: number;
  count: number;
  /** Lines in a currency without a rate yet. They are in no total. */
  unpriced: number;
};

/** 1 table. Each row carries the filters that open exactly its lines. */
export function report(book: Book, by: ReportBy, base: Filters): Report {
  const all = selectLines(book, base);
  const key = by;
  const groups: { id: string; name: string }[] =
    by === 'project'
      ? book.projects
      : by === 'category'
        ? book.categories
        : by === 'person'
          ? book.members
          : [...new Set(all.map((p) => monthOf(p.line.date)))]
              .sort()
              .reverse()
              .map((id) => ({ id, name: longMonth(id) }));
  const rows = groups.flatMap(({ id, name }) => {
    if (base[key] && base[key] !== id) return [];
    const filters = { ...base, [key]: id };
    const parts = selectLines(book, filters);
    if (!parts.length) return [];
    return [
      {
        id,
        name,
        total: add(parts.map((p) => p.home ?? 0)),
        count: parts.length,
        filters
      }
    ];
  });
  if (by !== 'month') rows.sort((a, b) => b.total - a.total);
  return {
    rows,
    total: add(all.map((p) => p.home ?? 0)),
    count: all.length,
    unpriced: all.filter((p) => p.home === null).length
  };
}

import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import { findDoubles, pileOf } from '~/core/book';
import { sampleBook, sampleNow } from '~/sample/build';
import { sampleSeats } from '~/sample/company';
import { papers, paperTotal } from '~/sample/receipts';

const book = sampleBook();
const live = book.expenses;

test('the sample is what it says it is', () => {
  expect(book.members).toHaveLength(22);
  expect(live).toHaveLength(140);
  expect(Object.keys(papers)).toHaveLength(24);
  expect(live.filter((e) => e.flags.length)).toHaveLength(6);
  for (const line of live.filter((e) => e.flags.length))
    expect(line.reason || line.statement).not.toBe('');
  expect(findDoubles(book).map((d) => d.why).sort()).toEqual(['facts', 'file']);
  const canada = live.filter((e) => e.currency === 'CAD');
  expect(new Set(canada.map((e) => e.claimId)).size).toBe(1);
  expect(new Set(live.map((e) => e.step))).toEqual(
    new Set(['draft', 'returned', 'manager', 'owner', 'books', 'cleared', 'batched', 'paid'])
  );
  expect(new Set(live.map((e) => e.date.slice(0, 7))).size).toBe(3);
});

test('the manager has 12 claims on the train', () => {
  const me = book.members.find((m) => m.id === sampleSeats.manager)!;
  expect(pileOf(book, me, sampleNow)).toHaveLength(12);
});

test('every line with paper has the amount, date, and shop on the paper', () => {
  const used = new Set<string>();
  for (const line of live) {
    if (!line.receiptId) continue;
    const paper = papers[line.receiptId]!;
    used.add(line.receiptId);
    expect([line.amount, line.date, line.shop, line.currency]).toEqual([
      paperTotal(paper),
      paper.date,
      paper.shop,
      paper.currency ?? 'USD'
    ]);
    expect(existsSync(`public/sample/receipts/${line.receiptId}.jpg`)).toBe(true);
  }
  expect(used.size).toBe(24);
});

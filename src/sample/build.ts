import { starterCategories } from '~/company/categories';
import { starterRules } from '~/company/rules';
import { applyPlan, plan, type Command } from '~/core/commands';
import { defaultColumns } from '~/core/csv';
import { readMoney, readRate } from '~/core/money';
import { readDistance, readLimit } from '~/core/rules';
import type { Book } from '~/core/types';
import { sampleBatches, sampleClaims, type SampleLine } from './claims';
import {
  sampleCompany,
  samplePeople,
  sampleProjects,
  sampleRates
} from './company';
import { papers, paperTotal } from './receipts';

/** Albuquerque is 6 hours behind UTC from March 8 on. */
const at = (time: string) => Date.parse(`${time}:00-06:00`);
export const sampleNow = at(sampleCompany.now);
const hour = 3_600_000;

let built: Book | undefined;

/**
 * Plays 3 months of the sample company through the same rules as a real one,
 * so nothing in it could not have happened.
 */
export function sampleBook(): Book {
  built ??= build();
  return built;
}

function emptyBook(): Book {
  const companyId = 'halloran';
  const { currency } = sampleCompany;
  const start = at('2026-01-05T09:00');
  return {
    company: {
      id: companyId,
      name: sampleCompany.name,
      currency,
      timeZone: sampleCompany.timeZone,
      distanceUnit: 'mi',
      ownerLimit: readMoney(sampleCompany.ownerLimit, currency)!,
      nextClaimNo: 101,
      nextExportNo: 1,
      csvColumns: defaultColumns,
      version: 1,
      createdAt: start
    },
    members: Object.entries(samplePeople)
      .map(([id, [name, role, managerId]]) => ({
        id,
        companyId,
        userId: null,
        name,
        email: '',
        role,
        managerId,
        active: true,
        awayUntil: null,
        standInId: null,
        openedAt: start,
        createdAt: start
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'en')),
    projects: Object.entries(sampleProjects).map(([id, name], sort) => ({
      id,
      companyId,
      name,
      active: true,
      sort
    })),
    categories: starterCategories.map((c, sort) => ({
      id: c.id,
      companyId,
      name: c.name,
      account: c.account,
      asks: c.asks ?? null,
      active: true,
      sort
    })),
    rules: starterRules.map((r, sort) => ({
      id: r.id,
      companyId,
      words: r.words,
      kind: r.kind,
      categoryId: r.category ?? null,
      limit: readLimit(r.kind, r.limit, currency) ?? 0,
      active: true,
      sort
    })),
    claims: [],
    expenses: [],
    receipts: Object.keys(papers).map((id) => ({
      id,
      companyId,
      memberId: '',
      hash: id,
      type: 'image/jpeg' as const,
      size: 0,
      key: `/sample/receipts/${id}.jpg`,
      name: `${papers[id]!.shop}.jpg`,
      createdAt: at(`${papers[id]!.date}T12:00`)
    })),
    approvals: [],
    comments: [],
    rates: sampleRates.map(([kind, code, from, rate, typedBy], i) => ({
      id: `rate-${i + 1}`,
      companyId,
      kind,
      code,
      from,
      micros: readRate(rate)!,
      typedBy,
      at: kind === 'currency' ? at('2026-05-21T09:30') : start
    })),
    exports: [],
    changes: [],
    doubles: []
  };
}

function command(line: SampleLine, id: string): Command {
  const paper = line.receipt ? papers[line.receipt] : undefined;
  if (line.receipt && !paper) throw new Error(`No receipt ${line.receipt}`);
  const currency = line.currency ?? paper?.currency ?? sampleCompany.currency;
  const amount = paper ? paperTotal(paper) : readMoney(line.amount ?? '0', currency)!;
  return {
    type: 'save line',
    seen: 0,
    line: {
      id,
      date: paper?.date ?? line.day,
      shop: paper?.shop ?? line.shop ?? '',
      purpose: line.why,
      categoryId: line.category,
      currency,
      amount,
      splits: line.split
        ? line.split.map(([projectId, part]) => ({
            projectId,
            amount: readMoney(part, currency)!
          }))
        : [{ projectId: line.project, amount }],
      people: line.people ?? 1,
      nights: line.nights ?? 1,
      days: line.days ?? 0,
      fromPlace: line.from ?? '',
      toPlace: line.to ?? '',
      distanceTenths: line.miles ? readDistance(line.miles)! : 0,
      receiptId: line.receipt ?? null,
      statement: line.statement ?? '',
      reason: line.reason ?? ''
    }
  };
}

function build(): Book {
  let book = emptyBook();
  let count = 0;
  type Step = { when: number; who: string; make: () => Command };
  const steps: Step[] = [];
  const doing = (when: number, who: string, make: () => Command) =>
    steps.push({ when, who, make });

  sampleClaims.forEach((claim, c) => {
    const claimId = `claim-${c + 1}`;
    const ids = claim.lines.map((_, i) => `line-${c + 1}-${i + 1}`);
    const sent = claim.sent ? at(claim.sent) : sampleNow - 2 * hour;
    claim.lines.forEach((line, i) =>
      doing(sent - (ids.length - i) * 60_000, claim.who, () => command(line, ids[i]!))
    );
    for (const [who, when, body] of claim.notes ?? [])
      doing(at(when), who, () => ({
        type: 'comment',
        id: `note-${++count}`,
        claimId,
        lineId: null,
        body
      }));
    if (claim.state === 'draft') return;
    doing(sent, claim.who, () => ({ type: 'send', claimId, lineIds: ids }));
    if (claim.state === 'manager') return;

    const manager = samplePeople[claim.who]![2]!;
    const seen = (left: string[]) =>
      Object.fromEntries(
        book.expenses.filter((e) => left.includes(e.id)).map((e) => [e.id, e.rev])
      );
    const back = (by: 'manager' | 'books') =>
      claim.lines.flatMap((line, i) =>
        line.back?.by === by ? [{ id: ids[i]!, why: line.back.why }] : []
      );
    const sendBack = (when: number, who: string, by: 'manager' | 'books') => {
      for (const { id, why } of back(by))
        doing(when, who, () => ({
          type: 'send back',
          claimId,
          lineId: id,
          seen: book.expenses.find((e) => e.id === id)!.rev,
          reason: why
        }));
    };
    const first = sent + 16 * hour + c * 60_000;
    sendBack(first - 60_000, manager, 'manager');
    let left = ids.filter((id) => !back('manager').some((b) => b.id === id));
    doing(first, manager, () => ({ type: 'approve', claimId, seen: seen(left) }));
    if (claim.state === 'owner') return;
    // Claims over the limit wait for the owner in between.
    doing(first + 7 * hour, 'dee', () => {
      const waiting = book.expenses.filter(
        (e) => e.claimId === claimId && e.step === 'owner'
      );
      return { type: 'approve', claimId, seen: seen(waiting.map((e) => e.id)) };
    });
    const books = first + 30 * hour;
    sendBack(books, 'inez', 'books');
    if (claim.state === 'books') return;
    left = left.filter((id) => !back('books').some((b) => b.id === id));
    doing(books + 60_000, 'inez', () => ({ type: 'approve', claimId, seen: seen(left) }));
  });

  Object.entries(sampleBatches).forEach(([name, [when, paidOn]], i) => {
    const exportId = `batch-${i + 1}`;
    const lineIds = sampleClaims.flatMap((claim, c) =>
      claim.state === name ? claim.lines.map((_, l) => `line-${c + 1}-${l + 1}`) : []
    );
    doing(at(when), 'inez', () => ({ type: 'collect', exportId, lineIds }));
    if (i < 3) doing(at(when) + 5 * 60_000, 'inez', () => ({ type: 'export', exportId }));
    if (paidOn)
      doing(at(`${paidOn}T10:30`), 'inez', () => ({ type: 'mark paid', exportId, paidOn }));
  });

  steps.sort((a, b) => a.when - b.when);
  for (const step of steps) {
    const next = step.make();
    if (next.type === 'approve' && !Object.keys(next.seen).length) continue;
    if (next.type === 'save line' && next.line.receiptId) {
      // A photo belongs to whoever took it first.
      const { receiptId } = next.line;
      book = {
        ...book,
        receipts: book.receipts.map((r) =>
          r.id === receiptId ? { ...r, memberId: step.who } : r
        )
      };
    }
    const me = book.members.find((m) => m.id === step.who)!;
    book = applyPlan(book, plan(book, me, next, step.when, () => `s${++count}`));
  }
  return book;
}

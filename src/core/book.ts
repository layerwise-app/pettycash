import { dayAt, monthOf } from './dates';
import { add } from './money';
import type {
  Book,
  Claim,
  Double,
  Expense,
  Member,
  Rate,
  Sheet,
  Step
} from './types';

export const sheetOf = (step: Step): Sheet =>
  step === 'manager' || step === 'owner'
    ? 'yellow'
    : step === 'books' ||
        step === 'cleared' ||
        step === 'batched' ||
        step === 'paid'
      ? 'pink'
      : 'white';

export const isSent = (line: Expense) =>
  line.step !== 'draft' && line.step !== 'returned' && line.step !== 'void';

/** A manager said yes, and nothing has changed since. */
export const isApproved = (line: Expense) =>
  isSent(line) && line.step !== 'manager';

export const isLocked = (line: Expense) =>
  line.step === 'paid' || line.step === 'batched' || line.step === 'void';

export const memberOf = (book: Pick<Book, 'members'>, id: string | null) =>
  book.members.find((m) => m.id === id);

export const nameOf = (book: Pick<Book, 'members'>, id: string | null) =>
  memberOf(book, id)?.name ?? 'Someone who left';

export const firstName = (name: string) => name.split(' ')[0] ?? name;

export const todayIn = (book: Pick<Book, 'company'>, now: number) =>
  dayAt(now, book.company.timeZone);

const leads = (member: Member | undefined): member is Member =>
  !!member?.active && (member.role === 'manager' || member.role === 'owner');

export const isAway = (member: Member, today: string) =>
  !!member.awayUntil && member.awayUntil >= today;

/** Whose pile a claimant's lines go to first, before anyone stands in. */
export function managerFor(
  book: Pick<Book, 'members'>,
  claimantId: string
): Member | undefined {
  const claimant = memberOf(book, claimantId);
  const manager = memberOf(book, claimant?.managerId ?? null);
  if (leads(manager) && manager.id !== claimantId) return manager;
  const owner = book.members.find(
    (m) => m.active && m.role === 'owner' && m.id !== claimantId
  );
  if (owner) return owner;
  // The only owner's own claim: any manager can say yes, the owner can't.
  if (claimant?.role === 'owner')
    return book.members.find((m) => leads(m) && m.id !== claimantId);
  return undefined;
}

/**
 * Who has a line now. The claimant is never in this list, at any step and in
 * any role: every decision goes through here.
 */
export function holdersOf(
  book: Pick<Book, 'members'>,
  line: Pick<Expense, 'memberId' | 'step'>,
  today: string
): Member[] {
  const others = book.members.filter((m) => m.active && m.id !== line.memberId);
  if (line.step === 'manager') {
    const manager = managerFor(book, line.memberId);
    if (!manager) return [];
    if (isAway(manager, today)) {
      const standIn = memberOf(book, manager.standInId);
      if (leads(standIn) && standIn.id !== line.memberId) return [standIn];
      const owner = others.find(
        (m) => m.role === 'owner' && m.id !== manager.id && !isAway(m, today)
      );
      if (owner && manager.standInId === line.memberId) return [owner];
    }
    return [manager];
  }
  if (line.step === 'owner') return others.filter((m) => m.role === 'owner');
  if (line.step === 'books' || line.step === 'cleared') {
    const keepers = others.filter((m) => m.role === 'bookkeeper');
    return keepers.length ? keepers : others.filter((m) => m.role === 'owner');
  }
  return [];
}

/** May this person decide on this line at the step it is on? */
export function canDecide(
  book: Pick<Book, 'members'>,
  member: Member,
  line: Pick<Expense, 'memberId' | 'step'>,
  today: string
): boolean {
  if (!member.active || member.id === line.memberId) return false;
  if (line.step === 'manager')
    return (
      member.role === 'owner' ||
      (leads(member) &&
        (managerFor(book, line.memberId)?.id === member.id ||
          holdersOf(book, line, today).some((m) => m.id === member.id)))
    );
  if (line.step === 'owner') return member.role === 'owner';
  if (line.step === 'books')
    return member.role === 'bookkeeper' || member.role === 'owner';
  return false;
}

export const keepsBooks = (member: Member) =>
  member.active && (member.role === 'bookkeeper' || member.role === 'owner');

/** Role check for reading 1 line, its receipt, and its notes. */
export function canSee(
  book: Pick<Book, 'members'>,
  member: Member,
  line: Pick<Expense, 'memberId' | 'step'>,
  today: string
): boolean {
  if (!member.active) return false;
  if (line.memberId === member.id) return true;
  // What someone hasn't sent yet is theirs alone, also from the owner.
  if (line.step === 'draft') return false;
  if (member.role === 'owner') return true;
  if (member.role === 'bookkeeper')
    return (
      line.step === 'owner' || sheetOf(line.step) === 'pink'
    );
  if (member.role !== 'manager') return false;
  const claimant = memberOf(book, line.memberId);
  return (
    claimant?.managerId === member.id ||
    managerFor(book, line.memberId)?.id === member.id ||
    holdersOf(book, line, today).some((m) => m.id === member.id)
  );
}

const factsOf = (line: Expense) =>
  [
    // 2 people can both drive the same road or both be away the same day.
    line.distanceTenths || line.days ? line.memberId : '',
    line.amount,
    line.currency,
    line.date,
    line.shop.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  ].join('|');

/** Pairs with the same amount, date, and shop, or the same file. */
export function findDoubles(
  book: Pick<Book, 'expenses' | 'receipts'>
): { a: Expense; b: Expense; why: Double['why'] }[] {
  const hashes = new Map(book.receipts.map((r) => [r.id, r.hash]));
  const groups = new Map<string, Expense[]>();
  for (const line of book.expenses) {
    if (line.step === 'void' || line.correctsId) continue;
    const keys = [`facts|${factsOf(line)}`];
    const hash = line.receiptId && hashes.get(line.receiptId);
    if (hash) keys.push(`file|${hash}`);
    for (const key of keys) {
      const group = groups.get(key);
      if (group) group.push(line);
      else groups.set(key, [line]);
    }
  }
  const found = new Map<string, { a: Expense; b: Expense; why: Double['why'] }>();
  for (const [key, group] of groups) {
    for (let i = 0; i < group.length; i++)
      for (let j = i + 1; j < group.length; j++) {
        const [a, b] = [group[i]!, group[j]!];
        if (a.shareGroup && a.shareGroup === b.shareGroup) continue;
        const why = key.startsWith('file') ? 'file' : 'facts';
        const id = [a.id, b.id].sort().join('|');
        if (!found.has(id) || why === 'file') found.set(id, { a, b, why });
      }
  }
  return [...found.values()];
}

/** The part of a company's book that 1 member may read. */
export function visibleBook(full: Book, me: Member, now: number): Book {
  const today = todayIn(full, now);
  const expenses = full.expenses.filter((line) => canSee(full, me, line, today));
  const seen = new Set(expenses.map((e) => e.id));
  const claimIds = new Set(expenses.map((e) => e.claimId));
  const receiptIds = new Set(expenses.map((e) => e.receiptId));
  const exportIds = new Set(expenses.map((e) => e.exportId));
  const books = keepsBooks(me);
  const owner = me.active && me.role === 'owner';

  const doubles = findDoubles(full).flatMap(({ a, b, why }) =>
    [
      [a, b],
      [b, a]
    ].flatMap(([line, other]): Double[] => {
      if (!line || !other || !seen.has(line.id)) return [];
      // A coworker's unsent draft stays private, also as a hint.
      const open = seen.has(other.id);
      if (!open && !isSent(other)) return [];
      return [
        {
          lineId: line.id,
          otherId: open ? other.id : '',
          why,
          open,
          // An employee learns that a line exists, not whose it is.
          who:
            open || me.role !== 'employee'
              ? nameOf(full, other.memberId)
              : 'A coworker',
          date: other.date,
          shop: other.shop,
          amount: other.amount,
          currency: other.currency
        }
      ];
    })
  );

  return {
    company: full.company,
    members: full.members.map((m) =>
      owner || m.id === me.id ? m : { ...m, email: '', userId: null }
    ),
    projects: full.projects,
    categories: full.categories,
    rules: full.rules,
    claims: full.claims.filter((c) => claimIds.has(c.id)),
    expenses,
    receipts: full.receipts.filter(
      (r) => receiptIds.has(r.id) || r.memberId === me.id
    ),
    approvals: full.approvals.filter((a) => seen.has(a.expenseId)),
    comments: full.comments.filter((c) =>
      c.expenseId ? seen.has(c.expenseId) : claimIds.has(c.claimId)
    ),
    rates: full.rates,
    exports: full.exports.filter((e) => books || exportIds.has(e.id)),
    changes: full.changes.filter((c) =>
      c.expenseId ? seen.has(c.expenseId) : owner
    ),
    doubles
  };
}

export const linesOf = (book: Pick<Book, 'expenses'>, claimId: string) =>
  book.expenses.filter((e) => e.claimId === claimId && e.step !== 'void');

export const homeTotal = (lines: Expense[]) =>
  add(lines.map((line) => line.homeAmount ?? 0));

/** Where a claim is: with whoever has the line that is furthest behind. */
const order: Step[] = [
  'returned',
  'manager',
  'owner',
  'books',
  'cleared',
  'batched',
  'paid'
];
export function claimStep(lines: Expense[]): Step {
  const steps = lines.map((line) => order.indexOf(line.step));
  return order[Math.min(...steps.filter((i) => i >= 0))] ?? 'void';
}

/** A claim leaves its sheet when the last line there does. */
export function mainStep(lines: Expense[]): Step {
  const sent = lines.filter((line) => line.step !== 'returned');
  return claimStep(sent.length ? sent : lines);
}

/** The claims with something for this person to decide, oldest first. */
export function pileOf(
  book: Book,
  me: Member,
  now: number,
  steps: Step[] = ['manager', 'owner']
): { claim: Claim; lines: Expense[]; since: number }[] {
  const today = todayIn(book, now);
  const byClaim = new Map<string, Expense[]>();
  for (const line of book.expenses) {
    if (!line.claimId || !steps.includes(line.step)) continue;
    if (!holdersOf(book, line, today).some((m) => m.id === me.id)) continue;
    const lines = byClaim.get(line.claimId);
    if (lines) lines.push(line);
    else byClaim.set(line.claimId, [line]);
  }
  return book.claims
    .flatMap((claim) => {
      const lines = byClaim.get(claim.id);
      if (!lines) return [];
      const start = Math.min(...lines.map((line) => line.stepSince));
      return [{ claim, lines, since: start }];
    })
    .sort((a, b) => a.since - b.since || a.claim.no - b.claim.no);
}

/** The rate in force: that month for money, the latest start for the rest. */
export function rateFor(
  rates: Rate[],
  kind: Rate['kind'],
  code: string,
  day: string
): Rate | undefined {
  const fitting = rates.filter(
    (r) =>
      r.kind === kind &&
      r.code === code &&
      (kind === 'currency' ? monthOf(r.from) === monthOf(day) : r.from <= day)
  );
  return fitting.sort(
    (a, b) => b.from.localeCompare(a.from) || b.at - a.at
  )[0];
}

export function exportStatusOf(book: Pick<Book, 'exports'>, line: Expense) {
  return book.exports.find((e) => e.id === line.exportId)?.status ?? null;
}

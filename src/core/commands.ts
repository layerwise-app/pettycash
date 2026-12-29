import {
  canDecide,
  canSee,
  exportStatusOf,
  firstName,
  holdersOf,
  isLocked,
  isSent,
  keepsBooks,
  linesOf,
  managerFor,
  memberOf,
  nameOf,
  rateFor,
  todayIn
} from './book';
import { clockAt, daysBetween, isDay, longDay, longMonth, shortDay } from './dates';
import {
  add,
  allocate,
  convert,
  isCurrency,
  MAX_AMOUNT,
  money,
  perUnit,
  rateText
} from './money';
import { checkRules } from './rules';
import { cleanLine, cleanText, plural } from './text';
import type {
  Approval,
  Book,
  Category,
  Change,
  Expense,
  Facts,
  Flag,
  Member,
  Project,
  Rate,
  Role,
  Rule,
  RuleKind,
  Split,
  Tables
} from './types';
import { petty } from '~/petty.config';

/** What a person types for 1 line. The server works out the rest. */
export type LineInput = {
  id: string;
  date: string;
  shop: string;
  purpose: string;
  categoryId: string;
  currency: string;
  amount: number;
  splits: Split[];
  people: number;
  nights: number;
  days: number;
  fromPlace: string;
  toPlace: string;
  distanceTenths: number;
  receiptId: string | null;
  statement: string;
  reason: string;
  /** Coworkers who paid part of this receipt themselves. */
  shares?: { lineId: string; memberId: string; amount: number }[];
};

export type Command =
  | { type: 'save line'; line: LineInput; seen?: number; again?: boolean }
  | { type: 'remove line'; lineId: string }
  | { type: 'send'; claimId: string; lineIds: string[] }
  | { type: 'send again'; lineId: string }
  | { type: 'approve'; claimId: string; seen: Record<string, number> }
  | {
      type: 'send back';
      claimId: string;
      lineId: string;
      seen: number;
      reason: string;
    }
  | {
      type: 'comment';
      id: string;
      claimId: string;
      lineId: string | null;
      body: string;
    }
  | { type: 'set account'; lineIds: string[]; account: string }
  | { type: 'collect'; exportId: string; lineIds: string[] }
  | { type: 'uncollect'; lineId: string }
  | { type: 'export'; exportId: string }
  | { type: 'mark paid'; exportId: string; paidOn: string }
  | {
      type: 'correct';
      id: string;
      lineId: string;
      amount: number;
      reason: string;
    }
  | {
      type: 'set rate';
      id: string;
      kind: Rate['kind'];
      code: string;
      from: string;
      micros: number;
    }
  | {
      type: 'save rule';
      id: string;
      words: string;
      kind: RuleKind;
      categoryId: string | null;
      limit: number;
      active: boolean;
    }
  | {
      type: 'save category';
      id: string;
      name: string;
      account: string;
      asks: Category['asks'];
      active: boolean;
    }
  | { type: 'save project'; id: string; name: string; active: boolean }
  | {
      type: 'save company';
      name: string;
      ownerLimit: number;
      timeZone: string;
    }
  | {
      type: 'save member';
      memberId: string;
      role: Role;
      managerId: string | null;
      active: boolean;
    }
  | { type: 'hand over'; until: string | null; standInId: string | null }
  | { type: 'save columns'; columns: string[] };

export type Write = {
  [T in keyof Tables]: { table: T; op: 'insert' | 'update'; row: Tables[T] };
}[keyof Tables];

export type Notice =
  | { kind: 'arrived'; claimId: string; to: string[] }
  | { kind: 'returned'; lineId: string; reason: string }
  | { kind: 'paid'; exportId: string };

export type Plan = {
  writes: Write[];
  company?: Partial<Book['company']>;
  notices: Notice[];
  /** 1 sentence for the page: what just happened. */
  said: string;
  /** The same command arrived before. Nothing was written again. */
  repeated?: boolean;
};

/** A problem the person can read and act on. */
export class Refused extends Error {
  constructor(
    message: string,
    /** 'late': someone else decided first, or the line changed. */
    readonly code: 'no' | 'late' | 'role' | 'missing' = 'no'
  ) {
    super(message);
    this.name = 'Refused';
  }
}

const refuseRole = () =>
  new Refused('Your role doesn’t include this.', 'role');

/** Changing one of these after a yes sends the line back to the first step. */
const facts = [
  'amount',
  'currency',
  'date',
  'categoryId',
  'receiptId',
  'shop',
  'people',
  'nights',
  'days',
  'distanceTenths',
  'splits',
  'statement'
] as const;

const recorded = [
  ...facts,
  'purpose',
  'reason',
  'fromPlace',
  'toPlace',
  'homeAmount',
  'rateMicros'
] as const;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Works out what a command does. Reads the whole company's book, never writes,
 * and is the only place that decides: the server and the sample both use it.
 */
export function plan(
  book: Book,
  me: Member,
  command: Command,
  now: number,
  newId: () => string = () => crypto.randomUUID()
): Plan {
  if (!me.active || me.companyId !== book.company.id)
    throw new Refused('You’re no longer part of this company.', 'role');
  const { company } = book;
  const today = todayIn(book, now);
  const writes: Write[] = [];
  const notices: Notice[] = [];

  const note = (
    entity: string,
    entityId: string,
    seq: number,
    kind: string,
    before: Change['before'],
    after: Change['after'],
    expenseId: string | null = null
  ) =>
    writes.push({
      table: 'changes',
      op: 'insert',
      row: {
        id: newId(),
        companyId: company.id,
        entity,
        entityId,
        seq,
        expenseId,
        memberId: me.id,
        kind,
        before,
        after,
        at: now
      }
    });

  /**
   * Every write to a line takes the next number in its history. 2 people who
   * decide at once both ask for the same number, and the database gives it to
   * 1 of them.
   */
  const changeLine = (
    line: Expense,
    patch: Partial<Expense>,
    kind: string,
    before: Change['before'] = null,
    after: Change['after'] = null
  ): Expense => {
    const next = { ...line, ...patch, rev: line.rev + 1 };
    if (next.step !== line.step) next.stepSince = now;
    writes.push({ table: 'expenses', op: 'update', row: next });
    note('line', line.id, next.rev, kind, before, after, line.id);
    return next;
  };

  const setting = (
    entity: string,
    id: string,
    before: object | null,
    after: object
  ) =>
    note(
      entity,
      id,
      company.version + 1,
      before ? 'changed' : 'added',
      before as Change['before'],
      after as Change['after']
    );

  const findLine = (id: string) => {
    const line = book.expenses.find((e) => e.id === id);
    if (!line || line.step === 'void' || !canSee(book, me, line, today))
      throw new Refused('That line isn’t here anymore.', 'missing');
    return line;
  };
  const ownLine = (id: string) => {
    const line = findLine(id);
    if (line.memberId !== me.id) throw refuseRole();
    return line;
  };

  /** Converts at the rate for the line's own date and keeps that rate. */
  const priced = (line: Expense): Expense => {
    // A correction keeps the rate of the locked line it belongs to.
    if (line.correctsId) return line;
    const asks =
      book.categories.find((c) => c.id === line.categoryId)?.asks ?? null;
    if (asks === 'distance' || asks === 'days') {
      const kind = asks === 'distance' ? 'mileage' : 'allowance';
      const rate = rateFor(book.rates, kind, '', line.date);
      if (!rate)
        throw new Refused(
          `There is no ${kind} rate for ${longDay(line.date)} yet. Ask your bookkeeper to add it.`
        );
      const amount =
        asks === 'distance'
          ? perUnit(line.distanceTenths, rate.micros, company.currency)
          : perUnit(line.days * 10, rate.micros, company.currency);
      return {
        ...line,
        currency: company.currency,
        amount,
        homeAmount: amount,
        rateMicros: rate.micros,
        rateDate: rate.from,
        rateBy: rate.typedBy
      };
    }
    if (line.currency === company.currency)
      return {
        ...line,
        homeAmount: line.amount,
        rateMicros: null,
        rateDate: null,
        rateBy: null
      };
    const rate = rateFor(book.rates, 'currency', line.currency, line.date);
    return {
      ...line,
      homeAmount: rate
        ? convert(line.amount, line.currency, company.currency, rate.micros)
        : null,
      rateMicros: rate?.micros ?? null,
      rateDate: rate?.from ?? null,
      rateBy: rate?.typedBy ?? null
    };
  };

  const flagsFor = (line: Expense): Flag[] =>
    checkRules(line, book.rules, book.categories, company.currency, today);

  const mustHaveReasons = (line: Expense, flags: Flag[]) => {
    const unexplained = flags.filter(
      (flag) =>
        !line.reason &&
        !(
          line.statement &&
          book.rules.find((r) => r.id === flag.ruleId)?.kind === 'receipt over'
        )
    );
    if (unexplained[0])
      throw new Refused(
        `${line.shop || 'This line'}: ${unexplained[0].words} ${unexplained[0].was} Add a reason and it can go.`
      );
  };

  /** Above the owner's limit once every line that was sent is counted. */
  const needsOwner = (line: Expense, sent: Expense[]) => {
    if (line.ownerOk) return false;
    if (add(sent.map((l) => l.homeAmount ?? 0)) <= company.ownerLimit)
      return false;
    // The only owner can't approve their own claim, so there is nobody to ask.
    return holdersOf(book, { ...line, step: 'owner' }, today).length > 0;
  };

  const decideAt = (line: Expense, decision: Approval['decision'], text = '') => {
    const step = line.step as Approval['step'];
    const manager = managerFor(book, line.memberId);
    writes.push({
      table: 'approvals',
      op: 'insert',
      row: {
        id: newId(),
        companyId: company.id,
        claimId: line.claimId!,
        expenseId: line.id,
        memberId: me.id,
        forId:
          step === 'manager' && manager && manager.id !== me.id
            ? manager.id
            : null,
        step,
        decision,
        note: text,
        amount: line.amount,
        currency: line.currency,
        at: now
      }
    });
  };

  /** The second of 2 people gets told what the first one did. */
  const checkSeen = (line: Expense, seen: number | undefined) => {
    if (seen === undefined || line.rev === seen) return;
    const last = book.approvals
      .filter((a) => a.expenseId === line.id)
      .sort((a, b) => b.at - a.at)[0];
    const change = book.changes
      .filter((c) => c.expenseId === line.id)
      .sort((a, b) => b.seq - a.seq)[0];
    if (last && (!change || last.at >= change.at)) {
      const who = last.memberId === me.id ? 'You' : nameOf(book, last.memberId);
      const did = last.decision === 'approved' ? 'approved' : 'sent back';
      throw new Refused(
        `${who} already ${did} ${line.shop} at ${clockAt(last.at, company.timeZone)}. Nothing changed.`,
        'late'
      );
    }
    throw new Refused(
      `${change ? nameOf(book, change.memberId) : 'Someone'} changed ${line.shop} while you were looking. Read it again first.`,
      'late'
    );
  };

  const cleanSplits = (splits: Split[], amount: number): Split[] => {
    const known = new Set(book.projects.map((p) => p.id));
    const list = splits.map((s) => ({
      projectId: String(s.projectId),
      amount: s.amount
    }));
    if (!list.length || list.length > 12)
      throw new Refused('Pick the project this was for.');
    if (list.some((s) => !known.has(s.projectId)))
      throw new Refused('Pick a project from the list.');
    if (new Set(list.map((s) => s.projectId)).size !== list.length)
      throw new Refused('Each project can be in the split once.');
    if (list.length === 1) return [{ ...list[0]!, amount }];
    if (list.some((s) => !Number.isSafeInteger(s.amount) || s.amount <= 0))
      throw new Refused('Each part of the split needs an amount.');
    if (add(list.map((s) => s.amount)) !== amount)
      throw new Refused('The parts of the split have to add up to the total.');
    return list;
  };

  const whole = (value: unknown, min: number, max: number) =>
    Number.isSafeInteger(value) &&
    (value as number) >= min &&
    (value as number) <= max;

  switch (command.type) {
    case 'save line': {
      const input = command.line;
      const old = book.expenses.find((e) => e.id === input.id);
      if (old && old.memberId !== me.id)
        throw new Refused('That line isn’t here anymore.', 'missing');
      // A new line that is already here came twice, from a phone that was
      // offline and never heard that the first try arrived.
      if (old && command.seen === 0)
        return {
          writes,
          notices,
          repeated: true,
          said: `${old.shop} was already on your sheet.`
        };
      if (old?.step === 'void')
        throw new Refused('That line isn’t here anymore.', 'missing');
      if (old?.correctsId)
        throw new Refused(
          'A correction only carries a difference. Take it out and add a new one.'
        );
      if (old && isLocked(old))
        throw new Refused(
          'This line is in an exported batch and is locked. Add a correction instead.'
        );
      if (old) checkSeen(old, command.seen);
      if (!isDay(input.date)) throw new Refused('Add the date on the receipt.');
      if (daysBetween(today, input.date) > 1)
        throw new Refused('The date is in the future.');
      const category = book.categories.find((c) => c.id === input.categoryId);
      if (!category || (!category.active && old?.categoryId !== category.id))
        throw new Refused('Pick a category.');
      if (!isCurrency(input.currency)) throw new Refused('Pick a currency.');
      const counted = category.asks === 'distance' || category.asks === 'days';
      if (
        !counted &&
        !whole(input.amount, 1, MAX_AMOUNT)
      )
        throw new Refused('Type the amount on the receipt.');
      if (category.asks === 'distance' && !whole(input.distanceTenths, 1, 999_999))
        throw new Refused('Type the distance you drove.');
      if (category.asks === 'days' && !whole(input.days, 1, 60))
        throw new Refused('Type the number of days.');
      const shop =
        category.asks === 'distance'
          ? `${cleanLine(input.fromPlace, 40)} to ${cleanLine(input.toPlace, 40)}`
          : category.asks === 'days'
            ? category.name
            : cleanLine(input.shop, 80);
      if (
        !shop ||
        (category.asks === 'distance' &&
          (!cleanLine(input.fromPlace) || !cleanLine(input.toPlace)))
      )
        throw new Refused(
          category.asks === 'distance'
            ? 'Type where you started and where you went.'
            : 'Type the name of the shop.'
        );
      const purpose = cleanLine(input.purpose, 160);
      if (!purpose) throw new Refused('Say what it was for.');
      const receipt = input.receiptId
        ? book.receipts.find((r) => r.id === input.receiptId)
        : undefined;
      if (
        input.receiptId &&
        input.receiptId !== old?.receiptId &&
        receipt?.memberId !== me.id
      )
        throw new Refused('That receipt hasn’t arrived yet. Try again.', 'missing');

      const base: Expense = old ?? {
        id: input.id,
        companyId: company.id,
        memberId: me.id,
        claimId: null,
        date: input.date,
        shop,
        purpose,
        categoryId: category.id,
        currency: input.currency,
        amount: 0,
        homeAmount: null,
        rateMicros: null,
        rateDate: null,
        rateBy: null,
        splits: [],
        people: 1,
        nights: 1,
        days: 0,
        fromPlace: '',
        toPlace: '',
        distanceTenths: 0,
        receiptId: null,
        statement: '',
        reason: '',
        flags: [],
        shareGroup: null,
        correctsId: null,
        step: 'draft',
        stepSince: now,
        ownerOk: false,
        returnReason: '',
        returnedBy: null,
        account: category.account,
        exportId: null,
        rev: 0,
        createdAt: now
      };
      const line = priced({
        ...base,
        date: input.date,
        shop,
        purpose,
        categoryId: category.id,
        currency: input.currency,
        amount: input.amount,
        people: whole(input.people, 1, 200) ? input.people : 1,
        nights: whole(input.nights, 1, 90) ? input.nights : 1,
        days: category.asks === 'days' ? input.days : 0,
        fromPlace: category.asks === 'distance' ? cleanLine(input.fromPlace, 40) : '',
        toPlace: category.asks === 'distance' ? cleanLine(input.toPlace, 40) : '',
        distanceTenths: category.asks === 'distance' ? input.distanceTenths : 0,
        receiptId: input.receiptId,
        statement: input.receiptId ? '' : cleanText(input.statement, 300),
        reason: cleanText(input.reason, 300),
        account:
          category.id === base.categoryId ? base.account : category.account
      });

      // Coworkers who paid their own part get that part as their own draft.
      const shares = input.shares ?? [];
      if (shares.length) {
        if (old) throw new Refused('Split it between people when you first add it.');
        if (counted) throw new Refused('Mileage and allowances can’t be split between people.');
        const people = new Set(shares.map((s) => s.memberId));
        if (
          people.size !== shares.length ||
          people.has(me.id) ||
          shares.some(
            (s) =>
              !memberOf(book, s.memberId)?.active ||
              !whole(s.amount, 1, MAX_AMOUNT) ||
              book.expenses.some((e) => e.id === s.lineId)
          )
        )
          throw new Refused('Check who paid which part.');
        const mine = line.amount - add(shares.map((s) => s.amount));
        if (mine <= 0)
          throw new Refused('The parts of the others are more than the total.');
        const receiptTotal = line.amount;
        const original = cleanSplits(input.splits, receiptTotal);
        const weights = original.map((s) => s.amount);
        const partOf = (amount: number): Split[] =>
          allocate(amount, weights)
            .map((value, i) => ({
              projectId: original[i]!.projectId,
              amount: value
            }))
            .filter((s) => s.amount > 0);
        const group = newId();
        for (const share of shares) {
          const theirs = priced({
            ...line,
            id: share.lineId,
            memberId: share.memberId,
            amount: share.amount,
            splits: partOf(share.amount),
            people: 1,
            shareGroup: group,
            rev: 1
          });
          writes.push({
            table: 'expenses',
            op: 'insert',
            row: theirs
          });
          note('line', theirs.id, 1, 'shared', null, { amount: theirs.amount, from: me.name }, theirs.id);
        }
        const own = priced({
          ...line,
          amount: mine,
          splits: partOf(mine),
          people: Math.max(1, line.people - shares.length),
          shareGroup: group,
          rev: 1
        });
        writes.push({ table: 'expenses', op: 'insert', row: own });
        note('line', own.id, 1, 'added', null, { amount: own.amount, shop }, own.id);
        return {
          writes,
          notices,
          said: `Split ${plural(shares.length + 1, 'way')}. Your part is ${money(mine, own.currency)}.`
        };
      }

      line.splits = cleanSplits(input.splits, line.amount);

      if (!old) {
        writes.push({ table: 'expenses', op: 'insert', row: { ...line, rev: 1 } });
        note('line', line.id, 1, 'added', null, { amount: line.amount, shop }, line.id);
        return { writes, notices, said: `${shop} is on your sheet.` };
      }

      const changed = recorded.filter((key) => !same(old[key], line[key]));
      const again = command.again && old.step === 'returned';
      if (!changed.length && !again)
        return { writes, notices, said: 'Nothing changed.', repeated: true };
      const before = Object.fromEntries(changed.map((k) => [k, old[k]])) as Facts;
      const after = Object.fromEntries(changed.map((k) => [k, line[k]])) as Facts;

      if (old.step === 'draft') {
        changeLine(old, line, 'edited', before, after);
        return { writes, notices, said: `${shop} is saved.` };
      }
      const flags = flagsFor(line);
      if (old.step === 'returned' && !again) {
        changeLine(old, { ...line, flags }, 'edited', before, after);
        return { writes, notices, said: `${shop} is saved. It’s still with you.` };
      }
      mustHaveReasons(line, flags);
      const approved = old.step !== 'manager' && old.step !== 'returned';
      const material = facts.some((key) => changed.includes(key as never));
      if (approved && !material) {
        changeLine(old, { ...line, flags }, 'edited', before, after);
        return { writes, notices, said: `${shop} is saved. The approval stands.` };
      }
      changeLine(
        old,
        {
          ...line,
          flags,
          step: 'manager',
          ownerOk: false,
          returnReason: '',
          returnedBy: null
        },
        again ? 'sent again' : approved ? 'restarted' : 'edited',
        before,
        after
      );
      const to = holdersOf(book, { ...line, step: 'manager' }, today);
      if (approved || again)
        notices.push({
          kind: 'arrived',
          claimId: old.claimId!,
          to: to.map((m) => m.id)
        });
      const who = to[0] ? firstName(to[0].name) : 'a manager';
      return {
        writes,
        notices,
        said: again
          ? `${shop} is with ${who} again.`
          : approved
            ? `You changed an approved line, so ${shop} starts over with ${who}.`
            : `${shop} is saved. ${who} sees the new version.`
      };
    }

    case 'remove line': {
      const line = ownLine(command.lineId);
      if (line.step !== 'draft' && line.step !== 'returned')
        throw new Refused('Only a line on your white sheet can be taken out.');
      changeLine(line, { step: 'void' }, 'taken out', { step: line.step });
      return { writes, notices, said: `${line.shop} is off your sheet.` };
    }

    case 'send': {
      const existing = book.claims.find((c) => c.id === command.claimId);
      if (existing) {
        if (existing.memberId !== me.id) throw refuseRole();
        return {
          writes,
          notices,
          repeated: true,
          said: `Claim ${existing.no} was already sent.`
        };
      }
      const ids = [...new Set(command.lineIds)];
      if (!ids.length) throw new Refused('There is nothing on your sheet yet.');
      if (ids.length > petty.limits.linesPerClaim)
        throw new Refused(
          `A claim holds up to ${petty.limits.linesPerClaim} lines. Send these in 2 claims.`
        );
      const lines = ids.map(ownLine);
      const gone = lines.find((l) => l.step !== 'draft');
      if (gone) throw new Refused(`${gone.shop} was already sent.`, 'late');
      const manager = managerFor(book, me.id);
      const sent = lines.map((line) => {
        const now_ = priced(line);
        if (now_.splits.length === 1)
          now_.splits = [{ ...now_.splits[0]!, amount: now_.amount }];
        const flags = flagsFor(now_);
        mustHaveReasons(now_, flags);
        return changeLine(
          line,
          { ...now_, flags, step: 'manager', claimId: command.claimId },
          'sent',
          { step: 'draft' },
          { amount: now_.amount, homeAmount: now_.homeAmount }
        );
      });
      writes.unshift({
        table: 'claims',
        op: 'insert',
        row: {
          id: command.claimId,
          companyId: company.id,
          memberId: me.id,
          no: company.nextClaimNo,
          sentAt: now
        }
      });
      const to = holdersOf(book, sent[0]!, today);
      notices.push({
        kind: 'arrived',
        claimId: command.claimId,
        to: to.map((m) => m.id)
      });
      const standIn = manager && to[0] && to[0].id !== manager.id;
      return {
        writes,
        notices,
        company: { nextClaimNo: company.nextClaimNo + 1 },
        said: to[0]
          ? `Claim ${company.nextClaimNo} is with ${to[0].name}${standIn ? `, who stands in for ${firstName(manager.name)}` : ''}.`
          : `Claim ${company.nextClaimNo} is sent. Nobody can approve it yet: your company needs a manager or another owner.`
      };
    }

    case 'send again': {
      const line = ownLine(command.lineId);
      if (line.step !== 'returned')
        throw new Refused(`${line.shop} was already sent again.`, 'late');
      const fresh = priced(line);
      const flags = flagsFor(fresh);
      mustHaveReasons(fresh, flags);
      changeLine(
        line,
        {
          ...fresh,
          flags,
          step: 'manager',
          ownerOk: false,
          returnReason: '',
          returnedBy: null
        },
        'sent again'
      );
      const to = holdersOf(book, { ...line, step: 'manager' }, today);
      notices.push({
        kind: 'arrived',
        claimId: line.claimId!,
        to: to.map((m) => m.id)
      });
      return {
        writes,
        notices,
        said: `${line.shop} is with ${to[0]?.name ?? 'your company'} again.`
      };
    }

    case 'approve': {
      const all = linesOf(book, command.claimId);
      const ids = Object.keys(command.seen);
      if (!ids.length) throw new Refused('Pick at least 1 line.');
      const lines = ids.map((id) => {
        const line = all.find((l) => l.id === id);
        if (!line) throw new Refused('That line isn’t here anymore.', 'missing');
        return line;
      });
      for (const line of lines) {
        if (line.memberId === me.id)
          throw new Refused('Nobody approves their own claim, in any role.', 'role');
        checkSeen(line, command.seen[line.id]);
        if (!canDecide(book, me, line, today)) throw refuseRole();
      }
      // Lines that are back with their owner don't count toward the limit yet.
      const sent = all.filter(isSent);
      const went = { owner: 0, books: 0, cleared: 0 };
      for (const line of lines) {
        decideAt(line, 'approved');
        if (line.step === 'books') {
          const fresh = line.homeAmount === null ? priced(line) : line;
          if (fresh.homeAmount === null)
            throw new Refused(
              `${line.shop} is in ${line.currency}, and ${longMonth(line.date)} has no rate yet. Add the rate first.`
            );
          const counted = sent.map((l) => (l.id === line.id ? fresh : l));
          if (me.role !== 'owner' && needsOwner(fresh, counted)) {
            changeLine(line, { ...fresh, step: 'owner' }, 'over the limit');
            went.owner++;
          } else {
            changeLine(line, { ...fresh, step: 'cleared' }, 'cleared');
            went.cleared++;
          }
          continue;
        }
        const ownerOk = line.ownerOk || me.role === 'owner';
        const next = needsOwner({ ...line, ownerOk }, sent) ? 'owner' : 'books';
        changeLine(line, { step: next, ownerOk }, 'approved');
        went[next]++;
      }
      const claim = book.claims.find((c) => c.id === command.claimId)!;
      const what =
        lines.length === all.length
          ? `Claim ${claim.no}`
          : `${plural(lines.length, 'line')} of claim ${claim.no}`;
      const verb = lines.length === all.length || lines.length === 1 ? 'is' : 'are';
      return {
        writes,
        notices,
        said: went.owner
          ? `${what} ${verb} over ${money(company.ownerLimit, company.currency, true)}, so the owner sees it next.`
          : went.cleared
            ? `${what} ${verb} checked and ready for a batch.`
            : `${what} ${verb} with the bookkeeper.`
      };
    }

    case 'send back': {
      const line = findLine(command.lineId);
      if (line.claimId !== command.claimId)
        throw new Refused('That line isn’t here anymore.', 'missing');
      if (line.memberId === me.id)
        throw new Refused('Nobody decides on their own claim, in any role.', 'role');
      checkSeen(line, command.seen);
      const cleared =
        line.step === 'cleared' && keepsBooks(me) && line.memberId !== me.id;
      if (!cleared && !canDecide(book, me, line, today)) throw refuseRole();
      const reason = cleanText(command.reason, 300);
      if (!reason) throw new Refused('Write 1 sentence about what to fix.');
      decideAt(
        cleared ? { ...line, step: 'books' } : line,
        'returned',
        reason
      );
      changeLine(
        line,
        {
          step: 'returned',
          ownerOk: false,
          returnReason: reason,
          returnedBy: me.id
        },
        'sent back',
        { step: line.step },
        { reason }
      );
      notices.push({ kind: 'returned', lineId: line.id, reason });
      return {
        writes,
        notices,
        said: `${line.shop} is back with ${firstName(nameOf(book, line.memberId))}. The rest of the claim goes on.`
      };
    }

    case 'comment': {
      if (book.comments.some((c) => c.id === command.id))
        return { writes, notices, said: 'Your note was already saved.', repeated: true };
      const body = cleanText(command.body, 500);
      if (!body) throw new Refused('Write something first.');
      if (
        !linesOf(book, command.claimId).some((l) => canSee(book, me, l, today))
      )
        throw new Refused('That claim isn’t here anymore.', 'missing');
      if (
        command.lineId &&
        findLine(command.lineId).claimId !== command.claimId
      )
        throw new Refused('That line isn’t here anymore.', 'missing');
      writes.push({
        table: 'comments',
        op: 'insert',
        row: {
          id: command.id,
          companyId: company.id,
          claimId: command.claimId,
          expenseId: command.lineId,
          memberId: me.id,
          body,
          at: now
        }
      });
      return { writes, notices, said: 'Your note is on the claim.' };
    }

    case 'set account': {
      if (!keepsBooks(me)) throw refuseRole();
      const account = cleanLine(command.account, 24);
      if (!account) throw new Refused('Type an account code.');
      for (const line of command.lineIds.map(findLine)) {
        if (isLocked(line) && exportStatusOf(book, line) !== 'open')
          throw new Refused('This line is in an exported batch and is locked.');
        if (!isSent(line) || line.step === 'manager') throw refuseRole();
        if (line.account !== account)
          changeLine(line, { account }, 'account', { account: line.account }, { account });
      }
      return { writes, notices, said: `The account code is ${account}.` };
    }

    case 'collect': {
      if (!keepsBooks(me)) throw refuseRole();
      const existing = book.exports.find((e) => e.id === command.exportId);
      if (existing && existing.status !== 'open')
        throw new Refused(`Batch ${existing.no} is exported and locked.`);
      if (!existing && book.exports.some((e) => e.status === 'open'))
        throw new Refused('There is already an open batch. Add the lines to that one.', 'late');
      const lines = command.lineIds.map(findLine);
      if (!lines.length) throw new Refused('Pick at least 1 line.');
      for (const line of lines) {
        if (line.step !== 'cleared')
          throw new Refused(`${line.shop} isn’t ready for a batch.`, 'late');
        changeLine(line, { step: 'batched', exportId: command.exportId }, 'collected');
      }
      const no = existing?.no ?? company.nextExportNo;
      if (existing) {
        const next = { ...existing, rev: existing.rev + 1 };
        writes.push({ table: 'exports', op: 'update', row: next });
        note('batch', existing.id, next.rev, 'collected', null, { lines: lines.length });
      } else {
        writes.push({
          table: 'exports',
          op: 'insert',
          row: {
            id: command.exportId,
            companyId: company.id,
            no,
            status: 'open',
            createdBy: me.id,
            createdAt: now,
            exportedAt: null,
            paidOn: null,
            paidBy: null,
            rev: 1
          }
        });
        note('batch', command.exportId, 1, 'opened', null, { lines: lines.length });
      }
      return {
        writes,
        notices,
        company: existing ? undefined : { nextExportNo: no + 1 },
        said: `${plural(lines.length, 'line')} added to batch ${no}.`
      };
    }

    case 'uncollect': {
      if (!keepsBooks(me)) throw refuseRole();
      const line = findLine(command.lineId);
      if (line.step !== 'batched' || exportStatusOf(book, line) !== 'open')
        throw new Refused('This batch is exported and locked.');
      const batch = book.exports.find((e) => e.id === line.exportId)!;
      const next = { ...batch, rev: batch.rev + 1 };
      writes.push({ table: 'exports', op: 'update', row: next });
      note('batch', batch.id, next.rev, 'took out', null, { line: line.id });
      changeLine(line, { step: 'cleared', exportId: null }, 'uncollected');
      return { writes, notices, said: `${line.shop} is out of the batch.` };
    }

    case 'export': {
      if (!keepsBooks(me)) throw refuseRole();
      const batch = book.exports.find((e) => e.id === command.exportId);
      if (!batch) throw new Refused('That batch isn’t here anymore.', 'missing');
      if (batch.status !== 'open')
        return { writes, notices, repeated: true, said: `Batch ${batch.no} is already exported.` };
      if (!book.expenses.some((e) => e.exportId === batch.id))
        throw new Refused('This batch is empty.');
      const next = {
        ...batch,
        status: 'exported' as const,
        exportedAt: now,
        rev: batch.rev + 1
      };
      writes.push({ table: 'exports', op: 'update', row: next });
      note('batch', batch.id, next.rev, 'exported', { status: 'open' }, { status: 'exported' });
      return {
        writes,
        notices,
        said: `Batch ${batch.no} is exported and locked. Later corrections become new lines.`
      };
    }

    case 'mark paid': {
      if (!keepsBooks(me)) throw refuseRole();
      const batch = book.exports.find((e) => e.id === command.exportId);
      if (!batch) throw new Refused('That batch isn’t here anymore.', 'missing');
      if (batch.status === 'open')
        throw new Refused('Export the batch before you mark it paid.');
      if (batch.status === 'paid')
        throw new Refused(
          `${nameOf(book, batch.paidBy)} already marked batch ${batch.no} paid on ${longDay(batch.paidOn!)}.`,
          'late'
        );
      if (!isDay(command.paidOn) || command.paidOn > today)
        throw new Refused('Pick the day you paid it, today or earlier.');
      const next = {
        ...batch,
        status: 'paid' as const,
        paidOn: command.paidOn,
        paidBy: me.id,
        rev: batch.rev + 1
      };
      writes.push({ table: 'exports', op: 'update', row: next });
      note('batch', batch.id, next.rev, 'paid', { status: 'exported' }, { paidOn: command.paidOn });
      for (const line of book.expenses.filter((e) => e.exportId === batch.id))
        changeLine(line, { step: 'paid' }, 'paid', null, { paidOn: command.paidOn });
      notices.push({ kind: 'paid', exportId: batch.id });
      return {
        writes,
        notices,
        said: `Batch ${batch.no} is marked paid on ${longDay(command.paidOn)}. Petty Cash didn’t move any money.`
      };
    }

    case 'correct': {
      const line = findLine(command.lineId);
      if (line.memberId !== me.id && !keepsBooks(me)) throw refuseRole();
      if (book.expenses.some((e) => e.id === command.id))
        return { writes, notices, said: 'The correction was already added.', repeated: true };
      if (line.step !== 'paid' && exportStatusOf(book, line) !== 'exported')
        throw new Refused('This line isn’t locked yet, so change the line itself.');
      if (line.correctsId)
        throw new Refused('Correct the original line, not a correction.');
      if (!whole(command.amount, 0, MAX_AMOUNT))
        throw new Refused('Type what the amount should have been.');
      const reason = cleanText(command.reason, 300);
      if (!reason) throw new Refused('Say what was wrong.');
      const earlier = book.expenses.filter(
        (e) => e.correctsId === line.id && e.step !== 'void'
      );
      const stands = line.amount + add(earlier.map((e) => e.amount));
      const difference = command.amount - stands;
      if (!difference) throw new Refused('That is the amount already on the books.');
      const homeAmount =
        line.rateMicros && line.currency !== company.currency
          ? convert(difference, line.currency, company.currency, line.rateMicros)
          : difference;
      const parts = allocate(
        difference,
        line.splits.map((s) => Math.abs(s.amount))
      );
      const row: Expense = {
        ...line,
        id: command.id,
        claimId: null,
        amount: difference,
        homeAmount,
        splits: line.splits
          .map((s, i) => ({ projectId: s.projectId, amount: parts[i]! }))
          .filter((s) => s.amount),
        purpose: `Correction: ${line.purpose}`.slice(0, 160),
        reason,
        statement: '',
        flags: [],
        shareGroup: null,
        correctsId: line.id,
        step: 'draft',
        stepSince: now,
        ownerOk: false,
        exportId: null,
        returnReason: '',
        returnedBy: null,
        rev: 1,
        createdAt: now
      };
      writes.push({ table: 'expenses', op: 'insert', row });
      note('line', row.id, 1, 'correction', { amount: stands }, { amount: command.amount }, row.id);
      const whose =
        line.memberId === me.id
          ? 'your'
          : `${firstName(nameOf(book, line.memberId))}’s`;
      return {
        writes,
        notices,
        said: `A correction of ${money(difference, line.currency)} is on ${whose} white sheet. The locked line stays as it was.`
      };
    }

    case 'set rate': {
      if (!keepsBooks(me)) throw refuseRole();
      if (!isDay(command.from)) throw new Refused('Pick a date.');
      if (!whole(command.micros, 1, 1_000_000_000_000))
        throw new Refused('Type a rate above 0, like 0.7312.');
      if (
        command.kind === 'currency' &&
        (!isCurrency(command.code) || command.code === company.currency)
      )
        throw new Refused('Pick another currency.');
      if (book.rates.some((r) => r.id === command.id))
        return { writes, notices, said: 'That rate is already saved.', repeated: true };
      const from =
        command.kind === 'currency' ? `${command.from.slice(0, 7)}-01` : command.from;
      const code = command.kind === 'currency' ? command.code : '';
      const before = rateFor(book.rates, command.kind, code, from);
      const rate: Rate = {
        id: command.id,
        companyId: company.id,
        kind: command.kind,
        code,
        from,
        micros: command.micros,
        typedBy: me.id,
        at: now
      };
      writes.push({ table: 'rates', op: 'insert', row: rate });
      setting('rate', rate.id, before ? { micros: before.micros } : null, {
        kind: rate.kind,
        code,
        from,
        micros: rate.micros
      });
      // Lines nobody has cleared take the new rate. The rest keep theirs.
      let filled = 0;
      if (command.kind === 'currency')
        for (const line of book.expenses) {
          if (
            line.currency !== code ||
            line.correctsId ||
            line.date.slice(0, 7) !== from.slice(0, 7) ||
            !['draft', 'returned', 'manager', 'owner', 'books'].includes(line.step)
          )
            continue;
          changeLine(
            line,
            {
              homeAmount: convert(line.amount, code, company.currency, rate.micros),
              rateMicros: rate.micros,
              rateDate: from,
              rateBy: me.id
            },
            'rate',
            { homeAmount: line.homeAmount, rateMicros: line.rateMicros },
            { rateMicros: rate.micros }
          );
          filled++;
        }
      return {
        writes,
        notices,
        said:
          command.kind === 'currency'
            ? `${code} for ${longMonth(from)} is ${rateText(rate.micros)}.${filled ? ` ${plural(filled, 'open line')} now ${filled === 1 ? 'uses' : 'use'} it.` : ''}`
            : `The new ${command.kind} rate starts ${longDay(from)}. Earlier dates keep the old one.`
      };
    }

    case 'save rule': {
      if (me.role !== 'owner') throw refuseRole();
      const old = book.rules.find((r) => r.id === command.id);
      const words = cleanLine(command.words, 160);
      if (!words) throw new Refused('Write the rule the way you’d say it.');
      if (!['per person', 'per night', 'per line', 'receipt over', 'days'].includes(command.kind))
        throw new Refused('Pick how the rule is checked.');
      if (!whole(command.limit, 0, MAX_AMOUNT)) throw new Refused('Type a limit.');
      if (command.categoryId && !book.categories.some((c) => c.id === command.categoryId))
        throw new Refused('Pick a category.');
      const row: Rule = {
        id: command.id,
        companyId: company.id,
        words,
        kind: command.kind,
        categoryId: command.categoryId,
        limit: command.limit,
        active: !!command.active,
        sort: old?.sort ?? book.rules.length
      };
      writes.push({ table: 'rules', op: old ? 'update' : 'insert', row });
      setting('rule', row.id, old ?? null, row);
      return { writes, notices, said: 'The rule is saved. Lines sent before keep the old one.' };
    }

    case 'save category': {
      if (me.role !== 'owner') throw refuseRole();
      const old = book.categories.find((c) => c.id === command.id);
      const name = cleanLine(command.name, 60);
      if (!name) throw new Refused('Type a name for the category.');
      const row: Category = {
        id: command.id,
        companyId: company.id,
        name,
        account: cleanLine(command.account, 24),
        // What it asks for decides how old lines were counted, so it stays.
        asks: old
          ? old.asks
          : ['people', 'nights', 'distance', 'days'].includes(command.asks ?? '')
            ? command.asks
            : null,
        active: !!command.active,
        sort: old?.sort ?? book.categories.length
      };
      writes.push({ table: 'categories', op: old ? 'update' : 'insert', row });
      setting('category', row.id, old ?? null, row);
      return { writes, notices, said: `${name} is saved.` };
    }

    case 'save project': {
      if (me.role !== 'owner' && me.role !== 'manager' && me.role !== 'bookkeeper')
        throw refuseRole();
      const old = book.projects.find((p) => p.id === command.id);
      const name = cleanLine(command.name, 60);
      if (!name) throw new Refused('Type a name for the project.');
      const row: Project = {
        id: command.id,
        companyId: company.id,
        name,
        active: !!command.active,
        sort: old?.sort ?? book.projects.length
      };
      writes.push({ table: 'projects', op: old ? 'update' : 'insert', row });
      setting('project', row.id, old ?? null, row);
      return { writes, notices, said: `${name} is saved.` };
    }

    case 'save company': {
      if (me.role !== 'owner') throw refuseRole();
      const name = cleanLine(command.name, 80);
      if (!name) throw new Refused('Type the name of your company.');
      if (!whole(command.ownerLimit, 0, MAX_AMOUNT))
        throw new Refused('Type the amount above which you want to see a claim.');
      const next = { name, ownerLimit: command.ownerLimit, timeZone: command.timeZone };
      try {
        clockAt(now, next.timeZone);
      } catch {
        throw new Refused('Pick a time zone from the list.');
      }
      setting(
        'company',
        company.id,
        { name: company.name, ownerLimit: company.ownerLimit, timeZone: company.timeZone },
        next
      );
      return { writes, notices, company: next, said: 'The company settings are saved.' };
    }

    case 'save member': {
      if (me.role !== 'owner') throw refuseRole();
      const old = memberOf(book, command.memberId);
      if (!old) throw new Refused('That person isn’t here anymore.', 'missing');
      if (!['employee', 'manager', 'bookkeeper', 'owner'].includes(command.role))
        throw new Refused('Pick a role.');
      const active = !!command.active;
      if (
        old.role === 'owner' &&
        old.active &&
        (command.role !== 'owner' || !active) &&
        !book.members.some((m) => m.id !== old.id && m.active && m.role === 'owner')
      )
        throw new Refused('A company needs at least 1 owner. Make someone else an owner first.');
      if (command.managerId) {
        const manager = memberOf(book, command.managerId);
        if (command.managerId === old.id)
          throw new Refused('Nobody can be their own manager.');
        if (!manager?.active || (manager.role !== 'manager' && manager.role !== 'owner'))
          throw new Refused('Pick a manager or an owner.');
      }
      const row: Member = {
        ...old,
        role: command.role,
        managerId: command.managerId,
        active,
        // Someone who no longer leads has no pile to hand over.
        ...(command.role === 'manager' || command.role === 'owner'
          ? {}
          : { awayUntil: null, standInId: null })
      };
      writes.push({ table: 'members', op: 'update', row });
      setting(
        'member',
        old.id,
        { role: old.role, managerId: old.managerId, active: old.active },
        { role: row.role, managerId: row.managerId, active }
      );
      return { writes, notices, said: `${old.name} is saved.` };
    }

    case 'hand over': {
      if (me.role !== 'manager' && me.role !== 'owner') throw refuseRole();
      const { until, standInId } = command;
      if (until) {
        if (!isDay(until) || until < today)
          throw new Refused('Pick the last day you’re away.');
        const other = memberOf(book, standInId);
        if (
          !other?.active ||
          other.id === me.id ||
          (other.role !== 'manager' && other.role !== 'owner')
        )
          throw new Refused('Pick a manager or an owner to stand in for you.');
      }
      const row = {
        ...me,
        awayUntil: until || null,
        standInId: until ? standInId : null
      };
      writes.push({ table: 'members', op: 'update', row });
      setting('member', me.id, { awayUntil: me.awayUntil, standInId: me.standInId }, { awayUntil: row.awayUntil, standInId: row.standInId });
      return {
        writes,
        notices,
        said: until
          ? `${nameOf(book, standInId)} has your pile through ${shortDay(until)}. Their own claims still go to someone else.`
          : 'Your pile is back with you.'
      };
    }

    case 'save columns': {
      if (!keepsBooks(me)) throw refuseRole();
      const columns = [...new Set(command.columns.map((c) => cleanLine(c, 40)))].slice(0, 40);
      if (!columns.length) throw new Refused('Keep at least 1 column.');
      return {
        writes,
        notices,
        company: { csvColumns: columns },
        said: 'Your columns are saved for the next export.'
      };
    }
  }
}

/** Puts a plan's writes into a book held in memory. */
export function applyPlan(book: Book, result: Plan): Book {
  const next: Book = {
    ...book,
    company: {
      ...book.company,
      ...result.company,
      version: book.company.version + (result.repeated ? 0 : 1)
    }
  };
  for (const write of result.writes) {
    const rows = next[write.table] as { id: string }[];
    Object.assign(next, {
      [write.table]:
        write.op === 'insert'
          ? [...rows, write.row]
          : rows.map((row) => (row.id === write.row.id ? write.row : row))
    });
  }
  return next;
}

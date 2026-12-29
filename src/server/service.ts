import { and, desc, eq, sql } from 'drizzle-orm';
import {
  canSee,
  homeTotal,
  memberOf,
  todayIn,
  visibleBook
} from '~/core/book';
import { plan, Refused, type Command, type Plan } from '~/core/commands';
import { dayAt, isTimeZone } from '~/core/dates';
import { defaultColumns } from '~/core/csv';
import { hasActivePdf, sha256, sniff, stripJpeg } from '~/core/files';
import { money, readRate } from '~/core/money';
import { readLimit } from '~/core/rules';
import { cleanLine } from '~/core/text';
import { roles, type Book, type Invitation, type Member, type Role } from '~/core/types';
import { starterCategories } from '~/company/categories';
import { starterRules } from '~/company/rules';
import * as schema from '~/db/schema';
import { petty } from '~/petty.config';
import {
  sendArrived,
  sendInvitation,
  sendPaid,
  sendReturned,
  type EmailOutcome,
  type Mailer
} from './emails';
import { insertRows, isTaken, loadBook, savePlan, type Db } from './store';

export type Person = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
};
export type Files = {
  put(
    key: string,
    body: ArrayBuffer,
    options: { contentType: string }
  ): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream<Uint8Array>; size: number } | null>;
};
export type Desk = Mailer & { files: Files };

export type Opened = {
  book: Book;
  meId: string;
  companies: { id: string; name: string }[];
  verified: boolean;
  /** Everything, or only the last months. */
  all: boolean;
};

/** The signed-in person's place in 1 company, or in the last one they used. */
export async function membership(
  db: Db,
  person: Person,
  companyId?: string
): Promise<Member | null> {
  const m = schema.members;
  const [row] = await db
    .select()
    .from(m)
    .where(
      and(
        eq(m.userId, person.id),
        eq(m.active, true),
        companyId ? eq(m.companyId, companyId) : undefined
      )
    )
    .orderBy(desc(m.openedAt))
    .limit(1);
  return row ?? null;
}

async function needMember(db: Db, person: Person, companyId: string) {
  const me = await membership(db, person, companyId);
  if (!me) throw new Refused('You’re not part of this company.', 'role');
  return me;
}

/** A new account gets its own company, with the starter rules and rates. */
export async function createCompany(
  desk: Mailer,
  person: Person,
  options: { name?: string; timeZone?: string } = {}
): Promise<Member> {
  const { db, now } = desk;
  const start = petty.newCompany;
  // Made from the account, so 2 tabs that open at once can't make 2 companies.
  const id = (await sha256(`company:${person.id}`)).slice(0, 32);
  const zone = options.timeZone ?? '';
  const timeZone = isTimeZone(zone) && zone ? zone : 'America/New_York';
  const me: Member = {
    id: crypto.randomUUID(),
    companyId: id,
    userId: person.id,
    name: cleanLine(person.name, 80) || 'Owner',
    email: person.email,
    role: 'owner',
    managerId: null,
    active: true,
    awayUntil: null,
    standInId: null,
    openedAt: now,
    createdAt: now
  };
  const name =
    cleanLine(options.name, 80) || `${me.name.split(' ')[0]}’s company`;
  const rate = (kind: 'mileage' | 'allowance', text: string) => ({
    id: crypto.randomUUID(),
    companyId: id,
    kind,
    code: '',
    from: `${dayAt(now, timeZone).slice(0, 4)}-01-01`,
    micros: readRate(text)!,
    typedBy: me.id,
    at: now
  });
  await db.batch([
    db.insert(schema.companies).values({
      id,
      name,
      currency: start.currency,
      timeZone,
      distanceUnit: start.distanceUnit,
      ownerLimit: start.ownerLimit,
      nextClaimNo: 1,
      nextExportNo: 1,
      csvColumns: defaultColumns,
      version: 1,
      createdAt: now
    }),
    insertRows(db, schema.members, [me]),
    insertRows(
      db,
      schema.categories,
      starterCategories.map((c, sort) => ({
        id: `${id}.${c.id}`,
        companyId: id,
        name: c.name,
        account: c.account,
        asks: c.asks ?? null,
        active: true,
        sort
      }))
    ),
    insertRows(
      db,
      schema.rules,
      starterRules.map((r, sort) => ({
        id: `${id}.${r.id}`,
        companyId: id,
        words: r.words,
        kind: r.kind,
        categoryId: r.category ? `${id}.${r.category}` : null,
        limit: readLimit(r.kind, r.limit, start.currency) ?? 0,
        active: true,
        sort
      }))
    ),
    insertRows(db, schema.projects, [
      { id: `${id}.general`, companyId: id, name: 'General', active: true, sort: 0 }
    ]),
    insertRows(db, schema.rates, [
      rate('mileage', start.mileageRate),
      rate('allowance', start.allowanceRate)
    ])
  ]);
  return me;
}

export async function openBook(
  desk: Mailer,
  person: Person,
  input: { companyId?: string; all?: boolean; timeZone?: string }
): Promise<Opened> {
  const { db, now } = desk;
  let me = input.companyId
    ? await membership(db, person, input.companyId)
    : null;
  me ??= await membership(db, person);
  if (!me) {
    const [any] = await db
      .select({ id: schema.members.id })
      .from(schema.members)
      .where(eq(schema.members.userId, person.id))
      .limit(1);
    if (any)
      throw new Refused(
        'Your access to this company has ended. Ask the owner if that’s a mistake.',
        'role'
      );
    try {
      me = await createCompany(desk, person, { timeZone: input.timeZone });
    } catch (error) {
      if (!isTaken(error)) throw error;
      me = await membership(db, person);
      if (!me) throw error;
    }
  }
  if (input.companyId && now - me.openedAt > 60_000)
    await db
      .update(schema.members)
      .set({ openedAt: now })
      .where(eq(schema.members.id, me.id));
  const full = await loadBook(db, me.companyId, now, input.all);
  if (!full) throw new Refused('That company isn’t here anymore.', 'missing');
  const m = schema.members;
  const companies = await db
    .select({ id: schema.companies.id, name: schema.companies.name })
    .from(m)
    .innerJoin(schema.companies, eq(schema.companies.id, m.companyId))
    .where(and(eq(m.userId, person.id), eq(m.active, true)));
  return {
    book: visibleBook(full, me, now),
    meId: me.id,
    companies,
    verified: person.emailVerified,
    all: !!input.all
  };
}

/** 1 number, so lists can ask every 15 seconds without reading the book. */
export async function pulse(
  db: Db,
  person: Person,
  companyId: string
): Promise<number> {
  await needMember(db, person, companyId);
  const [row] = await db
    .select({ version: schema.companies.version })
    .from(schema.companies)
    .where(eq(schema.companies.id, companyId));
  return row?.version ?? 0;
}

export type Ran = { said: string; repeated: boolean; email: EmailOutcome };

export async function runCommand(
  desk: Mailer,
  person: Person,
  input: { companyId: string; command: Command }
): Promise<Ran> {
  const { db, now } = desk;
  for (let attempt = 0; ; attempt++) {
    const me = await needMember(db, person, input.companyId);
    // These 2 can be about a line that was paid long ago.
    const old = ['correct', 'comment'].includes(input.command.type);
    const book = await loadBook(db, me.companyId, now, old);
    if (!book) throw new Refused('That company isn’t here anymore.', 'missing');
    // The role comes from the book itself, read in the same moment.
    const self = memberOf(book, me.id)!;
    const result = plan(book, self, input.command, now);
    if (!result.repeated)
      try {
        await savePlan(db, me.companyId, result);
      } catch (error) {
        // Someone wrote first. Read again: the plan then sees what they did.
        if (isTaken(error) && attempt < 4) continue;
        if (isTaken(error))
          throw new Refused('Someone else was faster. Try again.', 'late');
        throw error;
      }
    const email = await sendNotices(desk, book, self, result);
    return { said: result.said, repeated: !!result.repeated, email };
  }
}

async function sendNotices(
  desk: Mailer,
  book: Book,
  me: Member,
  result: Plan
): Promise<EmailOutcome> {
  const outcomes: EmailOutcome[] = [];
  const { currency } = book.company;
  for (const notice of result.notices) {
    if (notice.kind === 'arrived') {
      const written = result.writes.flatMap((w) =>
        w.table === 'expenses' && w.op === 'update' ? [w.row] : []
      );
      for (const id of notice.to) {
        const to = memberOf(book, id);
        if (to?.email)
          outcomes.push(
            await sendArrived(desk, to.email, {
              memberId: to.id,
              from: me.name,
              total: money(homeTotal(written), currency),
              day: todayIn(book, desk.now)
            })
          );
      }
    } else if (notice.kind === 'returned') {
      const line = book.expenses.find((e) => e.id === notice.lineId)!;
      const to = memberOf(book, line.memberId);
      const claim = book.claims.find((c) => c.id === line.claimId)!;
      if (to?.email)
        outcomes.push(
          await sendReturned(desk, to.email, {
            from: me.name,
            reason: notice.reason,
            shop: line.shop,
            amount: money(line.amount, line.currency),
            no: claim.no,
            claimId: claim.id
          })
        );
    } else {
      const lines = book.expenses.filter((e) => e.exportId === notice.exportId);
      const paid = result.writes.flatMap((w) =>
        w.table === 'exports' && w.row.paidOn ? [w.row.paidOn] : []
      )[0]!;
      for (const id of new Set(lines.map((l) => l.memberId))) {
        const to = memberOf(book, id);
        const own = lines.filter((l) => l.memberId === id);
        if (to?.email)
          outcomes.push(
            await sendPaid(desk, to.email, {
              total: homeTotal(own),
              currency,
              lines: own.length,
              paidOn: paid,
              company: book.company.name
            })
          );
      }
    }
  }
  return (
    outcomes.find((o) => o === 'limit') ??
    outcomes.find((o) => o === 'failed') ??
    outcomes.find((o) => o === 'sent') ??
    outcomes[0] ??
    null
  );
}

/* Invitations */

export type InvitationRow = Pick<
  Invitation,
  'id' | 'email' | 'role' | 'expiresAt' | 'usedAt' | 'canceledAt' | 'createdAt'
>;

async function needOwner(db: Db, person: Person, companyId: string) {
  const me = await needMember(db, person, companyId);
  if (me.role !== 'owner')
    throw new Refused('Only an owner can invite people.', 'role');
  return me;
}

export async function listInvitations(
  db: Db,
  person: Person,
  companyId: string
): Promise<InvitationRow[]> {
  await needOwner(db, person, companyId);
  const i = schema.invitations;
  return db
    .select({
      id: i.id,
      email: i.email,
      role: i.role,
      expiresAt: i.expiresAt,
      usedAt: i.usedAt,
      canceledAt: i.canceledAt,
      createdAt: i.createdAt
    })
    .from(i)
    .where(eq(i.companyId, companyId))
    .orderBy(desc(i.createdAt));
}

export async function invite(
  desk: Mailer,
  person: Person,
  input: { companyId: string; email: string; role: Role; managerId: string | null }
): Promise<{ said: string; link: string; email: EmailOutcome }> {
  const { db, now } = desk;
  const me = await needOwner(db, person, input.companyId);
  if (!person.emailVerified)
    throw new Refused('Confirm your own email address first. Then you can invite people.');
  const email = String(input.email).trim().toLowerCase();
  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(email) || email.length > 254)
    throw new Refused('Type a full email address.');
  if (!roles.includes(input.role)) throw new Refused('Pick a role.');
  const m = schema.members;
  const team = await db.select().from(m).where(eq(m.companyId, me.companyId));
  if (team.some((t) => t.active && t.email.toLowerCase() === email))
    throw new Refused('That person is already in your company.');
  if (
    input.managerId &&
    !team.some(
      (t) =>
        t.id === input.managerId &&
        t.active &&
        (t.role === 'manager' || t.role === 'owner')
    )
  )
    throw new Refused('Pick a manager or an owner.');
  const token = [...crypto.getRandomValues(new Uint8Array(24))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const expiresAt = now + petty.limits.invitationDays * 86_400_000;
  const [company] = await db
    .select({ name: schema.companies.name, zone: schema.companies.timeZone })
    .from(schema.companies)
    .where(eq(schema.companies.id, me.companyId));
  const i = schema.invitations;
  await db.batch([
    // A new invitation replaces the last one to the same address.
    db
      .update(i)
      .set({ canceledAt: now })
      .where(
        and(
          eq(i.companyId, me.companyId),
          eq(i.email, email),
          sql`${i.usedAt} is null`,
          sql`${i.canceledAt} is null`
        )
      ),
    db.insert(i).values({
      id: crypto.randomUUID(),
      companyId: me.companyId,
      email,
      role: input.role,
      managerId: input.managerId,
      tokenHash: await sha256(token),
      invitedBy: me.id,
      expiresAt,
      createdAt: now
    })
  ]);
  const outcome = await sendInvitation(desk, email, {
    company: company!.name,
    from: me.name,
    role: input.role,
    token,
    until: dayAt(expiresAt, company!.zone)
  });
  return {
    said: `The invitation for ${email} is saved.`,
    link: new URL(`/join/${token}`, desk.origin).toString(),
    email: outcome
  };
}

export async function cancelInvitation(
  desk: Mailer,
  person: Person,
  input: { companyId: string; id: string }
) {
  await needOwner(desk.db, person, input.companyId);
  const i = schema.invitations;
  await desk.db
    .update(i)
    .set({ canceledAt: desk.now })
    .where(
      and(
        eq(i.id, input.id),
        eq(i.companyId, input.companyId),
        sql`${i.usedAt} is null`
      )
    );
}

export type InvitationView =
  | { state: 'open'; company: string; from: string; role: Role; email: string }
  | { state: 'used' | 'expired' | 'missing' };

export async function readInvitation(
  desk: Mailer,
  token: string
): Promise<InvitationView> {
  const i = schema.invitations;
  const [row] = await desk.db
    .select({
      email: i.email,
      role: i.role,
      expiresAt: i.expiresAt,
      usedAt: i.usedAt,
      canceledAt: i.canceledAt,
      company: schema.companies.name,
      from: schema.members.name
    })
    .from(i)
    .innerJoin(schema.companies, eq(schema.companies.id, i.companyId))
    .innerJoin(schema.members, eq(schema.members.id, i.invitedBy))
    .where(eq(i.tokenHash, await sha256(String(token))));
  if (!row || row.canceledAt) return { state: 'missing' };
  if (row.usedAt) return { state: 'used' };
  if (row.expiresAt <= desk.now) return { state: 'expired' };
  const { company, from, role, email } = row;
  return { state: 'open', company, from, role, email };
}

export async function acceptInvitation(
  desk: Mailer,
  person: Person,
  token: string
): Promise<{ companyId: string }> {
  const { db, now } = desk;
  const view = await readInvitation(desk, token);
  if (view.state === 'used') throw new Refused('This invitation was already used.', 'late');
  if (view.state === 'expired')
    throw new Refused('This invitation has expired. Ask for a new one.');
  if (view.state !== 'open') throw new Refused('This invitation isn’t valid.', 'missing');
  if (view.email !== person.email.toLowerCase())
    throw new Refused(`This invitation is for ${view.email}. Sign in with that address.`, 'role');
  const hash = await sha256(token);
  const id = crypto.randomUUID();
  const name = cleanLine(person.name, 80) || person.email;
  const open = sql`token_hash = ${hash} and used_at is null and canceled_at is null and expires_at > ${now}`;
  // Both statements run in 1 transaction, so the link can only work once.
  await db.batch([
    db.run(sql`insert into ${schema.members}
      (id, company_id, user_id, name, email, role, manager_id, active, away_until, stand_in_id, opened_at, created_at)
      select ${id}, company_id, ${person.id}, ${name}, ${person.email}, role, manager_id, 1, null, null, ${now}, ${now}
      from ${schema.invitations} where ${open}
      on conflict (company_id, user_id) do update set active = 1, role = excluded.role, manager_id = excluded.manager_id, opened_at = excluded.opened_at`),
    db.run(sql`update ${schema.companies} set version = version + 1 where id in
      (select company_id from ${schema.invitations} where ${open})`),
    db.run(sql`update ${schema.invitations} set used_at = ${now} where ${open}`)
  ]);
  const [row] = await db
    .select({ companyId: schema.invitations.companyId })
    .from(schema.invitations)
    .where(eq(schema.invitations.tokenHash, hash));
  const me = row && (await membership(db, person, row.companyId));
  if (!me) throw new Refused('This invitation was already used.', 'late');
  return { companyId: me.companyId };
}

/* Receipts */

const keyOf = (companyId: string, id: string, type: string) =>
  `receipts/${companyId}/${id}.${type === 'application/pdf' ? 'pdf' : 'jpg'}`;

const isId = (id: string) => /^[A-Za-z0-9-]{8,64}$/.test(id);

export async function addReceipt(
  desk: Desk,
  person: Person,
  input: { companyId: string; id: string; name: string; hash: string; bytes: Uint8Array }
): Promise<{ id: string }> {
  const { db, files, now } = desk;
  const me = await needMember(db, person, input.companyId);
  if (!isId(input.id)) throw new Refused('That file can’t be saved.');
  const r = schema.receipts;
  const [old] = await db.select().from(r).where(eq(r.id, input.id));
  if (old) {
    if (old.memberId !== me.id) throw new Refused('That file can’t be saved.', 'role');
    return { id: old.id };
  }
  if (input.bytes.length > petty.limits.fileBytes)
    throw new Refused('This file is over 10 MB. Take a smaller photo.');
  const type = sniff(input.bytes);
  if (!type) throw new Refused('Receipts can be photos or PDF files.');
  if (type === 'application/pdf' && hasActivePdf(input.bytes))
    throw new Refused('This PDF contains a script. Print it to a new PDF, or photograph it.');
  // The browser already removes location data. The server doesn't rely on it.
  const bytes = type === 'image/jpeg' ? stripJpeg(input.bytes) : input.bytes;
  if (!bytes) throw new Refused('This photo is damaged. Take it again.');
  const key = keyOf(me.companyId, input.id, type);
  await files.put(key, bytes.slice().buffer, { contentType: type });
  try {
    await insertRows(db, r, [
      {
        id: input.id,
        companyId: me.companyId,
        memberId: me.id,
        hash: /^[0-9a-f]{64}$/.test(input.hash) ? input.hash : await sha256(bytes),
        type,
        size: bytes.length,
        key,
        name: cleanLine(input.name, 120) || 'Receipt',
        createdAt: now
      }
    ]);
  } catch (error) {
    // The same photo arrived twice at once. 1 row is enough.
    if (!isTaken(error)) throw error;
  }
  return { id: input.id };
}

/** Null for anyone who may not see it, the same as for a file that isn't there. */
export async function readReceipt(desk: Desk, person: Person, id: string) {
  const { db, files, now } = desk;
  const [receipt] = await db
    .select()
    .from(schema.receipts)
    .where(eq(schema.receipts.id, id));
  if (!receipt) return null;
  const me = await membership(db, person, receipt.companyId);
  if (!me) return null;
  if (receipt.memberId !== me.id) {
    const [lines, members, [company]] = await db.batch([
      db
        .select({ memberId: schema.expenses.memberId, step: schema.expenses.step })
        .from(schema.expenses)
        .where(
          and(
            eq(schema.expenses.receiptId, id),
            eq(schema.expenses.companyId, me.companyId)
          )
        ),
      db.select().from(schema.members).where(eq(schema.members.companyId, me.companyId)),
      db
        .select({ timeZone: schema.companies.timeZone })
        .from(schema.companies)
        .where(eq(schema.companies.id, me.companyId))
    ] as never) as unknown as [
      Pick<Book['expenses'][number], 'memberId' | 'step'>[],
      Member[],
      { timeZone: string }[]
    ];
    const today = dayAt(now, company!.timeZone);
    if (!lines.some((line) => canSee({ members }, me, line, today))) return null;
  }
  return {
    receipt,
    open: () => files.get(receipt.key)
  };
}


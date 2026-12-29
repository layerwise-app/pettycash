import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/d1';
import type { Command, LineInput } from '~/core/commands';
import { Refused } from '~/core/commands';
import type { Role } from '~/core/types';
import type { SendEmailInput } from '~/lib/email';
import type { Desk, Person } from '~/server/service';
import { acceptInvitation, createCompany, invite, openBook, runCommand, addReceipt } from '~/server/service';
import type { Db } from '~/server/store';

/** D1's interface on Node's own SQLite, with the project's real migrations. */
class Statement {
  constructor(
    private db: DatabaseSync,
    readonly sql: string,
    readonly values: unknown[] = []
  ) {}
  bind(...values: unknown[]) {
    return new Statement(
      this.db,
      this.sql,
      values.map((v) => (typeof v === 'boolean' ? Number(v) : (v ?? null)))
    );
  }
  now() {
    const statement = this.db.prepare(this.sql);
    const results = statement.all(...(this.values as never[])) as Record<string, unknown>[];
    return { results, success: true, meta: {} };
  }
  async all() {
    return this.now();
  }
  async run() {
    return this.now();
  }
  async raw() {
    const statement = this.db.prepare(this.sql);
    statement.setReturnArrays(true);
    return statement.all(...(this.values as never[]));
  }
}

export function newDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('pragma foreign_keys = on');
  for (const folder of readdirSync('drizzle').sort())
    try {
      sqlite.exec(readFileSync(`drizzle/${folder}/migration.sql`, 'utf8').replaceAll('--> statement-breakpoint', ''));
    } catch (error) {
      if ((error as { code?: string }).code !== 'ENOENT' && (error as { code?: string }).code !== 'ENOTDIR') throw error;
    }
  const client = {
    prepare: (sql: string) => new Statement(sqlite, sql),
    batch: async (statements: Statement[]) => {
      sqlite.exec('begin');
      try {
        const done = statements.map((s) => s.now());
        sqlite.exec('commit');
        return done;
      } catch (error) {
        sqlite.exec('rollback');
        throw error;
      }
    }
  };
  return { sqlite, db: drizzle(client as never) as unknown as Db };
}

export const start = Date.UTC(2026, 4, 29, 16, 0);
export const today = '2026-05-29';

export async function newOffice() {
  const { sqlite, db } = newDb();
  const mail: SendEmailInput[] = [];
  const stored = new Map<string, ArrayBuffer>();
  const desk: Desk & { now: number } = {
    db,
    now: start,
    origin: 'https://petty.test',
    send: async (input) => {
      mail.push(input);
      return { data: { id: String(mail.length) }, error: null };
    },
    files: {
      put: async (key, body) => void stored.set(key, body),
      get: async (key) => {
        const body = stored.get(key);
        return body ? { body: new Response(body).body!, size: body.byteLength } : null;
      }
    }
  };
  const person = (name: string): Person => {
    const id = crypto.randomUUID();
    const email = `${name.toLowerCase().replaceAll(' ', '.')}@example.com`;
    sqlite
      .prepare('insert into user (id, name, email, email_verified, created_at, updated_at) values (?, ?, ?, 1, 0, 0)')
      .run(id, name, email);
    return { id, name, email, emailVerified: true };
  };
  return { sqlite, db, desk, mail, stored, person };
}
export type Office = Awaited<ReturnType<typeof newOffice>>;

export type Colleague = {
  person: Person;
  id: string;
  companyId: string;
  run: (command: Command) => ReturnType<typeof runCommand>;
  book: () => Promise<Awaited<ReturnType<typeof openBook>>['book']>;
};

export async function seat(office: Office, person: Person, companyId: string, id: string): Promise<Colleague> {
  return {
    person,
    id,
    companyId,
    run: (command) => runCommand(office.desk, person, { companyId, command }),
    book: async () => (await openBook(office.desk, person, { companyId, all: true })).book
  };
}

export async function join(
  office: Office,
  owner: Colleague,
  name: string,
  role: Role,
  managerId: string | null = null
): Promise<Colleague> {
  const person = office.person(name);
  const { link } = await invite(office.desk, owner.person, {
    companyId: owner.companyId,
    email: person.email,
    role,
    managerId
  });
  await acceptInvitation(office.desk, person, link.split('/').at(-1)!);
  const me = (await owner.book()).members.find((m) => m.userId === person.id)!;
  return seat(office, person, owner.companyId, me.id);
}

/** A company with 1 of each role, and a second employee and owner on request. */
export async function newTeam(office?: Office, tag = '') {
  const here = office ?? (await newOffice());
  const boss = here.person(`Olive Owner${tag}`);
  const me = await createCompany(here.desk, boss, { name: `Set Shop${tag}`, timeZone: 'America/Denver' });
  const owner = await seat(here, boss, me.companyId, me.id);
  const manager = await join(here, owner, `Mara Manager${tag}`, 'manager', owner.id);
  const employee = await join(here, owner, `Emil Employee${tag}`, 'employee', manager.id);
  const bookkeeper = await join(here, owner, `Bea Bookkeeper${tag}`, 'bookkeeper', owner.id);
  return { office: here, owner, manager, employee, bookkeeper };
}
export type Team = Awaited<ReturnType<typeof newTeam>>;

export const lineOf = (who: Colleague, patch: Partial<LineInput> = {}): LineInput => ({
  id: crypto.randomUUID(),
  date: today,
  shop: 'Tin Cup Hardware',
  purpose: 'Hinges',
  categoryId: `${who.companyId}.hardware`,
  currency: 'USD',
  amount: 2000,
  splits: [{ projectId: `${who.companyId}.general`, amount: 2000 }],
  people: 1,
  nights: 1,
  days: 0,
  fromPlace: '',
  toPlace: '',
  distanceTenths: 0,
  receiptId: null,
  statement: '',
  reason: '',
  ...patch
});

/** Saves lines and sends them as 1 claim. */
export async function sendClaim(who: Colleague, ...patches: Partial<LineInput>[]) {
  const claimId = crypto.randomUUID();
  const lines = (patches.length ? patches : [{}]).map((p) => lineOf(who, p));
  for (const line of lines) await who.run({ type: 'save line', line, seen: 0 });
  await who.run({ type: 'send', claimId, lineIds: lines.map((l) => l.id) });
  return { claimId, lines, ids: lines.map((l) => l.id) };
}

export async function approve(who: Colleague, reader: Colleague, claimId: string, step?: string) {
  const lines = (await reader.book()).expenses.filter(
    (e) => e.claimId === claimId && (step ? e.step === step : ['manager', 'owner', 'books'].includes(e.step))
  );
  return who.run({ type: 'approve', claimId, seen: Object.fromEntries(lines.map((l) => [l.id, l.rev])) });
}

export async function lineIn(team: Team, id: string) {
  const everything = await team.owner.book();
  return everything.expenses.find((e) => e.id === id)!;
}

export async function refusal(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (error instanceof Refused) return error.code;
    throw error;
  }
  return 'allowed';
}

/** A tiny real JPEG with a location tag in its EXIF part. */
export function photoBytes(mark = 1): Uint8Array {
  const exif = new TextEncoder().encode('Exif\0\0GPS 35.0844 N');
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe1, 0, exif.length + 2, ...exif,
    0xff, 0xdb, 0, 4, mark, 2,
    0xff, 0xda, 0, 4, 1, 2, 9, 9, 9,
    0xff, 0xd9, 7, 7
  ]);
}

export async function photograph(office: Office, who: Colleague, mark = 1) {
  const id = crypto.randomUUID();
  await addReceipt(office.desk, who.person, { companyId: who.companyId, id, name: 'r.jpg', hash: '', bytes: photoBytes(mark) });
  return id;
}

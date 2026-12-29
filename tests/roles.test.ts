import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Command } from '~/core/commands';
import type { Role } from '~/core/types';
import {
  acceptInvitation, addReceipt, cancelInvitation, invite, listInvitations, openBook, pulse, readInvitation, readReceipt, runCommand
} from '~/server/service';
import { approve, join, lineIn, lineOf, newTeam, photoBytes, photograph, refusal, sendClaim, today, type Colleague, type Team } from './kit';

let team: Team;
beforeEach(async () => {
  team = await newTeam();
});
const seats = ['owner', 'manager', 'employee', 'bookkeeper'] as const;
const roleOf = (who: Colleague, role: Role, managerId: string | null = null): Command => ({
  type: 'save member', memberId: who.id, role, managerId, active: true
});

describe('nobody approves their own claim', () => {
  test.each(seats)('%s, at any step, in any way', async (name) => {
    const me = team[name];
    const second = await join(team.office, team.owner, 'Ora Owner', 'owner');
    const { claimId, ids } = await sendClaim(me, { amount: 90000, reason: 'Needed it' });
    const id = ids[0]!;
    const tries = async () => {
      const line = await lineIn({ ...team, owner: second }, id);
      expect(await refusal(me.run({ type: 'approve', claimId, seen: { [id]: line.rev } }))).toBe('role');
      expect(await refusal(me.run({ type: 'send back', claimId, lineId: id, seen: line.rev, reason: 'x' }))).toBe('role');
      return line.step;
    };
    const steps = [];
    for (let i = 0; i < 4; i++) {
      const step = await tries();
      steps.push(step);
      if (step === 'cleared') break;
      const other = step === 'books' && name !== 'bookkeeper' ? team.bookkeeper : second;
      await approve(other, second, claimId);
    }
    expect(steps.at(-1)).toBe('cleared');
    expect(steps).toContain('books');
  });

  test('also not after a change of roles', async () => {
    const { employee, owner } = team;
    const { claimId, ids } = await sendClaim(employee);
    const id = ids[0]!;
    for (const role of ['manager', 'bookkeeper', 'owner', 'employee'] as Role[]) {
      await owner.run(roleOf(employee, role));
      const { rev } = await lineIn(team, id);
      expect(await refusal(employee.run({ type: 'approve', claimId, seen: { [id]: rev } }))).toBe('role');
    }
    await approve(team.owner, owner, claimId);
    for (const role of ['bookkeeper', 'owner'] as Role[]) {
      await owner.run(roleOf(employee, role));
      const { rev, step } = await lineIn(team, id);
      expect(step).toBe('books');
      expect(await refusal(employee.run({ type: 'approve', claimId, seen: { [id]: rev } }))).toBe('role');
    }
  });

  test('also not as the stand-in for your own manager', async () => {
    const { owner, manager } = team;
    const deputy = await join(team.office, owner, 'Dina Deputy', 'manager', manager.id);
    await manager.run({ type: 'hand over', until: '2026-06-10', standInId: deputy.id });
    const { claimId, ids } = await sendClaim(deputy);
    expect(await refusal(deputy.run({ type: 'approve', claimId, seen: { [ids[0]!]: 2 } }))).toBe('role');
    // The same stand-in does decide for everybody else.
    const other = await sendClaim(team.employee);
    await approve(deputy, owner, other.claimId);
    const approval = (await owner.book()).approvals.find((a) => a.claimId === other.claimId)!;
    expect([approval.memberId, approval.forId]).toEqual([deputy.id, manager.id]);
  });

  test('a manager’s claim goes to their manager or the owner, the only owner’s to a manager', async () => {
    const mine = await sendClaim(team.manager);
    expect(await refusal(approve(team.bookkeeper, team.owner, mine.claimId))).toBe('role');
    await approve(team.owner, team.owner, mine.claimId);
    const boss = await sendClaim(team.owner, { amount: 90000, reason: 'r' });
    await approve(team.manager, team.owner, boss.claimId);
    expect((await lineIn(team, boss.ids[0]!)).step).toBe('books');
  });
});

describe('2 steps and the owner’s limit', () => {
  test('manager, then bookkeeper, in that order', async () => {
    const { claimId, ids } = await sendClaim(team.employee);
    expect(await refusal(approve(team.bookkeeper, team.owner, claimId))).toBe('role');
    await approve(team.manager, team.owner, claimId);
    expect((await lineIn(team, ids[0]!)).step).toBe('books');
    expect(await refusal(approve(team.manager, team.owner, claimId))).toBe('role');
    await approve(team.bookkeeper, team.owner, claimId);
    expect((await lineIn(team, ids[0]!)).step).toBe('cleared');
  });

  test.each([[50000, 'books'], [50001, 'owner']])('a claim of %i cents goes to the %s step', async (amount, step) => {
    const { claimId, ids } = await sendClaim(team.employee, { amount: amount - 100, reason: 'r' }, { amount: 100 });
    await approve(team.manager, team.owner, claimId);
    expect((await lineIn(team, ids[0]!)).step).toBe(step);
    if (step === 'owner') {
      for (const who of [team.manager, team.bookkeeper, team.employee])
        expect(await refusal(approve(who, team.owner, claimId))).toBe('role');
      await approve(team.owner, team.owner, claimId);
      expect((await lineIn(team, ids[0]!)).step).toBe('books');
    }
  });

  test('approving 1 line at a time doesn’t get under the limit', async () => {
    const { claimId, ids } = await sendClaim(team.employee, { amount: 30000, reason: 'r' }, { amount: 30000, shop: 'Other', reason: 'r' });
    for (const id of ids) {
      const { rev } = await lineIn(team, id);
      await team.manager.run({ type: 'approve', claimId, seen: { [id]: rev } });
      expect((await lineIn(team, id)).step).toBe('owner');
    }
  });

  test('1 line goes back, the rest goes on', async () => {
    const { claimId, ids } = await sendClaim(team.employee, {}, { shop: 'Big Dipper Donuts' });
    await team.manager.run({ type: 'send back', claimId, lineId: ids[0]!, seen: 2, reason: 'Which project?' });
    await approve(team.manager, team.owner, claimId);
    expect((await lineIn(team, ids[0]!)).step).toBe('returned');
    expect((await lineIn(team, ids[1]!)).step).toBe('books');
    const line = await lineIn(team, ids[0]!);
    const said = await team.employee.run({ type: 'save line', line: { ...lineOf(team.employee), ...line, purpose: 'Hinges for the cantina' }, seen: line.rev, again: true });
    expect(said.said).toContain('again');
    expect((await lineIn(team, ids[0]!)).step).toBe('manager');
  });
});

describe('a change after approval', () => {
  const changes: [string, object][] = [
    ['amount', { amount: 2100, splits: [] }],
    ['date', { date: '2026-05-20' }],
    ['category', { category: 'tools' }],
    ['receipt', { receipt: true }]
  ];
  test.each(changes)('%s sends the line back to the first step and says so', async (what, patch) => {
    const { claimId, lines, ids } = await sendClaim(team.employee);
    await approve(team.manager, team.owner, claimId);
    await approve(team.bookkeeper, team.owner, claimId);
    const before = await lineIn(team, ids[0]!);
    const next = { ...lines[0]!, ...patch };
    if (what === 'amount') next.splits = [{ projectId: lines[0]!.splits[0]!.projectId, amount: 2100 }];
    if (what === 'category') next.categoryId = `${team.employee.companyId}.tools`;
    if (what === 'receipt') next.receiptId = await photograph(team.office, team.employee);
    const { said } = await team.employee.run({ type: 'save line', line: next, seen: before.rev });
    expect(said).toContain('starts over with Mara');
    const after = await lineIn(team, ids[0]!);
    expect([after.step, after.ownerOk]).toEqual(['manager', false]);
    const change = (await team.owner.book()).changes.filter((c) => c.expenseId === ids[0]).sort((a, b) => b.seq - a.seq)[0]!;
    expect([change.kind, change.memberId]).toEqual(['restarted', team.employee.id]);
    expect(Object.keys(change.before!)).not.toHaveLength(0);
  });

  test('new words for what it was don’t undo an approval', async () => {
    const { claimId, lines, ids } = await sendClaim(team.employee);
    await approve(team.manager, team.owner, claimId);
    const { rev } = await lineIn(team, ids[0]!);
    await team.employee.run({ type: 'save line', line: { ...lines[0]!, purpose: 'Better words' }, seen: rev });
    expect((await lineIn(team, ids[0]!)).step).toBe('books');
  });
});

describe('every role in every function', () => {
  test('commands: who may', async () => {
    const { claimId, ids } = await sendClaim(team.employee);
    const c = team.owner.companyId;
    const id = () => crypto.randomUUID();
    const table: [string, () => Command, Role[]][] = [
      ['set rate', () => ({ type: 'set rate', id: id(), kind: 'currency', code: 'CAD', from: '2026-05-01', micros: 731200 }), ['bookkeeper', 'owner']],
      ['save rule', () => ({ type: 'save rule', id: id(), words: 'No', kind: 'per line', categoryId: null, limit: 1_000_000, active: true }), ['owner']],
      ['save category', () => ({ type: 'save category', id: id(), name: 'Snow', account: '1', asks: null, active: true }), ['owner']],
      ['save project', () => ({ type: 'save project', id: id(), name: 'Rio', active: true }), ['manager', 'bookkeeper', 'owner']],
      ['save company', () => ({ type: 'save company', name: 'X', ownerLimit: 50000, timeZone: 'America/Denver' }), ['owner']],
      ['save member', () => ({ type: 'save member', memberId: team.employee.id, role: 'employee', managerId: team.manager.id, active: true }), ['owner']],
      ['hand over', () => ({ type: 'hand over', until: null, standInId: null }), ['manager', 'owner']],
      ['save columns', () => ({ type: 'save columns', columns: ['date'] }), ['bookkeeper', 'owner']],
      ['comment', () => ({ type: 'comment', id: id(), claimId, lineId: null, body: 'Hi' }), ['employee', 'manager', 'owner']],
      ['save line', () => ({ type: 'save line', line: lineOf(team.employee, { categoryId: `${c}.hardware` }), seen: 0 }), ['employee', 'manager', 'bookkeeper', 'owner']]
    ];
    for (const [what, command, allowed] of table)
      for (const who of seats)
        expect([what, who, (await refusal(team[who].run(command()))) === 'allowed']).toEqual([what, who, allowed.includes(who)]);

    // Someone else's line can't be taken out, sent, or rewritten by anybody.
    const draft = lineOf(team.employee);
    await team.employee.run({ type: 'save line', line: draft, seen: 0 });
    for (const who of ['manager', 'bookkeeper', 'owner'] as const) {
      expect(await refusal(team[who].run({ type: 'remove line', lineId: draft.id }))).not.toBe('allowed');
      expect(await refusal(team[who].run({ type: 'send', claimId: id(), lineIds: [draft.id] }))).not.toBe('allowed');
      expect(await refusal(team[who].run({ type: 'save line', line: { ...draft, amount: 1 } }))).not.toBe('allowed');
      expect(await refusal(team[who].run({ type: 'send again', lineId: ids[0]! }))).not.toBe('allowed');
    }
  });

  test('batches: only bookkeepers and owners', async () => {
    const { claimId, ids } = await sendClaim(team.employee);
    await approve(team.manager, team.owner, claimId);
    await approve(team.bookkeeper, team.owner, claimId);
    const exportId = crypto.randomUUID();
    const steps: Command[] = [
      { type: 'set account', lineIds: ids, account: '9' },
      { type: 'collect', exportId, lineIds: ids },
      { type: 'uncollect', lineId: ids[0]! },
      { type: 'collect', exportId, lineIds: ids },
      { type: 'export', exportId },
      { type: 'mark paid', exportId, paidOn: today }
    ];
    for (const step of steps) {
      for (const who of ['employee', 'manager'] as const) expect([step.type, await refusal(team[who].run(step))]).toEqual([step.type, 'role']);
      await team.bookkeeper.run(step);
    }
    expect((await lineIn(team, ids[0]!)).step).toBe('paid');
  });

  test('what each role reads', async () => {
    const other = await join(team.office, team.owner, 'Otto Other', 'employee', team.owner.id);
    await team.employee.run({ type: 'save line', line: lineOf(team.employee, { shop: 'Private draft' }), seen: 0 });
    const sent = await sendClaim(team.employee, { shop: 'Sent one' });
    const far = await sendClaim(other, { shop: 'Not Mara’s' });
    const shops = async (who: Colleague) => (await who.book()).expenses.map((e) => e.shop).sort();
    expect(await shops(team.employee)).toEqual(['Private draft', 'Sent one']);
    expect(await shops(other)).toEqual(['Not Mara’s']);
    expect(await shops(team.manager)).toEqual(['Sent one']);
    expect(await shops(team.bookkeeper)).toEqual([]);
    expect(await shops(team.owner)).toEqual(['Not Mara’s', 'Sent one']);
    await approve(team.manager, team.owner, sent.claimId);
    expect(await shops(team.bookkeeper)).toEqual(['Sent one']);
    // Nothing of a hidden line is left anywhere in the answer.
    for (const who of [team.employee, team.manager, team.bookkeeper]) {
      const all = JSON.stringify(await who.book());
      expect(all).not.toContain(far.ids[0]);
      expect(all).not.toContain('otto.other@example.com');
    }
  });

  test('invitations: only owners, once, and 7 days', async () => {
    const { desk } = team.office;
    const { companyId } = team.owner;
    const guest = team.office.person('Gus Guest');
    const input = { companyId, email: guest.email, role: 'employee' as Role, managerId: null };
    for (const who of ['employee', 'manager', 'bookkeeper'] as const) {
      expect(await refusal(invite(desk, team[who].person, input))).toBe('role');
      expect(await refusal(listInvitations(desk.db, team[who].person, companyId))).toBe('role');
      expect(await refusal(cancelInvitation(desk, team[who].person, { companyId, id: 'x' }))).toBe('role');
    }
    const token = (await invite(desk, team.owner.person, input)).link.split('/').at(-1)!;
    expect(JSON.stringify(await listInvitations(desk.db, team.owner.person, companyId))).not.toContain(token);
    expect(await refusal(acceptInvitation(desk, team.employee.person, token))).toBe('role');
    const late = { ...desk, now: desk.now + 7 * 86_400_000 };
    expect((await readInvitation(late, token)).state).toBe('expired');
    expect(await refusal(acceptInvitation(late, guest, token))).toBe('no');
    const both = await Promise.all([refusal(acceptInvitation(desk, guest, token)), refusal(acceptInvitation(desk, guest, token))]);
    expect(both.filter((r) => r === 'allowed').length).toBeGreaterThan(0);
    expect((await team.owner.book()).members.filter((m) => m.userId === guest.id)).toHaveLength(1);
    expect(await refusal(acceptInvitation(desk, guest, token))).toBe('late');
  });

  test('someone who left reads and does nothing', async () => {
    await sendClaim(team.employee);
    await team.owner.run({ type: 'save member', memberId: team.employee.id, role: 'employee', managerId: null, active: false });
    const { desk } = team.office;
    const { person, companyId } = team.employee;
    expect(await refusal(openBook(desk, person, { companyId }))).toBe('role');
    expect(await refusal(pulse(desk.db, person, companyId))).toBe('role');
    expect(await refusal(team.employee.run({ type: 'save line', line: lineOf(team.employee), seen: 0 }))).toBe('role');
  });

  test('the server functions all start from the session', () => {
    const source = readFileSync('src/lib/petty.functions.ts', 'utf8');
    const functions = source.split('createServerFn(').slice(1);
    expect(functions).toHaveLength(8);
    for (const one of functions) expect(one).toContain('.middleware([withPerson])');
    expect(source.match(/: signedOut/g)).toHaveLength(7); // all but reading an invitation by its link
  });

  test('the page source of the dashboard carries no company data', () => {
    expect(readFileSync('src/routes/dashboard.tsx', 'utf8')).toMatch(/ssr: false/);
  });
});

vi.mock('~/server/desk.server', () => ({
  deskFor: () => current.desk,
  personFrom: async () => current.person,
  sameOrigin: () => true
}));
const current: { desk?: unknown; person?: unknown } = {};

describe('receipt files', () => {
  test('the file route opens for the right people only, at each step', async () => {
    const { Route } = await import('~/routes/api/receipts/$id');
    const handlers = (Route.options as unknown as { server: { handlers: { GET: (x: object) => Promise<Response> } } }).server.handlers;
    const elsewhere = await newTeam(team.office, ' B');
    const other = await join(team.office, team.owner, 'Otto Other', 'employee', team.owner.id);
    const id = await photograph(team.office, team.employee);
    current.desk = team.office.desk;
    const open = async (who: Colleague | null) => {
      current.person = who?.person ?? null;
      return (await handlers.GET({ request: new Request('https://petty.test/api/receipts/x'), params: { id } })).status;
    };
    const all = async () => [
      await open(team.employee), await open(team.manager), await open(team.bookkeeper), await open(team.owner)
    ];
    const never = async () => {
      for (const who of [null, other, elsewhere.owner, elsewhere.manager, elsewhere.bookkeeper]) expect(await open(who)).toBe(404);
    };
    const line = lineOf(team.employee, { receiptId: id });
    await team.employee.run({ type: 'save line', line, seen: 0 });
    expect(await all()).toEqual([200, 404, 404, 404]);
    await never();
    const claimId = crypto.randomUUID();
    await team.employee.run({ type: 'send', claimId, lineIds: [line.id] });
    expect(await all()).toEqual([200, 200, 404, 200]);
    await approve(team.manager, team.owner, claimId);
    expect(await all()).toEqual([200, 200, 200, 200]);
    await never();
  });

  test('the location is gone, and other files are refused', async () => {
    const { desk, stored } = team.office;
    const { person, companyId } = team.employee;
    await photograph(team.office, team.employee);
    const [saved] = [...stored.values()];
    expect(new TextDecoder('latin1').decode(saved)).not.toMatch(/Exif|GPS/);
    const put = (bytes: Uint8Array, id = crypto.randomUUID() as string) =>
      refusal(addReceipt(desk, person, { companyId, id, name: 'x', hash: '', bytes }));
    const text = (t: string) => new TextEncoder().encode(t);
    expect(await put(text('<script>alert(1)</script>'))).toBe('no');
    expect(await put(text('%PDF-1.7 /Open#41ction << /S /Java#53cript >>'))).toBe('no');
    expect(await put(text('%PDF-1.7 fine'))).toBe('allowed');
    expect(await put(new Uint8Array(10 * 1024 * 1024 + 1))).toBe('no');
    expect(await put(photoBytes(), '../../etc')).toBe('no');
  });

  test('nobody attaches a receipt of someone else', async () => {
    const id = await photograph(team.office, team.employee);
    expect(await refusal(team.manager.run({ type: 'save line', line: lineOf(team.manager, { receiptId: id }), seen: 0 }))).toBe('missing');
  });
});

test('a new account that opens 2 tabs at once gets 1 company', async () => {
  const { desk, person } = team.office;
  const fresh = person('Nadia New');
  const opened = await Promise.all([1, 2, 3].map(() => openBook(desk, fresh, {})));
  expect(new Set(opened.map((o) => o.book.company.id)).size).toBe(1);
  expect((await openBook(desk, fresh, {})).companies).toHaveLength(1);
});

describe('1 company never reaches another', () => {
  test('by function, id, or file', async () => {
    const b = await newTeam(team.office, ' B');
    const { claimId, ids } = await sendClaim(team.employee, { shop: 'Only in A' });
    const { desk } = team.office;
    for (const who of seats) {
      const { person } = b[who];
      const { companyId } = team.owner;
      expect(await refusal(pulse(desk.db, person, companyId))).toBe('role');
      expect(await refusal(runCommand(desk, person, { companyId, command: { type: 'save line', line: lineOf(b.owner), seen: 0 } }))).toBe('role');
      expect(await refusal(listInvitations(desk.db, person, companyId))).toBe('role');
      expect(await refusal(addReceipt(desk, person, { companyId, id: crypto.randomUUID(), name: '', hash: '', bytes: photoBytes() }))).toBe('role');
      // Asking for the other company opens your own instead.
      const opened = await openBook(desk, person, { companyId });
      expect(opened.book.company.id).toBe(b.owner.companyId);
      expect(JSON.stringify(opened)).not.toContain('Only in A');
      expect(await refusal(b[who].run({ type: 'approve', claimId, seen: { [ids[0]!]: 2 } }))).not.toBe('allowed');
      expect(await refusal(b[who].run({ type: 'comment', id: crypto.randomUUID(), claimId, lineId: null, body: 'x' }))).not.toBe('allowed');
    }
    // Ids from A inside a line of B are refused too.
    const line = lineOf(b.employee);
    expect(await refusal(b.employee.run({ type: 'save line', line: { ...line, categoryId: `${team.owner.companyId}.hardware` }, seen: 0 }))).toBe('no');
    expect(await refusal(b.employee.run({ type: 'save line', line: { ...line, splits: [{ projectId: `${team.owner.companyId}.general`, amount: 2000 }] }, seen: 0 }))).toBe('no');
    expect(await refusal(b.owner.run({ type: 'save member', memberId: b.employee.id, role: 'employee', managerId: team.manager.id, active: true }))).toBe('no');
    const receipt = await photograph(team.office, team.employee);
    expect(await readReceipt(desk, b.owner.person, receipt)).toBeNull();
  });
});

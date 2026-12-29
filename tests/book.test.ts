import { beforeEach, describe, expect, test } from 'vitest';
import { cleanLine, cleanText } from '~/core/text';
import { petty } from '~/petty.config';
import type { Command } from '~/core/commands';
import { deliver, Offline, type Carrier } from '~/desk/outbox';
import type { Waiting } from '~/desk/context';
import { addReceipt, runCommand } from '~/server/service';
import { savePlan } from '~/server/store';
import { takePlace } from '~/server/emails';
import { approve, join, lineIn, lineOf, newTeam, photoBytes, photograph, refusal, sendClaim, today, type Team } from './kit';

let team: Team;
beforeEach(async () => {
  team = await newTeam();
});

async function paidLine(amount = 2000) {
  const { claimId, ids, lines } = await sendClaim(team.employee, { amount, reason: 'r' });
  await approve(team.manager, team.owner, claimId);
  await approve(team.bookkeeper, team.owner, claimId);
  const exportId = crypto.randomUUID();
  await team.bookkeeper.run({ type: 'collect', exportId, lineIds: ids });
  await team.bookkeeper.run({ type: 'export', exportId });
  return { claimId, exportId, line: lines[0]!, id: ids[0]! };
}

describe('doubles', () => {
  test('same amount, date, and shop, shown to the person and the manager', async () => {
    const other = await join(team.office, team.owner, 'Otto Other', 'employee', team.manager.id);
    const a = await sendClaim(team.employee, { shop: 'Tin Cup Hardware' });
    const b = await sendClaim(other, { shop: 'tin-cup hardware ' });
    const mine = (await other.book()).doubles;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ lineId: b.ids[0], otherId: '', who: 'A coworker', why: 'facts' });
    expect((await team.manager.book()).doubles.map((d) => d.otherId).sort()).toEqual([a.ids[0], b.ids[0]].sort());
  });
  test('the same file with other facts, but not once 1 of them is taken out', async () => {
    const first = await photograph(team.office, team.employee, 5);
    const second = await photograph(team.office, team.employee, 5);
    await sendClaim(team.employee, { receiptId: first });
    const line = lineOf(team.employee, { receiptId: second, amount: 3000, shop: 'Else' });
    await team.employee.run({ type: 'save line', line, seen: 0 });
    expect((await team.employee.book()).doubles[0]!.why).toBe('file');
    await team.employee.run({ type: 'remove line', lineId: line.id });
    expect((await team.employee.book()).doubles).toEqual([]);
  });
  test('a coworker’s unsent draft isn’t given away', async () => {
    const other = await join(team.office, team.owner, 'Otto Other', 'employee', team.manager.id);
    await other.run({ type: 'save line', line: lineOf(other), seen: 0 });
    await sendClaim(team.employee);
    expect((await team.employee.book()).doubles).toEqual([]);
  });
});

describe('locked batches', () => {
  test('nothing in one changes, and a correction becomes a new line', async () => {
    const { claimId, exportId, line, id } = await paidLine();
    const { rev } = await lineIn(team, id);
    const tries: Command[] = [
      { type: 'uncollect', lineId: id },
      { type: 'set account', lineIds: [id], account: '1' },
      { type: 'collect', exportId, lineIds: [id] },
      { type: 'send back', claimId, lineId: id, seen: rev, reason: 'x' }
    ];
    for (const command of tries) expect(await refusal(team.bookkeeper.run(command))).not.toBe('allowed');
    expect(await refusal(team.employee.run({ type: 'save line', line: { ...line, amount: 1, splits: [{ ...line.splits[0]!, amount: 1 }] }, seen: rev }))).toBe('no');
    expect(await refusal(team.employee.run({ type: 'remove line', lineId: id }))).toBe('no');
    const locked = await lineIn(team, id);
    await team.bookkeeper.run({ type: 'correct', id: 'fix-1', lineId: id, amount: 1500, reason: 'Typed it wrong' });
    expect(await lineIn(team, id)).toEqual(locked);
    const mine = (await team.employee.book()).expenses.find((e) => e.id === 'fix-1')!;
    expect([mine.amount, mine.homeAmount, mine.correctsId, mine.step]).toEqual([-500, -500, id, 'draft']);
    expect(mine.splits.reduce((n, s) => n + s.amount, 0)).toBe(-500);
    // The correction needs 2 yeses like any other line.
    const claim = crypto.randomUUID();
    await team.employee.run({ type: 'send', claimId: claim, lineIds: ['fix-1'] });
    await approve(team.manager, team.owner, claim);
    await approve(team.bookkeeper, team.owner, claim);
    expect((await lineIn(team, 'fix-1')).step).toBe('cleared');
  });
  test('a correction keeps the rate of the line it corrects', async () => {
    const rate = (id: string, micros: number): Command => ({ type: 'set rate', id, kind: 'currency', code: 'CAD', from: '2026-05-01', micros });
    await team.bookkeeper.run(rate('c1', 700_000));
    const { claimId, ids } = await sendClaim(team.employee, { currency: 'CAD', amount: 10000, reason: 'r' });
    await approve(team.manager, team.owner, claimId);
    await approve(team.bookkeeper, team.owner, claimId);
    await team.bookkeeper.run({ type: 'collect', exportId: 'b', lineIds: ids });
    await team.bookkeeper.run({ type: 'export', exportId: 'b' });
    await team.bookkeeper.run({ type: 'correct', id: 'fix', lineId: ids[0]!, amount: 9000, reason: 'r' });
    await team.bookkeeper.run(rate('c2', 900_000));
    await team.employee.run({ type: 'send', claimId: 'again', lineIds: ['fix'] });
    expect((await lineIn(team, 'fix')).homeAmount).toBe(-700);
  });
  test('a line from years ago can still be corrected', async () => {
    const { exportId, id } = await paidLine();
    await team.bookkeeper.run({ type: 'mark paid', exportId, paidOn: today });
    team.office.desk.now += 3 * 365 * 86_400_000;
    await team.bookkeeper.run({ type: 'correct', id: 'late-fix', lineId: id, amount: 2100, reason: 'r' });
    expect((await team.employee.book()).expenses.find((e) => e.id === 'late-fix')!.amount).toBe(100);
  });
});

describe('sent twice from a phone', () => {
  test('photo, line, and claim arrive once each', async () => {
    const { employee, office } = team;
    const id = crypto.randomUUID();
    const line = lineOf(employee, { receiptId: id });
    const photo = { companyId: employee.companyId, id, name: 'r', hash: '', bytes: photoBytes() };
    const send = async () => {
      await addReceipt(office.desk, employee.person, photo);
      await employee.run({ type: 'save line', line, seen: 0 });
      return employee.run({ type: 'send', claimId: 'c-1', lineIds: [line.id] });
    };
    expect((await send()).repeated).toBe(false);
    expect((await send()).repeated).toBe(true);
    const book = await employee.book();
    expect([book.receipts.length, book.expenses.length, book.claims.length]).toEqual([1, 1, 1]);
    expect(office.stored.size).toBe(1);
  });
  test('both tries at the same moment', async () => {
    const line = lineOf(team.employee);
    const command: Command = { type: 'save line', line, seen: 0 };
    await Promise.all([team.employee.run(command), team.employee.run(command), team.employee.run(command)]);
    expect((await team.employee.book()).expenses).toHaveLength(1);
  });
  test('a retry never brings back a line that was changed or taken out', async () => {
    const line = lineOf(team.employee);
    await team.employee.run({ type: 'save line', line, seen: 0 });
    await team.employee.run({ type: 'remove line', lineId: line.id });
    expect((await team.employee.run({ type: 'save line', line, seen: 0 })).repeated).toBe(true);
    expect((await team.employee.book()).expenses.filter((e) => e.step !== 'void')).toHaveLength(0);
  });
  test('the outbox repeats after a lost answer, and still makes 1 line', async () => {
    const { employee, office } = team;
    const waiting = new Map<string, Waiting>();
    const line = lineOf(employee);
    waiting.set(line.id, { id: line.id, companyId: employee.companyId, email: employee.person.email, piece: null, command: { type: 'save line', line, seen: 0 }, claimId: 'c-9', at: 1, problem: null });
    let lost = 2;
    const carrier: Carrier = {
      list: async () => [...waiting.values()],
      save: async (item) => waiting.set(item.id, item),
      drop: async (id) => waiting.delete(id),
      upload: async () => ({ ok: true, said: '' }),
      command: async (companyId, command) => {
        const done = await runCommand(office.desk, employee.person, { companyId, command });
        // It got through, but the answer never came back.
        if (lost-- > 0) throw new Offline();
        return { ok: true, said: done.said };
      }
    };
    for (let i = 0; i < 4; i++) await deliver(carrier);
    expect(waiting.size).toBe(0);
    const book = await employee.book();
    expect([book.expenses.length, book.claims.length, book.expenses[0]!.step]).toEqual([1, 1, 'manager']);
  });
});

describe('2 people at once', () => {
  test('the second one hears what the first one did', async () => {
    const { claimId, ids } = await sendClaim(team.employee);
    const id = ids[0]!;
    const { rev } = await lineIn(team, id);
    const results = await Promise.allSettled([
      team.manager.run({ type: 'approve', claimId, seen: { [id]: rev } }),
      team.owner.run({ type: 'send back', claimId, lineId: id, seen: rev, reason: 'Hold on' })
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    const lost = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(String(lost.reason)).toMatch(/(Mara Manager already approved|Olive Owner already sent back) Tin Cup Hardware at/);
    const book = await team.owner.book();
    expect(book.approvals.filter((a) => a.expenseId === id)).toHaveLength(1);
  });
  test('a line that changed meanwhile has to be read again', async () => {
    const { claimId, ids, lines } = await sendClaim(team.employee);
    await team.employee.run({ type: 'save line', line: { ...lines[0]!, amount: 9000, reason: 'r', splits: [{ ...lines[0]!.splits[0]!, amount: 9000 }] }, seen: 2 });
    expect(await refusal(team.manager.run({ type: 'approve', claimId, seen: { [ids[0]!]: 2 } }))).toBe('late');
  });
  test('2 bookkeepers can’t both open a batch', async () => {
    const ids = [];
    for (const shop of ['One', 'Two']) {
      const sent = await sendClaim(team.employee, { shop });
      await approve(team.manager, team.owner, sent.claimId);
      await approve(team.bookkeeper, team.owner, sent.claimId);
      ids.push(sent.ids[0]!);
    }
    const both = await Promise.all([
      refusal(team.bookkeeper.run({ type: 'collect', exportId: 'x1', lineIds: [ids[0]!] })),
      refusal(team.owner.run({ type: 'collect', exportId: 'x2', lineIds: [ids[1]!] }))
    ]);
    expect(both.sort()).toEqual(['allowed', 'late']);
    expect((await team.owner.book()).exports).toHaveLength(1);
  });
  test('2 claims sent at once get 2 numbers', async () => {
    await Promise.all([sendClaim(team.employee), sendClaim(team.manager)]);
    expect((await team.owner.book()).claims.map((c) => c.no).sort()).toEqual([1, 2]);
  });
});

describe('the history only grows', () => {
  test('each step keeps who, when, and what was there before', async () => {
    const { claimId, ids } = await sendClaim(team.employee);
    await approve(team.manager, team.owner, claimId);
    const changes = (await team.owner.book()).changes.filter((c) => c.expenseId === ids[0]).sort((a, b) => a.seq - b.seq);
    expect(changes.map((c) => [c.seq, c.kind, c.memberId])).toEqual([
      [1, 'added', team.employee.id], [2, 'sent', team.employee.id], [3, 'approved', team.manager.id]
    ]);
  });
  test('no code path rewrites it', async () => {
    const { claimId } = await sendClaim(team.employee);
    await approve(team.manager, team.owner, claimId);
    const book = await team.owner.book();
    for (const table of ['approvals', 'changes', 'claims', 'rates'] as const)
      await expect(
        savePlan(team.office.db, team.owner.companyId, { writes: [{ table, op: 'update', row: book[table][0] } as never], notices: [], said: '' })
      ).rejects.toThrow('only be added');
    await expect(
      savePlan(team.office.db, 'another', { writes: [{ table: 'comments', op: 'insert', row: { companyId: 'x' } } as never], notices: [], said: '' })
    ).rejects.toThrow('its own company');
  });
});

describe('text and rules', () => {
  test('scripts don’t get in, words do', async () => {
    expect(cleanText('Hi <script>alert(1)</script>there')).toBe('Hi there');
    expect(cleanText('<scr<script>x</script>ipt>alert(1)</script>')).not.toMatch(/<|script>/i);
    expect(cleanText('<img src=x onerror=alert(1)>ok')).toBe('ok');
    expect(cleanLine('a\u202eb\u0000c\nd')).toBe('a b c d');
    expect(cleanText('2 < 3 & 4 > 1')).toBe('2 < 3 & 4 > 1');
    const { claimId, ids } = await sendClaim(team.employee, { shop: 'Shop<script>x</script>', purpose: '<b>Glue</b>' });
    await team.manager.run({ type: 'comment', id: 'n1', claimId, lineId: null, body: 'Ok <svg onload=x></svg>' });
    await team.manager.run({ type: 'send back', claimId, lineId: ids[0]!, seen: 2, reason: 'Why? <iframe src=x></iframe>' });
    const all = JSON.stringify(await team.owner.book());
    expect(all).not.toMatch(/<(script|b|svg|iframe)/);
    expect(all).toContain('Glue');
  });
  test('a rule never blocks someone with a reason, and keeps its words', async () => {
    const dinner = { categoryId: `${team.owner.companyId}.dinner`, amount: 6100, receiptId: await photograph(team.office, team.employee) };
    await expect(sendClaim(team.employee, dinner)).rejects.toThrow('Dinner is up to $45 a person. This was $61.');
    const { ids } = await sendClaim(team.employee, { ...dinner, reason: 'Nothing else was open' });
    expect((await lineIn(team, ids[0]!)).flags).toHaveLength(1);
    expect((await sendClaim(team.employee, { ...dinner, people: 2 })).ids).toHaveLength(1);
  });
});

describe('email', () => {
  const kinds = () => team.office.mail.map((m) => m.subject);
  test('sent back, paid, and 1 arrival a day', async () => {
    const before = team.office.mail.length;
    const { claimId, ids } = await sendClaim(team.employee);
    await sendClaim(team.employee, { shop: 'Else' });
    expect(kinds().slice(before)).toEqual(['Emil Employee sent you a claim']);
    await team.manager.run({ type: 'send back', claimId, lineId: ids[0]!, seen: 2, reason: 'Is <this> right?' });
    const back = team.office.mail.at(-1)!;
    expect([back.to, back.subject]).toEqual([team.employee.person.email, '1 line of claim 1 is back with you']);
    const { exportId } = await paidLine();
    await team.bookkeeper.run({ type: 'mark paid', exportId, paidOn: today });
    expect(kinds().at(-1)).toBe('$20.00 paid back on May 29, 2026');
    team.office.desk.now += 86_400_000;
    await sendClaim(team.employee, { shop: 'Tomorrow' });
    expect(kinds().at(-1)).toBe('Emil Employee sent you a claim');
  });
  test('never more than 100 a day, and the action is saved without it', async () => {
    const { db, desk } = team.office;
    const places = await Promise.all(Array.from({ length: 120 }, () => takePlace(db, desk.now, 'test')));
    expect(places.filter((p) => p === 'limit').length).toBeGreaterThan(20);
    const { n } = team.office.sqlite.prepare('select count(*) n from email').get() as { n: number };
    expect(n).toBe(petty.limits.emailsPerDay);
    const { claimId, ids } = await sendClaim(team.employee);
    const ran = await team.manager.run({ type: 'send back', claimId, lineId: ids[0]!, seen: 2, reason: 'x' });
    expect(ran.email).toBe('limit');
    expect((await lineIn(team, ids[0]!)).step).toBe('returned');
  });
  test('a failed email doesn’t undo anything', async () => {
    team.office.desk.send = async () => Promise.reject(new Error('down'));
    const { claimId, ids } = await sendClaim(team.employee);
    const ran = await team.manager.run({ type: 'send back', claimId, lineId: ids[0]!, seen: 2, reason: 'x' });
    expect([ran.email, (await lineIn(team, ids[0]!)).step]).toEqual(['failed', 'returned']);
  });
});

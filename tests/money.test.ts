import { describe, expect, test } from 'vitest';
import { csvRows, defaultColumns, makeCsv, safeCell } from '~/core/csv';
import { allocate, convert, money, perUnit, plainMoney, readMoney } from '~/core/money';
import { partOf, report, selectLines, type Filters, type ReportBy } from '~/core/reports';
import { visibleBook } from '~/core/book';
import { sampleBook, sampleNow } from '~/sample/build';
import { approve, lineIn, lineOf, newTeam, refusal, sendClaim, join } from './kit';

const add = (list: number[]) => list.reduce((a, b) => a + b, 0);

describe('no cent is lost', () => {
  test('splits of any amount add up, in any currency', () => {
    let seed = 7;
    const next = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
    for (let i = 0; i < 4000; i++) {
      const total = next(99_999_999) * (i % 3 ? 1 : -1);
      const weights = Array.from({ length: 1 + next(9) }, () => 1 + next(10_000_000));
      const parts = allocate(total, weights);
      expect(add(parts)).toBe(total);
      expect(parts.every(Number.isSafeInteger)).toBe(true);
    }
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(100, [0, 0])).toEqual([0, 0]);
  });

  test('yen and dinars have their own smallest unit', () => {
    expect(convert(1000, 'JPY', 'USD', 6_410)).toBe(641); // ¥1,000 at 0.00641 is $6.41
    expect(convert(641, 'USD', 'JPY', 156_006_240)).toBe(1000);
    expect(convert(1234, 'KWD', 'USD', 3_250_000)).toBe(401); // 1.234 at 3.25 is 4.0105
    expect(readMoney('6100', 'JPY')).toBe(6100);
    expect(readMoney('61.50', 'JPY')).toBeNull();
    expect(money(6100, 'JPY')).toBe('¥6,100');
    expect(plainMoney(5, 'USD')).toBe('0.05');
    expect(readMoney('1,184.07', 'USD')).toBe(118407);
    for (const odd of ['', '.', '1,18', '1e3', '0x10', '12.345', '1 2,3', 'NaN']) expect(readMoney(odd, 'USD')).toBeNull();
  });

  test('half a cent rounds away from zero, also for corrections', () => {
    expect(convert(1, 'CAD', 'USD', 500_000)).toBe(1);
    expect(convert(-1, 'CAD', 'USD', 500_000)).toBe(-1);
    expect(perUnit(10, 725_000, 'USD')).toBe(73);
  });

  test('a yen line, split over 3 projects, keeps every cent', async () => {
    const team = await newTeam();
    const { companyId } = team.owner;
    for (const id of ['p2', 'p3']) await team.owner.run({ type: 'save project', id, name: id, active: true });
    await team.bookkeeper.run({ type: 'set rate', id: 'r1', kind: 'currency', code: 'JPY', from: '2026-05-14', micros: 6_410 });
    const splits = [`${companyId}.general`, 'p2', 'p3'].map((projectId, i) => ({ projectId, amount: i ? 333 : 334 }));
    const { ids } = await sendClaim(team.employee, { currency: 'JPY', amount: 1000, splits });
    const line = await lineIn(team, ids[0]!);
    expect([line.homeAmount, line.rateMicros, line.rateDate, line.rateBy]).toEqual([641, 6_410, '2026-05-01', team.bookkeeper.id]);
    expect(add(splits.map((s) => partOf(line, s.projectId)!.home!))).toBe(641);
    expect(add(csvRows(await team.owner.book(), [line]).map((r) => r.home!))).toBe(641);
    const wrong = lineOf(team.employee, { amount: 1000, splits: [{ projectId: 'p2', amount: 500 }, { projectId: 'p3', amount: 499 }] });
    expect(await refusal(team.employee.run({ type: 'save line', line: wrong, seen: 0 }))).toBe('no');
    for (const amount of [10.5, -5, 0, Number.NaN, 1e15])
      expect(await refusal(team.employee.run({ type: 'save line', line: lineOf(team.employee, { amount }), seen: 0 }))).toBe('no');
  });

  test('1 receipt shared with coworkers adds up to the receipt', async () => {
    const team = await newTeam();
    const other = await join(team.office, team.owner, 'Otto Other', 'employee', team.manager.id);
    const line = lineOf(team.employee, {
      amount: 10001,
      splits: [{ projectId: `${team.owner.companyId}.general`, amount: 10001 }],
      shares: [{ lineId: crypto.randomUUID(), memberId: other.id, amount: 3333 }]
    });
    await team.employee.run({ type: 'save line', line, seen: 0 });
    const mine = (await team.employee.book()).expenses[0]!;
    const theirs = (await other.book()).expenses[0]!;
    expect([mine.amount, theirs.amount]).toEqual([6668, 3333]);
    expect((await other.book()).doubles).toEqual([]);
  });
});

describe('rates', () => {
  test('a drive uses the rate of its own day, before and after a change', async () => {
    const team = await newTeam();
    const drive = { categoryId: `${team.owner.companyId}.mileage`, distanceTenths: 1284, fromPlace: 'Shop', toPlace: 'Santa Fe', amount: 1 };
    await team.bookkeeper.run({ type: 'set rate', id: 'm2', kind: 'mileage', code: '', from: '2026-05-20', micros: 760_000 });
    const old = await sendClaim(team.employee, { ...drive, date: '2026-05-19' });
    const fresh = await sendClaim(team.employee, { ...drive, date: '2026-05-20' });
    expect((await lineIn(team, old.ids[0]!)).amount).toBe(9309); // 128.4 × 0.725
    expect((await lineIn(team, fresh.ids[0]!)).amount).toBe(9758); // 128.4 × 0.76
    await team.bookkeeper.run({ type: 'set rate', id: 'm3', kind: 'mileage', code: '', from: '2026-05-01', micros: 900_000 });
    expect((await lineIn(team, old.ids[0]!)).amount).toBe(9309);
  });

  test('a month without a rate waits, and a set rate fills it in', async () => {
    const team = await newTeam();
    const { claimId, ids } = await sendClaim(team.employee, { currency: 'CAD', amount: 10000 });
    await approve(team.manager, team.owner, claimId);
    expect((await lineIn(team, ids[0]!)).homeAmount).toBeNull();
    expect(await refusal(approve(team.bookkeeper, team.owner, claimId))).toBe('no');
    await team.bookkeeper.run({ type: 'set rate', id: 'c1', kind: 'currency', code: 'CAD', from: '2026-05-01', micros: 731_200 });
    expect((await lineIn(team, ids[0]!)).homeAmount).toBe(7312);
    await approve(team.bookkeeper, team.owner, claimId);
    await team.bookkeeper.run({ type: 'set rate', id: 'c2', kind: 'currency', code: 'CAD', from: '2026-05-01', micros: 800_000 });
    expect((await lineIn(team, ids[0]!)).homeAmount).toBe(7312);
  });

  test('a claim that only passes the limit once it has a rate still sees the owner', async () => {
    const team = await newTeam();
    const { claimId, ids } = await sendClaim(team.employee, { currency: 'CAD', amount: 100000, reason: 'r' });
    await approve(team.manager, team.owner, claimId);
    await team.bookkeeper.run({ type: 'set rate', id: 'c1', kind: 'currency', code: 'CAD', from: '2026-05-01', micros: 731_200 });
    await approve(team.bookkeeper, team.owner, claimId);
    expect((await lineIn(team, ids[0]!)).step).toBe('owner');
  });
});

describe('files for a spreadsheet', () => {
  test('nothing a person types runs as a formula', () => {
    for (const evil of ['=1+1', '+1+1', '-1+1', '@SUM(A1)', '\t=1', ' =1', '\n=1', '|cmd', '%0A', '＝1+1', '\u00a0=1'])
      expect(safeCell(evil).replace(/^"/, '')).toMatch(/^'/);
    expect(safeCell('-61.00')).toBe('-61.00');
    expect(safeCell('Joe "Tiny" Baca, Jr.')).toBe('"Joe ""Tiny"" Baca, Jr."');
  });

  test('in a real export, in every column', async () => {
    const team = await newTeam();
    await sendClaim(team.employee, { shop: '=HYPERLINK("http://x","y")', purpose: '@cmd', reason: '+1' });
    const book = await team.owner.book();
    const csv = makeCsv(book, book.expenses, defaultColumns);
    expect(csv).toContain(`"'=HYPERLINK(""http://x"",""y"")"`);
    expect(csv).toContain(",'@cmd,");
    expect(csv.split('\r\n')[1]).not.toMatch(/(^|,)"?[=+@]/);
  });
});

describe('every total is its lines', () => {
  const full = sampleBook();
  for (const who of full.members.filter((m) => ['owner', 'manager', 'bookkeeper'].includes(m.role)).concat(full.members.find((m) => m.role === 'employee')!)) {
    test(`for ${who.name}, ${who.role}`, () => {
      const book = visibleBook(full, who, sampleNow);
      const bases: Filters[] = [{}, { only: 'approved' }, { only: 'sent' }, { month: '2026-04' }, { project: book.projects[1]!.id, only: 'approved' }];
      for (const base of bases)
        for (const by of ['project', 'category', 'person', 'month'] as ReportBy[]) {
          const table = report(book, by, base);
          for (const row of table.rows) {
            const lines = selectLines(book, row.filters);
            expect(row.count).toBe(lines.length);
            expect(row.total).toBe(add(lines.map((l) => l.home ?? 0)));
          }
          expect(add(table.rows.map((r) => r.total))).toBe(table.total);
          expect(table.total).toBe(add(selectLines(book, base).map((l) => l.home ?? 0)));
        }
    });
  }
});

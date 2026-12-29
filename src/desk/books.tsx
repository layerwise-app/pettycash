import { useRef, useState } from 'react';
import {
  canDecide,
  homeTotal,
  holdersOf,
  linesOf,
  nameOf,
  todayIn
} from '~/core/book';
import { columns as allColumns } from '~/core/csv';
import { longDay, longMonth, monthOf, shortDay, since } from '~/core/dates';
import { plural } from '~/core/text';
import type { Batch, Expense } from '~/core/types';
import { SendBack } from './claim';
import { useDesk } from './context';
import { makeZip, saveCsv, saveFile, savePdf } from './download';
import { DoublePair, Thumb } from './receipt';
import { RateForm } from './settings';
import { RuleNote, Stack } from './sheets';
import { cx, Dialog, Field, Go, LineSum, Sum, holdSheet, useRun } from './ui';

/** The bookkeeper's pink sheets: check, collect, export, and mark paid. */
export function Books() {
  const { book, me, now, place, go } = useDesk();
  const today = todayIn(book, now());
  const tab = ['check', 'batch', 'done'].includes(place.search.tab ?? '') ? place.search.tab! : 'check';
  const byDate = (a: Expense, b: Expense) => a.date.localeCompare(b.date);
  const toCheck = book.expenses.filter((e) => e.step === 'books').sort(byDate);
  const cleared = book.expenses.filter((e) => e.step === 'cleared').sort(byDate);
  const open = book.exports.find((e) => e.status === 'open');
  const inOpen = book.expenses.filter((e) => e.exportId === open?.id && open).sort(byDate);
  const locked = book.exports.filter((e) => e.status !== 'open').sort((a, b) => b.no - a.no);
  const waiting = locked.filter((e) => e.status === 'exported').length;
  const tabs: [string, string, number][] = [
    ['check', 'To check', new Set(toCheck.map((l) => l.claimId)).size],
    ['batch', 'Batch', cleared.length + inOpen.length],
    ['done', 'Exported', waiting]
  ];
  const claims = book.claims
    .map((claim) => ({ claim, lines: toCheck.filter((l) => l.claimId === claim.id) }))
    .filter((c) => c.lines.length)
    .sort((a, b) => a.claim.no - b.claim.no);

  // Months that need a rate before their lines can be checked.
  const missing = [
    ...new Set(
      book.expenses
        .filter((e) => e.homeAmount === null && e.step !== 'void')
        .map((e) => `${e.currency}|${monthOf(e.date)}`)
    )
  ].map((k) => k.split('|') as [string, string]);

  return (
    <div>
      <h1 className='page-title mb-4'>The books</h1>
      <div className='mb-6 flex flex-wrap border-b-[1.5px] border-[var(--print)]' role='group' aria-label='Part of the books'>
        {tabs.map(([id, word, count]) => (
          <Go
            key={id}
            to='books'
            search={{ tab: id === 'check' ? undefined : id }}
            aria-current={id === tab ? 'true' : undefined}
            className={cx(
              'inline-flex min-h-12 items-center gap-2 px-4 font-semibold no-underline max-sm:flex-1 max-sm:justify-center max-sm:px-2',
              id === tab ? 'bg-[var(--print)] text-white' : 'hover:underline hover:underline-offset-4'
            )}
          >
            {word}
            {count ? <span className='count count-pink'>{count}</span> : null}
          </Go>
        ))}
      </div>

      {missing.map(([code, month]) => (
        <div key={code + month} className='rule mb-5 max-w-[640px]'>
          <p className='wrong mb-2'>
            {code} has no rate for {longMonth(month)}. Lines in {code} wait for it.
          </p>
          <RateForm kind='currency' code={code} month={month} />
        </div>
      ))}

      {tab === 'check' ? (
        claims.length ? (
          <ul className='grid gap-8'>
            {claims.map(({ claim, lines }) => (
              <CheckClaim key={claim.id} claimId={claim.id} lines={lines} today={today} />
            ))}
          </ul>
        ) : (
          <Nothing title='Nothing to check'>
            Approved claims arrive here as pink sheets.{' '}
            {cleared.length ? `${plural(cleared.length, 'checked line')} can go into a batch.` : ''}
            {cleared.length ? (
              <button type='button' className='btn mt-4 flex' onClick={() => go('books', { search: { tab: 'batch' } })}>
                Open the batch
              </button>
            ) : null}
          </Nothing>
        )
      ) : null}

      {tab === 'batch' ? <OpenBatch open={open} cleared={cleared} inOpen={inOpen} /> : null}

      {tab === 'done' ? (
        locked.length ? (
          <ul className='grid gap-6'>
            {locked.map((batch) => (
              <BatchSheet key={batch.id} batch={batch} />
            ))}
          </ul>
        ) : (
          <Nothing title='No batch exported yet'>
            Once you export a batch, it’s locked and listed here until you mark it paid.
          </Nothing>
        )
      ) : null}
      {me.role === 'owner' || me.role === 'bookkeeper' ? null : <p className='wrong'>Only bookkeepers and owners work here.</p>}
    </div>
  );
}

const Nothing = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className='max-w-[640px] border-[1.5px] border-dashed border-[var(--print)] px-6 py-10'>
    <h2 className='part-title mb-1'>{title}</h2>
    <div>{children}</div>
  </div>
);

function CheckClaim({ claimId, lines, today }: { claimId: string; lines: Expense[]; today: string }) {
  const { book, me, now } = useDesk();
  const { run, busy } = useRun();
  const [back, setBack] = useState<Expense | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const claim = book.claims.find((c) => c.id === claimId)!;
  const all = linesOf(book, claimId).length;
  const mine = lines.filter((l) => canDecide(book, me, l, today));
  const own = claim.memberId === me.id;
  const others = holdersOf(book, lines[0]!, today).filter((m) => m.id !== me.id);
  const approval = book.approvals
    .filter((a) => a.claimId === claimId && a.step === 'manager' && a.decision === 'approved')
    .sort((a, b) => b.at - a.at)[0];
  return (
    <li>
      <Stack sheet='pink' ref={sheet}>
        <div className='stub'>
          <h2 className='slab text-[22px] leading-tight'>{nameOf(book, claim.memberId)}</h2>
          <p className='text-[15px]'>
            Claim <span className='sum'>{claim.no}</span>
            {approval ? `, approved by ${nameOf(book, approval.memberId)} ${since(approval.at, now(), book.company.timeZone)}` : ''}
          </p>
        </div>
        <div className='perforation' />
        <div className='page'>
          <ul className='lines'>
            {lines.map((line) => (
              <li key={line.id} className='grid grid-cols-[46px_minmax(0,1fr)] items-start gap-x-4 gap-y-2 border-b border-[var(--print)] py-3 lg:grid-cols-[46px_minmax(0,1.2fr)_minmax(0,1.3fr)_110px_120px] lg:gap-x-6'>
                <div>
                  <Go to='claim' id={claimId} search={{ line: line.id }} aria-label={`Open the receipt from ${line.shop}`}>
                    <Thumb line={line} />
                  </Go>
                </div>
                <div className='min-w-0'>
                  <Go to='claim' id={claimId} search={{ line: line.id }} className='font-[650] no-underline hover:underline'>
                    {line.shop}
                  </Go>
                  <span className='pen block text-[15px]'>{line.purpose}</span>
                  <span className='block text-[14px]'>
                    {shortDay(line.date)}, {book.categories.find((c) => c.id === line.categoryId)?.name},{' '}
                    {line.splits.map((s) => book.projects.find((p) => p.id === s.projectId)?.name).join(' and ')}
                  </span>
                </div>
                <div className='col-span-2 grid gap-2 max-lg:empty:hidden lg:col-span-1'>
                  {line.flags.length ? <RuleNote flags={line.flags} reason={line.reason || line.statement} /> : null}
                  {book.doubles.filter((d) => d.lineId === line.id).map((d, i) => (
                    <DoublePair key={i} line={line} double={d} />
                  ))}
                </div>
                <div className='col-start-2 lg:col-start-auto'>
                  <Account line={line} />
                </div>
                <div className='col-start-2 flex items-baseline justify-between gap-3 lg:col-start-auto lg:grid lg:justify-stretch lg:justify-items-end'>
                  <LineSum line={line} />
                  {mine.includes(line) ? (
                    <button type='button' className='words' onClick={() => setBack(line)}>
                      Send back
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          <div className='flex flex-wrap items-center justify-between gap-4 pt-4'>
            {own ? (
              <p className='max-w-[44ch] font-semibold'>
                This is your own claim.{' '}
                {others.length ? `${others[0]!.name} has to check it.` : 'Someone else has to check it.'}
              </p>
            ) : (
              <button
                type='button'
                className='btn btn-main'
                disabled={busy || !mine.length}
                onClick={async () => {
                  const tearOff = holdSheet(sheet.current);
                  const outcome = await run({
                    type: 'approve',
                    claimId,
                    seen: Object.fromEntries(mine.map((l) => [l.id, l.rev]))
                  });
                  if (outcome.ok) tearOff();
                }}
              >
                {mine.length === 1 ? 'Checked' : `Checked, all ${mine.length}`}
              </button>
            )}
            <p className='flex items-baseline gap-3'>
              <span className='label'>{lines.length < all ? `${lines.length} of ${all} lines` : 'Total'}</span>
              <Sum amount={homeTotal(lines)} currency={book.company.currency} className='text-[24px]' />
            </p>
          </div>
        </div>
      </Stack>
      <SendBack line={back} onClose={() => setBack(null)} />
    </li>
  );
}

/** The account code comes from the category. The bookkeeper can change it. */
function Account({ line }: { line: Expense }) {
  const { run } = useRun();
  const [text, setText] = useState(line.account);
  const save = () => {
    if (text.trim() && text !== line.account)
      void run({ type: 'set account', lineIds: [line.id], account: text }).then((o) => {
        if (!o.ok) setText(line.account);
      });
    else setText(line.account);
  };
  return (
    <Field label='Account'>
      <input
        className='sum !text-[16px]'
        value={text}
        maxLength={24}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
    </Field>
  );
}

function OpenBatch({ open, cleared, inOpen }: { open?: Batch; cleared: Expense[]; inOpen: Expense[] }) {
  const { book } = useDesk();
  const { run, busy } = useRun();
  const [off, setOff] = useState<string[]>([]);
  const newId = useRef(crypto.randomUUID());
  const picked = cleared.filter((l) => !off.includes(l.id));
  const { currency } = book.company;
  if (!cleared.length && !inOpen.length)
    return <Nothing title='Nothing to collect'>Lines you have checked wait here until you put them in a batch.</Nothing>;
  return (
    <div className='grid items-start gap-x-10 gap-y-8 lg:grid-cols-2'>
      <section aria-labelledby='ready'>
        <h2 id='ready' className='part-title mb-2'>
          Checked and ready
        </h2>
        {cleared.length ? (
          <>
            <ul className='border-t-[1.5px] border-[var(--print)]'>
              {cleared.map((line) => (
                <li key={line.id} className='border-b border-[var(--print)]'>
                  <label className='grid cursor-pointer grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-3 py-2.5'>
                    <span className='check !min-h-0'>
                      <input
                        type='checkbox'
                        checked={!off.includes(line.id)}
                        onChange={() => setOff((o) => (o.includes(line.id) ? o.filter((id) => id !== line.id) : [...o, line.id]))}
                      />
                    </span>
                    <BatchLine line={line} />
                    <LineSum line={line} />
                  </label>
                </li>
              ))}
            </ul>
            <button
              type='button'
              className='btn btn-main mt-4'
              disabled={busy || !picked.length}
              onClick={() =>
                void run({ type: 'collect', exportId: open?.id ?? newId.current, lineIds: picked.map((l) => l.id) }).then(
                  () => (newId.current = crypto.randomUUID())
                )
              }
            >
              {open ? `Add ${plural(picked.length, 'line')} to batch ${open.no}` : `Start a batch with ${plural(picked.length, 'line')}`}
            </button>
          </>
        ) : (
          <p className='hint'>Every checked line is in the batch.</p>
        )}
      </section>
      {open ? (
        <Stack sheet='pink'>
          <div className='stub'>
            <h2 className='slab text-[22px]'>Batch {open.no}</h2>
            <p className='text-[15px]'>{plural(inOpen.length, 'line')}, still open</p>
          </div>
          <div className='perforation' />
          <div className='page'>
            {inOpen.length ? (
              <ul className='lines'>
                {inOpen.map((line) => (
                  <li key={line.id} className='grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 border-b border-[var(--print)] py-2.5'>
                    <BatchLine line={line} />
                    <span className='grid justify-items-end'>
                      <LineSum line={line} />
                      <button type='button' className='words text-[15px]' disabled={busy} onClick={() => void run({ type: 'uncollect', lineId: line.id })}>
                        Take out
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Nothing in it yet.</p>
            )}
            <div className='total'>
              <span className='label'>Total</span>
              <Sum amount={homeTotal(inOpen)} currency={currency} />
            </div>
            <p className='my-4'>
              Exporting locks these lines. If something is wrong later, the correction becomes a new line.
            </p>
            <button
              type='button'
              className='btn btn-main w-full'
              disabled={busy || !inOpen.length}
              onClick={async () => {
                const outcome = await run({ type: 'export', exportId: open.id });
                if (outcome.ok) saveCsv(book, inOpen, book.company.csvColumns, `batch-${open.no}`);
              }}
            >
              Export and lock batch {open.no}
            </button>
          </div>
        </Stack>
      ) : null}
    </div>
  );
}

const BatchLine = ({ line }: { line: Expense }) => {
  const { book } = useDesk();
  return (
    <span className='min-w-0'>
      <b className='block truncate font-[650]'>{nameOf(book, line.memberId)}</b>
      <span className='block truncate text-[15px]'>
        {shortDay(line.date)}, {line.shop}
      </span>
    </span>
  );
};

function BatchSheet({ batch }: { batch: Batch }) {
  const { book, now, receiptBytes, say } = useDesk();
  const { run, busy } = useRun();
  const today = todayIn(book, now());
  const lines = book.expenses.filter((e) => e.exportId === batch.id);
  const [paidOn, setPaidOn] = useState(today);
  const [working, setWorking] = useState('');
  const [arranging, setArranging] = useState(false);
  const { currency, csvColumns, timeZone } = book.company;
  const people = [...new Set(lines.map((l) => l.memberId))]
    .map((id) => ({ id, name: nameOf(book, id), own: lines.filter((l) => l.memberId === id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const claims = book.claims.filter((c) => lines.some((l) => l.claimId === c.id));
  const work = async (what: string, job: () => Promise<void> | void) => {
    setWorking(what);
    try {
      await job();
    } catch (error) {
      say(error instanceof Error ? error.message : 'The file wasn’t made. Try again.', true);
    } finally {
      setWorking('');
    }
  };
  return (
    <li>
      <Stack sheet='pink'>
        <div className='stub'>
          <h2 className='slab text-[22px]'>Batch {batch.no}</h2>
          <p className='text-[15px]'>
            Exported {since(batch.exportedAt!, now(), timeZone)} and locked
            {batch.paidOn ? `, paid on ${longDay(batch.paidOn)}` : ''}
          </p>
        </div>
        <div className='perforation' />
        <div className='page grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]'>
          <div>
            <table className='ledger'>
              <thead>
                <tr>
                  <th>Pay back to</th>
                  <th className='num'>Lines</th>
                  <th className='num'>{currency}</th>
                </tr>
              </thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.id}>
                    <td className='!py-1.5'>{p.name}</td>
                    <td className='num sum !py-1.5 !font-normal'>{p.own.length}</td>
                    <td className='num !py-1.5'>
                      <Sum amount={homeTotal(p.own)} currency={currency} />
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className='font-[650]'>Total</td>
                  <td className='num sum'>{lines.length}</td>
                  <td className='num'>
                    <Sum amount={homeTotal(lines)} currency={currency} className='text-[22px]' />
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div className='grid content-start gap-5'>
            {batch.status === 'exported' ? (
              <form
                className='grid gap-3 border-[1.5px] border-[var(--print)] bg-white p-4'
                onSubmit={(e) => {
                  e.preventDefault();
                  void run({ type: 'mark paid', exportId: batch.id, paidOn });
                }}
              >
                <p>
                  Pay everyone the way you always do. <b>Petty Cash doesn’t move money.</b> Then write down the day here.
                </p>
                <div className='flex flex-wrap items-end gap-4'>
                  <Field label='Paid on'>
                    <input type='date' max={today} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
                  </Field>
                  <button className='btn btn-main' disabled={busy || !paidOn}>
                    Mark it paid
                  </button>
                </div>
              </form>
            ) : null}
            <div>
              <h3 className='label mb-2'>Files</h3>
              <div className='flex flex-wrap gap-2'>
                <button type='button' className='btn btn-small' disabled={!!working} onClick={() => void work('csv', () => saveCsv(book, lines, csvColumns, `batch-${batch.no}`))}>
                  CSV
                </button>
                <button
                  type='button'
                  className='btn btn-small'
                  disabled={!!working}
                  onClick={() =>
                    void work('Making the zip…', async () => {
                      const zip = await makeZip(book, lines, csvColumns, receiptBytes, (n, of) => setWorking(`${n} of ${of}`));
                      saveFile(`batch-${batch.no}.zip`, zip, 'application/zip');
                    })
                  }
                >
                  Zip with receipts
                </button>
                <button type='button' className='btn btn-small' onClick={() => setArranging(true)}>
                  Arrange the columns
                </button>
              </div>
              <p className='hint mt-1 min-h-6' aria-live='polite'>
                {working && working !== 'csv' ? working : ''}
              </p>
              <details>
                <summary className='min-h-10 cursor-pointer py-2 font-semibold'>1 PDF for each claim</summary>
                <div className='flex flex-wrap gap-x-5 gap-y-1'>
                  {claims.map((claim) => (
                    <button
                      key={claim.id}
                      type='button'
                      className='words'
                      disabled={!!working}
                      onClick={() =>
                        void work(`Making claim ${claim.no}…`, () =>
                          savePdf(book, claim, receiptBytes, lines.filter((l) => l.claimId === claim.id))
                        )
                      }
                    >
                      Claim {claim.no}, {nameOf(book, claim.memberId)}
                    </button>
                  ))}
                </div>
              </details>
            </div>
          </div>
        </div>
      </Stack>
      <Columns open={arranging} onClose={() => setArranging(false)} lines={lines} />
    </li>
  );
}

function Columns({ open, onClose, lines }: { open: boolean; onClose: () => void; lines: Expense[] }) {
  const { book } = useDesk();
  const { run, busy } = useRun();
  const [ids, setIds] = useState(book.company.csvColumns);
  const move = (index: number, by: number) =>
    setIds((list) => {
      const next = [...list];
      const [id] = next.splice(index, 1);
      next.splice(index + by, 0, id!);
      return next;
    });
  const chosen = ids.flatMap((id) => allColumns.find((c) => c.id === id) ?? []);
  const rest = allColumns.filter((c) => !ids.includes(c.id));
  const first = lines[0];
  return (
    <Dialog open={open} onClose={onClose} title='Columns of the CSV' wide>
      <p className='mb-4'>The order here is the order in the file. It’s kept for the next export.</p>
      <div className='grid gap-8 sm:grid-cols-2'>
        <ol className='border-t-[1.5px] border-[var(--print)]'>
          {chosen.map((column, i) => (
            <li key={column.id} className='flex items-center gap-1 border-b border-[var(--print)]'>
              <span className='sum w-7 text-[14px]'>{i + 1}</span>
              <span className='min-w-0 flex-1'>
                {column.name}
                {first ? (
                  <span className='block truncate text-[13px] text-[var(--hint)]'>
                    {column.value(book, { line: first, split: first.splits[0]!, home: first.homeAmount, part: 0 }) || 'empty'}
                  </span>
                ) : null}
              </span>
              <button type='button' className='h-11 w-10 font-bold hover:bg-[var(--desk)] disabled:invisible' disabled={!i} aria-label={`Move ${column.name} up`} onClick={() => move(i, -1)}>
                ↑
              </button>
              <button type='button' className='h-11 w-10 font-bold hover:bg-[var(--desk)] disabled:invisible' disabled={i === chosen.length - 1} aria-label={`Move ${column.name} down`} onClick={() => move(i, 1)}>
                ↓
              </button>
              <button type='button' className='words px-1' aria-label={`Leave out ${column.name}`} disabled={chosen.length === 1} onClick={() => setIds((l) => l.filter((id) => id !== column.id))}>
                Leave out
              </button>
            </li>
          ))}
        </ol>
        <div>
          <h3 className='label mb-2'>Not in the file</h3>
          <div className='keys'>
            {rest.map((column) => (
              <button key={column.id} type='button' className='key' onClick={() => setIds((l) => [...l, column.id])}>
                Add {column.name}
              </button>
            ))}
            {rest.length ? null : <p className='hint'>Every column is in the file.</p>}
          </div>
          <button
            type='button'
            className='btn btn-main mt-6'
            disabled={busy}
            onClick={() => void run({ type: 'save columns', columns: ids }).then((o) => o.ok && onClose())}
          >
            Save the columns
          </button>
        </div>
      </div>
    </Dialog>
  );
}


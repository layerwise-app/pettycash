import { useRef, useState } from 'react';
import {
  firstName,
  homeTotal,
  linesOf,
  mainStep,
  sheetOf,
  todayIn
} from '~/core/book';
import { shortDay } from '~/core/dates';
import { checkRules } from '~/core/rules';
import { plural } from '~/core/text';
import type { Claim, Expense } from '~/core/types';
import { petty } from '~/petty.config';
import { useDesk, type Waiting } from './context';
import { PickButton } from './pickup';
import { Thumb } from './receipt';
import { ClaimStub, LineRow, RuleNote, Stack, Total, Trace, whereIs } from './sheets';
import { cx, Go, Sum, Swatch, holdSheet, useRun } from './ui';

export function AddButtons({ first }: { first?: boolean }) {
  const { book } = useDesk();
  const has = (asks: string) => book.categories.some((c) => c.active && c.asks === asks);
  return (
    <div className='grid gap-2.5'>
      <PickButton camera className={cx('btn-main w-full', first && 'btn-big')}>
        Photograph a receipt
      </PickButton>
      <div className='flex flex-wrap gap-x-5 gap-y-0.5 max-sm:justify-between max-sm:gap-x-1 max-sm:text-[15px]'>
        <PickButton className='!min-h-9 max-sm:!text-[15px] !border-0 !p-0 underline underline-offset-[3px] hover:!bg-transparent hover:!text-[var(--print)] hover:decoration-[3px]'>
          Pick files
        </PickButton>
        {petty.parts.mileage && has('distance') ? (
          <Go to='new' search={{ kind: 'distance' }} className='words min-h-9'>
            Mileage
          </Go>
        ) : null}
        {petty.parts.allowances && has('days') ? (
          <Go to='new' search={{ kind: 'days' }} className='words min-h-9'>
            Allowance
          </Go>
        ) : null}
        <Go to='new' search={{ kind: 'none' }} className='words min-h-9'>
          No receipt
        </Go>
      </div>
    </div>
  );
}

/** Your white sheet, what came back, and where the rest of it is. */
export function Home() {
  const { book, me, now, place, waiting, online } = useDesk();
  const { run, busy } = useRun();
  const { go } = useDesk();
  const sheet = useRef<HTMLDivElement>(null);
  const claimId = useRef(crypto.randomUUID());
  const [openLine, setOpenLine] = useState<string | null>(null);
  const today = todayIn(book, now());
  const drafts = book.expenses
    .filter((e) => e.memberId === me.id && e.step === 'draft')
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  const back = book.expenses.filter((e) => e.memberId === me.id && e.step === 'returned');
  const mine = book.claims
    .filter((c) => c.memberId === me.id)
    .map((claim) => ({ claim, lines: linesOf(book, claim.id) }))
    .filter(({ lines }) => lines.length)
    .sort((a, b) => b.claim.no - a.claim.no);
  const moving = mine.filter(({ lines }) => mainStep(lines) !== 'paid');
  const paid = mine.filter(({ lines }) => mainStep(lines) === 'paid');
  const sent = mine.find(({ claim }) => claim.id === place.search.sent);
  const flagsOf = (line: Expense) =>
    checkRules(line, book.rules, book.categories, book.company.currency, today);

  const send = async () => {
    const tearOff = holdSheet(sheet.current);
    const id = claimId.current;
    // Tear only once the server said yes, from the sheet as it looks now.
    const outcome = await run({ type: 'send', claimId: id, lineIds: drafts.map((d) => d.id) });
    if (!outcome.ok) return;
    tearOff();
    claimId.current = crypto.randomUUID();
    go('sheet', { search: { sent: id }, replace: true });
  };

  return (
    <div className='grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(320px,1fr)]'>
      <div className='grid content-start gap-6'>
        {sent && !drafts.length ? (
          <Stack sheet={sheetOf(mainStep(sent.lines))}>
            <ClaimStub claim={sent.claim} lines={sent.lines} />
            <div className='perforation' />
            <div className='page grid gap-4'>
              <Trace claim={sent.claim} lines={sent.lines} />
              <ul className='lines'>
                {sent.lines.map((line) => (
                  <LineRow key={line.id} line={line} />
                ))}
              </ul>
              <Total lines={sent.lines} />
              <div className='flex flex-wrap gap-2'>
                <Go to='sheet' className='btn btn-main'>
                  Start a new sheet
                </Go>
                <Go to='claim' id={sent.claim.id} className='btn'>
                  Open the claim
                </Go>
              </div>
            </div>
          </Stack>
        ) : (
          <Stack sheet='white' ref={sheet}>
            <div className='stub'>
              <h1 className='slab text-[22px] leading-tight'>{firstName(me.name)}’s white sheet</h1>
              <p className='text-[15px]'>
                {drafts.length ? `${plural(drafts.length, 'line')}, not sent yet` : 'Nothing on it yet'}
              </p>
            </div>
            <div className='perforation' />
            <div className='page grid gap-4'>
              <AddButtons first />
              {waiting.length ? <WaitingLines waiting={waiting} online={online} /> : null}
              {drafts.length ? (
                <>
                  <ul className='lines'>
                    {drafts.map((line) => {
                      const flags = flagsOf(line);
                      return (
                        <LineRow
                          key={line.id}
                          line={line}
                          current={openLine === line.id}
                          onPick={() => setOpenLine(openLine === line.id ? null : line.id)}
                        >
                          {openLine === line.id || (flags.length && !line.reason && !line.statement) ? (
                            <div className='grid gap-3 border-b border-[var(--print)] py-3'>
                              <RuleNote flags={flags} reason={line.reason || line.statement} />
                              <div className='flex flex-wrap items-end gap-3'>
                                <Thumb line={line} />
                                {line.correctsId ? null : (
                                  <Go to='new' id={line.id} className='btn btn-small'>
                                    {flags.length && !line.reason && !line.statement ? 'Add a reason' : 'Change'}
                                  </Go>
                                )}
                                <button
                                  type='button'
                                  className='btn btn-small'
                                  disabled={busy}
                                  onClick={() => void run({ type: 'remove line', lineId: line.id })}
                                >
                                  Take it out
                                </button>
                              </div>
                            </div>
                          ) : null}
                        </LineRow>
                      );
                    })}
                  </ul>
                  <Total lines={drafts} />
                  <button type='button' className='btn btn-main btn-big w-full' disabled={busy} onClick={() => void send()}>
                    {busy ? 'Sending…' : 'Tear off and send'}
                  </button>
                </>
              ) : (
                <p className='hint'>
                  Add 1 line or a whole week. When you tear this sheet off, your manager has the yellow
                  copy.
                </p>
              )}
            </div>
          </Stack>
        )}
      </div>

      <div className='grid content-start gap-7'>
        {back.length ? (
          <section aria-labelledby='came-back'>
            <h2 id='came-back' className='part-title mb-2.5'>
              {plural(back.length, 'line')} came back to you
            </h2>
            <ul className='grid gap-3'>
              {back.map((line) => (
                <li key={line.id} className='sheet on-white p-4'>
                  <div className='flex items-baseline justify-between gap-3'>
                    <b className='font-[650]'>{line.shop}</b>
                    <Sum amount={line.amount} currency={line.currency} />
                  </div>
                  <p className='pen mb-1 text-[15px]'>{line.purpose}</p>
                  <p className='mb-3'>
                    <span className='wrong'>
                      {firstName(book.members.find((m) => m.id === line.returnedBy)?.name ?? 'Your manager')}
                      :
                    </span>{' '}
                    <span className='pen'>{line.returnReason}</span>
                  </p>
                  <Go to='new' id={line.id} className='btn btn-main btn-small'>
                    Fix it
                  </Go>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <section aria-labelledby='on-the-way'>
          <h2 id='on-the-way' className='part-title mb-2.5'>
            Where your money is
          </h2>
          {moving.length || paid.length ? (
            <ul className='border-t-[1.5px] border-[var(--print)]'>
              {moving.map((item) => (
                <ClaimRow key={item.claim.id} {...item} />
              ))}
              {paid.slice(0, 4).map((item) => (
                <ClaimRow key={item.claim.id} {...item} />
              ))}
            </ul>
          ) : (
            <p className='hint'>Claims you send show up here, with who has them and since when.</p>
          )}
          {paid.length > 4 ? (
            <Go to='lines' search={{ person: me.id }} className='words mt-2'>
              All your lines
            </Go>
          ) : null}
        </section>
      </div>
    </div>
  );
}

export function ClaimRow({ claim, lines, name }: { claim: Claim; lines: Expense[]; name?: string }) {
  const { book, now, me } = useDesk();
  const step = mainStep(lines);
  const leader = lines.find((l) => l.step === step)!;
  return (
    <li className='border-b border-[var(--print)]'>
      <Go to='claim' id={claim.id} className='grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-3 py-3 no-underline hover:underline hover:decoration-2 hover:underline-offset-4'>
        <Swatch sheet={sheetOf(step)} />
        <span className='min-w-0'>
          <b className='block truncate font-[650]'>{name ?? [...new Set(lines.map((l) => l.shop))].join(', ')}</b>
          <span className='block text-[14.5px]'>{whereIs(book, leader, now(), me.id)}</span>
        </span>
        <Sum amount={homeTotal(lines)} currency={book.company.currency} />
      </Go>
    </li>
  );
}

function WaitingLines({ waiting, online }: { waiting: Waiting[]; online: boolean }) {
  const { dropWaiting } = useDesk();
  return (
    <div className='border-[1.5px] border-dashed border-[var(--print)] p-3'>
      <p className='label mb-1'>
        {online
          ? `Sending ${plural(waiting.length, 'line')}…`
          : `${plural(waiting.length, 'line')} on this phone. ${waiting.length === 1 ? 'It goes' : 'They go'} out by ${waiting.length === 1 ? 'itself' : 'themselves'} when you’re connected.`}
      </p>
      <ul>
        {waiting.map((item) => (
          <li key={item.id} className='grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 py-1.5'>
            <span className='min-w-0'>
              <b className='font-[650]'>{item.command.line.shop || item.command.line.toPlace || 'Allowance'}</b>
              , {shortDay(item.command.line.date)}
              {item.piece ? ', with a photo' : ''}
            </span>
            <Sum amount={item.command.line.amount} currency={item.command.line.currency} />
            {item.problem ? (
              <span className='wrong col-span-2'>
                {item.problem}{' '}
                <button type='button' className='words' onClick={() => void dropWaiting(item.id)}>
                  Take it off this phone
                </button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

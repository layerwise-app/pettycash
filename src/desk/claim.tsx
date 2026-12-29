import { useEffect, useRef, useState } from 'react';
import {
  canDecide,
  exportStatusOf,
  firstName,
  isLocked,
  linesOf,
  mainStep,
  nameOf,
  sheetOf,
  todayIn
} from '~/core/book';
import { longDay, since } from '~/core/dates';
import { money, plainMoney, rateText, readMoney } from '~/core/money';
import { plural } from '~/core/text';
import type { Change, Expense, Facts } from '~/core/types';
import { useDesk } from './context';
import { DoublePair, LineReceipt } from './receipt';
import { ClaimStub, LineRow, RuleNote, Stack, Total, Trace, whereIs } from './sheets';
import { Dialog, Field, Go, holdSheet, SendKeys, useRun } from './ui';

export function ClaimView() {
  const { book, me, now, place, go } = useDesk();
  const { run, busy } = useRun();
  const sheet = useRef<HTMLDivElement>(null);
  const claim = book.claims.find((c) => c.id === place.id);
  const lines = claim ? linesOf(book, claim.id) : [];
  const picked = lines.find((l) => l.id === place.search.line) ?? lines[0];
  if (!claim || !picked)
    return (
      <Stack sheet='white' className='mx-auto max-w-[560px]'>
        <div className='stub'>
          <h1 className='part-title'>This claim isn’t here for you</h1>
        </div>
        <div className='perforation' />
        <div className='page'>
          <p className='mb-4'>
            Either the address is wrong, or the claim is with someone else right now.
          </p>
          <Go to='sheet' className='btn btn-main'>
            Back to my sheet
          </Go>
        </div>
      </Stack>
    );
  const color = sheetOf(mainStep(lines));
  const today = todayIn(book, now());
  const mine = lines.filter((l) => canDecide(book, me, l, today));
  const approve = async () => {
    const tearOff = holdSheet(sheet.current);
    const outcome = await run({
      type: 'approve',
      claimId: claim.id,
      seen: Object.fromEntries(mine.map((l) => [l.id, l.rev]))
    });
    if (outcome.ok) tearOff();
  };
  return (
    <div className='grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]'>
      <div className='grid gap-6'>
        <Stack sheet={color} ref={sheet}>
          <ClaimStub claim={claim} lines={lines} />
          <div className='perforation' />
          <div className='page grid gap-4'>
            <Trace claim={claim} lines={lines} />
            <ul className='lines'>
              {lines.map((line) => (
                <LineRow
                  key={line.id}
                  line={line}
                  status
                  current={line.id === picked.id}
                  onPick={() => {
                    go('claim', { id: claim.id, search: { line: line.id }, replace: true });
                    if (window.innerWidth < 1024)
                      document.getElementById('the-line')?.scrollIntoView({ block: 'start' });
                  }}
                />
              ))}
            </ul>
            <Total lines={lines} />
            {mine.length ? (
              <button type='button' className='btn btn-main btn-big' disabled={busy} onClick={() => void approve()}>
                {mine[0]!.step === 'books' ? 'Checked' : 'Approve'}
                {mine.length === lines.length ? '' : ` ${plural(mine.length, 'line')}`}
              </button>
            ) : null}
          </div>
        </Stack>
        <Notes claimId={claim.id} />
      </div>
      <div id='the-line' className='scroll-mt-3'>
        <LinePanel line={picked} />
      </div>
    </div>
  );
}

/** 1 line with everything around it: paper, rule, double, and history. */
export function LinePanel({ line, compact }: { line: Expense; compact?: boolean }) {
  const { book, me, now } = useDesk();
  const today = todayIn(book, now());
  const [asking, setAsking] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const doubles = book.doubles.filter((d) => d.lineId === line.id);
  const own = line.memberId === me.id;
  const decides = canDecide(book, me, line, today);
  const locked = exportStatusOf(book, line) !== null && exportStatusOf(book, line) !== 'open';
  const original = book.expenses.find((e) => e.id === line.correctsId);
  const keeps = me.role === 'bookkeeper' || me.role === 'owner';
  return (
    <section aria-label={`${line.shop}, ${money(line.amount, line.currency)}`} className='grid gap-4'>
      <LineReceipt line={line} className='h-[52vh] min-h-[300px] lg:h-[60vh]' />
      <div className='grid gap-3.5'>
        {compact ? null : (
          <div className='flex items-baseline justify-between gap-4'>
            <h2 className='part-title'>{line.shop}</h2>
            <span className='sum text-[22px]'>{money(line.amount, line.currency)}</span>
          </div>
        )}
        <RuleNote flags={line.flags} reason={line.reason || line.statement} />
        {doubles.map((d, i) => (
          <DoublePair key={i} line={line} double={d} />
        ))}
        {line.step === 'returned' ? (
          <div className='rule'>
            <p className='wrong'>
              Sent back by {firstName(nameOf(book, line.returnedBy))} {since(line.stepSince, now(), book.company.timeZone)}
            </p>
            <p className='pen mt-1'>{line.returnReason}</p>
          </div>
        ) : null}
        {original ? (
          <p>
            This corrects a locked line of{' '}
            <span className='sum'>{money(original.amount, original.currency)}</span>.{' '}
            <span className='pen'>{line.reason}</span>
          </p>
        ) : null}
        {line.rateMicros && line.currency !== book.company.currency ? (
          <p className='text-[15px]'>
            1 {line.currency} was {rateText(line.rateMicros)} {book.company.currency}, the rate from{' '}
            {longDay(line.rateDate!)}, typed by {nameOf(book, line.rateBy)}.
          </p>
        ) : null}
        {line.splits.length > 1 ? (
          <p className='text-[15px]'>
            Split:{' '}
            {line.splits
              .map(
                (s) =>
                  `${money(s.amount, line.currency)} for ${book.projects.find((p) => p.id === s.projectId)?.name}`
              )
              .join(', ')}
          </p>
        ) : null}
        <div className='flex flex-wrap gap-2'>
          {decides ? (
            <button type='button' className='btn btn-small' onClick={() => setAsking(true)}>
              Send this line back
            </button>
          ) : null}
          {own && !isLocked(line) && !line.correctsId ? (
            <Go to='new' id={line.id} className='btn btn-small'>
              {line.step === 'returned' ? 'Fix it' : 'Change it'}
            </Go>
          ) : null}
          {(own || keeps) && locked && !line.correctsId ? (
            <button type='button' className='btn btn-small' onClick={() => setCorrecting(true)}>
              Correct a locked line
            </button>
          ) : null}
        </div>
        {compact ? null : <History line={line} />}
      </div>
      <SendBack line={asking ? line : null} onClose={() => setAsking(false)} />
      <Correct line={correcting ? line : null} onClose={() => setCorrecting(false)} />
    </section>
  );
}

export function SendBack({
  line,
  onClose,
  onSent
}: {
  line: Expense | null;
  onClose: () => void;
  onSent?: () => void;
}) {
  const { book } = useDesk();
  const { run, busy } = useRun();
  const [reason, setReason] = useState('');
  useEffect(() => setReason(''), [line?.id]);
  if (!line) return null;
  const who = firstName(nameOf(book, line.memberId));
  return (
    <Dialog open onClose={onClose} title={`Send ${line.shop} back to ${who}`}>
      <form
        className='grid gap-4'
        onSubmit={async (e) => {
          e.preventDefault();
          const outcome = await run({
            type: 'send back',
            claimId: line.claimId!,
            lineId: line.id,
            seen: line.rev,
            reason
          });
          if (outcome.ok) onSent?.();
          // Someone else was faster: the sheet behind already shows it.
          if (outcome.ok || ('code' in outcome && outcome.code === 'late')) onClose();
        }}
      >
        <p>
          Only this line goes back. The rest of the claim stays where it is, and {who} gets your words by email.
        </p>
        <Field label='What should they fix?'>
          <textarea required maxLength={300} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <button className='btn btn-main' disabled={busy || !reason.trim()}>
          {busy ? 'Sending…' : 'Send this line back'} <SendKeys />
        </button>
      </form>
    </Dialog>
  );
}

function Correct({ line, onClose }: { line: Expense | null; onClose: () => void }) {
  const { book, me } = useDesk();
  const { run, busy } = useRun();
  const id = useRef(crypto.randomUUID());
  const [text, setText] = useState('');
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (line) setText(plainMoney(line.amount, line.currency));
    id.current = crypto.randomUUID();
  }, [line]);
  if (!line) return null;
  const amount = readMoney(text, line.currency);
  const difference = amount === null ? null : amount - line.amount;
  return (
    <Dialog open onClose={onClose} title='Correct a locked line'>
      <form
        className='grid gap-4'
        onSubmit={async (e) => {
          e.preventDefault();
          if (amount === null) return;
          const outcome = await run({ type: 'correct', id: id.current, lineId: line.id, amount, reason });
          if (outcome.ok) onClose();
        }}
      >
        <p>
          The line stays in its batch as {money(line.amount, line.currency)}. The difference becomes a new line
          on {line.memberId === me.id ? 'your' : `${firstName(nameOf(book, line.memberId))}’s`} white sheet.
        </p>
        <Field label={`What should it have been, in ${line.currency}?`}>
          <input inputMode='decimal' className='sum' value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <Field label='What was wrong?'>
          <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <button className='btn btn-main' disabled={busy || !difference || !reason.trim()}>
          {difference ? `Add a line of ${money(difference, line.currency)}` : 'Add the correction'}
        </button>
      </form>
    </Dialog>
  );
}

function Notes({ claimId }: { claimId: string }) {
  const { book, now } = useDesk();
  const { run, busy } = useRun();
  const [body, setBody] = useState('');
  const id = useRef(crypto.randomUUID());
  const notes = book.comments.filter((c) => c.claimId === claimId).sort((a, b) => a.at - b.at);
  return (
    <section aria-labelledby='notes'>
      <h2 id='notes' className='part-title mb-2'>
        Notes
      </h2>
      <ul>
        {notes.map((note) => (
          <li key={note.id} className='border-t border-[var(--print)] py-2.5'>
            <span className='text-[14px]'>
              <b className='font-[650]'>{nameOf(book, note.memberId)}</b>, {since(note.at, now(), book.company.timeZone)}
            </span>
            <p className='pen whitespace-pre-line break-words'>{note.body}</p>
          </li>
        ))}
      </ul>
      <form
        className='flex items-end gap-3'
        onSubmit={async (e) => {
          e.preventDefault();
          const outcome = await run({ type: 'comment', id: id.current, claimId, lineId: null, body });
          if (outcome.ok) {
            setBody('');
            id.current = crypto.randomUUID();
          }
        }}
      >
        <Field label='Write a note' className='flex-1'>
          <input value={body} maxLength={500} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <button className='btn btn-small' disabled={busy || !body.trim()}>
          Add
        </button>
      </form>
    </section>
  );
}

const did: Record<string, string> = {
  added: 'added the line',
  shared: 'shared part of a receipt',
  edited: 'changed it',
  sent: 'sent it',
  'sent again': 'sent it again',
  restarted: 'changed it after approval, so it started over',
  approved: 'approved it',
  'over the limit': 'checked it, and it needs the owner',
  cleared: 'checked it',
  'sent back': 'sent it back',
  account: 'set the account code',
  collected: 'put it in a batch',
  uncollected: 'took it out of the batch',
  rate: 'set the rate',
  correction: 'added a correction',
  paid: 'marked it paid back',
  'taken out': 'took it out'
};

const names: Record<string, string> = {
  amount: 'Amount',
  currency: 'Currency',
  date: 'Date',
  categoryId: 'Category',
  shop: 'Shop',
  purpose: 'What for',
  people: 'People',
  nights: 'Nights',
  days: 'Days',
  distanceTenths: 'Distance',
  splits: 'Split',
  receiptId: 'Receipt',
  statement: 'Statement',
  reason: 'Reason',
  account: 'Account code',
  fromPlace: 'From',
  toPlace: 'To',
  rateMicros: 'Rate'
};

/** Who did what, when, and what was there before. Nothing can be removed. */
function History({ line }: { line: Expense }) {
  const { book, now, me } = useDesk();
  const zone = book.company.timeZone;
  const changes = book.changes
    .filter((c) => c.expenseId === line.id)
    .sort((a, b) => b.seq - a.seq);
  const show = (key: string, facts: Facts | null) => {
    const value = facts?.[key];
    if (value === null || value === undefined || value === '') return 'nothing';
    if (key === 'amount' || key === 'homeAmount')
      return money(Number(value), String(facts?.currency ?? line.currency));
    if (key === 'date') return longDay(String(value));
    if (key === 'categoryId') return book.categories.find((c) => c.id === value)?.name ?? '';
    if (key === 'rateMicros') return rateText(Number(value));
    if (key === 'receiptId') return 'a photo';
    if (key === 'distanceTenths') return String(Number(value) / 10);
    if (key === 'splits' && Array.isArray(value))
      return value
        .map((s) => book.projects.find((p) => p.id === s.projectId)?.name)
        .join(' and ');
    return String(value);
  };
  const facts = (change: Change) =>
    Object.keys(change.before ?? {}).filter((k) => names[k] && change.after && k in change.after);
  return (
    <details className='border-t-[1.5px] border-[var(--print)] pt-2'>
      <summary className='min-h-10 cursor-pointer py-2 font-semibold'>
        History, {plural(changes.length, 'step')}
      </summary>
      <p className='hint mb-1'>{whereIs(book, line, now(), me.id)}. Nothing here can be deleted.</p>
      <ol>
        {changes.map((change) => (
          <li key={change.id} className='border-t border-[var(--print)] py-2 text-[15px]'>
            <b className='font-[650]'>{nameOf(book, change.memberId)}</b> {did[change.kind] ?? change.kind}{' '}
            <span className='text-[var(--hint)]'>{since(change.at, now(), zone)}</span>
            {facts(change).map((key) => (
              <span key={key} className='block'>
                {names[key]}: <s>{show(key, change.before)}</s>, now {show(key, change.after)}
              </span>
            ))}
            {change.kind === 'sent back' && change.after?.reason ? (
              <span className='pen block'>{String(change.after.reason)}</span>
            ) : null}
          </li>
        ))}
      </ol>
    </details>
  );
}

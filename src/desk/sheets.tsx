import type { ReactNode, Ref } from 'react';
import {
  firstName,
  holdersOf,
  homeTotal,
  isAway,
  mainStep,
  managerFor,
  memberOf,
  nameOf,
  sheetOf,
  todayIn
} from '~/core/book';
import { shortDay, since } from '~/core/dates';
import { lineSummary } from '~/core/summary';
import { listNames, plural } from '~/core/text';
import type { Book, Claim, Expense, Flag, Sheet, Step } from '~/core/types';
import { useDesk } from './context';
import { cx, LineSum, Sum } from './ui';

/** The sheets still under this one: 2 under white, 1 under yellow. */
export function Stack({
  sheet,
  children,
  ref,
  className
}: {
  sheet: Sheet;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
  className?: string;
}) {
  const under = sheet === 'white' ? 2 : sheet === 'yellow' ? 1 : 0;
  return (
    <div className={cx('stack', className)} data-under={under}>
      {under > 1 ? (
        <span aria-hidden='true' className='under on-pink' style={{ translate: 'calc(var(--edge)*2) calc(var(--edge)*2)' }} />
      ) : null}
      {under > 0 ? (
        <span aria-hidden='true' className={cx('under', under > 1 ? 'on-yellow' : 'on-pink')} style={{ translate: 'var(--edge) var(--edge)' }} />
      ) : null}
      <div ref={ref} className={cx('sheet', `on-${sheet}`)}>
        {children}
      </div>
    </div>
  );
}

export function whoHas(book: Book, line: Expense, now: number, meId: string): string {
  const today = todayIn(book, now);
  if (line.step === 'draft' || line.step === 'returned')
    return line.memberId === meId ? 'you' : firstName(nameOf(book, line.memberId));
  const holders = holdersOf(book, line, today);
  if (!holders.length) return 'nobody yet';
  if (holders.some((h) => h.id === meId)) return 'you';
  return listNames(holders.slice(0, 2).map((h) => firstName(h.name)));
}

/** "With Marisol since yesterday", for 1 line. */
export function whereIs(book: Book, line: Expense, now: number, meId: string): string {
  const zone = book.company.timeZone;
  const from = since(line.stepSince, now, zone);
  const batch = book.exports.find((e) => e.id === line.exportId);
  if (line.step === 'paid') return `Paid back on ${shortDay(batch?.paidOn ?? '')}`;
  if (line.step === 'batched')
    return batch?.status === 'open'
      ? `In open batch ${batch.no} since ${from}`
      : `In batch ${batch?.no}, waiting for the payment`;
  if (line.step === 'cleared') return `Checked, waiting for a batch since ${from}`;
  if (line.step === 'draft') return 'On the white sheet, not sent';
  const who = whoHas(book, line, now, meId);
  if (line.step === 'returned') return `Back with ${who} since ${from}`;
  if (who === 'nobody yet')
    return line.step === 'manager'
      ? 'Waiting for a manager. Your company has none yet.'
      : 'Waiting for a bookkeeper. Your company has none yet.';
  return `With ${who} since ${from}`;
}

export const stepWords: Record<Step, string> = {
  draft: 'Not sent',
  returned: 'Sent back',
  manager: 'With the manager',
  owner: 'With the owner',
  books: 'With the bookkeeper',
  cleared: 'Checked',
  batched: 'In a batch',
  paid: 'Paid back',
  void: 'Taken out'
};

/** The 3 copies: who has the claim now, since when, and who is next. */
export function Trace({ claim, lines }: { claim: Claim; lines: Expense[] }) {
  const { book, now, me } = useDesk();
  const at = now();
  const zone = book.company.timeZone;
  const step = mainStep(lines);
  const sheet = sheetOf(step);
  const back = lines.filter((l) => l.step === 'returned');
  const leader = lines.find((l) => l.step === step) ?? lines[0]!;
  const manager = managerFor(book, claim.memberId);
  const standIn =
    manager && isAway(manager, todayIn(book, at)) ? memberOf(book, manager.standInId) : null;
  const approval = book.approvals
    .filter((a) => a.claimId === claim.id && a.step === 'manager' && a.decision === 'approved')
    .sort((a, b) => b.at - a.at)[0];
  const keeper = holdersOf(book, { ...leader, step: 'books' }, todayIn(book, at))[0];
  const cells: { sheet: Sheet; name: string; text: string }[] = [
    {
      sheet: 'white',
      name: claim.memberId === me.id ? 'You' : nameOf(book, claim.memberId),
      text: back.length
        ? `${plural(back.length, 'line')} back since ${since(Math.max(...back.map((l) => l.stepSince)), at, zone)}`
        : `Sent ${since(claim.sentAt, at, zone)}`
    },
    {
      sheet: 'yellow',
      name:
        sheet === 'yellow'
          ? capital(whoHas(book, leader, at, me.id))
          : approval
            ? nameOf(book, approval.memberId)
            : (standIn?.name ?? manager?.name ?? 'Nobody yet'),
      text:
        sheet === 'yellow'
          ? `${step === 'owner' ? 'Over the limit, here' : 'Has it'} since ${since(leader.stepSince, at, zone)}`
          : sheet === 'pink' && approval
            ? `Approved ${since(approval.at, at, zone)}`
            : 'Next'
    },
    {
      sheet: 'pink',
      name: keeper ? (keeper.id === me.id ? 'You' : keeper.name) : 'Nobody yet',
      text:
        sheet !== 'pink'
          ? 'After that'
          : step === 'books'
            ? `Has it since ${since(leader.stepSince, at, zone)}`
            : whereIs(book, leader, at, me.id)
    }
  ];
  return (
    <div className='trace' role='group' aria-label='Who has this claim'>
      {cells.map((cell) => (
        <div
          key={cell.sheet}
          data-sheet={cell.sheet}
          data-now={cell.sheet === sheet || (cell.sheet === 'white' && back.length > 0 && step === 'returned')}
        >
          <b className='block truncate font-[650]'>{cell.name}</b>
          <span className='block text-[14px] leading-tight'>{cell.text}</span>
        </div>
      ))}
    </div>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The rule beside the line, in the company's words, and the person's reason. */
export function RuleNote({
  flags,
  reason,
  children
}: {
  flags: Flag[];
  reason?: string;
  children?: ReactNode;
}) {
  if (!flags.length) return null;
  return (
    <div className='rule'>
      {flags.map((flag) => (
        <p key={flag.ruleId} className='wrong'>
          {flag.words} {flag.was}
        </p>
      ))}
      {reason ? <p className='pen mt-1'>{reason}</p> : null}
      {children}
    </div>
  );
}

export function LineRow({
  line,
  current,
  onPick,
  status,
  quiet,
  children
}: {
  line: Expense;
  current?: boolean;
  onPick?: () => void;
  status?: boolean;
  /** The rule is written out below, so the row doesn't repeat it. */
  quiet?: boolean;
  children?: ReactNode;
}) {
  const { book, now, me } = useDesk();
  const doubled = book.doubles.some((d) => d.lineId === line.id);
  const body = (
    <>
      <span className='text-[14px]'>{shortDay(line.date)}</span>
      <span className='line-shop min-w-0 break-words'>{line.shop}</span>
      <LineSum line={line} />
      <span className='col-span-2 col-start-2 min-w-0'>
        <span className='pen block text-[15px] leading-snug break-words'>{line.purpose}</span>
        <span className='block text-[14px] leading-snug text-[var(--hint)]'>{lineSummary(book, line)}</span>
        {status ? (
          <span className={cx('mt-0.5 block text-[14px]', line.step === 'returned' && 'wrong')}>
            {whereIs(book, line, now(), me.id)}
          </span>
        ) : null}
        {doubled ? <span className='wrong block text-[14px]'>Looks like a double</span> : null}
        {quiet || !onPick || !line.flags.length ? null : (
          <span className='wrong block text-[14px]'>
            {line.flags[0]!.words} {line.flags[0]!.was}
          </span>
        )}
      </span>
    </>
  );
  return (
    <li>
      {onPick ? (
        <button type='button' className='line line-pick' aria-current={current} onClick={onPick}>
          {body}
        </button>
      ) : (
        <div className='line'>{body}</div>
      )}
      {children}
    </li>
  );
}

export function Total({ lines, label = 'Total' }: { lines: Expense[]; label?: string }) {
  const { book } = useDesk();
  const unpriced = lines.filter((l) => l.homeAmount === null).length;
  return (
    <div className='total'>
      <span className='label'>
        {label}
        {unpriced ? (
          <span className='block font-normal'>
            without {plural(unpriced, 'line')} that {unpriced === 1 ? 'has' : 'have'} no rate yet
          </span>
        ) : null}
      </span>
      <Sum amount={homeTotal(lines)} currency={book.company.currency} />
    </div>
  );
}

/** A claim as the head of its sheet: number, person, and date. */
export function ClaimStub({ claim, lines }: { claim: Claim; lines: Expense[] }) {
  const { book } = useDesk();
  return (
    <div className='stub'>
      <h2 className='slab text-[22px] leading-tight'>{nameOf(book, claim.memberId)}</h2>
      <p className='text-[15px]'>
        Claim <span className='sum'>{claim.no}</span>, {plural(lines.length, 'line')}
      </p>
    </div>
  );
}

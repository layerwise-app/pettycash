import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { canDecide, firstName, homeTotal, isAway, linesOf, nameOf, pileOf, todayIn } from '~/core/book';
import { longDay, since } from '~/core/dates';
import { plural } from '~/core/text';
import { LinePanel, SendBack } from './claim';
import { useDesk } from './context';
import { PhotoStatus, Thumb, usePhoto, useReceipt } from './receipt';
import { ClaimStub, LineRow, RuleNote, Stack, Total } from './sheets';
import { cx, Dialog, Go, Sum, holdSheet, useRun } from './ui';

/** 1 claim at a time. 1 key or 1 swipe says yes. 1 line can go back alone. */
export function Pile() {
  const { book, me, now, say, place, go } = useDesk();
  const { run, busy } = useRun();
  const at = now();
  const today = todayIn(book, at);
  const pile = pileOf(book, me, at);
  const [later, setLater] = useState<string[]>([]);
  // What someone puts aside goes under the pile, not out of it.
  const sorted = [
    ...pile.filter((p) => !later.includes(p.claim.id)),
    ...later.flatMap((id) => pile.find((p) => p.claim.id === id) ?? [])
  ];
  const top = sorted.find((p) => p.claim.id === place.search.claim) ?? sorted[0];
  const [lineId, setLineId] = useState<string | null>(null);
  const line = top?.lines.find((l) => l.id === lineId) ?? top?.lines[0];
  const [asking, setAsking] = useState(false);
  const [large, setLarge] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const [pulled, setPulled] = useState({ id: '', by: 0 });
  const pull = pulled.id === top?.claim.id ? pulled.by : 0;
  const setPull = useCallback((by: number) => setPulled({ id: by ? (top?.claim.id ?? '') : '', by }), [top?.claim.id]);
  const start = useRef<{ x: number; y: number; on: boolean } | null>(null);
  const wide = useWide();

  const approve = useCallback(async () => {
    if (!top || busy) return;
    const tearOff = holdSheet(sheet.current);
    const outcome = await run({
      type: 'approve',
      claimId: top.claim.id,
      seen: Object.fromEntries(top.lines.map((l) => [l.id, l.rev]))
    });
    setPull(0);
    if (!outcome.ok) return;
    tearOff(pull ? undefined : 'pink');
    setLineId(null);
    if (place.search.claim) go('pile', { replace: true });
  }, [top, busy, run, place.search.claim, go, pull, setPull]);

  const skip = useCallback(() => {
    if (!top || sorted.length < 2) return;
    setLater((l) => [...l.filter((id) => id !== top.claim.id), top.claim.id]);
    setLineId(null);
    setPull(0);
    if (place.search.claim) go('pile', { replace: true });
  }, [top, sorted.length, place.search.claim, go, setPull]);

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        e.metaKey || e.ctrlKey || e.altKey ||
        target.closest('input, textarea, select, dialog') ||
        document.querySelector('dialog[open]') ||
        !top
      )
        return;
      const index = top.lines.findIndex((l) => l.id === line?.id);
      const key = e.key.toLowerCase();
      if (key === 'a') void approve();
      else if (key === 'l') skip();
      else if (key === 'b') setAsking(true);
      else if (key === 'o') setLarge(true);
      else if (key === 'j' || e.key === 'ArrowDown')
        setLineId(top.lines[Math.min(index + 1, top.lines.length - 1)]!.id);
      else if (key === 'k' || e.key === 'ArrowUp') setLineId(top.lines[Math.max(index - 1, 0)]!.id);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [top, line, approve, skip]);

  const down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button) return;
    start.current = { x: e.clientX, y: e.clientY, on: false };
  };
  const move = (e: PointerEvent) => {
    const from = start.current;
    if (!from) return;
    const dx = e.clientX - from.x;
    if (!from.on) {
      if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(e.clientY - from.y) * 1.4) return;
      from.on = true;
      sheet.current!.setPointerCapture(e.pointerId);
    }
    setPull(dx);
  };
  const up = () => {
    const from = start.current;
    start.current = null;
    if (!from?.on) return;
    if (pull > 120) void approve();
    else if (pull < -120 && sorted.length > 1) skip();
    else setPull(0);
  };

  const away = isAway(me, today);
  const alone = me.role === 'owner' && book.members.length === 1;
  if (!top || !line)
    return (
      <div className='mx-auto max-w-[620px] pt-6'>
        <div className='border-[1.5px] border-dashed border-[var(--print)] px-6 py-12 text-center'>
          <h1 className='page-title mb-2'>The pile is empty</h1>
          <p className='mx-auto max-w-[38ch]'>
            {away
              ? `${nameOf(book, me.standInId)} has your pile through ${longDay(me.awayUntil!)}.`
              : alone
                ? 'You’re the only one here. Invite the people who buy things, and their claims land on this pile.'
                : 'Nobody is waiting for you. New claims land here, oldest on top.'}
          </p>
          <div className='mt-5 flex justify-center gap-2'>
            {alone ? (
              <Go to='settings' search={{ part: 'people' }} className='btn btn-main'>
                Invite your people
              </Go>
            ) : (
              <Go to='lines' className='btn'>
                See all lines
              </Go>
            )}
            {away ? (
              <Go to='settings' search={{ part: 'you' }} className='btn'>
                Take it back
              </Go>
            ) : null}
          </div>
        </div>
      </div>
    );

  const all = linesOf(book, top.claim.id);
  const elsewhere = all.length - top.lines.length;
  const deep = Math.min(sorted.length - 1, 8);
  const notes = book.comments.filter((c) => c.claimId === top.claim.id).sort((a, b) => a.at - b.at);
  const owns = top.lines[0]!.step === 'owner';
  const doubles = book.doubles.filter((d) => d.lineId === line.id);
  return (
    <div className='pile grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]'>
      <div>
        <div className='mb-3 flex flex-wrap items-baseline justify-between gap-x-4'>
          <h1 className='slab text-[20px] lg:text-[22px]'>
            {plural(sorted.length, 'claim')} in your pile
          </h1>
          <span className='whitespace-nowrap text-[15px]'>since {since(top.since, at, book.company.timeZone)}</span>
        </div>
        <div className='relative' style={{ paddingBottom: deep * 5 }}>
          {Array.from({ length: deep }, (_, i) => (
            <span
              key={i}
              aria-hidden='true'
              className='pile-under on-yellow'
              style={{ bottom: i * 5 - 1, right: 6 + (deep - i) * (i % 2 ? 0.4 : 1.6) }}
            />
          ))}
          {pull ? (
            <div
              aria-hidden='true'
              className={cx(
                'absolute inset-0 mb-10 flex items-center border-[1.5px] border-[var(--print)] px-3 text-[20px] font-bold',
                pull > 0 ? 'justify-start' : 'justify-end',
                Math.abs(pull) > 120 && (pull > 0 || sorted.length > 1)
                  ? 'bg-[var(--print)] text-white'
                  : pull > 0 ? 'on-pink' : 'on-white'
              )}
            >
              {pull > 0 ? 'Approve' : sorted.length < 2 ? 'Last 1' : 'Later'}
            </div>
          ) : null}
          <div
            // A new claim starts in place instead of sliding back from the swipe.
            key={top.claim.id}
            style={{
              transform: pull ? `translateX(${pull}px) rotate(${pull / 90}deg)` : undefined,
              touchAction: 'pan-y'
            }}
            className={pull ? undefined : 'pile-rest'}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={() => {
              start.current = null;
              setPull(0);
            }}
            onClickCapture={(e) => {
              if (Math.abs(pull) > 8) e.stopPropagation();
            }}
          >
            <Stack sheet='yellow' ref={sheet} className={sorted.length > 1 ? 'on-pile' : undefined}>
              <ClaimStub claim={top.claim} lines={top.lines} />
              <div className='perforation' />
              <div className='page grid gap-4'>
                {owns ? (
                  <p className='font-semibold'>
                    Over your limit of{' '}
                    <Sum amount={book.company.ownerLimit} currency={book.company.currency} />, so it needs you
                    as well.
                  </p>
                ) : null}
                <ul className='lines'>
                  {top.lines.map((l) => (
                    <LineRow
                      key={l.id}
                      line={l}
                      quiet={!wide}
                      current={l.id === line.id && top.lines.length > 1}
                      onPick={() => {
                        setLineId(l.id);
                        if (!wide) setLarge(true);
                      }}
                    >
                      {wide ? null : (
                        <div className='grid gap-2 empty:hidden [&:not(:empty)]:border-b [&:not(:empty)]:border-[var(--print)] [&:not(:empty)]:py-3'>
                          {l.flags.length ? <RuleNote flags={l.flags} reason={l.reason || l.statement} /> : null}
                          {l.receiptId ? <PaperStrip id={l.receiptId} onOpen={() => { setLineId(l.id); setLarge(true); }} shop={l.shop} /> : null}
                        </div>
                      )}
                    </LineRow>
                  ))}
                </ul>
                <Total lines={top.lines} />
                {elsewhere ? (
                  <p className='hint'>
                    {plural(elsewhere, 'other line')} of this claim {elsewhere === 1 ? 'is' : 'are'} not waiting for you.
                  </p>
                ) : null}
                {notes.length ? (
                  <ul className='grid gap-1.5'>
                    {notes.map((n) => (
                      <li key={n.id}>
                        <b className='text-[14px] font-[650]'>{firstName(nameOf(book, n.memberId))}:</b>{' '}
                        <span className='pen'>{n.body}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className='pile-actions'>
                  <button type='button' className='btn btn-main btn-big' disabled={busy} onClick={() => void approve()}>
                    Approve {top.lines.length === 1 ? '' : 'all '}<span className='key-hint'>A</span>
                  </button>
                  <button type='button' className='btn' onClick={() => {
                    if (!canDecide(book, me, line, today)) return say('This line isn’t yours to decide.', true);
                    setAsking(true);
                  }}>
                    {top.lines.length === 1 ? 'Send back' : 'Send 1 line back'} <span className='key-hint'>B</span>
                  </button>
                  <button type='button' className='btn' disabled={sorted.length < 2} onClick={skip}>
                    Later <span className='key-hint'>L</span>
                  </button>
                </div>
              </div>
            </Stack>
          </div>
        </div>
        <p className='hint mt-3 lg:hidden'>Swipe right to approve, left for later. Tap a line for its receipt.</p>
        <p className='hint mt-3 hidden lg:block'>
          Arrow keys pick a line. <b>O</b> opens it large.
        </p>
        {wide && sorted.length > 1 ? (
          <div className='mt-8'>
            <Queue items={sorted.filter((p) => p !== top)} />
          </div>
        ) : null}
      </div>

      {wide ? (
        <div className='grid gap-8'>
          <LinePanel line={line} compact />
        </div>
      ) : sorted.length > 1 ? (
        <Queue items={sorted.filter((p) => p !== top)} />
      ) : null}

      <SendBackPick
        open={asking}
        lines={top.lines}
        start={line.id}
        onClose={() => setAsking(false)}
        onSent={() => setLineId(null)}
      />
      <Dialog open={large} onClose={() => setLarge(false)} title={`${line.shop}, ${line.purpose}`} wide>
        <LinePanel line={line} compact />
        {!line.receiptId && !line.statement && !doubles.length ? (
          <p className='hint'>This line needs no receipt.</p>
        ) : null}
      </Dialog>
    </div>
  );
}

function PaperStrip({ id, onOpen, shop }: { id: string; onOpen: () => void; shop: string }) {
  const photo = usePhoto(useReceipt(id));
  const { book } = useDesk();
  if (book.receipts.find((r) => r.id === id)?.type === 'application/pdf')
    return (
      <button type='button' className='btn btn-small justify-self-start' onClick={onOpen}>
        Open the PDF
      </button>
    );
  return (
    <div className='relative h-44 w-full border-[1.5px] border-[var(--print)] bg-[#2b2a26]'>
      <button
        type='button'
        aria-label={`Receipt from ${shop}. Open it large.`}
        className='block h-full w-full overflow-hidden'
        disabled={photo.trouble}
        onClick={onOpen}
      >
        {photo.img ? (
          <img
            {...photo.img}
            key={photo.img.key}
            alt=''
            className={cx('h-full w-full object-cover', !photo.ready && 'invisible')}
          />
        ) : null}
      </button>
      <PhotoStatus photo={photo} />
    </div>
  );
}

function Queue({ items }: { items: ReturnType<typeof pileOf> }) {
  const { book, now } = useDesk();
  return (
    <section aria-labelledby='under'>
      <h2 id='under' className='part-title mb-2'>
        Under this one
      </h2>
      <ul className='border-t-[1.5px] border-[var(--print)]'>
        {items.map(({ claim, lines, since: from }) => (
          <li key={claim.id} className='border-b border-[var(--print)]'>
            <Go
              to='pile'
              search={{ claim: claim.id }}
              onClick={() => window.scrollTo(0, 0)}
              className='grid min-h-[52px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 py-1.5 no-underline hover:underline hover:decoration-2 hover:underline-offset-4'
            >
              {lines.find((l) => l.receiptId) ? (
                <Thumb line={lines.find((l) => l.receiptId)!} className='!h-10 !w-8' />
              ) : (
                <span className='w-8' />
              )}
              <span className='min-w-0'>
                <b className='block truncate font-[650]'>{nameOf(book, claim.memberId)}</b>
                <span className='block truncate text-[14px]'>
                  {plural(lines.length, 'line')}, since {since(from, now(), book.company.timeZone)}
                  {lines.some((l) => l.flags.length) ? <span className='wrong'>, breaks a rule</span> : null}
                  {book.doubles.some((d) => lines.some((l) => l.id === d.lineId)) ? (
                    <span className='wrong'>, maybe a double</span>
                  ) : null}
                </span>
              </span>
              <Sum amount={homeTotal(lines)} currency={book.company.currency} />
            </Go>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** On a phone the line isn't picked yet, so the first question is which. */
function SendBackPick({
  open,
  lines,
  start,
  onClose,
  onSent
}: {
  open: boolean;
  lines: Parameters<typeof LineRow>[0]['line'][];
  start: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const wide = useWide();
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    if (!open) setId(null);
  }, [open]);
  if (!open) return null;
  const chosen = lines.length === 1 || wide ? (id ?? start) : id;
  if (chosen)
    return <SendBack line={lines.find((l) => l.id === chosen) ?? null} onClose={onClose} onSent={onSent} />;
  return (
    <Dialog open onClose={onClose} title='Which line goes back?'>
      <ul className='lines'>
        {lines.map((l) => (
          <LineRow key={l.id} line={l} onPick={() => setId(l.id)} />
        ))}
      </ul>
    </Dialog>
  );
}

export function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const set = () => setWide(media.matches);
    set();
    media.addEventListener('change', set);
    return () => media.removeEventListener('change', set);
  }, []);
  return wide;
}

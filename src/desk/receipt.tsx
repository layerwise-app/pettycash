import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Double, Expense } from '~/core/types';
import { shortDay } from '~/core/dates';
import { money } from '~/core/money';
import { useDesk } from './context';
import { cx, Dialog } from './ui';

export function useReceipt(receiptId: string | null, small = false) {
  const { receiptUrl } = useDesk();
  const [found, setFound] = useState<{ id: string; url: string | null }>();
  useEffect(() => {
    if (!receiptId) return;
    let stale = false;
    void receiptUrl({ receiptId }, small).then((url) => {
      if (!stale) setFound({ id: receiptId, url });
    });
    return () => {
      stale = true;
    };
  }, [receiptId, receiptUrl, small]);
  return found?.id === receiptId ? found.url : undefined;
}

export function Thumb({ line, className }: { line: Expense; className?: string }) {
  const { book } = useDesk();
  const url = useReceipt(line.receiptId, true);
  const pdf = book.receipts.find((r) => r.id === line.receiptId)?.type === 'application/pdf';
  if (!line.receiptId) return null;
  if (pdf)
    return (
      <span className={cx('thumb grid place-items-center text-[13px] font-bold text-white', className)}>
        PDF
      </span>
    );
  return url ? (
    <img src={url} alt='' width={46} height={60} loading='lazy' className={cx('thumb', className)} />
  ) : (
    <span className={cx('thumb', className)} />
  );
}

/** The receipt, large. Pinch, scroll, double-tap, or use the buttons. */
export function Viewer({
  url,
  alt,
  pdf,
  className
}: {
  url: string | null | undefined;
  alt: string;
  pdf?: boolean;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  const [broken, setBroken] = useState(false);
  const [ready, setReady] = useState(false);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  useEffect(() => {
    setView({ s: 1, x: 0, y: 0 });
    setBroken(false);
    setReady(false);
  }, [url]);

  const zoom = (by: number, at?: { x: number; y: number }) =>
    setView((v) => {
      const b = box.current!.getBoundingClientRect();
      const s = Math.min(6, Math.max(1, v.s * by));
      const p = at ?? { x: b.width / 2, y: b.height / 2 };
      return hold(s, p.x - ((p.x - v.x) / v.s) * s, p.y - ((p.y - v.y) / v.s) * s);
    });
  const hold = (s: number, x: number, y: number) => {
    const b = box.current!.getBoundingClientRect();
    return {
      s,
      x: Math.min(0, Math.max(b.width * (1 - s), x)),
      y: Math.min(0, Math.max(b.height * (1 - s), y))
    };
  };
  const inside = (e: PointerEvent) => {
    const b = box.current!.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };

  if (pdf && url)
    return (
      <div className={cx('viewer', className)}>
        <iframe src={`${url}#toolbar=0&view=FitH`} title={alt} className='h-full w-full bg-white' />
        <div className='viewer-tools'>
          <a className='btn btn-small on-white' href={url} target='_blank' rel='noreferrer'>
            Open the PDF
          </a>
        </div>
      </div>
    );
  return (
    <div
      ref={box}
      className={cx('viewer', className)}
      style={{ cursor: view.s > 1 ? 'grab' : 'zoom-in' }}
      onDoubleClick={(e) => {
        const b = box.current!.getBoundingClientRect();
        zoom(view.s > 1 ? 0.01 : 2.6, { x: e.clientX - b.left, y: e.clientY - b.top });
      }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        fingers.current.set(e.pointerId, inside(e));
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const all = fingers.current;
        const old = all.get(e.pointerId);
        if (!old) return;
        const now = inside(e);
        const other = [...all].find(([id]) => id !== e.pointerId)?.[1];
        if (other) {
          const before = Math.hypot(old.x - other.x, old.y - other.y);
          const after = Math.hypot(now.x - other.x, now.y - other.y);
          if (before > 0)
            zoom(after / before, { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 });
        } else setView((v) => hold(v.s, v.x + now.x - old.x, v.y + now.y - old.y));
        all.set(e.pointerId, now);
      }}
      onPointerUp={(e) => fingers.current.delete(e.pointerId)}
      onPointerCancel={(e) => fingers.current.delete(e.pointerId)}
    >
      {url && !broken ? (
        <>
          <img
            src={url}
            alt={alt}
            draggable={false}
            onError={() => setBroken(true)}
            onLoad={() => setReady(true)}
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}
          />
          {ready ? null : (
            <p className='absolute inset-0 grid place-items-center font-semibold text-white'>Getting the receipt…</p>
          )}
          <div className='viewer-tools'>
            {view.s > 1 ? (
              <button type='button' aria-label='Zoom out' onClick={() => zoom(0.5)}>
                −
              </button>
            ) : null}
            <button type='button' aria-label='Zoom in' onClick={() => zoom(1.8)}>
              +
            </button>
          </div>
        </>
      ) : (
        <p className='grid h-full place-items-center p-6 text-center font-semibold text-white'>
          {url === undefined
            ? 'Getting the receipt…'
            : 'The receipt didn’t load. Check your connection and open the line again.'}
        </p>
      )}
    </div>
  );
}

export function LineReceipt({ line, className }: { line: Expense; className?: string }) {
  const { book } = useDesk();
  const url = useReceipt(line.receiptId);
  const pdf = book.receipts.find((r) => r.id === line.receiptId)?.type === 'application/pdf';
  if (line.receiptId)
    return (
      <Viewer
        url={url}
        pdf={pdf}
        className={className}
        alt={`Receipt from ${line.shop}, ${shortDay(line.date)}, ${money(line.amount, line.currency)}`}
      />
    );
  if (line.statement)
    return (
      <div className='sheet on-white p-5'>
        <p className='label mb-2'>No receipt. In their own words:</p>
        <p className='pen text-[18px] leading-snug'>{line.statement}</p>
      </div>
    );
  return null;
}

/** 2 lines that may be the same purchase, next to each other. */
export function DoublePair({ line, double }: { line: Expense; double: Double }) {
  const { book } = useDesk();
  const [open, setOpen] = useState(false);
  const other = book.expenses.find((e) => e.id === double.otherId);
  const side = (item: Expense | undefined, who: string) => (
    <div>
      {item ? <Thumb line={item} className='mb-2' /> : null}
      <b className='block font-[650]'>{who}</b>
      <span className='sum'>{money(double.amount, double.currency)}</span>
      <span className='block text-[14px]'>
        {(item ?? double).shop}, {shortDay((item ?? double).date)}
      </span>
      {item ? <span className='pen block text-[14px]'>{item.purpose}</span> : null}
    </div>
  );
  const name = (id: string) => book.members.find((m) => m.id === id)?.name ?? '';
  return (
    <div>
      <p className='wrong mb-1.5'>
        {double.why === 'file'
          ? 'Looks like a double: both have the same photo.'
          : 'Looks like a double: same amount, date, and shop.'}
      </p>
      <div className='pair'>
        {side(line, name(line.memberId))}
        {side(other, double.who)}
      </div>
      {other?.receiptId && line.receiptId ? (
        <button type='button' className='words mt-1' onClick={() => setOpen(true)}>
          Compare the photos
        </button>
      ) : null}
      <Dialog open={open} onClose={() => setOpen(false)} title='Side by side' wide>
        <div className='grid gap-4 sm:grid-cols-2'>
          {[line, other].map((item) =>
            item ? (
              <div key={item.id}>
                <LineReceipt line={item} className='h-[52vh]' />
                <p className='mt-2 font-semibold'>{name(item.memberId)}</p>
                <p className='pen'>{item.purpose}</p>
              </div>
            ) : null
          )}
        </div>
      </Dialog>
    </div>
  );
}

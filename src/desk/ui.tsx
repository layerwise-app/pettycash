import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode
} from 'react';
import { money as format } from '~/core/money';
import type { Expense, Sheet } from '~/core/types';
import { useDesk, type ViewName } from './context';

export const cx = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(' ');

/** Follows the address inside the app, and stays a real link. */
export function Go({
  to,
  id,
  search,
  children,
  ...rest
}: {
  to: ViewName;
  id?: string;
  search?: Record<string, string | undefined>;
} & Omit<ComponentProps<'a'>, 'href' | 'id'>) {
  const { href, go } = useDesk();
  return (
    <a
      {...rest}
      href={href(to, { id, search })}
      onClick={(event) => {
        rest.onClick?.(event);
        if (
          event.defaultPrevented ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.button
        )
          return;
        event.preventDefault();
        go(to, { id, search });
      }}
    >
      {children}
    </a>
  );
}

export function Sum({
  amount,
  currency,
  className
}: {
  amount: number;
  currency: string;
  className?: string;
}) {
  return <span className={cx('sum', className)}>{format(amount, currency)}</span>;
}

/** What someone paid, and what it is in company money when that differs. */
export function LineSum({ line, className }: { line: Expense; className?: string }) {
  const { book } = useDesk();
  const home = book.company.currency;
  return (
    <span className='grid justify-items-end'>
      <Sum amount={line.amount} currency={line.currency} className={className} />
      {line.currency === home ? null : (
        <span className='text-[13px]'>
          {line.homeAmount === null ? 'no rate yet' : format(line.homeAmount, home)}
        </span>
      )}
    </span>
  );
}

export const Swatch = ({ sheet }: { sheet: Sheet }) => (
  <span aria-hidden='true' className={cx('swatch', `on-${sheet}`)} />
);

export function Field({
  label,
  hint,
  children,
  className
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cx('field', className)}>
      <span className='label'>{label}</span>
      {children}
      {hint ? <span className='text-[13px] text-[var(--hint)]'>{hint}</span> : null}
    </label>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  wide,
  children
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (open && dialog && !dialog.open) {
      dialog.showModal();
      // The browser picks Close, the first thing in the window. The first field is where work starts.
      dialog
        .querySelector<HTMLElement>(':is(input, textarea, select):not(:disabled, [type=hidden], [type=file])')
        ?.focus({ preventScroll: true });
    }
    if (!open && dialog?.open) dialog.close();
  }, [open]);
  if (!open) return null;
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={cx('dialog', wide && 'dialog-wide')}
      // React also passes on the close of a window inside this one.
      onClose={(event) => event.target === ref.current && onClose()}
      onClick={(event) => event.target === ref.current && onClose()}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey) || event.repeat) return;
        const target = event.target as HTMLElement;
        // A window can hold another one, and only the one in use sends.
        if (target.closest('dialog') !== ref.current) return;
        event.preventDefault();
        target.closest('form')?.querySelector<HTMLButtonElement>('button:not([type=button])')?.click();
      }}
    >
      <div className='mb-4 flex items-start justify-between gap-4'>
        <h2 id={id} className='part-title pt-2'>
          {title}
        </h2>
        <button type='button' className='btn btn-small' onClick={onClose}>
          Close
        </button>
      </div>
      {children}
    </dialog>
  );
}

/** The keys that send a form from inside a field. */
export function SendKeys() {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  return <span className='key-hint'>{mac ? '⌘' : 'Ctrl'} Enter</span>;
}

/** Runs 1 action at a time and says what happened. */
export function useRun() {
  const { run, say } = useDesk();
  const [busy, setBusy] = useState(false);
  return {
    busy,
    run: async (command: Parameters<typeof run>[0], quiet = false) => {
      if (busy) return { ok: false, said: '' };
      setBusy(true);
      try {
        const outcome = await run(command);
        if (!outcome.ok || !quiet) say(outcome.said, !outcome.ok);
        return outcome;
      } finally {
        setBusy(false);
      }
    }
  };
}

export const reducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Tears a sheet off at its perforation: the left side comes loose first, then
 * the whole page swings away. Take hold of the sheet before the change, and
 * tear once it's saved. A copy moves, so the next sheet is already there,
 * readable, and can be clicked.
 */
export function holdSheet(sheet: HTMLElement | null) {
  if (!sheet || reducedMotion()) return () => undefined;
  const { left, top } = sheet.getBoundingClientRect();
  const box = { left, top, width: sheet.offsetWidth, height: sheet.offsetHeight };
  const copy = sheet.cloneNode(true) as HTMLElement;
  copy.removeAttribute('id');
  copy.setAttribute('aria-hidden', 'true');
  copy.inert = true;
  const place = {
    position: 'absolute',
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    margin: '0',
    overflow: 'hidden',
    pointerEvents: 'none',
    transformOrigin: '100% 0'
  };
  Object.assign(copy.style, place, { zIndex: '51', transform: 'none' });
  return (then?: 'pink') => tear(copy, place, box, then);
}

function tear(
  copy: HTMLElement,
  place: Record<string, string>,
  box: { top: number; width: number },
  then?: 'pink'
) {
  // Clipped to the window, so a phone never widens the page for it.
  const layer = document.createElement('div');
  layer.className = 'tear-layer';
  document.body.appendChild(layer);
  if (then) {
    // For a moment the next copy shows, so it's clear who has it now.
    const next = document.createElement('div');
    next.className = `sheet on-${then}`;
    next.setAttribute('aria-hidden', 'true');
    Object.assign(next.style, place, { zIndex: '50' });
    layer.appendChild(next);
    next
      .animate(
        [
          { transform: 'none', offset: 0 },
          { transform: 'none', offset: 0.62 },
          { transform: `translateY(${window.innerHeight - box.top + 20}px)`, offset: 1 }
        ],
        { duration: 760, fill: 'forwards', easing: 'cubic-bezier(.5,0,.8,.4)' }
      );
  }
  layer.appendChild(copy);
  copy
    .animate(
      [
        { transform: 'rotate(0deg)', easing: 'cubic-bezier(.3,0,.3,1)' },
        { transform: 'rotate(-2.6deg) translateY(3px)', offset: 0.34, easing: 'cubic-bezier(.5,0,.9,.6)' },
        { transform: `translate(${box.width * 0.35 + 60}px, ${window.innerHeight * 0.6}px) rotate(13deg)`, opacity: 1, offset: 0.92 },
        { transform: `translate(${box.width * 0.4 + 80}px, ${window.innerHeight * 0.75}px) rotate(15deg)`, opacity: 0 }
      ],
      { duration: 640, fill: 'forwards' }
    );
  setTimeout(() => layer.remove(), then ? 780 : 650);
}

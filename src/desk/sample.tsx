import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { visibleBook } from '~/core/book';
import { applyPlan, plan, Refused, type Command } from '~/core/commands';
import type { Book } from '~/core/types';
import { sampleBook, sampleNow } from '~/sample/build';
import { sampleSeats } from '~/sample/company';
import { DeskContext, type DeskValue, type Outcome, type Piece, type Place, type ViewName } from './context';
import { notSent } from './outbox';
import { firstView, useSaid } from './shell';
import { empty, find, keep } from './store';

export type Seat = keyof typeof sampleSeats;
const key = 'petty-cash-sample-1';
const views: ViewName[] = ['sheet', 'new', 'claim', 'pile', 'lines', 'books', 'reports', 'settings'];

/**
 * The whole app on the sample company. It runs the same rules as the server,
 * but everything stays in this browser.
 */
export function SampleDesk({
  search,
  children
}: {
  search: Record<string, string>;
  children: (seat: Seat, reset: () => void, changed: boolean) => ReactNode;
}) {
  const navigate = useNavigate();
  const seat: Seat = search.as && search.as in sampleSeats ? (search.as as Seat) : 'employee';
  const [book, setBook] = useState<Book>(sampleBook);
  const [changed, setChanged] = useState(false);
  const latest = useRef(book);
  const opened = useRef<number | null>(null);
  const { say, strip } = useSaid();

  useEffect(() => {
    opened.current = Date.now();
    try {
      const saved = localStorage.getItem(key);
      if (!saved) return;
      latest.current = JSON.parse(saved) as Book;
      setBook(latest.current);
      setChanged(true);
    } catch {
      localStorage.removeItem(key);
    }
  }, []);

  // The sample's clock starts on May 29, 2026, at 10:20 AM and then runs on.
  const now = useCallback(() => {
    const last = latest.current.changes.at(-1)?.at ?? 0;
    const passed = opened.current ? Date.now() - opened.current : 0;
    return Math.max(sampleNow, last) + passed;
  }, []);

  const me = book.members.find((m) => m.id === sampleSeats[seat])!;
  const visible = useMemo(() => visibleBook(book, me, sampleNow), [book, me]);

  const save = useCallback((next: Book) => {
    latest.current = next;
    setBook(next);
    setChanged(true);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // A full or blocked storage only means the sample starts over next time.
    }
  }, []);

  const run = useCallback(
    async (command: Command): Promise<Outcome> => {
      try {
        const current = latest.current;
        const self = current.members.find((m) => m.id === sampleSeats[seat])!;
        const result = plan(current, self, command, now());
        if (!result.repeated) save(applyPlan(current, result));
        return { ok: true, said: result.said };
      } catch (error) {
        if (error instanceof Refused) return { ok: false, said: error.message, code: error.code };
        throw error;
      }
    },
    [now, save, seat]
  );

  const attach = useCallback(
    async (piece: Piece): Promise<Outcome> => {
      await keep('photos', piece.id, piece.blob).catch(() => undefined);
      photos.set(piece.id, piece.blob);
      const current = latest.current;
      save({
        ...current,
        receipts: [
          ...current.receipts.filter((r) => r.id !== piece.id),
          {
            id: piece.id,
            companyId: current.company.id,
            memberId: sampleSeats[seat],
            hash: piece.hash,
            type: piece.blob.type as 'image/jpeg',
            size: piece.blob.size,
            key: '',
            name: piece.name,
            createdAt: now()
          }
        ]
      });
      return { ok: true, said: '' };
    },
    [now, save, seat]
  );

  const receiptUrl = useCallback(async ({ receiptId }: { receiptId: string | null }, small?: boolean) => {
    if (!receiptId) return null;
    const drawn = latest.current.receipts.find((r) => r.id === receiptId)?.key;
    if (drawn) return small ? drawn.replace('.jpg', '-small.jpg') : drawn;
    const blob = photos.get(receiptId) ?? (await find<Blob>('photos', receiptId).catch(() => undefined));
    if (!blob) return null;
    photos.set(receiptId, blob);
    const url = urls.get(receiptId) ?? URL.createObjectURL(blob);
    urls.set(receiptId, url);
    return url;
  }, []);

  const view = views.find((v) => v === search.view) ?? firstView(me);
  const place = useMemo<Place>(() => {
    const { as: _, view: __, id, ...rest } = search;
    return { view, id, search: rest };
  }, [search, view]);

  const address = useCallback(
    (to: ViewName, options: { id?: string; search?: Record<string, string | undefined> } = {}) => {
      const next: Record<string, string> = {};
      if (seat !== 'employee') next.as = seat;
      if (to !== firstView(me)) next.view = to;
      if (options.id) next.id = options.id;
      for (const [k, v] of Object.entries(options.search ?? {})) if (v) next[k] = v;
      return next;
    },
    [seat, me]
  );

  const value: DeskValue = {
    mode: 'sample',
    book: visible,
    me,
    now,
    place,
    href: (to, options) => {
      const query = new URLSearchParams(address(to, options)).toString();
      return query ? `/?${query}` : '/';
    },
    go: (to, options) =>
      void navigate({
        to: '/',
        search: address(to, options) as never,
        replace: options?.replace,
        resetScroll: !options?.replace,
        hash: ''
      }),
    run,
    add: async (item) => {
      if (item.piece) await attach(item.piece);
      const saved = await run(item.command);
      if (!saved.ok || !item.claimId) return saved;
      const sent = await run({ type: 'send', claimId: item.claimId, lineIds: [item.id] });
      return sent.ok ? sent : { ok: true, said: notSent(sent.said) };
    },
    attach,
    waiting: [],
    dropWaiting: async () => undefined,
    online: true,
    receiptUrl,
    receiptBytes: async (id) => {
      const url = await receiptUrl({ receiptId: id });
      const response = url ? await fetch(url) : null;
      if (!response?.ok) throw new Error('A receipt didn’t load. Try again.');
      return new Uint8Array(await response.arrayBuffer());
    },
    say,
    all: true,
    showAll: () => undefined
  };

  const reset = () => {
    localStorage.removeItem(key);
    void empty('photos').catch(() => undefined);
    latest.current = sampleBook();
    opened.current = Date.now();
    setBook(latest.current);
    setChanged(false);
    say('The sample company is back to how it was.');
  };

  return (
    <DeskContext value={value}>
      {children(seat, reset, changed)}
      {strip}
    </DeskContext>
  );
}

const photos = new Map<string, Blob>();
const urls = new Map<string, string>();

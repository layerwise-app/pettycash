import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { keepsBooks, pileOf } from '~/core/book';
import type { Member } from '~/core/types';
import { petty } from '~/petty.config';
import { Books } from './books';
import { ClaimView } from './claim';
import { useDesk, type ViewName } from './context';
import { Home } from './home';
import { Lines } from './lines';
import { Logo } from './logo';
import { NewLine } from './new-line';
import { Pile } from './pile';
import { Reports } from './reports';
import { Settings } from './settings';
import { Go } from './ui';

/** Where each role starts: with the sheet that is theirs. */
export const firstView = (me: Pick<Member, 'role'>): ViewName =>
  me.role === 'employee' ? 'sheet' : me.role === 'bookkeeper' ? 'books' : 'pile';

const leads = (me: Member) => me.role === 'manager' || me.role === 'owner';

export function Tabs() {
  const { book, me, now, place } = useDesk();
  const pile = leads(me) ? pileOf(book, me, now()).length : 0;
  const books = keepsBooks(me)
    ? new Set(book.expenses.filter((e) => e.step === 'books' && e.memberId !== me.id).map((e) => e.claimId)).size
    : 0;
  const back = book.expenses.filter((e) => e.memberId === me.id && e.step === 'returned').length;
  const tabs: { view: ViewName; word: string; count?: number; sheet?: string }[] = [
    ...(leads(me) ? [{ view: 'pile' as const, word: 'Pile', count: pile }] : []),
    ...(keepsBooks(me) ? [{ view: 'books' as const, word: 'Books', count: books, sheet: 'count-pink' }] : []),
    { view: 'sheet', word: 'My sheet', count: back, sheet: '!bg-white' },
    { view: 'lines', word: 'Lines' },
    ...(petty.parts.reports ? [{ view: 'reports' as const, word: 'Reports' }] : []),
    { view: 'settings', word: 'Settings' }
  ];
  const now_ =
    place.view === 'new' ? 'sheet' : place.view === 'claim' ? (me.role === 'employee' ? 'sheet' : 'lines') : place.view;
  return (
    <nav aria-label='Main' className='tabs' data-away={place.view === 'new'}>
      {tabs.map((tab) => (
        <Go key={tab.view} to={tab.view} className='tab' aria-current={tab.view === now_ ? 'page' : undefined}>
          {tab.word}
          {tab.count ? (
            <span className={`count ${tab.sheet ?? ''}`}>
              {tab.count}
              <span className='sr-only'> waiting</span>
            </span>
          ) : null}
        </Go>
      ))}
    </nav>
  );
}

export function Views() {
  const { place, me } = useDesk();
  if (place.view === 'new') return <NewLine key={`${place.id ?? ''}${place.search.kind ?? ''}`} />;
  if (place.view === 'claim') return <ClaimView />;
  if (place.view === 'pile' && leads(me)) return <Pile />;
  if (place.view === 'books' && keepsBooks(me)) return <Books />;
  if (place.view === 'lines') return <Lines />;
  if (place.view === 'reports' && petty.parts.reports) return <Reports />;
  if (place.view === 'settings') return <Settings />;
  return <Home />;
}

export const Brand = ({ children }: { children?: ReactNode }) => (
  <span className='brand'>
    <Logo />
    {petty.name}
    {children}
  </span>
);

/** 1 sentence about what just happened, read out loud by screen readers. */
export function useSaid() {
  const [said, setSaid] = useState<{ text: string; bad: boolean; id: number } | null>(null);
  useEffect(() => {
    if (!said || said.bad) return;
    const timer = setTimeout(() => setSaid(null), 6000);
    return () => clearTimeout(timer);
  }, [said]);
  const say = useMemo(
    () => (text: string, bad = false) => text && setSaid({ text, bad, id: Date.now() }),
    []
  );
  const show = (box: HTMLDivElement | null) => {
    // Above an open dialog too, which sits in the browser's top layer.
    if (box?.isConnected && !box.matches(':popover-open')) box.showPopover?.();
  };
  const strip = (
    <div aria-live='polite' role='status'>
      {said ? (
        <div key={said.id} ref={show} popover='manual' className='said' data-bad={said.bad}>
          <span>{said.text}</span>
          <button type='button' onClick={() => setSaid(null)}>
            Close
          </button>
        </div>
      ) : null}
    </div>
  );
  return { say, strip };
}

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import type { Command } from '~/core/commands';
import { signOut } from '~/lib/auth-client';
import { getBook, getPulse, run as runOnServer } from '~/lib/petty.functions';
import { petty } from '~/petty.config';
import type { EmailOutcome } from '~/server/emails';
import type { Opened } from '~/server/service';
import { DeskContext, type DeskValue, type Outcome, type Piece, type Place, type ViewName, type Waiting } from './context';
import { deliver, Offline } from './outbox';
import { firstView, useSaid } from './shell';
import { drop, empty, find, findAll, keep } from './store';

const mineOf = async (email: string) =>
  (await findAll<Waiting>('waiting')).filter((w) => w.email === email);
const lastCompany = 'petty-cash-company';

const emailWords = (email: EmailOutcome) =>
  email === 'failed'
    ? ' The email didn’t go out, but it’s saved here.'
    : email === 'limit'
      ? ' Today’s emails are used up, so tell them yourself. It’s saved here.'
      : '';

async function uploadPiece(companyId: string, piece: Piece): Promise<Outcome> {
  const query = new URLSearchParams({ company: companyId, id: piece.id, name: piece.name, hash: piece.hash });
  let response: Response;
  try {
    response = await fetch(`/api/receipts?${query}`, { method: 'POST', body: piece.blob });
  } catch {
    throw new Offline();
  }
  if (response.ok) return { ok: true, said: '' };
  if (response.status >= 502) throw new Offline();
  const { message } = (await response.json().catch(() => ({}))) as { message?: string };
  return {
    ok: false,
    said: message ?? 'The photo didn’t arrive. Try again.',
    code: response.status === 401 ? 'sign in' : undefined
  };
}

/** A failed call without an answer means there was no connection. */
async function command(companyId: string, input: Command): Promise<Outcome> {
  let answer;
  try {
    answer = await runOnServer({ data: { companyId, command: input } });
  } catch (error) {
    if (error instanceof TypeError || !navigator.onLine) throw new Offline();
    return { ok: false, said: 'Something went wrong. Nothing was saved. Try again.' };
  }
  return answer.ok
    ? { ok: true, said: answer.value.said + emailWords(answer.value.email) }
    : { ok: false, said: answer.message, code: answer.code };
}

const receiptUrl: DeskValue['receiptUrl'] = async ({ receiptId }) =>
  receiptId ? `/api/receipts/${receiptId}` : null;

type State =
  | { at: 'loading' }
  | { at: 'problem'; message: string; signIn?: boolean }
  | { at: 'open'; opened: Opened };

export function LiveDesk({
  path,
  search,
  email,
  children,
  loading,
  problem
}: {
  path: string;
  search: Record<string, string>;
  email: string;
  children: ReactNode;
  loading: ReactNode;
  problem: (message: string, retry: () => void, signIn: boolean) => ReactNode;
}) {
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ at: 'loading' });
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [online, setOnline] = useState(() => navigator.onLine);
  const all = useRef(false);
  const { say, strip } = useSaid();
  const opened = state.at === 'open' ? state.opened : null;
  const companyId = opened?.book.company.id;

  const load = useCallback(async (wanted?: string) => {
    try {
      const answer = await getBook({
        data: {
          companyId: wanted ?? localStorage.getItem(lastCompany) ?? undefined,
          all: all.current,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
        }
      });
      if (!answer.ok) {
        setState({ at: 'problem', message: answer.message, signIn: answer.code === 'sign in' });
        return;
      }
      localStorage.setItem(lastCompany, answer.value.book.company.id);
      setState({ at: 'open', opened: answer.value });
      setOnline(true);
      if (petty.parts.offline) await keep('kept', email, answer.value).catch(() => undefined);
    } catch {
      // Without a connection the last book is still good enough to add to.
      const kept = await find<Opened>('kept', email).catch(() => undefined);
      setOnline(false);
      setState((s) =>
        s.at === 'open'
          ? s
          : kept
            ? { at: 'open', opened: kept }
            : { at: 'problem', message: 'There is no connection, and this phone hasn’t opened your company yet.' }
      );
    }
  }, [email]);
  useEffect(() => void load(), [load]);

  const readWaiting = useCallback(async () => {
    const items = await mineOf(email).catch(() => []);
    setWaiting(items.sort((a, b) => a.at - b.at));
  }, [email]);

  // 1 tab at a time empties the box, and the server ignores repeats anyway.
  const flush = useCallback(async () => {
    const work = async () => {
      const done = await deliver({
        list: () => mineOf(email),
        save: (item) => keep('waiting', item.id, item),
        drop: (id) => drop('waiting', id),
        upload: uploadPiece,
        command
      });
      await readWaiting();
      if (done.length) await load();
      return done;
    };
    return navigator.locks ? navigator.locks.request('petty-cash-waiting', work) : work();
  }, [load, readWaiting, email]);

  useEffect(() => {
    void readWaiting().then(flush);
    const up = () => {
      setOnline(true);
      void flush().then((done) => {
        if (done.length)
          say(done.length === 1 ? done[0]!.outcome.said : `${done.length} lines went out from this phone.`);
      });
    };
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, [flush, readWaiting, say]);

  // Ask for changes while someone is looking, and never in a hidden tab.
  const version = opened?.book.company.version;
  useEffect(() => {
    if (!companyId) return;
    const ask = async () => {
      if (document.hidden) return;
      try {
        const answer = await getPulse({ data: { companyId } });
        if (answer.ok ? answer.value !== version : answer.code !== 'no') await load(companyId);
        setOnline(true);
        if ((await mineOf(email)).some((i) => !i.problem)) await flush();
      } catch {
        setOnline(false);
      }
    };
    const timer = setInterval(() => void ask(), petty.limits.refreshSeconds * 1000);
    const back = () => !document.hidden && void ask();
    document.addEventListener('visibilitychange', back);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', back);
    };
  }, [companyId, version, load, flush, email]);

  const run = useCallback(
    async (input: Command): Promise<Outcome> => {
      try {
        const outcome = await command(companyId!, input);
        // After a refusal the page may be out of date, so it reads again too.
        await load(companyId);
        return outcome;
      } catch (error) {
        if (!(error instanceof Offline)) throw error;
        setOnline(false);
        return { ok: false, said: 'No connection. Nothing was changed, try again when you’re back online.' };
      }
    },
    [companyId, load]
  );

  const me = opened?.book.members.find((m) => m.id === opened.meId);
  const place = useMemo<Place>(() => {
    const [view = '', id] = path.split('/').filter(Boolean);
    const names: ViewName[] = ['sheet', 'new', 'claim', 'pile', 'lines', 'books', 'reports', 'settings'];
    return {
      view: names.find((n) => n === view) ?? (me ? firstView(me) : 'sheet'),
      id: id ? decodeURIComponent(id) : undefined,
      search
    };
  }, [path, search, me]);

  if (state.at === 'loading') return loading;
  if (state.at === 'problem' || !opened || !me)
    return problem(
      state.at === 'problem' ? state.message : 'The page didn’t load. Try again.',
      () => {
        setState({ at: 'loading' });
        void load();
      },
      state.at === 'problem' && !!state.signIn
    );

  const pathOf = (view: ViewName, id?: string) => `/dashboard/${view}${id ? `/${encodeURIComponent(id)}` : ''}`;
  const clean = (input?: Record<string, string | undefined>) =>
    Object.fromEntries(Object.entries(input ?? {}).filter(([, v]) => v)) as Record<string, string>;

  const value: DeskValue = {
    mode: 'live',
    book: opened.book,
    me,
    now: Date.now,
    place,
    href: (view, options) => {
      const query = new URLSearchParams(clean(options?.search)).toString();
      return pathOf(view, options?.id) + (query ? `?${query}` : '');
    },
    go: (view, options) =>
      void navigate({
        to: pathOf(view, options?.id) as never,
        search: clean(options?.search) as never,
        replace: options?.replace,
        resetScroll: !options?.replace
      }),
    run,
    add: async (item) => {
      const waitingItem: Waiting = { ...item, email, companyId: opened.book.company.id, at: Date.now(), problem: null };
      try {
        await keep('waiting', item.id, waitingItem);
      } catch {
        return { ok: false, said: 'This phone has no room to keep the line. Free some space and try again.' };
      }
      const mine = (await flush()).find((d) => d.id === item.id);
      if (!mine) return { ok: true, said: 'Saved on this phone. It goes out when you’re connected.' };
      // A refused line comes off the phone, because the form still has it.
      if (!mine.outcome.ok) await drop('waiting', item.id).then(readWaiting);
      return mine.outcome;
    },
    attach: async (piece) => {
      try {
        return await uploadPiece(opened.book.company.id, piece);
      } catch {
        return { ok: false, said: 'No connection. The new photo wasn’t saved, try again when you’re back online.' };
      }
    },
    waiting: waiting.filter((w) => w.companyId === opened.book.company.id),
    dropWaiting: async (id) => {
      await drop('waiting', id);
      await readWaiting();
    },
    online,
    receiptUrl,
    receiptBytes: async (id) => {
      const response = await fetch(`/api/receipts/${id}`).catch(() => null);
      if (!response?.ok) throw new Error('A receipt didn’t load. Check your connection and try again.');
      return new Uint8Array(await response.arrayBuffer());
    },
    say,
    all: opened.all,
    showAll: () => {
      all.current = true;
      void load(companyId);
    },
    live: {
      verified: opened.verified,
      companies: opened.companies,
      email,
      switchTo: (id) => {
        localStorage.setItem(lastCompany, id);
        setState({ at: 'loading' });
        void load(id);
      },
      signOut: () => {
        if (waiting.length) return say('Lines are still waiting on this phone. Connect first, so they aren’t lost.', true);
        void signOut().then(async () => {
          // Nothing of the company stays on a phone someone else may use.
          localStorage.removeItem(lastCompany);
          await empty('kept').catch(() => undefined);
          window.location.href = '/sign-in';
        });
      },
      refresh: () => load(companyId)
    }
  };
  return (
    <DeskContext value={value}>
      {children}
      {strip}
    </DeskContext>
  );
}

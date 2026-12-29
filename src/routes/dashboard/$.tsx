import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect } from 'react';
import { Loading } from '~/components/loading';
import { PaperPage } from '~/components/paper';
import { useDesk } from '~/desk/context';
import { LiveDesk } from '~/desk/live';
import { Brand, Tabs, Views } from '~/desk/shell';
import { Go } from '~/desk/ui';
import { petty } from '~/petty.config';

export const Route = createFileRoute('/dashboard/$')({
  validateSearch: (search: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(search)
        .filter(([, v]) => typeof v === 'string' || typeof v === 'number')
        .map(([k, v]) => [k, String(v)])
    ) as Record<string, string>,
  component: Dashboard
});

function Dashboard() {
  const { _splat = '' } = Route.useParams();
  const search = Route.useSearch();
  const { email } = Route.useRouteContext();
  useEffect(() => {
    if (petty.parts.offline && import.meta.env.PROD && 'serviceWorker' in navigator)
      void navigator.serviceWorker
        .register('/sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then((ready) =>
          // The files this visit already loaded, so the next one works offline.
          ready.active?.postMessage(performance.getEntriesByType('resource').map((r) => r.name))
        )
        .catch(() => undefined);
  }, []);
  return (
    <LiveDesk
      path={_splat}
      search={search}
      email={email}
      loading={<Loading />}
      problem={(message, retry, signIn) => (
        <PaperPage title={signIn ? 'You’re signed out' : 'Your company didn’t open'}>
          <p className='mb-4'>{message}</p>
          <div className='flex gap-2'>
            {signIn ? (
              <Link to='/sign-in' className='btn btn-main'>
                Sign in
              </Link>
            ) : (
              <button type='button' className='btn btn-main' onClick={retry}>
                Try again
              </button>
            )}
          </div>
        </PaperPage>
      )}
    >
      <Frame />
    </LiveDesk>
  );
}

function Frame() {
  const { book, live, online } = useDesk();
  return (
    <>
      <header className='top'>
        <Go to='sheet' className='brand' aria-label={`${petty.name}, my sheet`}>
          <Brand />
        </Go>
        <Tabs />
        <span className='ml-auto truncate text-[15px]'>{book.company.name}</span>
      </header>
      {online ? null : (
        <p className='mx-auto max-w-[1360px] px-4 pb-1 font-semibold lg:px-8'>
          No connection. You can still photograph receipts, they wait on this phone.
        </p>
      )}
      {live && !live.verified && online ? (
        <p className='mx-auto max-w-[1360px] px-4 pb-1 lg:px-8'>
          Confirm {live.email} so your company’s emails reach you.{' '}
          <Link to='/confirm-email' className='words'>
            Confirm it
          </Link>
        </p>
      ) : null}
      <main className='main'>
        <Views />
      </main>
    </>
  );
}

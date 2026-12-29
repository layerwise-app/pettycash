import { createFileRoute, Link } from '@tanstack/react-router';
import { PublicFooter } from '~/components/paper';
import { sampleCompany, samplePeople, sampleSeats } from '~/sample/company';
import { SampleDesk, type Seat } from '~/desk/sample';
import { Brand, Tabs, Views } from '~/desk/shell';
import { firstName } from '~/core/book';
import { site, siteUrl } from '~/lib/site';
import { petty } from '~/petty.config';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/')({
  validateSearch: (search: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(search)
        .filter(([, v]) => typeof v === 'string' || typeof v === 'number')
        .map(([k, v]) => [k, String(v)])
    ) as Record<string, string>,
  head: () =>
    seo({
      title: `${petty.name}: expenses for small companies`,
      description: site.description,
      path: '/',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: petty.name,
        url: siteUrl('/'),
        applicationCategory: 'BusinessApplication',
        description: site.description
      }
    }),
  component: Landing
});

const seats: { seat: Seat; sheet: string; does: string }[] = [
  { seat: 'employee', sheet: 'on-white', does: 'sends receipts' },
  { seat: 'manager', sheet: 'on-yellow', does: 'approves claims' },
  { seat: 'bookkeeper', sheet: 'on-pink', does: 'pays them back' }
];

/** The app itself, on a sample company, with 3 seats to try. */
function Landing() {
  const search = Route.useSearch();
  const inside = !!search.view || !!search.id || !!search.tab;
  return (
    <SampleDesk search={search}>
      {(seat, reset, changed) => (
        <>
          <header className='top'>
            <Link to='/' className='brand' aria-label={`${petty.name}, start`}>
              <Brand />
            </Link>
            <div className='ml-auto flex items-center gap-x-5'>
              <Link to='/sign-in' className='words whitespace-nowrap'>
                Sign in
              </Link>
              <Link to='/sign-up' className='btn btn-main btn-small !gap-[0.3em]'>
                Start<span className='max-sm:hidden'>your company</span>
              </Link>
            </div>
          </header>
          <div className={`mx-auto max-w-[1360px] px-3 lg:px-8 ${search.view === 'new' ? 'hidden' : ''}`}>
            {inside ? null : (
              <h1 className='page-title max-w-[34ch] pb-3 pt-1 max-lg:text-[25px] lg:pb-5 lg:pt-4 lg:!text-[46px]'>
                {petty.line}
              </h1>
            )}
            <nav aria-label='Try the sample as' className='seats'>
              {seats.map((s) => {
                const [name] = samplePeople[sampleSeats[s.seat]]!;
                return (
                  <Link
                    key={s.seat}
                    to='/'
                    search={(s.seat === 'employee' ? {} : { as: s.seat }) as never}
                    resetScroll={false}
                    className={`seat ${s.sheet}`}
                    data-on={s.seat === seat}
                  >
                    <b className='truncate font-[650] capitalize max-sm:text-[15px]'>{s.seat}</b>
                    <span className='truncate text-[14px]'>
                      <span className='max-sm:hidden'>{name} {s.does}</span>
                      <span className='sm:hidden'>{firstName(name)}</span>
                    </span>
                  </Link>
                );
              })}
            </nav>
            <p className='flex flex-wrap items-center gap-x-4 pb-1 pt-1.5 text-[14px]'>
              <span>
                A made-up company, {sampleCompany.name}. <span className='max-sm:hidden'>What you try stays in this browser.</span>
              </span>
              {changed ? (
                <button type='button' className='words !min-h-7' onClick={reset}>
                  Start the sample over
                </button>
              ) : null}
            </p>
          </div>
          <div className='mx-auto max-w-[1360px] lg:px-8 lg:pt-2'>
            <Tabs />
          </div>
          <main className='main max-lg:!pb-10'>
            <Views key={seat} />
          </main>
          <PublicFooter>
            {petty.name} keeps the record of who spent what and who said yes. It never moves money, and it never
            pretends to read a receipt.
          </PublicFooter>
          {search.view === 'new' ? null : <div className='h-14 lg:hidden' />}
        </>
      )}
    </SampleDesk>
  );
}

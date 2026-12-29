import { Brand } from '~/desk/shell';

/** The shape of a sheet while the real one is on its way. */
export function Loading() {
  return (
    <>
      <header className='top'>
        <Brand />
      </header>
      <main className='main' aria-busy='true'>
        <p className='sr-only' role='status'>
          Opening your company
        </p>
        <div className='sheet on-white max-w-[720px]' aria-hidden='true'>
          <div className='stub min-h-[70px]' />
          <div className='perforation' />
          <div className='page wait-lines'>
            <i className='!h-14' />
            <i className='w-1/2' />
            <i />
            <i className='w-3/4' />
          </div>
        </div>
      </main>
    </>
  );
}

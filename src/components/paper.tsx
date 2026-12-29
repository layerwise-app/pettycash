import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Logo } from '~/desk/logo';
import { Stack } from '~/desk/sheets';
import { petty } from '~/petty.config';

/** A single white sheet for signing in, joining, and problems. */
export function PaperPage({ title, children, foot }: { title: string; children: ReactNode; foot?: ReactNode }) {
  return (
    <div className='flex min-h-dvh flex-col'>
      <header className='top w-full'>
        <Link to='/' className='brand'>
          <Logo />
          {petty.name}
        </Link>
      </header>
      <main className='mx-auto grid w-full max-w-[500px] flex-1 content-start gap-5 px-3 pb-12 pt-6 sm:pt-14'>
        <Stack sheet='white'>
          <div className='stub'>
            <h1 className='slab text-[24px] leading-tight'>{title}</h1>
          </div>
          <div className='perforation' />
          <div className='page'>{children}</div>
        </Stack>
        {foot ? <div className='px-1'>{foot}</div> : null}
      </main>
    </div>
  );
}

/** The badge on public pages. */
export function PublicFooter({ children }: { children?: ReactNode }) {
  return (
    <footer className='border-t-[1.5px] border-[var(--print)]'>
      <div className='mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-x-8 gap-y-4 px-4 py-6 lg:px-8'>
        <p className='max-w-[56ch] text-[15px]'>{children}</p>
        <a href='https://layerwise.app' target='_blank' rel='noopener noreferrer' className='block'>
          <img
            src='https://layerwise.app/powered-by.png'
            alt='Powered by Layerwise'
            width={174}
            height={28}
            loading='lazy'
          />
        </a>
      </div>
    </footer>
  );
}

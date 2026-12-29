import { useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { PaperPage } from './paper';

export function DefaultCatchBoundary({ error }: ErrorComponentProps) {
  const router = useRouter();
  console.error(error);
  return (
    <PaperPage title='This page didn’t open'>
      <p className='mb-4'>What you saved is safe. Try again, and if it keeps happening, come back in a few minutes.</p>
      <div className='flex flex-wrap gap-2'>
        <button type='button' className='btn btn-main' onClick={() => void router.invalidate()}>
          Try again
        </button>
        <a href='/' className='btn'>
          Go to the start
        </a>
      </div>
    </PaperPage>
  );
}

import { Link } from '@tanstack/react-router';
import { PaperPage } from './paper';

export function NotFound() {
  return (
    <PaperPage title='There’s nothing at this address'>
      <p className='mb-4'>The link may be old, or a letter is missing.</p>
      <Link to='/' className='btn btn-main'>
        Go to the start
      </Link>
    </PaperPage>
  );
}

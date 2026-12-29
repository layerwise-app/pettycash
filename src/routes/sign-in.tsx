import { useMutation } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { PaperPage } from '~/components/paper';
import { Field } from '~/desk/ui';
import { track } from '~/lib/analytics';
import { authClient } from '~/lib/auth-client';
import { inside } from '~/lib/inside';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/sign-in')({
  validateSearch: (search: Record<string, unknown>): { to?: string } => ({ to: inside(search.to) }),
  head: () => seo({ title: 'Sign in', noindex: true }),
  component: SignIn
});

function SignIn() {
  const navigate = useNavigate();
  const { to } = Route.useSearch();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const signIn = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.signIn.email({ email, password });
      if (error)
        throw new Error(
          error.status === 401
            ? 'That email and password don’t match. Try again, or reset the password.'
            : (error.message ?? 'Signing in didn’t work. Try again.')
        );
    },
    onSuccess: () => {
      track('login_completed', { method: 'password' });
      return navigate({ to: (to ?? '/dashboard') as never });
    }
  });
  return (
    <PaperPage
      title='Sign in'
      foot={
        <p>
          New here?{' '}
          <Link to='/sign-up' search={{ to }} className='words'>
            Start your company
          </Link>
        </p>
      }
    >
      <form
        className='grid gap-5'
        onSubmit={(e) => {
          e.preventDefault();
          signIn.mutate();
        }}
      >
        <Field label='Email'>
          <input type='email' autoComplete='email' required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label='Password'>
          <input type='password' autoComplete='current-password' required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {signIn.error ? (
          <p role='alert' className='wrong'>
            {signIn.error.message}
          </p>
        ) : null}
        <button className='btn btn-main' disabled={signIn.isPending}>
          {signIn.isPending ? 'Signing in…' : 'Sign in'}
        </button>
        <Link to='/forgot-password' className='words justify-self-start'>
          I forgot my password
        </Link>
      </form>
    </PaperPage>
  );
}

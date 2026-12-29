import { useMutation } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { PaperPage } from '~/components/paper';
import { Field } from '~/desk/ui';
import { track } from '~/lib/analytics';
import { authClient } from '~/lib/auth-client';
import { inside } from '~/lib/inside';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/sign-up')({
  validateSearch: (search: Record<string, unknown>): { to?: string; email?: string } => ({
    to: inside(search.to),
    email: typeof search.email === 'string' ? search.email : undefined
  }),
  head: () => seo({ title: 'Start your company', noindex: true }),
  component: SignUp
});

function SignUp() {
  const navigate = useNavigate();
  const { to, email: invited } = Route.useSearch();
  const joining = to?.startsWith('/join/');
  const [name, setName] = useState('');
  const [email, setEmail] = useState(invited ?? '');
  const [password, setPassword] = useState('');
  const signUp = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.signUp.email({ name, email, password });
      if (error)
        throw new Error(
          error.code === 'USER_ALREADY_EXISTS' || error.status === 422
            ? 'There is already an account with this email. Sign in instead.'
            : (error.message ?? 'The account wasn’t made. Try again.')
        );
      // The account stands, also when this email doesn't go out.
      const sent = await authClient.emailOtp
        .sendVerificationOtp({ email, type: 'email-verification' })
        .then((r) => !r.error)
        .catch(() => false);
      return sent;
    },
    onSuccess: (sent) => {
      track('signup_completed', { method: 'password' });
      return navigate({ to: '/confirm-email', search: { to, sent: sent ? 'yes' : 'no' } });
    }
  });
  return (
    <PaperPage
      title={joining ? 'Make your account' : 'Start your company'}
      foot={
        <p>
          Already have an account?{' '}
          <Link to='/sign-in' search={{ to }} className='words'>
            Sign in
          </Link>
        </p>
      }
    >
      <form
        className='grid gap-5'
        onSubmit={(e) => {
          e.preventDefault();
          signUp.mutate();
        }}
      >
        {joining ? null : (
          <p>Your account gets its own company, and you’re its owner. You invite the others from Settings.</p>
        )}
        <Field label='Your name'>
          <input autoComplete='name' required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label='Email'>
          <input type='email' autoComplete='email' required value={email} readOnly={!!invited} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label='Password' hint='8 characters or more'>
          <input type='password' autoComplete='new-password' required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {signUp.error ? (
          <p role='alert' className='wrong'>
            {signUp.error.message}
          </p>
        ) : null}
        <button className='btn btn-main' disabled={signUp.isPending}>
          {signUp.isPending ? 'Making your account…' : 'Make the account'}
        </button>
      </form>
    </PaperPage>
  );
}

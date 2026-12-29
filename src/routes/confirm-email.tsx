import { useMutation } from '@tanstack/react-query';
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { PaperPage } from '~/components/paper';
import { Field } from '~/desk/ui';
import { authClient } from '~/lib/auth-client';
import { getAuthSession } from '~/lib/auth.functions';
import { inside } from '~/lib/inside';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/confirm-email')({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): { to?: string; sent?: 'yes' | 'no' } => ({
    to: inside(search.to),
    sent: search.sent === 'yes' || search.sent === 'no' ? search.sent : undefined
  }),
  beforeLoad: async () => {
    const session = await getAuthSession();
    if (!session) throw redirect({ to: '/sign-in' });
    return { email: session.user.email };
  },
  head: () => seo({ title: 'Confirm your email', noindex: true }),
  component: ConfirmEmail
});

function ConfirmEmail() {
  const navigate = useNavigate();
  const { email } = Route.useRouteContext();
  const { to, sent } = Route.useSearch();
  const next = to ?? '/dashboard';
  const [otp, setOtp] = useState('');
  const send = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.emailOtp.sendVerificationOtp({ email, type: 'email-verification' });
      if (error) throw new Error(error.message ?? 'The email didn’t go out. Try again in a minute.');
    }
  });
  const confirm = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.emailOtp.verifyEmail({ email, otp });
      if (error) throw new Error('That code doesn’t fit. Check it, or get a new one.');
    },
    onSuccess: () => navigate({ to: next as never })
  });
  const out = send.isSuccess || (sent === 'yes' && !send.isError);
  return (
    <PaperPage title='Confirm your email'>
      <form
        className='grid gap-5'
        onSubmit={(e) => {
          e.preventDefault();
          confirm.mutate();
        }}
      >
        <p>
          {out
            ? `We sent a code of 6 digits to ${email}. It works for 5 minutes.`
            : sent === 'no'
              ? `Your account is ready. The email to ${email} didn’t go out, so get a code now or do this later.`
              : `Get a code of 6 digits at ${email}.`}
        </p>
        {out ? (
          <Field label='Code'>
            <input
              className='sum !text-[30px] tracking-[0.12em]'
              inputMode='numeric'
              autoComplete='one-time-code'
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
            />
          </Field>
        ) : null}
        {confirm.error || send.error ? (
          <p role='alert' className='wrong'>
            {(confirm.error ?? send.error)!.message}
          </p>
        ) : null}
        {out ? (
          <button className='btn btn-main' disabled={otp.length < 6 || confirm.isPending}>
            {confirm.isPending ? 'Checking…' : 'Confirm'}
          </button>
        ) : (
          <button type='button' className='btn btn-main' disabled={send.isPending} onClick={() => send.mutate()}>
            {send.isPending ? 'Sending…' : 'Send me a code'}
          </button>
        )}
        <div className='flex flex-wrap gap-x-6'>
          {out ? (
            <button type='button' className='words' disabled={send.isPending} onClick={() => { confirm.reset(); send.mutate(); }}>
              {send.isPending ? 'Sending…' : 'Send another code'}
            </button>
          ) : null}
          <Link to={next as never} className='words'>
            Do this later
          </Link>
        </div>
      </form>
    </PaperPage>
  );
}

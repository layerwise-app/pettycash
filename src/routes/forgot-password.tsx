import { useMutation } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { PaperPage } from '~/components/paper';
import { Field } from '~/desk/ui';
import { track } from '~/lib/analytics';
import { authClient } from '~/lib/auth-client';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/forgot-password')({
  head: () => seo({ title: 'Reset your password', noindex: true }),
  component: ForgotPassword
});

function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const ask = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.emailOtp.requestPasswordReset({ email });
      if (error) throw new Error(error.message ?? 'The email didn’t go out. Try again in a minute.');
    }
  });
  const reset = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.emailOtp.resetPassword({ email, otp, password });
      if (error) throw new Error('That code doesn’t fit, or it’s older than 5 minutes. Get a new one.');
    },
    onSuccess: () => track('password_reset_completed')
  });
  if (reset.isSuccess)
    return (
      <PaperPage title='Your password is new'>
        <p className='mb-4'>Sign in with it now.</p>
        <Link to='/sign-in' className='btn btn-main'>
          Sign in
        </Link>
      </PaperPage>
    );
  return (
    <PaperPage
      title='Reset your password'
      foot={
        <Link to='/sign-in' className='words'>
          Back to signing in
        </Link>
      }
    >
      {ask.isSuccess ? (
        <form
          className='grid gap-5'
          onSubmit={(e) => {
            e.preventDefault();
            reset.mutate();
          }}
        >
          <p>If {email} has an account, a code of 6 digits is on its way. It works for 5 minutes.</p>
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
          <Field label='New password' hint='8 characters or more'>
            <input type='password' autoComplete='new-password' minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          {reset.error || ask.error ? (
            <p role='alert' className='wrong'>
              {(reset.error ?? ask.error)!.message}
            </p>
          ) : null}
          <button className='btn btn-main' disabled={otp.length < 6 || password.length < 8 || reset.isPending}>
            {reset.isPending ? 'Saving…' : 'Save the new password'}
          </button>
          <button type='button' className='words justify-self-start' onClick={() => { reset.reset(); ask.reset(); }}>
            Get another code
          </button>
        </form>
      ) : (
        <form
          className='grid gap-5'
          onSubmit={(e) => {
            e.preventDefault();
            ask.mutate();
          }}
        >
          <Field label='Email'>
            <input type='email' autoComplete='email' required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          {ask.error ? (
            <p role='alert' className='wrong'>
              {ask.error.message}
            </p>
          ) : null}
          <button className='btn btn-main' disabled={ask.isPending}>
            {ask.isPending ? 'Sending…' : 'Send me a code'}
          </button>
        </form>
      )}
    </PaperPage>
  );
}

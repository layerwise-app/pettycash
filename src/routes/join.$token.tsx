import { useMutation } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { PaperPage } from '~/components/paper';
import { signOut } from '~/lib/auth-client';
import { acceptInvite, getInvitation } from '~/lib/petty.functions';
import { seo } from '~/utils/seo';

export const Route = createFileRoute('/join/$token')({
  ssr: false,
  loader: ({ params }) => getInvitation({ data: { token: params.token } }),
  head: () => seo({ title: 'Join your company', noindex: true }),
  component: Join
});

function Join() {
  const { token } = Route.useParams();
  const { invitation, signedInAs } = Route.useLoaderData();
  const accept = useMutation({
    mutationFn: async () => {
      const done = await acceptInvite({ data: { token } });
      if (!done.ok) throw new Error(done.message);
      localStorage.setItem('petty-cash-company', done.value.companyId);
    },
    onSuccess: () => {
      window.location.href = '/dashboard';
    }
  });
  if (invitation.state !== 'open')
    return (
      <PaperPage
        title={
          invitation.state === 'used'
            ? 'This invitation was already used'
            : invitation.state === 'expired'
              ? 'This invitation has expired'
              : 'This invitation isn’t valid'
        }
      >
        <p className='mb-4'>
          {invitation.state === 'used'
            ? 'Each link works once. If it was you, sign in.'
            : 'Ask the owner of your company for a new one.'}
        </p>
        <Link to='/sign-in' className='btn btn-main'>
          Sign in
        </Link>
      </PaperPage>
    );
  const { company, from, role, email } = invitation;
  const here = `/join/${token}`;
  const fits = signedInAs?.toLowerCase() === email;
  return (
    <PaperPage title={`Join ${company}`}>
      <p className='mb-5'>
        {from} added you as {/^[aeio]/.test(role) ? 'an' : 'a'} {role}, with the address <b>{email}</b>.
      </p>
      {accept.error ? (
        <p role='alert' className='wrong mb-4'>
          {accept.error.message}
        </p>
      ) : null}
      {!signedInAs ? (
        <div className='flex flex-wrap gap-2'>
          <Link to='/sign-up' search={{ to: here, email }} className='btn btn-main'>
            Make an account
          </Link>
          <Link to='/sign-in' search={{ to: here }} className='btn'>
            I have an account
          </Link>
        </div>
      ) : fits ? (
        <button type='button' className='btn btn-main w-full' disabled={accept.isPending} onClick={() => accept.mutate()}>
          {accept.isPending ? 'Joining…' : `Join ${company}`}
        </button>
      ) : (
        <>
          <p className='mb-4'>You’re signed in as {signedInAs}. Sign out, then open the link again.</p>
          <button type='button' className='btn' onClick={() => void signOut().then(() => window.location.reload())}>
            Sign out
          </button>
        </>
      )}
    </PaperPage>
  );
}

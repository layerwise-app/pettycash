import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { Loading } from '~/components/loading';
import { getAuthSession } from '~/lib/auth.functions';
import { seo } from '~/utils/seo';

const keptEmail = 'petty-cash-email';

/**
 * Signed-in pages are drawn in the browser only. The page source has no
 * company data in it, whoever asks, and the phone can open it offline.
 */
export const Route = createFileRoute('/dashboard')({
  ssr: false,
  beforeLoad: async ({ location }) => {
    let session;
    try {
      session = await getAuthSession();
    } catch {
      // No connection: what this phone already has can still open.
      const email = localStorage.getItem(keptEmail);
      if (email) return { email };
      throw redirect({ to: '/sign-in' });
    }
    if (!session) {
      localStorage.removeItem(keptEmail);
      throw redirect({ to: '/sign-in', search: { to: location.href } as never });
    }
    localStorage.setItem(keptEmail, session.user.email);
    return { email: session.user.email };
  },
  head: () => seo({ title: 'Your company', noindex: true }),
  pendingMs: 0,
  pendingComponent: Loading,
  component: Outlet
});

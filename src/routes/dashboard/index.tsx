import { createFileRoute, redirect } from '@tanstack/react-router';

// The splat page picks the first sheet for the person's role.
export const Route = createFileRoute('/dashboard/')({
  beforeLoad: () => {
    throw redirect({ to: '/dashboard/$', params: { _splat: 'start' }, replace: true });
  }
});

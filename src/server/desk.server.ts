import { env } from 'cloudflare:workers';
import { db } from '~/db';
import { auth } from '~/lib/auth';
import '~/lib/email';
import '~/lib/storage';
import type { Desk, Person } from './service';

export async function personFrom(request: Request): Promise<Person | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return null;
  const { id, name, email, emailVerified } = session.user;
  return { id, name, email, emailVerified };
}

export function deskFor(request: Request): Desk {
  return {
    db,
    now: Date.now(),
    origin: new URL(request.url).origin,
    send: (input) => env.EMAIL.send(input),
    files: env.STORAGE
  };
}

/** Session cookies travel to embedded previews, so the origin is checked. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return request.headers.get('sec-fetch-site') !== 'cross-site';
  try {
    const { host } = new URL(origin);
    return (
      host === new URL(request.url).host ||
      host === request.headers.get('host') ||
      host === request.headers.get('x-forwarded-host')
    );
  } catch {
    return false;
  }
}

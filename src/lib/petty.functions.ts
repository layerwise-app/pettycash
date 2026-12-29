import { createMiddleware, createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { Refused, type Command } from '~/core/commands';
import type { Role } from '~/core/types';
import { deskFor, personFrom, sameOrigin } from '~/server/desk.server';
import {
  acceptInvitation,
  cancelInvitation,
  invite,
  listInvitations,
  openBook,
  pulse,
  readInvitation,
  runCommand
} from '~/server/service';

export type Answer<T> =
  | { ok: true; value: T }
  | { ok: false; code: Refused['code'] | 'sign in'; message: string };

/** Problems a person can act on travel as data. Anything else stays an error. */
async function answer<T>(work: () => Promise<T>): Promise<Answer<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    if (error instanceof Refused)
      return { ok: false, code: error.code, message: error.message };
    console.error(error);
    return {
      ok: false,
      code: 'no',
      message: 'Something went wrong on our side. Nothing was saved. Try again.'
    };
  }
}

const signedOut = {
  ok: false,
  code: 'sign in',
  message: 'You’re signed out. Sign in again, nothing you typed is lost.'
} as const;

/** Every function below starts from the session, never from the input. */
const withPerson = createMiddleware({ type: 'function' }).server(
  async ({ next }) => {
    const request = getRequest();
    if (request.method !== 'GET' && !sameOrigin(request))
      throw new Error('This request came from another site.');
    return next({
      context: { person: await personFrom(request), desk: deskFor(request) }
    });
  }
);

export const getBook = createServerFn({ method: 'POST' })
  .middleware([withPerson])
  .validator(
    (input: { companyId?: string; all?: boolean; timeZone?: string }) => input
  )
  .handler(({ data, context: { person, desk } }) =>
    person ? answer(() => openBook(desk, person, data)) : signedOut
  );

export const getPulse = createServerFn({ method: 'POST' })
  .middleware([withPerson])
  .validator((input: { companyId: string }) => input)
  .handler(({ data, context: { person, desk } }) =>
    person ? answer(() => pulse(desk.db, person, data.companyId)) : signedOut
  );

export const run = createServerFn({ method: 'POST' })
  .middleware([withPerson])
  .validator((input: { companyId: string; command: Command }) => input)
  .handler(({ data, context: { person, desk } }) =>
    person ? answer(() => runCommand(desk, person, data)) : signedOut
  );

export const getInvitations = createServerFn({ method: 'POST' })
  .middleware([withPerson])
  .validator((input: { companyId: string }) => input)
  .handler(({ data, context: { person, desk } }) =>
    person
      ? answer(() => listInvitations(desk.db, person, data.companyId))
      : signedOut
  );

export const invitePerson = createServerFn({ method: 'POST' })
  .middleware([withPerson])
  .validator(
    (input: {
      companyId: string;
      email: string;
      role: Role;
      managerId: string | null;
    }) => input
  )
  .handler(({ data, context: { person, desk } }) =>
    person ? answer(() => invite(desk, person, data)) : signedOut
  );

export const cancelInvite = createServerFn({ method: 'POST' })
  .middleware([withPerson])
  .validator((input: { companyId: string; id: string }) => input)
  .handler(({ data, context: { person, desk } }) =>
    person ? answer(() => cancelInvitation(desk, person, data)) : signedOut
  );

/** Whoever holds the link may read the invitation it belongs to. */
export const getInvitation = createServerFn({ method: 'POST' })
  .middleware([withPerson])
  .validator((input: { token: string }) => input)
  .handler(async ({ data, context: { person, desk } }) => ({
    invitation: await readInvitation(desk, data.token),
    signedInAs: person?.email ?? null
  }));

export const acceptInvite = createServerFn({ method: 'POST' })
  .middleware([withPerson])
  .validator((input: { token: string }) => input)
  .handler(({ data, context: { person, desk } }) =>
    person ? answer(() => acceptInvitation(desk, person, data.token)) : signedOut
  );

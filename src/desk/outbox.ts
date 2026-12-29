import type { Command } from '~/core/commands';
import type { Outcome, Piece, Waiting } from './context';

/** Thrown when there is no way to reach the server. The item stays. */
export class Offline extends Error {}

export type Carrier = {
  list: () => Promise<Waiting[]>;
  save: (item: Waiting) => Promise<unknown>;
  drop: (id: string) => Promise<unknown>;
  upload: (companyId: string, piece: Piece) => Promise<Outcome>;
  command: (companyId: string, command: Command) => Promise<Outcome>;
};

export type Delivered = { id: string; outcome: Outcome };

/**
 * Sends what waits, oldest first. Photo, line, and claim each have an id that
 * was made on the phone, so a try that got through but was never confirmed
 * can be repeated: the server knows the id and does nothing the second time.
 */
export async function deliver(carrier: Carrier): Promise<Delivered[]> {
  const done: Delivered[] = [];
  const items = (await carrier.list()).sort((a, b) => a.at - b.at);
  for (const item of items) {
    if (item.problem) continue;
    try {
      const steps = [
        () => (item.piece ? carrier.upload(item.companyId, item.piece) : null),
        () => carrier.command(item.companyId, item.command),
        () =>
          item.claimId
            ? carrier.command(item.companyId, {
                type: 'send',
                claimId: item.claimId,
                lineIds: [item.id]
              })
            : null
      ];
      let outcome: Outcome = { ok: true, said: '' };
      let refused = false;
      for (const [index, step] of steps.entries()) {
        const result = await step();
        if (!result) continue;
        outcome = result;
        if (outcome.ok) continue;
        // Signed out: it can go after signing in again.
        if (outcome.code === 'sign in') throw new Offline();
        // The line arrived and only sending it was refused. It's on the white
        // sheet now, so nothing has to be repeated from here.
        if (index === 2) outcome = { ok: true, said: notSent(outcome.said) };
        else refused = true;
        break;
      }
      if (refused) await carrier.save({ ...item, problem: outcome.said });
      else await carrier.drop(item.id);
      done.push({ id: item.id, outcome });
    } catch (error) {
      if (error instanceof Offline) break;
      throw error;
    }
  }
  return done;
}

export const notSent = (why: string) =>
  `It’s on your white sheet, but it wasn’t sent. ${why}`;

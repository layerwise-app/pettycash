import { createContext, use } from 'react';
import type { Command } from '~/core/commands';
import type { Book, Expense, Member } from '~/core/types';

export type ViewName =
  | 'sheet'
  | 'new'
  | 'claim'
  | 'pile'
  | 'lines'
  | 'books'
  | 'reports'
  | 'settings';

/** The address of a view: its name, an id, and its filters. */
export type Place = { view: ViewName; id?: string; search: Record<string, string> };

export type Outcome = { ok: boolean; said: string; code?: string };

/** A photo or PDF, ready to send, with everything about the place removed. */
export type Piece = { id: string; blob: Blob; name: string; hash: string };

/** A line that waits on this phone until there is a connection. */
export type Waiting = {
  id: string;
  companyId: string;
  /** Only this person's sign-in may send it, on a phone 2 people share. */
  email: string;
  piece: Piece | null;
  command: Extract<Command, { type: 'save line' }>;
  /** Set when the person also asked to send it right away. */
  claimId: string | null;
  at: number;
  problem: string | null;
};

export type DeskValue = {
  mode: 'sample' | 'live';
  book: Book;
  me: Member;
  /** The company's present moment. In the sample it is May 29, 2026. */
  now: () => number;
  place: Place;
  href: (view: ViewName, options?: { id?: string; search?: Record<string, string | undefined> }) => string;
  go: (view: ViewName, options?: { id?: string; search?: Record<string, string | undefined>; replace?: boolean }) => void;
  run: (command: Command) => Promise<Outcome>;
  /** Saves a new line with its photo, now or when there is a connection. */
  add: (item: Omit<Waiting, 'at' | 'problem' | 'companyId' | 'email'>) => Promise<Outcome>;
  /** Stores a photo for a line that already exists. */
  attach: (piece: Piece) => Promise<Outcome>;
  waiting: Waiting[];
  dropWaiting: (id: string) => Promise<void>;
  online: boolean;
  receiptUrl: (line: Pick<Expense, 'receiptId'>, small?: boolean) => Promise<string | null>;
  receiptBytes: (receiptId: string) => Promise<Uint8Array>;
  say: (text: string, bad?: boolean) => void;
  /** Older paid lines are out of view until asked for. */
  all: boolean;
  showAll: () => void;
  live?: {
    verified: boolean;
    companies: { id: string; name: string }[];
    switchTo: (id: string) => void;
    signOut: () => void;
    email: string;
    refresh: () => Promise<void>;
  };
};

export const DeskContext = createContext<DeskValue | null>(null);

export function useDesk(): DeskValue {
  const desk = use(DeskContext);
  if (!desk) throw new Error('This part needs a desk around it.');
  return desk;
}

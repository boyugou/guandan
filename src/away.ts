// Somebody looks away for a while: when they are called a second time, and what they have missed.

import type { Look, Seat } from './engine/engine';
import { Phase } from './engine/engine';
import type { Scene } from './table/protocol';
import { played, since } from './table/settings';

/** Seconds without a touch after which one is called once more, 0 for never: the last seconds of a short clock tick anyway. */
export const patience = (clock: number): number => (clock === 0 || clock >= 60 ? 20 : clock >= 30 ? 12 : 0);

/** What the table waits for from this seat, and other people with it. null: nothing. */
export function waitsFor({ look, seats, ready, me }: Scene): 'play' | 'ready' | null {
  // whoever only looks on is waited for by nobody
  if (!look || me === null) return null;
  const self = seats[look.me];
  if (self.kind === 'person' && self.auto) return null;
  if (look.phase <= Phase.Play) return look.current === look.me ? 'play' : null;
  return !ready.includes(look.me) && seats.some((s, i) => s.kind === 'person' && i !== look.me && ready.includes(i as Seat)) ? 'ready' : null;
}
export const hasPeople = ({ seats, me, look }: Scene): boolean => seats.some((s, i) => s.kind === 'person' && s.here && i !== (look?.me ?? me));

export interface Missed {
  /** Another round is being played by now. */
  round?: number;
  /** So many plays, and how many of them a robot made for this seat; null where the table does not tell. */
  plays: number;
  mine: number | null;
  /** The trick to begin with when looking back, null where there is none to look at. */
  trick: number | null;
}
/** What was played between two looks of the same seat. null: nothing to speak of. */
export function missed(before: Look, now: Look): Missed | null {
  if (before.round !== now.round || before.me !== now.me) return { round: now.round, plays: 0, mine: null, trick: null };
  const plays = played(now) - played(before);
  if (plays <= 0) return null;
  const told = since(before, now);
  const at = Math.max(0, played(before) - (now.gone ?? 0));
  const trick = now.leads.filter((i) => i <= at).length - 1;
  return { plays, mine: told.length === plays ? told.filter(({ p }) => p === now.me).length : null, trick: trick < 0 ? null : trick };
}

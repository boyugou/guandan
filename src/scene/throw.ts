// How a combination comes down on the table: when each of its cards lands. The picture, the word that is stamped over it
// and the sound all keep to these times.

import { Kind, type Move } from '../engine/engine';

export interface Throw {
  /** Seconds through the air, for each card. */
  seconds: number;
  /** The first part of it, in which the cards of one's own hand are drawn together before they go off. */
  gather: number;
  arc: number;
  /** When each card sets off. */
  waits: number[];
  /** When the first and the last one land. */
  first: number;
  last: number;
}

export const isStrong = (m: Move) => m.kind === Kind.Bomb || m.kind === Kind.StraightFlush || m.kind === Kind.JokerBomb;

/** `own`: from one's own hand, where each card has a place of its own; the others throw theirs as one. */
export function throwOf(m: Move, own = true): Throw {
  const n = m.cards.length;
  const how = (seconds: number, arc: number, wait: (i: number) => number): Throw => {
    const waits = Array.from({ length: n }, (_, i) => wait(i));
    return { seconds, gather: n > 1 ? seconds * 0.32 : 0, arc, waits, first: seconds, last: seconds + Math.max(0, ...waits) };
  };
  // the beats of the drum, and the last of them falls with the gong
  if (m.kind === Kind.JokerBomb) return how(0.5, 11, (i) => (i === n - 1 ? 0.62 : (i * 0.3) / (n - 2)));
  // one string after the other, and the last card with the bells
  if (m.kind === Kind.StraightFlush) return how(0.46, 9, (i) => (i === n - 1 ? 0.4 : i * 0.072));
  // all at once, from high up
  if (m.kind === Kind.Bomb) return how(0.5, 13, () => 0);
  return how(0.34, 4.5, (i) => (own ? i * 0.03 : 0));
}

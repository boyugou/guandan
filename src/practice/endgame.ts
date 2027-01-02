// What an endgame asks for, and how it is done.

import { Kind, Phase, type Engine, type Move, type Seat } from '../engine/engine';

/** What the team has to gain: both first places, or the first one, whatever the partner makes of it. */
export const needed = (goal: number) => (goal === 3 ? 3 : 1);
/** One's own plays to the end of the round, or until one is out, when everybody makes the best of it. */
export function wayFrom(engine: Engine, position: Uint8Array, seat: Seat): Move[] {
  const g = engine.load(position)!;
  const way: Move[] = [];
  while (g.look(0).phase === Phase.Play && g.look(seat).hand.length) {
    const { current } = g.look(0);
    const move = g.reply();
    if (current === seat) way.push(move);
    g.play(current, move);
  }
  g.close();
  // nothing depends on those any more
  while (way.length > 1 && way[way.length - 1].kind === Kind.Pass) way.pop();
  return way;
}

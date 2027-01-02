// What is told of a match: how each round went, and when it is over the biggest bomb. Only what everybody saw.

import { Kind, Phase, type Engine, type Look, type Move, type People, type Seat } from '../engine/engine';

/** Who went out in which order, and the levels when it was over. */
export interface Round {
  order: Seat[];
  levels: [number, number];
  /** The side that won it: people may have changed places since. Older matches do not tell. */
  team?: 0 | 1;
  /** The levels before it: only for the first round of a match that did not begin at the 2. */
  from?: [number, number];
}
export interface Story {
  rounds: Round[];
  /** `round` counts from 1, `level` was played in it. */
  bomb: { seat: Seat; move: Move; round: number; level: number } | null;
}
export const begun = (): Story => ({ rounds: [], bomb: null });

/** Who won how many matches of one evening. */
export interface Tally { matches: number; at: number; people: { key: string; name: string; won: number }[] }
/** ms without a match after which another evening has begun. */
const NIGHT = 6 * 3600e3;
export function count(tally: Tally | null, people: { key: string; name: string; won: boolean }[], now: number): Tally {
  const old = tally && now - tally.at < NIGHT ? tally : { matches: 0, people: [] };
  const all = new Map(old.people.map((p) => [p.key, p]));
  for (const { key, name, won } of people) all.set(key, { key, name, won: (all.get(key)?.won ?? 0) + +won });
  // a room with that many is a test, or somebody who plays tricks
  return { matches: old.matches + 1, at: now, people: [...all.values()].slice(-24) };
}
export const isTally = (x: unknown): x is Tally => {
  const t = x as Tally | null;
  return !!t && Number.isSafeInteger(t.matches) && typeof t.at === 'number' && Array.isArray(t.people) && t.people.every((p) => typeof p?.key === 'string' && typeof p.name === 'string' && Number.isSafeInteger(p.won));
};

const BOMBS = [Kind.Bomb, Kind.StraightFlush, Kind.JokerBomb];

/** After `move` of `seat` the game looks like this. The engine says which bomb is the bigger one. */
export function tell(story: Story, engine: Engine, look: Look, seat: Seat, move: Move): Story {
  let { rounds, bomb } = story;
  if (BOMBS.includes(move.kind) && (!bomb || engine.read(move.cards, look.level, bomb.move, look.left.length as People).some((m) => m.kind === move.kind && m.key === move.key))) bomb = { seat, move, round: look.round, level: look.level };
  if (look.phase >= Phase.RoundOver && look.result) rounds = [...rounds, { order: look.result.order, levels: look.result.after, team: look.result.team, ...(!rounds.length && look.result.before.some((l) => l > 0) && { from: look.result.before }) }];
  return { rounds, bomb };
}

/** Two people have changed places: what they did goes with them. */
export function moved(story: Story, a: Seat, b: Seat): Story {
  const to = (s: Seat) => (s === a ? b : s === b ? a : s);
  return { rounds: story.rounds.map((r) => ({ ...r, order: r.order.map(to) })), bomb: story.bomb && { ...story.bomb, seat: to(story.bomb.seat) } };
}

/** The moments worth telling. What did not happen, or was nothing special, is null. */
export function best(story: Story, winner: 0 | 1) {
  const lead = story.rounds.map((r) => r.levels[winner] - r.levels[1 - winner]);
  const last = lead.map((d) => d < 0).lastIndexOf(true);
  const over = lead.findIndex((d, i) => i > last && d > 0);
  const firsts = (story.rounds[0]?.order ?? []).map((_, s) => story.rounds.filter((r) => r.order[0] === s).length);
  const most = Math.max(...firsts);
  const who = firsts.flatMap((n, s) => (n === most ? [s as Seat] : []));
  return {
    bomb: story.bomb,
    /** From behind to the front for good: in which round, and how many levels they had been behind. */
    turn: last >= 0 && over > 0 ? { round: over + 1, behind: -Math.min(...lead) } : null,
    /** Never behind, in a match long enough for that to mean something. */
    ahead: last < 0 && lead.length > 2,
    firsts: most > 1 && who.length < 3 ? { who, times: most } : null,
  };
}

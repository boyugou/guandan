// One's own record: how the rounds went, and with whom. It is kept on this device and nowhere else, and written down from
// what this page was shown, so that it is the same at one's own table and in the room of a friend.

import { Phase, type Seat } from './engine/engine';
import type { Scene } from './table/protocol';

/** Played, and won. */
export type Tally = [played: number, won: number];
export interface Pair { name: string; with: Tally; against: Tally; at: number }
export interface Book {
  v: 1;
  /** When the first round was written down. */
  since: number;
  matches: Tally;
  rounds: Tally;
  /** So often in the first, second, third and last place. */
  places: [number, number, number, number];
  /** Both of one's own team were out first, and both of the other. */
  double: number;
  doubled: number;
  robots: Omit<Pair, 'name' | 'at'>;
  people: Pair[];
  /** The round that was written down last: a page that is loaded anew shows it again. */
  last: string;
}
const PEOPLE = 30;
export const blank = (last = ''): Book => ({ v: 1, since: 0, matches: [0, 0], rounds: [0, 0], places: [0, 0, 0, 0], double: 0, doubled: 0, robots: { with: [0, 0], against: [0, 0] }, people: [], last });
const isTally = (x: unknown): x is Tally => Array.isArray(x) && x.length === 2 && x.every((n) => Number.isSafeInteger(n) && n >= 0);
/** What was kept, unless something else has written there. */
export function reads(r: Book | null): Book {
  const good = r?.v === 1 && isTally(r.matches) && isTally(r.rounds) && Array.isArray(r.places) && r.places.length === 4 && isTally(r.robots?.with) && isTally(r.robots?.against)
    && Array.isArray(r.people) && r.people.every((p) => typeof p?.name === 'string' && isTally(p.with) && isTally(p.against));
  return good ? r : blank();
}

const team = (s: number) => s & 1;
const add = ([n, won]: Tally, win: boolean): Tally => [n + 1, won + +win];
/** The round of this scene, the same while it is played and when it is over, also after the page has been loaded anew. */
export const roundOf = ({ seats, look }: Scene): string =>
  look ? [seats.map((s) => (s.kind === 'person' && s.host ? s.id : '')).join(''), look.round, ...(look.result?.before ?? look.levels)].join(' ') : '';
/** The record with this scene in it. The same one if there is nothing new to write down. `played` is the round that this
 * device saw being played last: whoever gets a seat while a result is shown has no part in it. */
export function written(r: Book, scene: Scene, now: number, played: string): Book {
  const { look } = scene;
  const result = look?.result;
  if (!look || !result || look.phase < Phase.RoundOver || played !== roundOf(scene)) return r;
  const self = scene.seats[look.me];
  const last = [look.round, look.me, ...result.order, ...result.before, ...result.after, look.log.length, ...look.log.slice(-3).flatMap((x) => x.m.cards)].join();
  // whoever changes seats while the result is shown has played it where they sat then
  const but = (x: string) => x.split(',').filter((_, i) => i !== 1).join();
  if (but(last) === but(r.last)) return r;
  // a round that a robot brought to its end for somebody is not theirs
  if (self.kind === 'person' && self.auto) return { ...r, last };
  const us = team(look.me);
  const win = result.team === us;
  const double = team(result.order[0]) === team(result.order[1]);
  const places = [...r.places] as Book['places'];
  // among six, whoever is neither one of the first two nor the last counts as third
  const place = result.order.indexOf(look.me);
  places[place === result.order.length - 1 ? 3 : Math.min(2, place)]++;
  const robots = { ...r.robots };
  const people = [...r.people];
  // several robots on one side are one opponent
  const done = new Set<string>();
  for (const seat of scene.seats.map((_, i) => i as Seat)) {
    if (seat === look.me) continue;
    const who = scene.seats[seat];
    const side = team(seat) === us ? 'with' : 'against';
    if (who.kind === 'robot') {
      if (!done.has(side)) robots[side] = add(robots[side], win);
      done.add(side);
      continue;
    }
    // nobody knows who that was, and the next one without a name is somebody else
    if (who.kind !== 'person' || who.nameless) continue;
    // in another room the same friend has another key: it is the name by which one knows them
    const i = people.findIndex((p) => p.name === who.name);
    const old = i < 0 ? { name: who.name, with: [0, 0] as Tally, against: [0, 0] as Tally } : people.splice(i, 1)[0];
    people.unshift({ ...old, [side]: add(old[side], win), at: now });
  }
  return {
    v: 1, since: r.since || now, last, places, robots, people: people.slice(0, PEOPLE),
    matches: result.over ? add(r.matches, look.winner === us) : r.matches,
    rounds: add(r.rounds, win),
    double: r.double + +(double && win), doubled: r.doubled + +(double && !win),
  };
}

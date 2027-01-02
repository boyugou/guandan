// One's own record: how the rounds went, and with whom. It is kept on this device and nowhere else, and written down from
// what this page was shown, so that it is the same at one's own table and in the room of a friend.

import { Phase, type Seat } from './engine/engine';
import type { Scene } from './table/protocol';

/** Played, and won. */
export type Tally = [played: number, won: number];
export interface Pair { name: string; with: Tally; against: Tally; at: number }
export interface Book {
  v: 1;
  /** 2: the book knows participation seats and processed rounds. Older books have no such field. */
  recordRev?: 2;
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
  /** Rounds that were counted, or knowingly not counted (a robot finished them), bounded and oldest first. */
  done?: string[];
}
/** The credential saved while a round is being played: which round, and the seat that actually played it. */
export interface Playing {
  key: string;
  seat: Seat;
}
const PEOPLE = 30;
/** How many finished rounds are remembered. Older ones are not counted again without a fresh credential. */
export const KEEP = 160;
export const blank = (last = ''): Book => ({ v: 1, recordRev: 2, since: 0, matches: [0, 0], rounds: [0, 0], places: [0, 0, 0, 0], double: 0, doubled: 0, robots: { with: [0, 0], against: [0, 0] }, people: [], last, done: [] });
const isTally = (x: unknown): x is Tally => Array.isArray(x) && x.length === 2 && x.every((n) => Number.isSafeInteger(n) && n >= 0);
/** What was kept, unless something else has written there. Older books are read into the new shape, keeping every tally. */
export function reads(r: Book | null): Book {
  const good = r?.v === 1 && isTally(r.matches) && isTally(r.rounds) && Array.isArray(r.places) && r.places.length === 4 && r.places.every((n) => Number.isSafeInteger(n) && n >= 0)
    && isTally(r.robots?.with) && isTally(r.robots?.against)
    && Array.isArray(r.people) && r.people.every((p) => typeof p?.name === 'string' && isTally(p.with) && isTally(p.against));
  if (!good) return blank();
  // an older version could write down an empty chair as a friend
  const people = r.people.filter((p) => p.name);
  const rawDone = Array.isArray(r.done) ? r.done.filter((x): x is string => typeof x === 'string') : [];
  const done = rawDone.slice(-KEEP);
  const changed = people.length !== r.people.length || r.recordRev !== 2 || !Array.isArray(r.done) || rawDone.length !== r.done.length || done.length !== rawDone.length;
  if (!changed) return r;
  return { ...r, recordRev: 2, people, done };
}

const team = (s: number) => s & 1;
const add = ([n, won]: Tally, win: boolean): Tally => [n + 1, won + +win];
const hostId = (scene: Scene) => scene.seats.map((s) => (s.kind === 'person' && s.host ? s.id : '')).join('');
const fallbackRound = (scene: Scene): string => {
  const { look } = scene;
  return look ? [hostId(scene), look.round, ...(look.result?.before ?? look.levels)].join(' ') : '';
};
/** The round of this scene, the same while it is played and when it is over, also after the page has been loaded anew. */
export const roundOf = (scene: Scene): string => {
  const { look, match } = scene;
  if (!look) return '';
  // a match of its own, so that another one with the same host and the same levels is not mistaken for it
  if (match) return `${match} ${look.round}`;
  return fallbackRound(scene);
};
/** What an older table wrote: no match mark, just who dealt, which round and the levels. */
export const oldRoundOf = (scene: Scene): string => fallbackRound(scene);

/** The seat that actually played this round, from the saved credential. Never the seat somebody took afterwards. */
export function seatOf(scene: Scene, played: Playing | string | null | undefined): Seat | null {
  const look = scene.look;
  if (!look) return null;
  const key = roundOf(scene);
  if (played && typeof played === 'object') {
    if (played.key !== key || !Number.isInteger(played.seat) || played.seat < 0 || played.seat >= scene.seats.length) return null;
    return played.seat as Seat;
  }
  if (typeof played !== 'string' || !played) return null;
  // V1 kept `${match} ${round}` or the fallback; V0 and old saves without a match kept the fallback only.
  if (played !== key && played !== oldRoundOf(scene)) return null;
  return look.me;
}

/** Whether this device played in the round that this scene shows (also when the result is already up). */
export const tookPart = (scene: Scene, played: Playing | string | null | undefined): boolean => seatOf(scene, played) !== null;

const legacyLast = (scene: Scene, seat: Seat, first: string | number): string => {
  const { look } = scene;
  const result = look!.result!;
  return [first, seat, ...result.order, ...result.before, ...result.after, look!.log.length, ...look!.log.slice(-3).flatMap((x) => x.m.cards)].join();
};
/** Whether an older version already wrote this very settlement into `last`, in any of the two old formats. */
function oldRecorded(scene: Scene, seat: Seat, last: string): boolean {
  if (!last) return false;
  const { look } = scene;
  return last === legacyLast(scene, seat, look!.round) // 1.1.0
    || last === legacyLast(scene, seat, roundOf(scene)) // first fix, with a match mark
    || last === legacyLast(scene, seat, oldRoundOf(scene)); // first fix, from an older save without one
}
/** The record with this scene in it. The same one if there is nothing new to write down. `played` is the round that this
 * device saw being played last: whoever gets a seat while a result is shown has no part in it. */
export function written(r: Book, scene: Scene, now: number, played: Playing | string | null): Book {
  const { look } = scene;
  const result = look?.result;
  if (!look || !result || look.phase < Phase.RoundOver) return r;
  const book = r.recordRev === 2 && Array.isArray(r.done) ? r : reads(r);
  const seat = seatOf(scene, played);
  // no participation evidence: a newcomer looking at a finished round gets nothing, and does not block another device
  if (seat === null) return r;
  const key = roundOf(scene);
  const done = book.done!;
  if (done.includes(key)) return r;
  // An older version wrote the same settlement already. Keep every tally, only remember the processed round.
  if (oldRecorded(scene, seat, book.last)) return { ...book, recordRev: 2, done: [...done, key].slice(-KEEP) };
  const self = scene.seats[seat];
  const last = legacyLast(scene, seat, key);
  const mark = (extra: Partial<Book> = {}): Book => ({ ...book, ...extra, recordRev: 2, done: [...done, key].slice(-KEEP), last });
  // a round that a robot brought to its end for somebody is not theirs
  if (self.kind === 'person' && self.auto) return mark();
  const us = team(seat);
  const win = result.team === us;
  // only with four can both partners be out first; among six it says nothing of the kind
  const double = result.order.length < 5 && team(result.order[0]) === team(result.order[1]);
  const places = [...book.places] as Book['places'];
  // among six, whoever is neither one of the first two nor the last counts as third
  const place = result.order.indexOf(seat);
  places[place < 0 ? 3 : place === result.order.length - 1 ? 3 : Math.min(2, place)]++;
  const robots = { ...book.robots };
  const people = [...book.people];
  // several robots on one side are one opponent; empty chairs and empty names are nobody
  const doneSide = new Set<string>();
  for (const other of scene.seats.map((_, i) => i as Seat)) {
    if (other === seat) continue;
    const who = scene.seats[other];
    if (who.kind === 'empty' || (who.kind === 'person' && !who.name)) continue;
    const side = team(other) === us ? 'with' : 'against';
    if (who.kind === 'robot') {
      if (!doneSide.has(side)) robots[side] = add(robots[side], win);
      doneSide.add(side);
      continue;
    }
    // in another room the same friend has another key: it is the name by which one knows them
    const i = people.findIndex((p) => p.name === who.name);
    const old = i < 0 ? { name: who.name, with: [0, 0] as Tally, against: [0, 0] as Tally } : people.splice(i, 1)[0];
    people.unshift({ ...old, [side]: add(old[side], win), at: now });
  }
  return mark({
    since: book.since || now,
    places, robots, people: people.slice(0, PEOPLE),
    matches: result.over ? add(book.matches, look.winner === us) : book.matches,
    rounds: add(book.rounds, win),
    double: book.double + +(double && win), doubled: book.doubled + +(double && !win),
  });
}
/** Everything visible is wiped, while processed rounds and the old reader's marker stay, so old results do not refill it. */
export const cleared = (r: Book): Book => ({ ...blank(r.last), done: [...(r.done ?? [])] });

import { afterEach, expect, test } from 'vitest';
import { Phase } from '../src/engine/engine';
import { blank, cleared, oldRoundOf, reads, roundOf, seatOf, tookPart, written, type Book, type Playing } from '../src/record';
import type { Scene } from '../src/table/protocol';
import { SETTINGS } from '../src/table/settings';
import { Table } from '../src/table/table';
import { engine, FAST, Guest, quick, until } from './kit';

let table: Table;
afterEach(() => table?.close());

test('the record of a whole match, as each of two people and two robots sees it', async () => {
  table = new Table(engine, quick, { ...SETTINGS, rules: { ...SETTINGS.rules, rounds: 4 } }, [1, 1, 1, 1], FAST);
  const guests = [new Guest(table, '甲', true), new Guest(table, '乙', false)];
  const books: Book[] = [blank(), blank()];
  const seen: Scene[] = [];
  const playing = ['', ''];
  guests.forEach((g, i) => {
    let done = -1;
    g.on = () => {
      const { look, me, turn, ready } = g.scene;
      // every scene comes, also those after the end of a round
      if (look && !look.result) playing[i] = roundOf(g.scene);
      books[i] = written(books[i], g.scene, 1000, playing[i]);
      if (!look || me === null) return;
      if (look.result && !i) seen.push(g.scene);
      if (look.phase === Phase.RoundOver && !ready.includes(me)) return g.say({ do: 'ready' });
      if (look.phase > Phase.Play || look.current !== me || done === turn) return;
      done = turn;
      g.say({ do: 'play', turn, move: table.game!.legal().at(1) ?? table.game!.legal()[0] });
    };
  });
  table.begin();
  await until(() => guests.every((g) => g.scene.look?.phase === Phase.MatchOver), 60_000);
  const n = guests[0].scene.look!.round;
  const [a, b] = books;
  for (const r of books) {
    expect(r.rounds[0]).toBe(n);
    expect(r.places.reduce((x, y) => x + y)).toBe(n);
    expect(r.matches[0]).toBe(1);
    expect(r.since).toBe(1000);
    // robots sit on the other side, both of them, and count once
    expect(r.robots).toEqual({ with: [0, 0], against: r.rounds });
  }
  // the two are partners, so they win the same
  expect(a.people).toEqual([{ name: '乙', with: a.rounds, against: [0, 0], at: 1000 }]);
  expect(b.people[0].name).toBe('甲');
  expect([b.rounds, b.double, b.doubled, b.matches]).toEqual([a.rounds, a.double, a.doubled, a.matches]);
  // the page is loaded anew while the result is shown
  expect(written(a, JSON.parse(JSON.stringify(seen.at(-1))), 2000, playing[0])).toBe(a);
  // a robot has played it to its end
  const auto = structuredClone(JSON.parse(JSON.stringify(seen[0]))) as Scene;
  (auto.seats[0] as { auto: boolean }).auto = true;
  expect(written(blank(), auto, 1, roundOf(auto)).rounds).toEqual([0, 0]);
  expect(reads(JSON.parse(JSON.stringify(a)))).toEqual(a);
  for (const bad of [null, {}, { ...a, rounds: 'x' }, { ...a, people: [{}] }]) expect(reads(bad as Book)).toEqual(blank());
}, 90_000);

test('a round counts once for who has played in it, also after a lost line or a new page, and not for who gets a seat at its end', async () => {
  table = new Table(engine, quick, SETTINGS, [1, 1, 1, 1], FAST);
  /** What a device keeps, also when its page is loaded anew: the record, and the round it saw being played. */
  interface Device { book: Book; playing: string }
  const device = (): Device => ({ book: blank(), playing: '' });
  const sees = (d: Device, s: Scene) => {
    if (s.look && !s.look.result) d.playing = roundOf(s);
    d.book = written(d.book, s, 1, d.playing);
  };
  let at8 = () => {};
  const sits = (name: string, d: Device, host = false) => {
    const g = new Guest(table, name, host);
    let done = -1;
    g.on = () => {
      const { look, me, turn } = g.scene;
      sees(d, g.scene);
      if (!look || look.phase > Phase.Play) return;
      if (look.log.length >= 8) at8();
      if (look.current !== me || done === turn) return;
      done = turn;
      g.say({ do: 'play', turn, move: table.game!.legal()[0] });
    };
    return g;
  };
  const [a, b, c, e] = [device(), device(), device(), device()];
  const host = sits('甲', a, true);
  let [second, third] = [sits('乙', b), sits('丙', c)];
  // the page of 乙 is loaded anew in the middle of the round, the line of 丙 breaks there
  let anew = b;
  let cut = 0;
  at8 = () => {
    at8 = () => {};
    cut = table.game!.look(0).phase;
    second.say(null);
    third.say(null);
    anew = JSON.parse(JSON.stringify(b));
    second = sits('乙', anew);
  };
  table.begin();
  await until(() => !!host.scene.look!.result && !!second.scene.look?.result);
  expect(cut).toBe(Phase.Play);
  expect(c.book).toEqual(blank());
  // 丙 is back only now, and 戊 gets a seat
  third = sits('丙', c);
  const fifth = sits('戊', e);
  await until(() => !!third.scene?.look?.result && !!fifth.scene?.look?.result);
  // the result is sent again and again
  for (const g of [host, second, third, fifth]) g.on(g);
  const rounds = () => [a, anew, c, e].map((d) => d.book.rounds[0]);
  expect(rounds()).toEqual([1, 1, 1, 0]);
  expect(e.book).toEqual(blank());
  // the next one is played by all four
  table.goOn();
  await until(() => [host, second, third, fifth].every((g) => g.scene.look!.round === 2 && g.scene.look!.result));
  expect(rounds()).toEqual([2, 2, 2, 1]);
}, 60_000);

const person = (name: string, host = false): Scene['seats'][number] => ({ kind: 'person', id: `id-${name}`, name, face: 0, here: true, host, auto: false, place: 0, loud: false });
const empty = (): Scene['seats'][number] => ({ kind: 'empty', name: '', face: 0 });
function sceneOf({ match, seats, order, me = 0, team = 0, before = [0, 0] as [number, number], after = before, result = true, round = 1, over = false, winner, phase }: {
  match?: string;
  seats: Scene['seats'];
  order: number[];
  me?: number;
  team?: 0 | 1;
  before?: [number, number];
  after?: [number, number];
  result?: boolean;
  round?: number;
  over?: boolean;
  winner?: 0 | 1;
  phase?: Phase;
}): Scene {
  const look = {
    me, round, phase: phase ?? (result ? (over ? Phase.MatchOver : Phase.RoundOver) : Phase.Play), levels: before, level: before[team], current: me, hand: [], left: seats.map(() => null),
    log: [], leads: [], tribute: [], finished: [], fails: [0, 0], winner: result ? (winner ?? team) : null,
    ...(result && { result: { order: order as Scene['seats'][number]['face'][], before, after, team, over, passed: false, reset: false, gain: after[team] - before[team] } }),
  };
  return { ...(match && { match }), seats, settings: SETTINGS, me, host: me === 0, look, left: null, turn: 1, ready: [] } as unknown as Scene;
}

test('with six there is no double-down, and an empty chair is nobody in the book', () => {
  const seats = [person('甲', true), person('乙'), person('丙'), person('丁'), empty(), person('戊')];
  // first two of one side, and all first three of one side
  for (const order of [[4, 2, 5, 0, 1, 3], [0, 2, 4, 1, 3, 5]]) {
    const scene = sceneOf({ match: 'six-match', seats, order, me: 0, team: 0, before: [0, 0], after: [3, 0] });
    const book = written(blank(), scene, 1000, roundOf(scene));
    expect([book.double, book.doubled]).toEqual([0, 0]);
    expect(book.rounds).toEqual([1, 1]);
    expect(book.people.map((p) => p.name).sort()).toEqual(['丁', '丙', '乙', '戊'].sort());
  }
  const lost = sceneOf({ match: 'six-lost', seats, order: [4, 2, 5, 0, 1, 3], me: 1, team: 0 });
  expect(written(blank(), lost, 1000, roundOf(lost)).doubled).toBe(0);
});

test('with four partners out first is still double-down', () => {
  const seats = [person('甲', true), person('乙'), person('丙'), person('丁')];
  const won = sceneOf({ match: 'four-won', seats, order: [0, 2, 1, 3], me: 0, team: 0 });
  const lose = sceneOf({ match: 'four-lost', seats, order: [0, 2, 1, 3], me: 1, team: 0 });
  expect([written(blank(), won, 1, roundOf(won)).double, written(blank(), lose, 1, roundOf(lose)).doubled]).toEqual([1, 1]);
});

test('another match of the same host is not a round one has played in', () => {
  const seats = [person('甲', true), person('乙'), person('丙'), person('丁')];
  const make = (match: string, result: boolean) => sceneOf({ match, seats, order: [0, 2, 1, 3], me: 1, team: 0, before: [0, 0], after: [1, 0], result });
  const device = { book: blank(), playing: '' };
  const sees = (scene: Scene) => {
    if (scene.look && !scene.look.result) device.playing = roundOf(scene);
    device.book = written(device.book, scene, 1, device.playing);
  };
  sees(make('match-a', false));
  sees(make('match-a', true));
  expect(device.book.rounds[0]).toBe(1);
  // the next match starts at the same round and levels, and this player only gets a seat at its result
  sees(make('match-b', true));
  expect(device.book.rounds[0]).toBe(1);
  // the same result again after a page was loaded anew changes nothing
  sees(make('match-a', true));
  expect(device.book.rounds[0]).toBe(1);
  // once they have played in it, it counts once
  sees(make('match-b', false));
  sees(make('match-b', true));
  expect(device.book.rounds[0]).toBe(2);
  // an old book that was written with an empty chair as a friend
  const old = { ...device.book, people: [{ name: '', with: [1, 0] as [number, number], against: [0, 0] as [number, number], at: 1 }, { name: '丙', with: [1, 0] as [number, number], against: [0, 0] as [number, number], at: 1 }] };
  expect(reads(old).people.map((p) => p.name)).toEqual(['丙']);
});

const four = () => [person('甲', true), person('乙'), person('丙'), person('丁')];
const cred = (scene: Scene, seat: number): Playing => ({ key: roundOf(scene), seat: seat as Scene['me'] & number });
const resultOfRound = (match: string, round: number, me: number, team: 0 | 1, order: number[], seats = four(), more: { over?: boolean; winner?: 0 | 1; before?: [number, number]; after?: [number, number]; phase?: Phase } = {}) =>
  sceneOf({ match, round, seats, me, team, order, ...more });

test('D01: a settlement stays with the seat that played it after moving to another seat', () => {
  const seats = four();
  // seat 2 (team 0) loses; the result is shown, then the player moves to seat 3
  const shown = resultOfRound('m-d01', 1, 2, 1, [1, 3, 0, 2], seats);
  const played = cred(shown, 2);
  const before = written(blank(), shown, 1000, played);
  expect([before.rounds, before.places]).toEqual([[1, 0], [0, 0, 0, 1]]);
  expect(seatOf(shown, played)).toBe(2);
  expect(tookPart(shown, played)).toBe(true);
  // after a swap the scene says me = 3 and team 1; the old credential still points at seat 2 and must not win
  const movedSeats = [person('甲', true), person('乙'), person('替补'), person('丙')];
  const after = resultOfRound('m-d01', 1, 3, 1, [1, 3, 0, 2], movedSeats);
  expect(seatOf(after, played)).toBe(2);
  expect(written(before, after, 2000, played)).toBe(before);
  // the next round uses the new seat
  const nextPlay = resultOfRound('m-d01', 2, 3, 1, [1, 3, 0, 2], movedSeats, { phase: Phase.Play });
  const nextCred = cred(nextPlay, 3);
  const nextDone = resultOfRound('m-d01', 2, 3, 1, [1, 3, 0, 2], movedSeats);
  const booked = written(before, nextDone, 3000, nextCred);
  expect([booked.rounds, booked.places]).toEqual([[2, 1], [0, 1, 0, 1]]);
});

test('D02: looking at a finished round without having played it records nothing, and the next round counts once', () => {
  const seats = four();
  const seen = resultOfRound('m-d02', 1, 1, 0, [0, 2, 1, 3], seats);
  const book = blank();
  expect(written(book, seen, 1000, null)).toBe(book);
  const nextPlay = resultOfRound('m-d02', 2, 1, 0, [0, 2, 1, 3], seats, { phase: Phase.Play });
  const nextCred = cred(nextPlay, 1);
  const done = resultOfRound('m-d02', 2, 1, 0, [0, 2, 1, 3], seats);
  const once = written(book, done, 2000, nextCred);
  expect(once.rounds).toEqual([1, 0]);
  expect(written(once, done, 3000, nextCred)).toBe(once);
});

test('D03: the same result arriving again, in any order and after another room, is counted once', () => {
  const seats = four();
  const aPlay = resultOfRound('m-a', 1, 1, 0, [0, 2, 1, 3], seats, { phase: Phase.Play });
  const aDone = resultOfRound('m-a', 1, 1, 0, [0, 2, 1, 3], seats);
  const credA = cred(aPlay, 1);
  let book = blank();
  book = written(book, aDone, 1, credA);
  const once = book;
  expect(written(once, aDone, 2, credA)).toBe(once);
  expect(written(once, structuredClone(aDone), 3, credA)).toBe(once);
  const bPlay = resultOfRound('m-b', 1, 1, 1, [1, 3, 0, 2], seats, { phase: Phase.Play });
  const bDone = resultOfRound('m-b', 1, 1, 1, [1, 3, 0, 2], seats);
  const credB = cred(bPlay, 1);
  const both = written(once, bDone, 4, credB);
  expect(both.rounds).toEqual([2, 1]);
  // coming back to A after B does not write A again, and B stays
  expect(written(both, aDone, 5, credA)).toBe(both);
  expect(both.rounds).toEqual([2, 1]);
});

test('D04: autoplay keeps a processed mark, erasing keeps the boundary, and the next round counts', () => {
  const seats = four();
  const autoSeats = four();
  (autoSeats[2] as { auto: boolean }).auto = true;
  const autoDone = resultOfRound('m-d04', 1, 2, 1, [1, 3, 0, 2], autoSeats);
  const c1 = cred(autoDone, 2);
  let book = blank();
  const marked = written(book, autoDone, 1, c1);
  expect(marked.rounds).toEqual([0, 0]);
  expect(marked.done).toEqual([roundOf(autoDone)]);
  // turning autoplay off does not count the round afterwards
  expect(written(marked, resultOfRound('m-d04', 1, 2, 1, [1, 3, 0, 2], seats), 2, c1)).toBe(marked);
  // a normal round, then erase: all visible numbers are zero and the old result cannot refill it
  const normal = written(marked, resultOfRound('m-d04', 2, 2, 1, [1, 3, 0, 2], seats), 3, cred(resultOfRound('m-d04', 2, 2, 1, [1, 3, 0, 2], seats, { phase: Phase.Play }), 2));
  expect(normal.rounds).toEqual([1, 0]);
  const erased = cleared(normal);
  expect([erased.rounds, erased.matches, erased.places, erased.people, erased.since]).toEqual([[0, 0], [0, 0], [0, 0, 0, 0], [], 0]);
  expect(written(erased, resultOfRound('m-d04', 2, 2, 1, [1, 3, 0, 2], seats), 4, cred(resultOfRound('m-d04', 2, 2, 1, [1, 3, 0, 2], seats, { phase: Phase.Play }), 2))).toBe(erased);
  const nextPlay = resultOfRound('m-d04', 3, 2, 0, [2, 0, 1, 3], seats, { phase: Phase.Play });
  const next = written(erased, resultOfRound('m-d04', 3, 2, 0, [2, 0, 1, 3], seats), 5, cred(nextPlay, 2));
  expect(next.rounds).toEqual([1, 1]);
  expect(next.since).toBe(5);
});

test('D06: a match won or lost is counted by the final winner, the last round by its own winner', () => {
  const seats = four();
  // seat 0 wins the last round, but the match was lost
  const play = resultOfRound('m-d06', 1, 0, 0, [0, 2, 1, 3], seats, { phase: Phase.Play });
  const final = resultOfRound('m-d06', 1, 0, 0, [0, 2, 1, 3], seats, { over: true, winner: 1 });
  const book = written(blank(), final, 1, cred(play, 0));
  expect([book.rounds, book.matches]).toEqual([[1, 1], [1, 0]]);
  // repeat with the same result and with the player moved to the other team: unchanged
  expect(written(book, final, 2, cred(play, 0))).toBe(book);
  const moved = resultOfRound('m-d06', 1, 1, 1, [0, 2, 1, 3], seats, { over: true, winner: 1 });
  expect(written(book, moved, 3, cred(play, 0))).toBe(book);
  // another match where the last round is lost but the match won
  const play2 = resultOfRound('m-d06b', 1, 0, 1, [1, 3, 0, 2], seats, { phase: Phase.Play });
  const final2 = resultOfRound('m-d06b', 1, 0, 1, [1, 3, 0, 2], seats, { over: true, winner: 0 });
  const two = written(book, final2, 4, cred(play2, 0));
  expect([two.rounds, two.matches]).toEqual([[2, 1], [2, 1]]);
});

const oldMarker = (scene: Scene, seat: number, first: string | number): string => {
  const look = scene.look!, result = look.result!;
  return [first, seat, ...result.order, ...result.before, ...result.after, look.log.length, ...look.log.slice(-3).flatMap((x) => x.m.cards)].join();
};

test('E01: an old 1.1.0 book records the same settlement once, keeping all counts and fields', () => {
  const seats = four();
  const scene = resultOfRound('m-e01', 1, 0, 0, [0, 2, 1, 3], seats);
  // the exact V0 string is built from the same values as the old writer
  const v0 = oldMarker(scene, 0, scene.look!.round);
  const counts = { v: 1 as const, since: 123, matches: [1, 1] as [number, number], rounds: [3, 2] as [number, number], places: [2, 1, 0, 0] as [number, number, number, number], double: 1, doubled: 1, robots: { with: [1, 1] as [number, number], against: [1, 1] as [number, number] }, people: [{ name: '乙', with: [1, 1] as [number, number], against: [0, 1] as [number, number], at: 50 }], last: v0 };
  const book = reads({ ...counts } as Book);
  expect(book.recordRev).toBe(2);
  expect(book.done).toEqual([]);
  const oldPlaying = oldRoundOf(scene);
  const migrated = written(book, scene, 999, oldPlaying);
  expect(migrated.rounds).toEqual(counts.rounds);
  expect(migrated.matches).toEqual(counts.matches);
  expect(migrated.places).toEqual(counts.places);
  expect(migrated.double).toBe(1);
  expect(migrated.doubled).toBe(1);
  expect(migrated.people).toEqual(counts.people);
  expect(migrated.since).toBe(123);
  expect(migrated.done).toContain(roundOf(scene));
  // the second restore sees the processed mark, the old `last` still belongs to an old reader
  expect(written(migrated, scene, 1000, oldPlaying)).toBe(migrated);
  expect(migrated.last).toBe(v0);
});

test('E02: the first fix format, with and without a match mark, is recognised without recounting', () => {
  const seats = four();
  for (const match of ['m-e02', undefined] as const) {
    const scene = resultOfRound(match as string, 1, 0, 0, [0, 2, 1, 3], seats);
    const key = roundOf(scene);
    const oldLast = oldMarker(scene, 0, key);
    const old = { ...blank(), recordRev: undefined, rounds: [1, 1] as [number, number], last: oldLast, done: undefined };
    const book = reads(old as unknown as Book);
    expect(book.rounds).toEqual([1, 1]);
    const next = written(book, scene, 1, key);
    expect(next.rounds).toEqual([1, 1]);
    expect(next.done).toContain(key);
    const nextScene = resultOfRound(match as string, 2, 0, 0, [0, 2, 1, 3], seats);
    const after = written(next, nextScene, 2, { key: roundOf(nextScene), seat: 0 });
    expect(after.rounds).toEqual([2, 2]);
  }
  // an old save without a match, now sent with a deterministic match mark: the old V1 string still matches
  const newScene = resultOfRound('old-1234abcd', 1, 0, 0, [0, 2, 1, 3], seats);
  const oldKey = oldRoundOf(newScene);
  const oldLast = oldMarker(newScene, 0, oldKey);
  const old = { ...blank(), recordRev: undefined, rounds: [1, 1] as [number, number], last: oldLast, done: undefined } as unknown as Book;
  const book = written(reads(old), newScene, 1, oldKey);
  expect(book.rounds).toEqual([1, 1]);
  expect(book.done).toContain(roundOf(newScene));
});

test('E03: an old erased book stays empty and an old round in progress counts only when it finishes', () => {
  const seats = four();
  const done = resultOfRound('m-e03', 1, 0, 0, [0, 2, 1, 3], seats);
  const v0 = oldMarker(done, 0, done.look!.round);
  const old = { ...blank(), recordRev: undefined, rounds: [0, 0] as [number, number], matches: [0, 0] as [number, number], last: v0, done: undefined } as unknown as Book;
  const erased = written(reads(old), done, 1, oldRoundOf(done));
  expect(erased.rounds).toEqual([0, 0]);
  expect(erased.done).toContain(roundOf(done));
  // a round that was in progress when the old page was put away: no match mark yet, then the new host sends one
  const progressOld = sceneOf({ seats, order: [0, 2, 1, 3], me: 0, team: 0, result: false, round: 1 });
  const oldPlaying = oldRoundOf(progressOld);
  const finishedNew = resultOfRound('old-abcdef01', 1, 0, 0, [0, 2, 1, 3], seats);
  const once = written(blank(), finishedNew, 1, oldPlaying);
  expect(once.rounds).toEqual([1, 1]);
  expect(written(once, finishedNew, 2, oldPlaying)).toBe(once);
});

test('E04: damaged new fields are rebuilt without losing valid old numbers, and a cleared old reader does not replay', () => {
  const seats = four();
  const scene = resultOfRound('m-e04', 1, 0, 0, [0, 2, 1, 3], seats);
  const good = written(blank(), scene, 1, cred(scene, 0));
  const damaged = reads({ ...good, recordRev: 2, done: 'not an array' as unknown as string[] });
  expect(damaged.rounds).toEqual(good.rounds);
  expect(damaged.done).toEqual([]);
  expect(damaged.v).toBe(1);
  const weird = reads({ ...good, recordRev: 99 as unknown as 2 });
  expect(weird.rounds).toEqual(good.rounds);
  expect(weird.recordRev).toBe(2);
  // the old marker survives an old-style migration, so a reader of the old shape still finds its field
  const oldLast = oldMarker(scene, 0, scene.look!.round);
  const old = reads({ ...blank(), recordRev: undefined, last: oldLast, done: undefined } as unknown as Book);
  expect(old.last).toBe(oldLast);
  expect(old.v).toBe(1);
  const after = written(old, scene, 1, oldRoundOf(scene));
  expect(after.v).toBe(1);
  expect(after.rounds).toEqual([0, 0]);
  expect(written(after, scene, 2, oldRoundOf(scene))).toBe(after);
});

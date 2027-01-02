// Six people at one table: three decks, no robots, and nobody is left behind.
import { expect, test } from 'vitest';
import { Kind, Phase, RULES, type Seat } from '../src/engine/engine';
import { parseAsk, parseTell } from '../src/table/parse';
import { SETTINGS } from '../src/table/settings';
import { Table, type Thinker } from '../src/table/table';
import { engine, FAST, Guest, quick, until } from './kit';

const SIX = { ...SETTINGS, rules: { ...RULES, people: 6 as const } };
const NAMES = ['host', 'anna', 'bert', 'cleo', 'dora', 'emil'];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** No robot may ever be asked about a game of six. */
const nobody: Thinker = { move: () => { throw new Error('a robot was asked'); }, hint: () => { throw new Error('a robot was asked'); } };
function full(settings = SIX, pace = FAST) {
  const table = new Table(engine, nobody, settings, undefined, pace);
  const all = NAMES.map((n, i) => new Guest(table, n, !i));
  return { table, all };
}
const at = (all: Guest[], seat: number) => all.find((g) => g.scene.me === seat)!;
const turn = (all: Guest[]) => at(all, all[0].scene.look!.current);
/** The one to move passes, or plays the lowest card. */
const simple = (table: Table, all: Guest[]) => {
  const g = turn(all);
  g.say({ do: 'play', turn: g.scene.turn, move: table.game!.legal()[0] });
};
const leaves = (g: Guest) => g.say(null);

test('four chairs become six and six become four, and who is seated stays as long as there is a chair', () => {
  const table = new Table(engine, quick, SETTINGS, undefined, FAST);
  const host = new Guest(table, 'host', true), anna = new Guest(table, 'anna');
  expect(table.sitters().map((s) => s.kind)).toEqual(['person', 'robot', 'person', 'robot']);
  table.size(6);
  expect(host.scene.seats.map((s) => s.kind)).toEqual(['person', 'empty', 'person', 'empty', 'empty', 'empty']);
  expect(host.scene.settings.rules.people).toBe(6);
  expect(anna.scene.me).toBe(2);
  // nobody begins before all are here
  expect(table.begin()).toBe(false);
  expect(table.game).toBeNull();
  anna.say({ do: 'sit', seat: 5 });
  expect(anna.scene.me).toBe(5);
  table.swap(0, 4);
  expect(host.scene.me).toBe(4);
  const rest = ['bert', 'cleo', 'dora', 'emil'].map((n) => new Guest(table, n));
  expect(rest.every((g) => g.scene)).toBe(true);
  let queue: string[] = [];
  table.onqueue = (q) => (queue = q);
  const late = new Guest(table, 'late');
  expect(late.no).toEqual(['full']);
  expect(queue).toEqual(['late']);
  // the host keeps a seat, and the two for whom there is no chair wait at the door with the one who waits already
  table.size(4);
  expect(host.scene.me).toBeLessThan(4);
  expect(host.scene.seats.length).toBe(4);
  expect(queue.length).toBe(3);
  expect([anna, ...rest].filter((g) => g.no.includes('full')).length).toBe(2);
  expect(new Set(table.sitters().map((s) => s.name)).size).toBe(4);
  // who is sent to the door gets in again when there is room
  table.size(6);
  const out = [anna, ...rest].find((g) => g.no.includes('full'))!;
  const said = out.heard.length;
  out.say({ do: 'hello', v: 1, key: out.key, name: out.name, face: 1, seats: 6 });
  expect(out.heard[said].at).toBe('scene');
  table.close();
});

test('a chair that is not at this table cannot be taken', () => {
  const table = new Table(engine, quick, SETTINGS, undefined, FAST);
  const host = new Guest(table, 'host', true);
  const before = JSON.stringify(table.saved());
  host.say({ do: 'sit', seat: 5 });
  host.say({ do: 'place', with: 5 });
  table.swap(0, 4);
  table.dismiss(5);
  expect(JSON.stringify(table.saved())).toBe(before);
  expect(parseAsk('{"do":"sit","seat":5}')).toEqual({ do: 'sit', seat: 5 });
  table.close();
});

test('six play whole rounds, with tribute, and nobody is told the hand of another', async () => {
  const { table, all } = full();
  expect(table.begin()).toBe(true);
  // what goes over the line is what is checked, as another page would read it
  const told = (g: Guest) => {
    const t = parseTell(JSON.stringify({ at: 'scene', scene: g.scene }));
    expect(t, g.name).not.toBeNull();
    return g.scene.look!;
  };
  const hands = all.map((g) => told(g).hand);
  expect(hands.map((h) => h.length)).toEqual(Array(6).fill(27));
  const count = new Map<number, number>();
  for (const c of hands.flat()) count.set(c, (count.get(c) ?? 0) + 1);
  expect([...count.values()].every((n) => n === 3)).toBe(true);
  let tributes = 0;
  for (let round = 1; round <= 3; round++) {
    for (let n = 0; table.game!.look(0).phase < Phase.RoundOver; n++) {
      expect(n).toBeLessThan(3000);
      for (const g of all) {
        const look = told(g);
        expect(look.me).toBe(g.scene.me);
        expect(look.rest).toBeUndefined();
      }
      simple(table, all);
    }
    const { result, tribute } = told(all[0]);
    tributes += tribute.length;
    expect([...result!.order].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    if (table.game!.look(0).phase === Phase.MatchOver) break;
    // five are ready, and the sixth is waited for
    all.slice(1).forEach((g) => g.say({ do: 'ready' }));
    await wait(10);
    expect(table.game!.look(0).round).toBe(round);
    all[0].say({ do: 'ready' });
    await until(() => table.game!.look(0).phase < Phase.RoundOver);
    tributes += table.game!.look(0).tribute.length;
  }
  expect(tributes).toBeGreaterThan(0);
  table.close();
});

test('whoever loses the line is waited for, until the host lets the match go on without them', async () => {
  const { table, all } = full();
  table.begin();
  if (turn(all) === all[0]) simple(table, all);
  const gone = turn(all), seat = gone.scene.me as Seat, { turn: then } = gone.scene;
  const { hand, last } = gone.scene.look!, led = !last;
  leaves(gone);
  await wait(60);
  const host = all[0];
  expect(host.scene.turn).toBe(then);
  expect(host.scene.seats[seat]).toMatchObject({ kind: 'person', here: false, auto: false });
  // somebody else does not get the seat
  expect(new Guest(table, 'late').no).toEqual(['full']);
  table.stand(seat, true);
  expect(host.scene.seats[seat]).toMatchObject({ here: false, auto: true });
  await until(() => host.scene.turn > then);
  // the lowest single by whoever leads, and a pass by anybody else
  expect(host.scene.look!.log.at(-1)).toMatchObject({ p: seat, m: { kind: led ? Kind.Single : Kind.Pass } });
  // back again: the seat, the hand but for what was played, and one's own moves
  const back = new Guest(table, gone.name);
  expect(back.scene.me).toBe(seat);
  expect(back.scene.look!.hand.every((c) => hand.includes(c))).toBe(true);
  expect(back.scene.seats[seat]).toMatchObject({ here: true, auto: false });
  // nobody stands in for somebody who is here
  table.stand(seat, true);
  expect(back.scene.seats[seat]).toMatchObject({ auto: false });
  table.close();
});

test('whoever leaves a match of six leaves an empty chair, and a friend may take it', async () => {
  const { table, all } = full();
  table.begin();
  const gone = all.find((g) => g !== all[0] && g !== turn(all))!, seat = gone.scene.me as Seat;
  const hand = [...gone.scene.look!.hand].sort();
  gone.say({ do: 'bye' });
  expect(all[0].scene.seats[seat]).toEqual({ kind: 'empty', name: '', face: 0, auto: false });
  expect(parseTell(JSON.stringify({ at: 'scene', scene: all[0].scene }))).not.toBeNull();
  table.stand(seat, true);
  expect(all[0].scene.seats[seat]).toMatchObject({ kind: 'empty', auto: true });
  const friend = new Guest(table, 'friend');
  expect(friend.scene.me).toBe(seat);
  expect(friend.scene.seats[seat]).toMatchObject({ kind: 'person', auto: false });
  expect([...friend.scene.look!.hand].sort()).toEqual(hand);
  table.close();
});

test('a match of six is kept and goes on, and one of four that was kept before still does', () => {
  const { table, all } = full();
  table.begin();
  simple(table, all);
  const away = all.at(-1)!.scene.me as Seat;
  leaves(all.at(-1)!);
  table.stand(away, true);
  const saved = JSON.parse(JSON.stringify(table.saved()));
  const hands = all.map((g) => [g.scene.me, g.scene.look!.hand] as const);
  table.close();
  const again = Table.restore(saved, engine, nobody, FAST)!;
  expect(again.sitters().length).toBe(6);
  expect(again.sitters()[away]).toMatchObject({ auto: true });
  const back = NAMES.map((n, i) => new Guest(again, n, !i));
  back.slice(0, 5).forEach((g, i) => expect([g.scene.me, g.scene.look!.hand]).toEqual(hands[i]));
  again.close();
  expect(Table.restore({ ...saved, chairs: saved.chairs.slice(0, 4) }, engine, nobody, FAST)).toBeNull();
  const four = new Table(engine, quick, SETTINGS, undefined, FAST);
  new Guest(four, 'host', true);
  four.begin();
  const old = JSON.parse(JSON.stringify(four.saved()));
  delete old.settings.rules.people;
  four.close();
  const same = Table.restore(old, engine, quick, FAST)!;
  expect(same.sitters().length).toBe(4);
  same.close();
});

test('the clock ends a turn of six with the simplest move, and never that of somebody who is not here', async () => {
  const { table, all } = full({ ...SIX, clock: 0.05 as 15 });
  table.begin();
  const first = turn(all), began = first.scene.turn;
  await until(() => all[0].scene.turn > began);
  expect(all[0].scene.look!.log[0].m.kind).toBe(Kind.Single);
  const gone = turn(all), then = gone.scene.turn;
  leaves(gone);
  await wait(200);
  expect(Math.max(...all.map((g) => g.scene.turn))).toBe(then);
  table.close();
});

test('who comes back to six gets their whole turn, not an immediate automatic move after a short or long absence', async () => {
  for (const absent of [80, 300]) {
    const { table, all } = full({ ...SIX, clock: 0.25 as 15 });
    table.begin();
    while (turn(all) === all[0]) simple(table, all);
    const gone = turn(all), seat = gone.scene.me as Seat;
    const then = gone.scene.turn, played = gone.scene.look!.log.length;
    leaves(gone);
    await wait(absent);
    // nobody plays for them while they are away
    expect(all[0].scene.turn).toBe(then);
    expect(all[0].scene.look!.log.length).toBe(played);
    const back = new Guest(table, gone.name, false, gone.key);
    expect(back.scene.me).toBe(seat);
    expect(back.scene.turn).toBe(then);
    expect(back.scene.look!.log.length).toBe(played);
    // the first scene is sent with the fresh deadline, not with what was left of the old one
    expect(back.scene.left).toBeGreaterThan(180);
    await wait(40);
    expect(back.scene.turn).toBe(then);
    await until(() => back.scene.turn > then);
    table.close();
  }
});

test('a repeated hello, as when one changes one\'s look, does not give more time', async () => {
  const { table, all } = full({ ...SIX, clock: 0.25 as 15 });
  table.begin();
  while (turn(all) === all[0]) simple(table, all);
  const g = turn(all), then = g.scene.turn;
  await wait(80);
  const before = g.scene.left!;
  g.say({ do: 'hello', v: 1, key: g.key, name: g.name, face: 1, seats: 6 });
  expect(g.scene.turn).toBe(then);
  expect(g.scene.left!).toBeLessThanOrEqual(before);
  await until(() => g.scene.turn > then);
  table.close();
});

test('when the host lets a robot play for somebody who is away, it moves at once', async () => {
  const { table, all } = full({ ...SIX, clock: 0.2 as 15 });
  table.begin();
  while (turn(all) === all[0]) simple(table, all);
  const gone = turn(all), seat = gone.scene.me as Seat, then = gone.scene.turn;
  const led = !gone.scene.look!.last;
  leaves(gone);
  await wait(260);
  expect(all[0].scene.turn).toBe(then);
  table.stand(seat, true);
  await until(() => all[0].scene.turn > then);
  expect(all[0].scene.look!.log.at(-1)).toMatchObject({ p: seat, m: { kind: led ? Kind.Single : Kind.Pass } });
  table.close();
});

test('a scene says the same number of people everywhere', () => {
  const table = new Table(engine, quick, SETTINGS, undefined, FAST);
  const host = new Guest(table, 'host', true);
  table.begin();
  const read = (change: (s: any) => void) => {
    const s = JSON.parse(JSON.stringify(host.scene));
    change(s);
    return parseTell(JSON.stringify({ at: 'scene', scene: s }));
  };
  expect(read(() => {})).not.toBeNull();
  const chair = { kind: 'empty', name: '', face: 0 };
  for (const bad of [
    (s: any) => s.seats.push(chair), (s: any) => s.seats.push(chair, chair), (s: any) => s.seats.push(chair, chair, chair),
    (s: any) => (s.me = 4), (s: any) => (s.ready = [4]), (s: any) => (s.look.current = 5), (s: any) => (s.look.log = [{ p: 4, m: { kind: 0, key: 0, cards: [] } }]), (s: any) => s.look.left.push(27, 27),
  ]) expect(read(bad), String(bad)).toBeNull();
  table.close();
});


test('a page that knows only four seats is told so at a table of six, and takes no chair there', () => {
  const table = new Table(engine, quick, SETTINGS, undefined, FAST);
  new Guest(table, 'host', true);
  const old = new Guest(table, 'old', false, undefined, 4);
  expect(old.scene.me).toBe(2);
  table.size(6);
  expect(old.no).toEqual(['version']);
  expect(table.sitters()[2].kind).toBe('empty');
  const other = new Guest(table, 'other', false, undefined, 4);
  expect(other.no).toEqual(['version']);
  expect(table.sitters().filter((s) => s.kind === 'person').length).toBe(1);
  table.close();
});

test('another clock in the middle of a match does not take back that it goes on without somebody', () => {
  const { table, all } = full();
  expect(table.begin()).toBe(true);
  const seat = all[1].scene.me!;
  leaves(all[1]);
  table.stand(seat, true);
  table.set({ ...table.settings, clock: 30 });
  expect(table.sitters()[seat]).toMatchObject({ here: false, auto: true });
  table.close();
});

test('robots play as well as before when four play again, whoever changed places among six', () => {
  const table = new Table(engine, quick, SETTINGS, [1, 5, 6, 7], FAST);
  new Guest(table, 'host', true);
  table.size(6);
  table.swap(1, 4);
  table.swap(3, 5);
  table.swap(0, 2);
  table.size(4);
  expect(table.saved().chairs.map((c) => c.robot)).toEqual([1, 5, 6, 7]);
  table.close();
});

test('a round of six is not written down to practise with', () => {
  const { table, all } = full();
  table.begin();
  simple(table, all);
  expect(table.saved().round).toBeNull();
  table.close();
  const four = new Table(engine, quick, SETTINGS, undefined, FAST);
  new Guest(four, 'host', true);
  four.begin();
  expect(four.saved().round).not.toBeNull();
  four.close();
});

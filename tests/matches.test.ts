// One match is told from another, in one's own record and when the next one begins.
import { afterEach, expect, test } from 'vitest';
import { Phase, type Seat } from '../src/engine/engine';
import { blank, roundOf, written } from '../src/record';
import type { Scene } from '../src/table/protocol';
import { SETTINGS } from '../src/table/settings';
import { Table } from '../src/table/table';
import { parseTell } from '../src/table/parse';
import { engine, FAST, Guest, quick, until } from './kit';
let table: Table;
afterEach(() => table?.close());
const plays = (g: Guest) => {
  const { look, me } = g.scene;
  if (look && look.phase < Phase.RoundOver && look.current === me) g.say({ do: 'play', turn: g.scene.turn, move: table.game!.legal().at(1) ?? table.game!.legal()[0] });
};
const copy = (s: Scene) => JSON.parse(JSON.stringify(s)) as Scene;

test('another device deals once the round is over: it is still the round that was played', async () => {
  table = new Table(engine, quick, { ...SETTINGS }, [1, 1, 1, 1], FAST);
  const a = new Guest(table, 'a', true), b = new Guest(table, 'b');
  table.begin(); for (const g of [a, b]) (g.on = plays), plays(g);
  const played = roundOf(b.scene);
  await until(() => b.scene.look!.phase >= Phase.RoundOver, 60_000);
  const s = copy(b.scene);
  expect(roundOf(s)).toBe(played);
  for (const x of s.seats) if (x.kind === 'person') x.host = !x.host;
  expect(roundOf(s)).toBe(played);
}, 90_000);

test('two matches of one host: who only sees the end of a first round has not played it', async () => {
  const rounds: Scene[] = [];
  for (let i = 0; i < 2; i++) {
    table = new Table(engine, quick, { ...SETTINGS }, [1, 1, 1, 1], FAST);
    table.invite(false, 'h-1-2-3');
    const a = new Guest(table, 'a', true); a.on = plays;
    table.begin(); plays(a);
    await until(() => a.scene.look!.phase >= Phase.RoundOver, 60_000);
    rounds.push(copy(a.scene)); table.close();
  }
  const first = roundOf(rounds[0]);
  expect(written(blank(), rounds[1], 1, first).rounds[0]).toBe(0);
}, 90_000);

test('two pages at two tables: each round counts once', async () => {
  const s: Scene[] = [];
  for (let i = 0; i < 2; i++) {
    table = new Table(engine, quick, { ...SETTINGS }, [1, 1, 1, 1], FAST);
    table.invite(false);
    const a = new Guest(table, 'a', true); a.on = plays; table.begin(); plays(a);
    await until(() => a.scene.look!.phase >= Phase.RoundOver, 60_000);
    s.push(copy(a.scene)); table.close();
  }
  let r = blank();
  for (const x of [s[0], s[1], s[0], s[1]]) r = written(r, x, 1, roundOf(x));
  expect(r.rounds[0]).toBe(2);
}, 90_000);

test('the host goes on after a match: another one begins with nothing of the last one', async () => {
  table = new Table(engine, quick, { ...SETTINGS, rules: { ...SETTINGS.rules, rounds: 4 } }, [1, 1, 1, 1], FAST);
  const a = new Guest(table, 'a', true), b = new Guest(table, 'b'), c = new Guest(table, 'c');
  const on = (g: Guest) => { plays(g); if (g.scene.look!.phase === Phase.RoundOver && !g.scene.ready.includes(g.scene.me!)) g.say({ do: 'ready' }); };
  table.begin();
  const was = c.scene.me!;
  // c goes in the first round, and d plays on there
  c.say({ do: 'bye' });
  const d = new Guest(table, 'd');
  const e = new Guest(table, 'e');
  const seats = [a, b, d, e];
  for (const g of seats) (g.on = on), on(g);
  await until(() => a.scene.look!.phase === Phase.MatchOver, 60_000);
  for (const g of seats) g.on = () => {};
  e.say({ do: 'bye' });
  if (d.scene.me !== was) table.swap(d.scene.me!, was);
  table.goOn();
  expect(a.scene.look!.round).toBe(1);
  expect(a.scene.rounds).toEqual([]);
  // what can be looked back at is this round and not the last
  expect(engine.load(Uint8Array.from(atob(table.saved().round!.start), (x) => x.charCodeAt(0)))!.look(0).round).toBe(1);
  const back = new Guest(table, 'c');
  expect(back.no).toEqual([]);
  expect(typeof back.scene.me).toBe('number');
}, 90_000);

test('who changes seats before the page is loaded anew has won where they sat then', async () => {
  table = new Table(engine, quick, { ...SETTINGS }, [1, 1, 1, 1], FAST);
  const a = new Guest(table, 'a', true), b = new Guest(table, 'b');
  for (const g of [a, b]) g.on = plays;
  table.begin(); for (const g of [a, b]) plays(g);
  const played = roundOf(b.scene), at = b.scene.me!;
  b.say(null);
  await until(() => a.scene.look!.phase >= Phase.RoundOver, 60_000);
  const won = a.scene.look!.result!.team === (at & 1);
  table.swap(at, [0, 1, 2, 3].find((s) => s !== a.scene.me && (s & 1) !== (at & 1)) as Seat);
  const again = new Guest(table, 'b');
  expect((again.scene.me! & 1) !== (at & 1)).toBe(true);
  expect(written(blank(), copy(again.scene), 1, { round: played, seat: at }).rounds).toEqual([1, +won]);
}, 90_000);

test('among six nobody has a double win', async () => {
  const seats = [0, 1, 2, 3, 4, 5].map((i) => ({ kind: 'person', id: `p${i}`, name: `p${i}`, face: 0, here: true, host: !i, auto: false }));
  const look = { me: 0, round: 1, phase: Phase.RoundOver, levels: [0, 0], log: [], result: { order: [0, 2, 1, 4, 3, 5], before: [0, 0], after: [2, 0], team: 0, over: false } };
  const s = { seats, look, me: 0, ready: [] } as unknown as Scene;
  expect(written(blank(), s, 1, roundOf(s)).double).toBe(0);
});

test('a match keeps its mark when it is put away, and a save and a table of an older version do without', async () => {
  table = new Table(engine, quick, SETTINGS, [1, 1, 1, 1], FAST);
  const a = new Guest(table, 'a', true);
  expect(a.scene.match).toBe(undefined);
  table.begin();
  const { match } = a.scene, saved = JSON.parse(JSON.stringify(table.saved()));
  expect(match).toMatch(/^[\w-]+$/);
  table.close();
  table = Table.restore(saved, engine, quick, FAST)!;
  expect(new Guest(table, 'a', true).scene.match).toBe(match);
  table.close();
  delete saved.match;
  table = Table.restore(saved, engine, quick, FAST)!;
  const now = new Guest(table, 'a', true).scene;
  expect(now.match).not.toBe(match);
  const told = (m: unknown) => parseTell(JSON.stringify({ at: 'scene', scene: { ...now, match: m } }));
  expect([told(now.match), told(undefined)].every(Boolean)).toBe(true);
  for (const bad of ['', 'x'.repeat(33), '<b>', 5]) expect(told(bad)).toBe(null);
});

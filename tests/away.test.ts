import { afterEach, expect, test, vi } from 'vitest';
import { Kind, Phase, type Look } from '../src/engine/engine';
import { missed, patience, waitsFor } from '../src/away';
import { near } from '../src/net/link';
import { parseAsk, parseTell } from '../src/table/parse';
import type { Scene, Tell } from '../src/table/protocol';
import { recalled, SETTINGS } from '../src/table/settings';
import { NUDGE, Table } from '../src/table/table';
import { engine, FAST, Guest, quick, until } from './kit';

let table: Table;
afterEach(() => (vi.restoreAllMocks(), table?.close()));

/** Four people of whom nobody plays, and a clock that can be turned on. */
async function four(clock: 0 | 30 = 0) {
  let ahead = 0;
  const real = Date.now;
  vi.spyOn(Date, 'now').mockImplementation(() => real() + ahead);
  table = new Table(engine, quick, { ...SETTINGS, clock }, [1, 1, 1, 1], FAST);
  const all = ['甲', '乙', '丙', '丁'].map((n, i) => new Guest(table, n, !i));
  table.begin();
  const seat = table.game!.look(0).current;
  const turn = all.find((g) => g.scene.me === seat)!;
  const others = all.filter((g) => g !== turn);
  return { all, turn, others, pass: (ms: number) => (ahead += ms), knocks: (g: Guest) => g.heard.filter((t) => t.at === 'nudge').map((t) => (t as Extract<Tell, { at: 'nudge' }>).seat) };
}

test('knocking: not too early, not too often, twice in a turn for the whole table, and never by who is to play', async () => {
  const { all, turn, others: [a, b, c], pass, knocks } = await four();
  a.say({ do: 'nudge' });
  pass(NUDGE.after - 500);
  a.say({ do: 'nudge' });
  expect(knocks(turn)).toEqual([]);
  pass(1000);
  turn.say({ do: 'nudge' });
  expect(knocks(turn)).toEqual([]);
  a.say({ do: 'nudge' });
  b.say({ do: 'nudge' });
  for (const g of all) expect(knocks(g)).toEqual([a.scene.me]);
  pass(NUDGE.pause + 100);
  b.say({ do: 'nudge' });
  pass(NUDGE.pause + 100);
  c.say({ do: 'nudge' });
  expect(knocks(turn)).toEqual([a.scene.me, b.scene.me]);
  // another turn, and it begins anew
  turn.say({ do: 'play', turn: turn.scene.turn, move: table.game!.legal()[0] });
  const next = all.find((g) => g.scene.me === table.game!.look(0).current)!;
  turn.say({ do: 'nudge' });
  expect(knocks(next)).toHaveLength(2);
  pass(NUDGE.after + 100);
  turn.say({ do: 'nudge' });
  expect(knocks(next)).toHaveLength(3);
});

test('nobody knocks for a robot, for who lets one play, or for who has just come back', async () => {
  const { turn, others: [a], pass, knocks } = await four();
  pass(60_000);
  turn.say(null);
  a.say({ do: 'nudge' });
  const back = new Guest(table, turn.name, turn.scene.host, turn.key);
  a.say({ do: 'nudge' });
  expect(knocks(a)).toEqual([]);
  expect(back.scene.look!.current).toBe(back.scene.me);
  pass(NUDGE.after + 100);
  a.say({ do: 'nudge' });
  expect(knocks(a)).toEqual([a.scene.me]);
  pass(NUDGE.pause + 100);
  back.say({ do: 'auto', on: true });
  a.say({ do: 'nudge' });
  expect(knocks(a)).toHaveLength(1);
});

test('a knock counts whenever the others are offered one: also after another look, a new line, and a second absence', async () => {
  const { turn, others: [a], pass, knocks } = await four();
  pass(NUDGE.after + 100);
  // nobody has seen them go: another look, and a line that was made anew before the old one was given up
  turn.say({ do: 'hello', v: 1, key: turn.key, name: turn.name, face: 3 });
  a.say({ do: 'nudge' });
  expect(knocks(a)).toHaveLength(1);
  const second = new Guest(table, turn.name, turn.scene.host, turn.key);
  pass(NUDGE.pause + 100);
  a.say({ do: 'nudge' });
  expect(knocks(a)).toHaveLength(2);
  // the others have seen them go and come: their pages begin to count anew
  second.say(null);
  new Guest(table, turn.name, turn.scene.host, turn.key);
  pass(NUDGE.after + 100);
  a.say({ do: 'nudge' });
  expect(knocks(a)).toHaveLength(3);
});

test('a page that is loaded anew learns how long somebody is waited for, and who has knocked', async () => {
  const { others: [a, b], pass } = await four();
  pass(NUDGE.after + 1000);
  b.say({ do: 'nudge' });
  pass(3000);
  a.say(null);
  const again = new Guest(table, a.name, a.scene.host, a.key);
  const { ms, knocks } = again.scene.waited!;
  expect(Math.round(ms / 1000)).toBe((NUDGE.after + 4000) / 1000);
  expect(knocks.map((k) => Math.round(k / 1000))).toEqual([3]);
  expect(parseTell(JSON.stringify({ at: 'scene', scene: again.scene }))).not.toBeNull();
  for (const waited of [5, { ms: 'x', knocks: [] }, { ms: 1, knocks: 'x' }]) expect(parseTell(JSON.stringify({ at: 'scene', scene: { ...again.scene, waited } }))).toBeNull();
  table.end();
  expect(again.scene.waited).toBeUndefined();
});

test('a hidden host stays away on every guest screen after an automatic play', () => {
  table = new Table(engine, quick, SETTINGS, [1, 1, 1, 1], FAST);
  const host = near(table, { name: '甲', key: 'h'.repeat(16), face: 0 });
  const guests = ['乙', '丙', '丁'].map(name => new Guest(table, name));
  table.begin();
  const game = table.game!;
  // Get to the host's first turn, whoever has the lead.
  for (let i = 0; i < 3 && game.look(0).current !== 0; i++) {
    const next = guests.find(g => g.scene.me === game.look(0).current)!;
    next.say({ do: 'play', turn: next.scene.turn, move: game.legal()[0] });
  }
  expect(game.look(0).current).toBe(0);
  // The local page answers synchronously while the table is telling everyone about the play.
  const stop = host.scene.subscribe(s => {
    const me = s?.seats[0];
    if (me?.kind === 'person' && !me.away) host.ask({ do: 'away', on: true });
  });
  const turn = host.scene.value!.turn;
  host.ask({ do: 'play', turn, move: game.legal()[0] });
  stop();
  expect(host.scene.value!.turn).toBeGreaterThan(turn);
  expect(table.sitters()[0]).toMatchObject({ away: true });
  for (const g of guests) expect(g.scene.seats[0]).toMatchObject({ away: true });
  host.ask({ do: 'away', on: false });
  for (const g of guests) expect(g.scene.seats[0]).toMatchObject({ away: false });
});

test('who is away is told to all, changes nothing in the play, and is over with the next card', async () => {
  const { turn, others: [a, b], pass } = await four(30);
  const is = (g: Guest, who: Guest) => { const s = g.scene.seats[who.scene.me!]; return s.kind === 'person' && s.away; };
  expect(is(a, turn)).toBe(false);
  pass(5000);
  const before = a.scene.turn;
  const many = a.heard.length;
  turn.say({ do: 'away', on: true });
  turn.say({ do: 'away', on: true });
  expect(a.heard.length).toBe(many + 1);
  expect([is(a, turn), is(b, turn), is(a, b)]).toEqual([true, true, false]);
  expect(a.scene.turn).toBe(before);
  // the clock runs on
  expect(a.scene.left!).toBeLessThan(26_000);
  turn.say({ do: 'play', turn: turn.scene.turn, move: table.game!.legal()[0] });
  expect(is(a, turn)).toBe(false);
  // not kept: after a reload of the host everybody says it anew
  b.say({ do: 'away', on: true });
  expect(JSON.stringify(table.saved())).not.toContain('"away":true');
  const again = Table.restore(JSON.parse(JSON.stringify(table.saved())), engine, quick, FAST)!;
  expect(again.sitters().every((s) => s.kind !== 'person' || s.away === false)).toBe(true);
  again.close();
});

test('only what is exactly right of it gets through the door', () => {
  expect(parseAsk('{"do":"away","on":true,"x":1}')).toEqual({ do: 'away', on: true });
  expect(parseAsk('{"do":"nudge","seat":2}')).toEqual({ do: 'nudge' });
  for (const bad of ['{"do":"away"}', '{"do":"away","on":1}']) expect(parseAsk(bad)).toBeNull();
  expect(parseTell('{"at":"nudge","seat":2}')).toEqual({ at: 'nudge', seat: 2 });
  for (const bad of ['{"at":"nudge"}', '{"at":"nudge","seat":6}']) expect(parseTell(bad)).toBeNull();
});

test('what one has missed: how many plays, those of the robot, and where to look back from', async () => {
  table = new Table(engine, quick, SETTINGS, [1, 1, 1, 1], FAST);
  const g = new Guest(table, '甲', true);
  const looks: Look[] = [];
  g.on = () => {
    const { look, me, turn } = g.scene;
    if (!look) return;
    looks.push(look);
    if (look.phase <= Phase.Play && look.current === me) g.say({ do: 'play', turn, move: table.game!.legal()[0] });
  };
  table.begin();
  await until(() => !!g.scene.look?.result);
  const played = looks.filter((l) => !l.result);
  const [a, b] = [played.find((l) => l.log.length === 6)!, played.find((l) => l.log.length === 15)!];
  const m = missed(a, b)!;
  expect(m.plays).toBe(9);
  expect(m.mine).toBe(b.log.slice(6).filter((x) => x.p === b.me).length);
  expect(b.leads[m.trick!]).toBeLessThanOrEqual(6);
  expect(b.leads[m.trick! + 1] ?? 99).toBeGreaterThan(6);
  expect(missed(a, a)).toBeNull();
  // where only the trick on the table may be seen, no more is said than the table tells
  const few = missed(recalled(a, { recall: 'none', counter: false }), recalled(b, { recall: 'none', counter: false }))!;
  expect(few.plays).toBe(9);
  expect(few.mine === null || few.mine === m.mine).toBe(true);
  expect(missed(a, { ...b, round: 2 })).toEqual({ round: 2, plays: 0, mine: null, trick: null });
  expect(a.log.every((x) => x.m.kind <= Kind.Tribute)).toBe(true);
});

test('who is waited for', async () => {
  const { turn, others: [a] } = await four();
  expect([waitsFor(turn.scene), waitsFor(a.scene)]).toEqual(['play', null]);
  const over = { ...a.scene, ready: [turn.scene.me!], look: { ...a.scene.look!, phase: Phase.RoundOver } } as Scene;
  expect(waitsFor(over)).toBe('ready');
  expect(waitsFor({ ...over, ready: [] })).toBeNull();
  // whoever looks on sees the table from this seat, and it is not theirs
  expect([turn.scene, over].map((s) => waitsFor({ ...s, me: null, watch: true }))).toEqual([null, null]);
  expect([0, 15, 30, 60].map(patience)).toEqual([20, 0, 12, 20]);
});

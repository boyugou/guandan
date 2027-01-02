// A misclick is taken back only if every opponent agrees, before anybody else has played, and once a round.
import { afterEach, expect, test, vi } from 'vitest';
import { Kind, Phase, type Seat } from '../src/engine/engine';
import { mayUndo, same, SETS, settle, SETTINGS } from '../src/table/settings';
import { Table } from '../src/table/table';
import { engine, FAST, Guest, quick } from './kit';

let table: Table;
afterEach(() => (vi.useRealTimers(), table?.close()));
const names = ['甲', '乙', '丙', '丁'];
/** Four people at the table, and whoever is to play. */
const open = (more = {}) => {
  table = new Table(engine, quick, { ...SETTINGS, rules: { ...SETTINGS.rules, tribute: false }, ...more }, [1, 1, 1, 1], FAST);
  const all = names.map((n, i) => new Guest(table, n, !i));
  table.begin();
  const at = (s: number) => all.find((g) => g.scene.me === s)!;
  const now = () => at(all[0].scene.look!.current);
  return { all, at, now };
};
const plays = (g: Guest) => g.say({ do: 'play', turn: g.scene.turn, move: table.game!.legal().find((m) => m.kind !== Kind.Pass)! });

test('all opponents agree: the cards are back in the hand, and it is the same turn again', () => {
  const { at, now, all } = open();
  const a = now(), seat = a.scene.me!;
  const hand = [...a.scene.look!.hand];
  plays(a);
  expect(a.scene.undo).toBeGreaterThan(9000);
  expect(all.filter((g) => g.scene.undo).length).toBe(1);
  a.say({ do: 'undo' });
  const [b, c] = [at((seat + 1) % 4), at((seat + 3) % 4)];
  expect(new Set(b.scene.plea!.waits)).toEqual(new Set([b.scene.me, c.scene.me]));
  // the partner has no say
  at((seat + 2) % 4).say({ do: 'agree', yes: true });
  b.say({ do: 'agree', yes: true });
  expect(a.scene.look!.hand.length).toBeLessThan(hand.length);
  c.say({ do: 'agree', yes: true });
  expect([a.scene.look!.hand, a.scene.look!.current, a.scene.look!.log.length, a.scene.plea]).toEqual([hand, seat, 0, undefined]);
  expect(table.saved().round!.moves.length).toBe(0);
  // once a round
  plays(a);
  expect(a.scene.undo).toBeUndefined();
  a.say({ do: 'undo' });
  expect(a.scene.plea).toBeUndefined();
});
test('one no is enough, silence is a no, and whoever plays on has answered', () => {
  vi.useFakeTimers();
  for (const how of ['no', 'silence', 'plays'] as const) {
    const { at, now } = open();
    const a = now(), seat = a.scene.me!;
    plays(a);
    const left = a.scene.look!.hand.length;
    a.say({ do: 'undo' });
    const b = at((seat + 1) % 4);
    b.say({ do: 'agree', yes: true });
    if (how === 'no') at((seat + 3) % 4).say({ do: 'agree', yes: false });
    if (how === 'silence') vi.advanceTimersByTime(10_100);
    if (how === 'plays') b.say({ do: 'play', turn: b.scene.turn, move: table.game!.legal()[0] });
    expect([a.scene.look!.hand.length, a.scene.plea, a.scene.undo], how).toEqual([left, undefined, undefined]);
    table.close();
  }
});
test('not when it is too late, when another person has played, or where the host does not want it', () => {
  vi.useFakeTimers();
  const { now } = open();
  const a = now();
  plays(a);
  vi.advanceTimersByTime(10_100);
  a.say({ do: 'undo' });
  expect(a.scene.plea).toBeUndefined();
  table.close();
  const two = open();
  const c = two.now();
  plays(c);
  const d = two.now();
  d.say({ do: 'play', turn: d.scene.turn, move: table.game!.legal()[0] });
  c.say({ do: 'undo' });
  expect([c.scene.plea, c.scene.undo]).toEqual([undefined, undefined]);
  table.close();
  const three = open({ undo: false });
  const e = three.now();
  plays(e);
  expect(e.scene.undo).toBeUndefined();
  e.say({ do: 'undo' });
  expect(e.scene.plea).toBeUndefined();
});
test('alone against robots nobody has to agree, and what they played meanwhile is gone too', () => {
  table = new Table(engine, quick, { ...SETTINGS, rules: { ...SETTINGS.rules, tribute: false } }, [1, 1, 1, 1], { ...FAST });
  const a = new Guest(table, '甲', true);
  table.begin();
  return vi.waitFor(() => {
    const { look, me } = a.scene;
    if (look!.phase !== Phase.Play || look!.current !== me) throw new Error('not yet');
    const hand = look!.hand.length, log = look!.log.length;
    a.say({ do: 'play', turn: a.scene.turn, move: table.game!.legal().find((m) => m.kind !== Kind.Pass) ?? table.game!.legal()[0] });
    a.say({ do: 'undo' });
    expect([a.scene.look!.hand.length, a.scene.look!.log.length, a.scene.look!.current]).toEqual([hand, log, me as Seat]);
  });
});
test('whether it is allowed: as at tournaments it is not, unless somebody chose', () => {
  expect([mayUndo(SETTINGS), mayUndo({ ...SETTINGS, recall: 'none' }), mayUndo({ ...SETTINGS, recall: 'none', undo: true })]).toEqual([true, false, true]);
  expect(settle({ ...SETTINGS, undo: false }).undo).toBe(false);
});

test('a set of rules says whether plays may be taken back, and is no longer that set with the other answer', () => {
  expect([SETS.usual, SETS.contest, SETS.short].map(mayUndo)).toEqual([true, false, true]);
  expect([same(SETS.usual, SETTINGS), same(SETS.usual, { ...SETTINGS, undo: true }), same(SETS.usual, { ...SETTINGS, undo: false })]).toEqual([true, true, false]);
  expect([same(SETS.contest, { ...SETS.contest, undo: false }), same(SETS.contest, { ...SETS.contest, undo: true })]).toEqual([true, false]);
});
test.each([true, false])('the host decides about the end while a card is being taken back: that still holds afterwards (%s)', (on) => {
  const { at, now } = open();
  if (!on) table.finish(true);
  const a = now(), seat = a.scene.me!;
  plays(a);
  a.say({ do: 'undo' });
  table.finish(on);
  for (const s of [1, 3]) at((seat + s) % 4).say({ do: 'agree', yes: true });
  expect(a.scene.look!.log.length).toBe(0);
  // what the settings say is what the engine plays by
  expect([table.settings.rules.rounds, table.game!.look(0).rules[7]]).toEqual(on ? [1, 1] : [0, 0]);
});

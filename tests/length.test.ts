// The host changes the rules in a match, ends it early, or lets it begin at given levels: what the table does with it.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Phase, RULES, type Rules } from '../src/engine/engine';
import { parseTell } from '../src/table/parse';
import type { Settings } from '../src/table/protocol';
import { anew, endsAfter, mayGoOn, settle, SETTINGS, wanted } from '../src/table/settings';
import { Table, type Saved } from '../src/table/table';
import { engine, FAST, Guest, quick } from './kit';

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }));
afterEach(() => (vi.restoreAllMocks(), vi.useRealTimers()));

/** Always the same cards: with others a match may be over before a test comes to what it is about. */
const begin = (settings: Settings = SETTINGS, seed = 7) => {
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((a) => ((a as unknown as Uint32Array).set([seed++, 1]), a));
  const table = new Table(engine, quick, settings, undefined, FAST);
  const host = new Guest(table, '甲', true), guest = new Guest(table, '乙');
  // six are people only
  const more = Array.from({ length: settings.rules.people - 4 && 4 }, (_, i) => new Guest(table, '丙丁戊己'[i]));
  table.begin();
  return { table, host, guest, more };
};
const look = (t: Table) => t.game!.look(0);
/** Until the round that goes on is over. */
async function round({ table, host, guest, more }: ReturnType<typeof begin>) {
  for (let i = 0; i < 3000 && look(table).phase < Phase.RoundOver; i++) {
    for (const g of [host, guest, ...more]) if (g.scene.look!.current === g.scene.me && look(table).phase < Phase.RoundOver) g.say({ do: 'play', move: table.game!.legal()[0], turn: g.scene.turn });
    await vi.advanceTimersByTimeAsync(1);
  }
}
const rule = (t: Table, r: Partial<Rules>) => t.set({ ...t.settings, next: { ...wanted(t.settings), rules: { ...wanted(t.settings).rules, ...r } } });

test('rules change from the next round on, and everybody is told before', async () => {
  const all = begin(), { table, guest } = all;
  rule(table, { tribute: false, double: 4, people: 6 });
  expect([guest.scene.settings.rules, guest.scene.settings.next?.rules]).toEqual([RULES, { ...RULES, tribute: false, double: 4 }]);
  expect(look(table).rules[5]).toBe(1);
  // thought better of it: nothing is waiting any more
  rule(table, { tribute: true, double: 3 });
  expect(guest.scene.settings.next).toBeUndefined();
  rule(table, { tribute: false });
  // the clock, changed in between, takes nothing back
  table.set({ ...table.settings, clock: 30 });
  await round(all);
  table.goOn();
  expect(look(table)).toMatchObject({ round: 2, tribute: [], phase: Phase.Play });
  expect([look(table).rules[5], guest.scene.settings.rules.tribute, guest.scene.settings.next, guest.scene.settings.clock]).toEqual([0, false, undefined, 30]);
  // between two rounds they hold at once
  await round(all);
  rule(table, { tribute: true });
  expect([look(table).rules[5], guest.scene.settings.rules.tribute, guest.scene.settings.next]).toEqual([1, true, undefined]);
});

test('the length cannot be one that has been played already, nor change in the last round', async () => {
  const all = begin(), { table } = all;
  for (let n = 0; n < 3; n++) await round(all), table.goOn();
  expect(look(table).round).toBe(4);
  rule(table, { rounds: 4 });
  expect(table.settings.next).toBeUndefined();
  rule(table, { rounds: 8, tribute: false });
  expect(table.settings.next?.rules).toMatchObject({ rounds: 8, tribute: false });
  await round(all);
  table.goOn();
  expect(table.settings.rules.rounds).toBe(8);
  table.finish(true);
  rule(table, { rounds: 0, bunched: true });
  // the rest is heard all the same
  expect([table.settings.rules.rounds, table.settings.early, table.settings.next?.rules?.bunched]).toEqual([5, 8, true]);
});

test('the host ends the match after this round: everybody is told, the higher level wins', async () => {
  const all = begin(), { table, guest } = all;
  await round(all);
  table.goOn();
  table.finish(true);
  // an older page reads it as a match of two rounds
  expect(guest.scene.settings).toMatchObject({ rules: { rounds: 2 }, early: 0 });
  expect(parseTell(JSON.stringify({ at: 'scene', scene: guest.scene }))).not.toBeNull();
  table.finish(false);
  expect([guest.scene.settings.rules.rounds, guest.scene.settings.early, look(table).rules[7]]).toEqual([0, undefined, 0]);
  table.finish(true);
  await round(all);
  for (let extra = 0; look(table).phase === Phase.RoundOver; extra++) {
    const { levels } = look(table);
    expect([levels[0], extra]).toEqual([levels[1], 0]);
    // it is over: nothing to take back, nothing to change
    table.finish(false);
    rule(table, { rounds: 8 });
    expect([table.settings.rules.rounds, table.settings.early, table.settings.next]).toEqual([2, 0, undefined]);
    table.goOn();
    await round(all);
  }
  const { levels, winner, result } = look(table);
  expect(winner).toBe(result!.passed || look(table).round > 2 ? result!.team : levels[0] > levels[1] ? 0 : 1);
  // the next match is as long as it was chosen to be
  table.goOn();
  expect([look(table).round, table.settings.rules.rounds, table.settings.early, look(table).rules[7]]).toEqual([1, 0, undefined, 0]);
});

test('between two rounds it is the next one that is the last', async () => {
  const all = begin(), { table } = all;
  await round(all);
  table.finish(true);
  expect([look(table).phase, table.settings.rules.rounds]).toEqual([Phase.RoundOver, 2]);
  table.finish(false);
  table.finish(true);
  table.goOn();
  // and until that one is over it can still be taken back
  expect([look(table).phase, mayGoOn(table.settings, look(table)), endsAfter(table.settings, look(table))]).toEqual([look(table).phase, true, null]);
  table.finish(false);
  await round(all);
  expect(look(table).phase).toBe(Phase.RoundOver);
});

test('a length chosen while the end is announced before it is the one that comes back', () => {
  const { table } = begin();
  rule(table, { rounds: 8 });
  table.finish(true);
  expect([table.settings.rules.rounds, wanted(table.settings).rules.rounds]).toEqual([1, 8]);
  table.finish(false);
  expect([table.settings.rules.rounds, wanted(table.settings).rules.rounds]).toEqual([0, 8]);
  expect(anew(table.settings).rules.rounds).toBe(8);
});

test('all of it is kept with the match', async () => {
  const { table } = begin();
  rule(table, { ace: 1 });
  table.finish(true);
  const saved = JSON.parse(JSON.stringify(table.saved())) as Saved;
  const back = Table.restore(saved, engine, quick, FAST)!;
  expect(back.settings).toEqual(table.settings);
  new Guest(back, '甲', true);
  back.finish(false);
  expect([back.settings.rules.rounds, back.settings.next?.rules?.ace, look(back).rules[7]]).toEqual([0, 1, 0]);
  expect(settle({ early: 7, start: { levels: [3, 13], banker: 0 } } as never)).toEqual(SETTINGS);
});

test('a match begins at given levels, and the one after it at the 2', async () => {
  const all = begin({ ...SETTINGS, start: { levels: [6, 9], banker: 1 } }), { table, guest } = all;
  expect(look(table)).toMatchObject({ levels: [6, 9], banker: 1, level: 9, round: 1, tribute: [], fails: [0, 0] });
  expect(guest.scene.settings.start).toBeUndefined();
  await round(all);
  expect(guest.scene.rounds![0].from).toEqual([6, 9]);
  expect(parseTell(JSON.stringify({ at: 'scene', scene: guest.scene }))).not.toBeNull();
  table.begin();
  expect(look(table)).toMatchObject({ levels: [0, 0], banker: -1 });
});

test('six play by the same', async () => {
  const all = begin({ ...SETTINGS, rules: { ...RULES, people: 6 }, start: { levels: [12, 3], banker: 0 } }), { table } = all;
  expect(look(table)).toMatchObject({ level: 12, left: { length: 6 } });
  rule(table, { ace: 1, people: 4 });
  table.finish(true);
  await round(all);
  expect(table.settings.next?.rules?.people ?? 6).toBe(6);
  expect(look(table).left).toHaveLength(6);
});

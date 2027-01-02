// The host gives a seat to somebody else during a match.
import { expect, test, vi } from 'vitest';
import { RULES, type Seat } from '../src/engine/engine';
import { SETTINGS } from '../src/table/settings';
import { OFFER, Table } from '../src/table/table';
import { engine, FAST, Guest, quick, until } from './kit';

const at = (n: number) => ({ ...SETTINGS, rules: { ...RULES, people: n as 4 | 6 } });
const full = (n: number, settings = at(n)) => {
  const table = new Table(engine, quick, settings, undefined, FAST);
  const all = Array.from({ length: n }, (_, i) => new Guest(table, `p${i}`, !i));
  table.begin();
  return { table, all };
};
const hello = (g: Guest) => g.say({ do: 'hello', v: 1, key: g.key, name: g.name, face: 1, seats: 6 });

test.each([4, 6])('among %i, who waits at the door plays on with the same cards at once', (n) => {
  const { table, all } = full(n);
  const late = new Guest(table, 'late'), later = new Guest(table, 'later');
  expect(late.no).toEqual(['full']);
  const who = all[2], seat = who.scene.me as Seat, hand = who.scene.look!.hand;
  let queue: string[] = [];
  table.onqueue = (q) => (queue = q);
  table.replace(seat);
  expect(who.heard.at(-1)).toEqual({ at: 'no', why: 'closed', by: 'host', next: true });
  expect(late.scene.me).toBe(seat);
  expect(late.scene.look!.hand).toEqual(hand);
  expect(later.scene).toBeUndefined();
  expect(queue).toEqual(['later']);
  // the host cannot be replaced
  const host = all[0].scene.me as Seat;
  table.replace(host);
  expect(all[0].no).toEqual([]);
  table.close();
});

test.each([4, 6])('among %i, who was asked to leave comes after the others, and back if nobody wants the seat', (n) => {
  const now = vi.spyOn(Date, 'now');
  try {
    const { table, all } = full(n);
    const who = all[n - 1], seat = who.scene.me as Seat;
    table.replace(seat);
    const back = new Guest(table, who.name);
    expect(back.no).toEqual(['full']);
    hello(back);
    expect(back.scene).toBeUndefined();
    const t = Date.now();
    now.mockReturnValue(t + OFFER + 1);
    hello(back);
    expect(back.scene.me).toBe(seat);
    now.mockRestore();
    table.replace(seat);
    const again = new Guest(table, who.name);
    const other = new Guest(table, 'other');
    expect(other.scene.me).toBe(seat);
    hello(again);
    expect(again.scene).toBeUndefined();
    table.close();
  } finally {
    now.mockRestore();
  }
});

test('among four, who comes next gets the seat that was freed and not that of another robot', () => {
  const table = new Table(engine, quick, SETTINGS, undefined, FAST);
  new Guest(table, 'host', true);
  const guest = new Guest(table, 'guest');
  table.begin();
  const seat = guest.scene.me as Seat;
  table.replace(seat);
  expect(table.sitters()[seat].kind).toBe('robot');
  expect(new Guest(table, 'next').scene.me).toBe(seat);
  table.close();
});

test('among six an empty chair is offered too, and whoever comes at their turn has the whole clock', async () => {
  const { table, all } = full(6, { ...at(6), clock: 15 });
  const turn = all.find((g) => g.scene.me === g.scene.look!.current)!;
  const who = turn === all[0] ? (turn.say({ do: 'play', turn: turn.scene.turn, move: table.game!.legal()[0] }), all.find((g) => g.scene.me === g.scene.look!.current)!) : turn;
  const seat = who.scene.me as Seat;
  who.say({ do: 'bye' });
  const then = all[0].scene.turn;
  const now = vi.spyOn(Date, 'now');
  const t = Date.now();
  try {
    now.mockReturnValue(t + 60_000);
    table.replace(seat);
    const next = new Guest(table, 'next');
    expect(next.scene.me).toBe(seat);
    expect(next.scene.left).toBeGreaterThan(14_000);
  } finally {
    now.mockRestore();
  }
  await new Promise((r) => setTimeout(r, 30));
  expect(all[0].scene.turn).toBe(then);
  table.close();
});

test('between two rounds nothing hangs: the new one is ready like everybody', async () => {
  const { table, all } = full(4);
  for (const g of all) g.say({ do: 'auto', on: true });
  await until(() => !!all[0].scene.look?.result);
  const who = all[3];
  for (const g of all) g.say({ do: 'auto', on: false });
  expect(all[0].scene.look?.result).toBeDefined();
  table.replace(who.scene.me as Seat);
  const next = new Guest(table, 'next');
  expect(next.scene.me).toBe(who.scene.me);
  for (const g of [...all.slice(0, 3), next]) g.say({ do: 'ready' });
  await until(() => !all[0].scene.look?.result);
  table.close();
});

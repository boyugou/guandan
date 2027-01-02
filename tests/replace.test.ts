// The host gives a seat to somebody else during a match.
import { expect, test, vi } from 'vitest';
import { RULES, type Seat } from '../src/engine/engine';
import { SETTINGS } from '../src/table/settings';
import { Table, type Gone, type Saved } from '../src/table/table';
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
  expect(who.heard.at(-1)).toEqual({ at: 'no', why: 'closed', by: 'host', refused: true });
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

test.each([4, 6])('among %i, who was removed stays out until the host lets them in, and a friend plays on', (n) => {
  const { table, all } = full(n);
  const who = all[n - 1], seat = who.scene.me as Seat;
  table.replace(seat);
  const back = new Guest(table, who.name);
  expect(back.heard).toEqual([{ at: 'no', why: 'closed', by: 'host', refused: true }]);
  hello(back);
  expect(back.scene).toBeUndefined();
  const friend = new Guest(table, 'friend');
  expect(friend.scene.me).toBe(seat);
  expect(table.removed().map((p) => p.name)).toEqual([who.name]);
  table.readmit(who.key);
  expect(table.removed()).toEqual([]);
  hello(back);
  expect(back.no.at(-1)).toBe('full');
  friend.say({ do: 'bye' });
  hello(back);
  expect(back.scene.me).toBe(seat);
  table.close();
});

test('who was removed stays out of the seats, the queue, the next match and the table that was kept', () => {
  let { table } = full(4, SETTINGS);
  let saved: Saved | null = null;
  let kept: Gone[] = [];
  table.onsave = (s) => (saved = JSON.parse(JSON.stringify(s)));
  table.onout = () => (kept = JSON.parse(JSON.stringify(table.removed())));
  table.end();
  const late = new Guest(table, 'late');
  expect(late.no).toEqual(['full']);
  table.dismiss(2);
  hello(late);
  expect(late.scene.me).toBe(2);
  const out = () => expect(new Guest(table, 'p1').heard).toEqual([{ at: 'no', why: 'closed', by: 'host', refused: true }]);
  out();
  // another name does not help, and another seat does not either
  const named = new Guest(table, 'somebody', false, 'p1'.padEnd(16, 'x'));
  named.say({ do: 'sit', seat: 1 });
  expect(named.scene).toBeUndefined();
  table.begin();
  out();
  table.end();
  out();
  table.close();
  table = Table.restore(saved!, engine, quick, FAST)!;
  // whichever match goes on in this room, it is told whom the room keeps out
  table.shutOut(kept);
  new Guest(table, 'p0', true);
  out();
  expect(table.removed()).toEqual(kept);
  // closing does not let them in again: the next room has the same link
  table.closeDoor();
  expect(table.removed()).toEqual(kept);
  // the list that is given is the whole list
  table.shutOut([]);
  expect(table.removed()).toEqual([]);
  table.close();
});

test('a room with a new link begins without anybody removed', () => {
  const { table } = full(4);
  table.replace(2);
  table.shutOut([]);
  table.anew();
  expect(new Guest(table, 'p1').scene.me).toBe(2);
  table.close();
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

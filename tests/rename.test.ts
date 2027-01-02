// Another name while one sits at the table: every version of a page says it with a second `hello`.
import { expect, test } from 'vitest';
import { RULES } from '../src/engine/engine';
import { SETTINGS } from '../src/table/settings';
import { RATE } from '../src/table/say';
import { Table } from '../src/table/table';
import { engine, FAST, Guest, quick } from './kit';

const SIX = { ...SETTINGS, rules: { ...RULES, people: 6 as const } };
const call = (g: Guest, name: string) => g.say({ do: 'hello', v: 1, key: g.key, name, face: 1, seats: 6 });
const read = (by: Guest, of: Guest) => by.scene.seats[of.scene.me!].name;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test.each([4, 6])('host and guest take another name at a table of %i, before the match and in it, and all read it at once', async (n) => {
  const table = new Table(engine, quick, n === 6 ? SIX : SETTINGS, undefined, FAST);
  const all = Array.from({ length: n }, (_, i) => new Guest(table, `p${i}`, !i));
  const [host, guest] = all;
  call(host, '老庄');
  call(guest, '  <b>小丁</b>\u202e 是个很长很长的名字 ');
  for (const g of all) {
    expect(read(g, host)).toBe('老庄');
    expect(read(g, guest)).toBe('b 小丁 /b 是个很');
  }
  table.begin();
  const seats = all.map((g) => g.scene.me), hands = all.map((g) => g.scene.look!.hand), turn = host.scene.turn;
  await wait(RATE.pause + 50);
  call(host, '阿庄');
  call(guest, '');
  for (const g of all) expect([read(g, host), read(g, guest)]).toEqual(['阿庄', '牌友']);
  // nothing else has changed by it
  expect(all.map((g) => g.scene.me)).toEqual(seats);
  expect(all.map((g) => g.scene.look!.hand)).toEqual(hands);
  expect(host.scene.turn).toBe(turn);
  expect(all.flatMap((g) => g.no)).toEqual([]);
  table.close();
});

test('names do not change one after the other, and the last one is taken when it is said again', async () => {
  const table = new Table(engine, quick, SETTINGS, undefined, FAST);
  const host = new Guest(table, 'host', true), guest = new Guest(table, 'guest');
  for (let i = 0; i < 20; i++) call(guest, `n${i}`);
  expect(read(host, guest)).toBe('n0');
  // the look is not held up by it
  guest.say({ do: 'hello', v: 1, key: guest.key, name: 'n19', face: 5, seats: 6 });
  expect(host.scene.seats[guest.scene.me!]).toMatchObject({ name: 'n0', face: 5 });
  await wait(RATE.pause + 50);
  call(guest, 'n19');
  expect(read(host, guest)).toBe('n19');
  table.close();
});

test('in a new room the new name leads to the old chair, and the old name does not', async () => {
  const table = new Table(engine, quick, SIX, undefined, FAST);
  const all = Array.from({ length: 6 }, (_, i) => new Guest(table, `p${i}`, !i));
  table.begin();
  const g = all[4], seat = g.scene.me;
  call(g, '小丁');
  for (const x of all.slice(1)) x.say(null);
  table.anew();
  const other = new Guest(table, 'p4', false, 'somebody-else-0001');
  expect(other.scene.me).not.toBe(seat);
  const back = new Guest(table, '小丁', false, 'another-key-00001');
  expect(back.scene.me).toBe(seat);
  table.close();
});

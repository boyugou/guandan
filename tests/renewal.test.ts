import { expect, test } from 'vitest';
import { Door } from '../src/net/link';
import type { Ask, Lan, Tell } from '../src/table/protocol';
import { SETTINGS } from '../src/table/settings';
import { Table } from '../src/table/table';
import { engine, FAST, Guest, quick } from './kit';

/** A way in whose lines the test holds. None of them closes because it was told to. */
function way(link: string) {
  const heard = new Map<number, Tell[]>(), dropped: number[] = [];
  const lan: Lan = { open: async () => ({ links: [link] }), close() {}, send: (id, text) => void heard.get(id)?.push(JSON.parse(text)), drop: (id) => void dropped.push(id), onguest() {}, onlinks() {} };
  const say = (id: number, ask: Ask) => lan.onguest(id, 'text', JSON.stringify(ask));
  return {
    lan, heard, dropped, say,
    come(id: number, name?: string) {
      heard.set(id, []);
      lan.onguest(id, 'open');
      if (name) say(id, { do: 'hello', v: 1, key: `${link.slice(-3)}${id}0123456789abcdef`, name, face: 0, seats: 6 });
    },
    last: (id: number) => heard.get(id)!.at(-1)!,
    seat: (id: number) => heard.get(id)!.flatMap((t) => (t.at === 'scene' ? [t.scene.me] : [])).at(-1),
  };
}

for (const people of [4, 6] as const) test(`another link at a full table of ${people}: who sits or waits is told of it, and nobody else; everybody finds their own seat`, async () => {
  const table = new Table(engine, quick, { ...SETTINGS, rules: { ...SETTINGS.rules, people } }, undefined, FAST);
  new Guest(table, '阿庄', true);
  const old = way('https://example.org/#r=old'), next = way('https://example.org/#r=next');
  const door = await Door.open(old.lan, () => table);
  const names = ['小丁', '小满', '小周', '小李', '小王'].slice(0, people - 1);
  old.come(50, '小赵');
  const sent = old.seat(50) as 1;
  table.dismiss(sent);
  expect(old.last(50)).toMatchObject({ at: 'no', by: 'host' });
  names.forEach((name, i) => old.come(i, name));
  old.come(60, '小陈');
  expect(old.last(60)).toEqual({ at: 'no', why: 'full' });
  old.come(70);
  const seats = names.map((_, i) => old.seat(i));
  expect(new Set(seats).size).toBe(people - 1);
  await door.also(next.lan);
  for (const id of [50, 70]) old.heard.get(id)!.length = 0;
  door.leadTo(old.lan, door.linkOf(next.lan));
  table.shutOut([]);
  table.anew();
  for (const id of [...names.keys(), 60]) expect(old.last(id)).toEqual({ at: 'no', why: 'closed', by: 'link', to: 'next' });
  // whoever was sent away and holds the line, or never said who they are, hears nothing of it
  expect([old.heard.get(50), old.heard.get(70), old.dropped.sort()]).toEqual([[], [], [50, 70]]);
  // the one from the queue is the first to arrive, and the others in another order than before
  next.come(60, '小陈');
  expect(next.last(60)).toMatchObject({ at: 'no', why: 'full' });
  for (const i of [...names.keys()].reverse()) next.come(i, names[i]);
  expect(names.map((_, i) => next.seat(i))).toEqual(seats);
  door.close();
  table.close();
});

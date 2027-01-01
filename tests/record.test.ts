import { afterEach, expect, test } from 'vitest';
import { Phase } from '../src/engine/engine';
import { blank, reads, written, type Book } from '../src/record';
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
  guests.forEach((g, i) => {
    let done = -1;
    g.on = () => {
      const { look, me, turn, ready } = g.scene;
      // every scene comes, also those after the end of a round
      books[i] = written(books[i], g.scene, 1000);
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
  expect(written(a, JSON.parse(JSON.stringify(seen.at(-1))), 2000)).toBe(a);
  // a robot has played it to its end
  const auto = structuredClone(JSON.parse(JSON.stringify(seen[0]))) as Scene;
  (auto.seats[0] as { auto: boolean }).auto = true;
  expect(written(blank(), auto, 1).rounds).toEqual([0, 0]);
  expect(reads(JSON.parse(JSON.stringify(a)))).toEqual(a);
  for (const bad of [null, {}, { ...a, rounds: 'x' }, { ...a, people: [{}] }]) expect(reads(bad as Book)).toEqual(blank());
}, 90_000);

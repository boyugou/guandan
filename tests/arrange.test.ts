// One's own hand: whatever way it is arranged, moved about or laid out, every card is there exactly once.
import { expect, test } from 'vitest';
import { Kind, Taste } from '../src/engine/engine';
import { aim, arrange, cardOf, join, layColumns, layRows, move, TALL, WAYS, without, type Column, type Habits, type Id } from '../src/ui/arrange';
import { engine } from './kit';

let seed = 7;
const below = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
const deal = (n: number): Id[] => {
  const all = Array.from({ length: 108 }, (_, i) => i);
  for (let i = all.length - 1; i > 0; i--) {
    const j = below(i + 1);
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all.slice(0, n);
};
const USUAL: Habits = { arrange: 'rank', taste: Taste.Even, rising: false, levels: 'strength', front: 'left' };
const every: Habits[] = WAYS.flatMap((way) => ([0, 1, 2, 3, 4] as Taste[]).filter((taste) => way === 'type' || !taste).flatMap((taste) =>
  [false, true].flatMap((rising) => (['strength', 'place', 'apart'] as const).flatMap((levels) => (['left', 'right'] as const).map((front) => ({ arrange: way, taste, rising, levels, front }))))));
const sorted = (ids: Id[]) => [...ids].sort((a, b) => a - b);
const all = (cols: Column[]) => sorted(cols.flatMap((c) => c.ids));
const ranks = (c: Column) => c.ids.map((id) => cardOf(id) >> 2);

test('every card is there once in every way, for many hands and all levels', () => {
  for (let n = 0; n < 130; n++) {
    const ids = deal(n % 4 === 1 ? 28 : n % 4 ? 27 : 1 + below(26));
    const level = n % 13;
    const own = ids.length > 9 && n % 3 === 0 ? [ids.slice(0, 2), ids.slice(4, 9)] : [];
    for (const habits of every) {
      const cols = arrange(ids, own, level, habits, engine);
      expect(all(cols)).toEqual(sorted(ids));
      expect(cols.filter((c) => c.own).map((c) => sorted(c.ids)).sort()).toEqual(own.map(sorted).sort());
      if (habits.arrange === 'type') for (const c of cols) if (!c.own) expect(engine.read(c.ids.map(cardOf), level, null).length).toBeGreaterThan(0);
    }
  }
});

test('the usual way: from the strongest at the left, equal ranks together', () => {
  for (let n = 0; n < 50; n++) {
    const cols = arrange(deal(27), [], n % 13, USUAL, engine);
    const keys = cols.map((c) => {
      const all = new Set(c.ids.map((id) => engine.read([cardOf(id)], n % 13, null)[0].key));
      expect(all.size).toBe(1);
      return [...all][0];
    });
    expect(keys).toEqual([...keys].sort((a, b) => b - a));
    const mirrored = arrange(cols.flatMap((c) => c.ids), [], n % 13, { ...USUAL, rising: true }, engine);
    expect(mirrored.map((c) => sorted(c.ids))).toEqual([...cols].reverse().map((c) => sorted(c.ids)));
  }
});

test('bombs and groups stand where one wants them, level cards too', () => {
  const id = (rank: number, suit: number, second = 0) => (rank * 4 + suit) * 2 + second;
  // four nines, 5 6 7 8 10 of spades, a level card, the wild card, jokers; the level is the 3
  const ids = [id(7, 0), id(7, 1), id(7, 2), id(7, 3), id(3, 0), id(4, 0), id(5, 0), id(6, 0), id(8, 0), id(1, 0), id(1, 1), 104, 106];
  const type = { ...USUAL, arrange: 'type' as const, taste: Taste.Bombs };
  const bomb = (c: Column) => engine.read(c.ids.map(cardOf), 1, null).some((m) => m.kind === Kind.Bomb || m.kind === Kind.StraightFlush);
  expect(bomb(arrange(ids, [], 1, type, engine)[0])).toBe(true);
  expect(bomb(arrange(ids, [], 1, { ...type, front: 'right' }, engine).at(-1)!)).toBe(true);
  const own = [[id(3, 0), id(1, 0)]];
  expect(arrange(ids, own, 1, USUAL, engine)[0].own).toBe(true);
  expect(arrange(ids, own, 1, { ...USUAL, front: 'right' }, engine).at(-1)!.own).toBe(true);
  expect(ranks(arrange(ids, [], 1, { ...USUAL, levels: 'place' }, engine).at(-1)!)).toEqual([1, 1]);
  expect(arrange(ids, [], 1, { ...USUAL, levels: 'apart' }, engine)[0].ids).toEqual([id(1, 1)]);
  const suits = arrange(ids, [], 1, { ...USUAL, arrange: 'suit' }, engine);
  expect(suits[0].ids).toEqual([106, 104, id(1, 1)]);
  expect(ranks(suits[1])).toEqual([8, 7, 6, 5, 4, 3, 1]);
  expect(suits[1].ids.every((x) => (cardOf(x) & 3) === 0)).toBe(true);
});

test('moved by hand, played from and given to, nothing is lost', () => {
  for (let n = 0; n < 400; n++) {
    const level = n % 13;
    const key = (c: number) => engine.read([c], level, null)[0].key;
    let ids = deal(28);
    const late = ids.pop()!;
    let cols = arrange(ids, [], level, every[n % every.length], engine);
    for (let i = 0; i < 8; i++) {
      const moved = ids.filter(() => below(7) === 0);
      if (!moved.length) continue;
      const left = without(cols, moved);
      const at = below(left.length + 1);
      const into = below(2) === 0 && at < left.length;
      const next = move(cols, moved, at, into);
      expect(all(next)).toEqual(sorted(ids));
      if (into) expect(next[at].ids).toEqual(expect.arrayContaining([...moved, ...left[at].ids]));
      cols = next;
      const played = ids.filter(() => below(11) === 0);
      ids = ids.filter((id) => !played.includes(id));
      cols = without(cols, played);
      expect(all(cols)).toEqual(sorted(ids));
    }
    expect(all(join(cols, [late], key))).toEqual(sorted([...ids, late]));
  }
  // a card that comes finds its rank
  const cols = arrange([0, 1, 8, 16, 24], [], 12, USUAL, engine);
  expect(join(cols, [10], (c) => engine.read([c], 12, null)[0].key).map((c) => c.ids.length)).toEqual([1, 1, 2, 2]);
  expect(join(cols, [32], (c) => engine.read([c], 12, null)[0].key)[0].ids).toEqual([32]);
});

test('in every layout every card has its place, in order, and none is out of the room', () => {
  for (let n = 0; n < 200; n++) {
    const ids = deal(1 + (n % 27));
    const cols = arrange(ids, [], n % 13, every[(n * 7) % every.length], engine);
    const room = 400;
    for (const laid of [
      layColumns(cols, { room, most: 60, strip: 20, gap: n % 3 }),
      ...([undefined, 1, 2] as const).map((rows) => layRows(cols, { room, most: 40, least: 20, gap: () => 2, rows })),
    ]) {
      expect(sorted(laid.parts.flatMap((p) => p.cards.map((c) => c.id)))).toEqual(sorted(ids));
      expect(laid.tall).toBeLessThanOrEqual(TALL + 1);
      for (const p of laid.parts) {
        for (const c of p.cards) expect(Math.abs(c.x)).toBeLessThanOrEqual(room / 2 + 1);
        for (const [i, c] of p.cards.slice(1).entries()) expect(c.x > p.cards[i].x || c.y < p.cards[i].y).toBe(true);
      }
      const spots = laid.parts.flatMap((p) => p.cards.map((c) => `${p.row} ${c.x.toFixed(3)} ${c.y}`));
      expect(new Set(spots).size).toBe(ids.length);
      // wherever the finger lets go, it is a place
      for (let x = -260; x <= 260; x += 13) for (let row = 0; row < laid.rows; row++) {
        const { at, into } = aim(laid, x, row, 60);
        expect(at).toBeGreaterThanOrEqual(0);
        expect(at).toBeLessThanOrEqual(into ? cols.length - 1 : cols.length);
      }
    }
  }
});

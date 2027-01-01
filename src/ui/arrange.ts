// How one's own cards stand: which belong together, in which order, and where each of them is. Nothing here knows the
// page or the stage. What a combination is, and how strong a rank is, is asked from the engine.

import { Kind, type Card, type Engine, type Move, type Taste } from '../engine/engine';

/** A card of the two decks: type × 2, and one more for the second of a kind. */
export type Id = number;
export const cardOf = (id: Id): Card => id >> 1;

export interface Column { ids: Id[]; /** put together by the player */ own: boolean; /** a combination, chosen as a whole */ whole: boolean }

export type Way = 'rank' | 'type' | 'suit';
export const WAYS: Way[] = ['rank', 'type', 'suit'];
/** What somebody is used to. */
export interface Habits {
  arrange: Way;
  /** Of the combinations: which ones. */
  taste: Taste;
  /** Low cards at the left. */
  rising: boolean;
  /** Level cards: by their strength, at the place of their rank, or by strength with the wild cards apart. */
  levels: 'strength' | 'place' | 'apart';
  /** Where bombs and what one has put together stand. */
  front: 'left' | 'right';
}

const rankOf = (c: Card) => (c < 52 ? c >> 2 : c - 39);

/** The cards of a combination the way one reads them: what counts first, from high to low, wild cards last. */
function reading(m: Move, level: number): Card[] {
  const wild = level * 4 + 1;
  const low = [Kind.Straight, Kind.StraightFlush, Kind.Tube, Kind.Plate].includes(m.kind) && m.key === 0;
  const rank = (c: Card) => (low && c >> 2 === 12 ? -1 : rankOf(c));
  const n = (c: Card) => m.cards.filter((x) => x >> 2 === c >> 2 && x !== wild).length;
  return [...m.cards].sort((a, b) => +(a === wild) - +(b === wild) || (m.kind === Kind.FullHouse ? n(b) - n(a) : 0) || rank(b) - rank(a) || a - b);
}

/** Every card once, in columns from left to right. */
export function arrange(ids: Id[], own: Id[][], level: number, habits: Habits, engine: Engine): Column[] {
  const { arrange: way, rising, levels, front } = habits;
  const strength = new Map<Card, number>();
  const strong = (id: Id) => {
    const c = cardOf(id);
    if (!strength.has(c)) strength.set(c, engine.read([c], level, null)[0].key);
    return strength.get(c)!;
  };
  const wild = (id: Id) => cardOf(id) === level * 4 + 1;
  const byStrength = (a: Id, b: Id) => strong(b) - strong(a) || (cardOf(a) & 3) - (cardOf(b) & 3) || a - b;
  const byRank = (a: Id, b: Id) => rankOf(cardOf(b)) - rankOf(cardOf(a)) || a - b;
  /** The cards of a combination, as cards of this hand. */
  const these = (cards: Card[], pool: Id[]) => cards.map((c) => pool.splice(pool.findIndex((id) => cardOf(id) === c), 1)[0]);
  const held = new Set(own.flat());
  const rest = ids.filter((id) => !held.has(id));
  const mine = own.map((g) => {
    const [m] = engine.read(g.map(cardOf), level, null);
    return { ids: m ? these(reading(m, level), [...g]) : [...g].sort(byStrength), own: true, whole: true };
  });
  const bombs: Column[] = [];
  let others: Column[] = [];
  const gather = (from: Id[], key: (id: Id) => number) => {
    const by = new Map<number, Id[]>();
    for (const id of from) by.set(key(id), [...(by.get(key(id)) ?? []), id]);
    return [...by.values()].map((g) => ({ ids: g, own: false, whole: false }));
  };
  if (way === 'type') {
    const pool = [...rest];
    for (const m of engine.sort(rest.map(cardOf), level, habits.taste)) {
      const bomb = m.kind === Kind.Bomb || m.kind === Kind.StraightFlush || m.kind === Kind.JokerBomb;
      (bomb ? bombs : others).push({ ids: these(reading(m, level), pool), own: false, whole: true });
    }
  } else if (way === 'suit') {
    // in a straight flush a level card has the place of its rank, so it has it here; what has no suit stands before them
    const apart = (id: Id) => cardOf(id) >= 52 || (levels !== 'place' && wild(id));
    others = [...gather(rest.filter(apart).sort(byStrength), () => 0), ...gather(rest.filter((id) => !apart(id)).sort((a, b) => (cardOf(a) & 3) - (cardOf(b) & 3) || byRank(a, b)), (id) => cardOf(id) & 3)];
  } else {
    const apart = (id: Id) => levels === 'apart' && wild(id);
    const key = levels === 'place' ? (id: Id) => rankOf(cardOf(id)) : strong;
    others = [...gather(rest.filter(apart), () => 0), ...gather(rest.filter((id) => !apart(id)).sort(levels === 'place' ? byRank : byStrength), key)];
  }
  const turn = (list: Column[]) => list.reverse().map((c) => ({ ...c, ids: [...c.ids].reverse() }));
  // suits keep their order, it says nothing about high and low
  if (rising) others = way === 'suit' ? others.map((c) => ({ ...c, ids: [...c.ids].reverse() })) : turn(others);
  const first = [...mine, ...bombs].map((c) => (rising ? { ...c, ids: [...c.ids].reverse() } : c));
  return front === 'left' ? [...first, ...others] : [...others, ...first.reverse()];
}

// ---- by hand ----

/** Takes cards out. What is left of a combination is none any more, unless the player has put it together. */
export const without = (cols: Column[], ids: Id[]): Column[] =>
  cols.map((c) => {
    const left = c.ids.filter((id) => !ids.includes(id));
    return left.length === c.ids.length ? c : { ...c, ids: left, whole: c.own && left.length > 1, own: c.own && left.length > 1 };
  }).filter((c) => c.ids.length);

/** Puts cards to another place: before column `at` of those that are left without them, or, `into`, together with it. */
export function move(cols: Column[], ids: Id[], at: number, into: boolean): Column[] {
  const left = without(cols, ids);
  if (into && left[at]) return left.map((c, i) => (i === at ? { ids: [...c.ids, ...ids], own: true, whole: true } : c));
  const was = cols.find((c) => c.ids.length === ids.length && ids.every((id) => c.ids.includes(id)));
  const many = ids.length > 1;
  return [...left.slice(0, at), was ?? { ids, own: many, whole: many }, ...left.slice(at)];
}

/** Cards that have come meanwhile find their place among those that stay where they are. */
export function join(cols: Column[], fresh: Id[], strong: (c: Card) => number): Column[] {
  let next = cols;
  const free = (c: Column) => !c.whole || (c.ids.length === 1 && !c.own);
  for (const id of fresh) {
    const k = strong(cardOf(id));
    const same = next.findIndex((c) => free(c) && c.ids.every((x) => strong(cardOf(x)) === k));
    if (same >= 0) next = next.map((c, i) => (i === same ? { ...c, ids: [...c.ids, id] } : c));
    else {
      const loose = next.map((c, i) => [c, i] as const).filter(([c]) => free(c));
      const rising = loose.length > 1 && strong(cardOf(loose[0][0].ids[0])) < strong(cardOf(loose.at(-1)![0].ids[0]));
      const before = loose.find(([c]) => (strong(cardOf(c.ids[0])) > k) === rising)?.[1] ?? next.length;
      next = [...next.slice(0, before), { ids: [id], own: false, whole: false }, ...next.slice(before)];
    }
  }
  return next;
}

// ---- where they are ----

export type Shape = 'auto' | 'fan' | 'rows' | 'columns';
export type Gap = 0 | 1 | 2;
/** Cards of one column that lie side by side or one above the other. */
export interface Part {
  col: number;
  /** 0 is the nearest row. */
  row: number;
  /** The middle of each card, from the middle of the hand, and how far it is above the lowest of its row. In the order in which they lie, the uppermost last. */
  cards: { id: Id; x: number; y: number }[];
}
export interface Laid { parts: Part[]; /** how far the cards of a row are from one another */ step: number; rows: number; /** the most cards one above the other */ tall: number }

/** What is seen of a 10 has to be wider. */
export const broad = (id: Id) => (id >> 3 === 8 ? 1.22 : 1);

/** Side by side: in one row, or in two where less than `least` of a card would be seen. */
export function layRows(cols: Column[], o: { room: number; most: number; least: number; gap: (a: Column, b: Column) => number; rows?: 1 | 2 }): Laid {
  const count = (row: Column[]) => row.reduce((n, c) => n + c.ids.reduce((m, id) => m + broad(id), 0), 0);
  const gaps = (row: Column[]) => row.slice(1).reduce((n, c, i) => n + o.gap(row[i], c), 0);
  const fit = (row: Column[]) => Math.min(o.most, (o.room - gaps(row)) / Math.max(1, count(row) - 1));
  let rows = [cols];
  if (cols.length > 1 && (o.rows === 2 || (o.rows !== 1 && fit(cols) < o.least))) {
    // where the longer of the two is the shortest
    let best = 1;
    const worse = (at: number) => Math.max(count(cols.slice(0, at)), count(cols.slice(at)));
    for (let at = 2; at < cols.length; at++) if (worse(at) < worse(best)) best = at;
    rows = [cols.slice(0, best), cols.slice(best)];
  }
  const parts: Part[] = [];
  const steps = rows.map(fit);
  let col = 0;
  rows.forEach((row, r) => {
    const step = steps[r];
    const last = row.at(-1)?.ids.at(-1);
    let x = -(step * (count(row) - (last === undefined ? 0 : broad(last))) + gaps(row)) / 2;
    row.forEach((c, i) => {
      if (i) x += o.gap(row[i - 1], c);
      parts.push({ col: col++, row: rows.length - 1 - r, cards: c.ids.map((id) => {
        const at = { id, x, y: 0 };
        x += step * broad(id);
        return at;
      }) });
    });
  });
  return { parts, step: Math.min(...steps), rows: rows.length, tall: 1 };
}

/** No more than this many stand one above the other; more take a second place beside it. Of a combination one more, for that is five cards as a rule. */
export const TALL = 4;
const stacks = (c: Column) => {
  const [p, q, r, s] = c.ids.map((id) => id >> 3);
  // three pairs are three places, and two triples two
  const each = c.ids.length === 6 && p === q && r === s && q !== r ? 2 : Math.ceil(c.ids.length / Math.ceil(c.ids.length / (TALL + +c.whole)));
  return Array.from({ length: Math.ceil(c.ids.length / each) }, (_, i) => c.ids.slice(i * each, (i + 1) * each));
};
export const tallest = (cols: Column[]) => Math.max(1, ...cols.flatMap((c) => stacks(c).map((s) => s.length)));
export const places = (cols: Column[]) => cols.reduce((n, c) => n + stacks(c).length, 0);

/** One above the other. `gap` is taken from the distance between two places where there is no room for it. */
export function layColumns(cols: Column[], o: { room: number; most: number; strip: number; gap: number }): Laid {
  const n = places(cols);
  const step = Math.min(o.most, (o.room - o.gap * (cols.length - 1)) / Math.max(1, n - 1));
  let x = -(step * (n - 1) + o.gap * (cols.length - 1)) / 2;
  const parts: Part[] = [];
  cols.forEach((c, col) => {
    for (const ids of stacks(c)) {
      parts.push({ col, row: 0, cards: ids.map((id, i) => ({ id, x, y: (ids.length - 1 - i) * o.strip })) });
      x += step;
    }
    x += o.gap;
  });
  return { parts, step, rows: 1, tall: tallest(cols) };
}

/** Where what is carried would go, if it is let go at `x`: see `move`. `width` is that of a card. */
export function aim(laid: Laid, x: number, row: number, width: number): { at: number; into: boolean } {
  const from = new Map<number, number>();
  for (const p of laid.parts) if (p.row === row && !from.has(p.col)) from.set(p.col, p.cards[0].x - width / 2);
  const cols = [...from];
  if (!cols.length) return { at: 0, into: false };
  const end = Math.max(...laid.parts.filter((p) => p.row === row).flatMap((p) => p.cards.map((c) => c.x))) + width / 2;
  for (const [i, [col, left]] of cols.entries()) {
    const right = cols[i + 1]?.[1] ?? end;
    if (x >= right && i < cols.length - 1) continue;
    // the last one is seen whole: only its edge is for what goes behind it
    const share = (x - left) / (right - left);
    return share < 0.27 ? { at: col, into: false } : share > 0.73 ? { at: col + 1, into: false } : { at: col, into: true };
  }
  return { at: cols.at(-1)![0] + 1, into: false };
}

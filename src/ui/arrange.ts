// How one's own cards stand: which belong together, in which order, and where each of them is. Nothing here knows the
// page or the stage. What a combination is, and how strong a rank is, is asked from the engine.

import { Kind, type Card, type Engine, type Move, type Taste } from '../engine/engine';

/** One of the cards, also where there are equal ones: type × 2, one more for the second, and behind all these the third, which only six at once have. */
export type Id = number;
const THIRD = 108;
export const cardOf = (id: Id): Card => (id < THIRD ? id >> 1 : id - THIRD);
/** The first, second or third of a kind. */
export const idOf = (c: Card, copy: number): Id => (copy < 2 ? c * 2 + copy : THIRD + c);
/** From the 2, which is 0, to the ace; both jokers have 13. */
export const rankOfId = (id: Id) => cardOf(id) >> 2;

export interface Column { ids: Id[]; /** put together by the player */ own: boolean; /** a combination, chosen as a whole */ whole: boolean; /** of a tube or a plate: how many cards are one rank */ each?: number }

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
const strengthTables = new WeakMap<Pick<Engine, 'read'>, Map<number, Uint8Array>>();
/** Single-card strength table `0..53` at `level`, asked once per `(engine, level)` and reused across arrangements. */
export function strengthsOf(engine: Pick<Engine, 'read'>, level: number): Uint8Array {
  let byLevel = strengthTables.get(engine);
  if (!byLevel) strengthTables.set(engine, (byLevel = new Map()));
  let table = byLevel.get(level);
  if (!table) {
    table = new Uint8Array(54);
    for (let c = 0; c < 54; c++) table[c] = engine.read([c], level, null)[0].key;
    byLevel.set(level, table);
  }
  return table;
}

const ROWS: Partial<Record<Kind, [width: number, each: number]>> = { [Kind.Straight]: [5, 1], [Kind.StraightFlush]: [5, 1], [Kind.Tube]: [3, 2], [Kind.Plate]: [2, 3] };
/** The rank of each place in a combination where that is not one and the same, as one reads it. */
function slots(m: Move, level: number): number[] | null {
  const row = ROWS[m.kind];
  if (row) return Array.from({ length: row[0] * row[1] }, (_, i) => (m.key + row[0] - 1 - Math.floor(i / row[1]) + 12) % 13);
  if (m.kind !== Kind.FullHouse) return null;
  const three = m.key === 13 ? level : m.key;
  const two = m.cards.find((c) => c !== level * 4 + 1 && rankOf(c) !== three);
  return [three, three, three, ...Array<number>(2).fill(two === undefined ? level : rankOf(two))];
}
/** The cards of a combination the way one reads them: what counts first, from high to low, wild cards where they are needed. */
function reading(m: Move, level: number): Card[] {
  const wild = level * 4 + 1;
  const places = slots(m, level);
  if (places) {
    const left = [...m.cards].sort((a, b) => a - b);
    const next = (is: (c: Card) => boolean) => { const at = left.findIndex(is); return at < 0 ? undefined : left.splice(at, 1)[0]; };
    const found = places.map((r) => next((c) => c !== wild && rankOf(c) === r));
    const all = found.map((c) => c ?? next((x) => x === wild));
    if (all.every((c) => c !== undefined)) return all as Card[];
  }
  const low = [Kind.Straight, Kind.StraightFlush, Kind.Tube, Kind.Plate].includes(m.kind) && m.key === 0;
  const rank = (c: Card) => (low && c >> 2 === 12 ? -1 : rankOf(c));
  const n = (c: Card) => m.cards.filter((x) => x >> 2 === c >> 2 && x !== wild).length;
  return [...m.cards].sort((a, b) => +(a === wild) - +(b === wild) || (m.kind === Kind.FullHouse ? n(b) - n(a) : 0) || rank(b) - rank(a) || a - b);
}

/** Every card once, in columns from left to right. */
export function arrange(ids: Id[], own: Id[][], level: number, habits: Habits, engine: Pick<Engine, 'read' | 'sort'>): Column[] {
  const { arrange: way, rising, levels, front } = habits;
  const table = strengthsOf(engine, level);
  const strong = (id: Id) => table[cardOf(id)];
  const wild = (id: Id) => cardOf(id) === level * 4 + 1;
  const byStrength = (a: Id, b: Id) => strong(b) - strong(a) || (cardOf(a) & 3) - (cardOf(b) & 3) || cardOf(a) - cardOf(b) || a - b;
  const byRank = (a: Id, b: Id) => rankOf(cardOf(b)) - rankOf(cardOf(a)) || cardOf(a) - cardOf(b) || a - b;
  /** The cards of a combination, as cards of this hand. */
  const these = (cards: Card[], pool: Id[]) => cards.map((c) => pool.splice(pool.findIndex((id) => cardOf(id) === c), 1)[0]);
  const each = (m: Move) => (m.kind === Kind.Tube || m.kind === Kind.Plate ? { each: ROWS[m.kind]![1] } : {});
  const held = new Set(own.flat());
  const rest = ids.filter((id) => !held.has(id));
  const mine = own.map((g) => {
    const [m] = engine.read(g.map(cardOf), level, null);
    return { ids: m ? these(reading(m, level), [...g]) : [...g].sort(byStrength), own: true, whole: true, ...(m && each(m)) };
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
    // the kinds from the largest to the single cards, which stand at the other end than the bombs
    const kinds = new Map<Kind, Column[]>();
    for (const m of engine.sort(rest.map(cardOf), level, habits.taste)) {
      const bomb = m.kind === Kind.Bomb || m.kind === Kind.StraightFlush || m.kind === Kind.JokerBomb;
      const c = { ids: these(reading(m, level), pool), own: false, whole: true, ...each(m) };
      if (bomb) bombs.push(c);
      else kinds.set(m.kind, [...(kinds.get(m.kind) ?? []), c]);
    }
    const all = [...kinds.values()].map((g) => (rising ? g.reverse().map((c) => ({ ...c, ids: [...c.ids].reverse() })) : g));
    others = (front === 'left' ? all : all.reverse()).flat();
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
  if (rising && way !== 'type') others = way === 'suit' ? others.map((c) => ({ ...c, ids: [...c.ids].reverse() })) : turn(others);
  const first = [...mine, ...bombs].map((c) => (rising ? { ...c, ids: [...c.ids].reverse() } : c));
  return front === 'left' ? [...first, ...others] : [...others, ...first.reverse()];
}

/** Cards that are in no combination: they stand together. */
const loose = (c: Column) => !c.whole || (c.ids.length === 1 && !c.own);
/** Where one play ends and the next begins, or what is in none. */
export const parted = (a: Column, b: Column) => !(loose(a) && loose(b));
/** What belongs together in the hand, from column `from` to column `to`. */
export interface Zone { from: number; to: number; /** the play that it is, or a single card for all single ones; null where there is nothing to say */ move: Move | null; /** the ranks for which wild cards stand where that is not the rank of the others */ stands: [Id, number][] }
export function zones(cols: Column[], level: number, engine: Pick<Engine, 'read'>): Zone[] {
  const out: Zone[] = [];
  cols.forEach((c, i) => {
    if (i && !parted(cols[i - 1], c)) return void (out[out.length - 1].to = i);
    const zone: Zone = { from: i, to: i, move: null, stands: [] };
    out.push(zone);
    if (!c.whole) return;
    const cards = c.ids.map(cardOf);
    // of two readings the stronger one in whose order the cards stand: a straight flush with a wild card is a straight too
    const same = (m: Move, ids: Card[]) => reading(m, level).every((x, n) => x === ids[n]);
    const all = engine.read(cards, level, null).sort((a, b) => +BOMBS.includes(b.kind) - +BOMBS.includes(a.kind) || b.key - a.key);
    const up = [...cards].reverse();
    zone.move = all.find((m) => same(m, cards) || same(m, up)) ?? all[0] ?? null;
    const places = zone.move && slots(zone.move, level);
    if (!places) return;
    const ids = same(zone.move!, cards) ? c.ids : same(zone.move!, up) ? [...c.ids].reverse() : [];
    zone.stands = ids.flatMap((id, n): [Id, number][] => (cardOf(id) === level * 4 + 1 && places[n] !== level ? [[id, places[n]]] : []));
  });
  return out;
}

// ---- by hand ----

/** Takes cards out. What is left of a combination is none any more, unless the player has put it together. */
export const without = (cols: Column[], ids: Id[]): Column[] =>
  cols.map((c) => {
    const left = c.ids.filter((id) => !ids.includes(id));
    return left.length === c.ids.length ? c : { ids: left, whole: c.own && left.length > 1, own: c.own && left.length > 1 };
  }).filter((c) => c.ids.length);

/** Puts cards to another place: before column `at` of those that are left without them, or, `into`, together with it. */
export function move(cols: Column[], ids: Id[], at: number, into: boolean): Column[] {
  const left = without(cols, ids);
  if (into && left[at]) return left.map((c, i) => (i === at ? { ids: [...c.ids, ...ids], own: true, whole: true } : c));
  const was = cols.find((c) => c.ids.length === ids.length && ids.every((id) => c.ids.includes(id)));
  const many = ids.length > 1;
  return [...left.slice(0, at), was ?? { ids, own: many, whole: many }, ...left.slice(at)];
}

/** After cards were taken out of a group: what is left is still one if it can be played, or if it never could and was only kept together. */
export const settle = (before: Column[], after: Column[], plays: (ids: Id[]) => boolean): Column[] =>
  after.map((c) => {
    const was = before.find((b) => b.whole && b.ids.length > c.ids.length && c.ids.every((id) => b.ids.includes(id)));
    if (!was) return c;
    const whole = c.ids.length > 1 && (plays(c.ids) || (was.own && !plays(was.ids)));
    return { ...c, whole, own: was.own && whole };
  });

/** Of cards that a finger went over, rank by rank: the straight or tube that one means by it, where not all together are a play. */
export function meant(ids: Id[], plays: (ids: Id[]) => boolean): Id[] {
  if (ids.length < 6 || ids.some((id) => cardOf(id) >= 52) || plays(ids)) return ids;
  const by = [...new Set(ids.map((id) => rankOfId(id)))].map((r) => ids.filter((id) => rankOfId(id) === r));
  const each = by.length === 5 ? 1 : by.length === 3 ? 2 : 0;
  // a bomb among them is more than a part of something
  if (!each || by.some((g) => g.length < each || g.length > 3)) return ids;
  const suits = each === 1 ? [0, 1, 2, 3].map((s) => by.map((g) => g.find((id) => (cardOf(id) & 3) === s))).filter((f): f is Id[] => f.every((id) => id !== undefined)) : [];
  return [...suits, by.flatMap((g) => g.slice(0, each))].find(plays) ?? ids;
}

/** Cards by what they count as: a rank, a joker, or the wild card. */
const WILD = 100;
const tally = (cards: Card[], level: number) => cards.reduce((n, c) => {
  const k = c === level * 4 + 1 ? WILD : c < 52 ? c >> 2 : c;
  return n.set(k, (n.get(k) ?? 0) + 1);
}, new Map<number, number>());
const BOMBS = [Kind.Bomb, Kind.StraightFlush, Kind.JokerBomb];
/** The plays of which these cards can be a part. */
function around(cards: Card[], level: number, answers: Move[]): Move[] {
  const has = [...tally(cards, level)];
  return answers.filter((m) => {
    if (m.cards.length < cards.length) return false;
    if (m.kind === Kind.StraightFlush) return new Set(cards).size === cards.length && cards.every((c) => m.cards.includes(c));
    const n = tally(m.cards, level);
    return has.every(([k, x]) => (n.get(k) ?? 0) >= x);
  });
}

/**
 * What goes without saying: cards that are in every play which contains the chosen ones. On top of a pair one card brings
 * the other, on top of a straight its two ends bring the middle, and a lead of three with two needs one of the two. Bombs
 * count like everything else: nothing that came along has to be put back. `answers` has each play with as few wild cards
 * as it takes, so nothing is certain once somebody has chosen one.
 */
export function certain(chosen: Id[], hand: Id[], level: number, answers: Move[], avoid: ReadonlySet<Id>): Id[] {
  if (chosen.some((id) => cardOf(id) === level * 4 + 1)) return [];
  const all = around(chosen.map(cardOf), level, answers);
  if (!all.length || all.some((m) => m.cards.length === chosen.length)) return [];
  const flushes = all.filter((m) => m.kind === Kind.StraightFlush);
  // a card that could be in a straight flush stays for it, if another one will do
  const suited = new Set(answers.filter((m) => m.kind === Kind.StraightFlush && !m.cards.includes(level * 4 + 1)).flatMap((m) => m.cards));
  const dear = (id: Id) => +avoid.has(id) * 2 + +suited.has(cardOf(id));
  const free = hand.filter((id) => !chosen.includes(id)).sort((a, b) => dear(a) - dear(b));
  const has = tally(chosen.map(cardOf), level);
  const counts = all.map((m) => tally(m.cards, level));
  const taken: Id[] = [];
  for (const [k] of counts[0]) {
    const n = Math.min(...counts.map((x) => x.get(k) ?? 0)) - (has.get(k) ?? 0);
    if (n <= 0) continue;
    const these = free.filter((id) => tally([cardOf(id)], level).has(k));
    // in a straight flush it is this very card: where that is not certain, nothing is said
    const fit = flushes.length ? these.filter((id) => k === WILD || flushes.every((m) => m.cards.includes(cardOf(id)))) : these;
    if (flushes.length && flushes.length < all.length && fit.length < these.length) continue;
    taken.push(...fit.slice(0, n));
  }
  return taken;
}

/**
 * What could be played, the cheapest first: whole combinations of the hand as it falls into them, low before high, then
 * what takes some apart, and bombs last, the smallest first. For a table at which nobody thinks of something better.
 */
export function hints(hand: Card[], level: number, last: Move | null, engine: Pick<Engine, 'answers' | 'sort'>): Move[] {
  const groups = engine.sort(hand, level);
  if (!last) groups.sort((a, b) => +BOMBS.includes(a.kind) - +BOMBS.includes(b.kind) || a.key - b.key);
  const held = groups.map((m) => ({ n: tally(m.cards, level), size: m.cards.length, bomb: BOMBS.includes(m.kind) })).sort((a, b) => b.size - a.size);
  const cost = (m: Move) => {
    const left = tally(m.cards, level);
    // groups that go as a whole cost nothing
    for (const g of held) if ([...g.n].every(([k, x]) => (left.get(k) ?? 0) >= x)) for (const [k, x] of g.n) left.set(k, left.get(k)! - x);
    const loose = [...left].reduce((n, [, x]) => n + x, 0);
    const apart = held.some((g) => g.bomb && [...g.n].some(([k]) => (left.get(k) ?? 0) > 0));
    const bomb = m.kind === Kind.JokerBomb ? 20 : m.kind === Kind.StraightFlush ? 5.5 : BOMBS.includes(m.kind) ? m.cards.length : 0;
    return bomb * 1000 + +apart * 500 + loose * 8 + m.cards.filter((c) => c === level * 4 + 1).length * 60 + m.key;
  };
  return last ? engine.answers(hand, level, last).map((m) => [cost(m), m] as const).sort((a, b) => a[0] - b[0]).map(([, m]) => m) : groups;
}

/** What is chosen: the cards that were tapped, and what goes with them. */
export interface Choice {
  chosen: ReadonlySet<Id>;
  tapped: ReadonlySet<Id>;
  /** One of the tapped cards stands for its whole combination. */
  whole: boolean;
  /** Something was taken back: until nothing is chosen any more, only what is tapped. */
  alone: boolean;
}
export const just = (ids: ReadonlySet<Id>, alone = false): Choice => ({ chosen: ids, tapped: ids, whole: false, alone });
export const NONE = just(new Set());
/** What a tap depends on. */
export interface Held {
  cols: Column[];
  level: number;
  /** Everything that beats what lies there, or can be led; null while it is not one's turn. */
  answers: Move[] | null;
  /** Something lies there to be beaten. */
  beats: boolean;
  /** Whether cards are a play now. */
  plays: (ids: Id[]) => boolean;
  /** The straight flush around a card, where one looks for it. */
  flush: ((id: Id) => Id[] | undefined) | null;
}
/**
 * What somebody means who has tapped these cards. It depends on nothing else: whoever taps every card of a play once has
 * chosen just these, whatever was shown meanwhile. One card of a combination stands for all of it where one leads, and
 * on top of something where the combination beats it; two of its cards stand for themselves.
 */
function choice(tapped: ReadonlySet<Id>, { cols, level, answers, beats, plays }: Held): Choice {
  const now = [...tapped];
  if (now.length > 1 && plays(now)) return just(tapped);
  // whoever picks several out of a combination does not want the rest of it back
  const picks = cols.some((c) => c.whole && !c.ids.every((id) => tapped.has(id)) && c.ids.filter((id) => tapped.has(id)).length > 1);
  if (picks) return just(tapped);
  const next = new Set(now);
  const groups = cols.filter((c) => c.whole && c.ids.length > 1 && c.ids.filter((id) => tapped.has(id)).length === 1);
  if (groups.length) {
    const all = [...new Set([...now, ...groups.flatMap((c) => c.ids)])];
    const fits = !answers || around(all.map(cardOf), level, answers).some((m) => !BOMBS.includes(m.kind) && (!beats || m.cards.length === all.length)) || (!beats && plays(all));
    // what the player has put together stays together, also where it is no play
    for (const c of groups) if (fits || (c.own && !beats)) c.ids.forEach((id) => next.add(id));
  }
  const whole = next.size > now.length;
  const others = new Set(cols.filter((c) => c.whole && !c.ids.some((id) => tapped.has(id))).flatMap((c) => c.ids));
  if (answers) for (const id of certain([...next], cols.flatMap((c) => c.ids).sort((a, b) => a - b), level, answers, others)) next.add(id);
  return { chosen: next, tapped, whole, alone: false };
}
/** These cards as well. */
export const more = (was: Choice, ids: Id[], h: Held): Choice => {
  const tapped = new Set([...was.tapped, ...ids]);
  const now = was.alone ? just(tapped, true) : choice(tapped, h);
  // one more for a bomb that is chosen already makes a larger one
  const larger = new Set([...was.chosen, ...ids]);
  return !was.alone && !h.plays([...tapped]) && larger.size > was.chosen.size && h.plays([...was.chosen]) && h.plays([...larger]) ? { ...now, chosen: larger } : now;
};
/** A tap on a card. `twice`: the second of two quick ones. */
export function tap(was: Choice, id: Id, twice: boolean, h: Held): Choice {
  const column = h.cols.find((c) => c.ids.includes(id));
  if (!column) return was;
  const { ids, whole } = column;
  // two quick taps: all cards of the rank, the straight flush among those of a suit, or the combination that did not come by itself
  const all = twice && !was.alone ? (h.flush && !whole ? h.flush(id) : was.tapped.has(id) && !(whole && ids.every((i) => was.chosen.has(i))) ? ids : null) : null;
  if (all && all.length > 1) return more(was, all, h);
  if (!was.tapped.has(id)) return more(was, [id], h);
  // once more on the card that stands for its combination: only this one, and then not this one either
  if ((was.whole || !h.beats) && whole && ids.some((i) => was.chosen.has(i) && !was.tapped.has(i))) return just(was.tapped, true);
  const left = new Set(was.tapped);
  left.delete(id);
  return left.size ? just(left, true) : NONE;
}

/** What the player has made of a hand. */
export interface Made { ids: Id[]; own: Id[][]; fixed: Column[] | null }
/**
 * The hand after something has happened at the table. Cards that stay keep their place. Of two equal ones the chosen one
 * goes first, and else one that is in no group. `stay`: the columns as they are, which the rest shall not be arranged anew.
 */
export function follow(was: Made, hand: Card[], chosen: ReadonlySet<Id>, stay: Column[] | null, strong: (c: Card) => number, plays: (ids: Id[]) => boolean): Made & { fresh: Id[]; gone: Id[] } {
  const grouped = new Set([...was.own, ...(stay ?? []).filter((c) => c.whole).map((c) => c.ids)].flat());
  const last = (id: Id) => (chosen.has(id) ? 2 : grouped.has(id) ? 0 : 1);
  const left = [...hand];
  const keep: Id[] = [];
  for (const id of [...was.ids].sort((a, b) => last(a) - last(b))) {
    const at = left.indexOf(cardOf(id));
    if (at < 0) continue;
    left.splice(at, 1);
    keep.push(id);
  }
  const fresh = left.map((c) => {
    const id = [0, 1, 2].map((n) => idOf(c, n)).find((x) => !keep.includes(x))!;
    keep.push(id);
    return id;
  });
  const gone = was.ids.filter((id) => !keep.includes(id));
  if (stay) {
    const fixed = join(settle(stay, without(stay, gone), plays), fresh, strong);
    return { ids: keep, own: fixed.filter((c) => c.own).map((c) => c.ids), fixed, fresh, gone };
  }
  const cols = was.own.map((ids) => ({ ids, own: true, whole: true }));
  return { ids: keep, own: settle(cols, without(cols, gone), plays).filter((c) => c.own).map((c) => c.ids), fixed: null, fresh, gone };
}

/** Cards that have come meanwhile find their place among those that stay where they are. */
export function join(cols: Column[], fresh: Id[], strong: (c: Card) => number): Column[] {
  let next = cols;
  const free = (c: Column) => !c.whole || (c.ids.length === 1 && !c.own);
  for (const id of fresh) {
    const k = strong(cardOf(id));
    // among the cards of its suit, where they stand by suits
    const suit = next.findIndex((c) => free(c) && cardOf(id) < 52 && c.ids.length > 1 && new Set(c.ids.map((x) => rankOfId(x))).size > 1 && c.ids.every((x) => cardOf(x) < 52 && (cardOf(x) & 3) === (cardOf(id) & 3)));
    if (suit >= 0) {
      const { ids } = next[suit];
      const up = rankOfId(ids[0]) < rankOfId(ids[ids.length - 1]);
      const i = ids.findIndex((x) => (up ? rankOfId(x) > rankOfId(id) : rankOfId(x) < rankOfId(id)));
      const at = i < 0 ? ids.length : i;
      next = next.map((c, n) => (n === suit ? { ...c, ids: [...ids.slice(0, at), id, ...ids.slice(at)] } : c));
      continue;
    }
    const same = next.findIndex((c) => free(c) && c.ids.every((x) => strong(cardOf(x)) === k));
    if (same >= 0) next = next.map((c, i) => (i === same ? { ...c, ids: [...c.ids, id] } : c));
    else {
      const loose = next.map((c, i) => [c, i] as const).filter(([c]) => free(c));
      const rising = loose.length > 1 && strong(cardOf(loose[0][0].ids[0])) < strong(cardOf(loose[loose.length - 1][0].ids[0]));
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

/** How much of a card is seen from its left edge, before one further right in the same row lies on it. */
export function shown({ parts }: Laid, id: Id): number {
  const row = parts.find((p) => p.cards.some((c) => c.id === id))!, x = row.cards.find((c) => c.id === id)!.x;
  return Math.min(Infinity, ...parts.filter((p) => p.row === row.row).flatMap((p) => p.cards).map((c) => c.x - x).filter((d) => d > 0.001));
}

/** What is seen of a 10 has to be wider. */
export const broad = (id: Id) => (rankOfId(id) === 8 ? 1.22 : 1);
export const rowUnits = (row: Column[]) => row.reduce((n, c) => n + c.ids.reduce((m, id) => m + broad(id), 0), 0);

/** Side by side: in one row, or in two where less than `least` of a card would be seen. */
export function layRows(cols: Column[], o: { room: number; most: number; least: number; gap: (a: Column, b: Column) => number; rows?: 1 | 2 }): Laid {
  const gaps = (row: Column[]) => row.slice(1).reduce((n, c, i) => n + o.gap(row[i], c), 0);
  const fit = (row: Column[]) => Math.min(o.most, (o.room - gaps(row)) / Math.max(1, rowUnits(row) - 1));
  let rows = [cols];
  if (cols.length > 1 && (o.rows === 2 || (o.rows !== 1 && fit(cols) < o.least))) {
    // where the longer of the two is the shortest
    let best = 1;
    const worse = (at: number) => Math.max(rowUnits(cols.slice(0, at)), rowUnits(cols.slice(at)));
    for (let at = 2; at < cols.length; at++) if (worse(at) < worse(best)) best = at;
    rows = [cols.slice(0, best), cols.slice(best)];
  }
  const parts: Part[] = [];
  const steps = rows.map(fit);
  let col = 0;
  rows.forEach((row, r) => {
    const step = steps[r];
    const lastColumn = row[row.length - 1];
    const last = lastColumn?.ids[lastColumn.ids.length - 1];
    let x = -(step * (rowUnits(row) - (last === undefined ? 0 : broad(last))) + gaps(row)) / 2;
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
  const [p, q, r, s] = c.ids.map((id) => rankOfId(id));
  // three pairs are three places, and two triples two
  const each = c.each ?? (c.ids.length === 6 && p === q && r === s && q !== r ? 2 : Math.ceil(c.ids.length / Math.ceil(c.ids.length / (TALL + +c.whole))));
  return Array.from({ length: Math.ceil(c.ids.length / each) }, (_, i) => c.ids.slice(i * each, (i + 1) * each));
};
export const tallest = (cols: Column[]) => Math.max(1, ...cols.flatMap((c) => stacks(c).map((s) => s.length)));
/** How often a play ends and another one begins. */
export const breaksIn = (cols: Column[]) => cols.slice(1).filter((c, i) => parted(cols[i], c)).length;
export const places = (cols: Column[]) => cols.reduce((n, c) => n + stacks(c).length, 0);

/**
 * One above the other. `gap` is taken from the distance between two places where there is no room for it. `apart`: from
 * the last place of one play to the first of the next, at least and at most; what is left is for the places within one.
 */
export function layColumns(cols: Column[], o: { room: number; most: number; strip: number; gap: number; apart?: [number, number] }): Laid {
  const n = places(cols);
  const ends = o.apart ? breaksIn(cols) : 0;
  const gap = ends ? 0 : o.gap;
  const near = n - 1 - ends;
  // many plays on a narrow page stand closer, or nothing would be left for the places within them, and they ran off the page
  const least = ends ? Math.min(o.apart![0], o.room / (ends + 0.3 * near)) : 0;
  const step = Math.min(o.most, (o.room - gap * (cols.length - 1) - ends * least) / Math.max(1, near));
  const far = ends && Math.min(o.apart![1], (o.room - step * near) / ends);
  let x = -(step * near + far * ends + gap * (cols.length - 1)) / 2;
  const parts: Part[] = [];
  cols.forEach((c, col) => {
    for (const ids of stacks(c)) {
      parts.push({ col, row: 0, cards: ids.map((id, i) => ({ id, x, y: (ids.length - 1 - i) * o.strip })) });
      x += step;
    }
    x += gap;
    if (ends && cols[col + 1] && parted(c, cols[col + 1])) x += far - step;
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
  return { at: cols[cols.length - 1][0] + 1, into: false };
}

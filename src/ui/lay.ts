// Where everything lies on the plain table, for four people and for six, on every page from 568 x 320 on.

import { Kind, type Look, type Move, type Seat } from '../engine/engine';
import { played } from '../table/settings';
import { insets, stage, unit } from './stage';
import { around } from './words';

/** How large what was beaten lies, next to what beat it, and how small it may become before that one does. */
const SMALL = 0.56, SMALLEST = (cw: number) => Math.min(0.46, Math.max(0.32, 34 / cw));
export interface Plan { u: number; /** seats, seen from one's own */ at: [number, number][]; egg: number; /** the upper edge of the counter, with six */ count: number; /** and how far down it reaches over what lies at the right, or 0 */ below: number; /** of the one on the right */ small: number; /** of those at the top */ upper: number; /** how far these are from one another */ row: number; /** how many play */ n: number; pile: [number, number]; cw: number; /** the upper edge of the hand */ edge: number; /** the same of the buttons above it */ acts: number; /** how far to the right played cards may reach */ wall: number; /** where the one on the left ends, with the number of their cards */ inner: number; /** where the seats above the middle end */ free: number; /** the lower edge of a panel, so that it covers neither the buttons nor, where it is as high as that, what is played */ panels: number; /** the three others sit above what is played */ tall: boolean; /** between what what is played lies while a panel is open beside it */ from: number; to: number }
export function plan(hand: number, counter: boolean, panel?: { width: number; right: boolean } | null, n = 4): Plan {
  const { w, h } = stage.value;
  const six = n > 4;
  const u = unit(), side = insets.value / 2, more = Math.max(0, h - 390 * u);
  const acts = h - hand - Math.max(38, 38 * u) - 14 * u - more * 0.05;
  // held upright there is more height than width: the three others sit in an arc above, and what is played has the whole width below them
  const tall = acts > w * 0.82;
  // with six three of them sit at the top: wide as it is between the score and the buttons, held upright in an arc
  const left = side + 168 * u, band = w - 2 * left;
  const size = Math.min(58 * u + more * (six ? 0.3 : 0.42), 240, w * (tall ? (six ? 0.19 : 0.24) : 0.19));
  const upper = six ? Math.min(size * 0.84, tall ? size : band / 3 - 32 * u) : size * 0.84;
  // the two at the sides sit close to the edge with six, and so are larger without taking room from the cards
  const near = six && !tall, egg = near ? size + 14 * u : size;
  const top = 3 * u + (six ? upper / 2 : egg * 0.42) + (tall ? acts * 0.045 : 0);
  // the name of the partner stands under the egg, lower than the buttons and the score on both sides
  const free = top + upper / 2 + 18 * u;
  const sides = top + egg * (six ? 1.95 : 1.02);
  const under = tall ? sides + egg / 2 + 23 * u : free;
  // upright what was beaten lies in a row of its own above it
  const high = tall ? 1.5 * (1 + SMALL) : 1.5, gap = tall ? 24 * u : 10 * u;
  const cw = Math.max(40, Math.min((acts - under - gap) / high, 62 * u + more * 0.2, w / (tall ? 5.2 : 7.5)));
  const middle = under + (acts - under) / 2 - 3 * u + (tall ? cw * 0.75 * SMALL + 5 * u : 0);
  const y = tall ? sides : Math.max(54 * u + egg / 2, middle - 10 * u);
  const x = near ? side + 6 * u + egg / 2 : side + 16 * u + egg * 0.62;
  // the counter lies over the one on the right, who makes room for it; with six it lies below the names of those at the top
  const name = Math.max(14, 17 * u), count = near ? top + upper / 2 + name + 1 : (six ? 68 : 56) * u;
  const clear = near ? count + Math.max(30, 35 * u) + 2 : (six ? 105 : 93) * u;
  const small = counter ? Math.max(36 * u, Math.min(egg, near ? acts - name - 2 - clear : acts - clear - 21 * u)) : egg;
  const right: [number, number] = counter ? [w - x - (small < egg && !near ? 32 * u : 0), Math.max(near ? Math.min(y, acts - name - 2 - small / 2) : y, clear + small / 2)] : [w - x, y];
  // 15 ranks, and only where the cards are as high up as it is
  const wall = counter && middle - cw * 0.72 < (near ? clear + 1 : six ? 108 * u : 96 * u) ? w - insets.value / 2 - 271 * u : w;
  // a panel at one side: what is played goes as far to the other as it must
  const beside = panel && !tall ? panel.width : 0;
  const from = panel?.right ? 0 : beside, to = panel?.right ? w - beside : w;
  return { from, to, u, count, below: counter && !tall ? clear : 0, egg, small, cw, acts, wall, free: under, tall, panels: tall ? middle - cw * 0.72 - 14 * u : acts - 2, inner: tall ? side + 14 * u : x + egg / 2 + 39 * u, edge: h - hand, pile: [w / 2, middle], upper, row: six ? (tall ? egg * 1.5 : band / 3) : w, n,
    at: [[w / 2, acts + 20 * u], right, ...(six ? [[w / 2 + (tall ? w * 0.29 : band / 3), tall ? top + egg * 0.62 : top], [w / 2, top], [w / 2 - (tall ? w * 0.29 : band / 3), tall ? top + egg * 0.62 : top]] as [number, number][] : [[w / 2, top]] as [number, number][]), [x, y]] };
}

/** On which side of the page somebody sits: 0 oneself, 1 right, 2 at the top, 3 left. With six three of them are at the top. */
export const sideOf = (at: number, n: number) => (n > 4 ? [0, 1, 2, 2, 2, 3][at] : at);
/** The way to somebody from the middle. */
export const TO = (at: number, n: number): [number, number] => (n > 4 ? [[0, 1], [1, 0], [0.5, -1], [0, -1], [-0.5, -1], [-1, 0]] : [[0, 1], [1, 0], [0, -1], [-1, 0]])[at] as [number, number];

/** One play on the table. Only the top one and the two before it are seen, where there is room for them; `deep` counts from the top. */
export interface Lying { p: Seat; m: Move; n: number; deep: number; /** the width of a card */ size: number; /** how much smaller it is once it is beaten */ k: number; /** its middle, from that of the pile */ x: number; y: number; slot: 'top' | 'left' | 'middle' | 'right'; /** not before whoever played it: then the name is written on it */ moved: boolean }
/**
 * Where the plays of a trick lie, so that none lies over another. What is beaten goes to the side of whoever played it, and
 * to the other one where somebody else's lies there; upright it lies in a row above. Beside it the top one has what is left.
 */
export function lay(look: Look, { pile, cw, at, u, wall, inner, small, tall, from, to, below, n: people }: Plan, w = stage.value.w): Lying[] {
  const begin = look.leads.at(-1) ?? 0, first = played(look) - look.log.length;
  const trick = look.log.slice(begin).map((x, i) => ({ ...x, n: first + begin + i })).filter((x) => x.m.kind !== Kind.Pass);
  // half of each card shows, even on a long play
  const units = (m: Move) => 1 + (m.cards.length - 1) * 0.5;
  const ends = [Math.max(from + 8 * u, inner + 4 * u), Math.min(to - 8 * u, tall ? w - inner - 4 * u : at[1][0] - small / 2 - 43 * u)];
  // there is room for “Pass” beside both counts before anyone passes, so that the cards stay still
  const pass = 58 * u;
  const left = Math.max(from, inner + (tall ? 12 * u : pass));
  const right = Math.min(wall, to, tall ? w - inner - 12 * u : at[1][0] - small / 2 - 39 * u - pass);
  const sizes: number[] = [];
  const around_ = (p: Seat) => around(p, look.me, people);
  const sideways = (p: Seat) => Math.sign(TO(around_(p), people)[0]);
  /** Where the two before the `i`th go. */
  const slots = (i: number, seen: number) => {
    const out = new Map<number, { slot: Lying['slot']; moved: boolean }>();
    const beaten = [i - 1, i - 2].slice(0, seen).filter((j) => j >= 0);
    // those who sit at the sides first: theirs is where they are
    const real = (j: number) => Math.abs(TO(around_(trick[j].p), people)[0]) === 1;
    for (const j of beaten.sort((a, b) => Number(real(b)) - Number(real(a)) || b - a)) {
      const x = sideways(trick[j].p), own = trick[j].p === look.me;
      const wish: Lying['slot'] = x ? (x > 0 ? 'right' : 'left') : tall ? 'middle' : own ? 'right' : 'left';
      const taken = [...out.values()].map((o) => o.slot);
      const slot = [wish, ...(tall ? ['middle', 'left', 'right'] : ['left', 'right']) as Lying['slot'][]].find((s) => !taken.includes(s))!;
      out.set(j, { slot, moved: own || slot !== wish || (!tall && !real(j)) });
    }
    return out;
  };
  /** How the `i`th lies while it is the top one: how wide a card is, its middle, and how small the others are. */
  const on = (i: number, seen = 2): { size: number; lo: number; hi: number; k: number; x: number; where: ReturnType<typeof slots> } => {
    const where = slots(i, seen);
    const wide = (slot: Lying['slot']) => [...where].filter(([, o]) => o.slot === slot).map(([j]) => units(trick[j].m) * sizes[j])[0] ?? 0;
    let best = { size: 0, lo: left, hi: right, k: SMALL };
    const least = SMALLEST(cw);
    for (let k = SMALL; k >= least - 1e-6 && best.size < cw; k -= (SMALL - least) / 5) {
      const [l, r] = tall ? [0, 0] : [wide('left') * k, wide('right') * k];
      const lo = l ? Math.max(left, ends[0] + l + 7 * u) : left, hi = r ? Math.min(right, ends[1] - r - 7 * u) : right;
      best = { size: Math.min(cw, Math.max(1, hi - lo) / units(trick[i].m)), lo, hi, k };
    }
    const span = best.size * units(trick[i].m);
    // what has to be beaten matters more than what was beaten before
    if (seen && !tall && best.size < (seen > 1 ? 0.8 : 0.66) * Math.min(cw, (right - left) / units(trick[i].m))) return on(i, seen - 1);
    return { ...best, where, x: Math.max(best.lo + span / 2, Math.min(pile[0], best.hi - span / 2)) - pile[0] };
  };
  trick.forEach((_, i) => (sizes[i] = on(i).size));
  const last = trick.length - 1;
  if (last < 0) return [];
  const top = on(last);
  return trick.slice(-4).map((t, at) => {
    const i = Math.max(0, trick.length - 4) + at, deep = last - i, size = sizes[i];
    if (!deep) return { ...t, deep, size, k: 1, x: top.x, y: 0, slot: 'top', moved: false };
    const place = top.where.get(i), { slot, moved } = place ?? { slot: 'left' as const, moved: false };
    // upright there are three places in a row
    const k = tall ? Math.min(SMALL, ((ends[1] - ends[0]) / 3 - 8 * u) / (units(t.m) * size)) : top.k;
    const half = (units(t.m) * size * k) / 2, tip = size * k * 0.75;
    const x = slot === 'middle' ? 0 : (slot === 'left' ? ends[0] + half : ends[1] - half) - pile[0];
    const y = tall ? -cw * 0.75 - 10 * u - tip : slot === 'right' && below ? Math.max(0, below + 3 - pile[1] + tip) : 0;
    return { ...t, deep: place ? deep : 3, size, k, x, y, slot, moved };
  });
}

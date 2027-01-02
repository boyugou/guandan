// One's own cards: how they are sorted, which are chosen, and how fingers, mouse and keys choose them.

import { batch, computed, effect, signal } from '@preact/signals';
import type { ComponentProps } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { play } from '../audio';
import { Kind, Taste, type Card, type Engine, type Move, type People } from '../engine/engine';
import { t } from '../lang';
import { aim, arrange, breaksIn, cardOf, follow, join, just, type Laid, layColumns, layRows, meant, more, move, NONE, parted, places, rankOfId, settle, shown, strengthsOf, tallest, tap, WAYS, without, zones, type Choice, type Column, type Habits, type Held, type Id } from './arrange';
import { Face, nameOfCard, Suit } from './card';
import { engine as rules, get, prefer, prefs, put, type Prefs } from './state';
import { plainRoom, stage } from './stage';
import { bandOf, isBomb, RANKS } from './words';

const ids = signal<Id[]>([]);
/** What the player has put together. */
const own = signal<Id[][]>([]);
/** The cards stay as they are: the player has moved them by hand, or wants it that way. Else they are arranged. */
const fixed = signal<Column[] | null>(null);
const levelNow = signal(0);
/** How many play: with three decks there are more bombs. */
export const people = signal<People>(4);
/** What the cards mean at this table. */
export const engine: Pick<Engine, 'read' | 'answers' | 'sort'> = {
  read: (cards, level, last) => rules.read(cards, level, last, people.value),
  answers: (cards, level, last) => rules.answers(cards, level, last, people.value),
  sort: (cards, level, taste) => rules.sort(cards, level, taste, people.value),
};
/** Which hand this is, so that it is found again when the page is loaded anew. */
let round = '';
export const chosen = signal<ReadonlySet<Id>>(new Set());
export const chosenCards = computed(() => [...chosen.value].map(cardOf).sort((a, b) => a - b));
/** The panel with the ways to arrange a hand is open. */
export const sorting = signal(false);

/** This is the moment for it: the cards have just been dealt, or moved, and none was played since. */
export const arranging = signal(false);
const plays = (ids: Id[]) => engine.read(ids.map(cardOf), levelNow.peek(), null).length > 0;

interface Kept { round: string; ids: Id[]; own: Id[][]; fixed: Column[] | null }
const fix = (cols: Column[] | null) => {
  fixed.value = cols;
  if (cols) own.value = cols.filter((c) => c.own).map((c) => c.ids);
};

/** The chosen cards are what the player has put together, or could be put together. */
export const grouped = computed(() => own.value.some((g) => g.length === chosen.value.size && g.every((id) => chosen.value.has(id))));
export const canGroup = computed(() => chosen.value.size > 1);

/**
 * Takes over a hand as the table sees it. Cards that stay keep their place, those that were chosen go first. One that is only
 * practised with has a name with ~ before it: it is not written down, and that of the match is found again afterwards.
 */
export const take = (hand: Card[], level: number, which: string, untouched: boolean) => batch(() => {
  // another hand, also where a new match begins with the same round; not when only the picture of the table is another one
  const known = ids.peek().map(cardOf);
  const others = hand.filter((c) => !known.includes(c)).length;
  if (which !== round || others > 2 || others === hand.length) forget();
  if (!ids.peek().length && hand.length && which[0] !== '~') {
    const old = get<Kept>('hand');
    const pool = old?.round === which && Array.isArray(old.ids) ? old.ids.map(cardOf) : [];
    // a card or two may have been given away and received since
    const strange = hand.filter((c) => {
      const at = pool.indexOf(c);
      if (at >= 0) pool.splice(at, 1);
      return at < 0;
    }).length;
    if (old && strange <= 2 && strange < hand.length && old.ids.length <= 29) {
      ids.value = old.ids;
      own.value = old.own;
      fixed.value = old.fixed;
    } else if (hand.length > 20 && prefs.peek().begin) prefer({ arrange: prefs.peek().begin! });
  }
  round = which;
  const before = ids.peek();
  if (levelNow.peek() !== level) levelNow.value = level;
  const stay = fixed.peek() ?? (prefs.peek().stay && before.length ? columns.peek() : null);
  const now = follow({ ids: before, own: own.peek(), fixed: fixed.peek() }, hand, chosen.peek(), stay, (c) => order.peek()[c], plays);
  if (!now.fresh.length && !now.gone.length) return;
  ids.value = now.ids;
  own.value = now.own;
  fixed.value = now.fixed;
  arranging.value = untouched;
  chosen.value = new Set([...chosen.peek()].filter((id) => now.ids.includes(id)));
});
function forget() {
  ids.value = [];
  own.value = [];
  fixed.value = null;
  chosen.value = new Set();
  past.value = [];
}
effect(() => {
  const now: Kept = { round, ids: ids.value, own: own.value, fixed: fixed.value };
  if (now.ids.length && round[0] !== '~') put('hand', now);
});

/** How strong each rank is at this level, asked from the engine. */
const order = computed(() => strengthsOf(rules, levelNow.value));

/** Everything about the order of the cards, and nothing else of the preferences. */
const habits = computed<Habits>(() => {
  const { arrange, taste, rising, levels, front } = prefs.value;
  return { arrange, taste, rising, levels, front };
});
export const columns = computed<Column[]>(() => fixed.value ?? arrange(ids.value, own.value, levelNow.value, habits.value, engine));
/** The same hand arranged in another way. */
export const otherwise = (h: Partial<Habits>) => arrange(ids.value, own.value, levelNow.value, { ...habits.value, ...h }, engine);

export function choose(cards: Card[]) {
  const pool = [...ids.peek()];
  chosen.value = new Set(cards.map((c) => pool.splice(pool.findIndex((id) => cardOf(id) === c), 1)[0]).filter((id) => id !== undefined));
}
export const clear = () => chosen.peek().size && (chosen.value = new Set());

// ---- changing the order ----

interface Was { own: Id[][]; fixed: Column[] | null; habits: Habits }
const past = signal<Was[]>([]);
export const canUndo = computed(() => past.value.length > 0);
const remember = () => (arranging.value = true, past.value = [...past.peek().slice(-30), { own: own.peek(), fixed: fixed.peek(), habits: habits.peek() }]);
/** Takes the last change back. What has been played meanwhile stays played. */
export function undo() {
  const seen = past.peek();
  const was = seen[seen.length - 1];
  if (!was) return;
  past.value = past.peek().slice(0, -1);
  const here = ids.peek();
  prefer(was.habits);
  own.value = was.own.map((g) => g.filter((id) => here.includes(id))).filter((g) => g.length > 1);
  if (was.fixed) {
    const held = was.fixed.flatMap((c) => c.ids);
    fix(join(without(was.fixed, held.filter((id) => !here.includes(id))), here.filter((id) => !held.includes(id)), (c) => order.peek()[c]));
  } else fixed.value = null;
  play('sort');
}

/** Puts the chosen cards together, or takes them apart if that is what they are. */
export function group() {
  const now = [...chosen.peek()];
  if (!now.length) return;
  remember();
  const is = (g: Id[]) => g.length === now.length && now.every((id) => g.includes(id));
  const apart = own.peek().some(is);
  const cols = fixed.peek();
  if (cols) fix(apart ? cols.map((c) => (is(c.ids) ? { ...c, own: false, whole: false } : c)) : move(cols, now, prefs.peek().front === 'left' ? 0 : Infinity, false));
  else own.value = [...own.peek().map((g) => g.filter((id) => !now.includes(id))).filter((g) => g.length > 1), ...(apart ? [] : [now])];
  clear();
  play('sort');
}
/** Other habits: the cards are arranged by them at once. What the player has put together stays together. */
export function habit(h: Partial<Habits>) {
  remember();
  fixed.value = null;
  prefer(h);
  play('sort');
}
/** Between ranks and combinations: for a table that has no more than these two. */
export const resort = () => habit({ arrange: prefs.peek().arrange === 'rank' ? 'type' : 'rank' });
/** The next way. Cards that were moved by hand are put in order first. */
export const nextWay = () => habit(fixed.peek() ? {} : { arrange: WAYS[(WAYS.indexOf(prefs.peek().arrange) + 1) % WAYS.length] });
/** What a finger that rests on a card takes up: this one, or all that are chosen. */
export function lift(id: Id): Id[] {
  const sel = chosen.peek();
  if (sel.has(id) && sel.size > 1) return columns.peek().flatMap((c) => c.ids).filter((x) => sel.has(x));
  return ids.peek().includes(id) ? [id] : [];
}
/** The cards were put down elsewhere: see `move` in arrange.ts. */
export function drop(moved: Id[], at: number, into: boolean) {
  const here = moved.filter((id) => ids.peek().includes(id));
  if (!here.length) return;
  const before = columns.peek();
  const next = move(before, here, at, into);
  const shape = (cols: Column[]) => cols.map((c) => c.ids).join('|');
  if (shape(next) === shape(before)) return play('drop');
  remember();
  fix(settle(before, next, plays));
  clear();
  play('drop');
}

/** What must be seen of a covered card, as a share of its width: the index in its corner. */
const INDEX = 0.45;
/** The least: just the rank. */
const CLOSE = 0.42;
/** To look at only: one row, as large for the last card as for the 27 of the deal. */
export const layFlat = (cols: Column[], w: number, h: number): Plan => {
  const cw = Math.min(100, h * 0.3, (w - 8) / 12.8);
  const laid = layRows(cols, { rows: 1, room: w - 8 - cw, most: cw * 0.62, least: 0, gap: () => cw * 0.05 });
  return { ...laid, cw, strip: 0, lift: 0, high: cw * 1.4 + 10 };
};

export interface Plan extends Laid { /** how wide a card is, in px */ cw: number; strip: number; /** the room that the hand takes */ high: number; /** how far the second row is above the first */ lift: number }
/** Where the cards lie in the plain picture, and how large they are. */
export function layHand(cols: Column[], w: number, h: number, p: Pick<Prefs, 'big' | 'shape' | 'gap' | 'arrange'>): Plan {
  const { big, gap } = p;
  const room = h * (big ? 0.55 : h < 350 ? 0.465 : 0.475);
  const limit = plainRoom().hand;
  const most = big ? 116 : 100;
  // a suit is a row: as columns it would fall apart
  const shape = p.shape === 'auto' ? (p.arrange === 'suit' ? 'rows' : 'columns') : p.shape;
  const wide = w - 8;
  if (shape === 'columns') {
    const high = tallest(cols);
    // one tall stack moves closer together before it makes all the cards smaller
    const index = high > 4 || (big && room + 8 > limit) ? CLOSE : INDEX;
    const depth = 1.4 + (Math.max(high, 3) - 1) * index;
    let cw = Math.min((limit - 8) / depth, w / (big ? 9.5 : 11), room / (1.4 + (Math.max(high, 4) - 1) * index), most);
    const ends = breaksIn(cols);
    if (ends) {
      // bare table between two plays, and the places of one play over one another: rather smaller cards than a hand in which nobody sees what belongs together
      const apart = [1.1, 1.16, 1.24][gap], near = places(cols) - 1 - ends;
      cw = Math.min(cw, wide / (1 + ends * apart + near * 0.56));
      const laid = layColumns(cols, { room: wide - cw, most: cw * 0.86, strip: cw * index, gap: 0, apart: [cw * apart, cw * (apart + 0.24)] });
      return { ...laid, cw, strip: cw * index, lift: 0, high: cw * depth + 8 };
    }
    const laid = layColumns(cols, { room: wide - cw, most: [cw * 0.8, cw + 5, cw + 5][gap], strip: cw * index, gap: [0, 0, Math.min(cw * 0.2, (wide - cw) / 90)][gap] });
    return { ...laid, cw, strip: cw * index, lift: 0, high: cw * depth + 8 };
  }
  const lay = (rows: 1 | 2, cw: number) => layRows(cols, { rows, room: wide - cw, most: cw * 0.62, least: 0, gap: (a, b) => parted(a, b) ? cw * [0.3, 0.42, 0.55][gap] : cw * [0.04, 0.14, 0.34][gap] * (a.ids.length > 1 || b.ids.length > 1 ? 1 : 0.5) });
  const rows = shape === 'fan' || cols.length < 2 ? 1 : 2;
  // In a row the suit is below the rank. Leave room for both even when a card in front rises.
  const lift = rows === 2 ? 0.86 : 0;
  const depth = 1.4 + lift;
  let cw = Math.min(most, room / Math.max(depth, 1.5), w / 8, (limit - 10) / depth);
  while (cw > 30 && lay(rows, cw).step < cw * 0.42) cw -= 1;
  return { ...lay(rows, cw), cw, strip: 0, lift: cw * lift, high: cw * depth + 10 };
}

/** What is said about cards that are held together. */
export const zonesOf = (cols: Column[]) => zones(cols, levelNow.peek(), engine);
/** The paper band around the cards of a play, with its name: `style` says where it lies. A straight flush shows its suit, in the colour of the cards. */
export const Band = ({ move, high, style, up }: { move: Move; /** in px */ high: number; style: Record<string, string>; up?: boolean }) => {
  const suit = move.kind === Kind.StraightFlush ? move.cards.find((c) => c !== levelNow.value * 4 + 1)! & 3 : null;
  return (
    <i class={`band ${isBomb(move) ? 'strong' : ''} ${suit === null ? '' : 'suited'} ${up ? 'raised' : ''}`} style={{ ...style, height: `${high}px`, fontSize: `${Math.max(10, Math.min(high * 0.72, 15))}px` }} aria-hidden="true">
      {suit !== null && <b class={suit === 1 || suit === 3 ? 'red' : ''}><Suit s={suit} /></b>}{bandOf(move)}
    </i>
  );
};
/** On a wild card in a straight: for which rank it stands there. */
export const Stands = ({ rank, style, up }: { rank: number; style: ComponentProps<'i'>['style']; up?: string }) => <i class={`stands ${up ?? ''}`} style={style} aria-hidden="true">{t('当{rank}', { rank: RANKS[rank] })}</i>;

/** What lies there to be beaten, or null for whoever leads, and everything that can be played now; only while it is one's turn. */
let facing: { last: Move | null; answers: Move[] | null } | null = null;
export const face = (last: Move | null, turn: boolean) => void (facing = turn ? { last, answers: null } : null);
let choice: Choice = NONE;
/** As it was left by the last tap, or what has been chosen otherwise since. */
const before = (): Choice => (choice.chosen === chosen.peek() ? choice : just(chosen.peek()));
function held(): Held {
  const level = levelNow.peek();
  if (facing) facing.answers ??= engine.answers(ids.peek().map(cardOf), level, facing.last);
  // among the cards of a suit one looks for straight flushes
  const flush = (id: Id) => otherwise({ arrange: 'type', taste: Taste.Flushes }).find((c) => !c.own && c.ids.includes(id) && engine.read(c.ids.map(cardOf), level, null).some((m) => m.kind === Kind.StraightFlush))?.ids;
  return { cols: columns.peek(), level, answers: facing?.answers ?? null, beats: !!facing?.last, plays: (ids) => engine.read(ids.map(cardOf), level, facing?.last ?? null).length > 0, flush: prefs.peek().arrange === 'suit' ? flush : null };
}
const lastTap = { id: -1, at: 0 };
/** A card was touched. `one` allows only a single card. */
export function touch(id: Id, one: boolean) {
  if (!ids.peek().includes(id)) return;
  const now = performance.now();
  const twice = lastTap.id === id && now - lastTap.at < 350;
  Object.assign(lastTap, { id, at: now });
  choice = one ? just(new Set(chosen.peek().has(id) ? [] : [id])) : tap(before(), id, twice, held());
  chosen.value = choice.chosen;
  play(choice.chosen.has(id) ? 'pick' : 'drop');
}
/** Of the cards that a finger goes over: which ones it will have chosen. They are shown before it is lifted. */
export const means = (over: Id[]) => (chosen.peek().size ? over : meant(over, plays));
/** A finger went over several. */
export function sweepOver(over: Id[], on: boolean) {
  const next = new Set(chosen.peek());
  // the clock may have played some of them meanwhile
  const here = over.filter((id) => ids.peek().includes(id));
  for (const id of on ? means(here) : here) if (on) next.add(id); else next.delete(id);
  chosen.value = next;
  play(on ? 'pick' : 'drop');
}

/** A key with a rank on it chooses the next card of this rank, and after the last one none. */
export function byRank(key: string, one: boolean): boolean {
  const rank = RANKS.indexOf(key === '0' || key === '1' ? '10' : key.toUpperCase());
  if (rank < 0) return false;
  // the wild card is the last that one means by its rank
  const wild = (id: Id) => +(cardOf(id) === levelNow.peek() * 4 + 1);
  const all = columns.peek().flatMap((c) => c.ids).filter((id) => rankOfId(id) === rank).sort((a, b) => wild(a) - wild(b));
  // first what has come along, and now is meant
  const { tapped } = one ? just(chosen.peek()) : before();
  const next = all.find((id) => chosen.peek().has(id) && !tapped.has(id)) ?? all.find((id) => !chosen.peek().has(id));
  if (next !== undefined && one) touch(next, one);
  else if (next !== undefined) {
    choice = more(before(), [next], held());
    chosen.value = choice.chosen;
    play('pick');
  }
  else if (all.length) sweepOver(all, false);
  return true;
}

/** How long a finger rests on a card before it takes it up, in ms, and how far it may stray meanwhile, in px. */
export const REST = 260;
export const STRAY = 9;

export function Hand({ give, level, width, dealt, looked }: { give?: Card[]; level: number; width: number; dealt: boolean; /** nobody touches it */ looked?: boolean }) {
  const { h } = stage.value;
  const sel = chosen.value;
  const box = useRef<HTMLDivElement>(null);
  const sweep = useRef<{ ids: Set<Id>; on: boolean; pointer: number; x: number; y: number; rest: number } | null>(null);
  const swept = useRef(signal<ReadonlySet<Id>>(new Set())).current;
  const cursor = useRef(signal<Id | null>(null)).current;
  /** Cards that were taken up, where the finger is in the hand, and where they would go. */
  const held = useRef(signal<{ ids: Id[]; x: number; y: number; at: number; into: boolean } | null>(null)).current;
  const carried = held.value && held.value.ids.every((id) => columns.value.some((c) => c.ids.includes(id))) ? held.value : null;
  const cols = carried ? move(columns.value, carried.ids, carried.at, carried.into) : columns.value;
  const laid = looked ? layFlat(cols, width, h) : layHand(cols, width, h, prefs.value);
  const { cw, lift: back, high } = laid;
  const half = Math.max(0, ...laid.parts.flatMap((p) => p.cards.map((c) => Math.abs(c.x)))) + cw / 2;

  const idAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-id]');
    return el && box.current?.contains(el) ? Number(el.dataset.id) : null;
  };
  /** From the middle of the hand and its lower edge, also where the page lies on its side. */
  const inHand = (e: PointerEvent): [number, number] => {
    const r = box.current!.getBoundingClientRect();
    return stage.peek().turned ? [e.clientY - (r.top + r.bottom) / 2, e.clientX - r.left] : [e.clientX - (r.left + r.right) / 2, r.bottom - e.clientY];
  };
  const carry = (ids: Id[], e: PointerEvent) => {
    const [x, y] = inHand(e);
    const left = layHand(without(columns.peek(), ids), width, h, prefs.peek());
    held.value = { ids, x, y, ...aim(left, x, left.rows > 1 && y > left.cw * 1.4 ? 1 : 0, left.cw) };
  };
  const tap = (id: Id) => touch(id, !!give);
  const down = (e: PointerEvent) => {
    if (e.button || sweep.current || looked) return;
    const id = idAt(e.clientX, e.clientY);
    if (id === null) return;
    (e.target as Element).releasePointerCapture?.(e.pointerId);
    const rest = window.setTimeout(() => {
      if (!sweep.current) return;
      const ids = lift(id);
      if (!ids.length) return;
      play('pick');
      now.current.carry(ids, e);
    }, REST);
    sweep.current = { ids: new Set([id]), on: !sel.has(id), pointer: e.pointerId, x: e.clientX, y: e.clientY, rest };
  };
  const now = useRef({ tap, carry, one: !!give });
  now.current = { tap, carry, one: !!give };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const s = sweep.current;
      if (!s || s.pointer !== e.pointerId) return;
      if (held.peek()) return now.current.carry(held.peek()!.ids, e);
      if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > STRAY) clearTimeout(s.rest);
      const id = idAt(e.clientX, e.clientY);
      if (id !== null && !s.ids.has(id)) {
        clearTimeout(s.rest);
        s.ids.add(id);
        swept.value = new Set(s.on ? means([...s.ids]) : s.ids);
      }
    };
    const up = (e: PointerEvent) => {
      const s = sweep.current;
      if (!s || s.pointer !== e.pointerId) return;
      clearTimeout(s.rest);
      sweep.current = null;
      swept.value = new Set();
      const h = held.peek();
      held.value = null;
      if (e.type === 'pointercancel') return;
      // taken up and not moved: a slow tap
      if (h && Math.hypot(e.clientX - s.x, e.clientY - s.y) > STRAY) return drop(h.ids, h.at, h.into);
      if (s.ids.size === 1 || now.current.one) return now.current.tap([...s.ids][0]);
      sweepOver([...s.ids], s.on);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    return () => {
      clearTimeout(sweep.current?.rest);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
    };
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.shade') || /INPUT/.test((e.target as Element).tagName)) return;
      const all = columns.peek();
      const at = cursor.peek();
      let c = all.findIndex((x) => x.ids.includes(at!));
      let r = c < 0 ? 0 : all[c].ids.length - 1 - all[c].ids.indexOf(at!);
      if (e.key === 'ArrowRight') c = Math.min(all.length - 1, c + 1);
      else if (e.key === 'ArrowLeft') c = c < 0 ? all.length - 1 : Math.max(0, c - 1);
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') r += e.key === 'ArrowUp' ? 1 : -1;
      else if (e.key === ' ' && c >= 0 && !(e.target as Element).closest?.('button')) {
        e.preventDefault();
        return now.current.tap(at!);
      } else {
        if (byRank(e.key, now.current.one)) e.preventDefault();
        return;
      }
      e.preventDefault();
      const g = all[Math.max(0, c)]?.ids ?? [];
      cursor.value = g[g.length - 1 - Math.max(0, Math.min(g.length - 1, r))] ?? null;
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  let z = 0;
  const at = new Map(laid.parts.flatMap((p, n) => p.cards.map((c) => [c.id, { x: c.x, y: c.y + p.row * back, z: z++, n, col: p.col }] as const)));
  // the band lies over the lower edge of the nearest row, where no rank is
  const marks = zonesOf(cols);
  const tall = Math.max(13, Math.min(20, cw * 0.25));
  const bands = marks.map(({ from, to, move }) => {
    const parts = laid.parts.filter((p) => p.col >= from && p.col <= to && !p.row);
    if (!move || !parts.length) return null;
    const [left, right] = [parts[0].cards[0].x, parts[parts.length - 1].cards[parts[parts.length - 1].cards.length - 1].x];
    const after = laid.parts.find((p) => p.col === to + 1 && !p.row)?.cards[0].x ?? Infinity;
    const wide = Math.min(right + cw, after - 1) - left;
    const up = cols.slice(from, to + 1).every((c) => c.ids.every((id) => sel.has(id)));
    return wide < tall * 2 ? null : <Band key={`band${cols[from].ids[0]}`} move={move} up={up} high={tall} style={{ left: `${half + left - cw / 2 - 1}px`, width: `${wide + 2}px`, bottom: `${4 + cw * 0.1}px` }} />;
  });
  const stand = marks.flatMap((m) => m.stands).map(([id, rank]) => {
    const p = at.get(id)!;
    if (carried?.ids.includes(id)) return null;
    const up = cols[p.col].ids.every((x) => sel.has(x)) ? 'raised' : sel.has(id) ? 'chosen' : '', free = shown(laid, id), x = half + p.x - cw / 2;
    // in the upper right corner, or where the next card lies on that, below the rank: in the row behind on the heart, for the row in front reaches up to it
    return <Stands key={`for${id}`} rank={rank} up={up} style={free >= cw * 0.95 ? { right: `${half * 2 - x - cw * 0.96}px`, bottom: `${4 + p.y + cw * 1.07}px`, height: `${cw * 0.28}px`, fontSize: `${Math.max(9, cw * 0.2)}px` }
      : { left: `${x + 1}px`, bottom: `${4 + p.y + cw * (p.y ? 0.67 : 0.5)}px`, width: `${Math.min(free, cw) - 2}px`, height: `${cw * 0.25}px`, padding: '0', fontSize: `${Math.min(cw * 0.2, (free - 3) / 2.1)}px` }} />;
  });
  return (
    <div ref={box} class={`hand ${laid.strip ? 'stacks' : 'lined'} ${dealt ? 'dealing' : ''} ${carried ? 'moving' : ''}`} style={{ '--cw': `${cw}px`, '--step': `${laid.step}px`, height: `${high - 2}px`, width: `${half * 2}px` }} onPointerDown={down} role="group" aria-label={t('你的牌')} aria-owns={cols.flatMap((c) => c.ids).map((id) => `card-${id}`).join(' ')}>
      {laid.parts.map((p, n) => cols[p.col].own && !marks.find((m) => m.from <= p.col && m.to >= p.col)?.move && <i key={`own${n}`} class="together" style={{ left: `${half + p.cards[0].x - cw / 2}px`, width: `${p.cards[p.cards.length - 1].x - p.cards[0].x + cw * (laid.parts[n + 1]?.row === p.row ? 0.45 : 1)}px`, bottom: `${p.row * back}px`, zIndex: p.row ? 0 : 99 }} />)}
      {/* always in the same order on the page, so that each card glides to its new place */}
      {[...at.keys()].sort((a, b) => b - a).map((id) => {
        const card = cardOf(id);
        const p = at.get(id)!;
        const i = carried ? carried.ids.indexOf(id) : -1;
        const on = swept.value.has(id) ? sweep.current?.on : sel.has(id);
        const [x, y] = i < 0 ? [p.x, p.y] : [carried!.x + (i - (carried!.ids.length - 1) / 2) * cw * 0.34, carried!.y - cw * 0.4];
        return (
          <Face
            key={id}
            id={`card-${id}`}
            card={card}
            level={level}
            data-id={id}
            class={`${rankOfId(id) === 8 ? 'ten' : ''} ${on ? 'chosen' : ''} ${cols[p.col].ids.every((id) => sel.has(id)) ? 'raised' : ''} ${give && !give.includes(card) ? 'barred' : ''} ${cursor.value === id ? 'cursor' : ''} ${i < 0 ? '' : 'carried'}`}
            style={{ transform: `translate(${half + x - cw / 2}px, ${-y}px)`, zIndex: i < 0 ? p.z : 200 + i, animationDelay: `${p.n * 28}ms`, '--from': `${-x}px` }}
            role="checkbox"
            aria-checked={sel.has(id)}
            aria-label={nameOfCard(card)}
            onClick={(e: MouseEvent) => e.detail === 0 && tap(id) /* by a screen reader */}
          />
        );
      })}
      {!carried && bands}
      {stand}
    </div>
  );
}

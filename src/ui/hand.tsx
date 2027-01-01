// One's own cards: how they are sorted, which are chosen, and how fingers, mouse and keys choose them.

import { computed, signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { play } from '../audio';
import type { Card } from '../engine/engine';
import { t } from '../lang';
import { Face, nameOfCard } from './card';
import { engine, prefer, prefs } from './state';
import { stage } from './stage';
import { RANKS } from './words';

/** A card of the two decks: type × 2, and one more for the second of a kind. */
type Id = number;
const cardOf = (id: Id): Card => id >> 1;

export interface Column { ids: Id[]; /** put together by the player */ own: boolean; /** a combination, chosen as a whole */ whole: boolean }

const ids = signal<Id[]>([]);
const own = signal<Id[][]>([]);
const levelNow = signal(0);
export const chosen = signal<ReadonlySet<Id>>(new Set());
export const chosenCards = computed(() => [...chosen.value].map(cardOf).sort((a, b) => a - b));

/** Takes over a hand as the table sees it. Cards that stay keep their place, those that were chosen go first. */
export function take(hand: Card[], level: number) {
  const left = [...hand];
  const keep: Id[] = [];
  for (const id of [...ids.peek()].sort((a, b) => +chosen.peek().has(a) - +chosen.peek().has(b))) {
    const at = left.indexOf(cardOf(id));
    if (at < 0) continue;
    left.splice(at, 1);
    keep.push(id);
  }
  for (const c of left) keep.push(keep.includes(c * 2) ? c * 2 + 1 : c * 2);
  const same = keep.length === ids.peek().length && keep.every((id) => ids.peek().includes(id));
  if (levelNow.peek() !== level) levelNow.value = level;
  if (same) return;
  ids.value = keep;
  own.value = own.peek().map((g) => g.filter((id) => keep.includes(id))).filter((g) => g.length);
  chosen.value = new Set([...chosen.peek()].filter((id) => keep.includes(id)));
}
export function forget() {
  ids.value = [];
  own.value = [];
  chosen.value = new Set();
}

/** How strong each rank is at this level, asked from the engine. */
const order = computed(() => {
  const level = levelNow.value;
  const at = (c: Card) => engine.read([c], level, null)[0].key;
  return Array.from({ length: 54 }, (_, c) => at(c));
});

export const columns = computed<Column[]>(() => {
  const held = new Set(own.value.flat());
  const rest = ids.value.filter((id) => !held.has(id));
  const strength = order.value;
  const bySuit = (a: Id, b: Id) => strength[cardOf(b)] - strength[cardOf(a)] || (cardOf(a) & 3) - (cardOf(b) & 3) || a - b;
  const mine = own.value.map((g) => ({ ids: [...g].sort(bySuit), own: true, whole: true }));
  if (prefs.value.arrange === 'type') {
    const pool = [...rest];
    const groups = engine.sort(rest.map(cardOf), levelNow.value).map((m) => ({
      ids: m.cards.map((c) => pool.splice(pool.findIndex((id) => cardOf(id) === c), 1)[0]).sort(bySuit),
      own: false,
      whole: true,
    }));
    // single cards of one kind would each take a column: they share as many as there is no room for
    return [...mine, ...groups];
  }
  const by = new Map<number, Id[]>();
  for (const id of [...rest].sort(bySuit)) {
    const k = strength[cardOf(id)];
    by.set(k, [...(by.get(k) ?? []), id]);
  }
  const ranks = [...by.values()].map((g) => ({ ids: g, own: false, whole: false }));
  return [...mine, ...(prefs.value.rising ? ranks.reverse() : ranks)];
});

export function choose(cards: Card[]) {
  const pool = [...ids.peek()];
  chosen.value = new Set(cards.map((c) => pool.splice(pool.findIndex((id) => cardOf(id) === c), 1)[0]).filter((id) => id !== undefined));
}
export const clear = () => chosen.peek().size && (chosen.value = new Set());

/** Puts the chosen cards together, or takes them apart if that is what they are. */
export function group() {
  const now = [...chosen.peek()];
  if (!now.length) return;
  const is = own.peek().some((g) => g.length === now.length && now.every((id) => g.includes(id)));
  own.value = [...own.peek().map((g) => g.filter((id) => !now.includes(id))).filter((g) => g.length), ...(is ? [] : [now])];
  clear();
  play('sort');
}
/** What the player has put together stays together. */
export function resort() {
  prefer({ arrange: prefs.peek().arrange === 'rank' ? 'type' : 'rank' });
  play('sort');
}

/** What must be seen of a covered card, as a share of its width: the index in its corner. */
const INDEX = 0.45;
/** Room for the hand, and the size of its cards. */
export function measure(w: number, h: number, big: boolean, cols: number, tallest: number) {
  const room = h * (big ? 0.55 : h < 350 ? 0.465 : 0.475);
  const cw = Math.min(w / (big ? 9.5 : 11), room / (1.4 + (Math.max(tallest, 4) - 1) * INDEX), big ? 116 : 100);
  const step = cols > 1 ? Math.min(cw + 5, (w - 8 - cw) / (cols - 1)) : 0;
  return { cw, step, ch: cw * 1.4, strip: cw * INDEX, high: cw * (1.4 + (Math.max(tallest, 3) - 1) * INDEX) + 8 };
}

const lastTap = { id: -1, at: 0 };
/** A card was touched: it is chosen or not any more, and a combination as a whole. `one` allows only a single card. */
export function touch(id: Id, one: boolean) {
  const column = columns.peek().find((c) => c.ids.includes(id));
  if (!column) return;
  const sel = chosen.peek();
  const next = new Set(sel);
  const now = performance.now();
  const twice = lastTap.id === id && now - lastTap.at < 350;
  Object.assign(lastTap, { id, at: now });
  if (one) {
    next.clear();
    if (!sel.has(id)) next.add(id);
  } else if (twice && !column.whole && column.ids.length > 1) column.ids.forEach((i) => next.add(i));
  else if (column.whole && !column.ids.some((i) => sel.has(i))) column.ids.forEach((i) => next.add(i));
  else if (next.has(id)) next.delete(id);
  else next.add(id);
  chosen.value = next;
  play(next.has(id) ? 'pick' : 'drop');
}
/** A finger went over several. */
export function sweepOver(over: Id[], on: boolean) {
  const next = new Set(chosen.peek());
  // the clock may have played some of them meanwhile
  for (const id of over.filter((id) => ids.peek().includes(id))) if (on) next.add(id); else next.delete(id);
  chosen.value = next;
  play(on ? 'pick' : 'drop');
}

/** A key with a rank on it chooses the next card of this rank, and after the last one none. */
export function byRank(key: string, one: boolean): boolean {
  const rank = RANKS.indexOf(key === '0' || key === '1' ? '10' : key.toUpperCase());
  if (rank < 0) return false;
  const all = columns.peek().flatMap((c) => c.ids).filter((id) => id >> 3 === rank);
  const next = all.find((id) => !chosen.peek().has(id));
  if (next !== undefined) one ? touch(next, one) : sweepOver([next], true);
  else if (all.length) sweepOver(all, false);
  return true;
}

export function Hand({ give, level, width, dealt }: { give?: Card[]; level: number; width: number; dealt: boolean }) {
  const cols = columns.value;
  const sel = chosen.value;
  const tallest = Math.max(1, ...cols.map((c) => c.ids.length));
  const { h } = stage.value;
  const { cw, step, ch, strip } = measure(width, h, prefs.value.big, cols.length, tallest);
  const sweep = useRef<{ ids: Set<Id>; on: boolean } | null>(null);
  const swept = useRef(signal<ReadonlySet<Id>>(new Set())).current;
  const cursor = useRef(signal<[number, number] | null>(null)).current;

  const idAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-id]');
    return el ? Number(el.dataset.id) : null;
  };
  const tap = (id: Id) => touch(id, !!give);
  const down = (e: PointerEvent) => {
    if (e.button) return;
    const id = idAt(e.clientX, e.clientY);
    if (id === null) return;
    (e.target as Element).releasePointerCapture?.(e.pointerId);
    sweep.current = { ids: new Set([id]), on: !sel.has(id) };
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const s = sweep.current;
      if (!s) return;
      const id = idAt(e.clientX, e.clientY);
      if (id !== null && !s.ids.has(id)) {
        s.ids.add(id);
        swept.value = new Set(s.ids);
      }
    };
    const up = (e: PointerEvent) => {
      const s = sweep.current;
      sweep.current = null;
      swept.value = new Set();
      if (!s || e.type === 'pointercancel') return;
      if (s.ids.size === 1 || oneRef.current) return tapRef.current([...s.ids][0]);
      sweepOver([...s.ids], s.on);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    return () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
    };
  }, []);
  const tapRef = useRef(tap);
  tapRef.current = tap;
  const oneRef = useRef(false);
  oneRef.current = !!give;

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.shade') || /INPUT/.test((e.target as Element).tagName)) return;
      const all = columns.peek();
      let [c, r] = cursor.peek() ?? [-1, 0];
      if (e.key === 'ArrowRight') c = Math.min(all.length - 1, c + 1);
      else if (e.key === 'ArrowLeft') c = c < 0 ? all.length - 1 : Math.max(0, c - 1);
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') r += e.key === 'ArrowUp' ? 1 : -1;
      else if (e.key === ' ' && c >= 0 && all[c] && !(e.target as Element).closest?.('button')) {
        e.preventDefault();
        const g = all[c].ids;
        return tapRef.current(g[g.length - 1 - Math.min(r, g.length - 1)]);
      } else {
        if (byRank(e.key, oneRef.current)) e.preventDefault();
        return;
      }
      e.preventDefault();
      c = Math.max(0, c);
      cursor.value = [c, Math.max(0, Math.min((all[c]?.ids.length ?? 1) - 1, r))];
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  const span = cols.length ? step * (cols.length - 1) + cw : 0;
  return (
    <div class={`hand ${dealt ? 'dealing' : ''}`} style={{ '--cw': `${cw}px`, height: `${ch + strip * (tallest - 1) + 6}px`, width: `${span}px` }} onPointerDown={down} role="group" aria-label={t('你的牌')}>
      {cols.map((c, x) => {
        const raised = c.ids.every((id) => sel.has(id));
        return (
          <div key={`${c.own}${c.ids[0]}`} class={`column ${raised ? 'raised' : ''} ${c.own ? 'own' : ''}`} style={{ transform: `translateX(${x * step}px)`, zIndex: x, '--from': `${(span - cw) / 2 - x * step}px` }}>
            {c.ids.map((id, i) => {
              const card = cardOf(id);
              const at = c.ids.length - 1 - i;
              const on = swept.value.has(id) ? sweep.current?.on : sel.has(id);
              const here = cursor.value?.[0] === x && Math.min(cursor.value[1], c.ids.length - 1) === at;
              return (
                <Face
                  key={id}
                  card={card}
                  level={level}
                  data-id={id}
                  class={`${on ? 'chosen' : ''} ${give && !give.includes(card) ? 'barred' : ''} ${here ? 'cursor' : ''}`}
                  style={{ bottom: `${at * strip}px`, zIndex: i, animationDelay: `${x * 28}ms` }}
                  role="checkbox"
                  aria-checked={sel.has(id)}
                  aria-label={nameOfCard(card)}
                  onClick={(e: MouseEvent) => e.detail === 0 && tap(id) /* by a screen reader */}
                />
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

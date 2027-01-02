// What is heard when something happens, found by comparing one scene with the next.

import { effect, signal } from '@preact/signals';
import { play, prepare, say, type Line, type Sound } from '../audio';
import { Kind, Phase, type Move } from '../engine/engine';
import { t } from '../lang';
import { throwOf } from '../scene/throw';
import type { Scene } from '../table/protocol';
import { since } from '../table/settings';
import { live } from './live';
import { prefs, session } from './state';
import { around, FACES, isBomb, panOf, PHRASES, seatsOf, team } from './words';

const SOUNDS: Partial<Record<Kind, Sound>> = {
  [Kind.Pass]: 'pass', [Kind.Straight]: 'straight', [Kind.Tube]: 'play-many', [Kind.FullHouse]: 'play-many', [Kind.Plate]: 'plate', [Kind.Bomb]: 'bomb', [Kind.StraightFlush]: 'flush', [Kind.JokerBomb]: 'kings',
};

/** The last bomb, shown large for a moment. */
export const blast = signal<{ move: Move; at: number; key: number } | null>(null);
/** Who has just played the last card, and as which of them. */
export const gone = signal<{ seat: number; place: number; late: boolean; key: number } | null>(null);
export const bubbles = signal<Record<number, { text: string; face: boolean; key: number; /** typed by somebody: how long it stays, in ms */ stay?: number }>>({});
// what is in the air belongs to the table that one leaves, and not to the next one
effect(() => {
  session.value;
  blast.value = gone.value = null;
  bubbles.value = {};
});

let count = 0;
export function bubble(seat: number, what: number, face_ = -1, pan = 0) {
  const face = what < FACES.length;
  const text = face ? FACES[what] : PHRASES[what - FACES.length];
  if (!text) return;
  const key = ++count;
  bubbles.value = { ...bubbles.peek(), [seat]: { text, face, key } };
  if (!face && prefs.peek().voice && face_ >= 0) say(face_, `say${what - FACES.length}`, { pan });
  else play('say');
  setTimeout(() => {
    if (bubbles.peek()[seat]?.key !== key) return;
    const { [seat]: _, ...rest } = bubbles.peek();
    bubbles.value = rest;
  }, 3200);
}

/** Somebody knocks for whoever is to play. */
export function knock(seat: number) {
  const key = ++count;
  bubbles.value = { ...bubbles.peek(), [seat]: { text: t('该你了'), face: false, key } };
  setTimeout(() => {
    if (bubbles.peek()[seat]?.key !== key) return;
    const { [seat]: _, ...rest } = bubbles.peek();
    bubbles.value = rest;
  }, 3200);
}

/** A sentence that somebody typed stays as long as it takes to read. */
export function speech(seat: number, text: string, pan = 0) {
  const key = ++count;
  const stay = Math.min(10_000, 3000 + [...text].length * 140);
  bubbles.value = { ...bubbles.peek(), [seat]: { text, face: false, key, stay } };
  play('say', { pan });
  setTimeout(() => {
    if (bubbles.peek()[seat]?.key !== key) return;
    const { [seat]: _, ...rest } = bubbles.peek();
    bubbles.value = rest;
  }, stay + 400);
}

/** Chance, so that nobody says the same after every trick. */
const maybe = (p: number) => Math.random() < p;
let chatted = 0;

export function react(before: Scene | null, now: Scene) {
  const [a, b] = [before?.look, now.look];
  const voice = prefs.peek().voice;
  const faces = now.seats.map((s) => s.face);
  if (voice && (!before || before.seats.some((s, i) => s.face !== faces[i]))) prepare(faces);
  if (!b) {
    const here = (s: Scene | null) => s?.seats.filter((x) => x.kind === 'person' && x.here).length ?? 0;
    if (before && !before.look && here(now) !== here(before)) play(here(now) > here(before) ? 'join' : 'leave');
    return;
  }
  const n = now.seats.length;
  const pan = (seat: number) => panOf(around(seat, b.me, n), n);
  const tell = (seat: number, line: Line, urgent = false) => say(faces[seat], line, { pan: pan(seat), urgent });
  /** Something that need not be said: only from robots, and not all the time. */
  const chat = (seat: number, line: Line, p: number) => {
    if (voice !== 2 || now.seats[seat].kind !== 'robot' || Date.now() - chatted < 9000 || !maybe(p)) return;
    chatted = Date.now();
    tell(seat, line);
  };
  const fresh = !a || a.round !== b.round || a.me !== b.me;
  const wasOver = a && a.phase >= Phase.RoundOver;
  if (fresh && b.log.length === 0) {
    play('deal');
    bubbles.value = {};
    gone.value = null;
  }
  for (const { p, m } of fresh ? [] : since(a!, b)) {
    const bomb = isBomb(m);
    // on the stage the cards are heard when they come down
    if (!live.peek() || m.kind === Kind.Pass) play(SOUNDS[m.kind] ?? (m.cards.length > 1 ? 'play-many' : 'play'), { pan: pan(p), delay: m.kind === Kind.Pass ? 0 : 0.2 }); // when they come down
    else if (m.kind === Kind.StraightFlush || m.kind === Kind.JokerBomb || m.kind === Kind.Straight || m.kind === Kind.Plate) play(SOUNDS[m.kind]!, { pan: pan(p), delay: throwOf(m).first - 0.02 });
    if (bomb) blast.value = { move: m, at: around(p, b.me, n), key: ++count };
    const last = b.left[p] === 0;
    if (voice === 2 || (voice && bomb)) say(faces[p], m, { level: b.level, pan: pan(p), urgent: bomb });
    if (bomb && a!.lastPlayer !== null && team(a!.lastPlayer) !== team(p)) chat(a!.lastPlayer, 'cross', 0.5);
    else if (!last && m.kind !== Kind.Pass && m.cards.length >= 5) chat((p + 2) % n, 'ally', bomb ? 0.5 : 0.12);
  }
  if (!fresh && b.phase <= Phase.Play) {
    for (const s of seatsOf(n)) {
      const [x, y] = [a!.left[s], b.left[s]];
      if (y === null || y === 0 || x === y) continue;
      // when somebody comes down to where it is told, and once more for the last two
      if (voice && b.log.at(-1)?.p === s && (x === null || y <= 2 || (x ?? 27) > b.rules[2])) tell(s, `left${y}`);
    }
    if (b.finished.length > a!.finished.length) {
      const late = !!b.log.length && isBomb(b.log.at(-1)!.m);
      play('out', { delay: late ? 1.1 : 0.4 });
      gone.value = { seat: b.finished.at(-1)!, place: b.finished.length - 1, late, key: ++count };
    }
    if (b.relay && !a!.relay) gone.value = null;
    if (voice && b.relay && !a!.relay) tell(b.current, 'wind');
    const mine = b.current === b.me && (a!.current !== b.me || a!.phase !== b.phase);
    if (mine) play('turn', { delay: 0.1 });
  } else if (fresh && b.current === b.me) play('turn', { delay: 1.1 });
  if (voice && b.anti && !a?.anti && !b.log.length) tell((b.current + 1) % n, 'resist');
  if (voice && a && b.tribute.length > a.tribute.length && b.tribute.at(-1)!.back) tell(b.tribute.at(-1)!.from, 'tribute');
  if (b.result && !wasOver) {
    const won = (b.result.over ? b.winner : b.result.team) === team(b.me);
    play(b.result.over ? (won ? 'match' : 'lose') : won ? 'win' : 'lose', { delay: 0.5 });
    if (b.result.over && live.peek()) play('crack', { delay: 1.2 });
    if (voice) {
      const [first, last] = [b.result.order[0], b.result.order.at(-1)!];
      const here = session.peek();
      const then = (seat: number, line: Line, ms: number) => setTimeout(() => session.peek() === here && tell(seat, line), ms);
      then(first === b.me ? (b.me + 2) % n : first, 'won', 900);
      if (voice === 2 && last !== b.me) then(last, 'lost', 1000);
    }
  }
}

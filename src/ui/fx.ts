// What is heard when something happens, found by comparing one scene with the next.

import { signal } from '@preact/signals';
import { callOf, play, speak, type Sound } from '../audio';
import { Kind, Phase, type Move } from '../engine/engine';
import type { Scene } from '../table/protocol';
import { prefs } from './state';
import { around, FACES, isBomb, PHRASES, team } from './words';

const PAN = [0, 0.6, 0, -0.6];
const SOUNDS: Partial<Record<Kind, Sound>> = {
  [Kind.Pass]: 'pass', [Kind.Straight]: 'straight', [Kind.Tube]: 'play-many', [Kind.FullHouse]: 'play-many', [Kind.Plate]: 'plate', [Kind.Bomb]: 'bomb', [Kind.StraightFlush]: 'flush', [Kind.JokerBomb]: 'kings',
};
const NUMBERS = ['零', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十'];

/** The last bomb, shown large for a moment. */
export const blast = signal<{ move: Move; at: number; key: number } | null>(null);
export const bubbles = signal<Record<number, { text: string; face: boolean; key: number }>>({});

let count = 0;
export function bubble(seat: number, what: number) {
  const face = what < FACES.length;
  const text = face ? FACES[what] : PHRASES[what - FACES.length];
  if (!text) return;
  const key = ++count;
  bubbles.value = { ...bubbles.peek(), [seat]: { text, face, key } };
  play('say');
  setTimeout(() => {
    if (bubbles.peek()[seat]?.key !== key) return;
    const { [seat]: _, ...rest } = bubbles.peek();
    bubbles.value = rest;
  }, 3200);
}

export function react(before: Scene | null, now: Scene) {
  const [a, b] = [before?.look, now.look];
  if (!b) {
    const here = (s: Scene | null) => s?.seats.filter((x) => x.kind === 'person' && x.here).length ?? 0;
    if (before && !before.look && here(now) !== here(before)) play(here(now) > here(before) ? 'join' : 'leave');
    return;
  }
  const fresh = !a || a.round !== b.round || a.me !== b.me;
  const wasOver = a && a.phase >= Phase.RoundOver;
  if (fresh && b.log.length === 0) {
    play('deal');
    bubbles.value = {};
  }
  const voice = prefs.peek().voice;
  for (const { p, m } of fresh ? [] : b.log.slice(a!.log.length)) {
    const at = around(p, b.me);
    play(SOUNDS[m.kind] ?? (m.cards.length > 1 ? 'play-many' : 'play'), { pan: PAN[at] });
    if (voice === 2) speak(callOf(m, b.level));
    else if (voice === 1 && isBomb(m)) speak(callOf(m, b.level));
    if (isBomb(m)) blast.value = { move: m, at, key: ++count };
  }
  if (!fresh && b.phase <= Phase.Play) {
    for (const s of [0, 1, 2, 3]) {
      const [x, y] = [a!.left[s], b.left[s]];
      if (s === b.me || y === null || y === 0 || x === y) continue;
      // when somebody comes down to where it is told, and once more for the last two
      if (voice && b.log.at(-1)?.p === s && (x === null || y <= 2 || (x ?? 27) > b.rules[2])) speak(`${now.seats[s].name}，还剩${NUMBERS[y] ?? y}张`, { urgent: true });
    }
    if (b.finished.length > a!.finished.length) play('out', { delay: 0.15 });
    const mine = b.current === b.me && (a!.current !== b.me || a!.phase !== b.phase);
    if (mine) play('turn', { delay: 0.1 });
  } else if (fresh && b.current === b.me) play('turn', { delay: 1.1 });
  if (b.result && !wasOver) {
    const won = b.result.team === team(b.me);
    play(b.result.over ? (won ? 'match' : 'lose') : won ? 'win' : 'lose', { delay: 0.5 });
  }
}

// Who comes and who goes: said for a moment, as there is a robot on the seat right away and the table looks as full as before.

import { computed, effect, signal } from '@preact/signals';
import { asSeated, changes } from '../comings';
import { t } from '../lang';
import type { Scene, Sitter } from '../table/protocol';
import { queue, session } from './state';

const told = signal<{ text: string; at: number } | null>(null);
let later: ReturnType<typeof setTimeout> | undefined;
const scene = computed(() => session.value?.link.scene.value ?? null);
let last: { session: unknown; scene: Scene } | null = null;
effect(() => {
  const [s, now] = [session.value, scene.value];
  const was = last?.session === s?.link ? last?.scene : null;
  last = s && now ? { session: s.link, scene: now } : null;
  const text = was && now ? changes(was, now) : '';
  if (text) say(text);
  else if (!s) told.value = null;
});
function say(text: string) {
  told.value = { text, at: Date.now() };
  clearTimeout(later);
  later = setTimeout(() => (told.value = null), 6000);
}
let waited: string[] = [];
effect(() => {
  const now = queue.value;
  const more = now.length > waited.length ? now.at(-1)! : '';
  waited = now;
  if (more) say(t('{names}在等位子', { names: more }));
});

/** Who played a round, for as long as its result is shown: whoever leaves then still has the place they came in at. */
let round: { link: unknown; result: string; seats: Sitter[] } | null = null;
export function asPlayed(now: Scene): Scene {
  const { look } = now;
  if (!look?.result) return now;
  const link = session.peek()?.link;
  const result = `${look.round} ${look.result.order} ${look.result.after}`;
  if (round?.link !== link || round?.result !== result) round = { link, result, seats: [...now.seats] };
  return { ...now, seats: asSeated(round.seats, now.seats) as Scene['seats'] };
}

export const Comings = () => told.value && <p class="comings" role="status" key={told.value.at}>{told.value.text}</p>;

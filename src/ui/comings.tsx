// Who comes and who goes: said for a moment, as there is a robot on the seat right away and the table looks as full as before.

import { computed, effect, signal } from '@preact/signals';
import { asSeated, changes } from '../comings';
import { t } from '../lang';
import type { Scene, Sitter } from '../table/protocol';
import { left, queue, session, unheard } from './state';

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
function say(text: string, ms = 6000) {
  told.value = { text, at: Date.now() };
  clearTimeout(later);
  later = setTimeout(() => (told.value = null), ms);
}
let waited: string[] = [];
effect(() => {
  const now = queue.value;
  const more = now.length > waited.length ? now.at(-1)! : '';
  waited = now;
  if (more) say(t('{names}正在排队', { names: more }));
});

effect(() => void (unheard.value && say(t('新名字还没有同步，其他人看到的仍是旧名字'))));

// The table is gone with this device. Only some browsers say how much is left in it.
interface Battery extends EventTarget { level: number; charging: boolean }
const LOW = 0.15;
void (navigator as { getBattery?: () => Promise<Battery> }).getBattery?.().then((b) => {
  let told = false;
  const look = () => {
    if (b.charging || b.level > LOW) return void (told = false);
    if (told || !session.peek()?.door || !left().length) return;
    told = true;
    say(t('本机电量只剩 {n}%。关机后牌局会中断，请及时充电。', { n: Math.round(b.level * 100) }), 12_000);
  };
  for (const e of ['levelchange', 'chargingchange']) b.addEventListener(e, look);
  // or when somebody comes
  effect(() => (void session.value?.link.scene.value, look()));
}, () => {});

/** Who played a round, for as long as its result is shown: whoever leaves then still has the place they came in at. */
let round: { link: unknown; result: string; seats: Sitter[] } | null = null;
export function asPlayed(now: Scene): Scene {
  const { look } = now;
  if (!look?.result) return now;
  const link = session.peek()?.link;
  const result = `${look.round} ${look.result.order} ${look.result.after}`;
  if (round?.link !== link || round?.result !== result) round = { link, result, seats: [...now.seats] };
  return { ...now, seats: asSeated(round.seats, now.seats) };
}

export const Comings = () => told.value && <p class="comings" role="status" key={told.value.at}>{told.value.text}</p>;

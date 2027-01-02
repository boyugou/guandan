// Who comes and who goes: said for a moment, as there is a robot on the seat right away and the table looks as full as before.

import { computed, effect, signal } from '@preact/signals';
import type { Seat } from '../engine/engine';
import { asSeated, changes } from '../comings';
import { Phase } from '../engine/engine';
import { t } from '../lang';
import type { Scene, Sitter } from '../table/protocol';
import { wanted } from '../table/settings';
import { changed } from './rules';
import { mayCount, mayHint, mayRecall } from './words';
import { left, queue, session, unheard, unkept } from './state';

export const told = signal<{ text: string; at: number } | null>(null);
let later: ReturnType<typeof setTimeout> | undefined;
const scene = computed(() => session.value?.link.scene.value ?? null);
let last: { session: unknown; scene: Scene } | null = null;
effect(() => {
  const [s, now] = [session.value, scene.value];
  const was = last?.session === s?.link ? last?.scene : null;
  last = s && now ? { session: s.link, scene: now } : null;
  const text = was && now ? changes(was, now) : '';
  const end = was && now ? early(was, now) : '';
  if (end) say(end, 9000);
  else if (text) say(text);
  else if (!s) told.value = null;
});
/** The host has said that the match ends soon, or that it does not. */
function early({ settings: a, look: was }: Scene, { settings: b, look }: Scene): string {
  if (!was || !look || (a.early === undefined) === (b.early === undefined)) return '';
  if (b.early !== undefined) return look.round === b.rules.rounds ? t('房主决定：打完这一副就结束，级数高的队获胜') : t('房主决定：再打一副就结束，级数高的队获胜');
  // a match that is over has nothing to take back
  return was.round === look.round && was.phase !== Phase.MatchOver && look.phase !== Phase.MatchOver ? t('房主决定：不提前结束，继续打') : '';
}
export function say(text: string, ms = 6000) {
  told.value = { text, at: Date.now() };
  clearTimeout(later);
  later = setTimeout(() => (told.value = null), ms);
}
/** The rules and what may be looked up, before the host began to change it in this match. Whoever changes it knows it already. */
let before: { link: unknown; may: ReturnType<typeof wanted> } | null = null;
let settled: ReturnType<typeof setTimeout> | undefined;
effect(() => {
  const now = scene.value, link = session.value?.link;
  if (!now?.look || session.value?.table) return void (before = null);
  const may = wanted(now.settings);
  if (before?.link !== link) before = { link, may };
  clearTimeout(settled);
  const { recall, counter, hint, rules } = before!.may;
  const others = changed(rules, may.rules);
  if (may.recall === recall && may.counter === counter && may.hint === hint && !others.length) return;
  // until they have made up their mind
  settled = setTimeout(() => {
    before = { link, may };
    say(t('房主修改了设置，下一副生效：{what}', { what: [may.counter !== counter && mayCount(may.counter), may.recall !== recall && mayRecall(may.recall), may.hint !== hint && mayHint(may.hint), ...others].filter(Boolean).join(t('，')) }), 9000);
  }, 1200);
});
// otherwise one finds out when the match is gone
effect(() => void (unkept.value && session.peek()?.table && say(t('牌局没有保存成功，本机空间可能已满。关闭页面后，这场牌局无法继续。'), 12_000)));
let waited: string[] = [];
effect(() => {
  const now = queue.value;
  const more = now.length > waited.length ? now.at(-1)! : '';
  waited = now;
  if (more) say(t('{names}正在排队', { names: more }));
});

effect(() => void (unheard.value && say(t('新昵称还没有同步，其他人看到的仍是旧昵称'))));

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
let round: { link: unknown; result: string; seats: Sitter[]; me: Seat } | null = null;
export function asPlayed(now: Scene): Scene {
  const { look } = now;
  if (!look?.result) return now;
  const link = session.peek()?.link;
  const result = `${look.round} ${look.result.order} ${look.result.after}`;
  if (round?.link !== link || round?.result !== result) round = { link, result, seats: [...now.seats], me: look.me };
  return { ...now, look: { ...look, me: round.me }, seats: asSeated(round.seats, now.seats) };
}
/** The result is told from where one sat, also after the host has changed the seats: who is there now, and ready, stays as it is. */
export const fromSeat = (now: Scene): Scene => {
  const { look } = asPlayed(now);
  return look?.me === now.look?.me ? now : { ...now, look };
};

export const Comings = () => told.value && <p class="comings" role="status" key={told.value.at}>{told.value.text}</p>;

// One's turn while one looks elsewhere. The tab says it in its title, and after a while without a touch the chime comes a
// second time, stronger, and never a third time. On coming back one is told what was played meanwhile. The others are told
// that one is away, and may knock.

import { computed, effect, signal } from '@preact/signals';
import { hasPeople, missed, patience, waitsFor, type Missed } from '../away';
import { play } from '../audio';
import { Phase, type Seat } from '../engine/engine';
import { t } from '../lang';
import type { Scene } from '../table/protocol';
import { NUDGE } from '../table/table';
import { buzz } from './buzz';
import { knock } from './fx';
import { IconButton } from './kit';
import { out } from './out';
import { blocked } from '../mutes';
import { canHost, invite, prefs, roomFailed, session } from './state';

const scene = computed(() => session.value?.link.scene.value ?? null);
const hidden = signal(document.hidden);
document.addEventListener('visibilitychange', () => (hidden.value = document.hidden));

const wanted = computed(() => (scene.value ? waitsFor(scene.value) : null));
effect(() => {
  const what = hidden.value ? wanted.value : null;
  document.title = (what === 'play' ? `${t('轮到你了')} · ` : what === 'ready' ? `${t('都在等你')} · ` : '') + t('掼蛋');
});

/** Whether the table has one down as away: not once a card came from here, also one that the page played by itself, nor on a new line. */
const noted = computed(() => {
  const s = scene.value;
  const own = s?.seats.find((_, i) => i === s.me);
  return own?.kind === 'person' ? own.away : undefined;
});
// The others learn that one is away: at once, and again for as long as the table has it otherwise. One of an older version
// has nothing down.
effect(() => {
  const on = hidden.value, was = noted.value;
  const link = session.value?.link;
  if (link?.state.value === 'open' && was !== undefined && was !== on) link.ask({ do: 'away', on });
});

// ---- the second call ----

/** Shown large for a moment: nobody has touched anything since the turn began. */
export const called = signal(0);
let timer: ReturnType<typeof setTimeout> | undefined;
/** The turn that is waited for, and whether its second call has been. */
let turn: { of: string; done: boolean } | null = null;
let touched = 0;
/** Louder than the first, twice, and felt where a device can do that. Also for a friend who knocks. */
export function call() {
  play('turn', { gain: 1.7 });
  play('turn', { gain: 1.7, delay: 0.45 });
  buzz([70, 90, 140]);
  called.value = Date.now();
}
function again(ms: number, wait = ms, woken = false) {
  clearTimeout(timer);
  const due = Date.now() + wait;
  timer = setTimeout(() => {
    if (!turn || turn.done) return;
    const rest = touched + ms - Date.now();
    if (rest > 50) return void again(ms, rest);
    // much too late: a phone that was stopped has just been opened, and hears of that only after this
    if (!woken && document.hidden && Date.now() - due > 3000) return void again(ms, 500, true);
    turn.done = true;
    call();
  }, wait);
}
// whoever comes back is looking, and has the whole time anew
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) touched = Date.now();
});
effect(() => {
  const s = scene.value;
  const look = s?.look;
  const of = s && look && wanted.value === 'play' && hasPeople(s) && prefs.value.recall ? `${look.round} ${s.turn}` : null;
  const ms = patience(s?.settings.clock ?? 0) * 1000;
  if (!of || !ms) {
    clearTimeout(timer);
    turn = null;
    called.value = 0;
  } else if (turn?.of !== of) {
    turn = { of, done: false };
    touched = Date.now();
    called.value = 0;
    again(ms);
  }
});
for (const e of ['pointerdown', 'pointermove', 'keydown']) addEventListener(e, () => {
  touched = Date.now();
  if (called.peek()) called.value = 0;
}, { capture: true, passive: true });

// ---- knocking ----

/** A table of an older version knows nothing of it. */
function canKnock(s: Scene | null) {
  return !!s?.seats.some((x) => x.kind === 'person' && x.away !== undefined);
}
/** Since when somebody else is waited for, and when it was knocked for them: as the table counts it, or a little later. */
const wait = signal<{ turn: string; seat: number; since: number; knocks: number[] } | null>(null);
/** Goes on while there is something to wait for. */
const now = signal(0);
effect(() => {
  const s = scene.value;
  const look = s?.look;
  const who = look && s.me !== null && look.phase <= Phase.Play && look.current !== look.me ? s!.seats[look.current] : null;
  const old = wait.peek();
  if (!who || who.kind !== 'person' || !who.here || who.auto || !canKnock(s)) return void (old && (wait.value = null));
  const turn = `${look!.round} ${s!.turn}`;
  // the table knows better than a page that has just been loaded anew
  const { ms, knocks } = s!.waited ?? { ms: 0, knocks: [] };
  if (old?.turn !== turn || s!.waited) wait.value = { turn, seat: look!.current, since: Date.now() - ms, knocks: knocks.map((k) => Date.now() - k) };
});
effect(() => {
  if (!wait.value) return;
  const beat = setInterval(() => (now.value = Date.now()), 1000);
  return () => clearInterval(beat);
});
/** Somebody has knocked. Whoever is blocked here does not ring. */
export function knocked(seat: number) {
  const s = scene.peek();
  const who = s?.seats[seat];
  const w = wait.peek();
  if (w) wait.value = { ...w, knocks: [...w.knocks, Date.now()] };
  if (!s?.look || who?.kind !== 'person' || (blocked.peek().has(who.id) && seat !== s.look.me)) return;
  // over one's own hand it would read as if it were one's own turn
  if (seat !== s.look.me) knock(who.id);
  if (s.look.current === s.look.me) call();
}
/** At a table of six no robot takes over: whose turn it is while nobody is there. The match stands still until then. */
const nobody = computed<Seat | null>(() => {
  const s = scene.value, look = s?.look;
  if (!look || look.phase > Phase.Play || s!.seats.length < 5) return null;
  const who = s!.seats[look.current];
  return who.kind === 'empty' ? (who.auto ? null : look.current) : who.kind === 'person' && !who.here && !who.auto ? look.current : null;
});
/** Somebody is waited for so long that it is said, in the place for words above the hand. */
/** The match stands still for an empty seat: how somebody gets there is said before anything else. */
export const vacant = computed(() => nobody.value !== null);
export const waits = computed(() => nobody.value !== null || !!wait.value && now.value - wait.value.since > NUDGE.after + 500);
const opening = signal(false);
export function Waiting() {
  const empty = nobody.value;
  if (empty !== null) {
    const { name } = scene.value!.seats[empty];
    const { table, door } = session.value!;
    // a match that is gone on with after its room was closed: nobody can come back by themselves
    const shut = table && !door && canHost();
    return (
      <p class="waits" role="status">{shut ? (roomFailed.value ? t('开房间失败') : t('房间已关闭')) : name ? t('{name}掉线了，正在等待重新连接', { name }) : t('有一个空座位，正在等人加入')}
        {shut && <button type="button" disabled={opening.value} onClick={async () => {
          play('tap');
          opening.value = true;
          await invite();
          opening.value = false;
        }}>{t('邀请好友')}</button>}
        {table && <button type="button" onClick={() => (play('tap'), table.stand(empty, true))}>{t('托管')}</button>}
      </p>
    );
  }
  const w = wait.value;
  const who = w && scene.value!.seats[w.seat];
  if (who?.kind !== 'person') return null;
  const again = w!.knocks.length < NUDGE.most && now.value - (w!.knocks.at(-1) ?? 0) > NUDGE.pause + 500;
  return (
    <p class="waits" role="status">{out.value.has(who.id) ? t('{name}暂时离开', { name: who.name }) : t('等 {names}', { names: who.name })}
      {again && <button type="button" onClick={() => (play('tap'), session.peek()?.link.ask({ do: 'nudge' }))}>{t('提醒')}</button>}
      {!again && w!.knocks.length > 0 && <small>{t('已提醒')}</small>}
    </p>
  );
}

// ---- what was missed ----

/** Away for so long that something may have been missed, in ms. */
const LONG = 4000;
const back = signal<Missed | null>(null);
/** The trick at which looking back begins, once it is asked for. */
export const lookBack = signal<number | null>(null);
let left: { scene: Scene; link: unknown; at: number } | null = null;
let later: ReturnType<typeof setTimeout> | undefined;
effect(() => {
  const gone = hidden.value;
  const s = session.peek();
  const now = scene.peek();
  clearTimeout(later);
  if (gone) {
    left = s && now?.look && now.me !== null && hasPeople(now) ? { scene: now, link: s.link, at: Date.now() } : null;
    back.value = null;
    return;
  }
  if (!left || Date.now() - left.at < LONG) return void (left = null);
  // the line may have to come back first
  const was = left;
  left = null;
  const until = Date.now() + 15_000;
  const see = () => {
    const s = session.peek();
    if (!s || s.link !== was.link || document.hidden) return;
    const now = s.link.scene.peek();
    if (s.link.state.peek() !== 'open' || Date.now() < until - 14_000) {
      if (Date.now() < until) later = setTimeout(see, 300);
      return;
    }
    if (!now?.look || now.look.result) return;
    back.value = missed(was.scene.look!, now.look);
    later = setTimeout(() => (back.value = null), 12_000);
  };
  see();
});

/** The button for looking back, and under it what one has missed. */
export function PastButton({ may, disabled, onClick }: { may: boolean; disabled: boolean; onClick: () => void }) {
  const m = back.value;
  const text = m && (m.round ? t('你离开期间，已打到第 {n} 副', { n: m.round }) : t('你离开期间打了 {n} 手', { n: m.plays }) + (m.mine ? t('，替你出了 {n} 手', { n: m.mine }) : ''));
  const open = () => {
    if (m?.trick != null) lookBack.value = m.trick;
    back.value = null;
    onClick();
  };
  if (!may && !text) return null;
  return (
    <span class="look-back">
      {may && <IconButton name="past" label={t('回看出牌')} disabled={disabled} onClick={open} />}
      {text && (may && m.trick !== null ? <button type="button" class="news" onClick={() => (play('tap'), open())}>{text}<b>{t('查看')}</b></button> : <span class="news" role="status">{text}</span>)}
    </span>
  );
}

/** It is one's turn, and nothing has been touched for a while: over the hand, where it is to be played from. */
export const Called = () => called.value ? <p class="called" role="status" key={called.value}>{t('轮到你了')}</p> : null;

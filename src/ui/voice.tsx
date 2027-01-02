// The microphone, the signs of those who speak, and muting them: only in rooms on the web, and only when asked for.

import { computed, effect, signal, untracked } from '@preact/signals';
import { duck } from '../audio';
import type { Seat } from '../engine/engine';
import { t } from '../lang';
import { asGuest, atTable, canTalk, type Trouble, type Voice } from '../net/voice';
import { IconButton } from './kit';
import { session } from './state';
import { beside, news as rooms, silence, silent, takeOver } from './together';
import { around } from './words';

/** One for each room that one is in. */
export const voice = signal<Voice | null>(null);
effect(() => {
  const s = session.value;
  const web = s?.door?.web.value;
  if (!s || !canTalk() || !(s.way ? s.way.voiceAllowed.value : web?.allowDirect)) return;
  // not by their names: those change with the language, and when somebody of the same name comes
  const name = (seat: number) => {
    const who = s.link.scene.value?.seats[seat];
    return who?.kind === 'person' ? who.id : '';
  };
  const sits = (seat: number) => {
    const p = s.link.scene.value?.seats[seat];
    return p?.kind === 'person' ? { place: p.place, loud: p.loud } : { place: -1, loud: false };
  };
  const take = () => void (silent.peek() && takeOver());
  // what it reads while it is made is no reason to make it anew
  const v = untracked(() => (s.way ? asGuest(s.way, name, take, sits) : atTable(web!, s.door!, () => s.link.scene.peek()?.me ?? 0, name, sits, take)));
  voice.value = v;
  return () => {
    v.close();
    voice.value = null;
  };
});

// somebody else in the room has taken the sound over, and the microphone with it
effect(() => {
  if (silent.value) untracked(() => voice.value?.hush());
});

/** As seats, oneself too. One microphone serves a whole room, and nobody knows who of them it was. */
const speakers = computed(() => {
  const scene = session.value?.link.scene.value ?? null;
  return new Set([...(voice.value?.speaking.value ?? [])].map((s) => (s < 0 ? scene?.me ?? 0 : s)).flatMap((s) => [s, ...beside(scene, s)]));
});
// while people talk the robots and everything else speak lower
let later: ReturnType<typeof setTimeout> | undefined;
effect(() => {
  clearTimeout(later);
  if (speakers.value.size) duck(true);
  else later = setTimeout(() => duck(false), 1200);
});
/** The same, counted from one's own seat to the right. */
export const talking = computed(() => new Set([...speakers.value].map((s) => around(s, session.value?.link.scene.value?.me ?? 0, session.value?.link.scene.value?.seats.length ?? 4))));
export const speaks = (seat: Seat) => speakers.value.has(seat);

const NEWS: Record<Trouble, () => string> = {
  refused: () => t('没有用话筒的权限。在浏览器或系统的设置里允许，再点一次。'),
  missing: () => t('没找到话筒，或者别的程序占着它。'),
  app: () => t('应用里还开不了话筒，只能听朋友说。'),
  soon: () => t('正在和朋友直接连线，一通话筒就自己打开。'),
  never: () => t('没能和朋友直接连上，话筒先关了。牌照常打，过一会儿可以再试。'),
  taken: () => t('话筒被电话或别的程序占着，它一放开就接着用。'),
  gone: () => t('话筒断开了，已经关上。再点一下重新打开。'),
  still: () => t('话筒开着，但没有声音进来。看看它是不是被关了静音。'),
  touch: () => t('朋友在说话。点一下屏幕就能听到。'),
  cut: () => t('和朋友的连线断了，暂时听不到说话，正在重新连。'),
  far: () => t('还没和朋友直接连上，话传不过去。牌照常打。'),
};
/** Talking on and off. Not there while nobody is there to talk to. */
export function MicButton() {
  const v = voice.value;
  const scene = session.value?.link.scene.value;
  if (!scene || scene.seats.filter((s) => s.kind === 'person').length < 2) return null;
  if (silent.value || !v) {
    // without voices there is only something to say to people who sit together
    if (!silent.value && !rooms.value) return null;
    return (
      <span class="mic quiet">
        <IconButton name={silent.value ? 'hushed' : 'heard'} label={silent.value ? silence() : rooms.value!} onClick={() => silent.value && takeOver()} />
        {rooms.value && (silent.value ? <button type="button" class="news" onClick={takeOver}><span role="status">{rooms.value}</span> <b>{t('换这台出声')}</b></button> : <span class="news" role="status">{rooms.value}</span>)}
      </span>
    );
  }
  const mic = v.mic.value;
  const on = mic === 'on';
  const why = v.trouble.value;
  const news = why ? NEWS[why]() : rooms.value;
  return (
    <span class={`mic ${mic} ${v.lost.value || v.held.value ? 'lost' : v.speaking.value.has(-1) ? 'loud' : ''}`}>
      <IconButton name={(on && !v.held.value) || mic === 'waiting' ? 'mic' : 'micOff'} on={on} label={on ? t('关话筒') : mic === 'waiting' ? t('正在连线，再点一下就不开了') : t('开话筒，和朋友说话')} onClick={() => void v.toggle()} />
      {news && <span class="news" role="alert">{news}</span>}
    </span>
  );
}
/** Beside the name of somebody whose microphone is open: they are heard, or not any more after a tap. */
export function Ear({ seat, name }: { seat: Seat; name: string }) {
  const v = voice.value;
  if (!v?.open.value.has(seat)) return null;
  const off = v.muted.value.has(seat);
  const blocked = v.blockedSeats.value.has(seat);
  return (
    <button type="button" class={`ear ${off ? 'off' : ''} ${speaks(seat) ? 'loud' : ''}`} aria-pressed={off} disabled={blocked} aria-label={blocked ? t('语音已屏蔽') : off ? t('听{name}说话', { name }) : t('不听{name}说话', { name })}
      onPointerDown={(e) => e.stopPropagation()} onClick={(e) => (e.stopPropagation(), v.mute(seat))}><i /><i /><i /></button>
  );
}

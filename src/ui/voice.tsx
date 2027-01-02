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

// whoever is not in the room any more does not sit there with an open microphone
effect(() => {
  const state = session.value?.link.state.value ?? 'open';
  if (state === 'open' || state === 'lost' || state === 'joining') return;
  untracked(() => {
    voice.value?.hush();
    if (voice.value) voice.value.trouble.value = null;
  });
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
  refused: () => t('没有麦克风权限。请在浏览器或系统设置中允许，然后再点一次。'),
  missing: () => t('没有找到麦克风，或麦克风正被其他应用占用。'),
  app: () => t('应用暂不支持麦克风，只能收听好友说话。'),
  soon: () => t('正在连接语音，连接后麦克风会自动打开。'),
  never: () => t('设备之间无法直接连接，语音不可用，麦克风已关闭。打牌不受影响。'),
  taken: () => t('麦克风正被电话或其他应用占用，结束后会自动恢复。'),
  gone: () => t('麦克风已断开。点击重新打开。'),
  still: () => t('麦克风已打开，但没有收到声音。请检查麦克风是否静音。'),
  touch: () => t('好友正在说话，点击屏幕即可收听。'),
  cut: () => t('语音连接已断开，正在重新连接。'),
  far: () => t('语音还没有连接，好友听不到你说话。打牌不受影响。'),
};
/** Talking on and off. Not there while nobody is there to talk to. */
export function MicButton() {
  const v = voice.value;
  const scene = session.value?.link.scene.value;
  // the table hears nobody who has no seat
  if (!scene || scene.me === null || scene.seats.filter((s) => s.kind === 'person').length < 2) return null;
  if (silent.value || !v) {
    // without voices there is only something to say to people who sit together
    if (!silent.value && !rooms.value) return null;
    return (
      <span class="mic quiet">
        <IconButton name={silent.value ? 'hushed' : 'heard'} label={silent.value ? silence() : rooms.value!} onClick={() => silent.value && takeOver()} />
        {rooms.value && (silent.value ? <button type="button" class="news" onClick={takeOver}><span role="status">{rooms.value}</span> <b>{t('改用本机播放')}</b></button> : <span class="news" role="status">{rooms.value}</span>)}
      </span>
    );
  }
  const mic = v.mic.value;
  const on = mic === 'on';
  const why = v.trouble.value;
  const news = why ? NEWS[why]() : rooms.value;
  return (
    <span class={`mic ${mic} ${v.lost.value || v.held.value ? 'lost' : v.speaking.value.has(-1) ? 'loud' : ''}`}>
      <IconButton name={(on && !v.held.value) || mic === 'waiting' ? 'mic' : 'micOff'} on={on} label={on ? t('关闭麦克风') : mic === 'waiting' ? t('正在连接语音，再点一次取消') : t('打开麦克风')} onClick={() => void v.toggle()} />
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
    <button type="button" class={`ear ${off ? 'off' : ''} ${speaks(seat) ? 'loud' : ''}`} aria-pressed={off} disabled={blocked} aria-label={blocked ? t('已屏蔽：{name}', { name }) : off ? t('取消静音：{name}', { name }) : t('静音：{name}', { name })}
      onPointerDown={(e) => e.stopPropagation()} onClick={(e) => (e.stopPropagation(), v.mute(seat))}><i /><i /><i /></button>
  );
}

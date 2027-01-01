// The microphone, the signs of those who speak, and muting them: only in rooms on the web, and only when asked for.

import { computed, effect, signal, untracked } from '@preact/signals';
import { duck } from '../audio';
import type { Seat } from '../engine/engine';
import { t } from '../lang';
import { asGuest, atTable, canTalk, type Trouble, type Voice } from '../net/voice';
import { IconButton } from './kit';
import { session } from './state';
import { around } from './words';

/** One for each room that one is in. */
export const voice = signal<Voice | null>(null);
effect(() => {
  const s = session.value;
  const web = s?.door?.web.value;
  if (!s || !canTalk() || !(s.way || web)) return;
  // not by their names: those change with the language, and when somebody of the same name comes
  const name = (seat: number) => {
    const who = s.link.scene.value?.seats[seat];
    return who?.kind === 'person' ? who.id : '';
  };
  // what it reads while it is made is no reason to make it anew
  const v = untracked(() => (s.way ? asGuest(s.way, name) : atTable(web!, s.door!, () => s.link.scene.peek()?.me ?? 0, name)));
  voice.value = v;
  return () => {
    v.close();
    voice.value = null;
  };
});

/** As seats, oneself too. */
const speakers = computed(() => {
  const me = session.value?.link.scene.value?.me ?? 0;
  return new Set([...(voice.value?.speaking.value ?? [])].map((s) => (s < 0 ? me : s)));
});
// while people talk the robots and everything else speak lower
let later: ReturnType<typeof setTimeout> | undefined;
effect(() => {
  clearTimeout(later);
  if (speakers.value.size) duck(true);
  else later = setTimeout(() => duck(false), 1200);
});
/** The same, counted from one's own seat to the right. */
export const talking = computed(() => new Set([...speakers.value].map((s) => around(s as Seat, session.value?.link.scene.value?.me ?? 0))));
export const speaks = (seat: Seat) => speakers.value.has(seat);

const NEWS: Record<Trouble, () => string> = {
  refused: () => t('没有用话筒的权限。在浏览器或系统的设置里允许，再点一次。'),
  missing: () => t('没找到话筒，或者别的程序占着它。'),
  far: () => t('还没和朋友直接连上，话传不过去。牌照常打。'),
};
/** Talking on and off. Not there while nobody is there to talk to. */
export function MicButton() {
  const v = voice.value;
  const scene = session.value?.link.scene.value;
  if (!v || !scene || scene.seats.filter((s) => s.kind === 'person').length < 2) return null;
  const mic = v.mic.value;
  const on = mic === 'on';
  const why = v.trouble.value;
  const news = why && NEWS[why]();
  return (
    <span class={`mic ${mic} ${v.lost.value ? 'lost' : v.speaking.value.has(-1) ? 'loud' : ''}`}>
      <IconButton name={on ? 'mic' : 'micOff'} on={on} label={on ? t('关话筒') : t('开话筒，和朋友说话')} onClick={() => void v.toggle()} />
      {news && <span class="news" role="alert">{news}</span>}
    </span>
  );
}
/** Beside the name of somebody whose microphone is open: they are heard, or not any more after a tap. */
export function Ear({ seat, name }: { seat: Seat; name: string }) {
  const v = voice.value;
  if (!v?.open.value.has(seat)) return null;
  const off = v.muted.value.has(seat);
  return (
    <button type="button" class={`ear ${off ? 'off' : ''} ${speaks(seat) ? 'loud' : ''}`} aria-pressed={off} aria-label={off ? t('听{name}说话', { name }) : t('不听{name}说话', { name })}
      onPointerDown={(e) => e.stopPropagation()} onClick={(e) => (e.stopPropagation(), v.mute(seat))}><i /><i /><i /></button>
  );
}

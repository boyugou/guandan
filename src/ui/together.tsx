// People who sit in the same room: only one device of theirs plays what everybody hears, and only that one has its
// microphone open. Otherwise every sound would come twice, and the voices would go round in circles.

import { computed, effect, signal } from '@preact/signals';
import { aside } from '../audio';
import type { Seat } from '../engine/engine';
import { t } from '../lang';
import type { Scene } from '../table/protocol';
import { Button, Choice, Sheet } from './kit';
import { session, sheet } from './state';

const scene = computed(() => session.value?.link.scene.value ?? null);
type Person = Extract<Scene['seats'][number], { kind: 'person' }>;
const person = (s: Scene | null, seat: number | null): Person | null => {
  const x = s && seat !== null ? s.seats[seat] : null;
  return x?.kind === 'person' ? x : null;
};
/** Seats of the others in the same place as this one. */
export const beside = (s: Scene | null, seat: number | null): Seat[] => {
  const me = person(s, seat);
  // a table of an older version says nothing about it
  return me && me.place !== undefined ? s!.seats.map((_, i) => i as Seat).filter((i) => i !== seat && person(s, i)?.place === me.place) : [];
};
const mates = computed(() => beside(scene.value, scene.value?.me ?? null));
/** The sound comes from another device in the room. */
export const silent = computed(() => mates.value.length > 0 && person(scene.value, scene.value!.me)?.loud === false);
/** Whose device that is. */
const source = computed(() => mates.value.map((i) => person(scene.value, i)!).find((p) => p.loud)?.name ?? '');
effect(() => aside(silent.value));

export const takeOver = () => session.value?.link.ask({ do: 'loud' });

/** Said when it changes, for as long as it takes to read. */
export const news = signal<string | null>(null);
let later: ReturnType<typeof setTimeout> | undefined;
const sentence = computed(() => {
  const n = mates.value.length;
  const who = silent.value ? source.value : n === 1 ? person(scene.value, mates.value[0])!.name : '';
  return !n ? null
    : silent.value ? t('这台不出声，声音从{name}那台出来。点一下，换成这台。', { name: who })
    : who ? t('你和{name}坐在一起，声音都从这台出来。', { name: who }) : t('你们坐在一起，声音都从这台出来。');
});
// every move brings another scene, and is no reason to say the same again
effect(() => {
  news.value = sentence.value;
  clearTimeout(later);
  later = setTimeout(() => (news.value = null), 7000);
});
export const silence = () => t('声音从{name}那台出来，点一下换成这台', { name: source.value });

// Whoever came by an address of the local network is most likely in the same room as the table. They are told, and can
// change it; asked for once for each table, so that it stays as they want it.
const NEAR = /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\.|\.local$/;
effect(() => {
  const s = session.value;
  const now = scene.value;
  if (!s || s.table || s.way || !now || now.me === null || !NEAR.test(location.hostname)) return;
  const host = now.seats.findIndex((x) => x.kind === 'person' && x.host);
  const id = person(now, host)?.id;
  try {
    if (!id || sessionStorage.getItem('guandan.near') === id) return;
    sessionStorage.setItem('guandan.near', id);
  } catch {
    return;
  }
  s.link.ask({ do: 'place', with: host as Seat });
});

export const company = computed(() => (scene.value?.seats.filter((s) => s.kind === 'person').length ?? 0) > 1);

export function Together() {
  const s = scene.value;
  const { link } = session.value!;
  if (!s || s.me === null) return null;
  return (
    <Sheet title={t('坐在一起')} onClose={() => (sheet.value = null)} class="together">
      <p>{t('你和谁在一个屋里？在一起的人只用一台设备出声、开话筒，就没有回声。')}</p>
      <div class="form">
        {s.seats.map((x, i) => x.kind === 'person' && i !== s.me && (
          <Choice key={i} label={x.name} value={mates.value.includes(i as Seat)} options={[[false, t('不在一处')], [true, t('在一起')]]} onChange={(on) => link.ask({ do: 'place', with: on ? (i as Seat) : null })} />
        ))}
      </div>
      {mates.value.length > 0 && <p role="status">{silent.value ? t('现在声音从{name}那台出来。', { name: source.value }) : t('现在声音从这台出来。')}</p>}
      {silent.value && <Button kind="main" onClick={takeOver}>{t('换成这台')}</Button>}
    </Sheet>
  );
}

// People who sit in the same room: only one device of theirs plays what everybody hears, and only that one has its
// microphone open. Otherwise every sound would come twice, and the voices would go round in circles.

import { computed, effect, signal, useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { aside, play } from '../audio';
import type { Seat } from '../engine/engine';
import { t } from '../lang';
import type { Scene } from '../table/protocol';
import { Avatar, Button, Icon, Sheet } from './kit';
import { session, sheet } from './state';
import './together.css';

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
    : silent.value ? t('你们坐在一起，声音由{name}的设备播放，本机已静音。', { name: who })
    : who ? t('你和{name}坐在一起，只有本机播放声音。', { name: who }) : t('你们坐在一起，只有本机播放声音。');
});
// every move brings another scene, and is no reason to say the same again
effect(() => {
  news.value = sentence.value;
  clearTimeout(later);
  later = setTimeout(() => (news.value = null), 7000);
});
export const silence = () => t('本机已静音，声音由{name}的设备播放。点击改用本机播放', { name: source.value });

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

// nobody is left to share a room with: then there is nothing to ask either
effect(() => {
  if (sheet.value === 'together' && scene.value && !company.value) sheet.value = null;
});

type Answer = 'all' | 'apart' | 'some';
/** One question for the whole table, and anybody answers it for all: on the host's device alone if nobody else cares. */
export function Together() {
  const s = scene.value;
  const { link } = session.value!;
  /** Somebody wants to say who, though as it stands it is all or nobody. */
  const some = useSignal(false);
  /** Ticked in a room that is none yet, and whether that is one more beside those there are. */
  const ticked = useSignal<Seat[] | null>(null);
  const more = useSignal(false);
  const people = s?.seats.flatMap((x, i) => (x.kind === 'person' ? [i as Seat] : [])) ?? [];
  // a room is two or more; one's own comes first
  const rooms = [...new Map(people.map((i) => [person(s, i)!.place, i])).keys()].filter((place) => place !== undefined)
    .map((place) => people.filter((i) => person(s, i)!.place === place)).filter((r) => r.length > 1).sort((a, b) => +b.includes(s!.me!) - +a.includes(s!.me!));
  const now = JSON.stringify(rooms);
  useEffect(() => {
    ticked.value = null;
    more.value = false;
  }, [now]);
  if (!s || s.me === null) return null;
  const me = s.me;
  const answer: Answer = some.value && people.length > 2 ? 'some' : !rooms.length ? 'apart' : rooms[0].length === people.length ? 'all' : 'some';
  /** `with` is for a table of an older version: it moves only whoever says it. */
  const say = (among: Seat[]) => {
    const other = among.includes(me) ? among.find((i) => i !== me && person(s, i)!.host) ?? among.find((i) => i !== me) ?? null : among.length ? me : null;
    link.ask({ do: 'place', with: other, among });
  };
  const choose = (a: Answer) => {
    some.value = a === 'some';
    if (a === 'some' || a === answer && !some.peek()) return;
    say(a === 'all' ? people : []);
  };
  const draft = !rooms.length || more.value ? ticked.value ?? (rooms.length ? [] : [me]) : null;
  const tick = (room: Seat[], i: Seat, real: boolean) => {
    const on = room.includes(i);
    if (real) return say(on ? [i] : [...room, i]);
    const next = on ? room.filter((x) => x !== i) : [...room, i];
    ticked.value = next;
    if (next.length > 1) say(next);
  };
  const called = (i: Seat) => person(s, i)!.name;
  const chip = (i: Seat, on: boolean, role: 'checkbox' | 'radio', onClick: () => void) => (
    <button type="button" key={i} role={role} aria-checked={on} class={`chip ${on ? 'on' : ''}`} onClick={() => (play('tap'), onClick())}>
      <Avatar who={s.seats[i]} /><b>{called(i)}</b>{i === me && <small>{t('本机')}</small>}{on && <Icon name={role === 'radio' ? 'heard' : 'tick'} />}
    </button>
  );
  const ANSWERS: [Answer, string, string][] = [
    ['all', t('所有人都坐在一起'), t('只用一台设备播放声音')],
    ['apart', t('没有人坐在一起'), t('每台设备都播放声音')],
    ...(people.length > 2 ? [['some', t('部分人坐在一起'), t('需要选择是哪些人')] as [Answer, string, string]] : []),
  ];
  return (
    <Sheet title={t('哪些人坐在一起？')} onClose={() => (sheet.value = null)} class="together">
      <div class="answers" role="radiogroup" aria-label={t('哪些人坐在一起？')}>
        {ANSWERS.map(([a, name, note]) => <button type="button" key={a} role="radio" aria-checked={a === answer} class={a === answer ? 'on' : ''} onClick={() => (play('tap'), choose(a))}><b>{name}</b><small>{note}</small></button>)}
      </div>
      {answer === 'apart' && <p role="status">{t('每台设备都播放声音。要说话，请打开自己的麦克风。')}</p>}
      {answer !== 'apart' && [...rooms, ...(draft ? [draft] : [])].map((room, n) => {
        const real = n < rooms.length;
        const loud = real ? room.find((i) => person(s, i)!.loud) : undefined;
        const name = loud === undefined ? '' : called(loud);
        return (
          <section key={n}>
            {answer === 'some' && <>
              <h3>{n ? t('另一处坐在一起的有谁？') : t('谁坐在一起？')}</h3>
              <div class="chips" role="group">{people.map((i) => chip(i, room.includes(i), 'checkbox', () => tick(room, i, real)))}</div>
            </>}
            {loud !== undefined && <>
              <p role="status">{loud === me
                ? answer === 'all' ? t('现在只有本机播放声音，其他设备已静音。你们坐在一起，不需要打开麦克风。') : t('这几位坐在一起，只有本机播放声音。要和其他好友说话，请打开本机的麦克风。')
                : answer === 'all' ? t('现在只有{name}的设备播放声音，其他设备已静音。你们坐在一起，不需要打开麦克风。', { name }) : t('这几位坐在一起，只有{name}的设备播放声音。要和其他好友说话，请打开{name}的麦克风。', { name })}</p>
              <h3>{t('用哪台设备播放声音？')}</h3>
              <div class="chips" role="radiogroup" aria-label={t('用哪台设备播放声音？')}>{room.map((i) => chip(i, i === loud, 'radio', () => i !== loud && link.ask(i === me ? { do: 'loud' } : { do: 'sound', from: i })))}</div>
            </>}
          </section>
        );
      })}
      {answer === 'some' && rooms.length > 0 && !draft && people.length - rooms.flat().length > 1 && <Button onClick={() => (more.value = true)}>{t('添加另一处')}</Button>}
    </Sheet>
  );
}

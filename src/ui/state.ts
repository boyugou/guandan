// What the player has chosen, the match that goes on, and where on the screen we are.

import { effect, signal } from '@preact/signals';
import { Engine, Phase, RULES, type Seat } from '../engine/engine';
import { lang, LANGS, t, wanted, type Lang } from '../lang';
import { rules } from '../load';
import { cleanLook, type Dressed } from '../looks';
import { Door, far, near, type Link, type Me } from '../net/link';
import { GUEST, ME, type Level, type Settings } from '../table/protocol';
import type { PlaceId } from './place';
import { NAMES, PACE, Table, type Saved } from '../table/table';
import { Robots } from '../table/thinker';

export interface Prefs {
  name: string;
  face: number;
  /** What one's own egg wears, where it is not one of the eight; `face` is its voice then. */
  look?: string;
  sound: number;
  music: boolean;
  /** What is said aloud: nothing, how many cards are left, every move as well. */
  voice: 0 | 1 | 2;
  arrange: 'rank' | 'type';
  counter: boolean;
  /** Passes by itself where nothing can be played. */
  skip: boolean;
  big: boolean;
  place: PlaceId;
  /** How long the robots take, 1 is as usual. */
  tempo: number;
  lang: Lang;
  /** The plain picture of the table, for old machines. */
  flat: boolean;
}
export interface Setup { settings: Settings; levels: [Level, Level, Level, Level] }

const get = <T,>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(`guandan.${key}`) ?? 'null');
  } catch {
    return null;
  }
};
const put = (key: string, value: unknown) => {
  try {
    if (value === null) localStorage.removeItem(`guandan.${key}`);
    else localStorage.setItem(`guandan.${key}`, JSON.stringify(value));
  } catch {
    // no room, or not allowed: the game goes on without being kept
  }
};

export const prefs = signal<Prefs>({
  ...{ name: '', face: Math.floor(Math.random() * 8), sound: 0.8, music: false, voice: 2, arrange: 'rank', counter: false, skip: false, big: false, place: 'yard', tempo: 1, lang: wanted(navigator.languages ?? [navigator.language]), flat: false },
  ...get<Partial<Prefs>>('prefs'),
} as Prefs);
{
  const { face, look } = prefs.peek();
  prefs.value = { ...prefs.peek(), face: NAMES[face] ? face : 0, look: cleanLook(look) };
}
effect(() => put('prefs', prefs.value));
effect(() => {
  lang.value = prefs.value.lang in LANGS ? prefs.value.lang : 'en';
  document.documentElement.lang = LANGS[lang.value].html;
  document.title = t('掼蛋');
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', t('掼蛋'));
  // what is installed has the name and the words of the language it was installed in
  document.querySelector('link[rel="manifest"]')?.setAttribute('href', lang.value === 'zh' ? './manifest.webmanifest' : `./manifest.${lang.value}.webmanifest`);
});
export const prefer = (p: Partial<Prefs>) => (prefs.value = { ...prefs.value, ...p });

const SETUP: Setup = { settings: { rules: RULES, clock: 0 }, levels: [3, 3, 3, 3] };
/** How many levels there are. What was chosen when there were four meant something else. */
const OF = 7;
const kept = get<Setup & { of?: number }>('setup');
export const setup = signal<Setup>(kept ? { levels: (kept.of === OF && kept.levels) || SETUP.levels, settings: { clock: kept.settings?.clock ?? 0, rules: { ...RULES, ...kept.settings?.rules } } } : SETUP);
effect(() => put('setup', { ...setup.value, of: OF }));

const pace = { ...PACE };
effect(() => {
  const { tempo } = prefs.value;
  Object.assign(pace, { robot: PACE.robot * tempo, trick: PACE.trick * tempo });
});

/** Who this device is, for every table: with it a player finds their seat again. */
const key = (() => {
  const old = get<string>('key');
  if (typeof old === 'string' && /^[\w-]{16,64}$/.test(old)) return old;
  const made = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  put('key', made);
  return made;
})();
export const me = (): Me => ({ key, name: prefs.value.name || ME, face: prefs.value.face, ...(prefs.value.look && { look: prefs.value.look }) });
/** Another look, also at the table where one sits already. */
export function wear({ face, look }: Dressed) {
  prefer({ face, look });
  session.value?.link.meet(me());
}

// ---- the engine ----

export let engine: Engine;
let robots: Robots;
export async function start() {
  engine = await Engine.start(await rules());
  robots = new Robots(engine);
}
/** Lets the robots come while the player still looks around. */
export const callRobots = () => void robots.call();

// ---- where we are ----

/** At home, at a table of one's own, or at somebody else's. */
export interface Session { link: Link; table: Table | null; door: Door | null }
export const session = signal<Session | null>(null);
/** One's own egg is being dressed. */
export const dressing = signal(false);
export const sheet = signal<'settings' | 'rules' | 'about' | null>(null);
export const saved = signal<Saved | null>(get<Saved>('table'));
effect(() => put('table', saved.value));

/** The last try to open a room came to nothing. */
export const roomFailed = signal(false);
export const canHost = () => !!window.guandanLan;

/** A browser that was sent here by a link of a room: the page comes from the app that holds the table. */
export const invited = () => !window.guandanLan && location.protocol === 'http:' && (location.hash === '#join' || /^(\d+\.){3}\d+$/.test(location.hostname) && location.hostname !== '127.0.0.1');

function sitDown(table: Table, door: Door | null = null) {
  // A robot seat keeps its level, rules are kept for the next time.
  table.onroom = () => {
    const s = table.saved();
    setup.value = { settings: s.settings, levels: s.chairs.map((c) => c.robot) as Setup['levels'] };
  };
  table.onsave = (s) => {
    // a match that is over, or not begun, is nothing to come back to
    saved.value = s.game && table.game && table.game.look(0).phase !== Phase.MatchOver ? s : null;
  };
  session.value = { link: near(table, me()), table, door };
}

export function sitAlone(begin: boolean) {
  callRobots();
  const table = new Table(engine, robots, setup.value.settings, setup.value.levels, pace);
  sitDown(table);
  if (begin) table.begin();
}
export function goOn() {
  callRobots();
  const table = saved.value && Table.restore(saved.value, engine, robots, pace);
  if (!table) {
    saved.value = null;
    return sitAlone(false);
  }
  // whoever held the table then holds it now
  sitDown(table);
}

export async function openRoom() {
  let s = session.value;
  if (!s) {
    sitAlone(false);
    s = session.value!;
  }
  if (!s.table || s.door || !window.guandanLan) return;
  roomFailed.value = false;
  const door = await Door.open(window.guandanLan, () => session.value?.table ?? null).catch((e) => void (console.error(e), (roomFailed.value = true)));
  if (!door) return;
  if (session.value?.table === s.table) session.value = { ...s, door };
  else door.close();
}
export function closeRoom() {
  const s = session.value;
  if (!s?.door) return;
  for (const seat of [0, 1, 2, 3] as Seat[]) s.table!.dismiss(seat);
  s.door.close();
  session.value = { ...s, door: null };
}

export function join() {
  const ws = new URL('ws', location.href.split('#')[0]);
  ws.protocol = 'ws:';
  session.value = { link: far(ws.href, { ...me(), name: prefs.value.name || GUEST }), table: null, door: null };
}

export function leave() {
  const s = session.value;
  if (!s) return;
  if (s.table) {
    // Who only looked at the seats keeps the match that was put away before.
    const { game } = s.table;
    if (game) saved.value = game.look(0).phase === Phase.MatchOver ? null : s.table.saved();
    s.table.close();
    s.door?.close();
  } else s.link.ask({ do: 'bye' });
  s.link.close();
  session.value = null;
}

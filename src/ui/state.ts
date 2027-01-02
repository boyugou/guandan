// What the player has chosen, the match that goes on, and where on the screen we are.

import { batch, computed, effect, signal } from '@preact/signals';
import { Engine, Phase, Taste } from '../engine/engine';
import { jokers, lang, LANGS, learn, learnt, t, wanted, type Lang } from '../lang';
import { claim, doing, leaveOff, note, still, taken, type Doing } from '../deals';
import { before, renewed } from '../fresh';
import { keep, loses, moved, withFriends, type Kept as Match } from './kept';
import { Missed, rules } from '../load';
import { cleanLook, type Dressed } from '../looks';
import { Door, far, near, type Link, type Me } from '../net/link';
import { canSeal, fromText, type Kept, markIn, nameAt } from '../net/seal';
import { dealtAt, roomIn, WebRoom, WebWay } from '../net/web';
import type { Loan } from '../table/handover';
import { GUEST, HOST, ME, type Level, type Settings } from '../table/protocol';
import type { Practice } from '../practice/session';
import type { Gap, Habits, Shape, Way } from './arrange';
import type { Drive, Picture } from '../picture';
import type { PlaceId } from './place';
import { anew, chosen, SETTINGS } from '../table/settings';
import { cleanName, NAMES, PACE, Table, type Ended, type Gone, type Saved } from '../table/table';
import { four } from '../suits';
import { Robots } from '../table/thinker';

export interface Prefs extends Habits {
  name: string;
  face: number;
  /** What one's own egg wears, where it is not one of the eight; `face` is its voice then. */
  look?: string;
  sound: number;
  /** How loud the background music is, 0 for none. */
  music: number;
  /** What is heard of the place. */
  air: boolean;
  /** What is said aloud: nothing, how many cards are left, every move as well. */
  voice: 0 | 1 | 2;
  /** The short phrases of the chat are spoken as well as shown. */
  phrases: boolean;
  /** Felt where a device can do that, when one is called. */
  buzz: boolean;
  /** How one's own cards lie, and how much room there is between what belongs together. */
  shape: Shape;
  gap: Gap;
  /** Cards stay where they are after a play, instead of being arranged anew. */
  stay: boolean;
  /** How each round begins; null: as the last one ended. */
  begin: Way | null;
  /** Asks before a bomb is taken apart. */
  careful: boolean;
  /** At the real table a long stroke upwards plays the chosen cards. Off, because it cannot be taken back. */
  swipe: boolean;
  /** Each suit has a colour of its own. */
  four: boolean;
  counter: boolean;
  /** Passes by itself where nothing can be played. */
  skip: boolean;
  /** Calls a second time when it is one's turn and nothing happens. */
  recall: boolean;
  big: boolean;
  /** What one plays with lies under the left thumb. */
  lefty: boolean;
  place: PlaceId;
  /** How long the robots take, 1 is as usual. */
  tempo: number;
  lang: Lang;
  /** What is printed on the jokers; null: as the language. */
  jokers: Lang | null;
  /** The plain picture of the table, for old machines. */
  flat: boolean;
  /** What the scenic picture may cost: a name, or `own` with what was changed. */
  drive: Drive;
  own: Partial<Picture> | null;
  /** A small counter of the pictures a second. */
  fps: boolean;
}
export interface Setup { settings: Settings; /** of the robots, by seats: four, or six once six have played */ levels: Level[] }

export const get = <T,>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(`guandan.${key}`) ?? 'null');
  } catch {
    return null;
  }
};
/** False if it could not be kept. */
export const put = (key: string, value: unknown): boolean => {
  try {
    if (value === null) localStorage.removeItem(`guandan.${key}`);
    else localStorage.setItem(`guandan.${key}`, JSON.stringify(value));
    return true;
  } catch {
    // no room, or not allowed: the game goes on without being kept
    return false;
  }
};

/** As everything is until somebody changes it. */
export const DEFAULTS: Prefs = { name: '', face: Math.floor(Math.random() * 8), sound: 0.8, music: 0, air: true, voice: 2, phrases: true, buzz: true, arrange: 'rank', taste: Taste.Even, rising: false, levels: 'strength', front: 'left', shape: 'auto', gap: 1, stay: false, begin: null, careful: false, swipe: false, four: false, counter: false, skip: false, recall: true, big: false, lefty: false, place: 'yard', tempo: 1, lang: wanted([new URLSearchParams(location.search).get('lang') ?? '', ...(navigator.languages ?? [navigator.language])]), jokers: null, flat: false, drive: 'auto', own: null, fps: false };
export const prefs = signal<Prefs>({ ...DEFAULTS, ...get<Partial<Prefs>>('prefs') });
// whoever wanted no voices had none for the phrases either
if (prefs.peek().voice === 0 && get<Partial<Prefs>>('prefs')?.phrases === undefined) prefs.value = { ...prefs.peek(), phrases: false };
// once it could only be on or off
if (typeof prefs.peek().music !== 'number') prefs.value = { ...prefs.peek(), music: prefs.peek().music ? 0.8 : 0 };
{
  const { face, look, name } = prefs.peek();
  prefs.value = { ...prefs.peek(), name: cleanName(typeof name === 'string' ? name : ''), face: NAMES[face] ? face : 0, look: cleanLook(look) };
}
effect(() => void put('prefs', prefs.value));
/** The language that was chosen, and the one on the jokers. */
const spoken = (p: Prefs): [Lang, Lang] => {
  const l = p.lang in LANGS ? p.lang : 'en';
  return [l, p.jokers ?? l];
};
const learned = signal(0);
/** The words of a language that was chosen did not come. */
export const unlearnt = signal(false);
let started = false;
const words = () => Promise.all(spoken(prefs.peek()).map(learn)).then(() => void learned.value++);
effect(() => {
  void learned.value;
  const both = spoken(prefs.value);
  // until the words are here, the language stays as it was
  if (!both.every(learnt)) return void words().then(() => (unlearnt.value = false), async () => {
    // and if they do not come, it is the one that is chosen as well
    if (started && !(await renewed())) batch(() => ((unlearnt.value = true), prefer({ lang: lang.peek(), jokers: prefs.peek().jokers && jokers.peek() })));
  });
  [lang.value, jokers.value] = both;
  four.value = prefs.value.four;
  document.documentElement.classList.toggle('four-colours', four.value);
  document.documentElement.lang = LANGS[lang.value].html;
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', t('掼蛋'));
  // what is installed has the name and the words of the language it was installed in
  document.querySelector('link[rel="manifest"]')?.setAttribute('href', lang.value === 'zh' ? './manifest.webmanifest' : `./manifest.${lang.value}.webmanifest`);
});
export const prefer = (p: Partial<Prefs>) => (prefs.value = { ...prefs.value, ...p });

const SETUP: Setup = { settings: SETTINGS, levels: [3, 3, 3, 3] };
/** How many levels there are. What was chosen when there were four meant something else. */
const OF = 7;
const setups = get<Setup & { of?: number }>('setup');
export const setup = signal<Setup>(setups ? { levels: (setups.of === OF && setups.levels) || SETUP.levels, settings: chosen(setups.settings) } : SETUP);
effect(() => void put('setup', { ...setup.value, of: OF }));

export const pace = { ...PACE };
effect(() => {
  const { tempo } = prefs.value;
  // nobody can choose less than 0.45: that is for tests, which have no time to think
  Object.assign(pace, { robot: PACE.robot * tempo, trick: PACE.trick * tempo, hold: PACE.hold * (tempo < 0.4 ? tempo : 1) });
});

/** Who this device is, for every table: with it a player finds their seat again. */
const key = (() => {
  const old = get<string>('key');
  if (typeof old === 'string' && /^[\w-]{16,64}$/.test(old)) return old;
  const made = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  put('key', made);
  return made;
})();
export { key as myKey, leaveOff };
export const me = (): Me => ({ key, name: cleanName(prefs.value.name) || (session.peek()?.table === null ? GUEST : ME), face: prefs.value.face, ...(prefs.value.look && { look: prefs.value.look }) });
/** Another look, also at the table where one sits already. */
export function wear({ face, look }: Dressed) {
  prefer({ face, look });
  session.value?.link.meet(me());
}

/** The field for one's own name is open. */
export const naming = signal(false);
/** The others still read the old name, although it has been said again. */
export const unheard = signal(false);
let again: ReturnType<typeof setTimeout> | undefined;
/** Another name, for the next table and for the one where one sits. Every version of a table takes it from a second `hello`. */
export function rename(text: string) {
  const name = cleanName(text);
  prefer({ name });
  clearTimeout(again);
  unheard.value = false;
  const link = session.peek()?.link;
  if (!link) return;
  const own = () => {
    const s = link.scene.peek();
    return s && s.me !== null ? s.seats[s.me].name : null;
  };
  // somebody without a name is called by what they are
  const worn = (now: string) => (name ? now.replace(/ \d$/, '') === name || now === name : [ME, HOST, GUEST].some((x) => now.replace(/ \d$/, '') === t(x)));
  if (own() === name) return;
  link.meet(me());
  const look = (waits: number[]) => {
    again = setTimeout(() => {
      const now = own();
      if (session.peek()?.link !== link) return;
      // a broken line says it by itself when it is whole again
      if (link.state.peek() !== 'open' || now === null) return look(waits.length ? waits : [6000]);
      unheard.value = !worn(now) && waits.length < 2;
      if (worn(now)) return;
      link.meet(me());
      if (waits.length) look(waits);
    }, waits.shift());
  };
  look([2500, 4000, 11_000]);
}

// ---- the engine ----

export let engine: Engine;
export let robots: Robots;
export async function start() {
  const [wasm] = await Promise.all([rules(), words().catch(async (e) => {
    if (await renewed()) return new Promise<void>(() => {});
    throw new Missed(`words: ${e?.message ?? e}`);
  })]);
  started = true;
  engine = await Engine.start(wasm);
  robots = new Robots(engine);
  resume();
}
/** Lets the robots come while the player still looks around. */
export const callRobots = () => void robots.call();

// ---- where we are ----

/** At home, at a table of one's own, or at somebody else's. */
export interface Session { link: Link; table: Table | null; door: Door | null; /** to a room on the web */ way?: WebWay; /** not the match, but something beside it: src/practice */ practice?: Practice }
/** Told when a round played here is over: src/practice/session.ts writes it down. */
export const hooks: { write?: (table: Ended, saved: Saved) => void; /** in the room of a link: src/ui/handover.tsx */ entered?: (s: Session, mark: string) => void; /** whoever this room belongs to deals in it again */ back?: (b: Borrowed) => void } = {};
export const session = signal<Session | null>(null);
/** One's own egg is being dressed. */
export const dressing = signal(false);
export const sheet = signal<'settings' | 'lang' | 'together' | 'record' | 'invite' | 'leave' | 'skill' | 'replace' | 'give' | 'removed' | 'lines' | 'report' | 'safety' | 'end' | 'seats' | 'picture' | null>(null);
export type Side = 'match' | 'own' | 'room';
/** Which side of the settings is open. In a match it is found again where it was left. */
export const side = signal<Side>('own');
export const settings = (which?: Side) => {
  if (which) side.value = which;
  sheet.value = 'settings';
};
const playing = computed(() => !!session.value?.link.scene.value?.look);
/** A match begins, or one that was going on is found: its own side comes first. */
effect(() => void (side.value = playing.value ? 'match' : 'own'));
/** The match that was played last, and the one of the other kind, with friends or alone: see kept.ts. */
export const saved = signal<Match | null>(get<Match>('table'));
export const other = signal<Match | null>(get<Match>('other'));
/** The match that is being played could not be written down. */
export const unkept = signal(false);
effect(() => void (unkept.value = !put('table', saved.value)));
effect(() => void put('other', other.value));
/** All that one can go on with, the last one first. */
export const matches = () => [saved.value, other.value].filter((m) => m !== null);
/** The table whose match is the last one. */
let holder: Table | null = null;
/** Tables at which a friend has sat in this match. */
const shared = new WeakSet<Table>();
/** Writes down the match of a table; null when it is over. */
export function store(table: Table, s: Saved | null) {
  if (s?.chairs.some((c) => c.person && !c.person.host)) shared.add(table);
  const friends = shared.has(table);
  const same = holder === table;
  const was = same ? saved.peek() : null;
  const door = session.peek()?.door, open = !!(door || opening.peek());
  // a room in the app is on the local network, and only sometimes on the web as well
  const web = window.guandanLan ? !!door?.web.peek() : open;
  const room = borrowed.peek() ? null : web ? get('room') : (was?.room ?? null);
  [saved.value, other.value] = keep([saved.peek(), other.peek()], s && { ...s, at: Date.now(), friends, ...(friends && { lent: borrowed.peek()?.room.x, room }), ...(friends && window.guandanLan && { lan: open || !!was?.lan }) }, same);
  holder = s ? table : same ? null : holder;
}
// another tab has played on, or ended the match: going on from the old one would take that back
window.addEventListener('storage', (e) => {
  // only what is given away and comes to nothing is put there by a page that does not deal
  if (e.key === 'guandan.other' || e.key === null) other.value = get<Match>('other');
  if (session.peek()?.table?.game) return;
  if (e.key === 'guandan.table' || e.key === null) saved.value = get<Match>('table');
});

/** Keeps a match that was on its way to another device and has nobody to deal it. One that was begun since then is not lost by it. */
export function rescue(s: Saved, room: Kept | null) {
  const m = { ...s, at: Date.now(), friends: true, room };
  const look = s.game && lookInto(m);
  if (!look || look.phase === Phase.MatchOver || matches().some(withFriends)) return;
  // another page may be playing alone, and writes down only its own
  if (saved.peek()) other.value = m;
  else saved.value = m;
}

/** The last try to open a room came to nothing. */
export const roomFailed = signal(false);
export const canHost = () => !!window.guandanLan || canSeal();
export const failed = () => (window.guandanLan ? t('开房间失败。请连接 Wi-Fi，并在系统设置中允许“掼蛋”访问本地网络。') : t('开房间失败，请稍后重试。'));

// ---- rooms on the web: any page can open one ----

/** Where the game is on the web, for links out of an app or a file. */
const HOME = 'https://boyugou.github.io/guandan/play/';
const page = () => (/^https?:$/.test(location.protocol) && !window.guandanApp && !window.guandanLan ? location.origin + location.pathname : HOME);
/** How this device goes online: straight to the others too, who may then see its address, or by the relays alone. */
export type Online = 'direct' | 'relay';
/** Counts up when the services named in the question change: then everybody is asked anew. */
const SERVICES = 4;
const answered = () => {
  const a = get<{ services: number; way: Online }>('online');
  return a?.services === SERVICES && (a.way === 'direct' || a.way === 'relay') ? a.way : null;
};
/** The answer that was given on this device, once. Null: not yet, and nothing goes online before. */
export const online = signal<Online | null>(answered());
window.addEventListener('storage', (e) => {
  if (e.key === 'guandan.online' || e.key === null) online.value = answered();
});
const answer = (way: Online | null) => {
  online.value = way;
  put('online', way && { services: SERVICES, way });
};
export const permission = signal<((way: Online | false) => void) | null>(null);
function askOnline(): Promise<Online | false> {
  const known = online.peek();
  if (known) return Promise.resolve(known);
  if (permission.peek()) return Promise.resolve(false);
  return new Promise((resolve) => {
    permission.value = (way) => {
      permission.value = null;
      if (way) answer(way);
      resolve(way);
    };
  });
}
/** Changed in the settings. Who has not been asked yet reads the question first. Null: to be asked again. */
export const goOnlineBy = (way: Online | null) => void (way && !online.peek() ? askOnline() : answer(way));
/** What this tab was doing, for when it is loaded anew: dealing, or sitting in the room of a link. */
const tab = {
  get: () => {
    try {
      // earlier versions kept the answer here too
      return sessionStorage.getItem('guandan.tab')?.replace(/^online-v\d\/((direct|relay)\/)?/, '') ?? null;
    } catch { return null; }
  },
  set: (what: string | null) => {
    try {
      if (what === null) sessionStorage.removeItem('guandan.tab');
      else sessionStorage.setItem('guandan.tab', what);
    } catch { /* then one has to press once more */ }
  },
};
const hash = signal(location.hash);
/** Links that were given up while this page sat behind them, and what they are now: the history still has the old ones. */
export const relinked = new Map<string, string>();
addEventListener('hashchange', () => (hash.value = relinked.get(location.hash) ?? location.hash));
/** The room that the link leads to with which this page was opened. */
export const webRoom = () => (canSeal() ? roomIn(hash.value) : null);
export const decline = () => {
  permission.peek()?.(false);
  tab.set(null);
  history.replaceState(null, '', location.pathname + location.search);
  hash.value = '';
};
/** A friend's room in which this page deals for now. Nothing of it is kept once it is closed. */
export interface Borrowed extends Loan { room: Kept; /** when this page was seen to deal in it */ at: number }
/** ms for which the key of a friend's room is kept without a page that deals in it: as long as it takes to load a page anew. */
const LOAN = 30 * 60_000;
export const borrowed = signal<Borrowed | null>(get<Borrowed>('borrowed'));
if (borrowed.peek() && !(Date.now() - borrowed.peek()!.at < LOAN)) {
  giveBack();
  // whatever this page did in that room is not to go on in one's own
  put('seats', null);
  if (tab.get() === 'deals' || tab.get() === 'seats') tab.set(null);
}
// another page of this browser has borrowed it, or has given it back
window.addEventListener('storage', (e) => {
  if ((e.key === 'guandan.borrowed' || e.key === null) && !session.peek()?.door) borrowed.value = get<Borrowed>('borrowed');
});
export const borrow = (b: Borrowed) => put('borrowed', (borrowed.value = b));
/** The room is the friend's alone again. */
function giveBack() {
  const b = borrowed.peek();
  if (!b) return;
  if (b.room?.x) keepOut([], b.room.x);
  put('borrowed', (borrowed.value = null));
}
// a page that has slept for half a day does not go on in a room of somebody else
setInterval(() => {
  const b = borrowed.peek(), s = session.peek();
  if (!b || !s?.door) return;
  if (Date.now() - b.at > 24 * LOAN) closeRoom();
  else borrow({ ...b, at: Date.now() });
}, 60_000);
/** One's own room is with a friend: the word by which their page knows that it is over. `back`: it is over, and they may not have heard it yet. */
export interface Lent { mark: string; name: string; word: string; back?: boolean; /** the words of the loans before */ spent?: string[] }
export const lent = () => get<Lent>('lent');
/** The key of the friend's room in which a match was played, as long as this browser has it. */
const borrowedFor = (m: Match) => (m.lent && m.lent === borrowed.peek()?.room.x ? borrowed.peek()!.room : null);
/** The key under which this page opens a room. */
export const roomKey = () => borrowed.peek()?.room ?? get<Kept>('room');
/** The room of this device: friends keep its link, and find it behind that link on every evening. `fresh`: with another link. */
function newWeb(direct: boolean, fresh = false) {
  const b = fresh ? null : borrowed.peek(), l = fresh ? null : lent();
  const loan = b ? { seal: b.seal, words: b.spent, onback: () => hooks.back?.(b) } : l?.back ? { words: [...(l.spent ?? []), l.word] } : {};
  const web = new WebRoom(page(), fresh ? null : roomKey(), (k) => b || put('room', k), direct, loan);
  tab.set(session.peek()?.table?.game ? 'deals' : 'seats');
  return web;
}
export const canOpenWeb = canSeal;
/** One more way in, for a room on the local network. */
export async function openWeb() {
  const door = session.value?.door;
  if (!door || door.web.value) return;
  const way = await askOnline();
  if (!way || door !== session.peek()?.door || door.web.peek()) return;
  await door.also((door.web.value = newWeb(way === 'direct')));
}
// the page is about to be loaded anew for a new version: resume() goes on from here
before.leaving = () => {
  const s = session.peek();
  if (!s || tab.get()) return () => {};
  // what could not be kept would be lost
  if (s.table?.game && get<Saved>('table')?.game !== saved.peek()?.game) return null;
  tab.set(s.table ? (s.table.game ? 'alone' : 'own') : 'lan');
  return tab.get() ? () => tab.set(null) : null;
};
/** This page has been loaded anew, in the middle of something. */
function resume() {
  const was = tab.get();
  if (!was) return;
  if (was === 'lan') {
    tab.set(null);
    return !webRoom() && invited() ? join() : undefined;
  }
  // without an answer the link is only looked at, as by anybody who opens it
  if (was === webRoom()) return online.peek() ? void join() : tab.set(null);
  const friends = was === 'deals' || was === 'seats';
  if (friends ? window.guandanLan || !roomKey() || webRoom() : was !== 'alone' && was !== 'own') return tab.set(null);
  // the page of before may still be about to go; but one that was copied has its original beside it
  void claim(1500).then((may) => {
    if (may && !session.peek()) return takeUp(was as Doing);
    tab.set(null);
    if (!may) busy.value = true;
  });
}
/** Goes on with what a page was doing that dealt: this one before it was loaded anew, or another one. */
function takeUp(was: Doing) {
  if (was === 'alone' || was === 'own') {
    tab.set(null);
    return was === 'alone' && saved.value ? sitAgain() : seat();
  }
  // who sat in the room without a match gets no older one on the table
  if (was === 'deals' && saved.value) sitAgain();
  else {
    const seats = get<Saved>('seats');
    const table = seats && Table.restore(seats, engine, robots, pace);
    callRobots();
    table?.rise();
    if (table && borrowed.peek()) adopted.add(table);
    if (table) sitDown(table);
    else seat();
  }
  if (roomKey()) void roomOpens(true);
}

// ---- one page deals ----

/** Another page of this browser deals, and this one is asked to. */
export const busy = signal(false);
/** Does what makes this the page that deals, unless another one is. */
async function deal(go: () => void) {
  if (await claim()) go();
  else busy.value = true;
}
/** Takes the match over from the other page, as it stands. */
export async function dealHere() {
  busy.value = false;
  const was = doing() ?? 'own';
  if (!(await claim(0, true))) return;
  [saved.value, other.value] = [get<Match>('table'), get<Match>('other')];
  borrowed.value = get<Borrowed>('borrowed');
  takeUp(was);
}
const now = (s: Session): Doing => (s.door ? (s.table!.game ? 'deals' : 'seats') : s.table!.game ? 'alone' : 'own');
effect(() => {
  const s = session.value;
  if (!s) leaveOff();
  else if (s.table && !s.practice) note(now(s));
});
// The other page goes on from what was kept last. Nothing is written here any more, and nobody is told that the room has closed.
taken.stop = () => {
  const s = session.peek();
  if (!s?.table || s.practice) return;
  s.table.halt();
  s.door?.close();
  s.link.close();
  tab.set(null);
  sheet.value = null;
  queue.value = [];
  instead.value = null;
  [saved.value, other.value] = [get<Match>('table'), get<Match>('other')];
  session.value = null;
  busy.value = true;
};

/** A browser that was sent here by a link of a room: the page comes from the app that holds the table. */
export const invited = () => !!webRoom() || !window.guandanLan && location.protocol === 'http:' && (location.hash === '#join' || /^(\d+\.){3}\d+$/.test(location.hostname) && location.hostname !== '127.0.0.1');

/**
 * Whom the host has sent away, for each of the last rooms, by what is public of its key: two matches can be kept, each
 * with its room, and who was sent away stays away from that room whichever match goes on there.
 */
type Shut = { room: string; out: Gone[] };
const thisRoom = () => (window.guandanLan ? 'lan' : roomKey()?.x ?? '');
// Also called during startup with the explicit ID of an expired loan, before a table has opened.
function keepOut(out: Gone[], room = thisRoom()) {
  return put('out', [...(out.length ? [{ room, out }] : []), ...(get<Shut[]>('out') ?? []).filter((x) => x.room !== room)].slice(0, 4));
}
/** Whoever has muted the host goes on not hearing them as long as the link is the same. */
const named = (table: Table, again: boolean) => {
  const was = get<{ room: string; badge: string }>('host');
  return table.invite(again, was?.room === thisRoom() ? was.badge : undefined);
};
const shutOut = () => get<Shut[]>('out')?.find((x) => x.room === thisRoom())?.out ?? [];

/** Friends who have found the table full, and wait for a seat. Known only where it is dealt. */
export const queue = signal<string[]>([]);
/** Tables of a friend's room. */
const adopted = new WeakSet<Table>();
function sitDown(table: Table, door: Door | null = null) {
  queue.value = [];
  table.onout = () => still() && keepOut(table.removed());
  table.onqueue = (names) => (queue.value = names.map((n) => (n === GUEST ? t(GUEST) : n)));
  // A robot seat keeps its level, rules are kept for the next time.
  table.onroom = () => {
    // the rules that somebody else chose are not one's own for the next time
    if (!still() || adopted.has(table)) return;
    const s = table.saved();
    setup.value = { settings: anew(s.settings), levels: [...s.chairs.map((c) => c.robot), ...setup.peek().levels.slice(s.chairs.length)] };
  };
  table.onsave = (s) => {
    if (!still()) return;
    if (session.peek()?.table === table) note(now(session.peek()!));
    if (tab.get() === 'deals' || tab.get() === 'seats') tab.set(s.game ? 'deals' : 'seats');
    // who sat where, for when this page is loaded anew between two matches
    put('seats', { ...s, game: null });
    // back at the seats the match is kept until another one begins
    if (!table.game) return;
    hooks.write?.(table, s);
    // one that is over is nothing to come back to
    store(table, table.game.look(0).phase !== Phase.MatchOver ? s : null);
  };
  session.value = { link: near(table, me()), table, door };
}

/** Another match would take the place of the one that was put away: what to do if that is wanted. */
export const instead = signal<{ go: () => void; lost: Match } | null>(null);
/** The match at whose table one still sits, but does not want to play on. */
let given: Table | null = null;
/** Ends the match and goes back to the seats. */
export function giveUp(table: Table) {
  given = table;
  table.end();
}
/** How a match stands that was put away. */
export function lookInto(m: Match) {
  const table = Table.restore(m, engine, robots, pace);
  const look = table?.game?.look(0) ?? null;
  table?.close();
  return look;
}
/** Begins a match, but asks first if another one would be lost by it. */
export function beginning(go: () => void) {
  if (session.value?.table && session.value.table === given) return go();
  const friends = left().length > 0;
  // only one in which something has happened
  const lost = loses([saved.value, other.value], friends).find((m) => {
    const look = lookInto(m);
    return !!look && (look.round > 1 || look.log.length > 0);
  });
  if (!lost) return go();
  instead.value = { go, lost };
}

export const sitAlone = (begin: boolean) => deal(() => seat(begin));
function seat(begin = false) {
  callRobots();
  const table = new Table(engine, robots, setup.value.settings, setup.value.levels, pace);
  sitDown(table);
  if (begin) table.begin();
}
/** There are two matches to go on with: asks which. */
export const choosing = signal(false);
export const goOn = (m = matches()[0] ?? null) => deal(() => sitAgain(m));
function sitAgain(m = saved.value) {
  callRobots();
  if (m && m === other.value) [saved.value, other.value] = [m, saved.value];
  // the room that is kept may be one from before, and nobody asked for it in a match against robots
  const friends = m && withFriends(m);
  const table = m && Table.restore(m, engine, robots, pace);
  if (!table) {
    saved.value = null;
    return seat();
  }
  // whoever held the table then holds it now, and friends come back by the link that they have
  holder = table;
  if (friends) shared.add(table);
  if (m.lent) adopted.add(table);
  sitDown(table);
  // a match of an earlier version has a link of its own, and its friends wait there
  if (!window.guandanLan && friends && m.room) giveBack(), put('room', m.room);
  // a room that the host has closed stays closed until they open it
  if (!window.guandanLan && friends && (m.room !== null ? get('room') : borrowedFor(m))) void roomOpens(true);
  // in the app too: those on the same Wi-Fi try the address again and again, and those on the web their link
  if (window.guandanLan && friends && m.lan) void roomOpens(true).then(() => m.room && online.peek() ? openWeb() : undefined);
}

/** The table that was on its way back into its room, which may have been declined or failed: friends still have that link. */
let back: Table | null = null;
export const openRoom = async () => {
  if (!session.peek() && !(await claim())) return void (busy.value = true);
  await roomOpens(!!back && back === session.peek()?.table && !!get('room'));
  // who would rather not go online deals nothing, and keeps no other page from it
  if (!session.peek()) leaveOff();
};
/** In the middle of a match: shows how friends get in, and opens a room if there is none. */
export async function invite() {
  if (!session.value?.door) await openRoom();
  if (session.value?.door) sheet.value = 'invite';
}
/** The table for which a room is on its way: nobody can be invited yet. */
export const opening = signal<Table | null>(null);
async function roomOpens(again: boolean) {
  let s = session.value;
  if (again) back = s?.table ?? null;
  const way = window.guandanLan ? null : await askOnline();
  if (way === false || session.peek() !== s) return;
  if (!s) {
    seat();
    s = session.value!;
  }
  if (!s.table || s.door || !canHost() || opening.value === s.table) return;
  opening.value = s.table;
  roomFailed.value = false;
  if (!again) giveBack();
  if (way && !borrowed.peek() && !(await isBack(s.table))) return void (opening.value === s.table && (opening.value = null));
  // whoever was removed stays out as long as the room has this link, also after it was closed
  s.table.shutOut(shutOut());
  // before the door is open: friends may be waiting behind the link
  const badge = named(s.table, again);
  const lan = window.guandanLan ?? newWeb(way === 'direct');
  const door = await Door.open(lan, () => session.value?.table ?? null).catch((e) => void (console.error(e), (roomFailed.value = true)));
  if (opening.value === s.table) opening.value = null;
  if (!door) return;
  // a new room has its key only now
  if (!borrowed.peek()) put('host', { room: thisRoom(), badge });
  if (lan instanceof WebRoom) door.web.value = lan;
  if (session.value?.table !== s.table) return door.close();
  session.value = { ...s, door };
  if (!again && lan instanceof WebRoom) s.table.anew();
}
/** The friend to whom one's own room was lent, and who still deals in it. */
export const elsewhere = signal<Lent | null>(null);
/** Whether one may deal under one's own link: if it was lent, nobody may be there any more. */
async function isBack(table: Table): Promise<boolean> {
  const l = lent();
  if (!l || l.back) return true;
  const there = await dealtAt(l.mark);
  if (opening.peek() !== table || session.peek()?.table !== table) return false;
  if (there === 'no') put('lent', { ...l, back: true });
  else if (there === 'yes') elsewhere.value = l;
  else roomFailed.value = true;
  return there === 'no';
}
/** Into one's own room, as a guest of the friend who has it. */
export function goThere(mark: string) {
  elsewhere.value = null;
  leave();
  enter(mark);
}
/** A room with another link, and the friend keeps the old one. */
export function openAnother() {
  elsewhere.value = null;
  const was = get<Kept>('room');
  [saved.value, other.value] = moved([saved.peek(), other.peek()], was, null);
  keepOut([], was?.x);
  put('room', null);
  put('lent', null);
  void openRoom();
}
function enter(mark: string) {
  history.replaceState(null, '', `${location.pathname}${location.search}#r=${mark}`);
  hash.value = location.hash;
  void join();
}
export function closeRoom() {
  permission.peek()?.(false);
  const s = session.value;
  if (!s?.door) return;
  s.table!.closeDoor();
  s.door.close();
  queue.value = [];
  // the link stays for the next time; going on with the match alone does not open the room
  if (borrowed.peek()) giveBack();
  else [saved.value, other.value] = moved([saved.peek(), other.peek()], get('room'), null);
  if (holder === s.table && saved.peek()?.lan) saved.value = { ...saved.peek()!, lan: false };
  if (!s.table!.game) shared.delete(s.table!);
  tab.set(null);
  session.value = { ...s, door: null };
}

/** At the seats: another link for this room. The old one leads nowhere from now on; who is here goes along. */
export async function renewLink() {
  const s = session.peek(), old = s?.door?.web.peek(), was = get<Kept>('room');
  if (!s?.table || !old || s.table.game || opening.peek() || borrowed.peek()) return;
  opening.value = s.table;
  const web = newWeb(old.allowDirect, true);
  try {
    await s.door!.also(web);
  } finally { opening.value = null; }
  if (session.peek()?.door !== s.door) return web.close();
  s.door!.web.value = web;
  [saved.value, other.value] = moved([saved.peek(), other.peek()], was, get('room'));
  put('lent', null);
  // whoever was removed is known by the old link only
  keepOut([], was?.x);
  s.table.shutOut(shutOut());
  put('host', { room: thisRoom(), badge: named(s.table, false) });
  s.door!.leadTo(old, s.door!.linkOf(web));
  s.table.anew();
}

interface Own { room: Kept; match: Match | null }
/** What is kept here of the room behind a link, if it is one's own: whoever opened it must not sit down in it a second time. */
export async function ownRoom(mark: string): Promise<Own | null> {
  const l = lent();
  // a friend deals there
  if (l?.mark === mark && !l.back) return null;
  const all = [...matches().map((match) => ({ room: (match.room ?? borrowedFor(match)) as Kept | null | undefined, match })), { room: roomKey(), match: null }];
  for (const { room, match } of all) if (room && (await markIn(room)) === mark) return { room, match };
  return null;
}
/** To one's own table, by the link that was meant for others. */
export function backToRoom({ room, match }: Own) {
  decline();
  void deal(() => {
    if (match) return sitAgain(match);
    if (!borrowed.peek()) put('room', room);
    takeUp('seats');
  });
}

export async function join() {
  const mark = webRoom();
  if (mark) {
    const by = await askOnline();
    if (!by || webRoom() !== mark || session.peek()) return;
    const who = { ...me(), name: cleanName(prefs.value.name) || GUEST, ...(!window.guandanLan && { takes: true as const }) };
    tab.set(mark);
    const way = new WebWay(mark, by === 'direct');
    way.before = nameAt(who.key, fromText(mark)!).then((k) => void (who.key = k));
    const link = far(way, who);
    link.onmoved = (to) => {
      const now = `#r=${to}`;
      for (const [k, v] of relinked) if (v === location.hash) relinked.set(k, now);
      relinked.set(location.hash, now);
      leave();
      history.replaceState(history.state, '', location.pathname + location.search + now);
      hash.value = now;
      void join();
    };
    const s: Session = { link, table: null, door: null, way };
    session.value = s;
    hooks.entered?.(s, mark);
    return;
  }
  const ws = new URL('ws', location.href.split('#')[0]);
  ws.protocol = 'ws:';
  session.value = { link: far(ws.href, { ...me(), name: cleanName(prefs.value.name) || GUEST }), table: null, door: null };
}

// ---- the room goes to another device: handover.tsx ----

/** Whether this page may deal. Asked before anything is promised. */
export const canDealHere = () => claim();
/**
 * Nothing is dealt here any more, and nobody is told: whoever sits at this table finds the other device under the same
 * link, and so does this one. `keeps`: the match stays here too, without the room.
 */
export function giveAway(mark: string, keeps = false) {
  const s = session.peek();
  if (!s?.table) return;
  const { table } = s;
  store(table, keeps && table.game && table.game.look(0).phase !== Phase.MatchOver ? table.saved() : null);
  // no match that is kept here leads back into that room
  if (!borrowed.peek()) [saved.value, other.value] = moved([saved.peek(), other.peek()], get('room'), null);
  table.onsave = table.onroom = table.onout = () => {};
  table.onqueue = () => {};
  put('seats', null);
  table.halt();
  s.door?.close();
  s.link.close();
  giveBack();
  sheet.value = null;
  queue.value = [];
  instead.value = null;
  tab.set(null);
  session.value = null;
  enter(mark);
}
/** Deals from here on what another device has dealt, or this one before it gave it away. `loan`: in a friend's room. `own`: what this device was called in it. */
export async function adopt(s: Saved, room: Kept, out: Gone[], loan: Loan | null, own?: string) {
  session.peek()?.link.close();
  // it is this device's own room again, whether it can deal there now or not
  const l = lent();
  if (!loan && l) put('lent', { ...l, back: true });
  if (!(await claim())) return void (rescue(s, loan ? null : room), tab.set(null), (session.value = null), (busy.value = true));
  decline();
  callRobots();
  const table = Table.restore(s, engine, robots, pace);
  if (!table) return void (session.value = null);
  if (loan) adopted.add(table), borrow({ ...loan, room, at: Date.now() });
  else giveBack();
  if (own) table.taken(own);
  keepOut(out);
  if (!table.game) table.rise();
  shared.add(table);
  sheet.value = null;
  sitDown(table);
  // whoever has no name is called something else here
  session.peek()!.link.meet(me());
  await roomOpens(true);
}

/** Friends who would be left without a table. */
export const left = () => {
  const s = session.value;
  return s?.table ? (s.link.scene.value?.seats ?? []).flatMap((x) => (x.kind === 'person' && !x.host && x.here ? [x.name] : [])) : [];
};
/** One tap does not end the evening of others. */
export const mayLeave = () => (left().length ? void (sheet.value = 'leave') : leave());
/** The host has gone and will be back: waits under the same link. */
export function waitForHost() {
  leave();
  join();
}
export function leave() {
  permission.peek()?.(false);
  const s = session.value;
  // what another page deals is not written over by this one
  if (!s || (s.table && !s.practice && !still())) return;
  if (s.practice) s.table?.close();
  else if (s.table) {
    // Who only looked at the seats keeps the match that was put away before.
    const { game } = s.table;
    const later = !!game && game.look(0).phase !== Phase.MatchOver;
    if (game) store(s.table, later ? s.table.saved() : null);
    // a friend's room closes with the page that borrowed it
    s.table.close(later && !borrowed.peek());
    s.door?.close();
    giveBack();
  } else s.link.ask({ do: 'bye' });
  s.link.close();
  tab.set(null);
  // what was open may be about the people who were here
  sheet.value = null;
  queue.value = [];
  instead.value = null;
  session.value = null;
}

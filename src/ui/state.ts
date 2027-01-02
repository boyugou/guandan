// What the player has chosen, the match that goes on, and where on the screen we are.

import { effect, signal } from '@preact/signals';
import { Engine, Phase, Taste } from '../engine/engine';
import { jokers, lang, LANGS, t, wanted, type Lang } from '../lang';
import { before } from '../fresh';
import { rules } from '../load';
import { cleanLook, type Dressed } from '../looks';
import { excluded } from '../mutes';
import { Door, far, near, type Link, type Me } from '../net/link';
import { canSeal, fromText, isMark, type Kept, markOf, nameAt, restore as restoreKey, toText } from '../net/seal';
import { RoomUnusable, roomIn, WebRoom, WebWay } from '../net/web';
import { GUEST, HOST, ME, type Level, type Settings } from '../table/protocol';
import type { Practice } from '../practice/session';
import type { Gap, Habits, Shape, Way } from './arrange';
import type { Drive } from '../scene/stage';
import type { PlaceId } from './place';
import { onward, SETTINGS, settle } from '../table/settings';
import { cleanName, NAMES, PACE, Table, type Saved } from '../table/table';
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
  /** What the real picture may cost. */
  drive: Drive;
}
export interface Setup { settings: Settings; levels: [Level, Level, Level, Level] }

export const get = <T,>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(`guandan.${key}`) ?? 'null');
  } catch {
    return null;
  }
};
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
/** Whether the last save was refused (storage full or blocked). The old data stays readable. */
export const saveFailed = signal(false);

/** Read once before any effect writes anything, so old saves can be judged and migrated safely. */
type Snapshot = { state: 'ok'; value: unknown } | { state: 'missing' | 'corrupt' | 'denied' };
function snapshot(area: 'local' | 'session', key: string): Snapshot {
  let text: string | null;
  try {
    text = (area === 'local' ? localStorage : sessionStorage).getItem(key);
  } catch {
    return { state: 'denied' };
  }
  if (text === null) return { state: 'missing' };
  try {
    return { state: 'ok', value: JSON.parse(text) };
  } catch {
    return { state: 'corrupt' };
  }
}
const BOOT = {
  table: snapshot('local', 'guandan.table'),
  seats: snapshot('local', 'guandan.seats'),
  room: snapshot('local', 'guandan.room'),
  tab: snapshot('session', 'guandan.tab'),
};

export const prefs = signal<Prefs>({
  ...{ name: '', face: Math.floor(Math.random() * 8), sound: 0.8, music: 0, air: true, voice: 2, arrange: 'rank', taste: Taste.Even, rising: false, levels: 'strength', front: 'left', shape: 'auto', gap: 1, stay: false, begin: null, careful: false, swipe: false, four: false, counter: false, skip: false, recall: true, big: false, lefty: false, place: 'yard', tempo: 1, lang: wanted([new URLSearchParams(location.search).get('lang') ?? '', ...(navigator.languages ?? [navigator.language])]), flat: false, drive: 'auto' },
  ...get<Partial<Prefs>>('prefs'),
} as Prefs);
// once it could only be on or off
if (typeof prefs.peek().music !== 'number') prefs.value = { ...prefs.peek(), music: prefs.peek().music ? 0.8 : 0 };
{
  const { face, look, name } = prefs.peek();
  prefs.value = { ...prefs.peek(), name: cleanName(typeof name === 'string' ? name : ''), face: NAMES[face] ? face : 0, look: cleanLook(look) };
}
effect(() => void put('prefs', prefs.value));
effect(() => {
  lang.value = prefs.value.lang in LANGS ? prefs.value.lang : 'en';
  jokers.value = prefs.value.jokers ?? lang.value;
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
export const setup = signal<Setup>(setups ? { levels: (setups.of === OF && setups.levels) || SETUP.levels, settings: settle(setups.settings) } : SETUP);
effect(() => void put('setup', { ...setup.value, of: OF }));

export const pace = { ...PACE };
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
  await prepareStorage();
  engine = await Engine.start(await rules());
  robots = new Robots(engine);
  resume();
}
/** Lets the robots come while the player still looks around. */
export const callRobots = () => void robots.call();

// ---- where we are ----

/** At home, at a table of one's own, or at somebody else's. */
export interface Session { link: Link; table: Table | null; door: Door | null; /** to a room on the web */ way?: WebWay; /** not the match, but something beside it: src/practice */ practice?: Practice }
/** Told when a round played here is over: src/practice/session.ts writes it down. */
export const hooks: { write?: (table: Table, saved: Saved) => void } = {};
export const session = signal<Session | null>(null);
/** One's own egg is being dressed. */
export const dressing = signal(false);
export const sheet = signal<'settings' | 'rules' | 'together' | 'record' | 'invite' | 'leave' | 'skill' | 'replace' | 'safety' | 'end' | null>(null);
/** The web room that a stored table belongs to, enough to open it again under the same link. */
export interface RoomPass { mark: string; key: Kept }
export type RoomMode = 'offline' | 'web' | 'lan' | 'mixed';
export type RoomState = 'none' | 'valid' | 'unconfirmed' | 'closed';
export type LostReason = 'unusable' | 'missing' | 'conflict' | 'corrupt';
export interface Stored extends Saved {
  /** Local revision of the saved shape; never sent to other players. */
  rev?: 2;
  /** Which local table this save belongs to. */
  tableId?: string;
  /** Its web room, if any. Kept beside the table, not only in a global key. */
  room?: RoomPass;
  roomMode?: RoomMode;
  roomState?: RoomState;
  /** Why an old room could not be restored, so a new invitation can be offered. */
  roomLost?: LostReason;
  /** Mark of a web room whose key was damaged, kept only to release its old offline seats on a new link. */
  roomMark?: string;
}
export const saved = signal<Stored | null>(BOOT.table.state === 'ok' ? (BOOT.table.value as Stored) : null);
const storeReady = signal(false);
effect(() => {
  if (!storeReady.value) return;
  const ok = put('table', saved.value);
  saveFailed.value = !ok;
});
// another tab has played on, or ended the match: going on from the old one would take that back
window.addEventListener('storage', (e) => {
  if ((e.key === 'guandan.table' || e.key === null) && !session.peek()?.table?.game) saved.value = get<Stored>('table');
});

/** Whether old room recovery is waiting, or why it could not bring the old link back. */
export const recovery = signal<LostReason | 'waiting' | null>(null);
/** The web room that was kept for the match, restored after a reload. */
const WAIT_CONFIRM = 30_000;
let confirmTimer: ReturnType<typeof setTimeout> | undefined;
const clearConfirm = () => {
  clearTimeout(confirmTimer);
  confirmTimer = undefined;
};
const waitConfirm = () => {
  clearConfirm();
  confirmTimer = setTimeout(() => {
    confirmationPending.value = false;
    recovery.value = 'waiting';
  }, WAIT_CONFIRM);
};
/** Whether an old room is waiting for one of its original guests to confirm it. */
export const confirmationPending = signal(false);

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
const SERVICES = 2;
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
type TabKind = 'deals' | 'seats' | 'alone' | 'lan' | 'guest';
interface TabState { kind: TabKind; table?: string; mark?: string }
const tab = {
  get: (): TabState | null => {
    let raw: string | null;
    try { raw = sessionStorage.getItem('guandan.tab'); } catch { return null; }
    if (!raw) return null;
    // earlier versions kept the answer here too
    raw = raw.replace(/^online-v\d\/((direct|relay)\/)?/, '');
    if (raw[0] === '{') {
      try {
        const x = JSON.parse(raw) as Partial<TabState>;
        if (x && ['deals', 'seats', 'alone', 'lan', 'guest'].includes(x.kind as string)) {
          return { kind: x.kind as TabKind, ...(typeof x.table === 'string' && { table: x.table }), ...(typeof x.mark === 'string' && { mark: x.mark }) };
        }
      } catch { /* falls through to no tab */ }
      return null;
    }
    if (raw === 'deals' || raw === 'seats' || raw === 'alone' || raw === 'lan') return { kind: raw };
    if (/^[\w-]{22}$/.test(raw)) return { kind: 'guest', mark: raw };
    return null;
  },
  set: (what: TabState | null) => {
    try {
      if (what === null) sessionStorage.removeItem('guandan.tab');
      else sessionStorage.setItem('guandan.tab', JSON.stringify(what));
    } catch { /* then one has to press once more */ }
  },
};
const hash = signal(location.hash);
addEventListener('hashchange', () => (hash.value = location.hash));
/** The room that the link leads to with which this page was opened. */
export const webRoom = () => (canSeal() ? roomIn(hash.value) : null);
export const decline = () => {
  permission.peek()?.(false);
  tab.set(null);
  history.replaceState(null, '', location.pathname + location.search);
  hash.value = '';
};
/** The room that was open before, for which friends have the link. `previous` restores the same mark or throws. */
function newWeb(previous: RoomPass | null, direct = false) {
  return new WebRoom(page(), previous?.key ?? null, (k) => put('room', k), previous?.mark ?? null, direct);
}
export const canOpenWeb = canSeal;
/** One more way in, for a room on the local network. */
export async function openWeb() {
  const s = session.peek();
  if (!s?.door || s.door.web.value || !s.table) return;
  const table = s.table;
  const door = s.door;
  const b = bindingOf(table);
  // old usable information is restored under its own link; a new link is a separate choice when it is unusable
  if (b.lost === 'unusable' || (b.lost && b.webState === 'unconfirmed')) {
    recovery.value = b.lost;
    return;
  }
  if (openingTask && openingTask.token === openToken) return openingTask.promise;
  const way = await askOnline();
  if (!way || session.peek()?.door !== door || door.web.peek() || session.peek()?.table !== table) return;
  const pass = b.web && b.webState !== 'closed' ? b.web : null;
  const token = openToken;
  let mine!: Promise<void>;
  mine = (async () => {
    await attachWeb(door, table, token, !pass, undefined, way === 'direct');
  })().finally(() => {
    if (openingTask?.promise === mine) openingTask = null;
  });
  openingTask = { token, promise: mine };
  return mine;
}
// the page is about to be loaded anew for a new version: resume() goes on from here
before.leaving = () => {
  const s = session.peek();
  if (!s || tab.get()) return () => {};
  // what could not be kept would be lost
  if (s.table?.game && get<Saved>('table')?.game !== saved.peek()?.game) return null;
  const b = s.table ? bindingOf(s.table) : null;
  tab.set(s.table ? { kind: 'alone', ...(b && { table: b.id }) } : { kind: 'lan' });
  return tab.get() ? () => tab.set(null) : null;
};
/** This page has been loaded anew, in the middle of something. */
function resume() {
  const was = tab.get();
  if (!was) return;
  if (was.kind === 'guest') {
    if (was.mark && webRoom() === was.mark) return online.peek() ? void join() : tab.set(null);
    return tab.set(null);
  }
  if (was.kind === 'alone' || was.kind === 'lan') {
    tab.set(null);
    if (was.kind === 'lan') return !webRoom() && invited() ? join() : undefined;
    return saved.value ? goOn() : sitAlone(false);
  }
  if (webRoom()) return tab.set(null);
  const seats = get<Stored>('seats');
  // the local table mark picks the right saved state, also when another match is kept besides it
  const mine = (x: Stored | null) => !!x && (was.table ? x.tableId === was.table : true);
  if (was.kind === 'deals') {
    if (saved.value && mine(saved.value)) return goOn();
    if (seats && mine(seats)) return openLobby(seats);
    return tab.set(null);
  }
  if (seats && mine(seats)) return openLobby(seats);
  // a stale tab whose saved table no longer matches goes home, where the kept match can still be continued
  tab.set(null);
}
/** Back in the lobby of a stored room: the seats as they were, never an older match of somebody else. */
function openLobby(seats: Stored) {
  const table = Table.restore(seats, engine, robots, pace, { legacyGate: seats.roomState === 'unconfirmed' && !!seats.room });
  callRobots();
  table?.rise();
  if (table) sitDown(table, null, seats);
  else return sitAlone(false);
  const b = table && bindingOf(table);
  if (b && !window.guandanLan && b.web && (b.webState === 'valid' || b.webState === 'unconfirmed') && !b.lost) void runOpen('auto');
}

/** A browser that was sent here by a link of a room: the page comes from the app that holds the table. */
export const invited = () => !!webRoom() || !window.guandanLan && location.protocol === 'http:' && (location.hash === '#join' || /^(\d+\.){3}\d+$/.test(location.hostname) && location.hostname !== '127.0.0.1');

/** Friends who have found the table full, and wait for a seat. Known only where it is dealt. */
export const queue = signal<string[]>([]);
/** Local metadata of one table: its entrances, the web room bound to it, and what is waiting to be confirmed. */
interface Binding { id: string; mode: RoomMode; web?: RoomPass; webState: RoomState; lost?: LostReason; legacy?: boolean; oldMark?: string }
const bindings = new WeakMap<Table, Binding>();
const newTableId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
const newBinding = (): Binding => ({ id: newTableId(), mode: 'offline', webState: 'none' });
const bindingOf = (table: Table): Binding => {
  let b = bindings.get(table);
  if (!b) bindings.set(table, (b = newBinding()));
  return b;
};
const isTableId = (x: unknown): x is string => typeof x === 'string' && /^[\w-]{8,64}$/.test(x);
const isRoomPass = (x: unknown): x is RoomPass => {
  const p = x as Partial<RoomPass> | null;
  return !!p && typeof p === 'object' && typeof p.mark === 'string' && isMark(p.mark) && !!p.key && typeof p.key === 'object';
};
function bindingFromStored(stored: Stored | null | undefined): Binding {
  if (!stored) return newBinding();
  const id = isTableId(stored.tableId) ? stored.tableId : newTableId();
  const pass = isRoomPass(stored.room) ? stored.room : undefined;
  const mode: RoomMode = stored.roomMode === 'web' || stored.roomMode === 'lan' || stored.roomMode === 'mixed' || stored.roomMode === 'offline' ? stored.roomMode : pass ? 'web' : 'offline';
  let webState: RoomState = stored.roomState === 'valid' || stored.roomState === 'unconfirmed' || stored.roomState === 'closed' || stored.roomState === 'none' ? stored.roomState : pass ? 'valid' : 'none';
  if (!pass && webState === 'valid') webState = 'none';
  const b: Binding = { id, mode, ...(pass && { web: pass }), webState };
  if (stored.roomLost === 'unusable' || stored.roomLost === 'missing' || stored.roomLost === 'conflict' || stored.roomLost === 'corrupt') b.lost = stored.roomLost;
  if (typeof stored.roomMark === 'string' && isMark(stored.roomMark)) b.oldMark = stored.roomMark;
  if (pass && stored.roomState === 'unconfirmed') b.legacy = true;
  return b;
}
const metaOf = (b: Binding): Partial<Stored> => ({
  rev: 2, tableId: b.id, roomMode: b.mode, roomState: b.webState,
  ...(b.web && { room: b.web }),
  ...(b.lost && { roomLost: b.lost }),
  ...(b.oldMark && { roomMark: b.oldMark }),
});
const withMeta = (table: Table, s: Saved): Stored => ({ ...s, ...metaOf(bindingOf(table)) });
function writeTab(table: Table, create = false) {
  const cur = tab.get();
  if (cur && cur.kind !== 'deals' && cur.kind !== 'seats') return;
  if (!cur && !create) return;
  const b = bindingOf(table);
  tab.set({ kind: table.game ? 'deals' : 'seats', table: b.id, ...(b.web && { mark: b.web.mark }) });
}
/** The binding changed: keep it with the seats, and with the match if one is on the table. */
function resync(table: Table) {
  if (session.peek()?.table !== table) return;
  const s = table.saved();
  const stored = withMeta(table, s);
  if (!put('seats', { ...stored, game: null })) saveFailed.value = true;
  writeTab(table);
  if (!table.game) return;
  if (table.game.look(0).phase === Phase.MatchOver) {
    saved.value = null;
    return;
  }
  saved.value = stored;
}

async function passFromKey(key: Kept): Promise<RoomPass | null> {
  const keys = await restoreKey(key).catch(() => null);
  if (!keys) return null;
  return { mark: toText(await markOf(keys.open)), key };
}
const samePersons = (a: Saved, b: Saved): boolean => {
  if (a.chairs.length !== b.chairs.length || a.settings?.rules?.people !== b.settings?.rules?.people) return false;
  return a.chairs.every((c, i) => {
    const [x, y] = [c.person, b.chairs[i]?.person];
    if (!x || !y) return !x && !y;
    return x.key === y.key && x.host === y.host && x.name === y.name;
  });
};
type Legacy = { kind: 'candidate'; pass: RoomPass } | { kind: Exclude<LostReason, 'unusable'> };
async function legacyCandidate(table: Stored, seats: Stored | null): Promise<Legacy> {
  const snap = BOOT.room;
  if (snap.state === 'missing') return { kind: 'missing' };
  if (snap.state !== 'ok' || !snap.value || typeof snap.value !== 'object') return { kind: 'corrupt' };
  const pass = await passFromKey(snap.value as Kept).catch(() => null);
  if (!pass) return { kind: 'corrupt' };
  if (!seats || seats.v !== 1 || seats.game !== null || !samePersons(table, seats)) return { kind: 'conflict' };
  return { kind: 'candidate', pass };
}
/** Read raw old saves once before anything is written: decide their room, keep the match, and only then allow saving. */
async function prepareStorage() {
  const rawTable = BOOT.table.state === 'ok' && BOOT.table.value && typeof BOOT.table.value === 'object' ? (BOOT.table.value as Stored) : null;
  if (BOOT.table.state === 'denied') saveFailed.value = true;
  const rawSeats = BOOT.seats.state === 'ok' && BOOT.seats.value && typeof BOOT.seats.value === 'object' ? (BOOT.seats.value as Stored) : null;
  if (rawTable && rawTable.v === 1) {
    let binding = bindingFromStored(rawTable);
    const pass = isRoomPass(rawTable.room) ? rawTable.room : undefined;
    const rawMark = (rawTable.room as { mark?: unknown } | undefined)?.mark;
    if (!pass && typeof rawMark === 'string' && isMark(rawMark)) binding.oldMark = rawMark;
    if (rawTable.rev !== 2 && !pass) {
      // an old table without its own binding: judge its candidate from the old global key and the seat snapshot
      if (rawTable.game) {
        const cand = await legacyCandidate(rawTable, rawSeats);
        binding = cand.kind === 'candidate'
          ? { id: binding.id, mode: 'web', web: cand.pass, webState: 'unconfirmed', legacy: true }
          : { id: binding.id, mode: 'offline', webState: 'none', lost: cand.kind };
      } else {
        binding = { id: binding.id, mode: 'offline', webState: 'none' };
      }
    } else if (rawTable.room !== undefined && !pass) {
      // the stored web recovery information is damaged; keep the match and offer a new invitation
      binding = { id: binding.id, mode: 'offline', webState: 'none', lost: binding.lost ?? 'corrupt' };
    } else if (rawTable.rev === 2 && rawTable.roomLost && !pass) {
      binding.lost = rawTable.roomLost;
      if (rawTable.roomState === 'closed') binding.webState = 'closed';
    }
    const upgraded: Stored = { ...rawTable, ...metaOf(binding) };
    if (!binding.web) delete upgraded.room;
    if (!binding.lost) delete upgraded.roomLost;
    if (!binding.oldMark) delete upgraded.roomMark;
    saved.value = upgraded;
    if (binding.lost) recovery.value = binding.lost;
  } else if (rawTable && rawTable.v !== 1) {
    saved.value = null;
  }
  storeReady.value = true;
}

/** The table for which a room is on its way: nobody can be invited yet. */
export const opening = signal<Table | null>(null);
let openingTask: { token: number; promise: Promise<void> } | null = null;
let openToken = 0;
type OpenKind = 'auto' | 'explicit' | 'renew';

function markUnusable(table: Table, pass: RoomPass | undefined) {
  const b = bindingOf(table);
  if (pass) b.web = pass;
  b.webState = 'unconfirmed';
  b.lost = 'unusable';
  b.legacy = false;
  resync(table);
  recovery.value = 'unusable';
}

function finishWeb(table: Table, web: WebRoom, fresh: boolean, old?: RoomPass) {
  const b = bindingOf(table);
  if (!web.mark || !web.kept) return;
  const pass: RoomPass = { mark: web.mark, key: web.kept };
  const wasLegacy = !!b.legacy && b.webState === 'unconfirmed';
  const previousMark = old?.mark ?? b.oldMark;
  b.web = pass;
  if (wasLegacy) {
    b.mode = window.guandanLan ? 'mixed' : 'web';
  } else {
    b.webState = 'valid';
    b.lost = undefined;
    b.legacy = false;
    b.oldMark = undefined;
    b.mode = window.guandanLan ? 'mixed' : 'web';
    recovery.value = null;
  }
  if (fresh) {
    // size first: a new room is for as many as the last setup asked for
    if (!table.game) table.size(setup.peek().settings.rules.people);
    // release offline seats that came through the old web room, or every offline seat of a closed room
    if (previousMark && previousMark !== pass.mark) table.anew({ source: 'web', via: previousMark });
    else table.anew();
    table.openGate();
  }
  writeTab(table, true);
  resync(table);
  if (wasLegacy) {
    confirmationPending.value = true;
    waitConfirm();
  } else {
    clearConfirm();
    confirmationPending.value = false;
  }
}

async function attachWebNew(table: Table, token: number, fresh: boolean, pass: RoomPass | null, old?: RoomPass, direct = false): Promise<boolean> {
  const web = newWeb(fresh ? null : pass, direct);
  let door: Door;
  try {
    door = await Door.open(web, () => session.peek()?.table ?? null);
  } catch (e) {
    web.close();
    if (e instanceof RoomUnusable) {
      markUnusable(table, pass ?? old);
      return false;
    }
    console.error(e);
    roomFailed.value = true;
    return false;
  }
  if (token !== openToken || session.peek()?.table !== table) {
    door.close();
    return false;
  }
  const cur = session.peek()!;
  door.web.value = web;
  session.value = { ...cur, door };
  finishWeb(table, web, fresh, old);
  return true;
}

async function attachWeb(door: Door, table: Table, token: number, fresh: boolean, old?: RoomPass, direct = false): Promise<boolean> {
  const b = bindingOf(table);
  const pass = fresh ? null : b.web ?? null;
  const web = newWeb(pass, direct);
  try {
    await door.also(web);
  } catch (e) {
    web.close();
    if (e instanceof RoomUnusable) {
      markUnusable(table, pass ?? old);
      return false;
    }
    console.error(e);
    roomFailed.value = true;
    return false;
  }
  if (token !== openToken || session.peek()?.table !== table || session.peek()?.door !== door) {
    web.close();
    return false;
  }
  door.web.value = web;
  finishWeb(table, web, fresh, old);
  return true;
}

async function runOpen(kind: OpenKind): Promise<void> {
  let s = session.peek();
  if (!s) {
    if (kind === 'auto') return;
    sitAlone(false, true);
    s = session.peek()!;
  }
  const table = s.table;
  if (!table || !canHost()) return;
  if (openingTask && openingTask.token === openToken) return openingTask.promise;
  // nothing goes online before the answer to the question
  let way: Online | null = null;
  if (!window.guandanLan) {
    const answer = await askOnline();
    if (!answer) return;
    way = answer;
  }
  if (session.peek()?.table !== table) return;
  if (openingTask && openingTask.token === openToken) return openingTask.promise;
  const token = openToken;
  opening.value = table;
  let mine!: Promise<void>;
  mine = (async () => {
    roomFailed.value = false;
    if (kind === 'auto') table.invite(true);
    else {
      table.invite(false);
      excluded.value = new Set();
    }
    const b = bindingOf(table);
    if (window.guandanLan) {
      let cur = session.peek();
      if (!cur || cur.table !== table) return;
      let door = cur.door;
      if (!door) {
        let made: Door;
        try {
          made = await Door.open(window.guandanLan, () => session.peek()?.table ?? null);
        } catch (e) {
          console.error(e);
          roomFailed.value = true;
          return;
        }
        if (token !== openToken || session.peek()?.table !== table) {
          made.close();
          return;
        }
        cur = session.peek()!;
        session.value = { ...cur, door: made };
        door = made;
        b.mode = b.web && b.webState !== 'closed' ? 'mixed' : 'lan';
        if (!table.game && kind !== 'auto') table.size(setup.peek().settings.rules.people);
        resync(table);
        writeTab(table, true);
      }
      cur = session.peek();
      if (!cur || cur.table !== table || cur.door !== door || !door || door.web.value) return;
      // an explicit local room does not open a web room on its own; only a valid saved web entrance is restored
      const pass = kind !== 'renew' && b.web && b.webState !== 'closed' && !b.lost ? b.web : null;
      if (pass || kind === 'renew') {
        const answer = await askOnline();
        if (!answer || token !== openToken || session.peek()?.table !== table || session.peek()?.door !== door || door.web.value) return;
        if (pass) await attachWeb(door, table, token, false, undefined, answer === 'direct');
        else await attachWeb(door, table, token, true, b.web, answer === 'direct');
      }
      return;
    }
    const now = session.peek();
    if (!now || now.table !== table) return;
    const door = now.door;
    if (door?.web.value && kind !== 'renew') return;
    const restore = kind !== 'renew' && !!b.web && b.webState !== 'closed' && !b.lost;
    const pass = restore ? b.web! : null;
    if (kind === 'auto' && !pass) return;
    const old = kind === 'renew' ? b.web : undefined;
    if (door) await attachWeb(door, table, token, !pass, old, way === 'direct');
    else await attachWebNew(table, token, !pass, pass, old, way === 'direct');
  })().finally(() => {
    if (openingTask?.promise === mine) {
      openingTask = null;
      if (opening.value === table) opening.value = null;
    }
  });
  openingTask = { token, promise: mine };
  return mine;
}

function sitDown(table: Table, door: Door | null = null, stored: Stored | null = null) {
  const binding = stored ? bindingFromStored(stored) : newBinding();
  bindings.set(table, binding);
  if (binding.lost) recovery.value = binding.lost;
  queue.value = [];
  table.excluded = (id) => excluded.peek().has(id);
  table.onqueue = (names) => (queue.value = names.map((n) => (n === GUEST ? t(GUEST) : n)));
  // an old candidate room becomes valid once one of its original guests has come back through the web entrance
  table.onconfirmed = () => {
    const b = bindingOf(table);
    if (b.webState !== 'unconfirmed' || !b.web) return;
    b.webState = 'valid';
    b.legacy = false;
    b.lost = undefined;
    clearConfirm();
    confirmationPending.value = false;
    recovery.value = null;
    resync(table);
  };
  // A robot seat keeps its level, rules are kept for the next time.
  table.onroom = () => {
    const s = table.saved();
    // how many play is kept as it was in the last room: without one there are always four
    const people = session.peek()?.door ? s.settings.rules.people : setup.peek().settings.rules.people;
    setup.value = { settings: { ...onward(s.settings), rules: { ...s.settings.rules, people } }, levels: s.chairs.slice(0, 4).map((c) => c.robot) as Setup['levels'] };
  };
  table.onsave = (s) => {
    const stored = withMeta(table, s);
    // who sat where, for when this page is loaded anew between two matches
    if (!put('seats', { ...stored, game: null })) saveFailed.value = true;
    const cur = tab.get();
    if (cur && (cur.kind === 'deals' || cur.kind === 'seats')) writeTab(table);
    // back at the seats the match is kept until another one begins
    if (!table.game) return;
    hooks.write?.(table, s);
    // one that is over is nothing to come back to
    saved.value = table.game.look(0).phase !== Phase.MatchOver ? stored : null;
  };
  session.value = { link: near(table, me()), table, door };
}

/** Another match would take the place of the one that was put away: what to do if that is wanted. */
export const instead = signal<(() => void) | null>(null);
/** The match at whose table one still sits, but does not want to play on. */
let given: Table | null = null;
/** Ends the match and goes back to the seats. */
export function giveUp(table: Table) {
  given = table;
  table.end();
}
/** Whether there is a match put away in which something has happened. */
function unfinished(): boolean {
  const table = saved.value && Table.restore(saved.value, engine, robots, pace);
  const look = table && table.game?.look(0);
  table?.close();
  return !!look && (look.round > 1 || look.log.length > 0);
}
/** Begins a match, but asks first if another one would be lost by it. */
export function beginning(go: () => void) {
  if (session.value?.table && session.value.table === given || !unfinished()) return go();
  instead.value = go;
}

/** Whether robots can play among six. Until then a table of six is one of people only, and alone there is nothing to choose. */
export const SIX_ALONE: boolean = false;
/** Six play only with friends: whoever opens a room finds it as it was the last time, and alone one is at a table of four. */
export function sitAlone(begin: boolean, room = false) {
  callRobots();
  const { settings } = setup.value;
  const table = new Table(engine, robots, room || SIX_ALONE ? settings : { ...settings, rules: { ...settings.rules, people: 4 } }, setup.value.levels, pace);
  sitDown(table);
  if (begin) table.begin();
}
export function goOn() {
  callRobots();
  // the room that is kept may be one from before, and nobody asked for it in a match against robots
  const kept = saved.value;
  const table = kept && Table.restore(kept, engine, robots, pace, { legacyGate: !!kept.room && kept.roomState === 'unconfirmed' });
  if (!table) {
    saved.value = null;
    sitAlone(false);
    return false;
  }
  // whoever held the table then holds it now, and friends come back by the link that they have
  sitDown(table, null, kept);
  if (!window.guandanLan && table.game) {
    const b = bindingOf(table);
    if (b.lost) recovery.value = b.lost;
    else if (b.web && (b.webState === 'valid' || b.webState === 'unconfirmed')) void runOpen('auto');
  }
}

export const openRoom = () => runOpen('explicit');
/** In the middle of a match: shows how friends get in, and opens a room if there is none. */
export async function invite() {
  if (!session.value?.door) await openRoom();
  if (session.value?.door) sheet.value = 'invite';
}
/** Replaces the web link of the current table with a new one. The local room, if open, stays. */
export async function renewRoom() {
  const s = session.peek();
  if (!s?.table) {
    await openRoom();
    return;
  }
  const table = s.table;
  const b = bindingOf(table);
  const old = b.web;
  if (s.door?.web.value) {
    const gone = s.door.web.value;
    s.door.closeOne(gone);
    s.door.web.value = null;
  }
  let cur = session.peek();
  if (cur?.door && !window.guandanLan) {
    cur.door.close();
    session.value = { ...cur, door: null };
  }
  clearConfirm();
  confirmationPending.value = false;
  // a fresh key is created; the old room and its offline web seats are replaced only after it works
  b.webState = old ? 'unconfirmed' : 'none';
  b.lost = undefined;
  await runOpen('renew');
}

export function closeRoom() {
  permission.peek()?.(false);
  const s = session.value;
  if (!s?.door || !s.table) return;
  const table = s.table;
  const b = bindingOf(table);
  const oldPass = b.web;
  const hadWeb = !!oldPass || b.webState === 'valid' || b.webState === 'unconfirmed';
  openToken++;
  opening.value = null;
  clearConfirm();
  confirmationPending.value = false;
  excluded.value = new Set();
  queue.value = [];
  tab.set(null);
  // clear this table's binding before closing, so save callbacks made meanwhile cannot write it back
  b.web = undefined;
  b.mode = 'offline';
  b.webState = hadWeb || b.webState === 'closed' ? 'closed' : 'none';
  b.lost = undefined;
  b.legacy = false;
  b.oldMark = undefined;
  const belongs = (x: Stored | null) => !!x && (x.tableId === b.id || (!x.tableId && !!oldPass && x.room?.mark === oldPass.mark));
  const kept = saved.peek();
  if (belongs(kept)) {
    const rest = { ...kept!, ...metaOf(b) };
    delete rest.room;
    delete rest.roomLost;
    saved.value = rest;
  }
  const seats = get<Stored>('seats');
  if (belongs(seats)) {
    const rest = { ...seats!, ...metaOf(b) };
    delete rest.room;
    delete rest.roomLost;
    put('seats', rest);
  }
  if (oldPass) {
    const global = get<Kept>('room');
    if (global && JSON.stringify(global) === JSON.stringify(oldPass.key)) put('room', null);
  }
  table.closeDoor();
  s.door.close();
  session.value = { ...session.peek()!, door: null };
  // a closed match goes on as a table of four until it is opened anew
  table.size(4);
  resync(table);
}

export async function join() {
  const mark = webRoom();
  if (mark) {
    const by = await askOnline();
    if (!by || webRoom() !== mark || session.peek()) return;
    const who = { ...me(), name: cleanName(prefs.value.name) || GUEST };
    tab.set({ kind: 'guest', mark });
    const way = new WebWay(mark, by === 'direct');
    way.before = nameAt(who.key, fromText(mark)!).then((k) => void (who.key = k));
    session.value = { link: far(way, who), table: null, door: null, way };
    return;
  }
  const ws = new URL('ws', location.href.split('#')[0]);
  ws.protocol = 'ws:';
  session.value = { link: far(ws.href, { ...me(), name: cleanName(prefs.value.name) || GUEST }), table: null, door: null };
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
  if (!s) return;
  openToken++;
  opening.value = null;
  clearConfirm();
  confirmationPending.value = false;
  if (s.practice) s.table?.close();
  else if (s.table) {
    // Who only looked at the seats keeps the match that was put away before.
    const table = s.table;
    const { game } = table;
    const later = !!game && game.look(0).phase !== Phase.MatchOver;
    if (game) saved.value = later ? withMeta(table, table.saved()) : null;
    table.close(later);
    s.door?.close();
  } else s.link.ask({ do: 'bye' });
  s.link.close();
  tab.set(null);
  // what was open may be about the people who were here
  sheet.value = null;
  queue.value = [];
  instead.value = null;
  recovery.value = null;
  session.value = null;
}

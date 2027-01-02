// The table: who sits where, whose turn it is, what everybody may see. It runs on the device that deals, also when one
// plays alone, and judges every move by the engine. People reach it through a `Port`, robots through a `Thinker`.

import { once, stop } from '../beat';
import { Kind, PASS, Phase, type Engine, type Game, type Move, type People, type Rules, type Seat } from '../engine/engine';
import { phrase, zh } from '../lang';
import { FIRST, FIRST_COUNT } from '../lang/phrases';
import { cleanLook, lookOf, near, type Dressed } from '../looks';
import { GUEST, HOST, ME, type Ask, type Level, type Scene, type Settings, type Sitter, type Tell } from './protocol';
import { isStory } from './parse';
import { badge, cleanWords, maySpeak, objectionable } from './say';
import { anew, atEnd, endsAfter, mayGoOn, mayUndo, onward, open, planned, recalled, settle, wanted } from './settings';
import { begun, count, isTally, moved, tell, type Story, type Tally } from './story';

export interface Thinker {
  move(blind: Uint8Array, level: Level): Promise<Move>;
  hint(blind: Uint8Array): Promise<Move[]>;
}

/** The way to one person. */
export type Port = (tell: Tell) => void;

interface Person {
  key: string;
  name: string;
  face: number;
  look?: string;
  host: boolean;
  port: Port | null;
  auto: boolean;
  /** Turns in a row that the clock ended. */
  slept: number;
  /** The others have waited for them since their line broke; from then on a robot plays without delay. */
  missed: boolean;
  /** Their page can take the room over. */
  takes?: boolean;
  /** People with the same number sit in the same room, and one of them has the device that is heard there. */
  place: number;
  loud: boolean;
  /** The page is not to be seen. */
  away: boolean;
  /** At how large a table their page can show them. */
  seats: number;
  /** How many phrases their page knows. */
  phrases: number;
  /** When they spoke lately, and when they took another name. */
  said: number[];
  named: number[];
}
/** `stand`: at a table of six nobody is at this seat, and the host lets the match go on with the simplest moves for it until somebody is. */
type Chair = { robot: Level; /** of the robot */ face: number; person: Person | null; stand: boolean; /** The host wants somebody else here: whoever comes next gets this one. */ offer?: boolean };

export interface Saved {
  v: 1;
  /** Random public host alias scoped to an invitation. No device key is needed to produce it. */
  hostBadge?: string;
  settings: Settings;
  /** Four, or six where the rules say so. */
  chairs: { robot: Level; face?: number; stand?: boolean; person?: { key: string; name: string; face: number; look?: string; host: boolean; place?: number; loud?: boolean } }[];
  game: string | null;
  /** Missing in what an older version kept. */
  story?: Story | null;
  /** Who has gone, and where they sat. */
  sat?: Sat[];
  round?: Played | null;
  /** Who has won how many matches in this room. */
  evening?: Tally | null;
  /** What those are known by who have dealt here before: key and mark. */
  known?: [string, string][];
}
/** Somebody who was sent away, with what the host needs to know them again. */
export interface Gone { key: string; name: string; face: number; look?: string }
/** The key of somebody, their seat and room, the round whose hand they have seen there, 0 for none, and until when nobody else gets the seat. */
type Sat = { key: string; seat: Seat; place: number; round: number; held?: number; /** only where their key is worth nothing any more: what they were called */ name?: string };
const BADGE = /^(h-[0-9a-z]{1,7}-[0-9a-z]{1,7}-)?[0-9a-z]{1,7}$/;
/** ms for which a seat is held, before a match, for somebody whose line has broken: a page that is loaded anew. */
const HOLD = 20_000;
/** ms for which a play can be taken back, and for which the others are asked. */
const UNDO = 10_000;
/** Alone it ends with one's own next turn and not with the time. */
const ALONE = 24 * 3600_000;

/** A round from its deal on: the game before anything was done, and then seat, kind, key, whether a robot did it, cards. */
export interface Played { start: string; moves: number[][] }

export interface Pace {
  /** How long a robot seems to think at least, in ms. */
  robot: number;
  /** After a trick, until the next one begins. */
  trick: number;
  /** Until a robot plays for somebody whose line is dead. */
  gone: number;
  /** Until the next round begins by itself where there is a clock. */
  round: number;
  /** Where several people play: at least so long a robot waits after cards that a person can still take back. */
  hold: number;
}
/** Knocking for whoever is to play, in ms: not before they have had so long, not sooner after another knock, and how often in one turn. All at the table share these. */
export const NUDGE = { after: 15_000, pause: 20_000, most: 2 };
export const PACE: Pace = { robot: 850, trick: 900, gone: 7000, round: 25_000, hold: 2000 };

/** Guests are put opposite the host first: two people are partners unless they want it otherwise. */
const ORDER: Seat[] = [0, 2, 1, 3, 4, 5];
/** The eggs by their faces: tea egg, salted duck egg, quail egg, red egg, white egg, farm egg, century egg, porcelain. */
export const NAMES = [zh('老秦'), zh('三姐'), zh('豆豆'), zh('小满'), zh('小周'), zh('大刘'), zh('九爷'), zh('梅姨')];

export const text = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
export const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** As long as eight Chinese characters or sixteen letters. */
export const cleanName = (name: string) => {
  let room = 16;
  const result = [...name.replace(/[\p{C}\p{Z}<>]+/gu, ' ').trim()].filter((c) => (room -= c < '\u0300' ? 1 : 2) >= 0).join('').trim();
  return objectionable(result) ? '' : result;
};

/** Whoever fails at what they are told does not keep the others from being told, nor the match from going on. */
const alone = (f: () => void) => {
  try {
    f();
  } catch (e) {
    console.error(e);
  }
};

export class Table {
  settings: Settings;
  game: Game | null = null;
  /** null where the beginning of the match is not known. */
  private story: Story | null = null;
  private evening: Tally | null = null;
  /** How it was before the last play of a person, and from when that is. */
  private before: { seat: Seat; at: number; save: Uint8Array; story: Story | null; moves: number; pass: boolean; /** a robot has played since */ seen: boolean } | null = null;
  /** One person and robots. At a table of six there are none: whoever is missing there is waited for. */
  private get alone() {
    return !this.six && this.chairs.filter((c) => c.person).length === 1;
  }
  /** That person asks to have it back. */
  private plea: { seat: Seat; at: number; waits: Set<Seat>; timer: number } | null = null;
  /** Whoever waits is looking on. */
  private shown = false;
  /** Who has taken something back in this round. */
  private undone = new Set<Seat>();
  /** The round that goes on, to look back at. */
  round: Played | null = null;
  private chairs: Chair[];
  private readonly people = new Map<string, Person>();
  private ready = new Set<Seat>();
  /** Who has found the table full and waits at the door, by their lines. */
  private readonly queue = new Map<Port, { name: string; /** asks for a seat once more */ sit?: () => void }>();
  /** Where people sat who have gone, by their keys: they come back to the same seat, and do not see another hand. */
  private readonly sat = new Map<string, Sat>();
  /** Who was sent away stays away from this room, by their keys, until the host lets them in again. */
  private readonly out = new Map<string, Gone>();
  /** The last number given to a room that people sit in. */
  private places = 0;
  /** Whose hint is being thought about, and whether they have asked again since. */
  private readonly hinting = new Map<Person, boolean>();
  private turn = 0;
  private broadcast = 0;
  private due: { timer: number; at: number } | null = null;
  private clockAt: number | null = null;
  /** Since when somebody is waited for, and the knocks for them in this turn. */
  private since = 0;
  private knocks: number[] = [];
  private epoch = 0;
  /** The epoch in which a robot is at work. */
  private busy = -1;
  private shut = false;
  /** Called whenever there is something new worth keeping. */
  onsave: (saved: Saved) => void = () => {};
  /** Called when who sits where has changed. */
  onroom: () => void = () => {};

  /** Called with the names of those who wait for a seat, when they have changed. Only the host is told. */
  onqueue: (names: string[]) => void = () => {};
  private hostBadge?: string;
  /** The room has been with another device: whoever dealt then is still known by the same mark, and stays blocked where they were. */
  private readonly known = new Map<string, string>();
  private idOf(key: string, host: boolean) {
    return host && this.hostBadge ? this.hostBadge : this.known.get(key) ?? badge(key);
  }

  /** The same invitation survives a reload. A new room gets a fresh alias even on the same device. */
  invite(resume: boolean, was?: string): string {
    if (resume && this.hostBadge) return this.hostBadge;
    this.hostBadge = was && BADGE.test(was) ? was : 'h-' + Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join('-');
    return this.hostBadge;
  }

  constructor(
    private readonly engine: Engine,
    private readonly thinker: Thinker,
    settings: Settings,
    levels: [Level, Level, Level, Level] = [3, 3, 3, 3],
    private readonly pace: Pace = PACE,
    private readonly random: () => number = Math.random,
  ) {
    const faces = NAMES.map((_, i) => ({ i, by: random() })).sort((a, b) => a.by - b.by);
    this.chairs = levels.map((robot, i) => ({ robot, face: faces[i].i, person: null, stand: false }));
    this.settings = settings;
    this.fit();
  }

  /** Six people play by themselves: there are no robots, and an empty chair is an empty chair. */
  private get six() {
    return this.settings.rules.people === 6;
  }
  private get seats(): Seat[] {
    return this.chairs.map((_, i) => i as Seat);
  }
  /** As many chairs as the rules want. Who loses theirs gets a free one; for whom there is none, they wait at the door. */
  private fit() {
    const n = this.settings.rules.people;
    // an older page could not show this table, and would sit there without a word
    for (const c of this.chairs) {
      const p = c.person;
      if (!p?.port || p.seats >= n) continue;
      p.port({ at: 'no', why: 'version' });
      p.port = null;
      this.leave(p);
    }
    while (this.chairs.length < n) this.chairs.push({ robot: 3, face: -1, person: null, stand: false });
    const over = this.chairs.splice(n).flatMap(({ person }) => person ?? []).sort((a, b) => +b.host - +a.host);
    for (const [key, x] of this.sat) if (x.seat >= n) this.sat.delete(key);
    for (const p of over) {
      const free = ORDER.find((s) => s < n && !this.chairs[s].person);
      // the host deals, and never waits at the door
      const seat = free ?? (p.host ? ORDER[1] : null);
      const out = seat === null ? p : this.chairs[seat].person;
      if (seat !== null) this.chairs[seat].person = p;
      if (!out) continue;
      this.people.delete(out.key);
      if (!out.port) continue;
      out.port({ at: 'no', why: 'full' });
      this.waits(out.port, out.name);
    }
    // also another clock comes by here: for whoever is gone the host's word stands
    for (const c of this.chairs) if (c.person?.port) c.stand = false;
  }

  // ---- coming and going ----

  /** Who sits where is kept at once: the page of the host may be gone before the next card is played. */
  private room() {
    alone(() => this.onsave(this.saved()));
    alone(() => this.onroom());
  }

  /** Somebody at the door. What they say goes into the function that comes back; `null` means their line is dead. */
  enter(port: Port, host = false): (ask: Ask | null) => void {
    let me: Person | null = null;
    return (ask) => {
      if (this.shut) return;
      if (!ask) {
        this.waits(port, null);
        if (me?.port === port) this.lost(me);
        return;
      }
      if (ask.do === 'hello') {
        if (ask.v !== 1 || (ask.seats ?? 4) < this.chairs.length) return port({ at: 'no', why: 'version' });
        // one line is one person, or a stranger could take all seats
        if (me && me.key !== ask.key) return;
        const sit = () => {
          if (!host && this.out.has(ask.key)) {
            this.waits(port, null);
            return port({ at: 'no', why: 'closed', by: 'host', refused: true });
          }
          me = this.hello(port, ask.key, ask.name, ask, host, sit);
          if (me) (me.seats = ask.seats ?? 4), (me.takes = !!ask.takes), (me.phrases = ask.phrases ?? FIRST_COUNT);
        };
        sit();
      } else if (me?.port === port) this.hear(me, ask);
    };
  }

  private hello(port: Port, key: string, name: string, { face, look }: Dressed, host: boolean, sit?: () => void): Person | null {
    let p = this.people.get(key);
    if (p && p.host !== host) return null;
    if (!p) {
      const known = cleanName(name);
      // who comes into a new room with another key is known by the name, as long as the seat is free
      const old = this.sat.get(key) ?? [...this.sat.values()].find((x) => x.name && x.name === known && this.chairs[x.seat] && !this.chairs[x.seat].person);
      const empty = ORDER.filter((s) => this.chairs[s] && !this.chairs[s].person && ![...this.sat.values()].some((x) => x.key !== key && x !== old && x.seat === s && Date.now() < (x.held ?? 0)));
      const round = this.nth();
      // somebody new sits down where nobody is expected back, and nobody sees a second hand of the same round
      const seat = old && empty.includes(old.seat) ? old.seat
        : old && round && old.round === round ? undefined
        : empty.find((s) => this.chairs[s].offer) ?? empty.find((s) => ![...this.sat.values()].some((x) => x.seat === s && round && x.round === round)) ?? empty[0];
      if (seat === undefined) {
        this.waits(port, cleanName(name) || GUEST, sit);
        port({ at: 'no', why: 'full' });
        if (this.game) this.shows([port]), (this.shown = true);
        return null;
      }
      p = { key, name: '', face: 0, host, port: null, auto: false, slept: 0, missed: false, place: old?.place ?? ++this.places, loud: false, away: false, seats: 4, phrases: FIRST_COUNT, said: [], named: [] };
      this.sat.delete(old?.key ?? key);
      this.people.set(key, p);
      this.chairs[seat].person = p;
      this.chairs[seat].offer = false;
    }
    // the same person on another tab or device: the old one is shown out
    const was = p.port;
    if (was && was !== port) alone(() => was({ at: 'no', why: 'closed', by: 'elsewhere' }));
    // whoever has just come back is given their time; who was never seen to go is not, for the others count on
    if (!p.port && this.game && !this.over() && this.game.look(0).current === this.seatOf(p)) {
      this.since = Date.now();
      this.knocks = [];
      // six have waited for them, and the clock has not
      if (this.six) this.clockAt = null;
    }
    // whoever sits here may take another name, but not one after the other: everybody is told of each
    const called = cleanName(name) || GUEST;
    if (p.name !== called && (p.port !== port || maySpeak(p.named, Date.now()))) p.name = called;
    p.port = port;
    this.chairs[this.seatOf(p)!].stand = false;
    this.waits(port, null);
    p.missed = false;
    p.away = false;
    Object.assign(p, { face, look });
    this.room();
    this.tell();
    this.stir(this.seatOf(p));
    return p;
  }

  private waits(port: Port, name: string | null, sit?: () => void) {
    const was = this.queue.get(port);
    if (name) this.queue.set(port, { name, sit });
    else this.queue.delete(port);
    if (was?.name !== (name ?? undefined)) this.onqueue([...this.queue.values()].map((x) => x.name));
  }
  /** A seat is free: the first at the door who may have it sits down at once. */
  private next() {
    for (const [port, { sit }] of [...this.queue]) {
      sit?.();
      if (!this.queue.has(port)) return;
    }
  }

  private lost(p: Person) {
    p.port = null;
    const seat = this.seatOf(p);
    if (!this.game) {
      this.leave(p);
      const sat = this.sat.get(p.key);
      if (sat) sat.held = Date.now() + HOLD;
    }
    this.room();
    this.tell();
    this.stir(seat);
  }

  private leave(p: Person) {
    const seat = this.seatOf(p);
    if (seat !== null) {
      this.chairs[seat].person = null;
      this.ready.delete(seat);
      this.sat.set(p.key, { key: p.key, seat, place: p.place, round: this.nth() });
      // the oldest is forgotten first
      if (this.sat.size > 24) this.sat.delete(this.sat.keys().next().value!);
    }
    this.people.delete(p.key);
  }

  /** The round that is being played, 0 if none is. */
  private nth(): number {
    return this.game && !this.over() ? this.game.look(0).round : 0;
  }

  private seatOf(p: Person): Seat | null {
    return this.seats.find((s) => this.chairs[s].person === p) ?? null;
  }

  // ---- what people say ----

  private hear(p: Person, ask: Ask) {
    const seat = this.seatOf(p);
    if (seat === null) return;
    switch (ask.do) {
      case 'sit':
        // in the room, or taking the place of a robot between two rounds
        if (this.mayMove() && this.chairs[ask.seat] && !this.chairs[ask.seat].person) this.swap(seat, ask.seat);
        return;
      case 'play': {
        if (ask.turn !== this.turn || !this.game || this.game.look(seat).current !== seat) return p.port?.({ at: 'no', why: 'turn' });
        const was = p.auto;
        p.slept = 0;
        p.auto = false;
        p.away = false;
        if (this.play(seat, ask.move)) return;
        p.port?.({ at: 'no', why: 'move' });
        if (was) this.go();
        return;
      }
      case 'hint':
        return void this.hint(p, seat);
      case 'undo':
        return this.begs(seat);
      case 'agree': {
        const { plea } = this;
        if (!plea?.waits.has(seat)) return;
        plea.waits.delete(seat);
        return ask.yes && plea.waits.size ? this.tell() : this.answer(ask.yes);
      }
      case 'ready':
        if (this.over() && !this.ready.has(seat)) {
          this.ready.add(seat);
          this.tell();
          this.go();
        }
        return;
      case 'auto':
        p.slept = 0;
        if (p.auto === ask.on) return;
        p.auto = ask.on;
        this.tell();
        return this.stir(seat);
      case 'say': {
        if (!maySpeak(p.said, Date.now())) return;
        // an older page would show nothing for a phrase that it does not know: it gets the words
        const text = phrase(ask.what - FIRST);
        for (const q of this.people.values()) q.port?.(text && ask.what - FIRST >= q.phrases ? { at: 'write', seat, text } : { at: 'say', seat, what: ask.what });
        return;
      }
      case 'write': {
        const text = cleanWords(ask.text);
        if (!this.settings.chat || !text) return;
        if (!maySpeak(p.said, Date.now())) return p.port?.({ at: 'no', why: 'slow' });
        for (const q of this.people.values()) q.port?.({ at: 'write', seat, text });
        return;
      }
      case 'place': {
        if (ask.among) return this.settle(ask.among, p);
        const other = ask.with === null ? null : this.chairs[ask.with]?.person;
        if (ask.with === null ? !this.mates(p).length : !other || other.place === p.place) return;
        p.place = other?.place ?? ++this.places;
        // whoever comes to a room brings no second voice into it
        p.loud = false;
        return this.tell();
      }
      // both change nothing in the play: no robot, no clock
      case 'away':
        if (p.away === ask.on) return;
        p.away = ask.on;
        return this.tell();
      case 'nudge':
        return this.nudge(seat);
      case 'loud':
      case 'sound': {
        const one = ask.do === 'loud' ? p : this.chairs[ask.from]?.person;
        if (!one) return;
        for (const q of this.mates(one)) q.loud = false;
        one.loud = true;
        return this.tell();
      }
      case 'handover':
        return this.onhandover(p.key, ask.step);
      case 'bye':
        p.port = null;
        this.leave(p);
        this.room();
        this.tell();
        return this.stir(seat);
    }
  }

  private nudge(from: Seat) {
    if (!this.game || this.over()) return;
    const { current } = this.game.look(0);
    const p = this.chairs[current].person;
    const now = Date.now();
    if (current === from || !p?.port || p.auto || now - this.since < NUDGE.after) return;
    if (this.knocks.length >= NUDGE.most || now - (this.knocks.at(-1) ?? -Infinity) < NUDGE.pause) return;
    this.knocks.push(now);
    for (const q of this.people.values()) q.port?.({ at: 'nudge', seat: from });
  }

  private mates(p: Person) {
    return [...this.people.values()].filter((q) => q !== p && q.place === p.place);
  }
  /** These are in one room, and nobody else is in it. One alone is with nobody; none at all: everybody is alone. */
  private settle(seats: Seat[], by: Person) {
    const all = [...this.people.values()];
    const own = seats.flatMap((s) => this.chairs[s]?.person ?? []);
    if (own.length < seats.length) return;
    if (own.length < 2) {
      const parted = (own.length ? own : all).filter((p) => this.mates(p).length);
      if (!parted.length) return;
      // the last one of a room stays where they are
      for (const p of parted) if (this.mates(p).length) p.place = ++this.places;
      return this.tell();
    }
    if (own.every((p) => p.place === own[0].place) && this.mates(own[0]).length === own.length - 1) return;
    // who was heard in the largest room so far still is. Else it is the device that deals, or the one that says it
    const crowd = (p: Person) => own.filter((q) => q.place === p.place).length;
    const heard = own.filter((p) => p.loud && crowd(p) > 1).sort((a, b) => crowd(b) - crowd(a))[0] ?? own.find((p) => p.host) ?? (own.includes(by) ? by : own[0]);
    const place = ++this.places;
    for (const p of own) [p.place, p.loud] = [place, p === heard];
    this.tell();
  }
  /** One device is heard in each room. When it is gone another one there takes over, and keeps that. */
  private gather() {
    for (const p of this.people.values()) {
      const all = [p, ...this.mates(p)];
      const speaker = all.find((q) => q.loud && q.port) ?? all.find((q) => q.port) ?? p;
      for (const q of all) q.loud = q === speaker;
    }
  }

  private async hint(p: Person, seat: Seat) {
    const { game, turn } = this;
    if (!game || this.six || game.look(seat).current !== seat || this.over()) return;
    // the button is not there then; a page of an older version has it, and waits for an answer
    if (!this.settings.hint) return p.port?.({ at: 'hint', moves: [], turn });
    // one question at a time, or the robots have no time left to think
    if (this.hinting.has(p)) return void this.hinting.set(p, true);
    this.hinting.set(p, false);
    const still = () => this.turn === turn && this.game === game && !this.shut;
    const ask = () => this.thinker.hint(game.blind(this.seed()));
    // the button waits for an answer: who thinks may fail once, and after that the simplest move has to do
    const moves = await ask().catch(() => (still() ? ask() : [])).catch(() => (still() ? game.legal().slice(0, 1) : []));
    const again = this.hinting.get(p);
    this.hinting.delete(p);
    if (still()) return p.port?.({ at: 'hint', moves, turn });
    // the answer comes too late, and they have asked again when it was their turn once more
    const now = this.seatOf(p);
    if (again && now !== null) void this.hint(p, now);
  }

  // ---- what the host does ----

  private mayMove() {
    return !this.held && this.between;
  }
  swap(a: Seat, b: Seat) {
    if (!this.mayMove() || !this.chairs[a] || !this.chairs[b]) return;
    this.trade(a, b);
    this.room();
    this.tell();
  }
  /** Draws lots for the seats, and with them for the teams. `dice` gives a whole number below n. */
  mix(dice = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n) {
    if (!this.mayMove()) return;
    for (let i = this.chairs.length; i > 1; i--) {
      const j = dice(i);
      if (j !== i - 1) this.trade((i - 1) as Seat, j as Seat);
    }
    this.room();
    this.tell();
  }
  private trade(a: Seat, b: Seat) {
    const [x, y] = [this.chairs[a], this.chairs[b]];
    [this.chairs[a], this.chairs[b]] = [y, x];
    // among six only people change places: the robots wait where they are until four play again
    if (this.six) [x.robot, x.face, y.robot, y.face] = [y.robot, y.face, x.robot, x.face];
    // whoever comes back goes where the chair is now
    for (const x of this.sat.values()) x.seat = x.seat === a ? b : x.seat === b ? a : x.seat;
    // it is people who are ready, not seats
    this.ready = new Set([...this.ready].map((s) => (s === a ? b : s === b ? a : s)));
    this.story &&= moved(this.story, a, b);
  }
  robot(seat: Seat, level: Level) {
    this.chairs[seat].robot = level;
    this.room();
    this.tell();
  }
  /** They do not come back to this room before the host lets them, whatever they do with this device's page. */
  dismiss(seat: Seat) {
    const p = this.chairs[seat]?.person;
    if (!p || p.host) return;
    this.expel(p);
    this.free(p, { by: 'host' });
  }
  private expel({ key, name, face, look }: Person) {
    this.out.set(key, { key, name, face, ...(look && { look }) });
    alone(() => this.onout());
  }
  /** Whom the host has sent away, the last one first. */
  removed(): Gone[] {
    return [...this.out.values()].reverse();
  }
  /** The list has changed. It belongs to the room and not to the match: whoever keeps it gives it back with shutOut. */
  onout: () => void = () => {};
  /** The room is opened again: who was sent away from it before, the last one first. */
  shutOut(list: Gone[]) {
    this.out.clear();
    for (const x of [...list].reverse()) this.out.set(x.key, { ...x, name: cleanName(x.name) || GUEST });
  }
  /** They may come back by the same link. Nobody fetches them. */
  readmit(key: string) {
    if (!this.out.delete(key)) return;
    alone(() => this.onout());
    this.room();
    this.tell();
  }
  private free(p: Person, why: { by?: 'host' } = {}) {
    const seat = this.seatOf(p);
    p.port?.({ at: 'no', why: 'closed', ...why, ...(why.by && { refused: true }) });
    p.port = null;
    this.leave(p);
    this.room();
    this.tell();
    this.stir(seat);
  }
  /** During a match somebody else is to play on at this seat, whether a guest sits there or nobody: who waits at the door, or who comes next. */
  replace(seat: Seat) {
    const chair = this.chairs[seat];
    const p = chair?.person;
    if (!this.game || !chair || p?.host) return;
    chair.offer = true;
    if (p) {
      this.expel(p);
      p.port?.({ at: 'no', why: 'closed', by: 'host', refused: true });
      p.port = null;
      this.leave(p);
      // whoever comes has a whole turn
      if (!this.over() && this.game.look(0).current === seat) {
        this.clockAt = null;
        this.since = Date.now();
        this.knocks = [];
      }
    }
    this.room();
    this.tell();
    this.stir(seat);
    this.next();
  }
  /** A match is over and others wait: as many of those who lost get up for them, and wait in their turn. Nobody asks the host to. */
  rotate() {
    const { winner } = this.game?.look(0) ?? { winner: -1 };
    if (!this.over() || winner < 0 || !this.queue.size) return;
    const first = [...this.queue];
    const losers = this.seats.flatMap((s) => { const { person: p } = this.chairs[s]; return (s & 1) !== winner && p?.port && !p.host ? [{ s, p, port: p.port }] : []; }).slice(0, first.length);
    for (const { s, p } of losers) {
      this.leave(p);
      // not back at once to the seat that they have just given up
      this.sat.delete(p.key);
      this.chairs[s].offer = true;
    }
    for (const [, { sit }] of first.slice(0, losers.length)) sit?.();
    for (const { p, port } of losers) {
      p.port = null;
      port({ at: 'no', why: 'full' });
      this.waits(port, p.name);
    }
    this.room();
    this.tell();
    this.go();
  }
  /** How many would get up. */
  get losers() {
    const { winner } = this.game?.look(0) ?? { winner: -1 };
    return !this.over() || winner < 0 ? 0 : Math.min(this.queue.size, this.seats.filter((s) => (s & 1) !== winner && this.chairs[s].person?.port && !this.chairs[s].person!.host).length);
  }
  /** Before a match: whoever sits here comes back in a moment by another link, which gives them another key. Their seat is kept for their name. */
  moves(seat: Seat) {
    const p = this.chairs[seat]?.person;
    if (this.game || !p?.port || p.host) return;
    p.port = null;
    this.leave(p);
    // whoever has no name takes the seat that is free
    if (p.name !== GUEST) Object.assign(this.sat.get(p.key)!, { name: p.name, held: Date.now() + HOLD });
    this.room();
    this.tell();
  }
  /** In a new room: by its link everybody comes as somebody new, so the seats of those who are gone are free. */
  anew() {
    for (const seat of this.seats) {
      const { person } = this.chairs[seat];
      if (!person || person.port) continue;
      this.free(person);
      const sat = this.sat.get(person.key);
      if (sat && person.name !== GUEST) sat.name = person.name;
    }
    this.room();
  }
  // ---- the room goes to another device: handover.ts ----

  /** While this is so no round begins and nobody changes seats. */
  private held = false;
  /** What is here has been sent to the other device. Whatever the host chose now would be lost with it. */
  private sent = false;
  hold(on: boolean) {
    this.held = on;
    this.sent = false;
    if (!on) this.go();
  }
  /** All hands lie open, or none are dealt. */
  get between() {
    return !this.game || this.over();
  }
  /** Those who could take the room over now. */
  takers(): { key: string; seat: Seat }[] {
    return this.seats.flatMap((seat) => {
      const p = this.chairs[seat].person;
      return p?.port && p.takes && !p.host ? [{ key: p.key, seat }] : [];
    });
  }
  /** False if they are not here. */
  hand(key: string, tell: Extract<Tell, { at: 'handover' }>): boolean {
    const port = this.people.get(key)?.port;
    if (port) alone(() => port(tell));
    return !!port;
  }
  onhandover: (key: string, step: Extract<Ask, { do: 'handover' }>['step']) => void = () => {};
  /** What another device needs to go on. null while a round is played. */
  given(): Saved | null {
    const { hostBadge, ...s } = this.saved();
    const host = [...this.people.values()].find((p) => p.host);
    const game = this.game?.saveOpen();
    this.sent = this.held;
    // how the round was played is in its game; the note to play it once more has the hands and what the next come from
    return this.between && game !== null ? { ...s, game: game ? text(game) : null, round: null, known: [...this.known, ...(host && hostBadge ? [[host.key, hostBadge] as [string, string]] : [])] } : null;
  }
  /** On the other device: others go on to know its person by the same mark. `key`: how that one was called here. */
  taken(key: string) {
    const host = [...this.people.values()].find((p) => p.host);
    this.hostBadge = this.known.get(host?.key ?? '') ?? badge(key);
    this.known.delete(host?.key ?? '');
    this.game?.reseed(crypto.getRandomValues(new Uint32Array(2)));
  }

  /** Nobody is let in any more: whoever sits here is sent away, and nobody goes on waiting at the door. */
  closeDoor() {
    this.evening = null;
    for (const p of [...this.people.values()]) if (!p.host) this.free(p);
    this.refuse();
    this.room();
  }
  private refuse(later = false) {
    const ports = [...this.queue.keys()];
    this.queue.clear();
    for (const port of ports) port({ at: 'no', why: 'closed', ...(later && { by: 'later' }) });
  }
  set(settings: Settings) {
    if (this.sent) return;
    // another limit begins with a whole turn
    if (settings.clock !== this.settings.clock) this.clockAt = null;
    const { game } = this, now = this.settings;
    if (!game) this.settings = anew(settings);
    else {
      // a round is played to its end as it began, and so is what is told of a match that is over
      const look = game.look(0), want = wanted(settings), was = wanted(now);
      const { next: _, early: __, start: ___, ...rest } = settings;
      const { rounds } = want.rules;
      const fine = look.phase === Phase.MatchOver || (now.early === undefined && !atEnd(now, look) && (!rounds || rounds > look.round));
      const rules = { ...want.rules, people: now.rules.people, rounds: fine ? rounds : was.rules.rounds };
      const same = (Object.keys(rules) as (keyof Rules)[]).every((k) => rules[k] === planned(now)[k]);
      const keep = { ...rest, rules: now.rules, recall: now.recall, counter: now.counter, hint: now.hint, ...(now.early !== undefined && { early: now.early }) };
      const looks = want.recall !== now.recall || want.counter !== now.counter || want.hint !== now.hint;
      this.settings = same && !looks ? keep : { ...keep, next: { recall: want.recall, counter: want.counter, hint: want.hint, ...(!same && { rules }) } };
      if (look.phase === Phase.RoundOver) this.settled();
      else if (look.phase === Phase.MatchOver) this.settings = { ...this.settings, recall: want.recall, counter: want.counter, hint: want.hint };
    }
    this.fit();
    this.room();
    this.go();
    this.tell();
  }
  /** What was chosen for the next round holds from now on: between two rounds, and the engine is told. */
  private settled() {
    const settings = onward(this.settings);
    // what the engine does not take is not said to hold either
    this.settings = this.game!.change(settings.rules) ? settings : { ...settings, rules: this.settings.rules };
  }
  /** The host ends the match after this round, or between two rounds after the next one; or has thought better of it. */
  finish(on: boolean) {
    const { game, settings } = this;
    if (!game || this.sent) return;
    const look = game.look(0), after = endsAfter(settings, look);
    if (on ? after === null : !mayGoOn(settings, look)) return;
    const { early, ...rest } = settings;
    const rules = { ...settings.rules, rounds: on ? after! : early! };
    if (!game.change(rules)) return;
    this.settings = on ? { ...rest, rules, early: settings.rules.rounds } : { ...rest, rules };
    this.room();
    this.tell();
  }
  /** Whether four or six play, before a match. */
  size(people: People) {
    if (!this.game && people !== this.settings.rules.people) this.set({ ...this.settings, rules: { ...this.settings.rules, people } });
  }
  /** At a table of six: whether the match goes on without whoever is not at this seat, until somebody is. */
  stand(seat: Seat, on: boolean) {
    const chair = this.chairs[seat];
    if (!this.six || !this.game || !chair || (on && chair.person?.port) || chair.stand === on) return;
    chair.stand = on;
    this.room();
    this.tell();
    this.stir(seat);
  }
  /** False, and nothing happens, if six are to play and not all of them are here. */
  begin(): boolean {
    if (this.held || this.six && !this.chairs.every((c) => c.person?.port)) return false;
    this.forget();
    this.game?.close();
    const seed = crypto.getRandomValues(new Uint32Array(2));
    const { start, ...settings } = anew(this.settings);
    this.settings = settings;
    this.game = this.engine.open(settings.rules, [seed[0], seed[1]], start);
    this.story = begun();
    // what was seen in the match before is over
    for (const x of this.sat.values()) x.round = 0, delete x.name;
    this.record();
    for (const p of [...this.people.values()]) {
      if (!p.port) this.leave(p);
      p.auto = false;
      p.slept = 0;
    }
    for (const c of this.chairs) c.stand = c.offer = false;
    this.changed();
    return true;
  }
  /** The host does not wait any longer for those who have not said that they are ready. */
  goOn() {
    if (!this.over() || this.held) return;
    this.another();
    this.changed();
  }
  private another() {
    this.forget();
    const game = this.game!;
    // after the last round of a match comes the first of another
    if (game.look(0).phase === Phase.MatchOver) this.settings = anew(this.settings);
    this.settled();
    game.next();
  }
  /** Everybody gets up: before a match nobody is waited for, but each finds the old seat. */
  rise() {
    for (const p of [...this.people.values()]) this.leave(p);
  }
  private forget() {
    if (this.plea) stop(this.plea.timer);
    this.plea = this.before = null;
    this.undone.clear();
  }
  /** Back into the room. */
  end() {
    this.forget();
    this.settings = anew(this.settings);
    this.game?.close();
    this.game = null;
    for (const p of [...this.people.values()]) if (!p.port) this.leave(p);
    for (const c of this.chairs) c.stand = false;
    this.changed();
  }
  /** Another page deals from here on. Nobody is told anything: they find it by themselves. */
  halt() {
    this.queue.clear();
    this.people.clear();
    this.close();
  }
  /** `later`: the match is kept, and goes on when the host comes back. */
  close(later = false) {
    for (const p of this.people.values()) if (!p.host) p.port?.({ at: 'no', why: 'closed', ...(later && { by: 'later' }) });
    this.refuse(later);
    this.shut = true;
    this.forget();
    this.epoch++;
    if (this.due) stop(this.due.timer);
    this.game?.close();
    this.game = null;
  }

  // ---- the match ----

  private over(): boolean {
    const phase = this.game?.look(0).phase;
    return phase === Phase.RoundOver || phase === Phase.MatchOver;
  }

  /** Writes the round down from here on. With six there is nothing to practise with, and it would be kept in vain. */
  private record() {
    this.round = this.game && !this.six ? { start: text(this.game.save()), moves: [] } : null;
  }

  /** ms for which this seat can take back what it played: its last play, until another person has played, once a round. */
  private undoes(seat: Seat): number {
    const { before } = this;
    if (before?.seat !== seat || this.plea || this.undone.has(seat) || this.over() || !mayUndo(this.settings)) return 0;
    if (this.alone) return ALONE;
    return before.seen ? 0 : Math.max(0, before.at + UNDO - Date.now());
  }
  private begs(seat: Seat) {
    if (!this.undoes(seat)) return;
    const waits = this.seats.filter((s) => { const { person: p, stand } = this.chairs[s]; return (s & 1) !== (seat & 1) && p?.port && !p.auto && !stand; });
    this.plea = { seat, at: Date.now(), waits: new Set(waits), timer: once(() => this.answer(false), UNDO) };
    if (!waits.length) return this.answer(true);
    // meanwhile no robot plays
    this.go();
    this.tell();
  }
  private answer(yes: boolean) {
    const { plea, before } = this;
    if (!plea) return;
    stop(plea.timer);
    this.plea = null;
    // nobody's time has run while it was decided
    if (this.clockAt) this.clockAt += Date.now() - plea.at;
    // asked and refused: not again and again
    this.undone.add(plea.seat);
    this.before = null;
    const game = yes && before && this.engine.load(before.save);
    if (!game) return this.go(), this.tell();
    // the host may have decided meanwhile after which round the match ends
    game.change(this.settings.rules);
    this.game?.close();
    this.game = game;
    this.story = before.story;
    if (this.round) this.round.moves.length = before.moves;
    this.changed();
  }

  private play(seat: Seat, move: Move, robot = false): boolean {
    const save = !robot && this.game?.look(0).phase === Phase.Play && this.game.save();
    const { story } = this, moves = this.round?.moves.length ?? 0;
    if (!this.game?.play(seat, move)) return false;
    if (!robot) {
      if (this.plea) stop(this.plea.timer), (this.plea = null);
      this.before = save ? { seat, at: Date.now(), save, story, moves, pass: move.kind === Kind.Pass, seen: false } : null;
    } else if (this.before) this.before.seen = true;
    this.story &&= tell(this.story, this.engine, this.game.look(seat), seat, move);
    const { phase, winner } = this.game.look(seat);
    if (phase === Phase.MatchOver) this.evening = count(this.evening, this.chairs.flatMap(({ person: p }, i) => (p ? [{ key: p.key, name: p.name, won: (i & 1) === winner }] : [])), Date.now());
    this.round?.moves.push([seat, move.kind, move.key, +robot, ...move.cards]);
    this.changed();
    return true;
  }

  private changed() {
    this.turn++;
    this.since = Date.now();
    this.knocks = [];
    this.ready.clear();
    this.clockAt = null;
    this.room();
    this.tell();
    this.go();
  }

  private seed = () => Math.floor(this.random() * 2 ** 32);

  /** Somebody at `seat` has come, gone or changed. A robot that thinks for another seat is left in peace. */
  private stir(seat: Seat | null) {
    if (!this.game || this.over() || this.game.look(0).current === seat || (!this.due && this.busy !== this.epoch)) this.go();
  }

  /** Sets what comes next: a robot's move, the end of somebody's time, the next round. */
  private go() {
    // A timer that is long overdue has slept with the device: nobody's time was running.
    if (this.due && Date.now() - this.due.at > 2000) {
      this.clockAt = null;
      this.since = Date.now();
    }
    if (this.due) stop(this.due.timer);
    this.due = null;
    const epoch = ++this.epoch;
    const { game } = this;
    if (!game || this.shut) return;
    if (this.plea) return;
    const look = game.look(0);
    const after = (ms: number, f: () => void) => {
      this.due = { at: Date.now() + ms, timer: once(() => epoch === this.epoch && f(), ms) };
    };
    if (look.phase === Phase.RoundOver || look.phase === Phase.MatchOver) {
      if (this.held) return;
      // whoever lets a robot play for them does not keep the others waiting
      // and among six nobody is left behind: the next round waits also for whoever is not here
      const waiting = this.seats.filter((s) => {
        const { person, stand } = this.chairs[s];
        return !this.ready.has(s) && !person?.auto && !stand && (this.six || person?.port);
      });
      const next = () => {
        // after the last round of a match comes the first of another
        if (look.phase === Phase.MatchOver) this.story = begun();
        this.another();
        this.record();
        this.changed();
      };
      // nobody here at all: the match waits for somebody to come back
      if (!waiting.length) return this.ready.size ? after(0, next) : undefined;
      if (this.settings.clock && look.phase === Phase.RoundOver && this.ready.size && !waiting.some((s) => !this.chairs[s].person?.port)) after(this.pace.round, next);
      return;
    }
    const seat = look.current;
    const { person, robot, stand } = this.chairs[seat];
    const fresh = look.last === null && look.log.length > 0;
    const bomb = look.last && (look.last.kind === Kind.Bomb || look.last.kind === Kind.StraightFlush || look.last.kind === Kind.JokerBomb);
    // the cards have to be dealt first, and a bomb gets its moment
    const wait = this.pace.trick * (fresh ? 1 : !look.log.length ? (look.anti ? 2.7 : 1.8) : look.last?.kind === Kind.JokerBomb ? 2 : bomb ? 1.1 : 0);
    // six wait for whoever is not here, until the host does not want to any more
    if (this.six && !stand && !person?.port && !person?.auto) return;
    if (!person || person.auto || stand) return void this.robotMove(epoch, person ? 3 : robot, wait);
    if (!person.port) {
      if (person.missed) return void this.robotMove(epoch, 3, wait);
      return after(this.pace.gone, () => {
        person.missed = true;
        void this.robotMove(epoch, 3, 0);
      });
    }
    if (this.settings.clock) {
      // the time goes on while others come and go
      // never more than a whole turn: the clock of the device may have been set back
      this.clockAt = Math.min(this.clockAt ?? Infinity, Date.now() + this.settings.clock * 1000 + wait);
      after(Math.max(0, this.clockAt - Date.now()), () => {
        if (Date.now() - this.due!.at > 2000) {
          this.go();
          return this.tell();
        }
        if (++person.slept >= 2) person.auto = true;
        void this.robotMove(epoch, 2, 0);
      });
    }
  }

  private async robotMove(epoch: number, level: Level, wait: number) {
    const game = this.game!;
    this.busy = epoch;
    const seat = game.look(0).current;
    const began = Date.now();
    let move: Move;
    try {
      // no robot knows the game of six: the simplest move is made, a pass where one may
      move = this.six ? game.legal()[0] : await this.thinker.move(game.blind(this.seed()), level);
    } catch {
      // the match may have been ended meanwhile, and its game closed
      if (epoch !== this.epoch) return;
      move = game.legal()[0];
    }
    // the game may have been closed while the robot was thinking
    if (epoch !== this.epoch) return;
    const pass = move.kind === Kind.Pass;
    // when no person has cards any more, robots bring it to an end quickly
    const { finished } = game.look(0);
    const brisk = !this.six && this.seats.every((s) => !this.chairs[s].person || finished.includes(s)) ? 0.45 : 1;
    const pause = brisk * (wait + this.pace.robot * (pass ? 0.6 : 0.8 + this.random() * 0.5)) - Math.max(0, Date.now() - began);
    const { before } = this;
    const hold = before && !before.pass && !this.alone && this.undoes(before.seat) ? before.at + this.pace.hold - Date.now() : 0;
    if (Math.max(pause, hold) > 0) await new Promise<void>((r) => once(r, Math.max(pause, hold)));
    if (epoch !== this.epoch || this.game !== game) return;
    // a robot never holds up the table, whatever it answers
    if (!this.play(seat, move, true)) this.play(seat, game.legal()[0] ?? PASS, true);
  }

  // ---- what everybody sees ----

  sitters(): Scene['seats'] {
    // people look as they like; no robot looks like anybody else
    const taken = new Set(this.chairs.flatMap(({ person }) => (person ? near(person) : [])));
    // a robot keeps its face as long as it can, whoever comes and goes
    const robots = this.six ? [] : this.chairs.filter((c) => !c.person);
    const double = robots.filter((c) => c.face < 0 || taken.has(c.face) || !taken.add(c.face));
    for (const c of double) {
      while (c.face < 0 || taken.has(c.face)) c.face = (c.face + 1) % NAMES.length;
      taken.add(c.face);
    }
    // the robot that was there before a person finds another face if its own is in use when it comes back
    for (const c of this.chairs) if (c.person && taken.has(c.face)) c.face = -1;
    const named = (p: Person) => (p.host && p.name === ME && this.people.size > 1 ? HOST : p.name);
    // two whom one could not tell apart get a number
    const twins = (p: Person, before: number) => this.chairs.slice(0, before).filter(({ person: q }) => q && lookOf(q) === lookOf(p) && named(q) === named(p)).length;
    return this.chairs.map(({ robot, face, person, stand }, i): Sitter => {
      if (person) return { kind: 'person', id: this.idOf(person.key, person.host), name: named(person) + (twins(person, i) ? ` ${twins(person, i) + 1}` : ''), face: person.face, ...(person.look && { look: person.look }), here: !!person.port, host: person.host, auto: person.auto || stand, place: this.chairs.findIndex(({ person: q }) => q?.place === person.place), loud: person.loud, away: person.away };
      if (this.six) return { kind: 'empty', name: '', face: 0, auto: stand };
      return { kind: 'robot', level: robot, name: NAMES[face], face };
    });
  }

  private tell() {
    const broadcast = ++this.broadcast;
    this.gather();
    const seats = this.sitters();
    const now = Date.now();
    const waited = this.game && !this.over() && this.chairs[this.game.look(0).current].person?.port ? { ms: now - this.since, knocks: this.knocks.map((k) => now - k) } : undefined;
    const left = this.settings.clock && this.clockAt ? Math.max(0, this.clockAt - Date.now()) : null;
    for (const p of this.people.values()) {
      // The local host can answer immediately. A nested tell has already sent everyone the newer seats.
      if (broadcast !== this.broadcast) return;
      const me = this.seatOf(p);
      const { port } = p;
      alone(() => port?.({
        at: 'scene',
        scene: {
          seats,
          settings: this.settings,
          me,
          host: p.host,
          look: this.game && me !== null ? recalled(this.game.look(me), this.settings) : null,
          left: this.clockLeft(left),
          turn: this.turn,
          ready: [...this.ready],
          ...(this.story && this.game && me !== null && { rounds: this.story.rounds }),
          ...(waited && { waited }),
          ...(me !== null && this.undoes(me) && { undo: this.undoes(me) }),
          ...(this.plea && { plea: { seat: this.plea.seat, waits: [...this.plea.waits] } }),
          ...(this.story && this.game?.look(0).phase === Phase.MatchOver && { story: this.story }),
          ...(this.evening && this.evening.matches > 1 && this.game?.look(0).phase === Phase.MatchOver && { evening: { matches: this.evening.matches, people: this.evening.people.map(({ key, name, won }) => ({ id: this.idOf(key, !!this.people.get(key)?.host), name, won })) } }),
        },
      }));
    }
    if (this.queue.size && (this.game || this.shown)) this.shows(), (this.shown = !!this.game);
  }
  /** Whoever waits for a seat looks on meanwhile, and sees no hand. */
  private shows(ports: Iterable<Port> = this.queue.keys()) {
    const { game } = this;
    const look = game && open(game.look(0), game.look(1));
    const scene: Scene | null = look && {
      seats: this.sitters(), settings: this.settings, me: null, host: false, look: recalled(look, this.settings), left: this.clockLeft(this.settings.clock && this.clockAt ? Math.max(0, this.clockAt - Date.now()) : null), turn: this.turn, ready: [...this.ready], watch: true,
      ...(this.story && { rounds: this.story.rounds }),
    };
    for (const port of ports) alone(() => port({ at: 'watch', scene }));
  }
  private clockLeft(left: number | null): number | null {
    if (left !== null || !this.settings.clock || !this.game || this.over()) return left;
    const { person } = this.chairs[this.game.look(0).current];
    return person?.port && !person.auto ? this.settings.clock * 1000 : null;
  }

  saved(): Saved {
    return {
      v: 1,
      ...(this.hostBadge && { hostBadge: this.hostBadge }),
      settings: this.settings,
      chairs: this.chairs.map(({ robot, face, person: p, stand }) => ({ robot, face, ...(stand && { stand }), ...(p && { person: { key: p.key, name: p.name, face: p.face, ...(p.look && { look: p.look }), host: p.host, place: p.place, loud: p.loud } }) })),
      game: this.game && text(this.game.save()),
      story: this.game && this.story,
      sat: [...this.sat.values()],
      round: this.game && this.round,
      evening: this.evening,
      ...(this.known.size && { known: [...this.known] }),
    };
  }

  /** A match that was put away. People find their seats again by their keys. null if it cannot be read. */
  static restore(saved: Saved, engine: Engine, thinker: Thinker, pace: Pace = PACE): Table | null {
    try {
      const settings = settle(saved.settings);
      if (saved.v !== 1 || saved.chairs.length !== settings.rules.people) return null;
      const t = new Table(engine, thinker, settings, saved.chairs.slice(0, 4).map((c) => c.robot) as [Level, Level, Level, Level], pace);
      if (typeof saved.hostBadge === 'string' && BADGE.test(saved.hostBadge)) t.hostBadge = saved.hostBadge;
      if (saved.game) {
        t.game = engine.load(bytes(saved.game));
        if (!t.game || t.game.look(0).left.length !== settings.rules.people) return null;
        // one round is told when it is over, so that there is one less than are played
        const { story } = saved, look = t.game.look(0);
        if (isStory(story) && story.rounds.length === look.round - (look.phase < Phase.RoundOver ? 1 : 0)) t.story = story;
        t.round = saved.round ?? null;
      }
      saved.chairs.forEach((c, s) => {
        if (typeof c.face === 'number' && NAMES[c.face]) t.chairs[s].face = c.face;
        t.chairs[s].stand = !!t.game && !!c.stand;
        if (!c.person) return;
        const { place = t.places + 1, loud = false } = c.person;
        t.places = Math.max(t.places, place);
        // before a match only who is there has a seat, and the others are on their way back to theirs
        if (!t.game && !c.person.host) return void t.sat.set(c.person.key, { key: c.person.key, seat: s as Seat, place, round: 0, held: Date.now() + HOLD });
        const p: Person = { ...c.person, name: cleanName(c.person.name) || GUEST, look: cleanLook(c.person.look), place, loud, port: null, auto: false, slept: 0, missed: false, away: false, seats: 4, phrases: FIRST_COUNT, said: [], named: [] };
        t.people.set(p.key, p);
        t.chairs[s].person = p;
      });
      if (isTally(saved.evening)) t.evening = saved.evening;
      for (const [key, mark] of saved.known ?? []) if (BADGE.test(mark)) t.known.set(key, mark);
      for (const x of saved.sat ?? []) {
        if (!t.chairs[x.seat]) continue;
        t.sat.set(x.key, x.name ? { ...x, name: cleanName(x.name) } : x);
        t.places = Math.max(t.places, x.place);
      }
      return t;
    } catch {
      return null;
    }
  }
}

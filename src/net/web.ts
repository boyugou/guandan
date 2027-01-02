// A web room hosted on a player’s device, with a dedicated relay for online invitations. `WebRoom` is the side of the table
// and does what `Lan` asks for, as the app does for the local network. `WebLine` is the side of a guest. docs/online.md
// tells how it works and who sees what.

import { every, once, stop } from '../beat';
import { signal } from '@preact/signals';
import type { Lan } from '../table/protocol';
import { type Bytes, Hub, type Way } from './mqtt';
import { Pair } from './pair';
import { between, canPress, fromText, hex, keep, type Kept, type Keys, markOf, newKeys, restore, type Room, roomOf, seal, sealOf, toText, unseal } from './seal';

/** What is in front of a message, for the brokers to see: who it is from, and nothing else. */
const KNOCK = 1, WELCOME = 2, SEALED = 3;
const ID = 8;
const LONGEST = 2 ** 16;
const MOST = 12;
/** ms in which a table that has just said that it is there has to answer. */
const HERE = 1800;
/** Messages from one guest in five seconds. */
const BUSY = 300;

const frame = (kind: number, id: Uint8Array, body: Uint8Array): Bytes => {
  const out = new Uint8Array(1 + ID + body.length);
  out[0] = kind;
  out.set(id, 1);
  out.set(body, 1 + ID);
  return out;
};
const few = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const bytesOf = (x: unknown, length: number) => {
  const b = typeof x === 'string' ? fromText(x) : null;
  return b?.length === length ? b : null;
};
const OPEN = 65;

export const linkTo = (page: string, mark: Bytes) => `${page}#r=${toText(mark)}`;
/** The room that a link leads to. */
export const roomIn = (hash: string): string | null => /^#r=([\w-]{22})$/.exec(hash)?.[1] ?? null;

interface Guest { no: number; pair: Pair; who: string; frames: number; via: Way | null; welcome: Bytes; since: number }

export class WebRoom implements Lan {
  onguest: Lan['onguest'] = () => {};
  onlinks?: (links: string[]) => void;
  /** About voices, from one guest. */
  onvoice: (guest: number, text: string) => void = () => {};
  /** The direct connection of a guest has come or gone. */
  ondirect: (guest: number) => void = () => {};
  /** Whether friends can find the room right now. */
  readonly up = signal(false);
  /** The page that deals has no line to anybody: no broker, and nobody directly. */
  readonly alone = signal(false);
  /** The network here lets web pages through, and not the way to the brokers. */
  readonly barred = signal(false);
  private hub: Hub | null = null;
  private closed = false;
  private room!: Room;
  private keys!: Keys;
  private readonly guests = new Map<string, Guest>();
  private readonly coming = new Set<string>();
  private count = 0;
  private lonely = 0;
  private clock: number | undefined;

  /** `kept` is the key of a room that was open before: its links go on leading here. */
  constructor(
    private readonly page: string,
    private kept: Kept | null,
    private readonly onkept: (k: Kept) => void,
    readonly allowDirect = false,
    /** A room that was lent: its owner has it again and says the word, or this page has borrowed it and knows the seal of that word. Both say the words of the loans before. */
    private readonly loan: { words?: string[]; seal?: string; /** the owner deals again */ onback?: () => void } = {},
  ) {}

  private asked = Date.now();
  /**
   * The relay lets a page that deals hear only guests. So a page that has borrowed the room has a second line, as a guest,
   * and hears there whether the owner deals again. Two pages with one key must not.
   */
  private ear: { hub: Hub; body: Bytes } | null = null;
  private ask() {
    if (!this.ear?.hub.up || this.closed) return;
    this.asked = Date.now();
    this.ear.hub.publish(`${this.room.topic}/h`, this.ear.body);
  }
  private async listen() {
    const { topic, key } = this.room, id = few(ID);
    // also what the relay says when this line breaks: one more question does no harm
    const body = frame(KNOCK, id, await seal(key, hex(id), { owner: true }));
    if (this.closed) return;
    const hub = new Hub([`${topic}/a`, `${topic}/${hex(id)}`], { topic: `${topic}/h`, body });
    this.ear = { hub, body };
    hub.onhear = (at, b) => void (at === `${topic}/a` && this.hearBack(b));
    hub.onchange = () => this.ask();
    document.addEventListener('visibilitychange', this.seen);
  }
  private async tellBack() {
    const { topic, key } = this.room, all = `${topic}/a`;
    for (const word of this.loan.words ?? []) this.hub?.publish(all, await seal(key, all, { word }));
  }
  private async hearBack(body: Bytes) {
    const w = (await unseal(this.room.key, `${this.room.topic}/a`, body)) as { word?: unknown } | null;
    if (!this.closed && typeof w?.word === 'string' && w.word.length < 100 && (await sealOf(w.word)) === this.loan.seal && !this.closed) this.loan.onback?.();
  }
  private readonly seen = () => void (document.visibilityState === 'visible' && this.ask());

  async open(): Promise<{ links: string[] }> {
    this.keys = (this.kept && (await restore(this.kept))) || (await newKeys());
    const kept = await keep(this.keys);
    const mark = await markOf(this.keys.open);
    this.room = await roomOf(mark);
    const { topic, key } = this.room;
    const all = `${topic}/a`;
    const body = await seal(key, all, 'gone');
    // No saved invitation or outgoing connections if the host closed during setup.
    if (this.closed) return { links: [] };
    this.onkept((this.kept = kept));
    const hub = (this.hub = new Hub([`${topic}/h`], { topic: all, body }));
    hub.onhear = (_, body, from) => void this.hear(body, from);
    hub.onbarred = (barred) => (this.barred.value = barred);
    hub.onchange = () => {
      this.up.value = hub.up > 0;
      // whoever was here before looks whether their line still holds
      if (hub.up) void seal(key, all, 'here').then((b) => hub.publish(all, b)), void this.tellBack();
    };
    if (this.loan.seal) void this.listen();
    this.clock = every(() => this.tidy(), 5000);
    return { links: [linkTo(this.page, mark)] };
  }

  private async hear(body: Bytes, from: Way) {
    if (body.length < 1 + ID + 28 || body.length > LONGEST) return;
    const tag = body.slice(1, 1 + ID);
    const id = hex(tag);
    const rest = body.slice(1 + ID);
    const guest = this.guests.get(id);
    if (body[0] === SEALED && guest) {
      if (++guest.frames > BUSY) return guest.pair.end();
      guest.via = from;
      return guest.pair.hear(rest);
    }
    if (body[0] !== KNOCK) return;
    const at = `${this.room.topic}/${id}`;
    // the answer was lost, or this is the same knock by way of another broker
    if (guest) return void (!guest.pair.met && this.hub?.publish(at, guest.welcome, from));
    const word = (await unseal(this.room.key, id, rest)) as { open?: unknown; who?: unknown; left?: unknown; z?: unknown; direct?: unknown; owner?: unknown } | null;
    if (!word || typeof word !== 'object') return;
    if (word.owner === true) return this.tellBack();
    if (typeof word.left === 'string') {
      // The broker says that their line is broken. It may be an old message, so they are asked.
      for (const g of this.guests.values()) if (g.who === word.left) g.pair.check();
      return;
    }
    const open = bytesOf(word.open, OPEN);
    if (!open || typeof word.who !== 'string' || this.coming.has(id) || this.guests.has(id)) return;
    this.coming.add(id);
    const keys = await between(this.keys, open, this.room.mark, false).catch(() => null);
    // Agree on direct transport before either peer gathers or sends an ICE candidate.
    const direct = this.allowDirect && word.direct === true;
    const welcome = frame(WELCOME, tag, await seal(this.room.key, `${id} welcome`, { open: toText(this.keys.open), z: canPress, direct }));
    this.coming.delete(id);
    if (this.closed || !keys || !this.hub || !this.makeRoom()) return;
    const pair = new Pair(id, keys, (f, all) => this.hub?.publish(at, frame(SEALED, tag, f), all ? null : g.via), false, canPress && word.z === true, direct);
    const g: Guest = { no: 0, pair, who: word.who, frames: 0, via: from, welcome, since: Date.now() };
    this.guests.set(id, g);
    // Only now is it somebody: anyone can send an old knock again, but not go on from there.
    const enter = () => {
      if (!g.no) {
        g.no = ++this.count;
        this.onguest(g.no, 'open');
      }
      return g.no;
    };
    pair.ontext = (text) => this.onguest(enter(), 'text', text);
    pair.onvoice = (text) => g.no && this.onvoice(g.no, text);
    pair.ondirect = () => g.no && this.ondirect(g.no);
    pair.ondoubt = () => this.hub?.doubt();
    pair.onover = () => {
      this.guests.delete(id);
      if (g.no) this.onguest(g.no, 'gone');
    };
    this.hub.publish(at, welcome, from);
  }

  /** Those who have only knocked give way. */
  private makeRoom(): boolean {
    if (this.guests.size < MOST) return true;
    const idle = [...this.guests.values()].find((g) => !g.pair.met);
    idle?.pair.end();
    return !!idle;
  }
  private tidy() {
    if (Date.now() - this.asked > 30_000) this.ask();
    const alone = !this.up.value && ![...this.guests.values()].some((g) => g.pair.direct?.open);
    if (!alone) this.lonely = 0;
    this.alone.value = alone && ++this.lonely > 1;
    for (const g of [...this.guests.values()]) {
      g.frames = 0;
      if (!g.pair.met && Date.now() - g.since > 15_000) g.pair.end();
    }
  }
  private find(no: number) {
    for (const g of this.guests.values()) if (g.no === no) return g;
  }
  /** Everybody who holds a line, with a seat or without. */
  numbers() {
    return [...this.guests.values()].flatMap((g) => g.no || []);
  }
  /** The direct connection of a guest, for voices. */
  direct(no: number) {
    return this.find(no)?.pair.direct ?? null;
  }
  send(no: number, text: string) {
    this.find(no)?.pair.send('t', text);
  }
  voice(no: number, text: string) {
    this.find(no)?.pair.send('v', text);
  }
  drop(no: number) {
    const g = this.find(no);
    if (!g) return;
    for (const [id, x] of this.guests) if (x === g) this.guests.delete(id);
    g.pair.leave();
    this.onguest(no, 'gone');
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    stop(this.clock);
    document.removeEventListener('visibilitychange', this.seen);
    this.ear?.hub.close();
    const { hub } = this;
    if (!hub) return;
    for (const g of this.guests.values()) g.pair.leave();
    this.guests.clear();
    this.up.value = false;
    hub.drain();
    this.onguest = () => {};
    // the last words are still on their way
    once(() => {
      hub.close();
      if (this.hub === hub) this.hub = null;
    }, 3200);
  }
}

// ---- a guest ----

/** What keeps a guest from getting in, as far as it is known. */
export type Trouble = null | 'net' | 'nobody' | 'barred';

/** Like a WebSocket, as much of one as `far` in link.ts uses. */
export class WebLine {
  readyState: number = 0;
  onopen: () => void = () => {};
  onmessage: (e: { data: string }) => void = () => {};
  onclose: () => void = () => {};
  pair: Pair | null = null;
  private knocking: number | undefined;
  constructor(private readonly way: WebWay) {
    void this.knock();
  }
  private async knock() {
    const { way } = this;
    const { hub, room } = await way.ready;
    await way.before;
    const own = await newKeys();
    const tag = few(ID);
    const id = hex(tag);
    const at = `${room.topic}/${id}`;
    const word = frame(KNOCK, tag, await seal(room.key, id, { open: toText(own.open), who: way.who, z: canPress, direct: way.allowDirect }));
    if (this.readyState > 1) return;
    let via: Way | null = null;
    const greet = async (body: Bytes, from: Way) => {
      const w = (await unseal(room.key, `${id} welcome`, body)) as { open?: unknown; z?: unknown; direct?: unknown } | null;
      const open = bytesOf(w?.open, OPEN);
      // the mark in the link is a hash of this key: nobody else can be the table
      if (!open || hex(await markOf(open)) !== hex(room.mark)) return;
      const keys = await between(own, open, room.mark, true);
      if (this.pair || this.readyState !== 0) return;
      via = from;
      const direct = way.allowDirect && w!.direct === true;
      way.voiceAllowed.value = direct;
      const pair = (this.pair = new Pair(id, keys, (f, all) => !this.left && hub.publish(`${room.topic}/h`, frame(SEALED, tag, f), all ? null : via), true, canPress && w!.z === true, direct));
      pair.ontext = (data) => this.onmessage({ data });
      pair.onvoice = (text) => this === way.line && way.onvoice(text);
      pair.ondirect = () => this === way.line && way.ondirect();
      pair.ondoubt = () => this === way.line && hub.doubt();
      pair.onslow = (slow) => this === way.line && (way.slow.value = slow);
      pair.onover = () => this.finish();
      stop(this.knocking);
      this.readyState = 1;
      way.trouble.value = null;
      this.onopen();
      pair.meet();
    };
    way.hear = (topic, body, from) => {
      if (topic === `${room.topic}/a`) return void unseal(room.key, topic, body).then((w) => typeof w === 'string' && this.pair?.check(w === 'here' ? HERE : undefined));
      if (topic !== at || body.length < 1 + ID + 28 || body.length > LONGEST) return;
      const rest = body.slice(1 + ID);
      if (body[0] === WELCOME && !this.pair) void greet(rest, from);
      else if (body[0] === SEALED && this.pair) {
        via = from;
        void this.pair.hear(rest);
      }
    };
    way.leave();
    hub.subscribe(at);
    way.leave = () => {
      if (!this.left) (this.left = true), hub.unsubscribe(at);
    };
    this.forget = way.leave;
    const began = Date.now();
    const call = () => {
      hub.publish(`${room.topic}/h`, word);
      const waits = Date.now() - began;
      // is it the host who does not answer, or are one's own lines dead?
      if (waits > 3000) hub.doubt();
      if (hub.barred) way.trouble.value = 'barred';
      else if (!hub.up ? waits > 6000 : waits > 8000) way.trouble.value = hub.up ? 'nobody' : 'net';
    };
    way.onup = (which) => !this.pair && which.publish(`${room.topic}/h`, word);
    call();
    this.knocking = every(call, 2000);
  }
  private forget = () => {};
  /** The address was given back. The relay takes nothing more from it, and cuts a line that tries. */
  private left = false;
  send(text: string) {
    this.pair?.send('t', text);
  }
  private finish() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    if (this === this.way.line) this.way.slow.value = false;
    stop(this.knocking);
    // the last words are still on their way; the next line takes the address sooner
    once(this.forget, 3000);
    this.onclose();
  }
  close() {
    this.pair?.leave();
    this.finish();
  }
}

/** The way of one guest to one room: its lines to the brokers stay while the line to the table is made anew. */
export class WebWay {
  private closed = false;
  readonly trouble = signal<Trouble>(null);
  /** In, but what was said last has no answer yet. */
  readonly slow = signal(false);
  readonly who = hex(few(8));
  hear: (topic: string, body: Bytes, from: Way) => void = () => {};
  onup: (which: Way) => void = () => {};
  /** Gives back the address of the line before. There is one at a time. */
  leave: () => void = () => {};
  readonly ready: Promise<{ hub: Hub; room: Room }>;
  /** What has to be done before the first word. */
  before: Promise<void> = Promise.resolve();
  readonly voiceAllowed = signal(false);
  constructor(readonly mark: string, readonly allowDirect = false) {
    this.ready = (async () => {
      const room = await roomOf(fromText(mark)!);
      const id = few(ID);
      const will = { topic: `${room.topic}/h`, body: frame(KNOCK, id, await seal(room.key, hex(id), { left: this.who })) };
      const hub = new Hub([`${room.topic}/a`], will, this.closed ? [] : undefined);
      hub.onhear = (topic, body, from) => this.hear(topic, body, from);
      hub.onchange = (which) => this.onup(which);
      // on a direct connection the match needs nobody in between
      return { hub, room };
    })();
  }
  /** The line of now, for voices. */
  line: WebLine | null = null;
  onvoice: (text: string) => void = () => {};
  ondirect: () => void = () => {};
  dial = () => {
    this.slow.value = false;
    return (this.line = new WebLine(this));
  };
  close() {
    if (this.closed) return;
    this.closed = true;
    this.trouble.value = null;
    void this.ready.then(({ hub }) => {
      hub.drain();
      if (hub.up) once(() => hub.close(), 3200);
      else hub.close();
    });
  }
}

/** ms in which somebody who deals under a link answers, and in which a line to the brokers is there. */
const ANSWERS = 8000, LINES = 20_000;
/** Whether a page deals in this room now. `net`: nobody can be asked. */
export async function dealtAt(mark: string): Promise<'yes' | 'no' | 'net'> {
  const way = new WebWay(mark);
  const line = way.dial();
  const { hub } = await way.ready;
  const began = Date.now();
  let up = 0;
  try {
    for (;;) {
      if (line.readyState === 1) return 'yes';
      const now = Date.now();
      // the whole time without a break: a line that comes and goes says nothing
      if (!hub.up) up = 0;
      else up ||= now;
      if (up && now - up > ANSWERS) return 'no';
      if (now - began > LINES + ANSWERS || (!up && now - began > LINES)) return 'net';
      await new Promise((r) => setTimeout(r, 100));
    }
  } finally {
    line.close();
    way.close();
  }
}

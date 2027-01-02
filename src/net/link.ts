// A seat's line to the table: in this page, or on another device.

import { signal, type Signal } from '@preact/signals';
import { named, type Ask, type Lan, type Scene, type Tell } from '../table/protocol';
import { parseAsk, parseTell, SEATS } from '../table/parse';
import type { Table } from '../table/table';
import type { Trouble, WebRoom, WebWay } from './web';

export type LineState = 'joining' | 'open' | 'lost' | 'full' | 'version' | 'closed' | 'elsewhere' | 'host' | 'next' | 'refused' | 'later';

export interface Link {
  scene: Signal<Scene | null>;
  state: Signal<LineState>;
  ask(a: Ask): void;
  /** Says who one is once more: with another look. */
  meet(me: Me): void;
  onhint: (moves: Extract<Tell, { at: 'hint' }>['moves'], turn: number) => void;
  onsay: (seat: number, what: number) => void;
  onwrite: (seat: number, text: string) => void;
  onnudge: (seat: number) => void;
  onno: (why: 'turn' | 'move' | 'slow') => void;
  /** Why it takes so long to get in, for a room on the web. */
  trouble?: Signal<Trouble>;
  /** What was said last has no answer yet. */
  slow?: Signal<boolean>;
  close(): void;
}

export interface Me {
  key: string;
  name: string;
  face: number;
  /** What the egg wears, where it is not one of the eight. */
  look?: string;
}

const hello = (me: Me): Ask => ({ do: 'hello', v: 1, seats: SEATS, ...me });

function hearer(link: Link) {
  return (t: Tell) => {
    if (t.at === 'scene') {
      link.scene.value = named(t.scene);
      link.state.value = 'open';
    } else if ('seat' in t && !link.scene.value?.seats[t.seat]) return;
    else if (t.at === 'hint') link.onhint(t.moves, t.turn);
    else if (t.at === 'say') link.onsay(t.seat, t.what);
    else if (t.at === 'write') link.onwrite(t.seat, t.text);
    else if (t.at === 'nudge') link.onnudge(t.seat);
    else if (t.at === 'here') return;
    else if (t.why === 'turn' || t.why === 'move' || t.why === 'slow') link.onno(t.why);
    else if (t.why === 'full') link.state.value = 'full';
    else {
      link.state.value = t.by === 'host' && t.refused === true ? 'refused' : t.by === 'host' && t.next === true ? 'next' : (t.why === 'closed' && (t.by === 'elsewhere' || t.by === 'host' || t.by === 'later') && t.by) || t.why;
      link.close();
    }
  };
}

/** ms after which somebody who waits for a seat asks again. */
const ASK = 8000;
/** The table says something at least this often, in ms; a guest gives a line up after four times as long. */
const BEAT = 5000;

const blank = (): Omit<Link, 'ask' | 'meet' | 'close'> => ({ scene: signal(null), state: signal('joining'), onhint() {}, onsay() {}, onwrite() {}, onnudge() {}, onno() {} });

export function near(table: Table, me: Me): Link {
  const link: Link = { ...blank(), ask: () => {}, meet: (me) => link.ask(hello(me)), close() {} };
  const say = table.enter(hearer(link), true, 'host');
  link.ask = say;
  link.meet(me);
  return link;
}

/** Looks for the table again whenever the line breaks, until told to stop: at an address of the local network, or over the web. */
export function far(where: string | WebWay, me: Me): Link {
  interface Line { readonly readyState: number; send(text: string): void; close(): void; onopen: unknown; onmessage: unknown; onclose: unknown }
  const local = typeof where === 'string';
  let socket: Line | null = null;
  let over = false;
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let heard = Date.now();
  /** Scenes in a row that could not be read. */
  let odd = 0;
  const link: Link = {
    ...blank(),
    ask: (a) => socket?.readyState === WebSocket.OPEN && socket.send(JSON.stringify(a)),
    meet(now) {
      // in a room on the web one goes by another key (nameAt)
      me = { ...now, key: me.key };
      if (link.state.value === 'open') link.ask(hello(me));
    },
    close() {
      over = true;
      clearTimeout(timer);
      clearInterval(pulse);
      clearInterval(waiting);
      removeEventListener('online', again);
      document.removeEventListener('visibilitychange', again);
      socket?.close();
      if (!local) where.close();
    },
    ...(!local && { trouble: where.trouble, slow: where.slow }),
  };
  const hear = hearer(link);
  function dial() {
    if (over) return;
    clearTimeout(timer);
    const s: Line = (socket = local ? new WebSocket(where) : where.dial());
    // a line over the web goes on knocking by itself
    const late = local ? setTimeout(() => s.close(), 5000) : undefined;
    s.onopen = () => {
      clearTimeout(late);
      tries = 0;
      heard = Date.now();
      s.send(JSON.stringify(hello(me) satisfies Ask));
      // what was said last may have been lost with the old line
      link.onno('turn');
    };
    s.onmessage = (e: { data: string }) => {
      heard = Date.now();
      const t = s === socket && !over && parseTell(e.data);
      if (t) {
        if (t.at === 'scene') odd = 0;
        hear(t);
        // A table whose scenes make no sense here, perhaps since its page was loaded anew: nothing more would be seen of it.
      } else if (s === socket && !over && /^\{"at":"scene"/.test(e.data) && (link.state.value !== 'open' || ++odd > 2)) hear({ at: 'no', why: 'version' });
    };
    s.onclose = () => {
      clearTimeout(late);
      if (s !== socket || over) return;
      if (link.state.value === 'open') link.state.value = 'lost';
      // nobody knows whether the table is still full, or there at all
      if (link.state.value === 'full') link.state.value = 'joining';
      timer = setTimeout(dial, Math.min(4000, 300 * 1.6 ** tries++));
    };
  }
  /** A phone that wakes up may hold a line that is long dead. */
  function again() {
    if (document.visibilityState !== 'visible' || (!local && socket?.readyState === 0)) return;
    if (socket?.readyState !== WebSocket.OPEN || Date.now() - heard > 4 * BEAT) anew();
  }
  function anew() {
    const old = socket;
    if (link.state.value === 'open') link.state.value = 'lost';
    tries = 0;
    dial();
    old?.close();
  }
  const pulse = setInterval(() => {
    // the clock of the device may have been set back
    heard = Math.min(heard, Date.now());
    if (socket?.readyState === WebSocket.OPEN && Date.now() - heard > 4 * BEAT) anew();
  }, BEAT / 2);
  const waiting = setInterval(() => link.state.value === 'full' && link.ask(hello(me)), ASK);
  addEventListener('online', again);
  document.addEventListener('visibilitychange', again);
  dial();
  return link;
}

/** Lets guests in, from the local network, from the web, or from both. */
export class Door {
  readonly links = signal<string[]>([]);
  /** The room on the web, if there is one. */
  readonly web = signal<WebRoom | null>(null);
  private readonly lans: { lan: Lan; kind: 'lan' | 'web'; links: string[]; guests: Map<number, { say: (ask: Ask | null) => void; seat: number | null }> }[] = [];
  private readonly opening = new Set<Lan>();
  private closed = false;
  /** A guest sits, moves or goes. */
  onseats: () => void = () => {};
  private readonly beat = setInterval(() => {
    for (const { lan, guests } of this.lans) for (const id of guests.keys()) lan.send(id, '{"at":"here"}');
  }, BEAT);
  private constructor(private readonly table: () => Table | null) {}

  static async open(lan: Lan, table: () => Table | null): Promise<Door> {
    const door = new Door(table);
    try {
      await door.also(lan);
    } catch (e) {
      clearInterval(door.beat);
      throw e;
    }
    return door;
  }
  /** One more way in. */
  async also(lan: Lan) {
    if (this.closed) throw new Error('door closed');
    const kind = lan.kind ?? 'lan';
    const way = { lan, kind, links: [] as string[], guests: new Map() };
    const tell = (links: string[]) => {
      way.links = links;
      this.links.value = this.lans.flatMap((l) => l.links);
    };
    lan.onguest = (guest, event, text) => this.guest(way, guest, event, text);
    lan.onlinks = tell;
    // The host can close the room while its invitation is still being made.
    this.opening.add(lan);
    try {
      const { links } = await lan.open();
      if (!this.opening.has(lan) || this.closed) {
        lan.close();
        return;
      }
      this.lans.push(way);
      tell(links);
    } finally {
      this.opening.delete(lan);
    }
  }

  private guest({ lan, kind, guests }: Door['lans'][number], id: number, event: 'open' | 'text' | 'gone', text?: string) {
    if (event === 'open') {
      const table = this.table();
      if (!table) return lan.drop(id);
      const guest = { say: (_: Ask | null) => {}, seat: null as number | null, host: -1 };
      guests.set(id, guest);
      guest.say = table.enter((t) => {
        lan.send(id, JSON.stringify(t));
        const seat = t.at === 'scene' ? t.scene.me : t.at === 'no' && t.why === 'closed' ? null : guest.seat;
        const host = t.at === 'scene' ? t.scene.seats.findIndex((s) => s.kind === 'person' && s.host) : guest.host;
        if (seat === guest.seat && host === guest.host) return;
        Object.assign(guest, { seat, host });
        this.onseats();
      }, false, kind, kind === 'web' ? lan.mark ?? undefined : undefined);
    } else if (event === 'gone') {
      guests.get(id)?.say(null);
      if (guests.delete(id)) this.onseats();
    } else {
      const ask = parseAsk(text ?? '');
      if (ask) guests.get(id)?.say(ask);
    }
  }
  /** Who of the web guests sits where. */
  seats(): Map<number, number> {
    const web = this.lans.find((l) => l.kind === 'web' && (!this.web.peek() || l.lan === this.web.peek()));
    return new Map([...(web?.guests ?? [])].flatMap(([id, g]) => (g.seat === null ? [] : [[id, g.seat]])));
  }
  /** Closes one entrance and leaves the others in place (for a new web link while the local room stays open). */
  closeOne(lan: Lan) {
    const i = this.lans.findIndex((l) => l.lan === lan);
    if (i < 0) {
      if (this.opening.delete(lan)) lan.close();
      return;
    }
    const [way] = this.lans.splice(i, 1);
    for (const g of way.guests.values()) g.say(null);
    way.guests.clear();
    this.links.value = this.lans.flatMap((l) => l.links);
    lan.close();
    if (this.web.peek() === lan) this.web.value = null;
  }
  close() {
    this.closed = true;
    clearInterval(this.beat);
    for (const lan of this.opening) lan.close();
    this.opening.clear();
    for (const { lan, guests } of this.lans.splice(0)) {
      for (const g of guests.values()) g.say(null);
      guests.clear();
      lan.close();
    }
    this.links.value = [];
  }
}

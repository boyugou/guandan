// A seat's line to the table: in this page, or on another device.

import { signal, type Signal } from '@preact/signals';
import { named, type Ask, type Lan, type Scene, type Tell } from '../table/protocol';
import { parseAsk } from '../table/parse';
import type { Table } from '../table/table';

export type LineState = 'joining' | 'open' | 'lost' | 'full' | 'version' | 'closed';

export interface Link {
  scene: Signal<Scene | null>;
  state: Signal<LineState>;
  ask(a: Ask): void;
  /** Says who one is once more: with another look. */
  meet(me: Me): void;
  onhint: (moves: Extract<Tell, { at: 'hint' }>['moves'], turn: number) => void;
  onsay: (seat: number, what: number) => void;
  onwrite: (seat: number, text: string) => void;
  onno: (why: 'turn' | 'move' | 'slow') => void;
  close(): void;
}

export interface Me {
  key: string;
  name: string;
  face: number;
}

function hearer(link: Link) {
  return (t: Tell) => {
    if (t.at === 'scene') {
      link.scene.value = named(t.scene);
      link.state.value = 'open';
    } else if (t.at === 'hint') link.onhint(t.moves, t.turn);
    else if (t.at === 'say') link.onsay(t.seat, t.what);
    else if (t.at === 'write') link.onwrite(t.seat, t.text);
    else if (t.at === 'here') return;
    else if (t.why === 'turn' || t.why === 'move' || t.why === 'slow') link.onno(t.why);
    else {
      link.state.value = t.why;
      link.close();
    }
  };
}

/** The table says something at least this often, in ms; a guest gives a line up after four times as long. */
const BEAT = 5000;

const blank = (): Omit<Link, 'ask' | 'meet' | 'close'> => ({ scene: signal(null), state: signal('joining'), onhint() {}, onsay() {}, onwrite() {}, onno() {} });

export function near(table: Table, me: Me): Link {
  const link: Link = { ...blank(), ask: () => {}, meet: (me) => link.ask({ do: 'hello', v: 1, ...me }), close() {} };
  const say = table.enter(hearer(link), true);
  link.ask = say;
  link.meet(me);
  return link;
}

/** Looks for the table again whenever the line breaks, until told to stop. */
export function far(url: string, me: Me): Link {
  let socket: WebSocket | null = null;
  let over = false;
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let heard = Date.now();
  const link: Link = {
    ...blank(),
    ask: (a) => socket?.readyState === WebSocket.OPEN && socket.send(JSON.stringify(a)),
    meet(now) {
      me = now;
      if (link.state.value === 'open') link.ask({ do: 'hello', v: 1, ...me });
    },
    close() {
      over = true;
      clearTimeout(timer);
      clearInterval(pulse);
      removeEventListener('online', again);
      document.removeEventListener('visibilitychange', again);
      socket?.close();
    },
  };
  const hear = hearer(link);
  function dial() {
    if (over) return;
    clearTimeout(timer);
    const s = (socket = new WebSocket(url));
    const late = setTimeout(() => s.close(), 5000);
    s.onopen = () => {
      clearTimeout(late);
      tries = 0;
      heard = Date.now();
      s.send(JSON.stringify({ do: 'hello', v: 1, ...me } satisfies Ask));
      // what was said last may have been lost with the old line
      link.onno('turn');
    };
    s.onmessage = (e) => {
      heard = Date.now();
      if (s === socket && !over) hear(JSON.parse(e.data));
    };
    s.onclose = () => {
      clearTimeout(late);
      if (s !== socket || over) return;
      if (link.state.value === 'open') link.state.value = 'lost';
      timer = setTimeout(dial, Math.min(4000, 300 * 1.6 ** tries++));
    };
  }
  /** A phone that wakes up may hold a line that is long dead. */
  function again() {
    if (document.visibilityState !== 'visible') return;
    if (socket?.readyState !== WebSocket.OPEN || Date.now() - heard > 4 * BEAT) anew();
  }
  function anew() {
    const old = socket;
    if (link.state.value === 'open') link.state.value = 'lost';
    tries = 0;
    dial();
    old?.close();
  }
  const pulse = setInterval(() => socket?.readyState === WebSocket.OPEN && Date.now() - heard > 4 * BEAT && anew(), BEAT / 2);
  addEventListener('online', again);
  document.addEventListener('visibilitychange', again);
  dial();
  return link;
}

/** Lets guests from the network in. */
export class Door {
  readonly links = signal<string[]>([]);
  private guests = new Map<number, (ask: Ask | null) => void>();
  private readonly beat = setInterval(() => {
    for (const id of this.guests.keys()) this.lan.send(id, '{"at":"here"}');
  }, BEAT);
  private constructor(private readonly lan: Lan, private readonly table: () => Table | null) {}

  static async open(lan: Lan, table: () => Table | null): Promise<Door> {
    const door = new Door(lan, table);
    lan.onguest = (guest, event, text) => door.guest(guest, event, text);
    lan.onlinks = (links) => (door.links.value = links);
    try {
      door.links.value = (await lan.open()).links;
    } catch (e) {
      clearInterval(door.beat);
      throw e;
    }
    return door;
  }

  private guest(id: number, event: 'open' | 'text' | 'gone', text?: string) {
    if (event === 'open') {
      const table = this.table();
      if (!table) return this.lan.drop(id);
      this.guests.set(
        id,
        table.enter((t) => this.lan.send(id, JSON.stringify(t))),
      );
    } else if (event === 'gone') {
      this.guests.get(id)?.(null);
      this.guests.delete(id);
    } else {
      const ask = parseAsk(text ?? '');
      if (ask) this.guests.get(id)?.(ask);
    }
  }
  close() {
    clearInterval(this.beat);
    for (const say of this.guests.values()) say(null);
    this.guests.clear();
    this.links.value = [];
    this.lan.close();
  }
}

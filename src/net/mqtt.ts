// A small MQTT 3.1.1 client over WebSocket, as much of it as a room needs: subscribe, publish without receipts, a last
// will. `Hub` holds lines to several brokers at once, so that it does not matter when one of them is gone.
// https://docs.oasis-open.org/mqtt/mqtt/v3.1.1/mqtt-v3.1.1.html

import { Relay, RELAYS } from './nostr';

export type Bytes = Uint8Array<ArrayBuffer>;

/**
 * Public brokers that answered when they were tried (docs/online.md), of three operators. They are meant for trying
 * things out and promise nothing: that is why there are several, why all that they see is noise to them, and why the
 * game leaves them as soon as two devices have found each other.
 */
export const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker-cn.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];

/** Seconds after which the broker takes a silent client for dead; we say something twice as often. */
const ALIVE = 20;
/** ms for a broker to be ready: the first time, and at most. On a bad line it takes one of them longer than another. */
const PATIENCE = [7000, 15_000];
/** ms in which a broker has to answer when a line may be dead: after a sleep, and when something is not confirmed. */
const WOKEN = 2500, DOUBT = 5000;
/** ms without any broker until the page asks whether there is a network at all, and until it asks again. */
const WITHOUT = 9000, ASK = 30_000;
/** ms without any broker until the second way is taken, and with one until it is left again. */
const SECOND = 8000, AGAIN = 30_000;
const LARGEST = 2 ** 17;

const utf8 = new TextEncoder();
const text = (s: string): number[] => {
  const b = utf8.encode(s);
  return [b.length >> 8, b.length & 255, ...b];
};
export function packet(head: number, start: number[], rest: Uint8Array = new Uint8Array()): Bytes {
  const size: number[] = [];
  let n = start.length + rest.length;
  do {
    size.push((n & 127) | (n > 127 ? 128 : 0));
    n >>= 7;
  } while (n);
  const out = new Uint8Array(1 + size.length + start.length + rest.length);
  out.set([head, ...size, ...start]);
  out.set(rest, 1 + size.length + start.length);
  return out;
}

/** Cuts what comes, in pieces of any size, into packets. Throws if it cannot be MQTT. */
export class Cutter {
  private left: Bytes = new Uint8Array();
  *feed(more: Uint8Array): Generator<[head: number, body: Bytes]> {
    const all = new Uint8Array(this.left.length + more.length);
    all.set(this.left);
    all.set(more, this.left.length);
    let at = 0;
    for (;;) {
      let [size, unit, i] = [0, 1, at + 1];
      for (; ; i++, unit *= 128) {
        if (i >= all.length) return void (this.left = all.slice(at));
        size += (all[i] & 127) * unit;
        if (all[i] < 128) break;
        if (unit > 128 ** 2) throw new Error('not MQTT');
      }
      if (size > LARGEST) throw new Error('too long');
      if (i + 1 + size > all.length) return void (this.left = all.slice(at));
      yield [all[at], all.slice(i + 1, i + 1 + size)];
      at = i + 1 + size;
    }
  }
}

/** One of several lines over which messages go. */
export interface Way {
  readonly up: boolean;
  subscribe(topics: Iterable<string>): void;
  unsubscribe(topic: string): void;
  publish(topic: string, body: Uint8Array): void;
  /** Is it still alive? `woken`: there is a reason to think that the network has changed. */
  check(woken?: boolean): void;
  close(): void;
}
export interface Will { topic: string; body: Bytes }

export class Broker implements Way {
  up = false;
  /** Something may be said already, though nothing was answered yet: that saves two times there and back. */
  private spoken = false;
  private socket: WebSocket | null = null;
  private over = false;
  private tries = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private late: ReturnType<typeof setTimeout> | undefined;
  private heard = 0;
  private readonly pulse = setInterval(() => this.beat(), (ALIVE * 1000) / 2);

  constructor(
    readonly url: string,
    private readonly topics: () => Iterable<string>,
    private readonly will: Will | null,
    private readonly hub: Pick<Hub, 'change' | 'hear' | 'served'>,
  ) {
    this.dial();
  }

  private dial() {
    clearTimeout(this.timer);
    clearTimeout(this.late);
    let s: WebSocket;
    try {
      s = this.socket = new WebSocket(this.url, 'mqtt');
    } catch {
      return this.again();
    }
    s.binaryType = 'arraybuffer';
    const cutter = new Cutter();
    this.late = setTimeout(() => this.again(), Math.min(PATIENCE[1], PATIENCE[0] * 1.5 ** this.tries));
    s.onopen = () => {
      const id = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => (b % 36).toString(36)).join('');
      const start = [...text('MQTT'), 4, this.will ? 6 : 2, 0, ALIVE, ...text(id)];
      if (this.will) start.push(...text(this.will.topic), this.will.body.length >> 8, this.will.body.length & 255);
      s.send(packet(0x10, start, this.will?.body));
      this.spoken = true;
      this.subscribe(this.topics());
      this.hub.change(this);
    };
    s.onmessage = (e) => {
      if (s !== this.socket || !(e.data instanceof ArrayBuffer)) return;
      this.heard = Date.now();
      try {
        for (const [head, body] of cutter.feed(new Uint8Array(e.data))) this.take(head, body);
      } catch {
        this.again();
      }
    };
    s.onclose = s.onerror = () => s === this.socket && this.again();
  }

  private take(head: number, body: Bytes) {
    const kind = head >> 4;
    if (kind === 2) {
      if (body[1] !== 0) return this.again();
    } else if (kind === 9 && !this.up) {
      clearTimeout(this.late);
      this.up = true;
      this.tries = 0;
      this.hub.change(this);
    } else if (kind === 3) {
      const size = (body[0] << 8) | body[1];
      // nothing was asked for that comes with a receipt
      if (head & 6 || body.length < 2 + size) return;
      this.hub.hear(new TextDecoder().decode(body.subarray(2, 2 + size)), body.slice(2 + size), this);
    }
  }

  private put(bytes: Bytes) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(bytes);
  }
  subscribe(topics: Iterable<string>) {
    const all = [...topics];
    if (all.length) this.put(packet(0x82, [0, 1, ...all.flatMap((t) => [...text(t), 0])]));
  }
  unsubscribe(topic: string) {
    if (this.spoken) this.put(packet(0xa2, [0, 2, ...text(topic)]));
  }
  publish(topic: string, body: Uint8Array) {
    if (this.spoken) this.put(packet(0x30, text(topic), body));
  }

  private beat() {
    if (!this.up) return;
    // the clock of the device may have been set back
    this.heard = Math.min(this.heard, Date.now());
    if (Date.now() - this.heard > ALIVE * 1500) return this.again();
    this.put(packet(0xc0, []));
  }
  /** The device was asleep, or is on another network: the line may be dead without having said so. */
  check(woken = true) {
    if (this.over) return;
    if (!this.up) {
      if (!woken) return;
      this.tries = 0;
      return this.again(true);
    }
    const [s, asked] = [this.socket, Date.now()];
    this.put(packet(0xc0, []));
    setTimeout(() => s === this.socket && this.heard < asked && this.again(true), woken ? WOKEN : DOUBT);
  }

  private again(now = false) {
    clearTimeout(this.late);
    clearTimeout(this.timer);
    const [old, was] = [this.socket, this.up];
    this.socket = null;
    this.up = this.spoken = false;
    if (old) {
      old.onopen = old.onmessage = old.onclose = old.onerror = null;
      old.close();
    }
    if (was) this.hub.change(this);
    // not all at the same moment: the first one that gets through is enough
    if (!this.over) this.timer = setTimeout(() => this.dial(), now ? 0 : (0.5 + Math.random() / 2) * Math.min(this.hub.served ? 30_000 : 4000, 1000 * 2 ** this.tries++));
  }
  /** Takes its leave, so that the last will is not read out. */
  close() {
    this.over = true;
    clearInterval(this.pulse);
    if (this.up) this.put(packet(0xe0, []));
    this.again();
  }
}

/**
 * Whether the web can be reached: the page's own address, past everything that is kept. Any answer will do. An app holds
 * its page itself and learns nothing from that.
 */
async function reachable(): Promise<boolean> {
  if ('guandanApp' in window || !/^https?:$/.test(location.protocol)) return false;
  try {
    await fetch(location.pathname, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(8000) });
    return true;
  } catch {
    return false;
  }
}

export class Hub {
  /** Something has come, on a topic that was subscribed to. */
  onhear: (topic: string, body: Bytes, from: Way) => void = () => {};
  /** A broker has come or gone. */
  onchange: (which: Way) => void = () => {};
  private readonly topics: Set<string>;
  private brokers: Broker[] = [];
  /** The second way, while there is no broker. */
  private relays: Relay[] = [];
  private get ways(): Way[] {
    return [...this.brokers, ...this.relays];
  }
  /** False while nobody is looked for: then the second way is not taken. */
  wanted: () => boolean = () => true;
  private readonly wake = () => {
    if (document.visibilityState !== 'visible') return;
    // it may be another network now, and another answer
    this.asked = 0;
    for (const b of this.ways) b.check();
  };
  private doubted = 0;
  /**
   * Web pages come through and no broker does. Theirs are ports that the networks of some firms, schools and hotels do
   * not let out (8084, 8884, 8081); none of the operators takes us on 443 (docs/online.md).
   */
  barred = false;
  onbarred: (barred: boolean) => void = () => {};
  /** Since when there is no broker, or there is one. */
  private since = Date.now();
  private had = false;
  private asked = 0;
  private readonly watch = setInterval(() => void this.look(), 1000);
  /** From Wi-Fi to mobile, where a browser tells. */
  private readonly net = (navigator as { connection?: EventTarget }).connection;

  constructor(topics: string[], will: Will | null = null, urls = BROKERS) {
    this.topics = new Set(topics);
    this.brokers = urls.map((url) => new Broker(url, () => this.topics, will, this));
    addEventListener('online', this.wake);
    this.net?.addEventListener?.('change', this.wake);
    document.addEventListener('visibilitychange', this.wake);
  }
  get up() {
    return this.ways.filter((b) => b.up).length;
  }
  /** By a broker, and not only by the second way. */
  get served() {
    return this.brokers.some((b) => b.up);
  }
  private bar(barred: boolean) {
    if (barred !== this.barred) this.onbarred((this.barred = barred));
  }
  private async look() {
    const now = Date.now();
    const has = this.served;
    if (has !== this.had) [this.had, this.since] = [has, now];
    if (!has && !this.relays.length && now - this.since > SECOND && navigator.onLine !== false && this.wanted()) this.relays = RELAYS.map((url) => new Relay(url, () => this.topics, this));
    else if (this.relays.length && (has ? now - this.since > AGAIN : !this.wanted())) for (const r of this.relays.splice(0)) r.close();
    if (has) return this.bar(false);
    if (now - this.since < WITHOUT || now - this.asked < ASK) return;
    this.asked = now;
    const web = await reachable();
    this.bar(web && !this.served);
  }
  /** Something got no answer. It may be the other side, or one's own lines, which may be dead without having said so. */
  doubt() {
    if (Date.now() - this.doubted < 2 * DOUBT) return;
    this.doubted = Date.now();
    for (const b of this.ways) b.check(false);
  }
  change(which: Way) {
    this.onchange(which);
  }
  hear(topic: string, body: Bytes, from: Way) {
    if (this.topics.has(topic)) this.onhear(topic, body, from);
  }
  subscribe(topic: string) {
    this.topics.add(topic);
    for (const b of this.ways) b.subscribe([topic]);
  }
  unsubscribe(topic: string) {
    this.topics.delete(topic);
    for (const b of this.ways) b.unsubscribe(topic);
  }
  /** Over one broker if it is there, or else over all. */
  publish(topic: string, body: Uint8Array, over: Way | null = null) {
    if (over?.up) over.publish(topic, body);
    else for (const b of this.ways) b.publish(topic, body);
  }
  close() {
    removeEventListener('online', this.wake);
    this.net?.removeEventListener?.('change', this.wake);
    document.removeEventListener('visibilitychange', this.wake);
    clearInterval(this.watch);
    this.onhear = this.onchange = this.onbarred = () => {};
    for (const b of this.ways) b.close();
  }
}

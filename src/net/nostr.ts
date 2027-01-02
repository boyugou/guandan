// The second way for two devices to find each other, when no broker answers: relays of Nostr. They pass on short events,
// some of which they need not keep, and let anybody in who signs. What goes through them is sealed like everything else.
// https://github.com/nostr-protocol/nips/blob/master/01.md

import type { Bytes, Hub, Way } from './mqtt';
import { signer, type Signer } from './schnorr';
import { hex } from './seal';

/** Both of one operator, whose terms welcome “users and bots” (docs/online.md). Nobody connects to them while there is a broker. */
export const RELAYS = ['wss://nos.lol', 'wss://nostr.mom'];
/** From 20000 to 29999 a relay keeps nothing for long. */
const KIND = 24933;
/** What one address may say there: 100 events in 10 s and 400 in 5 min. Several people may share an address, so we stay far below. It is enough to meet, and for a slow match, but not for a whole evening. */
const LIMITS = [[10_000, 30], [300_000, 180]];
const PATIENCE = 10_000, DOUBT = 5000;

const pack = (b: Uint8Array) => {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
};
const sha = async (s: string): Promise<Bytes> => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

export class Relay implements Way {
  up = false;
  private socket: WebSocket | null = null;
  private over = false;
  private tries = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private late: ReturnType<typeof setTimeout> | undefined;
  private heard = 0;
  private said: number[] = [];
  /** A name for this visit only. */
  private static own: Signer | null = null;

  constructor(
    private readonly url: string,
    private readonly topics: () => Iterable<string>,
    private readonly hub: Pick<Hub, 'change' | 'hear'>,
  ) {
    this.dial();
  }
  private dial() {
    let s: WebSocket;
    try {
      s = this.socket = new WebSocket(this.url);
    } catch {
      return this.again();
    }
    this.late = setTimeout(() => this.again(), PATIENCE);
    s.onopen = () => this.subscribe();
    s.onmessage = (e) => {
      if (s !== this.socket || typeof e.data !== 'string' || e.data.length > 2 ** 17) return;
      this.heard = Date.now();
      let m: unknown;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (Array.isArray(m)) this.take(m);
    };
    s.onclose = s.onerror = () => s === this.socket && this.again();
  }
  private take([what, , event]: unknown[]) {
    if (what === 'EOSE' && !this.up) {
      clearTimeout(this.late);
      this.up = true;
      this.tries = 0;
      this.hub.change(this);
    }
    if (what !== 'EVENT' || !event || typeof event !== 'object') return;
    // whoever signed it says nothing: what is inside proves itself, or is not heard
    const { content, tags } = event as { content?: unknown; tags?: unknown };
    const topic = Array.isArray(tags) ? tags.find((t): t is string[] => Array.isArray(t) && t[0] === 't' && typeof t[1] === 'string')?.[1] : undefined;
    if (!topic || typeof content !== 'string') return;
    try {
      this.hub.hear(topic, Uint8Array.from(atob(content), (c) => c.charCodeAt(0)), this);
    } catch { /* not ours */ }
  }
  private put(m: unknown[]) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(m));
  }
  /** Always for all topics: that takes the place of what was asked for before. Nothing of what was. */
  subscribe() {
    this.put(['REQ', 'r', { kinds: [KIND], '#t': [...this.topics()], limit: 0 }]);
  }
  unsubscribe() {
    this.subscribe();
  }
  publish(topic: string, body: Uint8Array) {
    const now = Date.now();
    this.said = this.said.filter((t) => now - t < LIMITS[1][0]);
    // pair.ts says it again later
    if (!this.up || LIMITS.some(([ms, most]) => this.said.filter((t) => now - t < ms).length >= most)) return;
    this.said.push(now);
    void this.event(topic, body).then((e) => this.put(['EVENT', e]));
  }
  private async event(topic: string, body: Uint8Array) {
    const own = (Relay.own ??= signer());
    const e = { pubkey: hex(own.open), created_at: Math.floor(Date.now() / 1000), kind: KIND, tags: [['t', topic]], content: pack(body) };
    const id = await sha(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content]));
    return { ...e, id: hex(id), sig: hex(await own.sign(id)) };
  }
  check(woken = true) {
    if (this.over) return;
    if (!this.up) return woken ? this.again(0) : undefined;
    const [s, asked] = [this.socket, Date.now()];
    this.subscribe();
    setTimeout(() => s === this.socket && this.heard < asked && this.again(0), DOUBT);
  }
  private again(wait = Math.min(20_000, 1500 * 2 ** this.tries++)) {
    clearTimeout(this.late);
    clearTimeout(this.timer);
    const [old, was] = [this.socket, this.up];
    this.socket = null;
    this.up = false;
    if (old) {
      old.onopen = old.onmessage = old.onclose = old.onerror = null;
      old.close();
    }
    if (was) this.hub.change(this);
    if (!this.over) this.timer = setTimeout(() => this.dial(), wait);
  }
  drain() {
    this.over = true;
    if (!this.up) this.again();
  }
  close() {
    this.over = true;
    this.again();
  }
}

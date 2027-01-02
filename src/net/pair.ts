// One guest and the table: everything that one side says arrives at the other, once, in order, whichever way it takes.
// It begins over the brokers, so that the guest is in at once, and moves to a direct connection when there is one. If
// that breaks, or never comes about, the brokers carry the game.

import { parseSignal, type Signal } from '../table/parse';
import { canMeet, Direct } from './direct';
import type { Bytes } from './mqtt';
import { seal, unseal } from './seal';

/** t: for the table or the seat; s: for the direct connection; v: about voices; p: are you there; b: good-bye. */
type Kind = 't' | 's' | 'v' | 'p' | 'b';
interface Item { n: number; kind: Kind; frame: Promise<Bytes>; at: number; since: number; tries: number; spread: number }

/** ms until something is said again that nobody has confirmed: before it is known how long an answer takes, at least, at most. */
const AGAIN = 1300, SOONEST = 350, LATEST = 4000;
/** ms that the other side may take to say that something has come. */
const RECEIPT = 150, HOLE = 30;
/** For so long after something was lost, everything goes both ways at once. */
const SHAKY = 12_000, SPREAD = 4000, TWICE = 90;
/** The table says something every 5 s. Without a word over the direct connection for so long a new one is looked for; likewise when the browser says that it is broken. */
const QUIET = 7500, BROKEN = 1500;
/** ms without an answer until whoever waits is told. */
const SLOW = 3000;
/** Without a sign of life for so long, while one is waited for, the other side is gone. */
const SILENCE = 15_000;
/** The same when there is a reason to ask. */
const ANSWER = 3500;
/** A direct connection that has not come about by then is tried anew later. */
const MEET = 25_000;
const MOST = 400;

export class Pair {
  ontext: (text: string) => void = () => {};
  onvoice: (text: string) => void = () => {};
  /** The other side has left, or is not there any more. Called once. */
  onover: () => void = () => {};
  /** The direct connection has opened or closed. */
  ondirect: () => void = () => {};
  /** Something has been waiting for an answer for longer than it should. */
  ondoubt: () => void = () => {};
  /** One begins to wait, or the answer is there after all. */
  onslow: (slow: boolean) => void = () => {};
  private slow = false;
  direct: Direct | null = null;
  /** The next direct connection. The old one serves until this one is open, if it still does. */
  private coming: Direct | null = null;
  private straight = 0;
  over = false;
  private leaving = false;
  /** The other side has proved that it holds its keys. */
  met = false;
  private said = 0;
  private got = 0;
  private told = 0;
  private readonly waiting = new Map<number, Item>();
  private readonly early = new Map<number, [Kind, unknown]>();
  private heard = Date.now();
  private ticked = Date.now();
  /** Something got no answer: until then everything goes over the brokers as well. */
  private shaky = 0;
  /** How long an answer takes, and how much that varies. */
  private trip = 0;
  private sway = 0;
  private limit = Infinity;
  private calls = 0;
  /** Tries in a row that came to nothing. */
  private misses = 0;
  private receipt: ReturnType<typeof setTimeout> | undefined;
  private hurry = false;
  private later: ReturnType<typeof setTimeout> | undefined;
  private readonly pulse = setInterval(() => this.tick(), 200);

  constructor(
    private readonly id: string,
    private readonly keys: { out: CryptoKey; into: CryptoKey },
    /** Over the brokers: the one that served last, or all. */
    private readonly relay: (frame: Bytes, all: boolean) => void,
    private readonly guest: boolean,
    /** The other side can read messages that were made smaller. */
    private readonly small = false,
    private readonly allowDirect = false,
  ) {}

  send(kind: Kind, what: unknown) {
    if (this.over) return;
    const n = ++this.said;
    this.told = this.got;
    const item: Item = { n, kind, frame: seal(this.keys.out, this.id, { n, a: this.got, k: kind, d: what }, this.small), at: Date.now(), since: Date.now(), tries: 0, spread: 0 };
    this.waiting.set(n, item);
    if (this.waiting.size > MOST) return this.end();
    void this.post(item);
  }
  private async post(item: Item) {
    const frame = await item.frame;
    const direct = this.direct?.send(frame);
    const now = Date.now();
    if (now >= this.shaky) {
      if (!direct) this.relay(frame, false);
      return;
    }
    // Lines to brokers lose nothing, they only get slow: once over each of them, and again when one may have died.
    if (now - item.spread > SPREAD) {
      item.spread = now;
      this.relay(frame, true);
    }
    // The direct way does lose things: twice, a moment apart, is better than waiting to find out.
    if (direct) setTimeout(() => this.waiting.has(item.n) && this.direct?.send(frame), TWICE);
  }

  async hear(frame: Bytes) {
    const m = (await unseal(this.keys.into, this.id, frame)) as { n?: unknown; a?: unknown; e?: unknown; k?: unknown; d?: unknown } | null;
    if (!m || this.over || typeof m !== 'object') return;
    this.met = true;
    this.heard = Date.now();
    this.limit = Infinity;
    if (typeof m.a === 'number') this.confirmed(m.a, Array.isArray(m.e) ? m.e.slice(0, MOST) : []);
    if (typeof m.n !== 'number' || !Number.isInteger(m.n)) return;
    this.receipt ??= setTimeout(() => this.confirm(), RECEIPT);
    // it was not heard that this has come: say so again
    if (m.n <= this.got) return void (this.told = -1);
    if (m.n > this.got + MOST) return;
    this.early.set(m.n, [m.k as Kind, m.d]);
    for (let next; !this.over && (next = this.early.get(this.got + 1)); ) {
      this.early.delete(++this.got);
      this.take(...next);
    }
    // something is missing before this one: the other side need not wait to find out
    if (this.early.size && !this.over && !this.hurry) {
      this.hurry = true;
      clearTimeout(this.receipt);
      this.receipt = setTimeout(() => this.confirm(), HOLE);
    }
  }
  /** Says what has come: all up to one number, and what came early. */
  private async confirm() {
    clearTimeout(this.receipt);
    this.receipt = undefined;
    this.hurry = false;
    if (this.over || (this.told === this.got && !this.early.size)) return;
    this.told = this.got;
    const f = await seal(this.keys.out, this.id, { a: this.got, ...(this.early.size && { e: [...this.early.keys()] }) });
    const shaky = Date.now() < this.shaky;
    if (!this.direct?.send(f) || shaky) this.relay(f, shaky);
  }
  private confirmed(upTo: number, early: unknown[]) {
    const now = Date.now();
    const far = early.reduce<number>((m, n) => (typeof n === 'number' ? Math.max(m, n) : m), 0);
    for (const [n, item] of this.waiting) {
      if (n <= upTo || early.includes(n)) {
        this.waiting.delete(n);
        // what was said twice does not tell which of the two was answered
        if (item.tries) continue;
        const took = now - item.at;
        this.sway = this.trip ? this.sway * 0.75 + Math.abs(took - this.trip) * 0.25 : took / 2;
        this.trip = this.trip ? this.trip * 0.875 + took * 0.125 : took;
      } else if (n < far && now - item.at > Math.max(60, this.trip * 0.75)) this.repeat(item);
    }
  }
  private repeat(item: Item) {
    item.at = Date.now();
    item.tries++;
    this.shaky = item.at + SHAKY;
    void this.post(item);
  }
  private get again() {
    return this.trip ? Math.min(LATEST, Math.max(SOONEST, this.trip + 4 * this.sway + RECEIPT)) : AGAIN;
  }
  private take(kind: Kind, what: unknown) {
    if (kind === 'b') return this.end();
    if (kind === 's') {
      const s = parseSignal(what);
      return s ? this.signal(s) : undefined;
    }
    if (typeof what !== 'string') return;
    if (kind === 't') this.ontext(what);
    else if (kind === 'v') this.onvoice(what);
  }

  private tick() {
    const now = Date.now();
    // the clock of the device was set back: what has passed by then has still passed
    const back = this.ticked - now;
    if (back > 0) {
      for (const item of this.waiting.values()) item.at -= back, item.since -= back, item.spread -= back;
      this.heard -= back;
      this.straight -= back;
      this.shaky -= back;
      this.limit -= back;
    }
    // the page has slept, and may have missed the answers
    if (now - this.ticked > 5000) this.heard = Math.max(this.heard, now - SILENCE + ANSWER);
    this.ticked = now;
    const [oldest] = this.waiting.values();
    if (now > this.limit || (oldest && now - Math.max(this.heard, oldest.since) > SILENCE)) return this.end();
    const slow = !!oldest && now - oldest.since > Math.max(SLOW, 3 * this.trip);
    if (slow !== this.slow) this.onslow((this.slow = slow));
    const again = this.again;
    for (const item of this.waiting.values()) {
      if (now - item.at < again * (1 + Math.min(3, item.tries))) continue;
      if (item.tries) this.ondoubt();
      this.repeat(item);
    }
    if (!this.guest) return;
    // the table is never silent for so long
    if (now - this.heard > QUIET) {
      this.ondoubt();
      this.ask();
    }
    const d = this.direct;
    if (d?.open && !this.coming && (now - this.straight > QUIET || (d.broken && now - d.broken > BROKEN))) this.meet();
  }

  /** Is somebody still there? There is a reason to doubt it. */
  check(ms = ANSWER) {
    if (this.over) return;
    const asked = this.limit !== Infinity;
    // on a bad line an answer takes longer than that, and giving it up would cost far more
    this.limit = Math.min(this.limit, Date.now() + Math.max(ms, this.trip && 2 * this.again));
    if (!asked) this.ask();
  }
  private ask() {
    if (![...this.waiting.values()].some((i) => i.kind === 'p')) this.send('p', 0);
  }

  // ---- the direct way ----

  /** The guest looks for a direct connection, and looks again later if it comes to nothing. */
  meet() {
    if (!this.allowDirect || !this.guest || !canMeet() || this.over || this.leaving) return;
    clearTimeout(this.later);
    this.coming?.close();
    const d = this.follow(new Direct(++this.calls, (s) => this.knows(d) && this.send('s', s), true));
    this.later = setTimeout(() => d.open || d.close(), MEET);
  }
  private knows(d: Direct) {
    return d === this.direct || d === this.coming;
  }
  private signal(s: Signal) {
    if (!this.allowDirect || this.leaving || this.over) return;
    const known = [this.coming, this.direct].find((d) => d?.no === s.no);
    if (known || this.guest) return known?.hear(s);
    if (!canMeet() || s.no <= Math.max(this.coming?.no ?? 0, this.direct?.no ?? 0)) return;
    this.coming?.close();
    const d = this.follow(new Direct(s.no, (x) => this.knows(d) && this.send('s', x), false));
    d.hear(s);
  }
  private follow(d: Direct): Direct {
    this.coming = d;
    d.onframe = (f) => {
      this.straight = Date.now();
      void this.hear(f);
    };
    d.onchange = () => {
      if (!this.knows(d)) return;
      if (d.open) {
        const old = this.direct;
        [this.direct, this.coming, this.straight] = [d, null, Date.now()];
        old?.close();
        this.misses = 0;
        return this.ondirect();
      }
      const was = d === this.direct;
      if (was) this.direct = null;
      else this.coming = null;
      // gone with the page over there, or only the network between
      if (was && !this.over) this.check();
      if (this.guest && !this.over && !this.leaving && !this.coming) {
        clearTimeout(this.later);
        this.later = setTimeout(() => this.meet(), was ? 500 : Math.min(120_000, 4000 * 2 ** Math.min(5, ++this.misses)));
      }
      if (was) this.ondirect();
    };
    return d;
  }

  // ---- the end ----

  /** Says good-bye, and sees to it that what was said last still arrives. */
  leave() {
    if (this.over || this.leaving) return;
    this.leaving = true;
    clearTimeout(this.later);
    this.coming?.close();
    this.onover = this.ontext = this.onvoice = this.ondirect = this.ondoubt = this.onslow = () => {};
    this.send('b', 0);
    setTimeout(() => this.end(), 3000);
  }
  end() {
    if (this.over) return;
    this.over = true;
    clearInterval(this.pulse);
    clearTimeout(this.receipt);
    clearTimeout(this.later);
    const both = [this.direct, this.coming];
    this.direct = this.coming = null;
    for (const d of both) d?.close();
    this.onover();
  }
}

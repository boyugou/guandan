// One guest and the table: everything that one side says arrives at the other, once, in order, whichever way it takes.
// It begins over the brokers, so that the guest is in at once, and moves to a direct connection when there is one. If
// that breaks, or never comes about, the brokers carry the game.

import { parseSignal, type Signal } from '../table/parse';
import { canMeet, Direct } from './direct';
import type { Bytes } from './mqtt';
import { seal, unseal } from './seal';

/** t: for the table or the seat; s: for the direct connection; v: about voices; p: are you there; b: good-bye. */
type Kind = 't' | 's' | 'v' | 'p' | 'b';
interface Item { n: number; kind: Kind; frame: Promise<Bytes>; at: number; since: number; tries: number }

/** ms until something is said again that nobody has confirmed. */
const AGAIN = 1300;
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
  direct: Direct | null = null;
  over = false;
  /** The other side has proved that it holds its keys. */
  met = false;
  private said = 0;
  private got = 0;
  private told = 0;
  private readonly waiting = new Map<number, Item>();
  private readonly early = new Map<number, [Kind, unknown]>();
  private heard = Date.now();
  private ticked = Date.now();
  /** Something got no answer: until the direct connection says something again, the brokers carry everything as well. */
  private shaky = false;
  private limit = Infinity;
  private calls = 0;
  private receipt: ReturnType<typeof setTimeout> | undefined;
  private later: ReturnType<typeof setTimeout> | undefined;
  private readonly pulse = setInterval(() => this.tick(), 500);

  constructor(
    private readonly id: string,
    private readonly keys: { out: CryptoKey; into: CryptoKey },
    /** Over the brokers: the one that served last, or all. */
    private readonly relay: (frame: Bytes, all: boolean) => void,
    private readonly guest: boolean,
  ) {}

  send(kind: Kind, what: unknown) {
    if (this.over) return;
    const n = ++this.said;
    this.told = this.got;
    const item: Item = { n, kind, frame: seal(this.keys.out, this.id, { n, a: this.got, k: kind, d: what }), at: Date.now(), since: Date.now(), tries: 0 };
    this.waiting.set(n, item);
    if (this.waiting.size > MOST) return this.end();
    void this.post(item);
  }
  private async post(item: Item) {
    const frame = await item.frame;
    const direct = this.direct?.send(frame);
    if (!direct || item.tries || this.shaky) this.relay(frame, item.tries > 0);
  }

  async hear(frame: Bytes) {
    const m = (await unseal(this.keys.into, this.id, frame)) as { n?: unknown; a?: unknown; k?: unknown; d?: unknown } | null;
    if (!m || this.over || typeof m !== 'object') return;
    this.met = true;
    this.heard = Date.now();
    this.limit = Infinity;
    if (typeof m.a === 'number') for (const n of this.waiting.keys()) if (n <= m.a) this.waiting.delete(n);
    if (typeof m.n !== 'number' || !Number.isInteger(m.n)) return;
    this.receipt ??= setTimeout(async () => {
      this.receipt = undefined;
      if (this.over || this.told === this.got) return;
      this.told = this.got;
      const f = await seal(this.keys.out, this.id, { a: this.got });
      if (!this.direct?.send(f)) this.relay(f, false);
    }, 150);
    // it was not heard that this has come: say so again
    if (m.n <= this.got) return void (this.told = -1);
    if (m.n > this.got + MOST) return;
    this.early.set(m.n, [m.k as Kind, m.d]);
    for (let next; !this.over && (next = this.early.get(this.got + 1)); ) {
      this.early.delete(++this.got);
      this.take(...next);
    }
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
    // the page has slept, and may have missed the answers
    if (now - this.ticked > 5000) this.heard = Math.max(this.heard, now - SILENCE + ANSWER);
    this.ticked = now;
    const [oldest] = this.waiting.values();
    if (now > this.limit || (oldest && now - Math.max(this.heard, oldest.since) > SILENCE)) return this.end();
    for (const item of this.waiting.values()) {
      if (now - item.at < AGAIN * (1 + Math.min(3, item.tries))) continue;
      item.at = now;
      item.tries++;
      this.shaky = true;
      void this.post(item);
    }
  }

  /** Is somebody still there? There is a reason to doubt it. */
  check(ms = ANSWER) {
    if (this.over) return;
    const asked = this.limit !== Infinity;
    this.limit = Math.min(this.limit, Date.now() + ms);
    if (!asked) this.send('p', 0);
  }

  // ---- the direct way ----

  /** The guest looks for a direct connection, and looks again later if it comes to nothing. */
  meet() {
    if (!this.guest || !canMeet() || this.over) return;
    clearTimeout(this.later);
    const d = this.follow(new Direct(++this.calls, (s) => d === this.direct && this.send('s', s), true));
    this.later = setTimeout(() => d.open || d.close(), MEET);
  }
  private signal(s: Signal) {
    if (this.guest) {
      if (s.no === this.direct?.no) this.direct.hear(s);
      return;
    }
    if (!canMeet()) return;
    if (!this.direct || s.no > this.direct.no) {
      this.direct?.close();
      const d = this.follow(new Direct(s.no, (x) => d === this.direct && this.send('s', x), false));
    }
    if (this.direct?.no === s.no) this.direct.hear(s);
  }
  private follow(d: Direct): Direct {
    this.direct = d;
    d.onframe = (f) => {
      this.shaky = false;
      void this.hear(f);
    };
    d.onchange = () => {
      if (d !== this.direct) return;
      if (d.over) {
        this.direct = null;
        // gone with the page over there, or only the network between
        if (!this.over) this.check();
        if (this.guest && !this.over) {
          clearTimeout(this.later);
          this.later = setTimeout(() => this.meet(), Math.min(120_000, 4000 * 2 ** Math.min(5, this.calls)));
        }
      }
      this.ondirect();
    };
    return d;
  }

  // ---- the end ----

  /** Says good-bye, and sees to it that what was said last still arrives. */
  leave() {
    if (this.over) return;
    this.onover = this.ontext = this.onvoice = this.ondirect = () => {};
    this.send('b', 0);
    setTimeout(() => this.end(), 3000);
  }
  end() {
    if (this.over) return;
    this.over = true;
    clearInterval(this.pulse);
    clearTimeout(this.receipt);
    clearTimeout(this.later);
    const d = this.direct;
    this.direct = null;
    d?.close();
    this.onover();
  }
}

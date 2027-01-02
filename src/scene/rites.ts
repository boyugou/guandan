// What happens between dealing and the first card: tribute is handed over, something is given back, or two big jokers
// say that there will be none. All of it is short, goes on beside the thinking of the robots, and ends at a touch.

import * as THREE from 'three';
import type { Card, Corner, Deck, Pose } from './card';
import { pose } from './card';
import type { Egg } from './eggs';

/** What the rites need of the stage. Seats are counted from one's own. */
export interface Around {
  deck: Deck;
  eggs: Egg[];
  /** x and z of a seat, one's own at the near edge. */
  place(at: number): readonly [number, number];
  still(): boolean;
  /** In the fan of a neighbour, or for oneself before one's own hand. */
  held(at: number): Pose;
  /** Where a card lies that somebody has got. */
  spot(at: number): Pose & { corner: Corner };
  /** A card of one's own hand. */
  own(cell: number, not?: Card[]): Card | undefined;
  /** Where the cards are dealt from. */
  stack(i?: number): Pose;
  cue(what: 'gift' | 'defy', at: number): void;
  /** Two jokers come down. */
  slam(x: number, z: number): void;
  soft(at: number): void;
}

const DEALT = 1.5;
const UP = 0.42, SHOWN = 0.4, OVER = 0.44;
/** Before the names of those who sit on the far side, which would lie on its corner. */
const NEAR = 6;
/** Towards the camera above the table. */
const FACING = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.56);
const tilt = (a: number) => FACING.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a));
/** Far from every eye, for a card of one's own hand that is still on its way. */
const AWAY = pose(0, -60, 40);

interface Gift { card: Card; to: number; lent?: Card; done: boolean }

export class Rites {
  private clock = 0;
  private plans: { at: number; what: () => void }[] = [];
  private gifts: Gift[] = [];
  private kings: { card: Card; lent?: Card }[] = [];
  private home = 0;
  /** When the last of them is over. */
  private until = 0;
  /** What everybody looks at. */
  gaze: Card | null = null;
  constructor(private o: Around) {}

  get busy() {
    return this.plans.length > 0;
  }
  get given() {
    return this.gifts.length;
  }
  step(dt: number) {
    this.clock += dt;
    for (const p of this.plans.filter((x) => x.at <= this.clock)) if (this.plans.includes(p)) this.plans.splice(this.plans.indexOf(p), 1), p.what();
  }
  private later(at: number, what: () => void) {
    this.plans.push({ at, what });
  }

  /** `card` is the one that has just left one's own hand. */
  give(g: { from: number; to: number; cell: number; back: boolean; /** where several are shown side by side: 0 is the middle */ aside?: number }, dealing: boolean, card?: Card) {
    const { o } = this;
    const n = this.gifts.length;
    // what is given back waits until the tribute has come; two tributes go almost together
    const begin = g.back ? Math.max(this.clock + 0.05, this.until) : this.clock + (dealing ? DEALT : 0.1) + n * 0.3;
    this.until = begin + UP + SHOWN + OVER;
    const c = card ?? o.deck.add(g.cell, g.from ? o.held(g.from) : o.stack());
    c.glowTo = c.dimTo = 0;
    if (!card && g.from) c.put(AWAY);
    // one's own best card is seen in the hand once more
    else if (!card) c.fly(o.held(0), { seconds: 0.5, wait: 0.5, arc: 6, spin: 1 });
    const gift: Gift = { card: c, to: g.to, done: false };
    this.gifts.push(gift);
    if (!g.to) this.lend(gift, o.own(g.cell));
    if (o.still()) return this.settle(gift, 0.3);
    const [a, b] = [o.place(g.from), o.place(g.to)];
    this.later(begin, () => {
      if (!card && g.from) c.put(o.held(g.from));
      this.gaze = c;
      o.eggs[g.from].feel('bow', 0.85);
      o.cue('gift', g.from);
      c.fly(pose(g.aside === undefined ? (a[0] + b[0]) * 0.27 : g.aside * 10, 6.5, g.aside === undefined ? NEAR + (a[1] + b[1]) * 0.1 : NEAR, tilt((b[0] - a[0]) * -0.0022), 1.3), { seconds: UP, arc: 1.5, spin: g.from === 1 ? 0.8 : -0.8 });
    });
    this.later(begin + UP + SHOWN, () => this.settle(gift, OVER));
  }
  /** The hand may hear of a card after the table has: then it is this one. */
  claim(card: Card) {
    const g = this.gifts.find((x) => !x.to && !x.lent && x.card.cell === card.cell);
    if (!g) return;
    if (g.done) this.arrive((g.lent = card), g.card, 0.3);
    else this.lend(g, card);
  }
  /** One of the hand comes only when it has been given: until then there is a gap. */
  private lend(to: { lent?: Card }, own?: Card) {
    if (!own) return;
    own.put(AWAY);
    own.fly(AWAY, { wait: Infinity });
    to.lent = own;
  }
  private arrive(own: Card, from: Card, seconds: number) {
    own.now.at.copy(from.now.at);
    own.now.turn.copy(from.now.turn);
    own.now.size = from.now.size;
    own.fly(own.goal, { seconds, arc: 1.6 });
    own.glow = 1;
    this.o.deck.drop(from);
  }
  private settle(g: Gift, seconds: number) {
    if (g.done) return;
    g.done = true;
    const { o } = this;
    const last = () => {
      if (this.gaze === g.card || this.gaze === g.lent) this.gaze = null;
      o.soft(g.to);
      if (!o.still() && g.to) o.eggs[g.to].feel('wide', 0.7), o.eggs[g.to].hop(0.45);
    };
    if (g.lent) {
      this.arrive(g.lent, g.card, seconds);
      g.lent.flight!.landed = last;
      if (this.gaze) this.gaze = g.lent;
    } else {
      // it may not have been taken up yet
      if (g.card.now.at.y < -20) g.card.put(o.held(0));
      const lies = o.spot(g.to);
      g.card.print(lies.corner).fly(lies, { seconds, arc: 2.4, hard: true, landed: last });
    }
  }

  /** No tribute: all big jokers, `count` of them, are shown. `who` would have had to pay. */
  defy(who: number[], cell: number, count = 2) {
    const { o } = this;
    const begin = this.clock + DEALT;
    // who of two holds which is not for everybody to know: then they rise in the middle
    const one = who.length === 1 ? who[0] : null;
    const near = Math.min(1, o.spot(0).at.z - 0.8);
    const [x, z] = !one ? [0, near] : [o.place(one)[0] * 0.5, Math.abs(o.place(one)[0]) < 20 ? near : -5];
    this.home = one ?? -1;
    this.until = begin + 1.9;
    if (o.still()) return;
    this.later(begin, () => {
      const taken: Card[] = [];
      for (let i = 0; i < count; i++) {
        const side = i - (count - 1) / 2;
        const mine = one === 0 ? o.own(cell, taken) : undefined;
        const card = o.deck.add(cell, mine ? pose(mine.now.at.x, mine.now.at.y, mine.now.at.z, mine.now.turn.clone(), mine.now.size) : one ? o.held(one) : o.stack(i));
        const k: (typeof this.kings)[number] = { card };
        if (mine) taken.push(mine);
        this.lend(k, mine);
        this.kings.push(k);
        card.fly(pose(x + side * 9, 8 + i * 0.15, z, tilt(side * -0.26), 1.4), { seconds: 0.42, arc: 2, spin: side * 2.4, wait: i * 0.07 });
      }
      this.gaze = this.kings[0].card;
      o.cue('defy', one ?? 0);
    });
    this.later(begin + 0.84, () => this.kings.forEach(({ card }, i) => {
      const side = i - (count - 1) / 2;
      card.fly(pose(x + side * 7.8, 0.1 + i * 0.1, z, new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, side * -0.2)), 1.15), { seconds: 0.17, arc: 0.6, hard: true, landed: i === count - 1 ? () => this.down(who, x, z) : undefined });
    }));
    this.later(begin + 1.75, () => this.home_(0.36));
  }
  private down(who: number[], x: number, z: number) {
    this.o.slam(x, z);
    this.o.eggs.forEach((e, i) => e.feel(who.some((w) => !((w ^ i) & 1)) ? 'glad' : 'startled', 1.3));
  }
  private home_(seconds: number) {
    for (const k of this.kings) {
      if (k.lent) this.arrive(k.lent, k.card, seconds);
      else {
        k.card.fly(this.home > 0 ? this.o.held(this.home) : pose(k.card.now.at.x, 6, k.card.now.at.z - 4, k.card.now.turn.clone(), 0.6), { seconds, arc: 2 });
        k.card.fade = seconds;
      }
    }
    this.kings = [];
    this.gaze = null;
  }

  /** Somebody has touched the table and wants to go on. */
  hurry() {
    if (!this.plans.length) return;
    this.plans = [];
    this.until = this.clock;
    for (const g of this.gifts) this.settle(g, 0.2);
    this.home_(0.2);
  }
  /** The first card has been played: what was given goes to the rest of each hand. */
  away(first = -1) {
    this.hurry();
    for (const g of this.gifts) {
      if (g.lent) continue;
      if (g.to) g.card.fly(this.o.held(g.to), g.to === first ? { seconds: 0.1, arc: 0, spin: 0 } : { seconds: 0.34, arc: 2 });
      // whoever plays first has it in hand before that play comes out
      g.card.fade = g.to === first ? 0.11 : 0.36;
    }
    this.gifts = [];
  }
  /** Another round, or another view. */
  clear() {
    for (const { card } of [...this.gifts, ...this.kings]) card.fade = Math.min(card.fade, 0.35);
    this.gifts = [];
    this.kings = [];
    this.plans = [];
    this.gaze = null;
  }
  /** What a blow on the table makes jump. */
  get lying() {
    return this.gifts.filter((g) => !g.lent && g.done).map((g) => g.card);
  }
}

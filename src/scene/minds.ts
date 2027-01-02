// What goes on in the eggs while the cards are played: whom they look at, what they make of it, and how they wait.
// It only moves eyes and shells, and nothing waits for it.

import * as THREE from 'three';
import type { Card } from './card';
import type { Egg } from './eggs';
import { mates, others, type Seating } from './seating';

/** What the eggs know: seats as counted from one's own, and where things are. */
export interface Table {
  /** Who is on move, null between the rounds. */
  turn: number | null;
  /** Cards on the table that are to be beaten, if there are any. */
  pile: THREE.Vector3 | null;
  /** Who will soon be out. */
  short: number[];
  /** Who still holds cards. */
  playing: boolean[];
}

/** Where the cards of each of the others are, and the heads; one's own is before the picture. */
const around = (s: Seating) => ({
  fans: s.feet.map(([x, z], i) => (i ? new THREE.Vector3(x, 2, z) : null)),
  heads: s.seats.map(([x, z], i) => (i ? new THREE.Vector3(x, 4.5, z) : new THREE.Vector3(0, 9, 34))),
});
const pick = <T>(all: readonly T[]) => all[Math.floor(Math.random() * all.length)];

export class Minds {
  private clock = 0;
  /** Since somebody is on move. */
  private since = 0;
  private table: Table = { turn: null, pile: null, short: [], playing: [] };
  private thrown: { card: Card; until: number } | null = null;
  /** What each looks at of its own accord, and until when. */
  private glance = [0, 1, 2, 3, 4, 5].map((i) => ({ at: null as THREE.Vector3 | null, until: 3 + i * 1.3 }));
  private fidget = 0;
  private dozing: number | null = null;
  private there: ReturnType<typeof around> & { of: Seating };
  constructor(private eggs: Egg[], private sits: () => Seating) {
    this.there = { of: sits(), ...around(sits()) };
  }
  private get n() {
    return this.sits().n;
  }

  /** Somebody else is on move, or other cards lie there. */
  set(t: Table) {
    if (t.turn !== this.table.turn) {
      this.since = this.clock;
      this.fidget = 11;
      for (const g of this.glance) g.until = Math.min(g.until, this.clock + 0.9 + Math.random() * 2);
    }
    if (t.turn !== this.table.turn) this.wake();
    this.table = t;
  }
  /** Cards fly: all eyes go with them until they have been read. */
  watch(card: Card, seconds: number) {
    this.thrown = { card, until: this.clock + seconds + 0.5 };
  }
  /** What those at the table make of a good play that is no bomb. */
  judge(by: number, hit: number | null, good: boolean) {
    if (good) for (const mate of mates(by, this.n)) this.eggs[mate].feel('nod', 0.75);
    if (hit !== null && good) this.eggs[hit].feel('sour', 1);
  }
  /** The table is left: nobody thinks of it any more. */
  rest() {
    this.thrown = null;
    this.set({ turn: null, pile: null, short: [], playing: [] });
  }
  private wake() {
    if (this.dozing === null) return;
    this.eggs[this.dozing].doze = false;
    this.eggs[this.dozing].feel('startled', 0.5);
    this.dozing = null;
  }

  step(dt: number, gaze: Card | null, still: boolean) {
    this.clock += dt;
    if (this.thrown && this.clock > this.thrown.until) this.thrown = null;
    const flying = gaze?.now.at ?? this.thrown?.card.now.at ?? null;
    const { turn, pile, short, playing } = this.table;
    const waited = this.clock - this.since;
    const sits = this.sits();
    const { n } = sits;
    if (this.there.of !== sits) this.there = { of: sits, ...around(sits) };
    const { fans, heads } = this.there;
    this.eggs.slice(0, n).forEach((e, i) => {
      const g = this.glance[i];
      if (turn === null || e.mood === 'away') return void (e.follow = e.mood === 'away' ? null : flying);
      if (this.clock > g.until) {
        if (i === turn) {
          // thinking: to and fro between what lies there and what it holds
          const fan = fans[i];
          g.at = g.at === fan || !fan ? pile ?? fan ?? null : fan;
          g.until = this.clock + 0.7 + Math.random() * 1.1;
        } else if (g.at) {
          // back to whoever is on move
          g.at = null;
          g.until = this.clock + 2.2 + Math.random() * 4;
        } else {
          const rest = others(n).filter((k) => k !== i);
          const mate = pick(mates(i, n));
          const near = short.filter((k) => k !== i);
          const to = waited > 9 && Math.random() < 0.35 ? heads[turn] : near.length && Math.random() < 0.6 ? heads[pick(near)] : Math.random() < 0.4 ? heads[mate] : Math.random() < 0.5 ? fans[i] : heads[pick(rest)];
          g.at = playing[i] === false ? heads[mate] : to;
          g.until = this.clock + 0.7 + Math.random() * 0.9;
        }
      }
      e.follow = flying ?? g.at;
    });
    // who has to wait long shows it: a little hop now and then, and at last one of them falls asleep
    if (still || turn === null || waited < this.fidget) return;
    const idle = others(n).filter((i) => i !== turn && this.eggs[i].mood === 'calm' && this.eggs[i].root.visible);
    if (!idle.length) return;
    if (waited > 32) {
      // whoever sits at the far side would do it behind its cards, where nobody sees it
      const seen = idle.filter((i) => i === 1 || i === n - 1);
      if (this.dozing === null && seen.length) this.dozing = pick(seen), (this.eggs[this.dozing].doze = true);
    } else this.eggs[pick(idle)].feel('fidget', 0.9);
    this.fidget = waited + 5 + Math.random() * 4;
  }
}

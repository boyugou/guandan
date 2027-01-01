// What goes on in the eggs while the cards are played: whom they look at, what they make of it, and how they wait.
// It only moves eyes and shells, and nothing waits for it.

import * as THREE from 'three';
import type { Card } from './card';
import type { Egg } from './eggs';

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

/** Before whom the cards of each are, where each sits, and where one sits oneself: before the picture. */
const FANS: Record<number, THREE.Vector3> = { 1: new THREE.Vector3(18, 2, -14), 2: new THREE.Vector3(0, 2, -16.6), 3: new THREE.Vector3(-18, 2, -14) };
const HEADS = [new THREE.Vector3(0, 9, 34), new THREE.Vector3(25, 4.5, -8), new THREE.Vector3(0, 4.5, -22), new THREE.Vector3(-25, 4.5, -8)];
const pick = <T>(all: readonly T[]) => all[Math.floor(Math.random() * all.length)];

export class Minds {
  private clock = 0;
  /** Since somebody is on move. */
  private since = 0;
  private table: Table = { turn: null, pile: null, short: [], playing: [] };
  private thrown: { card: Card; until: number } | null = null;
  /** What each looks at of its own accord, and until when. */
  private glance = [0, 1, 2, 3].map((i) => ({ at: null as THREE.Vector3 | null, until: 3 + i * 1.3 }));
  private fidget = 0;
  private dozing: number | null = null;
  constructor(private eggs: Egg[]) {}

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
    const mate = (by + 2) % 4;
    if (good) this.eggs[mate].feel('nod', 0.75);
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
    this.eggs.forEach((e, i) => {
      const g = this.glance[i];
      if (turn === null || e.mood === 'away') return void (e.follow = e.mood === 'away' ? null : flying);
      if (this.clock > g.until) {
        if (i === turn) {
          // thinking: to and fro between what lies there and what it holds
          const fan = FANS[i];
          g.at = g.at === fan || !fan ? pile ?? fan ?? null : fan;
          g.until = this.clock + 0.7 + Math.random() * 1.1;
        } else if (g.at) {
          // back to whoever is on move
          g.at = null;
          g.until = this.clock + 2.2 + Math.random() * 4;
        } else {
          const others = [1, 2, 3].filter((k) => k !== i);
          const mate = (i + 2) % 4;
          const near = short.filter((k) => k !== i);
          const to = waited > 9 && Math.random() < 0.35 ? HEADS[turn] : near.length && Math.random() < 0.6 ? HEADS[pick(near)] : Math.random() < 0.4 ? HEADS[mate] : Math.random() < 0.5 ? FANS[i] ?? null : HEADS[pick(others)];
          g.at = playing[i] === false ? HEADS[mate] : to;
          g.until = this.clock + 0.7 + Math.random() * 0.9;
        }
      }
      e.follow = flying ?? g.at;
    });
    // who has to wait long shows it: a little hop now and then, and at last one of them falls asleep
    if (still || turn === null || waited < this.fidget) return;
    const idle = [1, 2, 3].filter((i) => i !== turn && this.eggs[i].mood === 'calm' && this.eggs[i].root.visible);
    if (!idle.length) return;
    if (waited > 32) {
      // the one opposite would do it behind its cards, where nobody sees it
      const seen = idle.filter((i) => i !== 2);
      if (this.dozing === null && seen.length) this.dozing = pick(seen), (this.eggs[this.dozing].doze = true);
    } else this.eggs[pick(idle)].feel('fidget', 0.9);
    this.fidget = waited + 5 + Math.random() * 4;
  }
}

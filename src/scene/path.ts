// The way from the 2 to the ace, laid out when a round is over: thirteen cards, and on them an egg of each side that
// hops as far as its side has come.

import * as THREE from 'three';
import type { Card, Deck } from './card';
import { pose } from './card';
import { TALL } from './eggs';
import { shaded } from './light';

const SIZE = 0.66;
const STEP = 3.9;
/** Where its middle lies. */
const AT = { x: -2.3, z: 5.8 };
const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const Y = new THREE.Vector3(0, 1, 0);
/** Ours is red as everywhere, theirs the green of old enamel. */
export const SIDES = ['#d6452b', '#2f6f66'] as const;

const on = (rank: number) => {
  const d = rank - 6;
  return { x: AT.x + d * STEP, z: AT.z - 1.6 + d * d * 0.045, turn: -d * 0.022 };
};

/** The places that its cards take, and how far round each. */
export const WAY = Array.from({ length: 13 }, (_, rank): [number, number, number] => [on(rank).x, on(rank).z, 4.3]);

class Pawn {
  readonly mesh: THREE.Group;
  private from = new THREE.Vector3();
  private to = new THREE.Vector3();
  private t = 1;
  private seconds = 0.3;
  private arc = 3;
  private squash = 0;
  private size = 0;
  /** 1 while it stands there, 0 once it has to go. */
  shown = 0;
  landed: (() => void) | null = null;

  constructor(private side: 0 | 1) {
    this.mesh = pawn(SIDES[side]);
    this.mesh.visible = false;
  }
  /** Side by side on the lower half of a card, so that its rank is seen. */
  spot(rank: number) {
    const c = on(rank);
    return new THREE.Vector3(c.x + (this.side ? 1.02 : -1.02), 0.12, c.z + 1.25);
  }
  put(rank: number) {
    this.to.copy(this.spot(rank));
    this.from.copy(this.to).setY(9);
    Object.assign(this, { t: 0, seconds: 0.34, arc: 0, shown: 1 });
  }
  hop(rank: number, seconds: number, arc: number) {
    this.from.copy(this.to);
    this.to.copy(this.spot(rank));
    Object.assign(this, { t: 0, seconds, arc });
  }
  get busy() {
    return this.t < 1 || this.squash > 0.01 || Math.abs(this.size - this.shown) > 0.01;
  }
  step(dt: number) {
    this.size += (this.shown - this.size) * (1 - Math.exp(-dt * 14));
    this.mesh.visible = this.size > 0.03;
    if (!this.mesh.visible) return;
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.seconds);
      this.mesh.position.lerpVectors(this.from, this.to, this.arc ? this.t : this.t * this.t);
      this.mesh.position.y += this.arc * 4 * this.t * (1 - this.t);
      this.mesh.rotation.z = this.arc ? -Math.sign(this.to.x - this.from.x) * Math.sin(Math.PI * this.t) * 0.22 : 0;
      if (this.t >= 1) {
        this.squash = 1;
        this.landed?.();
      }
    }
    this.squash *= Math.exp(-dt * 10);
    const q = 1 - 0.26 * this.squash;
    this.mesh.scale.set(1 / Math.sqrt(q), q, 1 / Math.sqrt(q)).multiplyScalar(0.4 * this.size);
  }
}

/** An egg as simple as a pawn. */
function pawn(color: string): THREE.Group {
  const points = Array.from({ length: 25 }, (_, i) => {
    const y = -Math.cos((i / 24) * Math.PI);
    return new THREE.Vector2(Math.max(0.0001, Math.sin((i / 24) * Math.PI) * 2.2 * (1 - 0.14 * y)), ((y + 1) * TALL) / 2);
  });
  const shell = new THREE.Mesh(new THREE.LatheGeometry(points, 32), shaded(new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.2 })));
  shell.castShadow = true;
  const black = shaded(new THREE.MeshStandardMaterial({ color: 0x0c0a09, roughness: 0.12 }));
  const eyes = [-0.72, 0.72].map((x) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 10), black);
    eye.position.set(x, 3.5, 1.92);
    eye.scale.set(0.85, 1.15, 0.5);
    return eye;
  });
  return new THREE.Group().add(shell, ...eyes);
}

/** Seconds from one card to the next. */
export const HOP = 0.3;

export class Path {
  readonly group = new THREE.Group();
  private cards: Card[] = [];
  private pawns = [new Pawn(0), new Pawn(1)];

  constructor() {
    this.group.add(...this.pawns.map((p) => p.mesh));
  }
  /** `far` is the highest rank that anybody has reached: what lies beyond is still in the shade. */
  /** They come from `from`, once what was swept up has got there. */
  lay(deck: Deck, far: number, still: boolean, from: readonly [number, number]) {
    this.clear();
    for (let r = 0; r < 13; r++) {
      const c = on(r);
      const to = pose(c.x, 0.08 + r * 0.004, c.z, new THREE.Quaternion().setFromAxisAngle(Y, c.turn).multiply(FLAT), SIZE);
      // black and red by turns, and the ace of hearts at the end
      const card = deck.add(r * 4 + (r % 2 ? 0 : 1), still ? to : pose(from[0], 2.6 + (12 - r) * 0.06, from[1], new THREE.Quaternion().setFromAxisAngle(Y, 2).multiply(FLAT), SIZE));
      if (!still) card.fly(to, { seconds: 0.5, wait: 0.25 + r * 0.045, arc: 4 });
      card.dimTo = r > far ? 1.15 : 0;
      card.warm = r === 12 ? 1 : 0;
      this.cards.push(card);
    }
  }
  stand(levels: readonly [number, number]) {
    this.pawns.forEach((p, i) => p.put(levels[i]));
  }
  /** One hop of a side, `landed` when it is there. */
  hop(side: 0 | 1, rank: number, seconds: number, arc: number, landed: () => void) {
    const p = this.pawns[side];
    p.landed = () => {
      p.landed = null;
      const c = this.cards[rank];
      if (c) {
        c.dimTo = 0;
        // the card feels it
        if (!c.flight) c.fly(pose(c.goal.at.x, c.goal.at.y, c.goal.at.z, c.goal.turn.clone(), c.goal.size), { seconds: 0.2, arc: 0.03 });
      }
      landed();
    };
    p.hop(rank, seconds, arc);
  }
  clear() {
    for (const c of this.cards) c.fade = Math.min(c.fade, 0.3);
    this.cards = [];
    for (const p of this.pawns) (p.shown = 0), (p.landed = null);
  }
  get busy() {
    return this.pawns.some((p) => p.mesh.visible && p.busy);
  }
  step(dt: number) {
    for (const p of this.pawns) p.step(dt);
  }
}

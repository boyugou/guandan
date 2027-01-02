// The players: eggs. They rock, look at the cards and at one another, hop and sulk.

import * as THREE from 'three';
import { shaded } from './light';
import { bow } from './seating';
import type { Workshop } from './workshop';

export type Mood = 'calm' | 'think' | 'glad' | 'sad' | 'away';
/** What passes: a start, wide eyes, a bow, a nod, a grudge, impatience. */
export type Feeling = 'startled' | 'wide' | 'glad' | 'bow' | 'nod' | 'sour' | 'fidget';
export const TALL = 5.7;

/** How far a head may be from where its shadow was drawn, in cm. */
const STALE = 0.03;
const TOP = new THREE.Vector3(), SIDE = new THREE.Vector3();
const ease = (now: number, to: number, dt: number, speed: number) => now + (to - now) * (1 - Math.exp(-dt * speed));

export class Egg {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  /** Tassels and the like: each hangs from a point of its own, or stands on a spring. */
  private loose: { hinge: THREE.Group; x: number; z: number; vx: number; vz: number; quick: number }[] = [];
  private eyes: { mesh: THREE.Object3D; at: THREE.Vector3; size: THREE.Vector3 }[] = [];
  private cracks: THREE.Object3D | null = null;
  private stand: THREE.Object3D[] = [];
  private shell: THREE.Mesh | null = null;
  private fate: 'gold' | 'cracked' | null = null;
  /** What it is to wear. What it wears may be behind, until everything has been fetched. */
  look = '';
  /** With hat and cup. */
  tall = TALL;
  mood: Mood = 'calm';
  /** Somebody speaks with its voice. */
  speaking = false;
  private chat = 0;
  /** Where it looks, in the world. */
  readonly eyesOn = new THREE.Vector3(0, 0, 0);
  /** Something in the air that it looks at instead, as long as that lasts. */
  follow: THREE.Vector3 | null = null;
  /** How much hangs on its cards: it sits up, and trembles now and then. */
  nerve = 0;
  private tight = 0;
  /** How far it may lean forwards before it is in the cards that it holds. */
  most = 0.35;
  private yaw = 0;
  private glance = 0;
  /** Its eyes are on their way to something else, or it fidgets: seen well enough at the middle rate. */
  turning = false;
  private lean = 0;
  private roll = 0;
  private up = 0;
  private speed = 0;
  private squash = 0;
  private jolt = 0;
  private blink = 2;
  private seed = Math.random() * 100;
  private home = 0;
  private gold: THREE.MeshStandardMaterial | null = null;
  private way: { from: THREE.Vector3; to: THREE.Vector3; aside: readonly [number, number]; t: number } | null = null;
  private felt: { what: Feeling; left: number; of: number } | null = null;
  /** Its eyes fall shut, its head sinks, and up it comes again. */
  doze = false;
  private sleep = 0;
  /** Seconds for which it has been glad: it rolls and hops for a while, and then only sways. */
  private since = 0;
  private joy = 0;
  /** Where its head was when the shadows were drawn. */
  private readonly head = { top: new THREE.Vector3(NaN), side: new THREE.Vector3(), loose: 0 };
  private pitch = 0;

  /** `changed` is called when something new has been put on. */
  constructor(private workshop: Workshop, private changed: () => void) {
    this.root.add(this.body);
  }

  /** Puts on another look: at once if everything is there, and otherwise as soon as it is. */
  wear(look: string) {
    if (look === this.look) return;
    this.look = look;
    if (this.workshop.has(look)) this.put(look);
    else this.workshop.fetch(look).then(() => look === this.look && this.put(look));
  }
  private put(look: string) {
    const { body, base, shell, cracks, eyes } = this.workshop.dress(look);
    this.shell?.geometry.dispose();
    this.body.clear();
    for (const c of [...this.root.children]) if (c !== this.body) this.root.remove(c);
    this.shell = shell;
    this.cracks = cracks;
    this.eyes = eyes.map((mesh) => ({ mesh, at: mesh.position.clone(), size: mesh.scale.clone() }));
    const all = new THREE.Group().add(shell, ...eyes, ...body.filter((t) => !t.userData.at));
    const hinges = new Map<string, THREE.Group>();
    for (const t of body) {
      const { at, part } = t.userData as { at?: [number, number, number]; part: string };
      if (!at) continue;
      // what is of several materials comes in several pieces
      const name = part + at.join();
      let hinge = hinges.get(name);
      if (!hinge) hinges.set(name, (hinge = new THREE.Group())), hinge.position.set(...at), all.add(hinge);
      t.position.sub(hinge.position);
      hinge.add(t);
    }
    this.loose = [...hinges.values()].map((hinge, i) => ({ hinge, x: 0, z: 0, vx: 0, vz: 0, quick: 8 + ((i * 1.7) % 3) }));
    this.tall = new THREE.Box3().setFromObject(all).max.y;
    this.body.add(all, cracks);
    if (base.length) this.root.add(...base);
    for (const o of base) o.userData = { ...o.userData, low: o.position.y };
    this.stand = base;
    this.end(this.fate);
    this.changed();
  }

  /** `home` is where it faces when nothing happens: the middle of the table, if nothing else is said. */
  sit(x: number, z: number, size: number, home = Math.atan2(-x, -z + 4)) {
    this.way = null;
    this.root.position.set(x, 0, z);
    this.root.scale.setScalar(size);
    this.home = home;
    if (!this.yaw) this.yaw = this.home;
  }
  /** Comes down from above. */
  drop(high: number) {
    this.up = high;
    this.speed = 0;
  }
  /** Hops over the table to another seat, in a bow where somebody else would be in the way. */
  go(x: number, z: number, home: number, aside: readonly [number, number] = [0, 0]) {
    this.way = { from: this.root.position.clone(), to: new THREE.Vector3(x, 0, z), aside, t: 0 };
    this.home = home;
  }
  hop(strength = 1) {
    if (this.up <= 0.01) this.speed = 26 * strength;
  }
  /** It goes somewhere, or something has happened to it. */
  get busy() {
    // impatience is no news: a wait would be drawn in full, and never count as one in which nobody is there
    return !!this.way || (!!this.felt && this.felt.what !== 'fidget') || this.jolt > 0.05 || (this.mood !== 'glad' && this.hops);
  }
  /** In the air, or just down again. */
  get hops() {
    return this.up > 0 || this.squash > 0.03;
  }
  /** It rolls for joy: seen at every picture of the screen, or it stutters. */
  get merry() {
    return this.joy > 0.05;
  }
  /** There is something new to be glad about. */
  cheer() {
    this.since = 0;
  }
  /**
   * Whether its head has gone so far since the shadows were drawn that a hat would lie in the shadow it threw a moment ago:
   * that flickers, dark in one picture and light in the next. Asked once for each picture; `drawn` when they are drawn anyway.
   */
  outran(drawn: boolean) {
    const { head, root, body } = this;
    if (!root.visible) return false;
    body.updateMatrix();
    TOP.set(0, this.tall, 0).applyMatrix4(body.matrix).multiplyScalar(root.scale.x).add(root.position);
    SIDE.set(5, this.tall * 0.75, 0).applyMatrix4(body.matrix).multiplyScalar(root.scale.x).add(root.position);
    const loose = this.loose.reduce((n, l) => n + l.x + l.z, 0);
    const far = !(Math.max(TOP.distanceTo(head.top), SIDE.distanceTo(head.side), Math.abs(loose - head.loose) * 3) < STALE);
    if (far || drawn) head.top.copy(TOP), head.side.copy(SIDE), (head.loose = loose);
    return far;
  }
  /** For a moment, over the mood it is in. */
  feel(what: Feeling, seconds: number) {
    if (this.mood !== 'away') this.felt = { what, left: seconds, of: seconds };
    if (what === 'startled') this.jolt = 1.3;
  }
  shake(strength = 1) {
    this.jolt = strength;
  }
  /** The winner turns to gold, the loser cracks. */
  end(how: 'gold' | 'cracked' | null) {
    this.fate = how;
    const s = this.shell;
    if (!s) return;
    if (this.cracks) this.cracks.visible = how === 'cracked';
    s.userData.own ??= s.material;
    if (how === 'gold') s.material = this.gold ??= shaded(new THREE.MeshStandardMaterial({ color: '#ffda95', metalness: 1, roughness: 0.22, vertexColors: true }));
    else s.material = s.userData.own;
  }

  /** Loose things stay behind when the egg moves, and then swing out. Nothing but the egg moves them. */
  private swing(dt: number) {
    const { x, z } = this.body.rotation, turn = this.yaw - this.was.yaw, rise = (this.up - this.was.up) / Math.max(dt, 1e-3);
    const pull = THREE.MathUtils.clamp((rise - this.was.rise) * 0.05, -2, 2);
    this.was = { yaw: this.yaw, up: this.up, rise };
    for (const l of this.loose) {
      const side = Math.sign(l.hinge.position.x) || 1;
      l.vz += side * pull - turn * 2.5;
      l.vx -= pull * 0.5;
      // in short steps, or a slow machine would throw them about
      for (let left = Math.min(dt, 0.1); left > 0; left -= 0.016) {
        const d = Math.min(left, 0.016);
        l.vx += (-(l.x + x * 0.8) * l.quick * l.quick - l.vx * 3) * d;
        l.vz += (-(l.z + z * 0.8) * l.quick * l.quick - l.vz * 3) * d;
        l.x = THREE.MathUtils.clamp(l.x + l.vx * d, -0.5, 0.25);
        l.z = THREE.MathUtils.clamp(l.z + l.vz * d, -0.5, 0.5);
        // what hangs beside the head lies against the shell, and does not swing into it
        if (Math.abs(l.hinge.position.x) > 1.5 && l.z * side < 0) (l.z = 0), (l.vz *= -0.3);
      }
      l.hinge.rotation.set(l.x, 0, l.z);
    }
  }
  private was = { yaw: 0, up: 0, rise: 0 };

  /**
   * Leans forwards and aside. For one who looks to the side, aside is forwards on the table: whoever has cards right before
   * the face falls asleep no further over than its hat has room.
   */
  private tilt(lean: number, yaw: number, roll: number) {
    const on = Math.sin(yaw), near = this.most < 0.35 && roll * on > 0;
    const room = near ? Math.max(0.1, (this.most + 0.1 - lean * Math.cos(yaw)) / Math.abs(on)) : Infinity;
    this.body.rotation.set(Math.min(this.most, lean), yaw, THREE.MathUtils.clamp(roll, -room, room), 'YXZ');
  }

  step(dt: number, t: number) {
    const s = this.seed + t;
    if (this.felt && (this.felt.left -= dt) <= 0) this.felt = null;
    const felt = this.felt?.what;
    /** How far it is through it, 0 to 1. */
    const part = this.felt ? 1 - this.felt.left / this.felt.of : 0;
    const mood = felt === 'glad' ? 'glad' : felt ? 'calm' : this.mood;
    this.since = mood === 'glad' ? this.since + dt : 0;
    this.joy = ease(this.joy, mood === 'glad' && this.since < 7 ? 1 : 0, dt, mood === 'glad' ? (this.since < 7 ? 18 : 1.5) : 18);
    this.sleep = ease(this.sleep, this.doze ? 1 : 0, dt, this.doze ? 0.7 : 9);
    const at = this.root.position;
    const on = this.follow ?? this.eyesOn;
    const to = Math.atan2(on.x - at.x, on.z - at.z);
    const off = Math.atan2(Math.sin(to - this.home), Math.cos(to - this.home));
    this.yaw = ease(this.yaw, this.home + THREE.MathUtils.clamp(off, -1, 1) * 0.72 + Math.sin(s * 0.37) * 0.05, dt, 4.5);
    this.turning = Math.abs(THREE.MathUtils.clamp(off, -0.9, 0.9) - this.glance) > 0.06 || felt === 'fidget';
    this.glance = ease(this.glance, THREE.MathUtils.clamp(off, -0.9, 0.9), dt, 9);
    this.tight = ease(this.tight, mood === 'away' || mood === 'sad' ? 0 : this.nerve, dt, 3);
    const lean = felt === 'startled' ? -0.3 : felt === 'nod' ? 0.05 + 0.24 * Math.max(0, Math.sin(part * 4 * Math.PI)) : felt === 'sour' ? 0.12 : mood === 'think' ? 0.17 + Math.sin(s * 2.1) * 0.035 : mood === 'sad' ? 0.3 : mood === 'away' ? -0.12 : Math.sin(s * 0.8) * 0.018;
    const roll = felt === 'sour' ? 0.13 : felt === 'fidget' ? Math.sin(part * 4 * Math.PI) * 0.15 : mood === 'think' ? Math.sin(s * 2.7) * 0.085 : mood === 'glad' ? Math.sin(s * 9) * 0.16 * this.joy + Math.sin(s * 1.9) * 0.05 * (1 - this.joy) : mood === 'sad' ? 0.1 + Math.sin(s * 0.9) * 0.03 : mood === 'away' ? 0.42 : Math.sin(s * 0.57) * 0.03;
    this.lean = ease(this.lean, Math.min(this.most, felt === 'bow' ? 0.35 : lean + this.tight * 0.09 + this.sleep * (0.24 + Math.sin(s * 1.1) * 0.06)), dt, felt === 'nod' ? 16 : 6);
    this.roll = ease(this.roll, roll + this.sleep * 0.1, dt, mood === 'glad' || felt === 'fidget' ? 18 : 6);
    // up to what is in the air, down to what lies there
    const far = Math.hypot(on.x - at.x, on.z - at.z);
    this.pitch = ease(this.pitch, THREE.MathUtils.clamp((on.y - 4.5) / Math.max(6, far), -0.4, 0.5), dt, 9);
    this.jolt = ease(this.jolt, 0, dt, 5);
    if (mood === 'glad' && this.since < 7 && this.up <= 0 && Math.sin(s * 3.1) > 0.93) this.hop(0.8);
    if (this.way) {
      const w = this.way;
      w.t = Math.min(1, w.t + dt / 0.85);
      this.root.position.lerpVectors(w.from, w.to, w.t);
      this.root.position.x += w.aside[0] * bow(w.t), this.root.position.z += w.aside[1] * bow(w.t);
      if (w.t < 0.8) this.hop(0.85);
      if (w.t >= 1) this.way = null;
    }
    // up and down, and it gives a little when it lands
    // (standing is not falling: between two pictures that are far apart it would come down hard)
    if (this.up > 0 || this.speed > 0) {
      this.speed -= 130 * dt;
      // as high at every frame rate
      this.up += (this.speed + 65 * dt) * dt;
    }
    if (this.up <= 0) {
      if (this.speed < -9) this.squash = Math.min(1, -this.speed / 40);
      this.up = 0;
      this.speed = 0;
    }
    this.squash = ease(this.squash, 0, dt, 11);
    const shiver = this.tight * Math.max(0, Math.sin(s * 1.27) - 0.45) * Math.sin(s * 31) * 0.045;
    this.chat = ease(this.chat, this.speaking ? 1 : 0, dt, 9);
    const q = 1 - this.squash * 0.11 + this.chat * (Math.sin(s * 17) * 0.022 + Math.sin(s * 27.3) * 0.016);
    this.body.position.y = this.up;
    // what it stands in stays where it is when it hops, but goes along to another seat
    for (const o of this.stand) o.position.y = o.userData.low + (this.way ? this.up : Math.max(0, Math.min(this.up, o.position.y - o.userData.low)));
    this.tilt(this.lean, this.yaw, this.roll + shiver + Math.sin(t * 41) * 0.07 * this.jolt + Math.sin(s * 6.1) * 0.05 * this.chat);
    this.body.scale.set(1 / Math.sqrt(q), q, 1 / Math.sqrt(q));
    if (this.loose.length) this.swing(dt);
    this.blink -= dt;
    if (this.blink < -0.13) this.blink = 1.6 + Math.random() * 4;
    const open = felt === 'startled' ? 1.45 : felt === 'wide' ? 1.25 : felt === 'bow' ? 0.3 : felt === 'sour' ? 0.45 : mood === 'away' ? 0.1 : this.blink < 0 ? 0.08 : mood === 'sad' ? 0.62 : mood === 'glad' ? 0.34 : 1 + this.tight * 0.16;
    for (const e of this.eyes) {
      e.mesh.position.set(e.at.x + this.glance * 0.2, e.at.y + this.pitch * 0.32, e.at.z - Math.abs(this.glance) * 0.05);
      e.mesh.scale.set(e.size.x, e.size.y * open * (1 - 0.93 * Math.min(1, this.sleep * 1.15)), e.size.z);
    }
  }
}

// The players: eggs. They rock, look at the cards and at one another, hop and sulk.

import * as THREE from 'three';
import { shaded } from './light';

export type Mood = 'calm' | 'think' | 'glad' | 'sad' | 'away';
/** What passes: a start, wide eyes. */
export type Feeling = 'startled' | 'wide' | 'glad';
export const TALL = 5.7;

/** A plain egg, where there is none from the workshop. */
export function plainEgg(color: THREE.ColorRepresentation): THREE.Group {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI;
    const y = -Math.cos(a);
    pts.push(new THREE.Vector2(Math.max(0.0001, Math.sin(a) * 2.2 * (1 - 0.14 * y)), (y * TALL) / 2 + TALL / 2));
  }
  const g = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.LatheGeometry(pts, 48), new THREE.MeshStandardMaterial({ color, roughness: 0.45 }));
  shell.name = 'shell';
  g.add(shell);
  for (const [name, x] of [['eyeL', -0.72], ['eyeR', 0.72]] as const) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.25, 20, 16), new THREE.MeshStandardMaterial({ color: 0x0c0a09, roughness: 0.12 }));
    eye.name = name;
    eye.position.set(x, 3.5, 1.92);
    eye.scale.set(0.85, 1.15, 0.5);
    g.add(eye);
  }
  return g;
}

const ease = (now: number, to: number, dt: number, speed: number) => now + (to - now) * (1 - Math.exp(-dt * speed));

export class Egg {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private eyes: { mesh: THREE.Object3D; at: THREE.Vector3; size: THREE.Vector3 }[] = [];
  private cracks: THREE.Object3D | null = null;
  private shells: THREE.Mesh[] = [];
  face = -1;
  /** With hat and cup. */
  tall = TALL;
  mood: Mood = 'calm';
  /** Where it looks, in the world. */
  readonly eyesOn = new THREE.Vector3(0, 0, 0);
  private yaw = 0;
  private glance = 0;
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
  private way: { from: THREE.Vector3; to: THREE.Vector3; t: number } | null = null;
  private felt: { what: Feeling; left: number } | null = null;

  constructor(private workshop: THREE.Object3D | null) {
    this.root.add(this.body);
  }

  /** Becomes another character. */
  wear(face: number) {
    if (face === this.face) return;
    this.face = face;
    this.body.clear();
    for (const c of [...this.root.children]) if (c !== this.body) this.root.remove(c);
    const model = this.workshop?.getObjectByName(`egg${face}`)?.clone() ?? plainEgg(['#7d4a26', '#9fc0b4', '#d9c9a5', '#b3261c', '#efe9dc', '#c08a5b', '#33261d', '#dfe6ee'][face]);
    model.position.set(0, 0, 0);
    this.eyes = [];
    this.shells = [];
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = m.receiveShadow = true;
        if (!Array.isArray(m.material) && !(m.material as THREE.Material).userData.shaded) {
          shaded(m.material as THREE.Material);
          (m.material as THREE.Material).userData.shaded = true;
        }
      }
      if (/(^|_)eye[LR]/.test(o.name)) this.eyes.push({ mesh: o, at: o.position.clone(), size: o.scale.clone() });
      if (/(^|_)shell/.test(o.name) && m.isMesh) this.shells.push(m);
    });
    const cup = model.children.find((c) => /(^|_)cup/.test(c.name));
    if (cup) {
      model.remove(cup);
      this.root.add(cup);
    }
    this.body.add(model);
    this.tall = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y / this.root.scale.y;
    this.cracks = this.workshop?.getObjectByName('cracks')?.clone() ?? null;
    if (this.cracks) {
      this.cracks.visible = false;
      this.cracks.position.set(0, 0, 0);
      this.body.add(this.cracks);
    }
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
  /** Hops over the table to another seat. */
  go(x: number, z: number, home: number) {
    this.way = { from: this.root.position.clone(), to: new THREE.Vector3(x, 0, z), t: 0 };
    this.home = home;
  }
  hop(strength = 1) {
    if (this.up <= 0.01) this.speed = 26 * strength;
  }
  /** For a moment, over the mood it is in. */
  feel(what: Feeling, seconds: number) {
    if (this.mood !== 'away') this.felt = { what, left: seconds };
    if (what === 'startled') this.jolt = 1.3;
  }
  shake(strength = 1) {
    this.jolt = strength;
  }
  /** The winner turns to gold, the loser cracks. */
  end(how: 'gold' | 'cracked' | null) {
    if (this.cracks) this.cracks.visible = how === 'cracked';
    for (const s of this.shells) {
      s.userData.own ??= s.material;
      if (how === 'gold') {
        this.gold ??= shaded(new THREE.MeshStandardMaterial({ color: '#ffda95', metalness: 1, roughness: 0.22 }));
        s.material = this.gold;
      } else s.material = s.userData.own;
    }
  }

  step(dt: number, t: number) {
    const s = this.seed + t;
    if (this.felt && (this.felt.left -= dt) <= 0) this.felt = null;
    const felt = this.felt?.what;
    const mood = felt === 'glad' ? 'glad' : felt ? 'calm' : this.mood;
    const at = this.root.position;
    const to = Math.atan2(this.eyesOn.x - at.x, this.eyesOn.z - at.z);
    const off = Math.atan2(Math.sin(to - this.home), Math.cos(to - this.home));
    this.yaw = ease(this.yaw, this.home + THREE.MathUtils.clamp(off, -1, 1) * 0.72 + Math.sin(s * 0.37) * 0.05, dt, 4.5);
    this.glance = ease(this.glance, THREE.MathUtils.clamp(off, -0.9, 0.9), dt, 9);
    const lean = felt === 'startled' ? -0.3 : mood === 'think' ? 0.17 + Math.sin(s * 2.1) * 0.035 : mood === 'sad' ? 0.3 : mood === 'away' ? -0.12 : Math.sin(s * 0.8) * 0.018;
    const roll = mood === 'think' ? Math.sin(s * 2.7) * 0.085 : mood === 'glad' ? Math.sin(s * 9) * 0.16 : mood === 'sad' ? 0.1 + Math.sin(s * 0.9) * 0.03 : mood === 'away' ? 0.42 : Math.sin(s * 0.57) * 0.03;
    this.lean = ease(this.lean, lean, dt, 6);
    this.roll = ease(this.roll, roll, dt, mood === 'glad' ? 18 : 6);
    this.jolt = ease(this.jolt, 0, dt, 5);
    if (mood === 'glad' && this.up <= 0 && Math.sin(s * 3.1) > 0.93) this.hop(0.8);
    if (this.way) {
      const w = this.way;
      w.t = Math.min(1, w.t + dt / 0.85);
      this.root.position.lerpVectors(w.from, w.to, w.t);
      if (w.t < 0.8) this.hop(0.85);
      if (w.t >= 1) this.way = null;
    }
    // up and down, and it gives a little when it lands
    this.speed -= 130 * dt;
    this.up += this.speed * dt;
    if (this.up <= 0) {
      if (this.speed < -9) this.squash = Math.min(1, -this.speed / 40);
      this.up = 0;
      this.speed = 0;
    }
    this.squash = ease(this.squash, 0, dt, 11);
    const q = 1 - this.squash * 0.11;
    this.body.position.y = this.up;
    this.body.rotation.set(this.lean, this.yaw, this.roll + Math.sin(t * 41) * 0.07 * this.jolt, 'YXZ');
    this.body.scale.set(1 / Math.sqrt(q), q, 1 / Math.sqrt(q));
    this.blink -= dt;
    if (this.blink < -0.13) this.blink = 1.6 + Math.random() * 4;
    const open = felt === 'startled' ? 1.45 : felt === 'wide' ? 1.25 : mood === 'away' ? 0.1 : this.blink < 0 ? 0.08 : mood === 'sad' ? 0.62 : mood === 'glad' ? 0.34 : 1;
    for (const e of this.eyes) {
      e.mesh.position.set(e.at.x + this.glance * 0.2, e.at.y + (mood === 'think' ? -0.1 : 0), e.at.z - Math.abs(this.glance) * 0.05);
      e.mesh.scale.set(e.size.x, e.size.y * open, e.size.z);
    }
  }
}

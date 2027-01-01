// The players: eggs. They rock, look at the cards and at one another, hop and sulk.

import * as THREE from 'three';
import { shaded } from './light';
import type { Workshop } from './workshop';

export type Mood = 'calm' | 'think' | 'glad' | 'sad' | 'away';
export const TALL = 5.7;

const ease = (now: number, to: number, dt: number, speed: number) => now + (to - now) * (1 - Math.exp(-dt * speed));

export class Egg {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private eyes: { mesh: THREE.Object3D; at: THREE.Vector3; size: THREE.Vector3 }[] = [];
  private cracks: THREE.Object3D | null = null;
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
    const all = new THREE.Group().add(shell, ...eyes, ...body);
    this.tall = new THREE.Box3().setFromObject(all).max.y;
    this.body.add(all, cracks);
    if (base.length) this.root.add(...base);
    this.end(this.fate);
    this.changed();
  }

  /** `home` is where it faces when nothing happens: the middle of the table, if nothing else is said. */
  sit(x: number, z: number, size: number, home = Math.atan2(-x, -z + 4)) {
    this.root.position.set(x, 0, z);
    this.root.scale.setScalar(size);
    this.home = home;
    if (!this.yaw) this.yaw = this.home;
  }
  hop(strength = 1) {
    if (this.up <= 0.01) this.speed = 26 * strength;
  }
  get hops() {
    return this.up > 0 || this.squash > 0.03 || this.jolt > 0.05;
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

  step(dt: number, t: number) {
    const s = this.seed + t;
    const { mood } = this;
    const at = this.root.position;
    const to = Math.atan2(this.eyesOn.x - at.x, this.eyesOn.z - at.z);
    const off = Math.atan2(Math.sin(to - this.home), Math.cos(to - this.home));
    this.yaw = ease(this.yaw, this.home + THREE.MathUtils.clamp(off, -1, 1) * 0.72 + Math.sin(s * 0.37) * 0.05, dt, 4.5);
    this.glance = ease(this.glance, THREE.MathUtils.clamp(off, -0.9, 0.9), dt, 9);
    const lean = mood === 'think' ? 0.17 + Math.sin(s * 2.1) * 0.035 : mood === 'sad' ? 0.3 : mood === 'away' ? -0.12 : Math.sin(s * 0.8) * 0.018;
    const roll = mood === 'think' ? Math.sin(s * 2.7) * 0.085 : mood === 'glad' ? Math.sin(s * 9) * 0.16 : mood === 'sad' ? 0.1 + Math.sin(s * 0.9) * 0.03 : mood === 'away' ? 0.42 : Math.sin(s * 0.57) * 0.03;
    this.lean = ease(this.lean, lean, dt, 6);
    this.roll = ease(this.roll, roll, dt, mood === 'glad' ? 18 : 6);
    this.jolt = ease(this.jolt, 0, dt, 5);
    if (mood === 'glad' && this.up <= 0 && Math.sin(s * 3.1) > 0.93) this.hop(0.8);
    // up and down, and it gives a little when it lands
    this.speed -= 130 * dt;
    // as high at every frame rate
    this.up += (this.speed + 65 * dt) * dt;
    if (this.up <= 0) {
      if (this.speed < -9) this.squash = Math.min(1, -this.speed / 40);
      this.up = 0;
      this.speed = 0;
    }
    this.squash = ease(this.squash, 0, dt, 11);
    this.chat = ease(this.chat, this.speaking ? 1 : 0, dt, 9);
    const q = 1 - this.squash * 0.11 + this.chat * (Math.sin(s * 17) * 0.022 + Math.sin(s * 27.3) * 0.016);
    this.body.position.y = this.up;
    this.body.rotation.set(this.lean, this.yaw, this.roll + Math.sin(t * 41) * 0.07 * this.jolt + Math.sin(s * 6.1) * 0.05 * this.chat, 'YXZ');
    this.body.scale.set(1 / Math.sqrt(q), q, 1 / Math.sqrt(q));
    this.blink -= dt;
    if (this.blink < -0.13) this.blink = 1.6 + Math.random() * 4;
    const open = mood === 'away' ? 0.1 : this.blink < 0 ? 0.08 : mood === 'sad' ? 0.62 : mood === 'glad' ? 0.34 : 1;
    for (const e of this.eyes) {
      e.mesh.position.set(e.at.x + this.glance * 0.2, e.at.y + (mood === 'think' ? -0.1 : 0), e.at.z - Math.abs(this.glance) * 0.05);
      e.mesh.scale.set(e.size.x, e.size.y * open, e.size.z);
    }
  }
}

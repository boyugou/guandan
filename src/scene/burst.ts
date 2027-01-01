// What a bomb throws up: bits of shell, and a ring of dust that runs over the table.

import * as THREE from 'three';
import { shaded } from './light';

const MOST = 130;
/** What flies: bits of shell, gold leaf, petals, paper for a feast. */
const INKS = {
  shell: ['#fff3dc', '#fff3dc', '#f4e3c0', '#c8321f', '#c8321f', '#eba62b'],
  gold: ['#ffcf4a', '#ffdf85', '#f2a81d', '#fff0c0'],
  feast: ['#d6301f', '#ffcf4a', '#fff0d0', '#ff8a5c', '#f2a81d'],
  petal: ['#ff9f9a', '#ffc9c2', '#ffe6df', '#f0635c'],
};
export type Bits = keyof typeof INKS;

const INK = new THREE.Color();

export class Burst {
  readonly group = new THREE.Group();
  private bits: THREE.InstancedMesh;
  readonly ring: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private all: { at: THREE.Vector3; speed: THREE.Vector3; turn: THREE.Euler; spin: THREE.Vector3; size: number; life: number; /** how much the air holds it */ drag: number }[] = [];
  private next = 0;
  busy = false;

  constructor() {
    // a piece of an egg: bent, with an edge as it breaks
    const g = new THREE.SphereGeometry(1.6, 5, 4, 0, 0.62, 1.1, 0.55);
    g.translate(0, -0.6, -1.25);
    this.bits = new THREE.InstancedMesh(g, shaded(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.5 })), MOST);
    this.bits.castShadow = true;
    this.bits.frustumCulled = false;
    const none = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MOST; i++) {
      this.bits.setMatrixAt(i, none);
      this.bits.setColorAt(i, new THREE.Color(INKS.shell[i % INKS.shell.length]));
      this.all.push({ at: new THREE.Vector3(), speed: new THREE.Vector3(), turn: new THREE.Euler(), spin: new THREE.Vector3(), size: 0, life: 0, drag: 0 });
    }
    this.ring = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { t: { value: 1 } },
        vertexShader: 'varying vec2 v; void main() { v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: /* glsl */ `
          varying vec2 v; uniform float t;
          float n(vec2 p) { return fract(sin(dot(floor(p), vec2(41.3, 289.1))) * 43758.5); }
          float soft(vec2 p) { vec2 f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(n(p), n(p + vec2(1, 0)), f.x), mix(n(p + vec2(0, 1)), n(p + 1.), f.x), f.y); }
          void main() {
            float r = length(v), a = atan(v.y, v.x);
            float w = .5 * soft(vec2(a * 5., 3.)) + .5 * soft(vec2(a * 11., r * 9. - t * 4.));
            float front = smoothstep(1., .9, r) * smoothstep(.45 + .3 * t, .96, r + .12 * (w - .5));
            gl_FragColor = vec4(vec3(1., .88, .68), front * w * .8 * (1. - t) * (1. - t));
          }`,
      }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.5;
    this.ring.visible = false;
    this.group.add(this.bits, this.ring);
  }

  at(x: number, z: number, strength: number, what: Bits = 'shell') {
    this.ring.position.set(x, 0.5, z);
    this.ring.userData.size = 15 + strength * 9;
    this.ring.material.uniforms.t.value = 0;
    this.ring.visible = true;
    const n = Math.round(Math.min(MOST, 14 + strength * 24));
    this.puff(x, z, n, what, strength);
  }
  /** Bits without the ring. */
  puff(x: number, z: number, n: number, what: Bits, strength = 0.3) {
    for (let i = 0; i < n; i++) {
      const k = this.next++ % MOST;
      const p = this.all[k];
      this.bits.setColorAt(k, INK.set(INKS[what][k % INKS[what].length]));
      const a = Math.random() * Math.PI * 2;
      const v = (16 + Math.random() * 34) * (0.7 + strength * 0.35);
      p.at.set(x + Math.cos(a) * (3 + Math.random() * 5), 0.4, z + Math.sin(a) * (2 + Math.random() * 3));
      p.speed.set(Math.cos(a) * v * 0.7, 22 + Math.random() * 46 * Math.min(1.5, 0.6 + strength * 0.4), Math.sin(a) * v * 0.6);
      p.turn.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      p.spin.set((Math.random() - 0.5) * 22, (Math.random() - 0.5) * 22, (Math.random() - 0.5) * 22);
      p.size = 0.32 + Math.random() * 0.55;
      p.life = 1.5 + Math.random() * 1.1;
      p.drag = what === 'petal' ? 2.6 : what === 'gold' ? 1.2 : 0;
    }
    this.bits.instanceColor!.needsUpdate = true;
  }

  /** What still flies is gone soon. */
  hush() {
    for (const p of this.all) p.life = Math.min(p.life, 0.4);
  }
  /** Paper that comes down slowly, over everybody. */
  rain(n: number) {
    for (let i = 0; i < n; i++) {
      const k = this.next++ % MOST;
      const p = this.all[k];
      this.bits.setColorAt(k, INK.set(INKS.feast[k % INKS.feast.length]));
      p.at.set((Math.random() - 0.5) * 46, 24 + Math.random() * 6, -16 + Math.random() * 30);
      p.speed.set((Math.random() - 0.5) * 14, -4, (Math.random() - 0.5) * 8);
      p.turn.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      p.spin.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 12);
      p.size = 0.5 + Math.random() * 0.5;
      p.life = 4.5;
      p.drag = 9;
    }
    this.bits.instanceColor!.needsUpdate = true;
  }

  private M = new THREE.Matrix4();
  private Q = new THREE.Quaternion();
  private S = new THREE.Vector3();
  step(dt: number) {
    const u = this.ring.material.uniforms.t;
    if (this.ring.visible) {
      u.value = Math.min(1, u.value + dt / 0.75);
      const s = this.ring.userData.size * (0.25 + 0.95 * (1 - (1 - u.value) ** 3));
      this.ring.scale.set(s, s, 1);
      this.ring.visible = u.value < 1;
    }
    let any = false;
    this.all.forEach((p, i) => {
      if (p.life <= 0) return;
      any = true;
      p.life -= dt;
      p.speed.y -= 120 * dt;
      if (p.drag) p.speed.multiplyScalar(Math.exp(-p.drag * dt));
      p.at.addScaledVector(p.speed, dt);
      if (p.at.y < 0.15) {
        p.at.y = 0.15;
        p.speed.set(p.speed.x * 0.35, p.speed.y < -14 ? -p.speed.y * 0.25 : 0, p.speed.z * 0.35);
        p.spin.multiplyScalar(0.25);
      }
      p.turn.x += p.spin.x * dt;
      p.turn.y += p.spin.y * dt;
      p.turn.z += p.spin.z * dt;
      this.bits.setMatrixAt(i, this.M.compose(p.at, this.Q.setFromEuler(p.turn), this.S.setScalar(p.life <= 0 ? 0 : p.size * Math.min(1, p.life * 4))));
    });
    this.bits.visible = any;
    this.busy = any || this.ring.visible;
    if (any) this.bits.instanceMatrix.needsUpdate = true;
  }
}

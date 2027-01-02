// A card as a thing: thick, a little bent, and always on its way to where it belongs.

import * as THREE from 'three';
import { CELL } from './cells';
import { shaded } from './light';

export { CELL };

/** In cm. */
export const W = 5.8;
export const H = 8.4;
const THICK = 0.05;
const ROUND = 0.42;
export const COLS = 10;
export const ROWS = 8;
/** From one card to the next above it, where they lie: more than a card is thick and than its edges rise. */
export const LAYER = 0.07;
/** How much those are bent that lie on the table. */
export const LYING = 0.003;
const MOST = 300;

/** The points of a printed face across, as in art/faces: 384 by 556 of them on 5.8 by 8.4 cm. */
export const POINTS = 384 / W;
/**
 * Where cards stand one above the other only a strip across the top of each is seen, and the suit printed below the rank
 * would be hidden. There the corner is set anew: the suit beside the rank, as large as it fits into `free` points, and
 * nothing else on the strip. Returns how large both are, and the middle of the suit across; 54 points down for both.
 */
export function beside(free: number): [rank: number, suit: number, x: number] {
  const rank = Math.min(0.83, (free - 20) / 126);
  const suit = Math.min(1.15, (free - 20 - 65 * rank) / 68);
  return [rank, suit, 15 + 65 * rank + 34 * suit];
}

/** How much smaller the drawing is on a card with the large corner: it makes room, and stays whole. */
const ART = 0.8;
/** What of the printed corner goes with the large one, in points from the upper left. */
const PRINTED = [83, 206];
/**
 * What lies on the table is seen from afar and aslant: the printed suits would be six pixels wide on a small phone and four
 * high. There the corner is printed anew as well, still rank above suit, as wide as the `free` points that are seen of a
 * card under the next one, and drawn out by `tall` against the slant, like what is written on a road.
 */
export function large(free: number, tall: number): Corner {
  return [Math.min(1.22, (free - 12) / 71), Math.min(1.6, (free - 12) / 71), FAR + tall];
}
const FAR = 1000;
/** See `beside` and `large`; less than 0 for a word. */
export type Corner = [rank: number, suit: number, x: number];

/** Columns of points from left to right, so that it can bend; its corners are round because the outer ones are shorter. */
function build(): THREE.BufferGeometry {
  const xs: number[] = [];
  for (let i = 0; i <= 9; i++) xs.push(-W / 2 + ROUND * (1 - Math.cos((i / 9) * (Math.PI / 2))));
  for (let i = 1; i < 9; i++) xs.push(-W / 2 + ROUND + ((W - 2 * ROUND) * i) / 9);
  for (let i = 9; i >= 0; i--) xs.push(W / 2 - ROUND * (1 - Math.cos((i / 9) * (Math.PI / 2))));
  const high = (x: number) => {
    const d = Math.max(0, Math.abs(x) - (W / 2 - ROUND));
    return H / 2 - ROUND + Math.sqrt(Math.max(0, ROUND * ROUND - d * d));
  };
  const [pos, nor, uv, side, index]: number[][] = [[], [], [], [], []];
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, s: number) => {
    pos.push(x, y, z);
    nor.push(nx, ny, nz);
    uv.push(x / W + 0.5, y / H + 0.5);
    side.push(s);
    return pos.length / 3 - 1;
  };
  for (const s of [0, 1]) {
    const z = s ? -THICK / 2 : THICK / 2;
    const at = xs.map((x) => [put(x, -high(x), z, 0, 0, s ? -1 : 1, s), put(x, high(x), z, 0, 0, s ? -1 : 1, s)]);
    for (let i = 0; i + 1 < at.length; i++) {
      const [[a, b], [c, d]] = [at[i], at[i + 1]];
      if (s) index.push(a, b, c, b, d, c);
      else index.push(a, c, b, b, c, d);
    }
  }
  const ring = [...xs.map((x) => [x, high(x)]), ...[...xs].reverse().map((x) => [x, -high(x)])];
  for (let i = 0; i < ring.length; i++) {
    const [[x, y], [X, Y]] = [ring[i], ring[(i + 1) % ring.length]];
    const l = Math.hypot(X - x, Y - y) || 1;
    const [nx, ny] = [-(Y - y) / l, (X - x) / l];
    const a = put(x, y, THICK / 2, nx, ny, 0, 2), b = put(x, y, -THICK / 2, nx, ny, 0, 2), c = put(X, Y, THICK / 2, nx, ny, 0, 2), d = put(X, Y, -THICK / 2, nx, ny, 0, 2);
    index.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('side', new THREE.Float32BufferAttribute(side, 1));
  g.setIndex(index);
  return g;
}

export interface Pose { at: THREE.Vector3; turn: THREE.Quaternion; size: number }
export const pose = (x = 0, y = 0, z = 0, turn = new THREE.Quaternion(), size = 1): Pose => ({ at: new THREE.Vector3(x, y, z), turn, size });

interface Flight { from: Pose; t: number; wait: number; seconds: number; arc: number; spin: number; hard: boolean; flex: number; turned: number; landed?: () => void; by?: { at: Pose; seconds: number; t: number }; pack?: THREE.Vector3; hover: number; sweep?: { aside: number; over: boolean } }

export class Card {
  readonly now = pose();
  readonly goal = pose();
  flight: Flight | null = null;
  bend = 0.006;
  /** 0 as it is, towards 1 darker. */
  dim = 0;
  dimTo = 0;
  /** Chosen, which puts a red line around it. */
  glow = 0;
  glowTo = 0;
  /** A card of the level, a shade warmer. */
  warm = 0;
  /** Seconds left before it is gone. */
  fade = Infinity;
  swift = 13;
  /** The suit beside the rank: how large both are and where, and how far the corner has changed to that, 0 to 1. */
  corner: Corner = [0.83, 1, 101];
  /** Another corner that is to come: the one that is shown goes first. */
  next: Corner | null = null;
  beside = 0;
  besideTo = 0;
  /** How much it is bent while nothing moves it: what lies under others is pressed flat, or it would cut through them. */
  curl = 0.006;
  constructor(public cell: number) {}

  put(p: Pose) {
    copy(this.now, p);
    copy(this.goal, p);
    this.flight = null;
    return this;
  }
  to(p: Pose) {
    copy(this.goal, p);
    return this;
  }
  /** With another corner than the printed one, or null. From one kind to the other it goes by way of the printed one. */
  print(corner: Corner | null) {
    this.besideTo = corner ? 1 : 0;
    this.next = null;
    if (!corner) return this;
    if (this.beside < 0.04 || this.corner[2] >= FAR === corner[2] >= FAR) this.corner = corner;
    else this.next = corner;
    return this;
  }
  /** Goes there through the air; `by` is where it is held for a moment first, which is part of the same time. */
  fly(p: Pose, o: { seconds?: number; wait?: number; arc?: number; spin?: number; hard?: boolean; /** how much the air bends it */ flex?: number; /** the part of the way after which it lies as it will */ turned?: number; landed?: () => void; by?: { at: Pose; seconds: number }; /** where it would lie if its play were not spread: several go as one until they have turned over */ pack?: THREE.Vector3; /** seconds for which it stays up when its play has turned over, before it falls */ hover?: number; /** put away: it slides off before it turns; `aside` is how far its way bends towards the front, in cm, `over` takes it over what stands there, down from above */ sweep?: { aside: number; over: boolean } } = {}) {
    copy(this.goal, p);
    this.flight = { from: copy(pose(), this.now), t: 0, wait: o.wait ?? 0, seconds: o.seconds ?? 0.42, arc: o.arc ?? 5, spin: o.spin ?? 0, hard: !!o.hard, flex: o.flex ?? 0.028, turned: o.turned ?? 0.95, landed: o.landed, by: o.by && { ...o.by, t: 0 }, pack: o.pack?.clone(), hover: o.hover ?? 0, sweep: o.sweep };
    return this;
  }
  step(dt: number) {
    const k = 1 - Math.exp(-dt * this.swift);
    this.dim += (this.dimTo - this.dim) * k;
    if (this.next && this.beside < 0.04) (this.corner = this.next), (this.next = null);
    this.beside += ((this.next ? 0 : this.besideTo) - this.beside) * Math.min(1, k * (this.next ? 3 : 1.6));
    this.glow += (this.glowTo - this.glow) * Math.min(1, k * 1.6);
    const f = this.flight;
    if (!f) {
      this.now.at.lerp(this.goal.at, k);
      this.now.turn.slerp(this.goal.turn, k);
      this.now.size += (this.goal.size - this.now.size) * k;
      this.bend += (this.curl - this.bend) * k;
      return;
    }
    if (f.by) {
      f.by.t += dt;
      const s = 1 - (1 - Math.min(1, f.by.t / f.by.seconds)) ** 3;
      this.now.at.lerpVectors(f.from.at, f.by.at.at, s);
      this.now.turn.slerpQuaternions(f.from.turn, f.by.at.turn, s);
      this.now.size = f.from.size + (f.by.at.size - f.from.size) * s;
      if (f.by.t < f.by.seconds + f.wait) return;
      f.seconds -= f.by.seconds;
      f.wait = 0;
      f.from = copy(pose(), this.now);
      f.by = undefined;
      return;
    }
    if (f.wait > 0) {
      f.wait -= dt;
      return;
    }
    f.t = Math.min(1, f.t + dt / (f.seconds + f.hover));
    if (f.pack) this.packed(f);
    else this.flown(f);
    this.bend = this.curl + f.flex * Math.sin(Math.PI * f.t);
    if (f.t >= 1) {
      this.flight = null;
      f.landed?.();
    }
  }
  /** One of several that are thrown together. They leave the hand, turn over and go forwards as one, and each falls in its own time. */
  private packed(f: Flight) {
    const gone = f.t * (f.seconds + f.hover), up = f.seconds * 0.5;
    const ease = (t: number) => (f.hard ? t ** 1.15 : 1 - (1 - t) ** 3);
    const all = ease(Math.min(1, gone / f.seconds));
    const t = (gone < up ? gone : Math.max(up, gone - f.hover)) / f.seconds, own = ease(t);
    // It tips over its edge and spins in its own plane: so all cards of a play have one side at every moment, and none comes
    // through the next.
    const over = smooth((all - 0.12) / 0.55);
    // forwards first and down last, for its lower edge swings back to where the others are held
    V.copy(f.pack!).lerp(this.goal.at, smooth((own - 0.55) / 0.45));
    this.now.at.lerpVectors(f.from.at, V, Math.sin((Math.PI / 2) * all));
    this.now.at.y = f.from.at.y + (V.y - f.from.at.y) * own + f.arc * Math.sin(Math.PI * (f.hard ? t ** 0.72 : own));
    this.now.size = f.from.size + (this.goal.size - f.from.size) * all;
    Q.copy(this.goal.turn).invert().multiply(f.from.turn);
    let round = 2 * Math.atan2(Q.z, Q.w);
    if (round > 1.5 * Math.PI) round -= 2 * Math.PI;
    if (round < -0.5 * Math.PI) round += 2 * Math.PI;
    Q.multiply(R.setFromAxisAngle(Z, -round));
    this.now.turn.copy(this.goal.turn).multiply(Q.slerp(R.identity(), over)).multiply(R.setFromAxisAngle(Z, round * (1 - smooth(all / 0.8))));
  }
  private flown(f: Flight) {
    // thrown: it goes off fast, hangs a moment, and comes down hard
    const s = f.hard ? f.t ** 1.15 : 1 - (1 - f.t) ** 3;
    this.now.size = f.from.size + (this.goal.size - f.from.size) * s;
    const way = f.sweep?.over ? smooth(f.t / 0.75) : s;
    this.now.at.lerpVectors(f.from.at, this.goal.at, way);
    if (f.sweep) this.now.at.z += f.sweep.aside * 4 * way * (1 - way);
    this.now.turn.slerpQuaternions(f.from.turn, this.goal.turn, f.sweep ? smooth((way - 0.35) / 0.55) : Math.min(1, s / f.turned));
    if (f.spin) this.now.turn.multiply(Q.setFromAxisAngle(Z, f.spin * (1 - s)));
    // on its edge it needs more room above the table than it does lying; the hand is far from it, and there each keeps its depth
    const [a, b] = [low(f.from.turn), low(this.goal.turn)];
    if (this.goal.at.y < 8) this.now.at.y += Math.max(0, low(this.now.turn) - a - (b - a) * way) * this.now.size;
    this.now.at.y += f.arc * (f.sweep?.over ? smooth((f.t - 0.11) / 0.35) * (1 - smooth((f.t - 0.68) / 0.32)) : Math.sin(Math.PI * (f.hard ? f.t ** 0.72 : f.sweep ? s * s : s)));
  }
}
const Q = new THREE.Quaternion(), R = new THREE.Quaternion();
const V = new THREE.Vector3();
const smooth = (x: number) => THREE.MathUtils.smoothstep(x, 0, 1);
/** How far its lowest corner is below its middle. */
const low = ({ x, y, z, w }: THREE.Quaternion) => Math.abs(x * y + w * z) * W + Math.abs(0.5 - x * x - z * z) * H;
const Z = new THREE.Vector3(0, 0, 1);
function copy(to: Pose, from: Pose): Pose {
  to.at.copy(from.at);
  to.turn.copy(from.turn);
  to.size = from.size;
  return to;
}

/** A face with nothing on it but the corner of `beside`, whose two parts are taken from where they are printed. */
const CORNER = /* glsl */ `
vec3 printed_(float cell, vec2 q, vec2 dx, vec2 dy, vec2 s) {
  vec2 uv = (vec2(mod(cell + .5, ${COLS}.) - .5, floor((cell + .5) / ${COLS}.)) + q / vec2(384., 556.)) / vec2(${COLS}., ${ROWS}.);
  vec2 part = vec2(1. / ${COLS}., 1. / ${ROWS}.) / s;
  return textureGrad(map, vec2(uv.x, 1. - uv.y), dx * part, dy * part).rgb;
}
vec3 corner_(float cell, vec2 on, vec2 dx, vec2 dy) {
  bool wild = cell > ${CELL.wild}. - .5, joker = cell > 51.5 && cell < 53.5;
  vec3 paper = wild ? vec3(.578, .032, .014) : vec3(.939, .896, .791);
  vec2 p = vec2(on.x, 1. - on.y) * vec2(384., 556.);
  // the printed parts: where their middle is and half of what they take
  vec4 rank = wild ? vec4(42.5, 49., 33., 41.) : joker ? vec4(43., 57., 33., 43.) : vec4(42.5, 69.5, 34.5, 56.);
  vec4 suit = wild ? vec4(43., 139.5, 32., 50.5) : joker ? vec4(43., 143., 33., 41.) : vec4(43., 162., 34.5, 39.5);
  if (vCorner.z > ${FAR}.) {
    float tall = vCorner.z - ${FAR}.;
    vec2 r = vCorner.x * vec2(1., tall), t = min(vCorner.y, joker ? vCorner.x : 2.) * vec2(1., tall);
    // on the wild card the two halves are less high and the badge keeps its shape
    if (wild) r.y *= 1.1, t = vec2(min(vCorner.y, 1.45)) * vec2(1., min(tall, 1.15));
    // a ten is wider than it is read: it leaves the next card a hair of air
    if (wild ? abs(cell - ${CELL.wild + 8}.) < .5 : cell > 31.5 && cell < 35.5) r.x *= .84;
    // all in the middle of what is seen; a joker has one word instead of both
    float mid = 9. + 35. * max(vCorner.x, vCorner.y);
    if (joker) rank = vec4(44., 99., 35., 88.);
    float low = 12. + 2. * rank.w * r.y;
    vec2 a = (p - vec2(mid, 12. + rank.w * r.y)) / r, b = (p - vec2(mid, low + 3. + suit.w * t.y)) / t;
    if (all(lessThan(abs(a), rank.zw))) return printed_(cell, rank.xy + a, dx, dy, r);
    if (!joker && all(lessThan(abs(b), suit.zw)) && (wild || ((b.y > -30. || b.x < 12.) && (b.y < 27. || b.x < 20.)))) return printed_(cell, suit.xy + b, dx, dy, t);
    vec2 q = vec2(384., 278.) + (p - vec2(384., 278.)) / ${ART};
    if (q.x < 3. || q.y < 3. || q.y > 553. || (q.x < ${PRINTED[0]}. && q.y < ${PRINTED[1]}.)) return paper;
    return printed_(cell, q, dx, dy, vec2(${ART}));
  }
  float k = min(vCorner.y, 44. / suit.w);
  vec2 large = vCorner.x * (wild ? vec2(1.1, 1.36) : vec2(1.));
  vec2 a = (p - vec2(11. + 32.5 * vCorner.x, 54.)) / large;
  vec2 b = (p - vec2(vCorner.z, 54.)) / k;
  vec2 q, s;
  if (vCorner.z < 0.) {
    // a word that runs down the edge is laid along the strip
    a = (p - vec2(11. + 81. * vCorner.x, 54.)) / vCorner.x;
    if (abs(a.x) > 81. || abs(a.y) > 35.) return paper;
    q = vec2(46. - a.y, 97.5 + a.x);
    s = vec2(vCorner.x);
    dx = dx.yx * vec2(556. / 384., 384. / 556.);
    dy = dy.yx * vec2(556. / 384., 384. / 556.);
  } else
  // neither the tail of the Q nor the drawing of an ace belongs to the suit
  if (all(lessThan(abs(a), rank.zw))) { q = rank.xy + a; s = large; }
  else if (all(lessThan(abs(b), suit.zw)) && (wild || joker || ((b.y > -30. || b.x < 12.) && (b.y < 27. || b.x < 20.)))) { q = suit.xy + b; s = vec2(k); }
  else return paper;
  return printed_(cell, q, dx, dy, s);
}`;

/** All cards in one draw call. */
export class Deck {
  readonly mesh: THREE.InstancedMesh;
  readonly cards = new Set<Card>();
  private look = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private cell = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1);
  private corner = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);

  constructor(faces: THREE.Texture) {
    const g = build();
    g.setAttribute('aLook', this.look);
    g.setAttribute('aCell', this.cell);
    g.setAttribute('aCorner', this.corner);
    const m = shaded(new THREE.MeshStandardMaterial({ roughness: 0.66, metalness: 0, map: faces, envMapIntensity: 0.9 }), (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float side; attribute vec4 aLook; attribute float aCell; attribute vec4 aCorner; varying vec4 vLook; varying vec4 vCorner; varying float vCell; varying vec2 vOn; varying float vSide;')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal.x -= 2. * aLook.x * position.x * objectNormal.z;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += aLook.x * position.x * position.x; vLook = aLook; vCell = aCell; vCorner = aCorner; vOn = uv; vSide = side;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec4 vLook; varying vec4 vCorner; varying float vCell; varying vec2 vOn; varying float vSide;`)
        .replace('#include <map_pars_fragment>', `#include <map_pars_fragment>
${CORNER}`)
        .replace('#include <map_fragment>', /* glsl */ `
          float cell_ = vSide < .5 ? vCell : ${CELL.back}.;
          vec2 on_ = clamp(vSide < .5 ? vOn : vec2(1. - vOn.x, vOn.y), .005, .995);
          vec2 uv_ = (vec2(mod(cell_ + .5, ${COLS}.) - .5, floor((cell_ + .5) / ${COLS}.)) + vec2(on_.x, 1. - on_.y)) / vec2(${COLS}., ${ROWS}.);
          vec3 face_ = vSide > 1.5 ? vec3(.8, .76, .68) : textureGrad(map, vec2(uv_.x, 1. - uv_.y), dFdx(vOn) * vec2(1. / ${COLS}., 1. / ${ROWS}.), dFdy(vOn) * vec2(1. / ${COLS}., 1. / ${ROWS}.)).rgb;
          if (vSide < .5 && vCorner.w > .004) face_ = mix(face_, corner_(cell_, vOn, dFdx(vOn), dFdy(vOn)), vCorner.w);
          vec2 cm_ = min(vOn, 1. - vOn) * vec2(${W}, ${H});
          float rim_ = min(cm_.x, cm_.y);
          if (vSide < .5) face_ *= mix(vec3(1.), vec3(1., .93, .74), vLook.w);
          // the wild card is red itself: its edge is golden and wider, and its paper lighter
          bool red_ = vCell > ${CELL.wild}. - .5 && vCell < ${CELL.practice}. - .5;
          if (red_) face_ *= 1. + .45 * vLook.z;
          face_ = mix(face_, red_ ? vec3(1.9, 1.1, .05) : vec3(.62, .03, .015), vLook.z * (1. - smoothstep(red_ ? .3 : .16, red_ ? .34 : .2, rim_)));
          face_ *= 1. - .62 * vLook.y;
          diffuseColor.rgb *= face_;`);
    });
    this.mesh = new THREE.InstancedMesh(g, m, MOST);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  /** Prints them anew, in another language. */
  print(faces: THREE.Texture) {
    const m = this.mesh.material as THREE.MeshStandardMaterial;
    m.map?.dispose();
    m.map = faces;
  }

  add(cell: number, at?: Pose): Card {
    const c = new Card(cell);
    if (at) c.put(at);
    this.cards.add(c);
    return c;
  }
  drop(c: Card) {
    this.cards.delete(c);
  }

  /** Whether a card is on its way. */
  busy = false;
  step(dt: number) {
    this.busy = false;
    const M = new THREE.Matrix4();
    const S = new THREE.Vector3();
    let i = 0;
    for (const c of this.cards) {
      c.step(dt);
      if (c.flight || c.now.at.distanceToSquared(c.goal.at) > 0.0004) this.busy = true;
      c.fade -= dt;
      if (c.fade <= 0) {
        this.cards.delete(c);
        continue;
      }
      if (i >= MOST) break;
      const size = c.now.size * Math.min(1, c.fade * 4);
      M.compose(c.now.at, c.now.turn, S.setScalar(size));
      this.mesh.setMatrixAt(i, M);
      this.look.setXYZW(i, c.bend, c.dim, c.glow, c.warm);
      this.cell.setX(i, c.cell);
      this.corner.setXYZW(i, ...c.corner, c.beside);
      i++;
    }
    this.mesh.count = i;
    this.mesh.instanceMatrix.needsUpdate = this.look.needsUpdate = this.cell.needsUpdate = this.corner.needsUpdate = true;
  }
}

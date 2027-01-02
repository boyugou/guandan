// Where the eggs are dressed. Every part is a small file of its own that is fetched when somebody wears it; the cloth,
// wood and wool are pictures that the parts share.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import { arrive } from '../arrive';
import { outfit, partsOf } from '../looks';
import { shaded } from './light';
import { pack } from './pack';

const models = import.meta.glob<string>('../assets/parts/*.glb', { eager: true, query: '?url', import: 'default' });
const cloth = import.meta.glob<string>('../assets/parts/*.webp', { eager: true, query: '?url', import: 'default' });

/** The shade that parts throw on the shell: round it in so many steps, and so many from its top down. As in art/wardrobe.py. */
const ROUND = 48, DOWN = 25;
const MIDDLE = 2.85;

export interface Dress {
  /** What moves with the egg, and what stays on the table when it hops. */
  body: THREE.Object3D[];
  base: THREE.Object3D[];
  shell: THREE.Mesh;
  cracks: THREE.Object3D;
  eyes: THREE.Object3D[];
}
/**
 * Every part has its triangles three times in one list over the same points (art/far.mjs): fine, coarse, and those that
 * throw its shadow. The coarse ones are never further off than this, in the world, and are drawn where that is hardly more than a point of the screen.
 */
const OFF = 0.032 * 1.62, POINTS = 1.2;
const size = new THREE.Vector2(), spot = new THREE.Vector3();
const fine = (g: THREE.BufferGeometry) => g.setDrawRange(0, g.userData.far ?? Infinity);
const coarse = (g: THREE.BufferGeometry) => g.userData.far && g.setDrawRange(g.userData.far, g.userData.cast - g.userData.far);
/** Several eggs share a shape, so each says before it is drawn what it needs. Shadows are soft enough for the coarse ones always. */
function choose(m: THREE.Mesh, always = false) {
  m.onBeforeShadow = (_r, _o, _c, _s, g) => void (g.userData.far && g.setDrawRange(g.userData.cast, Infinity));
  m.onBeforeRender = (renderer, _s, camera, g) => {
    const high = (renderer.getRenderTarget() ?? renderer.getDrawingBufferSize(size)) as { height: number };
    const away = -spot.setFromMatrixPosition(m.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
    const points = (OFF * camera.projectionMatrix.elements[5] * high.height) / 2 / Math.max(away, 0.1);
    if (always || points > POINTS) fine(g);
    else coarse(g);
  };
}
/** A shadow does not ask what a thing is made of: what hangs together throws it as one. These are never in the picture themselves. */
const veils = [THREE.FrontSide, THREE.DoubleSide].map((side) => new THREE.MeshBasicMaterial({ side, colorWrite: false, depthWrite: false }));
function casters(things: THREE.Mesh[]): THREE.Mesh[] {
  const groups = new Map<string, THREE.Mesh[]>();
  for (const t of things) {
    const m = t.material as THREE.Material, name = `${t.userData.part}${t.userData.at ?? ''}${m.side}`;
    if (!m.transparent) groups.set(name, [...(groups.get(name) ?? []), t]);
  }
  return [...groups.values()].map((all) => {
    const at: number[] = [], index: number[] = [], v = new THREE.Vector3();
    for (const t of all) {
      const { geometry: g } = t, from = g.getAttribute('position'), list = g.index!, seen = new Map<number, number>();
      t.updateMatrix();
      for (let i = g.userData.cast ?? 0; i < list.count; i++) {
        const p = list.getX(i);
        let n = seen.get(p);
        if (n === undefined) seen.set(p, (n = at.length / 3)), at.push(...v.fromBufferAttribute(from, p).applyMatrix4(t.matrix));
        index.push(n);
      }
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setIndex(index);
    const c = new THREE.Mesh(g, veils[(all[0].material as THREE.Material).side === THREE.DoubleSide ? 1 : 0]);
    c.userData = { part: all[0].userData.part, at: all[0].userData.at };
    return c;
  });
}
function cast(c: THREE.Mesh) {
  c.castShadow = true;
  c.onBeforeShadow = (_r, _o, _c, _s, g) => void g.setDrawRange(0, Infinity);
  // fewer than none: nothing is sent to the graphics chip
  c.onBeforeRender = (_r, _s, _c, g) => void g.setDrawRange(0, -1);
  return c;
}
type Part = { things: THREE.Mesh[]; casters: THREE.Mesh[]; shade: Uint8Array | null };

export class Workshop {
  private loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private pictures = new THREE.TextureLoader();
  private materials = new Map<string, Promise<THREE.Material>>();
  private parts = new Map<string, Promise<Part>>();
  /** Dresses that are complete, by what they are made of. */
  private made = new Map<string, { parts: Part[]; whole: boolean }>();
  private plain!: Map<string, THREE.Mesh>;
  private spots!: Float32Array;
  /** Gets a thing ready for the graphics chip, so that the picture does not stop when it appears. */
  warm: (o: THREE.Object3D) => Promise<unknown> = async () => {};

  private constructor(private renderer: THREE.WebGLRenderer) {}

  static async open(renderer: THREE.WebGLRenderer, looks: string[]): Promise<Workshop> {
    const w = new Workshop(renderer);
    w.plain = new Map((await w.model('shell')).map((m) => [m.userData.part as string, m]));
    const shell = w.plain.get('shell')!;
    // packed numbers are turned back, for the shade is laid on by place
    shell.updateMatrix();
    const g = shell.geometry, at = g.getAttribute('position'), v = new THREE.Vector3(), plain = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) v.fromBufferAttribute(at, i).applyMatrix4(shell.matrix).toArray(plain, i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(plain, 3));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    shell.position.set(0, 0, 0);
    shell.scale.set(1, 1, 1);
    shell.rotation.set(0, 0, 0);
    w.spots = plain;
    let there = 0;
    await Promise.all(looks.map((look) => w.fetch(look).then(() => arrive('eggs', ++there / looks.length))));
    arrive('eggs');
    // the cracks are wanted at the end of a match at the earliest: without their picture they would lie over the shell like paint
    const cracks = w.plain.get('cracks')!.material as THREE.Material;
    cracks.opacity = 0;
    w.material(cracks).then(() => (cracks.opacity = 1), () => {});
    return w;
  }

  private async model(name: string): Promise<THREE.Mesh[]> {
    const url = models[`../assets/parts/${name}.glb`];
    if (!url) throw new Error(`no part ${name}`);
    const out: THREE.Mesh[] = [];
    (await this.loader.loadAsync(url)).scene.traverse((o) => {
      const m = o as THREE.Mesh, group = o.parent!;
      if (!m.isMesh) return;
      fine(m.geometry);
      // what is made of several materials comes as a group: its meshes lie as it does, and are what it is
      if ((group as THREE.Group).isGroup && group.userData.part) {
        m.position.copy(group.position);
        m.quaternion.copy(group.quaternion);
        m.scale.copy(group.scale);
        m.userData = { ...group.userData };
      }
      out.push(m);
    });
    return out;
  }

  /** The material of this name with its pictures, the same for all who wear it. */
  private material(from: THREE.Material): Promise<THREE.Material> {
    const { name } = from;
    let m = this.materials.get(name);
    if (!m) {
      m = this.sew(from as THREE.MeshPhysicalMaterial);
      m.catch(() => this.materials.delete(name));
      this.materials.set(name, m);
    }
    return m;
  }
  private async sew(m: THREE.MeshPhysicalMaterial) {
    const get = async (mark: string, colour = false) => {
      const url = cloth[`../assets/parts/${m.name}${mark}.webp`];
      if (!url) return null;
      const t = await this.pictures.loadAsync(url);
      t.flipY = false;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      if (colour) t.colorSpace = THREE.SRGBColorSpace;
      return pack(this.renderer, t, { slopes: mark === '-n', again: true });
    };
    const [map, normal, glow, metal] = await Promise.all([get('', true), get('-n'), get('-e', true), get('-m')]);
    if (map) m.map = map, m.color.set('#fff');
    if (normal) m.normalMap = normal, m.normalScale.setScalar(m.userData.bump ?? 1);
    if (glow) m.emissiveMap = glow, m.emissive.set('#fff');
    if (metal) m.metalnessMap = metal, m.metalness = 1;
    m.vertexColors = true;
    if (m.transparent) m.depthWrite = false;
    return shaded(m);
  }

  private part(name: string): Promise<Part> {
    let p = this.parts.get(name);
    if (!p) {
      p = (async () => {
        const things = await this.model(name);
        await Promise.all(things.map(async (t) => void (t.material = await this.material(t.material as THREE.Material))));
        const shade = things.map((t) => t.userData.shade as string | undefined).find(Boolean);
        return { things, casters: casters(things), shade: shade ? Uint8Array.from(atob(shade), (c) => c.charCodeAt(0)) : null };
      })();
      // perhaps the line is back the next time
      p.catch(() => this.parts.delete(name));
      this.parts.set(name, p);
    }
    return p;
  }

  /** Brings everything for a look. What does not come is left off: an egg without a hat can play too. */
  async fetch(look: string): Promise<void> {
    if (this.has(look)) return;
    const o = outfit({ face: 0, look });
    let whole = true;
    const got = await Promise.all(
      partsOf(o).map((name) => this.part(name).catch((e) => (console.warn(e), (whole = false), null))),
    );
    await this.material(this.crumb(o.s)).catch((e) => (console.warn(e), (whole = false)));
    const parts = got.filter((p) => p !== null);
    const all = new THREE.Group();
    for (const t of parts.flatMap((p) => p.things)) all.add(t.clone());
    const shell = this.plain.get('shell')!.clone();
    shell.material = await this.skin(o.s);
    all.add(shell);
    await this.warm(all);
    this.made.set(look, { parts, whole });
  }
  private crumb = (s: number) => this.plain.get(`crumb${s}`)!.material as THREE.Material;
  private skins = new Map<number, THREE.Material>();
  private async skin(s: number) {
    const m = await this.material(this.crumb(s)).catch(() => shaded(this.crumb(s)));
    this.skins.set(s, m);
    return m;
  }
  has = (look: string) => !!this.made.get(look)?.whole;

  /** A new set of things to put on, after `fetch`. */
  dress(look: string): Dress {
    const o = outfit({ face: 0, look });
    const parts = this.made.get(look)?.parts ?? [];
    const { eye, ivory } = this.plain.get(`crumb${o.s}`)!.userData as { eye: number; ivory: boolean };
    const copy = (name: string) => {
      const m = this.plain.get(name)!.clone();
      m.castShadow = m.receiveShadow = true;
      // the shade of hat and scarf lies on the points of the shell, and would be lost between fewer
      choose(m, name === 'shell');
      return m;
    };
    const shell = copy('shell');
    shell.material = this.skins.get(o.s)!;
    shell.geometry = this.plain.get('shell')!.geometry.clone();
    shell.geometry.setAttribute('color', this.shade(parts));
    const eyes = ['L', 'R'].map((side) => {
      const e = copy((ivory ? 'ivory' : 'eye') + side);
      // all are made in one size
      e.scale.multiplyScalar(eye / 0.33);
      return e;
    });
    const cracks = copy('cracks');
    cracks.castShadow = false;
    const things = parts.flatMap((p) => p.things).map((t) => {
      const c = t.clone();
      c.receiveShadow = true;
      choose(c);
      return c;
    }).concat(parts.flatMap((p) => p.casters).map((c) => cast(c.clone())));
    const below = (t: THREE.Object3D) => t.userData.part === 'base';
    return { shell, cracks, eyes, body: things.filter((t) => !below(t)), base: things.filter(below) };
  }

  /** Near a hat or a scarf the shell sees less of the sky. */
  private shade(parts: Part[]): THREE.BufferAttribute {
    const at = this.spots, n = at.length / 3, out = new Uint8Array(n * 4).fill(255);
    const maps = parts.flatMap((p) => p.shade ?? []);
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]];
      const u = (Math.atan2(x, z) / (2 * Math.PI) + 0.5) * ROUND;
      const v = (Math.acos(THREE.MathUtils.clamp(y / MIDDLE - 1, -1, 1)) / Math.PI) * (DOWN - 1);
      const [a, b] = [Math.floor(u), Math.min(DOWN - 2, Math.floor(v))];
      const [p, q] = [u - a, v - b];
      let light = 1;
      for (const m of maps) {
        const m_ = (i: number, j: number) => m[j * ROUND + (i % ROUND)];
        light *= ((m_(a, b) * (1 - p) + m_(a + 1, b) * p) * (1 - q) + (m_(a, b + 1) * (1 - p) + m_(a + 1, b + 1) * p) * q) / 255;
      }
      out[i * 4] = 255 * light ** 0.88;
      out[i * 4 + 1] = 255 * light;
      out[i * 4 + 2] = 255 * light ** 1.1;
    }
    return new THREE.BufferAttribute(out, 4, true);
  }

  /** The skins that nobody wears need not stay on the graphics chip; they go there again when they are wanted. */
  rest(worn: string[]) {
    const keep = new Set(worn.map((look) => outfit({ face: 0, look }).s));
    for (const [s, m] of this.skins) if (!keep.has(s)) for (const k of ['map', 'normalMap', 'emissiveMap', 'metalnessMap'] as const) (m as THREE.MeshPhysicalMaterial)[k]?.dispose();
  }
}

// The place: a table with what stands on it, its light painted on, and a sun that matches.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { arrive, arriving } from '../arrive';
import { picture } from './faces';
import type { Life } from './life';
import { pack } from './pack';
import { sized } from './sized';
import { leaves, painted, shaded, sunFrom, white } from './light';

const files = import.meta.glob<string>('../assets/world/*.{glb,hdr}', { eager: true, query: '?url', import: 'default' });
const notes = import.meta.glob<Notes>('../assets/world/*.json', { eager: true, import: 'default' });
const file = (name: string) => files[`../assets/world/${name}`];

interface Notes {
  sun: { direction: [number, number, number]; color: [number, number, number]; intensity: number };
  ambient?: number;
  exposure?: number;
  toneMapping?: string;
  /** By how much the painted light was made smaller to fit into a picture. */
  bakeScale?: number;
  leaves?: number;
  /** How sharply the sun falls through them onto the table. */
  pools?: number;
  env?: number;
  /** Where loose things lie, in cm, if not strewn by chance. */
  loose?: [number, number][];
  /** How strong the patch of light before the one whose turn it is. */
  turn?: number;
  /** How strong the light from behind the one who plays is. */
  fill?: number;
  /** Coloured light from the left and from the right, as of signs or of a fire, for what stands on the table. */
  sides?: { left: [number, number, number]; right: [number, number, number]; intensity: number };
}
const PLAIN: Notes = { sun: { direction: [-0.5, 0.75, 0.35], color: [1, 0.86, 0.68], intensity: 3.6 }, exposure: 1 };

/** By how many cm back and to the right, for each of the things that an egg or the heap would touch there. */
const FOUR: Record<string, [number, number]> = { basin: [8, 4.5], pot: [3, 0], mug: [1.5, 0], noodles: [3, 0], beer: [2, 0] };
const BEHIND: Record<string, number> = { mug: 3.8, basin: 12, beer: 3.2, bowl: 6, glass: 4.5, cup: 3, eggs: 5.8, pot: 5.5, box: 5, noodles: 5, kaki: 5.6, milk: 4.2, globe: 4 };
/** As high as a seed jumps, in cm. */
const HIGH = 7;

/** How hard it rains while the higher side plays each level: it gathers, pours, lets up, comes back, and is almost over at the ace. */
const RAIN = [0.5, 0.6, 0.7, 0.85, 1, 1, 0.85, 0.6, 0.4, 0.5, 0.75, 0.9, 0.3];
/** And how late it is above the clouds: night at the 2, the first light in the middle of the match, red at the jack, the sun up at the ace. */
const HOUR = [0, 0.06, 0.13, 0.21, 0.3, 0.39, 0.48, 0.56, 0.64, 0.72, 0.8, 0.89, 1];

export const has = (place: string) => !!file(`${place}.glb`);
const load = async (name: string, tell?: (share: number) => void) => {
  const l = new GLTFLoader();
  l.setMeshoptDecoder(MeshoptDecoder);
  const model = await sized(name, file(name), (url) => l.loadAsync(url, (e) => (arriving('place')(e), e.total > 0 && tell?.(e.loaded / e.total))));
  arrive('place');
  model.scene.updateMatrixWorld();
  model.scene.traverse((o) => (o as THREE.Mesh).isMesh && unpacked(o as THREE.Mesh));
  return model;
};

/** The files keep places as whole numbers, and the way back from them in the node. Here every length is in cm again. */
function unpacked(m: THREE.Mesh) {
  const at = m.geometry.getAttribute('position');
  if (at.array instanceof Float32Array) return;
  const out = new Float32Array(at.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) v.fromBufferAttribute(at, i).applyMatrix4(m.matrix).toArray(out, i * 3);
  m.geometry.setAttribute('position', new THREE.BufferAttribute(out, 3));
  m.geometry.boundingBox = m.geometry.boundingSphere = null;
  m.position.set(0, 0, 0);
  m.scale.setScalar(1);
}

/** Gives back what a place held on the graphics chip: some 200 MB, which a phone does not have four times. */
function free(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.geometry) return;       // points are none of the meshes, but have to go as well
    m.geometry.dispose();
    for (const material of [m.material].flat()) {
      const used = [...Object.values(material), ...Object.values((material as THREE.ShaderMaterial).uniforms ?? {}).map((u) => u.value)];
      for (const t of used) if ((t as THREE.Texture | null)?.isTexture && t !== leaves.uLeaves.value) (t as THREE.Texture).dispose();
      material.dispose();
    }
  });
}

/**
 * The same picture, no wider than that. It is drawn by the graphics chip: alpha says here how much sun there is, and a
 * canvas would multiply the colours by it, in WebKit without a way back.
 */
function smaller(renderer: THREE.WebGLRenderer, map: THREE.Texture, widest: number): THREE.Texture {
  const { width, height } = map.image as ImageBitmap;
  if (width <= widest || (map as THREE.CompressedTexture).isCompressedTexture) return map;
  const to = new THREE.WebGLRenderTarget(widest, Math.round((height * widest) / width), {
    colorSpace: map.colorSpace as THREE.ColorSpace, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: map.anisotropy, wrapS: map.wrapS, wrapT: map.wrapT,
  });
  const copy = new THREE.ShaderMaterial({
    uniforms: { from: { value: map } },
    vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'uniform sampler2D from; varying vec2 v; void main() { gl_FragColor = texture2D(from, v); }',
    blending: THREE.NoBlending,
    depthTest: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copy);
  quad.frustumCulled = false;
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(to);
  renderer.render(quad, new THREE.Camera());
  renderer.setRenderTarget(was);
  quad.geometry.dispose();
  copy.dispose();
  map.dispose();
  (map.image as Partial<ImageBitmap>).close?.();
  to.texture.addEventListener('dispose', () => to.dispose());
  return to.texture;
}

/** Stand-in for a table: planks. */
function planks(): THREE.Object3D {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  for (let p = 0; p < 6; p++) {
    g.fillStyle = `hsl(${24 + p * 1.5} ${36 + (p % 3) * 4}% ${30 + ((p * 7) % 5) * 1.6}%)`;
    g.fillRect(0, (p * 1024) / 6, 1024, 1024 / 6 - 3);
    for (let i = 0; i < 60; i++) {
      g.strokeStyle = `rgba(20,8,0,${0.05 + Math.random() * 0.12})`;
      g.lineWidth = 0.5 + Math.random() * 2;
      const y = ((p + Math.random()) * 1024) / 6;
      g.beginPath();
      for (let x = 0; x <= 1024; x += 64) g.lineTo(x, Math.min(((p + 1) * 1024) / 6 - 5, y + Math.sin(x / 180 + i) * 4));
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const top = new THREE.Mesh(new THREE.PlaneGeometry(130, 90), painted(t));
  top.rotation.x = -Math.PI / 2;
  const o = new THREE.Group();
  o.add(top);
  return o;
}

/** Whether this GPU compares depths when it reads them. The iOS simulator answers “in shadow” to everything. */
function compares(renderer: THREE.WebGLRenderer): boolean {
  const g = renderer.getContext() as WebGL2RenderingContext;
  const program = g.createProgram()!;
  const shaders = [
    [g.VERTEX_SHADER, 'void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }'],
    [g.FRAGMENT_SHADER, 'precision highp float; precision highp sampler2DShadow; uniform sampler2DShadow s; out vec4 o; void main() { o = vec4(texture(s, vec3(.5, .5, .25)), texture(s, vec3(.5, .5, .75)), 0., 1.); }'],
  ].map(([type, source]) => {
    const s = g.createShader(type as number)!;
    g.shaderSource(s, `#version 300 es\n${source}`);
    g.compileShader(s);
    g.attachShader(program, s);
    return s;
  });
  g.linkProgram(program);
  const buffers: WebGLFramebuffer[] = [];
  const target = (format: number, at: number) => {
    const t = g.createTexture()!;
    g.bindTexture(g.TEXTURE_2D, t);
    g.texStorage2D(g.TEXTURE_2D, 1, format, 4, 4);
    buffers.push(g.createFramebuffer()!);
    g.bindFramebuffer(g.FRAMEBUFFER, buffers.at(-1)!);
    g.framebufferTexture2D(g.FRAMEBUFFER, at, g.TEXTURE_2D, t, 0);
    return t;
  };
  const seen = target(g.RGBA8, g.COLOR_ATTACHMENT0);
  const depth = target(g.DEPTH_COMPONENT24, g.DEPTH_ATTACHMENT);
  for (const [name, value] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_COMPARE_MODE, g.COMPARE_REF_TO_TEXTURE], [g.TEXTURE_COMPARE_FUNC, g.LEQUAL]]) g.texParameteri(g.TEXTURE_2D, name, value);
  g.clearBufferfv(g.DEPTH, 0, [0.5]);
  g.bindFramebuffer(g.FRAMEBUFFER, buffers[0]);
  g.viewport(0, 0, 4, 4);
  g.useProgram(program);
  g.drawArrays(g.TRIANGLES, 0, 3);
  const px = new Uint8Array(4);
  g.readPixels(1, 1, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
  for (const b of buffers) g.deleteFramebuffer(b);
  for (const t of [seen, depth]) g.deleteTexture(t);
  for (const s of shaders) g.deleteShader(s);
  g.deleteProgram(program);
  renderer.resetState();
  return px[0] > 200 && px[1] < 50;
}

/** Places where the wind does no more than play: they need no more pictures than leaves do. */
const QUIET = /^(yard|lamp|feast|lake)$/;

export class World {
  readonly group = new THREE.Group();
  readonly sun = new THREE.DirectionalLight();
  private sky = new THREE.HemisphereLight(0xcfe0ff, 0x6b4a30, 0.55);
  /** From behind the one who plays, as from a bright wall: the hand and the faces would be dark against the sun. */
  private fill = new THREE.DirectionalLight(0xffeedb, 1.7);
  private catcher = new THREE.Mesh(new THREE.PlaneGeometry(150, 110), new THREE.ShadowMaterial({ color: 0x160a04, opacity: 0.62, depthWrite: false }));
  private seeds: { now: THREE.Object3D; at: THREE.Vector3; home?: [number, number]; speed: THREE.Vector3; spin: number }[] = [];
  /** All of them in one draw call. */
  private strewn: THREE.InstancedMesh | null = null;
  /** Something flies. */
  busy = false;
  private place = '';
  /** How strong the sun, the light from all round and the light on the faces are, as the place has them. */
  private lights = [1, 1, 1];
  /** The place one sees, while the next may still be on its way. */
  shown = '';
  private life: Life | null = null;
  /** Something moves here all the time, and so fast that 20 pictures a second would show its steps. */
  get lively() {
    return !!this.life && !QUIET.test(this.shown);
  }
  private around: THREE.WebGLRenderTarget | null = null;
  exposure = 1;
  tone: THREE.ToneMapping = THREE.NeutralToneMapping;

  /** `widest`: no picture of a place is kept larger than this. */
  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, shadows: number, private widest: number) {
    // that of a stage before this one went with it
    leaves.uLeaves.value = white;
    // the plain kind compares in the shader, and only its edges are harder
    if (!compares(renderer)) renderer.shadowMap.type = THREE.BasicShadowMap;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(shadows);
    // as three.js would make it, but the colours that nobody reads take one byte instead of four
    const depth = new THREE.DepthTexture(shadows, shadows, THREE.UnsignedIntType);
    const soft = renderer.shadowMap.type === THREE.PCFShadowMap;
    depth.compareFunction = soft ? THREE.LessEqualCompare : null;
    depth.minFilter = depth.magFilter = soft ? THREE.LinearFilter : THREE.NearestFilter;
    this.sun.shadow.map = new THREE.WebGLRenderTarget(shadows, shadows, { format: THREE.RedFormat, depthTexture: depth });
    Object.assign(this.sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 10, far: 180 });
    // three.js does this only for a map of its own making
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.radius = 3.2;
    this.catcher.rotation.x = -Math.PI / 2;
    this.catcher.position.y = 0.03;
    this.catcher.receiveShadow = true;
    this.fill.position.set(8, 34, 70);
    scene.add(this.fill, this.group, this.sun, this.sun.target, this.sky, this.catcher);
  }

  async enter(place: string, scene: THREE.Scene, tell?: (share: number) => void) {
    if (place === this.place) return;
    this.place = place;
    const n = notes[`../assets/world/${place}.json`] ?? PLAIN;
    // what moves there is fetched with it, and the place is not shown before all of it has come
    const [lives, model, env, gobo] = await Promise.all([
      import('./life'),
      has(place) ? load(`${place}.glb`, tell) : null,
      file(`${place}-env.hdr`) ? new HDRLoader().loadAsync(file(`${place}-env.hdr`)) : null,
      n.leaves !== 0 && picture('leaves') ? new THREE.TextureLoader().loadAsync(picture('leaves')) : null,
    ]).catch((e) => {
      if (this.place === place) this.place = this.shown;
      throw e;
    });
    if (model && this.place === place) await this.pack(model.scene);
    const shade = gobo && this.place === place ? await pack(this.renderer, gobo) : gobo;
    // somebody has chosen yet another one meanwhile
    if (this.place !== place) {
      if (model) free(model.scene);
      for (const t of [env, shade]) t?.dispose();
      return;
    }
    this.shown = place;
    document.documentElement.dataset.place = place;
    const old = [...this.group.children];
    this.group.clear();
    old.forEach(free);
    this.seeds = [];
    this.strewn?.dispose();
    this.strewn = null;
    this.moves = lives;
    this.tell(this.level, true);
    this.life = model && lives.enliven(place, model.scene, n.bakeScale ?? 1);
    if (model) {
      model.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || m.material instanceof THREE.ShaderMaterial) return;
        const old = m.material as THREE.MeshStandardMaterial;
        if (/^(seed|leaf)/.test(m.name)) {
          m.material = shaded(old);
          m.castShadow = true;
          return;
        }
        let map = old.emissiveMap ?? old.map;
        if (map) {
          map.anisotropy = 8;
          map = smaller(this.renderer, map, this.widest);
        }
        m.material = painted(map, old.color.clone().multiplyScalar(n.bakeScale ?? 1));
        m.material.side = old.side;
      });
      const seed = model.scene.getObjectByName('seed') as THREE.Mesh | undefined;
      model.scene.traverse((o) => /^(seed|leaf)$/.test(o.name) && (o.visible = false));
      if (seed) this.strew(seed, n.loose);
      this.group.add(model.scene);
      this.clear(this.people);
      if (!this.lives) this.lives = true, this.live(false);
    } else this.group.add(planks());
    const sky = this.around;
    if (env) {
      env.mapping = THREE.EquirectangularReflectionMapping;
      const p = new THREE.PMREMGenerator(this.renderer);
      this.around = p.fromEquirectangular(env);
      scene.environment = this.around.texture;
      p.dispose();
      env.dispose();
      sky?.dispose();
    } else if (!scene.environment) scene.environment = plainSky(this.renderer);
    scene.environmentIntensity = n.env ?? 1;
    this.sky.intensity = n.sides?.intensity ?? (env ? 0 : 0.5);
    this.sky.position.set(n.sides ? -1 : 0, n.sides ? 0.25 : 1, n.sides ? 0.1 : 0);
    if (n.sides) this.sky.color.setRGB(...n.sides.left), this.sky.groundColor.setRGB(...n.sides.right);
    else this.sky.color.set(0xcfe0ff), this.sky.groundColor.set(0x6b4a30);
    this.fill.intensity = n.fill ?? 1.7;
    this.turn = n.turn ?? 1;
    lives.struck.value.set(0, -100, 0);
    lives.scared.value.set(0, -100, 0);
    if (shade) {
      shade.wrapS = shade.wrapT = THREE.RepeatWrapping;
      leaves.uLeaves.value?.dispose();
      leaves.uLeaves.value = shade;
    }
    leaves.uWind.value.set(1 / 100, n.leaves ?? 0.62, 0);
    leaves.uPools.value = n.pools ?? 0;
    const d = new THREE.Vector3(...n.sun.direction).normalize();
    sunFrom(d);
    this.lights = [n.sun.intensity, n.env ?? 1, n.fill ?? 1.7];
    this.home.copy(d).multiplyScalar(90);
    this.sun.position.copy(this.home);
    this.sun.color.setRGB(...n.sun.color);
    this.sun.intensity = n.sun.intensity;
    this.exposure = (n.exposure ?? 1) * 1.14;
    this.tone = ({ AgX: THREE.AgXToneMapping, ACESFilmic: THREE.ACESFilmicToneMapping, none: THREE.NoToneMapping } as Record<string, THREE.ToneMapping>)[n.toneMapping ?? ''] ?? THREE.NeutralToneMapping;
  }

  /** All pictures of a place, before the one that is seen is given up. */
  private async pack(model: THREE.Object3D) {
    const wear = new Map<THREE.Texture, { m: THREE.MeshStandardMaterial; at: 'map' | 'emissiveMap'; widest: number }[]>();
    model.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      // the strips of country that go by behind a window are long and low
      if (m) for (const at of ['map', 'emissiveMap'] as const) if (m[at]) wear.set(m[at], [...(wear.get(m[at]) ?? []), { m, at, widest: o.name.startsWith('layer-') ? Infinity : this.widest }]);
    });
    // one after the other: each needs four times its room while it is packed
    for (const [map, all] of wear) {
      const packed = await pack(this.renderer, map, { widest: all[0].widest });
      for (const { m, at } of all) m[at] = packed;
    }
  }

  /** A few seeds that lie loose, so that something jumps when the table shakes. */
  private strew(seed: THREE.Mesh, loose?: [number, number][]) {
    const many = loose?.length ?? 16;
    const all = (this.strewn = new THREE.InstancedMesh(seed.geometry, seed.material, many));
    all.castShadow = true;
    all.frustumCulled = false;
    this.group.add(all);
    for (let i = 0; i < many; i++) {
      const now = new THREE.Object3D();
      now.scale.copy(seed.scale);
      now.rotation.y = Math.random() * 7;
      const home = loose?.[i];
      this.seeds.push({ now, at: new THREE.Vector3(0, -9, 0), home, speed: new THREE.Vector3(), spin: 0 });
    }
  }
  /** What stands or lies there, and so low that a seed would meet it when it jumps. */
  private stand() {
    this.stands.clear();
    const [a, b, c, v] = [0, 1, 2, 3].map(() => new THREE.Vector3());
    this.group.updateMatrixWorld();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m === this.strewn || !m.visible || /^(table|wet|layer|sky)/.test(m.name || m.parent!.name)) return;
      const at = m.geometry.getAttribute('position'), { index } = m.geometry, many = index ? index.count : at.count;
      for (let i = 0; i < many; i += 3) {
        [a, b, c].forEach((p, k) => p.fromBufferAttribute(at, index ? index.getX(i + k) : i + k).applyMatrix4(m.matrixWorld));
        if (Math.max(a.y, b.y, c.y) < 0.08 || Math.min(a.y, b.y, c.y) > HIGH || Math.max(a.x, b.x, c.x) < -33 || Math.min(a.x, b.x, c.x) > 33 || Math.max(a.z, b.z, c.z) < -26 || Math.min(a.z, b.z, c.z) > 14) continue;
        // the whole of it, not only its corners: a skewer that lies there has none between its ends
        const n = Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 0.8);
        for (let k = 0; k <= n; k++) for (let l = 0; l <= n - k; l++) {
          v.copy(a).addScaledVector(b, k / n).addScaledVector(c, l / n).addScaledVector(a, -(k + l) / n);
          if (v.y > 0.08 && v.y < HIGH && Math.abs(v.x) < 33 && v.z > -26 && v.z < 14) this.stands.add(Math.round(v.x) * 100 + Math.round(v.z));
        }
      }
    });
  }
  /** Where nothing may lie loose: round each of these places, [x, z, how far]. Seeds that lie there go elsewhere. */
  keep(taken: World['taken']) {
    this.taken = taken;
    for (const [i, s] of this.seeds.entries()) {
      // it may have jumped a little way from where it was put, or still be in the air
      if (s.at.y > 0 && !s.speed.lengthSq() && this.free(s.at.x, s.at.z) && this.free(s.now.position.x, s.now.position.z)) continue;
      for (let n = 0; n < 400; n++) {
        // what has a place of its own lies there, or as near to it as it can
        const [x, z] = s.home ? [s.home[0] + Math.cos(n * 2.4) * n * 0.05, s.home[1] + Math.sin(n * 2.4) * n * 0.05] : [(Math.random() * 2 - 1) * 31, -24 + Math.random() * 36];
        if (this.free(x, z)) { s.at.set(x, 0.15, z); break; }
      }
      s.speed.set(0, 0, 0);
      s.now.position.copy(s.at);
      s.now.rotation.x = 0;
      s.now.updateMatrix();
      this.strewn!.setMatrixAt(i, s.now.matrix);
    }
    if (this.strewn) this.strewn.instanceMatrix.needsUpdate = true;
  }
  private taken: readonly (readonly [x: number, z: number, far: number])[] = [];
  /** The square centimetres on which something stands. */
  private stands = new Set<number>();
  /** The middle belongs to the cards that are played. */
  private free(x: number, z: number) {
    return !(Math.abs(x) < 22.5 && z > -16 && z < 9) && this.taken.every(([u, v, far]) => Math.hypot(x - u, z - v) > far) && ![-1, 0, 1].some((a) => [-1, 0, 1].some((b) => this.stands.has((Math.round(x) + a) * 100 + Math.round(z) + b)));
  }
  /** So many sit at the table, 0 for nobody: what stands where they and the cards are goes back a little. With six three sit along the far side. */
  clear(people: number) {
    this.people = people;
    if (this.group.children.every((o) => o.userData.cleared === people)) return;
    for (const o of this.group.children) o.userData.cleared = people;
    for (const name of Object.keys(BEHIND)) {
      const o = this.group.getObjectByName(name);
      if (!o) continue;
      const home: THREE.Vector3 = (o.userData.home ??= o.position.clone());
      const [back, right] = people > 4 ? [BEHIND[name], 0] : (people && FOUR[name]) || [0, 0];
      o.position.set(home.x + right, home.y, home.z - back);
    }
    this.stand();
    this.keep(this.taken);
  }
  private people = 0;
  /** Shadows of what moves; those of the place itself are painted on. */
  shade(on: boolean) {
    this.sun.castShadow = this.catcher.visible = on;
  }
  /** What is in the air for a moment is not left hanging there when nothing moves. */
  live(on: boolean) {
    if (this.lives === on) return;
    this.lives = on;
    this.group.traverse((o) => o.userData.passing && (o.visible = on));
  }
  private lives = true;
  jolt(strength: number) {
    for (const s of this.seeds) {
      // it may be in the air still: it gets no higher than from the table
      const high = s.now.position.y - s.at.y, up = Math.min((11 + Math.random() * 17) * strength, Math.sqrt(260 * Math.max(0.1, HIGH - 1 - high)));
      // not onto what stands or lies there: where it comes down is known before it goes up
      const { x: u, z: v } = s.now.position;
      let [x, z] = [s.at.x + (Math.random() - 0.5) * 3, s.at.z + (Math.random() - 0.5) * 3];
      // nor through it on the way: otherwise straight up
      if (![0.2, 0.4, 0.6, 0.8, 1].every((k) => this.free(u + (x - u) * k, v + (z - v) * k))) [x, z] = [u, v];
      // all its bounces together take so many seconds, and it is slower after each
      const down = Math.sqrt(up * up + 260 * Math.max(0, high));
      const far = (up + down * (1 + 2 * (0.4 * 0.32 + (0.4 * 0.32) ** 2))) / 130;
      s.speed.set((x - s.now.position.x) / far, up, (z - s.now.position.z) / far);
      s.spin = (Math.random() - 0.5) * 24;
    }
  }
  /** The program for what moves in the places, a file of its own: it is there as soon as the first of them is. */
  private moves: typeof import('./life') | null = null;
  turn = 1;
  /** Where the sun stands when nothing makes it swing. */
  private home = new THREE.Vector3();
  private swung = false;
  /** How many bombs there have been of late: what comes again and again is done more quietly. */
  private used = { to: 0, many: 0 };
  /** A bomb has come down `x` cm to the right, and the place answers it: see life.ts. */
  strike(x: number, strength: number) {
    if (!this.moves) return;
    const { struck, scared } = this.moves;
    const now = leaves.uWind.value.z;
    const many = this.used.many * Math.exp(-Math.max(0, now - this.used.to) / 45);
    this.used = { to: now, many: many + 1 };
    struck.value.set(x, now, Math.min(1, 0.35 + strength * 0.35) / (1 + 0.45 * many));
    if (now - scared.value.y > 10 || now < scared.value.y) scared.value.copy(struck.value);
  }
  /** How far the match has come: the higher of the two levels, 0 for a 2 and 12 for an ace. The rain follows it, so it is the same after the page is loaded anew. */
  tell(level: number, now: boolean) {
    this.level = level;
    this.rain = (this.place === 'summit' ? HOUR : RAIN)[level] ?? RAIN[0];
    if (now && this.moves) this.moves.weather.value = this.rain;
  }
  private rain = RAIN[0];
  private level = 0;
  step(dt: number, base: THREE.PerspectiveCamera) {
    const weather = this.moves?.weather;
    if (weather) weather.value += (this.rain - weather.value) * (1 - Math.exp(-dt / 4));
    this.life?.(base);
    const now = this.moves?.hour(this.shown);
    if (now) {
      this.sun.color.setRGB(now.sun.x, now.sun.y, now.sun.z);
      this.sun.intensity = this.lights[0] * now.power.x;
      (this.sun.parent as THREE.Scene).environmentIntensity = this.lights[1] * now.power.y;
      this.fill.intensity = this.lights[2] * now.power.z;
    }
    const swing = this.moves?.answer(this.shown) ?? 0, struck = this.moves?.struck.value;
    if (swing || this.swung) this.sun.position.copy(this.home).add(new THREE.Vector3(swing * 22, 0, swing * 7));
    this.swung = !!swing;
    this.busy = !!struck && leaves.uWind.value.z - struck.y < 2.2 && struck.z > 0;
    for (const [i, s] of this.seeds.entries()) {
      if (!s.speed.lengthSq()) continue;
      this.busy = true;
      s.speed.y -= 130 * dt;
      s.now.position.addScaledVector(s.speed, dt);
      s.now.rotation.x += s.spin * dt;
      s.now.rotation.y += s.spin * 0.6 * dt;
      if (s.now.position.y < s.at.y) {
        s.now.position.y = s.at.y;
        s.speed.set(s.speed.x * 0.4, -s.speed.y * 0.32, s.speed.z * 0.4);
        s.spin *= 0.4;
        if (s.speed.y < 3) s.speed.set(0, 0, 0), (s.now.rotation.x = 0);
      }
      s.now.updateMatrix();
      this.strewn!.setMatrixAt(i, s.now.matrix);
    }
    if (this.busy && this.strewn) this.strewn.instanceMatrix.needsUpdate = true;
  }
}

function plainSky(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 v; void main() { v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec3 v; void main() { vec3 c = mix(vec3(.16,.1,.06), mix(vec3(.8,.72,.58), vec3(.5,.66,.9), smoothstep(0., .8, v.y)), smoothstep(-.08, .08, v.y)); c += vec3(9.,7.4,5.) * smoothstep(.93, .97, dot(v, normalize(vec3(-.5,.75,.35)))); gl_FragColor = vec4(c, 1.); }',
    }),
  );
  scene.add(ball);
  const p = new THREE.PMREMGenerator(renderer);
  return p.fromScene(scene, 0.03).texture;
}

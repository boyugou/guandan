// What moves in a place by itself: the country behind the window of a train, steam, snow, lights. All of it is drawn by
// the graphics chip from one number, the time, so it costs next to nothing and stands still when that does.

import * as THREE from 'three';
import { leaves } from './light';

/** `base` is where the camera stands but for its swaying. */
export type Life = (base: THREE.PerspectiveCamera) => void;

const time = { get value() { return leaves.uWind.value.z; } };
const NOISE = /* glsl */ `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;
/** One of three rows of rockets: where it opens on the picture behind, its age in seconds, and whether there is one. */
const BURST = /* glsl */ `
float roll(float n) { return fract(sin(n * 78.233) * 43758.5453); }
vec4 burst(float i, float time, out vec3 color) {
  float t = time / 5.4 + i * .37 + .13, n = floor(t) + i * 31.;
  float k = roll(n + 3.);
  // it goes on for hours: some twenty seconds of it, and then a minute of night
  float lull = .8 * smoothstep(.5, .62, sin(time * .074 + 1.1));
  color = k < .34 ? vec3(1., .62, .22) : k < .56 ? vec3(1., .20, .16) : k < .74 ? vec3(.36, 1., .48) : k < .88 ? vec3(1., .34, .72) : vec3(.42, .62, 1.);
  return vec4(mix(-88., 88., roll(n + .5)), mix(-4., 26., roll(n + 7.)), fract(t) * 5.4, step(.45, roll(n + 11.)) * lull);
}`;
const PLACE = /* glsl */ `varying vec2 v; varying vec3 at; void main() { v = uv; vec4 p = modelMatrix * vec4(position, 1.); at = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`;
const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

/** Warm breath above something hot. It always turns to the camera, but stays upright. */
export function steam(at: [number, number, number], wide: number, high: number, strength = 0.4, color = 0xffffff): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, high).translate(0, high / 2, 0), new THREE.ShaderMaterial({
    uniforms: { time, strength: { value: strength }, tint: { value: new THREE.Color(color) }, seed: { value: at[0] * 0.37 } },
    vertexShader: /* glsl */ `varying vec2 v; void main() {
      v = uv; vec4 p = modelMatrix * vec4(0., 0., 0., 1.);
      vec2 to = normalize(cameraPosition.xz - p.xz);
      p.xyz += vec3(to.y, 0., -to.x) * position.x + vec3(0., 1., 0.) * position.y;
      gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: /* glsl */ `uniform float time, strength, seed; uniform vec3 tint; varying vec2 v; ${NOISE}
      void main() {
        float t = time * .55, y = v.y;
        float bend = (noise(vec2(y * 1.7 - t * .9, seed)) - .5) * y * 1.1;
        float x = (v.x - .5 - bend * .6) * 2.;
        vec2 p = vec2(x * 2.1 + seed, y * 3. - t * 1.5);
        float n = noise(p + 1.3 * noise(p * 1.6 + vec2(0., -t))) * .65 + .35 * noise(p * 3.1 - vec2(t * .3, t));
        float body = smoothstep(.95, .1, abs(x) / (.34 + .5 * y)) * smoothstep(0., .12, y) * pow(1. - y, 1.35);
        float a = body * smoothstep(.34, .82, n) * strength;
        gl_FragColor = vec4(tint, a);${END}}`,
    transparent: true, depthWrite: false,
  }));
  mesh.position.set(...at);
  mesh.userData.passing = true;
  mesh.renderOrder = 5;
  return mesh;
}

interface Layer { map: THREE.Texture; light: number }
/** The pictures called `layer-…` in the file of a place: how bright they are, and not to be seen where they lie. */
function layers(model: THREE.Object3D, scale: number): Record<string, Layer> {
  const out: Record<string, Layer> = {};
  for (const m of [...model.children] as THREE.Mesh[]) {
    if (!m.name.startsWith('layer-')) continue;
    const { map, color } = m.material as THREE.MeshBasicMaterial;
    map!.wrapS = map!.wrapT = THREE.RepeatWrapping;
    map!.anisotropy = 8;
    out[m.name.slice(6)] = { map: map!, light: color.r * scale };
    m.removeFromParent();
    m.geometry.dispose();
  }
  return out;
}

/** Spring in the north of Jiangsu, at the pace of a slow train. Lengths out there are in metres: see art/outside.py. */
function train(model: THREE.Object3D, scale: number): Life {
  const { far, mid, near, ground, sky } = layers(model, scale);
  for (const l of [far, mid, near, sky]) l.map.wrapT = THREE.ClampToEdgeWrapping;
  const horizon = { value: 0 };
  const out = new THREE.Mesh(new THREE.PlaneGeometry(900, 300), new THREE.ShaderMaterial({
    uniforms: {
      time, horizon, far: { value: far.map }, mid: { value: mid.map }, near: { value: near.map }, ground: { value: ground.map }, sky: { value: sky.map },
      light: { value: [far.light, mid.light, near.light, ground.light, sky.light] },
    },
    vertexShader: PLACE,
    fragmentShader: /* glsl */ `
      uniform sampler2D far, mid, near, ground, sky; uniform float time, horizon, light[5]; varying vec2 v; varying vec3 at;
      const float EYE = 7.; const float SPEED = 17.;
      vec3 above(float x, float e) {
        vec3 c = texture2D(sky, vec2(x * .16 + .18 + time * .0006, 1. - clamp(e / .84, .012, .99))).rgb * light[4];
        c = mix(vec3(dot(c, vec3(.3, .6, .1))), c * vec3(.90, 1., 1.14), 1.3);
        return mix(c, vec3(1.02, .90, .76), .6 * exp(-max(e, 0.) * 13.)) * 1.2;
      }
      vec4 strip(sampler2D s, vec2 d, float away, float period, float high) {
        float y = (EYE + d.y * away) / high;
        // a little out of focus, like what lies behind the other tables
        vec4 c = texture2D(s, vec2((d.x * away + time * SPEED) / period, 1. - clamp(y, .004, .998)), 1.4);
        c.a *= step(0., y) * step(y, 1.);
        return c;
      }
      void main() {
        vec3 w = at - cameraPosition;
        vec2 d = w.xy / -w.z; d.y -= horizon;
        vec3 haze = vec3(.96, .88, .78);
        vec3 c;
        if (d.y > 0.) c = above(d.x, atan(d.y));
        else {
          float away = EYE / max(-d.y, .0012);
          vec2 p = vec2(d.x * away + time * SPEED, away);
          vec4 g = texture2D(ground, vec2(p.x, -p.y) / 170., 1.);
          // water shows the sky, and what stands behind it
          vec2 m = vec2(d.x, -d.y);
          vec3 wet = above(d.x + .004 * sin(p.y * 3. + time * 2.), m.y) * .78;
          vec4 row = strip(mid, vec2(m.x, m.y - 2. * EYE / 270.), 270., 620., 30.);
          wet = mix(wet, row.rgb * light[1] * .6, row.a * .8 * step(p.y, 265.));
          c = mix(wet, g.rgb * light[3], smoothstep(.3, .7, g.a));
          c = mix(c, haze, 1. - exp(-away / 1500.));
        }
        vec4 s = strip(far, d, 950., 1800., 72.);
        c = mix(c, mix(s.rgb * light[0], haze, .36), s.a);
        s = strip(mid, d, 270., 620., 30.);
        c = mix(c, mix(s.rgb * light[1], haze, .10), s.a);
        s = strip(near, d, 95., 260., 15.);
        c = mix(c, s.rgb * light[2], s.a);
        // the sun is on its way down
        c *= mix(vec3(1.10, .98, .84), vec3(1.), smoothstep(-.02, .12, d.y));
        gl_FragColor = vec4(c, 1.);${END}}`,
  }));
  out.position.set(0, 20, -62);
  model.add(out, steam([-16.5, 9.6, -28], 9, 17, 0.5));
  // Whole trees pass before the sun now and then, rather than leaves that tremble.
  leaves.uDrift.value.set(46, 0, 0);
  return (base) => {
    // From above one would see nothing but sleepers. So the horizon always lies in the upper part of what the window shows.
    const pitch = Math.asin(base.getWorldDirection(way).y);
    const top = Math.tan(pitch + THREE.MathUtils.degToRad(base.fov / 2));
    const sill = -(base.position.y + 2) / (base.position.z + 48);
    horizon.value = top + (sill - top) * 0.3;
  };
}

/** How steeply one looks down at what lies `up` of the way from the far edge of the table to the upper edge of the picture. */
const way = new THREE.Vector3();
function slope(base: THREE.PerspectiveCamera, up: number): number {
  const top = Math.tan(Math.asin(base.getWorldDirection(way).y) + THREE.MathUtils.degToRad(base.fov / 2));
  const edge = -base.position.y / (base.position.z + 34.5);
  return edge + (top - edge) * up;
}
/**
 * From above the table one would see nothing but the ground behind it, so the whole view is moved up and down with the
 * camera: what lies at `height` in the file, in cm, is then `up` of the way from the table to the upper edge.
 */
function follow(model: THREE.Object3D, height: number, up: number): (base: THREE.PerspectiveCamera) => void {
  const sky = model.getObjectByName('sky')!;
  const { min, max } = new THREE.Box3().setFromObject(sky);
  const [below, above] = [min.y - sky.position.y, max.y - sky.position.y];
  return (base) => {
    const at = (up: number) => base.position.y + slope(base, up) * (base.position.z + 150);
    // it ends neither below the upper edge of a tall screen nor above the table
    sky.position.y = Math.min(Math.max(at(up) - height, at(1) + 3 - above), at(0) - 3 - below);
  };
}

/** Flakes between the edge of the table and the view behind it, the near ones large and soft. */
function snow(count: number): THREE.Points {
  const at = new Float32Array(count * 3), kind = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    at.set([(Math.random() - 0.5) * 2, Math.random(), Math.random() ** 1.4], i * 3);
    kind[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('kind', new THREE.BufferAttribute(kind, 1));
  const px = { value: 1000 };
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { time, px },
    vertexShader: /* glsl */ `attribute float kind; uniform float time, px; varying float a; void main() {
      float z = mix(-38., -142., position.z), fast = 7. + 6. * kind;
      vec3 p = vec3(position.x * (70. - z * .75), 0., z);
      p.x += 5. * sin(time * (.35 + .3 * kind) + kind * 40.) + 2. * sin(time * 1.1 + kind * 90.);
      p.y = mix(-95. + 45. * (1. - position.z), 75., fract(position.y - time * fast / 150.));
      vec4 e = viewMatrix * vec4(p, 1.);
      gl_Position = projectionMatrix * e;
      // a flake of 4 to 9 mm, and wider by what the lens makes of it
      float size = mix(.42, .9, fract(kind * 7.3)) + .55 * (1. - position.z);
      gl_PointSize = max(1.5, size * projectionMatrix[1][1] * px / -e.z);
      a = mix(.95, .42, 1. - position.z) * (.6 + .4 * kind); }`,
    fragmentShader: /* glsl */ `varying float a; void main() {
      float d = length(gl_PointCoord - .5) * 2.;
      gl_FragColor = vec4(vec3(.86, .92, 1.05), a * smoothstep(1., .45, d));${END}}`,
    transparent: true, depthWrite: false,
  }));
  points.frustumCulled = false;
  points.userData.passing = true;
  const size = new THREE.Vector2();
  points.onBeforeRender = (renderer) => void (px.value = renderer.getDrawingBufferSize(size).y / 2);
  return points;
}

/** Light that is not quite still, laid over what was painted: embers, a flame. */
function flicker(at: [number, number, number], wide: number, high: number, color: number, strength: number, flat = true): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), new THREE.ShaderMaterial({
    uniforms: { time, tint: { value: new THREE.Color(color) }, strength: { value: strength } },
    vertexShader: PLACE,
    fragmentShader: /* glsl */ `uniform float time, strength; uniform vec3 tint; varying vec2 v; ${NOISE}
      void main() {
        float d = length(v - .5) * 2.;
        float beat = .55 + .45 * noise(vec2(time * 1.7, 3.)) + .2 * (noise(vec2(time * 7., 9.)) - .5);
        gl_FragColor = vec4(tint * strength * beat * pow(max(0., 1. - d), 2.), 1.);${END}}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  mesh.position.set(...at);
  if (flat) mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 4;
  return mesh;
}

/** A yard in the snow at the blue hour, and a stove that is hot. */
function stove(model: THREE.Object3D): Life {
  model.add(snow(900), steam([33, 21, -22], 9, 22, 0.8), steam([-15, 4, -27.5], 7, 12, 0.6),
    flicker([35, 0.12, -14.5], 24, 20, 0xff5a18, 0.55), flicker([34.9, 5.4, -16.2], 11, 9, 0xff4a10, 0.85, false));
  return follow(model, -40, 0.62);
}

/**
 * A street of stalls after a shower. Three signs are a picture of their own, in the same place as the street: one
 * stands, one buzzes, one goes on and off.
 */
function market(model: THREE.Object3D, scale: number): Life {
  const { neon } = layers(model, scale);
  const sky = model.getObjectByName('sky') as THREE.Mesh;
  const signs = new THREE.Mesh(sky.geometry, new THREE.ShaderMaterial({
    uniforms: { time, map: { value: neon.map }, light: { value: neon.light } },
    vertexShader: PLACE,
    fragmentShader: /* glsl */ `uniform sampler2D map; uniform float time, light; varying vec2 v; ${NOISE}
      void main() {
        float beat = noise(vec2(floor(time * 18.), 1.));
        float buzz = 1. - step(.80, noise(vec2(time * .7, 5.))) * step(.45, beat) * .8;
        float slow = smoothstep(.0, .08, sin(time * 1.3) + .55);
        float on = v.x < .5 ? 1. : v.x < .625 ? .12 + .88 * slow : buzz;
        gl_FragColor = vec4(texture2D(map, v).rgb * light * on, 1.);${END}}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  signs.position.z = 0.5;
  signs.renderOrder = 1;
  sky.add(signs);
  // lamps of scooters that pass behind the tables, far out of focus
  const lamps = new THREE.Mesh(new THREE.PlaneGeometry(420, 40), new THREE.ShaderMaterial({
    uniforms: { time },
    vertexShader: PLACE,
    fragmentShader: /* glsl */ `uniform float time; varying vec2 v;
      float disc(vec2 p, float r) { return smoothstep(r, r * .72, length(p)); }
      void main() {
        vec2 p = (v - .5) * vec2(420., 40.);
        vec3 c = vec3(0.);
        for (int i = 0; i < 3; i++) {
          float k = float(i), way = i == 1 ? -1. : 1.;
          float x = way * (mod(time * (26. + 7. * k) + k * 260., 760.) - 380.), y = -4. - 5. * k + .5 * sin(time * 5. + k);
          c += vec3(1., .86, .62) * disc(p - vec2(x, y), 3.1) * .5 + vec3(1., .05, .03) * disc(p - vec2(x - way * 15., y + .8), 2.) * .55;
        }
        gl_FragColor = vec4(c, 1.);${END}}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  lamps.position.set(0, -52, 1);
  sky.add(lamps);
  model.add(steam([16, 7, -28], 15, 20, 0.5, 0xffe2cc), steam([-52, -12, -120], 44, 75, 0.34, 0xffb9c8), steam([64, -12, -125], 50, 80, 0.3, 0xffd9a8));
  // what shines are the signs, which hang above the eye
  return follow(model, -20, 0.42);
}

/** Leaves that come down from the tree, one here and one there. */
function falling(count: number): THREE.Points {
  const kind = new Float32Array(count * 3).map(() => Math.random());
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(kind, 3));
  const px = { value: 1000 };
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { time, px },
    vertexShader: /* glsl */ `uniform float time, px; varying vec3 k; varying vec2 turn; varying float a; void main() {
      k = position;
      float z = mix(-44., -140., k.z), t = time * (.055 + .03 * k.y) + k.x * 7., n = floor(t), f = fract(t);
      float at = fract(sin(n * 12.9898 + k.y * 78.233) * 43758.5453);
      // it swings from side to side on its way, and is not there all the time
      vec3 p = vec3((at * 1.5 - .95) * (62. - z * .62) + f * 26. + 6. * sin(f * 21. + k.x * 9.), 0., z);
      p.y = mix(72., -75., f) - 2.5 * abs(cos(f * 21. + k.x * 9.));
      float s = f * 17. + k.y * 20.;
      turn = vec2(cos(s), sin(s));
      a = step(.35, fract(at * 7.7));
      vec4 e = viewMatrix * vec4(p, 1.);
      gl_Position = projectionMatrix * e;
      gl_PointSize = a * 4.4 * projectionMatrix[1][1] * px / -e.z; }`,
    fragmentShader: /* glsl */ `varying vec3 k; varying vec2 turn; varying float a; void main() {
      vec2 p = (gl_PointCoord - .5) * 2.; p = vec2(p.x * turn.x + p.y * turn.y, p.y * turn.x - p.x * turn.y);
      float wide = .22 + .28 * abs(turn.y * turn.x * 2.), blur = .16 + .3 * k.z;
      float d = length(vec2(p.x * .95, p.y / wide * .8 + p.x * p.x * .4));
      vec3 c = mix(vec3(.62, .25, .03), vec3(1.05, .66, .12), fract(k.x * 5.7 + .3 * turn.x));
      gl_FragColor = vec4(c, smoothstep(1., 1. - blur * 2., d) * .95);${END}}`,
    transparent: true, depthWrite: false,
  }));
  points.frustumCulled = false;
  points.userData.passing = true;
  const size = new THREE.Vector2();
  points.onBeforeRender = (renderer) => void (px.value = renderer.getDrawingBufferSize(size).y / 2);
  return points;
}

/** Hens with their chicks, and sparrows: all in one draw call. Each stays near its place and has its own time. */
function flock({ map, light }: Layer): THREE.Mesh {
  // where, in cm on the picture behind; how large; 0 a hen, 1 a chick, 2 a sparrow; whose time it goes by, and how late
  const all: [number, number, number, number, number, number][] = [
    [-62, -73, 15, 0, 1, 0], [-54, -75, 6.5, 1, 1, 0.9], [-69, -77, 6.5, 1, 1, 1.6], [-46, -78, 6.5, 1, 1, 2.2], [-60, -80, 6.8, 1, 1, 2.9],
    [98, -73, 14.5, 0, 5, 0], [135, -70, 13.5, 0, 9, 0], [22, -70, 13, 0, 12, 0],
    [59, -31.6, 6, 2, 3, 0], [84.5, -32, 6, 2, 4, 0], [133, -31.5, 6, 2, 8, 0], [-16, -70, 6.5, 2, 7, 0], [-9, -72, 6.5, 2, 6, 0], [-22, -73, 6.5, 2, 14, 0],
  ];
  const g = new THREE.InstancedBufferGeometry();
  g.index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3));
  g.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap((b) => b.slice(0, 3))), 3));
  g.setAttribute('kind', new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap((b) => b.slice(3))), 3));
  g.instanceCount = all.length;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { time, map: { value: map }, light: { value: light } },
    vertexShader: /* glsl */ `attribute vec3 spot, kind; uniform float time; varying vec2 v, c; varying float on;
      float h(float n) { return fract(sin(n * 91.7) * 43758.5453); }
      void main() {
        float small = step(.5, kind.x), air = step(1.5, kind.x);
        float t = time / mix(6.5, 3.4, air) + kind.y * 3.7 - kind.z * .05, n = floor(t), f = fract(t);
        float range = mix(17., 3.2, air), a = h(n + kind.y) - .5, b = h(n + 1. + kind.y) - .5;
        float pace = mix(.55, .07, air), go = clamp(f / pace, 0., 1.);
        float walks = step(f, pace) * step(.12, abs(b - a));
        float x = spot.x + range * 2. * mix(a, b, go * go * (3. - 2. * go));
        float beat = floor(time * mix(1.5, 2.3, small) + kind.y * 5. + kind.z * 7.);
        float picks = step(.46, h(beat + kind.y + kind.z));
        float stepping = mod(floor(time * mix(3.6, 7., small) + kind.z), 2.);
        float cell = small < .5 ? mix(mix(3., 2., picks), stepping, walks) : air < .5 ? picks * (1. - walks) : 2. + picks * (1. - walks);
        float left = a > b ? 1. : 0.;
        vec2 p = position.xy;
        v = p;
        c = vec2((cell + mix(1. - p.x, p.x, left) * .98 + .01) / 4., (.99 - p.y * .98 + small) * .5);
        on = 1. - air;
        float hop = air * walks * 9. * go * (1. - go) + (1. - air) * walks * small * .7 * abs(sin(time * 15. + kind.z * 9.));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(x + (p.x - .5) * spot.z, spot.y + (p.y - .03) * spot.z + hop, 0., 1.);
      }`,
    fragmentShader: /* glsl */ `uniform sampler2D map; uniform float light; varying vec2 v, c; varying float on;
      void main() {
        vec4 b = texture2D(map, c);
        float shade = on * .42 * smoothstep(1., .2, length((v - vec2(.56, .05)) * vec2(2.3, 15.)));
        float a = b.a + shade * (1. - b.a);
        gl_FragColor = vec4(mix(vec3(.05, .03, .02), b.rgb * light, b.a / max(a, .001)), a);${END}}`,
    transparent: true, depthWrite: false,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * The picture behind a place, in which the wind moves what `mask` says in red. What it says in green is where the sun
 * lies, with the shade of leaves going over it, or water with light of the colour `glint` on it, or a sky with fireworks.
 */
function breeze(sky: THREE.Mesh, mask: THREE.Texture, scale: number, sway: number, green: 'SUN' | 'WATER' | 'FIRE' = 'SUN', glint = [1, 0.74, 0.46]) {
  const old = sky.material as THREE.MeshBasicMaterial;
  for (const t of [mask, old.map!]) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  sky.material = new THREE.ShaderMaterial({
    uniforms: { time, map: { value: old.map }, mask: { value: mask }, light: { value: old.color.r * scale }, sway: { value: sway }, glint: { value: glint } },
    defines: { [green]: 1 },
    vertexShader: PLACE,
    fragmentShader: /* glsl */ `uniform sampler2D map, mask; uniform float time, light, sway; uniform vec3 glint; varying vec2 v; ${NOISE} ${BURST}
      void main() {
        vec2 m = texture2D(mask, v).rg;
        vec2 p = v * vec2(2.5, 1.);
        float gust = .45 + .9 * noise(vec2(p.x * 1.3 - time * .35, 2.));
        vec2 by = vec2(sin(time * 1.15 + p.x * 9. + p.y * 5.) + .5 * sin(time * 2.7 + p.x * 31.), .45 * sin(time * 1.7 + p.x * 17.));
        vec2 to = v + m.r * sway * gust * by * vec2(.4, 1.);
        #ifdef WATER
          // ripples lie closer together the further away they are
          float wet = m.g * (1. - m.r), near = max(.004, v.y - .683);
          vec2 w = vec2(p.x * 9., 1.9 / (near + .045));
          float a = noise(w * vec2(1., 2.2) + vec2(time * .25, time * .9)) - .5, b = noise(w * vec2(2.3, 5.) + vec2(-time * .4, time * 1.3)) - .5;
          vec3 c = texture2D(map, to + wet * vec2(.0032, .030) * vec2(1., .55) * (a + .6 * b) * smoothstep(0., .12, near)).rgb * light;
          // the low sun, on the edge of a wave here and there
          float line = exp(-pow((p.x - 1.36) * 1.9, 2.));
          c += wet * glint * (.25 + .75 * line) * smoothstep(.02, .42, a * .7 + b * .75) * smoothstep(.01, .12, near) * .42;
          c *= 1. + wet * .10 * a;
          gl_FragColor = vec4(c, 1.);
        #elif defined(FIRE)
          vec3 c = texture2D(map, to).rgb * light, color;
          vec2 at = vec2(v.x * 410. - 205., 72. - v.y * 164.);
          for (int i = 0; i < 3; i++) {
            vec4 b = burst(float(i), time, color);
            float flash = b.w * exp(-b.z * 1.9) * smoothstep(0., .08, b.z);
            vec2 d = (at - b.xy) / 34.;
            c += color * flash * m.g * .26 * exp(-dot(d, d));
          }
          gl_FragColor = vec4(c, 1.);
        #else
        vec3 c = texture2D(map, to).rgb * light;
        vec2 q = p * 13. + vec2(time * .05, 0.) + .35 * gust * vec2(sin(time * .9 + p.y * 6.), cos(time * .7 + p.x * 4.));
        float leaf = smoothstep(.34, .66, noise(q) * .65 + .35 * noise(q * 2.3 + 7.));
        // what hangs in the light turns in it, what stands has shade going over it
        c *= 1. - m.g * (1. - leaf) * mix(.27, .2, m.r);
        gl_FragColor = vec4(c, 1.);
        #endif${END}}`,
  });
  old.dispose();
}

/** A farmhouse in autumn: the cloth on the line, the tree, hens, sparrows, smoke from the kitchen. */
function yard(model: THREE.Object3D, scale: number): Life {
  const { mask, flock: birds } = layers(model, scale);
  const sky = model.getObjectByName('sky') as THREE.Mesh;
  breeze(sky, mask.map, scale, 0.0085);
  const smoke = steam([24, 18, 1], 34, 52, 0.34, 0xe9e2da), them = flock(birds);
  them.position.z = -149;
  them.renderOrder = 1;
  sky.add(smoke, them);
  model.add(falling(16));
  return follow(model, -49, 0.5);
}

/** A boat, ducks and an egret, each with its picture in the water: one draw call. */
function fleet({ map, light }: Layer): THREE.Mesh {
  // where the water touches it, how wide; its place in the picture; 0 stands, 1 crosses the lake, 2 swims; whose time, and how late
  const BOAT = [0, 0, 0.75, 0.5], EGRET = [0.75, 0, 0.25, 0.5], DRAKE = [0, 0.5, 0.25, 0.5], DUCK = [0.25, 0.5, 0.25, 0.5], SMALL = [0.75, 0.5, 0.25, 0.5];
  const all: [[number, number, number], number[], [number, number, number]][] = [
    [[0, -58, 47], BOAT, [1, 0, 0]],
    [[42.5, -55.6, 8.5], EGRET, [0, 0, 0]], [[97, -56.4, 7.5], EGRET, [0, 1, 0]],
    [[-4, -68, 9], DRAKE, [2, 1, 0]], [[9, -70, 9], DUCK, [2, 1, 1.5]], [[17, -71, 6], SMALL, [2, 1, 3]], [[22, -69.5, 6], SMALL, [2, 1, 4]], [[25, -72, 6], SMALL, [2, 1, 5.2]],
    [[-38, -64, 7.5], DUCK, [2, 4, 0]], [[-46, -63, 7.5], DRAKE, [2, 4, 2]],
  ];
  const g = new THREE.InstancedBufferGeometry();
  g.index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -0.7, 0, 1, -0.7, 0, 1, 1, 0, 0, 1, 0]), 3));
  g.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap((b) => b[0])), 3));
  g.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap((b) => b[1])), 4));
  g.setAttribute('kind', new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap((b) => b[2])), 3));
  g.instanceCount = all.length;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { time, map: { value: map }, light: { value: light } },
    vertexShader: /* glsl */ `attribute vec3 spot, kind; attribute vec4 cell; uniform float time; varying vec2 v; varying vec4 c; varying float seed;
      void main() {
        v = position.xy; c = cell; seed = kind.y * 3. + kind.z;
        float crosses = step(.5, kind.x) * step(kind.x, 1.5), swims = step(1.5, kind.x);
        // the boat is in the middle of its way when one comes, and out of sight for a while at the end of it
        float t = time * .052 + kind.y * 2.1 - kind.z * .045;
        vec3 at = vec3(spot.x + swims * (26. * sin(t) + 9. * sin(t * 2.3)), spot.y + swims * (.9 * sin(t * 1.7) + .07 * sin(time * 1.9 + seed)), 0.);
        at.x += crosses * (300. - mod(time * 2.3 + 222., 600.));
        at.y += crosses * .12 * sin(time * .9);
        if (swims * (26. * cos(t) + 20.7 * cos(t * 2.3)) > 0.) v.x = 1. - v.x;
        float tilt = crosses * .008 * sin(time * .8);
        vec2 p = vec2(position.x - .5, position.y * cell.w / cell.z * .5) * spot.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(at.xy + p + vec2(0., p.x * tilt), 0., 1.);
      }`,
    fragmentShader: /* glsl */ `uniform sampler2D map; uniform float light, time; varying vec2 v; varying vec4 c; varying float seed; ${NOISE}
      void main() {
        float under = step(v.y, 0.), deep = max(0., -v.y);
        vec2 p = vec2(v.x, abs(v.y));
        p.x += under * (noise(vec2(deep * 26. + time * 1.6, seed)) - .5) * (.03 + .10 * deep) * .25 / c.z;
        p = clamp(p, .012, .988);
        vec4 b = texture2D(map, c.xy + vec2(p.x, 1. - p.y) * c.zw);
        b.a *= mix(1., .62 * smoothstep(.7, .1, deep), under);
        vec3 k = b.rgb * light * mix(1., .55, under);
        // a bright line where it parts the water
        float ring = smoothstep(.045, .0, abs(v.y + .01)) * smoothstep(.5, .32, abs(v.x - .5)) * .5;
        gl_FragColor = vec4(mix(k, vec3(1., .86, .7), ring * (1. - b.a * (1. - under))), max(b.a, ring * .6));${END}}`,
    transparent: true, depthWrite: false,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

/** A lake on a summer morning: willows, lotus, a boat that crosses, ducks. */
function lake(model: THREE.Object3D, scale: number): Life {
  const { mask, fleet: boats } = layers(model, scale);
  const sky = model.getObjectByName('sky') as THREE.Mesh;
  breeze(sky, mask.map, scale, 0.0075, 'WATER');
  const them = fleet(boats);
  them.position.z = -149;
  them.renderOrder = 1;
  sky.add(them);
  return follow(model, -50, 0.5);
}

/** Points that the vertex shader puts somewhere: `place` sets `p`, `size` in cm, and `tint`. */
function sparks(count: number, place: string, blur: number, more: Record<string, THREE.IUniform> = {}): THREE.Points {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3).map(() => Math.random()), 3));
  g.setAttribute('index', new THREE.BufferAttribute(new Float32Array(count).map((_, i) => i), 1));
  const px = { value: 1000 };
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { time, px, blur: { value: blur }, ...more },
    vertexShader: /* glsl */ `attribute float index; uniform float time, px; uniform sampler2D mask; varying vec3 tint; ${BURST}
      void main() {
        vec3 k = position, p; float size;
        ${place}
        vec4 e = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * e;
        gl_PointSize = size * projectionMatrix[1][1] * px / -e.z; }`,
    fragmentShader: /* glsl */ `uniform float blur; varying vec3 tint; void main() {
      gl_FragColor = vec4(tint * smoothstep(1., 1. - blur, length(gl_PointCoord - .5) * 2.), 1.);${END}}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  points.frustumCulled = false;
  points.userData.passing = true;
  const size = new THREE.Vector2();
  points.onBeforeRender = (renderer) => void (px.value = renderer.getDrawingBufferSize(size).y / 2);
  return points;
}

/** Night in a town on a canal: windows in the water, little lights that float on it, fireflies; the lantern is not quite still. */
function lamp(model: THREE.Object3D, scale: number): Life {
  const { mask } = layers(model, scale);
  const sky = model.getObjectByName('sky') as THREE.Mesh;
  breeze(sky, mask.map, scale, 0.006, 'WATER', [0.07, 0.055, 0.045]);
  const afloat = sparks(26, /* glsl */ `
    // every second one is the picture of the one before it in the water
    float n = floor(index / 2.), under = mod(index, 2.), deep = roll(n + .3);
    p = vec3(mod(roll(n) * 420. + time * (.9 + .5 * deep), 420.) - 210., mix(-61., -84., deep * deep), -149.);
    size = mix(2.2, 5.2, deep * deep);
    p.y += .12 * sin(time * 1.3 + n) - under * size * .62;
    p.x += under * .25 * sin(time * 2.1 + n * 3.);
    float beat = .85 + .15 * sin(time * (3. + deep) + n * 5.);
    tint = mix(vec3(1.5, .62, .26), vec3(1.4, .40, .34), roll(n + .7)) * beat * mix(1., .28, under);`, 0.5);
  const flies = sparks(18, /* glsl */ `
    float z = mix(-42., -128., k.z), n = index;
    p = vec3((k.x - .5) * (110. - z) + 7. * sin(time * .23 + n) + 3. * sin(time * .61 + n * 2.), mix(-30., 22., k.y) * (.3 - z / 150.) + 3. * sin(time * .37 + n * 4.), z);
    float on = smoothstep(.25, .95, sin(time * (.7 + .5 * k.y) + n * 2.4));
    size = mix(.9, 1.7, k.x);
    tint = vec3(.72, 1., .22) * on * .9;`, 0.95);
  afloat.renderOrder = 1;
  sky.add(afloat);
  model.add(flies, flicker([-27, 9.5, -25.4], 15, 18, 0xff8a30, 0.28, false), flicker([-25, 0.12, -22], 34, 24, 0xff7a24, 0.10));
  return follow(model, -47, 0.5);
}

/** New Year's Eve: lanterns that sway, fireworks over the roofs, sparklers in the yard. */
function feast(model: THREE.Object3D, scale: number): Life {
  const { mask } = layers(model, scale);
  const sky = model.getObjectByName('sky') as THREE.Mesh;
  breeze(sky, mask.map, scale, 0.005, 'FIRE');
  const rockets = sparks(330, /* glsl */ `
    float i = mod(index, 3.), n = floor(index / 3.);
    vec3 color; vec4 b = burst(i, time, color);
    // directions spread over a ball, seen from the side
    float up = k.x * 2. - 1., a = k.y * 6.2832;
    vec2 d = vec2(cos(a) * sqrt(1. - up * up), up) * mix(.86, 1.05, k.z);
    float out_ = 1. - exp(-b.z * 2.3);
    p = vec3(b.xy + d * 25. * out_ - vec2(0., 1.5 * b.z * b.z), -149.2);
    float seen = texture2D(mask, vec2((p.x + 205.) / 410., (72. - p.y) / 164.)).g;
    float left = smoothstep(2.9, .7, b.z + k.z * .7) * b.w * smoothstep(0., .05, b.z);
    size = mix(2.4, 1.5, out_) * step(.001, left);
    tint = mix(color, vec3(1., .9, .7), .5 * exp(-b.z * 2.5)) * left * seen * (.62 + .5 * step(1.4, b.z) * sin(time * 30. + k.x * 50.));`, 0.6, { mask: { value: mask.map } });
  rockets.renderOrder = 1;
  const sparklers = sparks(54, /* glsl */ `
    float i = mod(index, 3.), t = time * 2.6 + k.x * 9., f = fract(t), a = roll(floor(t) + index) * 6.2832;
    vec2 at = i < .5 ? vec2(-37.1, -50.5) : i < 1.5 ? vec2(34.3, -53.2) : vec2(44.7, -49.2);
    p = vec3(at + vec2(cos(a), sin(a)) * f * mix(2., 6.5, k.y) - vec2(0., 2. * f * f), -149.1);
    size = mix(1.5, .8, f);
    tint = vec3(.95, .60, .29) * (1. - f);`, 0.7);
  sparklers.renderOrder = 1;
  sky.add(rockets, sparklers);
  model.add(steam([-16.5, 9, -28.5], 9, 18, 0.35));
  return follow(model, -34, 0.5);
}

const LIVES: Record<string, (model: THREE.Object3D, scale: number) => Life> = { yard, lamp, feast, lake, train, stove, market };
/** Gives a place what moves in it. */
export function enliven(place: string, model: THREE.Object3D, scale: number): Life | null {
  leaves.uDrift.value.set(0, 0, 0);
  return LIVES[place]?.(model, scale) ?? null;
}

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
        return mix(c, vec3(.70, .87, 1.06), .5 * exp(-max(e, 0.) * 11.)) * 1.2;
      }
      vec4 strip(sampler2D s, vec2 d, float away, float period, float high) {
        float y = (EYE + d.y * away) / high;
        vec4 c = texture2D(s, vec2((d.x * away + time * SPEED) / period, 1. - clamp(y, .004, .998)));
        c.a *= step(0., y) * step(y, 1.);
        return c;
      }
      void main() {
        vec3 w = at - cameraPosition;
        vec2 d = w.xy / -w.z; d.y -= horizon;
        vec3 haze = vec3(.74, .85, .98);
        vec3 c;
        if (d.y > 0.) c = above(d.x, atan(d.y));
        else {
          float away = EYE / max(-d.y, .0012);
          vec2 p = vec2(d.x * away + time * SPEED, away);
          vec4 g = texture2D(ground, vec2(p.x, -p.y) / 170.);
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

const LIVES: Record<string, (model: THREE.Object3D, scale: number) => Life> = { train, stove, market };
/** Gives a place what moves in it. */
export function enliven(place: string, model: THREE.Object3D, scale: number): Life | null {
  leaves.uDrift.value.set(0, 0, 0);
  return LIVES[place]?.(model, scale) ?? null;
}

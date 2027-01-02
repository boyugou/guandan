// What moves in a place by itself: the country behind the window of a train, steam, snow, lights. All of it is drawn by
// the graphics chip from one number, the time, so it costs next to nothing and stands still when that does.

import * as THREE from 'three';
import { leaves } from './light';

/** `base` is where the camera stands but for its swaying. */
export type Life = (base: THREE.PerspectiveCamera) => void;

const time = { get value() { return leaves.uWind.value.z; } };
/** The last bomb that came down: how far to the right, when, and how hard, from 0 to 1. What a place answers comes from this alone. */
export const struck = { value: new THREE.Vector3(0, -100, 0) };
/** The same for what takes longer: a new bomb does not call back birds that are in the air. */
export const scared = { value: new THREE.Vector3(0, -100, 0) };
/** Needs `time`. `since`: seconds after it; `jolt`: what is left of it. */
const STRUCK = /* glsl */ `
uniform vec3 struck;
float since() { return max(0., time - struck.y); }
float jolt(float fast) { return struck.z * exp(-since() * fast); }`;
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
  // the fourth answers a bomb, and goes up behind whoever has played it
  if (i > 2.5) { color = vec3(1., .66, .24); return vec4(struck.x * 2.2, 15., max(0., time - struck.y - .1), step(.001, struck.z) * step(time - struck.y, 4.) * (.55 + .6 * struck.z)); }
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
    uniforms: { time, struck, strength: { value: strength }, tint: { value: new THREE.Color(color) }, seed: { value: at[0] * 0.37 } },
    vertexShader: /* glsl */ `varying vec2 v; void main() {
      v = uv; vec4 p = modelMatrix * vec4(0., 0., 0., 1.);
      vec2 to = normalize(cameraPosition.xz - p.xz);
      p.xyz += vec3(to.y, 0., -to.x) * position.x + vec3(0., 1., 0.) * position.y;
      gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: /* glsl */ `uniform float time, strength, seed; uniform vec3 tint; varying vec2 v; ${NOISE} ${STRUCK}
      void main() {
        float t = time * .55, y = v.y;
        float bend = (noise(vec2(y * 1.7 - t * .9, seed)) - .5) * y * (1.1 + 2.2 * jolt(1.1));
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
        vec4 c = texture2D(s, vec2((d.x * away + time * SPEED) / period, 1. - clamp(y, .004, .998)), 1.9);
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
          vec4 g = texture2D(ground, vec2(p.x, -p.y) / 170., 1.6);
          // water shows the sky, and what stands behind it
          vec2 m = vec2(d.x, -d.y);
          vec3 wet = above(d.x + .004 * sin(p.y * 3. + time * 2.), m.y) * .78;
          vec4 row = strip(mid, vec2(m.x, m.y - 2. * EYE / 270.), 270., 620., 30.);
          wet = mix(wet, row.rgb * light[1] * .6, row.a * .8 * step(p.y, 265.));
          c = mix(wet, g.rgb * light[3], smoothstep(.3, .7, g.a));
          c = mix(c, haze, 1. - exp(-away / 620.));
        }
        vec4 s = strip(far, d, 950., 1800., 72.);
        c = mix(c, mix(s.rgb * light[0], haze, .60), s.a);
        s = strip(mid, d, 270., 620., 30.);
        c = mix(c, mix(s.rgb * light[1], haze, .30), s.a);
        s = strip(near, d, 95., 260., 15.);
        c = mix(c, mix(s.rgb * light[2], haze, .10), s.a);
        // the sun is on its way down
        c *= mix(vec3(1.10, .98, .84), vec3(1.), smoothstep(-.02, .12, d.y));
        gl_FragColor = vec4(c, 1.);${END}}`,
  }));
  out.position.set(0, 20, -62);
  // another train on the next track: it is there and gone
  const other = new THREE.Mesh(new THREE.PlaneGeometry(190, 62), new THREE.ShaderMaterial({
    uniforms: { time, struck },
    vertexShader: PLACE,
    fragmentShader: /* glsl */ `uniform float time; varying vec2 v; ${STRUCK}
      void main() {
        // cars of 26 m, whose windows run into one band at this speed
        float t = since() - .12, x = v.x * 190. + 900. * t, car = fract(x / 380.);
        float in_ = smoothstep(0., .14, t - v.x * -.05 - .12) * (1. - smoothstep(1.25, 1.42, t + v.x * .05));
        float pane = .62 * smoothstep(.03, .10, car) * smoothstep(.97, .90, car);
        float y = v.y, band = smoothstep(.34, .37, y) * smoothstep(.76, .73, y);
        vec3 c = mix(vec3(.80, .83, .85), vec3(.10, .28, .46), smoothstep(.20, .22, y) * smoothstep(.30, .28, y)) * (.62 + .4 * y);
        c = mix(c, mix(vec3(.16, .17, .18), vec3(1.02, .84, .56), .62) * (.9 + .1 * sin(x * .02)), band * pane * .9);
        gl_FragColor = vec4(c, in_ * .97);${END}}`,
    transparent: true, depthWrite: false,
  }));
  other.position.set(0, 14, -60);
  other.renderOrder = 1;
  model.add(other, out, steam([-16.5, 9.6, -28], 9, 17, 0.5));
  // Whole trees pass before the sun now and then, rather than leaves that tremble.
  leaves.uDrift.value.set(46, 0, 0);
  return (base) => {
    const t = time.value - struck.value.y;
    other.visible = struck.value.z > 0.45 && t > 0 && t < 1.8;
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

/** Flakes between the edge of the table and the view behind it, the near ones large and soft. `slides`: what comes off the roof when a bomb shakes it. */
function snow(count: number, slides = false): THREE.Points {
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
    uniforms: { time, struck, px },
    defines: slides ? { SLIDES: 1 } : {},
    vertexShader: /* glsl */ `attribute float kind; uniform float time, px; ${STRUCK} varying float a; void main() {
      float z = mix(-38., -142., position.z), fast = 7. + 6. * kind;
      vec3 p = vec3(position.x * (70. - z * .75), 0., z);
      p.x += 5. * sin(time * (.35 + .3 * kind) + kind * 40.) + 2. * sin(time * 1.1 + kind * 90.);
      p.y = mix(-95. + 45. * (1. - position.z), 75., fract(position.y - time * fast / 150.));
      #ifdef SLIDES
        // along the eaves, one stretch after the other, and it turns to powder on its way
        float f = since() - .15 - .9 * abs(position.x - struck.x * .01) - .5 * kind, at = fract(kind * 17.3);
        // one half from the roof over the yard, one half from the eaves above, just behind the table
        float near = step(.5, fract(kind * 5.7));
        z = mix(-128., -37. - 6. * at, near);
        p = vec3(position.x * mix(150., 62., near) + 7. * sin(kind * 90.) * f, mix(66., 34., near) - mix(52., 30., near) * f * f * (.45 + .25 * at), z);
      #endif
      vec4 e = viewMatrix * vec4(p, 1.);
      gl_Position = projectionMatrix * e;
      // a flake of 4 to 9 mm, and wider by what the lens makes of it
      float size = mix(.42, .9, fract(kind * 7.3)) + .55 * (1. - position.z);
      gl_PointSize = max(1.5, size * projectionMatrix[1][1] * px / -e.z);
      a = mix(.95, .42, 1. - position.z) * (.6 + .4 * kind);
      #ifdef SLIDES
        gl_PointSize *= 1.6 + 2.4 * at;
        a = step(0., f) * smoothstep(2.1, .7, f) * .5 * min(1., struck.z * 1.3);
      #endif
    }`,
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
    uniforms: { time, struck, tint: { value: new THREE.Color(color) }, strength: { value: strength } },
    vertexShader: PLACE,
    fragmentShader: /* glsl */ `uniform float time, strength; uniform vec3 tint; varying vec2 v; ${NOISE} ${STRUCK}
      void main() {
        float d = length(v - .5) * 2.;
        float beat = .55 + .45 * noise(vec2(time * 1.7, 3.)) + .2 * (noise(vec2(time * 7., 9.)) - .5);
        // it ducks, and then flares up
        float gust = jolt(1.5);
        beat *= 1. - .7 * struck.z * exp(-pow((since() - .12) * 9., 2.)) + 1.5 * gust * smoothstep(.1, .5, since()) * (.8 + .2 * sin(time * 16.));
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
  // embers that fly up from the grate
  const embers = sparks(46, /* glsl */ `
    float f = (since() - .1 - .5 * k.x) / (.8 + 1.1 * k.y), on = step(0., f) * step(f, 1.) * step(k.z * .8, struck.z);
    p = vec3(37. + (k.x - .5) * 15. + 5. * f * sin(f * 7. + k.y * 40.), 15. + 34. * f * (1.2 - .4 * f) * (.5 + .8 * k.y), -23. + 5. * (k.y - .5));
    size = .55 * (1. - .5 * f) * on;
    tint = mix(vec3(1., .34, .05), vec3(.9, .09, .01), f) * (1. - f) * on;`, 0.7);
  model.add(embers, snow(240, true), snow(900), steam([33, 21, -22], 9, 22, 0.8), steam([-15, 4, -27.5], 7, 12, 0.6),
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
    uniforms: { time, struck, map: { value: neon.map }, light: { value: neon.light } },
    vertexShader: PLACE,
    fragmentShader: /* glsl */ `uniform sampler2D map; uniform float time, light; varying vec2 v; ${NOISE} ${STRUCK}
      void main() {
        float beat = noise(vec2(floor(time * 5.), 1.));
        float buzz = 1. - step(.80, noise(vec2(time * .7, 5.))) * step(.45, beat) * .8;
        float slow = smoothstep(.0, .08, sin(time * 1.3) + .55);
        float on = v.x < .5 ? 1. : v.x < .625 ? .12 + .88 * slow : buzz;
        // the mains give way for a moment, and everything comes back brighter
        float t = since() - .09 * v.x;
        on = on * (1. - struck.z * .85 * (smoothstep(.03, .08, t) * smoothstep(.34, .26, t) + smoothstep(.58, .66, t) * smoothstep(1.05, .92, t))) + .9 * jolt(1.1) * smoothstep(.7, 1.1, since());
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

/** Leaves that come down from the tree, one here and one there. `shaken`: many at once, when a bomb has shaken it. */
function falling(count: number, shaken = false): THREE.Points {
  const kind = new Float32Array(count * 3).map(() => Math.random());
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(kind, 3));
  const px = { value: 1000 };
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { time, struck, px },
    defines: shaken ? { SHAKEN: 1 } : {},
    vertexShader: /* glsl */ `uniform float time, px; ${STRUCK} varying vec3 k; varying vec2 turn; varying float a; void main() {
      k = position;
      float z = mix(-44., -140., k.z), t = time * (.055 + .03 * k.y) + k.x * 7., n = floor(t), f = fract(t);
      #ifdef SHAKEN
        f = (since() - .05 - .7 * k.x) / (2.6 + 1.8 * k.y); n = floor(struck.y);
      #endif
      float at = fract(sin(n * 12.9898 + k.y * 78.233) * 43758.5453);
      // it swings from side to side on its way, and is not there all the time
      vec3 p = vec3((at * 1.5 - .95) * (62. - z * .62) + f * 26. + 6. * sin(f * 21. + k.x * 9.), 0., z);
      p.y = mix(72., -75., f) - 2.5 * abs(cos(f * 21. + k.x * 9.));
      #ifdef SHAKEN
        // every second one comes down on the table, beside where one plays, lies there for a moment and is gone
        if (fract(k.z * 31.) < .5) {
          f = (since() - .05 - .8 * k.x) / (1.3 + .7 * k.y);
          float side = fract(k.y * 13.) < .5 ? -1. : 1.;
          p = vec3(side * mix(15., 46., at) + 4. * sin(f * 9. + k.x * 9.) * (1. - min(f, 1.)), mix(44., .5, min(f, 1.)), mix(-33., -14., fract(k.y * 5.3)));
          f = min(f, 1.) + max(0., f - 1.) * .0001 - step(2.1, f) * 9.;
        }
      #endif
      float s = f * 17. + k.y * 20.;
      turn = vec2(cos(s), sin(s));
      a = step(.35, fract(at * 7.7));
      #ifdef SHAKEN
        a = step(0., f) * step(f, 1.001) * step(k.z * .9, struck.z);
      #endif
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
    uniforms: { time, struck, scared, map: { value: map }, light: { value: light } },
    vertexShader: /* glsl */ `attribute vec3 spot, kind; uniform float time; uniform vec3 scared; varying vec2 v, c; varying float on; ${STRUCK}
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
        // a bomb: the sparrows are up and away, and come back one by one
        float flight = (time - scared.y - .25 * h(kind.y)) / (6.5 + 3. * h(kind.y + 3.));
        float gone = air * smoothstep(.0, .16, flight) * (1. - smoothstep(.80, 1., flight)) * step(.001, scared.z), side = h(kind.y + 5.) < .5 ? -1. : 1.;
        if (gone > 0.) cell = 2., left = (flight < .5 ? side : -side) < 0. ? 1. : 0.;
        vec2 p = position.xy;
        v = p;
        c = vec2((cell + mix(1. - p.x, p.x, left) * .98 + .01) / 4., (.99 - p.y * .98 + small) * .5);
        on = 1. - air;
        float hop = air * walks * 9. * go * (1. - go) + (1. - air) * walks * small * .7 * abs(sin(time * 15. + kind.z * 9.));
        hop += (1. - air) * spot.z * .55 * jolt(2.2) * abs(sin(since() * 8. + kind.z));
        float flap = gone > 0. ? 1. + .45 * sin(time * 46. + kind.y) : 1.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(x + side * gone * (70. + 60. * h(kind.y + 7.)) + (p.x - .5) * spot.z, spot.y + 95. * gone * gone + 6. * gone + (p.y - .03) * spot.z * flap + hop, 0., 1.);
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
    uniforms: { time, struck, map: { value: old.map }, mask: { value: mask }, light: { value: old.color.r * scale }, sway: { value: sway }, glint: { value: glint } },
    defines: { [green]: 1, GUST: green === 'FIRE' ? '5.5' : '2.' },
    vertexShader: PLACE,
    fragmentShader: /* glsl */ `uniform sampler2D map, mask; uniform float time, light, sway; uniform vec3 glint; varying vec2 v; ${NOISE} ${STRUCK} ${BURST}
      void main() {
        vec2 m = texture2D(mask, v).rg;
        vec2 p = v * vec2(2.5, 1.);
        float gust = .45 + .9 * noise(vec2(p.x * 1.3 - time * .35, 2.)) + GUST * jolt(.8) * smoothstep(0., .25, since());
        vec2 by = vec2(sin(time * 1.15 + p.x * 9. + p.y * 5.) + .5 * sin(time * 2.7 + p.x * 31.), .45 * sin(time * 1.7 + p.x * 17.));
        vec2 to = v + m.r * sway * gust * by * vec2(.4, 1.);
        #ifdef WATER
          // ripples lie closer together the further away they are
          float wet = m.g * (1. - m.r), near = max(.004, v.y - .683);
          // a ring that runs out from below the table, and waves behind it
          float away = length((v - vec2(.5 + struck.x / 410., .80)) * vec2(2.5, 5.)), front = away - since() * .42;
          float ring = sin(front * 70.) * exp(-front * front * 22.) * jolt(.75) * step(.001, since());
          vec2 w = vec2(p.x * 9., 1.9 / (near + .045));
          float a = noise(w * vec2(1., 2.2) + vec2(time * .25, time * .9)) - .5, b = noise(w * vec2(2.3, 5.) + vec2(-time * .4, time * 1.3)) - .5;
          vec3 c = texture2D(map, to + wet * vec2(.0032, .030) * vec2(1., .55) * ((a + .6 * b) * (1. + 1.2 * jolt(.5)) + 1.1 * ring) * smoothstep(0., .12, near)).rgb * light;
          // the low sun, on the edge of a wave here and there
          float line = exp(-pow((p.x - 1.36) * 1.9, 2.));
          c += wet * glint * (.25 + .75 * line) * smoothstep(.02, .42, a * .7 + b * .75) * smoothstep(.01, .12, near) * .42;
          c *= 1. + wet * (.10 * a + .30 * ring);
          gl_FragColor = vec4(c, 1.);
        #elif defined(FIRE)
          vec3 c = texture2D(map, to).rgb * light, color;
          vec2 at = vec2(v.x * 410. - 205., 72. - v.y * 164.);
          for (int i = 0; i < 4; i++) {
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
  const passing = shadows(), follows = follow(model, -49, 0.5);
  model.add(falling(16), falling(54, true), passing);
  return (base) => {
    passing.visible = time.value - scared.value.y < 2.2 && scared.value.z > 0;
    follows(base);
  };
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
    uniforms: { time, struck, map: { value: map }, light: { value: light } },
    vertexShader: /* glsl */ `attribute vec3 spot, kind; attribute vec4 cell; uniform float time; ${STRUCK} varying vec2 v; varying vec4 c; varying float seed;
      void main() {
        v = position.xy; c = cell; seed = kind.y * 3. + kind.z;
        float crosses = step(.5, kind.x) * step(kind.x, 1.5), swims = step(1.5, kind.x);
        // the boat is in the middle of its way when one comes, and out of sight for a while at the end of it
        float t = time * .052 + kind.y * 2.1 - kind.z * .045;
        vec3 at = vec3(spot.x + swims * (26. * sin(t) + 9. * sin(t * 2.3)), spot.y + swims * (.9 * sin(t * 1.7) + .07 * sin(time * 1.9 + seed)), 0.);
        at.x += crosses * (300. - mod(time * 2.3 + 222., 600.));
        at.y += crosses * .12 * sin(time * .9);
        // ducks hurry off and bob on the wave
        at.x += swims * sign(at.x - struck.x + .01) * 7. * (1. - exp(-since() * 1.6)) * jolt(.3);
        at.y += (swims * .8 + crosses * .35) * jolt(.7) * sin(since() * 5. - abs(at.x) * .05);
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
    uniforms: { time, struck, px, blur: { value: blur }, ...more },
    vertexShader: /* glsl */ `attribute float index; uniform float time, px; uniform sampler2D mask; varying vec3 tint; ${STRUCK} ${BURST}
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
    // all of them light up and rise
    p.y += 15. * (1. - exp(-since() * 1.2)) * jolt(.45);
    float on = max(smoothstep(.25, .95, sin(time * (.7 + .5 * k.y) + n * 2.4)), smoothstep(0., .5, since()) * min(1., 1.6 * jolt(.5)));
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
  // each ray is four points that follow one another
  const rockets = sparks(4 * 64 * 4, /* glsl */ `
    float i = mod(index, 4.), n = floor(index / 16.), late = floor(mod(index, 16.) / 4.);
    vec3 color; vec4 b = burst(i, time, color);
    // directions spread over a ball, seen from the side
    float up = roll(n + i * 7. + .1) * 2. - 1., a = roll(n + i * 7. + .6) * 6.2832, own = roll(n + i * 7. + .9), big = step(2.5, i);
    vec2 d = vec2(cos(a) * sqrt(1. - up * up), up) * mix(.80, 1.05, own);
    float age = max(0., b.z - late * .085), out_ = 1. - exp(-age * 2.3);
    p = vec3(b.xy + d * mix(25., 34., big) * out_ - vec2(0., 1.5 * age * age), -149.2);
    float seen = texture2D(mask, vec2((p.x + 205.) / 410., (72. - p.y) / 164.)).g;
    float left = smoothstep(2.9, .7, b.z + own * .7) * b.w * smoothstep(0., .05, b.z) * exp(-late * .75);
    size = mix(3., 1.7, out_) * (1. - .13 * late) * step(.001, left);
    tint = mix(color, vec3(1., .9, .7), .5 * exp(-b.z * 2.5)) * left * seen * (.8 + .5 * step(1.4, b.z) * sin(time * 30. + own * 50.));`, 0.7, { mask: { value: mask.map } });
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

/** How hard it rains, from 0 to 1, for the place that has rain. */
export const weather = { value: 0.7 };

/**
 * An evening with rain behind the window. Drops stand on the glass and grow, some run down and leave a wet line; in
 * each of them one sees the town upside down. `mask` says in red where there is glass, in green what hangs and sways.
 */
function desk(model: THREE.Object3D, scale: number): Life {
  const { mask } = layers(model, scale);
  const sky = model.getObjectByName('sky') as THREE.Mesh, old = sky.material as THREE.MeshBasicMaterial;
  for (const t of [mask.map, old.map!]) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  sky.material = new THREE.ShaderMaterial({
    uniforms: { time, struck, weather, map: { value: old.map }, mask: { value: mask.map }, light: { value: old.color.r * scale } },
    vertexShader: PLACE,
    fragmentShader: /* glsl */ `uniform sampler2D map, mask; uniform float time, light, weather; varying vec2 v; ${NOISE} ${STRUCK}
      // how far to look aside, and how wet the line behind it is
      vec3 running(vec2 p, float n, float seed) {
        vec2 q = p * vec2(n, n * .15);
        float col = floor(q.x), h = hash(vec2(col, seed));
        // it stops, and goes on
        q.y -= time * (.045 + .075 * h) + .045 * sin(time * (.9 + h) + h * 40.) + h * 9.;
        float row = floor(q.y), own = hash(vec2(col + seed, row));
        if (own > weather * .62) return vec3(0.);
        vec2 f = vec2(fract(q.x), fract(q.y));
        float size = .0062 + .0070 * hash(vec2(row, col + seed * 2.));
        float x = .5 + .5 * (hash(vec2(col, row + seed)) - .5) + .07 * sin(p.y * 42. + h * 9.) + .04 * sin(p.y * 97.);
        vec2 d = (f - vec2(x, .84)) / vec2(n, n * .15);
        float drop = smoothstep(size, size * .55, length(d * vec2(1., d.y < 0. ? .62 : 1.)));
        float line = smoothstep(size * .75, size * .25, abs(d.x)) * step(d.y, 0.) * smoothstep(.02, .55, f.y);
        // small ones stay behind in the line
        float bead = fract(p.y * 46. + h * 5.) - .5, one = smoothstep(.0042, .0018, length(vec2(d.x, bead / 46.))) * line;
        return vec3(d / size * drop + vec2(d.x, bead / 46.) / .0042 * one * (1. - drop), max(line * .6, max(drop, one)));
      }
      vec3 standing(vec2 p, float n, float seed) {
        vec2 q = p * n, id = floor(q), f = fract(q) - .5;
        float a = hash(id + seed), b = hash(id.yx + seed + 3.), t = time * (.018 + .03 * b) + a * 7., age = fract(t);
        float there = step(hash(id + floor(t) + seed), .25 + .6 * weather);
        vec2 d = f - (vec2(a, b) - .5) * .55;
        float size = (.10 + .24 * fract(a * 31.) * fract(b * 17.)) * smoothstep(0., .25, age) * smoothstep(1., .93, age);
        float drop = smoothstep(size, size * .6, length(d)) * there;
        return vec3(d / max(size, .01) * drop, drop);
      }
      void main() {
        vec2 m = texture2D(mask, v).rg, p = v * vec2(2.5, 1.);
        vec3 w = vec3(0.);
        if (m.r > .02) {
          w = running(p, 17., 1.);
          vec3 b = running(p + .37, 11., 5.);
          if (b.z > w.z) w = b;
          b = standing(p, 34., 2.);
          if (b.z > w.z) w = b;
          b = standing(p, 71., 7.);
          if (b.z > w.z) w = b;
        }
        // paper birds and the curtain: the window is not quite tight, and a bomb makes wind
        vec2 by = vec2(sin(time * 1.1 + p.x * 7.) + .5 * sin(time * 2.3 + p.x * 23.), 0.) * (.35 + 2.6 * jolt(.7) * smoothstep(0., .3, since()));
        vec2 to = v + m.g * .0022 * by, aside = v - w.xy * vec2(.4, 1.) * .085;
        vec3 c = texture2D(map, to).rgb, far = texture2D(map, aside).rgb;
        float clear = w.z * texture2D(mask, aside).r * m.r;
        // a drop is dark above and bright below
        c = mix(c, far * (1.12 + .42 * w.y) + .012, clear);
        // threads of rain in the light of the street
        float fall = noise(vec2(p.x * 190. + p.y * 9., p.y * 5. - time * 9.)) * noise(vec2(p.x * 61. + p.y * 5., p.y * 2.6 - time * 6.));
        c += m.r * weather * vec3(.10, .12, .17) * smoothstep(.50, .85, fall) * (1. - clear) * .5;
        gl_FragColor = vec4(c * light, 1.);${END}}`,
  });
  old.dispose();
  // in the ball of glass it snows a little all the time; a bomb whirls all of it up
  const flakes = sparks(150, /* glsl */ `
    float up = struck.z * exp(-max(0., since() - .4) * .28) * smoothstep(0., .25, since());
    float on = step(k.z, .16 + 1.3 * up), spin = time * .12 + 15. * (1. - exp(-since() * .55)) * struck.z * (.6 + .7 * k.y);
    float fall = fract(k.x * 7.3 + k.y - time * (.045 + .05 * k.y)), y = mix(-1.5, 3.3, fall) + up * .5 * sin(time * 3. + index);
    float wide = sqrt(max(0., 3.45 * 3.45 - y * y)) * sqrt(fract(k.z * 13.7));
    float a = k.x * 6.2832 + spin;
    p = vec3(-14.5 + wide * cos(a), 5.75 + clamp(y, -1.6, 3.3), -30. + wide * sin(a));
    // in front of the glass, or one would not see it
    p += normalize(cameraPosition - p) * 7.;
    size = (.075 + .085 * k.y) * on * smoothstep(0., .12, fall) * smoothstep(1., .9, fall);
    tint = vec3(.86, .92, 1.) * (.45 + .35 * sin(a)) * 1.3;`, 0.6);
  // and throws spots of light all over the desk, weak before the hand; no more than three a second pass over one point
  const spots = new THREE.Mesh(new THREE.PlaneGeometry(150, 76), new THREE.ShaderMaterial({
    uniforms: { time, struck },
    vertexShader: PLACE,
    fragmentShader: /* glsl */ `uniform float time; varying vec3 at; ${NOISE} ${STRUCK}
      void main() {
        vec2 d = at.xz - vec2(-14.5, -30.);
        float away = length(d), turn = 2.6 * (1. - exp(-since() * .6));
        vec2 q = vec2(atan(d.y, d.x) / 6.2832 * 26. + turn * 1.7, log(away) * 4.6), id = floor(q);
        id.x = mod(id.x, 26.);
        float a = hash(id + 3.), b = hash(id.yx + 9.);
        vec2 f = (fract(q) - .5 - (vec2(a, b) - .5) * .5) * vec2(1., 1.15);
        float spot = smoothstep(.27, .10, length(f)) * step(.45, fract(a * 7.7 + b));
        float on = jolt(.62) * smoothstep(.1, .5, since()) * smoothstep(5., 9., away) * smoothstep(80., 30., away) * (1. - .95 * smoothstep(-18., 4., at.z));
        gl_FragColor = vec4(mix(vec3(1., .80, .50), vec3(.62, .82, 1.), step(.5, b)) * spot * on * (.35 + .25 * a), 1.);${END}}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  spots.rotation.x = -Math.PI / 2;
  spots.position.set(0, 0.06, 4);
  spots.renderOrder = 1;
  spots.userData.passing = true;
  flakes.renderOrder = 2;
  model.add(flakes, spots, steam([17, 9.6, -28.3], 7, 12, 0.5, 0xfff0e0));
  const follows = follow(model, -40, 0.62);
  return (base) => {
    const t = time.value - struck.value.y;
    spots.visible = struck.value.z > 0 && t < 5;
    follows(base);
  };
}

const [LEFT, MIDDLE, RIGHT] = leaves.uBath.value;
/** What the light on the table does after a bomb, for each place: that is what one sees while one looks down on it. Returns how far a hanging lamp swings, from -1 to 1. */
export function answer(place: string): number {
  const t = time.value - struck.value.y, hard = struck.value.z;
  for (const k of leaves.uBath.value) k.set(1, 1, 1);
  leaves.uBars.value = 0;
  leaves.uRipple.value = place === 'lake' ? 0.2 : 0;
  if (!hard || t < 0 || t > 6) return 0;
  const fades = (fast: number) => hard * Math.exp(-t * fast);
  const rises = (from: number, to: number) => THREE.MathUtils.smoothstep(t, from, to);
  switch (place) {
    case 'lamp': {
      // it ducks, flares up and swings
      const k = 1 - 0.6 * hard * Math.exp(-(((t - 0.12) * 9) ** 2)) + 0.75 * fades(0.9) * rises(0.15, 0.4);
      const aside = Math.sin(t * 4.2) * fades(0.6) * 0.6;
      for (const [i, q] of leaves.uBath.value.entries()) q.setScalar(k * (1 + (i - 1) * aside));
      return Math.sin(t * 4.2) * fades(0.75) * rises(0, 0.2);
    }
    case 'feast': {
      // the rocket over the roofs is seen on the cloth
      const k = (1.5 * fades(1.7) * rises(0.05, 0.16) + 0.55 * hard * rises(0.9, 1.2) * (1 - rises(1.7, 2.8)) * (0.75 + 0.25 * Math.sin(t * 13))) * 0.9;
      for (const q of leaves.uBath.value) q.set(1 + k, 1 + k * 0.72, 1 + k * 0.3);
      return 0;
    }
    case 'lake':
      leaves.uRipple.value += 2.4 * fades(0.45) * rises(0.1, 0.7);
      return 0;
    case 'train':
      leaves.uBars.value = 0.62 * Math.min(1, hard * 1.3) * rises(0.1, 0.24) * (1 - rises(1.3, 1.5));
      return 0;
    case 'stove': {
      const k = 2.4 * fades(0.8) * rises(0.05, 0.3) * (0.85 + 0.15 * Math.sin(t * 15));
      RIGHT.set(1 + k, 1 + k * 0.5, 1 + k * 0.1);
      MIDDLE.set(1 + k * 0.34, 1 + k * 0.14, 1);
      return 0;
    }
    case 'summit': {
      // the shade of one cloud runs over the table with the wind, and behind it the light is clearer
      const shade = (late: number) => 1 - 0.34 * hard * rises(0.1 + late, 0.4 + late) * (1 - rises(0.55 + late, 1 + late)) + 0.16 * hard * rises(0.8 + late, 1.2 + late) * (1 - rises(1.6, 3));
      LEFT.setScalar(shade(0)), MIDDLE.setScalar(shade(0.22)), RIGHT.setScalar(shade(0.44));
      return 0;
    }
    case 'market': {
      // the mains give way twice, as the signs do: nothing may flash more than three times a second
      const step = THREE.MathUtils.smoothstep, back = 0.3 * fades(1.1) * rises(0.95, 1.3);
      const dip = (t: number) => hard * 0.7 * (step(t, 0.03, 0.08) * (1 - step(t, 0.26, 0.34)) + step(t, 0.58, 0.66) * (1 - step(t, 0.92, 1.05)));
      LEFT.setScalar(1 + back - dip(t));
      RIGHT.setScalar(1 + back - dip(t - 0.09));
      MIDDLE.setScalar(1 - 0.12 * dip(t));
      return 0;
    }
  }
  return 0;
}

/** Birds that fly up throw their shadow on the table: across it in a second. */
function shadows(): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(150, 76), new THREE.ShaderMaterial({
    uniforms: { time, scared },
    vertexShader: PLACE,
    fragmentShader: /* glsl */ `uniform float time; uniform vec3 scared; varying vec3 at;
      void main() {
        float t = time - scared.y, a = 0.;
        for (int i = 0; i < 5; i++) {
          float k = float(i), own = fract(k * .618 + .2), go = t - .12 - .13 * k;
          vec2 p = at.xz - vec2(-62. + (96. + 30. * own) * go, -4. - 26. * own + (18. * own - 14.) * go);
          p = mat2(.95, -.3, .3, .95) * p * .5;
          float beat = .45 + .55 * abs(sin(t * 17. + k * 2.));
          float body = length(p * vec2(.42, 1.15)), wing = length((p - vec2(-.4 - .25 * abs(p.y), 0.)) * vec2(1.25, .42 / beat));
          a = max(a, smoothstep(1.35, .35, min(body, wing)) * step(0., go));
        }
        gl_FragColor = vec4(.03, .015, .01, a * .55 * step(.001, scared.z));
      }`,
    transparent: true, depthWrite: false,
  }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, 0.06, 4);
  mesh.renderOrder = 1;
  mesh.userData.passing = true;
  return mesh;
}

/** What changes with the hour above the clouds, at night, in the first light, when it turns red, and at sunrise: linear colours. */
const HOURS = [0, 0.45, 0.75, 1];
const DAWN: Record<string, [number, number, number][]> = {
  zenith: [[0.004, 0.009, 0.032], [0.022, 0.05, 0.15], [0.07, 0.14, 0.33], [0.1, 0.23, 0.52]],
  middle: [[0.01, 0.02, 0.058], [0.11, 0.13, 0.28], [0.32, 0.22, 0.34], [0.36, 0.42, 0.56]],
  horizon: [[0.022, 0.036, 0.08], [0.5, 0.2, 0.17], [1.05, 0.36, 0.13], [1.12, 0.58, 0.22]],
  high: [[0.02, 0.03, 0.062], [0.7, 0.28, 0.25], [1.05, 0.42, 0.24], [0.98, 0.72, 0.52]],
  haze: [[0.03, 0.045, 0.095], [0.46, 0.27, 0.3], [0.62, 0.32, 0.25], [0.8, 0.54, 0.36]],
  cool: [[0.075, 0.11, 0.22], [0.3, 0.31, 0.5], [0.35, 0.34, 0.5], [0.4, 0.46, 0.62]],
  warm: [[0.16, 0.2, 0.3], [0.85, 0.3, 0.22], [2.1, 0.82, 0.34], [3.5, 1.95, 0.95]],
  // on the table: what is painted in the shade, what is painted in the sun, and the lamp that lights cards and eggs
  shade: [[0.22, 0.27, 0.4], [0.46, 0.48, 0.64], [0.8, 0.78, 0.88], [1, 1, 1]],
  sunny: [[0.07, 0.1, 0.19], [0.34, 0.27, 0.33], [0.9, 0.6, 0.46], [1.2, 1, 0.78]],
  sun: [[0.3, 0.38, 0.6], [0.55, 0.42, 0.46], [0.95, 0.66, 0.45], [1, 0.76, 0.52]],
  // how strong: that lamp, the light from all round, the light on the faces
  power: [[0.42, 0.5, 0.75], [0.36, 0.62, 0.85], [0.36, 0.66, 0.82], [0.4, 0.72, 0.8]],
};
const mixed = (key: string, hour: number, to: THREE.Vector3) => {
  const i = hour < HOURS[1] ? 0 : hour < HOURS[2] ? 1 : 2, k = Math.min(1, Math.max(0, (hour - HOURS[i]) / (HOURS[i + 1] - HOURS[i])));
  const [a, b] = [DAWN[key][i], DAWN[key][i + 1]];
  return to.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
};
/** What the hour does to the light on the table. Null where it stands still. */
export function hour(place: string): { sun: THREE.Vector3; power: THREE.Vector3 } | null {
  const [shade, sunny] = leaves.uHour.value;
  leaves.uTorch.value.z = 0;
  if (place !== 'summit') return shade.set(1, 1, 1), sunny.set(1, 1, 1), null;
  mixed('shade', weather.value, shade), mixed('sunny', weather.value, sunny);
  // the torch lies at the left end and shines along the far edge until it is light enough
  const t = time.value - struck.value.y;
  const rolls = t > 0 && t < 6 ? struck.value.z * Math.exp(-t * 0.7) * THREE.MathUtils.smoothstep(t, 0.1, 0.5) * 0.42 * Math.sin(t * 4.4) : 0;
  leaves.uTorch.value.set(-27.5, -29.6, 1 - THREE.MathUtils.smoothstep(weather.value, 0.3, 0.68), 0.17 + rolls);
  return { sun: mixed('sun', weather.value, SUN_), power: mixed('power', weather.value, POWER) };
}
const SUN_ = new THREE.Vector3(), POWER = new THREE.Vector3();

/** Above the clouds, from night to sunrise: `weather` is the hour. The picture keeps how the sky and the sun light it, and both get their colour here. See art/summit.py. */
function summit(model: THREE.Object3D, scale: number): Life {
  const { light, kind } = layers(model, scale);
  for (const l of [light, kind]) l.map.wrapS = l.map.wrapT = THREE.ClampToEdgeWrapping;
  const sky = model.getObjectByName('sky') as THREE.Mesh;
  /** How high the sun and the moon may stand in this window, so that its edge cuts neither of them. */
  const roof = new THREE.Vector2(1, 1);
  const KEYS = ['zenith', 'middle', 'horizon', 'high', 'haze', 'cool', 'warm'], tone = KEYS.map(() => new THREE.Vector3());
  sky.material = new THREE.ShaderMaterial({
    uniforms: { time, struck, hour: weather, roof: { value: roof }, tone: { value: tone }, light: { value: light.map }, kind: { value: kind.map }, bright: { value: [light.light, kind.light] } },
    vertexShader: PLACE,
    fragmentShader: /* glsl */ `uniform sampler2D light, kind; uniform vec2 roof; uniform float time, hour, bright[2]; uniform vec3 tone[7]; varying vec2 v; ${NOISE} ${STRUCK}
      float veil(vec2 p) { return noise(p) * .5 + noise(p * 2.1 + 7.) * .27 + noise(p * 4.3 + 3.) * .15 + noise(p * 8.9) * .08; }
      // how far from 'c', so that sun and moon are round on the screen although the eye looks down and they stand at its edge
      float round_(vec2 d, vec2 c, mat2 j) { return length(inverse(j) * (d - c)) * sqrt(abs(determinant(j))); }
      vec3 heaven(vec2 d) {
        mat2 j = mat2(dFdx(d), dFdy(d));
        float e = max(d.y, 0.), side = exp(-pow((d.x + .285) / .5, 2.));
        vec3 c = tone[1] + (tone[2] * (.55 + .45 * side) - tone[1]) * exp(-e * 15.) + (tone[0] - tone[1]) * smoothstep(.05, .62, e);
        // thin high cloud, drawn out by the wind
        vec2 p = vec2(d.x * 2.2 / (.25 + e) + time * .006, 2.6 / (.16 + e));
        float w = smoothstep(.46, .82, veil(p + .5 * noise(p * 1.7))) * smoothstep(.02, .12, d.y);
        c = mix(c, tone[3], w * mix(.25, .55, smoothstep(.1, .6, hour)));
        float night = 1. - smoothstep(.15, .5, hour);
        if (night > .001) {
          vec2 q = d * 74., id = floor(q); float a = hash(id + 3.), b = hash(id.yx + 9.);
          float s = pow(fract(a * 17.3 + b), 6.), r = length(fract(q) - vec2(.2 + .6 * a, .2 + .6 * b)) / (.030 + .062 * s);
          c += vec3(.85, .92, 1.1) * exp(-r * r) * step(.35, fract(a * 7.1 + b * 3.)) * (.25 + 1.7 * s) * (.85 + .15 * sin(time * (.6 + a) + b * 40.)) * night * smoothstep(.0, .09, d.y) * (1. - w);
          vec2 moon = vec2(.098, min(.047, roof.y)); float o = round_(d, moon, j), i = round_(d, moon + vec2(.0070, .0037), j);
          c += vec3(1., .95, .80) * 2.2 * night * smoothstep(.0142, .0130, o) * smoothstep(.0130, .0142, i) + vec3(.55, .65, .9) * .10 * night * exp(-o / .05);
        }
        float up = min(-.045 + .091 * smoothstep(.72, 1., hour), roof.x), far = length(d - vec2(-.285, up)), g = smoothstep(.2, 1., hour);
        c += vec3(1.3, .62, .25) * g * (0.5 * exp(-far / .035) * smoothstep(.72, .95, hour) + .5 * exp(-far / .10) + .25 * exp(-far / .30));
        // red while it comes up, then golden: it covers the sky, and is no brighter than what keeps its colour
        float r = round_(d, vec2(-.285, up), j), late = smoothstep(.86, 1., hour);
        vec3 disc = mix(vec3(1.35, .20, .045), mix(vec3(2.8, 2.25, 1.15), vec3(1.9, 1., .18), smoothstep(.006, .022, r)), late);
        return mix(c, disc, smoothstep(.0230, .0216, r) * smoothstep(.66, .76, hour));
      }
      // what is there: the light of the sky and of the sun, and how much of it is rock; then pine, nearness of the rock, and how much one sees of the heavens
      void at_(vec2 u, out vec3 l, out vec3 k) { l = texture2D(light, u).rgb * bright[0]; k = texture2D(kind, u).rgb * bright[1]; }
      void main() {
        vec2 d = vec2((v.x - .5) * 2.1134, .5773 - v.y * .8454);
        vec3 l, k; at_(v, l, k);
        float blow = jolt(.55) * smoothstep(.05, .5, since());
        if (blow > .01) {
          // what the wind bends is pine before or after: the picture of it is moved, and the rock stays
          vec3 l1, k1; at_(v - vec2(blow * (.0036 + .0026 * sin(since() * 9. + d.x * 20.)), 0.), l1, k1);
          float bends = smoothstep(.04, .16, max(k.r, k1.r));
          l = mix(l, l1, bends), k = mix(k, k1, bends);
        }
        // the sea flows: two copies drift and take turns, so that no one sees it begin again. Rock stays where it is
        float flows = smoothstep(.0, -.05, d.y) * (1. - smoothstep(.01, .06, l.b)) * (1. - k.b);
        if (flows > .01) {
          float t = time / 26. + .35 * noise(d * vec2(3., 14.)), a = fract(t), b = fract(t + .5), reach = .9 * min(.05, -d.y * .28);
          vec3 l1, k1, l2, k2; at_(v + vec2((a - .5) * reach, 0.), l1, k1); at_(v + vec2((b - .5) * reach, 0.), l2, k2);
          float w = abs(2. * a - 1.), ok1 = 1. - smoothstep(.01, .06, l1.b), ok2 = 1. - smoothstep(.01, .06, l2.b);
          vec3 f = mix(mix(l, l1, ok1), mix(l, l2, ok2), w);
          l.rg = mix(l.rg, f.rg, flows);
        }
        if (blow > .01) {
          float from = struck.x * .012, front = since() * .55, gap = abs(d.x - from) - front;
          float open = exp(-gap * gap / .02) + .45 * smoothstep(0., -.25, gap) * exp(-since() * .5);
          l.rg *= 1. - blow * (1. - clamp(l.b * 8., 0., 1.)) * (1. - k.b) * open * (.55 + .45 * noise(d * vec2(14., 60.)));
        }
        float clear = clamp(k.b, 0., 1.), solid = 1. - clear, rock = clamp(l.b / max(solid, .05), 0., 1.);
        vec3 c = (l.r * tone[5] + l.g * tone[6]) * mix(vec3(1.), vec3(.34, .80, .50), clamp(k.r * 3., 0., 1.));
        float away = mix(exp(min(d.y, 0.) / .016) * .75, clamp((1. - k.g / max(l.b, .03)) * 1.15 - .16, 0., .86), rock);
        c = mix(c, tone[4] * solid, away);
        float up = min(-.045 + .091 * smoothstep(.72, 1., hour), roof.x), g = smoothstep(.2, 1., hour);
        c += vec3(1.3, .62, .25) * .16 * g * exp(-length(d - vec2(-.285, up)) / .16) * solid;
        c += heaven(d) * clear;
        if (blow > .01) {
          vec2 q = vec2(d.x * 3.2 - since() * 2.1, d.y * 15. + .8 * sin(d.x * 5. - since() * 2.));
          float rag = smoothstep(.42, .72, noise(q) * .6 + noise(q * 2.3 + 4.) * .28 + noise(q * 5.1) * .12) * smoothstep(.20, .03, d.y) * smoothstep(-.08, .0, d.y);
          c = mix(c, tone[5] * .95 + tone[6] * .30, min(.9, 1.7 * blow * rag));
        }
        gl_FragColor = vec4(c, 1.);${END}}`,
  });
  const follows = follow(model, -40, 0.2);
  model.add(steam([35, 3.9, -19.5], 6.4, 12, 0.34));
  // needles that the gust takes along: over the far half of the table, never over the hand
  const many = 84, pine = new THREE.InstancedBufferGeometry(), at: number[] = [];
  // a tuft: four needles from one joint, each of them pointed
  for (const a of [-0.34, -0.1, 0.12, 0.38]) at.push(0, 0, 0, Math.cos(a) * 0.5 - Math.sin(a) * 0.034, Math.sin(a) * 0.5 + 0.034, 0, Math.cos(a), Math.sin(a), 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, Math.cos(a) * 0.5 + Math.sin(a) * 0.034, Math.sin(a) * 0.5 - 0.034, 0);
  pine.setAttribute('position', new THREE.BufferAttribute(new Float32Array(at), 3));
  pine.setAttribute('own', new THREE.InstancedBufferAttribute(new Float32Array(many * 4).map(() => Math.random()), 4));
  pine.instanceCount = many;
  const needles = new THREE.Mesh(pine, new THREE.ShaderMaterial({
    uniforms: { time, struck, tone: { value: leaves.uHour.value } }, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `attribute vec4 own; uniform float time; varying float fade, kind; ${STRUCK}
      void main() {
        float t = since() - .08 - .75 * own.x, go = t * (62. + 46. * own.y), turn = own.w * 6.2832 + t * (3. + 5. * own.z);
        vec3 p = vec3(-66. + go, 1.6 + 10. * own.z * own.z + 2.6 * sin(t * 5. + own.w * 9.), mix(-33., -12., own.w) + 3.4 * cos(t * 5. + own.w * 9.));
        vec3 way = normalize(vec3(1., .5 * sin(turn), .8 * cos(turn * .7))), side = normalize(cross(way, cameraPosition - p));
        p += (way * position.x + side * position.y) * (2.3 + 1.5 * own.y);
        fade = step(0., t) * smoothstep(-66., -50., p.x) * smoothstep(70., 50., p.x) * step(own.x, .25 + .75 * struck.z); kind = own.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: /* glsl */ `uniform vec3 tone[2]; varying float fade, kind; void main() {
      gl_FragColor = vec4(mix(vec3(.09, .24, .06), vec3(.46, .27, .09), step(.72, kind)) * (tone[0] * 1.3 + .6 * tone[1]), fade);${END}}`,
  }));
  needles.frustumCulled = false;
  needles.renderOrder = 4;
  needles.userData.passing = true;
  model.add(needles);
  // and cloud that it throws over the edge: low over the far part of the table, gone before the plays
  const mist = new THREE.Mesh(new THREE.PlaneGeometry(170, 30), new THREE.ShaderMaterial({
    uniforms: { time, struck, tone: { value: tone } }, vertexShader: PLACE, transparent: true, depthWrite: false,
    fragmentShader: /* glsl */ `uniform float time; uniform vec3 tone[7]; varying vec3 at; ${NOISE} ${STRUCK}
      void main() {
        float t = since(), far = smoothstep(-9., -30., at.z), come = smoothstep(.1, .6, t) * jolt(.75);
        vec2 q = vec2(at.x * .045 - t * 1.7, at.z * .11 - t * .5 + .6 * sin(at.x * .05 - t));
        float n = noise(q) * .55 + noise(q * 2.2 + 3.) * .3 + noise(q * 4.7) * .15;
        gl_FragColor = vec4(tone[5] * 1.05 + tone[6] * .28, .78 * come * far * smoothstep(.34, .72, n));${END}}`,
  }));
  mist.rotation.x = -Math.PI / 2;
  mist.position.set(0, 1.2, -22);
  mist.renderOrder = 3;
  mist.userData.passing = true;
  model.add(mist);
  const shines = { value: 0 };
  const glare = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.ShaderMaterial({
    uniforms: { shines }, vertexShader: PLACE, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    fragmentShader: /* glsl */ `uniform float shines; varying vec2 v; void main() { float d = length(v - .5) * 2.; gl_FragColor = vec4(vec3(1., .74, .42) * shines * (pow(max(0., 1. - d), 3.) + .8 * smoothstep(.26, .12, d)), 1.);${END}}`,
  }));
  glare.position.set(-27.2, 1.9, -29.4);
  model.add(glare);
  return (base) => {
    KEYS.forEach((key, i) => mixed(key, weather.value, tone[i]));
    const t = time.value - struck.value.y;
    mist.visible = needles.visible = struck.value.z > 0 && t > 0 && t < 3.2;
    shines.value = leaves.uTorch.value.z;
    glare.visible = shines.value > 0.02;
    follows(base);
    sky.geometry.boundingBox ?? sky.geometry.computeBoundingBox();
    sky.updateWorldMatrix(true, false);
    const { min, max } = sky.geometry.boundingBox!;
    const edge = (x: number) => {
      let [low, high] = [-0.05, 0.5];
      for (let i = 0; i < 12; i++) {
        const y = (low + high) / 2;
        way.set(min.x + (max.x - min.x) * (x / 2.1134 + 0.5), max.y - (max.y - min.y) * (0.5773 - y) / 0.8454, min.z);
        if (way.applyMatrix4(sky.matrixWorld).project(base).y < 1) low = y;
        else high = y;
      }
      return low;
    };
    roof.set(edge(-0.285) - 0.029, edge(0.098) - 0.019);
  };
}

const LIVES: Record<string, (model: THREE.Object3D, scale: number) => Life> = { yard, lamp, feast, lake, train, stove, market, desk, summit };
/** Gives a place what moves in it. */
export function enliven(place: string, model: THREE.Object3D, scale: number): Life | null {
  leaves.uDrift.value.set(0, 0, 0);
  return LIVES[place]?.(model, scale) ?? null;
}

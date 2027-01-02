// The light that everything shares: a sun through leaves that move, and the sky around.

import * as THREE from 'three';

/** No leaves at all. */
export const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
white.needsUpdate = true;

export const leaves = {
  uLeaves: { value: white as THREE.Texture },
  /** The plane that faces the sun. */
  uAcross: { value: new THREE.Vector3(1, 0, 0) },
  uDown: { value: new THREE.Vector3(0, 0, 1) },
  /** How often the picture repeats per cm, how strong it is, time. */
  uWind: { value: new THREE.Vector3(1 / 62, 1, 0) },
  /** How much the sun gathers in patches on the table: 0 is soft shade everywhere. */
  uPools: { value: 0 },
  /** What the light is multiplied by at the left end of the table, in its middle and at the right: signs that stutter, a rocket, a fire. */
  uBath: { value: [0, 1, 2].map(() => new THREE.Vector3(1, 1, 1)) },
  /** Light that comes up from water and runs over the far part of the table; bars of shade that something fast throws on all of it. */
  uRipple: { value: 0 },
  /** What colour the painted light of the sky and of the sun has at this hour: both 1 where the hour does not change. */
  uHour: { value: [new THREE.Vector3(1, 1, 1), new THREE.Vector3(1, 1, 1)] },
  /** A torch that lies on the table and shines to the right: where, in cm, how strong, and how far its beam is turned. */
  uTorch: { value: new THREE.Vector4() },
  uBars: { value: 0 },
  /** How fast all of the shade goes by, in cm a second: on a train. */
  uDrift: { value: new THREE.Vector3() },
};
export function sunFrom(direction: THREE.Vector3) {
  const d = direction.clone().normalize();
  leaves.uAcross.value.crossVectors(new THREE.Vector3(0, 0, 1), d).normalize();
  leaves.uDown.value.crossVectors(d, leaves.uAcross.value).normalize();
}

export const LEAVES = /* glsl */ `
uniform sampler2D uLeaves;
uniform vec3 uAcross, uDown, uWind, uDrift;
uniform float uPools, uRipple, uBars;
uniform vec3 uHour[2];
uniform vec4 uTorch;
uniform vec3 uBath[3];
varying vec3 vAt;
float throughLeaves() {
  float t = uWind.z;
  vec3 at = vAt - uDrift * t;
  vec2 p = vec2(dot(at, uAcross), dot(at, uDown)) * uWind.x;
  vec2 a = p + .012 * vec2(sin(t * .41) + .5 * sin(t * 1.13 + p.y * 9.), cos(t * .33));
  vec2 b = p * 1.37 + vec2(.37, .11) + .017 * vec2(cos(t * .29 + 1.), sin(t * .47 + p.x * 7.));
  float l = texture2D(uLeaves, a).r * mix(1., texture2D(uLeaves, b).r, .55);
  // on a train there are trees only here and there
  float here = uDrift.x == 0. ? 1. : smoothstep(.15, .9, sin(at.x * .011) + .6 * sin(at.x * .0047 + 1.));
  l = mix(1., l, uWind.y * here);
  if (uBars > .001) l *= 1. - uBars * smoothstep(-.5, .5, sin(at.x * .05 + uWind.z * 16.));
  return l;
}
vec3 torch() {
  if (uTorch.z < .01) return vec3(0.);
  vec2 q = vAt.xz - uTorch.xy; vec2 way = vec2(cos(uTorch.w), sin(uTorch.w)); float far = dot(q, way), aside = (q.y * way.x - q.x * way.y) / (1.5 + .24 * max(far, 0.));
  float beam = smoothstep(-.5, 2.5, far) * exp(-aside * aside) * 2.6 / (1. + far * far / 240.), round = .5 / (1. + dot(q, q) / 60.);
  return vec3(1., .66, .34) * uTorch.z * (beam + round);
}
vec3 bath() {
  float x = clamp(vAt.x / 30., -1., 1.);
  return mix(uBath[1], x < 0. ? uBath[0] : uBath[2], smoothstep(.1, 1., abs(x)));
}
/** A net of bright lines, as the sun throws it up from small waves. */
float ripple() {
  vec2 p = vAt.xz * vec2(.11, .17); float t = uWind.z * .8, c = 0.;
  for (int i = 0; i < 2; i++) {
    p = mat2(.8, .6, -.6, .8) * p + vec2(t * .31, -t * .23);
    c += abs(sin(p.x + 1.3 * sin(p.y * 1.1 + t)) + sin(p.y * 1.2 + 1.1 * sin(p.x * .9 - t)));
    p *= 1.6;
  }
  return pow(max(0., 1. - c * .42), 2.2);
}
/** On the table the patches of sun have an edge. Cards keep the soft shade, or one could not read them. */
float pools() {
  float l = throughLeaves();
  return mix(l, .24 + .92 * smoothstep(.42, .60, l), uPools);
}
`;

/** Teaches a lit material about the leaves, and lets it say more in its own shader. */
export function shaded<M extends THREE.Material>(m: M, more?: (s: THREE.WebGLProgramParametersWithUniforms) => void): M {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, leaves);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 at_ = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        at_ = instanceMatrix * at_;
      #endif
      vAt = (modelMatrix * at_).xyz;`,
    );
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${LEAVES}`);
    if (s.fragmentShader.includes('#include <aomap_fragment>')) {
      s.fragmentShader = s.fragmentShader.replace(
        '#include <lights_fragment_end>',
        '#include <lights_fragment_end>\nfloat leaf_ = throughLeaves(); reflectedLight.directDiffuse *= leaf_; reflectedLight.directSpecular *= leaf_;\nvec3 bath_ = mix(vec3(1.), bath(), .5); reflectedLight.directDiffuse *= bath_; reflectedLight.indirectDiffuse *= bath_;',
      );
    }
    more?.(s);
  };
  // three.js tells programs apart by the text of the function above, which is the same for all: what is added has to count
  m.customProgramCacheKey = () => `shaded ${more ?? ''}`;
  return m;
}

/** A surface whose light is painted on already. Its alpha says how much of that light is the sun's, and only that much can a leaf take away. */
export function painted(map: THREE.Texture | null, color?: THREE.Color): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ map, color: color ?? 0xffffff });
  return shaded(m, (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `#ifdef USE_MAP
      outgoingLight *= bath();
      outgoingLight *= mix(uHour[0], uHour[1], clamp((1. - sampledDiffuseColor.a) / .75, 0., 1.)) + torch();
      if (uRipple > .001) outgoingLight *= 1. + uRipple * ripple() * (1. - smoothstep(-18., 9., vAt.z)) * vec3(1.15, 1.05, .8);
      outgoingLight *= 1. - clamp((1. - sampledDiffuseColor.a) / .75, 0., 1.) * (1. - pools());
      #endif
      #include <opaque_fragment>`);
  });
}

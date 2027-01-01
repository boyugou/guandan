// The light that everything shares: a sun through leaves that move, and the sky around.

import * as THREE from 'three';

const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
white.needsUpdate = true;

export const leaves = {
  uLeaves: { value: white as THREE.Texture },
  /** The plane that faces the sun. */
  uAcross: { value: new THREE.Vector3(1, 0, 0) },
  uDown: { value: new THREE.Vector3(0, 0, 1) },
  /** How often the picture repeats per cm, how strong it is, time. */
  uWind: { value: new THREE.Vector3(1 / 62, 1, 0) },
};
export function sunFrom(direction: THREE.Vector3) {
  const d = direction.clone().normalize();
  leaves.uAcross.value.crossVectors(new THREE.Vector3(0, 0, 1), d).normalize();
  leaves.uDown.value.crossVectors(d, leaves.uAcross.value).normalize();
}

export const LEAVES = /* glsl */ `
uniform sampler2D uLeaves;
uniform vec3 uAcross, uDown, uWind;
varying vec3 vAt;
float throughLeaves() {
  vec2 p = vec2(dot(vAt, uAcross), dot(vAt, uDown)) * uWind.x;
  float t = uWind.z;
  vec2 a = p + .012 * vec2(sin(t * .41) + .5 * sin(t * 1.13 + p.y * 9.), cos(t * .33));
  vec2 b = p * 1.37 + vec2(.37, .11) + .017 * vec2(cos(t * .29 + 1.), sin(t * .47 + p.x * 7.));
  float l = texture2D(uLeaves, a).r * mix(1., texture2D(uLeaves, b).r, .55);
  return mix(1., l, uWind.y);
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
        '#include <lights_fragment_end>\nfloat leaf_ = throughLeaves(); reflectedLight.directDiffuse *= leaf_; reflectedLight.directSpecular *= leaf_;',
      );
    }
    more?.(s);
  };
  return m;
}

/** A surface whose light is painted on already: where the sun does not get through, the blue of the sky is left. */
export function painted(map: THREE.Texture | null, sky: THREE.Color, color?: THREE.Color): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ map, color: color ?? 0xffffff });
  const uSky = { value: sky };
  return shaded(m, (s) => {
    s.uniforms.uSky = uSky;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSky;')
      .replace('#include <opaque_fragment>', 'outgoingLight *= mix(uSky, vec3(1.), throughLeaves());\n#include <opaque_fragment>');
  });
}

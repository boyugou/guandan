// A patch of warm light on the table before whoever has the turn. It glides from one to the next, so that one sees which
// way the turn goes and whom everybody waits for.

import * as THREE from 'three';

export class Lamp {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private to = new THREE.Vector3(0, 0.05, 8);
  private size = new THREE.Vector2(1, 1);
  private on = 0;
  shown = false;
  /** Less of it on a table that lies in the sun: white cards have to stand out from it. */
  strength = 1;

  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { k: { value: 0 } },
        vertexShader: 'varying vec2 v; void main() { v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: 'varying vec2 v; uniform float k; void main() { float r = length(v); float a = (1. - smoothstep(.25, 1., r)); gl_FragColor = vec4(vec3(1., .66, .28) * a * a * k, 1.); }',
      }),
    );
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.copy(this.to);
    this.mesh.renderOrder = 1;
    this.mesh.visible = false;
  }
  light(x: number, z: number, w: number, h: number) {
    this.to.set(x, 0.05, z);
    // lit anew it begins where it is needed
    if (!this.mesh.visible) this.mesh.position.copy(this.to), this.mesh.scale.set(w, h, 1);
    this.size.set(w, h);
    this.shown = true;
  }
  get busy() {
    return this.mesh.position.distanceToSquared(this.to) > 0.05 || Math.abs((this.shown ? 1 : 0) - this.on) > 0.03;
  }
  step(dt: number, t: number, still: boolean) {
    this.on += ((this.shown ? 1 : 0) - this.on) * (1 - Math.exp(-dt * 7));
    this.mesh.visible = this.on > 0.02;
    if (!this.mesh.visible) return;
    const k = still ? 1 : 1 - Math.exp(-dt * 9);
    this.mesh.position.lerp(this.to, k);
    this.mesh.scale.x += (this.size.x - this.mesh.scale.x) * k;
    this.mesh.scale.y += (this.size.y - this.mesh.scale.y) * k;
    this.mesh.material.uniforms.k.value = this.strength * this.on * (still ? 0.34 : 0.34 + 0.07 * Math.sin(t * 2.6));
  }
}

/** The place around the middle of the table goes dark, and what is played there counts. Cards and eggs stand above it and stay as they are. */
/* It ends before the table does: what stands behind is not under this lamp. */
export class Dusk {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private now = 0;
  /** 0 as ever, 1 as dark as it gets. */
  to = 0;

  constructor() {
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { k: { value: 0 } },
        vertexShader: 'varying vec2 v; void main() { v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: 'varying vec2 v; uniform float k; void main() { gl_FragColor = vec4(vec3(.035, .016, .008), k * .82 * smoothstep(.1, .62, length(v)) * (1. - smoothstep(.34, .62, v.y))); }',
      }),
    );
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.set(0, 0.03, -4);
    this.mesh.scale.set(72, 50, 1);
    this.mesh.visible = false;
  }
  get deep() {
    return this.now;
  }
  get busy() {
    return Math.abs(this.to - this.now) > 0.02;
  }
  step(dt: number, still: boolean) {
    this.now += (this.to - this.now) * (still ? 1 : 1 - Math.exp(-dt * 1.8));
    this.mesh.visible = this.now > 0.01;
    this.mesh.material.uniforms.k.value = this.now;
  }
}

// A patch of warm light on the table before whoever has the turn. It glides from one to the next, so that one sees which
// way the turn goes and whom everybody waits for.

import * as THREE from 'three';

export class Lamp {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private to = new THREE.Vector3(0, 0.05, 8);
  private size = new THREE.Vector2(1, 1);
  private on = 0;
  shown = false;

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
    this.mesh.material.uniforms.k.value = this.on * (still ? 0.34 : 0.34 + 0.07 * Math.sin(t * 2.6));
  }
}

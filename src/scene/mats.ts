// A round piece of cloth under each egg where six play: red for one's own side, green for the other, as everywhere. One
// sees whose place a chair is before anybody sits on it.

import * as THREE from 'three';
import { shaded } from './light';
import { SIDES } from './path';

export class Mats {
  readonly group = new THREE.Group();
  private of: THREE.Mesh[] = [];

  /** `at` are the places counted from one's own; none of them takes all away. */
  lay(at: readonly (readonly [number, number])[], size = 5.2) {
    while (this.of.length < at.length) {
      const edge = [[0.0001, 0.1], [0.9, 0.1], [0.97, 0.16], [1, 0.08], [1, 0]].map(([x, y]) => new THREE.Vector2(x, y));
      const mat = new THREE.Mesh(new THREE.LatheGeometry(edge, 48), shaded(new THREE.MeshStandardMaterial({ color: SIDES[(this.of.length % 2) as 0 | 1], roughness: 0.95 })));
      mat.receiveShadow = true;
      this.of.push(mat);
      this.group.add(mat);
    }
    this.of.forEach((m, i) => {
      m.visible = i < at.length;
      if (!m.visible) return;
      m.position.set(at[i][0], 0.01, at[i][1]);
      m.scale.set(size, 1, size);
    });
  }
}

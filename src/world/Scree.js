import * as THREE from 'three';

/** Windrows of small non-interactive stones add scale against the larger rock props. */
export function buildScree(terrain) {
  let seed = 0xba3f8717;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const patches = [
    [6, 15, 11], [12, 20, 16], [27, 10, 15], [-12, 19, 15], [20, 34, 13], [-19, 29, 15],
    [-28, 8, 13], [-19, -17, 20], [-34, -25, 15], [-20, -47, 14], [33, -31, 16],
    [59, -17, 16], [46, 30, 15], [-49, 17, 15], [-61, -8, 20], [8, -65, 15],
    [17, -20, 14], [46, 56, 12], [-41, 47, 10], [-17, 58, 12],
  ];
  const geometry = new THREE.IcosahedronGeometry(1, 0);
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
  const capacity = patches.length * 24;
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  const d = new THREE.Object3D();
  const palette = ['#754a46','#986860','#9c7060','#97685b','#62424b','#bf8c72'].map(c => new THREE.Color(c));
  let count = 0;
  for (const [ax, az, length] of patches) {
    const tint = Math.floor(random() * palette.length);
    const angle = -.38 + (random() - .5) * .72;
    const a = Math.cos(angle), b = Math.sin(angle);
    for (let i = 0; i < 24; i++) {
      const u = (random() - .5) * length, v = (random() - .5) * (2 + random() * 3.4);
      const x = ax + u * a - v * b, z = az + u * b + v * a;
      if (Math.hypot(x, z) < 8.5 || Math.abs(x) < 3.5 && z > 0 && z < 12) continue;
      const size = .033 + (random() ** 2.1) * .17;
      d.position.set(x, terrain.getSurfaceHeightAt(x, z) + .004, z);
      d.scale.set(size * (1.0 + .5 * random()), size * (.21 + .45 * random()), size * (.63 + .5 * random()));
      d.rotation.set(.3 * random(), random() * Math.PI, .2 * random());
      d.updateMatrix();
      mesh.setMatrixAt(count, d.matrix);
      mesh.setColorAt(count, palette[(tint + Math.floor(random() * 3)) % palette.length]);
      count++;
    }
  }
  mesh.name = 'Regolith scree (dressing only)';
  mesh.count = count;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  mesh.receiveShadow = true;
  mesh.raycast = () => {};
  mesh.computeBoundingSphere();
  return mesh;
}

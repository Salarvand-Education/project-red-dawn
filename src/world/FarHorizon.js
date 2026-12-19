import * as THREE from 'three';

function makeSilhouette(radius, size, offset) {
  const segments = 200, profile = [], data = [];
  for (let i = 0; i <= segments; i++) {
    const angle = (i % segments) * Math.PI * 2 / segments;
    const a = angle + offset;
    const shoulders = .17 * Math.cos(a * 4) + .27 * Math.sin(a * 7 + 1.8) + .23 * Math.cos(a * 11);
    const mesa = Math.max(0, Math.min(.71, .4 + .34 * Math.sin(a * 5) + shoulders));
    const cut = Math.abs(Math.sin(a * 22 + 4.3)) * .14 + .11 * Math.sin(a * 3);
    const y = size * (.29 + mesa + cut);
    profile.push([Math.cos(angle) * radius, y, Math.sin(angle) * radius]);
  }
  for (let i = 0; i < segments; i++) {
    const a = profile[i], b = profile[i + 1], lowA = [a[0], -20, a[2]], lowB = [b[0], -20, b[2]];
    data.push(...a, ...b, ...lowA, ...b, ...lowB, ...lowA);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(data, 3));
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'Beyond the map: distant mesas';
  mesh.raycast = () => {};
  return mesh;
}

// Parallax silhouettes entirely beyond the walkable map. Match their pigment
// to the current sky, so they stay behind the playable scene's own cliffs.
export class FarHorizon {
  constructor(scene) {
    this.near = makeSilhouette(159, 22, 2.34);
    this.far = makeSilhouette(258, 37, .64);
    scene.add(this.near, this.far);
  }
  tint(horizon, zenith) {
    this.near.material.color.lerpColors(horizon, zenith, .34).multiplyScalar(.56);
    this.far.material.color.lerpColors(horizon, zenith, .19).multiplyScalar(.75);
  }
}

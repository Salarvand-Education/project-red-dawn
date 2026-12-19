import * as THREE from 'three';

// A layered, eroded ridge profile. Each ring is [height, radius, driftX, driftZ, pigment].
// Offset shelves and unequal spurs keep the skyline from reading as identical cones.
const profile = [
    [-3,.97,0,0,.63],[-.10,1.02,0,0,.76],[.15,.87,-.07,-.02,.95],
    [.30,.70,-.15,.01,.64],[.37,.72,-.14,.04,.98],[.53,.63,-.19,.02,.78],
    [.59,.65,-.19,.02,1],[.77,.55,-.22,0,.90],[.83,.55,-.23,0,1],
    [.93,.49,-.23,-.02,.86],[1,.46,-.23,-.02,1],
];
const spine = [1.06, .84, 1.15, .77, .97, .68, 1, .84, 1.11, .83];
const shoulders = [0, .05, -.08, -.04, .03, .06, -.06, .01, .10, -.09];

export function makeRidgeModel(original) {
  const terrainBounds = original.boundingBox;
  const pos = [], colors = [];
  const angular = spine.map((_, i) => i * Math.PI * 2 / spine.length + shoulders[(i + 3) % spine.length]);
  const nodes = profile.map(([y, r, x, z], row) => angular.map((a, i) => [
    x + r * Math.cos(a) * spine[i],
    y + (row === 0 ? 0 : shoulders[i] * r),
    z + r * Math.sin(a) * spine[i] * .78,
  ]));
  const face = (a, b, c, value) => {
    pos.push(...a, ...b, ...c);
    // Rustier pale layers, charcoal weathered faces at the base.
    for (let i = 0; i < 3; i++) colors.push(Math.min(1, value * 1.12), value * .86, value * .76);
  };
  for (let r = 0; r < nodes.length - 1; r++) {
    for (let i = 0; i < angular.length; i++) {
      const j = (i + 1) % angular.length;
      const shade = profile[r][4] * (.88 + .10 * Math.sin(i * 5.3 + r * 2.2));
      face(nodes[r][i], nodes[r + 1][i], nodes[r][j], shade);
      face(nodes[r + 1][i], nodes[r + 1][j], nodes[r][j], shade * .9);
    }
  }
  const summit = nodes[nodes.length - 1];
  const [top, , x, z] = profile[profile.length - 1];
  for (let i = 0; i < summit.length; i++) face(summit[i], [x, top, z], summit[(i + 1) % summit.length], 1);
  const visual = new THREE.BufferGeometry();
  visual.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  visual.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  visual.computeBoundingBox();
  const size = visual.boundingBox.getSize(new THREE.Vector3());
  const fit = terrainBounds.getSize(new THREE.Vector3());
  const center = visual.boundingBox.getCenter(new THREE.Vector3());
  const target = terrainBounds.getCenter(new THREE.Vector3());
  visual.translate(-center.x, -center.y, -center.z);
  visual.scale(fit.x / size.x, fit.y / size.y, fit.z / size.z);
  visual.translate(target.x, target.y, target.z);
  visual.computeVertexNormals();
  visual.computeBoundingSphere();
  return visual;
}

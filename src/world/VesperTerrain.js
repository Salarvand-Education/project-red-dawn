import { Color } from 'three';
import { Terrain } from './Terrain.js';

// Fixed authored positions in metres, using the normal (x, z) world grid.
export const VESPER_LANDMARKS = Object.freeze({
  landingBench: Object.freeze({ x: 0, z: 0, radius: 15 }),
  frostBasin: Object.freeze({ x: 26, z: -36, radius: 21 }),
  galeRim: Object.freeze({ x: -34, z: -40 }),
});

const fixed = (...points) => Object.freeze(points.map(([x, z]) => Object.freeze({ x, z })));
export const VESPER_ORE = Object.freeze({
  seed: 110917,
  idPrefix: 'vesper:',
  authoredSites: Object.freeze({
    iron: fixed([15, 8], [-12, -8], [8, -22]),
    titanium: fixed([-15, 9], [1, -17], [29, 14]),
    silicon: fixed([-8, 16], [16, -1], [-17, -14]),
    ice: fixed([18, -35], [23, -42], [29, -38], [34, -33], [25, -29]),
    cobalt: fixed([19, 14], [-12, -17]),
    magnesium: fixed([-16, 1], [6, -16]),
  }),
});

const clamp = n => Math.max(0, Math.min(1, n));
function smooth(from, to, value) {
  const n = clamp((value - from) / (to - from));
  return n * n * (3 - 2 * n);
}
const bump = (distance, width) => Math.exp(-((distance / width) ** 2));
export function vesperSurface(x, z, suppressDetail = false) {
  const r = Math.hypot(x, z);
  if (r <= VESPER_LANDMARKS.landingBench.radius) return 0;
  const basin = VESPER_LANDMARKS.frostBasin;
  const dx = x - basin.x, dz = z - basin.z;
  const disk = Math.hypot(dx, dz * 1.12);
  const bearing = Math.atan2(dz, dx);
  // Dented impact basin: broad floor, two low entry saddles, broken rim.
  const hollow = -6.6 * (1 - smooth(8.5, 19, disk));
  const westApproach = 1 - 0.94 * smooth(.73, .98, Math.cos(bearing - 2.31));
  const northApproach = 1 - 0.74 * smooth(.7, .96, Math.cos(bearing + 1.31));
  const brokenRim = 4.7 * bump(disk - basin.radius, 4.4) * westApproach * northApproach * (.82 + .18 * Math.cos(bearing * 3 + .8));
  // The exposed Gale Rim runs diagonally from west to northwest, with a broad shoulder.
  const galeX = x - VESPER_LANDMARKS.galeRim.x, galeZ = z - VESPER_LANDMARKS.galeRim.z;
  const crest = (7.3 + 2.1 * Math.cos(galeZ * .29)) * bump(galeX + galeZ * .32, 9.5) * bump(galeZ, 27);
  const outskirts = smooth(61, 91, r) ** 2 * (10.3 + 3.1 * Math.sin(Math.atan2(z, x) * 5.0 + .7));
  const detail = suppressDetail ? 0 : .34 * Math.sin(.212 * x + .09 * z) + .22 * Math.cos(.163 * z - .09 * x);
  return (hollow + brokenRim + crest + outskirts + detail) * smooth(15, 24, r);
}

export class VesperTerrain extends Terrain {
  constructor() {
    super();
    this.mesh.name = 'VesperBasinSurface';
    const position = this.geometry.attributes.position;
    const colors = this.geometry.attributes.color;
    const floor = new Color('#8db4c0');
    const powder = new Color('#758592');
    const basalt = new Color('#3f4657');
    const fresh = new Color('#628e79');
    const pixel = new Color();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const deepFrost = 1 - smooth(-5, -.2, y);
      const bareSlope = smooth(.44, 1.55, this.getSlopeAt(x, z));
      const dust = .91 + .08 * Math.sin(x * .63 + z * .28) * Math.sin(z * .49 - x * .38);
      pixel.copy(powder).lerp(basalt, bareSlope * .72).lerp(floor, deepFrost * .87).multiplyScalar(dust);
      colors.setXYZ(i, pixel.r, pixel.g, pixel.b);
      pixel.toArray(this.barrenColors, i * 3);
      pixel.lerp(fresh, .58).toArray(this.lushColors, i * 3);
    }
    colors.needsUpdate = true;
  }

  getHeightAt(x, z, siteOnly = false) { return vesperSurface(x, z, siteOnly); }
}

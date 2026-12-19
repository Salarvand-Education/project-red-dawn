import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function seedRand(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Rings are [height, width, tintIndex]. Breaks between rings make stepped
// strata and beveled crystal terminations rather than generic pointed cones.
const STONE = [[0, .65, 0], [.21, 1, 0], [.53, .91, 1], [.72, .58, 2]];
const STRATA = [[0, .74, 0], [.14, 1, 0], [.27, .87, 1], [.36, .93, 2], [.46, .76, 0], [.63, .79, 1], [.76, .54, 2]];
const LATH = [[0, .68, 0], [.17, 1, 1], [.76, .82, 1], [1, .23, 2]];
const CRYSTAL = [[0, .62, 0], [.15, .94, 0], [.64, 1, 1], [.79, .91, 1], [1, .14, 2]];
const BLOCK = [[0, .76, 0], [.15, 1, 0], [.66, .92, 1], [.88, .74, 2]];

// A part is [profile, edgeCount, x, y, z, rx, height, rz, tilt, palette].
// Palettes preserve the established resource colors, on selective faces only.
const CRUST = ['#443037', '#645151', '#8e6e5c'];
const IRON = ['#684237', '#7e7474', '#c0a99b'];
const RUST = ['#623431', '#9b543f', '#c38b65'];
const TITAN = ['#3a464d', '#798da0', '#c2d1d4'];
const AMBER = ['#864920', '#d68532', '#ffd18a'];
const FROST = ['#4a8eaa', '#8bc8de', '#e6f7f4'];
const BLUE = ['#203a60', '#346ba7', '#7fb7ed'];
const CHALK = ['#705358', '#bf9d9e', '#f4ded4'];
const SILICA = ['#78583a', '#b69a62', '#ead8a3'];
const SALT = ['#387573', '#75b7a8', '#def3ca'];
const CLAY = ['#814533', '#bc7257', '#e8b497'];
const MOSS = ['#355333', '#779d4c', '#b2ce73'];
const OPAL = ['#315d76', '#6a94be', '#c7dfec'];

const DEPOSITS = {
  iron: [
    [STRATA, 7, -.07, 0, -.05, .67, .96, .58, -.2, IRON],
    [STRATA, 6, .5, -.03, .21, .43, .58, .35, .19, RUST],
    [STONE, 5, -.63, -.05, -.32, .32, .45, .33, .32, IRON],
  ],
  titanium: [
    [STONE, 6, 0, -.04, 0, .58, .43, .43, 0, CRUST],
    [LATH, 4, -.12, .08, 0, .18, 1.54, .24, -.23, TITAN],
    [LATH, 4, .31, .1, .16, .20, 1, .20, .27, TITAN],
    [LATH, 5, -.30, .1, -.23, .17, .82, .22, -.26, TITAN],
    [LATH, 4, .14, .1, -.18, .12, .75, .17, .15, TITAN],
  ],
  silicon: [
    [STONE, 7, 0, -.05, 0, .73, .43, .52, 0, CRUST],
    [CRYSTAL, 6, .04, .13, .02, .36, 1.21, .33, .12, AMBER],
    [CRYSTAL, 5, -.44, .12, -.03, .26, .83, .25, -.38, AMBER],
    [CRYSTAL, 6, .43, .11, -.09, .26, .71, .29, .43, AMBER],
    [CRYSTAL, 5, -.14, .03, .36, .17, .59, .18, -.39, AMBER],
  ],
  ice: [
    [STONE, 7, -.03, -.03, 0, .78, .52, .64, -.07, FROST],
    [BLOCK, 6, -.3, .09, -.08, .56, .82, .50, -.15, FROST],
    [BLOCK, 5, .39, .06, .05, .45, .61, .47, -.26, FROST],
    [BLOCK, 6, .11, -.02, .49, .34, .38, .29, .11, FROST],
  ],
  cobalt: [
    [STONE, 7, 0, -.06, -.02, .76, .53, .57, 0, CRUST],
    [BLOCK, 5, -.05, .18, .08, .51, .7, .49, -.14, BLUE],
    [BLOCK, 5, .4, .28, -.16, .33, .9, .29, .18, BLUE],
    [BLOCK, 5, -.43, .13, -.19, .30, .68, .33, -.34, BLUE],
    [BLOCK, 5, .26, .04, .37, .27, .45, .24, .23, BLUE],
  ],
  magnesium: [
    [STONE, 6, -.1, -.04, -.1, .6, .85, .53, -.16, CHALK],
    [STRATA, 7, .5, .02, .18, .38, .53, .4, .18, CHALK],
    [BLOCK, 4, -.37, .1, .24, .37, .62, .31, -.37, CHALK],
    [BLOCK, 4, .25, .25, -.2, .33, .59, .32, .55, CHALK],
  ],
  silicate: [
    [STRATA, 8, -.04, -.03, -.04, .67, .9, .62, -.28, SILICA],
    [STRATA, 6, .45, .03, .14, .43, .58, .39, .25, SILICA],
    [STRATA, 5, -.46, .04, .30, .37, .45, .37, -.16, SILICA],
  ],
  brine: [
    [STONE, 7, -.05, -.06, -.07, .77, .53, .55, .04, CRUST],
    [BLOCK, 4, -.37, .15, -.09, .31, .72, .32, -.14, SALT],
    [BLOCK, 4, -.08, .19, .21, .36, .62, .34, .23, SALT],
    [BLOCK, 4, .42, .17, -.06, .34, .87, .34, .13, SALT],
    [BLOCK, 4, .38, .02, .38, .25, .48, .22, -.28, SALT],
  ],
  nutrient: [
    [STRATA, 7, -.14, -.04, -.1, .62, .88, .58, -.31, CLAY],
    [STRATA, 7, .41, 0, .16, .48, .63, .43, .29, CLAY],
    [STONE, 6, -.47, -.04, .31, .33, .42, .28, -.08, CLAY],
  ],
  spore: [
    [STONE, 8, 0, -.04, -.01, .78, .57, .58, .06, CRUST],
    [STONE, 8, -.09, .23, .01, .43, .83, .46, -.32, MOSS],
    [STONE, 7, .43, .15, -.07, .32, .58, .35, .2, MOSS],
    [STONE, 6, -.44, .16, -.18, .31, .64, .29, -.24, MOSS],
    [STONE, 7, .34, .09, .31, .37, .48, .28, .14, MOSS],
  ],
  crystal: [
    [STONE, 8, 0, -.03, 0, .73, .47, .54, -.17, MOSS],
    [CRYSTAL, 5, -.1, .17, -.07, .34, 1.08, .34, -.2, OPAL],
    [CRYSTAL, 5, .34, .12, -.13, .26, .84, .28, .37, OPAL],
    [LATH, 5, -.40, .09, .16, .22, .66, .21, -.24, OPAL],
    [LATH, 5, .18, .12, .30, .23, .59, .21, .21, OPAL],
  ],
};

function facetRock([profile, sides, x, y, z, rx, height, rz, tilt, colors], random) {
  const angle = random() * Math.PI;
  const axis = Array.from({ length: sides }, (_, i) => ({ a: angle + i * 2 * Math.PI / sides + (random() - .5) * .23,
    v: .84 + .30 * random() }));
  const rings = profile.map(([v, r]) => axis.map(({ a, v: rough }) => [
    x + Math.cos(a) * rx * r * rough + tilt * v,
    y + v * height + (random() - .5) * .1 * height,
    z + Math.sin(a) * rz * r * rough,
  ]));
  const positions = [], rgb = [];
  const palette = colors.map(h => new THREE.Color(h));
  const emit = (a, b, c, band, shade) => {
    positions.push(...a, ...b, ...c);
    const { r, g, b: blue } = palette[band];
    for (let j = 0; j < 3; j++) rgb.push(r * shade, g * shade, blue * shade);
  };
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides, tone = .78 + .33 * random();
      emit(rings[r][i], rings[r+1][i], rings[r][j], profile[r][2], tone);
      emit(rings[r][j], rings[r+1][i], rings[r+1][j], profile[r][2], tone * (.88 + .18 * random()));
    }
  }
  const last = rings.length - 1;
  const cap = [x + tilt * profile[last][0], y + profile[last][0] * height, z];
  for (let i = 0; i < sides; i++) emit(rings[last][i], cap, rings[last][(i + 1) % sides], 2, .86 + .21 * random());
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  return geometry;
}

/** Art only. The legacy geometry still defines mining hits and world placement. */
export function makeOreModel(type, legacyBounds) {
  const seed = [...type].reduce((hash, char) => (Math.imul(hash, 31) + char.charCodeAt(0)) | 0, 33);
  const random = seedRand(seed);
  const parts = (DEPOSITS[type] ?? DEPOSITS.iron).map(part => facetRock(part, random));
  const model = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  model.computeBoundingBox();
  const bounds = model.boundingBox;
  const fromSize = bounds.getSize(new THREE.Vector3());
  const fitSize = legacyBounds.getSize(new THREE.Vector3());
  const legacyCenter = legacyBounds.getCenter(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  // Fit the old footprint/reach. Sink the visual base slightly so the seam
  // is buried on the sloped regolith, without moving any mining coordinates.
  model.translate(-center.x, -bounds.min.y, -center.z);
  model.scale(fitSize.x / fromSize.x, (fitSize.y + .14) / fromSize.y, fitSize.z / fromSize.z);
  model.translate(legacyCenter.x, legacyBounds.min.y - .14, legacyCenter.z);
  model.computeVertexNormals();
  model.computeBoundingBox();
  model.computeBoundingSphere();
  return model;
}

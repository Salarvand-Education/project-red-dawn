import * as THREE from 'three';

const SIZE = 256;
const TAU = 2 * Math.PI;

function hash(x, y, seed) {
  let h = Math.imul(x + seed, 374761393) ^ Math.imul(y - seed, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function wrap(n, p) { return ((n % p) + p) % p; }
function blend(a, b, v) { return a + (b - a) * v; }
function curve(t) { return t * t * (3 - 2 * t); }
// The pixels all sample the same periodic grid. Reuse its corner values and
// axis interpolation weights without changing the operation order or precision.
function noiseSampler(period, salt) {
  const corners = new Float64Array(period * period);
  const first = new Uint8Array(SIZE), next = new Uint8Array(SIZE);
  const weight = new Float64Array(SIZE);
  for (let y = 0; y < period; y++) for (let x = 0; x < period; x++) {
    corners[y * period + x] = hash(x, y, salt);
  }
  for (let i = 0; i < SIZE; i++) {
    const at = (i / SIZE) * period, cell = Math.floor(at);
    first[i] = cell;
    next[i] = (cell + 1) % period;
    weight[i] = curve(at - cell);
  }
  return (x, y) => {
    const left = first[x], right = next[x];
    const top = first[y] * period, bottom = next[y] * period;
    return blend(blend(corners[top + left], corners[top + right], weight[x]),
      blend(corners[bottom + left], corners[bottom + right], weight[x]), weight[y]);
  };
}

function texture(name, data) {
  // The terrain maps are opaque. RGB8 supplies an implicit alpha of 1 while
  // preserving every sampled color/normal value and the existing mip chain.
  const map = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBFormat);
  map.internalFormat = 'RGB8';
  map.name = name;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(34, 34);
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 2;
  map.needsUpdate = true;
  return map;
}

/** Neutral color modulation + tangent-space relief. No world height changes. */
export function createRegolithMaps() {
  if (typeof document === 'undefined') return {};
  const relief = new Float32Array(SIZE * SIZE);
  const albedo = new Uint8Array(relief.length * 3);
  const normal = new Uint8Array(albedo.length);
  const broadAt = noiseSampler(4, 81);
  const grainAt = noiseSampler(67, 41);
  const depositAt = noiseSampler(17, 71);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE, v = y / SIZE;
      const broad = broadAt(x, y);
      const grain = grainAt(x, y);
      const deposit = depositAt(x, y);
      const flecks = hash(x, y, 194) - .5;
      const i = y * SIZE + x;
      const sandstone = Math.sin(TAU * (3 * u + 5 * v + .9 * broad + .14 * deposit));
      relief[i] = .24 * deposit + .13 * grain + .13 * sandstone;
      const value = 228 + 21 * (deposit - .5) + 12 * flecks + 9 * sandstone;
      const hue = 4 * sandstone;
      albedo[i * 3] = Math.round(value + hue);
      albedo[i * 3 + 1] = Math.round(value);
      albedo[i * 3 + 2] = Math.round(value - hue);
    }
  }
  for (let y = 0; y < SIZE; y++) {
    const row = y * SIZE, prevRow = wrap(y - 1, SIZE) * SIZE, nextRow = wrap(y + 1, SIZE) * SIZE;
    for (let x = 0; x < SIZE; x++) {
      const dx = (relief[row + wrap(x - 1, SIZE)] - relief[row + wrap(x + 1, SIZE)]) * 3.5;
      const dy = (relief[prevRow + x] - relief[nextRow + x]) * 3.5;
      const inv = 1 / Math.hypot(dx, dy, 1), i = (row + x) * 3;
      normal[i] = Math.round((.5 + .5 * dx * inv) * 255);
      normal[i + 1] = Math.round((.5 + .5 * dy * inv) * 255);
      normal[i + 2] = Math.round((.5 + .5 * inv) * 255);
    }
  }
  return { map: texture('RegolithGrain', albedo), normalMap: texture('RegolithRelief', normal) };
}

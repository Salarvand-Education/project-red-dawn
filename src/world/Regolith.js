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
function noise(u, v, period, salt) {
  const x = u * period, y = v * period;
  const a = Math.floor(x), b = Math.floor(y);
  const ax = curve(x - a), by = curve(y - b);
  const p = wrap(a, period), q = wrap(b, period);
  const s = (p + 1) % period, t = (q + 1) % period;
  return blend(blend(hash(p, q, salt), hash(s, q, salt), ax),
    blend(hash(p, t, salt), hash(s, t, salt), ax), by);
}

function texture(name, data) {
  const map = new THREE.DataTexture(data, SIZE, SIZE);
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
  const albedo = new Uint8Array(relief.length * 4);
  const normal = new Uint8Array(albedo.length);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE, v = y / SIZE;
      const broad = noise(u, v, 4, 81);
      const grain = noise(u, v, 67, 41);
      const deposit = noise(u, v, 17, 71);
      const flecks = hash(x, y, 194) - .5;
      const i = y * SIZE + x;
      const sandstone = Math.sin(TAU * (3 * u + 5 * v + .9 * broad + .14 * deposit));
      relief[i] = .24 * deposit + .13 * grain + .13 * sandstone;
      const value = 228 + 21 * (deposit - .5) + 12 * flecks + 9 * sandstone;
      const hue = 4 * sandstone;
      albedo[i * 4] = Math.round(value + hue);
      albedo[i * 4 + 1] = Math.round(value);
      albedo[i * 4 + 2] = Math.round(value - hue);
      albedo[i * 4 + 3] = 255;
    }
  }
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = (relief[y * SIZE + wrap(x - 1, SIZE)] - relief[y * SIZE + wrap(x + 1, SIZE)]) * 3.5;
      const dy = (relief[wrap(y - 1, SIZE) * SIZE + x] - relief[wrap(y + 1, SIZE) * SIZE + x]) * 3.5;
      const inv = 1 / Math.hypot(dx, dy, 1), i = (y * SIZE + x) * 4;
      normal[i] = Math.round((.5 + .5 * dx * inv) * 255);
      normal[i + 1] = Math.round((.5 + .5 * dy * inv) * 255);
      normal[i + 2] = Math.round((.5 + .5 * inv) * 255);
      normal[i + 3] = 255;
    }
  }
  return { map: texture('RegolithGrain', albedo), normalMap: texture('RegolithRelief', normal) };
}

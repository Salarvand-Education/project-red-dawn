import * as THREE from 'three';

export const TERRAIN_SIZE = 180;
export const TERRAIN_HALF = 90;
export const TERRAIN_SEGMENTS = 120;

function clamp01(value) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** Hermite smoothstep that works with either edge order. */
function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function hash2(ix, iz) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function valueNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Fractal brownian motion in the 0..1 range. */
function fbm(x, z, octaves) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, z * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

// Vertex palettes are authored in sRGB hex; THREE.Color converts them to the
// linear working space so lighting and tone mapping stay correct.
const BARREN = {
  low: new THREE.Color('#4d2a23'),
  mid: new THREE.Color('#a64b2c'),
  high: new THREE.Color('#c0713f'),
  peak: new THREE.Color('#d59b68'),
  rock: new THREE.Color('#33272a'),
};
const LUSH = {
  low: new THREE.Color('#2c4f2b'),
  mid: new THREE.Color('#4a6f37'),
  high: new THREE.Color('#7c874b'),
  peak: new THREE.Color('#a3ad76'),
  rock: new THREE.Color('#4b463f'),
};

function samplePalette(palette, t, rockWeight, variation, out, offset) {
  // low -> mid -> high -> peak as elevation rises
  let r;
  let g;
  let b;
  if (t < 0.3) {
    const w = smoothstep(0, 0.3, t);
    r = palette.low.r + (palette.mid.r - palette.low.r) * w;
    g = palette.low.g + (palette.mid.g - palette.low.g) * w;
    b = palette.low.b + (palette.mid.b - palette.low.b) * w;
  } else if (t < 0.68) {
    const w = smoothstep(0.3, 0.68, t);
    r = palette.mid.r + (palette.high.r - palette.mid.r) * w;
    g = palette.mid.g + (palette.high.g - palette.mid.g) * w;
    b = palette.mid.b + (palette.high.b - palette.mid.b) * w;
  } else {
    const w = smoothstep(0.68, 1, t);
    r = palette.high.r + (palette.peak.r - palette.high.r) * w;
    g = palette.high.g + (palette.peak.g - palette.high.g) * w;
    b = palette.high.b + (palette.peak.b - palette.high.b) * w;
  }

  r += (palette.rock.r - r) * rockWeight;
  g += (palette.rock.g - g) * rockWeight;
  b += (palette.rock.b - b) * rockWeight;

  out[offset] = Math.min(1, r * variation);
  out[offset + 1] = Math.min(1, g * variation);
  out[offset + 2] = Math.min(1, b * variation);
}

/**
 * Procedural Martian terrain: analytic height field, flat-shaded low-poly mesh
 * and precomputed barren/lush vertex colours that can be blended at runtime.
 */
export class Terrain {
  constructor() {
    this.lushness = 0;
    this.size = TERRAIN_SIZE;
    this.halfSize = TERRAIN_HALF;

    // Bind so the sampler can be passed around as a plain function.
    this.getHeightAt = this.getHeightAt.bind(this);

    this._buildGeometry();
  }

  /**
   * Analytic terrain height at any world (x, z). The landing zone is flattened
   * to y = 0 so the pod always sits on level ground.
   */
  getHeightAt(x, z) {
    const r = Math.sqrt(x * x + z * z);

    let h = (fbm(x * 0.016 + 11.3, z * 0.016 - 4.7, 4) - 0.5) * 9.5;
    h += (fbm(x * 0.055 - 3.1, z * 0.055 + 8.2, 3) - 0.5) * 2.4;
    h += Math.sin(x * 0.045 + z * 0.021) * 0.85 + Math.cos(z * 0.05 - x * 0.018) * 0.65;

    // Two broad basins that later phases can flood with the water plane.
    const bx = x - 26;
    const bz = z - 27;
    const basinA = 1 - smoothstep(0, 23, Math.sqrt(bx * bx + bz * bz));
    h -= basinA * 3.4;

    const cx = x + 32;
    const cz = z + 24;
    const basinB = 1 - smoothstep(0, 18, Math.sqrt(cx * cx + cz * cz));
    h -= basinB * 2.4;

    // Raised rim around the playable area for a stronger horizon silhouette.
    const rim = smoothstep(60, 96, r);
    h += rim * rim * (15 + (fbm(x * 0.03 + 21.0, z * 0.03 - 9.0, 3) - 0.5) * 13);

    // Flatten the landing zone.
    const padBlend = 1 - smoothstep(8.5, 21, r);
    h *= 1 - padBlend;

    return h;
  }

  /** Gradient magnitude (rise over run) at a world position. */
  getSlopeAt(x, z) {
    const e = 0.8;
    const dx = (this.getHeightAt(x + e, z) - this.getHeightAt(x - e, z)) / (2 * e);
    const dz = (this.getHeightAt(x, z + e) - this.getHeightAt(x, z - e)) / (2 * e);
    return Math.hypot(dx, dz);
  }

  _buildGeometry() {
    const segments = TERRAIN_SEGMENTS;
    const gridSize = (segments + 1) * (segments + 1);

    const plane = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segments, segments);
    plane.rotateX(-Math.PI / 2);

    const position = plane.attributes.position;
    const heightByVertex = new Float32Array(gridSize);
    const barrenGrid = new Float32Array(gridSize * 3);
    const lushGrid = new Float32Array(gridSize * 3);

    for (let i = 0; i < gridSize; i++) {
      const x = position.getX(i);
      const z = position.getZ(i);
      const h = this.getHeightAt(x, z);
      position.setY(i, h);
      heightByVertex[i] = h;

      const slope = this.getSlopeAt(x, z);
      const elevation = clamp01((h + 6) / 22);
      const rockWeight = smoothstep(0.55, 1.7, slope) * 0.8;
      const variation = 0.88 + valueNoise(x * 0.12 + 3.7, z * 0.12 - 8.1) * 0.2;

      samplePalette(BARREN, elevation, rockWeight, variation, barrenGrid, i * 3);
      samplePalette(LUSH, elevation, rockWeight, variation, lushGrid, i * 3);
    }

    const index = plane.index;
    const vertexCount = index.count;
    const geometry = plane.toNonIndexed();
    plane.dispose();

    // Expand the per-grid-vertex palettes to the non-indexed vertex layout.
    const barrenColors = new Float32Array(vertexCount * 3);
    const lushColors = new Float32Array(vertexCount * 3);
    const colors = new Float32Array(vertexCount * 3);
    for (let i = 0; i < vertexCount; i++) {
      const source = index.getX(i) * 3;
      const target = i * 3;
      barrenColors[target] = barrenGrid[source];
      barrenColors[target + 1] = barrenGrid[source + 1];
      barrenColors[target + 2] = barrenGrid[source + 2];
      lushColors[target] = lushGrid[source];
      lushColors[target + 1] = lushGrid[source + 1];
      lushColors[target + 2] = lushGrid[source + 2];
      colors[target] = barrenGrid[source];
      colors[target + 1] = barrenGrid[source + 1];
      colors[target + 2] = barrenGrid[source + 2];
    }

    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();

    this.heightByVertex = heightByVertex;
    this.barrenColors = barrenColors;
    this.lushColors = lushColors;
    this.geometry = geometry;

    const material = new THREE.MeshStandardMaterial({
      name: 'TerrainMaterial',
      vertexColors: true,
      roughness: 0.97,
      metalness: 0.0,
      flatShading: true,
    });

    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'Terrain';
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
  }

  /**
   * Blend the terrain palette from dusty red wasteland (0) to mossy greens (1).
   * Uses precomputed palettes, so the cost is a simple per-vertex lerp.
   */
  setLushness(value) {
    const t = clamp01(value);
    if (Math.abs(t - this.lushness) < 0.0015) return;
    this.lushness = t;

    const attribute = this.geometry.attributes.color;
    const array = attribute.array;
    const barren = this.barrenColors;
    const lush = this.lushColors;
    const inv = 1 - t;

    for (let i = 0; i < array.length; i++) {
      array[i] = barren[i] * inv + lush[i] * t;
    }
    attribute.needsUpdate = true;
  }
}

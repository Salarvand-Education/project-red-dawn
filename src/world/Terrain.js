import * as THREE from 'three';
import { createRegolithMaps } from './Regolith.js';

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
  low: new THREE.Color('#bc786d'), mid: new THREE.Color('#d39c86'),
  high: new THREE.Color('#e4bc98'), peak: new THREE.Color('#f0d7b1'),
  rock: new THREE.Color('#7d574f'),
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
    this.localEcology = null;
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
  getHeightAt(x, z, siteOnly = false) {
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

    const shoulder = smoothstep(8.5, 21, r);
    // Seeded ore and scenery sites keep the original placement rule.
    if (siteOnly) return h * (1 - (1 - shoulder));
    const roll = smoothstep(9.5, 16, r) * (1 - smoothstep(28, 54, r));
    const undulation = 0.73 * Math.sin(x * 0.23 + z * 0.12)
                     + 0.48 * Math.cos(z * 0.30 - x * 0.11)
                     + 0.22 * Math.sin(x * 0.36 - z * 0.29);
    return h * shoulder + roll * undulation;
  }

  // Match the two triangles in each drawn terrain square.
  getSurfaceHeightAt(x, z) {
    const cells = TERRAIN_SEGMENTS;
    const gx = Math.max(0, Math.min(cells, (x + this.halfSize) * cells / this.size));
    const gz = Math.max(0, Math.min(cells, (z + this.halfSize) * cells / this.size));
    const col = Math.min(cells - 1, Math.floor(gx));
    const row = Math.min(cells - 1, Math.floor(gz));
    const fx = gx - col, fz = gz - row, stride = cells + 1;
    const h = this.heightByVertex, i = row * stride + col;
    const a = h[i], b = h[i + stride], c = h[i + stride + 1], d = h[i + 1];
    return fx + fz <= 1 ? a + (d - a) * fx + (b - a) * fz
                       : c + (b - c) * (1 - fx) + (d - c) * (1 - fz);
  }

  /** Gradient magnitude (rise over run) at a world position. */
  getSlopeAt(x, z, siteOnly = false) {
    const e = 0.8;
    const dx = (this.getHeightAt(x + e, z, siteOnly) - this.getHeightAt(x - e, z, siteOnly)) / (2 * e);
    const dz = (this.getHeightAt(x, z + e, siteOnly) - this.getHeightAt(x, z - e, siteOnly)) / (2 * e);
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

      const band = valueNoise(x * 0.065 + 4.1, z * 0.065 - 2.3);
      const scatter = valueNoise(x * 0.18 - 2.6, z * 0.18 + 7.4);
      // Pigment contrasts at world scale rather than repeating larger shapes
      // in the detail tile. This shading doesn't change the terrain surface.
      const darkBasalt = smoothstep(.50, .84, scatter) * .50;
      const layer = .5 + .5 * Math.sin(1.88 * h + .06 * x - .025 * z + (band - .5) * .65);
      const banded = .7 * smoothstep(.59, .88, layer);
      const exposed = Math.max(rockWeight * .54, banded, darkBasalt * .18);
      const barrenLevel = clamp01(elevation + (band - .45) * .43 + .2);
      samplePalette(BARREN, barrenLevel, exposed, variation, barrenGrid, i * 3);
      samplePalette(LUSH, clamp01(elevation + (band - .5) * .2), Math.max(rockWeight, darkBasalt * .60), variation, lushGrid, i * 3);
    }

    // Keep one vertex per grid coordinate instead of repeating it per triangle.
    plane.setAttribute('color', new THREE.BufferAttribute(barrenGrid.slice(), 3));
    plane.computeVertexNormals();
    plane.computeBoundingSphere();
    plane.computeBoundingBox();
    this.heightByVertex = heightByVertex;
    this.barrenColors = barrenGrid;
    this.lushColors = lushGrid;
    this.geometry = plane;
    const material = new THREE.MeshStandardMaterial({
      name: 'TerrainMaterial', vertexColors: true, ...createRegolithMaps(),
      normalScale: new THREE.Vector2(.39, .39), roughness: 0.96, metalness: 0,
    });
    this.mesh = new THREE.Mesh(plane, material);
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
    this._refreshPalette();
  }

  setLocalEcology(local) {
    if (this.localEcology?.key === local?.key) return;
    this.localEcology = local;
    this._refreshPalette();
  }

  _refreshPalette() {
    const t = this.lushness;
    const attribute = this.geometry.attributes.color;
    const array = attribute.array;
    const barren = this.barrenColors;
    const lush = this.lushColors;
    const inv = 1 - t;

    for (let i = 0; i < array.length; i++) {
      array[i] = barren[i] * inv + lush[i] * t;
    }
    const patches = this.localEcology?.patches;
    if (patches?.length) {
      const pos = this.geometry.attributes.position;
      for(let i=0; i<pos.count; i++){
        let weight=t, shade=0;
        const x=pos.getX(i), z=pos.getZ(i);
        for(const local of patches){
          const distance=Math.hypot(x-local.x,z-local.z);
          if(distance>=local.radius)continue;
          const blend=1-smoothstep(local.radius*.35,local.radius,distance);
          weight=Math.max(weight,local.strength*blend);
          shade=Math.max(shade,local.damp*blend);
        }
        if(weight===t&&!shade)continue;
        for(let side=0;side<3;side++){
          const j=i*3+side;
          array[j]=(barren[j]*(1-weight)+lush[j]*weight)*(1-shade);
        }
      }
    }
    attribute.needsUpdate = true;
  }
}

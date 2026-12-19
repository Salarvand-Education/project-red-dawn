import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BALANCE, daylightAt } from '../gameplay/TerraformBalance.js';
import { DustVeils } from './DustVeils.js';
import { FarHorizon } from './FarHorizon.js';

const SKY_VERTEX = /* glsl */ `
varying vec3 vWorldPosition;
void main() {
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPosition.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 topColor;
uniform vec3 horizonColor;
uniform vec3 bottomColor;
uniform vec3 sunColor;
uniform vec3 sunDirection;
uniform float nightSky;
uniform float weathering;
varying vec3 vWorldPosition;
void main() {
  vec3 dir = normalize(vWorldPosition - cameraPosition);
  float elevation = dir.y;
  vec3 col = mix(horizonColor, topColor, smoothstep(-0.015, 0.55, elevation));
  col = mix(col, bottomColor, 1.0 - smoothstep(-0.27, 0.0, elevation));
  float nearSun = max(dot(dir, sunDirection), 0.0);
  float glimmer = pow(nearSun, 48.0) * .37 + pow(nearSun, 570.0) * 1.7;
  float disk = smoothstep(.99972, .99985, nearSun) * 12.0;
  float duskBand = exp(-abs(elevation - .045) * 11.) * (.56 + .44 * nearSun);
  col += sunColor * (glimmer + disk + duskBand * weathering * .24);
  // Small stars above the haze, invisible in daylight and near the horizon.
  vec2 st = vec2(atan(dir.z, dir.x) * 98., elevation * 171.);
  vec2 cell = floor(st);
  float seed = fract(sin(dot(cell, vec2(17.19, 31.57))) * 31452.4156);
  float spot = 1.0 - smoothstep(.045, .18, length(fract(st) - vec2(.5)));
  col += vec3(.67,.78,1.) * spot * step(.986, seed) * nightSky * smoothstep(.12,.43,elevation);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const KEYS = ['skyTop', 'skyHorizon', 'skyBottom', 'fog', 'sun', 'hemiSky', 'hemiGround', 'dust'];

const PALETTE = {
  barren: {
    skyTop: '#474662',
    skyHorizon: '#d27560',
    skyBottom: '#825461',
    fog: '#b47072',
    sun: '#ffbc8e',
    hemiSky: '#c3c6ec',
    hemiGround: '#786585',
    dust: '#ffd5ac',
  },
  lush: {
    skyTop: '#1a66d6',
    skyHorizon: '#a9dcff',
    skyBottom: '#6fa8da',
    fog: '#b9def4',
    sun: '#fff3dc',
    hemiSky: '#c5e5ff',
    hemiGround: '#3d5a35',
    dust: '#eaf6ff',
  },
};

const DUST_COUNT = 220;
const DUST_HALF = 16;
const DUST_SPAN = DUST_HALF * 2;
const DUST_HEIGHT = 11;

const CLOUD_COUNT = 18;
const RAIN_COUNT = 180;
const { length: DAY_LENGTH, rainPeriod: RAIN_PERIOD, rainStart: RAIN_START } = BALANCE.day;

function createDustTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 32, 32);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createCloudGeometry() {
  const blobs = [
    [0, 0, 0, 2.2, 1.2, 1.6],
    [2.1, -0.2, 0.3, 1.6, 0.95, 1.2],
    [-2.0, -0.25, -0.2, 1.5, 0.9, 1.3],
    [0.6, 0.5, -0.4, 1.4, 0.9, 1.1],
    [-0.9, 0.4, 0.5, 1.2, 0.8, 1.0],
  ];
  const list = [];
  for (const [x, y, z, sx, sy, sz] of blobs) {
    const g = new THREE.IcosahedronGeometry(1, 0);
    g.deleteAttribute('uv');
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    list.push(g);
  }
  const merged = mergeGeometries(list, false);
  for (const g of list) g.dispose();
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function formatClock(dayTime, dayCount) {
  const totalMinutes = Math.floor(dayTime * 24 * 60);
  const hours = Math.floor(totalMinutes / 60) % 24;
  const minutes = totalMinutes % 60;
  const hh = hours < 10 ? `0${hours}` : `${hours}`;
  const mm = minutes < 10 ? `0${minutes}` : `${minutes}`;
  return `Day ${dayCount} · ${hh}:${mm}`;
}

/**
 * Sky dome, distance fog, hemisphere fill, the single shadow-casting sun,
 * day/night cycle, floating dust motes, low-poly clouds, light rain and the
 * terraform look interpolation.
 */
export class Environment {
  constructor(scene, bus) {
    this.scene = scene;
    this.bus = bus;
    this.priority = 20;

    this.terraform = 0;
    this.targetTerraform = 0;
    this.terrainLush = 0;
    this.targetTerrain = 0;
    this.cloud = 0;
    this.targetCloud = 0;
    this.terrain = null;

    // Day/night: 0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset.
    this.dayTime = BALANCE.day.startsAt;
    this.dayCount = 1;
    this.daylight = 1;
    this.sunElevation = 1;
    this._lastDaylight = -1;
    this._timeEmit = 0;

    this._focus = new THREE.Vector3();
    this._shadowOffset = new THREE.Vector3(46, 62, 28);
    this._sunDirection = this._shadowOffset.clone().normalize();

    // --- palette storage (no allocations after construction)
    this._barren = {};
    this._lush = {};
    this._current = {};
    this._nightSky = new THREE.Color('#35405f');
    this._nightHorizon = new THREE.Color('#60516b');
    this._nightGround = new THREE.Color('#503944');
    this._nightHemiSky = new THREE.Color('#b7c8ff');
    this._nightHemiGround = new THREE.Color('#765a68');
    this._nightMoon = new THREE.Color('#abbfff');
    for (const key of KEYS) {
      this._barren[key] = new THREE.Color(PALETTE.barren[key]);
      this._lush[key] = new THREE.Color(PALETTE.lush[key]);
      this._current[key] = new THREE.Color();
    }

    // --- fog
    this.fog = new THREE.Fog(0xbf6a44, 24, 122);
    scene.fog = this.fog;

    // --- sky dome
    this.skyUniforms = {
      topColor: { value: new THREE.Color() },
      horizonColor: { value: new THREE.Color() },
      bottomColor: { value: new THREE.Color() },
      sunColor: { value: new THREE.Color() },
      sunDirection: { value: this._sunDirection.clone() },
      nightSky: { value: 0 },
      weathering: { value: 1 },
    };
    const skyMaterial = new THREE.ShaderMaterial({
      name: 'SkyDomeMaterial',
      uniforms: this.skyUniforms,
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: true,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), skyMaterial);
    this.sky.name = 'SkyDome';
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky);
    this.farHorizon = new FarHorizon(scene);

    // --- lights
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.9);
    this.hemi.name = 'HemisphereFill';
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.sun.name = 'SunLight';
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const shadowCamera = this.sun.shadow.camera;
    shadowCamera.left = -32;
    shadowCamera.right = 32;
    shadowCamera.top = 32;
    shadowCamera.bottom = -32;
    shadowCamera.near = 10;
    shadowCamera.far = 170;
    shadowCamera.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    this.sun.position.copy(this._shadowOffset);
    scene.add(this.sun);
    scene.add(this.sun.target);

    // --- floating dust motes (a single Points draw call)
    this.dustPositions = new Float32Array(DUST_COUNT * 3);
    for (let i = 0; i < DUST_COUNT; i++) {
      const j = i * 3;
      this.dustPositions[j] = (Math.random() * 2 - 1) * DUST_HALF;
      this.dustPositions[j + 1] = Math.random() * DUST_HEIGHT;
      this.dustPositions[j + 2] = (Math.random() * 2 - 1) * DUST_HALF;
    }
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    dustGeometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
    this.dustMaterial = new THREE.PointsMaterial({
      name: 'DustMotes',
      color: 0xffd3a8,
      size: 0.14,
      map: createDustTexture(),
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: true,
      fog: true,
    });
    this.dust = new THREE.Points(dustGeometry, this.dustMaterial);
    this.dust.name = 'DustMotes';
    this.dust.frustumCulled = false;
    scene.add(this.dust);
    this.veils = new DustVeils(scene);

    // --- low-poly clouds (Stage 2, one InstancedMesh draw call)
    this.cloudMaterial = new THREE.MeshStandardMaterial({
      name: 'CloudMaterial',
      color: '#ffffff',
      roughness: 1,
      metalness: 0,
      flatShading: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.cloudMesh = new THREE.InstancedMesh(createCloudGeometry(), this.cloudMaterial, CLOUD_COUNT);
    this.cloudMesh.name = 'Clouds';
    this.cloudMesh.frustumCulled = false;
    this.cloudMesh.castShadow = false;
    this.cloudMesh.receiveShadow = false;
    this.cloudMesh.visible = false;
    {
      const dummy = new THREE.Object3D();
      for (let i = 0; i < CLOUD_COUNT; i++) {
        const angle = (i / CLOUD_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
        const radius = 22 + Math.random() * 62;
        dummy.position.set(Math.cos(angle) * radius, 36 + Math.random() * 14, Math.sin(angle) * radius);
        dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
        const s = 3.0 + Math.random() * 3.6;
        dummy.scale.set(s, s * (0.8 + Math.random() * 0.35), s);
        dummy.updateMatrix();
        this.cloudMesh.setMatrixAt(i, dummy.matrix);
      }
      this.cloudMesh.instanceMatrix.needsUpdate = true;
    }
    scene.add(this.cloudMesh);
    this._cloudBaseY = 0;

    // --- light rain (Stage 2, pooled points)
    this.rainPositions = new Float32Array(RAIN_COUNT * 3);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const j = i * 3;
      this.rainPositions[j] = (Math.random() * 2 - 1) * 13;
      this.rainPositions[j + 1] = Math.random() * 18;
      this.rainPositions[j + 2] = (Math.random() * 2 - 1) * 13;
    }
    const rainGeometry = new THREE.BufferGeometry();
    rainGeometry.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    rainGeometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
    this.rainMaterial = new THREE.PointsMaterial({
      name: 'RainDrops',
      color: '#c9ecff',
      size: 0.12,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: true,
    });
    this.rain = new THREE.Points(rainGeometry, this.rainMaterial);
    this.rain.name = 'Rain';
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);
    this.raining = false;

    this._applyTerraform();
  }

  bindTerrain(terrain) {
    this.terrain = terrain;
    terrain.setLushness(this.terrainLush);
  }

  /** Set the visual targets: overall look (0..1) and the terrain greenness (0..1). */
  setTerraformTarget(value, terrainValue) {
    const v = Number(value);
    if (!Number.isFinite(v)) return;
    this.targetTerraform = clamp01(v);
    this.targetTerrain = terrainValue === undefined ? this.targetTerraform : clamp01(Number(terrainValue) || 0);
  }

  setTerraformInstant(sky, terrain, cloud) {
    this.setTerraformTarget(sky, terrain);
    this.setCloudTarget(cloud);
    this.terraform = this.targetTerraform;
    this.terrainLush = this.targetTerrain;
    this.cloud = this.targetCloud;
    this.cloudMesh.visible = this.cloud > 0.02;
    this.cloudMaterial.opacity = this.cloud * 0.92;
    this.rain.visible = this.raining = false;
    this._applyTerraform();
  }

  getTerraform() {
    return this.targetTerraform;
  }

  setCloudTarget(value) {
    this.targetCloud = clamp01(Number(value) || 0);
  }

  setTime(dayTime, dayCount) {
    const t = Number(dayTime);
    if (Number.isFinite(t)) this.dayTime = ((t % 1) + 1) % 1;
    const d = Math.floor(Number(dayCount));
    if (Number.isFinite(d) && d >= 1) this.dayCount = d;
    this._lastDaylight = -1;
  }

  getTime() {
    return { dayTime: this.dayTime, dayCount: this.dayCount };
  }

  getDaylight() {
    return this.daylight;
  }

  update(dt, elapsed, camera) {
    // --- day/night clock
    this.dayTime += dt / DAY_LENGTH;
    while (this.dayTime >= 1) {
      this.dayTime -= 1;
      this.dayCount += 1;
    }
    const elev = Math.sin((this.dayTime - 0.25) * Math.PI * 2);
    this.sunElevation = elev;
    const daylight = daylightAt(this.dayTime);
    this.daylight = daylight;

    // --- ease visual targets
    let paletteChanged = false;
    const diff = this.targetTerraform - this.terraform;
    if (Math.abs(diff) > 0.0004) {
      this.terraform += diff * (1 - Math.exp(-1.8 * dt));
      if (Math.abs(this.targetTerraform - this.terraform) < 0.0008) this.terraform = this.targetTerraform;
      paletteChanged = true;
    }
    const tDiff = this.targetTerrain - this.terrainLush;
    if (Math.abs(tDiff) > 0.0004) {
      this.terrainLush += tDiff * (1 - Math.exp(-1.3 * dt));
      if (Math.abs(this.targetTerrain - this.terrainLush) < 0.0008) this.terrainLush = this.targetTerrain;
      paletteChanged = true;
    }
    const cDiff = this.targetCloud - this.cloud;
    if (Math.abs(cDiff) > 0.0006) {
      this.cloud += cDiff * (1 - Math.exp(-1.1 * dt));
      if (Math.abs(this.targetCloud - this.cloud) < 0.001) this.cloud = this.targetCloud;
      this.cloudMaterial.opacity = this.cloud * 0.92;
      this.cloudMesh.visible = this.cloud > 0.02;
    }
    if (paletteChanged || Math.abs(daylight - this._lastDaylight) > 0.004) {
      this._lastDaylight = daylight;
      this._applyTerraform();
    }

    // --- sun / sky follow the camera
    this.sky.position.copy(camera.position);
    // The light travels across the scene independently of the gameplay
    // daylight curve above. Preserve the existing daylight/stage API.
    const azimuth = .9 + (this.dayTime - .35) * 2.8;
    const sunAngle = Math.max(-.11, Math.min(.94, elev * 1.06));
    const horizontal = Math.cos(sunAngle);
    this._sunDirection.set(Math.sin(azimuth) * horizontal, Math.sin(sunAngle), Math.cos(azimuth) * horizontal);
    this.skyUniforms.sunDirection.value.copy(this._sunDirection);
    const twilight = THREE.MathUtils.smoothstep(elev, -.14, .04);
    this.skyUniforms.sunColor.value.copy(this._current.sun).multiplyScalar(twilight);
    this.skyUniforms.nightSky.value = (1 - twilight) * .8;
    this._shadowOffset.set(Math.sin(azimuth) * 51, 9 + 35 * Math.max(elev, 0.05), Math.cos(azimuth) * 51);
    this.veils.update(elapsed, this.terrain, this.terraform, daylight);
    this._focus.set(camera.position.x, camera.position.y - 1.7, camera.position.z);
    this.sun.target.position.copy(this._focus);
    this.sun.position.copy(this._focus).add(this._shadowOffset);

    if (this.dust.visible) this._updateDust(dt, elapsed, camera);
    if (this.cloudMesh.visible) {
      this._cloudBaseY = Math.sin(elapsed * 0.12) * 0.6;
      this.cloudMesh.position.y = this._cloudBaseY;
    }
    this._updateRain(dt, elapsed, camera);

    // --- clock for the HUD
    this._timeEmit += dt;
    if (this._timeEmit >= 0.5) {
      this._timeEmit = 0;
      this.bus.emit('time:change', {
        dayTime: this.dayTime,
        dayCount: this.dayCount,
        daylight,
        label: formatClock(this.dayTime, this.dayCount),
      });
    }
  }

  _updateDust(dt, elapsed, camera) {
    const pos = this.dustPositions;
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;
    const bottom = cy - 2.5;
    const top = bottom + DUST_HEIGHT;

    for (let i = 0; i < DUST_COUNT; i++) {
      const j = i * 3;
      let x = pos[j] + (0.42 + 0.18 * Math.sin(i * 1.7)) * dt;
      let y = pos[j + 1] + Math.sin(elapsed * 0.6 + i * 1.31) * 0.09 * dt;
      let z = pos[j + 2] + (0.16 + 0.12 * Math.cos(i * 2.3)) * dt;

      const dx = x - cx;
      if (dx > DUST_HALF) x -= DUST_SPAN;
      else if (dx < -DUST_HALF) x += DUST_SPAN;

      const dz = z - cz;
      if (dz > DUST_HALF) z -= DUST_SPAN;
      else if (dz < -DUST_HALF) z += DUST_SPAN;

      if (y > top) y -= DUST_HEIGHT;
      else if (y < bottom) y += DUST_HEIGHT;

      pos[j] = x;
      pos[j + 1] = y;
      pos[j + 2] = z;
    }
    this.dust.geometry.attributes.position.needsUpdate = true;
  }

  _updateRain(dt, elapsed, camera) {
    const time = elapsed % RAIN_PERIOD;
    const raining = this.cloud > BALANCE.day.rainCloudThreshold && time > RAIN_START;
    this.raining = raining;
    this.rain.visible = raining;
    if (!raining) return;

    const pos = this.rainPositions;
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;
    const bottom = cy - 4;
    const span = 13;

    for (let i = 0; i < RAIN_COUNT; i++) {
      const j = i * 3;
      let x = pos[j];
      let y = pos[j + 1] - 17 * dt;
      let z = pos[j + 2];

      // Wrap around the camera in world space.
      if (x - cx > span) x -= span * 2;
      else if (x - cx < -span) x += span * 2;
      if (z - cz > span) z -= span * 2;
      else if (z - cz < -span) z += span * 2;

      if (y < bottom) {
        y += 18;
        x = cx + (Math.random() * 2 - 1) * span;
        z = cz + (Math.random() * 2 - 1) * span;
      }
      pos[j] = x;
      pos[j + 1] = y;
      pos[j + 2] = z;
    }
    this.rain.geometry.attributes.position.needsUpdate = true;
  }

  _applyTerraform() {
    const t = this.terraform;
    const current = this._current;
    for (const key of KEYS) {
      current[key].lerpColors(this._barren[key], this._lush[key], t);
    }

    const dl = this.daylight;
    const skyNight = 0.70 + 0.30 * dl;
    const fogNight = 0.79 + 0.21 * dl;
    const night = 1 - THREE.MathUtils.smoothstep(dl, 0, 0.53);
    current.skyTop.lerp(this._nightSky, night);
    current.skyHorizon.lerp(this._nightHorizon, night);
    current.skyBottom.lerp(this._nightGround, night);
    current.fog.lerp(this._nightHorizon, night * 0.85);
    current.hemiSky.lerp(this._nightHemiSky, night);
    current.hemiGround.lerp(this._nightHemiGround, night);

    this.skyUniforms.topColor.value.copy(current.skyTop).multiplyScalar(skyNight);
    this.skyUniforms.horizonColor.value.copy(current.skyHorizon).multiplyScalar(skyNight);
    this.skyUniforms.bottomColor.value.copy(current.skyBottom).multiplyScalar(skyNight);
    this.skyUniforms.weathering.value = 1 - t;

    this.fog.color.copy(current.fog).multiplyScalar(fogNight);
    this.farHorizon.tint(this.skyUniforms.horizonColor.value, this.skyUniforms.topColor.value);
    this.fog.near = lerp(26, 46, t);
    this.fog.far = lerp(145, 265, t);

    this.sun.color.copy(current.sun).lerp(this._nightMoon, night);
    this.sun.intensity = lerp(2.15, 2.65, t) * (0.19 + 0.81 * dl);

    this.hemi.color.copy(current.hemiSky);
    this.hemi.groundColor.copy(current.hemiGround);
    this.hemi.intensity = lerp(1.03, 1.02, t) + 0.44 * night;

    this.dustMaterial.color.copy(current.dust);
    this.dustMaterial.opacity = 0.55 * Math.pow(1 - t, 1.3) * (0.5 + 0.5 * dl);
    this.dust.visible = this.dustMaterial.opacity > 0.02;

    if (this.terrain) this.terrain.setLushness(this.terrainLush);
  }
}

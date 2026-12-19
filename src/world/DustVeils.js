import * as THREE from 'three';

const VERTEX = /* glsl */ `
varying vec2 vUv;
varying float vRange;
varying float vSeed;
attribute float seed;
void main() {
  vUv = uv;
  vSeed = seed;
  vec4 view = modelViewMatrix * instanceMatrix * vec4(position, 1.);
  vRange = length(view.xyz);
  gl_Position = projectionMatrix * view;
}`;
const FRAGMENT = /* glsl */ `
uniform float clock;
uniform float amount;
uniform vec3 lightDust;
varying vec2 vUv;
varying float vRange;
varying float vSeed;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i + vec2(1,0)),u.x),
             mix(hash(i + vec2(0,1)),hash(i + vec2(1,1)),u.x),u.y);
}
void main() {
  float edge = smoothstep(0., .28, vUv.x) * (1. - smoothstep(.64, 1., vUv.x));
  vec2 gust = vec2(vUv.x * 6.2 - clock * .28, vUv.y * 3.8) + vec2(vSeed * 21.);
  float billow = noise(gust) * .74 + noise(gust * 2.1) * .26;
  float height = smoothstep(.0,.20,vUv.y) * (1. - smoothstep(.18, .96, vUv.y));
  float haze = smoothstep(4.,9.,vRange) * (1. - smoothstep(46.,83.,vRange));
  float drift = .67 + .33 * sin(vSeed * 18. + clock * .57);
  float alpha = amount * height * edge * haze * drift * smoothstep(.27,.73,billow);
  gl_FragColor = vec4(lightDust * (.85 + .24 * billow), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Thin moving sheets at the terrain surface, outside interaction and physics.
// Vary their height with terrain and fade them at distance and after terraforming.
export class DustVeils {
  constructor(scene) {
    const count = 24;
    const geometry = new THREE.PlaneGeometry();
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) seeds[i] = (i * .618034) % 1;
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 1));
    this.uniforms = {
      clock: { value: 0 }, amount: { value: .27 }, lightDust: { value: new THREE.Color('#eeac83') },
    };
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, count);
    this.mesh.name = 'Windblown surface dust';
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.renderOrder = 2;
    this.dummy = new THREE.Object3D();
    scene.add(this.mesh);
  }

  update(elapsed, terrain, terraform, daylight) {
    this.uniforms.amount.value = .68 * (1 - terraform) ** 1.7 * (.72 + .28 * daylight);
    this.mesh.visible = this.uniforms.amount.value > .025 && !!terrain;
    if (!this.mesh.visible) return;
    this.uniforms.clock.value = elapsed;
    for (let i = 0; i < this.mesh.count; i++) {
      const lee = i >= 19;
      const x = lee ? ((i * 8.8 + elapsed * .44) % 55) - 15
        : ((12 + i * 7.17 + elapsed * (.36 + i % 3 * .10)) % 128) - 64;
      const z = lee ? 13 + i % 5 * 4.2 + .9 * Math.sin(elapsed * .12 + i)
        : ((i * 21.08 + 55 + .19 * elapsed) % 120) - 60;
      const height = .7 + (i % 4) * .17;
      // Sample the drawn ground, not the analytical movement floor.
      const ground = terrain.getSurfaceHeightAt(x, z);
      this.dummy.position.set(x, ground + height * .41, z);
      this.dummy.rotation.set(0, -.61 + .44 * (i % 4), 0);
      this.dummy.scale.set(13 + i % 5 * 2.4, height, 1);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

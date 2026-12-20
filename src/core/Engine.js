import * as THREE from 'three';

/**
 * Owns the renderer, scene, camera, resize handling and the main game loop.
 * Systems registered with addSystem() are updated in ascending priority order.
 */
export class Engine {
  constructor(canvas, eventBus) {
    this.canvas = canvas;
    this.bus = eventBus;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.1, 900);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });

    // Dynamic pixel ratio: never render more pixels than this cap.
    this.maxPixelRatio = 1.5;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxPixelRatio));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    // Three.js r187 keeps PCFShadowMap as the supported filtered shadow mode
    // (PCFSoftShadowMap was removed from WebGLRenderer and logs a warning).
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.systems = [];
    this.running = false;
    this.paused = true;
    this._raf = null;
    this._last = 0;
    this._elapsed = 0;
    this._fpsFrames = 0;
    this._fpsTime = 0;
    this._forceRender = true;

    this._tick = this._tick.bind(this);
    this._onResize = this.resize.bind(this);
    this._onVisibility = this._handleVisibility.bind(this);
    this._onContextRestored = this._invalidateRender.bind(this);

    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', this._onResize);
    document.addEventListener('visibilitychange', this._onVisibility);
    // Three rebuilds its resources; redraw the clean paused canvas once.
    canvas.addEventListener('webglcontextrestored', this._onContextRestored);

    this.resize();
  }

  /** Register an object with update(dt, elapsed, camera) and optional .priority. */
  addSystem(system) {
    this.systems.push(system);
    this.systems.sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
    return system;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._last = performance.now();
    this._queueTick();
  }

  stop() {
    this.running = false;
    if (this._raf !== null) {
      cancelAnimationFrame(this._raf);
      this._raf = null;
    }
  }

  _invalidateRender() {
    this._forceRender = true;
    this._queueTick();
  }

  /** Keep only one pending tick, and none while the paused scene is clean. */
  _queueTick() {
    if (!this.running || this._raf !== null || (this.paused && !this._forceRender)) return;
    this._raf = requestAnimationFrame(this._tick);
  }

  setPaused(paused) {
    this.paused = paused;
    this._last = performance.now();
    this._forceRender = true;
    this._fpsFrames = 0;
    this._fpsTime = 0;
    this._queueTick();
  }

  /** Change the maximum device pixel ratio (used by graphics quality presets later). */
  setPixelRatioCap(cap) {
    this.maxPixelRatio = Math.min(Math.max(cap, 0.75), 2);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxPixelRatio));
    this.resize();
  }

  /** Toggle the single shadow-casting light without rebuilding the scene. */
  setShadowsEnabled(enabled) {
    if (this.renderer.shadowMap.enabled === enabled) return;
    this.renderer.shadowMap.enabled = enabled;
    this.scene.traverse((object) => {
      const material = object.material;
      if (!material) return;
      if (Array.isArray(material)) {
        for (const entry of material) entry.needsUpdate = true;
      } else {
        material.needsUpdate = true;
      }
    });
  }

  resize() {
    const width = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const height = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxPixelRatio));
    this.renderer.setSize(width, height, false);
    this._invalidateRender();
  }

  _handleVisibility() {
    // Avoid a giant delta (and a false FPS drop) after the tab wakes up.
    this._last = performance.now();
    this._fpsFrames = 0;
    this._fpsTime = 0;
    this._invalidateRender();
  }

  _tick(now) {
    this._raf = null;
    if (!this.running) return;

    try {
      const rawDt = (now - this._last) / 1000;
      this._last = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      if (!this.paused) {
        this._elapsed += dt;
        const systems = this.systems;
        for (let i = 0; i < systems.length; i++) {
          systems[i].update(dt, this._elapsed, this.camera);
        }
      }

      // While paused, draw only when something changed (pause, resize, tab wake)
      // so an idle overlay does not keep the GPU busy.
      if (!this.paused || this._forceRender) {
        this._forceRender = false;
        this.renderer.render(this.scene, this.camera);
      }

      // FPS badge: average over roughly half a second of active gameplay.
      if (!this.paused && rawDt > 0 && rawDt < 0.5) {
        this._fpsFrames += 1;
        this._fpsTime += rawDt;
        if (this._fpsTime >= 0.5) {
          const fps = Math.round(this._fpsFrames / this._fpsTime);
          this.bus.emit('fps:update', fps);
          this._fpsFrames = 0;
          this._fpsTime = 0;
        }
      } else {
        this._fpsFrames = 0;
        this._fpsTime = 0;
      }
    } finally {
      this._queueTick();
    }
  }
}

# Project: Red Dawn

A first-person Mars base-builder built with Three.js and Vite. Make the atmosphere livable by mining, building, managing power, and completing field operations.

## Run

Use Node.js 20.19 on the 20.x line, or Node.js 22.12 or later, and npm. A WebGL 2 browser is required.

```sh
npm ci
npm run dev
```

Open the address Vite prints (default port 3005). `npm run build` produces `dist/`; use `npm run preview` to serve it locally. Rendering, audio, and play work without outside services. Saves are stored in the current browser and origin.

## Play

- WASD: move. Mouse capture or drag: look. Space: jump. Shift: sprint.
- Hold E: mine. E: use a station or place a structure. B: build. R: rotate. F: remove a structure. I or Tab: inventory.
- X: Expeditions. C: log the current action or open the choices. G: submit stage survey materials. J: claim an optional field assignment. 1/2: use oxygen or water.
- Esc: pause. Touch and click controls are available in the HUD. The world clock stops while paused or the tab is hidden.

The landing pod refills suit oxygen and provides emergency water. Build wind before you depend on solar, which generates nothing at night. Complete at least one operation per phase; the two routes unlock different permanent upgrades.

See [the balance and test report](docs/terraforming-balance.md) for thresholds, route outcomes, save migration, and the open active-play pacing requirement.

[جدول بالانس و نتیجهٔ تست‌ها به فارسی](docs/terraforming-balance.fa.md)

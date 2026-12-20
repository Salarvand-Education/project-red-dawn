# Project: Red Dawn

A first-person Mars base-builder built with Three.js and Vite. Make the atmosphere livable by mining, building, managing power, and completing field operations.

## Run

Use Node.js 20.19 on the 20.x line, or Node.js 22.12 or later, and npm. A WebGL 2 browser is required.

```sh
npm ci
npm run dev
```

Open the address Vite prints (default port 3005). For a loopback-only dev server, run `npm run dev -- --host 127.0.0.1`. `npm run build` produces `dist/`; after stopping dev, use `npm run preview -- --host 127.0.0.1` to serve it locally. Rendering, audio, and solo play work without outside services. Saves are stored in the current browser and origin.

## UI contributions

- `index.html` contains the landing, Begin / Continue, menus, and touch-control markup.
- `src/ui/hud.css` contains responsive layout, menus, touch-safe spacing, and HUD styles.
- `src/ui/Hud.js` displays game state; `src/main.js` connects UI actions to the game.
- Branch from this **editable solo source**, not `main` (older scaffold) or `gh-pages` (built artifacts). Keep onboarding changes away from multiplayer and saves. Run `npm test` and `npm run build`; include desktop and phone previews and verify Begin and Continue with an existing save in the PR.

## Standalone build and historical release

`npm run build:standalone` packages the current editable Vite build as `dist/solo-standalone.html`. It does not publish. A maintainer reviews and tests that artifact before updating GitHub Pages. PRs do not deploy automatically.

This source base reconstructs the solo web playtest features at Pages revision `0c803d2`. Vite generates a new bundle from the readable modules, so that bundle's byte layout differs from the historical release, which was patched after bundling. `npm run reproduce:0c803d2` rebuilds the old pinned source baseline from Git history, inlines it, and replays the exact historical edits offline. It writes `dist-release/solo-0c803d2.html` and checks SHA-256 `323bf565b6352e70ac3631467d4376d499d5ecc735ec720f4b61d19a2821990b`. Use a full clone and install the locked npm dependencies first. Use `build:standalone` for new work, never the historical replay. The co-op beta is not part of this branch.

## Play

- WASD: move. Mouse capture or drag: look. Space: jump. Shift: sprint.
- Hold E: mine. E: use a station or place a structure. B: build. R: reset view (rotate while placing). L: flashlight. F: remove a structure. I or Tab: inventory. On a focused solo touch HUD control, Tab moves focus instead.
- X: Expeditions. C: log the current action or open the choices. G: submit stage survey materials. J: claim an optional field assignment. 1/2: use oxygen or water.
- Esc: pause. Touch and click controls are available in the HUD. The world clock stops while paused or the tab is hidden.

The landing pod refills suit oxygen and provides emergency water. Build wind before you depend on solar, which generates nothing at night. Complete at least one operation per phase; the two routes unlock different permanent upgrades.

See [the balance and test report](docs/terraforming-balance.md) for thresholds, route outcomes, save migration, and the open active-play pacing requirement.

[جدول بالانس و نتیجهٔ تست‌ها به فارسی](docs/terraforming-balance.fa.md)

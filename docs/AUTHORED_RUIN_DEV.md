# Signal Shelter, local prototype

Base: `b9ddfae29407e18cb4edc32178034cffb785eb63` (editable solo). Apply the patch to a clean local checkout of that exact source. Nothing was pushed, deployed, or turned on in a production build.

## Run

```sh
npm ci
npm run dev -- --host 127.0.0.1 --port 3097
```

Open the Vite URL with `?authored-ruin=1`. It is dev-only and uses the separate `project-red-dawn:authored-ruin:dev:v1` save. Without the flag, the map, ruin and new recipe entry are absent; existing settings are reused but the base save is not read or changed by the prototype.

Open Expeditions (`X`), select **Build the Wind Mast Network**, and read the optional Signal Shelter map. It is an open-air ruin southwest of the Wind Mast, with an always-open amber east gate and a green, always-open south exit. Neither path requires power, a suit upgrade or a key. Walk through the room opening to the records terminal. Interact in range to grant the Field Oxygen Capsule blueprint, an optional alternate Crafting Station recipe (one cobalt and one silicon for a standard capsule). The main route does not require this detour and none of its checks, savings or rewards changed.

## Tests

- `npm test` and `npm run build`.
- For Chromium browser acceptance, run the already-installed browser harness with a real Chrome or Chromium executable, `CHROME_PATH`, and a Playwright installation available via `PLAYWRIGHT_MODULE` (absolute `index.mjs` path if it is not already installed in your local repo). Run against the same port as above.

```sh
CHROME_PATH=/usr/bin/google-chrome \
PLAYWRIGHT_MODULE=/absolute/path/to/node_modules/playwright-core/index.mjs \
RED_DAWN_URL=http://127.0.0.1:3097/ \
node qa-red-dawn/browser-authored-ruin.mjs
```

Browser proof: the harness calculates ways around the stock terrain through a read-only input/position probe, then sends actual keyboard events to the game. There is no teleport, vitals injection or reward shortcut. It advances the existing route's first step, enters east, claims through the interaction prompt, closes/rejoins in a fresh page, confirms the second interaction makes no save write, exits south and reenters through the same opening, and exits east. The normal save remains separate. A simulated landscape touch viewport verifies the map fits; this is not a physical-device control/performance test.

The acceptance does not validate co-op transport or concurrent claims from separate clients. A future co-op reward must transact against the authoritative room save, with a stable claim ID and world/proximity checks, not rely on the solo localStorage transaction. The crafting recipe is implemented and the persisted unlock is verified; the browser test does not execute a Crafting Station recipe purchase. No procedural generator is included.

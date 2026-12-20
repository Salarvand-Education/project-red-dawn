# Red Dawn independent verification

This package is independent of the game's implementation and does not change files in `src/`.
Place `qa-red-dawn/` in the repository root. Use `npm ci` with the candidate lockfile.

```sh
npm ci
npm test
npm run simulate
npm run test:pacing # intentional red check until 3–5 h non-wait is reached
```

The simulator reports each phase's non-wait time, travel, survival recovery, commission wait, idle wait, and longest continuous inactive stretch. A continuous wait can cross a stage transition in the route-wide report; each phase clips that stretch to its own boundaries. Non-wait includes travel and recovery; travel inside a field job or expedition stays in that activity. The strict target is unchanged.

Browser: `npm run build && npm run preview`, then install Playwright for local testing with `npm install --no-save --package-lock=false playwright && npx playwright install chromium`. Run `node qa-red-dawn/browser-smoke.mjs` and `node qa-red-dawn/browser-expeditions.mjs`. The separate near-site browser exercise is `node qa-red-dawn/expedition-browser.mjs`. Set `PLAYWRIGHT_MODULE` to use a separately installed module or `CHROME_PATH` for a system Chrome. Port override: `RED_DAWN_URL`. Screenshots default to `artifacts/`; override with `RED_DAWN_SCREENSHOT_DIR`.

| Requirement | Acceptance evidence |
|---|---|
| Staged 3 to 5 hours, increasing effort, no grind | Fresh economy replay: first advancement in minutes, successive stage durations increase, completion in range. Disclose exact meaningful-action, travel, survival-recovery and pure waiting split, longest inactive stretch, fleet, day/night. Do not count standing, artificial activity, or unattended output as active play. Human pacing/fun needs playtesting and is not proved by a sim. |
| Physical gates, no skipping | Mutate one missing input at a time in separate adversarial checks (not in timed replay); no blue before pressure and heat, rain requires its own pressure/heat gate, water before flora, unsupported fleet or sample cannot advance, a huge tick cannot skip stages. Check both numeric stage and environment targets. |
| Meaningful unlock and next objective at every stage | Match availability of each structure and resource across every phase, including rejecting locked production/mining through gameplay paths. Verify HUD shows next-stage and actionable checklist, reasons and mapped unlocks, not just a changing bar. |
| Night, power, distance and O2 matter without soft lock | Solar on/off with grid recovery, near/far mine ray and depletion, longer travel consumes more suit oxygen, pod / powered outpost recovery, original consumables usable, fresh route reaches all deposits with real costs. |
| Single balance config | Review stage data, production/consumption, costs, mining timing, day cycle, suit changes and recovery against the named config; document any meaningful gameplay constants elsewhere. Geometry and graphics-only interpolation are separate. |
| Balance table | For each transition report time interval and cumulative time, fleet snapshot, unlock IDs and meaningful/forced wait; report scenario and assumptions. |
| Regression and old saves | Use real mining/placement, charge/refund, survival, save, settings and malformed JSON tests. Use synthetic v2 fixture only, assembled from tracked baseline module schemas because baseline has no reproducible app save. Legacy inventory/buildings/depletion persist; terraforming gets bounded credit rather than preserving invalid shortcut. Verify valid current saves, unsupported modern stage and visual restoration. Run production build and a real-browser flow with screenshots/console errors. |

Timed harness uses stock inventory and actual costs, seeded resource nodes and finite mining yields/respawn, real terrain dryness and structure separation, sunrise/sunset from the candidate config, charged legal placements and core survival. Travel is approximated as straight-line and does not exercise character collisions, slope climbing or browser input. Ray/reach is tested separately through `Interaction`. The route does not simulate human reaction, learning, or fun. Adversarial state fixtures are separate from timing. The included legacy fixture is synthetic, not a historical save recovered from a real player.

Once the candidate includes ExpeditionManager:

```sh
node --test qa-red-dawn/*.test.mjs
RED_DAWN_STEP=0.05 node qa-red-dawn/expedition-route.mjs --jobs
RED_DAWN_STEP=0.05 node qa-red-dawn/expedition-route.mjs --jobs --alternate
node qa-red-dawn/expedition-browser.mjs
```

`expedition-route.mjs` independently drives both sets of five distinct operations, including local commissioned equipment and real resource transfer. Its successful completion assertion is a reachability test, not a pacing verdict. The browser expedition test uses a real browser save fixture positioned at a live site, then uses only visible gameplay actions; frame-step simulations provide separate coverage of navigation time, while the browser test verifies receipts, choice rejection and partial commissioning save/load. Results bundled for earlier patch levels are historical benchmarks, not final-candidate evidence.

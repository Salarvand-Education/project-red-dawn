# The Second Signal: local exploration review

Baseline: the editable solo source `Salarvand-Education/project-red-dawn` at `b9ddfae29407e18cb4edc32178034cffb785eb63`, plus the previously reviewed, unshipped `signal-shelter.patch` for split integration. The canonical GitHub source branch `solo-ui-source-0c803d2` was rechecked at that SHA. This is not a patch for `gh-pages` or the current co-op pilot. No remote changes were made.

## Apply in a separate clean review checkout

- Standalone from clean b9ddfae: apply **only** `exploration-standalone.patch`. It includes Signal Shelter V1 and the archive, including adapters, so don't apply the earlier patch on top of it.
- If Signal Shelter V1 is already applied: `archive-lane.patch` contains only the authored exploration logic, ruin view, journal/map and lane tests. `archive-integrator-adapter.patch` contains changes to `src/main.js` and `src/gameplay/Interaction.js` for the integrator to apply. Both are needed for the same browser result. Do not apply either directly over a different, unreviewed integration state.
- No `Inventory.js`, `Recipes.js`, terraform, world travel or room-authority edits in the *increment*. The standalone patch includes the original Signal Shelter V1 touches, including the alternate recipe definition.
- Undo the branch by discarding the review worktree, or use `git apply -R` for the same patch files after verifying no intervening edits. The local exploration save is isolated from ordinary game saves. To start a fresh review, use a fresh browser profile or use a different review origin. Do not clear the ordinary game's save.

## Play

```sh
npm ci
npm run dev -- --host 127.0.0.1 --port 3097
```

Open the local Vite URL with `?authored-ruin=1`, open Field Expeditions, select Wind Mast, and follow the optional Signal Shelter detour. Read both the entry-court maintenance recorder and the pressure record in the records bay in either order. The pressure record remains the first-time Field Oxygen Capsule recipe unlock. The two records together reveal the hidden downlink east of the permanent south exit. Recover the flight seal and open the map for the epilogue. None of this is a campaign requirement. The seal is a journal collectible, not spent stock. This is original lore and art built from existing primitives.

The archive saves actions before feedback and rejects repeat, hidden, unknown, and out-of-room actions. The original development save's schema 1 blueprint is retained when migrating to schema 2; the new pressure clue can be read without re-awarding it. A failed save leaves discovery available for retry. This is a solo save transaction, not a multiplayer protocol.

## Verification and what is still open

- `npm test` and `npm run build`; all 36 automated tests passed. New unit cases prove both clue orders, save migration, invalid state handling, no through-wall interaction, storage rejection and repeat claim.
- Browser: actual keyboard movement from the pod, live Wind Mast checkpoint, east entrance, recorder, close + fresh-page rejoin, pressure record, newly revealed map marker, south exit, downlink, second rejoin, repeat attempts with unchanged save, fallback reentry, and east exit. The menu and resolved storyline were checked visually in Chromium desktop and emulated landscape touch. Keyboard direction feedback comes from the QA harness read-only probe, no teleport or item injection. See the original Signal Shelter runbook for the Playwright command. No physical-device or co-op multiplayer verification.
- Remaining exploration roadmap: production integration/review; co-op room-authoritative evidence/claims and reconnect/concurrency; playable seeded wrecks (only an earlier offline graph prototype exists); multiple families/alternate traversal, broader chest/loot tiers and reward economy, more locations/chapters, vehicles, worlds/travel, and real mobile playtesting and performance. No full feature-parity claim.

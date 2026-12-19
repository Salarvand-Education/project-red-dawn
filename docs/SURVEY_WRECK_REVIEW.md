# Survey Wreck: playable local procedural slice

Standalone base: the editable solo source at `b9ddfae29407e18cb4edc32178034cffb785eb63` in `Salarvand-Education/project-red-dawn`. Split base: that same source plus the previously transferred Signal Shelter and Second Signal patches. `352ea2` is the private combined integration baseline reported by the merge owner and was not checked out or tested here. Do not apply this prototype directly to production, GitHub Pages or the co-op pilot.

## Apply and play locally

- From clean b9ddfae: apply **only** `survey-wreck-standalone.patch`. It includes the two earlier local exploration slices. Do not also apply the old patches.
- If both earlier slices are already present: apply `survey-wreck-lane.patch` plus the `survey-wreck-integrator-adapter.patch` for `main.js`, `Interaction.js` and `Hud.js`. Let the shared-file owner resolve those hooks against later work. The lane patch owns only new Survey Wreck modules and lane tests/docs. No changes to production or shared accounts.

```sh
npm ci
npm run dev -- --host 127.0.0.1 --port 3097
```

Open the local URL with `?survey-wreck=1&wreck-seed=ember`. Begin an expedition and check Field Expeditions (`X`) for the floor plan. Head east–northeast from the landing pod to the amber entry. The shutter blocks the vault corridor until the adjacent branch's access card is recovered. Take the small seeded stock packet from the vault and leave by either the main door or the pale-blue fallback. The fallback also works as an entrance but cannot bypass the shutter. This sits on a dry fixed footprint without replacing Signal Shelter or advancing campaign qualification. `?survey-wreck=1&wreck-seed=mars` gives an opposite, one-room-longer branch when starting a new game. Continue uses the seed in the saved game rather than the URL's seed.

Uses the independent developer save key `project-red-dawn:survey-wreck:dev:v1`; the prior Signal Shelter dev slot and ordinary solo save are not overwritten. The flag is inactive in a production build. Both authored shelter and wreck are enabled in the wreck profile, with their own game-state records inside that profile's snapshot.

## What is proven

- Fixed footprint with four room arrangements: five or six connected rooms, flipped card/fallback sides, separate layout and loot selection streams. Salvage can be cobalt, iron or silicon. This is a small kit with a seed-based arrangement, not a whole portal/world generator.
- Candidate tests cover 1,000 seeds, every arrangement against the actual stock terrain / mining / player-collision primitives, final water level dry clearance, no overlap with authored reserve/operation footprints at the verified placement, physical lock/no bypass under the reserve, and both return paths. Snapshot/action tests cover card, stock capacity, save/rejoin and repeated claim. The 999 stack cap matches the pinned code; an integration with a different inventory cap needs to pass the actual configured cap to the wreck transfer logic.
- Chrome followed ordinary keyboard movement from the new game pod into Ember's generated rooms, stopped against the physical shutter, claimed the card, continued from a fresh page with a conflicting seed in the URL, walked into the now-open vault, recovered the exact inventory delta, continued again, attempted the same claim without another save write, and left through the fallback. No teleport, inventory injection or vitals shortcuts in that walkthrough. Mars was mounted and its alternate layout inspected in desktop and emulated-touch landscape; its navigation was tested at the collision-unit level, not a second full browser playthrough.
- `npm test` 39/39 and `npm run build` passed. Browser tests use `qa-red-dawn/browser-survey-wreck.mjs`, `PLAYWRIGHT_MODULE` and `CHROME_PATH` as in the original shelter runbook. Use `WRECK_QA_CASE=second-layout` for the alternate layout/landscape smoke.

## Integration limits and remaining work

No actual multiplayer use, room-authoritative looting, concurrent clients, network reconnect, or physical mobile-device test. Save + inventory is one solo localStorage snapshot commit, not distributed exactly once. No time-based loot respawn or reroll. Stack headroom must fit the whole packet; if full, it is left untouched in the vault. Wreck build reservation currently reuses Signal Shelter's pre-existing placement copy; have the shared BuildSystem owner make that message site-specific if this is integrated.

Remaining: choose whether to adopt the slice on the private combined baseline, validate combined feature interactions and phone performance, and add safe multiplayer sync. More room families, deeper layout geometry/recovery, chest tiers/caches, traversal choices, indoor instances and multi-world travel remain unimplemented. Use an untouched review checkout to discard the work, or reverse the same patches if no intervening edits touched them. Do not reset any production save.

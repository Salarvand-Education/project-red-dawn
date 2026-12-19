# Terraforming balance and verification

This is a playable candidate, not the final pacing sign-off. The original single-zone game systems are wired into a browser build. Production, day/night, survival and expedition knobs are in `src/gameplay/TerraformBalance.js`.

## Stage table

The balanced profile below uses real costs and a staged wind/solar/thermal fleet. Durations are **elapsed unpaused simulation time**, including work and waiting. Each prerequisite must be met, and every phase needs a completed operation. The machine column is the gate minimum, not a recipe to ignore the grid. `O₂` and water in the conditions column are planetary values, not the player's suit gauges.

| To reach | Time in phase | Cumulative | Key machines and conditions | Material and equipment unlocked |
|---|---:|---:|---|---|
| Blue Sky | 9m 36s | 9m 36s | 2 drills + 2 heaters, pressure 64 and heat 50, power, Wind Mast or Core Shelf | Silicate; Solar Panel, Climate Array |
| Clouds & Rain | 27m 44s | 37m 20s | 2 Climate Arrays, pressure 830 and heat 690, 4 Silicate samples, Ridge or Ravine | Brine Salts; Condenser, Thermal Generator |
| Liquid Water | 36m 08s | 1h 13m 28s | 3 Condensers, water 1,570, 5 Brine samples, Catchment or Storm Relay | Nutrient Clay; Vegetube, Oxygen Outpost |
| Moss & Flora | 46m 36s | 2h 00m 03s | 5 Vegetubes, O₂ 2,420 and biomass 1,690, 5 Nutrient samples, Nursery or Field Link | Moss Spores; Ecosystem Array |
| Living Planet | 1h 03m 20s | 3h 03m 23s | 3 Ecosystem Arrays, O₂ 7,580 and biomass 5,950, 6 Spore samples, Habitat or Seed Reserve | Bio-crystal; Restoration Hub; outdoor suit oxygen no longer drains |

Rounding individual phase times can differ by one second from rounded cumulative times. Sky, clouds/rain, world water and exterior vegetation turn on only after their respective gate. Pre-gate machines cannot produce as if they were unlocked, even if carried forward in a save. There is no background progress, clock-skip or requirement to wiggle the mouse to keep production alive.

## Expedition choices

| Phase | Infrastructure route reward | Alternative route reward |
|---|---|---|
| Barren | Wind Mast: +0.65 kW per Wind Turbine | Core Shelf: mine 20% faster |
| Blue Sky | Thermal Ridge: heaters and Climate Arrays use 1 kW less each | Pressure Ravine: suit oxygen drains 11% slower outside shelter |
| Clouds & Rain | High Catchment: Condensers use 1.5 kW less each | Storm Relay: +3 kW per Thermal Generator |
| Liquid Water | Cliff Nursery: Vegetubes draw 1 kW less each | Field Link: powered oxygen refill reaches 3.5 m farther |
| Moss & Flora | Habitat Plateau: Ecosystem Arrays use 2 kW less each | Seed Reserve: 25% faster suit health recovery |

Sites use physical positions, legal placements, stock, power and sometimes daylight or oxygen. Commissioning can keep running while you do other work and pauses if a test loses its conditions. Complete at least one route before the phase advance. A second can be taken during the same phase for its separate reward and production benefit. When a phase advances, the unfinished alternative closes, consumed supplies on that route are returned, and placed machines stay with the player.

## What the measurements show

Run `npm run simulate` to reproduce the three profiles; there are no injected inventories or metric values in these runs. The route harness uses actual resource placement, depletion, costs, terrain placement validation, production, suit and expedition logic, but samples movement rather than playing the entire game through a browser. `npm run test:pacing` checks the **non-wait** time target and deliberately returns failure against this candidate.

| Profile | Elapsed | Non-wait logistics and actions | Commissioning wait | Gate wait |
|---|---:|---:|---:|---:|
| Balanced | 3h 03m 23s | 46m 16s | 6m 00s | 2h 11m 07s |
| Solar-heavy | 3h 41m 48s | 1h 14m 27s | 5m 12s | 2h 22m 09s |
| Expanded grid | 2h 58m 46s | 52m 13s | 12m 12s | 1h 54m 21s |

All three had zero modeled deaths. Non-wait includes transit and refills; it is not a measure of enjoyment or proof of a human playthrough. The v1 baseline, by contrast, capped all original metrics in 200 seconds once one drill, one heater and one Vegetube were powered by one turbine. The current build defeats that setup and adds real expedition/scaling choices, but still does **not** demonstrate 3–5 hours of active, non-grindy play. Production remains the dominant wait. The next design work is to build more distinct playable scenarios at late stages and give completed scenarios more of the progress currently earned from idle bars, then run a human-length playtest. Merely lengthening the bars or adding input-based idle checks would not fix this.

The independent fresh route had different assumptions (less scouting overhead and a practiced placement order). Its infrastructure branch took 2h 45m 47s, of which 25m 47s was non-wait, and its alternative branch took 2h 46m 31s, of which 21m 52s was non-wait. Waiting was about 84% and 87% respectively; the longest continuous wait was 16 minutes. Both routes completed with zero deaths and no stock or metric injections. See `qa-red-dawn/results/integrated-v2-route-a.json` and `integrated-v2-route-b.json` for the unrounded accounting.

## Save compatibility and browser scope

The save key is unchanged. Save version 4 adds expedition progress/commissioning and derives operation upgrades from completed work. The older metric curve could reach maximum before the new prerequisites existed, so a legacy save preserves inventory, suit, valid building positions and resource depletion, plus bounded opening pressure/heat credit; it does not restore an old combined score as permission to skip phases. The legacy evidence uses a synthetic fixture based on the old module shape. No user's original save was available for testing.

Playwright on Chromium/WebGL 2 exercised the real browser entry: fresh start, movement, locked catalog rows, material-charged wind placement and visible grid output, pause, browser save and continue, synthetic v2-to-v4 migration, and an expedition approach/survey, resource payment, diagnosis, commissioning and partial-run reload. The expedition browser case uses a controlled near-site starting fixture; the separate headless economy route starts fresh. No production deployment or platform-specific packaging is implied.

# Detached worlds and orbital transfer

Status: local review. The storage model passes a two-way trip through Relay 01.
The optional review adapter adds a playable route for local testing; it does not
switch the default or production route. See the playable review section below.

## What belongs to a world

Each destination has a stable world ID and its own snapshot. A snapshot includes
its player pose and vitals, installed suit upgrades, time, backpack, terrain
resource changes, buildings, terraforming progress and expeditions. Later systems
should store automation queues, machine IDs, wreck claims and local story flags
inside that same snapshot. The store preserves fields it doesn't use. IDs within
those fields are world-local. Only the active world runs its simulation; time
and production on a detached world are frozen. Device settings stay separate.

The campaign slot starts with Red Dawn. Relay 01 is created only on first
successful arrival. Relay 01 begins at the landing spawn with full vitals and
no starter items, buildings, terraforming progress, or learned plans. Return
visits use the stored snapshot, not the starter template. In phase 1, travel
uses the destination's own stored player pose and vitals, not the origin's.

## Transfer policy

- Pack registered resources and consumables. A manifest supports up to 6 item
  types and 24 units total. Those are prototype limits and can be tuned.
- Installed upgrades, buildings, inventory not listed on the manifest, and
  destination progress stay behind. New quest keys and unique items should be
  explicitly classified before they can travel.
- Reject the launch if selected amounts exceed stock or would overflow the
  destination's 999-unit item stack. Never truncate or issue replacement items.
- Keep blueprints copies access to learned blueprint IDs, not items or unlocks
  tied to world progress. Reset lands with only plans learned in that destination.
  It clears imported plans there, leaves origin knowledge and destination local
  plans alone, and does not reset missions, buildings or terraforming. Aborting
  does not modify either world's blueprint access.

## Commit and recovery

| State | Durable owner of the manifest | Commands |
| --- | --- | --- |
| Landed | Origin backpack | Save active world or launch |
| In orbit | The persisted transfer record | Land at destination or abort to origin |
| Settled | Destination backpack, or origin backpack after abort | Resume normal play |

`OrbitStore` uses one campaign key. Launch atomically saves the freshest active
snapshot, debits its manifest and writes the transfer record. Landing atomically
credits the chosen destination, sets it active and clears the transfer. This is
one atomic `setItem` per transition, with no split save keys. Web Locks serializes
writers across same-origin tabs. The expected revision and transfer ID reject a
stale save, duplicate click or replay. A write that fails before commit keeps the
old state. If a tab closes after commit, re-reading the campaign yields the
committed state. Escrow is never put into memory alone. A corrupted/unsupported
campaign is an error, not an invitation to overwrite it. The prototype addresses
reload, tab closure and write failure, not browser data deletion or disk-loss
recovery. It does not guarantee a disk flush after power loss.

## Integrator handoff

1. Keep this opt-in while validating the authored world kit. Import a normalized
   `saveData()` snapshot once with `create`; the existing v1 save slot remains
   intact. Never import again over an existing campaign. Retain the existing
   solo path for users who are not in an orbit campaign.
2. On campaign boot call `read()`. If `transfer` exists, show its exact manifest
   and the two outcomes (`land` or `abort`), with no playable world or autosave.
   Otherwise hydrate only `worlds[activeWorld].snapshot` and the world metadata.
3. Freeze input, simulation and autosave before collecting the final launch
   snapshot. Use the current revision. Show orbit only after a committed launch.
   After settlement instantiate/restore the returned world before resuming its
   simulation. On error or stale state, re-read storage before offering retry;
   if storage can't be read, keep the campaign paused and surface the problem.
4. Bind a destination's terrain, spawn, content revision and resource layout
   to its stable ID before shipping distinct maps. Use a safe landing spawn when
   a saved pose is invalid. Do not re-use Prime's geometry as authored content.
   The prototype keeps blueprint IDs only; wire actual recipe and world-stage
   checks separately. Future orbital waypoints and satellite/Dyson progression
   should use their own IDs and content gates without changing cargo ownership.
5. Verify the target release origin and Android WebView before enabling this
   path. It needs one stable origin, `localStorage`, and Web Locks. It fails
   closed when Web Locks are unavailable. This does not certify standalone
   `file:` builds or cross-origin/device sync. If needed, use a transaction-backed
   storage adapter, not unlocked read-then-write.

## Acceptance checks

`npm test` runs the five orbit tests along with the baseline suite. The real game
serializer test verifies both worlds retain structures, depleted resources and
separate progression. The fault tests cover failure before and after the write,
abort/retry, stale saves, strict limits, blueprint modes and legacy-slot isolation.

Run the Chromium smoke with `CHROME_PATH=/usr/bin/google-chrome`
`PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node qa-red-dawn/orbit-browser.mjs`.
It uses the actual store, browser localStorage and Web Locks. It closes/reopens
one tab mid-transfer, races two landings across tabs, reloads during the return
trip, and checks that Prime's entire snapshot matches and the relay has no extra
cargo. It does not exercise production UI or the Android WebView.

## Overnight playable review (optional adapter)

On the editable solo source at `b9ddfae29407e18cb4edc32178034cffb785eb63`,
apply the additive stack followed by the separate `src/main.js` adapter. Run
`npm ci && npm run dev` and open the local Vite address with `?orbit=review`.
The default URL continues to use the regular solo path. Start a fresh orbit
campaign (no existing solo slot is imported), or continue its separate slot.
The pause menu contains **Open orbit console**. Select amounts and a blueprint
policy, launch, then land or abort. A reload while in flight opens the transfer
screen before either world simulates. A stale/ambiguous write pauses play and
asks you to open the committed state before retrying. This replaces only the
current tab's unsaved state, never the regular solo slot.

This slice runs actual solo gameplay and restores each world's complete save via
its own in-memory state. Relay 01 deliberately reuses Red Dawn's terrain and
resource layout. Progress and resource depletion are independent. Reusing the
map is a fixture, not authored second-planet content or a new map generation
feature. The switch also does not enable recipe blueprint gates, free flight,
ship/launch unlock progression, interstellar campaigns, orbital satellites,
co-op travel, or native platform verification.

The optional browser smoke `qa-red-dawn/orbit-review-browser.mjs` uses the local
route and actual game controls. It constructs the starting structures in the
real game serializer harness to avoid timing a headless GPU placement, then
uses on-screen controls for the interrupted round trip, policy selection,
invalid quantities, abort, cross-tab stale-save recovery, and solo-slot
isolation. `PLAYWRIGHT_MODULE` and `CHROME_PATH` work as in the store smoke; use
`RED_DAWN_SCREENSHOT_DIR` to choose a location for preview screenshots.

To remove the playable preview while retaining the independent models and tests,
revert just the adapter commit. The separate local campaign key stays intact;
that allows a subsequent local re-enable to resume, and does not change regular
solo saves. No feature is enabled on the default gameplay route.

## First authored destination: Vesper Basin

The next stack requires the playable review patch through
`2fadd3f94dd9958c0b89ae4f476e8e8e0d83d9c1`. With its optional scene adapter applied,
`?orbit=review` now defaults to Vesper Basin instead of first-time access to
Relay 01. Landing Bench has a level spawn and nearby starter ore. A saddle leads
into a distinct impact basin with five fixed ice sites and a floor below -6 m.
Gale Rim is a separate raised landform. The model generates an indexed terrain
mesh from the same heightfield used by collision, placement and rays. A cold
surface and atmosphere palette makes the new environment visibly different.
The pod, generic props, field missions and base simulation are still shared art
and rules; the cold palette does not imply a new hazard or planet physics.

Vesper has its own immutable world ID (`vesper-basin`) and ore ID namespace.
Legacy `relay-01` visits keep the original terrain, coordinates, saves, and
resource IDs, and the destination picker still offers Relay to those campaigns.
Vesper does not import Relay buildings or depletion. Successful landings that
change worlds reopen the local page and build a new scene from the **committed**
world ID before restoring snapshots. A one-use session marker only resumes play
if the committed revision and world still match; otherwise continue from the
regular review title. This avoids sharing one scene's collision system or ore
objects across worlds. Core keeps cargo atomic through the reload.

The new content stack adds the destination registry, terrain and sky classes,
reserved ore metadata and tests. The separate adapter modifies only
`src/main.js` and the optional `Resources` constructor profile, with no edits to
shared weather, terrain, Props, Hud, balance, or progression files. Removing
that adapter leaves default solo and the prior review route usable; a Vesper
save cannot be played until its adapter is restored, and is not silently loaded
against the Prime map. Reverting the content too does not erase browser storage;
the earlier strict schema reader will instead reject the unfamiliar Vesper ID.

Checks: `npm test` includes terrain cross-sections, spawn/saddle grade, fixed
site validity and Relay-slot compatibility. With the adapter, run
`node --test qa-red-dawn/vesper-runtime.mjs`; it assembles collision and ore,
finds a walkable approach to an actual mineable ice ray, and verifies a mined
Vesper node restores only in Vesper. The opt-in browser smoke additionally
checks the correct scene after close/reopen, Vesper-only ore persistence, the
return to Prime, abort, stale save behavior, and the older Relay review save.
There is no proof here of a full Terraforming campaign playthrough on Vesper,
new story beats, different environmental hazards, co-op, native builds, or a
released second world.

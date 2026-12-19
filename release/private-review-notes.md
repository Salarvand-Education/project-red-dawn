# Private review notes

## Solo habitat: Left Pressure Door

- Build > Habitat > Left Pressure Door. Costs **2 Silicon and 1 Cobalt**. Fit the room's front Pressure Door first, then use the fixed left wall. You can walk through both doors. Oxygen is restored inside a dry sealed habitat, not outside.
- Remove the left door from outside before taking down the front door or room shell. The left door returns the exact materials if the suit has space and restores the solid wall. A standard front-to-front connector does not fit the left door. Use the Side Pressure Connector below.
- The side door can coexist with the rear window, locker and ceiling light. Saves with no left door keep the previous shape. Use a separate local origin or back up the current save before switching builds: saving with an older build can drop new habitat fields and other progress.

## Solo habitat: Side Pressure Connector

- Build > Habitat > Side Pressure Connector costs **2 Iron, 1 Titanium and 1 Silicon**. A room with a Left Pressure Door can now link to a third room via its facing front Pressure Door, six metres centre-to-centre on level, dry ground. The central room can keep both a front and a left link; each socket only holds one link.
- Aim at the gap to fit it. When an endpoint floods, the branch stays installed but stops restoring oxygen until dry. Dismantle the connector from outside before trying to remove either attached door. The materials are refunded in full if the suit has space.
- Existing v1 front links keep their original `connectors` rows. A side link adds an optional `branchLinks` field; removing the final side link removes that field. **Saving on an older build drops the branch.** Keep the exact newer save bytes before any downgrade and do not press Save on the older build to test a rollback.

## Solo habitat: Placement controls

- Snap Extension Foundation aims through a free front or left Pressure Door from outside, with the existing catalog option and price (**3 Iron and 1 Titanium**). An existing front link does not use the left socket. The ordinary platform snaps six metres away, faces back automatically, and adds no save field. A used socket, unsafe terrain or blocked gap refuses without charging you.
- Build the shell and pressure door separately, then join the left-side branch with the Side Pressure Connector. Nothing is auto-purchased. The foundation gives an exact refund on removal if the suit has space.
- Rotate is hidden for automatically oriented or fixed Habitat parts, including Snap Extension Foundation, Sealed Window, Left Pressure Door and Side Pressure Connector. A free Habitat Foundation and conventional structures still show Rotate.
- If the snap preview has no doorway in sight, it says "Outside: aim through a front or left door." Place stays disabled until the spot passes placement checks; specific material, terrain and obstruction errors still show when applicable.

## Solo power: Grid priorities

- Open a field menu and choose **Grid**, then **Turn priorities on**. Set a powered machine type to Essential, Normal or Deferred. Essential is served first; machines in the same tier share shortages in proportion to their loads. All installed devices of the same type use its setting. Oxygen Outposts start at Essential, other consumers at Normal. Off is the original proportional sharing.
- Priorities affect device power; they do not add supply, change the existing battery ceiling, or bypass aggregate expedition and field-job gates. Save to keep an opt-in policy. Older builds can drop the optional `gridPriority` field when writing a save. The co-op interface does not use this policy.

## Solo machines: Drill Mk II kits

- Reach Blue Sky and complete a Barren Wasteland expedition to unlock the Retrofit Bench (4 Iron, 2 Silicon and 2 Silicate). Keep the bench dry and within 8 m of both you and the drill. Aim at an installed dry Drill T1 within 6.5 m and Interact. The bench has no grid load.
- **Eco Mk II** costs 1 Filter Mesh, 2 Titanium and 1 Silicate. It uses 2 kW and retains the stock drill's 0.075 nPa/s raw pressure. **High-flow Mk II** costs 1 Filter Mesh, 3 Titanium and 2 Cobalt. It uses 5 kW and produces 0.120 nPa/s raw. A stock drill uses 3 kW. Actual output depends on supply, phase limits and research; when Grid priorities are on the shared machine type's tier uses both drills' real demands.
- A drill takes one kit and still counts as Drill T1. Remove the kit before dismantling it. Its exact materials return only if the suit has room. A predecessor can silently remove the bench and kit tags when it writes the save, **including autosave**. Back up the exact raw newer save and use a separate browser profile or origin to try older builds. Do not open a newer populated save in an older active game without first protecting it. No retrofit feature in co-op.

## Existing review limits

- The opt-in `?coop-preview=1` panel is an offline interface only. It cannot create or join rooms and does not change the solo save. The Left Pressure Door and Side Pressure Connector are solo-only in this review.
- Desktop and emulated touch review does not establish physical-device performance or a full campaign. The 6–8 hour active pacing target is still unmet.

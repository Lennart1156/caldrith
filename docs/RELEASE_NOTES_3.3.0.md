# Caldrith 3.3.0 — The Watchtower Update

Date: 2026-12-26. Based on 3.2.0.

3.3.0 lets soldiers **garrison Watchtowers, Fortified Towers and Castles** in **Classic RTS**, adds an
**Ungarrison** button for those buildings and makes a garrisoned tower fire stronger shots. No new
dependencies, no build step, no Classic balance value change and no Grand Strategy save-schema change
(schema stays 7).

## Highlights

### 1. Soldiers can garrison towers and castles

- Select infantry, archers or cavalry and **right-click** your completed Watchtower, Fortified Tower or
  Castle (or **tap** it on touch) to send them inside. This uses the existing `garrison` and
  `ungarrison` order types, so single player, the AI path, saves and multiplayer share the same rules.
- **Capacity:** Watchtower **4**, Fortified Tower **6**, Castle **8** (`BALANCE.towerGarrison`).
- **Eligible units:** own land soldiers — infantry, archers and cavalry, including unique castle units.
  Villagers, scouts, siege engines, ships, already garrisoned units and foreign units cannot enter.
- `updateEnterGarrison` in `src/sim.js` walks each soldier to the building with an `enter` order. If the
  tower is full when a soldier arrives, that soldier stays outside and becomes idle. If the building
  is gone or unreachable, the soldier stops and (when unreachable) the owner gets a warning.
- Entering a tower removes the soldier from its field army. Garrisoned soldiers are hidden from the
  map, cannot be attacked, do not fight on their own and do not count for automatic target selection.

### 2. Stronger shots and the Ungarrison button

- **Garrison fire:** each garrisoned soldier adds **half of its current attack** to the tower's shot
  (`Game.garrisonAttackBonus`, `BALANCE.towerGarrisonShare = 0.5`). The base building attack is
  unchanged. Example from the test run: a Watchtower with a swordsman and an archer adds +9 attack, so
  its shot fires at 17 instead of 8.
- **Selection panel:** a selected tower or castle shows `Garrison: n / cap` and `Attack: base (+bonus)`
  when soldiers are inside.
- **Command panel:** a selected own tower or castle gets a **Garrison** column with the count, the
  rule text and an **Ungarrison** button when it holds soldiers. Ungarrison puts every soldier on
  nearby walkable land with an idle order and empties the building.
- **Hints and task text:** the army hints on mouse and touch mention tower garrisons; soldiers walking
  inside show `Entering the garrison` and villagers walking to a Town Center show `Taking shelter`.
- **If the building falls:** garrisoned soldiers die with the tower or castle, and each soldier is
  counted as a military loss.
- **Saves:** garrisoned soldiers use the existing `unit.garrison` and `building.cargo` fields, so
  Classic saves and multiplayer snapshots keep them inside without a format change.
- **Guard posts and cleanup:** leaving a tower or Town Center resets the soldier's guard post to the
  place where it comes out, so guard-stance soldiers defend their new position. Deleting a garrisoned
  unit directly (for example through a multiplayer delete action) strips its id from the cargo list
  and frees the slot.

### 3. Multiplayer state digest covers cargo

`stateDigest` in `src/mp_protocol.js` now includes building cargo (tower garrisons and Town Center
shelters) and unit cargo (transport ships) when those lists are not empty. The pre-3.0.0 fixed-seed
digest stays **`aa017c82`**, and a cargo desync between host and client is now detected.

### 4. Tests and translations

- `tools/simtest.mjs` adds **Test 7e** with 11 checks:
  1. free build spots for two Watchtowers exist;
  2. only own land soldiers can enter, and Watchtower / Fortified Tower / Castle capacities are 4 / 6 / 8;
  3. soldiers walk inside, villagers stay out, and the garrison adds attack;
  4. a Watchtower holds at most 4 soldiers and extra soldiers stay outside;
  5. a destroyed tower kills its garrison and counts the military losses;
  6. a garrisoned tower fires a stronger shot;
  7. save/load keeps soldiers inside and keeps the attack bonus;
  8. Ungarrison puts soldiers on land with an idle order and empties the tower;
  9. a guard-stance soldier guards its new post after leaving the tower;
  10. deleting a garrisoned soldier clears its cargo slot and attack bonus;
  11. real Fortified Towers hold 6 soldiers and Castles hold 8 with a scaled attack bonus.
  Total: **311 PASS lines / 0 failed**, all seeded AI-vs-AI matches pass.
- `tools/battletest.mjs` adds 2 checks for `garrisonCandidates` and 1 check that the multiplayer digest
  covers building and unit cargo: **46 passed / 0 failed**, fixed-seed digest still `aa017c82`.
- Eight new English keys (`Taking shelter`, `Entering the garrison`, `Sends the garrisoned soldiers
  outside.`, `{n} soldiers left the {name}.`, `{name} cannot reach the tower.`, `Right-click your
  Watchtower, Fortified Tower or Castle to garrison soldiers.`, `Tap your Watchtower, Fortified Tower or
  Castle to garrison soldiers.`, `Each garrisoned soldier adds half its attack to the tower shot.`) are
  translated in German and Polish. `langcheck` passes with 4,481 keys each, 0 missing and 0 placeholder
  mismatches; `tools/langkeys.json` was re-emitted.

## Compatibility

- Grand Strategy save schema remains **7**; existing saves load unchanged.
- `GS_GAME_VERSION` is `3.3.0`; the version assertion in `tools/gstest.mjs` was updated.
- Classic saves, multiplayer commands and snapshots keep their existing shape; `garrison` and
  `ungarrison` were already valid order types, and `cargo`/`garrison` were already saved.
- No Classic balance value, cost, combat stat, map generation or Grand Strategy rule changed. The new
  garrison bonus applies only when a player orders soldiers inside a tower or castle.

## Verification

- `node --check` clean on the project JavaScript and tools.
- `node tools/simtest.mjs`: ALL CHECKS PASSED, **311 PASS / 0 failed**.
- `node tools/battletest.mjs`: **46 passed / 0 failed**, fixed-seed digest `aa017c82`.
- `node tools/gstest.mjs`: **536 passed / 0 failed**.
- `node tools/savetest.mjs`: **82 passed / 0 failed / 2 skipped**.
- `node tools/multiplayer-test.mjs`: **133 passed / 0 failed / 6 skipped**.
- `node tools/langcheck.mjs`: PASSED (4,481 keys each, 0 missing).
- See [docs/QA_REPORT_3.3.0.md](QA_REPORT_3.3.0.md) for the exact log and limits.

## Known limits

- No browser or Chromium exists in the VM. Right-click garrisoning, touch tapping, the garrison count,
  the Ungarrison button, the hints and the attack bonus display were not viewed in a browser; the
  feature was verified by headless simulation and pure helper checks only.
- Garrisoned units have no map badge yet; the selection panel shows `Garrison: n / cap`.
- The AI does not garrison towers or castles yet. AI-vs-AI matches are unchanged, and the new
  player-only garrison fire bonus was not measured in the Classic balance matrix.
- Grand Strategy has no gameplay change in 3.3.0; only its version assertion and syntax were rechecked.
- Only the new tower-garrison strings were reviewed for coverage and placeholders, not by a fluent
  speaker.

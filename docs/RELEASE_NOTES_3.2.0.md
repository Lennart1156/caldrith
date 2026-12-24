# Caldrith 3.2.0 — The Ferry Update

Date: 2026-12-24. Based on 3.1.0.

3.2.0 lets villagers ride **Transport Ships** in **Classic RTS**, adds an **Unload** command for loaded
ships, and credits **Luis** as game tester. No new dependencies, no build step, no balance change and no
Grand Strategy save-schema change (schema stays 7).

## Highlights

### 1. Villagers can board Transport Ships

- `shipLoadCandidates` in `src/ui.js` returns every selected land unit that can board an own Transport
  Ship. It includes villagers and soldiers, and excludes ships, dead units, garrisoned units, the ship
  itself and foreign units.
- In `src/main.js`, right-clicking an own Transport Ship with villagers, soldiers or a mixed group
  selected sends a `load` order for all of them. In `src/input.js`, tapping the ship on touch does the
  same.
- `updateLoadOrder` in `src/sim.js` now serves both `updateCombatUnit` and `updateVillager`, so a
  villager with a `load` order walks to the ship and boards it. Capacity stays **10** passengers.
- Carried resources stay with the villager while aboard. Passengers are stored in the ship's `cargo`
  list and marked with `garrison`, so they are hidden, not counted as idle workers and saved with the
  game. Existing ship-loss, Town Bell, elimination and save rules already handle cargo.

### 2. Unload button and cargo count

- A selected Transport Ship now shows `Cargo: n / 10` in the selection panel.
- When selected ships have passengers, the command panel shows an **Unload** button. It sends the
  existing `unload` order, which puts villagers and soldiers on land with an idle order and empties
  the ship. Sail the ship next to a shore first; far from shore the game warns that no shore is
  nearby.
- The villager hint text now tells the player that villagers can board a Transport Ship.

### 3. Game tester credit

- **Luis** is credited as game tester in the in-game Credits screen (`src/ui.js`), `CREDITS.md`,
  `README.md` and the landing page footer (`index.html`).
- The key `Game Tester: Luis` has German (`Spieltester: Luis`) and Polish (`Tester gry: Luis`)
  translations.

### 4. Tests and translations

- `tools/simtest.mjs` adds Test 7d with 6 checks: a villager accepts a load order and boards; villagers
  and soldiers board the same ship together; carried resources stay aboard; save/load keeps villagers
  aboard; unload lands villagers and soldiers and empties the ship; a mooring spot next to the shore
  exists. Total: **300 PASS lines / 0 failed**, fixed-seed digest unchanged at `aa017c82`.
- `tools/battletest.mjs` adds 1 check for the loading candidate rule: **43 passed / 0 failed**,
  fixed-seed digest still `aa017c82`.
- Six new English keys (`Cargo:`, `Unload`, `Sends all passengers from the selected transport ships
  ashore.`, `Right-click your Transport Ship to board it.`, `Tap your Transport Ship to board it.`,
  `Game Tester: Luis`) are translated in German and Polish. `tools/langcheck.mjs` passes with 4,473
  keys each and no missing keys or placeholder mismatches. `tools/langkeys.json` was re-emitted.

## Compatibility

- Grand Strategy save schema remains **7**; existing saves load unchanged.
- `GS_GAME_VERSION` is `3.2.0`; the version assertion in `tools/gstest.mjs` was updated.
- No Classic RTS balance, costs, combat values, map generation or Grand Strategy rules changed.
- Classic saves and multiplayer commands are unchanged; `load` and `unload` were already valid
  multiplayer order types.

## Verification

- `node --check` clean on the project JavaScript and tools.
- `node tools/simtest.mjs`: ALL CHECKS PASSED, **300 PASS / 0 failed**, digest `aa017c82`.
- `node tools/gstest.mjs`: **536 passed / 0 failed**.
- `node tools/battletest.mjs`: **43 passed / 0 failed**, digest `aa017c82`.
- `node tools/langcheck.mjs`: PASSED (4,473 keys each, 0 missing).
- See [docs/QA_REPORT_3.2.0.md](QA_REPORT_3.2.0.md) for the exact log and limits.

## Known limits

- No browser or Chromium exists in the VM. Right-click boarding, touch tapping, the cargo count, the
  Unload button and the Credits screen were not viewed in a browser; loading and unloading were
  verified by headless simulation checks only.
- Only the Classic RTS Transport Ship path and the credits changed. No balance matrix, profiler run or
  unrelated Grand Strategy changes are part of 3.2.0.

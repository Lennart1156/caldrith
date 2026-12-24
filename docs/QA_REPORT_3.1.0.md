# Caldrith 3.1.0 — QA Report

Date: 2026-12-24
Environment: Linux cloud VM, Node.js v24.22.1, no browser available (no Chromium/Chrome binary).

## Scope

The Fleet Repair Update is a focused repair of Classic RTS boat movement:

- **Fishing boat orders:** `updateFishingBoat` in `src/sim.js` sends `move`, `attackMove` and
  `patrol` orders through `handleOrderMovement`; automatic fishing still uses `updateGather`.
- **Ship clicks on land:** `shipFallback` and `nearestPassable(costShip, ..., max(w, h))` in
  `src/game.js` resolve the destination to water; ship orders store the resolved tile.
- **Unreachable water:** `processPathQueue` records `altGoal` for reachable fallbacks and rewrites
  ship `move`/`attackMove` orders, destination and path goal to that water tile.
- **Tests:** `tools/simtest.mjs` Test 7c (4 checks); `tools/battletest.mjs` no longer depends on the
  removed `docs/i18n-pending/classic.json`.

No balance value, Grand Strategy rule, save schema (stays 7) or translation dictionary changed.

## Suites run on the final tree

| Suite | Command | Result | Evidence |
|---|---|---|---|
| Syntax | `node --check src/*.js src/grandstrategy/*.js src/renderer3d/*.js tools/*.mjs` | Clean, exit 0 | Run after the last code and version edits |
| Classic simulation | `node tools/simtest.mjs` | **ALL CHECKS PASSED**, exit 0, **294 PASS lines / 0 failed** | Test 7c adds 4 boat-movement checks; fixed-seed digest `aa017c82` |
| Grand Strategy | `node tools/gstest.mjs` | **536 passed, 0 failed**, exit 0 (`GS_TEST_RESULT PASS`) | Includes the 3.1.0 version and schema 7 assertion |
| Classic battle readability | `node tools/battletest.mjs` | **42 passed, 0 failed**, exit 0 | Translation dependency repaired; includes order-feedback checks and digest check |
| Localisation | `node tools/langcheck.mjs` | **LANG CHECK PASSED** | No dictionary changes in 3.1.0 |

Log files used for the final run: `/tmp/simtest-310.log`, `/tmp/gstest-310.log`, `/tmp/battletest-310.log` and `/tmp/langcheck-310.log`; exit codes were checked on each run.

## Boat-movement evidence (Test 7c)

1. All six ship types — `fishing_boat`, `transport_ship`, `warship`, `advanced_warship`,
   `trade_ship`, `thalassara_reaver` — accept a move order on open water, move, and end idle.
2. All six ship types ordered to a point far inland (more than 6 tiles from shore) move to the
   resolved water tile and end idle.
3. A mixed group of ships ordered far inland moves toward the resolved water.
4. A ship ordered to unreachable water moves toward it (about 1,169 px in the test scenario) and
   stops idle instead of looping.

## Defects found and fixed before the final pass

- Fishing boats ignored explicit move orders because their update always stayed in fishing gather.
  Fixed with `updateFishingBoat`.
- Ship clicks on land stored a land destination and left ships stuck or bouncing through fallback
  paths. Fixed by resolving the click to water in `src/game.js` and rewriting `altGoal` orders in
  `src/sim.js`.
- `tools/battletest.mjs` failed with `ENOENT` on removed `docs/i18n-pending/classic.json`. Fixed by
  importing the current `src/lang/de.js` and `src/lang/pl.js` dictionaries and checking the 7 new
  keys and their placeholders.

## Not verified / honest limits

- **No browser/UI verification.** No Chromium/Chrome binary exists in the VM. Click-to-sail in the
  real game, selection rings, minimap, HUD order feedback and multi-unit clicks were not seen; all
  movement checks are headless simulation tests.
- **No new browser-level or device test.** The repair is covered by the simulation suite and the
  repaired battle test only.
- **Grand Strategy unchanged.** No Grand Strategy feature, balance matrix or profiler run is part
  of 3.1.0; only the version assertion and syntax were rechecked.
- **Translations unchanged.** DE/PL dictionaries were not edited and were only machine-checked for
  coverage and placeholders.

## Version, docs and GitHub

- Version 3.1.0 in `package.json`, `GS_GAME_VERSION`, `index.html`, README and the `gstest`
  assertion. `GS_SCHEMA` remains 7.
- New docs: `docs/RELEASE_NOTES_3.1.0.md`, `docs/QA_REPORT_3.1.0.md`. Updated docs: `README.md`,
  `HANDOFF.md`, `ARCHITECTURE.md`, `DEVELOPMENT_CHECKLIST.md`.
- GitHub: publish `main` with the 3.1.0 tree, tag `v3.1.0` and release **Caldrith 3.1.0 — The Fleet
  Repair Update**; verify that GitHub Pages serves 3.1.0. Verification of the published tree, tag
  and Pages is recorded in the final handoff message.

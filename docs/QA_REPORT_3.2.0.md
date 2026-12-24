# Caldrith 3.2.0 — QA Report

Date: 2026-12-24
Environment: Linux cloud VM, Node.js v24.22.1, no browser available (no Chromium/Chrome binary).

## Scope

The Ferry Update adds villager boarding and an Unload command to Classic RTS Transport Ships, and
credits game tester Luis:

- **Villager boarding:** `shipLoadCandidates` in `src/ui.js` selects land units (villagers and soldiers)
  for an own Transport Ship. `src/main.js` right-click and `src/input.js` touch tap send the `load`
  order. `updateLoadOrder` in `src/sim.js` is shared by `updateCombatUnit` and `updateVillager`, so
  villagers walk to the ship and board. Capacity stays 10; carried resources stay with the villager.
- **Unload button and cargo count:** `src/ui.js` shows `Cargo: n / 10` for a selected Transport Ship and
  an **Unload** button when selected ships have passengers. `commandHotkey('unload')` in `src/main.js`
  sends the existing `unload` order. `unloadTransport` puts passengers on land with an idle order.
- **Credits:** Luis is credited as game tester in `src/ui.js` (in-game Credits), `CREDITS.md`,
  `README.md` and `index.html`. The key `Game Tester: Luis` has German and Polish translations.
- **Tests:** `tools/simtest.mjs` Test 7d (6 checks); `tools/battletest.mjs` loading candidate check;
  `tools/gstest.mjs` version assertion updated to 3.2.0.

No balance value, Grand Strategy rule or save schema (stays 7) changed.

## Suites run on the final tree

| Suite | Command | Result | Evidence |
|---|---|---|---|
| Syntax | `node --check src/*.js src/grandstrategy/*.js src/renderer3d/*.js tools/*.mjs` | Clean, exit 0 | Run after the last code and version edits |
| Classic simulation | `node tools/simtest.mjs` | **ALL CHECKS PASSED**, exit 0, **300 PASS lines / 0 failed** | Test 7d adds 6 villager-boarding checks; fixed-seed digest `aa017c82` |
| Grand Strategy | `node tools/gstest.mjs` | **536 passed, 0 failed**, exit 0 (`GS_TEST_RESULT PASS`) | Includes the 3.2.0 version and schema 7 assertion |
| Classic battle readability | `node tools/battletest.mjs` | **43 passed, 0 failed**, exit 0 | New `shipLoadCandidates` check; fixed-seed digest `aa017c82` |
| Localisation | `node tools/langcheck.mjs` | **LANG CHECK PASSED** | DE/PL 4,473 keys each, 0 missing, 0 placeholder mismatches, 89 unused extras; EN dynamic 304/304 |

Log files used for the final run: `/tmp/simtest-320.log`, `/tmp/gstest-320.log`,
`/tmp/battletest-320.log` and `/tmp/langcheck-320.log`; exit codes were checked on each run.

## Villager boarding evidence (Test 7d)

1. A mooring water tile next to the player's shore exists.
2. A villager accepts a `load` order, walks to the Transport Ship, boards it and ends idle with
   `garrison = ship id`.
3. A villager and a soldier board the same ship together; cargo holds all three passengers.
4. Carried resources stay with the villager while aboard.
5. After save and load, the ship still holds all passengers and the villager still points to the ship.
6. An `unload` order puts the villagers and soldier on land with an idle order and empties the ship.

`tools/battletest.mjs` also checks the loading candidate rule: selected villagers and soldiers are
chosen for loading, while ships, garrisoned units and foreign units are not.

## Transports and AI regression

The first version of the `sim.js` cleanup also reset extra path and work fields for every boarding and
unloaded unit. That changed the seeded AI-vs-AI naval matches (four checks in Test 8 failed). The extra
resets were removed, the existing behavior for soldiers was kept, and the full suite passed again with
300 PASS lines and digest `aa017c82`.

## Not verified / honest limits

- **No browser/UI verification.** No Chromium/Chrome binary exists in the VM. Right-click boarding,
  touch tapping on the ship, the cargo count, the Unload button, the villager hint text and the Credits
  screen with the Luis credit were not seen in a browser.
- **No new browser-level or device test.** Boarding and unloading are covered by headless simulation
  checks and one pure UI helper check.
- **Grand Strategy unchanged.** No Grand Strategy feature, balance matrix or profiler run is part of
  3.2.0; only the version assertion and syntax were rechecked.
- **Translations machine-checked only.** New DE/PL strings were checked for coverage and placeholders,
  not proofread.

## Version, docs and GitHub

- Version 3.2.0 in `package.json`, `GS_GAME_VERSION`, `index.html`, README and the `gstest` assertion.
  `GS_SCHEMA` remains 7.
- New docs: `docs/RELEASE_NOTES_3.2.0.md`, `docs/QA_REPORT_3.2.0.md`. Updated docs: `README.md`,
  `HANDOFF.md`, `ARCHITECTURE.md`, `DEVELOPMENT_CHECKLIST.md`, `CREDITS.md`.
- GitHub: publish `main` with the 3.2.0 tree, tag `v3.2.0` and release **Caldrith 3.2.0 — The Ferry
  Update**; verify that GitHub Pages serves 3.2.0. Verification of the published tree, tag and Pages is
  recorded in the final handoff message.

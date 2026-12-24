# Caldrith 3.1.0 — The Fleet Repair Update

Date: 2026-12-24. Based on 3.0.0.

3.1.0 is a focused repair release for **Classic RTS** boat movement. No new dependencies, no build
step, no balance change, no new UI strings and no Grand Strategy save-schema change (schema stays 7).

## Highlights

### 1. Fishing boats obey move orders

Fishing boats now use the shared order-movement path for `move`, `attackMove` and `patrol` orders
through `updateFishingBoat` in `src/sim.js`. Before, an explicit move order was ignored because the
boat stayed in the fishing-gather update. Automatic fishing still uses `updateGather` when no
movement order is active.

### 2. Ships sail to water when you click on land

In `src/game.js`, a ship move order clicked on land now resolves to the nearest water tile near the
click (`shipFallback`), then uses the shared `nearestPassable(costShip, ..., max(w, h))` search if
that fails. This works even when the click is far inland. The stored order destination is the
resolved water tile, so the ship actually sails and then goes idle.

### 3. Unreachable water no longer traps ships

`processPathQueue` in `src/sim.js` records `altGoal` when it uses a reachable fallback. For ship
`move` and `attackMove` orders it rewrites the order position, destination and path goal to that
closest reachable water tile. A ship sent to water it cannot reach now moves toward it as far as it
can and stops idle instead of looping or staying stuck.

### 4. Regression tests and a repaired test dependency

- `tools/simtest.mjs` adds Test 7c with 4 checks:
  - all six ship types (`fishing_boat`, `transport_ship`, `warship`, `advanced_warship`,
    `trade_ship`, `thalassara_reaver`) move on open water and go idle;
  - all six ship types clicked far inland move to water and go idle;
  - a mixed group ordered far inland moves;
  - a ship ordered to unreachable water moves toward it and stops idle.
  Total: **294 PASS lines / 0 failed**, fixed-seed digest unchanged at `aa017c82`.
- `tools/battletest.mjs` now reads the current `src/lang/de.js` and `src/lang/pl.js` dictionaries
  instead of the removed `docs/i18n-pending/classic.json`; **42 passed / 0 failed**.

## Compatibility

- Grand Strategy save schema remains **7**; existing saves load unchanged.
- `GS_GAME_VERSION` is `3.1.0`; the version assertion in `tools/gstest.mjs` was updated.
- No Classic RTS balance, costs, combat values or map generation changed.
- No translation keys changed.

## Verification

- `node --check` clean on the project JavaScript and tools.
- `node tools/simtest.mjs`: ALL CHECKS PASSED, **294 PASS / 0 failed**, digest `aa017c82`.
- `node tools/gstest.mjs`: **536 passed / 0 failed**.
- `node tools/battletest.mjs`: **42 passed / 0 failed**.
- `node tools/langcheck.mjs`: PASSED (no dictionary changes).
- See [docs/QA_REPORT_3.1.0.md](QA_REPORT_3.1.0.md) for the exact log and limits.

## Known limits

- No browser or Chromium exists in the VM. Ship click-to-sail, selection, minimap and HUD feedback
  were not viewed in a browser; movement was verified by headless simulation checks only.
- Only the Classic RTS boat movement path changed. No balance matrix, profiler run or unrelated
  Grand Strategy changes are part of 3.1.0.

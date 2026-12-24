# Caldrith 3.0.0 — QA Report

Date: 2026-12-24
Environment: Linux cloud VM, Node.js v24.22.1, no browser available (no Chromium/Chrome binary). All checks below ran on the final 3.0.0 tree; after the final test runs only this QA report, `HANDOFF.md`, `DEVELOPMENT_CHECKLIST.md` and one baseline note in `docs/PERFORMANCE_REPORT_3.0.0.md` were written. No source file changed after the final test runs except the version/i18n work that was already covered by the quick suites, which were re-run after it.

## Scope of this stage

The Shared Crown Update closes five roadmap items and keeps four open with reasons:

- Grand Strategy (#6, flagship): shared campaigns for several human players in one deterministic world over the bundled relay, with seats saved in schema 7.
- Map readability (#3): shared map style tokens, border hierarchy, overlap-aware labels, route/army styles with a map key, colour-blind separation and measured preparation budgets.
- Grand Strategy keyboard navigation (#7): skip link, focus rings, dialog roles, focus trap, focus restore, Escape policy, hidden-panel pruning, shortcut registry and help text.
- Classic RTS battle readability (#8): clearer selection/hover status, health bars, formation glyphs, order pulses and immediate order feedback, with no balance or simulation change.
- Grand Strategy performance budget (#11): reproducible profiler and report with budgets and limits.

Deferred and still open: #4 (browser and device QA), #10 (localisation cleanup), #12 and #13 (Classic balance follow-ups).

## Suites run on the final tree

| Suite | Command | Result | Evidence |
|---|---|---|---|
| Syntax | `node --check src/*.js src/grandstrategy/*.js src/renderer3d/*.js tools/*.mjs` | Clean, exit 0 | Run after the last code edits; 84 files checked |
| Module load smoke | dynamic `import()` of `ui.js`, `ui_mp.js`, `a11y.js`, `gs_net.js` in Node | OK, exit 0 | `GrandStrategyUI` is a function; `ui_mp.js` exports `mpErrorKey`, `randomRoomCode`, `renderMPBar`, `renderMPModal`, `renderMPSeatSummary`, `renderMPStartCard` (no DOM accessed at import time) |
| Grand Strategy | `node tools/gstest.mjs` | **536 passed, 0 failed**, exit 0 (`GS_TEST_RESULT PASS`) | Includes the version/schema check (3.0.0 / schema 7) and the seat-aware wording updates; long observer and 25-year simulations completed |
| Classic simulation | `node tools/simtest.mjs` | **ALL CHECKS PASSED**, exit 0, **290 PASS lines / 0 failed** | Fixed-seed digest stays `aa017c82`; no Classic rule changed |
| Modding | `node tools/modtest.mjs` | **299 passed, 0 failed**, exit 0 (`MOD_TEST_RESULT PASS`) | Re-run on the final tree |
| Saves | `node tools/savetest.mjs` | **82 passed, 0 failed, 2 skipped**, exit 0 | Skips are the unsupported online-match save cases from earlier stages |
| Classic multiplayer | `node tools/multiplayer-test.mjs` | **133 passed, 0 failed, 6 skipped**, exit 0 | Remaining skips unchanged from 2.4.0 |
| Stress | `node tools/stresstest.mjs` | **120 passed, 0 failed**, exit 0 (`STRESS_TEST_SUMMARY passed=120 failed=0`) | Classic scenarios and 40 Grand Strategy games, including `long-3y-expanded` (1,095 days, 19,283 ms) |
| Localisation | `node tools/langcheck.mjs` | **LANG CHECK PASSED** | DE 4467/4467, PL 4467/4467, 0 missing, 89 unused extras, 0 placeholder mismatches; EN dynamic 304/304. `tools/langkeys.json` re-emitted |
| Grand Strategy shared campaigns | `node tools/gsmp-test.mjs` | **31 passed, 0 failed**, exit 0 (`GSMP_TEST_RESULT PASS`) | Real `tools/server.mjs` relay, real WebSocket clients, real `GrandStrategyGame`/`dispatchCommand`/save modules |
| Map readability | `node tools/maptest.mjs` | **41 passed, 0 failed**, exit 0 | Style tokens, border hierarchy, labels, route/army lines, colour-blind ΔE, timing budget |
| Keyboard/accessibility | `node tools/a11ytest.mjs` | **63 passed, 0 failed**, exit 0 | Focus trap, focus restore, Escape policy, shortcut mapping, dialog attributes, hidden-panel pruning |
| Classic battle readability | `node tools/battletest.mjs` | **42 passed, 0 failed**, exit 0 | Selection/hover/order feedback helpers, mixed-army target selection, digest check |
| Profiler (baseline) | `node tools/profstest.mjs` | Budgets **PASS**, report written | Measured **before** the 3.0.0 freeze on 2.4.0/schema 6 code: 50-year run 339.1 s, 53.8 days/s, peak RSS 424.3 MB, tool wall time 347.7 s. Not re-run after the freeze; see `docs/PERFORMANCE_REPORT_3.0.0.md` |

Final exit codes checked from the log files of the background runs: `gstest` 0, `simtest` 0, `modtest` 0, `savetest` 0, `multiplayer-test` 0, `stresstest` 0. The four workstream suites (`gsmp`, `map`, `a11y`, `battle`) and `langcheck` ran synchronously and passed on the final source.

### Defects found and fixed before the final pass

1. **Snapshot round-trip drift in shared campaigns.** `deserializeState(serializeState(state))` is not idempotent after simulation: derived caches are rebuilt differently. Host start and resync now serialize once and send that exact string; host and every client deserialize the same save string. After that, start snapshots and all checkpoints agree in `gsmp-test`.
2. **Resync reached only the target client.** A desync resync is now broadcast to all clients, so no live peer stays on an old hash. The suite checks the broadcast path.
3. **Relay `gsleave` was not broadcast.** The relay now records `wasJoined` before removing the member and forwards `gsleave`, so remaining peers get the host-left / leave notification.
4. **Day count was mixed into the loopback payload.** A duplicate day counter in client-side command application was removed; checkpoints and the 365-day lockstep check pass.
5. **Frame cap.** The relay's `MAX_FRAME` was raised to 24 MB for full Grand Strategy snapshots.
6. **Test-only updates in `gstest.mjs`.** The version/schema expectations were updated to 3.0.0 / schema 7 and two assertions were reworded for shared-campaign seats and schema 7; no gameplay assertion was weakened.

## New regression coverage

### `tools/gsmp-test.mjs` (31 checks)

- Command sanitiser accepts valid orders and strips/refuses foreign fields; checksum helpers exclude view settings, `gameId`, `autoSaveAt` and notification `read`.
- Lobby: create, join, seat claims, taken-realm rejection, host-only start.
- Start: equal snapshot hashes on host and clients; three human seats; AI never plays a human seat.
- Commands: client orders validated by the host, applied once, replayed on clients; foreign realm build and client time controls rejected; host time commands broadcast.
- One-year campaign: 365 simulated days with checkpoints; an event resolved by a guest; equal day counts and hashes.
- Relay enforcement: forged `gsday` from a client rejected.
- Desync: injected state corruption is detected at a checkpoint, the host broadcasts a fresh snapshot to every client, and all hashes match again.
- Reconnect: dropped guest rejoins with the same peer id, receives a snapshot, catches up and continues with later checkpoints.
- Save/re-host: schema 7 save keeps all three seats, reload allows commands from every seat.
- Host leave: guests receive the session-ended notification.

### Other new suites

- `tools/maptest.mjs` (41): border hierarchy in 2D and 3D, halo contrast, overlap-aware labels including long names, route and army-movement line styles, legend HTML, colour-blind palette separation (ΔE 14.5 normal, 17.4 colour-blind), measured prep budget; `routeLegendHtml` is wired into both `renderAll` and `renderTopOnly`.
- `tools/a11ytest.mjs` (63): shortcut table (Space, 1–5, M, B, L, F, C, `[`/`]`, N, H/?, T, Shift+S), dialog setup/teardown, Tab trap cycle, Escape policy (event modal not dismissible), focus restore, hidden/inert pruning, `aria-current`/`aria-pressed`, focus rings present in CSS.
- `tools/battletest.mjs` (42): selection and hover models, combined/world health readouts, formation glyphs, order pulses and task names, feedback messages for move/attack-move/patrol/stop/guard/formation/group, mixed-army target selection in the real simulation, unchanged fixed-seed digest.

## Shared campaigns: what was and was not verified

Verified headlessly against the real relay and game modules:

- Room creation/joining, lobby seat claims, host start, equal state hashes.
- Host-authoritative day lockstep for 365 days with event resolution and checkpoints.
- Rejected forged day messages, rejected foreign builds and client time controls.
- Desync detection and broadcast resync; reconnect with full snapshot; schema 7 save and re-host.
- Host-left notification; no host migration and no AI takeover of a disconnected guest by design.
- UI module load and HTML-level rendering functions used by the new suites. `gstest` checks the markup pieces it already covered.

Not verified:

- No shared campaign was played in a real browser or between two machines. The lobby, room-code entry, in-game status bar, copy button, reconnect banner and host-left dialog were not clicked or seen.
- The static GitHub Pages site cannot host rooms; shared campaigns require `node tools/server.mjs` and a page opened from it (or the same machine reachable over the network). This was not tested with remote machines.
- No in-game chat UI exists; the relay supports `gschat`, but no UI sends it.

## Honest limits

- **No browser/UI verification.** No Chromium/Chrome binary exists in the VM. All panel, screen, toast, lobby and status checks are headless unit/HTML checks. The new map visuals, focus rings, skip link, battle overlays and shared-campaign screens were not viewed.
- **Keyboard playthrough not done.** Shortcut mapping, focus trap/restore/Escape logic and DOM pruning are unit-tested; a manual keyboard-only playthrough (and any screen-reader pass) was not possible here.
- **Grand Strategy multiplayer scope.** No host migration in shared campaigns (clients can save and re-host); no AI takeover of disconnected guests; no chat UI; reconnect uses the same peer id; resync sends a full snapshot.
- **Profiler baseline.** The profiler ran on 2.4.0/schema 6 code before the final freeze. The simulation rules did not change for single-player (`simtest` digest unchanged; the seat checks only skip AI for human seats and no `multiplayer` state exists in solo games), but the timing numbers are a baseline, not a measurement of the final commit. One scenario/seed; no browser frame timing.
- **Balance.** No Classic or Grand Strategy balance values changed in 3.0.0; no balance matrix was re-run. Open follow-ups #12 and #13 remain.
- **Translations.** DE/PL are machine-checked for keys and placeholders (4,467 each, 0 missing), not proofread by native speakers.
- **Saves.** Old saves migrate to schema 7 (`multiplayer: null`); `savetest` passes with the two pre-existing online-match skips. Shared-campaign saves were verified headlessly, not via the start-screen reload button in a browser.

## Version, docs and GitHub

- Version 3.0.0 in `package.json`, `GS_GAME_VERSION`, `index.html`, README and test assertions. `GS_SCHEMA` is 7; schema 6 → 7 adds `multiplayer: null`.
- New docs: `docs/PLAN_3.0.0.md`, `docs/RELEASE_NOTES_3.0.0.md`, `docs/QA_REPORT_3.0.0.md`, `docs/PERFORMANCE_REPORT_3.0.0.md`. Updated docs: `README.md`, `HANDOFF.md`, `ARCHITECTURE.md`, `AI_DESIGN.md`, `GRAND_STRATEGY_DESIGN.md`, `WORLD_MAP_STATUS.md`, `DEVELOPMENT_CHECKLIST.md`.
- GitHub: publish `main` with the 3.0.0 tree, tag `v3.0.0` and release **Caldrith 3.0.0 — The Shared Crown Update**; close #3, #6, #7, #8 and #11 with evidence comments; keep #4, #10, #12 and #13 open; update the project board statuses. Verification of the published tree, tag and Pages is recorded in the final handoff message.

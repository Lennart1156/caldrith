# Caldrith 2.1.0 — The Stability & Multiplayer Update

Release date: 2026-12-22
Save compatibility: Grand Strategy schema 6 unchanged (2.0.0 saves load); Classic RTS `ec_*` save keys unchanged.

2.1.0 is a reliability release. It does not add new gameplay systems; it fixes confirmed defects, hardens Classic multiplayer, adds save and stress test suites, and documents exactly what was and was not verified.

## Bug fixes

- **Classic RNG save/load determinism:** the RNG state is now kept as an unsigned 32-bit integer every step, so saving and loading preserves the exact random sequence. Previously the state could exceed 32 bits and be truncated on load.
- **Classic market trades:** `marketTrade` now rejects negative, zero, fractional, oversized (>100000), non-finite and non-numeric amounts. Valid trades behave as before.
- **Classic unit queue cancellation:** `cancelTrain` now rejects non-integer indexes instead of throwing on invalid queue entries.
- **Grand Strategy old-save migrations:** schema 0 and schema 1 saves now receive the complete schema-2 fields (ports, diplomacy rivals/memories, `mapHistory`, `settings.historyYear`) during migration.
- **Grand Strategy save listing:** structurally invalid JSON saves (arrays, `null`, missing/non-object `state`, `countries` or `provinces`) are now marked corrupt instead of being listed as valid saves.
- **Grand Strategy migration backups:** corrupt or structurally invalid files no longer overwrite a good `gs_save_backup_<slot>`; only valid-shaped older saves receive a migration backup.
- **Grand Strategy world-detail migration:** removed a dead condition; old saves without `worldDetail` get expanded/classic from their saved province count.
- **Classic edge scrolling:** the camera no longer drifts while the pointer rests over the top bar, side panels, minimap, menus or overlays.
- **Classic narrow top bar:** wrapped rows are no longer clipped at narrow non-touch widths.
- **Landing page tablet layout:** navigation links hide below 980 px so the page does not overflow horizontally at 768×1024.
- **Diplomacy accessibility:** gift buttons now have distinct accessible labels including the amount and resource.
- **Classic UI:** removed a dead no-op `setInterval` that ran every 3 seconds for the lifetime of the page.
- **README:** removed the incorrect claim that Classic multiplayer has player “ready states”.

## Multiplayer hardening (Classic RTS)

Multiplayer remains host-authoritative in Classic RTS only, over the same two transports: BroadcastChannel between local tabs and the bundled WebSocket relay (`tools/server.mjs`). Existing limits (8 players, 12 lobby members) are unchanged.

New shared DOM-free protocol module (`src/mp_protocol.js`) and stricter client/relay logic:

- Host validates every command against the sender's roster player id; forged player ids, non-member commands, spectator commands, commands after match end and replayed sequence numbers are rejected.
- Actions are validated against allowed command/order/diplomacy types with size and list caps; negative/invalid trade amounts and malformed payloads are rejected.
- Human players now start on separate teams unless explicit lobby teams are set (previously all humans defaulted to one team).
- WebSocket relay binds each connection to its client id, blocks duplicate ids, and allows only the host to send lobby updates, start the match and send snapshots; commands before match start are rejected; malformed messages are ignored without dropping the connection.
- Room codes are normalized consistently; queued connect/create/join handles sockets that open after the button press.
- Snapshots carry strictly increasing sequence numbers and a deterministic state digest. Stale, duplicate, out-of-order and corrupted snapshots are rejected; a mismatch produces a structured desync report, is logged by the host, and the client recovers on the next valid snapshot.
- Dropped guests are removed and no longer receive state; host loss notifies clients and ends the match instead of silently continuing.

**Not supported and documented:** host migration, mid-match reconnect/resync, ready flags, AI takeover of dropped players, multiplayer save/load, Grand Strategy multiplayer, and real-internet/NAT traversal. Online rooms require `node tools/server.mjs`; static GitHub Pages can only use the local-tabs transport.

## New test suites and reports

- `tools/multiplayer-test.mjs` — real Net/Game/relay tests over real WebSocket and BroadcastChannel transports: **111 passed, 0 failed, 8 skipped**. Covers protocol validation, lobby/room codes, 2/3/4/8-player sessions, spectators, forged/replayed commands, relay security, simultaneous orders and construction, diplomacy, match end, latency/loss/reordering/duplicates, desync detection and recovery, disconnect handling, local tab transport and metrics. See `docs/MULTIPLAYER_TEST_REPORT_2.1.0.md`.
- `tools/savetest.mjs` — extreme save testing for Classic and Grand Strategy: **82 passed, 0 failed, 2 skipped** (online match save and GS multiplayer save are unsupported). Covers manual/auto saves, slots, overwrite, corrupt files, storage/quota failures, large 192-province and classic 96-province worlds, deterministic resume, exports/imports, backups, schema 0–5 migrations (including new regressions), wars and negotiations, 2-year campaigns and `ec_*`/`gs_*` key isolation.
- `tools/stresstest.mjs` — AI/simulation stress: **120 passed, 0 failed**. 50 Classic matches (all 8 civilizations, 14 map types, difficulties, personalities, 4p/8p, two 900-s matches: 8130 simulated seconds, 22.3 s wall in the final run; earlier loaded run 42.0 s) and 40 Grand Strategy games (all 8 realms, both world sizes, difficulties, all 14 scenarios, two 1095-day campaigns: 4470 simulated days, 27.5 s wall in the final run; earlier loaded run 48.5 s).
- New regression checks in `tools/simtest.mjs` (RNG save/load, market trades, cancelTrain) and `tools/gstest.mjs` (schema-0 schema-2 fields, province-count world detail). `gstest` now also asserts version `2.1.0` and schema `6`.
- Regenerated `docs/BALANCE_REPORT_2.1.0.md` from the existing Grand Strategy observer-AI matrix (13 jobs, exit 0, ~960 s; report title/default output updated to 2.1.0).

## Verification snapshot

| Check | Result |
|---|---|
| `node --check` on `src/*.js`, `src/grandstrategy/*.js`, `src/renderer3d/*.js`, `tools/*.mjs` | Clean (exit 0) |
| `node tools/simtest.mjs` | ALL CHECKS PASSED (253 PASS lines, exit 0) |
| `node tools/gstest.mjs` | 487 passed, 0 failed, `GS_TEST_RESULT PASS` (exit 0) |
| `node tools/modtest.mjs` | 299 passed, 0 failed, `MOD_TEST_RESULT PASS` (exit 0) |
| `node tools/langcheck.mjs` | PASS — de/pl 4197 keys each, 4197 translated, 0 missing, 0 placeholder mismatches; 304 dynamic English keys, 0 missing |
| `node tools/balancetest.mjs --out docs/BALANCE_REPORT_2.1.0.md` | 13/13 jobs, exit 0 (~960 s) |
| `node tools/multiplayer-test.mjs` | 111 passed, 0 failed, 8 skipped (exit 0) |
| `node tools/savetest.mjs` | 82 passed, 0 failed, 2 skipped (exit 0) |
| `node tools/stresstest.mjs` | 120 passed, 0 failed (exit 0) |

Real browser verification was run against the preview server in Chromium: Classic new game, unit selection, movement, building, speed, pause/resume, diplomacy (peace/gift), save/load/corrupt-save handling, settings persistence, language switching, editor/techtree/civs/stats/menus; Grand Strategy start, tutorial, event choice, 25 panels, map/province selection, 2D/3D switching, WebGL context loss and restore, settings/language, save/load; layout at 1920×1080, 1600×900, 1366×768, 1024×768, 768×1024, 390×844; touch emulation at 390×844; and a two-tab real browser multiplayer match over BroadcastChannel. Details, limitations and untested areas are in `docs/QA_REPORT_2.1.0.md`.

## Docs and version

- Added `docs/BUG_AUDIT_2.1.0.md`, `docs/QA_REPORT_2.1.0.md`, `docs/MULTIPLAYER_TEST_REPORT_2.1.0.md`, `docs/PERFORMANCE_REPORT_2.1.0.md`, `docs/RELEASE_NOTES_2.1.0.md` and `docs/BALANCE_REPORT_2.1.0.md`.
- Version 2.1.0 in `package.json`, `GS_GAME_VERSION` (`src/grandstrategy/state.js`), `index.html`, README and handoff/architecture docs. `package.json` gains scripts `test:mods`, `test:saves`, `test:multiplayer`, `test:stress`.
- No new dependencies; no build step; GitHub Pages structure and `ec_*` Classic save keys preserved.
- `docs/RELEASE_NOTES_2.0.0.md` and `docs/BALANCE_REPORT_2.0.0.md` remain as historical records.

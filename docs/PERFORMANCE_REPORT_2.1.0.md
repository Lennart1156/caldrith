# Caldrith 2.1.0 — Performance & Memory Report

Date: 2026-12-22
Environment: Linux cloud sandbox, Node.js v24.22.1, Chromium (Playwright) with software rendering through the preview server. These numbers are measurements from this environment, not a benchmark of a typical player PC, phone or GPU. Single browser samples were taken; timings include the shared sandbox and are not a rigorous before/after comparison.

No performance optimizations were added in 2.1.0. The goal was to measure actual behavior, fix correctness/stability defects and record bottlenecks honestly. No speedup is claimed.

## 1. Browser loading and rendering (single measured pass, 1366×768)

| Page / step | Measurement |
|---|---|
| Landing page `/` | DOMContentLoaded 845 ms; load event 1479 ms; 27 subresources; 564,324 bytes transferred (resource timing, not a wire capture); 426 DOM elements; JS heap about 1 MB (`performance.memory`, coarse). |
| Classic RTS `game.html` boot to main menu | load event 2977 ms; 186 DOM elements; JS heap about 6 MB. |
| Classic RTS new match from menu | 1505 ms from menu click to `screen === 'game'` (Setup → Start); 8 units, 2 buildings; 150 DOM elements; JS heap about 25 MB. |
| Grand Strategy `strategy.html` start screen | load event 2756 ms; 541 DOM elements; JS heap about 11 MB. |
| Grand Strategy in-game, 192 provinces, 3D view | 1128 DOM elements; JS heap about 14 MB; 4 simulated days after start. |
| Grand Strategy 3D animation, 1366×768 | 13 `requestAnimationFrame` callbacks in 1063 ms (about 12 fps) in this software-rendered VM. This is low and should not be treated as hardware performance; 3D frame rate on a real GPU was not measured. 2D frame rate was not captured in this pass (2D/3D switching itself was verified in the browser). |

Notes:
- Network cache state was not controlled; timings include sandbox/preview network overhead.
- `performance.memory` is a coarse browser figure, not a heap snapshot. No memory-leak profiling (heap diff over hours, detached-DOM audit with DevTools) was done.
- Grand Strategy start screen creates the UI first; the 192-province game session is created after pressing **Begin the chronicle**.

## 2. Automated simulation benchmarks

All figures below are from the actual test commands run on this machine.

| Benchmark | Result |
|---|---|
| Classic AI/simulation stress (`tools/stresstest.mjs`) — 50 matches, all 8 civilizations, 14 map types, 4 difficulties, 5 personalities, 4-player FFA, 8-player Europe — Nations, two 900-s matches | 8130 simulated seconds in 22,276 ms wall time in the final run (about 2.7 ms wall per simulated second including assertions and setup; an earlier run on a more loaded VM took 42,022 ms). Slowest case in the final run: `long-4p-900s`, 7,106 ms, 101 units at end. Early finishes: 0. |
| Grand Strategy stress (`tools/stresstest.mjs`) — 40 games, all 8 realms, both world sizes, 4 difficulties, all 14 scenarios, two 1095-day campaigns | 4470 simulated days in 27,537 ms wall time in the final run (about 6.2 ms wall per simulated day including assertions and setup; an earlier run on a more loaded VM took 48,545 ms). Slowest in the final run: `long-3y-expanded`, 7890 ms for 1095 days; `long-3y-classic`, 4841 ms for 1095 days. |
| `tools/gstest.mjs` long simulations (final 2.1.0 rerun) | 25-year 2-country simulation: 75,608 ms; 15-year 8-country observer simulation: 46,998 ms; 12-year observer simulation: 35,413 ms; 3-year 192-province observer simulation: 7967 ms. |
| Grand Strategy balance matrix (`tools/balancetest.mjs`, default matrix, 13 jobs → `docs/BALANCE_REPORT_2.1.0.md`) | Exit 0 in about 960 s. Dominant cost: 3 × 50-year observer runs plus 4 × 20-year difficulty and 6 × 20-year scenario runs. |
| Classic `tools/simtest.mjs` (headless simulation, AI-vs-AI matches, balance block) | Passed; total wall time was not separately instrumented in the final log. |

During stress runs there were no AI crashes, no infinite loops (all runs completed), no early Classic finishes, and economies did not stall: Classic minimum gathered 190, minimum trained 8, minimum built 2 across 50 matches; Grand Strategy long runs completed all national objectives observed (14), recorded wars ending in peace (7 of 8 declared), technology progress (45 total techs at end) and controller changes (13 in long games).

## 3. Multiplayer performance and network traffic

From `tools/multiplayer-test.mjs` (real Net/Game/relay code, four-player 90-simulated-second stress loop, 90 snapshots):

| Metric | Value |
|---|---|
| Wall time, 90-snapshot loop | 854 ms (final run; 1143 ms in an earlier run of the same suite) |
| Snapshots processed / guests verified | 90 snapshots; 93/93/93 guest snapshot applications |
| Average snapshot size | 119,276 bytes (JSON serialization length) |
| Average host serialize time | 0.36 ms per snapshot (final run; 0.46 ms earlier) |
| Average client digest verify time | 0.74 ms per snapshot per client (final run; 1.02 ms earlier) |
| Maximum client verify time | 3.68 ms (final run; 10.99 ms earlier) |
| Command arrival under 90 ms simulated one-way latency | 91 ms measured arrival (final run; 93 ms earlier) |
| Eight-player session | Snapshot verification and agreement passed for all 8 clients; no separate byte/timing metric was recorded for 8 players. |

Traffic observation: with full snapshots and three guests, 90 snapshots × ~119 KB × 3 recipients is about 32.2 MB of JSON over 90 simulated seconds, roughly 0.36 MB/s of host fan-out at this snapshot rate. These are serialized lengths from the test, not a packet capture. Snapshots are full state, not deltas; bandwidth grows with unit/building count and player count. Delta snapshots, compression or interest management are possible future optimizations and were not added because correctness and anti-desync checks came first.

## 4. Save sizes and storage pressure

| Save | Size | Notes |
|---|---|---|
| Classic manual save slot 1 in browser | 80,574 bytes | `ec_save_0`, map Golden Basin, RNG state 2772664490, includes units/buildings/players/terrain/state. |
| Grand Strategy save slot 1 in browser | 753,288 bytes | `gs_save_1`, schema 6, day 289, Iberia, 192-province world, player owns 24 provinces; metadata includes date, country, provinces, treasury, schema. |

Both games use `localStorage` under separate prefixes (`ec_*` vs `gs_*`). A typical 5 MB origin quota fits only a handful of Grand Strategy saves (each around 0.75 MB, plus auto/quick/backup slots), so players can reach the quota. `tools/savetest.mjs` covers storage errors and quota failures and verifies that failed writes do not silently replace the existing save; the UI reports the failure. No compression or IndexedDB migration was added.

## 5. Event listeners, timers and memory-leak review

- Removed a dead Classic UI `setInterval(3000)` that ran for the life of the page with no effect (A-07).
- Static review found input, UI, audio and Grand Strategy listeners/timers are created once at startup and long-lived intervals are limited to timers with explicit cleanup (for example touch hints). No duplicate-listener accumulation was found in the reviewed paths.
- Browser pass: 25 Grand Strategy panels were opened and switched repeatedly with real clicks at 432×693 without horizontal overflow or page errors; DOM count after start was 1128 in 3D game view vs 541 on the start screen (hidden panels exist in the DOM; this was not measured as a growth-over-time series).
- Long browser soak/memory-leak testing (hours of play, repeated new games/save loads, detached DOM and event-listener counts via DevTools) was **not** performed. Node stress tests ran long simulations (Classic 900 s, Grand Strategy 1095 days) without crashes or stagnation, but Node process memory over time was not profiled.
- Repeated object creation and garbage-collection pressure in rendering were not profiled; no flame graphs or allocation profiles were captured.

## 6. WebGL context loss and 2D fallback (browser-verified)

In the real browser Grand Strategy session, the WebGL context was forcibly lost with `WEBGL_lose_context.loseContext()`:

- `contextLost` became true, the error `"WebGL context was lost."` was recorded, and the 2D fallback UI (`#gs-fallback-2d`) was shown with the message that the full world view is unavailable, the 2D political map uses the same save/simulation, and nothing was lost, with a **Continue** button.
- Calling `restoreContext()` restored WebGL: `contextLost` false, renderer ready and active, fallback hidden, 3D mode active again, with no page errors.
- The fallback keeps the 2D canvas map functional; its frame rate was not benchmarked separately in this pass.

## 7. Summary of performance risks

1. Grand Strategy long simulations are CPU-heavy in the test suite (25-year 2-country ~76 seconds in the final run; the full balance matrix ~16 minutes). Normal browser interaction is slower and lag-free in the observed session, but long AI turns/render at high zoom on low-end devices were not profiled.
2. Multiplayer sends full snapshots (~119 KB average for 4 players) every snapshot interval; this is the main network scaling limit for large armies/matches.
3. WebGL 3D rendering in the software-rendered sandbox reached only about 12 fps; hardware GPU performance remains unverified and should be checked on real devices.
4. Many Grand Strategy saves can exhaust `localStorage`; quota errors are handled but there is no compression or alternative storage backend.
5. No long-duration browser memory soak was done; no leak was confirmed, but absence of evidence is not proof of absence of leaks.

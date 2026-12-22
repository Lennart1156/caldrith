# Caldrith 2.1.0 — QA Report

Date: 2026-12-22
Release: 2.1.0 — The Stability & Multiplayer Update
Environment: Linux cloud sandbox, Node.js v24.22.1, Chromium through the preview browser panel (Playwright) against `node tools/server.mjs 3000`; no npm dependencies.

This report separates what was executed and observed from what was unsupported, skipped or not verified. Automated test results are reported exactly as produced.

## 1. Automated test results

| Check | Command | Result | Evidence |
|---|---|---|---|
| Syntax check | `node --check` on `src/*.js`, `src/grandstrategy/*.js`, `src/renderer3d/*.js`, `tools/*.mjs` | Pass, exit 0 | All files checked individually |
| Classic RTS tests | `node tools/simtest.mjs` | Pass, exit 0 — 253 PASS lines, `ALL CHECKS PASSED` | Includes new 2.1.0 regression block |
| Grand Strategy tests | `node tools/gstest.mjs` | Pass, exit 0 — 487 passed, 0 failed, `GS_TEST_RESULT PASS` | Includes schema-0/schema-5 migration regressions and version/schema assertion |
| Modding tests | `node tools/modtest.mjs` | Pass, exit 0 — 299 passed, 0 failed, `MOD_TEST_RESULT PASS` | Unchanged suite |
| Language checker | `node tools/langcheck.mjs` | Pass, exit 0 — de: keys=4197 translated=4197 missing=0 extra=46 placeholder-mismatch=0; pl: same; en dynamic keys=304, missing=0 | Extra unused de/pl keys allowed by the checker |
| Grand Strategy balance matrix | `node tools/balancetest.mjs --out docs/BALANCE_REPORT_2.1.0.md` | Pass, exit 0 — 13 jobs, about 960 s | Report `docs/BALANCE_REPORT_2.1.0.md` (10,098 bytes). Run was executed after all simulation/save/multiplayer code changes; afterwards only the report title/default output path in `tools/balancetest.mjs` and the report title were changed for 2.1.0 naming. Simulation code and matrix were not changed after the run. |
| Multiplayer suite | `node tools/multiplayer-test.mjs` | Pass, exit 0 — 111 passed, 0 failed, 8 skipped | See `docs/MULTIPLAYER_TEST_REPORT_2.1.0.md` |
| Save suite | `node tools/savetest.mjs` | Pass, exit 0 — 82 passed, 0 failed, 2 skipped | Covers Classic and Grand Strategy saves |
| AI/simulation stress | `node tools/stresstest.mjs` | Pass, exit 0 — 120 passed, 0 failed | Classic 50 matches / 8130 s; GS 40 games / 4470 days |
| Classic balance study (`balance.mjs`) | not re-run in 2.1.0 | **Not run** | Existing `BALANCE_REPORT.md` (2.0.0-era 57-match study) kept; no Classic balance numbers were changed in 2.1.0. |

### Test discovery note

`package.json` previously exposed scripts for `simtest`, `gstest`, `balance` and `langcheck`. The new scripts `test:mods`, `test:saves`, `test:multiplayer` and `test:stress` were added so the new suites are easy to run. All tests are plain `node tools/<name>.mjs` commands with no install step.

### Save testing detail (`tools/savetest.mjs`)

Passed (82):
- **Classic:** new-game save/load deterministic resume (including RNG state and mid-move orders), manual slots, overwrite, corrupt slot handling, storage failure, large maps, two-human diplomacy, campaign state, minimal saves and key isolation.
- **Grand Strategy:** 192-province expanded and 96-province classic worlds, byte/core state checks, deterministic 25-day resume, export/import, 8 slots, autosave after 365 days, overwrite, corrupt/error/quota handling, schema 0–5 migrations including the new regressions, migration backup rules, save/load during wars and negotiations, 2-year campaign and isolation from `ec_*` Classic keys.

Skipped (2, unsupported):
- Saving/loading inside a live multiplayer session (Classic): no resumable online session save exists.
- Grand Strategy multiplayer save/load: Grand Strategy has no multiplayer.

### Stress testing detail (`tools/stresstest.mjs`)

- **Classic (50 matches):** all 8 civilizations, 14 map types, 4 difficulties, 5 personalities, all 20 difficulty × personality combinations, 4-player FFA on 5 maps, 8-player `europe_nations`, two 900-s long matches. Totals: 8130 simulated seconds, 22,276 ms wall in the final run (42,022 ms in an earlier, more loaded run), 97,451 resources gathered, minimum gathered 190, minimum trained 8, minimum built 2, max units 101, max buildings 83, early finishes 0, slowest `long-4p-900s` 7,106 ms in the final run. Long match ran to 900 s without finishing or crashing.
- **Grand Strategy (40 games):** all 8 realms on both world sizes, 4 difficulties × 2 seeds, all 14 scenarios, two 1095-day campaigns. Totals: 4470 simulated days, 27,537 ms wall in the final run (48,545 ms in an earlier, more loaded run), 8 wars declared, 7 ended, 7 peace deals, maximum 1 active war, 205 treaties at end, 45 techs at end, 14 objectives completed in long campaigns, 13 controller changes, yearly statistics recorded. Slowest in the final run: `long-3y-expanded` 7890 ms; `long-3y-classic` 4841 ms (earlier run: 14,563 ms / 8138 ms).
- No AI crash, infinite loop, early Classic finish, or stalled economy was observed. This does not prove balance or absence of rare edge cases; see `docs/BALANCE_REPORT_2.1.0.md` and prior balance notes.

## 2. Real browser testing (Chromium via preview panel)

The live game was served from `node tools/server.mjs 3000` and opened through the signed-in preview browser. Viewport was set per test; the preview tool resets its own panel viewport between calls, so layout checks were performed inside single scripted calls at each size.

### Landing page
- Loaded at 1920×1080, 1600×900, 1366×768, 1024×768, 768×1024 and 390×844 with no horizontal overflow. Before the fix, 768×1024 overflowed horizontally; after adding the 980 px nav rule, `scrollWidth == clientWidth` at all six sizes.

### Classic RTS (`game.html`)
- New game via Setup → Start; idle-villager selection via `#btnIdle`; real map click selected a villager (selection panel showed “Villager Sovereign · Your unit Health: 45 / 45”); real right-click move changed the unit's order to `move` and moved it.
- Build menu: hotkey `B` → House placed at the Town Center (wood −30, construction advanced to done) in the mobile viewport pass.
- Pause/resume via the on-screen button and `KeyP`, including the pause overlay and Resume click; speed button cycled game speed.
- Diplomacy modal: relation showed “At War”; Offer Peace was rejected with “Baron Ironvale rejected your offer of peace.”; Gift 100 gold changed gold 125 → 25 and opinion 50 → 52.5.
- Settings: language switched to Deutsch and Polski; edgeScroll/dayNight/autosave toggles persisted after reload (menu appeared in Polish); restored later.
- Main menu entries opened: Single Player, Load, Multiplayer, Campaign, Settings, Credits, Skirmish, Editor (entered editor toolbar, exited), Tech Tree, Civilizations, Statistics, Classic RTS (toast “Classic RTS is active.”) and Grand Strategy navigation (opened `strategy.html`).
- Save UI: manual save slot 1 wrote `ec_save_0` (80,574 bytes; metadata Golden Basin, RNG 2772664490). Load restored time 78.1 (0.7 s drift at most), same units/buildings, house complete, toast “Game loaded.”. A corrupt `ec_save_2` slot (`{broken-json`) displayed “Damaged save”; loading showed an error toast, preserved the raw key and left the game unchanged.
- Edge scrolling: pointer held over `#btnIdle` for 1.2 s at mobile width; camera unchanged and `mouse.overUi` true. Keyboard pan, middle-mouse/drag pan and wheel zoom paths reviewed; right-click move verified.
- Layout: no horizontal overflow in Classic at 1920×1080, 1600×900, 1366×768, 1024×768, 768×1024, 390×844. Found and fixed the narrow top bar clipping (see bug audit A-09).
- Desktop real play: real map click selected villager 207; real right-click move changed order to `move` and moved it; `KeyP` showed the pause overlay and real click on Resume resumed; zero console/page/request errors recorded.

### Classic RTS touch emulation (390×844, CDP touch events)
- Touch mode detected (`body.touch`, `(pointer: coarse)`, 5 touch points); “Turn your phone sideways” hint shown.
- Tapped through main menu → Setup → Start using synthetic touch taps.
- Top bar at 390×844: 52 px high, rows fit at 3–24 px and 27–48 px; no horizontal overflow (390/390).
- Touch bar rendered (flex, left side); tapping a villager selected it (selection panel updated); tapping open ground issued a move order and moved the villager 34.6 px; a one-finger swipe panned the camera from (816, 2192) to (756, 2156).
- This is Chromium touch emulation, not a physical phone or tablet.

### Grand Strategy (`strategy.html`)
- Start screen loaded on mobile width without horizontal overflow; **Begin the chronicle** started a game (day count advanced, Iberia, 192 provinces).
- Tutorial modal opened and closed; an event modal appeared and a choice applied (gold −80, stability +1, modal closed; further queued events were handled).
- All 25 navigation panels were opened with real clicks while paused/event queue empty and rendered content (for example Country overview, Civilization, Politics, Reforms 7,982 chars, World history 12,055 chars) with no horizontal overflow at 432×693.
- Map click selected province `italia_trento` (“Trento”) and opened the province panel.
- 2D/3D switch via the map mode buttons: 2D orthographic blend 0 with 2D political map label; switching returned 3D perspective blend 1 with “3D world view”.
- WebGL context loss: `WEBGL_lose_context.loseContext()` produced `contextLost: true`, error “WebGL context was lost.”, visible 2D fallback with the “nothing was lost” message and Continue button. `restoreContext()` restored WebGL (lost false, ready, active, 3D view, fallback hidden), with no page errors.
- Settings modal opened; Deutsch switched the UI/topbar to German (“Einstellungen”, “Iberien Feudalmonarchie”) without overflow; restored to English.
- Save modal showed slots 1–6/auto/quick and export/import. Saving slot 1 wrote `gs_save_1` (753,288 bytes, schema 6, day 289, Iberia, 192 provinces) without touching `ec_save_0`; metadata displayed “Slot 1 — Iberia · 17 October 1066 … Provinces: 24 · Treasury: 291 … Schema 6”. Loading restored day 289 (paused) and 192 provinces and closed the modal.
- Layout: no horizontal overflow or document overflow at 1920×1080, 1600×900, 1366×768, 1024×768, 768×1024, 390×844; no fixed controls beyond the viewport.
- Note: the browser start-screen check used a waiting script error on `window.__gs.game` before game start (the game object is created after starting); the meaningful start action and in-game state were verified separately. No console/page errors were recorded in the final GS interaction pass.

### Real browser multiplayer (Classic, two tabs, BroadcastChannel local transport)
- Host tab created room `qatestroom`; guest tab joined with the same code. Lobby lists matched on both tabs: HostQA Player 1, GuestQA Player 2, Continental · Medium (88) · 2 players.
- Host started the match; host entered as `mpHost` (pid 0), guest as `mpClient` (pid 1), both with 8 units and 2 buildings.
- Guest pressed `P`; toast “Only the host can pause a multiplayer match.” and the game stayed unpaused.
- Guest selected a villager with a real HUD click and right-click moved it; host received the order, unit moved from x=2276 to x=2344.7 and both tabs ended with identical unit state (2344.7, 528).
- Host selected a villager and right-click moved; guest saw the move order and the updated position. At the final check both tabs agreed on time (154.4 vs 154.2) and unit state.
- No page errors, console errors, or failed requests were recorded during lobby creation, joining and match start.
- Not manually browser-tested: WebSocket rooms through the UI (covered by the automated suite against the real relay), more than two browser tabs, remote internet.

### Browser performance (single pass, 1366×768)
Measured in this environment; see `docs/PERFORMANCE_REPORT_2.1.0.md` for details and caveats:
- Landing load 1479 ms; `game.html` load 2977 ms, classic start 1505 ms; `strategy.html` load 2756 ms; Classic heap about 25 MB after start; GS heap about 14 MB in 3D game.
- GS 3D animation in the software-rendered VM: 13 rAF frames in 1063 ms (~12 fps). Hardware GPU performance was not measured.

## 3. Localization and accessibility

- `langcheck`: German and Polish each 4,197 keys, 4,197 translated, 0 missing, 0 placeholder mismatches; English dynamic keys 304, 0 missing. 46 extra keys in de/pl are unused legacy entries and are allowed.
- Browser language switches: Classic DE/PL menu and GS DE settings text displayed correctly; English restored.
- Gift buttons received distinct `aria-label` values with resource names; no new translation keys were needed.
- Not verified: native-speaker translation quality review, every translated string at every screen size, full keyboard-only navigation, screen-reader/VoiceOver/NVDA pass, color contrast audit, and reduced-motion/accessibility preferences. Some long German/Polish labels were checked in browser panels (e.g. German GS topbar at 432 px with no overflow), but not all 4,197 strings were rendered in the browser.

## 4. Tests or areas not covered / skipped / manual-only

- **Not supported:** Grand Strategy multiplayer; host migration; mid-match reconnect/resync; ready flags; AI takeover for dropped players; multiplayer save/load; real remote internet/NAT/TURN.
- **Not run:** Classic 57-match `balance.mjs` study; full 15/30/50-year GS balance matrix was run once (13 jobs) before the final label-only title change.
- **Not verified in real browser:** online WebSocket lobby through the UI (verified in Node against the real relay), 3+ browser tabs, Firefox/Safari/Edge, physical touch hardware, physical GPU WebGL performance, actual audio output (no audible check), editor save/load and full campaign playthrough by browser (menu entries and editor entry/exit were checked; campaign chapter start not played to completion in browser, covered by tests), Classic main-menu Continue button with existing saves (load was verified from the in-game/save menu), every campaign/scenario in the browser.
- **Not measured:** long-duration browser heap growth/leaks, frame-time histograms, GC pauses, network packet captures, CPU profiles.
- **Known limitations:** full snapshots are ~119 KB average for 4 players; `localStorage` can fill with several GS saves; `tools/server.mjs` is a simple dependency-free relay without TLS/NAT traversal; GitHub Pages cannot host online rooms; host migration/reconnect not implemented.

## 5. Release quality gate assessment

| Gate | Assessment |
|---|---|
| All existing automated tests pass | **Pass** — simtest, gstest, modtest, langcheck, balance matrix, plus new savetest, multiplayer-test, stresstest, node --check. |
| New regression tests pass | **Pass** — included in simtest/gstest/savetest/multiplayer-test/stresstest. |
| No known critical bugs remain | **Pass within tested scope** — all confirmed critical/high defects in the audit are fixed and covered; remaining limits are unsupported features listed above, not hidden failures. |
| No known major save corruption issue remains | **Pass within tested scope** — corrupt slots handled, migrations fixed, backups protected, `ec_*` isolated; storage quota limits documented. |
| Both game modes tested | **Pass** — automated suites plus real browser sessions for Classic and Grand Strategy. |
| Multiplayer tested to architecture extent | **Pass** — 111 checks over real Net/Game/relay and BroadcastChannel; two-tab real browser match; limits documented. |
| Desync tests done | **Pass** — host/client digest verify, tampered snapshot rejection, structured desync report, recovery; browser sync check observed matching state. |
| Localization checks pass | **Pass** — langcheck 0 missing, 0 placeholder mismatches; human translation review not done. |
| Performance documented | **Pass** — `docs/PERFORMANCE_REPORT_2.1.0.md` records measurements and unmeasured areas. |
| Browser testing limits stated | **Pass** — Chromium-only, software WebGL, touch emulation, no physical device/GPU/remote network testing. |

This is a tested 2.1.0 release within the environment and scope above, not a claim that the software is free of every possible defect.

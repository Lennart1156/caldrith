# Caldrith: The Ages of Civilization — developer handoff

Caldrith: The Ages of Civilization is a browser strategy game written in plain JavaScript modules (Canvas 2D, WebGL2, Web Audio). No packages, no build step. Made by Lennart1156 and Freebuff 🤞. **Current version: 1.4.0** (Grand Strategy save schema 2).

- Repository: <https://github.com/Lennart1156/caldrith>
- Project page: <https://lennart1156.github.io/caldrith/>
- Classic RTS: <https://lennart1156.github.io/caldrith/game.html>
- Grand Strategy: `strategy.html` (one unified 2D/3D world map; `?mode=3d` is accepted only for old links)

## Run it

```
node tools/server.mjs 3000      # http://localhost:3000  (landing page; /game.html or /strategy.html)
node tools/simtest.mjs          # Classic RTS headless checks (ALL CHECKS PASSED, exit 0)
node tools/gstest.mjs           # Grand Strategy headless checks, 223 passed / 0 failed
node tools/modtest.mjs          # modding layer checks, 244 passed / 0 failed
node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md --verify  # Classic RTS 57-match study
node tools/langcheck.mjs        # German and Polish dictionaries: 2,311 keys each, 0 missing (--emit rebuilds tools/langkeys.json)
```

## Repository layout

- `index.html`, `landing.css`, `assets/site/` — project landing page (GitHub Pages home).
- `assets/brand/` — Caldrith emblem and favicon.
- `game.html` — Classic RTS shell (unchanged rules and saves). Its main menu now has two entries: **Classic RTS** and **Grand Strategy**.
- `strategy.html`, `strategy.css` — Grand Strategy shell with the unified 2D/3D world map and HUD.
- `src/grandstrategy/` — Grand Strategy data, world map, state, economy, politics, diplomacy, military, AI, commands, simulation, saves, modding and UI.
- `src/renderer3d/` — unified WebGL2 world renderer: blended camera, shaders, terrain, water, rivers, shadows, province layers, picking.
- `tools/` — static server + WebSocket relay, simulation tests (`simtest.mjs`, `gstest.mjs`, `modtest.mjs`), balance study, language check, icon generator.
- `BALANCE_REPORT.md` — latest Classic RTS 57-match balance report.
- `shots/` — local screenshots and test captures. **Not in git** (see `.gitignore`).

## What is built (1.4.0)

- **Classic RTS (unchanged):** 12 map types and 4 sizes including hand-drawn Europe and Europe — Nations, 8 civilizations with unique unit/technology, 31 unit types, 4 ages, 40 technologies, 4 victory paths, 6 campaign chapters, scenario editor, skirmish against up to 7 AI rulers, multiplayer over BroadcastChannel or local WebSocket rooms, 155 generated SVG icons, 3 languages.
- **Grand Strategy world:** 96 provinces, 8 realms (12 provinces each; all 64 earlier provinces and capitals kept), 23 map modes, 11 scenarios, Observer Mode.
- **Unified 2D/3D map:** one camera and one state. The far top-down view is a 2D political map; tilting and zooming blends orthographic projection, perspective projection and relief height into a 3D world with rivers/lakes, roads, markers, animated armies, clouds, day/season lighting and sun shadow maps. Hysteresis (enter `dist ≤ 2.05 && pitch ≤ 1.24`, exit `dist ≥ 2.75 || pitch ≥ 1.40`), configurable limits, smooth preset interpolation, LOD, label collision, historical-year terrain rebuilds and working province picking in both views. WebGL2 fallback: **Continue with 2D map** / **Retry 3D view**; camera saved in `settings.camera`. See `WORLD_MAP_STATUS.md`.
- **Simulation systems:** 8 estates (nobility, clergy, merchants, guilds, peasantry, military, burghers, officials), rulers with alignment, lineage chronicle, regency and succession disputes; 4 military doctrines, army equipment/experience, general progression, frontline assignment; defensive pacts, federations, rivalries, broken-treaty memories, world tension, vassal liberty desire and independence wars; province living standard, unemployment, literacy, industry and climate; population growth and migration tied to those values; research catch-up bonus (`techLag`, up to +15%); 30 technologies, 37 focuses, 13 decisions, 17 events, 14 buildings, 7 army templates, 8 governments, 12 law categories; yearly statistics and historical map snapshots.
- **AI:** 8 independent realms, 12 personality profiles (including new `technological` and `stability`), long-term goals kept for two years, doctrine selection, automatic frontline creation and defence, goal-aware construction/research/war decisions, no free resources.
- **Modding:** validated JSON mod packs (`caldrith-gs-mod/1`) with transactional apply/rollback. Runtime add/replace for techs, focuses, events, decisions, buildings, templates and map modes; boot sections for terrains, governments, estates, laws and victories. Load/remove in Settings; packs persist in `localStorage.gs_mods` and reload at startup via `loadBootMods()`. See `MODDING.md`.
- **Saves:** `gs_save_1..6`, `gs_save_auto`, `gs_save_quick`, settings `gs_settings`; schema 2 with migration from schema 0/1 (adds baseline map history on old saves), camera/map-mode/history persistence, corrupt-save reporting; Classic RTS `ec_*` keys untouched.
- **Localisation:** English, Deutsch, Polski — 2,311 keys per language, 0 missing, 0 extra, 0 placeholder mismatches.

## Verified checks (1.4.0 pass)

- `node tools/gstest.mjs`: **223 passed, 0 failed**, exit 0.
- `node tools/modtest.mjs`: **244 passed, 0 failed**, exit 0.
- `node tools/langcheck.mjs`: DE 2,311/2,311, PL 2,311/2,311, 0 missing, 0 extra, 0 placeholder mismatches, PASS.
- `node tools/simtest.mjs`: **ALL CHECKS PASSED**, exit 0.
- `node --check` on every `src/**/*.js` and `tools/*.mjs`: no syntax failures.
- Classic `node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md --verify`: a 57-match study was run for 1.4.0 and `BALANCE_REPORT.md` was rewritten with determinism PASS; the captured log tail does not show the final verify pass/fail marker, so treat full verify status as not confirmed in the log.
- Browser preview (Cloud Chromium via the chat preview hostname, narrow viewport about 386 px): 96 provinces, no console errors; all 20 panels rendered; new Military/Court/Diplomacy/Population/History/Decisions content present; **3D** switch reached `viewMode 3d`, blend 1, perspective, WebGL active and rendered the 3D world; **2D** returned blend toward 0; historical map year 1066 updated the legend and live map reset to `null`; DE/PL strings rendered in panels; mod pack loaded through Settings, appeared in Research, survived reload, and was removed cleanly.

## Honest remaining limits

- The last browser pass had a narrow preview viewport (~386 px). Wide-desktop layouts after the 1.4.0 UI changes were not re-inspected by eye, and real mobile/touch hardware was not tested.
- No benchmark of rendering or simulation performance on low-end GPUs or devices in this pass.
- Grand Strategy balance for 96 provinces is covered by unit tests and long AI simulations but not by a multi-seed all-country balance matrix.
- Victory text in `GS_VICTORIES` and `checkVictory` thresholds still need alignment (open item from 1.3.0).
- DE/PL coverage is machine-checked, not professionally proofread.
- Legacy `strategy.html?mode=3d` is compatibility only; it no longer selects a separate mode.

## Grand Strategy documents

- `GRAND_STRATEGY_DESIGN.md`, `GRAND_STRATEGY_ARCHITECTURE.md`, `GRAND_STRATEGY_BALANCE.md`, `AI_DESIGN.md`, `WORLD_MAP_STATUS.md`, `MODDING.md`.
- `DEVELOPMENT_CHECKLIST.md` section 16 lists Grand Strategy status, tests and open items.

## Publishing rule

After every change: commit and push to `main`. GitHub Pages builds from the root of `main` (`.nojekyll` disables Jekyll), so the live site and README update with the push. Online multiplayer rooms need the local Node server; the static Pages site runs single player, campaign, editor and local two-tab games.

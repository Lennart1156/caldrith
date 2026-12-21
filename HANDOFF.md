# Caldrith: The Ages of Civilization — developer handoff

Caldrith: The Ages of Civilization is a browser strategy game written in plain JavaScript modules (Canvas 2D, WebGL2, Web Audio). No packages, no build step. Made by Lennart1156 and Freebuff 🤞. **Current version: 1.6.0** (deep gameplay, world simulation and AI overhaul; Grand Strategy save schema 2).

- Repository: <https://github.com/Lennart1156/caldrith>
- Project page: <https://lennart1156.github.io/caldrith/>
- Classic RTS: <https://lennart1156.github.io/caldrith/game.html>
- Grand Strategy: `strategy.html` (one unified 2D/3D world map; `?mode=3d` is accepted only for old links)

## Run it

```
node tools/server.mjs 3000      # http://localhost:3000  (landing page; /game.html or /strategy.html)
node tools/simtest.mjs          # Classic RTS headless checks (ALL CHECKS PASSED, exit 0)
node tools/gstest.mjs           # Grand Strategy headless checks, 282 passed / 0 failed
node tools/modtest.mjs          # modding layer checks, 244 passed / 0 failed
node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md --verify  # Classic RTS 57-match study
node tools/langcheck.mjs        # German and Polish dictionaries: 2,388 keys each, 0 missing (--emit rebuilds tools/langkeys.json)
```

## Repository layout

- `index.html`, `landing.css`, `assets/site/` — project landing page (GitHub Pages home).
- `assets/brand/` — Caldrith emblem and favicon.
- `game.html` — Classic RTS shell (unchanged rules and saves). Its main menu now has two entries: **Classic RTS** and **Grand Strategy**.
- `strategy.html`, `strategy.css` — Grand Strategy shell with the unified 2D/3D world map and HUD.
- `src/grandstrategy/` — Grand Strategy data, world map, state, economy, politics, diplomacy, military, AI, commands, simulation, saves, modding and UI.
- `src/renderer3d/` — unified WebGL2 world renderer: blended camera, shaders, terrain, water, rivers, shadows, province layers, picking.
- `assets/fonts/`, `assets/art/`, `assets/heraldry/`, `assets/ui/` — self-hosted fonts (SIL OFL, `OFL.txt`), title/portrait/event artwork, eight realm coats of arms and the 61-icon Grand Strategy line set.
- `tools/` — static server + WebSocket relay, simulation tests (`simtest.mjs`, `gstest.mjs`, `modtest.mjs`), balance study, language check, icon generators (`makeicons.mjs`, `makeuiicons.mjs`, `makeheraldry.mjs`).
- `BALANCE_REPORT.md` — latest Classic RTS 57-match balance report.
- `shots/` — local screenshots and test captures. **Not in git** (see `.gitignore`).

## What is built (1.6.0)

- **Deep simulation and intelligence (1.6.0):** new `objectives.js` gives every realm three national objectives (personality goal, prosperity/development and dynasty) with real progress, rewards, history and an achievement. National budgets for army, works and court (levels 0–2) change upkeep, build speed, research, prestige, administration, drill recovery and equipment in monthly and daily processing. An economic cycle (boom, stable, recession, depression) is computed from real output, devastation, war exhaustion and debt and changes tax/trade income, population growth and unrest; war exhaustion cuts income and manpower recovery, and roads/bridges shorten march times. Diplomatic reputation and favors (gifts, honored defensive calls, treaties) affect treaty evaluation and AI caution. Peaceful province purchases and two diplomatic pressure actions (end third-party rivalry, force open market) are real validated commands with UI. Four technologies add Energy and Communication branches (watermills, royal post, printing workshops, banking houses). Five events react to recession, booms, infrastructure strain, border tension and high world tension. AI adds `militaristic` (14 profiles with risk tolerance and descriptions), assesses war side strength including allies/guarantors/overlord, borders, economy, exhaustion, favors and reputation; it sets budgets by situation, prioritises recovery when weak, still raises a token garrison when unarmed and can buy border provinces. Victory conditions now match `GS_VICTORIES` (tested for all eight).
- **Visual overhaul (1.5.0):** both modes share one historical design system: charcoal and umber chrome, parchment dossier panels, antique brass rules, muted heraldic colours and tabular numerals. Classic RTS main menu, credits, setup, pause, HUD, panels and editor use the new `style.css`; Grand Strategy start screen, top bar, navigation, all 20 panels, province inspector, event dialogs, save/settings/help modals and HUD use the rewritten `strategy.css`. New title backdrops, eight ruler portraits, four event illustrations and eight coats of arms are local assets; Cormorant Garamond, Cinzel and Barlow Semi Condensed are self-hosted. The 3D renderer got raised relief, natural terrain blending, snow, warm/cool lighting, 9-tap shadows, calmer water, softer fog and clouds, blended line work and cartographic labels; routes are quiet dashed ink lines. `listSaves()` now reports timestamps so **Continue** resumes the newest save.
- **Classic RTS (unchanged rules):** 12 map types and 4 sizes including hand-drawn Europe and Europe — Nations, 8 civilizations with unique unit/technology, 31 unit types, 4 ages, 40 technologies, 4 victory paths, 6 campaign chapters, scenario editor, skirmish against up to 7 AI rulers, multiplayer over BroadcastChannel or local WebSocket rooms, 155 generated SVG icons, 3 languages.
- **Grand Strategy world:** 96 provinces, 8 realms (12 provinces each; all 64 earlier provinces and capitals kept), 23 map modes, 11 scenarios, Observer Mode.
- **Unified 2D/3D map:** one camera and one state. The far top-down view is a 2D political map; tilting and zooming blends orthographic projection, perspective projection and relief height into a 3D world with rivers/lakes, roads, markers, animated armies, clouds, day/season lighting and sun shadow maps. Hysteresis (enter `dist ≤ 2.05 && pitch ≤ 1.24`, exit `dist ≥ 2.75 || pitch ≥ 1.40`), configurable limits, smooth preset interpolation, LOD, label collision, historical-year terrain rebuilds and working province picking in both views. WebGL2 fallback: **Continue with 2D map** / **Retry 3D view**; camera saved in `settings.camera`. See `WORLD_MAP_STATUS.md`.
- **Simulation systems:** 8 estates (nobility, clergy, merchants, guilds, peasantry, military, burghers, officials), rulers with alignment, lineage chronicle, regency and succession disputes; 4 military doctrines, army equipment/experience, general progression, frontline assignment; defensive pacts, federations, rivalries, broken-treaty memories, world tension, vassal liberty desire and independence wars; province living standard, unemployment, literacy, industry and climate; population growth and migration tied to those values; research catch-up bonus (`techLag`, up to +15%); budgets, economic cycles, national objectives, diplomatic reputation and favors, province purchases, diplomatic pressure; 34 technologies, 37 focuses, 13 decisions, 22 events, 14 buildings, 7 army templates, 8 governments, 12 law categories; yearly statistics and historical map snapshots.
- **AI:** 8 independent realms, 14 personality profiles (including `militaristic`, `technological` and `stability`) with risk tolerance and descriptions, long-term goals kept for two years plus economic recovery goals, doctrine selection, automatic frontline creation and defence, threat-assessed war declarations, situation-based budgets, goal-aware construction/research/war decisions, no free resources.
- **Modding:** validated JSON mod packs (`caldrith-gs-mod/1`) with transactional apply/rollback. Runtime add/replace for techs, focuses, events, decisions, buildings, templates and map modes; boot sections for terrains, governments, estates, laws and victories. Load/remove in Settings; packs persist in `localStorage.gs_mods` and reload at startup via `loadBootMods()`. See `MODDING.md`.
- **Saves:** `gs_save_1..6`, `gs_save_auto`, `gs_save_quick`, settings `gs_settings`; schema 2 with migration from schema 0/1 (adds baseline map history on old saves), camera/map-mode/history persistence, corrupt-save reporting; Classic RTS `ec_*` keys untouched.
- **Localisation:** English, Deutsch, Polski — 2,388 keys per language, 0 missing, 0 placeholder mismatches (38 unused/dynamic keys are listed by the checker).

## Verified checks (1.6.0 pass; earlier browser notes retained from 1.5.0)

- `node tools/gstest.mjs`: **282 passed, 0 failed**, exit 0 (includes camera pan/orbit drag direction checks).
- `node tools/modtest.mjs`: **244 passed, 0 failed**, exit 0.
- `node tools/langcheck.mjs`: DE 2,388/2,388, PL 2,388/2,388, 0 missing, 0 placeholder mismatches, PASS.
- `node tools/simtest.mjs`: **ALL CHECKS PASSED**, exit 0.
- `node --check` on the changed JS modules: no syntax failures.
- Screenshot refresh: fresh JPEGs for Classic RTS (main menu, setup, map picker, fog of war, Town Center, touch layout, Europe — Nations) and new Grand Strategy shots (2D overview, 3D world view, narrow layout) saved in `assets/site/`; README and landing page embed them. Landing links now point to `Lennart1156/caldrith`.
- Browser preview, 1.6.0 (Cloud Chromium at 1440×900, preview hostname): auto-started Iberia 1066, confirmed state `gameVersion` 1.6.0 and three national objectives with live progress on Overview; Economy showed the `Stable` cycle card and budget priorities; clicking **High** for army changed the state budget to `army: 2` and the panel still rendered; Diplomacy showed diplomatic reputation, favors and the expanded **Territorial offer and pressure** details with 12 purchasable French provinces, **Offer to buy** and **Press to open market** buttons. No page or console errors (only four WebGL `ReadPixels` performance warnings). 3D/2D camera buttons were not re-clicked in this pass; unchanged camera behaviour is covered by `gstest`.
- Browser preview (1.5.0, Cloud Chromium, 1440×900 unless noted, no console or page errors):
  - Classic RTS: main menu, credits, skirmish setup, campaign, multiplayer, tech tree, civilizations, statistics, settings, load screen, live match HUD, pause menu; no horizontal overflow at 1440×900; main menu and HUD also checked at 390×844.
  - Grand Strategy: start screen, auto-started game, all 20 panels rendered, 2D and 3D views, event dialog, save/load, settings and encyclopedia modals; panel overflow scan clean after adding a scroll wrapper to the population table; top bar checked at 1440×900 and 1024×768; start screen checked at 390×844 with no horizontal overflow.
  - 3D view: WebGL2 shaders compiled, terrain relief, snow, soft clouds/fog, blended borders/rivers/roads/trade routes and non-overlapping country labels visible in screenshots.
- Not re-run in this pass: `tools/balance.mjs` (Classic balance is unchanged in rules; last full run belongs to 1.4.0).

## Honest remaining limits

- Browser checks used the Cloud Chromium preview. Real touch hardware, low-end GPUs, Firefox and Safari were not tested.
- No frame-rate benchmark was recorded; the in-game debug overlay showed about 8 fps during the headless 3D preview capture, so 3D performance on slow software renderers remains unmeasured on real hardware.
- The 2D/3D map is still built from the 160×100 terrain raster, so coastlines look steeper and more stepped than a hand-drawn map.
- Not every legacy panel state (all diplomacy sub-tabs, every event, late-game war screens, observer mode, full classic editor canvas) was inspected by eye in this pass.
- Grand Strategy balance for 96 provinces is covered by unit tests and long AI simulations but not by a multi-seed all-country balance matrix.
- Grand Strategy balance for 96 provinces is covered by unit tests and long AI simulations but not by a multi-seed all-country balance matrix.
- Diplomatic pressure has two actions (end rivalry, open market); forced military access, coalition threats and AI-to-player land offers do not exist yet. Outstanding favors are a simple 0–60 score rather than itemised obligations.
- `militaristic` exists as a complete AI profile and matches doctrine/law/ruler logic, but no starting country uses it by default.
- The economic cycle has no separate inflation, interest-rate or central-bank model; interest is still a fixed monthly debt charge reduced by Banking Houses.
- DE/PL coverage is machine-checked, not professionally proofread.
- Legacy `strategy.html?mode=3d` is compatibility only; it no longer selects a separate mode.

## Grand Strategy documents

- `GRAND_STRATEGY_DESIGN.md`, `GRAND_STRATEGY_ARCHITECTURE.md`, `GRAND_STRATEGY_BALANCE.md`, `AI_DESIGN.md`, `WORLD_MAP_STATUS.md`, `MODDING.md`.
- `DEVELOPMENT_CHECKLIST.md` section 16 lists Grand Strategy status, tests and open items.

## Publishing rule

After every change: commit and push to `main`. GitHub Pages builds from the root of `main` (`.nojekyll` disables Jekyll), so the live site and README update with the push. Online multiplayer rooms need the local Node server; the static Pages site runs single player, campaign, editor and local two-tab games.

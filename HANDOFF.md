# Caldrith: The Ages of Civilization — developer handoff

Caldrith: The Ages of Civilization is a browser strategy game written in
plain JavaScript modules (Canvas 2D, WebGL2, Web Audio). No packages, no build step.
Made by Lennart1156 and Freebuff 🤞.

- Repository: <https://github.com/Lennart1156/caldrith>
- Project page: <https://lennart1156.github.io/caldrith/>
- Classic RTS: <https://lennart1156.github.io/caldrith/game.html>
- Grand Strategy: `strategy.html` (`?mode=3d` for the 3D Beta)

## Run it

```
node tools/server.mjs 3000      # http://localhost:3000  (landing page; /game.html or /strategy.html)
node tools/simtest.mjs          # Classic RTS headless checks, 245 checks
node tools/gstest.mjs           # Grand Strategy headless checks, 152 checks (~60–75 s)
node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md --verify  # Classic RTS civilization balance study
node tools/langcheck.mjs        # German and Polish dictionaries, both modes (--emit rebuilds tools/langkeys.json)
```

## Repository layout

- `index.html`, `landing.css`, `assets/site/` — project landing page (GitHub Pages home).
- `assets/brand/` — Caldrith emblem (`caldrith-mark.svg`) and favicon (`favicon.svg`).
- `game.html` — the Classic RTS shell (unchanged rules and saves).
- `strategy.html`, `strategy.css` — the Grand Strategy shell: 2D political map and 3D Beta stage.
- `src/` — Classic RTS simulation, AI, renderer, terrain, UI, input, audio, language, network.
- `src/grandstrategy/` — Grand Strategy data, world map, state, economy, politics, diplomacy, military, AI, commands, simulation, saves and 2D UI.
- `src/renderer3d/` — WebGL2 3D Beta renderer: camera, shaders, terrain mesh, province layers, picking.
- `tools/` — static server + WebSocket relay, simulation tests (`simtest.mjs`, `gstest.mjs`), balance study (`balance.mjs`), language check, icon generator.
- `BALANCE_REPORT.md` — latest 57-match civilization balance report (win rates, unique units, economy, technologies, ages, adjustments).
- `shots/` — local screenshots and test captures. **Not in git** (see `.gitignore`).

## What is built

- 12 map types and 4 sizes, including a hand-drawn Europe and **Europe — Nations**
  (eight bordered kingdoms, peace at the start, AI declares war on its own).
- 8 civilizations (unique unit + unique technology each), 31 unit types,
  4 ages, 40 technologies, 4 victory paths, 6 campaign chapters, scenario
  editor, skirmish against up to 7 AI rulers (4 difficulties, 5 personalities).
- Hand-painted-style world art, all Canvas 2D vector drawing: layered terrain
  (smooth warped coastlines, relief shading, no tile grid), detailed buildings
  (`src/buildingart.js`) and unit, ship and siege sprites (`src/unitart.js`),
  tiered trees, a soft realm wash and rim instead of tile-step border lines.
  Unit animation runs on real frame time (`Renderer._updateAnim` +
  the `anim` argument of `drawUnitArt`): walk, gallop, oars, wake and
  wheel spin only while a unit moves, attacks play a short pulse, idle
  units only breathe; animation speed is the same at every game speed.
- No third-party assets: all 155 interface icons are drawn by
  `tools/makeicons.mjs`, and the interface uses system serif fonts only
  (Palatino/Georgia stacks, no font files). Credits: `CREDITS.md`.
- Roads between completed buildings (+15 % speed on own roads) drive the pathfinder too: A* costs use terrain, unit-class modifiers and own-road speed bonuses, with cached cost grids, road/border replanning and route hysteresis. Territory overlay, city banners, animated details, navy/parchment/gold interface.
- AI naval invasions (`src/ainaval.js`): the AI builds docks, loads transports (capacity 10), sails with escorts, picks landing beaches, unloads, regroups and attacks the far settlement; fog limits its knowledge; personalities and difficulties change fleet size, escorts and timing. Tested on seeded Islands and Archipelago AI-vs-AI matches that end in conquest by sea.
- Rally points on all six production buildings (Town Center, Barracks, Archery Range, Stable, Siege Workshop, Dock): move, gather, guard a building, defend a location or join an army; new units follow the rally order, unreachable destinations warn and fall back to the nearest reachable spot, markers and a rally panel show the state. Armies (`Form Army`, Armies column) gather soldiers; rally points and armies sync in multiplayer snapshots and save files.
- Civilization balance system: per-player statistics for all eight civilizations, bonuses and starting resources active from match start, fixed trade route gold income, a deterministic 57-match study (`tools/balance.mjs`) and `BALANCE_REPORT.md`.
- Multiplayer over BroadcastChannel (tabs) or WebSocket rooms in `tools/server.mjs`.
- **Grand Strategy** (version 1.3.0): menu entries Classic RTS / Grand Strategy – 2D / Grand Strategy – 3D BETA; 64 provinces in 8 realms; 9 resources, 12 buildings, 24 technologies, 8 governments, 6 estates, 12 laws, 25 focuses, 10 decisions, 12 events; 20 realm panels; 21 map modes; diplomacy, peace conferences, armies, navies, sea crossings and occupation; AI for all 8 realms; separate `gs_save_*` saves shared between 2D and 3D; 11 scenarios; Observer Mode.
- **3D Beta** (`src/renderer3d/`): real WebGL2 terrain mesh, animated water shader, borders, markers, routes, label overlay, orbit/pan/zoom camera and GPU picking over the same state, with a safe 2D fallback when WebGL2 is missing.
- English, Deutsch, Polski (2,100 keys each, `langcheck` passes).
- Landing page, README, MIT licence, credits.

## Grand Strategy documents

- `GRAND_STRATEGY_DESIGN.md`, `GRAND_STRATEGY_ARCHITECTURE.md`, `GRAND_STRATEGY_BALANCE.md`, `AI_DESIGN.md`, `3D_BETA_STATUS.md`.
- `DEVELOPMENT_CHECKLIST.md` section 16 lists Grand Strategy status and open items.

## Open items

See `DEVELOPMENT_CHECKLIST.md` section 14 (Classic RTS follow-ups) and section 16
(Grand Strategy: grow the world from 64 toward 120 provinces, optional 3D shadows and
richer terrain art, more balancing seeds, further UI polish, additional localisation
proofreading). Current version: 1.3.0.

## Publishing rule

After every change: commit and push to `main`. GitHub Pages builds from the
root of `main` (`.nojekyll` disables Jekyll), so the live site and the README
update with the push. Online multiplayer rooms need the local Node server; the
static Pages site runs single player, campaign, editor and local two-tab games.

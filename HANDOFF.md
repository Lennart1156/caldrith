# Caldrith: The Ages of Civilization — developer handoff

Caldrith: The Ages of Civilization is a browser real-time strategy game written in
plain JavaScript modules (Canvas 2D, Web Audio). No packages, no build step.
Made by Lennart1156 and Freebuff 🤞.

- Repository: <https://github.com/Lennart1156/ember-crown>
- Project page: <https://lennart1156.github.io/ember-crown/>
- Play: <https://lennart1156.github.io/ember-crown/game.html>

## Run it

```
node tools/server.mjs 3000      # http://localhost:3000  (landing page; press Play or open /game.html)
node tools/simtest.mjs          # headless checks, about two to three minutes, 245 checks
node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md --verify  # full civilization balance study
node tools/langcheck.mjs        # German and Polish dictionaries (--emit rebuilds tools/langkeys.json)
```

## Repository layout

- `index.html`, `landing.css`, `assets/site/` — project landing page (GitHub Pages home).
- `assets/brand/` — Caldrith emblem (`caldrith-mark.svg`) and favicon (`favicon.svg`).
- `game.html` — the game shell. It uses `style.css`, `src/` and `assets/` relative to the root.
- `src/` — simulation, AI, renderer, terrain, UI, input, audio, language, network.
- `tools/` — static server + WebSocket relay, simulation tests, balance study (`balance.mjs`), language check, icon generator.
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
- English, Deutsch, Polski (939 keys each, `langcheck` passes).
- Landing page, README, MIT licence, credits.

## Open items

See `DEVELOPMENT_CHECKLIST.md` section 14 (balance follow-up, campaign re-check,
online match end-to-end, phone check, proofreading, army follow-up ideas,
and the ranked ideas list). Current version: 1.2.0.

## Publishing rule

After every change: commit and push to `main`. GitHub Pages builds from the
root of `main` (`.nojekyll` disables Jekyll), so the live site and the README
update with the push. Online multiplayer rooms need the local Node server; the
static Pages site runs single player, campaign, editor and local two-tab games.

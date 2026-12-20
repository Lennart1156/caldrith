<div align="center">

<img src="assets/site/hero.jpg" alt="Caldrith gameplay: a coastal town with a Town Center, windmill, farms, dirt roads and villagers" width="100%">

# Caldrith: The Ages of Civilization

**A free strategy game that runs in your browser.**
Play the classic real-time strategy game, or govern a living medieval world in **Grand Strategy** (2D political map and 3D Beta view).

Made by **Lennart1156** and **Freebuff** 🤞

[![Play in browser](https://img.shields.io/badge/Play_in_browser-lennart1156.github.io-e8b84a?style=for-the-badge&logo=googlechrome&logoColor=white)](https://lennart1156.github.io/caldrith/game.html)
[![Project page](https://img.shields.io/badge/Project_page-Caldrith-2f7ee6?style=for-the-badge&logo=githubpages&logoColor=white)](https://lennart1156.github.io/caldrith/)
[![License MIT](https://img.shields.io/badge/License-MIT-3fa34d?style=for-the-badge)](LICENSE)
[![No dependencies](https://img.shields.io/badge/Dependencies-none-9a4fd0?style=for-the-badge)](package.json)
[![Languages](https://img.shields.io/badge/Languages-EN_%C2%B7_DE_%C2%B7_PL-d8579b?style=for-the-badge)](#languages)

[Play now](https://lennart1156.github.io/caldrith/game.html) · [Project page](https://lennart1156.github.io/caldrith/) · [Features](#features) · [Screenshots](#screenshots) · [How to play](#how-to-play) · [Run it locally](#run-it-locally)

</div>

---

## What is Caldrith?

Caldrith is the world of ancient kingdoms, rising civilizations and contested crowns. **Caldrith: The Ages of Civilization** is a complete real-time strategy game in the spirit of the classic age-of-empires style games, written from scratch in plain JavaScript. It runs on Canvas 2D with Web Audio sound, uses **no frameworks, no packages and no build step**, and works on desktop and touch screens.

- **12 map types** and four sizes (64, 88, 112 and 144 tiles), including a hand-drawn map of Europe and **Europe — Nations** with eight bordered kingdoms.
- **8 civilizations**, each with its own bonuses, city names, unique technology and unique unit.
- **31 unit types** — villagers, scouts, infantry, archers, cavalry, siege engines, ships, trade carts and eight unique champions.
- **Rally points and armies** — every production building (Town Center, Barracks, Archery Range, Stable, Siege Workshop, Dock) sends new units to its own rally point: move, gather, guard a building, defend a location or join an army. New villagers gather automatically, new ships sail to naval destinations, unreachable destinations warn and fall back to the nearest reachable spot; rally points and armies save and load and sync in multiplayer.
- **Hand-painted look, drawn in code** — every building, unit, ship and landscape is drawn procedurally on Canvas 2D (no image files): textured terrain with soft, organic coastlines, detailed buildings with tiled roofs and team colours, readable unit sprites and soft realm borders.
- **4 ages** and **40 technologies** across economy, military, defence and civilization.
- **4 victory paths**: conquest, wonder, relics and economic.
- **6 campaign chapters**, a **scenario editor**, skirmish against up to seven AI rulers (4 difficulties, 5 personalities), and multiplayer for up to 8 players.
- **3 languages**: English, Deutsch and Polski, switchable at any time.

## Screenshots

| | |
|---|---|
| ![Europe — Nations](assets/site/nations.jpg) **Europe — Nations.** Eight kingdoms, closed borders until war, realm names on the map. | ![Main menu](assets/site/menu.jpg) **Main menu.** Single player, campaign, skirmish, editor, tech tree and multiplayer. |
| ![Skirmish setup](assets/site/setup.jpg) **Skirmish setup.** Map, size, resources, starting age, victory rules, rivals and difficulty. | ![Map picker](assets/site/picker.jpg) **Map picker.** All twelve map types as a card grid that works with touch. |
| ![Fog of war](assets/site/realm.jpg) **Fog of war.** A new realm at the first light, with its Town Center banner. | ![Touch controls](assets/site/touch.jpg) **Touch controls.** A compact HUD, touch buttons and one-tap commands. |

## Features

### Economy and building
- Four resources: food, wood, gold and stone; trees, berries, gold veins, stone outcrops, fish shoals, deer, boar and wolves.
- Villagers gather, carry and drop off at the right building; farms wear out and are rebuilt.
- 21 buildings: Town Center, houses, storehouses, mills, lumber and mining camps, markets, farms, docks, barracks, archery ranges, stables, siege workshops, blacksmiths, castles, watchtowers, fortified towers, palisades, stone walls, gates and a Wonder.
- Market with dynamic prices, trade carts and trade ships on trade routes.
- **Roads** grow automatically between your completed buildings; your land units walk 15 % faster on them, and the pathfinder weighs terrain, unit class and your own roads so routes follow the fastest simulated travel time.
- Population limit from houses, idle-villager button, automatic worker assignment.

### Military
- Counters that matter: spearmen beat cavalry, archers punish infantry, cavalry hunts archers and siege, rams and trebuchets break walls.
- Stances (aggressive, guard, hold), formations, attack-move, patrol, waypoints and control groups.
- Naval play: fishing boats, transport ships, warships, advanced warships and a unique ship for Thalassara.
- Relics, Wonders and defensive towers with research upgrades.

### Ages and research
- Four ages: Early Settlement, Developing Civilization, Advanced Civilization and Imperial Civilization.
- 40 technologies, researched at the building that fits them. Every civilization adds a unique technology.

### AI opponents
- Four difficulties (Easy, Normal, Hard, Expert) and five personalities (Balanced, Defensive, Aggressive, Economic, Expansionist).
- The AI runs a real economy, scouts only what it has explored, remembers enemy buildings, saves for ages, trades at the market, defends its home, rebuilds its Town Center and expands to new sites.
- Diplomacy: the AI makes peace when outmatched, renews truces, forms alliances and — on Europe — Nations — declares war on its own when it wants more land.

### Maps
Continental, Islands, Archipelago, Desert, Forest, Plains, Mountains, Rivers, Lakes, Mixed, Europe and **Europe — Nations**.

- Land maps guarantee that every start is connected by land; water maps give every player a private island with wood, gold, stone and fish.
- Europe is hand-drawn from longitude and latitude shapes: Iberia, the British Isles, Italy, Scandinavia, the Balkans, Anatolia and the mountain ridges (Alps, Pyrenees, Carpathians, Caucasus and more).
- **Europe — Nations** divides the continent into eight realms — Iberia, Francia, Britannia, Germania, Italia, Byzantium, Scandinavia and Rus. Realms start at peace, borders are closed to armies while at peace, and the AI declares war by itself. North Africa and Iceland stay neutral.

### Modes
- **Skirmish / Single player** with full match configuration.
- **Campaign**: six chapters with objectives, triggers, advisors and saved progress.
- **Scenario editor**: place terrain, units, buildings, resources, start positions and objectives; save, load and play custom scenarios.
- **Multiplayer**: local tabs via BroadcastChannel or online rooms through the bundled WebSocket relay (`tools/server.mjs`). Host-authoritative snapshots, lobby with teams and ready states.

### Grand Strategy (2D and 3D Beta)
The main menu offers three entries: **Classic RTS** (the original game, unchanged), **Grand Strategy – 2D** and **Grand Strategy – 3D BETA**. The last two open `strategy.html`; Classic RTS stays on `game.html`.

- **One world, 64 provinces, 8 realms.** Iberia, Francia, Britannia, Germania, Italia, Byzantium, Scandinavia and Rus each start with 8 provinces on a province raster built over the hand-drawn Europe coastlines. The world map supports 21 map modes (political, terrain, elevation, population, economy, infrastructure, resources, culture, religion, diplomatic, military, supply, trade, stability, war exhaustion, strategic, ownership, occupation, development, naval access, weather).
- **Living simulation.** Daily ticks process construction, research, focus, military movement and AI; monthly ticks collect taxes and trade, pay army, fleet, administration, court and building upkeep, and process politics, ruler life and demographics; yearly ticks record statistics and history and evaluate victory progress. Nine resources, 12 province buildings, 7 army templates, 6 estates, 8 governments, 12 law categories, 24 technologies, 25 national focuses, 10 decisions, 12 events, rulers, heirs, advisors, generals and admirals.
- **Diplomacy and war.** Relations, trust, non-aggression pacts, trade agreements, alliances, military access, royal marriages, guarantees, vassalage, war declarations with reasons, peace conferences with occupied-province transfers and reparations, truces and war exhaustion. Armies march province by province, fight battles, besiege and occupy; fleets and sea crossings cover islands and straits. Occupation is separate from ownership; provinces change owner through peace treaties.
- **8 AI realms.** Every AI ruler runs its own economy, construction, research, focus, laws, court, military, diplomacy and peace feelers using a utility-based personality profile. Independent AI simulation runs for decades in the test suite.
- **20 realm panels** (overview, politics, government, court, focus, economy, construction, trade, research, diplomacy, military, navy, logistics, population, culture, religion, intelligence, statistics, world history, decisions) plus a province inspector, event modals, notifications, help and a start screen with 11 scenarios, seed and Observer Mode.
- **3D Beta with real WebGL2.** `src/renderer3d/` draws the shared state as a real terrain mesh, animated water, borders, markers, trade routes, a 2D label overlay, orbit/pan/zoom camera and GPU picking. The 3D view reads the same save and state as the 2D political map and never changes country state. Without WebGL2 it shows a clear message and returns to 2D without data loss. See [3D_BETA_STATUS.md](3D_BETA_STATUS.md).
- **Separate saves.** Grand Strategy uses `gs_save_*` keys and `gs_settings`; Classic RTS saves (`ec_save_*`), settings and mode stay untouched. Saves are versioned (schema 1) with migration and corruption handling, and 2D and 3D share them.
- **English, Deutsch, Polski.** Every new visible string uses `t()`; the dictionaries cover 2,100 keys each with matching placeholders.

More: [GRAND_STRATEGY_DESIGN.md](GRAND_STRATEGY_DESIGN.md) · [GRAND_STRATEGY_ARCHITECTURE.md](GRAND_STRATEGY_ARCHITECTURE.md) · [GRAND_STRATEGY_BALANCE.md](GRAND_STRATEGY_BALANCE.md) · [AI_DESIGN.md](AI_DESIGN.md) · [3D_BETA_STATUS.md](3D_BETA_STATUS.md)

### Interface, languages and access
- Dark stone, aged navy, parchment and antique gold interface with system serif fonts, an original Caldrith emblem and 155 original SVG icons drawn for the game (no font or icon files from other projects).
- Full touch controls: drag to pan, tap to select and order, pinch to zoom, two-finger tap to cancel, minimap touch, compact HUD and scrollable panels.
- English, Deutsch and Polski. Run `node tools/langcheck.mjs` to verify that every text has a translation.

## Civilizations

| Realm | Style | Strength | Unique unit |
|---|---|---|---|
| Valdoria | Agricultural | Farms and foragers outproduce all others | Harvester Warden |
| Kaldmark | Military | Cheaper, harder-hitting infantry | Ironbreaker |
| Thalassara | Naval | Tougher ships and cheaper docks | Tide Reaver |
| Aurelia | Trading | Markets and trade routes earn far more gold | Gilded Lancer |
| Grimhold | Defensive | Walls, towers and buildings endure far longer | Bulwark Sentinel |
| Ravengard | Cavalry | Faster, tougher and cheaper riders | Storm Rider |
| Luminar | Technological | Faster research and longer tower range | Prism Marksman |
| Edenmoor | Balanced | Good at everything, extra starting supplies | Verdant Champion |

## How to play

1. **Gather.** Select your Town Center (<kbd>H</kbd>), train villagers, then right-click trees, berries, gold, stone or animals. Build drop-off buildings near distant resources.
2. **Grow.** Build houses for population, farms for steady food, and advance to the next age at the Town Center.
3. **Fight.** Train soldiers at the Barracks, Archery Range, Stable and Siege Workshop. Use <kbd>Q</kbd> attack-move, <kbd>C</kbd> stance and <kbd>V</kbd> formation.
4. **Win.** Destroy every enemy Town Center, finish and defend a Wonder for 3 minutes, hold most relics for 2.5 minutes, or gather the economic target first. Choose which rules are active in the match setup.

### Controls

| Action | Input |
|---|---|
| Camera | <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> or arrow keys, screen edge, minimap, middle-mouse drag |
| Select | Left click, or drag a box around your units |
| Orders | Right click: move, gather, build, repair, attack |
| Build menu | <kbd>B</kbd> &nbsp;·&nbsp; Cancel <kbd>Esc</kbd> |
| Attack-move / Stop / Guard | <kbd>Q</kbd> / <kbd>X</kbd> / <kbd>G</kbd> |
| Stance / Formation | <kbd>C</kbd> / <kbd>V</kbd> |
| Waypoint | <kbd>T</kbd> |
| Town Center / Idle villager | <kbd>H</kbd> / <kbd>.</kbd> |
| Control groups | <kbd>Ctrl</kbd> + <kbd>1</kbd>…<kbd>9</kbd> saves a group, <kbd>1</kbd>…<kbd>9</kbd> selects it |
| Pause / speed | <kbd>P</kbd> / <kbd>+</kbd> and <kbd>−</kbd> |
| Fullscreen | <kbd>F</kbd> |

On a touch screen: drag with one finger to pan, tap to select or order, pinch to zoom, two-finger tap to cancel or deselect.

## Play online

- **In your browser:** [lennart1156.github.io/caldrith/game.html](https://lennart1156.github.io/caldrith/game.html) — single player, campaign, editor and local two-tab matches work everywhere.
- **Project page:** [lennart1156.github.io/caldrith](https://lennart1156.github.io/caldrith/) — screenshots, features, civilizations and controls.

## Run it locally

You only need [Node.js](https://nodejs.org/) (version 18 or newer). There is nothing to install and nothing to build.

```bash
git clone https://github.com/Lennart1156/caldrith.git
cd caldrith
node tools/server.mjs 3000
```

Open <http://localhost:3000> for the project page, then press **Play**, or open <http://localhost:3000/game.html> directly.

The local server also hosts **online multiplayer rooms** over WebSocket at `/ws` on the same port. Online rooms do not run on the static GitHub Pages site.

### Checks

```bash
node tools/simtest.mjs        # Classic RTS headless simulation checks (takes a few minutes, 245 checks)
node tools/gstest.mjs         # Grand Strategy headless checks: economy, politics, diplomacy, military, AI, saves, 3D modules (152 checks)
node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md --verify  # full Classic RTS civilization balance study and report
node tools/langcheck.mjs      # German and Polish dictionary coverage and placeholders (Classic RTS + Grand Strategy)
node tools/langcheck.mjs --emit  # rebuild tools/langkeys.json after new UI text was added
node --check src/*.js src/grandstrategy/*.js src/renderer3d/*.js tools/*.mjs  # syntax check
```

`tools/simtest.mjs` covers economy, building, population, training, save and load, market, ages, research, map generation (land, water and Europe maps), Europe — Nations borders, roads, naval warfare (docks, transports, loading and unloading, escorts, landings, fog-limited planning, ship loss, save/load with units aboard), six full AI-vs-AI matches (plains, islands and archipelago) that must end with a winner and zero AI errors, and Test 13 (civilization balance statistics, bonuses at match start, trade income, 57-match matrix, deterministic repeats and report checks). `tools/balance.mjs` runs the full Classic RTS deterministic balance study and writes `BALANCE_REPORT.md`. `tools/gstest.mjs` covers the Grand Strategy world map, economy, politics, diplomacy, military, 25-year / 12-year / 15-year AI simulations, save/load/migration, shared 2D/3D state and 3D geometry and picking; see [GRAND_STRATEGY_BALANCE.md](GRAND_STRATEGY_BALANCE.md).

## Project structure

```
index.html            project landing page (GitHub Pages home)
landing.css           landing page styles
game.html             the Classic RTS game shell
strategy.html         the Grand Strategy shell (2D map and 3D Beta)
style.css             Classic RTS in-game interface styles
strategy.css          Grand Strategy interface styles
src/
  grandstrategy/      Grand Strategy simulation, data, AI, saves and 2D interface
  renderer3d/         WebGL2 3D Beta renderer (terrain, water, borders, picking, camera)
  gs_main.js          Grand Strategy boot module
  config.js           all balance numbers, units, buildings, techs, civs, maps
  game.js             rules, actions, diplomacy, borders, roads, save/load
  sim.js              fixed-step simulation: movement, economy, combat, victory
  ai.js               computer opponents (economy, military, diplomacy)
  mapgen.js           procedural maps, hand-drawn Europe and its kingdoms
  terrain.js          terrain painter (tile mosaic, coastlines, relief, ink borders)
  renderer.js         canvas renderer: world, territory, banners, minimap
  pathfind.js         A* pathfinding
  campaign.js         six campaign chapters
  input.js            mouse, keyboard and touch controls
  ui.js               menus, lobby, HUD, panels, editor
  audio.js            procedural Web Audio sound and music
  net.js              multiplayer (BroadcastChannel and WebSocket relay)
  i18n.js             language switching
  lang/de.js, pl.js   German and Polish dictionaries
  icons.js            SVG icon helper
tools/
  server.mjs          static file host + WebSocket relay (no dependencies)
  simtest.mjs         headless test suite
  balance.mjs         deterministic civilization balance study and report
  langcheck.mjs       translation check
  gstest.mjs          Grand Strategy headless test suite (152 checks)
  makeicons.mjs       draws all 155 interface icons (assets/icons/*.svg)
assets/
  brand/              Caldrith emblem and favicon (SVG)
  icons/              155 original SVG icons, generated by tools/makeicons.mjs
  site/               screenshots for the website and README
BALANCE_REPORT.md     latest civilization balance study and findings
ARCHITECTURE.md       how the code is organised
DEVELOPMENT_CHECKLIST.md  feature list, test status and open items
CREDITS.md            credits and license notes
```

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — layers, simulation model, terrain painting, borders, roads, territory overlay and banners, and the Grand Strategy layer.
- [GRAND_STRATEGY_DESIGN.md](GRAND_STRATEGY_DESIGN.md) — vision, world, systems, scenarios, interface, 3D Beta and roadmap.
- [GRAND_STRATEGY_ARCHITECTURE.md](GRAND_STRATEGY_ARCHITECTURE.md) — modules, command validation, state, saves, 2D UI and WebGL2 renderer.
- [GRAND_STRATEGY_BALANCE.md](GRAND_STRATEGY_BALANCE.md) — economy, building, AI, war and peace balance notes and observed simulations.
- [AI_DESIGN.md](AI_DESIGN.md) — AI personalities, economy, politics, diplomacy, war and peace logic.
- [3D_BETA_STATUS.md](3D_BETA_STATUS.md) — what the 3D Beta does, what was verified in a browser and what is still missing.
- [DEVELOPMENT_CHECKLIST.md](DEVELOPMENT_CHECKLIST.md) — what is built, what is tested, the phase log and the open items.
- [HANDOFF.md](HANDOFF.md) — short developer handoff: how to run, current state, next steps.
- [CREDITS.md](CREDITS.md) — credits and license notes.

## Credits and license

- **Made by:** Lennart1156 and Freebuff 🤞. Game design, code, names, maps, icons, fonts (system serif stacks), art and sound are original work, released under the [MIT License](LICENSE).
- **No third-party assets:** the game uses no icons, fonts, images, sounds, code or libraries from other projects. All 155 interface icons are drawn by `tools/makeicons.mjs`, the world art is drawn in code on canvas, and the sound is synthesized with Web Audio. See [CREDITS.md](CREDITS.md).

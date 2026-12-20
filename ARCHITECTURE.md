# Ember Crown — Ages of the Realm · Architecture

A browser RTS with a deterministic, fixed-step simulation, Canvas 2D rendering and Web Audio sound.
Ember Crown was made by Lennart1156 and Freebuff. Game design, code, civilizations, names, maps, world art (procedural drawing in `src/renderer.js`, `src/terrain.js`, `src/buildingart.js` and `src/unitart.js`) and sound (procedural synthesis) are original work by them. Interface icons are from game-icons.net (CC BY 3.0) and interface fonts are Cinzel and EB Garamond (SIL Open Font License); credits are in `assets/icons/CREDITS.txt` and in the main menu footer.

## Layers

| Layer | Files | Role |
|---|---|---|
| Data | `src/config.js` | Every balance number, unit, building, tech, civ, age, map type. |
| Core | `src/util.js` | RNG, heap, spatial hash, helpers. |
| World | `src/mapgen.js`, `src/pathfind.js` | Procedural maps, balanced starts, resources, A* pathfinding. `mapgen.js` also holds the hand-drawn Europe coastlines, the eight kingdom polygons of the Europe — Nations map (`EUROPE_COUNTRIES`, `europeCountryAt`) and its start sites. |
| Simulation | `src/game.js`, `src/sim.js` | Players, entities, fog of war, economy, construction, combat, naval, trade, relics, wonders, victory, save/load. No DOM. |
| AI | `src/ai.js`, `src/campaign.js` | AI opponents (economy / military / strategy, 4 difficulties, 5 personalities), campaign scenarios. |
| Presentation | `src/renderer.js`, `src/terrain.js`, `src/buildingart.js`, `src/unitart.js`, `src/audio.js`, `src/input.js` | Canvas renderer (entities, fog, minimap, selection markers, lighting), procedural terrain painter, hand-painted-style building art and unit/ship/siege sprites (all Canvas 2D vector drawing, no images), Web Audio synth, camera and controls (keyboard, mouse, touch: pan, tap, pinch, two-finger tap, minimap touch). |
| Interface | `src/ui.js`, `src/icons.js`, `game.html`, `style.css`, `assets/` | Menus, lobby, HUD, minimap, command panel, tech tree, diplomacy, economy panel, editor, saves, touch HUD buttons and responsive mobile layout. Aged war-style look: wood, iron, bronze and parchment colours, Cinzel and EB Garamond fonts, sharp carved panels. Icon pictures replace emoji: `ic(name, cls)` returns an `<i class="ic ic-name">` element drawn with a CSS mask (`--ic: url(assets/icons/<name>.svg)`), so it takes the text colour; the renderer draws the same SVGs on the canvas for research, age and carried-resource markers. |
| Website | `index.html`, `landing.css`, `assets/site/` | Project landing page served at the repository root (GitHub Pages home): hero, content stats, feature cards, Europe — Nations section, screenshot gallery, civilization cards, how-to-play steps, controls, local run steps and credits. The game itself is `game.html`; every Play button links to it. |
| Language | `src/i18n.js`, `src/lang/de.js`, `src/lang/pl.js` | English is the source language; `t('English text', { vars })` looks up German or Polish. Data registries (units, buildings, techs, civs, campaigns) are translated in place when the language changes. |
| Network | `src/net.js`, `tools/server.mjs` | Authoritative-host multiplayer over BroadcastChannel (tabs) or a WebSocket relay (online rooms). The Node server also hosts the static game files. |
| Boot | `src/main.js` | Wiring, loop, fixed-step accumulator. |

## Simulation model

- World coordinates in pixels, `TS = 32` px per tile. Maps: 64/88/112/144 tiles square.
- Fixed simulation step: 30 Hz. AI thinks at 1 Hz. Fog is refreshed every 0.3 s.
- Entities: units, buildings, resource nodes, animals, relics, projectiles, pooled visual effects.
- All player mutations flow through `game.act(playerId, action)` (train, place, research, age, order, trade, diplomacy, delete, ...). This is also the command protocol for multiplayer.
- Fog of war: per-player `Uint8Array` with 0 unexplored / 1 explored / 2 visible. Allies share vision.
- Save data is plain JSON plus base64 typed arrays; loading rebuilds derived indexes.

## Folder layout

```
index.html            (project landing page — GitHub Pages home)
landing.css           (landing page styles)
game.html             (the game shell)
style.css             (in-game interface styles)
assets/
  icons/         (155 SVG icons from game-icons.net, CC BY 3.0; CREDITS.txt lists authors)
  fonts/         (Cinzel and EB Garamond woff2 files, latin and latin-ext, SIL OFL)
  site/          (curated JPEG screenshots for the landing page and README)
src/
  config.js util.js mapgen.js pathfind.js game.js sim.js ai.js campaign.js
  renderer.js terrain.js buildingart.js unitart.js audio.js input.js ui.js icons.js net.js main.js i18n.js
  lang/de.js lang/pl.js  (translation dictionaries)
tools/
  server.mjs     (static file host + WebSocket relay for online rooms; no dependencies)
  simtest.mjs    (headless simulation smoke test)
  langcheck.mjs  (translation coverage and placeholder check; --emit rebuilds tools/langkeys.json)
```

## Run and test

```
node tools/server.mjs        # serves the site at http://localhost:3000 (optional port: node tools/server.mjs 8080)
node tools/simtest.mjs       # headless simulation checks (economy, combat, AI, save/load, market, ages, research)
node tools/langcheck.mjs     # checks the German and Polish dictionaries against every text in the code and data
```

## Terrain painting

`src/terrain.js` turns the tile grid into a hand-painted-style strategy map once per match, painted into an offscreen canvas (about 1–1.3 s on an 88×88 map):

- Smooth, organic coastlines: a bilinear land/water field is moved by low- and mid-frequency domain warp (up to about half a tile), so the waterline meanders instead of following tile squares. The beach band, wet-sand strip, foam line, breaker band and shallows all follow that same warped curve.
- Water fades from pale turquoise shallows (with a sandy glow next to the beach) through teal mid-water to a calm, rich deep blue offshore. Ripple streaks live in the shallows and mid-water only; a thin foam line hugs the waterline and a soft breaker band sits just off the shore.
- Lush grass with large sunlit and cool colour patches, warm golden plains, warm sand and mossy forest floor; hills get sunlit NW slopes and shaded SE slopes with a soft cast shadow, mountains add lit rock faces and clean snow caps. Biome colours blend at a warped position, so terrains flow into each other.
- No tile grid: tile identity is only a very faint tone shift (about 3.5 %). Painted details are organic: soft cultivated field plots with curved furrows, meadow washes with flowers, forest-floor canopy clusters, hill stones and tufts, sand ripples and pebbles.
- Fog of war is drawn from a small per-tile canvas scaled up with smoothing, which gives soft fog edges.
- The same canvas is the base image of the minimap.
- Moving details (wave crests, grass tufts, flowers, pebbles, undergrowth, chimney smoke, mill sails, flags, torches) are drawn as vectors on top each frame.

## Buildings and units art

`src/buildingart.js` and `src/unitart.js` hold the hand-painted-style world art, drawn procedurally with Canvas 2D (no image files):

- `drawBuildingArt(ctx, b, def, p, time)` draws every building type around the building centre: stone plinths, plaster or stone walls with timber framing and brick seams, tiled roofs with shingle rows and gold trim, lit windows, arched plank doors, team-coloured roofs, banners and flags, plus type details (rotating mill sails, fenced farm fields whose crops follow the stored food, a glowing forge hearth, market awnings, pier crane, castle towers, wonder dome, wall segments). Each building has a soft layered ground shadow and a dark ink outline; the sun comes from the upper left. The renderer adds construction scaffolding, HP bars, research/age rings and chimney smoke.
- `drawUnitArt(ctx, u, def, p, time, anim)` draws every unit class with its own silhouette: villagers with tools and carried resources, infantry with shields, helms and weapons, archers with bows and crossbows, cavalry with full horses and riders, siege engines with wheels and animated arms, ships with hulls, oars, sails and team colours, and the trade cart. Sprites use team colours for tabards, shields and sails; the body stays upright while weapons, horses, ships and engines turn with `facing`.
- Unit animation runs on the real frame clock, never on game time, so animation speed is the same at every game speed and late in a match. `drawUnitArt` adds a fixed per-id phase offset (units never move in lockstep) and takes a frame state from the renderer: `move` (smoothed speed 0..1), `atk` (progress 0..1 of a 0.36 s attack pulse) and `roll` (distance travelled). `Renderer._updateAnim(g, time, dt)` builds this state each frame from the real distance moved per frame, and starts an attack pulse when a unit's weapon cooldown `u.cd` jumps back to the full reload time. Walk cycles, horse gaits, rider bob, oars, billowing sails and the stern wake only play while `move` is above zero; idle units stand still and only breathe (small body bob, tail sway, gentle ship rock). Attack pulses drive spear and lance thrusts, sword swings, the bow release kick, catapult and trebuchet arm snap, ram log pound and mounted weapon thrust. Working villagers swing their tools in real time. Wheel spokes turn with `roll`, so trade carts, catapults, trebuchets, rams and siege towers roll visibly.
- Both modules are deterministic for a given frame (hash of the entity id for small variation), use no `ctx.filter` or `shadowBlur`, and restore the canvas state before they return. The renderer also draws richer trees in `_resource` (tiered pines, broadleaf canopies with sunlit crown and rim, soft ground shadows) and a warm sun glow over the scene.

## Europe — Nations

The map type `europe_nations` reuses the Europe coastlines, ridges and resources, but divides the land into eight kingdoms: Iberia, Francia, Britannia, Germania, Italia, Byzantium, Scandinavia and Rus. Polygons are stored in longitude / latitude in `EUROPE_COUNTRIES`; the country index is also the player slot, so with 8 players every kingdom is a player or an AI and with fewer players the unused kingdoms stay neutral (North Africa and Iceland are always neutral). `buildEurope` gives player *i* the capital of kingdom *i*.

The country look is part of the terrain canvas (`src/terrain.js`), built once per match: land pixels inside a kingdom get a light tint of the ruling player's colour (neutral grey-brown when unused), pixels where two regions meet get a 3-pixel dark ink border, and each kingdom gets its name in the ruler's colour in the Cinzel font. Ink and tint are clipped to land pixels inside the kingdom (they no longer spill onto water). The minimap uses the same canvas, and saved games rebuild it from the saved map type and player colours. Setup (`src/ui.js`) fills all 8 slots when this map is selected and shows the map description under the map controls.

## Borders and diplomacy (Europe — Nations)

On `europe_nations` the map is split into realms, and borders matter:

- `Game.nationAt` is a per-tile kingdom index built in `_buildNations()` (from `europeCountryAt`) on a new game and on load; `nationOwnerAt(tx, ty)` returns the player who rules that tile or -1 for neutral land.
- Every game starts with all players at `'peace'` on this map (other maps keep the old start: everyone at `'war'`). Peace and alliances are made and broken in the Diplomacy panel as before.
- `Game.tileClosedTo(owner, tx, ty)` is true when a tile belongs to another realm and its owner is not at war with `owner`. `Game.landCostFor(owner)` returns a cached copy of `costLand` where closed tiles have cost 0 (cache keyed by `diploStamp`, which is bumped by `setRel`, elimination and `_load`). Neutral land, your own realm and realms you are at war with stay open; ships ignore borders.
- Path requests and orders use `landCostFor(pid)`, so a move or attack-move into a peaceful realm is refused with the message "You are at peace with {name}. Declare war to enter their land." The simulation uses the same per-owner costs in every movement routine (path queue, path following, direct move, nudge, panic relocate, idle wander), lets a unit that stands on newly closed land (a peace treaty) walk out to open land, and resource search skips closed land.
- The AI paths and expands with its own `landCostFor(pid)` and declares war on its own when it wants more land: on nations the AI war check runs from 120 s (240 s on other maps), AI-vs-AI wars from 170 s, and a bored ruler looks for a new target after 90 s.
- `tools/simtest.mjs` Test 6d checks the peace start, other maps unchanged, closed/open costs, neutral land, the refused move, the accepted move after a war declaration, peace closing the border again, save/load, AI wars within 7 minutes, zero border violations and an 8-AI run.

## Roads

`Game.refreshRoads()` (called once per tick from `updateGame`) derives dirt roads from the buildings, so roads are deterministic and need no save data: every completed building links by a tile line to the nearest other completed building of the same realm (farms and docks excluded, max 26 tiles). A road stops at water, mountains and at a realm border that is closed to the owner. `Game.roadAt` is a `Uint8Array` that stores owner + 1 on each road tile (0 = no road); `BALANCE.roadSpeed = 1.15` in `src/config.js` gives land units of that realm 15% more speed while standing on their own road tile (an enemy army gets no bonus from your roads; `roadMult` in `src/sim.js`, used by path following and direct movement). `_roads()` in `src/renderer.js` draws the paths as dark-edged tan dirt tracks before resources and buildings. `simtest` Test 6e checks that roads appear between buildings, that they are rebuilt after save/load, and that a villager walks faster on a road tile.

## Territory overlay and city banners

On every map except `europe_nations` the renderer shows Civilization-style realms (`_territory`, `_territoryData` in `src/renderer.js`):

- A per-tile owner grid is computed from completed buildings (a circle around each building, bigger for Town Centers, Castles and larger footprints; nearest building wins; water is never claimed). The grid is cached and keyed by a stamp of the buildings.
- The tint is kept as a small tile-resolution canvas and drawn smoothed over the world, so the colour flows softly. The realm rim is a second small mask (two cells per tile) enlarged with smoothing, which gives a soft dark border about one tile wide instead of lines that step along tile edges. The minimap draws the same tint.
- `_banners()` draws a floating plate above every visible Town Center in screen space, so it keeps its size at every zoom: owner colour gradient with a gold edge, the civilization emblem on a dark round badge, the city name in Cinzel capitals (from `civ.cities` in `src/config.js`, by order of founding), an age badge (I–IV), a health bar, and a thin gold progress line while the town trains a unit or advances an age. The selection panel shows the same city name (`UI._cityLabel`).

## Map picker

The map type on the setup screen is chosen in a modal grid of cards (`.map-pick` button + `showMapPicker()` / `map-choose` in `src/ui.js`) instead of a native `<select>`. A native dropdown opened the on-screen keyboard on phones instead of the options; the card grid works with touch and mouse. The hidden `#cfMap` select stays in the form as the state holder, so `change` listeners and the rest of the setup code are unchanged, and the button label (`#cfMapBtnName`) follows its value.

The game is plain ES modules with Canvas 2D and Web Audio, so no build step and no packages are needed. It must be served over HTTP (not opened as a file) because browsers block modules on `file://`. The server root `/` is the landing page (`index.html`); the game is at `/game.html` (every Play button on the landing page links there).

## Website and publishing

- The repository is <https://github.com/Lennart1156/ember-crown>. The site is published with GitHub Pages from the root of the `main` branch at <https://lennart1156.github.io/ember-crown/>; the empty `.nojekyll` file stops Pages from running Jekyll, so files are served exactly as they are in the repository.
- `index.html`, `landing.css` and `assets/site/` form the landing page. It has no JavaScript: navigation uses anchors, the Play buttons link to `game.html`, and the README, architecture, checklist and credits links point to GitHub. It loads the same local fonts (`assets/fonts/`) and SVG icons (`assets/icons/`) as the game, drawn as CSS masks so they take the text colour.
- `game.html` is the old game `index.html`, unchanged except for its name. It still loads `style.css`, `src/main.js` and `assets/` with relative paths from the repository root, so the local server and GitHub Pages serve it without changes.
- Online multiplayer rooms need `tools/server.mjs` (WebSocket relay at `/ws`). The static Pages site plays single player, campaign, scenario editor and local two-tab matches; the landing page says so.
- `shots/` (local screenshots and test captures) is ignored by git; only the curated JPEGs in `assets/site/` are published.
- Rule: after every change, commit and push to `main`. Pages rebuilds automatically, so the live site, the README and the code stay in step.

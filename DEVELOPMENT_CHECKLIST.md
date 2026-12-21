# Caldrith: The Ages of Civilization — Development Checklist

Living checklist for the game. Every feature has an **implementation status** and a **testing status**.
Update this file at the end of every development phase.

## Status words

| Word | Meaning |
|---|---|
| Done | Implemented in full. |
| Partial | Implemented, but a listed part is missing. |
| Open | Not built yet. |

Testing words: **Verified** = a test or a browser pass confirmed it. **Needs check** = built, but not confirmed after the latest changes. **Not tested** = no test exists yet.

## How to test

```
node tools/server.mjs        # start the game at http://localhost:3000
node tools/simtest.mjs       # headless checks: economy, AI, save/load, market, ages, research, map generation, balance
node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md --verify  # full deterministic balance study and report
node tools/langcheck.mjs     # checks German and Polish dictionaries: every text, placeholders
node tools/langcheck.mjs --emit  # rebuilds tools/langkeys.json after new UI text was added
node --check src/*.js        # syntax check
```

`tools/simtest.mjs` now covers:
- Setup, economy, building, population, training, AI economy growth, save/load.
- AI-vs-AI matches (45-minute cap each, both seats on the same civilization so the checks measure AI traits and difficulty): two plains matches and four Islands/Archipelago naval matches must end with a winner, both sides must advance (Age II on land, dock and Age II at sea) and the AI must log 0 errors; naval matches must launch invasions, land the winner on the enemy island and keep ship cargo consistent.
- Civilization balance framework (Test 13): statistics hooks (spent resources, construction, villagers, military units, losses, ages, technologies, territory, trade income, unique units and technologies, save/load); 57-match matrix coverage across maps, sizes, personalities, difficulties and starting resources; deterministic repeated matches; report sections and all eight civilizations; active civilization bonuses at match start (gather, trade, starting resources); trading route gold income and Aurelia's trade bonus. See `BALANCE_REPORT.md`.
- Map generation: 96 land maps (8 types, including Europe, × 4 seeds × 2/4/6 players) all have connected starts; 16 water maps (islands and archipelago × 4 seeds × 2/4 players) give every player a private island of at least 60 tiles with wood, gold, stone and fish.
- Europe map: 36 maps (3 seeds × sizes 64/88/112/144 × 2/5/8 players) give every player a Town Center and the basic resources; coastline, land and mountain checks at known places (Alps, Pyrenees, Scandinavia, Carpathians, Caucasus, Atlantic, North Sea, Baltic, Mediterranean, Black Sea); all 8 named starting sites are used.
- Market trade, age advance, research and research effects.
- Europe — Nations: eight kingdoms, cities in their kingdoms, Town Center and resources for every kingdom on 9 maps with 8 players, capitals inside their own borders, an 8-AI run with 0 errors.
- Advanced rally points (Test 10) and multiplayer rally/army sync (Test 11): set/change/remove, ownership and validation, Town Center villagers auto-gathering, infantry with move/guard/defend/army rallies, independent rallies on several buildings producing at once, save/load persistence and production after load, dock warships sailing to a naval rally, unreachable deep-sea destinations warning and staying on land, and guest commands through the host `g.act` path plus host snapshots.
- Road-aware pathfinding (Test 12): weighted A* cost grid with terrain, unit-class modifiers, own-road bonus, blocked terrain and water grids, cached grids and real road rebuilds, direct vs longer road routes in simulated travel time, absurd detours and foreign roads, mixed-terrain routes, closed/open diplomatic borders, new/destroyed roads, hysteresis and repeated world updates, large-map routes and determinism, formations, villager gathering trips and AI attack-moves.

`tools/langcheck.mjs` verifies that every English text used with `t()` (and every name, description, tech, campaign text, Grand Strategy data string including doctrines, ruler alignments, climate zones and AI personalities, command error reason in the code and data files) has a non-empty German and Polish translation with the same `{placeholders}`. Current run (1.4.0): **2,311 keys** total (Classic RTS + Grand Strategy), translated 2,311/2,311 in both languages, 0 missing, 0 extra, 0 placeholder mismatches.

Last full run: 2026-12-21, **all core checks passed** (`simtest`: ALL CHECKS PASSED, exit 0; `gstest`: 223 passed / 0 failed, exit 0; `modtest`: 244 passed / 0 failed, exit 0; `langcheck`: 2,311 keys, DE/PL 0 missing, 0 extra, 0 placeholder mismatches, PASS; `balance`: 57 matches completed, determinism PASS, `BALANCE_REPORT.md` rewritten, final verify marker not present in captured log; `node --check` on all source and tool modules: clean). Grand Strategy details in §16.

---

## 1. Simulation core

| Feature | Impl. | Testing |
|---|---|---|
| Deterministic fixed-step simulation (30 Hz) with seeded RNG | Done | Verified (`simtest`, AI matches are repeatable) |
| All player actions go through `game.act(pid, action)` | Done | Verified (`simtest`, browser) |
| Simulation code free of DOM access | Done | Verified (runs headless in Node) |
| Save and load (plain JSON + typed arrays) | Done | Verified (`simtest`: unit count, buildings, resources, fog, simulation continues) |
| Fog of war: unexplored / explored / visible, ally vision | Done | Verified (`simtest` fog check) |
| Entity model: units, buildings, resources, animals, relics, projectiles, effects | Done | Verified |
| Spatial hash and A* pathfinding | Done | Verified |

## 2. Economy

| Feature | Impl. | Testing |
|---|---|---|
| Resources: food, wood, gold, stone | Done | Verified |
| Resource nodes: trees (140 wood), berries, gold, stone, fish, animal carcasses | Done | Verified |
| Villagers gather, carry and drop off by building type | Done | Verified |
| Animals: deer, boar, wolf; hunting | Done | Verified |
| Farms that wear out and are rebuilt | Done | Verified (AI matches) |
| Construction, repair and building placement rules | Done | Verified (`simtest`) |
| Population cap, houses (5 pop), base pop 10 | Done | Verified (`simtest` pop check) |
| Market: buy and sell food, wood, stone for gold | Done | Verified (`simtest`) |
| Trade carts and trade ships on trade routes | Done | Verified (`simtest` Test 13: a trade route pays gold and records trade income; Aurelia's trade bonus raises income on the same route) |
| Idle villager button and auto-assign option | Done | Needs check (browser only, earlier round) |
| Economic victory (gathered resources target) | Done | Needs check (no dedicated test) |

## 3. Military

| Feature | Impl. | Testing |
|---|---|---|
| 31 unit types: villagers, scouts, infantry, archers, cavalry, siege, ships, trade, 8 unique civilization units | Done | Verified (AI matches train and fight with them) |
| Combat: melee, ranged, projectiles, armor, bonuses, splash, siege building damage | Done | Verified |
| Stances: aggressive, guard, hold | Done | Needs check |
| Attack-move, patrol, formation slots, waypoints | Done | Needs check (AI uses attack-move) |
| Auto-attack in range; units return to their order | Done | Verified |
| Villagers flee from danger and return to work | Done | Needs check |
| Watchtowers, fortified towers, castle, walls, gates, palisades | Done | Needs check (AI builds towers and walls) |
| Naval: fishing boats, transport ships, warships, advanced warships | Done | Verified: `simtest` Test 7/7b/8 covers dock building, transport production, loading and unloading, capacity 10, ownership, ship loss with cargo, save/load with units aboard, command compatibility through `g.act`, escort threat evaluation, fog-limited landings, diverging personalities and difficulties, and four seeded Islands/Archipelago AI-vs-AI matches that end in conquest by sea; player use verified earlier |
| Relics: pick up, carry to a monastery-like hold, relic victory | Done | Needs check |
| Wonders and wonder victory | Done | Needs check |
| Rally points on production buildings (Town Center, Barracks, Archery Range, Stable, Siege Workshop, Dock): move, defend location, gather resource, guard a building, join an army; armies formed with Form Army and followed by an anchor | Done | Verified (`simtest` Tests 10/11; browser: TC panel shows Rally Point column and summary, Move pick sets move rally, right-click tree sets gather and produced villager auto-gathers it, Form Army creates Army 1, Join Army 1 rally shows in panel and selection summary, marker drawn on the map) |

## 4. Ages and research

| Feature | Impl. | Testing |
|---|---|---|
| 4 ages: Early Settlement, Developing Civilization, Advanced Civilization, Imperial Civilization | Done | Verified (AI matches reach Age II–IV; `simtest` age advance) |
| Age costs and advance times from `AGE_COST` / `AGE_TIME` | Done | Verified |
| 40 technologies, researched at the right buildings | Done | Verified (research start/finish/effect in `simtest`; AI researches) |
| Civilization bonuses and unique units (8 civilizations) | Done | Verified (`simtest` Test 13: bonuses apply at match start, including starting resources; `BALANCE_REPORT.md` covers all eight civilizations, unique units and unique technologies) |

## 5. Maps

| Feature | Impl. | Testing |
|---|---|---|
| 11 map types: Continental, Islands, Archipelago, Desert, Forest, Plains, Mountains, Rivers, Lakes, Mixed, Europe | Done | Verified (8 land types + 2 water types in `simtest`; Mixed by construction) |
| 4 map sizes: 64, 88, 112, 144 tiles | Done | Needs check (large sizes not in `simtest` loop) |
| Land maps: every start connected by land, even with blocking resources | Done | Verified (96 maps, `simtest`) |
| Water maps: each start gets its own island with wood, gold, stone and fish | Done | Verified (16 maps, `simtest`) |
| Land share per map type tuned (for example islands 0.30, continental 0.54) | Done | Verified |
| Relics and animals placed on every map | Done | Verified |
| Europe map: hand-drawn coastlines (Iberia, British Isles, Italy, Scandinavia, Balkans, Anatolia, North Africa, Iceland, islands), mountain ridges (Alps, Pyrenees, Carpathians, Caucasus and others), 8 named starting sites (Iberia, France, Britain, Germany, Italy, Balkans, Scandinavia, East); British Isles joined to the mainland by a sand ford because the AI has no naval invasions yet | Done | Verified: 84-map start/resource sweep (0 bad), `simtest` Europe checks, 3 AI-vs-AI matches on Europe (2 and 4 players, 0 errors, all ended by conquest), browser match on Medium with 4 players ("Crowned Europe", AI active, 0 errors, console clean) |
| Map visuals in the browser after the map rewrite | Done | Verified in browser on Continental, Islands, Mountains and Europe (menu, skirmish setup, start of match, minimap, console clean); other types checked headless only |
| Europe — Nations map (`europe_nations`): the same hand-drawn Europe with eight kingdoms drawn as longitude / latitude polygons (Iberia, Francia, Britannia, Germania, Italia, Byzantium, Scandinavia, Rus); country index = player slot, so with 8 players every kingdom is ruled by a player or an AI (fewer players leave the unused kingdoms neutral); land outside the kingdoms (North Africa, Iceland) stays neutral. `src/terrain.js` paints a light player-colour tint, dark ink borders (3 px at canvas scale), and realm names in the ruler's colour; the minimap and saved games keep the overlay. Setup screen fills 8 slots and shows the map description when this map is chosen | Done | Verified: `simtest` (eight kingdoms, known cities in the right kingdom, Tunis and Reykjavik neutral, 9 maps × 8 players have a Town Center in its own kingdom with basic resources, capitals inside their kingdoms, 3-minute 8-AI run with 0 errors); save/load keeps the map type, player colours and 8 towns; browser on Huge (144 tiles), 8 players, fog off: setup auto-filled 8 slots, match "Grand Kingdoms" started with 8 towns (AI error counter 0), map exported with borders and names; screenshots `files/eu_nations_map.jpg`, `files/eu_nations_small.jpg`, `files/ui_nations_game.png`, `files/ui_nations_setup.png` |
| Realistic ground rendering (`src/terrain.js`): wavy coastlines, sand beaches and surf, shallow-to-deep water, blended biomes, relief lighting with snow on hills and mountains, colour patches and grain, soft fog edges; rounded broadleaf trees; terrain canvas as minimap base | Done | Verified in browser: Europe (coast, forest, hills, mountains) at zoom 0.42 / 1.0 and Islands with fog on; soft fog edges, minimap shows the painted map, build time 0.39 s for a small map (64 tiles), console clean; `simtest` still passes. Not checked: Medium and Large maps by eye, real phone frame rate |

## 6. AI opponents

| Feature | Impl. | Testing |
|---|---|---|
| 4 difficulties (easy, normal, hard, expert) | Done | Verified (AI matches at all levels) |
| 5 personalities (balanced, defensive, aggressive, economic, expansionist) | Done | Verified (matches include all five) |
| Economy: villager targets, worker rebalancing, farms, drop-off camps, houses | Done | Verified |
| Building plan: lumber camp, mill, barracks, mining camp, market, blacksmith, ranges, stable, siege workshop, castle, towers | Done | Verified |
| Age-up planning (saves food and gold, uses the market to balance) | Done | Verified (Age II reached in under 16 min in all matrix games; Age III/IV follow) |
| Scouting and explored-only reachability (no cheating through fog) | Done | Verified |
| Persistent memory of seen enemy buildings | Done | Verified |
| Attack waves: power comparison, careful vs bold leaders, full-army march, "restless" rule after 2.5 quiet minutes | Done | Verified (8 of 8 matrix games end by conquest) |
| Defend home: threats near buildings, villager help, no chasing lone scouts across the map | Done | Verified |
| Direct attack orders on buildings once close (ranged units do not auto-attack buildings) | Done | Verified |
| Skips unreachable targets (for example a mill on the far bank) and retargets | Done | Verified |
| March to the rival's starting grounds when no enemy building is known | Done | Verified |
| Town Center rebuild after destruction | Done | Needs check (no dedicated test) |
| Expansion to a second Town Center | Done | Needs check |
| Diplomacy: peace when outmatched, war when clearly stronger, truce renewal, alliances | Done | Verified (stalled peace deadlock fixed and covered by AI matches) |
| Market trading in the AI (buy wood, buy food for ages, sell surplus) | Done | Verified |
| AI error counter for tests (`g.aiStates[pid].errors`) | Done | Verified (0 errors in all runs) |
| **AI naval invasions** (dock, transport ships with land troops, warships escort) on island and archipelago maps | **Open** | Not tested |
| **AI fishing boats / fish economy** | Partial (builds a dock and fishing boats when a dock exists) | Not tested |

AI matrix results (last run, 8 matches, 64-tile maps, 42-minute cap, all ended by conquest, 0 AI errors):

| Seed | Match | Result |
|---|---|---|
| 777 | hard aggressive vs normal defensive, plains | pid 0 at 1971 s; Age II at 783 s |
| 1234 | normal balanced vs normal balanced, plains | pid 0 at 1496 s; Age II at 751 s |
| 55 | expert economic vs hard expansionist, plains | pid 0 at 2190 s; Age II at 565 s |
| 11 | normal defensive vs normal aggressive, continental | pid 1 at 1366 s; Age II at 943 s |
| 22 | normal economic vs normal expansionist, forest | pid 1 at 1158 s; Age II at 675 s |
| 33 | easy balanced vs easy balanced, plains | pid 0 at 1823 s; Age II at 747 s |
| 44 | hard balanced vs hard balanced, lakes | pid 1 at 1807 s; Age II at 578 s |
| 66 | expert defensive vs expert aggressive, mountains | pid 0 at 1839 s; Age II at 591 s |

## 7. Victory and defeat

| Feature | Impl. | Testing |
|---|---|---|
| Victory types: Conquest, Wonder, Relics, Economic | Done | Verified (conquest and relic wins in matches; wonder/economic logic present) |
| Defeat rule: no villagers and no way to recover (no Town Center or no food for one) | Done | Verified (eliminations in AI matches) |
| Defeated players become neutral to all others | Done | Verified |
| Victory and defeat screen with statistics | Done | Verified (browser, earlier round) |

## 8. Campaign

| Feature | Impl. | Testing |
|---|---|---|
| 6 scenarios (The First Furrow, Ravens at Dawn, Salt and Sail, The Silver Road, The Long Wall, The Imperial Crown) | Done | Partial: chapter I was played in the browser earlier; all 6 not re-checked after the map and AI changes |
| Campaign progress saved in localStorage | Done | Verified (browser, earlier round) |
| Scenario objectives and triggers | Done | Needs check |
| Campaign chapter III uses an islands map (needs a player fleet; AI does not invade) | Done | **Needs check** after AI changes |

## 9. Scenario editor

| Feature | Impl. | Testing |
|---|---|---|
| Place terrain, units, buildings, resources, start positions | Done | Verified (browser, earlier round) |
| Objectives and scenario settings | Done | Needs check |
| Save, load and play custom scenarios | Done | Needs check |
| Play the edited map straight away | Done | Verified (browser, earlier round) |

## 10. Multiplayer

| Feature | Impl. | Testing |
|---|---|---|
| Local multiplayer across browser tabs (BroadcastChannel) | Done | Verified (browser, earlier round) |
| Online rooms over WebSocket relay in `tools/server.mjs` | Done | Partial: connection and lobby verified; a full online match over the network was not played |
| Host-authoritative snapshots | Done | Verified (local tabs) |
| Lobby: teams, civilizations, ready state | Done | Verified (browser, earlier round) |
| Reconnect and desync guards | Done | Not tested |
| Rally points and armies in host snapshots | Done | Verified (`simtest` Test 11: guest rally and army commands through host `g.act`, rally points, spawned unit rally orders, joined army and anchor in client snapshots; full online match over the network still not played) |

## 11. Interface and controls

| Feature | Impl. | Testing |
|---|---|---|
| Main menu, match setup, skirmish, campaign, load, settings, statistics, civilization pages | Done | Verified (browser, earlier round; new aged look checked on main menu, setup, settings, campaign, civilizations and tech tree in the last pass; see the two new rows below) |
| HUD: resources, population, age, minimap, selection, command panel | Done | Verified in browser on the new maps (screenshots `files/game_new.png`, `files/game_islands.png`, `files/game_mountains.png`); tooltips and other panels still need a check |
| Hotkeys (H, B, Q, X, G, C, V, Delete, period, P, F, T) | Done | Needs check |
| Tech tree screen | Done | Verified (browser, earlier round) |
| Diplomacy panel, economy panel, player list, chat/pings | Done | Needs check |
| Fullscreen toggle | Done | Not tested |
| Pause menu and settings (sound, speed, camera, UI) | Done | Needs check |
| Languages: English, Deutsch, Polski; switch in the main menu footer or in Settings (also during a match); saved in settings; browser language auto-detected on first visit | Done | Verified: `tools/langcheck.mjs` (880 keys, 0 missing, 0 placeholder mismatches); browser: language switch re-renders menu, settings, skirmish setup, pause menu, HUD, command panel and tooltips; screens verified in Polish (menu, campaign, tech tree, civilizations, statistics, multiplayer, editor) and German (menu, settings, setup, in-game HUD); console clean |
| Mobile / touch support: one-finger drag = pan camera, one-finger tap = select or give order, tap own building with villagers = help build / repair / work farm, two-finger pinch = zoom, two-finger tap = cancel / deselect, minimap tap and drag = camera, touch buttons for info panels, add-to-selection, cancel and fullscreen, compact touch HUD, scrollable menus, rotate hint in portrait | Done | Verified in the browser tab (viewport 500×693, touch emulation by Pointer Events): select villager, move order, camera pan, pinch zoom to the limit, two-finger deselect, build menu → place house on the map → cancel placement, minimap jump, info panel toggle; layout has no horizontal overflow, touch bar and buttons visible, console clean. Real phone and tablet (iOS / Android) not tested |
| Touch setting (Automatic / Always on / Off) and touch hints in the HUD | Done | Verified in browser (German and Polish touch texts shown when touch mode is on) |
| Icon pictures instead of emoji: 155 SVG icons in `assets/icons/`, all original drawings generated by `tools/makeicons.mjs` (since phase 13; no third-party icons), helper `ic(name, cls)` in `src/icons.js` (CSS mask, inherits text colour), waiting icons on the map drawn on canvas, resource icons on carried loads | Done | Verified in browser: menu, setup, settings, campaign, civilizations, tech tree, editor, pause menu, HUD (resources, selection, build menu, minimap buttons, touch bar). No emoji or symbol characters left in `index.html`, `src/*.js`, `src/lang/*.js`; `langcheck` passes (880 keys, 2 touch-hint texts reworded without symbols); console clean |
| Aged war-style interface: system serif fonts only (Palatino stack for headings and buttons, Georgia stack for text; no font files since phase 13); dark wood, iron and bronze panels with grain texture, parchment text colours, sharp corners, carved buttons and tabs, gold checkboxes, bronze minimap frame; narrow screens wrap the top bar into two rows and use compact HUD sizes | Done | Verified in browser at 500×557 viewport (narrow desktop and touch mode): main menu, settings, single-player setup, campaign, civilizations, tech tree, in-game HUD with selection and build menu, pause menu, editor; no horizontal overflow, fonts loaded, console clean. Not checked by eye: wide desktop layout (900 px and wider) || Rally point interface: rally column on own production buildings (mode buttons, active-mode highlight, pick hints, tooltips, rally summary), right-click map assignment, crosshair pick cursor, world-space dashed line + pennant/ring markers for own rallies, minimap dots, Form Army button and Armies column | Done | Verified in browser (preview host, narrow touch layout): Town Center selected → Rally Point column and "Rally: No rally point"; Move pick → "Move to location"; right-click tree → "Gather Wood"; produced villager order `gather` with the tree as target; Form Army button creates Army 1; Join Army 1 rally shows "Rally: Join Army 1" in the panel and selection summary; marker drawn next to the Town Center; `simtest` Tests 10/11 cover the command paths. Wide desktop layout not checked by eye |

## 12. Audio

| Feature | Impl. | Testing |
|---|---|---|
| Procedural sound effects and music via Web Audio | Done | **Needs check** (cannot be verified headless) |

---

## 13. Phase log

| Phase | Date | Content | Game playable after? |
|---|---|---|---|
| 1 | 2026-12 | Core game built: simulation, rendering, UI, AI, campaign, editor, multiplayer | Yes (browser checks) |
| 2 | 2026-12-19 | Map generation rewrite (connected land starts, viable islands), AI rework (economy, scouting, attacks, diplomacy, war-target memory), elimination rule, tests extended, inline favicon | Yes: `simtest` passes, 8/8 AI matches finish; browser: menu → skirmish → match on Continental, Islands and Mountains, AI active with 0 errors, no console errors |
| 3 | 2026-12-19 | Europe map: hand-drawn lon/lat coastlines and ridges rasterised to any map size, 8 named starting sites, connected land starts broken by no resources; berries added to the start safety net; `simtest` extended | Yes: `simtest` all checks pass; 84-map Europe sweep 0 bad; 3/3 Europe AI matches end by conquest with 0 errors; browser: skirmish → Europe → match on Medium ("Crowned Europe"), AI active, 0 errors, console clean, screenshots `files/game_europe.png` and `files/game_europe_map.png` |
| 4 | 2026-12-19 | German and Polish languages: `src/i18n.js` with dictionaries `src/lang/de.js` and `src/lang/pl.js` (880 texts each), language switch in the main menu and Settings, translated data registries (units, buildings, techs, civs, maps, campaign, messages). Mobile support: Pointer Events touch controls in `src/input.js` (pan, tap, pinch, two-finger tap, minimap touch), touch HUD buttons and compact responsive layout in `index.html` / `style.css`, touch setting in Settings, `tools/langcheck.mjs` and `tools/langkeys.json` | Yes: `simtest` all checks pass (English default), `langcheck` passes for German and Polish; browser: language switch (EN/DE/PL) in menu, settings and mid-match; German and Polish screens checked with no console errors; touch controls checked with Pointer Events at 500×693 (select, order, pan, pinch, deselect, build, minimap, info panel); screenshots `files/menu_pl.png` and `files/game_de_mobile.png` |
| 5 | 2026-12-19 | Realistic map look: new `src/terrain.js` paints the ground once per match into an offscreen canvas (wavy coastlines from a noise-warped land/water field, sand beaches, surf, shallow-to-deep water, blended biomes, relief-lit hills and snow-capped mountains, colour patches and grain); renderer draws moving details on top (waves, grass tufts, flowers, pebbles, undergrowth), rounded broadleaf trees replace the flat pine triangles, fog of war has soft edges, minimap uses the painted terrain | Yes: `simtest` all checks pass, `langcheck` passes; browser: Europe small (coast, forest, hills, mountains) at zoom 0.42 and 1.0 and Islands small with fog on, console clean, terrain build 0.39 s for a 64-tile map; screenshots `files/terrain_close.png`, `files/terrain_overview.png`, `files/terrain_islands.png` |
| 6 | 2026-12-19 | Icons and aged interface: 155 SVG icons from game-icons.net (CC BY 3.0) replace every emoji in menus, HUD, command buttons, tech tree, civilizations, editor, announcements and map markers; `src/icons.js` helper with CSS mask classes; Cinzel and EB Garamond fonts (SIL OFL) from `assets/fonts/`; full rewrite of `style.css` in an old war look (wood, iron, bronze, parchment, sharp carved panels, two-row top bar on narrow screens); data icon fields in `src/config.js`; two touch-hint texts without symbols in German and Polish | Yes: syntax checks pass, `langcheck` passes (880/880 in both languages), `simtest` all checks pass; browser at 500×557 (narrow desktop and touch mode): main menu, settings, setup, campaign, civilizations, tech tree, in-game HUD with build menu, pause menu and editor; icons and fonts load (HTTP 200), no console errors, no horizontal overflow; screenshots `files/ui_menu_new.png`, `files/ui_game_new.png`, `files/ui_game_touch.png`, `files/ui_settings_new.png`, `files/ui_techtree_new.png`, `files/ui_editor_new.png` |
| 7 | 2026-12-19 | Europe — Nations map: new map type `europe_nations` ("Europe — Nations" / "Europa — Nationen" / "Europa — Narody"). Eight kingdom polygons in `src/mapgen.js` (`EUROPE_COUNTRIES`, `europeCountryAt`), one player slot per kingdom, neutral North Africa and Iceland; `src/terrain.js` paints country tint, ink borders and realm names (painted once into the terrain canvas, also on the minimap); setup screen auto-selects 8 players and shows the map description when this map is chosen; `simtest` covers kingdoms, cities, capitals, resources, save/load and an 8-AI run | Yes: syntax checks pass, `langcheck` passes (882 keys in both languages), `simtest` all checks pass; browser: setup → Europe — Nations (8 slots filled) → Huge match "Grand Kingdoms" with 8 capitals, AI error counter 0; map exported as `files/eu_nations_map.jpg` and screenshot `files/ui_nations_game.png` |
| 8 | 2026-12-20 | Borders and diplomacy on Europe — Nations, touch map picker, Civilization-style graphics and new features. **Borders:** `Game.nationOwnerAt`, `tileClosedTo`, `landCostFor(owner)` (per-owner `costLand` with closed realms at cost 0, cache keyed by `diploStamp`); nations games start at peace with every other realm; move / attack-move into a peaceful realm is refused with a message; `src/sim.js` uses per-owner land costs in every movement routine, lets stranded units walk out of newly closed land, and resource search skips closed land; `src/ai.js` paths and expands with its own borders and declares war on its own (nations: from 120 s, AI-vs-AI from 170 s, bored after 90 s). **Map picker:** native `<select>` replaced by a card grid modal (`showMapPicker`, `map-choose`), hidden `#cfMap` stays as state. **Roads:** `Game.refreshRoads()` links every completed building to the nearest own completed building (`roadAt`), `roadAt` stores owner + 1, `BALANCE.roadSpeed = 1.15` for that realm's land units on their own roads (`roadMult`), dirt paths drawn by `_roads()`. **Graphics:** new tile-mosaic terrain with field plots, baked forest canopy, turquoise shallows, foam line, snow caps (ink/tint clipped to land); full navy–parchment–gold CSS reskin; territory overlay with soft tint, crisp realm borders and minimap tint on non-nations maps (`_territory`, `_territoryData`); floating city banners (civ emblem, city name from `civ.cities`, age badge, HP bar, production line, pointer); city name in the selection panel; windmill sails, waving flags, chimney smoke, pine tree variant; rounded health bars. **Texts:** 3 new keys in German and Polish (885 total each). **Tests:** `simtest` Test 6d (borders, refused/accepted order, save/load, AI wars, 0 violations, 8-AI run) and Test 6e (roads + speed). | Yes: syntax checks pass; `simtest` all 72 checks pass (Test 6d: 12 AI war pairs within 7 minutes, 0 border violations, 0 AI errors; Test 6e: road speed ratio 1.15); `langcheck` passes (885/885 in both languages); browser at 1440×900: menu, setup, map card grid, Europe — Nations picked → 8 players and border hint, Diplomacy panel shows the borders note, Declare War opens the border (move accepted) while a move at peace is refused, Continental match with territory tint + borders, dirt roads, city banner, windmill sails, minimap tint; touch mode (500 px, touch layout): map button (40 px, hidden select) opens the card grid (1 column, scrolls), picking Europe — Nations updates the button, description and 8 slots and closes the modal; screenshots `shots/new_menu.png`, `shots/new_setup.png`, `shots/new_picker.png`, `shots/mobile_picker.png`, `shots/mobile_setup_nations.png`, `shots/nations_new.png`, `shots/diplomacy_hint.png`, `shots/continental_roads2.png` |

| 9 | 2026-12-20 | GitHub publication and project page. Game entry moved from `index.html` to `game.html`; new landing page (`index.html`, `landing.css`, `assets/site/`): hero with gameplay screenshot, content stats, ten feature cards, Europe — Nations section, screenshot gallery, eight civilization cards, how-to-play steps, controls table, local run steps, credits footer. New `README.md`, `LICENSE` (MIT), `CREDITS.md`, `assets/fonts/LICENSE.txt`, `.gitignore` (keeps local `shots/` out of git), `.nojekyll`. Private-data scan of all text files found no keys, tokens, e-mail addresses, home paths or chat identifiers. Published to <https://github.com/Lennart1156/ember-crown> with GitHub Pages from the root of `main`. | Yes: `/` serves the landing page and its Play button opens `/game.html` with the game menu; checked at 1440×900 and 390×844: all 8 images load, Cinzel and EB Garamond load, 33 mask icons draw, no horizontal overflow, no console errors; touch mode at 880×500 starts a match with the touch HUD |
| 10 | 2026-12-20 | Made-by credit for Lennart1156 and Freebuff 🤞: game main menu footer (`src/ui.js` `.menu-foot .byline`, `style.css`), landing page footer (`index.html`, `landing.css`), `README.md`, `CREDITS.md`, `ARCHITECTURE.md`, `HANDOFF.md`. One new text key "Made by Lennart1156 and Freebuff" in German ("Hergestellt von Lennart1156 und Freebuff") and Polish ("Stworzone przez Lennart1156 i Freebuff"); `tools/langkeys.json` rebuilt (886 keys). The game interface keeps text only (no emoji, per phase 6); the 🤞 sign is on the landing page, README and CREDITS. | Yes: `langcheck` passes 886/886 in both languages, syntax checks pass; browser at 1440×900: landing footer shows "Made by Lennart1156 and Freebuff 🤞" and the new legal line, main menu footer shows the byline in English, German and Polish, no console errors |

| 11 | 2026-12-20 | Graphics upgrade: new `src/buildingart.js` (all 21 building types in a hand-painted look: stone plinths, timber/stone walls, tiled roofs, lit windows, team colours, layered shadows, ink outlines; animated mill sails, farm crops by stored food, forge glow, flags) and `src/unitart.js` (all 31 unit types: villagers with tools and loads, infantry with shields and weapons, archers and crossbows, cavalry with horses, siege engines, ships, trade cart). `src/renderer.js` calls both modules, draws richer trees (tiered pines, broadleaf canopies with sunlit crown and rim, ground shadows), replaces the light-blue tile-step realm border with a soft colour wash and smooth dark rim (`_territory`, `_territoryData`), adds a warm sun glow, a deep-sea background colour outside the map, and fixes the placement ghost offset. `src/terrain.js` repainted: stronger coast warp (smooth shore, no tile squares), tile-grid mosaic removed, soft organic field plots instead of rectangles, softer hill/mountain relief, calmer deep water. Landing page and README images refreshed (`assets/site/` hero, town, realm, nations, touch, og). No text keys changed. | Yes: `node --check` passes for all four modules; in-page art self-test draws all 21 buildings (farm at three food levels) and all 31 unit types with 0 errors; browser at 1440×900: fresh match start, built-up town, town selected, placement ghost, ships, Europe — Nations (8 players, seed 424242) all draw with no console errors; realm border no longer steps along tiles; draw cost 1.1 ms per frame at overview zoom; terrain paint 1.26 s on 88×88 |
| 12 | 2026-12-20 | Animation fix. `src/unitart.js`: animation phases use the real frame clock plus a per-unit id offset instead of `animT * 7` (the old phase grew with game time, so sprites jittered faster and faster as the match went on). `drawUnitArt(ctx, u, def, p, time, anim)` takes a frame state from the renderer. `src/renderer.js`: new `_updateAnim(g, time, dt)` tracks per unit the smoothed movement speed (`sm`), a 0.36 s attack pulse (`atkT`, started when `u.cd` jumps back to the full reload) and distance rolled (`roll`); `draw` uses its `dt` argument again. Walk cycles (villagers, infantry, archers), horse gaits, rider bob, oars and the stern wake now play only while a unit really moves; idle units stand still and only breathe (small body bob, tail sway, gentle ship rock). Attack pulses drive spear and lance thrusts, sword swings, bow release kick, catapult and trebuchet arm snap, ram log pound and mounted weapon thrust. Working villagers still swing tools in real time. Wheels of trade carts, catapults, trebuchets, rams and siege towers now spin with the distance rolled. No text keys changed. | Yes: `node --check` passes for `src/unitart.js` and `src/renderer.js`; browser at 1440×900 (preview host, cache disabled): idle units show `sm` 0 and a moving villager `sm` 1 with `roll` rising 87 → 117.9 px, two attack pulses fire with `atkT` up to 0.36 s (reload 1.42 s) and the target takes damage, all 21 unit types of every class draw with no console errors; zoomed frames 180 ms apart show moving villagers changing stride and position while idle units stay in place |
| 13 | 2026-12-20 | Speed 1.25× and no third-party assets. `src/main.js`: `SPEEDS = [0.75, 1, 1.25, 1.5, 2]`. `src/ui.js`: setup screen has the new option "Quick (1.25×)" (DE "Zügig (1,25×)", PL "Żwawo (1,25×)"); the speed button shows the current speed from `g.speed` (`1.25×`). Copyright cleanup: the third-party fonts (Cinzel, EB Garamond, SIL OFL) and icons (game-icons.net, CC BY 3.0) were removed. New `tools/makeicons.mjs` draws all 155 SVG icons from simple geometric shapes; `assets/icons/*.svg` were rebuilt and `assets/icons/CREDITS.txt` and `assets/fonts/` deleted. `style.css` and `landing.css` use system serif stacks only (Palatino / Book Antiqua / Palatino Linotype, Georgia, serif); canvas labels in `src/renderer.js` and `src/terrain.js` use the same stack. Menu footer credit line is now "All icons, art and sounds are original work made for this game." (DE/PL translated); landing footer, `CREDITS.md`, `README.md`, `ARCHITECTURE.md`, `HANDOFF.md`, `src/icons.js` comment updated. `tools/langkeys.json` rebuilt (888 keys). `package.json` version 1.1.0. GitHub releases v1.0.0 and v1.1.0 published. | Yes: `node --check` passes for all `src/*.js` and `tools/*.mjs`; `langcheck` passes 888/888 in DE and PL; icon contact sheet of all 155 icons checked by eye; browser at 1440×900 (preview host, cache disabled): menu and skirmish setup draw with system fonts (0 web fonts loaded), setup speed list shows 0.75 / 1 / 1.25 / 1.5 / 2, speed button cycles `1× → 1.25× → 1.5× → 2× → 0.75× → 1×`, at 1.25× game time advanced 1.24 s per real second, in-game HUD icons and landing page draw, no console errors |
| 14 | 2026-12-20 | **AI naval invasions.** New module `src/ainaval.js` (naval strategy, dock placement, transport loading and sailing, escorts, landing, invasion), wired into `src/ai.js` (planning before economy spending, actions where the old dock loop was). Strategy: land route vs open sea reachability (`navalGeo`, `isLandReachable`, `coastApproach`, `pickTarget`), resources and island wood shortage, army size and population reserve for the fleet. Docks: coastal site scoring (`findDockSite`), rebuild after loss, open-sea check so a dock never seals its own harbour; ships spawn on open mooring water (`findMusterSpots`). Transports: soldiers picked by mixed-arms score, loaded per ship through `g.act` orders, capacity 10 respected, ownership checked, ship loss cleans cargo and frees population, AI reorganises after a lost transport. Escorts: threat evaluation (`evalNavalThreat`) counts enemy warships and loaded transports, assigns wanted escorts, avoids needless fights, retreats when outmatched. Landing: `findLandingSpot` scores target land mass, distance, open ground, enemy towers and armies, resources and terrain, and skips unexplored coast; the mooring water tile must touch only the target land mass and the landing tile must touch open water; the unload order carries the beachhead (`ax`, `ay`) and `unloadTransport` puts troops ashore only on the land mass of that point, and every loaded ship must sit within 1.7 tiles of the mooring tile before unloading; a landed force that cannot move or fight for a minute is counted as a failed landing so the next, bigger wave can sail; assault targets town centres, military buildings and defences only, regroups on the beachhead, reinforces survivors and counts a foothold. Fog: AI memory only stores visible enemy units and buildings. Personalities (aggressive, defensive, economic, expansionist, balanced) and difficulties (easy, normal, hard, expert) change wave size, escorts, preparation and reaction speed; no free resources. **Fixes found on the way:** `sim.js` `panicRelocate` no longer teleports units away from a fight across water; `pathfind.js` `reachableGoal` + `processPathQueue` fallback for unreachable pocket tiles; `sim.js` `findNearestResource` ignores resources not adjacent to own reachable land and never sends villagers into another realm; `game.js` starting units and `findFreeSpotNear` keep spawns inside the owner's realm on bordered maps; `ai.js` `wouldSeal` no longer accepts placements that cut off land; `ai.js` worker ratios and military cap keep enough wood, population and gold for the fleet; `game.js` AI peace acceptance no longer lets a winning aggressive ruler accept a truce loop. **Tests:** `simtest` Test 7 (dock, transport, loading, capacity, save/load with units aboard, unloading, ship loss), Test 7b (escorts, fog, landing, personalities, difficulty), Test 8 (four seeded AI-vs-AI matches on Islands and Archipelago reach conquest by sea, zero AI errors, cargo consistent), Test 9 (three-ruler Islands match: a wave whose target is wiped out mid-voyage retargets a living enemy instead of stalling). Audit pass: fixed the eliminated-target naval deadlock (target lock and regroup release troops when the target falls), added `fails` to the naval state initialisers, simplified the AI peace-acceptance rule in `game.js` (a clearly winning ruler does not sign peace; aggressive rulers sign only when clearly outmatched), removed an unused import. **Browser check follow-up:** a landing wave could unload troops on a stray islet across a narrow channel (loose 3.4-tile arrival range plus nearest-shore unload), where the force stood still forever; fixed with the mooring/shore rules above, the beachhead land-mass mask in `unloadTransport`, and the stranded-force fallback, plus a regression check in Test 8 (every landed wave stands on the enemy home island). 130 checks in total. | Yes: `node --check` passes for `src/ainaval.js`, `src/ai.js`, `src/game.js`, `src/sim.js`, `src/pathfind.js` and `tools/simtest.mjs`; `langcheck` passes (888/888 in DE and PL, no new text keys); `simtest` all 130 checks pass: Islands 777 hard aggressive vs normal defensive conquest by P0 at 1676 s, Islands 2026 normal expansionist vs normal economic conquest by P1 at 1548 s, Archipelago 777 balanced vs balanced conquest by P0 at 1977 s, Archipelago 1234 balanced vs balanced conquest by P1 at 1690 s, all with 0 AI errors and every landed wave on the enemy island |

| 15 | 2026-12-20 | **Advanced rally point system.** Production buildings (`town_center`, `barracks`, `archery_range`, `stable`, `siege_workshop`, `dock`) keep an independent rally point `b.rally` with five order types: move, defend location, gather resource, guard a building, join an army. `Game.act` actions `rally` and `armyCreate` validate ownership and targets; `g.armies` holds player armies (`Form Army`), anchors update every tick in `updateArmies`, empty armies dissolve with a warning. `applyRally` in `src/sim.js` gives newly produced units their building's order: villagers/fishing boats gather, soldiers move/defend/guard/join, ships sail to naval points; guard/defend/army arrivals end in `stance: 'guard'` at their post. Unreachable destinations snap to the nearest reachable tile or stop with a clear warning (`rallyResolveGoal`, `rallyNoPathFallback`, `armyUnreachable`; gather fallback and warnings in `updateGather`); warships no longer chase land animals (`findEnemyTarget`). Interface: Rally Point command column with mode buttons, pick hints and tooltips, live rally summary in the selection panel, right-click map assignment (ground moves, resource gathers, own building guards, army soldier joins, Shift+right-click defends), crosshair pick cursor, world-space dashed line + pennant/ring markers for own rallies and minimap dots. Rally points and armies are saved/loaded and synced in host snapshots through `Game.act`. 53 new texts in German and Polish (941 total; `langkeys.json` rebuilt). Tests: `simtest` Test 10 (set/change/remove, villagers, infantry move/guard/defend/army, three buildings at once, save/load, dock warship, unreachable deep-sea warning) and Test 11 (guest commands through host `g.act` + snapshots). | Yes: `node --check` passes for all changed files; `simtest` all 194 checks pass; `langcheck` passes 941/941 in DE and PL; browser (preview host): Town Center selected shows Train Units + Rally Point column, Move pick sets a move rally, right-click tree sets Gather Wood, produced villager follows the gather rally, Form Army creates Army 1, Join Army 1 rally shows in the panel and selection summary, marker drawn on the map; screenshot `shots/rally_ui.png` |
| 16 | 2026-12-20 | **Advanced road-aware pathfinding.** `src/pathfind.js` `find()` takes `hScale` (smallest tile cost of the grid) so the octile heuristic stays admissible with discounted road tiles. `Game.pathGrid(owner, cls)` in `src/game.js` builds a cached weighted cost grid per realm and unit class: `terrain cost * class terrain modifier / road speed` on that realm's own road tiles, with closed foreign realms (from `landCostFor`), blocked terrain, buildings, resources, mountains and water at 0; ships use the water grid. `PATH_MODS`, `PATH_MOD_SCALE = { villager: 0.6, trade: 0.6 }` and `PATH_RULES` (heuristic weight, `switchMargin = 0.05`) live in `src/config.js`. Costs are cached per `pathEpoch`; road rebuilds, diplomacy changes (`setRel`), gates and blocked tiles bump epochs; `invalidatePaths(route, rect)` marks changed road/border areas for replanning. `src/sim.js` `processPathQueue` uses the weighted grid for every unit class, keeps string-pulling smoothing only when the shortcut is not more expensive (so units stay on roads), and adds route hysteresis: after a road/border change, moving military units near the changed area queue a replan, which replaces the current route only when the new route is at least 5% cheaper or the old route became blocked/closed; villagers/builders get a fresh road-aware path every trip and replan when their route is invalid. Formation slots, path following, collision separation and road speed (`roadMult`) are unchanged; AI armies and villagers use the same path requests. No new text keys. Tests: `simtest` Test 12 (30 checks). | Yes: `node --check` passes for all `src/*.js` and `tools/*.mjs`; `simtest` all 224 checks pass (including all existing Tests 1–11 and the new Test 12; Test 12 measures simulated travel time: plain 10.87 s vs 1-tile road detour 9.90 s; mixed-terrain road 9.87 s vs 11.80 s; border peace 15.60 s vs open 11.90 s; compact road detour 18.17 s vs plain 19.70 s; large 144×144 map 58.77 s vs plain 66.03 s; villagers deliver 27.30 s vs 28.53 s; AI army 9.57 s vs 10.50 s); `langcheck` passes 941/941 in both languages |
| 17 | 2026-12-20 | **Civilization balance system.** Per-player statistics live in `player.stats` and are saved/loaded: resources gathered/spent (spent = `pay` minus `refund`), villagers and military units produced (starting units excluded), buildings constructed, age completion times, technologies researched, military losses, final/peak military strength, trade income, controlled territory (building influence on normal maps, kingdom borders on Europe — Nations), unique units and unique technologies. Fixes: `Game` constructor now calls `computeBonus` and adds `startBonus` before starting settlement/units, so civilization and difficulty bonuses apply from the first second (and start with the correct stats); `pickTradeRoute` compares the linear distance with `BALANCE.tradeMinDist * TS` so trade routes actually pay gold. New `tools/balance.mjs`: deterministic matrix of 9 two-player scenarios plus the 8-player Europe — Nations scenario (57 matches with repeats), covering 8 map types, sizes 64/88/112/144, all 5 AI personalities, all 4 difficulties and starting resources 100/200/400/1000; side swaps, fixed seeds, timeout handling, determinism check (`--verify`), worker mode, JSON output and readable `BALANCE_REPORT.md`. Report covers winner, duration, civilization, all requested statistics, decisive win rates (timeouts are draws), scenario coverage, unique-unit static value/cost and usage study, economic-bonus study, unique-tech study, age progression and adjustment reasons. Current 57-match findings: high decisive win rates Kaldmark (70%, 7/10), Edenmoor (67%, 6/9), Valdoria (67%, 6/9); low Thalassara (20%, 2/10); excessive-economy flags Valdoria (115% of field gathering) and Edenmoor (128%); no overpowered or underpowered unique unit, all eight underused because the AI rarely holds 300 stone for a Castle; weak-tech review Thalassara (naval-dependent), Aurelia (trade-dependent), Grimhold (defensive); Luminar reaches Age IV later than the field (1612s vs 1385s). Adjustments kept in `BALANCE_TEST.adjustments` with current evidence: Aurelia market 0.85 without hidden research bonus, Thalassara food 1.12 / dock 0.65 / Deep Sea Masters 350, Luminar research 1.25, Edenmoor United Provinces 500; Kaldmark and Valdoria stay at original values (earlier test edits reverted). `tools/simtest.mjs` Test 13 covers statistics hooks, save/load, active bonuses at match start, trade route gold and Aurelia's trade bonus, 57-match matrix, deterministic repeats, report sections and all eight civilizations; full AI matches use the same civilization on both seats (Kaldmark) and 96-tile plains maps to test AI traits after the bonus fix. | Yes: `node --check` passes for all `src/*.js` and `tools/*.mjs`; `simtest` 245 checks pass; `langcheck` 941/941 in German and Polish; `balance` 57 matches completed in 323s with determinism PASS and `BALANCE_REPORT.md` generated; `package.json` version 1.2.0; GitHub release v1.2.0 published with tag `v1.2.0` |
| 18 | 2026-12-20 | **Branding update to Caldrith: The Ages of Civilization.** New dark-stone and antique-gold SVG emblem and favicon (`assets/brand/caldrith-mark.svg`, `assets/brand/favicon.svg`); main menu title plaque with CALDRITH over THE AGES OF CIVILIZATION; landing page hero, header, footer, metadata and favicon; translated UI strings, DE/PL dictionaries and `tools/langkeys.json`; docs, package metadata, tool comments and balance report heading. Internal `ec_*` storage keys, save format, multiplayer protocol, gameplay, balance and the existing repository/Pages URLs stay unchanged for compatibility. | Yes: `langcheck` 939/939 in DE and PL; `simtest` ALL CHECKS PASSED; `node --check` passes; repository search finds old name only in retained repository/Pages URLs and historical log rows; browser checks: landing metadata/favicon/images, main menu, settings, campaign, exit modal, DE/PL/EN switch, local two-player lobby and match, single-player match, pause, save, quit and load, 0 console errors; new menu/OG images saved |

## 14. Open items and next phase

1. **Browser pass for the remaining map types** (Archipelago, Desert, Forest, Plains, Rivers, Lakes, Mixed) at Medium and Large size; the first pass covered Continental, Islands, Mountains and Europe.
2. **Large maps** (112 and 144 tiles) in the map generation test and in one AI match.
3. **Balance follow-up** after the first full study (`BALANCE_REPORT.md`, phase 17): run more repeats with fresh seeds and review AI access to late-game unique units and unique technologies (Castle stone cost, Age IV Town Center techs).
4. **Campaign re-check** for all 6 chapters after the AI changes; chapter III (islands) needs the player fleet plan.
5. **Online multiplayer end-to-end** test over two browsers through the WebSocket relay.
6. **Audio and fullscreen** check by hand.
7. **Trade carts and trade ships**: Done in phase 17 (`simtest` Test 13 checks route gold income, trade-income statistics and Aurelia's trade bonus).
8. **Wonder and economic victories**: dedicated tests (build time, gold target).
9. **Autosave** and save slot management check.
10. **Real phone and tablet check** (Android Chrome, iOS Safari): the touch controls and mobile layout were checked in a desktop browser tab with Pointer Events, not on a physical device. Check landscape and portrait, notch safe areas, performance with 8 players, audio unlock after the first tap and fullscreen.
11. **Proofreading of the German and Polish texts** by native speakers (the translations cover every key, but style and some terms may need polish).
12. **Wide desktop layout check** (900 px and wider) of the new aged interface by eye: done for the main menu, setup, map picker, nations and Continental match, Diplomacy panel at 1440×900 in phase 8; still worth a look at other panels (tech tree, editor, campaign, multiplayer) on wide screens.
13. **Army groups follow-up**: named armies live in the save file and sync in snapshots, but there is no rename or disband button yet; an army dissolves automatically when its last soldier falls.
14. **Easy vs easy naval matches on some seeds** can stall for a long time (weak economy, many repelled raids); normal, hard and expert matches tested so far end in conquest.

## 15. Rules for this project

- Do not simplify mechanics to go faster. Do not remove complex systems because they are hard.
- All balance numbers stay in `src/config.js`.
- The simulation stays deterministic and free of DOM code.
- Every phase must leave the game playable and `node tools/simtest.mjs` passing.
- New player-visible text goes through `t('...')` in the source files (or into `src/config.js` / `src/campaign.js` data). Add the German and Polish text to `src/lang/de.js` and `src/lang/pl.js`, then run `node tools/langcheck.mjs --emit` and `node tools/langcheck.mjs`.
- Only report behaviour that was seen in a test or in the browser.
- Publishing: the repo is <https://github.com/Lennart1156/caldrith> and GitHub Pages serves the root of `main` at <https://lennart1156.github.io/caldrith/>. `index.html` + `landing.css` = landing page, `game.html` = Classic RTS, `strategy.html` = Grand Strategy (one unified dynamic 2D/3D world map), curated images in `assets/site/` (raw `shots/` stays local). After every prompt that changes the project, commit and push to `main` so the repository and the live page stay current.
- Grand Strategy rules: keep the simulation in `src/grandstrategy/*` free of DOM access; route player and AI actions through validated commands/helpers; never read or write Classic RTS save keys (`ec_*`) from Grand Strategy; keep 2D and 3D on the same state and saves; after changing visible GS text run `node tools/langcheck.mjs --emit` and `node tools/langcheck.mjs`; run `node tools/gstest.mjs` as well as the Classic RTS checks.

---

## 16. Grand Strategy (v1.4.0, save schema 2)

Menu entries: **Classic RTS** (unchanged `game.html`) and **Grand Strategy** (`strategy.html`; one unified 2D/3D world map; `?mode=3d` / `gs-3d` accepted only for old links).

### 16.1 World, data and simulation

| Feature | Impl. | Testing |
|---|---|---|
| 8 realms (Iberia, Francia, Britannia, Germania, Italia, Byzantium, Scandinavia, Rus) with rulers, heirs, dynasties, cultures, religions, governments, traits | Done | Verified (`gstest`; browser 2D map labels and panels) |
| **96 provinces (12 per realm)** grown over a 160×100 raster of the Classic RTS Europe land function, with polygons, adjacency, coasts, islands and sea crossings; all 64 earlier provinces and capitals kept | Done | Verified (`gstest` world map checks: 96 provinces, 12 per realm, `validateWorld` 0 errors; browser live state 96 provinces) |
| 11 scenarios, world seed, Observer Mode, start screen with 8 country cards and URL auto-start | Done | Verified (`gstest` world/AI runs; browser auto-start, earlier start screen checks) |
| Authoritative `dispatchCommand(playerId, command)` validating ownership, permissions, costs, queues, targets, doctrines, rivalries, independence, treaties and peace terms | Done | Verified (`gstest`: invalid commands rejected without changing state; commands used through the suite) |
| Daily/monthly/yearly scheduler: construction, research/focus, military, collapse, AI, budget, society drift, politics, ruler lifecycle, diplomacy month, war scores, yearly stats, map snapshots and victory | Done | Verified (`gstest` economy/politics/military/diplomacy/history tests and long simulations; browser live date, budget and events) |
| Deterministic seeded RNG/hash world and AI | Done | Verified (`gstest` deterministic repeats; long simulations) |
| Collapse: fully occupied realm with no army for 365 days collapses; cleanup of defeated realms | Done | Verified (`gstest` collapse/peace checks and long AI runs) |
| Victory achievements and `checkVictory` | Partial | Runs in long simulations; thresholds in `simulation.js` are still not fully aligned with the descriptive text in `GS_VICTORIES`; no dedicated per-condition victory test |
| 9 resources, dynamic market, **14 province buildings** (new Bridges requiring a road, Public Granaries), construction queue/cancel/priority, direct development, industry | Done | Verified (`gstest` economy/construction/building checks; structure and decisions in browser) |
| **8 estates**, 8 governments, 12 law categories × 3 options, cultural/religious policies, 10 traits, 8 advisor roles, **30 technologies** (6 new), **37 national focuses**, **13 decisions** (incl. Convene the Estates, War Taxes, Raise Customs Duties), **17 events** (5 new families + more trigger aliases), rulers/heirs/succession | Done | Verified (`gstest` politics, decisions, events, triggers, estate checks; browser event choice, decisions panel text, military/court/research panel content) |
| **Rulers:** alignment (5 types) affecting modifiers, ruler chronicle/lineage, child-ruler regency ending at 16, succession disputes for elective/weak successions, dynasty and family | Done | Verified (`gstest` regency creation/modifiers/end, contested succession creation/expiry, lineage; browser Court shows alignment and ruler chronicle) |
| **Research catch-up** (`techLag`, bounded +15%) and real tech effects | Done | Verified (`gstest` lag bonus and food/popGrowth modifier effects) |
| **Diplomacy:** relations, trust, non-aggression, trade, alliance, **defensive pact**, **federation**, military access, royal marriages, guarantees, vassals, war declarations with war goals, peace conferences, truces, war exhaustion | Done | Verified (`gstest` treaty acceptance, call to arms, peace terms/transfer, war objective; browser Diplomacy buttons present) |
| **Rivalries, broken-treaty memories, world tension, vassal liberty desire and independence wars** | Done | Verified (`gstest` set/end rivalry, memory creation/penalty, tension rise, vassal declaration of independence and broken-oath memory; browser Diplomacy tension and buttons) |
| **Military:** 7 army templates, recruitment/disband, generals with XP/skill/traits, 4 doctrines with cost and 180-day cooldown, army equipment/experience, movement, battles, occupation (separate from ownership), **frontline assignment/stances**, attrition/supply; fleets, admirals, sea crossings | Done | Verified (`gstest` military checks, doctrine command/cooldown/modifiers, general XP, frontline create/assign/unassign/delete, long wars and peace transfers; browser Military shows doctrine, equipment, frontline controls) |
| **Society and population:** living standard, unemployment, literacy, industry, climate zone/temperature, monthly drift, LS/unemployment-sensitive growth and neighbouring migration, urbanisation, disease/migration events | Done | Verified (`gstest` initial/bounded values, climate, urban disease/migration triggers, population bounds in long runs; browser Population shows real values) |
| **Historical maps and statistics:** yearly stats incl. living standard, literacy rate, influence, legitimacy, world tension; yearly `mapHistory` owner+controller snapshots (max 240); historical map view drives 2D styles and 3D terrain while simulation stays live | Done | Verified (`gstest` snapshots, effective owner, 2D/3D colour changes, stats; browser year selector, **Show on map** legend `Historical map: 1066`, **Return to live map** resets to null) |
| **AI:** 8 independent realms, **12 personalities** (new `technological`, `stability`), **long-term goals** kept 2 years (top 3), doctrine selection, auto frontline creation/defence, goal-aware construction/research/war, no free resources | Done | Verified (`gstest` goals/personalities/doctrine after 70 days, long simulations, diplomacy/war checks) |
| Intelligence (network/counter, invest), notifications, history log, yearly statistics, rankings | Done | Verified (`gstest` panels/commands; browser intelligence panel button exists) |

### 16.2 Interface and localisation

| Feature | Impl. | Testing |
|---|---|---|
| **Unified 2D/3D world map** with one camera: flat orthographic 2D preset, tilted perspective 3D preset, continuous projection/relief blend, hysteresis (enter `dist ≤ 2.05 && pitch ≤ 1.24`, exit `dist ≥ 2.75 || pitch ≥ 1.40`), smooth preset goals, configurable limits, LOD, colliding labels, resizable/collapsible HUD | Done | Verified (`gstest` blend/hysteresis/smoothness/limits; browser 3D toggle reached mode 3d/blend 1/perspective and 2D returned blend toward 0; 3D world rendered, screenshot reviewed) |
| **Scene:** terrain relief, water, rivers/lakes (deterministic), roads, borders, markers, animated army movement, day/season lighting, clouds, sun shadow maps, atmosphere | Done | Verified (`gstest` river network/LOD/road geometry/terrain mesh/water/clouds; browser 3D render without console errors; shadows not visually benchmarked in this pass) |
| **Picking in both views:** exact orthographic 2D ray and tilted 3D relief march, shared province ids, read-only renderer | Done | Verified (`gstest` picking returns capital in 2D and capital/adjacent province in 3D; renderer has no command path) |
| **WebGL2 missing/init failure/context loss → 2D fallback:** **Continue with 2D map**, **Retry 3D view**, simulation and saves unchanged | Done | Code path in `ui.js`; fallback was browser-verified in 1.3.0 for the old renderer, not re-triggered in the 1.4.0 pass (context-loss text/retry controls exist in the unified UI) |
| **2D map layer:** 23 map modes with legends (new Research, Influence), borders, occupation, markers, deterministic rivers/lakes, search, minimap, pan/zoom, historical-year note | Done | Verified (`gstest` all 23 modes produce styles and legends, historical styles; browser map mode dropdown lists 23 options, History panel show/live works) |
| 20 realm panels + province inspector (climate/temperature, living standard, literacy, unemployment, industry, terrain, owner/controller, culture, religion, development, income, supply, neighbours, forces, buildings, develop, inspect realm) | Done | Verified (`gstest` all 20 panels + province panel render; browser all panels opened, new Military/Court/Diplomacy/Population/History/Decisions content present) |
| Topbar live values, pause/speed 1–5, event modal auto-pause and choices, saves modal, settings (view, graphics, language, mods), help, notifications, toasts | Done | Verified in browser: pause/speed, event choices, settings mod load/remove, historical map action, language switch |
| Separate saves `gs_save_1..6`, `gs_save_auto`, `gs_save_quick`, settings `gs_settings`; **schema 2** migration from schema 0/1, camera/map-mode/history persistence, corrupt-save reporting, 2D/3D shared saves; Classic RTS `ec_*` untouched | Done | Verified (`gstest` metadata/camera/historyYear restore, schema 0 and schema 1 migration with baseline map history and 8 estates/society fields, corrupt saves, deterministic resume; browser earlier save/load, not re-clicked in 1.4.0) |
| Classic RTS menu mode row (**two entries: Classic RTS + Grand Strategy**) and untouched Classic RTS | Done | Menu source verified; Classic RTS `simtest` ALL CHECKS PASSED; `balance` 57-match run wrote report with determinism PASS |
| **Modding:** validated JSON packs (`caldrith-gs-mod/1`), runtime add/replace for techs/focuses/events/decisions/buildings/templates/mapModes, boot sections terrains/governments/estates/laws/victories, transactional rollback, Settings loader, `localStorage.gs_mods` + `loadBootMods()` | Done | Verified (`modtest` 244/244; browser: test tech pack loaded, listed in Settings, appeared in Research, survived reload via boot loader, removed and storage cleared) |
| Every new visible string uses `t()`; English, Deutsch, Polski with matching placeholders | Done | Verified (`langcheck`: 2,311 keys, DE/PL 0 missing, 0 extra, 0 placeholder mismatches; browser DE and PL Military/Court strings rendered) |
| DE/PL proofreading by a native speaker | Partial | Machine coverage verified; professional proofreading not done |
| Responsive/mobile layout, UI scale, text size, colourblind palette | Done | Partial: earlier 384 px mobile layout screenshot; this pass used a narrow ~386 px preview viewport and showed panels/HUD stacked; not all interactions clicked; no real phone/tablet test |

### 16.3 Unified 2D/3D world map status (details in WORLD_MAP_STATUS.md)

| Feature | Impl. | Testing |
|---|---|---|
| Real WebGL2 unified renderer over shared state: terrain mesh, water, cloud/sky, shadow pass, borders, highlight, markers, routes, rivers/lakes, roads, colliding labels, blended camera, debug stats | Done | Verified (`gstest` helpers; browser 3D world rendered, camera mode/perspective/blend checked, no console errors; screenshot reviewed at narrow viewport) |
| Camera persistence in `settings.camera` and save metadata; loading restores camera and map mode | Done | Verified (`gstest` save metadata/restored state; camera state helpers `getState`/`setState`) |
| Fast camera movements / hysteresis stability | Done | Verified by `gstest` hysteresis and smooth-preset checks; not stress-tested with rapid manual gestures in the browser |
| Shadows, atmosphere, day/season lighting, clouds | Done | Implemented in renderer/materials; geometry/presets tested in Node; visual quality not benchmarked across presets |
| Quality presets Low/Medium/High, water quality, effects, render distance, label density, resolution scale, route/label/border toggles | Done | Code present and `resolveGraphics` unit-tested; not individually exercised in the 1.4 browser pass |
| Real-device touch gestures and GPU/CPU performance on low-end hardware | Open | Not tested; touch handlers exist; no benchmark in the 1.4 pass |

### 16.4 Tests run (final pass, 2026-12-21)

- `node --check` on every `src/**/*.js` and `tools/*.mjs`: no syntax failures.
- `node tools/gstest.mjs`: **223 passed, 0 failed**, exit 0.
- `node tools/modtest.mjs`: **244 passed, 0 failed**, exit 0.
- `node tools/langcheck.mjs`: **2,311 keys**, DE 2,311/2,311, PL 2,311/2,311, 0 missing, 0 extra, 0 placeholder mismatches, PASS.
- `node tools/simtest.mjs`: **ALL CHECKS PASSED**, exit 0.
- `node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md --verify`: 57 matches completed, determinism check PASS, `BALANCE_REPORT.md` rewritten (231.9 s for matches). The captured log ends after “Report written to BALANCE_REPORT.md” and does not show a final verify pass/fail line, so verify status is not confirmed from the log.
- Browser preview (Cloud Chromium via preview hostname, narrow viewport ~386 px, `strategy.html?auto=1&scenario=fractured_kingdoms&country=iberia&seed=1066`): boot with `#gsApp`, 96 provinces, no console errors; all 20 panels opened and rendered; Military doctrine/equipment/frontline controls, Court alignment + ruler chronicle, Diplomacy tension/defensive pact/federation/declare rivalry, Population real society values, History historical-map controls, Decisions new entries; **3D** button reached `viewMode 3d`, blend 1, perspective, active WebGL and rendered the 3D world (screenshot reviewed); **2D** returned blend toward 0; historical year 1066 set `historyYear`, legend showed `Historical map: 1066`, **Return to live map** reset it; DE and PL panel strings rendered; mod loader loaded a JSON tech pack, showed it in Settings, added it to Research, survived reload (`window.__gsMods.mods` contained it) and removed cleanly; screenshots `shots/gs-140-main.png` and `shots/gs-140-3d.png` (workspace only).
- Not run / not verified in this pass: wide desktop (≥900 px) visual review after 1.4 UI changes; real mobile/tablet or touch gestures; WebGL context-loss/disable retry flow in the browser; 3D preset visuals; all panel buttons clicked; manual 3D camera drag/wheel/pinch; save/load clicked through the UI; native-speaker proofreading; multi-seed Grand Strategy balance matrix.

### 16.5 Open items and next steps

1. Re-verify the 1.4.0 interface and unified map on wide desktop viewports and real touch devices, including the 2D fallback/context-loss flow, 3D graphics presets and sustained performance.
2. Grow the world further from 96 toward the upper end of the 80–120 target only if province density stays readable and AI performance holds.
3. Align every victory condition's descriptive text (`GS_VICTORIES`) with the exact thresholds in `simulation.js` and add dedicated tests for each condition (thresholds were tuned for the older, smaller world).
4. Run a proper Grand Strategy multi-seed, all-country balance matrix on 96 provinces and record fresh opening-budget and 15-year observer tables in `GRAND_STRATEGY_BALANCE.md`.
5. Add late-game gold sinks / diminishing returns for rich AI economies and review tight feudal openings after the province-count change.
6. Proofread German and Polish Grand Strategy text, especially generated event/advisor/tooltip text.
7. Optional save export/import UI using existing `exportSave`/`importSave` helpers; multiplayer and cloud saves for Grand Strategy remain out of scope for 1.4.0.

### 16.6 Document map

[GRAND_STRATEGY_DESIGN.md](GRAND_STRATEGY_DESIGN.md) · [GRAND_STRATEGY_ARCHITECTURE.md](GRAND_STRATEGY_ARCHITECTURE.md) · [GRAND_STRATEGY_BALANCE.md](GRAND_STRATEGY_BALANCE.md) · [AI_DESIGN.md](AI_DESIGN.md) · [WORLD_MAP_STATUS.md](WORLD_MAP_STATUS.md) · [MODDING.md](MODDING.md)

# Caldrith — Grand Strategy Architecture

This document describes the internal structure of the Grand Strategy mode added in version 1.3.0. For Classic RTS architecture see [ARCHITECTURE.md](ARCHITECTURE.md).

## 1. Design constraints

- **Separate from Classic RTS.** Grand Strategy lives in `src/grandstrategy/` and `src/renderer3d/`, boots from `strategy.html` via `src/gs_main.js`, and uses `gs_*` storage keys. Classic RTS (`game.html`, `src/main.js`, `ec_*` keys) is not refactored.
- **No dependencies and no build.** Native ES modules; Node runs the same modules for tests.
- **One authoritative state, one command entry.** UI and AI produce commands; `dispatchCommand` validates and mutates.
- **Read-only renderers.** Both the 2D canvas and the 3D WebGL2 renderer read state; neither mutates country or province data.
- **Deterministic core.** Seeded RNG plus state hashes; no DOM access in simulation, data, AI or save modules.

## 2. Layer map

```
strategy.html
  └─ src/gs_main.js
       └─ src/grandstrategy/ui.js (app controller, RAF loop, input, modals, settings)
            ├─ ui_panels.js   (20 panels, province inspector, topbar, modals)
            ├─ ui_map2d.js    (Canvas 2D map, 21 map modes, minimap, legend)
            ├─ game.js        (GrandStrategyGame facade, clock, autosave)
            │    ├─ commands.js      (validated dispatchCommand)
            │    ├─ simulation.js    (initializeState, advanceDay, victory, collapse)
            │    ├─ save.js          (gs_save_*, schema migration)
            │    └─ state.js / worldmap.js / data_*.js
            │         ├─ economy.js
            │         ├─ politics.js
            │         ├─ diplomacy.js
            │         ├─ military.js
            │         └─ ai.js
            └─ src/renderer3d/renderer3d.js
                 ├─ camera.js, materials.js, terrain3d.js
                 ├─ province3d.js, picking.js, effects.js
                 └─ reads the same game.state; pixels only
```

Shared language service: `src/i18n.js` with `src/lang/de.js`, `src/lang/pl.js`. Grand Strategy modules import the same `t()` used by Classic RTS.

## 3. Data modules

- `data_countries.js`: `GS_COUNTRIES` (8 realms with `id`, `name`, `short`, `color`, `color2`, `capital`, `government`, `culture`, `religion`, `personality`, `traits`, `ruler`, `heir`, `desc`), `GS_PROVINCE_SEEDS` (64 seeds with `id`, `country`, `name`, `lon`, `lat`, `terrain`, `resource`, optional `capital`), `GS_NAMES`.
- `data_world.js`: `GS_RESOURCES` (9), `GS_TERRAINS` (5), `GS_BUILDINGS` (12), `GS_TEMPLATES` (7), `GS_GENERAL_TRAITS`, `GS_ADMIRAL_TRAITS`, `GS_CULTURES`, `GS_RELIGIONS`, `GS_POLICIES`, `GS_SCENARIOS` (11), `GS_MAP_MODES` (21), `GS_VICTORIES` (8), `GS_HELP_TOPICS`.
- `data_politics.js`: `GS_TECHS` (24), `GS_GOVERNMENTS` (8), `GS_ESTATES` (6) and `GS_ESTATE_KEYS`, `GS_LAWS` (12 categories × 3 options), `GS_TRAITS` (10), `GS_ADVISOR_ROLES` (8), `GS_FOCUSES` (25), `GS_DECISIONS` (10), `GS_EVENTS` (12).
- All display names/descriptions are English source strings passed through `t()`; `tools/langcheck.mjs` knows these registries and extracts their keys.

## 4. World generation (`worldmap.js`)

- Grid: `GRID_W = 160`, `GRID_H = 100`; lon/lat conversion helpers map longitude −14…+44 and latitude 34…70 into raster cells and normalised `0..1` coordinates.
- `buildWorld(seed)`:
  1. Samples `europeLandAt(lon, lat)` (from Classic RTS `src/mapgen.js`) per cell to classify land/sea.
  2. Places the 64 province seeds on their lon/lat cells, then grows provinces over land cells with a multi-source frontier until all land is claimed (or nearest-seed fallback), producing `cellProv` and `cellCountry` (`Int16Array`/`Int8Array`), `cellSea`.
  3. Builds per-province data: cell list, centre, normalised centre, bounds, polygon outline, `coastal`, `area`, land `neighbors` and sea `seaCrossings` (coastal provinces whose shores are close across water). The world also carries province geometry indexed both by array index and by id.
  4. `validateWorld(world)` checks counts, province areas, adjacency symmetry and island connectivity for tests.
- `getWorld(seed)` currently returns a built world (cached per seed in the module) and is attached to state as a **non-enumerable** `world` property so saves stay compact; loading reattaches it.

## 5. State (`state.js`, `simulation.js`)

`createState(opts)` builds a fresh state for `{ seed, scenarioId, playerId, observer }`:

- Meta: `schema` (`GS_SCHEMA = 1`), `gameVersion` (`1.3.0`), `seed`, `rng`, `scenarioId`, `playerId`, `observer`, `startDate`, `endDate`, `date`, `dayCount`, `paused`, `speed`, `autoSaveAt`.
- `countries`: keyed by realm id, with ruler/heir/family, government, succession, legitimacy, stability, prestige, unity, war exhaustion, corruption, administrative efficiency, treasury, nine resources, manpower, influence, culture/religion influence, laws, policies, estates, advisors/court, generals, admirals, technologies, research, focus, focus history, decisions, construction queue, modifiers, intelligence, achievements, objectives, yearly history, AI bookkeeping, defeated/collapse timers.
- `provinces`: keyed by province id, with index, owner, controller, occupation metadata, population, development, infrastructure, economy, agriculture, stability, devastation, fortification, buildings, local modifiers, buildings queue, port flag, supply capacity, terrain, resource.
- `diplomacy`: `relations`, `trust` (pair keys), `treaties`, `vassals`, `offers`, `marriages`.
- Dynamic collections: `wars`, `armies`, `fleets`, `battles`, `battleReports`, `frontlines`, `trade` (`prices`, `agreements`), `events` (`queue`, `cooldowns`), `history`, `notifications`, `stats.yearly`, `victory`, `nextId`.
- `initializeState(state, worldOverride)` normalises missing fields on old saves and reattaches the world; `rebuildDerived(state)` refreshes province geometry links and war scores.

Key exported helpers: `effectiveModifiers(state, cid)` aggregates government, traits, laws, policies, techs, active advisors, temporary modifiers and local building aggregates; `provinceOutput(state, p)` computes food, timber, stone, iron, horses, tools, cloth, salt, luxury, economy, tax, trade, supply capacity, season and weather multipliers; `provinceWeather`; `createArmy`; `countryScore`, `getRankings`, `eraOf`, date helpers, RNG (`nextRandom`) and string hash (`hashStr`).

## 6. Simulation clock (`simulation.js`, `game.js`)

- `SPEED_MS_PER_DAY = { 0: 0, 1: 260, 2: 140, 3: 80, 4: 45, 5: 22 }`.
- `GrandStrategyGame.advanceRealTime(dtMs)`: if not paused, accumulates clamped elapsed ms and calls `advanceDay` while the accumulator covers a day (max 12 days per call), then calls `afterAdvance()` which checks autosave (every 365 days) and notifies subscribers.
- `advanceDay(state)` order:
  1. increment `dayCount` and calendar date;
  2. `processConstruction` (daily progress at priority-weighted speed);
  3. `processResearchFocus` (tech/focus daily progress, completion effects);
  4. `updateMilitaryDay` (movement, sea crossings, battles, sieges, occupation, fleets, attrition);
  5. `processCollapse` (365-day fully occupied, no-army collapse);
  6. `aiTickAll` (each AI realm thinks every 12 days with a per-realm stagger);
  7. if day 1: `processMonth` (production, budget, upkeep, bankruptcy, food/manpower), `processPoliticsMonth` (estate drift, events, court, etc.), `processRulerLifecycle`, `updateWarScores`;
  8. if 1 January: `recordYearlyStats`, `checkVictory`, `cleanupDefeated`.
- `simulateDays(state, days, opts)` drives headless tests and long simulations; `stopOnVictory` is supported.

## 7. Commands (`commands.js`)

`dispatchCommand(state, playerId, command)` is the only mutation entry for player/AI actions of this kind. Time controls (`setSpeed`, `pause`, `resume`, `togglePause`) are accepted from the player or observers. For realm commands it checks:

1. command shape and string `type`;
2. player authorization: observers cannot issue realm commands, other player ids are rejected, unknown or defeated realms are rejected;
3. command-specific validation before any mutation.

Command families include:

- **Realm management**: `build`, `cancelConstruction`, `prioritizeConstruction`, `developProvince`, `changeLaw`, `setPolicy`, `changeGovernment`, `startResearch`, `startFocus`, `enactDecision`, `appointAdvisor`, `dismissAdvisor`, `investIntelligence`, `marketTrade`, `resolveEvent`, `continueAfterVictory`.
- **Military**: `recruitArmy`, `disbandArmy`, `assignGeneral`, `orderArmyMove`, `stopArmy`, `buildFleet`, `moveFleet`, `assignAdmiral`, `createFrontline`, `deleteFrontline` (plus amphibious movement through army orders).
- **Diplomacy**: `declareWar`, `improveRelations`, `sendGift`, `signTreaty`, `cancelTreaty`, `proposePeace`, `respondPeaceOffer`, `respondTreatyOffer`, `respondOffer`.
- **Time**: `setSpeed`, `pause`, `resume`, `togglePause`.

Validation examples: build checks ownership/control, coastal requirement, prerequisite building level, max level counting queued projects, provincial queue length (5) and resource cost; law/policy/tech/focus/decision ids and prerequisites are checked; requests to move armies check ownership, path, access, war state and sea transport capacity; treaties check valid type, target, existing treaty/war/truce constraints and acceptance; peace terms check that every demanded province is occupied by the proposer and owned by the target. A failed command returns `{ ok: false, reason }` with no state change. Command failures are surfaced in the UI through `t(reason)`.

## 8. Economy (`economy.js`)

- `processMonth(state)` loops provinces for owner/controller, computes output via `provinceOutput`, collects tax and trade in the national budget, runs trade agreements, pays army/fleet/admin/court/building/research/interest expenses, applies bankruptcy at treasury < −800, handles food shortages, population/manpower growth and records monthly budget snapshots plus yearly history.
- `processConstruction(state)` advances projects daily based on priority and national build-speed modifiers and finishes buildings.
- `buildingCostFor(state, c, def)` applies build-cost modifiers; `canPayCost` / `payCost` work on gold and resources; `developProvince` handles direct development; `doMarketTrade` handles buy/sell orders with dynamic prices and stock limits; `addResource` clamps stock.
- Raw building effect values are stored in `data_world.js` and applied in `applyBuildingEffects` / `effectiveModifiers` with capped aggregate multipliers inside `provinceOutput` to prevent runaway compounding.

## 9. Politics (`politics.js`)

- Estate loyalty and influence respond to laws, decisions, events and policies; low loyalty and stability feed unrest.
- Laws (`changeLaw`) and policies (`changePolicy`) validate option ids and influence cost, update estates and write history.
- Research (`processResearchFocus`) progresses techs and focuses daily, applies permanent effects on completion, and unlocks prerequisites. Focuses with `exclusive` block their rivals.
- Decisions (`decisionAvailable`, `enactDecision`) check costs, requirement thresholds, cooldowns and apply effects.
- Court (`appointAdvisor`, `dismissAdvisor`) manages candidate pools per role and applies advisor effects.
- Events: `processPoliticsMonth` rolls eligible events per realm from triggers (food surplus/shortage, low/mid/high stability, trade boom/crisis, high prestige, war exhaustion, always), adds queue entries with choice data; `resolveEventChoice` validates ownership, choice index and applies effects (gold, resources, stability, legitimacy, prestige, population, estate loyalty, relation to all, modifiers); AI chooses via `chooseAIEvent`.
- Ruler lifecycle: aging, death chance, heir succession, regency/legitimacy effects, dynasty prestige and history entries.

## 10. Diplomacy (`diplomacy.js`)

- Pair-key relations/trust, treaty list, offers and marriages; treaty types: non-aggression, trade, alliance, military access, royal marriage, guarantee, vassalage.
- `evaluateTreaty(state, from, to, type)` returns acceptance from relations, trust, relative military strength, existing treaties and war status; `signTreaty` creates the treaty, applies relation shifts and notification/history, and ensures trade agreements for trade treaties; `cancelTreaty` ends pacts with penalties.
- `declareWar(state, attackerId, defenderId, reason)` validates war state, truce, existing war, and pulls defensive allies into the conflict; `updateWarScores` computes war score from occupied provinces and battles.
- Peace: `validatePeaceTerms` checks province ownership/control and reparation bounds; `proposePeace` creates an offer or resolves AI acceptance; `respondPeaceOffer` applies accepted terms (province owner/controller transfer, reparations, truce, relation repair, war end and history). The AI peace block in `aiDiplomacy` (and responses to offers) uses war score, war duration, exhaustion and occupation:
  - a side with a clear lead demands at most one occupied enemy province;
  - a losing side surrenders one occupied province when the war is clearly lost;
  - tired sides or long stalemates accept white peace;
  - AI war cooldown is 480 days after a war, limiting constant wars.
- `collapseCountry` / `processCollapse` close wars when a fully occupied realm with no army stays that way for 365 days.

## 11. Military (`military.js`)

- Recruitment validates template, technology unlock, resources, manpower and ownership of a controlled province; creates an army with template unit mix scaled by size, upkeep, organisation, morale, strength and general slot. Disband returns a share of manpower and removes the army.
- Movement: `findArmyPath` on the province adjacency + sea-crossing graph respecting access, war, military access and fleet transports; daily `updateMilitaryDay` advances movement, triggers battles when enemy armies meet, resolves battle rounds (terrain, fortification, general skill, morale, organisation, supply, attack/defence modifiers), retreats losers, updates province occupation/siege progress for besieging forces, marks controller separately from owner, applies supply attrition/overstacking and updates fleets/ships/transports.
- Frontlines store a country, opponent and stance; armies can be assigned/ordered against fronts.
- Fleets: `buildFleet` at coastal controlled provinces with port, ship/transport counts, admiral, move between coastal provinces, blockade/sea-crossing support helpers. `canNavalInvade` and `fleetForSeaCrossing` gate amphibious orders.
- `updateMilitaryDay` also drives army/fleet movement and battle reports; battle details are visible in the Military panel and on the map.

## 12. AI (`ai.js`)

- `aiTickAll` runs every 12 days per AI realm with a deterministic stagger. A realm is AI-controlled when `state.observer` is true or `state.playerId !== c.id`.
- `aiThink` runs: `aiResolveEvents`, `aiFinance`, `aiConstruction` (including `aiDevelopment`), `aiResearch`, `aiFocus`, `aiPolitics` (laws, decisions, government), `aiCourt` (advisor hiring), `aiMilitary` (recruitment, recruitment boost when treasury allows, fleet building, frontline creation, army orders), and `aiDiplomacy` (treaties, war declarations, peace feelers).
- Ten personality profiles (`PERSONALITY`): expansionist, diplomatic, defensive, economic, industrial, naval, isolationist, opportunistic, traditionalist, ambitious, plus balanced fallback. Realm seeds use expansionist, balanced, naval, defensive, economic, traditionalist, opportunistic; profiles tune building weights, military share, research branches, focus categories, trade, diplomacy, war eagerness and preferred recruitment template.
- For details see [AI_DESIGN.md](AI_DESIGN.md).

## 13. Saves (`save.js`)

- Keys: `GS_SAVE_PREFIX = 'gs_save_'`; slots `1..6`, `auto`, `quick`; `GS_AUTOSAVE_SLOT = 'auto'`. Settings use `gs_settings` in `ui.js`.
- `serializeState(state)`: runs `initializeState` and returns `JSON.stringify({ meta, state })`; the non-enumerable world is not serialised and is rebuilt on load.
- `migrateSave(raw)`: accepts string/object, validates structure, rejects saves from newer schemas, upgrades earlier schema fields (construction, frontlines, battle reports, victory, per-country fields, province `port`), stamps current schema/version.
- `deserializeState`: migrates, calls `initializeState` then `rebuildDerived`, so derived data is recomputed from authoritative fields.
- `listSaves`, `saveMeta`, `saveToSlot`, `loadFromSlot`, `deleteSlot`, `hasSave`, `exportSave`, `importSave`; storage errors and corrupt JSON are returned as `{ ok:false, reason }` without throwing into the UI.
- Metadata includes scenario, player/observer, date, year, seed, saved timestamp, province count, treasury and format/schema/version tags.

## 14. UI controller and 2D map (`ui.js`, `ui_panels.js`, `ui_map2d.js`)

- `ui.js` boots from `strategy.html`; reads settings from `gs_settings` (falling back to Classic RTS language when no GS language is chosen), applies `setLang`, builds cached DOM references (`setupDom`), binds static click/change/input/keydown listeners, initializes the 2D canvas and optional 3D renderer.
- Screens: `start` (rendered by `renderStartScreen`) and `game` (`renderAll`). Start options: scenario, seed, Observer Mode, country. Launch uses URL query overrides (`auto`, `scenario`, `country`, `seed`, `mode=3d`, observer).
- RAF loop (`frame`): computes real elapsed ms, calls `game.advanceRealTime(dt)`, draws the active map (2D canvas or 3D renderer loop), refreshes the live topbar in place (`updateTopbarLive`) and panels only when needed, and keeps running even if one frame throws (errors are caught/logged). Pausing the simulation does not stop camera/rendering.
- Event queue: when the player's realm has a pending event, the event modal opens and the game pauses; choosing a choice dispatches `resolveEvent` and resumes.
- Input: clicks on `data-gs-act` (UI actions) and `data-gs-cmd` (JSON command buttons), map clicks (select province, possibly select army target), keyboard shortcuts (Space pause, 1–5 speed, M next map mode, B borders, L labels, F focus capital, H help, S saves, Esc close modal/cancel, arrows/WASD pan, +/− zoom), search input, sliders and selects.
- `ui_map2d.js`: builds province colours via `buildProvinceStyles(state, mode, viewerId, colorblind)` for 21 modes, draws provinces on an offscreen layer plus dynamic borders, occupation stripes, markers, routes, selection/hover, labels, minimap and legend; supports pan/zoom and hit-testing via world grid lookup; handles missing/small canvases with safe defaults.
- `ui_panels.js`: `PANELS` list of 20 panels, render functions for each, `renderProvincePanel` (inspector, buildings, developments, neighbours, forces), `renderTopbar`, `renderNav`, `renderLegend`, `renderEventModal`, `renderStartScreen`, `renderSavesModal`, `renderSettingsModal`, `renderNotifications`, `renderHelp`; helpers `esc`, `fmt`, `pct`, `bar`, `cmdBtn`, `actBtn`, `effectText`, `costText`, `tooltipForProvince`.
- `renderContent` preserves scroll positions when replacing panel HTML; `updateTopbarLive` avoids detaching buttons during clicks.

## 15. 3D renderer modules (`src/renderer3d/`)

| File | Responsibility |
|---|---|
| `camera.js` | Orbit camera: target, yaw, pitch, dist, fov, aspect, near/far, matrix helpers (`mat4Identity`, `mat4Mul`, `mat4Perspective`, `mat4LookAt`), `eye`, `matrices`, `orbit`, `pan`, `move`, `zoom`, `focusNorm`, `reset`, clamp. |
| `materials.js` | GLSL ES 3.00 sources: terrain vertex/fragment (sun lighting, ambient, rim/highlight, dim), water vertex/fragment (gentle waves, colour gradient, sparkle, edge fade), line and marker shaders; `compileShader`, `createProgram`, `QUALITY_PRESETS` (low/medium/high), `resolveGraphics`, `FrameCounter`. |
| `terrain3d.js` | `heightAtNorm` from province terrain elevation with smooth noise; `buildTerrainMesh` samples the 160×100 grid into corner heights, applies 5 weighted 3×3 smoothing passes, computes normals and builds indexed triangles with province colours from the 2D style map; `buildWaterPlane`, `hexRgb` (accepts hex and CSS `rgb()`). |
| `province3d.js` | `buildBorders` (coast/land borders and selected realm highlight), `buildProvinceHighlight`, `buildMarkers` (capitals, armies, fleets, battles), `buildRoutes` (trade/movement lines), `buildLabels` (projected country/province/army labels with density filter). |
| `picking.js` | Ray from screen pixel through camera, march/intersect against province heights via `heightAtNorm`, return province id; `projectPoint` projects world points to screen for labels/markers. |
| `effects.js` | Quality preset resolution and frame counter (FPS, last frame ms). |
| `renderer3d.js` | `webgl2Supported`, `Renderer3D`: context init, shader programs, VAOs/buffers, resize/dpr/resolution scale, terrain signature rebuilds, dynamic marker rebuilds, render loop (terrain, water, lines, markers, label overlay), debug stats, pointer/wheel/key handlers, `pickAt`, `start`/`stop`, `resetCamera`, `setGame`, `setSelection`, `setMapMode`, `setGraphics`. |

Render order per frame: resize → terrain rebuild checks → keyboard camera → clear → terrain → water (blended, depth-masked) → border/highlight/route lines → markers → label overlay on 2D canvas. The renderer never writes to `game.state`; UI callbacks handle selection and commands.

## 16. Failure and fallback path

- `webgl2Supported()` creates a throwaway canvas and requests `webgl2`; `Renderer3D.init()` catches shader/context errors and returns `{ ok:false, reason }`.
- `ui.setMode3D(true)`:
  - if a previous fallback exists, shows the fallback panel again;
  - if WebGL2 is unsupported, records `fallback3d` and calls `showFallback`;
  - creates and initialises the renderer; on failure calls `showFallback` with the reason;
  - on success hides the 2D map, shows the 3D stage, starts the renderer loop and updates the toggle label to `2D`.
- `showFallback(reason)` shows `#gs3dFallback` with the translated explanation and wires **Return to 2D** (`#gsFallback2d`) to clear the flag, switch to 2D, hide the fallback and reset the toggle. Simulated browser test with WebGL2 disabled confirmed the overlay, return button, 2D redraw and no page errors.

## 17. Testing architecture

- `tools/gstest.mjs` imports modules directly in Node and exercises the real command path and simulation; it uses a lightweight DOM-free check harness (`check`, `section`) and a minimal mock for UI panel rendering where needed.
- Sections: World map; Economy; Politics; Diplomacy; Military; AI behaviour and long simulations; Save, load, shared state and 3D modules. Total observed checks: **152 passed, 0 failed**.
- `tools/langcheck.mjs` recursively scans all `src/**/*.js` (excluding `src/lang`) plus registry keys and regex-collected data strings, compares DE/PL dictionaries and `{placeholder}` sets, and supports `--emit` to rebuild `tools/langkeys.json`. Current run: 2,100 keys, 0 missing, 0 placeholder mismatches; 3 optional unused fallback keys are reported but allowed.
- `node --check` covers every `src/**/*.js` and `tools/*.mjs` file. Classic RTS baseline remains `tools/simtest.mjs` (245 checks) and `tools/balance.mjs` (57 matches, `BALANCE_REPORT.md`).

## 18. Known technical limits

- 64 provinces is below the 80–120 target; expanding requires revisiting province growth, sea crossings, AI travel times and tests.
- 3D terrain is rebuilt from the full 160×100 grid (15,040 triangles at 64 provinces); shadows are not implemented (the HUD checkbox is disabled), and the HUD can cover central Europe at 1400×900 until the camera is moved.
- The 3D label overlay is drawn on a 2D canvas and can overlap at dense zoom levels; no label collision pass exists.
- Save compatibility currently has only schema 1; migration code covers pre-schema fields but no real older production saves exist yet.
- Victory condition text in `GS_VICTORIES` and the thresholds actually used by `checkVictory` are not perfectly aligned; see the checklist open item.
- Localisation coverage is machine-checked for keys and placeholders, not professionally proofread.

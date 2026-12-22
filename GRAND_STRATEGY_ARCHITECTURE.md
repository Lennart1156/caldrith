# Caldrith — Grand Strategy Architecture

This document describes the internal structure of the Grand Strategy mode as of version 1.8.0 (save schema 4). For Classic RTS architecture see [ARCHITECTURE.md](ARCHITECTURE.md).

## 1. Design constraints

- **Separate from Classic RTS.** Grand Strategy lives in `src/grandstrategy/` and `src/renderer3d/`, boots from `strategy.html` via `src/gs_main.js`, and uses `gs_*` storage keys. Classic RTS (`game.html`, `src/main.js`, `ec_*` keys) is not refactored.
- **No dependencies and no build.** Native ES modules; Node runs the same modules for tests.
- **One authoritative state, one command entry.** UI and AI produce commands; `dispatchCommand` validates and mutates.
- **Read-only renderers.** Both the 2D canvas map (`Map2D`) and the unified WebGL2 renderer read state; neither mutates country or province data.
- **Deterministic core.** Seeded RNG plus state hashes; no DOM access in simulation, data, AI, modding validation or save modules.
- **One world, one camera.** 2D and 3D are framings of one map and one simulation. There is no separate 3D mode.

## 2. Layer map

```
strategy.html
  └─ src/gs_main.js
       ├─ loadBootMods()              (validated localStorage/window boot mods before state exists)
       └─ src/grandstrategy/ui.js     (app controller, RAF loop, input, modals, settings, view presets)
            ├─ ui_panels.js           (22 panels incl. Factions, Achievements, province inspector, start dossier, topbar, modals, mod loader)
            ├─ dossier.js             (country dossier built from a real preview state, cached)
            ├─ ui_map2d.js            (Canvas 2D map layer, 24 map modes, minimap, legend; 2D base/fallback)
            ├─ game.js                (GrandStrategyGame facade, clock, autosave)
            │    ├─ commands.js       (validated dispatchCommand)
            │    ├─ simulation.js     (initializeState, advanceDay, victory, collapse)
            │    ├─ save.js           (gs_save_*, schema 2→3 migration, backups, export/import, camera/map metadata)
            │    ├─ modding.js        (mod schema validation, transactional apply, boot loader)
            │    └─ state.js / worldmap.js / data_*.js
            │         ├─ economy.js
            │         ├─ politics.js
            │         ├─ diplomacy.js
            │         ├─ military.js
            │         └─ ai.js
            └─ src/renderer3d/renderer3d.js   (unified WebGL2 world renderer)
                 ├─ camera.js          (blended ortho/perspective camera, hysteresis, presets, limits)
                 ├─ materials.js       (terrain, water, line, marker, sky/shaders, shadow support)
                 ├─ terrain3d.js       (height field, terrain mesh, water/cloud planes)
                 ├─ province3d.js      (borders, markers, routes, labels, rivers/lakes, roads)
                 ├─ picking.js         (2D orthographic and 3D relief province picking)
                 └─ effects.js         (quality presets, frame counter)
```

Shared language service: `src/i18n.js` with `src/lang/de.js`, `src/lang/pl.js`. Grand Strategy modules import the same `t()` used by Classic RTS.

## 3. Data modules

- `data_countries.js`: `GS_COUNTRIES` (8 realms with `id`, `name`, `short`, `color`, `color2`, `capital`, `government`, `culture`, `religion`, `personality`, `traits` (3 each, first unique), `ruler`, `heir`, `desc`, plus identity/start fields: `region`, `governmentSystem`, `advantage`, `drawback`, `interest`, `start` with treasury, resources, laws, development extras, army template/scale, fleet and three objectives, `difficulty`), `GS_PROVINCE_SEEDS` (**96 seeds**, 12 per realm, with `id`, `country`, `name`, `lon`, `lat`, `terrain`, `resource`, optional `capital`), `GS_NAMES`.
- `data_world.js`: `GS_RESOURCES` (9), `GS_TERRAINS` (5), `GS_BUILDINGS` (**15**: base 12 + `bridge` requiring a road, `granary` and `lumber` Sawmills), `GS_TEMPLATES` (7), `GS_GENERAL_TRAITS`, `GS_ADMIRAL_TRAITS`, `GS_CULTURES`, `GS_RELIGIONS`, `GS_POLICIES`, `GS_SCENARIOS` (11), `GS_MAP_MODES` (**23**: base modes + `research`, `influence`), `GS_VICTORIES` (8), `GS_ACHIEVEMENTS` (**9**), `GS_ACHIEVEMENT_BY_ID`, `GS_COUNTRY_DIFFICULTY`, `GS_HELP_TOPICS` (15).
- `data_politics.js`: `GS_TECHS` (**34**, incl. Energy and Communication branches), `GS_DOCTRINES` (4: `feudal_host`, `standing_army`, `cavalry_shock`, `defensive_war`) and `GS_DOCTRINE_KEYS`, `GS_GOVERNMENTS` (8), `GS_ESTATES` (**8**) and `GS_ESTATE_KEYS`, `GS_LAWS` (11 categories × 3 options), `GS_TRAITS` (**18**), `GS_ADVISOR_ROLES` (8), `GS_FOCUSES` (**37**), `GS_DECISIONS` (**13**), `GS_EVENTS` (**22**), `GS_AI_DIFFICULTIES` / `GS_AI_DIFFICULTY_IDS` (4 competence levels).
- All display names/descriptions are English source strings passed through `t()`; `tools/langcheck.mjs` knows these registries (including doctrines, AI/country difficulties, achievements, months, identity fields and AI personalities) and extracts their keys.

## 4. World generation (`worldmap.js`)

- Grid: `GRID_W = 160`, `GRID_H = 100`; lon/lat conversion helpers map longitude −14…+44 and latitude 34…70 into raster cells and normalised `0..1` coordinates.
- `buildWorld(seed)`:
  1. Samples `europeLandAt(lon, lat)` (from Classic RTS `src/mapgen.js`) per cell to classify land/sea.
  2. Places the 96 province seeds on their lon/lat cells, then grows provinces over land cells with a multi-source frontier until all land is claimed (or nearest-seed fallback), producing `cellProv` and `cellCountry` (`Int16Array`/`Int8Array`), `cellSea`.
  3. Builds per-province data: cell list, centre, normalised centre, bounds, polygon outline, `coastal`, `area`, land `neighbors` and `seaCrossings` (coastal provinces whose shores are close across water). The world carries province geometry indexed both by array index and by id.
  4. `validateWorld(world)` checks counts, province areas, adjacency symmetry and island connectivity for tests.
- `getWorld(seed)` returns a cached built world and is attached to state as a **non-enumerable** `world` property so saves stay compact; loading reattaches it.

## 5. State (`state.js`, `simulation.js`)

`createState(opts)` builds a fresh state for `{ seed, scenarioId, playerId, observer, difficulty }`:

- Meta: `schema` (`GS_SCHEMA = 4`), `gameVersion` (`GS_GAME_VERSION = '1.8.0'`), `seed`, `rng`, `scenarioId`, `playerId`, `observer`, `startDate`, `endDate`, `date`, `dayCount`, `paused`, `speed`, `autoSaveAt`, `worldTension`; `settings.difficulty` (`easy`/`standard`/`hard`/`expert`, normalised, default `standard`).
- `countries`: keyed by realm id, with ruler/heir/family, **ruler alignment**, **ruler lineage chronicle**, **regency**, **succession crisis**, doctrine (`doctrine`, `lastDoctrineChange`), liberty desire, technology lag, government, succession, legitimacy, stability, prestige, unity, war exhaustion, corruption, administrative efficiency, treasury, nine resources, manpower, influence, culture/religion influence, laws, policies, **8 estates**, advisors/court, generals, admirals, technologies, research, focus, focus history, decisions, construction queue, modifiers, intelligence, achievements with `achievementDates`, objectives, yearly history, AI bookkeeping (personality, long-term goals, difficulty, `lastPlan`), defeated/collapse timers. National starts come from `def.start`; scenario flat treasury shifts apply to all realms, scenario `bonus` only to the human player, optional `countryBonus` per realm, and recurring modifiers are stored in `c.scenarioMods`.
- `provinces`: keyed by province id, with index, owner, controller, occupation metadata, population, urban/rural share, development, infrastructure, economy, agriculture, **industry, livingStandard, unemployment, literacy, climate**, stability, devastation, fortification, buildings, local modifiers, buildings queue, port flag, supply capacity, terrain, resource, **landmarks, migrationNet**, and a dated **`history`** list (founding, building completion, development, occupation, liberation, sale, exchange, peace transfer, landmark, project, event choice, collapse).
- Country 1.8.0 additions: `crisis`, `civilWar`, `intel`, `chronicle`, `occupationPolicy`; 1.7.0 state: `projects`, `activeProject`, `chains`, `resourceBalance`, `shortages`, `overextension`, `peaceDays`, `lastSuccessionDay`, `lastWarLostDay`, `lastGreatWorkDay/Province/Project`; diplomacy adds `loans`, `coalitions`, `conferences` and `conferenceUntil`. Historical and notification entries store optional `key` and `vars`; `entryText(entry)` renders old plain text and new keyed entries in the current language.
- `diplomacy`: `relations`, `trust` (pair keys), `treaties` (incl. `defensive_pact`, `federation`), `vassals`, `offers`, `marriages`, **`rivals`**, **`memories`** (broken treaties with weight and expiry).
- Dynamic collections: `wars` (with `objective`, `warGoal`, `objectiveHeld`, participants), `armies` (with `equipment`, `experience`, `frontlineId`), `fleets`, `battles`, `battleReports`, `frontlines`, `trade` (`prices`, `agreements`), `events` (`queue`, `cooldowns`), `history`, `notifications`, `stats.yearly`, **`mapHistory`** (yearly owner/controller snapshots, max 240), `settings` (incl. `camera`, `mapMode`, `historyYear`), `victory`, `nextId`.
- `initializeState(state, worldOverride)` normalises missing fields on old saves (including the 8 estates, doctrines, society values, army equipment, ruler fields, favorites/memories and settings), reattaches the world and records a baseline yearly map snapshot when loading an old save with no map history; `rebuildDerived(state)` refreshes province geometry links and war scores.

Key exported helpers: `effectiveModifiers(state, cid)` aggregates government, traits, **doctrine**, **ruler alignment**, **regency**, laws, policies, techs, active advisors, temporary modifiers and local building aggregates; `provinceOutput(state, p)` computes food, timber (forest bonus, Sawmills), stone, iron, horses, tools, cloth, salt, luxury, economy, tax, trade, supply capacity, season, climate/weather multipliers plus labour/literacy/terrain-trade effects; `provinceWorkforce(state, p)`, `addProvinceHistory(state, p, text)`, `provinceClimate`, `climateZone`, `provinceWeather`; `formatDate` (localised via `GS_MONTH_KEYS`), `normalizeDifficulty`; `rulerAlignment`, `defaultDoctrineFor`, `lineageEntry`; `mapSnapshotAt(state, year)`, `effectiveMapOwner(state, p)`; `createArmy`; `countryScore`, `getRankings`, `eraOf`, RNG (`nextRandom`) and string hash (`hashStr`).

## 6. Simulation clock (`simulation.js`, `game.js`)

- `SPEED_MS_PER_DAY = { 0: 0, 1: 260, 2: 140, 3: 80, 4: 45, 5: 22 }`.
- `GrandStrategyGame.advanceRealTime(dtMs)`: if not paused, accumulates clamped elapsed ms and calls `advanceDay` while the accumulator covers a day (max 12 days per call), then calls `afterAdvance()` which checks autosave (every 365 days) and notifies subscribers.
- `advanceDay(state)` order:
  1. increment `dayCount` and calendar date;
  2. `processConstruction` (daily progress at priority-weighted speed);
  3. `processResearchFocus` (tech/focus daily progress, catch-up lag bonus, completion effects);
  4. `updateMilitaryDay` (movement with weather effects, sea crossings, battles, equipment loss, generals' experience, sieges, occupation, fleets, attrition);
  5. `processCollapse` (365-day fully occupied, no-army collapse);
  6. `aiTickAll` (each AI realm thinks on its difficulty-dependent interval, with a per-realm stagger);
  7. if day 1: `processMonth` (production, society drift and migration, budget, upkeep, bankruptcy, food/manpower), `processPoliticsMonth` (estates, events, court, etc.), `processRulerLifecycle` (aging, regencies, succession disputes, deaths), `processDiplomacyMonth` (tension, memories, rivalries, liberty desire), `updateWarScores`;
  8. if 1 January: `recordYearlyStats` (statistics + `mapHistory` snapshot), `worldTension` refresh, `checkVictory`, `cleanupDefeated`.
- `simulateDays(state, days, opts)` drives headless tests and long simulations; `stopOnVictory` is supported.

## 7. Commands (`commands.js`)

`dispatchCommand(state, playerId, command)` is the only mutation entry for player/AI actions of this kind. Time controls (`setSpeed`, `pause`, `resume`, `togglePause`) are accepted from the player or observers. For realm commands it checks:

1. command shape and string `type`;
2. player authorization: observers cannot issue realm commands, other player ids are rejected, unknown or defeated realms are rejected;
3. command-specific validation before any mutation.

Command families include:

- **Realm management**: `build`, `cancelConstruction`, `prioritizeConstruction`, `developProvince`, `changeLaw`, `setPolicy`, `changeGovernment`, `startResearch`, `startFocus`, `enactDecision`, `appointAdvisor`, `dismissAdvisor`, `investIntelligence`, `marketTrade`, `resolveEvent`, `continueAfterVictory`.
- **Military**: `recruitArmy`, `disbandArmy`, `assignGeneral`, `orderArmyMove`, `stopArmy`, `setDoctrine`, `createFrontline`, `deleteFrontline`, `setFrontlineStance`, **`assignFrontlineArmy`**, `buildFleet`, `moveFleet`, `assignAdmiral` (plus amphibious movement through army orders).
- **Diplomacy**: `declareWar` (with optional objective), `improveRelations`, `sendGift`, `proposeTreaty` (incl. `defensive_pact`, `federation`), `cancelTreaty`, **`setRival`**, **`declareIndependence`**, `grantIndependence`, `proposePeace`, `respondOffer`.
- **Time**: `setSpeed`, `pause`, `resume`, `togglePause`.

Validation examples: build checks ownership/control, coastal requirement, prerequisite building level (for example `bridge` needs a road), max level counting queued projects, provincial queue length (5) and resource cost; law/policy/tech/focus/decision ids and prerequisites (including `req.atWar`) are checked; moves check ownership, path, access, war state and sea transport capacity; doctrine changes check cost and the 180-day cooldown; rivalries cap at three per realm; treaties check valid type, target, existing treaty/war/truce constraints, rivalry and memory penalties; independence requires being a vassal; peace terms check that every demanded province is occupied by the proposer and owned by the target. A failed command returns `{ ok: false, reason }` with no state change. Command failures are surfaced in the UI through `t(reason)`.

## 8. Economy (`economy.js`)

- `processMonth(state)` loops provinces for owner/controller, computes output via `provinceOutput`, collects tax and trade in the national budget, runs trade agreements, pays army/fleet/admin/court/building/research/interest expenses, applies bankruptcy at treasury < −800, handles food shortages, population/manpower growth and records monthly budget snapshots plus yearly history. `processPopulationMonth` also drifts and clamps `livingStandard`, `unemployment` and `literacy`, grows urbanisation and moves small population groups monthly toward neighbouring same-realm provinces with better living standards and lower unemployment.
- `processConstruction(state)` advances projects daily based on priority and national build-speed modifiers, calls `processProjects(state)` for national projects (Royal Highways, Royal Dockyards, Crown Granaries, Royal Academies, Chartered Exchanges, Border Citadels) and finishes buildings (recording province history and syncing landmarks).
- `processMonth(state)` settles trade, production, strategic resource demand/consumption/balance/shortages, overextension costs, reconstruction recovery, projects and migration.
- `buildingCostFor(state, c, def, province)` applies build-cost modifiers and terrain-aware costs (mountain/forest/coast trade-offs); `canPayCost` / `payCost` work on gold and resources; `developProvince` handles direct development with terrain-dependent cost and history; `doMarketTrade` handles buy/sell orders with dynamic prices and stock limits; `addResource` clamps stock and handles special keys such as `warExhaustion`, `unrest` and `approval`.
- Raw building effect values are stored in `data_world.js` and applied in `applyBuildingEffects` / `effectiveModifiers` with capped aggregate multipliers inside `provinceOutput` to prevent runaway compounding. Workshop, mine, market and port levels also raise provincial `industry`.

## 9. Politics, society and rulers (`politics.js`)

- Eight estate loyalty and influence values respond to laws, decisions, events and policies; low loyalty and stability feed unrest.
- Laws (`changeLaw`) and policies (`changePolicy`) validate option ids and influence cost, update estates and write history.
- Research (`processResearchFocus`) progresses techs and focuses daily, applies permanent effects on completion, and unlocks prerequisites. Each day it computes `c.techLag = maxTech - ownTechs` and grants a bounded catch-up research bonus of `min(0.15, techLag × 0.015)`. Focuses with `exclusive` block their rivals.
- Decisions (`decisionAvailable`, `enactDecision`) check costs, requirement thresholds (including `atWar`), cooldowns and apply effects.
- Court (`appointAdvisor`, `dismissAdvisor`) manages candidate pools per role and applies advisor effects.
- Events: `processPoliticsMonth` rolls eligible events per realm from triggers (food surplus/shortage, stability bands, trade boom or agreements, prestige, war exhaustion, urban crowding/disease risk, migration pressure, dynasty age, military discontent, at-war/peace, legitimacy, corruption, unrest, approval, treasury crisis, famine and more), adds queue entries; `resolveEventChoice` validates ownership, choice index and applies effects; AI chooses via `chooseAIEvent`.
- Ruler lifecycle: `succeedRuler` handles real child ages, dynasty lineage entries, alignment, regency for rulers under 16, succession disputes for elective/weak successions, and legitimacy/stability effects. `processRulerLifecycle` ages rulers and heirs, ends regencies at 16, expires succession disputes and records history. `rulerAlignment` derives Militarist/Diplomat/Reformer/Traditionalist/Trader from abilities, traits and realm personality.

## 10. Diplomacy (`diplomacy.js`)

- Pair-key relations/trust, treaty list, offers, marriages, rivals and memories; treaty types: non-aggression, trade, alliance, defensive pact, federation, military access, royal marriage, guarantee, vassalage.
- `evaluateTreaty(state, from, to, type)` returns acceptance from relations, trust, relative military strength, existing treaties, war status, rivalry and `memoryPenalty`; `signTreaty` creates the treaty, applies relation/trust/prestige shifts and notifications/history, ensures trade agreements for trade/federation, and initialises vassal liberty desire; `cancelTreaty` ends pacts with penalties and records a broken-treaty memory (stronger for federations/alliances/pacts).
- `setRival` adds/removes a rivalry (max three per realm); `areRivals`/`getRivals` expose it. Rivalry lowers relations and blocks pacts/alliances with that realm.
- `addMemory`, `getMemories`, `memoryPenalty` store time-limited diplomatic memories (type, text, weight, expiry). Broken treaties stay in memory for 8–12 years.
- `worldTension(state)` computes public tension (0–100) from active wars, battles, rivalries, broken-treaty memories and war exhaustion; it is refreshed monthly/yearly on `state.worldTension` and displayed in Diplomacy.
- `declareWar(state, attacker, defender, opts)` validates war state, vassalage and federation/alliance restrictions, breaks peacetime treaties with the pair (recording memories), sets a default war objective to the target capital, pulls defensive pact/federation/alliance/guarantee partners into the conflict and adds the war to history.
- `updateLiberty` and `processDiplomacyMonth` grow vassal liberty desire from cultural difference, overlord instability, war exhaustion and low legitimacy, decay trust toward 50, expire memories, manage rivalries and refresh tension.
- `declareIndependence(state, cid)` ends vassalage, applies relation/trust penalties, records a broken-oath memory, adds prestige and starts an independence war. `grantIndependence` is available to overlords.
- Peace: `validatePeaceTerms` checks province ownership/control and reparation bounds; `proposePeace` creates an offer or resolves AI acceptance; `respondPeaceOffer` applies accepted terms (province transfers record local history). The AI peace block in `aiDiplomacy` demands/offers at most one occupied province or white peace based on war score, duration and exhaustion; AI war cooldown is 480 days.
- `aiThreatAssessment(state, cid)` exports a shared 0–100 threat evaluation per neighbour from border/sea-route proximity, relative armies, relations, rivalries, treaties, active wars and war exhaustion; it returns sorted entries with factor labels and is used by both AI war decisions and the Intelligence panel. Diplomatic skill and caution scale with AI difficulty in `aiDiplomacy`.
- `collapseCountry` / `processCollapse` close wars when a fully occupied realm with no army stays that way for 365 days.

## 11. Military (`military.js`)

- Recruitment validates template, technology unlock, resources, manpower and ownership of a controlled province; creates an army with template unit mix scaled by size, upkeep, organisation, morale, strength, equipment, experience and a general slot. Disband returns a share of manpower and removes the army.
- Doctrines: `setDoctrine(state, cid, doctrineId)` validates cost, cooldown and change, updates `c.doctrine`/`lastDoctrineChange`, writes history and notifies. Doctrine effects enter combat, organisation, upkeep, fortification and march speed through `effectiveModifiers` and `stepDays`.
- Generals: `gainGeneralExperience` raises experience, converts every 25 points into skill levels and adds a specialisation trait at the second battle; battles call it for participating generals.
- Movement: `findArmyPath` on the province adjacency + sea-crossing graph respecting access, war, military access and fleet transports; daily `updateMilitaryDay` advances movement (weather slows it), triggers battles when enemy armies meet, resolves battle rounds (strength, equipment, morale, organisation, terrain, fortification, general skill, supply, attack/defence modifiers, doctrine, weather), applies equipment losses, retreats losers, updates province occupation/siege progress for besieging forces, marks controller separately from owner, applies supply attrition/overstacking and updates fleets/ships/transports. Friendly recovery helps equipment return toward its baseline.
- Frontlines: `createFrontline`, `deleteFrontline`, `assignArmyToFrontline` manage a country's front against another realm, stances `defend`/`advance` and army assignment (`army.frontlineId`). AI creates fronts against main enemies and assigns idle armies to them.
- Fleets: `buildFleet` at coastal controlled provinces with port, ship/transport counts, admiral, move between coastal provinces, blockade/sea-crossing support helpers. `canNavalInvade` and fleet helpers gate amphibious orders.
- `updateMilitaryDay` also drives army/fleet movement and battle reports; battle details are visible in the Military panel and on the map.

## 12. AI (`ai.js`)

- `aiTickAll` runs AI realms on difficulty-dependent think intervals (Easy 18 days, Standard 12, Hard 9, Expert 7) with a deterministic stagger. A realm is AI-controlled when `state.observer` is true or `state.playerId !== c.id`.
- `aiThink` runs: `aiResolveEvents`, `aiUpdateGoals` (long-term goals kept for two years, top three by priority), finance, construction/development, research (goal-aware), focus, politics (laws, decisions, government via shared `reformGovernment`), court, military (recruitment sized to goals, doctrine selection, frontline creation/defence, army orders) and diplomacy (treaties, wars using `aiThreatAssessment`, peace feelers). Difficulty (`GS_AI_DIFFICULTIES`) sets sloppiness, foresight, extra-project threshold, war caution, reserve buffer and development threshold only; it never changes starting gold, resources, manpower or combat strength.
- Each AI realm stores a readable `c.ai.lastPlan` (`aiExplain`: difficulty, goals, budget, threat, construction, research, focus, updated day) for debugging and the Intelligence panel.
- Fourteen personality profiles (`PERSONALITY`): expansionist, diplomatic, defensive, economic, industrial, naval, isolationist, opportunistic, traditionalist, ambitious, militaristic, **technological**, **stability**, plus balanced. Realm seeds use expansionist, balanced, naval, defensive, economic, traditionalist and opportunistic; profiles tune building weights, military share, research branches, focus categories, trade, diplomacy, war eagerness, goal tendencies and preferred recruitment template.
- For details see [AI_DESIGN.md](AI_DESIGN.md).

## 13. Saves (`save.js`)

- Keys: `GS_SAVE_PREFIX = 'gs_save_'`; slots `1..6`, `auto`, `quick`; `GS_AUTOSAVE_SLOT = 'auto'`. Settings and camera use `gs_settings` in `ui.js`; mod packs use `gs_mods`.
- `saveMeta` stores format `caldrith-grand-strategy`, `schema: GS_SCHEMA (4)`, `gameVersion: '1.8.0'`, scenario, player/observer, date, year, seed, saved timestamp, province count, treasury, **camera**, **mapMode**, **difficulty** (from `state.settings.difficulty`).
- Old saves without a difficulty load as `standard`; migration keeps schema 4 compatible with all earlier fields.
- `serializeState(state)`: returns `JSON.stringify({ meta, state })`; the non-enumerable world is not serialised and is rebuilt on load.
- `migrateSave(raw)`: accepts string/object, validates structure, rejects saves from newer schemas, upgrades earlier schema fields (construction, frontlines, battle reports, victory, per-country fields, province `port` in schema 1; rivals, memories, map history and `settings.historyYear` in schema 2; projects, active project, chains, resource balances/shortages, overextension, loans, coalitions, conferences, province landmarks and net migration in schema 3; inflation, crisis, civil-war, intel, chronicle, minority, autonomy and siege fields in schema 4), stamps current schema/version.
- `loadFromSlot` stores the untouched original under `gs_save_backup_<slot>` before migrating an older save and returns `backupKey`/`migratedFrom`; `listSaves` reports `needsMigration` and `backupAvailable`. `exportSave(state)` returns `{ ok, text, filename }`; `importSave(text)` returns `{ ok, state, meta }` or a readable `reason` without touching Classic RTS saves.
- `deserializeState`: migrates, calls `initializeState` (which fills missing 1.4 fields and records a baseline map snapshot when `mapHistory` is empty) then `rebuildDerived`, so derived data is recomputed from authoritative fields.
- `listSaves`, `saveToSlot`, `loadFromSlot`, `deleteSlot`, `hasSave`, `exportSave`, `importSave`; storage errors and corrupt JSON are returned as `{ ok:false, reason }` without throwing into the UI.

## 14. UI controller and 2D map (`ui.js`, `ui_panels.js`, `ui_map2d.js`)

- `ui.js` boots from `strategy.html`; reads settings from `gs_settings` (falling back to Classic RTS language when no GS language is chosen), applies `setLang`, builds cached DOM references, binds static click/change/input/keydown listeners, initializes the 2D canvas layer and the unified WebGL2 renderer when available.
- Screens: `start` and `game`. Start options: scenario, seed, Observer Mode, country, and AI difficulty (four buttons with descriptions and country-specific recommended difficulty tags); the start screen renders country cards plus a three-column country dossier from `countryDossier(scenarioId, countryId, seed, difficulty)` (real preview state, cached). Launch uses URL query overrides (`auto`, `scenario`, `country`, `seed`, `difficulty`, observer; legacy `mode=3d` is accepted for compatibility only). Loading a save restores `settings.mapMode`, camera and difficulty.
- Unified view methods: `setMode3D`, `setViewPreset('2d'|'3d')`, `setTiltFromSlider`, `syncViewUi`, `updateViewUi`, `persistCamera`, `change3DGraphics`, `sync3DControls`, `hover3D`, `onHover2D`, `enableUnifiedMap`, `showFallback`, `retryUnified`, `handleContextLost`. **2D** and **3D** buttons and the tilt slider drive the camera goal; the simulation is never changed by them.
- RAF loop (`frame`): advances the simulation clock, draws the active map presentation (2D canvas base layer and/or WebGL world + labels), refreshes live topbar/panels only when needed, and keeps running even if one frame throws.
- Event queue: when the player's realm has a pending event, the modal opens and pauses; choosing dispatches `resolveEvent` and resumes.
- Input: clicks on `data-gs-act` / `data-gs-cmd`, map clicks (select province, possibly select army target), keyboard shortcuts (Space pause, 1–5 speed, M next map mode, B borders, L labels, F focus capital, H help, S saves, Esc close/cancel, arrows/WASD pan, Q/E rotate, R reset, V toggle 2D/3D, +/− zoom), search, sliders and selects.
- `ui_map2d.js`: builds province colours via `buildProvinceStyles(state, mode, viewerId, colorblind)` for 23 modes using `effectiveMapOwner` (live or historical year), draws deterministic rivers/lakes on the base layer, borders, occupation stripes, markers, routes, selection/hover, labels, minimap and legend; supports pan/zoom and hit-testing via world grid lookup.
- `ui_panels.js`: `PANELS` list of 22 panels (adds **Factions**, **Achievements** with locked/unlocked cards and unlock dates), render functions for each, `renderProvincePanel` (climate, society values incl. workforce/education/urban-rural, terrain effects, dated province history, buildings incl. Sawmills, development, neighbours, forces), `renderTopbar` (difficulty chip in Overview), `renderNav`, `renderLegend` (adds a historical-year note), `renderEventModal`, `renderStartScreen` (country cards, difficulty picker, dossier, neighbour controls), `renderSavesModal` (shows difficulty, schema, migration/backup hints and export/import controls), `renderSettingsModal` (view settings, graphics, language, mod loader `#gsModFile`, loaded-mod list), `renderNotifications`, `renderHelp`; localised label maps `GOAL_LABELS`, `THREAT_LEVELS`, `THREAT_FACTORS`, `RES_ICONS`; helpers `esc`, `fmt`, `pct`, `bar`, `cmdBtn`, `actBtn`, `effectText`, `costText`, `tooltipForProvince`. Intelligence renders `aiThreatAssessment` and each foreign realm's `lastPlan`.
- New panel content in 1.4: province climate/temperature/living standard/literacy/unemployment/industry; court alignment, regency/succession-dispute notices, ruler chronicle; research catch-up note; diplomacy tension, rivals, defensive pact/federation/rivalry buttons, vassal liberty desire and Declare independence, war objective; military doctrine selection, equipment/experience, general experience, frontline assignment selects; population real living standard/literacy/unemployment columns; history historical-map year selector, **Show on map** / **Return to live map**; decision `atWar` requirement label.
- UI actions added for 1.4: `history-map` (sets `settings.historyYear`, invalidates 2D map, forces 3D terrain rebuild, re-renders), `history-live`, `apply-mod` (reads the chosen JSON file, validates/applies via `applyModBundle`, persists the bundle in `localStorage.gs_mods`, refreshes map modes/settings, toasts), `remove-mods` (calls `removeMods`, clears `gs_mods`, refreshes), and change handler `assign-frontline`.
- `renderContent` preserves scroll positions when replacing panel HTML; `updateTopbarLive` avoids detaching buttons during clicks.

## 15. Unified 3D world renderer (`src/renderer3d/`)

| File | Responsibility |
|---|---|
| `camera.js` | `OrbitCamera`: target, yaw, pitch, dist, fov, aspect, near/far; `mat4Identity/Mul/Perspective/Ortho/LookAt`; blended projection in `matrices()`; `reliefScale`, `projectionMode`, `viewMode`; hysteresis in `updateViewState`; smooth goal interpolation in `update`; `orbit`, `orbitSmooth`, `pan`, `panByWorld`, `move`, `zoom`, `zoomByFactor`, `zoomSmooth`, `tiltTo`, `setTiltNorm`, `focusNorm`, `setViewPreset`, `reset`; configurable `setLimits`/`getLimits`; `getState`/`setState`. Exports `CAMERA_LIMITS`, `VIEW_HYSTERESIS`, `VIEW_PRESETS`, `smoothstep01`. |
| `materials.js` | GLSL ES 3.00 shaders: terrain vertex/fragment (sun lighting, ambient, rim/highlight, shadow sampling), animated water, line, marker and sky/cloud programs; `compileShader`, `createProgram`, `QUALITY_PRESETS` (low/medium/high), `resolveGraphics`, `FrameCounter`. |
| `terrain3d.js` | `heightAtNorm(state, nx, ny, detail)` from province terrain elevation; `buildTerrainMesh(state, styles)` samples the 160×100 grid, smooths heights, computes normals and builds indexed triangles with province colours from the shared 2D style map; `buildWaterPlane`, `buildCloudPlane`, `hexRgb`. |
| `province3d.js` | `getRiverNetwork(state)` deterministic downhill rivers and lowland lakes (cached per world); `buildRiversAndLakes(state, heightScale, detail)`; `buildRoads(state, heightScale, detail)` with LOD; `buildBorders`, `buildProvinceHighlight`, `buildMarkers` (capitals, armies with interpolated positions, fleets, battles), `buildRoutes` (trade/order routes), `buildLabels` (projected country/province/army labels with collision avoidance and density filter, plus `armyDisplayNorm`). |
| `picking.js` | `mat4Invert`, `rayFromScreen`, `projectPoint`, `pickProvince3D`: exact ground-plane intersection in flat 2D (`reliefScale <= 0.001`), relief height-field ray march with fallback in 3D; accepts optional explicit `heightScale`. |
| `effects.js` | Quality preset resolution and frame counter (FPS, frame ms). |
| `renderer3d.js` | `webgl2Supported`, `Renderer3D`: context init, programs, VAOs/buffers, resize/dpr/resolution scale, shadow map pass, terrain rebuilds keyed by `computeTerrainSig()` (map mode, colourblind, selection, ownership/control, weather, historical year), periodic static/marker rebuilds, day/season/time-of-day lighting and atmosphere, clouds, render loop (terrain, water, lines, markers, labels), debug stats, pointer/wheel/key handlers, `rebuildTerrain`, `pickAt`, `start`/`stop`, `resetCamera`, `setGame`, `setSelection`, `setMapMode`, `setGraphics`. |

Render order per frame: resize → terrain/static rebuild checks → keyboard/pointer camera → shadow map pass → clear → terrain → water (blended, depth-masked) → borders/highlight/river/road/route lines → markers → sky/clouds → label overlay on the 2D label canvas. The renderer never writes to `game.state`; UI callbacks handle selection and commands.

## 16. Failure and fallback path

- `webgl2Supported()` creates a throwaway canvas and requests `webgl2`; `Renderer3D.init()` catches shader/context errors and returns `{ ok:false, reason }`.
- `ui.enableUnifiedMap()` tries the WebGL2 renderer. On failure or missing WebGL2 it records `ui.fallback3d`/`fallbackReason`, sets `ui.mode3d = false`, shows the fallback panel with the reason and **Continue with 2D map** (`showFallback` wires the 2D continuation to clear the flag, hide the fallback and reset the mode), and keeps the 2D canvas map running with the same state.
- Context loss (`webglcontextlost`) calls `handleContextLost`: rendering falls back to the 2D canvas map immediately, a toast/panel explains that the game and saves are unchanged, and **Retry 3D view** calls `retryUnified` to rebuild the renderer.
- The 2D canvas map is always the base presentation; in WebGL2 mode it sits beneath the 3D canvas and remains the fallback if the GL context is unavailable or lost.

## 17. Modding (`modding.js`)

- `GS_MOD_SCHEMA = 'caldrith-gs-mod/1'`, `SAFE_ID_PATTERN`, `SAFE_MOD_ID_PATTERN`, `MOD_EVENT_TRIGGERS`.
- `validateModBundle(bundle)` checks schema, mod id/name/version, content section shape, id patterns, duplicate/conflicting ids, required fields, references and event triggers. Runtime sections (`techs`, `focuses`, `events`, `decisions`, `buildings`, `templates`, `mapModes`) accept `{ add: [...], replace: [...] }`. Boot sections (`terrains`, `governments`, `estates`, `laws`, `victories`) are validated and stored for load-time application. `countries`, `provinces`, `scenarios`, `resources` and `policies` are validated/stored with warnings instead of mutating live world geometry.
- `applyModBundle(bundle, opts)` validates first (returning errors and no mutation on failure), takes a rollback snapshot on first use, applies runtime registries and stored boot packs transactionally, and restores the snapshot if any section fails (except boot-only packs applied at load time by `loadBootMods`). `dryRun` validates without applying. Duplicate loaded mod ids are rejected.
- `listLoadedMods()` reports loaded mods with sections/versions/warnings; `removeMods()` restores the base registries and clears stored packs.
- `loadBootMods({ window, storage })` runs in `gs_main.js` before the UI starts: it reads `window.CALDRITH_MODS` and `localStorage.gs_mods`, validates every bundle, applies valid packs and reports errors/warnings; the result is exposed as `window.__gsMods`. Bad packs are rejected without damaging the game.
- Settings modal (`ui_panels.js`/`ui.js`) integrates the loader: `#gsModFile` file input, **Load mod pack**, **Remove mods**, and a list of loaded mods. On success the bundle is stored in `localStorage.gs_mods`; removal clears that key and resets map-mode options.
- See [MODDING.md](MODDING.md) and `tools/modtest.mjs` (244 checks).

## 18. Testing architecture

- `tools/gstest.mjs` uses Node only (no browser) and exercises the real command path and simulation; it uses a lightweight DOM-free check harness. **311 passed, 0 failed.** Sections: World map (96 provinces, 12 per realm); Economy; Politics; Diplomacy; Military; AI behaviour and long simulations; Rulers/society/research/decisions; Military doctrines/generals/frontlines; Diplomacy pacts/federations/rivalry/memory/independence; Events/AI goals/history maps/unified map technology; Save/load/shared state/3D modules; Refinement pass (country identities/starts, difficulty without bonuses, dossier, start screen, runtime dates, AI plans/threats, reform cooldown, province history/workforce/sawmills/terrain costs, achievements, save difficulty). Long simulations: 25-year two-country, 12-year observer, 15-year eight-country observer.
- `tools/modtest.mjs`: 244 checks covering valid and invalid mod bundles, id safety, section validation, transactional rollback (zero registry mutation on failure), stored-only sections, boot loading via mock window/storage and removal.
- `tools/langcheck.mjs` scans both modes recursively (data registries including doctrines, ruler alignments, climate zones, AI personalities, AI/country difficulties, achievements, months and country identity fields; regex-collected command reasons and UI strings) and verifies DE/PL dictionaries and placeholders. Current run: **2,931 keys, 0 missing, 40 unused/dynamic extra keys, 0 placeholder mismatches; 151/151 English dynamic defaults in `src/lang/en.js`** with matching placeholders.
- `node --check` covers every `src/**/*.js` and `tools/*.mjs` file. Classic RTS baseline remains `tools/simtest.mjs` (ALL CHECKS PASSED) and `tools/balance.mjs` (57 matches, `BALANCE_REPORT.md`).
- Browser checks for 1.4.0 are recorded in [WORLD_MAP_STATUS.md](WORLD_MAP_STATUS.md) and `DEVELOPMENT_CHECKLIST.md` §16.

## 19. Known technical limits

- The latest browser pass used a narrow preview viewport (~386 px). Wide desktop layouts and real touch devices were not re-verified after the 1.4 UI changes; touch gestures in 3D remain unverified on hardware.
- 3D terrain is rebuilt from the 160×100 grid; triangle count grows with detail settings. No low-end GPU/phone performance benchmark exists for 1.4.0.
- Labels use collision avoidance and priority but can still overlap at some zooms or be hidden behind dense markers.
- Map history keeps at most 240 yearly snapshots; older years are dropped from the selector.
- Schema 2 migration is tested with synthetic schema 0/1 saves; there are no production saves from older versions in the repository.
- Victory thresholds in `simulation.js` are still not fully aligned with the descriptive text in `GS_VICTORIES`.
- Localisation coverage is machine-checked for keys and placeholders, not professionally proofread.
- Mod validation protects registries and IDs, but any mod content is still game-rule content chosen by the player; packs are not sandboxed code (they are pure JSON data) and stored-only country/province/scenario sections are not applied to live geometry in 1.4.0.

## 1.8.0 additions (save schema 4)

- **New modules:** `data_history.js`, `society.js`, `crisis.js`, `espionage.js`; all pure ES modules shared by browser and Node tests.
- **State:** `state.inflation {index, rate, moneySupply, output, history}`, `state.diplomacy.{ultimatums,sanctions,congresses}`, per-country `crisis`, `civilWar`, `intel {network,counter,networks,secrets,missions}`, `chronicle`, `occupationPolicy`, per-province `minorities`, `culturalTension`, `culturalAutonomy`, `resistance`, `assimilation`, `siege`, `identity`, `identitySinceYear`, `settlementTier`.
- **Simulation order:** daily espionage resolution and invasion-plan processing sit beside army movement and sieges; monthly society, crisis/civil-war, ultimatums and inflation processing run with the other monthly systems. Every new command is validated in `commands.js` (ultimatums, sanctions, secret treaties, war calls, invasion plans, occupation policy, autonomy, espionage missions, civil-war outcomes).
- **UI:** 22 panels (new `factions`), 24 map modes (new `unrest`), extended History (year filter, realm chronicle, province timeline), Intelligence, Military (sieges, policy, planner, war calls, abilities), Diplomacy (war calls, ultimatums, sanctions, secret treaties, congresses) and province panel (culture, society, autonomy, siege, identity). Dynamic texts use `key`/`vars` with English defaults in `src/lang/en.js`.
- **Migration:** schema 3 → 4 fills defaults for all new fields and copies existing history into country chronicles; tested with schema 0/1/2/3/4 saves.

## 1.9.0 additions (save schema 5)

- **New modules:** `data_living.js` (all living-world, credit, investment, trade and AI-planning balance constants plus `GS_AI_DECISIONS`/`GS_AI_REASONS`), `livingworld.js` (demography, migration, independence, home rule, suppression, war toll, reconstruction), `ai_log.js` (`aiNote`, `aiRecentDecisions`, decision text keys).
- **State:** `state.demographics {history, last, yearAcc}`, `state.trade.{regional,priceHistory,pressures}`, `state.diplomacy.{history,guarantees}`, per-country `bonds`, `creditRating`, `creditScore`, `reconstruction`, `reconstructionSpend`, `warToll`, extended `ai.{decisions,threats,prep}`; per-province `independence`, `entrenchment`, `investment`, `rebuildProgress`, `migrationIn/Out`, `migrationNet`, `refugeeIn`, `refugeesOut`, `demography`, `specialization`.
- **Simulation order:** daily living-world/military upkeep; monthly demography, migration, regional prices, independence, reconstruction/war toll and AI planning run beside the existing monthly systems. New commands in `commands.js`: `grantHomeRule`, `suppressMovement`, `investProvince`, `issueBond`, `repayBond`, `entrenchArmy`, `reinforceArmy`, `propose-treaty` sweetener input, `demandVassalTribute`, `grantVassalPrivileges`, `negotiateIndependence`; AI uses the same validated command paths and pays the same costs.
- **Migration:** schema 4 → 5 fills defaults for every new field and keeps old saves playable; tested with schema 4 saves stripped of 1.9.0 fields.
- **UI:** province (autonomy stage, independence bar, investment, entrenchment, reconstruction, migration flows), overview, economy (credit, bonds, local vs world prices, reconstruction), trade (profit/risk table), military (entrenchment, shaken, war exhaustion, entrench/reinforce), population (demography, migration and independence columns), intelligence (recent decisions, threats, credit, war prep, recovery, independence movements, war toll), diplomacy (sweetener input, vassal management, relationship history, negotiated independence), factions (hot independence provinces).

## 2.0.0 additions (save schema 6)

- **New modules:** `data_empires.js`, `empires.js`, `ui_empires.js`; tests for the 2.0.0 systems live in `tools/gstest.mjs` and `tools/modtest.mjs`.
- **World:** `worldDetail` setting (`expanded` 192 provinces default, `classic` 96); `GS_CLASSIC_PROVINCE_IDS` preserves the old 96; `buildWorld(seed, detail)` and `validateWorld` cover both. New province roles and landmarks (`industry`, `industrial_city`, `railway_junction`, `great_hospital`).
- **State:** schema 6, `GS_GAME_VERSION = '2.2.0'` in the current release (was `'2.1.0'`). New state containers: `worldDetail`, `trade.embargoes`, `trade.tariffHistory`, `organizations`, plus per-country stage/institutions/reforms/councils/factions/movements/tradePolicy/industrialization/claims/influence and per-province identity/professions/industrialization/pollution/inequality.
- **Simulation order:** monthly `processEmpiresMonth` runs before `processMonth` (professions, industry, institutions and stage, research/AI reforms and industry, tariffs, movements, culture/religion, organisations); `processEmpiresLateMonth` runs after `processPoliticsMonth` so cultural and religious influence includes realm bonuses. Yearly statistics add output, industry, pollution, coal, steel, stage, cultural/religious influence, tariffs, movement pressure, organisations and infrastructure score.
- **Commands:** `enactReform`, `addressMovement`, `setTariff`, `setEmbargo`, `foundOrganization`, `joinOrganization`, `leaveOrganization` — all validated, with real gold/influence/resource costs. AI uses the same cost and availability rules.
- **UI:** `ui_empires.js` renders Civilization, Reforms and Industry panels and the tutorial; `ui_panels.js` routes them and adds world selector, filters, chart categories and resource icons; `ui_map2d.js` colours the four new map modes from real data.
- **Migration:** schema 5 → 6 fills defaults and selects Classic World for old saves; expanded saves keep 192 provinces and all 2.0.0 data. Tested with stripped schema 5 saves and deserialize/simulate.

## 2.2.0 additions (The Command & Chronicle Update, save schema 6)

- **Version:** `GS_GAME_VERSION = '2.2.0'`; schema remains 6, old saves load unchanged and no new state containers were needed.
- **AI organisations:** `aiOrganizations(state, c)` in `ai.js`, called from `aiThink` after `aiDiplomacy`; personality preferences (`AI_ORG_PREFS`) and founders (`AI_ORG_FOUNDERS`); 180-day cooldown; leaves an organisation when at war with a fellow member; joins a friendly existing organisation (leader relation >= 12) with real entry fee + 150 x price-level reserve + 60 gold; founds with prestige >= 12, treasury >= 260 and cost + reserve + 140 gold. Decision log ids `org_founded`, `org_joined`, `org_left` in `GS_AI_DECISIONS` with EN/DE/PL text.
- **AI diplomacy tuning:** `aiDiplomacyAdvanced` ultimatum gate: aggressive personality, day > 240, 300-day cooldown, stability > 35, war exhaustion < 35, influence >= 10 (the real cost); gold tribute also considered when no cedeable border province exists. Peace-congress gate: respected personality, 400-day host cooldown, treasury > 200, influence >= 14 (the real cost), at least one foreign war, existing 365-day global rule; the host's own wars are excluded and a failed call does not start the cooldown.
- **Tests:** five new AI-organisation checks in `tools/gstest.mjs` (492 passed / 0 failed); version assertion 2.2.0. Observer behaviour measured with temporary scripts, not fixtures: 1–2 accepted AI ultimatums per 20–25 years, 2–3 active AI-founded organisations per run, occasional AI-hosted congresses. `tools/balancetest.mjs` was not re-run.

## 2.1.0 additions (The Stability & Multiplayer Update, save schema 6)

- **Version:** `GS_GAME_VERSION = '2.1.0'`; schema remains 6 so 2.0.0 saves load unchanged. No Grand Strategy multiplayer or new gameplay systems were added in 2.1.0.
- **Migration fixes:** schema 0 and schema 1 saves now both pass through the combined `schema < 2` migration (ports plus diplomacy rivals/memories, `mapHistory`, `settings.historyYear`); missing `worldDetail` is derived from the saved province count (>96 → expanded, otherwise classic); a schema-5 regression test locks this.
- **Save robustness:** `listSaves` validates top-level shape and `state`/`countries`/`provinces` objects and marks structurally invalid files corrupt; `loadFromSlot` writes `gs_save_backup_<slot>` only for valid-shaped older saves, leaving corrupt files untouched. `tools/savetest.mjs` covers slots, corruption, quota/errors, migrations, backups and key isolation.
- **Tests and balance:** `gstest` includes schema-0 and schema-5 regressions plus the 2.1.0 version assertion; `stresstest` runs 40 games across all realms, both world sizes, difficulties, all 14 scenarios and two 1095-day campaigns; `docs/BALANCE_REPORT_2.1.0.md` holds the regenerated observer-AI matrix.

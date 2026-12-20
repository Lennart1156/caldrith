# Caldrith — Grand Strategy Design

Version 1.3.0 · menu label **Grand Strategy – 2D** / **Grand Strategy – 3D BETA**

## 1. Vision

Caldrith now holds two games in one world:

- **Classic RTS** — the original real-time strategy game on `game.html`, unchanged in rules, maps, campaigns, editor, multiplayer, controls, art, saves and settings.
- **Grand Strategy** — a separate, slower-burning realm simulation on `strategy.html`: govern one of eight medieval realms (or watch all eight in Observer Mode), manage provinces, taxes, estates, laws, research, courts, diplomacy, armies and navies across decades of a living map of Europe.

The design goal is **readable depth**: every number on screen has a cause the player can trace, every action goes through one validated command path, and the world keeps running believably when the player is not clicking.

## 2. Pillars

1. **One shared world, two presentations.** The 2D political map and the WebGL2 3D Beta view read the same `GrandStrategyGame.state` and the same saves. Neither presentation owns a private copy of the simulation.
2. **Simulation first, presentation second.** All rules live in DOM-free modules (`src/grandstrategy/*`) that run in Node. The UI only renders state and dispatches commands.
3. **Classic RTS is untouched.** Grand Strategy has its own shell, styles, save keys (`gs_save_*`, `gs_settings`) and tests. Classic RTS only gained the three-entry mode row in its main menu.
4. **No dependencies, no build step.** Vanilla ES modules, Canvas 2D, WebGL2 and Web Audio. 3D is a progressive enhancement with a safe 2D fallback.
5. **Everything translated, everything accessible.** Every visible Grand Strategy string uses `t()` and is covered in English, German and Polish; keyboard shortcuts, colourblind-friendly map colours, UI/text scaling and responsive layout are included.

## 3. World

- **8 realms**: Iberia, Francia, Britannia, Germania, Italia, Byzantium, Scandinavia, Rus. Each has a ruler, heir, dynasty, culture, religion, government, personality, two national ideas (traits), colour and capital.
- **64 provinces** (8 per realm, capital first), grown deterministically over a 160×100 raster of the hand-drawn Europe coastline used by Classic RTS. Each province has terrain (plains, coast, hills, forest, mountains), a main resource, climate-driven seasonal weather, population, development, infrastructure, stability, devastation, buildings, supply capacity and strategic value.
- **Target scale**: the design target remains **80–120 provinces**. The current build ships 64 polished provinces with validated adjacency, islands and sea crossings; expanding the roster is the main world-growth roadmap item (see §12).
- **Land and sea**: borders follow raster growth; coastal provinces, islands (British Isles, Mediterranean islands, Scandinavia) and sea crossings connect the map for armies and fleets. Weather varies by latitude, longitude, season and year.

## 4. Core systems

### 4.1 Time and calendar

- Daily calendar from scenario start to end date. Speeds 1–5 map to 260/140/80/45/22 ms per day; Space pauses; the topbar shows date, pause state and speed.
- **Daily**: construction progress, research/focus progress, army/fleet movement, battles, occupation, collapse timers, AI thinking (staggered across realms) and event checks.
- **Monthly (day 1)**: province production, national budget (tax, trade, army/fleet/admin/court/building/research/interest costs), food and manpower, estate and stability drift, ruler lifecycle, war score.
- **Yearly (1 January)**: yearly statistics, cleanup of defeated realms and victory evaluation.

### 4.2 Economy

- **Nine resources**: food, timber, stone, iron, horses, tools, cloth, salt, luxury goods. Provinces produce goods by population, economy, development, stability, terrain, season, weather and local buildings; surplus goods can be sold and shortages bought on a dynamic market with price drift.
- **Treasury**: taxes and trade income flow in monthly; expenses cover army and fleet upkeep, administration, court, building upkeep, research and debt interest. Treasury below −800 triggers sovereign default: debt is written off with a stability and prestige penalty.
- **12 province buildings**: farmsteads, dirt roads, market town, workshops, mines, harbour (coastal only), fortifications, grammar school, church and monastery, town hall, warehouses, university (requires a grammar school). Each has a cost, build time, level cap and local effects; construction is queued per realm (province queue cap 5), can be prioritised or cancelled for a 50% refund.
- **Development**: provinces can be developed directly with gold and stone for long-term output growth; rich AI realms do this automatically.
- **Trade**: trade agreements generate income; trade routes feed the trade map mode and 3D routes.
- **Food and manpower**: food shortages hurt stability and population; manpower feeds army recruitment. Market trading, seasonal modifiers and weather make the economy vary year to year.

### 4.3 Politics and realm management

- **Stability, legitimacy, prestige, national unity, war exhaustion, corruption and administrative efficiency** shape income, unrest and victory conditions.
- **6 estates** (nobility, clergy, merchants, guilds, peasantry, military leadership) with influence, loyalty and wealth; laws, decisions and events shift their mood.
- **8 governments** (absolute monarchy, feudal monarchy, constitutional monarchy, republic, oligarchy, tribal confederation, theocracy, military government), each with distinct modifiers; changing government costs influence and prestige and suits certain play styles.
- **12 law categories** with three options each (taxation, military obligations, land ownership, trade regulation, religious tolerance, education, administration, regional autonomy, succession law, court policy, infrastructure investment and more), each with trade-offs for the treasury, stability and estates.
- **Cultural and religious policies** with three options per category.
- **24 technologies** in two eras, with prerequisites, gold cost and research time (320 days era 1, 540 days era 2); bonuses span agriculture, construction, administration, trade, navigation, military organisation, logistics, education, science, metallurgy, diplomacy, medicine, architecture and government.
- **25 national focuses** (17 shared + 8 realm-specific), some mutually exclusive, costing influence and sometimes gold and taking 120–180 days.
- **10 national decisions** with costs, requirements, cooldowns and effects (councils, tax reform, privileges, royal weddings, guild protection, education, frontier settlement, debased coin, amnesty, chroniclers).
- **Royal court**: eight advisor roles with generated candidates, skill, traits, loyalty, appointment and dismissal.
- **Rulers, heirs and succession**: age, abilities, traits and dynasty; rulers age, die and are succeeded by heirs, which affects legitimacy and may trigger succession events.
- **12 event families** with two choices each, triggered by food surplus/shortage, stability, trade, prestige, war exhaustion, succession or random chance, with cooldown and AI auto-resolution.

### 4.4 Diplomacy

- Bilateral **relations** and **trust** for every realm pair, improved by envoys and gifts; drift and events change them.
- **Treaties**: non-aggression pacts, trade agreements, alliances, military access, royal marriages, guarantees and vassalage, with acceptance evaluated from relations, trust, relative strength and existing pacts.
- **War declarations** require a reason (for example border claims, territorial claims, broken treaty, trade conflict) and notify the target. Alliances can pull partners into wars. Truces block immediate re-declaration.
- **War score and war exhaustion** update monthly from occupation, battles and duration. Peace is negotiated in a conference: occupied enemy provinces can be transferred (owner changes only through the treaty, never directly by combat alone), reparations can be demanded, and white peace is available. Invalid terms (such as demanding a province you do not control) are rejected.
- **AI peace feelers**: winning sides demand one occupied province, losing sides offer one, tired sides accept white peace, and long fully occupied realms can collapse under occupation.
- **Intelligence**: network and counter-intelligence values; investing intelligence improves information and diplomatic options.

### 4.5 Military and navy

- **7 army templates** (garrison, balanced host, cavalry host, infantry legion, siege train, royal guard requiring Standing Companies, mercenary company with higher upkeep) built from infantry, cavalry and artillery regiments. Armies cost gold/timber/manpower, have upkeep, strength, organisation, morale, supply, generals (skill, traits, loyalty) and experience.
- **Movement**: armies march province by province along adjacency or sea crossings. Peaceful foreign borders and closed borders require war or military access. Armies enter enemy provinces only at war.
- **Battles and occupation**: opposing armies fight daily with terrain defence, fortification, general skill, organisation, morale and supply; defeated armies retreat; surviving armies besiege and occupy provinces. Occupation is tracked separately from ownership and causes devastation and war exhaustion.
- **Frontlines**: create/delete fronts against a rival; AI uses fronts with advance/defend stances.
- **Supply and attrition**: supply capacity depends on province infrastructure, roads, warehouses and ports; overstacking or hostile terrain causes attrition.
- **Navy**: build fleets at coastal provinces with ports; fleets have warships, transports and admirals; armies can cross sea crossings when a fleet with enough transports waits in the province. Trade routes and naval-capacity modifiers tie the navy to the economy.

### 4.6 Victory and defeat

- The data defines **8 victory themes**: territorial dominance, economic supremacy, diplomatic influence, cultural influence, technological leadership, religious influence, dynastic prestige and historical survival, plus per-realm national objectives where present.
- `checkVictory` in `simulation.js` awards achievements at yearly ticks and records the first achievement as the world's victory banner; the player can continue after victory (`continueAfterVictory`).
- Realms can be defeated by losing every province, and a realm fully occupied with no field army for 365 days collapses and releases its land to its controllers.

## 5. Scenarios and start flow

- **11 scenarios** with different start/end dates and bonuses: The Fractured Kingdoms (1066–1200; default), The Rise of Caldrith, The Age of Rival Crowns, The Great Continental Crisis, The Last Imperial Alliance, The Northern Ascendancy, The Fall of the Old Empire, The Century of Prosperity, The War of Broken Crowns, The New Imperial Age and Sandbox Chronicle.
- Start screen: scenario cards, world-seed input, Observer Mode toggle, eight country cards (with government, personality, culture, religion and capital), **Begin the chronicle** and **Load game**.
- URL parameters used by tests and shortcuts: `?auto=1&scenario=<id>&country=<id>&seed=<n>&mode=3d`; `strategy.html?mode=3d` opens the start screen in 3D mode with a Beta notice.

## 6. Interface (2D)

- **Topbar**: realm, ruler, date and scenario, treasury, manpower/resource summaries, stability, national focus, speed/pause controls, 2D/3D toggle, notifications, saves, help, settings and exit.
- **Left navigation**: 20 realm panels — country overview, politics, government, royal court, national focus, economy, construction, trade, research, diplomacy, military, navy, logistics, population, culture, religion, intelligence, statistics, world history, decisions.
- **Map**: 2D political canvas with province fills, borders, occupation stripes, capital/army/fleet/battle markers, labels, search, zoom, drag/arrow/WASD pan, minimap and 21 map modes with legends.
- **Province inspector** and **tooltip**: terrain, owner/controller, weather, population, culture, religion, resource, development, infrastructure, fortification, port, stability, supply, tax/trade income, food output, strategic value, devastation, garrison defence, neighbouring provinces, present forces, buildings with build buttons and a direct **Develop province** action. A **Inspect realm** button switches the panels to inspect a foreign country.
- **Modals**: event choices (pausing simulation until answered), saves, settings, help, notifications, confirmations.
- **Accessibility and layout**: desktop, medium and mobile breakpoints; touch-scroll navigation; UI scale and text size sliders; colourblind-friendly palette toggle; labels/borders toggles; keyboard shortcuts and focus outlines.

## 7. 3D Beta

- Real **WebGL2** presentation layered over the same state: triangulated terrain mesh with smoothed relief and province colours, animated water shader with edge fade, borders, selection highlight, routes, capital/army/fleet/battle markers, projected label overlay, orbit/pan/zoom camera and GPU province picking. Graphics presets Low/Medium/High adjust water quality, waves, effects, render distance, label density and resolution scale.
- Clearly labelled **GRAND STRATEGY – 3D BETA** in the Classic RTS menu, the 2D topbar toggle, the start screen notice, the in-stage banner and the fallback panel.
- Strictly read-only towards simulation state; clicks select provinces through the normal UI path.
- When WebGL2 is unavailable or initialisation fails the game shows the reason, keeps simulating in 2D and offers **Return to 2D**; saves are unaffected.
- Full status and verified evidence: [3D_BETA_STATUS.md](3D_BETA_STATUS.md).

## 8. AI

Every non-player realm is governed independently by a utility AI (`ai.js`) with ten personality profiles, covering finance, construction, development, research, focus, laws, decisions, court, military, diplomacy, war, peace feelers and event choices. See [AI_DESIGN.md](AI_DESIGN.md) and [GRAND_STRATEGY_BALANCE.md](GRAND_STRATEGY_BALANCE.md).

## 9. Saves and data safety

- Grand Strategy keys: `gs_save_1`…`gs_save_6`, `gs_save_auto`, `gs_save_quick`; settings `gs_settings`. Classic RTS `ec_save_*` and `ec_settings` are never touched.
- Saves store a metadata header and the full state, with schema migration, field normalisation, derived-cache rebuild and corrupt-save reporting.
- Autosave runs every 365 simulated days; manual save/load/delete is available from the start screen and in-game modal. Saves are shared by 2D and 3D.
- A 64-province save at 17 May 1067 measured about 199.5 KB as JSON text in a browser test.

## 10. Languages

English is the source language; German and Polish dictionaries cover **2,100 keys** each with matching `{placeholders}` and no empty entries (`node tools/langcheck.mjs`). Language can be switched live in Settings; `<html lang>` updates. Classic RTS translations and its 939-key baseline remain intact inside the larger dictionary.

## 11. What is intentionally not in this version

- Classic RTS mechanics, maps, AI, multiplayer, campaigns, editor, art and balance were not redesigned; only the mode menu row was added.
- No multiplayer or cloud saves for Grand Strategy; saves are local browser storage.
- No mod loading, no map editor for Grand Strategy, no user-created scenarios.
- 3D Beta has no shadow maps, model animation, or province micro-models; terrain is a stylised mesh, not photorealistic terrain.
- The world has 64 provinces, below the 80–120 design target; no additional map of another continent.
- Localisation is complete by key coverage, not professionally proofread.

## 12. Roadmap

1. Expand the province roster from 64 toward 80–120 while preserving adjacency, sea crossings and 3D mesh parity.
2. Align every victory tooltip with its exact `checkVictory` threshold and add dedicated victory-condition tests.
3. Optional 3D Beta upgrades: shadow maps, richer coast shading, collapsible HUD, better label decluttering, mobile gesture verification on real devices.
4. More Grand Strategy balance seeds and a dedicated long-run matrix report.
5. Player-facing polish: tutorial hints during the first year, deeper notification filters, save export/import UI, and proofreading passes for DE/PL.

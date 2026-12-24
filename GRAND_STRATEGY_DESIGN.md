# Caldrith — Grand Strategy Design

Version 3.0.0 — The Shared Crown Update (shared campaigns, map readability, keyboard navigation) · menu entry **Grand Strategy** · one dynamic 2D/3D world map

## 1. Vision

Caldrith now holds two games in one world:

- **Classic RTS** — the original real-time strategy game on `game.html`, unchanged in rules, maps, campaigns, editor, multiplayer, controls, art, saves and settings.
- **Grand Strategy** — a slower-burning realm simulation on `strategy.html`: govern one of eight medieval realms (or watch all eight in Observer Mode), manage provinces, taxes, estates, laws, research, courts, diplomacy, armies and navies across decades of a living map of Europe.

The design goal is **readable depth**: every number on screen has a cause the player can trace, every action goes through one validated command path, and the world keeps running believably when the player is not clicking.

## 1b. Shared campaigns (3.0.0)

- **Seats:** `state.multiplayer = { version: 1, enabled: true, hostCountry, seats: { [countryId]: { name, peerId, host, joinedDay } } }` is saved with the campaign. `state.playerId` remains the host realm in the canonical state; `game.localPlayerId` sets the realm each peer sees and commands. `isHumanSeat` / `humanSeatIds` in `state.js` keep AI, notifications and victory checks seat-aware. Single-player saves have `multiplayer: null`.
- **Authority:** the host is the only clock. It runs `advanceRealTime`, broadcasts each day batch as `gsday { days, dayCount, hash }` and sends a checksum every 30 days. Guests never advance locally; they apply `advanceRemoteDays` and compare the checksum. A mismatch or `gsresync` triggers a host snapshot that every client reloads, and the host serializes once so host and clients deserialize the identical save string (derived caches differ after a round trip).
- **Orders:** guests send `gscmd` to the host; the host sanitises the command, validates it with `dispatchCommand` for the sender's seat and broadcasts the accepted command. Clients replay it through `dispatchCommand`. Time controls are host-only. Rejections go back privately as `gsres`.
- **Lobby and reconnect:** room code, member list, realm claims, reserved seats from a saved campaign. A dropped guest keeps its seat; `gsrejoin` with the same peer id gets a fresh snapshot. If the host leaves, clients are told and can save and re-host; there is no host migration or AI takeover in shared campaigns.
- **Saves:** schema 7. Loading a saved shared campaign opens **Re-host this shared campaign**; guests rejoin with their old name to reclaim a seat. Remaining seats stay AI.
- **Transport:** `tools/server.mjs` relay enforces host-only messages, binds identity and caps frames at 24 MB. Shared campaigns need the local server and do not run on static GitHub Pages.
- **Interface:** start screen **Play with friends**, lobby modal, in-game status bar, reconnect/ended modals. See `src/grandstrategy/ui_mp.js` and `ui.js`.

## 1.1 What 1.7.0 adds in depth

- **Economy:** six shared national projects with five levels each and permanent national modifiers (eight realm-owned national projects joined them in 2.4.0, 14 projects total); a new Merchant Exchange building (16 buildings total); province roles, five trade-hub tiers, regional integration, net migration and landmarks; monthly strategic supply and demand for tools, iron, horses, cloth, salt and luxury goods with shortages; overextension beyond twelve provinces; higher army, fleet, court and treaty upkeep; a temporary reconstruction dividend after war.
- **Diplomacy:** province sales and border exchanges with compensation, economic aid, loans with interest and default, international peace and trade conferences, mediation between two warring realms, multi-stage peace counter-offers, coalitions against aggressive great powers, mutual guarantee requests, and three lasting treaties (joint infrastructure pact, joint trading company, strategic partnership).
- **Event chains:** eight two-stage chains (16 events) tied to real state: crisis and reform, long peace, succession, merchant charters, defeat, great works, vassal autonomy and crowded trade cities.
- **Saves:** schema 4, migration from every older schema with a pre-migration backup, JSON export and import, readable errors and migration hints in the save list.
- **World map:** one shared state for 2D and 3D, lighter renderer checks (hashed terrain/border signatures, throttled marker rebuilds while dragging, label repaint skipping when idle), touch/pinch support and automatic 2D fallback with retry after WebGL context loss.

## 2. Pillars

1. **One shared world, one camera.** The 2D political map and the 3D landscape are two framings of one presentation. Far out and top-down it is a clear 2D political map; tilting and zooming blends orthographic projection, perspective projection and relief height into a 3D world. Both read the same `GrandStrategyGame.state`, the same provinces, armies, countries, resources and saves. There is no separate 3D mode and no test label.
2. **Simulation first, presentation second.** All rules live in DOM-free modules (`src/grandstrategy/*`) that run in Node. The UI only renders state and dispatches commands.
3. **Classic RTS is untouched.** Grand Strategy has its own shell, styles, save keys (`gs_save_*`, `gs_settings`) and tests. Classic RTS only gained a two-entry mode row in its main menu (Classic RTS and Grand Strategy).
4. **No dependencies, no build step.** Vanilla ES modules, Canvas 2D, WebGL2 and Web Audio. 3D is the primary renderer where WebGL2 is available; the 2D canvas map remains the safe fallback.
5. **Translated interface, accessible controls.** Every UI label, data name, tooltip, date and new panel string uses `t()` and is covered in English, German and Polish; dynamic narrative sentences in world history, notifications and province histories remain English. Keyboard shortcuts, colourblind-friendly map colours, UI/text scaling and responsive layout are included.

## 3. World

- **8 realms**: Iberia, Francia, Britannia, Germania, Italia, Byzantium, Scandinavia, Rus. Each has a ruler, heir, dynasty, culture, religion, government, personality, **four national traits (at least two unique to the realm)**, colour, capital and a distinct identity: region, starting government, advantage, drawback, diplomatic interest, starting laws/resources/treasury/development, army/fleet and three national objectives. See section 5.
- **96 provinces** (12 per realm; all 64 earlier provinces and capitals preserved), grown deterministically over a 160×100 raster of the hand-drawn Europe coastline used by Classic RTS. Each province has terrain (plains, coast, hills, forest, mountains), a main resource, a climate zone with season- and weather-dependent temperature, population, living standard, unemployment, literacy, industry, development, infrastructure, stability, devastation, buildings, supply capacity and strategic value.
- **Ownership is separate from control.** Military occupation changes the controller, never the owner; ownership changes only through a peace treaty or collapse.
- **Land and sea**: borders follow raster growth; coastal provinces, islands (British Isles, Mediterranean islands, Scandinavia) and sea crossings connect the map for armies and fleets. Weather varies by latitude, longitude, season and year.

## 4. Core systems

### 4.1 Time and calendar

- Daily calendar from scenario start to end date. Speeds 1–5 map to 260/140/80/45/22 ms per day; Space pauses; the topbar shows date, pause state and speed. AI behaviour does not depend on speed because it is scheduled by simulated days.
- **Daily**: construction progress, research/focus progress, army/fleet movement, battles, occupation, collapse timers, AI thinking (staggered across realms) and event checks.
- **Monthly (day 1)**: province production, national budget (tax, trade, army/fleet/admin/court/building/research/interest costs), food and manpower, population and society drift, estate and stability drift, ruler lifecycle, diplomacy (memories, rivalry, liberty desire, tension), war score.
- **Yearly (1 January)**: yearly statistics including living standard, literacy rate, influence, legitimacy and world tension, historical map snapshot (owner and controller of every province, up to 240 years), cleanup of defeated realms and victory evaluation.

### 4.2 Economy

- **Nine resources**: food, timber, stone, iron, horses, tools, cloth, salt, luxury goods. Provinces produce goods by population, economy, industry, development, stability, terrain, season, weather and local buildings; surplus goods can be sold and shortages bought on a dynamic market with price drift.
- **Treasury**: taxes and trade income flow in monthly; expenses cover army and fleet upkeep, administration, court, building upkeep, research and debt interest. Treasury below −800 triggers sovereign default: debt is written off with a stability and prestige penalty.
- **16 province buildings**: farmsteads, dirt roads, market town, **Merchant Exchange** (requires a market town level 2; raises trade, tax and trade-hub tier), workshops, mines, harbour (coastal only), fortifications, grammar school, church and monastery, town hall, warehouses, university (requires a grammar school), **bridges and culverts** (require a road level), **public granaries** and **Sawmills** (raise timber output in forested/timber provinces). Each has a cost, build time, level cap and local effects; construction cost changes with terrain (mountains and dense forests cost more, river/coast provinces cheaper to supply), is queued per realm (province queue cap 5), and can be prioritised or cancelled for a 50% refund.
- **Development**: provinces can be developed directly with gold and stone for long-term output growth; cost depends on terrain, and rich AI realms do this automatically. Terrain also changes defence, supply and trade output, so the same building is not equally good everywhere.
- **Trade**: trade agreements generate income; trade routes feed the trade map mode and 3D routes.
- **Society and unemployment (2.3.0):** monthly unemployment pulls the living-standard target down; a population-weighted realm society summary feeds stability, approval, unrest and migration appeal (which also values infrastructure).
- **Food and manpower**: food shortages hurt stability and population; manpower feeds army recruitment. Market trading, seasonal modifiers and weather make the economy vary year to year.

### 4.3 Politics, society and realm management

- **Stability, legitimacy, prestige, national unity, war exhaustion, corruption and administrative efficiency** shape income, unrest and victory conditions.
- **Society consequences (2.3.0):** `realmSocietySummary()` averages living standard, unemployment, literacy, urbanisation, births, deaths, migration and refugees by population each month; strained realms lose stability and approval and gain unrest in `processPoliticsMonth`.
- **8 estates** (nobility, clergy, merchants, guilds, peasantry, military leadership, **burghers**, **officials/administration**) with influence, loyalty and wealth; laws, decisions and events shift their mood.
- **8 governments** (absolute monarchy, feudal monarchy, constitutional monarchy, republic, oligarchy, tribal confederation, theocracy, military government), each with distinct modifiers; changing government costs influence and prestige, has a 365-day cooldown (including on the first day), and goes through the shared `reformGovernment` helper used by both the player and AI.
- **11 law categories** with three options each (taxation, military obligations, land ownership, trade regulation, religious tolerance, education, administration, regional autonomy, succession law, court policy, infrastructure investment and more), each with trade-offs for the treasury, stability and estates.
- **Cultural and religious policies** with three options per category.
- **34 technologies** in two eras, with prerequisites, gold cost and research time (320 days era 1, 540 days era 2); bonuses span agriculture, construction, administration, trade, navigation, military organisation, logistics, education, science, metallurgy, diplomacy, medicine, architecture, government, energy and communication. Later additions include Land Reclamation, Chartered Companies, Military Academy, Road Engineering, State Archive, Shipbuilding Yards, Watermills, Royal Post, Printing Workshops and Banking Houses. Realms behind the technology leader gain a bounded catch-up research bonus (`techLag`, at most +15%).
- **37 national focuses**: shared focuses plus realm-specific trees (two tiers per realm), some mutually exclusive, costing influence and sometimes gold and taking 120–180 days.
- **21 national decisions** with costs, requirements, cooldowns and effects: the 13 shared decisions (councils, tax reform, privileges, royal weddings, guild protection, education, frontier settlement, debased coin, amnesty, chroniclers, **Convene the Estates**, **Levy War Taxes** (only available at war) and **Raise Customs Duties**) plus one **national decision per realm** (540-day cooldown, only available to its own realm): Ordinance of the Frontier, Convene the Estates General, Charter the Wool Staple, Confirm the Imperial Diet, Charter the Banking Houses, Restore the Themata, Proclaim the Leidang and Charter the River Towns. Foreign national decisions are rejected by validation and shown disabled.
- **Royal court**: eight advisor roles with generated candidates, skill, traits, loyalty, appointment and dismissal.
- **Rulers, dynasties and succession**: each ruler has a name, age, dynasty, abilities, traits, legitimacy, heir, reign start and **political alignment** (Militarist, Diplomat, Reformer, Traditionalist, Trader), which shapes government modifiers. Rulers age and die; succession laws select the successor. Child rulers start a **regency** until coming of age (weaker royal authority); disputed or weak successions can create a two-year **succession dispute** that lowers stability and legitimacy. A ruler chronicle records past rulers with reign end and alignment.
- **22 event families** with two choices each, triggered from real state (food surplus/shortage, stability, trade and trade agreements, prestige, war exhaustion, succession age, urban crowding and disease risk, migration pressure, military discontent, dynasty, legitimacy, corruption, unrest, approval, treasury crisis, famine, recession, booms, infrastructure strain, border tension, world tension and war), with cooldown and AI auto-resolution.

### 4.4 Diplomacy

- Bilateral **relations** and **trust** for every realm pair, improved by envoys and gifts; drift and events change them.
- **Treaties**: non-aggression pacts, trade agreements, alliances, **defensive pacts**, **federations** (alliance-level ties that add trade and military access, with easy call to arms), military access, royal marriages, guarantees and vassalage, with acceptance evaluated from relations, trust, relative strength, existing pacts, rivalries and remembered broken treaties.
- **Rivalries**: a realm can name up to three rivals; rivalry lowers relations, raises tension and blocks alliances/pacts with that realm until ended. Automatic rivalries are capped at three.
- **Relation drift (2.3.0):** monthly relations move slowly toward a natural target set by the strongest tie or conflict: alliance +26, defensive pact +15, trade +8, marriage +6, neutral 0, rivalry -38, war -70 (step `clamp((target - relation) * 0.008, ±0.4)`).
- **Memory of broken treaties**: cancelling an alliance, defensive pact, federation or guarantee, declaring war on a treaty partner or breaking vassalage creates a persistent memory with a weight and expiry. Memories reduce willingness to sign new pacts even after relations recover.
- **International tension**: a public 0–100 measure built from active wars, battles, rivalries, broken-treaty memories and war exhaustion. High tension makes AI realms more cautious about new wars.
- **Vassals and independence**: vassals build **liberty desire** from cultural difference, overlord instability, war exhaustion, low legitimacy and their own prestige. A vassal with high liberty desire can **declare independence**, which ends vassalage and starts an independence war; the overlord may also grant independence.
- **War declarations** require a reason and carry a **war goal** (default: the target's capital, with bonus war score when held). Defensive pacts, alliances, federations and guarantees can pull partners into wars. Truces block immediate re-declaration.
- **War score and war exhaustion** update monthly from occupation, battles and duration. Peace is negotiated in a conference: occupied enemy provinces can be transferred (owner changes only through the treaty, never directly by combat alone), reparations can be demanded, and white peace is available. Invalid terms (such as demanding a province you do not control) are rejected.
- **AI peace feelers**: winning sides demand one occupied province, losing sides offer one, tired sides accept white peace, and long fully occupied realms can collapse under occupation.
- **Intelligence and threat assessment**: network and counter-intelligence values; investing intelligence improves information and diplomatic options. The Intelligence panel shows a shared threat assessment for every neighbour (border and sea-route proximity, relative army strength, relations, rivalries, treaties, active wars, war exhaustion) with factor labels, plus each foreign realm's current strategy, AI difficulty, budget, building plan and (2.3.0) Objectives, Economic priority, Military intention, Diplomatic intention, Social conditions and the reasons behind them from its stored `lastPlan.intentions`.

### 4.5 Military and navy

- **7 army templates** (garrison, balanced host, cavalry host, infantry legion, siege train, royal guard requiring Standing Companies, mercenary company with higher upkeep) built from infantry, cavalry and artillery regiments. Armies cost gold/timber/manpower, have upkeep, strength, organisation, morale, supply, equipment, experience, generals (skill, traits, loyalty, experience) and can be assigned to frontlines.
- **Military doctrines**: each realm maintains one of four doctrines — Feudal Host (cheaper recruitment, defence, organisation), Standing Army (organisation and attack, higher upkeep), Cavalry Shock (strong attack and march speed, weaker defence) or Defensive Warfare (strong defence and forts, slightly weaker attack). Changing doctrine costs influence and has a 180-day switching cooldown.
- **Generals** gain experience in battle; enough experience raises skill and can add a specialisation trait. Battles are decided by strength, equipment, morale, organisation, terrain, fortification, general skill, supply, technology, doctrine and weather.
- **Movement**: armies march province by province along adjacency or sea crossings. Peaceful foreign borders and closed borders require war or military access. Armies enter enemy provinces only at war.
- **Battles and occupation**: opposing armies fight daily; losers retreat; surviving armies besiege and occupy provinces. Occupation is tracked separately from ownership and causes devastation and war exhaustion.
- **Frontlines**: create/delete fronts against a rival, assign or unassign armies from the Military panel, and set advance/defend stances. The AI creates and defends its own frontlines.
- **Supply and attrition**: supply capacity depends on province infrastructure, roads, bridges, warehouses, granaries and ports; overstacking or hostile terrain causes attrition.
- **Navy**: build fleets at coastal provinces with ports; fleets have warships, transports and admirals; armies can cross sea crossings when a fleet with enough transports waits in the province. Trade routes and naval-capacity modifiers tie the navy to the economy.

### 4.6 Victory and defeat

- The data defines **8 victory themes**: territorial dominance, economic supremacy, diplomatic influence, cultural influence, technological leadership, religious influence, dynastic prestige and historical survival, plus per-realm national objectives where present.
- `checkVictory` in `simulation.js` awards victory milestones at yearly ticks and records the first achievement as the world's victory banner; the player can continue after victory (`continueAfterVictory`). Nine game **achievements** (first realm to each milestone plus objective/dynasty milestones) record unlock dates per realm and are listed in the Achievements panel.
- Realms can be defeated by losing every province, and a realm fully occupied with no field army for 365 days collapses and releases its land to its controllers.

## 5. Scenarios and start flow

- **11 scenarios** with different start/end dates and bonuses; flat treasury shifts apply to all realms, a scenario `bonus` applies to the human player only, and optional `countryBonus` gives a specific realm its own modifier. The Fractured Kingdoms (1066–1200) is the default.
- **Country identity and starts:** every realm starts from data in `data_countries.js` rather than a shared template: unique first trait plus two shared traits from 26 national traits, fixed government, starting laws, resource stockpiles, treasury, development extras, army template/scale, fleet and three objectives. Realms differ in economic strengths (for example grain, timber, ore, trade or cloth), military focus, political structure, neighbours and long-term interests. A test lists the starting profiles and verifies they differ.
- **Start screen and country dossier:** scenario cards, world-seed input, Observer Mode toggle, eight country cards (flag, name, government, capital, identity tags, recommended difficulty), a four-level **AI difficulty** picker (Easy, Standard, Hard, Expert with descriptions) and a three-column **country dossier** rendered from a real preview state for the exact scenario, seed and difficulty: name, flag, ruler, government, capital, region, geography, population, economy, military, resources, neighbours (with land/sea links and one-click selection), traits, advantage, drawback, diplomatic interest, starting conditions, objectives and country difficulty. **Begin the chronicle** and **Load game** are always reachable; on desktop the dossier scrolls in its own column.
- **AI difficulty:** Easy/Standard/Hard/Expert change only competence: think interval (18/12/9/7 days), sloppiness/randomness in choosing options, planning foresight, threshold for extra public works, war caution, reserve buffer and development threshold. They never give the AI extra gold, resources, troops, research or combat strength; tests assert identical starting resources across Easy and Expert. Old saves and unspecified starts load as Standard.
- URL parameters used by tests and shortcuts: `?auto=1&scenario=<id>&country=<id>&seed=<n>&difficulty=<id>`; the old `?mode=3d` parameter is accepted only for compatibility and no longer starts a separate mode.

## 6. Interface (unified world map, HUD and panels)

- **Topbar**: realm, ruler, date and scenario, treasury, manpower/resource summaries, stability, national focus, speed/pause controls, 2D/3D view buttons, notifications, saves, help, settings and exit.
- **Left navigation**: 21 realm panels — country overview, politics, government, royal court, national focus, economy, construction, trade, research, diplomacy, military, navy, logistics, population, culture, religion, intelligence, statistics, world history, decisions, **achievements**. The overview shows the active AI difficulty; the achievement panel lists all nine milestones with dates or locked state.
- **World map**: the same map serves as 2D political canvas and 3D landscape. Controls: map mode selector, search, zoom, borders/labels toggles, 2D and 3D preset buttons, continuous tilt slider, collapsible/resizable HUD and view settings. 23 map modes with legends: political, terrain, elevation, population, economic output, infrastructure, resources, culture, religion, diplomatic, military, supply, trade, political stability, war exhaustion, strategic importance, ownership, occupation, development, naval access, weather, **research**, **spheres of influence**.
- **Historical map view**: in World history, choose a recorded year and press **Show on map** to display that year's borders and control on the political map; both 2D and 3D follow the selected year while the simulation keeps running from live data. **Return to live map** clears it.
- **Province inspector** and **tooltip**: terrain and terrain effects, owner/controller, climate zone, weather and temperature, season, population, living standard, literacy, unemployment, workforce by sector and urban/rural split, education, industry, culture, religion, resource, development, infrastructure, fortification, port, stability, supply, tax/trade income, food/timber output, strategic value, devastation, garrison defence, neighbouring provinces, present forces, a dated **province history** (founding, buildings, development, occupation, liberation, sale, peace transfers), buildings with build buttons (including Sawmills) and a direct **Develop province** action. An **Inspect realm** button switches the panels to inspect a foreign country.
- **Decisions and demography (2.3.0):** the Decisions panel marks realm-specific decisions with a "National decision" chip and "Only {country}", disabling foreign decisions; the Population panel shows a yearly "World demography by year" table from recorded demography history.
- **Modals**: event choices (pausing simulation until answered), saves, settings (including language and the mod pack loader), help, notifications, confirmations.
- **Accessibility and layout**: desktop, medium and mobile breakpoints; touch-scroll navigation; UI scale and text size sliders; colourblind-friendly palette toggle; labels/borders toggles; keyboard shortcuts and focus outlines.

## 7. Unified 2D/3D world map

- **One camera, continuous blend.** `OrbitCamera` blends orthographic (2D) and perspective (3D) projections with `smoothstep01`, and relief height scale follows the same blend. Zoomed out and top-down the map is a clear 2D political map; tilting down and zooming in moves it smoothly into a 3D landscape. There is no abrupt scene switch.
- **Stable transitions.** Hysteresis prevents rapid toggling: 3D entry requires close zoom and tilt (`dist ≤ 2.05`, `pitch ≤ 1.24`); leaving needs a clearly far or top-down view (`dist ≥ 2.75` or `pitch ≥ 1.40`). Limits are configurable (`CAMERA_LIMITS`, `setLimits`), preset changes use smooth interpolated goals, and fast gestures remain stable.
- **Scene.** WebGL2 renderer with terrain relief (mountains, hills, valleys, plains), water and coastlines, deterministic rivers and lakes, built roads, province borders and political colours, capitals, towns, armies, fleet and battle markers, animated army movement, trade/order routes, clouds, atmosphere and day/season lighting, sun shadow maps with PCF, level of detail and colliding labels.
- **Picking.** Flat rays intersect the ground plane exactly in 2D; tilted rays march the relief height field in 3D; both return the same province ids used by the simulation.
- **Safe fallback.** Without WebGL2, on init failure or on context loss, the game shows **Continue with 2D map** and **Retry 3D view**, keeps simulating and leaves saves untouched.
- **Persistence.** Camera state, map mode, labels/borders, colourblind setting and selected historical year are saved in `settings` and in save metadata; loading a save restores the camera without changing game state.
- Full behaviour, controls, verified evidence and limits: [WORLD_MAP_STATUS.md](WORLD_MAP_STATUS.md).

## 8. AI

Every non-player realm is governed independently by a utility AI (`ai.js`) with **14 personality profiles** (including `technological`, `stability` and `militaristic`), covering finance, construction, development, research, focus, laws, decisions, court, military, diplomacy, war, peace feelers and event choices. Realms keep long-term goals for two years (up to three at once, such as develop the homeland, fortify borders, industrialize, lead in research, build a diplomatic network, secure food or exploit weakness), pick doctrines, create and defend frontlines, and use only information the realm can legitimately have. AI decisions are explainable: each realm stores `lastPlan` (goals, budget, threat, construction, research, focus, and since 2.3.0 `intentions` from `aiIntentions`) and war planning uses the shared `aiThreatAssessment` score; Intelligence exposes both. Since 2.3.0 AI goals, budgets, finance and construction also react to social weakness (`society_warning`, 360-day cooldown). Four difficulty levels tune decision quality and strategic competence only. Rich realms buy missing construction goods, run up to 24 concurrent works (hard cap 30), field larger armies and lower taxes in long peace. See [AI_DESIGN.md](AI_DESIGN.md) and [GRAND_STRATEGY_BALANCE.md](GRAND_STRATEGY_BALANCE.md).

## 9. Saves and data safety

- Grand Strategy keys: `gs_save_1`…`gs_save_6`, `gs_save_auto`, `gs_save_quick`; settings `gs_settings`; mod packs `gs_mods`. Classic RTS `ec_save_*` and `ec_settings` are never touched.
- Saves store a metadata header (format, schema, game version, scenario, country/observer, date, seed, province count, camera, map mode, **difficulty**) and the full state. Schema 2 (version 1.4.0) migrates schema 0 and 1 saves; old saves without map history receive a baseline snapshot on load, and saves without a difficulty field load as Standard. Loading rebuilds the world cache and derived values instead of trusting stored derived data.
- Autosave runs every 365 simulated days; manual save/load/delete is available from the start screen and in-game modal. 2D and 3D share one state and one set of slots; moving the camera never changes the save.
- A 96-province state is larger than the old 64-province save; no byte-size claim is made for 1.4.0 beyond the test suite's save/load checks.

## 10. Modding

- Content is data-driven: technologies, focuses, events, decisions, buildings, army templates and map modes can be added or replaced by validated JSON mod packs at runtime; terrains, governments, estates, laws and victory types can be supplied at boot.
- Packs use schema `caldrith-gs-mod/1` with strict id patterns and section validation. Validation is transactional: an invalid pack is rejected as a whole and leaves registries untouched; applying a valid pack is rolled back if any write fails.
- Players load or remove packs in Settings. Loaded packs persist in `localStorage.gs_mods`; `loadBootMods()` validates and applies them before the first campaign state exists. Packs can also be supplied through `window.CALDRITH_MODS`.
- See [MODDING.md](MODDING.md) for format, examples and commands.

## 11. Languages

English is the source language; German and Polish dictionaries cover **4,386 keys** each with matching `{placeholders}`, no missing keys and no empty entries (`node tools/langcheck.mjs` reports 47 unused extra keys). Static UI, data registries, months and dates are localised. Dynamic history, notification and province-history entries store `key` and `vars` and render through `entryText()`; their 304 dotted keys have English defaults in `src/lang/en.js` and full German and Polish translations. Language can be switched live in Settings; `<html lang>` updates. Classic RTS translations remain intact inside the larger dictionary.

## 12. What is intentionally not in this version

- Classic RTS mechanics, maps, AI, multiplayer, campaigns, editor, art and balance were not redesigned; only the mode menu row changed to Classic RTS / Grand Strategy.
- No multiplayer or cloud saves for Grand Strategy; saves are local browser storage.
- No full scenario/scripting modding for balance numbers of Classic RTS, and no in-game map editor for Grand Strategy.
- 3D terrain is a stylised heightfield, not photorealistic terrain; there are no individual unit models (markers and animated positions represent armies).
- Localisation is complete for static strings by key coverage, not professionally proofread; dynamic history/notification sentences are English-only.
- Grand Strategy has no multiplayer; Classic RTS multiplayer is preserved separately.
- Late-game gold sinks for very rich AI realms are still weak: one 15-year observer seed showed Italia (20 of 96 provinces) holding ~116k gold, although it was not close to an unstoppable win.

## 13. Roadmap

1. Verify the full 1440×900 game screen (not just the start screen and layout measurements) and real touch devices, including 2D fallback/context loss, graphics presets and sustained 3D performance.
2. Run a multi-seed, all-country balance matrix for the 96-province world and finish late-game gold sinks for rich AI realms.
3. Localise dynamic narrative sentences in history, notifications and province history.
4. Player-facing polish: first-year tutorial hints, deeper notification filters, save export/import UI, and native-speaker proofreading for DE/PL.
5. More diplomatic pressure actions and player-side province sale offers; itemised favors instead of a single score. Grand Strategy multiplayer remains out of scope.

## 1.8.0 — Living World, Advanced Warfare and Dynamic History

Version 1.8.0 deepens the world rather than adding another map:

- **Dynamic history.** Realms keep chronicles; world history has a year filter and realm/province timelines. Provinces grow from villages to market towns, cities and great cities with identities chosen from real population, urban life, buildings and terrain.
- **Society.** Provinces hold cultural majorities and minorities; cultural tension, autonomy charters, slow assimilation and migration make culture a living system. Population growth is limited by carrying capacity.
- **Crisis and civil war.** A visible crisis pressure index grows from inflation, unrest, corruption, inequality, cultural tension, war exhaustion and succession; it passes through calm, tension and political crisis. Deep crises can raise one of six factions (nobles, commons, burghers, military, clergy, separatists) into a real civil war with a rebel realm, war and armies. Outcomes are negotiated settlement, victory, revolution (new ruler and government) or secession (a new independent realm). Crisis events fire from real state.
- **Advanced warfare.** Three-phase sieges, occupation policies, a naval invasion planner, calls to arms, general abilities and peace congresses; old simple occupation remains for field battles.
- **Espionage and statecraft.** Networks, six missions, secrets with expiry, secret treaties, ultimatums, sanctions and peace congresses give non-military power real teeth.
- **Economy.** Inflation index, slower-indexed fixed income, upkeep scaling with the tax base, and an inflation tax on idle hoards bound long-run reserves while keeping early budgets near balance.
- **Interface.** New Factions panel, extended History, Intelligence, Military, Diplomacy and province views, Unrest map mode, and new event windows. Everything is in EN/DE/PL.

## 1.9.0 — The Living World Update

Version 1.9.0 makes the world behave as a continuously evolving historical civilisation simulator:

- **Living population.** Monthly demography records births, deaths, natural growth and urbanisation; people move between provinces and realms by appeal (living standard, unemployment, war damage, markets), with internal migration, cross-border minorities and refugees. Urbanisation rises with markets and prosperity.
- **Taxation, war, famine and prosperity.** Population growth, living standards, unrest and migration react to taxes, war tolls, devastation, food shortages and unemployment; every drift has a real gameplay effect on output, manpower and stability.
- **Culture, autonomy and independence.** Provinces move through five autonomy stages; cultural integration, minority share, tension, war and prosperity shape an independence target and monthly independence movement. Players and AI can grant home rule (costs gold and influence, raises autonomy, lowers independence and tension) or suppress a movement (lowers independence, raises tension). Hot provinces add crisis pressure and show in Factions and Intelligence.
- **Regional economy.** Each realm prices resources from local supply, demand, seasonal factors and trade hub capacity; shortages raise local prices and slow research and construction. Crown Investment turns treasury into permanent provincial economy, infrastructure, output and specialisation. Trade routes report expected profit and risk from buyer local price, domestic opportunity cost, war and sanctions.
- **Debt and credit.** Crown bonds pay monthly coupons, repay principal at maturity, extend at a higher rate if unpaid and default if the treasury cannot pay; credit ratings (AAA–CCC) price new bonds and derive from real finances. Bonds, reconstruction and investment give wealthy realms real sinks without gold deletion.
- **Prolonged war and reconstruction.** Entrenchment, supply attrition, shaken recovery and war exhaustion make campaigns costly; wars beyond a year activate a war toll (income, manpower and stability), and peace funds reconstruction that heals devastation and restores output.
- **Diplomacy.** Relationship history records wars, treaties, sweeteners, sanctions, tribute and privileges; refused treaties return a concrete minimal-sweetener counteroffer; vassals can be taxed or granted privileges and can negotiate independence with gold; broken guarantees and treaties have real consequences.
- **AI overhaul.** Every personality remembers wars and betrayals, recognises dangerous neighbours, reacts to border build-up, plans long-term diplomacy, prepares its economy and army before war, seeks peace when defeat nears, recovers after losing territory and explains each decision in Intelligence.
- **Unified map.** WebGL context-loss recovery, adaptive quality scaling, selection without terrain rebuilds and readable entrenchment/shaken/fleet markers.

## 2.0.0 — The Age of Empires

Version 2.0.0 turns the living world into a historical civilisation simulator with deeper states, societies and economies:

- **World and identity.** The expanded world has 192 provinces (24 per realm) while the original 96 remain as an optional Classic World. Every province has a region (19), language (12), local tradition (12), religious shares, density and real agricultural, industrial and strategic potential; these feed economy, unrest, culture, industry and AI choices.
- **Civilisation stages.** Seven stages from Tribal Organisation to Modernising Civilisation, advanced by real institutions (administration, military, economy, education, law, infrastructure, government), literacy, urbanisation, reforms and industry. Realms start at different stages and their stage shapes councils, modifiers, available reforms and standing.
- **Society and professions.** Ten professions respond monthly to living standards, food, employment, taxation, war, disease, education, religion and infrastructure; industrialisation depends on available workers and skills.
- **Politics and reform.** Nine reform categories, 18 reforms with costs, requirements, cooldowns, trade-offs and estate reactions; government-specific councils and six political movements answered by concessions or repression. Movements and industrial unrest feed crisis pressure.
- **Culture, religion and rulers.** Cultural and religious influence, local traditions, tolerance and reform movements diffuse gradually across borders; ruler ambitions and dynastic claims shape court and succession politics.
- **Industry and trade.** Coal and steel, coal mines, factories, steelworks, railroads, supply depots, hospitals, industrial technologies, tariffs, embargoes and five international organisations with rules, dues and effects. Industry brings pollution, inequality and urban unrest as well as wealth.
- **History, UI and access.** Eight new events, three new scenarios, 28 map modes, 25 panels, a searchable tutorial with eight topics, notification filters, expanded modding and full EN/DE/PL text. See `docs/RELEASE_NOTES_2.0.0.md`.


## 2.3.0 — The Living Realm Update

Version 2.3.0 deepens national identity, social consequences, diplomatic change and AI transparency on top of 2.2.0:

- **National traditions and decisions.** Every realm has four traditions with at least two unique to it (eight new traditions, 26 total). Each realm owns one national decision with real costs, a 540-day cooldown and lasting modifiers, estates, stability, legitimacy or population effects; foreign national decisions are rejected and shown disabled.
- **Population and society.** A monthly population-weighted realm society summary (living standard, unemployment, literacy, urbanisation, births, deaths, growth, migration, refugees) now drives stability, approval and unrest; unemployment lowers the living-standard target, infrastructure attracts migrants, and the Population panel shows yearly world demography.
- **Diplomacy that moves.** Relations drift each month toward natural treaty or rivalry levels; automatic rivalries cap at three; neutral courts slowly return toward neutral unless events or agreements intervene.
- **Readable AI.** `aiIntentions()` makes objectives, economic priority, military intention, diplomatic intention, social conditions and reasons visible in Intelligence. AI budgets, goals, finance and construction react to social distress and record a `society_warning` decision.
- **Classic RTS AI.** AI rulers answer an imminent enemy Wonder or Relic victory with an emergency attack on the Wonder or a march to the relic, even before Age II (land-reachable targets only; an attack already in progress is redirected).
- **Compatibility.** Grand Strategy schema stays 6; old saves load with `societySummary: null` until the next monthly tick. No new dependencies or build step. Reports: `docs/RELEASE_NOTES_2.3.0.md`, `docs/QA_REPORT_2.3.0.md`, `docs/BALANCE_REPORT_2.3.0.md`.

## 2.4.0 — The Crown & Covenant Update

Version 2.4.0 gives each realm its own long-term project and its own event chain, and fixes temporary event modifiers:

- **Realm projects.** Eight realm-owned projects join the six shared projects (14 total, five levels each): Frontier Settlement (Iberia), Royal Bailiwick (Francia), Staple Port (Britannia), Imperial City Charters (Germania), Banking Network (Italia), Theme Estates (Byzantium), Leidang Fleet (Scandinavia) and River Ports (Rus). Each has `country`, costs with `costGrowth`, build days, lasting modifiers and a province boost. Only the owning realm can start its project (`startNationalProject` rejects foreign projects with `This national project belongs to another realm.`); a foreign active project is dropped by `processProjects`; AI realms prefer their own; the Projects panel lists shared and own projects only and marks realm projects with the **Realm project** chip.
- **Realm event chains.** Eight two-stage chains (16 events, 32 chain events total) run only for their own realm through the new `country` gate in `chainTriggerMet`: `iberian_frontier`, `capetian_crown`, `british_wool`, `germanic_diet`, `italian_finance`, `byzantine_restoration`, `norse_fleet` and `rus_river_trade`. Stages react to real conditions (long peace, recent succession, reform movement, recent defeat, trade hub) and the context is real: trade-hub stages name the province, and the Italian debt and Rus portage choices apply a province boost there. Other stages use `effects.tempMods`.
- **Fixed bug: temporary modifiers in event effects.** Chain events from earlier releases stored their timed modifiers in `effects.tempMods`, but `applyEffects` ignored that key. It now applies them as timed modifiers (`<id>_temp`, `expiresDay`) and `chooseAIEvent` reads `e.tempMods`, so the older chains and the new ones work as designed.
- **Compatibility.** Schema stays 6; old saves load unchanged and get the new project and chain data from the base registries. No new dependencies or build step. Reports: `docs/RELEASE_NOTES_2.4.0.md`, `docs/QA_REPORT_2.4.0.md`, `docs/BALANCE_REPORT_2.4.0.md`, `docs/BALANCE_REPORT_CLASSIC_2.4.0.md`.

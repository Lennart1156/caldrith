<div align="center">

<img src="assets/site/hero.jpg" alt="Caldrith gameplay: a coastal town with a Town Center, villagers, a scout and open shoreline" width="100%">

# Caldrith: The Ages of Civilization

**A free strategy game that runs in your browser.**
Play the classic real-time strategy game, or govern a living historical world in **Grand Strategy** on one dynamic 2D/3D map.

**Version 2.4.0 — The Crown & Covenant Update.**

Made by **Lennart1156** and **Freebuff** 🤞

**2.4.0** is a gameplay and stability update. In **Grand Strategy** every realm now has its own **realm project** (eight new national projects: Frontier Settlement, Royal Bailiwick, Staple Port, Imperial City Charters, Banking Network, Theme Estates, Leidang Fleet and River Ports, 14 projects in total) that only that realm can build, and its own **two-stage realm event chain** (eight new chains, 16 new events, 32 chain events in total) tied to the realm's real situation. Temporary event modifiers stored inside `effects.tempMods` were silently ignored before; they now work and expire as designed. In **Classic RTS**, online relay rooms now support **mid-match reconnect** (up to five retries with the same peer id, full authoritative snapshot on return) and **host migration** (the relay elects the next connected roster member, who continues the match and its snapshots; surviving clients keep playing). The Classic 57-match **balance study was re-run** with the 2.3.0 AI and now reports victory types; no balance value was changed. **2.3.0** was a civilisation-simulation update: every realm gained a second unique national tradition (26 traditions in total) and its own national decision (21 decisions in total); population and society now have real consequences for living standards, stability, approval and unrest; relations drift toward natural treaty or rivalry levels and rivalries cap at three; the Intelligence panel explains each AI realm's objectives, priorities, military, diplomatic and social intentions; and Classic RTS AI now reacts to an enemy Wonder or Relic victory timer. All 2.2.0 Town Bell, battle-timeline and AI statecraft features remain. See [docs/RELEASE_NOTES_2.3.0.md](docs/RELEASE_NOTES_2.3.0.md) and [docs/QA_REPORT_2.3.0.md](docs/QA_REPORT_2.3.0.md).

[![Play in browser](https://img.shields.io/badge/Play_in_browser-lennart1156.github.io-e8b84a?style=for-the-badge&logo=googlechrome&logoColor=white)](https://lennart1156.github.io/caldrith/game.html)
[![Project page](https://img.shields.io/badge/Project_page-Caldrith-2f7ee6?style=for-the-badge&logo=githubpages&logoColor=white)](https://lennart1156.github.io/caldrith/)
[![License MIT](https://img.shields.io/badge/License-MIT-3fa34d?style=for-the-badge)](LICENSE)
[![No dependencies](https://img.shields.io/badge/Dependencies-none-9a4fd0?style=for-the-badge)](package.json)
[![Languages](https://img.shields.io/badge/Languages-EN_%C2%B7_DE_%C2%B7_PL-d8579b?style=for-the-badge)](#languages)

[Play Classic RTS](https://lennart1156.github.io/caldrith/game.html) · [Play Grand Strategy](https://lennart1156.github.io/caldrith/strategy.html) · [Project page](https://lennart1156.github.io/caldrith/) · [Features](#features) · [Screenshots](#screenshots) · [How to play](#how-to-play) · [Run it locally](#run-it-locally)

</div>

---

## What is Caldrith?

Caldrith is the world of ancient kingdoms, rising civilizations and contested crowns. **Caldrith: The Ages of Civilization** is a complete real-time strategy game in the spirit of the classic age-of-empires style games, written from scratch in plain JavaScript. It runs on Canvas 2D with Web Audio sound, uses **no frameworks, no packages and no build step**, and works on desktop and touch screens.

- **14 map types** and four sizes (64, 88, 112 and 144 tiles), including a hand-drawn map of Europe, **Europe — Nations** with eight bordered kingdoms, Highlands and Steppe.
- **8 civilizations**, each with its own bonuses, city names, unique technology and unique unit.
- **31 unit types** — villagers, scouts, infantry, archers, cavalry, siege engines, ships, trade carts and eight unique champions.
- **Rally points and armies** — every production building (Town Center, Barracks, Archery Range, Stable, Siege Workshop, Dock) sends new units to its own rally point: move, gather, guard a building, defend a location or join an army. New villagers gather automatically, new ships sail to naval destinations, unreachable destinations warn and fall back to the nearest reachable spot; rally points and armies save and load and sync in multiplayer.
- **Hand-painted look, drawn in code** — every building, unit, ship and landscape is drawn procedurally on Canvas 2D (no image files): textured terrain with soft, organic coastlines, detailed buildings with tiled roofs and team colours, readable unit sprites and soft realm borders.
- **4 ages** and **54 technologies** across economy, military, defence, industry and civilization, including new civilization technologies and military doctrines.
- **4 victory paths**: conquest, wonder, relics and economic.
- **8 campaign chapters**, a **scenario editor**, skirmish against up to seven AI rulers (4 difficulties, 5 personalities), and multiplayer for up to 8 players.
- **3 languages**: English, Deutsch and Polski, switchable at any time.

## Screenshots

| | |
|---|---|
| ![Grand Strategy 2D map](assets/site/strategy.jpg) **Grand Strategy — 2D political map.** 192 provinces, eight realms, national objectives, budgets and the economic cycle on one living map. | ![Grand Strategy 3D view](assets/site/strategy-3d.jpg) **Grand Strategy — 3D world view.** Tilt into the same map and simulation with relief, rivers, routes and marching armies. |
| ![Grand Strategy on a narrow screen](assets/site/strategy-mobile.jpg) **Grand Strategy on a narrow screen.** Map controls dock above and below the map, so the game sits between the UI and is never covered by it. | ![Town Center](assets/site/town.jpg) **Classic RTS — Town Center.** Train villagers, set rally points, advance ages and manage your realm. |
| ![Europe — Nations](assets/site/nations.jpg) **Europe — Nations.** Eight kingdoms, closed borders until war, realm names on the map. | ![Main menu](assets/site/menu.jpg) **Main menu.** Choose Classic RTS or Grand Strategy, then start a match, campaign, skirmish, editor, tech tree or multiplayer. |
| ![Skirmish setup](assets/site/setup.jpg) **Skirmish setup.** Map, size, resources, starting age, victory rules, rivals and difficulty. | ![Map picker](assets/site/picker.jpg) **Map picker.** All fourteen map types as a card grid that works with touch. |
| ![Fog of war](assets/site/realm.jpg) **Fog of war.** A new realm at the first light, with its Town Center banner. | ![Touch controls](assets/site/touch.jpg) **Touch controls.** A compact HUD, touch buttons and one-tap commands. |

## Features

### Economy and building
- Four resources: food, wood, gold and stone; trees, berries, gold veins, stone outcrops, fish shoals, deer, boar and wolves.
- Villagers gather, carry and drop off at the right building; farms wear out and are rebuilt.
- 21 buildings: Town Center, houses, storehouses, mills, lumber and mining camps, markets, farms, docks, barracks, archery ranges, stables, siege workshops, blacksmiths, castles, watchtowers, fortified towers, palisades, stone walls, gates and a Wonder.
- Market with dynamic prices, trade carts and trade ships on trade routes.
- **Roads** grow automatically between your completed buildings; your land units walk 15 % faster on them, and the pathfinder weighs terrain, unit class and your own roads so routes follow the fastest simulated travel time.
- Population limit from houses, idle-villager button, automatic worker assignment.
- **Town Bell and shelter:** ring the Town Bell (<kbd>R</kbd> or the Town Center button) to call every non-garrisoned villager into the nearest completed Town Center (up to 15). Ring again to release them to the work they had before; right-click your Town Center with villagers to shelter them directly or use the Garrison / Ungarrison buttons. Sheltered villagers count for elimination and die if the Town Center falls. <kbd>Alt</kbd> + click on the minimap sends a map ping (all players in a multiplayer match see it). The **Scout: On/Off** button in the top bar lets an idle scout explore the map automatically; it switches itself off when nothing is left to explore. The victory screen and Statistics draw a **battle timeline** chart of the last match.

### Military
- Counters that matter: spearmen beat cavalry, archers punish infantry, cavalry hunts archers and siege, rams and trebuchets break walls.
- Stances (aggressive, guard, hold), formations, attack-move, patrol, waypoints and control groups.
- Naval play: fishing boats, transport ships, warships, advanced warships and a unique ship for Thalassara.
- Relics, Wonders and defensive towers with research upgrades.

### Ages and research
- Four ages: Early Settlement, Developing Civilization, Advanced Civilization and Imperial Civilization.
- 54 technologies, researched at the building that fits them. Every civilization adds two unique technologies, alongside new industrial, logistics and siege technologies.

### AI opponents
- Four difficulties (Easy, Normal, Hard, Expert) and five personalities (Balanced, Defensive, Aggressive, Economic, Expansionist).
- The AI runs a real economy, scouts only what it has explored, remembers enemy buildings, saves for ages, trades at the market, defends its home, rebuilds its Town Center and expands to new sites.
- Diplomacy: the AI makes peace when outmatched, renews truces, forms alliances and — on Europe — Nations — declares war on its own when it wants more land.

### Maps
Continental, Islands, Archipelago, Desert, Forest, Plains, Mountains, Rivers, Lakes, Highlands, Steppe, Mixed, Europe and **Europe — Nations**.

- Land maps guarantee that every start is connected by land; water maps give every player a private island with wood, gold, stone and fish.
- Europe is hand-drawn from longitude and latitude shapes: Iberia, the British Isles, Italy, Scandinavia, the Balkans, Anatolia and the mountain ridges (Alps, Pyrenees, Carpathians, Caucasus and more).
- **Europe — Nations** divides the continent into eight realms — Iberia, Francia, Britannia, Germania, Italia, Byzantium, Scandinavia and Rus. Realms start at peace, borders are closed to armies while at peace, and the AI declares war by itself. North Africa and Iceland stay neutral.

### Modes
- **Skirmish / Single player** with full match configuration.
- **Campaign**: eight chapters with objectives, triggers, advisors and saved progress.
- **Scenario editor**: place terrain, units, buildings, resources, start positions and objectives; save, load and play custom scenarios.
- **Multiplayer**: local tabs via BroadcastChannel or online rooms through the bundled WebSocket relay (`tools/server.mjs`). Host-authoritative snapshots, lobby with teams and civilization choices, host-validated commands, sequence-checked snapshots with state digests, desync detection and recovery. **2.4.0:** online relay rooms support **mid-match reconnect** (a dropped client retries up to five times with the same peer id and receives the full current snapshot) and **host migration** (the relay elects the next connected roster member, who continues the match, AI opponents and snapshots; surviving clients keep playing). Still no ready flags, AI takeover of dropped players or multiplayer save/load; local tabs (BroadcastChannel) have no relay, so reconnect and migration apply to online rooms only; online rooms do not run on static GitHub Pages. See [docs/MULTIPLAYER_TEST_REPORT_2.1.0.md](docs/MULTIPLAYER_TEST_REPORT_2.1.0.md) and [docs/RELEASE_NOTES_2.4.0.md](docs/RELEASE_NOTES_2.4.0.md).

### Grand Strategy (version 2.4.0, dynamic 2D/3D world map; The Age of Empires systems)
- **The Crown & Covenant Update (2.4.0).** Eight **realm projects** join the six shared national projects (14 total): Frontier Settlement (Iberia), Royal Bailiwick (Francia), Staple Port (Britannia), Imperial City Charters (Germania), Banking Network (Italia), Theme Estates (Byzantium), Leidang Fleet (Scandinavia) and River Ports (Rus). Each has five levels, rising costs, lasting realm modifiers and a province boost; only its own realm can start it (`startNationalProject` rejects foreign projects with a translated error, the AI prefers its own and the Projects panel marks them with a **Realm project** chip). Eight **realm event chains** with 16 events follow real realm situations (peace, succession, reform pressure, defeat, trade hubs): settlers and pilgrims in Iberia, bailiffs and an assembly in Francia, the wool staple and Narrow Sea trade in Britannia, free cities and the Imperial Diet in Germania, bankers and public debt in Italia, the themes and strategoi in Byzantium, the leidang and the sea kingdom in Scandinavia, and river portages and the compact of princes in Rus; a `country` gate in `chainTriggerMet` keeps each chain to its realm. Temporary modifiers inside `effects.tempMods` now apply and expire as designed (a bug fix that also repairs the older chains); AI choices value them. Realm projects and chains are stored in the same schema-6 save.
- **The Living Realm Update (2.3.0).** National identity becomes deeper and visible: every realm now has **four national traditions**, at least two of them unique to that realm. Eight new traditions (Pilgrim Roads, Capetian Domain, Wool Staple, Free Imperial Cities, Banking Families, Theme Soldiers, Fjord Shipwrights, River Portages) join the 18 earlier ones (26 total). Each realm also owns one **national decision** with costs, a 540-day cooldown and lasting effects (Ordinance of the Frontier, Convene the Estates General, Charter the Wool Staple, Confirm the Imperial Diet, Charter the Banking Houses, Restore the Themata, Proclaim the Leidang, Charter the River Towns; 21 decisions total). Foreign national decisions are rejected by the shared validation and shown disabled in the Decisions panel. **Society has real consequences:** a monthly population-weighted realm society summary (living standard, unemployment, literacy, urbanisation, births, deaths, migration, refugees) now lowers stability and approval and raises unrest when living standards fall or unemployment rises; unemployment pulls the living-standard target down, migration appeal includes infrastructure, and the Population panel shows a yearly world demography table. **Diplomacy drifts:** relations move slowly toward a natural target set by the treaty or rivalry between two realms (alliance +26, defensive pact +15, trade +8, marriage +6, neutral 0, rivalry -38, war -70), and automatic rivalries cap at three. **AI transparency and social reaction:** the Intelligence panel now shows each AI realm's objectives, economic priority, military intention, diplomatic intention, basic social conditions and the reasons behind them, computed by the exported `aiIntentions()`; AI goals, budgets, finance and construction react to social distress and log a `society_warning` decision (360-day cooldown). In **Classic RTS**, the AI detects an enemy close to a Wonder (timer at 30 s or more, so 150 s or less remain) or Relic victory (timer at 30 s or more, so 120 s or less remain) and launches an emergency attack on the Wonder or moves its army to the relic, even before Age II; an attack already in progress is redirected, and only land-reachable targets are answered. Save schema stays 6 and old saves load with default 2.3.0 fields.
The main menu offers two entries: **Classic RTS** (the original game, unchanged) and **Grand Strategy**, which opens `strategy.html`. The old `?mode=3d` query is kept only for link compatibility; 2D and 3D are now one map.

- **One living world, 192 provinces, 8 realms.** Iberia, Francia, Britannia, Germania, Italia, Byzantium, Scandinavia and Rus each start with 24 provinces on a province raster built over the hand-drawn Europe coastlines. The original 96 provinces and capitals are preserved byte-for-byte as the optional **Classic World** for older saves and slower devices, and all provinces belong to 19 regions with real geography, culture, language, climate, terrain, potential and infrastructure. The world map supports 28 map modes, including industrialisation, language, regional wealth and civilisation stage.
- **The Command & Chronicle Update (2.2.0).** Classic RTS: the **Town Bell** calls villagers into the nearest completed Town Center (up to 15 sheltered villagers, saved in the Town Center); a second ring releases them to their previous orders. Villagers can also be ordered into the Town Center directly (right-click it, garrison / ungarrison buttons in the Town Center panel); sheltered villagers count for the elimination check and die with the Town Center, while soldiers cannot take shelter. Town Bell state and cargo survive save/load and multiplayer snapshots. A **Scout: On/Off** toggle (host-authoritative action `autoScout`) sends an idle scout to unexplored ground every few seconds and switches itself off when the map is fully explored; the toggle is saved and synced to multiplayer clients. **Map pings** (<kbd>Alt</kbd> + click on the minimap) draw a ring in the world and on the minimap for 6 seconds; in multiplayer every player sees the ping. <kbd>,</kbd> cycles idle soldiers, and both new hotkeys are remappable. A **battle timeline** (gathered resources, soldiers, villagers, buildings and kills per realm, sampled every 30 seconds) is drawn as a chart on the victory screen and in Statistics for the last match. Grand Strategy: AI realms now found, join and leave **international organisations** by personality, treasury, prestige and relations, and leave when they go to war with a fellow member; AI ultimatum and peace-congress gates were matched to their real costs (influence 10 and 14, gold 100) so aggressive and respected courts use them in observer games, and accepted or defied ultimatums and hosted congresses now appear in the AI decision log. The Auto and Scout buttons now show the correct ON/OFF message on the host after a click. Schema stays 6 and old saves keep working.
- **The Stability & Multiplayer Update (2.1.0).** No new gameplay systems were added. This release fixes save/load determinism (32-bit Classic RNG state), market-trade and train-cancellation input validation, old-save schema migrations, corrupt-save detection and backup protection, Classic edge scrolling, narrow-layout overflow/clipping and gift-button accessibility, plus multiplayer command/snapshot/relay security and desync handling. Grand Strategy has no multiplayer; Classic multiplayer keeps its two transports and limits (8 players, 12 lobby members). Host migration and online reconnect were added later in 2.4.0; ready flags are still absent. All fixes and evidence are in [docs/BUG_AUDIT_2.1.0.md](docs/BUG_AUDIT_2.1.0.md) and [docs/QA_REPORT_2.1.0.md](docs/QA_REPORT_2.1.0.md).
- **The Age of Empires (2.0.0).** The expanded world adds 96 provinces (192 total, or the original 96 as Classic World). Countries evolve through seven **civilisation stages** from tribal organisation to modernising civilisation, driven by institutions, literacy, urbanisation, reforms and industry rather than a fixed timer, with different starting stages (tribal Scandinavia, administrative Byzantium, early Rus and feudal realms). Provinces gain a deeper local identity and ten **professions** (farmers, labourers, artisans, miners, merchants, clergy, nobles, soldiers, officials, scholars) that react to living standards, food, jobs, taxes, war, schools, religion and infrastructure. **Reforms** cover nine categories and 18 reforms with real gold and influence costs, requirements, cooldowns, estate opposition and trade-offs; realm councils and six **political movements** (reform, regional, agrarian, workers, traditionalist, royalist) can be answered with concessions or repression. **Tariffs**, embargoes and five **international organisations** (trade league, defensive alliance, cultural association, economic union, permanent congress) add economic statecraft with real dues, rules and effects. **Industry** adds coal, steel, factories, steelworks, railroads, supply depots and hospitals, industrial technologies, pollution, inequality, urbanisation, industrial workforce and unrest. Cultural and religious influence, local traditions, tolerance and reform movements spread gradually across borders. Rulers gain ambitions, claims, marriage diplomacy and family ties that feed legitimate succession and court politics. Eight new events, three new scenarios, 28 map modes, an interactive **tutorial** with eight topics, a searchable encyclopedia, notification filters, autosave and accessibility settings, expanded validated modding categories and full EN/DE/PL text complete the release. See [docs/RELEASE_NOTES_2.0.0.md](docs/RELEASE_NOTES_2.0.0.md).
- **One camera, automatic 2D ↔ 3D transition.** Zoomed out and top-down the map is a clear 2D political map; tilt and zoom in and it blends smoothly into a WebGL2 3D world with relief, hills, rivers, lakes, towns, roads, borders, marching armies, day/season lighting, clouds and sun shadows. Projection blends continuously between orthographic and perspective with hysteresis, configurable limits, smooth interpolation and level of detail. There is no separate 3D mode and no test label. Without WebGL2 or after context loss the game continues on the 2D canvas map with no data loss and offers retry/continue controls.
- **Living simulation.** Daily ticks process construction, research, focus, military movement and AI; monthly ticks collect taxes and trade, pay upkeep, process politics, ruler life, diplomacy, population, national objectives and demographics; yearly ticks record statistics, historical map snapshots and evaluate victory. Eleven resources (including coal and steel), 22 province buildings (including coal mines, factories, steelworks, railroads, supply depots and hospitals), 7 army templates, 26 national traits, 8 estates, 8 governments, 11 law categories, 42 technologies, 8 military doctrines, 37 national focuses, 21 decisions (including one national decision per realm), 14 national projects (6 shared + 8 realm projects), 30 events plus 16 two-stage event chains (32 more events), 9 achievements, rulers with alignments, dynasties, regencies and succession disputes, advisors, generals and admirals.
- **The Living World Update (1.9.0).** The world now evolves continuously: monthly **demography** (births, deaths, migration, refugees, urbanisation) responds to living standards, unemployment, war damage and markets; provinces gain **autonomy stages** and **independence movements** driven by culture, minorities, war and prosperity, with validated actions to grant home rule or suppress a movement; culture, religion and border policy affect integration. **Crown investment** turns gold into permanent provincial economy, infrastructure and output; **regional markets** price each resource per realm from local supply and demand, seasonal factors and shortages, and shortages slow research and construction. **Domestic bonds** carry real monthly coupons, principal repayment, maturity extensions at higher rates and a default record; **credit ratings** price new debt; bonds and late-game costs are real sinks instead of gold deletion. **Trade routes** show expected profit and risk from buyer local prices, domestic opportunity cost, war and sanctions. **Diplomacy** adds relationship history, treaty sweeteners with concrete minimal-sweetener counteroffers, vassal tribute and privileges, negotiated independence and stronger guarantees; war declarations break treaties and stay in memory. **Warfare** adds entrenchment, supply attrition, shaken recovery, war exhaustion penalties, siege and general effects, reinforcement and a real **war toll** and funded **post-war reconstruction**. The **AI overhaul** gives every personality memory of wars and betrayals, threat perception of neighbours, war preparation before declaring war, peace-seeking when defeat is near, recovery after losing territory, alliances against aggressors, economic crisis reaction through bonds and spending, province development by personality and explainable decisions recorded in the Intelligence panel. The unified 2D/3D map recovers from WebGL context loss on the same canvas, scales graphics quality down when frame rate drops, stops rebuilding terrain on selection, and shows entrenchment, shaken status and fleet size. All visible strings are localised in EN/DE/PL; 1.8.0 saves migrate to schema 5. Balance report: [docs/BALANCE_REPORT_2.0.0.md](docs/BALANCE_REPORT_2.0.0.md).
- **Living world, advanced warfare and dynamic history (1.8.0).** Realms now live through **crises and civil wars**: crisis pressure is computed from real grievances (unrest, inflation, inequality, corruption, war exhaustion, succession, cultural tension), passes through calm, tension and open political crisis, and can erupt into a civil war with one of six factions (nobles, commons, burghers, military, clergy, separatists). Players can negotiate, suppress or decide the outcome (compromise, victory, revolution that changes ruler and government, or secession that founds an independent realm); crisis events fire from real state. **Culture and society** gain province minorities, cultural tension, autonomy charters, slow assimilation, cross-border migration, city identities and settlement tiers, and population growth is limited by a real carrying capacity. **Economy** gets a monthly **inflation system** (price index from money growth versus real output, rising costs, slower-indexed fixed income) and an **inflation tax on idle hoards**, so large reserves lose purchasing power instead of growing forever; state upkeep now scales with the tax base; carrying capacity and inflation are visible in the economy panel. **Advanced warfare**: multi-phase sieges (encirclement, bombardment, breach and assault) with supply, forts and general abilities; occupation policies (lenient, measured, harsh) shape resistance; a **naval invasion planner** gathers fleets, embarks, sails and lands; calls to arms invite allies; peace congresses settle foreign wars; generals gain numeric trait abilities. **Espionage and statecraft**: spy networks per target, six missions with cost, duration, success chance, discovery risk and real effects (infiltration, army/economic reports, exposing secret treaties, inciting unrest, sabotage), counter-intelligence, stale intel warnings; secret treaties (non-aggression, military access, defensive pact, alliance) revealed by coups or spying; ultimatums with 60-day deadlines for gold or a province; economic sanctions; peace congresses and AI peace-term step-down. **Dynamic history**: a new Factions panel, extended World History with year filter, realm chronicle and province timeline, an extended Intelligence panel (networks, missions, secrets), an extended Military panel (sieges, occupation policy, invasion planner, war calls, general abilities), province details for culture, minorities, autonomy, tension, resistance and siege, an Unrest map mode and new event windows. All of it is localised in English, German and Polish; 1.7.0 saves migrate to schema 4. In the 1.8.0 observer matrix AI realms use sanctions, secret treaties and occasional naval landings and civil wars, but AI ultimatums and peace congresses did not occur (those systems are player-facing with AI code paths); see [docs/BALANCE_REPORT_1.8.0.md](docs/BALANCE_REPORT_1.8.0.md).
- **Deep world simulation, economy and diplomacy (1.7.0).** Six **national projects** (Royal Highways, Royal Dockyards, Crown Granaries, Royal Academies, Chartered Exchanges, Border Citadels) give surplus gold a long-term purpose: up to five levels each, rising costs, lasting nationwide modifiers and a regional boost at the capital. The new **Merchant Exchange** building raises market and trade income. Provinces gain a **regional profile** (specialisation role, five trade-hub tiers, regional integration, net migration and historical landmarks such as great markets, harbours, crossroads and merchant exchanges). Strategic goods (tools, iron, horses, cloth, salt, luxury goods) are produced and consumed every month; missing supply is covered by trade routes or market purchases, otherwise **shortages** hurt stability, equipment and growth. Realms beyond twelve provinces face **overextension** (higher administration, lower tax income, unrest), large armies, fleets, courts and treaties have meaningful upkeep, and peace after war brings a temporary **reconstruction** recovery. Diplomacy adds **selling provinces**, **province exchanges** with border checks and gold compensation, **economic aid**, **loans** with interest, missed payments, default and early repayment, **international conferences** (peace or trade), **mediation** between two warring realms, **multi-stage peace counter-offers**, **coalitions** against aggressive great powers, mutual **guarantee requests**, and three lasting treaties: **joint infrastructure pact**, **joint trading company** and **strategic partnership**. Eight **event chains** (16 linked events) follow real state: reform demands after crisis, peace dividends, succession crises, merchant charters, defeat inquiries, great works, vassal autonomy and crowded trade cities. The AI plans projects by personality, imports missing strategic goods, uses loans, conferences, mediation, coalitions and counter-offers, and never receives resource bonuses for a higher difficulty. Saves gain **export/import**, schema 3 migration with a **pre-migration backup**, and readable errors; the shared 2D/3D map adds cached terrain/border signatures, throttled marker rebuilds and label repaint skipping during idle frames.
- **Deep simulation and intelligence (1.6.0).** Every realm sets three levels each for **army, public works and court budgets**; army spending changes upkeep, drill recovery and equipment, works spending changes build speed and building upkeep, and court spending changes research, prestige and administration. Real output, war exhaustion, devastation and debt drive a four-phase **economic cycle** (boom, stable, recession, depression) that changes tax and trade income, population growth and unrest. War exhaustion also cuts income and manpower recovery, and destination roads and bridges shorten march times. Each realm has three **national objectives** from its personality and situation; completed objectives pay real rewards and unlock an achievement. **Diplomatic reputation** and **favors** (earned by gifts, honored defensive calls and treaties) shape treaty acceptance and AI caution. Capitals are never sold, but realms can negotiate **peaceful province purchases** for gold. **Diplomatic pressure** can end a third-party rivalry or force a trade agreement for influence. Four new technologies add Energy and Communication branches (watermills, royal post, printing workshops, banking houses). Five new events react to recessions, industrial booms, infrastructure strain, border tension and high world tension. The AI gains a `militaristic` profile, evaluates war as a full threat assessment (allies, guarantors, borders, cycle, exhaustion, favors, reputation and risk tolerance), sets budgets by situation, prioritises recovery when weak and can buy border provinces.
- **Diplomacy and war.** Relations, trust, diplomatic reputation, favors, non-aggression pacts, trade agreements, alliances, military access, royal marriages, guarantees, vassalage, **defensive pacts**, **federations**, **rivalries**, broken-treaty memories, **world tension**, vassal liberty desire and **declaration of independence**, territorial purchase offers, diplomatic pressure (end rivalry, open market), war declarations with war goals, peace conferences with occupied-province transfers and reparations, truces and war exhaustion. Armies march province by province, fight battles, besiege and occupy; generals gain experience, armies track equipment and experience, and four military doctrines change how a realm fights. Occupation is separate from ownership; provinces change owner only through peace treaties.
- **Society, research and history.** Provinces live with real living standards, literacy, unemployment, industry, climate zones and temperature; people migrate toward provinces with better living standards and less unemployment. Realms behind the technology leader gain a bounded research catch-up bonus. Yearly map snapshots let you show any recorded year's borders on the map while the simulation stays live.
- **8 AI realms, 14 personality profiles.** Every AI ruler runs its own economy, budgets, construction, research, focus, laws, court, military, diplomacy and peace feelers. The roster includes **militaristic**, **technological** and **stability** profiles alongside expansionist, defensive, diplomatic, economic, industrial, naval, isolationist, opportunistic, traditionalist, ambitious and balanced, each with a risk tolerance and description. AI realms keep long-term goals for two years (and switch to economic recovery when needed), choose doctrines, create/defend frontlines and assess wars against the defender's full side.
- **25 realm panels** (overview, civilization, politics, reforms, government, court, focus, economy, construction, trade, industry, research, diplomacy, military, navy, logistics, population, culture, religion, intelligence, factions, statistics, world history, decisions, achievements) plus a province inspector, event modals, notifications with filters, tutorial and searchable help, mod loader and a start screen with 14 scenarios, seed, world size (Expanded or Classic), Observer Mode, AI difficulty and a real country dossier.
- **Modding.** Validated JSON mod packs can add or replace technologies, focuses, events, decisions, buildings, army templates and map modes at runtime, plus terrains, governments, estates, laws and victory types at boot. A bad pack is rejected as a whole. Load or remove packs in Settings; they persist in `localStorage.gs_mods`. See [MODDING.md](MODDING.md).
- **Country identities, dossiers and living provinces (refinement pass).** The eight realms are no longer templates with different flags: each has a region, government, four national traits (at least two are unique to the realm), an advantage, a drawback, a diplomatic interest, its own laws, resources, treasury, development extras, starting army/fleet and three national objectives. The new-game screen builds a real **country dossier** from a preview state (population, economy, army, resources, neighbours, geography, traits, objectives, ruler) using the exact scenario, seed and difficulty of the match. Four **AI difficulty** levels (Easy, Standard, Hard, Expert) change how often AI realms think, how deeply they plan, how sloppy their choices are, how carefully they weigh war and how much reserve they keep — never gold, troops or combat bonuses. AI plans are stored and readable in Intelligence together with a shared **threat assessment** (borders, sea routes, army balance, relations, rivalries, treaties, wars). Provinces keep a dated **local history** (founding, buildings, development, occupation, liberation, sale, peace transfers, collapse), show workforce/education/urbanisation, terrain construction costs and trade-offs, and Sawmills turn forests into timber. A new **Achievements** panel shows unlocked dates and all realms that reached each milestone. Runtime dates and the new interface text are localised in English, German and Polish; save metadata records the chosen difficulty.
- **Separate saves.** Grand Strategy uses `gs_save_*` keys and `gs_settings`; Classic RTS saves (`ec_save_*`), settings and mode stay untouched. Saves are versioned (schema 6, version 2.4.0) with migration from older schemas, a backup of the original data before migration (only for valid-shaped older saves), JSON export and import, readable error messages, structural corruption detection, camera/map-mode persistence and corruption handling; 2D and 3D share them. Older saves receive default projects, province profiles, event chains, loans, coalitions, conferences, budgets, cycles, reputation, favors, fresh national objectives and the 1.8.0 state (inflation, crisis and civil-war fields, spy networks and secrets, minority and autonomy data, realm chronicles and occupation policy), the 1.9.0 state (demography, regional prices, bonds, credit rating, crown investment, entrenchment, independence, reconstruction, war toll, diplomatic history and AI decision memory), the 2.0.0 state (world detail, civilisation stage and institutions, professions, province identity, industry, reforms, councils, movements, trade policy, embargoes and organisations), and the 2.3.0 state (monthly realm society summary; it is rebuilt on the next monthly tick). Saves from before 2.0.0 load the Classic 96-province world by default; expanded saves keep 192 provinces.
- **English, Deutsch, Polski.** Every new visible string uses `t()`; the dictionaries cover 4,386 keys each with matching placeholders. Dynamic history, notification, province-history and AI-decision entries use `entryText()` with keyed templates; English has 304 defaults for those dynamic keys, and German and Polish translate all of them.

More: [GRAND_STRATEGY_DESIGN.md](GRAND_STRATEGY_DESIGN.md) · [GRAND_STRATEGY_ARCHITECTURE.md](GRAND_STRATEGY_ARCHITECTURE.md) · [GRAND_STRATEGY_BALANCE.md](GRAND_STRATEGY_BALANCE.md) · [AI_DESIGN.md](AI_DESIGN.md) · [WORLD_MAP_STATUS.md](WORLD_MAP_STATUS.md) · [MODDING.md](MODDING.md)

### Interface, languages and access
- **Unified historical interface (1.5.0).** Charcoal and deep umber chrome, aged parchment dossiers, antique brass rules, muted heraldic colours and tabular numerals. Cormorant Garamond and Cinzel titles pair with Barlow Semi Condensed interface text, self-hosted from `assets/fonts/`. The Classic RTS and Grand Strategy menus, HUD, panels, event dialogs, save and settings screens share one design language.
- **Atmosphere.** Oil-painted title backdrops, eight ruler portraits, four event illustrations, eight vector realm coats of arms and a 61-icon line set (all local in `assets/art/`, `assets/heraldry/` and `assets/ui/`). The map uses a restrained cartographic palette with relief shading, coastlines, rivers, borders and capital labels in 2D and a three-dimensional terrain view with snow, shadow and haze.
- **No AI-design leftovers.** Rounded dashboard cards, neon glows, purple gradients, emoji icons and oversized decorative headings are removed from both modes. All 157 generated Classic SVG icons remain, alongside the original Caldrith emblem.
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
| Town Bell / Idle soldier / Map ping | <kbd>R</kbd> / <kbd>,</kbd> / <kbd>Alt</kbd> + click on the minimap |
| Auto-scout | **Scout: On/Off** button in the top bar (an idle scout explores the map automatically) |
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
node tools/simtest.mjs        # Classic RTS headless simulation checks — ALL CHECKS PASSED (290 PASS lines, includes 2.3.0 victory-threat regression)
node tools/gstest.mjs         # Grand Strategy headless checks: world, economy, politics, diplomacy, military, AI, saves, unified 2D/3D map, identities, society, intentions, realm projects, realm chains — 536 passed / 0 failed
node tools/modtest.mjs        # Modding layer validation, apply/rollback and boot tests — 299 passed / 0 failed
node tools/savetest.mjs       # Extreme save tests for Classic RTS and Grand Strategy — 82 passed / 0 failed / 2 skipped (unsupported online-match saves)
node tools/multiplayer-test.mjs  # Real Net/Game/relay multiplayer suite — 133 passed / 0 failed / 6 skipped (unsupported features)
node tools/stresstest.mjs      # AI and simulation stress tests (Classic matches, GS scenarios and long campaigns) — 120 passed / 0 failed
node tools/balancetest.mjs     # Grand Strategy observer-AI balance matrix (192 provinces, 50y) -> docs/BALANCE_REPORT_2.4.0.md (13 jobs in 2.4.0; runtime in the QA report)
node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md --verify  # full Classic RTS civilization balance study and report (57 matches, determinism PASS in 2.4.0; report in BALANCE_REPORT.md)
node tools/langcheck.mjs      # German and Polish dictionary coverage and placeholders: 4,386 keys each, 0 missing (Classic RTS + Grand Strategy)
node tools/langcheck.mjs --emit  # rebuild tools/langkeys.json after new UI text was added
node --check src/*.js src/grandstrategy/*.js src/renderer3d/*.js tools/*.mjs  # syntax check
```

`tools/simtest.mjs` covers economy, building, population, training, save and load, market, ages, research, map generation (land, water and Europe maps), Europe — Nations borders, roads, naval warfare (docks, transports, loading and unloading, escorts, landings, fog-limited planning, ship loss, save/load with units aboard), six full AI-vs-AI matches (plains, islands and archipelago) that must end with a winner and zero AI errors, Test 13 (civilization balance statistics, bonuses at match start, trade income, 57-match matrix, deterministic repeats and report checks) and Test 15 (2.2.0 Town Bell, shelter, pings and battle timeline), Test 16 (2.2.0 auto-scout) and Test 17 (2.3.0 AI reacts to an enemy Wonder or Relic victory timer; 290 PASS lines in 2.4.0). `tools/balance.mjs` runs the full Classic RTS deterministic balance study and writes `BALANCE_REPORT.md`. `tools/balancetest.mjs` runs the Grand Strategy observer-AI balance matrix on the 192-province world (all eight realms, several seeds, difficulties, 15/30/50-year horizons, peace/war/crisis/expansion/alliance/dependency scenarios, and 2.0.0 metrics: civilisation stages, industrial buildings, coal, steel, railroads, pollution, reforms, organisations and movements alongside the living-world metrics) and writes [docs/BALANCE_REPORT_2.4.0.md](docs/BALANCE_REPORT_2.4.0.md) (13 jobs; long-run averages and runtime in the QA report and the report itself). `tools/gstest.mjs` covers the 192-province expanded world and the 96-province classic world, national projects, province profiles, loans, province exchanges, conferences, mediation, coalitions, event chains, save export/import and backups, economy, inflation and idle-hoard erosion, politics, rulers and regencies, society values, culture and autonomy, crisis and civil war (revolution and secession), espionage networks and missions, secret treaties, ultimatums, sanctions, peace congresses, sieges and occupation policy, naval invasion planning, general abilities, research catch-up, diplomacy (pacts, federations, rivalries, memories, independence), military doctrines/generals/frontlines, events, AI goals and personalities, historical maps, the unified camera (projection blend, hysteresis, smooth presets, limits), picking in 2D and 3D, rivers/roads, mod loading, 2.0.0 stage/reform/organisation/industry checks, 2.2.0 AI organisation and statecraft decision-log checks, 2.3.0 traditions, national decisions, society consequences, relation drift, AI intentions and victory-threat checks (including direct assertions that AI ultimatums and hosted congresses write their log entries), 25-year / 12-year / 15-year / 3-year AI simulations, diplomatic history, sweeteners and counteroffers, vassal management, negotiated independence, demography, migration, independence movements, regional prices, trade profitability, bonds and credit, crown investment, entrenchment, attrition, reinforcement, war toll, reconstruction, AI decision memory, save/load and schema 0–4 migration; see [GRAND_STRATEGY_BALANCE.md](GRAND_STRATEGY_BALANCE.md). `tools/modtest.mjs` checks the modding layer's validation, transactional apply, rollback and boot loading. `tools/savetest.mjs` covers Classic and Grand Strategy save slots, overwrite, corrupt/error/quota handling, deterministic resume, exports/imports, schema 0–5 migrations, backups, wars, negotiations, long campaigns, large worlds and key isolation (82 passed / 0 failed / 2 skipped in 2.3.0); see [docs/QA_REPORT_2.2.0.md](docs/QA_REPORT_2.2.0.md). `tools/multiplayer-test.mjs` drives the real `Net`, `Game`, host session, WebSocket relay and BroadcastChannel transports through protocol validation, lobby/room codes, 2/3/4/8-player sessions, spectators, forged/replayed commands, relay security, simultaneous orders and construction, diplomacy, match end, latency/loss/duplication/reordering, bell/ping/shelter/auto-scout protocol validation and snapshot sync, desync detection and recovery, disconnects and local tab transport (120 passed / 0 failed / 8 skipped in 2.3.0); see [docs/QA_REPORT_2.2.0.md](docs/QA_REPORT_2.2.0.md) and [docs/MULTIPLAYER_TEST_REPORT_2.1.0.md](docs/MULTIPLAYER_TEST_REPORT_2.1.0.md). `tools/stresstest.mjs` runs 50 Classic matches (all civilizations, map types, difficulties, personalities, 4p/8p, two 900-s matches) and 40 Grand Strategy games (all realms, world sizes, difficulties, all 14 scenarios, two 1095-day campaigns): 120 passed / 0 failed in 2.3.0.

## Project structure

```
index.html            project landing page (GitHub Pages home)
landing.css           landing page styles
game.html             the Classic RTS game shell
strategy.html         the Grand Strategy shell (unified 2D/3D world map)
style.css             Classic RTS in-game interface styles
strategy.css          Grand Strategy interface styles
src/
  grandstrategy/      Grand Strategy simulation, data, AI, saves and 2D interface
  renderer3d/         unified WebGL2 world renderer (camera blend, terrain, water, rivers, shadows, picking)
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
  net.js              multiplayer transport (BroadcastChannel and WebSocket relay)
  mp_protocol.js      shared DOM-free multiplayer protocol: validation, roster, teams, limits
  save_slots.js       Classic RTS save-slot helper (keeps ec_* keys separate from gs_*)
  i18n.js             language switching
  lang/de.js, pl.js   German and Polish dictionaries
  icons.js            SVG icon helper
tools/
  server.mjs          static file host + WebSocket relay (no dependencies)
  simtest.mjs         headless test suite
  balance.mjs         deterministic civilization balance study and report
  langcheck.mjs       translation check
  gstest.mjs          Grand Strategy headless test suite (536 checks)
  modtest.mjs         modding layer test suite (299 checks)
  savetest.mjs        extreme save test suite, Classic RTS and Grand Strategy (82 checks + 2 skips)
  multiplayer-test.mjs  real-network multiplayer suite (120 checks + 8 skips)
  stresstest.mjs      AI and simulation stress suite (120 checks)
  makeicons.mjs       draws all 157 interface icons (assets/icons/*.svg)
assets/
  brand/              Caldrith emblem and favicon (SVG)
  icons/              157 original SVG icons, generated by tools/makeicons.mjs
  site/               screenshots for the website and README
BALANCE_REPORT.md     latest civilization balance study and findings
ARCHITECTURE.md       how the code is organised
DEVELOPMENT_CHECKLIST.md  feature list, test status and open items
MODDING.md            JSON mod pack format, validation and examples
WORLD_MAP_STATUS.md   unified 2D/3D map behaviour, controls and verified checks
CREDITS.md            credits and license notes
```

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — layers, simulation model, terrain painting, borders, roads, territory overlay and banners, and the Grand Strategy layer.
- [GRAND_STRATEGY_DESIGN.md](GRAND_STRATEGY_DESIGN.md) — vision, world, systems, scenarios, interface, unified 2D/3D world map and roadmap.
- [GRAND_STRATEGY_ARCHITECTURE.md](GRAND_STRATEGY_ARCHITECTURE.md) — modules, command validation, state, saves, 2D UI and WebGL2 renderer.
- [GRAND_STRATEGY_BALANCE.md](GRAND_STRATEGY_BALANCE.md) — economy, building, AI, war and peace balance notes and observed simulations.
- [AI_DESIGN.md](AI_DESIGN.md) — AI personalities, economy, politics, diplomacy, war and peace logic.
- [WORLD_MAP_STATUS.md](WORLD_MAP_STATUS.md) — how the unified 2D/3D map works, what was verified and what remains open.
- [MODDING.md](MODDING.md) — JSON mod packs, schema, safe sections and test instructions.
- [DEVELOPMENT_CHECKLIST.md](DEVELOPMENT_CHECKLIST.md) — what is built, what is tested, the phase log and the open items.
- [docs/BUG_AUDIT_2.1.0.md](docs/BUG_AUDIT_2.1.0.md) — every issue found in the 2.1.0 audit, severity, reproduction, fix and tests.
- [docs/QA_REPORT_2.1.0.md](docs/QA_REPORT_2.1.0.md) — executed tests, real-browser checks, skipped/unsupported items and quality gate.
- [docs/MULTIPLAYER_TEST_REPORT_2.1.0.md](docs/MULTIPLAYER_TEST_REPORT_2.1.0.md) — multiplayer architecture, scenarios, metrics, skipped features and limits.
- [docs/PERFORMANCE_REPORT_2.1.0.md](docs/PERFORMANCE_REPORT_2.1.0.md) — browser timings, simulation benchmarks, network traffic and memory notes.
- [docs/RELEASE_NOTES_2.1.0.md](docs/RELEASE_NOTES_2.1.0.md) — 2.1.0 changes, fixes, compatibility and test summary.
- [docs/RELEASE_NOTES_2.2.0.md](docs/RELEASE_NOTES_2.2.0.md) — 2.2.0 Town Bell, battle timeline, auto-scout and AI statecraft.
- [docs/RELEASE_NOTES_2.4.0.md](docs/RELEASE_NOTES_2.4.0.md) — 2.4.0 realm projects, realm event chains, the temporary-modifier fix, Classic reconnect/host migration and the Classic balance re-run.
- [docs/QA_REPORT_2.4.0.md](docs/QA_REPORT_2.4.0.md) — 2.4.0 test evidence, balance numbers, browser limits and known gaps.
- [docs/BALANCE_REPORT_2.4.0.md](docs/BALANCE_REPORT_2.4.0.md) — 2.4.0 Grand Strategy observer-AI balance matrix.
- [docs/BALANCE_REPORT_CLASSIC_2.4.0.md](docs/BALANCE_REPORT_CLASSIC_2.4.0.md) — 2.4.0 Classic RTS 57-match study (also the root `BALANCE_REPORT.md`).
- [docs/RELEASE_NOTES_2.3.0.md](docs/RELEASE_NOTES_2.3.0.md) — 2.3.0 national identity, society, relation drift, AI intentions and Classic victory-threat response.
- [docs/QA_REPORT_2.3.0.md](docs/QA_REPORT_2.3.0.md) — 2.3.0 test evidence, browser limits and known gaps.
- [docs/BALANCE_REPORT_2.3.0.md](docs/BALANCE_REPORT_2.3.0.md) — 2.3.0 Grand Strategy observer-AI balance matrix.
- [HANDOFF.md](HANDOFF.md) — short developer handoff: how to run, current state, next steps.
- [CREDITS.md](CREDITS.md) — credits and license notes.

## Credits and license

- **Made by:** Lennart1156 and Freebuff 🤞. Game design, code, names, maps, icons, fonts (system serif stacks), art and sound are original work, released under the [MIT License](LICENSE).
- **No third-party assets:** the game uses no icons, fonts, images, sounds, code or libraries from other projects. All 157 interface icons are drawn by `tools/makeicons.mjs`, the world art is drawn in code on canvas, and the sound is synthesized with Web Audio. See [CREDITS.md](CREDITS.md).

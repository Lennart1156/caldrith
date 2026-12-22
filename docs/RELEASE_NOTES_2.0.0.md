# Caldrith 2.0.0 — The Age of Empires

Release date: 2026-12-22 · Save schema 6 · Grand Strategy game version 2.0.0 · Classic RTS 2.0.0

Caldrith 2.0.0 is the largest Grand Strategy expansion so far. It turns the 96-province medieval simulation into a living historical world of 192 provinces whose countries evolve through institutions, reforms, social classes and industry, while keeping every earlier system, the Classic 96-province world, old saves and the Classic RTS intact. Both games keep the historical charcoal, umber, parchment and brass visual language, no new dependencies and deterministic, DOM-free simulation.

## 1. Highlights

- **Expanded world (192 provinces) with optional Classic World (96).** 96 new provinces, 12 per realm, placed on real geography by longitude and latitude; every existing province, capital, border and scenario start is preserved. A world selector on the new-game screen chooses **Expanded World** or **Classic World**. New games default to Expanded; saves from before 2.0.0 default to Classic.
- **Seven historical civilisation stages.** Tribal Organisation, Early Kingdom, Feudal Kingdom, Centralised Monarchy, Administrative State, Industrialising State and Modernising Civilisation. Realms start at different stages (tribal Scandinavia, early Rus, administrative Byzantium, feudal west) and advance only when institutions, literacy, urbanisation, reforms and industry meet their requirements. Stages change council type, modifiers, available reforms and diplomatic weight.
- **Regional identity and ten professions.** Provinces gain region, language, local tradition, religious composition, urban density, agricultural and industrial potential, strategic importance, regional wealth and infrastructure alongside the existing terrain, climate and trade data. Ten population professions (farmers, labourers, artisans, miners, merchants, clergy, nobles, soldiers, officials, scholars) respond to living standards, food, jobs, taxes, war, schools, religion and infrastructure, and feed production.
- **Reforms, councils and political movements.** Nine reform categories with 18 reforms, each with a gold and influence cost, stage or technology requirements, a cooldown, estate reactions and real trade-offs. Governments have distinct councils with support and deadlock. Six movements (reformers, regionalists, agrarians, workers, traditionalists, royalists) grow from real grievances and are answered by concessions or repression.
- **Industry and the coal–steel economy.** New goods coal and steel, buildings for coal mines, factories, steelworks, railroads, supply depots and hospitals, industrial, education and trade technologies, and a monthly industrial simulation: industrialisation, pollution, inequality, industrial workforce, urbanisation, literacy and unrest. Industrialisation is gradual and needs technology, resources, workers and infrastructure.
- **Trade policy and international organisations.** Four tariff levels (free trade to autarky), trade embargoes, and five rule-bound organisations: Regional Trade League, Defensive Alliance, Cultural Association, Economic Union and Permanent Congress. Members pay dues and receive real effects; founding requires willing partners and gold.
- **More culture, religion and rulers.** Cultural and religious influence spread gradually through diplomacy, trade, institutions and borders; tolerance and reform choices change unity and estates. Rulers gain ambitions, dynastic claims and court ties that feed succession and politics without replacing national personality.
- **New content.** 8 new events (30 total), 4 new industrial/education/trade technologies and 4 new doctrines (42 technologies, 8 doctrines), 3 new scenarios (**Age of Empires**, **Iron and Steam**, **Crowns and Charters**), 28 map modes (industrialisation, language, regional wealth, civilisation stage added) and new help topics.

## 2. Classic RTS expansion

- Two new maps: **Highlands** and **Steppe** (14 map types total).
- Two new campaigns, **The Verdant Compact** and **The Raven Road** (8 chapters total).
- A second unique technology for every civilization (8 new technologies), six new general technologies (54 total), improved AI research and siege priorities, and market fee tuning.
- Existing mechanics, saves and multiplayer stay compatible.

## 3. Interface, tutorials and quality of life

- New **Civilization and development**, **Reforms and movements**, and **Industry and economic policy** panels (25 panels total), each built from real simulation data.
- Interactive **tutorial** with eight topics (first steps, economy, diplomacy, military, province management, politics, advanced strategy, industry and trade), open from the help menu, the `T` key or the Civilization panel; optional auto-open on first game and can be disabled.
- Searchable encyclopedia (18 help topics), notification filters, clearer help and controls (`T: tutorial`), new chart categories (output, industry, stability, legitimacy), new resource icons for coal and steel, and start-screen world settings.
- Statistics with new industry, profession, civilisation and trade data; expanded World History with new event types and the same live historical map.
- All new visible strings localised in English, German and Polish; `langcheck` passes with 4,189 keys per dictionary and 304 dynamic English defaults.

## 4. Modding

- New validated runtime categories: **military doctrines**, **country identities** and **national objectives** (stored), alongside countries, scenarios, buildings, units, technologies, governments, events, decisions, laws and map modes already supported by the validated JSON layer.
- Transactional apply and rollback retained: a broken pack is rejected as a whole and cannot modify registries or saves.
- `MODDING.md` documents the expanded format. `tools/modtest.mjs`: 299 passed, 0 failed.

## 5. Save compatibility and migration

- Save schema 6, version 2.0.0. Saves from schemas 0–5 migrate with defaults for every new field and a pre-migration backup.
- Saves from before 2.0.0 detect their world size and keep it: old 96-province saves load as **Classic World**; expanded saves keep 192 provinces.
- Migration fills world detail, province identity, professions, industry, civilisation stage and institutions, reforms, councils, movements, claims, trade policy, embargoes and organisations without deleting existing data; invalid legacy `religionMix` fields are dropped.
- Classic RTS save keys (`ec_*`) and Grand Strategy save keys (`gs_save_*`, `gs_settings`) remain separate.

## 6. Tests and performance

- `node tools/gstest.mjs`: 485 passed, 0 failed (includes 2.0.0 checks for 192/96 worlds, stages, reforms, movements, culture, organisations, industry, tariffs/embargoes, saves, UI and translations).
- `node tools/modtest.mjs`: 299 passed, 0 failed.
- `node tools/simtest.mjs`: ALL CHECKS PASSED.
- `node tools/langcheck.mjs`: PASS (DE/PL 4,189/4,189, 0 missing, 0 placeholder mismatches; EN dynamic 304/304).
- `node --check` on all Grand Strategy, Classic, renderer and tool modules: clean.
- Balance matrix (`node tools/balancetest.mjs`): **13/13 jobs, exit 0**, 910 s on the 192-province world (3 seeds × 50 years, 4 difficulties × 20 years, 6 scenarios × 20 years). At 50 years: 2.0 industrialising realms, 311 railroads, 138.7 coal mines, 81.3 steelworks, 3.5 active reforms, 3.3 stage advances, avg gold 15,698. Full tables in `docs/BALANCE_REPORT_2.0.0.md`.
- Measured 3-year 192-province observer simulation in `gstest`: about 6.9–7.7 s in Node on the test VM. Browser smoke on Chromium: no console or page errors at 500×693, 1440×900 and 390×844, no horizontal overflow; wide and narrow layouts and the 2.5D map rendered.

## 7. Known limitations and remaining opportunities

- 2.0.0 deepens existing systems rather than adding every item from the full design wishlist: noble rivalries and full royal family trees are represented by claims, marriage ties and court factions, not a separate family-tree UI; religious minorities use the existing province minority and religion-share systems.
- National objectives from mods are validated and stored but not yet consumed by the objectives engine.
- The full Classic RTS 57-match matrix was not re-run for 2.0.0; only the pilot and simulator checks ran after the Classic changes.
- Balance of the expanded 192-province world is assessed by the 2.0.0 matrix and observer tests, not by hundreds of player campaigns; AI industrialisation remains slow and mostly appears after about 30 years; AI realms do not yet found or join international organisations (organisations are available through validated player commands and tested).
- DE/PL translations are machine-checked for keys and placeholders, not proofread by native speakers. Real touch hardware, low-end GPUs and non-Chromium browsers were not tested.
- Next opportunities: family-tree and noble-rivalry UI, consumed mod national objectives, deeper AI industrial investment, regional parliaments, naval supply lines and a shared Classic/Grand Strategy progression meta-layer.

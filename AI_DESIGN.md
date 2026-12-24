# Caldrith — Grand Strategy AI Design

Version 3.0.0 (The Shared Crown Update; AI respects human seats in shared campaigns; 2.4.0 realm project and realm chain AI and 2.3.0 AI intentions retained) · module `src/grandstrategy/ai.js` (with diplomacy and war logic in `diplomacy.js`, `military.js` and `politics.js`)

## 1. Goals

- Every non-player realm is an **independent governor**, not a puppet of the player: it collects taxes, builds, researches, passes laws, appoints advisors, recruits, fights, negotiates and resolves its own events.
- The AI must be **cheap enough** to run eight realms for decades in Node tests and in real time in the browser (thinking is staggered; each AI realm thinks every 18/12/9/7 days depending on difficulty).
- AI difficulty changes **decision quality and strategic competence only** (think interval, sloppiness, foresight, extra-project threshold, war caution, reserve buffer, development threshold); it never adds gold, resources, troops, research or combat bonuses.
- The AI uses the **same validated command/helper surface** as the player wherever practical, and never gets free resources or information the realm could not have.
- **1.7.0 long-term planning:** every personality has project preferences (`PROJECT_PREFS`) and reserves gold for national projects; economic and naval realms favour chartered exchanges, dockyards and academies, defensive and stability realms favour granaries and citadels, expansionist realms favour highways and citadels. AI realms buy missing strategic goods (tools, iron, horses, cloth, salt) based on real balance and shortages. In diplomacy the AI evaluates loans by treasury, income, debt cap, relations, trust and favors; calls or attends conferences; mediates wars between third parties; proposes and answers counter-offers in peace talks; joins and forms coalitions against aggressive powers; requests or grants guarantees; and considers province exchanges, aid and long-term treaties. `aiExplain` reports active projects, completed projects, overextension, shortages and active loans in plain language.
- Personality and long-term strategy should be visible in behaviour: a naval realm builds ports and fleets, an economic realm invests in markets, an expansionist realm prepares and picks wars more readily, a defensive realm fortifies borders and prefers garrisons, a technological realm chases research, a stability-focused realm builds farms, granaries, churches and town halls.

## 2. Control and scheduling

- `aiTickAll(state)` runs inside `advanceDay`. A realm is AI-controlled when `state.observer` is true **or** it is not a human seat. In single-player that is `state.playerId`; in a shared campaign (3.0.0) every seat in `state.multiplayer.seats` is human and AI skips all of them via `isHumanSeat` / `humanSeatIds`.
- Each AI realm has a deterministic stagger `hashStr(c.id, 3) % interval` derived from `GS_AI_DIFFICULTIES[state.settings.difficulty]` (Easy 18, Standard 12, Hard 9, Expert 7 days); it thinks on days where `(dayCount + stagger) % interval === 0`. This spreads monthly spikes across the calendar. Human-controlled realms are unaffected by the difficulty setting.
- Towards the end of `aiThink`, `aiExplain(state, c)` stores `c.ai.lastPlan` with difficulty, goals, budget, threat entry, current construction, research, focus and day, so decisions can be inspected in the Intelligence panel and in tests.
- `aiThink(state, c)` runs in this order:
  1. `aiUpdateGoals` — re-evaluates long-term national goals (kept for two years unless urgent conditions change; see §3);
  2. `aiResolveEvents` — auto-resolves queued events for the realm using `chooseAIEvent`;
  3. `aiFinance` — food security, emergency resource sales, tax law adjustments;
  4. `aiConstruction` — scores province-building options (including Sawmills), starts projects up to the difficulty-dependent concurrent-work limit (up to 24, hard cap 30), then `aiDevelopment`;
  5. `aiResearch` — picks the next technology (goal-aware);
  6. `aiFocus` — starts a national focus;
  7. `aiPolitics` — law changes, decisions, government reform;
  8. `aiCourt` — appoints advisors;
  9. `aiMilitary` — war management, doctrine selection, generals, fleets, recruitment, frontlines, army orders;
  10. `aiDiplomacy` — treaties, rivalries, threat-assessed war declarations, peace feelers, independence moves. War decisions use the shared `aiThreatAssessment` score (borders, sea routes, relative armies, relations, rivalries, treaties, active wars, exhaustion), adjusted by difficulty diplomacy skill and caution.

## 3. Long-term goals

`aiUpdateGoals(state, c)` builds a priority list from the realm's situation and personality, sorts it, and stores the top three in `c.ai.goals` with `{ id, priority, since }`. Goals are kept for 730 days (`ai.lastGoalDay`) so the realm follows a strategy instead of flipping every month.

| Goal | Priority | Source | Main effects |
|---|---:|---|---|
| `survive` | 100 | at war | Armies target 3 extra strength; war-economy research and construction |
| `food_security` | 95 | food shortage or food < 80 | Food purchases, farm/granary construction (+15 score), agriculture research (+22) |
| `treasury` | 85 | treasury < 100 | Tax/trade/economy building score (+10), trade/administration research (+8) |
| `war_economy` | 80 | at war | Workshops, mines, roads, granaries, forts, bridges (+8); military/logistics/metallurgy research (+10) |
| `stability` | 78 | `stability` personality | Churches, granaries, town halls, farms (+7); government/medicine/architecture research (+8); slightly smaller army target |
| `research_lead` | 75 | `technological` personality | Schools/universities and research buildings (+10); education/science/medicine/administration research (+14) |
| `industrialize` | 72 | economic or industrial personality | Workshops, mines, markets, bridges (+10); metallurgy/construction/trade research (+10) |
| `diplomatic_network` | 72 | diplomatic personality | Diplomacy/government research (+10); broader treaty activity |
| `expand` | 70 | expansionist or ambitious personality | Extra armies, advance stance and war target selection |
| `self_sufficiency` | 70 | isolationist personality | Farms, granaries, warehouses, workshops (+9); agriculture/construction/medicine research (+8) |
| `fortify_border` | 68 | defensive or traditionalist personality | Forts/defence on borders (+12), slight army target increase |
| `naval_dominance` | 68 | naval personality | Ports and warehouses (+10); maritime/navigation research (+10) |
| `exploit_weakness` | 66 | opportunistic personality | Extra armies and opportunistic war declarations |
| `develop_homeland` | 62 (60 fallback) | balanced personality or no other goal | Roads, farms, markets, granaries, bridges (+5) |

The goals feed `aiConstruction`, `aiResearch`, `aiMilitary` army sizing, frontline stance and war decisions. A war or shortage adds an emergency goal on the next re-evaluation; because top-three selection drops lower goals, priorities can change within the two-year window when the situation changes drastically.

## 4. Personality profiles

`PERSONALITY` maps **twelve profiles** to weights for building types, military spending, research branches, focus categories, trade, diplomacy, war eagerness, goal tendencies and preferred army template. Unknown personalities fall back to `balanced`.

| Profile | Building bias | Military weight | Research bias | War weight | Recruit template | Used by |
|---|---|---:|---|---:|---|---|
| expansionist | forts 0.8, farms 0.9, markets 0.9 | 1.35 | military, logistics, metallurgy | 1.3 | balanced | Iberia |
| balanced | farms, markets, workshops, roads, schools, town halls ~1.1–1.2 | 1.0 | none (base scores) | 0.8 | balanced | Francia, fallback |
| diplomatic | markets, town halls, schools | 0.9 | diplomacy, government, administration, trade | 0.5 | garrison | — |
| defensive | forts 1.8, farms 1.3, warehouses 1.4 | 1.0 | construction, military, agriculture, medicine | 0.4 | garrison | Germania |
| economic | markets 1.9, workshops 1.5, ports 1.4, town halls 1.3 | 0.8 | trade, administration, agriculture, science | 0.35 | garrison | Italia |
| industrial | mines 1.9, workshops 1.8, roads 1.4 | 1.0 | metallurgy, construction, logistics | 0.8 | balanced | — |
| naval | ports 2.0, markets 1.4, warehouses 1.3, roads 0.8 | 0.95 | maritime, navigation, trade, logistics | 0.9 | balanced | Britannia, Scandinavia |
| isolationist | farms 1.5, forts 1.3, warehouses 1.2 | 1.1 | agriculture, construction, medicine, government | 0.4 | infantry | — |
| opportunistic | markets 1.3, workshops 1.2, forts 0.9 | 1.25 | military, trade, diplomacy, metallurgy | 1.45 | cavalry | Rus |
| traditionalist | farms 1.3, churches 1.7, town halls 1.2, forts 1.2, schools 0.9 | 1.0 | government, architecture, agriculture, education | 0.6 | garrison | Byzantium |
| ambitious | town halls 1.5, markets 1.3, workshops 1.2 | 1.25 | government, administration, military, diplomacy | 1.15 | balanced | — |
| **technological** | schools 1.8, universities 1.8, markets 1.1, workshops 1.2, town halls 1.1, roads 1.1, granaries 1.1 | 0.9 | education 1.9, science 1.8, medicine 1.4, administration 1.3, maritime 1.2, metallurgy 1.2 | 0.5 | garrison | — |
| **stability** | farms 1.5, churches 1.2, granaries 1.4, town halls 1.4, warehouses 1.3, roads 1.1, forts 1.1 | 0.85 | government 1.5, agriculture 1.5, medicine 1.4, administration 1.3 | 0.25 | garrison | — |

The eight starting realms cover expansionist, balanced, naval (two realms), defensive, economic, traditionalist and opportunistic. The extra profiles (diplomatic, industrial, isolationist, ambitious, technological, stability) are available for realm seeds, future rulers and mods.

## 5. Finance, construction and development

- **Finance (`aiFinance`)**: buys food on the market when a food shortage is flagged or food reserves fall below 55 and treasury > 45; sells surplus non-food resources when treasury < 60; reviews tax law every 240 days (high taxation in war with treasury < 120, low taxation when stability < 50, otherwise traditional dues) if influence > 20 and stability > 32, via `changeLaw` with a silent flag.
- **Construction (`aiConstruction`)**: at most 2 active projects per realm and at most 2 queued per province. Candidates must satisfy coast, prerequisite and level rules (including `bridge` after a road) and be affordable. Scoring combines personality building weights, agricultural need, economic value, trade and coastal bonuses, research value in developed provinces, supply needs in border/weak-infrastructure provinces, fort value on borders/capital/in war, farm urgency under food shortage, church affinity for strict-faith realms, goals (see §3), development/population factors and a small deterministic hash tiebreaker.
- **Reserve discipline**: a candidate is penalised when treasury is below gold cost + reserve (25 at war, 70 in peace). A second project can start in another province only when treasury > 300 and a candidate scores well with a sufficient reserve.
- **AI development (`aiDevelopment`)**: when treasury ≥ 230, picks up to three controlled provinces sorted by population × (11 − development) and calls `developProvince` for the first affordable one (keeping a 140-gold reserve and stone cost). This prevents rich AI realms from sitting on unusable gold.

## 6. Research, focus, law and court

- **Research (`aiResearch`)**: if idle, filters technologies with all prerequisites met and scores era-1 bonus, personality branch weights, food shortage, low treasury, low stability, war, and active goal bonuses (`food_security`, `treasury`, `research_lead`, `war_economy`/`survive`, `industrialize`, `diplomatic_network`, `self_sufficiency`, `naval_dominance`, `stability`). Realms behind the leader also benefit from the global research catch-up bonus (`techLag`) computed in `processResearchFocus`.
- **Focus (`aiFocus`)**: picks an unfinished, non-exclusive focus whose prerequisites are done and whose influence/gold cost is payable, weighted by personality focus categories and current needs; prevents path conflicts (for example Centralization vs Regional Privileges).
- **Politics (`aiPolitics`)**:
  - applies a personality-based `LAW_PREFERENCES` map when influence and cooldown allow;
  - enacts affordable national decisions whose requirements pass (including `war_taxes` only at war), keeping a treasury reserve;
  - may reform government toward a personality target when conditions allow.
- **Court (`aiCourt`)**: for each unfilled advisor role with candidates and affordable cost, hires from the candidate pool, preferring better skill/loyalty/traits compatible with the role.
- **Events (`chooseAIEvent`)**: each event choice is scored for the AI's stability, treasury, food, legitimacy, estates and personality; the highest-scoring choice is resolved through `resolveEventChoice`.

## 7. Military AI

- **Doctrine (`aiMilitary`)**: each AI realm selects a doctrine fitting its personality once `dayCount > 60`, influence ≥ 12 and the 180-day cooldown has passed: expansionist/opportunistic → `cavalry_shock`; defensive/stability/traditionalist → `defensive_war`; naval/economic/technological/ambitious → `standing_army`; others → `feudal_host`. The doctrine changes real combat, organisation, upkeep and march modifiers through `effectiveModifiers`.
- **Commanders**: free generals are assigned to unled armies; generals gain experience, skill and traits through `gainGeneralExperience` when their armies fight.
- **War management and frontlines**: gathers active wars. When at war and no front exists against the main enemy, it creates one with all free armies assigned; stance `advance` is chosen when the realm is clearly stronger (×1.15) and expansionist/opportunistic/ambitious or has the `expand` goal, otherwise `defend`. Existing fronts absorb idle armies; an `advance` front switches to `defend` at war exhaustion > 55, and a `defend` front can switch to `advance` when clearly stronger and holding the `expand` goal.
- **Army orders**: at war, armies assigned to a defensive front move to `frontierPost` (the best friendly province bordering an enemy, weighted by enemy strength, fortification, capital and supply) and recover organisation there before limited attacks. Otherwise idle armies pick war targets (reconquering own occupied land first, then weak enemy provinces and capitals) and march through `orderArmyMove`. In peace, exhausted armies return to the capital.
- **Recruitment**: desired field strength scales with controlled provinces, military personality weight, war status, goals (`survive` +3, `expand`/`exploit_weakness` +2, `stability` −1, `fortify_border` +0.4) and treasury above 500. Recruitment uses the personality template, population and real resource/manpower costs; no realm receives free units.
- **Fleets**: coastal realms maintain fleets at ports when treasury > 190: naval personalities target 2 fleets, others 1 fleet when at war; naval realms favour more warships.

## 8. Diplomacy, war and peace

- **Treaties (`aiDiplomacy`)**: considers non-aggression pacts, trade agreements, defensive pacts, alliances, federations and royal marriages based on relations, trust, relative strength, personality and realm goals. Acceptance is evaluated by `evaluateTreaty` with the same rules for player and AI, including rivalry and broken-treaty memory penalties.
- **Rivalries**: AI realms may name rivals; rivalry feeds tension and blocks pacts/alliances until it ends.
- **War declarations**: opportunistic, expansionist and ambitious rulers pick weaker or isolated neighbours when they have a casus belli, enough military strength and no truce; AI war cooldown is 480 days after a war. Defensive pacts, federations, alliances and guarantees pull partners into the war through `declareWar`. War declarations record broken peacetime treaties in `diplomacy.memories`.
- **World tension**: AI war evaluation reads public `worldTension` (wars, battles, rivalries, broken-treaty memories, war exhaustion) and becomes more cautious about opening new wars when tension is high.
- **Vassals and independence**: vassals accumulate liberty desire from cultural difference, overlord instability, war exhaustion and low legitimacy. When liberty desire is high (threshold 72 in `aiDiplomacy`), an AI vassal can move to declare independence via `declareIndependence`, starting an independence war and leaving a broken-oath memory.
- **AI peace feelers**: in active wars the AI evaluates war score, occupation, war duration and exhaustion:
  - a clearly winning side demands at most one occupied enemy province;
  - a clearly losing side offers one occupied province for peace;
  - if both sides are tired or the war has dragged on without a clear result, white peace is offered/accepted;
  - responses to player peace offers use the same evaluation and `respondPeaceOffer` applies accepted terms.
- **Occupation and collapse**: occupation is tracked by `controller` separate from `owner`. If a realm has no controlled provinces and no field army for 365 days, `processCollapse` calls `collapseCountry`: its remaining owned provinces pass to their controllers, wars end, fleets/frontlines/construction/research/focus are cleared and history records the collapse.

## 9. Determinism, safety and information limits

- All AI choices use deterministic state RNG/hashes and daily timestamps; there is no `Math.random` in AI code. Running the same seed and commands replays the same decisions.
- AI actions pass through the same helper validators as player commands (recruitment costs, building rules, law/decision requirements, army pathfinding, doctrine costs/cooldown, treaty evaluation). If an action is invalid, it fails without corrupting state.
- AI never runs for a human seat (single-player `state.playerId`; shared campaigns: all `state.multiplayer.seats`), except when `observer` is true (then every realm is AI).
- AI does not receive hidden resources. It reads the same state fields a player can inspect; values such as foreign army strength and war score come from the shared state, and the AI does not use future RNG outcomes or precomputed player orders.

## 10. Tests and observed behaviour

`tools/gstest.mjs` (536 passed, 0 failed in 2.4.0) covers AI behaviour through:

- **Difficulty and explainability checks:** ordering of `GS_AI_DIFFICULTIES`, identical start resources across Easy and Expert, every AI realm has `lastPlan` with a valid difficulty and plan fields, threat scores are sorted, and a war raises threat and adds the `at_war` factor;

- **12-year observer run** (sandbox, four-country): all realms AI-governed, no crash, AI actions present;
- **15-year eight-realm observer run** (seed 2004, 96 provinces): no crash, at least five realms develop research and economies, realms remain recoverable with valid owners, AI wars do not run forever without peace attempts;
- **25-year two-country simulation** (idle player, AI opponent): date, province owner/controller validity, treasury/economy bounds, no stuck armies or impossible battle links;
- **AI goals and personalities test** (seed 3108): after 70 simulated days every AI realm has a non-empty `ai.goals` list with `id` and `since`, and picks a valid doctrine;
- dedicated checks for AI development, recruitment, doctrine switching, frontlines, peace offers/wars, world tension and collapse rules elsewhere in the suite.

## 11. Known AI limits and ideas

- Think intervals are 18/12/9/7 days by difficulty; major wars can still feel slow to react compared with a human issuing orders daily.
- Peace offers are conservative (one province per war); this keeps realms alive and stable, but successful conquerors expand slowly.
- Rich late-game economies still need more sinks (grand projects, larger fleets, gifts/subsidies, court splendour) to avoid gold hoarding. The refinement pass adds market buying of missing stone/timber/tools, more concurrent works, larger armies and low taxes in long peace, but a 15-year observer seed still shows Italia with ~116k gold.
- Four difficulty levels exist for Grand Strategy AI; they are competence-only by design and do not use bonuses. Classic RTS difficulty/personality AI is separate and unchanged.
- No naval invasion planner equivalent to Classic RTS `ainaval.js`; sea crossings are used for army movement and fleets support them, but the AI does not plan multi-wave amphibious campaigns.
- AI diplomacy uses numeric relations/trust plus explicit memory entries (type, weight, expiry) for broken treaties; it is not a full opinion ledger with per-province claims.
- Long-run balance after the 64 → 96 province expansion has not yet been measured in a dedicated multi-seed Grand Strategy balance matrix.

## 1.8.0 — crisis reaction, espionage, naval invasions and treaty review

Version 1.8.0 keeps the same no-bonus, staggered-thinking AI and adds:

- **Grand strategies and crisis response:** each AI realm carries long-term goals and reacts to crisis pressure with real tools: concessions (lower taxes, autonomy, court changes), negotiation or suppression in a civil war, and budget shifts to stability. It never receives free resources when a crisis hits.
- **Economic crisis detection:** AI reads its cycle, treasury, balance, inflation index and coinage loss when planning taxes, budgets and construction; it cuts costs in recession/depression and resumes investment when solvent.
- **Naval invasions:** `aiNavalInvasion` builds a plan (gather fleet, embark, sail, land) with the same planner and rules as the player; no teleporting or bonus transports.
- **Espionage:** AI realms run spy missions (infiltration, reports, inciting unrest, sabotage) from their own network strength and pay the same gold/influence costs and discovery risks.
- **Treaty review:** every 240 days an AI cancels non-aggression pacts, trade agreements, access, partnerships and (at low relations) alliances with hostile or rival courts; rivals are no longer offered non-aggression pacts. This removes the late-game treaty web that froze all wars and produces recurring long-term conflicts.
- **War decisions:** neighbours in crisis, under a regency or worn down by war are tempting targets (lower strength ratio required), and a recent defeat against a hostile neighbour adds limited revanchism. Decisions still use threat assessment, alliances, guarantees, exhaustion, reputation, treasury and difficulty caution.
- **Faction and society AI:** occupation policy is chosen by situation; cultural autonomy is granted to tense minority provinces; AI manages stability and unrest through laws, decisions and budgets.

Observed limits (1.8.0 matrix, `docs/BALANCE_REPORT_1.8.0.md`): AI ultimatums (0.0) and AI peace congresses (0.0) did not occur in 13 observer runs; AI sanctions (6.0 at 100 years), secret treaties (2.0) and espionage entries (189.0) occur at low rates; naval landings were rare (0.3) and revolutions rare (1.0 at 100 years), while civil-war entries (79.3) and active civil wars (2.0) do occur. These tools are implemented for AI with the same costs and rules as the player, but the observed frequency is low.

## 1.9.0 — living-world intelligence, memory and war preparation

Version 1.9.0 keeps the same no-bonus, staggered-thinking AI and adds:

- **Memory of wars and betrayals:** AI realms keep `aiHistory`/`aiThreats` entries for wars fought, broken treaties and betrayals; threat assessment combines neighbours' armies, borders, relations, rivalries, treaties and remembered hostility.
- **Dangerous neighbours and border build-up:** `aiThreatAssessment` tracks dangerous neighbours and reacting armies; `aiUpdateThreatMemory` records threat levels over time, notices military build-up near borders and records a decision (`threat_alert`).
- **Long-term diplomatic strategy:** grand strategies (`GS_AI_GRAND_STRATEGIES`, including `recover_lands`) steer treaty choices, alliances against powerful aggressors, guarantees and rivalry management. AI declares war only after preparation when required (`c.ai.prep.ready`).
- **War preparation:** `aiUpdateWarPrep` sets a preparation plan (`c.ai.prep`, bounded by `GS_AI_PLANNING.prepMaxDays`) that raises readiness, reinforces and entrenches before war, and AI avoids unnecessary wars when its economy is weak.
- **Peace-seeking and recovery:** when defeat is likely the AI evaluates peace offers and sues for terms; after losing territory it takes the `recover_lands` strategy, rebuilds through reconstruction and Crown Investment, and focuses on survival.
- **Trade routes and economic crises:** AI protects important trade routes (`tradeProtection`), reacts to economic crises via bonds (`aiFinanceBondsAndCrisis`), credit rating and spending cuts, and slows or resumes construction to match its situation.
- **Province development by personality:** construction and Crown Investment follow personality specialisation (`provinceBordersRealm`, `frontierOpposite`, `aiCrownInvestment`), while internal unrest is managed with autonomy, home rule or suppression (`aiInternalUnrest`).
- **Explainable decisions:** every AI decision is recorded via `aiNote` (`ai_log.js`) with a stable key, reason and variables, shown in the Intelligence panel (`recentDecisions`) and translated in EN/DE/PL through `entryText()`.

## 2.0.0 — reform, industry and research priorities

Version 2.0.0 adds no AI bonuses. AI realms use the same validated command paths and pay the same costs as the player:

- **Reforms:** AI considers reforms about every 19 days with a 240-day cooldown once it holds a modest reserve, scores options by personality and estate impact, and only enacts reforms that pass the same gold, influence, stage, technology, legitimacy and cooldown checks as the player.
- **Industry:** realms at feudal stage or above with an industrial technology and a reserve may queue coal mines (where coal potential and population allow), factories (with workshop, population and infrastructure), steelworks (after a factory and coal mine) and railroads (after roads and development), paying the same rising price level and resources.
- **Research:** industrial, energy and metallurgy branches gain priority for realms whose goals include industrialisation or that already hold the prerequisites, so industrial technologies appear more often in longer observer games.
- **Factions, councils, movements:** AI still receives the same council support and movement pressure rules; movements feed crisis pressure and are handled through existing AI unrest management.
- **Classic RTS AI:** research priorities now also weigh the second civilization technology and gunpowder/siege technologies; siege production and targeting were improved.


## 2.3.0 — social reaction, transparent intentions and Classic victory-threat response

Version 2.3.0 adds no AI bonuses. It makes the existing AI more readable and more responsive to society, and gives Classic RTS AI an emergency answer to Wonder and Relic victories:

- **Realm society summary and social goals (Grand Strategy).** `livingworld.js` computes `realmSocietySummary(state, c)` each month (population-weighted living standard, unemployment, literacy, urbanisation, births, deaths, natural growth, migration, refugees and a `strained` flag). Exported `societyStrained(soc)` owns the strained rule (living standard below 36 or unemployment above 13 %) and is shared by the society summary, `aiUpdateGoals`, `aiIntentions`, `aiBudget`, `aiFinance` and `aiConstruction`. `aiUpdateGoals` adds `economic_recovery` when the realm is strained, and `aiBudget`, `aiFinance` and `aiConstruction` shift toward recovery: lower army spending, more public works, higher reserves, and food/employment-building priorities. A `society_warning` AI decision is recorded in the decision log (360-day cooldown) with unemployment and living-standard values, and goal ordering is deterministic (`strained` before reconstruction `rebuilding`).
- **Intentions in Intelligence.** Exported `aiIntentions(state, c)` derives, from current goals, wars, cycle, society summary and finances: the primary objective, an economic priority (`balanced`, `recovery`, `war_footing`, `development`, `trade`), a military intention (`peace`, `defend`, `prepare`, `attack`, ...), a diplomatic intention, the social condition (`stable`, `strained`, ...), and reason tags (war, recession, depression, high unemployment, low living standards, shortages, low treasury, debt, growth). `aiExplain` stores this in `lastPlan.intentions`; the Intelligence panel shows these lines with translated labels and reason phrases. The values are derived from the same state the player can inspect, not hidden information.
- **Classic RTS victory-threat response (`src/ai.js`).** `findVictoryThreat(g, pid, st, naval, base)` checks enemy players with an active Wonder timer of 30 s or more (150 s or less remaining) or a winning Relic lead with a timer of 30 s or more (120 s or less remaining); only targets reachable by land are answered (`reachablePointNear` finds a reachable spot near the target; a Wonder or relic across water is not detected yet). `updateAI` enters an emergency attack with a minimum force of `max(3, ceil(attackThreshold * 0.4))` and gives the order immediately when there is no current threat or when 45 s or less remain. An attack already in progress is redirected to the Wonder or Relic instead of running out the clock. Wonder threats are attacked directly; relic threats attack-move to the relic while keeping the relic as the objective. The victory state is cleared when a normal attack begins or the AI retreats. The old `p.age >= 1` gate was removed so early rushes are answered. Tested by `simtest.mjs` Test 17 (7 checks).
- **Tests and limits.** `gstest.mjs` section 15 tests intentions across prepared states, social weakness effects and decision logging, plus the 360-day cooldown and goal-ordering rule. Limits: social reaction changes priorities and budgets, not new construction types; intentions are a classification of existing behaviour, not a separate planner; Classic threat response covers land-reachable targets only (a Wonder or relic across water is not detected yet); `simtest.mjs` Test 17 checks it in 7 headless checks (no timer no threat; Wonder with timer 60, i.e. 120 s left, detected and army closes >100 px in 20 s; an AI already attacking switches to the Wonder; Relic lead with timer 60, i.e. 90 s left, detected and army attack-moves to the relic), but browser rendering was not viewed.

## 2.4.0 — realm projects, realm chains and temporary modifiers

Version 3.0.0 adds no AI bonuses. It changes only which realms AI controls: in a shared campaign every human seat is skipped, a disconnected guest's seat stays reserved (no AI takeover), and notifications, war goals and victory checks use the human seat list. In single-player the AI behaves exactly as in 2.4.0 (40-day SP vs MP-host comparison and 60-day two-seat skip checks are in the QA report).

Version 2.4.0 adds no AI bonuses either. It gives AI realms their own long-term building project, lets them take part in realm event chains and makes temporary event modifiers count in AI choices:

- **Realm projects.** `aiProjects` in `ai.js` filters out projects whose `country` is not the AI realm, and scores the realm's own project higher (a flat bonus, with an extra bonus for the first level), so AI realms start and complete their own national project through the same validated `startNationalProject` path and pay the same costs. `processProjects` drops a foreign project from any active list as a safety net.
- **Realm chains.** The 16 new realm events carry a `country` field. `chainTriggerMet` in `politics.js` rejects a stage whose country does not match, so AI and player realms only see their own realm's chains; AI choice scoring works on the same effects as the player's choices (gold, prestige, estates, `tempMods`, `provinceBoost`).
- **Temporary modifiers in choices.** `chooseAIEvent` now also reads `e.tempMods` (as well as the earlier top-level `tempMods`), so AI choices value timed modifiers that `applyEffects` now really applies. Before 2.4.0, `effects.tempMods` was ignored in resolution and therefore also invisible to the AI.
- **Tests and limits.** `gstest.mjs` section 16 checks that an AI realm starts and completes its own realm project, that the AI skips foreign projects, the country gate for both chain stages, AI/player choice resolution with `tempMods` and history, and translated UI text. Limits: AI project and chain choices use the existing utility heuristics, not a new planner; no long-run observer tournament was run specifically to tune every realm project's value (the balance matrix shows the overall economy, not per-project build counts); browser UI was not viewed.

# Caldrith — Grand Strategy AI Design

Version 1.3.0 · module `src/grandstrategy/ai.js` (with diplomacy and war logic in `diplomacy.js`, `military.js` and `politics.js`)

## 1. Goals

- Every non-player realm is an **independent governor**, not a puppet of the player: it collects taxes, builds, researches, passes laws, appoints advisors, recruits, fights, negotiates and resolves its own events.
- The AI must be **cheap enough** to run eight realms for decades in Node tests and in real time in the browser (thinking is staggered; each AI realm thinks every 12 days).
- The AI uses the **same validated command/helper surface** as the player wherever practical, and never gets free resources by difficulty.
- Personality should be visible in behaviour: a naval realm builds ports and fleets, an economic realm invests in markets, an expansionist realm prepares and picks wars more readily, a defensive realm fortifies borders and prefers garrisons.

## 2. Control and scheduling

- `aiTickAll(state)` runs inside `advanceDay`. A realm is AI-controlled when `state.observer` is true **or** its id differs from `state.playerId`.
- Each AI realm has a deterministic stagger `hashStr(c.id, 3) % 12`; it thinks on days where `(dayCount + stagger) % 12 === 0`. This spreads monthly spikes across the calendar.
- `aiThink(state, c)` runs in this order:
  1. `aiResolveEvents` — auto-resolves queued events for the realm using `chooseAIEvent`;
  2. `aiFinance` — food security, emergency resource sales, tax law adjustments;
  3. `aiConstruction` — scores province-building options, starts up to two projects, then `aiDevelopment`;
  4. `aiResearch` — picks the next technology;
  5. `aiFocus` — starts a national focus;
  6. `aiPolitics` — law changes, decisions, government reform;
  7. `aiCourt` — appoints advisors;
  8. `aiMilitary` — war management, fleets, recruitment, frontlines, army orders;
  9. `aiDiplomacy` — treaties, war declarations, peace feelers.

## 3. Personality profiles

`PERSONALITY` maps ten profiles to weights for building types, military spending, research branches, focus categories, trade, diplomacy, war eagerness and preferred army template. Unknown personalities fall back to `balanced`.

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

The eight starting realms cover expansionist, balanced, naval (two realms), defensive, economic, traditionalist and opportunistic. The extra profiles (diplomatic, industrial, isolationist, ambitious) are available if realm seeds or future rulers use them.

## 4. Finance, construction and development

- **Finance (`aiFinance`)**: buys food on the market when a food shortage is flagged or food reserves fall below 55 and treasury > 45; sells surplus non-food resources when treasury < 60; reviews tax law every 240 days (high taxation in war with treasury < 120, low taxation when stability < 50, otherwise traditional dues) if influence > 20 and stability > 32, via `changeLaw` with a silent flag.
- **Construction (`aiConstruction`)**: at most 2 active projects per realm and at most 2 queued per province. Candidates must satisfy coast/prerequisite/level rules and be affordable. Scoring combines personality building weights, agricultural need (low agriculture), economic value, trade and coastal bonuses, research value in developed provinces, supply needs in border/weak-infrastructure provinces, fort value on borders/capital/in war, farm urgency under food shortage, church affinity for strict-faith realms, development/population factors and a small deterministic hash tiebreaker.
- **Reserve discipline**: a candidate is penalised when treasury is below gold cost + reserve (25 at war, 70 in peace). A second project can start in another province only when treasury > 300 and a candidate scores ≥ 16 with enough treasury left.
- **AI development (`aiDevelopment`)**: when treasury ≥ 230, picks up to three controlled provinces sorted by population × (11 − development) and calls `developProvince` for the first affordable one (keeping a 140-gold reserve and stone cost). This prevents rich AI realms from sitting on unusable gold.

## 5. Research, focus, law and court

- **Research (`aiResearch`)**: if idle, filters technologies with all prerequisites met and scores era-1 bonus, personality branch weights, food shortage (agriculture), low treasury (trade/administration), low stability (government/architecture/medicine) and war (military/logistics/metallurgy); starts the best one.
- **Focus (`aiFocus`)**: picks an unfinished, non-exclusive focus whose prerequisites are done and whose influence/gold cost is payable, weighted by personality focus categories and current needs; prevents path conflicts (for example Centralization vs Regional Privileges).
- **Politics (`aiPolitics`)**:
  - applies a personality-based `LAW_PREFERENCES` map (for example expansionist: feudal levy, splendid court, crown lands; traditionalist: strict faith, church schools, primogeniture, modest court; ambitious: central chancery, professional army, splendid court) when influence and cooldown allow;
  - enacts affordable national decisions whose requirements pass, keeping a treasury reserve;
  - may reform government toward a personality target (for example economic/diplomatic → constitutional monarchy, traditionalist → theocracy, opportunistic → military government, expansionist/ambitious → absolute monarchy, defensive → feudal monarchy) when conditions allow.
- **Court (`aiCourt`)**: for each unfilled advisor role with candidates and affordable cost, hires from the candidate pool, preferring better skill/loyalty/traits compatible with the role.
- **Events (`chooseAIEvent`)**: each event choice is scored for the AI's stability, treasury, food, legitimacy, estates and personality; the highest-scoring choice is resolved through `resolveEventChoice`.

## 6. Military AI

- **War management**: gathers active wars. When at war, it evaluates enemy strength and its own; creates a frontline against its main enemy when none exists and selects stance `advance` when clearly stronger (×1.15) and personality is expansionist, opportunistic or ambitious, otherwise `defend`.
- **Recruitment**: when at war (or when treasury allows a standing force boost), recruits from controlled provinces with manpower using the template tied to personality, subject to affordability and army count limits. It does not receive free units.
- **Fleets**: coastal realms maintain fleets at ports when treasury > 190: naval personalities target 2 fleets, others 1 fleet when at war; composition favours more warships for naval realms (3 ships / 2 transports vs 2 ships / 2 transports).
- **Army orders**: at war, idle armies are sent toward enemy provinces through `findArmyPath` on the province graph (respecting borders, access, war and sea transports); in peace they stay home or move to threatened border provinces. Units use the shared military movement and battle rules from `military.js`.
- **Frontlines**: `createFrontline` sets country, opponent and stance; frontlines persist and are cleaned when wars end or a realm collapses.

## 7. Diplomacy, war and peace

- **Treaties (`aiDiplomacy`)**: considers non-aggression pacts, trade agreements, alliances and royal marriages with neighbours based on relations, trust, relative strength and personality (diplomacy weight, trade weight, war weight). Acceptance is evaluated by `evaluateTreaty` with the same rules for player and AI.
- **War declarations**: opportunistic, expansionist and ambitious rulers pick weaker or isolated neighbours when they have a casus belli, enough military strength and no truce; AI war cooldown is 480 days after a war. Defensive pacts and guarantees can pull allies into the war through `declareWar`.
- **AI peace feelers**: in active wars the AI evaluates war score, occupation, war duration and exhaustion:
  - a clearly winning side demands at most one occupied enemy province;
  - a clearly losing side offers one occupied province for peace;
  - if both sides are tired or the war has dragged on without a clear result, white peace is offered/accepted;
  - responses to player peace offers use the same evaluation and `respondPeaceOffer` applies accepted terms.
- **Occupation and collapse**: occupation is tracked by `controller` separate from `owner`. If a realm has no controlled provinces and no field army for 365 days, `processCollapse` calls `collapseCountry`: its remaining owned provinces pass to their controllers, wars end, fleets/frontlines/construction/research/focus are cleared and history records the collapse. This replaced earlier cases where dead realms lingered indefinitely in observer simulations.

## 8. Determinism and safety

- All AI choices use deterministic state RNG/hashes and daily timestamps; there is no `Math.random` in AI code. Running the same seed and commands replays the same decisions.
- AI actions pass through the same helper validators as player commands (recruitment costs, building rules, law/decision requirements, army pathfinding, treaty evaluation). If an action is invalid, it fails without corrupting state.
- AI never runs for the human player's realm (`state.playerId`), except when `observer` is true (then every realm is AI).

## 9. Tests and observed behaviour

`tools/gstest.mjs` covers AI behaviour through:

- 25-year two-country simulation (idle player, AI opponent): date validity, province owner/controller validity, no crashes;
- 12-year observer run: all realms AI-governed;
- 15-year eight-realm observer run: no crash, at least five realms reach ≥ 2 technologies, AI report printed;
- dedicated checks for AI development, AI recruitment, peace offers, AI war/peace resolution, and collapse rules.

Observed 15-year observer outcome (seed 2004, final test run):

| Realm | Techs | Provinces | Treasury | Armies | Population |
|---|---:|---:|---:|---:|---:|
| Iberia | 15 | 10 | 170 | 2 | 516,834 |
| Francia | 15 | 5 | 76 | 1 | 227,793 |
| Britannia | 14 | 10 | 402 | 2 | 423,829 |
| Germania | 11 | 4 | −92 | 1 | 181,433 |
| Italia | 16 | 8 | 5,941 | 3 | 402,709 |
| Byzantium | 15 | 8 | 94 | 2 | 387,131 |
| Scandinavia | 13 | 9 | 221 | 2 | 400,817 |
| Rus | 13 | 10 | 65 | 3 | 383,255 |

All realms survived, researched 11–16 of 24 technologies and borders shifted by 1–2 provinces per realm. Italia's 5,941-gold treasury is a known late-game sink issue (see [GRAND_STRATEGY_BALANCE.md](GRAND_STRATEGY_BALANCE.md)).

## 10. Known AI limits and ideas

- Number of AI think cycles is fixed at every 12 days; major wars can feel slow to react compared with a human issuing orders daily.
- Peace offers are conservative (one province per war); this keeps realms alive and stable, but successful conquerors expand slowly.
- Rich late-game economies need more sinks (grand projects, larger fleets, gifts/subsidies, court splendour) to avoid gold hoarding.
- No dedicated difficulty levels for Grand Strategy AI yet; Classic RTS difficulty/personality AI is separate and unchanged.
- No naval invasion planner equivalent to Classic RTS `ainaval.js`; sea crossings are used for army movement and fleets support them, but the AI does not plan multi-wave amphibious campaigns.
- AI relation memory and treaty grudges are simple numeric relation/trust values, not a full opinion ledger.

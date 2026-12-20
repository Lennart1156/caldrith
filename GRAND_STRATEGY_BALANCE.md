# Caldrith — Grand Strategy Balance Notes

Version 1.3.0 · seed 1066 unless stated · scenario *The Fractured Kingdoms*

## 1. Goals

- A player realm should be able to pay its starting bills with a small surplus or a manageable deficit, never an instant death spiral.
- Buildings should matter without multiplying output without limit over 50+ year campaigns.
- AI realms should develop research and economies at a believable pace and not collapse into permanent war or bankruptcy.
- Wars should end: occupations transfer through peace treaties, long fully occupied dead states collapse, and AI realms observe a post-war cooldown.
- These notes describe observed behaviour, not a mathematically solved equilibrium. A broad Grand Strategy balance matrix across all seeds and countries is still future work.

## 2. Starting position and opening budget (seed 1066)

Each realm in *The Fractured Kingdoms* starts with 260 gold, 8 provinces, one army and one fleet. Because the economy is symmetric in structure, differences come from terrain, resources, government, ruler, laws and traits.

Observed 31-day idle-player runs (player does not act for the first month; AI realms still act):

| Realm | Treasury start | Treasury after 31 days | Net first month |
|---|---:|---:|---:|
| Iberia | 260 | 263 | +3 |
| Francia | 260 | 283 | +23 |
| Britannia | 260 | 273 | +13 |
| Germania | 260 | 249 | −11 |
| Italia | 260 | 283 | +23 |
| Byzantium | 260 | 280 | +20 |
| Scandinavia | 260 | 258 | −2 |
| Rus | 260 | 262 | +2 |

Detailed March 1066 monthly reports:

| Realm | Tax | Trade | Total income | Total expenses | Balance |
|---|---:|---:|---:|---:|---:|
| Iberia | 56.50 | 11.48 | 67.98 | 65.87 | +2.12 |
| Francia | 75.49 | 13.83 | 89.32 | 66.78 | +22.54 |
| Italia | 73.21 | 15.04 (+3.54 agreements) | 91.79 | 69.51 | +22.28 |
| Germania | 45.99 | 8.68 | 54.67 | 66.09 | −11.42 |

Expense structure (Iberia example): army 24.0, fleet 12.0, administration ~15.4, court 7.0, building upkeep ~7.5, research 0, interest 0. Francia/Italia have higher income from better terrain/government/laws; Germania's feudal, martial profile starts tighter.

### Rebalancing applied in this pass

- Province tax factor raised from 0.85 to **0.94** of economic output in `provinceOutput` (`state.js`).
- Administration upkeep lowered from 2.0 to **1.8** gold per controlled province (`economy.js`).
- Building upkeep lowered from 0.45 to **0.35** gold per building level (`economy.js`).
- Building effect values in `data_world.js` were reduced to percentage/local-modifier scale (for example Farmsteads +0.18 agriculture and +0.03 food mult per level; Dirt Roads +0.7 infrastructure and +2.1 supply capacity; Market Town +0.16 economy and +0.015 tax/trade mult; Workshops +0.12 economy and +0.025 production; Mines +0.1 economy and +0.03 production; Harbour +0.12 economy, +0.02 trade, +0.03 naval capacity, +2.8 supply; Fortifications +0.5 fortification, +0.04 defence; Grammar School +0.36 education, +0.015 research; Church +2 stability, +0.006 research; Town Hall +0.1 economy, +0.015 tax, +0.02 admin; Warehouses +3.2 supply, +0.008 trade; University +0.7 education, +0.025 research, +0.015 admin, max level 1).
- Construction effects are applied as raw local values, while `effectiveModifiers` aggregates local building modifiers and `provinceOutput` caps them (production +35 %, trade +30 %, local tax +25 %) so long campaigns cannot compound without bound.
- Research durations: era 1 technologies 320 days, era 2 technologies 540 days (costs 120–270 gold).
- Bankruptcy: treasury below **−800** triggers default (debt cleared, −12 stability, −8 prestige) instead of an unrecoverable debt spiral.
- AI development: realms with treasury ≥ 230 invest surplus gold and stone in provincial development (up to development 10), instead of hoarding gold indefinitely.

## 3. Military, war and peace balance

- Army upkeep is 4 gold per regiment strength × template upkeep multiplier (Mercenary Company ×1.5); fleets cost 3 gold per warship + 2 per transport. A starting army and fleet cost 24 + 12 = 36 gold/month, over half of an average opening expense bill.
- Peace logic (`diplomacy.js`):
  - winning side demands at most **one occupied province**;
  - losing side surrenders **one occupied province** when the war is clearly lost;
  - tired sides (low stability, high exhaustion) and long stalemates accept **white peace**;
  - an AI realm that has no controlled provinces and no field army for **365 days** collapses and its land passes to its controllers;
  - AI war cooldown after a war: **480 days**.
- Occupation is separate from ownership; provinces change owner only via a peace treaty or collapse.
- The rewritten peace block removed the earlier behaviour where wars dragged on indefinitely or AI realms collapsed in observer sandboxes.

## 4. Observed long simulations (`tools/gstest.mjs`)

Final run of the headless suite (Node, this machine, this development pass):

| Simulation | Simulated span | Observed wall time | Result |
|---|---:|---:|---|
| Two-country, idle player | 25 years (9,125+ days) | 25,155 ms | valid date, every province has valid owner/controller, treasury/economy sane |
| Observer, four-country scenario | 12 years | 10,551 ms | advances, all realms AI-governed |
| Observer, all eight realms | 15 years from 1066 | 13,015 ms | no crash; ≥ 5 realms reach at least 2 technologies |

15-year eight-realm observer report (seed 2004, final check run):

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

Reading these numbers:

- All eight realms remained alive, kept valid owners/controllers and reached 11–16 technologies over 15 years, so research is neither stalled nor instantly exhausted (24 total technologies exist).
- Borders moved (4–10 provinces per realm from 8 at start), showing that AI wars and peace transfers happen without erasing realms.
- **Italia finishing with 5,941 gold** is an outlier: the economic profile plus terrain/trade compounds surplus after building and development needs are met. It is not a crash risk, but a future pass should add more late-game sinks for rich AI realms (grand projects, gifts, larger fleets) or a soft wealth cap.
- Germania ending at −92 gold shows the opposite side of the feudal/martial opening: it survives but has little fiscal slack. Players choosing Germania should expect a tighter opening.
- The 25-year two-country and 12-year observer runs are stability/performance tests rather than balanced contest benchmarks.

Performance note: 25 years of a two-country simulation in roughly 25 seconds works out to about **2.8 ms per simulated day** in Node on the test machine. Browser simulation speed depends on the frame loop and daily work, not on rendering FPS.

## 5. Diplomacy and AI acceptance observations

- Diplomatic offers are accepted in tests at high relations/trust (non-aggression pact, trade agreement, alliance), and trade agreements create visible trade routes and income.
- Peace tests confirm invalid demands (provinces not controlled by the proposer) are rejected, a valid deal transfers exactly the occupied province, creates a truce and restores relations, and history records the peace.
- `collapseCountry` and `processCollapse` are covered by the test suite through the fully-occupied/no-army rule.
- AI war declarations and peace feelers were exercised in the 12-year and 15-year observer runs (provinces changed hands, no realm crashed).

## 6. Known balance limits and next steps

1. No full multi-seed, all-country balance matrix for Grand Strategy yet; the numbers above are from one seed plus the dedicated unit scenarios in `gstest.mjs`.
2. Late-game AI gold accumulation (Italia) needs additional sinks or diminishing returns.
3. Germania's opening deficit should be watched; it may be intended flavour, but a small terrain/trait adjustment is an option if player feedback says it feels unfair.
4. `GS_VICTORIES` text and `checkVictory` thresholds should be aligned (for example territorial dominance says half the provinces while the code currently awards at 24 controlled provinces; economic supremacy says 2000 gold while the code uses 1600 gold and income ≥ 180).
5. Classic RTS balance is separate and unchanged; its 57-match study lives in `BALANCE_REPORT.md`.
6. The opening budget snapshot in §2 was measured with an idle player for 31–60 days and should be re-measured if starting buildings, laws, upkeep or tax factors change again.

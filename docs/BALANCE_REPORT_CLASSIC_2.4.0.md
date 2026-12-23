# Caldrith — Civilization Balance Report

Generated from 57 deterministic AI-vs-AI matches.
Run date: 2026-12-23.

## Method

- Match caps are set per scenario in `BALANCE_TEST` (15–40 simulated minutes). A match that reaches its cap without a winner counts as a timeout/draw and is excluded from win rates; its economy, age, territory and technology data are still collected. Victory rules: conquest, wonder, relic.
- Every match uses a fixed seed and the same 30 Hz simulation as the game. Each scenario runs all eight civilizations once per repeat, with side swaps across pairings; repeated matches use different map seeds. Core scenarios repeat every pairing, while the most expensive variants run one repeat each.
- The matrix covers 10 scenarios across map types (Plains, Desert, Islands, Forest, Mountains, Archipelago, Continental, Europe — Nations), map sizes (64, 88, 112, 144), all five AI personalities, all four difficulties, and all four starting-resource levels.
- Win rate is wins divided by decisive matches (wins plus losses). Timeouts are draws and are listed separately, so a slow stalemate cannot make every civilization look weak. Age-progression averages use only matches that start in Age I.
- Late-game check: continental_large_aggressive_rich starts in Age IV with rich resources and is excluded from age-progression averages; its wins and economy data stay in the totals.
- AI note: the computer players spend most Town Center time on villagers, rarely hold 300 stone for a Castle, and do not reach every late technology. Low unique-unit production or unique-tech research is therefore an AI-access signal as well as a balance signal; the report separates static comparisons from observed usage.
- Statistics come from the simulation itself. "Spent" counts resources paid for units, buildings, technologies and ages (refunds subtract); "Territory" is controlled land tiles using the same building-influence rule as the map overlay (or kingdom land on Europe — Nations); "Military strength" is the military power score at the end, and peak strength/territory are sampled during the match.
- Unique units are only counted when trained (not starting units). Military units exclude villagers, scouts, traders, fishing boats and transports.

## Civilization summary

| Civilization | Archetype | Games | Wins | Decisive | Win rate (decisive) | Timeouts | Avg duration | Age II | Age III | Age IV | Gathered | Spent | Villagers | Military | Buildings | Techs | Mil. lost | Mil. strength | Trade | Territory |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Kaldmark | Military | 15 | 7 | 10 | 70% | 5 | 1229s | 671s | 1115s | 1303s | 9273 | 9603 | 22.5 | 29.8 | 34.6 | 6.2 | 16.2 | 163.2 | 0 | 587 |
| Valdoria | Agricultural | 15 | 6 | 9 | 67% | 6 | 1381s | 720s | 1254s | 1388s | 11290 | 11680 | 22.8 | 43.9 | 36.3 | 6.6 | 27.7 | 191.6 | 14 | 568 |
| Edenmoor | Balanced | 15 | 6 | 10 | 60% | 5 | 1276s | 674s | 1044s | 1411s | 10408 | 10985 | 22.3 | 26.7 | 36.1 | 6.9 | 16.6 | 117.2 | 26 | 710 |
| Ravengard | Cavalry | 15 | 5 | 9 | 56% | 6 | 1322s | 820s | 1092s | 1248s | 9635 | 10070 | 22.3 | 35.5 | 33.9 | 5.1 | 23.5 | 138.0 | 16 | 650 |
| Aurelia | Trading | 15 | 6 | 12 | 50% | 3 | 1300s | 801s | 1117s | 1759s | 8964 | 9328 | 24.8 | 29.3 | 31.7 | 6.3 | 22.8 | 81.5 | 0 | 485 |
| Luminar | Technological | 15 | 5 | 10 | 50% | 5 | 1356s | 751s | 1135s | 1565s | 9566 | 9925 | 20.8 | 30.3 | 33.2 | 5.3 | 19.4 | 134.9 | 18 | 568 |
| Grimhold | Defensive | 15 | 4 | 12 | 33% | 3 | 1128s | 750s | 1062s | 1271s | 7093 | 7486 | 24.8 | 17.5 | 29.0 | 4.3 | 13.1 | 62.8 | 0 | 407 |
| Thalassara | Naval | 15 | 2 | 10 | 20% | 5 | 1412s | 727s | 974s | 1209s | 9600 | 9935 | 26.1 | 32.5 | 31.2 | 5.9 | 25.9 | 67.0 | 0 | 397 |

Age columns show the average simulated time when the civilization finished advancing into that age (only Age I starts that reached the age are averaged). The table is sorted by decisive win rate.

## Balance findings

### Win rates

- **Consistently high win rate** (≥ 65% with at least 8 decisive games): Kaldmark (70%, 7/10 decisive), Valdoria (67%, 6/9 decisive).
- **Consistently low win rate** (≤ 35% with at least 8 decisive games): Grimhold (33%, 4/12 decisive), Thalassara (20%, 2/10 decisive).
- Win-rate spread from first to last: 50%. A single match never decides a change; the thresholds and repeat counts are set in `BALANCE_TEST` in `src/config.js`.

### Victory types

| Outcome | Matches |
|---|---:|
| Conquest | 36 |
| Wonder | 0 |
| Relic | 5 |
| Timeout (no winner) | 16 |

Counts cover every match in the matrix. Timeouts reached the match time cap without a winner.

### Scenario coverage

| Scenario | Map | Size | Start | Games | Avg duration | Timeouts | Winner distribution |
|---|---|---:|---|---:|---:|---:|---|
| plains_balanced_standard | Plains | 64 | Age I | 8 | 1737s | 1 | Luminar 1, Ravengard 2, Grimhold 1, Valdoria 1, Kaldmark 1, Aurelia 1 |
| desert_aggressive_low | Desert | 64 | Age I | 8 | 1364s | 0 | Valdoria 1, Edenmoor 2, Aurelia 1, Grimhold 1, Kaldmark 1, Luminar 1, Ravengard 1 |
| islands_expansionist_easy | Islands | 64 | Age I | 8 | 1792s | 2 | Kaldmark 2, Edenmoor 2, Ravengard 1, Valdoria 1 |
| forest_balanced_standard | Forest | 64 | Age I | 8 | 1472s | 1 | Valdoria 2, Thalassara 1, Luminar 1, Grimhold 1, Kaldmark 1, Edenmoor 1 |
| mountains_defensive_expert | Mountains | 88 | Age I | 4 | 1200s | 4 | none |
| archipelago_balanced_rich | Archipelago | 64 | Age I | 4 | 919s | 0 | Luminar 1, Edenmoor 1, Kaldmark 1, Aurelia 1 |
| continental_large_aggressive_rich | Continental | 112 | Age IV | 8 | 830s | 0 | Valdoria 1, Luminar 1, Aurelia 2, Thalassara 1, Ravengard 1, Grimhold 1, Kaldmark 1 |
| plains_economic_high | Plains | 64 | Age I | 4 | 1201s | 3 | Aurelia 1 |
| continental_huge_balanced | Continental | 144 | Age I | 4 | 900s | 4 | none |
| europe_nations_eight_realms | Europe — Nations | 88 | Age I | 1 | 900s | 1 | none |

### Unique units

| Civilization | Unique unit | Ref. unit | Cost | HP | Atk | Range | Armor M/R | Bonuses | Value/cost vs ref | Produced | Games with UU | Win rate with UU | Flags |
|---|---|---|---:|---:|---:|---:|---|---|---:|---:|---:|---:|---|
| Valdoria | Harvester Warden | Heavy Infantry | 110 | 140 | 12 | 0 | 2/2 | 4 | 1.14× | 0 | 0 (0.00/game) | — | underused |
| Kaldmark | Ironbreaker | Elite Infantry | 140 | 215 | 21 | 0 | 4/2 | 2.9 | 1.19× | 0 | 0 (0.00/game) | — | underused |
| Thalassara | Tide Reaver | Warship | 260 | 430 | 19 | 185 | 1/4 | 2 | 1.11× | 0 | 0 (0.00/game) | — | underused |
| Aurelia | Gilded Lancer | Heavy Cavalry | 165 | 190 | 16 | 0 | 2/2 | 6 | 1.07× | 0 | 0 (0.00/game) | — | underused |
| Grimhold | Bulwark Sentinel | Heavy Infantry | 110 | 195 | 10 | 0 | 5/4 | 2.5 | 1.15× | 0 | 0 (0.00/game) | — | underused |
| Ravengard | Storm Rider | Heavy Cavalry | 150 | 170 | 13 | 0 | 2/2 | 6 | 1.06× | 0 | 0 (0.00/game) | — | underused |
| Luminar | Prism Marksman | Elite Archer | 130 | 85 | 16 | 230 | 1/2 | 1.7 | 1.05× | 0 | 0 (0.00/game) | — | underused |
| Edenmoor | Verdant Champion | Elite Infantry | 135 | 200 | 17 | 0 | 3/3 | 3.2 | 1.11× | 0 | 0 (0.00/game) | — | underused |

"Value/cost vs ref" is a static score (effective health, damage per second, range, speed and bonuses divided by total resource cost) compared with the standard unit of the same class and closest age. It is a prompt for review, not a verdict by itself.

- **Overpowered unique-unit candidates:** none. No unique unit reached the review threshold (value/cost ≥ 1.30× reference, or ≥ 65% wins with the unit over at least 3 games).
- **Underpowered unique-unit candidates:** none. No unique unit fell below the review threshold (value/cost ≤ 0.78× reference, or clearly lower win rate with the unit over at least 3 games).
- **Underused unique units:** Valdoria — Harvester Warden (0 trained, 0.00/game), Kaldmark — Ironbreaker (0 trained, 0.00/game), Thalassara — Tide Reaver (0 trained, 0.00/game), Aurelia — Gilded Lancer (0 trained, 0.00/game), Grimhold — Bulwark Sentinel (0 trained, 0.00/game), Ravengard — Storm Rider (0 trained, 0.00/game), Luminar — Prism Marksman (0 trained, 0.00/game), Edenmoor — Verdant Champion (0 trained, 0.00/game). The AI trained no unique unit in this run because it rarely holds 300 stone for a Castle; static value/cost ratios, not the zero production column, decide whether the unit itself is weak.

### Economic bonuses

| Civilization | Bonus summary | Avg gathered | vs field | Avg spent | Avg trade income | Win rate (decisive) |
|---|---|---:|---:|---:|---:|---:|
| Valdoria | food gather ×1.12; farm ×1.15; mill cost ×0.8; farm cost ×0.85 | 11290 | 119% | 11680 | 14 | 67% |
| Kaldmark | — | 9273 | 98% | 9603 | 0 | 70% |
| Thalassara | food gather ×1.12; dock cost ×0.65 | 9600 | 101% | 9935 | 0 | 20% |
| Aurelia | trade profit ×1.35; market cost ×0.85 | 8964 | 95% | 9328 | 0 | 50% |
| Grimhold | — | 7093 | 75% | 7486 | 0 | 33% |
| Ravengard | — | 9635 | 102% | 10070 | 16 | 56% |
| Luminar | research ×1.25 | 9566 | 101% | 9925 | 18 | 50% |
| Edenmoor | food gather ×1.05; wood gather ×1.05; gold gather ×1.05; stone gather ×1.05; start bonus food+50, wood+50, gold+25, stone+25; research ×1.05 | 10408 | 110% | 10985 | 26 | 60% |

- **Excessive economic bonus candidates** (gathered ≥ 12% above the field average with ≥ 50% decisive wins, or trade income ≥ 1.5× the field average and at least 50 gold per match, also with ≥ 50% decisive wins): Valdoria (119% of field gathering, 67% decisive win rate).
- Highest average gathering: Valdoria (11290 resources per match). Highest average trade income: Edenmoor (26 gold per match; field average 9).
- Economic bonuses are judged together with win rate, gathered total and spending. Raw gathering alone is not a reason to nerf a civilization: a bonus can be strong without making the civilization dominant.

### Civilization-specific technologies

| Civilization | Unique tech | Age | Cost | Time | Effects | Review | Researched in | Win rate (decisive) |
|---|---|---:|---:|---:|---|---|---:|---:|
| Valdoria | Abundant Harvest | 3 | 400 | 35s | {"gather":{"food":1.15},"farmRate":1.25} | Broad | 0% (0) | 67% |
| Kaldmark | War Forge | 4 | 500 | 40s | {"unitAtk":{"infantry":1.15},"trainSpeed":1.15} | Broad | 7% (1) | 70% |
| Thalassara | Deep Sea Masters | 3 | 350 | 35s | {"unitAtk":{"naval":1.25},"gather":{"food":1.1}} | Naval attack bonus; map-dependent | 20% (3) | 20% |
| Aurelia | Golden Ledger | 3 | 400 | 35s | {"tradeProfit":1.4,"researchSpeed":1.1} | Trade-dependent | 27% (4) | 50% |
| Grimhold | Stone Bulwark | 3 | 450 | 35s | {"buildingHp":1.2,"towerDmg":1.25} | Defensive bonus; map/strategy-dependent | 0% (0) | 33% |
| Ravengard | Raven Banner | 4 | 500 | 40s | {"unitAtk":{"cavalry":1.2},"unitSpeed":{"cavalry":1.1}} | Broad | 7% (1) | 56% |
| Luminar | Astral Codex | 3 | 450 | 35s | {"researchSpeed":1.3,"unitRange":{"archer":1.1}} | Broad | 20% (3) | 50% |
| Edenmoor | United Provinces | 4 | 500 | 40s | {"carry":1.2,"unitHp":{"infantry":1.1,"cavalry":1.1,"archer":1.1}} | Broad | 0% (0) | 60% |

- **Rarely researched in this run** (under 40% of games): Valdoria — Abundant Harvest (0%), Kaldmark — War Forge (7%), Thalassara — Deep Sea Masters (20%), Aurelia — Golden Ledger (27%), Grimhold — Stone Bulwark (0%), Ravengard — Raven Banner (7%), Luminar — Astral Codex (20%), Edenmoor — United Provinces (0%). Low research counts also reflect Town Center villager queues and how few matches reach Age III/IV; they are not proof that every listed technology is weak.
- **Weak unique-tech candidates from static review:** Thalassara — Deep Sea Masters (naval attack bonus; map-dependent); Aurelia — Golden Ledger (trade-dependent); Grimhold — Stone Bulwark (defensive bonus; map/strategy-dependent). Narrow or trade-dependent bonuses are weaker in matches that do not use that plan; they are candidates for review, not automatic nerfs.

### Age progression

| Civilization | Age II reached | Avg Age II | Age III reached | Avg Age III | Age IV reached | Avg Age IV | Avg final age |
|---|---:|---:|---:|---:|---:|---:|---:|
| Kaldmark | 85% | 671s | 54% | 1115s | 15% | 1303s | 2.54 |
| Valdoria | 77% | 720s | 62% | 1254s | 46% | 1388s | 2.85 |
| Edenmoor | 77% | 674s | 62% | 1044s | 38% | 1411s | 2.77 |
| Ravengard | 69% | 820s | 38% | 1092s | 23% | 1248s | 2.31 |
| Aurelia | 62% | 801s | 31% | 1117s | 8% | 1759s | 2.00 |
| Luminar | 62% | 751s | 46% | 1135s | 31% | 1565s | 2.38 |
| Grimhold | 85% | 750s | 8% | 1062s | 8% | 1271s | 2.00 |
| Thalassara | 69% | 727s | 38% | 974s | 15% | 1209s | 2.23 |

- Valdoria: Age III later than the field average (1254s vs 1099s).
- Thalassara: Age IV earlier than the field average (1209s vs 1394s).
- Aurelia: Age IV later than the field average (1759s vs 1394s).
- Luminar: Age IV later than the field average (1565s vs 1394s).

## Balance changes from earlier passes

The entries below record balance changes from earlier passes (1.4.0–2.0.0) and the review against this run. No balance value was changed for this report; the findings above are the evidence base for a later, repeated change.

- **Aurelia — Market cost discount 25% → 15% (buildingCost.market 0.75 → 0.85) and removal of the hidden +5% research bonus (researchSpeed 1.05 removed).** Applied before the start-bonus fix to trim a high win rate; that earlier 82% evidence is superseded. In the 2.4.0 57-match run Aurelia has 6/12 decisive wins (50%), gathers 95% of the field average and is not flagged high; trade profit stays 1.35 and the market discount stays at 15% off. Keep the trading identity; no further cut until more repeats confirm.
- **Kaldmark — No value change kept: infantry attack stays ×1.10, infantry cost ×0.80 and training speed ×1.05 (the earlier trial trim to 1.08 was reverted).** 2.4.0 run: 7/10 decisive wins (70%), gathered 98% of the field average. This is the highest decisive win rate and Kaldmark is flagged high. The sample is only 10 decisive matches, so keep the cheap, fast infantry identity and review the cost discount only if more repeats stay above the threshold.
- **Valdoria — No value change kept: food gathering stays ×1.12, farm output ×1.15, mill cost ×0.80 and farm cost ×0.85 (earlier trial buffs were reverted).** With bonuses active from match start, Valdoria has 6/9 decisive wins (67%) in the 2.4.0 run and gathers 119% of the field average (high win rate and excessive-economy flags). The earlier low 13% result came from runs before the Game constructor applied civilization bonuses. Keep the farming identity and review the food/farm bonus if more repeats stay high.
- **Thalassara — Food gathering 5% → 12% (gather.food 1.05 → 1.12), dock cost 30% → 35% off (buildingCost.dock 0.70 → 0.65) and Deep Sea Masters cost 400 → 350 resources (food 200, gold 150).** Applied earlier; the 2.4.0 run still flags Thalassara low at 2/10 decisive wins (20%) with 5 timeouts and 101% of field gathering. Its dock and naval bonuses do little on most land maps. The buffs stay for now; a follow-up issue tracks a further look at land-map economy or Deep Sea Masters value, not removal of the naval identity.
- **Luminar — Research speed 30% → 25% (researchSpeed 1.30 → 1.25).** 2.4.0 run: 5/10 decisive wins (50%), gathers 101% of the field average and has no excessive-economy flag, so the earlier research trim stays. Luminar reaches Age IV later than the field average (1565s vs 1394s) and researches Astral Codex in 20% (2) of games; follow-up: review late-game research access rather than cut research further.
- **Edenmoor — United Provinces cost 600 → 500 resources (food 250, wood 250).** 2.4.0 run: 6/10 decisive wins (60%), gathers 110% of the field average (below the excessive-economy threshold), and United Provinces is still researched in 0/15 games. The start bonus (+50 food, +50 wood, +25 gold, +25 stone) and 5% gathering are active from the first second. Keep the balanced identity; the next step is to review the start bonus with more repeats and improve Age IV technology access, not to change values from this single run.
- **Grimhold — No value change in 2.4.0 (defensive identity and Stone Bulwark unchanged).** 2.4.0 run: 4/12 decisive wins (33%), gathers 75% of the field average and researches Stone Bulwark in 0% of games; flagged low. A follow-up issue tracks a review of Grimhold’s economy and Stone Bulwark access on open maps before any change to defensive bonuses.

All balance values remain in `src/config.js` (`CIVS`, `UNITS`, `TECHS`, `BALANCE`). The scenarios, repeat count and review thresholds are in `BALANCE_TEST` in the same file.

Determinism check: PASS — match plains_balanced_standard_r0_m0 was run twice and produced identical result and statistics.


## Run record

- Command: `node tools/balance.mjs --workers=2 --out=docs/BALANCE_REPORT_CLASSIC_2.4.0.md --verify`
- Workers: 2 (CPU: 2-core Linux cloud VM)
- Runtime: 57/57 matches completed in 280.8 s; `--verify` determinism check PASS (`plains_balanced_standard_r0_m0` run twice, identical result and statistics)
- Run date: 2026-12-23; code version: 2.4.0; Node.js v24.22.1
- Comparison base: the previous committed report (run date 2026-12-21, version 2.0.0, root `BALANCE_REPORT.md` before this release). That report has no victory-type table and no per-match outcome list, so the 2.4.0 victory-type table is the first archived outcome breakdown. Win rates and average match durations are compared directly; per-civilization timeout counts (sum of the timeout column: 40 in 2.0.0, 38 in 2.4.0) are the available timeout comparison.

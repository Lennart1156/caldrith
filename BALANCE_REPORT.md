# Caldrith — Civilization Balance Report

Generated from 71 deterministic AI-vs-AI matches.
Run date: 2026-12-28.

## Method

- Match caps are set per scenario in `BALANCE_TEST` (15–40 simulated minutes). A match that reaches its cap without a winner counts as a timeout/draw and is excluded from win rates; its economy, age, territory and technology data are still collected. Victory rules: conquest, wonder, relic.
- Every match uses a fixed seed and the same 30 Hz simulation as the game. Each scenario runs all eight civilizations once per repeat, with side swaps across pairings; repeated matches use different map seeds. Core scenarios repeat every pairing, while the most expensive variants run one repeat each.
- The matrix covers 10 scenarios across map types (Plains, Desert, Islands, Forest, Mountains, Archipelago, Continental, Europe — Nations), map sizes (64, 88, 112, 144), all five AI personalities, all four difficulties, and all four starting-resource levels.
- Win rate is wins divided by decisive matches (wins plus losses). Timeouts are draws and are listed separately, so a slow stalemate cannot make every civilization look weak. Age-progression averages use only matches that start in Age I.
- Late-game check: continental_large_aggressive_rich starts in Age IV with rich resources and is excluded from age-progression averages; its wins and economy data stay in the totals.
- AI note: the computer players spend most Town Center time on villagers and do not reach every late technology. Since 3.5.0 they save wood and stone for a Castle once they have 14 villagers, place it with a wider search radius (18 tiles), train their realm's Castle unique unit, and Thalassara adds Tide Reavers to its fleet. Low unique-unit production or unique-tech research is still an AI-access signal as well as a balance signal; the report separates static comparisons from observed usage.
- Statistics come from the simulation itself. "Spent" counts resources paid for units, buildings, technologies and ages (refunds subtract); "Territory" is controlled land tiles using the same building-influence rule as the map overlay (or kingdom land on Europe — Nations); "Military strength" is the military power score at the end, and peak strength/territory are sampled during the match.
- Unique units are only counted when trained (not starting units). Military units exclude villagers, scouts, traders, fishing boats and transports.

## Civilization summary

| Civilization | Archetype | Games | Wins | Decisive | Win rate (decisive) | Timeouts | Avg duration | Age II | Age III | Age IV | Gathered | Spent | Villagers | Military | Buildings | Techs | Mil. lost | Mil. strength | Trade | Territory |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Luminar | Technological | 15 | 7 | 9 | 78% | 6 | 1306s | 728s | 963s | 1230s | 9722 | 10078 | 21.3 | 34.6 | 36.3 | 4.7 | 21.5 | 149.7 | 140 | 726 |
| Kaldmark | Military | 15 | 8 | 11 | 73% | 4 | 1066s | 684s | 1150s | — | 7362 | 7525 | 18.8 | 25.5 | 27.9 | 3.7 | 16.3 | 124.4 | 0 | 535 |
| Valdoria | Agricultural | 15 | 6 | 9 | 67% | 6 | 1285s | 720s | 1097s | 1448s | 9446 | 9508 | 20.6 | 24.8 | 32.3 | 5.5 | 13.5 | 129.6 | 0 | 483 |
| Edenmoor | Balanced | 15 | 5 | 8 | 63% | 7 | 1408s | 651s | 968s | 1404s | 11507 | 11962 | 22.0 | 39.1 | 37.9 | 5.6 | 26.0 | 149.6 | 0 | 795 |
| Aurelia | Trading | 15 | 4 | 9 | 44% | 6 | 1440s | 837s | 1223s | 1845s | 10357 | 10462 | 24.1 | 31.9 | 34.7 | 6.7 | 24.3 | 107.8 | 0 | 613 |
| Brammoor | Siege | 14 | 4 | 9 | 44% | 5 | 1327s | 764s | 932s | 1312s | 9376 | 9690 | 22.7 | 29.6 | 32.7 | 4.9 | 17.2 | 149.9 | 0 | 540 |
| Grimhold | Defensive | 15 | 4 | 9 | 44% | 6 | 1313s | 734s | 1291s | 1956s | 9232 | 9478 | 22.6 | 29.3 | 30.6 | 5.6 | 21.3 | 103.8 | 0 | 467 |
| Ravengard | Cavalry | 15 | 3 | 9 | 33% | 6 | 1376s | 754s | 1120s | 1393s | 8985 | 9348 | 25.8 | 27.0 | 31.7 | 4.8 | 19.9 | 85.9 | 0 | 534 |
| Thalassara | Naval | 15 | 3 | 10 | 30% | 5 | 1248s | 728s | 906s | 1298s | 8498 | 8937 | 21.8 | 21.1 | 28.6 | 4.8 | 13.8 | 90.3 | 0 | 416 |
| Sylvanor | Woodland | 14 | 1 | 7 | 14% | 7 | 1431s | 830s | 932s | 1191s | 10750 | 11167 | 26.3 | 36.1 | 37.1 | 5.8 | 27.4 | 101.1 | 0 | 530 |

Age columns show the average simulated time when the civilization finished advancing into that age (only Age I starts that reached the age are averaged). The table is sorted by decisive win rate.

## Balance findings

### Win rates

- **Consistently high win rate** (≥ 65% with at least 8 decisive games): Luminar (78%, 7/9 decisive), Kaldmark (73%, 8/11 decisive), Valdoria (67%, 6/9 decisive).
- **Consistently low win rate** (≤ 35% with at least 8 decisive games): Ravengard (33%, 3/9 decisive), Thalassara (30%, 3/10 decisive).
- Win-rate spread from first to last: 63%. A single match never decides a change; the thresholds and repeat counts are set in `BALANCE_TEST` in `src/config.js`.

### Victory types

| Outcome | Matches |
|---|---:|
| Conquest | 42 |
| Wonder | 0 |
| Relic | 3 |
| Timeout (no winner) | 26 |

Counts cover every match in the matrix. Timeouts reached the match time cap without a winner.

### Scenario coverage

| Scenario | Map | Size | Start | Games | Avg duration | Timeouts | Winner distribution |
|---|---|---:|---|---:|---:|---:|---|
| plains_balanced_standard | Plains | 64 | Age I | 10 | 1743s | 2 | Brammoor 1, Edenmoor 2, Luminar 1, Valdoria 1, Kaldmark 1, Aurelia 1, Ravengard 1 |
| desert_aggressive_low | Desert | 64 | Age I | 10 | 1417s | 0 | Valdoria 1, Thalassara 2, Aurelia 2, Grimhold 1, Luminar 2, Kaldmark 1, Edenmoor 1 |
| islands_expansionist_easy | Islands | 64 | Age I | 10 | 1699s | 2 | Valdoria 2, Kaldmark 2, Grimhold 1, Brammoor 1, Ravengard 1, Luminar 1 |
| forest_balanced_standard | Forest | 64 | Age I | 10 | 1604s | 6 | Valdoria 1, Luminar 1, Grimhold 1, Kaldmark 1 |
| mountains_defensive_expert | Mountains | 88 | Age I | 5 | 1200s | 5 | none |
| archipelago_balanced_rich | Archipelago | 64 | Age I | 5 | 882s | 1 | Luminar 1, Edenmoor 1, Brammoor 1, Kaldmark 1 |
| continental_large_aggressive_rich | Continental | 112 | Age IV | 10 | 821s | 0 | Valdoria 1, Luminar 1, Edenmoor 1, Thalassara 1, Sylvanor 1, Ravengard 1, Grimhold 1, Aurelia 1, Brammoor 1, Kaldmark 1 |
| plains_economic_high | Plains | 64 | Age I | 5 | 1254s | 4 | Kaldmark 1 |
| continental_huge_balanced | Continental | 144 | Age I | 5 | 900s | 5 | none |
| europe_nations_eight_realms | Europe — Nations | 88 | Age I | 1 | 900s | 1 | none |

### Unique units

| Civilization | Unique unit | Ref. unit | Cost | HP | Atk | Range | Armor M/R | Bonuses | Value/cost vs ref | Produced | Games with UU | Win rate with UU | Flags |
|---|---|---|---:|---:|---:|---:|---|---|---:|---:|---:|---:|---|
| Valdoria | Harvester Warden | Heavy Infantry | 110 | 140 | 12 | 0 | 2/2 | 4 | 1.14× | 23 | 4 (1.53/game) | 75% | — |
| Kaldmark | Ironbreaker | Elite Infantry | 140 | 215 | 21 | 0 | 4/2 | 2.9 | 1.19× | 14 | 1 (0.93/game) | 100% | — |
| Thalassara | Tide Reaver | Warship | 260 | 430 | 19 | 185 | 1/4 | 2 | 1.11× | 2 | 2 (0.13/game) | 0% | underused |
| Aurelia | Gilded Lancer | Heavy Cavalry | 165 | 190 | 16 | 0 | 2/2 | 6 | 1.07× | 3 | 2 (0.20/game) | 50% | underused |
| Grimhold | Bulwark Sentinel | Heavy Infantry | 110 | 195 | 10 | 0 | 5/4 | 2.5 | 1.15× | 8 | 2 (0.53/game) | 50% | — |
| Ravengard | Storm Rider | Heavy Cavalry | 150 | 170 | 13 | 0 | 2/2 | 6 | 1.06× | 12 | 2 (0.80/game) | 100% | — |
| Luminar | Prism Marksman | Elite Archer | 130 | 85 | 16 | 230 | 1/2 | 1.7 | 1.05× | 4 | 2 (0.27/game) | 100% | underused |
| Edenmoor | Verdant Champion | Elite Infantry | 135 | 200 | 17 | 0 | 3/3 | 3.2 | 1.11× | 23 | 4 (1.53/game) | 75% | — |
| Brammoor | Brammoor Colossus | — | 360 | 420 | 30 | 260 | 3/8 | — | 1.00× | 1 | 1 (0.07/game) | 0% | underused |
| Sylvanor | Thornwood Stalker | Elite Archer | 125 | 90 | 15 | 235 | 1/2 | 1.7 | 1.08× | 8 | 3 (0.57/game) | 33% | — |

"Value/cost vs ref" is a static score (effective health, damage per second, range, speed and bonuses divided by total resource cost) compared with the standard unit of the same class and closest age. It is a prompt for review, not a verdict by itself.

- **Overpowered unique-unit candidates:** none. No unique unit reached the review threshold (value/cost ≥ 1.30× reference, or ≥ 65% wins with the unit over at least 3 games).
- **Underpowered unique-unit candidates:** none. No unique unit fell below the review threshold (value/cost ≤ 0.78× reference, or clearly lower win rate with the unit over at least 3 games).
- **Underused unique units:** Thalassara — Tide Reaver (2 trained, 0.13/game), Aurelia — Gilded Lancer (3 trained, 0.20/game), Luminar — Prism Marksman (4 trained, 0.27/game), Brammoor — Brammoor Colossus (1 trained, 0.07/game). Low use can still come from Castle timing, resources or army space, not only from unit strength.

### Economic bonuses

| Civilization | Bonus summary | Avg gathered | vs field | Avg spent | Avg trade income | Win rate (decisive) |
|---|---|---:|---:|---:|---:|---:|
| Valdoria | food gather ×1.12; farm ×1.15; mill cost ×0.8; farm cost ×0.85 | 9446 | 99% | 9508 | 0 | 67% |
| Kaldmark | — | 7362 | 77% | 7525 | 0 | 73% |
| Thalassara | food gather ×1.12; dock cost ×0.65 | 8498 | 89% | 8937 | 0 | 30% |
| Aurelia | trade profit ×1.35; market cost ×0.85 | 10357 | 109% | 10462 | 0 | 44% |
| Grimhold | — | 9232 | 97% | 9478 | 0 | 44% |
| Ravengard | — | 8985 | 94% | 9348 | 0 | 33% |
| Luminar | research ×1.25 | 9722 | 102% | 10078 | 140 | 78% |
| Edenmoor | food gather ×1.05; wood gather ×1.05; gold gather ×1.05; stone gather ×1.05; start bonus food+50, wood+50, gold+25, stone+25; research ×1.05 | 11507 | 121% | 11962 | 0 | 63% |
| Brammoor | siege_workshop cost ×0.8 | 9376 | 98% | 9690 | 0 | 44% |
| Sylvanor | wood gather ×1.12 | 10750 | 113% | 11167 | 0 | 14% |

- **Excessive economic bonus candidates** (gathered ≥ 12% above the field average with ≥ 50% decisive wins, or trade income ≥ 1.5× the field average and at least 50 gold per match, also with ≥ 50% decisive wins): Luminar (102% of field gathering, 78% decisive win rate, high trade income); Edenmoor (121% of field gathering, 63% decisive win rate).
- Highest average gathering: Edenmoor (11507 resources per match). Highest average trade income: Luminar (140 gold per match; field average 14).
- Economic bonuses are judged together with win rate, gathered total and spending. Raw gathering alone is not a reason to nerf a civilization: a bonus can be strong without making the civilization dominant.

### Civilization-specific technologies

| Civilization | Unique tech | Age | Cost | Time | Effects | Review | Researched in | Win rate (decisive) |
|---|---|---:|---:|---:|---|---|---:|---:|
| Valdoria | Abundant Harvest | 3 | 400 | 35s | {"gather":{"food":1.15},"farmRate":1.25} | Broad | 0% (0) | 67% |
| Kaldmark | War Forge | 4 | 500 | 40s | {"unitAtk":{"infantry":1.15},"trainSpeed":1.15} | Broad | 13% (2) | 73% |
| Thalassara | Deep Sea Masters | 3 | 350 | 35s | {"unitAtk":{"naval":1.25},"gather":{"food":1.1}} | Naval attack bonus; map-dependent | 27% (4) | 30% |
| Aurelia | Golden Ledger | 3 | 400 | 35s | {"tradeProfit":1.4,"researchSpeed":1.1} | Trade-dependent | 33% (5) | 44% |
| Grimhold | Stone Bulwark | 3 | 450 | 35s | {"buildingHp":1.2,"towerDmg":1.25} | Defensive bonus; map/strategy-dependent | 0% (0) | 44% |
| Ravengard | Raven Banner | 4 | 500 | 40s | {"unitAtk":{"cavalry":1.2},"unitSpeed":{"cavalry":1.1}} | Broad | 7% (1) | 33% |
| Luminar | Astral Codex | 3 | 450 | 35s | {"researchSpeed":1.3,"unitRange":{"archer":1.1}} | Broad | 7% (1) | 78% |
| Edenmoor | United Provinces | 4 | 500 | 40s | {"carry":1.2,"unitHp":{"infantry":1.1,"cavalry":1.1,"archer":1.1}} | Broad | 0% (0) | 63% |
| Brammoor | Quarry Engineering | 3 | 400 | 35s | {"unitCost":{"siege":0.88},"unitHp":{"siege":1.15}} | Broad | 0% (0) | 44% |
| Sylvanor | Deepwood Lore | 3 | 350 | 35s | {"gather":{"wood":1.15},"unitRange":{"archer":1.1}} | Broad | 0% (0) | 14% |

- **Rarely researched in this run** (under 40% of games): Valdoria — Abundant Harvest (0%), Kaldmark — War Forge (13%), Thalassara — Deep Sea Masters (27%), Aurelia — Golden Ledger (33%), Grimhold — Stone Bulwark (0%), Ravengard — Raven Banner (7%), Luminar — Astral Codex (7%), Edenmoor — United Provinces (0%), Brammoor — Quarry Engineering (0%), Sylvanor — Deepwood Lore (0%). Low research counts also reflect Town Center villager queues and how few matches reach Age III/IV; they are not proof that every listed technology is weak.
- **Weak unique-tech candidates from static review:** Thalassara — Deep Sea Masters (naval attack bonus; map-dependent); Aurelia — Golden Ledger (trade-dependent); Grimhold — Stone Bulwark (defensive bonus; map/strategy-dependent). Narrow or trade-dependent bonuses are weaker in matches that do not use that plan; they are candidates for review, not automatic nerfs.

### Age progression

| Civilization | Age II reached | Avg Age II | Age III reached | Avg Age III | Age IV reached | Avg Age IV | Avg final age |
|---|---:|---:|---:|---:|---:|---:|---:|
| Luminar | 77% | 728s | 31% | 963s | 15% | 1230s | 2.23 |
| Kaldmark | 69% | 684s | 38% | 1150s | 0% | — | 2.08 |
| Valdoria | 69% | 720s | 46% | 1097s | 31% | 1448s | 2.46 |
| Edenmoor | 85% | 651s | 69% | 968s | 38% | 1404s | 2.92 |
| Aurelia | 77% | 837s | 46% | 1223s | 8% | 1845s | 2.31 |
| Brammoor | 83% | 764s | 33% | 932s | 25% | 1312s | 2.42 |
| Grimhold | 77% | 734s | 46% | 1291s | 15% | 1956s | 2.38 |
| Ravengard | 77% | 754s | 31% | 1120s | 15% | 1393s | 2.23 |
| Thalassara | 69% | 728s | 46% | 906s | 15% | 1298s | 2.31 |
| Sylvanor | 92% | 830s | 33% | 932s | 33% | 1191s | 2.58 |

- Aurelia: Age II later than the field average (837s vs 743s); Age III later than the field average (1223s vs 1058s); Age IV later than the field average (1845s vs 1453s).
- Edenmoor: Age II earlier than the field average (651s vs 743s).
- Thalassara: Age III earlier than the field average (906s vs 1058s).
- Grimhold: Age III later than the field average (1291s vs 1058s); Age IV later than the field average (1956s vs 1453s).
- Luminar: Age IV earlier than the field average (1230s vs 1453s).
- Sylvanor: Age IV earlier than the field average (1191s vs 1453s).

## Balance changes from earlier passes

The entries below record balance changes from earlier passes (1.4.0–2.4.0). Their review notes refer to the 2.4.0 run and are kept as history; the tables above are the current results. No balance value was changed for this report; the findings above are the evidence base for a later, repeated change.

- **Aurelia — Market cost discount 25% → 15% (buildingCost.market 0.75 → 0.85) and removal of the hidden +5% research bonus (researchSpeed 1.05 removed).** Applied before the start-bonus fix to trim a high win rate; that earlier 82% evidence is superseded. In the 2.4.0 57-match run Aurelia has 6/12 decisive wins (50%), gathers 95% of the field average and is not flagged high; trade profit stays 1.35 and the market discount stays at 15% off. Keep the trading identity; no further cut until more repeats confirm.
- **Kaldmark — No value change kept: infantry attack stays ×1.10, infantry cost ×0.80 and training speed ×1.05 (the earlier trial trim to 1.08 was reverted).** 2.4.0 run: 7/10 decisive wins (70%), gathered 98% of the field average. This is the highest decisive win rate and Kaldmark is flagged high. The sample is only 10 decisive matches, so keep the cheap, fast infantry identity and review the cost discount only if more repeats stay above the threshold.
- **Valdoria — No value change kept: food gathering stays ×1.12, farm output ×1.15, mill cost ×0.80 and farm cost ×0.85 (earlier trial buffs were reverted).** With bonuses active from match start, Valdoria has 6/9 decisive wins (67%) in the 2.4.0 run and gathers 119% of the field average (high win rate and excessive-economy flags). The earlier low 13% result came from runs before the Game constructor applied civilization bonuses. Keep the farming identity and review the food/farm bonus if more repeats stay high.
- **Thalassara — Food gathering 5% → 12% (gather.food 1.05 → 1.12), dock cost 30% → 35% off (buildingCost.dock 0.70 → 0.65) and Deep Sea Masters cost 400 → 350 resources (food 200, gold 150).** Applied earlier; the 2.4.0 run still flags Thalassara low at 2/10 decisive wins (20%) with 5 timeouts and 101% of field gathering. Its dock and naval bonuses do little on most land maps. The buffs stay for now; a follow-up issue tracks a further look at land-map economy or Deep Sea Masters value, not removal of the naval identity.
- **Luminar — Research speed 30% → 25% (researchSpeed 1.30 → 1.25).** 2.4.0 run: 5/10 decisive wins (50%), gathers 101% of the field average and has no excessive-economy flag, so the earlier research trim stays. Luminar reaches Age IV later than the field average (1565s vs 1394s) and researches Astral Codex in 20% (2) of games; follow-up: review late-game research access rather than cut research further.
- **Edenmoor — United Provinces cost 600 → 500 resources (food 250, wood 250).** 2.4.0 run: 6/10 decisive wins (60%), gathers 110% of the field average (below the excessive-economy threshold), and United Provinces is still researched in 0/15 games. The start bonus (+50 food, +50 wood, +25 gold, +25 stone) and 5% gathering are active from the first second. Keep the balanced identity; the next step is to review the start bonus with more repeats and improve Age IV technology access, not to change values from this single run.
- **Grimhold — No value change in 2.4.0 (defensive identity and Stone Bulwark unchanged).** 2.4.0 run: 4/12 decisive wins (33%), gathers 75% of the field average and researches Stone Bulwark in 0% of games; flagged low. A follow-up issue tracks a review of Grimhold’s economy and Stone Bulwark access on open maps before any change to defensive bonuses.

All balance values remain in `src/config.js` (`CIVS`, `UNITS`, `TECHS`, `BALANCE`). The scenarios, repeat count and review thresholds are in `BALANCE_TEST` in the same file.

Determinism check: PASS — match plains_balanced_standard_r0_m0 was run twice and produced identical result and statistics.

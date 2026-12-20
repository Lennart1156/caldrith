# Ember Crown — Civilization Balance Report

Generated from 57 deterministic AI-vs-AI matches.
Run date: 2026-12-20.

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
| Kaldmark | Military | 15 | 7 | 10 | 70% | 5 | 1239s | 671s | 1014s | 1296s | 9281 | 9684 | 23.1 | 31.0 | 34.7 | 6.2 | 17.5 | 175.6 | 0 | 580 |
| Edenmoor | Balanced | 15 | 6 | 9 | 67% | 6 | 1402s | 674s | 1079s | 1398s | 12397 | 12832 | 25.3 | 37.8 | 39.7 | 7.2 | 24.2 | 174.0 | 0 | 825 |
| Valdoria | Agricultural | 15 | 6 | 9 | 67% | 6 | 1306s | 720s | 1118s | 1471s | 11097 | 11285 | 26.5 | 32.5 | 35.9 | 6.6 | 20.3 | 151.5 | 23 | 546 |
| Ravengard | Cavalry | 15 | 6 | 10 | 60% | 5 | 1309s | 820s | 1158s | 1264s | 9557 | 9896 | 20.3 | 35.1 | 34.2 | 5.0 | 22.3 | 149.5 | 16 | 688 |
| Luminar | Technological | 15 | 5 | 11 | 45% | 4 | 1350s | 769s | 1153s | 1612s | 9490 | 9794 | 19.7 | 32.1 | 32.6 | 5.1 | 22.6 | 120.6 | 0 | 566 |
| Aurelia | Trading | 15 | 4 | 10 | 40% | 5 | 1352s | 797s | 1195s | 1426s | 8991 | 9389 | 26.3 | 33.0 | 31.7 | 5.3 | 27.5 | 70.8 | 0 | 456 |
| Grimhold | Defensive | 15 | 4 | 11 | 36% | 4 | 1171s | 750s | 1084s | — | 7525 | 7743 | 24.7 | 22.6 | 28.9 | 4.4 | 16.3 | 82.4 | 0 | 411 |
| Thalassara | Naval | 15 | 2 | 10 | 20% | 5 | 1349s | 727s | 972s | 1228s | 9163 | 9395 | 24.3 | 29.9 | 31.4 | 5.4 | 23.2 | 74.2 | 0 | 418 |

Age columns show the average simulated time when the civilization finished advancing into that age (only Age I starts that reached the age are averaged). The table is sorted by decisive win rate.

## Balance findings

### Win rates

- **Consistently high win rate** (≥ 65% with at least 8 decisive games): Kaldmark (70%, 7/10 decisive), Edenmoor (67%, 6/9 decisive), Valdoria (67%, 6/9 decisive).
- **Consistently low win rate** (≤ 35% with at least 8 decisive games): Thalassara (20%, 2/10 decisive).
- Win-rate spread from first to last: 50%. A single match never decides a change; the thresholds and repeat counts are set in `BALANCE_TEST` in `src/config.js`.

### Scenario coverage

| Scenario | Map | Size | Start | Games | Avg duration | Timeouts | Winner distribution |
|---|---|---:|---|---:|---:|---:|---|
| plains_balanced_standard | Plains | 64 | Age I | 8 | 1706s | 1 | Luminar 1, Ravengard 2, Grimhold 1, Valdoria 1, Kaldmark 1, Aurelia 1 |
| desert_aggressive_low | Desert | 64 | Age I | 8 | 1436s | 0 | Valdoria 1, Edenmoor 2, Aurelia 1, Grimhold 1, Kaldmark 1, Luminar 1, Ravengard 1 |
| islands_expansionist_easy | Islands | 64 | Age I | 8 | 1669s | 1 | Valdoria 2, Kaldmark 2, Edenmoor 1, Ravengard 2 |
| forest_balanced_standard | Forest | 64 | Age I | 8 | 1477s | 2 | Thalassara 1, Luminar 1, Valdoria 1, Grimhold 1, Kaldmark 1, Edenmoor 1 |
| mountains_defensive_expert | Mountains | 88 | Age I | 4 | 1200s | 4 | none |
| archipelago_balanced_rich | Archipelago | 64 | Age I | 4 | 972s | 1 | Luminar 1, Edenmoor 1, Kaldmark 1 |
| continental_large_aggressive_rich | Continental | 112 | Age IV | 8 | 950s | 0 | Valdoria 1, Luminar 1, Edenmoor 1, Thalassara 1, Ravengard 1, Grimhold 1, Aurelia 1, Kaldmark 1 |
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
| Valdoria | food gather ×1.12; farm ×1.15; mill cost ×0.8; farm cost ×0.85 | 11097 | 115% | 11285 | 23 | 67% |
| Kaldmark | — | 9281 | 96% | 9684 | 0 | 70% |
| Thalassara | food gather ×1.12; dock cost ×0.65 | 9163 | 95% | 9395 | 0 | 20% |
| Aurelia | trade profit ×1.35; market cost ×0.85 | 8991 | 93% | 9389 | 0 | 40% |
| Grimhold | — | 7525 | 78% | 7743 | 0 | 36% |
| Ravengard | — | 9557 | 99% | 9896 | 16 | 60% |
| Luminar | research ×1.25 | 9490 | 98% | 9794 | 0 | 45% |
| Edenmoor | food gather ×1.05; wood gather ×1.05; gold gather ×1.05; stone gather ×1.05; start bonus food+50, wood+50, gold+25, stone+25; research ×1.05 | 12397 | 128% | 12832 | 0 | 67% |

- **Excessive economic bonus candidates** (gathered ≥ 12% above the field average with ≥ 50% decisive wins, or trade income ≥ 1.5× the field average and at least 50 gold per match, also with ≥ 50% decisive wins): Valdoria (115% of field gathering, 67% decisive win rate); Edenmoor (128% of field gathering, 67% decisive win rate).
- Highest average gathering: Edenmoor (12397 resources per match). Highest average trade income: Valdoria (23 gold per match; field average 5).
- Economic bonuses are judged together with win rate, gathered total and spending. Raw gathering alone is not a reason to nerf a civilization: a bonus can be strong without making the civilization dominant.

### Civilization-specific technologies

| Civilization | Unique tech | Age | Cost | Time | Effects | Review | Researched in | Win rate (decisive) |
|---|---|---:|---:|---:|---|---|---:|---:|
| Valdoria | Abundant Harvest | 3 | 400 | 35s | {"gather":{"food":1.15},"farmRate":1.25} | Broad | 7% (1) | 67% |
| Kaldmark | War Forge | 4 | 500 | 40s | {"unitAtk":{"infantry":1.15},"trainSpeed":1.15} | Broad | 7% (1) | 70% |
| Thalassara | Deep Sea Masters | 3 | 350 | 35s | {"unitAtk":{"naval":1.25},"gather":{"food":1.1}} | Naval attack bonus; map-dependent | 0% (0) | 20% |
| Aurelia | Golden Ledger | 3 | 400 | 35s | {"tradeProfit":1.4,"researchSpeed":1.1} | Trade-dependent | 0% (0) | 40% |
| Grimhold | Stone Bulwark | 3 | 450 | 35s | {"buildingHp":1.2,"towerDmg":1.25} | Defensive bonus; map/strategy-dependent | 0% (0) | 36% |
| Ravengard | Raven Banner | 4 | 500 | 40s | {"unitAtk":{"cavalry":1.2},"unitSpeed":{"cavalry":1.1}} | Broad | 0% (0) | 60% |
| Luminar | Astral Codex | 3 | 450 | 35s | {"researchSpeed":1.3,"unitRange":{"archer":1.1}} | Broad | 0% (0) | 45% |
| Edenmoor | United Provinces | 4 | 500 | 40s | {"carry":1.2,"unitHp":{"infantry":1.1,"cavalry":1.1,"archer":1.1}} | Broad | 0% (0) | 67% |

- **Rarely researched in this run** (under 40% of games): Valdoria — Abundant Harvest (7%), Kaldmark — War Forge (7%), Thalassara — Deep Sea Masters (0%), Aurelia — Golden Ledger (0%), Grimhold — Stone Bulwark (0%), Ravengard — Raven Banner (0%), Luminar — Astral Codex (0%), Edenmoor — United Provinces (0%). Low research counts also reflect Town Center villager queues and how few matches reach Age III/IV; they are not proof that every listed technology is weak.
- **Weak unique-tech candidates from static review:** Thalassara — Deep Sea Masters (naval attack bonus; map-dependent); Aurelia — Golden Ledger (trade-dependent); Grimhold — Stone Bulwark (defensive bonus; map/strategy-dependent). Narrow or trade-dependent bonuses are weaker in matches that do not use that plan; they are candidates for review, not automatic nerfs.

### Age progression

| Civilization | Age II reached | Avg Age II | Age III reached | Avg Age III | Age IV reached | Avg Age IV | Avg final age |
|---|---:|---:|---:|---:|---:|---:|---:|
| Kaldmark | 85% | 671s | 46% | 1014s | 15% | 1296s | 2.46 |
| Edenmoor | 77% | 674s | 69% | 1079s | 38% | 1398s | 2.85 |
| Valdoria | 77% | 720s | 54% | 1118s | 38% | 1471s | 2.69 |
| Ravengard | 69% | 820s | 46% | 1158s | 23% | 1264s | 2.38 |
| Luminar | 62% | 769s | 38% | 1153s | 31% | 1612s | 2.31 |
| Aurelia | 62% | 797s | 38% | 1195s | 8% | 1426s | 2.08 |
| Grimhold | 85% | 750s | 8% | 1084s | 0% | — | 1.92 |
| Thalassara | 69% | 727s | 38% | 972s | 23% | 1228s | 2.31 |

- Luminar: Age IV later than the field average (1612s vs 1385s).

## Proposed and applied adjustments

- **Aurelia — Market cost discount 25% → 15% (buildingCost.market 0.75 → 0.85) and removal of the hidden +5% research bonus (researchSpeed 1.05 removed).** Applied before the start-bonus fix to trim a high win rate; that earlier 82% evidence is superseded. In the current 57-match run Aurelia has 4/10 decisive wins (40%), gathers 93% of the field average and is not flagged high; trade profit stays 1.35 and the market discount stays at 15% off. Keep the trading identity; no further cut until more repeats confirm.
- **Kaldmark — No value change kept: infantry attack stays ×1.10, infantry cost ×0.80 and training speed ×1.05 (the earlier trial trim to 1.08 was reverted).** Current run: 7/10 decisive wins (70%), gathered 96% of the field average. This is the highest decisive win rate and Kaldmark is flagged high. The sample is only 10 decisive matches, so keep the cheap, fast infantry identity and review the cost discount only if more repeats stay above the threshold.
- **Valdoria — No value change kept: food gathering stays ×1.12, farm output ×1.15, mill cost ×0.80 and farm cost ×0.85 (earlier trial buffs were reverted).** With bonuses active from match start, Valdoria has 6/9 decisive wins (67%) and gathers 115% of the field average (high win rate and excessive-economy flags). The earlier low 13% result came from runs before the Game constructor applied civilization bonuses. Keep the farming identity and review the food/farm bonus if more repeats stay high.
- **Thalassara — Food gathering 5% → 12% (gather.food 1.05 → 1.12), dock cost 30% → 35% off (buildingCost.dock 0.70 → 0.65) and Deep Sea Masters cost 400 → 350 resources (food 200, gold 150).** Applied earlier; this run still flags Thalassara low at 2/10 decisive wins (20%) with 5 timeouts and 95% of field gathering. Its dock and naval bonuses do little on most land maps. The buffs stay for now; the next step is a further look at land-map economy or Deep Sea Masters value, not removal of the naval identity.
- **Luminar — Research speed 30% → 25% (researchSpeed 1.30 → 1.25).** Current run: 5/11 decisive wins (45%), gathers 98% of the field average and has no excessive-economy flag, so the earlier research trim stays. Luminar reaches Age IV later than the field average (1612s vs 1385s) and researches Astral Codex in 0% of games; review late-game research access rather than cut research further.
- **Edenmoor — United Provinces cost 600 → 500 resources (food 250, wood 250).** Current run: 6/9 decisive wins (67%), gathered 128% of the field average (high win rate and excessive-economy flags), and United Provinces is still researched in 0/15 games. The start bonus (+50 food, +50 wood, +25 gold, +25 stone) and 5% gathering are now active from the first second. Keep the balanced identity; the next step is to review the start bonus with more repeats and improve Age IV technology access, not to change values from this single run.

All balance values remain in `src/config.js` (`CIVS`, `UNITS`, `TECHS`, `BALANCE`). The scenarios, repeat count and review thresholds are in `BALANCE_TEST` in the same file.

Determinism check: PASS — match plains_balanced_standard_r0_m0 was run twice and produced identical result and statistics.


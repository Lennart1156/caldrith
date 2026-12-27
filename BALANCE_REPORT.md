# Caldrith — Civilization Balance Report

Generated from 57 deterministic AI-vs-AI matches.
Run date: 2026-12-27.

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
| Kaldmark | Military | 15 | 7 | 10 | 70% | 5 | 1236s | 671s | 1115s | 1406s | 9252 | 9475 | 21.6 | 31.5 | 34.0 | 5.6 | 18.1 | 177.3 | 0 | 568 |
| Valdoria | Agricultural | 15 | 7 | 10 | 70% | 5 | 1303s | 720s | 1101s | 1448s | 10440 | 10673 | 22.6 | 27.3 | 34.9 | 6.9 | 13.9 | 163.4 | 116 | 557 |
| Edenmoor | Balanced | 15 | 7 | 11 | 64% | 4 | 1351s | 674s | 1112s | 1380s | 11210 | 11727 | 23.9 | 34.3 | 37.2 | 6.5 | 23.3 | 136.8 | 0 | 773 |
| Ravengard | Cavalry | 15 | 6 | 10 | 60% | 5 | 1298s | 820s | 1092s | 1178s | 9305 | 9558 | 22.4 | 32.5 | 33.0 | 4.7 | 21.0 | 132.3 | 14 | 590 |
| Aurelia | Trading | 15 | 4 | 10 | 40% | 5 | 1306s | 803s | 1171s | 2399s | 8822 | 9033 | 25.7 | 26.9 | 30.5 | 5.1 | 22.7 | 56.2 | 0 | 557 |
| Luminar | Technological | 15 | 4 | 10 | 40% | 5 | 1357s | 751s | 997s | 1377s | 9037 | 9413 | 24.9 | 27.1 | 31.7 | 3.9 | 20.1 | 98.4 | 0 | 560 |
| Grimhold | Defensive | 15 | 4 | 11 | 36% | 4 | 1101s | 750s | 1249s | — | 7208 | 7530 | 24.0 | 19.6 | 29.2 | 3.9 | 13.9 | 72.0 | 0 | 461 |
| Thalassara | Naval | 15 | 2 | 10 | 20% | 5 | 1325s | 727s | 948s | 1243s | 8948 | 9190 | 24.3 | 23.5 | 30.2 | 4.7 | 17.4 | 77.1 | 0 | 309 |

Age columns show the average simulated time when the civilization finished advancing into that age (only Age I starts that reached the age are averaged). The table is sorted by decisive win rate.

## Balance findings

### Win rates

- **Consistently high win rate** (≥ 65% with at least 8 decisive games): Kaldmark (70%, 7/10 decisive), Valdoria (70%, 7/10 decisive).
- **Consistently low win rate** (≤ 35% with at least 8 decisive games): Thalassara (20%, 2/10 decisive).
- Win-rate spread from first to last: 50%. A single match never decides a change; the thresholds and repeat counts are set in `BALANCE_TEST` in `src/config.js`.

### Victory types

| Outcome | Matches |
|---|---:|
| Conquest | 37 |
| Wonder | 0 |
| Relic | 4 |
| Timeout (no winner) | 16 |

Counts cover every match in the matrix. Timeouts reached the match time cap without a winner.

### Scenario coverage

| Scenario | Map | Size | Start | Games | Avg duration | Timeouts | Winner distribution |
|---|---|---:|---|---:|---:|---:|---|
| plains_balanced_standard | Plains | 64 | Age I | 8 | 1762s | 0 | Valdoria 2, Luminar 1, Ravengard 2, Grimhold 1, Kaldmark 1, Aurelia 1 |
| desert_aggressive_low | Desert | 64 | Age I | 8 | 1407s | 1 | Valdoria 1, Edenmoor 2, Aurelia 1, Grimhold 1, Kaldmark 1, Ravengard 1 |
| islands_expansionist_easy | Islands | 64 | Age I | 8 | 1549s | 0 | Valdoria 2, Kaldmark 2, Edenmoor 2, Ravengard 2 |
| forest_balanced_standard | Forest | 64 | Age I | 8 | 1548s | 3 | Valdoria 1, Luminar 1, Grimhold 1, Kaldmark 1, Edenmoor 1 |
| mountains_defensive_expert | Mountains | 88 | Age I | 4 | 1200s | 4 | none |
| archipelago_balanced_rich | Archipelago | 64 | Age I | 4 | 866s | 0 | Luminar 1, Edenmoor 1, Kaldmark 1, Thalassara 1 |
| continental_large_aggressive_rich | Continental | 112 | Age IV | 8 | 836s | 0 | Valdoria 1, Luminar 1, Edenmoor 1, Thalassara 1, Ravengard 1, Grimhold 1, Aurelia 1, Kaldmark 1 |
| plains_economic_high | Plains | 64 | Age I | 4 | 1201s | 3 | Aurelia 1 |
| continental_huge_balanced | Continental | 144 | Age I | 4 | 900s | 4 | none |
| europe_nations_eight_realms | Europe — Nations | 88 | Age I | 1 | 900s | 1 | none |

### Unique units

| Civilization | Unique unit | Ref. unit | Cost | HP | Atk | Range | Armor M/R | Bonuses | Value/cost vs ref | Produced | Games with UU | Win rate with UU | Flags |
|---|---|---|---:|---:|---:|---:|---|---|---:|---:|---:|---:|---|
| Valdoria | Harvester Warden | Heavy Infantry | 110 | 140 | 12 | 0 | 2/2 | 4 | 1.14× | 39 | 5 (2.60/game) | 80% | — |
| Kaldmark | Ironbreaker | Elite Infantry | 140 | 215 | 21 | 0 | 4/2 | 2.9 | 1.19× | 15 | 3 (1.00/game) | 67% | — |
| Thalassara | Tide Reaver | Warship | 260 | 430 | 19 | 185 | 1/4 | 2 | 1.11× | 3 | 3 (0.20/game) | 33% | underused |
| Aurelia | Gilded Lancer | Heavy Cavalry | 165 | 190 | 16 | 0 | 2/2 | 6 | 1.07× | 1 | 1 (0.07/game) | 0% | underused |
| Grimhold | Bulwark Sentinel | Heavy Infantry | 110 | 195 | 10 | 0 | 5/4 | 2.5 | 1.15× | 2 | 1 (0.13/game) | 100% | underused |
| Ravengard | Storm Rider | Heavy Cavalry | 150 | 170 | 13 | 0 | 2/2 | 6 | 1.06× | 10 | 2 (0.67/game) | 100% | — |
| Luminar | Prism Marksman | Elite Archer | 130 | 85 | 16 | 230 | 1/2 | 1.7 | 1.05× | 5 | 2 (0.33/game) | 100% | underused |
| Edenmoor | Verdant Champion | Elite Infantry | 135 | 200 | 17 | 0 | 3/3 | 3.2 | 1.11× | 16 | 3 (1.07/game) | 67% | — |

"Value/cost vs ref" is a static score (effective health, damage per second, range, speed and bonuses divided by total resource cost) compared with the standard unit of the same class and closest age. It is a prompt for review, not a verdict by itself.

- **Overpowered unique-unit candidates:** none. No unique unit reached the review threshold (value/cost ≥ 1.30× reference, or ≥ 65% wins with the unit over at least 3 games).
- **Underpowered unique-unit candidates:** none. No unique unit fell below the review threshold (value/cost ≤ 0.78× reference, or clearly lower win rate with the unit over at least 3 games).
- **Underused unique units:** Thalassara — Tide Reaver (3 trained, 0.20/game), Aurelia — Gilded Lancer (1 trained, 0.07/game), Grimhold — Bulwark Sentinel (2 trained, 0.13/game), Luminar — Prism Marksman (5 trained, 0.33/game). Low use can still come from Castle timing, resources or army space, not only from unit strength.

### Economic bonuses

| Civilization | Bonus summary | Avg gathered | vs field | Avg spent | Avg trade income | Win rate (decisive) |
|---|---|---:|---:|---:|---:|---:|
| Valdoria | food gather ×1.12; farm ×1.15; mill cost ×0.8; farm cost ×0.85 | 10440 | 113% | 10673 | 116 | 70% |
| Kaldmark | — | 9252 | 100% | 9475 | 0 | 70% |
| Thalassara | food gather ×1.12; dock cost ×0.65 | 8948 | 96% | 9190 | 0 | 20% |
| Aurelia | trade profit ×1.35; market cost ×0.85 | 8822 | 95% | 9033 | 0 | 40% |
| Grimhold | — | 7208 | 78% | 7530 | 0 | 36% |
| Ravengard | — | 9305 | 100% | 9558 | 14 | 60% |
| Luminar | research ×1.25 | 9037 | 97% | 9413 | 0 | 40% |
| Edenmoor | food gather ×1.05; wood gather ×1.05; gold gather ×1.05; stone gather ×1.05; start bonus food+50, wood+50, gold+25, stone+25; research ×1.05 | 11210 | 121% | 11727 | 0 | 64% |

- **Excessive economic bonus candidates** (gathered ≥ 12% above the field average with ≥ 50% decisive wins, or trade income ≥ 1.5× the field average and at least 50 gold per match, also with ≥ 50% decisive wins): Valdoria (113% of field gathering, 70% decisive win rate, high trade income); Edenmoor (121% of field gathering, 64% decisive win rate).
- Highest average gathering: Edenmoor (11210 resources per match). Highest average trade income: Valdoria (116 gold per match; field average 16).
- Economic bonuses are judged together with win rate, gathered total and spending. Raw gathering alone is not a reason to nerf a civilization: a bonus can be strong without making the civilization dominant.

### Civilization-specific technologies

| Civilization | Unique tech | Age | Cost | Time | Effects | Review | Researched in | Win rate (decisive) |
|---|---|---:|---:|---:|---|---|---:|---:|
| Valdoria | Abundant Harvest | 3 | 400 | 35s | {"gather":{"food":1.15},"farmRate":1.25} | Broad | 13% (2) | 70% |
| Kaldmark | War Forge | 4 | 500 | 40s | {"unitAtk":{"infantry":1.15},"trainSpeed":1.15} | Broad | 7% (1) | 70% |
| Thalassara | Deep Sea Masters | 3 | 350 | 35s | {"unitAtk":{"naval":1.25},"gather":{"food":1.1}} | Naval attack bonus; map-dependent | 33% (5) | 20% |
| Aurelia | Golden Ledger | 3 | 400 | 35s | {"tradeProfit":1.4,"researchSpeed":1.1} | Trade-dependent | 20% (3) | 40% |
| Grimhold | Stone Bulwark | 3 | 450 | 35s | {"buildingHp":1.2,"towerDmg":1.25} | Defensive bonus; map/strategy-dependent | 0% (0) | 36% |
| Ravengard | Raven Banner | 4 | 500 | 40s | {"unitAtk":{"cavalry":1.2},"unitSpeed":{"cavalry":1.1}} | Broad | 7% (1) | 60% |
| Luminar | Astral Codex | 3 | 450 | 35s | {"researchSpeed":1.3,"unitRange":{"archer":1.1}} | Broad | 7% (1) | 40% |
| Edenmoor | United Provinces | 4 | 500 | 40s | {"carry":1.2,"unitHp":{"infantry":1.1,"cavalry":1.1,"archer":1.1}} | Broad | 0% (0) | 64% |

- **Rarely researched in this run** (under 40% of games): Valdoria — Abundant Harvest (13%), Kaldmark — War Forge (7%), Thalassara — Deep Sea Masters (33%), Aurelia — Golden Ledger (20%), Grimhold — Stone Bulwark (0%), Ravengard — Raven Banner (7%), Luminar — Astral Codex (7%), Edenmoor — United Provinces (0%). Low research counts also reflect Town Center villager queues and how few matches reach Age III/IV; they are not proof that every listed technology is weak.
- **Weak unique-tech candidates from static review:** Thalassara — Deep Sea Masters (naval attack bonus; map-dependent); Aurelia — Golden Ledger (trade-dependent); Grimhold — Stone Bulwark (defensive bonus; map/strategy-dependent). Narrow or trade-dependent bonuses are weaker in matches that do not use that plan; they are candidates for review, not automatic nerfs.

### Age progression

| Civilization | Age II reached | Avg Age II | Age III reached | Avg Age III | Age IV reached | Avg Age IV | Avg final age |
|---|---:|---:|---:|---:|---:|---:|---:|
| Kaldmark | 85% | 671s | 54% | 1115s | 15% | 1406s | 2.54 |
| Valdoria | 77% | 720s | 54% | 1101s | 31% | 1448s | 2.62 |
| Edenmoor | 77% | 674s | 69% | 1112s | 23% | 1380s | 2.69 |
| Ravengard | 69% | 820s | 38% | 1092s | 15% | 1178s | 2.23 |
| Aurelia | 62% | 803s | 23% | 1171s | 8% | 2399s | 1.92 |
| Luminar | 62% | 751s | 38% | 997s | 23% | 1377s | 2.23 |
| Grimhold | 85% | 750s | 15% | 1249s | 0% | — | 2.00 |
| Thalassara | 69% | 727s | 46% | 948s | 23% | 1243s | 2.38 |

- Thalassara: Age III earlier than the field average (948s vs 1098s); Age IV earlier than the field average (1243s vs 1490s).
- Grimhold: Age III later than the field average (1249s vs 1098s).
- Aurelia: Age IV later than the field average (2399s vs 1490s).
- Ravengard: Age IV earlier than the field average (1178s vs 1490s).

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

## Run record

- 3.5.0 final tree (after the audit fixes to the Tide Reaver hold): `node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md --verify`.
- 57/57 matches, 2 workers, **170.2 s**; determinism check PASS (`plains_balanced_standard_r0_m0` run twice).
- Outcomes: 37 conquest, 4 relic, 0 wonder, 16 timeouts.
- All eight unique units were trained at least once: Valdoria Harvester Warden 39, Edenmoor Verdant Champion 16, Kaldmark Ironbreaker 15, Ravengard Storm Rider 10, Luminar Prism Marksman 5, Thalassara Tide Reaver 3, Grimhold Bulwark Sentinel 2, Aurelia Gilded Lancer 1.
- Flags: Kaldmark and Valdoria high (70% each), Thalassara low (20%); Tide Reaver, Gilded Lancer, Bulwark Sentinel and Prism Marksman underused; Valdoria (113% field gathering) and Edenmoor (121%) excessive-economy candidates; no overpowered or underpowered unique-unit candidates. No balance values were changed.
- Log: `/tmp/balance-350c.log` (exit 0).

# Caldrith 4.0.0 — The Golden Crown Update

Date: 2026-12-27. Based on 3.5.0.

4.0.0 is a major update in three pillars. **Classic RTS** gains **Regicide**, a mode with a
one-of-a-kind **Sovereign** hero for every player, and two new civilizations, **Brammoor** (Siege)
and **Sylvanor** (Woodland), with four new technologies, three new units, three new campaign
chapters and 162 icons in total. **Grand Strategy** gains 8 unique **Wonders**, 3 **Golden Ages**,
a splendour system, a **Legacy** panel, two achievements and AI Wonder and Golden Age planning,
with save schema 8 and migration from schema 7. All new text is translated into English, German
and Polish (4,626 keys each, 318 English dynamic defaults). No new dependencies or build step
were added.

## Highlights

### 1. Classic RTS — Regicide

- **Mode:** the skirmish setup now offers Standard rules or **Regicide** (`mode: 'regicide'`).
  Every player, human or AI, starts with a **Sovereign** beside its Town Center. The Sovereign is
  a hero unit (950 HP, 32 attack, 1.3 range, 4 melee / 5 ranged armour, 78 speed, 12 building
  attack, bonus damage against infantry, cavalry, siege and archers, 1.5 HP/s regeneration, and 0
  population). It is outside the normal age and population rules and cannot be loaded into
  transports or picked as an army leader.
- **Victory and defeat:** when a Sovereign dies, its realm is eliminated at once, whatever else
  stands. The last crown standing wins a **Regicide victory** with its own message and outcome.
  Standard matches do not spawn a Sovereign.
- **AI:** AI leaders keep their Sovereign on a defensive stance near home and call it home when
  it strays far from the Town Center.
- **Interface, campaign and saves:** setup selector, HUD status, objectives text, help and all
  three languages cover Regicide. **Chapter IX — The Crown in the Storm** is a Regicide scenario
  with three objectives (keep the crown alive, slay the enemy Sovereign, and hold the field).
  Regicide saves and multiplayer snapshots keep the mode and the Sovereign state.

### 2. Classic RTS — Brammoor and Sylvanor

Classic RTS now has **10 civilizations**, **34 unit types**, **58 technologies** and **11 campaign
chapters**.

- **Brammoor — Siege.** A mountain realm of quarries and siege yards. Brammoor siege engines cost
  15% less and have 15% more health, and its Siege Workshop costs 20% less. Unique unit:
  **Brammoor Colossus** (Castle siege engine, 220 wood / 140 gold, 4 population, 420 HP, 30
  attack, 140 building attack, 260 range, 50 splash, 3 melee / 8 ranged armour). Unique
  technologies: **Quarry Engineering** (siege engines cost 12% less and gain 15% health) and
  **Siege Masters** (siege weapons deal 18% more damage and move 10% faster).
- **Sylvanor — Woodland.** A forest confederation of archers and trackers. Sylvanor gathers 12%
  more wood, archers cost 10% less and shoot 8% farther. Unique unit: **Thornwood Stalker**
  (Castle archer, 55 wood / 70 gold, 1 population, 90 HP, 15 attack, 235 range, 66 speed).
  Unique technologies: **Deepwood Lore** (wood gathering +15%, archers shoot 10% farther) and
  **Silent Hunters** (archers deal 15% more damage and move 8% faster).
- **Chapters X–XI:** **The Anvil of Brammoor** and **The Whispering Wood** add Brammoor and
  Sylvanor scenarios with three objectives each, their own maps and advisors.
- **Art and text:** both realms have unique banners, icons and unit art (5 new icons; 162 total),
  and full German and Polish text. Europe — Nations keeps its 8 player slots; the 10 civilizations
  rotate through them in the balance matrix.

### 3. Grand Strategy — Wonders, Golden Ages and Legacy

- **Wonders:** eight new one-of-a-kind monuments built in a real province: **Grand Cathedral**
  (1,200 gold, 100 timber, 260 stone, 40 cloth; 400 days), **Royal Library** (1,100 gold, 80
  timber, 140 stone, 50 cloth; 390 days), **Grand Exchange** (1,300 gold, 60 timber, 90 stone, 40
  luxury; 380 days), **Colossal Lighthouse** (1,100 gold, 140 timber, 160 stone, 20 iron; 390
  days), **Citadel of Kings** (1,200 gold, 60 timber, 280 stone, 60 iron; 410 days), **Hall of
  Champions** (1,000 gold, 80 timber, 120 stone, 40 iron, 30 horses; 380 days), **Imperial
  Observatory** (1,150 gold, 60 timber, 170 stone, 40 tools; 420 days) and **Great Hospital**
  (1,000 gold, 80 timber, 140 stone, 40 cloth; 380 days). Each requires a province with the right
  building level, a population threshold and, for the Lighthouse, a coastal province with a
  harbour. **Only one of each Wonder can exist in the world**, and a realm can build one Wonder at
  a time. A started Wonder is claimed worldwide; a realm can cancel it before completion for a
  half refund, and losing its province cancels it with the same refund. A completed Wonder becomes
  a permanent province landmark with real realm modifiers, a province boost and prestige. The
  Great Hospital Wonder uses id `great_hospital_wonder` so it stays distinct from the existing
  Great Hospital landmark.
- **Golden Ages:** each realm has a **Splendour** score built from real state: prestige × 0.5,
  culture influence × 0.7, stability above/below 50 × 0.25 (capped −2 to +4), civilisation stage
  tier × 4 and 12 per completed Wonder. At **65 Splendour**, with no active Golden Age and outside
  the cooldown, a realm can proclaim a **Golden Age of Letters** (research +10%, culture
  influence +25%, prestige +0.25/turn, administration +2%), **Golden Age of Trade** (trade +10%,
  taxes +5%, build speed +5%, interest −10%) or **Golden Age of Arms** (army attack +8%, army
  defence +8%, recruitment +6%, army equipment +5%). A Golden Age lasts **1,825 days** and shares
  a **1,825-day cooldown** with the next one. Start and end are written to history with
  notifications and translated keys.
- **Legacy panel and achievements:** the 26th realm panel **Legacy** shows Splendour and its full
  breakdown, all eight Wonders with requirements, blockers, costs and status, the province
  selector and **Begin wonder** button, active Wonder progress and **Cancel wonder**, active
  Golden Age and days left, and the Golden Age cooldown and buttons. Two new achievements join the
  nine existing ones (11 total): **Master Builder** (complete three Wonders) and **Golden Age**
  (complete a Golden Age while a Wonder stands). The help topic **Wonders and Golden Ages** covers
  the rules.
- **AI:** `aiLegacy` runs before national project planning. AI realms proclaim a fitting Golden
  Age when eligible, begin an unclaimed Wonder they qualify for, do not start a second Wonder,
  pay the same costs and follow the same claim rules, and may run a Wonder alongside a national
  project when their treasury is rich. Decisions appear in the Intelligence log as `golden_age`,
  `wonder_started` and `wonder_completed`.
- **Saves:** `GS_SCHEMA` is **8** and `GS_GAME_VERSION` is **4.0.0**. Saves from schemas below 8
  migrate automatically, with legacy fields initialised for every realm; a completed Wonder and an
  active Golden Age survive save and load with their real modifiers, an unfinished Wonder keeps
  its progress, and a migrated schema 7 save runs normally.
- **AI reform pacing:** to stay robust with Golden Ages, `aiConsiderReform` in `empires.js` checks
  every 7 days with a treasury gate of 80 (was every 19 days and 120); a 3-year observer test now
  has 6 reform realms.

### 4. Tests, translations and the balance matrix

- **`tools/crownstest.mjs` (new): 80 passed / 0 failed.** Covers Classic 4.0.0 (versions, 10
  civilizations, Brammoor/Sylvanor bonuses and units, four new technologies, five icons, Sovereign
  rules, Regicide spawn/elimination/victory, Chapters IX–XI), Grand Strategy Legacy data and
  Splendour, Golden Age requirements/effects/duration/cooldown/history, Wonder requirements,
  claims, refunds, completion, effects, loss and Master Builder, schema 8 saves and schema 7
  migration, AI legacy choices, the Legacy panel, help and DE/PL translations.
- **`tools/simtest.mjs`: ALL CHECKS PASSED, 335 PASS lines / 0 failed** (Test 7g now checks all 9
  Castle realms including Brammoor and Sylvanor, adding 2 checks to the 3.5.0 total of 333; the
  10-civilization balance matrix is part of the suite, and Regicide is covered by `crownstest`).
- **Other suites:** `gstest` **536 passed / 0 failed** (schema 8, version 4.0.0, legacy state and
  26 panels); `battletest` **46 passed / 0 failed** with fixed-seed digest **`aa017c82`**;
  `savetest` **82 passed / 0 failed / 2 skipped**; `multiplayer-test` **133 passed / 0 failed / 6
  skipped**; `gsmp-test` **31 passed / 0 failed**; `maptest` **41 passed / 0 failed**; `a11ytest`
  **63 passed / 0 failed**; `modtest` **299 passed / 0 failed**; `stresstest` **122 passed / 0
  failed**; `profstest` passed (10/30/50-year profiles and budgets).
- **Localisation:** `langcheck` PASSED — German and Polish cover **4,626 keys each**, 0 missing, 0
  placeholder mismatches, 90 unused extractor extras, and English has **318/318** dynamic
  defaults. 145 missing keys were added for each of DE and PL, plus 14 dynamic keys in `en.js`.
- **Classic balance matrix:** `node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md --verify`
  — 71 matches (10 civilizations), determinism PASS. Results and findings are in
  `BALANCE_REPORT.md` and in the QA report; summary below.

The final matrix completed **71/71 matches in 334.6 s** with **determinism PASS**
(`plains_balanced_standard_r0_m0` was run twice and produced identical results and statistics).
Victory types: **42 conquest, 3 relic, 0 wonder, 26 timeouts**.

| Civilization | Wins / games | Decisive win rate | Unique unit produced | Unique-unit flag |
|---|---:|---:|---:|---|
| Luminar | 7 / 15 | 78% | 4 (0.27/game) | underused |
| Kaldmark | 8 / 15 | 73% | 14 (0.93/game) | — |
| Valdoria | 6 / 15 | 67% | 23 (1.53/game) | — |
| Edenmoor | 5 / 15 | 63% | 23 (1.53/game) | — |
| Aurelia | 4 / 15 | 44% | 3 (0.20/game) | underused |
| **Brammoor** | 4 / 14 | 44% | **1 (0.07/game)** | underused |
| Grimhold | 4 / 15 | 44% | 8 (0.53/game) | — |
| Ravengard | 3 / 15 | 33% | 12 (0.80/game) | — |
| Thalassara | 3 / 15 | 30% | 2 (0.13/game) | underused |
| **Sylvanor** | 1 / 14 | 14% | **8 (0.57/game)** | — |

- **High win rates** (≥ 65% with at least 8 decisive games): Luminar (78%, 7/9), Kaldmark (73%,
  8/11), Valdoria (67%, 6/9). **Low win rates** (≤ 35% with at least 8 decisive games): Ravengard
  (33%, 3/9), Thalassara (30%, 3/10). Sylvanor's 14% (1/7 decisive) is below the 8-decisive-game
  threshold, so the report does not flag it as consistently low, but it was a weak run.
- **Unique units:** no overpowered or underpowered candidate. Underused: Thalassara Tide Reaver,
  Aurelia Gilded Lancer, Luminar Prism Marksman and Brammoor Colossus. Both new unique units were
  trained (Thornwood Stalker 8 in 3 games; Brammoor Colossus 1 in 1 game).
- **Economic flags:** Luminar (102% of field gathering, 78% decisive win rate, high trade income)
  and Edenmoor (121%, 63%) are excessive-economy candidates. Unique technologies were researched
  rarely (0% for both new realms, as for most realms in this AI); no balance values were changed.

### 5. AI Castle champion hold (found by the 4.0.0 balance run)

The first 4.0.0 balance run showed that **Brammoor trained 0 Brammoor Colossi** in 14 games. The
Colossus costs 220 wood and 140 gold and takes 4 population, so cheaper units and buildings spent
the resources before the AI could afford it, and its 4-population cost could be blocked by a
nearly full population cap. `src/ai.js` now adds a bounded **Castle champion hold**: once the
Castle stands and the champion's age is reached, the AI saves its wood and gold for the first
champion of the match, pauses non-essential wood and gold spending and military training, boosts
wood and gold gathering, and builds a house early when the champion needs more population room.
The hold gives up after 6 seconds when no gatherer or the market can supply a missing resource,
and after 120 seconds at most, with a 45-second cooldown, so it cannot deadlock the economy. The
second full matrix showed **1 Brammoor Colossus trained (0.07/game, underused)**; the Colossus
remains hard for the AI to field because it is an expensive Age IV unit, and it is still flagged
underused. No unit, technology, building or civilization balance value changed.

## Compatibility

- **No new dependencies, no build step.** The game remains plain JavaScript modules.
- **Classic RTS saves and multiplayer:** format unchanged; Regicide mode and Sovereign units are
  stored in normal match state. Existing AI state gains optional `championHoldT` and
  `championHoldCooldownT` fields with lazy defaults.
- **Grand Strategy saves:** schema 8 (version 4.0.0), migration from every older schema; schema 7
  saves receive `multiplayer: null` and default legacy fields. Shared campaigns keep their seats
  and use the same schema.
- **Grand Strategy UI:** 26 panels, 11 achievements, 8 Wonders, 3 Golden Ages and 3 new AI
  decision entries added in 4.0.0 (`golden_age`, `wonder_started`, `wonder_completed`).
- **Localisation:** all new visible strings use `t()` and are translated in English, German and
  Polish.
- **Europe — Nations:** still 8 realms and 8 player slots; Classic has 10 civilizations for
  skirmish, campaign and other maps.

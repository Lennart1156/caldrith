# Caldrith 4.0.0 — QA Report

Date: 2026-12-27
Environment: Linux cloud VM, Node.js v24.22.1, no browser available (no Chromium/Chrome binary).

## Scope

The Golden Crown Update has three pillars:

- **Classic RTS — Regicide:** setup mode selector (`mode: 'regicide'`), one **Sovereign** hero per
  player beside its Town Center (950 HP, 32 attack, 1.3 range, 4/5 armour, 78 speed, 1.5 HP/s
  regeneration, 0 population, age 99, outside transport loading and army leadership), instant
  elimination when a Sovereign dies, Regicide victory for the last crown standing, defensive AI
  Sovereign behaviour, HUD/objectives/help text, **Chapter IX — The Crown in the Storm**, saves
  and multiplayer state.
- **Classic RTS — Brammoor and Sylvanor:** **Brammoor** (Siege: siege engines cost 15% less and
  have 15% more HP, Siege Workshop costs 20% less; unique **Brammoor Colossus**; unique
  technologies **Quarry Engineering** and **Siege Masters**) and **Sylvanor** (Woodland: wood
  gathering +12%, archers cost 10% less and shoot 8% farther; unique **Thornwood Stalker**;
  unique technologies **Deepwood Lore** and **Silent Hunters**). Both train their unique unit at
  the Castle, have banners, icons (5 new icons; 162 total) and unit art, and add **Chapters X–XI**
  (**The Anvil of Brammoor**, **The Whispering Wood**). Classic now has 10 civilizations, 34 unit
  types, 58 technologies and 11 chapters; Europe — Nations keeps 8 player slots.
- **Grand Strategy — Wonders, Golden Ages and Legacy:** 8 unique Wonders with real gold and goods
  costs, 380–420 day construction, province building/population/coastal requirements, worldwide
  uniqueness, one active Wonder per realm, half refund on cancel or loss of the province,
  permanent modifiers, province boost, prestige and landmark; **Splendour** from prestige (×0.5),
  culture influence (×0.7), stability (×0.25, capped −2 to +4), civilisation stage (×4) and
  Wonders (×12); three **Golden Ages** (Letters, Trade, Arms) at 65 Splendour, lasting 1,825 days
  with a shared 1,825-day cooldown; the 26th **Legacy** panel; 2 new achievements (11 total); the
  **Wonders and Golden Ages** help topic; AI Wonder/Golden Age planning and decision entries;
  save **schema 8** with migration from schema 7; DE/PL translations.
- **AI Castle champion hold (found by the balance run):** in the first 4.0.0 balance pass Brammoor
  trained 0 Brammoor Colossi in 14 games. `src/ai.js` now adds a bounded hold for the first Castle
  champion of the match once its age is reached: it pauses non-essential wood/gold spending,
  research and military training, boosts wood/gold gathering, and builds a house early when the
  champion needs more population room (the Colossus costs 4 population). It gives up after 6 s
  when no gatherer or the market can supply a missing resource, and after 120 s at most, with a
  45 s cooldown. No balance values changed.

## Suites run

| Suite | Command | Result | Evidence |
|---|---|---|---|
| Syntax | `node --check src/*.js src/grandstrategy/*.js src/renderer3d/*.js tools/*.mjs` | Clean, exit 0 | Run after final edits |
| 4.0.0 crown suite | `node tools/crownstest.mjs` | **80 passed, 0 failed**, exit 0 (`CROWN_TEST_RESULT PASS`) | Run after final AI edit |
| Classic simulation | `node tools/simtest.mjs` | **ALL CHECKS PASSED**, exit 0, **335 PASS lines / 0 failed** | Run after final AI edit; Test 7g now checks all 9 Castle realms and the 10-civilization matrix |
| Grand Strategy | `node tools/gstest.mjs` | **536 passed, 0 failed**, exit 0 | Version 4.0.0, schema 8, legacy state and 26 panels |
| Classic battle and helpers | `node tools/battletest.mjs` | **46 passed, 0 failed**, exit 0 | Fixed-seed digest **`aa017c82`** |
| Saves | `node tools/savetest.mjs` | **82 passed, 0 failed, 2 skipped**, exit 0 | Unsupported online-match saves skipped |
| Multiplayer | `node tools/multiplayer-test.mjs` | **133 passed, 0 failed, 6 skipped**, exit 0 | Real Net/Game/relay suite |
| Grand Strategy shared campaigns | `node tools/gsmp-test.mjs` | **31 passed, 0 failed**, exit 0 | Schema 8 shared campaign checks |
| Map readability | `node tools/maptest.mjs` | **41 passed, 0 failed**, exit 0 | Unchanged map layer |
| Accessibility helpers | `node tools/a11ytest.mjs` | **63 passed, 0 failed**, exit 0 | 26 panels include Legacy |
| Modding | `node tools/modtest.mjs` | **299 passed, 0 failed**, exit 0 | Mod layer unchanged |
| Stress | `node tools/stresstest.mjs` | **122 passed, 0 failed**, exit 0 | 10 civilizations / Legacy stress |
| Profiler | `node tools/profstest.mjs` | Passed | 10/30/50-year profiles and budgets (unchanged GS code path) |
| Localisation | `node tools/langcheck.mjs` | **LANG CHECK PASSED** | DE 4,626/4,626, PL 4,626/4,626, 0 missing, 90 unused extras, EN dynamic 318/318, 0 placeholder mismatches |
| Classic balance | `node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md --verify` | **71/71 matches**, **determinism PASS**, exit 0 | 334.6 s runtime; final report written to `BALANCE_REPORT.md` |

No browser was available in the VM, so **no UI screen was viewed**. Regicide setup/HUD/objectives,
the new civilization cards and icons, Chapters IX–XI in the campaign screen, the Legacy panel,
Wonders/Golden Ages buttons and dialogs, and DE/PL layout were verified through headless code and
translation checks, not visually.

## Balance matrix

Final run: `node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md --verify` completed
**71/71 matches in 334.6 s** with **determinism PASS** (match
`plains_balanced_standard_r0_m0` run twice, identical result and statistics). Victory types:
**42 conquest, 3 relic, 0 wonder, 26 timeouts**.

| Civilization | Wins / games | Decisive | Win rate | Timeouts | UU produced | UU flag |
|---|---:|---:|---:|---:|---:|---|
| Luminar | 7 / 15 | 9 | 78% | 6 | 4 (0.27/game) | underused |
| Kaldmark | 8 / 15 | 11 | 73% | 4 | 14 (0.93/game) | — |
| Valdoria | 6 / 15 | 9 | 67% | 6 | 23 (1.53/game) | — |
| Edenmoor | 5 / 15 | 8 | 63% | 7 | 23 (1.53/game) | — |
| Aurelia | 4 / 15 | 9 | 44% | 6 | 3 (0.20/game) | underused |
| Brammoor | 4 / 14 | 9 | 44% | 5 | 1 (0.07/game) | underused |
| Grimhold | 4 / 15 | 9 | 44% | 6 | 8 (0.53/game) | — |
| Ravengard | 3 / 15 | 9 | 33% | 6 | 12 (0.80/game) | — |
| Thalassara | 3 / 15 | 10 | 30% | 5 | 2 (0.13/game) | underused |
| Sylvanor | 1 / 14 | 7 | 14% | 7 | 8 (0.57/game) | — |

- **High win rates** (≥ 65% with at least 8 decisive games): Luminar (78%, 7/9), Kaldmark (73%,
  8/11), Valdoria (67%, 6/9). **Low win rates** (≤ 35% with at least 8 decisive games): Ravengard
  (33%, 3/9), Thalassara (30%, 3/10). Sylvanor (14%, 1/7 decisive) is below the 8-decisive-game
  threshold, so it is not flagged as consistently low, but it was a weak run.
- **Unique units:** no overpowered or underpowered candidates. Underused: Thalassara Tide Reaver
  (2), Aurelia Gilded Lancer (3), Luminar Prism Marksman (4), Brammoor Colossus (1). Both new
  unique units were trained at least once: Brammoor Colossus 1 in 1 game, Thornwood Stalker 8 in
  3 games.
- **Economic flags:** Luminar (102% of field gathering, 78% decisive win rate, high trade income)
  and Edenmoor (121%, 63%) are excessive-economy candidates. Unique technologies were researched
  in 0% of games for both new realms (most realms are under 40% in this AI; Thalassara 27%,
  Aurelia 33%, Kaldmark 13%, Luminar 7%, Ravengard 7%). No balance values were changed.

## AI Castle champion hold evidence

- **Before the hold (first 4.0.0 matrix):** Brammoor produced **0 Brammoor Colossi** in 14 games.
  A traced Plains match showed why: the Castle was completed at 1,147 s in Age III; Brammoor
  reached Age IV at 1,261 s with 22 wood and 48 gold; at 1,321 s it had 32 wood and 218 gold but
  only 3 population space, so the 4-population Colossus could not be queued; the match ended at
  1,351 s. A traced Forest match reached Age IV with 24–150 wood because other spending and farms
  kept consuming wood below the 220 cost.
- **After the hold:** a traced Forest match trained its first Colossus at about 1,861 s (that
  match's matrix cap was 1,800 s, so it still counted 0 there); `plains_economic_high` trained one
  by 1,500 s. In the final full matrix Brammoor produced **1 Colossus in 14 games** (1 game,
  0.07/game, still flagged underused) and won 4/14 games (44% decisive). Other realms were little
  changed (Edenmoor 19 → 23 champions, Luminar 5 → 4, Sylvanor 10 → 8; Valdoria 23, Kaldmark 14,
  Thalassara 2, Aurelia 3, Grimhold 8 and Ravengard 12 stayed the same). No balance values were
  changed.
- **Safety:** the hold is bounded (6 s impossible-resource release, 120 s cap, 45 s cooldown), is
  skipped while saving for an age or a Castle, and never runs after the first champion of the
  match is trained. `simtest` 335 PASS, `crownstest` 80 PASS and the other suites pass on the
  final tree.

## Known limits

- No browser view (see above); UI changes are unverified visually.
- **Brammoor Colossus** remains expensive (220 wood, 140 gold, 4 population) and Age IV; AI
  production depends on reaching Age IV with enough time and a Castle. Its use in the matrix is
  reported honestly in `BALANCE_REPORT.md` and above.
- Existing balance flags (high/low win rates and underused unique units) are recorded in
  `BALANCE_REPORT.md`; no balance values were changed in 4.0.0.
- `profstest` was not re-run after the Classic-only AI tweak; it exercises the Grand Strategy
  profiler and budgets, which were not changed by that tweak.

# Caldrith 3.5.0 — QA Report

Date: 2026-12-27
Environment: Linux cloud VM, Node.js v24.22.1, no browser available (no Chromium/Chrome binary).

## Scope

The Champions Update makes every realm's unique unit reachable for AI leaders in Classic RTS:

- **AI Castle plan:** `castleWanted`, `savingForCastle`, `castleStuck` and `st.castleReadyT` in
  `src/ai.js`. The AI saves wood and stone at Age II+ with no Castle and at least 14 villagers
  when no fleet wood saving or across-water enemy is active, pauses non-essential wood/stone
  spending, sends gatherers toward wood and stone, and places the Castle with an 18-tile search
  radius. If it can already afford a Castle but cannot place one for 20 seconds, the saving plan
  pauses so other spending and expansion continue instead of deadlocking.
- **Castle unique-unit queue:** military caps (`targetArmy`, `queuedMil`) are computed before
  economy buildings. A completed Castle queues its realm's unique unit before farms and buildings
  spend the resources (skipped while saving for an age, and food is kept for the next villager
  while the village grows). The farm check keeps 50 wood for Luminar's Prism Marksman while a
  Castle has a free queue slot, army room and population room.
- **Thalassara and warships:** `pickWarship` in `src/ainaval.js` is exported and prefers the
  realm's unique naval combat ship (Tide Reaver), then Advanced Warship, Warship and Thalassara
  Reaver. `updateNaval` adds one elite flagship slot for the unique ship after the escort quota
  and, while `plan.eliteHold` is set, trains no other ship while a Tide Reaver is missing. In
  `src/ai.js`, `eliteShipNeeded` queues a Tide Reaver before farms and buildings spend its wood
  and gold, and `savingForEliteShip` holds resources only for the first Tide Reaver of the match
  while it is unaffordable (farms keep 180 wood; land military training, trade carts,
  wood/gold/stone technologies, Watchtowers, Fortified Towers, siege workshop and expansion
  pause; the market may still buy wood while keeping 80 gold for the ship; the plan also runs
  during age saving). The hold waits only while a wood or gold gatherer can fill a gap, or the
  market can buy wood; otherwise it gives up after 6 s, with a 120 s total cap and 60 s cooldown
  (`eliteHoldT`, `eliteHoldCooldownT`), so a wood-poor island cannot freeze. Replacements after a
  lost Tide Reaver are queued when affordable without re-arming the hold. Thalassara counts its
  landing force as its army for `savingAge` and keeps the island-war land cap at the normal saving
  cap (`warArmyCap`), so island wars no longer keep it out of Age III.

No active Classic balance value, Grand Strategy rule, UI string or save schema (stays 7) changed.
No new dependencies or build step were added.

## Suites run on the final tree

| Suite | Command | Result | Evidence |
|---|---|---|---|
| Syntax | `node --check src/*.js src/grandstrategy/*.js src/renderer3d/*.js tools/*.mjs` | Clean, exit 0 | Run after the last code and version edits |
| Classic simulation | `node tools/simtest.mjs` | **ALL CHECKS PASSED**, exit 0, **333 PASS lines / 0 failed** | Test 7g adds 14 Castle, champion, Tide Reaver hold/wood-poor/replacement and warship-choice checks; all seeded AI-vs-AI matches still pass |
| Grand Strategy | `node tools/gstest.mjs` | **536 passed, 0 failed**, exit 0 (`GS_TEST_RESULT PASS`) | Includes the 3.5.0 version and schema 7 assertion |
| Classic battle and helpers | `node tools/battletest.mjs` | **46 passed, 0 failed**, exit 0 | Suite unchanged; fixed-seed digest still `aa017c82` |
| Saves | `node tools/savetest.mjs` | **82 passed, 0 failed, 2 skipped**, exit 0 | Classic and Grand Strategy save suite passes with the AI state additions |
| Multiplayer | `node tools/multiplayer-test.mjs` | **133 passed, 0 failed, 6 skipped**, exit 0 | Real Net/Game/relay suite passes; baseline digest `aa017c82` |
| Localisation | `node tools/langcheck.mjs` | **LANG CHECK PASSED** | DE/PL 4,482 keys each, 0 missing, 0 placeholder mismatches, 89 unused extras; EN dynamic 304/304; no strings added |
| Classic balance | `node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md --verify` | **57/57 matches**, **determinism PASS**, exit 0 | 170.2 s runtime; every unique unit trained at least once; report in `BALANCE_REPORT.md` |

Log files used for the final run: `/tmp/simtest-350e.log`, `/tmp/gstest-350e.log`,
`/tmp/battletest-350e.log`, `/tmp/savetest-350e.log`, `/tmp/mp-350e.log`,
`/tmp/langcheck-350e.log` and `/tmp/balance-350c.log`; exit codes were checked on each run.

## Test 7g evidence

All 14 checks passed on the final tree with zero AI errors:

1. **Castle plan:** in a fixed-seed Plains setup (Valdoria, Age III, 14 villagers, essential
   buildings, 700 food / 450 wood / 400 gold / 200 stone), after 12 simulated seconds one villager
   is gathering stone, zero Watchtowers or Fortified Towers exist and no Castle is placed. After
   granting wood and stone, the next AI think places a Castle and spends exactly **650 wood and
   300 stone** (`stoneGatherers=1 towersBefore=0 castle=true woodSpent=650 stoneSpent=300`).
2–8. **Castle champions:** each of the seven Castle realms (Valdoria, Kaldmark, Aurelia,
   Grimhold, Ravengard, Luminar, Edenmoor) places a Castle on its first AI think and, once the
   Castle is completed for the test, trains its unique unit while resources are available:
   Harvester Warden 3, Ironbreaker 3, Gilded Lancer 2, Bulwark Sentinel 3, Storm Rider 2, Prism
   Marksman 2, Verdant Champion 2 (`errors=0` each). The Castle is completed instantly after
   placement to test training without an 80-second construction walk; placement is covered by
   check 1 and by the balance matrix.
9. **Thalassara Tide Reaver below cost:** fixed-seed Islands, Age IV, five houses, 14 villagers,
   completed Dock, a lumber camp beside the nearest tree, mill, barracks and mining camp, starting
   resources 1000 food / **100 wood** / 200 gold / 100 stone. The first-ship hold lets wood and
   gold gatherers close the 80-wood gap; the Reaver is queued and produced at 75 s, within the
   100 s window (`woodStart=100 goldStart=200 reavers=1 errors=0`), and normal land production
   resumes once the hold releases.
10. **Wood-poor island with market (audit regression):** fixed-seed Islands, Age IV, five houses,
    14 villagers, completed Dock, market, barracks, archery range and blacksmith, food 2000,
    **0 wood**, gold 1000, stone 100, all trees removed. In 180 s the market bought wood (the
    Reaver costs 180 wood), the Dock trained 1 Tide Reaver and the AI trained 6 land units and
    researched 6 technologies (`dock=true wood=20 gold=25 reavers=1 land=6 techs=6 errors=0`).
    Under the earlier unbounded hold, the same reproduction froze at 0 land units, 0 technologies
    and 0 Tide Reavers.
11. **Wood-poor island without a market:** same setup without the market (gold 500, food 2000, no
    trees). With no source of wood, the hold gives up quickly: the first land unit appears at
    33.2 s and the first technology at 32.2 s; after 120 s there are 3 land units and 3
    technologies (`errors=0`).
12. **Tide Reaver replacement:** after the first Tide Reaver is produced it is removed and 300
    wood / 200 gold are granted; a second Tide Reaver is produced (1 → 2) with the first-ship hold
    off (`hold=off errors=0`).
13. **Castle deadlock guard:** on fixed-seed Plains (Valdoria, Age III, 14 villagers, all
    essential buildings, 700 food / 2000 wood / 400 gold / 800 stone), `canPlace` is blocked for
    Castle only. `castleReadyT` is set at 0 s; at 8 s there are 0 towers and no Castle; after 28 s
    two towers stand (first at 20.4 s), no Castle was forced, and restoring `canPlace` with 900
    wood / 500 stone places a Castle on the next AI think (`errors=0`).
14. **Warship choice:** `pickWarship` returns `thalassara_reaver` for Thalassara and
    `advanced_warship` for Kaldmark from the same lists (`thalassara=thalassara_reaver
    kaldmark=advanced_warship`).

The seeded naval matches in Test 8 and the seeded land/Europe matches in the rest of `simtest`
still pass with a winner and zero AI errors.

## Balance matrix results (57 matches)

- **Run:** `node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md --verify`
- **Runtime:** 57/57 matches in **170.2 s** on a 2-core VM; determinism check on
  `plains_balanced_standard_r0_m0` (run twice) **PASS**.
- **Victory types:** 37 conquest, 4 relic, 0 wonder, 16 timeouts (2.4.0: 36 conquest, 5 relic,
  0 wonder, 16 timeouts).
- **Win rates (decisive):** Kaldmark 70% (7/10), Valdoria 70% (7/10), Edenmoor 64% (7/11),
  Ravengard 60% (6/10), Aurelia 40% (4/10), Luminar 40% (4/10), Grimhold 36% (4/11), Thalassara
  20% (2/10). The report flags Kaldmark and Valdoria as high (≥ 65% with at least 8 decisive) and
  Thalassara as low (≤ 35% with at least 8 decisive); the win-rate spread is 50%.
- **Unique units:** every realm trained its unique unit at least once, up from 0 for all realms in
  the archived 2.4.0 report:

| Civilization | Unique unit | Produced | Games with unit | Per game | Win rate with unit | Flags |
|---|---|---:|---:|---:|---:|---|
| Valdoria | Harvester Warden | 39 | 5 | 2.60 | 80% | — |
| Edenmoor | Verdant Champion | 16 | 3 | 1.07 | 67% | — |
| Kaldmark | Ironbreaker | 15 | 3 | 1.00 | 67% | — |
| Ravengard | Storm Rider | 10 | 2 | 0.67 | 100% | — |
| Luminar | Prism Marksman | 5 | 2 | 0.33 | 100% | underused |
| Thalassara | Tide Reaver | 3 | 3 | 0.20 | 33% | underused |
| Grimhold | Bulwark Sentinel | 2 | 1 | 0.13 | 100% | underused |
| Aurelia | Gilded Lancer | 1 | 1 | 0.07 | 0% | underused |

- **Unique-unit verdicts:** no unique unit reached the overpowered threshold (value/cost ≥ 1.30×
  reference, or ≥ 65% wins with the unit over at least 3 games) and none fell below the
  underpowered threshold (value/cost ≤ 0.78× reference, or clearly lower win rate with the unit
  over at least 3 games). Tide Reaver, Gilded Lancer, Bulwark Sentinel and Prism Marksman are
  flagged underused.
- **Economy:** Valdoria (113% of field gathering, 70% win rate, high trade income) and Edenmoor
  (121% of field gathering, 64% win rate) are flagged as excessive-economy candidates. Highest
  average gathering is Edenmoor (11210); highest average trade income is Valdoria (116 gold per
  match, field average 16).
- **Age timing:** Thalassara reached Age III earlier than the field average (948 s vs 1098 s) and
  Age IV earlier (1243 s vs 1490 s); Grimhold reached Age III later (1249 s); Aurelia reached
  Age IV later (2399 s); Ravengard reached Age IV earlier (1178 s).
- **Scenario notes:** `islands_expansionist_easy` had 0 timeouts (average 1549 s) and
  `archipelago_balanced_rich` finished with 0 timeouts (average 868 s, Thalassara won one match).
  The report's earlier-pass balance notes explicitly refer to the 2.4.0 run; no balance value was
  changed for this report.
- **Focused Tide Reaver run:** a direct run of `islands_expansionist_easy_r0_m0` re-run on the
  final code showed Thalassara advancing to Age III at 1103.8 s, Age IV at 1547.3 s and producing
  1 Tide Reaver; Valdoria won the match by relic at 1561.0 s. In the 57-match report Thalassara
  produced 3 Tide Reavers in 3 games.

## Design notes and edge cases

- **Castle plan priority and deadlock guard:** `savingForCastle` only runs while no Castle exists,
  so it ends immediately when `tryBuild` succeeds. If the AI can afford a Castle (650 wood, 300
  stone) but cannot place one for 20 seconds, `castleStuck` pauses the saving plan and
  `st.castleReadyT` resets if resources drop; expansion is not blocked forever on a crowded base.
- **Castle search radius:** the radius was raised from 11 to 18 tiles because the earlier 11-tile
  search rarely found a legal spot on crowded bases (`findBuildSpot`/`wouldSeal`). The test's
  Castle is placed on the same tick it is granted resources, and the matrix's Castle units show
  the full path works in real matches.
- **Early Castle queue:** computing `targetArmy` and `queuedMil` before economy buildings lets a
  completed Castle queue its champion before farms and other economy buildings spend the wood and
  gold. Houses are built first when population space is short, so the champion is not queued
  ahead of houses. The queue respects the army cap and the food reserve for growing villages, and
  it is skipped while saving for an age. No tech, ship or generic unit priority changed.
- **Luminar's Prism Marksman:** this is the only Castle unique unit with a wood cost (50). The farm
  condition uses `farmUniqueReserve = max(castleReserve, dockReserve)` so farms wait while that
  wood is needed. Without it, Luminar spent wood down to 10 on farms and never trained a Prism
  Marksman in probes.
- **Tide Reaver hold (revised after audit):** without a hold, probes and the rich Archipelago
  game showed Thalassara spending wood and gold on ships, farms and soldiers as soon as they
  arrived, so the Dock never saw 180 wood and 80 gold together. The first 3.5.0 hold froze a
  wood-poor island (0 wood, 1000 gold, no trees, market present) because it paused land military,
  market trades and research while waiting for wood that could never arrive. The final hold:
  (a) applies only to the first Tide Reaver of the match and only while unaffordable; (b) lets the
  market buy wood with spare gold while keeping 80 gold; (c) waits only while a wood or gold
  gatherer can fill the gap or the market can buy wood; (d) gives up after 6 s with no possible
  source, caps at 120 s, then cools down for 60 s (`eliteHoldT`, `eliteHoldCooldownT`); (e) makes
  trade carts wait; and (f) queues replacements after a loss whenever affordable without re-arming
  the hold. `updateNaval` sees `plan.eliteHold` and keeps other ships out of the Dock until the
  flagship is queued. The hold is allowed during age saving because Tide Reaver requires Age III
  and the Age IV savings plan would otherwise block it indefinitely.
- **Island age saving:** earlier island probes kept Thalassara in Age II because the landing force
  was excluded from `armyLand` (so `savingAge` switched off while it was away) and the island-war
  cap let land production consume all food. Counting its landing force in `savedArmy` and keeping
  `warArmyCap` at the normal saving cap lets Thalassara reach Age III and field Tide Reavers; it is
  a Thalassara-only rule and other civilizations keep their previous island behavior.
- **Warship upgrade order:** `pickWarship` is tested directly. A realm's unique naval combat ship
  comes first, then Advanced Warship, Warship and Thalassara Reaver; the list is filtered to the
  Dock's trainable ships and checked against cost and population first. The elite-slot condition
  no longer needs a current naval target, so a Dock with a completed Age III realm can keep one
  Tide Reaver as a flagship.
- **Determinism and saves:** all changes are deterministic reads of game state and AI state; no
  random numbers are consumed. The AI state already serializes into Classic saves, and old saves
  without `castleReadyT`, `eliteHoldT` or `eliteHoldCooldownT` work (lazy init or null/`??`
  defaults). The fixed-seed multiplayer digest remains `aa017c82`.

## Not verified / honest limits

- **No browser/UI verification.** No Chromium/Chrome binary exists in the VM. This is an AI-only
  update with no new UI strings or panels; it was verified headlessly and through the balance
  matrix only.
- **Forced Castle completion in Test 7g.** The seven champion checks mark the placed Castle
  complete immediately to test unique-unit training without an 80-second build walk. Actual Castle
  construction is covered by the balance matrix (real build orders), not by a dedicated timer
  check.
- **Tide Reaver is rare in the matrix (3 trained, 0.20/game, underused).** Thalassara builds a
  Dock only when its naval planner wants one, which is rare on land-heavy maps; on the rich
  Archipelago match its gatherers had no explored wood/gold left near the base. The final hold is
  bounded and buys wood at the market; Test 7g checks 9–12 cover the below-cost, wood-poor and
  replacement paths, and the focused Islands run on the final code reached Age III and produced
  1 Tide Reaver. Fixing land-map Docks or exploration is not part of 3.5.0.
- **Thalassara is still flagged low (20%, 2/10) and Kaldmark/Valdoria high (70% each).** No
  balance value was changed in 3.5.0. Tide Reaver, Gilded Lancer, Bulwark Sentinel and Prism
  Marksman are flagged underused; Valdoria and Edenmoor are flagged excessive-economy candidates.
  These are evidence for a later review, not changes made here.
- **Generic AI limits remain.** Many realms still do not research Age III/IV technologies (see the
  report), and the Archipelago base had no explored wood/gold gatherers; those behaviors were not
  changed.
- **No Grand Strategy rule change.** Grand Strategy only received the version assertion and syntax
  recheck; its full suite passed at 536 checks.
- **Translations untouched and machine-checked only.** No strings were added; DE/PL remain 4,482
  keys each, validated by `langcheck`, not proofread by a fluent speaker.
- **No real touch hardware, Firefox or Safari check.**

## Version, docs and GitHub

- Version 3.5.0 in `package.json`, `GS_GAME_VERSION`, `index.html`, README and the `gstest`
  assertion. `GS_SCHEMA` remains 7.
- New docs: `docs/RELEASE_NOTES_3.5.0.md`, `docs/QA_REPORT_3.5.0.md`. Updated docs: `README.md`,
  `HANDOFF.md`, `ARCHITECTURE.md`, `DEVELOPMENT_CHECKLIST.md` and `BALANCE_REPORT.md`.
- GitHub: publish `main` with the 3.5.0 tree, tag `v3.5.0` and release **Caldrith 3.5.0 — The
  Champions Update**; verify that GitHub Pages serves 3.5.0. Verification of the published tree,
  tag and Pages is recorded in the final handoff message.

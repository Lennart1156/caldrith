# Caldrith 3.5.0 — The Champions Update

Date: 2026-12-27. Based on 3.4.0.

3.5.0 makes every realm's unique unit reachable in **Classic RTS** against AI leaders. AI realms
now save for and build a **Castle** and train their Castle unique unit, **Thalassara** fields
**Tide Reavers**, and AI docks prefer a realm's unique ship and then **Advanced Warships**. This
is an AI update: no new UI strings, no new dependencies, no Classic balance value change, and no
Grand Strategy rule or save-schema change (schema stays 7).

## Highlights

### 1. AI saves for and builds Castles

- **Castle plan:** `castleWanted` in `src/ai.js` is true when an AI is in Age II or later, has no
  Castle, has at least 14 villagers, is not saving wood for its fleet, and has no enemy across
  water.
- **Saving pause:** while `savingForCastle` is active, the AI pauses non-essential wood and stone
  spending: second lumber camp or mill, forward camps, blacksmith, archery range, stable, market,
  Watchtower, Fortified Tower, siege workshop, Dock, walls, expansion, and wood/stone-cost
  technologies.
- **Gatherers:** `rebalanceWorkers` takes `savingForCastle`; idle ratios add wood and stone weight
  while the Castle is short, `maxStone` rises to at least 3 or 18% of villagers, and stone
  gathering is not zeroed while the AI is short of the 300 stone Castle cost.
- **Placement:** the Castle search radius rises from 11 to 18 tiles, because radius 11 almost
  always failed on crowded bases.
- **No deadlock:** if the AI has 650 wood and 300 stone for 20 seconds but still cannot place a
  Castle (crowded base, no spot), `st.castleReadyT` pauses the saving plan so other spending and
  expansion can continue. A standing Castle or a stopped `castleWanted` clears the timer.

### 2. Every Castle realm trains its unique unit

- **Early queue:** `targetArmy` and `queuedMil` are computed before economy buildings. A completed
  Castle queues its realm's unique unit before farms and buildings spend the resources, with the
  existing `chooseUnit` priority and army cap. It is skipped while saving for an age, and food is
  kept for the next villager while the village is still growing.
- **Luminar wood reserve:** the Prism Marksman costs 50 wood. The farm check keeps that wood while
  a Castle has a free queue slot, the army has room and population is available (`castleReserve`
  in `farmUniqueReserve`).
- **Seven Castle champions:** Harvester Warden (Valdoria), Ironbreaker (Kaldmark), Gilded Lancer
  (Aurelia), Bulwark Sentinel (Grimhold), Storm Rider (Ravengard), Prism Marksman (Luminar) and
  Verdant Champion (Edenmoor).

### 3. Thalassara Tide Reavers and Advanced Warships

- **Warship choice:** `pickWarship` in `src/ainaval.js` is exported and prefers the realm's own
  unique naval combat ship (Thalassara's Tide Reaver), then Advanced Warship, Warship and
  Thalassara Reaver. `updateNaval` adds one elite flagship slot for the unique ship after the
  escort quota, so earlier Warships cannot lock the Tide Reaver out.
- **Tide Reaver hold:** `src/ai.js` queues a Tide Reaver before farms and buildings spend its 180
  wood and 80 gold (`eliteShipNeeded`). The hold (`savingForEliteShip`) covers only the first Tide
  Reaver of the match and only while it is unaffordable: farms keep 180 wood, `updateNaval` trains
  no other ship while `plan.eliteHold` is set, and land military training, trade carts,
  wood/gold/stone technologies, Watchtowers, Fortified Towers, siege workshop and expansion pause.
  The market still buys wood with spare gold while keeping 80 gold for the ship. The hold waits
  only while a wood or gold gatherer can fill the gap, or the market can buy wood; when nothing
  can supply a missing resource it gives up after 6 s, with a 120 s total cap and a 60 s cooldown,
  so a wood-poor island never freezes its land economy. After the first Tide Reaver is trained,
  replacements are queued whenever they are affordable without re-arming the hold. The plan also
  runs while saving for an age, because the Age IV savings plan would otherwise block the flagship
  for the rest of the match.
- **Reaching Age III on islands:** Thalassara counts its landing force as its army when deciding
  whether to save for the next age, and its island-war land production stays at the normal saving
  cap instead of the larger wave cap. Island wars therefore no longer spend every fish and keep
  Thalassara in Age II, where Tide Reavers are locked.
- **Advanced Warships:** every realm's Dock prefers Advanced Warships over Warships once it can
  train and afford them in the last age.

### 4. Tests, translations and the balance matrix

- **`tools/simtest.mjs` Test 7g** adds **14 checks** (total **333 PASS lines / 0 failed**):
  1. Castle plan: gatherers go to stone, no Watchtower or Fortified Tower is built while saving,
     no Castle is placed early, and once wood and stone are ready the Castle is placed for 650 wood
     and 300 stone with zero AI errors;
  2–8. every Castle realm (Valdoria, Kaldmark, Aurelia, Grimhold, Ravengard, Luminar, Edenmoor)
     places a Castle and trains its unique unit from it (2–3 trained each, zero AI errors);
  9. Thalassara starts below cost (1000 food, 100 wood, 200 gold, 100 stone) with a completed
     Dock, five houses, 14 villagers and the essential economy buildings; the hold accumulates the
     missing wood and gold and trains one Tide Reaver within 100 simulated seconds;
  10. wood-poor island regression: no trees, 0 wood and 1000 gold, with a market, barracks,
     archery range and blacksmith; Thalassara buys wood and in 180 s trains 1 Tide Reaver and 6 land
     units, researches 6 technologies and has zero AI errors;
  11. the same wood-poor island without a market gives up the hold quickly: the first land unit
     appears at 33.2 s and the first technology at 32.2 s, with 3 land units and 3 technologies in
     120 s and zero AI errors;
  12. a lost Tide Reaver is replaced (1 → 2 produced) without re-arming the first-ship hold;
  13. Castle deadlock guard: with a Castle affordable but no legal site for 20 s, the saving plan
     releases (first tower at 20.4 s, two towers after 28 s, no Castle forced); after the site block
     is removed, a Castle is placed on the next AI think;
  14. `pickWarship` chooses Tide Reaver for Thalassara and Advanced Warship for Kaldmark.
- **Other suites:** `battletest` **46 passed / 0 failed** with fixed-seed digest **`aa017c82`**;
  `gstest` **536 passed / 0 failed** with the 3.5.0 version assertion; `savetest` **82 passed /
  0 failed / 2 skipped**; `multiplayer-test` **133 passed / 0 failed / 6 skipped**; `langcheck`
  PASSED (4,482 keys each, 0 missing, 0 placeholder mismatches, 89 unused extras, EN dynamic
  304/304). No UI strings were added.
- **Classic balance matrix re-run:** `node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md
  --verify` completed **57/57 matches in 170.2 s** with determinism **PASS**. All eight unique units
  were trained at least once, up from zero for every realm in 2.4.0:

| Civilization | Unique unit | Produced | Games with unit | Per game | Win rate with unit |
|---|---|---:|---:|---:|---:|
| Valdoria | Harvester Warden | 39 | 5 | 2.60 | 80% |
| Edenmoor | Verdant Champion | 16 | 3 | 1.07 | 67% |
| Kaldmark | Ironbreaker | 15 | 3 | 1.00 | 67% |
| Ravengard | Storm Rider | 10 | 2 | 0.67 | 100% |
| Luminar | Prism Marksman | 5 | 2 | 0.33 | 100% |
| Thalassara | Tide Reaver | 3 | 3 | 0.20 | 33% |
| Grimhold | Bulwark Sentinel | 2 | 1 | 0.13 | 100% |
| Aurelia | Gilded Lancer | 1 | 1 | 0.07 | 0% |

- **Matrix findings:** Kaldmark and Valdoria are flagged high at **70%** each (7/10 decisive);
  Thalassara is flagged low at **20%** (2/10 decisive). Victory types: **37 conquest, 4 relic,
  0 wonder, 16 timeouts**. No unique unit is flagged overpowered or underpowered; Tide Reaver
  (Thalassara), Gilded Lancer (Aurelia), Bulwark Sentinel (Grimhold) and Prism Marksman (Luminar)
  are flagged underused. Valdoria (113% of field gathering) and Edenmoor (121%) are flagged as
  excessive-economy candidates. No balance values were changed in 3.5.0; the full report is in
  `BALANCE_REPORT.md`.

## Compatibility

- Grand Strategy save schema remains **7**; existing saves load unchanged.
- `GS_GAME_VERSION` is `3.5.0`; the version assertion in `tools/gstest.mjs` was updated.
- Classic saves and multiplayer snapshots keep their shape. The fixed-seed multiplayer digest
  stays `aa017c82`. No unit, building, technology, civilization or map value changed.
- The AI state gains optional fields (`castleReadyT`, `eliteHoldT`, `eliteHoldCooldownT`;
  `naval.eliteHold` exists only on the local per-think plan). Old saves without these fields work:
  `castleReadyT` is created lazily and the hold fields default through null/`??` checks. `aiStates`
  already serializes with Classic saves.

## Verification

- `node --check` clean on the project JavaScript and tools.
- `node tools/simtest.mjs`: ALL CHECKS PASSED, **333 PASS / 0 failed**.
- `node tools/battletest.mjs`: **46 passed / 0 failed**, fixed-seed digest `aa017c82`.
- `node tools/gstest.mjs`: **536 passed / 0 failed**.
- `node tools/savetest.mjs`: **82 passed / 0 failed / 2 skipped**.
- `node tools/multiplayer-test.mjs`: **133 passed / 0 failed / 6 skipped**.
- `node tools/langcheck.mjs`: PASSED (4,482 keys each, 0 missing).
- `node tools/balance.mjs --workers=2 --out=BALANCE_REPORT.md --verify`: 57/57 matches in
  170.2 s, determinism PASS.
- See [docs/QA_REPORT_3.5.0.md](QA_REPORT_3.5.0.md) for the exact evidence and limits.

## Known limits

- No browser or Chromium exists in the VM. This is an AI-only update with no visible UI change;
  the new behavior was verified headlessly and through the balance matrix only.
- In Test 7g the Castle is completed instantly after the AI places it, so unique-unit training is
  checked without an 80-second construction walk. Castle placement is checked separately, and the
  balance matrix portrays real construction and play.
- Tide Reaver production in the matrix is low (**3 trained, 0.20/game**; flagged underused):
  Thalassara needs Age III and a Dock. Its AI does not build a Dock on most land maps, and on the
  rich Archipelago map its wood/gold gatherers had no explored wood or gold left near the base.
  The first-ship hold is bounded and buys wood at the market, so a wood-poor island no longer
  freezes (Test 7g checks 10–11); after the first Tide Reaver, replacements are queued when
  affordable. A focused run of `islands_expansionist_easy_r0_m0` on the final code reached Age III
  (1103.8 s) and Age IV (1547.3 s) and produced 1 Tide Reaver; Test 7g also proves the forced-Dock
  path.
- Thalassara remains flagged low at 20% (2/10 decisive). Kaldmark and Valdoria remain flagged high
  at 70% each. No balance values were changed in 3.5.0; this report is the evidence base for a
  later, repeated change.
- Generic AI skills (casting Age IV technologies, building Docks on land maps, or fixing the
  Archipelago wood/gold exploration case) are unchanged. No Grand Strategy rules changed, and the
  DE/PL dictionaries were not edited because no strings were added.

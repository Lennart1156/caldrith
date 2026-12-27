# Caldrith 3.4.0 — The Muster Update

Date: 2026-12-26. Based on 3.3.0.

3.4.0 adds **garrison rest** and **AI tower defenders** to **Classic RTS**. Wounded units recover
health inside towers, castles and Town Centers, and defensive AI leaders now man threatened towers
and release the soldiers when the area is quiet. No new dependencies, no build step, no active
Classic balance value change (the previously unused `BALANCE.garrisonHeal` is now 2) and no Grand
Strategy save-schema change (schema stays 7).

## Highlights

### 1. Units recover health inside buildings

- **Garrison rest:** units inside a completed Watchtower, Fortified Tower, Castle or Town Center
  recover **2 health per second** (`BALANCE.garrisonHeal = 2`), up to their maximum health.
- This covers garrisoned soldiers and villagers sheltered in a Town Center. Units outside buildings
  and passengers on transport ships do not heal from this effect.
- Recovery is deterministic in `updateBuildings` in `src/sim.js`. It uses the existing health and
  cargo fields, so saves and multiplayer snapshots keep the healing state without a format change.
- **Panel text:** the tower and Town Center command panels show `Units inside recover 2 health per
  second.` with the value from `BALANCE.garrisonHeal`.

### 2. Defensive AI leaders man their towers

- **Threat check:** `towerThreatNear` in `src/ai.js` reports a threat when a visible enemy soldier is
  within 6 tiles of an own completed Watchtower, Fortified Tower or Castle, or when the building was
  hit in the last 3 seconds.
- **Half-garrison:** defensive AI leaders (`pers.wall > 0.6`) send eligible soldiers within 4 tiles
  into the tower, up to a defensive half-garrison: **Watchtower 2, Fortified Tower 3, Castle 4**.
  This keeps most of the AI army in the field.
- **No overfill:** soldiers already walking in on an `enter` order toward that building count as
  incoming against the half-garrison cap, so repeated AI thinks cannot fill the tower past 2 / 3 / 4.
- **Hold and release:** the AI keeps the garrison for 20 seconds after the last threat, then sends
  the soldiers back outside silently once the area is quiet. Hold timers live in the AI state
  (`st.garrisonHold`) and serialize with saves.
- **No cancelled entries:** a shared `onEnterOrder` check keeps units with an `enter` order out of AI
  army orders, the incoming count and the helper's candidate loop, so a soldier walking into a tower
  is not pulled away by a new attack-move order.
- **Other leaders unchanged:** only defensive AI leaders use garrisons. Aggressive, balanced, economic
  and expansionist leaders leave tower garrisons to the player, so their seeded matches keep their
  previous outcome.

### 3. Tests and translations

- `tools/simtest.mjs` adds **Test 7f** with 8 checks:
  1. the rest rate is a positive tunable value;
  2. wounded soldiers heal inside a Watchtower up to full health, a full-health unit stays at max
     health, and a wounded unit outside does not heal;
  3. a wounded villager recovers while sheltered in the Town Center;
  4. a quiet AI Watchtower stays empty;
  5. a threatened AI Watchtower gets a defensive half-garrison of 2 soldiers with an attack bonus,
     and its cargo never exceeds 2 during 15 simulated seconds;
  6. the garrison stays inside, still at 2, while a held enemy ram remains near;
  7. the exact two garrisoned archers come back out alive and outside after the enemy leaves;
  8. a Fortified Tower takes 3 soldiers and a Castle takes 4 as their half-garrison, never more.
  Total: **319 PASS lines / 0 failed**, all seeded AI-vs-AI matches pass.
- One new English key (`Units inside recover {rate} health per second.`) is translated in German and
  Polish. `langcheck` passes with 4,482 keys each, 0 missing and 0 placeholder mismatches;
  `tools/langkeys.json` was re-emitted.
- `tools/battletest.mjs` stays at **46 passed / 0 failed** with fixed-seed digest **`aa017c82`**.

## Compatibility

- Grand Strategy save schema remains **7**; existing saves load unchanged.
- `GS_GAME_VERSION` is `3.4.0`; the version assertion in `tools/gstest.mjs` was updated.
- Classic saves and multiplayer snapshots keep their shape. `BALANCE.garrisonHeal` was an existing
  unused balance value (0) and is now 2; no unit, building, technology, civilization or map value
  changed.
- Existing AI state objects without `garrisonHold` load unchanged; the helper creates the map when a
  defensive AI first uses a garrison.

## Verification

- `node --check` clean on the project JavaScript and tools.
- `node tools/simtest.mjs`: ALL CHECKS PASSED, **319 PASS / 0 failed**.
- `node tools/battletest.mjs`: **46 passed / 0 failed**, fixed-seed digest `aa017c82`.
- `node tools/gstest.mjs`: **536 passed / 0 failed**.
- `node tools/savetest.mjs`: **82 passed / 0 failed / 2 skipped**.
- `node tools/multiplayer-test.mjs`: **133 passed / 0 failed / 6 skipped**.
- `node tools/langcheck.mjs`: PASSED (4,482 keys each, 0 missing).
- See [docs/QA_REPORT_3.4.0.md](QA_REPORT_3.4.0.md) for the exact log and limits.

## Known limits

- No browser or Chromium exists in the VM. The new recovery text in the tower and Town Center
  command panels was not viewed in a browser; it was checked by language tests and headless code
  inspection only.
- Only defensive AI leaders man towers. Aggressive, balanced, economic and expansionist leaders do
  not use garrisons; this keeps their existing matches and balance stable.
- Healing applies to units inside buildings, not transport ship passengers. There is still no map
  badge showing a garrison count.
- No Grand Strategy rules changed and no Classic balance matrix or profiler was re-run.
- Only the new recovery string was reviewed for coverage and placeholders, not by a fluent speaker.

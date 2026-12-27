# Caldrith 3.4.0 — QA Report

Date: 2026-12-26
Environment: Linux cloud VM, Node.js v24.22.1, no browser available (no Chromium/Chrome binary).

## Scope

The Muster Update adds garrison rest and AI tower defenders to Classic RTS:

- **Garrison rest:** `BALANCE.garrisonHeal` changes from the unused value 0 to 2 HP per second.
  `updateBuildings` in `src/sim.js` heals every living unit in a completed building's cargo (tower
  and castle garrisons, and Town Center shelter) up to `maxHp`. Outside units and transport ship
  passengers do not heal from this effect.
- **AI tower defenders:** `towerThreatNear` and `aiManageGarrisons` in `src/ai.js`. Defensive AI
  leaders (`pers.wall > 0.6`) send eligible soldiers within 4 tiles into a threatened Watchtower,
  Fortified Tower or Castle (visible enemy within 6 tiles or a hit in the last 3 seconds), up to a
  half-garrison (Watchtower 2, Fortified Tower 3, Castle 4). Soldiers already walking in on an
  `enter` order toward that building count as incoming against the cap, so repeated AI thinks cannot
  overfill it. The garrison holds for 20 seconds after the threat and is released silently when the
  area is quiet. A shared `onEnterOrder` check keeps entering units out of the AI army list, the
  incoming count and the candidate loop.
- **UI and i18n:** tower and Town Center command panels show
  `Units inside recover {rate} health per second.` using `BALANCE.garrisonHeal`; one new English key
  appended to `src/lang/de.js` and `src/lang/pl.js`; `tools/langkeys.json` re-emitted.

No active Classic balance value, Grand Strategy rule or save schema (stays 7) changed; the
previously unused `BALANCE.garrisonHeal` is now 2 instead of 0.

## Suites run on the final tree

| Suite | Command | Result | Evidence |
|---|---|---|---|
| Syntax | `node --check src/*.js src/grandstrategy/*.js src/renderer3d/*.js tools/*.mjs` | Clean, exit 0 | Run after the last code and version edits |
| Classic simulation | `node tools/simtest.mjs` | **ALL CHECKS PASSED**, exit 0, **319 PASS lines / 0 failed** | Test 7f adds 8 garrison-rest and AI-tower-defender checks; all seeded AI-vs-AI matches pass |
| Grand Strategy | `node tools/gstest.mjs` | **536 passed, 0 failed**, exit 0 (`GS_TEST_RESULT PASS`) | Includes the 3.4.0 version and schema 7 assertion |
| Classic battle and helpers | `node tools/battletest.mjs` | **46 passed, 0 failed**, exit 0 | Suite unchanged; pre-3.0.0 fixed-seed digest still `aa017c82` |
| Saves | `node tools/savetest.mjs` | **82 passed, 0 failed, 2 skipped**, exit 0 | Classic and Grand Strategy save suite unchanged and passing |
| Multiplayer | `node tools/multiplayer-test.mjs` | **133 passed, 0 failed, 6 skipped**, exit 0 | Real Net/Game/relay suite passes with the AI and healing changes |
| Localisation | `node tools/langcheck.mjs` | **LANG CHECK PASSED** | DE/PL 4,482 keys each, 0 missing, 0 placeholder mismatches, 89 unused extras; EN dynamic 304/304 |

Log files used for the final run: `/tmp/simtest-340.log`, `/tmp/gstest-340.log`,
`/tmp/battletest-340.log`, `/tmp/savetest-340.log`, `/tmp/mp-340.log` and `/tmp/langcheck-340.log`;
exit codes were checked on each run.

## Test 7f evidence

1. `BALANCE.garrisonHeal` is positive (`rate=2`).
2. A wounded swordsman (30 HP) and archer (20 HP) inside a Watchtower heal by 10 HP in 5 simulated
   seconds, a full-health spearman stays at 60/60, a wounded swordsman outside stays at 30 HP, and
   both wounded soldiers stop at their maximum health after 60 more seconds.
3. A wounded villager (10 HP) ordered into a Town Center takes shelter and heals by 10 HP in 5
   simulated seconds.
4. A defensive AI with a quiet Watchtower keeps the tower empty for 5 seconds and logs no AI errors.
5. A held enemy ram placed 4 tiles from the tower is left in place for a fixed 15 simulated seconds
   while the defensive AI thinks repeatedly. The Watchtower ends with cargo 2, its peak cargo over
   the whole probe is 2 (incoming soldiers counted, so no overfill), and the garrison adds attack
   (`bonus=6` for two archers, +3 each). The 15-second probe would fail on the earlier code, which
   reached cargo 4.
6. After 22 more simulated seconds with the ram still near, the tower still holds 2 archers, peak
   cargo stays 2, and the ram is still alive (`ramHp=4819`, tower at full health `towerHp=800`).
7. After the ram is removed, the AI releases the exact two garrisoned archer IDs once the hold
   expires (20.2 simulated seconds); both are alive and outside, the tower cargo is empty.
8. The same half-garrison probe with a Fortified Tower and a Castle (8 nearby archers each) ends at
   `fort=3/3` and `castle=4/4`; neither building's cargo ever exceeds its target of 3 or 4.

The four seeded naval AI-vs-AI matches in Test 8 (seeds 777 and 2026 on Islands, seeds 777 and 1234
on Archipelago) all end in conquest with a winner, zero AI errors, launched invasions and landings on
the enemy home island. Non-defensive leaders do not call `aiManageGarrisons`, so their seeds
(2026, 777 Archipelago, 1234 Archipelago) produce the same winners and times as 3.3.0; the Islands
seed 777 match with a defensive leader also passes.

## Design notes and edge cases

- **Healing scope:** `updateBuildings` loops only completed buildings (`b.done`), so units cannot
  heal inside an unfinished building; entering a tower already requires `b.done`. The loop includes
  both tower garrisons and Town Center shelter because both use `building.cargo` with
  `unit.garrison`. Transport ships are units, not buildings, so their cargo does not heal.
- **Maximum health:** healing uses `Math.min(maxHp, hp + rate * dt)`, so full-health units are
  unchanged and no unit exceeds its maximum. Health is already saved and included in the state
  digest, so no protocol change is needed.
- **AI threat radius:** a visible non-villager, non-trade, non-scout enemy unit within 6 tiles, or a
  recent hit (`lastHitT` within 3 seconds), counts as a threat. This keeps distant marching armies
  from draining the AI field army into towers.
- **AI half-garrison cap:** the AI targets `ceil(cap / 2)` soldiers, which is 2 for a Watchtower,
  3 for a Fortified Tower and 4 for a Castle. Player orders can still fill the full capacity from
  3.3.0.
- **Incoming soldiers counted:** before the helper picks candidates, it counts the AI's own living,
  non-garrisoned units whose `enter` order targets that building as `incoming`. It then orders at
  most `target - cargo.length - incoming` more. Repeated AI thinks while soldiers are still walking
  cannot stack extra entrants; the Test 7f Watchtower probe peaks at 2 and the Fortified/Castle probe
  ends at 3/3 and 4/4.
- **AI release:** hold timers are stored in `st.garrisonHold`, part of the serialized AI state. Old
  saves without the field work because the helper creates it lazily. When a tower has no cargo the
  release call is skipped. `Game.act` now passes `action.silent` to `applyOrder`, so the AI's silent
  ungarrison order does not add a player-facing message.
- **Preventing cancelled entries:** a shared `onEnterOrder` helper marks units whose order is `enter`.
  `my.army`, the incoming count and the candidate loop all skip those units, so an AI soldier walking
  into a garrison is not re-ordered by the threat attack-move on the next think or picked twice.
- **Why defensive leaders only:** giving every AI personality tower garrisons changed seeded
  Archipelago matches into long stalemates. Restricting the behavior to defensive leaders kept all
  existing non-defensive seeds identical while defensive leaders still use the new mechanic.
- **Determinism:** candidate sorting uses distance then unit id; no random numbers are consumed by
  the AI garrison helper.

## Not verified / honest limits

- **No browser/UI verification.** No Chromium/Chrome binary exists in the VM. The recovery text in
  the tower and Town Center command panels was not seen in a browser.
- **Only defensive AI leaders use garrisons.** Aggressive, balanced, economic and expansionist AI
  leaders leave tower garrisons to the player.
- **No transport healing.** Passengers on transport ships do not recover health from garrison rest.
- **No map badge.** Garrisoned units are hidden and buildings have no count badge on the map; counts
  show in the selection and command panels.
- **No Grand Strategy rule change.** Grand Strategy only received the version assertion and syntax
  recheck; its full suite passed unchanged at 536 checks.
- **Translations machine-checked only.** The new DE/PL string was checked for coverage and
  placeholders, not proofread by a fluent speaker.
- **No Classic balance matrix or profiler re-run.** `BALANCE.garrisonHeal` was previously unused;
  no other Classic balance value changed.
- **No real touch hardware, Firefox or Safari check.**

## Version, docs and GitHub

- Version 3.4.0 in `package.json`, `GS_GAME_VERSION`, `index.html`, README and the `gstest`
  assertion. `GS_SCHEMA` remains 7.
- New docs: `docs/RELEASE_NOTES_3.4.0.md`, `docs/QA_REPORT_3.4.0.md`. Updated docs: `README.md`,
  `HANDOFF.md`, `ARCHITECTURE.md`, `DEVELOPMENT_CHECKLIST.md`.
- GitHub: publish `main` with the 3.4.0 tree, tag `v3.4.0` and release **Caldrith 3.4.0 — The
  Muster Update**; verify that GitHub Pages serves 3.4.0. Verification of the published tree, tag
  and Pages is recorded in the final handoff message.

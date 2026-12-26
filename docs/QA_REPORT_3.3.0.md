# Caldrith 3.3.0 — QA Report

Date: 2026-12-26
Environment: Linux cloud VM, Node.js v24.22.1, no browser available (no Chromium/Chrome binary).

## Scope

The Watchtower Update adds tower and castle garrisons to Classic RTS:

- **Tower garrisons:** `TOWER_GARRISON_TYPES` (derived from the keys of `BALANCE.towerGarrison`:
  watchtower, fortified_tower, castle) and `isGarrisonUnitType` (infantry, archer, cavalry) in
  `src/game.js`. `BALANCE.towerGarrison` sets capacities 4 / 6 / 8 and `BALANCE.towerGarrisonShare`
  sets the bonus share to 0.5. `canGarrisonUnit` is the shared pure eligibility check; `Game.canGarrison`,
  `garrisonReach`, `garrisonCapacity`, `enterGarrison`, `garrisonAttackBonus` and `detachFromArmy`
  handle entry, eligibility, bonus and army cleanup. `applyOrder` accepts `garrison` for these
  buildings; `updateEnterGarrison` in `src/sim.js` walks soldiers in; `updateBuildings` adds the bonus
  to the tower's projectile attack; `removeBuilding` kills the garrison and counts military losses;
  `removeUnit` strips a removed unit's id from building and unit cargo; `_ejectUnitFromBuilding` resets
  the soldier's guard position (`homeX`/`homeY`); `ungarrison` ejects soldiers to walkable land with an
  idle order and names the building.
- **Controls and UI:** `garrisonCandidates` in `src/ui.js` uses `canGarrisonUnit` and returns selected
  eligible soldiers when the building is own, completed and not full. `src/main.js` right-click and `src/input.js` touch tap send
  the `garrison` order. `src/ui.js` shows `Garrison: n / cap`, `Attack: base (+bonus)`, a Garrison
  command column with an **Ungarrison** button, and army hint sentences. `unitTaskName` shows
  `Entering the garrison` and `Taking shelter`.
- **Multiplayer digest:** `stateDigest` in `src/mp_protocol.js` appends `UC` tokens for non-empty unit
  cargo and `BC` tokens for non-empty building cargo. Empty cargo adds no tokens, so the pre-3.0.0
  fixed-seed digest stays `aa017c82`.
- **i18n:** eight new keys in English, German and Polish; `tools/langkeys.json` re-emitted.

No Classic balance value, Grand Strategy rule or save schema (stays 7) changed.

## Suites run on the final tree

| Suite | Command | Result | Evidence |
|---|---|---|---|
| Syntax | `node --check src/*.js src/grandstrategy/*.js src/renderer3d/*.js tools/*.mjs` | Clean, exit 0 | Run after the last code and version edits |
| Classic simulation | `node tools/simtest.mjs` | **ALL CHECKS PASSED**, exit 0, **311 PASS lines / 0 failed** | Test 7e adds 11 tower-garrison checks; all seeded AI-vs-AI matches pass |
| Grand Strategy | `node tools/gstest.mjs` | **536 passed, 0 failed**, exit 0 (`GS_TEST_RESULT PASS`) | Includes the 3.3.0 version and schema 7 assertion |
| Classic battle and helpers | `node tools/battletest.mjs` | **46 passed, 0 failed**, exit 0 | 2 new `garrisonCandidates` checks and 1 cargo-digest check covering building and unit cargo; pre-3.0.0 fixed-seed digest still `aa017c82` |
| Saves | `node tools/savetest.mjs` | **82 passed, 0 failed, 2 skipped**, exit 0 | Classic and Grand Strategy save suite unchanged and passing |
| Multiplayer | `node tools/multiplayer-test.mjs` | **133 passed, 0 failed, 6 skipped**, exit 0 | Real Net/Game/relay suite; digest change keeps the protocol baseline passing |
| Localisation | `node tools/langcheck.mjs` | **LANG CHECK PASSED** | DE/PL 4,481 keys each, 0 missing, 0 placeholder mismatches, 89 unused extras; EN dynamic 304/304 |

Log files used for the final run: `/tmp/simtest-330.log`, `/tmp/gstest-330.log`,
`/tmp/battletest-330.log`, `/tmp/savetest-330.log`, `/tmp/mp-330.log` and `/tmp/langcheck-330.log`;
exit codes were checked on each run.

## Tower garrison evidence (Test 7e)

1. Free build spots for two Watchtowers exist on the test map.
2. Only own land soldiers can enter a tower; villagers, siege engines, scouts, ships and foreign units
   are rejected. Capacities are Watchtower 4, Fortified Tower 6 and Castle 8, and Town Centers do not
   accept this order.
3. A swordsman and an archer accept a `garrison` order, walk to the Watchtower and enter; a villager
   ordered with them stays out. Cargo is 2 and the garrison bonus is +9 attack.
4. Five swordsmen ordered into a Watchtower result in cargo 4 and one soldier outside, alive and idle.
5. Destroying that Watchtower kills its 4 garrisoned soldiers, removes them from play and adds 4 to
   the owner's military losses; the outside soldier survives.
6. A garrisoned Watchtower fires a shot with attack 17 (base 8 + bonus 9).
7. A save/load round trip keeps both soldiers inside the tower, keeps `garrison = tower id` and keeps
   the attack bonus.
8. An `ungarrison` order puts both soldiers on walkable land with an idle order, empties the tower and
   logs a message that names the Watchtower.
9. A guard-stance soldier that was walking into the tower sets its guard post to the place where it is
   ungarrisoned, then engages an enemy placed next to that new post.
10. Deleting a garrisoned soldier directly through the `delete` action removes its id from the tower
    cargo and recalculates the attack bonus for the remaining soldier.
11. A real Fortified Tower holds 6 archers and a real Castle holds 8 swordsmen, each with the expected
    scaled attack bonus (18 and 44 in the test run).

`tools/battletest.mjs` also checks the pure selection helper: selected swordsmen and archers are
returned, while villagers, siege, scouts, ships, garrisoned units and foreign units are not; a full
tower returns no candidates. A further check confirms that changing building cargo or unit cargo
changes the multiplayer state digest.

## Design notes and edge cases

- **Order flow:** right-click and touch both send the existing `garrison` order. `applyOrder` checks
  ownership, completion and type, sends eligible soldiers with an `enter` order and lets the unit
  simulation walk them to the building. The capacity is checked again in `enterGarrison` when the
  soldier arrives, so an over-order cannot exceed the cap.
- **Combat:** `updateBuildings` computes `b.atk + g.garrisonAttackBonus(b)` for each defensive shot.
  Garrisoned units are skipped by the unit update, target acquisition, fog reveal and spatial hash, so
  they cannot be attacked or fight on their own.
- **Armies:** entering a garrison detaches the soldier from its field army so army selection and army
  positions only count active soldiers.
- **Destruction and cleanup:** `removeBuilding` already killed all cargo; it now also counts garrisoned
  military units in `stats.militaryLost` and `stats.militaryLostByType`. `removeUnit` strips the unit's
  id from every building and unit cargo list, so a network `delete` action cannot leave a stale slot.
  `_ejectUnitFromBuilding` resets `homeX`/`homeY` to the landing position, so guard-stance soldiers
  defend where they come out instead of their pre-garrison post.
- **Unreachable or removed target:** a soldier with an `enter` order becomes idle if the building is
  gone; if no path exists, the owner gets `{name} cannot reach the tower.` and the soldier becomes idle.
- **Digest compatibility:** cargo tokens are added only for non-empty cargo lists. The fixed-seed
  baseline digest remains `aa017c82`; the new cargo-digest check proves that changing cargo now changes
  the digest.

## Not verified / honest limits

- **No browser/UI verification.** No Chromium/Chrome binary exists in the VM. Right-click garrisoning,
  touch tapping on a tower, the garrison count, the `Attack: base (+bonus)` display, the Ungarrison
  button, the hint sentences and the task text were not seen in a browser.
- **No map badge.** Garrisoned units are hidden and buildings get no count badge on the map yet; the
  count is visible in the selection and command panels.
- **No AI use of garrisons.** The AI neither garrisons its towers nor garrisons units in them; AI-vs-AI
  matches are unchanged. The player-only garrison fire bonus was not measured in the Classic balance
  matrix.
- **No Grand Strategy rule change.** Grand Strategy only received the version assertion and syntax
  recheck; its full suite passed unchanged at 536 checks.
- **Translations machine-checked only.** New DE/PL strings were checked for coverage and placeholders,
  not proofread by a fluent speaker.
- **No real touch hardware, Firefox or Safari check.**

## Version, docs and GitHub

- Version 3.3.0 in `package.json`, `GS_GAME_VERSION`, `index.html`, README and the `gstest` assertion.
  `GS_SCHEMA` remains 7.
- New docs: `docs/RELEASE_NOTES_3.3.0.md`, `docs/QA_REPORT_3.3.0.md`. Updated docs: `README.md`,
  `HANDOFF.md`, `ARCHITECTURE.md`, `DEVELOPMENT_CHECKLIST.md`.
- GitHub: publish `main` with the 3.3.0 tree, tag `v3.3.0` and release **Caldrith 3.3.0 — The
  Watchtower Update**; verify that GitHub Pages serves 3.3.0. Verification of the published tree, tag
  and Pages is recorded in the final handoff message.

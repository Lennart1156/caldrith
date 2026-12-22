# Caldrith 2.3.0 — QA Report

Date: 2026-12-22
Environment: Linux cloud VM (2 CPUs), Node.js v24.22.1, no browser available (no Chromium/Chrome binary; earlier cloud-browser attempts to open `127.0.0.1` failed with `ERR_BLOCKED_BY_ADMINISTRATOR`). All checks below were run on the final 2.3.0 tree.

## Scope of this stage

This stage of the Great Civilization Overhaul covers:

- Grand Strategy: eight new traditions (26 total), four traditions per realm with at least two unique, one realm-specific national decision per realm (21 decisions total), foreign national decision rejection and UI marking, monthly realm society summary with stability/approval/unrest consequences, unemployment effect on living standards, infrastructure in migration appeal, yearly world demography table, monthly relation drift with a three-rivalry cap, exported AI intentions and Intelligence outlook, AI social reaction with `society_warning`, 67 new translated strings.
- Classic RTS: AI emergency response to an enemy Wonder or Relic victory timer (`findVictoryThreat`, `reachablePointNear`) and its seven regression checks.
- GitHub organisation: 29 requested labels present, 11 open issues, project board with five status columns and a board view.
- Documentation and release reports.

This is a coherent first stage, not the complete overhaul brief. Remaining work is tracked in issues #1–#11.

## Suites run

| Suite | Command | Result | Evidence |
|---|---|---|---|
| Syntax | `node --check src/*.js src/grandstrategy/*.js src/renderer3d/*.js tools/*.mjs` | Clean, exit 0 | Run after the last code edits; docs edits afterwards do not affect JavaScript |
| Classic simulation | `node tools/simtest.mjs` | **ALL CHECKS PASSED**, exit 0, **290 PASS lines / 0 failed** | 283 previous PASS lines + 7 new Test 17 victory-threat checks. First run after adding Test 17 failed one check because spawned test units overlapped the Town Center footprint and the measured distance briefly rose; fixed the test spawn with `findFreeSpotNear`. The final run passed all 290 lines; after the audit fixes, `simtest` was re-run and passed 290/0 again |
| Grand Strategy | `node tools/gstest.mjs` | **521 passed, 0 failed**, exit 0 (`GS_TEST_RESULT PASS`) | First full run: 519 passed, 2 failed in the new 2.3.0 section, both test-only assertion problems (below). After fixing the assertions, the full suite was re-run: 521 passed, 0 failed. After the audit fixes (Classic AI guard, shared `societyStrained` helper, Strategy line), the full suite was re-run again: 521 passed, 0 failed. 495 previous + 26 new checks |
| Modding | `node tools/modtest.mjs` | **299 passed, 0 failed**, exit 0 (`MOD_TEST_RESULT PASS`) | Unchanged suite, re-run this session |
| Localisation | `node tools/langcheck.mjs` | **LANG CHECK PASSED** | DE 4299/4299, PL 4299/4299, 0 missing, 0 placeholder mismatches, 46 unused extra keys; EN dynamic 304/304. 67 new EN keys were appended to both dictionaries |
| Saves | `node tools/savetest.mjs` | **82 passed, 0 failed, 2 skipped**, exit 0 | Skips are the unsupported online-match save cases from earlier stages (Classic online match, GS multiplayer) |
| Multiplayer | `node tools/multiplayer-test.mjs` | **120 passed, 0 failed, 8 skipped**, exit 0 | Unchanged suite, re-run this session |
| Stress | `node tools/stresstest.mjs` | **120 passed, 0 failed**, exit 0 | `GS_METRICS`: 40 GS games, 4,470 simulated days, wallMs 41,823, slowest `long-3y-expanded` 13,236 ms (1,095 days). Classic and GS stress scenarios completed without errors |
| Grand Strategy balance matrix | `node tools/balancetest.mjs --out docs/BALANCE_REPORT_2.3.0.md` | **13/13 jobs, exit 0**, 891 s, report written (10,093 chars) | `docs/BALANCE_REPORT_2.3.0.md`. Long-run averages over 3 seeds (15/30/50 y): gold 2,139.9 / 14,455.5 / 12,794.6 (largest treasury 14,711.3 / 43,609.7 / 38,352.0), population 1,081,363 / 1,159,496 / 1,296,696, techs 13.8 / 28.6 / 37.0, stability 58.4 / 50.4 / 43.3, active organisations 2.0 / 2.7 / 2.3, congresses 0.3 / 1.0 / 1.7, ultimatums 0.0 / 0.0 / 0.0 (the metric counts pending/recent ultimatums only), AI decisions 341.3 / 394.7 / 473.0. All 8 realms survived in all 13 runs. Compared with 2.2.0: 50-year average gold is lower (12,794.6 vs 16,054.2), population slightly higher (1,296,696 vs 1,291,640), techs 37.0 vs 36.7, stability 43.3 vs 46.3, active organisations 2.3 vs 2.7. Runtime was 891 s vs 826 s in 2.2.0; this is not a controlled benchmark and no performance claim is made. Single-seed outcomes can swing (for example in the seed-1066 50-year run Francia ended with 8 provinces while Italia held 44; all realms were alive) |

### Failures and audit findings fixed before the final pass

1. **`gstest` trait assertion (test-only).** The new check expected every realm to have *exactly* two unique traits. The data showed several realms with three unique traits (for example Francia: `chivalric_court`, `capetian_domain`, `agricultural_heartland`). The requirement is *at least* two unique traits, so the assertion was changed to `>= 2`; the data was already valid (26 traits, all four-trait realms, all IDs resolving to real traits).
2. **`gstest` decision-map identity assertion (test-only).** The new check compared `GS_DECISION_BY_ID[d.id] === d` for all national decisions. Earlier in the same suite the modding integration test calls `removeMods()`, which restores base registries from a snapshot by cloning array entries; the decision list and the id map then reference different cloned copies of the same definitions. All ids and names still resolved correctly. The assertion now checks `GS_DECISION_BY_ID[d.id].name === d.name`. No production code was changed for this.
3. **`simtest` Test 17 spawn (test-only).** Test units were initially spawned inside the Town Center footprint, blocking movement; spawning through `findFreeSpotNear` fixed the setup. The final passing run measured a closest distance of 1,924 px (start 2,086 px, moved 229 px in 20 s) and the Wonder/relic detection checks passed.
4. **Classic AI ignored an imminent Wonder while already attacking (audit finding, fixed).** The first implementation guarded the victory push with `attackPhase !== 'attack'`; a reproduced run with `wonderT = 60` and an existing normal attack left `victoryKind: null`. The push now compares the current victory objective and redirects any existing attack (with a 6-second re-order cooldown), dead `victoryOwner`/`victoryLastT` fields were removed, and Test 17 gained the existing-attack check. The docs now state the real trigger (Wonder timer at 30 s or more → 150 s remaining; Relic timer at 30 s or more → 120 s remaining) and the land-only target scope.

## New regression coverage

### `tools/simtest.mjs` Test 17 — 2.3.0 AI responds to an enemy close to a Wonder or Relic victory (7 checks)

1. A Wonder with no victory timer is not a threat (`findVictoryThreat` returns `null`).
2. An enemy Wonder with 120 s left is detected as the target: `{type: "wonder", owner: 0, targetId: 215, remaining: 120, x: 2704, y: 1712, urgency: 0.333...}`.
3. `updateAI` enters `attackPhase: "attack"`, records `victoryKind: "wonder"`, sets `attackTargetId` to the Wonder, gives the four-unit army attack-move/attack orders and logs no AI error.
4. After 20 simulated seconds of `updateAI` + `updateGame`, the closest unit is 1,924 px from the Wonder (start distance 2,086 px) and the maximum unit movement is 229 px; the AI still holds the Wonder objective.
5. With the AI already in `attackPhase: "attack"` (victory state cleared, normal target reset) and the Wonder timer at 60, `updateAI` switches it back to `victoryKind: "wonder"`, sets the Wonder as both victory and attack target and logs no AI error.
6. A winning Relic lead with timer 60 (90 s left) is detected as `{type: "relic", owner: 0, targetId: 201, relicId: 201, remaining: 90, ...}`.
7. For the relic threat, `updateAI` sets `attackPhase: "attack"`, `victoryKind: "relic"`, `attackTargetId: 0`, `attackX/attackY` at the relic and attack-move orders on all four units, with no AI error.

### `tools/gstest.mjs` section 15 — "2.3.0 living realm: identities, society, diplomacy, AI transparency and UI" (26 checks)

**Identity and decisions (8 checks):**

1. Every one of the eight realms has four traditions, at least two unique to it, and every trait id exists.
2. There are 26 traditions, each with a name, description and at least two modifiers.
3. The new (second) tradition of every realm is loaded into the realm at start and changes its effective modifiers by exactly the data values; each realm has four loaded traits.
4. Every realm owns exactly one national decision; each has `category: 'National decision'`, a valid map entry by id and name, gold cost > 0, cooldown > 0 and real effect fields.
5. A foreign national decision (Francia's, tested from Iberia) is rejected by `decisionAvailable` with a reason mentioning "another realm" and by `dispatchCommand`; no decision state, gold or influence changes.
6. A realm can enact its own national decision: accepted, gold and influence deducted by the data cost, stability rises, a `history.decision` entry is written.
7. The same national decision is unavailable on cooldown immediately afterwards (`reason` mentions cooldown).
8. With all shared decisions on cooldown and rich realms, `aiThink` for all eight realms makes every AI realm enact exactly its own national decision and never a foreign one.

**Society and demography (6 checks):**

9. After 40 simulated days every active realm has `societySummary` with finite living standard, unemployment and population and a boolean `strained` flag.
10. The stored summary matches a fresh `realmSocietySummary` call (population within 1, living standard within 0.06, unemployment within 0.0015, same `strained` rule).
11. A province with +3 infrastructure has a `migrationAppeal` more than 5 points higher than an identical control province.
12. Compared with good conditions (unemployment 4 %, living standard 50), bad conditions (unemployment 25 %, living standard 22) produce lower stability (difference > 0.5), lower approval (difference > 1) and higher unrest (difference > 0.3) after `processPoliticsMonth`.
13. An old 2.2.0-style serialized save with `societySummary` deleted loads safely at schema 6.
14. After 35 simulated days that migrated state has a computed `societySummary` with finite living standard.

**Diplomacy drift (3 checks):**

15. After one `processDiplomacyMonth`: a neutral relation at 20 falls (19.83–20), an alliance relation at 0 warms (0–0.21) and a rivalry at −10 hardens (−10.23 to −10).
16. With all relations at −45 and no rivals or wars, automatic rivalry creation yields at most 3 per realm and reaches 3 for at least one realm.
17. Manual `setRival` calls accept three rivals for Italia and reject the fourth; `getRivals` returns 3.

**AI intentions and social reaction (5 checks):**

18. `aiExplain` contains `intentions`, and exported `aiIntentions` returns the identical structure with valid economy, military, diplomacy and society ids, numeric society values, reason arrays and optional military target.
19. After `aiThink`, the realm's stored `lastPlan.intentions` exists and `lastPlan.recentDecisions` is an array.
20. With all Francia provinces set to 25 % unemployment and living standard 25, `aiIntentions` returns economy `recovery`, society `strained`, reasons `high_unemployment` and `low_living_standards`, and unemployment 25 / living 25.
21. After `aiThink`, a `society_warning` decision is logged with `vars.unemployment === 25`, `vars.living === 25` and the registered label `Social distress`.
22. A second `aiThink` inside the 360-day warning cooldown does not log another `society_warning`.

**Interface and translations (4 checks):**

23. The Intelligence panel HTML for a game after 370 days contains "Objectives", "Economic priority", "Military intention", "Diplomatic intention", "Social conditions" and at least one translated economic and social state label.
24. The Decisions panel HTML contains "National decision", "Only Francia", the Iberia decision "Ordinance of the Frontier", no "Only Iberia", and at least 7 disabled (`gs-btn off`) foreign buttons.
25. The Population panel HTML contains "World demography by year", "Yearly records of the whole world" and the last recorded year in a table cell, backed by at least one `demographics.history` record after 370 days.
26. Nineteen new interface strings (including "Balanced budget", "War footing", "Economic recovery", "Trade and growth", "Defend the realm", "Press the attack", "Seek alliances", "Stable and content", "Strained", the five intention/outlook labels, "National decision", "World demography by year", "Year", "Social distress", "Only {country}") are translated in both German and Polish; the `Only {country}` and society-warning templates substitute real values in DE and PL.

## Ad-hoc verification (temporary scripts, not committed)

- Early standalone checks confirmed the data counts (26 traits, 21 decisions, 8 national decisions), that a foreign decision is rejected, that an own decision enacts, that `societySummary` is populated after a monthly tick, that bad society lowers stability and approval and raises unrest, and that neutral/rival relations drift as designed.
- A standalone Classic AI check confirmed Wonder and Relic threat detection and attack orders before Test 17 was added.
- Audit probes reproduced the existing-attack hole (Wonder ignored while `attackPhase === "attack"`), verified the trigger thresholds (Wonder timer 29 → none, 30 → 150 s remaining; Relic 30 → 120 s remaining) and showed the duplicate Objectives line in the Intelligence markup before it was removed.
- Translation spot checks (German and Polish names for "National decision", "Only {country}", "Social distress", the intention and society labels) passed before and inside `gstest`.

## Not verified and honest limits

- **No browser UI check in 2.3.0.** No Chromium was available in the VM (cloud browser blocked `127.0.0.1` in earlier sessions). The new Intelligence outlook lines, Decisions "National decision" chip / "Only {country}" and disabled buttons, Population demography table, and all layout, spacing, overflow and long DE/PL text behaviour are **not visually verified**. They are covered only by headless state tests, rendered HTML string assertions and translation tests. Issue #4 tracks a real browser/device QA pass.
- **Browser-only gameplay/QA items from the brief were not executed in a real browser this stage:** manual Classic match and long match, multiple AI opponents by hand, map-type/starting-condition combinations by hand, 2D/3D transitions, desktop/narrow window layouts, zoom levels, touch and keyboard controls, save/load dialogs, and browser CPU/memory/network profiling. Existing headless suites cover AI-vs-AI matches (plains, islands, archipelago), all civilizations/maps/difficulties/scenarios in the stress suite, save/load and migrations, multiplayer sync and GS long simulations, but that is not a substitute for live browser QA.
- **Classic RTS full 57-match balance study** was not re-run in 2.3.0 (last archived for 2.0.0); the effect of the new AI victory-threat response on long AI-vs-AI outcomes is not measured. Issue #1.
- **Scope:** the full Great Civilization Overhaul is not complete. World map readability, battle readability, keyboard navigation, Grand Strategy multiplayer, Classic reconnect/host migration, realm-specific event chains and national projects, broader Classic unit/economy polish and localization cleanup remain in issues #2, #3, #5–#11.
- **German and Polish** are machine-checked for keys and placeholders, not proofread by native speakers.
- **AI limits:** intentions expose existing behaviour; social reaction changes goals, budgets, finance and construction priorities but adds no new buildings; AI ultimatums and peace congresses remain occasional; AI still receives no difficulty bonuses.
- **Classic victory-threat response** is verified in a 20-second headless scenario (Wonder and Relic, plus redirecting an existing attack). It is not verified over full matches, late-game AI-vs-AI runs, or in a browser. Only land-reachable Wonders and relics are detected; water maps are not covered yet.
- **Grand Strategy has no multiplayer.** Classic multiplayer keeps the 2.2.0 limits (no reconnect, host migration, ready flags or resumable online saves; online rooms require `node tools/server.mjs`).
- **Running the game via `node tools/server.mjs` in a browser was not re-verified in this stage.**

## GitHub organisation verification (API/GraphQL)

- **Labels:** all 29 requested labels exist with colour and description: 16 development categories (including existing `accessibility` and `documentation`), 5 issue types (including existing `bug`), 4 priorities and 4 statuses. 26 were newly created and 3 existing labels were updated in place. The repository has 36 labels in total, including 7 untouched GitHub defaults.
- **Issues:** 11 open issues (#1–#11) were created with summary, game mode, affected systems, acceptance criteria and category/type/priority/status labels. Ten issues carry `status-planned` (#1, #2, #3, #5, #6, #7, #8, #9, #10, #11); #4 carries `status-needs-testing`. Issues #1, #2, #4 and #6 carry `testing`.
- **Project:** "Caldrith Development Roadmap" (id `PVT_kwHOCfBGVs4Bw0Xc`, number 1, <https://github.com/users/Lennart1156/projects/1>). Verified via GraphQL: `public: false` (user-owned private project, visible to the owner; the issues themselves are public), views `View 1` (table) and `Roadmap` (board), Status field options **Backlog / Planned / In Progress / Testing / Completed** (plus colours and descriptions), 11 items with field values: #4 → Testing (option `e95ef5b7`), #10 → Backlog (`60ed5717`), #1, #2, #3, #5, #6, #7, #8, #9, #11 → Planned (`c80f0019`). In Progress (`3f5f9c70`) and Completed (`59dd9ffc`) are intentionally empty.
- **Unavailable operations:** none of the requested GitHub operations failed. Creating the project with a description parameter was not supported by the GitHub integration tool used, so the description was left empty; the project had no description to update through the available mutation. Making the project public is not something the available workflow attempted; the owner can change visibility in the project settings if desired.
- **Method:** labels and issues were created through the GitHub integration; project creation used the repository-project tool; Status option replacement, adding/updating items and the board view used the GitHub GraphQL API (`updateProjectV2Field`, `updateProjectV2ItemFieldValue`, `createProjectV2View`).

## Files changed for 2.3.0

- Classic: `src/ai.js`, `tools/simtest.mjs`, `src/lang/de.js`, `src/lang/pl.js`.
- Grand Strategy: `src/grandstrategy/data_politics.js`, `data_countries.js`, `data_living.js`, `politics.js`, `livingworld.js`, `economy.js`, `diplomacy.js`, `ai.js`, `simulation.js`, `state.js`, `ui_panels.js`.
- Tools/version: `tools/gstest.mjs`, `tools/balancetest.mjs`, `package.json`, `index.html`.
- Docs: `README.md`, `HANDOFF.md`, `ARCHITECTURE.md`, `AI_DESIGN.md`, `GRAND_STRATEGY_DESIGN.md`, `DEVELOPMENT_CHECKLIST.md`, `docs/RELEASE_NOTES_2.3.0.md`, `docs/QA_REPORT_2.3.0.md`, `docs/BALANCE_REPORT_2.3.0.md`.
- No new dependencies, no build step, schema unchanged at 6.

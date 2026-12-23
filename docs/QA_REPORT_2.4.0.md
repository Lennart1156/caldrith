# Caldrith 2.4.0 — QA Report

Date: 2026-12-23
Environment: Linux cloud VM (2 CPUs), Node.js v24.22.1, no browser available (no Chromium/Chrome binary). All checks below ran on the final 2.4.0 tree (no code changes after the final batch; only this QA report was written afterwards).

## Scope of this stage

The Crown & Covenant Update closes four open roadmap items and one bug:

- Grand Strategy (#9): eight realm-owned national projects (14 projects total) with foreign-project rejection, AI use, panel filter and translation.
- Grand Strategy (#5): eight realm event chains with 16 events (32 chain events total), a `country` gate in `chainTriggerMet`, real province context for trade-hub stages, and translated text.
- Bug fix: `effects.tempMods` was ignored by `applyEffects`; it now applies timed modifiers and `chooseAIEvent` values them.
- Classic RTS (#2): online reconnect for dropped clients and deterministic host migration over the WebSocket relay, with headless tests including AI players and an active battle.
- Classic RTS (#1): the 57-match balance study was re-run with the 2.3.0 AI, with a victory-type table and an explicit run record; follow-up issues #12 and #13 were opened for the flagged civilizations.
- Version 2.4.0, translations, documentation and GitHub release.

Still open after this stage: #3, #4, #6, #7, #8, #10, #11 (and the balance follow-ups #12, #13).

## Suites run on the final tree

| Suite | Command | Result | Evidence |
|---|---|---|---|
| Syntax | `node --check src/*.js src/grandstrategy/*.js src/renderer3d/*.js tools/*.mjs` | Clean, exit 0 | Run after the last code edits; docs edits do not affect JavaScript |
| Grand Strategy | `node tools/gstest.mjs` | **536 passed, 0 failed**, exit 0 (`GS_TEST_RESULT PASS`) | 521 previous checks + 15 new checks in section 16 "2.4.0 crown and covenant" |
| Classic simulation | `node tools/simtest.mjs` | **ALL CHECKS PASSED**, exit 0, **290 PASS lines / 0 failed** | First run after the balance-report changes failed one check (the balance framework test still expected the old report heading); the assertion was updated to the new headings and the re-run passed 290/0 |
| Modding | `node tools/modtest.mjs` | **299 passed, 0 failed**, exit 0 (`MOD_TEST_RESULT PASS`) | Unchanged suite, re-run on the final tree |
| Localisation | `node tools/langcheck.mjs` | **LANG CHECK PASSED** | DE 4386/4386, PL 4386/4386, 0 missing, 47 unused extras, 0 placeholder mismatches; EN dynamic 304/304. 88 new EN keys appended to both dictionaries (87 gameplay/UI strings + the foreign-project error) |
| Saves | `node tools/savetest.mjs` | **82 passed, 0 failed, 2 skipped**, exit 0 | Skips are the unsupported online-match save cases from earlier stages |
| Multiplayer | `node tools/multiplayer-test.mjs` | **133 passed, 0 failed, 6 skipped**, exit 0 | 120 previous checks (2 old host-loss checks replaced by the new promotion/reconnect/migration blocks, host-loss notice kept) + 13 checks. Remaining skips: ready flags, AI takeover, multiplayer save/load, Grand Strategy multiplayer and related unsupported items |
| Stress | `node tools/stresstest.mjs` | **120 passed, 0 failed**, exit 0 | `GS_METRICS`: 40 GS games, 4,470 simulated days, wallMs 30,687, slowest `long-3y-expanded` 8,680 ms (1,095 days); Classic scenarios also passed without errors |
| Classic balance study | `node tools/balance.mjs --workers=2 --out=docs/BALANCE_REPORT_CLASSIC_2.4.0.md --verify` | **57/57 matches completed in 280.8 s**, determinism PASS, exit 0 | `docs/BALANCE_REPORT_CLASSIC_2.4.0.md` and root `BALANCE_REPORT.md`; the log showed 10/57 at 51.3 s, 20/57 at 100.1 s, 30/57 at 146.6 s, 40/57 at 189.3 s, 50/57 at 246.7 s, 57/57 at 280.8 s, `Determinism check (plains_balanced_standard_r0_m0 twice): PASS` |
| Grand Strategy balance matrix | `node tools/balancetest.mjs --workers=2 --out docs/BALANCE_REPORT_2.4.0.md` | **13/13 jobs, exit 0, 945 s**, report 10,099 chars | `docs/BALANCE_REPORT_2.4.0.md`; the first attempt was cut short by a cloud-runner restart after 2/13 jobs and was restarted from scratch; the numbers below come from the completed run |
| Event pacing (temporary script, not committed) | 30-year observer runs with `createGrandStrategy({ observer: true, difficulty: 'standard' })`, counting `history.eventChoice` entries by title | 2 runs completed | See "Event pacing" below |

### Failures found and fixed before the final pass

1. **`simtest` balance-framework heading (test-only).** After the balance report gained `### Victory types` and the adjustment section became `## Balance changes from earlier passes`, the balance-framework test in `tools/simtest.mjs` still checked the old heading `## Proposed and applied adjustments`. It was updated to require the new headings (plus `### Victory types`); the final run passed 290/0. No production code changed for this.
2. **Balance report carried stale prose from the 2.0.0 run.** `tools/balance.mjs` prints the `BALANCE_TEST.adjustments` notes from `src/config.js`; those notes still said "Current run: …" with numbers from the 2.0.0 study (for example Luminar 5/11 45 %, Edenmoor 6/9 67 %, Thalassara 95 % gathered). They were rewritten with the 2.4.0 numbers (including a new Grimhold note), and the report now labels the section as balance changes from earlier passes with the 2.4.0 review. The Classic study was regenerated after this change; the report on disk comes from the corrected generator and notes.
3. **Classic report lacked the victory-type breakdown required by #1.** `analyzeResults` now counts match outcomes (`conquest`, `wonder`, `relic`, `timeout`) and `formatReport` prints a `### Victory types` table; `simtest` checks the heading. The report was regenerated.
4. **Classic report lacked command, worker count and runtime.** A `## Run record` section was appended to `docs/BALANCE_REPORT_CLASSIC_2.4.0.md` and `BALANCE_REPORT.md` with the exact command, workers (2), runtime (57/57 in 280.8 s), determinism result and the comparison base. (The comparison with the 2.0.0 report is described there, including the fact that the old report had no victory-type table.)
5. **Multiplayer host-loss expectations changed.** Two old tests expected a client to end its match when the host vanished. With 2.4.0 the relay elects a new host and the client keeps playing, so those two checks were replaced by the new promotion, reconnect and migration checks; the host-loss notice check remains. The full 120 previous checks are otherwise intact and the suite grew to 133 passed / 0 failed / 6 skipped.

## New regression coverage

### `tools/gstest.mjs` section 16 — "2.4.0 crown and covenant" (15 checks)

**Realm projects (10 checks):**

1. Every realm owns exactly one realm project; 6 shared + 8 realm projects = 14 projects, all resolving in `GS_PROJECT_BY_ID`.
2. Every realm project has a name, description, cost, duration, five levels and lasting effect fields.
3. A foreign realm project is rejected without cost (`/another realm/`).
4. A realm can start its own project with real cost and duration.
5. Completion raises the level, applies the nationwide modifiers and writes history.
6. Completion boosts the realm's own provinces through the existing province effects.
7. Realm project levels and their modifiers survive save and load.
8. The Projects panel shows the own realm project with the `Realm project` chip and hides foreign ones.
9. AI realms start their own realm project when the shared projects are complete.
10. AI realms complete their own realm project under normal rules and never foreign ones.

**Realm chains and translations (5 checks):**

11. Every realm has one realm-specific chain with two stages (8 chains).
12. All 16 realm chain events have titles, descriptions, two distinct choices and real effect fields only.
13. Every realm chain stage triggers from real state for its own realm only (both stages gated by `country`, wrong country rejected).
14. Resolving a realm chain choice advances the chain, applies the temporary modifiers (`capetian_crown` → one new modifier, `expiresDay` = day + 1825, real `adminMult` effect) and writes world history.
15. All 87 new realm-project, realm-chain and multiplayer-reconnect keys (plus the foreign-project error covered by the data checks and langcheck) exist in German and Polish.

### `tools/multiplayer-test.mjs` — reconnect and host-migration blocks (13 new checks plus 2 adapted host-loss checks)

- **Two-player host promotion:** the client is told when the host disconnects, the host sees the close and stops snapshots, the remaining client is promoted to host instead of waiting for a dead match, and the new host continues the snapshot sequence from its last authoritative snapshot.
- **Dropped client reconnect:** the dropped guest is removed before it rejoins; the dropped client opens a fresh connection with the same peer id via `reconnectOnline()`; it gets a full authoritative snapshot with the latest state checksum; it can command its own realm again; and it keeps receiving snapshots together with the other peers.
- **Three-client migration with AI and an active battle:** setup confirms an AI opponent and a started swordsman battle; the relay elects the first remaining player as the new host and tells every peer; new host and surviving client continue from the same state checksum; the battle continues on the new host; AI opponents keep playing; the surviving client can command the new host after migration; snapshots stay in sync at the end.
- Local-tab transport checks, relay-no-error check and skipped-items check remain at the end of the suite.

### `tools/simtest.mjs`

No new Classic gameplay checks were added in 2.4.0; the balance-framework section check was updated for the new report headings (`### Victory types`, `## Balance changes from earlier passes`). The 2.3.0 victory-threat Test 17 remains at 7 checks.

## Classic RTS balance study (#1)

Run: `node tools/balance.mjs --workers=2 --out=docs/BALANCE_REPORT_CLASSIC_2.4.0.md --verify`, 57/57 matches in 280.8 s, determinism PASS on `plains_balanced_standard_r0_m0`. Report copied to root `BALANCE_REPORT.md`.

### Win rates and average match duration, 2.0.0 vs 2.4.0

| Civilization | 2.0.0 win rate (decisive) | 2.4.0 win rate (decisive) | 2.0.0 avg duration | 2.4.0 avg duration |
|---|---:|---:|---:|---:|
| Kaldmark | 70 % (7/10) | 70 % (7/10) | 1239 s | 1229 s |
| Valdoria | 67 % (6/9) | 67 % (6/9) | 1306 s | 1381 s |
| Edenmoor | 67 % (6/9) | 60 % (6/10) | 1402 s | 1276 s |
| Ravengard | 60 % (6/10) | 56 % (5/9) | 1309 s | 1322 s |
| Luminar | 45 % (5/11) | 50 % (5/10) | 1350 s | 1356 s |
| Aurelia | 40 % (4/10) | 50 % (6/12) | 1352 s | 1300 s |
| Grimhold | 36 % (4/11) | 33 % (4/12) | 1171 s | 1128 s |
| Thalassara | 20 % (2/10) | 20 % (2/10) | 1349 s | 1412 s |

Win-rate spread first to last: 50 % (70 % – 20 %). The 2.0.0 source is the previously committed root `BALANCE_REPORT.md` (run date 2026-12-21).

### Victory types and stalemate check

| Outcome | 2.4.0 matches |
|---|---:|
| Conquest | 36 |
| Wonder | 0 |
| Relic | 5 |
| Timeout (no winner) | 16 |

- The 2.0.0 report had no victory-type breakdown, so this is the first archived outcome split. The available timeout comparison is the per-civilization timeout column: 40 (sum over the eight rows) in 2.0.0 vs 38 in 2.4.0. There is no sign that the 2.3.0 victory-threat response increased stalemates in this matrix; 5 matches ended by Relic victory and 36 by conquest. No endless retreat loop appeared in the 57 matches or in the stress suite.
- Full per-civilization numbers (gathered resources, ages, military, technology research) and the scenario, difficulty and stress tables are in `docs/BALANCE_REPORT_CLASSIC_2.4.0.md`.

### Flags and follow-ups

No balance value was changed in 2.4.0. Flags are review triggers:

- **High (≥ 65 % with at least 8 decisive matches): Kaldmark 70 %, Valdoria 67 %.** Valdoria also gathers 119 % of the field average and is flagged for excessive economy. Follow-up: issue **#12** (larger repeat sample; then test one change at a time, e.g. Kaldmark infantry cost 0.80 → 0.85 or attack ×1.10 → ×1.08, Valdoria food ×1.12 → ×1.10 / farm ×1.15 → ×1.13).
- **Low (≤ 35 % with at least 8 decisive matches): Grimhold 33 % (75 % gathered, Stone Bulwark 0 % researched), Thalassara 20 % (5 timeouts, Deep Sea Masters 20 % researched).** Follow-up: issue **#13** (larger sample; then land-map economy or unique-tech access review while keeping the defensive and naval identities).
- Luminar (50 %) and Edenmoor (60 %) are inside the band; their notes in the report mention later Age IV technology access and start-bonus review, but no issue was opened for them.
- Limits: 10–12 decisive games per civilization is a small sample; one study is evidence for review, not proof.

## Grand Strategy balance matrix

Run: `node tools/balancetest.mjs --workers=2 --out docs/BALANCE_REPORT_2.4.0.md` → 13/13 jobs, exit 0, **945 s** (2.3.0: 891 s; the runtime difference is not a controlled benchmark and no performance claim is made). Report: `docs/BALANCE_REPORT_2.4.0.md` (10,099 chars).

Long-run averages over three seeds, horizons 15 / 30 / 50 years (2.3.0 values in brackets where the metric was reported then):

| Metric | 15 y | 30 y | 50 y |
|---|---:|---:|---:|
| Gold average | 2,221.1 | 17,909.2 | 19,091.5 (12,794.6) |
| Largest treasury | 13,198.3 | 51,154.0 | 41,937.3 (38,352.0) |
| Population | 1,111,631 | 1,210,437 | 1,392,092 (1,296,696) |
| Technologies | 13.6 | 30.5 | 42.0 (37.0) |
| Stability | 61.6 | 58.8 | 57.8 (43.3) |
| Active organisations | 2.7 | 3.0 | 3.0 (2.3) |
| Recorded AI decisions | 333.7 | 370.7 | 436.0 (473.0) |
| Project levels (avg) | 8.5 | 18.3 | 25.6 |
| Wars begun | 16.3 | 32.3 | 39.7 |
| Peace treaties | 16.3 | 32.3 | 39.7 |

- All eight realms survived in every job (each raw run row reports 8 realms); the 50-year seed-1066 table lists all eight realms (for example Iberia 41 provinces, Italia 42, Britannia 4) and shows 28–35 project levels for seven realms, while Rus ended with 0 project levels and 181 gold in that seed.
- Compared with 2.3.0, the 50-year averages are higher for gold (19,091.5 vs 12,794.6), population (1,392,092 vs 1,296,696), technologies (42.0 vs 37.0), stability (57.8 vs 43.3) and active organisations (3.0 vs 2.3); recorded AI decisions are lower (436.0 vs 473.0). Higher late-game gold and largest treasury are an observation for a future economy pass, not a proven regression from this single matrix. No realm-specific project build counts are reported by the matrix; the project-level column shows that projects of all kinds are built.
- Limits: the matrix is an observer simulation over three seeds plus difficulty and stress matrices; it does not isolate the effect of the eight new realm projects or of the `tempMods` fix from the 2.3.0 systems.

## Event pacing (#5)

A temporary script (not committed) ran 30-year observer games with `createGrandStrategy({ scenarioId, seed, observer: true, playerId: null, difficulty: 'standard' })` and counted `history.eventChoice` entries whose title belongs to the 16 new realm events:

| Scenario | Seed | Days | All event choices | New realm-chain events | Distinct new events |
|---|---:|---:|---:|---:|---:|
| sandbox | 1066 | 10,950 | 266 | 1 | 1 (`The Narrow Sea Trade`) |
| fractured_kingdoms | 2004 | 10,950 | 194 | 7 | 7 |

- The second run produced one event each of The Free Cities Demand a Voice, The Pilgrim Road, The Themata Reborn, The Imperial Diet Convenes, The Strategoi’s League, The King’s Bailiffs and The Narrow Sea Trade. Across both runs, 7 of the 16 new events appeared.
- Result against the acceptance criterion: realm chains do **not** flood the player — they are 1 and 7 out of 194–266 event choices (under 4 %), with strict state gates (for example long peace with stability and treasury, a recent succession within 365 days, a recent defeat within 730 days, or a trade-hub province). The flip side, recorded as an honest limit: these two 30-year seeds did not show every realm chain; some chains depend on conditions that did not occur for the AI realms in these seeds (for example Rus was poor in seed 1066). A later tuning pass can review weights and trigger windows if player-side visibility should rise; no such change was made in 2.4.0.
- A third planned seed (sandbox 7777) was started twice as a background script and did not produce a log line before the process ended; its result is not used or claimed.

## Version, docs and GitHub

- Version 2.4.0 in `package.json`, `GS_GAME_VERSION` (`src/grandstrategy/state.js`), `index.html`, `tools/balancetest.mjs` and the test assertions. Save schema stays 6; old saves load without migration.
- New docs: `docs/RELEASE_NOTES_2.4.0.md`, `docs/QA_REPORT_2.4.0.md`, `docs/BALANCE_REPORT_CLASSIC_2.4.0.md`, `docs/BALANCE_REPORT_2.4.0.md`; root `BALANCE_REPORT.md` replaced with the Classic 2.4.0 report (copy of `docs/BALANCE_REPORT_CLASSIC_2.4.0.md`). Updated docs: `README.md`, `HANDOFF.md`, `ARCHITECTURE.md`, `AI_DESIGN.md`, `GRAND_STRATEGY_DESIGN.md`, `DEVELOPMENT_CHECKLIST.md`.
- GitHub: release `v2.4.0` with tag `v2.4.0`; issues #1, #2, #5, #9 closed with evidence comments; follow-up issues #12 and #13 opened (labels `classic-rts`, `gameplay`, `ai`, `priority-medium`, `status-planned`); project board statuses updated (closed items Completed, #12 and #13 Planned). Verification of the published tree, tag and Pages is recorded in the final handoff message and release check.

## Known limits

- **No browser/UI verification.** No Chromium/Chrome binary is available in the VM. All panel, screen and toast checks are HTML-level headless tests. Reconnect, host migration, lobby restore and the new project/chain panels were not clicked or seen in a browser.
- **Reconnect and host migration limits.** Online WebSocket relay rooms only (local BroadcastChannel tabs have no relay); the relay does not pause the match or replay missed commands — the returning client receives a full snapshot; a dropped host is not restored as host (it can rejoin only as an ordinary client, while the remaining player becomes host); no AI takeover of a dropped human player; no multiplayer save/load.
- **Grand Strategy multiplayer** does not exist (out of scope, open roadmap issues).
- **Balance limitations.** Classic: 10–12 decisive matches per civilization, one study; Grand Strategy: three seeds plus difficulty/stress scenarios, no per-project build counts, no controlled before/after benchmark for 2.4.0.
- **Pacing measurement** uses two observer seeds with a temporary script, not a committed test; only 7 of the 16 new realm events appeared in those seeds.
- **Translations** are machine-checked for keys and placeholders (DE/PL 4386/4386), not proofread by native speakers.
- **Runner interruption.** The cloud runner restarted once during the first Grand Strategy balance attempt; the run was restarted and all final results come from completed runs on the final tree.

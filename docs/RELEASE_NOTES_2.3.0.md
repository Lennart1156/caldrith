# Caldrith 2.3.0 — The Living Realm Update

Release date: 2026-12-22
Save compatibility: Grand Strategy schema 6 unchanged (old saves load; `c.societySummary` starts as `null` and is filled on the next monthly tick); Classic RTS `ec_*` save keys unchanged.

2.3.0 is the first tested stage of the Great Civilization Overhaul. It focuses on national identity, social consequences, living diplomacy, AI transparency and a Classic RTS AI answer to Wonder and Relic victories. All 2.2.0 features remain. No new dependencies, no build step and no change to the GitHub Pages layout.

## Grand Strategy

### National identity

- **Eight new national traditions** in `src/grandstrategy/data_politics.js` (18 → **26 traits**):
  - Iberia — **Pilgrim Roads** (march speed, trade, prestige)
  - Francia — **Capetian Domain** (administration, tax, build speed)
  - Britannia — **Wool Staple** (tax, trade, naval capacity)
  - Germania — **Free Imperial Cities** (trade, build speed, stability)
  - Italia — **Banking Families** (trade, lower interest, prestige)
  - Byzantium — **Theme Soldiers** (defence, recruitment, supply)
  - Scandinavia — **Fjord Shipwrights** (naval capacity, build speed, trade)
  - Rus — **River Portages** (trade, supply, march speed)
- Every realm now starts with **four traditions**, at least two of them unique to that realm. The eight new traits are visible in the country dossier, start screen and realm panels like the existing traits.
- **One national decision per realm** (13 → **21 decisions**): Ordinance of the Frontier, Convene the Estates General, Charter the Wool Staple, Confirm the Imperial Diet, Charter the Banking Houses, Restore the Themata, Proclaim the Leidang and Charter the River Towns. Each has real gold/influence costs, a 540-day cooldown and lasting effects on modifiers, estates, stability, legitimacy or population.
- `decisionAvailable` rejects foreign national decisions (`This is a national decision of another realm.`). The Decisions panel marks national decisions with a **National decision** chip, shows **Only {country}**, and disables buttons for foreign decisions. AI realms can use their own national decision through the normal shared rules.

### Population, society and demography

- New exported `realmSocietySummary(state, c)` in `livingworld.js`: population-weighted living standard, unemployment, literacy, urbanisation, births, deaths, natural growth, net migration, refugees and a `strained` flag. `processLivingWorldMonth` stores it in `c.societySummary` every month.
- `processPoliticsMonth` averages society values by population (not by simple province count). A strained realm (living standard below 36 or unemployment above 13 %) loses stability and approval and gains unrest compared with a healthy control realm.
- Unemployment now lowers the living-standard target in the monthly society update, so bad labour markets pull welfare down over time instead of only reflecting it.
- Migration appeal now includes an infrastructure term, so developed provinces attract migrants even when other factors are similar.
- The Population panel renders a yearly **World demography by year** table from `state.demographics.history`.
- Old saves load with `societySummary: null`; `simulation.js` initialises the field and the next monthly tick fills it.

### Diplomacy

- `processDiplomacyMonth` now drifts each bilateral relation slowly toward a natural target set by the strongest tie or conflict between the two realms:
  - alliance +26, defensive pact +15, trade agreement +8, royal marriage +6, neutral 0, rivalry −38, war −70;
  - monthly step `clamp((target − relation) × 0.008, ±0.4)`.
- Automatic rivalry creation is capped at three rivals. Alliances and rivalries therefore grow or fade gradually, while events, gifts and treaties still matter.

### AI transparency and social reaction

- Exported `aiIntentions(state, c)` classifies what an AI realm is doing and why:
  - primary objective and current goals;
  - economic priority (balanced, recovery, war footing, development, trade);
  - military intention (peace, defend, prepare, attack, ...);
  - diplomatic intention;
  - basic social conditions (living standard, unemployment) and reason tags (war, recession, depression, high unemployment, low living standards, shortages, low treasury, debt, growth).
- `aiExplain` stores the result in `lastPlan.intentions`; the Intelligence panel shows **Objectives**, **Economic priority**, **Military intention**, **Diplomatic intention**, **Social conditions** and the reasons. All labels and reason phrases are translated in German and Polish.
- AI goals, budgets, finance and construction react to social weakness: strained realms prioritise `economic_recovery`, lower army spending, keep a larger reserve and put more weight on works and food/employment. A `society_warning` AI decision is logged with a 360-day cooldown. Goal ordering is deterministic (`strained` before `rebuilding`).
- AI still receives no free resources or difficulty bonuses.

## Classic RTS

- **AI reacts to imminent Wonder and Relic victories.** New exported `findVictoryThreat(g, pid, st, naval, base)` (with helper `reachablePointNear`) detects an enemy whose Wonder timer has reached 30 s (150 s or less remaining) or whose Relic victory timer has reached 30 s (120 s or less remaining) and returns the target. Only land-reachable targets are answered; Wonders or relics across water are not detected yet.
- When a threat exists, the AI enters an emergency attack with a minimum force of `max(3, ceil(attackThreshold × 0.4))` and gives the order at once when there is no current threat or when 45 seconds or less remain. An attack already in progress is redirected to the Wonder or Relic instead of running out the clock. Wonder threats are attacked directly; relic threats attack-move to the relic while keeping it as the objective. Normal attack orders and retreats clear the victory state, so the AI does not stay locked into an old emergency.
- The old requirement that the AI reach Age II before such decisions was removed, so early Wonder and Relic rushes are answered.
- Tested by `tools/simtest.mjs` Test 17 (7 checks): no timer means no threat; a Wonder with 120 s left is detected and a 4-unit army marches more than 100 px closer in 20 simulated seconds; an AI already attacking switches to the Wonder; a Relic lead with 90 s left is detected and the army attack-moves to the relic.

## Fixed bugs

- No separate bug report from 2.2.0 was open for this stage; no gameplay bug fixes are claimed beyond the new behaviour above.
- Problems found by the new tests during development were fixed before release: the Classic Test 17 initially spawned test units inside the Town Center footprint (fixed with `findFreeSpotNear`), and two new Grand Strategy assertions were too strict (see `docs/QA_REPORT_2.3.0.md`).
- **Classic AI ignored an imminent Wonder while already attacking (fixed during the 2.3.0 audit).** The new victory-threat push was guarded by `attackPhase !== 'attack'`, so an AI in a normal attack could let a Wonder finish. The guard now compares the current victory objective, redirects an existing attack immediately and keeps a 6-second re-order cooldown; dead state fields were removed and Test 17 gained a regression check. The duplicate Objectives line in the Intelligence panel was also removed, and a shared `societyStrained` helper now owns the social-weakness threshold used by the society summary and AI.

## Performance

- No performance optimisation is claimed for 2.3.0. The additions are one monthly per-realm society summary, one monthly relation-drift pass and on-demand intention classification.
- No performance optimisation is claimed and no speedup was measured. The 2.3.0 Grand Strategy observer-AI balance matrix completed 13/13 jobs in 891 s (2.2.0: 826 s); this was not a controlled benchmark.

## Tests executed and results

Final results on the 2.3.0 tree (Node.js v24.22.1, Linux cloud VM, no browser available):

| Check | Result |
|---|---|
| `node --check` on changed source and tool modules | Clean, exit 0 |
| `node tools/simtest.mjs` | **ALL CHECKS PASSED**, exit 0, **290 PASS lines / 0 failed** (283 previous + 7 Test 17 victory-threat checks) |
| `node tools/gstest.mjs` | **521 passed / 0 failed**, exit 0 (`GS_TEST_RESULT PASS`); 495 previous + 26 new checks |
| `node tools/modtest.mjs` | **299 passed / 0 failed**, exit 0 |
| `node tools/langcheck.mjs` | **LANG CHECK PASSED**; DE 4299/4299, PL 4299/4299, 0 missing, 0 placeholder mismatches, 46 unused extras; EN dynamic 304/304 |
| `node tools/savetest.mjs` | **82 passed / 0 failed / 2 skipped**, exit 0 (skips: unsupported online-match saves) |
| `node tools/multiplayer-test.mjs` | **120 passed / 0 failed / 8 skipped**, exit 0 |
| `node tools/stresstest.mjs` | **120 passed / 0 failed**, exit 0 (GS_METRICS wallMs 41823, slowest long-3y-expanded 13236 ms) |
| `node tools/balancetest.mjs --out docs/BALANCE_REPORT_2.3.0.md` | **13/13 jobs, exit 0**, 891 s, report written (10,093 chars); all 8 realms survived in every job; metrics and comparison in `docs/BALANCE_REPORT_2.3.0.md` and `docs/QA_REPORT_2.3.0.md` |

Details, failed first attempts and limits are in [docs/QA_REPORT_2.3.0.md](QA_REPORT_2.3.0.md).

## Known remaining problems and limits

- **Browser and visual QA not done.** The new Intelligence lines, national decision chips, disabled foreign buttons and demography table were checked through state, markup and translation tests only; no browser was available in the VM (cloud browser blocked localhost in earlier sessions, no Chromium installed). Layout, appearance, focus order and touch behaviour are unverified. Filed as issue #4.
- **Classic RTS full balance study not re-run.** The 57-match study was last fully archived for 2.0.0 and was not re-run for 2.1.0, 2.2.0 or 2.3.0. Filed as issue #1.
- **Scope of the overhaul.** This stage implements living national identity, social consequences, relation drift, AI intentions and victory-threat response. The wider brief (world map readability, full keyboard navigation, Grand Strategy multiplayer, Classic reconnect and host migration, realm-specific event chains and national projects, broader Classic economy/unit polish, deeper UI polish) is not complete and is tracked in issues #2–#11.
- **German and Polish** coverage is machine-checked for keys and placeholders, not proofread by a native speaker.
- **AI limits.** Intentions describe existing behaviour rather than adding a new planner; AI ultimatums and peace congresses remain occasional; social reaction changes priorities and budgets rather than adding new construction types.
- **Grand Strategy has no multiplayer.** Classic multiplayer keeps the 2.2.0 limits (no reconnect, host migration, ready flags or resumable online saves).
- **Classic victory-threat response** was verified headlessly; its effect on long AI-vs-AI match outcomes is not yet measured in a full balance study. It answers only land-reachable Wonders and relics; a target across water is not detected yet.
- **Balance observation (not causation):** in the 2.3.0 observer matrix all 8 realms survived and 50-year average gold fell to 12,794.6 from 16,054.2 in 2.2.0, while average stability fell to 43.3 from 46.3 and active organisations were 2.3 vs 2.7. One seed can swing strongly (Francia ended the seed-1066 50-year run with 8 provinces; Italia held 44).

## GitHub Issues created

All issues are open and include summary, game mode, affected systems, acceptance criteria and labels:

| Issue | Title | Priority | Project status |
|---|---|---|---|
| [#1](https://github.com/Lennart1156/caldrith/issues/1) | Rerun and archive the full Classic RTS civilization balance study with the 2.3.0 AI | priority-medium | Planned |
| [#2](https://github.com/Lennart1156/caldrith/issues/2) | Classic RTS multiplayer: support reconnect and host migration | priority-high | Planned |
| [#3](https://github.com/Lennart1156/caldrith/issues/3) | World map readability pass: border hierarchy, labels, coastlines and movement visualisation | priority-medium | Planned |
| [#4](https://github.com/Lennart1156/caldrith/issues/4) | Browser and device QA pass for the 2.3.0 interface and world map | priority-high | Testing |
| [#5](https://github.com/Lennart1156/caldrith/issues/5) | Expand national event chains and realm-specific crisis choices to all eight realms | priority-medium | Planned |
| [#6](https://github.com/Lennart1156/caldrith/issues/6) | Grand Strategy: add a host-authoritative multiplayer foundation | priority-high | Planned |
| [#7](https://github.com/Lennart1156/caldrith/issues/7) | Grand Strategy: add full keyboard navigation for panels, dialogs and map modes | priority-medium | Planned |
| [#8](https://github.com/Lennart1156/caldrith/issues/8) | Classic RTS: improve battle readability and army control feedback | priority-medium | Planned |
| [#9](https://github.com/Lennart1156/caldrith/issues/9) | Give each realm unique long-term national projects | priority-medium | Planned |
| [#10](https://github.com/Lennart1156/caldrith/issues/10) | Localization cleanup: remove unused strings and review German and Polish terminology | priority-low | Backlog |
| [#11](https://github.com/Lennart1156/caldrith/issues/11) | Grand Strategy: profile long campaigns and set a performance budget | priority-medium | Planned |

## GitHub categories created

All requested labels exist with descriptions and colours. 26 labels were created and 3 existing labels (`bug`, `documentation`, `accessibility`) were updated in place; existing defaults (such as `enhancement`, `duplicate`, `question`) were left untouched.

- **Development categories (16):** `gameplay`, `grand-strategy`, `classic-rts`, `ai`, `diplomacy`, `economy`, `military`, `world-map`, `ui-ux`, `multiplayer`, `performance`, `accessibility`, `localization`, `modding`, `documentation`, `testing`
- **Issue types (5):** `bug`, `feature-request`, `improvement`, `refactoring`, `regression`
- **Priorities (4):** `priority-critical`, `priority-high`, `priority-medium`, `priority-low`
- **Statuses (4):** `status-planned`, `status-in-progress`, `status-blocked`, `status-needs-testing`

**Project board:** "Caldrith Development Roadmap" at <https://github.com/users/Lennart1156/projects/1>. Status options were replaced with **Backlog / Planned / In Progress / Testing / Completed**; a **Roadmap** board view was created; all 11 issues are on the board (#4 in Testing, #10 in Backlog, nine in Planned; In Progress and Completed are intentionally empty because no issue is active or finished). The project is user-owned and currently private (`public: false`); the issues themselves are public.

## Recommended next development priorities

1. **Browser and device QA for 2.3.0 (#4)** — check the new panels, chips, table and long DE/PL strings in a real browser and on narrow/touch layouts.
2. **Classic RTS balance study re-run (#1)** — measure the AI victory-threat response and check for stalemates or endless retreat loops.
3. **Classic multiplayer reconnect and host migration (#2)** and **Grand Strategy multiplayer foundation (#6)** — the two biggest reliability gaps.
4. **World map readability (#3)** and **Classic battle readability (#8)** — visible polish where the game feels least finished.
5. **Realm-specific event chains (#5)** and **realm-specific long-term projects (#9)** — build on the new four-trait and national-decision identity.
6. **Keyboard navigation (#7)**, **profiling budget (#11)** and **localisation cleanup (#10)**.

See also [QA_REPORT_2.3.0.md](QA_REPORT_2.3.0.md), [BALANCE_REPORT_2.3.0.md](BALANCE_REPORT_2.3.0.md), [RELEASE_NOTES_2.2.0.md](RELEASE_NOTES_2.2.0.md) and [QA_REPORT_2.2.0.md](QA_REPORT_2.2.0.md).

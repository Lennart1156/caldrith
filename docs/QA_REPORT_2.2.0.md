# Caldrith 2.2.0 — QA Report

Date: 2026-12-22
Environment: Linux cloud VM, Node.js v24.22.1, no browser available (cloud browser blocked `127.0.0.1`, no local Chromium binary). All checks below were run in this session on the final 2.2.0 tree.

## Scope of this update

Classic RTS: Town Bell with Town Center shelter (cap 15), direct garrison/ungarrison, map pings via `Alt` + minimap click, idle-soldier hotkey `,`, auto-scout toggle, battle timeline chart. Classic multiplayer: protocol support for the new host-authoritative actions. Grand Strategy: AI statecraft for international organisations and tuned AI ultimatum / peace-congress gates, with translated AI decision log entries.

## Suites run

| Suite | Command | Result | Evidence |
|---|---|---|---|
| Syntax | `node --check` on changed `src/*.js`, `src/grandstrategy/*.js`, `tools/*.mjs` | Clean, exit 0 | Run after the last code edits |
| Classic simulation | `node tools/simtest.mjs` | **ALL CHECKS PASSED**, exit 0, 283 PASS lines | First run after adding Test 15 failed one new check (`2.2.0 ping: invalid coordinates are rejected`, because `Number('10')`/`Number(null)` were accepted). `Game.act` now requires finite numbers; the final run passed all 283 checks (253 previous + 22 Test 15 + 8 Test 16 auto-scout) |
| Grand Strategy | `node tools/gstest.mjs` | **495 passed, 0 failed**, exit 0 | 487 previous + 5 AI-organisation checks + 1 AI decision-log registration check + 2 AI decision-log write-path checks. The first pass used the 2.1.0 version literal; after the 2.2.0 bump, the auto-scout/decision-log changes, the export of `aiDiplomacyAdvanced` and the new write-path checks the suite was re-run (the version assertion now expects 2.2.0) and passed |
| Modding | `node tools/modtest.mjs` | **299 passed, 0 failed**, exit 0 | Unchanged suite |
| Localisation | `node tools/langcheck.mjs` | **LANG CHECK PASSED** | DE 4232/4232, PL 4232/4232, 0 missing, 0 placeholder mismatches, 46 unused extras; EN dynamic 304/304. 35 new strings (21 Classic incl. 4 auto-scout, 12 AI organisation/decision/statecraft, 2 timeline) |
| Saves | `node tools/savetest.mjs` | **82 passed, 0 failed, 2 skipped**, exit 0 | Skips are unsupported cases from 2.1.0 (online match save, GS multiplayer) |
| Multiplayer | `node tools/multiplayer-test.mjs` | **120 passed, 0 failed, 8 skipped**, exit 0 | 111 previous + 6 checks for bell, ping, shelter orders and snapshot sync + 3 checks for auto-scout validation, guest toggle and sync |
| Stress | `node tools/stresstest.mjs` | **120 passed, 0 failed**, exit 0 | Unchanged suite |
| Grand Strategy balance matrix | `node tools/balancetest.mjs --out docs/BALANCE_REPORT_2.2.0.md` | **13/13 jobs, exit 0**, 826 s, report written (10,105 chars) | Tool title/default output updated to 2.2.0 before the run. Long-run averages (3 seeds, 15/30/50 y): active organisations 1.3 / 2.3 / 2.7 (2.1.0: 0 / 0 / 0); ultimatums snapshot metric 0.0 / 0.3 / 0.0 (2.1.0: 0 / 0 / 0); congresses 0.3 / 0.3 / 1.7 (2.1.0: 0 / 0 / 0). The ultimatum metric only counts ultimatums still in the pending/recent list. Other long-run averages stayed close to 2.1.0 (gold 16,054 vs 15,698; population 1,291,640 vs 1,302,341; techs 36.7 vs 37.8 at 50 years) |

### New regression coverage in detail

`tools/simtest.mjs` Test 16 ("2.2.0 auto-scout for idle scouts", 8 checks):

- auto-scout off by default and the scout starts idle; toggle action accepted;
- after 15 ticks (0.5 s) the idle scout has a `move` order with finite coordinates;
- after 15 more simulated seconds the scout has moved more than 40 px (measured 133.5 px in the passing run) and is still moving or waiting between targets;
- save/load keeps the toggle (`autoScout === true`);
- a manual `stop` order leaves the scout idle; within 3 s auto-scout gives it a new `move` order;
- switching auto-scout off, then stopping the scout, leaves it idle and in place for 4 s.

First attempt at this test expected a `move` order after 4 s; the manual check showed the scout can already reach the first nearby frontier target by then (the scout moved 381.9 px in 4 s and was idle again). The check was moved to 0.5 s, which is stable.

`tools/simtest.mjs` Test 15 ("2.2.0 Town Bell, Town Center shelter, map pings and battle timeline", 22 checks):

- villagers gathering wood; first bell ring accepted (`bellOn === true`);
- after 10 s every villager is garrisoned in the Town Center (`cargo.length === 3`);
- sheltered villagers stop gathering (wood unchanged);
- second ring releases everyone, `cargo` empty, `bellOn === false`;
- villagers resume the exact gather order (same tree) and wood income continues;
- timeline samples every 30 s have shape `{t, p:[[5 values] per player]}` and increasing times;
- save/load while the bell is active keeps cargo (3), `bellOn` and the timeline; ringing again after load releases the villagers safely;
- explicit garrison order shelters 3 villagers; `ungarrison` order empties the Town Center;
- a scout cannot take shelter;
- with 20 villagers, exactly 15 are sheltered and the other 5 stay outside;
- destroying the Town Center kills its sheltered villagers (cargo 0, no unit left garrisoned there);
- a realm whose villagers are all sheltered and whose food is 0 is not eliminated; after the Town Center is destroyed the realm is defeated;
- valid ping accepted (`pings.length === 1`, sender pid 0); NaN, string and null coordinates rejected; more than 12 pings are capped at 12; pings expire after 7 simulated seconds.

`tools/gstest.mjs` (8 checks: six AI-organisation checks on seed 2201 with prepared realms Italia, Francia, Byzantium with 5000 gold, 30 prestige/influence, relations 35, plus two decision-log write-path checks on seeds 2202 and 2203):

1. AI realms found or join organisations and log `org_founded`/`org_joined` (result: `trade_league:4`, `defensive_alliance:3`, two `org_founded` decisions).
2. The founding realm's treasury drops by the real fee.
3. After 31 simulated days the monthly dues are paid and `effectiveModifiers` rises by exactly the organisation effect (with the organisation removed the bonus disappears; restoring it brings the same value back).
4. After declaring war on a fellow member, the leaver is removed from the organisation and the AI decision `org_left` is logged (alliance treaties between the pair were removed first so the war could be declared).
5. Organisation founding entries appear in world history (`history.organizationFounded`).
6. The AI decision ids `ultimatum_sent`, `ultimatum_defied` and `congress_hosted` exist in `GS_AI_DECISIONS` with label, text and a placeholder.
7. Seed 2202, day 300, Iberia (expansionist, 60 influence, strong army, every relation 40 except the border neighbour Francia at -5, no treaties): calling `aiDiplomacyAdvanced` sends an ultimatum that Francia accepts (`ultimatums` entry with status `accepted`) and writes an `ultimatum_sent` decision entry whose key is the registered template, whose `vars.target` is `Francia` and whose text contains the target name.
8. Seed 2203, Italia (economic, 500 gold, 60 influence) with a war declared between two other realms: calling `aiDiplomacyAdvanced` hosts one peace congress, sets `lastCongressHostDay` and writes a `congress_hosted` entry with integer `participants >= 1` and `settled >= 0` and the registered key.

`tools/multiplayer-test.mjs` (9 checks):

- `sanitizeAction` accepts `bell`, valid `ping` and `garrison`/`ungarrison` orders, rejects NaN and string ping coordinates;
- a guest ping sent through the real client transport is accepted by the host and tagged with the guest pid;
- a guest Town Bell is accepted and sets only the guest's `bellOn`;
- after snapshot sync, guest and spectator both have the ping and the bell state, with digests equal to the host;
- the second guest bell clears the bell state;
- `sanitizeAction` keeps the auto-scout toggle as a boolean;
- a guest auto-scout toggle is accepted by the host and sets only the guest's flag;
- after sync, guest and spectator both have `autoScout === true` for the guest with digests equal to the host.

## Ad-hoc verification (temporary scripts, not committed)

- `/tmp/test_bell.mjs`, `/tmp/test_bell2.mjs` (earlier session): bell shelter, restore, save/load, ping expiry, garrison cap, ungarrison and Town Center destruction were first exercised here before the Test 15 regression was written.
- `/tmp/test_orgblock2.mjs`: standalone version of the new gstest AI-organisation block; all five conditions printed `true`.
- `/tmp/test_scout.mjs`: standalone auto-scout walkthrough before Test 16 was written (default off, toggle on, move order, movement 133–382 px depending on target distance, save/load flag, resume after stop, off stays idle with 0 px movement).
- Observer Grand Strategy runs (`/tmp/test_diplostate.mjs`, 8 realms, `fractured_kingdoms`, observer AI, no player):
  - seed 1066, 25 years (final gates): 3 active organisations (`economic_union:4`, `cultural_association:3`, `trade_league:4`), AI decisions include `italia:org_founded`, `byzantium:org_founded`; **2** accepted AI ultimatums (`history.ultimatumGold`); 0 peace congresses; 43 wars.
  - seed 8811, 20 years (ultimatum influence gate 11, before the final 10): 2 active organisations (`trade_league:4`, `economic_union:4`); **1** accepted AI ultimatum; 0 congresses.
  - seed 7777, 15 years (final gates): 0 active organisations at the end, 4 `org_left` decisions (Britannia, Germania, Italia, Byzantium left organisations after wars); **1** AI-hosted peace congress (12 August 1074, Italia, 0 wars settled); 0 accepted ultimatums.
  - Earlier attempts with the old 1.8.0-era gates (420/600-day cooldowns, influence 12/16) produced 0 ultimatums and 0 congresses in 25 years on seeds 1066 and 4242; diagnostic scripts showed the cost checks (`sendUltimatum` needs 10 influence, `openPeaceCongress` needs 100 gold + 14 influence and a 365-day global cooldown) were the real blockers. The final gates match the real costs.
- A `tools/gstest.mjs` run made before the last diplomacy-gate edit also passed (492/0); the re-run after the last code edit is the one recorded in the table above.

## Not verified and known limits

- **Browser UI not viewed.** Attempts to open the local page in the cloud browser failed with `net::ERR_BLOCKED_BY_ADMINISTRATOR`; no Chromium/Chrome binary is installed in the VM. Therefore the Town Bell / Ungarrison buttons in the Town Center panel, the two new settings entries, the `R` / `,` key bindings, the ping rings in the world and minimap, the **Scout: On/Off** button and both timeline canvases (victory screen, Statistics) have **not** been visually verified. They are covered only by syntax checks, translation extraction, headless state tests and code review.
- **Browser-only behaviour** (rendering, click handling, audio cue, settings persistence of the new keys, and the Auto/Scout button toast text fixed in the final pass) is untested in 2.2.0.
- The `ultimatum_defied` branch of the AI decision log (a raised gold demand that the target rejects although the 60-gold evaluation passed) is not asserted directly by a test; the `ultimatum_sent` and `congress_hosted` writes are tested directly, and all three ids are registered with translations. AI statecraft in full games was measured with temporary observer runs, which are not deterministic test fixtures in the repository.
- Map pings are shown to all players, including opponents; team-only pings are not implemented.
- `aiOrganizations` caps an AI realm at two organisations at its own entry check, but `foundOrganization` can add other realms automatically, so a realm can end up in more than two organisations; this mirrors the player-facing organisation rules.
- AI ultimatums and congresses stay occasional (measured: 1–2 ultimatums per 20–25 years, 0–1 congress per 15 years in observer runs); they are not guaranteed in every game.
- Grand Strategy has no multiplayer; Classic multiplayer uses the same two transports and limits as 2.1.0.

## Fixes and hardening in the final pass

- **Auto/Scout button feedback (Classic).** `main.toggleAutoAssign` and `main.toggleAutoScout` read `p.autoAssign` / `p.autoScout` again after `sendCommand`, which on the host had already applied the new value. The toast therefore showed the opposite ON/OFF message on the host. Both handlers now compute the requested state first (`const want = !p.autoScout`) and show the toast only when `sendCommand` succeeds. The guest path is unchanged (the guest's player object changes when the snapshot arrives). No browser check was possible; the change was verified by code review and syntax check.
- **AI decision-log write path testable.** `aiDiplomacyAdvanced` is now exported from `src/grandstrategy/diplomacy.js` so `gstest` can call it directly with prepared games; the function body is unchanged. Two new checks assert the `ultimatum_sent` and `congress_hosted` entries.

## Files changed for 2.2.0

- Classic: `src/config.js`, `src/game.js`, `src/sim.js`, `src/main.js`, `src/input.js`, `src/ui.js`, `src/renderer.js`, `src/audio.js`, `src/mp_protocol.js`, `src/lang/de.js`, `src/lang/pl.js`, `game.html`, `assets/icons/bell.svg`, `assets/icons/ping.svg`, `tools/makeicons.mjs`.
- Grand Strategy: `src/grandstrategy/ai.js`, `src/grandstrategy/diplomacy.js`, `src/grandstrategy/data_living.js`, `src/grandstrategy/state.js`.
- Tests/tools: `tools/simtest.mjs`, `tools/gstest.mjs`, `tools/multiplayer-test.mjs`, `tools/savetest.mjs` (header), `tools/stresstest.mjs` (header).
- Docs/version: `package.json`, `index.html`, `README.md`, `HANDOFF.md`, `DEVELOPMENT_CHECKLIST.md`, `ARCHITECTURE.md`, `AI_DESIGN.md`, `GRAND_STRATEGY_ARCHITECTURE.md`, `GRAND_STRATEGY_DESIGN.md`, `docs/RELEASE_NOTES_2.2.0.md`, `docs/QA_REPORT_2.2.0.md`, `docs/BALANCE_REPORT_2.2.0.md`.

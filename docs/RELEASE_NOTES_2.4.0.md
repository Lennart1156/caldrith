# Caldrith 2.4.0 — The Crown & Covenant Update

Release date: 2026-12-23
Save compatibility: Grand Strategy schema 6 unchanged (old saves load; no new save fields are required). Classic RTS `ec_*` save keys unchanged. Online multiplayer adds new relay messages (`rejoin`, `host`, `rejoined`, `rejoin` broadcast); the protocol version is unchanged.

2.4.0 closes four open items from the roadmap issues (#1, #2, #5, #9): realm-owned national projects and realm event chains in Grand Strategy, reconnect and host migration for online Classic RTS matches, and a fresh Classic RTS balance study. It also fixes a bug where temporary event modifiers inside `effects` were ignored. All 2.3.0 features remain. No new dependencies, no build step and no change to the GitHub Pages layout.

## Grand Strategy

### Realm projects (#9)

- **Eight realm-owned national projects** added to `GS_PROJECTS` in `src/grandstrategy/data_world.js` (6 shared → **14 projects** total). Each has `country`, `maxLevel: 5`, cost with `costGrowth`, build days, a lasting modifier set, a province boost and an icon:

  | Realm | Project | Main effects | Province boost |
  |---|---|---|---|
  | Iberia | **Frontier Settlement** | march speed +4 %, build speed +3.5 %, population growth, food +2 % | development, infrastructure |
  | Francia | **Royal Bailiwick** | administration +5 %, tax +3.5 %, build speed +3 % | economy, local administration/tax |
  | Britannia | **Staple Port** | trade +4 %, naval capacity +8 %, tax +2.5 % | local trade, naval capacity |
  | Germania | **Imperial City Charters** | trade +3 %, build speed +4 %, stability +0.6 | economy, local trade |
  | Italia | **Banking Network** | trade +3.5 %, interest −10 %, tax +3 % | economy, local trade |
  | Byzantium | **Theme Estates** | army defence +5 %, recruitment +4 %, supply +3 %, tax +2 % | fortification, development |
  | Scandinavia | **Leidang Fleet** | naval capacity +12 %, recruitment +3.5 %, trade +3 % | local naval capacity, trade |
  | Rus | **River Ports** | trade +4.5 %, supply +4 %, march speed +3.5 % | infrastructure, local trade |

- `startNationalProject` rejects a realm project of another country with the translated error `This national project belongs to another realm.`; `processProjects` drops an active foreign project safely; the AI skips foreign projects and prefers its own (score bonus, stronger for the first level), so AI realms actually build their national project.
- The Projects panel lists only shared projects and the player's own realm projects, and marks them with the translated chip **Realm project**.
- Projects use the existing project mechanics: gold/timber/stone/iron costs, escalating cost per level, construction days, monthly modifier effects, province boost on completion, save/load and history entries. Covered by `gstest` section 16.

### Realm event chains (#5)

- **Eight realm event chains with 16 new events** added to `GS_CHAIN_EVENTS` in `src/grandstrategy/data_politics.js` (16 old events → **32 chain events**):

  | Realm | Chain | Stage 0 → Stage 1 | Trigger pair |
  |---|---|---|---|
  | Iberia | `iberian_frontier` | Settlers for the Frontier → The Pilgrim Road | long peace → peace high |
  | Francia | `capetian_crown` | The King’s Bailiffs → An Assembly of the Realm | recent succession → reform movement |
  | Britannia | `british_wool` | The Wool Staple of {province} → The Narrow Sea Trade | trade hub → long peace |
  | Germania | `germanic_diet` | The Free Cities Demand a Voice → The Imperial Diet Convenes | reform movement → long peace |
  | Italia | `italian_finance` | The Bankers of {province} → The Public Debt of {province} | trade hub → trade hub high |
  | Byzantium | `byzantine_restoration` | The Themata Reborn → The Strategoi’s League | recent defeat → defeat unrest |
  | Scandinavia | `norse_fleet` | The New Jarl’s Fleet → The Sea Kingdom | recent succession → long peace |
  | Rus | `rus_river_trade` | The River Portage of {province} → The Compact of the Princes | trade hub → recent succession |

- `chainTriggerMet` now honours a `country` gate, so a realm chain can start and advance only for its own realm. Triggers use the existing real state checks (peace, succession, reform pressure, defeat, trade hub) and the context is real: trade-hub stages name the actual trade-hub province and the debt/river-portage choices apply a province boost there. Other stages use `tempMods` (temporary realm modifiers with a duration) for their main reward.
- Both choices of every event use existing effect fields only (gold, prestige, influence, stability, legitimacy, estates, `tempMods`, `provinceBoost`), so saves, history, AI and UI need no new schema.
- The 16 events and all 32 choices have German and Polish translations; `gstest` checks both chain stages, the wrong-country rejection, choice resolution (including temporary modifiers and history) and the event shapes.

### Fixed bug: temporary modifiers inside event effects

- Chain events (including the older ones from earlier releases) store their temporary modifiers as `effects.tempMods`. `applyEffects` in `src/grandstrategy/politics.js` did not handle that key, so those temporary modifiers were **silently ignored** whenever a choice was resolved. `applyEffects` now applies them as timed modifiers (`<id>_temp`, with `expiresDay`), and `chooseAIEvent` reads `e.tempMods` so AI choices value them too. This makes existing chain temporary effects work as designed; the new 2.4.0 chains rely on it.

## Classic RTS

### Online reconnect and host migration (#2)

- **Relay (`tools/server.mjs`):** the room stores its `roster` when the host starts the match. `electHost` picks the new host from the remaining connected roster members (roster order, players before spectators) and `leaveRoom` promotes that player, broadcasts `{t:'host', from:'server', hostId, previous}` and keeps the room alive. A new `rejoin` message is accepted only for roster members: the relay answers `{t:'rejoined', from:'server', hostId, started:true}` and broadcasts `rejoin` to the other peers.
- **Protocol and network layer (`src/mp_protocol.js`, `src/net.js`):** `HostSession(roster, opts)` accepts a starting `lastSnapSeq` for a migrated host. `net.js` adds `reconnectOnline(url)` and handles `rejoined`, `host` and `rejoin`, with callbacks `onRejoined`, `onHostChanged(hostId, isSelf, prev)` and `onPeerRejoined(from, name)`; lobby-host changes refresh the lobby view.
- **Client (`src/main.js`):** a dropped online client retries the connection with `tryReconnectClient()` (up to 5 tries on a timer) and rejoins the same room and peer id. On success it receives a full authoritative snapshot with the latest state and can command its realm again. Other clients get `onPeerRejoined` to restore the lobby member and request a fresh snapshot. A client that is promoted (`onHostChanged`) switches to the host role with `HostSession(app.mpRoster, { lastSnapSeq })`, restores AI players with `ensureAI`, continues snapshots from the last sequence number and sends a snapshot at once. A client that loses the host no longer ends the match; it waits for the relay's host election.
- **Tests (`tools/multiplayer-test.mjs`):** the real Net/Game/relay suite now covers 2-player host promotion, a dropped client reconnecting with the same peer id and receiving the full state, a 3-client room where the host leaves and the promoted host continues the match with the AI opponent and an active swordsman battle, checksum continuity and commands after migration. **133 passed, 0 failed, 6 skipped** (was 120 / 0 / 8; the two old "host loss ends match" skips became real reconnect and migration tests).
- **Limits:** the relay does not pause the match and does not replay missed commands — the rejoining peer receives the full current snapshot. A host that drops is not taken back as host; it rejoins as an ordinary client if it reconnects, while the remaining player becomes host. Local same-browser tabs (BroadcastChannel transport) have no relay, so host migration and online reconnect apply to the WebSocket relay transport only. The browser UI and toasts were not viewed (no browser in the VM).

## Balance study (#1)

- Classic RTS 57-match balance study re-run on 2.4.0 with the 2.3.0 AI victory-threat response active, written to `docs/BALANCE_REPORT_CLASSIC_2.4.0.md` and copied to the root `BALANCE_REPORT.md`. Determinism check PASS (the same match run twice gave identical result and statistics).
- The report now includes a **Victory types** table (36 conquest, 5 relic, 0 wonder, 16 timeouts) and the section about earlier balance passes is labelled as such instead of claiming old numbers as current; a run record lists command, worker count, runtime (57/57 matches in 280.8 s) and the deterministic verification. Average match durations moved by −10 s to +78 s per civilization (for example Edenmoor 1402 s → 1276 s, Valdoria 1306 s → 1381 s); the summed timeout column fell from 40 (2.0.0) to 38, so the 2.3.0 victory-threat AI shows no sign of more stalemates in this matrix. The 2.0.0 report had no victory-type breakdown, so the 2.4.0 table is the first archived outcome split.
- Win rates (decisive matches): Kaldmark 70 % (7/10), Valdoria 67 % (6/9), Edenmoor 60 % (6/10), Ravengard 56 % (5/9), Aurelia 50 % (6/12), Luminar 50 % (5/10), Grimhold 33 % (4/12), Thalassara 20 % (2/10 with 5 timeouts); spread 50 %. **No balance value was changed in 2.4.0.** Kaldmark and Valdoria remain flagged high, Grimhold and Thalassara low; follow-up issues #12 (high: Kaldmark, Valdoria) and #13 (low: Grimhold, Thalassara) on GitHub give concrete next steps (larger sample, one test change at a time). Exact numbers and victory-type counts are in the report, the QA report and the issues.
- The re-run numbers use the same 57 matches and `--verify` as in 2.0.0; small differences from the 2.0.0 report come from the 2.1.0–2.3.0 changes (for example the AI victory-threat response and multi-rivalry diplomacy) and from the updated report generator.

## Tests, translations and version

- **Translations:** 88 new English keys appended to `src/lang/de.js` and `src/lang/pl.js` (4,299 → **4,386 keys each**, 0 missing, 0 placeholder mismatches, 47 unused extras); EN dynamic defaults 304/304; `node tools/langcheck.mjs` → `LANG CHECK PASSED`.
- **Grand Strategy tests:** `gstest` new section 16 "2.4.0 crown and covenant" (15 checks) covers the 8 realm projects, foreign project rejection, start/completion/history, province boost, save/load, UI panel, AI start and completion, chain shapes and effect keys, trigger gating for both stages and wrong-country rejection, choice resolution with `tempMods` and history, and translations. Total **536 passed, 0 failed**.
- **Classic tests:** `simtest` **290 passed, 0 failed** (the balance-framework header check was updated for the new report section names); `modtest` **299 passed, 0 failed**; `savetest` **82 passed, 0 failed, 2 skipped**; `stresstest` **120 passed, 0 failed**.
- **Grand Strategy balance matrix:** `docs/BALANCE_REPORT_2.4.0.md` (observer-AI, 192 provinces, 50 years, 13 jobs). Results are recorded in `docs/QA_REPORT_2.4.0.md`.
- **Version:** 2.4.0 in `package.json`, `GS_GAME_VERSION`, `index.html`, `tools/balancetest.mjs` and the test version assertions. Save schema stays 6.

## Docs

- New: `docs/RELEASE_NOTES_2.4.0.md`, `docs/QA_REPORT_2.4.0.md`, `docs/BALANCE_REPORT_CLASSIC_2.4.0.md`, `docs/BALANCE_REPORT_2.4.0.md`; root `BALANCE_REPORT.md` replaced with the Classic 2.4.0 report.
- Updated: `README.md`, `HANDOFF.md`, `ARCHITECTURE.md`, `AI_DESIGN.md`, `GRAND_STRATEGY_DESIGN.md`, `DEVELOPMENT_CHECKLIST.md`.

## Known limits

- Browser UI and visuals were not viewed (no browser in the cloud VM); all UI checks are HTML-level headless tests. Reconnect, host migration and their toasts are tested headlessly against the real relay and game modules, not clicked in a browser.
- Grand Strategy multiplayer, multiplayer save/load and AI takeover of a dropped human player remain out of scope (tracked in the open roadmap issues).
- German and Polish texts are checked for key coverage and placeholders, not proofread by native speakers.
- A single 57-match Classic study and a single Grand Strategy observer matrix are evidence, not statistically strong proof; balance flags are review triggers, not automatic nerfs.

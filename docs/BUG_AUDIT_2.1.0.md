# Caldrith 2.1.0 — Bug Audit

Date: 2026-12-22
Release: 2.1.0 — The Stability & Multiplayer Update
Scope: Classic RTS (`game.html`, `src/`), Grand Strategy (`strategy.html`, `src/grandstrategy/`), multiplayer (`src/net.js`, `src/main.js`, `src/mp_protocol.js`, `tools/server.mjs`), saves, AI, simulation, UI, localization, modding, map rendering and WebGL 2D fallback.

This audit records the defects found during the 2.1.0 pass. It does not claim that the project is bug-free. Fixed items have a regression check or a documented browser verification. Unfixed limits and unsupported features are listed at the end and in `docs/QA_REPORT_2.1.0.md`.

Severity: **Critical** = security, corruption or match-breaking; **High** = incorrect simulation/save or serious exploit; **Medium** = broken path or data loss risk; **Low** = UI, accessibility or documentation.

## Summary

| ID | Area | Severity | Status |
|---|---|---|---|
| A-01 | Classic RNG state truncated on save/load | High | Fixed and tested |
| A-02 | Grand Strategy schema 0/1 migration skipped schema-2 fields | High | Fixed and tested |
| A-03 | Grand Strategy `listSaves` accepted structurally invalid saves as valid | High | Fixed and tested |
| A-04 | Grand Strategy `loadFromSlot` wrote migration backups for corrupt files | Medium | Fixed and tested |
| A-05 | Classic `marketTrade` accepted invalid amounts | High | Fixed and tested |
| A-06 | Classic `cancelTrain` accepted invalid queue indexes | Medium | Fixed and tested |
| A-07 | Classic `ui.js` ran a dead interval every 3 seconds | Low | Fixed |
| A-08 | Classic edge scrolling drifted the camera over HUD panels | Low | Fixed and browser-verified |
| A-09 | Classic narrow top bar clipped its wrapped second row | Low | Fixed and browser-verified |
| A-10 | Landing page nav overflowed horizontally at 768×1024 | Low | Fixed and browser-verified |
| A-11 | Diplomacy gift buttons had identical accessible names | Low | Fixed (label verified, no screen-reader pass) |
| A-12 | Multiplayer trusted sender ids, spectators and unsigned snapshots | Critical | Fixed and tested |
| A-13 | README claimed multiplayer “ready states” that do not exist | Low | Fixed (documentation) |
| A-14 | Dead condition in Grand Strategy `worldDetail` migration | Low | Simplified, behavior locked by test |

---

## Fixed defects

### A-01 — Classic RNG state was not preserved across save/load (High)

**Where:** `src/util.js` (`RNG.next`, `getState`, `setState`).

**Problem:** `RNG.next()` added the LCG increment to `this.s` without wrapping to 32 bits. The state could grow above `0xffffffff` and eventually lose integer precision. `getState()` returned that large number, so the saved `rng` value was not a 32-bit integer; `setState()` truncated it with `>>> 0` when loading. After a save and load, the random sequence could differ from the live game, breaking deterministic resume and replaying different events, AI rolls and resource results.

**Reproduction:** Start a Classic match, run enough simulation ticks that the RNG state exceeds 32 bits, save, load, then compare the RNG state and subsequent unit/event outcomes. The saved value was larger than `0xffffffff`; after loading, `rng.getState()` differed from the live state.

**Fix:** Wrap `this.s` to an unsigned 32-bit integer on every `next()` call (`>>> 0`), return `this.s >>> 0` in `getState()`, and sanitize input in `setState()`.

**Regression tests:** `tools/simtest.mjs` checks that the serialized RNG stays 32-bit after long play, exact state restoration, and identical live/loaded outcomes after 180 further ticks. `tools/savetest.mjs` performs deterministic save/load resume checks for Classic RTS.

**Verification:** `simtest` ALL CHECKS PASSED; `savetest` 82 passed / 0 failed.

---

### A-02 — Grand Strategy schema 0 and schema 1 migrations skipped the schema-2 block (High)

**Where:** `src/grandstrategy/save.js` (`migrateSave`).

**Problem:** The schema-1 migration set `schema = 2` before the `if (schema < 2)` block. As a result:
- schema 1 saves skipped the schema-2 fields (`diplomacy.rivals`, `diplomacy.memories`, `mapHistory`, `settings.historyYear`);
- schema 0 saves skipped both the schema-1 port conversion and the schema-2 block.

Later code and `initializeState` filled some defaults, but migrated old saves could be missing arrays or fields until other systems touched them, producing inconsistent state for old saves.

**Reproduction:** Take a schema 0 or schema 1 save and call `migrateSave()`. In the old code, `state.mapHistory` was absent for schema 0, and `diplomacy.rivals`/`memories` and `settings.historyYear` were not set by the schema-2 migration for schema 1.

**Fix:** Merge the schema-1 port conversion into one `if (schema < 2)` block that also creates the schema-2 arrays/fields and advances `schema = 2`.

**Regression tests:** `tools/gstest.mjs` adds a schema-0 regression check for `mapHistory`, `diplomacy.rivals`, `diplomacy.memories`, `settings.historyYear === null` and `victory`, alongside the existing schema-0 and schema-1 migration tests. `tools/savetest.mjs` covers schema 0–5 migrations.

**Verification:** `gstest` 487 passed / 0 failed; `savetest` 82 passed / 0 failed.

---

### A-03 — Grand Strategy `listSaves` reported invalid JSON shapes as valid saves (High)

**Where:** `src/grandstrategy/save.js` (`listSaves`).

**Problem:** `listSaves` only treated JSON parse errors as corrupt. Valid JSON such as `[]`, `null`, `{"foo":1}`, or an object with missing/non-object `state`, `countries` or `provinces` was shown as an ordinary save slot with `corrupt` undefined. The save menu could offer a damaged file as loadable, and loading failed or behaved unpredictably.

**Reproduction:** Put `[]` or `{"state":null}` into a `gs_save_*` slot; the old `listSaves` returned an entry without `corrupt: true` (or threw on `null` access).

**Fix:** Validate the shape before building metadata: the top-level value, `state`, `state.countries` and `state.provinces` must be non-null non-array objects; `meta`, if present, must be an object. Otherwise return `{ slot, empty: false, corrupt: true }`.

**Regression tests:** `tools/savetest.mjs` writes malformed and structurally invalid slots and checks listing, loading and preservation of the original text.

**Verification:** `savetest` 82 passed / 0 failed.

---

### A-04 — Grand Strategy `loadFromSlot` backed up corrupt files as if they were saves (Medium)

**Where:** `src/grandstrategy/save.js` (`loadFromSlot`).

**Problem:** The migration backup (`gs_save_backup_<slot>`) was written whenever `oldSchema < GS_SCHEMA`, before checking that the parsed file was shaped like a save. Loading a corrupt legacy-schema file overwrote any previous good backup with corrupt text.

**Reproduction:** Write a valid JSON file with `meta.schema = 0` but no usable `state` structure into a slot that has a good backup; call `loadFromSlot()`. The old code replaced the backup with the invalid file.

**Fix:** Only create the migration backup when `hasStateShape` is true (object save with object `state.countries` and `state.provinces`). Corrupt files remain untouched and no backup is written for them.

**Regression tests:** `tools/savetest.mjs` verifies that corrupt and invalid-shaped files are not backed up and that real old-schema saves still receive a backup.

**Verification:** `savetest` 82 passed / 0 failed.

---

### A-05 — Classic `marketTrade` accepted negative, zero, fractional, oversized and non-numeric amounts (High)

**Where:** `src/game.js` (`marketTrade`).

**Problem:** Market trades validated the resource id and market ownership only. A negative `sell` amount reversed the trade and could add resources while paying gold; fractional amounts created fractional resources; zero or string/`NaN`/`Infinity` amounts corrupted resource state or produced meaningless trades.

**Reproduction:** Call `game.marketTrade(0, 'food', 'sell', -10)` with a Market. The old code reduced the amount calculation and credited resources incorrectly. Calling with `2.5`, `Infinity`, `NaN` or `'10'` was not rejected by the method.

**Fix:** Default `amount == null` to `BALANCE.marketAmount`; reject non-numbers, non-finite values, values `<= 0`, values above `100000`, and non-integers. The existing action wrapper still passes `action.amount || BALANCE.marketAmount` for omitted/zero action amounts.

**Regression tests:** `tools/simtest.mjs` asserts rejection of `-10, 0, 2.5, 100001, Infinity, NaN, '10'` with unchanged resources, plus a valid trade of 10 food.

**Verification:** `simtest` ALL CHECKS PASSED.

---

### A-06 — Classic `cancelTrain` accepted invalid queue indexes and could throw (Medium)

**Where:** `src/game.js` (`cancelTrain`).

**Problem:** The index check was `idx < 0 || idx >= b.queue.length`. `NaN`, fractional values (`1.5`) and non-numeric values failed neither comparison, so `b.queue[idx]` could be `undefined` and `UNITS[q.type]` threw a runtime error. Out-of-range integer indexes were rejected, but non-integers were not.

**Reproduction:** Queue a unit, then call `game.act(0, { type: 'cancelTrain', building: tc.id, index: NaN })` or `index: 1.5` (with one queued unit). The old code threw or removed the wrong entry.

**Fix:** Require `Number.isInteger(idx)` before the bounds check.

**Regression tests:** `tools/simtest.mjs` checks that `1.5`, `'0'`, `99`, `-1` and `NaN` are rejected without throwing, and that a valid cancel still removes the queued unit.

**Verification:** `simtest` ALL CHECKS PASSED.

---

### A-07 — Classic UI ran a dead no-op interval every 3 seconds (Low)

**Where:** `src/ui.js`.

**Problem:** A `setInterval(..., 3000)` with no work was created at UI startup and never cleared. It added a timer for the lifetime of the page with no effect.

**Fix:** Removed the dead interval. No replacement timer was added; existing HUD update logic already refreshes the panels.

**Verification:** Static diff review and browser Classic runs (no console errors; HUD updates in the real browser).

---

### A-08 — Classic edge scrolling moved the camera while the pointer was over HUD controls (Low)

**Where:** `src/input.js` (`_mousemove`, `update`).

**Problem:** Edge scrolling only checked whether the mouse was inside the window. Resting the pointer on the top bar, a side panel, the minimap or a menu near the window edge could keep scrolling the camera, drifting the view while the player read or clicked UI.

**Reproduction:** Enable edge scrolling, move the pointer over an edge-touching HUD control such as the idle-villager button near the left edge, and wait. The camera moved in the old code.

**Fix:** Track `mouse.overUi` from `mousemove` targets matching `#topbar, #leftPanel, #econPanel, #selPanel, #bottomBar, #minimapWrap, #cmdPanel, #overlay, #modal, #boot, #toasts, .panel, .card` and suppress edge scrolling while true. Keyboard, middle-mouse panning and touch panning are unchanged.

**Browser verification:** At mobile width, the pointer was held over `#btnIdle` for 1.2 s: camera did not move and `mouse.overUi` was true. Keyboard, right-click move and touch pan were separately exercised in the real browser.

---

### A-09 — Classic top bar clipped its wrapped second row at narrow widths (Low)

**Where:** `style.css` (`@media (max-width: 780px)`).

**Problem:** With wrapping enabled, the non-touch top bar kept a fixed height. At narrow window widths (for example 432×693 in a desktop-style context), the second row (age badge, population and speed controls) was clipped by about 2 pixels. The touch rule had `height: auto`, the non-touch rule did not.

**Reproduction:** Open Classic RTS in a non-touch narrow viewport and measure the top bar: children extended below the top bar bounding box.

**Fix:** Add `body:not(.touch) #topbar { height: auto; min-height: 48px; padding: 3px 5px; }` inside the existing narrow-width media query.

**Browser verification:** At 432×693 non-touch: top bar height 59 px, resource row 3–24 px, second row 28–55 px, no clipping and no horizontal overflow. At 390×844 touch emulation: top bar height 52 px, rows 3–24 px and 27–48 px, fully visible.

---

### A-10 — Landing page navigation overflowed at 768×1024 (Low)

**Where:** `landing.css`.

**Problem:** The landing page hid its text navigation links only below 760 px. At 768 px tablet width, the links plus the Play button did not fit, producing horizontal overflow.

**Reproduction:** Open the landing page at 768×1024 and compare `document.scrollWidth` with `clientWidth`. Before the fix the page overflowed; after the fix no horizontal overflow remains.

**Fix:** Add `@media (max-width: 980px) { .nav a:not(.btn) { display: none; } }`. The Play button remains visible. Larger breakpoints and desktop navigation are unchanged.

**Browser verification:** Landing page measured at 1920×1080, 1600×900, 1366×768, 1024×768, 768×1024 and 390×844 after the fix: `scrollWidth == clientWidth` at every size.

---

### A-11 — Diplomacy gift buttons shared the same accessible name (Low)

**Where:** `src/ui.js` (diplomacy panel).

**Problem:** Every gift button was labelled only “Gift 100 …” / `Gift` with the same accessible name across resources. A screen reader or voice-control user could not tell gold from food, wood or stone.

**Fix:** Add `aria-label="${t('Gift')} 100 ${resName(...)}"` to each gift button, using the existing translation and resource name helpers. Translated strings already existed (no new keys).

**Verification:** Label added by code review and confirmed through `langcheck` (0 missing keys); a real screen-reader pass was not done and is listed as a limitation.

---

### A-12 — Multiplayer trust, authorization and snapshot integrity issues (Critical)

**Where:** `src/net.js`, `src/main.js`, `tools/server.mjs` (now also `src/mp_protocol.js`).

**Problems found in the 2.0.0 implementation:**
1. **Arbitrary sender/player ids:** Command messages carried `from`/`pid`; the host trusted them. A client could claim another player's id and issue orders or trades as that player.
2. **Spectators could command:** The UI hid controls, but a spectator could call the network command path or inject a command message; the host did not reject it.
3. **All humans were on one team:** Multiplayer match setup put every human on team 100 by default, so human players were allies instead of opponents unless manually configured.
4. **No relay identity binding:** The WebSocket relay did not bind a connection to the first client id it announced. A second connection could reuse an id, a non-host could send lobby updates or snapshots, and lobby/start authority was not enforced. Room codes were normalized differently by different sides.
5. **Join/create race:** The UI connect flow could attach lobby actions before the socket/channel opened; a join could be sent before creation, and queued connect could use the wrong room or be dropped.
6. **Unsigned snapshots:** Clients applied snapshots without checking a sequence number or state digest. Stale, duplicate, out-of-order or corrupted snapshots could regress or corrupt the client view silently.
7. **Post-end and replayed commands:** The host accepted commands after a match finished, and a replayed wire command could run twice. Malformed action payloads were not strictly limited or validated.

**Fix:**
- Added DOM-free `src/mp_protocol.js`: strict command allow-list (`MP_CMD_TYPES`), order-type and diplomacy-proposal allow-lists, action size limit (8192 bytes), unit list caps (400), finite number checks, lobby roster with stable player ids and spectator `pid = -1`, and multiplayer match configuration that puts humans on separate teams unless explicit teams are configured.
- `src/net.js`: queued connect/create/join, room-code normalization shared with the relay, command sequence numbers and replay protection, strictly increasing snapshot sequence checks, duplicate/out-of-order rejection, deterministic state digest verification, structured desync reports, acks, clear error codes (`no_host`, `lobby_full`, `match_started`, `host_exists`), host disconnect notification.
- `tools/server.mjs`: binds each socket to the id in its first message, rejects a second connection with an existing id, only lets the host send lobby updates, start and snapshots, rejects non-host lobby/snapshot/start attempts, rejects commands before start, limits room/members/name/chat sizes, ignores malformed messages without closing the connection, and routes rejections privately.
- `src/main.js`: host maps each command to the sender's roster player id (ignoring claimed ids), rejects spectators, non-members, commands after match end and replayed sequence numbers; validates actions through `sanitizeAction`; clients refuse to send as spectators; rejected/tampered snapshots are not applied, desyncs are recorded and the next valid snapshot recovers the client. Commands after match end are rejected.
- `src/save_slots.js`: Classic save-slot helper shared by UI/tests; Classic `ec_*` keys remain untouched by Grand Strategy.

**Tests:** `tools/multiplayer-test.mjs` exercises the real Net/Game/relay code with real WebSocket and BroadcastChannel transports. It covers protocol validation, forged/replayed commands, spectator restrictions, separate human teams, the join/create race, relay identity binding and spoofed host/start/snapshot attempts, malformed traffic, two/three/four/eight-player sessions, simultaneous orders and construction, diplomacy, match end, stale/duplicate/out-of-order/corrupted snapshots, desync reporting and recovery, latency/loss/reordering, guest disconnect and host disconnect notification. Result: **111 passed, 0 failed, 8 skipped** (unsupported items listed below).

**Browser verification:** Two independent real browser tabs (same browser profile, local BroadcastChannel transport) created/joined a lobby, started a match as host and guest, rejected a guest pause attempt with “Only the host can pause a multiplayer match.”, and synchronized a guest-originated villager move and a host-originated villager move; snapshots/digests agreed in the Node suite. WebSocket relay play through the browser UI was not exercised manually; it is covered by the Node suite against the real bundled server.

---

### A-13 — README advertised non-existent multiplayer “ready states” (Low)

**Where:** `README.md` (multiplayer feature bullet).

**Problem:** The README claimed a lobby with “teams and ready states”. There is no readiness flag or ready check in the lobby protocol or UI; the host can start with any number of present players and empty slots become AI.

**Fix:** Corrected the README wording to describe lobby teams and civilization choices. Readiness remains unsupported and is documented in `docs/MULTIPLAYER_TEST_REPORT_2.1.0.md` and `docs/QA_REPORT_2.1.0.md`.

**Verification:** Documentation review; covered as a SKIP in `tools/multiplayer-test.mjs`.

---

### A-14 — Redundant condition in Grand Strategy `worldDetail` migration (Low)

**Where:** `src/grandstrategy/save.js` (`migrateSave`).

**Problem:** The migration assigned `worldDetail` only when missing, but the expression still compared the already-falsy value with `state.settings.worldDetail === 'expanded'`. This was dead/confusing code and obscured how world size is derived for old saves.

**Fix:** Derive it directly from the saved province count: `provCountOld > 96 ? 'expanded' : 'classic'`. Existing 192-province saves and 96-province saves keep their world; a schema-5 regression check locks this derivation.

**Verification:** `gstest` schema-5 test passes.

---

## Additional version/documentation updates made during the audit

- `package.json` version and description updated to 2.1.0; scripts added for `test:saves`, `test:multiplayer`, `test:stress` and `test:mods`.
- `GS_GAME_VERSION` in `src/grandstrategy/state.js` updated to `2.1.0`; save schema remains `6` so 2.0.0 saves load unchanged.
- `index.html` landing page version references updated to 2.1.0.
- `tools/balancetest.mjs` report title and default output path updated to `docs/BALANCE_REPORT_2.1.0.md`; the 2.0.0 balance report and release notes remain in `docs/` as history.
- README, HANDOFF, ARCHITECTURE, GRAND_STRATEGY_ARCHITECTURE, GRAND_STRATEGY_DESIGN, AI_DESIGN and DEVELOPMENT_CHECKLIST updated with 2.1.0 status, test counts and known limits.
- New documents: `BUG_AUDIT_2.1.0.md`, `QA_REPORT_2.1.0.md`, `MULTIPLAYER_TEST_REPORT_2.1.0.md`, `PERFORMANCE_REPORT_2.1.0.md`, `RELEASE_NOTES_2.1.0.md`.

---

## Reviewed without a confirmed defect

- **Grand Strategy World Detail inference** — after simplifying A-14, province-count rules match the 2.0.0 behavior for all tested schemas; no data loss observed.
- **Localization** — all 4,197 keys in `src/lang/de.js` and `src/lang/pl.js` have translations and matching placeholders; 304 dynamic English keys checked. 46 extra dictionary keys are unused and allowed by the checker. Machine checks do not judge translation quality; native review is still recommended.
- **Modding layer** — existing mod tests (`modtest`) pass without changes in this pass.
- **Balance tooling** — no balance numbers were altered in 2.1.0; the Grand Strategy matrix was re-run as a regression check and writes `docs/BALANCE_REPORT_2.1.0.md`.
- **Audio** — code paths reviewed only; no audible verification was possible in the headless environment. Settings toggles were exercised in the browser.

## Known unsupported or untested behavior (not hidden)

- No Grand Strategy multiplayer; no networking exists in `strategy.html` or `src/grandstrategy/`.
- No host migration: when the host disconnects, clients are notified and the match ends.
- No mid-match reconnect/resync for a dropped player; a dropped player cannot rejoin a running match.
- No multiplayer save/load or resuming an online match from a file; Classic saves are local single-player state.
- No ready flags; no AI takeover of a dropped player's realm.
- Online rooms need `node tools/server.mjs` (WebSocket); GitHub Pages is static and serves local-tab multiplayer only.
- No NAT traversal/TURN; no real remote-internet server testing was done.
- Grand Strategy has no browser-tested path from start screen through every event chain/decision in this pass; automated `gstest` covers the systems and the browser pass covered panels, map, 2D/3D switching, settings, save/load and context loss.
- Real touch hardware, non-Chromium browsers, physical GPUs, screen readers and long-duration memory profiling were not available in this environment.

# Caldrith 3.0.0 — The Shared Crown Update: plan

Date: 2026-12-24. Based on 2.4.0 (commit `bfa9c1a`, main `b103cef`) and the open roadmap issues.

## Why this update is different

2.4.0 made the world deeper for one player. 3.0.0 opens the Grand Strategy campaign to several
human players in one shared, deterministic world and removes the biggest readability and
accessibility gaps. It is a major version because it adds a new transport and seat model,
a new save schema (7) and a new set of regression suites.

Working title: **Caldrith 3.0.0 — The Shared Crown Update**.

## Scope for 3.0.0

| Theme | Issue | Result |
|---|---|---|
| Grand Strategy shared campaign multiplayer (flagship) | #6 | Host-authoritative campaign over the existing WebSocket relay. Lobby with room code, human seats per realm, observers, deterministic day lockstep, host-validated commands, state checksums, reconnect with full snapshot, save/load that keeps every human seat. Headless test with two clients over 365 simulated days. |
| World map readability pass | #3 | Clear border hierarchy (realm / province / selection) in 2D and 3D, overlap-free capital and country labels at default zoom including long DE/PL names, distinct army-movement and trade-route styles with a legend, colour-blind check, measured frame budget, 2D/3D parity. |
| Grand Strategy keyboard navigation | #7 | Visible focus ring, full Tab order, focus trap in modals with focus restore on close, Escape closes the topmost dialog, hidden panels not focusable, documented shortcuts for panels, map modes, time controls, help and saves, accessible dialog roles. |
| Classic RTS battle readability and control feedback | #8 | Clearer selected/hovered unit and building status, readable large battles (health bars, target/order feedback), mixed-army target selection test, immediate feedback for attack-move, formation and group orders, no balance or simulation rule change. |
| Grand Strategy performance budget | #11 | Reproducible profiler (`tools/profstest.mjs`) with 10/30/50-year observer runs, wall time, simulated days per second, peak memory, top systems, deterministic checksum before/after and documented budgets in `docs/PERFORMANCE_REPORT_3.0.0.md`. |

## Deferred (kept open, with reasons)

- **#4 Browser and device QA pass** — no Chromium or real device is available in this VM.
  Headless HTML/state tests cannot replace a real browser pass. The release notes and QA report
  say clearly what was not viewed.
- **#10 Localisation cleanup** — large dictionary cleanup with native-speaker terminology review;
  every new 3.0.0 string is translated in DE/PL and `langcheck` must pass with 0 missing keys.
- **#12 / #13 Classic balance follow-ups** — need a larger-sample Classic matrix
  (`--repeat=2`) and careful one-change-at-a-time value tests. Not mixed into a feature release
  without measurements.

## Grand Strategy multiplayer design (#6)

### State and seats

- `state.multiplayer = { version: 1, enabled: true, hostCountry, seats: { [countryId]: { name, host, joinedDay } } }`
  is part of the deterministic state and is saved. Single-player keeps `multiplayer: null`.
- `state.playerId` stays the host realm in the canonical state so all existing deterministic
  systems and notifications remain stable. A seat helper in `state.js`
  (`isMultiplayer`, `isHumanSeat`, `humanSeatIds`) replaces direct human checks where AI must
  skip a human realm.
- AI never runs for a human seat in multiplayer. AI difficulty stays competence-only.
- The UI shows the local seat's realm: the session sets `game.localPlayerId`; UI code reads it
  instead of assuming `state.playerId`.

### Protocol (over the existing relay, no new dependencies)

- New `GS` message family on `tools/server.mjs`: `gscreate`, `gsjoin`, `gslobby`, `gsstart`,
  `gsday`, `gscmd`, `gsres`, `gssnap`, `gscheck`, `gsrejoin`, `gsleave`, `gschat`.
- Host creates the room, keeps the roster and seat map, and is the only peer allowed to send
  `gslobby`, `gsstart`, `gsday`, `gssnap`. Clients join with a peer id and may only send
  `gscmd` / `gscheck` for their own seat plus chat. The relay validates identity, host-only
  messages and message sizes; game rules are validated by `dispatchCommand` on the host.
- Deterministic day lockstep: the host is the only clock. Every simulated batch of days is
  broadcast as `gsday { days, dayCount, hash }`; clients apply the same days to their own state
  and check the hash. Commands are sent to the host, validated once, and broadcast as
  `gscmd { seat, command, result, seq }` in the exact order applied. Clients apply the command
  through the same `dispatchCommand` code path. Time controls (`setSpeed`, `pause`, `resume`,
  `togglePause`) belong to the host seat.
- Checkpoint snapshot: the host sends a full serialized state snapshot on start and on rejoin.
  Clients keep their local view settings (camera, map mode, labels, history year) when they
  load a snapshot; checksums ignore view fields.
- Checksum: `gsStateHash(state)` over canonical JSON with sorted keys, excluding view-only
  settings (`camera`, `mapMode`, `showBorders`, `showLabels`, `colorblind`, `historyYear`) and
  any local view fields. Mismatch reports a desync and the host answers with a fresh snapshot.

### Save and rejoin

- `GS_SCHEMA` becomes 7. `migrateSave` upgrades 6 → 7 by adding `multiplayer: null`.
  Existing single-player saves load unchanged.
- A saved multiplayer campaign keeps `state.multiplayer.seats`. Loading it in the start screen
  offers **Host saved campaign**: the host reopens a room and the lobby restores the saved
  human seats. A joining peer claims the saved seat with the same peer name (or is assigned an
  unused saved seat by the host); remaining realms stay AI.
- A disconnected peer can rejoin the running room with the same peer id; the relay answers
  `gsrejoin` and the host sends a full snapshot plus the current day and seat. A closed host
  ends the session cleanly for clients (message shown); the saved campaign can be re-hosted
  from a save. Host migration for Grand Strategy is out of scope for this foundation and is
  named as a limit.

### UI

- Start screen gains **Play with friends**: Host a shared campaign (uses the selected scenario,
  seed, world and your realm) or Join a room by code.
- Lobby modal: room code, member list, seat picker for free realms, host start button, status.
- In-game connection bar: room code, your realm, host name, status, synced day, checksum state,
  Leave button. Event modals for the local seat are resolved through the host; the host pauses
  while its own event is open.
- New module `src/grandstrategy/ui_mp.js` renders the lobby/status HTML; sessions live in
  `src/grandstrategy/multiplayer.js` + `src/gs_net.js`.

### Verification

- `tools/gsmp-test.mjs`: real `tools/server.mjs` relay, real WebSocket clients, real
  `GrandStrategyGame`/`dispatchCommand`/`save.js`.
  - host + two clients, three human seats, room create/join, seat claim, start snapshot;
  - 365 simulated days with commands from both clients (construction, research, army move,
    event choice), host-only time controls; equal checksums and day counts at checkpoints and
    at the end;
  - rejected foreign/unauthorised commands leave state unchanged;
  - save → load restores all human seats and accepts commands from each seat again;
  - rejoin with the same peer id gets a full snapshot and catches up with the host;
  - desync handling and host-only relay enforcement (forged `gsday` from a client rejected);
  - single-player `gstest` chain unchanged.
- Existing suites must stay green: `gstest`, `simtest`, `modtest`, `savetest`,
  `multiplayer-test`, `stresstest`, `langcheck`, `node --check`.

## Other workstreams

- **Map readability (#3)**: work in `src/grandstrategy/ui_map2d.js` and `src/renderer3d/*`;
  `tools/maptest.mjs` checks border hierarchy values, label collision, route styles, colour-blind
  contrast and a measured render-prep budget. 3D and 2D use the same style constants.
- **Keyboard navigation (#7)**: new `src/grandstrategy/a11y.js` (focus trap, focus restore,
  shortcut registry, dialog attributes) wired into `src/grandstrategy/ui.js`;
  `strategy.css` focus styles and modal roles; `ui_panels.js` help text and aria attributes;
  `tools/a11ytest.mjs`. A manual keyboard-only playthrough cannot be done in this VM and must be
  listed as not verified.
- **Classic battle readability (#8)**: work in `src/renderer.js`, `src/ui.js` (Classic),
  `src/main.js`, `style.css`; `tools/battletest.mjs` checks selection/order feedback, mixed-army
  target selection in the real simulation and that save/determinism/multiplayer digests are
  unchanged. No balance values change.
- **Performance budget (#11)**: `tools/profstest.mjs` measures 10/30/50-year observer runs
  (wall time, days/s, peak memory, top systems via coarse timers), fixed-seed checksums before
  and after any optimisation, and save/load/command timings; budgets and limits are written to
  `docs/PERFORMANCE_REPORT_3.0.0.md`.

## Quality gates

- No new dependencies, no build step, plain JavaScript modules.
- Deterministic simulation: fixed-seed checksums unchanged by readability/accessibility work;
  multiplayer peers agree on every checkpoint.
- Existing tests pass without weakened assertions; new dedicated test suites for the new
  features; `langcheck` passes with 0 missing DE/PL keys.
- Honest limits: browser UI not viewed; multiplayer tested headlessly against the real relay,
  not in real browsers; keyboard-only playthrough not done manually; AI host takeover and GS
  host migration are not part of this foundation.

## Release steps

1. Implement and test all five workstreams.
2. Bump version to 3.0.0 (`package.json`, `GS_GAME_VERSION`, `index.html`, README, test
   assertions) and `GS_SCHEMA` to 7.
3. Update docs: `docs/RELEASE_NOTES_3.0.0.md`, `docs/QA_REPORT_3.0.0.md`,
   `docs/PERFORMANCE_REPORT_3.0.0.md`, README, HANDOFF, ARCHITECTURE, DEVELOPMENT_CHECKLIST,
   GRAND_STRATEGY_DESIGN, AI_DESIGN, WORLD_MAP_STATUS.
4. Commit locally, publish `main` to GitHub, tag `v3.0.0`, create the release, verify Pages
   serves 3.0.0, update issues #3, #6, #7, #8, #11 with evidence and close them, set project
   board statuses.

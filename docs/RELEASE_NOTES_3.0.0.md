# Caldrith 3.0.0 — The Shared Crown Update

Date: 2026-12-24. Based on 2.4.0.

3.0.0 is a major update. It opens the Grand Strategy campaign to several human players in one
shared, deterministic world, and it clears the biggest readability and keyboard-accessibility
gaps in both games. No new dependencies, no build step, no Classic balance change.

## Highlights

### 1. Grand Strategy shared campaigns (#6, flagship)

- **Play with friends** on the Grand Strategy start screen: host a shared room or join a room
  code. Each guest rules their own realm while the host runs the simulation.
- **Host-authoritative day lockstep:** the host is the only clock. Every simulated day batch is
  broadcast with the day count and a state checksum; clients apply the same days through the
  same `advanceDay`/`advanceRemoteDays` path and verify the checksum.
- **Validated orders:** guests send orders to the host; the host validates them with the normal
  `dispatchCommand` rules, applies them once and broadcasts the accepted command. Clients
  replay it through `dispatchCommand`. Foreign-realm orders and time controls are rejected
  (`Only the host controls time.`).
- **Human seats:** `state.multiplayer = { version: 1, enabled: true, hostCountry, seats }` is
  part of the deterministic state and the save. `state.playerId` stays the host realm in the
  canonical state; `game.localPlayerId` drives what each peer sees. AI skips every human seat.
  Notifications are seat-aware.
- **Lobby:** room code, member list, host realm, free realm claims, reserved seats for saved
  campaigns, host-only start. The in-game status bar shows room, your realm, role, day/sync
  state, and who controls time.
- **Reconnect and resync:** a dropped guest keeps its seat; rejoining with the same peer id
  gets a fresh snapshot and continues. Every 30 simulated days peers compare checksums; a
  mismatch triggers a host snapshot that every peer reloads, so no live peer is left on an old
  hash. The host serializes once and host and clients deserialize that identical save string,
  because derived caches are rebuilt differently after a round trip.
- **Save and reload:** save schema **7** adds `multiplayer: null` for old saves. Saved shared
  campaigns keep every seat. Loading such a save opens **Re-host this shared campaign**;
  guests rejoin with their old name to reclaim their seat.
- **Relay security:** new Grand Strategy message family on `tools/server.mjs` (`gscreate`,
  `gsjoin`, `gslobby`, `gsstart`, `gsday`, `gscmd`, `gscmdapply`, `gsres`, `gssnap`, `gscheck`,
  `gsresync`, `gsrejoin`, `gsleave`, `gschat`). The relay binds identity, permits host-only
  messages only from the host, routes commands/checks to the host, and caps frames at 24 MB.
- **No host migration in shared campaigns:** if the host leaves, guests are told the session
  ended and can save and re-host. AI does not take over a disconnected guest mid-session.
- **Where it runs:** shared campaigns need the bundled server (`node tools/server.mjs`) and the
  page opened from it. Static GitHub Pages cannot host rooms or shared campaigns.

### 2. Map readability pass (#3)

- Shared visual tokens in `src/renderer3d/map_style.js` drive 2D and 3D: three-level border
  hierarchy (realm, province, selected realm/province), halo contrast, distinct trade-route and
  army-movement lines (own and foreign armies), and a **Map key** in the legend
  (`routeLegendHtml` wired into the Grand Strategy legend).
- Overlap-aware labels for capitals and realms, including long German and Polish names.
- Colour-blind check: palette separation ΔE 14.5 normal and 17.4 with colour-blind mode.
- Measured headless timings: borders 1.76 ms, 3D borders 6.84 ms, routes 0.12 ms, labels
  0.29 ms, 2D preparation 1.10–5.43 ms. New suite `tools/maptest.mjs`: 41 passed / 0 failed.

### 3. Grand Strategy keyboard navigation and accessibility (#7)

- New `src/grandstrategy/a11y.js` and UI wiring: skip link to the realm panel, visible
  `:focus-visible` rings, dialog roles with `aria-modal`, focus trap (Tab / Shift+Tab), focus
  restore on close, Escape closes the topmost dialog (the event modal is not dismissible),
  inert background, hidden panels pruned from the Tab order, panel region labelled.
- Shortcuts: Space pause, 1–5 speed, M map mode, B borders, L labels, F focus capital, C focus
  map controls, `[` / `]` previous/next panel, N notifications, H or ? help, T tutorial,
  Shift+S saves (plain S in the 2D fallback), arrows/WASD pan, +/− zoom in 2D; the unified world
  renderer keeps its camera keys only while typing or a dialog is not active (guarded bug).
- Navigation buttons expose `aria-current`, toggle buttons `aria-pressed`, icon buttons and
  fields get accessible names; the help window lists the full shortcut reference.
- New suite `tools/a11ytest.mjs`: 63 passed / 0 failed.

### 4. Classic RTS battle readability and feedback (#8)

- Clearer selected and hovered unit/building status, combined-health and world health bars,
  formation glyphs, selection markers, order-effect pulses, unit task names, selection summary,
  hover status model, order feedback text and formation/stance labels.
- Immediate feedback for move, attack-move, patrol, stop, guard, formation and group orders.
- No balance, combat or simulation rule change. `tools/battletest.mjs`: 42 passed / 0 failed;
  `simtest` 290 PASS lines; the fixed-seed simulation digest stays `aa017c82`.
- Classic multiplayer suite still passes (133 passed / 0 failed / 6 skipped).

### 5. Grand Strategy performance budget (#11)

- New reproducible profiler `tools/profstest.mjs` and report
  `docs/PERFORMANCE_REPORT_3.0.0.md`: 10/30/50-year observer runs, wall time, simulated days
  per second, peak RSS, top self-time functions, save/load medians, command latency,
  determinism and budgets.
- Captured 50-year run: 339.1 s, 53.8 days/s, peak RSS 424.3 MB; year ≈ 2.97 s; save serialize
  median 53.3 ms, deserialize median 37.5 ms. All budgets PASS. Top self time:
  `modifierSignature` 42 %, `effectiveModifiers` 14 %, AI threat assessment 5.1 %.
- No optimisation was applied; the report lists three hypotheses. The measured baseline was
  2.4.0/schema 6 code before the final version bump (the simulation logic is unchanged).

## Compatibility and upgrades

- Version: **3.0.0** (`package.json`, `GS_GAME_VERSION`, `index.html`, README, test assertions).
- Grand Strategy save schema: **6 → 7**. Saves from 0–6 migrate on load; old saves keep
  `multiplayer: null` and load as single-player campaigns. A backup of an older save is kept.
- Classic RTS saves and rules are unchanged. `simtest` fixed-seed digest unchanged.
- Languages: 4,467 keys in English, German and Polish; 0 missing, 0 placeholder mismatches;
  all new 3.0.0 strings (shared campaign UI, map key, accessibility, battle feedback) are
  translated in DE and PL.

## Tests added or extended

- `tools/gsmp-test.mjs` (new, 31 checks): command sanitiser, checksum exclusions, lobby create /
  join / seat claims / taken-realm rejection, host start, equal snapshot hashes, three-seat AI
  skip, client commands validated and replayed, foreign build and client time controls
  rejected, host commands broadcast, one-year campaign with checkpoints and a resolved event,
  relay rejection of a forged `gsday`, corruption → desync → broadcast resync, reconnect with
  snapshot catch-up and later checkpoints, schema 7 save/re-host with all three seats and
  commands after reload, host-leave notification.
- `tools/maptest.mjs` (41), `tools/a11ytest.mjs` (63), `tools/battletest.mjs` (42),
  `tools/profstest.mjs` (new profiler).
- Existing suites re-run for 3.0.0; see `docs/QA_REPORT_3.0.0.md` for exact numbers and honest
  limits. The browser UI was not viewed (no browser in the VM).

## Package scripts

`npm run test:gsmp`, `test:map`, `test:battle`, `test:a11y`, `test:prof`.

## Known limits

- Shared campaigns need `node tools/server.mjs`; GitHub Pages is static and cannot host them.
- No Grand Strategy host migration or AI takeover of disconnected guests; the host can leave
  and clients can save and re-host. No in-game chat UI (relay supports `gschat`).
- Browser UI, keyboard playthrough and the new lobby/status screens were verified only through
  headless tests and syntax checks, not in a real browser or with a screen reader.
- Profiler baseline is one seed/scenario and 2.4.0/schema 6; no browser frame timing.
- #4 (browser/device QA), #10 (localisation cleanup), #12 and #13 (Classic balance follow-ups)
  remain open.

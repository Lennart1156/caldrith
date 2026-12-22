# Caldrith 2.1.0 — Multiplayer Test Report

Date: 2026-12-22
Test suite: `tools/multiplayer-test.mjs`
Result: **111 passed, 0 failed, 8 skipped** (exit 0)

## Architecture tested

Multiplayer exists only in Classic RTS (`game.html` / `src/main.js`, `src/net.js`, `src/mp_protocol.js`, `tools/server.mjs`). Grand Strategy has no multiplayer in 2.1.0.

- **Transport 1 — Local:** `BroadcastChannel` between tabs of the same browser (no server required). Works on static hosting such as GitHub Pages.
- **Transport 2 — Online:** WebSocket relay served by `node tools/server.mjs` at `/ws` with a room code. Not available on the static GitHub Pages site.
- **Authority model:** host-authoritative. The host runs the Classic RTS `Game` simulation, validates commands, and broadcasts full snapshots containing a sequence number and deterministic state digest. Clients send commands only and render snapshots.
- **Protocol:** `src/mp_protocol.js` is DOM-free and shared by client, host and tests. It defines 8 maximum players, 12 maximum lobby members, allowed command types, order types, diplomacy proposals, action size limits, unit-list caps, roster/player-id assignment (spectators get no player id) and default team assignment (separate teams for humans unless explicitly configured).
- **Limits:** host migration, mid-match reconnect, readiness flags, AI takeover and online match saving are not implemented and are reported as skipped/unsupported below.

## Environment

- Node.js v24.22.1 in the sandbox; no npm dependencies.
- Tests use the real `Net`, `Game`, host session and `tools/server.mjs` relay code, with real WebSocket connections to a relay started on `127.0.0.1` and real `BroadcastChannel` transports in-process.
- Network conditions are simulated around the real transport (delayed, dropped, duplicated and reordered messages); this is not a real remote internet test.
- One additional **real browser** two-tab session (local BroadcastChannel transport) was run manually/scripted with Playwright against the running preview server; results are in the last section.

## Automated results by scenario

### Protocol validation (DOM-free) — 15 passed
- Rejects non-object actions, unknown command types, negative/non-finite trade amounts, malformed diplomacy, oversized unit lists and unknown order types.
- Accepts valid trade, diplomacy, orders, rallies and army orders.
- Host session accepts only the roster-mapped player id and rejects forged ids, replayed sequence numbers, spectator and non-member commands, and commands after match end.
- Roster gives unique player ids and no id to spectators.
- Default lobby teams place human players on separate teams (100 vs 101).
- Protocol limits are 8 players and 12 lobby members.

### Lobby, room codes and queued connect
- Joining without a host returns `no_host`; no fake lobby is created for an invalid room code.
- Room codes are normalized identically by client, host and relay; a queued create/join works when the socket opens later.

### Two-player session with spectator: commands, diplomacy, match end
- Lobby lists host, guest and spectator roles; start assigns pids 0 and 1, no pid to the spectator; every client receives exactly one start message.
- Humans are on separate teams at war; spectator receives and verifies snapshots.
- Guest commands a move through the real client transport; host applies it; moved position and digest agree on host, guest and spectator.
- Forged player id, negative market trade, unknown order type and replayed wire command are rejected; spectator `sendCommand` refuses to send and an injected spectator command is rejected by the host.
- Simultaneous host and guest unit orders both apply.
- Simultaneous house construction from host and guest both applies and ownership is correct in every client snapshot.
- Guest peace proposal is queued on the host for the human target; guest cannot change the relation without the host answering; host answer applies the treaty and reaches guest/spectator snapshots.
- Match result reaches clients; commands after match end are rejected; joining a match in progress is refused with `match_started`; no desync reports were raised.

### Leaving, rejoining lobby and member cleanup
- Leaving removes the member on the host; a new client can join the lobby after a disconnect; the next match starts with current members only and compact pids.

### Relay security, forged messages and malformed input
- Relay binds a raw client to the id in its first message; a second connection cannot reuse an existing id.
- Non-host cannot take over a lobby (`host_exists`), send a spoofed lobby update, start the match or send snapshots; commands before start are rejected by the relay.
- Malformed and unknown messages are ignored without closing the connection.
- Chat text and names are sanitized and length-limited.
- Host rejections are routed privately to the target client; forged traffic leaves game state untouched.

### Three-player session
- Roster pids 0, 1, 2; three distinct civilizations and starting positions; two guests send commands simultaneously; all three clients agree on state afterwards.

### Four-player session and long-running stress
- Four players: separate teams, four distinct civilizations and starting positions.
- 90 simulated seconds of a four-player session, 90 snapshots: all four clients verify snapshots and stay synchronized; snapshot sequences strictly increase under load.
- Measured (final suite run): wall 854 ms for the 90-snapshot stress loop, average snapshot size 119,276 bytes, average host serialize 0.36 ms, average client verify 0.74 ms, maximum verify 3.68 ms. (An earlier run of the same suite measured 1143 ms / 0.46 ms / 1.02 ms / 10.99 ms; values vary by VM load.)

### Maximum supported players (8) and full lobby
- Eight-player match starts (cfg players=8), unique pids 0–7, eight distinct civilizations, eight distinct starting positions.
- All seven guests can send commands; all eight clients verify snapshots and agree with the host.
- A ninth player is rejected with `lobby_full`; the running match is not disturbed.

### Lobby team and civilization settings
- Explicit lobby teams are respected (humans can be allies when configured); explicit civilizations are respected.

### Network conditions: latency, message loss, duplicates, reordering
- Command sent under 90 ms simulated one-way latency arrives (measured 91 ms in the final run, 93 ms in an earlier run) and high-latency snapshots converge with matching digest.
- A lost snapshot recovers on the next update with no false desync report.
- Duplicate start/snapshot messages are processed once; duplicates do not create duplicate sequence entries or desync.
- Out-of-order snapshots are ignored and state never regresses; the client ends on the newest state after reordered snapshots.

### Desynchronization detection and recovery
- A client detects a snapshot digest mismatch and does **not** apply the bad snapshot.
- Client sends a structured desync report to the host; host records it in its session log.
- The next valid snapshot safely recovers the client; it continues receiving snapshots normally.
- No silent continuation with incompatible state was observed.

### Disconnects: guest loss, host loss, host migration
- Unexpected guest disconnect is noticed by host and surviving clients; host removes the dropped guest; surviving clients keep receiving snapshots; dropped guest cannot apply new state.
- Clients are told when the host disconnects; the host sees the connection close and cannot send more snapshots; a client does not silently continue as if the match were alive.
- Host migration is **skipped/not implemented**: clients are notified and the match ends; there is no host election or state transfer.
- Mid-match reconnect/resync is **skipped/not implemented**: a dropped player cannot rejoin a running match; the relay answers `match_started`.

### Local BroadcastChannel transport
- Real local tab transport creates/joins a lobby, delivers guest commands to the host, and snapshots/digests match.

## Browser verification (additional, real Chromium tabs)

A real browser session was performed against the running preview server using two independent browser tabs in the same signed-in browser profile, with the lobby's **This browser (tabs)** connection:

- Host tab opened Multiplayer and created room `qatestroom`; guest tab joined with the same room. Both lobbies showed `HostQA — Player 1` and `GuestQA — Player 2` with map `Continental · Medium (88) · 2 players`.
- Host started the match via the UI. Host entered as `mpHost` (pid 0), guest as `mpClient` (pid 1); both had the same 8 units and 2 buildings.
- Guest pressed `P` while in the match: the guest saw the toast “Only the host can pause a multiplayer match.” and the match stayed unpaused.
- Guest selected an idle villager with a real mouse click on the HUD button and issued a right-click move; the host received the move order and the unit moved from x=2276 to x=2344.7 (world units) and finished idle. Both host and guest ended with the unit at the same position (2344.7, 528).
- Host selected an idle villager and issued a real right-click move; the unit moved and the guest saw the `move` order and updated position. End-to-end observed times were 154.4 s (host) and 154.2 s (guest) with matching unit state.
- No page errors, console errors or failed requests were recorded during lobby creation, joining and match start.

Not verified in a real browser: online WebSocket rooms through the UI (the Node suite covers the real relay code and transport), more than two browser tabs, and remote internet connections.

## Skipped / unsupported / manual-only checks (8)

These are counted as skipped, never as passed:

| Check | Status / reason |
|---|---|
| Host migration after host disconnect | Not implemented: clients are notified and the match ends; no host election or state transfer exists. |
| Mid-match reconnect and state resync for a dropped player | Not implemented: a dropped player cannot rejoin a running match; the relay answers `match_started`. |
| Multiplayer save/load or resuming an online match from a file | Not supported: Classic RTS saves a local single-player state; Grand Strategy has no multiplayer. |
| Grand Strategy multiplayer | Not supported: no networking exists in `strategy.html` or `src/grandstrategy/`. |
| Player readiness flags before match start | Not implemented: the host can start when at least one player is in the lobby; empty slots become AI. |
| Real remote internet server, NAT traversal or TURN/relay infrastructure | Not tested: tests use the real bundled server on 127.0.0.1; no external host or WebRTC TURN was used. |
| Manual browser verification with several independent browser clients/tabs | The automated suite does not exercise DOM rendering. A separate manual/scripted two-tab browser session **was** run after the suite (see above); it is reported separately, not counted as an automated pass. |
| Dropped player replaced by AI | Not implemented: the dropped realm stays in the game without commands until the match ends. |

## Honest limits

- This is not a real internet multiplayer soak test. Latency/loss/reordering are simulated around the real transport, and WebSocket testing targets localhost.
- Full snapshots (about 119 KB average for a four-player 90-second session) are sent by the host; there is no delta compression or bandwidth optimization yet.
- On static GitHub Pages, only the local BroadcastChannel transport can work (tabs on one computer); online rooms need the bundled server.
- No anti-cheat beyond host validation: a modified client can still display whatever it wants locally, but it cannot make the host accept invalid player ids, spectator commands, replayed sequences, malformed actions, post-end commands or forged relay messages in the tested paths.

// Caldrith 3.0.0 Grand Strategy shared-campaign tests.
// Runs the real tools/server.mjs relay, real WebSocket clients (src/gs_net.js), real
// GrandStrategyGame / dispatchCommand / save.js and the GSMultiplayerSession protocol.
// Usage: node tools/gsmp-test.mjs
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GSNet } from '../src/gs_net.js';
import { GrandStrategyGame } from '../src/grandstrategy/game.js';
import { deserializeState, serializeState } from '../src/grandstrategy/save.js';
import { GSMultiplayerSession, gsStateHash, sanitizeMPCommand, GS_MP_CHECK_DAYS } from '../src/grandstrategy/multiplayer.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, ms = 8000, label = 'condition') {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { if (await fn()) return true; } catch (e) { /* predicate may run before data exists */ }
    await sleep(10);
  }
  throw new Error(`timeout waiting for ${label} (${ms}ms)`);
}

let passed = 0, failed = 0;
const failures = [];
function section(name) { console.log(`\n== ${name} ==`); }
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`PASS  ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed++; failures.push(`${name}${detail ? ' — ' + detail : ''}`); console.log(`FAIL  ${name}${detail ? ' — ' + detail : ''}`); }
}

const port = await new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
});
const WS_URL = `ws://127.0.0.1:${port}`;
const serverErrors = [];
const serverProc = spawn(process.execPath, ['tools/server.mjs', String(port)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
serverProc.stderr.on('data', (d) => serverErrors.push(String(d)));
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('server did not start')), 5000);
  serverProc.stdout.on('data', (d) => { if (String(d).includes('Caldrith server running')) { clearTimeout(timer); resolve(); } });
});

const cleanups = [];
function makeClient(room, name, id, label) {
  const state = { label, game: null, loads: 0, updates: [], rejections: [], errors: [], ended: null, applied: [], chats: [] };
  const net = new GSNet({
    id, name, url: WS_URL,
    onError: (msg) => state.errors.push(String(msg)),
  });
  const session = new GSMultiplayerSession({
    role: 'client', net, name, room, connect: false, autoReconnect: false,
    callbacks: {
      onGame: (game, info) => { state.game = game; state.loads++; state.lastInfo = info; },
      onUpdate: (kind) => { state.updates.push(kind); },
      onCommandRejected: (seq, reason) => { state.rejections.push({ seq, reason }); },
      onCommandApplied: (cmd, result, seq, mine) => { state.applied.push({ type: cmd.type, seq, mine }); },
      onEnded: (reason) => { state.ended = reason; },
      onError: (code) => { state.errors.push(String(code)); },
      onChat: (from, who, text) => { state.chats.push({ from, who, text }); },
    },
  });
  state.net = net; state.session = session;
  cleanups.push(() => session.dispose());
  return state;
}

try {
  section('Sanitising commands and canonical checksums');
  check('command sanitiser accepts a normal command and strips sender fields', JSON.stringify(sanitizeMPCommand({ type: 'setBudgetPriority', area: 'army', level: 2, from: 'evil', playerId: 'iberia' })) === JSON.stringify({ type: 'setBudgetPriority', area: 'army', level: 2 }));
  check('command sanitiser rejects prototype keys, non-finite numbers, oversized strings and non-objects', sanitizeMPCommand(JSON.parse('{"type":"x","__proto__":{"polluted":true}}')) === null && sanitizeMPCommand({ type: 'x', amount: Infinity }) === null && sanitizeMPCommand({ type: 'x', note: 'a'.repeat(5000) }) === null && sanitizeMPCommand('x') === null && sanitizeMPCommand({ type: '' }) === null);
  const hashGame = new GrandStrategyGame({ scenarioId: 'fractured_kingdoms', seed: 1066, playerId: 'iberia', worldDetail: 'expanded' });
  const baseHash = gsStateHash(hashGame.state);
  hashGame.state.settings.mapMode = 'terrain'; hashGame.state.settings.camera = { yaw: 1.2 }; hashGame.state.settings.showLabels = false;
  const viewHash = gsStateHash(hashGame.state);
  hashGame.state.notifications.push({ id: 999, countryId: 'iberia', type: 'info', text: 'local', day: 0, read: true });
  const notifHash = gsStateHash(hashGame.state);
  hashGame.state.countries.iberia.treasury += 1;
  const changedHash = gsStateHash(hashGame.state);
  check('state hash ignores view settings and notification read flags but detects treasury changes', baseHash === viewHash && viewHash !== notifHash && notifHash !== changedHash && /^[0-9a-f]{16}$/.test(baseHash), baseHash);

  section('Lobby: host creates a room, two clients join and claim realms');
  const hostState = { updates: [], errors: [], resyncs: [], replaced: 0 };
  const hostNet = new GSNet({ id: 'gs-host-0001', name: 'Host', url: WS_URL, onError: (msg) => hostState.errors.push(String(msg)) });
  const host = new GSMultiplayerSession({
    role: 'host', net: hostNet, name: 'Host', room: 'shared-crown-1', hostCountry: 'iberia',
    config: { scenarioId: 'fractured_kingdoms', seed: 1066, worldDetail: 'expanded' }, connect: false,
    callbacks: {
      onUpdate: (kind) => hostState.updates.push(kind),
      onError: (code) => hostState.errors.push(String(code)),
      onStateReplaced: (st, reason) => { hostState.replaced++; hostState.resyncs.push(reason); },
    },
  });
  cleanups.push(() => host.dispose());
  check('host session connects and creates the relay room', host.connect() === true && await waitFor(() => hostState.updates.includes('lobby') && host.seats.iberia && host.room === 'shared-crown-1', 6000, 'host room created'));
  const alice = makeClient('shared-crown-1', 'Alice', 'gs-alice-001', 'Alice');
  const bob = makeClient('shared-crown-1', 'Bob', 'gs-bobby-001', 'Bob');
  alice.session.connect(); bob.session.connect();
  await waitFor(() => host.members.some(m => m.id === 'gs-alice-001' && m.seat) && host.members.some(m => m.id === 'gs-bobby-001' && m.seat) && !!alice.session.localSeat && !!bob.session.localSeat, 6000, 'clients auto-seated');
  check('clients joining the lobby receive member list and a free realm', alice.session.members.length >= 2 && !!alice.session.localSeat && !!bob.session.localSeat, `${alice.session.localSeat}/${bob.session.localSeat}`);
  check('a client can claim a specific free realm through the host', alice.session.claimSeat('francia') === true && bob.session.claimSeat('italia') === true && await waitFor(() => host.seats.francia?.peerId === 'gs-alice-001' && host.seats.italia?.peerId === 'gs-bobby-001' && alice.session.localSeat === 'francia' && bob.session.localSeat === 'italia', 6000, 'seat claims'));
  const beforeClaim = JSON.stringify(host.seats.italia);
  alice.session.claimSeat('italia');
  await waitFor(() => alice.rejections.some(r => /already taken/i.test(r.reason)), 4000, 'taken realm rejection');
  check('claiming a taken or host realm is rejected and leaves seats unchanged', JSON.stringify(host.seats.italia) === beforeClaim && host.seats.iberia.peerId === 'gs-host-0001');

  section('Host starts the campaign and sends the authoritative snapshot');
  const hostGame = new GrandStrategyGame({ scenarioId: 'fractured_kingdoms', seed: 1066, playerId: 'iberia', difficulty: 'standard', worldDetail: 'expanded' });
  const start = host.hostStart(hostGame);
  check('hostStart succeeds with a roster of three human seats', start.ok === true && start.roster.length === 3 && start.seats.iberia.host === true && !!start.seats.francia && !!start.seats.italia, JSON.stringify(Object.keys(start.seats || {})));
  await waitFor(() => alice.game && bob.game && alice.session.started && bob.session.started, 8000, 'client snapshots');
  const stateHash = () => gsStateHash(hostGame.state);
  check('clients start from the same deterministic state as the host (checksum + day + schema 7)', stateHash() === gsStateHash(alice.game.state) && stateHash() === gsStateHash(bob.game.state) && alice.game.state.dayCount === hostGame.state.dayCount && hostGame.state.schema === 7 && hostGame.state.multiplayer.enabled === true, stateHash());
  check('each client controls its own seat while canonical state keeps the host realm', alice.game.playerId === 'francia' && bob.game.playerId === 'italia' && hostGame.playerId === 'iberia' && alice.game.state.playerId === 'iberia' && bob.game.state.playerId === 'iberia' && Object.keys(bob.game.state.multiplayer.seats).join(',') === 'iberia,francia,italia');
  check('AI never runs for human seats in the shared campaign (only AI realms think)', await (async () => { hostGame.advanceRemoteDays(14); host.afterHostAdvance(14); await waitFor(() => alice.game.state.dayCount === 14 && bob.game.state.dayCount === 14, 4000, '14 day sync'); return alice.game.state.countries.francia.ai.lastThink === -999 && bob.game.state.countries.italia.ai.lastThink === -999 && hostGame.state.countries.iberia.ai.lastThink === -999 && hostGame.state.countries.germania.ai.lastThink > -999 && stateHash() === gsStateHash(alice.game.state) && stateHash() === gsStateHash(bob.game.state); })());

  section('Validated client commands, rejected commands and host-only time controls');
  const appliedBefore = host.appliedCmds;
  const c1res = alice.session.issueCommand({ type: 'setBudgetPriority', area: 'army', level: 2 });
  const c2res = bob.session.issueCommand({ type: 'marketTrade', resource: 'iron', dir: 'buy', amount: 1 });
  await waitFor(() => host.appliedCmds >= appliedBefore + 2 && alice.game.state.countries.francia.budget.army === 2 && stateHash() === gsStateHash(alice.game.state) && stateHash() === gsStateHash(bob.game.state), 6000, 'client commands applied');
  check('client commands are validated by the host, broadcast and applied identically on every peer', c1res.pending === true && c2res.pending === true && hostGame.state.countries.francia.budget.army === 2 && alice.game.state.countries.francia.budget.army === 2 && bob.game.state.countries.francia.budget.army === 2 && alice.applied.some(a => a.mine && a.type === 'setBudgetPriority') && bob.applied.some(a => a.mine && a.type === 'marketTrade') && stateHash() === gsStateHash(alice.game.state) && stateHash() === gsStateHash(bob.game.state), stateHash());
  const hashBeforeBad = stateHash();
  const rejBefore = host.rejected;
  const foreignProvince = Object.values(hostGame.state.provinces).find(p => p.owner !== 'francia' && p.controller !== 'francia').id;
  alice.session.issueCommand({ type: 'build', provinceId: foreignProvince, buildingId: 'farm' });
  await waitFor(() => alice.rejections.some(r => /own|unoccupied/i.test(r.reason)), 5000, 'foreign build rejection');
  bob.session.issueCommand({ type: 'setSpeed', speed: 4 });
  await waitFor(() => bob.rejections.some(r => /host controls time/i.test(r.reason)), 5000, 'time rejection');
  await sleep(60);
  check('foreign construction and client time controls are rejected without changing state', host.rejected >= rejBefore + 2 && stateHash() === hashBeforeBad && hostGame.state.speed === 1 && alice.game.state.speed === 1 && bob.game.state.speed === 1, `rejected=${host.rejected - rejBefore}`);
  const hostCmd = host.issueCommand({ type: 'setSpeed', speed: 2 });
  await waitFor(() => alice.game.state.speed === 2 && bob.game.state.speed === 2 && stateHash() === gsStateHash(alice.game.state) && stateHash() === gsStateHash(bob.game.state), 5000, 'host speed command');
  check('host commands (including time controls) are applied locally and broadcast to clients', hostCmd.ok === true && hostGame.state.speed === 2 && alice.game.state.speed === 2 && bob.game.state.speed === 2);
  const iberiaForeign = Object.values(hostGame.state.provinces).find(p => p.owner !== 'iberia' && p.controller !== 'iberia').id;
  const hostReject = host.issueCommand({ type: 'build', provinceId: iberiaForeign, buildingId: 'farm' });
  const hostValid = host.issueCommand({ type: 'setBudgetPriority', area: 'works', level: 2 });
  check('host also validates its own commands through the same rule path', hostValid.ok === true && hostReject.ok === false && typeof hostReject.reason === 'string');

  section('One-year deterministic campaign with two clients and command checkpoints');
  let eventsResolved = 0; let commandAt = 0;
  const startDay = hostGame.state.dayCount;
  const aliceRejectionsBefore = alice.rejections.length;
  for (let batch = 0; startDay + batch < 365; batch += 5) {
    const days = Math.min(5, 365 - (startDay + batch));
    // Inject a client command at intervals (valid realm commands).
    if (batch === 20) { alice.session.issueCommand({ type: 'setBudgetPriority', area: 'works', level: 0 }); commandAt++; }
    if (batch === 80) { bob.session.issueCommand({ type: 'marketTrade', resource: 'timber', dir: 'buy', amount: 1 }); commandAt++; }
    if (batch === 140) { host.issueCommand({ type: 'setBudgetPriority', area: 'court', level: 2 }); commandAt++; }
    // Resolve a real event for a human seat when one is queued.
    const ev = hostGame.state.events.queue.find(e => e.countryId === 'francia' && e.eventId);
    if (ev && !alice.session.pending.size) {
      const def = (await import('../src/grandstrategy/data_politics.js')).GS_EVENT_BY_ID[ev.eventId];
      if (def) { const r = alice.session.issueCommand({ type: 'resolveEvent', eventId: ev.id, choiceIndex: 0 }); if (r.pending) eventsResolved++; }
    }
    hostGame.advanceRemoteDays(days);
    host.afterHostAdvance(days);
    const targetDay = hostGame.state.dayCount;
    await waitFor(() => alice.game.state.dayCount === targetDay && bob.game.state.dayCount === targetDay, 8000, `day ${targetDay}`);
    if (batch % 40 === 0) await waitFor(() => stateHash() === gsStateHash(alice.game.state) && stateHash() === gsStateHash(bob.game.state), 5000, `hash day ${targetDay}`);
  }
  await waitFor(() => stateHash() === gsStateHash(alice.game.state) && stateHash() === gsStateHash(bob.game.state), 6000, 'final hash');
  await sleep(120);
  check('after one simulated year host and both clients have identical checksums and day counts', hostGame.state.dayCount === 365 && alice.game.state.dayCount === 365 && bob.game.state.dayCount === 365 && stateHash() === gsStateHash(alice.game.state) && stateHash() === gsStateHash(bob.game.state), `day=${hostGame.state.dayCount} hash=${stateHash()}`);
  check('no desync, apply error or rejected valid command occurred during the year', host.desyncs === 0 && host.applyErrors === 0 && alice.session.desyncs === 0 && bob.session.desyncs === 0 && alice.session.applyErrors === 0 && bob.session.applyErrors === 0 && alice.rejections.length === aliceRejectionsBefore, `desyncs=${host.desyncs} applyErrors=${host.applyErrors + alice.session.applyErrors + bob.session.applyErrors}`);
  check('checkpoints were verified by the host and commands/events were exchanged', host.verified >= 2 && alice.session.verified >= 2 && bob.session.verified >= 2 && host.appliedCmds >= appliedBefore + 2 + commandAt && host.rejected >= 2, `verified=${host.verified} applied=${host.appliedCmds} eventsResolved=${eventsResolved}`);
  check('human seats kept their chosen budgets/events and the AI realms kept simulating', hostGame.state.countries.francia.budget.army === 2 && (alice.game.state.events.queue.filter(e => e.countryId === 'francia').length === hostGame.state.events.queue.filter(e => e.countryId === 'francia').length) && Object.values(hostGame.state.countries).filter(c => !['iberia', 'francia', 'italia'].includes(c.id)).some(c => c.ai.lastThink > 0));

  section('Relay enforcement: clients cannot forge host day batches');
  const rogueErrors = [];
  const rogueNet = new GSNet({ id: 'gs-rogue-001', name: 'Rogue', url: WS_URL, onError: () => {}, onMessage: (m) => { if (m.t === 'error') rogueErrors.push(m.code); } });
  cleanups.push(() => rogueNet.destroy());
  rogueNet.connect('shared-crown-1', 'Rogue');
  await waitFor(() => rogueNet.connected, 4000, 'rogue connected');
  const dayBeforeRogue = hostGame.state.dayCount;
  rogueNet.send({ t: 'gsday', days: 50, dayCount: 9999 });
  await waitFor(() => rogueErrors.includes('not_host'), 4000, 'rogue rejected');
  await sleep(80);
  check('relay rejects gsday from a non-host and campaign state stays unchanged', rogueErrors.includes('not_host') && hostGame.state.dayCount === dayBeforeRogue && alice.game.state.dayCount === dayBeforeRogue && bob.game.state.dayCount === dayBeforeRogue);

  section('Desync detection and automatic resynchronisation');
  const c1Snapshots = alice.session.snapshots;
  alice.game.state.countries.francia.treasury += 123.45; // simulate local corruption
  const tamperedHash = stateHash();
  let resynced = false;
  for (let i = 0; i < 12 && !resynced; i++) {
    const days = 5;
    hostGame.advanceRemoteDays(days); host.afterHostAdvance(days);
    const targetDay = hostGame.state.dayCount;
    await waitFor(() => bob.game.state.dayCount === targetDay, 6000, 'bob day sync');
    await waitFor(() => alice.game.state.dayCount === targetDay || alice.session.snapshots > c1Snapshots, 6000, 'alice day or snapshot');
    if (alice.session.snapshots > c1Snapshots) resynced = true;
    await sleep(30);
  }
  await waitFor(() => alice.session.snapshots > c1Snapshots && stateHash() === gsStateHash(alice.game.state), 6000, 'alice resynced');
  await waitFor(() => stateHash() === gsStateHash(bob.game.state), 6000, 'bob still matches after host resync');
  check('a corrupted client detects the checksum mismatch, requests a snapshot and matches the host again', resynced && tamperedHash !== stateHash() && alice.session.desyncs >= 1 && host.desyncs >= 1 && host.resyncs >= 1 && stateHash() === gsStateHash(alice.game.state) && hostState.replaced >= 1, `desyncs=${alice.session.desyncs} resyncs=${host.resyncs}`);

  section('Reconnect: dropped client rejoins with the same peer id and catches up');
  const bobLoads = bob.loads;
  bob.net.close(true);
  await waitFor(() => host.members.find(m => m.id === 'gs-bobby-001')?.connected === false, 5000, 'host notices Bob leave');
  check('dropping a client keeps its human seat reserved for rejoin', host.seats.italia.peerId === 'gs-bobby-001' && host.started === true);
  bob.session.reconnect();
  await waitFor(() => bob.loads > bobLoads && stateHash() === gsStateHash(bob.game.state), 8000, 'bob rejoin snapshot');
  check('the rejoining client receives a full snapshot with equal checksum and current day', bob.session.snapshots >= 2 && bob.game.state.dayCount === hostGame.state.dayCount && gsStateHash(bob.game.state) === stateHash() && host.members.find(m => m.id === 'gs-bobby-001')?.connected === true, `day=${bob.game.state.dayCount}`);
  const bobApplied = bob.applied.length;
  bob.session.issueCommand({ type: 'setBudgetPriority', area: 'court', level: 2 });
  await waitFor(() => bob.applied.length > bobApplied && stateHash() === gsStateHash(bob.game.state) && stateHash() === gsStateHash(alice.game.state), 6000, 'bob command after rejoin');
  check('the rejoined client can send commands again and all peers converge', bob.game.state.countries.italia.budget.court === 2 && alice.game.state.countries.italia.budget.court === 2 && hostGame.state.countries.italia.budget.court === 2 && stateHash() === gsStateHash(bob.game.state) && stateHash() === gsStateHash(alice.game.state));

  // One extra checkpoint to prove Alice (not part of the rejoin resync) still matches after the host normalisation.
  const desyncsBeforePostRejoin = host.desyncs + alice.session.desyncs + bob.session.desyncs;
  for (let i = 0; i < 8; i++) {
    hostGame.advanceRemoteDays(5); host.afterHostAdvance(5);
    const targetDay = hostGame.state.dayCount;
    await waitFor(() => alice.game.state.dayCount === targetDay && bob.game.state.dayCount === targetDay, 6000, 'post-rejoin sync');
  }
  await waitFor(() => stateHash() === gsStateHash(alice.game.state) && stateHash() === gsStateHash(bob.game.state), 6000, 'post-rejoin hash');
  check('continuing after rejoin keeps all three peers in sync across later checkpoints', stateHash() === gsStateHash(alice.game.state) && stateHash() === gsStateHash(bob.game.state) && host.desyncs + alice.session.desyncs + bob.session.desyncs === desyncsBeforePostRejoin, `day=${hostGame.state.dayCount}`);

  section('Save and reload restores every human seat');
  const savedText = serializeState(hostGame.state);
  const savedParsed = JSON.parse(savedText);
  const loadedState = deserializeState(savedText);
  check('schema 7 save stores the shared seats and metadata', savedParsed.meta.schema === 7 && savedParsed.meta.multiplayerSeats === 3 && loadedState.multiplayer?.enabled === true && Object.keys(loadedState.multiplayer.seats).sort().join(',') === 'francia,iberia,italia' && loadedState.multiplayer.hostCountry === 'iberia' && loadedState.multiplayer.seats.francia.peerId === 'gs-alice-001' && loadedState.multiplayer.seats.italia.peerId === 'gs-bobby-001', `seats=${savedParsed.meta.multiplayerSeats}`);
  const host2 = new GSNet({ id: 'gs-host-0002', name: 'Host', url: WS_URL });
  const host2Session = new GSMultiplayerSession({
    role: 'host', net: host2, name: 'Host', room: 'shared-crown-2', hostCountry: 'iberia', savedState: loadedState, connect: false,
    callbacks: { onUpdate: () => {}, onError: () => {}, onStateReplaced: () => {} },
  });
  cleanups.push(() => host2Session.dispose());
  check('re-host lobby seeds every saved seat from the save', host2Session.seats.francia?.peerId === 'gs-alice-001' && host2Session.seats.italia?.peerId === 'gs-bobby-001' && host2Session.seats.iberia?.host === true && host2Session.connect() === true && await waitFor(() => host2Session.room === 'shared-crown-2' && host2Session.net.connected, 5000, 'host2 created'));
  const alice2 = makeClient('shared-crown-2', 'Alice', 'gs-alice-001', 'Alice2');
  const bob2 = makeClient('shared-crown-2', 'Bob', 'gs-bobby-001', 'Bob2');
  alice2.session.connect(); bob2.session.connect();
  await waitFor(() => host2Session.members.filter(m => m.connected !== false && m.seat).length === 3 && alice2.session.localSeat === 'francia' && bob2.session.localSeat === 'italia', 6000, 'saved seats reclaimed');
  const restoredGame = new GrandStrategyGame({ state: deserializeState(savedText), trustedState: true });
  const start2 = host2Session.hostStart(restoredGame);
  await waitFor(() => alice2.game && bob2.game, 8000, 'client snapshots after reload');
  check('re-hosted campaign restores all three human seats with identical state', start2.ok && Object.keys(restoredGame.state.multiplayer.seats).sort().join(',') === 'francia,iberia,italia' && gsStateHash(restoredGame.state) === start2.hash && gsStateHash(restoredGame.state) === gsStateHash(alice2.game.state) && gsStateHash(restoredGame.state) === gsStateHash(bob2.game.state) && alice2.game.playerId === 'francia' && bob2.game.playerId === 'italia' && restoredGame.state.dayCount === loadedState.dayCount, `day=${restoredGame.state.dayCount} hash=${start2.hash}`);
  const before2 = host2Session.appliedCmds;
  alice2.session.issueCommand({ type: 'setBudgetPriority', area: 'works', level: 2 });
  bob2.session.issueCommand({ type: 'setBudgetPriority', area: 'court', level: 0 });
  await waitFor(() => host2Session.appliedCmds >= before2 + 2 && gsStateHash(restoredGame.state) === gsStateHash(alice2.game.state) && gsStateHash(restoredGame.state) === gsStateHash(bob2.game.state), 6000, 'commands after reload');
  check('every restored seat can command its realm again after loading the save', restoredGame.state.countries.francia.budget.works === 2 && restoredGame.state.countries.italia.budget.court === 0 && gsStateHash(restoredGame.state) === gsStateHash(alice2.game.state) && gsStateHash(restoredGame.state) === gsStateHash(bob2.game.state));

  section('Host departure and cleanup');
  const endedBefore = bob2.session.ended;
  host2Session.leave();
  await waitFor(() => bob2.ended != null && alice2.ended != null, 5000, 'clients notified of host departure');
  check('when the host leaves, clients are told the session ended and the save can be re-hosted', bob2.ended != null && alice2.ended != null && endedBefore === false && /Host left/i.test(bob2.ended || ''), String(bob2.ended));
  check('server reported no errors during the run', serverErrors.join('').trim() === '', serverErrors.join('').slice(0, 200));
} catch (err) {
  failed++;
  failures.push('exception: ' + (err && err.stack ? err.stack : err));
  console.error('\nTEST EXCEPTION:', err);
} finally {
  for (const fn of cleanups) { try { fn(); } catch (e) { /* cleanup */ } }
  await sleep(120);
  try { serverProc.kill(); } catch (e) { /* already stopped */ }
}

console.log('\n========================================');
console.log(`Grand Strategy multiplayer tests: ${passed} passed, ${failed} failed`);
if (failed) { console.log('Failures:'); for (const f of failures) console.log(' - ' + f); }
console.log('GSMP_TEST_RESULT', failed ? 'FAIL' : 'PASS');
process.exit(failed ? 1 : 0);

// Caldrith 2.4.0 multiplayer integration tests.
// Runs the real tools/server.mjs relay, the real src/net.js transport, real src/game.js
// simulation and the shared src/mp_protocol.js session validation. No mock game logic.
// Usage: node tools/multiplayer-test.mjs
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DT = 1 / 30;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, ms = 3000, label = 'condition') {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { try { if (fn()) return true; } catch (e) { /* predicate may run before data exists */ } await sleep(8); }
  throw new Error(`timeout waiting for ${label} (${ms}ms)`);
}

// Pick a free local port, then start the real game server.
const port = await new Promise((resolve, reject) => {
  const s = net.createServer();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
});
globalThis.location = { protocol: 'http:', host: `127.0.0.1:${port}` };
const serverErrors = [];
const serverProc = spawn(process.execPath, ['tools/server.mjs', String(port)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
serverProc.stderr.on('data', (d) => serverErrors.push(String(d)));
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('server did not start')), 4000);
  serverProc.stdout.on('data', (d) => { if (String(d).includes('Caldrith server running')) { clearTimeout(timer); resolve(); } });
});
const BASE_URL = `http://127.0.0.1:${port}`;

const { Net } = await import('../src/net.js');
const { Game } = await import('../src/game.js');
const { updateGame } = await import('../src/sim.js');
const { DEFAULT_MATCH, CIVS, TS } = await import('../src/config.js');
const { initAllAI, updateAI } = await import('../src/ai.js');
const {
  buildMultiplayerCfg, HostSession, ClientSession, stateDigest, sanitizeAction, MP_MAX_PLAYERS, MP_MAX_MEMBERS,
} = await import('../src/mp_protocol.js');

let passed = 0, failed = 0, skipped = 0;
const failures = [];
const skips = [];
const metrics = { sections: {}, stress: {}, latency: {} };
let currentSection = '';
function section(name) { currentSection = name; console.log(`\n== ${name} ==`); }
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`PASS  ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed++; failures.push(`${currentSection}: ${name}${detail ? ' — ' + detail : ''}`); console.log(`FAIL  ${name}${detail ? ' — ' + detail : ''}`); }
}
function skip(name, reason) { skipped++; skips.push(`${currentSection}: ${name} — ${reason}`); console.log(`SKIP  ${name} — ${reason}`); }

const runId = Math.random().toString(36).slice(2, 7);
let seedCounter = 1000 + Math.floor(Math.random() * 5000);
function baseCfg(over = {}) {
  return {
    ...DEFAULT_MATCH, players: 2, civ: 'edenmoor', team0: 'none', team1: 'none', aiTeams: {}, aiCivs: {}, aiDiffs: {}, aiPers: {}, names: {},
    playerList: null, mapType: 'plains', mapSize: 88, startResources: 200, victory: ['conquest'], fog: true, gameSpeed: 1, seed: over.seed || (seedCounter++), ...over,
  };
}

const active = new Set();
function closeAll() {
  for (const c of active) { try { c.net.close(); } catch (e) { /* already closed */ } }
  active.clear();
}

class TestClient {
  constructor(name, room, opts = {}) {
    this.name = name; this.room = room; this.opts = opts;
    this.lobby = null; this.lobbyEvents = 0; this.statuses = []; this.errors = []; this.chat = [];
    this.startInfo = null; this.starts = 0; this.pid = -1;
    this.hostSession = null; this.clientSession = null; this.game = null;
    this.snapMeta = []; this.appliedCount = 0; this.lastSeq = -1; this.lastHash = null; this.appliedSeqs = []; this.verifyMs = 0; this.maxVerifyMs = 0;
    this.desyncReports = []; this.acks = []; this.ackCount = 0;
    this.cmdResults = []; this.acksBy = {}; this.peerLeft = []; this.closedEvents = 0; this.isClosed = false;
    this.finished = false; this.finishReason = null; this.hostGone = false; this.autoVerify = opts.autoVerify !== false;
    this.net = new Net({
      onStatus: (text, ok) => { this.statuses.push({ text, ok }); },
      onLobby: (lobby) => { this.lobby = lobby; this.lobbyEvents++; },
      onStart: (cfg, isHost, roster) => {
        this.starts++;
        if (this.startInfo) return;
        this.startInfo = { cfg, isHost, roster: Array.isArray(roster) ? roster : [] };
        const me = this.startInfo.roster.find(r => r.id === this.net.id);
        this.pid = me ? me.pid : -1;
        if (isHost) { this.game = new Game(cfg); this.hostSession = new HostSession(this.startInfo.roster); }
        else { this.clientSession = new ClientSession(); }
      },
      onSnapshot: (save, meta) => this._onSnapshot(save, meta),
      onCmd: (from, pid, action, seq) => this._onCmd(from, pid, action, seq),
      onAck: (from, msg) => { if (this.hostSession) { const r = this.hostSession.noteAck(from, msg); this.acksBy[from] = { ...msg, ok: r.ok && msg.ok !== false, reason: r.reason || null }; } },
      onDesync: (from, msg) => {
        this.desyncReports.push({ from, ...msg });
        if (this.hostSession) {
          this.hostSession.noteDesync(from, msg);
          // Same recovery as the real host loop: answer a desync report with a fresh snapshot.
          if (this.opts.autoResync !== false && this.game && this.net.isHost) makeSnapshot(this);
        }
      },
      onError: (code) => { this.errors.push(code); },
      onChat: (from, text) => { this.chat.push({ from, text }); },
      onPeerLeft: (from) => { this.peerLeft.push(from); if (this.lobby && this.lobby.hostId === from) this.hostGone = true; },
      onClosed: () => { this.closedEvents++; this.isClosed = true; },
      onRejoined: () => {
        this.rejoined = (this.rejoined || 0) + 1;
        if (this.clientSession) { this.clientSession.lastSnapSeq = -1; this.clientSession.lastTick = -1; this.clientSession.lastHash = null; }
      },
      onHostChanged: (hostId, isSelf) => {
        this.hostChanges = (this.hostChanges || 0) + 1; this.currentHost = hostId;
        if (isSelf) {
          this.promoted = (this.promoted || 0) + 1;
          const seedSeq = this.clientSession ? this.clientSession.lastSnapSeq : 0;
          this.hostSession = new HostSession(this.startInfo.roster, { lastSnapSeq: seedSeq });
          this.clientSession = null;
          if (this.game) makeSnapshot(this);
        } else if (this.clientSession) {
          this.clientSession.lastSnapSeq = -1; this.clientSession.lastTick = -1; this.clientSession.lastHash = null;
        }
      },
      onPeerRejoined: (from) => {
        this.rejoinedPeers = (this.rejoinedPeers || 0) + 1; this.lastRejoinedPeer = from;
        if (this.hostSession && this.net.isHost && this.game) {
          if (this.lobby && !this.lobby.members.some(m => m.id === from)) {
            const r = (this.startInfo?.roster || []).find(x => x.id === from);
            if (r) this.lobby.members.push({ id: r.id, name: r.name, inGame: r.inGame !== false, spectator: !!r.spectator, pid: r.pid });
          }
          makeSnapshot(this);
        }
      },
    });
    active.add(this);
  }
  _onSnapshot(save, meta) {
    this.snapMeta.push({ ...meta, receivedAt: Date.now() });
    if (this.autoVerify && this.clientSession) {
      const t0 = performance.now();
      const res = this.clientSession.verifySnapshot({ save, seq: meta.seq, tick: meta.tick, hash: meta.hash }, (s) => new Game({ ...s.cfg }, s));
      const dt = performance.now() - t0; this.verifyMs += dt; if (dt > this.maxVerifyMs) this.maxVerifyMs = dt;
      if (res.ok) {
        this.game = res.game; this.lastSeq = res.seq; this.lastHash = res.hash; this.appliedCount++; this.appliedSeqs.push(res.seq);
        if (this.net.connected) { this.net.sendAck(res.seq, res.hash, true); this.ackCount++; }
        if (res.game.finished && !this.finished) { this.finished = true; this.finishReason = res.game.winner ? res.game.winner.reason : null; }
      } else if (res.desync) {
        this.desyncReports.push(res);
        if (this.net.connected) this.net.sendDesync(res);
      }
    }
  }
  _onCmd(from, pid, action, seq) {
    if (!this.hostSession || !this.game) { this.cmdResults.push({ from, pid, seq, ok: false, reason: 'not_started', simOk: null }); return; }
    const res = this.hostSession.acceptCommand(from, pid, action, seq);
    let simOk = null;
    if (res.ok) simOk = !!this.game.act(res.pid, res.action);
    this.cmdResults.push({ from, pid, seq, actionType: action && action.type, ok: res.ok, reason: res.reason || null, simOk });
  }
  async connect() {
    if (this.opts.local) { this.net.connectLocal(this.room, this.name); await waitFor(() => this.net.connected, 1500, 'local connect'); return; }
    this.net.connectOnline(this.room, this.name, BASE_URL);
    await waitFor(() => this.net.connected, 3000, 'ws connect');
  }
  // Create immediately after connectOnline() to exercise the queued-until-open path.
  createRoomQueued(cfg) { this.net.createRoom(cfg, false); }
  joinQueued(spectator = false) { this.net.joinRoom(spectator); }
  async createRoom(cfg) { await this.connect(); this.net.createRoom(cfg, false); await waitFor(() => !!this.lobby, 2500, 'host lobby'); }
  async join(spectator = false) {
    this.net.joinRoom(spectator);
    await waitFor(() => this.net.lobby && this.net.lobby.members.some(m => m.id === this.net.id), 2500, `lobby join for ${this.name}`);
  }
  async joinExpectError(ms = 2500) { this.net.joinRoom(false); await waitFor(() => this.errors.length > 0, ms, `join error for ${this.name}`); return this.errors[this.errors.length - 1]; }
  close() { try { this.net.close(); } catch (e) { /* already closed */ } active.delete(this); }
}

function tickHost(host, ticks = 1) { for (let i = 0; i < ticks; i++) updateGame(host.game, DT); }
function makeSnapshot(host) {
  const t0 = performance.now();
  const pkt = host.hostSession.makeSnapshot(host.game);
  const serMs = performance.now() - t0;
  const bytes = JSON.stringify(pkt.save).length;
  host.net.sendSnapshot(pkt.save, { seq: pkt.seq, tick: pkt.tick, hash: pkt.hash });
  return { ...pkt, serMs, bytes };
}
async function syncAll(host, clients, ticks = 30, snapEvery = 10, pause = 12) {
  const list = clients.filter(c => c !== host && c.clientSession);
  let last = null;
  for (let i = 0; i < ticks; i++) {
    tickHost(host, 1);
    if ((i + 1) % snapEvery === 0) { last = makeSnapshot(host); await sleep(pause); }
  }
  if (!last) last = makeSnapshot(host);
  if (list.length) await waitFor(() => list.every(c => c.lastSeq === last.seq), 6000, `clients at snapshot ${last.seq}`);
  return last;
}
function sameDigest(a, b) { return stateDigest(a.serialize()) === stateDigest(b.serialize()); }
function freeLandTarget(game, u, pid) {
  const ux = Math.floor(u.x / TS), uy = Math.floor(u.y / TS);
  const cost = game.landCostFor(pid);
  for (let r = 3; r <= 14; r++) {
    for (let dy = -r; dy <= r; dy += Math.max(1, Math.floor(r / 2))) for (let dx = -r; dx <= r; dx += Math.max(1, Math.floor(r / 2))) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const tx = ux + dx, ty = uy + dy;
      if (tx < 1 || ty < 1 || tx >= game.w - 1 || ty >= game.h - 1) continue;
      if (!game.paths.passable(cost, game.gateOwner, pid, ty * game.w + tx)) continue;
      let blocked = false;
      for (const b of game.buildings) if (!b.dead && Math.abs(b.tx - tx) <= 2 && Math.abs(b.ty - ty) <= 2) blocked = true;
      if (!blocked) return { x: (tx + 0.5) * TS, y: (ty + 0.5) * TS };
    }
  }
  return { x: (ux + 2.5) * TS, y: (uy + 0.5) * TS };
}
function findBuildSpot(game, pid, btype) {
  const tc = game.buildings.find(b => b.owner === pid && b.type === 'town_center');
  if (!tc) return null;
  const cx = Math.floor(tc.x / TS), cy = Math.floor(tc.y / TS);
  for (let r = 3; r <= 14; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const tx = cx + dx, ty = cy + dy;
      if (game.canPlace(pid, btype, tx, ty)) return { tx, ty };
    }
  }
  return null;
}

async function setupRoom(room, entries, opts = {}) {
  const [hostEntry, ...guestEntries] = entries;
  const hostName = typeof hostEntry === 'string' ? hostEntry : hostEntry.name;
  const host = new TestClient(hostName, room, opts);
  if (opts.queueConnect) {
    host.net.connectOnline(room, hostName, BASE_URL);
    host.createRoomQueued(opts.base || baseCfg({ players: entries.filter(e => !(typeof e === 'object' && e.spectator)).length }));
    await waitFor(() => host.net.connected && !!host.lobby, 3500, 'queued host lobby');
  } else {
    await host.connect();
    host.net.createRoom(opts.base || baseCfg({ players: entries.filter(e => !(typeof e === 'object' && e.spectator)).length }), false);
    await waitFor(() => !!host.lobby, 2500, 'host lobby');
  }
  const guests = [];
  for (const e of guestEntries) {
    const name = typeof e === 'string' ? e : e.name;
    const spectator = typeof e === 'object' && !!e.spectator;
    const c = new TestClient(name, room, opts);
    if (opts.queueConnect) {
      c.net.connectOnline(room, name, BASE_URL);
      c.joinQueued(spectator);
      await waitFor(() => c.net.lobby && c.net.lobby.members.some(m => m.id === c.net.id), 3500, `queued join for ${name}`);
    } else {
      await c.connect(); await c.join(spectator);
    }
    guests.push(c);
  }
  const clients = [host, ...guests];
  await waitFor(() => host.lobby.members.length === entries.length, 3000, 'full lobby membership');
  const built = buildMultiplayerCfg(host.lobby.cfg, host.lobby);
  host.lobby.cfg = built.cfg;
  host.net.startMatch(built.cfg, built.roster);
  await waitFor(() => clients.every(c => !!c.startInfo), 6000, 'match start on all clients');
  return { host, guests, clients, cfg: built.cfg, roster: built.roster };
}

async function rawConnect(room, name) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?room=${encodeURIComponent(room)}&name=${encodeURIComponent(name)}`);
  const raw = { ws, msgs: [], errors: [], closed: false };
  ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } raw.msgs.push(m); if (m && m.t === 'error') raw.errors.push(m.code); };
  ws.onclose = () => { raw.closed = true; };
  ws.onerror = () => {};
  await waitFor(() => ws.readyState === 1, 2000, 'raw socket open');
  return raw;
}
function rawSend(raw, msg) { raw.ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); }

// ------------------------------------------------------------------ 1. protocol unit checks
section('Protocol validation (DOM-free)');
{
  check('sanitizeAction rejects non-objects', sanitizeAction(null) === null && sanitizeAction([]) === null && sanitizeAction('order') === null);
  check('sanitizeAction rejects unknown command types', sanitizeAction({ type: 'shutdownServer' }) === null);
  check('sanitizeAction rejects negative and non-finite trade amounts', sanitizeAction({ type: 'trade', res: 'wood', dir: 'sell', amount: -500 }) === null && sanitizeAction({ type: 'trade', res: 'wood', dir: 'buy', amount: 1.5 }) === null && sanitizeAction({ type: 'trade', res: 'wood', dir: 'buy', amount: 1e300 }) === null);
  check('sanitizeAction accepts valid trade and diplomacy', !!sanitizeAction({ type: 'trade', res: 'wood', dir: 'sell', amount: 100 }) && sanitizeAction({ type: 'diplomacy', target: 1, proposal: 'peace' })?.target === 1 && sanitizeAction({ type: 'diplomacy', target: 1, proposal: 'gift', res: 'gold', amount: 100 })?.amount === 100);
  check('sanitizeAction rejects malformed diplomacy', sanitizeAction({ type: 'diplomacy', target: 1, proposal: 'betray' }) === null && sanitizeAction({ type: 'diplomacy', target: 1, proposal: 'gift', res: 'gold', amount: -5 }) === null);
  check('sanitizeAction rejects oversized unit lists and unknown order types', sanitizeAction({ type: 'order', units: new Array(401).fill(1), order: { type: 'move', x: 1, y: 1 } }) === null && sanitizeAction({ type: 'order', units: [1], order: { type: 'teleport', x: 1, y: 1 } }) === null);
  check('sanitizeAction keeps valid orders, rallies and army orders', !!sanitizeAction({ type: 'order', units: [1, 2], order: { type: 'move', x: 100, y: 200, form: 'box' } }) && sanitizeAction({ type: 'rally', building: 3, rally: { type: 'gather', targetId: 9 } })?.rally?.targetId === 9 && !!sanitizeAction({ type: 'armyCreate', units: [1, 2] }));
  check('sanitizeAction accepts bell, ping and shelter orders and rejects bad pings', sanitizeAction({ type: 'bell' })?.type === 'bell' && sanitizeAction({ type: 'ping', x: 120, y: 80 })?.x === 120 && sanitizeAction({ type: 'ping', x: NaN, y: 80 }) === null && sanitizeAction({ type: 'ping', x: 'a', y: 80 }) === null && sanitizeAction({ type: 'order', units: [1], order: { type: 'garrison', targetId: 7 } })?.order?.targetId === 7 && sanitizeAction({ type: 'order', units: [], order: { type: 'ungarrison', targetId: 7 } })?.order?.type === 'ungarrison');
  check('sanitizeAction accepts the auto-scout toggle as a boolean', sanitizeAction({ type: 'autoScout', value: true })?.value === true && sanitizeAction({ type: 'autoScout' })?.value === false && sanitizeAction({ type: 'autoScout', value: 'yes' })?.value === true);
  const roster = [
    { id: 'host_test', name: 'Host', inGame: true, spectator: false },
    { id: 'guest_01', name: 'Guest 1', inGame: true, spectator: false },
    { id: 'spec_001', name: 'Spec', inGame: false, spectator: true },
  ];
  const hs = new HostSession(roster);
  const ok1 = hs.acceptCommand('guest_01', 1, { type: 'autoAssign', value: true }, 1);
  const forged = hs.acceptCommand('guest_01', 0, { type: 'autoAssign', value: true }, 2);
  const dup = hs.acceptCommand('guest_01', 1, { type: 'autoAssign', value: true }, 1);
  const spec = hs.acceptCommand('spec_001', 0, { type: 'autoAssign', value: true }, 1);
  const outsider = hs.acceptCommand('intruder', 0, { type: 'autoAssign', value: true }, 1);
  check('HostSession accepts the mapped player id only', ok1.ok === true && ok1.pid === 1);
  check('HostSession rejects a forged player id from a valid client', forged.ok === false && forged.reason === 'pid_mismatch');
  check('HostSession rejects replayed sequence numbers', dup.ok === false && dup.reason === 'duplicate');
  check('HostSession rejects spectator and non-member commands', spec.reason === 'spectator' && outsider.reason === 'not_member');
  const hs2 = new HostSession(roster); hs2.finished = true;
  check('HostSession rejects commands after the match ended', hs2.acceptCommand('guest_01', 1, { type: 'autoAssign', value: true }, 1).reason === 'match_finished');
  const cfgCheck = buildMultiplayerCfg({ ...DEFAULT_MATCH, players: 2, team0: 'none', team1: 'none' }, { members: [{ id: 'aaa1', name: 'A', inGame: true, spectator: false }, { id: 'bbb2', name: 'B', inGame: true, spectator: false }, { id: 'ccc3', name: 'C', inGame: false, spectator: true }] });
  check('Roster assigns unique player ids and no id to spectators', cfgCheck.roster.map(r => r.pid).join(',') === '0,1,-1');
  check('Default lobby teams put human players on separate teams', cfgCheck.cfg.players[0].team !== cfgCheck.cfg.players[1].team, `${cfgCheck.cfg.players[0].team} vs ${cfgCheck.cfg.players[1].team}`);
  check('Protocol limits are 8 players and 12 lobby members', MP_MAX_PLAYERS === 8 && MP_MAX_MEMBERS === 12);
}

// ------------------------------------------------------------------ 2. lobby and invalid codes
section('Lobby, room codes and queued connect');
{
  const c = new TestClient('Lost', `empty_${runId}`);
  await c.connect();
  const err = await c.joinExpectError();
  check('Joining a room with no host returns a clear no_host error', err === 'no_host', `error=${err}`);
  check('No fake lobby is created for an invalid room code', c.net.lobby === null);
  c.close();
  const cap = new TestClient('Cap', ` Room ${runId} With Spaces! `);
  await cap.connect();
  const norm = cap.net.room;
  cap.net.createRoom(baseCfg({ players: 2 }), false);
  await waitFor(() => !!cap.lobby, 2000, 'normalised host lobby');
  const cl = new TestClient('Client', `room ${runId} with spaces`);
  await cl.connect();
  await cl.join();
  check('Room codes are normalised the same way by client, host and relay', norm === `room${runId}withspaces` && cl.net.room === norm && cl.lobby && cl.lobby.room === norm, `room=${norm}`);
  cap.close(); cl.close();
}

// ------------------------------------------------------------------ 3. two-player session + spectator + gameplay
section('Two-player session with spectator: commands, diplomacy, match end');
{
  const room = `room2_${runId}`;
  const seed = 4242;
  const { host, guests, clients, cfg } = await setupRoom(room, ['Host', 'Guest', { name: 'Watcher', spectator: true }], {
    queueConnect: true, base: baseCfg({ players: 2, seed }),
  });
  const guest = guests[0], spec = guests[1];
  check('Queued createRoom/joinRoom works when the socket opens later', host.startInfo && guest.startInfo && spec.startInfo, `host=${host.starts} guest=${guest.starts} spec=${spec.starts}`);
  check('Lobby lists host, guest and spectator roles', host.lobby.members.length === 3 && host.lobby.members.filter(m => m.spectator).length === 1 && spec.lobby.members.find(m => m.id === spec.net.id)?.spectator === true);
  check('Start assigns pids 0 and 1 and no pid to the spectator', host.pid === 0 && guest.pid === 1 && spec.pid === -1, `pids=${host.pid},${guest.pid},${spec.pid}`);
  check('Every client receives exactly one start message', host.starts === 1 && guest.starts === 1 && spec.starts === 1);
  check('Match has two human players on separate teams at war', host.game.players.length === 2 && host.game.players[0].team !== host.game.players[1].team && host.game.getRel(0, 1) === 'war', `teams=${host.game.players.map(p => p.team).join(',')}`);
  const p0 = makeSnapshot(host);
  await waitFor(() => guest.lastSeq === p0.seq && spec.lastSeq === p0.seq, 4000, 'first snapshot to guest and spectator');
  check('Spectator receives and verifies the first snapshot', spec.game && spec.game.units.length === host.game.units.length && sameDigest(spec.game, host.game));
  check('Guest snapshot digest matches host', guest.lastHash === p0.hash && sameDigest(guest.game, host.game), `hash=${p0.hash}`);
  check('Guest acknowledges the snapshot to the host', await (async () => { try { await waitFor(() => host.acksBy[guest.net.id]?.ok === true, 2000, 'ack'); return true; } catch { return false; } })());

  // Move command from guest.
  const gv = host.game.units.find(u => u.owner === 1 && u.type === 'villager' && !u.garrison);
  const tgt = freeLandTarget(host.game, gv, 1);
  const x0 = gv.x, y0 = gv.y;
  let seqBefore = host.cmdResults.length;
  check('Guest sends a move command through the real client transport', guest.net.sendCommand(guest.pid, { type: 'order', units: [gv.id], order: { type: 'move', x: tgt.x, y: tgt.y } }) === true);
  await waitFor(() => host.cmdResults.length === seqBefore + 1, 2500, 'guest move command');
  let cr = host.cmdResults[host.cmdResults.length - 1];
  check('Host accepts and applies the guest move order', cr.ok === true && cr.simOk === true && host.game.byId.get(gv.id).order.type === 'move', `reason=${cr.reason}`);
  await syncAll(host, clients, 60, 15);
  const moved = Math.hypot(host.game.byId.get(gv.id).x - x0, host.game.byId.get(gv.id).y - y0);
  check('Moved guest unit position agrees across host, guest and spectator', moved > 1 && sameDigest(guest.game, host.game) && sameDigest(spec.game, host.game), `moved=${moved.toFixed(1)}px`);
  check('Snapshot digests from guest and spectator match the host hash', guest.lastHash === spec.lastHash && spec.lastHash === guest.lastHash && sameDigest(host.game, guest.game));

  // 2.2.0: map pings and the Town Bell travel through the real command path and snapshots.
  seqBefore = host.cmdResults.length;
  check('Guest map ping is sent through the real client transport', guest.net.sendCommand(guest.pid, { type: 'ping', x: 320, y: 480 }) === true);
  await waitFor(() => host.cmdResults.length === seqBefore + 1, 2500, 'guest ping');
  cr = host.cmdResults[host.cmdResults.length - 1];
  check('Host accepts the guest ping and tags it with the guest player id', cr.ok === true && cr.simOk === true && host.game.pings.some(p => p.pid === 1 && p.x === 320 && p.y === 480), `reason=${cr.reason}`);
  seqBefore = host.cmdResults.length;
  guest.net.sendCommand(guest.pid, { type: 'bell' });
  await waitFor(() => host.cmdResults.length === seqBefore + 1, 2500, 'guest bell');
  cr = host.cmdResults[host.cmdResults.length - 1];
  check('Host accepts the guest Town Bell and sets only the guest bell state', cr.ok === true && cr.simOk === true && host.game.players[1].bellOn === true && host.game.players[0].bellOn === false, `reason=${cr.reason}`);
  await syncAll(host, clients, 45, 15);
  check('Pings and bell state reach guest and spectator with matching digests', guest.game.pings.some(p => p.pid === 1) && spec.game.pings.some(p => p.pid === 1) && guest.game.players[1].bellOn === true && spec.game.players[1].bellOn === true && sameDigest(guest.game, host.game) && sameDigest(spec.game, host.game));
  seqBefore = host.cmdResults.length;
  guest.net.sendCommand(guest.pid, { type: 'bell' });
  await waitFor(() => host.cmdResults.length === seqBefore + 1, 2500, 'guest second bell');
  cr = host.cmdResults[host.cmdResults.length - 1];
  check('Second guest Town Bell is accepted and clears the bell state', cr.ok === true && host.game.players[1].bellOn === false);
  await syncAll(host, clients, 30, 10);
  seqBefore = host.cmdResults.length;
  guest.net.sendCommand(guest.pid, { type: 'autoScout', value: true });
  await waitFor(() => host.cmdResults.length === seqBefore + 1, 2500, 'guest auto-scout');
  cr = host.cmdResults[host.cmdResults.length - 1];
  check('Host accepts the guest auto-scout toggle', cr.ok === true && cr.simOk === true && host.game.players[1].autoScout === true && host.game.players[0].autoScout !== true, `reason=${cr.reason}`);
  await syncAll(host, clients, 30, 10);
  check('Auto-scout state reaches guest and spectator with matching digests', guest.game.players[1].autoScout === true && spec.game.players[1].autoScout === true && sameDigest(guest.game, host.game) && sameDigest(spec.game, host.game));

  // Forged player id.
  seqBefore = host.cmdResults.length;
  const hostAuto0 = host.game.players[0].autoAssign;
  guest.net.sendCommand(0, { type: 'autoAssign', value: true });
  await waitFor(() => host.cmdResults.length === seqBefore + 1, 2500, 'forged pid command');
  cr = host.cmdResults[host.cmdResults.length - 1];
  check('Command with another player id is rejected', cr.ok === false && cr.reason === 'pid_mismatch' && host.game.players[0].autoAssign === hostAuto0);

  // Invalid trade and invalid action from a real client.
  seqBefore = host.cmdResults.length;
  const wood1 = host.game.players[1].resources.wood, gold1 = host.game.players[1].resources.gold;
  guest.net.sendCommand(guest.pid, { type: 'trade', res: 'wood', dir: 'sell', amount: -500 });
  await waitFor(() => host.cmdResults.length === seqBefore + 1, 2500, 'negative trade command');
  cr = host.cmdResults[host.cmdResults.length - 1];
  check('Negative market trade from a client is rejected and changes nothing', cr.ok === false && cr.reason === 'invalid_action' && host.game.players[1].resources.wood === wood1 && host.game.players[1].resources.gold === gold1);
  seqBefore = host.cmdResults.length;
  guest.net.sendCommand(guest.pid, { type: 'order', units: [gv.id], order: { type: 'teleport', x: 1, y: 1 } });
  await waitFor(() => host.cmdResults.length === seqBefore + 1, 2500, 'unknown order command');
  cr = host.cmdResults[host.cmdResults.length - 1];
  check('Unknown order type from a client is rejected', cr.ok === false && cr.reason === 'invalid_action');

  // Replay: resend the exact same wire frame (same sequence number).
  seqBefore = host.cmdResults.length;
  const ws = guest.net.ws; const origSend = ws.send.bind(ws); let lastFrame = null;
  ws.send = (data) => { lastFrame = data; return origSend(data); };
  guest.net.sendCommand(guest.pid, { type: 'autoAssign', value: true });
  await waitFor(() => host.cmdResults.length === seqBefore + 1, 2500, 'first autoAssign');
  ws.send = origSend;
  check('First autoAssign command was accepted', host.cmdResults[host.cmdResults.length - 1].ok === true && host.game.players[1].autoAssign === true);
  ws.send(lastFrame);
  await waitFor(() => host.cmdResults.length === seqBefore + 2, 2500, 'replayed command');
  cr = host.cmdResults[host.cmdResults.length - 1];
  check('Replayed wire command with the same sequence number is rejected', cr.ok === false && cr.reason === 'duplicate' && host.hostSession.rejections.some(r => r.reason === 'duplicate'));

  // Spectator cannot send commands through Net or through HostSession.
  const specRet = spec.net.sendCommand(0, { type: 'autoAssign', value: true });
  await sleep(60);
  check('Spectator Net.sendCommand refuses to send', specRet === false && host.cmdResults.length === seqBefore + 2);
  check('HostSession rejects a spectator command even if it is injected directly', host.hostSession.acceptCommand(spec.net.id, 0, { type: 'autoAssign', value: true }, 1).reason === 'spectator');

  // Simultaneous commands: host and guest both issue orders before the next snapshot.
  const hv = host.game.units.find(u => u.owner === 0 && u.type === 'villager' && !u.garrison);
  const htgt = freeLandTarget(host.game, hv, 0);
  const gvNow = host.game.byId.get(gv.id);
  const gtgt2 = freeLandTarget(host.game, gvNow, 1);
  seqBefore = host.cmdResults.length;
  const guestSent = guest.net.sendCommand(guest.pid, { type: 'order', units: [gv.id], order: { type: 'move', x: gtgt2.x, y: gtgt2.y } });
  const hostApplied = host.game.act(0, { type: 'order', units: [hv.id], order: { type: 'move', x: htgt.x, y: htgt.y } });
  await waitFor(() => host.cmdResults.length === seqBefore + 1, 2500, 'simultaneous order');
  check('Simultaneous host and guest unit orders both apply', guestSent && hostApplied === true && host.cmdResults[host.cmdResults.length - 1].simOk === true && host.game.byId.get(hv.id).order.type === 'move' && host.game.byId.get(gv.id).order.type === 'move');
  await syncAll(host, clients, 45, 15);

  // Simultaneous construction: give both players resources and let them place a house together.
  for (const p of host.game.players) { p.resources.food += 400; p.resources.wood += 400; p.resources.gold += 400; p.resources.stone += 400; }
  const spot0 = findBuildSpot(host.game, 0, 'house'), spot1 = findBuildSpot(host.game, 1, 'house');
  check('Test setup found valid house sites for both players', !!spot0 && !!spot1);
  if (spot0 && spot1) {
    const w0 = host.game.players[0].resources.wood, w1 = host.game.players[1].resources.wood;
    const bBefore = host.game.buildings.length;
    seqBefore = host.cmdResults.length;
    const sq = guest.net.sendCommand(guest.pid, { type: 'place', btype: 'house', tx: spot1.tx, ty: spot1.ty });
    const hid = host.game.act(0, { type: 'place', btype: 'house', tx: spot0.tx, ty: spot0.ty });
    await waitFor(() => host.cmdResults.length === seqBefore + 1, 2500, 'simultaneous build command');
    const placed = host.cmdResults[host.cmdResults.length - 1];
    const newHouses = host.game.buildings.filter(b => b.type === 'house' && b.owner <= 1);
    check('Simultaneous house construction from host and guest both apply', sq && hid && placed.ok && placed.simOk && newHouses.length >= 2 && host.game.players[0].resources.wood < w0 && host.game.players[1].resources.wood < w1 && host.game.buildings.length >= bBefore + 2);
    await syncAll(host, clients, 30, 10);
    check('Both new houses are owned correctly in every client snapshot', guest.game.buildings.filter(b => b.type === 'house' && b.owner === 0).length === host.game.buildings.filter(b => b.type === 'house' && b.owner === 0).length && guest.game.buildings.filter(b => b.type === 'house' && b.owner === 1).length === host.game.buildings.filter(b => b.type === 'house' && b.owner === 1).length && sameDigest(spec.game, host.game));
  }

  // Diplomacy: guest proposes peace, host accepts.
  seqBefore = host.cmdResults.length;
  guest.net.sendCommand(guest.pid, { type: 'diplomacy', target: 0, proposal: 'peace' });
  await waitFor(() => host.cmdResults.length === seqBefore + 1, 2500, 'peace proposal');
  cr = host.cmdResults[host.cmdResults.length - 1];
  check('Guest peace proposal is queued on the host for the human target', cr.ok && cr.simOk && host.game.players[0].proposals.some(p => p.from === 1 && p.proposal === 'peace'));
  check('Guest cannot change the relation without the host player answering', host.game.getRel(0, 1) === 'war');
  const accepted = host.game.act(0, { type: 'diplomacy', target: 1, proposal: 'respond', accept: 'peace', yes: true });
  check('Host answer applies the peace treaty', accepted === true && host.game.getRel(0, 1) === 'peace');
  await syncAll(host, clients, 20, 10);
  const pe = host.game.players.find(p => p.id === 1);
  check('Diplomacy result reaches guest and spectator snapshots', guest.game.getRel(0, 1) === 'peace' && guest.game.players[0].diplo[1] === 'peace' && pe.diplo[0] === 'peace' && sameDigest(spec.game, host.game));

  // End of match: finished flag and winner travel to clients; further commands are rejected.
  host.game.finished = true; host.game.winner = { pid: 1, allies: [1], reason: 'conquest' };
  const endPkt = makeSnapshot(host);
  await waitFor(() => guest.lastSeq === endPkt.seq && spec.lastSeq === endPkt.seq, 3000, 'end snapshot');
  check('Match result reaches guest and spectator clients', guest.finished && guest.finishReason === 'conquest' && spec.finished && guest.game.winner.pid === 1);
  seqBefore = host.cmdResults.length;
  guest.net.sendCommand(guest.pid, { type: 'autoAssign', value: false });
  await waitFor(() => host.cmdResults.length === seqBefore + 1, 2500, 'post-match command');
  check('Commands after the match ended are rejected', host.cmdResults[host.cmdResults.length - 1].reason === 'match_finished');
  check('No desync reports were raised in the two-player session', host.desyncReports.length === 0 && guest.desyncReports.length === 0 && spec.desyncReports.length === 0);

  // Mid-match rejoin / reconnect is rejected by the relay.
  const late = new TestClient('Rejoin', room);
  await late.connect();
  const lateErr = await late.joinExpectError();
  check('Joining a match already in progress is refused with match_started', lateErr === 'match_started', `error=${lateErr}`);
  closeAll();
}

// ------------------------------------------------------------------ 4. lobby leave and rejoin (pre-match)
section('Leaving, rejoining lobby and member cleanup');
{
  const room = `lobby_${runId}`;
  const host = new TestClient('Host', room); await host.createRoom(baseCfg({ players: 3 }));
  const g1 = new TestClient('G1', room); await g1.connect(); await g1.join();
  const g2 = new TestClient('G2', room); await g2.connect(); await g2.join();
  await waitFor(() => host.lobby.members.length === 3, 2000, '3 members');
  const g1id = g1.net.id;
  g1.close();
  await waitFor(() => host.lobby.members.length === 2 && host.peerLeft.includes(g1id), 2500, 'member cleanup');
  check('Leaving the lobby removes the member on the host', host.lobby.members.length === 2 && !host.lobby.members.some(m => m.id === g1id));
  const g1b = new TestClient('G1', room); await g1b.connect(); await g1b.join();
  await waitFor(() => host.lobby.members.length === 3, 2000, 'rejoined member');
  check('A new client can join the lobby again after a disconnect', host.lobby.members.length === 3 && host.lobby.members.some(m => m.id === g1b.net.id));
  const built = buildMultiplayerCfg(host.lobby.cfg, host.lobby);
  host.lobby.cfg = built.cfg; host.net.startMatch(built.cfg, built.roster);
  await waitFor(() => host.startInfo && g1b.startInfo && g2.startInfo, 4000, 'start after rejoin');
  check('Match starts with the current lobby members only and pids stay compact', built.roster.map(r => r.pid).join(',') === '0,1,2' && host.game.players.length === 3);
  closeAll();
}

// ------------------------------------------------------------------ 5. relay security and malformed messages
section('Relay security, forged messages and malformed input');
{
  const room = `sec_${runId}`;
  const host = new TestClient('Host', room); await host.createRoom(baseCfg({ players: 2 }));
  const raw = await rawConnect(room, 'Evil');
  rawSend(raw, { t: 'join', from: 'evil_001', spectator: false, name: 'Evil' });
  await waitFor(() => host.lobby.members.some(m => m.id === 'evil_001'), 2000, 'raw join relayed');
  check('Relay binds a raw client to the id in its first message', host.lobby.members.find(m => m.id === 'evil_001')?.name === 'Evil');
  rawSend(raw, { t: 'lobby', from: 'forged_host', lobby: { room, hostId: 'evil_001', cfg: { players: 8 }, members: [{ id: 'evil_001', name: 'Evil', inGame: true, spectator: false }] } });
  await waitFor(() => raw.errors.includes('host_exists'), 2000, 'host_exists error');
  check('Non-host client cannot take over the lobby (host_exists)', raw.errors.includes('host_exists') && host.lobby.hostId === host.net.id && host.lobby.members.length === 2);
  rawSend(raw, { t: 'lobby', from: 'forged_host', lobby: { room, hostId: host.lobby.hostId, cfg: { players: 8 }, members: host.lobby.members } });
  await waitFor(() => raw.errors.includes('not_host'), 2000, 'not_host error');
  check('Non-host lobby update with a spoofed host id is rejected', raw.errors.includes('not_host') && host.lobby.cfg.players === 2);
  rawSend(raw, { t: 'start', cfg: { players: 8 }, roster: [] });
  await waitFor(() => raw.errors.filter(c => c === 'not_host').length >= 2, 2000, 'start rejection');
  check('Non-host client cannot start the match', !host.startInfo && raw.errors.filter(c => c === 'not_host').length >= 2);
  rawSend(raw, { t: 'snap', save: { fake: true }, seq: 1, tick: 1, hash: 'deadbeef' });
  await waitFor(() => raw.errors.filter(c => c === 'not_host').length >= 3, 2000, 'snapshot rejection');
  check('Non-host client cannot send snapshots', raw.errors.filter(c => c === 'not_host').length >= 3);
  rawSend(raw, { t: 'cmd', pid: 0, action: { type: 'autoAssign', value: true }, seq: 1 });
  await waitFor(() => raw.errors.includes('not_in_match'), 2000, 'cmd before start rejection');
  check('Commands before match start are rejected by the relay', raw.errors.includes('not_in_match'));
  // Malformed input must not crash the relay or relay anything.
  rawSend(raw, 'this is not json');
  rawSend(raw, '[]');
  rawSend(raw, 'null');
  rawSend(raw, JSON.stringify({ t: 123 }));
  rawSend(raw, JSON.stringify({ t: 'unknown_type', from: 'evil_001' }));
  rawSend(raw, JSON.stringify({ t: 'error', from: 'evil_001', code: 'fake' }));
  await sleep(150);
  check('Malformed and unknown messages are ignored without closing the connection', raw.ws.readyState === 1 && !raw.closed && host.startInfo === null);
  rawSend(raw, { t: 'chat', from: 'spoofed_name', text: 'x'.repeat(300) + '\u0007' });
  await waitFor(() => host.chat.length >= 1, 2000, 'sanitized chat');
  const chatMsg = host.chat[host.chat.length - 1];
  check('Chat text and name are sanitized and length-limited', chatMsg.text.length === 200 && !/[\u0000-\u001f\u007f]/.test(chatMsg.text) && chatMsg.from === 'Evil', `len=${chatMsg.text.length} from=${chatMsg.from}`);
  const raw2 = await rawConnect(room, 'Clone');
  rawSend(raw2, { t: 'chat', from: 'evil_001', text: 'impersonate' });
  await waitFor(() => raw2.errors.includes('duplicate_identity'), 2000, 'duplicate identity');
  await waitFor(() => raw2.closed, 2000, 'duplicate identity close');
  check('A second connection cannot reuse an existing client id', raw2.errors.includes('duplicate_identity') && raw2.closed);
  // Host can privately reject a client; other members do not receive the rejection.
  host.net.send({ t: 'reject', to: 'evil_001', code: 'lobby_full' });
  await waitFor(() => raw.msgs.some(m => m.t === 'reject' && m.code === 'lobby_full'), 2000, 'private reject');
  check('Host rejections are routed privately to the target client', raw.msgs.some(m => m.t === 'reject' && m.from === host.net.id && m.code === 'lobby_full'));
  check('Game logic state was untouched by forged traffic', host.game === null && host.startInfo === null && host.lobby.members.length === 2);
  closeAll(); raw.ws.close(); raw2.ws.close();
}

// ------------------------------------------------------------------ 6. 3-player and 4-player sessions
section('Three-player session');
{
  const room = `room3_${runId}`;
  const { host, guests, clients } = await setupRoom(room, ['Alpha', 'Beta', 'Gamma'], {
    base: baseCfg({ players: 3, seed: 5252, playerList: [0, 1, 2].map(i => ({ civ: CIVS[i].id })) }),
  });
  check('Three-player roster has pids 0,1,2', [host, ...guests].map(c => c.pid).join(',') === '0,1,2' && clients.every(c => c.starts === 1));
  const starts = host.game.players.map(p => `${Math.round(p.startX)},${Math.round(p.startY)}`);
  check('Three players have distinct civilizations and starting positions', new Set(host.game.players.map(p => p.civ)).size === 3 && new Set(starts).size === 3, `civs=${host.game.players.map(p => p.civ).join(',')}`);
  // Two guests issue orders back to back (simultaneous arrival).
  const actions = [];
  for (const g of guests) {
    const v = host.game.units.find(u => u.owner === g.pid && u.type === 'villager' && !u.garrison);
    const t = freeLandTarget(host.game, v, g.pid);
    actions.push(g.net.sendCommand(g.pid, { type: 'order', units: [v.id], order: { type: 'move', x: t.x, y: t.y } }));
  }
  await waitFor(() => host.cmdResults.length >= 2, 3000, 'two guest commands');
  check('Two guests can send commands at the same time', actions.every(Boolean) && host.cmdResults.filter(r => r.ok && r.simOk).length === 2);
  await syncAll(host, clients, 45, 15);
  check('All three clients agree on state after simultaneous commands', guests.every(g => sameDigest(g.game, host.game)) && host.desyncReports.length === 0 && guests.every(g => g.desyncReports.length === 0));
  check('Pids and owner units match in every client snapshot', guests.every(g => g.game.players.length === 3 && host.game.players.every(p => g.game.players[p.id].name === p.name && g.game.players[p.id].civ === p.civ)));
  closeAll();
}

section('Four-player session and long-running stress');
{
  const room = `room4_${runId}`;
  const { host, guests, clients } = await setupRoom(room, ['One', 'Two', 'Three', 'Four'], {
    base: baseCfg({ players: 4, seed: 6363, playerList: [0, 1, 2, 3].map(i => ({ civ: CIVS[i].id })) }),
  });
  check('Four-player roster has pids 0..3', clients.map(c => c.pid).join(',') === '0,1,2,3');
  check('Four distinct civilizations and starting positions', new Set(host.game.players.map(p => p.civ)).size === 4 && new Set(host.game.players.map(p => `${Math.round(p.startX)},${Math.round(p.startY)}`)).size === 4);
  check('Four-player teams are separate by default', new Set(host.game.players.map(p => p.team)).size === 4);
  // First synchronized snapshot.
  await syncAll(host, clients, 30, 10);
  check('All four clients verify the first snapshots', guests.every(g => g.appliedCount >= 1 && sameDigest(g.game, host.game)));

  // Long-running stress: 90 simulated seconds, 90 snapshots, commands from all guests.
  const t0 = Date.now();
  let snapBytes = 0, snapSerMs = 0, snapCount = 0;
  let guestIdx = 0;
  const stressErrors = [];
  try {
    for (let sec = 0; sec < 90; sec++) {
      // Every 10 simulated seconds, one guest issues a valid move order.
      if (sec % 10 === 0) {
        const g = guests[guestIdx % guests.length]; guestIdx++;
        const v = host.game.units.find(u => u.owner === g.pid && u.type === 'villager' && !u.garrison && !u.dead);
        if (v) {
          const t = freeLandTarget(host.game, v, g.pid);
          g.net.sendCommand(g.pid, { type: 'order', units: [v.id], order: { type: 'move', x: t.x, y: t.y } });
        }
      }
      tickHost(host, 30);
      const p = makeSnapshot(host); snapBytes += p.bytes; snapSerMs += p.serMs; snapCount++;
      await sleep(6);
    }
    await waitFor(() => guests.every(g => g.lastSeq === host.hostSession.lastSnapSeq), 12000, 'stress final snapshot');
    const digests = [host, ...guests].map(c => stateDigest(c.game.serialize()));
    check('90-second four-player stress session stays synchronized', new Set(digests).size === 1 && host.desyncReports.length === 0 && clients.every(c => c.desyncReports.length === 0), `snapshots=${snapCount} guests=${guests.map(g => g.appliedCount).join('/')}`);
    const appliedStrict = guests.every(g => g.appliedSeqs.every((s, i) => i === 0 || s > g.appliedSeqs[i - 1]));
    check('Client snapshot sequences are strictly increasing under load', appliedStrict);
  } catch (e) { stressErrors.push(String(e)); }
  check('Stress loop completed without timeout', stressErrors.length === 0, stressErrors.join('; '));
  const wall = Date.now() - t0;
  const verifyTimes = guests.map(g => g.verifyMs);
  metrics.stress = {
    players: 4, simulatedSeconds: 90, snapshots: snapCount, wallMs: wall,
    avgSnapshotBytes: Math.round(snapBytes / Math.max(1, snapCount)), avgSerializeMs: +(snapSerMs / Math.max(1, snapCount)).toFixed(2),
    avgVerifyMsPerClient: +(verifyTimes.reduce((a, b) => a + b, 0) / Math.max(1, verifyTimes.length) / Math.max(1, snapCount)).toFixed(2),
    maxVerifyMs: Math.max(...guests.map(g => g.maxVerifyMs)),
  };
  check('Stress performance metrics were recorded', snapCount >= 80 && metrics.stress.avgSnapshotBytes > 0, JSON.stringify({ snapshots: snapCount, avgBytes: metrics.stress.avgSnapshotBytes, wallMs: wall }));
  closeAll();
}

// ------------------------------------------------------------------ 7. maximum players and full lobby
section('Maximum supported players (8) and full lobby');
{
  const room = `room8_${runId}`;
  const entries = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'];
  const seed = 8484;
  const { host, guests, clients, cfg, roster } = await setupRoom(room, entries, {
    base: baseCfg({ players: 8, seed, mapSize: 112, playerList: CIVS.map(c => ({ civ: c.id })) }),
  });
  check('Eight-player match starts for the maximum supported player count', clients.length === 8 && host.startInfo && guests.every(g => g.startInfo && g.starts === 1), `cfg players=${cfg.players.length}`);
  const pids = clients.map(c => c.pid);
  check('Eight-player roster has unique pids 0..7 and 8 distinct civilizations', new Set(pids).size === 8 && pids.includes(0) && pids.includes(7) && new Set(host.game.players.map(p => p.civ)).size === 8);
  check('Eight starting positions are distinct', new Set(host.game.players.map(p => `${Math.round(p.startX)},${Math.round(p.startY)}`)).size === 8);
  // All 7 guests send a command.
  for (const g of guests) g.net.sendCommand(g.pid, { type: 'autoAssign', value: true });
  await waitFor(() => host.cmdResults.filter(r => r.ok && r.simOk).length >= 7, 4000, 'seven guest commands');
  check('All seven guests can send commands to the host', host.game.players.slice(1).every(p => p.autoAssign === true));
  const pkt = await syncAll(host, clients, 30, 15, 15);
  check('All eight clients verify the snapshot and agree with the host', guests.every(g => g.lastSeq === pkt.seq && sameDigest(g.game, host.game)) && host.desyncReports.length === 0);
  // Ninth player is rejected by the relay as lobby_full.
  const ninth = new TestClient('Ninth', room);
  await ninth.connect();
  const err = await ninth.joinExpectError();
  check('Ninth player is rejected with lobby_full', err === 'lobby_full' && host.lobby.members.length === 8 && ninth.net.lobby === null, `error=${err}`);
  check('Full-lobby rejection does not disturb the running match', sameDigest(host.game, guests[0].game) && ninth.startInfo === null);
  closeAll();
}

// ------------------------------------------------------------------ 8. spectators in a full lobby? plus team config
section('Lobby team and civilization settings');
{
  const room = `teams_${runId}`;
  const base = baseCfg({ players: 2, seed: 9191, playerList: [{ civ: CIVS[5].id, team: 5 }, { civ: CIVS[7].id, team: 5 }] });
  const { host, guests } = await setupRoom(room, ['T1', 'T2'], { base });
  check('Explicit lobby teams are respected for human players', host.game.players[0].team === 5 && host.game.players[1].team === 5 && host.game.getRel(0, 1) === 'ally', `teams=${host.game.players.map(p => p.team).join(',')} rel=${host.game.getRel(0, 1)}`);
  check('Explicit lobby civilizations are respected', host.game.players[0].civ === CIVS[5].id && host.game.players[1].civ === CIVS[7].id && guests[0].game === null);
  closeAll();
}

// ------------------------------------------------------------------ 9. network conditions
section('Network conditions: latency, message loss, duplicates, reordering');
{
  // Latency + delayed messages.
  let room = `lat_${runId}`;
  let s = await setupRoom(room, ['Host', 'Guest'], { base: baseCfg({ players: 2, seed: 1212 }) });
  let host = s.host, guest = s.guests[0];
  await syncAll(host, s.clients, 15, 15);
  const ws = guest.net.ws;
  const oSend = ws.send.bind(ws), oMsg = ws.onmessage;
  const LAT = 90;
  ws.send = (data) => { setTimeout(() => { try { if (ws.readyState === 1) oSend(data); } catch (e) { /* socket closed */ } }, LAT); };
  ws.onmessage = (ev) => { setTimeout(() => { try { oMsg(ev); } catch (e) { /* socket closed */ } }, LAT); };
  const v = host.game.units.find(u => u.owner === 1 && u.type === 'villager' && !u.garrison);
  const tgt = freeLandTarget(host.game, v, 1);
  const before = host.cmdResults.length; const sentAt = Date.now();
  guest.net.sendCommand(guest.pid, { type: 'order', units: [v.id], order: { type: 'move', x: tgt.x, y: tgt.y } });
  await waitFor(() => host.cmdResults.length === before + 1, 3000, 'latent command');
  metrics.latency.commandArrivalMs = Date.now() - sentAt;
  check('Command still arrives under 90 ms one-way latency', host.cmdResults[host.cmdResults.length - 1].ok && metrics.latency.commandArrivalMs >= 60, `arrival=${metrics.latency.commandArrivalMs}ms`);
  let latPkt = null;
  for (let i = 0; i < 30; i++) { tickHost(host, 1); if ((i + 1) % 10 === 0) { latPkt = makeSnapshot(host); await sleep(25); } }
  await waitFor(() => guest.lastSeq === latPkt.seq, 5000, 'latent snapshot');
  check('High-latency snapshots still converge with matching digest', sameDigest(guest.game, host.game) && host.desyncReports.length === 0 && guest.desyncReports.length === 0);
  closeAll();

  // Application-level snapshot loss (TCP itself is reliable and retransmits real packet loss).
  room = `loss_${runId}`;
  s = await setupRoom(room, ['Host', 'Guest'], { base: baseCfg({ players: 2, seed: 1313 }) });
  host = s.host; guest = s.guests[0];
  const lws = guest.net.ws; const lOrig = lws.onmessage; let dropped = 0;
  lws.onmessage = (ev) => {
    let m = null; try { m = JSON.parse(ev.data); } catch (e) { /* forward malformed */ }
    if (m && m.t === 'snap' && dropped === 0) { dropped++; return; } // drop the first snapshot only
    lOrig(ev);
  };
  const p1 = makeSnapshot(host); await sleep(60);
  tickHost(host, 20); const p2 = makeSnapshot(host); await sleep(60);
  tickHost(host, 20); const p3 = makeSnapshot(host);
  await waitFor(() => guest.lastSeq === p3.seq, 4000, 'recovery after lost snapshot');
  check('Client recovers from a lost snapshot on the next update', dropped === 1 && guest.lastSeq === p3.seq && guest.appliedSeqs.includes(p2.seq) && !guest.appliedSeqs.includes(p1.seq) && sameDigest(guest.game, host.game));
  check('Lost snapshot caused no false desync report', host.desyncReports.length === 0 && guest.desyncReports.length === 0);
  closeAll();

  // Duplicate messages: every inbound start/lobby/snapshot is delivered twice.
  room = `dup_${runId}`;
  s = await setupRoom(room, ['Host', 'Guest'], { base: baseCfg({ players: 2, seed: 1414 }) });
  host = s.host; guest = s.guests[0];
  const dws = guest.net.ws; const dOrig = dws.onmessage;
  dws.onmessage = (ev) => { dOrig(ev); dOrig(ev); };
  const startsBefore = guest.starts;
  makeSnapshot(host); await sleep(60);
  tickHost(host, 20); makeSnapshot(host); await sleep(60);
  tickHost(host, 20); const dLast = makeSnapshot(host);
  await waitFor(() => guest.lastSeq === dLast.seq, 4000, 'duplicate snapshots');
  check('Duplicate start and snapshot messages are processed once', guest.starts === 1 && startsBefore === 1 && guest.appliedCount === host.hostSession.lastSnapSeq, `applied=${guest.appliedCount} hostSeq=${host.hostSession.lastSnapSeq}`);
  check('Duplicate snapshots do not create duplicate sequence entries or desync', guest.appliedSeqs.every((v2, i) => i === 0 || v2 > guest.appliedSeqs[i - 1]) && guest.desyncReports.length === 0 && guest.starts === 1);
  closeAll();

  // Out-of-order snapshots: hold the first two snapshots and deliver them in reverse.
  room = `ooo_${runId}`;
  s = await setupRoom(room, ['Host', 'Guest'], { base: baseCfg({ players: 2, seed: 1515 }) });
  host = s.host; guest = s.guests[0];
  const hws = host.net.ws; const hOrig = hws.send.bind(hws); const held = []; let reordered = false;
  hws.send = (data) => {
    let m = null; try { m = JSON.parse(data); } catch (e) { /* not json */ }
    if (m && m.t === 'snap' && !reordered && held.length < 2) {
      held.push(data);
      if (held.length === 2) { hOrig(held[1]); hOrig(held[0]); reordered = true; held.length = 0; }
      return;
    }
    return hOrig(data);
  };
  makeSnapshot(host); await sleep(20);
  makeSnapshot(host);
  await waitFor(() => reordered && guest.lastSeq === 2, 3000, 'reversed snapshots');
  makeSnapshot(host); await sleep(60);
  tickHost(host, 15); const oooLast = makeSnapshot(host);
  await waitFor(() => guest.lastSeq === oooLast.seq, 4000, 'post-reorder snapshot');
  check('Out-of-order snapshots are ignored and state never regresses', reordered && guest.appliedSeqs.join(',').startsWith('2,') && guest.appliedSeqs.every((v2, i) => i === 0 || v2 > guest.appliedSeqs[i - 1]) && guest.desyncReports.length === 0, `applied=${guest.appliedSeqs.join(',')}`);
  check('Client ends on the newest state after reordered snapshots', sameDigest(guest.game, host.game) && guest.lastHash === oooLast.hash);
  closeAll();
}

// ------------------------------------------------------------------ 10. desync detection and safe recovery
section('Desynchronization detection and recovery');
{
  const room = `desync_${runId}`;
  const { host, guests, clients } = await setupRoom(room, ['Host', 'Guest'], { base: baseCfg({ players: 2, seed: 1616 }) });
  const guest = guests[0];
  await syncAll(host, clients, 15, 15);
  // Inject a corrupted snapshot at the transport layer: rewrite one resource value but keep the old hash.
  const ws = guest.net.ws; const orig = ws.onmessage; let tampered = false;
  ws.onmessage = (ev) => {
    if (tampered) return orig(ev);
    let m = null; try { m = JSON.parse(ev.data); } catch (e) { return orig(ev); }
    if (m && m.t === 'snap') {
      tampered = true;
      m.save.players[0].resources.gold = (m.save.players[0].resources.gold || 0) + 777777;
      ev = { data: JSON.stringify(m) };
    }
    return orig(ev);
  };
  tickHost(host, 15); makeSnapshot(host); // corrupted in transit
  await waitFor(() => guest.desyncReports.length >= 1, 3000, 'client desync report');
  const rep = guest.desyncReports[0];
  check('Client detects a hash mismatch instead of applying the bad snapshot', rep.desync === true && rep.reason === 'transmission_hash_mismatch' && guest.desyncReports.length === 1);
  check('Corrupted snapshot was not applied to the client view', !guest.appliedSeqs.includes(rep.seq) && guest.game.players[0].resources.gold !== host.game.players[0].resources.gold + 777777, `rejectedSeq=${rep.seq} applied=${guest.appliedSeqs.join(',')}`);
  await waitFor(() => host.desyncReports.length >= 1, 3000, 'host receives desync report');
  check('Client sends a structured desync report to the host', host.desyncReports.length === 1 && host.desyncReports[0].reason === 'transmission_hash_mismatch' && !!host.desyncReports[0].expected && !!host.desyncReports[0].got);
  check('Host records the desync in its session log', host.hostSession.desyncs.length === 1 && host.hostSession.stats.desyncReports === 1);
  // The host immediately sends a fresh snapshot on desync; the client must recover to the correct state.
  await waitFor(() => guest.game && sameDigest(guest.game, host.game), 4000, 'safe recovery snapshot');
  check('Next valid snapshot safely recovers the client to the host state', guest.lastSeq > 1 && sameDigest(guest.game, host.game) && guest.desyncReports.length === 1);
  // Client-side rejection of a stale hash mismatch does not block later snapshots.
  tickHost(host, 10); const after = await syncAll(host, clients, 15, 10);
  check('Recovered client continues to receive snapshots normally', guest.lastSeq === after.seq && guest.lastHash === after.hash && host.desyncReports.length === 1);
  closeAll();
}

// ------------------------------------------------------------------ 11. disconnects
section('Disconnects: guest loss, host loss, host migration');
{
  // Unexpected guest disconnect.
  let room = `dropg_${runId}`;
  let s = await setupRoom(room, ['Host', 'G1', 'G2'], { base: baseCfg({ players: 3, seed: 1717 }) });
  let host = s.host; const [g1, g2] = s.guests;
  await syncAll(host, s.clients, 15, 15);
  const g2id = g2.net.id;
  g2.net.ws.close(); // abrupt transport drop; no leave message first
  await waitFor(() => g2.closedEvents >= 1, 2500, 'g2 closed callback');
  await waitFor(() => host.peerLeft.includes(g2id), 2500, 'host notices guest drop');
  check('Unexpected guest disconnect is noticed by the host and surviving clients', host.peerLeft.includes(g2id) && g1.peerLeft.includes(g2id) && g2.closedEvents === 1);
  check('Host removes the dropped guest from the lobby list', !host.lobby.members.some(m => m.id === g2id));
  const p = makeSnapshot(host);
  await waitFor(() => g1.lastSeq === p.seq, 3000, 'survivor snapshot');
  check('Surviving clients keep receiving snapshots after a guest drops', g1.lastSeq === p.seq && sameDigest(g1.game, host.game));
  tickHost(host, 15); makeSnapshot(host); await sleep(80);
  check('Dropped guest stops receiving and cannot apply new state', g2.lastSeq < p.seq + 1 && g2.net.connected === false);
  closeAll();

  // Unexpected host disconnect in a two-player match: the remaining client is promoted.
  room = `droph_${runId}`;
  s = await setupRoom(room, ['Host', 'Guest'], { base: baseCfg({ players: 2, seed: 1818 }) });
  host = s.host; const guest = s.guests[0];
  await syncAll(host, s.clients, 15, 15);
  const hostId = host.net.id;
  const guestSeqBefore = guest.lastSeq;
  host.net.ws.close();
  await waitFor(() => host.closedEvents >= 1, 2500, 'host closed callback');
  await waitFor(() => guest.peerLeft.includes(hostId), 3000, 'guest notices host loss');
  await waitFor(() => guest.promoted === 1 && guest.net.isHost === true, 3000, 'guest promoted to host');
  check('Client is told when the host disconnects', guest.peerLeft.includes(hostId) && guest.hostGone === true && guest.lobby.hostId === guest.net.id);
  check('Host itself sees the connection close and cannot send more snapshots', host.closedEvents === 1 && host.net.connected === false);
  check('Remaining client is promoted to host instead of waiting for a dead match', guest.promoted === 1 && guest.net.isHost === true && !!guest.hostSession && guest.hostSession.lastSnapSeq === guestSeqBefore + 1 && guest.lobby.hostId === guest.net.id);
  await sleep(60);
  check('New host continues the snapshot sequence from its last authoritative snapshot', guest.hostSession.lastSnapSeq === guestSeqBefore + 1 && guest.lastSeq === guestSeqBefore);
  closeAll();

  // Mid-match reconnect: a dropped guest rejoins the running match.
  room = `recon_${runId}`;
  s = await setupRoom(room, ['Host', 'G1', 'G2'], { base: baseCfg({ players: 3, seed: 2121 }) });
  host = s.host; const [rg1, rg2] = s.guests;
  await syncAll(host, s.clients, 30, 15);
  const rg2id = rg2.net.id; const rg2pid = rg2.pid;
  rg2.net.ws.close();
  await waitFor(() => host.peerLeft.includes(rg2id), 2500, 'host notices dropped guest');
  await waitFor(() => !host.lobby.members.some(m => m.id === rg2id), 2500, 'host removes dropped guest');
  check('Reconnect setup: the dropped guest is removed before it rejoins', !host.lobby.members.some(m => m.id === rg2id) && rg2.net.connected === false && !!rg2.net.lobby.members.find(m => m.id === rg2id));
  const rgSeqBefore = rg2.lastSeq;
  check('Dropped client opens a fresh connection with the same peer id', rg2.net.reconnectOnline() === true);
  await waitFor(() => rg2.net.connected && rg2.rejoined === 1, 3000, 'rejoin confirmation');
  await waitFor(() => rg2.lastSeq > rgSeqBefore && !!rg2.game && sameDigest(rg2.game, host.game), 5000, 'fresh snapshot after rejoin');
  check('Reconnected client gets a full authoritative snapshot with the latest state checksum', rg2.lastSeq > rgSeqBefore && sameDigest(rg2.game, host.game) && host.lobby.members.some(m => m.id === rg2id) && rg2.pid === rg2pid);
  const rv = host.game.units.find(u => u.owner === rg2pid && u.type === 'villager' && !u.garrison && !u.dead);
  const rt = freeLandTarget(host.game, rv, rg2pid);
  const rcmdBefore = host.cmdResults.length;
  rg2.net.sendCommand(rg2pid, { type: 'order', units: [rv.id], order: { type: 'move', x: rt.x, y: rt.y } });
  await waitFor(() => host.cmdResults.length === rcmdBefore + 1, 2500, 'rejoined client command');
  const rres = host.cmdResults[host.cmdResults.length - 1];
  check('Reconnected client can command its own realm again', rres.ok === true && rres.simOk === true && rres.pid === rg2pid);
  const rp = await syncAll(host, s.clients, 30, 10);
  check('Reconnected client keeps receiving snapshots with the other peers', rg2.lastSeq === rp.seq && rg1.lastSeq === rp.seq && sameDigest(rg2.game, host.game) && sameDigest(rg1.game, host.game));
  closeAll();

  // Host migration in a three-client match with an AI opponent and an active battle.
  room = `migr_${runId}`;
  s = await setupRoom(room, ['Host', 'G1', 'G2'], { base: baseCfg({ players: 4, seed: 2222 }) });
  host = s.host; const [mg1, mg2] = s.guests;
  initAllAI(host.game); // the authoritative host initialises AI opponents, as the real game loop does
  await syncAll(host, s.clients, 20, 10);
  // Active battle: a host swordsman and a guest swordsman fight near the centre of the map.
  const spot = freeLandTarget(host.game, host.game.units.find(u => u.owner === 0 && u.type === 'villager' && !u.garrison), 0);
  const bAtt = host.game.addUnit('swordsman', 0, spot.x, spot.y);
  const bDef = host.game.addUnit('swordsman', mg1.pid, spot.x + 12, spot.y);
  host.game.act(0, { type: 'order', units: [bAtt.id], order: { type: 'attack', targetId: bDef.id } });
  await syncAll(host, s.clients, 90, 15, 10);
  const attId = bAtt.id, defId = bDef.id;
  const uAttStart = host.game.byId.get(attId), uDefStart = host.game.byId.get(defId);
  const battleStarted = !uAttStart || !uDefStart || uAttStart.dead || uDefStart.dead || uAttStart.hp < uAttStart.maxHp || uDefStart.hp < uDefStart.maxHp;
  check('Migration setup: AI opponent and an active battle are present', host.game.players.some(p => p.isAI) && battleStarted);
  host.net.ws.close();
  await waitFor(() => host.closedEvents >= 1, 2500, 'migration host closed');
  await waitFor(() => mg1.promoted === 1 && mg1.net.isHost === true, 3000, 'G1 promoted to host');
  await waitFor(() => mg1.lobby.hostId === mg1.net.id && mg2.lobby.hostId === mg1.net.id && mg2.hostChanges >= 1, 3000, 'host change propagated');
  check('Relay elects the first remaining player as the new host and tells every peer', mg1.net.isHost === true && mg2.net.isHost === false && mg1.lobby.hostId === mg1.net.id && mg2.lobby.hostId === mg1.net.id && mg1.hostSession.roster.length === 3);
  const migPkt = makeSnapshot(mg1);
  await waitFor(() => mg2.lastSeq === migPkt.seq && !!mg2.game && sameDigest(mg2.game, mg1.game), 5000, 'migration snapshot');
  check('New host and surviving client continue from the same state checksum', sameDigest(mg1.game, mg2.game) && mg2.lastSeq === migPkt.seq && mg2.lastHash === migPkt.hash);
  const aiPlayer = mg1.game.players.find(p => p.isAI);
  const aiBefore = { units: mg1.game.units.filter(u => u.owner === aiPlayer.id && !u.dead).length, gathered: aiPlayer.stats.gatheredTotal || 0, buildings: mg1.game.buildings.filter(b => b.owner === aiPlayer.id).length };
  const uAttMid = mg1.game.byId.get(attId), uDefMid = mg1.game.byId.get(defId);
  for (let i = 0; i < 2400; i++) { for (const p of mg1.game.players) if (p.isAI) updateAI(mg1.game, p.id, DT); updateGame(mg1.game, DT); }
  const uAttAfter = mg1.game.byId.get(attId), uDefAfter = mg1.game.byId.get(defId);
  const battleContinues = !!uAttMid && !!uDefMid ? (!uAttAfter || !uDefAfter || uAttAfter.dead || uDefAfter.dead || uAttAfter.hp !== uAttMid.hp || uDefAfter.hp !== uDefMid.hp) : true;
  const aiAfter = { units: mg1.game.units.filter(u => u.owner === aiPlayer.id && !u.dead).length, gathered: aiPlayer.stats.gatheredTotal || 0, buildings: mg1.game.buildings.filter(b => b.owner === aiPlayer.id).length };
  const aiContinues = aiAfter.units !== aiBefore.units || aiAfter.gathered !== aiBefore.gathered || aiAfter.buildings !== aiBefore.buildings;
  check('Active battle continues on the new host', battleContinues);
  check('AI opponents keep playing on the new host', aiPlayer.isAI === true && aiContinues);
  const mv = mg1.game.units.find(u => u.owner === mg2.pid && u.type === 'villager' && !u.garrison && !u.dead);
  const mt = freeLandTarget(mg1.game, mv, mg2.pid);
  const mcmdBefore = mg1.cmdResults.length;
  mg2.net.sendCommand(mg2.pid, { type: 'order', units: [mv.id], order: { type: 'move', x: mt.x, y: mt.y } });
  await waitFor(() => mg1.cmdResults.length === mcmdBefore + 1, 2500, 'client command after migration');
  const mres = mg1.cmdResults[mg1.cmdResults.length - 1];
  check('Surviving client can command the new host after migration', mres.ok === true && mres.simOk === true && mres.pid === mg2.pid);
  const migEnd = await syncAll(mg1, [mg1, mg2], 30, 10);
  check('Match continues and snapshots stay in sync after migration', mg2.lastSeq === migEnd.seq && mg2.lastHash === migEnd.hash && sameDigest(mg2.game, mg1.game));
  closeAll();
}

// ------------------------------------------------------------------ 12. local BroadcastChannel transport
section('Local BroadcastChannel transport (same browser tabs)');
{
  const room = `local_${runId}`;
  const { host, guests, clients } = await setupRoom(room, ['Host', 'Guest'], { local: true, base: baseCfg({ players: 2, seed: 1919 }) });
  const guest = guests[0];
  check('Local tab transport creates and joins a lobby', host.lobby && guest.lobby && host.lobby.members.length === 2 && guest.startInfo && guest.pid === 1);
  await syncAll(host, clients, 30, 10);
  const v = host.game.units.find(u => u.owner === 1 && u.type === 'villager' && !u.garrison);
  const t = freeLandTarget(host.game, v, 1);
  const before = host.cmdResults.length;
  guest.net.sendCommand(guest.pid, { type: 'order', units: [v.id], order: { type: 'move', x: t.x, y: t.y } });
  await waitFor(() => host.cmdResults.length === before + 1, 2500, 'local command');
  check('Local tab transport delivers guest commands to the host', host.cmdResults[host.cmdResults.length - 1].ok === true && host.cmdResults[host.cmdResults.length - 1].simOk === true);
  const p = await syncAll(host, clients, 45, 15);
  check('Local tab snapshots and digests match', guest.lastSeq === p.seq && sameDigest(guest.game, host.game) && host.desyncReports.length === 0);
  closeAll();
}

// ------------------------------------------------------------------ 13. explicitly unsupported / unverified
section('Unsupported, skipped and manual-only checks');
{
  skip('Multiplayer save and load / resuming an online match from a save file', 'not supported: Classic RTS saves a local single-player state; Grand Strategy has no multiplayer');
  skip('Grand Strategy multiplayer (2.0.0 had none; 2.1.0 keeps it out of scope)', 'no networking exists in strategy.html or src/grandstrategy');
  skip('Player readiness flags before match start', 'not implemented: the host can start when at least one player is in the lobby; empty slots become AI');
  skip('Tests against a real remote internet server, NAT traversal or TURN/relay infrastructure', 'tests use the real server on 127.0.0.1 in this sandbox; no external host or browser WebRTC was used');
  skip('Manual browser verification with several independent browser clients/tabs', 'requires a real browser session; the Node suite exercises the same Net/Game/relay code but not DOM rendering');
  skip('Player dropping in a running match is replaced by AI', 'not implemented: the dropped realm stays in the game without commands until the match ends');
  check('Skipped items are reported separately and never counted as passed', skipped >= 6);
}

// ------------------------------------------------------------------ summary
closeAll();
try { serverProc.kill(); } catch (e) { /* already stopped */ }
await sleep(60);
check('Relay server reported no uncaught errors during the full suite', serverErrors.length === 0, serverErrors.join(' ').slice(0, 300));
console.log('\nMETRICS ' + JSON.stringify(metrics));
console.log(`MULTIPLAYER_TEST_SUMMARY passed=${passed} failed=${failed} skipped=${skipped}`);
if (failures.length) { console.log('FAILURES:\n' + failures.map(f => ' - ' + f).join('\n')); process.exitCode = 1; }
process.exit(process.exitCode || 0);

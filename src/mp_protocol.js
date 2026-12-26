// DOM-free multiplayer protocol helpers shared by the Classic RTS client, host and tests.
// The host is authoritative: clients only send validated commands, and the host sends
// full snapshots with a sequence number and a deterministic state digest.
import { CIVS, DEFAULT_MATCH } from './config.js';

export const MP_MAX_PLAYERS = 8;
export const MP_MAX_MEMBERS = 12;
export const MP_CMD_TYPES = new Set(['order', 'train', 'cancelTrain', 'research', 'age', 'place', 'delete', 'trade', 'rally', 'armyCreate', 'diplomacy', 'autoAssign', 'autoScout', 'bell', 'ping']);
const ORDER_TYPES = new Set(['move', 'attack', 'attackMove', 'gather', 'build', 'repair', 'stop', 'hold', 'guard', 'defend', 'load', 'unload', 'garrison', 'ungarrison', 'stance', 'patrol']);
const DIPLO_PROPOSALS = new Set(['war', 'breakAlliance', 'gift', 'peace', 'ally', 'respond', 'shareVision']);
const MAX_ACTION_BYTES = 8192;
const MAX_LIST = 400;

export function sanitizeText(value, max = 24) {
  return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) || 'Guest';
}

export function teamFrom(v, i) { return (v == null || v === 'none' || v === '') ? 100 + i : Number(v) - 1; }

// Assign player ids from the stable lobby member order. Spectators never receive a player id.
export function rosterForMembers(members) {
  const list = Array.isArray(members) ? members : [];
  let next = 0;
  return list.slice(0, MP_MAX_MEMBERS).map((m) => {
    const spectator = !!m.spectator;
    const inGame = !spectator && m.inGame !== false;
    const pid = inGame ? next++ : -1;
    return { id: String(m.id || ''), name: sanitizeText(m.name, 20), pid, spectator, inGame };
  }).filter(r => r.id);
}

// Build the final match configuration for a lobby. Humans get separate teams unless the
// lobby settings give them an explicit team; AI slots keep their configured settings.
export function buildMultiplayerCfg(base, lobby) {
  const source = base && typeof base === 'object' ? base : {};
  const members = Array.isArray(lobby?.members) ? lobby.members : [];
  const roster = rosterForMembers(members);
  const humans = roster.filter(r => r.inGame && r.pid >= 0);
  const wanted = Number(source.players);
  const n = Math.max(2, Math.min(MP_MAX_PLAYERS, Math.max(Number.isFinite(wanted) ? wanted : 2, humans.length)));
  const pl = Array.isArray(source.playerList) ? source.playerList : [];
  const players = [];
  for (let i = 0; i < n; i++) {
    if (i < humans.length) {
      const h = humans[i];
      const src = pl[i] || {};
      const hostSrc = i === 0 ? pl[0] || {} : {};
      const explicitTeam = src.team != null ? src.team : (i === 0 && hostSrc.team != null ? hostSrc.team : null);
      const team = explicitTeam != null ? explicitTeam : (i === 0 ? teamFrom(source.team0, 0) : 100 + i);
      const civ = i === 0
        ? (src.civ || source.civ || CIVS[0].id)
        : (src.civ || CIVS[(i * 3 + 1) % CIVS.length].id);
      players.push({ name: h.name, civ, team, isAI: false });
    } else {
      const src = pl[i] || {};
      const hostSrc = i === 0 ? pl[0] || {} : {};
      const explicitTeam = src.team != null ? src.team : (i === 0 && hostSrc.team != null ? hostSrc.team : null);
      players.push({
        name: sanitizeText(src.name || (source.names && source.names[i]) || ('AI ' + i), 20),
        civ: src.civ || (source.aiCivs && source.aiCivs[i]) || CIVS[(i * 3) % CIVS.length].id,
        team: explicitTeam != null ? explicitTeam : teamFrom(source.aiTeams && source.aiTeams[i], i),
        isAI: true,
        difficulty: src.difficulty || (source.aiDiffs && source.aiDiffs[i]) || source.difficulty || 'normal',
        personality: src.personality || (source.aiPers && source.aiPers[i]) || 'balanced',
      });
    }
  }
  const cfg = { ...DEFAULT_MATCH, ...source, players };
  delete cfg.playerList;
  return { cfg, roster };
}

// Validate a network command before it reaches Game.act. Returns a clean copy or null.
export function sanitizeAction(action) {
  if (!action || typeof action !== 'object' || Array.isArray(action)) return null;
  if (typeof action.type !== 'string' || !MP_CMD_TYPES.has(action.type)) return null;
  let size = 0;
  try { size = JSON.stringify(action).length; } catch { return null; }
  if (size > MAX_ACTION_BYTES) return null;
  const finite = (v) => typeof v === 'number' && Number.isFinite(v);
  const idList = (arr) => Array.isArray(arr) && arr.length <= MAX_LIST && arr.every(v => Number.isInteger(v) && v >= 0);
  const out = { type: action.type };
  switch (action.type) {
    case 'order': {
      if (!idList(action.units || []) || !action.order || typeof action.order !== 'object' || Array.isArray(action.order)) return null;
      const o = action.order;
      if (typeof o.type !== 'string' || !ORDER_TYPES.has(o.type)) return null;
      const clean = { type: o.type };
      for (const k of ['x', 'y', 'tx', 'ty']) {
        if (o[k] != null) { if (!finite(o[k]) || Math.abs(o[k]) > 1e9) return null; clean[k] = o[k]; }
      }
      for (const k of ['targetId', 'target', 'armyId', 'stance', 'form', 'mode']) if (o[k] != null) clean[k] = o[k];
      if (o.stance != null && !['aggressive', 'defensive', 'guard', 'hold', 'stand'].includes(o.stance)) return null;
      if (o.form != null && !['box', 'line', 'column', 'loose', 'defensive'].includes(o.form)) return null;
      out.units = (action.units || []).slice();
      out.order = clean;
      return out;
    }
    case 'train': {
      if (!Number.isInteger(action.building) || typeof action.unit !== 'string' || action.unit.length > 40) return null;
      out.building = action.building; out.unit = action.unit; if (action.silent) out.silent = true;
      return out;
    }
    case 'cancelTrain': {
      if (!Number.isInteger(action.building)) return null;
      out.building = action.building;
      if (action.index != null) { if (!Number.isInteger(action.index)) return null; out.index = action.index; }
      return out;
    }
    case 'research': {
      if (!Number.isInteger(action.building) || typeof action.tech !== 'string' || action.tech.length > 60) return null;
      out.building = action.building; out.tech = action.tech; if (action.silent) out.silent = true;
      return out;
    }
    case 'age': {
      if (!Number.isInteger(action.building)) return null;
      out.building = action.building; if (action.silent) out.silent = true;
      return out;
    }
    case 'place': {
      if (typeof action.btype !== 'string' || action.btype.length > 40 || !Number.isInteger(action.tx) || !Number.isInteger(action.ty)) return null;
      out.btype = action.btype; out.tx = action.tx; out.ty = action.ty;
      if (action.builders != null) { if (!idList(action.builders)) return null; out.builders = action.builders.slice(); }
      if (action.silent) out.silent = true;
      return out;
    }
    case 'delete': {
      if (action.ids != null && !idList(action.ids)) return null;
      out.ids = (action.ids || []).slice();
      return out;
    }
    case 'trade': {
      if (typeof action.res !== 'string' || action.res.length > 20) return null;
      if (action.dir !== 'buy' && action.dir !== 'sell') return null;
      const amount = action.amount == null ? undefined : action.amount;
      if (amount !== undefined && (!Number.isInteger(amount) || amount <= 0 || amount > 100000)) return null;
      out.res = action.res; out.dir = action.dir; if (amount !== undefined) out.amount = amount;
      return out;
    }
    case 'rally': {
      if (!Number.isInteger(action.building)) return null;
      out.building = action.building;
      if (action.rally == null) { out.rally = null; return out; }
      if (typeof action.rally !== 'object' || Array.isArray(action.rally)) return null;
      const r = action.rally; const clean = {};
      if (typeof r.type !== 'string' || !['move', 'defend', 'gather', 'guard', 'army'].includes(r.type)) return null;
      clean.type = r.type;
      if (r.x != null) { if (!finite(r.x) || Math.abs(r.x) > 1e9) return null; clean.x = r.x; }
      if (r.y != null) { if (!finite(r.y) || Math.abs(r.y) > 1e9) return null; clean.y = r.y; }
      if (r.targetId != null) { if (!Number.isInteger(r.targetId)) return null; clean.targetId = r.targetId; }
      if (r.armyId != null) { if (!Number.isInteger(r.armyId)) return null; clean.armyId = r.armyId; }
      out.rally = clean;
      return out;
    }
    case 'armyCreate': {
      if (!idList(action.units)) return null;
      out.units = action.units.slice();
      return out;
    }
    case 'diplomacy': {
      if (!Number.isInteger(action.target) || action.target < 0 || typeof action.proposal !== 'string' || !DIPLO_PROPOSALS.has(action.proposal)) return null;
      const clean = { type: 'diplomacy', target: action.target, proposal: action.proposal };
      if (action.proposal === 'gift') {
        if (typeof action.res !== 'string' || !['food', 'wood', 'gold', 'stone'].includes(action.res)) return null;
        if (!finite(action.amount) || action.amount <= 0 || action.amount > 100000) return null;
        clean.res = action.res; clean.amount = Math.floor(action.amount);
      } else if (action.proposal === 'respond') {
        if (action.accept !== 'peace' && action.accept !== 'ally') return null;
        clean.accept = action.accept; clean.yes = !!action.yes;
      }
      return clean;
    }
    case 'autoAssign':
      out.value = !!action.value;
      return out;
    case 'autoScout':
      out.value = !!action.value;
      return out;
    case 'bell':
      return out;
    case 'ping': {
      if (!finite(action.x) || !finite(action.y) || Math.abs(action.x) > 1e9 || Math.abs(action.y) > 1e9) return null;
      out.x = action.x; out.y = action.y;
      return out;
    }
    default: return null;
  }
}

// Deterministic digest of a serialized Classic RTS state. Used to detect corrupted or
// desynchronised snapshots between the host and its clients.
function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
function rnd(v, scale = 1000) { const n = Number(v); return Number.isFinite(n) ? Math.round(n * scale) / scale : 0; }
function sortedObj(obj) {
  if (!obj || typeof obj !== 'object') return '';
  return Object.keys(obj).sort().map(k => `${k}=${typeof obj[k] === 'object' ? JSON.stringify(obj[k]) : obj[k]}`).join(',');
}
export function stateDigest(save) {
  if (!save || typeof save !== 'object') return 'invalid';
  const p = [];
  p.push('meta', rnd(save.time, 10000), save.tick, save.rng, save.nextId, save.finished ? 1 : 0, save.winner ? `${save.winner.pid}:${save.winner.reason}:${(save.winner.allies || []).join('.')}` : '-');
  const players = Array.isArray(save.players) ? save.players.slice().sort((a, b) => a.id - b.id) : [];
  for (const pl of players) {
    p.push('P', pl.id, rnd(pl.resources?.food), rnd(pl.resources?.wood), rnd(pl.resources?.gold), rnd(pl.resources?.stone), pl.age,
      (pl.researched || []).slice().sort().join('.'), sortedObj(pl.diplo), pl.popUsed, pl.popQueued, pl.popCap, pl.defeated ? 1 : 0,
      rnd(pl.stats?.gatheredTotal), pl.stats?.trained || 0, pl.stats?.killed || 0, pl.stats?.lost || 0, pl.stats?.razed || 0, pl.stats?.built || 0, pl.stats?.research || 0);
  }
  const units = Array.isArray(save.units) ? save.units.slice().sort((a, b) => a.id - b.id) : [];
  for (const u of units) {
    p.push('U', u.id, u.owner, u.type, rnd(u.x), rnd(u.y), rnd(u.hp), rnd(u.maxHp), u.dead ? 1 : 0, u.garrison ? 1 : 0,
      u.order?.type || '-', u.order?.targetId || 0, rnd(u.carry?.amount), u.carry?.type || '-');
    if (Array.isArray(u.cargo) && u.cargo.length) p.push('UC', u.id, u.cargo.slice().sort((a, b) => a - b).join('.'));
  }
  const buildings = Array.isArray(save.buildings) ? save.buildings.slice().sort((a, b) => a.id - b.id) : [];
  for (const b of buildings) {
    p.push('B', b.id, b.owner, b.type, rnd(b.hp), b.done ? 1 : 0, rnd(b.progress, 100), (b.queue || []).map(q => q.type).join('.'), b.research?.id || '-', b.advance?.to || 0,
      b.rally ? `${b.rally.type}:${rnd(b.rally.x)}:${rnd(b.rally.y)}:${b.rally.targetId || 0}:${b.rally.armyId || 0}` : '-');
    if (Array.isArray(b.cargo) && b.cargo.length) p.push('BC', b.id, b.cargo.slice().sort((a, b) => a - b).join('.'));
  }
  const armies = Array.isArray(save.armies) ? save.armies.slice().sort((a, b) => a.id - b.id) : [];
  for (const a of armies) p.push('A', a.id, a.owner, (a.units || []).slice().sort((x, y) => x - y).join('.'), rnd(a.x), rnd(a.y));
  const relics = Array.isArray(save.relics) ? save.relics.slice().sort((a, b) => a.id - b.id) : [];
  for (const r of relics) p.push('R', r.id, r.owner ?? '-', rnd(r.x), rnd(r.y));
  return fnv1a(p.join('|'));
}

// Host-side command validation, replay protection and snapshot acknowledgement tracking.
export class HostSession {
  constructor(roster, opts = {}) {
    let nextPid = 0;
    this.roster = (Array.isArray(roster) ? roster : []).map((r) => {
      const inGame = r.inGame !== false && !r.spectator;
      const assigned = Number.isInteger(r.pid) ? r.pid : (inGame ? nextPid : -1);
      if (inGame && !Number.isInteger(r.pid)) nextPid++;
      return { ...r, id: String(r.id || ''), name: r.name || 'Guest', spectator: !!r.spectator, inGame, pid: assigned };
    }).filter(r => r.id);
    this.byId = new Map(this.roster.map(r => [r.id, r]));
    this.lastSeq = new Map();
    // A host promoted after host migration continues the snapshot sequence it last received from the old host.
    this.lastSnapSeq = Number.isInteger(opts.lastSnapSeq) && opts.lastSnapSeq >= 0 ? opts.lastSnapSeq : 0;
    this.snapHistory = [];
    this.acks = new Map();
    this.desyncs = [];
    this.rejections = [];
    this.stats = { accepted: 0, rejected: 0, snapshots: 0, desyncReports: 0 };
    this.finished = false;
  }
  pidFor(from) { const r = this.byId.get(from); return r && r.inGame && !r.spectator && r.pid >= 0 ? r.pid : -1; }
  acceptCommand(from, pid, action, seq) {
    const reject = (reason) => { this.stats.rejected++; this.rejections.push({ from, reason, seq }); if (this.rejections.length > 40) this.rejections.shift(); return { ok: false, reason }; };
    if (this.finished) return reject('match_finished');
    const r = this.byId.get(from);
    if (!r) return reject('not_member');
    if (r.spectator || !r.inGame || r.pid < 0) return reject('spectator');
    if (!Number.isInteger(seq) || seq < 1) return reject('bad_seq');
    if (seq <= (this.lastSeq.get(from) || 0)) return reject('duplicate');
    this.lastSeq.set(from, seq);
    if (pid !== r.pid) return reject('pid_mismatch');
    const clean = sanitizeAction(action);
    if (!clean) return reject('invalid_action');
    this.stats.accepted++;
    return { ok: true, pid: r.pid, action: clean, seq };
  }
  makeSnapshot(game) {
    const save = game.serialize();
    if (save.finished) this.finished = true;
    const hash = stateDigest(save);
    const seq = ++this.lastSnapSeq;
    const tick = save.tick | 0;
    this.snapHistory.push({ seq, hash });
    if (this.snapHistory.length > 12) this.snapHistory.shift();
    this.stats.snapshots++;
    return { save, seq, tick, hash };
  }
  noteAck(from, msg) {
    if (!msg || !Number.isInteger(msg.seq)) return { ok: false };
    const known = this.snapHistory.find(s => s.seq === msg.seq);
    if (!known) return { ok: false, reason: 'unknown_seq' };
    const ok = msg.hash === known.hash;
    this.acks.set(from, { seq: msg.seq, hash: msg.hash, ok, at: Date.now() });
    return { ok, reason: ok ? null : 'hash_mismatch' };
  }
  noteDesync(from, msg) {
    this.stats.desyncReports++;
    const entry = { from, seq: msg?.seq ?? null, tick: msg?.tick ?? null, expected: msg?.expected || null, got: msg?.got || null, reason: msg?.reason || 'unknown', at: new Date().toISOString() };
    this.desyncs.push(entry);
    if (this.desyncs.length > 40) this.desyncs.shift();
    return entry;
  }
}

// Client-side snapshot verification. Bad or stale snapshots are rejected; the next valid
// authoritative snapshot safely replaces the local view.
export class ClientSession {
  constructor() {
    this.lastSnapSeq = -1;
    this.lastTick = -1;
    this.lastHash = null;
    this.applied = 0;
    this.desyncs = [];
    this.stats = { received: 0, applied: 0, rejected: 0 };
  }
  verifySnapshot(msg, reconstruct) {
    this.stats.received++;
    if (!msg || typeof msg !== 'object' || !msg.save || typeof msg.save !== 'object' || !Number.isInteger(msg.seq) || typeof msg.hash !== 'string') {
      this.stats.rejected++;
      return { ok: false, desync: true, reason: 'malformed_snapshot', seq: msg?.seq ?? null, tick: msg?.tick ?? null };
    }
    if (msg.seq <= this.lastSnapSeq) { this.stats.rejected++; return { ok: false, ignored: true, reason: 'stale_sequence', seq: msg.seq }; }
    const tick = Number.isInteger(msg.tick) ? msg.tick : (msg.save.tick | 0);
    if (tick < this.lastTick) { this.stats.rejected++; return { ok: false, ignored: true, reason: 'stale_tick', seq: msg.seq }; }
    const receivedHash = stateDigest(msg.save);
    if (receivedHash !== msg.hash) {
      this.stats.rejected++;
      const entry = { seq: msg.seq, tick, reason: 'transmission_hash_mismatch', expected: msg.hash, got: receivedHash, at: new Date().toISOString() };
      this.desyncs.push(entry); if (this.desyncs.length > 40) this.desyncs.shift();
      return { ok: false, desync: true, ...entry };
    }
    let game;
    try { game = reconstruct(msg.save); }
    catch (err) {
      this.stats.rejected++;
      const entry = { seq: msg.seq, tick, reason: 'reconstruction_failed', expected: msg.hash, got: String(err?.message || err), at: new Date().toISOString() };
      this.desyncs.push(entry); if (this.desyncs.length > 40) this.desyncs.shift();
      return { ok: false, desync: true, ...entry };
    }
    const reconstructed = stateDigest(game.serialize());
    if (reconstructed !== msg.hash) {
      this.stats.rejected++;
      const entry = { seq: msg.seq, tick, reason: 'reconstruction_hash_mismatch', expected: msg.hash, got: reconstructed, at: new Date().toISOString() };
      this.desyncs.push(entry); if (this.desyncs.length > 40) this.desyncs.shift();
      return { ok: false, desync: true, ...entry };
    }
    this.lastSnapSeq = msg.seq; this.lastTick = tick; this.lastHash = msg.hash; this.applied++; this.stats.applied = this.applied;
    return { ok: true, game, seq: msg.seq, tick, hash: msg.hash };
  }
}

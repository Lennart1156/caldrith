// Grand Strategy shared campaigns: host-authoritative deterministic multiplayer sessions.
// The host runs the canonical simulation, validates every client command with dispatchCommand,
// broadcasts accepted commands and simulated day batches, and sends full snapshots on join/resync.
// Clients never mutate the canonical state directly; they replay validated host messages.
import { GS_COUNTRIES } from './data_countries.js';
import { GrandStrategyGame } from './game.js';
import { deserializeState, serializeState } from './save.js';
import { gsStateHash as hashState } from './state_hash.js';
import { normalizeRoomCode } from '../gs_net.js';

export const GS_MP_CHECK_DAYS = 30;
export const GS_MP_MAX_SEATS = 8;
const VIEW_KEYS = ['camera', 'mapMode', 'showBorders', 'showLabels', 'colorblind', 'historyYear', 'textScale'];
const BASE_TYPES = new Set(['string', 'number', 'boolean']);

// Sanitise a client command: plain JSON data only, bounded size and depth, no prototype keys.
export function sanitizeMPCommand(command) {
  if (!command || typeof command !== 'object' || Array.isArray(command)) return null;
  if (typeof command.type !== 'string' || !command.type || command.type.length > 64) return null;
  const clean = sanitizeValue(command, 0);
  if (!clean || typeof clean !== 'object' || Array.isArray(clean)) return null;
  delete clean.from; delete clean.playerId; delete clean.name;
  let text;
  try { text = JSON.stringify(clean); } catch (e) { return null; }
  if (text.length > 16384) return null;
  return clean;
}
function sanitizeValue(value, depth) {
  if (depth > 6) return undefined;
  if (value === null || BASE_TYPES.has(typeof value)) {
    if (typeof value === 'number' && !Number.isFinite(value)) return undefined;
    if (typeof value === 'string' && value.length > 4096) return undefined;
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length > 200) return undefined;
    const out = [];
    for (const item of value) {
      const v = sanitizeValue(item, depth + 1);
      if (v === undefined) return undefined;
      out.push(v);
    }
    return out;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const out = {};
    let count = 0;
    for (const key of Object.keys(value)) {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') return undefined;
      if (++count > 80) return undefined;
      const v = sanitizeValue(value[key], depth + 1);
      if (v === undefined) return undefined;
      out[key] = v;
    }
    return out;
  }
  return undefined;
}

// Canonical deterministic checksum of the shared state. View-only settings and volatile
// fields are ignored; notification read flags are local UI state and normalised out.
export function gsStateHash(state) { return hashState(state); }

export function prepareMultiplayerState(state, hostCountry, seats) {
  state.playerId = hostCountry;
  state.observer = false;
  const cleanSeats = {};
  for (const [cid, seat] of Object.entries(seats || {})) {
    cleanSeats[cid] = { name: String(seat.name || 'Player').slice(0, 24), peerId: String(seat.peerId || ''), host: !!seat.host, joinedDay: state.dayCount };
  }
  state.multiplayer = { version: 1, enabled: true, hostCountry, seats: cleanSeats };
  return state;
}

function cleanName(value) { return String(value || 'Player').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 24) || 'Player'; }

export class GSMultiplayerSession {
  constructor(opts = {}) {
    this.role = opts.role === 'client' ? 'client' : 'host';
    this.net = opts.net;
    this.name = cleanName(opts.name || this.net?.name || (this.role === 'host' ? 'Host' : 'Guest'));
    this.cb = opts.callbacks || {};
    this.storage = opts.storage || null;
    this.autoReconnect = opts.autoReconnect !== false;
    this.checkDays = Math.max(1, Number(opts.checkDays) || GS_MP_CHECK_DAYS);
    this.room = normalizeRoomCode(opts.room || '');
    this.game = opts.game || null;
    this.savedState = opts.savedState || null;
    this.config = { ...(opts.config || {}) };
    this.hostCountry = opts.hostCountry || this.savedState?.multiplayer?.hostCountry || this.savedState?.playerId || null;
    this.seats = {};
    this.members = [];
    this.connectedPeers = new Set();
    this.localSeat = this.role === 'host' ? this.hostCountry : null;
    this.localPlayerId = this.role === 'host' ? this.hostCountry : null;
    this.started = false;
    this.ended = false;
    this.left = false;
    this.endedReason = null;
    this.lastError = null;
    this.cmdSeq = 0; this.pickSeq = 0;
    this.pending = new Map();
    this.checkHistory = new Map();
    this.lastHash = null; this.hashDay = 0; this.nextCheckDay = this.checkDays;
    this.appliedCmds = 0; this.rejected = 0; this.receivedDays = 0; this.verified = 0; this.desyncs = 0; this.resyncs = 0; this.applyErrors = 0; this.snapshots = 0;
    this.reconnecting = false; this.reconnectAttempts = 0;
    this._reconnectTimer = null;
    if (this.role === 'host') {
      if (this.hostCountry) {
        this.seats[this.hostCountry] = { name: this.name, peerId: this.net.id, host: true };
        this.members.push({ id: this.net.id, name: this.name, seat: this.hostCountry, connected: true });
        this.connectedPeers.add(this.net.id);
      }
      if (this.savedState?.multiplayer?.seats) {
        for (const [cid, seat] of Object.entries(this.savedState.multiplayer.seats)) {
          if (cid === this.hostCountry) continue;
          this.seats[cid] = { name: cleanName(seat.name), peerId: String(seat.peerId || ''), host: false, saved: true };
        }
      }
    }
    this._installNet();
    if (opts.connect !== false) this.connect();
  }

  connect() {
    if (!this.net) return false;
    return this.net.connect(this.room, this.name);
  }

  reconnect() {
    if (this.role !== 'client' || this.left || this.ended) return false;
    this.net.closedByUs = false;
    return this.net.connect(this.room, this.name);
  }

  dispose() {
    this.left = true; this.ended = true;
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    if (this.net) { this.net.h = {}; this.net.close(true); }
  }

  leave() {
    if (this.left) return;
    this.left = true; this.ended = true; this.endedReason = 'left';
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    try { if (this.net?.connected) this.net.send({ t: 'gsleave' }); } catch (e) { /* socket closing */ }
    const net = this.net;
    setTimeout(() => { try { net?.destroy(); } catch (e) { /* closed */ } }, 40);
    this.cb.onUpdate?.('left');
  }

  // ------------------------------------------------------------------ host lobby actions
  sendLobby() {
    if (this.role !== 'host' || !this.net?.connected) return;
    this.net.send({ t: 'gslobby', lobby: {
      room: this.room, hostId: this.net.id, hostCountry: this.hostCountry,
      seats: this.seats, members: this.members.map(m => ({ id: m.id, name: m.name, seat: m.seat, connected: m.connected !== false })),
      config: this.config, saved: !!this.savedState,
    } });
  }

  addClient(peerId, name, observer = false) {
    if (this.role !== 'host' || !peerId) return null;
    name = cleanName(name);
    let member = this.members.find(m => m.id === peerId);
    if (member) { member.connected = true; this.connectedPeers.add(peerId); if (member.seat && this.seats[member.seat]) this.seats[member.seat].peerId = peerId; return member; }
    member = { id: peerId, name, seat: null, connected: true, observer: !!observer };
    if (!observer) {
      // Claim a saved seat with the same peer id or name first, then the first free realm.
      const all = GS_COUNTRIES.map(c => c.id);
      let cid = Object.keys(this.seats).find(c => !this.seats[c].host && this.seats[c].peerId === peerId && c !== this.hostCountry)
        || Object.keys(this.seats).find(c => !this.seats[c].host && c !== this.hostCountry && this.seats[c].name === name && !this.members.some(m => m.id !== peerId && m.seat === c));
      if (!cid) cid = all.find(c => c !== this.hostCountry && !this.seats[c]);
      if (cid) { this.seats[cid] = { name, peerId, host: false }; member.seat = cid; }
    }
    this.members.push(member);
    this.connectedPeers.add(peerId);
    return member;
  }

  claimSeatFrom(peerId, countryId, seq) {
    const member = this.members.find(m => m.id === peerId && m.connected !== false);
    if (!member) return;
    const valid = GS_COUNTRIES.some(c => c.id === countryId);
    if (!valid || countryId === this.hostCountry) { this.sendResult(peerId, seq, false, 'That realm cannot be chosen.'); return; }
    if (this.seats[countryId] && this.seats[countryId].peerId !== peerId) { this.sendResult(peerId, seq, false, 'That realm is already taken.'); return; }
    if (member.seat && member.seat !== countryId) {
      const old = this.seats[member.seat];
      if (old && old.peerId === peerId && !old.host) delete this.seats[member.seat];
    }
    this.seats[countryId] = { name: member.name, peerId, host: false };
    member.seat = countryId;
    this.sendLobby();
    this.cb.onUpdate?.('lobby');
  }

  claimSeat(countryId) {
    if (this.role !== 'client' || !this.net?.connected) return false;
    const seq = ++this.pickSeq;
    return this.net.send({ t: 'gspick', countryId: String(countryId), seq });
  }

  // ------------------------------------------------------------------ host starts the shared campaign
  hostStart(game) {
    if (this.role !== 'host') return { ok: false, reason: 'Only the host can start the campaign.' };
    if (this.started) return { ok: false, reason: 'The campaign has already started.' };
    if (!game) return { ok: false, reason: 'No campaign to host.' };
    if (!this.hostCountry) this.hostCountry = game.state.playerId;
    if (!this.hostCountry || !game.state.countries[this.hostCountry]) return { ok: false, reason: 'Choose your realm first.' };
    // Keep the host seat plus every connected client seat; unclaimed reserved seats become AI realms.
    this.seats[this.hostCountry] = { name: this.name, peerId: this.net.id, host: true };
    const activeSeats = { [this.hostCountry]: { name: this.name, peerId: this.net.id, host: true } };
    for (const member of this.members) {
      if (member.id === this.net.id || member.connected === false || !member.seat) continue;
      const seat = this.seats[member.seat];
      if (seat && seat.peerId === member.id && !seat.host) activeSeats[member.seat] = { name: member.name, peerId: member.id, host: false };
    }
    this.seats = activeSeats;
    this.connectedPeers = new Set([this.net.id, ...this.members.filter(m => m.connected !== false && m.seat && activeSeats[m.seat]?.peerId === m.id).map(m => m.id)]);
    this.members = this.members.filter(m => m.id === this.net.id || this.connectedPeers.has(m.id));
    const roster = [{ id: this.net.id, name: this.name, seat: this.hostCountry, observer: false },
      ...this.members.filter(m => m.id !== this.net.id).map(m => ({ id: m.id, name: m.name, seat: m.seat, observer: !!m.observer }))];
    // Start host and clients from the exact same serialized snapshot: both sides deserialize
    // the identical save string once, so every derived cache is rebuilt identically.
    prepareMultiplayerState(game.state, this.hostCountry, activeSeats);
    const save = serializeState(game.state);
    const st = deserializeState(save);
    game.state = st;
    game.localPlayerId = this.hostCountry;
    game.autoSave = false;
    this.game = game;
    this.localSeat = this.hostCountry; this.localPlayerId = this.hostCountry;
    this.started = true;
    const hash = gsStateHash(st);
    this.lastHash = hash; this.hashDay = st.dayCount; this.nextCheckDay = st.dayCount + this.checkDays;
    this.checkHistory.set(st.dayCount, hash);
    this.net.send({ t: 'gsstart', roster });
    this.net.send({ t: 'gssnap', save, dayCount: st.dayCount, hash, reason: 'start', seq: 0 });
    this.cb.onUpdate?.('started');
    return { ok: true, hash, dayCount: st.dayCount, roster, seats: activeSeats };
  }

  // ------------------------------------------------------------------ commands
  issueCommand(command) {
    if (!this.started || this.ended || !this.game) return { ok: false, reason: 'The shared campaign has not started yet.' };
    const clean = sanitizeMPCommand(command);
    if (!clean) return { ok: false, reason: 'Invalid command.' };
    if (this.role === 'host') {
      const res = this.game.dispatchCommand(this.localPlayerId, clean);
      if (!res || !res.ok) return res || { ok: false, reason: 'That action is not possible.' };
      const seq = ++this.cmdSeq;
      this.appliedCmds++;
      this.net.send({ t: 'gscmdapply', seat: this.localPlayerId, command: clean, seq, day: this.game.state.dayCount, result: { ok: true } });
      return res;
    }
    if (!this.net?.connected) return { ok: false, reason: 'Connection lost. Reconnecting…' };
    const seq = ++this.cmdSeq;
    this.pending.set(seq, { command: clean });
    const sent = this.net.send({ t: 'gscmd', seq, command: clean });
    if (!sent) { this.pending.delete(seq); return { ok: false, reason: 'Connection lost. Reconnecting…' }; }
    return { ok: true, pending: true, seq };
  }

  sendResult(to, seq, ok, reason) {
    if (this.role !== 'host') return;
    this.net.send({ t: 'gsres', to, seq: Number.isInteger(seq) ? seq : 0, ok: !!ok, reason: reason ? String(reason).slice(0, 200) : undefined });
  }

  // ------------------------------------------------------------------ host day clock
  afterHostAdvance(days) {
    if (this.role !== 'host' || !this.started || !this.game) return;
    const n = Number(days) | 0;
    if (n <= 0) return;
    const day = this.game.state.dayCount;
    let hash = null;
    if (day >= this.nextCheckDay) {
      hash = gsStateHash(this.game.state);
      this.lastHash = hash; this.hashDay = day;
      this.checkHistory.set(day, hash);
      while (this.checkHistory.size > 8) this.checkHistory.delete(this.checkHistory.keys().next().value);
      this.nextCheckDay = day + this.checkDays;
    }
    this.net.send({ t: 'gsday', days: n, dayCount: day, hash });
  }

  resyncSnapshot(to, reason = 'resync') {
    if (this.role !== 'host' || !this.game) return;
    // Serialize the live state once; host and every client deserialize that identical save
    // string, so the rebuilt derived caches and the checksum agree on all peers.
    const save = serializeState(this.game.state);
    const snapshotState = deserializeState(save);
    this.game.state = snapshotState;
    this.game.localPlayerId = this.hostCountry;
    const hash = gsStateHash(snapshotState);
    const day = snapshotState.dayCount;
    this.lastHash = hash; this.hashDay = day; this.nextCheckDay = day + this.checkDays;
    this.checkHistory.clear(); this.checkHistory.set(day, hash);
    // Broadcast to every client so no live peer keeps a pre-snapshot state.
    this.net.send({ t: 'gssnap', save, dayCount: day, hash, reason, seq: 0, target: to || null });
    if (reason !== 'rejoin') this.resyncs++;
    this.cb.onStateReplaced?.(snapshotState, reason);
  }

  // ------------------------------------------------------------------ network handlers
  _installNet() {
    if (!this.net) return;
    this.net.h = {
      onOpen: () => this._onOpen(),
      onMessage: (m) => this._onMessage(m),
      onClose: () => this._onClose(),
      onError: (msg) => { this.cb.onError?.(msg); },
    };
  }

  _onOpen() {
    if (this.role === 'host') this.net.send({ t: 'gscreate' });
    else if (this.started || this.reconnecting) this.net.send({ t: 'gsrejoin' });
    else this.net.send({ t: 'gsjoin' });
  }

  _onClose() {
    if (this.ended || this.left) return;
    if (this.role === 'host') {
      this.ended = true; this.endedReason = 'connection';
      this.cb.onEnded?.('Connection lost. The shared campaign is paused locally.');
      this.cb.onUpdate?.('ended');
      return;
    }
    if (!this.autoReconnect) { this.reconnecting = false; this.cb.onUpdate?.('disconnected'); return; }
    this.reconnecting = true; this.reconnectAttempts = 0;
    this.cb.onUpdate?.('reconnecting');
    this._scheduleReconnect();
  }

  _scheduleReconnect() {
    if (this.ended || this.left) return;
    if (this.reconnectAttempts >= 5) {
      this.reconnecting = false; this.ended = true; this.endedReason = 'connection';
      this.cb.onEnded?.('Connection lost. Reconnecting failed.');
      this.cb.onUpdate?.('ended');
      return;
    }
    this.reconnectAttempts++;
    const delay = Math.min(4000, 600 * this.reconnectAttempts);
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      if (this.ended || this.left) return;
      this.net.closedByUs = false;
      this.net.connect(this.room, this.name);
    }, delay);
  }

  _onMessage(m) {
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
    if (m.t === 'error') {
      this.lastError = m.code || 'error';
      this.cb.onError?.(m.code || 'error', m);
      if (this.role === 'client' && !this.started) this.cb.onUpdate?.('error');
      return;
    }
    if (this.role === 'host') {
      switch (m.t) {
        case 'gscreated': this.room = m.room || this.room; this._onHostCreated(); return;
        case 'gsjoin': { const member = this.addClient(m.from, m.name, m.observer); this.sendLobby(); this.cb.onUpdate?.('lobby', member); return; }
        case 'gspick': this.claimSeatFrom(m.from, m.countryId, m.seq); return;
        case 'gsleave': this._onPeerLeave(m.from); return;
        case 'gsrejoin': this._onPeerRejoin(m.from, m.name); return;
        case 'gscmd': this._onClientCommand(m); return;
        case 'gscheck': this._onCheck(m); return;
        case 'gsresync': this.resyncSnapshot(m.from, 'resync'); return;
        case 'gschat': this.cb.onChat?.(m.from, m.name, m.text); return;
        default: return;
      }
    }
    switch (m.t) {
      case 'gsjoined': this.room = m.room || this.room; this.cb.onUpdate?.('joining'); return;
      case 'gslobby': this._onLobby(m.lobby); return;
      case 'gsstart': this._onStart(m); return;
      case 'gssnap': this._onSnapshot(m); return;
      case 'gsday': this._onDay(m); return;
      case 'gscmdapply': this._onCommandApply(m); return;
      case 'gsres': this._onResult(m); return;
      case 'gsrejoined': this.reconnecting = false; this.reconnectAttempts = 0; this.cb.onUpdate?.('rejoined'); return;
      case 'gsrejoin': return;
      case 'gsleave': this._onPeerLeave(m.from); return;
      case 'gshostleft': this._onHostLeft(); return;
      case 'gschat': this.cb.onChat?.(m.from, m.name, m.text); return;
      default: return;
    }
  }

  _onHostCreated() {
    this.sendLobby();
    this.cb.onUpdate?.('lobby');
  }

  _onPeerLeave(peerId) {
    if (this.role === 'host') {
      const member = this.members.find(m => m.id === peerId);
      if (!member) return;
      this.connectedPeers.delete(peerId);
      if (!this.started) {
        this.members = this.members.filter(m => m.id !== peerId);
        if (member.seat) { const seat = this.seats[member.seat]; if (seat && seat.peerId === peerId && !seat.host) delete this.seats[member.seat]; }
      } else member.connected = false;
      this.sendLobby();
      this.cb.onUpdate?.('lobby', member);
    } else {
      this.members = this.members.map(m => m.id === peerId ? { ...m, connected: false } : m);
      this.cb.onUpdate?.('lobby');
    }
  }

  _onPeerRejoin(peerId, name) {
    if (this.role !== 'host' || !this.started) return;
    let member = this.members.find(m => m.id === peerId);
    if (!member) {
      const cid = Object.keys(this.seats).find(c => this.seats[c].peerId === peerId && !this.seats[c].host);
      if (cid) { member = { id: peerId, name: cleanName(name || this.seats[cid].name), seat: cid, connected: true, observer: false }; this.members.push(member); }
    }
    if (!member) return;
    member.connected = true; this.connectedPeers.add(peerId);
    this.sendLobby();
    this.cb.onUpdate?.('lobby', member);
    this.resyncSnapshot(peerId, 'rejoin');
  }

  _onClientCommand(m) {
    if (!this.started || !this.game) { this.sendResult(m.from, m.seq, false, 'The campaign has not started.'); return; }
    const member = this.members.find(x => x.id === m.from && x.connected !== false && x.seat && this.seats[x.seat] && this.seats[x.seat].peerId === m.from);
    if (!member) { this.sendResult(m.from, m.seq, false, 'You do not control a realm in this campaign.'); return; }
    const clean = sanitizeMPCommand(m.command);
    if (!clean) { this.sendResult(m.from, m.seq, false, 'Invalid command.'); return; }
    let res;
    try { res = this.game.dispatchCommand(member.seat, clean); } catch (e) { res = { ok: false, reason: 'That action is not possible.' }; }
    if (!res || !res.ok) {
      this.rejected++;
      this.sendResult(m.from, m.seq, false, (res && res.reason) || 'That action is not possible.');
      return;
    }
    this.appliedCmds++;
    this.net.send({ t: 'gscmdapply', seat: member.seat, command: clean, seq: m.seq, day: this.game.state.dayCount, result: { ok: true } });
  }

  _onCheck(m) {
    if (this.role !== 'host' || !this.started) return;
    const known = this.checkHistory.get(m.dayCount);
    if (known === undefined) return; // stale checkpoint before the last resync; ignore
    if (known === m.hash) { this.verified++; return; }
    this.desyncs++;
    this.resyncSnapshot(m.from, 'resync');
  }

  // ------------------------------------------------------------------ client handlers
  _onLobby(lobby) {
    if (!lobby || typeof lobby !== 'object') return;
    this.lobby = lobby;
    this.members = Array.isArray(lobby.members) ? lobby.members : [];
    this.seats = lobby.seats && typeof lobby.seats === 'object' ? lobby.seats : {};
    this.hostCountry = lobby.hostCountry || this.hostCountry;
    this.config = lobby.config || this.config;
    this.room = lobby.room || this.room;
    this._syncLocalSeat();
    this.cb.onUpdate?.('lobby');
  }

  _syncLocalSeat() {
    if (this.role !== 'client') return;
    const member = this.members.find(m => m.id === this.net.id);
    if (member?.seat) this.localSeat = member.seat;
    else {
      const cid = Object.keys(this.seats).find(c => this.seats[c].peerId === this.net.id);
      if (cid) this.localSeat = cid;
    }
  }

  _onStart(m) {
    this.roster = Array.isArray(m.roster) ? m.roster : [];
    const me = this.roster.find(r => r.id === this.net.id);
    if (me && me.seat) this.localSeat = me.seat;
    this.started = true;
    this.cb.onUpdate?.('starting');
  }

  _onSnapshot(m) {
    let parsed;
    try { parsed = deserializeState(m.save); } catch (e) { this.cb.onError?.('bad_snapshot'); return; }
    const oldSettings = this.game?.state?.settings;
    if (oldSettings) for (const k of VIEW_KEYS) if (oldSettings[k] !== undefined) parsed.settings[k] = oldSettings[k];
    if (!this.localSeat) this._syncLocalSeat();
    if (!this.localSeat && this.roster) { const me = this.roster.find(r => r.id === this.net.id); if (me) this.localSeat = me.seat; }
    this.hostCountry = parsed.multiplayer?.hostCountry || parsed.playerId;
    this.localPlayerId = this.localSeat;
    const game = new GrandStrategyGame({ state: parsed, trustedState: true, storage: this.storage || null, autoSave: false, localPlayerId: this.localSeat });
    game.autoSave = false;
    this.game = game;
    this.hashDay = m.dayCount; this.lastHash = m.hash; this.synced = true; this.snapshots++;
    const localHash = gsStateHash(parsed);
    if (localHash === m.hash) this.verified++; else { this.desyncs++; this.lastCheckOk = false; }
    if (localHash === m.hash) this.lastCheckOk = true;
    this._sendCheck();
    this.cb.onGame?.(game, { reason: m.reason || 'snapshot', resync: m.reason !== 'start', hashOk: localHash === m.hash });
    this.cb.onUpdate?.('synced');
  }

  _onDay(m) {
    if (!this.game) return;
    const before = this.game.state.dayCount;
    if (!Number.isInteger(m.days) || m.days < 0 || before + m.days !== m.dayCount) { this.desyncs++; this._requestResync(); return; }
    try { this.game.advanceRemoteDays(m.days); } catch (e) { this._requestResync(); return; }
    if (this.game.state.dayCount !== m.dayCount) { this.desyncs++; this._requestResync(); return; }
    this.receivedDays += m.days;
    if (typeof m.hash === 'string') {
      const local = gsStateHash(this.game.state);
      this.hashDay = m.dayCount; this.lastHash = local;
      if (local === m.hash) { this.verified++; this.lastCheckOk = true; } else { this.desyncs++; this.lastCheckOk = false; this._sendCheck(); }
    }
    this.cb.onDays?.(m.days);
    this.cb.onUpdate?.('day');
  }

  _onCommandApply(m) {
    if (!this.game) return;
    let res;
    try { res = this.game.dispatchCommand(m.seat, m.command); } catch (e) { res = { ok: false }; }
    if (!res || !res.ok) { this.applyErrors++; this._requestResync(); this.cb.onCommandApplied?.(m.command, m.result, m.seq, false, res?.reason || 'Command was rejected.'); return; }
    this.appliedCmds++;
    const mine = m.seat === this.localSeat;
    if (mine && this.pending.has(m.seq)) this.pending.delete(m.seq);
    this.cb.onCommandApplied?.(m.command, m.result, m.seq, mine, null);
    this.cb.onUpdate?.('command');
  }

  _onResult(m) {
    if (m.ok === false) {
      this.rejected++;
      if (this.pending.has(m.seq)) this.pending.delete(m.seq);
      this.cb.onCommandRejected?.(m.seq, m.reason || 'That action is not possible.');
    }
  }

  _onHostLeft() {
    if (this.ended) return;
    this.ended = true; this.endedReason = 'host_left';
    this.cb.onEnded?.('Host left the shared campaign. Save the game; the host must reload the save to continue.');
    this.cb.onUpdate?.('ended');
  }

  _sendCheck() {
    if (this.role !== 'client' || !this.game || !this.net?.connected) return;
    this.net.send({ t: 'gscheck', dayCount: this.game.state.dayCount, hash: gsStateHash(this.game.state) });
  }

  _requestResync() {
    if (this.role !== 'client' || !this.net?.connected) return;
    this.net.send({ t: 'gsresync' });
  }
}

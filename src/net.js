// Multiplayer transport layer. Works in two ways:
//  1) local: BroadcastChannel between tabs of the same browser (no server needed)
//  2) online: WebSocket relay served by tools/server.mjs (rooms with a room code)
// The host is authoritative: it runs the simulation, validates client commands and
// broadcasts sequenced snapshots with a state digest. Clients send commands and render snapshots.
import { t } from './i18n.js';
import { MP_MAX_PLAYERS, MP_MAX_MEMBERS, sanitizeText } from './mp_protocol.js';

const ID_RE = /^[a-z0-9_-]{4,32}$/;
const ROOM_RE = /^[a-z0-9_-]{1,24}$/;
function normRoom(room) { return String(room || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').replace(/^-+|-+$/g, '').slice(0, 24) || 'default'; }

export class Net {
  constructor(handlers = {}) {
    this.h = handlers; // onStatus(text, ok), onLobby(lobby), onStart(cfg, isHost, roster), onSnapshot(save, meta), onCmd(from, pid, action, seq), onChat(from, text), onClosed(), onPeerLeft(from), onError(code), onAck(from, msg), onDesync(from, msg)
    this.mode = null; this.chan = null; this.ws = null;
    this.room = ''; this.name = ''; this.isHost = false; this.spectator = false;
    this.lobby = null; this.connected = false; this.myPid = null; this.remotePid = null;
    this._cmdSeq = 0; this._snapSeq = 0; this._lastSnapSeq = -1; this._lastSnapTick = -1;
    this._started = false; this._pending = null; this._beacon = 0; this._pingTimer = null;
  }
  status(text, ok = true) { this.h.onStatus && this.h.onStatus(text, ok); }
  get id() {
    if (!this._id) this._id = (Math.random().toString(36).slice(2) + '00000000').slice(0, 8);
    return this._id;
  }

  // ---------------- local (same browser tabs) ----------------
  connectLocal(room, name) {
    this.disconnect();
    this.mode = 'local'; this.room = normRoom(room); this.name = sanitizeText(name || 'Player', 20);
    try { this.chan = new BroadcastChannel('ec_net_' + this.room); } catch (e) { this.status(t('This browser cannot open multiplayer channels.'), false); return; }
    this.chan.onmessage = (ev) => this._onMessage(ev.data, 'local');
    this.connected = true;
    this.status(t('Connected (local channel). Waiting in lobby room "{room}".', { room: this.room }), true);
  }

  // ---------------- online relay ----------------
  connectOnline(room, name, url) {
    this.disconnect();
    this.mode = 'ws'; this.room = normRoom(room); this.name = sanitizeText(name || 'Player', 20);
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const base = url || `${proto}://${location.host}`;
    const wsUrl = base.replace(/\/$/, '') + '/ws?room=' + encodeURIComponent(this.room) + '&name=' + encodeURIComponent(this.name);
    this.status(t('Connecting to {url} …', { url: base }), true);
    let ws;
    try { ws = new WebSocket(wsUrl); } catch (e) { this.status(t('Cannot open the connection.'), false); return; }
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.connected = true; this.status(t('Connected to room "{room}".', { room: this.room }), true);
      const pending = this._pending; this._pending = null;
      if (pending) { try { pending(); } catch (e) { console.error('multiplayer pending action', e); } }
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      this._onMessage(m, 'ws');
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.connected = false; this.ws = null;
      this.status(t('Connection closed.'), false);
      this.h.onClosed && this.h.onClosed();
    };
    ws.onerror = () => { if (this.ws === ws) this.status(t('Connection error. Check the address and try again.'), false); };
  }
  // Reopen the online socket for an ongoing match. Keeps the peer id, lobby, player id and
  // command sequence number; the relay answers with the current host so the client can
  // receive a fresh authoritative snapshot.
  reconnectOnline(url) {
    if (this.mode !== 'ws' || !this.room) return false;
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return false;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const base = url || `${proto}://${location.host}`;
    const wsUrl = base.replace(/\/$/, '') + '/ws?room=' + encodeURIComponent(this.room) + '&name=' + encodeURIComponent(this.name);
    this.status(t('Reconnecting…'), true);
    let ws;
    try { ws = new WebSocket(wsUrl); } catch (e) { this.status(t('Cannot open the connection.'), false); return false; }
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.connected = true;
      this.send({ t: 'rejoin', room: this.room, name: this.name });
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      this._onMessage(m, 'ws');
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.connected = false; this.ws = null;
      this.status(t('Connection closed.'), false);
      this.h.onClosed && this.h.onClosed();
    };
    ws.onerror = () => { if (this.ws === ws) this.status(t('Connection error. Check the address and try again.'), false); };
    return true;
  }
  disconnect() {
    this._pending = null;
    if (this.chan) { const c = this.chan; this.chan = null; c.onmessage = null; try { c.close(); } catch (e) { /* already closed */ } }
    if (this.ws) {
      const ws = this.ws; this.ws = null;
      ws.onopen = null; ws.onmessage = null; ws.onclose = null; ws.onerror = null;
      try { ws.close(); } catch (e) { /* already closed */ }
    }
    this.connected = false; this.isHost = false; this.lobby = null; this.myPid = null; this.spectator = false;
    this._started = false; this._lastSnapSeq = -1; this._lastSnapTick = -1; this._cmdSeq = 0; this._snapSeq = 0;
  }
  send(msg) {
    if (!msg || typeof msg !== 'object') return false;
    msg.from = this.id; msg.name = this.name;
    let text;
    try { text = JSON.stringify(msg); } catch (e) { return false; }
    if (this.chan) { try { this.chan.postMessage(msg); return true; } catch (e) { /* channel closed */ } }
    if (this.ws && this.ws.readyState === 1) { try { this.ws.send(text); return true; } catch (e) { /* socket closing */ } }
    return false;
  }

  // ---------------- lobby API ----------------
  _queueIfConnecting(fn) {
    if (this.mode === 'ws' && !this.connected) {
      if (this.ws && this.ws.readyState === 0) { this._pending = fn; return true; }
      return false;
    }
    return false;
  }
  createRoom(cfg, spectator = false) {
    const run = () => {
      this.isHost = true; this.spectator = !!spectator; this._started = false;
      this.lobby = {
        room: this.room, hostId: this.id, cfg: JSON.parse(JSON.stringify(cfg || {})),
        members: [{ id: this.id, name: this.name, inGame: !this.spectator, spectator: !!this.spectator }],
      };
      this.send({ t: 'lobby', lobby: this.lobby });
      this.h.onLobby && this.h.onLobby(this.lobby);
    };
    if (this._queueIfConnecting(run)) return;
    if (!this.connected) { this.status(t('Cannot open the connection.'), false); return; }
    run();
  }
  joinRoom(spectator = false) {
    const run = () => {
      if (this.isHost) return;
      this.spectator = !!spectator; this._started = false;
      this.send({ t: 'join', spectator: !!spectator, room: this.room, name: this.name });
    };
    if (this._queueIfConnecting(run)) return;
    if (!this.connected) { this.status(t('Cannot open the connection.'), false); return; }
    run();
  }
  updateLobbyCfg(cfg) {
    if (!this.isHost || !this.lobby) return;
    this.lobby.cfg = JSON.parse(JSON.stringify(cfg));
    this.send({ t: 'lobby', lobby: this.lobby });
    this.h.onLobby && this.h.onLobby(this.lobby);
  }
  startMatch(cfg, roster = null) {
    if (!this.isHost || !this.lobby) return false;
    this._started = true;
    this.send({ t: 'start', cfg, roster });
    this.h.onStart && this.h.onStart(cfg, true, roster);
    return true;
  }

  // ---------------- in-game API ----------------
  sendCommand(pid, action) {
    if (this.isHost || this.spectator || !this.connected) return false;
    this._cmdSeq++;
    return this.send({ t: 'cmd', pid, action, seq: this._cmdSeq });
  }
  sendSnapshot(save, meta = {}) {
    if (!this.isHost) return false;
    const seq = Number.isInteger(meta.seq) ? meta.seq : ++this._snapSeq;
    return this.send({ t: 'snap', save, seq, tick: Number.isInteger(meta.tick) ? meta.tick : (save?.tick | 0), hash: meta.hash });
  }
  sendAck(seq, hash, ok = true) { return this.send({ t: 'ack', seq, hash, ok }); }
  sendDesync(report) { const r = report || {}; return this.send({ t: 'desync', seq: r.seq ?? null, tick: r.tick ?? null, expected: r.expected || null, got: r.got || null, reason: r.reason || 'unknown' }); }
  sendChat(text) {
    const clean = sanitizeText(text, 200);
    if (!clean) return false;
    return this.send({ t: 'chat', text: clean });
  }

  _validLobby(l) {
    if (!l || typeof l !== 'object' || typeof l.hostId !== 'string' || !ID_RE.test(l.hostId)) return null;
    if (!Array.isArray(l.members) || l.members.length > MP_MAX_MEMBERS) return null;
    if (!l.cfg || typeof l.cfg !== 'object') return null;
    const members = [];
    const seen = new Set();
    for (const m of l.members) {
      if (!m || typeof m.id !== 'string' || !ID_RE.test(m.id) || seen.has(m.id)) return null;
      seen.add(m.id);
      members.push({ id: m.id, name: sanitizeText(m.name, 20), inGame: m.inGame !== false && !m.spectator, spectator: !!m.spectator, pid: Number.isInteger(m.pid) ? m.pid : null });
    }
    if (!seen.has(l.hostId)) return null;
    if (members.filter(m => m.inGame && !m.spectator).length > MP_MAX_PLAYERS) return null;
    return { ...l, members };
  }

  _onMessage(m, via) {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return;
    if (typeof m.from !== 'string' || !ID_RE.test(m.from) || m.from === this.id) return;
    switch (m.t) {
      case 'lobby': {
        if (this.isHost) return; // hosts never accept a lobby from another client
        const lobby = this._validLobby(m.lobby);
        if (!lobby || m.from !== lobby.hostId) return;
        if (String(lobby.room || '').toLowerCase() !== this.room) return;
        if (this.lobby && this.lobby.hostId && lobby.hostId !== this.lobby.hostId) return;
        if (this._started) return; // ignore late lobby updates after the match started
        this.lobby = lobby;
        const me = lobby.members.find(x => x.id === this.id);
        this.myPid = me ? (me.pid != null ? me.pid : null) : null;
        this.h.onLobby && this.h.onLobby(this.lobby);
        break;
      }
      case 'join': {
        if (!this.isHost || !this.lobby) return;
        if (this.lobby.members.some(x => x.id === m.from)) return;
        const spectator = !!m.spectator;
        const inGameCount = this.lobby.members.filter(x => x.inGame && !x.spectator).length;
        if ((!spectator && inGameCount >= MP_MAX_PLAYERS) || this.lobby.members.length >= MP_MAX_MEMBERS) {
          this.send({ t: 'reject', to: m.from, code: 'lobby_full' });
          return;
        }
        this.lobby.members.push({ id: m.from, name: sanitizeText(m.name || 'Guest', 20), inGame: !spectator, spectator, pid: null });
        this.send({ t: 'lobby', lobby: this.lobby });
        this.h.onLobby && this.h.onLobby(this.lobby);
        break;
      }
      case 'leave': {
        if (this.isHost && this.lobby) {
          const before = this.lobby.members.length;
          this.lobby.members = this.lobby.members.filter(x => x.id !== m.from);
          if (this.lobby.members.length !== before) {
            this.send({ t: 'lobby', lobby: this.lobby });
            this.h.onLobby && this.h.onLobby(this.lobby);
          }
        }
        this.h.onPeerLeft && this.h.onPeerLeft(m.from);
        break;
      }
      case 'start': {
        if (this.isHost) return;
        if (!this.lobby || m.from !== this.lobby.hostId) return;
        if (this._started) return; // duplicate start message
        if (!m.cfg || typeof m.cfg !== 'object' || !Array.isArray(m.roster)) return;
        this._started = true;
        this.h.onStart && this.h.onStart(m.cfg, false, m.roster);
        break;
      }
      case 'cmd': {
        if (!this.isHost) return;
        this.h.onCmd && this.h.onCmd(m.from, m.pid, m.action, m.seq);
        break;
      }
      case 'snap': {
        if (this.isHost || !this._started) return;
        if (!this.lobby || m.from !== this.lobby.hostId) return;
        if (!m.save || typeof m.save !== 'object' || !Number.isInteger(m.seq) || typeof m.hash !== 'string') return;
        const tick = Number.isInteger(m.tick) ? m.tick : (m.save.tick | 0);
        // Ignore duplicated or out-of-order snapshots before they reach the game state.
        if (m.seq <= this._lastSnapSeq || tick < this._lastSnapTick) return;
        this._lastSnapSeq = m.seq; this._lastSnapTick = tick;
        this.h.onSnapshot && this.h.onSnapshot(m.save, { seq: m.seq, tick, hash: m.hash, from: m.from });
        break;
      }
      case 'ack': {
        if (!this.isHost) return;
        this.h.onAck && this.h.onAck(m.from, { seq: m.seq, hash: m.hash, ok: m.ok !== false });
        break;
      }
      case 'desync': {
        if (!this.isHost) return;
        this.h.onDesync && this.h.onDesync(m.from, { seq: m.seq, tick: m.tick, expected: m.expected, got: m.got, reason: m.reason });
        break;
      }
      case 'reject': {
        if (m.to && m.to !== this.id) return;
        this.h.onError && this.h.onError(typeof m.code === 'string' ? m.code : 'rejected');
        break;
      }
      case 'error': {
        this.h.onError && this.h.onError(typeof m.code === 'string' ? m.code : 'error');
        break;
      }
      case 'chat': {
        if (typeof m.text !== 'string' || !m.text.trim()) return;
        const clean = sanitizeText(m.text, 200);
        this.h.onChat && this.h.onChat(sanitizeText(m.name || 'Guest', 20), clean);
        break;
      }
      case 'rejoined': {
        // The relay accepted a rejoin after a dropped connection. Accept the next snapshot as fresh.
        if (this.mode !== 'ws') return;
        this._lastSnapSeq = -1; this._lastSnapTick = -1;
        this.isHost = false;
        if (this.lobby && typeof m.hostId === 'string' && ID_RE.test(m.hostId)) {
          this.lobby = { ...this.lobby, hostId: m.hostId };
          this.h.onLobby && this.h.onLobby(this.lobby);
        }
        this.h.onRejoined && this.h.onRejoined(this.lobby ? this.lobby.hostId : null);
        break;
      }
      case 'host': {
        // Host migration: the relay elected a new host among the remaining peers.
        if (this.mode !== 'ws' || m.from !== 'server') return;
        if (typeof m.hostId !== 'string' || !ID_RE.test(m.hostId)) return;
        const isSelf = m.hostId === this.id && this._started;
        if (this.lobby) {
          this.lobby = { ...this.lobby, hostId: m.hostId };
          this.h.onLobby && this.h.onLobby(this.lobby);
        }
        this.isHost = isSelf;
        this._lastSnapSeq = -1; this._lastSnapTick = -1;
        this.h.onHostChanged && this.h.onHostChanged(m.hostId, isSelf, typeof m.previous === 'string' ? m.previous : null);
        break;
      }
      case 'rejoin': {
        // A dropped player rejoined the running match. The host answers with a fresh snapshot.
        if (this.mode !== 'ws') return;
        this.h.onPeerRejoined && this.h.onPeerRejoined(m.from, sanitizeText(m.name || 'Guest', 20));
        break;
      }
      case 'ping': break;
    }
  }
  // periodic lobby beacon so late joiners can discover the room (local tabs only; the relay sends every message)
  tick() {
    if (this.mode === 'local' && this.isHost && this.lobby && this.connected && !this._started) {
      this._beacon = (this._beacon || 0) + 1;
      if (this._beacon % 120 === 0) this.send({ t: 'lobby', lobby: this.lobby });
    }
  }
  close() {
    if (this.connected) this.send({ t: 'leave' });
    this.disconnect();
  }
}
export { ROOM_RE };

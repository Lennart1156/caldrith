// Multiplayer transport layer. Works in two ways:
//  1) local: BroadcastChannel between tabs of the same browser (no server needed)
//  2) online: WebSocket relay served by tools/server.mjs (rooms with a room code)
// The host is authoritative: it runs the simulation, applies commands from clients and
// broadcasts serialized snapshots. Clients send commands and render snapshots.
import { t } from './i18n.js';

export class Net {
  constructor(handlers = {}) {
    this.h = handlers; // onStatus(text, ok), onLobby(lobby), onStart(cfg, myPid, state), onSnapshot(save), onCmd(pid, action), onChat(from, text), onClosed()
    this.mode = null; this.chan = null; this.ws = null;
    this.room = ''; this.name = ''; this.isHost = false; this.spectator = false;
    this.lobby = null; this.connected = false; this.myPid = null; this.remotePid = null;
  }
  status(text, ok = true) { this.h.onStatus && this.h.onStatus(text, ok); }

  // ---------------- local (same browser tabs) ----------------
  connectLocal(room, name) {
    this.disconnect();
    this.mode = 'local'; this.room = (room || 'default').toLowerCase(); this.name = name || 'Player';
    try { this.chan = new BroadcastChannel('ec_net_' + this.room); } catch (e) { this.status(t('This browser cannot open multiplayer channels.'), false); return; }
    this.chan.onmessage = (ev) => this._onMessage(ev.data, 'local');
    this.connected = true;
    this.status(t('Connected (local channel). Waiting in lobby room "{room}".', { room: this.room }), true);
  }

  // ---------------- online relay ----------------
  connectOnline(room, name, url) {
    this.disconnect();
    this.mode = 'ws'; this.room = (room || 'default').toLowerCase(); this.name = name || 'Player';
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const base = url || `${proto}://${location.host}`;
    const wsUrl = base.replace(/\/$/, '') + '/ws?room=' + encodeURIComponent(this.room) + '&name=' + encodeURIComponent(this.name);
    this.status(t('Connecting to {url} …', { url: base }), true);
    try { this.ws = new WebSocket(wsUrl); } catch (e) { this.status(t('Cannot open the connection.'), false); return; }
    this.ws.onopen = () => { this.connected = true; this.status(t('Connected to room "{room}".', { room: this.room }), true); };
    this.ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } this._onMessage(m, 'ws'); };
    this.ws.onclose = () => { this.connected = false; this.status(t('Connection closed.'), false); this.h.onClosed && this.h.onClosed(); };
    this.ws.onerror = () => this.status(t('Connection error. Check the address and try again.'), false);
  }
  disconnect() {
    if (this.chan) { try { this.chan.close(); } catch (e) { /* ignore */ } this.chan = null; }
    if (this.ws) { try { this.ws.close(); } catch (e) { /* ignore */ } this.ws = null; }
    this.connected = false; this.isHost = false; this.lobby = null; this.myPid = null; this.spectator = false;
  }
  send(msg) {
    msg.from = this.id; msg.name = this.name;
    if (this.chan) { try { this.chan.postMessage(msg); } catch (e) { /* ignore */ } }
    if (this.ws && this.ws.readyState === 1) { try { this.ws.send(JSON.stringify(msg)); } catch (e) { /* ignore */ } }
  }
  get id() { return this._id || (this._id = Math.random().toString(36).slice(2, 10)); }

  // ---------------- lobby API ----------------
  createRoom(cfg, spectator = false) {
    this.isHost = true; this.spectator = !!spectator;
    this.lobby = { room: this.room, hostId: this.id, cfg: JSON.parse(JSON.stringify(cfg)), members: [{ id: this.id, name: this.name, inGame: !this.spectator, spectator: !!this.spectator }] };
    this.send({ t: 'lobby', lobby: this.lobby });
    this.h.onLobby && this.h.onLobby(this.lobby);
  }
  joinRoom(spectator = false) {
    this.isHost = false; this.spectator = !!spectator;
    this.send({ t: 'join', spectator: !!spectator, room: this.room, name: this.name });
  }
  updateLobbyCfg(cfg) {
    if (!this.isHost || !this.lobby) return;
    this.lobby.cfg = JSON.parse(JSON.stringify(cfg));
    this.send({ t: 'lobby', lobby: this.lobby });
    this.h.onLobby && this.h.onLobby(this.lobby);
  }
  startMatch() {
    if (!this.isHost || !this.lobby) return;
    this.send({ t: 'start', cfg: this.lobby.cfg });
    this.h.onStart && this.h.onStart(this.lobby.cfg, true);
  }

  // ---------------- in-game API ----------------
  sendCommand(pid, action) {
    if (this.isHost) return;
    this.send({ t: 'cmd', pid, action });
  }
  sendSnapshot(save) {
    if (!this.isHost) return;
    this.send({ t: 'snap', save });
  }
  sendChat(text) { this.send({ t: 'chat', text }); }

  _onMessage(m, via) {
    if (!m || typeof m !== 'object') return;
    if (m.from === this.id) return;
    switch (m.t) {
      case 'lobby': {
        if (this.isHost) {
          // a peer announced a lobby: if we are in the room and not the host, adopt its lobby; host asks to join
          if (m.lobby.hostId !== this.id) this.send({ t: 'join', spectator: this.spectator, room: this.room, name: this.name });
          return;
        }
        if (this.lobby && this.lobby.hostId && m.lobby.hostId !== this.lobby.hostId) return;
        this.lobby = m.lobby;
        this.myPid = m.lobby.members.find(x => x.id === this.id)?.pid ?? null;
        this.h.onLobby && this.h.onLobby(this.lobby);
        break;
      }
      case 'join': {
        if (!this.isHost || !this.lobby) {
          if (via === 'local' && this.connected && !this.isHost && this.lobby) { /* handled by lobby rebroadcast */ }
          return;
        }
        if (this.lobby.members.some(x => x.id === m.from)) return;
        this.lobby.members.push({ id: m.from, name: m.name || 'Guest', inGame: !m.spectator, spectator: !!m.spectator, pid: null });
        this.send({ t: 'lobby', lobby: this.lobby });
        this.h.onLobby && this.h.onLobby(this.lobby);
        break;
      }
      case 'leave': {
        if (this.isHost && this.lobby) {
          this.lobby.members = this.lobby.members.filter(x => x.id !== m.from);
          this.send({ t: 'lobby', lobby: this.lobby });
          this.h.onLobby && this.h.onLobby(this.lobby);
        }
        this.h.onPeerLeft && this.h.onPeerLeft(m.from);
        break;
      }
      case 'start': {
        if (this.isHost) return;
        this.h.onStart && this.h.onStart(m.cfg, false);
        break;
      }
      case 'cmd': {
        if (!this.isHost) return;
        this.h.onCmd && this.h.onCmd(m.from, m.pid, m.action);
        break;
      }
      case 'snap': {
        if (this.isHost) return;
        this.h.onSnapshot && this.h.onSnapshot(m.save);
        break;
      }
      case 'chat': {
        this.h.onChat && this.h.onChat(m.name || 'Guest', String(m.text || '').slice(0, 200));
        break;
      }
      case 'ping': break;
    }
  }
  // periodic lobby beacon so late joiners can discover the room
  tick() {
    if (this.mode === 'local' && this.isHost && this.lobby && this.connected) {
      this._beacon = (this._beacon || 0) + 1;
      if (this._beacon % 120 === 0) this.send({ t: 'lobby', lobby: this.lobby });
    }
  }
  close() {
    if (this.connected) this.send({ t: 'leave' });
    this.disconnect();
  }
}

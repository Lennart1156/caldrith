// WebSocket transport for Grand Strategy shared campaigns.
// The relay in tools/server.mjs binds each connection to one peer id, routes client
// commands to the host and relays host-authoritative day batches, results and snapshots.
import { sanitizeText } from './mp_protocol.js';

const PEER_RE = /^[a-z0-9_-]{4,32}$/;

export function normalizeRoomCode(raw) {
  return String(raw ?? '').toLowerCase().replace(/[^a-z0-9_-]/g, '').replace(/^-+|-+$/g, '').slice(0, 24);
}

export function makePeerId() {
  const part = () => Math.random().toString(36).slice(2, 8).padEnd(6, '0');
  return 'gs-' + part() + part();
}

export class GSNet {
  constructor(handlers = {}) {
    this.h = handlers;
    this.id = (handlers.id && PEER_RE.test(handlers.id)) ? handlers.id : makePeerId();
    this.name = sanitizeText(handlers.name || 'Player', 20) || 'Player';
    this.baseUrl = handlers.url || null;
    this.ws = null;
    this.room = '';
    this.connected = false;
    this.connecting = false;
    this.closedByUs = false;
  }

  base() {
    if (this.baseUrl) return String(this.baseUrl).replace(/\/$/, '');
    const proto = (globalThis.location && globalThis.location.protocol === 'https:') ? 'wss' : 'ws';
    const host = globalThis.location?.host || 'localhost:3000';
    return `${proto}://${host}`;
  }

  connect(room, name) {
    this.room = normalizeRoomCode(room);
    if (name) this.name = sanitizeText(name, 20) || this.name;
    if (!this.room) { this.h.onError && this.h.onError('Choose a room code.'); return false; }
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return false;
    this.closedByUs = false;
    const url = `${this.base()}/ws?room=${encodeURIComponent(this.room)}&name=${encodeURIComponent(this.name)}`;
    let ws;
    try { ws = new WebSocket(url); } catch (e) { this.h.onError && this.h.onError('Cannot open the connection.'); return false; }
    this.ws = ws; this.connecting = true;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.connected = true; this.connecting = false;
      this.h.onOpen && this.h.onOpen();
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let m; try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data)); } catch (e) { return; }
      if (m && typeof m === 'object') this.h.onMessage && this.h.onMessage(m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.connected = false; this.connecting = false; this.ws = null;
      if (!this.closedByUs && this.h.onClose) this.h.onClose();
    };
    ws.onerror = () => {
      if (this.ws === ws) this.h.onError && this.h.onError('Unable to reach the game server. Shared campaigns need the local Caldrith server (node tools/server.mjs).');
    };
    return true;
  }

  send(msg) {
    if (!msg || typeof msg !== 'object' || !this.ws || this.ws.readyState !== 1) return false;
    const out = { ...msg, from: this.id, name: this.name };
    let text; try { text = JSON.stringify(out); } catch (e) { return false; }
    try { this.ws.send(text); return true; } catch (e) { return false; }
  }

  close(intentional = true) {
    this.closedByUs = intentional;
    if (this.ws) {
      const ws = this.ws; this.ws = null; this.connected = false; this.connecting = false;
      ws.onopen = null; ws.onmessage = null; ws.onclose = null; ws.onerror = null;
      try { ws.close(); } catch (e) { /* already closed */ }
    }
  }

  reconnect() {
    this.ws = null; this.closedByUs = false;
    return this.connect(this.room, this.name);
  }

  destroy() { this.h = {}; this.close(true); }
}

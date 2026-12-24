// Caldrith game server: static file host + WebSocket relay for online multiplayer rooms.
// Start with:  node tools/server.mjs [port]
// No external dependencies. Uses only Node built-in modules.
// The relay binds each connection to one client id, checks which connection may send
// lobby/start/snapshot messages (host only), commands (joined clients only) and routes
// private rejections. Game rules are still enforced by the authoritative host.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.argv[2] || process.env.PORT || 3000);
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.woff2': 'font/woff2',
};

// ---------------------------------------------------------------- static files
function createServer() {
  return http.createServer((req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      let rel = decodeURIComponent(url.pathname);
      if (rel === '/' || rel === '') rel = '/index.html';
      const file = path.normalize(path.join(ROOT, rel));
      if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end('Forbidden'); return; }
      fs.stat(file, (err, st) => {
        if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
        fs.createReadStream(file).pipe(res);
      });
    } catch (e) { res.writeHead(500); res.end('Server error'); }
  });
}

// ---------------------------------------------------------------- WebSocket relay
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const ID_RE = /^[a-z0-9_-]{4,32}$/;
const ROOM_RE = /[^a-z0-9_-]/g;
const MAX_FRAME = 24 * 1024 * 1024; // Grand Strategy snapshots carry the full campaign state.
const MAX_ROOM_CLIENTS = 12;
const MAX_PLAYERS = 8;

function createRelay() {
  const rooms = new Map(); // room name -> { clients:Set, hostId:null|string, hostSpectator:false, started:false }
  const getRoom = (name) => {
    if (!rooms.has(name)) rooms.set(name, { name, clients: new Set(), hostId: null, hostSpectator: false, started: false, gs: false, roster: [], gsMembers: new Map() });
    return rooms.get(name);
  };
  const hostClientOf = (room) => [...room.clients].find(c => c.id === room.hostId && c.joined) || null;
  const frameRaw = (opcode, payload) => {
    const len = payload.length;
    let head;
    if (len < 126) { head = Buffer.alloc(2); head[1] = len; }
    else if (len < 65536) { head = Buffer.alloc(4); head[1] = 126; head.writeUInt16BE(len, 2); }
    else { head = Buffer.alloc(10); head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
    head[0] = 0x80 | (opcode & 0x0f);
    return Buffer.concat([head, payload]);
  };
  const frameEncode = (str) => frameRaw(0x1, Buffer.from(str, 'utf8'));
  const writeRaw = (sock, buf) => { if (sock.destroyed || !sock.writable) return false; try { sock.write(buf); return true; } catch (e) { return false; } };
  const sendJson = (client, obj) => { const data = JSON.stringify(obj); if (typeof data === 'string' && data.length <= MAX_FRAME) writeRaw(client.sock, frameEncode(data)); };
  const broadcast = (room, msg, exceptClient) => {
    let data; try { data = JSON.stringify(msg); } catch (e) { return; }
    if (data.length > MAX_FRAME) return;
    const frame = frameEncode(data);
    for (const c of room.clients) if (c !== exceptClient) writeRaw(c.sock, frame);
  };
  const sendError = (client, code) => sendJson(client, { t: 'error', from: 'server', code: String(code || 'error').slice(0, 40) });

  // Deterministic host election during a running match: the first connected player in the
  // original roster order (pid order) becomes host; spectators are only chosen as a fallback.
  function electHost(room, excludeId) {
    const roster = Array.isArray(room.roster) ? room.roster : [];
    const live = [...room.clients].filter(c => c.id && c.id !== excludeId);
    const byId = new Map(live.map(c => [c.id, c]));
    for (const pass of [0, 1]) {
      for (const entry of roster) {
        if (!entry || entry.id === excludeId) continue;
        const isPlayer = entry.inGame !== false && !entry.spectator;
        if ((pass === 0) !== isPlayer) continue;
        const c = byId.get(entry.id);
        if (c) return c;
      }
    }
    return live.find(c => c.id) || null;
  }

  function leaveRoom(client) {
    if (client.left) return;
    const wasJoined = !!client.joined;
    client.left = true; client.joined = false;
    const room = rooms.get(client.room); if (!room) return;
    room.clients.delete(client);
    if (!room.clients.size) { rooms.delete(client.room); return; }
    if (room.gs) {
      // Grand Strategy rooms: no automatic host migration. A leaving host ends the shared session.
      if (room.gsMembers) room.gsMembers.delete(client.id);
      if (room.hostId === client.id) {
        room.hostId = null; room.started = false;
        broadcast(room, { t: 'gshostleft', from: 'server' });
      } else if (wasJoined) {
        broadcast(room, { t: 'gsleave', from: client.id, name: client.name }, client);
      }
      return;
    }
    if (!client.leaveSent && client.id) broadcast(room, { t: 'leave', from: client.id, name: client.name }, client);
    if (room.hostId === client.id) {
      if (room.started) {
        // Host migration: promote the next connected roster member and tell every remaining peer.
        const next = electHost(room, client.id);
        if (next) {
          room.hostId = next.id; next.joined = true;
          broadcast(room, { t: 'host', from: 'server', hostId: next.id, previous: client.id });
        } else { room.hostId = null; room.started = false; }
      } else {
        room.started = false;
      }
    }
  }

  function handleMessage(client, text) {
    if (typeof text !== 'string' || text.length > MAX_FRAME) return;
    let m; try { m = JSON.parse(text); } catch (e) { return; }
    if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.t !== 'string') return;
    const room = rooms.get(client.room); if (!room) return;
    if (!client.id) {
      // Bind the connection to the first id it claims. The relay then overwrites "from" on
      // every relayed message, so one client cannot impersonate another.
      if (typeof m.from !== 'string' || !ID_RE.test(m.from)) { sendError(client, 'bad_identity'); return; }
      for (const c of room.clients) if (c !== client && c.id === m.from) { sendError(client, 'duplicate_identity'); try { client.sock.end(); } catch (e) { /* closed */ } return; }
      client.id = m.from;
    }
    m.from = client.id;
    if (m.t === 'join' || m.t === 'chat' || m.t === 'rejoin') m.name = client.name; else delete m.name;
    if (m.t === 'ping') { sendJson(client, { t: 'ping', from: 'server' }); return; }
    switch (m.t) {
      case 'lobby': {
        if (!m.lobby || typeof m.lobby !== 'object' || !Array.isArray(m.lobby.members) || m.lobby.members.length > MAX_ROOM_CLIENTS) { sendError(client, 'bad_lobby'); return; }
        if (m.lobby.hostId !== client.id) { sendError(client, 'not_host'); return; }
        if (room.hostId && room.hostId !== client.id) { sendError(client, 'host_exists'); return; }
        if (m.lobby.room !== room.name) m.lobby.room = room.name;
        const hostMember = m.lobby.members.find(x => x && x.id === client.id);
        room.hostSpectator = !!(hostMember && hostMember.spectator);
        if (!room.started) { room.hostId = client.id; }
        broadcast(room, m, client);
        return;
      }
      case 'join': {
        if (client.id === room.hostId) return;
        if (!room.hostId) { sendError(client, 'no_host'); return; }
        if (client.joined) return; // duplicate join
        m.name = client.name;
        const spectator = !!m.spectator;
        if (!spectator) {
          let players = room.hostSpectator ? 0 : 1;
          for (const c of room.clients) if (c !== client && c.joined && !c.spectator) players++;
          if (players >= MAX_PLAYERS) { sendError(client, 'lobby_full'); return; }
        }
        const members = room.clients.size;
        if (members > MAX_ROOM_CLIENTS) { sendError(client, 'lobby_full'); return; }
        if (room.started) { sendError(client, 'match_started'); return; }
        client.joined = true; client.leaveSent = false; client.spectator = spectator; m.spectator = spectator; m.room = room.name;
        broadcast(room, m, client);
        return;
      }
      case 'start': {
        if (client.id !== room.hostId) { sendError(client, 'not_host'); return; }
        if (!m.cfg || typeof m.cfg !== 'object' || !Array.isArray(m.roster) || m.roster.length > MAX_ROOM_CLIENTS) { sendError(client, 'bad_start'); return; }
        room.started = true;
        // Remember the match roster so a dropped player can rejoin and a new host can be elected.
        room.roster = m.roster.filter(r => r && typeof r.id === 'string' && ID_RE.test(r.id)).map(r => ({
          id: r.id, name: String(r.name || 'Guest').slice(0, 24), pid: Number.isInteger(r.pid) ? r.pid : -1,
          spectator: !!r.spectator, inGame: r.inGame !== false && !r.spectator,
        }));
        broadcast(room, m, client);
        return;
      }
      case 'rejoin': {
        // A player whose connection dropped rejoins the running match with the same peer id.
        if (client.joined) return;
        if (!room.started) { sendError(client, 'not_in_match'); return; }
        const entry = (room.roster || []).find(r => r.id === client.id);
        if (!entry) { sendError(client, 'not_member'); return; }
        if (client.id === room.hostId) { sendError(client, 'is_host'); return; }
        client.joined = true; client.leaveSent = false; client.spectator = !!entry.spectator;
        sendJson(client, { t: 'rejoined', from: 'server', hostId: room.hostId, started: true });
        broadcast(room, { t: 'rejoin', from: client.id, name: client.name }, client);
        return;
      }
      case 'snap': {
        if (client.id !== room.hostId) { sendError(client, 'not_host'); return; }
        if (!m.save || typeof m.save !== 'object' || !Number.isInteger(m.seq) || typeof m.hash !== 'string') { sendError(client, 'bad_snapshot'); return; }
        broadcast(room, m, client);
        return;
      }
      case 'cmd': {
        if (!room.started || !client.joined || client.id === room.hostId) { sendError(client, 'not_in_match'); return; }
        if (!m.action || typeof m.action !== 'object' || !Number.isInteger(m.seq)) { sendError(client, 'bad_command'); return; }
        broadcast(room, m, client);
        return;
      }
      case 'ack':
      case 'desync': {
        if (!room.started || !client.joined) return;
        broadcast(room, m, client);
        return;
      }
      case 'chat': {
        if (client.id !== room.hostId && !client.joined) { sendError(client, 'not_in_room'); return; }
        if (typeof m.text !== 'string' || !m.text.trim()) return;
        m.text = m.text.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200);
        if (!m.text) return;
        broadcast(room, m, client);
        return;
      }
      case 'leave': {
        if (client.leaveSent) return;
        client.leaveSent = true; client.joined = false;
        broadcast(room, { t: 'leave', from: client.id, name: client.name }, client);
        return;
      }
      case 'reject': {
        if (client.id !== room.hostId) { sendError(client, 'not_host'); return; }
        const target = typeof m.to === 'string' ? m.to : '';
        for (const c of room.clients) if (c !== client && c.id === target) { sendJson(c, { t: 'reject', from: client.id, code: String(m.code || 'rejected').slice(0, 40) }); break; }
        return;
      }
      // ------------------------------------------------------------ Grand Strategy shared campaign relay
      case 'gscreate': {
        if (room.hostId && room.hostId !== client.id) { sendError(client, 'host_exists'); return; }
        if (room.started) { sendError(client, 'room_started'); return; }
        room.gs = true; room.started = false; room.hostId = client.id; room.hostSpectator = false; room.roster = [];
        room.gsMembers = new Map([[client.id, { name: client.name, observer: false }]]);
        client.joined = true; client.leaveSent = false;
        sendJson(client, { t: 'gscreated', from: 'server', room: room.name, hostId: client.id });
        return;
      }
      case 'gsjoin': {
        if (!room.gs || !room.hostId) { sendError(client, 'no_host'); return; }
        if (room.started) { sendError(client, 'match_started'); return; }
        if (client.id === room.hostId) { sendError(client, 'is_host'); return; }
        if (client.joined || (room.gsMembers && room.gsMembers.has(client.id))) { sendError(client, 'already_joined'); return; }
        if (room.clients.size > MAX_ROOM_CLIENTS) { sendError(client, 'lobby_full'); return; }
        const observer = !!m.observer;
        client.joined = true; client.leaveSent = false; client.spectator = observer;
        if (!room.gsMembers) room.gsMembers = new Map();
        room.gsMembers.set(client.id, { name: client.name, observer });
        sendJson(client, { t: 'gsjoined', from: 'server', room: room.name, hostId: room.hostId });
        const host = hostClientOf(room);
        if (host) sendJson(host, { t: 'gsjoin', from: client.id, name: client.name, observer });
        return;
      }
      case 'gslobby': {
        if (!room.gs || client.id !== room.hostId) { sendError(client, 'not_host'); return; }
        if (!m.lobby || typeof m.lobby !== 'object' || !Array.isArray(m.lobby.members) || m.lobby.members.length > MAX_ROOM_CLIENTS) { sendError(client, 'bad_lobby'); return; }
        broadcast(room, m, client);
        return;
      }
      case 'gsstart': {
        if (!room.gs || client.id !== room.hostId) { sendError(client, 'not_host'); return; }
        if (!Array.isArray(m.roster) || m.roster.length > MAX_ROOM_CLIENTS) { sendError(client, 'bad_start'); return; }
        room.started = true;
        room.roster = m.roster.filter(r => r && typeof r.id === 'string' && ID_RE.test(r.id)).map(r => ({
          id: r.id, name: String(r.name || 'Guest').slice(0, 24), seat: typeof r.seat === 'string' ? r.seat.slice(0, 24) : null, observer: !!r.observer,
        }));
        broadcast(room, m, client);
        return;
      }
      case 'gssnap': {
        if (!room.gs || client.id !== room.hostId) { sendError(client, 'not_host'); return; }
        if (typeof m.save !== 'string' || m.save.length > MAX_FRAME || !Number.isInteger(m.dayCount) || typeof m.hash !== 'string' || m.hash.length > 128) { sendError(client, 'bad_snapshot'); return; }
        if (m.to != null) {
          const target = [...room.clients].find(c => c.id === m.to && c.joined && c.id !== room.hostId);
          if (!target) { sendError(client, 'no_target'); return; }
          sendJson(target, m);
        } else broadcast(room, m, client);
        return;
      }
      case 'gsday': {
        if (!room.gs || client.id !== room.hostId) { sendError(client, 'not_host'); return; }
        if (!Number.isInteger(m.days) || m.days < 0 || m.days > 60 || !Number.isInteger(m.dayCount)) { sendError(client, 'bad_day'); return; }
        if (m.hash != null && (typeof m.hash !== 'string' || m.hash.length > 128)) { sendError(client, 'bad_day'); return; }
        broadcast(room, m, client);
        return;
      }
      case 'gscmd': {
        if (!room.gs || !room.started || !client.joined) { sendError(client, 'not_in_match'); return; }
        if (client.id === room.hostId) { sendError(client, 'is_host'); return; }
        if (!m.command || typeof m.command !== 'object' || Array.isArray(m.command) || typeof m.command.type !== 'string' || !Number.isInteger(m.seq)) { sendError(client, 'bad_command'); return; }
        const host = hostClientOf(room);
        if (!host) { sendError(client, 'no_host'); return; }
        sendJson(host, m);
        return;
      }
      case 'gspick': {
        if (!room.gs || room.started || !client.joined) { sendError(client, 'not_in_lobby'); return; }
        if (client.id === room.hostId) { sendError(client, 'is_host'); return; }
        if (typeof m.countryId !== 'string' || !ID_RE.test(m.countryId) || !Number.isInteger(m.seq)) { sendError(client, 'bad_pick'); return; }
        const host = hostClientOf(room);
        if (!host) { sendError(client, 'no_host'); return; }
        sendJson(host, m);
        return;
      }
      case 'gscmdapply': {
        if (!room.gs || client.id !== room.hostId) { sendError(client, 'not_host'); return; }
        if (!m.command || typeof m.command !== 'object' || typeof m.seat !== 'string' || !Number.isInteger(m.seq)) { sendError(client, 'bad_command'); return; }
        broadcast(room, m, client);
        return;
      }
      case 'gsres': {
        if (!room.gs || client.id !== room.hostId) { sendError(client, 'not_host'); return; }
        if (typeof m.to !== 'string' || !Number.isInteger(m.seq)) { sendError(client, 'bad_result'); return; }
        const target = [...room.clients].find(c => c.id === m.to && c.joined && c.id !== room.hostId);
        if (target) sendJson(target, m);
        return;
      }
      case 'gscheck': {
        if (!room.gs || !room.started || !client.joined) { sendError(client, 'not_in_match'); return; }
        if (!Number.isInteger(m.dayCount) || typeof m.hash !== 'string' || m.hash.length > 128) { sendError(client, 'bad_check'); return; }
        const host = hostClientOf(room);
        if (host) sendJson(host, m);
        return;
      }
      case 'gsresync': {
        if (!room.gs || !room.started || !client.joined) { sendError(client, 'not_in_match'); return; }
        const host = hostClientOf(room);
        if (host) sendJson(host, { t: 'gsresync', from: client.id });
        return;
      }
      case 'gsrejoin': {
        if (!room.gs) { sendError(client, 'not_in_room'); return; }
        if (!room.started) { sendError(client, 'not_in_match'); return; }
        const entry = (room.roster || []).find(r => r.id === client.id);
        if (!entry) { sendError(client, 'not_member'); return; }
        if (client.id === room.hostId) { sendError(client, 'is_host'); return; }
        client.joined = true; client.leaveSent = false; client.spectator = !!entry.observer;
        sendJson(client, { t: 'gsrejoined', from: 'server', room: room.name, hostId: room.hostId });
        const host = hostClientOf(room);
        if (host) sendJson(host, { t: 'gsrejoin', from: client.id, name: client.name });
        return;
      }
      case 'gsleave': {
        if (!room.gs) { sendError(client, 'not_in_room'); return; }
        client.leaveSent = true; client.joined = false;
        if (room.gsMembers) room.gsMembers.delete(client.id);
        broadcast(room, { t: 'gsleave', from: client.id, name: client.name }, client);
        if (client.id === room.hostId) {
          room.hostId = null; room.started = false;
          broadcast(room, { t: 'gshostleft', from: 'server' });
        }
        return;
      }
      case 'gschat': {
        if (!room.gs || (client.id !== room.hostId && !client.joined)) { sendError(client, 'not_in_room'); return; }
        if (typeof m.text !== 'string' || !m.text.trim()) return;
        m.text = m.text.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200);
        if (!m.text) return;
        broadcast(room, { t: 'gschat', from: client.id, name: client.name, text: m.text }, client);
        return;
      }
      default:
        // Unknown or client-forged server messages are never relayed.
        return;
    }
  }

  function parseFrames(client) {
    let buf = client.buf; let pos = 0;
    while (buf.length - pos >= 2) {
      const b0 = buf[pos], b1 = buf[pos + 1];
      const fin = (b0 & 0x80) !== 0, opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0; let len = b1 & 0x7f; let off = pos + 2;
      if (len === 126) { if (buf.length < off + 2) break; len = buf.readUInt16BE(off); off += 2; }
      else if (len === 127) {
        if (buf.length < off + 8) break;
        const big = buf.readBigUInt64BE(off); off += 8;
        if (big > BigInt(MAX_FRAME)) { try { client.sock.destroy(); } catch (e) { /* closed */ } return; }
        len = Number(big);
      }
      if (len > MAX_FRAME) { try { client.sock.destroy(); } catch (e) { /* closed */ } return; }
      let mask = null;
      if (masked) { if (buf.length < off + 4) break; mask = buf.subarray(off, off + 4); off += 4; }
      if (buf.length < off + len) break;
      const payload = Buffer.from(buf.subarray(off, off + len));
      if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      pos = off + len;
      if (opcode === 8) { // close
        try { writeRaw(client.sock, frameRaw(0x8, Buffer.alloc(0))); client.sock.end(); } catch (e) { /* closed */ }
        client.buf = Buffer.alloc(0); return;
      }
      if (opcode === 9) { if (fin) writeRaw(client.sock, frameRaw(0xA, payload)); continue; }
      if (opcode === 10) continue;
      if (opcode === 1) {
        if (fin) handleMessage(client, payload.toString('utf8'));
        else { client.fragmentOpcode = 1; client.fragments = [payload]; }
        continue;
      }
      if (opcode === 0 && client.fragmentOpcode === 1) {
        if (!client.fragments) { client.fragments = []; }
        client.fragments.push(payload);
        let total = 0; for (const f of client.fragments) total += f.length;
        if (total > MAX_FRAME) { try { client.sock.destroy(); } catch (e) { /* closed */ } return; }
        if (fin) {
          const whole = Buffer.concat(client.fragments); client.fragments = null; client.fragmentOpcode = 0;
          handleMessage(client, whole.toString('utf8'));
        }
        continue;
      }
      // binary or stray continuation frames are ignored
    }
    client.buf = pos >= buf.length ? Buffer.alloc(0) : Buffer.from(buf.subarray(pos));
  }

  function attach(server) {
    server.on('upgrade', (req, sock) => {
      try {
        const url = new URL(req.url, 'http://localhost');
        if (url.pathname !== '/ws') { sock.destroy(); return; }
        const key = req.headers['sec-websocket-key'];
        if (!key) { sock.destroy(); return; }
        const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
        sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
        const rawRoom = url.searchParams.get('room') || 'default';
        const room = getRoom(String(rawRoom).toLowerCase().replace(ROOM_RE, '').replace(/^-+|-+$/g, '').slice(0, 24) || 'default');
        const rawName = url.searchParams.get('name') || 'Guest';
        const name = String(rawName).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24) || 'Guest';
        if (room.clients.size >= MAX_ROOM_CLIENTS) {
          const msg = frameEncode(JSON.stringify({ t: 'error', from: 'server', code: 'room_full' }));
          sock.write(msg); sock.end(); return;
        }
        const client = { sock, buf: Buffer.alloc(0), fragments: null, fragmentOpcode: 0, room: room.name, id: null, name, joined: false, spectator: false, leaveSent: false, left: false };
        room.clients.add(client);
        sock.on('data', (chunk) => {
          if (client.left && !room.clients.has(client)) return;
          client.buf = Buffer.concat([client.buf, chunk]);
          parseFrames(client);
        });
        const end = () => { leaveRoom(client); };
        sock.on('close', end); sock.on('error', end);
      } catch (e) { try { sock.destroy(); } catch (e2) { /* closed */ } }
    });
  }
  return { attach, rooms, handleMessage, leaveRoom };
}

const server = createServer();
const relay = createRelay();
relay.attach(server);

process.on('uncaughtException', (e) => { console.error('server error:', e && e.stack || e); });
process.on('unhandledRejection', (e) => { console.error('server rejection:', e && e.stack || e); });
server.on('clientError', (e, sock) => { try { sock.destroy(); } catch (e2) { /* closed */ } });

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Caldrith server running at http://localhost:${PORT}`);
  console.log('Open the address in a browser to play. Online multiplayer uses /ws on the same port.');
});

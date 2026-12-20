// Ember Crown game server: static file host + WebSocket relay for online multiplayer rooms.
// Start with:  node tools/server.mjs [port]
// No external dependencies. Uses only Node built-in modules.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.argv[2] || process.env.PORT || 3000);
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};

// ---------------------------------------------------------------- static files
const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    const file = path.normalize(path.join(ROOT, rel));
    if (!file.startsWith(ROOT)) { res.writeHead(403); res.end('Forbidden'); return; }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      fs.createReadStream(file).pipe(res);
    });
  } catch (e) { res.writeHead(500); res.end('Server error'); }
});

// ---------------------------------------------------------------- WebSocket relay
const rooms = new Map(); // room -> Set of client objects
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function frameEncode(str) {
  const payload = Buffer.from(str, 'utf8');
  const len = payload.length;
  let head;
  if (len < 126) { head = Buffer.alloc(2); head[1] = len; }
  else if (len < 65536) { head = Buffer.alloc(4); head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  head[0] = 0x81; // FIN + text frame
  return Buffer.concat([head, payload]);
}
function sendFrame(client, str) {
  if (client.sock.destroyed) return;
  try { client.sock.write(frameEncode(str)); } catch (e) { /* client gone */ }
}
function broadcast(room, msg, except) {
  const set = rooms.get(room); if (!set) return;
  const data = JSON.stringify(msg);
  for (const c of set) if (c !== except) sendFrame(c, data);
}
function parseFrames(client) {
  const buf = client.buf; let pos = 0;
  while (buf.length - pos >= 2) {
    const b0 = buf[pos], b1 = buf[pos + 1];
    const fin = (b0 & 0x80) !== 0, opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0; let len = b1 & 0x7f; let off = pos + 2;
    if (len === 126) { if (buf.length < off + 2) break; len = buf.readUInt16BE(off); off += 2; }
    else if (len === 127) { if (buf.length < off + 8) break; const big = buf.readBigUInt64BE(off); if (big > 8n * 1024n * 1024n) { client.sock.destroy(); return; } len = Number(big); off += 8; }
    let mask = null;
    if (masked) { if (buf.length < off + 4) break; mask = buf.subarray(off, off + 4); off += 4; }
    if (buf.length < off + len) break;
    const payload = Buffer.from(buf.subarray(off, off + len));
    if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
    pos = off + len;
    if (!fin) continue; // no fragmented messages are expected from the game client
    if (opcode === 8) { client.buf = Buffer.alloc(0); try { client.sock.end(); } catch (e) { /* ignore */ } return; }
    if (opcode === 9) { // ping -> pong
      const pong = Buffer.concat([Buffer.from([0x8a, payload.length & 0x7f]), payload]);
      try { client.sock.write(pong); } catch (e) { /* ignore */ }
      continue;
    }
    if (opcode !== 1) continue;
    handleMessage(client, payload.toString('utf8'));
  }
  client.buf = pos >= buf.length ? Buffer.alloc(0) : buf.subarray(pos);
}
function leaveRoom(client) {
  const set = rooms.get(client.room); if (!set) return;
  set.delete(client);
  if (!set.size) rooms.delete(client.room);
  broadcast(client.room, { t: 'leave', from: client.id, name: client.name });
}
function handleMessage(client, text) {
  let m; try { m = JSON.parse(text); } catch (e) { return; }
  if (!m || typeof m !== 'object') return;
  if (m.t === 'ping') { sendFrame(client, JSON.stringify({ t: 'ping' })); return; }
  // relay to the other members of the same room
  broadcast(client.room, m, client);
}

server.on('upgrade', (req, sock) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/ws') { sock.destroy(); return; }
    const key = req.headers['sec-websocket-key'];
    if (!key) { sock.destroy(); return; }
    const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
    sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
    const room = (url.searchParams.get('room') || 'default').toLowerCase().slice(0, 24);
    const client = { sock, buf: Buffer.alloc(0), room, id: null, name: url.searchParams.get('name') || 'Guest' };
    if (!rooms.has(room)) rooms.set(room, new Set());
    rooms.get(room).add(client);
    sock.on('data', (chunk) => {
      client.buf = Buffer.concat([client.buf, chunk]);
      // learn the client's id from its first message so relayed messages carry "from"
      if (!client.id && client.buf.length > 8) {
        const peek = client.buf.toString('utf8', 6, Math.min(client.buf.length, 300));
        const mm = /"from"\s*:\s*"([a-z0-9]+)"/.exec(peek); if (mm) client.id = mm[1];
      }
      parseFrames(client);
    });
    const end = () => { if (client.left) return; client.left = true; leaveRoom(client); };
    sock.on('close', end); sock.on('error', end);
  } catch (e) { try { sock.destroy(); } catch (e2) { /* ignore */ } }
});

process.on('uncaughtException', (e) => { console.error('server error:', e && e.stack || e); });
process.on('unhandledRejection', (e) => { console.error('server rejection:', e && e.stack || e); });
server.on('clientError', (e, sock) => { try { sock.destroy(); } catch (e2) { /* ignore */ } });

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Ember Crown server running at http://localhost:${PORT}`);
  console.log('Open the address in a browser to play. Online multiplayer uses /ws on the same port.');
});

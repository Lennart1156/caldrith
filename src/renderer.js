// Canvas 2D renderer: terrain, resources, buildings, units, projectiles, effects, fog of war and minimap.
// Every visual is drawn procedurally with vector shapes; no external images are needed.
import { TS, T, UNITS, BUILDINGS, ANIMALS, RESOURCE_INFO, CIV_BY_ID } from './config.js';
import { buildTerrainCanvas } from './terrain.js';

const WALL_TYPES = new Set(['palisade', 'stone_wall', 'gate']);
const SMOKE_TYPES = new Set(['house', 'town_center', 'blacksmith', 'market', 'storehouse', 'barracks', 'castle', 'mill', 'wonder']);
// Rounded rectangle path helper (used by banners, health bars and badges).
function rrect(ctx, x, y, w, h, r) {
  if (w <= 0 || h <= 0) return;
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
// Icon pictures (local SVG files) for small marks drawn above buildings and units on the map.
const ICON_IMG = {};
function iconImg(name) {
  let im = ICON_IMG[name];
  if (!im) { im = new Image(); im.src = `assets/icons/${name}.svg`; ICON_IMG[name] = im; }
  return im;
}
const SHIP_CLASS = new Set(['fishing_boat', 'transport_ship', 'warship', 'advanced_warship', 'trade_ship']);

export class Renderer {
  constructor(canvas, minimap) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.mm = minimap; this.mmc = minimap.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cw = 0; this.ch = 0;
    this.g = null; this.seedShade = null; this.mmBase = null; this.mmT = 0;
    this.resize();
  }
  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cw = window.innerWidth; this.ch = window.innerHeight;
    this.canvas.width = Math.round(this.cw * this.dpr); this.canvas.height = Math.round(this.ch * this.dpr);
  }
  setGame(g) {
    this.g = g; this.mmBase = null; this.mmT = 0;
    this.terrainCv = null; this.terrainG = null; this.fogCv = null; this._fogPid = null;
    const n = g.w * g.h;
    this.seedShade = new Uint8Array(n);
    for (let i = 0; i < n; i++) this.seedShade[i] = (i * 2654435761 >>> 13) & 3;
  }

  // ---------- camera helpers ----------
  toScreen(app, wx, wy) {
    const z = app.cam.zoom;
    return { x: (wx - app.cam.x) * z + this.cw / 2, y: (wy - app.cam.y) * z + this.ch / 2 };
  }
  toWorld(app, sx, sy) {
    const z = app.cam.zoom;
    return { x: (sx - this.cw / 2) / z + app.cam.x, y: (sy - this.ch / 2) / z + app.cam.y };
  }
  fogAt(app, tx, ty) {
    const g = app.g;
    if (!g.fogEnabled) return 2;
    if (tx < 0 || ty < 0 || tx >= g.w || ty >= g.h) return 0;
    return g.fog[app.pid] ? g.fog[app.pid][ty * g.w + tx] : 2;
  }
  visibleAt(app, x, y) { return this.fogAt(app, Math.floor(x / TS), Math.floor(y / TS)) === 2; }

  // ---------- picking ----------
  pickAt(app, wx, wy) {
    const g = app.g;
    // units first (closest to click, prefer own)
    let best = null, bd = 26;
    for (const u of g.units) {
      if (u.dead || u.garrison) continue;
      const d = Math.hypot(u.x - wx, u.y - wy);
      if (d > Math.max(14, u.radius + 10)) continue;
      if (!this.visibleAt(app, u.x, u.y)) continue;
      const own = u.owner === app.pid || g.isAlly(app.pid, u.owner);
      if (d - (own ? 6 : 0) < bd) { bd = d; best = u; }
    }
    if (best) return best;
    for (const b of g.buildings) {
      if (b.dead) continue;
      const half = b.size * TS / 2 + 2;
      if (Math.abs(wx - b.x) <= half && Math.abs(wy - b.y) <= half) {
        if (!this.visibleAt(app, b.x, b.y) && !(app.pid != null && b.owner === app.pid)) continue;
        if (this.fogAt(app, b.bx, b.by) === 0) continue;
        return b;
      }
    }
    for (const r of g.resources) {
      if (r.dead) continue;
      if (Math.hypot(r.x - wx, r.y - wy) < 20 && this.fogAt(app, r.tx, r.ty) !== 0) return r;
    }
    for (const a of g.animals) {
      if (a.dead) continue;
      if (Math.hypot(a.x - wx, a.y - wy) < 18 && this.visibleAt(app, a.x, a.y)) return a;
    }
    for (const r of g.relics) {
      if (Math.hypot(r.x - wx, r.y - wy) < 20 && this.fogAt(app, r.tx, r.ty) !== 0) return r;
    }
    return null;
  }
  pickBox(app, x0, y0, x1, y1) {
    const g = app.g; const out = [];
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1), minY = Math.min(y0, y1), maxY = Math.max(y0, y1);
    for (const u of g.units) {
      if (u.dead || u.garrison || u.owner !== app.pid) continue;
      const p = this.toScreen(app, u.x, u.y);
      if (p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY) out.push(u);
    }
    return out;
  }

  // ============================================================ MAIN DRAW
  draw(app, dt) {
    const g = app.g; if (!g) return;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#070a08'; ctx.fillRect(0, 0, this.cw, this.ch);
    const z = app.cam.zoom;
    ctx.save();
    ctx.translate(this.cw / 2, this.ch / 2); ctx.scale(z, z); ctx.translate(-app.cam.x, -app.cam.y);
    const vx0 = app.cam.x - this.cw / 2 / z, vx1 = app.cam.x + this.cw / 2 / z;
    const vy0 = app.cam.y - this.ch / 2 / z, vy1 = app.cam.y + this.ch / 2 / z;
    const tx0 = Math.max(0, Math.floor(vx0 / TS) - 1), tx1 = Math.min(g.w - 1, Math.ceil(vx1 / TS) + 1);
    const ty0 = Math.max(0, Math.floor(vy0 / TS) - 1), ty1 = Math.min(g.h - 1, Math.ceil(vy1 / TS) + 1);
    const time = performance.now() / 1000;
    const inView = (x, y, pad = 40) => x > vx0 - pad && x < vx1 + pad && y > vy0 - pad && y < vy1 + pad;

    this._terrain(app, tx0, tx1, ty0, ty1, time);
    // Civilization-style realm borders and dirt roads on the ground layer
    if (!g.nationAt) this._territory(app, tx0, tx1, ty0, ty1);
    this._roads(app, tx0, tx1, ty0, ty1);

    // resources
    for (const r of g.resources) {
      if (r.dead || !inView(r.x, r.y)) continue;
      const f = this.fogAt(app, r.tx, r.ty); if (f === 0) continue;
      this._resource(ctx, r, f === 1, time);
    }
    for (const r of g.relics) {
      if (!inView(r.x, r.y)) continue;
      const f = this.fogAt(app, r.tx, r.ty); if (f === 0) continue;
      this._relic(ctx, r, time, g);
    }
    for (const a of g.animals) {
      if (a.dead || !inView(a.x, a.y)) continue;
      if (!this.visibleAt(app, a.x, a.y)) continue;
      this._animal(ctx, a, time);
    }
    // buildings (ground first: farms/docks, then others)
    const bs = g.buildings;
    for (const b of bs) { const d = BUILDINGS[b.type]; if (!d.farm && b.type !== 'dock' && !b.dead && inView(b.x, b.y, 90)) this._visBuilding(app, b) && this._building(ctx, app, b, time); }
    for (const b of bs) { const d = BUILDINGS[b.type]; if ((d.farm || b.type === 'dock') && !b.dead && inView(b.x, b.y, 90)) this._visBuilding(app, b) && this._building(ctx, app, b, time); }

    // units
    for (const u of g.units) {
      if (u.dead || u.garrison || !inView(u.x, u.y)) continue;
      if (!this.visibleAt(app, u.x, u.y)) continue;
      this._unit(ctx, app, u, time);
    }
    // projectiles
    for (const p of g.projectiles) {
      if (p.dead || !inView(p.x, p.y)) continue;
      const t = Math.min(1, p.t / p.dur);
      const x = p.sx + (p.x - p.sx), y = p.sy + (p.y - p.sy);
      const ang = Math.atan2(p.y - p.sy, p.x - p.sx);
      if (p.ptype === 'boulder' || p.ptype === 'ballista') {
        ctx.fillStyle = p.ptype === 'boulder' ? '#8b8178' : '#3a2c1d';
        ctx.beginPath(); ctx.arc(x, y, p.ptype === 'boulder' ? 7 : 4, 0, 6.283); ctx.fill();
      } else {
        ctx.strokeStyle = '#f4e0b0'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x - Math.cos(ang) * 11, y - Math.sin(ang) * 11); ctx.lineTo(x, y); ctx.stroke();
      }
      void t;
    }
    // effects
    for (const e of g.effects) {
      if (e.dead || !inView(e.x, e.y, 60)) continue;
      const k = Math.min(1, e.t / e.dur);
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - k);
      if (e.kind === 'slash') {
        ctx.strokeStyle = e.color || '#fff'; ctx.lineWidth = 2.5; ctx.beginPath();
        ctx.arc(e.x, e.y, e.r + 6 * k, -0.9, 0.9); ctx.stroke();
      } else if (e.kind === 'glory') {
        ctx.strokeStyle = e.color || '#ffe9a8'; ctx.lineWidth = 3; ctx.beginPath();
        ctx.arc(e.x, e.y, (e.r || 20) * (0.4 + k), 0, 6.283); ctx.stroke();
      } else if (e.kind === 'explode') {
        ctx.fillStyle = e.color || '#ffb050'; ctx.beginPath(); ctx.arc(e.x, e.y, (e.r || 26) * (0.3 + k), 0, 6.283); ctx.fill();
      } else if (e.kind === 'gold') {
        ctx.fillStyle = '#ffd95a'; ctx.beginPath(); ctx.arc(e.x, e.y - 10 * k, 4, 0, 6.283); ctx.fill();
      } else if (e.kind === 'hit') {
        ctx.fillStyle = e.color || '#ffd0a0'; ctx.beginPath(); ctx.arc(e.x, e.y, 4 + 6 * k, 0, 6.283); ctx.fill();
      } else {
        ctx.fillStyle = e.color || 'rgba(200,190,170,0.6)'; ctx.beginPath(); ctx.arc(e.x, e.y - 6 * k, (e.r || 8) * (1 + k), 0, 6.283); ctx.fill();
      }
      ctx.restore();
    }

    // fog of war
    if (g.fogEnabled && g.fog[app.pid]) this._fog(app);

    // selection markers & health bars in world space
    if (app.sel) {
      const t = time;
      for (const id of app.sel.units) {
        const u = g.byId.get(id); if (!u || u.dead) continue;
        const col = g.players[u.owner].color.light;
        ctx.strokeStyle = col; ctx.lineWidth = 2.2 / z;
        const r = Math.max(12, u.radius + 6) + Math.sin(t * 5 + id) * 1.2;
        ctx.beginPath(); ctx.ellipse(u.x, u.y + u.radius * 0.7, r, r * 0.55, 0, 0, 6.283); ctx.stroke();
        this._hpBar(ctx, u.x, u.y - u.radius - 13, 26, u.hp / u.maxHp, g.players[u.owner].color.main);
      }
      const b = g.byId.get(app.sel.bId);
      if (b && !b.dead) {
        const half = b.size * TS / 2 + 4;
        ctx.strokeStyle = g.players[b.owner].color.light; ctx.lineWidth = 2.2 / z;
        ctx.setLineDash([8, 5]); ctx.strokeRect(b.x - half, b.y - half, half * 2, half * 2); ctx.setLineDash([]);
      }
    }
    // hover highlight
    if (app.hover && app.hover.id) {
      const h = app.hover;
      ctx.strokeStyle = 'rgba(255,235,180,0.55)'; ctx.lineWidth = 1.5 / z;
      if (h.kind === 'building') { const half = h.size * TS / 2 + 2; ctx.strokeRect(h.x - half, h.y - half, half * 2, half * 2); }
      else if (h.kind === 'unit') { ctx.beginPath(); ctx.ellipse(h.x, h.y + 6, h.radius + 6, (h.radius + 6) * 0.55, 0, 0, 6.283); ctx.stroke(); }
    }
    // placement ghost
    if (app.place && app.hoverWorld) this._ghost(ctx, app, time);
    ctx.restore();

    // day / night tint
    if (g.fogEnabled && app.settings && app.settings.dayNight !== false) {
      const cyc = 0.5 + 0.5 * Math.sin(g.time * 0.006 + 0.8);
      const dark = Math.max(0, 0.35 - cyc) * 0.55;
      if (dark > 0.01) { ctx.fillStyle = `rgba(10,14,38,${dark})`; ctx.fillRect(0, 0, this.cw, this.ch); }
    }
    // vignette
    if (!this._vig || this._vigW !== this.cw || this._vigH !== this.ch) {
      this._vigW = this.cw; this._vigH = this.ch;
      const gr = ctx.createRadialGradient(this.cw / 2, this.ch / 2, Math.min(this.cw, this.ch) * 0.42, this.cw / 2, this.ch / 2, Math.max(this.cw, this.ch) * 0.75);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.42)');
      this._vig = gr;
    }
    ctx.fillStyle = this._vig; ctx.fillRect(0, 0, this.cw, this.ch);

    // floating city banners (screen space, constant size at every zoom)
    this._banners(app);

    // drag selection rectangle (screen space)
    if (app.drag && app.drag.active) {
      const d = app.drag;
      ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 1.5; ctx.fillStyle = 'rgba(255,233,168,0.12)';
      const x = Math.min(d.x0, d.x1), y = Math.min(d.y0, d.y1), w = Math.abs(d.x1 - d.x0), h = Math.abs(d.y1 - d.y0);
      ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
    }
    if (app.attackCursor && app.hoverWorld) {
      const p = this.toScreen(app, app.hoverWorld.x, app.hoverWorld.y);
      ctx.strokeStyle = '#ff7a6a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, 12, 0, 6.283); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x - 18, p.y); ctx.lineTo(p.x + 18, p.y); ctx.moveTo(p.x, p.y - 18); ctx.lineTo(p.x, p.y + 18); ctx.stroke();
    }
    void dt;
  }

  _visBuilding(app, b) {
    const g = app.g;
    if (!g.fogEnabled) return true;
    if (b.owner === app.pid) return true;
    const f = this.fogAt(app, b.bx, b.by);
    if (f === 0) return false;
    if (f === 1 && g.isAlly(app.pid, b.owner)) return true;
    return f === 2 || (b.owner != null && g.isAlly(app.pid, b.owner));
  }

  // ---------- terrain ----------
  _ensureTerrain(g) {
    if (this.terrainCv && this.terrainG === g) return;
    this.terrainG = g; this.terrainCv = buildTerrainCanvas(g); this.mmBase = null;
  }
  _terrain(app, tx0, tx1, ty0, ty1, time) {
    const g = app.g, ctx = this.ctx, w = g.w, terrain = g.terrain;
    this._ensureTerrain(g);
    // painted ground layer (soft coastlines, blended biomes, shaded relief)
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.terrainCv, 0, 0, g.w * TS, g.h * TS);
    ctx.imageSmoothingEnabled = true;
    // crisp moving details on top of the painted ground
    const dense = app.cam.zoom >= 0.72;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const i = ty * w + tx, t = terrain[i];
        const x = tx * TS, y = ty * TS;
        const hs = Math.imul(i + 1, 2654435761) >>> 0;
        const r1 = (hs & 255) / 255, r2 = ((hs >>> 8) & 255) / 255, r3 = ((hs >>> 16) & 255) / 255;
        if (t === T.WATER) {
          if (hs & 1) continue;
          const ph = time * 1.05 + tx * 0.8 + ty * 1.5;
          const oy = 10 + Math.sin(ph) * 3;
          const ox = 4 + r1 * 5;
          ctx.strokeStyle = 'rgba(205,232,250,0.16)'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(x + ox, y + oy);
          ctx.quadraticCurveTo(x + ox + 6, y + oy - 3, x + ox + 12, y + oy);
          ctx.quadraticCurveTo(x + ox + 18, y + oy + 3, x + ox + 23, y + oy); ctx.stroke();
          if (dense && r2 > 0.55) {
            ctx.fillStyle = 'rgba(255,255,255,0.10)';
            ctx.fillRect(x + 6 + r3 * 14, y + 22 + Math.sin(ph * 0.8 + r1 * 4) * 2, 9, 1.4);
          }
          continue;
        }
        if (!dense) continue;
        if (t === T.GRASS || t === T.HILL) {
          const bx = x + 5 + r1 * 22, by = y + 10 + r2 * 17;
          ctx.strokeStyle = t === T.HILL ? 'rgba(52,58,34,0.42)' : 'rgba(30,62,24,0.45)'; ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(bx, by); ctx.lineTo(bx - 2.2, by - 5); ctx.moveTo(bx, by); ctx.lineTo(bx + 0.6, by - 6.4); ctx.moveTo(bx, by); ctx.lineTo(bx + 3, by - 4.2);
          ctx.stroke();
          if (t === T.GRASS && r3 > 0.62) {
            ctx.fillStyle = r2 > 0.5 ? 'rgba(245,240,205,0.55)' : 'rgba(238,212,110,0.55)';
            ctx.fillRect(x + 8 + r2 * 18, y + 7 + r3 * 18, 2, 2);
          }
        } else if (t === T.PLAINS) {
          const bx = x + 6 + r1 * 20, by = y + 12 + r2 * 15;
          ctx.strokeStyle = 'rgba(84,96,42,0.42)'; ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(bx - 2, by); ctx.lineTo(bx - 3.4, by - 5); ctx.moveTo(bx, by); ctx.lineTo(bx + 0.2, by - 6); ctx.moveTo(bx + 2, by); ctx.lineTo(bx + 3.4, by - 4.6);
          ctx.stroke();
          if (r3 > 0.6) { ctx.fillStyle = 'rgba(222,204,122,0.5)'; ctx.fillRect(x + 10 + r2 * 14, y + 8 + r1 * 16, 5, 1.4); }
        } else if (t === T.FOREST) {
          ctx.fillStyle = 'rgba(24,46,20,0.45)';
          ctx.beginPath(); ctx.arc(x + 7 + r1 * 18, y + 9 + r2 * 14, 3.2 + r3 * 2, 0, 6.283); ctx.fill();
          ctx.fillStyle = 'rgba(92,128,64,0.35)';
          ctx.beginPath(); ctx.arc(x + 18 + r2 * 10, y + 18 + r3 * 10, 2.4 + r1 * 1.6, 0, 6.283); ctx.fill();
        } else if (t === T.SAND) {
          ctx.strokeStyle = 'rgba(255,246,214,0.28)'; ctx.lineWidth = 1.3;
          const sx = x + 5 + r1 * 9, sy = y + 8 + r2 * 14;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(sx + 5, sy - 2.4, sx + 11, sy); ctx.stroke();
          if (r3 > 0.5) { ctx.fillStyle = 'rgba(140,112,68,0.30)'; ctx.fillRect(x + 16 + r2 * 10, y + 18 + r1 * 8, 2.2, 1.6); }
        } else if (t === T.DIRT) {
          ctx.fillStyle = 'rgba(60,45,30,0.35)';
          ctx.beginPath(); ctx.arc(x + 7 + r1 * 18, y + 9 + r2 * 14, 1.8 + r3 * 1.4, 0, 6.283); ctx.fill();
          if (r3 > 0.55) { ctx.fillStyle = 'rgba(200,172,130,0.35)'; ctx.fillRect(x + 18 + r2 * 8, y + 16 + r1 * 8, 2.4, 2); }
        }
      }
    }
  }
  // ---------- territory: Civilization-style realm borders (every map except Europe — Nations) ----------
  _territoryData(g) {
    let stamp = 0;
    for (const b of g.buildings) if (!b.dead && b.owner != null) stamp += b.id * 7 + (b.done ? 3 : 1);
    stamp = g.w + 'x' + g.h + ':' + g.buildings.length + ':' + stamp;
    if (this._terrG === g && this._terrOwners && this._terrStamp === stamp) return this._terrOwners;
    const n = g.w * g.h;
    const own = new Uint8Array(n).fill(255);
    const score = new Float32Array(n).fill(1e9);
    for (const b of g.buildings) {
      if (b.dead || b.owner == null || !g.players[b.owner] || !b.done) continue;
      if (b.type === 'dock' || b.type === 'farm') continue;
      const cx = Math.floor(b.x / TS), cy = Math.floor(b.y / TS);
      const r = 5 + b.size * 1.5 + (b.type === 'town_center' || b.type === 'castle' ? 1.5 : 0);
      const bias = (b.type === 'town_center' || b.type === 'castle') ? -2.2 : 0;
      const x0 = Math.max(0, cx - 12), x1 = Math.min(g.w - 1, cx + 12);
      const y0 = Math.max(0, cy - 12), y1 = Math.min(g.h - 1, cy + 12);
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        const i = ty * g.w + tx;
        if (g.terrain[i] === T.WATER) continue;
        const d = Math.hypot(tx - cx, ty - cy) + bias;
        if (d <= r && d < score[i]) { score[i] = d; own[i] = b.owner; }
      }
    }
    // soft colour wash at tile resolution; it is drawn smoothed so the tint flows instead of stepping
    const tc = this._terrTint && this._terrTint.width === g.w && this._terrTint.height === g.h ? this._terrTint : document.createElement('canvas');
    tc.width = g.w; tc.height = g.h;
    const tctx = tc.getContext('2d');
    const img = tctx.createImageData(g.w, g.h), d = img.data;
    const lut = [];
    for (const p of g.players) { const c = p.color.main; lut.push([parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]); }
    for (let i = 0; i < n; i++) {
      const o = own[i]; if (o === 255 || !lut[o]) continue;
      d[i * 4] = lut[o][0]; d[i * 4 + 1] = lut[o][1]; d[i * 4 + 2] = lut[o][2]; d[i * 4 + 3] = 60;
    }
    tctx.putImageData(img, 0, 0);
    this._terrTint = tc; this._terrG = g; this._terrOwners = own; this._terrStamp = stamp;
    return own;
  }
  _territory(app, tx0, tx1, ty0, ty1) {
    const g = app.g, ctx = this.ctx, w = g.w, h = g.h, z = app.cam.zoom;
    const own = this._territoryData(g);
    if (this._terrTint) {
      ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.globalAlpha = 0.9;
      ctx.drawImage(this._terrTint, 0, 0, w * TS, h * TS); ctx.restore();
    }
    // crisp realm borders where two realms meet
    const x0 = Math.max(0, tx0 - 1), x1 = Math.min(w - 1, tx1 + 1), y0 = Math.max(0, ty0 - 1), y1 = Math.min(h - 1, ty1 + 1);
    const seg = {};
    const add = (o, ax, ay, bx, by) => { (seg[o] || (seg[o] = [])).push(ax, ay, bx, by); };
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      const i = ty * w + tx, o = own[i]; if (o === 255) continue;
      if (tx + 1 < w && own[i + 1] !== o) add(o, (tx + 1) * TS, ty * TS, (tx + 1) * TS, (ty + 1) * TS);
      if (ty + 1 < h && own[i + w] !== o) add(o, tx * TS, (ty + 1) * TS, (tx + 1) * TS, (ty + 1) * TS);
      if (tx > 0 && own[i - 1] !== o) add(o, tx * TS, ty * TS, tx * TS, (ty + 1) * TS);
      if (ty > 0 && own[i - w] !== o) add(o, tx * TS, ty * TS, (tx + 1) * TS, ty * TS);
    }
    ctx.save(); ctx.lineCap = 'butt';
    for (const os of Object.keys(seg)) {
      const o = Number(os), p = g.players[o], a = seg[os]; if (!p) continue;
      const stroke = (col, width) => {
        ctx.strokeStyle = col; ctx.lineWidth = width / z;
        ctx.beginPath();
        for (let k = 0; k < a.length; k += 4) { ctx.moveTo(a[k], a[k + 1]); ctx.lineTo(a[k + 2], a[k + 3]); }
        ctx.stroke();
      };
      stroke('rgba(10,14,10,0.5)', 4.6);
      stroke(p.color.light, 2.3);
    }
    ctx.restore();
  }

  // ---------- roads: dirt paths between connected buildings ----------
  _roads(app, tx0, tx1, ty0, ty1) {
    const g = app.g, ra = g.roadAt;
    if (!ra || ra.length !== g.w * g.h) return;
    const w = g.w, h = g.h, ctx = this.ctx, half = TS / 2;
    const x0 = Math.max(0, tx0 - 1), x1 = Math.min(w - 1, tx1 + 1), y0 = Math.max(0, ty0 - 1), y1 = Math.min(h - 1, ty1 + 1);
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const pass = (color, width, alpha) => {
      ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = width;
      ctx.beginPath();
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        const i = ty * w + tx; if (!ra[i]) continue;
        const cx = tx * TS + half, cy = ty * TS + half;
        ctx.moveTo(cx, cy); ctx.lineTo(cx + 0.01, cy);
        if (tx + 1 < w && ra[i + 1]) { ctx.moveTo(cx, cy); ctx.lineTo(cx + TS, cy); }
        if (ty + 1 < h && ra[i + w]) { ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + TS); }
      }
      ctx.stroke();
    };
    pass('#5f4426', 11.5, 0.4);
    pass('#c29c5f', 8, 0.95);
    pass('#e3c58c', 2.4, 0.5);
    ctx.restore();
  }

  // ---------- city banners (screen space, drawn above Town Centers) ----------
  _cityName(g, b) {
    const p = g.players[b.owner]; if (!p) return '';
    const civ = CIV_BY_ID[p.civ];
    const names = civ && civ.cities;
    if (!names || !names.length) return p.name;
    let idx = 0;
    for (const o of g.buildings) if (o.type === 'town_center' && o.owner === b.owner && !o.dead && o.id < b.id) idx++;
    return names[idx % names.length];
  }
  _banners(app) {
    const g = app.g, ctx = this.ctx; if (!g) return;
    const z = app.cam.zoom; if (z < 0.42) return;
    const scale = Math.max(0.82, Math.min(1.05, z));
    for (const b of g.buildings) {
      if (b.dead || b.type !== 'town_center' || b.owner == null) continue;
      const p = g.players[b.owner]; if (!p) continue;
      if (g.fogEnabled && b.owner !== app.pid && this.fogAt(app, b.bx + 1, b.by + 1) !== 2) continue;
      const sp = this.toScreen(app, b.x, b.y - (b.size * TS) / 2 - 8);
      if (sp.x < -130 || sp.x > this.cw + 130 || sp.y < -40 || sp.y > this.ch + 70) continue;
      const label = this._cityName(g, b).toUpperCase();
      ctx.save();
      ctx.translate(sp.x, sp.y - 16 * scale);
      ctx.scale(scale, scale);
      ctx.font = "700 13px Cinzel, Georgia, 'Times New Roman', serif";
      const tw = ctx.measureText(label).width;
      const bw = Math.max(118, Math.min(216, Math.round(tw + 60))), bh = 26, x = -bw / 2, y = -bh / 2;
      ctx.fillStyle = 'rgba(0,0,0,0.42)'; rrect(ctx, x + 1, y + 3.5, bw, bh, 9); ctx.fill();
      const gr = ctx.createLinearGradient(0, y, 0, y + bh);
      gr.addColorStop(0, p.color.main); gr.addColorStop(1, p.color.dark);
      rrect(ctx, x, y, bw, bh, 9); ctx.fillStyle = gr; ctx.fill();
      ctx.lineWidth = 1.6; ctx.strokeStyle = b.owner === app.pid ? '#f8dc8e' : '#c7a050'; rrect(ctx, x, y, bw, bh, 9); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.15)'; rrect(ctx, x + 2.5, y + 1.5, bw - 5, 7, 5); ctx.fill();
      // civ emblem badge
      ctx.fillStyle = '#0e1c33'; ctx.beginPath(); ctx.arc(x + 15, 0, 10.4, 0, 6.283); ctx.fill();
      ctx.strokeStyle = '#f0c96a'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(x + 15, 0, 10.4, 0, 6.283); ctx.stroke();
      const cdef = CIV_BY_ID[p.civ];
      const im = iconImg((cdef && cdef.banner) || 'crown');
      if (im.complete && im.naturalWidth) { ctx.globalAlpha = 0.96; ctx.drawImage(im, x + 8.2, -6.8, 13.6, 13.6); ctx.globalAlpha = 1; }
      // name
      ctx.font = "700 13px Cinzel, Georgia, 'Times New Roman', serif";
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillText(label, x + 29.5, 1.3);
      ctx.fillStyle = '#fff6dc'; ctx.fillText(label, x + 29, 0.5);
      // age badge
      const ax = x + bw - 15;
      ctx.fillStyle = '#0e1c33'; ctx.beginPath(); ctx.arc(ax, 0, 9.6, 0, 6.283); ctx.fill();
      ctx.strokeStyle = '#f0c96a'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(ax, 0, 9.6, 0, 6.283); ctx.stroke();
      ctx.font = "700 11px Cinzel, Georgia, serif"; ctx.textAlign = 'center'; ctx.fillStyle = '#f6d98a';
      ctx.fillText(['I', 'II', 'III', 'IV'][p.age || 0] || 'I', ax, 0.8);
      // health bar under the plate
      const hw = bw - 10, hx = -hw / 2, hy = y + bh + 3.5;
      ctx.fillStyle = 'rgba(6,12,20,0.72)'; rrect(ctx, hx - 1, hy - 1, hw + 2, 6.5, 3); ctx.fill();
      const frac = Math.max(0, Math.min(1, b.hp / b.maxHp));
      if (frac > 0) { ctx.fillStyle = frac > 0.55 ? '#6fd45f' : frac > 0.28 ? '#e7b23c' : '#e0503f'; rrect(ctx, hx, hy, hw * frac, 4.5, 2.2); ctx.fill(); }
      // production / age progress: thin bright line along the plate bottom
      let prog = -1;
      if (b.advance) prog = b.advance.progress;
      else if (b.queue && b.queue.length) { const q0 = b.queue[0]; prog = q0.baseTime ? q0.progress / q0.baseTime : 0; }
      if (prog > 0) { ctx.fillStyle = '#ffe08a'; rrect(ctx, x + 6, y + bh - 3.4, (bw - 12) * Math.min(1, prog), 2.6, 1.3); ctx.fill(); }
      // pointer towards the town
      ctx.fillStyle = p.color.dark; ctx.beginPath(); ctx.moveTo(-5, y + bh); ctx.lineTo(0, y + bh + 5); ctx.lineTo(5, y + bh); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }

  _fog(app) {
    const g = app.g, ctx = this.ctx, w = g.w, h = g.h, fog = g.fog[app.pid];
    if (!fog) return;
    if (!this.fogCv || this.fogCv.width !== w || this.fogCv.height !== h) {
      this.fogCv = document.createElement('canvas'); this.fogCv.width = w; this.fogCv.height = h;
      this._fogCtx = this.fogCv.getContext('2d');
      this._fogImg = this._fogCtx.createImageData(w, h);
      this._fogT = -1; this._fogPid = null;
    }
    if (this._fogPid !== app.pid || this._fogT < 0 || g.time - this._fogT > 0.2 || g.time < this._fogT) {
      this._fogPid = app.pid; this._fogT = g.time;
      const d = this._fogImg.data, n = w * h;
      for (let i = 0; i < n; i++) {
        const f = fog[i];
        d[i * 4] = 7; d[i * 4 + 1] = 10; d[i * 4 + 2] = 13;
        d[i * 4 + 3] = f === 2 ? 0 : f === 0 ? 252 : 124;
      }
      this._fogCtx.putImageData(this._fogImg, 0, 0);
    }
    // drawn smooth: soft fog edges instead of hard tile squares
    ctx.save();
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.fogCv, 0, 0, w, h, 0, 0, w * TS, h * TS);
    ctx.restore();
  }

  // ---------- resources & props ----------
  _resource(ctx, r, dim, time) {
    const x = r.x, y = r.y, sh = this.seedShade[(r.ty * this.g.w + r.tx)] || 0;
    ctx.save();
    if (dim) ctx.globalAlpha = 0.62;
    if (r.rtype === 'tree') {
      const sc = 0.85 + (r.id % 7) * 0.045;
      const sway = Math.sin(time * 1.2 + r.id) * 1.1;
      const cx = x + sway * 0.5;
      const blob = (bx, by, br) => { ctx.moveTo(bx + br, by); ctx.arc(bx, by, br, 0, 6.283); };
      if (sh === 3) {
        // pine: three stacked needle tiers on a red-brown trunk
        ctx.fillStyle = 'rgba(0,0,0,0.26)'; ctx.beginPath(); ctx.ellipse(x + 2, y + 11 * sc, 10.5 * sc, 4.4 * sc, 0, 0, 6.283); ctx.fill();
        ctx.fillStyle = '#5a3a20'; ctx.fillRect(x - 2.2, y + 1, 4.4, 10 * sc);
        const tiers = [[-6, 10.5, '#1f4a27'], [-13.5, 8.2, '#27592e'], [-20, 5.6, '#316b36']];
        for (const [ty0, tw, col] of tiers) {
          ctx.fillStyle = col; ctx.beginPath();
          ctx.moveTo(x - tw * sc + sway * 0.3, y + (ty0 + 9) * sc); ctx.lineTo(x + sway * 0.6, y + ty0 * sc); ctx.lineTo(x + tw * sc + sway * 0.3, y + (ty0 + 9) * sc); ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(150,195,105,0.34)'; ctx.beginPath();
          ctx.moveTo(x + sway * 0.6, y + ty0 * sc); ctx.lineTo(x - tw * 0.38 * sc + sway * 0.3, y + (ty0 + 8) * sc); ctx.lineTo(x + tw * 0.12 * sc + sway * 0.3, y + (ty0 + 8) * sc); ctx.closePath(); ctx.fill();
        }
      } else {
        // ground shadow, then trunk with a shaded side
        ctx.fillStyle = 'rgba(0,0,0,0.26)'; ctx.beginPath(); ctx.ellipse(x + 2, y + 11 * sc, 12.5 * sc, 5.2 * sc, 0, 0, 6.283); ctx.fill();
        ctx.fillStyle = '#5a3d22'; ctx.fillRect(x - 2.6, y + 1, 5.2, 10.5 * sc);
        ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x + 0.8, y + 1, 1.8, 10.5 * sc);
        // dark canopy base
        ctx.fillStyle = sh === 1 ? '#275624' : sh === 2 ? '#2e6028' : '#244e22';
        ctx.beginPath(); blob(cx - 5.5 * sc, y - 1 * sc, 8.6 * sc); blob(cx + 5.2 * sc, y - 0.5 * sc, 8.2 * sc); blob(cx, y - 6.5 * sc, 9.4 * sc); blob(cx, y + 1 * sc, 8.8 * sc); ctx.fill();
        // mid green clusters
        ctx.fillStyle = sh === 1 ? '#30702c' : sh === 2 ? '#3b7d36' : '#357634';
        ctx.beginPath(); blob(cx - 4.2 * sc, y - 3.4 * sc, 6.6 * sc); blob(cx + 2.6 * sc, y - 5 * sc, 6.2 * sc); blob(cx + 4.6 * sc, y - 1.6 * sc, 4.8 * sc); ctx.fill();
        // sunlit leaves on the upper left
        ctx.fillStyle = sh === 2 ? '#5c9a3f' : '#4f8f3c';
        ctx.beginPath(); blob(cx - 4.8 * sc, y - 6 * sc, 4.2 * sc); blob(cx + 0.6 * sc, y - 8.4 * sc, 3.5 * sc); ctx.fill();
        ctx.fillStyle = 'rgba(150,195,105,0.75)';
        ctx.beginPath(); blob(cx - 5.6 * sc, y - 7.4 * sc, 1.8 * sc); blob(cx - 1.4 * sc, y - 9.2 * sc, 1.4 * sc); ctx.fill();
        if (sh === 0) { ctx.fillStyle = 'rgba(235,180,60,0.55)'; ctx.beginPath(); blob(cx + 5.5 * sc, y - 2.5 * sc, 1.5 * sc); blob(cx + 7.2 * sc, y - 0.5 * sc, 1.2 * sc); ctx.fill(); }
      }
      if (r.amount < RESOURCE_INFO.tree.amount * 0.4) { ctx.fillStyle = 'rgba(255,230,150,0.85)'; ctx.beginPath(); ctx.arc(x, y + 3, 4, 0, 6.283); ctx.fill(); }
    } else if (r.rtype === 'berries') {
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x, y + 10, 13, 5, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#2e6a30'; ctx.beginPath(); ctx.arc(x, y, 13, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#3f8038'; ctx.beginPath(); ctx.arc(x - 5, y - 4, 8, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#7b3fb0';
      for (let k = 0; k < 6; k++) { const a = k * 1.05 + sh; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 8, y + Math.sin(a) * 7, 2.3, 0, 6.283); ctx.fill(); }
    } else if (r.rtype === 'gold') {
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x, y + 11, 15, 5, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#736f6a'; ctx.beginPath(); ctx.moveTo(x - 15, y + 11); ctx.lineTo(x - 8, y - 8); ctx.lineTo(x + 2, y - 12); ctx.lineTo(x + 13, y - 2); ctx.lineTo(x + 15, y + 11); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e9c33b';
      for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(x - 8 + k * 5.5, y - 3 + ((k % 2) * 5), 2.8, 0, 6.283); ctx.fill(); }
      ctx.fillStyle = '#fff0a0'; ctx.beginPath(); ctx.arc(x - 6, y - 5, 1.6, 0, 6.283); ctx.fill();
    } else if (r.rtype === 'stone') {
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x, y + 11, 15, 5, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#8d949b'; ctx.beginPath(); ctx.moveTo(x - 15, y + 11); ctx.lineTo(x - 11, y - 5); ctx.lineTo(x - 2, y - 12); ctx.lineTo(x + 8, y - 8); ctx.lineTo(x + 15, y + 3); ctx.lineTo(x + 13, y + 11); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#b3bac1'; ctx.beginPath(); ctx.moveTo(x - 9, y - 3); ctx.lineTo(x - 2, y - 10); ctx.lineTo(x + 4, y - 6); ctx.lineTo(x - 2, y + 1); ctx.closePath(); ctx.fill();
    } else if (r.rtype === 'fish') {
      const bob = Math.sin(time * 2 + r.id) * 2;
      ctx.strokeStyle = 'rgba(200,235,255,0.5)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(x, y + bob, 13, 6, 0, 0, 6.283); ctx.stroke();
      ctx.fillStyle = '#a9d6ea'; ctx.beginPath(); ctx.ellipse(x + 2, y + bob, 6, 2.8, 0, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x - 4, y + bob); ctx.lineTo(x - 9, y + bob - 3); ctx.lineTo(x - 9, y + bob + 3); ctx.closePath(); ctx.fill();
    } else if (r.rtype === 'carcass') {
      ctx.fillStyle = '#6d4a33'; ctx.beginPath(); ctx.ellipse(x, y + 2, 11, 6, 0.2, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#c9a07a'; ctx.beginPath(); ctx.ellipse(x + 3, y + 2, 5, 3, 0.2, 0, 6.283); ctx.fill();
    }
    ctx.restore();
  }
  _relic(ctx, r, time, g) {
    const x = r.x, y = r.y;
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(x, y + 10, 11, 4, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = '#d8b44a'; ctx.beginPath(); ctx.moveTo(x - 8, y + 9); ctx.lineTo(x - 6, y - 9); ctx.lineTo(x, y - 15); ctx.lineTo(x + 6, y - 9); ctx.lineTo(x + 8, y + 9); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe89a'; ctx.beginPath(); ctx.arc(x, y - 3, 3.4, 0, 6.283); ctx.fill();
    if (r.holder != null) { ctx.strokeStyle = g.players[r.holder].color.light; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, y + 9, 14, 6, 0, 0, 6.283); ctx.stroke(); }
    else if (r.claimPid != null) { ctx.strokeStyle = '#fff3c0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 16 + Math.sin(time * 6) * 2, 0, 6.283); ctx.stroke(); }
  }
  _animal(ctx, a, time) {
    const x = a.x, y = a.y, def = ANIMALS[a.atype];
    const col = a.atype === 'deer' ? '#a97c4c' : a.atype === 'boar' ? '#5b4638' : '#7a7f86';
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x, y + 6, 12, 4.5, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x, y, 11, 6, 0, 0, 6.283); ctx.fill();
    ctx.beginPath(); ctx.arc(x + Math.cos(a.facing) * 9, y + Math.sin(a.facing) * 5 - 2, 4.2, 0, 6.283); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(x - 7, y + 3, 2, 5); ctx.fillRect(x + 5, y + 3, 2, 5);
    if (a.atype === 'deer') { ctx.strokeStyle = '#e6d3b0'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x + 9, y - 5); ctx.lineTo(x + 12, y - 11); ctx.moveTo(x + 11, y - 8); ctx.lineTo(x + 15, y - 9); ctx.stroke(); }
    if (a.hp < a.maxHp) this._hpBar(ctx, x, y - 16, 22, a.hp / a.maxHp, '#c94a3a');
    void def; void time;
  }

  // ---------- buildings ----------
  _building(ctx, app, b, time) {
    const g = app.g, def = BUILDINGS[b.type], p = g.players[b.owner];
    const cx = b.x, cy = b.y, S = b.size * TS, half = S / 2;
    ctx.save();
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(cx + 3, cy + half - 2, half * 0.95, half * 0.34, 0, 0, 6.283); ctx.fill();
    ctx.translate(cx, cy);
    if (b.type === 'farm') {
      ctx.fillStyle = '#7a5a34'; ctx.fillRect(-half + 2, -half + 2, S - 4, S - 4);
      const rows = 5;
      for (let k = 0; k < rows; k++) {
        ctx.fillStyle = b.food > 0 ? (b.food / (def.farm.food * 1.5) > 0.4 ? '#7fae3a' : '#a6a044') : '#8d7a55';
        ctx.fillRect(-half + 6, -half + 6 + k * ((S - 12) / rows), S - 12, 4);
      }
      ctx.strokeStyle = 'rgba(60,40,20,0.6)'; ctx.lineWidth = 2; ctx.strokeRect(-half + 2, -half + 2, S - 4, S - 4);
    } else if (WALL_TYPES.has(b.type)) {
      const stone = b.type !== 'palisade';
      ctx.fillStyle = stone ? (b.type === 'gate' ? '#6b4a2c' : '#8f8f8c') : '#8a6234';
      ctx.fillRect(-half + 3, -half + 4, S - 6, S - 8);
      ctx.fillStyle = stone ? '#b0b0ac' : '#a87a45';
      ctx.fillRect(-half + 3, -half + 4, S - 6, 5);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1;
      for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(-half + 3 + k * (S - 6) / 4, -half + 4); ctx.lineTo(-half + 3 + k * (S - 6) / 4, half - 4); ctx.stroke(); }
      if (b.type === 'gate') { ctx.fillStyle = p.color.main; ctx.fillRect(-half + 8, -half + 10, S - 16, 3); ctx.fillStyle = '#3a2818'; ctx.fillRect(-4, -half + 9, 8, S - 14); }
    } else if (b.type === 'dock') {
      ctx.fillStyle = '#8b643a'; ctx.fillRect(-half + 4, -half + 4, S - 8, S - 8);
      ctx.strokeStyle = 'rgba(50,30,10,0.55)'; ctx.lineWidth = 1.5;
      for (let k = 1; k < 6; k++) { ctx.beginPath(); ctx.moveTo(-half + 4 + k * (S - 8) / 6, -half + 4); ctx.lineTo(-half + 4 + k * (S - 8) / 6, half - 4); ctx.stroke(); }
      ctx.fillStyle = '#d9c9a0'; ctx.fillRect(-half + 12, -half + 12, 18, 12);
    } else {
      // generic buildings
      const palette = this._palette(b.type);
      const wHalf = half * 0.82, hHalf = half * 0.74;
      const wallH = b.type === 'town_center' || b.type === 'castle' || b.type === 'wonder' ? hHalf * 1.25 : hHalf;
      // walls
      ctx.fillStyle = palette.wall; ctx.fillRect(-wHalf, -hHalf + 8, wHalf * 2, wallH + hHalf - 8);
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(-wHalf, -hHalf + 8, wHalf * 2, 5);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.5; ctx.strokeRect(-wHalf, -hHalf + 8, wHalf * 2, wallH + hHalf - 8);
      if (b.type === 'town_center') {
        // side towers
        for (const sx of [-wHalf - 2, wHalf - 12]) {
          ctx.fillStyle = palette.wall2; ctx.fillRect(sx, -hHalf - 6, 14, hHalf * 2 + 6);
          ctx.fillStyle = p.color.dark; ctx.beginPath(); ctx.moveTo(sx - 3, -hHalf - 6); ctx.lineTo(sx + 7, -hHalf - 24); ctx.lineTo(sx + 17, -hHalf - 6); ctx.closePath(); ctx.fill();
        }
        // central keep
        ctx.fillStyle = palette.wall2; ctx.fillRect(-18, -hHalf - 18, 36, hHalf + 26);
        ctx.fillStyle = p.color.main; ctx.beginPath(); ctx.moveTo(-23, -hHalf - 18); ctx.lineTo(0, -hHalf - 40); ctx.lineTo(23, -hHalf - 18); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#2d2118'; ctx.fillRect(-6, -6, 12, 18);
        // flag
        ctx.strokeStyle = '#3a2a18'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -hHalf - 40); ctx.lineTo(0, -hHalf - 58); ctx.stroke();
        const wave = Math.sin(time * 3.4 + b.id) * 2.2;
        ctx.fillStyle = p.color.light; ctx.beginPath(); ctx.moveTo(0, -hHalf - 58); ctx.quadraticCurveTo(8, -hHalf - 55 + wave, 15 + wave, -hHalf - 52); ctx.quadraticCurveTo(8, -hHalf - 50 + wave, 0, -hHalf - 46); ctx.closePath(); ctx.fill();
      } else if (b.type === 'castle' || b.type === 'wonder' || b.type === 'fortified_tower' || b.type === 'watchtower') {
        const tw = b.type === 'watchtower' ? 14 : b.type === 'fortified_tower' ? 20 : 26;
        const th = b.type === 'watchtower' ? 26 : b.type === 'fortified_tower' ? 34 : 38;
        ctx.fillStyle = palette.wall2; ctx.fillRect(-tw, -hHalf - th + 8, tw * 2, th + hHalf);
        // battlements
        ctx.fillStyle = palette.wall; const n = 4, bw = (tw * 2) / (n * 2 - 1);
        for (let k = 0; k < n; k++) ctx.fillRect(-tw + k * bw * 2, -hHalf - th + 8, bw, 6);
        ctx.fillStyle = p.color.main; ctx.fillRect(-tw + 4, -hHalf - th + 20, tw * 2 - 8, 4);
        ctx.fillStyle = '#231a12'; ctx.fillRect(-4, -6, 8, 12);
        if (b.type === 'wonder') { ctx.fillStyle = p.color.light; ctx.beginPath(); ctx.arc(0, -hHalf - th - 2, 7, 0, 6.283); ctx.fill(); }
      } else if (b.type === 'mill') {
        // mill tower with turning sails
        ctx.fillStyle = palette.wall2; ctx.fillRect(-wHalf * 0.64, -hHalf - 14, wHalf * 1.28, hHalf + 20);
        ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.5; ctx.strokeRect(-wHalf * 0.64, -hHalf - 14, wHalf * 1.28, hHalf + 20);
        ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(-wHalf * 0.64, -hHalf - 14, wHalf * 1.28, 5);
        ctx.fillStyle = p.color.dark; ctx.beginPath(); ctx.moveTo(-wHalf * 0.82, -hHalf - 14); ctx.lineTo(0, -hHalf - 36); ctx.lineTo(wHalf * 0.82, -hHalf - 14); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#2d2118'; ctx.fillRect(-4.5, 4, 9, 14);
        ctx.fillStyle = '#e9d8b0'; ctx.fillRect(-4, -hHalf + 4, 8, 7);
        const ang = time * 0.85 + b.id;
        ctx.save(); ctx.translate(0, -hHalf - 4); ctx.rotate(ang);
        for (let k = 0; k < 4; k++) {
          ctx.rotate(Math.PI / 2);
          ctx.fillStyle = '#f2e7cb'; ctx.fillRect(2.5, -2.4, 23, 4.8);
          ctx.fillStyle = 'rgba(120,90,40,0.5)'; ctx.fillRect(2.5, -2.4, 23, 1.5);
          ctx.strokeStyle = 'rgba(60,40,20,0.55)'; ctx.lineWidth = 1; ctx.strokeRect(2.5, -2.4, 23, 4.8);
        }
        ctx.fillStyle = '#5a3f22'; ctx.beginPath(); ctx.arc(0, 0, 4.2, 0, 6.283); ctx.fill();
        ctx.restore();
      } else if (b.type === 'house' || b.type === 'market' || b.type === 'blacksmith' || b.type === 'storehouse') {
        const roofC = b.type === 'market' ? p.color.main : p.color.dark;
        ctx.fillStyle = roofC; ctx.beginPath(); ctx.moveTo(-wHalf - 5, -hHalf + 10); ctx.lineTo(0, -hHalf - 14); ctx.lineTo(wHalf + 5, -hHalf + 10); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.moveTo(-wHalf - 5, -hHalf + 10); ctx.lineTo(0, -hHalf - 14); ctx.lineTo(0, -hHalf + 10); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#2d2118'; ctx.fillRect(-4, 8, 8, 10);
        if (b.type === 'market') { ctx.fillStyle = '#e9d8b0'; ctx.fillRect(-wHalf + 3, 4, 8, 6); ctx.fillStyle = '#c94a3a'; ctx.fillRect(wHalf - 12, 4, 9, 6); }
      } else {
        // wide roof halls (barracks, ranges, stable, workshop, mill, camps, dock houses)
        ctx.fillStyle = p.color.dark; ctx.beginPath(); ctx.moveTo(-wHalf - 4, -hHalf + 9); ctx.lineTo(-wHalf + 6, -hHalf - 12); ctx.lineTo(wHalf - 6, -hHalf - 12); ctx.lineTo(wHalf + 4, -hHalf + 9); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.beginPath(); ctx.moveTo(-wHalf + 6, -hHalf - 12); ctx.lineTo(wHalf - 6, -hHalf - 12); ctx.lineTo(wHalf - 2, -hHalf - 4); ctx.lineTo(-wHalf + 2, -hHalf - 4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = p.color.main; ctx.fillRect(-wHalf, -hHalf + 9, wHalf * 2, 3.5);
        ctx.fillStyle = '#2d2118'; ctx.fillRect(-5, 6, 10, 12);
        if (b.type === 'stable') { ctx.fillStyle = '#d9c9a0'; ctx.fillRect(-wHalf + 4, 2, 9, 8); ctx.fillRect(wHalf - 13, 2, 9, 8); }
        if (b.type === 'siege_workshop') { ctx.strokeStyle = '#d9c9a0'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(wHalf - 6, 6, 6, 0, 6.283); ctx.stroke(); }
        if (b.type === 'lumber_camp') { ctx.fillStyle = '#9a6d3a'; ctx.fillRect(-wHalf - 2, 2, 6, 16); ctx.beginPath(); ctx.arc(-wHalf + 1, 18, 3, 0, 6.283); ctx.fill(); }
      }
    }
    // construction state
    if (!b.done) {
      ctx.globalAlpha = 0.88;
      ctx.strokeStyle = '#ffe9a8'; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.6;
      ctx.strokeRect(-half + 2, -half + 2, S - 4, S - 4); ctx.setLineDash([]);
      // scaffold poles
      ctx.strokeStyle = 'rgba(190,150,90,0.8)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-half + 5, half - 4); ctx.lineTo(-half + 5, -half + 6); ctx.moveTo(half - 5, half - 4); ctx.lineTo(half - 5, -half + 6); ctx.stroke();
      this._hpBar(ctx, 0, half + 8, S - 10, b.progress, '#f0c05a');
      ctx.globalAlpha = 1;
    } else if (b.hp < b.maxHp) {
      this._hpBar(ctx, 0, -half - 8, S - 8, b.hp / b.maxHp, p.color.main);
    }
    if (b.done && SMOKE_TYPES.has(b.type)) this._smoke(ctx, b, half, time);
    if (b.research) { this._ring(ctx, 0, -half - 18, b.research.progress, '#f0c05a'); const im = iconImg('research'); if (im.complete && im.naturalWidth) { ctx.globalAlpha = 0.95; ctx.drawImage(im, -8, -half - 35, 16, 16); ctx.globalAlpha = 1; } }
    if (b.advance) { this._ring(ctx, 0, -half - 18, b.advance.progress, '#8be07f'); const im = iconImg('ageup'); if (im.complete && im.naturalWidth) { ctx.globalAlpha = 0.95; ctx.drawImage(im, -8, -half - 35, 16, 16); ctx.globalAlpha = 1; } }
    if (b.type === 'watchtower' || b.type === 'fortified_tower' || b.type === 'castle' || b.type === 'town_center') {
      if (b.cd != null && b.done && b.atk > 0) { ctx.fillStyle = 'rgba(255,220,140,0.12)'; ctx.beginPath(); ctx.arc(0, -half * 0.3, 2, 0, 6.283); ctx.fill(); }
    }
    ctx.restore();
  }
  _palette(type) {
    const P = {
      town_center: { wall: '#c9b28b', wall2: '#b39a73' }, house: { wall: '#d6c29c', wall2: '#c0a982' }, storehouse: { wall: '#b89a70', wall2: '#a3865e' },
      mill: { wall: '#d2bd96', wall2: '#b8a178' }, lumber_camp: { wall: '#a67c4e', wall2: '#8e673e' }, mining_camp: { wall: '#9c948a', wall2: '#867e74' },
      market: { wall: '#d8c49a', wall2: '#c2ac82' }, barracks: { wall: '#b5a58a', wall2: '#9c8c72' }, archery_range: { wall: '#c0aa84', wall2: '#a8926c' },
      stable: { wall: '#b3916a', wall2: '#987753' }, siege_workshop: { wall: '#a89880', wall2: '#8f806a' }, blacksmith: { wall: '#97928c', wall2: '#7f7a74' },
      castle: { wall: '#b4b0a8', wall2: '#99958e' }, watchtower: { wall: '#a8a39b', wall2: '#8d8880' }, fortified_tower: { wall: '#b8b3aa', wall2: '#9b968e' },
      wonder: { wall: '#d4c197', wall2: '#bba57b' },
    };
    return P[type] || { wall: '#c2ad88', wall2: '#a8926c' };
  }
  _ring(ctx, x, y, p, color) {
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, 8, 0, 6.283); ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 8, -Math.PI / 2, -Math.PI / 2 + 6.283 * Math.max(0, Math.min(1, p))); ctx.stroke();
  }
  _hpBar(ctx, x, y, w, frac, color) {
    frac = Math.max(0, Math.min(1, frac));
    ctx.fillStyle = 'rgba(6,10,16,0.7)'; rrect(ctx, x - w / 2 - 1, y - 1, w + 2, 5.6, 2.6); ctx.fill();
    if (frac <= 0) return;
    ctx.fillStyle = frac > 0.55 ? (color || '#5fc45a') : frac > 0.28 ? '#e0a72e' : '#d8403a';
    rrect(ctx, x - w / 2, y, Math.max(2, w * frac), 3.6, 1.8); ctx.fill();
  }
  // chimney smoke: a few soft puffs that rise and fade (building-local coordinates)
  _smoke(ctx, b, half, time) {
    const seed = (b.id % 17) * 0.37;
    const big = b.type === 'town_center' || b.type === 'castle' || b.type === 'wonder';
    const ox = big ? half * 0.42 : half * 0.3, oy = big ? -half - 30 : -half - 12;
    for (let k = 0; k < 3; k++) {
      const ph = (((time * 0.5 + seed + k / 3) % 1) + 1) % 1;
      const r = 2.4 + ph * 4.2;
      ctx.fillStyle = 'rgba(238,232,220,' + (0.32 * (1 - ph)).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(ox + Math.sin(ph * 5 + seed * 9 + k) * 4 * ph + ph * 5, oy - ph * 26, r, 0, 6.283); ctx.fill();
    }
  }

  // ---------- units ----------
  _unit(ctx, app, u, time) {
    const g = app.g, p = g.players[u.owner], def = UNITS[u.type];
    const col = p.color, x = u.x, y = u.y;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(x, y + 8, u.radius + 3, (u.radius + 3) * 0.45, 0, 0, 6.283); ctx.fill();
    ctx.translate(x, y);
    const bob = u.working ? Math.sin(time * 9 + u.animT * 3) * 1.6 : Math.sin(time * 2.2 + u.animT) * 0.6;
    const fx = Math.cos(u.facing), fy = Math.sin(u.facing);
    if (SHIP_CLASS.has(u.type)) {
      const s = u.type === 'advanced_warship' ? 1.3 : u.type === 'transport_ship' || u.type === 'trade_ship' ? 1.15 : 1;
      const rock = Math.sin(time * 1.8 + u.animT) * 0.06;
      ctx.rotate(rock);
      ctx.fillStyle = '#6b4a2a'; ctx.beginPath(); ctx.moveTo(-18 * s, 0); ctx.lineTo(-10 * s, 8 * s); ctx.lineTo(12 * s, 8 * s); ctx.lineTo(19 * s, 0); ctx.lineTo(12 * s, -5 * s); ctx.lineTo(-11 * s, -5 * s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8a6238'; ctx.fillRect(-12 * s, -2 * s, 26 * s, 3 * s);
      ctx.strokeStyle = '#3a2a18'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -4 * s); ctx.lineTo(0, -24 * s); ctx.stroke();
      ctx.fillStyle = u.type === 'warship' || u.type === 'advanced_warship' ? col.main : '#efe6d0';
      ctx.beginPath(); ctx.moveTo(1, -23 * s); ctx.lineTo(14 * s, -8 * s); ctx.lineTo(1, -7 * s); ctx.closePath(); ctx.fill();
      if (u.type === 'warship' || u.type === 'advanced_warship') { ctx.fillStyle = col.light; ctx.fillRect(-7 * s, -10 * s, 5 * s, 6 * s); ctx.fillStyle = '#d9c9a0'; ctx.beginPath(); ctx.arc(9 * s, -2 * s, 2.6, 0, 6.283); ctx.fill(); }
      if (u.type === 'fishing_boat' && u.carry.amount > 0) { ctx.fillStyle = '#9ad6ea'; ctx.beginPath(); ctx.arc(-8 * s, -8 * s, 3, 0, 6.283); ctx.fill(); }
      if (u.type === 'transport_ship' && u.cargo.length) { ctx.fillStyle = col.light; for (let k = 0; k < Math.min(4, u.cargo.length); k++) { ctx.beginPath(); ctx.arc(-9 * s + k * 6 * s, -7 * s, 2.3, 0, 6.283); ctx.fill(); } }
      this._unitHp(ctx, u, def, 0, -30 * s);
      ctx.restore(); return;
    }
    if (u.type === 'trade_cart' || u.type === 'trade_ship') {
      ctx.rotate(u.facing);
      ctx.fillStyle = '#9a723e'; ctx.fillRect(-13, -7, 24, 14);
      ctx.fillStyle = '#6d4f2a'; ctx.fillRect(-13, -7, 24, 4);
      ctx.fillStyle = '#2d2118'; ctx.beginPath(); ctx.arc(-7, 8, 4, 0, 6.283); ctx.fill(); ctx.beginPath(); ctx.arc(8, 8, 4, 0, 6.283); ctx.fill();
      ctx.fillStyle = col.main; ctx.fillRect(-3, -10, 8, 5);
      ctx.fillStyle = '#e0a72e'; ctx.beginPath(); ctx.arc(8, -3, 3, 0, 6.283); ctx.fill();
      this._unitHp(ctx, u, def, 0, -20);
      ctx.restore(); return;
    }
    const rider = def.cls === 'cavalry' && u.type !== 'villager';
    const siege = def.cls === 'siege';
    if (rider) {
      // horse
      ctx.save(); ctx.rotate(u.facing);
      ctx.fillStyle = u.type === 'heavy_cavalry' ? '#4d3b2b' : u.type === 'scout' ? '#c9a77a' : '#8a6a48';
      ctx.beginPath(); ctx.ellipse(0, 0, 15, 8, 0, 0, 6.283); ctx.fill();
      ctx.beginPath(); ctx.ellipse(13, -5, 5.5, 4.5, 0.5, 0, 6.283); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(-9, 5, 2.5, 7); ctx.fillRect(7, 5, 2.5, 7);
      ctx.fillStyle = col.dark; ctx.fillRect(-14, -9, 10, 5);
      ctx.restore();
      // rider
      ctx.fillStyle = col.main; ctx.beginPath(); ctx.arc(0, -8 + bob * 0.4, 6, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#e8c9a0'; ctx.beginPath(); ctx.arc(0, -15 + bob * 0.4, 3.4, 0, 6.283); ctx.fill();
      ctx.fillStyle = rider && (def.range > 0) ? '#d9c9a0' : col.light;
      ctx.beginPath(); ctx.arc(0, -17 + bob * 0.4, 3.8, Math.PI, 0); ctx.fill();
    } else if (siege) {
      ctx.rotate(u.facing);
      ctx.fillStyle = '#7a5a32'; ctx.fillRect(-14, -8, 28, 14);
      ctx.fillStyle = '#5a3f22'; ctx.fillRect(-14, -8, 28, 4);
      ctx.fillStyle = '#2d2118'; ctx.beginPath(); ctx.arc(-8, 8, 5, 0, 6.283); ctx.fill(); ctx.beginPath(); ctx.arc(8, 8, 5, 0, 6.283); ctx.fill();
      ctx.fillStyle = col.dark; ctx.fillRect(-10, -12, 20, 5);
      if (u.type === 'catapult' || u.type === 'trebuchet') {
        ctx.strokeStyle = '#4a3420'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-2, -6); ctx.lineTo(u.cd < 0.5 ? 10 : -12, -20); ctx.stroke();
        ctx.fillStyle = '#8b8178'; ctx.beginPath(); ctx.arc(u.cd < 0.5 ? 10 : -12, -20, 3.4, 0, 6.283); ctx.fill();
      } else if (u.type === 'battering_ram') {
        ctx.fillStyle = '#3a2a18'; ctx.fillRect(6, -5, 14, 8); ctx.fillStyle = '#9aa3ab'; ctx.fillRect(18, -4, 4, 6);
      } else { ctx.fillStyle = col.main; ctx.fillRect(-12, -24, 24, 4); ctx.fillRect(-10, -24, 4, 14); ctx.fillRect(6, -24, 4, 14); }
    } else {
      // foot units
      const r = u.type === 'villager' ? 4.6 : 5.6;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath(); ctx.ellipse(-3, 8, 3, 2, 0, 0, 6.283); ctx.fill(); ctx.beginPath(); ctx.ellipse(3, 8, 3, 2, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = u.type === 'villager' ? '#c9a36b' : col.main;
      ctx.beginPath(); ctx.ellipse(0, 0 + bob * 0.25, r + 1, r + 2.2, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = u.type === 'villager' ? '#efe0c2' : col.dark;
      ctx.beginPath(); ctx.ellipse(0, -2 + bob * 0.25, r * 0.7, r * 0.8, 0, 0, 6.283); ctx.fill();
      // head
      ctx.fillStyle = '#e9c9a1'; ctx.beginPath(); ctx.arc(0, -r - 4 + bob * 0.4, 3.6, 0, 6.283); ctx.fill();
      // hat / helmet
      if (u.type === 'villager') { ctx.fillStyle = '#7a5a32'; ctx.beginPath(); ctx.ellipse(0, -r - 6 + bob * 0.4, 5.2, 2, 0, 0, 6.283); ctx.fill(); }
      else if (def.range > 0) { ctx.fillStyle = '#4d6b3a'; ctx.beginPath(); ctx.arc(0, -r - 6 + bob * 0.4, 3.9, Math.PI, 0); ctx.fill(); }
      else { ctx.fillStyle = '#b9c0c8'; ctx.beginPath(); ctx.arc(0, -r - 6 + bob * 0.4, 4, Math.PI, 0); ctx.fill(); ctx.fillStyle = col.light; ctx.fillRect(-4, -r - 6 + bob * 0.4, 8, 1.6); }
      // weapon / tool
      if (u.type === 'villager') {
        const swing = u.working ? Math.sin(time * 10 + u.animT * 4) * 0.9 : 0.2;
        ctx.save(); ctx.rotate(u.facing + swing); ctx.strokeStyle = '#6d4f2a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(14, -4); ctx.stroke();
        if (u.order && u.order.type === 'gather' && u.taskPhase === 'gathering') {
          ctx.fillStyle = u.resType === 'wood' ? '#b8bcc0' : u.resType === 'gold' ? '#ffd95a' : '#a9adb2';
          ctx.beginPath(); ctx.arc(15, -4, 2.4, 0, 6.283); ctx.fill();
        }
        ctx.restore();
        if (u.carry.amount > 2 && u.carry.type) {
          const cc = { food: '#d98a3a', wood: '#a2703c', gold: '#e8c23a', stone: '#9aa3ab' }[u.carry.type];
          ctx.fillStyle = cc; ctx.strokeStyle = '#20160d'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(9, -r - 12, 4, 0, 6.283); ctx.fill(); ctx.stroke();
        }
      } else if (def.range > 0) {
        ctx.strokeStyle = '#d9bd88'; ctx.lineWidth = 1.8; ctx.beginPath();
        ctx.arc(fx * 6, fy * 6 - 2, 7, u.facing - 1.0, u.facing + 1.0); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1; ctx.beginPath();
        ctx.moveTo(fx * 6 + Math.cos(u.facing - 1.0) * 7, fy * 6 - 2 + Math.sin(u.facing - 1.0) * 7); ctx.lineTo(fx * 6 + Math.cos(u.facing + 1.0) * 7, fy * 6 - 2 + Math.sin(u.facing + 1.0) * 7); ctx.stroke();
      } else {
        // melee weapon + shield
        ctx.save(); ctx.rotate(u.facing); ctx.strokeStyle = '#d7dde3'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(5, 2); ctx.lineTo(15, 2); ctx.stroke(); ctx.restore();
        ctx.fillStyle = col.dark; ctx.beginPath(); ctx.arc(-5, 1, 4.2, 0, 6.283); ctx.fill();
        ctx.fillStyle = col.light; ctx.beginPath(); ctx.arc(-5, 1, 1.8, 0, 6.283); ctx.fill();
      }
      if (u.hp < u.maxHp) this._unitHp(ctx, u, def, 0, -((def.cls === 'cavalry') ? 26 : 19));
      if (u.order && u.order.type === 'gather' && u.taskPhase === 'gathering' && Math.sin(time * 3 + u.animT) > 0.97) {
        const gi = iconImg({ food: 'food', wood: 'wood', gold: 'gold', stone: 'stone' }[u.resType] || 'check');
        if (gi.complete && gi.naturalWidth) { ctx.globalAlpha = 0.9; ctx.drawImage(gi, 5, -27, 13, 13); ctx.globalAlpha = 1; }
      }
    }
    if (rider && u.hp < u.maxHp) this._unitHp(ctx, u, def, 0, -28);
    if (u.garrison) { ctx.globalAlpha = 0.5; }
    ctx.restore();
  }
  _unitHp(ctx, u, def, x, y) {
    this._hpBar(ctx, x, y, def.cls === 'naval' ? 30 : def.cls === 'siege' ? 30 : 24, u.hp / u.maxHp, '#5fc45a');
  }

  // ---------- placement ghost ----------
  _ghost(ctx, app, time) {
    const g = app.g, pl = app.place, def = BUILDINGS[pl.btype];
    if (!def) return;
    const size = def.size;
    const hw = app.hoverWorld;
    const bx = Math.floor(hw.x / TS - (size % 2 === 0 ? 0.5 : 0) + 0.5 - 0.5), by = Math.floor(hw.y / TS - (size % 2 === 0 ? 0.5 : 0) + 0.5 - 0.5);
    const tx = Math.floor(hw.x / TS - (size - 1) / 2 + 0.5 - 0.5 + 0.0), ty = Math.floor(hw.y / TS - (size - 1) / 2);
    void bx; void by;
    const list = [];
    if (app.wallDrag && app.wallDrag.length) for (const t of app.wallDrag) list.push(t);
    else list.push({ x: tx, y: ty });
    for (const t of list) {
      const ok = g.canPlace(app.pid, pl.btype, t.x, t.y);
      ctx.fillStyle = ok ? 'rgba(120,230,120,0.32)' : 'rgba(255,90,70,0.36)';
      ctx.strokeStyle = ok ? 'rgba(160,255,150,0.9)' : 'rgba(255,120,100,0.9)';
      ctx.lineWidth = 2;
      for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
        ctx.fillRect((t.x + dx) * TS, (t.y + dy) * TS, TS, TS);
      }
      ctx.strokeRect(t.x * TS, t.y * TS, size * TS, size * TS);
      if (list.length === 1) {
        ctx.save(); ctx.globalAlpha = 0.72;
        ctx.translate((t.x + size / 2) * TS, (t.y + size / 2) * TS);
        const fake = { type: pl.btype, owner: app.pid, x: (t.x + size / 2) * TS, y: (t.y + size / 2) * TS, bx: t.x, by: t.y, size, done: true, hp: 1, maxHp: 1, progress: 1, food: 100, cd: 0, atk: 0, queue: [] };
        this._building(ctx, app, fake, time);
        ctx.restore();
      }
    }
  }

  // ============================================================ MINIMAP
  drawMinimap(app) {
    const g = app.g; if (!g) return;
    const c = this.mmc, W = this.mm.width, H = this.mm.height;
    if (!this.mmBase || this.mmBaseG !== g) {
      this._ensureTerrain(g);
      this.mmBase = this.terrainCv;
      this.mmBaseG = g;
    }
    c.clearRect(0, 0, W, H);
    c.imageSmoothingEnabled = true;
    c.drawImage(this.mmBase, 0, 0, W, H);
    if (!g.nationAt) {
      this._territoryData(g);
      if (this._terrTint && this._terrTintG === g) { c.save(); c.globalAlpha = 0.85; c.imageSmoothingEnabled = true; c.drawImage(this._terrTint, 0, 0, W, H); c.restore(); }
    }
    const sx = W / g.w, sy = H / g.h;
    const fog = g.fogEnabled ? g.fog[app.pid] : null;
    if (fog) {
      for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
        const f = fog[y * g.w + x];
        if (f === 2) continue;
        c.fillStyle = f === 0 ? 'rgba(4,7,6,0.96)' : 'rgba(6,9,10,0.42)';
        c.fillRect(x * sx, y * sy, sx + 0.5, sy + 0.5);
      }
    }
    // resources as tiny dots on explored land
    c.fillStyle = 'rgba(20,40,15,0.55)';
    for (const r of g.resources) {
      if (r.rtype !== 'tree' || (fog && fog[r.ty * g.w + r.tx] === 0)) continue;
      c.fillRect(r.tx * sx, r.ty * sy, Math.max(1, sx), Math.max(1, sy));
    }
    for (const rl of g.relics) {
      if (fog && fog[rl.ty * g.w + rl.tx] === 0) continue;
      c.fillStyle = '#ffe28a'; c.fillRect(rl.x / TS * sx - 1.5, rl.y / TS * sy - 1.5, 3.5, 3.5);
    }
    // buildings
    for (const b of g.buildings) {
      if (b.dead) continue;
      const ally = b.owner === app.pid || g.isAlly(app.pid, b.owner);
      if (fog && !ally) {
        const f = fog[b.by * g.w + b.bx] ?? 0;
        const f2 = fog[Math.min(g.h - 1, b.by + b.size - 1) * g.w + Math.min(g.w - 1, b.bx + b.size - 1)] ?? 0;
        if (f !== 2 && f2 !== 2) continue;
      }
      const p = g.players[b.owner];
      c.fillStyle = p.color.main;
      c.fillRect(b.bx * sx, b.by * sy, b.size * sx, b.size * sy);
      c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 1; c.strokeRect(b.bx * sx + 0.5, b.by * sy + 0.5, b.size * sx - 1, b.size * sy - 1);
    }
    // units
    for (const u of g.units) {
      if (u.dead || u.garrison) continue;
      const ally = u.owner === app.pid || g.isAlly(app.pid, u.owner);
      const tx = Math.floor(u.x / TS), ty = Math.floor(u.y / TS);
      if (fog && !ally && fog[ty * g.w + tx] !== 2) continue;
      const p = g.players[u.owner];
      c.fillStyle = ally ? p.color.light : p.color.main;
      c.fillRect(u.x / TS * sx - 1.3, u.y / TS * sy - 1.3, 2.8, 2.8);
    }
    // camera viewport
    const z = app.cam.zoom;
    const vw = this.cw / z, vh = this.ch / z;
    c.strokeStyle = '#fff6dc'; c.lineWidth = 1.6;
    c.strokeRect((app.cam.x - vw / 2) / TS * sx, (app.cam.y - vh / 2) / TS * sy, vw / TS * sx, vh / TS * sy);
  }
}

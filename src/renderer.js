// Canvas 2D renderer: terrain, resources, buildings, units, projectiles, effects, fog of war and minimap.
// Every visual is drawn procedurally with vector shapes; no external images are needed.
import { TS, T, UNITS, BUILDINGS, ANIMALS, RESOURCE_INFO, CIV_BY_ID } from './config.js';
import { buildTerrainCanvas } from './terrain.js';
import { drawBuildingArt } from './buildingart.js';
import { drawUnitArt } from './unitart.js';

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

// ---------- 3.0.0 battle readability helpers (pure, also covered by tools/battletest.mjs) ----------
// Health fill colour depends only on the health fraction, so selected, hovered, hit and damaged bars all read the same way.
export function hpColor(frac) {
  const f = Math.max(0, Math.min(1, Number(frac) || 0));
  return f > 0.55 ? '#62c95a' : f > 0.28 ? '#e2a52e' : '#dc4438';
}
// World-space health bars stay calm in large battles: only damaged, recently hit, selected or hovered objects show one.
export function shouldShowWorldHpBar({ hp, maxHp, selected = false, hovered = false, recentlyHit = false, showHp = true }) {
  if (!(Number(maxHp) > 0)) return false;
  if (selected || hovered) return true;
  if (!showHp) return false;
  return Number(hp) < Number(maxHp) || !!recentlyHit;
}
// Selection markers get thinner, dimmer and calmer as the group grows; a single or small group keeps the pulse.
export function selectionMarkerStyle(count) {
  const n = Math.max(0, Number(count) || 0);
  if (n <= 4) return { width: 2.3, alpha: 1, pulse: 1.1, fill: 0.11, barWidth: 28, barHeight: 4.6, targetLines: true };
  if (n <= 16) return { width: 2.0, alpha: 0.95, pulse: 0.45, fill: 0.08, barWidth: 26, barHeight: 4.2, targetLines: true };
  return { width: 1.6, alpha: 0.72, pulse: 0, fill: 0.05, barWidth: 24, barHeight: 3.8, targetLines: false };
}
export function formationGlyphShape(form) {
  return ['box', 'line', 'column', 'defensive', 'loose'].includes(form) ? form : 'box';
}
export function orderFxAlpha(ageMs, ttlMs = 2600) {
  const k = Math.max(0, Math.min(1, (Number(ageMs) || 0) / ttlMs));
  return { k, alpha: Math.max(0, (1 - k) * (1 - k * 0.35)) };
}

export class Renderer {
  constructor(canvas, minimap) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.mm = minimap; this.mmc = minimap.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cw = 0; this.ch = 0;
    this.g = null; this.seedShade = null; this.mmBase = null; this.mmT = 0;
    this._anim = new Map(); this._hitMem = new Map(); this._selIds = new Set(); this._currentZoom = 1;
    this.resize();
  }
  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cw = window.innerWidth; this.ch = window.innerHeight;
    this.canvas.width = Math.round(this.cw * this.dpr); this.canvas.height = Math.round(this.ch * this.dpr);
  }
  setGame(g) {
    this.g = g; this.mmBase = null; this.mmT = 0;
    this._anim = new Map(); this._hitMem = new Map(); this._selIds = new Set();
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
    ctx.fillStyle = '#0a1c30'; ctx.fillRect(0, 0, this.cw, this.ch);
    const z = app.cam.zoom;
    ctx.save();
    ctx.translate(this.cw / 2, this.ch / 2); ctx.scale(z, z); ctx.translate(-app.cam.x, -app.cam.y);
    const vx0 = app.cam.x - this.cw / 2 / z, vx1 = app.cam.x + this.cw / 2 / z;
    const vy0 = app.cam.y - this.ch / 2 / z, vy1 = app.cam.y + this.ch / 2 / z;
    const tx0 = Math.max(0, Math.floor(vx0 / TS) - 1), tx1 = Math.min(g.w - 1, Math.ceil(vx1 / TS) + 1);
    const ty0 = Math.max(0, Math.floor(vy0 / TS) - 1), ty1 = Math.min(g.h - 1, Math.ceil(vy1 / TS) + 1);
    const time = performance.now() / 1000;
    this._currentZoom = z;
    this._selIds = new Set((app.sel && app.sel.units) || []);
    // unit animation state for this frame (movement speed, attack pulse, rolled wheels), driven by real frame time
    const rdt = Math.min(0.1, Math.max(0.001, +dt || 0.016));
    this._updateAnim(g, time, rdt);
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

    // selection markers, target lines, order feedback and health bars in world space
    this._selection(ctx, app, time);
    this._targets(ctx, app, time);
    this._orderFx(ctx, app, time);
    // rally point markers (all own production buildings get a small pennant; the selected one gets a dashed line and a ring)
    {
      const selB = app.sel && app.sel.bId ? g.byId.get(app.sel.bId) : null;
      for (const rb of g.buildings) {
        if (rb.dead || rb.owner !== app.pid || !rb.rally) continue;
        this._rally(ctx, app, rb, time, z, rb === selB);
      }
    }
    // map pings: expanding rings in the sender's colour for six seconds
    if (g.pings && g.pings.length) {
      for (const pg of g.pings) {
        if (!pg || !(pg.pid >= 0) || !g.players[pg.pid]) continue;
        const age = g.time - pg.t; if (age < 0 || age > 6) continue;
        const k = age / 6, col = g.players[pg.pid].color.light;
        ctx.globalAlpha = Math.max(0, 1 - k);
        ctx.strokeStyle = col; ctx.lineWidth = 3 / z;
        ctx.beginPath(); ctx.arc(pg.x, pg.y, 14 + k * 46, 0, 6.283); ctx.stroke();
        ctx.beginPath(); ctx.arc(pg.x, pg.y, 6 + k * 20, 0, 6.283); ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    // hover highlight: a soft, consistent halo; the hover card in the HUD shows the full status
    if (app.hover && app.hover.id) {
      const h = app.hover, sel = app.sel && (app.sel.bId === h.id || (app.sel.units && app.sel.units.includes(h.id)));
      ctx.save();
      ctx.strokeStyle = sel ? 'rgba(255,235,180,0.8)' : 'rgba(255,244,214,0.66)'; ctx.lineWidth = (sel ? 2.2 : 1.7) / z;
      if (h.kind === 'building') {
        const half = h.size * TS / 2 + 2;
        ctx.setLineDash(sel ? [] : [6 / z, 4 / z]);
        ctx.strokeRect(h.x - half, h.y - half, half * 2, half * 2);
      } else if (h.kind === 'unit') {
        ctx.beginPath(); ctx.ellipse(h.x, h.y + h.radius * 0.65, h.radius + 7, (h.radius + 7) * 0.55, 0, 0, 6.283); ctx.stroke();
      }
      ctx.restore();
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
    // warm sun glow from the upper left, to tie the scene together
    if (!this._sun || this._sunW !== this.cw || this._sunH !== this.ch) {
      this._sunW = this.cw; this._sunH = this.ch;
      const sg = ctx.createRadialGradient(this.cw * 0.18, this.ch * 0.08, 0, this.cw * 0.18, this.ch * 0.08, Math.max(this.cw, this.ch) * 0.95);
      sg.addColorStop(0, 'rgba(255,232,170,0.12)'); sg.addColorStop(0.45, 'rgba(255,225,160,0.035)'); sg.addColorStop(1, 'rgba(255,225,160,0)');
      this._sun = sg;
    }
    ctx.fillStyle = this._sun; ctx.fillRect(0, 0, this.cw, this.ch);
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
    if (app.rallyPick && app.hoverWorld) {
      const p = this.toScreen(app, app.hoverWorld.x, app.hoverWorld.y);
      const mode = app.rallyPick.mode;
      ctx.strokeStyle = mode === 'defend' ? '#ffd27a' : mode === 'gather' ? '#9fe08a' : mode === 'guard' ? '#8cc8ff' : '#ffe9a8';
      ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.arc(p.x, p.y, 16, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(p.x - 10, p.y); ctx.lineTo(p.x + 10, p.y); ctx.moveTo(p.x, p.y - 10); ctx.lineTo(p.x, p.y + 10); ctx.stroke();
    }
  }

  // Subtle world-space rally marker: pennant on a small pole, a ring at the target and a dashed line from the building.
  _rally(ctx, app, b, time, z, selected) {
    const g = app.g, r = b.rally; if (!r) return;
    let px = r.x, py = r.y, target = null;
    if (r.type === 'gather' || r.type === 'guard') {
      const e = g.byId.get(r.targetId);
      if (e && !e.dead) { px = e.x; py = e.y; target = e; }
    } else if (r.type === 'army') {
      const a = g.armyById(r.armyId);
      if (a) { px = a.x; py = a.y; target = a; }
    }
    if (px == null || py == null) return;
    const p = g.players[b.owner];
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.6 + b.id * 0.7);
    ctx.save();
    ctx.globalAlpha = selected ? 1 : 0.72;
    if (selected) {
      const dx = px - b.x, dy = py - b.y, d = Math.hypot(dx, dy) || 1;
      const startR = b.size * TS * 0.5 + 2;
      if (d > startR + 4) {
        const sx = b.x + dx / d * startR, sy = b.y + dy / d * startR;
        ctx.setLineDash([7 / z, 6 / z]);
        ctx.lineWidth = 3.2 / z; ctx.strokeStyle = 'rgba(10,16,24,0.45)';
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(px, py); ctx.stroke();
        ctx.lineWidth = 1.6 / z; ctx.strokeStyle = p.color.light;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(px, py); ctx.stroke();
        ctx.setLineDash([]);
      }
      if (r.type === 'guard' && target && target.kind === 'building') {
        const half = target.size * TS / 2 + 3;
        ctx.setLineDash([6 / z, 5 / z]); ctx.strokeStyle = p.color.light; ctx.lineWidth = 2 / z;
        ctx.strokeRect(px - half, py - half, half * 2, half * 2); ctx.setLineDash([]);
      } else if (r.type === 'defend') {
        ctx.strokeStyle = 'rgba(255,233,168,' + (0.4 + 0.3 * pulse).toFixed(3) + ')'; ctx.lineWidth = 2 / z;
        ctx.setLineDash([5 / z, 5 / z]); ctx.beginPath(); ctx.arc(px, py, 34, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
      } else if (r.type === 'gather') {
        ctx.strokeStyle = 'rgba(255,233,168,' + (0.45 + 0.3 * pulse).toFixed(3) + ')'; ctx.lineWidth = 2 / z;
        ctx.beginPath(); ctx.arc(px, py, 18, 0, 6.283); ctx.stroke();
      } else if (r.type === 'army') {
        ctx.strokeStyle = p.color.light; ctx.lineWidth = 2 / z;
        ctx.beginPath(); ctx.arc(px, py, 15 + pulse * 2, 0, 6.283); ctx.stroke();
      }
    }
    // base ring and shadow
    ctx.fillStyle = 'rgba(12,18,26,0.45)';
    ctx.beginPath(); ctx.ellipse(px, py + 1, 8, 3.4, 0, 0, 6.283); ctx.fill();
    ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = (selected ? 1.8 : 1.4) / z;
    ctx.beginPath(); ctx.arc(px, py, 6 + pulse * 1.2, 0, 6.283); ctx.stroke();
    // pole and pennant
    const topY = py - (selected ? 22 : 17) - pulse * 1.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(12,18,26,0.7)'; ctx.lineWidth = 3.2 / z;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, topY); ctx.stroke();
    ctx.strokeStyle = '#f6e7bd'; ctx.lineWidth = 1.4 / z;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, topY); ctx.stroke();
    const fw = selected ? 15 : 11, fh = selected ? 10 : 8;
    ctx.fillStyle = p.color.main;
    ctx.beginPath(); ctx.moveTo(px, topY); ctx.lineTo(px + fw, topY + fh * 0.5); ctx.lineTo(px, topY + fh); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#fff3cf'; ctx.lineWidth = 1.2 / z; ctx.stroke();
    ctx.restore();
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
          if (hs % 5 >= 2) continue;
          const ph = time * 1.05 + tx * 0.8 + ty * 1.5 + r1 * 6.28;
          const oy = 6 + r2 * 20 + Math.sin(ph) * 2.2;
          const ox = 3 + r1 * 9;
          const len = 8 + r3 * 13;
          ctx.strokeStyle = 'rgba(205,232,250,' + (0.09 + r2 * 0.09).toFixed(3) + ')'; ctx.lineWidth = 1.2 + r3 * 0.5;
          ctx.beginPath(); ctx.moveTo(x + ox, y + oy);
          if (r3 > 0.6) {
            // long shallow swell
            ctx.bezierCurveTo(x + ox + len * 0.3, y + oy - 3.2, x + ox + len * 0.7, y + oy + 2.6, x + ox + len, y + oy - 0.6);
          } else if (r3 > 0.25) {
            // short double ripple
            ctx.quadraticCurveTo(x + ox + len * 0.25, y + oy - 2.8, x + ox + len * 0.5, y + oy);
            ctx.quadraticCurveTo(x + ox + len * 0.75, y + oy + 2.8, x + ox + len, y + oy);
          } else {
            // tiny crest
            ctx.quadraticCurveTo(x + ox + len * 0.5, y + oy - 3.4, x + ox + len * 0.9, y + oy + 0.4);
          }
          ctx.stroke();
          if (dense && r1 > 0.72) {
            ctx.fillStyle = 'rgba(255,255,255,0.09)';
            ctx.fillRect(x + 6 + r3 * 14, y + 22 + Math.sin(ph * 0.8 + r1 * 4) * 2, 6 + r2 * 6, 1.3);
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
    // Realm colour wash and rim, painted at low resolution and enlarged with smoothing: the tint and the
    // dark rim around each realm fade in and out softly instead of stepping along tile edges.
    const lut = [];
    for (const p of g.players) { const c = p.color.main; lut.push([parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]); }
    const tintCv = this._terrTint && this._terrTint.width === g.w && this._terrTint.height === g.h ? this._terrTint : document.createElement('canvas');
    tintCv.width = g.w; tintCv.height = g.h;
    const tctx = tintCv.getContext('2d');
    const img = tctx.createImageData(g.w, g.h), d = img.data;
    for (let i = 0; i < n; i++) {
      const o = own[i]; if (o === 255 || !lut[o]) continue;
      d[i * 4] = lut[o][0]; d[i * 4 + 1] = lut[o][1]; d[i * 4 + 2] = lut[o][2]; d[i * 4 + 3] = 44;
    }
    tctx.putImageData(img, 0, 0);
    // rim mask at double tile resolution (2x2 cells per tile) so the soft edge stays about one tile wide
    const ew = g.w * 2, eh = g.h * 2;
    const edgeCv = this._terrEdge && this._terrEdge.width === ew && this._terrEdge.height === eh ? this._terrEdge : document.createElement('canvas');
    edgeCv.width = ew; edgeCv.height = eh;
    const ectx = edgeCv.getContext('2d');
    const eimg = ectx.createImageData(ew, eh), ed = eimg.data;
    for (let ty = 0; ty < g.h; ty++) for (let tx = 0; tx < g.w; tx++) {
      const i = ty * g.w + tx, o = own[i];
      if (o === 255) continue;
      const diff = (tx > 0 && own[i - 1] !== o) || (tx < g.w - 1 && own[i + 1] !== o) || (ty > 0 && own[i - g.w] !== o) || (ty < g.h - 1 && own[i + g.w] !== o)
        || tx === 0 || ty === 0 || tx === g.w - 1 || ty === g.h - 1;
      if (!diff) continue;
      for (let yy = 0; yy < 2; yy++) for (let xx = 0; xx < 2; xx++) {
        const k = ((ty * 2 + yy) * ew + tx * 2 + xx) * 4;
        ed[k] = 10; ed[k + 1] = 16; ed[k + 2] = 12; ed[k + 3] = 132;
      }
    }
    ectx.putImageData(eimg, 0, 0);
    this._terrTint = tintCv; this._terrEdge = edgeCv;
    this._terrG = g; this._terrTintG = g; this._terrOwners = own; this._terrStamp = stamp;
    return own;
  }
  _territory(app, tx0, tx1, ty0, ty1) {
    const g = app.g, ctx = this.ctx, w = g.w, h = g.h;
    this._territoryData(g);
    ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    if (this._terrTint) { ctx.globalAlpha = 1; ctx.drawImage(this._terrTint, 0, 0, w * TS, h * TS); }
    if (this._terrEdge) { ctx.globalAlpha = 0.62; ctx.drawImage(this._terrEdge, 0, 0, w * TS, h * TS); }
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
      ctx.font = "700 13px 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif";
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
      ctx.font = "700 13px 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif";
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillText(label, x + 29.5, 1.3);
      ctx.fillStyle = '#fff6dc'; ctx.fillText(label, x + 29, 0.5);
      // age badge
      const ax = x + bw - 15;
      ctx.fillStyle = '#0e1c33'; ctx.beginPath(); ctx.arc(ax, 0, 9.6, 0, 6.283); ctx.fill();
      ctx.strokeStyle = '#f0c96a'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(ax, 0, 9.6, 0, 6.283); ctx.stroke();
      ctx.font = "700 11px 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif"; ctx.textAlign = 'center'; ctx.fillStyle = '#f6d98a';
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
        d[i * 4] = 9; d[i * 4 + 1] = 13; d[i * 4 + 2] = 22;
        d[i * 4 + 3] = f === 2 ? 0 : f === 0 ? 250 : 130;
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
      const sc = 0.9 + (r.id % 7) * 0.042;
      const sway = Math.sin(time * 1.15 + r.id) * 1.1;
      const cx = x + sway * 0.4;
      const blob = (bx, by, br) => { ctx.moveTo(bx + br, by); ctx.arc(bx, by, br, 0, 6.283); };
      // soft ground shadow cast to the lower right
      ctx.fillStyle = 'rgba(8,14,6,0.32)';
      ctx.beginPath(); ctx.ellipse(x + 5 * sc, y + 9 * sc, 13 * sc, 5 * sc, 0, 0, 6.283); ctx.fill();
      if (sh === 3) {
        // pine: tapered trunk, four needle tiers with a sunlit left edge and a shaded right
        ctx.fillStyle = '#5d3c20'; ctx.fillRect(x - 2.4, y + 1, 4.8, 9 * sc);
        ctx.fillStyle = 'rgba(20,10,4,0.38)'; ctx.fillRect(x + 0.6, y + 1, 1.8, 9 * sc);
        const tiers = [[-4.5, 11.5, '#173d22', '#2c6835'], [-12, 9.0, '#1c4727', '#357540'], [-19, 6.6, '#23532c', '#428647'], [-25.5, 4.2, '#2b6132', '#529a53']];
        for (const [ty0, tw, dark, lit] of tiers) {
          const bx = cx + sway * 0.35;
          ctx.fillStyle = dark; ctx.beginPath();
          ctx.moveTo(bx - tw * sc, y + (ty0 + 9.5) * sc);
          ctx.quadraticCurveTo(bx - tw * 0.4 * sc, y + (ty0 + 7.2) * sc, bx + sway * 0.5, y + ty0 * sc);
          ctx.quadraticCurveTo(bx + tw * 0.4 * sc, y + (ty0 + 7.2) * sc, bx + tw * sc, y + (ty0 + 9.5) * sc);
          ctx.lineTo(bx + tw * 0.5 * sc, y + (ty0 + 10.8) * sc); ctx.lineTo(bx - tw * 0.5 * sc, y + (ty0 + 10.8) * sc);
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = lit; ctx.beginPath();
          ctx.moveTo(bx + sway * 0.5, y + ty0 * sc);
          ctx.quadraticCurveTo(bx - tw * 0.26 * sc, y + (ty0 + 6.8) * sc, bx - tw * 0.66 * sc, y + (ty0 + 9.6) * sc);
          ctx.lineTo(bx - tw * 0.2 * sc, y + (ty0 + 9.6) * sc); ctx.lineTo(bx + tw * 0.08 * sc, y + (ty0 + 5.4) * sc);
          ctx.closePath(); ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,240,190,0.5)'; ctx.beginPath(); ctx.ellipse(cx - 1.4 * sc, y - 22.5 * sc, 1.5 * sc, 2.6 * sc, 0.1, 0, 6.283); ctx.fill();
      } else {
        // broadleaf: trunk, layered canopy (dark base, mid clusters, sunlit crown) and soft rim
        ctx.fillStyle = '#5e4023'; ctx.fillRect(x - 2.8, y + 1, 5.6, 9.5 * sc);
        ctx.fillStyle = 'rgba(20,10,4,0.38)'; ctx.fillRect(x + 0.8, y + 1, 2, 9.5 * sc);
        const dark = sh === 1 ? '#1f4b21' : sh === 2 ? '#254f22' : '#1d451f';
        const mid = sh === 1 ? '#2e6b2e' : sh === 2 ? '#3a7b34' : '#337233';
        const lit = sh === 2 ? '#6dac4d' : '#5c9c43';
        ctx.fillStyle = dark; ctx.beginPath();
        blob(cx - 5.8 * sc, y - 0.5 * sc, 7.5 * sc); blob(cx + 5.4 * sc, y + 0.2 * sc, 7.3 * sc);
        blob(cx - 1.2 * sc, y - 6.6 * sc, 8.6 * sc); blob(cx + 1.4 * sc, y - 1 * sc, 8.4 * sc); ctx.fill();
        ctx.strokeStyle = 'rgba(12,24,10,0.5)'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = mid; ctx.beginPath();
        blob(cx - 4.6 * sc, y - 3.2 * sc, 5.8 * sc); blob(cx + 2.0 * sc, y - 5.6 * sc, 5.6 * sc); blob(cx + 4.8 * sc, y - 1.4 * sc, 4.2 * sc); ctx.fill();
        ctx.fillStyle = lit; ctx.beginPath();
        blob(cx - 4.6 * sc, y - 6.2 * sc, 4.2 * sc); blob(cx + 0.4 * sc, y - 8.4 * sc, 3.4 * sc); ctx.fill();
        ctx.fillStyle = 'rgba(196,228,136,0.85)'; ctx.beginPath();
        blob(cx - 5.4 * sc, y - 7.6 * sc, 1.9 * sc); blob(cx - 1.6 * sc, y - 9.4 * sc, 1.4 * sc); ctx.fill();
        if (sh === 0) { ctx.fillStyle = 'rgba(238,180,56,0.75)'; ctx.beginPath(); blob(cx + 5.8 * sc, y - 2 * sc, 1.5 * sc); blob(cx + 7.4 * sc, y, 1.2 * sc); blob(cx + 2.2 * sc, y + 1.4 * sc, 1.3 * sc); ctx.fill(); }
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
    const g = app.g, def = BUILDINGS[b.type];
    if (!def) return;
    const p = g.players[b.owner] || g.players[0];
    const S = b.size * TS, half = S / 2;
    ctx.save();
    ctx.translate(b.x, b.y);
    if (!b.done) ctx.globalAlpha = 0.8;
    drawBuildingArt(ctx, b, def, p, time);
    ctx.globalAlpha = 1;
    const sel = !!(app.sel && app.sel.bId === b.id);
    const hov = !!(app.hover && app.hover.id === b.id && app.hover.kind === 'building');
    const hitAt = this._hitAt(b, time);
    const recentlyHit = time - hitAt < 2.4;
    // construction state
    if (!b.done) {
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = '#ffe9a8'; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.6;
      ctx.strokeRect(-half + 2, -half + 2, S - 4, S - 4); ctx.setLineDash([]);
      // scaffold poles
      ctx.strokeStyle = 'rgba(190,150,90,0.85)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-half + 5, half - 4); ctx.lineTo(-half + 5, -half + 6); ctx.moveTo(half - 5, half - 4); ctx.lineTo(half - 5, -half + 6); ctx.stroke();
      this._hpBar(ctx, 0, half + 8, S - 10, b.progress, '#f0c05a', { mono: true });
      ctx.globalAlpha = 1;
    } else if (shouldShowWorldHpBar({ hp: b.hp, maxHp: b.maxHp, selected: sel, hovered: hov, recentlyHit, showHp: !(app.settings && app.settings.showHp === false) })) {
      this._hpBar(ctx, 0, -half - 22, S - 8, b.hp / b.maxHp, (p && p.color.main) || '#62c95a', { ownerColor: p && p.color.main, selected: sel });
    }
    if (b.done) this._smoke(ctx, b, time);
    if (b.research) { this._ring(ctx, 0, -half - 18, b.research.progress, '#f0c05a'); const im = iconImg('research'); if (im.complete && im.naturalWidth) { ctx.globalAlpha = 0.95; ctx.drawImage(im, -8, -half - 35, 16, 16); ctx.globalAlpha = 1; } }
    if (b.advance) { this._ring(ctx, 0, -half - 18, b.advance.progress, '#8be07f'); const im = iconImg('ageup'); if (im.complete && im.naturalWidth) { ctx.globalAlpha = 0.95; ctx.drawImage(im, -8, -half - 35, 16, 16); ctx.globalAlpha = 1; } }
    ctx.restore();
  }
  _ring(ctx, x, y, p, color) {
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, 8, 0, 6.283); ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 8, -Math.PI / 2, -Math.PI / 2 + 6.283 * Math.max(0, Math.min(1, p))); ctx.stroke();
  }
  _hpBar(ctx, x, y, w, frac, color, opts = {}) {
    frac = Math.max(0, Math.min(1, frac));
    const h = opts.height || 3.6;
    ctx.save();
    ctx.fillStyle = 'rgba(6,10,16,0.74)';
    rrect(ctx, x - w / 2 - 1, y - 1, w + 2, h + 1.8, 2.6); ctx.fill();
    if (opts.ownerColor) { ctx.fillStyle = opts.ownerColor; rrect(ctx, x - w / 2 - 1, y - 1, Math.max(2.6, w * 0.07), h + 1.8, 2); ctx.fill(); }
    if (frac > 0) {
      const fill = opts.mono ? (color || '#62c95a') : hpColor(frac);
      const bx = x - w / 2 + (opts.ownerColor ? 2 : 0), bw = Math.max(2, w - (opts.ownerColor ? 2 : 0));
      ctx.fillStyle = fill;
      rrect(ctx, bx, y, Math.max(2, bw * frac), h, h / 2); ctx.fill();
    }
    if (opts.selected) {
      ctx.strokeStyle = 'rgba(255,232,170,0.92)'; ctx.lineWidth = Math.max(0.7, 1 / (this._currentZoom || 1));
      rrect(ctx, x - w / 2 - 1.5, y - 1.5, w + 3, h + 2.8, 3); ctx.stroke();
    }
    ctx.restore();
  }
  // Track the last health value to mark freshly hit units and buildings (renderer-only, never saved).
  _hitAt(ent, time) {
    const m = this._hitMem || (this._hitMem = new Map());
    const prev = m.get(ent.id);
    let at = prev ? prev.at : -999;
    if (prev && ent.hp < prev.hp - 0.01) at = time;
    if (!prev || prev.hp !== ent.hp) m.set(ent.id, { hp: ent.hp, at });
    if (m.size > 700) for (const [id, v] of m) { if (m.size > 420 && time - v.at > 20) m.delete(id); }
    return at;
  }
  _unitBarTop(u) {
    const cls = UNITS[u.type] ? UNITS[u.type].cls : '';
    return cls === 'naval' ? -35 : cls === 'cavalry' ? -33 : cls === 'siege' ? -28 : -27;
  }
  // World-space selection markers: rings, corner brackets and full health bars for every selected unit.
  _selection(ctx, app, time) {
    const g = app.g, sel = app.sel; if (!g || !sel) return;
    const z = app.cam.zoom || 1, ids = sel.units || [];
    this._currentZoom = z; this._selIds = new Set(ids);
    const style = selectionMarkerStyle(ids.length);
    for (const id of ids) {
      const u = g.byId.get(id); if (!u || u.dead) continue;
      const pl = g.players[u.owner]; if (!pl) continue;
      const col = u.owner === app.pid ? '#ffe6a3' : pl.color.light;
      const pulse = style.pulse ? Math.sin(time * 5 + id) * style.pulse : 0;
      const r = Math.max(13, u.radius + 7) + pulse;
      ctx.save();
      ctx.globalAlpha = style.alpha;
      ctx.fillStyle = `rgba(255,244,200,${style.fill})`;
      ctx.beginPath(); ctx.ellipse(u.x, u.y + u.radius * 0.7, r, r * 0.55, 0, 0, 6.283); ctx.fill();
      ctx.strokeStyle = 'rgba(10,16,24,0.6)'; ctx.lineWidth = (style.width + 1.8) / z;
      ctx.beginPath(); ctx.ellipse(u.x, u.y + u.radius * 0.7, r, r * 0.55, 0, 0, 6.283); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = style.width / z;
      ctx.beginPath(); ctx.ellipse(u.x, u.y + u.radius * 0.7, r, r * 0.55, 0, 0, 6.283); ctx.stroke();
      ctx.restore();
      const frac = u.maxHp > 0 ? u.hp / u.maxHp : 0;
      this._hpBar(ctx, u.x, u.y + this._unitBarTop(u), style.barWidth, frac, '#62c95a', { ownerColor: pl.color.main, selected: true, height: style.barHeight });
    }
    const b = sel.bId ? g.byId.get(sel.bId) : null;
    if (b && !b.dead) {
      const half = b.size * TS / 2 + 4;
      ctx.save();
      ctx.strokeStyle = 'rgba(10,16,24,0.55)'; ctx.lineWidth = 4.2 / z;
      ctx.setLineDash([8, 5]); ctx.strokeRect(b.x - half, b.y - half, half * 2, half * 2); ctx.setLineDash([]);
      ctx.strokeStyle = '#ffe6a3'; ctx.lineWidth = 2.2 / z;
      ctx.strokeRect(b.x - half, b.y - half, half * 2, half * 2);
      const L = Math.min(20, half * 0.45);
      ctx.lineWidth = 2.6 / z;
      ctx.beginPath();
      ctx.moveTo(b.x - half, b.y - half + L); ctx.lineTo(b.x - half, b.y - half); ctx.lineTo(b.x - half + L, b.y - half);
      ctx.moveTo(b.x + half - L, b.y - half); ctx.lineTo(b.x + half, b.y - half); ctx.lineTo(b.x + half, b.y - half + L);
      ctx.moveTo(b.x + half, b.y + half - L); ctx.lineTo(b.x + half, b.y + half); ctx.lineTo(b.x + half - L, b.y + half);
      ctx.moveTo(b.x - half + L, b.y + half); ctx.lineTo(b.x - half, b.y + half); ctx.lineTo(b.x - half, b.y + half - L);
      ctx.stroke();
      ctx.restore();
    }
  }
  // Thin target lines from selected own units to their current target (capped so large fights stay readable).
  _targets(ctx, app, time) {
    const g = app.g, sel = app.sel; if (!g || !sel) return;
    const ids = sel.units || []; if (!ids.length || ids.length > 24) return;
    const z = app.cam.zoom || 1; let drawn = 0;
    for (const id of ids) {
      const u = g.byId.get(id); if (!u || u.dead || u.owner !== app.pid) continue;
      const tid = u.combatTarget || (u.order && u.order.type === 'attack' ? u.order.targetId : 0);
      if (!tid) continue;
      const t = g.byId.get(tid); if (!t || t.dead) continue;
      if (t.owner != null && !g.isEnemy(u.owner, t.owner) && t.kind !== 'animal') continue;
      if (app.renderer && this.visibleAt && !this.visibleAt(app, t.x, t.y)) continue;
      if (drawn >= 18) break; drawn++;
      const strong = ids.length <= 4;
      ctx.save();
      ctx.globalAlpha = strong ? 0.4 : 0.22;
      ctx.strokeStyle = '#ff9a7a'; ctx.lineWidth = 1.4 / z; ctx.setLineDash([5 / z, 5 / z]);
      ctx.beginPath(); ctx.moveTo(u.x, u.y - 8); ctx.lineTo(t.x, t.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalAlpha = strong ? 0.85 : 0.55;
      const s = t.kind === 'building' ? Math.max(16, t.size * TS * 0.3) : 13;
      ctx.strokeStyle = '#ff9a7a'; ctx.lineWidth = 1.8 / z; ctx.setLineDash([4 / z, 3 / z]);
      ctx.beginPath(); ctx.arc(t.x, t.y, s + 4 + (strong ? Math.sin(time * 6) * 1.5 : 0), 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
    }
  }
  // Small formation footprint under an order or formation preview.
  _orderGlyph(ctx, x, y, form, col, z) {
    const shape = formationGlyphShape(form);
    ctx.save(); ctx.globalAlpha *= 0.85; ctx.strokeStyle = col; ctx.lineWidth = 1.7 / z;
    if (shape === 'line') { ctx.beginPath(); ctx.moveTo(x - 22, y + 10); ctx.lineTo(x + 22, y + 10); ctx.stroke(); }
    else if (shape === 'column') { ctx.beginPath(); ctx.moveTo(x, y - 16); ctx.lineTo(x, y + 24); ctx.stroke(); }
    else if (shape === 'defensive') { ctx.beginPath(); ctx.arc(x, y + 4, 19, 0, 6.283); ctx.stroke(); }
    else if (shape === 'loose') { ctx.setLineDash([4 / z, 4 / z]); ctx.beginPath(); ctx.arc(x, y + 4, 22, 0, 6.283); ctx.stroke(); ctx.setLineDash([]); }
    else { ctx.strokeRect(x - 20, y - 10, 40, 28); }
    ctx.restore();
  }
  // Transient order feedback markers (move, attack-move, patrol, stop, guard, formation, attack).
  _orderFx(ctx, app, time) {
    const list = app.orderFx; if (!Array.isArray(list) || !list.length) return;
    const z = app.cam.zoom || 1, nowMs = time * 1000;
    for (let i = list.length - 1; i >= 0; i--) { const f = list[i]; if (!f || nowMs - (f.t || 0) > 2600) list.splice(i, 1); }
    let drawn = 0;
    for (const fx of list) {
      if (drawn >= 14) break; drawn++;
      const { k, alpha } = orderFxAlpha(nowMs - (fx.t || 0));
      if (alpha <= 0) continue;
      ctx.save(); ctx.globalAlpha = alpha;
      if (fx.type === 'move' || fx.type === 'attackMove') {
        const col = fx.type === 'attackMove' ? '#ff8a6a' : '#ffe6a3';
        if (fx.ax != null && fx.ay != null) {
          ctx.strokeStyle = col; ctx.lineWidth = 1.6 / z; ctx.setLineDash([7 / z, 6 / z]);
          ctx.beginPath(); ctx.moveTo(fx.ax, fx.ay); ctx.lineTo(fx.x, fx.y); ctx.stroke(); ctx.setLineDash([]);
        }
        ctx.strokeStyle = col; ctx.lineWidth = 2.2 / z;
        ctx.beginPath(); ctx.arc(fx.x, fx.y, 15 + k * 30, 0, 6.283); ctx.stroke();
        const s = 8 / Math.max(0.6, Math.min(1.4, z));
        ctx.beginPath(); ctx.moveTo(fx.x, fx.y - s); ctx.lineTo(fx.x + s, fx.y); ctx.lineTo(fx.x, fx.y + s); ctx.lineTo(fx.x - s, fx.y); ctx.closePath(); ctx.stroke();
        if (fx.type === 'attackMove') { ctx.beginPath(); ctx.moveTo(fx.x - 6, fx.y - 6); ctx.lineTo(fx.x + 6, fx.y + 6); ctx.moveTo(fx.x + 6, fx.y - 6); ctx.lineTo(fx.x - 6, fx.y + 6); ctx.stroke(); }
        this._orderGlyph(ctx, fx.x, fx.y, fx.form, col, z);
      } else if (fx.type === 'patrol') {
        const col = '#b9d6e8';
        ctx.strokeStyle = col; ctx.lineWidth = 1.8 / z; ctx.setLineDash([8 / z, 5 / z]);
        ctx.beginPath(); ctx.moveTo(fx.ax, fx.ay); ctx.lineTo(fx.bx, fx.by); ctx.stroke(); ctx.setLineDash([]);
        for (const [px, py] of [[fx.ax, fx.ay], [fx.bx, fx.by]]) { ctx.beginPath(); ctx.arc(px, py, 12, 0, 6.283); ctx.stroke(); }
        const t = 0.5 + 0.5 * Math.sin(nowMs / 180);
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(fx.ax + (fx.bx - fx.ax) * t, fx.ay + (fx.by - fx.ay) * t, 3.5, 0, 6.283); ctx.fill();
      } else if (fx.type === 'stop' || fx.type === 'guard') {
        const col = fx.type === 'stop' ? '#dfe8ef' : '#ffe6a3';
        ctx.strokeStyle = col; ctx.lineWidth = 1.6 / z;
        for (const pt of (fx.points || []).slice(0, 40)) {
          ctx.beginPath(); ctx.arc(pt.x, pt.y, 10 + k * 12, 0, 6.283); ctx.stroke();
          if (fx.type === 'stop') { ctx.beginPath(); ctx.moveTo(pt.x - 5, pt.y - 5); ctx.lineTo(pt.x + 5, pt.y + 5); ctx.moveTo(pt.x + 5, pt.y - 5); ctx.lineTo(pt.x - 5, pt.y + 5); ctx.stroke(); }
        }
      } else if (fx.type === 'formation') {
        const col = '#ffe6a3';
        ctx.strokeStyle = col; ctx.lineWidth = 1.8 / z;
        ctx.beginPath(); ctx.arc(fx.x, fx.y + 4, 28 + k * 10, 0, 6.283); ctx.stroke();
        this._orderGlyph(ctx, fx.x, fx.y, fx.form, col, z);
      } else if (fx.type === 'attack') {
        const col = '#ff8a6a';
        if (fx.ax != null && fx.ay != null) { ctx.globalAlpha = alpha * 0.5; ctx.strokeStyle = col; ctx.lineWidth = 1.5 / z; ctx.setLineDash([5 / z, 6 / z]); ctx.beginPath(); ctx.moveTo(fx.ax, fx.ay); ctx.lineTo(fx.x, fx.y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = alpha; }
        ctx.strokeStyle = col; ctx.lineWidth = 2.2 / z;
        const r = 16 + k * 22; ctx.beginPath(); ctx.arc(fx.x, fx.y, r, 0, 6.283); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(fx.x - 10, fx.y); ctx.lineTo(fx.x + 10, fx.y); ctx.moveTo(fx.x, fx.y - 10); ctx.lineTo(fx.x, fx.y + 10); ctx.stroke();
      }
      ctx.restore();
    }
  }
  // chimney smoke: a few soft puffs that rise and fade (building-local coordinates)
  _smoke(ctx, b, time) {
    const at = b.type === 'blacksmith' ? [21, -46] : b.type === 'house' ? [15, -36] : null;
    if (!at) return;
    const seed = (b.id % 17) * 0.37;
    for (let k = 0; k < 3; k++) {
      const ph = (((time * 0.45 + seed + k / 3) % 1) + 1) % 1;
      const r = 2.2 + ph * 4;
      ctx.fillStyle = 'rgba(240,234,222,' + (0.34 * (1 - ph)).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(at[0] + Math.sin(ph * 5 + seed * 9 + k) * 3.5 * ph + ph * 6, at[1] - ph * 24, r, 0, 6.283); ctx.fill();
    }
  }

  // ---------- units ----------
  // Per-frame animation state for every unit, measured from real frame time:
  //   sm   smoothed movement speed 0..1 (walk cycles only play while a unit really moves)
  //   atkT short attack pulse started when the weapon cooldown is reset to the full reload time
  //   roll distance rolled so far, used to turn wheels of carts and siege engines
  // Units that stand still keep sm = 0 and atkT = 0, so idle sprites stay calm and breathing only.
  _updateAnim(g, time, dt) {
    const prev = this._anim || (this._anim = new Map());
    const next = new Map();
    for (const u of g.units) {
      if (u.dead || u.garrison) continue;
      const p = prev.get(u.id);
      let sm = 0, atkT = 0, roll = 0;
      if (p) {
        const d = Math.hypot(u.x - p.x, u.y - p.y);
        const speed = d / Math.max(0.004, time - p.time);
        const target = Math.min(1, speed / 28);
        sm = p.sm + (target - p.sm) * Math.min(1, dt * 14);
        if (sm < 0.03 && target < 0.03) sm = 0;
        roll = p.roll + d;
        atkT = p.atkT > 0 ? Math.max(0, p.atkT - dt) : 0;
        const c = u.cd || 0, pc = p.cd || 0;
        if (c > pc + 0.35 && c > 0.5) atkT = 0.36;
      }
      next.set(u.id, { x: u.x, y: u.y, time, cd: u.cd || 0, sm, atkT, roll });
    }
    this._anim = next;
  }
  _unit(ctx, app, u, time) {
    const g = app.g, p = g.players[u.owner], def = UNITS[u.type];
    if (!def) return;
    const a = this._anim ? this._anim.get(u.id) : null;
    const anim = a ? { move: a.sm, atk: a.atkT > 0 ? 1 - a.atkT / 0.36 : 0, roll: a.roll } : null;
    const hitAt = this._hitAt(u, time);
    const recentlyHit = time - hitAt < 2.4;
    const selected = !!(app.sel && (this._selIds ? this._selIds.has(u.id) : (app.sel.units || []).includes(u.id)));
    const hovered = !!(app.hover && app.hover.id === u.id && app.hover.kind === 'unit');
    ctx.save();
    ctx.translate(u.x, u.y);
    drawUnitArt(ctx, u, def, p, time, anim);
    // A short bright flash and a thin hit ring make fresh hits visible without adding permanent clutter.
    if (time - hitAt < 0.16) {
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - (time - hitAt) / 0.16) * 0.45;
      ctx.strokeStyle = '#fff2d8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, -4, Math.max(12, u.radius + 7), 0, 6.283); ctx.stroke(); ctx.restore();
    }
    if (!selected && shouldShowWorldHpBar({ hp: u.hp, maxHp: u.maxHp, selected: false, hovered, recentlyHit, showHp: !(app.settings && app.settings.showHp === false) })) {
      const wide = def.cls === 'naval' || def.cls === 'siege';
      this._hpBar(ctx, 0, this._unitBarTop(u), wide ? 30 : 24, u.hp / u.maxHp, '#62c95a', { ownerColor: p.color.main });
    }
    if (u.order && u.order.type === 'gather' && u.taskPhase === 'gathering' && Math.sin(time * 3 + u.animT) > 0.97) {
      const gi = iconImg({ food: 'food', wood: 'wood', gold: 'gold', stone: 'stone' }[u.resType] || 'check');
      if (gi.complete && gi.naturalWidth) { ctx.globalAlpha = 0.9; ctx.drawImage(gi, 5, -30, 13, 13); ctx.globalAlpha = 1; }
    }
    ctx.restore();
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
        ctx.save(); ctx.globalAlpha = 0.78;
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
    // rally point dots for own production buildings
    for (const b of g.buildings) {
      if (b.dead || b.owner !== app.pid || !b.rally) continue;
      const r = b.rally; let px = r.x, py = r.y;
      if (r.type === 'gather' || r.type === 'guard') { const e = g.byId.get(r.targetId); if (e && !e.dead) { px = e.x; py = e.y; } }
      else if (r.type === 'army') { const a = g.armyById(r.armyId); if (a) { px = a.x; py = a.y; } }
      if (px == null || py == null) continue;
      c.fillStyle = '#ffe9a8';
      c.beginPath(); c.arc(px / TS * sx, py / TS * sy, 2.2, 0, 6.283); c.fill();
      c.strokeStyle = g.players[b.owner].color.main; c.lineWidth = 1; c.stroke();
    }
    // map pings on the minimap
    if (g.pings && g.pings.length) {
      for (const pg of g.pings) {
        if (!pg || !(pg.pid >= 0) || !g.players[pg.pid]) continue;
        const age = g.time - pg.t; if (age < 0 || age > 6) continue;
        const k = age / 6;
        c.globalAlpha = Math.max(0, 1 - k); c.strokeStyle = g.players[pg.pid].color.light; c.lineWidth = 2;
        c.beginPath(); c.arc(pg.x / TS * sx, pg.y / TS * sy, 4 + k * 14, 0, 6.283); c.stroke();
        c.globalAlpha = 1;
      }
    }
    // camera viewport
    const z = app.cam.zoom;
    const vw = this.cw / z, vh = this.ch / z;
    c.strokeStyle = '#fff6dc'; c.lineWidth = 1.6;
    c.strokeRect((app.cam.x - vw / 2) / TS * sx, (app.cam.y - vh / 2) / TS * sy, vw / TS * sx, vh / TS * sy);
  }
}

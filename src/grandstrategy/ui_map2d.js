// Grand Strategy 2D political map: cached raster base, 21 map modes, borders, markers, labels, pan/zoom, picking and minimap.
import { t } from '../i18n.js';
import { GS_TERRAINS, GS_RESOURCE_BY_ID, GS_CULTURES, GS_RELIGIONS, GS_MAP_MODES } from './data_world.js';
import { GS_LANGUAGES, GS_CIV_STAGE_BY_ID } from './data_empires.js';
import { provinceOutput, provinceWeather, seasonOf, getRelation, areAtWar, hasTreaty, getCountry, pairKey, seasonIndex, effectiveMapOwner } from './state.js';
import { areRivals } from './diplomacy.js';
import { getRiverNetwork } from '../renderer3d/province3d.js';
import { provinceAtCell, gridToLon } from './worldmap.js';

const CACHE_W = 640, CACHE_H = 400;
const SEA = '#16324f';
const RES_COLORS = {
  grain: '#d9b24a', fish: '#68b6c8', timber: '#5b8c4a', iron: '#8793a3', stone: '#a9a294', horses: '#b98554', salt: '#d8dde6',
  wool: '#c9b79b', cloth: '#a85c9f', wine: '#8f3b5c', tools: '#c28a4a', luxury: '#e0b84c', gold: '#e0b84c', silver: '#c4ccd6', copper: '#b57a4a',
};
const TERRAIN_COLORS = {
  plains: '#8aa05a', coast: '#78a58a', hills: '#9a8f5a', forest: '#4f7d4f', mountains: '#8a7e70', marsh: '#667f63', highland: '#8c8664',
};
const STAGE_COLORS = ['#7c6a56', '#9a7a52', '#8b8a5a', '#5f8a86', '#5d7ba3', '#9a6c8f', '#c7a050'];

function hexToRgb(h) {
  if (!h) return [128, 128, 128];
  if (Array.isArray(h)) return h;
  let s = String(h).replace('#', '');
  if (s.length === 3) s = s.split('').map(c => c + c).join('');
  const n = parseInt(s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgb(c) { return `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`; }
function lerp(a, b, f) { return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }
function shade(h, f) { const c = hexToRgb(h); return rgb([c[0] * f, c[1] * f, c[2] * f]); }
function mix(h1, h2, f) { return rgb(lerp(hexToRgb(h1), hexToRgb(h2), f)); }
function ramp(v, stops) {
  const x = Math.max(0, Math.min(1, v));
  const i = Math.min(stops.length - 2, Math.floor(x * (stops.length - 1)));
  const f = x * (stops.length - 1) - i;
  return rgb(lerp(hexToRgb(stops[i]), hexToRgb(stops[i + 1]), f));
}

// Compute one display colour per province for the active map mode. Used only when the cached base is rebuilt.
export function buildProvinceStyles(state, mode, playerId, colorblind = false) {
  const styles = {};
  const provs = Object.values(state.provinces);
  let maxPop = 1, maxEco = 1, maxInf = 1, maxStrat = 1, maxDev = 1, maxTrade = 1, maxWealth = 1;
  const outputs = {};
  const maxTech = Math.max(1, ...Object.values(state.countries).map(c => Object.keys(c.techs || {}).length));
  const mapView = {};
  for (const p of provs) mapView[p.id] = effectiveMapOwner(state, p);
  for (const p of provs) {
    maxPop = Math.max(maxPop, p.population);
    maxEco = Math.max(maxEco, p.development * p.population / 1000);
    maxInf = Math.max(maxInf, p.infrastructure);
    maxStrat = Math.max(maxStrat, p.strategicValue + p.fortification * 2);
    maxDev = Math.max(maxDev, p.development);
    const out = provinceOutput(state, p); outputs[p.id] = out;
    maxTrade = Math.max(maxTrade, out.trade || 1);
    maxWealth = Math.max(maxWealth, p.regionalWealth ?? ((p.livingStandard ?? 45) * 0.65 + (p.economy || 1) * 8));
  }
  const ownerColor = (cid) => {
    const c = state.countries[cid];
    if (!c) return '#777';
    if (!colorblind) return c.color;
    const table = { iberia: '#d1893c', francia: '#4f86d9', britannia: '#f0d24a', germania: '#7a9a5a', italia: '#b47bd6', byzantium: '#e06a8a', scandinavia: '#40bdb5', rus: '#d98a52' };
    return table[cid] || c.color;
  };
  for (const p of provs) {
    const geo = state.world.provinces[p.index];
    const ter = GS_TERRAINS[geo?.terrain || p.terrain] || GS_TERRAINS.plains;
    const out = outputs[p.id];
    const mv = mapView[p.id];
    const mOwner = mv.owner, mController = mv.controller;
    let col = ownerColor(mOwner);
    switch (mode) {
      case 'political': {
        col = ownerColor(mController);
        if (mController !== mOwner) col = mix(col, '#2a1a12', 0.28 + ((p.index + state.dayCount) % 2 ? 0.18 : 0));
        else col = shade(col, 0.96 + (p.index % 3) * 0.035);
        break;
      }
      case 'ownership': col = shade(ownerColor(mOwner), 0.92 + (p.index % 3) * 0.04); break;
      case 'occupation': col = mController === mOwner ? '#6e7a6a' : (mController === playerId ? '#3d7fd6' : '#c4513f'); break;
      case 'terrain': col = TERRAIN_COLORS[p.terrain] || '#8aa05a'; if (ter.elevation > 0.6) col = shade(col, 0.82); break;
      case 'elevation': col = ramp((ter.elevation || 0.2) + (geo?.elevation || 0) * 0.25, ['#2b5c45', '#7c9a55', '#c2ae6a', '#9a7d62', '#e8e2d5']); break;
      case 'population': col = ramp(p.population / maxPop, ['#efe4bf', '#d8b25d', '#c66c3a', '#8c2d2a']); break;
      case 'economy': col = ramp(out.economy * (p.population / 1000) / maxEco, ['#efe4bf', '#d8b25d', '#c66c3a', '#6f2a54']); break;
      case 'infrastructure': col = ramp(p.infrastructure / maxInf, ['#3b342b', '#7a6a4a', '#c2a35a', '#f0d98a']); break;
      case 'resource': col = RES_COLORS[p.resource] || '#c2a35a'; break;
      case 'culture': col = GS_CULTURES[p.culture]?.color || '#999'; break;
      case 'religion': col = GS_RELIGIONS[p.religion]?.color || '#999'; break;
      case 'diplomatic': {
        if (mOwner === playerId) { col = shade(ownerColor(mOwner), 1.06); break; }
        if (areAtWar(state, playerId, mOwner)) col = '#b33a2e';
        else if (hasTreaty(state, 'federation', playerId, mOwner)) col = '#2f7f7a';
        else if (hasTreaty(state, 'alliance', playerId, mOwner)) col = '#3a9a63';
        else if (hasTreaty(state, 'defensive_pact', playerId, mOwner)) col = '#6fae7a';
        else if (hasTreaty(state, 'non_aggression', playerId, mOwner)) col = '#d7b54a';
        else if (hasTreaty(state, 'trade_agreement', playerId, mOwner)) col = '#3d86b8';
        else if (hasTreaty(state, 'royal_marriage', playerId, mOwner)) col = '#a76bb5';
        else if (hasTreaty(state, 'military_access', playerId, mOwner)) col = '#57a6a0';
        else if (areRivals(state, playerId, mOwner)) col = '#a85a34';
        else col = getRelation(state, playerId, mOwner) > 20 ? '#8a9f6a' : getRelation(state, playerId, mOwner) < -25 ? '#9c6a55' : '#7c7f86';
        break;
      }
      case 'influence': {
        if (mOwner === playerId) { col = shade(ownerColor(mOwner), 1.06); break; }
        if (areAtWar(state, playerId, mOwner)) col = '#b33a2e';
        else if (state.diplomacy.vassals?.[mOwner] === playerId) col = '#8a5fb0';
        else if (state.diplomacy.vassals?.[playerId] === mOwner) col = '#c9a35a';
        else if (hasTreaty(state, 'federation', playerId, mOwner)) col = '#2f7f7a';
        else if (hasTreaty(state, 'alliance', playerId, mOwner)) col = '#3a9a63';
        else if (hasTreaty(state, 'defensive_pact', playerId, mOwner)) col = '#6fae7a';
        else if (hasTreaty(state, 'guarantee', playerId, mOwner)) col = '#4d8cba';
        else if (hasTreaty(state, 'military_access', playerId, mOwner)) col = '#57a6a0';
        else if (hasTreaty(state, 'trade_agreement', playerId, mOwner)) col = '#3d86b8';
        else if (areRivals(state, playerId, mOwner)) col = '#a85a34';
        else col = '#7c7f86';
        break;
      }
      case 'industrialization': col = ramp((p.industrialization || 0) / 100, ['#2f3538', '#5f6d67', '#c29a56', '#e9d49a']); break;
      case 'language': col = GS_LANGUAGES[p.language]?.color || '#9a9380'; break;
      case 'wealth': col = ramp((p.regionalWealth ?? ((p.livingStandard ?? 45) * 0.65 + (p.economy || 1) * 8)) / maxWealth, ['#2a2f33', '#5f5849', '#b99a5c', '#f1e2b0']); break;
      case 'civ_stage': { const oc = state.countries[mOwner]; const stage = GS_CIV_STAGE_BY_ID[oc?.civStage]; col = STAGE_COLORS[Math.max(0, Math.min(STAGE_COLORS.length - 1, stage?.tier ?? 0))]; break; }
      case 'research': {
        const ownerC = state.countries[mOwner];
        const techShare = ownerC ? Math.min(1, Object.keys(ownerC.techs || {}).length / maxTech) : 0;
        const litShare = Math.min(1, (p.literacy || 0.1) + (p.education || 0) * 0.25);
        col = ramp(techShare * 0.55 + litShare * 0.45, ['#2a2f4a', '#4a5c8a', '#6f9a86', '#e6d48a']);
        break;
      }
      case 'military': {
        const ownArmies = state.armies.filter(a => a.province === p.id).reduce((n, a) => n + a.strength, 0);
        const foreign = state.armies.filter(a => a.province === p.id && a.country !== mOwner).length;
        col = mOwner === playerId ? '#3f6fa8' : ownerColor(mOwner);
        if (ownArmies > 0) col = mix(col, '#f5e7b0', 0.55);
        if (foreign > 0) col = mix(col, '#d64a3a', 0.5);
        if (p.fortification > 0) col = shade(col, 0.82 + Math.min(0.25, p.fortification * 0.04));
        break;
      }
      case 'supply': {
        const r = p.supplyRatio ?? 1;
        col = ramp(r, ['#a12f2a', '#d07a3a', '#d8bd5c', '#5f9f58']);
        break;
      }
      case 'trade': col = ramp((out.trade || 0) / maxTrade, ['#27364a', '#3b6f8a', '#d2a94e', '#f5e7b0']); break;
      case 'stability': col = ramp(p.stability / 100, ['#9c2f2b', '#cf7a3d', '#d5bd5c', '#4d8f55']); break;
      case 'unrest': {
        const oc = state.countries[mOwner];
        const val = Math.min(1, ((p.culturalTension || 0) * 0.45 + (p.resistance || 0) * 0.55 + (oc?.crisis?.pressure || 0) * 0.5) / 100);
        col = ramp(val, ['#4d8f55', '#d5bd5c', '#cf7a3d', '#9c2f2b']);
        break;
      }
      case 'war_exhaustion': {
        const c = state.countries[p.owner];
        col = ramp((c?.warExhaustion || 0) / 100, ['#4d8f55', '#d5bd5c', '#cf7a3d', '#9c2f2b']);
        break;
      }
      case 'strategic': col = ramp((p.strategicValue + p.fortification * 2) / maxStrat, ['#2c3442', '#6a6250', '#c2a35a', '#f7e6a8']); break;
      case 'development': col = ramp(p.development / maxDev, ['#2c3442', '#5b6d7a', '#c2a35a', '#f7e6a8']); break;
      case 'naval': {
        col = geo?.coastal ? '#3f86a8' : '#5f5a4c';
        if (geo?.coastal && (p.buildings.port || 0) > 0) col = '#67c1d6';
        break;
      }
      case 'weather': {
        const w = provinceWeather(state, geo?.lat || 50, geo?.lon || 10, seasonIndex(state.date));
        col = { Clear: '#8fb2c9', Rain: '#4a7a9e', Snow: '#dfe8ef', Cold: '#a9c4d8', Fog: '#98a3a8', Drought: '#c9a05a', Heat: '#d68a4e', Storms: '#3f5770' }[w] || '#8fb2c9';
        break;
      }
      default: col = ownerColor(p.owner);
    }
    styles[p.id] = col;
  }
  return styles;
}

export function mapLegend(mode, state) {
  const cb = state?.settings?.colorblind;
  const items = [];
  const push = (color, label) => items.push({ color, label });
  switch (mode) {
    case 'political': case 'ownership': case 'occupation': {
      for (const c of Object.values(state.countries)) push(c.color, t(c.name));
      if (mode === 'political') push(t('Dark stripes'), t('Occupied province'));
      if (mode === 'occupation') { push('#3d7fd6', t('Occupied by you')); push('#c4513f', t('Occupied by others')); push('#6e7a6a', t('Not occupied')); }
      break;
    }
    case 'diplomatic': push('#b33a2e', t('At war')); push('#2f7f7a', t('Federation')); push('#3a9a63', t('Alliance')); push('#6fae7a', t('Defensive pact')); push('#3d86b8', t('Trade agreement')); push('#d7b54a', t('Non-aggression pact')); push('#a76bb5', t('Royal marriage')); push('#57a6a0', t('Military access')); push('#a85a34', t('Rival')); push('#7c7f86', t('Neutral')); break;
    case 'influence': push('#b33a2e', t('At war')); push('#2f7f7a', t('Federation')); push('#3a9a63', t('Alliance')); push('#6fae7a', t('Defensive pact')); push('#8a5fb0', t('Vassal')); push('#4d8cba', t('Guarantee')); push('#3d86b8', t('Trade agreement')); push('#a85a34', t('Rival')); push('#7c7f86', t('Neutral')); break;
    case 'research': push('#2a2f4a', t('Low')); push('#6f9a86', t('Medium')); push('#e6d48a', t('High')); break;
    case 'industrialization': push('#2f3538', t('Low')); push('#c29a56', t('Medium')); push('#e9d49a', t('High')); break;
    case 'wealth': push('#2a2f33', t('Low')); push('#b99a5c', t('Medium')); push('#f1e2b0', t('High')); break;
    case 'language': for (const [k, v] of Object.entries(GS_LANGUAGES)) push(v.color, t(v.name)); break;
    case 'civ_stage': for (const [id, def] of Object.entries(GS_CIV_STAGE_BY_ID)) push(STAGE_COLORS[def.tier] || '#9a9380', t(def.name)); break;
    case 'unrest': push('#4d8f55', t('Calm')); push('#d5bd5c', t('Tense')); push('#cf7a3d', t('Unrest')); push('#9c2f2b', t('Revolt or crisis')); break;
    case 'population': case 'economy': case 'trade': case 'stability': case 'war_exhaustion': case 'strategic': case 'development': case 'infrastructure': case 'supply':
      push('#27364a', t('Low')); push('#d5bd5c', t('Medium')); push('#9c2f2b', t('High'));
      break;
    case 'terrain': for (const [k, v] of Object.entries(TERRAIN_COLORS)) push(v, t(GS_TERRAINS[k]?.name || k)); break;
    case 'elevation': push('#2b5c45', t('Lowland')); push('#7c9a55', t('Hills')); push('#c2ae6a', t('Highland')); push('#e8e2d5', t('Peak')); break;
    case 'resource': for (const r of ['grain', 'timber', 'iron', 'stone', 'horses', 'salt', 'cloth', 'luxury']) push(RES_COLORS[r] || '#999', t(GS_RESOURCE_BY_ID[r]?.name || r)); break;
    case 'culture': for (const [k, v] of Object.entries(GS_CULTURES)) push(v.color, t(v.name)); break;
    case 'religion': for (const [k, v] of Object.entries(GS_RELIGIONS)) push(v.color, t(v.name)); break;
    case 'military': push('#f5e7b0', t('Friendly army present')); push('#d64a3a', t('Foreign army present')); push('#3f6fa8', t('Your realm')); break;
    case 'naval': push('#67c1d6', t('Port')); push('#3f86a8', t('Coastal province')); push('#5f5a4c', t('Inland')); break;
    case 'weather': push('#8fb2c9', t('Clear')); push('#4a7a9e', t('Rain')); push('#dfe8ef', t('Snow')); push('#98a3a8', t('Fog')); push('#c9a05a', t('Drought')); push('#d68a4e', t('Heat')); push('#3f5770', t('Storms')); break;
    default: break;
  }
  if (cb) { const cbf = items.find(i => i.label === t('Neutral')); if (cbf) cbf.color = '#5b7fb5'; }
  return items;
}

export class Map2D {
  constructor(canvas, minimap, callbacks = {}) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.minimap = minimap; this.mctx = minimap ? minimap.getContext('2d') : null;
    this.callbacks = callbacks;
    this.game = null; this.state = null;
    this.mode = 'political';
    this.cam = { x: 0.5, y: 0.44, zoom: 1.05 };
    this.hoverProv = null;
    this.selectedProvince = null; this.selectedCountry = null;
    this.showBorders = true; this.showLabels = true;
    this.base = document.createElement('canvas'); this.base.width = CACHE_W; this.base.height = CACHE_H;
    this.bctx = this.base.getContext('2d');
    this.styles = {};
    this.lastRebuild = 0; this.lastSig = '';
    this.dragging = false; this.dragMoved = 0; this.dragStart = null; this.lastPointer = null;
    this.pointers = new Map(); this.pinchDist = 0;
    this.dpr = 1;
    this.bindEvents();
  }
  setGame(game) {
    this.game = game; this.state = game.state;
    this.selectedProvince = null; this.selectedCountry = null;
    this.cam = { x: 0.5, y: 0.45, zoom: 1.1 };
    this.invalidate();
  }
  setMode(mode) { this.mode = mode; this.invalidate(); }
  setSelection(provinceId, countryId) { this.selectedProvince = provinceId || null; this.selectedCountry = countryId || null; this.invalidate(); }
  setToggles(showBorders, showLabels) { this.showBorders = showBorders; this.showLabels = showLabels; }
  invalidate() { this.lastSig = ''; }
  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(300, Math.round(rect.width * this.dpr)), h = Math.max(200, Math.round(rect.height * this.dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.cw = w; this.ch = h;
  }
  bindEvents() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (this.pointers.size === 1) { this.dragging = true; this.dragMoved = 0; this.dragStart = { x: e.clientX, y: e.clientY, camX: this.cam.x, camY: this.cam.y, button: e.button }; } else if (this.pointers.size === 2) { const pts = [...this.pointers.values()]; this.pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y); this.dragging = false; } });
    c.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (prev) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()]; const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.pinchDist) { const f = d / this.pinchDist; this.cam.zoom = Math.max(0.75, Math.min(7, this.cam.zoom * f)); }
        this.pinchDist = d; return;
      }
      if (this.dragging && this.dragStart) {
        const dx = e.clientX - this.dragStart.x, dy = e.clientY - this.dragStart.y;
        this.dragMoved = Math.max(this.dragMoved, Math.hypot(dx, dy));
        if (this.dragMoved > 4) {
          const base = this.baseSize();
          this.cam.x = this.clampCam(this.dragStart.camX - dx / base.w, this.cam.zoom);
          this.cam.y = this.clampCam(this.dragStart.camY - dy / base.h, this.cam.zoom);
        }
        this.lastPointer = { x: e.clientX, y: e.clientY };
        return;
      }
      this.updateHover(e.clientX, e.clientY);
    });
    const end = (e) => {
      const had = this.pointers.delete(e.pointerId);
      if (this.dragging && this.dragStart && had) {
        if (this.dragMoved <= 4) this.handleClick(e.clientX, e.clientY, this.dragStart.button);
        this.dragging = false; this.dragStart = null;
      }
      if (this.pointers.size === 0) { this.dragging = false; this.pinchDist = 0; }
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', () => { this.hoverProv = null; if (this.callbacks.onHover) this.callbacks.onHover(null); });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = c.getBoundingClientRect();
      const sx = (e.clientX - rect.left) * this.dpr, sy = (e.clientY - rect.top) * this.dpr;
      const before = this.screenToNorm(sx, sy);
      const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
      this.cam.zoom = Math.max(0.75, Math.min(7, this.cam.zoom * factor));
      const after = this.screenToNorm(sx, sy);
      this.cam.x = this.clampCam(this.cam.x + (before.x - after.x), this.cam.zoom);
      this.cam.y = this.clampCam(this.cam.y + (before.y - after.y), this.cam.zoom);
    }, { passive: false });
    if (this.minimap) {
      this.minimap.addEventListener('pointerdown', (e) => {
        const r = this.minimap.getBoundingClientRect();
        const nx = (e.clientX - r.left) / r.width, ny = (e.clientY - r.top) / r.height;
        this.cam.x = this.clampCam(nx, this.cam.zoom); this.cam.y = this.clampCam(ny, this.cam.zoom);
      });
    }
  }
  clampCam(v, zoom) { const margin = 0.42 / Math.sqrt(Math.max(0.8, zoom)); return Math.max(-margin, Math.min(1 + margin, v)); }
  baseSize() {
    const fit = Math.max(this.cw / CACHE_W, this.ch / CACHE_H) * 1.0;
    const s = fit * this.cam.zoom;
    return { w: CACHE_W * s, h: CACHE_H * s, s, ox: this.cw / 2 - this.cam.x * CACHE_W * s, oy: this.ch / 2 - this.cam.y * CACHE_H * s };
  }
  screenToNorm(sx, sy) {
    const b = this.baseSize();
    return { x: (sx - b.ox) / b.w, y: (sy - b.oy) / b.h };
  }
  normToScreen(nx, ny) {
    const b = this.baseSize();
    return { x: b.ox + nx * b.w, y: b.oy + ny * b.h };
  }
  pick(clientX, clientY) {
    if (!this.state) return null;
    const rect = this.canvas.getBoundingClientRect();
    const sx = (clientX - rect.left) * this.dpr, sy = (clientY - rect.top) * this.dpr;
    const n = this.screenToNorm(sx, sy);
    if (n.x < 0 || n.y < 0 || n.x >= 1 || n.y >= 1) return null;
    const idx = provinceAtCell(this.state.world, Math.floor(n.x * CACHE_W / 4), Math.floor(n.y * CACHE_H / 4));
    if (idx < 0) return null;
    return this.state.world.provinces[idx]?.id || null;
  }
  updateHover(clientX, clientY) {
    const id = this.pick(clientX, clientY);
    if (id !== this.hoverProv) {
      this.hoverProv = id;
      if (this.callbacks.onHover) this.callbacks.onHover(id ? this.state.provinces[id] : null, clientX, clientY);
    } else if (this.callbacks.onHoverMove) this.callbacks.onHoverMove(clientX, clientY);
  }
  handleClick(clientX, clientY, button = 0) {
    const id = this.pick(clientX, clientY);
    if (!id) { if (this.callbacks.onBackground) this.callbacks.onBackground(); return; }
    const p = this.state.provinces[id];
    if (button === 2) { if (this.callbacks.onRightClick) this.callbacks.onRightClick(p); return; }
    if (this.callbacks.onSelect) this.callbacks.onSelect(p);
  }
  focusProvince(provinceId, zoom = 2.2) {
    const p = this.state?.provinces[provinceId]; const geo = this.state?.world.provinces.find(g => g.id === provinceId);
    if (!p || !geo) return;
    this.cam.x = this.clampCam(geo.centerNorm.x, zoom); this.cam.y = this.clampCam(geo.centerNorm.y, zoom); this.cam.zoom = zoom;
  }
  getDispatchSignature() {
    return [this.mode, this.selectedCountry || '', this.selectedProvince || '', this.showBorders ? 1 : 0, this.state?.settings?.colorblind ? 1 : 0, this.state?.settings?.historyYear ?? 'live'].join('|');
  }
  rebuildBase() {
    const s = this.state; if (!s) return;
    this.styles = buildProvinceStyles(s, this.mode, s.playerId, !!s.settings?.colorblind);
    const ctx = this.bctx;
    ctx.fillStyle = SEA; ctx.fillRect(0, 0, CACHE_W, CACHE_H);
    // subtle sea shading
    const grad = ctx.createLinearGradient(0, 0, CACHE_W, CACHE_H);
    grad.addColorStop(0, 'rgba(10,24,42,0)'); grad.addColorStop(1, 'rgba(5,14,24,0.45)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, CACHE_W, CACHE_H);
    const w = s.world.w, h = s.world.h, cs = CACHE_W / w;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, pi = s.world.cellProv[i];
      if (pi < 0) continue;
      const p = s.provinces[s.world.provinces[pi].id]; if (!p) continue;
      ctx.fillStyle = this.styles[p.id] || '#888';
      ctx.fillRect(Math.floor(x * cs), Math.floor(y * cs), Math.ceil(cs) + 0.5, Math.ceil(cs) + 0.5);
    }
    // relief shading by terrain elevation for depth in all modes
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, pi = s.world.cellProv[i]; if (pi < 0) continue;
      const geo = s.world.provinces[pi];
      const el = (GS_TERRAINS[geo.terrain]?.elevation || 0.2);
      if (el > 0.45) { ctx.fillStyle = `rgba(25,18,10,${Math.min(0.28, (el - 0.45) * 0.35)})`; ctx.fillRect(Math.floor(x * cs), Math.floor(y * cs), Math.ceil(cs), Math.ceil(cs)); }
      else if ((x + y) % 2 === 0) { ctx.fillStyle = 'rgba(255,245,220,0.025)'; ctx.fillRect(Math.floor(x * cs), Math.floor(y * cs), Math.ceil(cs), Math.ceil(cs)); }
    }
    // Rivers and lakes use the same deterministic network as the 3D view, so both views show one world.
    {
      const net = getRiverNetwork(s);
      ctx.save();
      ctx.strokeStyle = 'rgba(72,146,196,0.78)'; ctx.lineWidth = Math.max(1.4, cs * 0.55); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const river of net.rivers) {
        if (!river.points.length) continue;
        ctx.beginPath(); ctx.moveTo(river.points[0].x * CACHE_W, river.points[0].y * CACHE_H);
        for (let i = 1; i < river.points.length; i++) ctx.lineTo(river.points[i].x * CACHE_W, river.points[i].y * CACHE_H);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(84,160,206,0.82)';
      for (const lake of net.lakes) {
        ctx.beginPath(); ctx.ellipse(lake.x * CACHE_W, lake.y * CACHE_H, lake.r * CACHE_W * 1.3, lake.r * CACHE_H * 0.9, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    if (this.showBorders) {
      // Province borders (thin) and country borders (thick gold / dark), edge scan once per rebuild.
      const lw = 1.2, cw = 2.2;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, a = s.world.cellProv[i]; if (a < 0) continue;
        const pa = s.provinces[s.world.provinces[a].id];
        const check = (nx, ny, side) => {
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
          const b = s.world.cellProv[ny * w + nx];
          if (b === a) return;
          const px = Math.floor(x * cs), py = Math.floor(y * cs);
          if (b < 0) { ctx.strokeStyle = 'rgba(18,24,32,0.85)'; ctx.lineWidth = 2.2; ctx.beginPath(); if (side === 'E') { ctx.moveTo(px + cs, py); ctx.lineTo(px + cs, py + cs + 1); } else { ctx.moveTo(px, py + cs); ctx.lineTo(px + cs + 1, py + cs); } ctx.stroke(); return; }
          const pb = s.provinces[s.world.provinces[b].id];
          const va = pa ? effectiveMapOwner(s, pa) : null, vb = pb ? effectiveMapOwner(s, pb) : null;
          const diffCountry = va && vb && (va.owner !== vb.owner || va.controller !== vb.controller);
          const selectedBorder = this.selectedCountry && va && vb && ((va.owner === this.selectedCountry) !== (vb.owner === this.selectedCountry) || (va.controller === this.selectedCountry) !== (vb.controller === this.selectedCountry));
          ctx.strokeStyle = selectedBorder ? 'rgba(255,224,130,0.95)' : diffCountry ? 'rgba(30,20,12,0.88)' : 'rgba(40,30,20,0.36)';
          ctx.lineWidth = selectedBorder ? 2.8 : diffCountry ? cw : lw;
          ctx.beginPath();
          if (side === 'E') { ctx.moveTo(px + cs, py); ctx.lineTo(px + cs, py + cs + 1); }
          else { ctx.moveTo(px, py + cs); ctx.lineTo(px + cs + 1, py + cs); }
          ctx.stroke();
        };
        check(x + 1, y, 'E'); check(x, y + 1, 'S');
      }
    }
    // Selected province outline from real polygon rings.
    if (this.selectedProvince) {
      const geo = s.world.provinces.find(g => g.id === this.selectedProvince);
      if (geo) {
        ctx.save(); ctx.strokeStyle = '#ffe17d'; ctx.lineWidth = 3; ctx.shadowColor = '#ffcf55'; ctx.shadowBlur = 8;
        for (const ring of geo.polygon) {
          if (!ring.length) continue;
          ctx.beginPath(); ctx.moveTo(ring[0][0] * cs, ring[0][1] * cs);
          for (let i = 1; i < ring.length; i++) ctx.lineTo(ring[i][0] * cs, ring[i][1] * cs);
          ctx.closePath(); ctx.stroke();
        }
        ctx.restore();
      }
    }
    this.lastRebuild = performance.now();
  }
  render(now = performance.now()) {
    if (!this.state) return;
    this.resize();
    const ctx = this.ctx, cw = this.cw, ch = this.ch;
    const sig = this.getDispatchSignature();
    if (sig !== this.lastSig || now - this.lastRebuild > 900) { this.rebuildBase(); this.lastSig = sig; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0d2037'; ctx.fillRect(0, 0, cw, ch);
    const b = this.baseSize();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.base, 0, 0, CACHE_W, CACHE_H, b.ox, b.oy, b.w, b.h);
    // Dynamic overlays in screen space.
    const s = this.state;
    const px = (nx) => b.ox + nx * b.w, py = (ny) => b.oy + ny * b.h;
    // hover highlight polygon
    if (this.hoverProv && this.hoverProv !== this.selectedProvince) {
      const geo = s.world.provinces.find(g => g.id === this.hoverProv);
      if (geo) {
        ctx.save(); ctx.strokeStyle = 'rgba(255,245,210,0.85)'; ctx.lineWidth = 1.6 * this.dpr;
        const unit = CACHE_W / s.world.w;
        for (const ring of geo.polygon) {
          if (!ring.length) continue; ctx.beginPath(); ctx.moveTo(px(ring[0][0] / CACHE_W), py(ring[0][1] / CACHE_H));
          for (let i = 1; i < ring.length; i++) ctx.lineTo(px(ring[i][0] / CACHE_W), py(ring[i][1] / CACHE_H));
          ctx.closePath(); ctx.stroke();
        }
        void unit; ctx.restore();
      }
    }
    // Military, fleet, battle markers and capitals.
    for (const p of Object.values(s.provinces)) {
      const geo = s.world.provinces[p.index]; if (!geo) continue;
      const x = px(geo.centerNorm.x), y = py(geo.centerNorm.y);
      if (x < -60 || y < -60 || x > cw + 60 || y > ch + 60) continue;
      if (p.capital) {
        const c = s.countries[p.owner];
        this.drawStar(ctx, x, y - 6 * this.dpr, 6 * this.dpr, p.controller !== p.owner ? '#e06a5a' : (c?.color2 || '#ffe08a'), '#1a1208');
      }
      if (p.owner !== p.controller) {
        ctx.save(); ctx.strokeStyle = 'rgba(255,225,160,0.8)'; ctx.lineWidth = 1.5 * this.dpr;
        ctx.beginPath(); ctx.arc(x, y, 9 * this.dpr, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      }
    }
    const armies = {};
    for (const a of s.armies) { if (a.strength <= 0.15) continue; if (!armies[a.province]) armies[a.province] = []; armies[a.province].push(a); }
    for (const [pid, list] of Object.entries(armies)) {
      const p = s.provinces[pid]; const geo = s.world.provinces[p.index]; if (!geo) continue;
      const x = px(geo.centerNorm.x) + 14 * this.dpr, y = py(geo.centerNorm.y) + 8 * this.dpr;
      if (x < -30 || y < -30 || x > cw + 30 || y > ch + 30) continue;
      const total = list.reduce((n, a) => n + a.strength, 0);
      const c = s.countries[list[0].country];
      this.drawArmyMarker(ctx, x, y, total, c?.color || '#ccc', c?.color2 || '#fff', list.some(a => a.battleId), !!list[0].order);
    }
    const fleets = {};
    for (const f of s.fleets) { if (!fleets[f.province]) fleets[f.province] = []; fleets[f.province].push(f); }
    for (const [pid, list] of Object.entries(fleets)) {
      const p = s.provinces[pid]; const geo = s.world.provinces[p.index]; if (!geo) continue;
      const x = px(geo.centerNorm.x) - 15 * this.dpr, y = py(geo.centerNorm.y) + 10 * this.dpr;
      const c = s.countries[list[0].country];
      this.drawFleetMarker(ctx, x, y, list.reduce((n, f) => n + f.ships, 0), c?.color || '#ccc');
    }
    for (const bt of s.battles) {
      if (bt.status !== 'active') continue;
      const p = s.provinces[bt.province]; const geo = s.world.provinces[p.index]; if (!geo) continue;
      this.drawBattleMarker(ctx, px(geo.centerNorm.x), py(geo.centerNorm.y) - 18 * this.dpr);
    }
    // Labels.
    if (this.showLabels) {
      const zoom = this.cam.zoom;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (zoom < 2.3) {
        const capitals = {};
        for (const c of Object.values(s.countries)) {
          const p = s.provinces[c.capital]; if (!p) continue;
          const geo = s.world.provinces[p.index]; if (!geo) continue;
          capitals[c.id] = { x: px(geo.centerNorm.x), y: py(geo.centerNorm.y), c, p };
        }
        // Offset labels vertically when capitals are close.
        const list = Object.values(capitals).sort((a, b) => a.y - b.y);
        for (let i = 1; i < list.length; i++) if (Math.abs(list[i].y - list[i - 1].y) < 20 * this.dpr && Math.abs(list[i].x - list[i - 1].x) < 70 * this.dpr) list[i].y = list[i - 1].y + 20 * this.dpr;
        for (const it of list) {
          const label = t(it.c.name);
          ctx.font = `bold ${Math.max(12, Math.round(13 * this.dpr))}px Georgia, serif`;
          const tw = ctx.measureText(label).width;
          ctx.fillStyle = 'rgba(10,14,22,0.72)';
          this.roundRect(ctx, it.x - tw / 2 - 6 * this.dpr, it.y - 25 * this.dpr, tw + 12 * this.dpr, 19 * this.dpr, 4 * this.dpr); ctx.fill();
          ctx.strokeStyle = it.c.color; ctx.lineWidth = 1.2 * this.dpr; ctx.stroke();
          ctx.fillStyle = '#f7e9c4'; ctx.fillText(label, it.x, it.y - 15 * this.dpr);
        }
      }
      if (zoom >= 2.0) {
        ctx.font = `${Math.round(11 * this.dpr)}px Georgia, serif`;
        for (const p of Object.values(s.provinces)) {
          const geo = s.world.provinces[p.index]; if (!geo) continue;
          const x = px(geo.centerNorm.x), y = py(geo.centerNorm.y) + 16 * this.dpr;
          if (x < -40 || y < -20 || x > cw + 40 || y > ch + 20) continue;
          const label = t(p.name);
          const tw = ctx.measureText(label).width;
          ctx.fillStyle = 'rgba(10,14,22,0.55)'; ctx.fillRect(x - tw / 2 - 3 * this.dpr, y - 7 * this.dpr, tw + 6 * this.dpr, 14 * this.dpr);
          ctx.fillStyle = '#f2e3bd'; ctx.fillText(label, x, y);
        }
      }
    }
    this.renderMinimap();
  }
  drawStar(ctx, x, y, r, fill, stroke) {
    ctx.save(); ctx.beginPath();
    for (let i = 0; i < 10; i++) { const rad = i % 2 === 0 ? r : r * 0.45; const a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); }
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 1.4; ctx.stroke(); ctx.restore();
  }
  drawArmyMarker(ctx, x, y, total, fill, stroke, inBattle, moving) {
    const d = this.dpr; const w = 26 * d, h = 17 * d;
    ctx.save();
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - w / 2, y - h / 2, w, h, 4 * d) : ctx.rect(x - w / 2, y - h / 2, w, h);
    ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = 1.6 * d; ctx.stroke();
    ctx.fillStyle = '#fff8e7'; ctx.font = `bold ${Math.round(10 * d)}px Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 2 * d; ctx.strokeText(total.toFixed(0), x, y + 0.5 * d); ctx.fillText(total.toFixed(0), x, y + 0.5 * d);
    if (inBattle) this.drawBattleMarker(ctx, x + w / 2, y - h / 2);
    if (moving) { ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.moveTo(x + w / 2 + 5 * d, y); ctx.lineTo(x + w / 2 - 1 * d, y - 4 * d); ctx.lineTo(x + w / 2 - 1 * d, y + 4 * d); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  }
  drawBattleMarker(ctx, x, y) {
    const d = this.dpr; ctx.save(); ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 2.2 * d;
    ctx.beginPath(); ctx.moveTo(x - 6 * d, y - 6 * d); ctx.lineTo(x + 6 * d, y + 6 * d); ctx.moveTo(x + 6 * d, y - 6 * d); ctx.lineTo(x - 6 * d, y + 6 * d); ctx.stroke(); ctx.restore();
  }
  drawFleetMarker(ctx, x, y, ships, fill) {
    const d = this.dpr; ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = fill; ctx.strokeStyle = '#f7e9c4'; ctx.lineWidth = 1.2 * d;
    ctx.beginPath(); ctx.moveTo(-8 * d, 1 * d); ctx.lineTo(8 * d, 1 * d); ctx.lineTo(5 * d, 6 * d); ctx.lineTo(-5 * d, 6 * d); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 1 * d); ctx.lineTo(0, -9 * d); ctx.lineTo(7 * d, -4 * d); ctx.closePath(); ctx.fillStyle = '#f4e7c0'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff8e7'; ctx.font = `bold ${Math.round(9 * d)}px Georgia, serif`; ctx.textAlign = 'center';
    ctx.fillText(String(ships), 0, 16 * d);
    ctx.restore();
  }
  roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  renderMinimap() {
    if (!this.minimap || !this.mctx) return;
    const m = this.mctx, mw = this.minimap.width, mh = this.minimap.height;
    m.clearRect(0, 0, mw, mh);
    m.drawImage(this.base, 0, 0, CACHE_W, CACHE_H, 0, 0, mw, mh);
    // viewport rectangle mapped from normalized coordinates
    m.strokeStyle = '#ffe08a'; m.lineWidth = 1.6;
    m.strokeRect(this.cam.x * mw - 12, this.cam.y * mh - 8, 24, 16);
    m.strokeStyle = 'rgba(0,0,0,0.7)'; m.lineWidth = 1; m.strokeRect(1, 1, mw - 2, mh - 2);
  }
  zoomBy(f) { this.cam.zoom = Math.max(0.75, Math.min(7, this.cam.zoom * f)); }
  panBy(dx, dy) { this.cam.x = this.clampCam(this.cam.x + dx / Math.max(1, this.cw) / 1.2, this.cam.zoom); this.cam.y = this.clampCam(this.cam.y + dy / Math.max(1, this.ch) / 1.2, this.cam.zoom); }
}

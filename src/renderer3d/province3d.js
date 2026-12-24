// World overlays for the unified map: borders, selection, towns, roads, rivers, lakes, routes,
// capitals, animated armies, fleets, battles and collision-free labels. All geometry is built at full
// relief height; the shaders scale terrain-following height with the camera's continuous 2D/3D blend.
import { t } from '../i18n.js';
import { heightAtNorm, MAP_HALF_W, MAP_HALF_H, hexRgb } from './terrain3d.js';
import { projectPoint } from './picking.js';
import { MAP_BORDER_STYLE, BORDER_DRAW_ORDER, MAP_ROUTE_STYLE, MAP_LABEL_STYLE, computeBorderSegments, buildRouteFeatures, layoutLabels } from './map_style.js';

export function nxToX(nx) { return (nx - 0.5) * MAP_HALF_W * 2; }
export function nyToZ(ny) { return (ny - 0.5) * MAP_HALF_H * 2; }

function geoIndex(state) {
  const m = new Map();
  for (const g of state.world.provinces) m.set(g.id, g);
  return m;
}
function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
}

// Province and country borders as GL_LINES geometry that follows the terrain height.
// Uses the shared border hierarchy from map_style.js: province edges are a single quiet line,
// realm edges are an opaque dark ink line flanked by a brass halo, and the selected realm is a
// bright gold line with a dark underlay. WebGL line width is fixed on most drivers, so the
// thicker hierarchy levels are emitted as three parallel lines in world space.
export function buildBorders(state, selectedProvince = null, selectedCountry = null, showBorders = true, heightScale = 1) {
  const empty = { positions: new Float32Array(0), colors: new Float32Array(0), count: 0, roles: { coast: 0, province: 0, realm: 0, selectedRealm: 0 } };
  if (!showBorders) return empty;
  const layers = computeBorderSegments(state, { selectedCountry, showBorders });
  const positions = [], colors = [];
  const roles = { coast: 0, province: 0, realm: 0, selectedRealm: 0 };
  const push = (nx, ny, col, lift) => {
    const x = nxToX(nx), z = nyToZ(ny);
    const y = heightAtNorm(state, Math.max(0.0001, Math.min(0.9999, nx)), Math.max(0.0001, Math.min(0.9999, ny))) * heightScale + lift;
    positions.push(x, y, z); colors.push(col[0], col[1], col[2], col[3]);
  };
  for (const role of BORDER_DRAW_ORDER) {
    const style = MAP_BORDER_STYLE[role];
    const segs = layers[role] || [];
    roles[role] = segs.length;
    const thick = style.thickness3d > 1;
    for (const seg of segs) {
      const [x1, y1, x2, y2] = seg;
      const lift = role === 'realm' || role === 'selectedRealm' ? 0.006 : 0.004;
      if (!thick) {
        push(x1, y1, style.rgba, lift); push(x2, y2, style.rgba, lift);
        continue;
      }
      // Parallel offsets in normalised map space (~0.0024 world units across the map width).
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      const ox = -dy / len * 0.0018, oy = dx / len * 0.0018;
      for (const k of [-1, 0, 1]) {
        const col = k === 0 ? style.rgba : style.haloRgba;
        push(x1 + ox * k, y1 + oy * k, col, lift); push(x2 + ox * k, y2 + oy * k, col, lift);
      }
    }
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), count: positions.length / 3, roles };
}

// Bright outline around the selected province derived from its real polygon rings.
export function buildProvinceHighlight(state, provinceId, heightScale = 1) {
  const geo = state.world.provinces.find(g => g.id === provinceId);
  const positions = [], colors = [];
  if (!geo) return { positions: new Float32Array(0), colors: new Float32Array(0), count: 0 };
  for (const ring of geo.polygon) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      for (const pt of [a, b]) {
        const nx = Math.max(0, Math.min(0.9999, pt[0] / state.world.w)), ny = Math.max(0, Math.min(0.9999, pt[1] / state.world.h));
        positions.push(nxToX(nx), heightAtNorm(state, nx, ny) * heightScale + 0.014, nyToZ(ny));
        const sp = MAP_BORDER_STYLE.selectedProvince.rgba;
        colors.push(sp[0], sp[1], sp[2], sp[3]);
      }
    }
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), count: positions.length / 3 };
}

// ------------------------------------------------------------------ deterministic rivers and lakes
const RIVER_CACHE = new WeakMap();

// Rivers are traced downhill through the province graph from high terrain toward the coast.
// Lakes are small neighbouring lowland basins; both are deterministic for a given world/seed.
export function getRiverNetwork(state) {
  const world = state.world;
  if (RIVER_CACHE.has(world)) return RIVER_CACHE.get(world);
  const geos = world.provinces;
  const byIndex = (i) => geos[i];
  const elevation = (g) => (g.terrain === 'mountains' ? 0.75 : g.terrain === 'hills' ? 0.42 : g.terrain === 'forest' ? 0.3 : g.terrain === 'plains' ? 0.18 : 0.12);
  const sources = geos.filter(g => g.terrain === 'mountains' || g.terrain === 'hills')
    .sort((a, b) => elevation(b) * b.area - elevation(a) * a.area || (a.id < b.id ? -1 : 1));
  const starts = [];
  for (const g of sources) {
    if (starts.length >= 7) break;
    if (starts.every(s => Math.hypot(s.centerNorm.x - g.centerNorm.x, s.centerNorm.y - g.centerNorm.y) > 0.2)) starts.push(g);
  }
  if (starts.length < 5) {
    for (const g of geos.slice().sort((a, b) => b.area - a.area)) {
      if (starts.length >= 5) break;
      if (starts.every(s => Math.hypot(s.centerNorm.x - g.centerNorm.x, s.centerNorm.y - g.centerNorm.y) > 0.16)) starts.push(g);
    }
  }
  const rivers = [];
  for (const start of starts) {
    const pts = [{ x: start.centerNorm.x, y: start.centerNorm.y }];
    const visited = new Set([start.index]);
    let cur = start;
    for (let step = 0; step < 12; step++) {
      const neighbors = cur.neighbors.map(byIndex).filter(Boolean).filter(n => !visited.has(n.index));
      if (!neighbors.length) break;
      // Prefer a lower neighbour; near the source the river may climb a little to find the sea.
      neighbors.sort((a, b) => (elevation(a) - elevation(b)) || (a.coastal === b.coastal ? 0 : a.coastal ? -1 : 1) || (a.area - b.area));
      const next = neighbors[0];
      visited.add(next.index);
      pts.push({ x: next.centerNorm.x, y: next.centerNorm.y });
      cur = next;
      if (next.coastal) {
        const seaGeo = next.seaNeighbors.map(byIndex).find(Boolean);
        if (seaGeo) {
          const dx = seaGeo.centerNorm.x - next.centerNorm.x, dy = seaGeo.centerNorm.y - next.centerNorm.y;
          const l = Math.hypot(dx, dy) || 1;
          pts.push({ x: Math.max(0.01, Math.min(0.99, next.centerNorm.x + (dx / l) * 0.05)), y: Math.max(0.01, Math.min(0.99, next.centerNorm.y + (dy / l) * 0.05)) });
        }
        break;
      }
    }
    if (pts.length >= 3) rivers.push({ id: 'river_' + start.id, points: pts, source: start.id });
  }
  const lakes = [];
  const lakeCandidates = geos.filter(g => !g.coastal && (g.terrain === 'forest' || g.terrain === 'hills' || g.terrain === 'plains'))
    .sort((a, b) => hash01(a.id + '|lake') - hash01(b.id + '|lake'));
  for (const g of lakeCandidates) {
    if (lakes.length >= 5) break;
    if (rivers.some(r => r.points.some(p => Math.hypot(p.x - g.centerNorm.x, p.y - g.centerNorm.y) < 0.02))) continue;
    if (lakes.some(l => Math.hypot(l.x - g.centerNorm.x, l.y - g.centerNorm.y) < 0.12)) continue;
    const off = hash01(g.id + '|off');
    lakes.push({ x: Math.max(0.05, Math.min(0.95, g.centerNorm.x + (off - 0.5) * 0.04)), y: Math.max(0.05, Math.min(0.95, g.centerNorm.y + (hash01(g.id + '|oy') - 0.5) * 0.05)), r: 0.011 + off * 0.008, province: g.id });
  }
  const out = { rivers, lakes };
  RIVER_CACHE.set(world, out);
  return out;
}

export function buildRiversAndLakes(state, heightScale = 1, detail = 1) {
  const positions = [], colors = [];
  const push = (x, z, col, lift = 0.008) => {
    const nx = Math.max(0, Math.min(0.9999, x)), ny = Math.max(0, Math.min(0.9999, z));
    positions.push(nxToX(nx), heightAtNorm(state, nx, ny) * heightScale + lift, nyToZ(ny));
    colors.push(col[0], col[1], col[2], col[3]);
  };
  const net = getRiverNetwork(state);
  const riverCol = [0.20, 0.44, 0.62, 0.72];
  for (const river of net.rivers) {
    for (let i = 0; i + 1 < river.points.length; i++) {
      const a = river.points[i], b = river.points[i + 1];
      const segs = 5;
      let prev = a;
      for (let s = 1; s <= segs; s++) {
        const f = s / segs;
        const p = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
        push(prev.x, prev.y, riverCol); push(p.x, p.y, riverCol);
        prev = p;
      }
    }
  }
  if (detail >= 0.45) {
    const lakeCol = [0.38, 0.7, 0.86, 0.88];
    for (const lake of net.lakes) {
      const sides = 12;
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2, b = ((i + 1) / sides) * Math.PI * 2;
        push(lake.x + Math.cos(a) * lake.r * 1.3, lake.y + Math.sin(a) * lake.r * 0.85, lakeCol, 0.007);
        push(lake.x + Math.cos(b) * lake.r * 1.3, lake.y + Math.sin(b) * lake.r * 0.85, lakeCol, 0.007);
      }
    }
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), count: positions.length / 3 };
}

// ------------------------------------------------------------------ roads between province centres
export function buildRoads(state, heightScale = 1, detail = 1) {
  const positions = [], colors = [];
  const geo = state.world.provinces;
  const roadCol = [0.72, 0.60, 0.38, 0.42];
  const push = (nx, ny, lift = 0.007) => {
    const x = Math.max(0, Math.min(0.9999, nx)), y = Math.max(0, Math.min(0.9999, ny));
    positions.push(nxToX(x), heightAtNorm(state, x, y) * heightScale + lift, nyToZ(y));
    colors.push(roadCol[0], roadCol[1], roadCol[2], roadCol[3]);
  };
  for (const a of geo) {
    const pa = state.provinces[a.id];
    const ra = pa ? (pa.buildings.road || 0) : 0;
    for (const nb of a.neighbors) {
      if (nb <= a.index) continue;
      const b = geo[nb]; if (!b) continue;
      const pb = state.provinces[b.id];
      const rb = pb ? (pb.buildings.road || 0) : 0;
      const lvl = Math.max(ra, rb);
      if (lvl <= 0) continue;
      // Level of detail: far views keep only highways (capital roads); close views show every built road.
      if (detail < 0.85 && lvl < 2) continue;
      if (detail < 0.45 && lvl < 2 && !(pa?.capital || pb?.capital)) continue;
      const segs = 7;
      let prev = a.centerNorm;
      for (let s = 1; s <= segs; s++) {
        const f = s / segs;
        const nx = a.centerNorm.x + (b.centerNorm.x - a.centerNorm.x) * f;
        const ny = a.centerNorm.y + (b.centerNorm.y - a.centerNorm.y) * f;
        push(prev.x, prev.y); push(nx, ny);
        prev = { x: nx, y: ny };
      }
    }
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), count: positions.length / 3 };
}

// Lines for trade routes and army movement orders (army orders follow their full path when known).
// Both views share buildRouteFeatures() and MAP_ROUTE_STYLE: trade routes are soft dotted cream
// lines, friendly army movement is solid azure, foreign army movement is solid coral. That keeps
// routes distinct from each other and from the dark ink / gold borders.
export function buildRoutes(state, heightScale = 1) {
  const positions = [], colors = [];
  const features = buildRouteFeatures(state);
  const line = (nx1, ny1, nx2, ny2, col, style) => {
    const steps = style.steps || 18;
    const lift = style.lift ?? 0.012, arc = style.arc ?? 0.012;
    const dottedEvery = style.dottedEvery || 0;
    for (let i = 0; i < steps; i++) {
      if (dottedEvery && i % dottedEvery !== 0) continue;
      const f1 = i / steps, f2 = (i + 1) / steps;
      for (const f of [f1, f2]) {
        const nx = Math.max(0, Math.min(0.9999, nx1 + (nx2 - nx1) * f)), ny = Math.max(0, Math.min(0.9999, ny1 + (ny2 - ny1) * f));
        const y = Math.max(heightAtNorm(state, nx, ny) * heightScale, 0.02) + lift + Math.sin(f * Math.PI) * arc;
        positions.push(nxToX(nx), y, nyToZ(ny)); colors.push(col[0], col[1], col[2], col[3]);
      }
    }
  };
  const tradeStyle = MAP_ROUTE_STYLE.trade;
  for (const tr of features.trade) {
    line(tr.from.x, tr.from.y, tr.to.x, tr.to.y, tradeStyle.rgba, tradeStyle);
  }
  const friendlyStyle = MAP_ROUTE_STYLE.army, foreignStyle = MAP_ROUTE_STYLE.armyForeign;
  for (const army of features.armies) {
    const style = army.friendly ? friendlyStyle : foreignStyle;
    for (let i = 0; i + 1 < army.points.length; i++) {
      const a = army.points[i], b = army.points[i + 1];
      line(a.x, a.y, b.x, b.y, style.rgba, style);
    }
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), count: positions.length / 3, tradeRoutes: features.trade.length, armyRoutes: features.armies.length };
}

// Animated army position: interpolates along the current movement step using its order progress.
export function armyDisplayNorm(state, army, byId = null) {
  const map = byId || geoIndex(state);
  const order = army.order;
  if (order && order.type === 'move' && order.steps && order.steps[order.step]) {
    const cur = state.provinces[army.province];
    const fromGeo = cur ? map.get(cur.id) : null;
    const nextGeo = map.get(order.steps[order.step].to);
    if (fromGeo && nextGeo) {
      const f = Math.max(0, Math.min(1, (order.progress || 0) / Math.max(1, order.days || 1)));
      return { x: fromGeo.centerNorm.x + (nextGeo.centerNorm.x - fromGeo.centerNorm.x) * f, y: fromGeo.centerNorm.y + (nextGeo.centerNorm.y - fromGeo.centerNorm.y) * f };
    }
  }
  const p = state.provinces[army.province];
  const g = p ? map.get(p.id) : null;
  return g ? { x: g.centerNorm.x, y: g.centerNorm.y } : { x: 0.5, y: 0.5 };
}

// Solid 3D markers: capitals (tall golden octahedra), settlements (town blocks), armies (country-coloured prisms),
// fleets (blue wedges) and battles (red spikes). All heights scale with the camera relief in the shader.
export function buildMarkers(state, opts = {}) {
  const options = typeof opts === 'number' ? { heightScale: opts } : opts;
  const heightScale = options.heightScale != null ? options.heightScale : 1;
  const detail = options.detail != null ? options.detail : 1;
  const positions = [], colors = [];
  const tri = (a, b, c, col) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) colors.push(col[0], col[1], col[2], col[3]);
  };
  const octa = (cx, cy, cz, r, h, col) => {
    const top = [cx, cy + h, cz], bot = [cx, cy - h * 0.3, cz];
    const ring = [[cx + r, cy, cz], [cx, cy, cz + r], [cx - r, cy, cz], [cx, cy, cz - r]];
    for (let i = 0; i < 4; i++) {
      const a = ring[i], b = ring[(i + 1) % 4];
      tri(top, a, b, col); tri(bot, b, a, col);
    }
  };
  const box = (cx, cy, cz, s, h, col, colTop) => {
    const hw = s, hh = h;
    const p = [[cx - hw, cy, cz - hw], [cx + hw, cy, cz - hw], [cx + hw, cy, cz + hw], [cx - hw, cy, cz + hw]];
    const t = p.map(q => [q[0], cy + hh, q[2]]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      tri(p[i], p[j], t[j], col); tri(p[i], t[j], t[i], col);
    }
    tri(t[0], t[1], t[2], colTop || col); tri(t[0], t[2], t[3], colTop || col);
  };
  const byId = geoIndex(state);
  const markerBase = (nx, ny) => ({ x: nxToX(nx), z: nyToZ(ny), y: heightAtNorm(state, nx, ny) * heightScale + 0.002 });

  // Settlements: every non-capital province gets a town block, scaled by development and urbanisation.
  // Far zoom levels use a lower level of detail and only show more important towns.
  for (const p of Object.values(state.provinces)) {
    if (p.capital) continue;
    const geo = byId.get(p.id); if (!geo) continue;
    const urban = p.urbanShare || 0.15;
    const important = p.development >= 4 || urban > 0.3;
    if (detail < 0.4 && !important) continue;
    if (detail >= 0.4 && detail < 0.75 && !important) continue;
    const off = hash01(p.id + '|town');
    const nx = Math.max(0.01, Math.min(0.99, geo.centerNorm.x + (off - 0.5) * 0.022));
    const ny = Math.max(0.01, Math.min(0.99, geo.centerNorm.y + (hash01(p.id + '|towny') - 0.5) * 0.026));
    const base = markerBase(nx, ny);
    const owner = state.countries[p.controller] || state.countries[p.owner];
    const col = hexRgb(owner?.color2 || '#b7a17a');
    const wall = [col[0] * 0.82 + 0.08, col[1] * 0.82 + 0.07, col[2] * 0.82 + 0.05, 1];
    const roof = [Math.min(1, col[0] * 1.16 + 0.1), Math.min(1, col[1] * 1.12 + 0.08), Math.min(1, col[2] * 1.08 + 0.05), 1];
    const size = 0.0035 + Math.min(0.0045, (p.development || 1) * 0.00055 + urban * 0.009);
    const height = 0.007 + Math.min(0.03, (p.population / 90000) * 0.012 + (p.development || 1) * 0.0018 + urban * 0.02);
    box(base.x, base.y, base.z, size, height, wall, roof);
  }

  // Capitals with a small banner pillar and golden crown marker.
  for (const c of Object.values(state.countries)) {
    if (c.defeated) continue;
    const p = state.provinces[c.capital]; if (!p) continue;
    const geo = byId.get(c.capital); if (!geo) continue;
    const base = markerBase(geo.centerNorm.x, geo.centerNorm.y);
    const col = hexRgb(c.color).concat(1);
    const gold = hexRgb(c.color2 || '#f0c96a').concat(1);
    box(base.x, base.y, base.z, 0.011, 0.046, col, gold);
    octa(base.x, base.y + 0.072, base.z, 0.012, 0.024, gold);
  }

  // Armies: prisms whose height grows with strength; they move smoothly along current orders.
  const byProv = {};
  for (const a of state.armies) { if (a.strength <= 0.2) continue; (byProv[a.province] ||= []).push(a); }
  for (const [pid, list] of Object.entries(byProv)) {
    list.forEach((a, i) => {
      const pos = armyDisplayNorm(state, a, byId);
      const spread = 0.018;
      const nx = Math.max(0.01, Math.min(0.99, pos.x + (i - (list.length - 1) / 2) * spread));
      const ny = Math.max(0.01, Math.min(0.99, pos.y + 0.022));
      const base = markerBase(nx, ny);
      const c = state.countries[a.country];
      const col = hexRgb(c?.color || '#cccccc').concat(1);
      const top = hexRgb(c?.color2 || '#ffe5a0').concat(1);
      box(base.x, base.y, base.z, 0.007, 0.022 + Math.min(0.045, a.strength * 0.0026), col, top);
      if (a.order) octa(base.x, base.y + 0.072 + Math.min(0.03, a.strength * 0.0015), base.z, 0.007, 0.014, [1.0, 0.86, 0.42, 1]);
      // 1.9.0: fieldworks and war-weariness are visible on the map: brass earthwork blocks for entrenchment, a grey notch when shaken.
      const prov = state.provinces[a.province];
      const ent = prov?.entrenchment || 0;
      if (ent >= 15) box(base.x - 0.011, base.y, base.z, 0.0045, 0.006 + Math.min(0.018, ent * 0.00022), [0.44, 0.37, 0.25, 1], [0.84, 0.73, 0.5, 1]);
      if (a.shaken) octa(base.x, base.y + 0.045 + Math.min(0.02, a.strength * 0.001), base.z, 0.0045, 0.009, [0.74, 0.74, 0.74, 1]);
    });
  }
  // Fleets: blue wedges at sea near the port province.
  for (const f of state.fleets) {
    const p = state.provinces[f.province]; if (!p) continue; const geo = byId.get(p.id); if (!geo) continue;
    const base = markerBase(geo.centerNorm.x - 0.016, geo.centerNorm.y + 0.02);
    const fleetScale = Math.min(1.8, 0.75 + (f.strength || 0) * 0.012);
    box(base.x, Math.max(base.y, 0.014), base.z, 0.007 * fleetScale, 0.014 * fleetScale, [0.25, 0.55, 0.78, 1], [0.7, 0.9, 1, 1]);
    const col = [0.93, 0.95, 1, 1];
    const bx = base.x, bz = base.z, by = Math.max(base.y, 0.014) + 0.03 * fleetScale;
    tri([bx, by, bz], [bx + 0.014 * fleetScale, by + 0.004, bz], [bx, by + 0.016 * fleetScale, bz], col);
  }
  // Battles: red spikes above the battlefield.
  for (const b of state.battles) {
    if (b.status !== 'active') continue;
    const p = state.provinces[b.province]; if (!p) continue; const geo = byId.get(p.id); if (!geo) continue;
    const base = markerBase(geo.centerNorm.x, geo.centerNorm.y);
    octa(base.x, base.y + 0.06, base.z, 0.014, 0.035, [1.0, 0.28, 0.16, 1]);
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), count: positions.length / 3 };
}

// Visible labels placed by the shared truncation and collision helper in map_style.js.
// Country names have priority and may move further to avoid overlapping each other; long EN/DE/PL
// names are truncated with an ellipsis to the shared width budget instead of spilling over
// neighbours. The full name stays available as fullText (tooltip/tests). Flat 2D, tilted 3D,
// close and far zoom levels each use their own level of label detail.
export function buildLabels(state, camera, width, height, density = 1, showLabels = true, opts = {}) {
  if (!showLabels || !state) return [];
  const { viewProj } = camera.matrices();
  const relief = opts.heightScale != null ? opts.heightScale : (typeof camera.reliefScale === 'function' ? camera.reliefScale() : 1);
  const blend = typeof camera.viewBlend === 'number' ? camera.viewBlend : 1;
  const flat = blend < 0.5;
  const dist = camera.dist ?? 1.55;
  const byId = geoIndex(state);
  const candidates = [];
  const toScreen = (nx, ny, lift = 0.02) => {
    const x = nxToX(nx), z = nyToZ(ny), y = heightAtNorm(state, nx, ny) * relief + lift;
    const pr = projectPoint(viewProj, x, y, z);
    if (!pr) return null;
    return { x: (pr.x * 0.5 + 0.5) * width, y: (0.5 - pr.y * 0.5) * height, w: pr.w };
  };
  const visible = (s, marginX = 70, marginY = 28) => s && s.x > -marginX && s.x < width + marginX && s.y > -marginY && s.y < height + marginY;
  const measureCountry = (str) => str.length * 11.2;
  const measureSelected = (str) => str.length * 7.2;
  const measureProvince = (str) => str.length * 6.2;
  const measureArmy = (str) => str.length * 6.6;

  for (const c of Object.values(state.countries)) {
    if (c.defeated) continue;
    const p = state.provinces[c.capital]; if (!p) continue;
    const geo = byId.get(c.capital); if (!geo) continue;
    const s = toScreen(geo.centerNorm.x, geo.centerNorm.y, 0.11);
    if (visible(s, 120, 40)) candidates.push({ id: 'country:' + c.id, text: t(c.name), fullText: t(c.name), x: s.x, y: s.y - 6, kind: 'country', color: '#ffe7a8', priority: opts.selectedCountry === c.id ? MAP_LABEL_STYLE.country.selectedPriority : MAP_LABEL_STYLE.country.priority, maxWidth: MAP_LABEL_STYLE.country.maxWidth, padX: 11, height: 23, measure: measureCountry });
  }
  if (opts.selectedProvince) {
    const p = state.provinces[opts.selectedProvince];
    const geo = p ? byId.get(p.id) : null;
    if (p && geo) {
      const s = toScreen(geo.centerNorm.x, geo.centerNorm.y, 0.05);
      if (visible(s, 70, 30)) candidates.push({ id: 'province:' + p.id, text: t(p.name), x: s.x, y: s.y, kind: 'province', color: '#fff3c9', priority: MAP_LABEL_STYLE.province.selectedPriority, selected: true, maxWidth: MAP_LABEL_STYLE.province.maxWidth, padX: 8, height: 18, measure: measureSelected });
    }
  }
  if (opts.hoverProvince && opts.hoverProvince !== opts.selectedProvince) {
    const p = state.provinces[opts.hoverProvince];
    const geo = p ? byId.get(p.id) : null;
    if (p && geo) {
      const s = toScreen(geo.centerNorm.x, geo.centerNorm.y, 0.05);
      if (visible(s, 60, 30)) candidates.push({ id: 'province:' + p.id, text: t(p.name), x: s.x, y: s.y, kind: 'province', color: '#fff0c0', priority: MAP_LABEL_STYLE.province.hoverPriority, maxWidth: MAP_LABEL_STYLE.province.maxWidth, padX: 5, height: 16, measure: measureProvince });
    }
  }
  const showProvinceNames = density > 0.55 && (flat ? dist < 1.46 : dist < 1.32);
  if (showProvinceNames) {
    for (const p of Object.values(state.provinces)) {
      if (opts.selectedProvince === p.id || opts.hoverProvince === p.id || p.capital) continue;
      const geo = byId.get(p.id); if (!geo) continue;
      const s = toScreen(geo.centerNorm.x, geo.centerNorm.y, 0.032);
      if (visible(s, 50, 24)) candidates.push({ id: 'province:' + p.id, text: t(p.name), x: s.x, y: s.y, kind: 'province', color: '#f4e6c4', priority: MAP_LABEL_STYLE.province.priority, maxWidth: MAP_LABEL_STYLE.province.maxWidth, padX: 4, height: 16, measure: measureProvince });
    }
  }
  const armyDist = flat ? 1.82 : 1.55;
  if (dist < armyDist && density > 0.45) {
    for (const a of state.armies) {
      if (a.strength <= 0.2) continue;
      const pos = armyDisplayNorm(state, a, byId);
      const s = toScreen(pos.x, pos.y, 0.1);
      if (visible(s, 36, 24)) candidates.push({ id: 'army:' + a.id, text: `${Math.round(a.strength)}`, x: s.x, y: s.y, kind: 'army', color: '#ffffff', priority: MAP_LABEL_STYLE.army.priority, maxWidth: 60, padX: 5, height: 14, measure: measureArmy });
    }
  }
  const placed = layoutLabels(candidates, { x0: 0, y0: 0, x1: width, y1: height }, (str) => String(str).length * 7);
  return placed.map((lb) => { const out = { ...lb }; delete out.measure; return out; });
}

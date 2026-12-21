// World overlays for the unified map: borders, selection, towns, roads, rivers, lakes, routes,
// capitals, animated armies, fleets, battles and collision-free labels. All geometry is built at full
// relief height; the shaders scale terrain-following height with the camera's continuous 2D/3D blend.
import { t } from '../i18n.js';
import { heightAtNorm, MAP_HALF_W, MAP_HALF_H, hexRgb } from './terrain3d.js';
import { projectPoint } from './picking.js';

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
export function buildBorders(state, selectedProvince = null, selectedCountry = null, showBorders = true, heightScale = 1) {
  const w = state.world.w, h = state.world.h;
  const positions = [], colors = [];
  const push = (x, z, col) => {
    const nx = x / (MAP_HALF_W * 2) + 0.5, nz = z / (MAP_HALF_H * 2) + 0.5;
    const y = heightAtNorm(state, Math.max(0, Math.min(0.9999, nx)), Math.max(0, Math.min(0.9999, nz))) * heightScale + 0.004;
    positions.push(x, y, z); colors.push(col[0], col[1], col[2], col[3]);
  };
  if (!showBorders) return { positions: new Float32Array(0), colors: new Float32Array(0), count: 0 };
  const selProv = selectedProvince ? state.world.provinces.find(g => g.id === selectedProvince) : null;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = state.world.cellProv[y * w + x]; if (a < 0) continue;
    const pa = state.provinces[state.world.provinces[a].id];
    const ax0 = (x / w - 0.5) * MAP_HALF_W * 2, ax1 = ((x + 1) / w - 0.5) * MAP_HALF_W * 2;
    const az0 = (y / h - 0.5) * MAP_HALF_H * 2, az1 = ((y + 1) / h - 0.5) * MAP_HALF_H * 2;
    const edge = (bx, by, x0, z0, x1, z1) => {
      if (bx < 0 || by < 0 || bx >= w || by >= h) return;
      const b = state.world.cellProv[by * w + bx];
      if (b === a) return;
      if (b < 0) {
        // Coastline: a subtle dark edge gives the land a clear silhouette against the water.
        push(x0, z0, [0.06, 0.1, 0.12, 0.55]); push(x1, z1, [0.06, 0.1, 0.12, 0.55]);
        return;
      }
      const pb = state.provinces[state.world.provinces[b].id];
      const countryDiff = pa && pb && (pa.owner !== pb.owner || pa.controller !== pb.controller);
      const selEdge = selProv && (a === selProv.index) !== (b === selProv.index);
      const countrySel = selectedCountry && pa && pb && ((pa.owner === selectedCountry) !== (pb.owner === selectedCountry) || (pa.controller === selectedCountry) !== (pb.controller === selectedCountry));
      let col;
      if (selEdge) col = [1.0, 0.86, 0.42, 0.98];
      else if (countrySel) col = [1.0, 0.8, 0.35, 0.95];
      else if (countryDiff) col = [0.09, 0.06, 0.03, 0.92];
      else col = [0.07, 0.055, 0.035, 0.6];
      push(x0, z0, col); push(x1, z1, col);
    };
    edge(x + 1, y, ax1, az0, ax1, az1);
    edge(x, y + 1, ax0, az1, ax1, az1);
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), count: positions.length / 3 };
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
        positions.push(nxToX(nx), heightAtNorm(state, nx, ny) * heightScale + 0.012, nyToZ(ny));
        colors.push(1.0, 0.9, 0.5, 1.0);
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
export function buildRoutes(state, heightScale = 1) {
  const positions = [], colors = [];
  const line = (nx1, ny1, nx2, ny2, col, lift = 0.012, steps = 14, dashed = false, arc = 0.012) => {
    for (let i = 0; i < steps; i++) {
      if (dashed && i % 2 === 1) continue;
      const f1 = i / steps, f2 = (i + 1) / steps;
      for (const f of [f1, f2]) {
        const nx = Math.max(0, Math.min(0.9999, nx1 + (nx2 - nx1) * f)), ny = Math.max(0, Math.min(0.9999, ny1 + (ny2 - ny1) * f));
        const y = Math.max(heightAtNorm(state, nx, ny) * heightScale, 0.02) + lift + Math.sin(f * Math.PI) * arc;
        positions.push(nxToX(nx), y, nyToZ(ny)); colors.push(col[0], col[1], col[2], col[3]);
      }
    }
  };
  const byId = geoIndex(state);
  const center = (cid) => { const c = state.countries[cid]; const p = c ? state.provinces[c.capital] : null; return p ? byId.get(p.id)?.centerNorm : null; };
  // Trade routes are quiet dotted ink lines that follow the terrain gently.
  for (const ag of state.trade.agreements) {
    const a = center(ag.a), b = center(ag.b);
    if (a && b) line(a.x, a.y, b.x, b.y, [0.85, 0.76, 0.55, 0.16], 0.007, 28, true, 0.003);
  }
  for (const army of state.armies) {
    if (!army.order || army.order.type !== 'move') continue;
    const stepList = (army.order.steps || []).slice(army.order.step || 0);
    if (!stepList.length) continue;
    const startGeo = byId.get(army.province); if (!startGeo) continue;
    const col = army.country === state.playerId ? [1.0, 0.84, 0.35, 0.85] : [1.0, 0.4, 0.3, 0.58];
    let prev = startGeo.centerNorm;
    for (const st of stepList) {
      const g = byId.get(st.to); if (!g) continue;
      line(prev.x, prev.y, g.centerNorm.x, g.centerNorm.y, col, 0.03, 18, false, 0.016);
      prev = g.centerNorm;
    }
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), count: positions.length / 3 };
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

// Visible labels with a simple collision pass and priority order.
// Flat 2D, tilted 3D, close and far zoom levels each use a different level of label detail.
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

  for (const c of Object.values(state.countries)) {
    if (c.defeated) continue;
    const p = state.provinces[c.capital]; if (!p) continue;
    const geo = byId.get(c.capital); if (!geo) continue;
    const s = toScreen(geo.centerNorm.x, geo.centerNorm.y, 0.11);
    if (visible(s, 110, 35)) candidates.push({ text: t(c.name), x: s.x, y: s.y, kind: 'country', color: '#ffe7a8', priority: opts.selectedCountry === c.id ? 112 : 90 });
  }
  if (opts.selectedProvince) {
    const p = state.provinces[opts.selectedProvince];
    const geo = p ? byId.get(p.id) : null;
    if (p && geo) {
      const s = toScreen(geo.centerNorm.x, geo.centerNorm.y, 0.05);
      if (visible(s, 70, 30)) candidates.push({ text: t(p.name), x: s.x, y: s.y, kind: 'province', color: '#fff3c9', priority: 122, selected: true });
    }
  }
  if (opts.hoverProvince && opts.hoverProvince !== opts.selectedProvince) {
    const p = state.provinces[opts.hoverProvince];
    const geo = p ? byId.get(p.id) : null;
    if (p && geo) {
      const s = toScreen(geo.centerNorm.x, geo.centerNorm.y, 0.05);
      if (visible(s, 60, 30)) candidates.push({ text: t(p.name), x: s.x, y: s.y, kind: 'province', color: '#fff0c0', priority: 118 });
    }
  }
  const showProvinceNames = density > 0.55 && (flat ? dist < 1.46 : dist < 1.32);
  if (showProvinceNames) {
    for (const p of Object.values(state.provinces)) {
      if (opts.selectedProvince === p.id || opts.hoverProvince === p.id || p.capital) continue;
      const geo = byId.get(p.id); if (!geo) continue;
      const s = toScreen(geo.centerNorm.x, geo.centerNorm.y, 0.032);
      if (visible(s, 50, 24)) candidates.push({ text: t(p.name), x: s.x, y: s.y, kind: 'province', color: '#f4e6c4', priority: 30 });
    }
  }
  const armyDist = flat ? 1.82 : 1.55;
  if (dist < armyDist && density > 0.45) {
    for (const a of state.armies) {
      if (a.strength <= 0.2) continue;
      const pos = armyDisplayNorm(state, a, byId);
      const s = toScreen(pos.x, pos.y, 0.1);
      if (visible(s, 36, 24)) candidates.push({ text: `${Math.round(a.strength)}`, x: s.x, y: s.y, kind: 'army', color: '#ffffff', priority: 55 });
    }
  }
  // Place higher-priority labels first and skip overlapping lower-priority text.
  candidates.sort((a, b) => (b.priority || 0) - (a.priority || 0) || a.y - b.y || a.x - b.x);
  const placed = [];
  const out = [];
  for (const lb of candidates) {
    const wide = lb.kind === 'country' || lb.selected;
    const tw = lb.kind === 'country' ? lb.text.length * 11.2 + 22 : lb.text.length * (wide ? 7.2 : 6.2) + (wide ? 16 : 10);
    const th = wide ? 23 : 16;
    const makeRect = (y) => ({ x0: lb.x - tw / 2, x1: lb.x + tw / 2, y0: y - th, y1: y + (wide ? 4 : 2) });
    const collides = (r) => placed.some(p => !(r.x1 + 3 < p.x0 || r.x0 - 3 > p.x1 || r.y1 + 2 < p.y0 || r.y0 - 2 > p.y1));
    let rect = makeRect(lb.y);
    // Country names are essential: nudge them upward/downward instead of dropping them when capitals are close.
    if (lb.kind === 'country' && collides(rect)) {
      for (const dy of [-24, 24, -48, 48]) {
        const alt = makeRect(lb.y + dy);
        if (alt.x1 < 0 || alt.x0 > width || alt.y1 < 0 || alt.y0 > height) continue;
        if (!collides(alt)) { lb.y += dy; rect = alt; break; }
      }
    }
    if (rect.x1 < 0 || rect.x0 > width || rect.y1 < 0 || rect.y0 > height) continue;
    if (collides(rect) && (lb.priority || 0) < 100) continue;
    placed.push(rect);
    out.push(lb);
  }
  return out;
}

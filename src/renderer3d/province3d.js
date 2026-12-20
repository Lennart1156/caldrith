// 3D province borders, selection outlines, capitals, army/fleet markers, trade routes and movement orders.
import { t } from '../i18n.js';
import { heightAtNorm, MAP_HALF_W, MAP_HALF_H, hexRgb } from './terrain3d.js';
import { projectPoint } from './picking.js';

export function nxToX(nx) { return (nx - 0.5) * MAP_HALF_W * 2; }
export function nyToZ(ny) { return (ny - 0.5) * MAP_HALF_H * 2; }

// Province and country borders as GL_LINES geometry that follows the terrain height.
export function buildBorders(state, selectedProvince = null, selectedCountry = null, showBorders = true) {
  const w = state.world.w, h = state.world.h;
  const positions = [], colors = [];
  const push = (x, z, col) => {
    const nx = x / (MAP_HALF_W * 2) + 0.5, nz = z / (MAP_HALF_H * 2) + 0.5;
    const y = heightAtNorm(state, Math.max(0, Math.min(0.9999, nx)), Math.max(0, Math.min(0.9999, nz))) + 0.006;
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
      const countrySel = selectedCountry && pa && pb && ((pa.owner === selectedCountry) !== (pb.owner === selectedCountry));
      let col;
      if (selEdge) col = [1.0, 0.86, 0.42, 0.98];
      else if (countrySel) col = [1.0, 0.8, 0.35, 0.95];
      else if (countryDiff) col = [0.09, 0.06, 0.03, 0.92];
      else col = [0.16, 0.13, 0.09, 0.42];
      push(x0, z0, col); push(x1, z1, col);
    };
    edge(x + 1, y, ax1, az0, ax1, az1);
    edge(x, y + 1, ax0, az1, ax1, az1);
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), count: positions.length / 3 };
}

// Bright outline around the selected province derived from its real polygon rings.
export function buildProvinceHighlight(state, provinceId) {
  const geo = state.world.provinces.find(g => g.id === provinceId);
  const positions = [], colors = [];
  if (!geo) return { positions: new Float32Array(0), colors: new Float32Array(0), count: 0 };
  for (const ring of geo.polygon) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      for (const pt of [a, b]) {
        const nx = Math.max(0, Math.min(0.9999, pt[0] / state.world.w)), ny = Math.max(0, Math.min(0.9999, pt[1] / state.world.h));
        positions.push(nxToX(nx), heightAtNorm(state, nx, ny) + 0.014, nyToZ(ny));
        colors.push(1.0, 0.9, 0.5, 1.0);
      }
    }
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), count: positions.length / 3 };
}

// Lines for trade routes and army movement orders.
export function buildRoutes(state) {
  const positions = [], colors = [];
  const line = (nx1, ny1, nx2, ny2, col) => {
    const steps = 12;
    for (let i = 0; i < steps; i++) {
      const f1 = i / steps, f2 = (i + 1) / steps;
      for (const f of [f1, f2]) {
        const nx = nx1 + (nx2 - nx1) * f, ny = ny1 + (ny2 - ny1) * f;
        const y = Math.max(heightAtNorm(state, nx, ny), 0.02) + 0.02 + Math.sin(f * Math.PI) * 0.045;
        positions.push(nxToX(nx), y, nyToZ(ny)); colors.push(col[0], col[1], col[2], col[3]);
      }
    }
  };
  const center = (cid) => { const c = state.countries[cid]; const p = c ? state.provinces[c.capital] : null; return p ? state.world.provinces[p.index]?.centerNorm : null; };
  for (const ag of state.trade.agreements) {
    const a = center(ag.a), b = center(ag.b);
    if (a && b) line(a.x, a.y, b.x, b.y, [0.55, 0.85, 0.95, 0.55]);
  }
  for (const army of state.armies) {
    if (!army.order || army.order.type !== 'move') continue;
    const fromGeo = state.world.provinces.find(g => g.id === army.province);
    const target = army.order.target;
    const toGeo = state.world.provinces.find(g => g.id === target);
    if (!fromGeo || !toGeo) continue;
    const a = fromGeo.centerNorm, b = toGeo.centerNorm;
    line(a.x, a.y, b.x, b.y, army.country === state.playerId ? [1.0, 0.84, 0.35, 0.85] : [1.0, 0.4, 0.3, 0.6]);
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), count: positions.length / 3 };
}

// Solid 3D markers: capitals (tall golden octahedra), armies (country-coloured prisms), fleets (blue wedges), battles (red spikes).
export function buildMarkers(state) {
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
      tri(top, a, b, col);
      tri(bot, b, a, col);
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
  const markerBase = (nx, ny) => ({ x: nxToX(nx), z: nyToZ(ny), y: heightAtNorm(state, nx, ny) + 0.002 });
  // Capitals with a small banner pillar.
  for (const c of Object.values(state.countries)) {
    const p = state.provinces[c.capital]; if (!p) continue;
    const geo = state.world.provinces[p.index]; if (!geo) continue;
    const base = markerBase(geo.centerNorm.x, geo.centerNorm.y);
    const col = hexRgb(c.color).concat(1);
    const gold = hexRgb(c.color2 || '#f0c96a').concat(1);
    box(base.x, base.y, base.z, 0.011, 0.042, col, gold);
    octa(base.x, base.y + 0.068, base.z, 0.012, 0.022, gold);
  }
  // Armies: prisms whose height grows with strength; spread multiple armies in one province.
  const byProv = {};
  for (const a of state.armies) { if (a.strength <= 0.2) continue; (byProv[a.province] ||= []).push(a); }
  for (const [pid, list] of Object.entries(byProv)) {
    const p = state.provinces[pid]; if (!p) continue; const geo = state.world.provinces[p.index]; if (!geo) continue;
    list.forEach((a, i) => {
      const ang = (i / Math.max(1, list.length)) * Math.PI * 2;
      const nx = Math.max(0.01, Math.min(0.99, geo.centerNorm.x + Math.cos(ang) * 0.022)), ny = Math.max(0.01, Math.min(0.99, geo.centerNorm.y + Math.sin(ang) * 0.03));
      const base = markerBase(nx, ny);
      const c = state.countries[a.country];
      const col = hexRgb(c?.color || '#cccccc').concat(1);
      const top = hexRgb(c?.color2 || '#ffe5a0').concat(1);
      box(base.x, base.y, base.z, 0.007, 0.02 + Math.min(0.04, a.strength * 0.0025), col, top);
    });
  }
  // Fleets: blue wedges at sea near the port province.
  for (const f of state.fleets) {
    const p = state.provinces[f.province]; if (!p) continue; const geo = state.world.provinces[p.index]; if (!geo) continue;
    const base = markerBase(geo.centerNorm.x - 0.016, geo.centerNorm.y + 0.02);
    box(base.x, Math.max(base.y, 0.014), base.z, 0.007, 0.014, [0.25, 0.55, 0.78, 1], [0.7, 0.9, 1, 1]);
    const col = [0.93, 0.95, 1, 1];
    const bx = base.x, bz = base.z, by = Math.max(base.y, 0.014) + 0.03;
    tri([bx, by, bz], [bx + 0.014, by + 0.004, bz], [bx, by + 0.016, bz], col);
  }
  // Battles: red spikes above the battlefield.
  for (const b of state.battles) {
    if (b.status !== 'active') continue;
    const p = state.provinces[b.province]; if (!p) continue; const geo = state.world.provinces[p.index]; if (!geo) continue;
    const base = markerBase(geo.centerNorm.x, geo.centerNorm.y);
    octa(base.x, base.y + 0.06, base.z, 0.014, 0.035, [1.0, 0.28, 0.16, 1]);
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), count: positions.length / 3 };
}

// Visible labels over the 3D world (capital names, province names at close zoom, army strength).
export function buildLabels(state, camera, width, height, density = 1, showLabels = true) {
  if (!showLabels || !state) return [];
  const { viewProj } = camera.matrices();
  const labels = [];
  const toScreen = (nx, ny, lift = 0.02) => {
    const x = nxToX(nx), z = nyToZ(ny), y = heightAtNorm(state, nx, ny) + lift;
    const pr = projectPoint(viewProj, x, y, z);
    if (!pr) return null;
    return { x: (pr.x * 0.5 + 0.5) * width, y: (0.5 - pr.y * 0.5) * height, w: pr.w };
  };
  for (const c of Object.values(state.countries)) {
    const p = state.provinces[c.capital]; if (!p) continue;
    const geo = state.world.provinces[p.index]; if (!geo) continue;
    const s = toScreen(geo.centerNorm.x, geo.centerNorm.y, 0.12);
    if (s && s.x > -80 && s.x < width + 80 && s.y > -30 && s.y < height + 30) labels.push({ text: t(c.name), x: s.x, y: s.y, kind: 'country', color: '#ffe7a8' });
  }
  if (camera.dist < 1.05 && density > 0.55) {
    for (const p of Object.values(state.provinces)) {
      const geo = state.world.provinces[p.index]; if (!geo) continue;
      const s = toScreen(geo.centerNorm.x, geo.centerNorm.y, 0.032);
      if (s && s.x > -40 && s.x < width + 40 && s.y > -20 && s.y < height + 20) labels.push({ text: t(p.name), x: s.x, y: s.y, kind: 'province', color: '#f4e6c4' });
    }
  }
  if (camera.dist < 1.35) {
    for (const a of state.armies) {
      if (a.strength <= 0.2) continue; const p = state.provinces[a.province]; if (!p) continue; const geo = state.world.provinces[p.index]; if (!geo) continue;
      const s = toScreen(geo.centerNorm.x, geo.centerNorm.y, 0.11);
      if (s && s.x > -30 && s.x < width + 30 && s.y > -20 && s.y < height + 20) labels.push({ text: `${Math.round(a.strength)}`, x: s.x, y: s.y, kind: 'army', color: '#ffffff' });
    }
  }
  return labels;
}

// Grand Strategy world map: deterministic province raster over Europe, borders, adjacency, sea crossings and polygons.
import { EUROPE_BOUNDS, europeCountryAt, europeLandAt } from '../mapgen.js';
import { GS_COUNTRIES, GS_PROVINCE_SEEDS, GS_CLASSIC_PROVINCE_IDS } from './data_countries.js';
import { GS_TERRAINS } from './data_world.js';

export const GRID_W = 160;
export const GRID_H = 100;
const WORLD_CACHE = new Map();

export function lonToGrid(lon, lat) {
  return {
    x: ((lon - EUROPE_BOUNDS.lonMin) / (EUROPE_BOUNDS.lonMax - EUROPE_BOUNDS.lonMin)) * GRID_W,
    y: ((EUROPE_BOUNDS.latMax - lat) / (EUROPE_BOUNDS.latMax - EUROPE_BOUNDS.latMin)) * GRID_H,
  };
}
export function gridToLon(x, y) {
  return {
    lon: EUROPE_BOUNDS.lonMin + (x / GRID_W) * (EUROPE_BOUNDS.lonMax - EUROPE_BOUNDS.lonMin),
    lat: EUROPE_BOUNDS.latMax - (y / GRID_H) * (EUROPE_BOUNDS.latMax - EUROPE_BOUNDS.latMin),
  };
}
export function lonLatToNorm(lon, lat) {
  return {
    x: (lon - EUROPE_BOUNDS.lonMin) / (EUROPE_BOUNDS.lonMax - EUROPE_BOUNDS.lonMin),
    y: (EUROPE_BOUNDS.latMax - lat) / (EUROPE_BOUNDS.latMax - EUROPE_BOUNDS.latMin),
  };
}
export function normToLonLat(nx, ny) {
  return { lon: EUROPE_BOUNDS.lonMin + nx * (EUROPE_BOUNDS.lonMax - EUROPE_BOUNDS.lonMin), lat: EUROPE_BOUNDS.latMax - ny * (EUROPE_BOUNDS.latMax - EUROPE_BOUNDS.latMin) };
}

function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function traceRings(w, h, cells) {
  const edgeMap = new Map();
  const key = (x, y) => x * 1000 + y;
  const add = (ax, ay, bx, by, dir) => {
    const k = key(ax, ay);
    if (!edgeMap.has(k)) edgeMap.set(k, []);
    edgeMap.get(k).push({ bx, by, dir, used: false });
  };
  const has = (x, y) => x >= 0 && y >= 0 && x < w && y < h && cells.has(y * w + x);
  for (const c of cells) {
    const x = c % w, y = (c / w) | 0;
    if (!has(x, y - 1)) add(x, y, x + 1, y, 0); // east along top
    if (!has(x + 1, y)) add(x + 1, y, x + 1, y + 1, 1); // south along right
    if (!has(x, y + 1)) add(x + 1, y + 1, x, y + 1, 2); // west along bottom
    if (!has(x - 1, y)) add(x, y + 1, x, y, 3); // north along left
  }
  const rings = [];
  let total = 0;
  for (const list of edgeMap.values()) total += list.length;
  let guardAll = 0;
  for (const [startKey, list] of edgeMap) {
    for (const e0 of list) {
      if (e0.used) continue;
      const sx = Math.floor(startKey / 1000), sy = startKey % 1000;
      let cx = sx, cy = sy, inDir = e0.dir;
      const ring = [[sx, sy]];
      e0.used = true;
      let loopGuard = 0;
      let closed = false;
      while (loopGuard++ < total + 5) {
        const nx = e0.bx, ny = e0.by;
        if (nx === sx && ny === sy) { closed = true; break; }
        ring.push([nx, ny]);
        const outs = edgeMap.get(key(nx, ny)) || [];
        let pick = null, best = 99;
        const pref = [(inDir + 1) % 4, inDir, (inDir + 3) % 4, (inDir + 2) % 4];
        for (const cand of outs) {
          if (cand.used) continue;
          const rank = pref.indexOf(cand.dir);
          if (rank >= 0 && rank < best) { best = rank; pick = cand; }
        }
        if (!pick) break;
        pick.used = true;
        cx = pick.bx; cy = pick.by; inDir = pick.dir;
        e0.bx = cx; e0.by = cy;
        guardAll++;
        if (guardAll > 200000) break;
      }
      if (closed && ring.length >= 4) {
        let area = 0;
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length];
          area += a[0] * b[1] - b[0] * a[1];
        }
        if (Math.abs(area) > 0) rings.push(ring);
      }
    }
  }
  return rings;
}

export function normalizeWorldDetail(detail) { return detail === 'classic' ? 'classic' : 'expanded'; }
export function provinceSeedsForWorld(detail = 'expanded') {
  return normalizeWorldDetail(detail) === 'classic' ? GS_PROVINCE_SEEDS.filter(d => GS_CLASSIC_PROVINCE_IDS.has(d.id)) : GS_PROVINCE_SEEDS;
}
export function buildWorld(seed = 1, detail = 'expanded') {
  const worldDetail = normalizeWorldDetail(detail);
  const cacheKey = 'w|' + seed + '|' + worldDetail;
  if (WORLD_CACHE.has(cacheKey)) return WORLD_CACHE.get(cacheKey);
  const w = GRID_W, h = GRID_H, n = w * h;
  const countryIndex = Object.fromEntries(GS_COUNTRIES.map((c, i) => [c.id, i]));
  const provinceDefs = provinceSeedsForWorld(worldDetail).map((d, idx) => ({ ...d, index: idx, ci: countryIndex[d.country] }));
  const byCountry = GS_COUNTRIES.map((c, ci) => provinceDefs.filter(p => p.ci === ci));
  const cellProv = new Int16Array(n).fill(-1);
  const cellCountry = new Int8Array(n).fill(-1);
  const cellSea = new Uint8Array(n);

  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const lon = EUROPE_BOUNDS.lonMin + ((x + 0.5) / w) * (EUROPE_BOUNDS.lonMax - EUROPE_BOUNDS.lonMin);
    const lat = EUROPE_BOUNDS.latMax - ((y + 0.5) / h) * (EUROPE_BOUNDS.latMax - EUROPE_BOUNDS.latMin);
    const land = europeLandAt(lon, lat);
    if (!land) { cellSea[i] = 1; continue; }
    const ci = europeCountryAt(lon, lat);
    if (ci < 0) continue;
    cellCountry[i] = ci;
    let best = -1, bd = 1e18;
    const cl = Math.cos((lat * Math.PI) / 180);
    for (const p of byCountry[ci]) {
      const dx = (lon - p.lon) * cl, dy = lat - p.lat;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = p.index; }
    }
    cellProv[i] = best;
  }

  // Every province seed must own at least one cell. If a seed fell into water or a tight corner, give it the
  // nearest cell of its own country instead of an empty province.
  const counts = new Int32Array(provinceDefs.length);
  for (let i = 0; i < n; i++) if (cellProv[i] >= 0) counts[cellProv[i]]++;
  for (const p of provinceDefs) {
    if (counts[p.index] > 0) continue;
    let bestCell = -1, bd = 1e18;
    for (let i = 0; i < n; i++) {
      if (cellProv[i] < 0 || cellCountry[i] !== p.ci) continue;
      const cx = i % w, cy = (i / w) | 0;
      const pt = gridToLon(cx + 0.5, cy + 0.5);
      const cl = Math.cos((p.lat * Math.PI) / 180);
      const d = ((pt.lon - p.lon) * cl) ** 2 + (pt.lat - p.lat) ** 2;
      if (d < bd) { bd = d; bestCell = i; }
    }
    if (bestCell >= 0) {
      const old = cellProv[bestCell];
      if (old >= 0 && counts[old] > 1) { counts[old]--; cellProv[bestCell] = p.index; counts[p.index] = 1; }
    }
  }

  const provinces = provinceDefs.map(p => ({
    index: p.index, id: p.id, name: p.name, countryId: p.country, countryIndex: p.ci, resource: p.resource,
    capital: !!p.capital, terrain: p.terrain in GS_TERRAINS ? p.terrain : 'plains',
    cells: [], polygon: [], neighbors: [], seaNeighbors: [], coastal: false, center: { x: 0, y: 0 }, centerNorm: { x: 0, y: 0 },
    lon: p.lon, lat: p.lat, elevation: GS_TERRAINS[p.terrain]?.elevation ?? 0.2, area: 0,
    coastCells: [],
  }));

  for (let i = 0; i < n; i++) {
    const pi = cellProv[i];
    if (pi < 0) continue;
    const pr = provinces[pi];
    pr.cells.push(i);
    const x = i % w, y = (i / w) | 0;
    let coast = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) { coast = true; break; }
      if (cellSea[ny * w + nx] || (cellProv[ny * w + nx] >= 0 && cellProv[ny * w + nx] !== pi)) {
        if (cellSea[ny * w + nx]) coast = true;
      }
    }
    if (coast) { pr.coastal = true; pr.coastCells.push(i); }
  }

  for (const pr of provinces) {
    let sx = 0, sy = 0;
    for (const i of pr.cells) { sx += (i % w) + 0.5; sy += ((i / w) | 0) + 0.5; }
    pr.area = pr.cells.length;
    pr.center = { x: sx / Math.max(1, pr.area), y: sy / Math.max(1, pr.area) };
    pr.centerNorm = { x: pr.center.x / w, y: pr.center.y / h };
    const ll = gridToLon(pr.center.x, pr.center.y);
    pr.lon = ll.lon; pr.lat = ll.lat;
    const cellSet = new Set(pr.cells);
    pr.polygon = traceRings(w, h, cellSet);
    if (!pr.polygon.length && pr.area) {
      // Fallback rectangle around the cell centre (keeps geometry valid for isolated single cells).
      const cx = pr.center.x, cy = pr.center.y;
      pr.polygon = [[[cx - 0.5, cy - 0.5], [cx + 0.5, cy - 0.5], [cx + 0.5, cy + 0.5], [cx - 0.5, cy + 0.5]]];
    }
  }

  const neighborSets = provinces.map(() => new Set());
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, a = cellProv[i];
    if (a < 0) continue;
    if (x + 1 < w) { const b = cellProv[i + 1]; if (b >= 0 && b !== a) { neighborSets[a].add(b); neighborSets[b].add(a); } }
    if (y + 1 < h) { const b = cellProv[i + w]; if (b >= 0 && b !== a) { neighborSets[a].add(b); neighborSets[b].add(a); } }
  }
  for (const pr of provinces) pr.neighbors = [...neighborSets[pr.index]].sort((a, b) => a - b);

  // Sea crossings: coastal provinces whose shores lie close across water (islands, straits, channel).
  const seaSets = provinces.map(() => new Set());
  const coasts = provinces.filter(p => p.coastCells.length);
  for (let ai = 0; ai < coasts.length; ai++) {
    for (let bi = ai + 1; bi < coasts.length; bi++) {
      const a = coasts[ai], b = coasts[bi];
      if (neighborSets[a.index].has(b.index)) continue;
      let best = 1e9;
      const out = [];
      for (const ca of a.coastCells) {
        const ax = ca % w, ay = (ca / w) | 0;
        for (const cb of b.coastCells) {
          const bx = cb % w, by = (cb / w) | 0;
          const d = Math.abs(ax - bx) + Math.abs(ay - by);
          if (d <= 12 && d > 1) { out.push([ax, ay, bx, by, d]); if (d < best) best = d; }
        }
      }
      if (best <= 12) { seaSets[a.index].add(b.index); seaSets[b.index].add(a.index); a._sea = out; }
    }
  }
  for (const pr of provinces) pr.seaNeighbors = [...seaSets[pr.index]].sort((a, b) => a - b);

  const world = { w, h, seed, detail: worldDetail, grid: { w, h }, cellProv, cellCountry, cellSea, provinces };
  WORLD_CACHE.set(cacheKey, world);
  return world;
}

export function getWorld(seed = 1, detail = 'expanded') { return buildWorld(seed, detail); }
export function provinceAtCell(world, x, y) {
  if (x < 0 || y < 0 || x >= world.w || y >= world.h) return -1;
  return world.cellProv[y * world.w + x];
}
export function provinceAtNorm(world, nx, ny) {
  return provinceAtCell(world, Math.floor(nx * world.w), Math.floor(ny * world.h));
}
export function provinceAtLonLat(world, lon, lat) {
  const p = lonLatToNorm(lon, lat);
  return provinceAtNorm(world, p.x, p.y);
}
export function cellIndexAtLonLat(lon, lat) {
  const p = lonLatToNorm(lon, lat);
  const x = Math.floor(p.x * GRID_W), y = Math.floor(p.y * GRID_H);
  if (x < 0 || y < 0 || x >= GRID_W || y >= GRID_H) return -1;
  return y * GRID_W + x;
}

// Validate world geometry: unique ids, valid closed polygons, disjoint cell ownership, symmetric adjacency,
// capitals owned by their country, every province has area.
export function validateWorld(world) {
  const errors = [];
  const ids = new Set();
  const seenCells = new Map();
  const validTerrains = new Set(Object.keys(GS_TERRAINS));
  for (const p of world.provinces) {
    if (ids.has(p.id)) errors.push('duplicate province id ' + p.id);
    ids.add(p.id);
    if (!p.area) errors.push('empty province ' + p.id);
    if (!p.polygon.length) errors.push('no polygon for ' + p.id);
    for (const ring of p.polygon) {
      if (ring.length < 4) errors.push('short ring in ' + p.id);
      const first = ring[0], last = ring[ring.length - 1];
      if (ring.length >= 4) {
        // rings are open lists of distinct vertices that close back to the first vertex
        if (first[0] === last[0] && first[1] === last[1]) errors.push('duplicate closing vertex in ' + p.id);
      }
      let area = 0;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        area += a[0] * b[1] - b[0] * a[1];
      }
      if (Math.abs(area) < 1e-9) errors.push('zero polygon area in ' + p.id);
    }
    if (!validTerrains.has(p.terrain)) errors.push('bad terrain ' + p.id);
    for (const c of p.cells) {
      if (seenCells.has(c)) errors.push(`cell ${c} owned by ${seenCells.get(c)} and ${p.id}`);
      seenCells.set(c, p.id);
      if (world.cellProv[c] !== p.index) errors.push('cell map mismatch ' + p.id);
    }
    const nset = new Set(p.neighbors);
    if (nset.size !== p.neighbors.length) errors.push('duplicate neighbor in ' + p.id);
    for (const nb of p.neighbors) {
      if (nb < 0 || nb >= world.provinces.length || nb === p.index) { errors.push('bad neighbor ' + nb + ' in ' + p.id); continue; }
      if (!world.provinces[nb].neighbors.includes(p.index)) errors.push('asymmetric neighbor ' + p.id + ' / ' + world.provinces[nb].id);
    }
    for (const nb of p.seaNeighbors) {
      if (nb < 0 || nb >= world.provinces.length || nb === p.index) errors.push('bad sea neighbor in ' + p.id);
      else if (!world.provinces[nb].seaNeighbors.includes(p.index)) errors.push('asymmetric sea neighbor ' + p.id + ' / ' + world.provinces[nb].id);
    }
    if (!p.coastal && p.seaNeighbors.length) errors.push('landlocked sea neighbor ' + p.id);
  }
  for (const c of GS_COUNTRIES) {
    const cap = world.provinces.find(p => p.id === c.capital);
    if (!cap) errors.push('missing capital ' + c.id);
    else if (cap.countryId !== c.id) errors.push('capital wrong owner ' + cap.id);
  }
  for (const p of world.provinces) {
    if (!GS_COUNTRIES.some(c => c.id === p.countryId)) errors.push('unknown country ' + p.countryId);
  }
  return errors;
}

// 3D terrain mesh generated from the shared Grand Strategy province grid.
// The mesh stores full relief; the shaders scale terrain height with the camera's relief value,
// so the same geometry becomes a flat 2D political map when zoomed out and top-down.
import { GS_TERRAINS } from '../grandstrategy/data_world.js';

function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const MAP_HALF_W = 0.8, MAP_HALF_H = 0.5;

// Height in world units. `detail` scales the complete relief: 1 = 3D terrain, 0 = flat 2D map.
export function heightAtNorm(state, nx, ny, detail = 1) {
  if (!state) return 0.02 * detail;
  const w = state.world.w, h = state.world.h;
  const gx = Math.max(0, Math.min(w - 1, Math.floor(nx * w)));
  const gy = Math.max(0, Math.min(h - 1, Math.floor(ny * h)));
  const idx = gy * w + gx;
  if (state.world.cellSea[idx] || state.world.cellProv[idx] < 0) return 0.0;
  const geo = state.world.provinces[state.world.cellProv[idx]];
  const ter = GS_TERRAINS[geo?.terrain] || GS_TERRAINS.plains;
  let e = ter.elevation || 0.2;
  const seed = state.seed || 1;
  // Smooth hills, ridges and shallow valleys from deterministic waves, stronger in high terrain.
  const n1 = Math.sin(nx * 47.0 + seed * 0.013) * Math.cos(ny * 39.0 - seed * 0.007);
  const n2 = Math.sin((nx + ny) * 83.0 + seed * 0.021) * 0.5 + Math.cos((nx - ny) * 67.0) * 0.5;
  const ridge = Math.pow(Math.abs(Math.sin(nx * 23.0 + seed * 0.031) * Math.cos(ny * 21.0)), 3);
  const valley = Math.pow(Math.abs(Math.sin(nx * 17.0 - ny * 11.0 + seed * 0.017)), 2);
  let hgt = 0.012 + e * 0.17 + n1 * (0.003 + e * 0.006) + n2 * (0.0015 + e * 0.003) - valley * e * 0.012;
  if ((ter.elevation || 0) > 0.55) hgt += ridge * 0.065 * (e - 0.35);
  if (geo?.terrain === 'coast') hgt = 0.010 + e * 0.045 + n1 * 0.002;
  return Math.max(0.008, hgt) * detail;
}

export function buildTerrainMesh(state, styles) {
  const w = state.world.w, h = state.world.h;
  const GW = w + 1, GH = h + 1;
  const seed = state.seed || 1;
  // Cache heights and normals on grid corners once per rebuild instead of sampling five times per cell corner.
  const heights = new Float32Array(GW * GH);
  const norms = new Float32Array(GW * GH * 3);
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    heights[gy * GW + gx] = heightAtNorm(state, Math.min(0.99999, gx / w), Math.min(0.99999, gy / h));
  }
  // Smooth the height field with a few weighted 3x3 passes: real slopes instead of single-cell steps.
  for (let pass = 0; pass < 4; pass++) {
    const src = heights.slice();
    for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
      let sum = 0, wsum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x2 = gx + dx, y2 = gy + dy; if (x2 < 0 || y2 < 0 || x2 >= GW || y2 >= GH) continue;
        const wt = (dx === 0 && dy === 0) ? 4 : (dx === 0 || dy === 0) ? 2 : 1;
        sum += src[y2 * GW + x2] * wt; wsum += wt;
      }
      heights[gy * GW + gx] = sum / wsum;
    }
  }
  const dxWorld = (2 / w) * MAP_HALF_W * 2, dzWorld = (2 / h) * MAP_HALF_H * 2;
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    const gx0 = Math.max(0, gx - 1), gx1 = Math.min(w, gx + 1), gy0 = Math.max(0, gy - 1), gy1 = Math.min(h, gy + 1);
    const hx = heights[gy * GW + gx1] - heights[gy * GW + gx0];
    const hz = heights[gy1 * GW + gx] - heights[gy0 * GW + gx];
    const dydx = hx / Math.max(1e-5, (gx1 - gx0) * dxWorld), dydz = hz / Math.max(1e-5, (gy1 - gy0) * dzWorld);
    const nrm = normalize3([-dydx * 0.45, 1, -dydz * 0.45]);
    const o = (gy * GW + gx) * 3; norms[o] = nrm[0]; norms[o + 1] = nrm[1]; norms[o + 2] = nrm[2];
  }
  const positions = [], colors = [], normals = [], indices = [];
  let v = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const pi = state.world.cellProv[idx];
      if (pi < 0) continue;
      const geo = state.world.provinces[pi];
      const p = state.provinces[geo.id];
      const col = hexRgb(styles[p?.id] || '#8a905a');
      const n = hash2(x, y, seed);
      const tint = 0.93 + n * 0.11;
      const ter = GS_TERRAINS[geo.terrain] || GS_TERRAINS.plains;
      const elev = ter.elevation || 0.2;
      const c = [col[0] * tint * (0.94 - elev * 0.1), col[1] * tint, col[2] * tint * 0.96];
      const corners = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
      for (const [gx, gy] of corners) {
        const gi = gy * GW + gx;
        positions.push((gx / w - 0.5) * MAP_HALF_W * 2, heights[gi], (gy / h - 0.5) * MAP_HALF_H * 2);
        colors.push(c[0], c[1], c[2]);
        normals.push(norms[gi * 3], norms[gi * 3 + 1], norms[gi * 3 + 2]);
      }
      indices.push(v, v + 1, v + 2, v, v + 2, v + 3);
      v += 4;
    }
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors), normals: new Float32Array(normals), indices: new Uint32Array(indices), vertexCount: v, triangleCount: indices.length / 3 };
}

// Water sits slightly below the flat land plane so the 2D political map never gets covered by the sea plane.
// The plane is much larger than the map so the 3D view always has open sea to the horizon.
export function buildWaterPlane() {
  const x = 3.6, z = 2.5, y = -0.004;
  const pos = new Float32Array([
    -x, y, -z, x, y, -z, x, y, z,
    -x, y, -z, x, y, z, -x, y, z,
  ]);
  return { positions: pos };
}

// Plane geometry for the procedural cloud and atmosphere layer (six vertices, world x/z).
export function buildCloudPlane() {
  const x = 3.6, z = 2.5;
  return { positions: new Float32Array([-x, 0, -z, x, 0, -z, x, 0, z, -x, 0, -z, x, 0, z, -x, 0, z]) };
}

export function hexRgb(h) {
  const s = String(h || '#8a905a').trim();
  // Province styles from the 2D map are CSS rgb()/rgba() strings; accept hex and rgb() alike.
  const m = s.match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)/i);
  if (m) {
    return [Math.min(255, parseFloat(m[1])) / 255, Math.min(255, parseFloat(m[2])) / 255, Math.min(255, parseFloat(m[3])) / 255];
  }
  const hex = s.replace('#', '');
  const full = hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex;
  const n = parseInt(full, 16) || 0;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
function normalize3(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

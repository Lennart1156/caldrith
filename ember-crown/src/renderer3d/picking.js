// Province picking for the unified map: works for the flat orthographic 2D map and the tilted 3D world.
import { mat4Mul } from './camera.js';
import { GRID_W, GRID_H } from '../grandstrategy/worldmap.js';

export function mat4Invert(m) {
  const inv = new Float32Array(16);
  inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
  inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
  inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
  inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
  inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
  inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
  inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
  inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
  inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
  inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
  inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
  inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
  inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
  inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
  inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
  inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
  let det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
  if (!det) return null;
  det = 1 / det;
  for (let i = 0; i < 16; i++) inv[i] *= det;
  return inv;
}

export function projectPoint(viewProj, x, y, z) {
  const cx = viewProj[0] * x + viewProj[4] * y + viewProj[8] * z + viewProj[12];
  const cy = viewProj[1] * x + viewProj[5] * y + viewProj[9] * z + viewProj[13];
  const cw = viewProj[3] * x + viewProj[7] * y + viewProj[11] * z + viewProj[15];
  if (cw <= 0.001) return null;
  return { x: cx / cw, y: cy / cw, w: cw };
}

// Unproject the depth range with an orthographic or perspective matrix. `isOrtho` avoids dividing by w.
export function rayFromScreen(cam, sx, sy, width, height) {
  const { viewProj } = cam.matrices();
  const inv = mat4Invert(viewProj); if (!inv) return null;
  const nx = (sx / width) * 2 - 1, ny = 1 - (sy / height) * 2;
  const un = (z) => {
    const x = inv[0] * nx + inv[4] * ny + inv[8] * z + inv[12];
    const y = inv[1] * nx + inv[5] * ny + inv[9] * z + inv[13];
    const zz = inv[2] * nx + inv[6] * ny + inv[10] * z + inv[14];
    const w = inv[3] * nx + inv[7] * ny + inv[11] * z + inv[15];
    const iw = Math.abs(w) > 1e-7 ? 1 / w : 1;
    return [x * iw, y * iw, zz * iw];
  };
  const a = un(-1), b = un(1);
  return { origin: a, dir: [b[0] - a[0], b[1] - a[1], b[2] - a[2]] };
}

// `heightScale` is the camera's current relief scale (0 in flat 2D map view, 1 in full 3D).
export function pickProvince3D(state, cam, sx, sy, width, height, heightAtNorm, heightScale = null) {
  const ray = rayFromScreen(cam, sx, sy, width, height); if (!ray) return null;
  const relief = heightScale == null ? (typeof cam.reliefScale === 'function' ? cam.reliefScale() : 1) : heightScale;
  const { origin, dir } = ray;
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const dx = dir[0] / len, dy = dir[1] / len, dz = dir[2] / len;
  const w = state.world.w, h = state.world.h;
  const cellAt = (px, pz) => {
    const nx = px / 1.6 + 0.5, nz = pz / 1.0 + 0.5;
    if (nx < 0 || nx >= 1 || nz < 0 || nz >= 1) return null;
    const pi = state.world.cellProv[Math.floor(nz * h) * w + Math.floor(nx * w)];
    return pi >= 0 ? state.world.provinces[pi].id : null;
  };
  // Flat map: direct ray / ground plane intersection is exact and cheap.
  if (relief <= 0.001) {
    if (Math.abs(dy) < 1e-6) return null;
    const t = (0.0 - origin[1]) / dy;
    if (t < 0) return null;
    return cellAt(origin[0] + dx * t, origin[2] + dz * t);
  }
  let t = 0;
  // Find a plausible start when the camera origin is above the slab.
  if (origin[1] > 0.5) t = (origin[1] - 0.5) / Math.max(0.0001, -dy);
  if (!Number.isFinite(t) || t < 0) t = 0;
  let prevT = t;
  const maxT = t + 6.0;
  for (let i = 0; i < 320; i++) {
    const px = origin[0] + dx * t, py = origin[1] + dy * t, pz = origin[2] + dz * t;
    const nx = px / 1.6 + 0.5, nz = pz / 1.0 + 0.5;
    if (nx >= 0 && nx < 1 && nz >= 0 && nz < 1) {
      const gx = Math.min(w - 1, Math.floor(nx * w)), gy = Math.min(h - 1, Math.floor(nz * h));
      const idx = gy * w + gx; const pi = state.world.cellProv[idx];
      const ground = pi >= 0 ? heightAtNorm(nx, nz) * relief : -0.004;
      if (py <= ground && pi >= 0) {
        const midT = (prevT + t) / 2;
        const mx = origin[0] + dx * midT, mz = origin[2] + dz * midT;
        const mnx = Math.max(0, Math.min(0.9999, mx / 1.6 + 0.5)), mnz = Math.max(0, Math.min(0.9999, mz / 1.0 + 0.5));
        const mi = Math.min(h - 1, Math.floor(mnz * h)) * w + Math.min(w - 1, Math.floor(mnx * w));
        const mpi = state.world.cellProv[mi];
        return mpi >= 0 ? state.world.provinces[mpi].id : state.world.provinces[pi].id;
      }
    }
    prevT = t;
    t += 0.02;
    if (t > maxT) break;
  }
  // Fallback: intersect the ground plane for clicks at grazing angles.
  if (Math.abs(dy) > 0.0001) {
    const tt = (0.0 - origin[1]) / dy;
    if (tt >= 0) return cellAt(origin[0] + dx * tt, origin[2] + dz * tt);
  }
  return null;
}

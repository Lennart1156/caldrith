// Unified world camera for Caldrith: one camera moves smoothly between a flat top-down
// orthographic political map and a tilted perspective 3D world.
export function mat4Identity() { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }
export function mat4Mul(a, b, out = new Float32Array(16)) {
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return out;
}
export function mat4Perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}
// Orthographic projection used for the flat 2D political map. Shares the map extent of the perspective view.
export function mat4Ortho(left, right, bottom, top, near, far) {
  const lr = 1 / (left - right), bt = 1 / (bottom - top), nf = 1 / (near - far);
  return new Float32Array([
    -2 * lr, 0, 0, 0,
    0, -2 * bt, 0, 0,
    0, 0, 2 * nf, 0,
    (left + right) * lr, (top + bottom) * bt, (far + near) * nf, 1,
  ]);
}
export function mat4LookAt(eye, center, up) {
  let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
  let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * eye[0] + xy * eye[1] + xz * eye[2]), -(yx * eye[0] + yy * eye[1] + yz * eye[2]), -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1]);
}
export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
export function smoothstep01(t) { const x = clamp(Number(t) || 0, 0, 1); return x * x * (3 - 2 * x); }

export const CAMERA_LIMITS = { minDist: 0.45, maxDist: 3.4, minPitch: 0.26, maxPitch: 1.52 };
export const VIEW_HYSTERESIS = { enterDist: 2.05, enterPitch: 1.24, exitDist: 2.75, exitPitch: 1.40 };
export const VIEW_PRESETS = {
  '2d': { target: { x: 0, z: 0.02 }, yaw: 0, pitch: 1.50, dist: 1.68 },
  '3d': { target: { x: 0, z: 0.035 }, yaw: 0, pitch: 0.76, dist: 1.42 },
};

export class OrbitCamera {
  constructor() {
    this.target = { x: 0, z: 0.02 };
    this.yaw = 0.0;
    this.pitch = 0.82;
    this.dist = 1.55;
    this.fov = 0.82;
    this.aspect = 1.6;
    this.near = 0.03; this.far = 20;
    this.minDist = CAMERA_LIMITS.minDist; this.maxDist = CAMERA_LIMITS.maxDist;
    this.minPitch = CAMERA_LIMITS.minPitch; this.maxPitch = CAMERA_LIMITS.maxPitch;
    this.hysteresis = { ...VIEW_HYSTERESIS };
    this.goal = null;
    this.target3D = true;
    this.viewBlend = 1;
    this.transitionRate = 3.4;
  }
  clampDist(v) { return clamp(v, this.minDist, this.maxDist); }
  clampPitch(v) { return clamp(v, this.minPitch, this.maxPitch); }
  setLimits(limits = {}) {
    for (const k of ['minDist', 'maxDist', 'minPitch', 'maxPitch']) {
      if (typeof limits[k] === 'number' && Number.isFinite(limits[k])) this[k] = limits[k];
    }
    if (this.minDist > this.maxDist) { const t = this.minDist; this.minDist = this.maxDist; this.maxDist = t; }
    if (this.minPitch > this.maxPitch) { const t = this.minPitch; this.minPitch = this.maxPitch; this.maxPitch = t; }
    this.minDist = Math.max(0.1, this.minDist); this.maxDist = Math.min(20, this.maxDist);
    this.minPitch = Math.max(0.05, this.minPitch); this.maxPitch = Math.min(1.555, this.maxPitch);
    this.dist = this.clampDist(this.dist);
    this.pitch = this.clampPitch(this.pitch);
    if (this.goal) { this.goal.dist = this.clampDist(this.goal.dist); this.goal.pitch = this.clampPitch(this.goal.pitch); }
    return this;
  }
  getLimits() { return { minDist: this.minDist, maxDist: this.maxDist, minPitch: this.minPitch, maxPitch: this.maxPitch }; }
  eye() {
    const cp = Math.cos(this.pitch);
    return [this.target.x + Math.sin(this.yaw) * cp * this.dist, 0.04 + Math.sin(this.pitch) * this.dist, this.target.z + Math.cos(this.yaw) * cp * this.dist];
  }
  // Blend between perspective (3D) and orthographic (2D) so the projection changes continuously.
  matrices() {
    const eye = this.eye();
    const view = mat4LookAt(eye, [this.target.x, 0.03, this.target.z], [0, 1, 0]);
    const persp = mat4Perspective(this.fov, this.aspect, this.near, this.far);
    const halfH = Math.tan(this.fov / 2) * this.dist;
    const halfW = halfH * Math.max(0.2, this.aspect);
    const ortho = mat4Ortho(-halfW, halfW, -halfH, halfH, 0.01, this.far + 4);
    const b = smoothstep01(this.viewBlend);
    const proj = new Float32Array(16);
    for (let i = 0; i < 16; i++) proj[i] = persp[i] * (1 - b) + ortho[i] * b;
    const viewProj = mat4Mul(proj, view);
    return { eye, view, proj, viewProj, ortho, perspective: persp, blend: b, heightScale: this.reliefScale() };
  }
  reliefScale() { return smoothstep01(this.viewBlend); }
  projectionMode() { return this.viewBlend < 0.02 ? 'ortho' : this.viewBlend > 0.98 ? 'perspective' : 'blended'; }
  viewMode() { return this.viewBlend < 0.15 ? '2d' : this.viewBlend > 0.85 ? '3d' : 'transition'; }
  // Hysteresis: entering 3D needs both a closer zoom and a downward tilt; leaving needs a clear far or top-down view.
  updateViewState(step = 0) {
    const enter = this.dist <= this.hysteresis.enterDist && this.pitch <= this.hysteresis.enterPitch;
    const exit = this.dist >= this.hysteresis.exitDist || this.pitch >= this.hysteresis.exitPitch;
    if (this.target3D) { if (exit) this.target3D = false; }
    else if (enter) this.target3D = true;
    const goalBlend = this.target3D ? 1 : 0;
    if (step > 0) {
      this.viewBlend += (goalBlend - this.viewBlend) * (1 - Math.exp(-step * this.transitionRate));
      if (Math.abs(goalBlend - this.viewBlend) < 0.006) this.viewBlend = goalBlend;
    }
    this.viewBlend = clamp(this.viewBlend, 0, 1);
    return this.target3D;
  }
  // Smooth camera motion (presets, focus, zoom goal) plus continuous projection/relief blending.
  update(dt = 1 / 60) {
    const step = clamp(Number(dt) || 0, 0, 0.12);
    let changed = false;
    if (this.goal) {
      const k = 1 - Math.exp(-step * 7.5);
      const g = this.goal;
      const dx = g.target.x - this.target.x, dz = g.target.z - this.target.z;
      this.target.x += dx * k; this.target.z += dz * k;
      this.yaw += (g.yaw - this.yaw) * k;
      this.pitch += (g.pitch - this.pitch) * k;
      this.dist += (g.dist - this.dist) * k;
      if (Math.abs(dx) < 0.001 && Math.abs(dz) < 0.001 && Math.abs(g.yaw - this.yaw) < 0.002 && Math.abs(g.pitch - this.pitch) < 0.002 && Math.abs(g.dist - this.dist) < 0.003) {
        this.target.x = g.target.x; this.target.z = g.target.z; this.yaw = g.yaw; this.pitch = g.pitch; this.dist = g.dist;
        this.goal = null;
      }
      changed = true;
    }
    this.target.x = clamp(this.target.x, -1.05, 1.05); this.target.z = clamp(this.target.z, -0.7, 0.72);
    const wasTarget = this.target3D;
    const prevBlend = this.viewBlend;
    this.updateViewState(step);
    if (wasTarget !== this.target3D || prevBlend !== this.viewBlend) changed = true;
    return changed;
  }
  // Drag controls use direct manipulation: the map follows the pointer on both axes.
  // Horizontal drag orbits the camera left, vertical drag lowers it; dragging down tilts toward the horizon.
  orbit(dx, dy) {
    this.goal = null;
    this.yaw -= dx * 0.006;
    this.pitch = this.clampPitch(this.pitch - dy * 0.005);
    this.updateViewState(0);
  }
  orbitSmooth(dx, dy) {
    if (!this.goal) this.goal = { target: { ...this.target }, yaw: this.yaw, pitch: this.pitch, dist: this.dist };
    this.goal.yaw -= dx * 0.006;
    this.goal.pitch = this.clampPitch(this.goal.pitch - dy * 0.005);
  }
  pan(dx, dy) {
    this.goal = null;
    const speed = this.dist * 0.0016;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    // right = (cos yaw, 0, -sin yaw); screen down = (sin yaw, 0, cos yaw).
    // Move the camera opposite to the drag so the map follows the pointer.
    this.target.x += (-dx * cy - dy * sy) * speed;
    this.target.z += (dx * sy - dy * cy) * speed;
    this.clampTarget();
  }
  panByWorld(dx, dz) { this.goal = null; this.target.x += dx; this.target.z += dz; this.clampTarget(); }
  move(forward, right, dt = 1) {
    this.goal = null;
    const speed = this.dist * 0.75 * dt;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    this.target.x += (-sy * forward + cy * right) * speed;
    this.target.z += (-cy * forward - sy * right) * speed;
    this.clampTarget();
  }
  zoom(delta) {
    this.goal = null;
    this.dist = this.clampDist(this.dist * (delta > 0 ? 1.12 : 1 / 1.12));
    this.updateViewState(0);
  }
  zoomByFactor(factor) {
    const f = clamp(Number(factor) || 1, 0.4, 2.5);
    if (this.goal) this.goal.dist = this.clampDist(this.goal.dist * f);
    else this.dist = this.clampDist(this.dist * f);
    this.updateViewState(0);
  }
  zoomSmooth(delta) {
    const base = this.goal || { target: { ...this.target }, yaw: this.yaw, pitch: this.pitch, dist: this.dist };
    this.goal = { target: { ...base.target }, yaw: base.yaw, pitch: base.pitch, dist: this.clampDist(base.dist * (delta > 0 ? 1.12 : 1 / 1.12)) };
  }
  tiltTo(pitch, smooth = false) {
    const p = this.clampPitch(pitch);
    if (smooth) {
      if (!this.goal) this.goal = { target: { ...this.target }, yaw: this.yaw, pitch: this.pitch, dist: this.dist };
      this.goal.pitch = p;
    } else { this.goal = null; this.pitch = p; this.updateViewState(0); }
  }
  // 0 = looking straight down (2D map), 1 = lowest allowed tilt (3D world).
  setTiltNorm(v) { this.tiltTo(this.maxPitch - clamp(Number(v) || 0, 0, 1) * (this.maxPitch - this.minPitch), false); }
  tiltNorm() { return clamp((this.maxPitch - this.pitch) / Math.max(0.001, this.maxPitch - this.minPitch), 0, 1); }
  clampTarget() {
    this.target.x = Math.max(-1.05, Math.min(1.05, this.target.x));
    this.target.z = Math.max(-0.7, Math.min(0.72, this.target.z));
  }
  focusNorm(nx, ny, dist = 0.95, opts = {}) {
    const tx = Math.max(-1.05, Math.min(1.05, (nx - 0.5) * 1.6));
    const tz = Math.max(-0.7, Math.min(0.72, (ny - 0.5) * 1.0));
    const d = dist ? this.clampDist(dist) : this.dist;
    const p = opts.pitch != null ? this.clampPitch(opts.pitch) : this.pitch;
    if (opts.smooth) {
      this.goal = { target: { x: tx, z: tz }, yaw: opts.yaw != null ? opts.yaw : (opts.keepYaw ? this.yaw : this.yaw), pitch: p, dist: d };
      return;
    }
    this.goal = null;
    this.target.x = tx; this.target.z = tz;
    if (dist) this.dist = d;
    this.pitch = p;
    this.updateViewState(0);
  }
  setViewPreset(mode, instant = false) {
    const p = VIEW_PRESETS[mode] || VIEW_PRESETS['2d'];
    const goal = { target: { ...p.target }, yaw: p.yaw, pitch: this.clampPitch(p.pitch), dist: this.clampDist(p.dist) };
    if (instant) {
      this.goal = null; this.target.x = goal.target.x; this.target.z = goal.target.z;
      this.yaw = goal.yaw; this.pitch = goal.pitch; this.dist = goal.dist;
      this.target3D = mode === '3d';
      this.viewBlend = mode === '3d' ? 1 : 0;
      return;
    }
    this.goal = goal;
    // When zooming out to the 2D map, begin blending immediately instead of waiting for the goal to finish.
    this.updateViewState(0);
  }
  reset() { this.setViewPreset('2d', false); }
  getState() {
    return { target: { x: this.target.x, z: this.target.z }, yaw: this.yaw, pitch: this.pitch, dist: this.dist, viewBlend: this.viewBlend, target3D: this.target3D };
  }
  setState(saved, instant = true) {
    if (!saved || typeof saved !== 'object') return this;
    const tx = saved.target && typeof saved.target.x === 'number' ? saved.target.x : 0;
    const tz = saved.target && typeof saved.target.z === 'number' ? saved.target.z : 0.02;
    const yaw = Number.isFinite(saved.yaw) ? saved.yaw : 0;
    const pitch = Number.isFinite(saved.pitch) ? saved.pitch : 0.82;
    const dist = Number.isFinite(saved.dist) ? saved.dist : 1.55;
    const blend = Number.isFinite(saved.viewBlend) ? clamp(saved.viewBlend, 0, 1) : 0;
    const cx = clamp(tx, -1.05, 1.05), cz = clamp(tz, -0.7, 0.72);
    if (instant) {
      this.goal = null;
      this.target.x = cx; this.target.z = cz; this.yaw = yaw;
      this.pitch = this.clampPitch(pitch); this.dist = this.clampDist(dist);
      this.viewBlend = blend; this.target3D = saved.target3D != null ? !!saved.target3D : blend >= 0.5;
      this.updateViewState(0);
    } else {
      this.goal = { target: { x: cx, z: cz }, yaw, pitch: this.clampPitch(pitch), dist: this.clampDist(dist) };
      this.updateViewState(0);
    }
    return this;
  }
}

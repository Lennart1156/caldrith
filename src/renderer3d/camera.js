// Orbit camera for the WebGL2 Grand Strategy 3D Beta renderer.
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
export function mat4LookAt(eye, center, up) {
  let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
  let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * eye[0] + xy * eye[1] + xz * eye[2]), -(yx * eye[0] + yy * eye[1] + yz * eye[2]), -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1]);
}

export class OrbitCamera {
  constructor() {
    this.target = { x: 0, z: 0.02 };
    this.yaw = 0.0;
    this.pitch = 0.82;
    this.dist = 1.55;
    this.fov = 0.82;
    this.aspect = 1.6;
    this.near = 0.03; this.far = 20;
    this.minDist = 0.45; this.maxDist = 3.4;
  }
  eye() {
    const cp = Math.cos(this.pitch);
    return [this.target.x + Math.sin(this.yaw) * cp * this.dist, 0.04 + Math.sin(this.pitch) * this.dist, this.target.z + Math.cos(this.yaw) * cp * this.dist];
  }
  matrices() {
    const eye = this.eye();
    const view = mat4LookAt(eye, [this.target.x, 0.03, this.target.z], [0, 1, 0]);
    const proj = mat4Perspective(this.fov, this.aspect, this.near, this.far);
    const viewProj = mat4Mul(proj, view);
    return { eye, view, proj, viewProj };
  }
  orbit(dx, dy) {
    this.yaw -= dx * 0.006;
    this.pitch = Math.max(0.26, Math.min(1.42, this.pitch + dy * 0.005));
  }
  pan(dx, dy) {
    const speed = this.dist * 0.0016;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    // right vector on ground plane = (cos yaw, 0, -sin yaw)
    this.target.x += (-dx * cy + dy * sy) * speed;
    this.target.z += (dx * sy + dy * cy) * speed;
    this.clampTarget();
  }
  move(forward, right, dt = 1) {
    const speed = this.dist * 0.75 * dt;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    this.target.x += (-sy * forward + cy * right) * speed;
    this.target.z += (-cy * forward - sy * right) * speed;
    this.clampTarget();
  }
  zoom(delta) { this.dist = Math.max(this.minDist, Math.min(this.maxDist, this.dist * (delta > 0 ? 1.12 : 1 / 1.12))); }
  clampTarget() {
    this.target.x = Math.max(-1.05, Math.min(1.05, this.target.x));
    this.target.z = Math.max(-0.7, Math.min(0.72, this.target.z));
  }
  focusNorm(nx, ny, dist = 0.95) {
    this.target.x = (nx - 0.5) * 1.6; this.target.z = (ny - 0.5) * 1.0;
    if (dist) this.dist = dist;
    this.clampTarget();
  }
  reset() { this.target = { x: 0, z: 0.02 }; this.yaw = 0; this.pitch = 0.82; this.dist = 1.55; }
}

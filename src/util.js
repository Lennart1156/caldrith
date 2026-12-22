// Shared helpers: math, deterministic RNG, binary heap, spatial hash, base64.

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
export const dist2 = (ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay; return dx * dx + dy * dy; };
export const TAU = Math.PI * 2;

export class RNG {
  constructor(seed = 1) { this.s = (seed >>> 0) || 1; }
  next() {
    // Keep the state inside 32 bits so save/load preserves it exactly.
    let t = (this.s = (this.s + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + this.next() * (b - a); }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
  shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  getState() { return this.s >>> 0; }
  setState(s) { this.s = (Number(s) || 0) >>> 0; }
}

// Binary min-heap for A*. Entries are plain objects {f, v}. Caller reuses.
export class Heap {
  constructor() { this.f = []; this.v = []; }
  get size() { return this.f.length; }
  clear() { this.f.length = 0; this.v.length = 0; }
  push(f, v) {
    const F = this.f, V = this.v;
    let i = F.length;
    F.push(f); V.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (F[p] <= f) break;
      F[i] = F[p]; V[i] = V[p];
      i = p;
    }
    F[i] = f; V[i] = v;
  }
  pop() {
    const F = this.f, V = this.v;
    const topF = F[0], topV = V[0];
    const lf = F.pop(), lv = V.pop();
    const n = F.length;
    if (n > 0) {
      let i = 0;
      const half = n >> 1;
      while (i < half) {
        let c = i * 2 + 1;
        const r = c + 1;
        if (r < n && F[r] < F[c]) c = r;
        if (F[c] >= lf) break;
        F[i] = F[c]; V[i] = V[c];
        i = c;
      }
      F[i] = lf; V[i] = lv;
    }
    return { f: topF, v: topV };
  }
}

// Uniform grid spatial hash. Buckets are reused between frames to limit garbage.
export class SpatialHash {
  constructor(cell = 96) {
    this.cell = cell;
    this.buckets = new Map();
    this.stamp = 0;
  }
  clear() {
    for (const b of this.buckets.values()) b.length = 0;
    this.stamp++;
  }
  _key(cx, cy) { return (cx + 1024) * 8192 + (cy + 1024); }
  insert(e) {
    const c = this.cell;
    const k = this._key(Math.floor(e.x / c), Math.floor(e.y / c));
    let b = this.buckets.get(k);
    if (!b) { b = []; this.buckets.set(k, b); }
    b.push(e);
  }
  query(x, y, r, cb) {
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const y0 = Math.floor((y - r) / c), y1 = Math.floor((y + r) / c);
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const b = this.buckets.get(this._key(cx, cy));
        if (b) for (let i = 0; i < b.length; i++) cb(b[i]);
      }
    }
  }
}

export function b64enc(u8) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(s);
}
export function b64dec(str) {
  const bin = atob(str);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}

export function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

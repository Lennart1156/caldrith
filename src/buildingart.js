// Hand-painted style building art, drawn procedurally with Canvas 2D.
// The renderer calls drawBuildingArt(ctx, b, def, p, time) with the origin moved to the building centre
// (world pixels). Nothing here draws text, health bars or overlays; the renderer handles those.
const INK = 'rgba(24,15,9,0.84)';
const TS = 32;
const TAU = Math.PI * 2;

// ---------- colour helpers ----------
function normHex(h, fb) {
  if (typeof h === 'string' && /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(h)) {
    return h.length === 4 ? '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3] : h;
  }
  return fb;
}
function toRgb(h) {
  const s = normHex(h, '#888888');
  return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
}
function mix(a, b, t) {
  const A = toRgb(a), B = toRgb(b);
  const r = Math.round(A[0] + (B[0] - A[0]) * t), g = Math.round(A[1] + (B[1] - A[1]) * t), bl = Math.round(A[2] + (B[2] - A[2]) * t);
  return 'rgb(' + r + ',' + g + ',' + bl + ')';
}
function teamCols(p) {
  const col = (p && p.color) || {};
  const main = normHex(col.main, '#2f7ee6'), dark = normHex(col.dark, '#1b4f96'), light = normHex(col.light, '#7db4ff');
  return {
    main, dark, light,
    roofL: mix(light, '#ffe9c0', 0.28), roofM: mix(main, '#4e3220', 0.24), roofD: mix(dark, '#23130a', 0.36),
    slateL: mix(light, '#8e8a84', 0.55), slateM: mix(main, '#45403a', 0.55), slateD: mix(dark, '#26221e', 0.55),
    woodL: mix(light, '#b98552', 0.45), woodM: mix(main, '#7a5230', 0.58), woodD: mix(dark, '#3d2714', 0.6),
    // short aliases used by the roof helpers (hipRoof / coneRoof take { l, m, d, ridge })
    l: mix(light, '#ffe9c0', 0.28), m: mix(main, '#4e3220', 0.24), d: mix(dark, '#23130a', 0.36), ridge: 'rgba(255,236,196,0.8)',
  };
}
const ROOF_WARM = { l: '#d6a56b', m: '#a5723d', d: '#734a25', ridge: 'rgba(255,236,196,0.8)' };
const ROOF_STRAW = { l: '#f0d58c', m: '#cfa650', d: '#9a7632', ridge: 'rgba(255,246,210,0.8)' };

// ---------- basic shape helpers ----------
function rr(ctx, x, y, w, h, r) {
  r = Math.max(0.01, Math.min(r || 0, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}
function ink(ctx, lw) { ctx.strokeStyle = INK; ctx.lineWidth = lw || 1.4; ctx.lineJoin = 'round'; ctx.stroke(); }
function box(ctx, x, y, w, h, r, fill, lw) {
  rr(ctx, x, y, w, h, r);
  ctx.fillStyle = fill; ctx.fill();
  if (lw !== 0) ink(ctx, lw || 1.4);
}
function poly(ctx, pts, fill, lw) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  if (lw !== 0) ink(ctx, lw || 1.4);
}
function vGrad(ctx, y0, y1, c0, c1) {
  const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, c0); g.addColorStop(1, c1); return g;
}
function hGrad(ctx, x0, x1, c0, c1, mid) {
  const g = ctx.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, c0);
  if (mid) g.addColorStop(0.5, mid);
  g.addColorStop(1, c1); return g;
}
function softShadow(ctx, cx, cy, rx, ry, a) {
  a = a == null ? 0.28 : a;
  const layers = [[1.16, 1.18, a * 0.32], [1.0, 1.0, a * 0.52], [0.80, 0.78, a * 0.78]];
  for (const L of layers) {
    ctx.fillStyle = 'rgba(10,16,8,' + L[2].toFixed(3) + ')';
    ctx.beginPath(); ctx.ellipse(cx, cy, rx * L[0], ry * L[1], 0, 0, TAU); ctx.fill();
  }
}
// Wall surface with sun from the upper-left and a shaded right side.
function wallFill(ctx, x, y, w, h, top, bottom) {
  ctx.fillStyle = vGrad(ctx, y, y + h, top, bottom);
  ctx.fillRect(x, y, w, h);
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, 'rgba(255,242,212,0.16)'); g.addColorStop(0.5, 'rgba(255,242,212,0)'); g.addColorStop(1, 'rgba(28,16,8,0.24)');
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
}
function brickLines(ctx, x, y, w, h, step, col) {
  ctx.save();
  rr(ctx, x, y, w, h, Math.min(3, w * 0.2)); ctx.clip();
  ctx.strokeStyle = col || 'rgba(52,36,20,0.32)'; ctx.lineWidth = 1;
  let row = 0;
  for (let yy = y + step; yy < y + h - 0.5; yy += step, row++) {
    ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke();
    const off = (row % 2) * step;
    ctx.beginPath();
    for (let xx = x + step * 0.9 + off; xx < x + w - 1; xx += step * 2) { ctx.moveTo(xx, yy - step); ctx.lineTo(xx, yy); }
    ctx.stroke();
  }
  ctx.restore();
}
function plankSeams(ctx, x, y, w, h, step, col) {
  ctx.save();
  rr(ctx, x, y, w, h, Math.min(3, w * 0.2)); ctx.clip();
  ctx.strokeStyle = col || 'rgba(48,28,12,0.42)'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let xx = x + step; xx < x + w - 0.5; xx += step) { ctx.moveTo(xx, y); ctx.lineTo(xx, y + h); }
  ctx.stroke();
  ctx.restore();
}
// Stone footing strip under a wall.
function plinth(ctx, x, y, w, h) {
  box(ctx, x, y, w, h, 2, vGrad(ctx, y, y + h, '#d6c8a8', '#8f7d60'), 1.4);
  ctx.strokeStyle = 'rgba(50,36,20,0.38)'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = x + w * 0.25; k < x + w - 2; k += w * 0.25) { ctx.moveTo(k, y + 1); ctx.lineTo(k, y + h - 1); }
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,242,212,0.30)'; ctx.fillRect(x + 2, y + 1.1, w - 4, 1.1);
}
// Timber framing on a plaster wall.
function timberFrame(ctx, x, y, w, h, col, lw) {
  const t = Math.max(2, w * 0.065), c = col || '#54371f', l = lw || t * 0.85;
  ctx.save();
  ctx.strokeStyle = c; ctx.lineCap = 'butt'; ctx.lineWidth = l;
  ctx.fillStyle = c;
  ctx.fillRect(x, y, w, l); ctx.fillRect(x, y + h - l * 0.7, w, l * 0.7);
  ctx.fillRect(x, y, t, h); ctx.fillRect(x + w - t, y, t, h);
  ctx.fillRect(x + w * 0.5 - t * 0.5, y + l * 0.5, t, h - l * 1.1);
  ctx.beginPath();
  ctx.moveTo(x + t * 0.6, y + h - l); ctx.lineTo(x + w * 0.24, y + l);
  ctx.moveTo(x + w - t * 0.6, y + h - l); ctx.lineTo(x + w * 0.76, y + l);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,226,176,0.30)'; ctx.lineWidth = Math.max(0.8, t * 0.28);
  ctx.beginPath(); ctx.moveTo(x + 1, y + l * 0.36); ctx.lineTo(x + w - 1, y + l * 0.36); ctx.stroke();
  ctx.restore();
}
function windowLit(ctx, cx, cy, w, h) {
  box(ctx, cx - w / 2 - 1.1, cy - h / 2 - 1.1, w + 2.2, h + 2.2, 1.4, '#402c1a', 1.1);
  ctx.fillStyle = vGrad(ctx, cy - h / 2, cy + h / 2, '#ffeaa2', '#e39a3e');
  rr(ctx, cx - w / 2, cy - h / 2, w, h, 0.7); ctx.fill();
  ctx.strokeStyle = '#4a3220'; ctx.lineWidth = Math.max(0.9, w * 0.14);
  ctx.beginPath(); ctx.moveTo(cx, cy - h / 2); ctx.lineTo(cx, cy + h / 2); ctx.moveTo(cx - w / 2, cy); ctx.lineTo(cx + w / 2, cy); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,235,0.45)'; ctx.fillRect(cx - w / 2 + 0.8, cy - h / 2 + 0.8, w * 0.28, h * 0.22);
}
// Arched wooden door with stone surround, planks, iron bands and a gold handle.
function archDoor(ctx, cx, baseY, w, h, o) {
  o = o || {};
  const wl = o.woodL || '#ab7840', wd = o.woodD || '#5c3a1c', r = w / 2, topY = baseY - h + r;
  if (o.stone !== false) {
    ctx.beginPath();
    ctx.moveTo(cx - r - 2.2, baseY); ctx.lineTo(cx - r - 2.2, topY);
    ctx.arc(cx, topY, r + 2.2, Math.PI, TAU, false);
    ctx.lineTo(cx + r + 2.2, baseY); ctx.closePath();
    ctx.fillStyle = o.stoneCol || '#c7b592'; ctx.fill(); ink(ctx, 1.3);
  }
  ctx.beginPath();
  ctx.moveTo(cx - r, baseY); ctx.lineTo(cx - r, topY);
  ctx.arc(cx, topY, r, Math.PI, TAU, false);
  ctx.lineTo(cx + r, baseY); ctx.closePath();
  const g = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
  g.addColorStop(0, wl); g.addColorStop(0.6, wd); g.addColorStop(1, '#3a2412');
  ctx.fillStyle = g; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.strokeStyle = 'rgba(38,22,10,0.55)'; ctx.lineWidth = 1;
  for (let k = -1; k <= 1; k++) { const px = cx + k * w * 0.24; ctx.beginPath(); ctx.moveTo(px, baseY); ctx.lineTo(px, topY - r); ctx.stroke(); }
  if (o.bands !== false) {
    const bw = Math.max(1.3, h * 0.075);
    for (const yy of [baseY - h * 0.20, baseY - h * 0.62]) {
      ctx.strokeStyle = '#2c2e36'; ctx.lineWidth = bw;
      ctx.beginPath(); ctx.moveTo(cx - w, yy); ctx.lineTo(cx + w, yy); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,235,190,0.30)'; ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(cx - w, yy - bw * 0.55); ctx.lineTo(cx + w, yy - bw * 0.55); ctx.stroke();
    }
  }
  if (o.portcullis) {
    ctx.strokeStyle = 'rgba(24,20,18,0.85)'; ctx.lineWidth = 1.7;
    ctx.beginPath();
    for (let k = -1; k <= 1; k++) { const px = cx + k * w * 0.27; ctx.moveTo(px, baseY); ctx.lineTo(px, topY - r); }
    ctx.moveTo(cx - w, baseY - h * 0.35); ctx.lineTo(cx + w, baseY - h * 0.35);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(190,200,210,0.35)'; ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let k = -1; k <= 1; k++) { const px = cx + k * w * 0.27 - 0.8; ctx.moveTo(px, baseY); ctx.lineTo(px, topY - r); }
    ctx.stroke();
  }
  ctx.restore();
  ink(ctx, 1.3);
  ctx.fillStyle = '#f0c96a'; ctx.beginPath(); ctx.arc(cx + r * 0.42, baseY - h * 0.42, Math.max(1, w * 0.075), 0, TAU); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.stroke();
}
// Hip roof: trapezoid with ridge, sun-lit left, shaded right, shingle rows, ridge cap and ink outline.
function hipRoof(ctx, cx, eaveY, halfW, roofH, ridgeHalf, cols, shingles) {
  shingles = shingles == null ? 3 : shingles;
  const top = eaveY - roofH;
  const g = ctx.createLinearGradient(cx - halfW, 0, cx + halfW, 0);
  g.addColorStop(0, cols.l); g.addColorStop(0.42, cols.m); g.addColorStop(1, cols.d);
  const outline = () => { ctx.beginPath(); ctx.moveTo(cx - halfW, eaveY); ctx.lineTo(cx - ridgeHalf, top); ctx.lineTo(cx + ridgeHalf, top); ctx.lineTo(cx + halfW, eaveY); ctx.closePath(); };
  outline(); ctx.fillStyle = g; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = 'rgba(255,240,205,0.16)';
  ctx.beginPath(); ctx.moveTo(cx - halfW, eaveY); ctx.lineTo(cx - ridgeHalf, top); ctx.lineTo(cx - ridgeHalf * 0.15, top); ctx.lineTo(cx - halfW * 0.30, eaveY); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(16,8,4,0.18)';
  ctx.beginPath(); ctx.moveTo(cx + halfW, eaveY); ctx.lineTo(cx + ridgeHalf, top); ctx.lineTo(cx + ridgeHalf * 0.15, top); ctx.lineTo(cx + halfW * 0.30, eaveY); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(18,10,6,0.30)'; ctx.lineWidth = 1;
  for (let k = 1; k <= shingles; k++) { const y = top + roofH * (k / (shingles + 1)); ctx.beginPath(); ctx.moveTo(cx - halfW, y); ctx.lineTo(cx + halfW, y); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(18,10,6,0.18)'; ctx.lineWidth = 0.9;
  const gap = Math.max(5, halfW * 0.26);
  for (let k = 0; k <= shingles; k++) {
    const y0 = top + roofH * (k / (shingles + 1)) + 1.2, y1 = top + roofH * ((k + 1) / (shingles + 1)) - 0.6;
    const off = (k % 2) * gap * 0.5;
    ctx.beginPath();
    for (let xx = cx - halfW + off + gap * 0.5; xx < cx + halfW; xx += gap) { ctx.moveTo(xx, y0); ctx.lineTo(xx, y1); }
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = cols.ridge || 'rgba(255,236,196,0.8)'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx - ridgeHalf + 1, top + 1); ctx.lineTo(cx + ridgeHalf - 1, top + 1); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,232,190,0.35)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(cx - halfW + 1.5, eaveY - 1); ctx.lineTo(cx + halfW - 1.5, eaveY - 1); ctx.stroke();
  outline(); ink(ctx, 1.5);
}
// Conical tower roof.
function coneRoof(ctx, cx, baseY, halfW, h, cols) {
  const top = baseY - h;
  const g = ctx.createLinearGradient(cx - halfW, 0, cx + halfW, 0);
  g.addColorStop(0, cols.l); g.addColorStop(0.45, cols.m); g.addColorStop(1, cols.d);
  const outline = () => { ctx.beginPath(); ctx.moveTo(cx - halfW, baseY); ctx.lineTo(cx, top); ctx.lineTo(cx + halfW, baseY); ctx.closePath(); };
  outline(); ctx.fillStyle = g; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.strokeStyle = 'rgba(18,10,6,0.28)'; ctx.lineWidth = 1;
  for (let k = 1; k <= 3; k++) { const yy = baseY - h * (k / 4) + 1.6; ctx.beginPath(); ctx.moveTo(cx - halfW, yy); ctx.lineTo(cx + halfW, yy); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,240,205,0.18)';
  ctx.beginPath(); ctx.moveTo(cx - halfW, baseY); ctx.lineTo(cx, top); ctx.lineTo(cx - halfW * 0.1, baseY); ctx.closePath(); ctx.fill();
  ctx.restore();
  outline(); ink(ctx, 1.5);
}
// Waving pennant on a pole.
function flag(ctx, x, baseY, poleH, c, time, phase, size) {
  size = size || 1;
  const top = baseY - poleH;
  ctx.strokeStyle = '#33241a'; ctx.lineWidth = 2.2 * size; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, baseY); ctx.lineTo(x, top); ctx.stroke();
  ctx.fillStyle = '#f0c96a'; ctx.beginPath(); ctx.arc(x, top, 2.2 * size, 0, TAU); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 1 * size; ctx.stroke();
  const w1 = Math.sin(time * 3.2 + (phase || 0)) * 2.2 * size, w2 = Math.sin(time * 3.2 + (phase || 0) + 1.2) * 1.6 * size;
  const L = 15 * size, H = 10 * size;
  const g = ctx.createLinearGradient(x, 0, x + L, 0);
  g.addColorStop(0, c.roofL); g.addColorStop(0.5, c.main); g.addColorStop(1, c.dark);
  ctx.beginPath();
  ctx.moveTo(x + 0.8, top + 1.4);
  ctx.quadraticCurveTo(x + L * 0.5, top - 1 + w1, x + L, top + H * 0.35 + w1);
  ctx.quadraticCurveTo(x + L * 0.55, top + H * 0.6 + w2, x + 0.8, top + H);
  ctx.closePath(); ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.2 * size; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.fillStyle = 'rgba(255,242,212,0.34)';
  ctx.beginPath(); ctx.moveTo(x + 1.8, top + 2.2); ctx.quadraticCurveTo(x + L * 0.45, top + 1 + w1, x + L * 0.78, top + H * 0.3 + w1); ctx.lineTo(x + 1.8, top + 4.2); ctx.closePath(); ctx.fill();
}
// Hanging banner with gold rod and emblem.
function banner(ctx, cx, y, w, h, c) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, c.roofL); g.addColorStop(0.45, c.main); g.addColorStop(1, c.dark);
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, y); ctx.lineTo(cx + w / 2, y); ctx.lineTo(cx + w / 2, y + h * 0.82); ctx.lineTo(cx, y + h); ctx.lineTo(cx - w / 2, y + h * 0.82); ctx.closePath();
  ctx.fillStyle = g; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = 'rgba(0,0,0,0.20)'; ctx.fillRect(cx + w * 0.08, y, w * 0.42, h);
  ctx.fillStyle = 'rgba(255,242,212,0.22)'; ctx.fillRect(cx - w / 2, y, w * 0.2, h);
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, y); ctx.lineTo(cx + w / 2, y); ctx.lineTo(cx + w / 2, y + h * 0.82); ctx.lineTo(cx, y + h); ctx.lineTo(cx - w / 2, y + h * 0.82); ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = '#e8bf5c'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx - w / 2 - 1.6, y); ctx.lineTo(cx + w / 2 + 1.6, y); ctx.stroke();
  ctx.fillStyle = 'rgba(255,226,140,0.92)'; ctx.beginPath(); ctx.arc(cx, y + h * 0.42, Math.max(1.3, w * 0.17), 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(80,50,14,0.6)'; ctx.lineWidth = 0.7; ctx.stroke();
}
function barrel(ctx, x, y, r) {
  const g = hGrad(ctx, x - r, x + r, '#d8a468', '#8a5c30', '#b98450');
  ctx.beginPath(); ctx.ellipse(x, y, r, r * 1.08, 0, 0, TAU); ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = 'rgba(40,26,12,0.65)'; ctx.lineWidth = Math.max(1, r * 0.22);
  ctx.beginPath(); ctx.ellipse(x, y - r * 0.15, r * 0.86, r * 0.9, 0, 0.25, Math.PI - 0.25); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(x, y + r * 0.3, r * 0.82, r * 0.86, 0, 0.3, Math.PI - 0.3); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(x, y, r, r * 1.08, 0, 0, TAU); ink(ctx, 1.3);
  ctx.fillStyle = 'rgba(255,238,200,0.35)'; ctx.beginPath(); ctx.ellipse(x - r * 0.35, y - r * 0.4, r * 0.3, r * 0.42, -0.4, 0, TAU); ctx.fill();
}
function crate(ctx, x, y, w) {
  const h = w * 0.86;
  box(ctx, x - w / 2, y - h, w, h, 1.5, vGrad(ctx, y - h, y, '#c9975a', '#80562e'), 1.3);
  ctx.strokeStyle = 'rgba(48,28,12,0.6)'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - w / 2 + 1, y - h + 1); ctx.lineTo(x + w / 2 - 1, y - 1);
  ctx.moveTo(x + w / 2 - 1, y - h + 1); ctx.lineTo(x - w / 2 + 1, y - 1);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,238,200,0.3)'; ctx.fillRect(x - w / 2 + 1.5, y - h + 1.2, w - 3, 1.2);
}
function sack(ctx, x, y, s) {
  s = s || 1;
  ctx.beginPath(); ctx.ellipse(x, y, 5.2 * s, 4.2 * s, 0, 0, TAU);
  ctx.fillStyle = hGrad(ctx, x - 5 * s, x + 5 * s, '#ecd5a4', '#a98a5a', '#d8bf8e'); ctx.fill(); ink(ctx, 1.2);
  ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(x - 1.6 * s, y - 4 * s); ctx.lineTo(x - 2.4 * s, y - 6 * s); ctx.moveTo(x + 0.6 * s, y - 4.1 * s); ctx.lineTo(x + 1.2 * s, y - 6.2 * s); ctx.stroke();
}
function hayBale(ctx, x, y, w, h) {
  box(ctx, x - w / 2, y - h / 2, w, h, h * 0.45, vGrad(ctx, y - h / 2, y + h / 2, '#f0cd72', '#bd9038'), 1.3);
  ctx.strokeStyle = 'rgba(110,74,24,0.6)'; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(x - w * 0.2, y - h / 2 + 1); ctx.lineTo(x - w * 0.2, y + h / 2 - 1); ctx.moveTo(x + w * 0.2, y - h / 2 + 1); ctx.lineTo(x + w * 0.2, y + h / 2 - 1); ctx.stroke();
  ctx.fillStyle = 'rgba(255,246,205,0.4)'; ctx.fillRect(x - w * 0.42, y - h / 2 + 1.2, w * 0.5, 1.2);
}
function hash2(x, y, s) {
  let v = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul((s | 0) + 7, 83492791)) | 0;
  v = Math.imul(v ^ (v >>> 13), 1274126177); v ^= v >>> 16;
  return (v >>> 0) / 4294967296;
}

// ============================================================ DRAWERS
function drawHouse(ctx, b, def, c, time, S, id) {
  softShadow(ctx, 4, 22, 27, 9, 0.30);
  // chimney (behind roof)
  box(ctx, 11, -32, 8, 17, 1.2, hGrad(ctx, 11, 19, '#d8cbb0', '#8f8268', '#b7a98c'), 1.3);
  box(ctx, 10, -34, 10, 4, 1, '#8f8672', 1.3);
  // wall
  wallFill(ctx, -21, -8, 42, 26, '#f2e2bc', '#c2a676');
  timberFrame(ctx, -21, -8, 42, 21, '#54371f');
  ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.strokeRect(-21, -8, 42, 26);
  plinth(ctx, -22.5, 14, 45, 9);
  // roof
  hipRoof(ctx, 0, -5, 26.5, 21, 8.5, c, 3);
  ctx.fillStyle = 'rgba(20,12,8,0.24)'; ctx.fillRect(-21, -8, 42, 4.2);
  // door and windows
  archDoor(ctx, -6, 19, 9.5, 15, { stoneCol: '#c2ae88' });
  windowLit(ctx, 10, 3, 6.2, 7.5);
  box(ctx, 7, 8.2, 6.2, 2.2, 0.6, '#54371f', 1);
  ctx.fillStyle = '#6fae3e'; ctx.beginPath(); ctx.arc(8.6, 7.6, 1.5, 0, TAU); ctx.arc(11.4, 7.4, 1.6, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,226,120,0.9)'; ctx.beginPath(); ctx.arc(10, 6.7, 1.1, 0, TAU); ctx.fill();
}

function drawStorehouse(ctx, b, def, c, time, S, id) {
  softShadow(ctx, 5, 24, 31, 10, 0.30);
  wallFill(ctx, -24, -10, 48, 30, '#e6d3a8', '#ae9468');
  plankSeams(ctx, -24, -4, 48, 23, 9, 'rgba(80,56,30,0.20)');
  timberFrame(ctx, -24, -10, 48, 29, '#5a3c22');
  ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.strokeRect(-24, -10, 48, 30);
  plinth(ctx, -26, 16, 52, 9);
  hipRoof(ctx, 0, -8, 29.5, 19, 13.5, c, 3);
  ctx.fillStyle = 'rgba(20,12,8,0.25)'; ctx.fillRect(-24, -10, 48, 4.4);
  // big double door
  box(ctx, -10.5, 4, 21, 20, 1.6, '#6b4a28', 1.5);
  ctx.fillStyle = hGrad(ctx, -10, 10, '#b9844e', '#6b4524', '#9a6a3c'); ctx.fillRect(-9, 5.2, 18, 17.6);
  ctx.strokeStyle = 'rgba(40,24,10,0.6)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(0, 5.2); ctx.lineTo(0, 22.8);
  ctx.moveTo(-9, 5.2); ctx.lineTo(0, 22.8); ctx.moveTo(9, 5.2); ctx.lineTo(0, 22.8); ctx.stroke();
  ctx.strokeStyle = '#2c2e36'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(-9, 9.5); ctx.lineTo(9, 9.5); ctx.moveTo(-9, 18.6); ctx.lineTo(9, 18.6); ctx.stroke();
  ctx.fillStyle = '#f0c96a'; ctx.beginPath(); ctx.arc(-2.6, 14, 1.3, 0, TAU); ctx.arc(2.6, 14, 1.3, 0, TAU); ctx.fill();
  // loft window
  windowLit(ctx, 0, -2.4, 7, 6);
  // goods
  barrel(ctx, -18.5, 19, 5.6);
  crate(ctx, 19.5, 23.5, 10);
  sack(ctx, 12.5, 23, 0.9);
}

function drawMill(ctx, b, def, c, time, S, id) {
  softShadow(ctx, 4, 24, 24, 9, 0.30);
  // tower body
  const bg = hGrad(ctx, -15, 15, '#eadcbc', '#95866a', '#cbb994');
  box(ctx, -15, -24, 30, 42, 5, bg, 1.6);
  brickLines(ctx, -15, -24, 30, 42, 7, 'rgba(72,56,34,0.30)');
  ctx.fillStyle = 'rgba(30,18,8,0.16)'; ctx.fillRect(7, -23, 7, 40);
  plinth(ctx, -18, 16, 36, 10);
  // roof cone
  coneRoof(ctx, 0, -22, 19.5, 23, c);
  ctx.fillStyle = '#f0c96a'; ctx.beginPath(); ctx.arc(0, -45, 2.2, 0, TAU); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke();
  // door + window
  archDoor(ctx, 0, 24, 9, 15, { stoneCol: '#b7a684' });
  windowLit(ctx, 0, -6, 5.6, 6.6);
  // turning sails
  ctx.save();
  ctx.translate(0, -15);
  ctx.rotate(time * 0.85 + (b.id || 0) * 0.37);
  for (let k = 0; k < 4; k++) {
    ctx.rotate(Math.PI / 2);
    // spar
    ctx.strokeStyle = INK; ctx.lineWidth = 4.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(29, 0); ctx.stroke();
    ctx.strokeStyle = '#8a5f36'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(29, 0); ctx.stroke();
    // cloth
    const cg = ctx.createLinearGradient(0, -5, 0, 5); cg.addColorStop(0, '#fbf3dd'); cg.addColorStop(1, '#d6c8a4');
    box(ctx, 8, -5.6, 17, 9.6, 1, cg, 1.1);
    ctx.fillStyle = mix(c.light || '#7db4ff', '#ffffff', 0.2); ctx.fillRect(20.5, -4.6, 3.4, 7.6);
    ctx.strokeStyle = 'rgba(60,40,20,0.4)'; ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let q = 11; q < 25; q += 3.6) { ctx.moveTo(q, -5.2); ctx.lineTo(q, 3.6); }
    ctx.stroke();
  }
  ctx.restore();
  // hub
  ctx.fillStyle = '#4f3420'; ctx.beginPath(); ctx.arc(0, -15, 4.2, 0, TAU); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = '#f0c96a'; ctx.beginPath(); ctx.arc(0, -15, 1.7, 0, TAU); ctx.fill();
}

function drawLumberCamp(ctx, b, def, c, time, S, id) {
  softShadow(ctx, 4, 24, 28, 9, 0.28);
  // sawdust ground
  ctx.fillStyle = 'rgba(222,190,128,0.5)'; ctx.beginPath(); ctx.ellipse(-2, 20, 24, 7, 0, 0, TAU); ctx.fill();
  // open shed interior
  box(ctx, -26, -6, 32, 26, 2, vGrad(ctx, -6, 20, '#4a3420', '#2b1c10'), 1.4);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(-25, 6); ctx.lineTo(5, 6); ctx.stroke();
  // shelf with planks
  ctx.fillStyle = '#a8763f'; ctx.fillRect(-22, 9, 22, 3); ctx.fillRect(-22, 13, 22, 3);
  ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.strokeRect(-22, 9, 22, 3); ctx.strokeRect(-22, 13, 22, 3);
  // posts
  box(ctx, -28, -8, 5, 30, 1.2, hGrad(ctx, -28, -23, '#c08c52', '#6f4a26', '#a5763f'), 1.4);
  box(ctx, 3, -8, 5, 30, 1.2, hGrad(ctx, 3, 8, '#c08c52', '#6f4a26', '#a5763f'), 1.4);
  // roof
  hipRoof(ctx, -10, -6, 25, 15, 12, { l: '#d6a56b', m: '#a5723d', d: '#734a25', ridge: 'rgba(255,236,196,0.75)' }, 2);
  ctx.fillStyle = 'rgba(20,12,8,0.25)'; ctx.fillRect(-26, -6, 32, 4);
  // log pile (front right)
  const logs = [[11, 21, 4.6], [19, 22, 4.6], [27, 21, 4.6], [15, 14.5, 4.4], [23, 14, 4.4], [19, 8.5, 4.2]];
  ctx.fillStyle = 'rgba(10,14,8,0.3)'; ctx.beginPath(); ctx.ellipse(19, 24.5, 15, 4.4, 0, 0, TAU); ctx.fill();
  for (const L of logs) {
    ctx.beginPath(); ctx.arc(L[0], L[1], L[2], 0, TAU);
    ctx.fillStyle = '#e0b074'; ctx.fill(); ink(ctx, 1.3);
    ctx.strokeStyle = '#a5733f'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(L[0], L[1], L[2] * 0.62, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#c08a52'; ctx.beginPath(); ctx.arc(L[0], L[1], L[2] * 0.24, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,240,205,0.35)'; ctx.beginPath(); ctx.arc(L[0] - L[2] * 0.35, L[1] - L[2] * 0.38, L[2] * 0.28, 0, TAU); ctx.fill();
  }
  // stump and axe at front-left
  box(ctx, -27, 19, 10, 7, 2.4, vGrad(ctx, 19, 26, '#c79a62', '#7a5230'), 1.3);
  ctx.strokeStyle = '#5a3a1c'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-22, 18); ctx.lineTo(-16, 8); ctx.stroke();
  poly(ctx, [-18.5, 9, -11, 5.5, -10, 9.5, -16.5, 12.5], hGrad(ctx, -18, -10, '#e6edf2', '#8b949c'), 1.1);
}

function drawMiningCamp(ctx, b, def, c, time, S, id) {
  softShadow(ctx, 3, 24, 29, 9, 0.28);
  // rocks
  ctx.beginPath();
  ctx.moveTo(-29, 20); ctx.quadraticCurveTo(-32, 4, -20, -6);
  ctx.quadraticCurveTo(-12, -14, -2, -12); ctx.quadraticCurveTo(8, -16, 18, -8);
  ctx.quadraticCurveTo(30, -4, 30, 10); ctx.quadraticCurveTo(32, 22, 22, 25);
  ctx.quadraticCurveTo(4, 29, -14, 26); ctx.quadraticCurveTo(-26, 26, -29, 20); ctx.closePath();
  ctx.fillStyle = hGrad(ctx, -30, 30, '#d6dade', '#666c73', '#a3a9ae'); ctx.fill(); ink(ctx, 1.6);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath(); ctx.moveTo(-26, 12); ctx.quadraticCurveTo(-26, 0, -16, -6); ctx.quadraticCurveTo(-10, -9, -6, -6); ctx.quadraticCurveTo(-16, 2, -19, 14); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,44,48,0.35)'; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(4, -10); ctx.lineTo(10, 2); ctx.lineTo(6, 10); ctx.moveTo(20, -6); ctx.lineTo(24, 6); ctx.stroke();
  // mine entrance
  ctx.beginPath(); ctx.moveTo(-13, 22); ctx.lineTo(-13, 10); ctx.arc(-1, 10, 12, Math.PI, TAU); ctx.lineTo(11, 22); ctx.closePath();
  ctx.fillStyle = '#c2b89e'; ctx.fill(); ink(ctx, 1.4);
  ctx.beginPath(); ctx.moveTo(-8.6, 22); ctx.lineTo(-8.6, 11.5); ctx.arc(-1, 11.5, 7.6, Math.PI, TAU); ctx.lineTo(6.6, 22); ctx.closePath();
  const mg = ctx.createRadialGradient(-1, 17, 1, -1, 15, 11); mg.addColorStop(0, 'rgba(255,196,96,0.75)'); mg.addColorStop(0.5, 'rgba(120,70,24,0.5)'); mg.addColorStop(1, 'rgba(14,10,8,0.96)');
  ctx.fillStyle = '#140f0b'; ctx.fill(); ctx.fillStyle = mg; ctx.fill();
  // timber frame
  ctx.strokeStyle = INK; ctx.lineWidth = 5.6; ctx.lineCap = 'butt';
  ctx.beginPath(); ctx.moveTo(-9.4, 22); ctx.lineTo(-9.4, 10.5); ctx.arc(-1, 10.5, 8.4, Math.PI, TAU); ctx.lineTo(7.4, 22); ctx.stroke();
  ctx.strokeStyle = '#a8763f'; ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.moveTo(-9.4, 22); ctx.lineTo(-9.4, 10.5); ctx.arc(-1, 10.5, 8.4, Math.PI, TAU); ctx.lineTo(7.4, 22); ctx.stroke();
  // ore cart + nuggets
  box(ctx, 13, 12, 15, 11, 1.5, vGrad(ctx, 12, 23, '#9a8a76', '#5a5046'), 1.4);
  ctx.strokeStyle = 'rgba(30,24,18,0.5)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(18, 12.5); ctx.lineTo(18, 23); ctx.moveTo(23, 12.5); ctx.lineTo(23, 23); ctx.stroke();
  ctx.fillStyle = '#f0c63e'; ctx.beginPath(); ctx.arc(17, 13.4, 2.3, 0, TAU); ctx.arc(21.6, 12.6, 2.5, 0, TAU); ctx.arc(25, 13.8, 2.1, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff0a0'; ctx.beginPath(); ctx.arc(21.2, 12, 1, 0, TAU); ctx.fill();
  ctx.fillStyle = '#2d2118'; ctx.beginPath(); ctx.arc(16.6, 25, 3, 0, TAU); ctx.arc(24.6, 25, 3, 0, TAU); ctx.fill();
  ctx.fillStyle = '#6d6257'; ctx.beginPath(); ctx.arc(16.6, 25, 1.2, 0, TAU); ctx.arc(24.6, 25, 1.2, 0, TAU); ctx.fill();
  // pickaxe on the left rock
  ctx.strokeStyle = INK; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-25, 23); ctx.lineTo(-17, 10); ctx.stroke();
  ctx.strokeStyle = '#b4824a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-25, 23); ctx.lineTo(-17, 10); ctx.stroke();
  ctx.strokeStyle = INK; ctx.lineWidth = 4.4;
  ctx.beginPath(); ctx.moveTo(-24, 9); ctx.quadraticCurveTo(-17, 4, -10.5, 8); ctx.stroke();
  ctx.strokeStyle = '#cfd6dc'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-24, 9); ctx.quadraticCurveTo(-17, 4, -10.5, 8); ctx.stroke();
}

function drawMarket(ctx, b, def, c, time, S, id) {
  softShadow(ctx, 5, 26, 31, 9, 0.28);
  const stripeA = normHex(c && c.main, '#2f7ee6'), stripeB = '#f6ecd2';
  const stall = (x0, x1, topY, botY, eaveW, cols, goods) => {
    // counter
    box(ctx, x0 + 1, 8, x1 - x0 - 2, 13, 2, vGrad(ctx, 8, 21, '#c9975a', '#7c522c'), 1.4);
    plankSeams(ctx, x0 + 1, 8, x1 - x0 - 2, 13, 7, 'rgba(48,28,12,0.45)');
    ctx.fillStyle = 'rgba(255,240,205,0.28)'; ctx.fillRect(x0 + 3, 9.2, x1 - x0 - 6, 1.3);
    // goods
    goods();
    // canopy stripes
    const mid = (x0 + x1) / 2, n = cols.length;
    const topL = mid - eaveW * 0.82, topR = mid + eaveW * 0.82;
    const botL = mid - eaveW, botR = mid + eaveW;
    const top = topY - 13, bot = botY;
    for (let k = 0; k < n; k++) {
      const a = k / n, d = (k + 1) / n;
      ctx.beginPath();
      ctx.moveTo(topL + (topR - topL) * a, top); ctx.lineTo(topL + (topR - topL) * d, top);
      ctx.lineTo(botL + (botR - botL) * d, bot); ctx.lineTo(botL + (botR - botL) * a, bot); ctx.closePath();
      ctx.fillStyle = cols[k % cols.length]; ctx.fill();
      // scalloped valance
      const vx = botL + (botR - botL) * (a + d) / 2, vr = (botR - botL) / n / 2;
      ctx.beginPath(); ctx.arc(vx, bot, vr, 0, Math.PI, false); ctx.fillStyle = cols[k % cols.length]; ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,242,212,0.18)';
    ctx.beginPath(); ctx.moveTo(topL, top); ctx.lineTo(topL + (topR - topL) * 0.4, top); ctx.lineTo(botL + (botR - botL) * 0.35, bot); ctx.lineTo(botL, bot); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(16,8,4,0.16)';
    ctx.beginPath(); ctx.moveTo(topR, top); ctx.lineTo(topR - (topR - topL) * 0.25, top); ctx.lineTo(botR - (botR - botL) * 0.2, bot); ctx.lineTo(botR, bot); ctx.closePath(); ctx.fill();
    // outline
    ctx.beginPath();
    ctx.moveTo(topL, top); ctx.lineTo(topR, top); ctx.lineTo(botR, bot);
    ctx.quadraticCurveTo(botR - (botR - botL) / (n * 2), bot + 4.2, botR - (botR - botL) / n, bot);
    for (let k = 1; k < n; k++) {
      const cx = botR - (botR - botL) * (k + 0.5) / n;
      ctx.quadraticCurveTo(cx, bot + 4.2, botR - (botR - botL) * (k + 1) / n, bot);
    }
    ctx.lineTo(botL, bot); ctx.closePath(); ink(ctx, 1.5);
    // ridge pole
    ctx.strokeStyle = '#5f4226'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(topL - 1.5, top); ctx.lineTo(topR + 1.5, top); ctx.stroke();
    ctx.fillStyle = 'rgba(255,236,196,0.55)'; ctx.fillRect(topL + 1, top - 0.8, topR - topL - 2, 0.9);
  };
  const colsL = [stripeA, stripeB, stripeA, stripeB, stripeA];
  stall(-29, -4, -8, 5, 15, colsL, () => {
    // fruit baskets on the counter
    for (let k = 0; k < 3; k++) {
      const bx = -25 + k * 6.4, by = 8.5;
      ctx.fillStyle = '#b9884f'; ctx.beginPath(); ctx.ellipse(bx, by, 3.4, 1.8, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = ['#d8452f', '#e8a23a', '#7fae3e'][k];
      ctx.beginPath(); ctx.arc(bx - 1.3, by - 1.3, 1.7, 0, TAU); ctx.arc(bx + 1.1, by - 1.5, 1.7, 0, TAU); ctx.arc(bx + 0.1, by - 2.6, 1.6, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,220,0.5)'; ctx.beginPath(); ctx.arc(bx - 0.3, by - 3, 0.7, 0, TAU); ctx.fill();
    }
  });
  const colsR = ['#f6ecd2', normHex(c && c.light, '#7db4ff'), '#f6ecd2', normHex(c && c.light, '#7db4ff')];
  stall(6, 28, -6, 3, 12, colsR, () => {
    // cloth rolls
    for (let k = 0; k < 3; k++) {
      const bx = 11 + k * 6, by = 6.4;
      box(ctx, bx - 2.2, by - 3, 4.4, 7, 2, ['#c94a3a', '#e0b03a', '#4a8fb8'][k], 1);
      ctx.fillStyle = 'rgba(255,240,205,0.35)'; ctx.fillRect(bx - 1.4, by - 2, 1.1, 5);
    }
  });
  // front crates and barrel
  crate(ctx, -5, 25.5, 9);
  barrel(ctx, 4.5, 22.5, 4.8);
  sack(ctx, 12.5, 23.5, 0.8);
}

function drawFarm(ctx, b, def, c, time, S, id) {
  const seed = (b.id || 0) * 13 + 5;
  // tilled field
  box(ctx, -28, -28, 56, 56, 5, vGrad(ctx, -28, 28, '#9a6c3e', '#684626'), 1.8);
  ctx.fillStyle = 'rgba(255,236,196,0.10)'; ctx.fillRect(-26.4, -26.4, 52.8, 22);
  // furrow bands
  ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (let k = 0; k < 7; k++) {
    const y = -21 + k * 7;
    ctx.strokeStyle = 'rgba(48,30,16,0.38)';
    ctx.beginPath(); ctx.moveTo(-24, y); ctx.quadraticCurveTo(0, y + 1.6, 24, y); ctx.stroke();
    ctx.strokeStyle = 'rgba(226,186,126,0.16)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-23, y + 2); ctx.quadraticCurveTo(0, y + 3.4, 23, y + 2); ctx.stroke();
    ctx.lineWidth = 2.4;
  }
  // crop stage from remaining food
  const cap = Math.max(1, b.capacity || (def && def.farm && def.farm.food) || 350);
  const frac = Math.max(0, Math.min(1, (b.food || 0) / cap));
  if (frac > 0.08) {
    for (let k = 0; k < 7; k++) {
      const y = -20 + k * 7;
      for (let j = 0; j < 8; j++) {
        const h = hash2(k, j, seed);
        const x = -23 + j * 6.6 + (h - 0.5) * 2.2, yy = y + (hash2(j, k, seed + 3) - 0.5) * 1.6;
        if (frac < 0.30) {
          // sparse sprouts
          ctx.strokeStyle = '#7fb04a'; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(x, yy + 2); ctx.lineTo(x - 1.1, yy - 0.8); ctx.moveTo(x, yy + 2); ctx.lineTo(x + 1.2, yy - 0.8); ctx.stroke();
        } else if (frac < 0.68) {
          // young green rows
          ctx.fillStyle = 'rgba(34,58,20,0.35)'; ctx.beginPath(); ctx.ellipse(x + 0.6, yy + 1.8, 2.6, 1.3, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = '#5f9e3a'; ctx.beginPath(); ctx.arc(x - 1.2, yy, 1.9, 0, TAU); ctx.arc(x + 1.2, yy - 0.4, 1.9, 0, TAU); ctx.arc(x, yy - 1.8, 1.8, 0, TAU); ctx.fill();
          ctx.fillStyle = '#a4d060'; ctx.beginPath(); ctx.arc(x - 0.5, yy - 1.4, 0.9, 0, TAU); ctx.fill();
        } else {
          // ripe golden wheat
          ctx.strokeStyle = 'rgba(96,68,24,0.5)'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(x - 1.4, yy + 2.4); ctx.lineTo(x - 1.5, yy - 2.2); ctx.moveTo(x, yy + 2.4); ctx.lineTo(x, yy - 3); ctx.moveTo(x + 1.4, yy + 2.4); ctx.lineTo(x + 1.6, yy - 2.2); ctx.stroke();
          ctx.strokeStyle = h > 0.5 ? '#f0cf5e' : '#e4bb48'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(x - 1.4, yy + 2.2); ctx.lineTo(x - 1.5, yy - 2.4); ctx.moveTo(x, yy + 2.2); ctx.lineTo(x, yy - 3.2); ctx.moveTo(x + 1.4, yy + 2.2); ctx.lineTo(x + 1.6, yy - 2.4); ctx.stroke();
          ctx.fillStyle = '#ffe89a'; ctx.beginPath(); ctx.arc(x, yy - 3.2, 1.1, 0, TAU); ctx.fill();
        }
      }
    }
  }
  // rail fence around the field
  ctx.strokeStyle = INK; ctx.lineWidth = 4.6;
  rr(ctx, -29.4, -29.4, 58.8, 58.8, 7); ctx.stroke();
  ctx.strokeStyle = '#a9773f'; ctx.lineWidth = 2.8;
  rr(ctx, -29.4, -29.4, 58.8, 58.8, 7); ctx.stroke();
  ctx.strokeStyle = 'rgba(240,196,130,0.45)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(-24, -28.6); ctx.lineTo(22, -28.6); ctx.moveTo(-28.6, -23); ctx.lineTo(-28.6, 21); ctx.stroke();
  const posts = [[-29.4, -29.4], [0, -29.4], [29.4, -29.4], [29.4, 0], [29.4, 29.4], [0, 29.4], [-29.4, 29.4], [-29.4, 0]];
  for (const p of posts) box(ctx, p[0] - 2.4, p[1] - 2.4, 4.8, 4.8, 1, '#c08a50', 1.1);
}

function drawDock(ctx, b, def, c, time, S, id) {
  // soft water shadow
  ctx.fillStyle = 'rgba(4,22,34,0.34)'; rr(ctx, -26, -21, 74, 58, 8); ctx.fill();
  // side extension
  box(ctx, 16, -12, 28, 20, 2.5, vGrad(ctx, -12, 8, '#c99c62', '#8a5f36'), 1.6);
  plankSeams(ctx, 16, -12, 28, 20, 6.5, 'rgba(56,34,14,0.42)');
  // main deck
  box(ctx, -31, -27, 52, 54, 3, vGrad(ctx, -27, 27, '#cf9f66', '#8f6338'), 1.7);
  plankSeams(ctx, -31, -27, 52, 54, 6.4, 'rgba(56,34,14,0.42)');
  ctx.fillStyle = 'rgba(255,236,196,0.26)'; ctx.fillRect(-29, -25.6, 48, 1.6);
  ctx.fillStyle = 'rgba(20,12,6,0.25)'; ctx.fillRect(-29, 23.4, 48, 2.2);
  // animated ripples round the pier
  ctx.strokeStyle = 'rgba(220,245,255,0.42)'; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
  for (let k = 0; k < 3; k++) {
    const ph = time * 1.5 + k * 2.1 + (b.id || 0);
    const off = Math.sin(ph) * 2.4, al = 0.24 + 0.2 * Math.sin(ph + 1);
    ctx.strokeStyle = 'rgba(220,245,255,' + Math.max(0.08, al).toFixed(2) + ')';
    ctx.beginPath(); ctx.moveTo(-36 + off * 0.4, -14 + k * 14); ctx.quadraticCurveTo(-40 + off, -11 + k * 14, -36 + off * 0.4, -8 + k * 14); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(46 - off * 0.4, 14 + k * 6); ctx.quadraticCurveTo(50 - off, 17 + k * 6, 46 - off * 0.4, 20 + k * 6); ctx.stroke();
  }
  // corner posts
  for (const p of [[-28, -24], [-28, 24], [21, -24], [21, 24], [42, -10], [42, 6]]) {
    ctx.fillStyle = '#4f3420'; ctx.beginPath(); ctx.arc(p[0], p[1], 4.2, 0, TAU); ctx.fill(); ink(ctx, 1.3);
    ctx.fillStyle = '#c9a36b'; ctx.beginPath(); ctx.arc(p[0], p[1], 2.4, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(60,38,18,0.7)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(p[0], p[1], 1.3, 0, TAU); ctx.stroke();
  }
  // goods on deck
  crate(ctx, -23, -17, 11);
  barrel(ctx, -22.5, 17, 5.8);
  // fish basket
  ctx.beginPath(); ctx.ellipse(-7, 18, 7, 5, 0, 0, TAU); ctx.fillStyle = hGrad(ctx, -14, 0, '#e0bf82', '#a17e4a', '#cba664'); ctx.fill(); ink(ctx, 1.3);
  ctx.strokeStyle = 'rgba(80,54,26,0.6)'; ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.moveTo(-12, 16); ctx.lineTo(-2, 20); ctx.moveTo(-12, 20); ctx.lineTo(-2, 16); ctx.stroke();
  ctx.fillStyle = '#b8dcec'; ctx.beginPath(); ctx.ellipse(-6.4, 16.6, 3.2, 1.5, -0.4, 0, TAU); ctx.fill();
  // mooring rope
  ctx.strokeStyle = '#d9c08a'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(-13, -12, 4.2, 0, TAU); ctx.moveTo(-10, -9); ctx.quadraticCurveTo(-2, -4, 8, -10); ctx.stroke();
  // crane mast and jib
  ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-21, -22); ctx.lineTo(-21, -49); ctx.stroke();
  ctx.lineWidth = 4.6;
  ctx.beginPath(); ctx.moveTo(-22, -47); ctx.lineTo(-4, -38); ctx.lineTo(-21, -40); ctx.stroke();
  ctx.strokeStyle = '#b4824a'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(-21, -22); ctx.lineTo(-21, -49); ctx.stroke();
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-22, -47); ctx.lineTo(-4, -38); ctx.lineTo(-21, -40); ctx.stroke();
  // rope and load
  ctx.strokeStyle = '#e6d3a6'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(-5, -38.5); ctx.lineTo(-5, -22); ctx.stroke();
  ctx.strokeStyle = INK; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(-5, -20, 1.8, 0, TAU); ctx.stroke();
  box(ctx, -10, -19, 10, 8, 1.4, vGrad(ctx, -19, -11, '#c9975a', '#80562e'), 1.3);
  // small team flag on the mast
  flag(ctx, -21, -49, 0, c, time, (b.id || 0) * 0.7, 0.62);
}

function drawBarracks(ctx, b, def, c, time, S, id) {
  softShadow(ctx, 6, 33, 41, 13, 0.32);
  wallFill(ctx, -34, -12, 68, 39, '#eadcba', '#ac9570');
  brickLines(ctx, -34, -12, 68, 39, 8, 'rgba(72,54,30,0.25)');
  ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.strokeRect(-34, -12, 68, 39);
  plinth(ctx, -36.5, 24, 73, 10);
  // roof
  hipRoof(ctx, 0, -10, 39.5, 24, 20, c, 4);
  ctx.fillStyle = 'rgba(20,12,8,0.26)'; ctx.fillRect(-34, -12, 68, 5);
  flag(ctx, 0, -33, 19, c, time, (b.id || 0) * 0.8, 0.85);
  ctx.fillStyle = '#f0c96a'; ctx.beginPath(); ctx.arc(0, -53, 2, 0, TAU); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke();
  // door with stone arch
  archDoor(ctx, 0, 28, 14, 22, { woodL: '#a9763f', woodD: '#5c3a1c' });
  // banners either side of the door
  banner(ctx, -19, -5, 10, 21, c);
  banner(ctx, 19, -5, 10, 21, c);
  // lit windows
  windowLit(ctx, -27, 8, 6, 8);
  windowLit(ctx, 27, 8, 6, 8);
}

function drawArcheryRange(ctx, b, def, c, time, S, id) {
  softShadow(ctx, 5, 33, 41, 12, 0.30);
  // timber shed on the left
  wallFill(ctx, -38, -4, 33, 29, '#d8aa70', '#8f6338');
  plankSeams(ctx, -38, -4, 33, 29, 7, 'rgba(56,34,14,0.42)');
  ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.strokeRect(-38, -4, 33, 29);
  plinth(ctx, -40, 22, 37, 8);
  // open bay
  box(ctx, -32, 2, 21, 20, 2, vGrad(ctx, 2, 22, '#3d2c1c', '#261a10'), 1.3);
  ctx.fillStyle = '#a8763f'; ctx.fillRect(-30, 16, 17, 2.4); ctx.fillRect(-30, 20, 17, 2.4);
  ctx.strokeStyle = 'rgba(20,12,6,0.6)'; ctx.lineWidth = 1; ctx.strokeRect(-30, 16, 17, 2.4); ctx.strokeRect(-30, 20, 17,2.4);
  hipRoof(ctx, -21, -3, 21.5, 17, 11, c, 3);
  ctx.fillStyle = 'rgba(20,12,8,0.25)'; ctx.fillRect(-38, -4, 33, 4.4);
  // hay bales
  hayBale(ctx, 2, 27, 19, 10);
  hayBale(ctx, 38, 30, 14, 8);
  // target on a wooden stand
  ctx.fillStyle = 'rgba(10,14,8,0.28)'; ctx.beginPath(); ctx.ellipse(21, 30.5, 14, 4.4, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 4.8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(18, 28); ctx.lineTo(16, 12); ctx.moveTo(25, 28); ctx.lineTo(27, 12); ctx.stroke();
  ctx.strokeStyle = '#a9773f'; ctx.lineWidth = 2.8;
  ctx.beginPath(); ctx.moveTo(18, 28); ctx.lineTo(16, 12); ctx.moveTo(25, 28); ctx.lineTo(27, 12); ctx.stroke();
  const rings = [[13.8, '#e6d2a0', 1.6], [11, '#f6eedb', 1.1], [8, '#cf4a38', 1.1], [5.2, '#f6eedb', 1], [2.4, '#f0c04a', 1]];
  ctx.translate(21, 9);
  for (const R of rings) {
    ctx.beginPath(); ctx.arc(0, 0, R[0], 0, TAU); ctx.fillStyle = R[1]; ctx.fill();
    if (R[2] === 1.6) ink(ctx, 1.5); else { ctx.strokeStyle = 'rgba(40,26,14,0.55)'; ctx.lineWidth = R[2]; ctx.stroke(); }
  }
  ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.beginPath(); ctx.ellipse(-4.6, -5, 4.4, 2.8, -0.6, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3a2a18'; ctx.beginPath(); ctx.arc(0.6, 0.4, 1, 0, TAU); ctx.fill();
  ctx.translate(-21, -9);
  // arrows stuck by the target
  ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(35, 24); ctx.lineTo(38, 13); ctx.moveTo(38, 25); ctx.lineTo(41, 15); ctx.stroke();
  ctx.strokeStyle = '#d9c08a'; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(35, 24); ctx.lineTo(38, 13); ctx.moveTo(38, 25); ctx.lineTo(41, 15); ctx.stroke();
  ctx.fillStyle = '#f4eedd'; ctx.beginPath(); ctx.moveTo(36.6, 14.6); ctx.lineTo(39.8, 12); ctx.lineTo(39.4, 15.4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d8452f'; ctx.beginPath(); ctx.moveTo(39.8, 16.6); ctx.lineTo(43, 14.2); ctx.lineTo(42.6, 17.4); ctx.closePath(); ctx.fill();
}

function drawStable(ctx, b, def, c, time, S, id) {
  softShadow(ctx, 5, 33, 41, 12, 0.30);
  // barn
  wallFill(ctx, -38, -6, 42, 33, '#d2a36a', '#8a5e36');
  plankSeams(ctx, -38, -6, 42, 33, 7.5, 'rgba(56,34,14,0.45)');
  ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.strokeRect(-38, -6, 42, 33);
  plinth(ctx, -40, 24, 46, 9);
  hipRoof(ctx, -17, -4, 26, 21, 11.5, { l: '#d8a66c', m: '#a8753f', d: '#754c27', ridge: 'rgba(255,236,196,0.78)' }, 3);
  ctx.fillStyle = 'rgba(20,12,8,0.25)'; ctx.fillRect(-38, -6, 42, 4.6);
  // big barn door
  box(ctx, -27, 6, 20, 21, 1.6, '#5f4226', 1.5);
  ctx.fillStyle = hGrad(ctx, -26, -8, '#b9844e', '#6b4524', '#9a6a3c'); ctx.fillRect(-25.6, 7.2, 17.2, 18.6);
  ctx.strokeStyle = 'rgba(40,24,10,0.62)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(-17, 7.2); ctx.lineTo(-17, 25.8); ctx.moveTo(-25.6, 7.2); ctx.lineTo(-8.4, 25.8); ctx.moveTo(-8.4, 7.2); ctx.lineTo(-25.6, 25.8); ctx.stroke();
  windowLit(ctx, -17, -0.4, 6.4, 6);
  // paddock
  const px0 = 8, px1 = 42, py0 = 4, py1 = 31;
  // horse inside
  ctx.fillStyle = 'rgba(10,14,8,0.24)'; ctx.beginPath(); ctx.ellipse(26, 26, 13, 4.2, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#3d2714'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(19, 20); ctx.lineTo(18, 27); ctx.moveTo(24, 21); ctx.lineTo(23.6, 28); ctx.moveTo(30, 21); ctx.lineTo(30.4, 28); ctx.moveTo(34, 19.6); ctx.lineTo(34.6, 26.6); ctx.stroke();
  const hg = ctx.createLinearGradient(0, 8, 0, 24); hg.addColorStop(0, '#b07a46'); hg.addColorStop(1, '#70482a');
  ctx.fillStyle = hg; ctx.beginPath(); ctx.ellipse(26, 16.6, 10.6, 6.4, 0.04, 0, TAU); ctx.fill(); ink(ctx, 1.4);
  ctx.beginPath(); ctx.moveTo(33.6, 13); ctx.lineTo(38, 6.4); ctx.lineTo(42.4, 8.2); ctx.lineTo(41, 12); ctx.lineTo(35.6, 17); ctx.closePath(); ctx.fill(); ink(ctx, 1.4);
  ctx.fillStyle = '#4a2e18'; ctx.beginPath(); ctx.moveTo(34, 12.4); ctx.lineTo(38, 5.6); ctx.lineTo(40.4, 6.8); ctx.lineTo(36.4, 12); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#4a2e18'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(15.6, 15.4); ctx.quadraticCurveTo(11, 18, 11.6, 24); ctx.stroke();
  ctx.fillStyle = 'rgba(255,240,205,0.28)'; ctx.beginPath(); ctx.ellipse(24, 13.4, 6, 2.2, 0.05, 0, TAU); ctx.fill();
  // rails and posts
  ctx.strokeStyle = INK; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(px0, py0 + 2); ctx.lineTo(px1, py0 + 2); ctx.moveTo(px0, py1 - 2); ctx.lineTo(px1, py1 - 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(px0, py0); ctx.lineTo(px0, py1); ctx.moveTo((px0 + px1) / 2, py0); ctx.lineTo((px0 + px1) / 2, py1); ctx.moveTo(px1, py0); ctx.lineTo(px1, py1); ctx.stroke();
  ctx.strokeStyle = '#a9773f'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(px0, py0 + 2); ctx.lineTo(px1, py0 + 2); ctx.moveTo(px0, py1 - 2); ctx.lineTo(px1, py1 - 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(px0, py0); ctx.lineTo(px0, py1); ctx.moveTo((px0 + px1) / 2, py0); ctx.lineTo((px0 + px1) / 2, py1); ctx.moveTo(px1, py0); ctx.lineTo(px1, py1); ctx.stroke();
  // feed pile
  ctx.fillStyle = '#e8c25c'; ctx.beginPath(); ctx.ellipse(13, 30, 6, 2.8, 0, 0, TAU); ctx.fill(); ink(ctx, 1.2);
}

function drawSiegeWorkshop(ctx, b, def, c, time, S, id) {
  softShadow(ctx, 5, 33, 41, 12, 0.30);
  // open timber hall
  box(ctx, -36, -8, 68, 35, 2.5, vGrad(ctx, -8, 27, '#4a3624', '#281b10'), 1.7);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(-35, 2); ctx.lineTo(31, 2); ctx.moveTo(-35, 12); ctx.lineTo(31, 12); ctx.stroke();
  // heavy posts
  for (const px of [-36, -4, 28]) {
    box(ctx, px, -9, 5.4, 37, 1.2, hGrad(ctx, px, px + 5.4, '#c6935a', '#6d4926', '#a5763f'), 1.5);
  }
  hipRoof(ctx, -2, -7, 40.5, 21, 22, c, 4);
  ctx.fillStyle = 'rgba(20,12,8,0.28)'; ctx.fillRect(-36, -8, 68, 4.8);
  // big spoked wheel leaning at front-left
  ctx.fillStyle = 'rgba(10,14,8,0.25)'; ctx.beginPath(); ctx.ellipse(-24, 30, 13, 4, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 6.4; ctx.beginPath(); ctx.arc(-24, 19, 11.4, 0, TAU); ctx.stroke();
  ctx.strokeStyle = '#8a5f36'; ctx.lineWidth = 3.8; ctx.beginPath(); ctx.arc(-24, 19, 11.4, 0, TAU); ctx.stroke();
  ctx.strokeStyle = 'rgba(240,196,130,0.4)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(-24, 19, 12.4, Math.PI * 1.05, Math.PI * 1.55); ctx.stroke();
  ctx.strokeStyle = '#a9773f'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + 0.3; ctx.moveTo(-24, 19); ctx.lineTo(-24 + Math.cos(a) * 11, 19 + Math.sin(a) * 11); }
  ctx.stroke();
  ctx.fillStyle = '#4f3420'; ctx.beginPath(); ctx.arc(-24, 19, 3.2, 0, TAU); ctx.fill(); ink(ctx, 1.1);
  // workbench in the bay
  box(ctx, -14, 15, 26, 9, 1.6, vGrad(ctx, 15, 24, '#c9975a', '#7c522c'), 1.4);
  ctx.fillStyle = 'rgba(255,240,205,0.25)'; ctx.fillRect(-12.4, 16.2, 22, 1.3);
  // tools on bench
  ctx.strokeStyle = '#6d4a28'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-9, 20); ctx.lineTo(-4, 12.6); ctx.stroke();
  ctx.fillStyle = '#aab2ba'; ctx.fillRect(-6.6, 10.4, 6, 3.4); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.strokeRect(-6.6, 10.4, 6, 3.4);
  ctx.fillStyle = '#d9c9a0'; ctx.beginPath(); ctx.arc(4, 18.4, 2.4, 0, TAU); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke();
  // crane beam with hanging block
  ctx.strokeStyle = INK; ctx.lineWidth = 5.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(10, 20); ctx.lineTo(10, -12); ctx.lineTo(36, -12); ctx.stroke();
  ctx.strokeStyle = '#8a5f36'; ctx.lineWidth = 3.2;
  ctx.beginPath(); ctx.moveTo(10, 20); ctx.lineTo(10, -12); ctx.lineTo(36, -12); ctx.stroke();
  ctx.strokeStyle = '#e6d3a6'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(33, -11); ctx.lineTo(33, 4); ctx.stroke();
  box(ctx, 26.5, 4, 13, 10, 1.6, vGrad(ctx, 4, 14, '#c9975a', '#7c522c'), 1.4);
  ctx.strokeStyle = 'rgba(48,28,12,0.6)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(28, 5.2); ctx.lineTo(38, 12.8); ctx.moveTo(38, 5.2); ctx.lineTo(28, 12.8); ctx.stroke();
  // plank stack
  ctx.fillStyle = '#b9844e'; ctx.fillRect(-32, 30, 24, 3.4); ctx.fillStyle = '#9a6a3c'; ctx.fillRect(-31, 33.4, 24, 3.4);
  ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.strokeRect(-32, 30, 24, 3.4); ctx.strokeRect(-31, 33.4, 24, 3.4);
}

function drawBlacksmith(ctx, b, def, c, time, S, id) {
  softShadow(ctx, 5, 33, 41, 12, 0.32);
  // chimney (behind roof)
  box(ctx, 15, -41, 12, 22, 1.4, hGrad(ctx, 15, 27, '#b9b3a8', '#5f5a52', '#8f897e'), 1.5);
  brickLines(ctx, 15, -41, 12, 22, 5, 'rgba(20,16,12,0.4)');
  box(ctx, 13.6, -44, 14.8, 4, 1, '#4a453e', 1.4);
  // stone wall
  wallFill(ctx, -32, -8, 64, 34, '#bdb6aa', '#5f5a52');
  brickLines(ctx, -32, -8, 64, 34, 7.5, 'rgba(20,16,12,0.34)');
  ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.strokeRect(-32, -8, 64, 34);
  plinth(ctx, -34.5, 24, 69, 9);
  // slate roof with team ridge
  hipRoof(ctx, 0, -6, 37, 21, 18, { l: c.slateL, m: c.slateM, d: c.slateD, ridge: c.roofL }, 4);
  ctx.fillStyle = 'rgba(20,12,8,0.28)'; ctx.fillRect(-32, -8, 64, 5);
  // banner under the eave
  banner(ctx, 24, -3, 9, 17, c);
  // forge hearth with glowing fire
  ctx.beginPath(); ctx.moveTo(-27, 28); ctx.lineTo(-27, 12); ctx.arc(-13, 12, 14, Math.PI, TAU); ctx.lineTo(1, 28); ctx.closePath();
  ctx.fillStyle = '#8f826c'; ctx.fill(); ink(ctx, 1.5);
  ctx.beginPath(); ctx.moveTo(-22, 28); ctx.lineTo(-22, 13.5); ctx.arc(-13, 13.5, 9, Math.PI, TAU); ctx.lineTo(-4, 28); ctx.closePath();
  ctx.fillStyle = '#1c120c'; ctx.fill();
  ctx.save(); ctx.clip();
  const fl = 0.78 + 0.18 * Math.sin(time * 7 + (b.id || 0) * 1.7);
  const fg = ctx.createRadialGradient(-13, 24, 1, -13, 20, 17);
  fg.addColorStop(0, 'rgba(255,236,150,' + (0.98 * fl).toFixed(3) + ')');
  fg.addColorStop(0.45, 'rgba(255,150,44,' + (0.86 * fl).toFixed(3) + ')');
  fg.addColorStop(1, 'rgba(140,40,10,0)');
  ctx.fillStyle = fg; ctx.fillRect(-24, 6, 22, 24);
  const fh = 4.5 + Math.sin(time * 9 + (b.id || 0)) * 1.4;
  ctx.fillStyle = 'rgba(255,224,120,0.92)';
  ctx.beginPath(); ctx.ellipse(-15, 24, 2.4, fh, 0.15, 0, TAU); ctx.ellipse(-11, 23.4, 2.8, fh + 1.2, -0.1, 0, TAU); ctx.ellipse(-13, 25, 4, 2.4, 0, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(-22, 28); ctx.lineTo(-22, 13.5); ctx.arc(-13, 13.5, 9, Math.PI, TAU); ctx.lineTo(-4, 28); ctx.stroke();
  // anvil on a stump
  const ax = 17, ay = 27;
  ctx.fillStyle = 'rgba(10,14,8,0.25)'; ctx.beginPath(); ctx.ellipse(ax, ay + 1.5, 13, 4, 0, 0, TAU); ctx.fill();
  box(ctx, ax - 7.5, ay - 8, 15, 8, 2, vGrad(ctx, ay - 8, ay, '#c79a62', '#7a4f2c'), 1.4);
  ctx.beginPath();
  ctx.moveTo(ax - 11, ay - 15); ctx.lineTo(ax + 8, ay - 15); ctx.lineTo(ax + 14, ay - 13.6);
  ctx.lineTo(ax + 8, ay - 12); ctx.lineTo(ax + 6, ay - 10.4); ctx.lineTo(ax + 4, ay - 8); ctx.lineTo(ax - 4, ay - 8);
  ctx.lineTo(ax - 6, ay - 10.4); ctx.lineTo(ax - 11, ay - 11); ctx.closePath();
  ctx.fillStyle = hGrad(ctx, ax - 11, ax + 14, '#6b7682', '#232830', '#444c56'); ctx.fill(); ink(ctx, 1.4);
  ctx.fillStyle = 'rgba(220,232,242,0.55)'; ctx.fillRect(ax - 9, ay - 14.4, 16, 1.3);
  // hammer resting on anvil
  ctx.strokeStyle = '#6d4a28'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ax + 2, ay - 15.4); ctx.lineTo(ax + 12, ay - 21); ctx.stroke();
  ctx.fillStyle = '#aab2ba'; ctx.save(); ctx.translate(ax + 3, ay - 15.6); ctx.rotate(-0.5); ctx.fillRect(-4.4, -2.8, 8.8, 5.6); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.strokeRect(-4.4, -2.8, 8.8, 5.6); ctx.restore();
  // small lit window right of the hearth
  windowLit(ctx, 24, 14, 5.6, 6.4);
}

function drawTownCenter(ctx, b, def, c, time, S, id) {
  const h = S / 2;
  softShadow(ctx, 7, 33, 47, 15, 0.34);
  // back towers
  for (const tx of [-31, 31]) {
    const tg = hGrad(ctx, tx - 9.5, tx + 9.5, '#efe1bd', '#93836a', '#cbb894');
    box(ctx, tx - 9.5, -30, 19, 62, 4, tg, 1.6);
    brickLines(ctx, tx - 9.5, -30, 19, 62, 7, 'rgba(72,54,30,0.28)');
    ctx.fillStyle = 'rgba(30,18,8,0.16)'; ctx.fillRect(tx + 3, -29, 6, 60);
    windowLit(ctx, tx, 4, 4.6, 6);
    coneRoof(ctx, tx, -28, 12.5, 26, c);
    ctx.fillStyle = '#f0c96a'; ctx.beginPath(); ctx.arc(tx, -55.5, 2.2, 0, TAU); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke();
  }
  // courtyard wall + battlements
  box(ctx, -40, 4, 80, 30, 5, vGrad(ctx, 4, 34, '#e6d8b6', '#93825f'), 1.7);
  brickLines(ctx, -40, 4, 80, 30, 7.5, 'rgba(72,54,30,0.28)');
  ctx.fillStyle = 'rgba(20,12,8,0.2)'; ctx.fillRect(-38.5, 28, 77, 4.6);
  for (let k = 0; k < 6; k++) {
    const mx = -39 + k * 13;
    box(ctx, mx, -2, 8.4, 7, 1.2, vGrad(ctx, -2, 5, '#f2e6c8', '#c2ad84'), 1.3);
  }
  // gate arch on the wall
  box(ctx, -11, 22, 22, 12, 1.4, '#2a1c10', 1.2);
  // keep body
  box(ctx, -21, -12, 42, 42, 3, vGrad(ctx, -12, 30, '#f3e3bd', '#b39468'), 1.7);
  ctx.strokeStyle = 'rgba(84,55,31,0.75)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-21, 3); ctx.lineTo(21, 3); ctx.moveTo(-21, 15); ctx.lineTo(21, 15); ctx.moveTo(-9, -12); ctx.lineTo(-9, 3); ctx.moveTo(9, -12); ctx.lineTo(9, 3); ctx.stroke();
  ctx.strokeStyle = 'rgba(84,55,31,0.45)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-18, 30); ctx.lineTo(-11, 15); ctx.moveTo(18, 30); ctx.lineTo(11, 15); ctx.stroke();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.strokeRect(-21, -12, 42, 42);
  // keep roof with gold trim
  hipRoof(ctx, 0, -9, 28.5, 25, 13, c, 4);
  ctx.fillStyle = 'rgba(20,12,8,0.26)'; ctx.fillRect(-21, -12, 42, 5);
  ctx.strokeStyle = 'rgba(240,201,106,0.9)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(-25.5, -9.8); ctx.lineTo(25.5, -9.8); ctx.stroke();
  // flag on the keep
  flag(ctx, 0, -33, 27, c, time, (b.id || 0) * 0.9, 0.95);
  // gate
  archDoor(ctx, 0, 31, 15, 23, { stoneCol: '#c9b592', portcullis: false });
  // torches beside the gate
  for (const tx of [-13, 13]) {
    const fl2 = 0.7 + 0.28 * Math.sin(time * 6.4 + tx + (b.id || 0));
    const gg = ctx.createRadialGradient(tx, 13, 0.5, tx, 13, 11);
    gg.addColorStop(0, 'rgba(255,214,120,' + (0.85 * fl2).toFixed(3) + ')'); gg.addColorStop(1, 'rgba(255,150,50,0)');
    ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(tx, 13, 11, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd66a'; ctx.beginPath(); ctx.ellipse(tx, 12.6, 2, 3.2 + Math.sin(time * 8 + tx) * 0.7, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#3d2714'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(tx, 15); ctx.lineTo(tx, 19); ctx.stroke();
  }
  // windows and round keep window
  windowLit(ctx, -11, 9, 5.6, 7);
  windowLit(ctx, 11, 9, 5.6, 7);
  ctx.fillStyle = '#402c1a'; ctx.beginPath(); ctx.arc(0, -3, 5, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffe7a0'; ctx.beginPath(); ctx.arc(0, -3, 3.5, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#4a3220'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(-3.4, -3); ctx.lineTo(3.4, -3); ctx.moveTo(0, -6.4); ctx.lineTo(0, 0.4); ctx.stroke();
  void h;
}

function drawCastle(ctx, b, def, c, time, S, id) {
  const ST = { l: '#e6e0d3', m: '#b3ac9e', d: '#716b60' };
  softShadow(ctx, 8, 45, 63, 19, 0.36);
  // back towers
  for (const tx of [-46, 46]) {
    box(ctx, tx - 11, -46, 22, 56, 5, hGrad(ctx, tx - 11, tx + 11, ST.l, ST.d, ST.m), 1.7);
    brickLines(ctx, tx - 11, -46, 22, 56, 7, 'rgba(40,34,26,0.30)');
    ctx.fillStyle = 'rgba(24,18,12,0.16)'; ctx.fillRect(tx + 3.5, -45, 7, 54);
    for (let k = 0; k < 3; k++) box(ctx, tx - 11 + k * 8.2, -51.5, 5.6, 6.5, 1, vGrad(ctx, -51.5, -45, '#f2ede0', '#bdb6a8'), 1.3);
    flag(ctx, tx, -50, 16, c, time, tx * 0.13 + (b.id || 0), 0.62);
  }
  // curtain wall and bailey
  box(ctx, -52, -8, 104, 56, 7, vGrad(ctx, -8, 48, '#ddd7ca', '#847d70'), 1.8);
  brickLines(ctx, -52, -8, 104, 56, 8, 'rgba(40,34,26,0.28)');
  ctx.fillStyle = 'rgba(255,246,224,0.30)'; ctx.fillRect(-50, -6.6, 100, 2.2);
  ctx.fillStyle = 'rgba(20,14,10,0.26)'; ctx.fillRect(-50, 40, 100, 6);
  for (let k = 0; k < 8; k++) {
    const mx = -51 + k * 13;
    if (mx > -25 && mx < 13) continue;
    box(ctx, mx, -15, 8.4, 8, 1, vGrad(ctx, -15, -7, '#f2ede0', '#bdb6a8'), 1.3);
  }
  // front towers
  for (const tx of [-48, 48]) {
    box(ctx, tx - 12.5, -24, 25, 64, 5, hGrad(ctx, tx - 12.5, tx + 12.5, ST.l, ST.d, ST.m), 1.8);
    brickLines(ctx, tx - 12.5, -24, 25, 64, 7.5, 'rgba(40,34,26,0.30)');
    for (let k = 0; k < 3; k++) box(ctx, tx - 12.5 + k * 9.2, -30, 6.4, 7, 1, vGrad(ctx, -30, -23, '#f6f1e4', '#c2bbad'), 1.4);
    // team band with emblem
    const bg = ctx.createLinearGradient(tx - 12, 0, tx + 12, 0); bg.addColorStop(0, c.roofL); bg.addColorStop(0.45, c.main); bg.addColorStop(1, c.dark);
    box(ctx, tx - 12.5, 18, 25, 9, 1, bg, 1.4);
    ctx.fillStyle = 'rgba(240,201,106,0.95)'; ctx.beginPath(); ctx.arc(tx, 22.5, 2.6, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#f0c96a'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(tx - 12, 19.4); ctx.lineTo(tx + 12, 19.4); ctx.moveTo(tx - 12, 25.6); ctx.lineTo(tx + 12, 25.6); ctx.stroke();
    // arrow slit
    box(ctx, tx - 1.6, -6, 3.2, 13, 1.4, '#1b1510', 1.1);
    flag(ctx, tx, -28, 18, c, time, tx * 0.17 + (b.id || 0) + 1.3, 0.68);
  }
  // central gatehouse
  box(ctx, -19, -52, 38, 96, 4, hGrad(ctx, -19, 19, '#efe9dc', '#8c8578', '#c9c2b4'), 1.9);
  brickLines(ctx, -19, -52, 38, 96, 8, 'rgba(40,34,26,0.28)');
  ctx.fillStyle = 'rgba(28,20,12,0.16)'; ctx.fillRect(8, -50, 9, 92);
  for (let k = 0; k < 3; k++) box(ctx, -19 + k * 13.2, -59, 9.4, 8, 1.2, vGrad(ctx, -59, -51, '#fbf6ea', '#c9c2b4'), 1.5);
  // arrow slits
  for (const sx of [-10, 10]) box(ctx, sx - 1.7, -30, 3.4, 13, 1.4, '#1b1510', 1.1);
  // team band across the gatehouse
  const gg2 = ctx.createLinearGradient(-19, 0, 19, 0); gg2.addColorStop(0, c.roofL); gg2.addColorStop(0.45, c.main); gg2.addColorStop(1, c.dark);
  box(ctx, -19, -12, 38, 10, 1, gg2, 1.5);
  ctx.strokeStyle = '#f0c96a'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(-18.5, -10.4); ctx.lineTo(18.5, -10.4); ctx.moveTo(-18.5, -3.6); ctx.lineTo(18.5, -3.6); ctx.stroke();
  ctx.fillStyle = 'rgba(240,201,106,0.95)'; ctx.beginPath(); ctx.arc(0, -7, 3, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(90,58,18,0.7)'; ctx.lineWidth = 1; ctx.stroke();
  // gateway
  archDoor(ctx, 0, 44, 18, 30, { stoneCol: '#cfc8b8', portcullis: true, woodL: '#9a6a3a', woodD: '#4c3018' });
  // gate torches
  for (const tx of [-14.5, 14.5]) {
    const fl2 = 0.72 + 0.26 * Math.sin(time * 6.8 + tx + (b.id || 0));
    const g3 = ctx.createRadialGradient(tx, 30, 0.5, tx, 30, 10);
    g3.addColorStop(0, 'rgba(255,214,120,' + (0.9 * fl2).toFixed(3) + ')'); g3.addColorStop(1, 'rgba(255,150,50,0)');
    ctx.fillStyle = g3; ctx.beginPath(); ctx.arc(tx, 30, 10, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd66a'; ctx.beginPath(); ctx.ellipse(tx, 29.6, 2, 3.2 + Math.sin(time * 8 + tx) * 0.7, 0, 0, TAU); ctx.fill();
  }
  // big banner flag on the gatehouse roof
  flag(ctx, 0, -55, 27, c, time, (b.id || 0) * 0.7, 1.0);
}

function drawWatchtower(ctx, b, def, c, time, S, id) {
  const ST = { l: '#e4ded0', m: '#b0a998', d: '#6f695c' };
  softShadow(ctx, 2, 12, 14, 5, 0.32);
  box(ctx, -8.5, -22, 17, 37, 2.6, hGrad(ctx, -8.5, 8.5, ST.l, ST.d, ST.m), 1.5);
  brickLines(ctx, -8.5, -22, 17, 37, 5.4, 'rgba(40,34,26,0.32)');
  ctx.fillStyle = 'rgba(24,18,12,0.16)'; ctx.fillRect(2.6, -21, 5, 35);
  // crenellations
  for (let k = 0; k < 3; k++) box(ctx, -9.6 + k * 6.9, -27.5, 5.2, 6, 1, vGrad(ctx, -27.5, -21.5, '#f6f1e4', '#c2bbad'), 1.3);
  // team band
  const bg = ctx.createLinearGradient(-8.5, 0, 8.5, 0); bg.addColorStop(0, c.roofL); bg.addColorStop(0.45, c.main); bg.addColorStop(1, c.dark);
  box(ctx, -8.5, 1.5, 17, 7, 1, bg, 1.3);
  ctx.strokeStyle = '#f0c96a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-8, 2.7); ctx.lineTo(8, 2.7); ctx.moveTo(-8, 7.3); ctx.lineTo(8, 7.3); ctx.stroke();
  // arrow slit and door
  box(ctx, -1.3, -10, 2.6, 8.4, 1.2, '#1b1510', 1);
  archDoor(ctx, 0, 14.6, 7.4, 10.4, { woodL: '#a9763f', woodD: '#5c3a1c' });
  // flag
  flag(ctx, 0, -26, 12, c, time, (b.id || 0), 0.52);
}

function drawFortifiedTower(ctx, b, def, c, time, S, id) {
  const ST = { l: '#ddd6c8', m: '#a49d8c', d: '#615b50' };
  softShadow(ctx, 3, 12, 16, 6, 0.34);
  box(ctx, -11.5, -24, 23, 39, 2.6, hGrad(ctx, -11.5, 11.5, ST.l, ST.d, ST.m), 1.6);
  brickLines(ctx, -11.5, -24, 23, 39, 6, 'rgba(40,34,26,0.34)');
  ctx.fillStyle = 'rgba(24,18,12,0.18)'; ctx.fillRect(3.6, -23, 6.4, 37);
  // machicolation lip and merlons
  box(ctx, -13.5, -29.5, 27, 6.5, 2, vGrad(ctx, -29.5, -23, '#f2ede0', '#b3ac9c'), 1.4);
  for (let k = 0; k < 4; k++) box(ctx, -13.5 + k * 7.1, -35, 5.4, 6.4, 1, vGrad(ctx, -35, -28.6, '#fbf6ea', '#c6bfb0'), 1.3);
  // team band with emblem
  const bg = ctx.createLinearGradient(-11.5, 0, 11.5, 0); bg.addColorStop(0, c.roofL); bg.addColorStop(0.45, c.main); bg.addColorStop(1, c.dark);
  box(ctx, -11.5, 2.5, 23, 8.5, 1, bg, 1.4);
  ctx.strokeStyle = '#f0c96a'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(-11, 3.8); ctx.lineTo(11, 3.8); ctx.moveTo(-11, 9.2); ctx.lineTo(11, 9.2); ctx.stroke();
  ctx.fillStyle = 'rgba(240,201,106,0.95)'; ctx.beginPath(); ctx.arc(0, 6.7, 2.3, 0, TAU); ctx.fill();
  // arrow slit and heavy door
  box(ctx, -1.6, -13, 3.2, 9.5, 1.4, '#1b1510', 1.1);
  archDoor(ctx, 0, 14.6, 10, 12.6, { woodL: '#9a6a3a', woodD: '#4c3018' });
  // flag
  flag(ctx, 0, -34, 13, c, time, (b.id || 0) + 0.5, 0.58);
}

function drawWonder(ctx, b, def, c, time, S, id) {
  softShadow(ctx, 8, 45, 64, 19, 0.34);
  // stepped base
  box(ctx, -50, 10, 100, 31, 5, vGrad(ctx, 10, 41, '#f0e4c4', '#a08b62'), 1.9);
  brickLines(ctx, -50, 26, 100, 15, 7.5, 'rgba(70,52,28,0.26)');
  ctx.fillStyle = 'rgba(255,246,224,0.35)'; ctx.fillRect(-48, 11.4, 96, 2);
  box(ctx, -42, 1, 84, 11, 3, vGrad(ctx, 1, 12, '#f7edd2', '#bfa87c'), 1.6);
  // dark inner wall behind the columns
  box(ctx, -34, -32, 68, 34, 2, vGrad(ctx, -32, 2, '#4a3a2a', '#2a1e14'), 1.6);
  ctx.fillStyle = 'rgba(255,206,110,0.35)';
  for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.ellipse(-17 + k * 17, 4, 4.6, 6.5, 0, Math.PI, TAU); ctx.fill(); }
  // columns
  for (let k = 0; k < 6; k++) {
    const x = -28 + k * 11.2;
    const cg = hGrad(ctx, x - 4.2, x + 4.2, '#fbf2da', '#b79f74', '#e6d4ae');
    box(ctx, x - 4.2, -41, 8.4, 43, 2, cg, 1.4);
    ctx.strokeStyle = 'rgba(110,86,50,0.36)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x - 1.5, -36); ctx.lineTo(x - 1.5, 0); ctx.moveTo(x + 1.5, -36); ctx.lineTo(x + 1.5, 0); ctx.stroke();
    box(ctx, x - 5.6, -43.4, 11.2, 4, 1.2, '#edcd76', 1.3);
    box(ctx, x - 5.6, -0.4, 11.2, 3.6, 1.2, '#d8c298', 1.2);
  }
  // entablature with team band
  box(ctx, -39, -52, 78, 10, 2, vGrad(ctx, -52, -42, '#f8efd6', '#bfa87c'), 1.6);
  const bg = ctx.createLinearGradient(-38, 0, 38, 0); bg.addColorStop(0, c.roofL); bg.addColorStop(0.45, c.main); bg.addColorStop(1, c.dark);
  ctx.fillStyle = bg; ctx.fillRect(-38, -49.4, 76, 4.6);
  ctx.strokeStyle = '#f0c96a'; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(-38, -49.8); ctx.lineTo(38, -49.8); ctx.moveTo(-38, -44.6); ctx.lineTo(38, -44.6); ctx.stroke();
  // drum and dome
  box(ctx, -25, -60, 50, 9, 2, vGrad(ctx, -60, -51, '#f6ecd2', '#bfa87c'), 1.5);
  ctx.save();
  ctx.beginPath(); ctx.ellipse(0, -60, 23.5, 27, 0, Math.PI, TAU); ctx.closePath();
  ctx.fillStyle = hGrad(ctx, -23.5, 23.5, '#fff3cc', '#e2bd76', '#b08c50'); ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = 'rgba(255,250,226,0.35)'; ctx.beginPath(); ctx.ellipse(-10, -72, 9, 13, 0.4, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(120,88,42,0.45)'; ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let k = -2; k <= 2; k++) { ctx.moveTo(k * 9.4, -58); ctx.quadraticCurveTo(k * 7.2, -78, 0, -88); }
  ctx.stroke();
  ctx.fillStyle = 'rgba(24,14,6,0.2)'; ctx.beginPath(); ctx.ellipse(15, -68, 9, 16, -0.35, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
  // gold finial and team pennant
  ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, -86); ctx.lineTo(0, -99); ctx.stroke();
  ctx.strokeStyle = '#e8bf5c'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(0, -86); ctx.lineTo(0, -99); ctx.stroke();
  ctx.fillStyle = '#f6d77e'; ctx.beginPath(); ctx.arc(0, -87, 3.6, 0, TAU); ctx.fill(); ink(ctx, 1.2);
  flag(ctx, 0, -96, 0, c, time, (b.id || 0) * 0.6, 0.6);
  // side banners on poles
  banner(ctx, -45, -8, 11, 27, c);
  banner(ctx, 45, -8, 11, 27, c);
  // poles + braziers
  for (const sx of [-45, 45]) {
    ctx.strokeStyle = '#4f3420'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sx, -10); ctx.lineTo(sx, 12); ctx.stroke();
    const fl2 = 0.7 + 0.28 * Math.sin(time * 6.5 + sx + (b.id || 0));
    const g3 = ctx.createRadialGradient(sx, 26, 0.5, sx, 26, 11);
    g3.addColorStop(0, 'rgba(255,214,120,' + (0.9 * fl2).toFixed(3) + ')'); g3.addColorStop(1, 'rgba(255,150,50,0)');
    ctx.fillStyle = g3; ctx.beginPath(); ctx.arc(sx, 26, 11, 0, TAU); ctx.fill();
    box(ctx, sx - 4, 28, 8, 6, 1.6, '#6d5a34', 1.2);
    ctx.fillStyle = '#ffd66a'; ctx.beginPath(); ctx.ellipse(sx, 26.4, 2.2, 3.4 + Math.sin(time * 8 + sx) * 0.7, 0, 0, TAU); ctx.fill();
  }
}

function drawPalisade(ctx, b, def, c, time, S, id) {
  softShadow(ctx, 1, 12, 15, 5, 0.26);
  for (let k = 0; k < 5; k++) {
    const x = -14 + k * 7, top = -18 + (k % 2) * 1.4;
    const g = hGrad(ctx, x - 3.1, x + 3.1, '#d8a668', '#6f4a26', '#b07c46');
    poly(ctx, [x - 3.2, 12, x - 3.2, -11.5, x, top, x + 3.2, -11.5, x + 3.2, 12], g, 1.3);
    ctx.strokeStyle = 'rgba(60,38,16,0.4)'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(x + 0.6, -12); ctx.lineTo(x + 0.6, 11); ctx.stroke();
    ctx.fillStyle = 'rgba(255,236,200,0.32)'; ctx.fillRect(x - 2.2, -10.6, 1.2, 21);
  }
  // binding rail
  box(ctx, -15.6, -2.4, 31.2, 5, 1.4, vGrad(ctx, -2.4, 2.6, '#a5773f', '#5a3c20'), 1.4);
  ctx.fillStyle = 'rgba(255,236,200,0.3)'; ctx.fillRect(-14.2, -1.4, 28.4, 1.1);
}

function drawStoneWall(ctx, b, def, c, time, S, id) {
  softShadow(ctx, 1, 13, 15.5, 5, 0.28);
  // crenel gaps behind
  ctx.fillStyle = '#5a544a'; ctx.fillRect(-14.5, -8, 29, 5);
  box(ctx, -14.5, -4, 29, 18, 1.6, vGrad(ctx, -4, 14, '#e4ded0', '#8b8476'), 1.5);
  ctx.save(); rr(ctx, -14.5, -4, 29, 18, 1.6); ctx.clip();
  ctx.strokeStyle = 'rgba(40,34,26,0.36)'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (const yy of [2, 8]) { ctx.moveTo(-15, yy); ctx.lineTo(15, yy); }
  for (let xx = -10; xx < 15; xx += 10) { ctx.moveTo(xx, -4); ctx.lineTo(xx, 2); ctx.moveTo(xx + 5, 2); ctx.lineTo(xx + 5, 8); ctx.moveTo(xx, 8); ctx.lineTo(xx, 14); }
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,246,224,0.34)'; ctx.fillRect(-13.4, -2.8, 26.8, 1.5);
  ctx.fillStyle = 'rgba(20,14,10,0.25)'; ctx.fillRect(-13.4, 11.4, 26.8, 1.8);
  // merlons
  for (let k = 0; k < 3; k++) box(ctx, -14.5 + k * 10.4, -11.4, 8.2, 8.4, 1.2, vGrad(ctx, -11.4, -3, '#f6f1e4', '#b6af9f'), 1.4);
  ctx.fillStyle = 'rgba(255,246,224,0.4)'; ctx.fillRect(-13.4, -10.4, 6, 1.2); ctx.fillRect(-3, -10.4, 6, 1.2); ctx.fillRect(7.4, -10.4, 6, 1.2);
}

function drawGate(ctx, b, def, c, time, S, id) {
  softShadow(ctx, 1, 13, 16, 5, 0.3);
  // dark passage behind
  ctx.fillStyle = '#2a1d12'; ctx.fillRect(-8, -4, 16, 18);
  // pillars
  for (const px of [-14.5, 7.5]) {
    box(ctx, px, -9, 7, 23, 1.4, hGrad(ctx, px, px + 7, '#e4ded0', '#8b8476', '#b6af9f'), 1.5);
    ctx.strokeStyle = 'rgba(40,34,26,0.36)'; ctx.lineWidth = 1;
    ctx.beginPath(); for (const yy of [-3, 3, 9]) { ctx.moveTo(px + 0.5, yy); ctx.lineTo(px + 6.5, yy); } ctx.stroke();
  }
  // arch lintel with team stripe
  box(ctx, -14.5, -17, 29, 9.5, 2, vGrad(ctx, -17, -7.5, '#f2ede0', '#b0a999'), 1.5);
  const bg = ctx.createLinearGradient(-12, 0, 12, 0); bg.addColorStop(0, c.roofL); bg.addColorStop(0.5, c.main); bg.addColorStop(1, c.dark);
  ctx.fillStyle = bg; ctx.fillRect(-13.6, -14.6, 27.2, 3.2);
  // merlons on top
  for (let k = 0; k < 3; k++) box(ctx, -14.5 + k * 10.4, -23, 8.2, 6.6, 1.2, vGrad(ctx, -23, -16.4, '#faf5e8', '#c2bbad'), 1.3);
  // wooden double gate with portcullis
  box(ctx, -8, -5, 16, 19, 1, '#5c3a1c', 1.3);
  ctx.fillStyle = hGrad(ctx, -7, 7, '#b27f48', '#5c3a1c', '#9a6a3c'); ctx.fillRect(-7.2, -4, 14.4, 17.4);
  ctx.strokeStyle = 'rgba(38,22,10,0.62)'; ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(0, -4); ctx.lineTo(0, 13.4);
  for (const xx of [-4.8, 4.8]) { ctx.moveTo(xx, -4); ctx.lineTo(xx, 13.4); }
  ctx.stroke();
  ctx.strokeStyle = '#2c2e36'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(-7.2, 1.4); ctx.lineTo(7.2, 1.4); ctx.moveTo(-7.2, 9); ctx.lineTo(7.2, 9); ctx.stroke();
  ctx.strokeStyle = 'rgba(190,200,210,0.4)'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(-6, -4); ctx.lineTo(-6, 13.4); ctx.moveTo(6, -4); ctx.lineTo(6, 13.4); ctx.moveTo(-7, -2.6); ctx.lineTo(7, -2.6); ctx.stroke();
  banner(ctx, 0, -13.6, 9, 12.6, c);
}

function drawDefault(ctx, b, def, c, time, S, id) {
  softShadow(ctx, 4, 22, 27, 9, 0.30);
  wallFill(ctx, -18, -4, 36, 23, '#f0e0ba', '#c0a676');
  timberFrame(ctx, -18, -4, 36, 19, '#54371f');
  ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.strokeRect(-18, -4, 36, 23);
  plinth(ctx, -19.5, 15, 39, 8);
  hipRoof(ctx, 0, -2, 23, 17, 8, c, 3);
  ctx.fillStyle = 'rgba(20,12,8,0.24)'; ctx.fillRect(-18, -4, 36, 4);
  archDoor(ctx, 0, 19, 8.5, 13, { stoneCol: '#c2ae88' });
  windowLit(ctx, 10, 5, 6, 7);
}

const DRAWERS = {
  town_center: drawTownCenter, house: drawHouse, storehouse: drawStorehouse, mill: drawMill,
  lumber_camp: drawLumberCamp, mining_camp: drawMiningCamp, market: drawMarket, farm: drawFarm,
  dock: drawDock, barracks: drawBarracks, archery_range: drawArcheryRange, stable: drawStable,
  siege_workshop: drawSiegeWorkshop, blacksmith: drawBlacksmith, castle: drawCastle,
  watchtower: drawWatchtower, fortified_tower: drawFortifiedTower, wonder: drawWonder,
  palisade: drawPalisade, stone_wall: drawStoneWall, gate: drawGate,
};

// Main entry: ctx must already be translated so (0,0) is the building centre.
export function drawBuildingArt(ctx, b, def, p, time) {
  if (!b || !b.type) return;
  const S = (b.size || (def && def.size) || 2) * TS;
  const c = teamCols(p);
  const fn = DRAWERS[b.type] || drawDefault;
  ctx.save();
  ctx.lineJoin = 'round';
  try {
    fn(ctx, b, def, c, time || 0, S, (b.id || 0));
  } catch (e) {
    // never break the frame loop because of one decorative detail
    if (typeof console !== 'undefined') console.error('buildingart', b.type, e);
    ctx.restore();
    return;
  }
  ctx.restore();
}

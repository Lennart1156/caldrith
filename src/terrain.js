// Procedural terrain painter: turns the tile grid into a polished strategy-game map.
// It is painted once per match into an offscreen canvas:
//   - wavy coastlines with turquoise shallows, deeper blue offshore water, a thin foam line at the waterline,
//     a soft breaker band and ripple streaks
//   - lush grass, warm golden plains, warm sand with wet-sand strip at the waterline, mossy forest floor
//   - hills with shaded slopes and sunlit tops; mountains with lit rock faces and clean snow caps
//   - a subtle tile mosaic: per-tile tone / warm-cool variation from a hash, soft beveled tile edges on land
//     and painted tile details (crop-row fields, meadow patches, baked tree canopies, stones, ripples, pebbles)
// Moving details (waves, grass tufts) are drawn on top by the renderer every frame.
import { TS, T, TERRAIN } from './config.js';
import { EUROPE_BOUNDS, EUROPE_COUNTRIES, europeCountryAt } from './mapgen.js';

const WATER = T.WATER;
const HEIGHT = [0.14, 0.16, 0.05, 0.10, 0.18, 0.48, 1.0, 0];
// Local palette: saturated but natural, like a hand-painted strategy map. TERRAIN colours are the fallback.
const PALETTE = [
  [80, 138, 58],    // T.GRASS — lush meadow green
  [142, 140, 68],   // T.PLAINS — warm golden olive
  [222, 196, 130],  // T.SAND — warm sand
  [150, 120, 82],   // T.DIRT
  [52, 94, 44],     // T.FOREST — mossy forest floor
  [120, 132, 74],   // T.HILL
  [124, 115, 106],  // T.MOUNTAIN — grey-brown rock
  [40, 104, 140],   // T.WATER (fallback only; water is painted separately)
];

function makeNoise(seed) {
  const h = (ix, iy) => {
    let n = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + seed) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    n = n ^ (n >>> 16);
    return (n >>> 0) / 4294967296;
  };
  const n = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return { n, h };
}

// Europe — Nations: ink border lines written into the pixel data before it is put on the canvas.
// creg: country index per pixel, 250 = neutral land, 255 = open water (never inked).
function nationInk(out, cw, ch, creg) {
  const ink = [22, 15, 9];
  const edge = new Uint8Array(cw * ch);
  for (let py = 0; py < ch; py++) {
    for (let px = 0; px < cw; px++) {
      const base = py * cw + px;
      if (creg[base] === 255) continue;
      if (px + 1 < cw) { const r = creg[base + 1]; if (r !== 255 && r !== creg[base]) { edge[base] = 1; edge[base + 1] = 1; } }
      if (py + 1 < ch) { const d = creg[base + cw]; if (d !== 255 && d !== creg[base]) { edge[base] = 1; edge[base + cw] = 1; } }
    }
  }
  // Thicken the border line: land pixels within one pixel of an edge (a line about 3 pixels wide).
  const inkMask = new Uint8Array(cw * ch);
  for (let py = 0; py < ch; py++) for (let px = 0; px < cw; px++) {
    if (!edge[py * cw + px]) continue;
    for (let dy = -1; dy <= 1; dy++) { const y = py + dy; if (y < 0 || y >= ch) continue; for (let dx = -1; dx <= 1; dx++) { const x = px + dx; if (x < 0 || x >= cw) continue; const j = y * cw + x; if (creg[j] !== 255) inkMask[j] = 1; } }
  }
  for (let i = 0, k = 0; i < inkMask.length; i++, k += 4) {
    if (!inkMask[i]) continue;
    const a = 0.82;
    out[k] += (ink[0] - out[k]) * a; out[k + 1] += (ink[1] - out[k + 1]) * a; out[k + 2] += (ink[2] - out[k + 2]) * a;
  }
}

// Europe — Nations: realm names, like the lettering of an old map. Colour follows the ruling player;
// unused kingdoms and neutral land are pale. Drawn last so the text stays on top of every layer.
function paintNationOverlay(c2, cw, ch, cstat, natColors) {
  const B = EUROPE_BOUNDS;
  const pxOf = (lon) => ((lon - B.lonMin) / (B.lonMax - B.lonMin)) * cw;
  const pyOf = (lat) => ((B.latMax - lat) / (B.latMax - B.latMin)) * ch;
  c2.save();
  c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.lineJoin = 'round';
  for (let ci = 0; ci < EUROPE_COUNTRIES.length; ci++) {
    const st = cstat[ci];
    if (!st.n) continue;
    const c = EUROPE_COUNTRIES[ci], nc = natColors[ci];
    const tx = pxOf(c.label[0]), ty = pyOf(c.label[1]);
    const bw = Math.max(60, st.x1 - st.x0), bh = Math.max(40, st.y1 - st.y0);
    let fs = cw * 0.016;
    fs = Math.min(fs, (bw * 0.82) / Math.max(4, c.name.length) / 0.66, bh * 0.32);
    fs = Math.max(cw * 0.008, fs);
    const fsr = Math.round(fs);
    c2.font = `700 ${fsr}px Cinzel, Georgia, 'Times New Roman', serif`;
    if ('letterSpacing' in c2) c2.letterSpacing = `${Math.round(fsr * 0.07)}px`;
    c2.lineWidth = Math.max(2, fsr * 0.16);
    c2.strokeStyle = 'rgba(16, 11, 7, 0.82)';
    c2.strokeText(c.name, tx, ty);
    if (nc) { c2.globalAlpha = 0.9; c2.fillStyle = nc[3]; }
    else { c2.globalAlpha = 0.66; c2.fillStyle = '#e6d8b6'; }
    c2.fillText(c.name, tx, ty);
    c2.globalAlpha = 1;
  }
  if ('letterSpacing' in c2) c2.letterSpacing = '0px';
  c2.restore();
}

// Painted tile details on top of the pixel layer: crop-row field plots, meadow patches with tiny flowers,
// baked tree-crown clusters on forest tiles, hill stones and grass tufts, sand ripples and dirt pebbles.
// Soft and low-contrast so units and buildings stay readable on top.
function paintTileDetails(c2, g, TP, seed) {
  const W = g.w, H = g.h, ter = g.terrain;
  const th = (x, y, salt) => {
    let v = (Math.imul(x + 5, 73856093) ^ Math.imul(y + 17, 19349663) ^ Math.imul(salt + 3, 83492791) ^ seed) | 0;
    v = Math.imul(v ^ (v >>> 15), 2246822519); v ^= v >>> 13;
    return (v >>> 0) / 4294967296;
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = ter[y * W + x];
      if (t === WATER || t === T.MOUNTAIN) continue;
      const x0 = x * TP, y0 = y * TP;
      if (t === T.GRASS || t === T.PLAINS) {
        // skip tiles that touch water so painted fields never bleed into the sea
        let nearWater = false;
        if (x > 0 && ter[y * W + x - 1] === WATER) nearWater = true;
        else if (x < W - 1 && ter[y * W + x + 1] === WATER) nearWater = true;
        else if (y > 0 && ter[(y - 1) * W + x] === WATER) nearWater = true;
        else if (y < H - 1 && ter[(y + 1) * W + x] === WATER) nearWater = true;
        if (nearWater) continue;
        const h0 = th(x, y, 1);
        if (h0 < 0.25) {
          // cultivated field plot with crop rows (soft edges, slightly irregular size)
          const h1 = th(x, y, 2), h2 = th(x, y, 3), h3 = th(x, y, 4);
          const padX = TP * (0.11 + h2 * 0.06), padY = TP * (0.12 + h3 * 0.07);
          const fx = x0 + padX, fy = y0 + padY, fw = TP - padX * 2, fh = TP - padY * 2;
          const ripe = h1 > 0.42;
          c2.fillStyle = ripe ? (t === T.PLAINS ? 'rgba(238,204,104,0.14)' : 'rgba(214,194,92,0.12)') : 'rgba(40,86,38,0.12)';
          c2.fillRect(fx, fy, fw, fh);
          const rows = 3 + Math.floor(h2 * 3);
          c2.strokeStyle = ripe ? 'rgba(255,238,158,0.21)' : 'rgba(150,188,96,0.18)';
          c2.lineWidth = Math.max(0.7, TP * 0.05);
          c2.beginPath();
          if (h3 > 0.5) {
            for (let i = 0; i < rows; i++) { const yy = fy + ((i + 0.5) * fh) / rows; c2.moveTo(fx + 0.5, yy); c2.lineTo(fx + fw - 0.5, yy); }
          } else {
            for (let i = 0; i < rows; i++) { const xx = fx + ((i + 0.5) * fw) / rows; c2.moveTo(xx, fy + 0.5); c2.lineTo(xx, fy + fh - 0.5); }
          }
          c2.stroke();
        } else if (h0 < 0.40) {
          // meadow wash with a few tiny flowers
          const h1 = th(x, y, 2), h2 = th(x, y, 3), h3 = th(x, y, 4);
          c2.fillStyle = h1 > 0.5 ? 'rgba(182,198,98,0.11)' : 'rgba(40,86,38,0.11)';
          c2.beginPath(); c2.ellipse(x0 + TP * (0.4 + h2 * 0.2), y0 + TP * (0.4 + h3 * 0.2), TP * 0.30, TP * 0.22, h1 * 3.14, 0, 6.283); c2.fill();
          const fl = h2 > 0.64 ? 2 : 1;
          for (let i = 0; i < fl; i++) {
            const fx = x0 + TP * (0.28 + th(x, y, 10 + i) * 0.44), fy = y0 + TP * (0.28 + th(x, y, 20 + i) * 0.44);
            c2.fillStyle = th(x, y, 30 + i) > 0.5 ? 'rgba(250,242,196,0.62)' : 'rgba(248,214,120,0.55)';
            c2.beginPath(); c2.arc(fx, fy, Math.max(0.55, TP * 0.03), 0, 6.283); c2.fill();
          }
        }
      } else if (t === T.FOREST) {
        // baked canopy clusters: soft dark-green crowns with a small lit cap
        const cnt = 3 + Math.floor(th(x, y, 5) * 2);
        for (let i = 0; i < cnt; i++) {
          const px = x0 + TP * (0.22 + th(x, y, 40 + i) * 0.56);
          const py = y0 + TP * (0.24 + th(x, y, 50 + i) * 0.52);
          const rr = TP * (0.11 + th(x, y, 60 + i) * 0.05);
          c2.fillStyle = 'rgba(14,40,20,0.32)';
          c2.beginPath(); c2.arc(px + rr * 0.22, py + rr * 0.26, rr, 0, 6.283); c2.fill();
          c2.fillStyle = i & 1 ? 'rgba(40,86,38,0.40)' : 'rgba(32,74,34,0.42)';
          c2.beginPath(); c2.arc(px, py, rr * 0.92, 0, 6.283); c2.fill();
          c2.fillStyle = 'rgba(84,128,62,0.26)';
          c2.beginPath(); c2.arc(px - rr * 0.26, py - rr * 0.28, rr * 0.46, 0, 6.283); c2.fill();
        }
      } else if (t === T.HILL) {
        const px = x0 + TP * (0.24 + th(x, y, 6) * 0.52), py = y0 + TP * (0.28 + th(x, y, 7) * 0.44);
        c2.fillStyle = 'rgba(52,58,38,0.34)';
        c2.beginPath(); c2.ellipse(px, py, TP * 0.085, TP * 0.052, 0, 0, 6.283); c2.fill();
        c2.fillStyle = 'rgba(226,224,176,0.24)';
        c2.beginPath(); c2.ellipse(px - TP * 0.03, py - TP * 0.03, TP * 0.05, TP * 0.032, 0, 0, 6.283); c2.fill();
        if (th(x, y, 8) > 0.45) {
          c2.strokeStyle = 'rgba(48,56,32,0.36)'; c2.lineWidth = Math.max(0.7, TP * 0.035);
          const gx = x0 + TP * (0.2 + th(x, y, 9) * 0.55), gy = y0 + TP * (0.55 + th(x, y, 12) * 0.2);
          c2.beginPath();
          c2.moveTo(gx, gy); c2.lineTo(gx - TP * 0.07, gy - TP * 0.14);
          c2.moveTo(gx, gy); c2.lineTo(gx + TP * 0.03, gy - TP * 0.17);
          c2.moveTo(gx, gy); c2.lineTo(gx + TP * 0.10, gy - TP * 0.12);
          c2.stroke();
        }
      } else if (t === T.SAND) {
        c2.strokeStyle = 'rgba(255,246,214,0.32)'; c2.lineWidth = Math.max(0.7, TP * 0.04);
        const yy = y0 + TP * (0.34 + th(x, y, 13) * 0.3);
        c2.beginPath(); c2.moveTo(x0 + TP * 0.22, yy); c2.quadraticCurveTo(x0 + TP * 0.5, yy - TP * 0.10, x0 + TP * 0.78, yy); c2.stroke();
        if (th(x, y, 14) > 0.5) {
          c2.fillStyle = 'rgba(150,120,72,0.30)';
          c2.fillRect(x0 + TP * (0.56 + th(x, y, 15) * 0.18), y0 + TP * (0.6 + th(x, y, 16) * 0.14), Math.max(1, TP * 0.06), Math.max(0.8, TP * 0.032));
        }
      } else if (t === T.DIRT) {
        const px = x0 + TP * (0.26 + th(x, y, 18) * 0.48), py = y0 + TP * (0.3 + th(x, y, 19) * 0.42);
        c2.fillStyle = 'rgba(58,44,28,0.34)';
        c2.beginPath(); c2.arc(px, py, Math.max(0.65, TP * 0.045), 0, 6.283); c2.fill();
        c2.fillStyle = 'rgba(214,190,148,0.30)';
        c2.beginPath(); c2.arc(px + TP * 0.12, py + TP * 0.10, Math.max(0.5, TP * 0.032), 0, 6.283); c2.fill();
      }
    }
  }
}

export function buildTerrainCanvas(g) {
  const W = g.w, H = g.h, TW = W * TS, TH = H * TS;
  const scale = Math.min(0.75, 2400 / Math.max(TW, TH));
  const cw = Math.max(1, Math.round(TW * scale)), ch = Math.max(1, Math.round(TH * scale));
  const cv = document.createElement('canvas');
  cv.width = cw; cv.height = ch;
  const c2 = cv.getContext('2d');
  const img = c2.createImageData(cw, ch);
  const out = img.data;

  // Padded grid: one tile of open water around the map so coasts fade out at the edge.
  const P = W + 2, PH = H + 2;
  const grid = new Uint8Array(P * PH).fill(WATER);
  for (let y = 0; y < H; y++) {
    const row = (y + 1) * P + 1, src = y * W;
    for (let x = 0; x < W; x++) grid[row + x] = g.terrain[src + x];
  }
  // Colour and height per terrain (local palette, TERRAIN from config as fallback).
  const CR = new Float32Array(8), CG = new Float32Array(8), CB = new Float32Array(8), CH = new Float32Array(8);
  for (let t = 0; t < 8; t++) {
    const pal = PALETTE[t];
    if (pal) { CR[t] = pal[0]; CG[t] = pal[1]; CB[t] = pal[2]; }
    else {
      const hx = (TERRAIN[t] && TERRAIN[t].colors[0]) || '#567f38';
      CR[t] = parseInt(hx.slice(1, 3), 16); CG[t] = parseInt(hx.slice(3, 5), 16); CB[t] = parseInt(hx.slice(5, 7), 16);
    }
    CH[t] = HEIGHT[t] || 0;
  }
  const seed = (((g.seed >>> 0) ^ 0x51ed2701) | 0);
  const { n, h: raw } = makeNoise(seed);

  // Per-tile identity from a hash of the tile coordinates: luminance tone and warm/cool hue shift.
  const toneArr = new Float32Array(P * PH), hueArr = new Float32Array(P * PH);
  const tileHash = (ix, iy, salt) => {
    let v = (Math.imul(ix + 11, 374761393) + Math.imul(iy + 29, 668265263) + seed + salt) | 0;
    v = Math.imul(v ^ (v >>> 13), 1274126177); v ^= v >>> 16;
    return (v >>> 0) / 4294967296;
  };
  for (let y = 0; y < PH; y++) for (let x = 0; x < P; x++) {
    const i = y * P + x;
    if (grid[i] === WATER) continue;
    toneArr[i] = (tileHash(x, y, 101) - 0.5) * 2;
    hueArr[i] = (tileHash(x, y, 211) - 0.5) * 2;
  }

  // Europe — Nations: country tint, ink borders and labels (only when the map type is the country map).
  const nations = g.mapType === 'europe_nations';
  const players = nations ? (g.players || []) : [];
  const natColors = nations ? EUROPE_COUNTRIES.map((c, i) => {
    const col = players[i] && players[i].color;
    if (!col || !col.main) return null;
    const hx = col.main;
    return [parseInt(hx.slice(1, 3), 16), parseInt(hx.slice(3, 5), 16), parseInt(hx.slice(5, 7), 16), col.light || hx];
  }) : null;
  const creg = nations ? new Uint8Array(cw * ch) : null;
  const cstat = nations ? EUROPE_COUNTRIES.map(() => ({ x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9, n: 0 })) : null;
  const B = EUROPE_BOUNDS;
  const lonArr = nations ? new Float32Array(cw) : null, latArr = nations ? new Float32Array(ch) : null;
  if (nations) {
    for (let px = 0; px < cw; px++) lonArr[px] = B.lonMin + ((px + 0.5) / cw) * (B.lonMax - B.lonMin);
    for (let py = 0; py < ch; py++) latArr[py] = B.latMax - ((py + 0.5) / ch) * (B.latMax - B.latMin);
  }
  // Height bumps used for relief shading (two octaves of value noise).
  const bump = (x, y) => n(x * 0.027, y * 0.027) * 0.62 + n(x * 0.072 + 17.3, y * 0.072 + 5.9) * 0.38;

  const inv = 1 / scale;
  const S = TS;
  const edgeLine = 0.55;   // canvas pixels: half-width of the soft tile edge line
  const edgeBevel = 1.10;  // canvas pixels: outer edge of the subtle bevel highlight
  // Distance (in canvas pixels) from each pixel column/row to the nearest tile edge, precomputed once.
  const exArr = new Float32Array(cw), eyArr = new Float32Array(ch);
  const exSide = new Uint8Array(cw), eySide = new Uint8Array(ch);
  for (let px = 0; px < cw; px++) { const v = ((px + 0.5) * inv) / S; const lx = v - Math.floor(v); exArr[px] = (lx < 0.5 ? lx : 1 - lx) * S * scale; exSide[px] = lx < 0.5 ? 1 : 0; }
  for (let py = 0; py < ch; py++) { const v = ((py + 0.5) * inv) / S; const ly = v - Math.floor(v); eyArr[py] = (ly < 0.5 ? ly : 1 - ly) * S * scale; eySide[py] = ly < 0.5 ? 1 : 0; }
  let k = 0;
  for (let py = 0; py < ch; py++) {
    const wy = (py + 0.5) * inv;
    const gy = wy / S + 1;
    const v = gy - 0.5;
    const iy = Math.floor(v), ay = v - iy;
    const rowA = iy * P, rowB = rowA + P;
    for (let px = 0; px < cw; px++, k += 4) {
      const wx = (px + 0.5) * inv;
      const gx = wx / S + 1;
      const u = gx - 0.5;
      const ix = Math.floor(u), ax = u - ix;

      // --- tile corners (unwarped) for the land/water field ---
      const w00 = (1 - ax) * (1 - ay), w10 = ax * (1 - ay), w01 = (1 - ax) * ay, w11 = ax * ay;
      const t00 = grid[rowA + ix], t10 = grid[rowA + ix + 1], t01 = grid[rowB + ix], t11 = grid[rowB + ix + 1];
      const land = (t00 !== WATER ? w00 : 0) + (t10 !== WATER ? w10 : 0) + (t01 !== WATER ? w01 : 0) + (t11 !== WATER ? w11 : 0);

      // --- low-frequency warp: moves coastlines and biome borders away from the tile grid ---
      const wobX = (n(wx * 0.0135, wy * 0.0135) - 0.5) * 0.72 + (n(wx * 0.052, wy * 0.052) - 0.5) * 0.18;
      const wobY = (n(wx * 0.0135 + 31.7, wy * 0.0135 + 17.3) - 0.5) * 0.72 + (n(wx * 0.052 + 9.1, wy * 0.052 + 51.2) - 0.5) * 0.18;
      const Lw = land + wobX * 0.45 + wobY * 0.25;

      const mot = n(wx * 0.047, wy * 0.047);
      const fine = raw(px + 11, py + 7);

      // =================== water ===================
      if (Lw < 0.5) {
        if (nations) creg[py * cw + px] = 255;
        const dep = 0.5 - Lw;
        let t = dep / 0.42; if (t > 1) t = 1;
        let wr, wg, wb;
        if (t < 0.20) { const f = t / 0.20; wr = 128 + (66 - 128) * f; wg = 214 + (178 - 214) * f; wb = 200 + (188 - 200) * f; }
        else if (t < 0.48) { const f = (t - 0.20) / 0.28; wr = 66 + (34 - 66) * f; wg = 178 + (122 - 178) * f; wb = 188 + (164 - 188) * f; }
        else { const f = Math.min(1, (t - 0.48) / 0.52); wr = 34 + (16 - 34) * f; wg = 122 + (68 - 122) * f; wb = 164 + (114 - 164) * f; }
        const vv = 1 + wobX * 0.11 + (mot - 0.5) * 0.15 + (fine - 0.5) * 0.05;
        let r = wr * vv, gg = wg * vv, b = wb * vv;
        // ripple streaks: wavy lighter bands that fade in deep water
        const wav = Math.sin(wy * 0.185 + wx * 0.052 + mot * 7.2 + wobY * 3.0);
        if (wav > 0.78) {
          const s = ((wav - 0.78) / 0.22) * (1 - t * 0.6);
          r += 18 * s; gg += 23 * s; b += 20 * s;
        }
        // baked glints on deeper water
        if (fine > 0.985 && dep > 0.03) { r += 20; gg += 22; b += 20; }
        // foam line hugging the waterline
        if (dep < 0.032) {
          const f1 = 1 - dep / 0.032;
          const brk = 0.32 + 0.68 * n(wx * 0.15 + 5.2, wy * 0.15 + 8.4);
          const a = f1 * f1 * brk * 0.95;
          r += (246 - r) * a; gg += (250 - gg) * a; b += (244 - b) * a;
        } else if (dep < 0.080) {
          // soft breaker band just off the shore, broken up by noise
          const f2 = 1 - Math.abs(dep - 0.055) / 0.025;
          if (f2 > 0) {
            const brk = 0.20 + 0.80 * n(wx * 0.17 + 3.7, wy * 0.17 + 9.1);
            const a = f2 * f2 * brk * 0.26;
            r += (236 - r) * a; gg += (247 - gg) * a; b += (242 - b) * a;
          }
        }
        out[k] = r > 255 ? 255 : r; out[k + 1] = gg > 255 ? 255 : gg; out[k + 2] = b > 255 ? 255 : b; out[k + 3] = 255;
        continue;
      }

      // =================== land ===================
      const bh = (t00 !== WATER ? w00 * CH[t00] : 0) + (t10 !== WATER ? w10 * CH[t10] : 0)
        + (t01 !== WATER ? w01 * CH[t01] : 0) + (t11 !== WATER ? w11 * CH[t11] : 0);

      // Biome colour: bilinear blend of the nearest land tiles at the warped position, plus tile identity.
      let fx = gx + wobX * 1.2, fy = gy + wobY * 1.2;
      if (fx < 1) fx = 1; else if (fx > W + 1) fx = W + 1;
      if (fy < 1) fy = 1; else if (fy > H + 1) fy = H + 1;
      const ux = fx - 0.5, uy = fy - 0.5;
      const jx = Math.floor(ux), jy = Math.floor(uy);
      const bx = ux - jx, by = uy - jy;
      const r0 = jy * P + jx, r1 = r0 + P;
      let aw = 0, ar = 0, ag = 0, ab = 0, av = 0, ah = 0, wt, tt;
      wt = (1 - bx) * (1 - by); tt = grid[r0];
      if (tt !== WATER) { aw += wt; ar += wt * CR[tt]; ag += wt * CG[tt]; ab += wt * CB[tt]; av += wt * toneArr[r0]; ah += wt * hueArr[r0]; }
      wt = bx * (1 - by); tt = grid[r0 + 1];
      if (tt !== WATER) { aw += wt; ar += wt * CR[tt]; ag += wt * CG[tt]; ab += wt * CB[tt]; av += wt * toneArr[r0 + 1]; ah += wt * hueArr[r0 + 1]; }
      wt = (1 - bx) * by; tt = grid[r1];
      if (tt !== WATER) { aw += wt; ar += wt * CR[tt]; ag += wt * CG[tt]; ab += wt * CB[tt]; av += wt * toneArr[r1]; ah += wt * hueArr[r1]; }
      wt = bx * by; tt = grid[r1 + 1];
      if (tt !== WATER) { aw += wt; ar += wt * CR[tt]; ag += wt * CG[tt]; ab += wt * CB[tt]; av += wt * toneArr[r1 + 1]; ah += wt * hueArr[r1 + 1]; }
      if (aw < 0.0001) {
        tt = t00 !== WATER ? t00 : t10 !== WATER ? t10 : t01 !== WATER ? t01 : t11 !== WATER ? t11 : T.GRASS;
        aw = 1; ar = CR[tt]; ag = CG[tt]; ab = CB[tt]; av = 0; ah = 0;
      }
      let r = ar / aw, gg = ag / aw, b = ab / aw;
      const tone = av / aw, hueS = ah / aw;

      // Relief lighting, snowy peaks and sunlit hill tops.
      let shade = 1, snow = 0;
      if (bh > 0.20) {
        const e1 = 3.2;
        const b0 = bump(wx, wy);
        const gx1 = bump(wx + e1, wy) - bump(wx - e1, wy);
        const gy1 = bump(wx, wy + e1) - bump(wx, wy - e1);
        const isMtn = bh > 0.72;
        const strength = (isMtn ? 5.2 : 3.1) * (0.42 + bh * 0.78);
        shade = 1 + (gx1 * 0.85 + gy1 * 0.65) * strength;
        if (shade < 0.58) shade = 0.58; else if (shade > 1.52) shade = 1.52;
        if (isMtn) {
          const hgt = bh + (b0 - 0.5) * 0.40 + (n(wx * 0.026 + 7.7, wy * 0.026 + 3.3) - 0.5) * 0.34;
          const ridgeN = n(wx * 0.085 + 1.7, wy * 0.085 + 4.3);
          let s0 = (hgt - 0.82) / 0.13 + (ridgeN - 0.5) * 0.6;
          if (s0 > 0) snow = s0 > 1 ? 1 : s0;
        } else if (b0 > 0.56) {
          shade += (b0 - 0.56) * 0.45;
          if (shade > 1.5) shade = 1.5;
        }
      }

      // Colour variation: broad patches, mottling, per-pixel grain and the tile mosaic identity.
      const vv = 1 + wobX * 0.26 + (mot - 0.5) * 0.20 + (fine - 0.5) * 0.075;
      r *= vv; gg *= vv; b *= vv;
      r *= 1 + tone * 0.065 + hueS * 0.030;
      gg *= 1 + tone * 0.060 - hueS * 0.010;
      b *= 1 + tone * 0.052 - hueS * 0.034;
      const patch = n(wx * 0.021 + 13.1, wy * 0.021 + 4.7);
      if (patch > 0.58) { const s = (patch - 0.58) * 1.15; r += 22 * s; gg += 18 * s; b += 5 * s; }
      else if (patch < 0.40) { const s = (0.40 - patch) * 1.15; r -= 13 * s; gg -= 9 * s; b -= 6 * s; }
      r *= shade; gg *= shade; b *= shade;

      // Snow caps: bright on the lit ridge, blue-white in the shadow side.
      if (snow > 0) {
        const s = snow * 0.90;
        const lit = (shade - 0.72) / 0.6; const l = lit < 0 ? 0 : lit > 1 ? 1 : lit;
        const sr = 202 + 38 * l, sg = 212 + 28 * l, sb = 230 + 12 * l;
        r += (sr - r) * s; gg += (sg - gg) * s; b += (sb - b) * s;
      }

      // Beach band: dry sand above, darker wet sand at the waterline.
      if (Lw < 0.665) {
        const bAmt = (0.665 - Lw) / 0.165;
        const bs = bAmt > 1 ? 1 : bAmt;
        const sm = bs * bs * (3 - 2 * bs);
        let wet = (0.548 - Lw) / 0.048; if (wet < 0) wet = 0; else if (wet > 1) wet = 1;
        const dr = 226 + (178 - 226) * wet, dg = 202 + (154 - 202) * wet, db = 148 + (110 - 148) * wet;
        const a = sm * (bh > 0.7 ? 0.22 : 0.92);
        r += (dr - r) * a; gg += (dg - gg) * a; b += (db - b) * a;
      }

      // Subtle tile mosaic: soft dark line at tile edges and a light/dark bevel (sun from the upper left)
      // so each tile reads as a patch of cultivated landscape instead of one flat wash.
      const exd = exArr[px], eyd = eyArr[py];
      const e = exd < eyd ? exd : eyd;
      if (e < edgeBevel) {
        if (e < edgeLine) {
          const kk = 1 - 0.060 * (1 - e / edgeLine);
          r *= kk; gg *= kk; b *= kk;
        } else {
          const f = (edgeBevel - e) / (edgeBevel - edgeLine);
          const d = ((exd < eyd ? exSide[px] : eySide[py]) ? 0.024 : -0.022) * f;
          r += 255 * d; gg += 255 * d; b += 255 * d;
        }
      }

      if (nations) {
        const ci = europeCountryAt(lonArr[px], latArr[py]);
        const bi = py * cw + px;
        if (ci >= 0) {
          creg[bi] = ci;
          const st = cstat[ci];
          if (px < st.x0) st.x0 = px; if (px > st.x1) st.x1 = px;
          if (py < st.y0) st.y0 = py; if (py > st.y1) st.y1 = py;
          st.n++;
          const nc = natColors[ci];
          if (nc) { const a = 0.20; r += (nc[0] - r) * a; gg += (nc[1] - gg) * a; b += (nc[2] - b) * a; }
          else { const a = 0.13; r += (128 - r) * a; gg += (110 - gg) * a; b += (80 - b) * a; }
        } else {
          creg[bi] = 250;
          const a = 0.10; r += (130 - r) * a; gg += (110 - gg) * a; b += (82 - b) * a;
        }
      }

      out[k] = r < 0 ? 0 : r > 255 ? 255 : r;
      out[k + 1] = gg < 0 ? 0 : gg > 255 ? 255 : gg;
      out[k + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
      out[k + 3] = 255;
    }
  }
  if (nations) nationInk(out, cw, ch, creg);
  c2.putImageData(img, 0, 0);
  paintTileDetails(c2, g, TS * scale, seed);
  if (nations) paintNationOverlay(c2, cw, ch, cstat, natColors);
  return cv;
}

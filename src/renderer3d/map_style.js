// Shared map readability styles used by both the 2D political map (ui_map2d.js) and the unified
// WebGL2 world renderer (renderer3d/*). Keeping border, route, label and terrain tokens in one
// module guarantees that the 2D and 3D views stay in style parity: the same hierarchy, the same
// route colours and the same label rules apply in both views.
// Pure data and pure functions only: no DOM, no WebGL, no dependencies.

import { effectiveMapOwner } from '../grandstrategy/state.js';

// ------------------------------------------------------------------ terrain palettes
// Terrain colours are also used in the terrain map mode and in the 3D terrain mesh.
// The standard palette keeps natural tones; the colour-blind palette follows the Okabe-Ito
// design rules with distinct lightness. Both are checked against simulated protanopia,
// deuteranopia and tritanopia in tools/maptest.mjs (minimum CIELAB Delta-E >= 12).
export const TERRAIN_COLORS = {
  plains: '#d4c36a', coast: '#5fb3c9', hills: '#c07a3a', forest: '#2f5e3a',
  mountains: '#9a9ca3', marsh: '#7b6fa8', highland: '#e8dcc0',
};

export const TERRAIN_COLORS_COLORBLIND = {
  plains: '#E69F00', coast: '#56B4E9', hills: '#D55E00', forest: '#006B54',
  mountains: '#B8B8B8', marsh: '#CC79A7', highland: '#F0E442',
};

export function terrainColors(colorblind = false) {
  return colorblind ? TERRAIN_COLORS_COLORBLIND : TERRAIN_COLORS;
}

// ------------------------------------------------------------------ border hierarchy
// Hierarchy levels: province (quiet) < realm (dark ink with a faint brass halo) <
// selected realm (bright gold with dark underlay) < selected province (brightest glow).
// rgba arrays are used directly by the WebGL line builder; css strings by the 2D canvas.
export const MAP_BORDER_STYLE = {
  province: {
    level: 1, width2d: 0.9, rgba: [0.075, 0.055, 0.035, 0.34], css: 'rgba(42,32,20,0.36)',
    dash: null, thickness3d: 1,
  },
  coast: {
    level: 2, width2d: 1.8, rgba: [0.055, 0.095, 0.12, 0.68], css: 'rgba(16,26,32,0.82)',
    dash: null, thickness3d: 1,
  },
  realm: {
    level: 3, width2d: 2.1, rgba: [0.085, 0.058, 0.032, 0.97], css: 'rgba(24,16,9,0.95)',
    haloRgba: [0.93, 0.81, 0.55, 0.34], haloCss: 'rgba(237,207,140,0.42)', haloWidth2d: 4.4,
    thickness3d: 3, dash: null,
  },
  selectedRealm: {
    level: 4, width2d: 2.6, rgba: [1.0, 0.84, 0.42, 0.98], css: 'rgba(255,224,130,0.96)',
    haloRgba: [0.10, 0.075, 0.04, 0.78], haloCss: 'rgba(28,20,10,0.82)', haloWidth2d: 4.8,
    thickness3d: 3, dash: null,
  },
  selectedProvince: {
    level: 5, width2d: 3.0, rgba: [1.0, 0.90, 0.50, 1.0], css: '#ffe17d',
    haloRgba: [0.10, 0.075, 0.04, 0.72], haloCss: 'rgba(20,14,8,0.80)', glowCss: 'rgba(255,207,85,0.88)', glowBlur: 8,
    thickness3d: 1, dash: null,
  },
};

// Border draw order: coast first, then province, realm, selected realm, selected province.
export const BORDER_DRAW_ORDER = ['coast', 'province', 'realm', 'selectedRealm'];

// ------------------------------------------------------------------ routes
// Army movement is a solid, bright line with an arrow head (azure for friendly armies,
// coral for foreign armies); trade routes are soft dotted/dashed cream lines.
// Both stay clearly distinct from the dark ink / gold borders and from each other:
// solid vs dashed, cyan/coral vs pale gold, bright opaque vs quiet translucent.
export const MAP_ROUTE_STYLE = {
  trade: {
    rgba: [0.97, 0.89, 0.65, 0.66], css: 'rgba(245,224,164,0.78)', width2d: 1.5,
    dash2d: [1.5, 5], steps: 28, dottedEvery: 3, arc: 0.010, lift: 0.007,
  },
  army: {
    rgba: [0.34, 0.86, 1.0, 0.96], css: 'rgba(87,219,255,0.96)', width2d: 2.2,
    outlineCss: 'rgba(6,18,28,0.72)', outlineWidth2d: 4.2, dash2d: null,
    steps: 18, arc: 0.016, lift: 0.03,
  },
  armyForeign: {
    rgba: [1.0, 0.48, 0.32, 0.90], css: 'rgba(255,125,82,0.92)', width2d: 2.2,
    outlineCss: 'rgba(30,10,6,0.68)', outlineWidth2d: 4.2, dash2d: null,
    steps: 18, arc: 0.016, lift: 0.03,
  },
};

export const ROUTE_LEGEND_LABELS = {
  trade: 'Trade route', army: 'Army movement', armyForeign: 'Foreign army movement',
  realm: 'Realm border', province: 'Province border', selectedRealm: 'Selected realm', selectedProvince: 'Selected province',
};

// ------------------------------------------------------------------ labels
// One collision/truncation rule for both views. Country labels are placed first and may
// move further to avoid overlapping each other; province labels are dropped if they cannot
// be placed without overlap. Text is truncated with an ellipsis only when it exceeds the
// width budget, so long EN/DE/PL names stay readable inside their plate instead of spilling.
export const MAP_LABEL_STYLE = {
  country: { maxWidth: 210, padX: 6, height: 20, fontSize2d: 13, fontSize3d: 15, fontSize3dTilted: 13, priority: 90, selectedPriority: 112 },
  province: { maxWidth: 150, padX: 4, height: 16, fontSize2d: 11, fontSize3d: 11.5, selectedFontSize3d: 12.5, priority: 30, hoverPriority: 118, selectedPriority: 122 },
  army: { padX: 5, height: 14, fontSize3d: 11, priority: 55 },
  halo: { color: 'rgba(10,8,6,0.88)', width2d: 2.6, width3d: 2.4 },
  plate: { css: 'rgba(10,14,22,0.74)', selectedCss: 'rgba(34,26,14,0.94)' },
  gap: 2,
  offsets: [
    [0, 0], [0, -24], [0, 24], [-36, 0], [36, 0], [-70, 0], [70, 0], [0, -48], [0, 48],
    [-36, -24], [36, -24], [-36, 24], [36, 24], [-104, 0], [104, 0], [0, -72], [0, 72],
    [-70, -24], [70, -24], [-70, 24], [70, 24], [-138, 0], [138, 0], [-36, -48], [36, -48],
    [-36, 48], [36, 48], [-104, -24], [104, -24], [-104, 24], [104, 24], [0, -96], [0, 96],
    [-70, -48], [70, -48], [-70, 48], [70, 48], [-138, -24], [138, -24], [-138, 24], [138, 24],
  ],
};

// ------------------------------------------------------------------ pure helpers

// Truncate text to maxWidth using the supplied measure function. Returns the full text too
// so tooltips/tests can keep the complete name. Never returns an empty string for non-empty text.
export function truncateLabel(text, maxWidth, measure, ellipsis = '…') {
  const full = String(text ?? '');
  const m = typeof measure === 'function' ? measure : (s) => String(s).length * 7;
  const width = m(full);
  if (!(maxWidth > 0) || width <= maxWidth) return { text: full, fullText: full, truncated: false, width };
  let lo = 1, hi = full.length;
  let best = ellipsis, bestW = m(ellipsis);
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cand = full.slice(0, mid).trimEnd() + ellipsis;
    const w = m(cand);
    if (w <= maxWidth) { best = cand; bestW = w; lo = mid + 1; } else hi = mid - 1;
  }
  return { text: best, fullText: full, truncated: true, width: bestW };
}

export function rectsOverlap(a, b, gap = 0) {
  if (!a || !b) return false;
  return !(a.x1 + gap < b.x0 || a.x0 - gap > b.x1 || a.y1 + gap < b.y0 || a.y0 - gap > b.y1);
}

// Place label candidates without overlap. Candidates: { id, text, x, y, kind, priority,
// maxWidth, padX, height, color, offsets? }. `measure(str)` returns the rendered text width.
// Returns placed labels with final x/y (centre), text, fullText, truncated, tw, th and rect.
// Higher priority labels are placed first; optional offsets from MAP_LABEL_STYLE are tried in
// order. Labels that cannot be placed without overlap are skipped (never stacked illegibly).
export function layoutLabels(candidates, bounds, measure, options = {}) {
  const x0 = Number.isFinite(bounds.x0) ? bounds.x0 : 0;
  const y0 = Number.isFinite(bounds.y0) ? bounds.y0 : 0;
  const x1 = Number.isFinite(bounds.x1) ? bounds.x1 : (bounds.width || 0);
  const y1 = Number.isFinite(bounds.y1) ? bounds.y1 : (bounds.height || 0);
  const gap = options.gap ?? MAP_LABEL_STYLE.gap;
  const defaultOffsets = options.offsets || MAP_LABEL_STYLE.offsets;
  const margin = options.margin ?? 2;
  const sorted = (candidates || []).slice().sort((a, b) => (b.priority || 0) - (a.priority || 0) || a.y - b.y || a.x - b.x);
  const placed = [];
  for (const cand of sorted) {
    const maxWidth = cand.maxWidth > 0 ? cand.maxWidth : Math.max(40, (x1 - x0) * 0.3);
    const fit = truncateLabel(cand.text, maxWidth, cand.measure || measure);
    const padX = cand.padX ?? 4;
    const tw = fit.width + padX * 2;
    const th = cand.height ?? 16;
    if (tw > (x1 - x0) - margin * 2) continue;
    const offsets = cand.offsets || defaultOffsets;
    let found = null;
    for (const [dx, dy] of offsets) {
      const cx = Math.max(x0 + margin + tw / 2, Math.min(x1 - margin - tw / 2, cand.x + dx));
      const cy = Math.max(y0 + margin + th / 2, Math.min(y1 - margin - th / 2, cand.y + dy));
      const rect = { x0: cx - tw / 2, y0: cy - th / 2, x1: cx + tw / 2, y1: cy + th / 2 };
      if (placed.some((p) => rectsOverlap(rect, p.rect, gap))) continue;
      found = { rect, cx, cy };
      break;
    }
    if (!found) continue;
    placed.push({
      ...cand, x: found.cx, y: found.cy, text: fit.text, fullText: fit.fullText, truncated: fit.truncated,
      tw, th, rect: found.rect, textWidth: fit.width,
    });
  }
  return placed;
}

// Compute border segments from the shared 160x100 world raster. Coordinates are normalised
// (0..1) map positions at cell corners, so the 2D canvas and the 3D world mesh project the
// very same edges. Roles: coast, province, realm, selectedRealm. The selected province is
// drawn from its real polygon rings by both views (buildProvinceHighlight / selected outline).
export function computeBorderSegments(state, opts = {}) {
  const roles = { coast: [], province: [], realm: [], selectedRealm: [] };
  if (!state || opts.showBorders === false) return roles;
  const selectedCountry = opts.selectedCountry || null;
  const w = state.world.w, h = state.world.h;
  const ownerCache = new Map();
  const view = (prov) => {
    if (!prov) return null;
    if (!ownerCache.has(prov.id)) ownerCache.set(prov.id, effectiveMapOwner(state, prov));
    return ownerCache.get(prov.id);
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = state.world.cellProv[y * w + x];
      if (a < 0) continue;
      const pa = state.provinces[state.world.provinces[a].id];
      const va = view(pa);
      const check = (nx, ny, x1n, y1n, x2n, y2n) => {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) return;
        const b = state.world.cellProv[ny * w + nx];
        if (b === a) return;
        if (b < 0) { roles.coast.push([x1n, y1n, x2n, y2n]); return; }
        const pb = state.provinces[state.world.provinces[b].id];
        const vb = view(pb);
        const realmDiff = va && vb && (va.owner !== vb.owner || va.controller !== vb.controller);
        const selectedEdge = selectedCountry && va && vb && (
          (va.owner === selectedCountry) !== (vb.owner === selectedCountry) ||
          (va.controller === selectedCountry) !== (vb.controller === selectedCountry)
        );
        const role = selectedEdge ? 'selectedRealm' : realmDiff ? 'realm' : 'province';
        roles[role].push([x1n, y1n, x2n, y2n]);
      };
      const xa = x / w, xb = (x + 1) / w, ya = y / h, yb = (y + 1) / h;
      check(x + 1, y, xb, ya, xb, yb);
      check(x, y + 1, xa, yb, xb, yb);
    }
  }
  return roles;
}

// Pure route feature extraction shared by 2D and 3D: trade routes connect the capitals of
// realms with a trade agreement; army routes follow the remaining move steps of each army.
export function buildRouteFeatures(state) {
  const byId = new Map();
  for (const g of state.world.provinces) byId.set(g.id, g);
  const centerOf = (cid) => {
    const c = state.countries[cid];
    const p = c ? state.provinces[c.capital] : null;
    const geo = p ? byId.get(p.id) : null;
    return geo ? { x: geo.centerNorm.x, y: geo.centerNorm.y } : null;
  };
  const trade = [];
  for (const ag of (state.trade?.agreements || [])) {
    const from = centerOf(ag.a), to = centerOf(ag.b);
    if (from && to) trade.push({ id: ag.id, a: ag.a, b: ag.b, resource: ag.resource || null, from, to });
  }
  const armies = [];
  for (const army of (state.armies || [])) {
    if (!army.order || army.order.type !== 'move') continue;
    const steps = (army.order.steps || []).slice(army.order.step || 0);
    if (!steps.length) continue;
    const start = byId.get(army.province);
    if (!start) continue;
    const points = [{ x: start.centerNorm.x, y: start.centerNorm.y }];
    for (const st of steps) {
      const geo = byId.get(st.to);
      if (geo) points.push({ x: geo.centerNorm.x, y: geo.centerNorm.y });
    }
    if (points.length < 2) continue;
    armies.push({ id: army.id, country: army.country, strength: army.strength, friendly: army.country === state.playerId, points });
  }
  return { trade, armies };
}

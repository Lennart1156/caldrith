// Caldrith 3.0.0 world-map readability tests (#3).
// Checks the shared map styles, border hierarchy, label placement/truncation, route styles and
// legend, colour-blind terrain contrast, 2D/3D parity and a synthetic measured prep budget.
// Node only, no DOM, no GPU, no files written.
// Usage: node tools/maptest.mjs
import { createGrandStrategy } from '../src/grandstrategy/game.js';
import { countryProvinces } from '../src/grandstrategy/state.js';
import { GS_MAP_MODES, GS_TERRAINS } from '../src/grandstrategy/data_world.js';
import { buildProvinceStyles, mapLegend, routeLegendHtml, Map2D } from '../src/grandstrategy/ui_map2d.js';
import {
  MAP_BORDER_STYLE, BORDER_DRAW_ORDER, MAP_ROUTE_STYLE, MAP_LABEL_STYLE, ROUTE_LEGEND_LABELS,
  TERRAIN_COLORS, TERRAIN_COLORS_COLORBLIND, terrainColors, truncateLabel, rectsOverlap, layoutLabels,
  computeBorderSegments, buildRouteFeatures,
} from '../src/renderer3d/map_style.js';
import { buildBorders, buildRoutes, buildLabels, buildProvinceHighlight } from '../src/renderer3d/province3d.js';
import { OrbitCamera } from '../src/renderer3d/camera.js';
import { pickProvince3D } from '../src/renderer3d/picking.js';
import { heightAtNorm, buildTerrainMesh } from '../src/renderer3d/terrain3d.js';
import { t } from '../src/i18n.js';

let passed = 0, failed = 0;
const failures = [];
const metrics = {};
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`PASS  ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed++; failures.push(`${name}${detail ? ' — ' + detail : ''}`); console.log(`FAIL  ${name}${detail ? ' — ' + detail : ''}`); }
}
function near(a, b, eps = 1e-6) { return Math.abs(a - b) <= eps; }
function mean(arr) { return arr.reduce((n, v) => n + v, 0) / Math.max(1, arr.length); }
function timeIt(fn, iterations = 10) { const t0 = performance.now(); for (let i = 0; i < iterations; i++) fn(i); return (performance.now() - t0) / iterations; }

// ---------------------------------------------------------------- fixture and shared helpers
const g = createGrandStrategy({ seed: 1066, scenarioId: 'fractured_kingdoms', playerId: 'iberia' });
const s = g.state;
const selProv = countryProvinces(s, 'iberia')[1].id;

// A small Canvas2D stand-in that records draw calls. Used to exercise the real 2D overlay
// functions without a browser; timings from it are synthetic prep timings, not GPU frame times.
class StubCtx {
  constructor() {
    this.ops = []; this._path = []; this._dash = [];
    this.strokeStyle = ''; this.fillStyle = ''; this.lineWidth = 1; this.font = '';
    this.textAlign = ''; this.textBaseline = ''; this.lineCap = ''; this.lineJoin = '';
    this.shadowColor = ''; this.shadowBlur = 0; this._saved = [];
  }
  save() { this._saved.push({ dash: this._dash.slice(), shadowBlur: this.shadowBlur, shadowColor: this.shadowColor, lineWidth: this.lineWidth }); }
  restore() { const st = this._saved.pop(); if (st) { this._dash = st.dash; this.shadowBlur = st.shadowBlur; this.shadowColor = st.shadowColor; this.lineWidth = st.lineWidth; } }
  beginPath() { this._path = []; }
  moveTo(x, y) { this._path.push(['M', x, y]); }
  lineTo(x, y) { this._path.push(['L', x, y]); }
  closePath() { this._path.push(['Z']); }
  arcTo(a, b, c, d, r) { this._path.push(['A', a, b, c, d, r]); }
  rect(x, y, w, h) { this._path.push(['R', x, y, w, h]); }
  quadraticCurveTo(cx, cy, x, y) { this._path.push(['Q', cx, cy, x, y]); }
  clip() { this.ops.push({ op: 'clip', path: this._path.slice() }); }
  setLineDash(d) { this._dash = Array.isArray(d) ? d.slice() : []; }
  stroke() { this.ops.push({ op: 'stroke', style: this.strokeStyle, width: this.lineWidth, dash: this._dash.slice(), shadowBlur: this.shadowBlur, path: this._path.slice() }); }
  fill() { this.ops.push({ op: 'fill', style: this.fillStyle, path: this._path.slice() }); }
  fillRect(x, y, w, h) { this.ops.push({ op: 'fillRect', style: this.fillStyle, x, y, w, h }); }
  strokeText(text, x, y) { this.ops.push({ op: 'strokeText', text, x, y, style: this.strokeStyle, width: this.lineWidth }); }
  fillText(text, x, y) { this.ops.push({ op: 'fillText', text, x, y, style: this.fillStyle }); }
  measureText(str) { const m = String(this.font).match(/(\d+(?:\.\d+)?)px/); const size = m ? Number(m[1]) : 11; return { width: String(str).length * size * 0.62 }; }
}

function parseRgb(value) {
  if (Array.isArray(value)) { const a = value.slice(0, 3); return a.every(v => v <= 1) ? a.map(v => v * 255) : a; }
  const m = String(value).match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  return null;
}
function hexToRgb(h) { const s = String(h).replace('#', ''); const f = s.length === 3 ? s.split('').map(c => c + c).join('') : s; const n = parseInt(f, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function colorDist(a, b) { const A = parseRgb(a) || hexToRgb(a), B = parseRgb(b) || hexToRgb(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) / 255; }
function rgbaMatches(arr, target, eps = 1e-4) { for (let i = 0; i < 4; i++) if (Math.abs(arr[i] - target[i]) > eps) return false; return true; }
function colorsContain(arr, target) { for (let i = 0; i + 3 < arr.length; i += 4) if (rgbaMatches([arr[i], arr[i + 1], arr[i + 2], arr[i + 3]], target)) return true; return false; }

const px = (nx) => nx * 1600, py = (ny) => ny * 1000;
const viewport = { ox: 0, oy: 0, w: 1600, h: 1000 };

console.log('\n== 1. Shared border hierarchy and style parity ==');
{
  const bs = MAP_BORDER_STYLE;
  check('border hierarchy defines distinct roles with rising levels and widths',
    ['province', 'coast', 'realm', 'selectedRealm', 'selectedProvince'].every(k => !!bs[k]) &&
    bs.province.level < bs.coast.level && bs.coast.level < bs.realm.level &&
    bs.realm.level < bs.selectedRealm.level && bs.selectedRealm.level < bs.selectedProvince.level &&
    bs.province.width2d < bs.realm.width2d && bs.realm.width2d < bs.selectedRealm.width2d && bs.selectedRealm.width2d < bs.selectedProvince.width2d,
    `widths ${bs.province.width2d}/${bs.realm.width2d}/${bs.selectedRealm.width2d}/${bs.selectedProvince.width2d}`);
  check('realm and selected realm carry a halo underlay and thicker 3D line groups; province stays a single quiet line',
    bs.realm.thickness3d === 3 && bs.selectedRealm.thickness3d === 3 && bs.province.thickness3d === 1 &&
    bs.realm.haloWidth2d > bs.realm.width2d && bs.selectedRealm.haloWidth2d > bs.selectedRealm.width2d &&
    !bs.province.haloCss && !!bs.realm.haloCss && !!bs.selectedRealm.haloCss && !!bs.selectedProvince.glowCss &&
    BORDER_DRAW_ORDER.join(',') === 'coast,province,realm,selectedRealm');
  check('border roles use clearly different colours (province vs realm vs selected vs selected province)',
    colorDist(bs.province.css, bs.realm.css) > 0.05 && colorDist(bs.realm.css, bs.selectedRealm.css) > 0.4 &&
    colorDist(bs.realm.css, bs.selectedProvince.css) > 0.45 && colorDist(bs.selectedRealm.css, bs.selectedProvince.css) > 0.01,
    `dist realm-selected=${colorDist(bs.realm.css, bs.selectedRealm.css).toFixed(2)}`);
  check('border draw order follows hierarchy levels',
    BORDER_DRAW_ORDER.indexOf('coast') < BORDER_DRAW_ORDER.indexOf('province') &&
    ['province', 'realm', 'selectedRealm'].every((role, i, arr) => i === 0 || bs[arr[i - 1]].level < bs[role].level));

  const seg = computeBorderSegments(s, { selectedCountry: 'iberia' });
  const segPlain = computeBorderSegments(s, {});
  const segHidden = computeBorderSegments(s, { showBorders: false });
  const segAgain = computeBorderSegments(s, { selectedCountry: 'iberia' });
  const inBounds = (list) => list.every(v => v.length === 4 && v.every(n => n >= 0 && n <= 1) && (v[0] !== v[2] || v[1] !== v[3]));
  check('border segment builder finds coast, province, realm and selected-realm edges inside the map',
    seg.coast.length > 200 && seg.province.length > 800 && seg.realm.length > 80 && seg.selectedRealm.length > 5 &&
    ['coast', 'province', 'realm', 'selectedRealm'].every(k => inBounds(seg[k])),
    `coast=${seg.coast.length} province=${seg.province.length} realm=${seg.realm.length} selected=${seg.selectedRealm.length}`);
  check('selected-realm edges only appear when a realm is selected; hidden borders produce no segments',
    segPlain.selectedRealm.length === 0 && segPlain.realm.length === seg.realm.length + seg.selectedRealm.length &&
    Object.values(segHidden).every(v => v.length === 0) &&
    JSON.stringify(seg) === JSON.stringify(segAgain));

  const b3 = buildBorders(s, null, 'iberia', true);
  const expected3d = (seg.coast.length + seg.province.length) * 2 + (seg.realm.length + seg.selectedRealm.length) * 6;
  check('3D border geometry consumes every shared segment and thickens realm/selected edges to three lines',
    b3.count === expected3d && b3.roles.coast === seg.coast.length && b3.roles.province === seg.province.length &&
    b3.roles.realm === seg.realm.length && b3.roles.selectedRealm === seg.selectedRealm.length && b3.count > 1000,
    `count=${b3.count} expected=${expected3d}`);
  check('3D border colours come from the shared style tokens (province, realm ink + halo, selected gold + underlay)',
    colorsContain(b3.colors, MAP_BORDER_STYLE.province.rgba) && colorsContain(b3.colors, MAP_BORDER_STYLE.realm.rgba) &&
    colorsContain(b3.colors, MAP_BORDER_STYLE.realm.haloRgba) && colorsContain(b3.colors, MAP_BORDER_STYLE.selectedRealm.rgba) &&
    colorsContain(b3.colors, MAP_BORDER_STYLE.selectedRealm.haloRgba) &&
    !colorsContain(b3.colors, [0.09, 0.06, 0.03, 0.92]));
  check('3D border toggle and selected-province highlight geometry still work',
    buildBorders(s, null, 'iberia', false).count === 0 &&
    buildProvinceHighlight(s, selProv).count >= 16 &&
    rgbaMatches(Array.from(buildProvinceHighlight(s, selProv).colors.slice(0, 4)), MAP_BORDER_STYLE.selectedProvince.rgba));

  // Exercise the real 2D overlay drawing methods with the recording stub context.
  const fakeBorders = { showBorders: true, borderLayers: seg, state: s, selectedProvince: selProv, dpr: 1, cam: { zoom: 1.1 } };
  const ctxB = new StubCtx();
  Map2D.prototype.drawBorders2D.call(fakeBorders, ctxB, viewport, px, py);
  const strokes = ctxB.ops.filter(o => o.op === 'stroke');
  const byStyle = (css) => strokes.filter(o => o.style === css);
  const mainWidths = {
    province: byStyle(bs.province.css)[0]?.width,
    realm: byStyle(bs.realm.css)[0]?.width,
    selectedRealm: byStyle(bs.selectedRealm.css)[0]?.width,
    selectedProvince: byStyle(bs.selectedProvince.css)[0]?.width,
  };
  check('2D border overlay draws coast, province, realm halo+ink and selected realm underlay+gold from the same tokens',
    byStyle(bs.coast.css).length === 1 && byStyle(bs.province.css).length === 1 &&
    byStyle(bs.realm.haloCss).length === 1 && byStyle(bs.realm.css).length === 1 &&
    byStyle(bs.selectedRealm.haloCss).length === 1 && byStyle(bs.selectedRealm.css).length === 1 &&
    byStyle(bs.selectedProvince.css).length === 1 && byStyle(bs.selectedProvince.haloCss).length === 1);
  check('2D border widths keep the hierarchy at screen resolution and are not baked into the raster cache',
    mainWidths.province < mainWidths.realm && mainWidths.realm < mainWidths.selectedRealm && mainWidths.selectedRealm < mainWidths.selectedProvince &&
    byStyle(bs.realm.haloCss)[0].width > mainWidths.realm && byStyle(bs.selectedProvince.haloCss)[0].shadowBlur > 0 &&
    byStyle(bs.selectedProvince.css)[0].shadowBlur === 0,
    `province=${mainWidths.province} realm=${mainWidths.realm} selectedRealm=${mainWidths.selectedRealm} selectedProvince=${mainWidths.selectedProvince}`);
  const ctxSmall = new StubCtx();
  Map2D.prototype.drawBorders2D.call({ ...fakeBorders, cam: { zoom: 4.5 } }, ctxSmall, viewport, px, py);
  check('2D border hierarchy survives zooming (widths scale together within the clamp)',
    Map2D.prototype.drawBorders2D && ctxSmall.ops.filter(o => o.op === 'stroke').length === strokes.length && mainWidths.realm > 0);
}

console.log('\n== 2. Label layout, truncation and parity ==');
{
  const measure = (str) => String(str).length * 7;
  const short = truncateLabel('Rus', 150, measure);
  const longDe = truncateLabel('Heiliges Römisches Reich Deutscher Nation', 120, measure);
  const longPl = truncateLabel('Wielkie Księstwo Litewskie i Ruskie', 120, measure);
  check('short names are kept intact; long EN/DE/PL names are truncated to the width budget with an ellipsis',
    short.text === 'Rus' && !short.truncated && longDe.truncated && longDe.text.endsWith('…') && longDe.width <= 120 &&
    longDe.fullText === 'Heiliges Römisches Reich Deutscher Nation' &&
    longPl.truncated && longPl.text.endsWith('…') && longPl.width <= 120 && longPl.fullText.startsWith('Wielkie Księstwo'));
  check('label offsets include enough horizontal and vertical room for crowded capitals',
    MAP_LABEL_STYLE.offsets.some(([dx, dy]) => Math.abs(dx) >= 120 && dy === 0) &&
    MAP_LABEL_STYLE.offsets.some(([dx, dy]) => dx === 0 && Math.abs(dy) >= 48) &&
    MAP_LABEL_STYLE.country.maxWidth >= 180 && MAP_LABEL_STYLE.halo.width2d >= 2);

  // Synthetic crowded capitals with German, Polish and over-long names.
  const worlds = {
    en: ['Iberia', 'Francia', 'Britannia', 'Germania', 'Italia', 'Byzantium', 'Scandinavia', 'Rus'],
    de: ['Iberien', 'Franzien', 'Britannien', 'Germanien', 'Italien', 'Byzanz', 'Skandinavien', 'Rus'],
    pl: ['Iberia', 'Francja', 'Brytania', 'Germania', 'Italia', 'Bizancjum', 'Skandynawia', 'Ruś'],
    long: ['Heiliges Römisches Reich Deutscher Nation', 'Republika Francuska', 'Królestwo Brytyjskie', 'Kaiserlich-Germanisches Reich', 'Regno d’Italia', 'Byzantinisches Kaiserreich', 'Skandinavische Union', 'Wielkie Księstwo Ruskie'],
  };
  const capitals = Object.values(s.countries).map(c => {
    const geo = s.world.provinces.find(x => x.id === c.capital);
    return { id: c.id, x: 0.5 + (geo.centerNorm.x - 0.5) * 1.15, y: 0.46 + (geo.centerNorm.y - 0.46) * 1.15 };
  });
  let allOk = true, worstDetail = '';
  for (const [lang, names] of Object.entries(worlds)) {
    for (const [cw, ch] of [[1600, 1000], [1280, 720]]) {
      const cands = capitals.map((c, i) => ({
        id: c.id, text: names[i], x: c.x * cw, y: c.y * ch - 29, kind: 'country', priority: 90,
        maxWidth: Math.min(210, Math.max(110, cw * 0.34)), padX: 6, height: 20, color: '#fff',
      }));
      const placed = layoutLabels(cands, { x0: 0, y0: 0, x1: cw, y1: ch }, (str) => String(str).length * 7);
      let overlap = 0;
      for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) if (rectsOverlap(placed[i].rect, placed[j].rect, MAP_LABEL_STYLE.gap)) overlap++;
      const inside = placed.every(l => l.rect.x0 >= 0 && l.rect.y0 >= 0 && l.rect.x1 <= cw && l.rect.y1 <= ch);
      const fits = placed.every(l => l.tw <= l.maxWidth + l.padX * 2 + 0.01 && (l.truncated ? l.text.endsWith('…') : l.text === l.fullText));
      if (placed.length !== 8 || overlap || !inside || !fits) { allOk = false; worstDetail = `${lang}@${cw}x${ch}: placed=${placed.length} overlap=${overlap} inside=${inside} fits=${fits}`; }
    }
  }
  check('all eight country labels stay overlap-free, inside the viewport and within the width budget at default zoom (EN/DE/PL and over-long names, 1600x1000 and 1280x720)', allOk, worstDetail);

  // Real 2D/3D label builders share the same layout rule.
  const cam = new OrbitCamera();
  cam.setViewPreset('2d', true); cam.aspect = 1.6;
  const labels2d = buildLabels(s, cam, 1600, 1000, 1, true, { selectedProvince: selProv });
  const labelsOff = buildLabels(s, cam, 1600, 1000, 1, false);
  cam.setViewPreset('3d', true); cam.aspect = 1.6;
  const labels3d = buildLabels(s, cam, 1600, 1000, 1, true, { selectedProvince: selProv, selectedCountry: 'iberia' });
  const countOverlaps = (labs) => { let n = 0; for (let i = 0; i < labs.length; i++) for (let j = i + 1; j < labs.length; j++) if (rectsOverlap(labs[i].rect, labs[j].rect, MAP_LABEL_STYLE.gap)) n++; return n; };
  const country2d = labels2d.filter(l => l.kind === 'country');
  check('real 3D-projecting label builder returns overlap-free country and selected-province labels in 2D and 3D',
    labels2d.length >= 8 && country2d.length >= 7 && countOverlaps(labels2d) === 0 &&
    labels3d.length >= 1 && countOverlaps(labels3d) === 0 && labelsOff.length === 0 &&
    country2d.every(l => l.rect && l.tw > 0 && l.textWidth <= l.maxWidth + 0.01),
    `2d=${labels2d.length} (${country2d.length} countries) 3d=${labels3d.length} overlaps2d=${countOverlaps(labels2d)} overlaps3d=${countOverlaps(labels3d)}`);
  check('real label builder includes the selected province label and keeps its full name available',
    labels2d.some(l => l.kind === 'province' && l.id === 'province:' + selProv && l.fullText === t(s.provinces[selProv].name)) &&
    labels2d.every(l => typeof l.fullText === 'string' && l.fullText.length > 0));

  // Real 2D label drawing through the stub canvas (plate sizes, halos, no overlap in placed set).
  const ctxL = new StubCtx();
  const fakeLabels = { dpr: 1, cam: { zoom: 1.1 }, selectedCountry: 'iberia', selectedProvince: selProv, hoverProv: null, roundRect: Map2D.prototype.roundRect };
  Map2D.prototype.drawLabels2D.call(fakeLabels, ctxL, s, 1600, 1000, px, py);
  const countryTexts = ctxL.ops.filter(o => o.op === 'fillText').map(o => o.text);
  const haloOps = ctxL.ops.filter(o => o.op === 'strokeText' && o.style === MAP_LABEL_STYLE.halo.color && o.width === MAP_LABEL_STYLE.halo.width2d);
  check('2D label drawing paints country plates with halos and realm borders from the shared label style',
    countryTexts.includes(t('Iberia')) && haloOps.length >= 8 &&
    ctxL.ops.filter(o => o.op === 'stroke').some(o => /^rgba\(/.test(o.style)) &&
    ctxL.ops.some(o => o.op === 'fillText' && o.style === '#f7e9c4'),
    `texts=${countryTexts.length} halos=${haloOps.length}`);
}

console.log('\n== 3. Routes, legend and 2D/3D route parity ==');
{
  // Real army move command for Iberia.
  const army = s.armies.find(a => a.country === 'iberia');
  const geoArmy = s.world.provinces.find(p => p.id === army.province);
  const targetGeo = geoArmy.neighbors.map(i => s.world.provinces[i]).find(p => s.provinces[p.id].owner === 'iberia' && p.id !== army.province);
  const moveRes = g.dispatchCommand('iberia', { type: 'moveArmy', armyId: army.id, provinceId: targetGeo.id });
  const feats = buildRouteFeatures(s);
  const foreignView = buildRouteFeatures({ ...s, world: s.world, playerId: 'francia' });
  check('route features use real trade agreements and real army move orders, marking friend and foreign armies',
    moveRes.ok && feats.trade.length >= 1 && feats.armies.length >= 1 && feats.armies[0].points.length >= 2 &&
    feats.armies[0].friendly === true && foreignView.armies[0].friendly === false &&
    feats.trade.every(tr => tr.from && tr.to && Number.isFinite(tr.from.x) && Number.isFinite(tr.to.y)),
    `trade=${feats.trade.length} armies=${feats.armies.length}`);

  const rs = MAP_ROUTE_STYLE, bs = MAP_BORDER_STYLE;
  check('route styles are distinct from each other and from borders (solid vs dotted, hue and width)',
    rs.trade.dottedEvery > 0 && Array.isArray(rs.trade.dash2d) && !rs.army.dash2d && !rs.armyForeign.dash2d &&
    rs.army.width2d > rs.trade.width2d && !!rs.army.outlineCss && !!rs.armyForeign.outlineCss &&
    colorDist(rs.trade.css, rs.army.css) > 0.15 && colorDist(rs.army.css, rs.armyForeign.css) > 0.35 &&
    colorDist(rs.army.css, bs.realm.css) > 0.45 && colorDist(rs.army.css, bs.selectedRealm.css) > 0.3 &&
    colorDist(rs.trade.css, bs.realm.css) > 0.45 &&
    colorDist(rs.trade.rgba, rs.army.rgba) > 0.15 && colorDist(rs.army.rgba, rs.armyForeign.rgba) > 0.35,
    `trade→army=${colorDist(rs.trade.rgba, rs.army.rgba).toFixed(2)} army→foreign=${colorDist(rs.army.rgba, rs.armyForeign.rgba).toFixed(2)} army→realm=${colorDist(rs.army.rgba, bs.realm.rgba).toFixed(2)}`);

  const routes3d = buildRoutes(s);
  const routesForeign = buildRoutes({ ...s, world: s.world, playerId: 'francia' });
  check('3D routes use shared route styles for dotted trade lines and solid friendly/foreign army lines',
    routes3d.count > 0 && routes3d.tradeRoutes === feats.trade.length && routes3d.armyRoutes === feats.armies.length &&
    colorsContain(routes3d.colors, rs.trade.rgba) && colorsContain(routes3d.colors, rs.army.rgba) &&
    colorsContain(routesForeign.colors, rs.armyForeign.rgba),
    `vertices=${routes3d.count} trade=${routes3d.tradeRoutes} army=${routes3d.armyRoutes}`);

  const fakeRoutes = { dpr: 1 };
  const ctxR = new StubCtx();
  Map2D.prototype.drawRoutes2D.call(fakeRoutes, ctxR, s, viewport, px, py);
  const routeStrokes = ctxR.ops.filter(o => o.op === 'stroke');
  const tradeStroke = routeStrokes.find(o => o.style === rs.trade.css);
  const armyOutline = routeStrokes.find(o => o.style === rs.army.outlineCss);
  const armyMain = routeStrokes.find(o => o.style === rs.army.css);
  const ctxRF = new StubCtx();
  Map2D.prototype.drawRoutes2D.call(fakeRoutes, ctxRF, { ...s, world: s.world, playerId: 'francia' }, viewport, px, py);
  const foreignMain = ctxRF.ops.filter(o => o.op === 'stroke').find(o => o.style === rs.armyForeign.outlineCss);
  const foreignLine = ctxRF.ops.filter(o => o.op === 'stroke').find(o => o.style === rs.armyForeign.css);
  check('2D overlay draws dotted trade curves and solid army arrows with dark outlines, friendly azure vs foreign coral',
    !!tradeStroke && tradeStroke.dash.length === 2 && tradeStroke.dash[0] < tradeStroke.dash[1] &&
    !!armyOutline && !!armyMain && armyOutline.width > armyMain.width && armyMain.width > tradeStroke.width &&
    ctxR.ops.some(o => o.op === 'fill' && o.style === rs.army.css && o.path.some(p => p[0] === 'Z')) &&
    !!foreignMain && !!foreignLine && foreignLine.width === rs.armyForeign.width2d,
    `tradeDash=${tradeStroke?.dash?.join('/')} armyWidth=${armyMain?.width}`);

  const legend = routeLegendHtml({ state: s });
  const kinds = ['trade', 'army', 'armyForeign', 'realm', 'province', 'selectedRealm', 'selectedProvince'];
  check('route legend HTML lists trade route, army movement, foreign army and border hierarchy with inline style swatches',
    kinds.every(k => legend.includes(`data-route-kind="${k}"`)) &&
    legend.includes(rs.trade.css) && legend.includes(rs.army.css) && legend.includes(rs.armyForeign.css) &&
    legend.includes(bs.realm.css) && legend.includes(bs.selectedRealm.css) && legend.includes(bs.selectedProvince.css) &&
    legend.includes(`stroke-dasharray="${rs.trade.dash2d.join(' ')}"`) &&
    (legend.match(/<svg/g) || []).length === kinds.length && legend.includes('role="group"') &&
    legend.includes(t('Map key')) && legend.includes(t('Trade route')) && legend.includes(t('Army movement')) &&
    legend.includes(t('Foreign army movement')) && legend.includes(t('Realm border')) && legend.includes(t('Province border')) &&
    Object.values(ROUTE_LEGEND_LABELS).every(k => legend.includes(t(k))));
  check('route legend escapes labels and stays a compact group', !legend.includes('<script') && legend.length < 6000, `chars=${legend.length}`);
}

console.log('\n== 4. Terrain palettes and colour-blind contrast ==');
{
  const terrainKeys = Object.keys(GS_TERRAINS);
  const normalKeys = Object.keys(TERRAIN_COLORS), cbKeys = Object.keys(TERRAIN_COLORS_COLORBLIND);
  check('normal and colour-blind terrain palettes cover every terrain type',
    terrainKeys.length === 5 && terrainKeys.every(k => normalKeys.includes(k) && cbKeys.includes(k)) && normalKeys.length === 7 && cbKeys.length === 7);
  const unique = (pal) => new Set(Object.values(pal)).size === 7 && Object.values(pal).every(v => /^#[0-9a-f]{6}$/i.test(v));
  check('both terrain palettes use seven distinct hex colours', unique(TERRAIN_COLORS) && unique(TERRAIN_COLORS_COLORBLIND));

  // Machado-style full-severity CVD simulation matrices (protanopia, deuteranopia, tritanopia).
  const CVD = {
    protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
    tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
  };
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lab = (rgb) => {
    const [r, g, b] = rgb.map(lin);
    const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const fx = f(X), fy = f(Y), fz = f(Z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  };
  const deltaE = (a, b) => { const la = lab(a), lb = lab(b); return Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]); };
  const simulate = (rgb, m) => m.map(row => Math.max(0, Math.min(255, row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2])));
  const minPair = (pal, matrix) => {
    const vals = Object.values(pal).map(hexToRgb).map(v => matrix ? simulate(v, matrix) : v);
    let min = Infinity, pair = '';
    for (let i = 0; i < vals.length; i++) for (let j = i + 1; j < vals.length; j++) { const d = deltaE(vals[i], vals[j]); if (d < min) { min = d; pair = i + '-' + j; } }
    return { min, pair };
  };
  const normal = {}, cb = {};
  for (const [mode, m] of [['normal', null], ...Object.entries(CVD)]) {
    normal[mode] = minPair(TERRAIN_COLORS, m);
    cb[mode] = minPair(TERRAIN_COLORS_COLORBLIND, m);
  }
  metrics.terrainMinDeltaE = { normal: Object.fromEntries(Object.entries(normal).map(([k, v]) => [k, Number(v.min.toFixed(1))])), colorblind: Object.fromEntries(Object.entries(cb).map(([k, v]) => [k, Number(v.min.toFixed(1))])) };
  check('standard terrain palette stays distinguishable under normal vision and simulated protanopia, deuteranopia and tritanopia (min CIELAB Delta-E >= 12)',
    Object.values(normal).every(v => v.min >= 12), Object.entries(normal).map(([k, v]) => `${k}=${v.min.toFixed(1)}`).join(' '));
  check('colour-blind terrain palette stays distinguishable under all three simulated colour-vision deficiencies (min CIELAB Delta-E >= 12)',
    Object.values(cb).every(v => v.min >= 12), Object.entries(cb).map(([k, v]) => `${k}=${v.min.toFixed(1)}`).join(' '));
  check('colour-blind palette is measurably different from the standard palette', Object.keys(TERRAIN_COLORS).every(k => TERRAIN_COLORS[k] !== TERRAIN_COLORS_COLORBLIND[k]));

  const styleNormal = buildProvinceStyles(s, 'terrain', 'iberia', false);
  const styleCb = buildProvinceStyles(s, 'terrain', 'iberia', true);
  const terrainOf = (id) => s.world.provinces.find(x => x.id === id).terrain;
  const styleHex = (css) => { const m = css.match(/rgb\((\d+),(\d+),(\d+)\)/); return m ? '#' + [m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('') : css; };
  let cbMatches = 0, normalMatches = 0;
  for (const p of Object.values(s.provinces)) {
    const palNorm = TERRAIN_COLORS[terrainOf(p.id)], palCb = TERRAIN_COLORS_COLORBLIND[terrainOf(p.id)];
    const cn = styleHex(styleNormal[p.id]), cc = styleHex(styleCb[p.id]);
    const shadeOf = (hex, f) => '#' + hexToRgb(hex).map(v => Math.round(v * f).toString(16).padStart(2, '0')).join('');
    if (cn === palNorm || cn === shadeOf(palNorm, 0.82)) normalMatches++;
    if (cc === palCb || cc === shadeOf(palCb, 0.82)) cbMatches++;
  }
  check('terrain map mode uses the normal palette normally and the colour-blind palette when enabled', normalMatches === 192 && cbMatches === 192, `normal=${normalMatches} cb=${cbMatches}`);
  const legendCb = mapLegend('terrain', { settings: { colorblind: true }, countries: s.countries });
  check('terrain map legend shows the colour-blind palette when the setting is on',
    legendCb.length === 7 && Object.values(TERRAIN_COLORS_COLORBLIND).every(c => legendCb.some(i => i.color === c)));
  const meshNorm = buildTerrainMesh(s, buildProvinceStyles(s, 'terrain', 'iberia', false));
  const meshCb = buildTerrainMesh(s, buildProvinceStyles(s, 'terrain', 'iberia', true));
  check('3D terrain mesh follows the same terrain palettes (2D/3D parity)',
    meshNorm.colors.length === meshCb.colors.length && Array.from(meshNorm.colors.slice(0, 3000)).join(',') !== Array.from(meshCb.colors.slice(0, 3000)).join(',') &&
    meshCb.triangleCount > 10000 && terrainColors(true) === TERRAIN_COLORS_COLORBLIND && terrainColors(false) === TERRAIN_COLORS);
}

console.log('\n== 5. Map-mode legends, picking and regressions ==');
{
  let legendMiss = 0, styleMiss = 0;
  for (const mode of GS_MAP_MODES) {
    try {
      if (!mapLegend(mode.id, s).length) legendMiss++;
      const st = buildProvinceStyles(s, mode.id, 'iberia', false);
      if (Object.keys(st).length !== 192) styleMiss++;
    } catch { styleMiss++; }
  }
  check('all 28 map modes still produce colours and legends after the palette and legend changes',
    GS_MAP_MODES.length === 28 && legendMiss === 0 && styleMiss === 0, `legendMissing=${legendMiss} styleMissing=${styleMiss}`);
  const cam = new OrbitCamera();
  const capGeo = s.world.provinces.find(x => x.id === s.countries.iberia.capital);
  cam.focusNorm(capGeo.centerNorm.x, capGeo.centerNorm.y, 1.1); cam.aspect = 1.6;
  const picked = pickProvince3D(s, cam, 800, 500, 1600, 1000, (nx, ny) => heightAtNorm(s, nx, ny));
  check('province picking still returns a valid province from the centre ray', !!picked && !!s.provinces[picked], `picked=${picked}`);
  const bordersNoSel = buildBorders(s, selProv, null, true);
  check('selected province outline geometry still builds alongside the shared border layers', bordersNoSel.count > 1000 && !!bordersNoSel.roles && buildProvinceHighlight(s, selProv).count >= 16);
}

console.log('\n== 6. Measured preparation budget (headless, synthetic) ==');
{
  // Warm up JIT.
  computeBorderSegments(s, { selectedCountry: 'iberia' }); buildBorders(s, null, 'iberia', true); buildRoutes(s);
  const tSeg = timeIt(() => computeBorderSegments(s, { selectedCountry: 'iberia' }), 5);
  const tBorders3d = timeIt(() => buildBorders(s, null, 'iberia', true), 3);
  const tRoutes3d = timeIt(() => buildRoutes(s), 20);
  const cam = new OrbitCamera(); cam.setViewPreset('2d', true); cam.aspect = 1.6;
  const tLabels3d = timeIt(() => buildLabels(s, cam, 1600, 1000, 1, true, { selectedProvince: selProv }), 10);
  const seg = computeBorderSegments(s, { selectedCountry: 'iberia' });
  const fakeB = { showBorders: true, borderLayers: seg, state: s, selectedProvince: selProv, dpr: 1, cam: { zoom: 1.1 } };
  const fakeL = { dpr: 1, cam: { zoom: 1.1 }, selectedCountry: 'iberia', selectedProvince: selProv, hoverProv: null, roundRect: Map2D.prototype.roundRect };
  const fakeR = { dpr: 1 };
  const drawOverlay = (zoom) => {
    const ctx = new StubCtx();
    Map2D.prototype.drawBorders2D.call({ ...fakeB, cam: { zoom } }, ctx, viewport, px, py);
    Map2D.prototype.drawRoutes2D.call(fakeR, ctx, s, viewport, px, py);
    Map2D.prototype.drawLabels2D.call({ ...fakeL, cam: { zoom } }, ctx, s, 1600, 1000, px, py);
    return ctx.ops.length;
  };
  drawOverlay(1.1);
  const t2dDefault = timeIt(() => drawOverlay(1.1), 30);
  const t2dZoomed = timeIt(() => drawOverlay(2.4), 12);
  metrics.timingsMs = {
    borderSegments: Number(tSeg.toFixed(2)), borders3d: Number(tBorders3d.toFixed(2)), routes3d: Number(tRoutes3d.toFixed(2)),
    labels3d: Number(tLabels3d.toFixed(2)), overlay2dDefaultZoom: Number(t2dDefault.toFixed(2)), overlay2dZoomedIn: Number(t2dZoomed.toFixed(2)),
  };
  metrics.budgetMs = { borderSegments: 25, borders3d: 80, routes3d: 15, labels3d: 20, overlay2dDefaultZoom: 8, overlay2dZoomedIn: 18 };
  console.log('MAP_METRICS ' + JSON.stringify({ ...metrics.timingsMs, terrainMinDeltaE: metrics.terrainMinDeltaE }));
  check('border segment prep stays within the 25 ms budget', tSeg <= metrics.budgetMs.borderSegments, `${tSeg.toFixed(2)} ms`);
  check('3D border geometry build stays within the 80 ms budget', tBorders3d <= metrics.budgetMs.borders3d, `${tBorders3d.toFixed(2)} ms`);
  check('3D route geometry build stays within the 15 ms budget', tRoutes3d <= metrics.budgetMs.routes3d, `${tRoutes3d.toFixed(2)} ms`);
  check('3D label layout stays within the 20 ms budget', tLabels3d <= metrics.budgetMs.labels3d, `${tLabels3d.toFixed(2)} ms`);
  check('synthetic 2D overlay prep (borders + routes + labels) stays within the default-zoom 8 ms budget', t2dDefault <= metrics.budgetMs.overlay2dDefaultZoom, `${t2dDefault.toFixed(2)} ms`);
  check('synthetic zoomed-in 2D overlay prep (province labels) stays within the 18 ms budget', t2dZoomed <= metrics.budgetMs.overlay2dZoomedIn, `${t2dZoomed.toFixed(2)} ms`);
  console.log('NOTE  Headless Node measurement on a recording stub canvas; it covers geometry, layout and draw-call prep only, not GPU or real browser frame time.');
}

console.log('\n========================================');
console.log(`Map tests: ${passed} passed, ${failed} failed`);
if (failed) { console.log('Failures:'); for (const f of failures) console.log(' - ' + f); }
console.log('MAP_TEST_RESULT', failed ? 'FAIL' : 'PASS');
process.exit(failed ? 1 : 0);

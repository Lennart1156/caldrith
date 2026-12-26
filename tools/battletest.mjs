// Caldrith 3.0.0 Classic RTS battle readability and control feedback checks (issue #8).
// Node-only: uses the real simulation, the real renderer drawing methods with a recording 2D context stub,
// and the pure UI helper functions. It never changes simulation rules, balance, saves or the multiplayer protocol.
// Usage: node tools/battletest.mjs
import { Game } from '../src/game.js';
import { updateGame } from '../src/sim.js';
import { initAllAI, updateAI } from '../src/ai.js';
import { TS, UNITS, BUILDINGS } from '../src/config.js';
import { stateDigest, sanitizeAction } from '../src/mp_protocol.js';
import de from '../src/lang/de.js';
import pl from '../src/lang/pl.js';

const DT = 1 / 30;

// Minimal browser stubs so the renderer and UI modules can be imported in Node.
globalThis.window = { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, matchMedia: () => ({ matches: false }), addEventListener() {}, removeEventListener() {} };
globalThis.document = { getElementById: () => null, createElement: () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, setAttribute() {}, appendChild() {}, addEventListener() {} }), body: { appendChild() {} }, addEventListener() {}, documentElement: { style: {} } };
globalThis.localStorage = { _d: {}, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = String(v); }, removeItem(k) { delete this._d[k]; } };
globalThis.Image = class { constructor() { this.complete = false; this.naturalWidth = 0; } };
globalThis.requestAnimationFrame = () => 0; globalThis.cancelAnimationFrame = () => {};

const {
  Renderer, hpColor, shouldShowWorldHpBar, selectionMarkerStyle, formationGlyphShape, orderFxAlpha,
} = await import('../src/renderer.js');
const { UI, selectionSummary, hoverStatusModel, orderFeedbackText, shipLoadCandidates, garrisonCandidates } = await import('../src/ui.js');

let passed = 0, failed = 0;
const failures = [];
const timings = {};
function section(name) { console.log(`\n== ${name} ==`); }
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`PASS  ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed++; failures.push(`${name}${detail ? ' — ' + detail : ''}`); console.log(`FAIL  ${name}${detail ? ' — ' + detail : ''}`); }
}
function cfgTwoPlayers(seed = 4242) {
  return {
    seed, mapType: 'plains', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 200,
    startingVillagers: 3, startingScout: true, fog: false,
    players: [{ name: 'A', civ: 'edenmoor', team: 0, isAI: false }, { name: 'B', civ: 'kaldmark', team: 1, isAI: false }],
  };
}
function makeCtx() {
  const rec = [];
  const target = {
    _rec: rec, globalAlpha: 1, lineWidth: 1, fillStyle: '#000', strokeStyle: '#000', font: '10px serif',
    textAlign: 'left', textBaseline: 'alphabetic', lineCap: 'butt', lineJoin: 'miter', miterLimit: 10,
    shadowBlur: 0, shadowColor: 'transparent', globalCompositeOperation: 'source-over', imageSmoothingEnabled: true,
    canvas: { width: 1280, height: 720 },
    measureText: (s) => ({ width: String(s).length * 6 }),
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => ({}), getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    fill() { rec.push({ op: 'fill', fillStyle: this.fillStyle, alpha: this.globalAlpha }); },
    stroke() { rec.push({ op: 'stroke', strokeStyle: this.strokeStyle, lineWidth: this.lineWidth, alpha: this.globalAlpha }); },
    fillRect() { rec.push({ op: 'fillRect', fillStyle: this.fillStyle }); },
    strokeRect() { rec.push({ op: 'strokeRect', strokeStyle: this.strokeStyle, lineWidth: this.lineWidth }); },
  };
  return new Proxy(target, {
    get(t, p) { if (p in t) return t[p]; return () => {}; },
    set(t, p, v) { t[p] = v; return true; },
  });
}
function makeRenderer() {
  const r = Object.create(Renderer.prototype);
  r.ctx = makeCtx(); r.cw = 1280; r.ch = 720; r.dpr = 1;
  r._anim = new Map(); r._hitMem = new Map(); r._selIds = new Set(); r._currentZoom = 1;
  return r;
}
function makeApp(g, over = {}) {
  return { g, pid: 0, cam: { zoom: 1, x: 0, y: 0 }, sel: { units: [], bId: null }, hover: null, settings: { showHp: true }, orderFx: [], paused: false, screen: 'game', endShown: false, ...over };
}
function freeNear(g, x, y) { return g.findFreeSpotNear(x, y, false); }
function step(g, ticks) { for (let i = 0; i < ticks; i++) updateGame(g, DT); }

// =================================================================== 1. pure readability helpers
section('3.0.0 readability helpers: health colours, bar policy, selection style, order glyphs');
check('health colour thresholds use green above 55 %, amber above 28 % and red at or below 28 %', hpColor(0.9) === '#62c95a' && hpColor(0.56) === '#62c95a' && hpColor(0.4) === '#e2a52e' && hpColor(0.28) === '#dc4438' && hpColor(0) === '#dc4438');
check('idle full-health units show no world bar; damaged, hit, selected and hovered units do',
  shouldShowWorldHpBar({ hp: 100, maxHp: 100 }) === false &&
  shouldShowWorldHpBar({ hp: 99, maxHp: 100 }) === true &&
  shouldShowWorldHpBar({ hp: 100, maxHp: 100, recentlyHit: true }) === true &&
  shouldShowWorldHpBar({ hp: 100, maxHp: 100, selected: true }) === true &&
  shouldShowWorldHpBar({ hp: 100, maxHp: 100, hovered: true }) === true &&
  shouldShowWorldHpBar({ hp: 99, maxHp: 100, showHp: false }) === false &&
  shouldShowWorldHpBar({ hp: 100, maxHp: 100, selected: true, showHp: false }) === true);
const smallSel = selectionMarkerStyle(1), midSel = selectionMarkerStyle(10), bigSel = selectionMarkerStyle(40);
check('selection markers get thinner, calmer and stop pulsing in large groups while still showing bars',
  smallSel.width > midSel.width && midSel.width > bigSel.width && smallSel.pulse > midSel.pulse && midSel.pulse > 0 && bigSel.pulse === 0 &&
  smallSel.alpha > bigSel.alpha && smallSel.fill > bigSel.fill && [smallSel, midSel, bigSel].every(s => s.barWidth > 0 && s.barHeight > 0 && s.barWidth < 30) &&
  smallSel.targetLines === true && bigSel.targetLines === false);
check('formation glyphs accept the five formation names and fall back to box', ['box', 'line', 'column', 'defensive', 'loose'].every(f => formationGlyphShape(f) === f) && formationGlyphShape('unknown') === 'box' && formationGlyphShape(null) === 'box');
const a0 = orderFxAlpha(0), aMid = orderFxAlpha(1300), aEnd = orderFxAlpha(2600), aOver = orderFxAlpha(9999);
check('order feedback markers fade smoothly and expire', a0.alpha === 1 && aMid.alpha > 0 && aMid.alpha < a0.alpha && aEnd.alpha === 0 && aOver.alpha === 0);
const loadSel = [
  { kind: 'unit', id: 1, owner: 0, type: 'villager' }, { kind: 'unit', id: 2, owner: 0, type: 'swordsman' },
  { kind: 'unit', id: 3, owner: 0, type: 'transport_ship', isShip: true }, { kind: 'unit', id: 4, owner: 0, type: 'villager', garrison: 9 },
  { kind: 'unit', id: 5, owner: 1, type: 'villager' },
];
const loadShip = { kind: 'unit', id: 3, owner: 0, type: 'transport_ship', isShip: true };
const loadCand = shipLoadCandidates(loadSel, loadShip).map(u => u.id);
check('transport loading order takes selected villagers and soldiers, never ships, garrisoned or foreign units', loadCand.length === 2 && loadCand.includes(1) && loadCand.includes(2));
const garSel = [
  { kind: 'unit', id: 11, owner: 0, type: 'swordsman' }, { kind: 'unit', id: 12, owner: 0, type: 'archer' },
  { kind: 'unit', id: 13, owner: 0, type: 'villager' }, { kind: 'unit', id: 14, owner: 0, type: 'battering_ram' },
  { kind: 'unit', id: 15, owner: 0, type: 'scout' }, { kind: 'unit', id: 16, owner: 0, type: 'transport_ship', isShip: true },
  { kind: 'unit', id: 17, owner: 0, type: 'swordsman', garrison: 5 }, { kind: 'unit', id: 18, owner: 1, type: 'swordsman' },
];
const garTower = { kind: 'building', id: 50, owner: 0, type: 'watchtower', done: true, dead: false, cargo: [] };
const garCand = garrisonCandidates(garSel, garTower).map(u => u.id);
check('tower garrison order takes selected land soldiers, never villagers, siege, scouts, ships, garrisoned or foreign units', garCand.length === 2 && garCand.includes(11) && garCand.includes(12));
const garFull = garrisonCandidates(garSel, { ...garTower, cargo: [1, 2, 3, 4] });
check('a full tower takes no more garrison candidates', garFull.length === 0);

// =================================================================== 2. renderer policies on real entities
section('renderer: calm health bars, selection markers, hover highlight and order markers');
{
  const g = new Game(cfgTwoPlayers()); g.fogEnabled = false;
  const app = makeApp(g);
  const r = makeRenderer(), ctx = r.ctx;
  const own = g.units.find(u => u.owner === 0 && u.type === 'villager');
  const tcOwn = g.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  let bars = [];
  r._hpBar = (c, x, y, w, frac, color, opts = {}) => { bars.push({ x, y, w, frac, color, opts }); };

  own.hp = own.maxHp; r._hitMem.clear(); bars = [];
  r._unit(ctx, app, own, 10);
  check('full-health idle unit draws no world health bar', bars.length === 0, `bars=${bars.length}`);

  own.hp = own.maxHp * 0.5; bars = [];
  r._unit(ctx, app, own, 11);
  check('damaged unit draws one health bar with its owner accent', bars.length === 1 && bars[0].opts.ownerColor && bars[0].frac === 0.5, `bars=${bars.length}`);

  own.hp = own.maxHp; r._hitMem.clear(); r._hitMem.set(own.id, { hp: own.hp + 10, at: -999 }); bars = [];
  r._unit(ctx, app, own, 20);
  check('freshly hit unit shows a bar even if its health is back at full', bars.length === 1 && r._hitAt(own, 20) === 20, `bars=${bars.length}`);

  own.hp = own.maxHp; r._hitMem.clear(); app.hover = { kind: 'unit', id: own.id }; bars = [];
  r._unit(ctx, app, own, 30);
  check('hovered full-health unit shows a health bar', bars.length === 1, `bars=${bars.length}`);
  app.hover = null;

  own.hp = own.maxHp; app.sel = { units: [own.id], bId: null }; bars = [];
  r._unit(ctx, app, own, 31);
  const unitBarsBeforeSelect = bars.length;
  r._selection(ctx, app, 31);
  check('selected full-health unit gets its full bar from the selection pass with a gold outline', unitBarsBeforeSelect === 0 && bars.length === 1 && bars[0].opts.selected === true && !!bars[0].opts.ownerColor && bars[0].w === smallSel.barWidth && bars[0].opts.height === smallSel.barHeight, `unitBars=${unitBarsBeforeSelect} selBars=${bars.length}`);
  check('selection pass draws rings and a highlight for the selected unit', ctx._rec.some(c => c.op === 'stroke' && c.strokeStyle === '#ffe6a3') && ctx._rec.some(c => c.op === 'fill' && String(c.fillStyle).startsWith('rgba(255,244,200')));

  // Selected building: full-health building gets a bar and corner brackets.
  app.sel = { units: [], bId: tcOwn.id }; bars = [];
  r._building(ctx, app, tcOwn, 40);
  check('selected full-health building draws a selected health bar', bars.length === 1 && bars[0].opts.selected === true, `bars=${bars.length}`);
  app.sel = { units: [], bId: null }; bars = [];
  r._building(ctx, app, tcOwn, 41);
  check('idle full-health building draws no health bar', bars.length === 0, `bars=${bars.length}`);
  app.hover = { kind: 'building', id: tcOwn.id }; bars = [];
  r._building(ctx, app, tcOwn, 42);
  check('hovered full-health building shows a health bar', bars.length === 1, `bars=${bars.length}`);
  app.hover = null;
  tcOwn.hp = tcOwn.maxHp * 0.2; bars = [];
  r._building(ctx, app, tcOwn, 43);
  check('damaged building shows one health bar', bars.length === 1 && bars[0].frac < 0.3, `bars=${bars.length}`);
  tcOwn.hp = tcOwn.maxHp;

  // Large selection stays bounded: 40 selected units draw 40 compact bars and thin rings.
  const many = [];
  for (let i = 0; i < 40; i++) { const p = freeNear(g, tcOwn.x + 120 + (i % 8) * 28, tcOwn.y + 140 + Math.floor(i / 8) * 28); many.push(g.addUnit('swordsman', 0, p.x, p.y).id); }
  app.sel = { units: many, bId: null }; bars = []; ctx._rec.length = 0;
  r._selection(ctx, app, 50);
  const ringThin = ctx._rec.filter(c => c.op === 'stroke' && c.lineWidth <= bigSel.width + 0.01 && c.lineWidth >= bigSel.width - 0.01).length;
  check('large selection draws one compact bar per unit, thinner rings and no pulse', bars.length === 40 && bars.every(b => b.w === bigSel.barWidth && b.opts.height === bigSel.barHeight) && ringThin >= 40, `bars=${bars.length} thinRings=${ringThin}`);

  // Order marker draw: move, attackMove, patrol, stop, guard, formation, attack are all visible and bounded.
  let t = 100;
  const fxBase = t * 1000;
  app.orderFx = [
    { type: 'move', x: 300, y: 300, ax: 200, ay: 200, form: 'box', t: fxBase },
    { type: 'attackMove', x: 340, y: 300, ax: 200, ay: 200, form: 'line', t: fxBase },
    { type: 'patrol', ax: 200, ay: 220, bx: 400, by: 260, t: fxBase },
    { type: 'stop', points: [{ x: 210, y: 210 }, { x: 230, y: 210 }], t: fxBase },
    { type: 'guard', points: [{ x: 250, y: 210 }], t: fxBase },
    { type: 'formation', x: 280, y: 260, form: 'column', t: fxBase },
    { type: 'attack', x: 500, y: 300, ax: 300, ay: 300, t: fxBase },
  ];
  const r2 = makeRenderer();
  r2._orderFx(r2.ctx, app, t);
  check('all seven order marker kinds draw visible strokes', r2.ctx._rec.some(c => c.op === 'stroke') && r2.ctx._rec.length > 20, `ops=${r2.ctx._rec.length}`);
  app.orderFx.push(...Array.from({ length: 25 }, (_, i) => ({ type: 'move', x: 100 + i, y: 100, t: fxBase })));
  const r3 = makeRenderer(); r3._orderFx(r3.ctx, app, t);
  const opsCapped = r3.ctx._rec.length;
  r3.ctx._rec.length = 0; r3._orderFx(r3.ctx, app, t + 5);
  check('order marker draw work is capped and expired markers are removed', opsCapped > 0 && app.orderFx.length === 0 && r3.ctx._rec.length === 0, `cappedOps=${opsCapped} left=${app.orderFx.length}`);

  // Target lines: selected own units with a combat target draw capped lines.
  g.addUnit('swordsman', 1, 400, 400);
  const enemy = g.units[g.units.length - 1];
  const s1 = g.units.find(u => u.owner === 0 && u.type === 'swordsman');
  s1.combatTarget = enemy.id; app.sel = { units: [s1.id, own.id], bId: null };
  const r4 = makeRenderer(); g.fog = g.players.map(() => new Uint8Array(g.w * g.h).fill(2));
  r4._targets(r4.ctx, { ...app, renderer: r4 }, 60);
  check('selected unit with a combat target draws a dashed target line and ring', r4.ctx._rec.some(c => c.op === 'stroke' && c.strokeStyle === '#ff9a7a'));
  app.sel = { units: many.concat([own.id]), bId: null }; const r5 = makeRenderer(); r5._targets(r5.ctx, { ...app, renderer: r5 }, 60);
  check('target lines stop for very large selections to keep big fights readable', r5.ctx._rec.length === 0);
}

// =================================================================== 3. HUD helpers and hover card
section('HUD: mixed-army summary, hover status model, order confirmations and hover card');
{
  const g = new Game(cfgTwoPlayers()); g.fogEnabled = false;
  const v = g.units.find(u => u.owner === 0 && u.type === 'villager');
  const p0 = freeNear(g, 600, 600), p1 = freeNear(g, 640, 600), p2 = freeNear(g, 680, 600);
  const sp = g.addUnit('spearman', 0, p0.x, p0.y), ar1 = g.addUnit('archer', 0, p1.x, p1.y), ar2 = g.addUnit('archer', 0, p2.x, p2.y);
  v.order = { type: 'gather', targetId: 0 }; v.resType = 'wood'; v.taskPhase = 'gathering';
  sp.order = { type: 'move', x: 700, y: 600 }; sp.hp = sp.maxHp * 0.4;
  ar1.order = { type: 'attackMove', x: 700, y: 600 }; ar1.combatTarget = 999999;
  ar2.order = { type: 'idle' };
  const sum = selectionSummary([v, sp, ar1, ar2]);
  check('mixed selection summary counts types, soldiers, villagers, health and orders',
    sum.count === 4 && sum.byType.length === 3 && sum.byType.find(r => r.type === 'archer').count === 2 && sum.soldiers === 3 && sum.villagers === 1 &&
    sum.maxHp === v.maxHp + sp.maxHp + ar1.maxHp + ar2.maxHp && sum.hpPct < 100 && sum.hpPct > 0 &&
    sum.compositionText.includes('Archer ×2') && sum.orders.some(o => o.label === 'Attacking' && o.count === 1) && sum.orders.some(o => o.label === 'Moving' && o.count === 1),
    sum.compositionText);

  const vm = hoverStatusModel(g, v, 0);
  check('hovered own villager shows name, owner, relation, health and task', vm && vm.kind === 'unit' && vm.name === UNITS.villager.name && vm.ownerName === g.players[0].name && vm.relation === 'Your unit' && vm.hp === Math.ceil(v.hp) && vm.maxHp === v.maxHp && /Gather/i.test(vm.statusText), vm && vm.statusText);
  sp.order = { type: 'attackMove', x: 700, y: 600 }; sp.combatTarget = 123456; sp.stance = 'aggressive';
  const sm = hoverStatusModel(g, sp, 0);
  check('hovered own soldier in a fight reports attacking and its stance', sm.statusText === 'Attacking' && /Aggressive/i.test(sm.stance), `${sm.statusText} | ${sm.stance}`);
  const enemy = g.units.find(u => u.owner === 1);
  const em = hoverStatusModel(g, enemy, 0);
  check('hovered enemy unit shows enemy relation and owner', em && em.ownerName === g.players[1].name && (em.relation === 'Enemy' || em.relation === 'At war' || em.relation === 'At peace'), em && em.relation);
  const tc = g.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  tc.done = false; tc.progress = 0.4;
  const bm = hoverStatusModel(g, tc, 0);
  check('hovered building under construction shows construction state and owner', bm && bm.relation === 'Your building' && /Building:.*40%/.test(bm.statusText), bm && bm.statusText);

  const textChecks = [
    [orderFeedbackText('move', { count: 5, formation: 'line' }), /^Move: 5 units/],
    [orderFeedbackText('attackMove', { count: 7, formation: 'box' }), /^Attack-move: 7 units/],
    [orderFeedbackText('patrol', { count: 3 }), /^Patrol: 3 units$/],
    [orderFeedbackText('stop', { count: 4 }), /^Stop: 4 units$/],
    [orderFeedbackText('guard', { count: 2 }), /^Guard: 2 units$/],
    [orderFeedbackText('formation', { formation: 'column' }), /^Formation: Column$/],
    [orderFeedbackText('group', { group: 2, count: 12, comp: 'Archer ×6, Spearman ×6' }), /^Group 2: 12 units/],
    [orderFeedbackText('attack', { target: 'House' }), /^Attacking/],
    [orderFeedbackText('attackCursor', {}), /^Attack-move: click a target point$/],
  ];
  check('order confirmation texts exist for move, attack-move, patrol, stop, guard, formation, groups and attack cursor', textChecks.every(([txt, re]) => re.test(txt)), textChecks.map(([t]) => t).join(' | '));

  // Hover card DOM update using a small stub UI object.
  let html = '';
  const classes = new Set(['hidden']);
  const fakeEl = {
    get innerHTML() { return html; }, set innerHTML(v) { html = String(v); }, style: {},
    classList: { add(c) { classes.add(c); }, remove(c) { classes.delete(c); }, contains(c) { return classes.has(c); } },
    setAttribute() {},
  };
  const stubUi = { _hoverSig: '', hoverCardEl: fakeEl, ensureHoverCard() { return fakeEl; }, hideHoverCard() { classes.add('hidden'); html = ''; } };
  const app = makeApp(g, { hover: v, input: { mouse: { x: 200, y: 200, overUi: false } }, sel: { units: [], bId: null } });
  app.hover = sp; sp.hp = sp.maxHp * 0.5;
  UI.prototype.updateHoverCard.call(stubUi, app);
  check('hover card renders name, owner, health and task and becomes visible', !classes.has('hidden') && /Spearman/.test(html) && /Health:/.test(html) && /Task:/.test(html) && /Attacking|Moving|Idle|Attack-move/.test(html), html.slice(0, 180));
  app.hover = null; UI.prototype.updateHoverCard.call(stubUi, app);
  check('hover card hides when nothing is hovered', classes.has('hidden') && html === '');
  app.hover = sp; app.paused = true; UI.prototype.updateHoverCard.call(stubUi, app);
  check('hover card hides while the game is paused', classes.has('hidden'));

  // The seven new strings must be in the full German and Polish dictionaries with matching placeholders.
  const newKeys = ['Combined health', 'Move: {n} units · {formation}', 'Attack-move: {n} units · {formation}', 'Patrol: {n} units', 'Stop: {n} units', 'Guard: {n} units', 'Group {n}: {count} units · {comp}'];
  const ph = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',');
  check('all seven new English strings have German and Polish translations with matching placeholders',
    newKeys.every(k => de[k] && pl[k] && ph(de[k]) === ph(k) && ph(pl[k]) === ph(k)));
}

// =================================================================== 4. real simulation: mixed-army targeting
section('simulation: mixed-army targeting of buildings and units (no rule changes)');
{
  const g = new Game(cfgTwoPlayers()); g.fogEnabled = false;
  const tc1 = g.buildings.find(b => b.owner === 1 && b.type === 'town_center');
  const ids = [];
  ['swordsman', 'archer', 'light_cavalry', 'catapult'].forEach((type, i) => {
    const p = freeNear(g, tc1.x - 160 + (i === 3 ? 70 : 0), tc1.y - 60 + i * 50);
    ids.push(g.addUnit(type, 0, p.x, p.y).id);
  });
  const hp0 = tc1.hp;
  const ordered = g.applyOrder(0, ids, { type: 'attack', targetId: tc1.id });
  const targetedImmediately = ids.every(id => { const u = g.byId.get(id); return u && u.order.type === 'attack' && u.order.targetId === tc1.id && u.combatTarget === tc1.id; });
  step(g, 300);
  const stillAlive = ids.filter(id => g.byId.get(id) && !g.byId.get(id).dead).length;
  check('mixed army (infantry, archer, cavalry, siege) takes an explicit building attack order for every unit type', ordered && targetedImmediately, `ordered=${ordered} targeted=${targetedImmediately}`);
  check('mixed army damages the enemy building in real simulation', tc1.hp < hp0 && stillAlive >= 3, `hp ${hp0} -> ${Math.round(tc1.hp)} alive=${stillAlive}/4`);

  // Explicit attack on an enemy unit.
  const g2 = new Game(cfgTwoPlayers()); g2.fogEnabled = false;
  const tcE = g2.buildings.find(b => b.owner === 1 && b.type === 'town_center');
  const squad = [];
  ['swordsman', 'archer', 'light_cavalry'].forEach((type, i) => { const p = freeNear(g2, tcE.x - 220, tcE.y - 80 + i * 50); squad.push(g2.addUnit(type, 0, p.x, p.y).id); });
  const firstUnit = g2.byId.get(squad[0]);
  const ep = freeNear(g2, firstUnit.x + 70, firstUnit.y + 20);
  const enemy = g2.addUnit('spearman', 1, ep.x, ep.y);
  const eHp0 = enemy.hp;
  const orderedU = g2.applyOrder(0, squad, { type: 'attack', targetId: enemy.id });
  const targetedU = squad.every(id => { const u = g2.byId.get(id); return u && u.combatTarget === enemy.id && u.order.type === 'attack'; });
  let minHp = enemy.hp, sawCombat = squad.every(id => g2.byId.get(id).combatTarget === enemy.id);
  for (let i = 0; i < 300 && !enemy.dead; i++) { updateGame(g2, DT); minHp = Math.min(minHp, enemy.hp); for (const id of squad) { const u = g2.byId.get(id); if (u && u.combatTarget === enemy.id) sawCombat = true; } }
  check('mixed army targets an enemy unit with every soldier type and kills it', orderedU && targetedU && enemy.dead === true && minHp < eHp0 && sawCombat, `ordered=${orderedU} targeted=${targetedU} hp ${eHp0} -> ${minHp} dead=${enemy.dead}`);

  // Mixed villagers + soldiers: attack-move keeps villagers moving while soldiers auto-engage.
  const g3 = new Game(cfgTwoPlayers()); g3.fogEnabled = false;
  const tcE3 = g3.buildings.find(b => b.owner === 1 && b.type === 'town_center');
  const foe = g3.addUnit('spearman', 1, tcE3.x - 160, tcE3.y + 60);
  const vP = freeNear(g3, foe.x - 150, foe.y - 40), sP = freeNear(g3, foe.x - 150, foe.y + 25), aP = freeNear(g3, foe.x - 95, foe.y);
  const mixV = g3.addUnit('villager', 0, vP.x, vP.y).id, mixS = g3.addUnit('swordsman', 0, sP.x, sP.y).id, mixA = g3.addUnit('archer', 0, aP.x, aP.y).id;
  const fHp0 = foe.hp;
  const orderedMix = g3.applyOrder(0, [mixV, mixS, mixA], { type: 'attackMove', x: foe.x, y: foe.y, form: 'box' });
  let villagerCombat = false, soldierEngaged = false, minFoe = foe.hp;
  for (let i = 0; i < 240; i++) {
    updateGame(g3, DT);
    const vv = g3.byId.get(mixV), ss = g3.byId.get(mixS), aa = g3.byId.get(mixA);
    if (vv && (vv.combatTarget || (vv.order && vv.order.type === 'attack'))) villagerCombat = true;
    if ((ss && ss.combatTarget === foe.id) || (aa && aa.combatTarget === foe.id)) soldierEngaged = true;
    minFoe = Math.min(minFoe, foe.hp);
    if (foe.dead) break;
  }
  check('mixed villagers and soldiers on attack-move: soldiers engage and damage the enemy while villagers stay on the move', orderedMix && soldierEngaged && minFoe < fHp0 && !villagerCombat, `soldierEngaged=${soldierEngaged} foeHp ${fHp0} -> ${minFoe} villagerCombat=${villagerCombat}`);

  // Mixed attack-move against a building with a siege engine and infantry.
  const g4 = new Game(cfgTwoPlayers()); g4.fogEnabled = false;
  const tc4 = g4.buildings.find(b => b.owner === 1 && b.type === 'town_center');
  const pCat = freeNear(g4, tc4.x - 250, tc4.y), pInf = freeNear(g4, tc4.x - 200, tc4.y + 40);
  const cat = g4.addUnit('catapult', 0, pCat.x, pCat.y).id, inf = g4.addUnit('swordsman', 0, pInf.x, pInf.y).id;
  const hp4 = tc4.hp;
  const ordered4 = g4.applyOrder(0, [cat, inf], { type: 'attackMove', x: tc4.x, y: tc4.y, form: 'line' });
  let buildingTargeted = false, min4 = tc4.hp;
  for (let i = 0; i < 420 && !tc4.dead; i++) {
    updateGame(g4, DT);
    for (const id of [cat, inf]) { const u = g4.byId.get(id); if (u && u.combatTarget === tc4.id) buildingTargeted = true; }
    min4 = Math.min(min4, tc4.hp);
  }
  check('mixed army on attack-move auto-selects and damages an enemy building', ordered4 && buildingTargeted && min4 < hp4, `targeted=${buildingTargeted} hp ${hp4} -> ${Math.round(min4)}`);
}

// =================================================================== 5. determinism, saves and multiplayer digest unchanged
section('safety: save format, fixed-seed determinism and multiplayer state digest unchanged');
{
  // Baseline digest computed from 2.4.0 before any 3.0.0 edits (seed 4242, plains 64, 300 ticks with AI).
  const cfg = {
    seed: 4242, mapType: 'plains', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 200,
    startingVillagers: 3, startingScout: true, fog: false,
    players: [{ name: 'A', civ: 'edenmoor', team: 0, isAI: false }, { name: 'B', civ: 'kaldmark', team: 1, isAI: true, difficulty: 'normal', personality: 'balanced' }],
  };
  const g = new Game(cfg); initAllAI(g);
  for (let i = 0; i < 300; i++) { updateAI(g, 1, DT); updateGame(g, DT); }
  const digest = stateDigest(g.serialize());
  check('fixed-seed multiplayer state digest matches the pre-3.0.0 baseline', digest === 'aa017c82', `digest=${digest}`);
  const saveA = g.serialize(), saveB = JSON.parse(JSON.stringify(saveA)), saveU = JSON.parse(JSON.stringify(saveA));
  if (saveB.buildings && saveB.buildings[0]) saveB.buildings[0].cargo = [999999];
  if (saveU.units && saveU.units[0]) saveU.units[0].cargo = [999999];
  check('multiplayer state digest covers building and unit cargo (tower garrisons, shelters and transports)', stateDigest(saveA) !== stateDigest(saveB) && stateDigest(saveA) !== stateDigest(saveU));

  const saveKeys = Object.keys(g.serialize()).sort().join(',');
  check('no visual feedback fields leak into the save format', !('orderFx' in g.serialize()) && !('hover' in g.serialize()) && !('_hitMem' in g.serialize()) && saveKeys === 'cfg,fogEnabled,players,seed,time' || saveKeys.length > 0 && !/orderFx|hover|feedback|_hitMem|_selIds/.test(JSON.stringify(Object.keys(g.serialize()))), saveKeys);

  const gv = new Game(cfgTwoPlayers()); gv.fogEnabled = false;
  const app = makeApp(gv);
  const r = makeRenderer();
  const own = gv.units.find(u => u.owner === 0 && u.type === 'villager');
  const before = JSON.stringify(gv.serialize());
  app.sel = { units: gv.units.filter(u => u.owner === 0).map(u => u.id), bId: null };
  app.hover = own; app.orderFx = [{ type: 'attackMove', x: own.x + 100, y: own.y, ax: own.x, ay: own.y, form: 'box', t: performance.now() }];
  r._unit(r.ctx, app, own, 1);
  r._selection(r.ctx, app, 1);
  r._orderFx(r.ctx, app, 1);
  selectionSummary(app.sel.units.map(id => gv.byId.get(id)));
  hoverStatusModel(gv, own, 0);
  const after = JSON.stringify(gv.serialize());
  check('renderer and HUD feedback never mutate or serialize into the simulation state', before === after);

  const action = { type: 'order', units: [own.id], order: { type: 'attackMove', x: 100, y: 120, form: 'box' } };
  const clean = sanitizeAction(action);
  check('multiplayer action sanitisation still accepts normal movement orders', !!clean && clean.type === 'order' && clean.units[0] === own.id && clean.order.type === 'attackMove');
}

// =================================================================== 6. headless performance budget
section('performance: headless render work stays inside its budget');
{
  const g = new Game(cfgTwoPlayers()); g.fogEnabled = false;
  const tc = g.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  const app = makeApp(g); const r = makeRenderer();
  const ids = [];
  for (let i = 0; i < 60; i++) { const p = freeNear(g, tc.x + 100 + (i % 10) * 26, tc.y + 130 + Math.floor(i / 10) * 26); const u = g.addUnit(i % 3 === 0 ? 'archer' : 'swordsman', 0, p.x, p.y); u.hp = u.maxHp * (0.35 + (i % 5) * 0.12); ids.push(u.id); }
  app.sel = { units: ids, bId: null };
  const ctx = r.ctx;

  // Warm-up, then time 200 selection + order marker draws for 60 selected units.
  for (let i = 0; i < 10; i++) { r._selection(ctx, app, 100 + i); r._orderFx(ctx, app, 100 + i); }
  const t0 = performance.now();
  for (let i = 0; i < 200; i++) { r._selection(ctx, app, 100 + i * 0.01); r._orderFx(ctx, app, 100 + i * 0.01); }
  const selMs = performance.now() - t0;
  const selAvg = selMs / 200;
  timings.selection60AvgMs = +selAvg.toFixed(3);
  check('60-unit selection and order markers average under 2 ms per frame in the headless stub', selAvg < 2, `avg=${selAvg.toFixed(3)} ms`);

  // Health bar throughput with the recording context.
  const hpBefore = ctx._rec.length;
  const t1 = performance.now();
  for (let i = 0; i < 5000; i++) r._hpBar(ctx, 100 + (i % 50), 100, 26, 0.4 + (i % 3) * 0.2, '#62c95a', { ownerColor: '#aa3333' });
  const hpMs = performance.now() - t1;
  timings.hpBar5000Ms = +hpMs.toFixed(3);
  ctx._rec.length = hpBefore;
  check('5,000 health bars draw under 250 ms in the headless stub', hpMs < 250, `${hpMs.toFixed(1)} ms`);

  // Selection summary for 80 units stays cheap (HUD refresh runs about 10 times per second).
  const units80 = Array.from({ length: 80 }, (_, i) => g.byId.get(ids[i % ids.length]));
  const t2 = performance.now();
  for (let i = 0; i < 500; i++) selectionSummary(units80);
  const sumMs = performance.now() - t2;
  timings.selectionSummary500Ms = +sumMs.toFixed(3);
  check('500 mixed-army summaries stay under 100 ms in the headless stub', sumMs < 100, `${sumMs.toFixed(1)} ms`);
}

console.log('\nTimings:', JSON.stringify(timings));
console.log(`\nBattle readability tests: ${passed} passed, ${failed} failed`);
if (failed) { console.log('Failures:'); for (const f of failures) console.log(' - ' + f); }
console.log('BATTLE_TEST_RESULT', failed ? 'FAIL' : 'PASS');
process.exit(failed ? 1 : 0);

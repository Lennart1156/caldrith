// Per-tick simulation: units, villagers, buildings, combat, projectiles, animals, relics, victory.
import {
  TS, T, TERRAIN, BALANCE, UNITS, BUILDINGS, RESOURCE_INFO, ANIMALS, TECH_BY_ID, RES_IDS, resName, PATH_RULES,
} from './config.js';
import { clamp, dist, dist2 } from './util.js';
import { SHIP_TYPES, TOWER_GARRISON_TYPES } from './game.js';
import { navalGeo, findMusterSpots } from './ainaval.js';
import { t } from './i18n.js';
import { exploreTargetFrom } from './ai.js';

const AGGRO = () => BALANCE.aggroRange;

export function updateGame(g, dt) {
  if (g.finished) { updateEffects(g, dt); return; }
  g.time += dt; g.tick++;
  updateArmies(g);
  g.refreshRoads();
  processPathQueue(g);
  g.hash.clear();
  for (const u of g.units) if (!u.garrison) g.hash.insert(u);

  const list = g.units.slice();
  for (const u of list) {
    if (u.dead || u.garrison) continue;
    u.animT += dt;
    if (u.cd > 0) u.cd -= dt;
    if (u.repathT > 0) u.repathT -= dt;
    if (u.noPathT > 0) u.noPathT -= dt;
    if (u.regen && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + u.regen * dt);
    // Stranded-unit recovery: if pathing keeps failing, cancel orders and free the unit if it is sealed in
    if (u.noPathT > 0) u.failT = (u.failT || 0) + dt; else if (u.path.length) u.failT = 0;
    if (u.failT > 5) { u.failT = 0; g.applyOrder(u.owner, [u.id], { type: 'stop' }); panicRelocate(g, u); continue; }
    try {
      if (u.type === 'villager') updateVillager(g, u, dt);
      else if (u.type === 'fishing_boat') updateFishingBoat(g, u, dt);
      else if (u.type === 'trade_cart' || u.type === 'trade_ship') updateTrader(g, u, dt);
      else updateCombatUnit(g, u, dt);
    } catch (err) {
      // Never let one broken order stall the whole simulation.
      u.working = false; u.path = []; u.pathPending = false;
    }
  }
  updateBuildings(g, dt);
  updateAnimals(g, dt);
  updateRelics(g, dt);
  updateProjectiles(g, dt);
  updateEffects(g, dt);
  updatePings(g);
  updateAutoScout(g);
  updateMarket(g, dt);
  if ((g.tick - 1) % 900 === 0) sampleTimeline(g);
  separateUnits(g, dt);

  g.svgTick += dt;
  if (g.svgTick >= 0.3) {
    g.svgTick = 0;
    for (const p of g.players) if (!p.defeated) g.recomputeFog(p.id);
  }
  updateVictory(g, dt);
}

function panicRelocate(g, u) {
  let home = null, nearOwn = false;
  for (const b of g.buildings) {
    if (b.owner !== u.owner || !b.done) continue;
    if (!home || (u.isShip ? b.type === 'dock' : b.type === 'town_center')) home = b;
    if (dist2(b.x, b.y, u.x, u.y) < (14 * TS) ** 2) nearOwn = true;
  }
  // A unit far from our own buildings is on an expedition (for example a landing on an enemy island):
  // it must never be teleported home when a path fails, or an invasion would collapse by itself.
  if (!home || !nearOwn) return;
  const cost = u.isShip ? g.costShip : g.landCostFor(u.owner);
  const start = g.paths.nearestPassable(cost, g.gateOwner, u.owner, clamp(Math.floor(u.x / TS), 0, g.w - 1), clamp(Math.floor(u.y / TS), 0, g.h - 1), 4);
  const goal = g.paths.nearestPassable(cost, g.gateOwner, u.owner, clamp(Math.floor(home.x / TS), 0, g.w - 1), clamp(Math.floor(home.y / TS), 0, g.h - 1), 6);
  let reachable = false;
  if (start && goal) reachable = !!g.paths.find(cost, g.gateOwner, u.owner, start.x, start.y, goal.x, goal.y, 9000);
  if (!reachable) {
    const pos = g.findFreeSpotNear(home.x, home.y + TS * 1.5, u.isShip, 12, u.owner);
    u.x = pos.x; u.y = pos.y; u.path = []; u.pathIdx = 0; u.stuckT = 0;
  }
}

// ------------------------------------------------------------------ armies & rally points
function updateArmies(g) {
  if (!g.armies || !g.armies.length) return;
  const dropped = [];
  for (const a of g.armies) {
    let sx = 0, sy = 0, n = 0;
    const keep = [];
    for (const id of a.units) {
      const u = g.byId.get(id);
      if (!u || u.dead || u.kind !== 'unit' || u.owner !== a.owner) continue;
      keep.push(id);
      if (!u.garrison) { sx += u.x; sy += u.y; n++; }
    }
    a.units = keep;
    if (n) { a.x = sx / n; a.y = sy / n; }
    if (!keep.length) dropped.push(a);
  }
  if (dropped.length) {
    g.armies = g.armies.filter(a => !dropped.includes(a));
    for (const a of dropped) g.msg(a.owner, t('{name} has no soldiers left.', { name: t('Army {n}', { n: a.num }) }), 'warn', a.x, a.y);
  }
}

// Pick the goal point for a rally move. If the exact spot is impassable for the unit, return the nearest
// reachable tile instead (or stop:true when the unit cannot get any closer).
function rallyResolveGoal(g, u, x, y) {
  const cost = u.isShip ? g.costShip : g.landCostFor(u.owner);
  const tx = clamp(Math.floor(x / TS), 0, g.w - 1), ty = clamp(Math.floor(y / TS), 0, g.h - 1);
  if (g.paths.passable(cost, g.gateOwner, u.owner, ty * g.w + tx)) return { x, y, ok: true };
  const stx = clamp(Math.floor(u.x / TS), 0, g.w - 1), sty = clamp(Math.floor(u.y / TS), 0, g.h - 1);
  const start = g.paths.nearestPassable(cost, g.gateOwner, u.owner, stx, sty, 3);
  const alt = start ? g.paths.reachableGoal(cost, g.gateOwner, u.owner, start.x, start.y, tx, ty) : null;
  if (!alt) return { stop: true };
  const ax = (alt.x + 0.5) * TS, ay = (alt.y + 0.5) * TS;
  if (Math.hypot(ax - u.x, ay - u.y) < TS * 1.2) return { stop: true };
  return { x: ax, y: ay, alt: true };
}

function rallyStartMove(g, u, x, y, opts = {}) {
  const goal = x == null || y == null ? { stop: true } : rallyResolveGoal(g, u, x, y);
  if (goal.stop) {
    g.msg(u.owner, t('Rally point is unreachable — {name} stops here.', { name: UNITS[u.type].name }), 'warn', u.x, u.y);
    return false;
  }
  if (opts.note) g.msg(u.owner, opts.note, 'warn', u.x, u.y);
  else if (goal.alt) g.msg(u.owner, t('Rally point is unreachable — moving to the nearest reachable spot.'), 'warn', u.x, u.y);
  const ord = { type: 'move', x: goal.x, y: goal.y, form: 'single', cx: goal.x, cy: goal.y, rally: true };
  if (opts.guard) {
    ord.rallyThen = 'guard';
    ord.rallyHomeX = opts.homeX != null ? opts.homeX : goal.x;
    ord.rallyHomeY = opts.homeY != null ? opts.homeY : goal.y;
  }
  u.order = ord; u.dest = { x: goal.x, y: goal.y };
  u.combatTarget = 0; u.targetId = 0; u.taskPhase = null; u.working = false; u.huntId = 0;
  u.path = []; u.pathIdx = 0; u.stuckT = 0; u.pathPending = false;
  g.requestPath(u, goal.x, goal.y);
  return true;
}

// A newly produced unit receives the rally order of its building.
function applyRally(g, b, u) {
  const r = b.rally; if (!r) return;
  const owner = u.owner;
  if (r.type === 'gather') {
    const gatherer = u.type === 'villager' || u.type === 'fishing_boat';
    if (!gatherer) {
      // fighting units from a gather-rally building (for example a scout) walk to the resource spot
      const tgt = g.byId.get(r.targetId);
      const live = tgt && !tgt.dead && tgt.kind !== 'building';
      rallyStartMove(g, u, live ? tgt.x : r.x, live ? tgt.y : r.y, {});
      return;
    }
    let target = g.byId.get(r.targetId);
    const vill = u.type === 'villager';
    const ok = target && !target.dead && (
      (target.kind === 'resource' && target.amount > 0 && (vill || target.rtype === 'fish')) ||
      (vill && target.kind === 'animal' && target.hp > 0) ||
      (vill && target.kind === 'building' && target.owner === owner && target.done && target.type === 'farm' && target.food > 0)
    );
    let lostNote = '';
    if (!ok) {
      target = findNearestResource(g, u, r.resType || 'wood');
      if (target) lostNote = t('Rally resource is gone — gathering the nearest {res} instead.', { res: resName(r.resType || 'wood') });
    }
    if (!target) {
      g.msg(owner, t('Rally resource is unreachable — {name} stops.', { name: UNITS[u.type].name }), 'warn', u.x, u.y);
      return;
    }
    if (lostNote) g.msg(owner, lostNote, 'warn', b.x, b.y);
    const ord = target.kind === 'animal' ? { type: 'gather', targetId: target.id, hunt: true } : { type: 'gather', targetId: target.id };
    if (g.applyOrder(owner, [u.id], ord) && u.order && u.order.type === 'gather') {
      u.order.rally = true; u.order.rallyRes = r.resType || 'wood';
      if (lostNote) u.order.rallyWarned = true;
    }
    return;
  }
  let tx = r.x, ty = r.y, guardHome = null, note = '';
  if (r.type === 'guard') {
    const tb = g.byId.get(r.targetId);
    if (tb && !tb.dead && tb.kind === 'building' && tb.owner === owner) {
      const ang = Math.atan2(u.y - tb.y, u.x - tb.x);
      const rr = tb.size * TS / 2 + 24;
      tx = tb.x + Math.cos(ang) * rr; ty = tb.y + Math.sin(ang) * rr;
      guardHome = { x: tb.x, y: tb.y };
    } else if (r.x == null || r.y == null) {
      g.msg(owner, t('Rally point is unreachable — {name} stops here.', { name: UNITS[u.type].name }), 'warn', u.x, u.y);
      return;
    } else {
      note = t('The guarded building is gone — moving to its last position.');
    }
  } else if (r.type === 'army') {
    const a = g.armyById(r.armyId);
    if (a) {
      tx = a.x; ty = a.y;
      const goal = rallyResolveGoal(g, u, tx, ty);
      if (goal.stop) { g.msg(owner, t('Rally point is unreachable — {name} stops here.', { name: UNITS[u.type].name }), 'warn', u.x, u.y); return; }
      if (goal.ok) {
        u.order = { type: 'joinArmy', armyId: a.id, x: goal.x, y: goal.y, rally: true };
        u.dest = { x: goal.x, y: goal.y };
        u.combatTarget = 0; u.targetId = 0; u.taskPhase = null; u.working = false; u.huntId = 0;
        u.path = []; u.pathIdx = 0; u.stuckT = 0; u.pathPending = false;
        g.requestPath(u, goal.x, goal.y);
        return;
      }
      tx = goal.x; ty = goal.y;
      guardHome = { x: tx, y: ty };
    } else {
      if (r.x == null || r.y == null) { g.msg(owner, t('Rally point is unreachable — {name} stops here.', { name: UNITS[u.type].name }), 'warn', u.x, u.y); return; }
      tx = r.x; ty = r.y; guardHome = { x: tx, y: ty };
      note = t('Army no longer exists — moving to its last position.');
    }
  } else if (r.type === 'defend') {
    guardHome = { x: r.x, y: r.y };
  }
  if (tx == null || ty == null) { g.msg(owner, t('Rally point is unreachable — {name} stops here.', { name: UNITS[u.type].name }), 'warn', u.x, u.y); return; }
  const wantGuard = r.type === 'defend' || r.type === 'guard' || r.type === 'army';
  rallyStartMove(g, u, tx, ty, wantGuard ? { guard: true, homeX: guardHome ? guardHome.x : null, homeY: guardHome ? guardHome.y : null, note } : { note });
}

// Movement failed for a rally move order: try the nearest reachable tile, otherwise stop with a warning.
function rallyNoPathFallback(g, u, ord) {
  if (!ord.rally || ord.rallyGaveUp) return false;
  ord.rallyGaveUp = true;
  const cost = u.isShip ? g.costShip : g.landCostFor(u.owner);
  const tx = clamp(Math.floor(ord.x / TS), 0, g.w - 1), ty = clamp(Math.floor(ord.y / TS), 0, g.h - 1);
  const stx = clamp(Math.floor(u.x / TS), 0, g.w - 1), sty = clamp(Math.floor(u.y / TS), 0, g.h - 1);
  const st = g.paths.nearestPassable(cost, g.gateOwner, u.owner, stx, sty, 4);
  const alt = st ? g.paths.reachableGoal(cost, g.gateOwner, u.owner, st.x, st.y, tx, ty) : null;
  if (alt) {
    const ax = (alt.x + 0.5) * TS, ay = (alt.y + 0.5) * TS;
    if (Math.hypot(ax - u.x, ay - u.y) > TS * 1.2) {
      ord.x = ax; ord.y = ay; ord.cx = ax; ord.cy = ay; u.dest = { x: ax, y: ay };
      u.noPathT = 0; u.repathT = 0; u.path = []; u.pathPending = false;
      g.msg(u.owner, t('Rally point is unreachable — moving to the nearest reachable spot.'), 'warn', u.x, u.y);
      g.requestPath(u, ax, ay);
      return true;
    }
  }
  g.msg(u.owner, t('Rally point is unreachable — {name} stops here.', { name: UNITS[u.type].name }), 'warn', u.x, u.y);
  return false;
}

function armyUnreachable(g, u, ord) {
  if (ord.rally && !ord.rallyGaveUp) {
    ord.rallyGaveUp = true;
    g.msg(u.owner, t('Army is unreachable — {name} stops here.', { name: UNITS[u.type].name }), 'warn', u.x, u.y);
  }
  return false;
}

// ------------------------------------------------------------------ path queue helpers
function tileCostAt(g, cost, px, py) {
  const tx = clamp(Math.floor(px / TS), 0, g.w - 1), ty = clamp(Math.floor(py / TS), 0, g.h - 1);
  return cost[ty * g.w + tx];
}
// Cost of a straight movement segment on a cost grid (same units as A*: tile cost * tiles travelled).
function segmentCost(cost, g, x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0);
  if (d < 1e-6) return 0;
  const steps = Math.max(1, Math.ceil(d / (TS * 0.5)));
  let c = 0;
  for (let k = 1; k <= steps; k++) {
    const t = k / steps;
    c += tileCostAt(g, cost, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
  }
  return c * (d / TS / steps);
}
function pointBlocked(g, cost, pid, px, py) {
  const tx = clamp(Math.floor(px / TS), 0, g.w - 1), ty = clamp(Math.floor(py / TS), 0, g.h - 1);
  const i = ty * g.w + tx;
  if (cost[i] <= 0) return true;
  const gt = g.gateOwner[i];
  return !!(gt && gt !== pid + 1);
}
// True when any tile on the unit's remaining smoothed route is now blocked, closed or closed by a gate.
function remainingPathBlocked(g, cost, pid, u, pts, fromIdx) {
  let x0 = u.x, y0 = u.y;
  for (let k = fromIdx; k < pts.length; k++) {
    const x1 = pts[k].x, y1 = pts[k].y;
    const d = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(d / (TS * 0.4)));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      if (pointBlocked(g, cost, pid, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return true;
    }
    x0 = x1; y0 = y1;
  }
  return false;
}
function remainingPathCost(g, cost, u, pts, fromIdx) {
  let c = 0, x0 = u.x, y0 = u.y;
  for (let k = fromIdx; k < pts.length; k++) {
    c += segmentCost(cost, g, x0, y0, pts[k].x, pts[k].y);
    x0 = pts[k].x; y0 = pts[k].y;
  }
  return c;
}
// Military and group orders replan whenever roads or borders change near their route. Villagers, builders and
// repairers already request a fresh road-aware path for every trip and replan only when their route becomes invalid.
const REPLAN_FAST = { move: 1, attackMove: 1, patrol: 1, joinArmy: 1, load: 1 };
const REPLAN_ALL = { move: 1, attackMove: 1, patrol: 1, joinArmy: 1, load: 1, gather: 1, build: 1, repair: 1 };
// After roads or borders changed, queue a replan for moving units whose fixed destination route is blocked
// or lies near the changed area. processPathQueue compares the new route with the remaining old route.
function scanForReplans(g) {
  const rect = g.routeDirty || { x0: 0, y0: 0, x1: g.w - 1, y1: g.h - 1 };
  const m = 6 * TS;
  const rx0 = rect.x0 * TS - m, ry0 = rect.y0 * TS - m, rx1 = (rect.x1 + 1) * TS + m, ry1 = (rect.y1 + 1) * TS + m;
  for (const u of g.units) {
    if (u.dead || u.garrison || u.isShip) continue;
    if (!u.path || !u.path.length || u.pathPending) continue;
    if (u.routeEpoch === g.routeEpoch) continue;
    const ord = u.order;
    if (!ord || !REPLAN_ALL[ord.type] || u.combatTarget) { u.routeEpoch = g.routeEpoch; continue; }
    if (u.pathGoalX == null || u.pathGoalY == null) { u.routeEpoch = g.routeEpoch; continue; }
    if (g.pathQueue.length >= 380) { u.routeEpoch = g.routeEpoch; continue; }
    const grid = g.pathGridFor(u);
    const oldInvalid = remainingPathBlocked(g, grid.arr, u.owner, u, u.path, u.pathIdx);
    if (!oldInvalid && !REPLAN_FAST[ord.type]) { u.routeEpoch = g.routeEpoch; continue; }
    let near = oldInvalid;
    if (!near) {
      let bx0 = u.x, by0 = u.y, bx1 = u.x, by1 = u.y;
      for (let k = u.pathIdx; k < u.path.length; k++) {
        const p = u.path[k];
        if (p.x < bx0) bx0 = p.x; if (p.x > bx1) bx1 = p.x;
        if (p.y < by0) by0 = p.y; if (p.y > by1) by1 = p.y;
      }
      near = bx1 >= rx0 && bx0 <= rx1 && by1 >= ry0 && by0 <= ry1;
    }
    if (!near) { u.routeEpoch = g.routeEpoch; continue; }
    const oldCost = oldInvalid ? 0 : remainingPathCost(g, grid.arr, u, u.path, u.pathIdx);
    g.requestPath(u, u.pathGoalX, u.pathGoalY);
    const req = g.pathQueue[g.pathQueue.length - 1];
    if (req && req.u === u) { req.replan = true; req.oldCost = oldCost; req.oldInvalid = oldInvalid; }
    else u.routeEpoch = g.routeEpoch;
  }
}

// ------------------------------------------------------------------ path queue
function processPathQueue(g) {
  if (g.routeScanEpoch !== g.routeEpoch) {
    g.routeScanEpoch = g.routeEpoch;
    scanForReplans(g);
    g.routeDirty = null;
  }
  const queue = g.pathQueue;
  if (!queue.length) return;
  const pf = g.paths;
  const keep = [];
  let count = 0;
  for (let qi = 0; qi < queue.length; qi++) {
    const req = queue[qi];
    const u = req.u;
    if (!u || u.dead || u.pathReqId !== req.reqId) continue;
    if (count >= 8) { keep.push(req); continue; }
    count++;
    const owner = req.owner != null ? req.owner : u.owner;
    const cls = req.cls || g.pathClassFor(u);
    const grid = req.ship ? g.pathGrid(owner, 'naval') : g.pathGrid(owner, cls);
    const cost = grid.arr;
    let sx = req.sx, sy = req.sy;
    const curX = clamp(Math.floor(u.x / TS), 0, g.w - 1), curY = clamp(Math.floor(u.y / TS), 0, g.h - 1);
    if (Math.abs(curX - sx) + Math.abs(curY - sy) > 2) {
      const st = pf.nearestPassable(cost, g.gateOwner, u.owner, curX, curY, 3);
      if (st) { sx = st.x; sy = st.y; }
    }
    let tiles = pf.find(cost, g.gateOwner, u.owner, sx, sy, req.gx, req.gy, 20000, grid.minCost);
    let altGoal = null;
    if (!tiles || tiles.length === 0) {
      // Goal tile is unreachable (for example a passable pocket behind trees): aim for the nearest reachable tile instead.
      const fx = clamp(Math.floor(req.finalX / TS), 0, g.w - 1), fy = clamp(Math.floor(req.finalY / TS), 0, g.h - 1);
      const alt = pf.reachableGoal(cost, g.gateOwner, u.owner, sx, sy, fx, fy);
      if (alt && (alt.x !== req.gx || alt.y !== req.gy)) {
        tiles = pf.find(cost, g.gateOwner, u.owner, sx, sy, alt.x, alt.y, 20000, grid.minCost);
        if (tiles && tiles.length) altGoal = alt;
      }
    }
    u.pathPending = false;
    if (!tiles || tiles.length === 0) {
      if (req.replan && !req.oldInvalid) { u.pathEpoch = g.pathEpoch; u.routeEpoch = g.routeEpoch; continue; }
      u.path = []; u.noPathT = 1.2; continue;
    }
    // Path smoothing (string pulling), but only when the shortcut is not more expensive than the tiles it
    // replaces, so a unit keeps to a road instead of cutting the corner across grass.
    const pref = new Float32Array(tiles.length);
    for (let k = 1; k < tiles.length; k++) {
      const a = tiles[k - 1], b = tiles[k];
      const ax = a % g.w, ay = (a / g.w) | 0, bx = b % g.w, by = (b / g.w) | 0;
      const step = (ax !== bx && ay !== by) ? 1.41421356 : 1;
      pref[k] = pref[k - 1] + cost[b] * step;
    }
    const pts = [];
    let i = 0;
    while (i < tiles.length - 1) {
      let far = i + 1;
      const cx = tiles[i] % g.w, cy = (tiles[i] / g.w) | 0;
      for (let j = Math.min(tiles.length - 1, i + 28); j > i + 1; j--) {
        const tx = tiles[j] % g.w, ty = (tiles[j] / g.w) | 0;
        if (!pf.lineClear(cost, g.gateOwner, u.owner, cx, cy, tx, ty)) continue;
        const straight = segmentCost(cost, g, (cx + 0.5) * TS, (cy + 0.5) * TS, (tx + 0.5) * TS, (ty + 0.5) * TS);
        if (straight <= (pref[j] - pref[i]) + 0.02) { far = j; break; }
      }
      const tx = tiles[far] % g.w, ty = (tiles[far] / g.w) | 0;
      pts.push({ x: (tx + 0.5) * TS, y: (ty + 0.5) * TS });
      i = far;
    }
    const last = tiles[tiles.length - 1];
    const lx = last % g.w, ly = (last / g.w) | 0;
    const ftx = clamp(Math.floor(req.finalX / TS), 0, g.w - 1), fty = clamp(Math.floor(req.finalY / TS), 0, g.h - 1);
    if (ftx === lx && fty === ly) pts.push({ x: req.finalX, y: req.finalY });
    else if (!pts.length) pts.push({ x: (lx + 0.5) * TS, y: (ly + 0.5) * TS });
    // Replan hysteresis: keep the current valid route unless the new one is clearly cheaper.
    if (req.replan && !req.oldInvalid && req.oldCost > 0) {
      let nc = 0, ax = u.x, ay = u.y;
      for (const pt of pts) { nc += segmentCost(cost, g, ax, ay, pt.x, pt.y); ax = pt.x; ay = pt.y; }
      if (nc >= req.oldCost * (1 - PATH_RULES.switchMargin)) {
        u.pathEpoch = g.pathEpoch; u.routeEpoch = g.routeEpoch;
        continue;
      }
    }
    // A ship ordered across land or to another sea sails to the closest water tile it can reach and stops there.
    if (altGoal && req.ship) {
      const ord = u.order;
      if (ord && (ord.type === 'move' || ord.type === 'attackMove')) {
        const ax = (altGoal.x + 0.5) * TS, ay = (altGoal.y + 0.5) * TS;
        ord.x = ax; ord.y = ay; ord.cx = ax; ord.cy = ay;
        u.dest = { x: ax, y: ay };
        u.pathGoalX = ax; u.pathGoalY = ay;
      }
    }
    u.path = pts; u.pathIdx = 0; u.stuckT = 0; u.lastX = u.x; u.lastY = u.y;
    u.pathEpoch = g.pathEpoch; u.routeEpoch = g.routeEpoch;
  }
  g.pathQueue = keep;
  void SHIP_TYPES;
}

// ------------------------------------------------------------------ movement helpers
// Land units move faster on a road tile of their own realm (roadAt stores owner + 1; 0 = no road).
function roadMult(g, u) {
  if (u.isShip || u.owner == null || !g.roadAt || g.roadAt.length !== g.w * g.h) return 1;
  const i = clamp(Math.floor(u.y / TS), 0, g.h - 1) * g.w + clamp(Math.floor(u.x / TS), 0, g.w - 1);
  return g.roadAt[i] === u.owner + 1 ? (BALANCE.roadSpeed || 1) : 1;
}
function advanceAlongPath(g, u, dt) {
  if (!u.path || u.pathIdx >= u.path.length) return 'nopath';
  const cost = u.isShip ? g.costShip : g.landCostFor(u.owner);
  let remaining = u.speed * roadMult(g, u) * dt;
  let guard = 0;
  while (remaining > 0 && u.pathIdx < u.path.length && guard++ < 10) {
    const wp = u.path[u.pathIdx];
    const dx = wp.x - u.x, dy = wp.y - u.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.01) { u.pathIdx++; continue; }
    const step = Math.min(remaining, d);
    const nx = u.x + (dx / d) * step, ny = u.y + (dy / d) * step;
    const tx = clamp(Math.floor(nx / TS), 0, g.w - 1), ty = clamp(Math.floor(ny / TS), 0, g.h - 1);
    const ti = ty * g.w + tx;
    const gt = g.gateOwner[ti];
    // A unit standing on land that just became closed (a peace treaty) may still walk out to open land.
    const curI = clamp(Math.floor(u.y / TS), 0, g.h - 1) * g.w + clamp(Math.floor(u.x / TS), 0, g.w - 1);
    const escaping = cost[curI] <= 0 && g.costLand[curI] > 0;
    if ((!escaping && cost[ti] <= 0) || (gt && gt !== u.owner + 1)) return 'blocked';
    u.facing = Math.atan2(dy, dx);
    u.x = nx; u.y = ny; remaining -= step;
    if (step >= d - 0.001) u.pathIdx++;
  }
  if (u.pathIdx >= u.path.length) { u.path = []; u.pathIdx = 0; return 'arrived'; }
  return 'moving';
}

function advanceAndFollow(g, u, dt, destX, destY) {
  const r = advanceAlongPath(g, u, dt);
  u.stuckT += dt;
  if (u.stuckT > 1.2) {
    if (Math.hypot(u.x - u.lastX, u.y - u.lastY) < 5) {
      u.path = []; u.pathPending = false; u.repathT = 0;
      if (u.pathReqId) u.pathReqId = 0;
    }
    u.stuckT = 0; u.lastX = u.x; u.lastY = u.y;
  }
  if (r === 'blocked' || (r === 'arrived' && dist(u.x, u.y, destX, destY) > 24)) {
    u.path = []; u.pathIdx = 0; u.repathT = 0;
  }
  return r;
}

function moveDirect(g, u, dx, dy, dt) {
  const d = Math.hypot(dx, dy);
  if (d < 0.001) return true;
  const step = Math.min(d, u.speed * roadMult(g, u) * dt);
  const nx = u.x + (dx / d) * step, ny = u.y + (dy / d) * step;
  const tx = clamp(Math.floor(nx / TS), 0, g.w - 1), ty = clamp(Math.floor(ny / TS), 0, g.h - 1);
  const ti = ty * g.w + tx;
  const gt = g.gateOwner[ti];
  const cost = u.isShip ? g.costShip : g.landCostFor(u.owner);
  const curI = clamp(Math.floor(u.y / TS), 0, g.h - 1) * g.w + clamp(Math.floor(u.x / TS), 0, g.w - 1);
  const escaping = cost[curI] <= 0 && g.costLand[curI] > 0;
  if ((!escaping && cost[ti] <= 0) || (gt && gt !== u.owner + 1)) return false;
  u.facing = Math.atan2(dy, dx);
  u.x = nx; u.y = ny;
  return true;
}

// A formation slot can be unreachable even when the group destination is fine; retry once at the centre.
function fallbackToCentre(g, u, ord) {
  if (ord.cx == null || ord.cy == null) return false;
  const tx = ord.cx, ty = ord.cy;
  ord.cx = null; ord.cy = null;
  if (Math.abs(ord.x - tx) < 2 && Math.abs(ord.y - ty) < 2) return false;
  ord.x = tx; ord.y = ty; u.dest = { x: tx, y: ty };
  u.noPathT = 0; u.repathT = 0.5;
  g.requestPath(u, tx, ty);
  return true;
}

function handleOrderMovement(g, u, dt) {
  const ord = u.order;
  if (ord.type === 'move' || ord.type === 'attackMove') {
    const d = dist(u.x, u.y, ord.x, ord.y);
    if (d <= 12) {
      u.order = { type: 'idle' }; u.homeX = u.x; u.homeY = u.y; u.path = []; u.pathPending = false;
      if (ord.rallyThen === 'guard') {
        u.stance = 'guard';
        if (ord.rallyHomeX != null && ord.rallyHomeY != null) { u.homeX = ord.rallyHomeX; u.homeY = ord.rallyHomeY; }
      }
      return;
    }
    if (u.path.length || u.pathPending) {
      advanceAndFollow(g, u, dt, ord.x, ord.y);
      if (!u.path.length && !u.pathPending && dist(u.x, u.y, ord.x, ord.y) > 16 && u.repathT <= 0) {
        if (u.noPathT > 0) {
          if (fallbackToCentre(g, u, ord)) return;
          if (rallyNoPathFallback(g, u, ord)) return;
          u.order = { type: 'idle' }; u.homeX = u.x; u.homeY = u.y; return;
        }
        g.requestPath(u, ord.x, ord.y); u.repathT = 0.5;
      }
    } else if (u.repathT <= 0) {
      if (u.noPathT > 0) {
        if (fallbackToCentre(g, u, ord)) return;
        if (rallyNoPathFallback(g, u, ord)) return;
        u.order = { type: 'idle' }; u.homeX = u.x; u.homeY = u.y; return;
      }
      g.requestPath(u, ord.x, ord.y); u.repathT = 0.5;
    }
    return;
  }
  if (ord.type === 'joinArmy') {
    const a = ord.armyId ? g.armyById(ord.armyId) : null;
    if (!a) {
      // army was disbanded or wiped out: continue to its last known position
      if (!ord.goneNote) { ord.goneNote = true; g.msg(u.owner, t('Army no longer exists — moving to its last position.'), 'warn', u.x, u.y); }
      ord.type = 'move'; ord.rallyThen = 'guard'; ord.rallyHomeX = ord.x; ord.rallyHomeY = ord.y; ord.cx = ord.x; ord.cy = ord.y;
      return;
    }
    ord.x = a.x; ord.y = a.y;
    if (dist(u.x, u.y, a.x, a.y) <= 3.4 * TS) {
      if (!a.units.includes(u.id)) a.units.push(u.id);
      u.order = { type: 'idle' }; u.homeX = u.x; u.homeY = u.y; u.path = []; u.pathPending = false; u.stance = 'guard';
      return;
    }
    if (u.path.length || u.pathPending) {
      advanceAndFollow(g, u, dt, a.x, a.y);
      if (!u.path.length && !u.pathPending && dist(u.x, u.y, a.x, a.y) > 24 && u.repathT <= 0) {
        if (u.noPathT > 0) {
          if (!armyUnreachable(g, u, ord)) { u.order = { type: 'idle' }; u.homeX = u.x; u.homeY = u.y; }
          return;
        }
        g.requestPath(u, a.x, a.y); u.repathT = 0.5;
      }
    } else if (u.repathT <= 0) {
      if (u.noPathT > 0) {
        if (!armyUnreachable(g, u, ord)) { u.order = { type: 'idle' }; u.homeX = u.x; u.homeY = u.y; }
        return;
      }
      g.requestPath(u, a.x, a.y); u.repathT = 0.5;
    }
    return;
  }
  if (ord.type === 'patrol') {
    const tx = ord.going ? ord.bx : ord.ax, ty = ord.going ? ord.by : ord.ay;
    if (dist(u.x, u.y, tx, ty) < 22) { ord.going = !ord.going; u.path = []; u.pathPending = false; u.repathT = 0; return; }
    if (!u.path.length && !u.pathPending && u.repathT <= 0) { g.requestPath(u, tx, ty); u.repathT = 0.45; }
    if (u.path.length || u.pathPending) advanceAndFollow(g, u, dt, tx, ty);
  }
}

// ------------------------------------------------------------------ targeting & damage
function canTarget(g, u, t) {
  if (!t || t.dead) return false;
  if (t.kind === 'unit') return t.owner != null && g.isEnemy(u.owner, t.owner) && !t.garrison;
  if (t.kind === 'building') return t.owner != null && g.isEnemy(u.owner, t.owner);
  if (t.kind === 'animal') return true;
  return false;
}

function targetRadius(t) {
  if (t.kind === 'building') return t.size * TS * 0.45;
  return t.radius || 8;
}

function inRange(g, u, t) {
  const tr = targetRadius(t);
  const d = dist(u.x, u.y, t.x, t.y) - tr;
  if (u.range > 0) {
    if (d > u.range) return false;
    if (u.minRange && d < u.minRange) return false;
    return true;
  }
  return d <= u.radius + 22;
}

export function computeDamage(g, attacker, target, kind) {
  const isB = target.kind === 'building';
  let raw = (isB && attacker.buildingAtk) ? attacker.buildingAtk : attacker.atk;
  let bonus = 1;
  const atkDef = UNITS[attacker.type];
  if (target.kind === 'unit' && atkDef && atkDef.bonus) bonus = atkDef.bonus[UNITS[target.type].cls] || 1;
  else if (isB && atkDef && atkDef.bonus && atkDef.bonus.building) bonus = atkDef.bonus.building;
  else if (target.kind === 'animal') bonus = atkDef && attacker.type === 'villager' ? 3 : 1;
  let armor = 0;
  if (target.kind === 'unit' || target.kind === 'building') armor = kind === 'ranged' ? target.armorR : target.armorM;
  return Math.max(1, Math.round(raw * bonus - armor));
}

function applyDamage(g, target, dmg, attacker, kind) {
  if (!target || target.dead) return;
  if (target.kind === 'unit') {
    target.hp -= dmg;
    target.lastHitT = g.time;
    if (attacker && attacker.owner != null) target.lastAttackerOwner = attacker.owner;
    if (target.hp <= 0) {
      const aOwn = attacker ? attacker.owner : null;
      if (aOwn != null && aOwn !== target.owner) g.players[aOwn].stats.killed++;
      g.removeUnit(target);
    } else if (target.type === 'villager') {
      target.fleeT = 2.4;
    }
  } else if (target.kind === 'building') {
    target.hp -= dmg;
    target.hitT = 0.25;
    target.lastHitT = g.time;
    if (target.hp <= 0) {
      if (attacker && attacker.owner != null && attacker.owner !== target.owner) g.players[attacker.owner].stats.razed++;
      g.removeBuilding(target, true);
    }
  } else if (target.kind === 'animal') {
    target.hp -= dmg;
    if (attacker && attacker.owner != null) target.engagedBy = attacker.owner;
    if (target.hp <= 0) killAnimal(g, target, attacker);
  }
}

function killAnimal(g, a, attacker) {
  if (a.dead) return;
  a.dead = true;
  const def = ANIMALS[a.atype];
  const idx = g.animals.indexOf(a);
  if (idx >= 0) g.animals.splice(idx, 1);
  g.byId.delete(a.id);
  const tx = clamp(Math.floor(a.x / TS), 0, g.w - 1), ty = clamp(Math.floor(a.y / TS), 0, g.h - 1);
  // Carcass becomes a gatherable food resource (not tile-aligned, does not block)
  const c = g.addResource('carcass', tx, ty, def.food, true, a.x, a.y);
  c.fromAnimal = a.id;
  for (const u of g.units) {
    if (u.order && u.order.type === 'gather' && u.order.targetId === a.id) {
      u.order.targetId = c.id; u.targetId = c.id; u.resType = 'food'; u.taskPhase = 'toRes';
      u.huntId = 0; u.combatTarget = 0; u.path = []; u.pathPending = false;
      if (!u.isShip) g.requestPath(u, c.x, c.y);
    }
  }
  void attacker;
}

function findEnemyTarget(g, u) {
  const def = UNITS[u.type];
  if (def.atk <= 0) return null;
  const range = def.range > 0 ? Math.max(def.range + 60, AGGRO()) : AGGRO();
  let best = null, bestScore = 1e18;
  const check = (t, prio) => {
    if (!t || t.dead) return;
    const d = dist(u.x, u.y, t.x, t.y);
    const extra = t.kind === 'building' ? t.size * TS * 0.5 : 10;
    if (d > range + extra) return;
    if (!g.isVisiblePx(u.owner, t.x, t.y)) return;
    if (u.stance === 'guard' && dist(t.x, t.y, u.homeX, u.homeY) > 250) return;
    const score = d + prio;
    if (score < bestScore) { bestScore = score; best = t; }
  };
  g.hash.query(u.x, u.y, range + 20, (o) => {
    if (o.owner === u.owner || !g.isEnemy(u.owner, o.owner) || o.garrison) return;
    const cls = UNITS[o.type].cls;
    check(o, cls === 'villager' || cls === 'trade' ? 130 : cls === 'siege' ? 20 : 0);
  });
  const siege = def.cls === 'siege';
  if (def.range === 0 || siege) {
    for (const b of g.buildings) {
      if (b.owner === u.owner || !g.isEnemy(u.owner, b.owner)) continue;
      const prio = siege ? -45 : 170;
      if (siege && (b.type === 'palisade' || b.type === 'stone_wall' || b.type === 'gate')) {
        // siege ignores walls while other targets are near
      }
      check(b, prio);
    }
  }
  // Ships stay on their naval orders: land animals on the shore are no target for a warship.
  if (!u.isShip) {
    for (const a of g.animals) {
      if (a.dead) continue;
      if (ANIMALS[a.atype].aggressive || a.engagedBy != null) check(a, 100);
    }
  }
  return best;
}

function faceTarget(u, t) { u.facing = Math.atan2(t.y - u.y, t.x - u.x); }

function makeProjectile(g, src, target, opts = {}) {
  const p = g.projPool.pop() || {};
  p.kind = 'proj';
  p.ptype = opts.ptype || 'arrow';
  p.sx = src.x; p.sy = src.y; p.x = src.x; p.y = src.y;
  p.tx = target.x; p.ty = target.y;
  p.targetId = target.id || 0;
  p.ground = p.ptype === 'boulder';
  p.t = 0;
  const speed = p.ptype === 'boulder' ? 230 : p.ptype === 'ballista' ? 460 : p.ptype === 'arrow' ? 400 : 430;
  const d = dist(src.x, src.y, target.x, target.y);
  p.dur = Math.max(0.14, d / speed);
  p.owner = src.owner;
  p.srcType = src.srcType || null;
  p.atk = src.atk;
  p.buildingAtk = src.buildingAtk || 0;
  p.splash = opts.splash || 0;
  p.arc = p.ptype === 'boulder' ? 70 : 16;
  p.bonus = opts.bonus || null;
  p.dead = false;
  g.projectiles.push(p);
  return p;
}

function attackTarget(g, u, t) {
  if (u.cd > 0) return;
  const def = UNITS[u.type];
  faceTarget(u, t);
  u.cd = u.reload * (0.92 + 0.16 * g.rng.next());
  if (u.range > 0 || def.projectile) {
    makeProjectile(g, { x: u.x, y: u.y - 8, owner: u.owner, atk: u.atk, buildingAtk: u.buildingAtk, srcType: u.type },
      t, { ptype: def.projectile || 'arrow', splash: def.splash || 0, bonus: def.bonus || null });
  } else {
    const dmg = computeDamage(g, u, t, 'melee');
    applyDamage(g, t, dmg, u, 'melee');
    g.spawnEffect('slash', (u.x + t.x) / 2, (u.y + t.y) / 2, { color: g.players[u.owner].color.light, dur: 0.22 });
  }
}

function engage(g, u, t, dt) {
  const d = dist(u.x, u.y, t.x, t.y);
  if (inRange(g, u, t)) {
    u.path = []; u.pathIdx = 0; u.pathPending = false;
    attackTarget(g, u, t);
    return;
  }
  // Ranged units too close: step back
  if (u.range > 0 && u.minRange && d < u.minRange) {
    const ang = Math.atan2(u.y - t.y, u.x - t.x);
    moveDirect(g, u, Math.cos(ang) * 40, Math.sin(ang) * 40, dt);
    return;
  }
  if (!u.path.length && !u.pathPending && u.repathT <= 0 && u.noPathT <= 0) {
    g.requestPath(u, t.x, t.y); u.repathT = 0.4; u.chasing = true;
  }
  if (u.path.length || u.pathPending) advanceAndFollow(g, u, dt, t.x, t.y);
}

// Walk to an own transport ship and board it. Soldiers and villagers share this order.
function updateLoadOrder(g, u, dt) {
  const sh = g.byId.get(u.order.targetId);
  if (!sh || sh.dead || sh.kind !== 'unit' || !UNITS[sh.type].capacity || sh.owner !== u.owner) {
    u.order = { type: 'idle' }; return;
  }
  const d = dist(u.x, u.y, sh.x, sh.y);
  if (d <= sh.radius + u.radius + 28) {
    if (sh.cargo.length < UNITS[sh.type].capacity) {
      sh.cargo.push(u.id); u.garrison = sh.id; u.path = []; u.order = { type: 'idle' }; u.combatTarget = 0;
      u.working = false; if (u.type === 'villager') u.fleeT = 0;
    }
    return;
  }
  u.working = false;
  if (!u.path.length && !u.pathPending && u.repathT <= 0) { g.requestPath(u, sh.x, sh.y); u.repathT = 0.5; }
  if (u.path.length || u.pathPending) advanceAndFollow(g, u, dt, sh.x, sh.y);
}

function updateCombatUnit(g, u, dt) {
  const def = UNITS[u.type];
  const ord = u.order;
  // Boarding a transport ship
  if (ord.type === 'load') { updateLoadOrder(g, u, dt); return; }
  // Walking into a tower or castle garrison
  if (ord.type === 'enter') { updateEnterGarrison(g, u, dt); return; }
  // Transport ships do not fight
  if (def.capacity && !def.atk) {
    if (ord.type === 'unload') { unloadTransport(g, u); return; }
    if (ord.type === 'move' || ord.type === 'attackMove' || ord.type === 'patrol') handleOrderMovement(g, u, dt);
    return;
  }
  // Explicit attack order
  if (ord.type === 'attack') {
    const t = g.byId.get(ord.targetId);
    if (!t || t.dead || !canTarget(g, u, t)) {
      u.combatTarget = 0; u.order = { type: 'idle' }; u.homeX = u.x; u.homeY = u.y; u.path = [];
    } else if (def.atk > 0) {
      u.combatTarget = t.id;
      engage(g, u, t, dt);
      return;
    }
  }
  // Automatic target acquisition
  let target = g.byId.get(u.combatTarget);
  if (target && (target.dead || !canTarget(g, u, target))) { target = null; u.combatTarget = 0; }
  if (target && u.stance === 'guard' && dist(target.x, target.y, u.homeX, u.homeY) > 260) { target = null; u.combatTarget = 0; }
  if (target && u.stance === 'aggressive' && ord.type === 'idle' && dist(target.x, target.y, u.homeX, u.homeY) > 320) { target = null; u.combatTarget = 0; }
  if (!target && u.stance !== 'hold' && def.atk > 0) {
    target = findEnemyTarget(g, u);
    if (target) u.combatTarget = target.id;
  }
  if (target && def.atk > 0) {
    if (u.stance === 'hold' && ord.type !== 'attack') {
      if (inRange(g, u, target)) attackTarget(g, u, target);
      else u.combatTarget = 0;
      return;
    }
    engage(g, u, target, dt);
    return;
  }
  if (!target && u.combatTarget) u.combatTarget = 0;
  handleOrderMovement(g, u, dt);
}

function unloadTransport(g, sh) {
  if (!sh.cargo.length) { sh.order = { type: 'idle' }; return; }
  const spots = [];
  // Optional beachhead (ax, ay): the walkable land mass that contains this point. Troops then go ashore
  // only on that land mass, so a ship in a narrow channel cannot drop them on the opposite bank.
  let shoreMask = null;
  if (sh.order && sh.order.ax != null && sh.order.ay != null) {
    const w = g.w, h = g.h;
    const px = clamp(Math.floor(sh.order.ax / TS), 0, w - 1), py = clamp(Math.floor(sh.order.ay / TS), 0, h - 1);
    const st = g.paths.nearestPassable(g.costLand, g.gateOwner, sh.owner, px, py, 3);
    if (st) {
      shoreMask = new Uint8Array(w * h);
      const q = [st.y * w + st.x]; shoreMask[q[0]] = 1;
      for (let qi = 0; qi < q.length && q.length < 900; qi++) {
        const c = q[qi], cx = c % w, cy = (c / w) | 0;
        for (let k = 0; k < 4; k++) {
          const nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = cy + (k === 2 ? 1 : k === 3 ? -1 : 0);
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const ni = ny * w + nx;
          if (shoreMask[ni] || g.costLand[ni] <= 0 || g.gateOwner[ni]) continue;
          shoreMask[ni] = 1; q.push(ni);
        }
      }
    }
  }
  // find walkable land near the ship (on the chosen beachhead when one is named)
  for (let r = 1; r <= 14 && spots.length < sh.cargo.length; r++) {
    for (let dy = -r; dy <= r && spots.length < sh.cargo.length; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const tx = Math.floor(sh.x / TS) + dx, ty = Math.floor(sh.y / TS) + dy;
      if (tx < 0 || ty < 0 || tx >= g.w || ty >= g.h) continue;
      const i = ty * g.w + tx;
      if (g.costLand[i] > 0 && !g.gateOwner[i] && (!shoreMask || shoreMask[i])) spots.push({ x: (tx + 0.5) * TS, y: (ty + 0.5) * TS });
    }
  }
  if (!spots.length) { g.msg(sh.owner, t('No shore nearby to unload.'), 'warn'); sh.order = { type: 'idle' }; return; }
  const ids = sh.cargo.slice();
  sh.cargo.length = 0;
  for (const id of ids) {
    const cu = g.byId.get(id);
    if (!cu || cu.dead) continue;
    const sp = spots.pop() || spots[0];
    cu.x = sp.x + g.rng.range(-8, 8); cu.y = sp.y + g.rng.range(-8, 8);
    cu.garrison = 0; cu.order = { type: 'idle' }; cu.path = []; cu.pathPending = false; cu.combatTarget = 0;
  }
  sh.order = { type: 'idle' };
  void r0;
}

// ------------------------------------------------------------------ villagers & gathering
function carryCap(g, u) { return Math.max(1, Math.round(BALANCE.baseCarry * g.players[u.owner].bonus.carry)); }

function nearestDropoffFor(g, u, res) {
  let best = null, bd = 1e18;
  for (const b of g.buildings) {
    if (b.owner !== u.owner || !b.done) continue;
    const def = BUILDINGS[b.type];
    if (!def.dropoff || !def.dropoff.includes(res)) continue;
    const isDock = b.type === 'dock';
    if (u.isShip !== isDock) continue;
    const d = dist2(u.x, u.y, b.x, b.y);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

function canShoreFishTile(g, e) {
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const x = e.tx + dx, y = e.ty + dy;
    if (x < 1 || y < 1 || x >= g.w - 1 || y >= g.h - 1) continue;
    const t = g.terrain[y * g.w + x];
    if (t !== T.WATER && t !== T.MOUNTAIN) return true;
  }
  return false;
}

// Land resources behind water (or in a sealed pocket) must not attract workers from another island.
function nearOwnLand(geo, w, h, x, y) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    if (geo.land[ny * w + nx]) return true;
  }
  return false;
}

export function findNearestResource(g, u, resType, maxTiles = 48) {
  let best = null, bd = 1e18;
  const ship = u.isShip;
  let geo = null;
  if (!ship) {
    let tc = null;
    for (const b of g.buildings) if (b.owner === u.owner && b.type === 'town_center' && b.done) { tc = b; break; }
    if (tc) {
      geo = navalGeo(g, u.owner, tc);
      const ui = clamp(Math.floor(u.y / TS), 0, g.h - 1) * g.w + clamp(Math.floor(u.x / TS), 0, g.w - 1);
      if (!geo.land[ui]) geo = null; // worker is away from the home land mass: do not filter
    }
  }
  for (const e of g.resources) {
    if (e.dead || e.amount <= 0) continue;
    const info = RESOURCE_INFO[e.rtype];
    if (!info || info.res !== resType) continue;
    if (ship && e.rtype !== 'fish') continue;
    if (e.rtype === 'fish' && !ship && !canShoreFishTile(g, e)) continue;
    if (!ship) {
      if (g.tileClosedTo(u.owner, e.tx, e.ty)) continue; // do not send workers across a peaceful border
      // never send villagers into another realm at all: a peace treaty would strand them inside
      const no = g.nationOwnerAt ? g.nationOwnerAt(e.tx, e.ty) : -1;
      if (no >= 0 && no !== u.owner) continue;
    }
    if (geo && e.rtype !== 'fish' && !nearOwnLand(geo, g.w, g.h, e.tx, e.ty)) continue;
    if (u.badTarget && u.badTarget[e.id] > g.time) continue;
    if (!g.isExploredPx(u.owner, e.x, e.y)) continue;
    let d = dist2(u.x, u.y, e.x, e.y);
    if (d < bd) { bd = d; best = e; }
  }
  if (resType === 'food' && !ship) {
    for (const b of g.buildings) {
      if (b.owner !== u.owner || !b.done || b.type !== 'farm' || b.food <= 0) continue;
      if (u.badTarget && u.badTarget[b.id] > g.time) continue;
      const d = dist2(u.x, u.y, b.x, b.y);
      if (d < bd) { bd = d; best = b; }
    }
  }
  if (bd > (maxTiles * TS) ** 2) return null;
  return best;
}

export function assignIdleVillagers(g, pid, resType = null) {
  let n = 0;
  for (const u of g.units.slice()) {
    if (u.owner !== pid || u.type !== 'villager' || u.garrison || u.dead) continue;
    if (u.order.type !== 'idle') continue;
    let target = null, rt = resType;
    if (rt) target = findNearestResource(g, u, rt);
    else {
      for (const cand of ['food', 'wood', 'gold', 'stone']) {
        const t = findNearestResource(g, u, cand);
        if (t) { target = t; rt = cand; break; }
      }
    }
    if (!target) continue;
    const ord = target.kind === 'animal' ? { type: 'gather', targetId: target.id, hunt: true } : { type: 'gather', targetId: target.id };
    if (g.applyOrder(pid, [u.id], ord)) n++;
  }
  return n;
}

function gatherReach(g, u, t) {
  if (t.kind === 'building') return (t.size * TS / 2) + 28;
  if (t.kind === 'resource' && t.rtype === 'fish') return u.isShip ? 38 : 2.8 * TS;
  if (t.kind === 'animal') return u.radius + t.radius + 12;
  return 46;
}

// Walking into a tower or castle to join its garrison.
function updateEnterGarrison(g, u, dt) {
  const b = g.byId.get(u.order.targetId);
  if (!b || b.dead || b.kind !== 'building' || b.owner !== u.owner || !b.done || !TOWER_GARRISON_TYPES.has(b.type)) {
    u.working = false; u.order = { type: 'idle' }; u.path = []; u.pathPending = false; return;
  }
  if (g.garrisonReach(u, b)) {
    u.path = []; u.pathIdx = 0; u.pathPending = false;
    if (!g.enterGarrison(u, b)) u.order = { type: 'idle' };
    return;
  }
  u.working = false;
  if (!u.path.length && !u.pathPending && u.noPathT > 0) {
    u.noPathT = 0; g.msg(u.owner, t('{name} cannot reach the tower.', { name: t(UNITS[u.type].name) }), 'warn', u.x, u.y); u.order = { type: 'idle' }; return;
  }
  if (!u.path.length && !u.pathPending && u.repathT <= 0) { g.requestPath(u, b.x, b.y); u.repathT = 0.5; }
  if (u.path.length || u.pathPending) advanceAndFollow(g, u, dt, b.x, b.y);
}

// Walking into a Town Center to take shelter (Town Bell or a garrison order).
function updateEnterShelter(g, u, dt) {
  const b = g.byId.get(u.order.targetId);
  if (!b || b.dead || b.kind !== 'building' || b.owner !== u.owner || !b.done || b.type !== 'town_center') {
    u.working = false; g.restoreBellOrder(u); return;
  }
  if (g.shelterReach(u, b)) { u.path = []; u.pathIdx = 0; u.pathPending = false; if (!g.enterShelter(u, b)) g.restoreBellOrder(u); return; }
  u.working = false;
  if (!u.path.length && !u.pathPending && u.noPathT > 0) {
    u.noPathT = 0; g.msg(u.owner, t('A villager cannot reach the Town Center.'), 'warn', u.x, u.y); g.restoreBellOrder(u); return;
  }
  if (!u.path.length && !u.pathPending && u.repathT <= 0) { g.requestPath(u, b.x, b.y); u.repathT = 0.5; }
  if (u.path.length || u.pathPending) advanceAndFollow(g, u, dt, b.x, b.y);
}

function updateVillager(g, u, dt) {
  const ord = u.order;
  if (ord.type === 'enter') { updateEnterShelter(g, u, dt); return; }
  if (ord.type === 'load') { updateLoadOrder(g, u, dt); return; }
  // Flee when hurt (unless explicitly fighting)
  if (u.fleeT > 0 && ord.type !== 'attack') {
    u.fleeT -= dt; u.working = false;
    let home = null, bd = 1e18;
    for (const b of g.buildings) {
      if (b.owner !== u.owner || !b.done) continue;
      const d = dist2(u.x, u.y, b.x, b.y) * (b.type === 'town_center' ? 0.5 : 1);
      if (d < bd) { bd = d; home = b; }
    }
    if (home) {
      const reach = home.size * TS / 2 + 30;
      if (dist(u.x, u.y, home.x, home.y) > reach) {
        if (!u.path.length && !u.pathPending && u.repathT <= 0) { g.requestPath(u, home.x, home.y); u.repathT = 0.5; }
        if (u.path.length || u.pathPending) advanceAndFollow(g, u, dt, home.x, home.y);
      } else { u.path = []; }
    }
    if (u.fleeT <= 0) { u.path = []; u.pathPending = false; u.repathT = 0; if (ord.type === 'gather') u.taskPhase = u.carry.amount > 0 ? 'toDrop' : 'toRes'; }
    return;
  }
  if (ord.type === 'build' || ord.type === 'repair') { doBuildOrRepair(g, u, dt, ord.type); return; }
  if (ord.type === 'attack') { updateCombatUnit(g, u, dt); return; }
  if (ord.type === 'move' || ord.type === 'attackMove' || ord.type === 'patrol') { u.working = false; handleOrderMovement(g, u, dt); return; }
  if (ord.type === 'gather') { updateGather(g, u, dt); return; }
  u.working = false;
  const p = g.players[u.owner];
  if (p.autoAssign && u.order.type === 'idle') {
    assignIdleVillagers(g, u.owner, null);
  }
}

// Fishing boats follow normal move orders like other ships; otherwise they gather from shoals.
function updateFishingBoat(g, u, dt) {
  const type = u.order && u.order.type;
  if (type === 'move' || type === 'attackMove' || type === 'patrol') {
    u.working = false;
    handleOrderMovement(g, u, dt);
    return;
  }
  updateGather(g, u, dt);
}

function updateGather(g, u, dt) {
  const p = g.players[u.owner];
  const cap = carryCap(g, u);
  const ord = u.order;
  if (!ord || ord.type !== 'gather') return;
  u.working = false;

  // --- deliver phase
  if (u.taskPhase === 'toDrop' || (u.carry.amount >= cap - 0.001 && u.carry.type)) {
    if (!u.carry.type || u.carry.amount <= 0) { u.carry.amount = 0; u.carry.type = null; u.taskPhase = 'toRes'; return; }
    const drop = nearestDropoffFor(g, u, u.carry.type);
    if (!drop) return;
    const reach = (drop.size * TS / 2) + 32;
    if (dist(u.x, u.y, drop.x, drop.y) <= reach) {
      g.addResourceTo(u.owner, u.carry.type, u.carry.amount);
      u.carry.amount = 0; u.carry.type = null;
      u.taskPhase = 'toRes'; u.path = []; u.pathIdx = 0; u.pathPending = false; u.repathT = 0;
      u.facing = Math.atan2(drop.y - u.y, drop.x - u.x);
      return;
    }
    if (!u.path.length && !u.pathPending && u.repathT <= 0) { g.requestPath(u, drop.x, drop.y); u.repathT = 0.6; }
    if (u.path.length || u.pathPending) advanceAndFollow(g, u, dt, drop.x, drop.y);
    return;
  }

  // --- resolve target
  let t = g.byId.get(ord.targetId);
  // hunting: target is a living animal
  if (t && !t.dead && t.kind === 'animal') {
    const def = UNITS.villager;
    const d = dist(u.x, u.y, t.x, t.y);
    const reach = u.radius + t.radius + 12;
    if (d <= reach) {
      u.path = []; u.pathIdx = 0; faceTarget(u, t);
      if (u.cd <= 0) {
        u.cd = 1.5;
        const dmg = computeDamage(g, { type: 'villager', owner: u.owner, atk: u.atk, buildingAtk: 0 }, t, 'melee');
        applyDamage(g, t, dmg, { type: 'villager', owner: u.owner }, 'melee');
        g.spawnEffect('slash', (u.x + t.x) / 2, (u.y + t.y) / 2, { color: '#fff2c8', dur: 0.2 });
      }
    } else {
      if (!u.path.length && !u.pathPending && u.repathT <= 0) { g.requestPath(u, t.x, t.y); u.repathT = 0.5; }
      if (u.path.length || u.pathPending) advanceAndFollow(g, u, dt, t.x, t.y);
      else if (u.repathT <= 0) { u.repathT = 0.5; g.requestPath(u, t.x, t.y); }
    }
    void def;
    return;
  }
  const valid = t && !t.dead && u.resType && (
    (t.kind === 'resource' && t.amount > 0 && RESOURCE_INFO[t.rtype].res === u.resType) ||
    (t.kind === 'building' && t.owner === u.owner && t.done && t.type === 'farm' && t.food > 0)
  );
  if (!valid) {
    // carry a different resource? deliver first
    if (u.carry.amount > 0 && u.carry.type && u.carry.type !== u.resType) { u.taskPhase = 'toDrop'; return; }
    const nt = findNearestResource(g, u, u.resType || 'wood');
    if (nt) {
      if (ord.rally && !ord.rallyWarned) { ord.rallyWarned = true; g.msg(u.owner, t('Rally resource is gone — gathering the nearest {res} instead.', { res: resName(u.resType || 'wood') }), 'warn', u.x, u.y); }
      ord.targetId = nt.id; u.targetId = nt.id; t = nt; u.taskPhase = 'toRes'; u.path = []; u.pathPending = false;
      if (nt.kind !== 'animal') g.requestPath(u, nt.x, nt.y);
    } else {
      if (ord.rally && !ord.rallyWarned) { ord.rallyWarned = true; g.msg(u.owner, t('Rally resource is unreachable — {name} stops.', { name: UNITS[u.type].name }), 'warn', u.x, u.y); }
      u.order = { type: 'idle' }; u.path = []; u.pathPending = false; return;
    }
  }
  if (u.carry.type && u.carry.type !== u.resType && u.carry.amount > 0) { u.taskPhase = 'toDrop'; return; }

  const reach = gatherReach(g, u, t);
  const d = dist(u.x, u.y, t.x, t.y);

  if (u.taskPhase === 'gathering') {
    if (d > reach + 14) { u.taskPhase = 'toRes'; return; }
    if (t.kind === 'resource' && t.amount <= 0) {
      g.removeResource(t); u.taskPhase = u.carry.amount >= cap - 0.001 ? 'toDrop' : 'toRes'; return;
    }
    if (t.kind === 'building' && t.food <= 0) {
      g.removeBuilding(t, false, true);
      u.taskPhase = u.carry.amount >= cap - 0.001 ? 'toDrop' : 'toRes'; return;
    }
    u.working = true; u.facing = Math.atan2(t.y - u.y, t.x - u.x);
    let rate;
    if (t.kind === 'building') rate = BALANCE.gather.farm * p.bonus.farmRate * p.bonus.gather.food;
    else if (t.rtype === 'fish') rate = BALANCE.gather.fishing * p.bonus.gather.food;
    else if (t.rtype === 'carcass') rate = BALANCE.gather.hunt * p.bonus.gather.food;
    else rate = (BALANCE.gather[u.resType] || 0.7) * (p.bonus.gather[u.resType] || 1);
    const avail = t.kind === 'building' ? t.food : t.amount;
    const amt = Math.min(rate * dt, cap - u.carry.amount, avail);
    if (amt > 0) {
      if (t.kind === 'building') t.food -= amt; else t.amount -= amt;
      u.carry.type = u.resType; u.carry.amount += amt;
    }
    u.gatherT += dt;
    if (t.kind === 'resource' && t.amount <= 0) {
      g.removeResource(t);
    } else if (t.kind === 'building' && t.food <= 0) {
      g.removeBuilding(t, false, true);
    }
    if (u.carry.amount >= cap - 0.001) { u.taskPhase = 'toDrop'; u.path = []; u.pathIdx = 0; u.pathPending = false; u.repathT = 0; }
    return;
  }

  // phase: travelling to resource
  if (t.kind === 'resource' && t.rtype === 'fish' && !u.isShip) {
    // villagers only fish from the shore: require walkable land close to the shoal
    if (!canShoreFishTile(g, t)) {
      if (ord.rally && !ord.rallyWarned) { ord.rallyWarned = true; g.msg(u.owner, t('Rally resource is unreachable — looking for another one.'), 'warn', u.x, u.y); }
      ord.targetId = 0; u.taskPhase = 'toRes'; u.path = []; return;
    }
  }
  if (d <= reach) {
    if (t.kind === 'resource' && t.rtype === 'fish' && !u.isShip && d > reach + 4) {
      // nearest shore still too far from the fish: give up on this shoal
      if (ord.rally && !ord.rallyWarned) { ord.rallyWarned = true; g.msg(u.owner, t('Rally resource is unreachable — looking for another one.'), 'warn', u.x, u.y); }
      ord.targetId = 0; u.path = []; return;
    }
    u.taskPhase = 'gathering'; u.path = []; u.pathIdx = 0; u.pathPending = false; u.working = true;
    return;
  }
  if (!u.path.length && !u.pathPending) {
    if (u.noPathT > 0 && u.repathT <= 0) {
      // cannot reach this resource: remember it and choose another one
      if (ord.rally && !ord.rallyWarned) { ord.rallyWarned = true; g.msg(u.owner, t('Rally resource is unreachable — looking for another one.'), 'warn', u.x, u.y); }
      markBadTarget(g, u, t.id); ord.targetId = 0; return;
    }
    if (u.repathT <= 0) { g.requestPath(u, t.x, t.y); u.repathT = 0.5; }
  }
  let r = 'nopath';
  if (u.path.length || u.pathPending) r = advanceAndFollow(g, u, dt, t.x, t.y);
  if (r === 'arrived' || (r === 'nopath' && u.noPathT > 0)) {
    if (dist(u.x, u.y, t.x, t.y) <= reach + 8) { u.taskPhase = 'gathering'; return; }
    // reached the closest walkable tile but the resource itself is blocked off
    markBadTarget(g, u, t.id); ord.targetId = 0; u.path = []; u.pathIdx = 0;
  }
}

function markBadTarget(g, u, id) {
  if (!u.badTarget) u.badTarget = {};
  u.badTarget[id] = g.time + 120;
  g.spawnEffect('dust', u.x, u.y, { dur: 0.3 });
}

function doBuildOrRepair(g, u, dt, mode) {
  const b = g.byId.get(u.order.targetId);
  if (!b || b.dead || b.owner !== u.owner || (mode === 'build' && b.done) || (mode === 'repair' && (!b.done || b.hp >= b.maxHp))) {
    u.order = { type: 'idle' }; u.working = false; u.path = []; return;
  }
  const reach = (b.size * TS / 2) + 30;
  const d = dist(u.x, u.y, b.x, b.y);
  if (d > reach) {
    u.working = false;
    if (!u.path.length && !u.pathPending && u.noPathT > 0) { u.order = { type: 'idle' }; return; }
    if (!u.path.length && !u.pathPending && u.repathT <= 0) { g.requestPath(u, b.x, b.y); u.repathT = 0.5; }
    if (u.path.length || u.pathPending) advanceAndFollow(g, u, dt, b.x, b.y);
    return;
  }
  u.path = []; u.pathIdx = 0; u.pathPending = false; u.working = true;
  u.facing = Math.atan2(b.y - u.y, b.x - u.x);
  const p = g.players[u.owner];
  if (mode === 'build') {
    const def = BUILDINGS[b.type];
    b.buildWork += dt * p.bonus.buildSpeed * BALANCE.buildRate;
    b.progress = clamp(b.buildWork / def.time, 0, 1);
    if (b.buildWork >= def.time) {
      b.done = true; b.progress = 1;
      g.refreshBuilding(b); b.hp = b.maxHp;
      p.stats.built++;
      p.stats.constructed++;
      p.stats.builtByType[b.type] = (p.stats.builtByType[b.type] || 0) + 1;
      g.recomputePopCap(u.owner);
      if (def.attack) b.cd = 0.5;
      g.msg(u.owner, t('{name} completed.', { name: def.name }), 'good', b.x, b.y);
      g.spawnEffect('glory', b.x, b.y, { r: b.size * 16, color: p.color.light });
      // advance to next queued idle builder: they will go idle automatically
      u.order = { type: 'idle' };
    }
  } else {
    const def = BUILDINGS[b.type];
    const heal = Math.min(b.maxHp - b.hp, b.maxHp * 0.06 * dt * p.bonus.buildSpeed);
    if (heal > 0) {
      const woodCost = heal / b.maxHp * (def.cost.wood || 20) * 0.5;
      if (p.resources.wood >= woodCost) {
        p.resources.wood -= woodCost;
        b.hp = Math.min(b.maxHp, b.hp + heal);
      } else {
        g.msg(u.owner, t('Not enough wood to repair.'), 'warn');
        u.order = { type: 'idle' }; u.working = false;
        return;
      }
    }
    if (b.hp >= b.maxHp) { u.order = { type: 'idle' }; u.working = false; }
  }
}

// ------------------------------------------------------------------ traders
function isTradePost(b, ship) {
  if (!b.done || b.dead) return false;
  if (ship) return b.type === 'dock';
  return b.type === 'market' || b.type === 'town_center';
}

function pickTradeRoute(g, u) {
  const posts = [];
  for (const b of g.buildings) {
    if (b.owner !== u.owner && !g.isAlly(u.owner, b.owner)) continue;
    if (!isTradePost(b, u.isShip)) continue;
    if (g.getRel(u.owner, b.owner) === 'war' && b.owner !== u.owner) continue;
    posts.push(b);
  }
  if (posts.length < 2) return false;
  let from = null, fd = 1e18;
  for (const b of posts) { const d = dist2(u.x, u.y, b.x, b.y); if (d < fd) { fd = d; from = b; } }
  let to = null, bd = -1;
  for (const b of posts) {
    if (b === from) continue;
    const d = dist(from.x, from.y, b.x, b.y);
    if (d > bd) { bd = d; to = b; }
  }
  if (!to || bd < BALANCE.tradeMinDist * TS) return false;
  u.tradeFrom = from.id; u.tradeTo = to.id; u.tradePhase = 'to';
  u.path = []; u.pathPending = false; u.repathT = 0;
  return true;
}

function updateTrader(g, u, dt) {
  u.working = false;
  if (u.tradeCd > 0) u.tradeCd -= dt;
  if (u.order.type === 'move' || u.order.type === 'attackMove') { handleOrderMovement(g, u, dt); return; }
  if (u.order.type === 'patrol' || u.order.type === 'attack') { handleOrderMovement(g, u, dt); return; }
  if (u.order.type === 'gather' || u.order.type === 'build' || u.order.type === 'repair') { u.order = { type: 'idle' }; }
  const p = g.players[u.owner];
  let from = g.byId.get(u.tradeFrom), to = g.byId.get(u.tradeTo);
  const okPost = (b) => b && !b.dead && b.done && isTradePost(b, u.isShip) &&
    (b.owner === u.owner || (g.isAlly(u.owner, b.owner) && g.getRel(u.owner, b.owner) !== 'war'));
  if (!u.tradePhase || u.tradePhase === 'none' || !okPost(from) || !okPost(to)) {
    if (!pickTradeRoute(g, u)) return;
    from = g.byId.get(u.tradeFrom); to = g.byId.get(u.tradeTo);
  }
  const dest = u.tradePhase === 'to' ? to : from;
  const reach = (dest.size * TS / 2) + 28;
  const d = dist(u.x, u.y, dest.x, dest.y);
  if (d <= reach) {
    if (u.tradeCd > 0) return;
    // delivered: earn gold based on distance between the two posts (short routes pay nothing)
    const tiles = dist(from.x, from.y, to.x, to.y) / TS;
    const gold = Math.round(Math.max(0, tiles - BALANCE.tradeFreeTiles) * BALANCE.tradePerTile * p.bonus.tradeProfit);
    if (gold > 0) {
      p.resources.gold += gold;
      p.stats.gathered.gold += gold; p.stats.gatheredTotal += gold; p.stats.tradeGold += gold;
      g.spawnEffect('gold', u.x, u.y - 14, { text: `+${gold}`, dur: 1.1 });
    }
    // swap route endpoints; the cart heads for the other post
    const tf = u.tradeFrom; u.tradeFrom = u.tradeTo; u.tradeTo = tf;
    u.tradeCd = 1.2;
    u.path = []; u.pathPending = false; u.repathT = 0;
    return;
  }
  if (!u.path.length && !u.pathPending && u.repathT <= 0) {
    if (u.noPathT > 0) return;
    g.requestPath(u, dest.x, dest.y); u.repathT = 0.6;
  }
  if (u.path.length || u.pathPending) advanceAndFollow(g, u, dt, dest.x, dest.y);
}

// ------------------------------------------------------------------ buildings
function updateBuildings(g, dt) {
  const list = g.buildings.slice();
  for (const b of list) {
    if (b.dead) continue;
    if (b.hitT > 0) b.hitT -= dt;
    if (b.cd > 0) b.cd -= dt;
    const def = BUILDINGS[b.type];
    const p = g.players[b.owner];
    if (b.done) {
      // Garrison rest: units inside towers, castles and Town Centers recover slowly.
      if (BALANCE.garrisonHeal > 0 && Array.isArray(b.cargo) && b.cargo.length) {
        for (const cid of b.cargo) {
          const cu = g.byId.get(cid);
          if (cu && !cu.dead && cu.hp < cu.maxHp) cu.hp = Math.min(cu.maxHp, cu.hp + BALANCE.garrisonHeal * dt);
        }
      }
      // Production
      if (b.queue.length) {
        const q = b.queue[0];
        const cls = UNITS[q.type].cls;
        const mult = (cls === 'villager' || cls === 'trade') ? 1 : p.bonus.trainSpeed;
        q.progress += dt * mult;
        if (q.progress >= q.baseTime) {
          b.queue.shift();
          p.popQueued -= UNITS[q.type].pop;
          const isShipSpawn = q.type === 'fishing_boat' || q.type === 'transport_ship' || q.type === 'warship' || q.type === 'advanced_warship' || q.type === 'trade_ship' || UNITS[q.type].cls === 'naval';
          const ang = g.rng.next() * Math.PI * 2;
          const rr = (b.size * TS / 2) + 26;
          let pos = null;
          if (isShipSpawn) {
            // Ships spawn on open water next to the dock, never in a nook that the dock itself seals off.
            const geo = navalGeo(g, b.owner, { x: b.x, y: b.y });
            const spots = findMusterSpots(g, b.owner, geo, { x: b.x, y: b.y }, b, 6);
            if (spots.length) {
              const k = Math.floor(g.rng.next() * spots.length);
              pos = { x: spots[k].x, y: spots[k].y };
            }
          }
          if (!pos) pos = g.findFreeSpotNear(b.x + Math.cos(ang) * rr, b.y + Math.sin(ang) * rr, isShipSpawn, 12, isShipSpawn ? null : b.owner);
          const nu = g.addUnit(q.type, b.owner, pos.x, pos.y);
          g.recordProduction(b.owner, q.type);
          nu.homeX = pos.x; nu.homeY = pos.y;
          if (b.rally) applyRally(g, b, nu);
          g.spawnEffect('poof', pos.x, pos.y, { color: p.color.light });
          if (b.owner === 0 && !g.cfg.silent) { /* reserved for UI notifications */ }
        }
      }
      // Research
      if (b.research) {
        b.research.progress += dt;
        if (b.research.progress >= b.research.time) {
          const tid = b.research.id;
          b.research = null;
          if (!p.researched.includes(tid)) p.researched.push(tid);
          if (!p.stats.techs.includes(tid)) p.stats.techs.push(tid);
          p.stats.research++;
          g.refreshPlayer(b.owner);
          g.msg(b.owner, t('{name} researched.', { name: TECH_BY_ID[tid].name }), 'good', b.x, b.y);
          g.spawnEffect('glory', b.x, b.y, { r: 28, color: p.color.light });
        }
      }
      // Age advance
      if (b.advance) {
        b.advance.progress += dt;
        if (b.advance.progress >= b.advance.time) {
          p.age = b.advance.to; p.ageAdvancingTo = null; b.advance = null;
          p.stats.ageTimes[p.age] = g.time;
          g.refreshPlayer(b.owner);
          g.msg(b.owner, t('Advanced to {age}!', { age: p.age + 1 === 2 ? 'Age II' : p.age + 1 === 3 ? 'Age III' : 'Age IV' }), 'good', b.x, b.y);
          g.spawnEffect('glory', b.x, b.y, { r: 60, color: '#ffe082', dur: 1.2 });
        }
      }
      // Defensive fire
      if (def.attack && b.atk > 0) {
        let t = g.byId.get(b.targetId);
        if (t && (t.dead || !(t.kind === 'unit' && g.isEnemy(b.owner, t.owner) && !t.garrison) || dist(b.x, b.y, t.x, t.y) > b.range + 20 || !g.isVisiblePx(b.owner, t.x, t.y))) {
          t = null; b.targetId = 0;
        }
        if (!t) {
          let bd = 1e18;
          g.hash.query(b.x, b.y, b.range + 20, (o) => {
            if (o.owner === b.owner || !g.isEnemy(b.owner, o.owner) || o.garrison) return;
            const d = dist(b.x, b.y, o.x, o.y);
            if (d <= b.range && d < bd && g.isVisiblePx(b.owner, o.x, o.y)) { bd = d; t = o; }
          });
          if (t) b.targetId = t.id;
        }
        if (t && b.cd <= 0) {
          b.cd = b.reload;
          const atk = b.atk + g.garrisonAttackBonus(b);
          makeProjectile(g, { x: b.x, y: b.y - b.size * 8, owner: b.owner, atk, buildingAtk: 0, srcType: b.type },
            t, { ptype: (b.type === 'castle' || b.type === 'fortified_tower') ? 'bolt' : 'arrow' });
        }
      }
    }
  }
}

// ------------------------------------------------------------------ animals
function updateAnimals(g, dt) {
  const list = g.animals.slice();
  for (const a of list) {
    if (a.dead) continue;
    const def = ANIMALS[a.atype];
    a.timer -= dt; if (a.cd > 0) a.cd -= dt;
    let target = null;
    const hostile = def.aggressive || (def.retal && a.engagedBy != null);
    if (hostile) {
      let bd = 150 * 150;
      g.hash.query(a.x, a.y, 160, (o) => {
        if (o.isShip || o.garrison) return;
        const cls = UNITS[o.type].cls;
        let d = dist2(a.x, a.y, o.x, o.y);
        if (cls !== 'villager' && a.atype === 'wolf') d *= 2.2; // prefer villagers
        if (d < bd && g.isVisiblePx(o.owner, a.x, a.y)) { bd = d; target = o; }
      });
      if (a.atype === 'wolf' && target && g.time - (target.lastHitT || -99) > 8 && dist(a.x, a.y, target.x, target.y) > 90) {
        // wolves only pick fights near them
      }
    } else if (def.skittish) {
      let near = 0;
      g.hash.query(a.x, a.y, 120, (o) => {
        if (o.isShip || o.garrison) return;
        if (dist2(a.x, a.y, o.x, o.y) < 120 * 120) near = o;
      });
      if (near) {
        // run away
        const ang = Math.atan2(a.y - near.y, a.x - near.x);
        a.facing = ang;
        moveDirect(g, { ...a, speed: def.speed, isShip: false, owner: 99 }, Math.cos(ang) * 10, Math.sin(ang) * 10, dt);
        // moveDirect uses u.x/u.y on the copy; apply manually if blocked
        const nx = a.x + Math.cos(ang) * def.speed * dt, ny = a.y + Math.sin(ang) * def.speed * dt;
        const tx = clamp(Math.floor(nx / TS), 0, g.w - 1), ty = clamp(Math.floor(ny / TS), 0, g.h - 1);
        if (g.costLand[ty * g.w + tx] > 0) { a.x = nx; a.y = ny; }
        continue;
      }
    }
    if (target) {
      a.state = 'fight';
      const d = dist(a.x, a.y, target.x, target.y);
      if (d <= a.radius + (target.radius || 8) + 10) {
        a.facing = Math.atan2(target.y - a.y, target.x - a.x);
        if (a.cd <= 0) {
          a.cd = 1.6;
          applyDamage(g, target, Math.max(1, def.atk), { owner: null, type: `animal:${a.atype}`, atk: def.atk, buildingAtk: 0 }, 'melee');
        }
      } else {
        const ang = Math.atan2(target.y - a.y, target.x - a.x);
        a.facing = ang;
        const nx = a.x + Math.cos(ang) * def.speed * 0.8 * dt, ny = a.y + Math.sin(ang) * def.speed * 0.8 * dt;
        const tx = clamp(Math.floor(nx / TS), 0, g.w - 1), ty = clamp(Math.floor(ny / TS), 0, g.h - 1);
        if (g.costLand[ty * g.w + tx] > 0) { a.x = nx; a.y = ny; }
      }
      continue;
    }
    if (def.aggressive) { a.state = 'idle'; continue; }
    // wander
    if (a.timer <= 0) {
      a.timer = g.rng.range(2.5, 7);
      const homeTx = Math.round(a.x / TS), homeTy = Math.round(a.y / TS);
      const ang = g.rng.next() * Math.PI * 2, r = g.rng.range(1, 3.5);
      a.destX = (homeTx + Math.cos(ang) * r + 0.5) * TS; a.destY = (homeTy + Math.sin(ang) * r + 0.5) * TS;
    }
    const dx = a.destX - a.x, dy = a.destY - a.y, d = Math.hypot(dx, dy);
    if (d > 3) {
      const nx = a.x + (dx / d) * def.speed * 0.35 * dt, ny = a.y + (dy / d) * def.speed * 0.35 * dt;
      const tx = clamp(Math.floor(nx / TS), 0, g.w - 1), ty = clamp(Math.floor(ny / TS), 0, g.h - 1);
      if (g.costLand[ty * g.w + tx] > 0) { a.x = nx; a.y = ny; a.facing = Math.atan2(dy, dx); }
      else a.timer = 0;
    }
  }
}

// ------------------------------------------------------------------ relics
function updateRelics(g, dt) {
  for (const r of g.relics) {
    const owners = new Set();
    for (const u of g.units) {
      if (u.garrison || u.isShip || u.dead) continue;
      const cls = UNITS[u.type].cls;
      if (cls === 'villager' || cls === 'trade') continue;
      if (dist2(u.x, u.y, r.x, r.y) <= 46 * 46) owners.add(u.owner);
    }
    if (owners.size === 1) {
      const pid = [...owners][0];
      if (r.claimPid !== pid) { r.claimPid = pid; r.claimT = 0; }
      r.claimT += dt;
      if (r.claimT >= BALANCE.relicClaimTime && r.holder !== pid) {
        r.holder = pid;
        g.msg(pid, t('A relic is now under your control!'), 'good', r.x, r.y);
        g.spawnEffect('glory', r.x, r.y, { r: 34, color: '#ffd54f' });
      }
    } else {
      r.claimT = Math.max(0, r.claimT - dt);
      if (r.claimT <= 0) r.claimPid = null;
    }
  }
}

// ------------------------------------------------------------------ projectiles & effects
function applyRanged(g, proj, victim) {
  if (!victim || victim.dead) return;
  if (victim.kind === 'unit' && (victim.garrison || !g.isEnemy(proj.owner, victim.owner))) return;
  if (victim.kind === 'building' && !g.isEnemy(proj.owner, victim.owner)) return;
  const isB = victim.kind === 'building';
  let raw = (isB && proj.buildingAtk) ? proj.buildingAtk : proj.atk;
  let bonus = 1;
  if (proj.bonus) {
    if (victim.kind === 'unit') bonus = proj.bonus[UNITS[victim.type].cls] || 1;
    else if (isB && proj.bonus.building) bonus = proj.bonus.building;
  }
  let armor = 0;
  if (victim.kind === 'unit' || victim.kind === 'building') armor = victim.armorR;
  const dmg = Math.max(1, Math.round(raw * bonus - armor));
  applyDamage(g, victim, dmg, { owner: proj.owner, type: proj.srcType }, 'ranged');
}

function updateProjectiles(g, dt) {
  const arr = g.projectiles;
  let w = 0;
  for (let i = 0; i < arr.length; i++) {
    const p = arr[i];
    p.t += dt;
    if (!p.ground) {
      const t = g.byId.get(p.targetId);
      if (t && !t.dead) { p.tx = t.x; p.ty = t.y; }
      else { releaseProj(g, p); continue; }
    }
    const f = Math.min(1, p.t / p.dur);
    p.x = p.sx + (p.tx - p.sx) * f;
    p.y = p.sy + (p.ty - p.sy) * f;
    if (f >= 1) {
      if (p.splash > 0) {
        const R = p.splash;
        g.spawnEffect('explode', p.tx, p.ty, { r: R, dur: 0.55 });
        const hitList = [];
        g.hash.query(p.tx, p.ty, R + 20, (o) => { if (dist2(p.tx, p.ty, o.x, o.y) <= (R + o.radius) ** 2) hitList.push(o); });
        for (const o of hitList) applyRanged(g, p, o);
        for (const b of g.buildings) {
          if (b.owner === p.owner || !g.isEnemy(p.owner, b.owner)) continue;
          if (dist(p.tx, p.ty, b.x, b.y) <= R + targetRadius(b)) applyRanged(g, p, b);
        }
        for (const a of g.animals.slice()) {
          if (!a.dead && dist2(p.tx, p.ty, a.x, a.y) <= R * R) applyDamage(g, a, Math.round(p.atk * 0.5), { owner: p.owner, type: p.srcType }, 'ranged');
        }
      } else {
        const t = g.byId.get(p.targetId);
        if (t && !t.dead) {
          applyRanged(g, p, t);
          g.spawnEffect('hit', p.tx, p.ty, { dur: 0.25, color: '#ffe9b0' });
        }
      }
      releaseProj(g, p);
      continue;
    }
    arr[w++] = p;
  }
  arr.length = w;
}

function releaseProj(g, p) {
  p.dead = true;
  if (g.projPool.length < 400) g.projPool.push(p);
}

// A compact battle timeline for the post-game chart: every 30 s one row per player
// [resources gathered, soldiers, villagers, buildings, enemies defeated]. Deterministic on tick 1, 901, ...
function sampleTimeline(g) {
  if (!Array.isArray(g.timeline)) g.timeline = [];
  const n = g.players.length;
  const army = new Array(n).fill(0), vill = new Array(n).fill(0), bld = new Array(n).fill(0);
  for (const u of g.units) {
    if (u.dead || u.garrison || u.owner == null || u.owner >= n) continue;
    if (u.type === 'villager') vill[u.owner]++;
    else { const d = UNITS[u.type]; if (d && d.atk > 0) army[u.owner]++; }
  }
  for (const b of g.buildings) if (!b.dead && b.owner != null && b.owner < n) bld[b.owner]++;
  g.timeline.push({ t: Math.round(g.time), p: g.players.map(p => [Math.round(p.stats.gatheredTotal), army[p.id], vill[p.id], bld[p.id], Math.round(p.stats.killed)]) });
  if (g.timeline.length > 400) g.timeline.splice(0, g.timeline.length - 400);
}

// Map pings are visible for six seconds of game time.
function updatePings(g) {
  if (!g.pings || !g.pings.length) return;
  g.pings = g.pings.filter(p => g.time - p.t < 6);
}

// Auto-scout: an idle scout of a player with auto-scout enabled walks to the nearest unexplored frontier (checked every 2 s).
// If nothing is left to explore, the toggle turns itself off.
function updateAutoScout(g) {
  for (const p of g.players) {
    if (!p.autoScout || p.defeated) continue;
    if (g.time < (p.scoutT || 0)) continue;
    const scout = g.units.find(u => u.owner === p.id && u.type === 'scout' && !u.dead && !u.garrison && u.order && u.order.type === 'idle' && !u.combatTarget);
    if (!scout) { p.scoutT = g.time + 1; continue; }
    const t = exploreTargetFrom(g, p.id, scout.x, scout.y);
    if (!t) { p.autoScout = false; continue; }
    p.scoutT = g.time + 2;
    g.act(p.id, { type: 'order', units: [scout.id], order: { type: 'move', x: t.x, y: t.y }, silent: true });
  }
}

function updateEffects(g, dt) {
  const arr = g.effects;
  let w = 0;
  for (let i = 0; i < arr.length; i++) {
    const e = arr[i];
    e.t += dt;
    if (e.kind === 'gold' || e.kind === 'floater') { e.y -= 22 * dt; }
    if (e.t >= e.dur) {
      if (g.effectPool.length < 400) g.effectPool.push(e);
      continue;
    }
    arr[w++] = e;
  }
  arr.length = w;
}

// ------------------------------------------------------------------ market drift & separation
function updateMarket(g, dt) {
  for (const p of g.players) {
    const pr = p.market.pressure;
    for (const r of ['food', 'wood', 'stone']) {
      if (Math.abs(pr[r]) > 0.0005) pr[r] += (pr[r] > 0 ? -1 : 1) * Math.min(Math.abs(pr[r]), BALANCE.marketDrift * dt);
    }
  }
}

function separateUnits(g, dt) {
  const units = g.units;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.garrison) continue;
    g.hash.query(u.x, u.y, u.radius + 18, (o) => {
      if (o === u || o.garrison || o.id < u.id) return;
      if (o.isShip !== u.isShip) return;
      if (Math.abs(o.x - u.x) > 24) return;
      const dx = o.x - u.x, dy = o.y - u.y;
      const d = Math.hypot(dx, dy);
      const minD = u.radius + o.radius - 2;
      if (d < minD && d > 0.001) {
        const push = (minD - d) * 0.5;
        const px = (dx / d) * push, py = (dy / d) * push;
        nudge(g, u, -px, -py);
        nudge(g, o, px, py);
      } else if (d <= 0.001) {
        nudge(g, u, -1.5, 0); nudge(g, o, 1.5, 0);
      }
    });
  }
  void dt;
}

function nudge(g, u, dx, dy) {
  const nx = clamp(u.x + dx, TS * 0.4, (g.w - 0.4) * TS), ny = clamp(u.y + dy, TS * 0.4, (g.h - 0.4) * TS);
  const tx = clamp(Math.floor(nx / TS), 0, g.w - 1), ty = clamp(Math.floor(ny / TS), 0, g.h - 1);
  const ti = ty * g.w + tx;
  const cost = u.isShip ? g.costShip : g.landCostFor(u.owner);
  const gt = g.gateOwner[ti];
  if (cost[ti] > 0 && !(gt && gt !== u.owner + 1)) { u.x = nx; u.y = ny; }
}

// ------------------------------------------------------------------ victory & timers
function updateVictory(g, dt) {
  const players = g.players;
  const relics = g.relics.length;
  const need = Math.ceil(relics / 2);
  for (const p of players) {
    if (p.defeated) { p.wonderT = 0; p.relicT = 0; continue; }
    let wonder = false;
    for (const b of g.buildings) if (b.owner === p.id && b.done && BUILDINGS[b.type].wonder) { wonder = true; break; }
    p.wonderT = wonder ? p.wonderT + dt : 0;
    let held = 0;
    for (const r of g.relics) if (r.holder === p.id) held++;
    p.relicsHeld = held;
    p.relicT = (relics > 0 && held >= need) ? p.relicT + dt : 0;
  }
  if (g.tick % 10 !== 0) return;
  const regicide = g.cfg.mode === 'regicide';
  // elimination: a player is defeated when they have no units or buildings left, OR when they have
  // lost every villager and every Town Center (with no way left to make villagers or rebuild a Town Center).
  // Regicide adds one rule: a realm whose Sovereign has fallen is defeated at once, whatever else still stands.
  for (const p of players) {
    if (p.defeated) continue;
    let hasVillager = false, hasTC = false, hasFoodShip = false, hasSovereign = false;
    for (const u of g.units) {
      if (u.owner !== p.id) continue;
      if (u.type === 'sovereign') hasSovereign = true;
      if (u.type === 'villager' && !u.garrison) hasVillager = true;
      if (u.type === 'fishing_boat' && u.order && u.order.type === 'gather') hasFoodShip = true;
    }
    for (const b of g.buildings) if (b.owner === p.id && b.type === 'town_center') hasTC = true;
    if (regicide && !hasSovereign) { eliminateRealm(g, p, 'sovereign'); continue; }
    // A villager inside a transport ship or a Town Center can still come out and rebuild, so check cargo too.
    if (!hasVillager) {
      for (const sh of g.units) if (sh.owner === p.id && sh.cargo && sh.cargo.length) {
        for (const cid of sh.cargo) { const cu = g.byId.get(cid); if (cu && cu.type === 'villager') { hasVillager = true; break; } }
        if (hasVillager) break;
      }
    }
    if (!hasVillager) {
      for (const b of g.buildings) if (b.owner === p.id && b.cargo && b.cargo.length) {
        for (const cid of b.cargo) { const cu = g.byId.get(cid); if (cu && cu.type === 'villager') { hasVillager = true; break; } }
        if (hasVillager) break;
      }
    }
    // With a Town Center left, a player can still recover while there is food in the bank or a boat is fishing.
    if (hasVillager || (hasTC && (p.resources.food >= 50 || hasFoodShip))) continue;
    eliminateRealm(g, p, 'defeat');
  }
  const alive = players.filter(p => !p.defeated);
  if (!alive.length) { g.finished = true; g.winner = { pid: -1, allies: [], reason: 'draw' }; return; }
  // Regicide: the last crown standing (or one allied coalition of crowns) wins at once.
  if (regicide) {
    const lead = alive[0];
    if (alive.every(q => q === lead || g.getRel(lead.id, q.id) === 'ally')) return declareWin(g, lead, 'regicide');
  }
  // objective victories
  for (const p of players) {
    if (p.defeated) continue;
    if (g.victory.includes('wonder') && p.wonderT >= BALANCE.wonderTime) return declareWin(g, p, 'wonder');
    if (g.victory.includes('relic') && p.relicT >= BALANCE.relicTime) return declareWin(g, p, 'relic');
    if (g.victory.includes('economic') && p.stats.gatheredTotal >= BALANCE.econTarget) return declareWin(g, p, 'economic');
    if (g.victory.includes('conquest')) {
      const enemies = players.filter(q => q.id !== p.id && g.getRel(p.id, q.id) === 'war');
      if (enemies.length && enemies.every(q => !g.buildings.some(b => b.owner === q.id && b.type === 'town_center'))) {
        return declareWin(g, p, 'conquest');
      }
    }
  }
  // last coalition standing
  if (alive.length === 1) return declareWin(g, alive[0], 'military');
  const lead = alive[0];
  if (alive.every(q => q === lead || g.getRel(lead.id, q.id) === 'ally')) return declareWin(g, lead, 'military');
}

// Remove a defeated realm from the board and announce it. Regicide uses its own message for a fallen crown.
function eliminateRealm(g, p, kind) {
  p.defeated = true; p.wonderT = 0; p.relicT = 0; g.invalidatePaths(true, null);
  // A fallen realm's land becomes neutral, so borders must be recalculated for everyone.
  g.diploStamp = (g.diploStamp || 0) + 1; if (g.landCostCache) g.landCostCache.clear();
  for (const r of g.relics) if (r.holder === p.id) { r.holder = null; r.claimT = 0; r.claimPid = null; }
  // remove what is left of the fallen realm so no ghost army or ruin keeps the game going
  for (const u of g.units.slice()) if (u.owner === p.id) g.removeUnit(u, { silent: true });
  for (const b of g.buildings.slice()) if (b.owner === p.id) g.removeBuilding(b, false, true);
  const text = kind === 'sovereign'
    ? t("{name}'s Sovereign has fallen.", { name: p.name })
    : t('{name} has been defeated.', { name: p.name });
  g.msg(p.id, text, 'bad');
  g.msg(255, text, 'info');
}

export function victoryReason(reason) {
  const key = { conquest: 'Conquest victory', wonder: 'Wonder victory', relic: 'Relic victory', economic: 'Economic victory', military: 'Military victory', regicide: 'Regicide victory', draw: 'Draw', defeat: 'Your realm has fallen', campaign: 'Scenario ended' }[reason];
  return key ? t(key) : reason;
}

function declareWin(g, p, reason) {
  if (g.finished) return;
  g.finished = true;
  const allies = [p.id];
  for (const q of g.players) if (q.id !== p.id && g.getRel(p.id, q.id) === 'ally' && !q.defeated) allies.push(q.id);
  g.winner = { pid: p.id, allies, reason };
  g.msg(255, t('{name} wins a {reason} victory!', { name: p.name, reason: victoryReason(reason) }), 'good');
}

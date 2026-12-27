// AI naval invasions: coast and sea geometry, dock sites, transport waves, escorts, landing choice,
// beachhead assault and retreat. All decisions read the game state, respect fog of war and act only
// through g.act so the simulation stays deterministic and network compatible.
import { TS, UNITS, BUILDINGS, T, CIV_BY_ID } from './config.js';
import { dist2, clamp } from './util.js';

const CAP_EVERY = 450; // ticks: sea/land reachability cache refreshes at most every 15 s

export function newNavalState() {
  return {
    targetPid: -1, targetId: 0, tx: 0, ty: 0, landX: 0, landY: 0, parkX: 0, parkY: 0,
    inv: newInv(), assault: newAssault(),
    stats: { invasions: 0, landings: 0, lostTransports: 0, fails: 0 },
    dockT: -999, lastWaveT: -999, lastFailT: -999, lastLandingT: -999, escortT: -999, retT: -999,
  };
}

function newInv() {
  return { stage: 'none', ships: {}, spot: {}, startT: 0, sailT: 0, orderT: -999, mx: 0, my: 0, retreatT: 0, regroupT: 0, landT: -999, peaceT: 0, tpid: -1 };
}

function newAssault() {
  return { ids: [], holdUntil: 0, t0: 0, orderT: -999, tid: 0, tx: 0, ty: 0, hpId: 0, hp: 0, hpT: 0, badAtk: {} };
}

export function ensureNaval(st) {
  if (!st.naval) st.naval = newNavalState();
  const nv = st.naval;
  if (!nv.inv) nv.inv = newInv();
  if (!nv.assault) nv.assault = newAssault();
  if (!nv.stats) nv.stats = { invasions: 0, landings: 0, lostTransports: 0, fails: 0 };
  if (nv.stats.fails == null) nv.stats.fails = 0;
  if (!nv.inv.ships) nv.inv.ships = {};
  if (!nv.inv.spot) nv.inv.spot = {};
  if (!nv.assault.ids) nv.assault.ids = [];
  if (!nv.assault.badAtk) nv.assault.badAtk = {};
  return nv;
}

// ------------------------------------------------------------------ sea / land geometry
// Reachable land (for this owner, with war borders open) and sea water connected to our coast.
// Derived from the game state, cached on the game object (not saved: it is rebuilt after a load).
export function navalGeo(g, pid, base) {
  if (!g._aiNavalGeo) g._aiNavalGeo = new Map();
  const stamp = `${g.diploStamp || 0}|${g.buildings.length}|${g.mapType || ''}|${Math.floor((g.tick || 0) / CAP_EVERY)}`;
  const hit = g._aiNavalGeo.get(pid);
  if (hit && hit.stamp === stamp) return hit.geo;
  const w = g.w, h = g.h, n = w * h;
  const landCost = g.landCostFor(pid);
  const gates = g.gateOwner;
  const land = new Uint8Array(n), water = new Uint8Array(n);
  const q = new Int32Array(n);
  let qh = 0, qt = 0;
  const bx = clamp(Math.floor(base.x / TS), 0, w - 1), by = clamp(Math.floor(base.y / TS), 0, h - 1);
  const st0 = g.paths.nearestPassable(landCost, gates, pid, bx, by, 6);
  if (st0) { land[st0.y * w + st0.x] = 1; q[qt++] = st0.y * w + st0.x; }
  while (qh < qt) {
    const c = q[qh++], cx = c % w, cy = (c / w) | 0;
    for (let k = 0; k < 4; k++) {
      const nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = cy + (k === 2 ? 1 : k === 3 ? -1 : 0);
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (land[ni] || !g.paths.passable(landCost, gates, pid, ni)) continue;
      land[ni] = 1; q[qt++] = ni;
    }
  }
  // Open sea: water connected to the map edge (ships on landlocked lakes or pockets can never reach another island).
  qh = 0; qt = 0;
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) {
    const i = y * w + x;
    if (!water[i] && g.costShip[i] > 0) { water[i] = 1; q[qt++] = i; }
  }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) {
    const i = y * w + x;
    if (!water[i] && g.costShip[i] > 0) { water[i] = 1; q[qt++] = i; }
  }
  if (qt === 0) {
    // no water on the map border: fall back to water touching our own coast
    for (let i = 0; i < n; i++) {
      if (!land[i]) continue;
      const cx = i % w, cy = (i / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx, ny = cy + dy;
        if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
        const ni = ny * w + nx;
        if (water[ni] || g.costShip[ni] <= 0) continue;
        water[ni] = 1; q[qt++] = ni;
      }
    }
  }
  while (qh < qt) {
    const c = q[qh++], cx = c % w, cy = (c / w) | 0;
    for (let k = 0; k < 4; k++) {
      const nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = cy + (k === 2 ? 1 : k === 3 ? -1 : 0);
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (water[ni] || g.costShip[ni] <= 0) continue;
      water[ni] = 1; q[qt++] = ni;
    }
  }
  const geo = { stamp, w, h, land, water, landCost };
  g._aiNavalGeo.set(pid, { stamp, geo });
  return geo;
}

// Is a point on (or within r tiles of) land connected to our base by land?
export function isLandReachable(g, pid, geo, x, y, r = 2) {
  const w = g.w, h = g.h;
  const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const nx = tx + dx, ny = ty + dy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    if (geo.land[ny * w + nx]) return true;
  }
  return false;
}

// A sea tile in our reachable waters that lies next to some land near a point (staging / approach).
export function coastApproach(g, pid, geo, x, y, rad) {
  const w = g.w, h = g.h;
  const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
  for (let r = 1; r <= rad; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const nx = tx + dx, ny = ty + dy;
      if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
      const i = ny * w + nx;
      if (!geo.water[i] || g.costShip[i] <= 0) continue;
      for (let ay = -1; ay <= 1; ay++) for (let ax = -1; ax <= 1; ax++) {
        const lx = nx + ax, ly = ny + ay;
        if (lx < 0 || ly < 0 || lx >= w || ly >= h) continue;
        if (geo.landCost[ly * w + lx] > 0) return { x: (nx + 0.5) * TS, y: (ny + 0.5) * TS, tx: nx, ty: ny };
      }
    }
  }
  return null;
}

// ------------------------------------------------------------------ docks
// Best dock site: water tile next to our reachable shore, open sea nearby, nearest to the base.
export function findDockSite(g, pid, base, geo) {
  const w = g.w, h = g.h;
  let best = null, bd = 1e18;
  for (let ty = 2; ty < h - 2; ty++) for (let tx = 2; tx < w - 2; tx++) {
    const i = ty * w + tx;
    if (g.terrain[i] !== T.WATER) continue;
    const bx = tx - 1, by = ty - 1;
    if (!g.canPlace(pid, 'dock', bx, by)) continue;
    // open, sea-connected water for ships to spawn and moor, and reachable own shore for the builders
    let sea = 0, shore = 0;
    for (let yy = by - 1; yy <= by + 3; yy++) for (let xx = bx - 1; xx <= bx + 3; xx++) {
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = yy * w + xx;
      if (g.costShip[j] > 0 && geo.water[j]) sea++;
      if (geo.land[j]) shore++;
    }
    if (sea < 5 || shore < 1) continue;
    // The 3x3 dock itself blocks ships: the water around it must still lead to the open sea after it is built.
    const X0 = Math.max(0, bx - 4), Y0 = Math.max(0, by - 4), X1 = Math.min(w - 1, bx + 6), Y1 = Math.min(h - 1, by + 6);
    const LW = X1 - X0 + 1, LH = Y1 - Y0 + 1;
    const loc = new Uint8Array(LW * LH);
    const lxq = [], lyq = [];
    for (let yy = by - 1; yy <= by + 3; yy++) for (let xx = bx - 1; xx <= bx + 3; xx++) {
      if (xx >= bx && xx <= bx + 2 && yy >= by && yy <= by + 2) continue;
      if (xx < X0 || yy < Y0 || xx > X1 || yy > Y1) continue;
      const j = yy * w + xx;
      if (g.costShip[j] <= 0 || !geo.water[j]) continue;
      const li = (yy - Y0) * LW + (xx - X0);
      if (!loc[li]) { loc[li] = 1; lxq.push(xx); lyq.push(yy); }
    }
    let open = false;
    for (let qi = 0; qi < lxq.length && !open; qi++) {
      const qx = lxq[qi], qy = lyq[qi];
      if (qx === X0 || qy === Y0 || qx === X1 || qy === Y1) { open = true; break; }
      for (let d4 = 0; d4 < 4; d4++) {
        const nx2 = qx + (d4 === 0 ? 1 : d4 === 1 ? -1 : 0), ny2 = qy + (d4 === 2 ? 1 : d4 === 3 ? -1 : 0);
        if (nx2 < X0 || ny2 < Y0 || nx2 > X1 || ny2 > Y1) continue;
        if (nx2 >= bx && nx2 <= bx + 2 && ny2 >= by && ny2 <= by + 2) continue;
        const li = (ny2 - Y0) * LW + (nx2 - X0);
        if (loc[li]) continue;
        const j = ny2 * w + nx2;
        if (g.costShip[j] <= 0 || !geo.water[j]) continue;
        loc[li] = 1; lxq.push(nx2); lyq.push(ny2);
      }
    }
    if (!open) continue;
    const d = dist2((tx + 0.5) * TS, (ty + 0.5) * TS, base.x, base.y);
    if (d < bd) { bd = d; best = { bx, by, x: (bx + 1.5) * TS, y: (by + 1.5) * TS }; }
  }
  return best;
}

// Water tiles next to our shore where transport ships can moor so soldiers can walk aboard.
export function findMusterSpots(g, pid, geo, base, dock, count = 4) {
  const w = g.w, h = g.h;
  const cx = Math.floor((dock ? dock.x : base.x) / TS), cy = Math.floor((dock ? dock.y : base.y) / TS);
  const out = [];
  for (let r = 1; r <= 11 && out.length < count; r++) {
    const ring = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const tx = cx + dx, ty = cy + dy;
      if (tx < 1 || ty < 1 || tx >= w - 1 || ty >= h - 1) continue;
      const i = ty * w + tx;
      if (g.costShip[i] <= 0 || !geo.water[i]) continue;
      let shore = false;
      for (let ay = -1; ay <= 1 && !shore; ay++) for (let ax = -1; ax <= 1; ax++) {
        if (!ax && !ay) continue;
        const lx = tx + ax, ly = ty + ay;
        if (lx < 0 || ly < 0 || lx >= w || ly >= h) continue;
        if (geo.land[ly * w + lx]) { shore = true; break; }
      }
      if (!shore) continue;
      ring.push({ x: (tx + 0.5) * TS, y: (ty + 0.5) * TS, tx, ty, d: dx * dx + dy * dy });
    }
    ring.sort((a, b) => a.d - b.d || a.ty - b.ty || a.tx - b.tx);
    for (const s of ring) {
      if (out.length >= count) break;
      let ok = true;
      for (const o of out) if (Math.abs(o.tx - s.tx) + Math.abs(o.ty - s.ty) < 2) { ok = false; break; }
      if (ok) out.push({ x: s.x, y: s.y, tx: s.tx, ty: s.ty });
    }
  }
  return out;
}

// ------------------------------------------------------------------ personalities & difficulty
// Every leader type plans its fleet differently. Difficulty changes reaction speed, caution and
// how well the fleet is escorted, never the resources the AI gets.
export function navalProfile(pers, d) {
  const agg = pers.aggression || 0;
  const aggressive = agg >= 0.7;
  const defensive = !aggressive && pers.wall >= 0.8;
  const economic = !aggressive && !defensive && pers.wonder >= 0.55;
  const expansion = !aggressive && !defensive && !economic && pers.expansion >= 0.75;
  const re = d.reaction != null ? d.reaction : 0.75;
  let waveMul = 0.85, escortRatio = 1.0, prepVill = 9;
  if (aggressive) { waveMul = 0.62; escortRatio = 0.5; prepVill = 7; }
  else if (defensive) { waveMul = 1.2; escortRatio = 1.6; prepVill = 10; }
  else if (economic) { waveMul = 1.25; escortRatio = 1.0; prepVill = 13; }
  else if (expansion) { waveMul = 0.8; escortRatio = 0.85; prepVill = 8; }
  waveMul *= 0.85 + 0.25 * re;
  let retreatRatio = 1.0;
  if (aggressive) retreatRatio = 1.35; else if (defensive) retreatRatio = 0.85;
  else if (economic) retreatRatio = 1.05; else if (expansion) retreatRatio = 1.12;
  retreatRatio *= 1.45 - 0.65 * re; // easy: slower to react; expert: pulls out earlier
  return {
    aggressive, defensive, economic, expansion, waveMul, escortRatio, prepVill, retreatRatio,
    orderEvery: 6 - 3.6 * re, reaction: re,
  };
}

function enemyRef(g, pid, st, q) {
  // Nearest remembered enemy building of q; otherwise the public starting grounds of q.
  let best = null, bd = 1e18;
  if (st.seenBld) {
    for (const k of Object.keys(st.seenBld)) {
      const ent = g.byId.get(+k);
      if (!ent || ent.dead || ent.owner !== q.id || !g.isEnemy(pid, ent.owner)) continue;
      let d = dist2(q.startX, q.startY, ent.x, ent.y);
      if (ent.type === 'town_center') d *= 0.35;
      if (d < bd) { bd = d; best = { x: ent.x, y: ent.y, id: ent.id, known: true }; }
    }
  }
  if (best) return best;
  return { x: q.startX, y: q.startY, id: 0, known: false };
}

function pickTarget(g, pid, st, nv, geo, base) {
  let best = null, bestScore = 1e18;
  for (const q of g.players) {
    if (q.id === pid || q.defeated || !g.isEnemy(pid, q.id)) continue;
    let ref = null;
    if (st.seenBld) {
      for (const k of Object.keys(st.seenBld)) {
        const ent = g.byId.get(+k);
        if (!ent || ent.dead || ent.owner !== q.id) continue;
        let s = dist2(base.x, base.y, ent.x, ent.y);
        if (ent.type === 'town_center') s *= 0.45;
        if (q.id === nv.targetPid) s *= 0.5;
        if (!ref || s < ref.s) ref = { x: ent.x, y: ent.y, id: ent.id, s };
      }
    }
    if (!ref) {
      const s = dist2(base.x, base.y, q.startX, q.startY) * 1.35 * (q.id === nv.targetPid ? 0.5 : 1);
      ref = { x: q.startX, y: q.startY, id: 0, s };
    }
    // Enemies reachable by land are the business of the land army, not of the fleet.
    if (isLandReachable(g, pid, geo, ref.x, ref.y, 2)) continue;
    if (!coastApproach(g, pid, geo, ref.x, ref.y, 14)) continue;
    if (ref.s < bestScore) { bestScore = ref.s; best = { pid: q.id, id: ref.id, x: ref.x, y: ref.y }; }
  }
  return best;
}

// ------------------------------------------------------------------ planning (before economy spending)
export function analyzeNaval(g, pid, st, p, pers, d, base, opts = {}) {
  const nv = ensureNaval(st);
  const geo = navalGeo(g, pid, base);
  const prof = navalProfile(pers, d);
  const plan = {
    geo, profile: prof, acrossWater: false, landEnemy: false, prepare: false,
    wantDock: false, needDock: false, needShips: false, fleetReady: false, conserveWood: false, woodPoor: false,
    waveSize: 0, transportsNeeded: 0, escortsWanted: 0, escortsMin: 0,
    reserveWood: 0, target: null, savingAge: !!opts.savingAge, threat: !!opts.threat,
  };
  let villagers = 0, transports = 0, warships = 0, armyAvail = 0;
  const busyIds = new Set();
  if (nv.assault && nv.assault.ids) for (const id of nv.assault.ids) busyIds.add(id);
  if (nv.inv && nv.inv.ships) for (const k in nv.inv.ships) for (const id of nv.inv.ships[k]) busyIds.add(id);
  for (const u of g.units) {
    if (u.owner !== pid || u.dead || u.garrison) continue;
    if (u.type === 'villager') { villagers++; continue; }
    if (u.isShip) {
      const def = UNITS[u.type];
      if (def.capacity) transports++;
      else if (def.atk > 0) warships++;
      continue;
    }
    const ud = UNITS[u.type];
    // only real soldiers count: villagers and scouts defend the island but never sail with the wave
    if (ud && ['infantry', 'archer', 'cavalry', 'siege'].includes(ud.cls) && !ud.worker && !ud.trader && u.type !== 'scout' && !busyIds.has(u.id)) {
      const ti = clamp(Math.floor(u.y / TS), 0, g.h - 1) * g.w + clamp(Math.floor(u.x / TS), 0, g.w - 1);
      if (geo.land[ti]) armyAvail++;
    }
  }
  let queuedT = 0, queuedW = 0, hasDock = false;
  for (const b of g.buildings) {
    if (b.owner !== pid || b.dead) continue;
    if (b.type !== 'dock') continue;
    hasDock = true;
    for (const q of b.queue) {
      const qd = UNITS[q.type];
      if (!qd) continue;
      if (qd.capacity) queuedT++;
      else if (qd.cls === 'naval' && qd.atk > 0) queuedW++;
    }
  }
  let rivalAcross = false;
  for (const q of g.players) {
    if (q.id === pid || q.defeated || g.isAlly(pid, q.id)) continue;
    const ref = enemyRef(g, pid, st, q);
    const landOk = isLandReachable(g, pid, geo, ref.x, ref.y, 3);
    if (g.isEnemy(pid, q.id)) {
      if (landOk) plan.landEnemy = true;
      else if (coastApproach(g, pid, geo, ref.x, ref.y, 14)) rivalAcross = true;
    } else if (!landOk && coastApproach(g, pid, geo, ref.x, ref.y, 14)) {
      // a neighbour at peace across the water: keep the dock and a fleet ready for the day war comes
      rivalAcross = true;
    }
  }
  const target = pickTarget(g, pid, st, nv, geo, base);
  plan.target = target;
  plan.acrossWater = !!target;
  plan.rivalAcross = rivalAcross;
  const cap = UNITS.transport_ship.capacity;
  const targetArmy = Math.min(Math.floor(p.popCap * 0.65), 10 + Math.floor(villagers * 0.7) + p.age * 6 + (pers.aggression > 0.7 ? 4 : 0));
  // Waves grow with experience and time: a repelled landing is answered with a larger fleet instead of the same small raid.
  const escBoost = 1 + Math.min(0.9, 0.18 * Math.max(0, (nv.stats && nv.stats.invasions) || 0)) + Math.min(0.5, Math.max(0, (g.time - 600) / 900) * 0.25);
  let wave = clamp(Math.round(d.armyTier * pers.attackFactor * prof.waveMul * escBoost), 4, 30);
  wave = Math.max(5, Math.min(wave, Math.max(5, targetArmy - 1)));
  const fails = Math.max(0, (nv.stats && nv.stats.fails) || 0);
  if (fails >= 1) {
    // a landing was wiped out: mass a real army instead of trickling small raids into the defence
    const mass = Math.min(30, 8 + d.armyTier * 0.8 + 3 * Math.min(4, fails));
    wave = Math.max(wave, Math.round(mass));
    wave = Math.max(5, Math.min(wave, Math.max(5, targetArmy - 1)));
  } else if (armyAvail > 0 && nv.inv.stage === 'none' && !(nv.assault && nv.assault.ids && nv.assault.ids.length)) {
    // first wave: never plan more than the army we actually have on the home island
    wave = Math.min(wave, Math.max(5, Math.min(30, Math.round(armyAvail * 0.9))));
  }
  let shipsN = Math.max(1, Math.ceil(wave / cap));
  if (shipsN > 1 && wave < (shipsN - 0.5) * cap) { shipsN -= 1; wave = shipsN * cap; }
  plan.waveSize = wave;
  plan.transportsNeeded = clamp(shipsN, 1, 4);
  plan.escortsWanted = Math.min(5, Math.max(1, Math.ceil(plan.transportsNeeded * prof.escortRatio * (0.7 + 0.5 * prof.reaction))));
  plan.escortsMin = prof.aggressive ? Math.max(0, plan.escortsWanted - 1) : Math.ceil(plan.escortsWanted * 0.75);
  const gateVill = prof.prepVill + (prof.reaction <= 0.5 ? 1 : 0);
  plan.prepare = plan.acrossWater && p.age >= 1 && villagers >= gateVill;
  // Wood-poor island (few trees on our land): protect the wood for the dock and the first fleet.
  let trees = 0;
  if (rivalAcross) {
    for (const r of g.resources) {
      if (r.dead || r.amount <= 0 || r.rtype !== 'tree') continue;
      if (!g.isExploredPx(pid, r.x, r.y)) continue;
      const rx = Math.floor(r.x / TS), ry = Math.floor(r.y / TS);
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = rx + dx, ny = ry + dy;
        if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
        if (geo.land[ny * g.w + nx]) { near = true; break; }
      }
      if (near) trees++;
    }
  }
  let ourLand = 0;
  for (let i = 0; i < geo.land.length; i++) if (geo.land[i]) ourLand++;
  plan.woodPoor = rivalAcross && ourLand < 260 && trees < 26;
  plan.woodPoorLvl = !plan.woodPoor ? 0 : (trees < 12 ? 1 : 2);
  if (plan.woodPoorLvl) {
    // a small island cannot pay for a large fleet: keep the first wave affordable
    const maxShips = plan.woodPoorLvl === 1 ? 1 : 2;
    plan.transportsNeeded = Math.min(plan.transportsNeeded, maxShips);
    plan.waveSize = Math.min(plan.waveSize, maxShips * UNITS.transport_ship.capacity);
    plan.escortsWanted = Math.min(plan.escortsWanted, 1);
    plan.escortsMin = Math.min(plan.escortsMin, 1);
  }
  plan.wantDock = rivalAcross && (plan.prepare || villagers >= (plan.woodPoor ? 4 : 8));
  const missT = Math.max(0, plan.transportsNeeded - (transports + queuedT));
  const missW = Math.max(0, plan.escortsWanted - (warships + queuedW));
  plan.needDock = plan.wantDock && !hasDock;
  plan.fleetReady = transports + queuedT >= plan.transportsNeeded && warships + queuedW >= Math.max(1, plan.escortsMin);
  plan.conserveWood = plan.woodPoor && rivalAcross && !plan.fleetReady && trees > 0;
  if (plan.wantDock) {
    let rw = 0;
    if (!hasDock) rw = 150;
    else if (plan.prepare) rw = missT > 0 ? 100 : (missW > 0 ? 150 : 0);
    // no trees left on a small island: holding wood for ships can never pay off, let the economy live
    if (plan.woodPoor && trees === 0) rw = 0;
    plan.reserveWood = rw;
    plan.needShips = plan.prepare && (missT > 0 || missW > 0);
  }
  // population to keep free for the ships of the fleet (so a full land army cannot lock the navy out)
  plan.missPop = 0;
  if (plan.wantDock && plan.prepare) {
    const tPop = UNITS.transport_ship.pop || 2;
    const wPop = (UNITS.warship && UNITS.warship.pop) || 2;
    plan.missPop = Math.max(0, plan.transportsNeeded - (transports + queuedT)) * tPop +
      Math.max(0, Math.max(1, plan.escortsMin) - (warships + queuedW)) * wPop;
  }
  nv.reserveWood = plan.reserveWood;
  nv.conserveWood = plan.conserveWood;
  nv.woodPoor = plan.woodPoor;
  nv.needDock = plan.needDock;
  return plan;
}

// ------------------------------------------------------------------ helpers
function unitPower(u) {
  return (u.atk + (u.buildingAtk || 0) * 0.5) * (0.35 + 0.65 * u.hp / Math.max(1, u.maxHp)) + 2;
}

function navalPower(u) {
  return ((u.atk || 0) * 1.4 + (u.buildingAtk || 0) * 0.4) * (0.35 + 0.65 * u.hp / Math.max(1, u.maxHp)) + 2;
}

function waveUnitScore(u) {
  const cls = UNITS[u.type].cls;
  return (u.atk + (u.buildingAtk || 0) * 0.6 + 10 * u.hp / Math.max(1, u.maxHp)) + (cls === 'infantry' ? 4 : 0);
}

// Pick a mixed army for the ships: infantry first, then ranged, cavalry and a few siege engines.
function pickWaveUnits(cands, want) {
  if (want <= 0) return [];
  const caps = {
    infantry: Math.ceil(want * 0.6), archer: Math.ceil(want * 0.4),
    cavalry: Math.ceil(want * 0.3), siege: want >= 8 ? Math.max(1, Math.floor(want * 0.15)) : 0,
  };
  const sorted = cands.slice().sort((a, b) => waveUnitScore(b) - waveUnitScore(a) || a.id - b.id);
  const out = [], counts = { infantry: 0, archer: 0, cavalry: 0, siege: 0 }, used = new Set();
  const seq = ['infantry', 'archer', 'infantry', 'cavalry', 'infantry', 'archer', 'siege'];
  let progress = true;
  while (out.length < want && progress) {
    progress = false;
    for (const cls of seq) {
      if (out.length >= want) break;
      if (counts[cls] >= caps[cls]) continue;
      const u = sorted.find(x => !used.has(x.id) && UNITS[x.type].cls === cls);
      if (!u) continue;
      used.add(u.id); out.push(u); counts[cls]++; progress = true;
    }
  }
  for (const u of sorted) { if (out.length >= want) break; if (!used.has(u.id)) { used.add(u.id); out.push(u); } }
  return out;
}

function navBuilder(g, pid, x, y) {
  let best = 0, bs = 1e18;
  for (const u of g.units) {
    if (u.owner !== pid || u.type !== 'villager' || u.garrison || u.dead) continue;
    let s = dist2(u.x, u.y, x, y);
    if (u.order.type === 'idle') s -= 1e9;
    else if (u.order.type === 'build') s += 1e8;
    else if (u.order.type === 'gather' && u.carry.amount > 6) s += 5e7;
    if (s < bs) { bs = s; best = u.id; }
  }
  return best;
}

// Prefer the realm's own unique ship when it can fight, then the strongest hull the dock can afford.
// This lets Thalassara field Tide Reavers and every realm upgrade to Advanced Warships in the last age.
export function pickWarship(g, pid, list) {
  const p = g.players[pid];
  const civ = CIV_BY_ID[p.civ] || {};
  const uq = civ.uniqueUnit;
  const order = [];
  if (uq && UNITS[uq] && UNITS[uq].cls === 'naval' && UNITS[uq].atk > 0) order.push(uq);
  order.push('advanced_warship', 'warship', 'thalassara_reaver');
  for (const t of order) {
    if (!list.includes(t)) continue;
    if (g.canAfford(pid, g.unitCost(pid, t)) && g.popSpace(pid) >= UNITS[t].pop) return t;
  }
  return null;
}

// ------------------------------------------------------------------ landing site evaluation
// The land mass on which a target point stands (walkable terrain, borders ignored). The landing
// site and the staging water must belong to this land mass, never to our own island or a rock.
export function targetLandmass(g, x, y) {
  const w = g.w, h = g.h, cost = g.costLand;
  const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
  let start = -1;
  for (let r = 0; r <= 5 && start < 0; r++) {
    for (let dy = -r; dy <= r && start < 0; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const nx = tx + dx, ny = ty + dy;
      if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
      const i = ny * w + nx;
      if (cost[i] > 0) { start = i; break; }
    }
  }
  if (start < 0) return null;
  const mask = new Uint8Array(w * h), cells = [start], q = [start];
  mask[start] = 1;
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi], cx = c % w, cy = (c / w) | 0;
    for (let k = 0; k < 4; k++) {
      const nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = cy + (k === 2 ? 1 : k === 3 ? -1 : 0);
      if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
      const ni = ny * w + nx;
      if (mask[ni] || cost[ni] <= 0) continue;
      mask[ni] = 1; q.push(ni); cells.push(ni);
    }
  }
  return { mask, cells, tx, ty, x, y };
}

// Reachable sea tile next to a land mass, nearest to the point the fleet wants to approach.
export function approachWater(g, pid, geo, land, nearX, nearY) {
  if (!land) return null;
  const w = g.w, h = g.h;
  const ntx = Math.floor((nearX != null ? nearX : land.x) / TS), nty = Math.floor((nearY != null ? nearY : land.y) / TS);
  let best = null, bd = 1e18;
  for (const c of land.cells) {
    const cx = c % w, cy = (c / w) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = cx + dx, ny = cy + dy;
      if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
      const j = ny * w + nx;
      if (g.costShip[j] <= 0 || !geo.water[j]) continue;
      const d = (nx - ntx) * (nx - ntx) + (ny - nty) * (ny - nty);
      if (d < bd) { bd = d; best = { x: (nx + 0.5) * TS, y: (ny + 0.5) * TS, tx: nx, ty: ny }; }
    }
  }
  return best;
}

// Chooses a shore tile on the target's land mass from what the AI has explored (fog respected).
// High score = safe landing: close to the target settlement, outside tower cover, away from visible
// enemy armies, with open ground and resources for a foothold, and a free water tile nearby.
export function findLandingSpot(g, pid, st, geo, targetX, targetY, opts = {}) {
  const w = g.w, h = g.h;
  const radius = opts.radius || 20;
  const pers = opts.pers || {};
  const defensive = !!opts.defensive;
  const fog = g.fog[pid];
  const landCost = g.landCostFor(pid);
  const land = opts.land || targetLandmass(g, targetX, targetY);
  if (!land) return null;
  const ttx = Math.floor(targetX / TS), tty = Math.floor(targetY / TS);
  const y0 = Math.max(1, tty - radius), y1 = Math.min(h - 2, tty + radius);
  const x0 = Math.max(1, ttx - radius), x1 = Math.min(w - 2, ttx + radius);
  // Known enemy defences (seen earlier or visible now) and visible enemy armies.
  const towers = [], enemyArmy = [];
  for (const b of g.buildings) {
    if (b.dead || b.owner === pid || !g.isEnemy(pid, b.owner)) continue;
    const seen = g.isVisiblePx(pid, b.x, b.y) || (st && st.seenBld && st.seenBld[b.id]);
    if (!seen) continue;
    const def = BUILDINGS[b.type];
    if (def && def.attack) towers.push({ x: b.x, y: b.y, range: def.attack.range * (defensive ? 1.2 : 1.05) + 1.2 * TS });
  }
  for (const u of g.units) {
    if (u.dead || u.garrison || u.owner === pid || !g.isEnemy(pid, u.owner)) continue;
    const cls = UNITS[u.type].cls;
    if (!['infantry', 'archer', 'cavalry', 'siege'].includes(cls)) continue;
    if (!g.isVisiblePx(pid, u.x, u.y)) continue;
    enemyArmy.push({ x: u.x, y: u.y, p: unitPower(u) });
  }
  let best = null, bestScore = -1e18;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * w + x;
    if (!land.mask[i]) continue; // only the target's land mass: never our own island or an empty rock
    if (g.costLand[i] <= 0 || landCost[i] <= 0 || g.gateOwner[i]) continue;
    if (fog[i] === 0) continue; // never plan a landing on unexplored ground
    const cx = (x + 0.5) * TS, cy = (y + 0.5) * TS;
    // free water tile right next to the landing tile for the ships. Every land tile that touches the
    // mooring tile must belong to the target land mass: when troops go ashore, the nearest shore to the
    // ship has to be the chosen beach and never a different islet across a channel.
    let park = null, pd = 1e9;
    for (let r = 1; r <= 1 && !park; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
        const j = ny * w + nx;
        if (g.costShip[j] <= 0 || !geo.water[j]) continue;
        let clean = true;
        for (let ay = -1; ay <= 1 && clean; ay++) for (let ax = -1; ax <= 1; ax++) {
          if (!ax && !ay) continue;
          const li = (ny + ay) * w + (nx + ax);
          if (g.costLand[li] > 0 && !land.mask[li]) { clean = false; break; }
        }
        if (!clean) continue;
        if (dx * dx + dy * dy < pd) { pd = dx * dx + dy * dy; park = { x: (nx + 0.5) * TS, y: (ny + 0.5) * TS }; }
      }
    }
    if (!park) continue;
    // open ground around the beachhead: room to land, regroup and hold
    let open = 0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (g.costLand[j] > 0 && landCost[j] > 0) open++;
    }
    if (open < 14) continue;
    let score = -2.0 * Math.hypot(x - ttx, y - tty) + Math.min(open, 60) * 0.22;
    // enemy defensive structures: stay out of tower cover
    for (const t of towers) {
      const d = Math.hypot(t.x - cx, t.y - cy);
      if (d < t.range) score -= 240 + (t.range - d) * 2.4;
    }
    // nearby enemy armies
    let armyPen = 0, adjacent = 0;
    for (const e of enemyArmy) {
      const d = Math.hypot(e.x - cx, e.y - cy);
      if (d < 10 * TS) { armyPen += e.p * 1.5 * (1 - d / (10 * TS)); if (d < 5 * TS) adjacent++; }
    }
    score -= armyPen + adjacent * 70;
    // resources near the landing site make the foothold sustainable
    let res = 0;
    for (const e of g.resources) {
      if (e.dead || e.amount <= 0) continue;
      const rt = e.rtype;
      if (rt === 'fish') {
        const d = Math.hypot(e.x - cx, e.y - cy);
        if (d < 8 * TS && g.isVisiblePx(pid, e.x, e.y)) res += 2;
      } else if (rt === 'tree' || rt === 'gold' || rt === 'stone' || rt === 'berries') {
        const d = Math.hypot(e.x - cx, e.y - cy);
        if (d < 7 * TS && fog[Math.floor(e.y / TS) * w + Math.floor(e.x / TS)] > 0) res += 2.5;
      }
    }
    res = Math.min(res, 14);
    score += res * (pers.expansion >= 0.75 ? 1.6 : 1);
    if (pers.expansion >= 0.75) score += Math.min(open, 60) * 0.1;
    if (score > bestScore) {
      bestScore = score;
      best = { x: cx, y: cy, tx: x, ty: y, parkX: park.x, parkY: park.y, score };
    }
  }
  return best;
}

// ------------------------------------------------------------------ fleet threat evaluation
export function evalNavalThreat(g, pid, waveShips, warships, prof) {
  const fleet = waveShips.length ? waveShips : warships;
  if (!fleet.length) return { enemyNear: false, outmatched: false, engage: false, engageId: 0, enemyPow: 0, ourPow: 0 };
  let cx = 0, cy = 0;
  for (const s of fleet) { cx += s.x; cy += s.y; }
  cx /= fleet.length; cy /= fleet.length;
  let ourPow = 0, enemyPow = 0, enemyNear = false, bestTarget = 0, bd = 1e18, count = 0;
  for (const u of g.units) {
    if (u.dead || u.garrison || !u.isShip) continue;
    const def = UNITS[u.type];
    if (u.owner === pid) {
      if (def.atk > 0 && Math.hypot(u.x - cx, u.y - cy) < 22 * TS) ourPow += navalPower(u);
      continue;
    }
    if (!g.isEnemy(pid, u.owner)) continue;
    const armed = def.atk > 0;
    const loadedTransport = def.capacity > 0 && u.cargo && u.cargo.length > 0;
    if (!armed && !loadedTransport) continue;
    if (!g.isVisiblePx(pid, u.x, u.y)) continue;
    const dd = Math.hypot(u.x - cx, u.y - cy);
    if (dd > 18 * TS) continue;
    if (waveShips.length) {
      let minT = 1e9;
      for (const s of waveShips) minT = Math.min(minT, Math.hypot(u.x - s.x, u.y - s.y));
      if (minT > 14 * TS) continue;
      if (minT < 8 * TS) enemyNear = true;
    } else if (dd < 12 * TS) enemyNear = true;
    count++;
    enemyPow += armed ? navalPower(u) : 1.5;
    if (dd < bd) { bd = dd; bestTarget = u.id; }
  }
  if (!count) return { enemyNear: false, outmatched: false, engage: false, engageId: 0, enemyPow: 0, ourPow };
  const outmatched = enemyPow > Math.max(6, ourPow * prof.retreatRatio);
  const engage = !outmatched && ourPow >= enemyPow * 1.25 && bd < 12 * TS;
  return { enemyNear, outmatched, engage, engageId: engage ? bestTarget : 0, enemyPow, ourPow };
}

function pickAssaultTarget(g, pid, st, tpid, cx, cy, badAtk) {
  let best = null, bd = 1e18;
  const consider = (ent) => {
    if (!ent || ent.dead || ent.kind !== 'building' || ent.owner !== tpid || !g.isEnemy(pid, ent.owner)) return;
    // A landing force only stops for what matters: the town centre, military buildings and defences. Farms and
    // houses are ignored so the wave keeps marching on the settlement instead of plundering the outskirts.
    if (!['town_center', 'barracks', 'archery_range', 'stable', 'siege_workshop', 'watchtower', 'fortified_tower', 'castle', 'wonder'].includes(ent.type)) return;
    if (badAtk && badAtk[ent.id] > g.time) return;
    let d = dist2(cx, cy, ent.x, ent.y);
    // The town centre ends the war: always the first target when it is known. Military buildings come next.
    if (ent.type === 'town_center') d *= 0.03;
    else if (ent.type === 'barracks' || ent.type === 'archery_range' || ent.type === 'stable' || ent.type === 'siege_workshop') d *= 0.4;
    else if (ent.type === 'wonder' || ent.type === 'castle') d *= 0.5;
    if (d < bd) { bd = d; best = ent; }
  };
  if (st.known) for (const k of Object.keys(st.known)) { const e = st.known[k]; if (e.kind === 'building') consider(g.byId.get(e.id)); }
  if (st.seenBld) for (const k of Object.keys(st.seenBld)) consider(g.byId.get(+k));
  return best;
}

// Nearest unexplored passable land tile around a point, so a landed army keeps searching for the enemy.
function assaultExploreTarget(g, pid, cx, cy) {
  const w = g.w, h = g.h, fog = g.fog[pid], cost = g.landCostFor(pid);
  const tx = Math.floor(cx / TS), ty = Math.floor(cy / TS);
  let best = null, bd = 1e18;
  for (let dy = -16; dy <= 16; dy++) for (let dx = -16; dx <= 16; dx++) {
    const nx = tx + dx, ny = ty + dy;
    if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
    const i = ny * w + nx;
    if (fog[i] !== 0 || cost[i] <= 0 || g.gateOwner[i]) continue;
    const d = dx * dx + dy * dy;
    if (d < bd && d >= 9) { bd = d; best = { x: (nx + 0.5) * TS, y: (ny + 0.5) * TS }; }
  }
  return best;
}

// ------------------------------------------------------------------ main naval controller (every AI think)
export function updateNaval(g, pid, st, p, pers, d, base, plan) {
  const nv = ensureNaval(st);
  const geo = plan.geo;
  const time = g.time;
  const w = g.w, h = g.h;
  const cap = UNITS.transport_ship.capacity;
  const prof = plan.profile;
  const inv = nv.inv, as = nv.assault;

  // ---- fleet census
  const transports = [], warships = [];
  for (const u of g.units) {
    if (u.owner !== pid || u.dead || u.garrison || !u.isShip) continue;
    const def = UNITS[u.type];
    if (def.capacity) transports.push(u);
    else if (def.atk > 0) warships.push(u);
  }
  const tById = new Map(transports.map(s => [s.id, s]));

  // ---- dock & ship production
  const docks = g.buildings.filter(b => b.owner === pid && b.type === 'dock' && b.done && !b.dead);
  const dockAny = g.buildings.some(b => b.owner === pid && b.type === 'dock' && !b.dead);
  if (plan.wantDock && !dockAny && g.canAfford(pid, g.buildingCost(pid, 'dock')) && time - (nv.dockT ?? -999) > 3) {
    const site = findDockSite(g, pid, base, geo);
    if (site) {
      const builder = navBuilder(g, pid, site.x, site.y);
      if (g.act(pid, { type: 'place', btype: 'dock', tx: site.bx, ty: site.by, builders: builder ? [builder] : [], silent: true })) nv.dockT = time;
    }
  }
  const civNaval = CIV_BY_ID[p.civ] || {};
  const eliteShip = civNaval.uniqueUnit && UNITS[civNaval.uniqueUnit] && UNITS[civNaval.uniqueUnit].from.includes('dock') && UNITS[civNaval.uniqueUnit].cls === 'naval' && UNITS[civNaval.uniqueUnit].atk > 0 ? civNaval.uniqueUnit : null;
  const eliteHeld = !!(plan.eliteHold && eliteShip && p.age >= UNITS[eliteShip].age);
  const canBuildShips = !plan.savingAge || plan.conserveWood || (plan.acrossWater && plan.prepare);
  if (docks.length && canBuildShips) {
    const countType = (t) => { let n = 0; for (const u of g.units) if (u.owner === pid && !u.dead && u.type === t) n++; return n; };
    const queued = (pred) => { let n = 0; for (const b of docks) for (const q of b.queue) if (pred(q.type)) n++; return n; };
    let fishCount = countType('fishing_boat') + queued(t => t === 'fishing_boat');
    for (const b of docks) {
      if (b.queue.length >= 2) continue;
      const list = g.trainableUnits(pid, b.type);
      const afford = (t) => g.canAfford(pid, g.unitCost(pid, t)) && g.popSpace(pid) >= UNITS[t].pop;
      // While the realm's unique flagship is being saved for, only that ship may use the Dock.
      if (eliteHeld) {
        if (list.includes(eliteShip) && countType(eliteShip) + queued(t => t === eliteShip) < 1 && afford(eliteShip) && b.queue.length < 2) {
          g.act(pid, { type: 'train', building: b.id, unit: eliteShip, silent: true });
        }
        continue;
      }
      if (list.includes('fishing_boat') && fishCount < 2 && afford('fishing_boat')) {
        if (g.act(pid, { type: 'train', building: b.id, unit: 'fishing_boat', silent: true })) fishCount++;
        continue;
      }
      const tList = list.filter(t => UNITS[t].capacity > 0).sort((a, c2) => UNITS[a].capacity - UNITS[c2].capacity || (a < c2 ? -1 : 1));
      const wList = list.filter(t => UNITS[t].cls === 'naval' && UNITS[t].atk > 0);
      const tCount = transports.length + queued(t => UNITS[t].capacity > 0);
      const wCount = warships.length + queued(t => UNITS[t].cls === 'naval' && UNITS[t].atk > 0);
      const tType = tList.find(t => afford(t));
      const wType = pickWarship(g, pid, wList);
      if (plan.prepare && tCount < plan.transportsNeeded && tType) {
        g.act(pid, { type: 'train', building: b.id, unit: tType, silent: true });
        continue;
      }
      let wantWars;
      if (plan.acrossWater) wantWars = plan.prepare ? plan.escortsWanted + (prof.defensive && !plan.woodPoor ? 1 : 0) : (p.age >= 1 && wCount < 1 ? 1 : 0);
      else wantWars = p.age >= 1 ? 3 : 0;
      if (wCount < wantWars && wType) {
        g.act(pid, { type: 'train', building: b.id, unit: wType, silent: true });
        continue;
      }
      // One flagship of the realm's own unique ship (Thalassara's Tide Reaver) joins a war fleet
      // even after the escort quota is full, so the unique ship is not locked out by earlier Warships.
      if (eliteShip && wList.includes(eliteShip) && wCount >= wantWars && countType(eliteShip) + queued(t => t === eliteShip) < 1 && afford(eliteShip)) {
        g.act(pid, { type: 'train', building: b.id, unit: eliteShip, silent: true });
      }
    }
  }

  // ---- home mooring (next to the dock, or next to our coast)
  const spots = findMusterSpots(g, pid, geo, base, docks[0] || null, 6);
  const home = spots[0] || { x: clamp(base.x, 2 * TS, (w - 2) * TS), y: clamp(base.y, 2 * TS, (h - 2) * TS) };

  // ---- target lock: keep the current enemy while a wave or a landing force is active
  const enemyOk = (qid) => qid >= 0 && g.players[qid] && !g.players[qid].defeated && g.isEnemy(pid, qid);
  // While a wave or a landing force is active the target stays locked, even through a short truce —
  // unless the target was wiped out in the meantime, then the next enemy is chosen.
  const tWiped = nv.targetPid >= 0 && (!g.players[nv.targetPid] || g.players[nv.targetPid].defeated);
  const locked = (as.ids.length > 0 || inv.stage !== 'none') && !tWiped && nv.targetPid >= 0;
  if (plan.target && (!locked || nv.targetPid < 0 || plan.target.pid === nv.targetPid)) {
    nv.targetPid = plan.target.pid; nv.targetId = plan.target.id; nv.tx = plan.target.x; nv.ty = plan.target.y;
  } else if (!locked && !enemyOk(nv.targetPid)) { nv.targetPid = -1; nv.tx = 0; nv.ty = 0; }

  // ---- cleanup wave assignments (ships lost, passengers dead, orders changed)
  for (const sid of Object.keys(inv.ships)) {
    const sh = tById.get(+sid);
    if (!sh) { delete inv.ships[sid]; delete inv.spot[sid]; nv.stats.lostTransports = (nv.stats.lostTransports || 0) + 1; continue; }
    const keep = [];
    for (const id of (inv.ships[sid] || [])) {
      const u = g.byId.get(id);
      if (!u || u.dead || u.owner !== pid) continue;
      const aboard = u.garrison === sh.id;
      const loading = u.order && u.order.type === 'load' && u.order.targetId === sh.id;
      if (aboard || loading) keep.push(id);
    }
    if (keep.length) inv.ships[sid] = keep;
    else if (!sh.cargo.length) { delete inv.ships[sid]; delete inv.spot[sid]; }
    else inv.ships[sid] = [];
  }

  // ---- landed force (assault): organise on the beachhead, then take the enemy buildings
  const hadAssault = as.ids.length > 0;
  as.ids = as.ids.filter(id => { const u = g.byId.get(id); return u && !u.dead && u.owner === pid && !u.garrison && !u.isShip; });
  if (hadAssault && !as.ids.length) {
    // the landing force was wiped out: remember it so the next wave is bigger
    const tp0 = g.players[nv.targetPid];
    if (tp0 && !tp0.defeated) nv.stats.fails = (nv.stats.fails || 0) + 1;
  }
  if (as.ids.length) {
    const tpid = nv.targetPid;
    if (!g.players[tpid] || g.players[tpid].defeated) as.ids.length = 0;
    else if (!enemyOk(tpid)) {
      // truce: hold the beachhead and wait for war to resume
      if (time - (as.orderT ?? -999) > 5) {
        g.act(pid, { type: 'order', units: as.ids, order: { type: 'attackMove', x: nv.landX || as.tx, y: nv.landY || as.ty }, silent: true });
        as.orderT = time;
      }
    } else {
      const units = [];
      let cx = 0, cy = 0, myPow = 0;
      for (const id of as.ids) { const u = g.byId.get(id); if (u) { units.push(u); cx += u.x; cy += u.y; myPow += unitPower(u); } }
      cx /= units.length; cy /= units.length;
      let enemyPow = 0, enemyNear = false;
      for (const u of g.units) {
        if (u.owner !== tpid || u.dead || u.garrison) continue;
        if (!['infantry', 'archer', 'cavalry', 'siege'].includes(UNITS[u.type].cls)) continue;
        if (!g.isVisiblePx(pid, u.x, u.y)) continue;
        const dx = u.x - cx, dy = u.y - cy;
        if (dx * dx + dy * dy <= (11 * TS) ** 2) { enemyPow += unitPower(u); enemyNear = true; }
      }
      let tgt = as.tid ? g.byId.get(as.tid) : null;
      if (tgt && (tgt.dead || tgt.owner !== tpid || !g.isEnemy(pid, tgt.owner))) { tgt = null; as.hpId = 0; }
      if (tgt) {
        // a building that takes no damage for a while is out of reach: remember it and go elsewhere
        if (as.hpId !== tgt.id) { as.hpId = tgt.id; as.hp = tgt.hp; as.hpT = time; }
        else if (tgt.hp < as.hp - 0.5) { as.hp = tgt.hp; as.hpT = time; }
        else if (time - as.hpT > 14) {
          as.badAtk[tgt.id] = time + 180; as.tid = 0; as.hpId = 0; tgt = null;
        }
      }
      if (!tgt) {
        tgt = pickAssaultTarget(g, pid, st, tpid, cx, cy, as.badAtk);
        if (tgt) { as.tid = tgt.id; as.tx = tgt.x; as.ty = tgt.y; as.orderT = -999; }
      }
      if (!tgt) {
        // no valuable target known: march on the enemy town centre (remembered, or the enemy's starting grounds),
        // then sweep the fog around it for buildings
        const dRef = Math.hypot(cx - nv.tx, cy - nv.ty);
        if (nv.tx && dRef > 5 * TS) { as.tx = nv.tx; as.ty = nv.ty; }
        else {
          const ex = assaultExploreTarget(g, pid, cx, cy);
          if (ex) { as.tx = ex.x; as.ty = ex.y; } else if (!as.tx && !as.ty) { as.tx = nv.tx; as.ty = nv.ty; }
        }
      }
      // A landing force that cannot move and has nothing to fight for a long time is stranded (for
      // example on a sealed pocket of the coast): give that landing up so the next, bigger wave can sail.
      if (time - (as.chkT || 0) > 30) {
        if (as.chkT && Math.hypot(cx - (as.chkX || 0), cy - (as.chkY || 0)) < 1.5 * TS) as.stuckN = (as.stuckN || 0) + 1;
        else as.stuckN = 0;
        as.chkT = time; as.chkX = cx; as.chkY = cy;
        if ((as.stuckN || 0) >= 2 && !tgt && !as.hpId && !enemyNear) {
          nv.stats.fails = (nv.stats.fails || 0) + 1;
          as.ids.length = 0; as.tid = 0; as.tx = 0; as.ty = 0; as.stuckN = 0; as.chkT = 0;
        }
      }
      const regroup = time < (as.holdUntil || 0) || (enemyNear && enemyPow > myPow * 1.35);
      const goalX = regroup ? (nv.landX || as.tx) : as.tx;
      const goalY = regroup ? (nv.landY || as.ty) : as.ty;
      const interval = regroup ? 4 : 7;
      if (as.ids.length && time - (as.orderT ?? -999) > interval) {
        let order;
        if (!regroup && tgt) {
          const reach = (tgt.size || 2) * TS * 0.5 + 8 * TS;
          order = Math.hypot(cx - tgt.x, cy - tgt.y) <= reach ? { type: 'attack', targetId: tgt.id } : { type: 'attackMove', x: tgt.x, y: tgt.y };
        } else {
          order = { type: 'attackMove', x: goalX, y: goalY };
        }
        g.act(pid, { type: 'order', units: as.ids, order, silent: true });
        as.orderT = time;
      }
    }
  } else { as.tid = 0; as.tx = 0; as.ty = 0; }

  // ---- loaded transports outside a wave (unload failed or wave interrupted): regroup into a wave
  if (inv.stage === 'none') {
    let any = false;
    for (const sh of transports) {
      if (!sh.cargo.length) continue;
      if (!inv.ships[sh.id] || !inv.ships[sh.id].length) inv.ships[sh.id] = sh.cargo.slice();
      any = true;
    }
    if (any) { inv.stage = 'sail'; inv.sailT = time; inv.orderT = -999; inv.landT = -999; inv.peaceT = 0; nv.landX = 0; nv.landY = 0; nv.parkX = 0; nv.parkY = 0; }
  }

  // ---- start a new wave at home
  const waveActive = inv.stage === 'load' || inv.stage === 'sail' || inv.stage === 'retreat' || inv.stage === 'regroup';
  if (!waveActive && plan.acrossWater && plan.prepare && enemyOk(nv.targetPid) && !plan.threat &&
      time - (nv.lastFailT ?? -999) > 20 && time - (nv.lastWaveT ?? -999) > 8) {
    const assaultAlive = as.ids.length > 0;
    let need = assaultAlive ? Math.max(4, Math.round(plan.waveSize * 0.6)) : plan.waveSize;
    // restless: if no wave has sailed for a long time, sail with a smaller force instead of waiting forever
    const restless = time - (nv.lastWaveT ?? g.time) > 130 && time > 160;
    if (restless) need = Math.max(4, Math.round(need * 0.6));
    const assigned = new Set();
    for (const sid of Object.keys(inv.ships)) for (const id of (inv.ships[sid] || [])) assigned.add(id);
    const assaultSet = new Set(as.ids);
    const cands = [];
    for (const u of g.units) {
      if (u.owner !== pid || u.dead || u.garrison || u.isShip) continue;
      const def = UNITS[u.type];
      if (!['infantry', 'archer', 'cavalry', 'siege'].includes(def.cls) || def.worker || def.trader || u.type === 'scout') continue;
      if (assigned.has(u.id) || assaultSet.has(u.id)) continue;
      const tx = Math.floor(u.x / TS), ty = Math.floor(u.y / TS);
      if (tx < 0 || ty < 0 || tx >= w || ty >= h || !geo.land[ty * w + tx]) continue;
      cands.push(u);
    }
    const readyShips = [];
    for (const sh of transports) {
      if (inv.ships[sh.id] !== undefined || sh.cargo.length) continue;
      const dHome = Math.hypot(sh.x - home.x, sh.y - home.y);
      if (dHome <= 24 * TS) readyShips.push({ sh, d: dHome });
    }
    readyShips.sort((a, b) => a.d - b.d || a.sh.id - b.sh.id);
    const shipsFor = Math.max(1, Math.ceil(need / cap));
    if (cands.length >= need && readyShips.length >= shipsFor && warships.length >= plan.escortsMin) {
      const take = Math.min(cands.length, shipsFor * cap);
      const picked = pickWaveUnits(cands, take);
      inv.stage = 'load'; inv.startT = time; inv.orderT = -999; inv.sailT = 0;
      inv.ships = {}; inv.spot = {}; inv.mx = home.x; inv.my = home.y; inv.tpid = nv.targetPid;
      nv.landX = 0; nv.landY = 0; nv.parkX = 0; nv.parkY = 0; inv.landT = -999;
      const moor = spots.length ? spots : [home];
      for (let i = 0; i < shipsFor; i++) {
        const sh = readyShips[i].sh;
        const chunk = picked.slice(i * cap, (i + 1) * cap);
        if (!chunk.length) continue;
        const sp = moor[i % moor.length];
        inv.ships[sh.id] = chunk.map(u => u.id);
        inv.spot[sh.id] = { x: sp.x, y: sp.y };
        g.act(pid, { type: 'order', units: [sh.id], order: { type: 'move', x: sp.x, y: sp.y }, silent: true });
        for (const u of chunk) g.act(pid, { type: 'order', units: [u.id], order: { type: 'load', targetId: sh.id }, silent: true });
      }
      inv.orderT = time; nv.lastWaveT = time;
    }
  }

  // ---- stage: loading at the home mooring
  if (inv.stage === 'load') {
    const shipIds = Object.keys(inv.ships).map(Number).filter(id => tById.has(id));
    if (!shipIds.length) { inv.stage = 'none'; nv.lastFailT = time; }
    else {
      const timeout = time - inv.startT > 45;
      let allAboard = true;
      for (const sid of shipIds) {
        const sh = tById.get(sid);
        for (const uid of (inv.ships[sid] || []).slice()) {
          const u = g.byId.get(uid);
          if (u && u.garrison === sh.id) continue;
          if (timeout) {
            inv.ships[sid] = (inv.ships[sid] || []).filter(x => x !== uid);
            if (u && u.order && u.order.type === 'load') g.act(pid, { type: 'order', units: [uid], order: { type: 'stop' }, silent: true });
            continue;
          }
          allAboard = false;
        }
        if (!(inv.ships[sid] || []).length && !sh.cargo.length) { delete inv.ships[sid]; delete inv.spot[sid]; }
      }
      const remaining = Object.keys(inv.ships).map(Number).filter(id => tById.has(id));
      if (!remaining.length) { inv.stage = 'none'; nv.lastFailT = time; }
      else {
        if (time - inv.orderT > 3) {
          for (const sid of remaining) {
            const sh = tById.get(sid);
            if (sh.cargo.length >= cap) continue;
            const sp = inv.spot[sid] || home;
            if (Math.hypot(sh.x - sp.x, sh.y - sp.y) > 3 * TS) g.act(pid, { type: 'order', units: [sid], order: { type: 'move', x: sp.x, y: sp.y }, silent: true });
          }
          inv.orderT = time;
        }
        let ready = allAboard || timeout;
        if (ready) {
          for (const sid of remaining) {
            const sh = tById.get(sid);
            for (const uid of (inv.ships[sid] || [])) { const u = g.byId.get(uid); if (!u || u.garrison !== sh.id) { ready = false; break; } }
            if (!ready) break;
          }
        }
        if (ready && remaining.some(sid => (inv.ships[sid] || []).length)) {
          inv.stage = 'sail'; inv.sailT = time; inv.orderT = -999; inv.landT = -999;
          nv.landX = 0; nv.landY = 0; nv.parkX = 0; nv.parkY = 0;
          nv.stats.invasions = (nv.stats.invasions || 0) + 1;
        }
      }
    }
  }

  // ---- stage: sailing to the landing site (or retreating when outmatched)
  if (inv.stage === 'sail') {
    const ships = Object.keys(inv.ships).map(Number).filter(id => tById.has(id)).map(id => tById.get(id));
    const loaded = ships.filter(s => s.cargo.length > 0);
    if (!ships.length) { inv.stage = 'none'; nv.lastFailT = time; }
    else if (!loaded.length) { inv.stage = 'none'; }
    else if (!enemyOk(nv.targetPid)) {
      // truce signed mid-voyage: wait at sea for a short while, then go home with the troops
      if (!inv.peaceT) inv.peaceT = time;
      if (time - inv.peaceT > 25) { inv.stage = 'retreat'; inv.retreatT = time; inv.orderT = -999; inv.regroupT = time; }
    } else {
      inv.peaceT = 0;
      let cx = 0, cy = 0;
      for (const s of ships) { cx += s.x; cy += s.y; }
      cx /= ships.length; cy /= ships.length;
      const threat = evalNavalThreat(g, pid, ships, warships, prof);
      if (threat.outmatched) {
        inv.stage = 'retreat'; inv.retreatT = time; inv.orderT = -999; inv.regroupT = time;
      } else {
        if (!nv.landX || !nv.parkX || time - (inv.landT ?? -999) > 6) {
          const lm = targetLandmass(g, nv.tx, nv.ty);
          const spot = findLandingSpot(g, pid, st, geo, nv.tx, nv.ty, { pers, defensive: prof.defensive, radius: 20, land: lm });
          if (spot) { nv.landX = spot.x; nv.landY = spot.y; nv.parkX = spot.parkX; nv.parkY = spot.parkY; }
          inv.landT = time;
          inv.lm = lm ? { tx: lm.tx, ty: lm.ty } : null;
          const stg = lm ? approachWater(g, pid, geo, lm, nv.tx, nv.ty) : coastApproach(g, pid, geo, nv.tx, nv.ty, 16);
          inv.stgX = stg ? stg.x : 0; inv.stgY = stg ? stg.y : 0;
        }
        let destX, destY;
        if (nv.landX) { destX = nv.parkX; destY = nv.parkY; }
        else if (inv.stgX) { destX = inv.stgX; destY = inv.stgY; }
        else { destX = cx; destY = cy; }
        inv.mx = destX; inv.my = destY;
        // Unload only when every loaded ship really sits at the mooring tile: a loose check could make
        // the troops go ashore on the opposite bank of a narrow channel.
        const arrived = loaded.every(s => Math.hypot(s.x - destX, s.y - destY) <= 1.7 * TS);
        if (nv.landX && arrived && time - inv.sailT > 2) {
          // beachhead: unload the whole wave, then organise on the shore
          for (const s of ships) {
            if (!s.cargo.length) continue;
            const cargo = s.cargo.slice();
            g.act(pid, { type: 'order', units: [s.id], order: { type: 'unload', ax: nv.landX, ay: nv.landY }, silent: true });
            for (const id of cargo) if (!as.ids.includes(id)) as.ids.push(id);
            delete inv.ships[s.id]; delete inv.spot[s.id];
          }
          as.holdUntil = time + 4; as.t0 = time; as.orderT = -999; as.tid = 0; as.tx = 0; as.ty = 0; as.hpId = 0; as.chkT = 0; as.stuckN = 0;
          nv.stats.landings = (nv.stats.landings || 0) + 1;
          nv.lastLandingT = time;
          inv.stage = 'none';
          inv.orderT = -999; inv.stgX = 0; inv.stgY = 0;
        } else if (time - inv.orderT > prof.orderEvery) {
          for (const s of ships) {
            if (Math.hypot(s.x - destX, s.y - destY) > 1.05 * TS) g.act(pid, { type: 'order', units: [s.id], order: { type: 'move', x: destX, y: destY }, silent: true });
          }
          inv.orderT = time;
        }
      }
    }
  } else if (inv.stage === 'retreat') {
    const ships = Object.keys(inv.ships).map(Number).filter(id => tById.has(id)).map(id => tById.get(id));
    if (!ships.length) { inv.stage = 'none'; }
    else {
      if (time - inv.orderT > prof.orderEvery) {
        for (const s of ships) g.act(pid, { type: 'order', units: [s.id], order: { type: 'move', x: home.x, y: home.y }, silent: true });
        inv.orderT = time;
      }
      const threat = evalNavalThreat(g, pid, ships, warships, prof);
      const allHome = ships.every(s => Math.hypot(s.x - home.x, s.y - home.y) <= 10 * TS);
      if (allHome || time - inv.retreatT > 45) {
        if (ships.some(s => s.cargo.length > 0)) { inv.stage = 'regroup'; inv.regroupT = time; inv.orderT = -999; }
        else { inv.stage = 'none'; }
      }
    }
  } else if (inv.stage === 'regroup') {
    const ships = Object.keys(inv.ships).map(Number).filter(id => tById.has(id)).map(id => tById.get(id));
    if (!ships.length) inv.stage = 'none';
    else {
      if (time - inv.orderT > prof.orderEvery + 1) {
        for (const s of ships) {
          const sp = inv.spot[s.id] || home;
          if (Math.hypot(s.x - sp.x, s.y - sp.y) > 3 * TS) g.act(pid, { type: 'order', units: [s.id], order: { type: 'move', x: sp.x, y: sp.y }, silent: true });
        }
        inv.orderT = time;
      }
      const threat = evalNavalThreat(g, pid, ships, warships, prof);
      const tAlive = nv.targetPid >= 0 && g.players[nv.targetPid] && !g.players[nv.targetPid].defeated;
      if (threat.outmatched) { inv.retreatT = time; }
      else if (!tAlive) {
        // the target is gone and no other enemy lies across the water: bring the troops back to the beach at home
        const allHome = ships.every(s => Math.hypot(s.x - home.x, s.y - home.y) <= 9 * TS);
        if (allHome) {
          for (const s of ships) {
            if (s.cargo.length) g.act(pid, { type: 'order', units: [s.id], order: { type: 'unload' }, silent: true });
            delete inv.ships[s.id]; delete inv.spot[s.id];
          }
          inv.stage = 'none'; inv.orderT = -999;
        }
      } else if (time - inv.regroupT > 20) {
        // safe again: sail once more with the troops still aboard (unless a truce is still in force)
        if (!enemyOk(nv.targetPid)) inv.regroupT = time;
        else if (ships.some(s => s.cargo.length > 0)) { inv.stage = 'sail'; inv.sailT = time; inv.orderT = -999; inv.landT = -999; inv.peaceT = 0; nv.landX = 0; nv.parkX = 0; }
        else inv.stage = 'none';
      }
    }
  }

  // ---- empty transports away from home sail back to port
  if (time - (nv.retT ?? -999) > 5) {
    for (const sh of transports) {
      if (inv.ships[sh.id] !== undefined || sh.cargo.length) continue;
      if (Math.hypot(sh.x - home.x, sh.y - home.y) > 12 * TS && sh.order.type !== 'move') {
        g.act(pid, { type: 'order', units: [sh.id], order: { type: 'move', x: home.x, y: home.y }, silent: true });
      }
    }
    nv.retT = time;
  }

  // ---- escort system: protect the convoy, engage only when stronger, protect home waters
  const waveShips = transports.filter(s => inv.ships[s.id] !== undefined);
  if (warships.length && time - (nv.escortT ?? -999) > prof.orderEvery) {
    const wIds = warships.map(u => u.id);
    const threat = evalNavalThreat(g, pid, waveShips, warships, prof);
    if (inv.stage === 'retreat' || inv.stage === 'regroup') {
      // pull the escorts back with the convoy
      for (const u of warships) {
        const sp = inv.spot[u.id] || home;
        if (Math.hypot(u.x - home.x, u.y - home.y) > 6 * TS) g.act(pid, { type: 'order', units: [u.id], order: { type: 'move', x: home.x, y: home.y }, silent: true });
      }
      nv.escortT = time;
    } else if (waveShips.length && (inv.stage === 'sail' || inv.stage === 'load')) {
      let cx = 0, cy = 0;
      for (const s of waveShips) { cx += s.x; cy += s.y; }
      cx /= waveShips.length; cy /= waveShips.length;
      const gx = inv.mx || home.x, gy = inv.my || home.y;
      if (threat.engage && threat.engageId) {
        // clear enemy warships that come too close, only when the escorts are clearly stronger
        g.act(pid, { type: 'order', units: wIds, order: { type: 'attack', targetId: threat.engageId }, silent: true });
      } else {
        // screen formation around the transports, shifted toward the destination
        let dx = gx - cx, dy = gy - cy;
        const dl = Math.hypot(dx, dy);
        if (dl > 1) { dx /= dl; dy /= dl; } else { dx = 0; dy = 1; }
        const rx = -dy, ry = dx;
        for (let i = 0; i < warships.length; i++) {
          const u = warships[i];
          let ox, oy;
          if (i === 0) { ox = 56; oy = 0; }
          else { const k = Math.ceil(i / 2); ox = -8 - (k - 1) * 18; oy = (i % 2 ? 1 : -1) * (50 + (k - 1) * 26); }
          let sx = cx + dx * ox + rx * oy, sy = cy + dy * ox + ry * oy;
          const stx = clamp(Math.floor(sx / TS), 0, w - 1), sty = clamp(Math.floor(sy / TS), 0, h - 1);
          if (g.costShip[sty * w + stx] <= 0) {
            const np = g.paths.nearestPassable(g.costShip, g.gateOwner, pid, stx, sty, 3);
            if (np) { sx = (np.x + 0.5) * TS; sy = (np.y + 0.5) * TS; } else { sx = cx; sy = cy; }
          }
          g.act(pid, { type: 'order', units: [u.id], order: { type: 'move', x: sx, y: sy }, silent: true });
        }
      }
      nv.escortT = time;
    } else {
      // no convoy at sea: guard the coast and chase visible enemy ships near our harbour
      let target = null, bd = 1e18;
      for (const u of g.units) {
        if (u.dead || u.garrison || u.owner === pid || !g.isEnemy(pid, u.owner) || !u.isShip) continue;
        if (!g.isVisiblePx(pid, u.x, u.y)) continue;
        let near = dist2(u.x, u.y, home.x, home.y) < (22 * TS) ** 2;
        if (!near) for (const b of docks) if (dist2(u.x, u.y, b.x, b.y) < (16 * TS) ** 2) { near = true; break; }
        if (!near) continue;
        const d = dist2(u.x, u.y, home.x, home.y);
        if (d < bd) { bd = d; target = u; }
      }
      if (target) {
        g.act(pid, { type: 'order', units: wIds, order: { type: 'attack', targetId: target.id }, silent: true });
      } else {
        for (let i = 0; i < warships.length; i++) {
          const u = warships[i];
          if (Math.hypot(u.x - home.x, u.y - home.y) > 9 * TS && u.order.type === 'idle') {
            let sx = home.x + (i - 1) * 2 * TS, sy = home.y + 2 * TS;
            const stx = clamp(Math.floor(sx / TS), 0, w - 1), sty = clamp(Math.floor(sy / TS), 0, h - 1);
            if (g.costShip[sty * w + stx] <= 0) { const np = g.paths.nearestPassable(g.costShip, g.gateOwner, pid, stx, sty, 4); if (np) { sx = (np.x + 0.5) * TS; sy = (np.y + 0.5) * TS; } else { sx = home.x; sy = home.y; } }
            g.act(pid, { type: 'order', units: [u.id], order: { type: 'move', x: sx, y: sy }, silent: true });
          }
        }
      }
      nv.escortT = time;
    }
  }
}

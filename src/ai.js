// AI opponents: economy, construction, research, military, scouting, defence, expansion, diplomacy.
// AI state is plain data stored in game.aiStates[pid] so it serializes with saves.
import {
  TS, UNITS, BUILDINGS, TECH_BY_ID, AGE_COST, DIFFICULTY, PERSONALITIES, RES_IDS, RESOURCE_INFO, BALANCE, CIV_BY_ID,
} from './config.js';
import { dist, dist2, clamp } from './util.js';
import { findNearestResource } from './sim.js';
import { newNavalState, analyzeNaval, updateNaval, isLandReachable, findDockSite, navalGeo } from './ainaval.js';
import { TOWER_GARRISON_TYPES, canGarrisonUnit } from './game.js';

export function initAllAI(g) {
  for (const p of g.players) if (p.isAI) createAIState(g, p.id);
}

export function createAIState(g, pid) {
  const st = {
    pid, thinkT: 0.4 + g.rng.next() * 0.8,
    known: {}, enemyMix: { infantry: 0, archer: 0, cavalry: 0, siege: 0, naval: 0, villager: 0 },
    attackPhase: 'idle', attackT: -999, attackArmy: 0, attackTargetId: 0, attackX: 0, attackY: 0,
    attackOrderT: -999, lastAttackT: -999, lastScoutT: -999, lastDiploT: -999, lastTradeT: -999,
    defendOrderT: -999, defendX: 0, defendY: 0, wallIdx: 0, wallGate: false, wallT: -999,
    expandT: -999, wonderT: -999, lastAgeT: -999,
    victoryKind: null, victoryTargetId: 0, victoryX: 0, victoryY: 0, victoryUntil: -999, victoryOrderT: -999,
    balanceT: -999, exploreT: -999, rebuildT: -999, campT: -999,
    castleReadyT: null, eliteHoldT: null, eliteHoldCooldownT: -999,
    errors: 0, lastErr: '',
    memoryBase: null, // last enemy building the AI actually saw (its own memory, not map knowledge)
    seenBld: {},      // enemy buildings discovered at any time: remembered until they are destroyed
    naval: newNavalState(), // fleet, invasion wave, landing force and beachhead state
  };
  g.aiStates[pid] = st;
  return st;
}

export function updateAI(g, pid, dt) {
  const st = g.aiStates[pid];
  if (!st) return;
  const p = g.players[pid];
  if (p.defeated || g.finished) return;
  st.thinkT -= dt;
  if (st.thinkT > 0) return;
  const d = DIFFICULTY[p.difficulty] || DIFFICULTY.normal;
  st.thinkT = d.thinkEvery;
  try { aiThink(g, pid, st, d); } catch (err) {
    // keep the AI alive even if one decision fails, but keep a record so tests can catch bugs
    st.errors = (st.errors || 0) + 1;
    st.lastErr = String((err && err.stack) || err);
  }
}

// Find the nearest point on our land-reachable coast/land to a target position. Returns null when it cannot be reached by land.
function reachablePointNear(g, pid, geo, x, y, radius = 5) {
  if (isLandReachable(g, pid, geo, x, y, 0)) return { x, y };
  const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
  for (let r = 1; r <= radius; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const nx = tx + dx, ny = ty + dy;
      if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
      const px = (nx + 0.5) * TS, py = (ny + 0.5) * TS;
      if (isLandReachable(g, pid, geo, px, py, 0)) return { x: px, y: py };
    }
  }
  return null;
}

// 2.3.0: an enemy close to a Wonder or Relic victory is an emergency. Return the most urgent threat
// (smallest remaining time) that our land army can actually reach, or null.
// Detection starts at timer 30: Wonder = 150 s remaining, Relic = 120 s remaining. Land-reachable targets only.
export function findVictoryThreat(g, pid, st, naval, base) {
  if (!g || !g.players) return null;
  const me = g.players[pid];
  if (!me || me.defeated) return null;
  const b0 = base || { x: me.startX || 0, y: me.startY || 0 };
  const geo = (naval && naval.geo) || navalGeo(g, pid, b0);
  if (!geo) return null;
  let best = null;
  if (Array.isArray(g.victory) && g.victory.includes('wonder')) {
    for (const b of g.buildings || []) {
      if (b.owner === pid || !b.done || !BUILDINGS[b.type] || !BUILDINGS[b.type].wonder) continue;
      if (!g.isEnemy(pid, b.owner)) continue;
      const e = g.players[b.owner];
      if (!e || e.defeated || (e.wonderT || 0) < 30) continue;
      const pt = reachablePointNear(g, pid, geo, b.x, b.y, 6);
      if (!pt) continue;
      const remaining = Math.max(0, BALANCE.wonderTime - (e.wonderT || 0));
      if (!best || remaining < best.remaining) best = { type: 'wonder', owner: b.owner, targetId: b.id, x: pt.x, y: pt.y, urgency: 1 - remaining / BALANCE.wonderTime, remaining };
    }
  }
  if (Array.isArray(g.victory) && g.victory.includes('relic') && (g.relics || []).length) {
    const need = Math.ceil(g.relics.length / 2);
    for (const q of g.players) {
      if (q.id === pid || q.defeated || !g.isEnemy(pid, q.id) || (q.relicT || 0) < 30) continue;
      let held = 0; for (const r of g.relics) if (r.holder === q.id) held++;
      if (held < need) continue;
      let pick = null, bestD = Infinity;
      for (const r of g.relics) {
        if (r.holder !== q.id) continue;
        const rx = (r.tx + 0.5) * TS, ry = (r.ty + 0.5) * TS;
        const pt = reachablePointNear(g, pid, geo, rx, ry, 5);
        if (!pt) continue;
        const d0 = (pt.x - b0.x) ** 2 + (pt.y - b0.y) ** 2;
        if (d0 < bestD) { bestD = d0; pick = { r, pt }; }
      }
      if (!pick) continue;
      const remaining = Math.max(0, BALANCE.relicTime - (q.relicT || 0));
      if (!best || remaining < best.remaining) best = { type: 'relic', owner: q.id, targetId: pick.r.id, relicId: pick.r.id, x: pick.pt.x, y: pick.pt.y, urgency: 1 - remaining / BALANCE.relicTime, remaining };
    }
  }
  return best;
}

function aiThink(g, pid, st, d) {
  const p = g.players[pid];
  const pers = PERSONALITIES[p.personality] || PERSONALITIES.balanced;
  const tc = g.buildings.find(b => b.owner === pid && b.type === 'town_center' && b.done);
  const anyTC = g.buildings.find(b => b.owner === pid && b.type === 'town_center');
  const base = tc || anyTC || { x: p.startX, y: p.startY };
  const baseTx = clamp(Math.floor(base.x / TS), 2, g.w - 3), baseTy = clamp(Math.floor(base.y / TS), 2, g.h - 3);

  updateIntel(g, pid, st);
  aiManageSovereign(g, pid, st, base);

  // ---- census
  const my = { villagers: 0, army: [], idle: [], byType: {}, builders: 0 };
  for (const u of g.units) {
    if (u.owner !== pid || u.garrison) continue;
    my.byType[u.type] = (my.byType[u.type] || 0) + 1;
    if (u.type === 'villager') {
      my.villagers++;
      if (u.order.type === 'idle') my.idle.push(u);
      if (u.order.type === 'build') my.builders++;
    } else {
      const def = UNITS[u.type];
      if (['infantry', 'archer', 'cavalry', 'siege'].includes(def.cls) && !def.worker && !def.trader && u.type !== 'scout' && !onEnterOrder(u)) my.army.push(u);
    }
  }
  const bcount = {};
  for (const b of g.buildings) if (b.owner === pid) bcount[b.type] = (bcount[b.type] || 0) + 1;
  const pending = (t) => g.buildings.filter(b => b.owner === pid && b.type === t && !b.done).length;
  const doneList = (t) => g.buildings.filter(b => b.owner === pid && b.type === t && b.done);

  // ---- threat detection (only from what the AI can see or feel)
  let threat = null;
  for (const b of g.buildings) {
    if (b.owner !== pid) continue;
    if (b.lastHitT && g.time - b.lastHitT < 4) { threat = { x: b.x, y: b.y }; break; }
  }
  if (!threat) {
    // Enemy soldiers close to our buildings. Scouts, traders and villagers are ignored: a lone scout walking past
    // must not pin the whole army at home.
    for (const u of g.units) {
      if (u.owner === pid || u.garrison || !g.isEnemy(pid, u.owner)) continue;
      const cls = UNITS[u.type].cls;
      if (cls === 'villager' || cls === 'trade' || u.type === 'scout') continue;
      if (!g.isVisiblePx(pid, u.x, u.y)) continue;
      for (const b of g.buildings) {
        if (b.owner !== pid) continue;
        if (dist2(u.x, u.y, b.x, b.y) < (15 * TS) ** 2) { threat = { x: u.x, y: u.y }; break; }
      }
      if (threat) break;
    }
  }
  if (!threat) {
    // A villager under attack close to one of our buildings (raiders or wild animals): send help.
    // Scouts are left out on purpose: a scout poking the enemy must not drag the whole army across the map.
    for (const u of g.units) {
      if (u.owner !== pid || u.garrison || u.type === 'scout') continue;
      if (!(u.lastHitT && g.time - u.lastHitT < 3)) continue;
      let nearHome = false;
      for (const b of g.buildings) {
        if (b.owner !== pid) continue;
        if (dist2(u.x, u.y, b.x, b.y) < (14 * TS) ** 2) { nearHome = true; break; }
      }
      if (nearHome) { threat = { x: u.x, y: u.y }; break; }
    }
  }
  const assaultIds = new Set((st.naval && st.naval.assault && st.naval.assault.ids) || []);
  const armyLand = my.army.filter(u => !u.isShip && !assaultIds.has(u.id));
  if (threat) {
    const moved = dist(threat.x, threat.y, st.defendX, st.defendY) > 3 * TS;
    if (armyLand.length && (g.time - st.defendOrderT > 4 || moved)) {
      g.act(pid, { type: 'order', units: armyLand.map(u => u.id), order: { type: 'attackMove', x: threat.x, y: threat.y } });
      st.defendOrderT = g.time; st.defendX = threat.x; st.defendY = threat.y;
      if (st.attackPhase === 'attack') { st.attackPhase = 'retreat'; st.lastAttackT = g.time; }
    }
  }

  // ---- age-up planning: pause spending so food can accumulate for the next age
  const targetVill = d.villagerTarget + (pers.wonder > 0.6 ? 2 : 0) + (p.civ === 'valdoria' ? 2 : 0);
  const ageNeedNow = p.age < 3 ? Math.min(targetVill - 2, ageVillagerNeed(p.age, pers, d)) : 0;
  const ageReady = p.age < 3 && my.villagers >= Math.max(6, ageNeedNow - 1);
  const nextAgeCost = p.age < 3 ? AGE_COST[p.age + 1] : null;
  // Thalassara counts its landing force as its army, so an invasion away from home does not switch
  // age saving off and spend the food it needs for Age III (where Tide Reavers unlock).
  const savedArmy = p.civ === 'thalassara' ? my.army : armyLand;
  const savingAge = p.age < 3 && !!tc && !tc.advance && ageReady &&
    (p.age === 0 || savedArmy.length >= 4) && !(nextAgeCost && g.canAfford(pid, nextAgeCost));

  // ---- naval invasion plan: are enemies cut off by water, what fleet do we need, how much wood to hold back
  const naval = analyzeNaval(g, pid, st, p, pers, d, base, { savingAge, threat: !!threat });
  const navalSave = naval.conserveWood || naval.needShips; // hold back extras while the dock and the first fleet are paid for
  const noWoodSpend = naval.conserveWood; // wood-poor island: no wood for camps until the first fleet exists
  const navalHold = naval.reserveWood > 0 && p.resources.wood < naval.reserveWood + 60;

  // ---- wood saving plan: hold wood for the next essential building so other wood spending waits
  let saveWood = 0;
  if ((bcount.town_center || 0) === 0) saveWood = 275;
  else if ((bcount.lumber_camp || 0) === 0) saveWood = 100;
  else if ((bcount.mill || 0) === 0 && my.villagers >= 5) saveWood = 100;
  else if ((bcount.barracks || 0) === 0 && my.villagers >= 6) saveWood = 150;
  else if ((bcount.mining_camp || 0) === 0 && my.villagers >= 8 && (bcount.barracks || 0) > 0) saveWood = 75;
  if (naval.reserveWood > saveWood) saveWood = naval.reserveWood;
  const savingForMarket = (bcount.market || 0) === 0 && my.villagers >= 10 && p.resources.wood < 175;
  const savingWood = (saveWood > 0 && p.resources.wood < saveWood) || savingForMarket;

  // ---- castle plan: once the realm can support one, hold wood and stone for a Castle and send
  // gatherers to stone, so the AI can train its civilization's unique unit. A Castle comes before
  // late-age spending; the fleet keeps its wood on naval maps and a standing Castle ends the plan.
  const castleCost = g.buildingCost(pid, 'castle');
  const castleWanted = p.age >= 2 && (bcount.castle || 0) === 0 && my.villagers >= 14 &&
    !navalSave && !naval.acrossWater;
  // If the AI can already pay for a Castle but cannot place one for 20 s (crowded base, no spot),
  // pause the saving plan so other spending and expansion can continue instead of deadlocking.
  const castleAfford = p.resources.wood >= castleCost.wood && p.resources.stone >= castleCost.stone;
  if (castleWanted && castleAfford) {
    if (st.castleReadyT == null) st.castleReadyT = g.time;
  } else {
    st.castleReadyT = null;
  }
  const castleStuck = castleWanted && st.castleReadyT != null && g.time - st.castleReadyT > 20;
  const savingForCastle = castleWanted && !castleStuck;
  const ownCiv = CIV_BY_ID[p.civ] || {};
  const ownUu = ownCiv.uniqueUnit ? UNITS[ownCiv.uniqueUnit] : null;
  const castleUu = ownUu && ownUu.from && ownUu.from.includes('castle') ? ownUu : null;
  const dockUu = ownUu && ownUu.from && ownUu.from.includes('dock') && ownUu.cls === 'naval' && ownUu.atk > 0 ? ownUu : null;
  // Thalassara's Tide Reaver plan: hold its wood and gold until the first flagship is queued. Without
  // this, ships, farms and soldiers spend every coin and the Dock never sees 180 wood and 80 gold together.
  const eliteShipNeeded = !savingForCastle && !!dockUu && p.age >= dockUu.age && doneList('dock').length > 0 &&
    !g.units.some(u => u.owner === pid && !u.dead && u.type === ownCiv.uniqueUnit) &&
    !doneList('dock').some(b => b.queue.some(q => q.type === ownCiv.uniqueUnit));
  const eliteEverTrained = !!dockUu && ((p.stats && p.stats.producedByType && p.stats.producedByType[ownCiv.uniqueUnit]) || 0) > 0;
  const eliteAfford = !!dockUu && p.resources.wood >= (dockUu.cost.wood || 0) && p.resources.gold >= (dockUu.cost.gold || 0);
  // Hold only for the first Tide Reaver of the match. The hold waits while a wood or gold gatherer can
  // still fill the gap (or the market can buy wood), but gives up after 6 s when nothing can supply a
  // missing resource, and after 120 s at most, with a 60 s cooldown. A wood-poor island thus never
  // freezes its land economy waiting for the flagship.
  if (!eliteShipNeeded || eliteEverTrained || eliteAfford) {
    st.eliteHoldT = null;
  } else if ((st.eliteHoldCooldownT ?? -999) <= g.time) {
    if (st.eliteHoldT == null) st.eliteHoldT = g.time;
    const needWood = p.resources.wood < (dockUu.cost.wood || 0);
    const needGold = p.resources.gold < (dockUu.cost.gold || 0);
    let woodGatherers = 0, goldGatherers = 0;
    if (needWood || needGold) for (const u of g.units) {
      if (u.owner !== pid || u.dead || u.type !== 'villager' || u.order.type !== 'gather') continue;
      if (u.resType === 'wood') woodGatherers++; else if (u.resType === 'gold') goldGatherers++;
    }
    const canBuyWood = doneList('market').length > 0 && p.resources.gold > 180 && p.resources.gold >= (dockUu.cost.gold || 0) + 180;
    const possible = (!needWood || woodGatherers > 0 || canBuyWood) && (!needGold || goldGatherers > 0);
    if ((!possible && g.time - st.eliteHoldT > 6) || g.time - st.eliteHoldT > 120) {
      st.eliteHoldT = null; st.eliteHoldCooldownT = g.time + 60;
    }
  }
  const savingForEliteShip = eliteShipNeeded && !eliteEverTrained && !eliteAfford && st.eliteHoldT != null &&
    (st.eliteHoldCooldownT ?? -999) <= g.time;

  // ---- military caps, shared by the early Castle queue and the general production loop
  // Villagers come first: while the village is still growing, food is kept for the next villager.
  const growingVillage = my.villagers + 2 < targetVill && p.age < 3;
  const targetArmy = Math.min(Math.floor(p.popCap * 0.65), 10 + Math.floor(my.villagers * 0.7) + p.age * 6 + (pers.aggression > 0.7 ? 4 : 0));
  let queuedMil = 0;
  for (const b of g.buildings) {
    if (b.owner !== pid || !b.done) continue;
    for (const q of b.queue) { const cls = UNITS[q.type].cls; if (['infantry', 'archer', 'cavalry', 'siege'].includes(cls)) queuedMil++; }
  }

  // ---- Castle champion hold: once the Castle stands and the champion's age is reached, save its
  // wood and gold for the first champion of the match. Without this, cheaper units and buildings
  // spend every coin and an expensive champion (Brammoor's 220 wood / 140 gold Colossus) is never
  // trained. The hold is bounded: it waits only while a gatherer or the market can fill the gap,
  // gives up after 6 s when nothing can supply a missing resource, and after 120 s at most, with a
  // 45 s cooldown. It never runs while saving for an age or for a Castle.
  const castleEverTrained = !!castleUu && ((p.stats && p.stats.producedByType && p.stats.producedByType[ownCiv.uniqueUnit]) || 0) > 0;
  const castleUuExists = !!castleUu && (g.units.some(u => u.owner === pid && !u.dead && u.type === ownCiv.uniqueUnit) ||
    doneList('castle').some(b => b.queue.some(q => q.type === ownCiv.uniqueUnit)));
  const championNeeded = !savingForCastle && !savingAge && !savingForEliteShip && !!castleUu && p.age >= castleUu.age &&
    doneList('castle').length > 0 && my.army.length + queuedMil < targetArmy && !castleEverTrained && !castleUuExists;
  const championWood = castleUu ? (castleUu.cost.wood || 0) : 0;
  const championGold = castleUu ? (castleUu.cost.gold || 0) : 0;
  const championAfford = !!castleUu && p.resources.wood >= championWood && p.resources.gold >= championGold &&
    g.popSpace(pid) >= (castleUu.pop || 1);
  if (!championNeeded || championAfford) {
    st.championHoldT = null;
  } else if ((st.championHoldCooldownT ?? -999) <= g.time) {
    if (st.championHoldT == null) st.championHoldT = g.time;
    const needWood = p.resources.wood < championWood;
    const needGold = p.resources.gold < championGold;
    let woodGatherers = 0, goldGatherers = 0;
    for (const u of g.units) {
      if (u.owner !== pid || u.dead || u.type !== 'villager' || u.order.type !== 'gather') continue;
      if (u.resType === 'wood') woodGatherers++; else if (u.resType === 'gold') goldGatherers++;
    }
    const canBuyWood = doneList('market').length > 0 && p.resources.gold > 180 && p.resources.gold >= championGold + 180;
    const canSellFood = doneList('market').length > 0 && p.resources.food > 300;
    const possible = (!needWood || woodGatherers > 0 || canBuyWood) && (!needGold || goldGatherers > 0 || canSellFood);
    if ((!possible && g.time - st.championHoldT > 6) || g.time - st.championHoldT > 120) {
      st.championHoldT = null; st.championHoldCooldownT = g.time + 45;
    }
  }
  const savingForChampion = championNeeded && !championAfford && st.championHoldT != null &&
    (st.championHoldCooldownT ?? -999) <= g.time;

  // ---- houses (always allowed when the population cap is full, otherwise wait while saving wood)
  // A 4-population Castle champion (Brammoor Colossus) also needs room before the cap is nearly
  // full: build a house when the first champion is still missing and popSpace cannot hold it.
  const popLeft = p.popCap - p.popUsed - p.popQueued;
  const championRoomNeeded = !!castleUu && doneList('castle').length > 0 && p.age >= castleUu.age &&
    g.popSpace(pid) < (castleUu.pop || 1) && !((p.stats && p.stats.producedByType && p.stats.producedByType[ownCiv.uniqueUnit]) || 0) &&
    !g.units.some(u => u.owner === pid && !u.dead && u.type === ownCiv.uniqueUnit);
  if ((popLeft <= 0 || popLeft <= 2 || championRoomNeeded) && pending('house') < 2 && (bcount.house || 0) < 36) {
    tryBuild(g, pid, 'house', base.x, base.y, 8, st);
  }

  // ---- villagers from Town Center
  const foodReserve = savingAge ? (nextAgeCost.food || 0) + 60 : 0;
  for (const t of doneList('town_center')) {
    if (t.queue.length >= 2) continue;
    const queuedV = t.queue.filter(q => q.type === 'villager').length;
    if (my.villagers + queuedV < targetVill && g.popSpace(pid) >= 1 && p.resources.food >= 50 + foodReserve) {
      g.act(pid, { type: 'train', building: t.id, unit: 'villager', silent: true });
    }
  }

  // ---- rebuild a lost Town Center before anything else: without one no new villagers can be trained
  if ((bcount.town_center || 0) === 0 && my.villagers > 0 && g.time - (st.rebuildT || -999) > 12) {
    if (g.canAfford(pid, g.buildingCost(pid, 'town_center'))) {
      const id = tryBuild(g, pid, 'town_center', base.x, base.y, 10, st);
      if (id) st.rebuildT = g.time;
    }
  }

  // ---- move workers from over-staffed resources to under-staffed ones (gold hoards, wood famines, age saving, castle stone, champion saving)
  rebalanceWorkers(g, pid, st, p, pers, savingAge, savingForCastle, savingForChampion ? castleUu : null);

  // ---- idle villagers -> resources by deficit
  if (my.idle.length) {
    const counts = { food: 0, wood: 0, gold: 0, stone: 0 };
    for (const v of g.units) {
      if (v.owner === pid && v.type === 'villager' && v.order.type === 'gather' && v.resType) counts[v.resType]++;
    }
    const ratios = { food: pers.food, wood: pers.wood, gold: pers.gold, stone: pers.stone };
    if (p.resources.wood < 150) ratios.wood += 0.15;
    if (naval.reserveWood > 0 || naval.conserveWood) ratios.wood += 0.16;
    if ((bcount.lumber_camp || 0) === 0) ratios.wood += 0.08;
    if (p.resources.gold < 120 && p.age >= 1) ratios.gold += 0.10;
    if (p.resources.gold > 500) ratios.gold *= 0.3;
    if (p.age === 0 && pers.wall < 0.7) ratios.stone = 0;
    const castleStoneGap = savingForCastle && p.resources.stone < castleCost.stone;
    if (!castleStoneGap && (p.resources.stone > 400 || (pers.wall < 0.6 && p.resources.stone > 150))) ratios.stone = 0;
    if (p.age === 0 && p.resources.gold > 250) ratios.gold *= 0.6;
    if (p.age >= 1 && pers.wall > 0.6 && p.resources.stone < 160) ratios.stone += 0.05;
    if (savingForCastle) {
      if (p.resources.wood < castleCost.wood) ratios.wood += 0.12;
      if (castleStoneGap) ratios.stone += 0.30;
    }
    if (savingAge) {
      const nc = nextAgeCost || {};
      if ((nc.food || 0) > p.resources.food) ratios.food += 0.18;
      if ((nc.gold || 0) > p.resources.gold) ratios.gold += 0.20;
      else ratios.gold -= 0.06;
      ratios.stone -= 0.04;
    }
    if (savingForChampion && castleUu) {
      if (p.resources.wood < championWood) ratios.wood += 0.22;
      if (p.resources.gold < championGold) ratios.gold += 0.28;
      ratios.stone *= 0.5;
    }
    const maxStone = Math.max(savingForCastle ? 3 : 1, Math.floor(my.villagers * (savingForCastle ? 0.18 : 0.12)));
    let explorers = 0;
    for (const u of my.idle) {
      if (u.fleeT > 0 || u.order.type !== 'idle') continue;
      const pick = RES_IDS.filter(r => r !== 'stone' || counts.stone < maxStone);
      const total = Math.max(1, counts.food + counts.wood + counts.gold + counts.stone);
      let bestRes = 'food', bestDef = -1e9;
      for (const r of pick) {
        const def = ratios[r] - counts[r] / total;
        if (def > bestDef) { bestDef = def; bestRes = r; }
      }
      let t = findNearestResource(g, u, bestRes);
      let res = bestRes;
      if (!t) {
        for (const r of pick) { if (r === bestRes) continue; t = findNearestResource(g, u, r); if (t) { res = r; break; } }
      }
      if (!t && counts.stone < maxStone) { t = findNearestResource(g, u, 'stone'); res = 'stone'; }
      if (!t) {
        // nothing reachable to gather: walk to the nearest reachable unexplored frontier so new sites are found
        if (explorers < 2) {
          const ex = exploreTargetFrom(g, pid, u.x, u.y);
          if (ex && g.act(pid, { type: 'order', units: [u.id], order: { type: 'move', x: ex.x, y: ex.y } })) explorers++;
        }
        continue;
      }
      const ord = t.kind === 'animal' ? { type: 'gather', targetId: t.id, hunt: true } : { type: 'gather', targetId: t.id };
      if (g.act(pid, { type: 'order', units: [u.id], order: ord })) counts[res]++;
    }
  }

  // ---- Castle unique unit first: queue the realm's unique unit before wood and gold go to
  // farms and buildings, so a Castle always raises its champion when the army has room.
  if (!savingAge) for (const b of doneList('castle')) {
    if (b.queue.length >= 2) continue;
    const list = g.trainableUnits(pid, b.type).filter(t => ['infantry', 'archer', 'cavalry', 'siege'].includes(UNITS[t].cls));
    if (!list.length || my.army.length + queuedMil >= targetArmy) continue;
    const pick = chooseUnit(g, pid, st, b, list);
    if (!pick || g.popSpace(pid) < UNITS[pick].pop) continue;
    const ucost = g.unitCost(pid, pick);
    if (growingVillage && p.resources.food - (ucost.food || 0) < 50) continue;
    if (g.act(pid, { type: 'train', building: b.id, unit: pick, silent: true })) queuedMil++;
  }

  // ---- Dock unique flagship first: Thalassara's Tide Reaver is queued before farms and
  // buildings spend its wood and gold. Allowed while saving for an age too: the Tide Reaver needs
  // Age III, and the Age IV savings plan would otherwise block it for the rest of the match.
  if (eliteShipNeeded) {
    const eliteId = ownCiv.uniqueUnit;
    for (const b of doneList('dock')) {
      if (b.queue.length >= 2) continue;
      if (g.popSpace(pid) < (dockUu.pop || 2)) continue;
      const ucost = g.unitCost(pid, eliteId);
      if (growingVillage && p.resources.food - (ucost.food || 0) < 50) continue;
      if (g.act(pid, { type: 'train', building: b.id, unit: eliteId, silent: true })) break;
    }
  }

  // ---- economy buildings
  const hasMillOrTC = doneList('mill').length + doneList('town_center').length > 0;
  if ((bcount.lumber_camp || 0) === 0 && my.villagers >= 4 && !noWoodSpend) {
    const tree = nearestResTo(g, pid, base.x, base.y, 'wood');
    let id = tree ? tryBuild(g, pid, 'lumber_camp', tree.x, tree.y, 5, st) : 0;
    if (!id) tryBuild(g, pid, 'lumber_camp', base.x, base.y, 9, st);
  } else if (!savingWood && !navalSave && !savingForCastle && !savingForChampion && (bcount.lumber_camp || 0) < 3 && my.villagers >= 12) {
    const tree = nearestResTo(g, pid, base.x, base.y, 'wood');
    if (tree && dist(tree.x, tree.y, base.x, base.y) > 13 * TS) tryBuild(g, pid, 'lumber_camp', tree.x, tree.y, 5, st);
  }
  if ((bcount.mill || 0) === 0 && my.villagers >= 5 && !noWoodSpend) {
    const berry = nearestResTo(g, pid, base.x, base.y, 'food');
    let id = berry ? tryBuild(g, pid, 'mill', berry.x, berry.y, 5, st) : 0;
    if (!id) tryBuild(g, pid, 'mill', base.x, base.y, 9, st);
  }
  // ---- head buildings of the wood-saving plan, in chain order (the head is attempted first)
  if ((bcount.barracks || 0) === 0 && my.villagers >= 6) tryBuild(g, pid, 'barracks', base.x, base.y, 8, st);
  if ((bcount.mining_camp || 0) === 0 && my.villagers >= 8 && (bcount.barracks || 0) > 0 && !noWoodSpend) {
    const gold = nearestResTo(g, pid, base.x, base.y, 'gold');
    let id = gold ? tryBuild(g, pid, 'mining_camp', gold.x, gold.y, 5, st) : 0;
    if (!id) tryBuild(g, pid, 'mining_camp', base.x, base.y, 9, st);
  }
  // second lumber camp / second mill once the village grows, so long walks do not throttle wood and food
  if (!savingAge && !navalSave && !savingForCastle && !savingForChampion && (bcount.lumber_camp || 0) === 1 && my.villagers >= 11 && p.resources.wood >= 100) {
    const tree = nearestResTo(g, pid, base.x, base.y, 'wood');
    if (tree && dist(tree.x, tree.y, base.x, base.y) > 9 * TS) tryBuild(g, pid, 'lumber_camp', tree.x, tree.y, 5, st);
  }
  if (!savingAge && !navalSave && !savingForCastle && !savingForChampion && (bcount.mill || 0) === 1 && my.villagers >= 13 && p.resources.wood >= 100 && p.resources.food < 600) {
    const berry = nearestResTo(g, pid, base.x, base.y, 'food');
    if (berry && dist(berry.x, berry.y, base.x, base.y) > 9 * TS) tryBuild(g, pid, 'mill', berry.x, berry.y, 5, st);
  }
  // ---- forward camps: when a resource lies far from every fitting drop-off, build a camp beside it
  if (!savingAge && !savingWood && !savingForCastle && !savingForChampion && !navalSave && g.time - (st.campT || -999) > 8) {
    const campPlan = [
      ['gold', 'mining_camp', 5 + p.age, 12], ['stone', 'mining_camp', 5 + p.age, 13], ['wood', 'lumber_camp', 4 + p.age, 12],
    ];
    for (const [res, btype, maxCamps, minDist] of campPlan) {
      if ((bcount[btype] || 0) >= maxCamps) continue;
      if (!g.canAfford(pid, g.buildingCost(pid, btype))) continue;
      const site = distantRes(g, pid, res, minDist);
      if (site && tryBuild(g, pid, btype, site.x, site.y, 5, st)) { st.campT = g.time; break; }
    }
    // a mill beside far berries gives the early food economy a second hub for farms
    if ((bcount.mill || 0) < 1 + p.age && g.canAfford(pid, g.buildingCost(pid, 'mill'))) {
      const berries = distantRes(g, pid, 'food', 13, true);
      if (berries && tryBuild(g, pid, 'mill', berries.x, berries.y, 5, st)) st.campT = g.time;
    }
  }
  if (p.age >= 1 && !navalSave) {
    if ((bcount.blacksmith || 0) === 0 && my.villagers >= 10 && !savingForCastle && !savingForChampion) tryBuild(g, pid, 'blacksmith', base.x, base.y, 8, st);
    if (!savingWood && !savingForCastle && !savingForChampion && (bcount.archery_range || 0) === 0 && my.villagers >= 11) tryBuild(g, pid, 'archery_range', base.x, base.y, 9, st);
    if (!savingWood && !savingForCastle && !savingForChampion && (bcount.stable || 0) === 0 && my.villagers >= 12) tryBuild(g, pid, 'stable', base.x, base.y, 9, st);
  }
  if ((bcount.market || 0) === 0 && my.villagers >= 9 && p.resources.wood >= 175 && !navalSave && !savingForCastle && !savingForChampion) tryBuild(g, pid, 'market', base.x, base.y, 8, st);

  // ---- farms: the food engine. Built whenever wood is free, even while saving for an age, but never
  // out of the wood that the naval plan is holding back for the dock and the fleet.
  const desiredFarms = bcount.lumber_camp
    ? Math.min(14, 3 + p.age * 2 + Math.floor(my.villagers / 5) + (pers.wonder > 0.6 ? 1 : 0) + (p.civ === 'valdoria' ? 2 : 0))
    : 1;
  // On a small island a few farms may still be built while wood is held back, otherwise food would stall.
  const farmHold = navalHold && !(naval.woodPoor && (bcount.farm || 0) + pending('farm') < 4);
  // Keep the wood for one Castle unique unit when the Castle has a free queue slot (Luminar's Prism Marksman).
  const castleReserve = !savingAge && castleUu && (castleUu.cost.wood || 0) > 0 && my.army.length + queuedMil < targetArmy && g.popSpace(pid) >= (castleUu.pop || 1) && doneList('castle').some(c => c.queue.length < 2) ? (castleUu.cost.wood || 0) : 0;
  const dockReserve = savingForEliteShip && g.popSpace(pid) >= (dockUu.pop || 2) ? (dockUu.cost.wood || 0) : 0;
  const farmUniqueReserve = Math.max(castleReserve, dockReserve);
  if (hasMillOrTC && !farmHold && (bcount.farm || 0) + pending('farm') < desiredFarms && p.resources.wood >= 60 + farmUniqueReserve && (bcount.farm || 0) < 4 + p.age * 3) {
    const anchor = doneList('mill')[0] || tc;
    if (anchor) {
      const fid = tryBuild(g, pid, 'farm', anchor.x, anchor.y, 7, st);
      if (fid) {
        // put an idle villager on the new farm right away
        const idle = g.units.find(u => u.owner === pid && u.type === 'villager' && !u.garrison && u.order.type === 'idle');
        if (idle) g.act(pid, { type: 'order', units: [idle.id], order: { type: 'gather', targetId: fid } });
      }
    }
  }

  // ---- towers, siege works, castles (extra wood/stone spending)
  if (p.age >= 1 && !savingWood && !savingForCastle && !savingForEliteShip && !savingForChampion && !navalSave && (bcount.watchtower || 0) < (pers.wall > 0.6 ? 4 : 2) && p.resources.stone >= 50 && p.resources.wood >= 100) {
    tryBuild(g, pid, 'watchtower', base.x, base.y, 8, st);
  }
  if (p.age >= 2 && !navalSave) {
    if (!savingWood && !savingForCastle && !savingForEliteShip && !savingForChampion && (bcount.siege_workshop || 0) === 0 && my.villagers >= 16) tryBuild(g, pid, 'siege_workshop', base.x, base.y, 9, st);
    if (castleWanted) tryBuild(g, pid, 'castle', base.x, base.y, 18, st);
    if (!savingWood && !savingForCastle && !savingForEliteShip && !savingForChampion && (bcount.fortified_tower || 0) < 2 && p.resources.stone >= 150 && p.resources.wood >= 200) {
      tryBuild(g, pid, 'fortified_tower', base.x, base.y, 8, st);
    }
  }
  // dock when water is nearby (when an enemy lies across the sea the naval planner builds and keeps the dock)
  if (!savingAge && !savingWood && !savingForCastle && !naval.acrossWater && (bcount.dock || 0) === 0 && my.villagers >= 8 && p.resources.wood >= 150) {
    const spot = findDockSite(g, pid, base, naval.geo) || g.findBuildSpot(pid, 'dock', baseTx, baseTy, 16);
    if (spot) {
      const builder = pickBuilder(g, pid, (spot.bx + 1.5) * TS, (spot.by + 1.5) * TS);
      g.act(pid, { type: 'place', btype: 'dock', tx: spot.bx, ty: spot.by, builders: builder ? [builder] : [], silent: true });
    }
  }

  // ---- defensive walls (defensive personality)
  if (!savingAge && !savingWood && !savingForCastle && !savingForChampion && pers.wall >= 0.9) aiWalls(g, pid, st, tc, pers);

  // ---- expansion
  if (!savingAge && !navalSave && !savingForCastle && !savingForEliteShip && !savingForChampion && (pers.expansion >= 0.7 || my.villagers >= 24) && g.time - st.expandT > 90 && doneList('town_center').length < 2 &&
      my.villagers >= 14 && g.canAfford(pid, { wood: 275, stone: 100, food: 50 })) {
    const site = findExpansionSite(g, pid, base);
    if (site) {
      const id = tryBuildAt(g, pid, 'town_center', site.x, site.y, st, 3);
      if (id) st.expandT = g.time;
    }
  }

  // ---- age advance
  if (tc && !tc.advance && p.age < 3) {
    const cost = AGE_COST[p.age + 1];
    if (ageReady && g.canAfford(pid, cost)) {
      if (g.act(pid, { type: 'age', building: tc.id, silent: true })) st.lastAgeT = g.time;
    }
  }

  // ---- research
  const savingForAge = savingAge;
  if (!savingAge) for (const b of g.buildings) {
    if (b.owner !== pid || !b.done || b.research || b.advance) continue;
    if (b.type === 'town_center' && b.queue.length) continue;
    // 2.0.0: research the realm's unique doctrine first when it is available, then the rest of the tree.
    const civ = CIV_BY_ID[p.civ] || {};
    const prio = (tid) => (tid === civ.doctrineTech ? 3 : tid === civ.uniqueTech ? 2 : 0);
    const avail = g.techsAt(pid, b.type).sort((a, z) => prio(z) - prio(a));
    for (const tid of avail) {
      const t = TECH_BY_ID[tid];
      if (savingForCastle && ((t.cost.wood || 0) + (t.cost.stone || 0)) > 0) continue;
      if (savingForEliteShip && ((t.cost.wood || 0) + (t.cost.stone || 0) + (t.cost.gold || 0)) > 0) continue;
      if (savingForChampion && ((t.cost.wood || 0) + (t.cost.stone || 0) + (t.cost.gold || 0)) > 0) continue;
      if (!g.canAfford(pid, t.cost)) continue;
      if (p.resources.food - (t.cost.food || 0) < 40 && my.villagers < targetVill) continue;
      if (savingForAge && p.resources.food < (AGE_COST[p.age + 1].food || 0) + (t.cost.food || 0)) continue;
      if (g.act(pid, { type: 'research', building: b.id, tech: tid, silent: true })) break;
    }
  }

  // ---- military production
  // While saving for an age the army is normally frozen small; an enemy across the water is a real war,
  // so the army keeps growing to the planned wave size instead.
  // Thalassara holds land production at the normal saving cap while an age is being saved, so the
  // island war footing cannot spend every fish and keep it out of Age III (where Tide Reavers unlock).
  const warArmyCap = (naval.acrossWater && naval.prepare && p.civ !== 'thalassara') ? Math.max(4, Math.min(targetArmy, naval.waveSize)) : (p.age === 0 ? 3 : 4);
  const canTrainMil = !savingAge || (my.army.length + queuedMil < warArmyCap);
  // Keep population free for the missing ships of the fleet so a full army can never lock the navy out.
  const fleetPop = (naval.prepare && naval.acrossWater) ? (naval.missPop || 0) : 0;
  if (canTrainMil && !savingForEliteShip && !savingForChampion && my.army.length + queuedMil < targetArmy) {
    for (const b of g.buildings) {
      if (b.owner !== pid || !b.done || b.queue.length >= 2) continue;
      if (b.type === 'town_center' || b.type === 'dock' || b.type === 'market') continue;
      const list = g.trainableUnits(pid, b.type).filter(t => ['infantry', 'archer', 'cavalry', 'siege'].includes(UNITS[t].cls) && t !== 'scout');
      if (!list.length) continue;
      const pick = chooseUnit(g, pid, st, b, list);
      if (pick && g.popSpace(pid) - fleetPop >= UNITS[pick].pop) {
        const ucost = g.unitCost(pid, pick);
        // villagers come first: always keep 50 food for the next one while the village is still growing
        if (growingVillage && p.resources.food - (ucost.food || 0) < 50) continue;
        if (g.act(pid, { type: 'train', building: b.id, unit: pick, silent: true })) queuedMil++;
      }
    }
  }
  // docks (fishing boats, transports, escorts), transport loading, invasion waves, landings and escorts
  naval.eliteHold = savingForEliteShip;
  updateNaval(g, pid, st, p, pers, d, base, naval);
  if (!savingAge && !savingForEliteShip) for (const b of doneList('market')) {
    if (b.queue.length < 1 && (my.byType.trade_cart || 0) < 2 && g.canAfford(pid, g.unitCost(pid, 'trade_cart')) && g.popSpace(pid) >= 1 && hasTradeRoute(g, pid, false)) {
      g.act(pid, { type: 'train', building: b.id, unit: 'trade_cart', silent: true });
    }
  }
  // market trading: sell surplus, buy shortages, and turn a gold hoard into food when saving for an age
  if (doneList('market').length && g.time - st.lastTradeT > 12) {
    st.lastTradeT = g.time;
    const r = p.resources;
    const nextCost = p.age < 3 ? AGE_COST[p.age + 1] : null;
    const needAgeFood = savingAge && nextCost && r.food < (nextCost.food || 0) && r.gold > (nextCost.gold || 0) + 220;
    const needAgeGold = savingAge && nextCost && r.gold < (nextCost.gold || 0) && r.food > (nextCost.food || 0) + 400;
    // Wood is the one resource that runs out on a small map: buy it with spare gold whenever the stock is low,
    // except while every coin is needed to pay for the next age.
    // On a small island wood runs out first: buy wood whenever the stock is under what the dock or the fleet needs.
    const eliteWoodNeed = savingForEliteShip && dockUu ? (dockUu.cost.wood || 0) + 20 : 0;
    const championWoodNeed = savingForChampion ? championWood + 20 : 0;
    const woodWant = Math.max(100, Math.min(260, (naval.reserveWood || 0) + 60), eliteWoodNeed, championWoodNeed);
    const buyWood = r.gold > 180 && r.wood < woodWant && !(savingAge && nextCost && (nextCost.gold || 0) > r.gold);
    const eliteGoldKeep = savingForEliteShip && dockUu ? (dockUu.cost.gold || 0) + 180 : 0;
    const championGoldKeep = savingForChampion ? championGold + 180 : 0;
    if (savingForEliteShip || savingForChampion) {
      // Keep the flagship's or champion's gold, but let the market buy wood they still need.
      const keep = Math.max(eliteGoldKeep, championGoldKeep);
      if (buyWood && r.gold >= keep) g.act(pid, { type: 'trade', res: 'wood', dir: 'buy', amount: 100, silent: true });
      else if (savingForChampion && r.gold < championGold + 80 && r.food > 500 && g.popSpace(pid) >= 1) g.act(pid, { type: 'trade', res: 'food', dir: 'sell', amount: 100, silent: true });
    } else if (buyWood) g.act(pid, { type: 'trade', res: 'wood', dir: 'buy', amount: 100, silent: true });
    else if (needAgeFood) g.act(pid, { type: 'trade', res: 'food', dir: 'buy', amount: 100, silent: true });
    else if (needAgeGold) g.act(pid, { type: 'trade', res: 'food', dir: 'sell', amount: 100, silent: true });
    else if (!savingAge) {
      if (r.food > 900 && r.gold < 350) g.act(pid, { type: 'trade', res: 'food', dir: 'sell', amount: 100, silent: true });
      else if (r.wood > 900 && r.gold < 350) g.act(pid, { type: 'trade', res: 'wood', dir: 'sell', amount: 100, silent: true });
      else if (r.gold > 700 && r.food < 200) g.act(pid, { type: 'trade', res: 'food', dir: 'buy', amount: 100, silent: true });
      else if (r.gold > 300 && r.food < 80 && my.villagers < targetVill) g.act(pid, { type: 'trade', res: 'food', dir: 'buy', amount: 100, silent: true });
    }
  }

  // ---- wonder
  if (!savingAge && !navalSave && g.victory.includes('wonder') && p.age >= 3 && (bcount.wonder || 0) === 0 && g.time - st.wonderT > 30 &&
      g.canAfford(pid, g.buildingCost(pid, 'wonder'))) {
    const wid = tryBuild(g, pid, 'wonder', base.x, base.y, 11, st);
    if (wid) {
      st.wonderT = g.time;
      const builders = g.units.filter(u => u.owner === pid && u.type === 'villager' && !u.garrison && u.order.type !== 'build')
        .sort((a, b) => dist2(a.x, a.y, base.x, base.y) - dist2(b.x, b.y, base.x, base.y)).slice(0, 4).map(u => u.id);
      if (builders.length) g.act(pid, { type: 'order', units: builders, order: { type: 'build', targetId: wid } });
    }
  }

  // ---- scouting: every idle scout walks to a reachable unexplored frontier tile (flood fill from the scout)
  const scout = g.units.find(u => u.owner === pid && u.type === 'scout' && !u.garrison && u.order.type === 'idle');
  if (scout && g.time - st.lastScoutT > 2) {
    const t = exploreTargetFrom(g, pid, scout.x, scout.y);
    if (t && g.act(pid, { type: 'order', units: [scout.id], order: { type: 'move', x: t.x, y: t.y }, silent: true })) st.lastScoutT = g.time;
  }
  // If every scout is dead, train a replacement once the economy can spare the food
  if (!scout && my.villagers >= 8 && tc && tc.queue.length === 0 && p.resources.food >= 130 && g.popSpace(pid) >= 1) {
    g.act(pid, { type: 'train', building: tc.id, unit: 'scout', silent: true });
  }

  // ---- attack waves
  const threshold = Math.max(5, Math.round(d.armyTier * pers.attackFactor * (0.9 + 0.2 * p.age)));
  // A careful leader never waits for more soldiers than its own economy can field.
  const attackThreshold = Math.min(threshold, Math.max(6, targetArmy - 2));
  // Restless: after 2.5 quiet minutes even a careful leader marches with a smaller force, so stalled games end.
  const restless = g.time - st.lastAttackT > 150;
  const attackReady = armyLand.length >= attackThreshold ||
    (restless && armyLand.length >= Math.max(8, Math.round(attackThreshold * 0.6)));
  // 2.3.0: react to an enemy that is close to winning by Wonder or Relic. A small force marches at once,
  // and the last seconds before defeat override a home threat.
  const victoryThreat = findVictoryThreat(g, pid, st, naval, base);
  const victoryForce = Math.max(3, Math.ceil(attackThreshold * 0.4));
  const victoryPush = !!victoryThreat && armyLand.length >= victoryForce && (!threat || victoryThreat.remaining <= 45);
  if (st.victoryKind && !victoryThreat) { st.victoryKind = null; st.victoryTargetId = 0; }
  const sameVictoryPush = victoryThreat && st.attackPhase === 'attack' && st.victoryKind === victoryThreat.type &&
    (victoryThreat.type === 'wonder' ? st.victoryTargetId === victoryThreat.targetId : (st.victoryX === victoryThreat.x && st.victoryY === victoryThreat.y));
  // An attack already in progress must switch to the victory threat instead of running out the clock.
  if (victoryPush && !sameVictoryPush && g.time - (st.victoryOrderT ?? -999) > 6) {
    st.attackPhase = 'attack'; st.attackT = g.time; st.attackArmy = armyLand.length;
    st.victoryKind = victoryThreat.type;
    st.victoryTargetId = victoryThreat.type === 'wonder' ? victoryThreat.targetId : 0;
    st.victoryX = victoryThreat.x; st.victoryY = victoryThreat.y;
    st.victoryUntil = g.time + 75; st.victoryOrderT = g.time;
    st.attackTargetId = victoryThreat.type === 'wonder' ? victoryThreat.targetId : 0;
    st.attackX = victoryThreat.x; st.attackY = victoryThreat.y; st.attackOrderT = g.time;
    g.act(pid, { type: 'order', units: armyLand.map(u => u.id), order: { type: 'attackMove', x: victoryThreat.x, y: victoryThreat.y } });
  }
  if (st.attackPhase === 'attack') {
    if (st.victoryKind && g.time > st.victoryUntil) { st.victoryKind = null; st.victoryTargetId = 0; }
    if (armyLand.length < Math.max(2, st.attackArmy * 0.35) || g.time - st.attackT > 160) {
      st.attackPhase = 'retreat'; st.lastAttackT = g.time;
      st.victoryKind = null; st.victoryTargetId = 0;
      g.act(pid, { type: 'order', units: armyLand.map(u => u.id), order: { type: 'move', x: base.x + (g.rng.next() - 0.5) * 160, y: base.y + 90 + (g.rng.next() - 0.5) * 120 } });
    } else {
      let tgt = st.attackTargetId ? g.byId.get(st.attackTargetId) : null;
      if (tgt && (tgt.dead || !g.isEnemy(pid, tgt.owner))) tgt = null;
      // Emergency against a Wonder: keep the Wonder itself as the target, not some nearer building.
      if (st.victoryKind === 'wonder' && st.victoryTargetId) {
        const wb = g.byId.get(st.victoryTargetId);
        if (wb && !wb.dead && wb.kind === 'building' && BUILDINGS[wb.type] && BUILDINGS[wb.type].wonder && g.isEnemy(pid, wb.owner)) {
          if (!(st.badAtk && st.badAtk[wb.id] > g.time)) { tgt = wb; st.attackTargetId = wb.id; }
        } else { st.victoryKind = null; st.victoryTargetId = 0; }
      }
      // A target that takes no damage for a while is out of reach (for example a mill on the far bank):
      // remember it and go for the next known building instead of standing in front of it.
      if (tgt) {
        if (st.attackHpId !== tgt.id) { st.attackHpId = tgt.id; st.attackHp = tgt.hp; st.attackHpT = g.time; }
        else if (tgt.hp < st.attackHp - 0.5) { st.attackHp = tgt.hp; st.attackHpT = g.time; }
        else if (g.time - st.attackHpT > 14) {
          if (!st.badAtk) st.badAtk = {};
          st.badAtk[tgt.id] = g.time + 150;
          st.attackTargetId = 0; st.attackHpId = 0; tgt = null;
        }
      }
      if (!tgt && st.victoryKind === 'relic') {
        // Keep marching on the relic itself until the enemy loses its lead, not on the nearest building.
        st.attackTargetId = 0; st.attackX = st.victoryX; st.attackY = st.victoryY; st.attackOrderT = 0;
      }
      if (!tgt) {
        const landOk = (ent) => isLandReachable(g, pid, naval.geo, ent.x, ent.y);
        const nb = st.victoryKind === 'relic' ? null : nearestKnownEnemyBuilding(g, pid, st, base, landOk);
        if (nb) { tgt = nb; st.attackTargetId = nb.id; st.attackX = nb.x; st.attackY = nb.y; st.attackOrderT = 0; }
        else if (st.victoryKind === 'relic') {
          st.attackTargetId = 0; st.attackX = st.victoryX; st.attackY = st.victoryY;
        } else {
          st.attackTargetId = 0;
          let ax = 0, ay = 0;
          for (const u of armyLand) { ax += u.x; ay += u.y; }
          ax /= Math.max(1, armyLand.length); ay /= Math.max(1, armyLand.length);
          const t = enemyStartTarget(g, pid, base, ax, ay, (q) => isLandReachable(g, pid, naval.geo, q.startX, q.startY)) || armyFrontier(g, pid, base, st.attackX, st.attackY) || exploreTargetFrom(g, pid, base.x, base.y);
          if (t) { st.attackX = t.x; st.attackY = t.y; }
        }
      }
      if (g.time - st.attackOrderT > 8) {
        let order;
        if (tgt) {
          // Close in with attack-move, then hit the building directly: ranged soldiers do not auto-attack buildings.
          let cx = 0, cy = 0;
          for (const u of armyLand) { cx += u.x; cy += u.y; }
          cx /= armyLand.length; cy /= armyLand.length;
          const reach = (tgt.kind === 'building' ? tgt.size * TS * 0.5 : 24) + 7 * TS;
          order = dist(cx, cy, tgt.x, tgt.y) <= reach ? { type: 'attack', targetId: tgt.id } : { type: 'attackMove', x: st.attackX, y: st.attackY };
        } else {
          order = { type: 'attackMove', x: st.attackX, y: st.attackY };
        }
        g.act(pid, { type: 'order', units: armyLand.map(u => u.id), order, silent: true });
        st.attackOrderT = g.time;
      }
    }
  } else if (st.attackPhase === 'retreat') {
    if (g.time - st.lastAttackT > 20) st.attackPhase = 'idle';
  } else if (attackReady && naval.landEnemy && g.time - st.lastAttackT > 28 && !threat && p.age >= 1) {
    // March when the army can beat what the enemy can field. Aggressive leaders accept worse odds; careful ones
    // wait until they are stronger. A full army always marches (no endless hoarding), and a broken enemy needs no big wave.
    const myPow = g.militaryPower(pid);
    let enemyPow = 0;
    for (const q of g.players) {
      if (q.id === pid || q.defeated || !g.isEnemy(pid, q.id)) continue;
      enemyPow += g.militaryPower(q.id);
    }
    const ratio = pers.aggression > 0.7 ? 0.75 : 0.95;
    const fullArmy = armyLand.length >= Math.max(attackThreshold, targetArmy - 1);
    const strongEnough = myPow >= enemyPow * ratio || enemyPow < 12 || fullArmy || (restless && myPow >= enemyPow * 0.8);
    if (strongEnough) {
      const landOk = (ent) => isLandReachable(g, pid, naval.geo, ent.x, ent.y);
      const nb = nearestKnownEnemyBuilding(g, pid, st, base, landOk);
      let tx = 0, ty = 0, tid = 0;
      if (nb) { tx = nb.x; ty = nb.y; tid = nb.id; }
      else {
        // no enemy building known yet: march for the rival's starting grounds, else the nearest unexplored ground
        let ax = 0, ay = 0;
        for (const u of armyLand) { ax += u.x; ay += u.y; }
        ax /= Math.max(1, armyLand.length); ay /= Math.max(1, armyLand.length);
        const t = enemyStartTarget(g, pid, base, ax, ay, (q) => isLandReachable(g, pid, naval.geo, q.startX, q.startY)) || armyFrontier(g, pid, base) || exploreTargetFrom(g, pid, base.x, base.y);
        if (t) { tx = t.x; ty = t.y; }
      }
      if (tx || ty) {
        st.attackPhase = 'attack'; st.attackT = g.time; st.attackArmy = armyLand.length;
        st.victoryKind = null; st.victoryTargetId = 0;
        st.attackTargetId = tid; st.attackX = tx; st.attackY = ty; st.attackOrderT = g.time;
        g.act(pid, { type: 'order', units: armyLand.map(u => u.id), order: { type: 'attackMove', x: tx, y: ty } });
      }
    }
  }

  // ---- tower garrisons: defensive leaders man threatened towers, then release them when the area is quiet
  if (pers.wall > 0.6) aiManageGarrisons(g, pid, st);

  // ---- diplomacy: seek peace when outmatched, alliances with friends
  if (g.time - st.lastDiploT > 60) {
    st.lastDiploT = g.time;
    const myPow = g.militaryPower(pid);
    let strongest = null, sp = 0;
    for (const q of g.players) {
      if (q.id === pid || q.defeated || !g.isEnemy(pid, q.id)) continue;
      const pw = g.militaryPower(q.id);
      if (pw > sp) { sp = pw; strongest = q; }
    }
    if (strongest && myPow < sp * 0.45 && pers.aggression < 0.5 && g.time > 300 && g.time - (st.lastPeaceOfferT || -999) > 240) {
      st.lastPeaceOfferT = g.time;
      g.act(pid, { type: 'diplomacy', target: strongest.id, proposal: 'peace' });
    } else if (g.time > (g.nationAt ? 120 : 240)) {
      // A lasting peace with nobody left to fight would freeze the game. Track how long we have had no enemy:
      // a truce with a weaker neighbour ends when we are clearly stronger, and a truce between two AIs ends
      // after a few quiet minutes so every match can reach a winner.
      let anyEnemy = false;
      for (const q of g.players) if (q.id !== pid && !q.defeated && g.isEnemy(pid, q.id)) { anyEnemy = true; break; }
      if (anyEnemy) st.peaceT = 0; else if (!st.peaceT) st.peaceT = g.time;
      for (const q of g.players) {
        if (q.id === pid || q.defeated) continue;
        if (g.getRel(pid, q.id) !== 'peace') continue;
        if (q.isAI && g.time < (g.nationAt ? 170 : 420)) continue;
        const pw = g.militaryPower(q.id);
        const stronger = myPow > pw * 1.4;
        const boredAI = !!q.isAI && g.time - (st.peaceT || g.time) > (g.nationAt ? 90 : 150);
        const rel = p.relScore[q.id] || 50;
        // A long truce between AI players ends even if relations are good; a truce with a human ends only when
        // the AI is clearly stronger and still dislikes that player.
        const willing = !!q.isAI ? (boredAI || (stronger && rel < 70)) : (stronger && rel < 70);
        if (pers.aggression > 0.35 && willing) {
          g.act(pid, { type: 'diplomacy', target: q.id, proposal: 'war' });
          st.peaceT = 0;
          break;
        }
      }
    }
    if (pers.aggression < 0.7) {
      for (const q of g.players) {
        if (q.id === pid || q.defeated) continue;
        const rel = g.getRel(pid, q.id);
        if (rel === 'peace' && (p.relScore[q.id] || 50) >= 72) { g.act(pid, { type: 'diplomacy', target: q.id, proposal: 'ally' }); break; }
      }
    }
  }
}

// ------------------------------------------------------------------ helpers
// Regicide: the AI never marches its Sovereign with the army. It keeps the crown near the Town Center
// on defensive stance and calls it home if a chase or a stray order carries it away.
function aiManageSovereign(g, pid, st, base) {
  if (!g.cfg || g.cfg.mode !== 'regicide') return;
  const sov = g.units.find(u => u.owner === pid && u.type === 'sovereign' && !u.dead);
  if (!sov) return;
  const home = base && Number.isFinite(base.x) ? base : { x: sov.homeX, y: sov.homeY };
  sov.homeX = home.x; sov.homeY = home.y;
  if (sov.stance !== 'defensive') g.act(pid, { type: 'order', units: [sov.id], order: { type: 'stance', stance: 'defensive' }, silent: true });
  const away = Math.hypot(sov.x - home.x, sov.y - home.y);
  const o = sov.order || { type: 'idle' };
  const marching = o.type === 'attack' || o.type === 'attackMove' || o.type === 'patrol';
  if (away > 7 * TS || marching) {
    const pos = g.findFreeSpotNear(home.x + (sov.x < home.x ? -70 : 70), home.y + 64, false);
    g.act(pid, { type: 'order', units: [sov.id], order: { type: 'move', x: pos.x, y: pos.y }, silent: true });
  }
}
function onEnterOrder(u) { return !!(u && u.order && u.order.type === 'enter'); }
// True when a visible enemy soldier (or a recent hit) is close to the building.
function towerThreatNear(g, pid, b, radiusTiles = 6) {
  if (b.lastHitT && g.time - b.lastHitT < 3) return true;
  const r2 = (radiusTiles * TS) ** 2;
  for (const u of g.units) {
    if (u.dead || u.garrison || u.owner === pid || u.isShip || !g.isEnemy(pid, u.owner)) continue;
    const cls = UNITS[u.type].cls;
    if (cls === 'villager' || cls === 'trade' || u.type === 'scout') continue;
    if (dist2(u.x, u.y, b.x, b.y) <= r2 && g.isVisiblePx(pid, u.x, u.y)) return true;
  }
  return false;
}
// AI defenders man threatened Watchtowers, Fortified Towers and Castles, and come out when the area is quiet.
function aiManageGarrisons(g, pid, st) {
  const hold = st.garrisonHold || (st.garrisonHold = {});
  for (const b of g.buildings) {
    if (b.owner !== pid || b.dead || !b.done || !TOWER_GARRISON_TYPES.has(b.type)) continue;
    const cap = g.garrisonCapacity(b.type);
    if (cap <= 0) continue;
    if (towerThreatNear(g, pid, b)) {
      hold[b.id] = g.time + 20;
      // A defensive half-garrison: the AI keeps most of its soldiers in the field.
      // Count soldiers already walking in, so repeated AI thinks cannot overfill the tower.
      const maxGarrison = Math.ceil(cap / 2);
      let incoming = 0;
      for (const u of g.units) if (u.owner === pid && !u.dead && !u.garrison && onEnterOrder(u) && u.order.targetId === b.id) incoming++;
      const free = maxGarrison - (Array.isArray(b.cargo) ? b.cargo.length : 0) - incoming;
      if (free <= 0) continue;
      const cands = [];
      for (const u of g.units) {
        if (u.owner !== pid || onEnterOrder(u) || !canGarrisonUnit(b, u)) continue;
        const d = dist2(u.x, u.y, b.x, b.y);
        if (d <= (4 * TS) ** 2) cands.push({ u, d });
      }
      cands.sort((a, c) => a.d - c.d || a.u.id - c.u.id);
      const ids = cands.slice(0, free).map(c => c.u.id);
      if (ids.length) g.act(pid, { type: 'order', units: ids, order: { type: 'garrison', targetId: b.id }, silent: true });
    } else if (g.time > (hold[b.id] ?? 0)) {
      if (Array.isArray(b.cargo) && b.cargo.length) g.act(pid, { type: 'order', units: [], order: { type: 'ungarrison', targetId: b.id }, silent: true });
      if (hold[b.id] != null) delete hold[b.id];
    }
  }
}
function ageVillagerNeed(age, pers, d) {
  // Villagers wanted before saving for the next age. Kept near a fixed pace so every AI reaches the later ages
  // in a reasonable time; personality and difficulty only nudge it.
  const base = [10, 15, 20][age] || 20;
  const scale = 0.9 + 0.1 * pers.ageTier + 0.1 * ((d.villagerTarget - 22) / 12);
  return Math.max(6, Math.round(base * scale));
}

function updateIntel(g, pid, st) {
  for (const u of g.units) {
    if (u.owner === pid || u.garrison || !g.isEnemy(pid, u.owner)) continue;
    if (!g.isVisiblePx(pid, u.x, u.y)) continue;
    st.known[u.id] = { id: u.id, kind: 'unit', type: u.type, x: u.x, y: u.y, t: g.time };
  }
  if (st.memoryBase) {
    const m = g.byId.get(st.memoryBase.id);
    if (!m || m.dead || !g.isEnemy(pid, m.owner)) st.memoryBase = null;
  }
  if (!st.seenBld) st.seenBld = {};
  for (const b of g.buildings) {
    if (b.owner === pid || !g.isEnemy(pid, b.owner)) continue;
    if (!g.isVisiblePx(pid, b.x, b.y)) continue;
    st.known[b.id] = { id: b.id, kind: 'building', type: b.type, x: b.x, y: b.y, t: g.time };
    st.seenBld[b.id] = { id: b.id, type: b.type, x: b.x, y: b.y };
    if (b.type === 'town_center' || !st.memoryBase || st.memoryBase.type !== 'town_center') {
      st.memoryBase = { id: b.id, type: b.type, x: b.x, y: b.y, t: g.time };
    }
  }
  // Forget buildings that no longer exist or no longer belong to an enemy.
  for (const k of Object.keys(st.seenBld)) {
    const ent = g.byId.get(+k);
    if (!ent || ent.dead || !g.isEnemy(pid, ent.owner)) delete st.seenBld[k];
  }
  for (const k of Object.keys(st.known)) {
    const e = st.known[k];
    const ent = g.byId.get(e.id);
    if (!ent || ent.dead || g.time - e.t > 90) delete st.known[k];
  }
  const mix = { infantry: 0, archer: 0, cavalry: 0, siege: 0, naval: 0, villager: 0 };
  let seen = 0;
  for (const u of g.units) {
    if (u.owner === pid || u.garrison || !g.isEnemy(pid, u.owner)) continue;
    if (!g.isVisiblePx(pid, u.x, u.y)) continue;
    const cls = UNITS[u.type].cls;
    mix[cls] = (mix[cls] || 0) + 1; seen++;
  }
  if (seen > 0) st.enemyMix = mix;
}

function nearestKnownEnemyBuilding(g, pid, st, base, filter) {
  let best = null, bd = 1e18;
  for (const k of Object.keys(st.known)) {
    const e = st.known[k];
    if (e.kind !== 'building') continue;
    const ent = g.byId.get(e.id);
    if (!ent || ent.dead || !g.isEnemy(pid, ent.owner)) continue;
    if (filter && !filter(ent)) continue;
    if (st.badAtk && st.badAtk[e.id] > g.time) continue;
    let d = dist2(base.x, base.y, e.x, e.y);
    if (ent.type === 'town_center') d *= 0.45;
    if (d < bd) { bd = d; best = ent; }
  }
  if (!best && st.seenBld) {
    // Buildings seen earlier are remembered until they are destroyed, even while they are out of sight.
    for (const k of Object.keys(st.seenBld)) {
      const ent = g.byId.get(+k);
      if (!ent || ent.dead || !g.isEnemy(pid, ent.owner)) continue;
      if (filter && !filter(ent)) continue;
      if (st.badAtk && st.badAtk[ent.id] > g.time) continue;
      let d = dist2(base.x, base.y, ent.x, ent.y);
      if (ent.type === 'town_center') d *= 0.45;
      if (d < bd) { bd = d; best = ent; }
    }
  }
  if (!best && st.memoryBase) {
    const ent = g.byId.get(st.memoryBase.id);
    if (ent && !ent.dead && g.isEnemy(pid, ent.owner) && !(filter && !filter(ent)) && !(st.badAtk && st.badAtk[ent.id] > g.time)) best = ent;
  }
  return best;
}

// Flood fill over the owner's passable land from a point. Walks only through explored tiles so the result
// is always reachable by land; every unexplored passable neighbour becomes a frontier tile.
function frontierTiles(g, pid, xPx, yPx) {
  // Reachable land for this player: own land, neutral land and the land of realms it is at war with.
  const w = g.w, h = g.h, cost = g.landCostFor(pid), gates = g.gateOwner, fog = g.fog[pid];
  const sx = clamp(Math.floor(xPx / TS), 0, w - 1), sy = clamp(Math.floor(yPx / TS), 0, h - 1);
  const st = g.paths.nearestPassable(cost, gates, pid, sx, sy, 3);
  if (!st) return null;
  const seen = new Uint8Array(w * h);
  const q = new Int32Array(w * h);
  let qh = 0, qt = 0;
  const start = st.y * w + st.x;
  seen[start] = 1; q[qt++] = start;
  const frontier = [];
  while (qh < qt) {
    const c = q[qh++], cx = c % w, cy = (c / w) | 0;
    for (let k = 0; k < 4; k++) {
      const nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = cy + (k === 2 ? 1 : k === 3 ? -1 : 0);
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (seen[ni] || cost[ni] <= 0) continue;
      const gt = gates[ni];
      if (gt && gt !== pid + 1) continue;
      seen[ni] = 1;
      if (fog[ni] === 0) { frontier.push(ni); continue; } // unexplored tile: record it, no need to walk through
      q[qt++] = ni;
    }
  }
  return { st, frontier, w };
}

// Exploration target: the farthest reachable unexplored frontier tile from a point (scout or idle villager).
export function exploreTargetFrom(g, pid, xPx, yPx) {
  const ft = frontierTiles(g, pid, xPx, yPx);
  if (!ft || !ft.frontier.length) return null;
  const { st, frontier, w } = ft;
  let best = -1, bestD = -1;
  const tries = Math.min(frontier.length, 48);
  for (let k = 0; k < tries; k++) {
    const c = frontier[Math.floor(g.rng.next() * frontier.length)];
    const d = Math.hypot((c % w) - st.x, ((c / w) | 0) - st.y) + g.rng.next() * 4;
    if (d > bestD) { bestD = d; best = c; }
  }
  return { x: ((best % w) + 0.5) * TS, y: (((best / w) | 0) + 0.5) * TS };
}

// Army march target when no enemy building is known: a reachable frontier tile far from home and far from
// where the army currently stands, so a wave keeps pushing into new ground instead of pacing in circles.
export function armyFrontier(g, pid, base, curX, curY) {
  const ft = frontierTiles(g, pid, base.x, base.y);
  if (!ft || !ft.frontier.length) return null;
  const { st, frontier, w } = ft;
  const ccx = curX ? curX / TS : null, ccy = curY ? curY / TS : null;
  let best = -1, bestS = -1e9;
  const sample = Math.min(frontier.length, 200);
  for (let k = 0; k < sample; k++) {
    const c = frontier[Math.floor(g.rng.next() * frontier.length)];
    const x = c % w, y = (c / w) | 0;
    const dB = Math.hypot(x - st.x, y - st.y);
    const dC = ccx == null ? 0 : Math.hypot(x - ccx, y - ccy);
    if (ccx != null && dC < 8) continue;
    const s = dB + dC * 0.6 + g.rng.next() * 5;
    if (s > bestS) { bestS = s; best = c; }
  }
  if (best < 0) best = frontier[Math.floor(g.rng.next() * frontier.length)];
  return { x: ((best % w) + 0.5) * TS, y: (((best / w) | 0) + 0.5) * TS };
}

// No enemy building is known: march for the enemy's starting grounds (where the rival realm began),
// unless the army already stands there; then the unexplored ground is searched instead.
function enemyStartTarget(g, pid, base, armyX, armyY, filter) {
  let best = null, bd = 1e18;
  for (const q of g.players) {
    if (q.id === pid || q.defeated || !g.isEnemy(pid, q.id)) continue;
    if (filter && !filter(q)) continue;
    const d = dist2(base.x, base.y, q.startX, q.startY);
    if (d < bd) { bd = d; best = q; }
  }
  if (!best) return null;
  if (armyX != null && dist(armyX, armyY, best.startX, best.startY) < 12 * TS) return null;
  return { x: best.startX, y: best.startY };
}

// Move a few workers from over-staffed resources to under-staffed ones. Keeps the economy balanced as
// needs change (age saving, gold hoards, wood or food shortages) without order spam.
function rebalanceWorkers(g, pid, st, p, pers, savingAge, savingForCastle = false, championUu = null) {
  if (g.time - (st.balanceT ?? -999) < 6) return;
  st.balanceT = g.time;
  const counts = { food: 0, wood: 0, gold: 0, stone: 0 };
  const workers = [];
  for (const u of g.units) {
    if (u.owner !== pid || u.garrison || u.order.type !== 'gather') continue;
    const rt = u.resType;
    if (!rt || counts[rt] === undefined) continue;
    counts[rt]++;
    workers.push(u);
  }
  const total = workers.length;
  if (total < 5) return;
  const r = p.resources;
  const want = { food: pers.food, wood: pers.wood, gold: pers.gold, stone: pers.stone };
  const nextCostReb = savingAge && p.age < 3 ? (AGE_COST[p.age + 1] || {}) : null;
  const savingGold = !!nextCostReb && (nextCostReb.gold || 0) > r.gold;
  const savingFood = !!nextCostReb && (nextCostReb.food || 0) > r.food;
  if (savingAge) {
    if (savingFood) want.food += 0.16;
    if (savingGold) want.gold += 0.22;
    want.stone *= 0.5;
  }
  if (r.wood < 90) want.wood += r.wood < 50 ? 0.2 : 0.14;
  if (st.naval && (st.naval.conserveWood || (st.naval.reserveWood > 0 && r.wood < st.naval.reserveWood + 60))) want.wood += 0.16;
  if (r.food < 90) want.food += 0.12;
  if (r.gold < 80 && p.age >= 1) want.gold += 0.12;
  if (r.stone < 50 && p.age >= 1) want.stone += 0.03;
  const champWood = championUu ? (championUu.cost.wood || 0) : 0;
  const champGold = championUu ? (championUu.cost.gold || 0) : 0;
  const championGap = !!championUu && (r.wood < champWood || r.gold < champGold);
  if (championGap) {
    if (r.wood < champWood) want.wood += 0.22;
    if (r.gold < champGold) want.gold += 0.28;
    want.stone *= 0.4;
  }
  if (!savingGold && !championGap) {
    if (r.gold > 450) want.gold *= 0.35;
    if (r.gold > 800) want.gold *= 0.2;
  }
  if (p.age === 0) { want.gold *= r.gold > 250 ? 0.4 : 0.8; want.stone = pers.wall >= 0.7 ? want.stone * 0.6 : 0; }
  const castleCostReb = savingForCastle ? g.buildingCost(pid, 'castle') : null;
  const castleStoneGap = !!castleCostReb && r.stone < castleCostReb.stone;
  if (castleCostReb) {
    if (r.wood < castleCostReb.wood) want.wood += 0.10;
    if (castleStoneGap) want.stone += 0.30;
  }
  if (!castleStoneGap && (r.stone > 400 || (pers.wall < 0.6 && r.stone > 150))) want.stone = 0;
  const sum = want.food + want.wood + want.gold + want.stone || 1;
  for (const k of RES_IDS) want[k] /= sum;
  for (let iter = 0; iter < 2; iter++) {
    let over = null, overDiff = 0, under = null, underDiff = 0;
    for (const k of RES_IDS) {
      const diff = counts[k] - want[k] * total;
      if (diff > overDiff) { overDiff = diff; over = k; }
      if (-diff > underDiff) { underDiff = -diff; under = k; }
    }
    if (!over || !under || over === under || overDiff < 1.4 || underDiff < 1.1) break;
    const cands = workers
      .filter(u => !u.dead && u.resType === over && u.order.type === 'gather' && u.carry.amount < 6 && !(u.badTarget && u.badTarget[under]))
      .sort((a, b) => a.carry.amount - b.carry.amount);
    let moved = false;
    for (const u of cands.slice(0, 4)) {
      const t = findNearestResource(g, u, under);
      if (!t) continue;
      const ord = t.kind === 'animal' ? { type: 'gather', targetId: t.id, hunt: true } : { type: 'gather', targetId: t.id };
      if (g.act(pid, { type: 'order', units: [u.id], order: ord, silent: true })) {
        counts[over]--; counts[under]++; u.resType = under;
        moved = true; break;
      }
    }
    if (!moved) break;
  }
}

// A resource of `res` that lies near our buildings but far from every fitting drop-off; a camp belongs there.
function distantRes(g, pid, res, minTiles, berriesOnly = false) {
  const drops = [], homes = [];
  for (const b of g.buildings) {
    if (b.owner !== pid || !b.done) continue;
    homes.push(b);
    const def = BUILDINGS[b.type];
    if (!def.dropoff || !def.dropoff.includes(res) || b.type === 'dock') continue;
    drops.push(b);
  }
  if (!homes.length || !drops.length) return null;
  const minD2 = (minTiles * TS) ** 2, nearD2 = (16 * TS) ** 2;
  let best = null, bd = 1e18;
  for (const e of g.resources) {
    if (e.dead || e.amount <= 0) continue;
    const info = RESOURCE_INFO[e.rtype];
    if (!info || info.res !== res || e.rtype === 'fish' || e.rtype === 'carcass') continue;
    if (berriesOnly && e.rtype !== 'berries') continue;
    if (!g.isExploredPx(pid, e.x, e.y)) continue;
    let nearOwn = false;
    for (const b of homes) if (dist2(e.x, e.y, b.x, b.y) < nearD2) { nearOwn = true; break; }
    if (!nearOwn) continue;
    let dd = 1e18;
    for (const b of drops) { const d = dist2(e.x, e.y, b.x, b.y); if (d < dd) dd = d; }
    if (dd < minD2 || dd >= bd) continue;
    bd = dd; best = e;
  }
  return best;
}

function nearestResTo(g, pid, x, y, resType) {
  let best = null, bd = 1e18;
  for (const e of g.resources) {
    if (e.dead || e.amount <= 0) continue;
    const info = RESOURCE_INFO[e.rtype];
    if (!info || info.res !== resType || e.rtype === 'fish' || e.rtype === 'carcass') continue;
    if (!g.isExploredPx(pid, e.x, e.y)) continue;
    const d = dist2(x, y, e.x, e.y);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

function pickBuilder(g, pid, x, y) {
  let best = null, bs = 1e18;
  for (const u of g.units) {
    if (u.owner !== pid || u.type !== 'villager' || u.garrison) continue;
    let s = dist2(u.x, u.y, x, y);
    if (u.order.type === 'idle') s -= 1e9;
    else if (u.order.type === 'build') s += 1e8;
    else if (u.order.type === 'gather' && u.carry.amount > 6) s += 5e7;
    if (s < bs) { bs = s; best = u; }
  }
  return best ? best.id : 0;
}

const EMPTY_SET = new Set();

// Reject building sites that would seal the AI's own base (or a large area) off from the map.
function wouldSeal(g, pid, btype, bx, by) {
  const def = BUILDINGS[btype];
  if (def.farm || def.gate || btype === 'dock' || btype === 'town_center') return false;
  const tc = g.buildings.find(b => b.owner === pid && b.type === 'town_center');
  if (!tc) return false;
  const w = g.w, h = g.h, cost = g.costLand, gates = g.gateOwner;
  const st = g.paths.nearestPassable(cost, gates, pid, Math.floor(tc.x / TS), Math.floor(tc.y / TS), 5);
  if (!st) return false;
  const extra = new Set();
  for (let dy = 0; dy < def.size; dy++) for (let dx = 0; dx < def.size; dx++) {
    const x = bx + dx, y = by + dy;
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const i = y * w + x;
    if (cost[i] > 0 && !gates[i]) extra.add(i);
  }
  if (!extra.size) return false;
  const flood = (blocks, mark) => {
    const seen = new Uint8Array(w * h), q = new Int32Array(w * h);
    let qh = 0, qt = 0, hits = 0;
    const s = st.y * w + st.x;
    if (blocks.has(s)) return { n: 0, hits: 0 };
    seen[s] = 1; q[qt++] = s;
    if (mark && mark.has(s)) hits++;
    while (qh < qt) {
      const c = q[qh++], x = c % w, y = (c / w) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + [1, -1, 0, 0][d], ny = y + [0, 0, 1, -1][d];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if (seen[ni] || cost[ni] <= 0 || blocks.has(ni)) continue;
        const gt = gates[ni];
        if (gt && gt !== pid + 1) continue;
        seen[ni] = 1; q[qt++] = ni;
        if (mark && mark.has(ni)) hits++;
      }
    }
    return { n: qt, hits };
  };
  const before = flood(EMPTY_SET, extra);
  const after = flood(extra, null);
  // Any land tile cut off from the main area beyond the footprint itself (even a small courtyard holding our own units) is rejected.
  return after.n < before.n - before.hits;
}

function findAiSpot(g, pid, btype, tx, ty, radius) {
  const size = BUILDINGS[btype].size;
  // The site must lie on land the villagers can reach from our Town Centre (not in a sealed-off pocket).
  let geo = null;
  for (const b of g.buildings) if (b.owner === pid && b.type === 'town_center' && b.done) { geo = navalGeo(g, pid, b); break; }
  for (let r = 0; r <= radius; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const bx = tx + dx, by = ty + dy;
      if (!g.canPlace(pid, btype, bx, by)) continue;
      // Europe — Nations: do not plan inside another realm at peace (workers could not walk there).
      let closed = false;
      for (let yy = by; yy < by + size && !closed; yy++) for (let xx = bx; xx < bx + size; xx++) if (g.tileClosedTo(pid, xx, yy)) { closed = true; break; }
      if (closed) continue;
      if (geo && btype !== 'dock') {
        let reach = false;
        for (let yy = by; yy < by + size && !reach; yy++) for (let xx = bx; xx < bx + size; xx++) {
          if (xx >= 0 && yy >= 0 && xx < g.w && yy < g.h && geo.land[yy * g.w + xx]) { reach = true; break; }
        }
        if (!reach) continue;
      }
      if (wouldSeal(g, pid, btype, bx, by)) continue;
      return { bx, by };
    }
  }
  return null;
}

function tryBuild(g, pid, btype, ax, ay, radius, st) {
  const p = g.players[pid];
  const def = BUILDINGS[btype];
  if (p.age < def.age) return 0;
  if (!g.canAfford(pid, g.buildingCost(pid, btype))) return 0;
  const tx = clamp(Math.floor(ax / TS), 0, g.w - 1), ty = clamp(Math.floor(ay / TS), 0, g.h - 1);
  const spot = findAiSpot(g, pid, btype, tx, ty, radius);
  if (!spot) return 0;
  const builder = pickBuilder(g, pid, (spot.bx + def.size / 2) * TS, (spot.by + def.size / 2) * TS);
  const id = g.act(pid, { type: 'place', btype, tx: spot.bx, ty: spot.by, builders: builder ? [builder] : [], silent: true });
  return typeof id === 'number' ? id : 0;
}

function tryBuildAt(g, pid, btype, x, y, st, radius) {
  const p = g.players[pid];
  const def = BUILDINGS[btype];
  if (p.age < def.age) return 0;
  if (!g.canAfford(pid, g.buildingCost(pid, btype))) return 0;
  const tx = clamp(Math.floor(x / TS), 0, g.w - 1), ty = clamp(Math.floor(y / TS), 0, g.h - 1);
  const spot = findAiSpot(g, pid, btype, tx, ty, radius);
  if (!spot) return 0;
  const builder = pickBuilder(g, pid, (spot.bx + def.size / 2) * TS, (spot.by + def.size / 2) * TS);
  const id = g.act(pid, { type: 'place', btype, tx: spot.bx, ty: spot.by, builders: builder ? [builder] : [], silent: true });
  return typeof id === 'number' ? id : 0;
}

function chooseUnit(g, pid, st, b, list) {
  const mix = st.enemyMix;
  const total = mix.infantry + mix.archer + mix.cavalry + mix.siege + 1;
  const affordable = list.filter(t => g.canAfford(pid, g.unitCost(pid, t)));
  if (!affordable.length) return null;
  const has = (t) => affordable.includes(t);
  const cavHeavy = mix.cavalry / total > 0.35;
  const archHeavy = mix.archer / total > 0.35;
  if (b.type === 'barracks') {
    if (cavHeavy && has('spearman')) return 'spearman';
    for (const t of ['elite_infantry', 'heavy_infantry', 'swordsman', 'spearman']) if (has(t)) return t;
  }
  if (b.type === 'archery_range') {
    if (archHeavy && has('crossbowman')) return 'crossbowman';
    for (const t of ['elite_archer', 'longbowman', 'crossbowman', 'archer']) if (has(t)) return t;
  }
  if (b.type === 'stable') {
    if (archHeavy) { for (const t of ['mounted_archer', 'heavy_cavalry', 'light_cavalry']) if (has(t)) return t; }
    for (const t of ['heavy_cavalry', 'light_cavalry', 'scout']) if (has(t)) return t;
  }
  if (b.type === 'siege_workshop') {
    // 2.0.0: choose siege according to what the AI has actually seen: fortifications call for trebuchets,
    // a field army calls for catapults, and a lightly held base calls for rams.
    const seen = st.seenBld || {};
    const forts = (seen.castle || 0) + (seen.fortified_tower || 0) + (seen.watchtower || 0) + (seen.stone_wall || 0) + (seen.gate || 0);
    const fieldArmy = (mix.infantry + mix.archer + mix.cavalry) || 0;
    if (forts >= 3 && has('trebuchet')) return 'trebuchet';
    if (fieldArmy >= 10 && has('catapult')) return 'catapult';
    for (const t of ['trebuchet', 'catapult', 'battering_ram']) if (has(t)) return t;
  }
  if (b.type === 'castle') return affordable[0];
  return null;
}

function hasTradeRoute(g, pid, ship) {
  const posts = [];
  for (const b of g.buildings) {
    if (!b.done) continue;
    if (b.owner !== pid && !g.isAlly(pid, b.owner)) continue;
    if (b.owner !== pid && g.getRel(pid, b.owner) !== 'ally') continue;
    if (ship ? b.type === 'dock' : (b.type === 'market' || b.type === 'town_center')) posts.push(b);
  }
  for (let i = 0; i < posts.length; i++) for (let j = i + 1; j < posts.length; j++) {
    if (dist(posts[i].x, posts[i].y, posts[j].x, posts[j].y) >= BALANCE.tradeMinDist * TS) return true;
  }
  return false;
}

function findExpansionSite(g, pid, base) {
  const baseTx = Math.floor(base.x / TS), baseTy = Math.floor(base.y / TS);
  let best = null, bestScore = -1e9;
  const fog = g.fog[pid];
  for (let ty = 4; ty < g.h - 4; ty += 2) for (let tx = 4; tx < g.w - 4; tx += 2) {
    if (fog[ty * g.w + tx] < 1) continue;
    if (g.tileClosedTo(pid, tx, ty)) continue;
    const d = Math.hypot(tx - baseTx, ty - baseTy);
    if (d < 14 || d > 46) continue;
    const t = g.terrain[ty * g.w + tx];
    if (t === 7 || t === 6) continue;
    let nearOwn = false;
    for (const b of g.buildings) {
      if (b.owner !== pid) continue;
      if (Math.abs(b.x / TS - tx) < 9 && Math.abs(b.y / TS - ty) < 9) { nearOwn = true; break; }
    }
    if (nearOwn) continue;
    if (!g.canPlace(pid, 'town_center', tx - 1, ty - 1)) continue;
    let gold = 0, trees = 0;
    for (const e of g.resources) {
      if (e.dead || e.amount <= 0) continue;
      const dd = Math.hypot(e.tx - tx, e.ty - ty);
      if (dd > 8) continue;
      if (e.rtype === 'gold') gold++;
      else if (e.rtype === 'tree') trees++;
    }
    if (gold < 2 || trees < 4) continue;
    const score = gold * 2 + Math.min(trees, 10) * 0.4 - d * 0.25;
    if (score > bestScore) { bestScore = score; best = { x: (tx + 0.5) * TS, y: (ty + 0.5) * TS }; }
  }
  return best;
}

function aiWalls(g, pid, st, tc, pers) {
  if (!tc) return;
  if (g.time - st.wallT < 1.5) return;
  const p = g.players[pid];
  if (p.resources.wood < 350) return;
  const r = 7, side = 2 * r + 1, per = 4 * (side - 1);
  const ring = [];
  for (let i = 0; i < side; i++) ring.push({ dx: -r + i, dy: -r });
  for (let i = 1; i < side; i++) ring.push({ dx: r, dy: -r + i });
  for (let i = 1; i < side; i++) ring.push({ dx: r - i, dy: r });
  for (let i = 1; i < side - 1; i++) ring.push({ dx: -r, dy: r - i });
  const tcx = Math.floor(tc.x / TS), tcy = Math.floor(tc.y / TS);
  const mcx = g.w / 2, mcy = g.h / 2;
  let gateIdx = 0, gd = 1e18;
  for (let i = 0; i < ring.length; i++) {
    const x = tcx + ring[i].dx, y = tcy + ring[i].dy;
    const d = (x - mcx) ** 2 + (y - mcy) ** 2;
    if (d < gd) { gd = d; gateIdx = i; }
  }
  st.wallT = g.time;
  if (!st.wallGate) {
    const t = ring[gateIdx];
    const tx = tcx + t.dx, ty = tcy + t.dy;
    if (g.canPlace(pid, 'gate', tx, ty) && g.canAfford(pid, g.buildingCost(pid, 'gate'))) {
      const builder = pickBuilder(g, pid, (tx + 0.5) * TS, (ty + 0.5) * TS);
      if (g.act(pid, { type: 'place', btype: 'gate', tx, ty, builders: builder ? [builder] : [], silent: true })) st.wallGate = true;
    }
    return;
  }
  let placed = 0;
  let guard = 0;
  while (placed < 4 && guard++ < per) {
    if (st.wallIdx >= per) { st.wallIdx = 0; break; }
    const idx = st.wallIdx++;
    if (idx === gateIdx) continue;
    const t = ring[idx];
    const tx = tcx + t.dx, ty = tcy + t.dy;
    if (!g.canPlace(pid, 'palisade', tx, ty)) continue;
    if (!g.canAfford(pid, g.buildingCost(pid, 'palisade'))) break;
    const builder = pickBuilder(g, pid, (tx + 0.5) * TS, (ty + 0.5) * TS);
    if (g.act(pid, { type: 'place', btype: 'palisade', tx, ty, builders: builder ? [builder] : [], silent: true })) placed++;
  }
  void pers;
}

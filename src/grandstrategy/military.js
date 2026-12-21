// Grand Strategy military: recruitment, province-graph movement, fleets, supply, battles, occupation and frontlines.
import { GS_TERRAINS, GS_TEMPLATES, GS_TEMPLATE_BY_ID, GS_BUILDING_BY_ID, GS_GENERAL_TRAITS } from './data_world.js';
import { GS_TECH_BY_ID, GS_DOCTRINES } from './data_politics.js';
import {
  getCountry, getProvince, countryProvinces, areAtWar, warBetween, haveMilitaryAccess, addHistory, notify, effectiveModifiers,
  clampNum, dateKey, formatDate, provinceWeather, seasonIndex, nextRandom, hashStr, countryScore, addProvinceHistory,
} from './state.js';
import { canPayCost, payCost, marketPrice, addResource } from './economy.js';
import { recomputeWarScore, updateWarScores, declareWar } from './diplomacy.js';

export function templateCost(templateId, mods = {}) {
  const tpl = GS_TEMPLATE_BY_ID[templateId] || GS_TEMPLATES[1];
  let regs = 0; for (const v of Object.values(tpl.units)) regs += v;
  const gold = Math.round(regs * tpl.costPerReg * (1 - Math.min(0.2, (mods.devDiscount || 0) * 0.5)));
  return { gold, food: regs * 6, manpower: regs * 420, regiments: regs };
}
export function findGeneral(state, cid, id) { return (state.countries[cid]?.generals || []).find(g => g.id === id) || null; }
export function setDoctrine(state, cid, doctrineId, silent = false) {
  const c = getCountry(state, cid);
  if (!c) return { ok: false, reason: 'Unknown realm.' };
  const def = GS_DOCTRINES[doctrineId];
  if (!def) return { ok: false, reason: 'Unknown military doctrine.' };
  if (c.doctrine === doctrineId) return { ok: false, reason: 'That doctrine is already in force.' };
  if (c.lastDoctrineChange != null && state.dayCount - c.lastDoctrineChange < 180) return { ok: false, reason: 'A new doctrine needs 180 days to take hold.' };
  const cost = def.cost || { influence: 10 };
  if (!canPayCost(c, cost)) return { ok: false, reason: 'Not enough influence.' };
  payCost(state, c, cost);
  const old = c.doctrine;
  c.doctrine = doctrineId; c.lastDoctrineChange = state.dayCount;
  c.stability = clampNum(c.stability - 1, 0, 100);
  addHistory(state, { type: 'military', countryId: cid, text: `${c.name} adopted the ${def.name} doctrine${old ? ' in place of ' + (GS_DOCTRINES[old]?.name || old) : ''}.`, importance: 2, key: old ? 'history.doctrineReplace' : 'history.doctrine', vars: { country: c.name, doctrine: def.name, previous: old ? (GS_DOCTRINES[old]?.name || old) : '' } });
  if (!silent) notify(state, cid, 'info', `Military doctrine: ${def.name}.`, { key: 'notify.doctrine', vars: { doctrine: def.name } });
  return { ok: true, doctrine: doctrineId, cost };
}
export function gainGeneralExperience(state, cid, gen, amount, won = false) {
  if (!gen) return null;
  gen.experience = Math.min(100, (gen.experience || 0) + amount);
  if (gen.skillUps == null) gen.skillUps = Math.floor(Math.max(0, (gen.experience || 0) - amount) / 25);
  const ups = Math.floor(gen.experience / 25);
  if (ups > gen.skillUps) {
    gen.skill = Math.min(9, (gen.skill || 3) + (ups - gen.skillUps));
    gen.skillUps = ups;
    gen.battles = (gen.battles || 0) + 1;
    if (gen.battles === 2 && gen.traits && gen.traits.length < 2) {
      const extra = pickGeneralTrait(gen);
      if (extra) gen.traits.push(extra);
    }
    addHistory(state, { type: 'military', countryId: cid, text: `General ${gen.name} grew in skill (${gen.skill}) after ${won ? 'victory' : 'hard fighting'}.`, importance: 1, key: 'history.generalSkill', vars: { general: gen.name, skill: gen.skill } });
    notify(state, cid, 'good', `${gen.name} gained a skill level in command.`, { key: 'notify.generalSkill', vars: { general: gen.name } });
  } else {
    gen.battles = (gen.battles || 0) + 1;
  }
  return gen;
}
function pickGeneralTrait(gen) {
  const pool = GS_GENERAL_TRAITS.filter(t => !(gen.traits || []).includes(t));
  return pool.length ? pool[Math.abs(Math.round((gen.experience || 0) + (gen.skill || 0) * 7)) % pool.length] : null;
}

export function recruitArmy(state, cid, provinceId, templateId = 'balanced', generalId = null, silent = false) {
  const c = getCountry(state, cid); if (!c) return { ok: false, reason: 'Unknown realm.' };
  const tpl = GS_TEMPLATE_BY_ID[templateId]; if (!tpl) return { ok: false, reason: 'Unknown army template.' };
  if (tpl.requiresTech && !c.techs[tpl.requiresTech]) return { ok: false, reason: 'Required technology is missing.' };
  const p = getProvince(state, provinceId);
  if (!p) return { ok: false, reason: 'Unknown province.' };
  if (p.owner !== cid && p.controller !== cid) return { ok: false, reason: 'You can only recruit in your own or controlled provinces.' };
  if (p.controller !== p.owner) return { ok: false, reason: 'A province under occupation cannot recruit.' };
  const mods = effectiveModifiers(state, cid);
  const cost = templateCost(templateId, mods);
  if (!canPayCost(c, cost)) return { ok: false, reason: 'Not enough gold, food or manpower.' };
  if (p.population < cost.regiments * 180) return { ok: false, reason: 'The province has too few people to recruit.' };
  payCost(state, c, cost);
  p.population -= cost.regiments * 180;
  const id = 'A' + (state.nextId.army++);
  let total = 0; const units = {};
  for (const [k, v] of Object.entries(tpl.units)) { if (v > 0) { units[k] = v; total += v; } }
  const num = state.armies.filter(a => a.country === cid).length + 1;
  const army = {
    id, name: `${num}. Army`, country: cid, province: provinceId, template: tpl.id, units, strength: total, maxStrength: total,
    org: 62, morale: 68, experience: 0, readiness: 62, supply: 70, general: null, order: null, moveProgress: 0, field: false,
    stance: 'balanced', supplyNeed: total * 0.8, created: dateKey(state.date), battleId: null, frontlineId: null,
    equipment: 68,
  };
  state.armies.push(army);
  if (generalId) assignGeneral(state, cid, army.id, generalId);
  addHistory(state, { type: 'military', countryId: cid, text: `${c.name} raised the ${army.name} (${total} regiments) in ${p.name}.`, importance: 1, key: 'history.armyRaised', vars: { country: c.name, army: army.name, regiments: total, province: p.name } });
  if (!silent) notify(state, cid, 'info', `${army.name} mustered in ${p.name}.`, { key: 'notify.armyRaised', vars: { army: army.name, province: p.name } });
  return { ok: true, army, cost };
}
export function assignGeneral(state, cid, armyId, generalId) {
  const c = getCountry(state, cid); if (!c) return { ok: false, reason: 'Unknown realm.' };
  const army = state.armies.find(a => a.id === armyId && a.country === cid);
  if (!army) return { ok: false, reason: 'Army not found.' };
  if (generalId) {
    const gen = findGeneral(state, cid, generalId);
    if (!gen) return { ok: false, reason: 'General not found.' };
    if (gen.assignedArmy && gen.assignedArmy !== army.id) return { ok: false, reason: 'That general already commands another army.' };
    if (army.general && army.general !== generalId) { const old = findGeneral(state, cid, army.general); if (old && old.assignedArmy === army.id) old.assignedArmy = null; }
    gen.assignedArmy = army.id; army.general = gen.id;
  } else {
    if (army.general) { const old = findGeneral(state, cid, army.general); if (old && old.assignedArmy === army.id) old.assignedArmy = null; }
    army.general = null;
  }
  return { ok: true, army };
}
export function disbandArmy(state, cid, armyId) {
  const idx = state.armies.findIndex(a => a.id === armyId && a.country === cid);
  if (idx < 0) return { ok: false, reason: 'Army not found.' };
  const army = state.armies[idx];
  if (army.battleId) return { ok: false, reason: 'Cannot disband an army in battle.' };
  if (army.general) { const g = findGeneral(state, cid, army.general); if (g && g.assignedArmy === army.id) g.assignedArmy = null; }
  state.armies.splice(idx, 1);
  return { ok: true };
}

// ------------------------------------------------------------------ access and movement
export function canEnterProvince(state, cid, p) {
  if (!p) return false;
  if (p.owner === cid || p.controller === cid) return true;
  if (areAtWar(state, cid, p.owner) || areAtWar(state, cid, p.controller)) return true;
  if (haveMilitaryAccess(state, cid, p.owner)) return true;
  if (p.controller !== p.owner && haveMilitaryAccess(state, cid, p.controller)) return true;
  return false;
}
function fleetForSeaCrossing(state, cid, provinceId, army) {
  const need = Math.ceil(army.strength / 2);
  return state.fleets.find(f => f.country === cid && f.province === provinceId && f.transports >= need && f.org > 15) || null;
}
export function findArmyPath(state, cid, army, fromId, toId) {
  const w = state.world;
  const fromGeo = w.provinces.find(p => p.id === fromId), toGeo = w.provinces.find(p => p.id === toId);
  if (!fromGeo || !toGeo) return null;
  const seaFleet = fleetForSeaCrossing(state, cid, fromId, army);
  const fromStep = (geo, viaSea) => {
    const q = state.provinces[geo.id];
    if (!canEnterProvince(state, cid, q)) return false;
    if (viaSea) return !!(seaFleet && geo.coastal);
    return true;
  };
  const prev = new Map([[fromId, null]]);
  const via = new Map();
  const q = [fromId];
  for (let qi = 0; qi < q.length; qi++) {
    const cur = q[qi];
    if (cur === toId) break;
    const geo = w.provinces.find(p => p.id === cur);
    if (!geo) continue;
    for (const nb of geo.neighbors) {
      const ng = w.provinces[nb]; if (!ng || prev.has(ng.id)) continue;
      if (!fromStep(ng, false)) continue;
      prev.set(ng.id, cur); via.set(ng.id, false); q.push(ng.id);
    }
    if (seaFleet) {
      for (const nb of geo.seaNeighbors) {
        const ng = w.provinces[nb]; if (!ng || prev.has(ng.id)) continue;
        if (!fromStep(ng, true)) continue;
        prev.set(ng.id, cur); via.set(ng.id, true); q.push(ng.id);
      }
    }
  }
  if (!prev.has(toId)) return null;
  const path = [];
  let cur = toId;
  while (cur !== fromId) {
    path.push({ to: cur, viaSea: via.get(cur) });
    cur = prev.get(cur);
  }
  path.reverse();
  if (path.some(s => s.viaSea) && !seaFleet) return null;
  return { steps: path, fleetId: seaFleet && path.some(s => s.viaSea) ? seaFleet.id : null };
}
function stepDays(state, cid, army, toId, viaSea) {
  if (viaSea) return 12;
  const def = state.world.provinces.find(p => p.id === toId);
  const ter = GS_TERRAINS[def?.terrain] || GS_TERRAINS.plains;
  const tpl = GS_TEMPLATE_BY_ID[army.template] || GS_TEMPLATES[1];
  const mods = effectiveModifiers(state, cid);
  const base = toId && ter.elevation > 0.6 ? 7 : ter.elevation > 0.35 ? 5 : 4;
  const geo = state.world.provinces.find(p => p.id === toId);
  const weather = provinceWeather(state, geo?.lat || 50, geo?.lon || 10, seasonIndex(state.date));
  const weatherSlow = weather === 'Snow' ? 0.3 : (weather === 'Cold' || weather === 'Storms' || weather === 'Rain') ? 0.12 : weather === 'Fog' ? 0.06 : 0;
  // Destination roads and bridges shorten the march; mountains, forests and bad weather still slow it.
  const destProv = toId ? state.provinces[toId] : null;
  const roadBonus = destProv ? 1 + (destProv.buildings?.road || 0) * 0.04 + (destProv.buildings?.bridge || 0) * 0.06 + Math.max(0, (destProv.infrastructure || 1) - 1) * 0.03 : 1;
  return base * (1 + weatherSlow) / (tpl.speed * (1 + (mods.marchSpeed || 0)) * Math.min(1.5, roadBonus));
}
export function orderArmyMove(state, cid, armyId, toId) {
  const army = state.armies.find(a => a.id === armyId && a.country === cid);
  if (!army) return { ok: false, reason: 'Army not found.' };
  if (army.battleId) return { ok: false, reason: 'The army is in battle.' };
  const to = getProvince(state, toId);
  if (!to) return { ok: false, reason: 'Unknown province.' };
  if (army.province === toId) return { ok: false, reason: 'The army is already there.' };
  if (army.frontlineId) { army.frontlineId = null; }
  const res = findArmyPath(state, cid, army, army.province, toId);
  if (!res) return { ok: false, reason: 'No accessible route. Check borders, war status and transports.' };
  army.order = { type: 'move', target: toId, steps: res.steps, step: 0, progress: 0, days: stepDays(state, cid, army, res.steps[0].to, res.steps[0].viaSea), fleetId: res.fleetId };
  army.stance = 'marching';
  return { ok: true, order: army.order, path: res.steps };
}
export function stopArmy(state, cid, armyId) {
  const army = state.armies.find(a => a.id === armyId && a.country === cid);
  if (!army) return { ok: false, reason: 'Army not found.' };
  army.order = null; army.moveProgress = 0; army.stance = 'balanced';
  return { ok: true };
}

// ------------------------------------------------------------------ battles and occupation
export function occupyProvince(state, cid, p, silent = false) {
  const country = getCountry(state, cid);
  if (!country || !p) return false;
  if (p.controller === cid) return false;
  const old = p.controller;
  p.controller = cid;
  p.occupiedSince = p.owner === cid ? null : state.dayCount;
  p.controlSince = state.dayCount;
  addProvinceHistory(state, p, p.owner === cid ? 'liberation' : 'occupation', p.owner === cid ? `${country.name} retook ${p.name}.` : `${country.name} occupied ${p.name}.`, p.owner === cid ? { key: 'province.retaken', vars: { country: country.name, province: p.name } } : { key: 'province.occupied', vars: { country: country.name, province: p.name } });
  p.devastation = Math.min(100, (p.devastation || 0) + (p.owner === cid ? 0 : 8));
  p.stability = clampNum(p.stability - (p.owner === cid ? 0 : 8), 0, 100);
  if (p.owner !== cid) {
    const owner = getCountry(state, p.owner);
    if (owner) owner.stability = clampNum(owner.stability - (p.capital ? 2.5 : 0.5), 0, 100);
    addHistory(state, { type: 'occupation', countryId: cid, text: `${country.name} occupied ${p.name}${p.owner !== cid ? ' (' + (owner?.name || p.owner) + ')' : ''}.`, importance: p.capital ? 3 : 2, key: p.owner !== cid ? 'history.occupiedFrom' : 'history.occupied', vars: { country: country.name, province: p.name, owner: owner?.name || p.owner } });
    notify(state, p.owner, 'warn', `${country.name} occupied ${p.name}.`, { key: 'notify.occupiedEnemy', vars: { country: country.name, province: p.name } });
    if (state.playerId === cid && !silent) notify(state, cid, 'good', `Your army occupied ${p.name}.`, { key: 'notify.occupiedSelf', vars: { province: p.name } });
  } else {
    addHistory(state, { type: 'liberation', countryId: cid, text: `${country.name} retook ${p.name}.`, importance: p.capital ? 3 : 2, key: 'history.retaken', vars: { country: country.name, province: p.name } });
    notify(state, old, 'warn', `${country.name} retook ${p.name}.`, { key: 'notify.retaken', vars: { country: country.name, province: p.name } });
  }
  for (const war of state.wars) if (!war.ended) recomputeWarScore(state, war);
  return true;
}
export function beginBattle(state, provinceId, sideA, sideB) {
  const p = getProvince(state, provinceId);
  if (!p || !sideA.length || !sideB.length) return null;
  const existing = state.battles.find(b => b.province === provinceId && b.status === 'active');
  if (existing) {
    for (const a of [...sideA, ...sideB]) if (!existing.armies.includes(a.id)) { existing.armies.push(a.id); existing.sideOf[a.id] = sideA.includes(a) ? 'A' : 'B'; a.battleId = existing.id; }
    return existing;
  }
  const battle = {
    id: 'B' + (state.nextId.battle++), province: provinceId, day: 0, startDay: state.dayCount, startDate: formatDate(state.date),
    status: 'active', armies: [], sideOf: {}, leadA: sideA[0].country, leadB: sideB[0].country,
    casualtiesA: 0, casualtiesB: 0, initialA: sideA.reduce((n, a) => n + a.strength, 0), initialB: sideB.reduce((n, a) => n + a.strength, 0),
    powerA: 0, powerB: 0, progress: 0, log: [], winner: null,
  };
  for (const a of sideA) { battle.armies.push(a.id); battle.sideOf[a.id] = 'A'; a.battleId = battle.id; a.order = null; a.stance = 'fighting'; }
  for (const a of sideB) { battle.armies.push(a.id); battle.sideOf[a.id] = 'B'; a.battleId = battle.id; a.order = null; a.stance = 'fighting'; }
  state.battles.push(battle);
  addHistory(state, { type: 'battle', countryId: battle.leadA, text: `Battle of ${p.name} began between ${getCountry(state, battle.leadA)?.name} and ${getCountry(state, battle.leadB)?.name}.`, importance: 2, key: 'history.battleStart', vars: { province: p.name, a: getCountry(state, battle.leadA)?.name, b: getCountry(state, battle.leadB)?.name } });
  if (state.playerId === battle.leadA || state.playerId === battle.leadB) notify(state, state.playerId, 'battle', `Battle in ${p.name}!`, { key: 'notify.battleStart', vars: { province: p.name } });
  return battle;
}
export function armiesInProvince(state, provinceId) { return state.armies.filter(a => a.province === provinceId && !a.battleId && a.strength > 0.1); }
export function beginBattleIfNeeded(state, p, moverCountry) {
  if (p.battleId) return null;
  const here = armiesInProvince(state, p.id);
  if (!here.length) return null;
  const enemies = here.filter(a => a.country !== moverCountry && (areAtWar(state, a.country, moverCountry) || (a.country === p.controller && areAtWar(state, moverCountry, p.controller))));
  const friends = here.filter(a => a.country === moverCountry || !enemies.some(e => areAtWar(state, a.country, e.country)) && a.country === p.controller);
  const attackers = here.filter(a => a.country === moverCountry);
  if (!enemies.length || !attackers.length) return null;
  const sideA = here.filter(a => a.country === moverCountry || enemies.some(e => areAtWar(state, a.country, e.country)));
  const sideB = here.filter(a => !sideA.includes(a));
  if (!sideB.length) return null;
  return beginBattle(state, p.id, sideA, sideB);
}
function armyPower(state, army, isDefender, terrain, fort, p) {
  if (!army || army.strength <= 0.1) return 0;
  const tpl = GS_TEMPLATE_BY_ID[army.template] || GS_TEMPLATES[1];
  const c = getCountry(state, army.country);
  const mods = c ? effectiveModifiers(state, army.country) : {};
  const gen = army.general ? findGeneral(state, army.country, army.general) : null;
  const unitMix = tpl.attack || 1;
  let pow = army.strength * (isDefender ? (tpl.defense || 1) : (tpl.attack || 1) * 1.03);
  pow *= 0.35 + clampNum(army.org, 0, 100) / 100 * 0.9;
  pow *= 0.35 + clampNum(army.morale, 0, 100) / 100 * 0.9;
  pow *= 0.55 + clampNum(army.readiness, 0, 100) / 100 * 0.6;
  pow *= 0.55 + clampNum(army.supply, 0, 100) / 100 * 0.6;
  pow *= 1 + (army.experience || 0) / 300 + (gen ? gen.skill * 0.055 : 0);
  pow *= 0.7 + clampNum(army.equipment ?? 70, 0, 100) / 100 * 0.45;
  if (gen && gen.traits) {
    if (gen.traits.includes('Aggressive') && !isDefender) pow *= 1.07;
    if (gen.traits.includes('Defensive') && isDefender) pow *= 1.08;
    if (gen.traits.includes('Organized')) pow *= 1.05;
    if (gen.traits.includes('Logistics-focused')) pow *= 1 + (army.supply > 60 ? 0.04 : 0);
    if (gen.traits.includes('Cautious') && isDefender) pow *= 1.04;
    if (gen.traits.includes('Bold') && !isDefender) pow *= 1.04;
  }
  pow *= 1 + (isDefender ? (mods.armyDef || 0) : (mods.armyAtk || 0));
  if (isDefender) pow *= (terrain.defense || 1) * (1 + (fort || 0) * 0.045) * (1 + (p.defenseBonus || 0)) * (p.controller === p.owner ? 1 : 0.95);
  else pow *= 1 + (terrain.attack || 0);
  const geo = state.world.provinces.find(g => g.id === p.id);
  const weather = provinceWeather(state, geo?.lat || 50, geo?.lon || 10, seasonIndex(state.date));
  if (!isDefender) {
    if (weather === 'Snow' || weather === 'Cold') pow *= 0.93;
    else if (weather === 'Rain' || weather === 'Fog') pow *= 0.96;
    else if (weather === 'Storms') pow *= 0.9;
  }
  return pow;
}
function sideTotal(state, battle, side) {
  return state.armies.filter(a => battle.sideOf[a.id] === side && a.strength > 0.1).reduce((n, a) => n + a.strength, 0);
}

export function processBattles(state) {
  for (const battle of state.battles.slice()) {
    if (battle.status !== 'active') continue;
    const p = getProvince(state, battle.province); if (!p) { battle.status = 'finished'; continue; }
    const terrain = GS_TERRAINS[p.terrain] || GS_TERRAINS.plains;
    const inA = state.armies.filter(a => battle.sideOf[a.id] === 'A' && a.strength > 0.1);
    const inB = state.armies.filter(a => battle.sideOf[a.id] === 'B' && a.strength > 0.1);
    if (!inA.length || !inB.length) { finishBattle(state, battle, inA.length ? 'A' : 'B'); continue; }
    const defenderIsB = p.controller === battle.leadB || inB.some(a => a.country === p.controller);
    let powA = 0, powB = 0;
    for (const a of inA) powA += armyPower(state, a, !defenderIsB, terrain, p.fortification, p);
    for (const a of inB) powB += armyPower(state, a, defenderIsB, terrain, p.fortification, p);
    // Local militia and garrison support the side that controls the province.
    const militia = 1.2 + p.fortification * 1.2 + p.population / 90000;
    if (p.controller === battle.leadB || inB.some(a => a.country === p.controller)) powB += militia; else powA += militia * 0.5;
    const tact = 0.93 + (hashStr(battle.id + '|' + battle.day + '|' + state.seed, 31) % 140) / 1000;
    powA *= tact; powB *= 1.11 - tact / 2;
    battle.day++;
    battle.powerA = powA; battle.powerB = powB;
    const intensity = 0.026 + Math.min(0.02, battle.day / 6000);
    const lossA = clampNum(intensity * (0.45 + powB / Math.max(1, powA) * 0.55), 0.008, 0.22) * (inA.reduce((n, a) => n + a.strength, 0) / Math.max(1, inA.length));
    const lossB = clampNum(intensity * (0.45 + powA / Math.max(1, powB) * 0.55), 0.008, 0.22) * (inB.reduce((n, a) => n + a.strength, 0) / Math.max(1, inB.length));
    applyBattleLosses(state, battle, inA, lossA, powA > powB);
    applyBattleLosses(state, battle, inB, lossB, powB >= powA);
    battle.casualtiesA += lossA * inA.length; battle.casualtiesB += lossB * inB.length;
    battle.progress = clampNum(((battle.initialA - sideTotal(state, battle, 'A')) - (battle.initialB - sideTotal(state, battle, 'B'))) / Math.max(1, battle.initialA + battle.initialB) * 200, -100, 100);
    if (battle.day === 1 || battle.day % 5 === 0) {
      battle.log.push({ day: battle.day, date: formatDate(state.date), text: `Day ${battle.day}: ${Math.round(powA)} vs ${Math.round(powB)} strength.` });
      if (battle.log.length > 40) battle.log.shift();
    }
    // Retreat broken armies; destroyed armies are removed.
    for (const a of [...inA, ...inB]) {
      if (a.strength <= 0.18) { destroyArmy(state, a, battle); continue; }
      if (a.org < 16 || a.morale < 20) retreatArmy(state, battle, a);
    }
    const remA = state.armies.filter(a => battle.sideOf[a.id] === 'A' && a.strength > 0.1);
    const remB = state.armies.filter(a => battle.sideOf[a.id] === 'B' && a.strength > 0.1);
    if (!remA.length || !remB.length) finishBattle(state, battle, remA.length && !remB.length ? 'A' : !remA.length && remB.length ? 'B' : (powA >= powB ? 'A' : 'B'));
    else if (battle.day > 160) finishBattle(state, battle, powA >= powB ? 'A' : 'B');
  }
}
function applyBattleLosses(state, battle, armies, lossPerArmy, winner) {
  for (const a of armies) {
    const loss = Math.min(a.strength - 0.05, lossPerArmy * (0.75 + (hashStr(a.id + battle.day, 7) % 50) / 100));
    if (loss > 0) { a.strength = Math.max(0, a.strength - loss); a.maxStrength = Math.max(a.maxStrength, a.strength); }
    a.org = clampNum(a.org - (winner ? 2.2 : 5.5) * (0.8 + (hashStr(a.id + '|' + battle.id + '|' + battle.day, 13) % 50) / 100), 0, 100);
    a.morale = clampNum(a.morale - (winner ? 1.3 : 3.6), 0, 100);
    a.readiness = clampNum(a.readiness - 1.1, 0, 100);
    a.experience = Math.min(100, (a.experience || 0) + 0.06);
    a.equipment = clampNum((a.equipment ?? 70) - 0.18, 10, 100);
    // Replacements keep a damaged regiment in the line while supply holds.
    a.units = a.units || {};
  }
}
function retreatArmy(state, battle, a) {
  a.battleId = null; a.stance = 'retreating';
  battle.armies = battle.armies.filter(id => id !== a.id);
  const p = getProvince(state, battle.province);
  const geo = state.world.provinces.find(x => x.id === battle.province);
  const dests = (geo ? geo.neighbors : []).map(i => state.world.provinces[i]?.id).filter(id => id && canEnterProvince(state, a.country, getProvince(state, id)))
    .sort((x, y) => (areAtWar(state, a.country, state.provinces[y].controller) ? 1 : 0) - (areAtWar(state, a.country, state.provinces[x].controller) ? 1 : 0) || state.provinces[y].stability - state.provinces[x].stability);
  if (dests.length) a.province = dests[0];
  else { a.strength = Math.max(0.1, a.strength * 0.55); }
  a.org = Math.max(a.org, 22); a.morale = Math.max(a.morale, 26);
  battle.log.push({ day: battle.day, date: formatDate(state.date), text: `${getCountry(state, a.country)?.name || a.country}'s ${a.name} retreated${dests.length ? ' to ' + getProvince(state, a.province)?.name : ' in disorder'}.` });
  void p;
}
function destroyArmy(state, a, battle) {
  battle.armies = battle.armies.filter(id => id !== a.id);
  battle.sideOf[a.id] = null;
  a.battleId = null; a.destroyed = true;
  if (a.general) { const g = findGeneral(state, a.country, a.general); if (g && g.assignedArmy === a.id) g.assignedArmy = null; }
  state.armies = state.armies.filter(x => x !== a);
  addHistory(state, { type: 'battle', countryId: a.country, text: `${getCountry(state, a.country)?.name}'s ${a.name} was destroyed in battle.`, importance: 2, key: 'history.armyDestroyed', vars: { country: getCountry(state, a.country)?.name, army: a.name } });
}
function finishBattle(state, battle, winnerSide) {
  if (battle.status !== 'active') return;
  battle.status = 'finished'; battle.winner = winnerSide; battle.endDay = state.dayCount; battle.endDate = formatDate(state.date);
  const p = getProvince(state, battle.province);
  const winners = state.armies.filter(a => battle.sideOf[a.id] === winnerSide);
  const losers = state.armies.filter(a => battle.sideOf[a.id] !== winnerSide && battle.sideOf[a.id] && a.strength > 0.1);
  for (const a of [...winners, ...losers]) {
    if (!a.general) continue;
    const gen = findGeneral(state, a.country, a.general);
    if (gen) gainGeneralExperience(state, a.country, gen, winners.includes(a) ? 9 : 5, winners.includes(a));
  }
  for (const a of [...winners, ...losers]) { a.battleId = null; a.stance = 'balanced'; a.org = Math.max(25, a.org); if (a.morale < 25) a.morale = 25; }
  for (const a of losers) retreatArmy(state, battle, a);
  const lead = winnerSide === 'A' ? battle.leadA : battle.leadB;
  if (p) {
    const winCountry = lead;
    if (winnerSide === 'A' && p.controller !== winCountry && (areAtWar(state, winCountry, p.controller) || p.controller === p.owner)) {
      occupyProvince(state, winCountry, p);
    }
    p.stability = clampNum(p.stability + (winnerSide === 'B' && p.controller === lead ? 3 : 0), 0, 100);
  }
  for (const war of state.wars) {
    if (war.ended) continue;
    if (war.attackers.includes(lead) || war.defenders.includes(lead)) {
      if (war.attackers.includes(lead)) war.battleA = (war.battleA || 0) + 1; else war.battleD = (war.battleD || 0) + 1;
      recomputeWarScore(state, war);
    }
  }
  for (const a of [...winners, ...losers]) {
    const c = getCountry(state, a.country); if (c) c.warExhaustion = clampNum(c.warExhaustion + (winners.includes(a) ? 0.2 : 0.6), 0, 100);
  }
  const report = {
    id: battle.id, province: battle.province, provinceName: p?.name || battle.province, startDate: battle.startDate, endDate: battle.endDate, days: battle.day,
    winner: lead, winnerName: getCountry(state, lead)?.name || lead, loser: winnerSide === 'A' ? battle.leadB : battle.leadA,
    loserName: getCountry(state, winnerSide === 'A' ? battle.leadB : battle.leadA)?.name || '', casualtiesA: Math.round(battle.casualtiesA * 500), casualtiesB: Math.round(battle.casualtiesB * 500),
    log: battle.log.slice(-8), winnerSide,
  };
  state.battleReports.push(report);
  if (state.battleReports.length > 200) state.battleReports.shift();
  addHistory(state, { type: 'battle', countryId: lead, text: `Battle of ${p?.name || battle.province} ended: ${getCountry(state, lead)?.name || lead} was victorious.`, importance: 2, key: 'history.battleEnd', vars: { province: p?.name || battle.province, winner: getCountry(state, lead)?.name || lead } });
  if (state.playerId === lead) notify(state, state.playerId, 'good', `Victory at ${p?.name || battle.province}!`, { key: 'notify.victoryBattle', vars: { province: p?.name || battle.province } });
  else if (state.playerId === (winnerSide === 'A' ? battle.leadB : battle.leadA)) notify(state, state.playerId, 'warn', `Defeat at ${p?.name || battle.province}.`, { key: 'notify.defeatBattle', vars: { province: p?.name || battle.province } });
  updateWarScores(state);
}

// ------------------------------------------------------------------ daily movement, supply and battles
export function processArmyMovement(state) {
  for (const army of state.armies.slice()) {
    if (army.battleId || !army.order || army.order.type !== 'move') continue;
    const c = getCountry(state, army.country);
    if (!c) continue;
    const order = army.order;
    if (!order.steps || order.step >= order.steps.length) { army.order = null; army.stance = 'balanced'; continue; }
    const next = order.steps[order.step];
    const p = getProvince(state, next.to);
    if (!p || !canEnterProvince(state, army.country, p)) { army.order = null; army.stance = 'balanced'; notify(state, army.country, 'warn', `${army.name} cannot enter ${p?.name || 'the destination'}.`, { key: 'notify.cannotEnter', vars: { army: army.name, destination: p?.name || 'the destination' } }); continue; }
    order.progress += 1;
    if (order.progress < order.days) continue;
    // Arrive in the next province.
    order.progress = 0; order.step++;
    army.province = next.to;
    if (next.viaSea && order.fleetId) {
      const fleet = state.fleets.find(f => f.id === order.fleetId && f.country === army.country);
      if (fleet) { fleet.province = next.to; fleet.order = null; fleet.org = Math.max(20, fleet.org - 8); }
    }
    const dest = getProvince(state, army.province);
    if (!dest) { army.order = null; continue; }
    // Hostile armies defend the province.
    const battle = beginBattleIfNeeded(state, dest, army.country);
    if (battle) { army.order = null; continue; }
    // An enemy-controlled province is occupied on arrival. Ownership stays unchanged until peace.
    if (dest.controller !== army.country && (areAtWar(state, army.country, dest.controller) || areAtWar(state, army.country, dest.owner))) {
      occupyProvince(state, army.country, dest);
    }
    if (order.step >= order.steps.length) {
      army.order = null; army.stance = 'balanced';
      if (dest.controller === army.country) {
        if (state.playerId === army.country) notify(state, army.country, 'info', `${army.name} arrived in ${dest.name}.`, { key: 'notify.arrived', vars: { army: army.name, province: dest.name } });
      }
    } else {
      const nxt = order.steps[order.step];
      order.days = stepDays(state, army.country, army, nxt.to, nxt.viaSea);
    }
  }
}

export function processArmyUpkeepAndSupply(state) {
  // Supply demand and capacity per province.
  for (const p of Object.values(state.provinces)) {
    const here = state.armies.filter(a => a.province === p.id && a.strength > 0.1);
    const geo = state.world.provinces.find(g => g.id === p.id);
    const ter = GS_TERRAINS[geo?.terrain || p.terrain] || GS_TERRAINS.plains;
    const owner = getCountry(state, p.owner);
    const ownerTechs = owner?.techs || {};
    const mods = owner ? effectiveModifiers(state, p.owner) : {};
    const weather = provinceWeather(state, geo?.lat || 50, geo?.lon || 10, seasonIndex(state.date));
    const wf = weather === 'Snow' || weather === 'Cold' ? 0.88 : weather === 'Storms' || weather === 'Rain' ? 0.92 : 1;
    const cap = (p.supplyCapacity + 3 * (ter.supply || 1)) * (1 + (mods.supplyMult || 0)) * (p.controller === p.owner ? 1 : 0.65) * wf;
    let demand = 0; for (const a of here) demand += a.supplyNeed || a.strength * 0.8;
    const ratio = demand > 0 ? clampNum(cap / demand, 0.15, 1.4) : 1;
    p.supplyRatio = ratio; p.supplyDemand = demand; p.supplyCap = cap;
    for (const a of here) {
      const target = clampNum(ratio * 100, 20, 100);
      a.supply = clampNum(a.supply + (target - a.supply) * 0.12, 0, 100);
      if (a.battleId) continue;
      const friendly = p.controller === a.country || haveMilitaryAccess(state, a.country, p.controller);
      if (a.supply < 45) {
        a.org = clampNum(a.org - 0.35, 5, 100); a.morale = clampNum(a.morale - 0.25, 5, 100); a.readiness = clampNum(a.readiness - 0.3, 10, 100);
        a.equipment = clampNum((a.equipment ?? 70) - 0.12, 10, 100);
      } else if (friendly && !a.order) {
        // Budget priority for the army raises drill, organisation recovery and equipment refits.
        const rec = Math.max(0.35, 1 + (mods.armyRecovery || 0));
        a.org = clampNum(a.org + 0.45 * rec, 0, 100); a.morale = clampNum(a.morale + 0.25 * rec, 0, 100); a.readiness = clampNum(a.readiness + 0.45 * rec, 0, 100);
        // Friendly depots and workshops replace worn weapons, harness and siege gear.
        const eqTarget = clampNum(55 + (mods.supplyMult || 0) * 40 + (ownerTechs.standing_companies ? 10 : 0) + (ownerTechs.blast_forges ? 8 : 0) + (mods.armyEquip || 0) * 25, 40, 100);
        // A shortage of tools or iron stops refits: worn equipment decays until imports or markets deliver goods.
        if ((a.equipment ?? 70) < eqTarget) {
          if (state.countries[a.country]?.equipmentShortage) a.equipment = clampNum((a.equipment ?? 70) - 0.02, 10, 100);
          else a.equipment = clampNum((a.equipment ?? 70) + 0.1 + Math.max(0, mods.armyEquip || 0) * 0.08, 0, 100);
        }
      } else if (a.order) {
        a.readiness = clampNum(a.readiness + 0.08, 0, 100);
      }
    }
  }
  // Fleets recover in friendly ports.
  for (const f of state.fleets) {
    if (f.order) continue;
    const p = getProvince(state, f.province);
    if (p && p.controller === f.country) { f.org = clampNum(f.org + 0.6, 0, 100); f.morale = clampNum(f.morale + 0.3, 0, 100); }
  }
}

export function updateMilitaryDay(state) {
  processArmyMovement(state);
  processArmyUpkeepAndSupply(state);
  processBattles(state);
  processFleets(state);
}

// ------------------------------------------------------------------ fleets and naval crossings
export function buildFleet(state, cid, provinceId, ships = 1, transports = 1) {
  const c = getCountry(state, cid); if (!c) return { ok: false, reason: 'Unknown realm.' };
  const p = getProvince(state, provinceId); if (!p) return { ok: false, reason: 'Unknown province.' };
  const geo = state.world.provinces.find(g => g.id === provinceId);
  if (!geo?.coastal) return { ok: false, reason: 'Only a coastal province can build ships.' };
  if ((p.buildings.port || 0) < 1) return { ok: false, reason: 'Build a harbour first.' };
  if (p.controller !== cid) return { ok: false, reason: 'You must control the port province.' };
  ships = Math.max(0, Math.min(10, Math.round(ships))); transports = Math.max(0, Math.min(6, Math.round(transports)));
  if (!ships && !transports) return { ok: false, reason: 'Choose at least one ship.' };
  const cost = { gold: ships * 70 + transports * 42, timber: ships * 25 + transports * 18 };
  if (!canPayCost(c, cost)) return { ok: false, reason: 'Not enough gold or timber.' };
  payCost(state, c, cost);
  const num = state.fleets.filter(f => f.country === cid).length + 1;
  const fleet = { id: 'F' + (state.nextId.fleet++), name: `${num}. Fleet`, country: cid, province: provinceId, ships, transports, admiral: null, org: 75, morale: 78, order: null, moveProgress: 0 };
  state.fleets.push(fleet);
  addHistory(state, { type: 'navy', countryId: cid, text: `${c.name} launched the ${fleet.name} at ${p.name}.`, importance: 1, key: 'history.fleetLaunched', vars: { country: c.name, fleet: fleet.name, province: p.name } });
  return { ok: true, fleet, cost };
}
export function moveFleet(state, cid, fleetId, targetId) {
  const fleet = state.fleets.find(f => f.id === fleetId && f.country === cid);
  if (!fleet) return { ok: false, reason: 'Fleet not found.' };
  if (fleet.order) return { ok: false, reason: 'The fleet is already sailing.' };
  const geo = state.world.provinces.find(g => g.id === fleet.province);
  const toGeo = state.world.provinces.find(g => g.id === targetId);
  if (!geo || !toGeo) return { ok: false, reason: 'Unknown province.' };
  if (fleet.province === targetId) return { ok: false, reason: 'The fleet is already there.' };
  if (!toGeo.coastal) return { ok: false, reason: 'A fleet can only anchor in a coastal province.' };
  // BFS over sea crossings only.
  const prev = new Map([[fleet.province, null]]); const q = [fleet.province];
  for (let qi = 0; qi < q.length; qi++) {
    const cur = q[qi]; if (cur === targetId) break;
    const cg = state.world.provinces.find(g => g.id === cur); if (!cg) continue;
    for (const nb of cg.seaNeighbors) { const ng = state.world.provinces[nb]; if (!ng || prev.has(ng.id)) continue; prev.set(ng.id, cur); q.push(ng.id); }
  }
  if (!prev.has(targetId)) return { ok: false, reason: 'No sea route to that coast.' };
  const path = []; let cur = targetId; while (cur !== fleet.province) { path.push(cur); cur = prev.get(cur); } path.reverse();
  fleet.order = { path, step: 0, progress: 0, days: 7 }; fleet.moveProgress = 0;
  return { ok: true, path };
}
export function processFleets(state) {
  for (const f of state.fleets) {
    if (!f.order) continue;
    f.order.progress += 1;
    if (f.order.progress < f.order.days) continue;
    f.order.progress = 0; f.order.step++;
    if (f.order.step >= f.order.path.length) { f.province = f.order.path[f.order.path.length - 1]; f.order = null; continue; }
    f.province = f.order.path[f.order.step - 1];
  }
}
export function assignAdmiral(state, cid, fleetId, admiralId) {
  const c = getCountry(state, cid); const f = state.fleets.find(x => x.id === fleetId && x.country === cid);
  if (!c || !f) return { ok: false, reason: 'Fleet not found.' };
  const adm = c.admirals.find(a => a.id === admiralId); if (!adm) return { ok: false, reason: 'Admiral not found.' };
  f.admiral = adm.id; adm.assignedFleet = f.id;
  return { ok: true };
}
export function canNavalInvade(state, cid, armyId, targetId) {
  const army = state.armies.find(a => a.id === armyId && a.country === cid); if (!army) return { ok: false, reason: 'Army not found.' };
  const src = state.world.provinces.find(g => g.id === army.province), dst = state.world.provinces.find(g => g.id === targetId);
  if (!src || !dst) return { ok: false, reason: 'Unknown province.' };
  if (!src.seaNeighbors.includes(dst.index)) return { ok: false, reason: 'Not a direct sea crossing.' };
  const fleet = fleetForSeaCrossing(state, cid, army.province, army);
  if (!fleet) return { ok: false, reason: 'No fleet with enough transports in the army province.' };
  const p = getProvince(state, targetId);
  if (!canEnterProvince(state, cid, p)) return { ok: false, reason: 'You cannot enter that province. Declare war or get military access.' };
  return { ok: true, fleet };
}

// ------------------------------------------------------------------ frontlines and army templates
export function createFrontline(state, cid, targetCountry, armyIds = [], stance = 'defend') {
  const c = getCountry(state, cid); const target = getCountry(state, targetCountry);
  if (!c || !target || cid === targetCountry) return { ok: false, reason: 'Choose another realm.' };
  const armies = state.armies.filter(a => a.country === cid && armyIds.includes(a.id));
  if (!armies.length) return { ok: false, reason: 'Select at least one army.' };
  const front = { id: 'FR' + (state.nextId.front++), country: cid, against: targetCountry, armies: armies.map(a => a.id), stance: stance === 'advance' ? 'advance' : 'defend', created: dateKey(state.date) };
  state.frontlines = state.frontlines || [];
  state.frontlines.push(front);
  for (const a of armies) a.frontlineId = front.id;
  return { ok: true, front };
}
export function deleteFrontline(state, cid, frontId) {
  const arr = state.frontlines || [];
  const front = arr.find(f => f.id === frontId && f.country === cid);
  if (!front) return { ok: false, reason: 'Frontline not found.' };
  state.frontlines = arr.filter(f => f !== front);
  for (const a of state.armies) if (a.frontlineId === frontId) a.frontlineId = null;
  return { ok: true };
}
export function assignArmyToFrontline(state, cid, armyId, frontId) {
  const arr = state.frontlines || [];
  const army = state.armies.find(a => a.id === armyId && a.country === cid);
  if (!army) return { ok: false, reason: 'Army not found.' };
  for (const f of arr) if (f.country === cid) f.armies = (f.armies || []).filter(id => id !== armyId);
  if (!frontId || frontId === 'none') { army.frontlineId = null; return { ok: true, frontlineId: null }; }
  const front = arr.find(f => f.id === frontId && f.country === cid);
  if (!front) return { ok: false, reason: 'Frontline not found.' };
  front.armies = front.armies || [];
  if (!front.armies.includes(armyId)) front.armies.push(armyId);
  army.frontlineId = front.id;
  return { ok: true, frontlineId: front.id };
}
export function armySummary(army) {
  if (!army) return '';
  const parts = Object.entries(army.units || {}).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`);
  return parts.join(', ');
}
export function provinceDefenseValue(state, p) {
  const ter = GS_TERRAINS[p.terrain] || GS_TERRAINS.plains;
  return Math.round((p.fortification * 2 + 2 + p.population / 50000) * ter.defense * 10) / 10;
}

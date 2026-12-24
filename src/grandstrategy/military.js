// Grand Strategy military: recruitment, province-graph movement, fleets, supply, battles, occupation and frontlines.
import { GS_TERRAINS, GS_TEMPLATES, GS_TEMPLATE_BY_ID, GS_BUILDING_BY_ID, GS_GENERAL_TRAITS } from './data_world.js';
import { GS_TECH_BY_ID, GS_DOCTRINES } from './data_politics.js';
import {
  getCountry, getProvince, countryProvinces, areAtWar, warBetween, haveMilitaryAccess, addHistory, notify, effectiveModifiers,
  clampNum, dateKey, formatDate, provinceWeather, seasonIndex, nextRandom, hashStr, countryScore, addProvinceHistory, priceLevel,
  isHumanSeat,
} from './state.js';
import { GS_GENERAL_ABILITIES } from './data_history.js';
import { canPayCost, payCost, marketPrice, addResource } from './economy.js';
import { recomputeWarScore, updateWarScores, declareWar } from './diplomacy.js';

export const SIEGE_PHASES = ['encirclement', 'bombardment', 'breach'];
export const SIEGE_PHASE_LABELS = { encirclement: 'Encirclement', bombardment: 'Bombardment', breach: 'Breach and assault' };
export const OCCUPATION_POLICY_IDS = ['lenient', 'measured', 'harsh'];

// Numeric general abilities from GS_GENERAL_ABILITIES: trait names carry real modifiers.
export function genAbility(gen, key) {
  if (!gen || !Array.isArray(gen.traits)) return 0;
  let total = 0;
  for (const tr of gen.traits) { const ab = GS_GENERAL_ABILITIES[tr]; if (ab && typeof ab[key] === 'number') total += ab[key]; }
  return total;
}
export function generalAbilities(gen) {
  if (!gen) return [];
  return (gen.traits || []).map(tr => ({ trait: tr, ...(GS_GENERAL_ABILITIES[tr] || { desc: '' }) }));
}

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
  amount = amount * (1 + genAbility(gen, 'xp'));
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
  cost.gold = Math.round(cost.gold * priceLevel(state));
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
  const gen = army.general ? findGeneral(state, cid, army.general) : null;
  const genSpeed = 1 + genAbility(gen, 'speed');
  return base * (1 + weatherSlow) / (tpl.speed * (1 + (mods.marchSpeed || 0)) * genSpeed * Math.min(1.5, roadBonus));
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
export function occupyProvince(state, cid, p, silent = false, opts = {}) {
  const country = getCountry(state, cid);
  if (!country || !p) return false;
  if (p.controller === cid) return false;
  const old = p.controller;
  p.controller = cid;
  p.occupiedSince = p.owner === cid ? null : state.dayCount;
  p.controlSince = state.dayCount;
  p.siege = null;
  p.entrenchment = 0;
  // A fresh occupation starts with a small garrison and little resistance; retaking own land clears it.
  p.resistance = p.owner === cid ? 0 : 10 + (p.culture !== country.culture ? 10 : 0);
  if (opts.siege) addHistory(state, { type: 'siege', countryId: cid, text: `The siege of ${p.name} ended: ${country.name} took the province by assault.`, importance: 3, key: 'history.siegeEnded', vars: { province: p.name, country: country.name } });
  addProvinceHistory(state, p, p.owner === cid ? 'liberation' : 'occupation', p.owner === cid ? `${country.name} retook ${p.name}.` : `${country.name} occupied ${p.name}.`, p.owner === cid ? { key: 'province.retaken', vars: { country: country.name, province: p.name } } : { key: 'province.occupied', vars: { country: country.name, province: p.name } });
  p.devastation = Math.min(100, (p.devastation || 0) + (p.owner === cid ? 0 : 8));
  p.stability = clampNum(p.stability - (p.owner === cid ? 0 : 8), 0, 100);
  if (p.owner !== cid) {
    const owner = getCountry(state, p.owner);
    if (owner) owner.stability = clampNum(owner.stability - (p.capital ? 2.5 : 0.5), 0, 100);
    addHistory(state, { type: 'occupation', countryId: cid, text: `${country.name} occupied ${p.name}${p.owner !== cid ? ' (' + (owner?.name || p.owner) + ')' : ''}.`, importance: p.capital ? 3 : 2, key: p.owner !== cid ? 'history.occupiedFrom' : 'history.occupied', vars: { country: country.name, province: p.name, owner: owner?.name || p.owner } });
    notify(state, p.owner, 'warn', `${country.name} occupied ${p.name}.`, { key: 'notify.occupiedEnemy', vars: { country: country.name, province: p.name } });
    if (isHumanSeat(state, cid) && !silent) notify(state, cid, 'good', `Your army occupied ${p.name}.`, { key: 'notify.occupiedSelf', vars: { province: p.name } });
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
  for (const seatId of [battle.leadA, battle.leadB]) if (isHumanSeat(state, seatId)) notify(state, seatId, 'battle', `Battle in ${p.name}!`, { key: 'notify.battleStart', vars: { province: p.name } });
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
    // General traits now carry real numeric abilities from GS_GENERAL_ABILITIES.
    const atk = genAbility(gen, 'attack'), def = genAbility(gen, 'defense');
    if (!isDefender && atk) pow *= 1 + atk;
    if (isDefender && def) pow *= 1 + def;
    if (gen.traits.includes('Logistics-focused') && army.supply > 60) pow *= 1 + (army.supply > 75 ? 0.04 : 0.02);
    if (gen.traits.includes('Organized')) pow *= 1.03;
  }
  pow *= 1 + (isDefender ? (mods.armyDef || 0) : (mods.armyAtk || 0));
  // 1.9.0: entrenchment, war exhaustion, a general's presence and cavalry remounts shape real combat power.
  if (isDefender) pow *= 1 + clampNum(p.entrenchment || 0, 0, 100) * 0.0018;
  if (c && (c.warExhaustion || 0) > 35) pow *= 1 - Math.min(0.18, ((c.warExhaustion || 0) - 35) * 0.0018);
  if (gen) pow *= 1 + clampNum(genAbility(gen, 'morale'), 0, 12) * 0.005;
  if (c && c.cavalryShortage && (tpl.cavalry || 0) > 0) pow *= 0.94;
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
    const gen = a.general ? findGeneral(state, a.country, a.general) : null;
    const traitLoss = 1 + Math.max(0, genAbility(gen, 'loss'));
    const loss = Math.min(a.strength - 0.05, lossPerArmy * traitLoss * (0.75 + (hashStr(a.id + battle.day, 7) % 50) / 100));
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
  a.battleId = null; a.stance = 'retreating'; a.shaken = state.dayCount;
  battle.armies = battle.armies.filter(id => id !== a.id);
  const p = getProvince(state, battle.province);
  const geo = state.world.provinces.find(x => x.id === battle.province);
  const dests = (geo ? geo.neighbors : []).map(i => state.world.provinces[i]?.id).filter(id => id && canEnterProvince(state, a.country, getProvince(state, id)))
    .sort((x, y) => (areAtWar(state, a.country, state.provinces[y].controller) ? 1 : 0) - (areAtWar(state, a.country, state.provinces[x].controller) ? 1 : 0) || state.provinces[y].stability - state.provinces[x].stability);
  if (dests.length) a.province = dests[0];
  else {
    const gen = a.general ? findGeneral(state, a.country, a.general) : null;
    const saved = clampNum(genAbility(gen, 'retreat'), 0, 0.4);
    a.strength = Math.max(0.1, a.strength * (0.55 + saved * 0.3));
  }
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
    const c = getCountry(state, a.country);
    const gen = a.general ? findGeneral(state, a.country, a.general) : null;
    const wear = Math.max(0.5, 1 + genAbility(gen, 'weariness'));
    if (c) c.warExhaustion = clampNum(c.warExhaustion + (winners.includes(a) ? 0.2 : 0.6) * wear, 0, 100);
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
  if (isHumanSeat(state, lead)) notify(state, lead, 'good', `Victory at ${p?.name || battle.province}!`, { key: 'notify.victoryBattle', vars: { province: p?.name || battle.province } });
  const defeatedLead = winnerSide === 'A' ? battle.leadB : battle.leadA;
  if (isHumanSeat(state, defeatedLead)) notify(state, defeatedLead, 'warn', `Defeat at ${p?.name || battle.province}.`, { key: 'notify.defeatBattle', vars: { province: p?.name || battle.province } });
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
    // Hostile provinces with fortifications must be besieged in phases; open provinces are occupied on arrival.
    if (dest.controller !== army.country && (areAtWar(state, army.country, dest.controller) || areAtWar(state, army.country, dest.owner))) {
      const fort = dest.fortification || 0;
      if (dest.siege && dest.siege.attacker === army.country) {
        // Another army of the same realm is already besieging here.
      } else if (dest.siege && dest.siege.attacker !== army.country) {
        // A third realm holds the siege; do not take the province by walking in.
      } else if (fort >= 1) {
        startSiege(state, army, dest);
        army.order = null; army.stance = 'siege';
        continue;
      } else {
        occupyProvince(state, army.country, dest);
      }
    }
    if (order.step >= order.steps.length) {
      army.order = null; army.stance = 'balanced';
      if (dest.controller === army.country) {
        if (isHumanSeat(state, army.country)) notify(state, army.country, 'info', `${army.name} arrived in ${dest.name}.`, { key: 'notify.arrived', vars: { army: army.name, province: dest.name } });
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
    // 1.9.0: roads, bridges and infrastructure carry supply forward; weather and occupation choke the flow.
    const infr = (p.infrastructure || 1) * 1.15 + (p.buildings?.road || 0) * 0.8 + (p.buildings?.bridge || 0) * 0.5;
    const cap = (p.supplyCapacity + 3 * (ter.supply || 1) + infr) * (1 + (mods.supplyMult || 0)) * (p.controller === p.owner ? 1 : 0.65) * wf;
    let demand = 0;
    for (const a of here) {
      const gen0 = a.general ? findGeneral(state, a.country, a.general) : null;
      demand += (a.supplyNeed || a.strength * 0.8) * Math.max(0.5, 1 + genAbility(gen0, 'supply'));
    }
    const ratio = demand > 0 ? clampNum(cap / demand, 0.15, 1.4) : 1;
    p.supplyRatio = ratio; p.supplyDemand = demand; p.supplyCap = cap;
    // Fieldworks need defending troops and fade under occupation or an undersupplied garrison.
    const holds = p.controller === p.owner && here.some(a => a.country === p.controller);
    if (!holds) p.entrenchment = Math.max(0, (p.entrenchment || 0) - 0.35);
    else if (here.length && ratio < 0.6) p.entrenchment = Math.max(0, (p.entrenchment || 0) - 0.1);
    for (const a of here) {
      const gen = a.general ? findGeneral(state, a.country, a.general) : null;
      const target = clampNum(ratio * 100, 20, 100);
      a.supply = clampNum(a.supply + (target - a.supply) * 0.12, 0, 100);
      if (a.battleId) continue;
      const friendly = p.controller === a.country || haveMilitaryAccess(state, a.country, p.controller);
      // A broken army stays shaken for a while after a defeat or retreat and recovers more slowly.
      if (a.shaken && state.dayCount - a.shaken > 90) a.shaken = null;
      const shakenMult = a.shaken ? 0.55 : 1;
      if (a.supply < 45) {
        a.org = clampNum(a.org - 0.35, 5, 100); a.morale = clampNum(a.morale - 0.25, 5, 100); a.readiness = clampNum(a.readiness - 0.3, 10, 100);
        a.equipment = clampNum((a.equipment ?? 70) - 0.12, 10, 100);
        // Real attrition when supply lines fail: men desert, starve or fall sick.
        if (a.supply < 35 && !a.battleId) {
          const att = Math.min(0.012, (35 - a.supply) * 0.0004);
          const lost = a.strength * att;
          a.strength = Math.max(0.15, a.strength - lost);
          a.maxStrength = Math.max(a.maxStrength || a.strength, a.strength);
          a.attrition = (a.attrition || 0) + lost;
        }
      } else if (friendly && !a.order) {
        // Budget priority for the army raises drill, organisation recovery and equipment refits.
        const rec = Math.max(0.35, 1 + (mods.armyRecovery || 0) + genAbility(gen, 'recovery')) * shakenMult;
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
  processSieges(state);
  processFleets(state);
  processInvasionPlans(state);
}

// ------------------------------------------------------------------ sieges with phases
export function startSiege(state, army, p) {
  if (!p || !army) return null;
  if (p.siege) return p.siege;
  const c = getCountry(state, army.country);
  const fort = Math.max(1, p.fortification || 0);
  const defender = getCountry(state, p.controller);
  const garrison = Math.round((1.4 + fort * 1.3 + p.population / 70000) * 10) / 10;
  p.siege = {
    attacker: army.country, defender: p.controller, startDay: state.dayCount, phase: 'encirclement', progress: 0,
    phaseDays: Math.max(3, 7 - Math.floor(fort / 2)), phaseElapsed: 0, elapsed: 0, fort, garrison, armies: [army.id], breaches: 0, paused: false,
  };
  army.stance = 'siege';
  addProvinceHistory(state, p, 'siege', `${c?.name || army.country} laid siege to ${p.name}.`, { key: 'province.siegeBegan', vars: { country: c?.name || army.country, province: p.name } });
  addHistory(state, { type: 'siege', countryId: army.country, text: `${c?.name || army.country} laid siege to ${p.name}.`, importance: 2, key: 'history.siegeBegan', vars: { country: c?.name || army.country, province: p.name, defender: defender?.name || '' } });
  if (isHumanSeat(state, p.owner)) notify(state, p.owner, 'warn', `${p.name} is under siege by ${c?.name || ''}.`, { key: 'notify.siegeBegan', vars: { province: p.name, country: c?.name || '' } });
  return p.siege;
}

// A siege runs through encirclement, bombardment and breach before the province falls. A field battle pauses it,
// and without a besieging field army the siege is lifted.
export function processSieges(state) {
  for (const p of Object.values(state.provinces)) {
    const s = p.siege;
    if (!s) continue;
    const attacker = getCountry(state, s.attacker);
    if (!attacker || attacker.defeated || p.controller === s.attacker || !(areAtWar(state, s.attacker, p.controller) || areAtWar(state, s.attacker, p.owner))) { p.siege = null; continue; }
    const inBattle = state.battles.some(b => b.province === p.id && b.status === 'active');
    const defenders = state.armies.filter(a => a.province === p.id && a.country !== s.attacker && a.strength > 0.1 && !a.battleId && areAtWar(state, a.country, s.attacker));
    if (inBattle || defenders.length) { s.paused = true; continue; }
    const besiegers = state.armies.filter(a => a.province === p.id && a.country === s.attacker && !a.battleId && !a.order && a.strength > 0.1);
    if (!besiegers.length) {
      addProvinceHistory(state, p, 'siege', `The siege of ${p.name} was lifted.`, { key: 'province.siegeLifted', vars: { province: p.name } });
      if (isHumanSeat(state, p.owner)) notify(state, p.owner, 'good', `The siege of ${p.name} has been lifted.`, { key: 'notify.siegeLifted', vars: { province: p.name } });
      if (isHumanSeat(state, s.attacker)) notify(state, s.attacker, 'warn', `The siege of ${p.name} has been lifted: no besieging army remains.`, { key: 'notify.siegeLiftedOwn', vars: { province: p.name } });
      p.siege = null; continue;
    }
    s.paused = false;
    s.armies = besiegers.map(a => a.id);
    const force = besiegers.reduce((n, a) => n + a.strength, 0);
    const eq = besiegers.reduce((n, a) => n + (a.equipment ?? 70) * a.strength, 0) / Math.max(1, force);
    const sup = besiegers.reduce((n, a) => n + a.supply * a.strength, 0) / Math.max(1, force);
    // 1.9.0: skilled commanders speed a siege, while entrenchments and stout walls slow the besiegers.
    const siegeSkill = besiegers.reduce((n, a) => { const g = a.general ? findGeneral(state, a.country, a.general) : null; return n + Math.max(0, genAbility(g, 'attack') + genAbility(g, 'defense') * 0.5 + (g ? Math.max(0, (g.skill || 0) - 4) * 0.02 : 0)); }, 0);
    s.elapsed++; s.phaseElapsed++;
    const rate = clampNum(0.65 + Math.min(1.4, force / Math.max(1.5, s.garrison * 1.6)) * 0.45 + (eq - 50) / 160 + (sup - 50) / 200 - (s.fort - 1) * 0.04 + Math.min(0.35, siegeSkill) - clampNum(p.entrenchment || 0, 0, 100) * 0.0012, 0.3, 1.6);
    s.progress += rate / Math.max(1, s.phaseDays);
    if (s.phase === 'bombardment') { s.garrison = Math.max(0.8, s.garrison * (1 - 0.006 * rate)); p.devastation = Math.min(100, (p.devastation || 0) + 0.06); }
    if (s.phase === 'breach') {
      for (const a of besiegers) {
        const gen = a.general ? findGeneral(state, a.country, a.general) : null;
        const loss = 1 + Math.max(0, genAbility(gen, 'loss')) * 0.5;
        a.org = clampNum(a.org - 0.25 * loss, 5, 100); a.morale = clampNum(a.morale - 0.18 * loss, 5, 100); a.strength = Math.max(0.5, a.strength * (1 - 0.0022 * loss));
      }
    }
    if (s.progress < 1) continue;
    s.progress = 0;
    if (s.phase === 'encirclement') {
      s.phase = 'bombardment'; s.phaseDays = Math.max(5, Math.round(9 + s.fort * 5)); s.phaseElapsed = 0; s.breaches = 1;
      addProvinceHistory(state, p, 'siege', `The ring around ${p.name} closed; bombardment began.`, { key: 'province.siegeBombardment', vars: { province: p.name } });
      if (isHumanSeat(state, p.owner)) notify(state, p.owner, 'warn', `Bombardment of ${p.name} has begun.`, { key: 'notify.siegeBombardment', vars: { province: p.name } });
    } else if (s.phase === 'bombardment') {
      s.phase = 'breach'; s.phaseDays = Math.max(2, 2 + Math.floor(s.fort / 2)); s.phaseElapsed = 0; s.breaches = 2;
      addProvinceHistory(state, p, 'siege', `A breach opened in the walls of ${p.name}; the assault began.`, { key: 'province.siegeBreach', vars: { province: p.name } });
      if (isHumanSeat(state, p.owner)) notify(state, p.owner, 'warn', `The walls of ${p.name} are breached and the assault has begun.`, { key: 'notify.siegeBreach', vars: { province: p.name } });
    } else {
      const lead = besiegers[0];
      p.siege = null;
      occupyProvince(state, lead.country, p, false, { siege: true });
    }
  }
}

// ------------------------------------------------------------------ occupation policy
export function setOccupationPolicy(state, cid, policy, silent = false) {
  const c = getCountry(state, cid);
  if (!c) return { ok: false, reason: 'Unknown realm.' };
  if (!OCCUPATION_POLICY_IDS.includes(policy)) return { ok: false, reason: 'Unknown occupation policy.' };
  if ((c.occupationPolicy || 'measured') === policy) return { ok: false, reason: 'That occupation policy is already in force.' };
  c.occupationPolicy = policy;
  const label = { lenient: 'Lenient Occupation', measured: 'Measured Occupation', harsh: 'Harsh Occupation' }[policy];
  addHistory(state, { type: 'politics', countryId: c.id, text: `${c.name} adopted a ${label.toLowerCase()} policy in occupied lands.`, importance: 1, key: 'history.occupationPolicy', vars: { country: c.name, policy: label } });
  if (!silent && isHumanSeat(state, c.id)) notify(state, c.id, 'info', `Occupation policy: ${label}.`, { key: 'notify.occupationPolicy', vars: { policy: label } });
  return { ok: true, policy };
}

// 1.9.0 defensive preparations: an army digs fieldworks, raising the province's entrenchment against attack.
export function entrenchArmy(state, cid, armyId) {
  const c = getCountry(state, cid);
  if (!c || c.defeated) return { ok: false, reason: 'Unknown realm.' };
  const army = state.armies.find(a => a.id === armyId && a.country === cid);
  if (!army) return { ok: false, reason: 'Army not found.' };
  if (army.battleId) return { ok: false, reason: 'The army is in battle.' };
  if (army.order) return { ok: false, reason: 'The army is on the march.' };
  const p = getProvince(state, army.province);
  if (!p) return { ok: false, reason: 'Unknown province.' };
  if (p.controller !== cid) return { ok: false, reason: 'Fieldworks can only be dug in provinces you control.' };
  if ((p.entrenchment || 0) >= 100) return { ok: false, reason: 'The province is already fully entrenched.' };
  if (army.supply < 25) return { ok: false, reason: 'The army is too short of supply to dig in.' };
  const cost = Math.round(14 * priceLevel(state));
  if (c.treasury < cost) return { ok: false, reason: 'Not enough gold for tools and timber.' };
  c.treasury -= cost;
  const gain = Math.min(100 - (p.entrenchment || 0), 10 + Math.min(6, (army.strength || 0) / 8));
  p.entrenchment = clampNum((p.entrenchment || 0) + gain, 0, 100);
  army.org = clampNum((army.org || 50) - 4, 5, 100);
  army.readiness = clampNum((army.readiness || 50) - 2, 10, 100);
  addProvinceHistory(state, p, 'military', `Fieldworks were dug around ${p.name}.`, { key: 'province.entrenched', vars: { province: p.name } });
  if (isHumanSeat(state, cid)) notify(state, cid, 'info', `Defences prepared in ${p.name}: entrenchment ${Math.round(p.entrenchment)}%.`, { key: 'notify.entrenched', vars: { province: p.name, value: Math.round(p.entrenchment) } });
  return { ok: true, entrenchment: p.entrenchment, cost };
}
// 1.9.0 reinforcement: replace losses from manpower, food, tools and gold up to the army's paper strength.
export function reinforceArmy(state, cid, armyId) {
  const c = getCountry(state, cid);
  if (!c || c.defeated) return { ok: false, reason: 'Unknown realm.' };
  const army = state.armies.find(a => a.id === armyId && a.country === cid);
  if (!army) return { ok: false, reason: 'Army not found.' };
  if (army.battleId) return { ok: false, reason: 'The army is in battle.' };
  const p = getProvince(state, army.province);
  if (!p || (p.controller !== cid && !haveMilitaryAccess(state, cid, p.controller))) return { ok: false, reason: 'The army must be in friendly or accessible territory to receive replacements.' };
  const max = Math.max(army.maxStrength || 0, army.strength || 0);
  const missing = max - (army.strength || 0);
  if (missing < 0.25) return { ok: false, reason: 'The army is already at full strength.' };
  // Fill up to a third of the paper strength per order so reinforcement stays a deliberate decision.
  const fill = Math.min(missing, Math.max(0.5, Math.round(max * 0.34 * 10) / 10));
  const pl = priceLevel(state);
  const cost = { gold: Math.round(fill * 18 * pl), manpower: Math.round(fill * 380), food: Math.round(fill * 4), tools: Math.ceil(fill * 0.2) };
  if (!canPayCost(c, cost)) return { ok: false, reason: 'Not enough gold, manpower, food or tools to reinforce.' };
  if ((p.population || 0) < fill * 120) return { ok: false, reason: 'The province has too few people to draw replacements from.' };
  payCost(state, c, cost);
  p.population -= Math.round(fill * 60);
  army.strength = Math.min(max, (army.strength || 0) + fill);
  army.readiness = clampNum((army.readiness || 50) - 6, 10, 100);
  army.org = clampNum((army.org || 50) - 2, 5, 100);
  army.equipment = clampNum((army.equipment ?? 70) - 3, 10, 100);
  if (army.shaken && fill > missing * 0.5) army.shaken = null;
  addHistory(state, { type: 'military', countryId: cid, text: `${c.name} brought ${army.name} back up to strength (${army.strength.toFixed(1)}/${max}).`, importance: 1, key: 'history.armyReinforced', vars: { country: c.name, army: army.name, strength: army.strength.toFixed(1), max } });
  if (isHumanSeat(state, cid)) notify(state, cid, 'info', `${army.name} received replacements.`, { key: 'notify.armyReinforced', vars: { army: army.name } });
  return { ok: true, strength: army.strength, maxStrength: max, cost };
}

// ------------------------------------------------------------------ naval invasion planner
// Direct sea crossings available to one army, with the defender strength and fleet readiness.
export function invasionTargetsFor(state, cid, armyId) {
  const army = state.armies.find(a => a.id === armyId && a.country === cid);
  if (!army || army.battleId) return [];
  const src = state.world.provinces.find(g => g.id === army.province);
  if (!src) return [];
  const need = Math.ceil(army.strength / 2);
  const fleets = state.fleets.filter(f => f.country === cid && f.transports >= need);
  const out = [];
  for (const nb of src.seaNeighbors || []) {
    const ng = state.world.provinces[nb];
    const p = ng ? getProvince(state, ng.id) : null;
    if (!p || p.controller === cid) continue;
    if (!canEnterProvince(state, cid, p)) continue;
    const def = state.armies.filter(a => a.province === p.id && (a.country === p.controller || areAtWar(state, cid, a.country))).reduce((n, a) => n + a.strength, 0);
    out.push({
      targetId: p.id, name: p.name, owner: p.owner, controller: p.controller,
      defense: Math.round((def + 1.5 + (p.fortification || 0) * 1.2) * 10) / 10, fort: p.fortification || 0,
      value: Math.round((p.strategicValue || 1) * 10) / 10, port: !!p.port,
      fleetReady: fleets.some(f => f.province === army.province && f.org > 15), fleetAvailable: fleets.length > 0, needTransports: need,
    });
  }
  return out.sort((a, b) => (Number(b.fleetReady) - Number(a.fleetReady)) || (a.defense - b.defense));
}

// Plan a naval invasion. The plan gathers a fleet with enough transports at the army's port, embarks and sails.
// The plan stores only real orders; if transports, army or target are lost, the plan ends.
export function planNavalInvasion(state, cid, armyId, targetId) {
  const c = getCountry(state, cid);
  if (!c || c.defeated) return { ok: false, reason: 'Unknown realm.' };
  if (c.civilWar) return { ok: false, reason: 'A realm in civil war cannot plan foreign invasions.' };
  const army = state.armies.find(a => a.id === armyId && a.country === cid);
  if (!army) return { ok: false, reason: 'Army not found.' };
  if (army.battleId) return { ok: false, reason: 'The army is in battle.' };
  const src = state.world.provinces.find(g => g.id === army.province), dst = state.world.provinces.find(g => g.id === targetId);
  if (!src || !dst) return { ok: false, reason: 'Unknown province.' };
  if (!src.seaNeighbors.includes(dst.index)) return { ok: false, reason: 'Not a direct sea crossing from the army\u2019s province.' };
  const p = getProvince(state, targetId);
  if (!p || p.controller === cid) return { ok: false, reason: 'Choose a foreign coastal province.' };
  if (!canEnterProvince(state, cid, p)) return { ok: false, reason: 'You cannot enter that province. Declare war or get military access.' };
  const need = Math.ceil(army.strength / 2);
  const fleets = state.fleets.filter(f => f.country === cid && f.transports >= need);
  if (!fleets.length) return { ok: false, reason: `No fleet has enough transports (${need} needed for this army).` };
  let fleet = fleets.find(f => f.province === army.province) || fleets.sort((a, b) => b.transports - a.transports)[0];
  if (fleet.province !== army.province) {
    // Check that the fleet can reach the army's port by sea before promising a plan.
    if (!fleetCanReach(state, fleet, army.province)) return { ok: false, reason: 'The fleet has no sea route to the army\u2019s port.' };
  }
  c.ai = c.ai || { personality: c.personality || 'balanced', lastThink: -999 };
  c.ai.invasionPlan = { armyId, targetId, fleetId: fleet.id, from: army.province, step: fleet.province === army.province ? 'embark' : 'gather_fleet', createdDay: state.dayCount, status: 'planned', targetName: p.name };
  if (isHumanSeat(state, cid)) notify(state, cid, 'info', `Naval invasion planned: ${army.name} against ${p.name}.`, { key: 'notify.invasionPlanned', vars: { army: army.name, province: p.name } });
  return { ok: true, plan: c.ai.invasionPlan, needTransports: need };
}
function fleetCanReach(state, fleet, targetId) {
  if (fleet.province === targetId) return true;
  const prev = new Set([fleet.province]); const q = [fleet.province];
  for (let qi = 0; qi < q.length; qi++) {
    const cur = q[qi]; if (cur === targetId) return true;
    const cg = state.world.provinces.find(g => g.id === cur); if (!cg) continue;
    for (const nb of cg.seaNeighbors) { const ng = state.world.provinces[nb]; if (!ng || prev.has(ng.id)) continue; prev.add(ng.id); q.push(ng.id); }
  }
  return false;
}
export function cancelInvasionPlan(state, cid) {
  const c = getCountry(state, cid);
  if (!c || !c.ai?.invasionPlan) return { ok: false, reason: 'No invasion is planned.' };
  c.ai.invasionPlan = null;
  return { ok: true };
}
// Daily execution of invasion plans for every realm (player and AI use the same rules and orders).
export function processInvasionPlans(state) {
  for (const c of Object.values(state.countries)) {
    const plan = c.ai && c.ai.invasionPlan;
    if (!plan || c.defeated) continue;
    if (state.dayCount - (plan.createdDay || 0) > 1460) { c.ai.invasionPlan = null; continue; }
    const army = state.armies.find(a => a.id === plan.armyId && a.country === c.id);
    if (!army) { c.ai.invasionPlan = null; continue; }
    const target = getProvince(state, plan.targetId);
    if (!target) { c.ai.invasionPlan = null; continue; }
    if (army.battleId) continue;
    if (army.province === plan.targetId) {
      plan.step = 'landed'; plan.status = 'active'; plan.landedDay = plan.landedDay ?? state.dayCount;
      if (target.controller === c.id) {
        addHistory(state, { type: 'military', countryId: c.id, text: `${c.name} landed and took ${target.name} by naval invasion.`, importance: 3, key: 'history.invasionLanded', vars: { country: c.name, province: target.name, army: army.name } });
        if (isHumanSeat(state, c.id)) notify(state, c.id, 'good', `Naval invasion succeeded: ${target.name} is taken.`, { key: 'notify.invasionLanded', vars: { province: target.name } });
        c.ai.invasionPlan = null;
      } else if (!target.siege && state.dayCount - (plan.landedDay || 0) > 500) c.ai.invasionPlan = null;
      continue;
    }
    const fleet = state.fleets.find(f => f.id === plan.fleetId && f.country === c.id);
    if (!fleet) {
      // Try any fleet with enough transports at the army's province before giving up.
      const need = Math.ceil(army.strength / 2);
      const alt = state.fleets.find(f => f.country === c.id && f.province === army.province && f.transports >= need && f.org > 15);
      if (!alt) { c.ai.invasionPlan = null; continue; }
      plan.fleetId = alt.id;
    }
    const fl = state.fleets.find(f => f.id === plan.fleetId && f.country === c.id);
    if (!fl) { c.ai.invasionPlan = null; continue; }
    if (plan.step === 'gather_fleet') {
      if (army.order) return; // wait until the army finishes its march to the port
      if (fl.province === army.province) { plan.step = 'embark'; return; }
      if (!fl.order) {
        const r = moveFleet(state, c.id, fl.id, army.province);
        if (!r.ok) { c.ai.invasionPlan = null; }
      }
      return;
    }
    if (plan.step === 'embark') {
      if (army.order) return;
      if (fl.province !== army.province) { plan.step = 'gather_fleet'; return; }
      if (fl.org < 26) return;
      const r = orderArmyMove(state, c.id, army.id, plan.targetId);
      if (!r.ok) { c.ai.invasionPlan = null; return; }
      plan.step = 'sail'; plan.sailedDay = state.dayCount; return;
    }
    if (plan.step === 'sail') {
      if (!army.order) {
        // The move ended before reaching the target (blocked or cancelled). Try again once, else drop the plan.
        if (army.province !== plan.targetId) { plan.step = 'embark'; plan.retries = (plan.retries || 0) + 1; if (plan.retries > 2) c.ai.invasionPlan = null; }
      }
    }
  }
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

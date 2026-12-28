// Grand Strategy 1.8.0 political crisis and civil war: pressure from real conditions, named factions,
// secession, revolutions that change the government, noble-backed risings and a rebel realm that fights with normal rules.
import { GS_NAMES } from './data_countries.js';
import { GS_CIVIL_WAR_FACTIONS } from './data_history.js';
import {
  getCountry, getProvince, countryProvinces, areAtWar, addHistory, addProvinceHistory, notify, clampNum, nextRandom, randInt, pick,
  chance, hashStr, createArmy, effectiveModifiers, formatDate, dateKey, pairKey, isHumanSeat,
} from './state.js';
import { GS_ESTATE_KEYS } from './data_politics.js';
import { independencePressure } from './livingworld.js';

export const CRISIS_STAGES = ['calm', 'tension', 'crisis', 'civil_war', 'revolution'];
export const CRISIS_STAGE_LABELS = { calm: 'Calm', tension: 'Tension', crisis: 'Political crisis', civil_war: 'Civil war', revolution: 'Revolution' };
// Shared costs for player and AI civil-war actions: the UI reads the same numbers, so labels cannot drift from the code.
export const CIVIL_WAR_ACTION_COSTS = { negotiate: { gold: 30, influence: 10 }, suppress: { gold: 80, influence: 8 } };

export function crisisStageFor(pressure, hasCivilWar = false) {
  if (hasCivilWar) return 'civil_war';
  if (pressure >= 50) return 'crisis';
  if (pressure >= 25) return 'tension';
  return 'calm';
}

// Political pressure is computed from the real state: stability, taxes, legitimacy, estates, culture, war, inflation and the cycle.
export function crisisPressure(state, c) {
  if (!c || c.defeated) return 0;
  let p = 0;
  p += Math.max(0, 55 - (c.stability ?? 55)) * 1.35;
  p += Math.max(0, 46 - (c.legitimacy ?? 58)) * 0.8;
  p += Math.max(0, (c.unrest || 0) - 20) * 0.75;
  p += Math.max(0, (c.warExhaustion || 0) - 20) * 0.45;
  p += c.foodShortage ? 12 : 0;
  p += Math.min(14, Math.max(0, (state.inflation?.index ?? 100) - 110) * 0.12);
  p += c.laws?.taxation === 'high_tax' ? 10 : 0;
  p += (c.taxRate || 0.5) > 0.58 ? 8 : 0;
  p += c.successionCrisis ? 12 : 0;
  p += c.regency ? 5 : 0;
  p += Math.min(18, Math.max(0, c.overextension || 0) * 0.18);
  p += Math.min(10, Math.max(0, c.corruption || 0) * 0.12);
  p += Math.max(0, 48 - (c.approval ?? 55)) * 0.22;
  // 2.0.0: movements, council deadlock and industrial unrest are real grievances, not decorative numbers.
  p += Math.min(14, (c.movementPressure || 0) * 0.2);
  p += Math.max(0, 46 - (c.council?.supportAvg ?? 46)) * 0.22;
  p += Math.min(10, (c.industrialization?.unrest || 0) * 0.18);
  if (c.lastSuccessionDay != null && state.dayCount - c.lastSuccessionDay <= 365) p += 9;
  const est = (k) => c.estates?.[k]?.loyalty ?? 55;
  p += Math.max(0, 45 - est('nobility')) * 0.55;
  p += Math.max(0, 42 - est('peasantry')) * 0.5;
  p += Math.max(0, 42 - est('military')) * 0.35;
  p += Math.max(0, 42 - est('burghers')) * 0.3;
  p += Math.max(0, 42 - est('clergy')) * 0.2;
  const phase = c.cycle?.phase;
  if (phase === 'Depression') p += 10; else if (phase === 'Recession') p += 5;
  const provs = countryProvinces(state, c.id);
  if (provs.length) {
    const avgTension = provs.reduce((n, x) => n + (x.culturalTension || 0), 0) / provs.length;
    p += Math.max(0, avgTension - 22) * 0.8;
    const occupied = provs.filter(x => x.controller !== c.id).length;
    p += Math.min(16, occupied * 3);
    if (provs.some(x => (x.resistance || 0) > 55)) p += 4;
    // 1.9.0: strong independence movements and restless regions raise political pressure and can lead to secession.
    const indep = independencePressure(state, c);
    p += Math.max(0, indep - 18) * 0.45;
    p += Math.min(9, provs.filter(x => (x.independence || 0) >= 55).length * 3);
  }
  const avgEstate = GS_ESTATE_KEYS.reduce((n, k) => n + est(k), 0) / GS_ESTATE_KEYS.length;
  if (avgEstate > 62 && (c.stability ?? 55) > 60) p -= 5;
  if (c.government === 'absolute_monarchy' && (c.stability ?? 55) < 45) p += 4;
  return Math.round(clampNum(p, 0, 100) * 10) / 10;
}

export function updateCrisisState(state, c) {
  if (!c.crisis) c.crisis = { pressure: 0, stage: 'calm', sinceDay: state.dayCount, peak: 0 };
  const target = crisisPressure(state, c);
  const cur = Number(c.crisis.pressure) || 0;
  // Pressure follows real conditions fairly quickly, but never jumps from 0 to 100 in a single month.
  c.crisis.pressure = Math.round(clampNum(cur + (target - cur) * 0.28, 0, 100) * 10) / 10;
  const stage = crisisStageFor(c.crisis.pressure, !!c.civilWar);
  if (stage !== c.crisis.stage) {
    const old = c.crisis.stage;
    c.crisis.stage = stage;
    c.crisis.sinceDay = state.dayCount;
    c.crisis.peak = Math.max(c.crisis.peak || 0, c.crisis.pressure);
    const important = (stage === 'crisis' || stage === 'civil_war') || old === 'crisis';
    if (important && state.dayCount - (c.lastCrisisDay ?? -999) > 180) {
      c.lastCrisisDay = state.dayCount;
      addHistory(state, { type: 'crisis', countryId: c.id, text: `${c.name} entered a stage of ${CRISIS_STAGE_LABELS[stage] || stage}.`, importance: stage === 'crisis' ? 3 : 2, key: 'history.crisisStage', vars: { country: c.name, stage: CRISIS_STAGE_LABELS[stage] || stage } });
      if (isHumanSeat(state, c.id)) notify(state, c.id, stage === 'crisis' ? 'warn' : 'info', `Political crisis: the realm is in a stage of ${CRISIS_STAGE_LABELS[stage] || stage}.`, { key: 'notify.crisisStage', vars: { stage: CRISIS_STAGE_LABELS[stage] || stage } });
    }
  }
  return c.crisis;
}

// How strongly each estate or region backs a faction. Nobles, soldiers, townsfolk, peasants and clergy back different risings.
export function factionSupport(state, c, factionId) {
  const f = GS_CIVIL_WAR_FACTIONS[factionId];
  if (!f) return 0;
  let support = 0;
  for (const k of f.supportEstates || []) {
    const l = c.estates?.[k]?.loyalty ?? 55;
    const inf = c.estates?.[k]?.influence ?? 20;
    support += Math.max(0, 58 - l) * (0.9 + inf / 120);
  }
  const provs = countryProvinces(state, c.id);
  if (factionId === 'separatists') {
    support += provs.filter(p => p.culture !== c.culture).length * 14 + provs.filter(p => (p.culturalTension || 0) > 45).length * 6;
  }
  if (factionId === 'military') support += Math.max(0, (c.warExhaustion || 0) - 25) * 0.5 + (c.warExhaustion > 20 ? 6 : 0);
  if (factionId === 'commons') support += (c.laws?.taxation === 'high_tax' ? 12 : 0) + (c.taxRate > 0.58 ? 8 : 0);
  if (factionId === 'burghers') support += (c.policies?.culture === 'integration' ? 4 : 0) + (c.laws?.trade_regulation === 'royal_monopolies' ? 10 : 0);
  if (factionId === 'clergy') support += c.laws?.religious_tolerance === 'secular_court' ? 12 : 0;
  if (factionId === 'nobles') support += (c.laws?.land_ownership === 'crown_lands' ? 10 : 0) + (c.laws?.administration === 'central_chancery' ? 8 : 0);
  // A hostile government form makes a rising by its natural opponents more likely.
  if (factionId === 'nobles' && c.government === 'absolute_monarchy') support += 8;
  if (factionId === 'commons' && ['absolute_monarchy', 'oligarchy'].includes(c.government)) support += 6;
  if (factionId === 'military' && ['republic', 'oligarchy'].includes(c.government)) support += 5;
  support += Math.max(0, (c.crisis?.pressure || 0) - 45) * 0.35;
  // A recent revolution makes a second rising by the old order less likely for a while.
  if (c.lastRevolutionDay != null && state.dayCount - c.lastRevolutionDay < 1460) support -= 12;
  return Math.round(clampNum(support, 0, 100));
}

export function pickFaction(state, c) {
  const ids = Object.keys(GS_CIVIL_WAR_FACTIONS);
  const scored = ids.map(id => ({ id, support: factionSupport(state, c, id) + (hashStr(c.id + id + state.dayCount, 7) % 100) / 100 })).sort((a, b) => b.support - a.support);
  return scored[0]?.id || 'commons';
}

function chooseRebelProvinces(state, c, factionId) {
  const provs = countryProvinces(state, c.id).filter(p => p.controller === c.id && p.id !== c.capital && !p.siege);
  if (!provs.length) return [];
  const support = factionSupport(state, c, factionId);
  const want = Math.max(2, Math.min(4, 1 + Math.floor(support / 26)));
  const scored = provs.map(p => {
    let s = (60 - (p.stability ?? 55)) * 0.8 + (p.culturalTension || 0) * 0.7 - (p.livingStandard ?? 45) * 0.25 + (p.devastation || 0) * 0.3;
    if (factionId === 'separatists') s += p.culture !== c.culture ? 38 : ((p.minorities || []).length ? 8 : 0);
    if (factionId === 'nobles') s += (p.development || 2) * 3 + (p.buildings?.fort || 0) * 4;
    if (factionId === 'commons') s += (80 - (p.livingStandard ?? 45)) * 0.4 + p.population / 22000;
    if (factionId === 'burghers') s += (p.urbanShare || 0.14) * 60 + (p.buildings?.market || 0) * 6;
    if (factionId === 'military') s += (p.buildings?.fort || 0) * 6 + (p.population / 40000);
    if (factionId === 'clergy') s += (p.buildings?.church || 0) * 8 + (p.buildings?.university || 0) * 4;
    s += (hashStr(p.id, state.dayCount + 3) % 100) / 20;
    return { p, s };
  }).sort((a, b) => b.s - a.s);
  return scored.slice(0, Math.max(1, Math.min(want, provs.length))).map(x => x.p);
}

function rebelName(state, c, faction) {
  const base = `${faction.name} of ${c.name}`;
  void state;
  return base;
}

// Start a civil war. The rising becomes a real realm with its own colour, treasury, provinces, armies and AI,
// at war with the old government. Normal battles, sieges, occupation and peace rules then apply to it.
export function startCivilWar(state, cid, factionId = null, opts = {}) {
  const c = getCountry(state, cid);
  if (!c || c.defeated) return { ok: false, reason: 'Unknown realm.' };
  if (c.isRebel) return { ok: false, reason: 'A rebel realm cannot begin a civil war of its own.' };
  if (c.civilWar) return { ok: false, reason: 'A civil war is already being fought in this realm.' };
  const supported = Object.keys(GS_CIVIL_WAR_FACTIONS).filter(id => factionSupport(state, c, id) > 0);
  const fid = factionId && GS_CIVIL_WAR_FACTIONS[factionId] ? factionId : (supported.length ? pickFaction(state, c) : 'commons');
  const faction = GS_CIVIL_WAR_FACTIONS[fid];
  const provinces = chooseRebelProvinces(state, c, fid);
  if (!provinces.length) return { ok: false, reason: 'No province is willing to rise against the crown.' };
  state.nextId.rebel = (state.nextId.rebel || 0) + 1;
  const rid = 'rebel_' + c.id + '_' + state.nextId.rebel;
  const support = Math.max(18, factionSupport(state, c, fid) + (opts.support || 0));
  const namePool = GS_NAMES[c.id] || GS_NAMES.francia;
  const leaderName = opts.leader || (pick(state, namePool.male) + ' ' + pick(state, ['the Bold', 'the Proud', 'the Unbowed', 'the Elder', 'the Just', 'the Iron']));
  const startYear = state.date.year;
  const rebelCap = provinces[0];
  const parentTechs = Object.entries(c.techs || {}).filter((_, i) => i % 2 === 0).map(([k]) => k);
  const estates = {};
  for (const k of GS_ESTATE_KEYS) {
    const base = c.estates?.[k] || { influence: 20, loyalty: 55, wealth: 30 };
    const boost = (faction.estates || []).includes(k);
    estates[k] = { influence: clampNum(base.influence + (boost ? 10 : -4), 5, 65), loyalty: clampNum(base.loyalty + (boost ? 16 : -12), 0, 100), wealth: base.wealth };
  }
  const ruler = {
    name: leaderName, age: randInt(state, 28, 52), adm: randInt(state, 3, 6), dip: randInt(state, 3, 6), mil: randInt(state, 4, 7),
    traits: [fid === 'military' ? 'Bold' : fid === 'clergy' ? 'Pious' : 'Determined'], dynasty: c.dynasty, birthYear: startYear - 38, deathYear: null, reignStart: startYear, history: [], alignment: fid === 'military' ? 'Militarist' : fid === 'burghers' || fid === 'commons' ? 'Reformer' : 'Traditionalist',
  };
  const rebel = {
    id: rid, name: rebelName(state, c, faction), short: faction.name, color: faction.color, color2: faction.color2, capital: rebelCap.id, region: c.region || '',
    government: faction.government, culture: rebelCap.culture || c.culture, religion: rebelCap.religion || c.religion, personality: fid === 'nobles' || fid === 'clergy' ? 'defensive' : fid === 'military' ? 'militaristic' : 'expansionist',
    traits: c.traits.slice(), traitDefs: c.traitDefs || [], ruler,
    heir: { name: pick(state, namePool.male), age: randInt(state, 2, 14), adm: randInt(state, 3, 6), dip: randInt(state, 3, 6), mil: randInt(state, 3, 6), traits: [], dynasty: c.dynasty, birthYear: startYear - 10 },
    rulerLineage: [{ name: leaderName, dynasty: c.dynasty, age: ruler.age, adm: ruler.adm, dip: ruler.dip, mil: ruler.mil, alignment: ruler.alignment, traits: ruler.traits.slice(), birthYear: ruler.birthYear, reignStart: startYear, reignEnd: null, ageAtDeath: null }],
    regency: null, successionCrisis: null, doctrine: fid === 'military' ? 'standing_army' : 'defensive_war', lastDoctrineChange: -999, libertyDesire: 0, techLag: 0, dynasty: c.dynasty, family: [], history: [],
    treasury: Math.round(Math.max(90, Math.max(0, c.treasury) * 0.12 + 70 + support * 1.2)),
    resources: Object.fromEntries(['food', 'timber', 'stone', 'iron', 'horses', 'tools', 'cloth', 'salt', 'luxury'].map(r => [r, Math.round((c.resources?.[r] || 0) * 0.35)])),
    manpower: Math.max(1600, Math.round((c.manpower || 4000) * 0.35)),
    stability: 58, legitimacy: fid === 'nobles' || fid === 'clergy' ? 58 : 50, approval: 55, unity: 60, authority: 48, corruption: 10, adminEfficiency: 50,
    unrest: 12, influence: 15, prestige: 6, warExhaustion: 0, cultureInfluence: 5, religiousInfluence: 5, tolerance: c.tolerance ?? 52,
    taxRate: clampNum((c.taxRate || 0.5) - 0.06, 0.2, 0.8), laws: { ...(c.laws || {}) }, policies: { ...(c.policies || {}) },
    techs: Object.fromEntries(parentTechs.map(t => [t, true])), research: null, focus: null, focusDone: [], modifiers: [], decisions: {}, estates,
    court: { active: {}, candidates: {}, history: [] }, generals: [], admirals: [], family: [],
    ai: { personality: fid === 'military' ? 'militaristic' : fid === 'nobles' || fid === 'clergy' ? 'defensive' : 'expansionist', lastThink: -999, lastWarT: -999, aim: null, goals: [], lastGoalDay: -999, difficulty: state.settings?.difficulty || 'standard', lastPlan: null, rebel: true, parentId: c.id },
    economy: { income: {}, expense: {}, lastMonth: null, history: [] }, budget: { army: 2, works: 0, court: 0 },
    cycle: { phase: 'Stable', momentum: 0, outputIndex: 100, sinceYear: startYear, badMonths: 0, goodMonths: 0, ema: null, history: [] },
    diplomaticReputation: 35, tradeIncome: 0, taxIncome: 0, warExhaustion: 0, scenarioMods: {}, objectives: [], construction: [],
    intel: { network: 10, counter: 15, networks: {}, secrets: {}, missions: [] }, achievements: [], achievementDates: {},
    projects: {}, activeProject: null, chains: {}, lastWarEndDay: null, lastWarStartDay: state.dayCount, lastWarLostDay: null, lastSuccessionDay: null,
    wondersBuilt: [], activeWonder: null, goldenAge: null, goldenAges: [], lastGoldenAgeEndDay: null,
    lastTradeTreatyDay: null, lastGreatWorkDay: null, lastGreatWorkProvince: null, lastGreatWorkProject: null, overextension: 0, resourceBalance: {}, shortages: [],
    crisis: { pressure: 0, stage: 'calm', sinceDay: state.dayCount, peak: 0 }, civilWar: null, lastRevolutionDay: null, lastCrisisDay: null, occupationPolicy: c.occupationPolicy || 'measured',
    lastSpyScandalDay: null, lastUltimatumDay: null, chronicle: [], score: 0,
    isRebel: true, civilWarParent: c.id, factionId: fid, agenda: faction.agenda,
  };
  state.countries[rid] = rebel;
  // Copy half the parent's court advisors when they side with the rising? Keep the rebel court simple; two captains command the armies.
  for (let i = 0; i < 2; i++) {
    const g = { id: 'gen_' + rid + '_' + i, name: pick(state, namePool.male) + ' ' + pick(state, ['the Bold', 'the Steady', 'the Grey', 'the Iron']), rank: i === 0 ? 'Marshal' : 'Captain', skill: 2 + Math.floor(nextRandom(state) * 4), traits: [i === 0 ? 'Bold' : 'Organized'], loyalty: 65, specialization: pick(state, ['Infantry', 'Cavalry', 'Siege', 'Defence']), experience: randInt(state, 0, 30), assignedArmy: null, alive: true };
    rebel.generals.push(g);
  }
  // Transfer the rebel provinces. They become the rebel realm's legal territory until a settlement or defeat.
  for (const p of provinces) {
    p.owner = rid; p.controller = rid; p.occupiedSince = null; p.controlSince = state.dayCount; p.siege = null; p.resistance = 0;
    addProvinceHistory(state, p, 'rebellion', `${p.name} joined the ${faction.name}.`, { key: 'province.rebellion', vars: { province: p.name, faction: faction.name } });
  }
  // Rebel armies: one in the rebel capital, one in the second province if available. Their size comes from support, not free strength.
  const scale = clampNum(0.45 + support / 140, 0.45, 1.0) * (opts.armyScale || 1);
  const template = fid === 'military' ? 'infantry' : fid === 'nobles' ? 'cavalry' : 'balanced';
  const armyA = createArmy(state, rid, rebelCap.id, template, scale, rebel.generals[0], 'Army of the Rising');
  if (armyA) { rebel.generals[0].assignedArmy = armyA.id; armyA.general = rebel.generals[0].id; armyA.supply = 85; armyA.org = 80; armyA.morale = 85; }
  const second = provinces[1] || provinces[0];
  const armyB = createArmy(state, rid, second.id, 'garrison', clampNum(scale * 0.6, 0.3, 0.8), rebel.generals[1], 'Free Companies');
  if (armyB) { rebel.generals[1].assignedArmy = armyB.id; armyB.general = rebel.generals[1].id; }
  const war = {
    id: 'W' + (state.nextId.war++), attackers: [rid], defenders: [cid], startDay: state.dayCount, startDate: formatDate(state.date),
    reason: 'Civil war', objective: c.capital, warGoal: 'civil_war', civil: true, scoreA: 0, scoreD: 0, battleA: 0, battleD: 0, occupiedA: [], occupiedD: [],
    ended: false, endDate: null, peaceTerms: null, history: [],
  };
  state.wars.push(war);
  c.civilWar = { rebelId: rid, faction: fid, startedDay: state.dayCount, cause: opts.cause || 'political_crisis', provinces: provinces.map(p => p.id), warId: war.id, support };
  c.crisis.stage = 'civil_war'; c.crisis.sinceDay = state.dayCount; c.crisis.peak = Math.max(c.crisis.peak || 0, c.crisis.pressure);
  c.lastCivilWarStartDay = state.dayCount;
  c.lastWarStartDay = state.dayCount;
  addHistory(state, { type: 'civilwar', countryId: c.id, text: `Civil war broke out in ${c.name}: the ${faction.name} rose under ${leaderName}.`, importance: 4, key: 'history.civilWarBegan', vars: { country: c.name, faction: faction.name, leader: leaderName } });
  addHistory(state, { type: 'civilwar', countryId: rid, text: `${leaderName} proclaimed the ${faction.name} in ${rebelCap.name}.`, importance: 3, key: 'history.rebelProclaimed', vars: { leader: leaderName, faction: faction.name, province: rebelCap.name } });
  notify(state, c.id, 'warn', `Civil war! The ${faction.name} has risen under ${leaderName}.`, { key: 'notify.civilWarBegan', vars: { faction: faction.name, leader: leaderName } });
  return { ok: true, rebelId: rid, faction: fid, provinces: provinces.map(p => p.id), warId: war.id, support, leader: leaderName };
}

function removeRebel(state, rebel, parent) {
  if (!rebel) return;
  for (const a of state.armies.filter(x => x.country === rebel.id)) {
    const p = state.provinces[a.province];
    if (p && p.owner === rebel.id && parent) { p.owner = parent.id; p.controller = parent.id; }
  }
  state.armies = state.armies.filter(a => a.country !== rebel.id);
  state.fleets = state.fleets.filter(f => f.country !== rebel.id);
  state.frontlines = (state.frontlines || []).filter(f => f.country !== rebel.id && f.against !== rebel.id);
  state.diplomacy.treaties = (state.diplomacy.treaties || []).filter(t => t.a !== rebel.id && t.b !== rebel.id);
  state.diplomacy.offers = (state.diplomacy.offers || []).filter(o => o.from !== rebel.id && o.to !== rebel.id);
  state.diplomacy.vassals = state.diplomacy.vassals || {};
  delete state.diplomacy.vassals[rebel.id];
  for (const key of Object.keys(state.diplomacy.vassals)) if (state.diplomacy.vassals[key] === rebel.id) delete state.diplomacy.vassals[key];
  rebel.defeated = true;
  delete rebel.civilWarParent;
}

function closeCivilWarWar(state, war, terms) {
  if (!war) return;
  war.ended = true; war.endDate = formatDate(state.date); war.peaceTerms = terms || { civilWar: true };
  war.history.push({ day: state.dayCount, text: `Civil war ended at ${formatDate(state.date)}.` });
}

// Merge every province held or owned by the rebels back into the old government.
function reintegrateRebelProvinces(state, parent, rebel, rebelProvinces) {
  for (const p of Object.values(state.provinces)) {
    if (p.owner === rebel.id || (p.controller === rebel.id && !p.siege)) {
      p.owner = parent.id; p.controller = parent.id; p.occupiedSince = null; p.controlSince = state.dayCount; p.resistance = 0;
    }
  }
  void rebelProvinces;
}

// End a civil war. outcome: 'compromise', 'victory' (old government wins), 'revolution' (rebels win) or 'secession'.
export function endCivilWar(state, parentId, outcome = 'compromise', opts = {}) {
  const c = getCountry(state, parentId);
  if (!c || !c.civilWar) return { ok: false, reason: 'This realm is not in a civil war.' };
  const info = c.civilWar;
  const rebel = state.countries[info.rebelId];
  const faction = GS_CIVIL_WAR_FACTIONS[info.faction] || GS_CIVIL_WAR_FACTIONS.commons;
  const war = state.wars.find(w => w.id === info.warId) || state.wars.find(w => !w.ended && w.civil && (w.attackers.includes(info.rebelId) || w.defenders.includes(info.rebelId)));
  const rebelProvs = Object.values(state.provinces).filter(p => p.owner === info.rebelId || p.controller === info.rebelId);
  if (outcome === 'secession' && rebel && !rebel.defeated) {
    // The rebel provinces become an independent realm that keeps its armies and government.
    closeCivilWarWar(state, war, { secession: info.rebelId });
    for (const p of Object.values(state.provinces)) {
      if (p.owner === c.id && p.controller === info.rebelId) { p.controller = info.rebelId; p.owner = info.rebelId; }
    }
    delete rebel.civilWarParent;
    rebel.isRebel = false;
    rebel.formerParentId = c.id;
    c.civilWar = null; c.crisis.stage = 'tension'; c.crisis.pressure = clampNum((c.crisis.pressure || 0) * 0.6, 0, 100);
    c.stability = clampNum((c.stability || 50) - 6, 0, 100); c.prestige = Math.max(0, (c.prestige || 0) - 4); c.lastWarEndDay = state.dayCount; c.lastWarLostDay = state.dayCount;
    const relKey = pairKey(c.id, rebel.id);
    state.diplomacy.relations[relKey] = -35; state.diplomacy.trust[relKey] = 25;
    addHistory(state, { type: 'civilwar', countryId: c.id, text: `${faction.name} broke away from ${c.name} as an independent realm.`, importance: 4, key: 'history.secession', vars: { country: c.name, faction: faction.name } });
    addHistory(state, { type: 'founding', countryId: rebel.id, text: `${rebel.name} was founded as an independent realm under ${rebel.ruler.name}.`, importance: 3, key: 'history.rebelFounded', vars: { country: rebel.name, ruler: rebel.ruler.name } });
    notify(state, c.id, 'warn', `${faction.name} has seceded from your realm.`, { key: 'notify.secession', vars: { faction: faction.name } });
    return { ok: true, outcome: 'secession', rebelId: rebel.id };
  }
  if (!rebel) { c.civilWar = null; return { ok: false, reason: 'The rebel realm no longer exists.' }; }
  if (outcome === 'revolution') {
    reintegrateRebelProvinces(state, c, rebel, rebelProvs);
    closeCivilWarWar(state, war, { revolution: info.rebelId });
    // The revolution changes the form of government and the ruler, and reshapes the laws along the faction's agenda.
    const oldGov = c.government; const oldRuler = c.ruler;
    c.government = faction.government || 'republic';
    // End the old ruler's lineage entry.
    const prev = Array.isArray(c.rulerLineage) && c.rulerLineage.length ? c.rulerLineage[c.rulerLineage.length - 1] : null;
    if (prev && oldRuler && prev.name === oldRuler.name) { prev.reignEnd = state.date.year; prev.ageAtDeath = oldRuler.age; }
    const newRuler = { ...rebel.ruler, birthYear: state.date.year - rebel.ruler.age, reignStart: state.date.year, history: [], traits: (rebel.ruler.traits || []).slice() };
    c.ruler = newRuler; c.regency = null; c.successionCrisis = null;
    if (c.heir) c.heir.age = Math.max(c.heir.age || 10, 8);
    c.rulerLineage = c.rulerLineage || []; c.rulerLineage.push({ name: newRuler.name, dynasty: newRuler.dynasty || c.dynasty, age: newRuler.age, adm: newRuler.adm, dip: newRuler.dip, mil: newRuler.mil, alignment: newRuler.alignment || 'Reformer', traits: (newRuler.traits || []).slice(), birthYear: newRuler.birthYear, reignStart: state.date.year, reignEnd: null, ageAtDeath: null });
    c.laws = c.laws || {};
    if (info.faction === 'nobles') { c.laws.land_ownership = 'noble_estates'; c.laws.regional_autonomy = 'autonomous_duchies'; c.laws.administration = 'local_lords'; }
    else if (info.faction === 'commons') { c.laws.taxation = 'low_tax'; c.laws.land_ownership = 'free_peasantry'; }
    else if (info.faction === 'burghers') { c.laws.trade_regulation = 'free_trade'; c.laws.education = 'town_schools'; }
    else if (info.faction === 'military') { c.laws.military_obligations = 'professional_army'; c.laws.court_policy = 'modest_court'; }
    else if (info.faction === 'clergy') { c.laws.religious_tolerance = 'strict_faith'; c.laws.education = 'church_schools'; }
    else if (info.faction === 'separatists') { c.laws.regional_autonomy = 'federal_compact'; }
    c.stability = 46; c.legitimacy = 55; c.approval = clampNum((c.approval || 55) + 5, 0, 100); c.unrest = clampNum((c.unrest || 30) * 0.5, 0, 100);
    c.crisis.pressure = 16; c.crisis.stage = 'calm'; c.crisis.sinceDay = state.dayCount; c.lastRevolutionDay = state.dayCount;
    c.lastWarEndDay = state.dayCount; c.prestige = Math.max(0, (c.prestige || 0) + 2);
    c.policies = c.policies || {}; if (info.faction === 'commons' || info.faction === 'burghers') c.policies.culture = c.policies.culture === 'integration' ? 'cultural_autonomy' : c.policies.culture;
    for (const k of GS_ESTATE_KEYS) {
      if (!c.estates[k]) continue;
      const boost = (faction.estates || []).includes(k);
      c.estates[k].loyalty = clampNum((c.estates[k].loyalty || 50) + (boost ? 14 : -6), 0, 100);
    }
    removeRebel(state, rebel, c);
    c.civilWar = null;
    for (const p of countryProvinces(state, c.id)) p.stability = clampNum((p.stability || 50) + 4, 0, 100);
    addHistory(state, { type: 'revolution', countryId: c.id, text: `The ${faction.name} took power in ${c.name}. The ${oldGov} gave way to a new government under ${newRuler.name}.`, importance: 4, key: 'history.revolution', vars: { country: c.name, faction: faction.name, government: faction.government, ruler: newRuler.name } });
    notify(state, c.id, 'warn', `Revolution! The ${faction.name} has taken power under ${newRuler.name}.`, { key: 'notify.revolution', vars: { faction: faction.name, ruler: newRuler.name } });
    return { ok: true, outcome: 'revolution', ruler: newRuler.name, government: c.government };
  }
  // Old government holds: 'compromise' or 'victory'.
  const outcomeNow = outcome === 'victory' ? 'victory' : 'compromise';
  reintegrateRebelProvinces(state, c, rebel, rebelProvs);
  closeCivilWarWar(state, war, { civilWarOutcome: outcomeNow });
  removeRebel(state, rebel, c);
  c.civilWar = null; c.lastCivilWarEndDay = state.dayCount; c.lastWarEndDay = state.dayCount;
  const punitive = outcomeNow === 'victory' && !opts.merciful;
  c.crisis.pressure = clampNum((c.crisis.pressure || 60) * (outcomeNow === 'victory' ? 0.4 : 0.55), 0, 100);
  c.crisis.stage = crisisStageFor(c.crisis.pressure, false); c.crisis.sinceDay = state.dayCount;
  c.stability = clampNum((c.stability || 45) + (outcomeNow === 'victory' ? -1 : 3), 0, 100);
  c.legitimacy = clampNum((c.legitimacy || 50) + (outcomeNow === 'victory' ? 3 : -1), 0, 100);
  c.warExhaustion = clampNum((c.warExhaustion || 0) - 12, 0, 100);
  for (const k of GS_ESTATE_KEYS) {
    if (!c.estates[k]) continue;
    const boost = (faction.estates || []).includes(k);
    c.estates[k].loyalty = clampNum((c.estates[k].loyalty || 50) + (outcomeNow === 'victory' ? (boost ? -10 : 3) : (boost ? 8 : -2)), 0, 100);
  }
  // A negotiated peace gives the rebel provinces real concessions: cultural autonomy and a calmer local mood.
  for (const p of countryProvinces(state, c.id)) {
    if (info.provinces.includes(p.id)) {
      p.stability = clampNum((p.stability || 45) + (outcomeNow === 'victory' ? -3 : 6), 0, 100);
      if (!punitive) { p.culturalAutonomy = clampNum((p.culturalAutonomy || 0) + (outcomeNow === 'victory' ? 0 : 14), 0, 100); p.culturalTension = clampNum((p.culturalTension || 0) - (outcomeNow === 'victory' ? 4 : 14), 0, 100); }
      addProvinceHistory(state, p, outcomeNow === 'victory' ? 'civilwar' : 'peace', outcomeNow === 'victory' ? `${p.name} was brought back under the crown after the rising.` : `${p.name} returned to ${c.name} under a settlement with the ${faction.name}.`, { key: outcomeNow === 'victory' ? 'province.rebellionEnded' : 'province.settlementReached', vars: { province: p.name, country: c.name, faction: faction.name } });
    }
  }
  c.prestige = Math.max(0, (c.prestige || 0) + (outcomeNow === 'victory' ? 3 : -2));
  addHistory(state, { type: 'civilwar', countryId: c.id, text: outcomeNow === 'victory' ? `${c.name} defeated the ${faction.name} and restored the old government.` : `${c.name} made peace with the ${faction.name} and granted reforms.`, importance: 4, key: outcomeNow === 'victory' ? 'history.civilWarVictory' : 'history.civilWarCompromise', vars: { country: c.name, faction: faction.name } });
  notify(state, c.id, outcomeNow === 'victory' ? 'good' : 'info', outcomeNow === 'victory' ? `The ${faction.name} is defeated.` : `A settlement ends the civil war with the ${faction.name}.`, { key: outcomeNow === 'victory' ? 'notify.civilWarVictory' : 'notify.civilWarCompromise', vars: { faction: faction.name } });
  return { ok: true, outcome: outcomeNow };
}

// Player and AI action: offer the rebels a settlement. They refuse while they believe they can win.
export function negotiateRebellion(state, cid) {
  const c = getCountry(state, cid);
  if (!c || !c.civilWar) return { ok: false, reason: 'This realm is not in a civil war.' };
  const rebel = state.countries[c.civilWar.rebelId];
  if (!rebel || rebel.defeated) return { ok: false, reason: 'The rebels no longer exist.' };
  const provs = Object.values(state.provinces);
  const total = Math.max(1, provs.filter(p => p.owner === c.id || p.owner === rebel.id).length);
  const rebelHeld = provs.filter(p => p.owner === rebel.id).length + (state.provinces[c.capital]?.controller === rebel.id ? 2 : 0);
  const warDays = state.dayCount - c.civilWar.startedDay;
  const rebelWinning = rebelHeld / total >= 0.55 || (state.provinces[c.capital]?.controller === rebel.id && rebelHeld / total >= 0.35);
  if (rebelWinning && warDays < 365) return { ok: false, reason: 'The rebels believe they are winning and refuse any settlement.' };
  const cost = CIVIL_WAR_ACTION_COSTS.negotiate;
  if ((c.treasury || 0) < cost.gold) return { ok: false, reason: 'Not enough gold to offer a settlement.' };
  if ((c.influence || 0) < cost.influence) return { ok: false, reason: 'Not enough influence to offer a settlement.' };
  const res = endCivilWar(state, cid, 'compromise');
  if (!res.ok) return res;
  c.treasury -= cost.gold; c.influence -= cost.influence;
  return { ...res, cost };
}

export function suppressRebellion(state, cid) {
  const c = getCountry(state, cid);
  if (!c || !c.civilWar) return { ok: false, reason: 'This realm is not in a civil war.' };
  if (state.dayCount - (c.lastSuppressDay ?? -999) < 120) return { ok: false, reason: 'The garrisons need 120 days before another crackdown.' };
  const cost = CIVIL_WAR_ACTION_COSTS.suppress;
  if ((c.treasury || 0) < cost.gold) return { ok: false, reason: 'Not enough gold for a crackdown.' };
  if ((c.influence || 0) < cost.influence) return { ok: false, reason: 'Not enough influence for a crackdown.' };
  c.treasury -= cost.gold; c.influence -= cost.influence;
  c.lastSuppressDay = state.dayCount;
  const rebelId = c.civilWar.rebelId;
  for (const a of state.armies.filter(x => x.country === rebelId)) {
    a.strength = Math.max(0.5, a.strength * 0.86); a.org = clampNum(a.org - 16, 5, 100); a.morale = clampNum(a.morale - 14, 5, 100);
  }
  c.stability = clampNum((c.stability || 50) - 1, 0, 100);
  if (c.estates?.military) c.estates.military.loyalty = clampNum(c.estates.military.loyalty + 4, 0, 100);
  if (c.estates?.peasantry) c.estates.peasantry.loyalty = clampNum(c.estates.peasantry.loyalty - 3, 0, 100);
  addHistory(state, { type: 'civilwar', countryId: c.id, text: `${c.name} launched a crackdown on the rebels: garrisons broke up their companies and seized their funds.`, importance: 2, key: 'history.crackdown', vars: { country: c.name } });
  return { ok: true, cost };
}

function warSideStrength(state, cid) {
  return state.armies.filter(a => a.country === cid && a.strength > 0.2).reduce((n, a) => n + a.strength * (0.5 + a.org / 200), 0) + countryProvinces(state, cid).length * 1.5;
}

// Monthly civil-war handling for AI and automatic outcomes: loyalist collapse, rebel collapse, revolution or secession.
export function processCivilWarMonth(state) {
  for (const c of Object.values(state.countries)) {
    if (!c.civilWar || c.defeated || c.isRebel) continue;
    const info = c.civilWar;
    const rebel = state.countries[info.rebelId];
    const war = state.wars.find(w => w.id === info.warId);
    if (!rebel || rebel.defeated) { c.civilWar = null; continue; }
    const parentProvs = countryProvinces(state, c.id);
    const rebelProvs = countryProvinces(state, rebel.id);
    const rebelHasArmy = state.armies.some(a => a.country === rebel.id && a.strength > 0.2);
    const parentHasArmy = state.armies.some(a => a.country === c.id && a.strength > 0.2);
    // The rising has been crushed: no provinces and no field army, or the old government holds overwhelming force for a long time.
    if (!rebelProvs.length && !rebelHasArmy) { endCivilWar(state, c.id, 'victory', { merciful: true }); continue; }
    if (c.defeated || (!parentProvs.length && !parentHasArmy)) { endCivilWar(state, c.id, info.faction === 'separatists' ? 'secession' : 'revolution'); continue; }
    const capitalHeld = state.provinces[c.capital]?.controller === info.rebelId;
    const rebelShare = rebelProvs.length / Math.max(1, parentProvs.length + rebelProvs.length);
    const totalDays = state.dayCount - info.startedDay;
    // Complete rebel victory: the capital and most of the old realm are in rebel hands and the old army is gone.
    if ((capitalHeld && rebelShare >= 0.5 && !parentHasArmy) || rebelShare >= 0.78) {
      endCivilWar(state, c.id, info.faction === 'separatists' && !capitalHeld ? 'secession' : 'revolution');
      continue;
    }
    // AI governments seek a settlement when the war drags on or turns against them; the player decides for their own realm.
    const isAI = state.observer || !isHumanSeat(state, c.id);
    if (isAI) {
      // A rising that holds almost no ground for years has lost its cause, even if the old government is not war-weary.
      if (totalDays > 1800 && rebelShare < 0.25) { endCivilWar(state, c.id, 'victory', { merciful: true }); continue; }
      if (totalDays > 720 && (c.warExhaustion || 0) > 40 && rebelShare < 0.6) { endCivilWar(state, c.id, 'victory', { merciful: true }); continue; }
      if (totalDays > 480 && rebelShare >= 0.4 && (c.warExhaustion || 0) > 22) { endCivilWar(state, c.id, 'compromise'); continue; }
    }
    void war;
  }
}

// Monthly crisis pass for every realm with a normal government. Rebels are handled through processCivilWarMonth on the parent.
export function processCrisisMonth(state) {
  for (const c of Object.values(state.countries)) {
    if (c.defeated || c.isRebel) continue;
    updateCrisisState(state, c);
    if (c.civilWar) { continue; }
    const pressure = c.crisis.pressure;
    // Civil war breaks out only from a deep, lasting crisis with low stability and real support for a faction.
    if (state.dayCount > 60 && pressure >= 54 && (c.stability ?? 55) < 58 && state.dayCount - (c.lastCivilWarEndDay ?? -999) > 550) {
      const fid = pickFaction(state, c);
      const support = factionSupport(state, c, fid);
      const p = 0.10 + Math.max(0, pressure - 54) * 0.015 + Math.max(0, support - 22) * 0.005;
      if (support >= 22 && chance(state, p)) {
        startCivilWar(state, c.id, fid, { cause: 'political_crisis' });
      }
    }
  }
  processCivilWarMonth(state);
}

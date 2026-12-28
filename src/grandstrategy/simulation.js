// Grand Strategy simulation scheduler: calendar ticks, scheduled economy/politics/military processing, history and victory checks.
import { GS_SCENARIO_BY_ID, GS_SCENARIOS } from './data_world.js';
import { getWorld } from './worldmap.js';
import {
  getCountry, countryProvinces, controlledProvinces, addHistory, notify, advanceDate, dateKey, formatDate, recordYearlyStats,
  countryScore, eraOf, getRankings, clampNum, addProvinceHistory, normalizeDifficulty, provinceLandmarks,
  provinceCityIdentityId, settlementTierOf, provinceCarryingCapacity,
} from './state.js';
import { processConstruction, processMonth } from './economy.js';
import { processLegacyDay } from './legacy.js';
import { processResearchFocus, processPoliticsMonth, processRulerLifecycle } from './politics.js';
import { updateMilitaryDay } from './military.js';
import { aiTickAll } from './ai.js';
import { updateWarScores, processDiplomacyMonth, worldTension } from './diplomacy.js';
import { initializeObjectives, processObjectives } from './objectives.js';
import { GS_ESTATES, GS_ESTATE_KEYS, GS_DOCTRINE_KEYS, GS_DOCTRINES } from './data_politics.js';
import { processCrisisMonth } from './crisis.js';
import { processSocietyMonth } from './society.js';
import { processLivingWorldMonth } from './livingworld.js';
import { processEspionageDay, processEspionageMonth } from './espionage.js';
import { initializeEmpires, processEmpiresMonth, processEmpiresLateMonth } from './empires.js';

// Rebuild non-serialised world links and fill fields on older saves.
export function initializeState(state, worldOverride = null) {
  if (!state || typeof state !== 'object') throw new Error('Invalid Grand Strategy state.');
  if (state.schema === undefined) state.schema = 1;
  if (state.multiplayer === undefined) state.multiplayer = null;
  if (state.multiplayer && typeof state.multiplayer === 'object') {
    state.multiplayer.enabled = state.multiplayer.enabled !== false;
    state.multiplayer.version = state.multiplayer.version || 1;
    state.multiplayer.seats = state.multiplayer.seats || {};
    if (!state.multiplayer.hostCountry) state.multiplayer.hostCountry = state.playerId;
  }
  // Saves made before 2.0.0 keep their original 96-province world; new games default to the expanded world.
  const provCount = Object.keys(state.provinces || {}).length;
  const worldDetail = state.settings?.worldDetail || (provCount > 0 && provCount <= 96 ? 'classic' : 'expanded');
  if (!state.world || worldOverride) {
    const world = worldOverride || getWorld(state.seed || 1066, worldDetail);
    Object.defineProperty(state, 'world', { value: world, enumerable: false, writable: true, configurable: true });
  }
  if (state.settings) state.settings.worldDetail = state.world?.detail || worldDetail;
  if (!state.seed) state.seed = state.world?.seed || 1066;
  if (!state.rng) state.rng = 1;
  state.diplomacy = state.diplomacy || {};
  state.diplomacy.relations = state.diplomacy.relations || {};
  state.diplomacy.trust = state.diplomacy.trust || {};
  state.diplomacy.treaties = state.diplomacy.treaties || [];
  state.diplomacy.vassals = state.diplomacy.vassals || {};
  state.diplomacy.offers = state.diplomacy.offers || [];
  state.diplomacy.marriages = state.diplomacy.marriages || [];
  state.diplomacy.rivals = state.diplomacy.rivals || [];
  state.diplomacy.memories = state.diplomacy.memories || [];
  state.diplomacy.favors = state.diplomacy.favors || {};
  state.diplomacy.loans = state.diplomacy.loans || [];
  state.diplomacy.coalitions = state.diplomacy.coalitions || [];
  state.diplomacy.conferences = state.diplomacy.conferences || [];
  state.diplomacy.ultimatums = state.diplomacy.ultimatums || [];
  state.diplomacy.sanctions = state.diplomacy.sanctions || [];
  state.diplomacy.congresses = state.diplomacy.congresses || [];
  state.diplomacy.history = state.diplomacy.history || [];
  state.diplomacy.guarantees = state.diplomacy.guarantees || [];
  if (state.diplomacy.conferenceUntil === undefined) state.diplomacy.conferenceUntil = null;
  state.inflation = state.inflation || { index: 100, rate: 0, moneySupply: 0, output: 0, history: [] };
  if (!Number.isFinite(state.inflation.index)) state.inflation.index = 100;
  state.inflation.history = state.inflation.history || [];
  state.mapHistory = state.mapHistory || [];
  state.wars = state.wars || [];
  state.armies = state.armies || [];
  state.fleets = state.fleets || [];
  state.battles = state.battles || [];
  state.battleReports = state.battleReports || [];
  state.frontlines = state.frontlines || [];
  state.trade = state.trade || { prices: {}, agreements: [] };
  state.trade.agreements = state.trade.agreements || [];
  state.trade.prices = state.trade.prices || {};
  state.trade.regional = state.trade.regional || {};
  state.trade.priceHistory = state.trade.priceHistory || [];
  state.trade.pressures = state.trade.pressures || {};
  state.demographics = state.demographics || { history: [], last: null, yearAcc: null };
  state.demographics.history = state.demographics.history || [];
  if (!('last' in state.demographics)) state.demographics.last = null;
  if (!('yearAcc' in state.demographics)) state.demographics.yearAcc = null;
  state.events = state.events || { queue: [], cooldowns: {} };
  state.events.queue = state.events.queue || [];
  state.events.cooldowns = state.events.cooldowns || {};
  state.history = state.history || [];
  state.notifications = state.notifications || [];
  state.wonders = state.wonders && typeof state.wonders === 'object' ? state.wonders : {};
  state.stats = state.stats || { yearly: [] };
  state.stats.yearly = state.stats.yearly || [];
  state.victory = state.victory || { achieved: false, winner: null, condition: null, continued: false };
  state.nextId = state.nextId || {};
      for (const k of ['army', 'fleet', 'war', 'battle', 'treaty', 'trade', 'history', 'notification', 'event', 'front', 'construct', 'memory', 'loan', 'coalition', 'conference', 'mission', 'sanction', 'ultimatum', 'rebel', 'bond']) {
    if (!state.nextId[k]) state.nextId[k] = k === 'trade' ? 2 : 1;
  }
  state.settings = state.settings || { mapMode: 'political', showBorders: true, showLabels: true, textScale: 1, colorblind: false };
  if (state.settings.historyYear === undefined) state.settings.historyYear = null;
  state.settings.difficulty = normalizeDifficulty(state.settings.difficulty);
  state.settings.worldDetail = state.world?.detail || worldDetail;
  if (state.worldTension === undefined) state.worldTension = 0;
  state.observer = state.observer || state.playerId === null;
  if (state.scenarioId && !GS_SCENARIO_BY_ID[state.scenarioId]) state.scenarioId = GS_SCENARIOS[0].id;
  for (const c of Object.values(state.countries || {})) {
    c.construction = c.construction || [];
    c.modifiers = c.modifiers || [];
    c.focusDone = c.focusDone || [];
    c.techs = c.techs || {};
    c.decisions = c.decisions || {};
    c.estates = c.estates || {};
    c.court = c.court || { active: {}, candidates: {}, history: [] };
    c.court.active = c.court.active || {}; c.court.candidates = c.court.candidates || {};
    c.generals = c.generals || []; c.admirals = c.admirals || [];
    c.family = c.family || [];
    c.traits = c.traits || [];
    c.intel = c.intel || { network: 20, counter: 20 };
    c.intel.network = Number.isFinite(c.intel.network) ? c.intel.network : 20;
    c.intel.counter = Number.isFinite(c.intel.counter) ? c.intel.counter : 20;
    c.intel.networks = c.intel.networks || {};
    c.intel.secrets = c.intel.secrets || {};
    c.intel.missions = c.intel.missions || [];
    c.crisis = c.crisis || { pressure: 0, stage: 'calm', sinceDay: 0, peak: 0 };
    if (!Number.isFinite(c.crisis.pressure)) c.crisis.pressure = 0;
    if (!['calm', 'tension', 'crisis', 'civil_war', 'revolution'].includes(c.crisis.stage)) c.crisis.stage = 'calm';
    if (c.civilWar === undefined) c.civilWar = null;
    if (c.lastRevolutionDay === undefined) c.lastRevolutionDay = null;
    if (c.lastCrisisDay === undefined) c.lastCrisisDay = null;
    if (c.lastSpyScandalDay === undefined) c.lastSpyScandalDay = null;
    if (c.lastUltimatumDay === undefined) c.lastUltimatumDay = null;
    if (!c.occupationPolicy) c.occupationPolicy = 'measured';
    c.chronicle = Array.isArray(c.chronicle) ? c.chronicle : [];
    if (!c.chronicle.length && state.history && state.history.length) {
      for (const h of state.history) if (h.countryId === c.id) {
        const ce = { day: h.day, date: h.date, year: h.year, type: h.type, text: h.text, importance: h.importance || 1 };
        if (h.key) { ce.key = h.key; ce.vars = h.vars; }
        c.chronicle.push(ce);
      }
      if (c.chronicle.length > 260) c.chronicle.splice(0, c.chronicle.length - 260);
    }
    c.ai = c.ai || { personality: c.personality || 'balanced', lastThink: -999 };
    c.ai.decisions = Array.isArray(c.ai.decisions) ? c.ai.decisions : [];
    c.ai.goals = c.ai.goals || [];
    c.ai.threats = Array.isArray(c.ai.threats) ? c.ai.threats : [];
    if (!c.ai.prep) c.ai.prep = null;
    if (!c.ai.strategySince) c.ai.strategySince = c.ai.grandStrategySince ?? -999;
    c.bonds = Array.isArray(c.bonds) ? c.bonds : [];
    if (!c.creditRating) c.creditRating = 'BBB';
    if (!c.reconstruction) c.reconstruction = { active: false, spend: 0, need: 0, provinces: 0 };
    if (!Number.isFinite(c.reconstructionSpend)) c.reconstructionSpend = 0;
    if (!c.warToll) c.warToll = { active: false, years: 0 };
    if (!c.ai.decisions) c.ai.decisions = [];
    if (c.societySummary === undefined) c.societySummary = null;
    if (c.ai.grandStrategy === undefined) c.ai.grandStrategy = null;
    if (c.ai.grandStrategySince === undefined) c.ai.grandStrategySince = -999;
    if (c.ai.invasionPlan === undefined) c.ai.invasionPlan = null;
    c.achievements = c.achievements || [];
    c.achievementDates = c.achievementDates || {};
    c.wondersBuilt = Array.isArray(c.wondersBuilt) ? c.wondersBuilt : [];
    if (c.activeWonder === undefined) c.activeWonder = null;
    if (c.goldenAge === undefined) c.goldenAge = null;
    c.goldenAges = Array.isArray(c.goldenAges) ? c.goldenAges : [];
    if (c.lastGoldenAgeEndDay === undefined) c.lastGoldenAgeEndDay = null;
    c.ai.difficulty = state.settings.difficulty;
    c.ai.lastPlan = c.ai.lastPlan || null;
    c.region = c.region || '';
    c.policies = c.policies || { culture: 'cultural_autonomy', religion: 'established_faith' };
    c.economy = c.economy || { lastMonth: null, history: [] };
    c.economy.history = c.economy.history || [];
    c.budget = c.budget || { army: 1, works: 1, court: 1 };
    for (const k of ['army', 'works', 'court']) { const v = Number(c.budget[k]); c.budget[k] = v === 0 || v === 1 || v === 2 ? v : 1; }
    c.cycle = c.cycle || { phase: 'Stable', momentum: 0, outputIndex: 100, sinceYear: state.date?.year || 1066, badMonths: 0, goodMonths: 0, ema: null, history: [] };
    c.cycle.history = c.cycle.history || [];
    if (!['Boom', 'Stable', 'Recession', 'Depression'].includes(c.cycle.phase)) c.cycle.phase = 'Stable';
    if (!Number.isFinite(c.diplomaticReputation)) c.diplomaticReputation = 50;
    c.objectives = c.objectives || [];
    c.ai.goals = c.ai.goals || [];
    if (!c.traits) c.traits = [];
    c.ruler = c.ruler || { name: 'Regent', age: 30, adm: 4, dip: 4, mil: 4, traits: [], dynasty: c.dynasty || 'Unknown' };
    if (!c.ruler.alignment) c.ruler.alignment = 'Traditionalist';
    if (!Array.isArray(c.rulerLineage)) { c.rulerLineage = [{ name: c.ruler.name, dynasty: c.dynasty || c.ruler.dynasty, age: c.ruler.age, adm: c.ruler.adm, dip: c.ruler.dip, mil: c.ruler.mil, alignment: c.ruler.alignment, traits: (c.ruler.traits || []).slice(), birthYear: c.ruler.birthYear, reignStart: c.ruler.reignStart, reignEnd: null, ageAtDeath: null }]; }
    if (c.regency === undefined) c.regency = null;
    if (c.successionCrisis === undefined) c.successionCrisis = null;
    if (!GS_DOCTRINES[c.doctrine]) c.doctrine = 'feudal_host';
    if (c.lastDoctrineChange === undefined) c.lastDoctrineChange = -999;
    c.libertyDesire = c.libertyDesire ?? 0;
    c.techLag = c.techLag ?? 0;
    c.projects = c.projects || {};
    if (c.activeProject === undefined) c.activeProject = null;
    c.chains = c.chains || {};
    if (c.lastWarEndDay === undefined) c.lastWarEndDay = null;
    if (c.lastWarStartDay === undefined) c.lastWarStartDay = null;
    if (c.lastWarLostDay === undefined) c.lastWarLostDay = null;
    if (c.lastSuccessionDay === undefined) c.lastSuccessionDay = null;
    if (c.lastTradeTreatyDay === undefined) c.lastTradeTreatyDay = null;
    if (c.lastGreatWorkDay === undefined) c.lastGreatWorkDay = null;
    if (c.lastGreatWorkProvince === undefined) c.lastGreatWorkProvince = null;
    if (c.lastGreatWorkProject === undefined) c.lastGreatWorkProject = null;
    c.overextension = Number.isFinite(c.overextension) ? c.overextension : 0;
    c.resourceBalance = c.resourceBalance || {};
    c.shortages = c.shortages || [];
    c.peaceDays = c.peaceDays || 0;
    c.history = c.history || [];
    for (const k of GS_ESTATE_KEYS) if (!c.estates[k]) c.estates[k] = { influence: GS_ESTATES[k]?.influence ?? 20, loyalty: GS_ESTATES[k]?.loyalty ?? 55, wealth: GS_ESTATES[k]?.wealth ?? 30 };
  }
  for (const p of Object.values(state.provinces || {})) {
    p.buildings = p.buildings || {};
    p.history = p.history || [];
    p.devastation = p.devastation || 0;
    p.stability = p.stability ?? 55;
    p.buildingsQueue = p.buildingsQueue || [];
    p.industry = p.industry ?? 0.6 + (p.economy || 1) * 0.3;
    p.livingStandard = p.livingStandard ?? 45;
    p.unemployment = p.unemployment ?? 0.06;
    p.literacy = p.literacy ?? 0.12;
    p.climate = p.climate ?? 'Temperate';
    p.landmarks = Array.isArray(p.landmarks) ? p.landmarks : provinceLandmarks(p);
    p.migrationNet = p.migrationNet ?? 0;
    p.minorities = Array.isArray(p.minorities) ? p.minorities.filter(m => m && m.culture && m.culture !== p.culture && m.share > 0) : [];
    p.culturalAutonomy = Number.isFinite(p.culturalAutonomy) ? p.culturalAutonomy : 0;
    p.culturalTension = Number.isFinite(p.culturalTension) ? p.culturalTension : 0;
    p.resistance = Number.isFinite(p.resistance) ? p.resistance : 0;
    if (p.identity === undefined) { let id = null; try { id = provinceCityIdentityId(p); } catch { id = null; } p.identity = id; }
    if (p.identitySinceYear === undefined) p.identitySinceYear = p.identity ? (state.date?.year || 0) : null;
    if (!p.settlementTier) { let st = 1; try { st = settlementTierOf(p); } catch { st = 1; } p.settlementTier = st; }
    if (p.siege === undefined) p.siege = null;
    if (!Array.isArray(p.minorities)) p.minorities = [];
    if (p.wonder === undefined) p.wonder = null;
    if (p.wonderBuiltDay === undefined) p.wonderBuiltDay = null;
    p.migrationIn = Number.isFinite(p.migrationIn) ? p.migrationIn : 0;
    p.migrationOut = Number.isFinite(p.migrationOut) ? p.migrationOut : 0;
    p.refugeeIn = Number.isFinite(p.refugeeIn) ? p.refugeeIn : 0;
    p.refugeesOut = Number.isFinite(p.refugeesOut) ? p.refugeesOut : 0;
    if (!Number.isFinite(p.independence)) p.independence = 0;
    if (!Number.isFinite(p.rebuildProgress)) p.rebuildProgress = Math.max(0, 100 - (p.devastation || 0) * 4);
    if (!Number.isFinite(p.entrenchment)) p.entrenchment = 0;
    if (!Number.isFinite(p.investment)) p.investment = 0;
    if (p.specialization == null) { try { p.specialization = provinceSpecialization(p); } catch { p.specialization = null; } }
    if (!p.demography) { const cap = provinceCarryingCapacity(state, p); p.demography = { birthRate: 1.05, deathRate: 0.75, births: 0, deaths: 0, natural: 0, growthRate: 0, urbanShare: p.urbanShare || 0.15, crowd: Math.round((p.population / Math.max(1000, cap)) * 100) / 100, war: false, famine: false, occupied: false }; }
  }
  for (const a of state.armies || []) { if (a.equipment === undefined) a.equipment = 70; if (a.supplyNeed === undefined) a.supplyNeed = a.strength * 0.8; }
  for (const f of state.frontlines || []) f.armies = f.armies || [];
  for (const c of Object.values(state.countries || {})) initializeObjectives(state, c);
  initializeEmpires(state);
  // Saves from before schema 2 have no yearly map history yet: record a baseline snapshot for the current year.
  if (state.mapHistory.length === 0 && state.provinces && state.countries && Object.keys(state.provinces).length) {
    state.stats = state.stats || { yearly: [] }; state.stats.yearly = state.stats.yearly || [];
    recordYearlyStats(state, true);
  }
  return state;
}

export function rebuildDerived(state) {
  // Recompute cached values from authoritative province and country fields.
  for (const p of Object.values(state.provinces)) {
    const geo = state.world.provinces.find(g => g.id === p.id) || state.world.provinces[p.index];
    if (geo) { p.index = geo.index; p.terrain = geo.terrain; if (!p.supplyCapacity) p.supplyCapacity = 8; }
  }
  updateWarScores(state);
  return state;
}

export const SPEED_MS_PER_DAY = { 0: 0, 1: 260, 2: 140, 3: 80, 4: 45, 5: 22 };

export function advanceDay(state) {
  state.dayCount++;
  advanceDate(state.date, 1);
  // --- daily scheduled updates
  processConstruction(state);
  processLegacyDay(state);
  processResearchFocus(state);
  updateMilitaryDay(state);
  processEspionageDay(state);
  processCollapse(state);
  aiTickAll(state);

  const d = state.date;
  // --- monthly budget and politics on the first day of each month
  if (d.day === 1) {
    processEmpiresMonth(state);
    processMonth(state);
    processSocietyMonth(state);
    processLivingWorldMonth(state);
    processCrisisMonth(state);
    processPoliticsMonth(state);
    processEmpiresLateMonth(state);
    processRulerLifecycle(state);
    processDiplomacyMonth(state);
    processEspionageMonth(state);
    updateWarScores(state);
    processObjectives(state);
  }
  // --- yearly demographics, history and victory evaluation
  if (d.month === 1 && d.day === 1) {
    recordYearlyStats(state);
    state.worldTension = worldTension(state);
    checkVictory(state);
    cleanupDefeated(state);
  }
  // Monthly event chances are handled by checkCountryEvents inside processPoliticsMonth.
  return state;
}

export function simulateDays(state, days, opts = {}) {
  let processed = 0;
  for (let i = 0; i < days; i++) {
    advanceDay(state);
    processed++;
    if (opts.stopOnVictory && state.victory.achieved && !opts.continueAfterVictory) break;
  }
  return { days: processed, date: formatDate(state.date), dateKey: dateKey(state.date), dayCount: state.dayCount };
}

// A realm that has lost control of every province and has no field army for 180 days collapses under occupation.
export function collapseCountry(state, c) {
  const owned = countryProvinces(state, c.id);
  for (const p of owned) {
    const ctrl = state.countries[p.controller];
    if (ctrl && ctrl.id !== c.id && !ctrl.defeated) {
      p.owner = ctrl.id; p.controller = ctrl.id; p.occupiedSince = null;
      addProvinceHistory(state, p, 'collapse', `${p.name} passed to ${ctrl.name} after ${c.name} collapsed.`, { key: 'province.collapse', vars: { province: p.name, controller: ctrl.name, country: c.name } });
    }
  }
  for (const w of state.wars) {
    if (w.ended) continue;
    if (w.attackers.includes(c.id) || w.defenders.includes(c.id)) {
      w.ended = true; w.endDate = formatDate(state.date); w.peaceTerms = { collapse: c.id };
      w.history.push({ day: state.dayCount, text: `${c.name} collapsed under occupation.` });
    }
  }
  state.fleets = state.fleets.filter(f => f.country !== c.id);
  state.frontlines = (state.frontlines || []).filter(f => f.country !== c.id && f.against !== c.id);
  c.construction = []; c.research = null; c.focus = null;
  c.collapseSince = null;
  c.defeated = Object.values(state.provinces).every(p => p.owner !== c.id);
  addHistory(state, { type: 'defeat', countryId: c.id, text: `${c.name} collapsed under enemy occupation and ceased to exist.`, importance: 4, key: 'history.collapse', vars: { country: c.name } });
  if (state.playerId === c.id) notify(state, c.id, 'warn', `${c.name} has collapsed under enemy occupation.`, { key: 'notify.collapse', vars: { country: c.name } });
}
export function processCollapse(state) {
  for (const c of Object.values(state.countries)) {
    if (c.defeated) continue;
    const owned = countryProvinces(state, c.id);
    if (!owned.length) { c.defeated = true; continue; }
    const controlled = owned.filter(p => p.controller === c.id);
    const hasArmy = state.armies.some(a => a.country === c.id && a.strength > 0.2);
    if (!controlled.length && !hasArmy) {
      if (c.collapseSince == null) c.collapseSince = state.dayCount;
      else if (state.dayCount - c.collapseSince >= 365) collapseCountry(state, c);
    } else c.collapseSince = null;
  }
}

function cleanupDefeated(state) {
  for (const c of Object.values(state.countries)) {
    if (c.defeated) continue;
    const owned = countryProvinces(state, c.id);
    if (!owned.length && state.dayCount > 30) {
      c.defeated = true;
      addHistory(state, { type: 'defeat', countryId: c.id, text: `${c.name} has ceased to exist as a realm.`, importance: 3, key: 'history.ceased', vars: { country: c.name } });
    }
  }
}

export function checkVictory(state) {
  if (!state || !state.countries) return null;
  const years = state.date.year;
  const active = Object.values(state.countries).filter(c => !c.defeated);
  const ranked = getRankings(state);
  const achieved = [];
  for (const c of active) {
    const provs = controlledProvinces(state, c.id);
    const owned = countryProvinces(state, c.id);
    if (!c.achievements) c.achievements = [];
    const add = (id) => {
      if (!c.achievementDates) c.achievementDates = {};
      if (!c.achievementDates[id]) c.achievementDates[id] = formatDate(state.date);
      if (!c.achievements.includes(id)) { c.achievements.push(id); achieved.push({ id, countryId: c.id }); }
    };
    // Victory conditions follow the GS_VICTORIES descriptions: each needs a leading position, not one raw number.
    const allyIds = new Set(state.diplomacy.treaties.filter(t => (t.type === 'alliance' || t.type === 'federation') && (t.a === c.id || t.b === c.id)).map(t => t.a === c.id ? t.b : t.a));
    const sideControl = Object.values(state.provinces).filter(p => p.controller === c.id || allyIds.has(p.controller)).length;
    const totalProvs = Object.keys(state.provinces).length || 192;
    const others = active.filter(o => o.id !== c.id);
    const maxOf = (fn) => others.reduce((m, o) => Math.max(m, fn(o)), -1e9);
    const econOf = (o) => countryProvinces(state, o.id).reduce((n, p) => n + (p.economy * (p.population / 1000) * 0.045 + (p.buildings.market || 0) * 2.2), 0);
    const techCount = Object.keys(c.techs || {}).length;
    const allianceCount = allyIds.size;
    if (sideControl >= Math.ceil(totalProvs / 2)) add('territorial_dominance');
    if (econOf(c) > maxOf(econOf) && c.treasury >= 2000) add('economic_supremacy');
    if (allianceCount >= 3 && c.prestige > maxOf(o => o.prestige || 0)) add('diplomatic_influence');
    if ((c.cultureInfluence || 0) > maxOf(o => o.cultureInfluence || 0) && c.stability > 65) add('cultural_influence');
    if (techCount >= 14 && techCount > maxOf(o => Object.keys(o.techs || {}).length)) add('technological_leadership');
    if ((c.religiousInfluence || 0) > maxOf(o => o.religiousInfluence || 0) && (c.tolerance || 0) > 60) add('religious_influence');
    if (c.dynasty && c.prestige >= 150 && !c.regency && !c.successionCrisis && !!c.heir) add('dynastic_prestige');
    const sc = GS_SCENARIO_BY_ID[state.scenarioId];
    const endY = state.endDate?.year || (sc ? Number(String(sc.endDate).slice(0, 4)) : 1200);
    if (years >= endY && !(state.diplomacy.vassals || {})[c.id]) add('endurance');
    if ((c.objectives || []).length && c.objectives.every(o => o.done)) add('national_objectives');
    if ((c.wondersBuilt || []).length >= 3) add('master_builder');
    if ((c.goldenAges || []).length >= 1 && (c.wondersBuilt || []).length >= 1) add('golden_age');
    // Active temporary modifiers with historic milestones
    if (owned.length === 0) continue;
  }
  // Record the first achievement globally for the victory banner, independent of a single generic score.
  if (achieved.length && !state.victory.achieved) {
    const first = achieved[0];
    const c = state.countries[first.countryId];
    state.victory = { achieved: true, winner: first.countryId, condition: first.id, date: formatDate(state.date), day: state.dayCount, continued: false };
    addHistory(state, { type: 'victory', countryId: first.countryId, text: `${c.name} achieved ${first.id.replace(/_/g, ' ')} in ${years}.`, importance: 3, key: 'history.victory', vars: { country: c.name, victory: first.id.replace(/_/g, ' '), years } });
    if (state.playerId === first.countryId) notify(state, first.countryId, 'good', `Victory: ${first.id.replace(/_/g, ' ')}!`, { key: 'notify.victory', vars: { victory: first.id.replace(/_/g, ' ') } });
  }
  // Store top-level per-country victory status as required by the country model.
  for (const c of Object.values(state.countries)) c.victoryStatus = c.achievements || [];
  return state.victory;
}

export function worldSummary(state) {
  const rankings = getRankings(state);
  return {
    date: formatDate(state.date), era: eraOf(state.date.year), scenario: GS_SCENARIO_BY_ID[state.scenarioId]?.name || state.scenarioId,
    rankings, activeWars: state.wars.filter(w => !w.ended).length, countries: Object.keys(state.countries).length,
    battles: state.battles.filter(b => b.status === 'active').length, victory: state.victory,
  };
}

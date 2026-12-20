// Grand Strategy simulation scheduler: calendar ticks, scheduled economy/politics/military processing, history and victory checks.
import { GS_SCENARIO_BY_ID, GS_SCENARIOS } from './data_world.js';
import { getWorld } from './worldmap.js';
import {
  getCountry, countryProvinces, controlledProvinces, addHistory, notify, advanceDate, dateKey, formatDate, recordYearlyStats,
  countryScore, eraOf, getRankings, clampNum,
} from './state.js';
import { processConstruction, processMonth } from './economy.js';
import { processResearchFocus, processPoliticsMonth, processRulerLifecycle } from './politics.js';
import { updateMilitaryDay } from './military.js';
import { aiTickAll } from './ai.js';
import { updateWarScores } from './diplomacy.js';

// Rebuild non-serialised world links and fill fields on older saves.
export function initializeState(state, worldOverride = null) {
  if (!state || typeof state !== 'object') throw new Error('Invalid Grand Strategy state.');
  if (state.schema === undefined) state.schema = 1;
  if (!state.world || worldOverride) {
    const world = worldOverride || getWorld(state.seed || 1066);
    Object.defineProperty(state, 'world', { value: world, enumerable: false, writable: true, configurable: true });
  }
  if (!state.seed) state.seed = state.world?.seed || 1066;
  if (!state.rng) state.rng = 1;
  state.diplomacy = state.diplomacy || {};
  state.diplomacy.relations = state.diplomacy.relations || {};
  state.diplomacy.trust = state.diplomacy.trust || {};
  state.diplomacy.treaties = state.diplomacy.treaties || [];
  state.diplomacy.vassals = state.diplomacy.vassals || {};
  state.diplomacy.offers = state.diplomacy.offers || [];
  state.diplomacy.marriages = state.diplomacy.marriages || [];
  state.wars = state.wars || [];
  state.armies = state.armies || [];
  state.fleets = state.fleets || [];
  state.battles = state.battles || [];
  state.battleReports = state.battleReports || [];
  state.frontlines = state.frontlines || [];
  state.trade = state.trade || { prices: {}, agreements: [] };
  state.trade.agreements = state.trade.agreements || [];
  state.trade.prices = state.trade.prices || {};
  state.events = state.events || { queue: [], cooldowns: {} };
  state.events.queue = state.events.queue || [];
  state.events.cooldowns = state.events.cooldowns || {};
  state.history = state.history || [];
  state.notifications = state.notifications || [];
  state.stats = state.stats || { yearly: [] };
  state.stats.yearly = state.stats.yearly || [];
  state.victory = state.victory || { achieved: false, winner: null, condition: null, continued: false };
  state.nextId = state.nextId || {};
  for (const k of ['army', 'fleet', 'war', 'battle', 'treaty', 'trade', 'history', 'notification', 'event', 'front', 'construct']) {
    if (!state.nextId[k]) state.nextId[k] = k === 'trade' ? 2 : 1;
  }
  state.settings = state.settings || { mapMode: 'political', showBorders: true, showLabels: true, textScale: 1, colorblind: false };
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
    c.achievements = c.achievements || [];
    c.policies = c.policies || { culture: 'cultural_autonomy', religion: 'established_faith' };
    c.economy = c.economy || { lastMonth: null, history: [] };
    c.economy.history = c.economy.history || [];
    c.ai = c.ai || { personality: c.personality || 'balanced', lastThink: -999 };
    if (!c.traits) c.traits = [];
  }
  for (const p of Object.values(state.provinces || {})) {
    p.buildings = p.buildings || {};
    p.devastation = p.devastation || 0;
    p.stability = p.stability ?? 55;
    p.buildingsQueue = p.buildingsQueue || [];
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
  processResearchFocus(state);
  updateMilitaryDay(state);
  processCollapse(state);
  aiTickAll(state);

  const d = state.date;
  // --- monthly budget and politics on the first day of each month
  if (d.day === 1) {
    const prevPaused = state.paused; void prevPaused;
    processMonth(state);
    processPoliticsMonth(state);
    processRulerLifecycle(state);
    updateWarScores(state);
  }
  // --- yearly demographics, history and victory evaluation
  if (d.month === 1 && d.day === 1) {
    recordYearlyStats(state);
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
    if (ctrl && ctrl.id !== c.id && !ctrl.defeated) { p.owner = ctrl.id; p.controller = ctrl.id; p.occupiedSince = null; }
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
  addHistory(state, { type: 'defeat', countryId: c.id, text: `${c.name} collapsed under enemy occupation and ceased to exist.`, importance: 4 });
  if (state.playerId === c.id) notify(state, c.id, 'warn', `${c.name} has collapsed under enemy occupation.`);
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
      addHistory(state, { type: 'defeat', countryId: c.id, text: `${c.name} has ceased to exist as a realm.`, importance: 3 });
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
    const add = (id) => { if (!c.achievements.includes(id)) { c.achievements.push(id); achieved.push({ id, countryId: c.id }); } };
    if (provs.length >= 24) add('territorial_dominance');
    if (c.treasury >= 1600 && c.income >= 180) add('economic_supremacy');
    if (c.prestige >= 70 && state.diplomacy.treaties.filter(t => t.type === 'alliance' && (t.a === c.id || t.b === c.id)).length >= 2) add('diplomatic_influence');
    if ((c.cultureInfluence || 0) >= 55) add('cultural_influence');
    if (Object.keys(c.techs || {}).length >= 10) add('technological_leadership');
    if ((c.religiousInfluence || 0) >= 55) add('religious_influence');
    if (c.dynasty && (c.dynastyPrestige || c.prestige) >= 60 && c.legitimacy >= 65 && (c.focusDone || []).length >= 4) add('dynastic_prestige');
    const sc = GS_SCENARIO_BY_ID[state.scenarioId];
    const endY = state.endDate?.year || (sc ? Number(String(sc.endDate).slice(0, 4)) : 1200);
    if (years >= endY) add('endurance');
    if ((c.objectives || []).length && c.objectives.every(o => o.done)) add('national_objectives');
    // Active temporary modifiers with historic milestones
    if (owned.length === 0) continue;
  }
  // Record the first achievement globally for the victory banner, independent of a single generic score.
  if (achieved.length && !state.victory.achieved) {
    const first = achieved[0];
    const c = state.countries[first.countryId];
    state.victory = { achieved: true, winner: first.countryId, condition: first.id, date: formatDate(state.date), day: state.dayCount, continued: false };
    addHistory(state, { type: 'victory', countryId: first.countryId, text: `${c.name} achieved ${first.id.replace(/_/g, ' ')} in ${years}.`, importance: 3 });
    if (state.playerId === first.countryId) notify(state, first.countryId, 'good', `Victory: ${first.id.replace(/_/g, ' ')}!`);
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

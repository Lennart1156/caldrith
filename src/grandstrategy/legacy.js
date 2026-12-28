// Grand Strategy legacy layer (4.0.0): one-of-a-kind Wonders, Golden Ages and the Splendour that earns them.
// Every rule here is deterministic and uses the shared state so single-player, shared campaigns and saves agree.
import {
  GS_WONDERS, GS_WONDER_BY_ID, GS_BUILDING_BY_ID, GS_GOLDEN_AGE, GS_GOLDEN_AGE_BY_ID, GS_ACHIEVEMENT_BY_ID,
} from './data_world.js';
import {
  addHistory, addProvinceHistory, notify, isHumanSeat, formatDate, getProvince, effectiveModifiers,
} from './state.js';
import { t } from '../i18n.js';
import { canPayCost, payCost, applyProjectBoost, syncProvinceLandmarks } from './economy.js';
import { GS_CIV_STAGE_BY_ID } from './data_empires.js';
import { GS_TRADE } from './data_living.js';
import { aiNote } from './ai_log.js';

const r1 = (v) => Math.round(v * 10) / 10;

// Splendour is the realm's cultural and political standing. It comes from five real things, never from a raw score.
export function splendourOf(state, c) {
  if (!c) return { total: 0, prestige: 0, culture: 0, stability: 0, stage: 0, wonders: 0, threshold: GS_GOLDEN_AGE.splendourThreshold };
  const prestige = Math.max(0, Number(c.prestige) || 0) * 0.5;
  const culture = Math.max(0, Number(c.cultureInfluence) || 0) * 0.7;
  const stability = Math.max(-8, Math.min(16, ((Number(c.stability) || 50) - 50) * 0.25));
  const stage = (GS_CIV_STAGE_BY_ID[c.civStage]?.tier || 0) * 4;
  const wonders = (Array.isArray(c.wondersBuilt) ? c.wondersBuilt.length : 0) * 12;
  const total = r1(prestige + culture + stability + stage + wonders);
  return {
    total, prestige: r1(prestige), culture: r1(culture), stability: r1(stability), stage, wonders,
    threshold: GS_GOLDEN_AGE.splendourThreshold,
  };
}

export function activeGoldenAge(state, c) {
  return (c && c.goldenAge && (state.dayCount || 0) < c.goldenAge.endsDay) ? c.goldenAge : null;
}
export function goldenAgeDaysLeft(state, c) {
  const ga = activeGoldenAge(state, c);
  return ga ? Math.max(0, ga.endsDay - (state.dayCount || 0)) : 0;
}
export function goldenAgeBlockReason(state, c, type) {
  if (type != null && !GS_GOLDEN_AGE_BY_ID[type]) return t('Unknown golden age.');
  if (!c) return t('Unknown realm.');
  if (activeGoldenAge(state, c)) return t('A golden age is already underway.');
  const endDay = c.goldenAge ? c.goldenAge.endsDay : c.lastGoldenAgeEndDay;
  if (endDay != null && (state.dayCount || 0) - endDay < GS_GOLDEN_AGE.cooldownDays) return t('The realm must wait before another golden age.');
  if (splendourOf(state, c).total < GS_GOLDEN_AGE.splendourThreshold) return t('The realm does not have enough splendour for a golden age.');
  return null;
}

// Give a legacy achievement at once instead of waiting for the yearly achievement review.
export function awardLegacyAchievement(state, c, id, silent = false) {
  const def = GS_ACHIEVEMENT_BY_ID[id];
  if (!c || !def) return false;
  c.achievements = Array.isArray(c.achievements) ? c.achievements : [];
  c.achievementDates = c.achievementDates || {};
  if (c.achievements.includes(id)) return false;
  c.achievements.push(id);
  if (!c.achievementDates[id]) c.achievementDates[id] = formatDate(state.date);
  if (!silent && isHumanSeat(state, c.id)) notify(state, c.id, 'good', `Achievement unlocked: ${def.name}.`, { key: 'notify.achievement', vars: { achievement: def.name } });
  return true;
}

function finishGoldenAge(state, c) {
  const ga = c.goldenAge;
  if (!ga) return;
  const def = GS_GOLDEN_AGE_BY_ID[ga.type];
  c.goldenAges = Array.isArray(c.goldenAges) ? c.goldenAges : [];
  if (!c.goldenAges.some(x => x.type === ga.type && x.startedDay === ga.startedDay)) {
    c.goldenAges.push({ type: ga.type, startedDay: ga.startedDay, endedDay: ga.endsDay });
  }
  c.lastGoldenAgeEndDay = ga.endsDay;
  c.goldenAge = null;
  if (!def) return;
  addHistory(state, { type: 'goldenage', countryId: c.id, text: `${c.name}'s ${def.name} came to an end.`, importance: 3, key: 'history.goldenAgeEnd', vars: { country: c.name, age: def.name } });
  if (isHumanSeat(state, c.id)) notify(state, c.id, 'info', `The ${def.name} has ended.`, { key: 'notify.goldenAgeEnd', vars: { age: def.name } });
  if (c.wondersBuilt?.length) awardLegacyAchievement(state, c, 'golden_age');
}

// Begin a Golden Age. Splendour 65+, no active Golden Age and no cooldown since the last one ended.
export function startGoldenAge(state, c, type) {
  if (c.goldenAge && (state.dayCount || 0) >= c.goldenAge.endsDay) finishGoldenAge(state, c);
  const reason = goldenAgeBlockReason(state, c, type);
  if (reason) return { ok: false, reason };
  const def = GS_GOLDEN_AGE_BY_ID[type];
  c.goldenAge = { type: def.id, startedDay: state.dayCount || 0, endsDay: (state.dayCount || 0) + GS_GOLDEN_AGE.durationDays };
  c.goldenAges = Array.isArray(c.goldenAges) ? c.goldenAges : [];
  addHistory(state, { type: 'goldenage', countryId: c.id, text: `${c.name} entered the ${def.name}.`, importance: 4, key: 'history.goldenAgeStart', vars: { country: c.name, age: def.name } });
  if (isHumanSeat(state, c.id)) notify(state, c.id, 'good', `${def.name} begins!`, { key: 'notify.goldenAgeStart', vars: { age: def.name } });
  else aiNote(state, c, 'golden_age', { age: def.name, splendour: Math.round(splendourOf(state, c).total) });
  return { ok: true, goldenAge: c.goldenAge, splendour: splendourOf(state, c) };
}

// ---------------------------------------------------------------- Wonders
export function wonderRequirementText(def) {
  const req = def?.requires || {};
  const parts = [];
  if (req.building) parts.push(`${t(GS_BUILDING_BY_ID[req.building]?.name || req.building)} ${t('level')} ${req.level || 1}`);
  if (req.coastal) parts.push(t('coastal province'));
  if (req.minPopulation) parts.push(`${t('Population')} ${req.minPopulation}`);
  return parts.join(' · ') || t('None');
}

// Why this realm cannot begin this wonder in this province right now, or null when it can.
export function wonderBlockReason(state, c, wonderId, provinceId) {
  const def = GS_WONDER_BY_ID[wonderId];
  if (!def) return t('Unknown wonder.');
  if (!c) return t('Unknown realm.');
  if (c.activeWonder) return t('Your realm is already building a wonder.');
  if ((c.wondersBuilt || []).includes(wonderId)) return t('Your realm has already completed this wonder.');
  const reg = state.wonders && state.wonders[wonderId];
  if (reg) {
    if (reg.status === 'complete') return t('This wonder already stands in the world.');
    if (reg.owner === c.id) return t('Your realm is already building this wonder.');
    return t('Another realm is already building this wonder.');
  }
  const prov = getProvince(state, provinceId);
  if (!prov || prov.owner !== c.id || prov.controller !== c.id) return t('You can only build a wonder in one of your own provinces.');
  if (prov.wonder) return t('This province already holds a wonder.');
  const req = def.requires || {};
  if (req.coastal && !prov.port) return t('This wonder requires a coastal province with a harbour.');
  if (req.building && (prov.buildings?.[req.building] || 0) < (req.level || 1)) return t('This wonder requires a more advanced building in this province.');
  if (req.minPopulation && (prov.population || 0) < req.minPopulation) return t('This province is not populous enough for this wonder.');
  if (!canPayCost(c, def.cost)) return t('Not enough gold or materials for this wonder.');
  return null;
}

export function beginWonder(state, c, wonderId, provinceId) {
  const reason = wonderBlockReason(state, c, wonderId, provinceId);
  if (reason) return { ok: false, reason };
  const def = GS_WONDER_BY_ID[wonderId];
  const prov = getProvince(state, provinceId);
  const cost = { ...def.cost };
  payCost(state, c, cost);
  state.wonders = state.wonders && typeof state.wonders === 'object' ? state.wonders : {};
  const startedDay = state.dayCount || 0;
  c.activeWonder = { id: def.id, provinceId: prov.id, progress: 0, days: def.days, cost, startedDay };
  state.wonders[def.id] = { id: def.id, owner: c.id, provinceId: prov.id, status: 'building', startedDay, completedDay: null };
  addHistory(state, { type: 'wonder', countryId: c.id, text: `${c.name} began the ${def.name} in ${prov.name}.`, importance: 3, key: 'history.wonderStart', vars: { country: c.name, wonder: def.name, province: prov.name } });
  if (isHumanSeat(state, c.id)) notify(state, c.id, 'info', `Wonder begun: ${def.name} in ${prov.name}.`, { key: 'notify.wonderStart', vars: { wonder: def.name, province: prov.name } });
  else aiNote(state, c, 'wonder_started', { wonder: def.name, province: prov.name });
  return { ok: true, wonder: c.activeWonder, cost, days: def.days };
}

function completeWonder(state, c, ap, def, prov) {
  c.wondersBuilt = Array.isArray(c.wondersBuilt) ? c.wondersBuilt : [];
  if (!c.wondersBuilt.includes(def.id)) c.wondersBuilt.push(def.id);
  state.wonders = state.wonders && typeof state.wonders === 'object' ? state.wonders : {};
  state.wonders[def.id] = { id: def.id, owner: c.id, provinceId: prov.id, status: 'complete', startedDay: ap.startedDay, completedDay: state.dayCount };
  c.activeWonder = null;
  c.prestige = Math.max(0, (c.prestige || 0) + (def.prestige || 0));
  prov.wonder = def.id;
  prov.wonderBuiltDay = state.dayCount;
  applyProjectBoost(prov, def.provinceBoost);
  syncProvinceLandmarks(state, prov);
  addHistory(state, { type: 'wonder', countryId: c.id, text: `${c.name} completed the ${def.name} in ${prov.name}.`, importance: 4, key: 'history.wonderDone', vars: { country: c.name, wonder: def.name, province: prov.name } });
  addProvinceHistory(state, prov, 'wonder', `${def.name} was completed in ${prov.name}.`, { key: 'province.wonderDone', vars: { wonder: def.name, province: prov.name } });
  if (isHumanSeat(state, c.id)) notify(state, c.id, 'good', `Wonder completed: ${def.name}!`, { key: 'notify.wonderDone', vars: { wonder: def.name, province: prov.name } });
  else aiNote(state, c, 'wonder_completed', { wonder: def.name });
  if (c.wondersBuilt.length >= 3) awardLegacyAchievement(state, c, 'master_builder');
  if (c.wondersBuilt.length >= 1 && (c.goldenAges || []).length >= 1) awardLegacyAchievement(state, c, 'golden_age');
}

// Cancel a wonder under construction, release its claim and return half of the paid cost.
function cancelActiveWonder(state, c, reason, silent = false) {
  const ap = c.activeWonder;
  if (!ap) return null;
  const def = GS_WONDER_BY_ID[ap.id];
  const reg = state.wonders && state.wonders[ap.id];
  if (reg && reg.owner === c.id && reg.status === 'building') delete state.wonders[ap.id];
  const refund = {};
  for (const [k, v] of Object.entries(ap.cost || def?.cost || {})) {
    const half = Math.floor((Number(v) || 0) / 2);
    if (!half) continue;
    if (k === 'gold') c.treasury += half;
    else if (c.resources && k in c.resources) c.resources[k] = (c.resources[k] || 0) + half;
    refund[k] = half;
  }
  const prov = getProvince(state, ap.provinceId);
  c.activeWonder = null;
  const name = def?.name || ap.id;
  const provName = prov?.name || ap.provinceId;
  if (silent) return refund;
  if (reason === 'lost') {
    addHistory(state, { type: 'wonder', countryId: c.id, text: `${c.name} lost the unfinished ${name} when ${provName} was lost.`, importance: 2, key: 'history.wonderLost', vars: { country: c.name, wonder: name, province: provName } });
    if (isHumanSeat(state, c.id)) notify(state, c.id, 'warn', `The unfinished ${name} was lost with ${provName}. Half the cost was recovered.`, { key: 'notify.wonderLost', vars: { wonder: name, province: provName } });
  } else {
    addHistory(state, { type: 'wonder', countryId: c.id, text: `${c.name} stopped work on the ${name} in ${provName}.`, importance: 2, key: 'history.wonderCancelled', vars: { country: c.name, wonder: name, province: provName } });
    if (isHumanSeat(state, c.id)) notify(state, c.id, 'info', `Construction of the ${name} was cancelled. Half the cost was recovered.`, { key: 'notify.wonderCancelled', vars: { wonder: name } });
  }
  return refund;
}

export function cancelWonder(state, c) {
  if (!c || !c.activeWonder) return { ok: false, reason: t('No wonder is under construction.') };
  const refund = cancelActiveWonder(state, c, 'cancel');
  return { ok: true, refund };
}

// Called every day from advanceDay: ends expired Golden Ages and advances the one active wonder of each realm.
export function processLegacyDay(state) {
  state.wonders = state.wonders && typeof state.wonders === 'object' ? state.wonders : {};
  for (const c of Object.values(state.countries || {})) {
    if (c.defeated) {
      if (c.activeWonder) cancelActiveWonder(state, c, 'lost', true);
      if (c.goldenAge) { c.goldenAge = null; }
      continue;
    }
    if (c.goldenAge && (state.dayCount || 0) >= c.goldenAge.endsDay) finishGoldenAge(state, c);
    const ap = c.activeWonder;
    if (!ap) continue;
    const def = GS_WONDER_BY_ID[ap.id];
    if (!def) { cancelActiveWonder(state, c, 'lost', true); continue; }
    const prov = getProvince(state, ap.provinceId);
    if (!prov || prov.owner !== c.id || prov.controller !== c.id) { cancelActiveWonder(state, c, 'lost'); continue; }
    const mods = effectiveModifiers(state, c.id);
    const shortageSlow = c.buildSpeedShortage ? 1 - GS_TRADE.shortageTaxSlowdown : 1;
    const exhaustSlow = 1 - Math.min(GS_TRADE.warExhaustionBuildSlowdown, Math.max(0, (c.warExhaustion || 0) - 50) / 200);
    ap.progress += (1 + Math.max(0, mods.buildSpeed || 0) * 0.5) * shortageSlow * exhaustSlow;
    if (ap.progress >= ap.days) completeWonder(state, c, ap, def, prov);
  }
}

// The real national modifiers a completed wonder or an active Golden Age gives through effectiveModifiers.
export function wonderBuiltList(c) { return (c?.wondersBuilt || []).map(id => GS_WONDER_BY_ID[id]).filter(Boolean); }
export function allWonders() { return GS_WONDERS; }

// Useful for tools and the panel: why a realm cannot start any Golden Age right now.
export function goldenAgeStatus(state, c) {
  const ga = activeGoldenAge(state, c);
  const def = ga ? GS_GOLDEN_AGE_BY_ID[ga.type] : null;
  const endDay = c?.goldenAge ? c.goldenAge.endsDay : c?.lastGoldenAgeEndDay;
  const cooldownLeft = endDay != null && (state.dayCount || 0) - endDay < GS_GOLDEN_AGE.cooldownDays ? GS_GOLDEN_AGE.cooldownDays - ((state.dayCount || 0) - endDay) : 0;
  return { active: !!ga, type: ga?.type || null, name: def?.name || null, daysLeft: goldenAgeDaysLeft(state, c), cooldownLeft, splendour: splendourOf(state, c), canStart: !goldenAgeBlockReason(state, c, null) };
}

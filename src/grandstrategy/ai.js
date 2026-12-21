// Grand Strategy AI: independent utility-based government for every AI kingdom.
import { GS_COUNTRIES } from './data_countries.js';
import { GS_TECHS, GS_FOCUSES, GS_FOCUS_BY_ID, GS_DECISIONS, GS_DECISION_BY_ID, GS_EVENT_BY_ID, GS_LAWS, GS_LAW_BY_ID, GS_ESTATE_KEYS, GS_AI_RISK, GS_AI_DIFFICULTIES } from './data_politics.js';
import { GS_BUILDINGS, GS_TEMPLATES, GS_TEMPLATE_BY_ID, GS_RESOURCE_IDS, GS_TERRAINS, GS_PROJECTS, GS_RESOURCE_BY_ID } from './data_world.js';
import {
  getCountry, getProvince, countryProvinces, controlledProvinces, areAtWar, addHistory, notify, effectiveModifiers,
  clampNum, hashStr, seasonIndex, provinceOutput,
} from './state.js';
import { canPayCost, payCost, buildingCostFor, doMarketTrade, developProvince, setBudgetPriority, projectCost, projectDays, projectLevel, startNationalProject } from './economy.js';
import { chooseAIEvent, resolveEventChoice, changeLaw, reformGovernment, enactDecision, decisionAvailable, appointAdvisor, applyEffects, getEventDef } from './politics.js';
import { aiDiplomacy, declareWar, militaryStrength, alliancePartners, aiThreatAssessment } from './diplomacy.js';
import {
  recruitArmy, orderArmyMove, findArmyPath, findGeneral, assignGeneral, createFrontline, buildFleet, canEnterProvince, setDoctrine, templateCost,
} from './military.js';
import { GS_DOCTRINES } from './data_politics.js';

const PERSONALITY = {
  expansionist: { build: { fort: 0.8, farm: 0.9, market: 0.9, workshop: 1.0, road: 1.0 }, military: 1.35, research: { military: 1.5, logistics: 1.2, metallurgy: 1.2, administration: 1.0 }, trade: 0.9, diplo: 0.8, war: 1.3, focus: { Military: 1.5, Economy: 1.0, Politics: 0.8 }, recruit: 'balanced' },
  diplomatic: { build: { market: 1.4, town_hall: 1.4, farm: 1.0, school: 1.2 }, military: 0.9, research: { diplomacy: 1.8, government: 1.5, administration: 1.2, trade: 1.2 }, trade: 1.3, diplo: 1.8, war: 0.5, focus: { Diplomacy: 1.8, Politics: 1.2, Culture: 1.0 }, recruit: 'garrison' },
  defensive: { build: { fort: 1.8, farm: 1.3, warehouse: 1.4, road: 1.2 }, military: 1.0, research: { construction: 1.6, military: 1.4, agriculture: 1.2, medicine: 1.0 }, trade: 0.9, diplo: 1.0, war: 0.4, focus: { Military: 1.5, Economy: 1.0, Administration: 1.0 }, recruit: 'garrison' },
  economic: { build: { market: 1.9, workshop: 1.5, port: 1.4, town_hall: 1.3, farm: 1.1, road: 1.2, warehouse: 1.2 }, military: 0.8, research: { trade: 1.9, administration: 1.6, agriculture: 1.3, science: 1.2, construction: 1.1 }, trade: 1.8, diplo: 1.2, war: 0.35, focus: { Economy: 1.9, Administration: 1.3, Politics: 1.0 }, recruit: 'garrison' },
  industrial: { build: { mine: 1.9, workshop: 1.8, road: 1.4, warehouse: 1.2, market: 1.2 }, military: 1.0, research: { metallurgy: 1.9, construction: 1.7, logistics: 1.3, trade: 1.1 }, trade: 1.4, diplo: 1.0, war: 0.8, focus: { Economy: 1.7, Administration: 1.2, Military: 1.0 }, recruit: 'balanced' },
  naval: { build: { port: 2.0, market: 1.4, warehouse: 1.3, workshop: 1.0, road: 0.8 }, military: 0.95, research: { maritime: 2.0, navigation: 2.0, trade: 1.5, logistics: 1.1 }, trade: 1.7, diplo: 1.0, war: 0.9, focus: { Economy: 1.4, Military: 1.4, Diplomacy: 1.1 }, recruit: 'balanced' },
  isolationist: { build: { farm: 1.5, fort: 1.3, warehouse: 1.2, road: 0.9 }, military: 1.1, research: { agriculture: 1.5, construction: 1.2, medicine: 1.2, government: 1.0 }, trade: 0.5, diplo: 0.4, war: 0.4, focus: { Economy: 1.3, Politics: 1.0, Military: 1.1 }, recruit: 'infantry' },
  opportunistic: { build: { market: 1.3, workshop: 1.2, fort: 0.9, farm: 1.0 }, military: 1.25, research: { military: 1.4, trade: 1.2, diplomacy: 1.0, metallurgy: 1.2 }, trade: 1.1, diplo: 0.8, war: 1.45, focus: { Military: 1.3, Economy: 1.1, Diplomacy: 0.9 }, recruit: 'cavalry' },
  traditionalist: { build: { farm: 1.3, church: 1.7, town_hall: 1.2, fort: 1.2, school: 0.9 }, military: 1.0, research: { government: 1.5, architecture: 1.5, agriculture: 1.3, education: 1.1 }, trade: 0.8, diplo: 0.9, war: 0.6, focus: { Politics: 1.5, Culture: 1.4, Economy: 1.0 }, recruit: 'garrison' },
  ambitious: { build: { town_hall: 1.5, market: 1.3, workshop: 1.2, fort: 1.1, farm: 1.0 }, military: 1.25, research: { government: 1.5, administration: 1.4, military: 1.3, diplomacy: 1.2 }, trade: 1.1, diplo: 1.1, war: 1.15, focus: { Politics: 1.4, Military: 1.2, Economy: 1.1 }, recruit: 'balanced' },
  balanced: { build: { farm: 1.2, market: 1.2, workshop: 1.2, fort: 1.0, road: 1.1, school: 1.1, town_hall: 1.1 }, military: 1.0, research: {}, trade: 1.0, diplo: 1.0, war: 0.8, focus: {}, recruit: 'balanced' },
  technological: { build: { school: 1.8, university: 1.8, market: 1.1, workshop: 1.2, town_hall: 1.1, road: 1.1, granary: 1.1 }, military: 0.9, research: { education: 1.9, science: 1.8, medicine: 1.4, administration: 1.3, maritime: 1.2, metallurgy: 1.2 }, trade: 1.1, diplo: 1.1, war: 0.5, focus: { Culture: 1.8, Economy: 1.3, Administration: 1.4 }, recruit: 'garrison' },
  stability: { build: { farm: 1.5, church: 1.2, granary: 1.4, town_hall: 1.4, warehouse: 1.3, road: 1.1, fort: 1.1 }, military: 0.85, research: { government: 1.5, agriculture: 1.5, medicine: 1.4, administration: 1.3 }, trade: 0.9, diplo: 1.2, war: 0.25, focus: { Politics: 1.7, Economy: 1.2, Culture: 1.1 }, recruit: 'garrison' },
  militaristic: { build: { fort: 1.5, workshop: 1.4, mine: 1.4, road: 1.2, farm: 1.1 }, military: 1.5, research: { military: 1.9, logistics: 1.5, metallurgy: 1.5, 'military organization': 1.6 }, trade: 0.9, diplo: 0.6, war: 1.5, focus: { Military: 1.8, Economy: 1.1, Politics: 0.9 }, recruit: 'balanced' },
};
const PERSONALITY_DESC = {
  expansionist: 'Claims neighbouring land and builds a strong field army.', diplomatic: 'Seeks treaties, alliances and influence abroad.',
  defensive: 'Fortifies borders and avoids risky wars.', economic: 'Builds markets, trade and a strong treasury.',
  technological: 'Invests in schools, research and learning.', militaristic: 'Trains a large army and seeks glory through war.',
  isolationist: 'Limits foreign ties and guards its own borders.', opportunistic: 'Attacks weak neighbours when the odds are good.',
  traditionalist: 'Upholds faith, custom and old institutions.', ambitious: 'Centralises power and pursues prestige.',
  balanced: 'Balances economy, army, research and diplomacy.', naval: 'Builds fleets, harbours and maritime trade.', stability: 'Prioritises order, food and calm estates.',
  industrial: 'Expands mines, workshops and public works.',
};
for (const [id, p] of Object.entries(PERSONALITY)) { p.risk = GS_AI_RISK[id] ?? 0.45; p.desc = PERSONALITY_DESC[id] || ''; }
// Each personality values the six public programmes differently. This shapes long-term spending without any resource bonus.
const PROJECT_PREFS = {
  expansionist: { citadels: 6, highways: 5, granaries: 3, exchanges: 2, academies: 2, dockyards: 3 },
  diplomatic: { highways: 5, exchanges: 5, academies: 4, dockyards: 3, granaries: 3, citadels: 2 },
  defensive: { citadels: 7, granaries: 5, highways: 4, academies: 3, exchanges: 2, dockyards: 2 },
  economic: { exchanges: 8, highways: 6, granaries: 4, academies: 3, dockyards: 3, citadels: 2 },
  industrial: { highways: 7, academies: 5, exchanges: 4, granaries: 4, dockyards: 4, citadels: 3 },
  naval: { dockyards: 8, exchanges: 6, highways: 4, granaries: 3, academies: 3, citadels: 2 },
  isolationist: { granaries: 6, citadels: 5, highways: 4, academies: 3, exchanges: 2, dockyards: 1 },
  opportunistic: { citadels: 5, exchanges: 5, highways: 4, granaries: 3, dockyards: 3, academies: 2 },
  traditionalist: { granaries: 6, citadels: 5, academies: 4, highways: 4, exchanges: 2, dockyards: 2 },
  ambitious: { exchanges: 5, highways: 5, citadels: 4, academies: 4, granaries: 3, dockyards: 3 },
  balanced: { highways: 5, granaries: 5, exchanges: 4, academies: 4, citadels: 4, dockyards: 3 },
  technological: { academies: 8, highways: 5, exchanges: 4, granaries: 3, dockyards: 3, citadels: 2 },
  stability: { granaries: 7, highways: 5, academies: 4, citadels: 4, exchanges: 3, dockyards: 2 },
  militaristic: { citadels: 7, highways: 4, granaries: 4, academies: 3, dockyards: 3, exchanges: 2 },
};
export const AI_PERSONALITIES = Object.keys(PERSONALITY);
export const AI_PROFILES = PERSONALITY;
export const AI_RISK_TOLERANCE = GS_AI_RISK;

// Difficulty affects how well an AI realm thinks, never its resources, combat power or income.
export function aiDifficulty(state) {
  const id = state?.settings?.difficulty;
  return GS_AI_DIFFICULTIES[id] || GS_AI_DIFFICULTIES.standard;
}

// A compact, debuggable snapshot of why an AI realm is doing what it is doing. Shown in Intelligence.
export function aiExplain(state, c) {
  if (!c) return null;
  const diff = aiDifficulty(state);
  const goals = ((c.ai && c.ai.goals) || []).map(g => g.id);
  const threat = aiThreatAssessment(state, c.id);
  const warCount = state.wars.filter(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id))).length;
  const project = (c.construction || [])[0] || null;
  const prov = project ? state.provinces[project.provinceId] : null;
  const budget = c.budget || { army: 1, works: 1, court: 1 };
  const budgetReason = warCount > 0 ? 'war_footing' : (goals.includes('economic_recovery') ? 'recovery' : (goals.includes('industrialize') || goals.includes('develop_homeland') ? 'development' : 'balanced'));
  return {
    day: state.dayCount, year: state.date.year, difficultyId: state.settings?.difficulty || 'standard', difficultyName: diff.name,
    goals, primaryGoal: goals[0] || 'develop_homeland', budget, budgetReason, warCount,
    cycle: c.cycle?.phase || 'Stable', threat: { level: threat.level, score: threat.score, top: threat.threats[0] || null },
    construction: project ? { provinceId: project.provinceId, provinceName: prov?.name || '', buildingId: project.type, progress: Math.round(project.progress || 0), days: project.days } : null,
    researchId: c.research?.id || null, focusId: c.focus?.id || null,
    nationalProject: c.activeProject ? { id: c.activeProject.id, level: c.activeProject.level, progress: Math.round(c.activeProject.progress || 0), days: c.activeProject.days } : null,
    completedProjects: Object.values(c.projects || {}).reduce((n, v) => n + v, 0), overextension: Math.round(c.overextension || 0),
    shortages: (c.shortages || []).slice(), activeLoans: (state.diplomacy?.loans || []).filter(l => l.status === 'active' && (l.lender === c.id || l.borrower === c.id)).length,
    treasury: Math.round(c.treasury || 0), balance: c.economy?.lastMonth ? Math.round(c.economy.lastMonth.balance * 10) / 10 : null,
  };
}

// Long-term national goals are chosen from the realm's situation and personality, then kept for two years.
export function aiUpdateGoals(state, c) {
  c.ai = c.ai || {};
  const atWarNow = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  const weakNow = c.treasury < 60 || c.cycle?.phase === 'Recession' || c.cycle?.phase === 'Depression' || !!(c.economy.lastMonth && c.economy.lastMonth.balance < -8 && c.treasury < 240);
  const hadRecovery = (c.ai.goals || []).some(g => g.id === 'economic_recovery');
  if (c.ai.goals && c.ai.goals.length && state.dayCount - (c.ai.lastGoalDay ?? -999) < 730 && c.ai.goalWar === atWarNow && hadRecovery === weakNow) return c.ai.goals;
  const atWar = atWarNow;
  const goals = [];
  const add = (id, priority) => goals.push({ id, priority });
  if (atWar) add('survive', 100);
  if (weakNow) add('economic_recovery', 96);
  if (c.foodShortage || (c.resources.food || 0) < 80) add('food_security', 95);
  if (c.treasury < 100) add('treasury', 85);
  const pers = c.personality || 'balanced';
  if (pers === 'expansionist' || pers === 'ambitious') add('expand', 70);
  if (pers === 'militaristic') { add('expand', 76); add('military_readiness', 74); }
  if (pers === 'defensive' || pers === 'traditionalist') add('fortify_border', 68);
  if (pers === 'economic' || pers === 'industrial') add('industrialize', 72);
  if (pers === 'diplomatic') add('diplomatic_network', 72);
  if (pers === 'naval') add('naval_dominance', 68);
  if (pers === 'technological') add('research_lead', 75);
  if (pers === 'isolationist') add('self_sufficiency', 70);
  if (pers === 'opportunistic') add('exploit_weakness', 66);
  if (pers === 'stability') add('stability', 78);
  if (pers === 'balanced') add('develop_homeland', 62);
  if (atWar) add('war_economy', 80);
  if (weakNow && !goals.some(g => g.id === 'economic_recovery')) add('economic_recovery', 92);
  if (!goals.length) add('develop_homeland', 60);
  goals.sort((a, b) => b.priority - a.priority);
  c.ai.goals = goals.slice(0, 3).map(g => ({ ...g, since: state.date.year }));
  c.ai.lastGoalDay = state.dayCount;
  c.ai.goalWar = atWarNow;
  return c.ai.goals;
}
export function aiGoalIds(c) { return new Set(((c.ai && c.ai.goals) || []).map(g => g.id)); }

export function aiThink(state, c) {
  if (!c || c.defeated) return;
  const p = PERSONALITY[c.personality] || PERSONALITY.balanced;
  c.ai = c.ai || { personality: c.personality || 'balanced' };
  c.ai.difficulty = state.settings?.difficulty || 'standard';
  aiUpdateGoals(state, c);
  aiResolveEvents(state, c);
  aiBudget(state, c, p);
  aiFinance(state, c, p);
  aiProjects(state, c, p);
  aiConstruction(state, c, p);
  aiResearch(state, c, p);
  aiFocus(state, c, p);
  aiPolitics(state, c, p);
  aiCourt(state, c, p);
  aiMilitary(state, c, p);
  aiDiplomacy(state, c);
  c.ai.lastPlan = aiExplain(state, c);
}
export function aiTickAll(state) {
  const diff = aiDifficulty(state);
  const interval = Math.max(1, diff.thinkEvery || 12);
  for (const c of Object.values(state.countries)) {
    if (c.defeated) continue;
    if (state.observer || state.playerId !== c.id) {
      const stagger = hashStr(c.id, 3) % interval;
      if ((state.dayCount + stagger) % interval === 0) {
        c.ai.lastThink = state.dayCount;
        aiThink(state, c);
      }
    }
  }
}

function aiResolveEvents(state, c) {
  for (const entry of state.events.queue.filter(e => e.countryId === c.id)) {
    const def = getEventDef(entry.eventId) || GS_EVENT_BY_ID[entry.eventId];
    if (!def) { state.events.queue = state.events.queue.filter(e => e !== entry); continue; }
    const idx = chooseAIEvent(state, c, def);
    resolveEventChoice(state, entry.id, idx);
  }
}

// Budget priorities: at war the army comes first; weak economies cut military and court spending to recover.
function aiBudget(state, c, p) {
  const wars = state.wars.filter(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  const atWar = wars.length > 0;
  const goalIds = aiGoalIds(c);
  const phase = c.cycle?.phase || 'Stable';
  const weak = phase === 'Recession' || phase === 'Depression' || goalIds.has('economic_recovery') || c.treasury < 50 || !!(c.economy.lastMonth && c.economy.lastMonth.balance < -8 && c.treasury < 240);
  let army = atWar ? (c.treasury < 20 ? 1 : 2) : (weak ? 0 : (p.military >= 1.2 ? 2 : (p.military <= 0.85 ? 0 : 1)));
  if (!atWar && c.personality === 'militaristic' && !weak) army = 2;
  let works = weak ? (c.treasury < 0 ? 0 : 1) : ((['economic', 'industrial', 'technological', 'balanced', 'stability', 'diplomatic'].includes(c.personality) || goalIds.has('industrialize') || goalIds.has('develop_homeland')) ? 2 : 1);
  if (!atWar && c.treasury < 110) works = Math.min(works, 1);
  let court = weak ? 0 : ((['technological', 'diplomatic', 'traditionalist', 'stability', 'economic'].includes(c.personality) || goalIds.has('research_lead')) ? 2 : 1);
  if (c.stability < 40 || c.legitimacy < 40) court = Math.min(court, 1);
  if (atWar && c.treasury < 30) court = Math.min(court, 1);
  const cur = c.budget || { army: 1, works: 1, court: 1 };
  const target = { army, works, court };
  for (const area of ['army', 'works', 'court']) {
    if (cur[area] !== target[area]) setBudgetPriority(state, c, area, target[area], true);
  }
}

function aiFinance(state, c, p) {
  // Food security first.
  if ((c.foodShortage || (c.resources.food || 0) < 55) && c.treasury > 45) {
    const need = Math.max(60, Math.ceil(140 - (c.resources.food || 0)));
    const price = state.trade.prices.food || 3;
    const amount = Math.min(300, need, Math.floor((c.treasury - 20) / (price * 1.08) / 10) * 10);
    if (amount >= 10) doMarketTrade(state, c, 'food', 'buy', amount);
  }
  // Strategic imports: when the army and towns lack tools, iron, horses, cloth or salt, the realm buys them on the market.
  const strategicTargets = { tools: 28, iron: 28, horses: 18, cloth: 20, salt: 14, luxury: 8 };
  for (const r of Object.keys(strategicTargets)) {
    const need = (c.shortages || []).includes(r) || (c.resources[r] || 0) < strategicTargets[r] * 0.35;
    if (!need || c.treasury < 35) continue;
    const price = state.trade.prices[r] || GS_RESOURCE_BY_ID[r]?.basePrice || 2;
    const amount = Math.min(40, Math.max(10, Math.ceil((strategicTargets[r] - (c.resources[r] || 0)) / 10) * 10), Math.floor((c.treasury - 20) / (price * 1.08) / 10) * 10);
    if (amount >= 10) doMarketTrade(state, c, r, 'buy', amount);
    if (c.treasury <= 26) break;
  }
  // Wealthy realms buy missing building materials instead of letting gold pile up unused.
  const diffFin = aiDifficulty(state);
  const reserveGold = 420 + Math.max(0, diffFin.reserveBuffer || 0);
  if (c.treasury > reserveGold + 180) {
    const scale = c.treasury > 3000 ? 2 : 1;
    for (const [r, baseTarget] of [['stone', 180], ['timber', 150], ['tools', 60], ['iron', 45], ['horses', 25]]) {
      const target = baseTarget * scale;
      if ((c.resources[r] || 0) >= target * 0.65) continue;
      const price = state.trade.prices[r] || 2;
      const amount = Math.min(80 * scale, target - (c.resources[r] || 0), Math.floor((c.treasury - reserveGold) / (price * 1.08) / 10) * 10);
      if (amount >= 10) doMarketTrade(state, c, r, 'buy', amount);
      if (c.treasury <= reserveGold + 180) break;
    }
  }
  // Sell a surplus resource for gold when the treasury is tight.
  if (c.treasury < 60) {
    for (const r of GS_RESOURCE_IDS) {
      if (r === 'food' || (c.resources[r] || 0) < 40) continue;
      const sell = Math.min(120, Math.floor((c.resources[r] || 0) - 30) / 10 * 10);
      if (sell >= 10) { doMarketTrade(state, c, r, 'sell', sell); break; }
    }
  }
  // Raise taxes in war or debt, lower them in prosperity and peace.
  if (state.dayCount - (c.ai.lastTaxDay || -999) > 240 && c.influence > 20) {
    const atWar = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
    const richPeace = !atWar && c.treasury > 2500 && c.cycle?.phase !== 'Depression';
    const desired = atWar && c.treasury < 120 ? 'high_tax' : (richPeace || c.stability < 50 ? 'low_tax' : 'standard_tax');
    if (c.laws.taxation !== desired && c.stability > 32) {
      const res = changeLaw(state, c, 'taxation', desired, true);
      if (res.ok) { c.ai.lastTaxDay = state.dayCount; aiLawCooldown(c, state); }
    }
  }
}
function aiLawCooldown(c, state) { c.ai.lastLawDay = state.dayCount; }

// National projects turn surplus gold into lasting infrastructure. Personality, goals, war and treasury decide which programme starts.
function aiProjects(state, c, p) {
  if (c.activeProject) return;
  if (c.treasury < 260 || c.treasury < 0) return;
  const diff = aiDifficulty(state);
  c.ai = c.ai || {};
  if (diff.reserveBuffer && c.treasury < 280 + diff.reserveBuffer * 0.5) return;
  const goalIds = aiGoalIds(c);
  const atWar = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  const prefs = PROJECT_PREFS[c.personality] || PROJECT_PREFS.balanced;
  const owned = countryProvinces(state, c.id).filter(pr => pr.controller === c.id).length;
  const choices = [];
  for (const def of GS_PROJECTS) {
    const lv = projectLevel(c, def.id);
    if (lv >= (def.maxLevel || 5)) continue;
    const cost = projectCost(state, c, def);
    if (!canPayCost(c, cost)) continue;
    const reserve = (atWar ? 80 : 170) + Math.max(0, diff.reserveBuffer || 0) * 0.5;
    if (c.treasury < cost.gold + reserve) continue;
    let score = 16 + (prefs[def.id] || 4) * 2 + (lv === 0 ? 4 : 0);
    if (goalIds.has('economic_recovery') || goalIds.has('food_security')) score += def.id === 'granaries' ? 12 : def.id === 'highways' ? 6 : 0;
    if (goalIds.has('treasury') || goalIds.has('industrialize')) score += ['exchanges', 'highways', 'academies'].includes(def.id) ? 8 : 2;
    if (goalIds.has('war_economy') || goalIds.has('survive') || atWar) score += ['citadels', 'highways'].includes(def.id) ? 10 : 0;
    if (goalIds.has('naval_dominance')) score += def.id === 'dockyards' ? 12 : 0;
    if (goalIds.has('research_lead')) score += def.id === 'academies' ? 12 : 0;
    if (goalIds.has('fortify_border')) score += def.id === 'citadels' ? 9 : 0;
    if (goalIds.has('stability')) score += ['granaries', 'academies'].includes(def.id) ? 6 : 0;
    if (c.overextension > 30) score += ['highways', 'citadels', 'exchanges'].includes(def.id) ? 6 : -4;
    if (owned > 12 && ['citadels', 'granaries'].includes(def.id)) score += 3;
    // Very rich realms invest more eagerly and at once accept higher costs.
    if (c.treasury > 1200) score += 10; else if (c.treasury > 650) score += 4;
    if (diff.foresight >= 0.8 && c.cycle?.phase === 'Boom') score += 4;
    if (diff.foresight < 0.6) score -= 3;
    score += (hashStr(c.id + '|' + def.id + '|project', state.dayCount) % 100) / 100;
    choices.push({ def, cost, score, days: projectDays(c, def) });
  }
  if (!choices.length) return;
  choices.sort((a, b) => b.score - a.score);
  const best = choices[0];
  if (best.score < 18) return;
  const res = startNationalProject(state, c, best.def.id, true);
  if (res.ok) c.ai.lastProjectDay = state.dayCount;
  void p;
}

function aiConstruction(state, c, p) {
  c.construction = c.construction || [];
  const diff = aiDifficulty(state);
  // Rich and capable realms run more public works at once, which also keeps their treasury from idling.
  const wealthy = c.treasury > 900 + Math.max(0, diff.reserveBuffer || 0);
  const maxConcurrent = diff.doubleProject ? Math.max(2, Math.min(24, 2 + Math.floor(Math.max(0, c.treasury - 500) / 350))) : 2;
  if (c.construction.length >= maxConcurrent) return;
  const provs = countryProvinces(state, c.id).filter(pr => pr.controller === c.id);
  if (!provs.length) return;
  const atWar = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  const border = borderProvinces(state, c.id);
  const goalIds = aiGoalIds(c);
  const armyNeed = state.armies.filter(a => a.country === c.id).reduce((n, a) => n + a.strength, 0) < 2;
  const threat = diff.foresight >= 0.8 ? aiThreatAssessment(state, c.id) : null;
  const threatened = new Set((threat?.threats || []).filter(x => x.score >= 35).map(x => x.id));
  const choices = [];
  for (const pr of provs) {
    const geo = state.world.provinces[pr.index] || state.world.provinces.find(g => g.id === pr.id);
    const queued = c.construction.filter(x => x.provinceId === pr.id);
    if (queued.length >= 2) continue;
    for (const def of GS_BUILDINGS) {
      if (def.requiresCoast && !geo?.coastal) continue;
      let allowed = true;
      if (def.requires) for (const [req, lvl] of Object.entries(def.requires)) {
        if ((pr.buildings[req] || 0) + queued.filter(x => x.type === req).length < lvl) allowed = false;
      }
      if (!allowed) continue;
      const lvl = (pr.buildings[def.id] || 0) + queued.filter(x => x.type === def.id).length;
      if (lvl >= (def.maxLevel || 1)) continue;
      const cost = buildingCostFor(state, c, def, pr);
      if (!canPayCost(c, cost)) continue;
      // Keep a gold reserve unless food or defence is urgent.
      let score = 10 + (p.build[def.id] || 0.8) * 10;
      const e = def.effects || {};
      if (e.agriculture) score += pr.agriculture < 1.2 ? 9 : 3;
      if (e.economy) score += pr.economy > 1.0 ? 7 : 2;
      if (e.tradeMult) score += (c.personality === 'economic' || c.personality === 'naval' ? 8 : 3) + (pr.terrain === 'coast' ? 4 : 0);
      if (e.researchMult) score += pr.development >= 3 ? 7 : 2;
      if (e.supplyCapacity) score += pr.infrastructure > 1.1 || border.has(pr.id) ? 5 : 2;
      if (e.fortification || e.defense) score += (border.has(pr.id) ? 10 : 0) + (atWar ? 6 : 0) + (pr.capital ? 5 : 0);
      if (def.id === 'farm' && (c.foodShortage || (c.resources.food || 0) < 80)) score += 40;
      if (def.id === 'fort' && atWar && border.has(pr.id)) score += 18;
      if (def.id === 'church') score += c.laws.religious_tolerance === 'strict_faith' ? 6 : 0;
      if (def.id === 'port' && (c.personality === 'naval' || pr.terrain === 'coast')) score += 3;
      // Long-term national goals bias construction toward the chosen strategy.
      if (goalIds.has('food_security') && e.agriculture) score += 15;
      if (goalIds.has('treasury') && (e.taxMult || e.tradeMult || e.economy)) score += 10;
      if (goalIds.has('fortify_border') && (e.fortification || e.defense)) score += border.has(pr.id) ? 12 : 3;
      if (goalIds.has('industrialize') && ['workshop', 'mine', 'market', 'bridge'].includes(def.id)) score += 10;
      if (goalIds.has('research_lead') && (e.researchMult || def.id === 'university')) score += 10;
      if (goalIds.has('naval_dominance') && ['port', 'warehouse'].includes(def.id)) score += 10;
      if (goalIds.has('self_sufficiency') && ['farm', 'granary', 'warehouse', 'workshop'].includes(def.id)) score += 9;
      if (goalIds.has('develop_homeland') && ['road', 'farm', 'market', 'granary', 'bridge'].includes(def.id)) score += 5;
      if (goalIds.has('war_economy') && ['workshop', 'mine', 'road', 'granary', 'fort', 'bridge'].includes(def.id)) score += 8;
      if (goalIds.has('stability') && ['church', 'granary', 'town_hall', 'farm'].includes(def.id)) score += 7;
      if (def.id === 'exchange') score += (pr.buildings?.market || 0) >= 2 ? 12 + (p.build.market || 1) * 4 + (['economic', 'naval', 'diplomatic'].includes(c.personality) ? 8 : 0) : -10;
      if (def.id === 'exchange' && (goalIds.has('treasury') || goalIds.has('industrialize') || goalIds.has('naval_dominance')) && (pr.buildings?.market || 0) >= 2) score += 8;
      if (def.id === 'lumber') score += (pr.terrain === 'forest' || pr.resource === 'timber') ? 14 : -12;
      if (def.id === 'lumber' && (c.resources.timber || 0) < 80) score += 8;
      if (diff.foresight >= 0.7 && !atWar && ['Recession', 'Depression'].includes(c.cycle?.phase) && !['granary', 'farm', 'lumber', 'warehouse'].includes(def.id)) score -= 8;
      if (diff.foresight >= 0.7 && goalIds.has('food_security') && e.supplyCapacity) score += 4;
      if (diff.foresight >= 0.7 && def.id === 'road') score += pr.population / 80000 + (border.has(pr.id) ? 4 : 0) + (pr.infrastructure || 1) * 1.5;
      if (threatened.has(pr.id) && atWar && (e.fortification || e.defense)) score += 8 * diff.foresight;
      if (diff.foresight >= 0.7 && pr.terrain === 'mountains' && !['road', 'bridge', 'fort', 'granary', 'farm'].includes(def.id)) score -= 4;
      score += (10 - pr.development) * 0.6 + pr.population / 120000;
      // Don't buy what the treasury cannot sustain. An almost unarmed realm saves for a garrison first.
      const reserve = cost.gold + (atWar ? 25 : 70) + (armyNeed ? 210 : 0) + (diff.reserveBuffer || 0);
      if (c.treasury < reserve) score -= 60;
      if (state.trade && pr.id === c.capital) score += 2;
      choices.push({ pr, def, cost, score: score + (hashStr(c.id + pr.id + def.id, state.dayCount) % 100) / 50 });
    }
  }
  if (choices.length) {
    choices.sort((a, b) => b.score - a.score);
    // A sloppy AI sometimes settles for its second-best option. It pays the same price.
    const sloppy = diff.sloppiness > 0 && choices.length > 1 && (hashStr(c.id + '|' + state.dayCount + '|build', 13) % 100) < diff.sloppiness * 100;
    const best = sloppy ? choices[1] : choices[0];
    if (best.score >= 12 && canPayCost(c, best.cost) && aiBuildProject(state, c, best.pr, best.def, best.cost)) {
      const startedProvs = new Set([best.pr.id]);
      // Capable AI realms start a second project in another province when wealthy.
      if (diff.doubleProject && c.treasury > 300 + Math.max(0, diff.reserveBuffer || 0) && c.construction.length < 2) {
        const second = choices.find(ch => ch.pr.id !== best.pr.id && ch.score >= 16);
        if (second && canPayCost(c, second.cost) && c.treasury > second.cost.gold + 120) {
          if (aiBuildProject(state, c, second.pr, second.def, second.cost)) startedProvs.add(second.pr.id);
        }
      }
      // Very rich realms add further works while keeping a strong reserve.
      if (diff.doubleProject && wealthy && c.construction.length < maxConcurrent) {
        for (const extra of choices) {
          if (c.construction.length >= maxConcurrent) break;
          if (startedProvs.has(extra.pr.id) || extra.score < 16) continue;
          if (!canPayCost(c, extra.cost) || c.treasury <= extra.cost.gold + 240 + Math.max(0, diff.reserveBuffer || 0)) continue;
          if (aiBuildProject(state, c, extra.pr, extra.def, extra.cost)) startedProvs.add(extra.pr.id);
        }
      }
    }
  }
  aiDevelopment(state, c);
}

// Rich realms invest surplus gold and stone in provincial development instead of hoarding it forever.
function aiDevelopment(state, c) {
  const diff = aiDifficulty(state);
  if (c.treasury < (diff.devThreshold || 230)) return;
  const provs = countryProvinces(state, c.id)
    .filter(pr => pr.controller === c.id && pr.development < 10)
    .sort((a, b) => (b.population * (11 - b.development)) - (a.population * (11 - a.development)));
  for (const pr of provs.slice(0, 3)) {
    const mods = effectiveModifiers(state, c.id);
    const terrainBuild = GS_TERRAINS[pr.terrain]?.build ?? 1;
    const gold = Math.round((70 + pr.development * 45) * (1 - Math.min(0.35, mods.devDiscount || 0)) * terrainBuild);
    const stone = Math.round((12 + pr.development * 4) * terrainBuild);
    if (c.treasury < gold + 140 || (c.resources.stone || 0) < stone) continue;
    const res = developProvince(state, c, pr);
    if (res.ok) return;
  }
}
function aiBuildProject(state, c, pr, def, cost) {
  if ((c.construction || []).length >= 30) return false;
  if (!canPayCost(c, cost)) return false;
  payCost(state, c, cost);
  c.construction = c.construction || [];
  const id = state.nextId.construct ? state.nextId.construct++ : (state.nextId.construct = 2) - 1;
  c.construction.push({ id, provinceId: pr.id, type: def.id, progress: 0, days: def.days, priority: 1, cost, started: 'ai' });
  return true;
}
function borderProvinces(state, cid) {
  const out = new Set();
  for (const p of countryProvinces(state, cid)) {
    const geo = state.world.provinces.find(g => g.id === p.id);
    if (!geo) continue;
    for (const nb of geo.neighbors) {
      const q = state.provinces[state.world.provinces[nb]?.id];
      if (q && q.owner !== cid) { out.add(p.id); break; }
    }
    if (areAtWar(state, cid, p.controller)) out.add(p.id);
  }
  return out;
}

function aiResearch(state, c, p) {
  if (c.research) return;
  const atWarNow = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  const options = GS_TECHS.filter(t => !c.techs[t.id] && (t.prereq || []).every(x => c.techs[x]));
  if (!options.length) return;
  const goalIds = aiGoalIds(c);
  const scores = options.map(t => {
    let s = 10 + (t.era === 1 ? 4 : 0);
    const br = (t.branch || '').toLowerCase();
    if (p.research[br]) s *= p.research[br];
    if (c.foodShortage || goalIds.has('food_security')) { if (br === 'agriculture') s += 22; }
    if ((c.treasury < 80 || goalIds.has('treasury')) && ['trade', 'administration'].includes(br)) s += 8;
    if (c.stability < 45 && /government|architecture|medicine/.test(br)) s += 8;
    if (areAtWar(state, c.id, Object.keys(state.countries).find(id => areAtWar(state, c.id, id)) || '') && /military|logistics|metallurgy/.test(br)) s += 10;
    if (goalIds.has('research_lead') && /education|science|medicine|administration/.test(br)) s += 14;
    if ((goalIds.has('war_economy') || goalIds.has('survive')) && /military|logistics|metallurgy/.test(br)) s += 10;
    if (goalIds.has('industrialize') && /metallurgy|construction|trade/.test(br)) s += 10;
    if (goalIds.has('diplomatic_network') && /diplomacy|government/.test(br)) s += 10;
    if (goalIds.has('self_sufficiency') && /agriculture|construction|medicine/.test(br)) s += 8;
    if (goalIds.has('naval_dominance') && /maritime|navigation/.test(br)) s += 10;
    if (goalIds.has('stability') && /government|medicine|architecture/.test(br)) s += 8;
    const diff = aiDifficulty(state);
    if (diff.foresight >= 0.8 && ['trade', 'administration', 'education', 'agriculture'].includes(br)) s += c.cycle?.phase === 'Recession' || c.cycle?.phase === 'Depression' ? 8 : 3;
    if (diff.foresight >= 0.8 && atWarNow && /military|logistics|metallurgy/.test(br)) s += 4;
    return { t, s };
  }).sort((a, b) => b.s - a.s);
  const diffR = aiDifficulty(state);
  const sloppy = diffR.sloppiness > 0 && scores.length > 1 && (hashStr(c.id + '|' + state.dayCount + '|research', 17) % 100) < diffR.sloppiness * 100;
  const pick = (sloppy ? scores[1] : scores[0]).t;
  const cost = { gold: Math.round(pick.cost * 0.4) };
  if (!canPayCost(c, cost)) return;
  payCost(state, c, cost);
  c.research = { id: pick.id, progress: 0, started: 'ai' };
}

function aiFocus(state, c, p) {
  if (c.focus) return;
  const done = c.focusDone || [];
  const options = GS_FOCUSES.filter(f => !done.includes(f.id) && (f.prereq || []).every(x => done.includes(x)) && !(f.exclusive || []).some(x => done.includes(x)));
  if (!options.length) return;
  const scores = options.map(f => {
    let s = 10 + (p.focus[f.category] || 1) * 8;
    if (c.foodShortage && /agrarian|market/.test(f.id)) s += 20;
    if (c.stability < 48 && /regional|religious|cultural/.test(f.id)) s += 12;
    if (areAtWar(state, c.id, Object.keys(state.countries).find(id => areAtWar(state, c.id, id)) || '') && f.category === 'Military') s += 10;
    if (!canPayCost(c, f.cost || {})) s -= 100;
    return { f, s };
  }).sort((a, b) => b.s - a.s);
  const diffF = aiDifficulty(state);
  const sloppyF = diffF.sloppiness > 0 && scores.length > 1 && (hashStr(c.id + '|' + state.dayCount + '|focus', 19) % 100) < diffF.sloppiness * 100;
  const best = sloppyF ? scores[1] : scores[0];
  if (best.s < 8) return;
  const cost = best.f.cost || {};
  if (!canPayCost(c, cost)) return;
  payCost(state, c, cost);
  c.focus = { id: best.f.id, progress: 0, started: 'ai' };
}

const LAW_PREFERENCES = {
  expansionist: { military_obligations: 'feudal_levy', court_policy: 'splendid_court', land_ownership: 'crown_lands' },
  militaristic: { military_obligations: 'professional_army', taxation: 'high_tax', land_ownership: 'crown_lands', court_policy: 'splendid_court' },
  diplomatic: { court_policy: 'splendid_court', trade_regulation: 'free_trade', succession_law: 'primogeniture' },
  defensive: { military_obligations: 'militia_service', infrastructure_investment: 'royal_works', regional_autonomy: 'autonomous_duchies' },
  economic: { trade_regulation: 'free_trade', taxation: 'standard_tax', infrastructure_investment: 'royal_works' },
  industrial: { trade_regulation: 'guild_charters', infrastructure_investment: 'royal_works', education: 'town_schools' },
  naval: { trade_regulation: 'free_trade', military_obligations: 'feudal_levy', infrastructure_investment: 'royal_works' },
  isolationist: { trade_regulation: 'guild_charters', religious_tolerance: 'strict_faith', regional_autonomy: 'autonomous_duchies' },
  opportunistic: { military_obligations: 'professional_army', taxation: 'high_tax', land_ownership: 'crown_lands' },
  traditionalist: { religious_tolerance: 'strict_faith', education: 'church_schools', succession_law: 'primogeniture', court_policy: 'modest_court' },
  ambitious: { administration: 'central_chancery', military_obligations: 'professional_army', court_policy: 'splendid_court' },
  balanced: { administration: 'royal_officials', trade_regulation: 'guild_charters' },
  technological: { education: 'town_schools', trade_regulation: 'free_trade', administration: 'central_chancery' },
  stability: { taxation: 'low_tax', religious_tolerance: 'strict_faith', regional_autonomy: 'autonomous_duchies', court_policy: 'modest_court' },
};
function aiPolitics(state, c, p) {
  // Laws: change at most one law every 300 days when influence allows.
  if (c.influence >= 12 && state.dayCount - (c.ai.lastLawDay || -999) > 300) {
    const prefs = LAW_PREFERENCES[c.personality] || {};
    for (const [cat, opt] of Object.entries(prefs)) {
      if (c.laws[cat] === opt) continue;
      if (c.stability < 38 && ['military_obligations', 'trade_regulation'].includes(cat)) continue;
      const res = changeLaw(state, c, cat, opt, true);
      if (res.ok) { c.ai.lastLawDay = state.dayCount; break; }
    }
  }
  // National decisions: enact when affordable and conditions fit.
  if (state.dayCount - (c.ai.lastDecisionDay || -999) > 120) {
    for (const def of GS_DECISIONS) {
      const av = decisionAvailable(state, c, def);
      if (!av.ok) continue;
      // Keep a reserve before spending on decisions.
      const gold = (def.cost && def.cost.gold) || 0;
      if (gold && c.treasury < gold + 90) continue;
      const res = enactDecision(state, c, def.id, true);
      if (res.ok) { c.ai.lastDecisionDay = state.dayCount; break; }
    }
  }
  // Government reform: rare and only for personalities with a preference.
  if (state.dayCount > 1500 && state.dayCount - (c.ai.lastGovDay || -999) > 3000 && c.influence >= 40 && c.prestige >= 20 && c.stability > 55) {
    const target = { economic: 'constitutional_monarchy', diplomatic: 'constitutional_monarchy', traditionalist: 'theocracy', opportunistic: 'military_government', expansionist: 'absolute_monarchy', ambitious: 'absolute_monarchy', militaristic: 'military_government', defensive: 'feudal_monarchy', technological: 'constitutional_monarchy', stability: 'feudal_monarchy' }[c.personality];
    if (target && c.government !== target) {
      const res = reformGovernment(state, c, target, { silent: true });
      if (res.ok) c.ai.lastGovDay = state.dayCount;
    }
  }
}

function aiCourt(state, c, p) {
  if (c.treasury < 110) return;
  const diff = aiDifficulty(state);
  for (const role of Object.keys(c.court.candidates || {})) {
    if (c.court.active[role]) continue;
    const pool = c.court.candidates[role];
    if (!pool || !pool.length) continue;
    // A sloppy AI appoints the first candidate it sees instead of comparing them.
    if (diff.sloppiness < 0.3) pool.sort((a, b) => (b.effectiveness * b.loyalty + b.experience * 4) - (a.effectiveness * a.loyalty + a.experience * 4));
    if (c.treasury > 100) {
      const res = appointAdvisor(state, c, role, pool[0].id);
      if (res.ok) break;
    }
  }
}

function aiMilitary(state, c, p) {
  const wars = state.wars.filter(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  const enemies = new Set();
  for (const w of wars) {
    for (const id of (w.attackers.includes(c.id) ? w.defenders : w.attackers)) {
      if (!state.countries[id]?.defeated) enemies.add(id);
    }
  }
  const enemyIds = [...enemies];
  const goalIds = aiGoalIds(c);
  // Choose and maintain a military doctrine that fits the realm's personality and situation.
  const weakEco = goalIds.has('economic_recovery') || c.cycle?.phase === 'Recession' || c.cycle?.phase === 'Depression' || c.treasury < 0 || !!(c.economy.lastMonth && c.economy.lastMonth.balance < -10 && c.treasury < 220);
  const desiredDoctrine = (c.personality === 'expansionist' || c.personality === 'opportunistic') ? 'cavalry_shock'
    : c.personality === 'militaristic' ? 'standing_army'
    : c.personality === 'defensive' ? 'defensive_war'
      : (c.personality === 'stability' || c.personality === 'traditionalist') ? 'defensive_war'
        : (c.personality === 'naval' || c.personality === 'economic' || c.personality === 'technological' || c.personality === 'ambitious') ? 'standing_army' : 'feudal_host';
  if (c.doctrine !== desiredDoctrine && GS_DOCTRINES[desiredDoctrine] && c.influence >= 12 && state.dayCount - (c.lastDoctrineChange ?? -999) >= 180 && state.dayCount > 60) {
    setDoctrine(state, c.id, desiredDoctrine, true);
  }
  const myArmies = state.armies.filter(a => a.country === c.id && a.strength > 0.2);
  const freeGenerals = c.generals.filter(g => g.alive !== false && !g.assignedArmy);
  // Ensure commanders.
  for (const a of myArmies) {
    if (!a.general && freeGenerals.length) {
      const g = freeGenerals.shift();
      assignGeneral(state, c.id, a.id, g.id);
    }
  }
  // Fleets: maintain a fleet, especially for naval realms and coastal war.
  const ports = countryProvinces(state, c.id).filter(pr => pr.buildings.port > 0 && pr.controller === c.id);
  const myFleets = state.fleets.filter(f => f.country === c.id);
  const richNaval = c.personality === 'naval' && c.treasury > 2500 && !weakEco;
  if (ports.length && !weakEco && c.treasury > 190 && (c.personality === 'naval' ? myFleets.length < (richNaval ? 3 : 2) : (enemyIds.length > 0 && myFleets.length < 1))) {
    const ships = c.personality === 'naval' ? 3 : 2, transports = 2;
    if (canPayCost(c, { gold: ships * 70 + transports * 42, timber: ships * 25 + transports * 18 })) buildFleet(state, c.id, ports[0].id, ships, transports);
  }
  // Recruitment: maintain a field army sized to the realm and threats.
  const provs = countryProvinces(state, c.id);
  const atWar = wars.length > 0;
  const goalArmy = (goalIds.has('survive') ? 3 : 0) + ((goalIds.has('expand') || goalIds.has('exploit_weakness')) ? 2 : 0) + (goalIds.has('stability') ? -1 : 0) + (goalIds.has('fortify_border') ? 0.4 : 0) + (goalIds.has('military_readiness') ? 3 : 0);
  let desired = Math.max(4, (6 + provs.length * 0.4 + (atWar ? 4 : 0)) * p.military + goalArmy + Math.min(18, Math.floor(Math.max(0, c.treasury - 500) / 350)));
  const current = myArmies.reduce((n, a) => n + a.strength, 0);
  const needArmy = current < 2;
  // Weak economies keep only a token garrison; an unarmed realm still raises one cheap garrison force first.
  if (weakEco && !atWar) desired = needArmy ? 4 : Math.min(desired, current);
  if (current < desired) {
    const pool = provs.filter(pr => pr.controller === c.id && pr.population > 9000).sort((a, b) => b.population - a.population);
    const tplId = needArmy ? 'garrison' : (GS_TEMPLATE_BY_ID[p.recruit] ? p.recruit : 'balanced');
    const tplCost = templateCost(tplId, effectiveModifiers(state, c.id));
    const goldFloor = needArmy ? 30 : (weakEco ? (atWar ? 110 : 180) : (atWar ? 90 : 160));
    const allowed = !weakEco || atWar || needArmy;
    if (pool.length && allowed && c.treasury > goldFloor + tplCost.gold && canPayCost(c, tplCost)) {
      const res = recruitArmy(state, c.id, pool[0].id, tplId, null, true);
      if (res.ok) {
        const g = freeGenerals.shift(); if (g) assignGeneral(state, c.id, res.army.id, g.id);
      }
    }
  }
  // Frontlines: create one against the main enemy when at war and keep idle armies attached to it.
  if (atWar && enemyIds.length) {
    state.frontlines = state.frontlines || [];
    const enemy = enemyIds[0];
    let front = state.frontlines.find(f => f.country === c.id && f.against === enemy);
    if (!front) {
      const targetStr = enemyIds.reduce((n, id) => n + militaryStrength(state, id), 0);
      const stance = militaryStrength(state, c.id) > targetStr * 1.15 && (['expansionist', 'opportunistic', 'ambitious'].includes(c.personality) || goalIds.has('expand')) ? 'advance' : 'defend';
      const res = createFrontline(state, c.id, enemy, myArmies.filter(a => !a.battleId).map(a => a.id), stance);
      front = res.front || null;
    } else {
      for (const a of myArmies) if (!a.battleId && !a.frontlineId) { a.frontlineId = front.id; if (!front.armies.includes(a.id)) front.armies.push(a.id); }
      // Re-evaluate stance as the war turns.
      if (front.stance === 'defend' && militaryStrength(state, c.id) > enemyIds.reduce((n, id) => n + militaryStrength(state, id), 0) * 1.2 && goalIds.has('expand')) front.stance = 'advance';
      if (front.stance === 'advance' && c.warExhaustion > 55) front.stance = 'defend';
    }
  }
  const ownOccupied = Object.values(state.provinces).some(pr => pr.owner === c.id && pr.controller !== c.id);
  // Orders: at war, advance on enemy provinces or hold the front in a defensive stance; in peace, rest at home.
  for (const a of myArmies) {
    if (a.battleId || a.order) continue;
    if (!atWar) {
      if (a.org < 55 && a.province !== c.capital) { orderArmyMove(state, c.id, a.id, c.capital); }
      continue;
    }
    const front = (state.frontlines || []).find(f => f.id === a.frontlineId && f.country === c.id);
    if (front && front.stance === 'defend' && !ownOccupied) {
      const post = frontierPost(state, c, enemyIds);
      if (a.province !== post) { orderArmyMove(state, c.id, a.id, post); continue; }
      if (a.org < 74) continue; // recover at the front before any limited attack
    }
    const target = chooseAIWarTarget(state, c, a, enemyIds);
    if (target) orderArmyMove(state, c.id, a.id, target);
  }
  // Peace feelers are handled by aiDiplomacy; opportunistic war declarations too.
}
// A defensive front posts armies in a friendly province that borders an enemy, or at the capital if none exists.
function frontierPost(state, c, enemyIds) {
  const own = countryProvinces(state, c.id).filter(pr => pr.controller === c.id);
  let best = null, bestScore = -1;
  for (const pr of own) {
    const geo = state.world.provinces[pr.index] || state.world.provinces.find(g => g.id === pr.id);
    if (!geo) continue;
    let adjacentEnemy = false, enemyStrength = 0;
    for (const nb of geo.neighbors) {
      const q = state.world.provinces[nb]?.id ? state.provinces[state.world.provinces[nb].id] : null;
      if (q && (enemyIds.includes(q.owner) || enemyIds.includes(q.controller))) {
        adjacentEnemy = true;
        enemyStrength += state.armies.filter(x => x.province === q.id && enemyIds.includes(x.country)).reduce((n, x) => n + x.strength, 0);
      }
    }
    const score = (adjacentEnemy ? 50 : 0) + (pr.id === c.capital ? 10 : 0) + (pr.fortification || 0) * 4 - enemyStrength * 0.5 + pr.supplyCapacity * 0.2;
    if (score > bestScore) { bestScore = score; best = pr.id; }
  }
  return best || c.capital;
}
function chooseAIWarTarget(state, c, army, enemyIds) {
  const from = army.province;
  const targets = [];
  for (const p of Object.values(state.provinces)) {
    if (p.controller === c.id || p.owner === c.id) continue;
    if (!enemyIds.includes(p.controller) && !enemyIds.includes(p.owner)) continue;
    // Prefer reconquering our own occupied land, then enemy provinces with few defenders.
    let score = 0;
    if (p.owner === c.id) score += 40;
    if (p.controller !== p.owner) score += 5;
    if (p.capital) score += 8;
    const enemyArmies = state.armies.filter(x => x.province === p.id && x.country !== c.id && enemyIds.includes(x.country));
    const enemyStrength = enemyArmies.reduce((n, x) => n + x.strength, 0);
    if (enemyStrength > army.strength * 0.75) score -= 25 + enemyStrength * 2;
    const geo = state.world.provinces.find(g => g.id === p.id);
    if (geo) score += geo.neighbors.length * 0.2;
    // Path test (respects access, war and transports).
    const path = findArmyPath(state, c.id, army, from, p.id);
    if (!path) continue;
    score -= path.steps.length * 1.2;
    targets.push({ id: p.id, score });
  }
  if (!targets.length) return null;
  targets.sort((a, b) => b.score - a.score);
  return targets[0].id;
}

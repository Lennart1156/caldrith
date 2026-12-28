// Grand Strategy AI: independent utility-based government for every AI kingdom.
import { GS_COUNTRIES } from './data_countries.js';
import { GS_TECHS, GS_FOCUSES, GS_FOCUS_BY_ID, GS_DECISIONS, GS_DECISION_BY_ID, GS_EVENT_BY_ID, GS_LAWS, GS_LAW_BY_ID, GS_ESTATE_KEYS, GS_AI_RISK, GS_AI_DIFFICULTIES } from './data_politics.js';
import { GS_BUILDINGS, GS_TEMPLATES, GS_TEMPLATE_BY_ID, GS_RESOURCE_IDS, GS_TERRAINS, GS_PROJECTS, GS_RESOURCE_BY_ID, GS_WONDERS } from './data_world.js';
import {
  getCountry, getProvince, countryProvinces, controlledProvinces, areAtWar, addHistory, notify, effectiveModifiers,
  clampNum, hashStr, seasonIndex, provinceOutput, provinceSpecialization, getRelation, hasTreaty, areAtWar as stateAtWar, priceLevel,
  isHumanSeat,
} from './state.js';
import { GS_ORGANIZATION_TYPES } from './data_empires.js';
import { foundOrganization, joinOrganization, leaveOrganization, organizationOf } from './empires.js';
import { canPayCost, payCost, buildingCostFor, doMarketTrade, developProvince, setBudgetPriority, projectCost, projectDays, projectLevel, startNationalProject, issueBond, repayBond, investProvince, crownInvestmentCost, creditRatingOf, tradeRouteProfit } from './economy.js';
import { chooseAIEvent, resolveEventChoice, changeLaw, reformGovernment, enactDecision, decisionAvailable, appointAdvisor, applyEffects, getEventDef } from './politics.js';
import { aiDiplomacy, declareWar, militaryStrength, alliancePartners, aiThreatAssessment } from './diplomacy.js';
import {
  recruitArmy, orderArmyMove, findArmyPath, findGeneral, assignGeneral, createFrontline, buildFleet, canEnterProvince, setDoctrine, templateCost,
  planNavalInvasion, cancelInvasionPlan, invasionTargetsFor, setOccupationPolicy, entrenchArmy, reinforceArmy,
} from './military.js';
import { GS_DOCTRINES } from './data_politics.js';
import { GS_CIVIL_WAR_FACTIONS } from './data_history.js';
import { crisisPressure, factionSupport, pickFaction, suppressRebellion, updateCrisisState } from './crisis.js';
import { grantCulturalAutonomy } from './society.js';
import { startMission, networkOf } from './espionage.js';
import { aiNote, aiRecentDecisions } from './ai_log.js';
import { GS_AI_PLANNING, GS_AI_REASONS, GS_INVESTMENT, GS_CREDIT } from './data_living.js';
import { highIndependenceProvinces, grantHomeRule, suppressMovement, independencePressure, societyStrained } from './livingworld.js';
import { beginWonder, startGoldenAge, goldenAgeStatus, wonderBlockReason } from './legacy.js';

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
    goals, primaryGoal: goals[0] || 'develop_homeland', budget, budgetReason, warCount, intentions: aiIntentions(state, c),
    cycle: c.cycle?.phase || 'Stable', threat: { level: threat.level, score: threat.score, top: threat.threats[0] || null },
    construction: project ? { provinceId: project.provinceId, provinceName: prov?.name || '', buildingId: project.type, progress: Math.round(project.progress || 0), days: project.days } : null,
    researchId: c.research?.id || null, focusId: c.focus?.id || null,
    nationalProject: c.activeProject ? { id: c.activeProject.id, level: c.activeProject.level, progress: Math.round(c.activeProject.progress || 0), days: c.activeProject.days } : null,
    completedProjects: Object.values(c.projects || {}).reduce((n, v) => n + v, 0), overextension: Math.round(c.overextension || 0),
    shortages: (c.shortages || []).slice(), activeLoans: (state.diplomacy?.loans || []).filter(l => l.status === 'active' && (l.lender === c.id || l.borrower === c.id)).length,
    treasury: Math.round(c.treasury || 0), balance: c.economy?.lastMonth ? Math.round(c.economy.lastMonth.balance * 10) / 10 : null,
    grandStrategy: c.ai?.grandStrategy || null,
    crisis: c.crisis ? { pressure: c.crisis.pressure || 0, stage: c.crisis.stage || 'calm', civilWar: !!c.civilWar } : null,
    invasionPlan: c.ai?.invasionPlan || null,
    intelNetworks: Object.keys(c.intel?.networks || {}).length, activeMissions: (c.intel?.missions || []).filter(m => m.status === 'active').length,
    inflationIndex: Math.round(state.inflation?.index || 100),
    // 1.9.0 explainability: recent decisions, remembered threats, war preparation and recovery plans.
    recentDecisions: aiRecentDecisions(c, 6),
    threats: (c.ai?.threats || threat.threats || []).slice(0, 4),
    borderBuildup: (c.ai?.threats || threat.threats || []).some(t => (t.factors || []).includes('border_buildup')),
    credit: { rating: c.creditRating || 'BBB', bonds: (c.bonds || []).length, principal: (c.bonds || []).reduce((n, b) => n + (b.principal || 0), 0), score: c.creditScore ?? null },
    warPrep: c.ai?.prep || null,
    recovery: c.reconstruction || null,
    independence: { pressure: Math.round(independencePressure(state, c) * 10) / 10, provinces: highIndependenceProvinces(state, c, 40).map(p => ({ id: p.id, name: p.name, value: Math.round(p.independence || 0) })) },
    warExhaustion: Math.round(c.warExhaustion || 0), warToll: c.warToll || null,
    tradePartners: (state.trade?.agreements || []).filter(ag => ag.a === c.id || ag.b === c.id).length,
    investments: countryProvinces(state, c.id).reduce((n, p) => n + (p.investment || 0), 0),
  };
}

// 1.8.0 long-term grand strategies: each realm commits to a course for several years and weighs war, trade and diplomacy by it.
export const AI_GRAND_STRATEGIES = {
  survive: { name: 'Defend the Realm', desc: 'Throw every resource into surviving the current war.' },
  expand_empire: { name: 'Expand the Realm', desc: 'Claim border provinces and press old claims.' },
  naval_empire: { name: 'Naval Supremacy', desc: 'Build fleets, harbours and overseas footholds.' },
  mercantile: { name: 'Mercantile Power', desc: 'Grow trade, markets and sound state finances.' },
  diplomatic_league: { name: 'League of Friends', desc: 'Bind neighbours by treaties and alliances.' },
  preserve_order: { name: 'Preserve the Old Order', desc: 'Keep the estates loyal, the faith strong and the peace.' },
  consolidate: { name: 'Consolidate the Realm', desc: 'Develop the homeland and integrate its provinces.' },
  isolation: { name: 'Splendid Isolation', desc: 'Guard the borders and stay out of foreign wars.' },
  recover_lands: { name: 'Recover the Lost Lands', desc: 'Rebuild the army and home front, then win back what was lost.' },
};
export function aiChooseGrandStrategy(state, c) {
  c.ai = c.ai || {};
  const atWar = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  const cur = c.ai.grandStrategy;
  const threat = aiThreatAssessment(state, c.id);
  const pers = c.personality || 'balanced';
  const occupiedOwn = countryProvinces(state, c.id).filter(p => p.controller !== c.id).length;
  const sinceLoss = c.lastWarLostDay != null ? state.dayCount - c.lastWarLostDay : 1e9;
  const recovering = occupiedOwn > 0 || (sinceLoss < GS_AI_PLANNING.recoveryLossDays && (c.warToll?.recoveredDay != null || c.reconstruction?.active || (c.warExhaustion || 0) > 8));
  const emergency = (atWar && cur && cur.id !== 'survive' && ((c.crisis?.pressure || 0) > 32 && (c.stability || 50) < 48)) || (cur && cur.id === 'expand_empire' && recovering && !atWar);
  const warChanged = cur ? (!!cur.war !== atWar || !!cur.lost !== recovering) : false;
  if (cur && state.dayCount - (c.ai.grandStrategySince ?? -999) < 1460 && !emergency && !warChanged) return cur;
  let id = 'consolidate';
  if (atWar && (threat.score >= 45 || (c.warExhaustion || 0) > 40 || (c.stability || 50) < 45)) id = 'survive';
  else if (c.crisis && c.crisis.pressure >= 52 && !c.civilWar && ['stability', 'traditionalist', 'diplomatic'].includes(pers)) id = 'preserve_order';
  else if (!atWar && recovering && (occupiedOwn > 0 || sinceLoss < GS_AI_PLANNING.recoveryLossDays)) id = 'recover_lands';
  else if (c.treasury < 40 || ['Recession', 'Depression'].includes(c.cycle?.phase)) id = 'mercantile';
  else if (pers === 'naval' || goalIdsHas(c, 'naval_dominance')) id = 'naval_empire';
  else if (['expansionist', 'ambitious', 'militaristic', 'opportunistic'].includes(pers)) id = 'expand_empire';
  else if (pers === 'diplomatic') id = 'diplomatic_league';
  else if (['economic', 'industrial', 'technological'].includes(pers)) id = 'mercantile';
  else if (pers === 'isolationist') id = 'isolation';
  else if (['defensive', 'traditionalist', 'stability'].includes(pers)) id = 'preserve_order';
  if (!cur || cur.id !== id) {
    c.ai.grandStrategy = { id, name: AI_GRAND_STRATEGIES[id].name, desc: AI_GRAND_STRATEGIES[id].desc, sinceDay: state.dayCount, war: atWar, lost: recovering };
    c.ai.grandStrategySince = state.dayCount;
    if (cur && cur.id !== id) aiNote(state, c, 'strategy_change', { strategy: AI_GRAND_STRATEGIES[id].name });
  } else { cur.war = atWar; cur.lost = recovering; }
  return c.ai.grandStrategy;
}
function goalIdsHas(c, id) { return ((c.ai && c.ai.goals) || []).some(g => g.id === id); }

// Long-term national goals are chosen from the realm's situation and personality, then kept for two years.
export function aiUpdateGoals(state, c) {
  c.ai = c.ai || {};
  const atWarNow = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  const socNow = c.societySummary || null;
  const socialWeak = societyStrained(socNow);
  const weakNow = c.treasury < 60 || c.cycle?.phase === 'Recession' || c.cycle?.phase === 'Depression' || socialWeak || !!(c.economy.lastMonth && c.economy.lastMonth.balance < -8 && c.treasury < 240);
  if (socialWeak && state.dayCount - (c.ai.lastSocietyWarnDay ?? -999) > 360) {
    c.ai.lastSocietyWarnDay = state.dayCount;
    aiNote(state, c, 'society_warning', { unemployment: Math.round((socNow.unemployment ?? 0) * 100), living: Math.round(socNow.livingStandard ?? 0) });
  }
  const hadRecovery = (c.ai.goals || []).some(g => g.id === 'economic_recovery');
  if (c.ai.goals && c.ai.goals.length && state.dayCount - (c.ai.lastGoalDay ?? -999) < 730 && c.ai.goalWar === atWarNow && hadRecovery === weakNow) return c.ai.goals;
  const atWar = atWarNow;
  const goals = [];
  const add = (id, priority) => { const ex = goals.find(g => g.id === id); if (ex) ex.priority = Math.max(ex.priority, priority); else goals.push({ id, priority }); };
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
  // 1.9.0: fresh priorities react to occupation, war-torn provinces, independence movements, trade threats and war preparation.
  // New situations feed the existing goal vocabulary so every priority below is actually acted on by the AI.
  const occupiedOwn = countryProvinces(state, c.id).filter(p => p.controller !== c.id).length;
  if (occupiedOwn > 0) add('survive', 88); // recover lost territory
  const hurtProv = countryProvinces(state, c.id).some(p => p.controller === c.id && (p.devastation || 0) > 3);
  if (!atWar && hurtProv) add('develop_homeland', 84); // rebuild the homeland
  if (highIndependenceProvinces(state, c, 45).length > 0) add('stability', 82); // internal unity
  const partnerAtWar = (state.trade?.agreements || []).some(ag => { if (ag.a !== c.id && ag.b !== c.id) return false; const other = ag.a === c.id ? ag.b : ag.a; return state.wars.some(w => !w.ended && (w.attackers.includes(other) || w.defenders.includes(other))); });
  if (partnerAtWar) add('treasury', 60); // trade security
  const wantsWarGoal = ['expansionist', 'opportunistic', 'militaristic', 'ambitious'].includes(pers) && !atWar && !weakNow;
  if (wantsWarGoal && (c.ai.prep && !c.ai.prep.ready)) add('military_readiness', 76); // prepare for war
  if ((c.crisis?.pressure || 0) >= 45 || c.civilWar) add('stability', 91); // restore order
  if ((state.inflation?.index ?? 100) >= 130) add('treasury', 78); // sound coin
  if (weakNow && !goals.some(g => g.id === 'economic_recovery')) add('economic_recovery', 92);
  if (!goals.length) add('develop_homeland', 60);
  goals.sort((a, b) => b.priority - a.priority);
  c.ai.goals = goals.slice(0, 3).map(g => ({ ...g, since: state.date.year }));
  c.ai.lastGoalDay = state.dayCount;
  c.ai.goalWar = atWarNow;
  return c.ai.goals;
}
export function aiGoalIds(c) { return new Set(((c.ai && c.ai.goals) || []).map(g => g.id)); }

// 2.3.0: what an AI realm is trying to do right now, in structured form for the Intelligence panel.
// The ids are stable; the interface translates them. No hidden information is exposed.
export function aiIntentions(state, c) {
  if (!c) return null;
  const goalIds = aiGoalIds(c);
  const wars = (state.wars || []).filter(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  const atWar = wars.length > 0;
  const threatNow = (c.ai && c.ai.threats && c.ai.threats[0]) || null;
  const soc = c.societySummary || null;
  const unemployment = soc ? soc.unemployment : 0.06;
  const living = soc ? soc.livingStandard : 45;
  const socialWeak = societyStrained(soc);
  const phase = c.cycle?.phase || 'Stable';
  const reasons = [];
  if (atWar) reasons.push('war');
  if (phase === 'Recession') reasons.push('recession');
  if (phase === 'Depression') reasons.push('depression');
  if (unemployment > 0.11) reasons.push('high_unemployment');
  if (living < 40) reasons.push('low_living_standards');
  if ((c.shortages || []).length) reasons.push('shortages');
  if ((c.treasury || 0) < 60) reasons.push('low_treasury');
  if ((c.debt || 0) > 100) reasons.push('debt');
  // Economic priority.
  let economy = 'balanced';
  if (atWar && ((c.treasury || 0) < 250 || goalIds.has('war_economy') || goalIds.has('survive'))) economy = 'war_footing';
  else if (goalIds.has('economic_recovery') || socialWeak || phase === 'Recession' || phase === 'Depression') economy = 'recovery';
  else if (goalIds.has('industrialize') || goalIds.has('develop_homeland') || goalIds.has('food_security') || c.budget?.works === 2) economy = 'development';
  else if (phase === 'Boom' || goalIds.has('treasury') || ['economic', 'naval', 'diplomatic'].includes(c.personality)) economy = 'trade';
  if (economy !== 'recovery' && economy !== 'war_footing' && phase === 'Boom') reasons.push('growth');
  // Military intention.
  const occupiedOwn = countryProvinces(state, c.id).some(p => p.controller !== c.id);
  const pers = c.personality || 'balanced';
  let military = 'peace', mTarget = null;
  if (atWar) {
    const enh = wars.flatMap(w => w.attackers.includes(c.id) ? w.defenders : w.attackers).filter(id => state.countries[id] && !state.countries[id].defeated);
    mTarget = state.countries[enh[0]]?.name || null;
    const losing = occupiedOwn || (c.warExhaustion || 0) > 55 || (c.crisis?.pressure || 0) > 55;
    military = losing ? 'defend' : (goalIds.has('expand') || goalIds.has('exploit_weakness') || ['expansionist', 'opportunistic', 'militaristic', 'ambitious'].includes(pers)) ? 'attack' : 'defend';
  } else if (occupiedOwn || (c.lastWarLostDay != null && state.dayCount - c.lastWarLostDay < 1500 && ((c.ai?.goals || []).some(g => g.id === 'survive') || (c.warExhaustion || 0) > 8))) military = 'recover';
  else if (c.ai?.prep?.active) { military = 'prepare'; mTarget = c.ai.prep.target || threatNow?.name || null; }
  else if (c.ai?.prep?.ready) { military = 'ready'; mTarget = c.ai.prep.target || threatNow?.name || null; }
  else if ((c.ai?.threatScore || 0) >= 35 || (threatNow && (threatNow.score || 0) >= 35)) { military = 'deter'; mTarget = threatNow?.name || null; }
  // Diplomatic intention.
  const rivalIds = (state.diplomacy?.rivals || []).filter(k => k.split('|').includes(c.id)).map(k => k.split('|').find(x => x !== c.id)).filter(Boolean);
  const allies = alliancePartners(state, c.id).filter(id => state.countries[id] && !state.countries[id].defeated);
  let diplomacy = 'neutral', dTarget = null;
  if (atWar) { diplomacy = 'alliances'; dTarget = state.countries[allies[0]]?.name || null; }
  else if (pers === 'isolationist') diplomacy = 'isolation';
  else if (['diplomatic', 'defensive', 'stability', 'traditionalist'].includes(pers) || goalIds.has('diplomatic_network')) diplomacy = 'alliances';
  else if (['economic', 'naval', 'industrial', 'technological'].includes(pers) || goalIds.has('treasury')) diplomacy = 'trade';
  else if (['expansionist', 'opportunistic', 'militaristic', 'ambitious'].includes(pers) || goalIds.has('exploit_weakness')) diplomacy = 'rivals';
  if (diplomacy === 'alliances') dTarget = state.countries[allies[0]]?.name || (atWar ? mTarget : null);
  else if (diplomacy === 'rivals') dTarget = state.countries[rivalIds[0]]?.name || threatNow?.name || null;
  else if (diplomacy === 'trade') {
    const partner = (state.trade?.agreements || []).find(ag => ag.a === c.id || ag.b === c.id);
    const other = partner ? (partner.a === c.id ? partner.b : partner.a) : null;
    dTarget = state.countries[other]?.name || null;
  }
  // Social condition.
  let society = 'stable';
  if ((c.crisis?.pressure || 0) >= 40 || (c.stability || 50) < 40 || (c.unrest || 0) > 45) society = 'unrest';
  else if (socialWeak || unemployment > 0.10 || living < 42 || (c.stability || 50) < 48) society = 'strained';
  else if (c.reconstruction?.active && (c.reconstruction.provinces || 0) > 0 && !atWar) society = 'rebuilding';
  return {
    economy: { id: economy, reasons },
    military: { id: military, target: mTarget },
    diplomacy: { id: diplomacy, target: dTarget },
    society: { id: society, unemployment: Math.round(unemployment * 1000) / 10, livingStandard: Math.round(living * 10) / 10, reasons: socialWeak ? reasons.filter(r => r === 'high_unemployment' || r === 'low_living_standards') : [] },
  };
}

export function aiThink(state, c) {
  if (!c || c.defeated) return;
  const p = PERSONALITY[c.personality] || PERSONALITY.balanced;
  c.ai = c.ai || { personality: c.personality || 'balanced' };
  c.ai.difficulty = state.settings?.difficulty || 'standard';
  aiUpdateThreatMemory(state, c);
  aiUpdateWarPrep(state, c, p);
  aiUpdateGoals(state, c);
  aiChooseGrandStrategy(state, c);
  aiCrisisResponse(state, c, p);
  aiInternalUnrest(state, c, p);
  aiResolveEvents(state, c);
  aiBudget(state, c, p);
  aiFinance(state, c, p);
  aiLegacy(state, c, p);
  aiProjects(state, c, p);
  aiConstruction(state, c, p);
  aiCrownInvestment(state, c, p);
  aiResearch(state, c, p);
  aiFocus(state, c, p);
  aiPolitics(state, c, p);
  aiCourt(state, c, p);
  aiMilitary(state, c, p);
  aiDiplomacy(state, c);
  aiOrganizations(state, c);
  aiEspionage(state, c, p);
  c.ai.lastPlan = aiExplain(state, c);
}
// A rebel realm runs only the government functions a rising needs: budget, finance and its armies.
function aiRebelThink(state, c) {
  if (!c || c.defeated) return;
  const p = PERSONALITY[c.personality] || PERSONALITY.balanced;
  c.ai = c.ai || { personality: c.personality || 'balanced' };
  aiBudget(state, c, p);
  aiFinance(state, c, p);
  aiMilitary(state, c, p);
}
export function aiTickAll(state) {
  const diff = aiDifficulty(state);
  const interval = Math.max(1, diff.thinkEvery || 12);
  for (const c of Object.values(state.countries)) {
    if (c.defeated) continue;
    if (state.observer || !isHumanSeat(state, c.id)) {
      const stagger = hashStr(c.id, 3) % interval;
      if ((state.dayCount + stagger) % interval === 0) {
        c.ai.lastThink = state.dayCount;
        if (c.isRebel && c.civilWarParent) aiRebelThink(state, c);
        else aiThink(state, c);
      }
    }
  }
}

// 1.9.0 threat memory: keep the latest threat picture and raise an alert when troops mass on the border.
function aiUpdateThreatMemory(state, c) {
  if (state.dayCount - (c.ai.lastThreatDay ?? -999) < 6 && Array.isArray(c.ai.threats)) return c.ai.threats;
  const assess = aiThreatAssessment(state, c.id);
  c.ai.lastThreatDay = state.dayCount;
  c.ai.threats = assess.threats;
  c.ai.threatLevel = assess.level;
  c.ai.threatScore = assess.score;
  const buildup = assess.threats.find(t => (t.factors || []).includes('border_buildup'));
  if (buildup && state.dayCount - (c.ai.lastBuildupAlertDay ?? -999) > 180) {
    c.ai.lastBuildupAlertDay = state.dayCount;
    aiNote(state, c, 'threat_alert', { target: buildup.name });
  }
  return assess.threats;
}
// 1.9.0 war preparation: aggressive realms judge whether economy and army are ready before seeking war.
function aiUpdateWarPrep(state, c, p) {
  const atWar = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  if (atWar) { c.ai.prep = null; return null; }
  const pers = c.personality || 'balanced';
  const aggressive = ['expansionist', 'opportunistic', 'militaristic', 'ambitious'].includes(pers);
  if (!aggressive) { c.ai.prep = null; return null; }
  const armies = state.armies.filter(a => a.country === c.id && a.strength > 0.1);
  const strength = armies.reduce((n, a) => n + a.strength, 0);
  const avgOrg = strength > 0 ? armies.reduce((n, a) => n + a.strength * (a.org || 0), 0) / strength : 0;
  const avgEq = strength > 0 ? armies.reduce((n, a) => n + a.strength * (a.equipment ?? 60), 0) / strength : 0;
  const score = Math.round(clampNum(
    Math.min(1.25, (c.treasury || 0) / GS_AI_PLANNING.warReadyTreasury) * 22 +
    Math.min(1.25, (c.resources.food || 0) / GS_AI_PLANNING.warReadyFood) * 16 +
    Math.min(1.5, ((c.resources.tools || 0) + (c.resources.iron || 0) * 0.6) / GS_AI_PLANNING.warReadyStrategic) * 14 +
    Math.min(1.25, avgOrg / GS_AI_PLANNING.warReadyOrg) * 20 +
    Math.min(1.25, avgEq / GS_AI_PLANNING.warReadyEquipment) * 14 +
    (c.warExhaustion < 20 ? 8 : 0) + (c.stability > 45 ? 6 : 0), 0, 100));
  const threat = (c.ai.threats || [])[0];
  const since = c.ai.prep?.sinceDay ?? state.dayCount;
  const ready = score >= 78 || state.dayCount - since > GS_AI_PLANNING.prepMaxDays;
  c.ai.prep = { active: !ready, ready, score, sinceDay: since, target: threat?.name || null, updatedDay: state.dayCount };
  if (ready && state.dayCount - (c.ai.lastWarReadyNoteDay ?? -999) > 360 && threat) {
    c.ai.lastWarReadyNoteDay = state.dayCount;
    aiNote(state, c, 'war_ready', { target: threat.name, score });
  }
  return c.ai.prep;
}
// 1.9.0 internal unity: strong independence movements meet home rule or suppression according to the realm's character.
function aiInternalUnrest(state, c, p) {
  if (c.civilWar || c.isRebel) return;
  if (state.dayCount - (c.ai.lastUnrestActionDay ?? -999) < 150) return;
  const hot = highIndependenceProvinces(state, c, 42);
  if (!hot.length) return;
  const top = hot[0];
  const harsh = ['militaristic', 'expansionist', 'ambitious'].includes(c.personality) || c.government === 'absolute_monarchy';
  if (!harsh && (top.independence || 0) >= 45 && c.treasury >= 40 && c.influence >= 14) {
    const res = grantHomeRule(state, c, top.id);
    if (res.ok) { c.ai.lastUnrestActionDay = state.dayCount; aiNote(state, c, 'autonomy_granted', { province: top.name }); }
  } else if (harsh && (top.independence || 0) >= 50 && c.treasury >= 70 && c.influence >= 8) {
    const res = suppressMovement(state, c, top.id);
    if (res.ok) { c.ai.lastUnrestActionDay = state.dayCount; aiNote(state, c, 'movement_suppressed', { province: top.name }); }
  } else if ((top.independence || 0) >= 55 && c.treasury >= 40 && c.influence >= 14) {
    const res = grantHomeRule(state, c, top.id);
    if (res.ok) { c.ai.lastUnrestActionDay = state.dayCount; aiNote(state, c, 'autonomy_granted', { province: top.name }); }
  }
}
// 1.9.0 crown investment: surplus gold goes into lasting provincial improvements instead of idling in the treasury.
function aiCrownInvestment(state, c, p) {
  if (c.isRebel || c.civilWar) return;
  const diff = aiDifficulty(state);
  const atWar = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  const reserve = (atWar ? 260 : 150) + Math.max(0, diff.reserveBuffer || 0) * 0.5 + (c.reconstruction?.active ? 80 : 0);
  if (c.treasury < reserve + 200) return;
  const provs = countryProvinces(state, c.id).filter(pr => pr.controller === c.id && (pr.investment || 0) < GS_INVESTMENT.maxLevel);
  if (!provs.length) return;
  const pers = c.personality || 'balanced';
  const roleWeight = (pr) => {
    const role = provinceSpecialization(pr);
    const pref = { economic: ['trade', 'crafts', 'maritime'], industrial: ['mining', 'crafts', 'timber'], naval: ['maritime', 'trade'], technological: ['trade', 'grain'], militaristic: ['mining', 'frontier', 'pastoral'], defensive: ['frontier', 'grain'] }[pers] || [];
    return pref.includes(role) ? 1.25 : 1;
  };
  provs.sort((a, b) => ((b.population * (1 + (b.economy || 1)) * roleWeight(b)) / (1 + (b.investment || 0) * 0.7)) - ((a.population * (1 + (a.economy || 1)) * roleWeight(a)) / (1 + (a.investment || 0) * 0.7)));
  for (const pr of provs.slice(0, 3)) {
    const cost = crownInvestmentCost(state, c, pr);
    if (c.treasury < cost + reserve) continue;
    const res = investProvince(state, c, pr.id);
    if (res.ok) { aiNote(state, c, 'investment', { amount: cost, province: pr.name, level: res.level }); return; }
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
  const socWeak = societyStrained(c.societySummary);
  const weak = phase === 'Recession' || phase === 'Depression' || goalIds.has('economic_recovery') || socWeak || c.treasury < 50 || !!(c.economy.lastMonth && c.economy.lastMonth.balance < -8 && c.treasury < 240);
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
  aiFinanceBondsAndCrisis(state, c, Array.isArray(c.bonds) ? c.bonds : []);
  // Raise taxes in war or debt, lower them in prosperity and peace.
  if (state.dayCount - (c.ai.lastTaxDay || -999) > 240 && c.influence > 20) {
    const atWar = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
    const richPeace = !atWar && c.treasury > 2500 && c.cycle?.phase !== 'Depression';
    const socialWeakTax = societyStrained(c.societySummary);
    const desired = atWar && c.treasury < 120 ? 'high_tax' : (richPeace || c.stability < 50 || (!atWar && socialWeakTax) ? 'low_tax' : 'standard_tax');
    if (c.laws.taxation !== desired && c.stability > 32) {
      const res = changeLaw(state, c, 'taxation', desired, true);
      if (res.ok) { c.ai.lastTaxDay = state.dayCount; aiLawCooldown(c, state); }
    }
  }
}
function aiLawCooldown(c, state) { c.ai.lastLawDay = state.dayCount; }
// 1.9.0 debt, reconstruction and crisis record: bonds bridge wars, surplus repays them, and the realm reacts to crises.
function aiFinanceBondsAndCrisis(state, c, bonds) {
  const diff = aiDifficulty(state);
  const atWarNow = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  const rating = creditRatingOf(state, c);
  // A solvent realm repays its smallest bond early once its reserve is comfortably above the buffer.
  if (bonds.length && c.treasury > 900 + Math.max(0, diff.reserveBuffer || 0) && state.dayCount - (c.ai.lastBondRepayDay ?? -999) > 120) {
    const sorted = bonds.slice().sort((a, b) => (a.principal || 0) - (b.principal || 0));
    const res = repayBond(state, c, sorted[0].id);
    if (res.ok) c.ai.lastBondRepayDay = state.dayCount;
  }
  if (bonds.length < GS_CREDIT.maxActive && rating.id !== 'CCC' && state.dayCount > 90) {
    const distress = (c.treasury < 30 && (atWarNow || (c.economy?.lastMonth?.balance ?? 0) < -4)) || (atWarNow && c.treasury < 70);
    if (distress && state.dayCount - (c.ai.lastBondIssueDay ?? -999) > 240) {
      const amount = Math.min(GS_CREDIT.maxAmount, atWarNow ? 180 : 120);
      const res = issueBond(state, c, amount);
      if (res.ok) { c.ai.lastBondIssueDay = state.dayCount; aiNote(state, c, 'bond_issued', { amount, rate: ((res.bond?.rate || rating.rate) * 100).toFixed(2) }); }
    }
  }
  if (c.reconstruction?.active && (c.reconstruction.spend || 0) > 0 && state.dayCount - (c.ai.lastReconNoteDay ?? -999) > 240) {
    c.ai.lastReconNoteDay = state.dayCount;
    aiNote(state, c, 'reconstruction', { n: c.reconstruction.provinces || 1 });
  }
  if ((['Recession', 'Depression'].includes(c.cycle?.phase) || c.treasury < 40) && state.dayCount - (c.ai.lastEcoNoteDay ?? -999) > 240) {
    c.ai.lastEcoNoteDay = state.dayCount;
    aiNote(state, c, 'economy_first', { reason: ['Recession', 'Depression'].includes(c.cycle?.phase) ? GS_AI_REASONS.weak_economy.text : GS_AI_REASONS.low_treasury.text });
  }
}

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
    if (def.country && def.country !== c.id) continue;
    const lv = projectLevel(c, def.id);
    if (lv >= (def.maxLevel || 5)) continue;
    const cost = projectCost(state, c, def);
    if (!canPayCost(c, cost)) continue;
    const reserve = (atWar ? 80 : 170) + Math.max(0, diff.reserveBuffer || 0) * 0.5;
    if (c.treasury < cost.gold + reserve) continue;
    let score = 16 + (prefs[def.id] || 4) * 2 + (lv === 0 ? 4 : 0);
    // A realm's own project reflects its national identity, so AI realms favour it under normal cost rules.
    if (def.country === c.id) score += 6 + (lv === 0 ? 4 : 0);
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

// Wonders and Golden Ages: an AI realm proclaims a fitting Golden Age as soon as it can and, when its treasury is
// comfortably above its reserve, begins an unclaimed Wonder it qualifies for. It uses the same commands as a player.
function aiLegacy(state, c, p) {
  const diff = aiDifficulty(state);
  const goalIds = aiGoalIds(c);
  const atWar = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  if (!c.goldenAge && state.dayCount - (c.ai.lastGoldenAgeTryDay ?? -999) > 90) {
    c.ai.lastGoldenAgeTryDay = state.dayCount;
    const gaStatus = goldenAgeStatus(state, c);
    if (gaStatus.canStart) {
      let type = 'letters';
      if (atWar || ['militaristic', 'opportunistic', 'expansionist', 'ambitious'].includes(c.personality) || goalIds.has('war_economy')) type = 'arms';
      else if (['economic', 'naval', 'industrial', 'diplomatic'].includes(c.personality) || goalIds.has('treasury') || goalIds.has('economic_recovery')) type = 'trade';
      else if (['technological', 'traditionalist'].includes(c.personality) || goalIds.has('research_lead')) type = 'letters';
      startGoldenAge(state, c, type);
    }
  }
  if (c.activeWonder) return;
  if (state.dayCount - (c.ai.lastWonderTryDay ?? -999) < 60) return;
  c.ai.lastWonderTryDay = state.dayCount;
  const reserve = 260 + Math.max(0, diff.reserveBuffer || 0);
  if (c.treasury < 500 + reserve) return;
  if (atWar && c.treasury < 1100 + reserve) return;
  if ((c.warExhaustion || 0) > 45) return;
  if ((c.economy?.lastMonth?.balance ?? 0) < -25) return;
  const provs = countryProvinces(state, c.id).filter(pr => pr.controller === c.id && pr.owner === c.id && !pr.wonder);
  if (!provs.length) return;
  const prefs = {
    defensive: { citadel_of_kings: 9, grand_cathedral: 7, great_hospital_wonder: 6 },
    traditionalist: { grand_cathedral: 9, citadel_of_kings: 7, royal_library: 5 },
    technological: { royal_library: 9, imperial_observatory: 9, great_hospital_wonder: 5 },
    economic: { grand_exchange: 9, colossal_lighthouse: 8 },
    naval: { colossal_lighthouse: 10, grand_exchange: 7 },
    diplomatic: { grand_cathedral: 8, grand_exchange: 7, royal_library: 6 },
    expansionist: { hall_of_champions: 9, citadel_of_kings: 8 },
    militaristic: { hall_of_champions: 10, citadel_of_kings: 8 },
    opportunistic: { hall_of_champions: 8, grand_exchange: 8 },
    ambitious: { hall_of_champions: 8, citadel_of_kings: 8, grand_cathedral: 7 },
    industrial: { grand_exchange: 8, imperial_observatory: 7, royal_library: 6 },
    isolationist: { great_hospital_wonder: 8, grand_cathedral: 7, royal_library: 6 },
    balanced: { royal_library: 6, grand_cathedral: 6, grand_exchange: 6, great_hospital_wonder: 6, hall_of_champions: 6 },
  };
  const pref = prefs[c.personality] || prefs.balanced;
  const choices = [];
  for (const def of GS_WONDERS) {
    if (state.wonders?.[def.id] || (c.wondersBuilt || []).includes(def.id)) continue;
    for (const pr of provs) {
      if (wonderBlockReason(state, c, def.id, pr.id)) continue;
      if (c.treasury - def.cost.gold < reserve) continue;
      let score = 10 + (pref[def.id] || 3) * 2;
      if (pr.id === c.capital) score += 6;
      score += (pr.development || 0) * 0.8 + Math.min(6, (pr.population || 0) / 20000);
      if (def.id === 'citadel_of_kings' && (goalIds.has('fortify_border') || atWar)) score += 8;
      if (def.id === 'colossal_lighthouse' && goalIds.has('naval_dominance')) score += 8;
      if (def.id === 'grand_exchange' && (goalIds.has('treasury') || goalIds.has('economic_recovery'))) score += 6;
      if ((def.id === 'royal_library' || def.id === 'imperial_observatory') && goalIds.has('research_lead')) score += 8;
      if (def.id === 'great_hospital_wonder' && (goalIds.has('stability') || goalIds.has('food_security'))) score += 6;
      if (diff.foresight < 0.6) score -= 4;
      score += (hashStr(c.id + '|' + def.id + '|' + pr.id + '|wonder', state.dayCount) % 100) / 100;
      choices.push({ def, pr, score });
    }
  }
  if (!choices.length) return;
  choices.sort((a, b) => b.score - a.score);
  if (choices[0].score < 14) return;
  beginWonder(state, c, choices[0].def.id, choices[0].pr.id);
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
  const socialWeakBuild = societyStrained(c.societySummary);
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
      if (socialWeakBuild && ['workshop', 'farm', 'market', 'road', 'granary', 'hospital'].includes(def.id)) score += 7;
      if (def.id === 'exchange') score += (pr.buildings?.market || 0) >= 2 ? 12 + (p.build.market || 1) * 4 + (['economic', 'naval', 'diplomatic'].includes(c.personality) ? 8 : 0) : -10;
      if (def.id === 'exchange' && (goalIds.has('treasury') || goalIds.has('industrialize') || goalIds.has('naval_dominance')) && (pr.buildings?.market || 0) >= 2) score += 8;
      if (def.id === 'lumber') score += (pr.terrain === 'forest' || pr.resource === 'timber') ? 14 : -12;
      if (def.id === 'lumber' && (c.resources.timber || 0) < 80) score += 8;
      if (diff.foresight >= 0.7 && !atWar && ['Recession', 'Depression'].includes(c.cycle?.phase) && !['granary', 'farm', 'lumber', 'warehouse'].includes(def.id)) score -= 8;
      if (diff.foresight >= 0.7 && goalIds.has('food_security') && e.supplyCapacity) score += 4;
      if (diff.foresight >= 0.7 && def.id === 'road') score += pr.population / 80000 + (border.has(pr.id) ? 4 : 0) + (pr.infrastructure || 1) * 1.5;
      if (threatened.has(pr.id) && atWar && (e.fortification || e.defense)) score += 8 * diff.foresight;
      if (diff.foresight >= 0.7 && pr.terrain === 'mountains' && !['road', 'bridge', 'fort', 'granary', 'farm'].includes(def.id)) score -= 4;
      // 1.9.0 regional specialisation: each realm develops provinces toward their real role.
      const role = pr.specialization || provinceSpecialization(pr);
      const roleFit = { grain: ['farm', 'granary', 'warehouse'], timber: ['lumber', 'road', 'workshop'], mining: ['mine', 'workshop', 'road'], crafts: ['workshop', 'market', 'exchange'], maritime: ['port', 'market', 'warehouse'], pastoral: ['market', 'road', 'warehouse'], frontier: ['fort', 'road', 'mine'], trade: ['market', 'exchange', 'warehouse', 'road'] }[role] || [];
      if (roleFit.includes(def.id)) score += 7 + (p.build[def.id] || 0.8) * 3;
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
    if (goalIds.has('industrialize') && /metallurgy|construction|trade|energy|industry/.test(br)) s += 16;
    if ((t.era || 1) >= 2 && /metallurgy|energy|industry/.test(br) && (c.techs.stone_architecture || c.techs.blast_forges || c.techs.watermills || c.techs.chancery)) s += 9;
    if ((t.era || 1) >= 3 && /industry/.test(br)) s += 5;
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

// 2.2.0: AI statecraft for international organisations. Real gold, real relations, no bonuses.
const AI_ORG_PREFS = {
  economic: ['trade_league', 'economic_union', 'permanent_congress'],
  diplomatic: ['permanent_congress', 'cultural_association', 'trade_league'],
  naval: ['trade_league', 'economic_union'],
  industrial: ['economic_union', 'trade_league'],
  balanced: ['trade_league', 'defensive_alliance', 'cultural_association'],
  technological: ['cultural_association', 'trade_league'],
  defensive: ['defensive_alliance', 'permanent_congress', 'cultural_association'],
  traditionalist: ['cultural_association', 'permanent_congress'],
  stability: ['defensive_alliance', 'permanent_congress'],
  militaristic: ['defensive_alliance'],
  expansionist: ['defensive_alliance'],
  opportunistic: ['trade_league'],
  ambitious: ['permanent_congress', 'trade_league'],
  isolationist: [],
};
const AI_ORG_FOUNDERS = new Set(['economic', 'diplomatic', 'balanced', 'defensive', 'traditionalist', 'industrial', 'stability']);

function aiOrganizations(state, c) {
  if (!c || c.defeated || c.civilWar || c.isRebel) return;
  if (state.dayCount - (c.ai.lastOrgDay || -999) < 180) return;
  c.ai.lastOrgDay = state.dayCount;
  const mine = organizationOf(state, c.id);
  // A realm that goes to war with another member leaves the organisation first.
  for (const org of mine) {
    if ((org.members || []).some(m => m !== c.id && areAtWar(state, m, c.id))) {
      const name = GS_ORGANIZATION_TYPES[org.type]?.name || org.type;
      leaveOrganization(state, c, org.id);
      aiNote(state, c, 'org_left', { organization: name });
      return;
    }
  }
  const prefs = AI_ORG_PREFS[c.personality] || AI_ORG_PREFS.balanced;
  if (!prefs.length || mine.length >= 2) return;
  if ((c.stability ?? 50) < 38 || (c.crisis?.pressure || 0) >= 55) return;
  const pl = priceLevel(state);
  const reserve = 150 * Math.max(1, pl);
  const active = (state.organizations || []).filter(o => o.active && !o.members.includes(c.id));
  // 1) Join an existing organisation that fits the realm and has a friendly leader.
  for (const type of prefs) {
    if (mine.some(o => o.type === type)) continue;
    const def = GS_ORGANIZATION_TYPES[type]; if (!def) continue;
    const cost = Math.round((def.joinCost?.gold || 80) * pl);
    if ((c.treasury || 0) < cost + reserve + 60) continue;
    for (const org of active) {
      if (org.type !== type) continue;
      if (org.members.some(m => areAtWar(state, m, c.id))) continue;
      const leader = state.countries[org.leader]; if (!leader || leader.defeated) continue;
      if (getRelation(state, leader.id, c.id) < 12) continue;
      const res = joinOrganization(state, c, org.id, true);
      if (res.ok) { aiNote(state, c, 'org_joined', { organization: def.name }); return; }
    }
  }
  // 2) Found a new organisation when the realm has the standing, the money and suitable partners.
  if (!AI_ORG_FOUNDERS.has(c.personality) || (c.prestige || 0) < 12 || (c.treasury || 0) < 260) return;
  for (const type of prefs) {
    if (mine.some(o => o.type === type)) continue;
    if ((state.organizations || []).some(o => o.active && o.type === type)) continue;
    const def = GS_ORGANIZATION_TYPES[type]; if (!def) continue;
    const cost = Math.round((def.joinCost?.gold || 80) * pl);
    if ((c.treasury || 0) < cost + reserve + 140) continue;
    const res = foundOrganization(state, c, type, true);
    if (res.ok) { aiNote(state, c, 'org_founded', { organization: def.name, members: Math.max(0, res.organization.members.length - 1) }); return; }
  }
}

// AI response to political pressure and civil war: crack down, grant cultural autonomy or buy off the strongest faction with laws.
function aiCrisisResponse(state, c, p) {
  if (!c || c.defeated || c.isRebel) return;
  c.crisis = c.crisis || { pressure: 0, stage: 'calm', sinceDay: state.dayCount, peak: 0 };
  if (c.civilWar) {
    const harshGov = ['expansionist', 'militaristic', 'ambitious', 'opportunistic'].includes(c.personality) || c.government === 'absolute_monarchy';
    if (harshGov && c.treasury > 160 && c.influence >= 12 && state.dayCount - (c.lastSuppressDay ?? -999) >= 120) {
      const total = countryProvinces(state, c.id).length + countryProvinces(state, c.civilWar.rebelId).length;
      const rebel = state.countries[c.civilWar.rebelId];
      const rprovs = rebel ? countryProvinces(state, rebel.id).length : 0;
      if (rprovs / Math.max(1, total) < 0.5) suppressRebellion(state, c.id);
    }
    return;
  }
  updateCrisisState(state, c);
  const pressure = c.crisis.pressure || 0;
  if (pressure < 38) return;
  // Cultural concessions: grant autonomy to the most strained province instead of forcing integration.
  if (pressure >= 46 && c.influence >= 16 && state.dayCount - (c.ai.lastAutonomyGrantDay || -999) > 300 && c.policies?.culture !== 'integration') {
    const provs = countryProvinces(state, c.id).filter(pr => pr.controller === c.id && (pr.culturalTension || 0) >= 42 && (pr.culturalAutonomy || 0) < 60).sort((a, b) => (b.culturalTension || 0) - (a.culturalTension || 0));
    if (provs.length) {
      const res = grantCulturalAutonomy(state, c, provs[0].id);
      if (res.ok) c.ai.lastAutonomyGrantDay = state.dayCount;
    }
  }
  // Tax concessions for the commons when the realm is close to open revolt.
  if (pressure >= 52 && c.laws.taxation === 'high_tax' && c.influence >= 14 && state.dayCount - (c.ai.lastCrisisLawDay || -999) > 360 && c.stability > 28) {
    const res = changeLaw(state, c, 'taxation', 'standard_tax', true);
    if (res.ok) { c.ai.lastCrisisLawDay = state.dayCount; c.ai.lastLawDay = state.dayCount; }
  } else if (pressure >= 60 && c.influence >= 16 && state.dayCount - (c.ai.lastCrisisLawDay || -999) > 360 && c.stability > 28) {
    // Buy off the strongest faction's estate with a law it favours.
    const factionId = pickFaction(state, c);
    const lawPref = {
      nobles: [['land_ownership', 'noble_estates'], ['regional_autonomy', 'autonomous_duchies']],
      commons: [['taxation', 'low_tax'], ['land_ownership', 'free_peasantry']],
      burghers: [['trade_regulation', 'free_trade']],
      military: [['military_obligations', 'professional_army'], ['court_policy', 'modest_court']],
      clergy: [['religious_tolerance', 'strict_faith'], ['education', 'church_schools']],
      separatists: [['regional_autonomy', 'federal_compact']],
    }[factionId] || [];
    for (const [cat, opt] of lawPref) {
      if (c.laws[cat] === opt) continue;
      const res = changeLaw(state, c, cat, opt, true);
      if (res.ok) {
        c.ai.lastCrisisLawDay = state.dayCount; c.ai.lastLawDay = state.dayCount;
        const estate = c.estates?.[(GS_CIVIL_WAR_FACTIONS[factionId]?.estates || [])[0]];
        if (estate) estate.loyalty = clampNum(estate.loyalty + 4, 0, 100);
        break;
      }
    }
  }
}

// AI espionage: build networks, gather army and economy reports, expose secret treaties and act against enemies.
// Every mission has the same cost, time and discovery risk as for the player.
function aiEspionage(state, c, p) {
  if (c.defeated || c.isRebel || c.civilWar) return;
  if (c.treasury < 110 || state.dayCount < 150) return;
  if (state.dayCount - (c.ai.lastEspionageDay || -999) < 150) return;
  c.ai.lastEspionageDay = state.dayCount;
  c.intel = c.intel || { network: 20, counter: 20, networks: {}, secrets: {}, missions: [] };
  if ((c.intel.missions || []).filter(m => m.status === 'active').length >= 2) return;
  const others = Object.values(state.countries).filter(o => o.id !== c.id && !o.defeated);
  const wars = state.wars.filter(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  const enemies = new Set();
  for (const w of wars) for (const id of (w.attackers.includes(c.id) ? w.defenders : w.attackers)) enemies.add(id);
  const rivals = new Set((state.diplomacy.rivals || []).filter(k => k.split('|').includes(c.id)).map(k => k.split('|').find(x => x !== c.id)));
  const threat = aiThreatAssessment(state, c.id);
  const candidates = others.map(o => {
    let score = 0;
    if (enemies.has(o.id)) score += 30;
    if (rivals.has(o.id)) score += 18;
    score += Math.max(0, threat.threats.find(t => t.id === o.id)?.score || 0) * 0.3;
    score += Math.min(10, militaryStrength(state, o.id) * 0.2);
    return { o, score };
  }).filter(x => x.score > 4).sort((a, b) => b.score - a.score);
  if (!candidates.length) return;
  const pref = {
    diplomatic: ['economy', 'treaties', 'army'], economic: ['economy', 'treaties', 'army'], naval: ['army', 'economy', 'sabotage'],
    militaristic: ['army', 'sabotage', 'network'], expansionist: ['army', 'incite', 'network'], opportunistic: ['incite', 'sabotage', 'economy'],
    defensive: ['army', 'network', 'economy'], traditionalist: ['treaties', 'economy', 'army'], technological: ['economy', 'army', 'treaties'],
    balanced: ['army', 'economy', 'network'],
  }[c.personality] || ['army', 'economy', 'network'];
  for (const { o } of candidates.slice(0, 3)) {
    const net = networkOf(c, o.id);
    if ((c.intel.missions || []).some(m => m.status === 'active' && m.targetId === o.id)) continue;
    const rec = (c.intel.secrets || {})[o.id] || {};
    const stale = (snap) => !snap || state.dayCount - (snap.atDay ?? -999) > 600;
    const hasSecret = (state.diplomacy.treaties || []).some(t => t.secret && (t.a === o.id || t.b === o.id));
    const tries = [];
    if (net < 14) tries.push('infiltrate');
    else {
      for (const kind of pref) {
        if (kind === 'army' && stale(rec.army)) tries.push('army_report');
        else if (kind === 'economy' && stale(rec.economy)) tries.push('economy_report');
        else if (kind === 'treaties' && hasSecret && net >= 22 && !(rec.treaties && state.dayCount - (rec.treaties.atDay ?? -999) < 900)) tries.push('expose_secrets');
        else if (kind === 'sabotage' && enemies.has(o.id) && net >= 28 && c.treasury > 190) tries.push('sabotage');
        else if (kind === 'incite' && (enemies.has(o.id) || rivals.has(o.id)) && net >= 28 && c.treasury > 130) tries.push('incite_unrest');
        else if (kind === 'network' && net < 40) tries.push('infiltrate');
      }
    }
    if (net < 12) tries.unshift('infiltrate');
    if (!tries.length && net < 45) tries.push('infiltrate');
    for (const type of tries) {
      if (type === 'sabotage' && c.treasury < 200) continue;
      if (type === 'incite_unrest' && c.treasury < 140) continue;
      if (c.personality === 'diplomatic' && (type === 'sabotage' || type === 'incite_unrest')) continue;
      const res = startMission(state, c.id, o.id, type);
      if (res.ok) return;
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
  const largestArmy = Math.max(4, ...state.armies.filter(a => a.country === c.id).map(a => a.strength));
  const needTransports = Math.min(6, Math.max(2, Math.ceil(largestArmy / 2)));
  const haveTransports = myFleets.reduce((n, f) => n + (f.transports || 0), 0);
  const wantsNaval = c.personality === 'naval' || goalIds.has('naval_dominance') || (enemyIds.length > 0 && !enemyIds.some(id => shareLandBorder(state, c.id, id))) || (enemyIds.length > 0 && ['expansionist', 'ambitious', 'opportunistic'].includes(c.personality) && haveTransports < needTransports && c.treasury > 420);
  const needFleet = c.personality === 'naval' ? (myFleets.length < (richNaval ? 3 : 2) || haveTransports < needTransports) : (enemyIds.length > 0 && (myFleets.length < 1 || (wantsNaval && haveTransports < needTransports)));
  if (ports.length && !weakEco && c.treasury > 190 && needFleet) {
    const ships = c.personality === 'naval' ? 3 : 2;
    const transports = Math.min(6, Math.max(2, needTransports - haveTransports + 2));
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
  // 1.9.0: react to a military buildup on the border by posting an army facing the threatening realm in peace.
  if (!atWar) {
    const threat = (c.ai.threats || [])[0];
    if (threat && threat.score >= 38 && threat.landBorder && myArmies.length) {
      const post = frontierOpposite(state, c, threat.id);
      const field = myArmies.filter(a => !a.battleId && !a.order).sort((a, b) => b.strength - a.strength)[0];
      if (field && post && field.province !== post && state.dayCount - (c.ai.lastBorderMoveDay ?? -999) > 180) {
        orderArmyMove(state, c.id, field.id, post);
        c.ai.lastBorderMoveDay = state.dayCount;
        aiNote(state, c, 'border_defense', { army: field.name, target: threat.name });
      }
    }
  }
  aiReinforceAndEntrench(state, c, p, wars, enemyIds);
  // 1.8.0: occupation policy and the naval invasion planner use real orders and fleets.
  aiManageOccupationPolicy(state, c);
  aiNavalInvasion(state, c, enemyIds, atWar, ports);
  // Peace feelers are handled by aiDiplomacy; opportunistic war declarations too.
}

// 1.9.0 reinforcement and defensive preparation: fill depleted armies and dig fieldworks on threatened borders.
function aiReinforceAndEntrench(state, c, p, wars, enemyIds) {
  const atWar = wars.length > 0;
  const armies = state.armies.filter(a => a.country === c.id && !a.battleId);
  const reserve = atWar ? 60 : 140;
  for (const a of armies) {
    if ((a.strength || 0) >= (a.maxStrength || 0) * 0.8) continue;
    if (a.order && !atWar) continue;
    if (c.treasury < reserve + 60 || c.manpower < 400) continue;
    const res = reinforceArmy(state, c.id, a.id);
    if (res.ok && state.dayCount - (c.ai.lastReinforceNoteDay ?? -999) > 180) { c.ai.lastReinforceNoteDay = state.dayCount; aiNote(state, c, 'reinforce', { army: a.name }); }
    break;
  }
  if (state.dayCount - (c.ai.lastEntrenchDay ?? -999) < 90) return;
  const threat = (c.ai.threats || [])[0];
  const targetId = enemyIds[0] || (threat && threat.score >= 30 ? threat.id : null);
  if (!targetId || c.treasury < 40) return;
  const candidates = armies.filter(a => !a.order && (a.supply || 0) >= 30 && (a.org || 0) >= 30);
  for (const a of candidates) {
    const pr = state.provinces[a.province];
    if (!pr || pr.controller !== c.id || (pr.entrenchment || 0) >= 60) continue;
    if (!provinceBordersRealm(state, pr.id, targetId) && a.province !== c.capital) continue;
    const res = entrenchArmy(state, c.id, a.id);
    if (res.ok) {
      c.ai.lastEntrenchDay = state.dayCount;
      if (state.dayCount - (c.ai.lastEntrenchNoteDay ?? -999) > 240) { c.ai.lastEntrenchNoteDay = state.dayCount; aiNote(state, c, 'entrench', { province: pr.name, value: Math.round(res.entrenchment) }); }
      break;
    }
  }
}
function provinceBordersRealm(state, pid, targetId) {
  const geo = state.world.provinces.find(g => g.id === pid);
  if (!geo) return false;
  for (const ni of geo.neighbors || []) {
    const ng = state.world.provinces[ni];
    const q = ng ? state.provinces[ng.id] : null;
    if (q && (q.owner === targetId || q.controller === targetId)) return true;
  }
  return false;
}
function frontierOpposite(state, c, targetId) {
  let best = null, bestScore = -1;
  for (const pr of countryProvinces(state, c.id)) {
    if (pr.controller !== c.id) continue;
    if (!provinceBordersRealm(state, pr.id, targetId)) continue;
    const score = (pr.fortification || 0) * 4 + (pr.entrenchment || 0) * 0.08 + (pr.id === c.capital ? 10 : 0) + (pr.supplyCapacity || 0) * 0.2;
    if (score > bestScore) { bestScore = score; best = pr.id; }
  }
  return best;
}
function shareLandBorder(state, a, b) {
  for (const p of countryProvinces(state, a)) {
    const geo = state.world.provinces.find(g => g.id === p.id); if (!geo) continue;
    for (const ni of geo.neighbors) { const q = state.provinces[state.world.provinces[ni]?.id]; if (q && (q.owner === b || q.controller === b)) return true; }
  }
  return false;
}
function aiManageOccupationPolicy(state, c) {
  const desired = ['militaristic', 'expansionist', 'opportunistic'].includes(c.personality) ? 'harsh' : ['diplomatic', 'defensive', 'traditionalist', 'stability'].includes(c.personality) ? 'lenient' : 'measured';
  if ((c.occupationPolicy || 'measured') === desired) return;
  if (state.dayCount - (c.ai.lastOccPolicyDay || -999) < 300) return;
  const res = setOccupationPolicy(state, c.id, desired, true);
  if (res.ok) c.ai.lastOccPolicyDay = state.dayCount;
}

// AI naval invasion planner: pick a weakly defended enemy coast, gather a fleet with enough transports at a port,
// then let the shared invasion plan carry the army across the sea. Island wars cannot be won without it.
function aiNavalInvasion(state, c, enemyIds, atWar, ports) {
  if (c.civilWar || !atWar || !enemyIds.length) {
    if (!atWar && c.ai?.invasionPlan) cancelInvasionPlan(state, c.id);
    return;
  }
  if (c.ai.invasionPlan) return;
  if (!['naval', 'expansionist', 'opportunistic', 'ambitious', 'militaristic', 'balanced'].includes(c.personality)) return;
  if (state.dayCount - (c.ai.lastNavalPlanDay || -999) < 60) return;
  const fleets = state.fleets.filter(f => f.country === c.id && f.org > 18);
  if (!fleets.length) return;
  const armies = state.armies.filter(a => a.country === c.id && !a.battleId && !a.order && a.strength >= 2 && a.supply >= 40);
  if (!armies.length) return;
  const landReach = enemyIds.some(id => shareLandBorder(state, c.id, id));
  const sortedArmies = armies.slice().sort((a, b) => (landReach ? a.strength - b.strength : b.strength - a.strength));
  for (const army of sortedArmies.slice(0, 3)) {
    const srcGeo = state.world.provinces.find(g => g.id === army.province);
    if (!srcGeo || !(srcGeo.seaNeighbors || []).length) {
      if (ports.length) {
        const port = ports.slice().sort((a, b) => (b.buildings?.port || 0) - (a.buildings?.port || 0))[0];
        const path = findArmyPath(state, c.id, army, army.province, port.id);
        if (path) { orderArmyMove(state, c.id, army.id, port.id); c.ai.lastNavalPlanDay = state.dayCount; return; }
      }
      continue;
    }
    const targets = invasionTargetsFor(state, c.id, army.id).filter(t => enemyIds.includes(t.controller) || enemyIds.includes(t.owner) || areAtWar(state, c.id, t.controller) || areAtWar(state, c.id, t.owner));
    let best = null;
    for (const t of targets) {
      if (!t.fleetAvailable) continue;
      const score = t.value * 4 + (t.port ? 6 : 0) - t.defense * 3 - t.fort * 2 - (t.fleetReady ? 0 : 4) + (t.controller !== t.owner ? 2 : 0);
      if (!best || score > best.score) best = { t, score };
    }
    if (!best || best.score < -10) continue;
    const res = planNavalInvasion(state, c.id, army.id, best.t.targetId);
    c.ai.lastNavalPlanDay = state.dayCount;
    if (res.ok) { aiNote(state, c, 'naval_invasion', { province: state.provinces[best.t.targetId]?.name || best.t.name, army: army.name }); return; }
  }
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

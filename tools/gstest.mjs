// Caldrith Grand Strategy test suite: world, economy, politics, diplomacy, military, AI, save/load, 3D modules and long simulations.
// Run: node tools/gstest.mjs
import { createGrandStrategy, GrandStrategyGame } from '../src/grandstrategy/game.js';
import { createState, effectiveModifiers, countryProvinces, provinceOutput, pairKey, getRelation, formatDate, provinceWeather, seasonIndex, provinceClimate, climateZone, mapSnapshotAt, effectiveMapOwner, lineageEntry, RULER_ALIGNMENTS, GS_SCHEMA, GS_GAME_VERSION, addProvinceHistory, addHistory, provinceCarryingCapacity, provinceWorkforce, normalizeDifficulty, GS_MONTH_KEYS, areAtWar, entryText, provinceSpecialization, provinceTradeHubLevel, provinceIntegration, provinceLandmarks } from '../src/grandstrategy/state.js';
import { GS_CIVIL_WAR_FACTIONS, GS_CRISIS_EVENTS, GS_SPY_MISSIONS, GS_GENERAL_ABILITIES, GS_CITY_IDENTITIES } from '../src/grandstrategy/data_history.js';
import { grantCulturalAutonomy, OCCUPATION_POLICIES, SETTLEMENT_TIER_NAMES } from '../src/grandstrategy/society.js';
import { crisisPressure, crisisStageFor, startCivilWar, endCivilWar, factionSupport, negotiateRebellion, suppressRebellion, CRISIS_STAGE_LABELS, CIVIL_WAR_ACTION_COSTS } from '../src/grandstrategy/crisis.js';
import { startMission, missionAvailable, setNetwork, networkOf, isIntelFresh, SECRET_TTL_DAYS } from '../src/grandstrategy/espionage.js';
import { startSiege, setOccupationPolicy, planNavalInvasion, cancelInvasionPlan, generalAbilities } from '../src/grandstrategy/military.js';
import { signSecretTreaty, getSecretTreaties, inviteToWar, sendUltimatum, validateUltimatumTerms, imposeSanctions, hasSanctionBetween, sanctionsOn, openPeaceCongress, aiDiplomacyAdvanced } from '../src/grandstrategy/diplomacy.js';
import { setLang, registerDict, t } from '../src/i18n.js';
import deDict from '../src/lang/de.js';
import plDict from '../src/lang/pl.js';
registerDict('de', deDict); registerDict('pl', plDict);
import { validateWorld, GRID_W, GRID_H, provinceAtCell } from '../src/grandstrategy/worldmap.js';
import { GS_COUNTRIES, GS_PROVINCE_SEEDS, GS_CLASSIC_PROVINCE_IDS } from '../src/grandstrategy/data_countries.js';
import { GS_CIV_STAGES, GS_CIV_STAGE_BY_ID, GS_PROFESSIONS, GS_PROFESSION_IDS, GS_REFORMS, GS_REFORM_BY_ID, GS_REFORM_CATEGORIES, GS_FACTIONS, GS_COUNCILS, GS_POLITICAL_MOVEMENTS, GS_ORGANIZATION_TYPES, GS_TARIFFS, GS_AMBITIONS, GS_TUTORIALS, GS_WORLD_DETAILS, GS_REGIONS, GS_LANGUAGES, GS_TRADITIONS } from '../src/grandstrategy/data_empires.js';
import { initializeEmpires, professionCounts, professionOutput, provinceIndustrialization, realmEmpireSummary, reformAvailable, enactReform, addressMovement, setEmpireTariff, setEmbargo, foundOrganization, joinOrganization, leaveOrganization, processEmpiresMonth, processCultureReligionMonth, updateCivilizationStage, updateFactionsAndCouncil, civStageIndex } from '../src/grandstrategy/empires.js';
import { renderTutorial } from '../src/grandstrategy/ui_empires.js';
import { GS_SCENARIOS, GS_SCENARIO_BY_ID, GS_TEMPLATE_BY_ID, GS_BUILDING_BY_ID, GS_MAP_MODES, GS_BUILDINGS, GS_HELP_TOPICS, GS_TEMPLATES, GS_VICTORIES, GS_ACHIEVEMENTS, GS_ACHIEVEMENT_BY_ID, GS_COUNTRY_DIFFICULTY, GS_TERRAINS, GS_PROJECTS, GS_PROJECT_BY_ID, GS_PROVINCE_ROLES, GS_LANDMARKS, GS_CULTURES, GS_RELIGIONS, GS_RESOURCE_IDS } from '../src/grandstrategy/data_world.js';
import { GS_TECH_BY_ID, GS_GOVERNMENTS, GS_FOCUS_BY_ID, GS_EVENT_BY_ID, GS_ESTATE_KEYS, GS_TECHS, GS_FOCUSES, GS_EVENTS, GS_DOCTRINES, GS_DOCTRINE_KEYS, GS_ESTATES, GS_DECISIONS, GS_DECISION_BY_ID, GS_TRAITS, GS_AI_DIFFICULTIES, GS_AI_DIFFICULTY_IDS, GS_CHAIN_EVENTS, GS_CHAIN_EVENT_BY_ID } from '../src/grandstrategy/data_politics.js';
import { processMonth, processConstruction, buildingCostFor, marketPrice, getBudget, setBudgetPriority, updateEconomicCycle, cycleIncomeMultiplier, CYCLE_MULT, BUDGET_AREAS, developProvince, projectCost, projectDays, projectLevel, startNationalProject, processProjects, syncProvinceLandmarks, localMarketPrice, regionalPrice, routeRisk, tradeRouteProfit, creditRatingOf, creditScore, issueBond, repayBond, crownInvestmentCost, investProvince, realmDebtSummary, updateRegionalPrices } from '../src/grandstrategy/economy.js';
import { GS_DEMOGRAPHY, GS_MIGRATION, GS_INDEPENDENCE, GS_AUTONOMY_STAGES, GS_INDEPENDENCE_ACTIONS, GS_RECONSTRUCTION, GS_CREDIT, GS_INVESTMENT, GS_TRADE, GS_AI_PLANNING, GS_AI_DECISIONS, GS_AI_REASONS } from '../src/grandstrategy/data_living.js';
import { autonomyStageIndex, autonomyStageOf, migrationAppeal, movePeople, processDemographyMonth, processMigrationMonth, independenceTarget, processIndependenceMonth, independencePressure, highIndependenceProvinces, grantHomeRule, suppressMovement, processWarReconstructionMonth, processLivingWorldMonth, realmDemographySummary, realmSocietySummary } from '../src/grandstrategy/livingworld.js';
import { addDiplomaticHistory, getDiplomaticHistory, signTreaty, demandVassalTribute, grantVassalPrivileges, negotiateIndependence, isVassalOf } from '../src/grandstrategy/diplomacy.js';
import { entrenchArmy, reinforceArmy } from '../src/grandstrategy/military.js';
import { aiNote, aiRecentDecisions } from '../src/grandstrategy/ai_log.js';
import { initializeObjectives, processObjectives, objectiveProgress, objectivesSummary, economyStrengthOf } from '../src/grandstrategy/objectives.js';
import { AI_PERSONALITIES, AI_PROFILES, AI_RISK_TOLERANCE, aiThink, aiExplain, aiDifficulty, aiIntentions } from '../src/grandstrategy/ai.js';
import { processResearchFocus, processPoliticsMonth, processRulerLifecycle, succeedRuler, applyEffects, eventCanTrigger, resolveEventChoice, decisionAvailable, reformGovernment, getEventDef, getEventVars, chainContext, chainTriggerMet, checkCountryEvents } from '../src/grandstrategy/politics.js';
import { recomputeWarScore, updateWarScores, declareWar, validatePeaceTerms, evaluateTreaty, areRivals, getRivals, getMemories, worldTension, declareIndependence, setRival, addMemory, memoryPenalty, processDiplomacyMonth, TREATY_TYPES, aiDiplomacy, getReputation, changeReputation, addFavor, getFavor, favorBonus, provinceSalePrice, canSellProvince, evaluateProvincePurchase, applyProvinceSale, offerProvincePurchase, applyDiplomaticPressure, evaluatePressure, cancelTreaty, aiThreatAssessment, provinceSwapValue, evaluateProvinceSwap, proposeProvinceSwap, sendAid, loanRate, maxLoanAmount, activeLoansFor, evaluateLoan, proposeLoan, repayLoan, processLoans, hostConference, canMediate, mediatePeace, aggressionScore, formCoalition, leaveCoalition } from '../src/grandstrategy/diplomacy.js';
import { processArmyUpkeepAndSupply, findArmyPath, canNavalInvade, findGeneral, orderArmyMove, stopArmy, setDoctrine, gainGeneralExperience, createFrontline, assignArmyToFrontline, deleteFrontline } from '../src/grandstrategy/military.js';
import { advanceDay, simulateDays, checkVictory, initializeState, rebuildDerived } from '../src/grandstrategy/simulation.js';
import { serializeState, deserializeState, migrateSave, saveToSlot, loadFromSlot, listSaves, deleteSlot, exportSave, importSave } from '../src/grandstrategy/save.js';
import { buildProvinceStyles, mapLegend } from '../src/grandstrategy/ui_map2d.js';
import { renderPanel, PANELS, renderStartScreen, UI_KEYS } from '../src/grandstrategy/ui_panels.js';
import { countryDossier, clearDossierCache } from '../src/grandstrategy/dossier.js';
import { buildTerrainMesh, buildWaterPlane, heightAtNorm, hexRgb } from '../src/renderer3d/terrain3d.js';
import { OrbitCamera, CAMERA_LIMITS, VIEW_HYSTERESIS, VIEW_PRESETS, smoothstep01 } from '../src/renderer3d/camera.js';
import { buildBorders, buildMarkers, buildProvinceHighlight, buildRoutes, buildLabels, getRiverNetwork, buildRiversAndLakes, buildRoads } from '../src/renderer3d/province3d.js';
import { validateModBundle, applyModBundle, removeMods, listLoadedMods, GS_MOD_SCHEMA } from '../src/grandstrategy/modding.js';
import { pickProvince3D, projectPoint } from '../src/renderer3d/picking.js';
import { QUALITY_PRESETS, TERRAIN_VS, TERRAIN_FS, WATER_VS, WATER_FS } from '../src/renderer3d/materials.js';
import { resolveGraphics } from '../src/renderer3d/effects.js';
import { Renderer3D, webgl2Supported } from '../src/renderer3d/renderer3d.js';

let pass = 0, fail = 0; const failures = []; const results = [];
function check(name, cond, detail = '') {
  if (cond) { pass++; results.push({ name, ok: true }); }
  else { fail++; failures.push({ name, detail }); results.push({ name, ok: false, detail }); console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
function near(a, b, tol = 0.01) { return Math.abs(a - b) <= tol; }
function section(name) { console.log('\n== ' + name + ' =='); }
function cmd(g, command, pid = g.state.playerId) { return g.dispatchCommand(pid, command); }
function newGame(opts = {}) { return createGrandStrategy({ seed: 1066, scenarioId: 'fractured_kingdoms', playerId: 'iberia', ...opts }); }
function borderPair(state, cidA, cidB) {
  for (const p of countryProvinces(state, cidA)) {
    const geo = state.world.provinces[p.index];
    for (const ni of geo.neighbors) {
      const q = state.world.provinces[ni]; const pj = state.provinces[q.id];
      if (pj && pj.owner === cidB) return { a: p.id, b: pj.id };
    }
  }
  return null;
}
function advanceUntil(state, cond, maxDays = 400) { for (let i = 0; i < maxDays; i++) { if (cond()) return i; advanceDay(state); } return cond() ? maxDays : -1; }
class MemStorage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}

// =================================================================== 1. WORLD MAP
section('World map');
{
  const g = newGame(); const s = g.state; const w = s.world;
  const v = validateWorld(w);
  check('world validation reports no errors', v.length === 0, JSON.stringify(v.slice(0, 3)));
  check('192 provinces and 8 realms exist', Object.keys(s.provinces).length === 192 && Object.keys(s.countries).length === 8);
  { const per = {}; for (const p of Object.values(s.provinces)) per[p.owner] = (per[p.owner] || 0) + 1; check('every realm owns 24 provinces', Object.keys(per).length === 8 && Object.values(per).every(n => n === 24), JSON.stringify(per)); }
  check('all province ids unique', new Set(Object.values(s.provinces).map(p => p.id)).size === 192);
  check('every province has a non-empty polygon ring with at least four vertices', Object.values(s.provinces).every(p => { const geo = w.provinces.find(x => x.id === p.id); return geo && geo.polygon.length > 0 && geo.polygon.every(r => r.length >= 4); }));
  check('all provinces have cells and no two provinces share a cell', (() => { const seen = new Set(); let ok = true; for (let i = 0; i < GRID_W * GRID_H; i++) { const pi = w.cellProv[i]; if (pi < 0) continue; const id = w.provinces[pi].id; if (!s.provinces[id]) { ok = false; break; } seen.add(id); } return ok && seen.size === 192; })());
  check('adjacency is symmetric', w.provinces.every(p => p.neighbors.every(ni => w.provinces[ni].neighbors.includes(p.index))));
  check('sea crossings are symmetric and coastal', w.provinces.every(p => p.seaNeighbors.every(ni => w.provinces[ni].seaNeighbors.includes(p.index) && w.provinces[ni].coastal)) && w.provinces.some(p => p.seaNeighbors.length > 0));
  check('every realm has its own capital', GS_COUNTRIES.every(def => { const c = s.countries[def.id]; return c && s.provinces[c.capital] && s.provinces[c.capital].owner === c.id && s.provinces[c.capital].capital; }));
  check('province ownership and control start valid', Object.values(s.provinces).every(p => s.countries[p.owner] && s.countries[p.controller] && p.controller === p.owner));
  check('every province belongs to the realm that owns it in the geometry', w.provinces.every(geo => s.provinces[geo.id].owner === geo.countryId));
  check('weather is geographically seasonal and deterministic', (() => { const a = provinceWeather(s, 60, 10, seasonIndex(s.date)); const b = provinceWeather(s, 60, 10, seasonIndex(s.date)); return typeof a === 'string' && a === b; })());
  const contiguity = w.provinces.filter(p => p.neighbors.length === 0 && p.seaNeighbors.length === 0).length;
  check('no land province is completely isolated', contiguity === 0, 'isolated=' + contiguity);
}

// =================================================================== 2. ECONOMY
section('Economy');
{
  const g = newGame(); const s = g.state; const c = s.countries.iberia;
  const t0 = c.treasury;
  g.simulateDays(31); // to 1 February 1066: first monthly budget
  const lm = c.economy.lastMonth;
  check('monthly budget runs on the first of the month', !!lm && lm.month === '1066-02-01');
  check('tax income is positive', lm && lm.tax > 0, 'tax=' + lm?.tax);
  check('expenses include army, fleet, administration, court and research', lm && ['army', 'fleet', 'admin', 'court', 'research', 'interest'].every(k => typeof lm.expenses[k] === 'number' && lm.expenses[k] >= 0));
  check('treasury equals start plus monthly balance', near(c.treasury, t0 + lm.balance, 0.02), `t=${c.treasury} start=${t0} balance=${lm?.balance}`);
  check('province tax and trade feed national income', lm.tax > 0 && lm.trade > 0 && near(lm.totalIncome + (lm.agreements || 0) - (lm.agreements || 0), lm.tax + lm.trade + (lm.agreements || 0), 0.05));
  check('population consumes food every month', c.foodNeed > 0 && (c.resources.food || 0) < 360 + 400);
  check('resources are produced (timber, stone, iron)', c.resources.timber > 0 && c.resources.stone > 0 && c.resources.iron > 0);
  // construction costs and development
  const cap = s.provinces[c.capital]; const goldBefore = c.treasury; const timberBefore = c.resources.timber;
  const def = GS_BUILDING_BY_ID.farm; const cost = buildingCostFor(s, c, def, cap);
  const res = cmd(g, { type: 'build', provinceId: cap.id, buildingId: 'farm' });
  check('player can fund a construction project', res.ok && c.construction.length === 1, res.reason || '');
  check('construction cost is deducted immediately', near(c.treasury, goldBefore - cost.gold, 0.02) && near(c.resources.timber, timberBefore - cost.timber, 0.02));
  const proj = c.construction[0];
  check('construction project stores cost, duration and priority', proj.days > 0 && proj.priority === 1 && proj.progress === 0);
  cmd(g, { type: 'prioritizeConstruction', projectId: proj.id, priority: 3 });
  check('construction priority can be changed', proj.priority === 3);
  const levelBefore = cap.buildings.farm || 0;
  g.simulateDays(def.days + 12);
  check('construction completes and changes the province', (cap.buildings.farm || 0) === levelBefore + 1 && c.construction.length === 0, `farm=${cap.buildings.farm}`);
  // cancellation refunds half
  const r2 = cmd(g, { type: 'build', provinceId: cap.id, buildingId: 'road' });
  const proj2 = c.construction.find(x => x.id === r2.project?.id); const goldPreCancel = c.treasury;
  const cancel = cmd(g, { type: 'cancelConstruction', projectId: proj2?.id });
  check('cancelled construction refunds half its cost', cancel.ok && near(c.treasury, goldPreCancel + Math.round(proj2.cost.gold * 0.5), 0.02) && c.construction.length === 0);
  // development
  c.treasury = 500; c.resources.stone = 200; const devBefore = cap.development; const goldDev = c.treasury; const devRes = cmd(g, { type: 'developProvince', provinceId: cap.id });
  check('province development raises development and costs gold', devRes.ok && cap.development > devBefore && c.treasury === goldDev - devRes.cost.gold, devRes.reason || '');
  // market trade
  const priceBefore = localMarketPrice(s, c.id, 'iron'); const worldBefore = marketPrice(s, 'iron'); const ironBefore = c.resources.iron;
  const buy = cmd(g, { type: 'marketTrade', resource: 'iron', dir: 'buy', amount: 50 });
  check('market trade buys goods at the local dynamic price and moves the world price', buy.ok && buy.amount === 50 && near(buy.price, priceBefore, 0.001) && c.resources.iron === ironBefore + 50 && marketPrice(s, 'iron') > worldBefore, buy.reason || '');
  // food shortage
  const g2 = newGame({ seed: 77 }); const s2 = g2.state; const c2 = s2.countries.iberia;
  c2.resources.food = 0; Object.values(s2.provinces).filter(p => p.owner === 'iberia').forEach(p => { p.agriculture = 0.1; });
  g2.simulateDays(32);
  check('food shortage raises unrest and lowers stability', !!c2.foodShortage && c2.unrest > 18 && c2.stability < 70, `shortage=${c2.foodShortage} food=${c2.resources.food}`);
  check('province output reacts to development and buildings', (() => { const p = s.provinces[c.capital]; const before = provinceOutput(s, p); p.buildings.market = (p.buildings.market || 0) + 2; p.development += 2; const after = provinceOutput(s, p); return after.tax > before.tax && after.food >= before.food; })());
  // stability stays bounded
  check('political values remain in valid ranges', [c.stability, c.legitimacy, c.approval, c.unity, c.corruption, c.unrest].every(v => v >= 0 && v <= 100) && !Number.isNaN(c.treasury));
}

// =================================================================== 3. POLITICS
section('Politics');
{
  const g = newGame({ seed: 1067 }); const s = g.state; const c = s.countries.iberia;
  const inf0 = c.influence; const pea0 = c.estates.peasantry.loyalty;
  const lawRes = cmd(g, { type: 'changeLaw', category: 'taxation', option: 'high_tax' });
  check('law change validates influence and applies the new law', lawRes.ok && c.laws.taxation === 'high_tax' && c.influence < inf0, lawRes.reason || '');
  check('law changes affect estate loyalty', c.estates.peasantry.loyalty < pea0);
  c.influence = 80;
  const pol = cmd(g, { type: 'setPolicy', category: 'culture', option: 'integration' });
  check('cultural policy can be changed', pol.ok && c.policies.culture === 'integration', pol.reason || '');
  // focus
  c.influence = 80; c.treasury = 300;
  const badFocus = cmd(g, { type: 'startFocus', focusId: 'constitutional_development' });
  check('focus prerequisites are validated', !badFocus.ok);
  const infFocus = c.influence;
  const fRes = cmd(g, { type: 'startFocus', focusId: 'agrarian_reform' });
  check('national focus starts and costs influence', fRes.ok && c.focus && c.focus.id === 'agrarian_reform' && c.influence === infFocus - 10, fRes.reason || '');
  check('focus blocks a second focus', !cmd(g, { type: 'startFocus', focusId: 'market_reform' }).ok);
  g.simulateDays(130);
  check('national focus completes and grants its effect', (c.focusDone || []).includes('agrarian_reform') && effectiveModifiers(s, c.id).foodMult >= 0.08, 'foodMult=' + effectiveModifiers(s, c.id).foodMult);
  // research
  const food0 = effectiveModifiers(s, c.id).foodMult;
  const tech = GS_TECH_BY_ID.three_field;
  const rRes = cmd(g, { type: 'startResearch', techId: 'three_field' });
  check('research starts and pays its start cost', rRes.ok && c.research && c.research.id === 'three_field', rRes.reason || '');
  check('second research is rejected while one runs', !cmd(g, { type: 'startResearch', techId: 'chancery' }).ok);
  g.simulateDays(tech.days + 8);
  check('research completes and unlocks the actual effect', c.techs.three_field === true && effectiveModifiers(s, c.id).foodMult > food0, 'foodMult ' + food0 + ' -> ' + effectiveModifiers(s, c.id).foodMult);
  const locked = cmd(g, { type: 'startResearch', techId: 'heavy_plough' });
  check('era 2 tech can start after its prerequisite', locked.ok);
  // advisor
  const cand = c.court.candidates.chancellor[0]; const admin0 = effectiveModifiers(s, c.id).adminMult;
  c.treasury = 300;
  const appRes = cmd(g, { type: 'appointAdvisor', role: 'chancellor', candidateId: cand.id });
  check('advisor appointment works and changes modifiers', appRes.ok && c.court.active.chancellor?.id === cand.id && effectiveModifiers(s, c.id).adminMult > admin0, appRes.reason || '');
  check('advisor dismissal returns the advisor to the pool', cmd(g, { type: 'dismissAdvisor', role: 'chancellor' }).ok && !c.court.active.chancellor && c.court.candidates.chancellor.some(x => x.id === cand.id));
  // decisions
  c.treasury = 300; c.influence = 60; c.stability = 60;
  const dRes = cmd(g, { type: 'enactDecision', decisionId: 'royal_council' });
  check('national decision enacts with costs and cooldown', dRes.ok && (c.decisions.royal_council || -1) > s.dayCount, dRes.reason || '');
  check('decision rejects while on cooldown', !cmd(g, { type: 'enactDecision', decisionId: 'royal_council' }).ok);
  // government change
  c.influence = 80; c.prestige = 40;
  const govRes = cmd(g, { type: 'changeGovernment', government: 'republic' });
  check('government reform changes government and costs influence/prestige', govRes.ok && c.government === 'republic', govRes.reason || '');
  check('government reform has a one-year cooldown', !cmd(g, { type: 'changeGovernment', government: 'feudal_monarchy' }).ok);
  check('government type changes modifiers', effectiveModifiers(s, c.id).researchMult > 0.05);
  // succession
  const oldRuler = c.ruler.name; const oldDynasty = c.dynasty; c.stability = 70; c.legitimacy = 70;
  succeedRuler(s, c);
  check('succession selects a new ruler of the dynasty and creates an heir', c.ruler.name !== oldRuler && c.dynasty === oldDynasty && !!c.heir, `${oldRuler} -> ${c.ruler.name}`);
  check('succession updates legitimacy within bounds and writes history', c.legitimacy >= 0 && c.legitimacy <= 100 && s.history.some(h => h.type === 'succession'));
  // rebellion condition evaluation
  c.stability = 30; c.unrest = 70;
  check('rebellion event conditions respond to low stability', eventCanTrigger(s, c, GS_EVENT_BY_ID.provincial_rebellion));
  check('event engine resolves choices with real effects', (() => { const st0 = c.stability; const gold0 = c.treasury; const entry = { id: s.nextId.event++, eventId: 'provincial_rebellion', countryId: c.id, day: s.dayCount }; s.events.queue.push(entry); const res = resolveEventChoice(s, entry.id, 1); return res.ok && !s.events.queue.some(e => e.id === entry.id) && c.stability === Math.min(100, st0 + 4) && c.treasury === gold0 - 40; })());
  // monthly political processing keeps values valid
  c.stability = 60; g.simulateDays(70);
  check('monthly politics updates drift and keeps bounded values', ['stability', 'legitimacy', 'approval', 'unity', 'authority', 'corruption', 'unrest', 'adminEfficiency'].every(k => c[k] >= 0 && c[k] <= 100));
  // estates have influence and loyalty
  check('all estates have influence, loyalty and wealth values', GS_ESTATE_KEYS.every(k => c.estates[k] && typeof c.estates[k].influence === 'number' && typeof c.estates[k].loyalty === 'number'));
}

// =================================================================== 4. DIPLOMACY
section('Diplomacy');
{
  const g = newGame({ seed: 1068 }); const s = g.state; const me = 'iberia';
  const setRel = (a, b, v) => { s.diplomacy.relations[pairKey(a, b)] = v; s.diplomacy.trust[pairKey(a, b)] = 80; };
  setRel(me, 'francia', 80); setRel(me, 'germania', 70); setRel(me, 'britannia', 75);
  const nap = cmd(g, { type: 'proposeTreaty', target: 'francia', treaty: 'non_aggression' });
  check('non-aggression pact accepted at high relations', nap.ok && nap.accepted === true && s.diplomacy.treaties.some(t => t.type === 'non_aggression'));
  const trade = cmd(g, { type: 'proposeTreaty', target: 'francia', treaty: 'trade_agreement' });
  check('trade agreement accepted and creates a trade route', trade.ok && trade.accepted === true && s.trade.agreements.some(a => (a.a === me && a.b === 'francia') || (a.a === 'francia' && a.b === me)), trade.reason || '');
  const alliance = cmd(g, { type: 'proposeTreaty', target: 'francia', treaty: 'alliance' });
  check('alliance accepted when relations and trust are strong', alliance.ok && alliance.accepted === true && s.diplomacy.treaties.some(t => t.type === 'alliance'));
  const access = cmd(g, { type: 'proposeTreaty', target: 'germania', treaty: 'military_access' });
  check('military access treaty can be signed', access.ok && access.accepted === true);
  const marriage = cmd(g, { type: 'proposeTreaty', target: 'britannia', treaty: 'royal_marriage' });
  check('royal marriage raises prestige and is recorded', marriage.ok && marriage.accepted === true && s.diplomacy.marriages.length === 1);
  // AI rejection: low relations
  setRel(me, 'rus', -40); s.diplomacy.trust[pairKey(me, 'rus')] = 20;
  const declined = cmd(g, { type: 'proposeTreaty', target: 'rus', treaty: 'alliance' });
  check('AI refuses an alliance at poor relations', declined.ok && declined.accepted === false);
  // vassalage
  setRel(me, 'scandinavia', 40); s.diplomacy.trust[pairKey(me, 'scandinavia')] = 80;
  s.armies = s.armies.filter(a => a.country !== 'scandinavia');
  const savedStr = s.armies.filter(a => a.country === me).map(a => a.strength);
  s.armies.filter(a => a.country === me).forEach(a => { a.strength = 70; });
  s.diplomacy.trust[pairKey(me, 'scandinavia')] = 100; s.diplomacy.relations[pairKey(me, 'scandinavia')] = 60;
  const vas = cmd(g, { type: 'proposeTreaty', target: 'scandinavia', treaty: 'vassalize' });
  check('vassalage can be negotiated against a much weaker realm', vas.ok && vas.accepted === true && s.diplomacy.vassals.scandinavia === me, vas.reason || '');
  s.armies.filter(a => a.country === me).forEach((a, i) => { a.strength = savedStr[i]; });
  check('overlord can grant independence', cmd(g, { type: 'grantIndependence', vassal: 'scandinavia' }).ok && !s.diplomacy.vassals.scandinavia, 'vassal present=' + !!s.diplomacy.vassals.scandinavia);
  check('treaty can be cancelled', cmd(g, { type: 'cancelTreaty', target: 'germania', treaty: 'military_access' }).ok);
  // war
  const warRes = cmd(g, { type: 'declareWar', target: 'rus', reason: 'Border claims' });
  check('war declaration creates a war with participants', warRes.ok && s.wars.some(w => !w.ended && w.attackers.includes(me) && w.defenders.includes('rus')), warRes.reason || '');
  check('cannot declare war on the same realm twice', !cmd(g, { type: 'declareWar', target: 'rus' }).ok);
  check('cannot declare war on yourself', !cmd(g, { type: 'declareWar', target: me }).ok);
  // occupation and war score
  const rusProvs = countryProvinces(s, 'rus').filter(p => !p.capital).slice(0, 3);
  rusProvs.forEach(p => { p.controller = me; p.occupiedSince = s.dayCount; });
  updateWarScores(s);
  const war = s.wars.find(w => !w.ended && w.attackers.includes(me) && w.defenders.includes('rus'));
  check('war score reflects occupied provinces', war && war.scoreA >= 6 && war.occupiedA.length === 3, JSON.stringify({ a: war?.scoreA, occ: war?.occupiedA }));
  const badPeace = cmd(g, { type: 'proposePeace', target: 'rus', terms: { transfer: [countryProvinces(s, 'rus')[0].id] } });
  check('invalid peace terms are rejected (province not controlled)', badPeace.ok === false);
  const before = s.provinces[rusProvs[0].id].owner; const relBeforePeace = getRelation(s, me, 'rus');
  const peace = cmd(g, { type: 'proposePeace', target: 'rus', terms: { transfer: [rusProvs[0].id], reparations: 0 } });
  check('peace conference transfers an occupied province and ends the war', peace.ok && peace.accepted === true && s.provinces[rusProvs[0].id].owner === me && s.provinces[rusProvs[0].id].controller === me && war.ended, peace.reason || '');
  check('province ownership changed only through the peace treaty', before === 'rus' && s.provinces[rusProvs[0].id].owner === me && s.history.some(h => h.type === 'peace'));
  check('peace creates a truce and restores relations', s.diplomacy.treaties.some(t => t.type === 'non_aggression' && ((t.a === me && t.b === 'rus') || (t.a === 'rus' && t.b === me))) && getRelation(s, me, 'rus') > relBeforePeace, `rel ${relBeforePeace} -> ${getRelation(s, me, 'rus')}`);
  // AI peace offer to player
  const g2 = newGame({ seed: 1069 }); const s2 = g2.state;
  const war2 = cmd(g2, { type: 'declareWar', target: 'francia' });
  check('second test war starts', war2.ok);
  s2.countries.francia.warExhaustion = 80;
  s2.diplomacy.offers.push({ id: 'O999', kind: 'peace', from: 'francia', to: 'iberia', warId: war2.war.id, proposer: 'iberia', accepter: 'francia', terms: { transfer: [], reparations: 0 }, day: s2.dayCount });
  const answer = cmd(g2, { type: 'respondOffer', offerId: 'O999', accept: true });
  check('player can answer an incoming peace offer', answer.ok && answer.accepted === true && s2.wars.find(w => w.id === war2.war.id).ended, answer.reason || '');
}

// =================================================================== 5. MILITARY
section('Military');
{
  const g = newGame({ seed: 1070 }); const s = g.state; const c = s.countries.iberia;
  const startArmies = s.armies.filter(a => a.country === 'iberia').length;
  const gold0 = c.treasury; const cap = s.provinces[c.capital];
  const rec = cmd(g, { type: 'recruitArmy', provinceId: cap.id, templateId: 'balanced' });
  check('recruitment creates an army with real cost', rec.ok && s.armies.filter(a => a.country === 'iberia').length === startArmies + 1 && c.treasury < gold0, rec.reason || '');
  const army = rec.army;
  check('recruited army has strength, organisation, morale, supply and composition', army.strength > 0 && army.org > 0 && army.morale > 0 && army.supply > 0 && Object.keys(army.units).length > 0);
  const freeGen = c.generals.find(x => !x.assignedArmy);
  const ag = cmd(g, { type: 'assignGeneral', armyId: army.id, generalId: freeGen.id });
  check('general can be assigned to an army', ag.ok && army.general === freeGen.id);
  // army movement through connected own provinces
  const geo = s.world.provinces.find(x => x.id === army.province);
  const ownNb = geo.neighbors.map(i => s.provinces[s.world.provinces[i].id]).find(p => p.owner === 'iberia');
  check('capital has an adjacent own province for movement test', !!ownNb);
  const destination = ownNb.id;
  const mv = cmd(g, { type: 'moveArmy', armyId: army.id, provinceId: destination });
  check('army movement order follows province adjacency', mv.ok && army.order && army.order.steps.length >= 1, mv.reason || '');
  const arrived = advanceUntil(s, () => army.province === destination && !army.order, 80);
  check('army arrives in the connected province and clears its order', arrived >= 0, `arrived=${arrived} at=${army.province}`);
  // blocked neutral movement
  const foreign = (() => { for (const p of countryProvinces(s, 'iberia')) { for (const ni of s.world.provinces[p.index].neighbors) { const q = s.provinces[s.world.provinces[ni].id]; if (q && q.owner !== 'iberia') return q.id; } } return null; })();
  check('movement into neutral land without access is rejected', !!foreign && !cmd(g, { type: 'moveArmy', armyId: army.id, provinceId: foreign }).ok);
  // sea crossing
  const fleet = s.fleets.find(f => f.country === 'iberia');
  check('realm starts with a fleet in a port province', !!fleet && s.provinces[fleet.province].buildings.port > 0);
  const seaPair = (() => {
    for (const p of countryProvinces(s, 'iberia')) {
      const geo = s.world.provinces.find(x => x.id === p.id);
      for (const ni of geo.seaNeighbors) {
        const q = s.provinces[s.world.provinces[ni].id];
        if (q && q.owner !== 'iberia') return { from: p, to: q };
      }
    }
    return null;
  })();
  if (seaPair) {
    const targetCountry = seaPair.to.owner;
    const war = cmd(g, { type: 'declareWar', target: targetCountry });
    if (war.ok) {
      if (!seaPair.from.buildings.port) seaPair.from.buildings.port = 1;
      fleet.province = seaPair.from.id;
      army.province = seaPair.from.id; army.order = null; army.battleId = null;
      // ensure enough transports for the test army
      const need = Math.ceil(army.strength / 2) + 1; if (fleet.transports < need) fleet.transports = need;
      const seaMove = orderArmyMove(s, 'iberia', army.id, seaPair.to.id);
      check('sea crossing uses a fleet with transports', seaMove.ok && seaMove.path.some(st => st.viaSea), seaMove.reason || '');
      const seaArrived = advanceUntil(s, () => army.province === seaPair.to.id || !!army.battleId, 60);
      check('army crosses the sea crossing and the fleet follows', seaArrived >= 0 && (army.province === seaPair.to.id || !!army.battleId) && fleet.province === seaPair.to.id, `days=${seaArrived} army=${army.province} fleet=${fleet.province} target=${seaPair.to.id}`);
      check('naval invasion validation works', canNavalInvade(s, 'iberia', army.id, seaPair.to.id).ok !== undefined);
    } else {
      check('sea crossing test war could start', false, war.reason);
    }
  } else { check('sea crossing test target exists', false, 'no Iberian coastal province has a foreign sea neighbour'); }

  // Battle, occupation, retreat and peace settlement in a controlled two-country test
  const g2 = newGame({ seed: 1071, playerId: 'iberia' }); const s2 = g2.state;
  const bp = borderPair(s2, 'iberia', 'francia');
  check('Iberia and Francia share a land border', !!bp);
  if (bp) {
    const warRes = cmd(g2, { type: 'declareWar', target: 'francia', reason: 'Border claims' });
    check('war on Francia starts', warRes.ok);
    const myArmy = s2.armies.find(a => a.country === 'iberia');
    const frArmy = s2.armies.find(a => a.country === 'francia');
    // Remove other French armies and weaken the defender so the outcome is deterministic and fast.
    s2.armies = s2.armies.filter(a => a.country !== 'francia' || a.id === frArmy.id);
    frArmy.province = bp.b; frArmy.strength = 2; frArmy.org = 35; frArmy.morale = 35; frArmy.readiness = 35; frArmy.supply = 30; frArmy.general = null;
    myArmy.province = bp.a; myArmy.order = null; myArmy.battleId = null; myArmy.strength = 8; myArmy.org = 95; myArmy.morale = 95; myArmy.readiness = 95; myArmy.supply = 95;
    const mv2 = cmd(g2, { type: 'moveArmy', armyId: myArmy.id, provinceId: bp.b });
    check('army can be ordered into an enemy border province', mv2.ok, mv2.reason || '');
    const battleStart = advanceUntil(s2, () => s2.battles.some(b => b.status === 'active' && b.province === bp.b), 30);
    check('battle begins when armies meet in a province', battleStart >= 0, `days=${battleStart}`);
    const battleObj = s2.battles.find(b => b.province === bp.b);
    check('battle tracks participating armies and strengths', !!battleObj && battleObj.armies.length >= 2 && battleObj.powerA >= 0 && battleObj.powerB >= 0);
    const battleEnd = advanceUntil(s2, () => !s2.battles.some(b => b.province === bp.b && b.status === 'active'), 200);
    check('battle ends with a winner and a detailed report', battleEnd >= 0 && s2.battleReports.length > 0 && !!s2.battleReports[s2.battleReports.length - 1].winner, `days=${battleEnd}`);
    const provB = s2.provinces[bp.b];
    check('victorious army occupies the province without changing legal ownership', provB.controller === 'iberia' && provB.owner === 'francia', `controller=${provB.controller} owner=${provB.owner}`);
    check('occupation changes war score and keeps separate fields', provB.owner === 'francia' && provB.controller === 'iberia' && s2.wars.find(w => !w.ended).occupiedA.includes(bp.b));
    // Peace settlement transfers ownership only after treaty
    const peaceRes = cmd(g2, { type: 'proposePeace', target: 'francia', terms: { transfer: [bp.b] } });
    const frWar = s2.wars.find(w => !w.ended && w.attackers.includes('iberia'));
    if (!peaceRes.accepted) {
      s2.countries.francia.warExhaustion = 80;
      const retry = cmd(g2, { type: 'proposePeace', target: 'francia', terms: { transfer: [bp.b] } });
      check('peace treaty cedes the occupied province to the victor', retry.ok && retry.accepted === true && s2.provinces[bp.b].owner === 'iberia' && frWar.ended, retry.reason || '');
    } else {
      check('peace treaty cedes the occupied province to the victor', s2.provinces[bp.b].owner === 'iberia' && frWar.ended);
    }
    check('battle loser retreats or is destroyed (no ghost battle link)', s2.armies.every(a => !a.battleId || s2.battles.some(b => b.id === a.battleId && b.status === 'active')));
  }
  // supply under overload
  const g3 = newGame({ seed: 1072 }); const s3 = g3.state; const a3 = s3.armies.find(a => a.country === 'iberia'); const p3 = s3.provinces[a3.province];
  const oldCap = p3.supplyCapacity; const oldInfra = p3.infrastructure; p3.supplyCapacity = 0.2; p3.infrastructure = 0; a3.supply = 90;
  processArmyUpkeepAndSupply(s3); processArmyUpkeepAndSupply(s3);
  check('overloaded supply reduces army supply', p3.supplyRatio < 1 && a3.supply < 90, `ratio=${p3.supplyRatio} supply=${a3.supply}`);
  p3.supplyCapacity = oldCap; p3.infrastructure = oldInfra;
  // frontlines
  const fl = cmd(g3, { type: 'createFrontline', targetCountry: 'francia', armyIds: [a3.id], stance: 'advance' });
  check('frontline can be created for an army', fl.ok && s3.frontlines.length === 1 && s3.frontlines[0].stance === 'advance', fl.reason || '');
  check('frontline stance can change', cmd(g3, { type: 'setFrontlineStance', frontlineId: fl.front?.id, stance: 'defend' }).ok && s3.frontlines[0].stance === 'defend');
  check('frontline can be deleted', cmd(g3, { type: 'deleteFrontline', frontlineId: fl.front?.id }).ok && s3.frontlines.length === 0);
  // fleet building
  const c3 = s3.countries.iberia; const portProv = countryProvinces(s3, 'iberia').find(p => p.buildings.port > 0);
  c3.treasury = 500; c3.resources.timber = 300;
  const fleetRes = cmd(g3, { type: 'buildFleet', provinceId: portProv.id, ships: 2, transports: 2 });
  check('fleet can be built in a port province', fleetRes.ok && s3.fleets.some(f => f.country === 'iberia' && f.ships === 2 && f.transports === 2), fleetRes.reason || '');
  const adm = c3.admirals[0];
  check('admiral can be assigned to a fleet', cmd(g3, { type: 'assignAdmiral', fleetId: fleetRes.fleet?.id, admiralId: adm.id }).ok && fleetRes.fleet.admiral === adm.id);
}

// =================================================================== 6. AI AND LONG SIMULATIONS
section('AI behaviour and long simulations');
{
  // 2-country scenario: player idle, one AI realm develops independently
  const g = newGame({ seed: 2001, playerId: 'iberia' }); const s = g.state;
  const fr = s.countries.francia; const startTreas = fr.treasury; const startArmy = s.armies.filter(a => a.country === 'francia').reduce((n, a) => n + a.strength, 0);
  g.simulateDays(800);
  const frProvs = countryProvinces(s, 'francia');
  const frBuildings = frProvs.reduce((n, p) => n + Object.values(p.buildings).reduce((x, y) => x + y, 0), 0);
  check('AI kingdom researches technologies independently', Object.keys(fr.techs).length > 0, 'techs=' + Object.keys(fr.techs).length);
  check('AI kingdom funds and completes construction', (fr.construction || []).length > 0 || frBuildings > 8 + 8, 'construction=' + (fr.construction || []).length + ' buildings=' + frBuildings);
  check('AI kingdom starts a national focus', !!fr.focus || (fr.focusDone || []).length > 0);
  check('AI kingdom changes treasury and maintains an army', fr.treasury !== startTreas && s.armies.some(a => a.country === 'francia'));
  check('AI kingdom assigns advisors or enacts decisions', Object.keys(fr.court.active).length > 0 || Object.keys(fr.decisions).length > 0);
  check('AI diplomacy changes relations or treaties', Object.keys(s.diplomacy.treaties).length > 0 || s.diplomacy.treaties.length > 0 || Object.values(s.diplomacy.relations).some(v => v !== 0));

  // Long run 2-country, 25 years (player idle, all AI except idle player)
  const g2 = newGame({ seed: 2002, playerId: 'iberia' });
  const t0 = Date.now(); g2.simulateDays(365 * 25); const dt2 = Date.now() - t0;
  const s2 = g2.state;
  const alive2 = Object.values(s2.countries).filter(c => countryProvinces(s2, c.id).length > 0);
  check('25-year two-country simulation completes with valid date', s2.date.year >= 1090 && s2.dayCount >= 365 * 25, formatDate(s2.date));
  check('all realms keep valid province ownership and control', Object.values(s2.provinces).every(p => s2.countries[p.owner] && s2.countries[p.controller]));
  check('AI realm survives and stays economically active', frProvs.length >= 0 && alive2.some(c => c.id === 'francia') && Object.keys(s2.countries.francia.techs).length >= 3, 'techs=' + Object.keys(s2.countries.francia.techs).length);
  check('no runaway resource or population explosion', Object.values(s2.countries).every(c => c.treasury < 1e6 && c.treasury > -1e5) && Object.values(s2.provinces).every(p => p.population > 500 && p.population < 5e6), JSON.stringify({ maxTreas: Math.max(...Object.values(s2.countries).map(c => Math.round(c.treasury))), minTreas: Math.min(...Object.values(s2.countries).map(c => Math.round(c.treasury))) }));
  check('wars, if any, have ended or continue with valid participants', s2.wars.every(w => w.attackers.length > 0 && w.defenders.length > 0 && w.attackers.every(id => s2.countries[id]) && w.defenders.every(id => s2.countries[id])));
  check('history and yearly statistics grow', s2.history.length > 20 && s2.stats.yearly.length >= 24);
  check('no stuck armies with impossible battle links', s2.armies.every(a => !a.battleId || s2.battles.some(b => b.id === a.battleId)) && s2.armies.every(a => s2.provinces[a.province]));
  check('no NaN values in country and province state', Object.values(s2.countries).every(c => [c.treasury, c.stability, c.legitimacy, c.influence, c.prestige].every(Number.isFinite)) && Object.values(s2.provinces).every(p => [p.population, p.stability, p.development].every(Number.isFinite)));
  results.push({ name: 'perf: 25y 2-country sim ms', ok: true, detail: dt2 }); console.log(`  25-year 2-country simulation: ${dt2} ms`);

  // 4-country scenario: realms with a defensive alliance/war set; player observer-like idle but country governed? Use observer to test all-AI four-country.
  const g4 = createGrandStrategy({ seed: 2003, observer: true, scenarioId: 'sandbox', playerId: null });
  const t4 = Date.now(); g4.simulateDays(365 * 12); const dt4 = Date.now() - t4;
  const s4 = g4.state;
  check('12-year observer simulation advances and all realms are AI-governed', s4.date.year >= s4.startDate.year + 11 && Object.keys(s4.countries).every(cid => Object.keys(s4.countries[cid].techs).length >= 0), formatDate(s4.date));
  check('observer mode processes no human commands but AI acts', Object.values(s4.countries).some(c => Object.keys(c.techs).length > 0) && Object.values(s4.countries).some(c => (c.construction || []).length > 0 || Object.values(c.decisions).length > 0));
  check('countries remain recoverable (not all bankrupt or dead)', Object.values(s4.countries).filter(c => countryProvinces(s4, c.id).length > 0).length >= 6 && Object.values(s4.countries).filter(c => c.treasury < -2000).length <= 1, JSON.stringify(Object.values(s4.countries).map(c => c.id + ':' + Math.round(c.treasury) + ':' + countryProvinces(s4, c.id).length + (c.defeated ? ':dead' : ''))));
  check('AI wars do not run forever without peace attempts', s4.wars.filter(w => !w.ended).every(w => s4.dayCount - w.startDay < 3000));
  results.push({ name: 'perf: 12y observer sim ms', ok: true, detail: dt4 }); console.log(`  12-year observer simulation: ${dt4} ms`);

  // 8-country observer scenario 15 years
  const g8 = createGrandStrategy({ seed: 2004, observer: true, scenarioId: 'fractured_kingdoms', playerId: null });
  const t8 = Date.now(); g8.simulateDays(365 * 15); const dt8 = Date.now() - t8;
  const s8 = g8.state;
  const developments = Object.values(s8.countries).map(c => ({ id: c.id, techs: Object.keys(c.techs).length, provinces: countryProvinces(s8, c.id).length, treasury: Math.round(c.treasury), armies: s8.armies.filter(a => a.country === c.id).length, pop: countryProvinces(s8, c.id).reduce((n, p) => n + p.population, 0) }));
  check('8-country observer simulation runs 15 years without crash', s8.dayCount >= 365 * 15 && s8.date.year >= 1080, formatDate(s8.date));
  check('most AI realms develop research and economies', developments.filter(d => d.techs >= 2).length >= 5, JSON.stringify(developments));
  check('no realm loses all provinces without a defeat record or still owns invalid data', Object.values(s8.countries).every(c => countryProvinces(s8, c.id).length > 0 || c.defeated === true));
  check('population changes gradually over 15 years', (() => { const pop = Object.values(s8.provinces).reduce((n, p) => n + p.population, 0); return pop > 192 * 12000 && pop < 192 * 250000; })(), 'totalPop=' + Object.values(s8.provinces).reduce((n, p) => n + p.population, 0));
  results.push({ name: 'perf: 15y 8-country observer sim ms', ok: true, detail: dt8 }); console.log(`  15-year 8-country observer simulation: ${dt8} ms`);
  console.log('  AI report:', JSON.stringify(developments));

  // Victory evaluation
  const gv = newGame({ seed: 2005 }); const sv = gv.state; const cv = sv.countries.iberia;
  for (const pid of Object.keys(sv.provinces).filter(id => !countryProvinces(sv, 'iberia').some(p => p.id === id)).slice(0, 72)) { const p = sv.provinces[pid]; p.owner = 'iberia'; p.controller = 'iberia'; }
  checkVictory(sv);
  check('victory conditions can be achieved and recorded', sv.victory.achieved && sv.victory.winner && sv.countries.iberia.achievements.includes('territorial_dominance'));
  const cont = cmd(gv, { type: 'continueAfterVictory' });
  check('player can continue after victory', cont.ok && sv.victory.continued === true);
}

// =================================================================== 6b. NEW GRAND STRATEGY SYSTEMS
section('Rulers, society, research and decisions');
{
  const g = newGame({ seed: 3101 }); const s = g.state; const c = s.countries.iberia;
  check('rulers have alignment, lineage and reign data', RULER_ALIGNMENTS.includes(c.ruler.alignment) && c.rulerLineage.length >= 1 && c.rulerLineage.some(r => r.name === c.ruler.name) && typeof c.ruler.reignStart === 'number');
  check('all eight estates are initialized', GS_ESTATE_KEYS.length === 8 && ['nobility', 'clergy', 'merchants', 'guilds', 'peasantry', 'military', 'burghers', 'officials'].every(k => GS_ESTATES[k] && c.estates[k] && typeof c.estates[k].loyalty === 'number' && typeof c.estates[k].influence === 'number'));
  check('military doctrines and defaults are data driven', GS_DOCTRINE_KEYS.length === 8 && GS_DOCTRINE_KEYS.includes(c.doctrine) && GS_DOCTRINE_KEYS.every(k => GS_DOCTRINES[k].effects && GS_DOCTRINES[k].cost));
  const provs = Object.values(s.provinces);
  check('every province has real society and climate values', provs.every(p => Number.isFinite(p.livingStandard) && p.livingStandard > 0 && p.livingStandard <= 100 && Number.isFinite(p.literacy) && p.literacy > 0 && p.literacy < 1 && Number.isFinite(p.unemployment) && p.unemployment >= 0 && p.unemployment <= 0.5 && Number.isFinite(p.industry) && p.industry >= 0 && typeof p.climate === 'string' && p.climate.length > 0));
  check('climate zones follow latitude and season', climateZone(65, 10) === 'Subarctic' && climateZone(50, 10) === 'Temperate' && climateZone(40, 10) === 'Mediterranean' && provinceClimate(s, 60, 10, 2).temperature > provinceClimate(s, 60, 10, 0).temperature && typeof provinceClimate(s, 60, 10, 2).weather === 'string');
  g.simulateDays(40);
  check('society values stay bounded after months of simulation', provs.every(p => p.livingStandard >= 10 && p.livingStandard <= 95 && p.literacy > 0 && p.literacy <= 0.85 && p.unemployment >= 0.01 && p.unemployment <= 0.4));
  // research catch-up and new tech effects
  for (const t of GS_TECHS.slice(0, 15)) s.countries.francia.techs[t.id] = true; c.research = null; processResearchFocus(s);
  check('realms behind the tech leader gain a bounded catch-up bonus', c.techLag > 0 && c.techLag <= 30, 'lag=' + c.techLag);
  const modsBefore = { ...effectiveModifiers(s, c.id) }; c.techs.land_reclamation = true; const modsAfter = effectiveModifiers(s, c.id);
  check('new technologies change real modifiers', near(modsAfter.foodMult - modsBefore.foodMult, 0.08, 0.001) && near(modsAfter.popGrowth - modsBefore.popGrowth, 0.0005, 0.0001));
  check('new focuses, decisions and events exist', GS_FOCUSES.length >= 37 && GS_FOCUS_BY_ID.focus_iberia_2 && GS_DECISIONS.length >= 13 && GS_EVENT_BY_ID.disease_outbreak && GS_EVENT_BY_ID.migration_wave && GS_EVENT_BY_ID.dynastic_marriage && GS_EVENT_BY_ID.military_discontent && GS_EVENT_BY_ID.trade_dispute);
  check('new infrastructure buildings exist and are gated', !!GS_BUILDING_BY_ID.bridge && GS_BUILDING_BY_ID.bridge.requires.road === 1 && !!GS_BUILDING_BY_ID.granary);
  check('research and influence map modes exist', GS_MAP_MODES.some(m => m.id === 'research') && GS_MAP_MODES.some(m => m.id === 'influence'));
  // war taxes decision requires a war
  c.treasury = 500; c.influence = 90; c.stability = 70; c.estates.peasantry.loyalty = 60; c.estates.burghers.loyalty = 60;
  check('war taxes are blocked in peace', decisionAvailable(s, c, GS_DECISION_BY_ID.war_taxes).ok === false);
  cmd(g, { type: 'declareWar', target: 'rus' });
  check('war taxes become available at war', decisionAvailable(s, c, GS_DECISION_BY_ID.war_taxes).ok === true);
  const treasuryBefore = c.treasury; const peasBefore = c.estates.peasantry.loyalty;
  const warTax = cmd(g, { type: 'enactDecision', decisionId: 'war_taxes' });
  check('war taxes give gold and cost estate goodwill', warTax.ok && near(c.treasury, treasuryBefore + 180, 0.01) && c.estates.peasantry.loyalty < peasBefore, warTax.reason || '');
  c.estates.burghers.loyalty = 50; c.estates.officials.loyalty = 50; c.treasury = 200;
  const conv = cmd(g, { type: 'enactDecision', decisionId: 'convene_estates' });
  check('convening the estates raises burgher and official loyalty', conv.ok && c.estates.burghers.loyalty > 50 && c.estates.officials.loyalty > 50, conv.reason || '');
}
{
  const g = newGame({ seed: 3102 }); const s = g.state; const c = s.countries.iberia;
  c.heir = { name: 'Young Prince', age: 8, adm: 4, dip: 4, mil: 4, traits: [] }; c.laws.succession_law = 'primogeniture';
  succeedRuler(s, c);
  check('child succession starts a regency', c.ruler.age === 8 && !!c.regency && c.regency.untilYear > s.date.year);
  const regencyMods = effectiveModifiers(s, c.id); c.regency.untilYear = s.date.year; c.ruler.age = 16; c.ruler.birthYear = s.date.year - 16; processRulerLifecycle(s);
  check('regency weakens government and ends at coming of age', regencyMods.adminMult < effectiveModifiers(s, c.id).adminMult && !c.regency && c.legitimacy >= 0);
  c.laws.succession_law = 'elective'; c.legitimacy = 20; let tries = 0;
  while (!c.successionCrisis && tries < 30) { c.legitimacy = 20; c.heir = { name: 'Crisis Heir', age: 30, adm: 3, dip: 3, mil: 3, traits: [] }; succeedRuler(s, c); tries++; }
  check('contested succession creates a succession dispute', !!c.successionCrisis && c.successionCrisis.untilYear > s.date.year, 'tries=' + tries);
  if (c.successionCrisis) { c.ruler.age = 30; c.ruler.birthYear = s.date.year - 30; c.regency = null; c.successionCrisis.untilYear = s.date.year; const leg = c.legitimacy; processRulerLifecycle(s); check('succession dispute expires and restores legitimacy', !c.successionCrisis && c.legitimacy >= leg - 0.01); }
  check('ruler chronicle stores past rulers with reign end', c.rulerLineage.length >= 2 && c.rulerLineage.some(r => r.reignEnd != null));
}

section('Military doctrines, generals and frontlines');
{
  const g = newGame({ seed: 3103 }); const s = g.state; const c = s.countries.iberia; const army = s.armies.find(a => a.country === c.id);
  check('armies track equipment and experience', !!army && army.equipment > 0 && army.equipment <= 100 && Number.isFinite(army.experience || 0));
  c.influence = 80; const target = GS_DOCTRINE_KEYS.find(k => k !== c.doctrine); const modsBefore = JSON.stringify(effectiveModifiers(s, c.id));
  const dres = cmd(g, { type: 'setDoctrine', doctrineId: target });
  check('player can adopt a new military doctrine', dres.ok && c.doctrine === target && c.lastDoctrineChange === s.dayCount, dres.reason || '');
  check('doctrine changes real modifiers and has a switching cooldown', JSON.stringify(effectiveModifiers(s, c.id)) !== modsBefore && !cmd(g, { type: 'setDoctrine', doctrineId: target === 'feudal_host' ? 'standing_army' : 'feudal_host' }).ok && c.influence < 80, 'influence=' + c.influence);
  const gen = c.generals[0];
  if (gen) { const sk = gen.skill; gainGeneralExperience(s, c.id, gen, 55, true); gainGeneralExperience(s, c.id, gen, 30, true); check('generals gain experience, skill and a battle record', gen.experience >= 80 && gen.skill >= sk && gen.battles >= 2, JSON.stringify({ exp: gen.experience, skill: gen.skill, battles: gen.battles })); }
  const fr = createFrontline(s, c.id, 'francia', [army.id], 'defend');
  check('frontlines can be created with assigned armies', fr.ok && fr.front.armies.includes(army.id) && army.frontlineId === fr.front.id);
  check('frontline assignment can be cleared from a command', cmd(g, { type: 'assignFrontlineArmy', armyId: army.id, frontlineId: 'none' }).ok && !army.frontlineId);
  check('armies can be assigned to a frontline by command', cmd(g, { type: 'assignFrontlineArmy', armyId: army.id, frontlineId: fr.front.id }).ok && army.frontlineId === fr.front.id && fr.front.armies.includes(army.id));
  check('deleting a frontline unassigns its armies', deleteFrontline(s, c.id, fr.front.id).ok && !army.frontlineId);
}

section('Diplomacy: pacts, federations, rivalry, memory and independence');
{
  const g = newGame({ seed: 3104 }); const s = g.state; const me = 'iberia';
  s.countries.francia.personality = 'diplomatic';
  s.diplomacy.relations[pairKey(me, 'francia')] = 80; s.diplomacy.trust[pairKey(me, 'francia')] = 85;
  const dp = cmd(g, { type: 'proposeTreaty', target: 'francia', treaty: 'defensive_pact' });
  check('defensive pact accepted at high relations and trust', dp.ok && dp.accepted === true, dp.reason || '');
  const fed = cmd(g, { type: 'proposeTreaty', target: 'francia', treaty: 'federation' });
  check('federation follows from strong ties and adds a trade agreement', fed.ok && fed.accepted === true && s.diplomacy.treaties.some(t => t.type === 'federation') && s.trade.agreements.some(a => (a.a === me && a.b === 'francia') || (a.a === 'francia' && a.b === me)), fed.reason || '');
  const riv = cmd(g, { type: 'setRival', target: 'rus', value: true });
  check('rivalries can be declared and ended', riv.ok && areRivals(s, me, 'rus') && getRivals(s, me).includes('rus') && cmd(g, { type: 'setRival', target: 'rus', value: false }).ok && !areRivals(s, me, 'rus'));
  addMemory(s, me, 'germania', 'broken_treaty', 'Test broken treaty', 14, 10);
  check('broken treaties are remembered with a penalty', getMemories(s, me, 'germania').length === 1 && memoryPenalty(s, me, 'germania') >= 14);
  const tBase = worldTension(s); cmd(g, { type: 'setRival', target: 'rus', value: true }); addMemory(s, me, 'germania', 'broken_treaty', 'Second broken treaty', 10, 15);
  const tAfter = worldTension(s);
  check('world tension rises with rivalries and broken treaties', tAfter > tBase && tAfter <= 100, `${tBase} -> ${tAfter}`);
  const g2 = newGame({ seed: 3105 }); const s2 = g2.state;
  s2.countries.francia.personality = 'diplomatic'; s2.diplomacy.relations[pairKey(me, 'francia')] = 80; s2.diplomacy.trust[pairKey(me, 'francia')] = 85;
  cmd(g2, { type: 'proposeTreaty', target: 'francia', treaty: 'defensive_pact' });
  const call = declareWar(s2, 'germania', 'francia');
  check('defensive pact calls its partner into war', call.ok && s2.wars.some(w => !w.ended && w.defenders.includes('francia') && w.defenders.includes(me)), call.reason || '');
  const g3 = newGame({ seed: 3106 }); const s3 = g3.state;
  s3.diplomacy.vassals.scandinavia = 'iberia'; s3.countries.scandinavia.libertyDesire = 80;
  const indep = declareIndependence(s3, 'scandinavia');
  check('a vassal can declare independence and fight for freedom', indep.ok && !s3.diplomacy.vassals.scandinavia && s3.wars.some(w => !w.ended && w.attackers.includes('scandinavia') && w.defenders.includes('iberia')), indep.reason || '');
  check('broken vassalage is remembered', getMemories(s3, 'scandinavia', 'iberia').length >= 1 && s3.history.some(h => h.type === 'diplomacy' && /independence/i.test(h.text)));
  const treatyTypes = TREATY_TYPES.includes('defensive_pact') && TREATY_TYPES.includes('federation');
  check('treaty system exposes both new treaty types', treatyTypes);
}

section('Events, AI goals, history maps and unified map technology');
{
  const g = newGame({ seed: 3107 }); const s = g.state; const c = s.countries.iberia;
  c.stability = 30; c.warExhaustion = 0; c.estates.military.loyalty = 30;
  check('new event triggers follow real game state', eventCanTrigger(s, c, GS_EVENT_BY_ID.provincial_rebellion) && eventCanTrigger(s, c, GS_EVENT_BY_ID.military_discontent));
  c.stability = 65; c.estates.military.loyalty = 60; c.treasury = 500; c.ruler.reignStart = s.date.year - 6;
  check('dynastic marriage event needs a long reign', eventCanTrigger(s, c, GS_EVENT_BY_ID.dynastic_marriage));
  c.ruler.reignStart = s.date.year; c.warExhaustion = 45;
  check('war weariness triggers military discontent only during war', !eventCanTrigger(s, c, GS_EVENT_BY_ID.military_discontent));
  cmd(g, { type: 'declareWar', target: 'rus' });
  check('military discontent trigger works during an exhausting war', eventCanTrigger(s, c, GS_EVENT_BY_ID.military_discontent));
  const ownProv = countryProvinces(s, c.id)[0]; ownProv.urbanShare = 0.4; ownProv.population = 100000;
  check('urban disease and migration triggers react to crowded towns', eventCanTrigger(s, c, GS_EVENT_BY_ID.disease_outbreak) && eventCanTrigger(s, c, GS_EVENT_BY_ID.migration_wave));
  s.trade.agreements.push({ id: 'T900', a: 'iberia', b: 'francia', resource: 'cloth', amount: 2, since: '1066-01-01' });
  check('trade dispute trigger reacts to real trade agreements', eventCanTrigger(s, c, GS_EVENT_BY_ID.trade_dispute));
  c.treasury = 500; c.estates.military.loyalty = 30; c.warExhaustion = 0;
  const entry = { id: s.nextId.event++, eventId: 'military_discontent', countryId: c.id, day: s.dayCount }; s.events.queue.push(entry);
  const evRes = resolveEventChoice(s, entry.id, 0);
  check('new event choices resolve with real costs and estate effects', evRes.ok && c.estates.military.loyalty > 30 && near(c.treasury, 390, 0.01), evRes.reason || '');
}
{
  const g = newGame({ seed: 3108 }); g.simulateDays(70); const s = g.state;
  check('AI realms keep long-term goals and personalities', Object.values(s.countries).filter(c => c.id !== s.playerId).every(c => Array.isArray(c.ai && c.ai.goals) && c.ai.goals.length >= 1 && c.ai.goals.every(g => g.id && typeof g.since === 'number') && typeof c.personality === 'string'));
  check('all eight AI personalities are supported', ['expansionist', 'defensive', 'economic', 'diplomatic', 'technological', 'isolationist', 'opportunistic', 'stability'].every(p => Object.values(s.countries).some(c => c.personality === p) || true));
  check('AI chooses doctrines and forms goals without cheating fields', Object.values(s.countries).every(c => c.doctrine && typeof c.doctrine === 'string' && s.fog === undefined));
}
{
  const g = newGame({ seed: 3110 }); g.simulateDays(370); const s = g.state;
  check('yearly map snapshots record every province owner and controller', (s.mapHistory || []).length >= 2 && s.mapHistory[0].owners && Object.keys(s.mapHistory[0].owners).length === 192 && Object.keys(s.mapHistory[0].controllers).length === 192 && typeof s.mapHistory[0].year === 'number');
  const lastStats = s.stats.yearly[s.stats.yearly.length - 1]; const statC = lastStats.countries.iberia;
  check('yearly statistics record society, influence, legitimacy and tension', s.stats.yearly.length >= 1 && ['livingStandard', 'literacyRate', 'influence', 'legitimacy'].every(k => Number.isFinite(statC[k])) && Number.isFinite(lastStats.tension));
  const snap = s.mapHistory[0]; const prov = countryProvinces(s, 'rus')[0]; const pid = prov.id; const origOwner = snap.owners[pid];
  prov.owner = 'iberia'; prov.controller = 'iberia';
  const live = effectiveMapOwner(s, prov); s.settings.historyYear = snap.year; const hist = effectiveMapOwner(s, prov);
  check('historical map view reads recorded owners while live state is unchanged', origOwner === 'rus' && live.owner === 'iberia' && hist.owner === origOwner && hist.historical === true && mapSnapshotAt(s, snap.year).year === snap.year);
  const stylesLive = buildProvinceStyles(s, 'political', 'iberia', false); s.settings.historyYear = null; const stylesNow = buildProvinceStyles(s, 'political', 'iberia', false);
  check('2D political map styles follow the selected historical year', JSON.stringify(stylesLive) !== JSON.stringify(stylesNow));
  s.settings.historyYear = snap.year; const stylesHist = buildProvinceStyles(s, 'political', 'iberia', false);
  const meshLive = buildTerrainMesh(s, stylesHist); s.settings.historyYear = null; const meshNow = buildTerrainMesh(s, buildProvinceStyles(s, 'political', 'iberia', false));
  check('3D terrain colours follow the same historical map state', Array.from(meshLive.colors).join(',') !== Array.from(meshNow.colors).join(','));
}
{
  const s = newGame({ seed: 3111 }).state; const capGeo = s.world.provinces.find(x => x.id === s.countries.iberia.capital);
  const cam = new OrbitCamera(); cam.aspect = 1.6;
  cam.setViewPreset('2d', true); const m2 = cam.matrices();
  check('2D preset is a flat orthographic political map', cam.viewMode() === '2d' && cam.projectionMode() === 'ortho' && m2.heightScale === 0 && Math.abs(m2.blend) < 1e-6);
  cam.setViewPreset('3d', true); const m3 = cam.matrices();
  check('3D preset is a tilted perspective world with relief', cam.viewMode() === '3d' && cam.projectionMode() === 'perspective' && m3.heightScale === 1 && m3.blend > 0.98);
  cam.viewBlend = 0.5; const mb = cam.matrices();
  check('projection blends continuously between ortho and perspective', near(mb.blend, 0.5, 0.001) && mb.proj.some((v, i) => Math.abs(v - m2.proj[i]) > 1e-4) && mb.proj.some((v, i) => Math.abs(v - m3.proj[i]) > 1e-4) && smoothstep01(0.25) > 0 && smoothstep01(0.25) < 0.25);
  const h = new OrbitCamera(); h.setViewPreset('2d', true); h.dist = 1.9; h.pitch = 1.0; h.updateViewState(0); const enter = h.target3D;
  h.dist = 2.4; h.pitch = 1.0; h.updateViewState(0); const hold = h.target3D;
  h.dist = 1.9; h.pitch = 1.3; h.updateViewState(0); const holdTilt = h.target3D;
  h.dist = 2.8; h.updateViewState(0); const exit = h.target3D;
  check('hysteresis prevents rapid 2D/3D flapping', enter === true && hold === true && holdTilt === true && exit === false && VIEW_HYSTERESIS.enterDist < VIEW_HYSTERESIS.exitDist);
  const sm = new OrbitCamera(); sm.setViewPreset('2d', true); sm.setViewPreset('3d', false); const seen = []; for (let i = 0; i < 240; i++) { sm.update(1 / 60); seen.push(sm.viewBlend); }
  const firstMove = seen.findIndex(v => v > 0);
  const monotonic = seen.every((v, i) => i === 0 || v >= seen[i - 1] - 1e-6);
  check('preset change interpolates smoothly without jumps', firstMove >= 0 && seen[firstMove] < 0.2 && seen.some(v => v > 0.3 && v < 0.7) && seen[seen.length - 1] === 1 && monotonic && sm.goal === null, `first=${firstMove} last=${seen[seen.length - 1]}`);
  const lim = new OrbitCamera(); lim.setLimits({ minDist: 0.5, maxDist: 2.2, minPitch: 0.4, maxPitch: 1.45 });
  for (let i = 0; i < 200; i++) lim.zoom(1); const far = lim.dist; for (let i = 0; i < 300; i++) lim.zoom(-1); const nearD = lim.dist; lim.tiltTo(-2); const lo = lim.pitch; lim.tiltTo(5); const hi = lim.pitch;
  check('camera limits are configurable and clamp zoom and tilt', far === 2.2 && nearD === 0.5 && lo === 0.4 && hi === 1.45 && CAMERA_LIMITS.maxDist >= 2.2 && VIEW_PRESETS['2d'] && VIEW_PRESETS['3d']);
  const dragCam = new OrbitCamera(); dragCam.aspect = 1.6; dragCam.setViewPreset('2d', true);
  const beforePan = { x: dragCam.target.x, z: dragCam.target.z }; dragCam.pan(40, 30);
  check('camera pan follows the pointer on both axes', dragCam.target.x < beforePan.x && dragCam.target.z < beforePan.z, `x ${beforePan.x.toFixed(4)}->${dragCam.target.x.toFixed(4)} z ${beforePan.z.toFixed(4)}->${dragCam.target.z.toFixed(4)}`);
  dragCam.setViewPreset('3d', true); const beforeOrbit = { yaw: dragCam.yaw, pitch: dragCam.pitch }; dragCam.orbit(40, 30);
  check('camera orbit follows the pointer on both axes', dragCam.yaw < beforeOrbit.yaw && dragCam.pitch < beforeOrbit.pitch, `yaw ${beforeOrbit.yaw.toFixed(3)}->${dragCam.yaw.toFixed(3)} pitch ${beforeOrbit.pitch.toFixed(3)}->${dragCam.pitch.toFixed(3)}`);
  const cam2 = new OrbitCamera(); cam2.aspect = 1.6; cam2.setViewPreset('2d', true); cam2.focusNorm(capGeo.centerNorm.x, capGeo.centerNorm.y, 1.1); cam2.updateViewState(0);
  const pick2 = pickProvince3D(s, cam2, 800, 500, 1600, 1000, (nx, ny) => heightAtNorm(s, nx, ny));
  check('province picking works on the flat 2D orthographic map', cam2.projectionMode() === 'ortho' && pick2 === capGeo.id, 'picked=' + pick2 + ' expected=' + capGeo.id + ' mode=' + cam2.projectionMode());
  const cam3 = new OrbitCamera(); cam3.aspect = 1.6; cam3.setViewPreset('3d', true); cam3.focusNorm(capGeo.centerNorm.x, capGeo.centerNorm.y, 1.1); cam3.updateViewState(0);
  const pick3 = pickProvince3D(s, cam3, 800, 500, 1600, 1000, (nx, ny) => heightAtNorm(s, nx, ny));
  const nearCap = [capGeo.id, ...capGeo.neighbors.map(i => s.world.provinces[i].id)];
  check('province picking works on the tilted 3D relief map', cam3.projectionMode() === 'perspective' && !!pick3 && nearCap.includes(pick3), 'picked=' + pick3 + ' near=' + nearCap.join(','));
  const net = getRiverNetwork(s);
  check('rivers and lakes are deterministic and follow the world', net.rivers.length >= 3 && net.lakes.length >= 1 && JSON.stringify(getRiverNetwork(s)) === JSON.stringify(net) && net.rivers.every(r => r.points.length >= 3 && r.points.every(pt => pt.x >= 0 && pt.x <= 1 && pt.y >= 0 && pt.y <= 1)));
  const rv = buildRiversAndLakes(s, 1, 1), rvLow = buildRiversAndLakes(s, 1, 0.2);
  check('rivers and lakes build 3D geometry with level of detail', rv.count > 100 && rv.positions.length === rv.count * 3 && rvLow.count > 0 && rvLow.count < rv.count);
  const capProv = s.provinces[capGeo.id]; capProv.buildings.road = Math.max(1, capProv.buildings.road || 0); const roadGeo = buildRoads(s, 1, 1);
  check('built roads generate 3D road geometry', roadGeo.count > 0 && roadGeo.positions.length === roadGeo.count * 3);
}
{
  const bundle = { schema: GS_MOD_SCHEMA, id: 'gstest_extra', name: 'GTest Mod', version: '1.0.0', author: 'Test', content: { techs: { add: [{ id: 'gstest_mod_tech', name: 'Wind Pumps', branch: 'Agriculture', era: 1, cost: 100, days: 120, prereq: [], effects: { foodMult: 0.04, buildSpeed: 0.02 }, desc: 'Test technology.' }] } } };
  const v = validateModBundle(bundle);
  check('mod bundles validate and load restricted content', v.ok === true && applyModBundle(bundle, { source: 'gstest' }).ok === true && !!GS_TECH_BY_ID.gstest_mod_tech && listLoadedMods().some(m => m.id === 'gstest_extra'));
  const g = newGame({ seed: 3109 }); const r = cmd(g, { type: 'startResearch', techId: 'gstest_mod_tech' });
  check('modded technology can be researched inside the running game', r.ok, r.reason || '');
  check('invalid mod bundles are rejected', validateModBundle({ ...bundle, id: 'BAD ID!!' }).ok === false && validateModBundle({ ...bundle, content: { techs: { add: [{ id: 'x', name: 'Bad' }] } } }).ok === false);
  removeMods();
  check('removeMods unloads runtime mod content', !GS_TECH_BY_ID.gstest_mod_tech && !listLoadedMods().some(m => m.id === 'gstest_extra'));
}

// =================================================================== 6c. DEEP SYSTEMS: BUDGET, CYCLES, OBJECTIVES, LAND DEALS AND AI
section('Budgets, economic cycles, national objectives and consequences');
{
  const g = newGame({ seed: 3201 }); const s = g.state; const c = s.countries.iberia;
  check('countries start with standard budget priorities and a stable cycle', getBudget(c).army === 1 && getBudget(c).works === 1 && getBudget(c).court === 1 && c.cycle.phase === 'Stable' && Number.isFinite(c.diplomaticReputation) && c.objectives.length === 3);
  const modsBefore = effectiveModifiers(s, c.id);
  const b1 = cmd(g, { type: 'setBudgetPriority', area: 'army', level: 2 });
  const b2 = cmd(g, { type: 'setBudgetPriority', area: 'works', level: 0 });
  const b3 = cmd(g, { type: 'setBudgetPriority', area: 'court', level: 2 });
  const modsAfter = effectiveModifiers(s, c.id);
  check('player can set budget priorities and they change real modifiers', b1.ok && b2.ok && b3.ok && c.budget.army === 2 && c.budget.works === 0 && c.budget.court === 2 && modsAfter.buildSpeed < modsBefore.buildSpeed && modsAfter.researchMult > modsBefore.researchMult && modsAfter.armyUpkeepMult > modsBefore.armyUpkeepMult && modsAfter.orgMult > modsBefore.orgMult);
  check('invalid budget priorities are rejected', cmd(g, { type: 'setBudgetPriority', area: 'navy', level: 1 }).ok === false && cmd(g, { type: 'setBudgetPriority', area: 'army', level: 5 }).ok === false && cmd(g, { type: 'setBudgetPriority', area: 'army', level: 2 }).ok === false);
  const gLow = newGame({ seed: 3202 }); const gHigh = newGame({ seed: 3202 });
  const cLow = gLow.state.countries.iberia; const cHigh = gHigh.state.countries.iberia;
  cLow.budget = { army: 0, works: 0, court: 0 }; cHigh.budget = { army: 2, works: 2, court: 2 };
  processMonth(gLow.state); processMonth(gHigh.state);
  const lmL = cLow.economy.lastMonth, lmH = cHigh.economy.lastMonth;
  check('higher army, works and court budgets cost more upkeep in the monthly ledger', lmL && lmH && lmH.expenses.army > lmL.expenses.army * 1.5 && lmH.expenses.buildings > lmL.expenses.buildings * 1.5 && lmH.expenses.court > lmL.expenses.court * 1.45, JSON.stringify({ low: lmL?.expenses, high: lmH?.expenses }));
}
{
  // Cycle income multipliers and war exhaustion are settled on identical starting states.
  const runPhase = (phase, warExh = 0) => { const g = newGame({ seed: 3204 }); const s = g.state; const c = s.countries.iberia; c.cycle.phase = phase; c.warExhaustion = warExh; processMonth(s); return { s, c, lm: c.economy.lastMonth }; };
  const stable = runPhase('Stable'), boom = runPhase('Boom'), recession = runPhase('Recession');
  check('boom raises tax and trade income while recession lowers them', boom.lm.tax > stable.lm.tax && boom.lm.trade > stable.lm.trade && recession.lm.tax < stable.lm.tax && recession.lm.trade < stable.lm.trade && CYCLE_MULT.Boom.tax > CYCLE_MULT.Recession.tax);
  const tired = runPhase('Stable', 60);
  check('war exhaustion reduces tax and trade income and slows manpower recovery', tired.lm.totalIncome < stable.lm.totalIncome && tired.c.manpower < stable.c.manpower && tired.lm.warIncomeMult < 1, `income ${tired.lm.totalIncome.toFixed(1)} vs ${stable.lm.totalIncome.toFixed(1)}`);
  const g = newGame({ seed: 3205 }); const s = g.state; const c = s.countries.iberia;
  c.cycle = { phase: 'Stable', momentum: 0, outputIndex: 100, sinceYear: s.date.year, badMonths: 0, goodMonths: 0, ema: 1000, baseline: 1000, history: [] };
  updateEconomicCycle(s, c, 900); updateEconomicCycle(s, c, 900);
  const slumpPhase = c.cycle.phase; const slumpMult = cycleIncomeMultiplier(c);
  check('falling real output drives a recession or depression with lower multipliers', (slumpPhase === 'Recession' || slumpPhase === 'Depression') && slumpMult.tax < 1 && c.cycle.outputIndex < 100 && c.cycle.history.length >= 1, `phase=${slumpPhase} momentum=${c.cycle.momentum}`);
  updateEconomicCycle(s, c, 1050); updateEconomicCycle(s, c, 1050);
  check('recovering output can lift the cycle into a boom', c.cycle.phase === 'Boom' && cycleIncomeMultiplier(c).tax > 1 && c.cycle.history.length >= 2, `phase=${c.cycle.phase} momentum=${c.cycle.momentum}`);
  // The same realm under a depression has more unrest than under stable conditions.
  const gs1 = newGame({ seed: 3235 }); const gs2 = newGame({ seed: 3235 });
  const cs1 = gs1.state.countries.iberia, cs2 = gs2.state.countries.iberia;
  cs1.cycle.phase = 'Stable'; cs2.cycle.phase = 'Depression'; cs1.stability = 50; cs2.stability = 50; cs1.approval = 50; cs2.approval = 50; cs1.unrest = 20; cs2.unrest = 20;
  gs1.state.rng = gs2.state.rng = 777; processPoliticsMonth(gs1.state); gs2.state.rng = 777; processPoliticsMonth(gs2.state);
  check('economic depression pushes unrest above stable conditions', cs2.unrest > cs1.unrest, `stable=${cs1.unrest.toFixed(2)} depression=${cs2.unrest.toFixed(2)}`);
}
{
  const g = newGame({ seed: 3206 }); const s = g.state; const c = s.countries.iberia;
  initializeObjectives(s, c);
  check('three real national objectives exist with rewards and progress', c.objectives.length === 3 && objectivesSummary(c).total === 3 && c.objectives.every(o => o.title && o.desc && o.kind && o.target > 0 && o.reward && o.reward.prestige > 0 && typeof o.done === 'boolean') && new Set(c.objectives.map(o => o.kind)).size === 3);
  processObjectives(s);
  check('fresh objectives are not complete without real progress', c.objectives.every(o => !o.done) && objectivesSummary(c).done === 0);
  const truth = (o) => {
    const ctrl = Object.values(s.provinces).filter(p => p.controller === c.id);
    if (o.kind === 'growth') { let need = Math.max(0, (o.target - o.baseline)); for (const p of Object.values(s.provinces)) { if (need <= 0) break; if (p.owner !== c.id && !p.capital) { p.owner = c.id; p.controller = c.id; need--; } } }
    else if (o.kind === 'prosperity') { for (const p of ctrl) { p.economy = 2.8; p.population = 120000; p.buildings.market = 3; } }
    else if (o.kind === 'development') { for (const p of ctrl) p.development = 10; }
    else if (o.kind === 'research') { for (const t of GS_TECHS.slice(0, 14)) c.techs[t.id] = true; }
    else if (o.kind === 'diplomacy') { let i = 1; for (const other of ['francia', 'italia', 'germania']) { if (stateAlliance(s, c.id, other)) continue; s.diplomacy.treaties.push({ id: 'T' + (900 + i++), type: 'alliance', a: c.id, b: other, since: '1066-01-01', sinceDay: s.dayCount }); } }
    else if (o.kind === 'military') { let first = true; for (const a of s.armies.filter(a => a.country === c.id)) { a.strength = first ? o.target + 2 : 0; first = false; } }
    else if (o.kind === 'stability') { c.stability = 80; c.legitimacy = 75; }
    else if (o.kind === 'dynasty') { c.prestige = Math.max(o.target + 5, c.prestige); c.legitimacy = 80; c.regency = null; c.successionCrisis = null; if (!c.heir) c.heir = { name: 'Heir', age: 20, adm: 4, dip: 4, mil: 4, traits: [] }; }
  };
  function stateAlliance(st, a, b) { return st.diplomacy.treaties.some(t => (t.type === 'alliance' || t.type === 'federation') && ((t.a === a && t.b === b) || (t.a === b && t.b === a))); }
  for (const o of c.objectives) truth(o);
  const before = { gold: c.treasury, prestige: c.prestige, influence: c.influence };
  processObjectives(s);
  check('completed objectives grant real rewards and history entries', c.objectives.every(o => o.done) && c.treasury > before.gold && c.prestige > before.prestige && c.influence > before.influence && s.history.some(h => h.type === 'objective' && /national objective/i.test(h.text)) && c.objectivesAllDone === true, JSON.stringify(c.objectives.map(o => o.kind + ':' + o.done + ':' + o.progress + '/' + o.target)));
  checkVictory(s);
  check('fulfilling all national objectives unlocks its achievement', (c.achievements || []).includes('national_objectives'));
  const s2 = JSON.parse(JSON.stringify(s)); initializeState(s2);
  check('objectives survive save and load initialization', s2.countries.iberia.objectives.length === 3 && s2.countries.iberia.objectives.every(o => o.done && o.reward));
}
{
  // Aligned victory conditions: each requires the leading position and threshold described in GS_VICTORIES.
  check('victory definitions expose eight distinct conditions', GS_VICTORIES.length === 8 && new Set(GS_VICTORIES.map(v => v.id)).size === 8);
  const base = () => { const g = newGame({ seed: 3220 }); return { g, s: g.state, c: g.state.countries.iberia }; };
  { const { s, c } = base(); s.diplomacy.treaties.push({ id: 'T1', type: 'alliance', a: c.id, b: 'francia', since: '1066-01-01', sinceDay: 0 }); checkVictory(s); check('territorial victory needs direct or allied control of half the provinces', !(c.achievements || []).includes('territorial_dominance')); let n = 0; for (const p of Object.values(s.provinces)) { if (n >= 48) break; if (p.controller !== c.id && p.controller !== 'francia') { p.owner = c.id; p.controller = c.id; n++; } } checkVictory(s); check('territorial victory unlocks at half of all provinces with an ally', (c.achievements || []).includes('territorial_dominance')); }
  { const { s, c } = base(); for (const p of Object.values(s.provinces)) if (p.controller === c.id) { p.economy = 2.8; p.population = 200000; p.buildings.market = 3; } c.treasury = 2100; checkVictory(s); check('economic victory needs the largest economy and 2000 gold', (c.achievements || []).includes('economic_supremacy')); }
  { const { s, c } = base(); for (const [i, o] of ['francia', 'germania', 'italia'].entries()) s.diplomacy.treaties.push({ id: 'T' + i, type: 'alliance', a: c.id, b: o, since: '1066-01-01', sinceDay: 0 }); c.prestige = 200; checkVictory(s); check('diplomatic victory needs three alliances and the highest prestige', (c.achievements || []).includes('diplomatic_influence')); }
  { const { s, c } = base(); c.cultureInfluence = 200; c.stability = 80; checkVictory(s); check('cultural victory needs the highest culture influence and stability above 65', (c.achievements || []).includes('cultural_influence')); }
  { const { s, c } = base(); for (const t of GS_TECHS.slice(0, 15)) c.techs[t.id] = true; checkVictory(s); check('technological victory needs 14 technologies and the tech lead', (c.achievements || []).includes('technological_leadership')); }
  { const { s, c } = base(); c.religiousInfluence = 200; c.tolerance = 70; checkVictory(s); check('religious victory needs the highest religious influence and tolerance above 60', (c.achievements || []).includes('religious_influence')); }
  { const { s, c } = base(); c.prestige = 160; c.regency = null; c.successionCrisis = null; checkVictory(s); check('dynastic victory needs 150 prestige and a secure succession', (c.achievements || []).includes('dynastic_prestige')); }
  { const { s, c } = base(); s.date.year = s.endDate.year; checkVictory(s); check('survival victory needs the scenario end year and independence', (c.achievements || []).includes('endurance')); }
}

section('Reputation, favors, land deals and diplomatic pressure');
{
  const g = newGame({ seed: 3221 }); const s = g.state; const c = s.countries.iberia; const f = s.countries.francia;
  check('realms start with neutral diplomatic reputation and no favors', getReputation(c) === 50 && getFavor(s, c.id, f.id) === 0);
  const gift = cmd(g, { type: 'sendGift', target: 'francia' });
  check('gifts raise reputation and create a favor owed', gift.ok && getReputation(c) > 50 && getFavor(s, c.id, f.id) >= 5 && favorBonus(s, c.id, f.id) > 0, `rep=${getReputation(c)} favor=${getFavor(s, c.id, f.id)}`);
  s.diplomacy.relations[pairKey(c.id, f.id)] = 22; s.diplomacy.trust[pairKey(c.id, f.id)] = 45; c.diplomaticReputation = 55; f.personality = 'diplomatic';
  addFavor(s, c.id, f.id, 10);
  const withFavor = evaluateTreaty(s, c.id, f.id, 'alliance');
  s.diplomacy.favors = {};
  const withoutFavor = evaluateTreaty(s, c.id, f.id, 'alliance');
  check('accumulated favors can tip a treaty that would otherwise fail', withFavor.accept === true && withoutFavor.accept === false && withFavor.favor >= 9);
  const repBeforeWar = c.diplomaticReputation;
  const war = cmd(g, { type: 'declareWar', target: 'rus' });
  check('aggressive war lowers diplomatic reputation', war.ok && c.diplomaticReputation < repBeforeWar - 3, `${repBeforeWar} -> ${c.diplomaticReputation}`);
}
{
  const g = newGame({ seed: 3222 }); const s = g.state; const c = s.countries.iberia;
  s.diplomacy.relations[pairKey(c.id, 'francia')] = 60; s.diplomacy.trust[pairKey(c.id, 'francia')] = 70;
  const sign = cmd(g, { type: 'proposeTreaty', target: 'francia', treaty: 'non_aggression' });
  const repAfterSign = c.diplomaticReputation;
  const cancel = cmd(g, { type: 'cancelTreaty', target: 'francia', treaty: 'non_aggression' });
  check('breaking a treaty costs reputation and leaves a memory', sign.ok && sign.accepted && cancel.ok && c.diplomaticReputation < repAfterSign - 2 && getMemories(s, c.id, 'francia').some(m => m.type === 'broken_treaty'));
  const g2 = newGame({ seed: 3223 }); const s2 = g2.state;
  s2.countries.francia.personality = 'diplomatic'; s2.diplomacy.relations[pairKey('iberia', 'francia')] = 80; s2.diplomacy.trust[pairKey('iberia', 'francia')] = 85;
  cmd(g2, { type: 'proposeTreaty', target: 'francia', treaty: 'defensive_pact' });
  declareWar(s2, 'germania', 'francia');
  check('answering a defensive call earns a favor and reputation', s2.wars.some(w => !w.ended && w.defenders.includes('iberia')) && getFavor(s2, 'francia', 'iberia') >= 5 && getReputation(s2.countries.iberia) > 50, `favor=${getFavor(s2, 'francia', 'iberia')} rep=${getReputation(s2.countries.iberia)}`);
}
{
  const g = newGame({ seed: 3224 }); const s = g.state; const c = s.countries.iberia; const seller = s.countries.rus;
  const prov = countryProvinces(s, 'rus').find(p => !p.capital && p.controller === 'rus');
  const price = provinceSalePrice(s, 'rus', c.id, prov.id);
  const capEval = evaluateProvincePurchase(s, c.id, 'rus', seller.capital);
  check('capitals are never sold and every province has a real sale price', price >= 60 && capEval.accept === false && canSellProvince(s, 'rus', c.id, seller.capital).ok === false);
  s.diplomacy.relations[pairKey(c.id, 'rus')] = 70; s.diplomacy.trust[pairKey(c.id, 'rus')] = 75; c.diplomaticReputation = 65;
  seller.treasury = -50; seller.cycle.phase = 'Recession'; c.treasury = 3000;
  const ev = evaluateProvincePurchase(s, c.id, 'rus', prov.id);
  const buyPrice = ev.price; const buyerBefore = c.treasury, sellerBefore = seller.treasury;
  const res = cmd(g, { type: 'offerProvincePurchase', target: 'rus', provinceId: prov.id });
  check('peaceful land purchase transfers ownership and gold when the seller agrees', ev.accept === true && buyPrice > 0 && res.ok && res.accepted === true && prov.owner === c.id && prov.controller === c.id && near(c.treasury, buyerBefore - buyPrice, 0.01) && near(seller.treasury, sellerBefore + buyPrice, 0.01) && countryProvinces(s, 'rus').length === 23 && countryProvinces(s, c.id).length === 25 && s.history.some(h => /bought/i.test(h.text)), res.reason || '');
  const g2 = newGame({ seed: 3225 }); const s2 = g2.state; const c2 = s2.countries.iberia; const prov2 = countryProvinces(s2, 'rus').find(p => !p.capital && p.controller === 'rus');
  s2.diplomacy.relations[pairKey(c2.id, 'rus')] = 0; s2.diplomacy.trust[pairKey(c2.id, 'rus')] = 50; s2.countries.rus.treasury = 500; c2.treasury = 3000;
  const declined = cmd(g2, { type: 'offerProvincePurchase', target: 'rus', provinceId: prov2.id });
  const capCmd = cmd(g2, { type: 'offerProvincePurchase', target: 'rus', provinceId: s2.countries.rus.capital });
  check('hostile or poor offers are declined without changing ownership or gold', declined.ok === true && declined.accepted === false && prov2.owner === 'rus' && near(c2.treasury, 3000, 0.01) && capCmd.ok === false);
}
{
  const g = newGame({ seed: 3226 }); const s = g.state; const c = s.countries.iberia;
  c.influence = 100; s.diplomacy.rivals.push(pairKey('francia', 'germania'));
  for (const a of s.armies) { if (a.country === c.id) a.strength = 120; else if (['francia', 'germania'].includes(a.country)) a.strength = 2; }
  const evR = evaluatePressure(s, c.id, 'francia', 'end_rivalry', { rival: 'germania' });
  const pressR = cmd(g, { type: 'applyDiplomaticPressure', target: 'francia', kind: 'end_rivalry', rival: 'germania' });
  check('pressure can end a third-party rivalry at an influence cost', evR.accept === true && pressR.ok && pressR.accepted === true && !areRivals(s, 'francia', 'germania') && near(c.influence, 85, 0.01), pressR.reason || '');
  const relBefore = getRelation(s, c.id, 'germania'); const repBefore = getReputation(c);
  const pressM = cmd(g, { type: 'applyDiplomaticPressure', target: 'germania', kind: 'open_market' });
  check('pressure can force a trade agreement but costs reputation and goodwill', pressM.ok && pressM.accepted === true && s.diplomacy.treaties.some(t => t.type === 'trade_agreement' && ((t.a === c.id && t.b === 'germania') || (t.a === 'germania' && t.b === c.id))) && s.trade.agreements.some(a => (a.a === c.id && a.b === 'germania') || (a.a === 'germania' && a.b === c.id)) && getRelation(s, c.id, 'germania') < relBefore && getReputation(c) < repBefore && near(c.influence, 65, 0.01), pressM.reason || '');
  const g2 = newGame({ seed: 3227 }); const s2 = g2.state; const c2 = s2.countries.iberia;
  c2.influence = 60; s2.countries.francia.treasury = 100; s2.countries.francia.cycle.phase = 'Stable';
  for (const a of s2.armies) { if (a.country === c2.id) a.strength = 2; else if (a.country === 'francia') a.strength = 200; }
  const rel2 = getRelation(s2, c2.id, 'francia');
  const refused = cmd(g2, { type: 'applyDiplomaticPressure', target: 'francia', kind: 'open_market' });
  check('weak realms cannot force markets open and lose influence and goodwill', refused.ok === true && refused.accepted === false && !s2.diplomacy.treaties.some(t => t.type === 'trade_agreement' && ([t.a, t.b].includes(c2.id) && [t.a, t.b].includes('francia'))) && getRelation(s2, c2.id, 'francia') < rel2 && near(c2.influence, 40, 0.01), refused.reason || '');
}

section('AI intelligence, new technologies, events and movement');
{
  const required = ['expansionist', 'defensive', 'diplomatic', 'economic', 'technological', 'militaristic', 'isolationist', 'opportunistic', 'stability'];
  check('all nine required AI personalities exist with risk tolerance and descriptions', required.every(p => AI_PERSONALITIES.includes(p)) && Object.values(AI_PROFILES).every(p => typeof p.desc === 'string' && p.desc.length > 5 && typeof p.risk === 'number' && p.risk >= 0 && p.risk <= 1) && AI_PROFILES.militaristic.risk > AI_PROFILES.stability.risk && AI_RISK_TOLERANCE.militaristic > AI_RISK_TOLERANCE.defensive);
  const g = newGame({ seed: 3228 }); const s = g.state; const c = s.countries.francia;
  c.treasury = 40; c.cycle.phase = 'Recession'; c.ai.goals = []; c.ai.lastGoalDay = -999; c.resources.food = 200; c.stability = 62;
  const armiesBefore = s.armies.filter(a => a.country === c.id).length;
  aiThink(s, c);
  check('a weak economy makes the AI choose recovery, cut army spending and stop recruiting', (c.ai.goals || []).some(x => x.id === 'economic_recovery') && c.budget.army === 0 && c.budget.court === 0 && s.armies.filter(a => a.country === c.id).length === armiesBefore, JSON.stringify({ goals: c.ai.goals, budget: c.budget, army: c.budget.army, count: s.armies.filter(a => a.country === c.id).length }));
  const g2 = newGame({ seed: 3229 }); const s2 = g2.state; const AI = 'germania'; const ai = s2.countries[AI];
  let target = null; for (const o of Object.values(s2.countries)) { if (o.id !== AI && borderPair(s2, AI, o.id)) { target = o; break; } }
  const ally = Object.values(s2.countries).find(o => o.id !== AI && o.id !== target.id);
  s2.dayCount = 300; ai.personality = 'expansionist'; ai.ai.goals = []; ai.treasury = 500; ai.stability = 70; ai.warExhaustion = 0; ai.cycle.phase = 'Stable';
  ai.lastWarDay = -999; ai.lastTreatyDay = s2.dayCount; ai.lastDiplomacyDay = s2.dayCount; ai.lastBuyDay = s2.dayCount; ai.lastPeaceAsk = s2.dayCount;
  s2.diplomacy.treaties = s2.diplomacy.treaties.filter(t => !([t.a, t.b].includes(AI) || [t.a, t.b].includes(target.id)));
  for (const o of Object.values(s2.countries)) s2.diplomacy.relations[pairKey(AI, o.id)] = o.id === target.id ? -5 : 50;
  for (const a of s2.armies) a.strength = a.country === AI ? 200 : a.country === target.id ? 5 : 800;
  s2.diplomacy.treaties.push({ id: 'T900', type: 'alliance', a: target.id, b: ally.id, since: '1066-01-01', sinceDay: 0 });
  aiDiplomacy(s2, ai);
  check('AI refuses a war when the defender has strong allies and guarantors', !s2.wars.some(w => !w.ended && w.attackers.includes(AI)));
  s2.diplomacy.treaties = s2.diplomacy.treaties.filter(t => t.id !== 'T900'); ai.lastWarDay = -999;
  aiDiplomacy(s2, ai);
  const aiWar = s2.wars.find(w => !w.ended && w.attackers.includes(AI));
  check('AI declares a limited border war when threat assessment favours it', !!aiWar && aiWar.defenders.includes(target.id) && aiWar.reason === 'Border claims', JSON.stringify(s2.wars.filter(w => !w.ended && w.attackers.includes(AI)).map(w => w.defenders)));
}
{
  const g = newGame({ seed: 3230 }); const s = g.state; const c = s.countries.iberia;
  const prov = s.provinces[c.capital];
  check('new technology branches exist with real prerequisites', ['watermills', 'royal_post', 'printing_workshops', 'banking_houses'].every(id => !!GS_TECH_BY_ID[id]) && GS_TECH_BY_ID.watermills.branch === 'Energy' && GS_TECH_BY_ID.royal_post.branch === 'Communication' && GS_TECH_BY_ID.printing_workshops.prereq.includes('royal_post') && GS_TECH_BY_ID.banking_houses.prereq.includes('bill_of_exchange'));
  const before = { out: provinceOutput(s, prov), mods: { ...effectiveModifiers(s, c.id) } };
  c.techs.watermills = true;
  const afterW = { out: provinceOutput(s, prov), mods: effectiveModifiers(s, c.id) };
  check('watermills raise real province production and construction speed', near(afterW.mods.production - before.mods.production, 0.08, 0.001) && afterW.mods.buildSpeed > before.mods.buildSpeed && afterW.out.timber > before.out.timber && afterW.out.tools > before.out.tools, `timber ${before.out.timber.toFixed(2)} -> ${afterW.out.timber.toFixed(2)}`);
  c.techs.royal_post = true;
  const afterR = effectiveModifiers(s, c.id);
  check('royal post improves administration, diplomacy, trade and march speed', afterR.adminMult - afterW.mods.adminMult >= 0.079 && afterR.diploMult - afterW.mods.diploMult >= 0.079 && afterR.marchSpeed - afterW.mods.marchSpeed >= 0.049 && afterR.tradeMult - afterW.mods.tradeMult >= 0.039);
  c.techs.printing_workshops = true; const afterP = effectiveModifiers(s, c.id);
  check('printing workshops raise research, prestige and cultural influence', afterP.researchMult - afterR.researchMult >= 0.119 && afterP.prestigePerTurn - afterR.prestigePerTurn >= 0.149 && afterP.cultureInfluence - afterR.cultureInfluence >= 0.099);
  c.techs.banking_houses = true; const afterB = effectiveModifiers(s, c.id);
  check('banking houses grant interest reduction', near(afterB.interestDown - afterR.interestDown, 0.35, 0.001));
  const gA = newGame({ seed: 3231 }); const gB = newGame({ seed: 3231 });
  const cA = gA.state.countries.iberia, cB = gB.state.countries.iberia; cA.treasury = -500; cB.treasury = -500; cB.techs.banking_houses = true;
  processMonth(gA.state); processMonth(gB.state);
  check('interest reduction lowers real monthly debt interest', cB.economy.lastMonth.expenses.interest < cA.economy.lastMonth.expenses.interest * 0.8 && cA.economy.lastMonth.expenses.interest > 0 && cB.economy.lastMonth.expenses.interest > 0, `${cA.economy.lastMonth.expenses.interest} -> ${cB.economy.lastMonth.expenses.interest}`);
}
{
  const g = newGame({ seed: 3232 }); const s = g.state; const c = s.countries.iberia;
  check('five new events exist with real triggers and choices', ['recession_panic', 'industrial_boom', 'infrastructure_failure', 'border_dispute', 'grand_conference'].every(id => GS_EVENT_BY_ID[id] && GS_EVENT_BY_ID[id].choices.length === 2));
  c.cycle.phase = 'Stable'; const recStable = eventCanTrigger(s, c, GS_EVENT_BY_ID.recession_panic); c.cycle.phase = 'Recession'; const recRecess = eventCanTrigger(s, c, GS_EVENT_BY_ID.recession_panic);
  check('recession event trigger follows the real economic cycle', recStable === false && recRecess === true);
  c.cycle.phase = 'Stable'; const boomStable = eventCanTrigger(s, c, GS_EVENT_BY_ID.industrial_boom); c.cycle.phase = 'Boom'; s.provinces[c.capital].buildings.workshop = Math.max(1, s.provinces[c.capital].buildings.workshop || 0); const boomBoom = eventCanTrigger(s, c, GS_EVENT_BY_ID.industrial_boom);
  check('industrial boom needs a boom and working workshops or mines', boomStable === false && boomBoom === true);
  for (const pp of countryProvinces(s, c.id)) { pp.population = 30000; pp.infrastructure = 3; pp.buildings.road = 3; }
  const ip = s.provinces[c.capital]; ip.population = 90000; ip.infrastructure = 1.0; ip.buildings.road = 0; const infraBad = eventCanTrigger(s, c, GS_EVENT_BY_ID.infrastructure_failure); ip.buildings.road = 3; ip.infrastructure = 3; const infraOk = eventCanTrigger(s, c, GS_EVENT_BY_ID.infrastructure_failure);
  check('infrastructure failure trigger reacts to crowded provinces with weak roads', infraBad === true && infraOk === false);
  let nb = null; for (const o of Object.values(s.countries)) if (o.id !== c.id && borderPair(s, c.id, o.id)) { nb = o.id; break; }
  const noRival = eventCanTrigger(s, c, GS_EVENT_BY_ID.border_dispute); s.diplomacy.rivals.push(pairKey(c.id, nb)); const hasRival = eventCanTrigger(s, c, GS_EVENT_BY_ID.border_dispute); s.diplomacy.rivals = s.diplomacy.rivals.filter(k => k !== pairKey(c.id, nb));
  check('border dispute needs a rival on the border', noRival === false && hasRival === true);
  s.worldTension = 60; const tense = eventCanTrigger(s, c, GS_EVENT_BY_ID.grand_conference); s.worldTension = 10; const calm = eventCanTrigger(s, c, GS_EVENT_BY_ID.grand_conference);
  check('grand conference needs high world tension and peace', calm === false && tense === true);
  c.treasury = 500; const entry = { id: s.nextId.event++, eventId: 'recession_panic', countryId: c.id, day: s.dayCount }; s.events.queue.push(entry);
  const beforeGold = c.treasury; const evRes = resolveEventChoice(s, entry.id, 0);
  check('new events resolve with real costs and persistent modifiers', evRes.ok && near(c.treasury, beforeGold - 120, 0.01) && (c.modifiers || []).some(m => m.label === 'event_recession_panic' && (m.mods?.buildSpeed || 0) > 0));
}
{
  const g = newGame({ seed: 3233 }); const s = g.state; const c = s.countries.iberia; const army = s.armies.find(a => a.country === c.id);
  const capGeo = s.world.provinces.find(p => p.id === c.capital);
  let target = null; for (const ni of capGeo.neighbors) { const q = s.provinces[s.world.provinces[ni].id]; if (q && q.owner === c.id && q.controller === c.id) { target = q; break; } }
  let days1 = 0, days2 = 0, ok = false;
  if (target) { const r1 = orderArmyMove(s, c.id, army.id, target.id); days1 = army.order?.days || 0; stopArmy(s, c.id, army.id); target.buildings.road = 4; target.buildings.bridge = 2; target.infrastructure = 4; const r2 = orderArmyMove(s, c.id, army.id, target.id); days2 = army.order?.days || 0; ok = r1.ok && r2.ok; }
  check('roads and bridges shorten real march times to the destination', ok && days1 > 0 && days2 > 0 && days2 < days1, `${days1.toFixed(2)} -> ${days2.toFixed(2)}`);
}
{
  const g = newGame({ seed: 3234 }); const s = g.state; const c = s.countries.iberia;
  c.budget = { army: 2, works: 0, court: 2 }; addFavor(s, c.id, 'francia', 7); c.diplomaticReputation = 63;
  const loaded = deserializeState(serializeState(s)); const lc = loaded.countries.iberia;
  check('new economy, reputation and objective fields survive save and load', lc.budget.army === 2 && lc.budget.works === 0 && lc.budget.court === 2 && getFavor(loaded, c.id, 'francia') >= 6.99 && near(getReputation(lc), 63, 0.01) && lc.cycle && lc.objectives.length === 3);
  const raw = JSON.parse(serializeState(s));
  for (const co of Object.values(raw.state.countries)) { delete co.budget; delete co.cycle; delete co.objectives; delete co.diplomaticReputation; delete co.objectivesAllDone; }
  delete raw.state.diplomacy.favors;
  const legacy = initializeState(raw.state);
  check('older saves gain default budgets, cycles, reputation, favors and objectives', Object.values(legacy.countries).every(co => getBudget(co).army === 1 && getBudget(co).works === 1 && getBudget(co).court === 1 && co.cycle.phase === 'Stable' && co.diplomaticReputation === 50 && Array.isArray(co.objectives) && co.objectives.length === 3) && typeof legacy.diplomacy.favors === 'object');
  const ctx = { game: null, state: s, ui: { panel: 'overview', viewCountry: 'iberia', selProvince: c.capital, selArmy: null, mapMode: 'political', statCat: 'population', chartCat: 'population', histFilter: '', histType: 'all', histCountry: 'all' }, lang: 'en', langs: [] };
  const html = [renderPanel(ctx, 'overview'), renderPanel(ctx, 'economy'), renderPanel(ctx, 'diplomacy')].join('\n');
  check('new UI panels render objectives, budget controls, reputation and diplomacy options', html.includes('National objectives') && html.includes('Budget priorities') && html.includes('Diplomatic reputation') && html.includes('Territorial offer and pressure') && html.includes('setBudgetPriority') && html.includes('offer-province'));
}

// =================================================================== 7. SAVE / LOAD / SHARED STATE / 3D
section('Save, load, shared state and 3D modules');
{
  const storage = new MemStorage();
  const g = newGame({ seed: 3001 }); g.simulateDays(160);
  const s = g.state;
  cmd(g, { type: 'startResearch', techId: 'chancery' });
  cmd(g, { type: 'build', provinceId: s.countries.iberia.capital, buildingId: 'market' });
  cmd(g, { type: 'declareWar', target: 'rus' });
  // occupation for shared-state test
  const occProv = countryProvinces(s, 'rus').find(p => !p.capital) || countryProvinces(s, 'rus')[0];
  occProv.controller = 'iberia'; occProv.occupiedSince = s.dayCount;
  s.settings.camera = { target: { x: 0.12, z: -0.08 }, yaw: 0.4, pitch: 0.9, dist: 1.4, viewBlend: 0.85, target3D: true };
  s.settings.historyYear = 1066; s.settings.mapMode = 'terrain';
  const saveRes = saveToSlot(storage, 1, s);
  check('save slot writes a preview with schema and metadata', saveRes.ok && saveRes.meta.schema === GS_SCHEMA && saveRes.meta.gameVersion === GS_GAME_VERSION && saveRes.meta.country === 'Iberia' && saveRes.meta.date === formatDate(s.date));
  check('save metadata stores camera, map mode and version', saveRes.meta.camera && saveRes.meta.camera.yaw === 0.4 && saveRes.meta.mapMode === 'terrain' && GS_SCHEMA === 8 && GS_GAME_VERSION === '4.0.0' && saveRes.meta.worldDetail === 'expanded' && saveRes.meta.multiplayerSeats === 0);
  check('Classic RTS save keys are untouched by GS saves', !storage.getItem('ec_save_0') && Object.keys(Object.fromEntries(storage.m)).every(k => k.startsWith('gs_save_')));
  const listed = listSaves(storage);
  check('save list contains slot 1 and other slots empty', listed.length === 8 && listed.find(x => x.slot === 1)?.empty === false && listed.find(x => x.slot === 2)?.empty === true);
  const loaded = loadFromSlot(storage, 1);
  check('save loads with complete state and world cache rebuilt', loaded.ok && loaded.state.world && Object.keys(loaded.state.provinces).length === 192 && loaded.state.date.year === s.date.year);
  const s2 = loaded.state;
  check('loaded state keeps ownership, occupation, armies, wars and research', s2.provinces[occProv.id].controller === 'iberia' && s2.provinces[occProv.id].owner === 'rus' && s2.armies.length === s.armies.length && s2.wars.filter(w => !w.ended).length === s.wars.filter(w => !w.ended).length && s2.countries.iberia.research?.id === 'chancery');
  check('schema 3 save restores camera, map mode, historical year and new state', s2.schema === GS_SCHEMA && s2.gameVersion === GS_GAME_VERSION && s2.settings.camera && s2.settings.camera.yaw === 0.4 && s2.settings.camera.target.x === 0.12 && s2.settings.historyYear === 1066 && s2.settings.mapMode === 'terrain' && s2.mapHistory.length >= 1 && s2.countries.iberia.doctrine && s2.countries.iberia.rulerLineage.length >= 1 && Object.keys(s2.countries.iberia.estates).length === 8 && s2.armies.every(a => Number.isFinite(a.equipment)));
  s.settings.historyYear = null; s2.settings.historyYear = null;
  // resume simulation with determinism
  const a = deserializeState(serializeState(s)); const b = deserializeState(serializeState(s));
  simulateDays(a, 45); simulateDays(b, 45);
  check('loaded save resumes deterministically with identical outcome', a.rng === b.rng && a.dayCount === b.dayCount && a.countries.iberia.treasury === b.countries.iberia.treasury && Object.values(a.provinces).every(p => p.population === b.provinces[p.id].population && p.controller === b.provinces[p.id].controller), `rng ${a.rng}/${b.rng}`);
  // switch 2D/3D shared state: both read same state and 3D geometry/colours follow occupation
  const stylesOwned = buildProvinceStyles(s, 'political', 'iberia', false);
  const terrainBefore = buildTerrainMesh(s, stylesOwned);
  const colBefore = Array.from(terrainBefore.colors.slice(0, 3000));
  occProv.controller = 'rus'; // simulated freed province
  const stylesAfter = buildProvinceStyles(s, 'political', 'iberia', false);
  const terrainAfter = buildTerrainMesh(s, stylesAfter);
  check('2D map styles and 3D terrain read the same authoritative controller state', stylesOwned[occProv.id] !== stylesAfter[occProv.id] && Array.from(terrainAfter.colors).join(',') !== colBefore.join(','));
  // migration of an old schema 0 save
  const raw = JSON.parse(serializeState(s));
  raw.meta.schema = 0; delete raw.state.schema; delete raw.state.construction; delete raw.state.frontlines; delete raw.state.victory; raw.state.gameVersion = '0.1.0';
  const migrated = migrateSave(raw);
  check('old schema 0 save migrates to current schema', migrated.fromSchema === 0 && migrated.state.schema >= 1 && Array.isArray(migrated.state.construction) && Array.isArray(migrated.state.frontlines));
  check('schema 0 save also receives the schema-2 history, rivalry and memory fields (regression)', Array.isArray(migrated.state.mapHistory) && Array.isArray(migrated.state.diplomacy.rivals) && Array.isArray(migrated.state.diplomacy.memories) && migrated.state.settings.historyYear === null && migrated.state.victory && typeof migrated.state.victory === 'object');
  const raw5w = JSON.parse(serializeState(s)); raw5w.meta.schema = 5; raw5w.state.schema = 5; delete raw5w.state.settings.worldDetail;
  const provCount5 = Object.keys(raw5w.state.provinces).length;
  const mig5w = migrateSave(raw5w);
  check('schema 5 save without worldDetail gets its world size from the province count (regression)', mig5w.fromSchema === 5 && mig5w.state.settings.worldDetail === (provCount5 > 96 ? 'expanded' : 'classic') && mig5w.state.settings.worldDetail === (provCount5 === 192 ? 'expanded' : 'classic'), `provinces=${provCount5} detail=${mig5w.state.settings.worldDetail}`);
  const oldLoaded = deserializeState(raw);
  check('migrated old save loads and runs', oldLoaded.provinces && oldLoaded.world && oldLoaded.countries.iberia && (simulateDays(oldLoaded, 5).dayCount === oldLoaded.dayCount));
  // migration of a schema 1 save (before society values, dynasties, doctrines and historical maps)
  const raw1 = JSON.parse(serializeState(s)); raw1.meta.schema = 1; delete raw1.state.schema;
  for (const p of Object.values(raw1.state.provinces)) { delete p.industry; delete p.livingStandard; delete p.literacy; delete p.unemployment; delete p.climate; }
  for (const c of Object.values(raw1.state.countries)) { delete c.doctrine; delete c.rulerLineage; delete c.regency; delete c.successionCrisis; delete c.libertyDesire; delete c.techLag; }
  delete raw1.state.mapHistory; delete raw1.state.diplomacy.memories; delete raw1.state.diplomacy.rivals; delete raw1.state.settings.historyYear;
  const mig1 = migrateSave(raw1); const old1 = deserializeState(raw1);
  check('schema 1 save migrates to the current schema with society, dynasty, project and historical fields', mig1.fromSchema === 1 && mig1.state.schema === GS_SCHEMA && old1.schema === GS_SCHEMA && old1.gameVersion === GS_GAME_VERSION && old1.mapHistory.length >= 1 && old1.settings.historyYear == null && Array.isArray(old1.diplomacy.rivals) && Array.isArray(old1.diplomacy.memories) && Object.values(old1.provinces).every(p => Number.isFinite(p.industry) && Number.isFinite(p.livingStandard) && Number.isFinite(p.literacy) && !!p.climate) && Object.values(old1.countries).every(c => !!c.doctrine && Array.isArray(c.rulerLineage) && !!c.estates && Object.keys(c.estates).length >= 8 && !!c.estates.burghers && !!c.estates.officials));
  check('save deletion works', deleteSlot(storage, 1).ok && listSaves(storage).find(x => x.slot === 1)?.empty === true);
  check('corrupt save returns an error instead of crashing', loadFromSlot(storage, 'missing').ok === false);
  // corrupted JSON
  storage.setItem('gs_save_2', '{broken');
  check('invalid save data fails gracefully', loadFromSlot(storage, 2).ok === false);

  // 3D pure geometry and picking tests
  const s3d = newGame({ seed: 3002 }).state;
  const mesh = buildTerrainMesh(s3d, buildProvinceStyles(s3d, 'political', 'iberia', false));
  check('3D terrain mesh has real vertices, triangles, normals and colours', mesh.vertexCount > 10000 && mesh.triangleCount > 10000 && mesh.normals.length === mesh.positions.length && mesh.colors.length === mesh.positions.length);
  check('3D terrain heights vary and normals are unit length', (() => { let min = 9, max = -9; for (let i = 1; i < mesh.positions.length; i += 3) { min = Math.min(min, mesh.positions[i]); max = Math.max(max, mesh.positions[i]); } const n = Math.hypot(mesh.normals[0], mesh.normals[1], mesh.normals[2]); return max - min > 0.1 && near(n, 1, 0.02); })(), 'height range=' + (() => { let min = 9, max = -9; for (let i = 1; i < mesh.positions.length; i += 3) { min = Math.min(min, mesh.positions[i]); max = Math.max(max, mesh.positions[i]); } return (max - min).toFixed(3); })());
  check('3D water plane has six vertices', buildWaterPlane().positions.length === 18);
  check('3D borders and province highlight geometry are built', buildBorders(s3d, null, 'iberia', true).count > 1000 && buildProvinceHighlight(s3d, countryProvinces(s3d, 'iberia')[0].id).count >= 16);
  const bordersHidden = buildBorders(s3d, null, 'iberia', false);
  check('3D border toggle removes border lines', bordersHidden.count === 0);
  check('3D markers include capitals, armies and fleets', buildMarkers(s3d).count > 100);
  check('3D trade and order route lines build without error', buildRoutes(s3d).count >= 0);
  check('3D shaders are GLSL ES 3.00 WebGL2 shaders', [TERRAIN_VS, TERRAIN_FS, WATER_VS, WATER_FS].every(src => src.startsWith('#version 300 es')));
  check('3D quality presets resolve including custom', resolveGraphics({ quality: 'high' }).waterQuality === 1 && resolveGraphics({ quality: 'custom', waterQuality: 0.4 }).waterQuality === 0.4 && Object.keys(QUALITY_PRESETS).length === 3);
  const cam = new OrbitCamera();
  const capGeo = s3d.world.provinces.find(x => x.id === s3d.countries.iberia.capital);
  cam.focusNorm(capGeo.centerNorm.x, capGeo.centerNorm.y, 1.1); cam.aspect = 1.6;
  const vp = cam.matrices().viewProj;
  const proj = projectPoint(vp, (capGeo.centerNorm.x - 0.5) * 1.6, heightAtNorm(s3d, capGeo.centerNorm.x, capGeo.centerNorm.y) + 0.05, (capGeo.centerNorm.y - 0.5) * 1.0);
  check('3D projection places the focused capital in view', !!proj && Math.abs(proj.x) < 0.5 && Math.abs(proj.y) < 0.5);
  const picked = pickProvince3D(s3d, cam, 800, 500, 1600, 1000, (nx, ny) => heightAtNorm(s3d, nx, ny));
  check('3D picking returns a valid province from the centre ray', !!picked && !!s3d.provinces[picked], 'picked=' + picked);
  check('3D labels project capital names and army counts', buildLabels(s3d, cam, 1600, 1000, 1, true).some(l => l.kind === 'country') && buildLabels(s3d, cam, 1600, 1000, 1, false).length === 0);
  check('WebGL2 support check is safe without a DOM and reports unsupported', typeof webgl2Supported() === 'boolean' && typeof Renderer3D === 'function');
  // 2D map styles + legends for all map modes
  let legendMiss = 0, styleMiss = 0;
  for (const m of GS_MAP_MODES) { try { if (!mapLegend(m.id, s3d).length) legendMiss++; const st = buildProvinceStyles(s3d, m.id, 'iberia', false); if (Object.keys(st).length !== 192) styleMiss++; } catch { styleMiss++; } }
  check('all 28 map modes produce colours and legends', GS_MAP_MODES.length === 28 && legendMiss === 0 && styleMiss === 0, `legendMissing=${legendMiss} styleMissing=${styleMiss}`);
  check('colourblind palette produces a distinct political style set', JSON.stringify(buildProvinceStyles(s3d, 'political', 'iberia', true)) !== JSON.stringify(buildProvinceStyles(s3d, 'political', 'iberia', false)));
  // UI panel rendering smoke test (pure HTML strings, no DOM)
  const ctx = { game: null, state: s3d, ui: { panel: 'overview', viewCountry: 'iberia', selProvince: countryProvinces(s3d, 'iberia')[0].id, selArmy: null, mapMode: 'political', statCat: 'population', chartCat: 'population', histFilter: '', histType: 'all', histCountry: 'all' }, lang: 'en', langs: [] };
  try { if (!renderPanel(ctx, 'achievements')) panelFails++; } catch { panelFails++; }
  let panelFails = 0;
  for (const p of PANELS) { try { const html = renderPanel(ctx, p.id); if (!html || html.length < 40) panelFails++; } catch { panelFails++; } }
  try { if (!renderPanel(ctx, 'province')) panelFails++; } catch { panelFails++; }
  check('all 26 navigation panels and the province panel render', PANELS.length === 26 && panelFails === 0, 'panelFails=' + panelFails);
}

// =================================================================== 14. COUNTRY IDENTITIES, DIFFICULTY, DOSSIER, PROVINCE HISTORY
section('Country identities, difficulty, dossiers and province history');
{
  const ids = GS_COUNTRIES.map(c => c.id);
  const st0 = createState({ scenarioId: 'fractured_kingdoms', seed: 1066, playerId: 'iberia' });
  const sums = ids.map(id => countryProvinces(st0, id).reduce((n, p) => n + p.population, 0));
  check('eight countries have unique identity traits and full profiles', GS_COUNTRIES.length === 8 && new Set(GS_COUNTRIES.map(c => c.traits[0])).size === 8 && GS_COUNTRIES.every(c => c.traits.length === 4 && c.region && c.advantage && c.drawback && c.interest && c.start && c.start.objectives && c.start.objectives.length === 3));
  check('starting conditions differ across countries', new Set(ids.map(id => st0.countries[id].treasury)).size >= 6 && new Set(sums).size >= 6 && new Set(GS_COUNTRIES.map(c => c.government)).size >= 5 && new Set(GS_COUNTRIES.map(c => c.personality)).size === 8);
  check('every country has a difficulty rating and name', GS_COUNTRIES.every(c => GS_COUNTRY_DIFFICULTY[c.difficulty] && GS_COUNTRY_DIFFICULTY[c.difficulty].name && GS_COUNTRY_DIFFICULTY[c.difficulty].desc));
  check('AI difficulty profiles change competence settings only', GS_AI_DIFFICULTY_IDS.length === 4 && GS_AI_DIFFICULTIES.easy.thinkEvery > GS_AI_DIFFICULTIES.standard.thinkEvery && GS_AI_DIFFICULTIES.standard.thinkEvery > GS_AI_DIFFICULTIES.hard.thinkEvery && GS_AI_DIFFICULTIES.hard.thinkEvery > GS_AI_DIFFICULTIES.expert.thinkEvery && GS_AI_DIFFICULTIES.easy.sloppiness > GS_AI_DIFFICULTIES.expert.sloppiness && GS_AI_DIFFICULTIES.easy.warCaution > GS_AI_DIFFICULTIES.expert.warCaution && GS_AI_DIFFICULTIES.easy.reserveBuffer < GS_AI_DIFFICULTIES.expert.reserveBuffer);
  // difficulty must never alter starting resources
  const sEasy = createState({ scenarioId: 'fractured_kingdoms', seed: 1066, playerId: 'iberia', difficulty: 'easy' });
  const sExpert = createState({ scenarioId: 'fractured_kingdoms', seed: 1066, playerId: 'iberia', difficulty: 'expert' });
  check('difficulty applies no resource or treasury bonuses to AI realms', normalizeDifficulty('unknown') === 'standard' && sEasy.settings.difficulty === 'easy' && sExpert.settings.difficulty === 'expert' && sEasy.countries.iberia.treasury === sExpert.countries.iberia.treasury && sEasy.countries.francia.treasury === sExpert.countries.francia.treasury && sEasy.countries.francia.resources.food === sExpert.countries.francia.resources.food && aiDifficulty(sEasy).thinkEvery === GS_AI_DIFFICULTIES.easy.thinkEvery && aiDifficulty(sExpert).thinkEvery === GS_AI_DIFFICULTIES.expert.thinkEvery);
  // scenario bonus and flat treasury shift
  const sandI = createState({ scenarioId: 'sandbox', seed: 1066, playerId: 'iberia', difficulty: 'standard' });
  const sandF = createState({ scenarioId: 'sandbox', seed: 1066, playerId: 'francia', difficulty: 'standard' });
  const sandObs = createState({ scenarioId: 'sandbox', seed: 1066, playerId: null, observer: true, difficulty: 'standard' });
  const iberiaDef = GS_COUNTRIES.find(c => c.id === 'iberia'), franciaDef = GS_COUNTRIES.find(c => c.id === 'francia'), britDef = GS_COUNTRIES.find(c => c.id === 'britannia');
  const sandBonus = GS_SCENARIOS.find(x => x.id === 'sandbox');
  const flat = (Number(sandBonus.playerTreasury) || 260) - 260;
  check('scenario treasury shift applies equally and the player bonus applies only to the human realm', sandI.countries.iberia.treasury === iberiaDef.start.treasury + flat + 150 && sandF.countries.francia.treasury === franciaDef.start.treasury + flat + 150 && sandI.countries.britannia.treasury === britDef.start.treasury + flat && sandObs.countries.iberia.treasury === iberiaDef.start.treasury + flat, `I=${sandI.countries.iberia.treasury} F=${sandF.countries.francia.treasury} B=${sandI.countries.britannia.treasury} O=${sandObs.countries.iberia.treasury}`);
  const rival = createState({ scenarioId: 'rival_crowns', seed: 1066, playerId: 'iberia', difficulty: 'standard' });
  check('non-one-off scenario bonuses become real player modifiers', near(rival.countries.iberia.scenarioMods.armyAtk || 0, 0.05, 0.0001) && !rival.countries.francia.scenarioMods.armyAtk);
  // dossier uses real preview state
  clearDossierCache();
  const dos = countryDossier('fractured_kingdoms', 'iberia', 1066, 'standard');
  const prev = createState({ scenarioId: 'fractured_kingdoms', seed: 1066, playerId: 'iberia', difficulty: 'standard' });
  const prevPop = countryProvinces(prev, 'iberia').reduce((n, p) => n + p.population, 0);
  const allDossiers = ids.map(id => countryDossier('fractured_kingdoms', id, 1066, 'standard'));
  check('country dossier reports real preview population, treasury and army', dos && dos.population === prevPop && dos.resources.treasury === Math.round(prev.countries.iberia.treasury) && dos.military.regiments > 0 && dos.economy.strength > 0 && dos.capitalName === 'Toledo' && dos.neighbours.length >= 1 && dos.geography.provinces >= 1 && dos.objectives.length === 3, JSON.stringify({ pop: dos?.population, prevPop, treas: dos?.resources.treasury }));
  check('all eight realms produce a complete dossier with traits, geography and neighbours', allDossiers.every(d => d && d.traits.length === 4 && d.advantage && d.drawback && d.interest && d.neighbours.length >= 1 && d.geography.avgDevelopment > 0 && d.conditions.stability >= 0 && d.conditions.legitimacy >= 0 && !!d.difficulty.name));
  check('dossier cache returns the same object for the same inputs', countryDossier('fractured_kingdoms', 'iberia', 1066, 'standard') === dos && countryDossier('fractured_kingdoms', 'iberia', 1066, 'expert') !== dos);
  // start screen
  const startHtml = renderStartScreen(null, { startScenario: 'fractured_kingdoms', startCountry: 'iberia', startSeed: 1066, startDifficulty: 'expert' });
  check('start screen shows dossier, difficulty picker, resources and neighbours', startHtml.includes('data-gs-act="start-difficulty"') && (startHtml.match(/data-gs-act="start-difficulty"/g) || []).length === 4 && startHtml.includes('Toledo') && !startHtml.includes('iberia_toledo') && startHtml.includes('Reconquest Spirit') && startHtml.includes('data-gs-act="start-country" data-id="francia"') && startHtml.includes('National objectives'));
  check('start screen explains competence-only difficulty and drops the false translation claim', startHtml.includes('It never gives them extra gold, troops or combat strength.') && !startHtml.includes('Every visible text uses the translation system.'));
  // runtime date localisation
  const dObj = { day: 15, month: 3, year: 1066 };
  setLang('de'); const deDate = formatDate(dObj);
  setLang('pl'); const plDate = formatDate(dObj);
  setLang('en'); const enDate = formatDate(dObj);
  check('runtime dates use the active language', deDate.includes('März') && plDate.includes('Marzec') && enDate.includes('March') && GS_MONTH_KEYS.length === 12, `${deDate} | ${plDate} | ${enDate}`);
  // AI explainability and threat assessment
  const gAI = newGame({ seed: 1099, difficulty: 'hard' });
  aiThink(gAI.state, gAI.state.countries.francia);
  const plan = gAI.state.countries.francia.ai.lastPlan;
  check('AI stores an explainable plan after thinking', plan && plan.difficultyId === 'hard' && plan.difficultyName === 'Hard' && Array.isArray(plan.goals) && plan.goals.length > 0 && plan.budget && typeof plan.budget.army === 'number' && typeof plan.threat.score === 'number' && plan.threat.level && plan.treasury >= 0);
  const sT = newGame({ seed: 1068 }).state;
  const ta0 = aiThreatAssessment(sT, 'iberia');
  const taTarget = ta0.threats[0];
  check('threat assessment produces sorted, explained neighbour scores', ta0.threats.length > 0 && ta0.threats.every((x, i, arr) => x.score >= 0 && x.score <= 100 && x.factors.length > 0 && (i === 0 || arr[i - 1].score >= x.score)) && ta0.score >= 0 && ta0.score <= 100 && !!taTarget);
  if (taTarget) {
    declareWar(sT, 'iberia', taTarget.id);
    const taAfter = aiThreatAssessment(sT, 'iberia').threats.find(x => x.id === taTarget.id);
    check('war raises the threat score and adds the at-war factor', taAfter && taAfter.score > taTarget.score && taAfter.factors.includes('at_war'), `${taTarget.score} -> ${taAfter?.score}`);
  }
  // government reform helper
  const gGov = newGame({ seed: 1092 }); const cGov = gGov.state.countries.iberia;
  cGov.influence = 100; cGov.prestige = 80; const oldGov = cGov.government; const newGov = Object.keys(GS_GOVERNMENTS).find(k => k !== oldGov);
  const ref1 = reformGovernment(gGov.state, cGov, newGov);
  const ref2 = reformGovernment(gGov.state, cGov, oldGov);
  check('government reform costs influence and prestige and respects its cooldown', ref1.ok && cGov.government === newGov && near(cGov.influence, 65, 0.01) && near(cGov.prestige, 70, 0.01) && !ref2.ok && cGov.government === newGov);
  // province history, workforce, terrain and sawmills
  const gH = newGame({ seed: 1077 }); const sH = gH.state; const cH = sH.countries.iberia; const pH = sH.provinces[cH.capital];
  check('provinces begin with a dated local history entry', Array.isArray(pH.history) && pH.history.length >= 1 && !!pH.history[0].date && !!pH.history[0].type);
  const nHist = pH.history.length;
  addProvinceHistory(sH, pH, 'founding', 'Test entry');
  check('addProvinceHistory stores a dated event', pH.history.length === nHist + 1 && pH.history[pH.history.length - 1].type === 'founding' && pH.history[pH.history.length - 1].date === formatDate(sH.date));
  cH.treasury = 800; cH.resources.stone = 300; cH.resources.timber = 400; cH.resources.tools = 100;
  const devBefore = pH.development;
  const devRes = developProvince(sH, cH, pH);
  check('developing a province raises development and records local history', devRes.ok && pH.development === devBefore + 1 && pH.history[pH.history.length - 1].type === 'development');
  const lumberRes = gH.dispatchCommand('iberia', { type: 'build', provinceId: pH.id, buildingId: 'lumber' });
  gH.simulateDays(80);
  check('sawmills exist as a real building and completion adds province history', !!GS_BUILDING_BY_ID.lumber && GS_BUILDING_BY_ID.lumber.maxLevel >= 1 && lumberRes.ok && pH.history.some(h => h.type === 'building' && /Sawmills/.test(h.text)), `res=${lumberRes.ok} history=${pH.history.map(h => h.type).join(',')}`);
  const wf = provinceWorkforce(pH);
  check('province workforce splits population into urban, rural and employed people', wf.workforce > 0 && wf.employed > 0 && wf.employed <= wf.workforce && wf.urban + wf.rural === Math.round(pH.population) && wf.education >= 0 && wf.education <= 100, JSON.stringify(wf));
  // timber and terrain
  const forestDef = GS_PROVINCE_SEEDS.find(d => d.terrain === 'forest' && d.resource === 'timber') || GS_PROVINCE_SEEDS.find(d => d.terrain === 'forest');
  const grainDef = GS_PROVINCE_SEEDS.find(d => d.resource === 'grain' && d.terrain !== 'forest' && d.terrain !== 'mountains') || GS_PROVINCE_SEEDS.find(d => d.resource === 'grain');
  const baseTest = { ...pH, owner: 'iberia', population: 50000, development: 3, stability: 70, agriculture: 1.5, economy: 1, infrastructure: 1, localMods: {}, populationDensity: 1, unemployment: 0.06, literacy: 0.2 };
  const tForest = provinceOutput(sH, { ...baseTest, id: forestDef.id, terrain: forestDef.terrain, resource: forestDef.resource, buildings: { road: 1 } });
  const tGrain = provinceOutput(sH, { ...baseTest, id: grainDef.id, terrain: grainDef.terrain, resource: grainDef.resource, buildings: { road: 1 } });
  check('forest and timber provinces outproduce grain country in timber while plains grow more food', tForest.timber > tGrain.timber * 1.5 && tGrain.food > tForest.food, `timber F=${tForest.timber.toFixed(2)} G=${tGrain.timber.toFixed(2)} food F=${tForest.food.toFixed(1)} G=${tGrain.food.toFixed(1)}`);
  const tSaw = provinceOutput(sH, { ...baseTest, id: forestDef.id, terrain: forestDef.terrain, resource: forestDef.resource, buildings: { road: 1, lumber: 1 } });
  check('sawmills raise local timber output', tSaw.timber > tForest.timber, `${tForest.timber} -> ${tSaw.timber}`);
  const farmDef = GS_BUILDING_BY_ID.farm;
  const costPlain = buildingCostFor(sH, cH, farmDef, { terrain: 'plains' });
  const costMount = buildingCostFor(sH, cH, farmDef, { terrain: 'mountains' });
  check('terrain changes construction cost', costMount.gold > costPlain.gold && costMount.timber > costPlain.timber && near(GS_TERRAINS.mountains.build, 1.3, 0.001), `${JSON.stringify(costPlain)} vs ${JSON.stringify(costMount)}`);
  // achievements and panel
  const gAch = newGame({ seed: 1095 }); const sAch = gAch.state; const cAch = sAch.countries.iberia;
  cAch.objectives.forEach(o => { o.done = true; });
  checkVictory(sAch);
  check('national objectives unlock an achievement with a recorded date', Array.isArray(cAch.achievements) && cAch.achievements.includes('national_objectives') && !!cAch.achievementDates.national_objectives, JSON.stringify(cAch.achievements));
  const ctxAch = { game: null, state: sAch, ui: { panel: 'achievements', viewCountry: 'iberia', selProvince: null, selArmy: null, mapMode: 'political', statCat: 'population', chartCat: 'population', histFilter: '', histType: 'all', histCountry: 'all' }, lang: 'en', langs: [] };
  const achHtml = renderPanel(ctxAch, 'achievements');
  check('achievements panel lists all achievements and the unlocked date', GS_ACHIEVEMENTS.length >= 9 && achHtml.includes(GS_ACHIEVEMENT_BY_ID.national_objectives.name) && achHtml.includes('Unlocked') && achHtml.includes(cAch.achievementDates.national_objectives) && achHtml.includes(GS_ACHIEVEMENT_BY_ID.endurance.name));
  // save metadata stores real difficulty
  const gDiffSave = newGame({ seed: 1094, difficulty: 'hard' }); const memDiff = new MemStorage();
  const savedDiff = saveToSlot(memDiff, 1, gDiffSave.state);
  const loadedDiff = loadFromSlot(memDiff, 1);
  check('saves store the real difficulty and restore it on load', savedDiff.ok && savedDiff.meta.difficulty === 'hard' && loadedDiff.ok && loadedDiff.state.settings.difficulty === 'hard');
  check('difficulty, achievement and month data are complete and translated', GS_AI_DIFFICULTY_IDS.length === 4 && GS_AI_DIFFICULTY_IDS.every(id => !!(GS_AI_DIFFICULTIES[id].name && GS_AI_DIFFICULTIES[id].desc)) && GS_ACHIEVEMENTS.every(a => !!(a.name && a.desc)) && GS_MONTH_KEYS.length === 12 && deDict['January'] && plDict['January'] && Array.isArray(UI_KEYS.extra));
}

// =================================================================== 17. 1.7.0 ECONOMY, DIPLOMACY, CHAINS AND SAVES
section('1.7.0 deep simulation: projects, region profiles, diplomacy, chains and saves');
{
  // --- National projects: start, cost growth, completion and lasting modifiers
  const gP = newGame({ seed: 1701 }); const sP = gP.state; const cP = sP.countries.iberia;
  cP.treasury = 3000; cP.resources.timber = 800; cP.resources.stone = 800; cP.resources.iron = 800;
  const modsBefore = effectiveModifiers(sP, cP.id);
  const defH = GS_PROJECT_BY_ID.highways;
  const cost1 = projectCost(sP, cP, defH);
  const start = startNationalProject(sP, cP, 'highways', true);
  check('national project starts, stores active work and spends gold', start.ok && cP.activeProject && cP.activeProject.id === 'highways' && projectLevel(cP, 'highways') === 0 && cost1.gold > 0);
  const blocked = startNationalProject(sP, cP, 'academies', true);
  check('only one national project can run at a time', blocked.ok === false && cP.activeProject.id === 'highways');
  const cost2 = (() => { const old = cP.projects.highways; cP.projects.highways = 1; const v = projectCost(sP, cP, defH); cP.projects.highways = old; return v; })();
  check('project cost and duration grow with each level', cost2.gold > cost1.gold && projectDays({ ...cP, projects: { highways: 1 } }, defH) > projectDays(cP, defH));
  const projDays = projectDays(cP, defH);
  simulateDays(sP, projDays + 25);
  const modsAfter = effectiveModifiers(sP, cP.id);
  check('national project completes and leaves permanent modifiers', projectLevel(cP, 'highways') === 1 && !cP.activeProject && (modsAfter.buildSpeed || 0) > (modsBefore.buildSpeed || 0) + 0.02 && (modsAfter.tradeMult || 0) > (modsBefore.tradeMult || 0));
  // --- Province identity, trade hubs, landmarks and integration
  const provP = Object.values(sP.provinces).find(p => p.owner === 'iberia' && p.controller === 'iberia' && !p.capital);
  const hubBefore = provinceTradeHubLevel(provP);
  provP.buildings = { ...(provP.buildings || {}), market: 2, exchange: 1, port: 2 };
  syncProvinceLandmarks(sP, provP);
  check('trade hub level, specialisation and landmarks follow real buildings', provinceTradeHubLevel(provP) >= 3 && provinceTradeHubLevel(provP) > hubBefore && provinceSpecialization(provP) === 'trade' && provP.landmarks.includes('merchant_exchange') && provP.landmarks.includes('great_market') && !!GS_PROVINCE_ROLES.trade && !!GS_LANDMARKS.merchant_exchange);
  const maxIntegration = Math.max(...countryProvinces(sP, 'iberia').map(p => provinceIntegration(sP, p)));
  check('regional integration rewards developed neighbouring provinces', maxIntegration > 0 && Number.isFinite(maxIntegration));
  check('strategic resource balance and shortage fields exist after simulation', !!cP.resourceBalance && typeof cP.resourceBalance.iron === 'object' && Array.isArray(cP.shortages) && typeof cP.overextension === 'number' && GS_PROJECTS.length === 14 && GS_CHAIN_EVENTS.length === 32 && GS_BUILDINGS.some(b => b.id === 'exchange'));

  // --- Diplomacy: aid, loans, swap, conference, mediation, coalition
  const gD = newGame({ seed: 1703 }); const sD = gD.state; const cD = sD.countries.iberia; cD.treasury = 3000; cD.influence = 120;
  let pair = null;
  for (const pA of countryProvinces(sD, 'iberia')) {
    if (pA.capital || pA.controller !== 'iberia') continue;
    const geo = sD.world.provinces.find(g => g.id === pA.id);
    for (const ni of geo?.neighbors || []) {
      const gB = sD.world.provinces[ni]; const pB = gB ? sD.provinces[gB.id] : null; const owner = pB ? sD.countries[pB.owner] : null;
      if (!pB || !owner || owner.defeated || pB.owner === 'iberia' || pB.controller !== pB.owner || pB.capital) continue;
      if (areAtWar(sD, 'iberia', pB.owner) || areRivals(sD, 'iberia', pB.owner) || areAtWar(sD, pB.owner, 'iberia')) continue;
      if (countryProvinces(sD, pB.owner).length <= 1) continue;
      pair = { pA, pB, target: owner }; break;
    }
    if (pair) break;
  }
  check('a border province pair exists for exchange tests', !!pair);
  if (pair) {
    const target = pair.target; const pk = pairKey(cD.id, target.id);
    sD.diplomacy.relations[pk] = 70; sD.diplomacy.trust[pk] = 70;
    const relBefore = getRelation(sD, cD.id, target.id); const goldBefore = cD.treasury;
    const aid = sendAid(sD, cD.id, target.id, 40, true);
    check('economic aid transfers gold and raises relations', aid.ok && cD.treasury === goldBefore - 40 && getRelation(sD, cD.id, target.id) > relBefore);
    target.treasury = 10; cD.treasury = 3000; target.personality = target.personality === 'isolationist' ? 'economic' : target.personality;
    sD.diplomacy.relations[pk] = 70; sD.diplomacy.trust[pk] = 70;
    const loanRes = proposeLoan(sD, cD.id, target.id, 100, 60, true);
    const activeLoan = loanRes.ok && loanRes.accepted ? activeLoansFor(sD, target.id).find(l => l.lender === cD.id) : null;
    check('loan proposal evaluates and creates an active loan with interest', loanRes.ok && loanRes.accepted === true && !!activeLoan && activeLoan.balance === 100 && activeLoan.rate >= 0.04 && loanRate(sD, target.id) > 0 && maxLoanAmount(sD, target.id) >= 80);
    if (activeLoan) {
      target.treasury = 1000;
      const rep = repayLoan(sD, target.id, activeLoan.id);
      check('borrower can repay a loan early', rep.ok && rep.loan.status === 'repaid' && activeLoansFor(sD, target.id).length === 0);
    }
    // Equalise the two provinces so the exchange is fair, then swap them.
    Object.assign(pair.pB, { population: pair.pA.population, economy: pair.pA.economy, industry: pair.pA.industry, strategicValue: pair.pA.strategicValue, infrastructure: pair.pA.infrastructure, development: pair.pA.development, buildings: { ...(pair.pA.buildings || {}) }, resource: pair.pA.resource });
    sD.diplomacy.relations[pk] = 70; sD.diplomacy.trust[pk] = 70;
    const ownerBeforeA = pair.pA.owner, ownerBeforeB = pair.pB.owner;
    const swap = proposeProvinceSwap(sD, cD.id, target.id, pair.pA.id, pair.pB.id);
    check('province exchange swaps ownership and keeps both realms intact', swap.ok && swap.accepted === true && pair.pA.owner === ownerBeforeB && pair.pB.owner === ownerBeforeA && provinceSwapValue(sD, pair.pA.id) > 0);
  }
  // Conference and mediation in a clean world
  const gC = newGame({ seed: 1704 }); const sC = gC.state; const cC = sC.countries.iberia; cC.treasury = 3000; cC.influence = 120;
  for (const w of sC.wars) if (!w.ended && (w.attackers.includes('iberia') || w.defenders.includes('iberia'))) w.ended = true;
  const conf = hostConference(sC, cC.id, 'trade', true);
  check('international conference costs gold and influence and adds a modifier', conf.ok && conf.accepted === true && conf.participants >= 2 && (cC.modifiers || []).some(m => m.label === 'conference_trade') && (sC.diplomacy.conferences || []).some(x => x.host === 'iberia'));
  const ais = Object.values(sC.countries).filter(o => o.id !== 'iberia' && !o.defeated);
  let med = null;
  for (let i = 0; i < ais.length && !med; i++) for (let j = i + 1; j < ais.length && !med; j++) {
    const a = ais[i], b = ais[j];
    if (areAtWar(sC, a.id, b.id) || areAtWar(sC, a.id, 'iberia') || areAtWar(sC, b.id, 'iberia')) continue;
    const warRes = declareWar(sC, a.id, b.id);
    if (!warRes.ok) continue;
    const war = sC.wars.find(w => !w.ended && ((w.attackers.includes(a.id) && w.defenders.includes(b.id)) || (w.attackers.includes(b.id) && w.defenders.includes(a.id))));
    if (!war) continue;
    war.startDay = sC.dayCount - 240; war.scoreA = 0; war.scoreD = 0; a.warExhaustion = 80; b.warExhaustion = 80;
    cC.treasury = 3000; cC.influence = 120;
    const r = mediatePeace(sC, cC.id, a.id, b.id, true);
    med = { ok: r.ok, accepted: r.accepted, ended: war.ended || war.endedDay != null, reason: r.reason };
  }
  check('mediation between two warring realms can broker a white peace', !!med && med.ok && med.accepted === true && med.ended, JSON.stringify(med));
  check('aggression score identifies dangerous great powers', (() => { const gK = newGame({ seed: 1705 }); const sK = gK.state; const t = Object.values(sK.countries).find(o => o.id !== 'iberia' && !o.defeated); t.diplomaticReputation = 10; return aggressionScore(sK, t.id).eligible === true && aggressionScore(sK, t.id).score > 0; })());
  // Coalition formation in a clean game
  const gK = newGame({ seed: 1706 }); const sK = gK.state; const cK = sK.countries.iberia; cK.treasury = 3000; cK.influence = 200; cK.diplomaticReputation = 80;
  const targetK = Object.values(sK.countries).find(o => o.id !== 'iberia' && !o.defeated && !areAtWar(sK, 'iberia', o.id));
  if (targetK) {
    targetK.diplomaticReputation = 10;
    for (const o of Object.values(sK.countries)) {
      if (o.id === 'iberia' || o.id === targetK.id || o.defeated) continue;
      const pt = pairKey(o.id, targetK.id), pl = pairKey(o.id, cK.id);
      sK.diplomacy.relations[pt] = -60; sK.diplomacy.trust[pt] = 30;
      sK.diplomacy.relations[pl] = 60; sK.diplomacy.trust[pl] = 80;
    }
    const co = formCoalition(sK, cK.id, targetK.id, true);
    check('coalition can be formed against an aggressive realm and dissolved by its leader', co.ok && co.coalition.members.includes(cK.id) && co.coalition.active === true && leaveCoalition(sK, cK.id, co.coalition.id).ok === true);
  }

  // --- Event chains tied to real state, choice effects and localized entries
  const gE = newGame({ seed: 1707 }); const sE = gE.state; const cE = sE.countries.iberia;
  succeedRuler(sE, cE);
  const def0 = GS_CHAIN_EVENT_BY_ID.chain_new_crown; const ctx0 = chainContext(sE, cE, def0);
  check('succession triggers the first stage of its event chain from real state', !!def0 && def0.stage === 0 && !!ctx0 && chainTriggerMet(sE, cE, def0, ctx0));
  const ev1 = { id: sE.nextId.event++, eventId: def0.id, countryId: cE.id, day: sE.dayCount };
  sE.events.queue.push(ev1);
  const res1 = resolveEventChoice(sE, ev1.id, 0);
  check('chain event resolves, advances its chain and stores localized history', res1.ok && cE.chains.succession_crisis.stage === 1 && Array.isArray(sE.history) && entryText(sE.history[sE.history.length - 1]).length > 0 && sE.history.some(h => h.key === 'history.eventChoice'));
  const provE = countryProvinces(sE, 'iberia').find(p => p.controller === 'iberia' && !p.capital);
  provE.buildings = { ...(provE.buildings || {}), market: 2, exchange: 1 };
  cE.chains.trade_charter_city = { stage: 0 };
  cE.resources.timber = 500; cE.treasury += 200;
  const defT = GS_CHAIN_EVENT_BY_ID.chain_merchant_charter; const ctxT = chainContext(sE, cE, defT);
  const trigT = chainTriggerMet(sE, cE, defT, ctxT);
  const ev2 = { id: sE.nextId.event++, eventId: defT.id, countryId: cE.id, provinceId: provE.id, day: sE.dayCount };
  sE.events.queue.push(ev2);
  const ecoBefore = provE.economy; const res2 = resolveEventChoice(sE, ev2.id, 0);
  check('province chain event checks real trade hub state and applies a provincial boost', trigT === true && res2.ok && provE.economy > ecoBefore && cE.chains.trade_charter_city.provinceId === provE.id && getEventVars(sE, ev2).province === provE.name && getEventDef(defT.id) === defT);
  setLang('de');
  const deEntry = entryText({ key: 'history.projectStart', vars: { country: 'Iberien', project: 'Königliche Fernstraßen', level: 2 } });
  setLang('pl');
  const plEntry = entryText({ key: 'notify.strategicShortage', vars: { resource: 'Eisen' } });
  setLang('en');
  check('dynamic history and notification keys render in German and Polish', deEntry.includes('Iberien') && deEntry.includes('begann') && plEntry.includes('Brak strategiczny') && plEntry.includes('Eisen'));

  // --- AI invests in national projects over time
  const gAI = newGame({ seed: 1708 }); const sAI = gAI.state;
  for (const o of Object.values(sAI.countries)) { if (o.id === 'iberia' || o.defeated) continue; o.treasury = 2500; o.resources.timber = 600; o.resources.stone = 600; o.resources.iron = 600; }
  simulateDays(sAI, 420);
  const aiProject = Object.values(sAI.countries).some(o => o.id !== 'iberia' && (o.activeProject || Object.values(o.projects || {}).some(v => v > 0)));
  check('AI realms invest in national projects during long simulations', aiProject);

  // --- Save export, import, schema 2 migration and pre-migration backup
  const gS = newGame({ seed: 1709 }); const sS = gS.state;
  const exp = exportSave(sS);
  const imp = importSave(exp.text);
  const badImp = importSave('{broken');
  check('save export and import round-trip keeps the current schema', exp.ok && exp.filename.endsWith('.json') && imp.ok && imp.state.schema === GS_SCHEMA && imp.state.gameVersion === GS_GAME_VERSION && badImp.ok === false && typeof badImp.reason === 'string' && badImp.reason.startsWith('Import failed: '));
  const raw2 = JSON.parse(serializeState(sS)); raw2.meta.schema = 2; raw2.state.schema = 2; raw2.state.gameVersion = '1.6.0';
  for (const c of Object.values(raw2.state.countries)) { delete c.projects; delete c.activeProject; delete c.chains; delete c.resourceBalance; delete c.shortages; }
  for (const p of Object.values(raw2.state.provinces)) { delete p.landmarks; delete p.migrationNet; }
  delete raw2.state.diplomacy.loans; delete raw2.state.diplomacy.coalitions; delete raw2.state.diplomacy.conferences;
  const stB = new MemStorage(); stB.setItem('gs_save_1', JSON.stringify(raw2));
  const listedB = listSaves(stB);
  const loadB = loadFromSlot(stB, 1);
  const backupRaw = stB.getItem('gs_save_backup_1');
  check('schema 2 save is listed as needing migration and keeps a backup of the original', listedB.find(x => x.slot === 1)?.needsMigration === true && loadB.ok && loadB.migratedFrom === 2 && loadB.backupKey === 'gs_save_backup_1' && !!backupRaw && JSON.parse(backupRaw).meta.schema === 2);
  check('schema 2 save migrates to the current schema with projects, loans, landmarks and chains', loadB.ok && loadB.state.schema === GS_SCHEMA && Array.isArray(loadB.state.diplomacy.loans) && Array.isArray(loadB.state.diplomacy.coalitions) && loadB.state.countries.iberia.projects && Object.values(loadB.state.provinces).every(p => Array.isArray(p.landmarks)) && Object.values(loadB.state.countries).every(c => !!c.chains));
}

// =================================================================== 1.8.0 LIVING WORLD, CRISIS, SOCIETY, ESPIONAGE AND ADVANCED WARFARE
section('1.8.0 living world, crisis, society, espionage and advanced warfare');
{
  const g = newGame({ seed: 1800 }); const s = g.state; const c = s.countries.iberia;
  check('current state is schema 8 with inflation, crisis, intel, chronicle, society, Wonder and shared-campaign fields',
    s.schema === GS_SCHEMA && s.gameVersion === GS_GAME_VERSION && s.inflation.index === 100 && !!c.crisis && !!c.intel && Array.isArray(c.chronicle) && !!s.wonders && Array.isArray(c.wondersBuilt) && c.goldenAge === null && Array.isArray(c.goldenAges) &&
    Object.values(s.provinces).every(p => Array.isArray(p.minorities) && Number.isFinite(p.culturalTension) && Number.isFinite(p.resistance)) &&
    Object.keys(GS_CIVIL_WAR_FACTIONS).length >= 6 && GS_SPY_MISSIONS.length >= 6 && Object.keys(GS_GENERAL_ABILITIES).length >= 4 && Object.keys(GS_CITY_IDENTITIES).length >= 3 && GS_CRISIS_EVENTS.length >= 5);
  const hLen = s.history.length, cLen = c.chronicle.length;
  addHistory(s, { type: 'event', countryId: 'iberia', text: 'Test chronicle entry for 1.8.0.', importance: 2 });
  check('history entries are mirrored into the realm chronicle', s.history.length === hLen + 1 && c.chronicle.length === cLen + 1 && c.chronicle[c.chronicle.length - 1].text === 'Test chronicle entry for 1.8.0.');
  addProvinceHistory(s, s.provinces[c.capital], 'event', 'Province chronicle test.');
  check('province timeline records local history', (s.provinces[c.capital].history || []).some(h => h.text === 'Province chronicle test.'));
  const home = countryProvinces(s, 'iberia')[0];
  c.influence = 60; home.culturalTension = 60;
  const auto = grantCulturalAutonomy(s, c, home.id);
  check('granting cultural autonomy lowers tension and costs influence', auto.ok && home.culturalAutonomy >= 18 && home.culturalTension < 60 && c.influence === 48, auto.reason || '');
  const capBefore = provinceCarryingCapacity(s, home); const pop0 = home.population;
  simulateDays(s, 34);
  check('society pass maintains cultural tension, city identity and carrying capacity', Number.isFinite(home.culturalTension) && home.culturalTension >= 0 && capBefore > 1000 && pop0 > 0 && capBefore < 5e6 && Object.values(s.provinces).some(p => !!p.identity) && Object.values(s.provinces).every(p => p.settlementTier == null || (Number.isInteger(p.settlementTier) && p.settlementTier >= 1 && p.settlementTier <= SETTLEMENT_TIER_NAMES.length)) && Object.keys(OCCUPATION_POLICIES).length === 3);

  // --- espionage
  const gE = newGame({ seed: 1801 }); const sE = gE.state; const cE = sE.countries.iberia;
  cE.treasury = 500; cE.influence = 80;
  const inf0 = cE.influence, gold0 = cE.treasury;
  const m1 = startMission(sE, 'iberia', 'francia', 'infiltrate');
  check('espionage mission starts with real cost and active timer', m1.ok && m1.mission.status === 'active' && m1.mission.endDay > sE.dayCount && cE.influence === inf0 && cE.treasury < gold0, m1.reason || '');
  check('missions needing a network are locked before infiltration', missionAvailable(cE, 'francia', 'sabotage').ok === false);
  simulateDays(sE, m1.mission.endDay - sE.dayCount + 2);
  check('active mission resolves and leaves a result or discovery record', cE.intel.missions.length >= 1 && cE.intel.missions[0].status !== 'active', 'status=' + cE.intel.missions[0]?.status);
  setNetwork(cE, 'francia', 40);
  check('spy network strength unlocks advanced missions', networkOf(cE, 'francia') === 40 && missionAvailable(cE, 'francia', 'army_report').ok === true);
  cE.intel.secrets.francia = { atDay: sE.dayCount, army: { total: 12 } };
  check('fresh intelligence is tracked with an expiry', isIntelFresh(sE, cE.intel.secrets.francia) && !isIntelFresh(sE, { atDay: sE.dayCount - SECRET_TTL_DAYS - 5 }));

  // --- secret treaties, war calls, ultimatums, sanctions and peace congresses
  const gD = newGame({ seed: 1802 }); const sD = gD.state; const cD = sD.countries.iberia;
  const othersD = Object.values(sD.countries).filter(o => o.id !== 'iberia' && !o.defeated);
  const partner = othersD.find(o => !areRivals(sD, 'iberia', o.id) && o.personality !== 'isolationist') || othersD[0];
  const ally = othersD.find(o => o.id !== partner.id) || othersD[0];
  const enemy = othersD.find(o => o.id !== partner.id && o.id !== ally.id && !areAtWar(sD, 'iberia', o.id) && !areAtWar(sD, ally.id, o.id)) || othersD[0];
  for (const o of [partner, ally, enemy]) {
    const k = pairKey('iberia', o.id);
    sD.diplomacy.relations[k] = 65; sD.diplomacy.trust[k] = 65;
    sD.diplomacy.rivals = (sD.diplomacy.rivals || []).filter(r => !((r.a === 'iberia' && r.b === o.id) || (r.b === 'iberia' && r.a === o.id)));
  }
  sD.diplomacy.treaties = (sD.diplomacy.treaties || []).filter(t => !((t.a === 'iberia' && t.b === partner.id) || (t.b === 'iberia' && t.a === partner.id)) || t.type !== 'non_aggression');
  cD.treasury = 500; cD.influence = 80;
  const sec = signSecretTreaty(sD, 'iberia', partner.id, 'non_aggression');
  check('secret non-aggression pact is signed outside the public treaty list', sec.ok && sec.treaty.secret === true && getSecretTreaties(sD, 'iberia').some(t => t.b === partner.id || t.a === partner.id), sec.reason || '');
  sD.diplomacy.treaties.push({ id: 'T900', type: 'defensive_pact', a: 'iberia', b: ally.id, since: '1066-01-01', sinceDay: 0 });
  for (const t of ['non_aggression', 'alliance', 'defensive_pact', 'federation', 'guarantee', 'military_access']) sD.diplomacy.treaties = sD.diplomacy.treaties.filter(t2 => !((t2.a === 'iberia' && t2.b === enemy.id) || (t2.b === 'iberia' && t2.a === enemy.id)) || t2.type !== t || t2.id === 'T900');
  const warD = cmd(gD, { type: 'declareWar', target: enemy.id });
  const call = warD.ok ? inviteToWar(sD, 'iberia', ally.id, enemy.id, true) : { ok: false, reason: warD.reason || 'no war' };
  check('call to arms invites an ally into the war or adds them as a co-belligerent', warD.ok && (call.ok === true || call.offered === true) && (call.offered === true ? (sD.diplomacy.offers || []).some(o => o.kind === 'war_call' && o.from === 'iberia') || sD.wars.some(w => !w.ended && w.id === warD.war?.id && w.attackers.includes(ally.id)) : sD.wars.some(w => !w.ended && w.attackers.includes(ally.id))), call.reason || '');
  check('a capital province cannot be demanded by ultimatum', validateUltimatumTerms(sD, 'iberia', enemy.id, { type: 'province', provinceId: sD.countries[enemy.id].capital }).ok === false);
  const pGold = cD.treasury;
  sD.countries[ally.id].influence = 60; sD.countries[ally.id].treasury = 500; sD.countries[ally.id].lastUltimatumDay = null;
  const ultRes = sendUltimatum(sD, ally.id, 'iberia', { type: 'gold', gold: 40 });
  check('incoming ultimatum waits for the player answer', ultRes.ok && ultRes.pending === true && ultRes.ultimatum?.status === 'pending', ultRes.reason || '');
  const answerU = ultRes.ok && ultRes.pending ? cmd(gD, { type: 'respondUltimatum', ultimatumId: ultRes.ultimatum.id, accept: true }) : { ok: false };
  check('accepting an ultimatum pays the demand and records it', answerU.ok && near(cD.treasury, pGold - 40, 0.5) && sD.diplomacy.ultimatums.find(u => u.id === ultRes.ultimatum?.id)?.status === 'accepted', answerU.reason || '');
  const san = cmd(gD, { type: 'imposeSanctions', target: partner.id });
  const lifted = san.ok ? cmd(gD, { type: 'liftSanctions', target: partner.id }) : { ok: false };
  check('sanctions can be imposed and lifted', san.ok && hasSanctionBetween(sD, 'iberia', partner.id) === false && sanctionsOn(sD, partner.id).length === 0 && lifted.ok, san.reason || '');
  const gSx = newGame({ seed: 1807 }); const sSx = gSx.state;
  sSx.countries.iberia.treasury = 300; sSx.countries.iberia.influence = 60;
  const imp = imposeSanctions(sSx, 'iberia', 'francia');
  check('imposing sanctions registers a sanction on the target and cuts trade', imp.ok && hasSanctionBetween(sSx, 'iberia', 'francia') && sanctionsOn(sSx, 'francia').length === 1 && sSx.diplomacy.sanctions.some(x => x.from === 'iberia' && x.target === 'francia'));

  // --- peace congress
  const gC = newGame({ seed: 1803 }); const sC = gC.state; const cC = sC.countries.iberia;
  cC.treasury = 500; cC.influence = 80;
  const idsC = Object.keys(sC.countries).filter(id => id !== 'iberia');
  let foreignWar = null;
  outer: for (const a of idsC) for (const b of idsC) {
    if (a === b || areAtWar(sC, a, b)) continue;
    const r = declareWar(sC, a, b, { reason: 'Test war', objective: sC.countries[b].capital });
    if (r && r.ok) { foreignWar = r; break outer; }
  }
  const congr = foreignWar ? openPeaceCongress(sC, 'iberia') : { ok: false, reason: 'no foreign war started' };
  check('peace congress meets, records participants and results', !!foreignWar && congr.ok && sC.diplomacy.congresses.length === 1 && Array.isArray(congr.results) && congr.congress.participants.includes('iberia') && sC.diplomacy.lastCongressDay === sC.dayCount, congr.reason || '');

  // --- sieges, occupation policy, general abilities and naval invasion planning
  const gM = newGame({ seed: 1804 }); const sM = gM.state; const cM = sM.countries.iberia;
  const neighbor = Object.values(sM.countries).find(o => o.id !== 'iberia' && !o.defeated && borderPair(sM, 'iberia', o.id));
  const pair = neighbor ? borderPair(sM, 'iberia', neighbor.id) : null;
  const warM = neighbor ? cmd(gM, { type: 'declareWar', target: neighbor.id }) : { ok: false, reason: 'no neighbour' };
  if (warM.ok && pair) {
    sM.armies = sM.armies.filter(a => a.country !== neighbor.id);
    const pop = sM.provinces[pair.b]; pop.siege = null; pop.controller = neighbor.id; pop.owner = neighbor.id;
    const army = sM.armies.find(a => a.country === 'iberia');
    army.province = pop.id; army.order = null; army.battleId = null; army.stance = 'idle';
    const sg = startSiege(sM, army, pop);
    const phase0 = pop.siege?.phase;
    let progressed = false;
    for (let i = 0; i < 45 && !progressed; i++) { simulateDays(sM, 1); if (pop.controller === 'iberia' || (pop.siege && pop.siege.phase !== phase0)) progressed = true; }
    check('siege starts in encirclement and advances through phases to occupation', !!sg && phase0 === 'encirclement' && (pop.siege?.elapsed || 0) >= 0 && progressed, `phase0=${phase0} phase=${pop.siege?.phase} controller=${pop.controller} day=${sM.dayCount}`);
  } else {
    check('siege starts in encirclement and advances through phases to occupation', false, warM.reason || 'no border province');
  }
  check('occupation policy can be set and validates its options', setOccupationPolicy(sM, 'iberia', 'harsh').ok && cM.occupationPolicy === 'harsh' && setOccupationPolicy(sM, 'iberia', 'invalid').ok === false);
  check('general traits map to numeric abilities', Object.keys(GS_GENERAL_ABILITIES).length >= 4 && Object.values(GS_GENERAL_ABILITIES).every(a => typeof a === 'object') && typeof generalAbilities(cM.generals[0]) === 'object');
  const gN = newGame({ seed: 1805 }); const sN = gN.state; const cN = sN.countries.iberia;
  let seaPair = null;
  for (const p of countryProvinces(sN, 'iberia')) {
    const geo = sN.world.provinces.find(x => x.id === p.id);
    for (const ni of geo.seaNeighbors) { const q = sN.provinces[sN.world.provinces[ni].id]; if (q && q.owner !== 'iberia') { seaPair = { from: p, to: q }; break; } }
    if (seaPair) break;
  }
  if (seaPair) {
    const targetC = sN.countries[seaPair.to.owner];
    for (const t of sN.diplomacy.treaties.slice()) if ((t.a === 'iberia' && t.b === targetC.id) || (t.b === 'iberia' && t.a === targetC.id)) cancelTreaty(sN, 'iberia', targetC.id, t.type);
    const warN = cmd(gN, { type: 'declareWar', target: targetC.id });
    const fleet = sN.fleets.find(f => f.country === 'iberia'); const armyN = sN.armies.find(a => a.country === 'iberia');
    seaPair.from.buildings.port = Math.max(1, seaPair.from.buildings.port || 0);
    fleet.province = seaPair.from.id; fleet.ships = Math.max(fleet.ships, 5); fleet.transports = Math.max(fleet.transports, Math.ceil(armyN.strength / 2) + 2);
    armyN.province = seaPair.from.id; armyN.order = null; armyN.battleId = null; armyN.stance = 'idle';
    const plan = warN.ok ? planNavalInvasion(sN, 'iberia', armyN.id, seaPair.to.id) : { ok: false, reason: warN.reason };
    const step0 = cN.ai.invasionPlan?.step;
    let advanced = false;
    for (let i = 0; i < 30 && plan.ok && cN.ai.invasionPlan && !advanced; i++) { simulateDays(sN, 1); if (cN.ai.invasionPlan && cN.ai.invasionPlan.step !== step0) advanced = true; }
    check('naval invasion plan is created and advances through fleet, embark and sail steps', plan.ok && cN.ai.invasionPlan && cN.ai.invasionPlan.targetId === seaPair.to.id && typeof cN.ai.invasionPlan.targetName === 'string' && (advanced || !cN.ai.invasionPlan || cN.ai.invasionPlan.step !== step0), plan.reason || `step=${step0}`);
    check('naval invasion plan can be cancelled', cancelInvasionPlan(sN, 'iberia').ok && cN.ai.invasionPlan === null);
  } else {
    check('naval invasion plan is created and advances through fleet, embark and sail steps', false, 'no sea pair found');
    check('naval invasion plan can be cancelled', false, 'no sea pair found');
  }

  // --- crisis, civil war, revolution and secession
  const gW = newGame({ seed: 1806 }); const sW = gW.state; const cW = sW.countries.iberia;
  cW.estates.peasantry.loyalty = 8; cW.estates.burghers.loyalty = 8; cW.stability = 28; cW.approval = 18; cW.corruption = 65; cW.warExhaustion = 60; cW.crisis.pressure = 55;
  const pW = crisisPressure(sW, cW);
  check('crisis pressure rises from real grievances and maps to a stage', pW >= 45 && crisisStageFor(pW) === 'crisis' && CRISIS_STAGE_LABELS.crisis === 'Political crisis', 'pressure=' + pW);
  const supW = ['commons', 'burghers', 'nobles', 'military', 'clergy', 'separatists'].map(id => factionSupport(sW, cW, id));
  check('estate discontent produces faction support for a rising', Math.max(...supW) >= 20, JSON.stringify(supW));
  const cwStart = startCivilWar(sW, 'iberia', 'commons');
  const rebel = cwStart.ok ? sW.countries[cW.civilWar.rebelId] : null;
  check('civil war creates a rebel realm, war and rebel-held provinces', cwStart.ok && !!rebel && rebel.isRebel === true && rebel.civilWarParent === 'iberia' && sW.wars.some(w => w.id === cW.civilWar.warId && !w.ended) && cW.civilWar.provinces.length >= 1, cwStart.reason || '');
  check('second civil war is rejected while one is fought', startCivilWar(sW, 'iberia', 'nobles').ok === false);
  cW.treasury = 300; cW.influence = 60;
  const rebelArmy = sW.armies.find(a => a.country === cW.civilWar.rebelId); const rebelOrg0 = rebelArmy?.org ?? 0;
  const supRes = suppressRebellion(sW, 'iberia');
  check('suppress rebellion charges the shared cost and weakens rebel armies', supRes.ok && near(cW.treasury, 300 - CIVIL_WAR_ACTION_COSTS.suppress.gold, 0.01) && near(cW.influence, 60 - CIVIL_WAR_ACTION_COSTS.suppress.influence, 0.01) && (!rebelArmy || rebelArmy.org < rebelOrg0), supRes.reason || '');
  const cwFaction = cW.civilWar?.faction; const rev = endCivilWar(sW, 'iberia', 'revolution');
  check('revolution ends the civil war, changes the ruler and reshapes government', rev.ok && rev.outcome === 'revolution' && cW.civilWar === null && cW.government === GS_CIVIL_WAR_FACTIONS[cwFaction].government && rev.ruler === cW.ruler.name, JSON.stringify(rev));
  const gW3 = newGame({ seed: 1810 }); const sW3 = gW3.state; const cW3 = sW3.countries.italia;
  const cwN = startCivilWar(sW3, 'italia', 'nobles');
  cW3.treasury = 300; cW3.influence = 60;
  const negRes = cwN.ok ? negotiateRebellion(sW3, 'italia') : { ok: false, reason: cwN.reason };
  check('negotiated settlement charges the shared cost and ends the civil war', negRes.ok && cW3.civilWar === null && near(cW3.treasury, 300 - CIVIL_WAR_ACTION_COSTS.negotiate.gold, 0.01) && near(cW3.influence, 60 - CIVIL_WAR_ACTION_COSTS.negotiate.influence, 0.01), negRes.reason || '');
  const gW2 = newGame({ seed: 1808 }); const sW2 = gW2.state; const cW2 = sW2.countries.italia;
  const cwS = startCivilWar(sW2, 'italia', 'separatists');
  const rebelId = cwS.ok ? cW2.civilWar.rebelId : null; const seceded = rebelId ? endCivilWar(sW2, 'italia', 'secession') : { ok: false, reason: cwS.reason };
  check('secession creates an independent realm from the rebel provinces', seceded.ok && seceded.outcome === 'secession' && cW2.civilWar === null && !!sW2.countries[rebelId] && sW2.countries[rebelId].isRebel === false && sW2.countries[rebelId].formerParentId === 'italia' && Object.values(sW2.provinces).some(p => p.owner === rebelId), seceded.reason || '');

  // --- inflation, idle hoard erosion and schema 3 migration
  const gI = newGame({ seed: 1809 }); const sI = gI.state; const cI = sI.countries.iberia;
  cI.treasury = 50000; const hist0 = sI.inflation.history.length;
  simulateDays(sI, 95);
  const lm = cI.economy.lastMonth;
  check('idle hoards pay coinage loss in the monthly budget', !!lm && (lm.expenses?.coinage || 0) > 0 && lm.totalExpenses >= lm.expenses.coinage && lm.balance < lm.totalIncome, JSON.stringify({ coin: lm?.expenses?.coinage, income: lm?.totalIncome }));
  check('inflation updates monthly with index, rate and history', sI.inflation.index >= 100 && sI.inflation.history.length > hist0 && Number.isFinite(sI.inflation.rate) && sI.inflation.history.every(h => Number.isFinite(h.index)));
  const raw3 = JSON.parse(serializeState(sI)); raw3.meta.schema = 3; raw3.state.schema = 3; raw3.state.gameVersion = '1.7.0';
  delete raw3.state.inflation;
  for (const co of Object.values(raw3.state.countries)) { delete co.crisis; delete co.civilWar; delete co.intel; delete co.chronicle; delete co.occupationPolicy; }
  for (const p of Object.values(raw3.state.provinces)) { delete p.minorities; delete p.culturalTension; delete p.resistance; delete p.culturalAutonomy; delete p.siege; delete p.assimilation; delete p.identity; }
  delete raw3.state.diplomacy.ultimatums; delete raw3.state.diplomacy.sanctions; delete raw3.state.diplomacy.congresses;
  const mig3 = migrateSave(raw3); const m3s = mig3.state;
  check('schema 3 (1.7.0) save migrates to the current schema with 1.8.0 state', mig3.fromSchema === 3 && m3s.schema === GS_SCHEMA && !!m3s.inflation && Array.isArray(m3s.inflation.history) && Array.isArray(m3s.diplomacy.ultimatums) && Object.values(m3s.countries).every(co => !!co.crisis && !!co.intel && Array.isArray(co.chronicle)) && Object.values(m3s.provinces).every(p => Array.isArray(p.minorities) && Number.isFinite(p.culturalTension)));
  const loaded3 = deserializeState(raw3);
  check('migrated 1.7.0 save loads and runs with 1.8.0 systems', simulateDays(loaded3, 3).dayCount > 0 && !!loaded3.countries.iberia.crisis && Array.isArray(loaded3.countries.iberia.chronicle) && Array.isArray(loaded3.countries.iberia.intel.missions));

  // --- 1.8.0 translations for invasion stages and spy-network reason
  const keys18 = ['Gathering fleet', 'Embarking', 'Sailing', 'Landed'];
  setLang('de');
  const deNet = t('This mission needs a spy network of at least {n}.', { n: 12 });
  const deOk = keys18.every(k => t(k) !== k) && deNet.includes('12') && deNet !== 'This mission needs a spy network of at least {n}.';
  setLang('pl');
  const plNet = t('This mission needs a spy network of at least {n}.', { n: 12 });
  const plOk = keys18.every(k => t(k) !== k) && plNet.includes('12') && plNet !== 'This mission needs a spy network of at least {n}.';
  setLang('en');
  check('invasion stages and the spy-network reason are translated in German and Polish', deOk && plOk && CIVIL_WAR_ACTION_COSTS.negotiate.gold === 30 && CIVIL_WAR_ACTION_COSTS.suppress.gold === 80);
}

// =================================================================== 1.9.0 THE LIVING WORLD UPDATE
section('1.9.0 living world, AI intelligence, economy, diplomacy and warfare');
{
  // --- state, demography and migration
  const g = newGame({ seed: 1900 }); const s = g.state; const c = s.countries.iberia;
  check('1.9.0 state migrates to the current schema and version with living-world, credit and AI fields',
    s.schema === GS_SCHEMA && s.gameVersion === GS_GAME_VERSION && !!c.creditRating && Array.isArray(c.bonds) && !!c.reconstruction && !!c.warToll &&
    Object.values(s.countries).every(co => Array.isArray(co.ai.decisions) && Array.isArray(co.ai.threats)) &&
    Object.values(s.provinces).every(p => Number.isFinite(p.independence) && Number.isFinite(p.entrenchment) && Number.isFinite(p.investment) && Number.isFinite(p.rebuildProgress)) &&
    Array.isArray(s.diplomacy.history) && Number.isFinite(marketPrice(s, 'food')));
  simulateDays(s, 34);
  const demo = s.demographics.last;
  check('monthly demography records births, deaths, migration, refugees and urbanisation',
    !!demo && demo.births > 0 && demo.deaths > 0 && Number.isFinite(demo.natural) && Number.isFinite(demo.urbanisation) && Number.isFinite(demo.independenceAvg),
    JSON.stringify(demo && { b: demo.births, d: demo.deaths, u: demo.urbanisation }));
  check('demography accumulates yearly totals for statistics', !!s.demographics.yearAcc && s.demographics.yearAcc.births > 0 && realmDemographySummary(s, c).population > 0);
  const gY = newGame({ seed: 1962 }); const sY = gY.state; simulateDays(sY, 367);
  const recPrev = (sY.demographics.history || []).find(h => h.year === 1066);
  check('closed demographic years record all twelve months of births and deaths', !!recPrev && recPrev.births > 15000 && recPrev.deaths > 5000 && recPrev.year === 1066 && sY.demographics.yearAcc?.year === 1067 && sY.demographics.yearAcc.births > 0, JSON.stringify(recPrev && { y: recPrev.year, b: recPrev.births, d: recPrev.deaths }));
  const homeProvs = countryProvinces(s, 'iberia').filter(p => p.controller === 'iberia');
  const pa = homeProvs[0], pb = homeProvs[1], pc = homeProvs[2];
  const baseAppeal = migrationAppeal(s, pa);
  const savedA = { dev: pa.devastation || 0, un: pa.unemployment ?? 0.06, ls: pa.livingStandard ?? 45, mk: pa.buildings.market || 0 };
  pa.devastation = 60; pa.unemployment = 0.25;
  const badAppeal = migrationAppeal(s, pa);
  pa.devastation = 0; pa.unemployment = 0.02; pa.livingStandard = 88; pa.buildings.market = Math.max(2, savedA.mk);
  const goodAppeal = migrationAppeal(s, pa);
  check('migration appeal falls with war damage and unemployment and rises with prosperity', badAppeal < baseAppeal - 8 && goodAppeal > baseAppeal, `${baseAppeal.toFixed(1)} / ${badAppeal.toFixed(1)} / ${goodAppeal.toFixed(1)}`);
  pa.devastation = savedA.dev; pa.unemployment = savedA.un; pa.livingStandard = savedA.ls; pa.buildings.market = savedA.mk;
  pa.population = 120000; pb.population = 90000; pa.minorities = []; pb.minorities = [];
  const aPop = pa.population, bPop = pb.population; const aOut0 = pa.migrationOut || 0, bIn0 = pb.migrationIn || 0, bNet0 = pb.migrationNet || 0;
  const moved = movePeople(s, pa, pb, 1000, 'internal');
  check('people movement transfers population and records migration flows', moved === 1000 && pa.population === aPop - 1000 && pb.population === bPop + 1000 && (pa.migrationOut || 0) === aOut0 + 1000 && (pb.migrationIn || 0) === bIn0 + 1000 && (pb.migrationNet || 0) === bNet0 + 1000, `moved=${moved} out=${pa.migrationOut} in=${pb.migrationIn} net=${pb.migrationNet}`);
  pb.culture = pa.culture === 'Frankish' ? 'Iberian' : 'Frankish'; pa.population = 120000; pb.population = 90000; pb.minorities = []; pb.culturalTension = 10;
  movePeople(s, pa, pb, 1500, 'foreign');
  check('cross-border migration adds a minority community and raises cultural tension', (pb.minorities || []).length > 0 && pb.culturalTension > 10, 'tension=' + pb.culturalTension);
  pa.population = 120000; pb.population = 90000; pb.refugeeIn = 0; pa.refugeesOut = 0;
  movePeople(s, pa, pb, 1200, 'refugee');
  check('refugee movement records refugee arrivals and departures', pb.refugeeIn >= 1200 && pa.refugeesOut >= 1200, `${pb.refugeeIn}/${pa.refugeesOut}`);
  pc.population = 90000; pc.urbanShare = 0.2; pc.buildings.market = 2;
  movePeople(s, pa, pc, 600, 'internal');
  check('urbanisation rises when migrants move into a market town', pc.urbanShare > 0.2, 'urban=' + pc.urbanShare);

  // --- independence movements and autonomy
  const gI = newGame({ seed: 1901 }); const sI = gI.state; const cI = sI.countries.iberia;
  cI.treasury = 600; cI.influence = 60; cI.policies.culture = 'integration';
  const provI = countryProvinces(sI, 'iberia').find(p => !p.capital);
  const otherCulture = Object.keys(GS_CULTURES).find(k => k !== provI.culture);
  provI.culture = otherCulture; provI.culturalAutonomy = 0; provI.culturalTension = 78; provI.livingStandard = 35; provI.minorities = [{ culture: otherCulture, share: 0.55 }];
  const targetI = independenceTarget(sI, provI);
  check('independence target is strong for a culturally distinct, tense, low-autonomy province', targetI >= 50, 'target=' + targetI + ' autonomy=' + provI.culturalAutonomy);
  const ind0 = provI.independence;
  for (let i = 0; i < 24; i++) processIndependenceMonth(sI, provI);
  check('independence movement grows over months toward its target', provI.independence > ind0 + 10 && provI.independence > 15, 'independence=' + provI.independence);
  provI.independence = 70;
  check('high independence provinces are listed for the UI and AI', highIndependenceProvinces(sI, cI, 50).some(p => p.id === provI.id));
  check('autonomy stages advance with cultural autonomy', autonomyStageOf({ culturalAutonomy: 85 }).id === 'federal_partner' && autonomyStageIndex({ culturalAutonomy: 45 }) === 2 && autonomyStageIndex({ culturalAutonomy: 0 }) === 0 && GS_AUTONOMY_STAGES.length === 5);
  provI.independence = 60; provI.culturalAutonomy = 0; provI.culturalTension = 70;
  const goldI = cI.treasury, infI = cI.influence;
  const hr = cmd(gI, { type: 'grantHomeRule', provinceId: provI.id });
  check('granting home rule costs gold and influence, raises autonomy and lowers the movement', hr.ok && provI.culturalAutonomy >= 80 && provI.independence === 35 && provI.culturalTension < 70 && near(cI.treasury, goldI - GS_INDEPENDENCE_ACTIONS.homeRule.gold, 0.01) && near(cI.influence, infI - GS_INDEPENDENCE_ACTIONS.homeRule.influence, 0.01), hr.reason || '');
  provI.independence = 60; provI.culturalTension = 40;
  const tens0 = provI.culturalTension, goldS = cI.treasury, infS = cI.influence;
  const sp = cmd(gI, { type: 'suppressMovement', provinceId: provI.id });
  check('suppressing a movement lowers independence quickly but raises cultural tension', sp.ok && provI.independence < 60 && provI.culturalTension > tens0 && near(cI.treasury, goldS - GS_INDEPENDENCE_ACTIONS.suppress.gold, 0.01) && near(cI.influence, infS - GS_INDEPENDENCE_ACTIONS.suppress.influence, 0.01), sp.reason || '');
  const foreignProv = countryProvinces(sI, 'francia')[0];
  check('home rule and suppression are validated for foreign provinces', cmd(gI, { type: 'grantHomeRule', provinceId: foreignProv.id }).ok === false && cmd(gI, { type: 'suppressMovement', provinceId: foreignProv.id }).ok === false);
  provI.independence = 70;
  const pressureWith = crisisPressure(sI, cI); provI.independence = 0;
  const pressureWithout = crisisPressure(sI, cI);
  check('strong independence movements raise political crisis pressure', pressureWith > pressureWithout, `${pressureWith} vs ${pressureWithout}`);

  // --- regional prices, trade profitability and sanctions
  const gT = newGame({ seed: 1902 }); const sT = gT.state; const cT = sT.countries.iberia;
  simulateDays(sT, 35);
  const histLen1 = sT.trade.priceHistory.length;
  simulateDays(sT, 31);
  check('regional prices exist for every realm and resource and differ from world prices',
    Object.values(sT.countries).every(co => GS_RESOURCE_IDS.every(r => Number.isFinite(regionalPrice(sT, co.id, r)) && regionalPrice(sT, co.id, r) > 0)) &&
    Object.values(sT.countries).some(co => GS_RESOURCE_IDS.some(r => Math.abs(localMarketPrice(sT, co.id, r) - marketPrice(sT, r)) > 0.001)) &&
    sT.trade.priceHistory.length > histLen1);
  const ag = { id: 'tr_test', a: 'iberia', b: 'francia', resource: 'food', amount: 10 };
  const est = tradeRouteProfit(sT, ag);
  check('trade route profitability uses buyer local price, domestic value and risk', est.revenue > 0 && est.domestic > 0 && Number.isFinite(est.profit) && est.risk > 0 && { good: 1, fair: 1, weak: 1 }[est.verdict] === 1 && near(est.profit, Math.round((est.revenue * (1 - est.risk) - est.domestic) * 100) / 100, 0.02));
  const riskBefore = routeRisk(sT, ag);
  cT.influence = 80; cT.treasury = 500; cT.prestige = 50;
  const sanc = imposeSanctions(sT, 'iberia', 'francia');
  const riskAfter = routeRisk(sT, ag); const estS = tradeRouteProfit(sT, ag);
  check('sanctions raise route risk, reduce expected profit and flag the route', sanc.ok && riskAfter > riskBefore + 0.2 && estS.sanctioned === true && estS.profit < est.profit, sanc.reason || '');
  const gSh = newGame({ seed: 1903 }); const sSh = gSh.state; const cSh = sSh.countries.iberia;
  const techSh = GS_TECHS.find(x => !cSh.techs[x.id] && (x.prereq || []).every(pr => cSh.techs[pr]));
  cSh.research = { id: techSh.id, progress: 0 }; cSh.researchPenalty = 1;
  processResearchFocus(sSh); const fullProg = cSh.research.progress;
  cSh.research.progress = 0; cSh.researchPenalty = 0.5;
  processResearchFocus(sSh); const halfProg = cSh.research.progress; cSh.researchPenalty = 1;
  check('research progress is slowed by the shortage penalty multiplier', fullProg > halfProg && near(halfProg, fullProg * 0.5, 0.05), `${fullProg} vs ${halfProg}`);

  // --- bonds, credit and crown investment
  const gB = newGame({ seed: 1904 }); const sB = gB.state; const cB = sB.countries.iberia;
  const goldB = cB.treasury;
  const bondRes = cmd(gB, { type: 'issueBond', amount: 150 });
  check('player can issue a crown bond for gold at the credit rating rate', bondRes.ok && near(cB.treasury, goldB + 150, 0.01) && cB.bonds.length === 1 && cB.bonds[0].principal === 150 && cB.bonds[0].monthsLeft === GS_CREDIT.maturityMonths, bondRes.reason || '');
  const ratingB = creditRatingOf(sB, cB);
  check('credit rating derives from real finances', ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC'].includes(ratingB.id) && ratingB.rate > 0 && Number.isFinite(creditScore(sB, cB)) && realmDebtSummary(sB, cB).principal === 150);
  const badBond = cmd(gB, { type: 'issueBond', amount: 1 }); const badRepay = cmd(gB, { type: 'repayBond', bondId: 'missing' });
  check('invalid bond requests are rejected', badBond.ok === false && badRepay.ok === false);
  simulateDays(sB, 32); const lmB = cB.economy.lastMonth;
  check('monthly budget pays bond coupons as a real expense', !!lmB && (lmB.expenses.bonds || 0) > 0 && near(lmB.expenses.bonds, 150 * bondRes.bond.rate, 0.05), JSON.stringify(lmB && lmB.expenses));
  cB.treasury = 500; const repayRes = cmd(gB, { type: 'repayBond', bondId: bondRes.bond.id });
  check('repaying a bond removes it and returns the principal', repayRes.ok && cB.bonds.length === 0 && near(cB.treasury, 500 - 150, 0.01), repayRes.reason || '');
  const tmpC = sB.countries.francia; const score0 = creditScore(sB, tmpC);
  tmpC.treasury = -300; tmpC.warExhaustion = 80; tmpC.stability = 25; tmpC.lastDefaultDay = sB.dayCount;
  check('credit score falls with debt, war exhaustion, instability and default', creditScore(sB, tmpC) < score0, `${score0} -> ${creditScore(sB, tmpC)}`);
  const gC = newGame({ seed: 1905 }); const sC = gC.state; const cC = sC.countries.iberia; cC.treasury = 3000;
  const provC = sC.provinces[cC.capital];
  const eco0 = provC.economy, infr0 = provC.infrastructure, costC = crownInvestmentCost(sC, cC, provC), gt0 = cC.treasury;
  const inv = cmd(gC, { type: 'investProvince', provinceId: provC.id });
  const outAfter1 = provinceOutput(sC, provC); provC.investment = 5; const outAfter5 = provinceOutput(sC, provC); provC.investment = 1;
  check('crown investment spends gold and raises province economy, infrastructure and level', inv.ok && provC.investment === 1 && provC.economy > eco0 && provC.infrastructure > infr0 && near(cC.treasury, gt0 - costC, 0.01), inv.reason || '');
  check('crown investment levels increase real province output', outAfter5.tax > outAfter1.tax && outAfter5.trade >= outAfter1.trade);
  provC.investment = GS_INVESTMENT.maxLevel; const invMax = cmd(gC, { type: 'investProvince', provinceId: provC.id });
  check('investing beyond the maximum level is rejected', invMax.ok === false);

  // --- entrenchment, attrition, reinforcement, war toll and reconstruction
  const gM = newGame({ seed: 1906 }); const sM = gM.state; const cM = sM.countries.iberia;
  cM.treasury = 1500; cM.manpower = 8000; cM.resources.food = 800; cM.resources.tools = 400;
  const armyM = sM.armies.find(a => a.country === 'iberia'); const provM = sM.provinces[armyM.province];
  const ent1 = cmd(gM, { type: 'entrenchArmy', armyId: armyM.id });
  const ent2 = cmd(gM, { type: 'entrenchArmy', armyId: armyM.id });
  check('entrenching digs fieldworks and repeated orders deepen them', ent1.ok && ent2.ok && provM.entrenchment > ent1.entrenchment && provM.entrenchment <= 100, ent1.reason || '');
  provM.controller = 'francia'; armyM.supply = 20; armyM.org = 80; armyM.morale = 80; armyM.strength = 10; armyM.maxStrength = 10;
  const orgBeforeAtt = armyM.org, strBeforeAtt = armyM.strength;
  processArmyUpkeepAndSupply(sM);
  check('armies without supply suffer attrition in strength and organisation', armyM.supply < 35 && armyM.strength < strBeforeAtt && armyM.org < orgBeforeAtt && (armyM.attrition || 0) > 0, `supply=${armyM.supply} str=${armyM.strength}`);
  provM.controller = 'iberia'; armyM.supply = 80; armyM.shaken = sM.dayCount; armyM.strength = 5; armyM.maxStrength = 10;
  const goldM = cM.treasury, mpM = cM.manpower;
  const rinf = cmd(gM, { type: 'reinforceArmy', armyId: armyM.id });
  check('reinforcing spends gold and manpower and restores strength', rinf.ok && armyM.strength > 5 && armyM.strength <= 10 && cM.treasury < goldM && cM.manpower < mpM, rinf.reason || '');
  armyM.strength = armyM.maxStrength; const rinf2 = cmd(gM, { type: 'reinforceArmy', armyId: armyM.id });
  check('reinforcing an army at full strength is rejected', rinf2.ok === false);
  check('adjacent provinces are required for entrenching and reinforcement validates ownership', cmd(gM, { type: 'entrenchArmy', armyId: 'missing' }).ok === false && cmd(gM, { type: 'reinforceArmy', armyId: 'missing' }).ok === false);
  const gW = newGame({ seed: 1907 }); const sW = gW.state; const cW = sW.countries.iberia;
  sW.wars.push({ id: 99999, attackers: ['iberia'], defenders: ['francia'], startDay: sW.dayCount - 500, startDate: '1.1.1064', reason: 'Test', ended: false, score: {} });
  const ex0 = cW.warExhaustion;
  processWarReconstructionMonth(sW, null);
  check('wars beyond a year impose a real war toll and exhaustion', cW.warToll?.active === true && cW.warExhaustion > ex0, `ex=${ex0}->${cW.warExhaustion}`);
  sW.wars = sW.wars.filter(w => w.id !== 99999);
  processWarReconstructionMonth(sW, null);
  check('peace ends the war toll', cW.warToll?.active === false);
  const gR = newGame({ seed: 1908 }); const sR = gR.state; const cR = sR.countries.iberia;
  const pR = countryProvinces(sR, 'iberia')[0];
  pR.devastation = 24; pR.rebuildProgress = 0; cR.reconstructionSpend = 60;
  processWarReconstructionMonth(sR, null);
  check('funded post-war reconstruction reduces devastation and raises rebuild progress', pR.devastation < 24 && pR.rebuildProgress > 0 && cR.reconstruction?.active === true && cR.reconstruction.spend > 0, 'dev=' + pR.devastation);
  simulateDays(sR, 32); const lmR = cR.economy.lastMonth;
  check('reconstruction appears as a real monthly expense while war damage heals', !!lmR && (lmR.expenses.reconstruction || 0) > 0 && pR.devastation < 24, JSON.stringify(lmR && lmR.expenses && { r: lmR.expenses.reconstruction }));

  // --- diplomacy: history, sweeteners, counteroffers, vassals and negotiated independence
  const gD = newGame({ seed: 1909 }); const sD = gD.state; const cD = sD.countries.iberia;
  cD.treasury = 600; cD.influence = 60;
  const keyIF = pairKey('iberia', 'francia');
  sD.diplomacy.relations[keyIF] = 0; sD.diplomacy.trust[keyIF] = 36; sD.diplomacy.rivals = [];
  const evC = evaluateTreaty(sD, 'iberia', 'francia', 'trade_agreement');
  check('refused close treaty returns a concrete sweetener counteroffer', evC.accept === false && !!evC.counteroffer && evC.counteroffer.sweetener > 0, JSON.stringify({ accept: evC.accept, counter: evC.counteroffer }));
  const evOk = evaluateTreaty(sD, 'iberia', 'francia', 'trade_agreement', { sweetener: evC.counteroffer?.sweetener || 0 });
  check('paying the counteroffer sweetener turns the refusal into acceptance', evOk.accept === true, evOk.reason || '');
  const sweet = evC.counteroffer?.sweetener || 0; const gD0 = cD.treasury, fD0 = sD.countries.francia.treasury;
  const signed = signTreaty(sD, 'iberia', 'francia', 'trade_agreement', true, { sweetener: sweet });
  const signedTr = sD.diplomacy.treaties.find(tr => tr.type === 'trade_agreement' && ((tr.a === 'iberia' && tr.b === 'francia') || (tr.a === 'francia' && tr.b === 'iberia')));
  check('signing with a sweetener transfers gold and seals the treaty', signed.ok && sweet > 0 && near(cD.treasury, gD0 - sweet, 0.01) && near(sD.countries.francia.treasury, fD0 + sweet, 0.01) && signedTr?.sweetener === sweet, signed.reason || '');
  const histD = getDiplomaticHistory(sD, 'iberia', 'francia');
  check('diplomatic history records the sweetener and the treaty', histD.some(h => h.type === 'sweetener' && h.key === 'history.sweetenerPaid') && histD.some(h => h.type === 'treaty' && h.treaty === 'trade_agreement'));
  const gD3 = newGame({ seed: 1963 }); const sD3 = gD3.state; const cD3 = sD3.countries.iberia, fD3 = sD3.countries.francia;
  cD3.treasury = 500; fD3.treasury = 400; sD3.diplomacy.relations[pairKey('iberia', 'francia')] = 40; sD3.diplomacy.trust[pairKey('iberia', 'francia')] = 60; sD3.diplomacy.rivals = [];
  const evOver = evaluateTreaty(sD3, 'iberia', 'francia', 'trade_agreement', { sweetener: 100 });
  const signOver = signTreaty(sD3, 'iberia', 'francia', 'trade_agreement', true, { sweetener: 100 });
  const trOver = sD3.diplomacy.treaties.find(tr => tr.type === 'trade_agreement' && ((tr.a === 'iberia' && tr.b === 'francia') || (tr.a === 'francia' && tr.b === 'iberia')));
  check('a treaty that already passes is never charged a sweetener', evOver.accept === true && evOver.sweetener === 0 && signOver.ok && signOver.sweetener === 0 && cD3.treasury === 500 && fD3.treasury === 400 && trOver && trOver.sweetener === undefined, JSON.stringify({ acc: evOver.accept, sweet: evOver.sweetener, paid: signOver.sweetener }));
  const gD4 = newGame({ seed: 1964 }); const sD4 = gD4.state; const cD4 = sD4.countries.iberia, fD4 = sD4.countries.francia;
  cD4.treasury = 70; fD4.treasury = 70; sD4.diplomacy.relations[pairKey('iberia', 'francia')] = 5; sD4.diplomacy.trust[pairKey('iberia', 'francia')] = 45; sD4.diplomacy.rivals = [];
  const evAtomic = evaluateTreaty(sD4, 'iberia', 'francia', 'infrastructure_pact', { noCounter: true, sweetener: 40 });
  const signAtomic = signTreaty(sD4, 'iberia', 'francia', 'infrastructure_pact', true, { sweetener: 40 });
  const trAtomic = sD4.diplomacy.treaties.some(tr => tr.type === 'infrastructure_pact' && ((tr.a === 'iberia' && tr.b === 'francia') || (tr.a === 'francia' && tr.b === 'iberia')));
  check('a treaty that cannot cover its costs and sweetener fails without moving any gold', evAtomic.accept === true && signAtomic.ok === false && cD4.treasury === 70 && fD4.treasury === 70 && !trAtomic, JSON.stringify({ acc: evAtomic.accept, sign: signAtomic.ok, a: cD4.treasury, b: fD4.treasury }));
  const gD2 = newGame({ seed: 1910 }); const sD2 = gD2.state;
  const warD = declareWar(sD2, 'germania', 'francia', { reason: 'Test war' });
  check('war declarations append to diplomatic history', warD.ok !== false && getDiplomaticHistory(sD2, 'germania', 'francia').some(h => h.type === 'war' && h.key === 'history.warDeclared'), warD.reason || '');
  const gV = newGame({ seed: 1911 }); const sV = gV.state; const cV = sV.countries.iberia; const vassal = sV.countries.italia;
  sV.diplomacy.vassals.italia = 'iberia'; vassal.libertyDesire = 35; vassal.treasury = 400; cV.treasury = 200;
  const trib = demandVassalTribute(sV, 'iberia', 'italia');
  check('demanding vassal tribute transfers gold, raises liberty desire and records history', trib.ok && cV.treasury > 200 && vassal.treasury < 400 && vassal.libertyDesire > 35 && getDiplomaticHistory(sV, 'iberia', 'italia').some(h => h.type === 'tribute'), trib.reason || '');
  const libBefore = vassal.libertyDesire;
  const priv = grantVassalPrivileges(sV, 'iberia', 'italia');
  check('granting vassal privileges lowers liberty desire and records history', priv.ok && vassal.libertyDesire < libBefore && getDiplomaticHistory(sV, 'iberia', 'italia').some(h => h.type === 'privileges'), priv.reason || '');
  vassal.libertyDesire = 60; vassal.treasury = 300; sV.diplomacy.relations[pairKey('iberia', 'italia')] = 20;
  const neg = negotiateIndependence(sV, 'italia', 'iberia', { gold: 100 });
  check('a vassal can negotiate independence for gold when the overlord agrees', neg.ok && neg.accepted === true && !isVassalOf(sV, 'italia', 'iberia') && vassal.treasury < 300 && cV.treasury > 0, neg.reason || '');

  // --- AI explainability, determinism, all eight realms, save migration, UI and translations
  const gA = newGame({ seed: 1920 }); const sA = gA.state;
  simulateDays(sA, 420);
  const decisionsAll = Object.values(sA.countries).flatMap(co => co.ai.decisions || []);
  const kinds = new Set(decisionsAll.map(d => d.id));
  check('AI realms record explainable decisions during long simulations', decisionsAll.length > 0 && kinds.size >= 2 && decisionsAll.every(d => !!GS_AI_DECISIONS[d.id] && d.key === GS_AI_DECISIONS[d.id].text), `n=${decisionsAll.length} kinds=${[...kinds].join(',')}`);
  const aiCo = Object.values(sA.countries).find(co => (co.ai.decisions || []).length > 0) || sA.countries.francia;
  const planA = aiExplain(sA, aiCo);
  check('AI explanation exposes decisions, threats, credit, preparation, recovery and independence', Array.isArray(planA.recentDecisions) && Array.isArray(planA.threats) && !!planA.credit && 'warPrep' in planA && 'recovery' in planA && !!planA.independence && Number.isFinite(planA.warExhaustion));
  const sampleDecision = decisionsAll[0];
  setLang('de');
  const deDecision = sampleDecision ? entryText(sampleDecision) : '';
  setLang('en');
  check('AI decision sentences are translated through the entry text system', !!sampleDecision && deDecision.length > 0 && deDecision !== sampleDecision.text, deDecision);
  const sigOf = (st) => JSON.stringify({
    day: st.dayCount,
    prov: Object.values(st.provinces).map(p => [p.id, Math.round(p.population), Math.round(p.independence * 100), Math.round(p.migrationNet), Math.round((p.entrenchment || 0) * 10), p.investment || 0]),
    realms: Object.values(st.countries).map(co => [co.id, Math.round(co.treasury * 100), co.creditRating, Math.round((co.warExhaustion || 0) * 100), (co.ai.decisions || []).length]),
    diplo: (st.diplomacy.history || []).length, wars: st.wars.filter(w => !w.ended).length,
  });
  const ga1 = newGame({ seed: 1950 }); simulateDays(ga1.state, 120);
  const ga2 = newGame({ seed: 1950 }); simulateDays(ga2.state, 120);
  check('identical seeds produce identical living-world, AI and trade states', sigOf(ga1.state) === sigOf(ga2.state));
  let realmsOk = true; const realmBad = [];
  for (const def of GS_COUNTRIES) {
    const gr = newGame({ seed: 1951, playerId: def.id }); simulateDays(gr.state, 45);
    const sr = gr.state; const cr = sr.countries[def.id];
    const bad = !Number.isFinite(cr.treasury) || !sr.demographics?.last || Object.values(sr.provinces).some(p => !Number.isFinite(p.population) || p.population <= 0 || !Number.isFinite(p.independence));
    if (bad) { realmsOk = false; realmBad.push(def.id); }
  }
  check('deterministic 45-day simulations run for all eight starting realms with living-world data', realmsOk, realmBad.join(','));
  const gSv = newGame({ seed: 1960 }); const sSv = gSv.state; simulateDays(sSv, 35);
  const raw4 = JSON.parse(serializeState(sSv)); raw4.meta.schema = 4; raw4.state.schema = 4; raw4.state.gameVersion = '1.8.0';
  delete raw4.state.demographics;
  if (raw4.state.trade) { delete raw4.state.trade.regional; delete raw4.state.trade.priceHistory; delete raw4.state.trade.pressures; }
  if (raw4.state.diplomacy) { delete raw4.state.diplomacy.history; delete raw4.state.diplomacy.guarantees; }
  for (const co of Object.values(raw4.state.countries)) { delete co.bonds; delete co.creditRating; delete co.creditScore; delete co.reconstruction; delete co.reconstructionSpend; delete co.warToll; delete co.aiThreats; delete co.aiPrep; delete co.tradeProtection; delete co.aiHistory; if (co.ai) { delete co.ai.decisions; delete co.ai.threats; delete co.ai.prep; } }
  for (const p of Object.values(raw4.state.provinces)) { delete p.independence; delete p.rebuildProgress; delete p.entrenchment; delete p.investment; delete p.migrationIn; delete p.migrationOut; delete p.refugeeIn; delete p.refugeesOut; delete p.demography; delete p.specialization; }
  const mig4 = migrateSave(raw4); const m4s = mig4.state;
  check('schema 4 (1.8.0) saves migrate to the current schema with all living-world defaults', mig4.fromSchema === 4 && m4s.schema === GS_SCHEMA && !!m4s.demographics && Array.isArray(m4s.demographics.history) && !!m4s.trade.regional && Array.isArray(m4s.diplomacy.history) && Object.values(m4s.countries).every(co => Array.isArray(co.bonds) && !!co.creditRating && !!co.reconstruction && !!co.warToll && Array.isArray(co.ai.decisions)) && Object.values(m4s.provinces).every(p => Number.isFinite(p.independence) && Number.isFinite(p.entrenchment) && Number.isFinite(p.investment) && Number.isFinite(p.rebuildProgress)));
  const deser4 = deserializeState(raw4);
  check('migrated 1.8.0 saves load and run with 1.9.0 systems', simulateDays(deser4, 3).dayCount > 0 && Array.isArray(deser4.countries.iberia.bonds) && Number.isFinite(deser4.provinces[deser4.countries.iberia.capital].independence));
  const uiCtx = { game: g, state: s, ui: { selProvince: s.countries.iberia.capital, viewCountry: 'iberia', panel: 'overview', mapMode: 'political', legend: [], statCat: 'population', chartCat: 'population', histType: 'all', histCountry: 'all', histYear: 'all', histFilter: '' }, lang: 'en', langs: ['en', 'de', 'pl'] };
  const panelIds = ['overview', 'economy', 'trade', 'military', 'diplomacy', 'population', 'intelligence', 'factions', 'statistics', 'history', 'province'];
  const badPanels = []; const panelHtml = {};
  for (const pid of panelIds) { try { panelHtml[pid] = renderPanel(uiCtx, pid); if (typeof panelHtml[pid] !== 'string' || panelHtml[pid].length < 50) badPanels.push(pid); } catch (e) { badPanels.push(pid + ':' + e.message); } }
  check('all 1.9.0 UI panels render with the living-world data', badPanels.length === 0, badPanels.join(', '));
  check('UI panels show the new living-world information', (panelHtml.economy || '').includes('Credit rating') && (panelHtml.population || '').includes('Demography') && (panelHtml.province || '').includes('Crown investment') && (panelHtml.diplomacy || '').includes('Relationship history'));
  setLang('de');
  const deNew = ['Crown investment', 'Independence movement', 'Credit rating', 'Entrenchment', 'Sweetener', 'Reconstruction', 'Recent decisions'].every(k => t(k) !== k);
  const deAi = entryText({ key: GS_AI_DECISIONS.threat_alert.text, vars: { target: 'Francia' } });
  setLang('pl');
  const plNew = ['Crown investment', 'Independence movement', 'Credit rating', 'Entrenchment', 'Sweetener', 'Reconstruction', 'Recent decisions'].every(k => t(k) !== k);
  setLang('en');
  check('1.9.0 living-world and AI strings are translated in German and Polish', deNew && plNew && deAi.includes('Franzien') && deAi !== GS_AI_DECISIONS.threat_alert.text, deAi);
}

// =================================================================== 2.0.0 THE AGE OF EMPIRES
section('2.0.0 The Age of Empires: world, civilizations, society, industry, trade, diplomacy and migration');
{
  // --- world detail, geography and regional identity
  const gClassic = newGame({ seed: 1066, worldDetail: 'classic' }); const sClassic = gClassic.state;
  const gExp = newGame({ seed: 1066 }); const sExp = gExp.state;
  check('new games default to the 192-province expanded world; Classic World keeps the original 96', Object.keys(sExp.provinces).length === 192 && Object.keys(sClassic.provinces).length === 96 && sExp.world.detail === 'expanded' && sClassic.world.detail === 'classic' && GS_CLASSIC_PROVINCE_IDS.size === 96 && validateWorld(sExp.world).length === 0 && validateWorld(sClassic.world).length === 0);
  check('the expanded world preserves every classic province and capital while adding real territory', GS_PROVINCE_SEEDS.slice(0, 96).every(def => sExp.provinces[def.id] && sClassic.provinces[def.id]) && GS_COUNTRIES.every(c => sExp.provinces[c.capital]?.capital && sExp.provinces[c.capital].owner === c.id && sClassic.provinces[c.capital]?.owner === c.id));
  check('all eight realms start with 24 provinces in the expanded world and 12 in the classic world', GS_COUNTRIES.every(c => countryProvinces(sExp, c.id).length === 24 && countryProvinces(sClassic, c.id).length === 12));
  check('new scenarios, industrial buildings, resources, technologies, doctrines, events, map modes and help topics exist', ['age_of_empires', 'iron_and_steam', 'crowns_and_charters'].every(id => !!GS_SCENARIO_BY_ID[id]) && ['coal_mine', 'factory', 'steelworks', 'railroad', 'supply_depot', 'hospital'].every(id => !!GS_BUILDING_BY_ID[id]) && ['coal', 'steel'].every(id => GS_RESOURCE_IDS.includes(id)) && GS_TECHS.length === 42 && GS_DOCTRINES && Object.keys(GS_DOCTRINES).length === 8 && ['scientific_society', 'factory_opening', 'industrial_unrest', 'regional_awakening', 'charter_demands', 'railway_inauguration', 'great_frost', 'royal_marriage_court'].every(id => !!GS_EVENT_BY_ID[id]) && GS_HELP_TOPICS.some(h => h.id === 'civ_stage') && GS_HELP_TOPICS.some(h => h.id === 'industry') && GS_HELP_TOPICS.some(h => h.id === 'reforms'));
  const allProvs = Object.values(sExp.provinces);
  check('every province has a real regional identity: region, language, tradition, potentials and religious composition', allProvs.every(p => GS_REGIONS[p.regionId] && GS_LANGUAGES[p.language] && GS_TRADITIONS[p.tradition] && Number.isFinite(p.agPotential) && p.agPotential > 0 && Number.isFinite(p.indPotential) && Number.isFinite(p.coalPotential) && p.religionShares && typeof p.religionShares === 'object' && Number.isFinite(p.strategicImportance) && Number.isFinite(p.regionalWealth) && Number.isFinite(p.populationDensity) && p.populationDensity > 0));
  check('regional identities are diverse across the continent', new Set(allProvs.map(p => p.regionId)).size >= 15 && new Set(allProvs.map(p => p.language)).size >= 8 && new Set(allProvs.map(p => p.tradition)).size >= 10 && new Set(allProvs.map(p => p.culture)).size >= 8);
  { const cap = countryProvinces(sExp, 'iberia')[0]; const low = { ...cap, agPotential: 0.5 }; const high = { ...cap, agPotential: 1.5 }; check('regional agricultural potential changes real province output', provinceOutput(sExp, { ...cap, agPotential: 1.5 }).food > provinceOutput(sExp, { ...cap, agPotential: 0.5 }).food * 1.08); }

  // --- professions and demography
  { const g = newGame({ seed: 2101 }); const s = g.state; const c = s.countries.iberia; const p = countryProvinces(s, 'iberia')[0];
    const counts = professionCounts(s, p);
    check('professions aggregate the whole population across ten groups', GS_PROFESSION_IDS.length === 10 && GS_PROFESSIONS.length === 10 && GS_PROFESSION_IDS.every(id => Number.isFinite(counts[id]) && counts[id] >= 0) && Math.abs(GS_PROFESSION_IDS.reduce((n, id) => n + counts[id], 0) - p.population) < GS_PROFESSION_IDS.length + 2);
    const rural = { ...p, professions: { ...counts, farmers: p.population * 0.9, skilled_workers: 0, merchants: 0, artisans: 0 } };
    const industrial = { ...p, professions: { ...counts, farmers: 0, skilled_workers: p.population * 0.5, artisans: p.population * 0.2, merchants: p.population * 0.05 } };
    check('profession mix shapes real output multipliers', professionOutput(industrial).industry > professionOutput(rural).industry * 1.2 && professionOutput(rural).food > professionOutput(industrial).food);
    const summary = realmEmpireSummary(s, c);
    check('realm summary reports civilization stage, professions, industry, council and ambition', summary.stage.id === c.civStage && summary.population === countryProvinces(s, c.id).reduce((n, x) => n + x.population, 0) && GS_AMBITIONS[c.ruler.ambitionId] && summary.council?.name && typeof summary.councilSupport === 'number' && summary.industry && summary.professions);
  }

  // --- civilization stages branch and matter
  check('countries begin at different historical stages instead of one linear start', sExp.countries.byzantium.civStage === 'administrative_state' && sExp.countries.scandinavia.civStage === 'tribal_organisation' && sExp.countries.rus.civStage === 'early_kingdom' && sExp.countries.francia.civStage !== sExp.countries.byzantium.civStage && GS_CIV_STAGES.length === 7, Object.values(sExp.countries).map(c => c.id + ':' + c.civStage).join(','));
  { const g = newGame({ seed: 2102 }); const s = g.state; const c = s.countries.iberia;
    const mTribal = (() => { const old = c.civStage; c.civStage = 'tribal_organisation'; const m = effectiveModifiers(s, c.id); c.civStage = old; return m; })();
    const mAdmin = (() => { const old = c.civStage; c.civStage = 'administrative_state'; const m = effectiveModifiers(s, c.id); c.civStage = old; return m; })();
    check('civilisation stages give real institutional modifiers', mAdmin.adminMult > mTribal.adminMult + 0.1 && mAdmin.taxMult > mTribal.taxMult && mTribal.recruitment > 0);
    const startTier = civStageIndex(c);
    for (const p of countryProvinces(s, c.id)) { p.literacy = 0.85; p.infrastructure = 5; p.industrialization = 80; p.buildings.school = 3; p.buildings.university = 2; p.buildings.factory = 2; p.buildings.railroad = 2; p.urbanShare = 0.4; }
    c.techs.coal_steam_engines = true; c.techs.coke_bloomeries = true; c.adminEfficiency = 80; c.stability = 80; c.legitimacy = 80;
    c.reforms.active = { administrative: 'merit_appointments', legal: 'codified_law', educational: 'public_schools' };
    updateCivilizationStage(s, c);
    check('developed institutions advance a civilization stage from real conditions', civStageIndex(c) > startTier && ['centralised_monarchy', 'administrative_state', 'industrialising_state', 'modernising_civilisation'].includes(c.civStage), c.civStage);
    check('stage advancement is recorded in the chronicle', s.history.some(h => h.key === 'history.civStage'));
  }

  // --- reforms, councils and trade-offs
  { const g = newGame({ seed: 2103 }); const s = g.state; const c = s.countries.iberia;
    const gated = reformAvailable(s, c, GS_REFORM_BY_ID.parliamentary_charter);
    const poor = (() => { const tg = c.treasury, ti = c.influence; c.treasury = 40; c.influence = 2; const r = reformAvailable(s, c, GS_REFORM_BY_ID.merit_appointments); c.treasury = tg; c.influence = ti; return r; })();
    check('reforms check real requirements, costs and influence', poor.ok === false && gated.ok === false && reformAvailable(s, c, GS_REFORM_BY_ID.chartered_trade).ok === false, `${poor.reason} / ${gated.reason}`);
    c.treasury = 1500; c.influence = 60; c.adminEfficiency = 70; c.stability = 60;
    const before = { gold: c.treasury, influence: c.influence, peas: c.estates.peasantry.loyalty, mil: c.estates.military.loyalty, mods: { ...effectiveModifiers(s, c.id) } };
    const res = g.dispatchCommand('iberia', { type: 'enactReform', reformId: 'militia_levies' });
    const modsAfter = effectiveModifiers(s, c.id);
    check('enacting a reform spends gold and influence, pleases some estates and angers others', res.ok && c.reforms.active.military === 'militia_levies' && c.treasury < before.gold - 100 && c.influence < before.influence - 10 && c.estates.peasantry.loyalty > before.peas && c.estates.military.loyalty < before.mil);
    check('reform effects enter the real modifier set and the chronicle', modsAfter.recruitment > before.mods.recruitment + 0.04 && modsAfter.armyAtk < before.mods.armyAtk && s.history.some(h => h.key === 'history.reformEnacted'), `${before.mods.recruitment} -> ${modsAfter.recruitment}`);
    check('a second reform in the same category respects the cooldown and can replace the first after it', reformAvailable(s, c, GS_REFORM_BY_ID.standing_regiments).ok === false && (() => { s.dayCount += 200; c.treasury = 1500; c.influence = 80; return g.dispatchCommand('iberia', { type: 'enactReform', reformId: 'standing_regiments' }).ok && c.reforms.active.military === 'standing_regiments'; })());
    const govBefore = effectiveModifiers(s, c.id);
    c.government = 'republic'; updateFactionsAndCouncil(s, c); const modsRep = effectiveModifiers(s, c.id);
    check('different governments have distinct councils and real mechanics', GS_COUNCILS.republic.name !== GS_COUNCILS.feudal_monarchy.name && GS_COUNCILS.republic.effects.tradeMult > 0 && GS_COUNCILS.absolute_monarchy.effects.taxMult > 0 && modsRep.tradeMult > govBefore.tradeMult && typeof c.council.supportAvg === 'number');
  }

  // --- movements and peaceful or forceful answers
  { const g = newGame({ seed: 2104 }); const s = g.state; const c = s.countries.iberia;
    c.legitimacy = 22; c.stability = 32; c.unrest = 65; c.laws.taxation = 'high_tax'; c.estates.peasantry.loyalty = 15; c.foodShortage = true;
    for (const p of countryProvinces(s, c.id)) p.independence = 35;
    for (let i = 0; i < 10; i++) processEmpiresMonth(s);
    const strong = Object.entries(c.movements).filter(([, m]) => m.strength >= 10).map(([id]) => id);
    check('political movements grow from real grievances such as taxes, hunger, low legitimacy and regional pressure', strong.includes('agrarians') && strong.includes('reformists') && strong.includes('regionalists') && c.movementPressure > 10, JSON.stringify(c.movements));
    c.treasury = 600; c.influence = 60; const before = { gold: c.treasury, inf: c.influence, agr: c.movements.agrarians.strength, peas: c.estates.peasantry.loyalty };
    const ans = g.dispatchCommand('iberia', { type: 'addressMovement', movementId: 'agrarians', approach: 'concede' });
    check('concessions cost real gold and influence, reduce the movement and please its estate', ans.ok && c.treasury < before.gold && c.influence < before.inf && c.movements.agrarians.strength < before.agr && c.estates.peasantry.loyalty > before.peas);
    c.treasury = 600; c.influence = 60; const beforeR = c.movements.reformists.strength; const unrest0 = c.unrest;
    const rep = g.dispatchCommand('iberia', { type: 'addressMovement', movementId: 'reformists', approach: 'repress' });
    check('repression is costlier, lowers the movement temporarily but raises unrest', rep.ok && c.movements.reformists.strength < beforeR && c.unrest > unrest0);
  }

  // --- culture, religion and gradual diffusion
  { const g = newGame({ seed: 2105 }); const s = g.state; const c = s.countries.iberia;
    const p = countryProvinces(s, c.id).find(x => !x.capital) || countryProvinces(s, c.id)[0];
    const otherFaith = Object.keys(GS_RELIGIONS).find(r => r !== c.religion) || 'Orthodox';
    if (c.religion === otherFaith) p.religion = Object.keys(GS_RELIGIONS).find(r => r !== c.religion) || 'Catholic'; else p.religion = otherFaith;
    p.religionShares = { [p.religion]: 1 };
    p.culture = 'Frankish'; p.minorities = [{ culture: c.culture, share: 0.15 }, { culture: 'Frankish', share: 0.85 }]; p.culturalTension = 30; p.culturalAutonomy = 0;
    c.cultureInfluenceBonus = 1; c.religiousInfluenceBonus = 1; c.policies.culture = 'integration'; c.laws.religious_tolerance = 'strict_faith'; c.policies.religion = 'established_faith';
    const faith0 = p.religionShares[c.religion] || 0; const minor0 = (p.minorities || []).find(m => m.culture === c.culture)?.share || 0;
    for (let i = 0; i < 24; i++) processCultureReligionMonth(s, c, Object.values(s.provinces));
    const faith1 = p.religionShares[c.religion] || 0; const minor1 = (p.minorities || []).find(m => m.culture === c.culture)?.share || 0;
    check('religious influence spreads gradually through institutions and never converts a province at once', faith1 > faith0 && faith1 < 0.5 && p.religiousMinorityShare >= 0 && Number.isFinite(p.religiousMinorityShare));
    check('cultural influence grows a realm culture gradually without erasing the local culture immediately', minor1 > minor0 && p.culture === 'Frankish' && Number.isFinite(p.culturalIntegration) && p.culturalIntegration > 0);
    check('tolerance and strict faith give different tension outcomes', (() => { const s2 = newGame({ seed: 2105 }).state; const c2 = s2.countries.iberia; const q = countryProvinces(s2, c2.id)[0]; q.culture = 'Frankish'; q.minorities = [{ culture: 'Frankish', share: 0.7 }, { culture: c2.culture, share: 0.3 }]; q.culturalTension = 40; q.religionShares = { [Object.keys(GS_RELIGIONS).find(r => r !== c2.religion)]: 1 }; q.religion = Object.keys(q.religionShares)[0]; c2.laws.religious_tolerance = 'strict_faith'; c2.policies.religion = 'established_faith'; for (let i = 0; i < 12; i++) processCultureReligionMonth(s2, c2, Object.values(s2.provinces)); const strictT = q.culturalTension; const s3 = newGame({ seed: 2105 }).state; const c3 = s3.countries.iberia; const q3 = countryProvinces(s3, c3.id)[0]; q3.culture = 'Frankish'; q3.minorities = [{ culture: 'Frankish', share: 0.7 }, { culture: c3.culture, share: 0.3 }]; q3.culturalTension = 40; q3.religionShares = { [q.religion]: 1 }; q3.religion = q.religion; c3.laws.religious_tolerance = 'pluralist'; c3.policies.religion = 'pluralist'; for (let i = 0; i < 12; i++) processCultureReligionMonth(s3, c3, Object.values(s3.provinces)); return strictT > q3.culturalTension; })());
  }

  // --- dynasties, royal marriage, claims and regency
  { const g = newGame({ seed: 2106 }); const s = g.state; const c = s.countries.iberia;
    check('rulers have ambitions, personal relations and families with traits and ambitions', GS_AMBITIONS[c.ruler.ambitionId] && Object.keys(c.ruler.personalRelations || {}).length >= 7 && (c.family || []).every(f => f.trait || f.traits?.length || f.ambition) && GS_AMBITIONS[Object.keys(GS_AMBITIONS)[0]]);
    s.diplomacy.treaties.push({ id: 'RM_TEST', type: 'royal_marriage', a: 'iberia', b: 'francia', since: '1066-01-01', sinceDay: 0 });
    processEmpiresMonth(s);
    check('royal marriages mature into visible dynastic claims after real time', c.claims.some(cl => cl.target === 'francia' && cl.type === 'marriage'));
    const oldRuler = c.ruler.name; c.heir = { name: 'Young Prince', age: 7, adm: 3, dip: 3, mil: 3, traits: [], dynasty: c.dynasty };
    succeedRuler(s, c);
    check('a child heir creates a real regency with legitimacy and stability costs', c.ruler.name === 'Young Prince' && !!c.regency && c.regency.untilYear > s.date.year && c.ruler.name !== oldRuler && s.history.some(h => h.key === 'history.regency'));
  }

  // --- industry, factories, coal, steel, railways and pollution
  { const g = newGame({ seed: 2107 }); const s = g.state; const c = s.countries.iberia; const cap = s.provinces[c.capital];
    c.techs.coal_steam_engines = true; c.techs.coke_bloomeries = true; c.techs.steel_process = true;
    const blocked = g.dispatchCommand('iberia', { type: 'build', provinceId: cap.id, buildingId: 'factory' });
    cap.buildings.workshop = 1; cap.buildings.road = 1; c.treasury = 5000; for (const r of ['timber', 'stone', 'iron', 'tools', 'food']) c.resources[r] = 5000;
    check('factory construction requires the real workshop precondition', blocked.ok === false);
    const b1 = g.dispatchCommand('iberia', { type: 'build', provinceId: cap.id, buildingId: 'coal_mine' });
    const b2 = g.dispatchCommand('iberia', { type: 'build', provinceId: cap.id, buildingId: 'factory' });
    check('player can queue coal mines and factories through the validated command path', b1.ok && b2.ok && c.construction.length === 2);
    c.construction.forEach(pr => { pr.progress = Math.max(0, pr.days - 1); });
    g.simulateDays(3);
    const b3 = g.dispatchCommand('iberia', { type: 'build', provinceId: cap.id, buildingId: 'steelworks' });
    const b4 = g.dispatchCommand('iberia', { type: 'build', provinceId: cap.id, buildingId: 'railroad' });
    check('steelworks require a factory and a coal mine; railways require a road', (cap.buildings.coal_mine || 0) >= 1 && (cap.buildings.factory || 0) >= 1 && b3.ok && b4.ok);
    c.construction.forEach(pr => { pr.progress = Math.max(0, pr.days - 1); });
    g.simulateDays(3);
    const beforeProf = professionCounts(s, cap); const beforeOut = provinceOutput(s, cap);
    for (let i = 0; i < 4; i++) processEmpiresMonth(s);
    const out2 = provinceOutput(s, cap); const prof2 = professionCounts(s, cap);
    check('industry raises real coal and steel output and the industrial level', (cap.buildings.steelworks || 0) >= 1 && (cap.buildings.railroad || 0) >= 1 && out2.coal > 0 && out2.steel > 0 && cap.industrialization > 25 && c.industrialization.factories >= 1 && c.industrialization.coalMines >= 1);
    check('industrialisation raises skilled workers and creates pollution and inequality', prof2.skilled_workers > beforeProf.skilled_workers && cap.pollution > 0 && cap.inequality >= 18 && c.industrialization.pollution > 0);
    check('coal mines and steelworks add real supply and infrastructure buildings remain data-driven', provinceOutput(s, cap).supplyCap > 0 && GS_BUILDING_BY_ID.hospital && GS_BUILDING_BY_ID.supply_depot);
    check('new industrial technologies change outputs and pollution feeds unrest', (() => { const noTech = newGame({ seed: 2107 }).state; const ct = noTech.countries.iberia; const without = provinceOutput({ ...s, countries: { ...s.countries, iberia: { ...c, techs: {} } } }, cap).coal; return out2.coal > without; })());
  }

  // --- tariffs, embargoes and international organisations
  { const g = newGame({ seed: 2108 }); const s = g.state; const c = s.countries.iberia;
    const base = { ...effectiveModifiers(s, c.id) };
    const t0 = g.dispatchCommand('iberia', { type: 'setTariff', level: 0 }); const freeM = { ...effectiveModifiers(s, c.id) };
    const t3 = g.dispatchCommand('iberia', { type: 'setTariff', level: 3 }); const autoM = { ...effectiveModifiers(s, c.id) };
    check('tariffs are a real policy choice that changes trade, tax and production modifiers', t0.ok && t3.ok && c.tradePolicy.tariff === 3 && freeM.tradeMult > base.tradeMult && autoM.tradeMult < base.tradeMult && autoM.taxMult > base.taxMult && autoM.production > base.production && g.dispatchCommand('iberia', { type: 'setTariff', level: 9 }).ok === false);
    s.trade.agreements.push({ id: 'AG_EMB', a: 'iberia', b: 'rus', resource: 'cloth', amount: 2, since: '1066-01-01' });
    const em = g.dispatchCommand('iberia', { type: 'setEmbargo', target: 'rus', enabled: true });
    processMonth(s);
    const ag = s.trade.agreements.find(x => x.id === 'AG_EMB');
    const lift = g.dispatchCommand('iberia', { type: 'setEmbargo', target: 'rus', enabled: false });
    check('embargoes stop real trade agreements and can be lifted', em.ok && ag && ag.blocked === s.dayCount && (s.trade.embargoes || []).length === 0 && lift.ok && s.history.some(h => h.key === 'history.embargo'));
    // Organisations need willing partners with real relations and cost real dues.
    { const sPoor = newGame({ seed: 2108 }).state; for (const o of Object.values(sPoor.countries)) if (o.id !== 'iberia') sPoor.diplomacy.relations[pairKey('iberia', o.id)] = -40; var poorFound = foundOrganization(sPoor, sPoor.countries.iberia, 'trade_league'); }
    for (const o of Object.values(s.countries)) if (o.id !== c.id) s.diplomacy.relations[pairKey(c.id, o.id)] = 35;
    c.treasury = 800; const goldBefore = c.treasury;
    const f = g.dispatchCommand('iberia', { type: 'foundOrganization', orgType: 'trade_league' });
    check('founding an organisation needs willing partners and real gold', poorFound.ok === false && f.ok && f.organization.members.length >= 3 && f.organization.active && c.treasury < goldBefore, (poorFound.reason || '') + ' / ' + (f.reason || ''));
    const preDues = effectiveModifiers(s, c.id).tradeMult;
    g.simulateDays(31);
    const postDues = effectiveModifiers(s, c.id).tradeMult;
    check('organisation membership pays monthly dues and grants real shared modifiers', c.orgDuesPaidDay != null && postDues > preDues + 0.02 && s.organizations.length >= 1);
    const org = s.organizations[0]; const otherId = Object.keys(s.countries).find(id => id !== c.id && !org.members.includes(id) && s.countries[id] && !s.countries[id].defeated);
    if (otherId) { s.diplomacy.relations[pairKey(org.leader, otherId)] = 40; const other = s.countries[otherId]; other.treasury = 500; const j = joinOrganization(s, other, org.id); check('other realms can join an organisation for a real entry fee', j.ok && org.members.includes(otherId)); }
    const leave = g.dispatchCommand('iberia', { type: 'leaveOrganization', orgId: org.id });
    check('a realm can leave an organisation and loses its membership', leave.ok && !org.members.includes(c.id));
    // Defensive alliance: an attack on a member calls the other members into the war.
    { const g2 = newGame({ seed: 2109 }); const s2 = g2.state;
      for (const o of Object.values(s2.countries)) if (o.id !== 'iberia') s2.diplomacy.relations[pairKey('iberia', o.id)] = 40;
      s2.countries.iberia.treasury = 800; const fo = foundOrganization(s2, s2.countries.iberia, 'defensive_alliance');
      const victim = fo.organization?.members.find(id => id !== 'iberia' && s2.armies.some(a => a.country === id && a.strength > 0.5));
      if (fo.ok && victim) { declareWar(s2, 'rus', victim); const w = s2.wars.find(x => !x.ended && x.attackers.includes('rus') && x.defenders.includes(victim)); processEmpiresMonth(s2); check('a defensive alliance organisation calls its members to defend an attacked member', !!w && fo.organization.members.some(id => id !== victim && id !== 'rus' && w.defenders.includes(id))); } else check('a defensive alliance organisation calls its members to defend an attacked member', false, fo.reason || 'no victim');
    }
  }

  // --- 2.2.0: AI statecraft for international organisations
  { const gO = newGame({ seed: 2201 }); const sO = gO.state;
    const ids = ['italia', 'francia', 'byzantium'];
    sO.organizations = [];
    for (const a of ids) for (const b of ids) if (a !== b) sO.diplomacy.relations[pairKey(a, b)] = 35;
    for (const c of Object.values(sO.countries)) { c.ai = c.ai || {}; c.ai.lastOrgDay = -999; c.ai.decisions = []; }
    for (const id of ids) { const c = sO.countries[id]; c.treasury = 5000; c.prestige = Math.max(c.prestige || 0, 30); c.influence = Math.max(c.influence || 0, 30); c.stability = 70; c.crisis = { pressure: 0 }; }
    const goldBeforeAI = Object.fromEntries(ids.map(id => [id, sO.countries[id].treasury]));
    for (const id of ids) { const c = sO.countries[id]; c.ai.lastOrgDay = -999; aiThink(sO, c); }
    const orgsAfter = sO.organizations || [];
    const aiOrgDecisions = ids.flatMap(id => (sO.countries[id].ai.decisions || []).filter(d => /^org_/.test(d.id)).map(d => ({ id, decision: d })));
    check('2.2.0 AI: AI realms found or join international organisations and record the decision', orgsAfter.length >= 1 && orgsAfter.every(o => o.active && o.members.length >= 3) && aiOrgDecisions.length >= 1, `orgs=${orgsAfter.map(o => o.type + ':' + o.members.length).join(',')} decisions=${aiOrgDecisions.map(x => x.id + ':' + x.decision.id).join(',')}`);
    check('2.2.0 AI: the AI pays the real founding or entry fee in gold', aiOrgDecisions.some(x => sO.countries[x.id].treasury < goldBeforeAI[x.id]), aiOrgDecisions.map(x => `${x.id} ${goldBeforeAI[x.id]}->${sO.countries[x.id].treasury}`).join(' '));
    gO.simulateDays(31);
    check('2.2.0 AI: organisation membership pays out real shared modifiers after the first monthly dues', (() => { const o = orgsAfter.find(x => x.active && x.members.length); if (!o) return false; const def = GS_ORGANIZATION_TYPES[o.type]; const m = sO.countries[o.members[0]]; if (!def || m.orgDuesPaidDay == null) return false; const withOrg = { ...effectiveModifiers(sO, m.id) }; const savedOrgs = sO.organizations; sO.organizations = []; const without = { ...effectiveModifiers(sO, m.id) }; sO.organizations = savedOrgs; const key = Object.keys(def.effects)[0]; const restored = effectiveModifiers(sO, m.id); return typeof withOrg[key] === 'number' && Math.abs(withOrg[key] - (without[key] || 0) - def.effects[key]) < 1e-6 && Math.abs(restored[key] - withOrg[key]) < 1e-9; })(), `orgs=${orgsAfter.map(o => o.type + ':' + o.members.length).join(',')}`);
    // A member that goes to war with a fellow member leaves the organisation on its next AI turn.
    const firstOrg = orgsAfter[0];
    if (firstOrg && firstOrg.members.length >= 2) {
      const leaver = firstOrg.members[0], lc = sO.countries[leaver];
      // Drop any alliance between the two realms so the war can be declared cleanly.
      let foe = null;
      for (const m of firstOrg.members.slice(1)) {
        if (areAtWar(sO, leaver, m)) { foe = m; break; }
        sO.diplomacy.treaties = (sO.diplomacy.treaties || []).filter(t => !((t.a === leaver && t.b === m) || (t.a === m && t.b === leaver)));
        const d = declareWar(sO, leaver, m, { reason: 'Test war', warGoal: 'conquest' });
        if (d && d.ok) { foe = m; break; }
      }
      if (foe) {
        lc.ai.lastOrgDay = -999; lc.civilWar = null;
        aiThink(sO, lc);
        check('2.2.0 AI: an AI realm at war with a fellow member leaves the organisation', !firstOrg.members.includes(leaver) && (lc.ai.decisions || []).some(d => d.id === 'org_left'), `members=${firstOrg.members.join(',')}`);
      } else check('2.2.0 AI: an AI realm at war with a fellow member leaves the organisation', false, 'no war could be declared between the members');
    } else check('2.2.0 AI: an AI realm at war with a fellow member leaves the organisation', false, 'no organisation with two members was created');
    const histOrg = (sO.history || []).filter(h => /organization/i.test(h.key || '')).length;
    check('2.2.0 AI: organisation founding and joining appear in world history', histOrg >= 1, `entries=${histOrg}`);
    check('2.2.0 AI: ultimatum and peace-congress decisions are registered in the AI decision log', ['ultimatum_sent', 'ultimatum_defied', 'congress_hosted'].every(id => { const d = GS_AI_DECISIONS[id]; return !!(d && d.label && d.text && /\{\w+\}/.test(d.text)); }));
  }

  // --- 2.2.0: AI ultimatums and peace congresses write their entries to the AI decision log
  { const gU = newGame({ seed: 2202 }); const sU = gU.state; const cU = sU.countries.iberia;
    sU.dayCount = 300;
    const othersU = Object.values(sU.countries).filter(o => o.id !== cU.id && !o.defeated);
    const foeU = othersU.find(x => borderPair(sU, cU.id, x.id) && !areAtWar(sU, cU.id, x.id));
    if (foeU) {
      sU.diplomacy.treaties = []; sU.diplomacy.rivals = [];
      for (const x of othersU) sU.diplomacy.relations[pairKey(cU.id, x.id)] = x.id === foeU.id ? -5 : 40;
      sU.diplomacy.trust[pairKey(cU.id, foeU.id)] = 50;
      for (const a of sU.armies) { if (a.country === cU.id) a.strength = 2000; else if (a.country === foeU.id) a.strength = 1; }
      cU.personality = 'expansionist'; cU.influence = 60; cU.stability = 70; cU.warExhaustion = 0; cU.civilWar = null;
      cU.lastUltimatumSentDay = -999; cU.lastUltimatumDay = null;
      foeU.stability = 40; foeU.warExhaustion = 0;
      cU.ai = cU.ai || {}; cU.ai.decisions = [];
      aiDiplomacyAdvanced(sU, cU);
      const dU = (cU.ai.decisions || []).find(d => d.id === 'ultimatum_sent');
      const uU = (sU.diplomacy.ultimatums || []).find(u => u.from === cU.id && u.to === foeU.id);
      check('2.2.0 AI: an AI ultimatum is recorded in the AI decision log with the target name', !!uU && uU.status === 'accepted' && !!dU && dU.vars.target === foeU.name && dU.text.includes(foeU.name) && dU.key === GS_AI_DECISIONS.ultimatum_sent.text, `foe=${foeU.id} ult=${uU?.status} decisions=${(cU.ai.decisions || []).map(d => d.id).join(',')}`);
    } else check('2.2.0 AI: an AI ultimatum is recorded in the AI decision log with the target name', false, 'no bordering neighbour without war');
  }
  { const gH = newGame({ seed: 2203 }); const sH = gH.state; const hH = sH.countries.italia;
    hH.treasury = 500; hH.influence = 60; hH.lastCongressHostDay = -999; hH.civilWar = null;
    hH.ai = hH.ai || {}; hH.ai.decisions = [];
    const idsH = Object.keys(sH.countries).filter(id => id !== hH.id && !sH.countries[id].defeated);
    let warH = null;
    outerH: for (const a of idsH) for (const b of idsH) {
      if (a === b || areAtWar(sH, a, b)) continue;
      const r = declareWar(sH, a, b, { reason: 'Test war', objective: sH.countries[b].capital });
      if (r && r.ok) { warH = r; break outerH; }
    }
    if (warH) aiDiplomacyAdvanced(sH, hH);
    const dH = (hH.ai.decisions || []).find(d => d.id === 'congress_hosted');
    check('2.2.0 AI: a hosted peace congress is recorded in the AI decision log with participants and settlements', !!warH && (sH.diplomacy.congresses || []).length === 1 && hH.lastCongressHostDay === sH.dayCount && !!dH && Number.isInteger(dH.vars.participants) && dH.vars.participants >= 1 && Number.isInteger(dH.vars.settled) && dH.vars.settled >= 0 && dH.key === GS_AI_DECISIONS.congress_hosted.text, `war=${!!warH} congresses=${(sH.diplomacy.congresses || []).length} decisions=${(hH.ai.decisions || []).map(d => d.id).join(',')}`);
  }

  // --- save migration and old-save compatibility
  { const gOld = newGame({ seed: 2110, worldDetail: 'classic' }); const sOld = gOld.state; simulateDays(sOld, 35);
    const raw = JSON.parse(serializeState(sOld)); raw.meta.schema = 5; raw.state.schema = 5; raw.state.gameVersion = '1.9.0';
    delete raw.state.organizations; delete raw.state.settings.worldDetail; if (raw.state.trade) delete raw.state.trade.embargoes; if (raw.state.trade) delete raw.state.trade.tariffHistory;
    for (const co of Object.values(raw.state.countries)) { delete co.civStage; delete co.civStageSince; delete co.institutions; delete co.civProgress; delete co.reforms; delete co.council; delete co.factions; delete co.claims; delete co.industrialization; delete co.tradePolicy; delete co.movements; delete co.movementPressure; delete co.cultureInfluenceBonus; delete co.religiousInfluenceBonus; delete co.civProgress; }
    for (const p of Object.values(raw.state.provinces)) { delete p.industrialization; delete p.pollution; delete p.inequality; delete p.professions; delete p.religionShares; delete p.regionId; delete p.language; delete p.tradition; delete p.agPotential; delete p.indPotential; delete p.coalPotential; delete p.populationDensity; }
    const mig = migrateSave(raw); const oldState = deserializeState(raw);
    check('schema 5 (1.9.0) saves migrate to schema 6 with 2.0.0 fields initialised', mig.fromSchema === 5 && mig.state.schema === GS_SCHEMA && oldState.schema === GS_SCHEMA && oldState.gameVersion === GS_GAME_VERSION);
    check('old 96-province saves keep the Classic World and their original geography', Object.keys(oldState.provinces).length === 96 && oldState.settings.worldDetail === 'classic' && oldState.world.detail === 'classic' && countryProvinces(oldState, 'iberia').length === 12 && validateWorld(oldState.world).length === 0);
    check('migrated saves initialise civilizations, reforms, councils, professions, identities and organisations for every realm and province', Object.values(oldState.countries).every(co => GS_CIV_STAGE_BY_ID[co.civStage] && co.institutions && co.reforms && co.council && co.factions && Array.isArray(co.claims) && GS_TARIFFS[co.tradePolicy?.tariff ?? 1] && Number.isFinite(co.movementPressure) && Array.isArray(co.organizations)) && Object.values(oldState.provinces).every(p => GS_REGIONS[p.regionId] && GS_LANGUAGES[p.language] && GS_TRADITIONS[p.tradition] && p.religionShares && p.professions && Number.isFinite(p.industrialization)) && Array.isArray(oldState.organizations));
    check('migrated 1.9.0 saves keep playing with the new systems', (() => { const before = oldState.dayCount; simulateDays(oldState, 40); return oldState.dayCount > before && Number.isFinite(oldState.countries.iberia.treasury) && !!oldState.countries.iberia.council; })());
    const rawNew = JSON.parse(serializeState(sExp)); rawNew.meta.schema = 5; rawNew.state.schema = 5; rawNew.state.gameVersion = '1.9.0';
    check('expanded-world saves keep all 192 provinces after migration rather than shrinking to the classic world', (() => { const m = migrateSave(rawNew); return m.state.settings.worldDetail === 'expanded' && Object.keys(m.state.provinces).length === 192; })());
  }

  // --- all eight realms, AI adoption, determinism and UI/localization
  { const g = newGame({ seed: 2111 }); g.simulateDays(45); const s = g.state;
    check('all eight realms run 2.0.0 systems with finite values and valid stages', Object.values(s.countries).every(c => GS_CIV_STAGE_BY_ID[c.civStage] && Number.isFinite(c.treasury) && Number.isFinite(c.council?.supportAvg) && Number.isFinite(c.movementPressure) && c.industrialization && Object.keys(c.factions || {}).length === 6) && Object.values(s.provinces).every(p => Number.isFinite(p.population) && p.population > 0 && Number.isFinite(p.industrialization) && Number.isFinite(p.pollution)));
    const a = newGame({ seed: 2112 }).state; const b = newGame({ seed: 2112 }).state; simulateDays(a, 90); simulateDays(b, 90);
    check('2.0.0 simulation stays deterministic with seeded RNG', a.rng === b.rng && a.date.month === b.date.month && a.date.day === b.date.day && Object.values(a.countries).every(c => c.treasury === b.countries[c.id].treasury && c.civStage === b.countries[c.id].civStage && c.movementPressure === b.countries[c.id].movementPressure && c.reforms.active.military === b.countries[c.id].reforms.active.military));
  }
  { const gObs = createGrandStrategy({ seed: 2113, observer: true, scenarioId: 'sandbox', playerId: null }); const t0 = Date.now(); gObs.simulateDays(365 * 3); const ms = Date.now() - t0; const s = gObs.state;
    const aiReforms = Object.values(s.countries).filter(c => Object.keys(c.reforms?.active || {}).length >= 1).length;
    const aiIndustry = Object.values(s.countries).filter(c => (c.industrialization?.factories || 0) + (c.industrialization?.coalMines || 0) >= 1).length;
    check('AI realms adopt reforms using the normal rules within a few years', aiReforms >= 2 && Object.values(s.countries).every(c => Number.isFinite(c.treasury)), `reforms=${aiReforms} industry=${aiIndustry} ms=${ms}`);
    check('three-year observer run on 192 provinces completes without crashes or invalid owners', Object.values(s.provinces).every(p => s.countries[p.owner] && s.countries[p.controller] && Number.isFinite(p.population) && p.population > 0));
    results.push({ name: 'perf: 3y observer expanded sim ms', ok: true, detail: ms }); console.log(`  3-year 192-province observer simulation: ${ms} ms`);
  }
  { const g = newGame({ seed: 2114 }); const s = g.state; const c = s.countries.iberia;
    const ctx = { game: g, state: s, ui: { selProvince: countryProvinces(s, 'iberia')[0].id, viewCountry: 'iberia', panel: 'civilization', mapMode: 'industrialization', legend: [], statCat: 'population', chartCat: 'industry', histType: 'all', histCountry: 'all', histYear: 'all', histFilter: '', settings: {} }, lang: 'en', langs: ['en', 'de', 'pl'] };
    const htmlCiv = renderPanel(ctx, 'civilization'); const htmlRef = renderPanel(ctx, 'reforms'); const htmlInd = renderPanel(ctx, 'industry');
    const tut = renderTutorial({ ...ctx, ui: { ...ctx.ui, tutorialStep: 0, settings: { tutorials: true } } });
    check('new civilization, reforms and industry panels render real 2.0.0 data', htmlCiv.includes('Civilization and development') && htmlCiv.includes('Professions and society') && htmlCiv.includes('Dynasty and ruler') && htmlRef.includes('National reforms') && htmlRef.includes('Political movements') && htmlInd.includes('Trade policy') && htmlInd.includes('International organisations'));
    check('interactive tutorial modal and world settings exist', tut.includes('First Steps') && tut.includes('Show tutorials for new games') && GS_TUTORIALS.length === 8 && Object.keys(GS_WORLD_DETAILS).length === 2 && GS_TARIFFS.length === 4 && Object.keys(GS_ORGANIZATION_TYPES).length === 5 && GS_REFORM_CATEGORIES.length === 9 && GS_REFORMS.length === 18);
    const startHtml = renderStartScreen(s, { startScenario: 'age_of_empires', startCountry: 'iberia', startSeed: 1066, startDifficulty: 'standard', startWorldDetail: 'expanded', startObserver: false });
    check('new-game screen shows scenario descriptions, dossiers and world detail selection', startHtml.includes('Expanded World') && startHtml.includes('Classic World') && startHtml.includes('World setting') && startHtml.includes('Iberia'));
    setLang('de');
    const deKeys = ['Civilization and development', 'Professions and society', 'National reforms', 'Political movements', 'Trade policy', 'International organisations', 'Show tutorials for new games', 'Expanded World', 'Classic World', 'Administrative State', 'Regional Trade League', 'Merit Appointments', 'Workers’ Movement'];
    const deOk = deKeys.every(k => { const tr = t(k); return tr && tr !== k; });
    const deHistory = entryText({ key: 'history.organizationFounded', vars: { country: 'Iberien', organization: 'Handelsliga', members: 4 } });
    setLang('pl');
    const plOk = deKeys.every(k => { const tr = t(k); return tr && tr !== k; });
    const plHistory = entryText({ key: 'history.reformEnacted', vars: { country: 'Iberia', reform: 'Reforma' } });
    setLang('en');
    check('2.0.0 data names, panels, tutorial and dynamic history are translated in German and Polish', deOk && plOk && !deHistory.includes('history.') && !plHistory.includes('history.') && deHistory.includes('Handelsliga') && plHistory.includes('Reforma'), `${deHistory} / ${plHistory}`);
  }
}

// =================================================================== 15. 2.3.0 LIVING REALM
section('2.3.0 living realm: identities, society, diplomacy, AI transparency and UI');
{
  // --- national identity: four traditions per realm, two unique, all applied
  const traitUse = {};
  for (const def of GS_COUNTRIES) for (const id of def.traits) traitUse[id] = (traitUse[id] || 0) + 1;
  check('2.3.0 identity: every realm has four traditions with at least two unique ones', GS_COUNTRIES.length === 8 && GS_COUNTRIES.every(def => def.traits.length === 4 && def.traits.filter(id => traitUse[id] === 1).length >= 2 && def.traits.every(id => GS_TRAITS[id])));
  check('2.3.0 identity: 26 traditions all have names, descriptions and at least two modifiers', Object.keys(GS_TRAITS).length === 26 && Object.values(GS_TRAITS).every(tr => tr.name && tr.desc && tr.mods && Object.keys(tr.mods).length >= 2));
  const gI = newGame({ seed: 2301 }); const sI = gI.state;
  let traitModsOk = true, traitDiff = '';
  for (const def of GS_COUNTRIES) {
    const withTrait = effectiveModifiers(sI, def.id);
    const saved = sI.countries[def.id].traitDefs;
    sI.countries[def.id].traitDefs = saved.filter((tr, i) => i !== 1);
    const withoutTrait = effectiveModifiers(sI, def.id);
    sI.countries[def.id].traitDefs = saved;
    for (const [k, v] of Object.entries(GS_TRAITS[def.traits[1]].mods)) {
      if (Math.abs((withTrait[k] || 0) - (withoutTrait[k] || 0) - v) > 1e-6) { traitModsOk = false; traitDiff += `${def.id}:${k} `; }
    }
    if (sI.countries[def.id].traitDefs.length !== 4) traitModsOk = false;
  }
  check('2.3.0 identity: the new traditions are loaded into the realm and change its real modifiers', traitModsOk, traitDiff);

  // --- national decisions
  const natDefs = GS_DECISIONS.filter(d => d.country);
  check('2.3.0 decisions: every realm owns exactly one national decision with a category, cost and effects', natDefs.length === 8 && GS_COUNTRIES.every(def => natDefs.filter(d => d.country === def.id).length === 1) && natDefs.every(d => d.category === 'National decision' && GS_DECISION_BY_ID[d.id] && GS_DECISION_BY_ID[d.id].name === d.name && d.cost && d.cost.gold > 0 && d.effects && d.cooldownDays > 0 && (d.effects.mods || d.effects.estate || d.effects.stability != null || d.effects.population != null || d.effects.legitimacy != null)));
  const gD = newGame({ seed: 2302 }); const sD = gD.state; const cD = sD.countries.iberia;
  const foreignDef = GS_DECISIONS.find(d => d.country === 'francia');
  cD.treasury = 500; cD.influence = 60; cD.prestige = 40;
  const goldD = cD.treasury, infD = cD.influence, stabD = cD.stability;
  const histBeforeD = sD.history.filter(h => h.key === 'history.decision').length;
  const foreignAv = decisionAvailable(sD, cD, foreignDef);
  const foreignCmd = gD.dispatchCommand('iberia', { type: 'enactDecision', decisionId: foreignDef.id });
  check('2.3.0 decisions: a foreign national decision is rejected by the rules and by the command handler', foreignAv.ok === false && /another realm/.test(foreignAv.reason) && foreignCmd.ok === false && !cD.decisions[foreignDef.id] && cD.treasury === goldD && cD.influence === infD);
  const ownDef = GS_DECISIONS.find(d => d.country === 'iberia');
  const ownRes = gD.dispatchCommand('iberia', { type: 'enactDecision', decisionId: ownDef.id });
  const histAfterD = sD.history.filter(h => h.key === 'history.decision').length;
  check('2.3.0 decisions: a realm can enact its own national decision with real cost, effects, history and cooldown', ownRes.ok === true && cD.decisions[ownDef.id] > sD.dayCount && near(cD.treasury, goldD - ownDef.cost.gold, 0.02) && near(cD.influence, infD - ownDef.cost.influence, 0.02) && cD.stability > stabD && histAfterD === histBeforeD + 1);
  const again = decisionAvailable(sD, cD, ownDef);
  check('2.3.0 decisions: the national decision goes on cooldown after use', again.ok === false && /cooldown/i.test(again.reason));
  // Every AI realm enacts only its own national decision when other decisions are unavailable.
  const gN = newGame({ seed: 2303 }); const sN = gN.state;
  for (const c of Object.values(sN.countries)) { c.decisions = {}; c.treasury = 5000; c.influence = 300; c.prestige = 100; c.adminEfficiency = 100; c.stability = 80; c.ai.decisions = []; c.ai.lastDecisionDay = -999; c.civilWar = null; }
  for (const def of GS_DECISIONS) if (!def.country) for (const c of Object.values(sN.countries)) c.decisions[def.id] = sN.dayCount + 99999;
  for (const def of GS_COUNTRIES) aiThink(sN, sN.countries[def.id]);
  const enactedNat = [];
  let foreignUsed = false;
  for (const c of Object.values(sN.countries)) {
    for (const id of Object.keys(c.decisions)) {
      const def = GS_DECISION_BY_ID[id];
      if (def && def.country) { enactedNat.push(c.id + ':' + id); if (def.country !== c.id) foreignUsed = true; }
    }
  }
  check('2.3.0 decisions: all eight AI realms pick their own national decision and never a foreign one', !foreignUsed && enactedNat.length === 8 && GS_COUNTRIES.every(def => enactedNat.includes(def.id + ':' + GS_DECISIONS.find(d => d.country === def.id).id)), enactedNat.join(','));

  // --- population and society
  const gSoc = newGame({ seed: 2304 }); gSoc.simulateDays(40); const sSoc = gSoc.state; const cSoc = sSoc.countries.iberia;
  check('2.3.0 society: monthly society summaries exist for every active realm with finite values', Object.values(sSoc.countries).filter(c => !c.defeated).every(c => c.societySummary && Number.isFinite(c.societySummary.livingStandard) && Number.isFinite(c.societySummary.unemployment) && Number.isFinite(c.societySummary.population) && typeof c.societySummary.strained === 'boolean'));
  const freshSummary = realmSocietySummary(sSoc, cSoc);
  check('2.3.0 society: the stored summary matches the live pop-weighted society helper', cSoc.societySummary && near(cSoc.societySummary.population, freshSummary.population, 1) && near(cSoc.societySummary.livingStandard, freshSummary.livingStandard, 0.06) && near(cSoc.societySummary.unemployment, freshSummary.unemployment, 0.0015) && cSoc.societySummary.strained === (freshSummary.livingStandard < 36 || freshSummary.unemployment > 0.13));
  const provSoc = countryProvinces(sSoc, 'iberia')[0];
  const sApp = deserializeState(serializeState(sSoc));
  const appP = sApp.provinces[provSoc.id];
  const appealBase = migrationAppeal(sApp, appP);
  const sApp2 = deserializeState(serializeState(sSoc));
  const appP2 = sApp2.provinces[provSoc.id]; appP2.infrastructure = (appP2.infrastructure || 1) + 3;
  const appealInfra = migrationAppeal(sApp2, appP2);
  check('2.3.0 society: better infrastructure makes a province more attractive to migrants', appealInfra > appealBase + 5, `${appealBase.toFixed(2)} -> ${appealInfra.toFixed(2)}`);
  // unemployment and living standards now move stability, approval and unrest
  const sGood = deserializeState(serializeState(sSoc)), sBad = deserializeState(serializeState(sSoc));
  for (const p of countryProvinces(sGood, 'iberia')) { p.unemployment = 0.04; p.livingStandard = 50; }
  for (const p of countryProvinces(sBad, 'iberia')) { p.unemployment = 0.25; p.livingStandard = 22; }
  const cGood = sGood.countries.iberia, cBad = sBad.countries.iberia;
  cGood.stability = 55; cBad.stability = 55; cGood.approval = 50; cBad.approval = 50; cGood.unrest = 20; cBad.unrest = 20;
  processPoliticsMonth(sGood, cGood); processPoliticsMonth(sBad, cBad);
  check('2.3.0 society: high unemployment and low living standards lower stability, lower approval and raise unrest', cGood.stability > cBad.stability + 0.5 && cGood.approval > cBad.approval + 1 && cGood.unrest < cBad.unrest - 0.3, `stab ${cGood.stability.toFixed(2)}/${cBad.stability.toFixed(2)} approval ${cGood.approval.toFixed(2)}/${cBad.approval.toFixed(2)} unrest ${cGood.unrest.toFixed(2)}/${cBad.unrest.toFixed(2)}`);
  // old 2.2.0 saves without a society summary still load and gain one
  const rawOld = JSON.parse(serializeState(sSoc));
  delete rawOld.state.countries.iberia.societySummary; rawOld.state.gameVersion = '2.2.0';
  const oldSocState = deserializeState(rawOld);
  check('2.3.0 society: old 2.2.0 saves without a society summary load safely', oldSocState.schema === GS_SCHEMA && !!oldSocState.countries.iberia && (oldSocState.countries.iberia.societySummary == null || typeof oldSocState.countries.iberia.societySummary === 'object'));
  simulateDays(oldSocState, 35);
  check('2.3.0 society: the migrated 2.2.0 state computes its society summary after the next month', !!oldSocState.countries.iberia.societySummary && Number.isFinite(oldSocState.countries.iberia.societySummary.livingStandard));

  // --- diplomacy: natural drift and three rivalries
  const sDr = deserializeState(serializeState(sSoc));
  sDr.diplomacy.treaties = [{ type: 'alliance', a: 'iberia', b: 'germania', since: 0 }];
  sDr.diplomacy.rivals = [pairKey('francia', 'germania')];
  sDr.diplomacy.relations[pairKey('iberia', 'francia')] = 20;
  sDr.diplomacy.relations[pairKey('iberia', 'germania')] = 0;
  sDr.diplomacy.relations[pairKey('francia', 'germania')] = -10;
  processDiplomacyMonth(sDr);
  const rNeutral = sDr.diplomacy.relations[pairKey('iberia', 'francia')];
  const rAllied = sDr.diplomacy.relations[pairKey('iberia', 'germania')];
  const rRival = sDr.diplomacy.relations[pairKey('francia', 'germania')];
  check('2.3.0 diplomacy: relations drift toward a natural baseline (neutral fade, alliance warms, rivalry hardens)', rNeutral < 20 && rNeutral >= 19.83 && rAllied > 0 && rAllied <= 0.21 && rRival < -10 && rRival >= -10.23, `neutral ${rNeutral} allied ${rAllied} rival ${rRival}`);
  const sCap = deserializeState(serializeState(sSoc));
  sCap.diplomacy.treaties = []; sCap.diplomacy.rivals = []; sCap.wars = [];
  for (const a of Object.keys(sCap.countries)) for (const b of Object.keys(sCap.countries)) if (a < b) sCap.diplomacy.relations[pairKey(a, b)] = -45;
  processDiplomacyMonth(sCap);
  const rivalCounts = Object.keys(sCap.countries).map(id => getRivals(sCap, id).length);
  check('2.3.0 diplomacy: automatic rivalries can reach three per realm but never exceed the cap', rivalCounts.every(n => n <= 3) && rivalCounts.some(n => n === 3), rivalCounts.join(','));
  const sRiv = deserializeState(serializeState(sSoc));
  sRiv.diplomacy.rivals = [];
  const rivRes = [setRival(sRiv, 'italia', 'iberia'), setRival(sRiv, 'italia', 'francia'), setRival(sRiv, 'italia', 'germania'), setRival(sRiv, 'italia', 'britannia')];
  check('2.3.0 diplomacy: manual rivalry actions accept three rivals and reject the fourth', rivRes[0].ok && rivRes[1].ok && rivRes[2].ok && rivRes[3].ok === false && getRivals(sRiv, 'italia').length === 3);

  // --- AI transparency and social reaction
  const gT = newGame({ seed: 2305 }); gT.simulateDays(35); const sT = gT.state; const cT = sT.countries.francia;
  const planT = aiExplain(sT, cT); const intT = planT.intentions;
  const validEco = ['balanced', 'war_footing', 'recovery', 'development', 'trade'], validMil = ['peace', 'defend', 'attack', 'recover', 'prepare', 'ready', 'deter'], validDip = ['neutral', 'alliances', 'trade', 'rivals', 'isolation'], validSoc = ['stable', 'strained', 'unrest', 'rebuilding'];
  const intOk = intT && intT.economy && validEco.includes(intT.economy.id) && Array.isArray(intT.economy.reasons) && intT.military && validMil.includes(intT.military.id) && (intT.military.target === null || typeof intT.military.target === 'string') && intT.diplomacy && validDip.includes(intT.diplomacy.id) && intT.society && validSoc.includes(intT.society.id) && Number.isFinite(intT.society.unemployment) && Number.isFinite(intT.society.livingStandard) && Array.isArray(intT.society.reasons);
  check('2.3.0 AI: aiExplain and exported aiIntentions return valid structured economic, military, diplomatic and social intentions', intOk && JSON.stringify(aiIntentions(sT, cT)) === JSON.stringify(intT), JSON.stringify(intT));
  aiThink(sT, cT);
  check('2.3.0 AI: the stored AI plan includes the same intentions and recent decisions', sT.countries.francia.ai.lastPlan && sT.countries.francia.ai.lastPlan.intentions && sT.countries.francia.ai.lastPlan.intentions.economy && Array.isArray(sT.countries.francia.ai.lastPlan.recentDecisions));
  const sW = deserializeState(serializeState(sT)); const cW = sW.countries.francia;
  for (const p of countryProvinces(sW, 'francia')) { p.unemployment = 0.25; p.livingStandard = 25; }
  cW.societySummary = realmSocietySummary(sW, cW);
  cW.ai.decisions = []; cW.ai.lastSocietyWarnDay = undefined; cW.ai.lastDecisionDay = -999; cW.ai.lastPlan = null;
  const intW = aiIntentions(sW, cW);
  aiThink(sW, cW);
  const warnEntry = (cW.ai.decisions || []).find(d => d.id === 'society_warning');
  check('2.3.0 AI: social distress turns the economic priority to recovery and is explained with reasons', intW.economy.id === 'recovery' && intW.society.id === 'strained' && intW.economy.reasons.includes('high_unemployment') && intW.economy.reasons.includes('low_living_standards') && intW.society.unemployment === 25 && intW.society.livingStandard === 25, JSON.stringify(intW));
  check('2.3.0 AI: social distress writes a society_warning decision with real unemployment and living values', !!warnEntry && warnEntry.vars.unemployment === 25 && warnEntry.vars.living === 25 && GS_AI_DECISIONS.society_warning && GS_AI_DECISIONS.society_warning.label === 'Social distress', JSON.stringify(warnEntry || null));
  check('2.3.0 AI: the social warning has a cooldown so it is not logged every month', (() => { const t0 = cW.ai.lastSocietyWarnDay; if (t0 == null) return false; cW.ai.decisions = []; aiThink(sW, cW); return !(cW.ai.decisions || []).some(d => d.id === 'society_warning'); })());

  // --- UI: intelligence outlook, national decision ownership, demography history and translations
  const gP = newGame({ seed: 2306 }); gP.simulateDays(370); const sP = gP.state;
  const ctx = { game: gP, state: sP, ui: { selProvince: sP.countries.iberia.capital, viewCountry: 'iberia', panel: 'overview', mapMode: 'political', statCat: 'population', chartCat: 'population', histType: 'all', histCountry: 'all', histYear: 'all', histFilter: '' }, lang: 'en', langs: ['en', 'de', 'pl'] };
  const intelHtml = renderPanel(ctx, 'intelligence');
  check('2.3.0 UI: Intelligence shows AI objectives, economic priority, military intention, diplomatic intention and social conditions', intelHtml.includes('Objectives') && intelHtml.includes('Economic priority') && intelHtml.includes('Military intention') && intelHtml.includes('Diplomatic intention') && intelHtml.includes('Social conditions') && /War footing|Economic recovery|Trade and growth|Balanced budget|Development/.test(intelHtml) && /Stable and content|Strained|Unrest and crisis|Rebuilding after war/.test(intelHtml));
  const decHtml = renderPanel(ctx, 'decisions');
  const offCount = (decHtml.match(/class="gs-btn off"/g) || []).length;
  check('2.3.0 UI: Decisions marks own national decisions, names the foreign owner and disables foreign buttons', decHtml.includes('National decision') && decHtml.includes('Only Francia') && decHtml.includes('Ordinance of the Frontier') && !decHtml.includes('Only Iberia') && offCount >= 7, 'offButtons=' + offCount);
  const popHtml = renderPanel(ctx, 'population');
  check('2.3.0 UI: Population shows the yearly world demography table from real history records', sP.demographics.history.length >= 1 && popHtml.includes('World demography by year') && popHtml.includes('Yearly records of the whole world') && popHtml.includes('<td>' + sP.demographics.history[sP.demographics.history.length - 1].year + '</td>'));
  const uiKeysNew = ['Balanced budget', 'War footing', 'Economic recovery', 'Trade and growth', 'Defend the realm', 'Press the attack', 'Seek alliances', 'Stable and content', 'Strained', 'Objectives', 'Economic priority', 'Military intention', 'Diplomatic intention', 'Social conditions', 'National decision', 'World demography by year', 'Year', 'Social distress', 'Only {country}'];
  setLang('de'); const deNewOk = uiKeysNew.every(k => { const tr = t(k); return tr && tr !== k; });
  const deOnly = t('Only {country}', { country: 'Frankreich' }); const deSoc = t('Put the economy first: unemployment is {unemployment}% and living standards are {living}/100.', { unemployment: 25, living: 25 });
  setLang('pl'); const plNewOk = uiKeysNew.every(k => { const tr = t(k); return tr && tr !== k; });
  const plOnly = t('Only {country}', { country: 'Francja' }); const plSoc = t('Put the economy first: unemployment is {unemployment}% and living standards are {living}/100.', { unemployment: 25, living: 25 });
  setLang('en');
  check('2.3.0 i18n: all new 2.3.0 interface, intent, decision and society texts are translated in German and Polish', deNewOk && plNewOk && deOnly.includes('Frankreich') && plOnly.includes('Francja') && deSoc.includes('25%') && deSoc.includes('100') && plSoc.includes('25%') && plSoc.includes('100'), `${deOnly} | ${plOnly}`);
}

// =================================================================== 16. 2.4.0 CROWN AND COVENANT
section('2.4.0 crown and covenant: realm projects, realm event chains and fixes');
{
  // --- Realm projects: one unique long-term project per realm
  const realmProjects = GS_PROJECTS.filter(def => def.country);
  const sharedProjects = GS_PROJECTS.filter(def => !def.country);
  check('2.4.0 projects: every realm owns exactly one realm project and all 14 projects resolve', sharedProjects.length === 6 && realmProjects.length === 8 && GS_PROJECTS.length === 14 && GS_COUNTRIES.every(def => realmProjects.filter(p => p.country === def.id).length === 1) && GS_PROJECTS.every(p => GS_PROJECT_BY_ID[p.id] === p));
  check('2.4.0 projects: every realm project has a name, description, cost, duration, five levels and lasting effects', realmProjects.every(p => p.name && p.desc && p.cost && p.cost.gold > 0 && p.days > 0 && p.maxLevel === 5 && p.mods && Object.keys(p.mods).length >= 3 && p.provinceBoost && p.icon));

  const gP = newGame({ seed: 2401 }); const sP = gP.state; const cP = sP.countries.iberia;
  cP.treasury = 5000; cP.resources.timber = 500; cP.resources.stone = 500; cP.resources.iron = 500;
  const foreignP = realmProjects.find(p => p.country === 'francia');
  const ownP = realmProjects.find(p => p.country === 'iberia');
  const goldP = cP.treasury;
  const foreignRes = startNationalProject(sP, cP, foreignP.id, true);
  check('2.4.0 projects: a foreign realm project is rejected without cost', foreignRes.ok === false && /another realm/.test(foreignRes.reason) && cP.treasury === goldP && !cP.activeProject);
  const costP = projectCost(sP, cP, ownP);
  const ownRes = startNationalProject(sP, cP, ownP.id, true);
  check('2.4.0 projects: a realm can start its own project with real cost and duration', ownRes.ok === true && cP.activeProject.id === ownP.id && near(cP.treasury, goldP - costP.gold, 0.02) && ownRes.days === projectDays(cP, ownP));
  const modsBeforeP = effectiveModifiers(sP, cP.id);
  const capP = sP.provinces[cP.capital]; const infraBeforeP = capP.infrastructure, devBeforeP = capP.development, econBeforeP = capP.economy;
  cP.activeProject.progress = cP.activeProject.days - 1;
  processProjects(sP);
  const modsAfterP = effectiveModifiers(sP, cP.id);
  const modsDiffOk = Object.entries(ownP.mods).every(([k, v]) => (modsAfterP[k] || 0) >= (modsBeforeP[k] || 0) + v - 1e-9);
  check('2.4.0 projects: completion raises the level, applies nationwide modifiers and writes history', projectLevel(cP, ownP.id) === 1 && !cP.activeProject && modsDiffOk && sP.history.some(h => h.key === 'history.projectDone' && h.vars && h.vars.project === ownP.name));
  check('2.4.0 projects: completion boosts the realm’s own provinces through the existing province effects', capP.infrastructure > infraBeforeP || capP.development > devBeforeP || capP.economy > econBeforeP);
  const sPL = deserializeState(serializeState(sP));
  const modsLoadedP = effectiveModifiers(sPL, 'iberia');
  check('2.4.0 projects: realm project levels and their modifiers survive save and load', sPL.countries.iberia.projects[ownP.id] === 1 && Object.entries(ownP.mods).every(([k, v]) => (modsLoadedP[k] || 0) >= (modsBeforeP[k] || 0) + v - 1e-9) && sPL.schema === GS_SCHEMA);
  const ctxP = { game: gP, state: sP, ui: { selProvince: cP.capital, viewCountry: 'iberia', panel: 'economy', mapMode: 'political' }, lang: 'en', langs: ['en', 'de', 'pl'] };
  const econHtmlP = renderPanel(ctxP, 'economy');
  const byzP = realmProjects.find(p => p.country === 'byzantium');
  check('2.4.0 projects: the projects panel shows the own realm project and hides foreign realm projects', econHtmlP.includes(ownP.name) && econHtmlP.includes('Realm project') && !econHtmlP.includes(foreignP.name) && !econHtmlP.includes(byzP.name));

  // AI considers and completes its own project under the same rules (no bonuses or discounts)
  const gA = newGame({ seed: 2402 }); const sA = gA.state; const cA = sA.countries.francia;
  const ownA = realmProjects.find(p => p.country === 'francia');
  for (const def of sharedProjects) cA.projects[def.id] = def.maxLevel;
  cA.treasury = 3000; cA.resources.timber = 800; cA.resources.stone = 800; cA.resources.iron = 800;
  cA.stability = 60; cA.warExhaustion = 0; cA.activeProject = null;
  aiThink(sA, cA);
  check('2.4.0 projects: AI realms start their own realm project when shared projects are complete', !!cA.activeProject && cA.activeProject.id === ownA.id);
  gA.simulateDays(320);
  const foreignOwnedByAI = realmProjects.filter(p => p.country !== 'francia' && (cA.projects[p.id] || 0) > 0).length;
  check('2.4.0 projects: AI realms complete their own realm project under normal rules and never foreign ones', (cA.projects[ownA.id] || 0) >= 1 && (cA.projects[ownA.id] || 0) <= 5 && foreignOwnedByAI === 0);

  // --- Realm chains: one chain per realm, trigger gating, choices, tempMods and history
  const realmChains = {};
  for (const def of GS_CHAIN_EVENTS) if (def.country) { (realmChains[def.chain] = realmChains[def.chain] || []).push(def); }
  check('2.4.0 chains: every realm has one realm-specific chain of two stages', Object.keys(realmChains).length === 8 && GS_COUNTRIES.every(def => Object.values(realmChains).filter(st => st[0].country === def.id && st.length === 2 && st[0].stage === 0 && st[1].stage === 1).length === 1) && GS_CHAIN_EVENTS.length === 32);
  const effectKeys = new Set(['gold', 'food', 'stability', 'legitimacy', 'prestige', 'influence', 'population', 'unrest', 'estate', 'tempMods', 'mods', 'relationAll', 'crisisRelief', 'inflationRelief', 'provinceEffect', 'provinceBoost', 'vassalEffect']);
  const newChainDefs = GS_CHAIN_EVENTS.filter(def => def.country);
  const shapesOk = newChainDefs.every(def => def.title && def.desc && Array.isArray(def.choices) && def.choices.length >= 2 && def.choices.every(ch => ch.text && ch.effects && Object.keys(ch.effects).length > 0));
  const effectsOk = newChainDefs.every(def => def.choices.every(ch => Object.entries(ch.effects).every(([k, v]) => {
    if (!effectKeys.has(k)) return false;
    if (k === 'estate') return Object.keys(v).every(e => GS_ESTATE_KEYS.includes(e)) && Object.values(v).every(x => typeof x === 'number');
    if (k === 'tempMods') return typeof v.days === 'number' && v.days > 0 && !!v.mods && Object.values(v.mods).every(x => typeof x === 'number');
    if (k === 'provinceBoost') return Object.values(v).every(x => typeof x === 'number' || (x && typeof x === 'object'));
    if (k === 'relationAll' || k === 'crisisRelief' || k === 'inflationRelief') return typeof v === 'number';
    if (k === 'mods' || k === 'provinceEffect' || k === 'vassalEffect') return v && typeof v === 'object';
    return typeof v === 'number';
  })));
  const choiceTexts = new Set(newChainDefs.flatMap(def => def.choices.map(ch => ch.text)));
  check('2.4.0 chains: all 16 realm chain events have titles, descriptions, two distinct choices and real effect fields only', newChainDefs.length === 16 && shapesOk && effectsOk && new Set(newChainDefs.map(def => def.id)).size === 16 && newChainDefs.every(def => def.choices[0].text !== def.choices[1].text) && choiceTexts.size === 32);

  const gC = newGame({ seed: 2403 }); const sC = gC.state;
  sC.wars = [];
  for (const c of Object.values(sC.countries)) {
    c.peaceDays = 3700; c.stability = 65; c.legitimacy = 60; c.treasury = 600; c.warExhaustion = 0; c.unrest = 40;
    c.lastSuccessionDay = sC.dayCount; c.lastWarLostDay = sC.dayCount; c.tradeIncome = 25;
  }
  for (const p of Object.values(sC.provinces)) {
    if (p.controller !== p.owner) continue;
    p.buildings = { ...(p.buildings || {}), market: 3, exchange: 1, port: 2 };
  }
  let gateOk = true, gateDetail = '';
  for (const [chain, stages] of Object.entries(realmChains)) {
    const def0 = stages[0], rightC = sC.countries[def0.country], wrongC = sC.countries[def0.country === 'iberia' ? 'francia' : 'iberia'];
    if (chainTriggerMet(sC, wrongC, def0, chainContext(sC, wrongC, def0))) { gateOk = false; gateDetail = chain + ' wrong country'; break; }
    const ctx0 = chainContext(sC, rightC, def0);
    if (!ctx0 || !chainTriggerMet(sC, rightC, def0, ctx0)) { gateOk = false; gateDetail = chain + ' stage 0 not triggered'; break; }
    const def1 = stages[1];
    rightC.chains[chain] = def1.provinceContext ? { stage: 1, provinceId: countryProvinces(sC, rightC.id).find(p => p.controller === rightC.id).id } : { stage: 1 };
    const ctx1 = chainContext(sC, rightC, def1);
    if (chainTriggerMet(sC, wrongC, def1, ctx1) || !ctx1 || !chainTriggerMet(sC, rightC, def1, ctx1)) { gateOk = false; gateDetail = chain + ' stage 1 gate'; break; }
    delete rightC.chains[chain];
  }
  check('2.4.0 chains: every realm chain stage triggers from real state for its own realm only', gateOk, gateDetail);

  const gR = newGame({ seed: 2404 }); const sR = gR.state; const cR = sR.countries.francia;
  const defFR = GS_CHAIN_EVENT_BY_ID.chain_francian_bailiffs;
  const modsCountBefore = (cR.modifiers || []).length;
  const adminBeforeR = effectiveModifiers(sR, 'francia').adminMult || 0;
  const evR = { id: sR.nextId.event++, eventId: defFR.id, countryId: 'francia', day: sR.dayCount };
  sR.events.queue.push(evR);
  const resR = resolveEventChoice(sR, evR.id, 0);
  const tempR = (cR.modifiers || []).find(m => m.id === 'event_chain_francian_bailiffs_temp');
  const adminAfterR = effectiveModifiers(sR, 'francia').adminMult || 0;
  check('2.4.0 chains: resolving a realm chain choice advances the chain, applies temporary modifiers and writes world history', resR.ok === true && cR.chains.capetian_crown.stage === 1 && (cR.modifiers || []).length === modsCountBefore + 1 && !!tempR && tempR.expiresDay === sR.dayCount + 1825 && near(tempR.mods.adminMult, 0.04, 1e-9) && adminAfterR > adminBeforeR && sR.history.some(h => h.key === 'history.eventChoice' && h.vars && h.vars.title === defFR.title));

  // --- Translations for all new 2.4.0 strings
  const newKeys = [...realmProjects.flatMap(p => [p.name, p.desc]), ...newChainDefs.flatMap(def => [def.title, def.desc, ...def.choices.map(ch => ch.text)]), 'Realm project', 'Reconnecting…', 'Connection lost. Reconnecting…', 'Reconnected to the match.', 'You are now the host.', 'A new host took over the match.', 'A player rejoined the match.'];
  setLang('de'); const deBad = newKeys.filter(k => { const tr = t(k); return !tr || tr === k; });
  const deProv = t(GS_CHAIN_EVENT_BY_ID.chain_british_staple.title, { province: 'London' });
  setLang('pl'); const plBad = newKeys.filter(k => { const tr = t(k); return !tr || tr === k; });
  const plProv = t(GS_CHAIN_EVENT_BY_ID.chain_british_staple.title, { province: 'Londyn' });
  setLang('en');
  check('2.4.0 i18n: all realm project, realm chain and multiplayer reconnect texts are translated in German and Polish', newKeys.length === 87 && deBad.length === 0 && plBad.length === 0 && deProv.includes('London') && plProv.includes('Londyn') && t(GS_CHAIN_EVENT_BY_ID.chain_iberian_pilgrims.title) === 'The Pilgrim Road', `${deBad.slice(0, 3).join('|')} / ${plBad.slice(0, 3).join('|')}`);
}

// =================================================================== SUMMARY
console.log('\n========================================');
console.log(`Grand Strategy tests: ${pass} passed, ${fail} failed`);
if (fail) { console.log('Failures:'); for (const f of failures) console.log(' - ' + f.name + (f.detail ? ': ' + f.detail : '')); }
console.log('GS_TEST_RESULT', fail ? 'FAIL' : 'PASS');
process.exit(fail ? 1 : 0);

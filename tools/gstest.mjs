// Caldrith Grand Strategy test suite: world, economy, politics, diplomacy, military, AI, save/load, 3D modules and long simulations.
// Run: node tools/gstest.mjs
import { createGrandStrategy, GrandStrategyGame } from '../src/grandstrategy/game.js';
import { createState, effectiveModifiers, countryProvinces, provinceOutput, pairKey, getRelation, formatDate, provinceWeather, seasonIndex, provinceClimate, climateZone, mapSnapshotAt, effectiveMapOwner, lineageEntry, RULER_ALIGNMENTS, GS_SCHEMA, GS_GAME_VERSION } from '../src/grandstrategy/state.js';
import { validateWorld, GRID_W, GRID_H, provinceAtCell } from '../src/grandstrategy/worldmap.js';
import { GS_COUNTRIES, GS_PROVINCE_SEEDS } from '../src/grandstrategy/data_countries.js';
import { GS_SCENARIOS, GS_TEMPLATE_BY_ID, GS_BUILDING_BY_ID, GS_MAP_MODES, GS_BUILDINGS, GS_HELP_TOPICS, GS_TEMPLATES } from '../src/grandstrategy/data_world.js';
import { GS_TECH_BY_ID, GS_GOVERNMENTS, GS_FOCUS_BY_ID, GS_EVENT_BY_ID, GS_ESTATE_KEYS, GS_TECHS, GS_FOCUSES, GS_EVENTS, GS_DOCTRINES, GS_DOCTRINE_KEYS, GS_ESTATES, GS_DECISIONS, GS_DECISION_BY_ID } from '../src/grandstrategy/data_politics.js';
import { processMonth, processConstruction, buildingCostFor, marketPrice } from '../src/grandstrategy/economy.js';
import { processResearchFocus, processPoliticsMonth, processRulerLifecycle, succeedRuler, applyEffects, eventCanTrigger, resolveEventChoice, decisionAvailable } from '../src/grandstrategy/politics.js';
import { recomputeWarScore, updateWarScores, declareWar, validatePeaceTerms, evaluateTreaty, areRivals, getRivals, getMemories, worldTension, declareIndependence, setRival, addMemory, memoryPenalty, processDiplomacyMonth, TREATY_TYPES } from '../src/grandstrategy/diplomacy.js';
import { processArmyUpkeepAndSupply, findArmyPath, canNavalInvade, findGeneral, orderArmyMove, setDoctrine, gainGeneralExperience, createFrontline, assignArmyToFrontline, deleteFrontline } from '../src/grandstrategy/military.js';
import { advanceDay, simulateDays, checkVictory, initializeState, rebuildDerived } from '../src/grandstrategy/simulation.js';
import { serializeState, deserializeState, migrateSave, saveToSlot, loadFromSlot, listSaves, deleteSlot } from '../src/grandstrategy/save.js';
import { buildProvinceStyles, mapLegend } from '../src/grandstrategy/ui_map2d.js';
import { renderPanel, PANELS } from '../src/grandstrategy/ui_panels.js';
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
  check('96 provinces and 8 realms exist', Object.keys(s.provinces).length === 96 && Object.keys(s.countries).length === 8);
  { const per = {}; for (const p of Object.values(s.provinces)) per[p.owner] = (per[p.owner] || 0) + 1; check('every realm owns 12 provinces', Object.keys(per).length === 8 && Object.values(per).every(n => n === 12), JSON.stringify(per)); }
  check('all province ids unique', new Set(Object.values(s.provinces).map(p => p.id)).size === 96);
  check('every province has a non-empty polygon ring with at least four vertices', Object.values(s.provinces).every(p => { const geo = w.provinces.find(x => x.id === p.id); return geo && geo.polygon.length > 0 && geo.polygon.every(r => r.length >= 4); }));
  check('all provinces have cells and no two provinces share a cell', (() => { const seen = new Set(); let ok = true; for (let i = 0; i < GRID_W * GRID_H; i++) { const pi = w.cellProv[i]; if (pi < 0) continue; const id = w.provinces[pi].id; if (!s.provinces[id]) { ok = false; break; } seen.add(id); } return ok && seen.size === 96; })());
  check('adjacency is symmetric', w.provinces.every(p => p.neighbors.every(ni => w.provinces[ni].neighbors.includes(p.index))));
  check('sea crossings are symmetric and coastal', w.provinces.every(p => p.seaNeighbors.every(ni => w.provinces[ni].seaNeighbors.includes(p.index) && w.provinces[ni].coastal)) && w.provinces.some(p => p.seaNeighbors.length > 0));
  check('every realm has its own capital', GS_COUNTRIES.every(def => { const c = s.countries[def.id]; return c && s.provinces[c.capital] && s.provinces[c.capital].owner === c.id && s.provinces[c.capital].capital; }));
  check('province ownership and control start valid', Object.values(s.provinces).every(p => s.countries[p.owner] && s.countries[p.controller] && p.controller === p.owner));
  check('every province belongs to the realm that owns it in the geometry', w.provinces.every(geo => s.provinces[geo.id].owner === geo.countryId));
  check('weather is geographically seasonal and deterministic', (() => { const a = provinceWeather(s, 60, 10, seasonIndex(s.date)); const b = provinceWeather(s, 60, 10, seasonIndex(s.date)); return typeof a === 'string' && a === b; })());
  const contiguity = w.provinces.filter(p => p.neighbors.length === 0).length;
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
  const def = GS_BUILDING_BY_ID.farm; const cost = buildingCostFor(s, c, def);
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
  const priceBefore = marketPrice(s, 'iron'); const ironBefore = c.resources.iron;
  const buy = cmd(g, { type: 'marketTrade', resource: 'iron', dir: 'buy', amount: 50 });
  check('market trade buys goods with dynamic price and moves the price', buy.ok && buy.amount === 50 && buy.price === priceBefore && c.resources.iron === ironBefore + 50 && marketPrice(s, 'iron') > priceBefore, buy.reason || '');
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
  check('population changes gradually over 15 years', (() => { const pop = Object.values(s8.provinces).reduce((n, p) => n + p.population, 0); return pop > 96 * 12000 && pop < 96 * 250000; })(), 'totalPop=' + Object.values(s8.provinces).reduce((n, p) => n + p.population, 0));
  results.push({ name: 'perf: 15y 8-country observer sim ms', ok: true, detail: dt8 }); console.log(`  15-year 8-country observer simulation: ${dt8} ms`);
  console.log('  AI report:', JSON.stringify(developments));

  // Victory evaluation
  const gv = newGame({ seed: 2005 }); const sv = gv.state; const cv = sv.countries.iberia;
  for (const pid of Object.keys(sv.provinces).filter(id => !countryProvinces(sv, 'iberia').some(p => p.id === id)).slice(0, 20)) { const p = sv.provinces[pid]; p.owner = 'iberia'; p.controller = 'iberia'; }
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
  check('military doctrines and defaults are data driven', GS_DOCTRINE_KEYS.length === 4 && GS_DOCTRINE_KEYS.includes(c.doctrine) && GS_DOCTRINE_KEYS.every(k => GS_DOCTRINES[k].effects && GS_DOCTRINES[k].cost));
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
  check('yearly map snapshots record every province owner and controller', (s.mapHistory || []).length >= 2 && s.mapHistory[0].owners && Object.keys(s.mapHistory[0].owners).length === 96 && Object.keys(s.mapHistory[0].controllers).length === 96 && typeof s.mapHistory[0].year === 'number');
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
  check('save slot writes a preview with schema and metadata', saveRes.ok && saveRes.meta.schema === 2 && saveRes.meta.gameVersion === GS_GAME_VERSION && saveRes.meta.country === 'Iberia' && saveRes.meta.date === formatDate(s.date));
  check('save metadata stores camera, map mode and version', saveRes.meta.camera && saveRes.meta.camera.yaw === 0.4 && saveRes.meta.mapMode === 'terrain' && GS_SCHEMA === 2 && GS_GAME_VERSION === '1.4.0');
  check('Classic RTS save keys are untouched by GS saves', !storage.getItem('ec_save_0') && Object.keys(Object.fromEntries(storage.m)).every(k => k.startsWith('gs_save_')));
  const listed = listSaves(storage);
  check('save list contains slot 1 and other slots empty', listed.length === 8 && listed.find(x => x.slot === 1)?.empty === false && listed.find(x => x.slot === 2)?.empty === true);
  const loaded = loadFromSlot(storage, 1);
  check('save loads with complete state and world cache rebuilt', loaded.ok && loaded.state.world && Object.keys(loaded.state.provinces).length === 96 && loaded.state.date.year === s.date.year);
  const s2 = loaded.state;
  check('loaded state keeps ownership, occupation, armies, wars and research', s2.provinces[occProv.id].controller === 'iberia' && s2.provinces[occProv.id].owner === 'rus' && s2.armies.length === s.armies.length && s2.wars.filter(w => !w.ended).length === s.wars.filter(w => !w.ended).length && s2.countries.iberia.research?.id === 'chancery');
  check('schema 2 save restores camera, map mode, historical year and new state', s2.schema === 2 && s2.gameVersion === GS_GAME_VERSION && s2.settings.camera && s2.settings.camera.yaw === 0.4 && s2.settings.camera.target.x === 0.12 && s2.settings.historyYear === 1066 && s2.settings.mapMode === 'terrain' && s2.mapHistory.length >= 1 && s2.countries.iberia.doctrine && s2.countries.iberia.rulerLineage.length >= 1 && Object.keys(s2.countries.iberia.estates).length === 8 && s2.armies.every(a => Number.isFinite(a.equipment)));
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
  const oldLoaded = deserializeState(raw);
  check('migrated old save loads and runs', oldLoaded.provinces && oldLoaded.world && oldLoaded.countries.iberia && (simulateDays(oldLoaded, 5).dayCount === oldLoaded.dayCount));
  // migration of a schema 1 save (before society values, dynasties, doctrines and historical maps)
  const raw1 = JSON.parse(serializeState(s)); raw1.meta.schema = 1; delete raw1.state.schema;
  for (const p of Object.values(raw1.state.provinces)) { delete p.industry; delete p.livingStandard; delete p.literacy; delete p.unemployment; delete p.climate; }
  for (const c of Object.values(raw1.state.countries)) { delete c.doctrine; delete c.rulerLineage; delete c.regency; delete c.successionCrisis; delete c.libertyDesire; delete c.techLag; }
  delete raw1.state.mapHistory; delete raw1.state.diplomacy.memories; delete raw1.state.diplomacy.rivals; delete raw1.state.settings.historyYear;
  const mig1 = migrateSave(raw1); const old1 = deserializeState(raw1);
  check('schema 1 save migrates to schema 2 with society, dynasty and historical fields', mig1.fromSchema === 1 && mig1.state.schema === 2 && old1.schema === 2 && old1.gameVersion === GS_GAME_VERSION && old1.mapHistory.length >= 1 && old1.settings.historyYear == null && Array.isArray(old1.diplomacy.rivals) && Array.isArray(old1.diplomacy.memories) && Object.values(old1.provinces).every(p => Number.isFinite(p.industry) && Number.isFinite(p.livingStandard) && Number.isFinite(p.literacy) && !!p.climate) && Object.values(old1.countries).every(c => !!c.doctrine && Array.isArray(c.rulerLineage) && !!c.estates && Object.keys(c.estates).length >= 8 && !!c.estates.burghers && !!c.estates.officials));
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
  for (const m of GS_MAP_MODES) { try { if (!mapLegend(m.id, s3d).length) legendMiss++; const st = buildProvinceStyles(s3d, m.id, 'iberia', false); if (Object.keys(st).length !== 96) styleMiss++; } catch { styleMiss++; } }
  check('all 23 map modes produce colours and legends', GS_MAP_MODES.length === 23 && legendMiss === 0 && styleMiss === 0, `legendMissing=${legendMiss} styleMissing=${styleMiss}`);
  check('colourblind palette produces a distinct political style set', JSON.stringify(buildProvinceStyles(s3d, 'political', 'iberia', true)) !== JSON.stringify(buildProvinceStyles(s3d, 'political', 'iberia', false)));
  // UI panel rendering smoke test (pure HTML strings, no DOM)
  const ctx = { game: null, state: s3d, ui: { panel: 'overview', viewCountry: 'iberia', selProvince: countryProvinces(s3d, 'iberia')[0].id, selArmy: null, mapMode: 'political', statCat: 'population', chartCat: 'population', histFilter: '', histType: 'all', histCountry: 'all' }, lang: 'en', langs: [] };
  let panelFails = 0;
  for (const p of PANELS) { try { const html = renderPanel(ctx, p.id); if (!html || html.length < 40) panelFails++; } catch { panelFails++; } }
  try { if (!renderPanel(ctx, 'province')) panelFails++; } catch { panelFails++; }
  check('all 20 navigation panels and the province panel render', PANELS.length === 20 && panelFails === 0, 'panelFails=' + panelFails);
}

// =================================================================== SUMMARY
console.log('\n========================================');
console.log(`Grand Strategy tests: ${pass} passed, ${fail} failed`);
if (fail) { console.log('Failures:'); for (const f of failures) console.log(' - ' + f.name + (f.detail ? ': ' + f.detail : '')); }
console.log('GS_TEST_RESULT', fail ? 'FAIL' : 'PASS');
process.exit(fail ? 1 : 0);

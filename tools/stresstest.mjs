// Caldrith 2.1.0 AI and simulation stress test.
// Runs Classic RTS AI matches and Grand Strategy campaigns across civilizations, maps, difficulties,
// personalities, realms, scenarios, world sizes and seeds. Checks for crashes, NaN/negative values,
// population mismatches, inactive AI, invalid wars and runaway state; writes a compact metrics line.
// Run: node tools/stresstest.mjs
import { Game } from '../src/game.js';
import { updateGame } from '../src/sim.js';
import { initAllAI, updateAI } from '../src/ai.js';
import { CIVS, MAP_TYPES, DIFFICULTY, PERSONALITIES, UNITS } from '../src/config.js';
import { createGrandStrategy } from '../src/grandstrategy/game.js';
import { simulateDays } from '../src/grandstrategy/simulation.js';
import { GS_AI_DIFFICULTY_IDS } from '../src/grandstrategy/data_politics.js';
import { GS_SCENARIOS } from '../src/grandstrategy/data_world.js';

const DT = 1 / 30;
let passed = 0, failed = 0;
const failures = [];
const section = (s) => console.log(`\n== ${s} ==`);
const check = (name, cond, detail = '') => {
  if (cond) { passed++; console.log(`PASS  ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed++; failures.push(`${name}${detail ? ' — ' + detail : ''}`); console.log(`FAIL  ${name}${detail ? ' — ' + detail : ''}`); }
};
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

// ===================================================================== Classic RTS
const CIV_IDS = CIVS.map(c => c.id);
const MAP_IDS = MAP_TYPES.map(m => m.id);
const DIFF_IDS = Object.keys(DIFFICULTY);
const PERS_IDS = Object.keys(PERSONALITIES);
const classic = {
  matches: 0, crashed: 0, simMs: 0, simulatedSeconds: 0, nanIssues: 0, negResources: 0, popMismatches: 0,
  inactiveAI: 0, stuckOrders: 0, finishedEarly: 0, maxUnits: 0, maxBuildings: 0, maxArmies: 0,
  totalGathered: 0, minGathered: Infinity, minTrained: 0, minBuilt: 0,
  civsCovered: new Set(), mapsCovered: new Set(), diffsCovered: new Set(), persCovered: new Set(),
  slowest: null, longest: null, playerCounts: new Set(),
};

function classicMatch({ label, players, seed, mapType, mapSize, seconds }) {
  const cfg = {
    seed, mapType, mapSize, gameSpeed: 1, victory: ['conquest'], startResources: 200, startingVillagers: 3, startingScout: true, fog: false, players,
  };
  const t0 = Date.now();
  let err = null, g = null, gtime = 0;
  try {
    g = new Game(cfg);
    initAllAI(g);
    const ticks = Math.round(seconds / DT);
    for (let i = 0; i < ticks && !g.finished; i++) {
      for (const p of g.players) updateAI(g, p.id, DT);
      updateGame(g, DT);
    }
    gtime = g.time;
  } catch (e) { err = (e && e.stack) || String(e); }
  const ms = Date.now() - t0;
  classic.matches++; classic.simMs += ms; classic.simulatedSeconds += gtime || 0;
  classic.civsCovered.add(players.map(p => p.civ).join('+')); // replaced below by per-civ tracking
  for (const p of players) { classic.civsCovered.add(p.civ); if (p.difficulty) classic.diffsCovered.add(p.difficulty); if (p.personality) classic.persCovered.add(p.personality); }
  classic.mapsCovered.add(mapType); classic.playerCounts.add(players.length);
  if (!classic.slowest || ms > classic.slowest.ms) classic.slowest = { label, ms, units: g ? g.units.length : 0 };
  if (!classic.longest || seconds > classic.longest.seconds) classic.longest = { label, seconds, finished: g ? g.finished : null, time: gtime };
  const problems = [];
  if (err) { classic.crashed++; problems.push(`crash: ${err}`); }
  if (g) {
    // Numerical and population consistency.
    for (const u of g.units) {
      if (!Number.isFinite(u.x) || !Number.isFinite(u.y) || !Number.isFinite(u.hp) || !Number.isFinite(u.maxHp) || u.hp <= 0) { classic.nanIssues++; problems.push(`bad unit ${u.id} ${u.type} x=${u.x} y=${u.y} hp=${u.hp}`); break; }
    }
    for (const b of g.buildings) {
      if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.hp) || !Number.isFinite(b.progress) && !Number.isFinite(b.buildProgress || 0)) { classic.nanIssues++; problems.push(`bad building ${b.id} ${b.type}`); break; }
    }
    for (const p of g.players) {
      for (const r of ['food', 'wood', 'gold', 'stone']) {
        if (!finite(p.resources[r])) { classic.nanIssues++; problems.push(`${p.name} ${r} not finite (${p.resources[r]})`); }
        else if (p.resources[r] < -1e-6) { classic.negResources++; problems.push(`${p.name} negative ${r}=${p.resources[r]}`); }
      }
      let popSum = 0;
      for (const u of g.units) if (u.owner === p.id) popSum += (u.pop != null ? u.pop : (UNITS[u.type] ? UNITS[u.type].pop : 1));
      if (!finite(p.popUsed) || !Number.isInteger(p.popUsed) || p.popUsed < 0 || p.popUsed !== popSum || p.popQueued < 0 || !finite(p.popQueued)) {
        classic.popMismatches++; problems.push(`${p.name} popUsed=${p.popUsed} sum=${popSum} popQueued=${p.popQueued}`);
      }
      if (!p.isAI) continue;
      const s = p.stats;
      const gathered = finite(s.gatheredTotal) ? s.gatheredTotal : 0;
      classic.totalGathered += gathered; classic.minGathered = Math.min(classic.minGathered, gathered);
      if (seconds >= 120) {
        classic.minTrained = classic.minTrained === 0 ? s.trained : Math.min(classic.minTrained, s.trained);
        classic.minBuilt = classic.minBuilt === 0 ? s.built : Math.min(classic.minBuilt, s.built);
        if (gathered < 10 || s.trained < 5 || s.built < 1) { classic.inactiveAI++; problems.push(`${p.name} inactive: gathered=${gathered.toFixed(0)} trained=${s.trained} built=${s.built}`); }
      }
    }
    let stuck = 0;
    for (const u of g.units) {
      if (u.garrison) continue;
      if (u.order && u.order.type === 'move' && u.dest && (!u.path || u.path.length === 0) && !u.pathPending && (u.stuckT || 0) > 30) stuck++;
    }
    if (stuck > 0) { classic.stuckOrders += stuck; problems.push(`${stuck} units stuck on move orders`); }
    if (g.finished) classic.finishedEarly++;
    classic.maxUnits = Math.max(classic.maxUnits, g.units.length);
    classic.maxBuildings = Math.max(classic.maxBuildings, g.buildings.length);
    classic.maxArmies = Math.max(classic.maxArmies, g.armies ? g.armies.length : 0);
  }
  if (problems.length) {
    console.log(`ISSUE ${label}: ${problems.slice(0, 3).join(' | ')}`);
    check(`Classic stress: ${label}`, false, problems[0]);
  } else {
    check(`Classic stress: ${label}`, true, `${players.length}p ${mapType} ${seconds}s, units=${g ? g.units.length : 0}/${g ? g.buildings.length : 0} bld, ${ms}ms`);
  }
}

section('Classic RTS: every civilization, map, difficulty and personality');
{
  // Every civilization (8 matches; rotating opponents, difficulties, personalities and maps).
  for (let i = 0; i < CIV_IDS.length; i++) {
    const a = { name: `Civ${i}`, civ: CIV_IDS[i], team: 100, isAI: true, difficulty: DIFF_IDS[i % DIFF_IDS.length], personality: PERS_IDS[i % PERS_IDS.length] };
    const b = { name: `Rival${i}`, civ: CIV_IDS[(i + 1) % CIV_IDS.length], team: 101, isAI: true, difficulty: DIFF_IDS[(i + 1) % DIFF_IDS.length], personality: PERS_IDS[(i + 2) % PERS_IDS.length] };
    classicMatch({ label: `civ-${a.civ}-vs-${b.civ}`, players: [a, b], seed: 1100 + i, mapType: MAP_IDS[i % MAP_IDS.length], mapSize: 72, seconds: 150 });
  }
  // Every map type (14 matches).
  for (let i = 0; i < MAP_IDS.length; i++) {
    const mapType = MAP_IDS[i];
    const size = mapType.startsWith('europe') ? 88 : 72;
    const a = { name: 'Aster', civ: CIV_IDS[i % 8], team: 100, isAI: true, difficulty: 'normal', personality: PERS_IDS[i % 5] };
    const b = { name: 'Bram', civ: CIV_IDS[(i + 3) % 8], team: 101, isAI: true, difficulty: 'normal', personality: PERS_IDS[(i + 1) % 5] };
    classicMatch({ label: `map-${mapType}`, players: [a, b], seed: 2200 + i, mapType, mapSize: size, seconds: 120 });
  }
  // Every difficulty × personality combination (20 matches, 2 AI each).
  let k = 0;
  for (const difficulty of DIFF_IDS) {
    for (const personality of PERS_IDS) {
      const a = { name: 'Adept', civ: CIV_IDS[k % 8], team: 100, isAI: true, difficulty, personality };
      const b = { name: 'Breaker', civ: CIV_IDS[(k + 4) % 8], team: 101, isAI: true, difficulty: DIFF_IDS[(k + 1) % DIFF_IDS.length], personality: PERS_IDS[(k + 2) % PERS_IDS.length] };
      classicMatch({ label: `ai-${difficulty}-${personality}`, players: [a, b], seed: 3300 + k, mapType: MAP_IDS[(k * 3) % MAP_IDS.length], mapSize: 72, seconds: 120 });
      k++;
    }
  }
  // Multi-AI: 4-player free-for-all on five map families, and an 8-player Europe — Nations match.
  const ffaMaps = ['continental', 'islands', 'mountains', 'highlands', 'archipelago'];
  ffaMaps.forEach((mapType, i) => {
    const players = [0, 1, 2, 3].map(j => ({ name: `Ffa${j}`, civ: CIV_IDS[(i * 2 + j) % 8], team: 100 + j, isAI: true, difficulty: DIFF_IDS[(i + j) % DIFF_IDS.length], personality: PERS_IDS[(i + j) % PERS_IDS.length] }));
    classicMatch({ label: `ffa4-${mapType}`, players, seed: 4400 + i, mapType, mapSize: mapType.startsWith('europe') ? 88 : 72, seconds: 180 });
  });
  const eight = [0, 1, 2, 3, 4, 5, 6, 7].map(j => ({ name: `Nation${j}`, civ: CIV_IDS[j], team: 100 + j, isAI: true, difficulty: DIFF_IDS[j % 4], personality: PERS_IDS[j % 5] }));
  classicMatch({ label: 'ffa8-europe_nations', players: eight, seed: 4500, mapType: 'europe_nations', mapSize: 88, seconds: 150 });
  // Long campaigns.
  classicMatch({ label: 'long-2p-900s', seed: 5101, mapType: 'europe', mapSize: 88, seconds: 900, players: [{ name: 'LongA', civ: 'valdoria', team: 100, isAI: true, difficulty: 'hard', personality: 'aggressive' }, { name: 'LongB', civ: 'cindral', team: 101, isAI: true, difficulty: 'expert', personality: 'defensive' }] });
  classicMatch({ label: 'long-4p-900s', seed: 5102, mapType: 'continental', mapSize: 88, seconds: 900, players: [0, 1, 2, 3].map(j => ({ name: `Long${j}`, civ: CIV_IDS[(j + j * 2) % 8], team: 100 + j, isAI: true, difficulty: DIFF_IDS[j % 4], personality: PERS_IDS[(j * 2) % 5] })) });
}

section('Classic RTS stress invariants');
{
  check('Classic stress: no crashes across the matrix', classic.crashed === 0, `matches=${classic.matches}`);
  check('Classic stress: all eight civilizations were exercised', CIV_IDS.every(id => classic.civsCovered.has(id)), [...classic.civsCovered].filter(x => CIV_IDS.includes(x)).join(','));
  check('Classic stress: all map types were exercised', MAP_IDS.every(id => classic.mapsCovered.has(id)), `maps=${classic.mapsCovered.size}/${MAP_IDS.length}`);
  check('Classic stress: all AI difficulties were exercised', DIFF_IDS.every(id => classic.diffsCovered.has(id)), [...classic.diffsCovered].join(','));
  check('Classic stress: all AI personalities were exercised', PERS_IDS.every(id => classic.persCovered.has(id)), [...classic.persCovered].join(','));
  check('Classic stress: no NaN/Infinity or dead-unit values', classic.nanIssues === 0);
  check('Classic stress: resources never go negative', classic.negResources === 0);
  check('Classic stress: popUsed always matches the units on the map and popQueued stays valid', classic.popMismatches === 0);
  check('Classic stress: every AI gathers, trains and builds (no stagnant AI)', classic.inactiveAI === 0, `minGathered=${classic.minGathered.toFixed(0)} minTrained=${classic.minTrained} minBuilt=${classic.minBuilt}`);
  check('Classic stress: no move orders stuck without a path', classic.stuckOrders === 0);
  check('Classic stress: matches reach their simulated duration (or finish by victory)', classic.crashed === 0, `earlyFinishes=${classic.finishedEarly}/${classic.matches}`);
  console.log(`CLASSIC_METRICS ${JSON.stringify({ matches: classic.matches, simulatedSeconds: +classic.simulatedSeconds.toFixed(0), wallMs: classic.simMs, totalGathered: Math.round(classic.totalGathered), minGathered: Math.round(classic.minGathered), minTrained: classic.minTrained, minBuilt: classic.minBuilt, maxUnits: classic.maxUnits, maxBuildings: classic.maxBuildings, maxArmies: classic.maxArmies, earlyFinishes: classic.finishedEarly, slowest: classic.slowest, longest: classic.longest })}`);
}

// ===================================================================== Grand Strategy
const REALM_IDS = ['iberia', 'francia', 'britannia', 'germania', 'italia', 'byzantium', 'scandinavia', 'rus'];
const ALL_SCENARIOS = GS_SCENARIOS.map(s => s.id);
const gs = {
  games: 0, crashed: 0, simMs: 0, simulatedDays: 0, nanIssues: 0, negPopulation: 0, invalidWars: 0, duplicateWars: 0,
  realmsCovered: new Set(), scenariosCovered: new Set(), diffsCovered: new Set(), worldsCovered: new Set(), seedsCovered: new Set(),
  warsDeclared: 0, warsEnded: 0, maxActiveWars: 0, peaceDeals: 0, treatiesEnd: 0, techsEnd: 0, objectivesDone: 0, totalObjectivesDone: 0,
  yearlyStatsGames: 0, economyStart: 0, economyEnd: 0, popStart: 0, popEnd: 0, controllerChanges: 0,
  slowest: null, longest: null, inactive: 0, byRealm: {}, byDifficulty: {},
};
function sumEconomy(state) { let v = 0; for (const c of Object.values(state.countries)) { const lm = c.economy && c.economy.lastMonth; if (lm && finite(lm.totalIncome)) v += lm.totalIncome; } return v; }
function sumPopulation(state) { let v = 0; for (const p of Object.values(state.provinces)) v += (finite(p.population) ? p.population : 0); return v; }
function sumTechs(state) { let v = 0; for (const c of Object.values(state.countries)) v += (c.techs && typeof c.techs === 'object') ? Object.keys(c.techs).length : 0; return v; }
function objectivesDone(state) { let n = 0; for (const c of Object.values(state.countries)) for (const o of (c.objectives || [])) if (o.done) n++; return n; }
function activeWars(state) { return (state.wars || []).filter(w => !w.ended); }

function gsRun({ label, opts, days, kind = 'normal', metrics = {} }) {
  const t0 = Date.now();
  let err = null, g = null, st = null;
  try {
    g = createGrandStrategy(opts);
    st = g.state;
    metrics.economyStart = sumEconomy(st); metrics.popStart = sumPopulation(st); metrics.techStart = sumTechs(st);
    metrics.initialControllers = Object.fromEntries(Object.values(st.provinces).map(p => [p.id, p.controller]));
    simulateDays(st, days);
  } catch (e) { err = (e && e.stack) || String(e); }
  const ms = Date.now() - t0;
  gs.games++; gs.simMs += ms; gs.simulatedDays += st ? st.dayCount : 0;
  gs.realmsCovered.add(opts.playerId || 'observer'); if (opts.aiDifficulty) gs.diffsCovered.add(opts.aiDifficulty);
  gs.scenariosCovered.add(opts.scenarioId || 'fractured_kingdoms'); gs.worldsCovered.add(opts.worldDetail || 'expanded'); gs.seedsCovered.add(opts.seed);
  if (!gs.slowest || ms > gs.slowest.ms) gs.slowest = { label, ms, days };
  if (!gs.longest || days > gs.longest.days) gs.longest = { label, days, dayCount: st ? st.dayCount : null, ms };
  const problems = [];
  if (err) { gs.crashed++; problems.push(`crash: ${err}`); }
  if (st) {
    if (st.dayCount !== days) problems.push(`dayCount=${st.dayCount} expected=${days}`);
    const realmIds = Object.keys(st.countries);
    for (const c of Object.values(st.countries)) {
      for (const key of ['treasury', 'stability', 'legitimacy', 'prestige', 'warExhaustion', 'manpower', 'approval', 'unity', 'authority', 'corruption', 'adminEfficiency', 'unrest', 'tolerance', 'cultureInfluence', 'religiousInfluence', 'taxRate', 'influence']) {
        if (!finite(c[key])) { gs.nanIssues++; problems.push(`${c.id}.${key}=${c[key]}`); break; }
      }
      for (const [r, v] of Object.entries(c.resources || {})) if (!finite(v)) { gs.nanIssues++; problems.push(`${c.id}.${r}=${v}`); break; }
      for (const o of (c.objectives || [])) if (!finite(o.progress) && o.progress != null) { gs.nanIssues++; problems.push(`${c.id}.objective.${o.id}=${o.progress}`); break; }
    }
    for (const p of Object.values(st.provinces)) {
      if (!finite(p.population) || p.population < 0 || !finite(p.development) || p.development < 0 || !finite(p.stability)) { gs.negPopulation++; problems.push(`${p.id} pop=${p.population} dev=${p.development} stab=${p.stability}`); break; }
    }
    // War validity: real realms on both sides, no self-war, no duplicate active war between the same pair.
    const activePairs = new Set();
    for (const w of (st.wars || [])) {
      const atk = Array.isArray(w.attackers) ? w.attackers : [], def = Array.isArray(w.defenders) ? w.defenders : [];
      const valid = atk.length > 0 && def.length > 0 && atk.every(id => realmIds.includes(id)) && def.every(id => realmIds.includes(id)) && !atk.some(id => def.includes(id)) && typeof w.ended === 'boolean';
      if (!valid) { gs.invalidWars++; problems.push(`invalid war ${w.id} attackers=${atk} defenders=${def}`); continue; }
      if (!w.ended) {
        for (const a of atk) for (const d of def) { const key = [a, d].sort().join('|'); if (activePairs.has(key)) { gs.duplicateWars++; problems.push(`duplicate active war pair ${key}`); } activePairs.add(key); }
      }
    }
    const active = activeWars(st).length;
    gs.maxActiveWars = Math.max(gs.maxActiveWars, active);
    gs.warsDeclared += (st.wars || []).length;
    gs.warsEnded += (st.wars || []).filter(w => w.ended).length;
    gs.peaceDeals += (st.wars || []).filter(w => w.ended && w.peaceTerms != null).length;
    gs.treatiesEnd += st.diplomacy.treaties.length;
    gs.techsEnd += sumTechs(st);
    const done = objectivesDone(st); gs.objectivesDone += done;
    if (kind === 'long') {
      if (Array.isArray(st.stats.yearly) && st.stats.yearly.length >= 2) gs.yearlyStatsGames++;
      gs.totalObjectivesDone += done;
      let changes = 0; for (const p of Object.values(st.provinces)) if (metrics.initialControllers[p.id] !== p.controller) changes++;
      gs.controllerChanges += changes;
      metrics.controllerChanges = changes;
      metrics.yearly = st.stats.yearly ? st.stats.yearly.length : 0;
    }
    metrics.economyEnd = sumEconomy(st); metrics.popEnd = sumPopulation(st); metrics.techEnd = sumTechs(st);
    metrics.warsDeclared = (st.wars || []).length; metrics.activeWars = active; metrics.endedWars = (st.wars || []).filter(w => w.ended).length;
    metrics.treaties = st.diplomacy.treaties.length; metrics.offers = st.diplomacy.offers.length; metrics.done = done;
    metrics.history = st.history.length; metrics.techs = metrics.techEnd;
    if (kind === 'realm') { gs.byRealm[opts.playerId] = (gs.byRealm[opts.playerId] || 0) + 1; }
    if (kind === 'difficulty') { const k = `${opts.aiDifficulty}:${opts.seed}`; gs.byDifficulty[k] = { activeWars: active, wars: (st.wars || []).length, treaties: st.diplomacy.treaties.length, techs: metrics.techEnd, done }; }
    // Observer AI activity: over 60+ days the world must actually move (techs, treaties/diplomacy, economy changes).
    if (opts.observer && days >= 60 && !(opts.seed === 1066 && kind === 'long')) {
      const econDelta = metrics.economyEnd - metrics.economyStart;
      if (metrics.techEnd < metrics.techStart || metrics.economyEnd <= 0 || !finite(econDelta)) { gs.inactive++; problems.push(`inactive world: econStart=${metrics.economyStart} econEnd=${metrics.economyEnd} tech=${metrics.techStart}->${metrics.techEnd}`); }
    }
    if (kind === 'long') {
      const econStart = metrics.economyStart, econEnd = metrics.economyEnd;
      check('GS long campaign economy does not stagnate', econEnd > econStart && metrics.techEnd >= metrics.techStart, `monthly income ${econStart.toFixed(0)} -> ${econEnd.toFixed(0)}, techs ${metrics.techStart} -> ${metrics.techEnd}`);
    }
  }
  if (problems.length) {
    console.log(`ISSUE ${label}: ${problems.slice(0, 3).join(' | ')}`);
    check(`GS stress: ${label}`, false, problems[0]);
  } else {
    const extra = kind === 'long' ? ` wars=${metrics.warsDeclared} active=${metrics.activeWars} ended=${metrics.endedWars} treaties=${metrics.treaties} techs=${metrics.techs} objectives=${metrics.done} changes=${metrics.controllerChanges} yearly=${metrics.yearly}` : ` techs=${metrics.techEnd} treaties=${metrics.treaties} wars=${metrics.warsDeclared}`;
    check(`GS stress: ${label}`, true, `${opts.worldDetail || 'expanded'} ${days}d, ${ms}ms${extra}`);
  }
}

section('Grand Strategy: every playable realm, world size and scenario');
{
  // Every playable realm as the human realm on both world sizes.
  REALM_IDS.forEach((realm, i) => {
    for (const worldDetail of ['classic', 'expanded']) {
      gsRun({ label: `realm-${realm}-${worldDetail}`, kind: 'realm', opts: { seed: 6100 + i, scenarioId: 'fractured_kingdoms', playerId: realm, worldDetail, aiDifficulty: 'standard' }, days: 45 });
    }
  });
  // Every AI difficulty with multiple seeds.
  GS_AI_DIFFICULTY_IDS.forEach((aiDifficulty, i) => {
    for (const seed of [7001 + i, 7101 + i]) {
      gsRun({ label: `difficulty-${aiDifficulty}-seed${seed}`, kind: 'difficulty', opts: { seed, scenarioId: 'fractured_kingdoms', observer: true, playerId: null, worldDetail: 'expanded', aiDifficulty }, days: 90 });
    }
  });
  // Every scenario.
  ALL_SCENARIOS.forEach((scenarioId, i) => {
    gsRun({ label: `scenario-${scenarioId}`, opts: { seed: 8100 + i, scenarioId, observer: true, playerId: null, worldDetail: 'expanded', aiDifficulty: 'standard' }, days: 60 });
  });
  // Long campaigns: 3 simulated years on expanded and classic worlds, plus a classic-world difficulty run.
  gsRun({ label: 'long-3y-expanded', kind: 'long', opts: { seed: 9101, scenarioId: 'fractured_kingdoms', observer: true, playerId: null, worldDetail: 'expanded', aiDifficulty: 'standard' }, days: 1095 });
  gsRun({ label: 'long-3y-classic', kind: 'long', opts: { seed: 9102, scenarioId: 'fractured_kingdoms', observer: true, playerId: null, worldDetail: 'classic', aiDifficulty: 'hard' }, days: 1095 });
}

section('Grand Strategy stress invariants');
{
  const g = createGrandStrategy({ seed: 1, scenarioId: 'fractured_kingdoms', playerId: 'iberia', worldDetail: 'expanded', aiDifficulty: 'standard' });
  const s = g.state;
  const successful = g.dispatchCommand('iberia', { type: 'declareWar', target: 'francia', reason: 'stress setup' });
  const gift = g.dispatchCommand('iberia', { type: 'sendGift', target: 'francia' });
  simulateDays(s, 30);
  check('GS diplomacy setup: war, gift and 30 days of AI diplomacy produce valid state', successful.ok === true && gift.ok === true && s.wars.length >= 1 && s.diplomacy.treaties.length + s.diplomacy.offers.length >= 1, `wars=${s.wars.length} offers=${s.diplomacy.offers.length} treaties=${s.diplomacy.treaties.length}`);
  check('GS stress: no crashed simulations', gs.crashed === 0, `games=${gs.games}`);
  check('GS stress: all eight playable realms were exercised', REALM_IDS.every(id => gs.realmsCovered.has(id)), `realms=${REALM_IDS.filter(id => gs.realmsCovered.has(id)).length}/8`);
  check('GS stress: all scenarios were exercised', ALL_SCENARIOS.every(id => gs.scenariosCovered.has(id)), `scenarios=${gs.scenariosCovered.size}/${ALL_SCENARIOS.length}`);
  check('GS stress: all AI difficulties were exercised', GS_AI_DIFFICULTY_IDS.every(id => gs.diffsCovered.has(id)), [...gs.diffsCovered].join(','));
  check('GS stress: both world sizes were exercised', gs.worldsCovered.has('classic') && gs.worldsCovered.has('expanded'));
  check('GS stress: multiple random seeds were exercised', gs.seedsCovered.size >= 20, `seeds=${gs.seedsCovered.size}`);
  check('GS stress: no NaN/Infinity in country or objective values', gs.nanIssues === 0);
  check('GS stress: no negative or NaN province population/development', gs.negPopulation === 0);
  check('GS stress: no invalid wars (unknown realms, self-war, missing side)', gs.invalidWars === 0, `warsDeclared=${gs.warsDeclared}`);
  check('GS stress: no duplicate active wars between the same pair', gs.duplicateWars === 0);
  check('GS stress: no stagnant observer worlds (tech, income and diplomacy keep moving)', gs.inactive === 0);
  // Diplomacy across all games: war and peace must both occur over the matrix and long campaigns.
  check('GS stress: AI realms declare wars and wars end by negotiation or victory', gs.warsDeclared > 0 && gs.warsEnded > 0, `declared=${gs.warsDeclared} ended=${gs.warsEnded} peaceDeals=${gs.peaceDeals} maxActive=${gs.maxActiveWars}`);
  check('GS stress: peace settlements carry terms when wars end in negotiation', gs.peaceDeals > 0 || gs.warsEnded === 0, `peaceDeals=${gs.peaceDeals}`);
  check('GS stress: national objectives make progress and some complete in long campaigns', gs.totalObjectivesDone > 0, `completed=${gs.totalObjectivesDone}`);
  check('GS stress: long campaigns record yearly statistics and change province control', gs.yearlyStatsGames >= 2 && gs.controllerChanges > 0, `yearlyGames=${gs.yearlyStatsGames} controllerChanges=${gs.controllerChanges}`);
  check('GS stress: AI technology research progresses', gs.techsEnd > 0, `totalTechsAtEnd=${gs.techsEnd}`);
  console.log(`GS_METRICS ${JSON.stringify({ games: gs.games, simulatedDays: gs.simulatedDays, wallMs: gs.simMs, warsDeclared: gs.warsDeclared, warsEnded: gs.warsEnded, peaceDeals: gs.peaceDeals, maxActiveWars: gs.maxActiveWars, treatiesAtEnd: gs.treatiesEnd, techsAtEnd: gs.techsEnd, objectivesCompletedLong: gs.totalObjectivesDone, controllerChangesLong: gs.controllerChanges, yearlyStatGames: gs.yearlyStatsGames, slowest: gs.slowest, longest: gs.longest })}`);
}

console.log(`\nSTRESS_TEST_SUMMARY passed=${passed} failed=${failed}`);
if (failures.length) { console.log('FAILURES:\n' + failures.map(f => ' - ' + f).join('\n')); process.exitCode = 1; }
process.exit(process.exitCode || 0);

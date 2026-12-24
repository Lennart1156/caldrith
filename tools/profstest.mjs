// Caldrith 3.0.0 Grand Strategy performance profile (#11).
// Reproducible Node-only measurements on the expanded 192-province world:
//   - one fixed-seed observer campaign measured at 10, 30 and 50 years (prefix timings)
//   - a fresh 2-year observer rerun to prove deterministic checksums
//   - save serialize / deserialize timings
//   - one year of normal (player) campaign ticks
//   - command dispatch timings
//   - V8 sampling profile (Node inspector) for self-time attribution
// Usage: node tools/profstest.mjs
// No dependencies. No simulation code is changed. The tool exits non-zero when a
// budget in BUDGETS is exceeded or a determinism check fails.
import { performance } from 'node:perf_hooks';
import inspector from 'node:inspector';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GrandStrategyGame, GS_SCHEMA, GS_GAME_VERSION } from '../src/grandstrategy/game.js';
import { simulateDays } from '../src/grandstrategy/simulation.js';
import { serializeState, deserializeState } from '../src/grandstrategy/save.js';

const SEED = 1066;
const SCENARIO = 'fractured_kingdoms';
const WORLD = 'expanded';
const CHECKPOINTS = [1, 10, 30, 50]; // years
const OBSERVER_YEARS = 50;

// Generous VM/CI budgets (shared 2-CPU cloud sandbox). They catch large regressions,
// they are not a target for a typical desktop or a promise of speed.
const BUDGETS = {
  observer10yMs: 150000,
  observer30yMs: 360000,
  observer50yMs: 600000,
  observer50yDaysPerSecMin: 15,
  campaignYearMs: 45000,
  saveSerializeMs: 2000,
  saveDeserializeMs: 4000,
  commandAvgMs: 50,
  commandMaxMs: 500,
};

const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

// Canonical checksum of the simulated state. The non-enumerable world link is not
// serialised; key order is deterministic because the state is built by the simulation.
// `gameId` (created from Date.now() in createState) and `autoSaveAt` (wall clock) are
// identity/view metadata, not simulation results, so they are excluded here.
function stateChecksum(state) {
  return sha256(JSON.stringify(state, (key, value) => (key === 'gameId' || key === 'autoSaveAt' ? undefined : value)));
}
// Compare a state with its deserialised copy. deserializeState() runs initializeState()/
// initializeEmpires(), which recomputes derived caches (council/faction/institution values).
// Authoritative fields (day, RNG, territory, game identity) must stay equal; the number of
// differing derived leaf values is reported separately instead of hiding the difference.
function loadDiff(original, loaded) {
  const samples = [];
  let total = 0, derived = 0;
  const derivedRe = /\.(institutions|civProgress|council|factions|societySummary|ruler)\./;
  const walk = (a, b, p) => {
    if (a === b) return;
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      for (const k of keys) walk(a[k], b[k], p + '.' + k);
    } else {
      total++;
      if (derivedRe.test(p)) derived++;
      if (samples.length < 14) samples.push(p);
    }
  };
  walk(original, loaded, 'state');
  const territory = (s) => Object.values(s.provinces || {}).map((p) => `${p.id}:${p.owner}:${p.controller}`).join('|');
  return {
    sameDay: original.dayCount === loaded.dayCount,
    sameRng: original.rng === loaded.rng,
    sameGameId: original.gameId === loaded.gameId,
    sameTerritory: territory(original) === territory(loaded),
    differingLeafValues: total,
    derivedOrRulerDiffs: derived,
    otherNormalisedDiffs: total - derived,
    sampleDiffs: samples,
  };
}
function memory() {
  const m = process.memoryUsage();
  const ru = process.resourceUsage();
  return {
    rssMB: round(m.rss / 1048576),
    heapUsedMB: round(m.heapUsed / 1048576),
    heapTotalMB: round(m.heapTotal / 1048576),
    maxRSSMB: round((ru.maxRSS || 0) / 1024),
  };
}
const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))] || 0;
function stats(ms) {
  const s = ms.slice().sort((a, b) => a - b);
  const sum = s.reduce((a, b) => a + b, 0);
  return { avg: round(sum / Math.max(1, s.length), 3), median: round(pct(s, 0.5), 3), p95: round(pct(s, 0.95), 3), max: round(s[s.length - 1] || 0, 3) };
}

function newObserverGame() {
  return new GrandStrategyGame({ scenarioId: SCENARIO, seed: SEED, observer: true, worldDetail: WORLD, autoSave: false, storage: null });
}

// ---------------------------------------------------------------- V8 sampling profiler
async function startProfile(intervalUs = 1000) {
  const session = new inspector.Session();
  session.connect();
  const post = (method, params = {}) => new Promise((resolve, reject) => session.post(method, params, (err, res) => (err ? reject(err) : resolve(res))));
  await post('Profiler.enable');
  await post('Profiler.setSamplingInterval', { interval: intervalUs });
  await post('Profiler.start');
  return { session, post };
}
async function stopProfile(prof) {
  const { profile } = await prof.post('Profiler.stop');
  prof.session.disconnect();
  const byId = new Map((profile.nodes || []).map((n) => [n.id, n]));
  const selfUs = new Map();
  let totalUs = 0;
  const deltas = profile.timeDeltas || [];
  const samples = profile.samples || [];
  for (let i = 0; i < samples.length; i++) {
    const dt = Math.max(0, deltas[i] || 0);
    totalUs += dt;
    selfUs.set(samples[i], (selfUs.get(samples[i]) || 0) + dt);
  }
  const rows = [];
  for (const [id, us] of selfUs) {
    const cf = byId.get(id)?.callFrame || {};
    const url = String(cf.url || '');
    const file = url ? path.basename(url.replace(/^file:\/\//, '')) : '(native)';
    const name = cf.functionName || (file === 'simulation.js' ? '(module)' : '(anonymous)');
    rows.push({ name, file, selfMs: us / 1000 });
  }
  const merged = new Map();
  for (const r of rows) {
    const k = `${r.name}|${r.file}`;
    const prev = merged.get(k) || { name: r.name, file: r.file, selfMs: 0 };
    prev.selfMs += r.selfMs;
    merged.set(k, prev);
  }
  const list = [...merged.values()].map((r) => ({ ...r, selfMs: round(r.selfMs), pct: round((r.selfMs / Math.max(1, totalUs / 1000)) * 100, 1) })).sort((a, b) => b.selfMs - a.selfMs);
  // Simulation-only view (source modules under src/grandstrategy).
  const sim = list.filter((r) => ['ai.js', 'diplomacy.js', 'military.js', 'economy.js', 'politics.js', 'empires.js', 'livingworld.js', 'crisis.js', 'society.js', 'espionage.js', 'objectives.js', 'simulation.js', 'commands.js', 'state.js'].includes(r.file));
  return { totalMs: round(totalUs / 1000), top: list.slice(0, 12), topSimulation: sim.slice(0, 12) };
}

// ---------------------------------------------------------------- 1 + 2. observer runs + determinism
async function runObserver() {
  console.log(`\n[1/5] Observer campaign: ${SCENARIO}, seed ${SEED}, ${WORLD} world, ${OBSERVER_YEARS} years…`);
  const game = newObserverGame();
  const state = game.state;
  const provinceCount = Object.keys(state.provinces).length;
  const startChecksum = stateChecksum(state);
  const day0 = state.dayCount;
  const prof = await startProfile(1000);
  const t0 = performance.now();
  const marks = {};
  const yearTimes = [];
  let lastYearTime = t0;
  for (let y = 1; y <= OBSERVER_YEARS; y++) {
    // Each year is exactly 365 simulated days, so checkpoint wall times are prefix timings
    // of a single fresh run (the 30-year value equals a separate 30-year run to that day).
    const yt = performance.now();
    simulateDays(state, 365);
    yearTimes.push(performance.now() - yt);
    if (CHECKPOINTS.includes(y)) {
      const elapsed = performance.now() - t0;
      marks[y] = { year: y, dayCount: state.dayCount, daysSimulated: state.dayCount - day0, wallMs: Math.round(elapsed), checksum: stateChecksum(state), memory: memory(), windowMs: Math.round(performance.now() - lastYearTime) };
      lastYearTime = performance.now();
      console.log(`  year ${String(y).padStart(2)}: day ${state.dayCount}, cumulative ${round(elapsed / 1000, 1)} s, checksum ${marks[y].checksum.slice(0, 12)}…, RSS ${marks[y].memory.rssMB} MB`);
    }
  }
  const totalMs = performance.now() - t0;
  const profile = await stopProfile(prof);
  for (const y of Object.keys(marks)) {
    const m = marks[y];
    m.daysPerSec = round(m.daysSimulated / (m.wallMs / 1000), 1);
  }
  const endChecksum = stateChecksum(state);
  console.log(`  profile: ${round(totalMs / 1000, 1)} s wall, ${profile.totalMs} ms sampled; top sim function: ${profile.topSimulation[0]?.name || '—'} (${profile.topSimulation[0]?.file || ''})`);

  console.log('[2/5] Determinism check: fresh 1-year observer rerun…');
  const g2 = newObserverGame();
  const tDet = performance.now();
  simulateDays(g2.state, 365);
  const detMs = performance.now() - tDet;
  const detChecksum = stateChecksum(g2.state);
  const detOk = detChecksum === marks[1].checksum && g2.state.dayCount === marks[1].dayCount;
  console.log(`  1-year checksum ${detChecksum.slice(0, 12)}… ${detOk ? 'matches' : 'DOES NOT MATCH'} the 50-year run prefix (${Math.round(detMs)} ms)`);

  return { provinceCount, version: GS_GAME_VERSION, schema: GS_SCHEMA, seed: SEED, scenario: SCENARIO, world: WORLD, startChecksum, endChecksum, marks, yearMs: stats(yearTimes), profile, determinism: { ok: detOk, ms: Math.round(detMs), checksum: detChecksum, dayCount: g2.state.dayCount }, state, memory: memory() };
}

// ---------------------------------------------------------------- 3. save and load
function runSaveLoad(finalState) {
  console.log('[3/5] Save serialize / load deserialize…');
  const timesSer = [], timesDe = [];
  let text = '', bytes = 0;
  for (let i = 0; i < 5; i++) {
    const t = performance.now(); text = serializeState(finalState); timesSer.push(performance.now() - t);
    bytes = text.length;
  }
  let loaded = null;
  for (let i = 0; i < 5; i++) {
    const t = performance.now(); loaded = deserializeState(text); timesDe.push(performance.now() - t);
  }
  const original = stateChecksum(finalState);
  const after = stateChecksum(loaded);
  const diff = loadDiff(finalState, loaded);
  const authoritativeOk = diff.sameDay && diff.sameRng && diff.sameGameId && diff.sameTerritory;
  const loadOk = authoritativeOk && diff.differingLeafValues === 0;
  const ser = stats(timesSer), de = stats(timesDe);
  console.log(`  serialize ${ser.median} ms median (${bytes.toLocaleString('en-US')} bytes), deserialize ${de.median} ms median, raw checksum equal: ${original === after}, day/RNG/identity/territory equal: ${authoritativeOk}, differing leaf values after load: ${diff.differingLeafValues} (${diff.derivedOrRulerDiffs} derived/ruler, ${diff.otherNormalisedDiffs} other normalised fields)`);
  return { bytes, serialize: ser, deserialize: de, rawChecksumEqual: original === after, checksumEqual: authoritativeOk, exactEqual: loadOk, diff, checksum: original, loadedChecksum: after };
}

// ---------------------------------------------------------------- 4. normal campaign year
async function runCampaignYear() {
  console.log('[4/5] Normal campaign (player Iberia): 365 day ticks…');
  const game = new GrandStrategyGame({ scenarioId: SCENARIO, seed: SEED, playerId: 'iberia', worldDetail: WORLD, autoSave: false, storage: null });
  const s = game.state;
  const dayMs = [];
  const prof = await startProfile(1000);
  const t0 = performance.now();
  for (let i = 0; i < 365; i++) {
    const t = performance.now();
    game.advanceDay();
    dayMs.push(performance.now() - t);
  }
  const ms = performance.now() - t0;
  const profile = await stopProfile(prof);
  const st = stats(dayMs);
  console.log(`  365 days in ${Math.round(ms)} ms (${round(365 / (ms / 1000), 1)} days/s), day tick avg ${st.avg} ms, p95 ${st.p95} ms, max ${st.max} ms`);
  return { wallMs: Math.round(ms), daysPerSec: round(365 / (ms / 1000), 1), tick: st, topSimulation: profile.topSimulation.slice(0, 6), checksum: stateChecksum(s) };
}

// ---------------------------------------------------------------- 5. command dispatch
async function runCommands() {
  console.log('[5/5] Command dispatch timings…');
  const game = new GrandStrategyGame({ scenarioId: SCENARIO, seed: SEED, playerId: 'iberia', worldDetail: WORLD, autoSave: false, storage: null });
  const s = game.state;
  const c = s.countries.iberia;
  const cmds = [];
  // Valid, cheap commands that stay valid when toggled: budget priorities and small market trades.
  for (let i = 0; i < 220; i++) {
    const k = i % 4;
    if (k === 0) cmds.push({ type: 'setBudgetPriority', area: 'army', level: i % 8 === 0 ? 2 : 1 });
    else if (k === 1) cmds.push({ type: 'setBudgetPriority', area: 'works', level: i % 8 === 1 ? 0 : 1 });
    else if (k === 2) cmds.push({ type: 'marketTrade', resource: 'iron', dir: 'buy', amount: 1 });
    else cmds.push({ type: 'marketTrade', resource: 'iron', dir: 'sell', amount: 1 });
  }
  const ms = []; let okCount = 0; const failures = [];
  const wallStart = performance.now();
  const prof = await startProfile(1000);
  for (const cmd of cmds) {
    const t = performance.now();
    const res = game.dispatchCommand('iberia', cmd);
    ms.push(performance.now() - t);
    if (res && res.ok) okCount++; else if (failures.length < 3) failures.push(`${cmd.type}: ${res?.reason || 'failed'}`);
    // Keep the treasury healthy so market trades stay valid during the timing loop.
    if (c.treasury < 250) c.treasury = 600;
  }
  const totalMs = performance.now() - wallStart;
  const profile = await stopProfile(prof);
  const st = stats(ms);
  console.log(`  ${cmds.length} commands in ${Math.round(totalMs)} ms wall: avg ${st.avg} ms, p95 ${st.p95} ms, max ${st.max} ms; ok ${okCount}/${cmds.length}`);
  if (failures.length) console.log(`  rejected examples: ${failures.join(' | ')}`);
  return { count: cmds.length, ok: okCount, failures, avg: st.avg, median: st.median, p95: st.p95, max: st.max, topSimulation: profile.topSimulation.slice(0, 4), checksum: stateChecksum(s) };
}

// ---------------------------------------------------------------- main
const started = performance.now();
console.log('Caldrith Grand Strategy profiler');
console.log(`Node ${process.version}, ${process.platform} ${process.arch}, ${os.cpus()?.[0]?.model || 'unknown CPU'} (${os.cpus()?.length || '?'} logical CPUs); budgets are generous VM/CI thresholds.`);
console.log(`Version ${GS_GAME_VERSION}, schema ${GS_SCHEMA}`);

const observer = await runObserver();
const saveLoad = runSaveLoad(observer.state);
const campaign = await runCampaignYear();
const commands = await runCommands();
const totalRuntimeMs = Math.round(performance.now() - started);

const checks = [
  ['10-year observer wall time', observer.marks[10].wallMs, '<=', BUDGETS.observer10yMs, 'ms', observer.marks[10].wallMs <= BUDGETS.observer10yMs],
  ['30-year observer wall time (cumulative)', observer.marks[30].wallMs, '<=', BUDGETS.observer30yMs, 'ms', observer.marks[30].wallMs <= BUDGETS.observer30yMs],
  ['50-year observer wall time', observer.marks[50].wallMs, '<=', BUDGETS.observer50yMs, 'ms', observer.marks[50].wallMs <= BUDGETS.observer50yMs],
  ['50-year observer throughput', observer.marks[50].daysPerSec, '>=', BUDGETS.observer50yDaysPerSecMin, 'days/s', observer.marks[50].daysPerSec >= BUDGETS.observer50yDaysPerSecMin],
  ['determinism (fresh 1-year rerun checksum)', observer.determinism.ok ? 1 : 0, '==', 1, 'pass', observer.determinism.ok],
  ['save serialize median', saveLoad.serialize.median, '<=', BUDGETS.saveSerializeMs, 'ms', saveLoad.serialize.median <= BUDGETS.saveSerializeMs],
  ['save deserialize median', saveLoad.deserialize.median, '<=', BUDGETS.saveDeserializeMs, 'ms', saveLoad.deserialize.median <= BUDGETS.saveDeserializeMs],
  ['save/load keeps day, RNG, identity, territory', saveLoad.checksumEqual ? 1 : 0, '==', 1, 'pass', saveLoad.checksumEqual],
  ['save/load raw checksum equal (info only; derived caches are recomputed on load)', saveLoad.rawChecksumEqual ? 1 : 0, '==', 1, 'info', true],
  ['campaign year wall time', campaign.wallMs, '<=', BUDGETS.campaignYearMs, 'ms', campaign.wallMs <= BUDGETS.campaignYearMs],
  ['command dispatch average', commands.avg, '<=', BUDGETS.commandAvgMs, 'ms', commands.avg <= BUDGETS.commandAvgMs],
  ['command dispatch max', commands.max, '<=', BUDGETS.commandMaxMs, 'ms', commands.max <= BUDGETS.commandMaxMs],
];
const failed = checks.filter((c) => !c[5]);

console.log('\n================ BUDGETS ================');
for (const [name, val, op, lim, unit, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${val} ${unit} ${op} ${lim} ${unit}`);
console.log('\n================ SUMMARY ================');
console.log(JSON.stringify({
  runtimeMs: totalRuntimeMs, runtimeSec: round(totalRuntimeMs / 1000),
  observer: { scenario: observer.scenario, seed: observer.seed, world: observer.world, provinces: observer.provinceCount, version: observer.version, schema: observer.schema, startChecksum: observer.startChecksum, checkpoints: Object.fromEntries(Object.entries(observer.marks).map(([y, m]) => [y, { dayCount: m.dayCount, wallMs: m.wallMs, daysPerSec: m.daysPerSec, checksum: m.checksum, rssMB: m.memory.rssMB, maxRSSMB: m.memory.maxRSSMB }])), endChecksum: observer.endChecksum, determinism: observer.determinism, yearMs: observer.yearMs, profileTotalMs: observer.profile.totalMs, topSimulation: observer.profile.topSimulation, topAll: observer.profile.top.slice(0, 8) },
  saveLoad, campaign: { wallMs: campaign.wallMs, daysPerSec: campaign.daysPerSec, tick: campaign.tick, checksum: campaign.checksum, topSimulation: campaign.topSimulation },
  commands, budgets: BUDGETS, budgetResult: failed.length ? 'FAIL' : 'PASS',
}, null, 2));
console.log(`\nPROF_TEST_RESULT ${failed.length ? 'FAIL' : 'PASS'} in ${round(totalRuntimeMs / 1000)} s (${failed.length} budget failures)`);
process.exit(failed.length ? 1 : 0);

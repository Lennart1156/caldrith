// Automated civilization balance study for Caldrith. Runs deterministic AI-vs-AI matches,
// collects per-player metrics, aggregates win rates and writes a readable report.
// CLI:
//   node tools/balance.mjs --workers=8 --out=BALANCE_REPORT.md --verify
// Options:
//   --limit=N       run only the first N generated match specs (quick pilot)
//   --filter=text   run only specs whose id contains text
//   --repeat=N      override BALANCE_TEST.repeat
//   --json=path     write raw match results as JSON
//   --verify        re-run the first match and verify identical results
import { CIVS, CIV_BY_ID, UNITS, TECHS, TECH_BY_ID, BALANCE_TEST, BALANCE, MAP_TYPES, MAP_SIZES, PERSONALITIES, DIFFICULTY, START_RESOURCES } from '../src/config.js';
import { Game, isMilitaryUnitType } from '../src/game.js';
import { updateGame } from '../src/sim.js';
import { initAllAI, updateAI } from '../src/ai.js';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';

const DT = 1 / 30;
const CIV_IDS = CIVS.map(c => c.id);

// Circle-method round robin: every round has n/2 pairs and each civilization appears exactly once.
export function pairingRound(round, n = CIVS.length) {
  const order = [0];
  for (let i = 1; i < n; i++) order.push(((i - 1 + round) % (n - 1)) + 1);
  const pairs = [];
  for (let i = 0; i < n / 2; i++) pairs.push([order[i], order[n - 1 - i]]);
  return pairs;
}

export function buildMatchSpecs(cfg = BALANCE_TEST, overrides = {}) {
  const repeat = overrides.repeat != null ? overrides.repeat : cfg.repeat;
  const specs = [];
  const base = {
    maxSeconds: cfg.maxSeconds, sampleEvery: cfg.sampleEvery, territorySampleEvery: cfg.territorySampleEvery,
    victory: ['conquest', 'wonder', 'relic'],
  };
  for (const sc of cfg.scenarios) {
    const pairs = pairingRound(sc.pairingRound);
    const scRepeat = overrides.repeat != null ? repeat : (sc.repeat != null ? sc.repeat : repeat);
    for (let rep = 0; rep < scRepeat; rep++) {
      const seed = sc.baseSeed + rep * 101;
      for (let mi = 0; mi < pairs.length; mi++) {
        const pair = pairs[mi];
        const flip = (sc.pairingRound + mi) % 2 === 1;
        const [a, b] = flip ? [pair[1], pair[0]] : pair;
        const pers0 = sc.mixedSides ? sc.mixedSides[(mi + rep) % 2] : sc.personality;
        const pers1 = sc.mixedSides ? sc.mixedSides[(mi + rep + 1) % 2] : sc.personality;
        const mk = (civ, personality, team) => ({ name: CIV_BY_ID[civ].name, civ, team, isAI: true, difficulty: sc.difficulty, personality });
        specs.push({
          ...base, maxSeconds: sc.maxSeconds != null ? sc.maxSeconds : base.maxSeconds,
          id: `${sc.id}_r${rep}_m${mi}`, scenarioId: sc.id, group: 'two_player', repeat: rep, seed: seed + mi * 17,
          mapType: sc.mapType, mapSize: sc.mapSize, startResources: sc.startResources, startAge: sc.startAge || 0,
          players: [mk(CIV_IDS[a], pers0, 0), mk(CIV_IDS[b], pers1, 1)],
        });
      }
    }
  }
  for (const sc of cfg.multiplayerScenarios || []) {
    const scRepeat = overrides.repeat != null ? repeat : (sc.repeat != null ? sc.repeat : repeat);
    for (let rep = 0; rep < scRepeat; rep++) {
      const seed = sc.baseSeed + rep * 101;
      // Europe — Nations has eight kingdom slots; the ten civilizations rotate through them by repeat.
      const count = Math.min(sc.players || 8, 8, CIV_IDS.length);
      const order = Array.from({ length: count }, (_, i) => CIV_IDS[(i + rep) % CIV_IDS.length]);
      specs.push({
        ...base, maxSeconds: sc.maxSeconds != null ? sc.maxSeconds : base.maxSeconds,
        id: `${sc.id}_r${rep}`, scenarioId: sc.id, group: 'multiplayer', repeat: rep, seed,
        mapType: sc.mapType, mapSize: sc.mapSize, startResources: sc.startResources, startAge: sc.startAge || 0,
        players: order.map((civ, i) => ({ name: CIV_BY_ID[civ].name, civ, team: i, isAI: true, difficulty: sc.difficulty, personality: sc.personality })),
      });
    }
  }
  return specs;
}

export function runMatch(spec) {
  const maxSeconds = spec.maxSeconds != null ? spec.maxSeconds : BALANCE_TEST.maxSeconds;
  const sampleEvery = spec.sampleEvery != null ? spec.sampleEvery : BALANCE_TEST.sampleEvery;
  const terrEvery = spec.territorySampleEvery != null ? spec.territorySampleEvery : BALANCE_TEST.territorySampleEvery;
  const g = new Game({
    seed: spec.seed, mapType: spec.mapType, mapSize: spec.mapSize, gameSpeed: 1,
    victory: spec.victory || ['conquest', 'wonder', 'relic'], startResources: spec.startResources, startAge: spec.startAge || 0,
    startingVillagers: 3, startingScout: true, fog: true,
    players: spec.players.map(p => ({ name: p.name, civ: p.civ, team: p.team, isAI: p.isAI, difficulty: p.difficulty, personality: p.personality })),
  });
  initAllAI(g);
  const n = g.players.length;
  const peakPow = new Array(n).fill(0);
  const peakTerr = new Array(n).fill(0);
  let lastSample = -1e9, lastTerr = -1e9;
  let AIplayers = g.players.filter(p => p.isAI).map(p => p.id);
  while (!g.finished && g.time < maxSeconds) {
    for (const pid of AIplayers) updateAI(g, pid, DT);
    updateGame(g, DT);
    if (g.time - lastSample >= sampleEvery) {
      lastSample = g.time;
      for (const p of g.players) {
        const pw = g.militaryPower(p.id);
        if (pw > peakPow[p.id]) peakPow[p.id] = pw;
      }
      if (g.time - lastTerr >= terrEvery) {
        lastTerr = g.time;
        const tc = g.territoryCounts();
        for (const p of g.players) if (tc[p.id] > peakTerr[p.id]) peakTerr[p.id] = tc[p.id];
      }
    }
  }
  for (const p of g.players) {
    const pw = g.militaryPower(p.id);
    if (pw > peakPow[p.id]) peakPow[p.id] = pw;
  }
  const finalTerr = g.territoryCounts();
  for (const p of g.players) if (finalTerr[p.id] > peakTerr[p.id]) peakTerr[p.id] = finalTerr[p.id];
  const winnerPid = g.winner ? g.winner.pid : -1;
  const winnerReason = g.winner ? g.winner.reason : 'timeout';
  const errors = g.players.reduce((s, p) => s + (p.isAI ? ((g.aiStates[p.id] && g.aiStates[p.id].errors) || 0) : 0), 0);
  const players = g.players.map(p => {
    const st = p.stats, civ = CIV_BY_ID[p.civ];
    return {
      pid: p.id, name: p.name, civ: p.civ, civName: civ.name, archetype: civ.archetype,
      difficulty: p.difficulty, personality: p.personality, team: p.team,
      isWinner: winnerPid === p.id, winnerReason, defeated: p.defeated,
      age: p.age,
      resourcesGathered: { ...st.gathered }, resourcesGatheredTotal: st.gatheredTotal,
      resourcesSpent: { ...st.spent }, resourcesSpentTotal: st.spentTotal,
      villagersProduced: st.villagersProduced, militaryProduced: st.militaryProduced, producedByType: { ...st.producedByType },
      buildingsConstructed: st.constructed, builtByType: { ...st.builtByType },
      ageTimes: { ...st.ageTimes }, techs: st.techs.slice(), techCount: st.techs.length,
      militaryLost: st.militaryLost, militaryLostByType: { ...st.militaryLostByType },
      militaryStrength: g.militaryPower(p.id), peakMilitaryStrength: peakPow[p.id],
      tradeIncome: st.tradeGold,
      territoryControlled: finalTerr[p.id] || 0, peakTerritory: peakTerr[p.id] || 0,
      uniqueUnit: civ.uniqueUnit, uniqueUnitProduced: st.producedByType[civ.uniqueUnit] || 0,
      uniqueUnitName: UNITS[civ.uniqueUnit].name,
      uniqueTech: civ.uniqueTech, uniqueTechName: TECH_BY_ID[civ.uniqueTech].name,
      uniqueTechResearched: st.techs.includes(civ.uniqueTech),
      finalResources: { ...p.resources },
    };
  });
  return {
    id: spec.id, scenarioId: spec.scenarioId, group: spec.group, repeat: spec.repeat, seed: spec.seed,
    mapType: spec.mapType, mapSize: spec.mapSize, startResources: spec.startResources, startAge: spec.startAge || 0,
    duration: g.time, finished: g.finished, winnerPid, winnerCiv: winnerPid >= 0 ? g.players[winnerPid].civ : null,
    winnerReason, errors, players,
  };
}

function emptyCivAgg(civ) {
  const n = 0;
  return {
    civ: civ.id, name: civ.name, archetype: civ.archetype, games: 0, wins: 0, decisiveGames: 0, draws: 0, timeouts: 0,
    ageGames: 0, durationSum: 0, winDurationSum: 0,
    gathered: 0, spent: 0, villagers: 0, military: 0, buildings: 0,
    techs: 0, militaryLost: 0, strength: 0, peakStrength: 0, trade: 0, territory: 0, peakTerritory: 0,
    uniqueUnitProduced: 0, uniqueUnitGames: 0, uniqueUnitWins: 0,
    uniqueTechCount: 0, ageReached: [0, 0, 0, 0],
    ageTimeSum: [0, 0, 0, 0], ageTimeN: [0, 0, 0, 0],
    ageEndSum: 0, scenarioGames: 0, scenarioWins: 0,
    _n: n,
  };
}

export function analyzeResults(matches, cfg = BALANCE_TEST) {
  const byCiv = {};
  const victoryTypes = { conquest: 0, wonder: 0, relic: 0, timeout: 0 };
  for (const c of CIVS) byCiv[c.id] = emptyCivAgg(c);
  const scenarios = {};
  const addAvg = (o, k, v) => { o[k] += v; };
  for (const m of matches) {
    if (!scenarios[m.scenarioId]) scenarios[m.scenarioId] = { id: m.scenarioId, games: 0, wins: {}, mapType: m.mapType, mapSize: m.mapSize, startAge: m.startAge || 0, durationSum: 0, timeouts: 0 };
    const sc = scenarios[m.scenarioId];
    sc.games++; sc.durationSum += m.duration; if (!m.finished) sc.timeouts++;
    const outcome = !m.finished ? 'timeout' : (m.winnerReason || 'other');
    victoryTypes[outcome] = (victoryTypes[outcome] || 0) + 1;
    for (const p of m.players) {
      const a = byCiv[p.civ];
      if (!a) continue;
      a.games++; a.durationSum += m.duration;
      if (p.isWinner) { a.wins++; a.winDurationSum += m.duration; sc.wins[p.civ] = (sc.wins[p.civ] || 0) + 1; }
      const decisive = m.finished && p.winnerReason !== 'timeout';
      if (decisive) a.decisiveGames++; else { a.timeouts++; a.draws++; }
      addAvg(a, 'gathered', p.resourcesGatheredTotal);
      addAvg(a, 'spent', p.resourcesSpentTotal);
      addAvg(a, 'villagers', p.villagersProduced);
      addAvg(a, 'military', p.militaryProduced);
      addAvg(a, 'buildings', p.buildingsConstructed);
      addAvg(a, 'techs', p.techCount);
      addAvg(a, 'militaryLost', p.militaryLost);
      addAvg(a, 'strength', p.militaryStrength);
      addAvg(a, 'peakStrength', p.peakMilitaryStrength);
      addAvg(a, 'trade', p.tradeIncome);
      addAvg(a, 'territory', p.territoryControlled);
      addAvg(a, 'peakTerritory', p.peakTerritory);
      if (!(m.startAge > 0)) {
        a.ageGames++;
        addAvg(a, 'ageEndSum', p.age + 1);
        for (let age = 1; age <= 3; age++) {
          const at = p.ageTimes[age];
          if (p.age >= age || at != null) a.ageReached[age]++;
          if (at != null) { a.ageTimeSum[age] += at; a.ageTimeN[age]++; }
        }
      }
      a.uniqueUnitProduced += p.uniqueUnitProduced;
      if (p.uniqueUnitProduced > 0) { a.uniqueUnitGames++; if (p.isWinner) a.uniqueUnitWins++; }
      if (p.uniqueTechResearched) a.uniqueTechCount++;
    }
  }
  const civRows = CIVS.map(c => {
    const a = byCiv[c.id], g = Math.max(1, a.games);
    return {
      civ: a.civ, name: a.name, archetype: a.archetype, games: a.games, wins: a.wins, decisiveGames: a.decisiveGames, ageGames: a.ageGames,
      winRate: a.decisiveGames ? a.wins / a.decisiveGames : 0, overallWinRate: a.games ? a.wins / a.games : 0, timeouts: a.timeouts,
      avgDuration: a.durationSum / g, avgWinDuration: a.wins ? a.winDurationSum / a.wins : 0,
      avgGathered: a.gathered / g, avgSpent: a.spent / g, avgVillagers: a.villagers / g,
      avgMilitary: a.military / g, avgBuildings: a.buildings / g, avgTechs: a.techs / g,
      avgMilitaryLost: a.militaryLost / g, avgStrength: a.strength / g, avgPeakStrength: a.peakStrength / g,
      avgTrade: a.trade / g, avgTerritory: a.territory / g, avgPeakTerritory: a.peakTerritory / g,
      ageTimes: { 1: a.ageTimeN[1] ? a.ageTimeSum[1] / a.ageTimeN[1] : null, 2: a.ageTimeN[2] ? a.ageTimeSum[2] / a.ageTimeN[2] : null, 3: a.ageTimeN[3] ? a.ageTimeSum[3] / a.ageTimeN[3] : null },
      ageReach: { 1: a.ageGames ? a.ageReached[1] / a.ageGames : 0, 2: a.ageGames ? a.ageReached[2] / a.ageGames : 0, 3: a.ageGames ? a.ageReached[3] / a.ageGames : 0 },
      avgAgeEnd: a.ageGames ? a.ageEndSum / a.ageGames : null,
      uniqueUnit: c.uniqueUnit, uniqueUnitName: UNITS[c.uniqueUnit].name,
      uniqueUnitProduced: a.uniqueUnitProduced, uniqueUnitGames: a.uniqueUnitGames,
      uniqueUnitRate: a.games ? a.uniqueUnitGames / a.games : 0,
      uniqueUnitWinRate: a.uniqueUnitGames ? a.uniqueUnitWins / a.uniqueUnitGames : null,
      uniqueTech: c.uniqueTech, uniqueTechName: TECH_BY_ID[c.uniqueTech].name,
      uniqueTechRate: a.games ? a.uniqueTechCount / a.games : 0,
      _raw: a,
    };
  });
  const ranked = civRows.slice().sort((a, b) => b.winRate - a.winRate || b.wins - a.wins || a.name.localeCompare(b.name));
  const th = cfg.thresholds || {};
  const high = civRows.filter(r => r.decisiveGames >= (th.minGames || 8) && r.winRate >= (th.highWinRate || 0.65)).map(r => r.civ);
  const low = civRows.filter(r => r.decisiveGames >= (th.minGames || 8) && r.winRate <= (th.lowWinRate || 0.35)).map(r => r.civ);
  const ages = [1, 2, 3].map(age => {
    const vals = civRows.filter(r => r.ageTimes[age] != null).map(r => r.ageTimes[age]);
    return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
  });
  const ageOutliers = [];
  for (const age of [1, 2, 3]) {
    if (ages[age - 1] == null) continue;
    for (const r of civRows) {
      if (r.ageTimes[age] == null) continue;
      const diff = r.ageTimes[age] - ages[age - 1];
      if (Math.abs(diff) >= Math.max(35, ages[age - 1] * 0.12)) ageOutliers.push({ civ: r.civ, age: age + 1, time: r.ageTimes[age], avg: ages[age - 1], diff });
    }
  }
  const uuRows = CIVS.map(c => uniqueUnitStudy(c, byCiv[c.id]));
  const uuOver = uuRows.filter(u => u.flags.includes('strong')).map(u => u.civ);
  const uuUnder = uuRows.filter(u => u.flags.includes('weak')).map(u => u.civ);
  const uuUnderused = uuRows.filter(u => u.flags.includes('underused')).map(u => u.civ);
  const econRows = CIVS.map(c => econStudy(c, byCiv[c.id]));
  const fieldGather = econRows.reduce((s, e) => s + e.gathered, 0) / Math.max(1, econRows.length);
  const fieldTrade = econRows.reduce((s, e) => s + e.trade, 0) / Math.max(1, econRows.length);
  for (const e of econRows) {
    e.gatheredVsField = fieldGather > 0 ? e.gathered / fieldGather : 1;
    e.tradeVsField = fieldTrade > 0 ? e.trade / fieldTrade : null;
    e.excessiveGather = e.gatheredVsField >= 1.12 && e.winRate >= 0.5 && e.decisiveGames >= 8;
    e.excessiveTrade = fieldTrade > 0 && e.trade >= fieldTrade * 1.5 && e.trade >= (th.tradeMinForExcess || 50) && e.winRate >= 0.5 && e.decisiveGames >= 8;
  }
  const econOver = econRows.filter(e => e.excessiveGather || e.excessiveTrade).map(e => e.civ);
  const techRows = CIVS.map(c => techStudy(c, byCiv[c.id]));
  return {
    matches: matches.length, civRows, ranked, byCiv, scenarios, thresholds: th, victoryTypes,
    highWinRate: high, lowWinRate: low, averageAgeTimes: ages, ageOutliers,
    uuRows, uuOver, uuUnder, uuUnderused, econRows, econOver, fieldGather, fieldTrade, techRows,
    determinism: null,
  };
}

function unitCostTotal(type) { return Object.values(UNITS[type].cost || {}).reduce((s, v) => s + v, 0); }
function refUnitFor(uu) {
  if (uu.cls === 'infantry') return uu.age >= 3 ? 'elite_infantry' : uu.age >= 2 ? 'heavy_infantry' : 'swordsman';
  if (uu.cls === 'archer') return uu.age >= 3 ? 'elite_archer' : uu.age >= 2 ? 'longbowman' : 'archer';
  if (uu.cls === 'cavalry') {
    if ((uu.range || 0) > 0) return uu.age >= 3 ? 'mounted_archer' : 'light_cavalry';
    return uu.age >= 2 ? 'heavy_cavalry' : 'light_cavalry';
  }
  if (uu.cls === 'naval') return uu.age >= 3 ? 'advanced_warship' : 'warship';
  return null;
}
function unitValue(type) {
  const u = UNITS[type];
  const dps = u.reload > 0 ? u.atk / u.reload : 0;
  const effHp = u.hp * (1 + (u.armor.melee + u.armor.ranged) * 0.06);
  const bonus = Object.values(u.bonus || {}).reduce((s, v) => s + v, 0);
  const cost = Math.max(1, unitCostTotal(type));
  const value = effHp * 0.35 + dps * 12 + (u.range || 0) * 0.18 + bonus * 14 + (u.speed || 0) * 0.15;
  return { type, name: u.name, cls: u.cls, age: u.age, cost, hp: u.hp, atk: u.atk, range: u.range || 0, reload: u.reload, armor: u.armor, speed: u.speed, bonus: u.bonus, totalBonus: bonus, dps, effHp, value, perCost: value / cost, buildingAtk: u.buildingAtk || 0 };
}
function uniqueUnitStudy(civ, a) {
  const uu = UNITS[civ.uniqueUnit];
  const ref = refUnitFor(uu);
  const uv = unitValue(civ.uniqueUnit);
  const rv = ref ? unitValue(ref) : null;
  const games = a.games || 0;
  const uuGames = a.uniqueUnitGames || 0;
  const winRate = games ? a.wins / games : 0;
  const uuWinRate = uuGames ? a.uniqueUnitWins / uuGames : null;
  const perGame = games ? a.uniqueUnitProduced / games : 0;
  const valueRatio = rv ? uv.perCost / rv.perCost : 1;
  const flags = [];
  if (uuGames >= 3 && uuWinRate != null && uuWinRate >= 0.65 && winRate >= 0.5) flags.push('strong');
  if (uuGames >= 3 && uuWinRate != null && uuWinRate < winRate - 0.15) flags.push('weak');
  if (valueRatio >= 1.3 && perGame >= 0.5) flags.push('strong');
  if (valueRatio <= 0.78) flags.push('weak');
  if (games >= 8 && perGame < 0.5) flags.push('underused');
  return {
    civ: civ.id, name: civ.name, uniqueUnit: civ.uniqueUnit, uniqueUnitName: uu.name, refUnit: ref, refName: ref ? UNITS[ref].name : '—',
    cost: uv.cost, hp: uv.hp, atk: uv.atk, range: uv.range, reload: uv.reload, armor: uv.armor, totalBonus: uv.totalBonus,
    valuePerCost: uv.perCost, refValuePerCost: rv ? rv.perCost : null, valueRatio,
    produced: a.uniqueUnitProduced, games: uuGames, perGame, winRate, uuWinRate, flags,
  };
}
function econStudy(civ, a) {
  const m = civ.mods || {};
  const parts = [];
  if (m.gather) for (const [r, v] of Object.entries(m.gather)) parts.push(`${r} gather ×${v}`);
  if (m.farmRate) parts.push(`farm ×${m.farmRate}`);
  if (m.tradeProfit) parts.push(`trade profit ×${m.tradeProfit}`);
  if (m.buildingCost) for (const [b, v] of Object.entries(m.buildingCost)) parts.push(`${b} cost ×${v}`);
  if (m.startBonus) parts.push(`start bonus ${Object.entries(m.startBonus).map(([k, v]) => `${k}+${v}`).join(', ')}`);
  if (m.researchSpeed) parts.push(`research ×${m.researchSpeed}`);
  const ut = TECH_BY_ID[civ.uniqueTech];
  return { civ: civ.id, name: civ.name, parts, uniqueTech: ut.name, uniqueTechMods: ut.mods, gathered: a.gathered / Math.max(1, a.games), trade: a.trade / Math.max(1, a.games), spent: a.spent / Math.max(1, a.games), winRate: a.decisiveGames ? a.wins / a.decisiveGames : 0, decisiveGames: a.decisiveGames };
}
function techStudy(civ, a) {
  const t = TECH_BY_ID[civ.uniqueTech];
  const cost = Object.values(t.cost).reduce((s, v) => s + v, 0);
  const keys = Object.keys(t.mods);
  const navalOnlyAttack = t.mods.unitAtk && Object.keys(t.mods.unitAtk).length === 1 && t.mods.unitAtk.naval;
  const defenseOnly = keys.every(k => ['buildingHp', 'wallHp', 'towerDmg', 'towerRange'].includes(k));
  const tradeDependent = !!t.mods.tradeProfit && keys.every(k => ['tradeProfit', 'researchSpeed'].includes(k));
  let review = 'Broad';
  if (navalOnlyAttack) review = 'Naval attack bonus; map-dependent';
  else if (tradeDependent) review = 'Trade-dependent';
  else if (defenseOnly) review = 'Defensive bonus; map/strategy-dependent';
  else if (t.age >= 3 && cost >= 550) review = 'Highest cost and late age';
  return {
    civ: civ.id, name: civ.name, tech: t.name, age: t.age, cost, time: t.time,
    mods: t.mods, rate: a.games ? a.uniqueTechCount / a.games : 0, count: a.uniqueTechCount, decisiveGames: a.decisiveGames,
    winRate: a.decisiveGames ? a.wins / a.decisiveGames : 0, review,
  };
}

function pct(v) { return v == null ? '—' : `${Math.round(v * 100)}%`; }
function num(v, d = 0) { return v == null || !isFinite(v) ? '—' : v.toFixed(d); }
function ageLabel(age) { return ['Age II', 'Age III', 'Age IV'][age - 1] || `Age ${age + 1}`; }

export function formatReport(analysis, meta = {}) {
  const th = analysis.thresholds;
  const L = [];
  L.push('# Caldrith — Civilization Balance Report');
  L.push('');
  L.push(`Generated from ${analysis.matches} deterministic AI-vs-AI matches.`);
  if (meta.generatedAt) L.push(`Run date: ${meta.generatedAt}.`);
  L.push('');
  L.push('## Method');
  L.push('');
  L.push('- Match caps are set per scenario in `BALANCE_TEST` (15–40 simulated minutes). A match that reaches its cap without a winner counts as a timeout/draw and is excluded from win rates; its economy, age, territory and technology data are still collected. Victory rules: conquest, wonder, relic.');
  L.push('- Every match uses a fixed seed and the same 30 Hz simulation as the game. Each scenario runs all eight civilizations once per repeat, with side swaps across pairings; repeated matches use different map seeds. Core scenarios repeat every pairing, while the most expensive variants run one repeat each.');
  const typeNames = meta.mapTypes ? meta.mapTypes.map(id => (MAP_TYPES.find(x => x.id === id) || { name: id }).name).join(', ') : 'plains, desert, islands, forest, archipelago, continental, mountains, Europe — Nations';
  L.push(`- The matrix covers ${meta.scenarios != null ? meta.scenarios : 'multiple'} scenarios across map types (${typeNames}), map sizes (${meta.mapSizes ? meta.mapSizes.join(', ') : '64, 88, 112, 144'}), all five AI personalities, all four difficulties, and all four starting-resource levels.`);
  L.push('- Win rate is wins divided by decisive matches (wins plus losses). Timeouts are draws and are listed separately, so a slow stalemate cannot make every civilization look weak. Age-progression averages use only matches that start in Age I.');
  const lateSc = Object.values(analysis.scenarios).filter(sc => (sc.startAge || 0) > 0);
  if (lateSc.length) L.push(`- Late-game check: ${lateSc.map(sc => sc.id).join(', ')} starts in Age IV with rich resources and is excluded from age-progression averages; its wins and economy data stay in the totals.`);
  L.push('- AI note: the computer players spend most Town Center time on villagers and do not reach every late technology. Since 3.5.0 they save wood and stone for a Castle once they have 14 villagers, place it with a wider search radius (18 tiles), train their realm\'s Castle unique unit, and Thalassara adds Tide Reavers to its fleet. Low unique-unit production or unique-tech research is still an AI-access signal as well as a balance signal; the report separates static comparisons from observed usage.');
  L.push('- Statistics come from the simulation itself. "Spent" counts resources paid for units, buildings, technologies and ages (refunds subtract); "Territory" is controlled land tiles using the same building-influence rule as the map overlay (or kingdom land on Europe — Nations); "Military strength" is the military power score at the end, and peak strength/territory are sampled during the match.');
  L.push('- Unique units are only counted when trained (not starting units). Military units exclude villagers, scouts, traders, fishing boats and transports.');
  L.push('');
  L.push('## Civilization summary');
  L.push('');
  L.push('| Civilization | Archetype | Games | Wins | Decisive | Win rate (decisive) | Timeouts | Avg duration | Age II | Age III | Age IV | Gathered | Spent | Villagers | Military | Buildings | Techs | Mil. lost | Mil. strength | Trade | Territory |');
  L.push('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const r of analysis.ranked) {
    L.push(`| ${r.name} | ${r.archetype} | ${r.games} | ${r.wins} | ${r.decisiveGames} | ${pct(r.winRate)} | ${r.timeouts} | ${Math.round(r.avgDuration)}s | ${r.ageTimes[1] != null ? Math.round(r.ageTimes[1]) + 's' : '—'} | ${r.ageTimes[2] != null ? Math.round(r.ageTimes[2]) + 's' : '—'} | ${r.ageTimes[3] != null ? Math.round(r.ageTimes[3]) + 's' : '—'} | ${num(r.avgGathered)} | ${num(r.avgSpent)} | ${num(r.avgVillagers, 1)} | ${num(r.avgMilitary, 1)} | ${num(r.avgBuildings, 1)} | ${num(r.avgTechs, 1)} | ${num(r.avgMilitaryLost, 1)} | ${num(r.avgStrength, 1)} | ${num(r.avgTrade)} | ${num(r.avgTerritory)} |`);
  }
  L.push('');
  L.push('Age columns show the average simulated time when the civilization finished advancing into that age (only Age I starts that reached the age are averaged). The table is sorted by decisive win rate.');
  L.push('');
  L.push('## Balance findings');
  L.push('');
  L.push('### Win rates');
  L.push('');
  const high = analysis.ranked.filter(r => analysis.highWinRate.includes(r.civ));
  const low = analysis.ranked.filter(r => analysis.lowWinRate.includes(r.civ));
  if (high.length) L.push(`- **Consistently high win rate** (≥ ${pct(th.highWinRate)} with at least ${th.minGames} decisive games): ${high.map(r => `${r.name} (${pct(r.winRate)}, ${r.wins}/${r.decisiveGames} decisive)`).join(', ')}.`);
  else L.push(`- No civilization reached the high-win-rate threshold (≥ ${pct(th.highWinRate)} with at least ${th.minGames} decisive games).`);
  if (low.length) L.push(`- **Consistently low win rate** (≤ ${pct(th.lowWinRate)} with at least ${th.minGames} decisive games): ${low.map(r => `${r.name} (${pct(r.winRate)}, ${r.wins}/${r.decisiveGames} decisive)`).join(', ')}.`);
  else L.push(`- No civilization fell to the low-win-rate threshold (≤ ${pct(th.lowWinRate)} with at least ${th.minGames} decisive games).`);
  const spread = analysis.ranked.length ? analysis.ranked[0].winRate - analysis.ranked[analysis.ranked.length - 1].winRate : 0;
  L.push(`- Win-rate spread from first to last: ${pct(spread)}. A single match never decides a change; the thresholds and repeat counts are set in \`BALANCE_TEST\` in \`src/config.js\`.`);
  L.push('');
  L.push('### Victory types');
  L.push('');
  const vt = analysis.victoryTypes || {};
  L.push('| Outcome | Matches |');
  L.push('|---|---:|');
  L.push(`| Conquest | ${vt.conquest || 0} |`);
  L.push(`| Wonder | ${vt.wonder || 0} |`);
  L.push(`| Relic | ${vt.relic || 0} |`);
  L.push(`| Timeout (no winner) | ${vt.timeout || 0} |`);
  if (vt.other) L.push(`| Other | ${vt.other} |`);
  L.push('');
  L.push('Counts cover every match in the matrix. Timeouts reached the match time cap without a winner.');
  L.push('');
  L.push('### Scenario coverage');
  L.push('');
  L.push('| Scenario | Map | Size | Start | Games | Avg duration | Timeouts | Winner distribution |');
  L.push('|---|---|---:|---|---:|---:|---:|---|');
  const ageStart = ['Age I', 'Age II', 'Age III', 'Age IV'];
  for (const sc of Object.values(analysis.scenarios)) {
    const wins = Object.entries(sc.wins).map(([c, n]) => `${CIV_BY_ID[c].name} ${n}`).join(', ') || 'none';
    const mt = MAP_TYPES.find(x => x.id === sc.mapType);
    L.push(`| ${sc.id} | ${mt ? mt.name : sc.mapType} | ${sc.mapSize} | ${ageStart[sc.startAge || 0] || 'Age I'} | ${sc.games} | ${Math.round(sc.durationSum / Math.max(1, sc.games))}s | ${sc.timeouts} | ${wins} |`);
  }
  L.push('');
  L.push('### Unique units');
  L.push('');
  L.push('| Civilization | Unique unit | Ref. unit | Cost | HP | Atk | Range | Armor M/R | Bonuses | Value/cost vs ref | Produced | Games with UU | Win rate with UU | Flags |');
  L.push('|---|---|---|---:|---:|---:|---:|---|---|---:|---:|---:|---:|---|');
  for (const u of analysis.uuRows) {
    L.push(`| ${u.name} | ${u.uniqueUnitName} | ${u.refName} | ${u.cost} | ${u.hp} | ${u.atk} | ${u.range} | ${u.armor.melee}/${u.armor.ranged} | ${u.totalBonus || '—'} | ${num(u.valueRatio, 2)}× | ${u.produced} | ${u.games} (${num(u.perGame, 2)}/game) | ${u.uuWinRate == null ? '—' : pct(u.uuWinRate)} | ${u.flags.join(', ') || '—'} |`);
  }
  L.push('');
  L.push('"Value/cost vs ref" is a static score (effective health, damage per second, range, speed and bonuses divided by total resource cost) compared with the standard unit of the same class and closest age. It is a prompt for review, not a verdict by itself.');
  L.push('');
  if (analysis.uuOver.length) L.push(`- **Overpowered unique-unit candidates** (value/cost ≥ 1.30× reference, or ≥ 65% wins with the unit over at least 3 games): ${analysis.uuOver.map(id => { const u = analysis.uuRows.find(x => x.civ === id); return `${u.name} — ${u.uniqueUnitName} (${u.flags.join('/')}; ${num(u.valueRatio, 2)}× value/cost${u.uuWinRate == null ? '' : `, ${pct(u.uuWinRate)} win rate with the unit`}, ${num(u.perGame, 2)} built per game)`; }).join('; ')}.`);
  else L.push('- **Overpowered unique-unit candidates:** none. No unique unit reached the review threshold (value/cost ≥ 1.30× reference, or ≥ 65% wins with the unit over at least 3 games).');
  if (analysis.uuUnder.length) L.push(`- **Underpowered unique-unit candidates** (value/cost ≤ 0.78× reference, or clearly lower win rate with the unit): ${analysis.uuUnder.map(id => { const u = analysis.uuRows.find(x => x.civ === id); return `${u.name} — ${u.uniqueUnitName} (${u.flags.join('/')}; ${num(u.valueRatio, 2)}× value/cost${u.uuWinRate == null ? '' : `, ${pct(u.uuWinRate)} win rate with it`}, ${num(u.perGame, 2)} built per game)`; }).join('; ')}.`);
  else L.push('- **Underpowered unique-unit candidates:** none. No unique unit fell below the review threshold (value/cost ≤ 0.78× reference, or clearly lower win rate with the unit over at least 3 games).');
  const totalUU = analysis.uuRows.reduce((s, u) => s + u.produced, 0);
  if (analysis.uuUnderused.length) L.push(`- **Underused unique units:** ${analysis.uuUnderused.map(id => { const u = analysis.uuRows.find(x => x.civ === id); return `${u.name} — ${u.uniqueUnitName} (${u.produced} trained, ${num(u.perGame, 2)}/game)`; }).join(', ')}.${totalUU === 0 ? ' The AI trained no unique unit in this run; static value/cost ratios, not the zero production column, decide whether the unit itself is weak.' : ' Low use can still come from Castle timing, resources or army space, not only from unit strength.'}`);
  else if (totalUU === 0) L.push('- No unique unit was trained in this run. Static value/cost ratios are compared with the standard unit of the same class and closest age.');
  L.push('');
  L.push('### Economic bonuses');
  L.push('');
  L.push('| Civilization | Bonus summary | Avg gathered | vs field | Avg spent | Avg trade income | Win rate (decisive) |');
  L.push('|---|---|---:|---:|---:|---:|---:|');
  for (const e of analysis.econRows) {
    L.push(`| ${e.name} | ${e.parts.join('; ') || '—'} | ${num(e.gathered)} | ${num(e.gatheredVsField * 100, 0)}% | ${num(e.spent)} | ${num(e.trade)} | ${pct(e.winRate)} |`);
  }
  L.push('');
  const topGather = analysis.ranked.slice().sort((a, b) => b.avgGathered - a.avgGathered)[0];
  const topTrade = analysis.ranked.slice().sort((a, b) => b.avgTrade - a.avgTrade)[0];
  if (analysis.econOver.length) {
    L.push(`- **Excessive economic bonus candidates** (gathered ≥ 12% above the field average with ≥ 50% decisive wins, or trade income ≥ 1.5× the field average and at least ${th.tradeMinForExcess || 50} gold per match, also with ≥ 50% decisive wins): ${analysis.econOver.map(id => { const e = analysis.econRows.find(x => x.civ === id); return `${e.name} (${num(e.gatheredVsField * 100, 0)}% of field gathering, ${pct(e.winRate)} decisive win rate${e.excessiveTrade ? ', high trade income' : ''})`; }).join('; ')}.`);
  } else {
    L.push(`- **Excessive economic bonus candidates:** none. Highest gathering is ${topGather.name} at ${num(analysis.fieldGather > 0 ? topGather.avgGathered / analysis.fieldGather * 100 : 100, 0)}% of the field average, which stays below the review threshold.`);
  }
  L.push(`- Highest average gathering: ${topGather.name} (${num(topGather.avgGathered)} resources per match). Highest average trade income: ${topTrade.name} (${num(topTrade.avgTrade)} gold per match; field average ${num(analysis.fieldTrade)}).`);
  L.push('- Economic bonuses are judged together with win rate, gathered total and spending. Raw gathering alone is not a reason to nerf a civilization: a bonus can be strong without making the civilization dominant.');
  L.push('');
  L.push('### Civilization-specific technologies');
  L.push('');
  L.push('| Civilization | Unique tech | Age | Cost | Time | Effects | Review | Researched in | Win rate (decisive) |');
  L.push('|---|---|---:|---:|---:|---|---|---:|---:|');
  for (const t of analysis.techRows) {
    L.push(`| ${t.name} | ${t.tech} | ${t.age + 1} | ${t.cost} | ${t.time}s | ${JSON.stringify(t.mods)} | ${t.review} | ${pct(t.rate)} (${t.count}) | ${pct(t.winRate)} |`);
  }
  L.push('');
  const weakTechs = analysis.techRows.filter(t => t.rate < (th.weakTechRate || 0.4));
  if (weakTechs.length) L.push(`- **Rarely researched in this run** (under ${pct(th.weakTechRate || 0.4)} of games): ${weakTechs.map(t => `${t.name} — ${t.tech} (${pct(t.rate)})`).join(', ')}. Low research counts also reflect Town Center villager queues and how few matches reach Age III/IV; they are not proof that every listed technology is weak.`);
  else L.push('- Every unique technology was researched in at least the review share of games.');
  const reviewTechs = analysis.techRows.filter(t => t.review !== 'Broad');
  if (reviewTechs.length) L.push(`- **Weak unique-tech candidates from static review:** ${reviewTechs.map(t => `${t.name} — ${t.tech} (${t.review.toLowerCase()})`).join('; ')}. Narrow or trade-dependent bonuses are weaker in matches that do not use that plan; they are candidates for review, not automatic nerfs.`);
  L.push('');
  L.push('### Age progression');
  L.push('');
  L.push('| Civilization | Age II reached | Avg Age II | Age III reached | Avg Age III | Age IV reached | Avg Age IV | Avg final age |');
  L.push('|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const r of analysis.ranked) {
    L.push(`| ${r.name} | ${pct(r.ageReach[1])} | ${r.ageTimes[1] != null ? Math.round(r.ageTimes[1]) + 's' : '—'} | ${pct(r.ageReach[2])} | ${r.ageTimes[2] != null ? Math.round(r.ageTimes[2]) + 's' : '—'} | ${pct(r.ageReach[3])} | ${r.ageTimes[3] != null ? Math.round(r.ageTimes[3]) + 's' : '—'} | ${num(r.avgAgeEnd, 2)} |`);
  }
  L.push('');
  if (analysis.ageOutliers.length) {
    const grouped = {};
    for (const o of analysis.ageOutliers) { (grouped[o.civ] = grouped[o.civ] || []).push(o); }
    for (const [civ, arr] of Object.entries(grouped)) {
      L.push(`- ${CIV_BY_ID[civ].name}: ${arr.map(o => `${ageLabel(o.age - 1)} ${o.diff > 0 ? 'later' : 'earlier'} than the field average (${Math.round(o.time)}s vs ${Math.round(o.avg)}s)`).join('; ')}.`);
    }
  } else {
    L.push('- No civilization deviated from the field average age timing by the review threshold (35 seconds or 12%).');
  }
  L.push('');
  L.push('## Balance changes from earlier passes');
  L.push('');
  const adj = meta.adjustments || [];
  if (adj.length) {
    L.push('The entries below record balance changes from earlier passes (1.4.0–2.4.0). Their review notes refer to the 2.4.0 run and are kept as history; the tables above are the current results. No balance value was changed for this report; the findings above are the evidence base for a later, repeated change.');
    L.push('');
    for (const a of adj) {
      L.push(`- **${a.civ} — ${a.change}.** ${a.reason}`);
    }
  } else {
    L.push('- No balance value was changed in this report run. The findings above are the evidence base for a later, repeated change.');
  }
  L.push('');
  L.push('All balance values remain in `src/config.js` (`CIVS`, `UNITS`, `TECHS`, `BALANCE`). The scenarios, repeat count and review thresholds are in `BALANCE_TEST` in the same file.');
  if (analysis.determinism) {
    L.push('');
    L.push(`Determinism check: ${analysis.determinism.ok ? 'PASS' : 'FAIL'} — match ${analysis.determinism.id} was run twice and produced ${analysis.determinism.ok ? 'identical result and statistics' : 'different results'}.`);
  }
  L.push('');
  return L.join('\n');
}

export function runSuiteSequential(specs, onMatch) {
  const out = [];
  for (let i = 0; i < specs.length; i++) {
    const r = runMatch(specs[i]);
    out.push(r);
    if (onMatch) onMatch(r, i, specs.length);
  }
  return out;
}

export async function runSuite(specs, opts = {}) {
  const workers = Math.max(1, Math.min(opts.workers || 1, specs.length || 1));
  if (workers <= 1 || typeof Worker !== 'function') return runSuiteSequential(specs, opts.onMatch);
  const chunks = Array.from({ length: workers }, () => []);
  specs.forEach((s, i) => chunks[i % workers].push({ spec: s, index: i }));
  let done = 0;
  const results = new Array(specs.length);
  await new Promise((resolve, reject) => {
    let remaining = workers;
    for (const chunk of chunks) {
      if (!chunk.length) { remaining--; if (!remaining) resolve(); continue; }
      const w = new Worker(new URL(import.meta.url), { workerData: { chunk } });
      let settled = false;
      w.on('message', (msg) => {
        if (msg.type === 'result') {
          results[msg.index] = msg.result;
          done++;
          if (opts.onMatch) opts.onMatch(msg.result, msg.index, specs.length);
        }
      });
      w.on('error', (err) => { if (!settled) { settled = true; reject(err); } });
      w.on('exit', (code) => {
        if (code !== 0 && !settled) { settled = true; reject(new Error(`balance worker exited with code ${code}`)); return; }
        remaining--;
        if (remaining === 0) resolve();
      });
    }
  });
  return results;
}

function parseArgs(argv) {
  const out = { workers: Math.min(8, Math.max(1, os.availableParallelism ? os.availableParallelism() : 4)) };
  for (const a of argv) {
    if (a.startsWith('--workers=')) out.workers = Math.max(1, parseInt(a.slice(10), 10) || 1);
    else if (a.startsWith('--limit=')) out.limit = Math.max(1, parseInt(a.slice(8), 10) || 1);
    else if (a.startsWith('--filter=')) out.filter = a.slice(9);
    else if (a.startsWith('--repeat=')) out.repeat = Math.max(1, parseInt(a.slice(9), 10) || 1);
    else if (a.startsWith('--out=')) out.out = a.slice(6);
    else if (a.startsWith('--json=')) out.json = a.slice(7);
    else if (a === '--verify') out.verify = true;
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let specs = buildMatchSpecs(BALANCE_TEST, { repeat: args.repeat });
  if (args.filter) specs = specs.filter(s => s.id.includes(args.filter) || s.civ && s.id.includes(args.filter));
  if (args.limit) specs = specs.slice(0, args.limit);
  if (!specs.length) { console.error('No match specs selected.'); process.exit(1); }
  console.log(`Balance run: ${specs.length} matches, ${args.workers} worker(s)${args.filter ? `, filter=${args.filter}` : ''}`);
  const t0 = Date.now();
  const partsPath = args.json ? args.json + '.parts' : null;
  if (partsPath) fs.writeFileSync(partsPath, '');
  const matches = await runSuite(specs, {
    workers: args.workers,
    onMatch: (r, i, total) => {
      if (partsPath) fs.appendFileSync(partsPath, JSON.stringify({ index: i, result: r }) + '\n');
      if ((i + 1) % 10 === 0 || i === total - 1) console.log(`  ${i + 1}/${total} matches done (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    },
  });
  const elapsed = (Date.now() - t0) / 1000;
  const analysis = analyzeResults(matches, args.repeat != null ? { ...BALANCE_TEST, repeat: args.repeat } : BALANCE_TEST);
  if (args.verify) {
    const spec = specs.find(s => s.group === 'two_player') || specs[0];
    const a = JSON.stringify(runMatch(spec));
    const b = JSON.stringify(runMatch(spec));
    analysis.determinism = { ok: a === b, id: spec.id };
    console.log(`Determinism check (${spec.id} twice): ${a === b ? 'PASS' : 'FAIL'}`);
  }
  const meta = {
    maxSeconds: BALANCE_TEST.maxSeconds,
    scenarios: new Set(specs.map(s => s.scenarioId)).size,
    mapTypes: [...new Set(specs.map(s => s.mapType))],
    mapSizes: [...new Set(specs.map(s => s.mapSize))].sort((a, b) => a - b),
    adjustments: BALANCE_TEST.adjustments || [],
    generatedAt: new Date().toISOString().slice(0, 10),
  };
  const report = formatReport(analysis, meta);
  console.log(`Finished ${matches.length} matches in ${elapsed.toFixed(1)}s.`);
  for (const r of analysis.ranked) console.log(`  ${r.name.padEnd(12)} ${String(r.wins).padStart(2)}/${String(r.games).padEnd(2)} ${pct(r.winRate).padStart(4)}  gathered=${num(r.avgGathered)}  age2=${r.ageTimes[1] != null ? Math.round(r.ageTimes[1]) + 's' : '—'}  UU=${num(r.uniqueUnitProduced, 1)}  tech=${pct(r.uniqueTechRate)}`);
  if (args.out) { fs.writeFileSync(args.out, report + '\n'); console.log(`Report written to ${args.out}`); }
  if (args.json) { fs.writeFileSync(args.json, JSON.stringify({ analysis, matches }, null, 2)); console.log(`Raw results written to ${args.json}`); }
}

if (!isMainThread && workerData && workerData.chunk) {
  for (const item of workerData.chunk) {
    const result = runMatch(item.spec);
    parentPort.postMessage({ type: 'result', index: item.index, result });
  }
  parentPort.postMessage({ type: 'workerDone' });
  parentPort.close();
} else if (isMainThread && process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(err => { console.error(err && err.stack || err); process.exit(1); });
}

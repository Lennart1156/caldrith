// Caldrith Grand Strategy balance matrix for 2.2.0.
// Runs observer simulations (all eight realms are AI-controlled) over several seeds, difficulties,
// horizons and stress scenarios. Writes a readable Markdown balance report.
//   node tools/balancetest.mjs                 standard matrix, report in docs/BALANCE_REPORT_2.2.0.md
//   node tools/balancetest.mjs --quick         one short seed for a fast smoke check
//   node tools/balancetest.mjs --years 50 --seeds 1066,2025 --out docs/report.md
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createGrandStrategy } from '../src/grandstrategy/game.js';
import { advanceDay } from '../src/grandstrategy/simulation.js';
import { countryProvinces, controlledProvinces, pairKey } from '../src/grandstrategy/state.js';
import { declareWar, signTreaty } from '../src/grandstrategy/diplomacy.js';
import { GS_AI_DIFFICULTY_IDS } from '../src/grandstrategy/data_politics.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REALMS = ['iberia', 'francia', 'britannia', 'germania', 'italia', 'byzantium', 'scandinavia', 'rus'];
const ALLIANCE_PAIRS = [['iberia', 'francia'], ['britannia', 'germania'], ['italia', 'byzantium'], ['scandinavia', 'rus']];
const LONG_WAR_PAIRS = [['britannia', 'germania'], ['byzantium', 'rus'], ['iberia', 'francia']];

function addTreatyDirect(state, a, b, type) {
  if (!state.countries[a] || !state.countries[b] || state.countries[a].defeated || state.countries[b].defeated) return;
  if ((state.diplomacy.treaties || []).some(t => t.type === type && ((t.a === a && t.b === b) || (t.a === b && t.b === a)))) return;
  state.nextId.treaty = (state.nextId.treaty || 0) + 1;
  state.diplomacy.treaties = state.diplomacy.treaties || [];
  state.diplomacy.treaties.push({ id: 'BT' + state.nextId.treaty, type, a, b, since: state.date.year + '-01-01', sinceDay: state.dayCount, harness: true });
  const key = pairKey(a, b);
  state.diplomacy.relations[key] = Math.max(state.diplomacy.relations[key] || 0, 35);
  state.diplomacy.trust[key] = Math.max(state.diplomacy.trust[key] || 50, 62);
}

function ensureWar(state, a, b) {
  const ca = state.countries[a], cb = state.countries[b];
  if (!ca || !cb || ca.defeated || cb.defeated) return;
  if (state.wars.some(w => !w.ended && ((w.attackers.includes(a) && w.defenders.includes(b)) || (w.attackers.includes(b) && w.defenders.includes(a))))) return;
  declareWar(state, a, b, { reason: 'Balance scenario war' });
}

function setupScenario(state, scenario) {
  if (scenario === 'peace') {
    for (const w of state.wars) if (!w.ended) { w.ended = true; w.endedDay = state.dayCount; }
  } else if (scenario === 'alliances') {
    for (const [a, b] of ALLIANCE_PAIRS) { addTreatyDirect(state, a, b, 'alliance'); addTreatyDirect(state, a, b, 'defensive_pact'); }
  } else if (scenario === 'dependencies') {
    const core = 'francia';
    for (const [i, id] of REALMS.entries()) {
      if (id === core) continue;
      signTreaty(state, id, core, 'trade_agreement', true);
      addTreatyDirect(state, id, core, 'trade_company');
      if (i % 2 === 0) addTreatyDirect(state, id, core, 'infrastructure_pact');
    }
  } else if (scenario === 'crisis') {
    for (const c of Object.values(state.countries)) {
      c.treasury = Math.min(c.treasury, -120);
      c.cycle = c.cycle || {}; c.cycle.phase = 'Depression'; c.cycle.monthsLeft = 36;
      c.stability = Math.max(5, c.stability - 8);
    }
  } else if (scenario === 'expansion') {
    for (const [a, b] of [['francia', 'germania'], ['byzantium', 'rus'], ['britannia', 'scandinavia'], ['iberia', 'francia']]) ensureWar(state, a, b);
  } else if (scenario === 'long_war') {
    for (const [a, b] of LONG_WAR_PAIRS) ensureWar(state, a, b);
  }
}

function scenarioTick(state, scenario) {
  if (scenario === 'peace') {
    for (const w of state.wars) if (!w.ended) { w.ended = true; w.endedDay = state.dayCount; }
  } else if (scenario === 'long_war') {
    for (const [a, b] of LONG_WAR_PAIRS) ensureWar(state, a, b);
  } else if (scenario === 'expansion') {
    const aggressors = Object.values(state.countries).filter(c => !c.defeated && ['expansionist', 'opportunistic', 'militaristic', 'ambitious'].includes(c.personality));
    for (const a of aggressors.slice(0, 3)) {
      const pool = REALMS.filter(id => id !== a.id && state.countries[id] && !state.countries[id].defeated && countryProvinces(state, id).length < countryProvinces(state, a.id).length);
      if (pool.length) ensureWar(state, a.id, pool[(state.dayCount + a.id.length) % pool.length]);
    }
  } else if (scenario === 'crisis') {
    if (state.date.month === 1 && state.date.day === 1 && state.date.year % 5 === 0) {
      for (const c of Object.values(state.countries)) {
        if (c.defeated) continue;
        c.treasury = Math.min(c.treasury, -60);
        c.cycle = c.cycle || {}; c.cycle.phase = 'Depression'; c.cycle.monthsLeft = 24;
      }
    }
  } else if (scenario === 'dependencies') {
    // Periphery realms have almost no strategic stock and depend on imports through the core.
    for (const [i, id] of REALMS.entries()) {
      const c = state.countries[id]; if (!c || c.defeated || id === 'francia' || i % 2 === 1) continue;
      for (const r of ['tools', 'iron', 'horses', 'salt']) c.resources[r] = Math.min(c.resources[r] ?? 0, 0.4);
    }
    if (state.date.month === 1 && state.date.day === 1 && state.date.year % 8 === 0) {
      for (const [i, id] of REALMS.entries()) {
        if (i % 2 === 1 || id === 'francia') continue;
        addTreatyDirect(state, id, 'francia', 'trade_company');
      }
    }
  } else if (scenario === 'alliances') {
    for (const [a, b] of ALLIANCE_PAIRS) addTreatyDirect(state, a, b, 'alliance');
  }
}

function takeSnapshot(state, horizon, job) {
  const rows = [];
  for (const id of REALMS) {
    const c = state.countries[id]; if (!c || c.defeated) continue;
    const provs = countryProvinces(state, id);
    const ctrl = controlledProvinces(state, id);
    const army = state.armies.filter(a => a.country === id).reduce((n, a) => n + a.strength, 0);
    const fleets = state.fleets.filter(f => f.country === id).reduce((n, f) => n + f.ships, 0);
    rows.push({
      id, name: c.name,
      gold: Math.round(c.treasury), debt: Math.max(0, Math.round(-c.treasury)),
      population: Math.round(provs.reduce((n, p) => n + p.population, 0)),
      provinces: ctrl.length, owned: provs.length,
      techs: Object.keys(c.techs || {}).length,
      army: Math.round(army) + Math.round(fleets * 2), stability: Math.round(c.stability || 0),
      trade: Math.round(c.tradeIncome || c.economy?.lastMonth?.trade || 0),
      projects: Object.values(c.projects || {}).reduce((n, v) => n + v, 0),
      overextension: Math.round(c.overextension || 0),
      activeProject: c.activeProject ? 1 : 0,
      wars: state.wars.filter(w => !w.ended && (w.attackers.includes(id) || w.defenders.includes(id))).length,
      alliances: (state.diplomacy.treaties || []).filter(t => (t.type === 'alliance' || t.type === 'defensive_pact') && (t.a === id || t.b === id)).length,
      industry: Math.round((c.industrialization?.factories || 0) + (c.industrialization?.coalMines || 0) + (c.industrialization?.steelworks || 0) + (c.industrialization?.railroads || 0)),
      pollution: Math.round((c.industrialization?.pollution || 0) * 10) / 10,
      reforms: Object.keys(c.reforms?.active || {}).length,
    });
  }
  const avg = (k) => rows.length ? rows.reduce((n, r) => n + r[k], 0) / rows.length : 0;
  const alive = Object.values(state.countries).filter(c => !c.defeated);
  const provsAll = Object.values(state.provinces);
  const hist = (t) => state.history.filter(h => h.type === t).length;
  const histKey = (k) => state.history.filter(h => h.key === k).length;
  return {
    horizon, rows,
    summary: {
      realms: rows.length, gold: avg('gold'), debtTotal: rows.reduce((n, r) => n + r.debt, 0), population: avg('population'), provinces: avg('provinces'),
      techs: avg('techs'), army: avg('army'), stability: avg('stability'), trade: avg('trade'), projects: avg('projects'), overextension: avg('overextension'), industry: avg('industry'), pollution: avg('pollution'), reforms: avg('reforms'),
      advancedStages: alive.filter(c => ['centralised_monarchy', 'administrative_state', 'industrialising_state', 'modernising_civilisation'].includes(c.civStage)).length,
      industrialisingRealms: alive.filter(c => ['industrialising_state', 'modernising_civilisation'].includes(c.civStage)).length,
      coalOutput: provsAll.reduce((n, p) => n + (p.buildings?.coal_mine || 0), 0), steelOutput: provsAll.reduce((n, p) => n + (p.buildings?.steelworks || 0), 0), railroads: provsAll.reduce((n, p) => n + (p.buildings?.railroad || 0), 0),
      pollutionAvg: provsAll.length ? provsAll.reduce((n, p) => n + (p.pollution || 0), 0) / provsAll.length : 0,
      organizations: (state.organizations || []).filter(o => o.active).length, orgMemberships: (state.organizations || []).filter(o => o.active).reduce((n, o) => n + o.members.length, 0),
      movements: alive.reduce((n, c) => n + Object.values(c.movements || {}).filter(m => (m.strength || 0) >= 10).length, 0),
      civStageHist: histKey('history.civStage'), reformHist: histKey('history.reformEnacted'), orgHist: histKey('history.orgFounded'), movementHist: histKey('history.movementAddressed'),
      avgLegitimacy: alive.length ? alive.reduce((n, c) => n + (c.legitimacy || 0), 0) / alive.length : 0,
      activeProjects: rows.reduce((n, r) => n + r.activeProject, 0),
      warsActive: state.wars.filter(w => !w.ended).length,
      peaceTreaties: state.wars.filter(w => w.ended).length,
      treaties: (state.diplomacy.treaties || []).length,
      loans: (state.diplomacy.loans || []).length,
      coalitions: (state.diplomacy.coalitions || []).filter(k => k.active).length,
      maxGold: rows.length ? Math.max(...rows.map(r => r.gold)) : 0,
      inflation: state.inflation?.index ?? 100,
      inflationAvg: alive.length ? alive.reduce((n, c) => n + (c.inflation?.index ?? state.inflation?.index ?? 100), 0) / alive.length : 100,
      crisisAvg: alive.length ? alive.reduce((n, c) => n + (c.crisis?.pressure || 0), 0) / alive.length : 0,
      civilWarsActive: alive.filter(c => c.civilWar).length,
      civilWars: hist('civilwar'),
      revolutions: hist('revolution'),
      revolts: hist('revolt'),
      warDeclarations: state.wars.length,
      sieges: hist('siege'),
      espionage: hist('espionage'),
      secretTreaties: (state.diplomacy.treaties || []).filter(t => t.secret).length,
      sanctions: (state.diplomacy.sanctions || []).length,
      ultimatums: (state.diplomacy.ultimatums || []).length,
      congresses: (state.diplomacy.congresses || []).length,
      cityIdentities: provsAll.filter(p => p.identity).length,
      tensionAvg: provsAll.length ? provsAll.reduce((n, p) => n + (p.culturalTension || 0), 0) / provsAll.length : 0,
      resistanceAvg: provsAll.length ? provsAll.reduce((n, p) => n + (p.resistance || 0), 0) / provsAll.length : 0,
      minorityProvs: provsAll.filter(p => (p.minorities || []).length > 0).length,
      rebelsAlive: Object.values(state.countries).filter(c => c.isRebel && !c.defeated).length,
      navalInvasions: histKey('history.invasionLanded'),
      independenceAvg: provsAll.length ? provsAll.reduce((n, p) => n + (p.independence || 0), 0) / provsAll.length : 0,
      highIndependence: provsAll.filter(p => (p.independence || 0) >= 50).length,
      urbanShare: provsAll.length ? provsAll.reduce((n, p) => n + (p.urbanShare || 0), 0) / provsAll.length : 0,
      investmentTotal: provsAll.reduce((n, p) => n + (p.investment || 0), 0),
      migrationTotal: provsAll.reduce((n, p) => n + Math.abs(p.migrationIn || 0), 0),
      bondsTotal: alive.reduce((n, c) => n + (c.bonds || []).reduce((m, b) => m + (b.principal || 0), 0), 0),
      aiDecisions: alive.reduce((n, c) => n + (c.ai?.decisions?.length || 0), 0),
      warTollRealms: alive.filter(c => c.warToll?.active).length,
      reconstructionProvs: provsAll.filter(p => (p.rebuildProgress || 100) < 99.5).length,
      totalPop: provsAll.reduce((n, p) => n + (p.population || 0), 0),
    },
  };
}

function runJob(job) {
  const g = createGrandStrategy({ seed: job.seed, scenarioId: 'fractured_kingdoms', playerId: 'iberia', observer: true, difficulty: job.difficulty });
  const state = g.state;
  setupScenario(state, job.scenario || 'baseline');
  const marks = [...job.horizons].sort((a, b) => a - b);
  const snapshots = [];
  let markIndex = 0;
  for (let year = 1; year <= job.years; year++) {
    for (let d = 0; d < 365; d++) {
      advanceDay(state);
      if (state.dayCount % 90 === 0) scenarioTick(state, job.scenario || 'baseline');
    }
    if (markIndex < marks.length && year === marks[markIndex]) {
      snapshots.push(takeSnapshot(state, year, job));
      markIndex++;
    }
  }
  return { id: job.id, group: job.group, seed: job.seed, difficulty: job.difficulty, scenario: job.scenario || 'baseline', years: job.years, horizons: job.horizons, snapshots, ms: 0 };
}

function f1(v) { return (Math.round(v * 10) / 10).toFixed(1); }
function mdTable(head, rows) {
  return ['| ' + head.join(' | ') + ' |', '| ' + head.map(() => '---').join(' | ') + ' |', ...rows.map(r => '| ' + r.join(' | ') + ' |')].join('\n');
}

function buildReport(results, config) {
  const longRuns = results.filter(r => r.group === 'long');
  const diffRuns = results.filter(r => r.group === 'difficulty');
  const scenRuns = results.filter(r => r.group === 'scenario');
  const byHorizon = {};
  for (const h of config.horizons) {
    const snaps = [];
    for (const run of longRuns) { const s = run.snapshots.find(x => x.horizon === h); if (s) snaps.push({ run, snap: s }); }
    byHorizon[h] = snaps;
  }
  const avgSummary = (snaps) => {
    const out = {}; const keys = ['gold', 'debtTotal', 'population', 'provinces', 'techs', 'army', 'stability', 'trade', 'projects', 'overextension', 'activeProjects', 'warsActive', 'peaceTreaties', 'treaties', 'loans', 'coalitions', 'maxGold', 'inflation', 'inflationAvg', 'crisisAvg', 'civilWarsActive', 'civilWars', 'revolutions', 'revolts', 'warDeclarations', 'sieges', 'espionage', 'secretTreaties', 'sanctions', 'ultimatums', 'congresses', 'cityIdentities', 'tensionAvg', 'resistanceAvg', 'minorityProvs', 'rebelsAlive', 'navalInvasions', 'independenceAvg', 'highIndependence', 'urbanShare', 'investmentTotal', 'migrationTotal', 'bondsTotal', 'aiDecisions', 'warTollRealms', 'reconstructionProvs', 'totalPop', 'industry', 'pollution', 'reforms', 'advancedStages', 'industrialisingRealms', 'coalOutput', 'steelOutput', 'railroads', 'pollutionAvg', 'organizations', 'orgMemberships', 'movements', 'civStageHist', 'reformHist', 'orgHist', 'movementHist', 'avgLegitimacy'];
    for (const k of keys) out[k] = snaps.length ? snaps.reduce((n, x) => n + x.snap.summary[k], 0) / snaps.length : 0;
    out.realms = snaps.length ? snaps.reduce((n, x) => n + x.snap.summary.realms, 0) / snaps.length : 0;
    return out;
  };
  const lines = [];
  lines.push('# Caldrith Grand Strategy 2.2.0 – Balance Report');
  lines.push('');
  lines.push(`Generated by \`tools/balancetest.mjs\` on ${new Date().toISOString().slice(0, 10)}.`);
  lines.push('');
  lines.push('## Method');
  lines.push('');
  lines.push('- Observer simulations on the 192-province expanded world: all eight realms are controlled by the normal AI. The human player is not passive; no realm receives extra gold, research or troops for the difficulty level.');
  lines.push('- Civilisation stage starts differ by realm (tribal to administrative), reforms cost gold and influence, and industry follows real coal, factory, railway and technology requirements.');
  lines.push('- Long-run matrix: seeds ' + config.seeds.join(', ') + ', horizons ' + config.horizons.join(', ') + ' years, difficulty standard.');
  lines.push('- Difficulty matrix: difficulties ' + config.difficulties.join(', ') + ', ' + config.diffYears + ' years, seed ' + config.diffSeeds.join(', ') + '.');
  lines.push('- Stress scenarios: peace, long wars, economic crisis, expansion, alliances and trade dependencies, each ' + config.scenYears + ' years, seed ' + config.scenSeeds.join(', ') + '. Scenarios change diplomacy, war or trade conditions only; they do not add resources.');
  lines.push('- Values are averages over the surviving realms unless marked as totals. Gold and debt are in gold. Military strength counts field army strength plus two per warship.');
  lines.push('');
  lines.push('## Long-run development (all eight realms, observer AI)');
  lines.push('');
  const longRows = config.horizons.map(h => {
    const a = avgSummary(byHorizon[h] || []);
    return [h + ' y', f1(a.gold), f1(a.maxGold), f1(a.debtTotal), Math.round(a.population), f1(a.inflation), f1(a.crisisAvg), Math.round(a.cityIdentities), f1(a.tensionAvg), f1(a.provinces), f1(a.techs), Math.round(a.army), f1(a.stability), f1(a.trade), f1(a.projects), (a.warsActive).toFixed(1), (a.peaceTreaties).toFixed(1), (a.treaties).toFixed(1)];
  });
  lines.push(mdTable(['Horizon', 'Gold (avg)', 'Gold (max)', 'Debt total', 'Population', 'Inflation', 'Crisis pressure', 'City identities', 'Cultural tension', 'Provinces', 'Techs', 'Military', 'Stability', 'Trade income', 'Project levels', 'Wars active', 'Peace treaties', 'Treaties'], longRows));
  lines.push('');
  const longRows2 = config.horizons.map(h => {
    const a = avgSummary(byHorizon[h] || []);
    return [h + ' y', a.warDeclarations.toFixed(1), a.civilWars.toFixed(1), a.revolutions.toFixed(1), a.revolts.toFixed(1), a.sieges.toFixed(1), a.espionage.toFixed(1), a.navalInvasions.toFixed(1), a.secretTreaties.toFixed(1), a.sanctions.toFixed(1), a.ultimatums.toFixed(1), a.congresses.toFixed(1), a.minorityProvs.toFixed(1), a.resistanceAvg.toFixed(1)];
  });
  lines.push(mdTable(['Horizon', 'Wars begun', 'Civil-war entries', 'Revolutions', 'Revolts', 'Siege entries', 'Spy entries', 'Naval landings', 'Secret treaties', 'Sanctions', 'Ultimatums', 'Congresses', 'Minority provinces', 'Resistance avg'], longRows2));
  lines.push('');
  const longRows3 = config.horizons.map(h => {
    const a = avgSummary(byHorizon[h] || []);
    return [h + ' y', f1(a.independenceAvg) + '%', f1(a.highIndependence), (a.urbanShare * 100).toFixed(1) + '%', f1(a.investmentTotal), f1(a.bondsTotal) + 'g', f1(a.migrationTotal), f1(a.aiDecisions), f1(a.warTollRealms), f1(a.reconstructionProvs)];
  });
  lines.push('Civil-war entries count all recorded civil-war events (starts, settlements and crackdowns) in the world history of each run.');
  lines.push('');
  lines.push(mdTable(['Horizon', 'Independence avg', 'Provinces 50+ independence', 'Urban share', 'Crown investment levels', 'Outstanding bonds', 'Monthly internal migrants', 'Recorded AI decisions', 'Realms under war toll', 'War-damaged provinces'], longRows3));
  lines.push('');
  const longRows4 = config.horizons.map(h => {
    const a = avgSummary(byHorizon[h] || []);
    return [h + ' y', f1(a.advancedStages), f1(a.industrialisingRealms), f1(a.industry), f1(a.pollution), f1(a.pollutionAvg), f1(a.coalOutput), f1(a.steelOutput), f1(a.railroads), f1(a.reforms), f1(a.avgLegitimacy), f1(a.organizations), f1(a.movements), f1(a.civStageHist), f1(a.reformHist)];
  });
  lines.push(mdTable(['Horizon', 'Realms in centralised+ stages', 'Industrialising realms', 'Industrial buildings avg', 'Pollution avg', 'Province pollution avg', 'Coal mines', 'Steelworks', 'Railroads', 'Active reforms avg', 'Legitimacy avg', 'Active organisations', 'Strong movements', 'Stage advances', 'Reforms enacted'], longRows4));
  lines.push('');
  lines.push('Living-world metrics come from the 1.9.0 systems: provincial independence movements, urbanisation, crown investment, domestic bonds, internal migration, AI decision memory, war tolls and reconstruction. 2.0.0 adds civilisation stages, professions, reforms, movements, international organisations, coal, steel, railroads and industrial pollution, all driven by the same simulated economy.');
  lines.push('');
  const lastH = config.horizons[config.horizons.length - 1];
  const firstH = config.horizons[0];
  const aFirst = avgSummary(byHorizon[firstH] || []); const aLast = avgSummary(byHorizon[lastH] || []);
  if (aFirst.population > 0) lines.push(`- Population changed from ${Math.round(aFirst.population)} to ${Math.round(aLast.population)} (${(((aLast.population / aFirst.population) - 1) * 100).toFixed(1)}%).`);
  if (aFirst.provinces > 0) lines.push(`- Average controlled provinces changed from ${f1(aFirst.provinces)} to ${f1(aLast.provinces)}.`);
  lines.push(`- Research grew from ${f1(aFirst.techs)} to ${f1(aLast.techs)} technologies per realm on average.`);
  lines.push(`- Completed national project levels averaged ${f1(aLast.projects)} per realm at ${lastH} years; active projects averaged ${f1(aLast.activeProjects)} per realm.`);
  lines.push(`- Average gold reserves were ${f1(aLast.gold)} (largest single treasury ${f1(aLast.maxGold)}) with average realm debt ${f1(aLast.debtTotal)} at ${lastH} years. The price index stood at ${f1(aLast.inflation)}.`);
  lines.push(`- Average political crisis pressure was ${f1(aLast.crisisAvg)}; ${aLast.civilWarsActive.toFixed(1)} civil wars were active, ${aLast.revolutions.toFixed(1)} revolutions and ${aLast.revolts.toFixed(1)} provincial revolts had been recorded at ${lastH} years.`);
  lines.push(`- ${aLast.cityIdentities.toFixed(1)} provinces per run had a city identity, ${aLast.minorityProvs.toFixed(1)} provinces had cultural minorities and average cultural tension was ${f1(aLast.tensionAvg)} at ${lastH} years.`);
  lines.push(`- Active wars averaged ${f1(aLast.warsActive)} and ended wars (peace treaties) ${f1(aLast.peaceTreaties)} at ${lastH} years; active treaties averaged ${f1(aLast.treaties)}.`);
  lines.push(`- Living-world averages at ${lastH} years: provincial independence ${f1(aLast.independenceAvg)}%, ${f1(aLast.highIndependence)} provinces at 50+ independence, urban share ${(aLast.urbanShare * 100).toFixed(1)}%, ${f1(aLast.investmentTotal)} crown investment levels, ${f1(aLast.bondsTotal)} gold in outstanding bonds, ${f1(aLast.aiDecisions)} recorded AI decisions and ${f1(aLast.reconstructionProvs)} war-damaged provinces.`);
  lines.push('');
  if (longRuns.length) {
    const base = longRuns[0];
    const snap = base.snapshots.find(x => x.horizon === lastH) || base.snapshots[base.snapshots.length - 1];
    if (snap) {
      lines.push(`### Per-realm outcome at ${lastH} years (seed ${base.seed})`);
      lines.push('');
      lines.push(mdTable(['Realm', 'Gold', 'Debt', 'Population', 'Provinces', 'Techs', 'Military', 'Stability', 'Trade', 'Projects', 'Wars', 'Alliances'],
        snap.rows.map(r => [r.name, r.gold, r.debt, r.population, r.provinces, r.techs, r.army, r.stability, r.trade, r.projects, r.wars, r.alliances])));
      lines.push('');
    }
  }
  lines.push('## Difficulty comparison');
  lines.push('');
  const diffRows = config.difficulties.map(d => {
    const runs = diffRuns.filter(r => r.difficulty === d && r.scenario === 'baseline');
    const snaps = runs.map(r => { const s = r.snapshots.find(x => x.horizon === config.diffYears) || r.snapshots[r.snapshots.length - 1]; return { snap: s }; }).filter(x => x.snap);
    const a = avgSummary(snaps);
    return [d, runs[0]?.seed ?? '—', f1(a.gold), f1(a.debtTotal), Math.round(a.population), f1(a.provinces), f1(a.techs), Math.round(a.army), f1(a.stability), f1(a.trade), (a.warsActive).toFixed(1)];
  });
  lines.push(mdTable(['Difficulty', 'Seed', 'Gold', 'Debt total', 'Population', 'Provinces', 'Techs', 'Military', 'Stability', 'Trade', 'Wars active'], diffRows));
  lines.push('');
  lines.push('## Stress scenarios');
  lines.push('');
  const scenNames = ['peace', 'long_war', 'crisis', 'expansion', 'alliances', 'dependencies'];
  const scenRows = scenNames.map(sc => {
    const runs = scenRuns.filter(r => r.scenario === sc);
    const snaps = runs.map(r => { const s = r.snapshots.find(x => x.horizon === config.scenYears) || r.snapshots[r.snapshots.length - 1]; return { snap: s }; }).filter(x => x.snap);
    const a = avgSummary(snaps);
    return [sc, f1(a.gold), f1(a.debtTotal), Math.round(a.population), f1(a.provinces), f1(a.techs), Math.round(a.army), f1(a.stability), f1(a.trade), f1(a.projects), (a.warsActive).toFixed(1), (a.peaceTreaties).toFixed(1), (a.treaties).toFixed(1), (a.loans).toFixed(1)];
  });
  lines.push(mdTable(['Scenario', 'Gold', 'Debt total', 'Population', 'Provinces', 'Techs', 'Military', 'Stability', 'Trade', 'Projects', 'Wars active', 'Peace treaties', 'Treaties', 'Loans'], scenRows));
  lines.push('');
  lines.push('## Reading the results');
  lines.push('');
  lines.push('- Compare realms inside each matrix, not one single run. Growth depends on rulers, geography, personalities and neighbours.');
  lines.push('- The project and economy systems are working when project levels rise over decades, gold reserves do not simply grow without bound for every realm, and debt rises after crises or long wars and falls again in peace.');
  lines.push('- 2.0.0 industrialisation is gradual: coal mines, factories, steelworks and railroads appear only where technology, infrastructure, resources and AI or player investment allow. Civilisation stages advance from institutions, literacy, urbanisation and industry, not from a timer.');
  lines.push('- 1.9.0 balance systems: regional prices follow local supply and demand, shortages slow research and construction, domestic bonds carry real coupons and credit ratings price new debt, and crown investment turns gold into permanent provincial output. Population growth and migration follow living standards, war damage, unemployment and urban markets; cultural autonomy lowers independence movements. AI realms use the same budgets and resources as the player, remember wars, prepare before wars and borrow through bonds.');
  lines.push('- Difficulty changes AI planning and decision quality only. This report does not apply resource bonuses per difficulty, so differences between difficulty rows reflect AI behaviour and starting conditions at that seed.');
  lines.push('- Scenario rows are stress tests with scripted diplomacy or shocks (for example forced wars). Use them to spot extreme outcomes, not as the normal balance baseline.');
  lines.push('- Tiny samples (one seed, 30 years) can swing because of a single war or succession. Re-run with more seeds before changing balance values.');
  lines.push('');
  lines.push('## Raw run list');
  lines.push('');
  lines.push(mdTable(['Group', 'Seed', 'Difficulty', 'Scenario', 'Years', 'Snapshots', 'Realms at end'], results.map(r => {
    const last = r.snapshots[r.snapshots.length - 1];
    return [r.group, r.seed, r.difficulty, r.scenario, r.years, r.snapshots.map(s => s.horizon + 'y').join(', '), last ? last.summary.realms : 0];
  })));
  lines.push('');
  return lines.join('\n') + '\n';
}

function parseArgs() {
  const args = process.argv.slice(2);
  const opt = { quick: args.includes('--quick'), out: 'docs/BALANCE_REPORT_2.2.0.md', workers: Math.max(1, Math.min(4, os.cpus().length)) };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') opt.out = args[++i];
    else if (args[i] === '--workers') opt.workers = Math.max(1, Number(args[++i]) || 1);
    else if (args[i] === '--years') opt.years = Number(args[++i]) || 100;
    else if (args[i] === '--seeds') opt.seeds = args[++i].split(',').map(Number).filter(Boolean);
  }
  return opt;
}

async function main() {
  const opt = parseArgs();
  const config = {
    seeds: opt.seeds || (opt.quick ? [1066] : [1066, 2025, 7777]),
    horizons: opt.years ? [15, 30, 50, 100].filter(h => h <= opt.years) : [15, 30, 50],
    difficulties: GS_AI_DIFFICULTY_IDS,
    diffYears: opt.quick ? 15 : 20, diffSeeds: [1066],
    scenYears: opt.quick ? 15 : 20, scenSeeds: [4242],
    out: opt.out,
  };
  if (opt.quick) config.seeds = config.seeds.slice(0, 1);
  const jobs = [];
  const longYears = opt.years || (opt.quick ? 15 : 50);
  for (const seed of config.seeds) jobs.push({ id: 'long-' + seed, group: 'long', seed, difficulty: 'standard', scenario: 'baseline', years: longYears, horizons: config.horizons.filter(h => h <= longYears) });
  for (const d of config.difficulties) jobs.push({ id: 'diff-' + d, group: 'difficulty', seed: config.diffSeeds[0], difficulty: d, scenario: 'baseline', years: config.diffYears, horizons: [config.diffYears] });
  for (const sc of ['peace', 'long_war', 'crisis', 'expansion', 'alliances', 'dependencies']) jobs.push({ id: 'scen-' + sc, group: 'scenario', seed: config.scenSeeds[0], difficulty: 'standard', scenario: sc, years: config.scenYears, horizons: [config.scenYears] });
  const totalJobs = jobs.length;
  const results = [];
  let next = 0; const startedAt = Date.now();
  await new Promise((resolve, reject) => {
    let active = 0;
    const launch = () => {
      if (next >= jobs.length && active === 0) return resolve();
      while (active < opt.workers && next < jobs.length) {
        const job = jobs[next++]; active++;
        const worker = new Worker(new URL(import.meta.url), { workerData: job });
        worker.on('message', (res) => {
          results.push(res); active--;
          console.log(`[${results.length}/${totalJobs}] ${job.id} done in ${((Date.now() - (res.startedAt || startedAt)) / 1000).toFixed(0)}s (${Math.round((Date.now() - startedAt) / 1000)}s elapsed)`);
          launch();
        });
        worker.on('error', reject);
        worker.on('exit', (code) => { if (code !== 0) reject(new Error('worker failed: ' + job.id + ' exit ' + code)); });
      }
    };
    launch();
  });
  results.sort((a, b) => jobs.findIndex(j => j.id === a.id) - jobs.findIndex(j => j.id === b.id));
  const report = buildReport(results, config);
  const outPath = path.resolve(ROOT, opt.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, report);
  console.log('Wrote ' + outPath + ' (' + report.length + ' chars) in ' + Math.round((Date.now() - startedAt) / 1000) + 's');
}

if (!isMainThread && workerData) {
  const started = Date.now();
  const res = runJob(workerData);
  res.ms = Date.now() - started;
  parentPort.postMessage(res);
} else if (isMainThread) {
  main().catch(err => { console.error('BALANCE_TEST_ERROR', err); process.exit(1); });
}

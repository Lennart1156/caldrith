// Grand Strategy 1.9.0 living world: realistic demography, migration, urbanisation, autonomy and independence
// movements, prolonged-war costs and funded post-war reconstruction. Every change comes from real province and realm state.
import {
  clampNum, addHistory, addProvinceHistory, notify, countryProvinces, areAtWar, getRelation, hasTreaty, pairKey,
  provinceCarryingCapacity, provinceTradeHubLevel, provinceSpecialization, effectiveModifiers, hashStr, isHumanSeat,
} from './state.js';
import { GS_CULTURES } from './data_world.js';
import {
  GS_DEMOGRAPHY, GS_MIGRATION, GS_INDEPENDENCE, GS_AUTONOMY_STAGES, GS_RECONSTRUCTION, GS_INDEPENDENCE_ACTIONS,
} from './data_living.js';

function seeded(state, key) { return (hashStr(key + '|' + state.dayCount, 41) % 1000) / 1000; }
function cultureName(id) { return GS_CULTURES[id]?.name || id; }

// ---------------------------------------------------------------- autonomy stages
export function autonomyStageIndex(p) {
  const a = clampNum(p?.culturalAutonomy || 0, 0, 100);
  if (a >= 80) return 4;
  if (a >= 60) return 3;
  if (a >= 40) return 2;
  if (a >= 20) return 1;
  return 0;
}
export function autonomyStageOf(p) { return GS_AUTONOMY_STAGES[autonomyStageIndex(p)]; }

// ---------------------------------------------------------------- migration appeal
// People move from provinces with war, famine, unemployment and high taxes to provinces with work, peace and markets.
export function migrationAppeal(state, p) {
  if (!p) return 0;
  const owner = state.countries[p.owner];
  const hub = provinceTradeHubLevel(p);
  const atWar = owner ? state.wars.some(w => !w.ended && (w.attackers.includes(owner.id) || w.defenders.includes(owner.id))) : false;
  const tax = owner?.laws?.taxation || 'standard_tax';
  let score = (p.livingStandard ?? 45) * 0.9
    - (p.unemployment ?? 0.06) * 105
    + (p.urbanShare ?? 0.15) * 12
    + (p.economy || 0) * 7
    + hub * 3.2
    + (p.stability - 55) * 0.22
    - (p.devastation || 0) * 0.45
    + (p.buildings?.market || 0) * 2.5
    + (p.investment || 0) * 2
    + Math.max(0, (p.infrastructure || 1) - 1) * 2.2
    - (p.culturalTension || 0) * 0.12
    - (p.resistance || 0) * 0.15;
  if (p.climate === 'Mediterranean') score += 2; else if (p.climate === 'Subarctic') score -= 3;
  if (owner) {
    if (tax === 'low_tax') score += 4; else if (tax === 'high_tax') score -= 5;
    if (owner.foodShortage) score -= 22;
    if (owner.cycle?.phase === 'Boom') score += 3;
    else if (owner.cycle?.phase === 'Recession' || owner.cycle?.phase === 'Depression') score -= 6;
    score -= (owner.warExhaustion || 0) * 0.12;
    if ((owner.warExhaustion || 0) > 45) score -= 8;
    if (p.controller !== p.owner) score -= 14;
  } else score -= 10;
  if (atWar) score -= 7;
  return score;
}

function addMinority(p, culture, amount) {
  if (!culture || culture === p.culture) return;
  p.minorities = p.minorities || [];
  let m = p.minorities.find(x => x.culture === culture);
  if (!m) { m = { culture, share: 0 }; p.minorities.push(m); }
  m.share = clampNum((m.share || 0) + amount, 0, 0.6);
}

// ---------------------------------------------------------------- demography
// Monthly births and deaths react to taxation, war, famine, prosperity, urban life, unemployment and carrying capacity.
export function processDemographyMonth(state, p, totals = null) {
  const owner = state.countries[p.owner];
  const pop = Math.max(1, p.population);
  const urban = clampNum(p.urbanShare ?? 0.15, 0, 1);
  const ls = p.livingStandard ?? 45;
  const unemp = p.unemployment ?? 0.06;
  const war = owner ? state.wars.some(w => !w.ended && (w.attackers.includes(owner.id) || w.defenders.includes(owner.id))) : false;
  const tax = owner?.laws?.taxation || 'standard_tax';
  const famine = !!owner?.foodShortage;
  const occupied = p.controller !== p.owner;
  const exhaustion = owner?.warExhaustion || 0;
  const cap = provinceCarryingCapacity(state, p);
  const crowd = pop / Math.max(1000, cap);
  const crowdFactor = clampNum(1.15 - Math.pow(crowd, 1.8) * 0.85, -0.65, 1.1);
  let birth = GS_DEMOGRAPHY.baseBirth;
  birth *= 1 + (ls - 45) * 0.006;
  birth *= 1 - urban * GS_DEMOGRAPHY.urbanBirthDrag;
  if (ls > 55) birth *= 1 + GS_DEMOGRAPHY.prosperityBirthBonus * Math.min(1, (ls - 55) / 20);
  if (unemp > 0.08) birth *= clampNum(1 - (unemp - 0.08) * GS_DEMOGRAPHY.unemploymentBirthDrag, 0.6, 1);
  if (tax === 'high_tax') birth *= GS_DEMOGRAPHY.highTaxBirthMult;
  else if (tax === 'low_tax') birth *= GS_DEMOGRAPHY.lowTaxBirthMult;
  if (war) birth *= clampNum(GS_DEMOGRAPHY.warBirthMult - exhaustion * 0.002, 0.45, 1);
  if (famine) birth *= GS_DEMOGRAPHY.famineBirthMult;
  if (occupied) birth *= GS_DEMOGRAPHY.occupationBirthMult;
  birth *= clampNum(1 - (p.culturalTension || 0) * 0.0015, 0.75, 1);
  if (owner) {
    const mods = effectiveModifiers(state, owner.id);
    birth *= 1 + (mods.popGrowth || 0) / 8;
  }
  birth = Math.max(0.0001, birth);

  let death = GS_DEMOGRAPHY.baseDeath;
  death *= 1 + Math.max(0, 45 - ls) * 0.011;
  death *= 1 + urban * GS_DEMOGRAPHY.urbanDeathAdd;
  if (famine) death *= GS_DEMOGRAPHY.famineDeathMult;
  if (war) death *= GS_DEMOGRAPHY.warDeathMult * (1 + Math.min(0.5, exhaustion / 150));
  death += (p.devastation || 0) * GS_DEMOGRAPHY.devastationDeathAdd;
  if (occupied) death *= 1.1;
  death = Math.max(0.00005, death);

  const natural = clampNum((birth - death) * crowdFactor, -0.004, GS_DEMOGRAPHY.maxMonthlyGrowth);
  const births = Math.max(0, Math.round(pop * birth));
  const deaths = Math.max(0, Math.round(pop * death));
  const growth = Math.round(pop * natural);
  p.population = Math.max(GS_DEMOGRAPHY.minProvincePopulation, pop + growth);
  p.demography = {
    birthRate: Math.round(birth * 100000) / 100,
    deathRate: Math.round(death * 100000) / 100,
    births, deaths, natural: growth,
    growthRate: Math.round(natural * 10000) / 100,
    urbanShare: urban, crowd: Math.round(crowd * 100) / 100,
    war, famine, occupied,
  };
  if (totals) {
    totals.births += births; totals.deaths += deaths; totals.natural += growth;
    if (famine && deaths > births * 1.5) totals.famineDeaths = (totals.famineDeaths || 0) + (deaths - births);
  }
  return p.demography;
}

// ---------------------------------------------------------------- migration
export function movePeople(state, from, to, count, kind = 'internal', totals = null) {
  if (!from || !to || from === to || count <= 0) return 0;
  const amount = Math.min(
    Math.max(0, Math.floor(count)),
    Math.max(0, Math.floor(from.population - GS_DEMOGRAPHY.minProvincePopulation)),
    Math.floor(to.population * 0.02) + 40,
  );
  if (amount <= 0) return 0;
  from.population -= amount; to.population += amount;
  from.migrationOut = (from.migrationOut || 0) + amount;
  to.migrationIn = (to.migrationIn || 0) + amount;
  from.migrationNet = (from.migrationNet || 0) - amount;
  to.migrationNet = (to.migrationNet || 0) + amount;
  const share = amount / Math.max(1, to.population);
  const foreign = kind === 'foreign' || kind === 'refugee';
  if (foreign) {
    if (from.culture !== to.culture) {
      addMinority(to, from.culture, share);
      to.culturalTension = clampNum((to.culturalTension || 0) + share * 26 + (kind === 'refugee' ? 0.4 : 0.2), 0, 100);
      if (totals) totals.crossCultureMigrants = (totals.crossCultureMigrants || 0) + amount;
    }
    if (kind === 'refugee') {
      to.refugeeIn = (to.refugeeIn || 0) + amount;
      from.refugeesOut = (from.refugeesOut || 0) + amount;
      if (totals) totals.refugees += amount;
      // Refugee arrivals stretch housing, food and work.
      to.livingStandard = clampNum((to.livingStandard ?? 45) - Math.min(1.5, share * 40), 10, 95);
      to.unemployment = clampNum((to.unemployment ?? 0.06) + Math.min(0.02, share * 1.5), 0.01, 0.4);
    }
    if (totals) totals.migrants += amount;
  } else if (totals) totals.internalMigrants += amount;
  // A strong inflow into a town raises its urban share a little.
  if ((to.urbanShare || 0) > 0.16 || (to.buildings?.market || 0) > 0) to.urbanShare = clampNum((to.urbanShare || 0.15) + share * 0.35, 0.08, 0.55);
  const tag = `${from.id}>${to.id}`;
  const seed = seeded(state, 'mig|' + tag);
  const show = (kind === 'refugee' && amount > 80 && seed < 0.3) || ((kind === 'foreign' || kind === 'internal') && amount > 140 && seed < 0.1 && to.owner !== from.owner);
  if (show && to.migrationNoticeDay !== state.dayCount) {
    to.migrationNoticeDay = state.dayCount;
    addProvinceHistory(state, to, 'migration', `${amount} ${kind === 'refugee' ? 'refugees fled' : 'settlers came'} from ${from.name} to ${to.name}.`, { key: kind === 'refugee' ? 'province.refugeesArrived' : 'province.migrantsArrived', vars: { province: to.name, origin: from.name, count: amount } });
    if (isHumanSeat(state, to.owner)) notify(state, to.owner, 'info', `${amount} ${kind === 'refugee' ? 'refugees arrived' : 'settlers arrived'} in ${to.name} from ${from.name}.`, { key: kind === 'refugee' ? 'notify.refugeesArrived' : 'notify.migrantsArrived', vars: { count: amount, province: to.name, origin: from.name } });
  }
  return amount;
}

// Monthly population movement: internal migration toward better work, cross-border migration across peaceful
// borders and refugee flight from war, famine and devastation.
export function processMigrationMonth(state, totals) {
  const provinces = Object.values(state.provinces);
  for (const p of provinces) {
    p.migrationIn = 0; p.migrationOut = 0; p.refugeeIn = 0; p.refugeesOut = 0;
    p.migrationNet = Math.round((p.migrationNet || 0) * 0.85);
  }
  const cache = new Map();
  const appeal = (p) => { let v = cache.get(p.id); if (v === undefined) { v = migrationAppeal(state, p); cache.set(p.id, v); } return v; };
  for (const p of provinces) {
    if (p.controller !== p.owner) continue;
    const owner = state.countries[p.owner];
    if (!owner || owner.defeated) continue;
    const geo = state.world.provinces[p.index] || state.world.provinces.find(g => g.id === p.id);
    if (!geo || !(geo.neighbors || []).length) continue;
    const here = appeal(p);
    const war = state.wars.some(w => !w.ended && (w.attackers.includes(owner.id) || w.defenders.includes(owner.id)));
    const distress = (owner.foodShortage ? 1 : 0) + (war ? 0.8 : 0) + Math.min(1.4, (p.devastation || 0) / 40)
      + Math.max(0, (p.unemployment ?? 0.06) - 0.10) * 12 + Math.max(0, (p.culturalTension || 0) - 45) / 90;
    const unsafe = owner.foodShortage || war || (p.devastation || 0) > 12 || (p.culturalTension || 0) > 60 || (p.resistance || 0) > 50;
    let bestInternal = null, bestInternalScore = here + GS_MIGRATION.internalThreshold;
    let bestForeign = null, bestForeignScore = here + GS_MIGRATION.foreignThreshold;
    for (const ni of geo.neighbors) {
      const ng = state.world.provinces[ni];
      const q = ng ? state.provinces[ng.id] : null;
      if (!q || q === p || q.controller !== q.owner) continue;
      const qOwner = state.countries[q.owner];
      if (!qOwner || qOwner.defeated) continue;
      const sc = appeal(q);
      if (q.owner === p.owner) {
        if (q.population > p.population * 2.2) continue;
        if (sc > bestInternalScore && sc > here) { bestInternalScore = sc; bestInternal = q; }
      } else {
        if (areAtWar(state, p.owner, q.owner)) continue;
        const rel = getRelation(state, p.owner, q.owner);
        const open = rel >= -10 || ['trade_agreement', 'alliance', 'defensive_pact', 'federation', 'royal_marriage', 'military_access'].some(ty => hasTreaty(state, ty, p.owner, q.owner));
        if (!open) continue;
        if ((q.livingStandard ?? 45) < GS_MIGRATION.minForeignLivingStandard || (q.culturalTension || 0) > 65) continue;
        const sc2 = sc + (q.culture === p.culture ? GS_MIGRATION.sameCulturePull : 0) + rel * 0.03;
        if (sc2 > bestForeignScore) { bestForeignScore = sc2; bestForeign = q; }
      }
    }
    const baseRate = GS_MIGRATION.monthlyRate + Math.max(0, bestInternalScore - here) * GS_MIGRATION.appealRate + Math.min(0.004, distress * 0.0012);
    if (bestInternal) {
      const rate = clampNum(baseRate, GS_MIGRATION.minRate, GS_MIGRATION.maxRate);
      const count = Math.round(p.population * rate * (0.75 + seeded(state, 'int|' + p.id) * 0.5));
      if (count >= GS_MIGRATION.minMovers) movePeople(state, p, bestInternal, count, 'internal', totals);
    } else if (bestForeign) {
      const rate = clampNum(baseRate * GS_MIGRATION.foreignRate + (unsafe ? GS_MIGRATION.refugeeRate : 0), GS_MIGRATION.minRate, GS_MIGRATION.maxRate);
      const count = Math.round(p.population * rate * (0.75 + seeded(state, 'for|' + p.id) * 0.5));
      if (count >= GS_MIGRATION.minMovers) {
        const before = p.population;
        const moved = movePeople(state, p, bestForeign, count, unsafe ? 'refugee' : 'foreign', totals);
        if (moved >= 40) addHistory(state, { type: 'society', countryId: owner.id, text: `${moved} people left ${p.name} for ${bestForeign.name}.`, importance: 1, key: 'history.migrationFlow', vars: { count: moved, from: p.name, to: bestForeign.name } });
        void before;
      }
    }
    // Flight from the battlefield or famine to a safer province of the same realm.
    if (unsafe && p.population > 4000) {
      const neighbours = (geo.neighbors || []).map(ni => state.world.provinces[ni]).map(g => g ? state.provinces[g.id] : null).filter(Boolean);
      const home = neighbours.filter(q => q.owner === p.owner && q.controller === q.owner && q.id !== p.id && (q.devastation || 0) < 4)
        .sort((a, b) => appeal(b) - appeal(a))[0];
      if (home && home !== bestInternal) {
        const count = Math.round(p.population * GS_MIGRATION.refugeeFlight * clampNum(0.5 + distress * 0.4, 0.5, 1.5));
        if (count >= GS_MIGRATION.minMovers) movePeople(state, p, home, count, 'refugee', totals);
      } else if (!home) {
        // No safe home province nearby: a small stream crosses to a peaceful neighbour of a friendly realm.
        const shelter = neighbours.filter(q => q.owner !== p.owner && q.controller === q.owner && !areAtWar(state, p.owner, q.owner) && getRelation(state, p.owner, q.owner) >= -10)
          .sort((a, b) => appeal(b) - appeal(a))[0];
        if (shelter) {
          const count = Math.round(p.population * GS_MIGRATION.refugeeFlight * 0.6);
          if (count >= GS_MIGRATION.minMovers) movePeople(state, p, shelter, count, 'refugee', totals);
        }
      }
    }
  }
}

// ---------------------------------------------------------------- independence movements
export function independenceTarget(state, p) {
  const owner = state.countries[p.owner];
  if (!owner || owner.defeated) return 0;
  if (p.controller !== p.owner) return p.independence || 0;
  const differentCulture = p.culture !== owner.culture;
  const minority = (p.minorities || []).reduce((n, m) => n + (m.share || 0), 0);
  const aut = clampNum(p.culturalAutonomy || 0, 0, 100);
  const policy = owner.policies?.culture || 'cultural_autonomy';
  let t = 0;
  if (differentCulture) t += GS_INDEPENDENCE.otherCultureBase;
  t += minority * GS_INDEPENDENCE.minorityShare;
  t += Math.max(0, (p.culturalTension || 0) - 25) * GS_INDEPENDENCE.tensionFactor;
  t -= aut * GS_INDEPENDENCE.autonomyRelief;
  if (policy === 'integration') t += 8; else if (policy === 'cultural_autonomy') t -= 5;
  if (owner.laws?.regional_autonomy === 'unitary') t += 6;
  else if (owner.laws?.regional_autonomy === 'federal_compact') t -= 8;
  if (owner.laws?.religious_tolerance === 'strict_faith' && p.religion !== owner.religion) t += 5;
  t += Math.max(0, 50 - (p.livingStandard ?? 45)) * 0.25;
  t += Math.max(0, 50 - (owner.stability ?? 55)) * 0.3;
  t += Math.min(10, (p.devastation || 0) * 0.3);
  const geo = state.world.provinces.find(g => g.id === p.id) || state.world.provinces[p.index];
  for (const ni of geo?.neighbors || []) {
    const ng = state.world.provinces[ni];
    const q = ng ? state.provinces[ng.id] : null;
    if (!q || q.owner === p.owner) continue;
    const qo = state.countries[q.owner];
    if (qo && !qo.defeated && qo.culture === p.culture) { t += GS_INDEPENDENCE.kinStatePull; break; }
  }
  return clampNum(t, 0, 100);
}
export function processIndependenceMonth(state, p) {
  const owner = state.countries[p.owner];
  if (!owner || owner.defeated || p.controller !== p.owner) return p.independence || 0;
  const cur = p.independence || 0;
  const target = independenceTarget(state, p);
  p.independence = Math.round(clampNum(cur + (target - cur) * GS_INDEPENDENCE.drift, 0, 100) * 10) / 10;
  if (cur < 50 && p.independence >= 50 && state.dayCount - (p.lastMovementDay ?? -999) > 365) {
    p.lastMovementDay = state.dayCount;
    addProvinceHistory(state, p, 'autonomy', `An independence movement grew strong in ${p.name}.`, { key: 'province.independenceMovement', vars: { province: p.name } });
    addHistory(state, { type: 'politics', countryId: owner.id, text: `An independence movement grew strong in ${p.name}.`, importance: 2, key: 'history.independenceMovement', vars: { country: owner.name, province: p.name } });
    if (isHumanSeat(state, owner.id)) notify(state, owner.id, 'warn', `An independence movement is growing in ${p.name}.`, { key: 'notify.independenceMovement', vars: { province: p.name } });
  }
  return p.independence;
}
export function independencePressure(state, c) {
  const provs = countryProvinces(state, c.id).filter(p => p.controller === c.id);
  if (!provs.length) return 0;
  return provs.reduce((n, p) => n + (p.independence || 0), 0) / provs.length;
}
export function highIndependenceProvinces(state, c, threshold = 50) {
  return countryProvinces(state, c.id).filter(p => p.controller === c.id && (p.independence || 0) >= threshold)
    .sort((a, b) => (b.independence || 0) - (a.independence || 0));
}

// Grant home rule: a real concession that lowers the independence movement and tension, at the price of gold and influence.
export function grantHomeRule(state, c, provinceId) {
  const p = state.provinces[provinceId];
  if (!c) return { ok: false, reason: 'Unknown realm.' };
  if (!p) return { ok: false, reason: 'Province not found.' };
  if (p.owner !== c.id || p.controller !== c.id) return { ok: false, reason: 'You can only grant home rule in your own, unoccupied provinces.' };
  if ((p.independence || 0) < 15 && (p.culturalAutonomy || 0) >= 80) return { ok: false, reason: 'This province already has home rule.' };
  const cost = GS_INDEPENDENCE_ACTIONS.homeRule;
  if (c.treasury < cost.gold) return { ok: false, reason: 'Not enough gold.' };
  if ((c.influence || 0) < cost.influence) return { ok: false, reason: 'Not enough influence.' };
  c.treasury -= cost.gold; c.influence -= cost.influence;
  p.culturalAutonomy = clampNum(Math.max(p.culturalAutonomy || 0, 80) + 4, 0, 100);
  p.independence = clampNum((p.independence || 0) - 25, 0, 100);
  p.culturalTension = clampNum((p.culturalTension || 0) - 18, 0, 100);
  p.stability = clampNum((p.stability || 55) + 3, 0, 100);
  c.stability = clampNum((c.stability || 55) + 0.5, 0, 100);
  addProvinceHistory(state, p, 'autonomy', `${p.name} was granted home rule.`, { key: 'province.homeRuleGranted', vars: { province: p.name } });
  addHistory(state, { type: 'politics', countryId: c.id, text: `${c.name} granted home rule to ${p.name}.`, importance: 2, key: 'history.homeRuleGranted', vars: { country: c.name, province: p.name } });
  notify(state, c.id, 'info', `${p.name} received home rule.`, { key: 'notify.homeRuleGranted', vars: { province: p.name } });
  return { ok: true, autonomy: p.culturalAutonomy, independence: p.independence, cost };
}

// Suppress a movement with the garrison and courts: quick relief, but tension and resentment rise.
export function suppressMovement(state, c, provinceId) {
  const p = state.provinces[provinceId];
  if (!c) return { ok: false, reason: 'Unknown realm.' };
  if (!p) return { ok: false, reason: 'Province not found.' };
  if (p.owner !== c.id || p.controller !== c.id) return { ok: false, reason: 'You can only act in your own, unoccupied provinces.' };
  if ((p.independence || 0) < 10) return { ok: false, reason: 'There is no significant independence movement here.' };
  const cost = GS_INDEPENDENCE_ACTIONS.suppress;
  if (c.treasury < cost.gold) return { ok: false, reason: 'Not enough gold.' };
  if ((c.influence || 0) < cost.influence) return { ok: false, reason: 'Not enough influence.' };
  c.treasury -= cost.gold; c.influence -= cost.influence;
  p.independence = clampNum((p.independence || 0) - 22, 0, 100);
  p.culturalTension = clampNum((p.culturalTension || 0) + 10, 0, 100);
  p.stability = clampNum((p.stability || 55) - 2, 0, 100);
  c.unrest = clampNum((c.unrest || 0) + 1.5, 0, 100);
  if (c.estates?.peasantry) c.estates.peasantry.loyalty = clampNum(c.estates.peasantry.loyalty - 2, 0, 100);
  addProvinceHistory(state, p, 'autonomy', `The independence movement in ${p.name} was suppressed by the crown.`, { key: 'province.movementSuppressed', vars: { province: p.name } });
  addHistory(state, { type: 'politics', countryId: c.id, text: `${c.name} suppressed the independence movement in ${p.name}.`, importance: 2, key: 'history.movementSuppressed', vars: { country: c.name, province: p.name } });
  notify(state, c.id, 'info', `The independence movement in ${p.name} was suppressed.`, { key: 'notify.movementSuppressed', vars: { province: p.name } });
  return { ok: true, autonomy: p.culturalAutonomy || 0, independence: p.independence, cost };
}

// ---------------------------------------------------------------- prolonged war and post-war reconstruction
export function processWarReconstructionMonth(state, totals) {
  for (const c of Object.values(state.countries)) {
    if (c.defeated) continue;
    const wars = state.wars.filter(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
    const atWar = wars.length > 0;
    if (!c.reconstruction) c.reconstruction = { active: false, spend: 0, need: 0, provinces: 0 };
    const owned = countryProvinces(state, c.id).filter(p => p.controller === c.id);
    const hurt = owned.filter(p => (p.devastation || 0) > 0.5);
    const need = hurt.reduce((n, p) => n + (p.devastation || 0), 0);
    const spend = Math.max(0, Number(c.reconstructionSpend) || 0);
    if (!atWar && hurt.length && spend > 0) {
      const per = spend / hurt.length;
      for (const p of hurt) {
        const extra = clampNum(per / GS_RECONSTRUCTION.goldPerDevastation, 0.05, 3.5);
        p.devastation = Math.max(0, (p.devastation || 0) - extra);
        p.rebuildProgress = clampNum((p.rebuildProgress ?? Math.max(0, 100 - (p.devastation || 0) * 4)) + extra * GS_RECONSTRUCTION.progressPerPoint, 0, 100);
        p.livingStandard = clampNum((p.livingStandard ?? 45) + extra * 0.15, 10, 95);
        if ((p.devastation || 0) <= 0.5) {
          p.devastation = 0; p.rebuildProgress = 100;
          if (!p.rebuiltNotice) {
            p.rebuiltNotice = state.dayCount;
            addProvinceHistory(state, p, 'development', `${p.name} was rebuilt after the war.`, { key: 'province.rebuilt', vars: { province: p.name } });
            if (isHumanSeat(state, c.id)) notify(state, c.id, 'good', `${p.name} has been rebuilt after the war.`, { key: 'notify.rebuilt', vars: { province: p.name } });
          }
        } else { p.rebuiltNotice = null; }
      }
      c.reconstruction = { active: true, spend: Math.round(spend * 10) / 10, need: Math.round(need * 10) / 10, provinces: hurt.length };
    } else {
      // Slow natural healing without a funded programme; funded reconstruction is faster.
      for (const p of hurt) {
        p.devastation = Math.max(0, (p.devastation || 0) - 0.2);
        p.rebuildProgress = clampNum((p.rebuildProgress ?? Math.max(0, 100 - (p.devastation || 0) * 4)) + (atWar ? 0 : 0.4), 0, 100);
        if ((p.devastation || 0) <= 0.5) { p.devastation = 0; p.rebuildProgress = 100; }
      }
      c.reconstruction = { active: !atWar && hurt.length > 0, spend: Math.round(spend * 10) / 10, need: Math.round(need * 10) / 10, provinces: hurt.length };
    }
    // Prolonged war toll: a war beyond a year wears down the home front even before battles.
    if (atWar) {
      const warDays = Math.max(...wars.map(w => state.dayCount - (w.startDay || state.dayCount)));
      if (warDays > GS_DEMOGRAPHY.prolongedWarDays) {
        const toll = (warDays - GS_DEMOGRAPHY.prolongedWarDays) / 365;
        c.warExhaustion = clampNum((c.warExhaustion || 0) + Math.min(0.35, GS_DEMOGRAPHY.warTollExhaustion * (1 + toll * 0.15)), 0, 100);
        c.warToll = { active: true, years: Math.round((warDays / 365) * 10) / 10 };
        if (c.estates && state.dayCount % 60 === 0) {
          for (const k of ['peasantry', 'burghers', 'merchants']) {
            if (c.estates[k]) c.estates[k].loyalty = clampNum(c.estates[k].loyalty - GS_DEMOGRAPHY.warTollEstateLoyalty, 0, 100);
          }
        }
      } else c.warToll = { active: false, years: Math.round((warDays / 365) * 10) / 10 };
    } else if (c.warToll?.active) {
      c.warToll = { active: false, years: c.warToll.years || 0, recoveredDay: state.dayCount };
      addHistory(state, { type: 'military', countryId: c.id, text: `Peace returned to ${c.name}; veterans went home and rebuilding began.`, importance: 2, key: 'history.postWarPeace', vars: { country: c.name } });
      if (isHumanSeat(state, c.id)) notify(state, c.id, 'good', `Peace has returned. Veterans are returning home and reconstruction begins.`, { key: 'notify.postWarPeace' });
    }
    if (totals && c.warToll?.active) totals.realmsAtWar = (totals.realmsAtWar || 0) + 1;
  }
}

// 2.3.0: pop-weighted social conditions of a realm, stored monthly on the country for the interface, politics and AI.
// 2.3.0: single rule for when a realm's society counts as strained (living < 36 or unemployment > 13%).
export function societyStrained(soc) {
  return !!soc && ((soc.unemployment ?? 0) > 0.13 || (soc.livingStandard ?? 50) < 36);
}

export function realmSocietySummary(state, c) {
  const controlled = countryProvinces(state, c.id).filter(p => p.controller === c.id);
  const list = controlled.length ? controlled : countryProvinces(state, c.id);
  const pop = Math.max(1, list.reduce((n, p) => n + (p.population || 0), 0));
  const weighted = (key, def) => list.reduce((n, p) => n + (p.population || 0) * (p[key] ?? def), 0) / pop;
  const livingStandard = weighted('livingStandard', 45);
  const unemployment = weighted('unemployment', 0.06);
  const literacy = weighted('literacy', 0.12);
  const urbanisation = weighted('urbanShare', 0.15);
  return {
    population: Math.round(pop),
    livingStandard: Math.round(livingStandard * 10) / 10,
    unemployment: Math.round(unemployment * 1000) / 1000,
    literacy: Math.round(literacy * 1000) / 1000,
    urbanisation: Math.round(urbanisation * 1000) / 1000,
    births: list.reduce((n, p) => n + (p.demography?.births || 0), 0),
    deaths: list.reduce((n, p) => n + (p.demography?.deaths || 0), 0),
    natural: list.reduce((n, p) => n + (p.demography?.natural || 0), 0),
    migrationNet: list.reduce((n, p) => n + (p.migrationNet || 0), 0),
    refugees: list.reduce((n, p) => n + (p.refugeeIn || 0), 0),
    strained: societyStrained({ unemployment, livingStandard }),
  };
}

// Monthly living-world pass, called after society and before crisis so crisis pressure sees fresh grievance.
export function processLivingWorldMonth(state) {
  const totals = { births: 0, deaths: 0, natural: 0, internalMigrants: 0, migrants: 0, refugees: 0, crossCultureMigrants: 0, famineDeaths: 0, realmsAtWar: 0 };
  const provinces = Object.values(state.provinces);
  for (const p of provinces) processDemographyMonth(state, p, totals);
  processMigrationMonth(state, totals);
  for (const p of provinces) {
    p.specialization = provinceSpecialization(p);
    processIndependenceMonth(state, p);
  }
  processWarReconstructionMonth(state, totals);
  const totalPop = provinces.reduce((n, p) => n + p.population, 0);
  const urbanPop = provinces.reduce((n, p) => n + p.population * (p.urbanShare || 0.15), 0);
  let indSum = 0, indN = 0;
  for (const c of Object.values(state.countries)) {
    if (c.defeated) continue;
    if (countryProvinces(state, c.id).length) { indSum += independencePressure(state, c); indN++; }
  }
  totals.independenceAvg = indN ? Math.round((indSum / indN) * 10) / 10 : 0;
  totals.population = Math.round(totalPop);
  totals.urbanPopulation = Math.round(urbanPop);
  totals.urbanisation = totalPop > 0 ? Math.round((urbanPop / totalPop) * 1000) / 10 : 0;
  totals.year = state.date.year; totals.month = state.date.month; totals.day = state.dayCount;
  if (!state.demographics) state.demographics = { history: [], last: null, yearAcc: null };
  state.demographics.history = state.demographics.history || [];
  state.demographics.last = totals;
  let acc = state.demographics.yearAcc;
  // Close the old demographic year before January's own totals are added, so each yearly record holds all twelve months.
  if (state.date.month === 1 && state.date.day === 1) {
    const prevYear = state.date.year - 1;
    const prev = acc && acc.year === prevYear ? acc : (acc || {});
    const record = { year: prevYear, population: totals.population, urbanisation: totals.urbanisation, independence: totals.independenceAvg, births: prev.births || 0, deaths: prev.deaths || 0, natural: prev.natural || 0, internalMigrants: prev.internalMigrants || 0, migrants: prev.migrants || 0, refugees: prev.refugees || 0, famineDeaths: prev.famineDeaths || 0 };
    if (!state.demographics.history.some(h => h.year === prevYear)) state.demographics.history.push(record);
    state.demographics.history.sort((a, b) => a.year - b.year);
    if (state.demographics.history.length > 240) state.demographics.history.shift();
    acc = state.demographics.yearAcc = null;
  }
  if (!acc || acc.year !== state.date.year) acc = state.demographics.yearAcc = { year: state.date.year, births: 0, deaths: 0, natural: 0, internalMigrants: 0, migrants: 0, refugees: 0, crossCultureMigrants: 0, famineDeaths: 0 };
  for (const k of ['births', 'deaths', 'natural', 'internalMigrants', 'migrants', 'refugees', 'crossCultureMigrants', 'famineDeaths']) acc[k] += totals[k] || 0;
  for (const c of Object.values(state.countries || {})) {
    if (c.defeated) continue;
    c.societySummary = realmSocietySummary(state, c);
  }
  return totals;
}

// Summary helpers for UI and AI.
export function realmDemographySummary(state, c) {
  const provs = countryProvinces(state, c.id);
  const pop = provs.reduce((n, p) => n + p.population, 0);
  const urban = provs.reduce((n, p) => n + p.population * (p.urbanShare || 0.15), 0);
  const births = provs.reduce((n, p) => n + (p.demography?.births || 0), 0);
  const deaths = provs.reduce((n, p) => n + (p.demography?.deaths || 0), 0);
  const migration = provs.reduce((n, p) => n + (p.migrationNet || 0), 0);
  const refugees = provs.reduce((n, p) => n + (p.refugeeIn || 0), 0);
  const independence = independencePressure(state, c);
  const minorityShare = pop > 0 ? provs.reduce((n, p) => n + p.population * ((p.minorities || []).reduce((m, x) => m + (x.share || 0), 0)), 0) / pop : 0;
  return {
    population: pop, urbanPopulation: urban, urbanisation: pop > 0 ? urban / pop : 0,
    births, deaths, natural: births - deaths, migrationNet: migration, refugees, independence, minorityShare,
  };
}

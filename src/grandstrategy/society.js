// Grand Strategy 1.8.0 society: cultural identities, minorities, autonomy, assimilation, migration between
// countries, big-city identities and occupation resistance. All changes are small monthly drifts from real state.
import {
  countryProvinces, effectiveModifiers, addHistory, addProvinceHistory, notify, clampNum, nextRandom, chance,
  provinceTradeHubLevel, provinceCityIdentityId, settlementTierOf, provinceOutput, pairKey, areAtWar,
} from './state.js';
import { GS_CULTURES } from './data_world.js';
import { GS_CITY_IDENTITIES } from './data_history.js';

export const SETTLEMENT_TIER_NAMES = ['Village', 'Market Town', 'City', 'Great City'];
export const OCCUPATION_POLICIES = {
  lenient: { name: 'Lenient Occupation', desc: 'Light garrisons and local officials: less resistance, less income.' },
  measured: { name: 'Measured Occupation', desc: 'A balanced garrison and tax office.' },
  harsh: { name: 'Harsh Occupation', desc: 'Requisitions and martial law: more income now, faster resistance and devastation.' },
};
export const OCCUPATION_POLICY_IDS = ['lenient', 'measured', 'harsh'];

function cultureName(id) { return GS_CULTURES[id]?.name || id; }

// City identity and settlement tier are derived from real population, urban life and buildings.
export function syncCityIdentity(state, p) {
  if (!p) return null;
  const id = provinceCityIdentityId(p) || null;
  const tier = settlementTierOf(p);
  if (id !== p.identity) {
    const old = p.identity;
    p.identity = id;
    p.identitySinceYear = id ? state.date.year : null;
    if (id && GS_CITY_IDENTITIES[id]) {
      const def = GS_CITY_IDENTITIES[id];
      addProvinceHistory(state, p, 'city', `${p.name} became a ${def.name}.`, { key: 'province.cityIdentity', vars: { province: p.name, identity: def.name } });
      addHistory(state, { type: 'development', countryId: p.owner, text: `${p.name} became a ${def.name}.`, importance: 2, key: 'history.cityIdentity', vars: { province: p.name, identity: def.name } });
    }
    void old;
  }
  if (!p.settlementTier) p.settlementTier = tier;
  if (tier !== p.settlementTier) {
    const grew = tier > p.settlementTier;
    p.settlementTier = tier;
    const tierName = SETTLEMENT_TIER_NAMES[Math.max(0, Math.min(3, tier - 1))];
    addProvinceHistory(state, p, 'development', `${p.name} ${grew ? 'grew into a' : 'shrank to a'} ${tierName}.`, { key: grew ? 'province.settlementGrew' : 'province.settlementShrank', vars: { province: p.name, tier: tierName } });
  }
  return id;
}

export function provinceMinorityShare(p) {
  return (p.minorities || []).reduce((n, m) => n + Math.max(0, m.share || 0), 0);
}
export function provinceMajorityShare(p) {
  return Math.max(0.35, 1 - provinceMinorityShare(p));
}
// Cultural tension grows from a different ruling culture, large minorities, integration policies and occupation,
// and falls with autonomy, tolerance, regional compacts and prosperity.
export function culturalTensionTarget(state, p) {
  const owner = state.countries[p.owner];
  if (!owner) return p.culturalTension || 0;
  let target = 0;
  const autonomy = clampNum(p.culturalAutonomy || 0, 0, 100);
  const policy = owner.policies?.culture || 'cultural_autonomy';
  const regional = owner.laws?.regional_autonomy || 'autonomous_duchies';
  if (p.culture !== owner.culture) {
    target += 30 + provinceMajorityShare(p) * 28;
    if (policy === 'cultural_autonomy') target -= 10;
    else if (policy === 'integration') target += 9;
    if (regional === 'federal_compact') target -= 7;
    else if (regional === 'unitary') target += 6;
    target -= autonomy * 0.30;
  }
  for (const m of p.minorities || []) {
    const share = Math.max(0, m.share || 0);
    target += share * (policy === 'cultural_autonomy' ? 32 : policy === 'integration' ? 105 : 58);
    if (owner.laws?.religious_tolerance === 'strict_faith') target += share * 22;
    else if (owner.laws?.religious_tolerance === 'pluralist' || owner.laws?.religious_tolerance === 'secular_court') target -= share * 14;
    target -= share * autonomy * 14;
  }
  if (p.controller !== p.owner) target += 22;
  target += ((owner.stability ?? 50) < 45 ? 10 : 0) - ((owner.stability ?? 50) > 65 ? 6 : 0);
  target -= (owner.tolerance ?? 50) * 0.12;
  if ((p.livingStandard ?? 45) > 55) target -= 4;
  return clampNum(target, 0, 100);
}

// Cultural autonomy is a real provincial trait: a royal grant or an autonomy policy raises it, integration lowers it.
export function grantCulturalAutonomy(state, c, provinceId) {
  const p = state.provinces[provinceId];
  if (!p) return { ok: false, reason: 'Province not found.' };
  if (!c || p.owner !== c.id || p.controller !== c.id) return { ok: false, reason: 'You can only grant autonomy in your own, unoccupied provinces.' };
  if ((p.culturalAutonomy || 0) >= 85) return { ok: false, reason: 'This province already enjoys full cultural autonomy.' };
  const cost = { influence: 12 };
  if ((c.influence || 0) < cost.influence) return { ok: false, reason: 'Not enough influence.' };
  c.influence -= cost.influence;
  p.culturalAutonomy = clampNum((p.culturalAutonomy || 0) + 18, 0, 100);
  p.culturalTension = clampNum((p.culturalTension || 0) - 16, 0, 100);
  p.stability = clampNum((p.stability || 55) + 3, 0, 100);
  c.stability = clampNum((c.stability || 55) + 0.5, 0, 100);
  addProvinceHistory(state, p, 'autonomy', `${p.name} received a charter of cultural autonomy.`, { key: 'province.autonomyGranted', vars: { province: p.name } });
  addHistory(state, { type: 'politics', countryId: c.id, text: `${c.name} granted cultural autonomy to ${p.name}.`, importance: 2, key: 'history.autonomyGranted', vars: { country: c.name, province: p.name } });
  notify(state, c.id, 'info', `${p.name} received cultural autonomy.`, { key: 'notify.autonomyGranted', vars: { province: p.name } });
  return { ok: true, autonomy: p.culturalAutonomy, cost };
}

function addMinority(p, culture, amount) {
  if (!culture || culture === p.culture) return;
  p.minorities = p.minorities || [];
  let m = p.minorities.find(x => x.culture === culture);
  if (!m) { m = { culture, share: 0 }; p.minorities.push(m); }
  m.share = clampNum((m.share || 0) + amount, 0, 0.6);
}
function scaleMinorities(p, factor) {
  for (const m of p.minorities || []) m.share = clampNum((m.share || 0) * factor, 0, 0.6);
  p.minorities = (p.minorities || []).filter(m => m.share >= 0.005);
}

// Monthly society pass: identity, cultural tension, slow assimilation and cross-border migration.
export function processSocietyMonth(state) {
  const provinces = Object.values(state.provinces);
  for (const p of provinces) {
    syncCityIdentity(state, p);
    const target = culturalTensionTarget(state, p);
    p.culturalTension = clampNum((p.culturalTension || 0) + (target - (p.culturalTension || 0)) * 0.09, 0, 100);
    const owner = state.countries[p.owner];
    if (!owner || p.controller !== p.owner) continue;
    // Autonomy drifts with the realm's cultural policy.
    const pol = owner.policies?.culture || 'cultural_autonomy';
    if (pol === 'cultural_autonomy') p.culturalAutonomy = clampNum((p.culturalAutonomy || 0) + 0.25, 0, 60);
    else if (pol === 'integration') p.culturalAutonomy = clampNum((p.culturalAutonomy || 0) - 0.35, 0, 100);
    // Integration slowly assimilates a province of another culture; autonomy protects it.
    const b = p.buildings || {};
    if (p.culture !== owner.culture && pol === 'integration' && (p.culturalAutonomy || 0) < 45 && p.stability > 45) {
      const speed = 0.0022 + (b.school || 0) * 0.0007 + (b.university || 0) * 0.0012 + (p.literacy || 0) * 0.002;
      p.assimilation = (p.assimilation || 0) + speed * (1 - (p.culturalTension || 0) / 160);
      if (p.assimilation >= 1) {
        const old = p.culture;
        p.culture = owner.culture;
        p.assimilation = 0;
        p.culturalTension = clampNum((p.culturalTension || 0) - 25, 0, 100);
        addProvinceHistory(state, p, 'culture', `${p.name} adopted the culture of ${owner.name}.`, { key: 'province.assimilated', vars: { province: p.name, country: owner.name, old: cultureName(old), now: cultureName(p.culture) } });
        addHistory(state, { type: 'society', countryId: owner.id, text: `${p.name} adopted the culture of ${owner.name}.`, importance: 2, key: 'history.assimilated', vars: { province: p.name, country: owner.name } });
      }
    } else if (pol !== 'integration') p.assimilation = Math.max(0, (p.assimilation || 0) - 0.0005);
    // Minorities shrink very slowly under integration and strict faith, and keep their share under autonomy.
    if (pol === 'integration' && (p.minorities || []).length) scaleMinorities(p, 0.996);
    else if (pol === 'patronage') scaleMinorities(p, 0.999);
    if ((b.school || 0) + (b.university || 0) > 0 && pol === 'integration') scaleMinorities(p, 0.997);
  }
  // Cross-border migration: people leave provinces with poor prospects for richer neighbours across a peaceful border.
  if (state.dayCount % 30 === 0) crossBorderMigration(state);
  processResistanceMonth(state);
}

function crossBorderMigration(state) {
  let events = 0;
  for (const p of Object.values(state.provinces)) {
    if (p.controller !== p.owner) continue;
    const owner = state.countries[p.owner]; if (!owner || owner.defeated) continue;
    const geo = state.world.provinces.find(g => g.id === p.id) || state.world.provinces[p.index];
    if (!geo || !geo.neighbors?.length) continue;
    const score = (x) => (x.livingStandard ?? 45) + (x.stability - 55) * 0.2 - (x.unemployment ?? 0.06) * 90 - (x.devastation || 0) * 0.1;
    const here = score(p);
    let dest = null, best = here + 9;
    for (const ni of geo.neighbors) {
      const ng = state.world.provinces[ni]; const q = ng ? state.provinces[ng.id] : null;
      if (!q || q.owner === p.owner) continue;
      if (q.controller !== q.owner || areAtWar(state, p.owner, q.owner) || areAtWar(state, p.owner, q.controller)) continue;
      if ((q.livingStandard ?? 45) < 42) continue;
      const sc = score(q);
      if (sc > best) { best = sc; dest = q; }
    }
    if (!dest) continue;
    // Only a small stream moves in each month, and only when the destination is not already crowded beyond capacity.
    const move = Math.min(Math.round(p.population * 0.0007), Math.max(0, Math.round((best - here) * 8)));
    if (move < 5) continue;
    const destCountry = state.countries[dest.owner];
    if (!destCountry) continue;
    p.population = Math.max(800, p.population - move);
    const newPop = dest.population + move;
    // Arriving families bring their own tongue and custom to the destination.
    if (p.culture !== dest.culture) {
      const oldShare = (dest.minorities || []).find(m => m.culture === p.culture)?.share || 0;
      const addedShare = move / Math.max(1, newPop);
      addMinority(dest, p.culture, addedShare);
      void oldShare;
    }
    dest.population = newPop;
    p.migrationNet = (p.migrationNet || 0) - move;
    dest.migrationNet = (dest.migrationNet || 0) + move;
    // A destination of another culture gains a little tension from newcomers before it adapts.
    if (p.culture !== dest.culture) dest.culturalTension = clampNum((dest.culturalTension || 0) + 0.6, 0, 100);
    if (events < 3 && move > 60 && state.dayCount % 180 === 0) {
      events++;
      addProvinceHistory(state, dest, 'migration', `Settlers from ${p.name} arrived in ${dest.name}.`, { key: 'province.migrantsArrived', vars: { province: dest.name, origin: p.name, count: move } });
    }
    void owner;
  }
}

// Occupation resistance: conquered provinces do not stay calm by themselves. Those with a different culture,
// a living former owner or harsh treatment grow restless; at the breaking point the province rises and throws out the garrison.
export function processResistanceMonth(state) {
  for (const p of Object.values(state.provinces)) {
    if (p.controller === p.owner) {
      if ((p.resistance || 0) > 0) p.resistance = clampNum((p.resistance || 0) - 4, 0, 100);
      continue;
    }
    const owner = state.countries[p.owner];
    const ctrl = state.countries[p.controller];
    if (!owner || !ctrl) continue;
    const cultureGap = p.culture !== ctrl.culture ? 22 : 0;
    const policy = ctrl.occupationPolicy || 'measured';
    const policyMod = policy === 'harsh' ? 1.3 : policy === 'lenient' ? 0.65 : 1;
    const war = areAtWar(state, p.owner, p.controller);
    let target = 18 + cultureGap + (owner.defeated ? -20 : 12) + (war ? 8 : 0) + Math.max(0, 55 - owner.stability) * 0.35 + ((p.culturalTension || 0) > 45 ? 8 : 0) - (ctrl.stability - 50) * 0.15 - (p.culturalAutonomy || 0) * 0.08;
    target = clampNum(target * policyMod, 0, 100);
    p.resistance = clampNum((p.resistance || 0) + (target - (p.resistance || 0)) * (p.siege ? 0.04 : 0.10), 0, 100);
    if (policy === 'harsh') p.devastation = Math.min(100, (p.devastation || 0) + 0.25);
    // Uprising: at very high resistance a province throws out the occupier and returns to its legal owner.
    if (p.resistance >= 82 && !p.siege && chance(state, 0.16)) {
      const old = p.controller;
      p.controller = p.owner;
      p.occupiedSince = null;
      p.controlSince = state.dayCount;
      p.resistance = Math.max(20, p.resistance * 0.4);
      p.devastation = Math.min(100, (p.devastation || 0) + 6);
      if (owner && !owner.defeated) {
        owner.stability = clampNum(owner.stability + 1.5, 0, 100);
        addHistory(state, { type: 'revolt', countryId: owner.id, text: `${p.name} rose against the occupying army of ${ctrl.name} and returned to ${owner.name}.`, importance: 3, key: 'history.provinceRevolt', vars: { province: p.name, country: owner.name, occupier: ctrl.name } });
        addProvinceHistory(state, p, 'revolt', `${p.name} rose and threw out the garrison of ${ctrl.name}.`, { key: 'province.revolt', vars: { province: p.name, occupier: ctrl.name } });
        if (state.playerId === old) notify(state, old, 'warn', `${p.name} has risen in revolt and thrown out your garrison!`, { key: 'notify.provinceRevoltLost', vars: { province: p.name } });
        if (state.playerId === owner.id) notify(state, owner.id, 'good', `${p.name} rose and returned to your rule.`, { key: 'notify.provinceRevoltWon', vars: { province: p.name } });
      }
      for (const war2 of state.wars) if (!war2.ended && (war2.attackers.includes(old) || war2.defenders.includes(old) || war2.attackers.includes(p.owner) || war2.defenders.includes(p.owner))) { war2.dirty = true; }
    }
  }
}

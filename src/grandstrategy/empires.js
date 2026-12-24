// Grand Strategy 2.0.0 — The Age of Empires simulation: regional identity, civilisation stages,
// professions, culture and religion, dynasties, councils, reforms, movements, industry, trade policy
// and international organisations. All changes are deterministic and derive from real state.
import {
  GS_CIV_STAGES, GS_CIV_STAGE_BY_ID, GS_PROFESSIONS, GS_PROFESSION_IDS, GS_REGIONS, GS_LANGUAGES,
  GS_TRADITIONS, GS_REFORMS, GS_REFORM_BY_ID, GS_FACTIONS, GS_FACTION_IDS, GS_COUNCILS, GS_INDUSTRY,
  GS_ORGANIZATION_TYPES, GS_POLITICAL_MOVEMENTS, GS_AMBITIONS, GS_TARIFFS,
} from './data_empires.js';
import { GS_TERRAINS, GS_RESOURCE_BY_ID, GS_BUILDINGS, GS_BUILDING_BY_ID } from './data_world.js';
import { GS_TECH_BY_ID, GS_ESTATES } from './data_politics.js';
import { GS_PROVINCE_BY_ID, GS_COUNTRY_BY_ID, GS_COUNTRIES } from './data_countries.js';
import {
  clampNum, getCountry, countryProvinces, addHistory, notify, addProvinceHistory, hashStr, nextRandom, priceLevel,
  effectiveModifiers, pairKey, getRelation, areAtWar, hasTreaty, getTreaty, formatDate, isHumanSeat,
} from './state.js';

const CULTURE_LANGUAGE = { Iberian: 'Iberian', Frankish: 'Frankish', Britannic: 'Britannic', Germanic: 'Germanic', Italian: 'Italian', Greek: 'Greek', Norse: 'Norse', Slavic: 'Slavic' };
const REGION_BY_COUNTRY = {
  iberia: ['iberian_meseta', 'atlantic_shore', 'pyrenean_march', 'mediterranean_coast'],
  francia: ['gallic_heartland', 'channel_coast', 'alpine_marches'],
  britannia: ['british_lowlands', 'highland_coast'],
  germania: ['rhenish_lands', 'imperial_east'],
  italia: ['alpine_italia', 'italian_peninsula'],
  byzantium: ['balkan_aegean', 'anatolian_plateau'],
  scandinavia: ['northern_fjords', 'baltic_shore'],
  rus: ['eastern_forests', 'pontic_steppe'],
};

export function regionIdFor(def = {}) {
  const lon = Number(def.lon) || 0, lat = Number(def.lat) || 50;
  switch (def.country) {
    case 'iberia':
      if (lon > 0.6 || (lat < 38.6 && lon > -2.5)) return 'mediterranean_coast';
      if (lat >= 43 || lon < -6.6) return 'atlantic_shore';
      if (lat >= 41.6) return 'pyrenean_march';
      return 'iberian_meseta';
    case 'francia':
      if (lat >= 48.8 || lon < -2.5) return 'channel_coast';
      if (lat < 46 || lon > 6.2) return 'alpine_marches';
      return 'gallic_heartland';
    case 'britannia': return (lat >= 54.5 || lon < -7.5) ? 'highland_coast' : 'british_lowlands';
    case 'germania': return lon < 10 ? 'rhenish_lands' : 'imperial_east';
    case 'italia': return (lat >= 45.3 || (lon < 9.2 && lat > 43.5)) ? 'alpine_italia' : 'italian_peninsula';
    case 'byzantium': return (lon > 26.5 || lat < 39.2) ? 'anatolian_plateau' : 'balkan_aegean';
    case 'scandinavia': return (lat > 62 || lon < 7.5) ? 'northern_fjords' : 'baltic_shore';
    case 'rus': return lat < 53 ? 'pontic_steppe' : 'eastern_forests';
    default: return 'eastern_forests';
  }
}

function languageFor(def = {}, countryCulture = 'Frankish') {
  const id = def.id || '';
  if (id === 'iberia_pamplona' || id === 'iberia_huesca') return 'Basque';
  if (id === 'francia_rennes') return 'Breton';
  if (id === 'britannia_cardiff' || id === 'britannia_swansea') return 'Welsh';
  if (id === 'germania_prague') return 'Czech';
  return CULTURE_LANGUAGE[countryCulture] || countryCulture || 'Frankish';
}

function traditionFor(def = {}, country = {}) {
  const terrain = def.terrain || 'plains', resource = def.resource || 'grain';
  if (resource === 'horses') return 'horse_lords';
  if (terrain === 'mountains') return 'mountain_clans';
  if (resource === 'timber' || terrain === 'forest') return 'forest_hunters';
  if (terrain === 'coast') return resource === 'fish' || resource === 'salt' ? 'coastal_fishers' : 'river_merchants';
  if (resource === 'iron' || resource === 'stone' || resource === 'tools') return 'mining_communities';
  if (def.capital) return 'courtly_heartland';
  if (resource === 'salt' || resource === 'cloth') return 'guild_towns';
  if (resource === 'luxury') return 'orchard_valleys';
  if (resource === 'grain' && terrain === 'hills') return 'hill_shepherds';
  if (country.religion === 'Orthodox' || country.religion === 'Catholic') return 'monastic_lands';
  return (def.lon || 0) > 20 ? 'frontier_garrisons' : 'river_merchants';
}

// Every province gets a real regional identity from its seed, terrain, resource and border position.
export function ensureProvinceIdentity(state, p) {
  if (!p) return p;
  const def = GS_PROVINCE_BY_ID[p.id] || {};
  const owner = state.countries?.[p.owner] || GS_COUNTRY_BY_ID[p.owner] || {};
  const h = hashStr(String(p.id) + '|' + (state.seed || 1066), 29);
  const hf = (h % 1000) / 1000;
  const terrain = GS_TERRAINS[p.terrain] || GS_TERRAINS.plains;
  p.regionId = p.regionId && GS_REGIONS[p.regionId] ? p.regionId : regionIdFor({ ...def, country: p.owner });
  p.language = p.language && GS_LANGUAGES[p.language] ? p.language : languageFor({ ...def, id: p.id, lon: def.lon }, p.culture || owner.culture);
  p.tradition = p.tradition && GS_TRADITIONS[p.tradition] ? p.tradition : traditionFor({ ...def, terrain: p.terrain, resource: p.resource, capital: p.capital, lon: def.lon }, owner);
  p.agPotential = clampNum(p.agPotential ?? (terrain.food * (0.86 + hf * 0.3) + (p.buildings?.farm || 0) * 0.12), 0.3, 1.6);
  p.indPotential = clampNum(p.indPotential ?? (0.25 + (p.resource === 'iron' || p.resource === 'stone' || p.resource === 'tools' ? 0.4 : 0.05) + (p.terrain === 'hills' || p.terrain === 'mountains' ? 0.18 : 0) + (p.terrain === 'coast' ? 0.12 : 0) + hf * 0.15), 0.1, 1.2);
  p.coalPotential = clampNum(p.coalPotential ?? ((p.terrain === 'hills' || p.terrain === 'mountains' || p.terrain === 'forest' ? 0.45 : 0.08) + hf * 0.25 + (p.resource === 'iron' ? 0.2 : 0)), 0, 1);
  p.strategicImportance = clampNum(p.strategicImportance ?? ((p.strategicValue || 2) + (p.capital ? 4 : 0) + (p.terrain === 'mountains' ? 1.5 : 0) + (p.resource === 'iron' || p.resource === 'horses' ? 1 : 0)), 0, 30);
  p.regionalWealth = clampNum(p.regionalWealth ?? ((p.livingStandard ?? 45) * 0.65 + (p.economy || 1) * 8 + (p.investment || 0) * 3), 0, 100);
  if (!p.religion || !state.countries?.[p.owner]?.religion) p.religion = p.religion || owner.religion || 'Catholic';
  if (!p.religionShares || typeof p.religionShares !== 'object') p.religionShares = { [p.religion]: 1 };
  if (!Number.isFinite(p.religiousMinorityShare)) p.religiousMinorityShare = 0;
  if (!Number.isFinite(p.culturalIntegration)) p.culturalIntegration = 0;
  if (!Number.isFinite(p.pollution)) p.pollution = 0;
  if (!Number.isFinite(p.inequality)) p.inequality = 20;
  if (!Number.isFinite(p.industrialization)) p.industrialization = 0;
  if (!Number.isFinite(p.populationDensity)) p.populationDensity = densityOf(state, p);
  if (!p.professions) p.professions = professionCounts(state, p);
  return p;
}

export function densityOf(state, p) {
  const geo = state.world?.provinces?.find(g => g.id === p.id) || state.world?.provinces?.[p.index];
  const area = Math.max(1, geo?.area || 24);
  // Grid cell area varies with latitude; density is shown as people per readable square unit.
  return Math.round(p.population / area);
}

// Compute aggregate profession counts. This is an efficient model of groups, not individual people.
export function professionCounts(state, p) {
  const pop = Math.max(0, Math.round(p.population || 0));
  const b = p.buildings || {};
  const urban = clampNum(p.urbanShare ?? 0.15, 0, 0.75);
  const lit = clampNum(p.literacy ?? 0.12, 0, 1);
  const unemp = clampNum(p.unemployment ?? 0.06, 0, 0.5);
  const ind = clampNum((p.industrialization || 0) / 100, 0, 1);
  const terrain = GS_TERRAINS[p.terrain] || GS_TERRAINS.plains;
  const hub = Math.min(4, (b.market || 0) + (b.exchange || 0) * 2 + (b.port || 0) + (b.workshop || 0) * 0.3);
  const raw = {
    farmers: (1 - urban) * 0.74 + (b.farm || 0) * 0.025 + terrain.food * 0.06,
    labourers: (1 - urban) * 0.1 + urban * (0.16 + unemp * 0.55) * (1 - ind * 0.3),
    artisans: urban * (0.09 + (b.workshop || 0) * 0.028 + (b.factory || 0) * 0.03),
    skilled_workers: urban * (0.015 + (b.workshop || 0) * 0.016 + (b.factory || 0) * 0.06 + (b.coal_mine || 0) * 0.025 + (b.steelworks || 0) * 0.035) + lit * 0.035 + ind * 0.055,
    merchants: urban * (0.035 + (b.market || 0) * 0.011 + (b.exchange || 0) * 0.028 + (b.port || 0) * 0.01) + hub * 0.0045,
    clergy: 0.022 + (b.church || 0) * 0.018 + lit * 0.01,
    nobility: 0.01 + (b.fort || 0) * 0.002 + (1 - urban) * 0.012,
    soldiers: 0.014 + (b.fort || 0) * 0.009 + (b.supply_depot || 0) * 0.004 + (p.controller !== p.owner ? 0.012 : 0),
    administrators: urban * (0.018 + (b.town_hall || 0) * 0.014 + (b.school || 0) * 0.005) + lit * 0.018,
    scholars: lit * (0.018 + (b.school || 0) * 0.011 + (b.university || 0) * 0.055) + (b.hospital || 0) * 0.006,
  };
  const total = Object.values(raw).reduce((n, v) => n + v, 0) || 1;
  const out = {};
  let used = 0;
  for (let i = 0; i < GS_PROFESSION_IDS.length; i++) {
    const id = GS_PROFESSION_IDS[i];
    let n = i === GS_PROFESSION_IDS.length - 1 ? Math.max(0, pop - used) : Math.round(pop * raw[id] / total);
    n = Math.max(0, n); out[id] = n; used += n;
  }
  if (used !== pop && out.farmers != null) out.farmers = Math.max(0, out.farmers + (pop - used));
  return out;
}

// Pure output effects from the profession mix: an efficient, readable link between society and economy.
export function professionOutput(p) {
  const prof = p?.professions || {};
  const pop = Math.max(1, Number(p?.population) || 1);
  const share = (id) => clampNum((prof[id] || 0) / pop, 0, 1);
  return {
    food: 1 + share('farmers') * 0.14 + share('skilled_workers') * 0.03,
    industry: 1 + share('artisans') * 0.35 + share('skilled_workers') * 0.55 + share('labourers') * 0.08,
    trade: 1 + share('merchants') * 0.6 + share('administrators') * 0.08,
    tax: 1 + share('administrators') * 0.28 + share('merchants') * 0.12,
    research: 1 + share('scholars') * 0.7 + share('clergy') * 0.08,
    supply: 1 + share('soldiers') * 0.1,
  };
}

export function provinceIndustrialization(p) {
  const b = p.buildings || {};
  const urban = clampNum(p.urbanShare ?? 0.15, 0, 0.75);
  const lit = clampNum(p.literacy ?? 0.12, 0, 1);
  let raw = (b.factory || 0) * 17 + (b.steelworks || 0) * 12 + (b.coal_mine || 0) * 7 + (b.workshop || 0) * 4
    + (b.railroad || 0) * 6 + (b.mine || 0) * 2.5 + Math.min(10, Math.max(0, (p.infrastructure || 1) - 1) * 3.5)
    + urban * 20 + lit * 14 + Math.min(8, (p.indPotential || 0.5) * 5);
  if (!(b.factory > 0) && !(b.coal_mine > 0) && !(b.railroad > 0)) raw = Math.min(raw, 32);
  raw -= Math.max(0, (p.devastation || 0)) * 0.5;
  return clampNum(Math.round(raw * 10) / 10, 0, 100);
}

export function industrySummary(c) {
  const ind = c?.industrialization || {};
  return { level: Math.round(ind.level || 0), factories: ind.factories || 0, coalMines: ind.coalMines || 0, steelworks: ind.steelworks || 0, railroads: ind.railroads || 0, pollution: Math.round(ind.pollution || 0), inequality: Math.round(ind.inequality || 0), workforceShare: Math.round((ind.workforceShare || 0) * 100) };
}

export function civStageIndex(c) { return Math.max(0, GS_CIV_STAGES.findIndex(s => s.id === c?.civStage)); }
export function civStageOf(c) { return GS_CIV_STAGE_BY_ID[c?.civStage] || GS_CIV_STAGES[0]; }
function initialStageFor(c) {
  if (c.id === 'byzantium') return 'administrative_state';
  if (c.id === 'scandinavia' || c.government === 'tribal_confederation') return 'tribal_organisation';
  if (c.id === 'rus') return 'early_kingdom';
  if (c.id === 'italia' || c.id === 'british' || c.id === 'britannia' || c.id === 'francia' || c.id === 'germania' || c.id === 'iberia') return c.government === 'republic' ? 'early_kingdom' : 'feudal_kingdom';
  return c.government === 'feudal_monarchy' ? 'feudal_kingdom' : 'early_kingdom';
}

function ensureRulerDetails(state, c) {
  const r = c.ruler;
  if (!r) return;
  if (!r.ambitionId || !GS_AMBITIONS[r.ambitionId]) {
    const align = r.alignment || 'Traditionalist', pers = c.personality || 'balanced';
    const pick = pers === 'expansionist' || pers === 'militaristic' || align === 'Militarist' ? 'conqueror'
      : pers === 'economic' || pers === 'naval' || align === 'Trader' ? 'merchant'
      : pers === 'technological' || pers === 'industrial' ? 'builder'
      : pers === 'diplomatic' && (c.religion === 'Catholic' || c.religion === 'Orthodox') ? 'patron'
      : align === 'Reformer' || pers === 'stability' ? 'lawgiver'
      : pers === 'ambitious' ? 'unifier' : 'builder';
    r.ambitionId = pick;
  }
  if (!r.personalRelations || typeof r.personalRelations !== 'object') {
    r.personalRelations = {};
    for (const o of GS_COUNTRIES) {
      if (o.id === c.id) continue;
      const h = hashStr(`${c.id}|${o.id}|${r.dynasty || ''}`, 71) % 41 - 20;
      const dyn = r.dynasty === o.ruler?.dynasty ? 12 : 0;
      r.personalRelations[o.id] = clampNum(h + dyn, -30, 35);
    }
  }
  if (!Array.isArray(c.claims)) c.claims = [];
}

function ensureFamily(c) {
  c.family = Array.isArray(c.family) ? c.family : [];
  const dyn = c.dynasty || '';
  for (const m of c.family) {
    if (!m.dynasty) m.dynasty = dyn;
    if (!m.traits || !m.traits.length) m.traits = [['Pious', 'Ambitious', 'Brave', 'Shrewd', 'Patient', 'Proud', 'Curious', 'Steady'][hashStr(m.name || 'kin', 11) % 8]];
    if (!m.ambition) m.ambition = ['Serve the dynasty', 'Win a command', 'A good marriage', 'Church and learning', 'Land and office'][hashStr((m.name || 'kin') + 'a', 5) % 5];
    if (m.married === undefined) m.married = false;
  }
}

// Initialise every 2.0.0 field. Safe on old saves: all values are filled from existing state.
export function initializeEmpires(state) {
  if (!state) return state;
  state.organizations = Array.isArray(state.organizations) ? state.organizations : [];
  state.trade.embargoes = Array.isArray(state.trade.embargoes) ? state.trade.embargoes : [];
  state.trade.tariffHistory = Array.isArray(state.trade.tariffHistory) ? state.trade.tariffHistory : [];
  state.nextId.org = state.nextId.org || 1;
  state.nextId.movement = state.nextId.movement || 1;
  for (const p of Object.values(state.provinces || {})) ensureProvinceIdentity(state, p);
  for (const c of Object.values(state.countries || {})) {
    if (!c.civStage || !GS_CIV_STAGE_BY_ID[c.civStage]) { c.civStage = initialStageFor(c); c.civStageSince = state.date?.year || 0; }
    if (!Number.isFinite(c.civStageSince)) c.civStageSince = state.date?.year || 0;
    c.institutions = c.institutions && typeof c.institutions === 'object' ? c.institutions : { administration: 0, military: 0, economy: 0, education: 0, religion: 0, law: 0, infrastructure: 0, government: 0 };
    c.civProgress = c.civProgress && typeof c.civProgress === 'object' ? c.civProgress : {};
    if (!c.reforms || typeof c.reforms !== 'object') c.reforms = { active: {}, history: [] };
    c.reforms.active = c.reforms.active || {};
    c.reforms.history = Array.isArray(c.reforms.history) ? c.reforms.history : [];
    if (!Array.isArray(c.claims)) c.claims = [];
    c.council = c.council && typeof c.council === 'object' ? c.council : { support: {}, deadlock: 0, lastSessionDay: -999 };
    c.council.support = c.council.support || {};
    if (!c.factions || typeof c.factions !== 'object') c.factions = {};
    if (!c.industrialization || typeof c.industrialization !== 'object') c.industrialization = { level: 0, factories: 0, coalMines: 0, steelworks: 0, railroads: 0, coalOutput: 0, steelOutput: 0, pollution: 0, inequality: 0, workforceShare: 0, unrest: 0 };
    if (!c.tradePolicy || typeof c.tradePolicy !== 'object') c.tradePolicy = { tariff: 1 };
    c.tradePolicy.tariff = Math.max(0, Math.min(3, Math.round(Number(c.tradePolicy.tariff) || 0)));
    if (!c.movements || typeof c.movements !== 'object') c.movements = {};
    if (!Number.isFinite(c.movementPressure)) c.movementPressure = 0;
    if (!Number.isFinite(c.cultureInfluenceBonus)) c.cultureInfluenceBonus = 0;
    if (!Number.isFinite(c.religiousInfluenceBonus)) c.religiousInfluenceBonus = 0;
    if (!Number.isFinite(c.reformCooldownDay)) c.reformCooldownDay = -999;
    ensureRulerDetails(state, c);
    ensureFamily(c);
    if (!c.rulerLineage) c.rulerLineage = [];
  }
  // Refresh derived values once at start so new games open with meaningful stages, professions and global views.
  for (const c of Object.values(state.countries || {})) {
    if (!c.defeated) updateCivilizationStage(state, c, true, false);
    updateFactionsAndCouncil(state, c);
    updateIndustrialSummary(state, c);
  }
  return state;
}

// ---------------------------------------------------------------- institutions and civilisation stages
export function computeInstitutions(state, c) {
  const provs = countryProvinces(state, c.id).filter(p => p.controller === c.id);
  const n = Math.max(1, provs.length);
  const avg = (fn) => provs.reduce((s, p) => s + fn(p), 0) / n;
  const literacy = avg(p => p.literacy || 0.12);
  const urban = avg(p => p.urbanShare || 0.15);
  const industry = avg(p => p.industrialization || 0);
  const infra = avg(p => p.infrastructure || 1);
  const schools = avg(p => (p.buildings?.school || 0) + (p.buildings?.university || 0) * 2 + (p.buildings?.hospital || 0) * 0.5);
  const churches = avg(p => (p.buildings?.church || 0) + (p.buildings?.hospital || 0) * 0.3);
  const railroads = provs.reduce((s, p) => s + (p.buildings?.railroad || 0), 0);
  const reformCount = Object.keys(c.reforms?.active || {}).length;
  const adminReform = c.reforms?.active?.administrative === 'merit_appointments' ? 8 : 0;
  const lawReform = c.reforms?.active?.legal === 'codified_law' ? 8 : 0;
  const educationReform = c.reforms?.active?.educational === 'public_schools' ? 8 : 0;
  const institutions = {
    administration: clampNum(28 + (c.adminEfficiency || 50) * 0.45 + (c.laws?.administration === 'central_chancery' ? 8 : 0) + adminReform + reformCount * 1.5 - (c.corruption || 0) * 0.15, 0, 100),
    military: clampNum(24 + (c.estates?.military?.influence || 20) * 0.6 + (c.estates?.military?.loyalty || 55) * 0.35 + (c.doctrine ? 5 : 0) + reformCount * 2 + (c.warExhaustion > 40 ? -8 : 0), 0, 100),
    economy: clampNum(24 + avg(p => (p.development || 2) * 3 + (p.economy || 1) * 10) + industry * 0.28 + urban * 18, 0, 100),
    education: clampNum(10 + literacy * 62 + schools * 10 + educationReform + (c.reforms?.active?.religious === 'reformed_church' ? 3 : 0), 0, 100),
    religion: clampNum(20 + churches * 8 + (c.estates?.clergy?.loyalty || 55) * 0.3 + (c.tolerance || 50) * 0.2 + (c.laws?.religious_tolerance === 'strict_faith' ? -3 : 4), 0, 100),
    law: clampNum(22 + (c.stability || 55) * 0.35 + (c.legitimacy || 58) * 0.3 + lawReform + (c.laws?.land_ownership === 'free_peasantry' ? 3 : 0), 0, 100),
    infrastructure: clampNum(12 + (infra - 1) * 16 + avg(p => (p.buildings?.road || 0) * 2.5 + (p.buildings?.bridge || 0) * 1.5 + (p.buildings?.railroad || 0) * 8) + Math.min(12, railroads * 1.2), 0, 100),
    government: clampNum(22 + (c.legitimacy || 58) * 0.4 + (c.stability || 55) * 0.25 + reformCount * 2 + (c.government === 'constitutional_monarchy' ? 5 : 0) + (c.regency ? -10 : 0) - (c.crisis?.pressure || 0) * 0.15, 0, 100),
  };
  return institutions;
}

export function updateCivilizationStage(state, c, silent = false, allowAdvance = true) {
  if (!c || c.defeated) return c?.civStage;
  const inst = computeInstitutions(state, c);
  c.institutions = {};
  for (const k of Object.keys(inst)) c.institutions[k] = Math.round(inst[k] * 10) / 10;
  const provs = countryProvinces(state, c.id);
  const avgIndustry = provs.length ? provs.reduce((s, p) => s + (p.industrialization || 0), 0) / provs.length : 0;
  const avgUrban = provs.length ? provs.reduce((s, p) => s + (p.urbanShare || 0), 0) / provs.length : 0;
  const litAvg = provs.length ? provs.reduce((s, p) => s + (p.literacy || 0), 0) / provs.length : 0;
  c.civProgress = {
    ...c.institutions, industry: Math.round(avgIndustry * 10) / 10, urbanisation: Math.round(avgUrban * 1000) / 10, literacy: Math.round(litAvg * 1000) / 10,
    reforms: Object.keys(c.reforms?.active || {}).length,
  };
  const tierNow = civStageIndex(c);
  const cur = GS_CIV_STAGES[Math.max(0, tierNow)];
  let nextId = cur.id;
  const laws = c.laws || {};
  if (cur.id === 'tribal_organisation') {
    if (inst.administration >= 36 && inst.government >= 38 && (c.legitimacy || 50) >= 46) nextId = 'early_kingdom';
  } else if (cur.id === 'early_kingdom') {
    if (inst.administration >= 52 && inst.education >= 34 && ['absolute_monarchy', 'republic', 'oligarchy', 'theocracy', 'military_government'].includes(c.government) && (c.estates?.nobility?.influence || 0) < 34) nextId = 'centralised_monarchy';
    else if (inst.military >= 36 && (c.government === 'feudal_monarchy' || (c.estates?.nobility?.influence || 0) >= 25) && inst.administration >= 30) nextId = 'feudal_kingdom';
  } else if (cur.id === 'feudal_kingdom') {
    if (inst.administration >= 50 && inst.law >= 44 && inst.government >= 44 && (c.laws?.administration === 'central_chancery' || inst.administration >= 58)) nextId = 'centralised_monarchy';
  } else if (cur.id === 'centralised_monarchy') {
    if (inst.administration >= 56 && inst.education >= 42 && inst.law >= 50 && (litAvg >= 0.24 || !!c.techs?.public_instruction || !!c.techs?.first_universities)) nextId = 'administrative_state';
  } else if (cur.id === 'administrative_state') {
    const industrialTech = !!(c.techs?.coal_steam_engines || c.techs?.coke_bloomeries || c.techs?.textile_mills);
    if (avgIndustry >= 38 && industrialTech && (c.industrialization?.factories || 0) >= 2 && inst.economy >= 54) nextId = 'industrialising_state';
  } else if (cur.id === 'industrialising_state') {
    const rail = c.industrialization?.railroads || 0;
    if (avgIndustry >= 64 && inst.education >= 56 && inst.infrastructure >= 52 && rail >= 2 && avgUrban >= 0.28 && Object.keys(c.reforms?.active || {}).length >= 3) nextId = 'modernising_civilisation';
  }
  if (allowAdvance && nextId !== cur.id) {
    c.civStage = nextId; c.civStageSince = state.date.year;
    if (!silent) {
      const def = GS_CIV_STAGE_BY_ID[nextId];
      addHistory(state, { type: 'development', countryId: c.id, text: `${c.name} entered the ${def.name} stage.`, importance: 4, key: 'history.civStage', vars: { country: c.name, stage: def.name } });
      if (isHumanSeat(state, c.id)) notify(state, c.id, 'good', `Your realm has entered the ${def.name} stage.`, { key: 'notify.civStage', vars: { stage: def.name } });
    }
  }
  return c.civStage;
}

// ---------------------------------------------------------------- factions, councils and ruler ambitions
export function factionSupport(state, c, fid) {
  const est = (k) => c.estates?.[k] || { influence: 20, loyalty: 55 };
  const provs = countryProvinces(state, c.id).filter(p => p.controller === c.id);
  const n = Math.max(1, provs.length);
  const avgUrban = provs.reduce((s, p) => s + (p.urbanShare || 0.15), 0) / n;
  const avgPollution = provs.reduce((s, p) => s + (p.pollution || 0), 0) / n;
  const gov = c.government || 'feudal_monarchy';
  let v = 30;
  if (fid === 'crown') v = (c.legitimacy || 58) * 0.55 + est('officials').loyalty * 0.35 + (['absolute_monarchy', 'theocracy', 'military_government'].includes(gov) ? 12 : 0) - (c.unrest || 0) * 0.25;
  else if (fid === 'nobles') v = est('nobility').influence * 0.7 + est('nobility').loyalty * 0.45 + (gov === 'feudal_monarchy' || gov === 'oligarchy' ? 12 : 0) + (c.laws?.land_ownership === 'noble_estates' ? 8 : -4) + (c.reforms?.active?.administrative === 'merit_appointments' ? -10 : 0);
  else if (fid === 'merchants') v = est('merchants').influence * 0.55 + est('merchants').loyalty * 0.4 + avgUrban * 35 + (gov === 'republic' || gov === 'oligarchy' ? 10 : 0) + (c.laws?.trade_regulation === 'free_trade' ? 8 : 0) + (c.tradeIncome || 0) * 0.08 + (c.tradePolicy?.tariff === 0 ? 5 : 0);
  else if (fid === 'clergy') v = est('clergy').influence * 0.65 + est('clergy').loyalty * 0.45 + (gov === 'theocracy' ? 14 : 0) + (c.laws?.religious_tolerance === 'strict_faith' ? 6 : 0) + (c.reforms?.active?.religious === 'reformed_church' ? -10 : 0);
  else if (fid === 'military') v = est('military').influence * 0.55 + est('military').loyalty * 0.5 + (gov === 'military_government' ? 15 : 0) + Math.min(12, state.armies.filter(a => a.country === c.id).reduce((s, a) => s + a.strength, 0) * 0.12) + (state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id))) ? 6 : 0) - (c.warExhaustion || 0) * 0.2;
  else if (fid === 'commons') v = (est('peasantry').loyalty * 0.45 + est('burghers').loyalty * 0.35 + est('guilds').loyalty * 0.2) + (c.laws?.taxation === 'low_tax' ? 8 : c.laws?.taxation === 'high_tax' ? -9 : 0) + (c.stability - 50) * 0.2 - avgPollution * 0.25 - (c.reforms?.active?.agricultural === 'enclosure_acts' ? 7 : 0);
  v -= Math.min(14, (c.crisis?.pressure || 0) * 0.15);
  return clampNum(Math.round(v), 0, 100);
}

export function updateFactionsAndCouncil(state, c) {
  if (!c.factions) c.factions = {};
  for (const fid of GS_FACTION_IDS) {
    const support = factionSupport(state, c, fid);
    const prev = c.factions[fid]?.support ?? support;
    c.factions[fid] = { support: Math.round((prev + (support - prev) * 0.35) * 10) / 10, trend: support > prev + 0.5 ? 1 : support < prev - 0.5 ? -1 : 0 };
  }
  const council = GS_COUNCILS[c.government] || GS_COUNCILS.feudal_monarchy;
  if (!c.council) c.council = { support: {}, deadlock: 0, lastSessionDay: -999 };
  c.council.name = c.government;
  c.council.legitimacySource = council.legitimacySource;
  let seats = 0, weighted = 0;
  for (const [fid, count] of Object.entries(council.seats || {})) {
    if (!count) continue;
    const support = c.factions[fid]?.support ?? 40;
    c.council[fid] = support;
    seats += count; weighted += support * count;
  }
  c.council.supportAvg = seats ? Math.round(weighted / seats * 10) / 10 : 40;
  c.council.deadlock = clampNum(Math.round((45 - c.council.supportAvg) * 1.2 + (c.stability < 45 ? 10 : 0)), 0, 100);
  return c.council;
}

function updateRulerAndClaims(state, c) {
  const r = c.ruler;
  if (r && r.personalRelations) {
    for (const o of Object.values(state.countries)) {
      if (o.id === c.id) continue;
      const rel = getRelation(state, c.id, o.id);
      const pr = r.personalRelations[o.id] ?? 0;
      r.personalRelations[o.id] = clampNum(pr + (rel > 25 ? 0.12 : rel < -25 ? -0.12 : rel * 0.002), -40, 40);
      const k = pairKey(c.id, o.id);
      if (state.diplomacy.relations[k] !== undefined) {
        if (pr >= 18) state.diplomacy.relations[k] = clampNum(state.diplomacy.relations[k] + 0.04, -100, 100);
        else if (pr <= -18) state.diplomacy.relations[k] = clampNum(state.diplomacy.relations[k] - 0.03, -100, 100);
      }
    }
  }
  // Dynastic claims follow real royal marriages; they raise tension but are not automatic war declarations.
  const seen = new Set();
  for (const tr of state.diplomacy?.treaties || []) {
    if (tr.type !== 'royal_marriage' || (tr.a !== c.id && tr.b !== c.id)) continue;
    const target = tr.a === c.id ? tr.b : tr.a;
    if (!state.countries[target]) continue;
    seen.add(target);
    if (!c.claims.some(cl => cl.target === target && cl.type === 'marriage')) {
      c.claims.push({ target, type: 'marriage', sinceYear: state.date.year });
      addHistory(state, { type: 'dynasty', countryId: c.id, text: `${c.ruler?.name || c.name} pressed a marriage claim toward ${state.countries[target].name}.`, importance: 2, key: 'history.dynasticClaim', vars: { ruler: c.ruler?.name || c.name, target: state.countries[target].name } });
    }
  }
  c.claims = (c.claims || []).filter(cl => cl.type !== 'marriage' || seen.has(cl.target)).slice(-12);
}

export function rulerAmbition(c) { return GS_AMBITIONS[c?.ruler?.ambitionId] || GS_AMBITIONS.builder; }

// ---------------------------------------------------------------- industry, trade policy, organisations
export function updateIndustrialSummary(state, c) {
  const provs = countryProvinces(state, c.id).filter(p => p.controller === c.id);
  const ind = { level: 0, factories: 0, coalMines: 0, steelworks: 0, railroads: 0, coalOutput: 0, steelOutput: 0, pollution: 0, inequality: 0, workforceShare: 0, unrest: 0 };
  if (!provs.length) { c.industrialization = ind; return ind; }
  let sumInd = 0, sumPoll = 0, sumIneq = 0, sk = 0, work = 0, unrest = 0;
  for (const p of provs) {
    const b = p.buildings || {};
    ind.factories += b.factory || 0; ind.coalMines += b.coal_mine || 0; ind.steelworks += b.steelworks || 0; ind.railroads += b.railroad || 0;
    ind.coalOutput += (b.coal_mine || 0) * 1.1 + (p.coalPotential || 0.2) * 0.25;
    ind.steelOutput += (b.steelworks || 0) * 0.8;
    sumInd += p.industrialization || 0; sumPoll += p.pollution || 0; sumIneq += p.inequality || 0;
    sk += p.professions?.skilled_workers || 0; work += p.population || 0;
    if ((p.pollution || 0) > 30 && (p.livingStandard || 45) < 42) unrest += 1;
  }
  const n = provs.length;
  ind.level = Math.round(sumInd / n * 10) / 10;
  ind.pollution = Math.round(sumPoll / n * 10) / 10;
  ind.inequality = Math.round(sumIneq / n * 10) / 10;
  ind.workforceShare = Math.round((sk / Math.max(1, work)) * 1000) / 1000;
  ind.unrest = clampNum(Math.round((ind.pollution * GS_INDUSTRY.unrestPerPollution + ind.inequality * 0.12 + unrest * 2) * 10) / 10, 0, 100);
  ind.coalOutput = Math.round(ind.coalOutput * 10) / 10; ind.steelOutput = Math.round(ind.steelOutput * 10) / 10;
  c.industrialization = ind;
  return ind;
}

export function tariffDef(level) {
  return GS_TARIFFS[Math.max(0, Math.min(3, Math.round(Number(level) || 0)))];
}

export function setEmpireTariff(state, c, level, silent = false) {
  if (!c) return { ok: false, reason: 'Unknown realm.' };
  const lv = Number(level);
  if (![0, 1, 2, 3].includes(lv)) return { ok: false, reason: 'Tariff level must be 0, 1, 2 or 3.' };
  c.tradePolicy = c.tradePolicy || { tariff: 1 };
  if (c.tradePolicy.tariff === lv) return { ok: false, reason: 'That tariff policy is already in force.' };
  c.tradePolicy.tariff = lv;
  state.trade.tariffHistory = state.trade.tariffHistory || [];
  state.trade.tariffHistory.push({ day: state.dayCount, year: state.date.year, country: c.id, level: lv });
  if (state.trade.tariffHistory.length > 200) state.trade.tariffHistory.shift();
  const def = tariffDef(lv);
  if (!silent) {
    addHistory(state, { type: 'economy', countryId: c.id, text: `${c.name} adopted ${def.name}.`, importance: 2, key: 'history.tariffChanged', vars: { country: c.name, policy: def.name } });
    if (isHumanSeat(state, c.id)) notify(state, c.id, 'info', `Trade policy set: ${def.name}.`, { key: 'notify.tariffChanged', vars: { policy: def.name } });
  }
  return { ok: true, tariff: lv, policy: def };
}

export function setEmbargo(state, c, target, enabled = true) {
  if (!c || !state.countries[target] || target === c.id) return { ok: false, reason: 'Choose another realm.' };
  state.trade.embargoes = state.trade.embargoes || [];
  const i = state.trade.embargoes.findIndex(e => e.from === c.id && e.target === target);
  if (enabled) {
    if (i >= 0) return { ok: false, reason: 'An embargo on that realm is already in force.' };
    state.trade.embargoes.push({ from: c.id, target, since: state.date.year });
    for (const ag of state.trade.agreements) {
      if ((ag.a === c.id && ag.b === target) || (ag.a === target && ag.b === c.id)) ag.blocked = state.dayCount;
    }
    addHistory(state, { type: 'diplomacy', countryId: c.id, text: `${c.name} embargoed trade with ${state.countries[target].name}.`, importance: 2, key: 'history.embargo', vars: { country: c.name, target: state.countries[target].name } });
  } else {
    if (i < 0) return { ok: false, reason: 'No embargo on that realm is in force.' };
    state.trade.embargoes.splice(i, 1);
    addHistory(state, { type: 'diplomacy', countryId: c.id, text: `${c.name} lifted its embargo on ${state.countries[target].name}.`, importance: 1, key: 'history.embargoLifted', vars: { country: c.name, target: state.countries[target].name } });
  }
  return { ok: true };
}

// ---------------------------------------------------------------- reforms
export function reformAvailable(state, c, reform) {
  if (!c || !reform) return { ok: false, reason: 'Unknown reform.' };
  if (c.reforms?.active?.[reform.category] === reform.id) return { ok: false, reason: 'This reform is already in force.' };
  const tier = civStageIndex(c);
  if (reform.needs?.stageTier != null && tier < reform.needs.stageTier) return { ok: false, reason: 'Your realm has not reached the required civilisation stage.' };
  if (reform.needs?.admin != null && (c.adminEfficiency || 50) < reform.needs.admin) return { ok: false, reason: 'Your administration is not developed enough for this reform.' };
  if (reform.needs?.legitimacy != null && (c.legitimacy || 58) < reform.needs.legitimacy) return { ok: false, reason: 'Your legitimacy is too low for this reform.' };
  if (reform.needs?.tech && !c.techs?.[reform.needs.tech]) return { ok: false, reason: 'The required technology is not known.' };
  if (state.dayCount - (c.reformCooldownDay ?? -999) < 180) return { ok: false, reason: 'Another reform was enacted too recently.' };
  const pl = state.inflation ? Math.max(1, Math.min(2.5, (state.inflation.index || 100) / 100)) : 1;
  const cost = { gold: Math.round((reform.cost.gold || 0) * pl), influence: reform.cost.influence || 0 };
  if ((c.treasury || 0) < cost.gold) return { ok: false, reason: 'Not enough gold for this reform.' };
  if ((c.influence || 0) < cost.influence) return { ok: false, reason: 'Not enough influence for this reform.' };
  return { ok: true, cost };
}

export function enactReform(state, c, reformId, silent = false) {
  const def = GS_REFORM_BY_ID[reformId];
  const av = reformAvailable(state, c, def);
  if (!av.ok) return av;
  c.treasury -= av.cost.gold; c.influence = Math.max(0, (c.influence || 0) - av.cost.influence);
  c.reforms.active[def.category] = def.id;
  c.reforms.history.push({ id: def.id, category: def.category, year: state.date.year, day: state.dayCount });
  if (c.reforms.history.length > 40) c.reforms.history.shift();
  c.reformCooldownDay = state.dayCount;
  for (const [k, v] of Object.entries(def.estates || {})) {
    if (c.estates?.[k]) c.estates[k].loyalty = clampNum(c.estates[k].loyalty + v, 0, 100);
  }
  c.stability = clampNum((c.stability || 55) + (def.effects.stability || 0) * 0.5, 0, 100);
  if (!silent) {
    addHistory(state, { type: 'politics', countryId: c.id, text: `${c.name} enacted the ${def.name}.`, importance: 3, key: 'history.reformEnacted', vars: { country: c.name, reform: def.name } });
    if (isHumanSeat(state, c.id)) notify(state, c.id, 'info', `Reform enacted: ${def.name}.`, { key: 'notify.reformEnacted', vars: { reform: def.name } });
  }
  updateFactionsAndCouncil(state, c);
  updateCivilizationStage(state, c, silent);
  return { ok: true, reform: def.id, category: def.category, cost: av.cost, replaced: null };
}

// ---------------------------------------------------------------- movements and peaceful answers
export function updatePoliticalMovements(state, c) {
  if (!c.movements || typeof c.movements !== 'object') c.movements = {};
  const provs = countryProvinces(state, c.id).filter(p => p.controller === c.id);
  const n = Math.max(1, provs.length);
  const avgInd = provs.reduce((s, p) => s + (p.independence || 0), 0) / n;
  const maxInd = provs.reduce((m, p) => Math.max(m, p.independence || 0), 0);
  const avgUrb = provs.reduce((s, p) => s + (p.urbanShare || 0.15), 0) / n;
  const avgPoll = c.industrialization?.pollution || 0;
  const ind = c.industrialization?.level || 0;
  const estates = c.estates || {};
  const loy = (k) => estates[k]?.loyalty ?? 55;
  const reformCount = Object.keys(c.reforms?.active || {}).length;
  const raw = {
    reformists: Math.max(0, 52 - (c.legitimacy || 58)) * 0.7 + Math.max(0, 55 - loy('burghers')) * 0.5 + (c.civProgress?.literacy || 0) * 0.25 + Math.max(0, c.crisis?.pressure || 0) * 0.25,
    regionalists: Math.max(0, maxInd - 12) * 0.65 + Math.max(0, avgInd - 8) * 0.8 + provs.filter(p => p.culture !== c.culture).length * 2,
    agrarians: Math.max(0, 52 - loy('peasantry')) * 0.75 + (c.laws?.taxation === 'high_tax' ? 12 : 0) + (c.reforms?.active?.agricultural === 'enclosure_acts' ? 16 : 0) + (c.foodShortage ? 18 : 0),
    workers: Math.max(0, ind - 20) * 0.35 + avgUrb * 28 + avgPoll * 0.3 + (c.industrialization?.inequality || 20) * 0.25 + Math.max(0, 48 - loy('guilds')) * 0.3,
    traditionalists: reformCount * 5 + Math.max(0, 50 - loy('clergy')) * 0.5 + (c.policies?.culture === 'integration' ? 8 : 0) + (c.laws?.religious_tolerance === 'pluralist' ? 5 : 0),
    royalists: Math.max(0, 46 - (c.legitimacy || 58)) * 0.6 + Math.max(0, 48 - loy('military')) * 0.4 + (c.successionCrisis ? 16 : 0) + (c.regency ? 6 : 0),
  };
  let max = 0, weighted = 0;
  for (const id of Object.keys(GS_POLITICAL_MOVEMENTS)) {
    const cur = c.movements?.[id]?.strength ?? 0;
    const target = clampNum(raw[id] || 0, 0, 100);
    const next = Math.round(clampNum(cur + (target - cur) * 0.09, 0, 100) * 10) / 10;
    const since = cur < 10 && next >= 10 ? state.dayCount : (c.movements?.[id]?.sinceDay ?? state.dayCount);
    c.movements[id] = { strength: next, sinceDay: since };
    max = Math.max(max, next); weighted += next;
  }
  c.movementPressure = Math.round(clampNum(max * 0.7 + (weighted / 6) * 0.3, 0, 100) * 10) / 10;
  return c.movements;
}

export function addressMovement(state, c, movementId, approach = 'concede') {
  if (!c || !GS_POLITICAL_MOVEMENTS[movementId]) return { ok: false, reason: 'Unknown political movement.' };
  const mv = c.movements?.[movementId];
  if (!mv || mv.strength < 15) return { ok: false, reason: 'That movement is too weak to need an answer.' };
  const mode = approach === 'repress' ? 'repress' : 'concede';
  const cost = mode === 'concede' ? { gold: 70, influence: 10 } : { gold: 85, influence: 8 };
  if ((c.treasury || 0) < cost.gold) return { ok: false, reason: 'Not enough gold.' };
  if ((c.influence || 0) < cost.influence) return { ok: false, reason: 'Not enough influence.' };
  c.treasury -= cost.gold; c.influence = Math.max(0, (c.influence || 0) - cost.influence);
  const drop = mode === 'concede' ? 26 : 20;
  mv.strength = Math.max(0, mv.strength - drop);
  c.movementPressure = Math.max(0, (c.movementPressure || 0) - drop * 0.5);
  if (mode === 'concede') {
    c.stability = clampNum((c.stability || 55) + 1.5, 0, 100);
    c.unrest = clampNum((c.unrest || 0) - 2, 0, 100);
    c.legitimacy = clampNum((c.legitimacy || 58) - 0.5, 0, 100);
    const estates = movementId === 'workers' ? ['burghers', 'guilds'] : movementId === 'agrarians' ? ['peasantry'] : movementId === 'traditionalists' ? ['clergy', 'nobility'] : movementId === 'regionalists' ? ['burghers', 'peasantry'] : movementId === 'royalists' ? ['military', 'officials'] : ['burghers', 'merchants', 'officials'];
    for (const k of estates) if (c.estates?.[k]) c.estates[k].loyalty = clampNum(c.estates[k].loyalty + 5, 0, 100);
  } else {
    c.unrest = clampNum((c.unrest || 0) + 2.5, 0, 100);
    c.stability = clampNum((c.stability || 55) - 1.2, 0, 100);
    const estates = movementId === 'workers' ? ['burghers', 'guilds', 'peasantry'] : movementId === 'agrarians' ? ['peasantry'] : movementId === 'traditionalists' ? ['clergy', 'peasantry'] : movementId === 'royalists' ? ['officials'] : ['burghers', 'merchants'];
    for (const k of estates) if (c.estates?.[k]) c.estates[k].loyalty = clampNum(c.estates[k].loyalty - 3, 0, 100);
  }
  const def = GS_POLITICAL_MOVEMENTS[movementId];
  addHistory(state, { type: 'politics', countryId: c.id, text: `${c.name} answered the ${def.name} with ${mode === 'concede' ? 'concessions' : 'force'}.`, importance: 2, key: mode === 'concede' ? 'history.movementConceded' : 'history.movementRepressed', vars: { country: c.name, movement: def.name } });
  if (isHumanSeat(state, c.id)) notify(state, c.id, mode === 'concede' ? 'info' : 'warn', `${def.name}: ${mode === 'concede' ? 'concessions granted' : 'the movement was suppressed'}.`, { key: 'notify.movementAnswered', vars: { movement: def.name } });
  return { ok: true, movement: movementId, mode, strength: mv.strength, cost };
}

// ---------------------------------------------------------------- culture and religion diffusion
export function majorityReligion(p) {
  const shares = p.religionShares || {};
  return Object.entries(shares).sort((a, b) => b[1] - a[1])[0]?.[0] || p.religion || 'Catholic';
}
export function religionShare(p, religion) { return (p.religionShares?.[religion] || 0); }
export function minorityReligionShare(p) {
  const main = p.religion || majorityReligion(p);
  return Object.entries(p.religionShares || {}).reduce((n, [r, s]) => n + (r === main ? 0 : s), 0);
}

export function processCultureReligionMonth(state, c, provinces) {
  const cultureBonus = state.organizations?.some(o => o.active && o.members.includes(c.id) && o.type === 'cultural_association') ? 0.25 : 0;
  c.cultureInfluenceBonus = Math.round(clampNum((c.cultureInfluenceBonus || 0) + (((c.prestige || 0) * 0.002 + (c.civProgress?.education || 0) * 0.002 + (c.institutions?.education || 0) * 0.002 + cultureBonus * 0.05) - (c.cultureInfluenceBonus || 0)) * 0.08, c.cultureInfluenceBonus || 0) * 100) / 100;
  c.religiousInfluenceBonus = Math.round(clampNum((c.religiousInfluenceBonus || 0) + (((c.tolerance || 50) * 0.002 + (c.institutions?.religion || 0) * 0.002 + Object.keys(c.reforms?.active || {}).length * 0.004) - (c.religiousInfluenceBonus || 0)) * 0.08, c.religiousInfluenceBonus || 0) * 100) / 100;
  for (const p of provinces) {
    if (p.controller !== p.owner || p.owner !== c.id) continue;
    if (!p.religionShares) p.religionShares = { [p.religion]: 1 };
    // Keep shares normalised and the main religion consistent with the largest share.
    let total = 0;
    for (const k of Object.keys(p.religionShares)) { p.religionShares[k] = Math.max(0, p.religionShares[k]); total += p.religionShares[k]; }
    if (total <= 0) p.religionShares = { [p.religion || c.religion]: 1 };
    else if (Math.abs(total - 1) > 0.001) for (const k of Object.keys(p.religionShares)) p.religionShares[k] = Math.round(p.religionShares[k] / total * 1000) / 1000;
    const main = majorityReligion(p);
    p.religion = main;
    // Religious influence travels through the realm and neighbouring provinces; strict faith and churches convert,
    // tolerance protects minorities and lowers tension.
    const tolerance = c.laws?.religious_tolerance || 'strict_faith';
    const policy = c.policies?.religion || 'established_faith';
    const strict = tolerance === 'strict_faith' || policy === 'established_faith';
    const education = c.institutions?.education || 25;
    const pull = (0.0005 + (c.religiousInfluenceBonus || 0) * 0.0004 + (education / 100) * 0.0014) * (strict ? 1.6 : 0.45);
    if (c.religion && (p.religionShares[c.religion] || 0) < 0.999) {
      const add = Math.min(pull, 0.006);
      p.religionShares[c.religion] = Math.min(1, (p.religionShares[c.religion] || 0) + add);
      let rest = 0;
      for (const k of Object.keys(p.religionShares)) if (k !== c.religion) rest += p.religionShares[k];
      if (rest > 0) for (const k of Object.keys(p.religionShares)) if (k !== c.religion) p.religionShares[k] = +(p.religionShares[k] * (1 - add) / rest * 1000).toFixed(3);
    }
    // Neighbouring religious communities exert a small pull.
    const geo = state.world?.provinces?.find(g => g.id === p.id) || state.world?.provinces?.[p.index];
    for (const ni of geo?.neighbors || []) {
      const q = state.world.provinces[ni] ? state.provinces[state.world.provinces[ni].id] : null;
      if (!q || q.religion === p.religion) continue;
      const qOwner = state.countries[q.owner];
      const qInfluence = (qOwner?.religiousInfluenceBonus || 0) * 0.00015 + 0.00025;
      if (qInfluence > 0 && (p.religionShares[q.religion] || 0) < 0.25) p.religionShares[q.religion] = Math.min(0.35, (p.religionShares[q.religion] || 0) + qInfluence * (tolerance === 'pluralist' ? 1.2 : 0.5));
      break;
    }
    p.religiousMinorityShare = Math.round(Object.entries(p.religionShares).reduce((n, [r, s]) => n + (r === p.religion ? 0 : s), 0) * 1000) / 10;
    // Integration and minority culture tension follow tolerance, autonomy and influence.
    const baseTension = p.culturalTension || 0;
    const toleranceEase = (tolerance === 'pluralist' ? 0.55 : tolerance === 'secular_court' ? 0.7 : 0.12) + ((p.culturalAutonomy || 0) / 100) * 0.35;
    p.culturalTension = clampNum(baseTension - baseTension * toleranceEase * 0.012 + p.religiousMinorityShare * 0.004 * (strict ? 1 : 0.2), 0, 100);
    // Cultural integration: schools, prosperity and influence slowly make a local culture share the realm's culture,
    // while autonomy and tolerance protect the old tongue. This takes decades, never one event.
    const diff = p.culture !== c.culture;
    if (diff) {
      const pullC = (0.00035 + (c.cultureInfluenceBonus || 0) * 0.0003 + education * 0.000012 + (c.policies?.culture === 'integration' ? 0.0008 : 0.00015)) * (1 - (p.culturalAutonomy || 0) / 140);
      const share = c.culture === p.culture ? 1 : 0;
      const add = Math.min(0.0025, Math.max(0, pullC));
      const curMinor = (p.minorities || []).find(m => m.culture === c.culture);
      if (curMinor) curMinor.share = clampNum((curMinor.share || 0) + add, 0, 0.7);
      else p.minorities = [...(p.minorities || []), { culture: c.culture, share: add }];
      p.culturalIntegration = clampNum((p.culturalIntegration || 0) + add, 0, 1);
      // If the realm culture becomes the largest group, the province changes its dominant culture gradually.
      const ownShare = 1 - (p.minorities || []).filter(m => m.culture !== p.culture).reduce((n, m) => n + (m.share || 0), 0);
      if (curMinor && curMinor.share > Math.max(0.5, ownShare)) {
        const old = p.culture;
        for (const m of p.minorities || []) if (m.culture === old) m.share = (m.share || 0) + Math.max(0, ownShare);
        p.minorities = (p.minorities || []).filter(m => m.culture !== c.culture && m.culture !== old);
        p.culture = c.culture;
        p.culturalTension = clampNum((p.culturalTension || 0) + 4, 0, 100);
        addProvinceHistory(state, p, 'society', `${p.name} gradually adopted the culture of ${c.name}.`, { key: 'province.cultureShifted', vars: { province: p.name, country: c.name } });
      }
      void share;
    } else {
      p.culturalIntegration = clampNum((p.culturalIntegration || 0) + 0.002, 0, 1);
      // Minorities slowly assimilate when integration policy and schools are strong; autonomy slows it.
      for (const m of p.minorities || []) {
        if (m.culture === p.culture) continue;
        const ease = 1 - Math.min(0.85, (p.culturalAutonomy || 0) / 100);
        const rate = 0.0007 * (1 + (c.cultureInfluenceBonus || 0)) * (c.policies?.culture === 'integration' ? 1.8 : 0.8) * ease;
        m.share = Math.max(0, (m.share || 0) - rate);
      }
      p.minorities = (p.minorities || []).filter(m => m.share > 0.004 && m.culture !== p.culture);
    }
  }
}

// ---------------------------------------------------------------- international organisations
export function organizationDef(typeId) { return GS_ORGANIZATION_TYPES[typeId] || null; }
export function organizationOf(state, cid) { return (state.organizations || []).filter(o => o.members.includes(cid)); }
export function organizationsFor(state, cid) { return organizationOf(state, cid); }

function orgEligible(state, org, target) {
  if (!target || target.defeated || org.members.includes(target.id)) return false;
  if (org.members.some(m => areAtWar(state, m, target.id))) return false;
  const rel = getRelation(state, org.leader, target.id);
  const leader = state.countries[org.leader];
  if (rel < (org.type === 'economic_union' ? 25 : 5)) return false;
  if (org.type === 'cultural_association' && leader && target && !(leader.religion === target.religion || leader.culture === target.culture || rel >= 20)) return false;
  if (org.type === 'defensive_alliance' && leader && target && !(rel >= 15 || leader.ruler?.personalRelations?.[target.id] > 5)) return false;
  return true;
}

export function foundOrganization(state, c, typeId, silent = false) {
  const def = organizationDef(typeId);
  if (!c || !def) return { ok: false, reason: 'Unknown organisation type.' };
  if (organizationOf(state, c.id).some(o => o.type === typeId)) return { ok: false, reason: 'Your realm already belongs to an organisation of this kind.' };
  if (state.organizations.some(o => o.type === typeId && o.leader === c.id)) return { ok: false, reason: 'You already lead an organisation of this kind.' };
  const pl = priceLevel(state);
  const cost = { gold: Math.round((def.joinCost.gold || 0) * pl) };
  if ((c.treasury || 0) < cost.gold) return { ok: false, reason: 'Not enough gold to found this organisation.' };
  const candidates = Object.values(state.countries).filter(o => o.id !== c.id && !o.defeated)
    .map(o => ({ o, score: getRelation(state, c.id, o.id) + (c.ruler?.personalRelations?.[o.id] || 0) + (o.religion === c.religion ? 8 : 0) + (o.culture === c.culture ? 5 : 0) + (o.ruler?.ambitionId === 'merchant' && typeId === 'trade_league' ? 12 : 0) + (o.ruler?.ambitionId === 'unifier' && typeId === 'defensive_alliance' ? 10 : 0) }))
    .sort((a, b) => b.score - a.score);
  const org = { id: 'O' + state.nextId.org++, type: typeId, leader: c.id, members: [c.id], foundedYear: state.date.year, foundedDay: state.dayCount, cohesion: 70, active: false, invited: [], history: [] };
  for (const { o } of candidates) {
    if (org.members.length >= Math.max(4, def.minMembers)) break;
    if (!orgEligible(state, org, o)) continue;
    if (org.members.length >= 2 && getRelation(state, c.id, o.id) < -5) continue;
    org.members.push(o.id);
  }
  if (org.members.length < def.minMembers) return { ok: false, reason: `This organisation needs at least ${def.minMembers} willing realms.` };
  c.treasury -= cost.gold;
  org.active = true;
  state.organizations.push(org);
  addHistory(state, { type: 'diplomacy', countryId: c.id, text: `${c.name} founded the ${def.name} with ${org.members.length - 1} partners.`, importance: 4, key: 'history.organizationFounded', vars: { country: c.name, organization: def.name, members: org.members.length } });
  if (!silent && isHumanSeat(state, c.id)) notify(state, c.id, 'good', `${def.name} founded.`, { key: 'notify.organizationFounded', vars: { organization: def.name } });
  return { ok: true, organization: org, cost };
}

export function joinOrganization(state, c, orgId, silent = false) {
  const org = (state.organizations || []).find(o => o.id === orgId);
  if (!c || !org) return { ok: false, reason: 'Organisation not found.' };
  if (org.members.includes(c.id)) return { ok: false, reason: 'Your realm is already a member.' };
  const def = organizationDef(org.type);
  if (!def || !org.active) return { ok: false, reason: 'That organisation is not active.' };
  if (org.members.some(m => areAtWar(state, m, c.id))) return { ok: false, reason: 'You are at war with a member realm.' };
  const leader = state.countries[org.leader];
  if (!leader || getRelation(state, leader.id, c.id) < 5) return { ok: false, reason: 'The organisation declines your request.' };
  const pl = priceLevel(state);
  const cost = { gold: Math.round((def.joinCost.gold || 0) * pl) };
  if ((c.treasury || 0) < cost.gold) return { ok: false, reason: 'Not enough gold for the entry fee.' };
  c.treasury -= cost.gold;
  org.members.push(c.id);
  org.invited = (org.invited || []).filter(id => id !== c.id);
  org.history.push({ year: state.date.year, event: 'joined', country: c.id });
  addHistory(state, { type: 'diplomacy', countryId: c.id, text: `${c.name} joined the ${def.name}.`, importance: 3, key: 'history.organizationJoined', vars: { country: c.name, organization: def.name } });
  if (!silent && isHumanSeat(state, c.id)) notify(state, c.id, 'good', `Joined the ${def.name}.`, { key: 'notify.organizationJoined', vars: { organization: def.name } });
  return { ok: true, organization: org, cost };
}

export function leaveOrganization(state, c, orgId) {
  const org = (state.organizations || []).find(o => o.id === orgId);
  if (!c || !org) return { ok: false, reason: 'Organisation not found.' };
  if (!org.members.includes(c.id)) return { ok: false, reason: 'Your realm is not a member.' };
  const def = organizationDef(org.type);
  org.members = org.members.filter(id => id !== c.id);
  org.cohesion = clampNum(org.cohesion - 15, 0, 100);
  if (org.leader === c.id) {
    if (org.members.length >= (def?.minMembers || 2)) { org.leader = org.members[0]; addHistory(state, { type: 'diplomacy', text: `${def?.name || 'Organisation'}: leadership passed to ${state.countries[org.leader]?.name}.`, importance: 2, key: 'history.organizationLeader', vars: { organization: def?.name || 'Organisation', country: state.countries[org.leader]?.name } }); }
    else org.active = false;
  }
  if (org.members.length < (def?.minMembers || 2)) org.active = false;
  addHistory(state, { type: 'diplomacy', countryId: c.id, text: `${c.name} left the ${def?.name || 'organisation'}.`, importance: 2, key: 'history.organizationLeft', vars: { country: c.name, organization: def?.name || 'organisation' } });
  return { ok: true, organization: org };
}

export function processOrganizationsMonth(state) {
  const active = state.organizations || [];
  for (let i = active.length - 1; i >= 0; i--) {
    const org = active[i];
    const def = organizationDef(org.type);
    if (!def) { active.splice(i, 1); continue; }
    org.members = org.members.filter(m => state.countries[m] && !state.countries[m].defeated);
    if (org.members.length < def.minMembers || !org.members.includes(org.leader)) {
      if (org.members.length >= def.minMembers && !org.members.includes(org.leader)) org.leader = org.members[0];
      else { org.active = false; active.splice(i, 1); addHistory(state, { type: 'diplomacy', text: `The ${def.name} dissolved after losing its members.`, importance: 2, key: 'history.organizationDissolved', vars: { organization: def.name } }); continue; }
    }
    org.active = true;
    // Membership costs are paid from the treasury. A member that cannot pay loses the benefits until it pays.
    let warringMembers = 0;
    for (let a = 0; a < org.members.length; a++) for (let b = a + 1; b < org.members.length; b++) if (areAtWar(state, org.members[a], org.members[b])) warringMembers++;
    if (warringMembers) org.cohesion = clampNum(org.cohesion - 6 * warringMembers, 0, 100);
    else org.cohesion = clampNum(org.cohesion + 1.2, 0, 100);
    if (org.cohesion <= 0) {
      addHistory(state, { type: 'diplomacy', text: `The ${def.name} broke apart as members turned on each other.`, importance: 3, key: 'history.organizationDissolved', vars: { organization: def.name } });
      for (const m of org.members) { const cc = state.countries[m]; if (cc) notify(state, m, 'warn', `The ${def.name} has dissolved.`, { key: 'notify.organizationDissolved', vars: { organization: def.name } }); }
      active.splice(i, 1);
      continue;
    }
    const fee = Math.round((def.upkeep?.gold || 1.5) * priceLevel(state) * 10) / 10;
    for (const mid of org.members) {
      const m = state.countries[mid];
      if (!m) continue;
      if (m.treasury >= fee) { m.treasury -= fee; m.orgDuesPaidDay = state.dayCount; }
      else { m.orgDuesMissed = (m.orgDuesMissed || 0) + 1; }
    }
    // Defensive alliance: members are called to defend an attacked member (real war entry, no free troops).
    if (org.type === 'defensive_alliance') {
      for (const w of state.wars) {
        if (w.ended) continue;
        for (const defender of org.members) {
          if (!w.defenders.includes(defender)) continue;
          for (const helper of org.members) {
            if (helper === defender || w.attackers.includes(helper) || w.defenders.includes(helper)) continue;
            if (helper === org.leader ? false : false) continue;
            // The helper answers if it has a field army and is not already at war with every attacker.
            const hasArmy = state.armies.some(a => a.country === helper && a.strength > 0.5);
            if (!hasArmy) continue;
            w.defenders.push(helper);
            addHistory(state, { type: 'military', countryId: helper, text: `${state.countries[helper].name} answered the defensive alliance call of ${state.countries[defender].name}.`, importance: 3, key: 'history.organizationDefence', vars: { country: state.countries[helper].name, ally: state.countries[defender].name, organization: def.name } });
            if (isHumanSeat(state, helper)) notify(state, helper, 'warn', `${def.name}: you joined the defence of ${state.countries[defender].name}.`, { key: 'notify.organizationDefence', vars: { ally: state.countries[defender].name, organization: def.name } });
          }
        }
      }
    }
    // Permanent congress and cultural association slowly improve relations between members; economic unions and
    // trade leagues smooth trade through the modifier system.
    if (org.type === 'permanent_congress' || org.type === 'cultural_association') {
      for (let a = 0; a < org.members.length; a++) for (let b = a + 1; b < org.members.length; b++) {
        const k = pairKey(org.members[a], org.members[b]);
        if (state.diplomacy.relations[k] !== undefined) state.diplomacy.relations[k] = clampNum(state.diplomacy.relations[k] + 0.15, -100, 100);
      }
    }
  }
}

// Saves, rebel realms and test fixtures can lack 2.0.0 containers. Fill them lazily without overwriting real data.
function ensureEmpireFields(state, c) {
  if (!c) return;
  state.trade = state.trade || {};
  state.trade.embargoes = state.trade.embargoes || [];
  state.trade.tariffHistory = state.trade.tariffHistory || [];
  state.organizations = state.organizations || [];
  state.nextId = state.nextId || {};
  if (!state.nextId.org) state.nextId.org = 1;
  if (!c.reforms || typeof c.reforms !== 'object') c.reforms = { active: {}, history: [] };
  c.reforms.active = c.reforms.active || {};
  c.reforms.history = Array.isArray(c.reforms.history) ? c.reforms.history : [];
  if (!c.claims) c.claims = [];
  if (!c.council || typeof c.council !== 'object') c.council = { support: {}, deadlock: 0, lastSessionDay: -999 };
  if (!c.factions || typeof c.factions !== 'object') c.factions = {};
  if (!c.movements || typeof c.movements !== 'object') c.movements = {};
  if (!c.tradePolicy || typeof c.tradePolicy !== 'object') c.tradePolicy = { tariff: 1 };
  if (!c.industrialization || typeof c.industrialization !== 'object') c.industrialization = { level: 0, factories: 0, coalMines: 0, steelworks: 0, railroads: 0, coalOutput: 0, steelOutput: 0, pollution: 0, inequality: 0, workforceShare: 0, unrest: 0 };
  if (!c.civStage || !GS_CIV_STAGE_BY_ID[c.civStage]) { c.civStage = initialStageFor(c); c.civStageSince = state.date?.year || 0; }
  if (!c.institutions) c.institutions = {};
  if (!c.civProgress) c.civProgress = {};
  if (!Number.isFinite(c.movementPressure)) c.movementPressure = 0;
  if (!Number.isFinite(c.cultureInfluenceBonus)) c.cultureInfluenceBonus = 0;
  if (!Number.isFinite(c.religiousInfluenceBonus)) c.religiousInfluenceBonus = 0;
  if (!Number.isFinite(c.reformCooldownDay)) c.reformCooldownDay = -999;
}

// ---------------------------------------------------------------- monthly pass
export function processEmpiresMonth(state) {
  const provinces = Object.values(state.provinces || {});
  let moveSum = 0, moveN = 0;
  for (const c of Object.values(state.countries || {})) {
    if (c.defeated) continue;
    ensureEmpireFields(state, c);
    const owned = countryProvinces(state, c.id).filter(p => p.controller === c.id);
    processCultureReligionMonth(state, c, provinces);
    // 2.0.0: every province updates its real industrial level, pollution, inequality, professions and wealth each month.
    for (const p of owned) {
      const b = p.buildings || {};
      p.industrialization = provinceIndustrialization(p);
      const pollTarget = clampNum((b.factory || 0) * 9 + (b.coal_mine || 0) * 5 + (b.steelworks || 0) * 8 + (b.railroad || 0) * 1.5 + (p.industrialization / 100) * 6, 0, 100);
      p.pollution = clampNum((p.pollution || 0) + (pollTarget - (p.pollution || 0)) * 0.1, 0, 100);
      const ineqTarget = clampNum(18 + (p.industrialization / 100) * 34 + (p.unemployment || 0.06) * 24 - (b.school || 0) * 2 - (b.hospital || 0) * 3 + (p.culturalTension || 0) * 0.08, 0, 100);
      p.inequality = clampNum((p.inequality ?? 20) + (ineqTarget - (p.inequality ?? 20)) * 0.06, 0, 100);
      p.professions = professionCounts(state, p);
      p.populationDensity = densityOf(state, p);
      p.regionalWealth = clampNum((p.livingStandard ?? 45) * 0.65 + (p.economy || 1) * 8 + (p.investment || 0) * 3 + (p.industrialization || 0) * 0.12, 0, 100);
    }
    const ind = updateIndustrialSummary(state, c);
    // Pollution and inequality have real costs: unrest, population health and worker movements.
    if (ind.pollution > 20 || ind.inequality > 45) {
      const hit = Math.min(0.6, (ind.pollution * GS_INDUSTRY.unrestPerPollution + Math.max(0, ind.inequality - 45) * 0.01) * 0.1);
      c.unrest = clampNum((c.unrest || 0) + hit, 0, 100);
    }
    updateFactionsAndCouncil(state, c);
    // Council and rulers shape legitimacy slowly.
    const council = GS_COUNCILS[c.government];
    if (council) {
      const sup = c.council?.supportAvg ?? 45;
      const legitDrift = (sup - 45) * 0.006 + (c.government === 'republic' ? 0.02 : 0) - (c.crisis?.pressure || 0) * 0.002;
      c.legitimacy = clampNum((c.legitimacy || 58) + legitDrift, 0, 100);
    }
    updateRulerAndClaims(state, c);
    updatePoliticalMovements(state, c);
    moveSum += c.movementPressure || 0; moveN++;
    // AI realms answer dangerous movements with real concessions or force and adopt reforms by personality.
    const isAI = state.observer || !isHumanSeat(state, c.id);
    if (isAI) {
      if ((c.movementPressure || 0) >= 45 && c.treasury > 140 && state.dayCount - (c.lastMovementAnswerDay ?? -999) > 150) {
        const top = Object.entries(c.movements || {}).sort((a, b) => b[1].strength - a[1].strength)[0];
        if (top && top[1].strength >= 40) {
          const repress = ['militaristic', 'expansionist', 'absolute_monarchy'].includes(c.personality) || c.government === 'absolute_monarchy' || c.council?.supportAvg < 35;
          const res = addressMovement(state, c, top[0], repress ? 'repress' : 'concede');
          if (res.ok) c.lastMovementAnswerDay = state.dayCount;
        }
      }
      aiConsiderReform(state, c);
      aiConsiderIndustry(state, c, owned);
    }
    updateCivilizationStage(state, c);
  }
  processOrganizationsMonth(state);
  state.empireSummary = { movementPressureAvg: moveN ? Math.round((moveSum / moveN) * 10) / 10 : 0, organizations: state.organizations.length };
  return state.empireSummary;
}

// AI reform choice: real costs and requirements, no bonuses.
function aiConsiderReform(state, c) {
  if (state.dayCount - (c.reformCooldownDay ?? -999) < 240) return;
  if (state.dayCount % 19 !== 0) return;
  if ((c.treasury || 0) < 120) return;
  const tier = civStageIndex(c);
  const order = c.personality === 'militaristic' || c.personality === 'expansionist' ? ['military', 'administrative', 'economic', 'government', 'legal', 'infrastructure', 'educational', 'agricultural', 'religious']
    : c.personality === 'economic' || c.personality === 'industrial' || c.personality === 'naval' ? ['economic', 'infrastructure', 'educational', 'legal', 'administrative', 'government', 'military', 'agricultural', 'religious']
    : c.personality === 'traditionalist' ? ['religious', 'agricultural', 'government', 'legal', 'administrative', 'military', 'economic', 'infrastructure', 'educational']
    : ['administrative', 'legal', 'educational', 'government', 'economic', 'infrastructure', 'agricultural', 'military', 'religious'];
  for (const cat of order) {
    const cur = c.reforms?.active?.[cat];
    const options = GS_REFORMS.filter(r => r.category === cat && r.id !== cur && (r.needs?.stageTier || 0) <= tier && reformAvailable(state, c, r).ok);
    if (!options.length) continue;
    // Prefer a reform that does not badly hurt the strongest estate.
    options.sort((a, b) => {
      const score = (r) => -Object.entries(r.estates || {}).reduce((sum, [k, v]) => sum + (v < 0 ? Math.abs(v) * ((c.estates?.[k]?.influence || 20) / 100) : -v * 0.2), 0) + (r.needs?.stageTier || 0) * 0.5;
      return score(b) - score(a);
    });
    const res = enactReform(state, c, options[0].id);
    if (res.ok) break;
  }
}

// AI industrial building: spends the same resources as a player and queues the same construction projects.
function canAffordEmpire(c, cost) {
  for (const [k, v] of Object.entries(cost)) {
    if (k === 'gold') { if ((c.treasury || 0) < v) return false; }
    else if ((c.resources?.[k] || 0) < v) return false;
  }
  return true;
}
function payEmpire(c, cost) {
  for (const [k, v] of Object.entries(cost)) {
    if (k === 'gold') c.treasury -= v; else c.resources[k] = Math.max(0, (c.resources[k] || 0) - v);
  }
}
function aiConsiderIndustry(state, c, owned) {
  if (!owned.length) return;
  if (state.dayCount - (c.lastIndustryBuildDay ?? -999) < 150) return;
  if (c.construction && c.construction.length >= 3) return;
  const tier = civStageIndex(c);
  const hasTech = !!(c.techs?.coal_steam_engines || c.techs?.coke_bloomeries || c.techs?.textile_mills || c.techs?.watermills || c.techs?.mechanized_agriculture || c.techs?.blast_forges);
  if (tier < 2 || !hasTech) return;
  if ((c.treasury || 0) < 165) return;
  const pl = priceLevel(state);
  const candidates = [];
  for (const p of owned) {
    const b = p.buildings || {};
    if ((b.coal_mine || 0) < 3 && (p.coalPotential || 0) > 0.45 && (p.population || 0) > 10000) candidates.push({ p, type: 'coal_mine', score: 3 + (p.coalPotential || 0) });
    if ((b.factory || 0) < 3 && (b.workshop || 0) >= 1 && (p.population || 0) > 16000 && (p.infrastructure || 1) >= 1.1) candidates.push({ p, type: 'factory', score: 4 + (p.population || 0) / 50000 + (p.indPotential || 0) });
    if ((b.steelworks || 0) < 2 && (b.factory || 0) >= 1 && (b.coal_mine || 0) >= 1) candidates.push({ p, type: 'steelworks', score: 4 + (p.indPotential || 0) });
    if ((b.railroad || 0) < 3 && (b.road || 0) >= 1 && (p.development || 2) >= 3 && (p.population || 0) > 20000) candidates.push({ p, type: 'railroad', score: 5 + (p.development || 2) * 0.4 });
  }
  candidates.sort((a, b) => b.score - a.score);
  for (const pick of candidates.slice(0, 3)) {
    const def = GS_BUILDING_BY_ID[pick.type];
    if (!def) continue;
    const cost = {};
    for (const [k, v] of Object.entries(def.cost || {})) cost[k] = k === 'gold' ? Math.round(v * pl) : v;
    if (!canAffordEmpire(c, cost)) continue;
    if (!c.construction) c.construction = [];
    payEmpire(c, cost);
    const id = state.nextId.construct ? state.nextId.construct++ : (state.nextId.construct = 2) - 1;
    c.construction.push({ id, provinceId: pick.p.id, type: def.id, progress: 0, days: def.days, priority: 1, cost, started: `${state.date.year}-${String(state.date.month).padStart(2, '0')}-${String(state.date.day).padStart(2, '0')}` });
    c.lastIndustryBuildDay = state.dayCount;
    break;
  }
}

// Called after politics each month so culture and religion influence formulas include the 2.0.0 bonuses.
export function processEmpiresLateMonth(state) {
  for (const c of Object.values(state.countries || {})) {
    if (c.defeated) continue;
    c.cultureInfluence = Math.round(clampNum((c.cultureInfluence || 0) + (c.cultureInfluenceBonus || 0) * 4, 0, 200) * 10) / 10;
    c.religiousInfluence = Math.round(clampNum((c.religiousInfluence || 0) + (c.religiousInfluenceBonus || 0) * 4, 0, 200) * 10) / 10;
  }
}

// Summary helpers for UI and AI.
export function realmEmpireSummary(state, c) {
  const provs = countryProvinces(state, c.id);
  const pop = provs.reduce((s, p) => s + p.population, 0);
  const professions = {};
  for (const id of GS_PROFESSION_IDS) professions[id] = 0;
  for (const p of provs) for (const id of GS_PROFESSION_IDS) professions[id] += p.professions?.[id] || 0;
  const ind = industrySummary(c);
  const councilDef = GS_COUNCILS[c.government] || GS_COUNCILS.feudal_monarchy;
  return {
    stage: civStageOf(c), stageIndex: civStageIndex(c), institutions: c.institutions || {}, progress: c.civProgress || {},
    professions, population: pop, industry: ind, council: councilDef, councilSupport: c.council?.supportAvg ?? 0,
    movementPressure: c.movementPressure || 0, reforms: c.reforms?.active || {}, organizations: organizationOf(state, c.id),
    ambition: rulerAmbition(c), claims: c.claims || [], tariff: tariffDef(c.tradePolicy?.tariff ?? 1),
  };
}

export function provinceIdentitySummary(state, p) {
  if (!p) return null;
  const region = GS_REGIONS[p.regionId] || { name: p.regionId || '', desc: '' };
  return {
    region, regionName: region.name, language: GS_LANGUAGES[p.language] || { name: p.language || '' },
    tradition: GS_TRADITIONS[p.tradition] || { name: p.tradition || '', desc: '' },
    density: densityOf(state, p), agPotential: p.agPotential || 1, indPotential: p.indPotential || 0.5,
    strategicImportance: p.strategicImportance || p.strategicValue || 2, regionalWealth: p.regionalWealth || 50,
    religionShares: p.religionShares || {}, religionMinorityShare: p.religiousMinorityShare || 0,
    pollution: p.pollution || 0, inequality: p.inequality || 0, industrialization: p.industrialization || 0,
    professions: p.professions || {},
  };
}

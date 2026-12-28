// Grand Strategy state, calendar, deterministic RNG, scenario setup and shared derived-value helpers.
import { GS_COUNTRIES, GS_COUNTRY_BY_ID, GS_PROVINCE_SEEDS, GS_PROVINCE_BY_ID, GS_NAMES } from './data_countries.js';
import { t } from '../i18n.js';
import {
  GS_TECH_BY_ID, GS_GOVERNMENTS, GS_ESTATES, GS_ESTATE_KEYS, GS_LAWS, GS_LAW_BY_ID, GS_TRAITS, GS_ADVISOR_ROLES,
  GS_ADVISOR_TRAITS, GS_FOCUSES, GS_EVENTS, GS_DOCTRINES, GS_AI_DIFFICULTIES,
} from './data_politics.js';
import {
  GS_RESOURCES, GS_RESOURCE_IDS, GS_BUILDINGS, GS_BUILDING_BY_ID, GS_TEMPLATES, GS_TEMPLATE_BY_ID, GS_GENERAL_TRAITS,
  GS_ADMIRAL_TRAITS, GS_SCENARIO_BY_ID, GS_SCENARIOS, GS_POLICIES, GS_TERRAINS, GS_PROJECTS, GS_WONDER_BY_ID, GS_GOLDEN_AGE_BY_ID,
} from './data_world.js';
import { getWorld, GRID_W, GRID_H, lonToGrid } from './worldmap.js';
import { GS_CITY_IDENTITIES } from './data_history.js';
import { GS_CIV_STAGE_BY_ID, GS_COUNCILS, GS_REFORM_BY_ID, GS_ORGANIZATION_TYPES, GS_TARIFF_BY_ID } from './data_empires.js';
import { initializeEmpires, professionOutput } from './empires.js';

export const GS_SCHEMA = 8;
export const GS_GAME_VERSION = '4.0.0';
export const FACTIONS = GS_ESTATE_KEYS;
export const SEASONS = ['Winter', 'Spring', 'Summer', 'Autumn'];

// ------------------------------------------------------------------ calendar
export function parseDate(s) { const [y, m, d] = String(s).split('-').map(Number); return { year: y, month: m, day: d }; }
export const GS_MONTH_KEYS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// ------------------------------------------------------------------ multiplayer seats
// A shared campaign stores its human seats in the deterministic state. Single-player keeps multiplayer = null.
export function isMultiplayer(state) { return !!(state && state.multiplayer && state.multiplayer.enabled); }
export function isHumanSeat(state, cid) {
  if (cid == null || !state) return false;
  if (isMultiplayer(state)) return !!(state.multiplayer.seats && state.multiplayer.seats[cid]);
  return !state.observer && state.playerId === cid;
}
export function humanSeatIds(state) {
  if (isMultiplayer(state)) return Object.keys(state.multiplayer.seats || {});
  return (!state.observer && state.playerId) ? [state.playerId] : [];
}
export function isHostSeat(state, cid) {
  if (!state || cid == null) return false;
  if (isMultiplayer(state)) return cid === (state.multiplayer.hostCountry || state.playerId) && !!(state.multiplayer.seats && state.multiplayer.seats[cid]);
  return !state.observer && state.playerId === cid;
}
export function formatDate(date) {
  const key = GS_MONTH_KEYS[(Number(date.month) || 1) - 1] || GS_MONTH_KEYS[0];
  return `${date.day} ${t(key)} ${date.year}`;
}
export function normalizeDifficulty(value) {
  const id = typeof value === 'string' ? value.toLowerCase() : '';
  return GS_AI_DIFFICULTIES[id] ? id : 'standard';
}
export function dateKey(date) { return `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`; }
export function daysInMonth(year, month) {
  if (month === 2) return (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}
export function advanceDate(date, days = 1) {
  for (let i = 0; i < days; i++) {
    date.day++;
    if (date.day > daysInMonth(date.year, date.month)) { date.day = 1; date.month++; }
    if (date.month > 12) { date.month = 1; date.year++; }
  }
  return date;
}
export function compareDates(a, b) {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}
export function seasonOf(date) {
  if (date.month === 12 || date.month <= 2) return 'Winter';
  if (date.month <= 5) return 'Spring';
  if (date.month <= 8) return 'Summer';
  return 'Autumn';
}
export function seasonIndex(date) { return SEASONS.indexOf(seasonOf(date)); }
// Climate zones and seasonal temperatures derive from latitude and the existing deterministic weather.
export function climateZone(lat = 50, lon = 10) {
  const la = Number(lat) || 50, lo = Number(lon) || 10;
  if (la >= 63) return 'Subarctic';
  if (la >= 56 || (lo > 30 && la >= 53)) return 'Cool Temperate';
  if (la >= 45) return lo > 24 ? 'Continental' : 'Temperate';
  return 'Mediterranean';
}
export function provinceClimate(state, lat = 50, lon = 10, season = seasonIndex(state.date)) {
  const zone = climateZone(lat, lon);
  const base = [1, 11, 22, 13][season] + ({ Subarctic: -10, 'Cool Temperate': -3, Temperate: 1, Continental: -2, Mediterranean: 6 }[zone] ?? 0);
  const weather = provinceWeather(state, lat, lon, season);
  const adjust = { Snow: -4, Cold: -2, Rain: -2, Fog: -1, Heat: 4, Drought: 5, Storms: -2, Clear: 0 }[weather] ?? 0;
  return { zone, weather, temperature: Math.round(base + adjust) };
}
export function eraOf(year) {
  if (year < 1000) return 'Age of Old Empires';
  if (year < 1080) return 'Age of Fractured Crowns';
  if (year < 1160) return 'Age of Chivalry';
  if (year < 1250) return 'Age of Rival Crowns';
  if (year < 1350) return 'Late Feudal Age';
  return 'Age of New Realms';
}

// ------------------------------------------------------------------ deterministic RNG stored in the state
export function nextRandom(state) {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function randInt(state, min, max) { return min + Math.floor(nextRandom(state) * (max - min + 1)); }
export function pick(state, arr) { return arr[Math.floor(nextRandom(state) * arr.length) % arr.length]; }
export function chance(state, p) { return nextRandom(state) < p; }
export function hashStr(s, seed = 1) {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 2654435761) >>> 0;
  return h;
}

// ------------------------------------------------------------------ helpers
export function getCountry(state, id) { return state.countries[id] || null; }
export function getProvince(state, id) { return state.provinces[id] || null; }
export function countryProvinceIds(state, cid) { return Object.keys(state.provinces).filter(id => state.provinces[id].owner === cid); }
export function countryProvinces(state, cid) { return countryProvinceIds(state, cid).map(id => state.provinces[id]); }
export function controlledProvinces(state, cid) { return Object.values(state.provinces).filter(p => p.controller === cid); }
export function areAtWar(state, a, b) {
  if (a === b) return false;
  return state.wars.some(w => !w.ended && ((w.attackers.includes(a) && w.defenders.includes(b)) || (w.attackers.includes(b) && w.defenders.includes(a))));
}
export function warBetween(state, a, b) { return state.wars.find(w => !w.ended && ((w.attackers.includes(a) && w.defenders.includes(b)) || (w.attackers.includes(b) && w.defenders.includes(a)))) || null; }
export function getRelation(state, a, b) {
  if (a === b) return 100;
  return state.diplomacy.relations[pairKey(a, b)] ?? 0;
}
export function pairKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
export function getTreaty(state, type, a, b) {
  return state.diplomacy.treaties.find(t => t.type === type && ((t.a === a && t.b === b) || (t.a === b && t.b === a))) || null;
}
export function hasTreaty(state, type, a, b) { return !!getTreaty(state, type, a, b); }
export function haveMilitaryAccess(state, a, b) {
  if (a === b || areAtWar(state, a, b)) return a === b;
  if (hasTreaty(state, 'military_access', a, b)) return true;
  const ally = state.diplomacy.treaties.some(t => (t.type === 'alliance' || t.type === 'federation') && ((t.a === a && t.b === b) || (t.a === b && t.b === a)));
  return ally;
}
export function getEstate(country, k) { return country.estates[k] || { influence: 0, loyalty: 50, wealth: 0 }; }
export function getActiveAdvisors(country) {
  return GS_ADVISOR_ROLES.map(r => country.court && country.court.active ? country.court.active[r.id] : null).filter(Boolean);
}
export function currentLawEffects(country) {
  const out = {};
  for (const cat of GS_LAWS) {
    const optId = country.laws[cat.id];
    const opt = cat.options.find(o => o.id === optId) || cat.options[0];
    for (const [k, v] of Object.entries(opt.effects || {})) out[k] = (out[k] || 0) + v;
  }
  return out;
}
export function addEstateLoyalty(country, changes = {}) {
  for (const [k, v] of Object.entries(changes || {})) {
    if (!country.estates[k] || k === 'crown') continue;
    country.estates[k].loyalty = clampNum(country.estates[k].loyalty + v, 0, 100);
  }
}
export function clampNum(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

// Derived society figures used by province and population panels. They come from stored province data, not guesses.
export function provinceWorkforce(p) {
  if (!p) return { workforce: 0, employed: 0, unemployed: 0, education: 0, urban: 0, rural: 0 };
  const pop = Math.max(0, Number(p.population) || 0);
  const urbanShare = Math.max(0, Math.min(1, Number(p.urbanShare) || 0));
  const unemployment = Math.max(0, Math.min(0.6, Number(p.unemployment) || 0));
  const literacy = Math.max(0, Math.min(1, Number(p.literacy) || 0));
  const b = p.buildings || {};
  const workforce = Math.round(pop * (0.32 + urbanShare * 0.25));
  const employed = Math.round(workforce * (1 - unemployment));
  const education = Math.round(Math.max(0, Math.min(1, 0.12 + literacy * 0.72 + (b.school || 0) * 0.025 + (b.university || 0) * 0.05)) * 100);
  return { workforce, employed, unemployed: Math.max(0, workforce - employed), education, urban: Math.round(pop * urbanShare), rural: Math.round(pop * (1 - urbanShare)) };
}

// Every province keeps a short local chronicle: founding, buildings, development, occupation and ownership changes.
export function addProvinceHistory(state, p, type, text, extra = {}) {
  if (!p) return null;
  if (!Array.isArray(p.history)) p.history = [];
  const { key, vars, ...rest } = extra || {};
  const item = { day: state?.dayCount || 0, date: formatDate(state?.date || { day: 1, month: 1, year: 1066 }), year: state?.date?.year || 0, type, text, ...rest };
  if (key) { item.key = key; item.vars = vars || {}; }
  p.history.push(item);
  if (p.history.length > 30) p.history.splice(0, p.history.length - 30);
  return item;
}
// Render a stored history or notification entry in the current language. New entries carry key+vars; old plain text falls back to t(text).
export function entryText(entry) {
  if (!entry) return '';
  if (entry.key) {
    const vals = {};
    for (const [k, v] of Object.entries(entry.vars || {})) vals[k] = typeof v === 'string' ? t(v) : v;
    return t(entry.key, vals);
  }
  return t(entry.text || '');
}

// ------------------------------------------------------------------ 1.8.0 helpers: cities, capacity, inflation
// Big cities earn an identity from real population, urban life and buildings. Small settlements keep no special identity.
export function provinceCityIdentityId(p) {
  if (!p) return null;
  const b = p.buildings || {};
  const pop = Number(p.population) || 0;
  const urban = Number(p.urbanShare) || 0.14;
  if (pop < 42000 || urban < 0.19) return null;
  if (p.capital && pop >= 50000) return 'royal_capital';
  if ((b.university || 0) >= 1 || (b.school || 0) >= 2) return 'academic_city';
  if (p.port && (b.port || 0) >= 2) return 'harbour_city';
  if ((b.market || 0) >= 2 || (b.exchange || 0) >= 1 || (b.town_hall || 0) >= 2) return 'market_city';
  if ((b.workshop || 0) >= 2) return 'industrial_city';
  if ((b.church || 0) >= 2) return 'pilgrimage_city';
  if ((b.fort || 0) >= 2) return 'fortress_city';
  return 'market_city';
}
export function settlementTierOf(p) {
  const pop = Number(p?.population) || 0;
  if (pop >= 95000) return 4;
  if (pop >= 62000) return 3;
  if (pop >= 42000) return 2;
  return 1;
}
// Carrying capacity: land, farming, public works and trade can only feed so many people in one province.
// Growth slows down near this limit, so long simulations do not grow without bound.
export function provinceCarryingCapacity(state, p) {
  const def = GS_PROVINCE_BY_ID[p.id] || {};
  const ter = GS_TERRAINS[def.terrain] || GS_TERRAINS.plains;
  const owner = state?.countries?.[p.owner];
  const mods = owner ? effectiveModifiers(state, p.owner) : {};
  const b = p.buildings || {};
  const hub = provinceTradeHubLevel(p);
  const base = 34000 + (p.agriculture || 1) * 26000 * (ter.food || 1) + (p.development || 2) * 4200 + (b.farm || 0) * 6500 + (b.granary || 0) * 5200 + (b.warehouse || 0) * 2600 + hub * 2400 + (b.market || 0) * 1400 + (p.terrain === 'coast' ? 4000 : 0);
  const climate = p.climate === 'Mediterranean' ? 1.08 : p.climate === 'Subarctic' ? 0.82 : p.climate === 'Cool Temperate' ? 0.94 : 1;
  return Math.round(base * climate * (1 + Math.min(0.35, mods.popGrowth || 0) + (p.localMods?.foodMult || 0)));
}
// Price level: 100 = pre-inflation baseline. Costs and upkeep rise with it; fixed incomes rise more slowly.
export function priceLevel(state) {
  const idx = Number(state?.inflation?.index);
  return Math.max(1, Math.min(3.5, (Number.isFinite(idx) && idx > 0 ? idx : 100) / 100));
}
export function provinceCultureShare(p, culture) {
  if (!p) return 0;
  if (p.culture === culture) {
    let share = 1;
    for (const m of p.minorities || []) share -= (m.share || 0);
    return Math.max(0.35, share);
  }
  const m = (p.minorities || []).find(x => x.culture === culture);
  return m ? Math.max(0, m.share || 0) : 0;
}

// ------------------------------------------------------------------ province identity, trade hubs and regional integration
export function provinceSpecialization(p) {
  const b = p.buildings || {};
  if ((b.factory || 0) >= 1 || (b.steelworks || 0) >= 1 || (b.coal_mine || 0) >= 2) return 'industry';
  if ((b.exchange || 0) >= 1 || (b.market || 0) >= 2) return 'trade';
  if ((b.port || 0) >= 2 || (p.port && (b.port || 0) >= 1 && ((b.market || 0) >= 1 || p.resource === 'salt'))) return 'maritime';
  if ((b.workshop || 0) >= 2) return 'crafts';
  if ((b.mine || 0) >= 2 || p.resource === 'iron' || p.resource === 'stone') return 'mining';
  if (p.resource === 'timber' || p.terrain === 'forest' || (b.lumber || 0) >= 1) return 'timber';
  if (p.resource === 'horses') return 'pastoral';
  if (p.resource === 'grain' || (b.farm || 0) >= 2) return 'grain';
  if ((b.fort || 0) >= 2 || p.terrain === 'mountains') return 'frontier';
  if (p.terrain === 'coast') return 'maritime';
  if (p.terrain === 'hills') return 'mining';
  return 'grain';
}
export function provinceTradeHubPoints(p) {
  const b = p.buildings || {};
  let pts = (b.market || 0) * 1.0 + (b.exchange || 0) * 1.8 + (b.port || 0) * 0.6 + (b.road || 0) * 0.25 + (b.town_hall || 0) * 0.15 + (b.warehouse || 0) * 0.2;
  pts += Math.max(0, (p.urbanShare || 0.14) - 0.14) * 6 + Math.max(0, (p.economy || 1) - 1) * 0.6 + Math.max(0, (p.development || 2) - 2) * 0.2;
  return pts;
}
export function provinceTradeHubLevel(p) {
  const pts = provinceTradeHubPoints(p);
  if (pts >= 5.4) return 4;
  if (pts >= 3.8) return 3;
  if (pts >= 2.4) return 2;
  if (pts >= 1.2) return 1;
  return 0;
}
export function provinceLandmarks(p) {
  const out = [];
  const b = p.buildings || {};
  const hub = provinceTradeHubLevel(p);
  if (p.capital) out.push('royal_seat');
  if ((b.market || 0) >= 2 || hub >= 3) out.push('great_market');
  if ((b.port || 0) >= 2) out.push('great_harbour');
  if ((b.university || 0) >= 1) out.push('university');
  if ((b.fort || 0) >= 3) out.push('citadel');
  if ((b.church || 0) >= 2) out.push('pilgrimage_site');
  if ((b.road || 0) >= 3 && (p.infrastructure || 1) >= 3.2) out.push('crossroads');
  if ((b.workshop || 0) >= 3) out.push('industrial_quarter');
  if ((b.factory || 0) >= 2 || (b.factory || 0) + (b.steelworks || 0) >= 4) out.push('industrial_city');
  if ((b.railroad || 0) >= 1) out.push('railway_junction');
  if ((b.hospital || 0) >= 2) out.push('great_hospital');
  if ((b.exchange || 0) >= 1) out.push('merchant_exchange');
  if (p.wonder && GS_WONDER_BY_ID[p.wonder]) out.push(p.wonder);
  return out;
}
// Regional integration: a province draws strength from developed, peaceful neighbours of the same realm.
export function provinceIntegration(state, p) {
  if (!p || p.controller !== p.owner) return 0;
  const geo = state.world?.provinces?.find(g => g.id === p.id);
  if (!geo || !Array.isArray(geo.neighbors)) return 0;
  let sum = 0;
  for (const ni of geo.neighbors) {
    const g2 = state.world.provinces[ni];
    const q = g2 ? state.provinces[g2.id] : null;
    if (!q || q.owner !== p.owner || q.controller !== p.owner) continue;
    sum += 0.018 + Math.min(0.03, Math.max(0, (q.infrastructure || 1) - 1) * 0.008) + (q.buildings?.road || 0) * 0.004 + (q.buildings?.market || 0) * 0.004 + (q.buildings?.exchange || 0) * 0.012 + (q.buildings?.bridge || 0) * 0.006;
  }
  return Math.min(0.24, sum);
}

// Effective modifiers combine national ideas, government, laws, technology, active focus, advisors and events.
// Effective modifiers are read very often (daily upkeep, AI planning, panels). The cache key covers every input
// that can change the result, so repeated reads stay cheap while returned values are always current.
const MOD_CACHE = new WeakMap();
const PROV_LIST = new WeakMap();
function provinceListOf(state) {
  let list = PROV_LIST.get(state);
  if (!list || list.length !== Object.keys(state.provinces || {}).length) { list = Object.values(state.provinces || {}); PROV_LIST.set(state, list); }
  return list;
}
function modifierSignature(state, c, cid) {
  const parts = [c.government || '', c.doctrine || '', (c.traits && c.traits[0]) || ''];
  if (c.traitDefs) for (const td of c.traitDefs) parts.push(td.id || td.name || '');
  const laws = c.laws || {}; for (const cat of GS_LAWS) parts.push(laws[cat.id] || '');
  parts.push(Object.keys(c.techs || {}).join(','));
  parts.push((c.focusDone || []).join(','));
  if (c.modifiers) for (const mod of c.modifiers) parts.push((mod.id || mod.label || '') + ':' + (mod.expiresDay || ''));
  if (c.court && c.court.active) for (const r of GS_ADVISOR_ROLES) { const a = c.court.active[r.id]; if (a) parts.push(r.id + ':' + (a.id || '') + ':' + (a.effectiveness || 0) + ':' + (a.effect || '')); }
  if (c.policies) for (const k in c.policies) parts.push(k + '=' + c.policies[k]);
  if (c.scenarioMods) for (const k in c.scenarioMods) parts.push(k + '=' + c.scenarioMods[k]);
  if (c.projects) for (const def of GS_PROJECTS) parts.push(def.id + ':' + (c.projects[def.id] || 0));
  const treaties = state.diplomacy && state.diplomacy.treaties;
  if (treaties) for (const tr of treaties) if (tr.a === cid || tr.b === cid) parts.push(tr.type + ':' + tr.a + ':' + tr.b);
  let lr = 0, la = 0, ln = 0, cityKey = '';
  for (const pr of provinceListOf(state)) {
    if (pr.controller !== cid) continue;
    const lm = pr.localMods;
    if (lm) { lr += lm.researchMult || 0; la += lm.adminMult || 0; ln += lm.navalCap || 0; }
    if (pr.identity) cityKey += pr.identity[0];
  }
  parts.push(lr.toFixed(4), la.toFixed(4), ln.toFixed(4), cityKey);
  const r = c.ruler;
  if (r) parts.push(String(r.adm || 4), String(r.dip || 4), String(r.mil || 4), r.alignment || '');
  if (c.regency) parts.push(String(c.regency.untilYear));
  if (c.budget) { const b = c.budget; parts.push(String(b.army ?? 1), String(b.works ?? 1), String(b.court ?? 1)); }
  parts.push(c.civStage || '');
  if (c.reforms?.active) for (const k of Object.keys(c.reforms.active).sort()) parts.push(k + ':' + c.reforms.active[k]);
  parts.push('tariff:' + (c.tradePolicy?.tariff ?? 1));
  parts.push('orgs:' + ((state.organizations || []).filter(o => o.active && o.members.includes(cid) && c.orgDuesPaidDay != null && (state.dayCount || 0) - c.orgDuesPaidDay <= 40).map(o => o.id + ':' + o.type + ':' + o.leader).join(',')));
  parts.push('wonders:' + (Array.isArray(c.wondersBuilt) ? c.wondersBuilt : []).join(','));
  parts.push('golden:' + (c.goldenAge ? c.goldenAge.type + ':' + c.goldenAge.endsDay + ':' + ((state.dayCount || 0) < c.goldenAge.endsDay ? '1' : '0') : ''));
  return parts.join('/');
}
export function effectiveModifiers(state, cid) {
  const c = getCountry(state, cid);
  if (!c) return {};
  let cache = MOD_CACHE.get(state);
  if (!cache) { cache = {}; MOD_CACHE.set(state, cache); }
  const sig = modifierSignature(state, c, cid);
  const hit = cache[cid];
  if (hit && hit.sig === sig) return hit.mods;
  const m = {
    foodMult: 0, taxMult: 0, tradeMult: 0, buildSpeed: 0, researchMult: 0, diploMult: 0, adminMult: 0, armyAtk: 0, armyDef: 0,
    orgMult: 0, supplyMult: 0, navalCap: 0, popGrowth: 0, devDiscount: 0, fortMult: 0, recruitment: 0, marchSpeed: 0,
    goldUpkeep: 0, goldUpkeepDown: 0, prestigePerTurn: 0, legitimacyPerTurn: 0, corruptionDown: 0, ironUp: 0, stability: 0,
    legitimacy: 0, unity: 0, cultureInfluence: 0, population: 0, prestige: 0,
    production: 0, interestDown: 0, armyRecovery: 0, armyEquip: 0,
  };
  const alias = {
    tax: 'taxMult', admin: 'adminMult', recruit: 'recruitment', research: 'researchMult', diplo: 'diploMult', army: 'armyAtk',
    build: 'buildSpeed', supply: 'supplyMult', stabilityBonus: 'stability', food: 'foodMult', trade: 'tradeMult',
  };
  const add = (src) => {
    for (const [rawK, v] of Object.entries(src || {})) {
      if (typeof v !== 'number') continue;
      const k = rawK in m ? rawK : alias[rawK];
      if (k && k in m) m[k] += v; else if (k === 'taxRate') m.taxRate = (m.taxRate || 0) + v;
    }
  };
  const traitDef = GS_TRAITS[c.traits && c.traits[0]];
  if (c.traitDefs) for (const td of c.traitDefs) add(td.mods);
  else if (traitDef) add(traitDef.mods);
  const gov = GS_GOVERNMENTS[c.government]; if (gov) add(gov.mods);
  const council = GS_COUNCILS[c.government]; if (council) add(council.effects);
  const stage = GS_CIV_STAGE_BY_ID[c.civStage]; if (stage) add(stage.mods);
  for (const rid of Object.values(c.reforms?.active || {})) { const rf = GS_REFORM_BY_ID[rid]; if (rf) add(rf.effects); }
  const tariff = GS_TARIFF_BY_ID[c.tradePolicy?.tariff ?? 1]; if (tariff) add(tariff.effects);
  for (const org of state.organizations || []) {
    if (!org.active || !org.members.includes(cid)) continue;
    if (c.orgDuesPaidDay == null || (state.dayCount || 0) - c.orgDuesPaidDay > 40) continue;
    const typedef = GS_ORGANIZATION_TYPES[org.type]; if (typedef) add(typedef.effects);
  }
  const doctrine = GS_DOCTRINES[c.doctrine]; if (doctrine) add(doctrine.effects);
  const law = currentLawEffects(c);
  add(law);
  const traitMap = { admin: 'adminMult', tax: 'taxMult', trade: 'tradeMult', diplo: 'diploMult', army: 'armyAtk', build: 'buildSpeed', research: 'researchMult', supply: 'supplyMult' };
  for (const tid of Object.keys(c.techs || {})) {
    const t = GS_TECH_BY_ID[tid]; if (!t) continue;
    add(t.effects);
    if (t.effects && t.effects.prestige) m.prestige += t.effects.prestige;
  }
  for (const f of c.focusDone || []) {
    const def = GS_FOCUSES.find(x => x.id === f); if (def && def.effects && def.effects.mods) add(def.effects.mods);
  }
  for (const mod of c.modifiers || []) add(mod.mods || mod.effects);
  for (const adv of getActiveAdvisors(c)) {
    const eff = adv.effectiveness || 0.5;
    const pow = 0.04 + eff * 0.08;
    const effect = adv.effect || { chancellor: 'admin', treasurer: 'tax', master_of_trade: 'trade', chief_diplomat: 'diplo', military_commander: 'army', master_of_administration: 'admin', royal_scholar: 'research', logistics_advisor: 'supply' }[adv.role] || adv.role;
    const key = traitMap[effect]; if (key) m[key] += pow;
    if (effect === 'army') m.armyDef += pow * 0.5;
    if (effect === 'diplo') m.prestigePerTurn += 0.05 * eff;
  }
  const policies = c.policies || {};
  const cul = GS_POLICIES.culture.find(p => p.id === policies.culture); if (cul) add(cul.effects);
  const rel = GS_POLICIES.religion.find(p => p.id === policies.religion); if (rel) add(rel.effects);
  add(c.scenarioMods || {});
  // Completed national projects give permanent nationwide effects.
  for (const def of GS_PROJECTS) {
    const lvl = Math.min(def.maxLevel || 5, Math.floor(Number(c.projects?.[def.id]) || 0));
    if (lvl > 0) for (let i = 0; i < lvl; i++) add(def.mods);
  }
  // Completed Wonders and an active Golden Age give real nationwide effects.
  for (const wid of c.wondersBuilt || []) { const w = GS_WONDER_BY_ID[wid]; if (w) add(w.mods); }
  if (c.goldenAge && (state.dayCount || 0) < c.goldenAge.endsDay) { const ga = GS_GOLDEN_AGE_BY_ID[c.goldenAge.type]; if (ga) add(ga.mods); }
  // Standing diplomatic agreements: joint infrastructure pacts and trading companies have real, lasting effects.
  for (const tr of state.diplomacy?.treaties || []) {
    if (tr.a !== cid && tr.b !== cid) continue;
    if (tr.type === 'infrastructure_pact') { m.buildSpeed += 0.02; m.tradeMult += 0.02; m.adminMult += 0.01; }
    else if (tr.type === 'trade_company') { m.tradeMult += 0.035; m.taxMult += 0.015; }
    else if (tr.type === 'strategic_partnership') { m.diploMult += 0.08; m.tradeMult += 0.025; m.researchMult += 0.03; m.prestigePerTurn += 0.04; }
  }
  // Local buildings (schools, town halls, harbours, warehouses) add a modest national share of their local modifiers.
  let localResearch = 0, localAdmin = 0, localNaval = 0, academicCities = 0, fortressCities = 0, pilgrimCities = 0;
  for (const pr of Object.values(state.provinces || {})) {
    if (pr.controller !== cid) continue;
    if (pr.identity === 'academic_city') academicCities++;
    else if (pr.identity === 'fortress_city') fortressCities++;
    else if (pr.identity === 'pilgrimage_city') pilgrimCities++;
    if (!pr.localMods) continue;
    localResearch += pr.localMods.researchMult || 0;
    localAdmin += pr.localMods.adminMult || 0;
    localNaval += pr.localMods.navalCap || 0;
  }
  m.researchMult += Math.min(0.2, localResearch * 0.15) + Math.min(0.06, academicCities * 0.012);
  m.adminMult += Math.min(0.2, localAdmin * 0.15);
  m.navalCap += Math.min(0.2, localNaval * 0.2);
  m.armyDef += Math.min(0.04, fortressCities * 0.006);
  m.stability += Math.min(3, pilgrimCities * 0.5);
  m.cultureInfluence += Math.min(0.15, pilgrimCities * 0.03);
  // The ruler's abilities shape daily government.
  if (c.ruler) {
    m.adminMult += ((c.ruler.adm || 4) - 4) * 0.015;
    m.diploMult += ((c.ruler.dip || 4) - 4) * 0.02;
    m.armyAtk += ((c.ruler.mil || 4) - 4) * 0.018;
    m.legitimacy += ((c.ruler.adm || 4) - 4) * 0.3;
    const align = c.ruler.alignment;
    if (align === 'Militarist') { m.armyAtk += 0.04; m.armyDef += 0.02; }
    else if (align === 'Diplomat') { m.diploMult += 0.08; m.prestigePerTurn += 0.05; }
    else if (align === 'Reformer') { m.researchMult += 0.05; m.adminMult += 0.04; }
    else if (align === 'Traditionalist') { m.stability += 1; m.legitimacyPerTurn += 0.03; }
    else if (align === 'Trader') { m.tradeMult += 0.06; m.taxMult += 0.02; }
  }
  if (c.regency) { m.adminMult -= 0.04; m.legitimacyPerTurn -= 0.02; }
  // National budget priorities: army, public works and court each shift real spending and output.
  const budget = c.budget || {};
  const lvl = (v) => Math.max(0, Math.min(2, Number.isFinite(Number(v)) ? Math.round(Number(v)) : 1));
  const ba = lvl(budget.army), bw = lvl(budget.works), bc = lvl(budget.court);
  m.armyUpkeepMult = [0.8, 1, 1.3][ba];
  m.worksUpkeepMult = [0.75, 1, 1.25][bw];
  m.courtUpkeepMult = [0.8, 1, 1.25][bc];
  m.buildSpeed += [-0.12, 0, 0.2][bw];
  m.researchMult += [-0.08, 0, 0.14][bc];
  m.prestigePerTurn += [-0.1, 0, 0.18][bc];
  m.adminMult += [-0.05, 0, 0.06][bc];
  m.orgMult += [-0.06, 0, 0.12][ba];
  m.recruitment += [-0.06, 0, 0.08][ba];
  m.armyRecovery += [-0.35, 0, 0.35][ba];
  m.armyEquip += [-0.3, 0, 0.3][ba];
  cache[cid] = { sig, mods: m };
  return m;
}

// ------------------------------------------------------------------ province helpers
export function provinceBaseEconomy(state, p) {
  const c = getProvince(state, p.id);
  const def = GS_PROVINCE_BY_ID[p.id];
  const terrain = GS_TERRAINS[def.terrain] || GS_TERRAINS.plains;
  return { terrain };
}
export function provinceOutput(state, p) {
  const country = getCountry(state, p.owner);
  const mods = country ? effectiveModifiers(state, p.owner) : {};
  const def = GS_PROVINCE_BY_ID[p.id] || {};
  const ter = GS_TERRAINS[def.terrain] || GS_TERRAINS.plains;
  const season = seasonIndex(state.date);
  const seasonFood = [0.72, 1.0, 1.12, 1.18][season];
  const climate = provinceClimate(state, def.lat || 50, def.lon || 10, season);
  const weather = climate.weather;
  const weatherFood = weatherFoodMult(weather);
  const dev = 1 + (p.development - 1) * 0.12;
  const stab = 0.55 + (p.stability / 100) * 0.45;
  const b = p.buildings || {};
  const popK = p.population / 1000;
  const local = p.localMods || {};
  const role = provinceSpecialization(p);
  const hub = country ? provinceTradeHubLevel(p) : 0;
  const integ = country ? provinceIntegration(state, p) : 0;
  const idDef = GS_CITY_IDENTITIES[p.identity || ''] || null;
  const idProd = 1 + (idDef?.effects?.production || 0);
  const idTrade = 1 + (idDef?.effects?.tradeMult || 0);
  const idTax = 1 + (idDef?.effects?.taxMult || 0);
  const occupied = p.controller !== p.owner;
  const resistMult = occupied ? Math.max(0.3, 1 - (p.resistance || 0) / 150) : 1;
  const cultureMalus = 1 - Math.min(0.12, (p.culturalTension || 0) / 600);
  const localOrder = resistMult * cultureMalus;
  const roleBonus = {
    grain: { food: 1.07 }, timber: { timber: 1.1 }, mining: { stone: 1.1, iron: 1.1 }, crafts: { tools: 1.12, cloth: 1.12 },
    maritime: { salt: 1.1, trade: 1.1 }, pastoral: { horses: 1.12 }, frontier: {}, trade: { trade: 1.06 },
  }[role] || {};
  // 1.9.0 living world: home rule trades a modest share of dues and tolls for loyalty; crown investment and deep specialisation raise output.
  const autonomy = clampNum(p.culturalAutonomy || 0, 0, 100);
  const autonomyCost = autonomy > 40 ? 1 - Math.min(0.15, (autonomy - 40) * 0.0025) : 1;
  const investMult = 1 + clampNum(p.investment || 0, 0, 5) * 0.02;
  const specKey = p.specialization || role;
  const specDepth = clampNum(Math.max(0, (p.development - 2)) * 0.008 + ((b.market || 0) + (b.workshop || 0) + (b.mine || 0) + (b.farm || 0) + (b.port || 0)) * 0.006, 0, 0.12);
  const roleMult = (k) => (roleBonus[k] || 1) * (k !== 'trade' && specKey === role ? 1 + specDepth : 1);
  const prodMult = (1 + Math.min(0.5, (local.production || 0) + (mods.production || 0))) * (1 + integ) * idProd * localOrder * investMult;
  // 2.0.0: professions and regional agricultural potential shape what a province can actually produce.
  const prof = professionOutput(p);
  const agriPot = 0.82 + clampNum(p.agPotential || 1, 0.3, 1.6) * 0.2;
  const indLevel = clampNum(p.industrialization || 0, 0, 100);
  const techInd = (country?.techs?.coke_bloomeries ? 0.06 : 0) + (country?.techs?.textile_mills ? 0.05 : 0) + (country?.techs?.mechanized_agriculture ? 0.03 : 0) + (country?.techs?.limited_liability ? 0.04 : 0);
  const indMult = (1 + indLevel / 260 + techInd) * (1 + Math.min(0.25, (b.factory || 0) * 0.035 + (b.railroad || 0) * 0.025 + (b.steelworks || 0) * 0.03));
  const food = (popK * 0.55 * p.agriculture * ter.food * seasonFood * weatherFood * dev * stab * (1 + Math.min(0.7, mods.foodMult || 0) + Math.min(0.3, local.foodMult || 0)) + (b.farm || 0) * 2.4) * roleMult('food') * (1 + integ * 0.4) * agriPot * prof.food;
  // Timber follows real woodland: timber provinces and forests outproduce open grain country.
  const timberBase = def.resource === 'timber' ? 1.7 : def.terrain === 'forest' ? 0.95 : def.resource === 'grain' ? 0.45 : 0.35;
  const timber = ((b.lumber || 0) * 1.8 + timberBase * (def.terrain === 'forest' ? 1.15 : 1) * (1 + Math.min(0.5, mods.buildSpeed || 0)) + (b.market || 0) * 0.08) * prodMult;
  const stone = ((b.mine || 0) * 1.1 + (def.resource === 'stone' ? 2.2 : 0.35)) * prodMult;
  const iron = ((b.mine || 0) * 0.8 + (def.resource === 'iron' ? 1.9 : 0.2)) * prodMult;
  const horses = (def.resource === 'horses' ? 1.8 : 0.35) * (0.8 + p.development * 0.06) * prodMult;
  const tools = ((b.workshop || 0) * 1.0 + (b.factory || 0) * 0.85 + (b.steelworks || 0) * 0.7 + (def.resource === 'tools' ? 1.5 : 0.15) + p.economy * 0.08 + (p.industry || 0) * 0.16) * prodMult * prof.industry * indMult;
  const cloth = ((b.workshop || 0) * 0.8 + (b.factory || 0) * 1.1 + (def.resource === 'cloth' ? 1.6 : 0.15) + p.economy * 0.06 + (p.industry || 0) * 0.14) * prodMult * prof.industry * indMult;
  const salt = ((def.resource === 'salt' ? 1.6 : 0.05) + (b.port || 0) * 0.25) * prodMult * roleMult('salt');
  const luxury = ((def.resource === 'luxury' ? 1.2 : 0.04) + (b.market || 0) * 0.15 + p.development * 0.05) * prodMult * prof.trade;
  // 2.0.0 industrial goods: coal feeds factories and steelworks; steel needs iron, coal and skilled works.
  const coal = ((b.coal_mine || 0) * 1.05 + (p.coalPotential || 0.15) * 0.22 + (def.resource === 'coal' ? 1.5 : 0)) * prodMult * (0.9 + prof.industry * 0.1) * (country?.techs?.coal_steam_engines ? 1.08 : 1) * (country?.techs?.coke_bloomeries ? 1.06 : 1) * (country?.techs?.mechanized_agriculture ? 1.04 : 1);
  const steel = ((b.steelworks || 0) * 0.8 + (def.resource === 'steel' ? 1.2 : 0.03)) * prodMult * prof.industry * indMult * (country?.techs?.steel_process ? 1.15 : 1);
  // Multipliers are capped so long campaigns cannot compound without limit. Trade hubs and integrated regions add real local advantages.
  const tradeBonus = 1 + Math.min(0.5, (mods.tradeMult || 0) * 0.45);
  const localTrade = (1 + Math.min(0.3, local.tradeMult || 0)) * (1 + hub * 0.05) * (1 + integ * 1.2);
  // Workforce and learning shape output: high unemployment wastes labour and literacy lifts productivity.
  const labourFactor = 1 - Math.max(0, (p.unemployment ?? 0.06) - 0.06) * 0.8;
  const learningFactor = Math.max(0.9, Math.min(1.12, 0.94 + (p.literacy ?? 0.12) * 0.5));
  const baseEconomy = (popK * 0.11 * p.economy * dev * stab * tradeBonus + (b.market || 0) * 1.8 + (b.exchange || 0) * 2.2 + (b.workshop || 0) * 1.4 + (b.port || 0) * 1.3) * labourFactor * learningFactor * (1 + hub * 0.04 + integ);
  const economy = baseEconomy;
  const terrainTrade = { coast: 1.12, plains: 1.05, hills: 0.98, forest: 0.94, mountains: 0.86 }[def.terrain] ?? 1;
  const taxBonus = 1 + Math.min(0.6, mods.taxMult || 0);
  const taxRateBonus = 1 + Math.max(-0.2, Math.min(0.45, mods.taxRate || 0));
  const adminBonus = 1 + Math.min(0.3, (mods.adminMult || 0) * 0.25);
  const localTax = (1 + Math.min(0.25, local.taxMult || 0)) * (1 + hub * 0.025);
  const tax = economy * 0.94 * taxBonus * taxRateBonus * adminBonus * localTax * autonomyCost * investMult;
  const trade = economy * 0.18 * (1 + Math.min(0.45, (mods.tradeMult || 0) * 0.4)) * localTrade * terrainTrade * roleMult('trade') * idTrade * autonomyCost * investMult;
  const taxAfterIdentity = tax * idTax * prof.tax;
  const tradeAfterProf = trade * prof.trade * (1 + Math.min(0.3, (b.factory || 0) * 0.025 + (b.railroad || 0) * 0.03));
  // 2.0.0 supply: depots, roads, rail, population scale and industrial output shape how long armies can campaign here.
  const supplyCap = (8 + (p.infrastructure - 1) * 1.1 + (b.warehouse || 0) * 3 + (b.road || 0) * 1.2 + (b.port || 0) * 1.5 + (b.supply_depot || 0) * 3.4 + (b.railroad || 0) * 2.4 + integ * 5 + hub * 0.5 + (role === 'frontier' ? 2 : 0) + (p.terrain === 'mountains' ? -2 : 0)) * prof.supply;
  return { food, timber, stone, iron, horses, tools, cloth, salt, luxury, coal, steel, economy: economy * prof.industry, tax: taxAfterIdentity, trade: tradeAfterProf, supplyCap, seasonFood, weather, climate, localOrder, professions: prof };
}
export function provinceWeather(state, lat, lon, season) {
  const r = hashStr(`${state.seed}|${state.date.year}|${season}|${Math.round(lat)}|${Math.round(lon)}`, 7) % 100;
  if (season === 0) return r < 55 ? 'Snow' : r < 80 ? 'Cold' : 'Fog';
  if (season === 1) return r < 30 ? 'Rain' : r < 45 ? 'Fog' : 'Clear';
  if (season === 2) return lat < 42 && r < 34 ? 'Drought' : r < 48 ? 'Heat' : r < 58 ? 'Storms' : 'Clear';
  return r < 38 ? 'Rain' : r < 55 ? 'Fog' : 'Clear';
}
export function weatherFoodMult(w) {
  if (w === 'Drought') return 0.82;
  if (w === 'Storms') return 0.9;
  if (w === 'Cold' || w === 'Snow') return 0.86;
  return 1;
}

// ------------------------------------------------------------------ generation helpers
function makeRulerName(state, cid, female = false) {
  const pool = GS_NAMES[cid] || GS_NAMES.francia;
  return pick(state, female ? pool.female : pool.male);
}
export function generateAdvisor(state, cid, roleId) {
  const pool = GS_NAMES[cid] || GS_NAMES.francia;
  const roleDef = GS_ADVISOR_ROLES.find(r => r.id === roleId);
  const name = pick(state, pool.male) + ' ' + pick(state, ['of the Court', 'the Elder', 'the Learned', 'of the Chancery', 'the Steady', 'the Bold', 'the Quiet', 'the Fair']);
  return {
    id: 'adv_' + cid + '_' + roleId + '_' + Math.floor(nextRandom(state) * 1e6),
    name, role: roleId, effect: roleDef ? roleDef.effect : roleId, traits: [pick(state, GS_ADVISOR_TRAITS), pick(state, GS_ADVISOR_TRAITS)].filter((v, i, a) => a.indexOf(v) === i),
    specialization: roleId, experience: 1 + randInt(state, 0, 4), loyalty: 45 + randInt(state, 0, 45), effectiveness: 0.35 + nextRandom(state) * 0.55,
  };
}
export function generateGeneral(state, cid) {
  const pool = GS_NAMES[cid] || GS_NAMES.francia;
  return {
    id: 'gen_' + cid + '_' + Math.floor(nextRandom(state) * 1e6), name: makeRulerName(state, cid, false) + ' ' + pick(state, ['the Bold', 'the Cautious', 'the Iron', 'the Young', 'the Grey', 'the Steady']),
    rank: pick(state, ['Captain', 'Commander', 'Marshal']), skill: 1 + Math.floor(nextRandom(state) * 5), traits: [pick(state, GS_GENERAL_TRAITS)], loyalty: 45 + randInt(state, 0, 45), specialization: pick(state, ['Infantry', 'Cavalry', 'Siege', 'Defence', 'Logistics']), experience: randInt(state, 0, 30), assignedArmy: null, alive: true,
  };
}
export function generateAdmiral(state, cid) {
  const pool = GS_NAMES[cid] || GS_NAMES.francia;
  return { id: 'adm_' + cid + '_' + Math.floor(nextRandom(state) * 1e6), name: makeRulerName(state, cid, false) + ' the Seafarer', rank: pick(state, ['Captain', 'Admiral']), skill: 1 + Math.floor(nextRandom(state) * 5), traits: [pick(state, GS_ADMIRAL_TRAITS)], loyalty: 45 + randInt(state, 0, 45), assignedFleet: null };
}

export const RULER_ALIGNMENTS = ['Militarist', 'Diplomat', 'Reformer', 'Traditionalist', 'Trader'];
export function rulerAlignment(ruler = {}, country = {}) {
  const traits = (ruler.traits || []).join(' ').toLowerCase();
  const scores = {
    Militarist: (ruler.mil || 4) * 2 + (/bold|brave|ruthless|aggressive/.test(traits) ? 4 : 0) + (['expansionist', 'militaristic'].includes(country.personality) ? 2 : 0),
    Diplomat: (ruler.dip || 4) * 2 + (/diplomatic|shrewd|patient/.test(traits) ? 4 : 0) + (country.personality === 'diplomatic' ? 2 : 0),
    Reformer: (ruler.adm || 4) * 2 + (/curious|determined/.test(traits) ? 3 : 0) + (['technological', 'economic', 'industrial'].includes(country.personality) ? 2 : 0),
    Traditionalist: (/pious|stubborn|loyal|steady/.test(traits) ? 5 : 0) + (country.government === 'theocracy' ? 3 : 0) + (country.personality === 'traditionalist' ? 2 : 0),
    Trader: (ruler.dip || 4) + (ruler.adm || 4) + (['naval', 'economic'].includes(country.personality) ? 3 : 0) + (/fair|shrewd/.test(traits) ? 2 : 0),
  };
  return Object.entries(scores).sort((a, b) => b[1] - a[1])[0][0];
}
export function defaultDoctrineFor(country = {}) {
  return {
    expansionist: 'cavalry_shock', opportunistic: 'cavalry_shock', defensive: 'defensive_war', traditionalist: 'defensive_war',
    isolationist: 'defensive_war', stability: 'defensive_war', militaristic: 'standing_army', naval: 'standing_army', economic: 'standing_army', industrial: 'standing_army',
    technological: 'standing_army', ambitious: 'standing_army', diplomatic: 'feudal_host', balanced: 'feudal_host',
  }[country.personality] || 'feudal_host';
}
export function lineageEntry(ruler, endYear = null) {
  return { name: ruler.name, dynasty: ruler.dynasty, age: ruler.age, adm: ruler.adm, dip: ruler.dip, mil: ruler.mil, alignment: ruler.alignment || rulerAlignment(ruler), traits: (ruler.traits || []).slice(), birthYear: ruler.birthYear, reignStart: ruler.reignStart, reignEnd: endYear, ageAtDeath: endYear == null ? null : ruler.age };
}
export function mapSnapshotAt(state, year) {
  const list = state.mapHistory || [];
  if (!list.length) return null;
  let best = null;
  for (const snap of list) { if (snap.year <= year && (!best || snap.year > best.year)) best = snap; }
  return best || list[0];
}
export function effectiveMapOwner(state, p) {
  const year = state.settings && state.settings.historyYear;
  if (year == null) return { owner: p.owner, controller: p.controller, historical: false };
  const snap = mapSnapshotAt(state, year);
  if (!snap) return { owner: p.owner, controller: p.controller, historical: false };
  return { owner: snap.owners[p.id] || p.owner, controller: snap.controllers[p.id] || snap.owners[p.id] || p.controller, historical: true, year: snap.year };
}

// ------------------------------------------------------------------ state creation
export function createState(opts = {}) {
  const scenario = GS_SCENARIO_BY_ID[opts.scenarioId || 'fractured_kingdoms'] || GS_SCENARIOS[0];
  const seed = (Number(opts.seed) || 1066) >>> 0;
  const worldDetail = opts.worldDetail === 'classic' ? 'classic' : 'expanded';
  const world = getWorld(seed, worldDetail);
  const difficulty = normalizeDifficulty(opts.difficulty || opts.aiDifficulty || 'standard');
  const requestedPlayer = opts.playerId === undefined ? 'iberia' : opts.playerId;
  const playerId = (opts.observer || requestedPlayer === null || requestedPlayer === -1) ? null : requestedPlayer;
  const observer = playerId === null;
  const state = {
    schema: GS_SCHEMA, scenarioId: scenario.id, scenarioVersion: 1, gameVersion: GS_GAME_VERSION, gameId: 'gs_' + seed + '_' + Date.now().toString(36),
    seed, rng: (hashStr(String(seed) + scenario.id, 17) >>> 0) || 1,
    date: parseDate(scenario.startDate), startDate: parseDate(scenario.startDate), endDate: parseDate(scenario.endDate), dayCount: 0,
    speed: 1, paused: false, playerId, observer,
    countries: {}, provinces: {}, diplomacy: { relations: {}, trust: {}, treaties: [], wars: [], vassals: {}, offers: [], marriages: [], rivals: [], memories: [], loans: [], coalitions: [], conferences: [], ultimatums: [], sanctions: [], congresses: [], history: [], guarantees: [] }, wars: [], wonders: {},
    armies: [], fleets: [], battles: [], battleReports: [], victory: { achieved: false, winner: null, condition: null, continued: false },
    trade: { prices: {}, agreements: [], regional: {}, priceHistory: [], pressures: {} }, events: { queue: [], cooldowns: {} }, history: [], notifications: [],
    inflation: { index: 100, rate: 0, moneySupply: 0, output: 0, history: [] },
    demographics: { history: [], last: null, yearAcc: null },
    stats: { yearly: [] }, mapHistory: [], multiplayer: null, nextId: { army: 1, fleet: 1, war: 1, battle: 1, treaty: 1, trade: 1, history: 1, notification: 1, event: 1, front: 1, mission: 1, sanction: 1, ultimatum: 1, rebel: 1 },
    settings: { mapMode: 'political', showBorders: true, showLabels: true, textScale: 1, colorblind: false, historyYear: null, difficulty, worldDetail },
  };
  Object.defineProperty(state, 'world', { value: world, enumerable: false, writable: true, configurable: true });
  for (const r of GS_RESOURCES) state.trade.prices[r.id] = r.basePrice;

  const startYear = state.date.year;
  for (const def of GS_COUNTRIES) {
    const startDef = def.start || {};
    const traitMods = def.traits.map(id => GS_TRAITS[id]).filter(Boolean);
    const c = {
      id: def.id, name: def.name, short: def.short, color: def.color, color2: def.color2, capital: def.capital, region: def.region || '',
      government: def.government, culture: def.culture, religion: def.religion, personality: def.personality,
      traits: def.traits.slice(), traitDefs: traitMods,
      ruler: { ...def.ruler, birthYear: startYear - def.ruler.age, deathYear: null, reignStart: startYear, history: [], alignment: rulerAlignment(def.ruler, def) },
      heir: { ...def.heir, birthYear: startYear - def.heir.age, traits: def.heir.traits.slice() },
      rulerLineage: [], regency: null, doctrine: defaultDoctrineFor(def), lastDoctrineChange: -999, libertyDesire: 0, techLag: 0,
      dynasty: def.ruler.dynasty, family: [], history: [],
      treasury: startDef.treasury ?? 260,
      resources: { food: 360, timber: 240, stone: 140, iron: 60, horses: 45, tools: 26, cloth: 28, salt: 18, luxury: 12, ...(startDef.resources || {}) },
      manpower: startDef.manpower ?? (6500 + traitMods.reduce((n, t) => n + (t.mods && t.mods.recruitment ? 1200 : 0), 0)),
      stability: startDef.stability ?? 58, legitimacy: startDef.legitimacy ?? 60, approval: startDef.approval ?? 55, unity: startDef.unity ?? 55,
      authority: startDef.authority ?? 52, corruption: startDef.corruption ?? 14, adminEfficiency: startDef.adminEfficiency ?? 52,
      unrest: 18, influence: startDef.influence ?? 20, prestige: startDef.prestige ?? 15, warExhaustion: 0, cultureInfluence: 10, religiousInfluence: 12, tolerance: 52,
      taxRate: startDef.taxRate ?? 0.5, laws: {}, policies: { culture: 'cultural_autonomy', religion: 'established_faith', ...(startDef.policies || {}) },
      techs: { ...(startDef.techs || {}) }, research: null, focus: null, focusDone: [], modifiers: [], decisions: {}, estates: {},
      court: { active: {}, candidates: {}, history: [] }, generals: [], admirals: [],
      ai: { personality: def.personality, lastThink: -999, lastWarT: -999, aim: null, goals: [], lastGoalDay: -999, difficulty: state.settings.difficulty, lastPlan: null, decisions: [] },
      economy: { income: {}, expense: {}, lastMonth: null, history: [] },
      budget: { army: 1, works: 1, court: 1 },
      cycle: { phase: 'Stable', momentum: 0, outputIndex: 100, sinceYear: startYear, badMonths: 0, goodMonths: 0, ema: null, history: [] },
      diplomaticReputation: 50,
      tradeIncome: 0, taxIncome: 0, warExhaustion: 0, scenarioMods: {}, objectives: [], construction: [], intel: { network: 20, counter: 20, networks: {}, secrets: {}, missions: [] }, achievements: [], achievementDates: {},
      projects: {}, activeProject: null, chains: {}, lastWarEndDay: null, lastWarStartDay: null, lastWarLostDay: null, lastSuccessionDay: null,
      wondersBuilt: [], activeWonder: null, goldenAge: null, goldenAges: [], lastGoldenAgeEndDay: null,
      lastTradeTreatyDay: null, lastGreatWorkDay: null, lastGreatWorkProvince: null, lastGreatWorkProject: null, overextension: 0, resourceBalance: {}, shortages: [],
      crisis: { pressure: 0, stage: 'calm', sinceDay: 0, peak: 0 }, civilWar: null, lastRevolutionDay: null, lastCrisisDay: null, occupationPolicy: 'measured',
      lastSpyScandalDay: null, lastUltimatumDay: null, chronicle: [],
      score: 0,
      bonds: [], creditRating: 'BBB', reconstruction: { active: false, spend: 0, need: 0, provinces: 0 }, reconstructionSpend: 0,
      warToll: { active: false, years: 0 },
    };
    c.ruler.age = Math.max(18, c.ruler.age || 30);
    c.rulerLineage.push(lineageEntry(c.ruler));
    for (const cat of GS_LAWS) c.laws[cat.id] = cat.options[0].id;
    c.laws.taxation = 'standard_tax';
    c.laws.military_obligations = def.government === 'feudal_monarchy' ? 'feudal_levy' : 'militia_service';
    c.laws.land_ownership = def.government === 'tribal_confederation' ? 'free_peasantry' : 'noble_estates';
    c.laws.trade_regulation = def.id === 'italia' || def.id === 'britannia' ? 'free_trade' : 'guild_charters';
    c.laws.administration = def.government === 'absolute_monarchy' || def.government === 'feudal_monarchy' ? 'royal_officials' : 'local_lords';
    c.laws.regional_autonomy = def.government === 'tribal_confederation' ? 'federal_compact' : 'autonomous_duchies';
    c.laws.succession_law = 'primogeniture';
    c.laws.court_policy = ['italia', 'byzantium'].includes(def.id) ? 'splendid_court' : 'modest_court';
    c.laws.infrastructure_investment = 'traditional_works';
    c.laws.religious_tolerance = 'strict_faith';
    c.laws.education = 'church_schools';
    for (const [cat, opt] of Object.entries(startDef.laws || {})) {
      if (GS_LAW_BY_ID[cat] && GS_LAW_BY_ID[cat].options.some(o => o.id === opt)) c.laws[cat] = opt;
    }
    delete c.laws.admin;
    for (const k of GS_ESTATE_KEYS) {
      const base = GS_ESTATES[k];
      c.estates[k] = { influence: base.influence + (k === 'nobility' && ['feudal_monarchy', 'absolute_monarchy'].includes(def.government) ? 5 : 0), loyalty: base.loyalty + (k === 'clergy' && ['byzantium', 'rus'].includes(def.id) ? 6 : 0), wealth: base.wealth };
    }
    for (const role of GS_ADVISOR_ROLES) c.court.candidates[role.id] = [generateAdvisor(state, def.id, role.id), generateAdvisor(state, def.id, role.id)];
    for (let i = 0; i < 4; i++) c.generals.push(generateGeneral(state, def.id));
    for (let i = 0; i < 2; i++) c.admirals.push(generateAdmiral(state, def.id));
    for (let i = 0; i < 2; i++) {
      const female = i === 0 && nextRandom(state) > 0.35;
      c.family.push({ name: makeRulerName(state, def.id, female), age: randInt(state, 8, 22), gender: female ? 'female' : 'male', ability: { adm: randInt(state, 2, 6), dip: randInt(state, 2, 6), mil: randInt(state, 2, 6) }, dynasty: def.ruler.dynasty });
    }
    // Scenario treasury level shifts every realm by the same amount so realm identities stay distinct.
    c.treasury += (Number(scenario.playerTreasury) || 260) - 260;
    // The scenario bonus belongs to the human player's realm. Optional scenario.countryBonus can target any realm.
    const scenarioBonus = (state.playerId === def.id && !state.observer) ? (scenario.bonus || {}) : ((scenario.countryBonus && scenario.countryBonus[def.id]) || {});
    applyScenarioBonus(state, c, scenarioBonus);
    state.countries[c.id] = c;
  }

  // Provinces (the expanded world is the 2.0.0 default; Classic World uses the original 96 seeds)
  const capitalPort = {};
  for (const def of world.provinces.map(g => GS_PROVINCE_BY_ID[g.id]).filter(Boolean)) {
    const geo = world.provinces.find(p => p.id === def.id);
    const country = state.countries[def.country];
    const h = hashStr(def.id, seed);
    const hf = ((h % 1000) / 1000);
    const hf2 = (((h >>> 10) % 1000) / 1000);
    const ter = GS_TERRAINS[def.terrain] || GS_TERRAINS.plains;
    const popBase = 24000 + Math.round(hf * 32000) + (def.capital ? 26000 : 0) + (def.terrain === 'coast' ? 3000 : 0);
    const buildings = { farm: 1, road: 1 };
    if (def.capital) { buildings.market = 1; buildings.town_hall = 1; buildings.fort = 1; buildings.farm = 2; buildings.road = 2; }
    if (def.terrain === 'coast' && !def.capital) buildings.port = hf2 > 0.62 ? 1 : 0;
    if (def.capital && geo && geo.coastal) { buildings.port = 1; capitalPort[def.country] = def.id; }
    const p = {
      id: def.id, index: geo ? geo.index : -1, owner: def.country, controller: def.country, originalOwner: def.country,
      name: def.name, terrain: def.terrain in GS_TERRAINS ? def.terrain : 'plains', resource: def.resource, capital: !!def.capital,
      population: popBase, urbanShare: 0.14 + hf2 * 0.18, culture: def.country === 'byzantium' && def.id === 'byzantium_antioch' ? 'Greek' : country.culture,
      religion: country.religion, minority: null,
      agriculture: 1.0 * ter.food + hf * 0.6 + (def.capital ? 0.25 : 0),
      economy: 0.8 + hf2 * 0.8 + (def.capital ? 0.55 : 0) + (def.terrain === 'coast' ? 0.25 : 0),
      infrastructure: 0.8 + hf * 0.5 + (def.capital ? 0.35 : 0), development: (def.capital ? 4 : 2) + (hf2 > 0.6 ? 1 : 0),
      fortification: (buildings.fort || 0) * 2 + (hf > 0.72 ? 1 : 0), tax: 1, stability: 56 + Math.round(hf2 * 20),
      supplyCapacity: 0, strategicValue: 2 + (def.capital ? 8 : 0) + (def.terrain === 'coast' ? 2 : 0) + (['iron', 'luxury', 'horses', 'salt'].includes(def.resource) ? 2 : 0),
      industry: 0.6 + hf2 * 0.7 + (def.capital ? 0.4 : 0) + (def.terrain === 'coast' ? 0.12 : 0),
      livingStandard: 42 + Math.round(hf * 18) + (def.capital ? 5 : 0), unemployment: 0.05 + hf2 * 0.05,
      literacy: 0.1 + hf * 0.12 + (def.capital ? 0.06 : 0), climate: climateZone(def.lat, def.lon),
      buildings, port: !!(buildings.port > 0 && geo && geo.coastal), devastation: 0, occupiedSince: null, controlSince: null,
      buildingsQueue: [], events: [], history: [], landmarks: [], wonder: null, wonderBuiltDay: null, migrationNet: 0,
      minorities: [], culturalAutonomy: 0, culturalTension: 0, resistance: 0, identity: null, identitySinceYear: null, settlementTier: 1, siege: null,
      demography: { birthRate: 1.05, deathRate: 0.75, births: 0, deaths: 0, natural: 0, growthRate: 0, urbanShare: 0.14 + hf2 * 0.18, crowd: 0, war: false, famine: false, occupied: false },
      migrationIn: 0, migrationOut: 0, refugeeIn: 0, refugeesOut: 0, independence: 0, rebuildProgress: 0, entrenchment: 0, investment: 0, specialization: null,
    };
    // Apply realm-specific starting buildings and development from the country identity profile.
    const cdef = GS_COUNTRY_BY_ID[def.country];
    const extra = cdef?.start?.provinces?.[def.id];
    if (extra) {
      if (extra.development) p.development = Math.min(10, p.development + extra.development);
      for (const [bid, lv] of Object.entries(extra.buildings || {})) {
        p.buildings[bid] = Math.max(p.buildings[bid] || 0, lv);
        if (bid === 'port' && geo && geo.coastal) p.port = true;
      }
    }
    p.supplyCapacity = 8 + (p.infrastructure - 1) * 1.1 + (p.buildings.warehouse || 0) * 3 + (p.buildings.port || 0) * 1.5;
    // Mixed border regions start with a minority culture, which the society system later tracks and integrates.
    const nbCultures = [...new Set((geo?.neighbors || []).map(ni => {
      const ng = world.provinces[ni]; const np = ng ? GS_PROVINCE_SEEDS.find(s => s.id === ng.id) : null;
      return np ? (GS_COUNTRY_BY_ID[np.country]?.culture || null) : null;
    }).filter(cu => cu && cu !== p.culture))];
    if (nbCultures.length && ((h >>> 4) % 100) < 45) {
      const mc = nbCultures[(h >>> 8) % nbCultures.length];
      const share = Math.round((0.03 + ((h >>> 12) % 10) / 100) * 100) / 100;
      p.minorities = [{ culture: mc, share }];
      p.culturalTension = 14 + Math.round(hf * 12);
    }
    p.identity = provinceCityIdentityId(p);
    p.identitySinceYear = p.identity ? state.date.year : null;
    p.settlementTier = settlementTierOf(p);
    p.landmarks = provinceLandmarks(p);
    p.history.push({ day: 0, date: formatDate(state.date), year: state.date.year, type: 'founding', text: `${def.name} is part of ${country.name}.` });
    state.provinces[def.id] = p;
  }
  // Make sure every coastal realm starts with at least one harbour.
  for (const c of Object.values(state.countries)) {
    if (capitalPort[c.id]) continue;
    const coastal = countryProvinces(state, c.id).filter(p => world.provinces[p.index]?.coastal);
    if (coastal.length) {
      const cap = state.provinces[c.capital];
      coastal.sort((a, b) => Math.hypot(world.provinces[a.index].center.x - world.provinces[cap.index].center.x, world.provinces[a.index].center.y - world.provinces[cap.index].center.y) - Math.hypot(world.provinces[b.index].center.x - world.provinces[cap.index].center.x, world.provinces[b.index].center.y - world.provinces[cap.index].center.y));
      coastal[0].buildings.port = 1; coastal[0].port = true;
    }
  }

  // Diplomacy.
  const ids = GS_COUNTRIES.map(c => c.id);
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const k = pairKey(ids[i], ids[j]);
    const d = (hashStr(k, seed) % 31) - 15;
    state.diplomacy.relations[k] = d;
    state.diplomacy.trust[k] = 50;
  }
  // One starting trade agreement so trade has a working example from day one.
  state.trade.agreements.push({ id: 'tr_1', a: 'italia', b: 'byzantium', resource: 'cloth', amount: 2, since: dateKey(state.date) });
  state.nextId.trade = 2;

  // Starting armies, generals and fleets.
  for (const c of Object.values(state.countries)) {
    const gen = c.generals[0];
    gen.skill = Math.max(2, gen.skill);
    const cdefStart = GS_COUNTRY_BY_ID[c.id]?.start || {};
    const army = createArmy(state, c.id, c.capital, cdefStart.armyTemplate || 'balanced', cdefStart.armyScale ?? 0.65, gen, '1st Army');
    if (army) { gen.assignedArmy = army.id; army.general = gen.id; c.generals[0] = gen; }
    const ports = countryProvinces(state, c.id).filter(p => p.buildings.port > 0);
    if (ports.length) {
      const adm = c.admirals[0];
      const fleet = {
        id: 'F' + (state.nextId.fleet++), name: '1st Fleet', country: c.id, province: ports[0].id, ships: cdefStart.fleet?.ships ?? 2, transports: cdefStart.fleet?.transports ?? 3, admiral: adm ? adm.id : null,
        org: 85, morale: 85, order: null, moveProgress: 0, moveTo: null,
      };
      if (adm) adm.assignedFleet = fleet.id;
      state.fleets.push(fleet);
    }
  }

  initializeEmpires(state);
  addHistory(state, { type: 'scenario', countryId: state.playerId, text: `${scenario.name} begins in ${state.date.year}.`, importance: 2, key: 'history.scenarioStart', vars: { scenario: scenario.name, year: state.date.year } });
  for (const c of Object.values(state.countries)) addHistory(state, { type: 'founding', countryId: c.id, text: `${c.name} is ruled by ${c.ruler.name} of the ${c.dynasty} dynasty.`, importance: 1, key: 'history.founding', vars: { country: c.name, ruler: c.ruler.name, dynasty: c.dynasty } });
  recordYearlyStats(state, true);
  return state;
}

// Apply a scenario's one-off bonus to one realm. Resource, treasury and political keys are applied directly;
// any other numeric key becomes a persistent scenario modifier (for example armyAtk or tradeMult).
function applyScenarioBonus(state, c, bonus = {}) {
  const resourceKeys = ['food', 'timber', 'stone', 'iron', 'horses', 'tools', 'cloth', 'salt', 'luxury', 'coal', 'steel'];
  for (const [k, v] of Object.entries(bonus || {})) {
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    if (k === 'gold') { c.treasury += v; continue; }
    if (k === 'stability') { c.stability = clampNum(c.stability + v, 0, 100); continue; }
    if (k === 'prestige') { c.prestige += v; continue; }
    if (k === 'legitimacy') { c.legitimacy = clampNum(c.legitimacy + v, 0, 100); continue; }
    if (k === 'manpower') { c.manpower += v; continue; }
    if (k === 'taxRate') { c.taxRate = clampNum(c.taxRate + v, 0.2, 0.8); continue; }
    if (resourceKeys.includes(k)) { c.resources[k] = (c.resources[k] || 0) + v; continue; }
    c.scenarioMods[k] = (c.scenarioMods[k] || 0) + v;
  }
}

export function createArmy(state, cid, provinceId, templateId, scale = 1, general = null, name = null) {
  const c = getCountry(state, cid); if (!c) return null;
  const tpl = GS_TEMPLATE_BY_ID[templateId] || GS_TEMPLATES[1];
  const units = {};
  let total = 0;
  for (const [k, v] of Object.entries(tpl.units)) { const n = Math.max(0, Math.round(v * scale)); if (n) { units[k] = n; total += n; } }
  if (!total) { units.infantry = Math.max(1, Math.round(4 * scale)); total = units.infantry; }
  const id = 'A' + (state.nextId.army++);
  const army = {
    id, name: name || `${total} Regiments`, country: cid, province: provinceId, template: tpl.id, units, strength: total, maxStrength: total,
    org: 82, morale: 78, experience: 0, readiness: 82, supply: 85, general: general ? general.id : null, order: null, moveProgress: 0, movePath: [], stance: 'balanced',
    supplyNeed: total * 0.8, created: dateKey(state.date), battleId: null, equipment: 76,
  };
  state.armies.push(army);
  return army;
}

export function addHistory(state, entry) {
  const item = { id: state.nextId.history++, day: state.dayCount, date: formatDate(state.date), year: state.date.year, month: state.date.month, type: entry.type || 'event', countryId: entry.countryId || null, text: entry.text != null ? entry.text : t(entry.key, entry.vars), importance: entry.importance || 1 };
  if (entry.key) { item.key = entry.key; item.vars = entry.vars || {}; }
  state.history.push(item);
  // Every realm keeps its own chronicle next to the world history, so a long campaign stays readable even when old entries scroll out.
  if (item.countryId && state.countries && state.countries[item.countryId]) {
    const rc = state.countries[item.countryId];
    if (!Array.isArray(rc.chronicle)) rc.chronicle = [];
    const ce = { day: item.day, date: item.date, year: item.year, type: item.type, text: item.text, importance: item.importance };
    if (item.key) { ce.key = item.key; ce.vars = item.vars; }
    rc.chronicle.push(ce);
    if (rc.chronicle.length > 260) rc.chronicle.splice(0, rc.chronicle.length - 260);
  }
  if (state.history.length > 2500) state.history.splice(0, state.history.length - 2500);
  return item;
}
export function notify(state, countryId, type, text, extra = {}) {
  const { key, vars, ...rest } = extra || {};
  const n = { id: state.nextId.notification++, day: state.dayCount, date: formatDate(state.date), type, text: text != null ? text : t(key, vars), countryId, read: false, ...rest };
  if (key) { n.key = key; n.vars = vars || {}; }
  state.notifications.push(n);
  if (state.notifications.length > 400) state.notifications.splice(0, state.notifications.length - 400);
  return n;
}
export function recordYearlyStats(state, initial = false) {
  const snap = { year: state.date.year, countries: {} };
  for (const c of Object.values(state.countries)) {
    const provs = countryProvinces(state, c.id);
    const controlled = controlledProvinces(state, c.id);
    const pop = provs.reduce((n, p) => n + p.population, 0);
    const econ = provs.reduce((n, p) => n + (p.economy * (p.population / 1000) * 0.045 + (p.buildings.market || 0) * 2.2), 0);
    snap.countries[c.id] = {
      population: Math.round(pop), economy: Math.round(econ), treasury: Math.round(c.treasury), provinces: controlled.length, owned: provs.length,
      army: state.armies.filter(a => a.country === c.id).reduce((n, a) => n + a.strength, 0),
      techs: Object.keys(c.techs).length, prestige: Math.round(c.prestige), stability: Math.round(c.stability), trade: Math.round(c.tradeIncome || 0),
      infrastructure: Math.round(provs.reduce((n, p) => n + p.infrastructure, 0) / Math.max(1, provs.length) * 10) / 10,
      literacy: Math.round(provs.reduce((n, p) => n + (p.buildings.school || 0) + (p.buildings.university || 0) * 2, 0) * 4 / Math.max(1, provs.length) * 10) / 10,
      alliances: state.diplomacy.treaties.filter(t => (t.type === 'alliance' || t.type === 'federation') && (t.a === c.id || t.b === c.id)).length,
      wars: state.wars.filter(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id))).length,
      livingStandard: Math.round(provs.reduce((n, p) => n + (p.livingStandard || 45), 0) / Math.max(1, provs.length) * 10) / 10,
      literacyRate: Math.round(provs.reduce((n, p) => n + (p.literacy || 0), 0) / Math.max(1, provs.length) * 100) / 100,
      influence: Math.round(c.influence || 0), legitimacy: Math.round(c.legitimacy || 0),
      debt: Math.max(0, Math.round(-c.treasury)), fleets: state.fleets.filter(f => f.country === c.id).reduce((n, f) => n + f.ships, 0),
      projects: GS_PROJECTS.reduce((n, def) => n + (c.projects?.[def.id] || 0), 0),
      overextension: Math.round(c.overextension || 0),
      urbanisation: provs.length ? Math.round(provs.reduce((n, p) => n + (p.urbanShare || 0.15) * p.population, 0) / Math.max(1, pop) * 1000) / 10 : 0,
      independence: Math.round(provs.reduce((n, p) => n + (p.independence || 0), 0) / Math.max(1, provs.length) * 10) / 10,
      bonds: Math.round((c.bonds || []).reduce((n, b) => n + (b.principal || 0), 0)),
      investment: provs.reduce((n, p) => n + (p.investment || 0), 0),
      warExhaustion: Math.round(c.warExhaustion || 0),
      // 2.0.0 analytics: output, industry, living conditions, culture and stage snapshot (real values, no estimate).
      output: Math.round(provs.reduce((n, p) => n + (p.economy * (p.population / 1000) * 0.045) + (p.tradeIncome || 0) * 0.2, 0)),
      industry: Math.round(provs.reduce((n, p) => n + (p.industrialization || 0), 0) / Math.max(1, provs.length) * 10) / 10,
      pollution: Math.round(provs.reduce((n, p) => n + (p.pollution || 0), 0) / Math.max(1, provs.length) * 10) / 10,
      coal: Math.round(provs.reduce((n, p) => n + (p.buildings?.coal_mine || 0), 0) * 10) / 10,
      steel: Math.round(provs.reduce((n, p) => n + (p.buildings?.steelworks || 0), 0) * 10) / 10,
      stage: c.civStage || '',
      stageTier: GS_CIV_STAGE_BY_ID[c.civStage]?.tier || 0,
      cultureInfluence: Math.round((c.cultureInfluence || 0) * 10) / 10,
      religiousInfluence: Math.round((c.religiousInfluence || 0) * 10) / 10,
      tariffs: c.tradePolicy?.tariff ?? 1,
      movementPressure: Math.round((c.movementPressure || 0) * 10) / 10,
      organizations: (state.organizations || []).filter(o => o.active && o.members.includes(c.id)).length,
      infrastructureScore: Math.round(provs.reduce((n, p) => n + (p.infrastructure || 1), 0) / Math.max(1, provs.length) * 10) / 10,
    };
  }
  snap.tension = typeof state.worldTension === 'number' ? state.worldTension : 0;
  if (!initial && state.stats.yearly.length && state.stats.yearly[state.stats.yearly.length - 1].year === state.date.year) state.stats.yearly[state.stats.yearly.length - 1] = snap;
  else state.stats.yearly.push(snap);
  if (state.stats.yearly.length > 600) state.stats.yearly.splice(0, state.stats.yearly.length - 600);
  // Historical map snapshot: compact legal owner and military controller of every province for this year.
  state.mapHistory = state.mapHistory || [];
  const owners = {}, controllers = {};
  for (const p of Object.values(state.provinces || {})) { owners[p.id] = p.owner; controllers[p.id] = p.controller; }
  const msnap = { year: state.date.year, owners, controllers };
  const existing = state.mapHistory.find(s => s.year === state.date.year);
  if (existing) { existing.owners = owners; existing.controllers = controllers; }
  else state.mapHistory.push(msnap);
  state.mapHistory.sort((a, b) => a.year - b.year);
  if (state.mapHistory.length > 240) state.mapHistory.splice(0, state.mapHistory.length - 240);
}

// Compute current score of a country for rankings and victory checks (not one single score for the whole game).
export function countryScore(state, cid) {
  const c = state.countries[cid]; if (!c) return 0;
  const provs = countryProvinces(state, cid);
  const pop = provs.reduce((n, p) => n + p.population, 0);
  const army = state.armies.filter(a => a.country === cid).reduce((n, a) => n + a.strength, 0);
  return Math.round(pop / 25000 + provs.length * 4 + c.treasury / 80 + army * 2 + c.prestige + Object.keys(c.techs).length * 3 + c.stability * 0.3);
}
export function getRankings(state) {
  const rows = Object.values(state.countries).map(c => {
    const provs = countryProvinces(state, c.id);
    const ctrl = controlledProvinces(state, c.id);
    const snap = state.stats.yearly.length ? state.stats.yearly[state.stats.yearly.length - 1].countries[c.id] : null;
    return {
      id: c.id, name: c.name, color: c.color, population: provs.reduce((n, p) => n + p.population, 0), economy: snap ? snap.economy : 0,
      treasury: c.treasury, provinces: ctrl.length, army: state.armies.filter(a => a.country === c.id).reduce((n, a) => n + a.strength, 0),
      trade: c.tradeIncome || 0, prestige: c.prestige, techs: Object.keys(c.techs).length, influence: c.influence + c.prestige * 0.5,
      stability: c.stability, developed: provs.length ? provs.reduce((n, p) => n + p.development, 0) / provs.length : 0,
    };
  });
  rows.sort((a, b) => b.population - a.population);
  return rows;
}

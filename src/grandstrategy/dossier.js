// Country dossiers for the new-game screen. Every number comes from a real preview state built with the same
// scenario, seed and difficulty the match will use, so the selection screen never shows made-up statistics.
import { GS_COUNTRIES, GS_COUNTRY_BY_ID, GS_PROVINCE_SEEDS } from './data_countries.js';
import { GS_TRAITS, GS_GOVERNMENTS, GS_AI_DIFFICULTIES } from './data_politics.js';
import { GS_SCENARIOS, GS_SCENARIO_BY_ID, GS_COUNTRY_DIFFICULTY, GS_RESOURCE_IDS, GS_RESOURCE_BY_ID } from './data_world.js';
import { createState, countryProvinces, provinceOutput, getRelation, normalizeDifficulty } from './state.js';
import { initializeObjectives } from './objectives.js';
import { militaryStrength } from './diplomacy.js';

const PROVIDENCE_NAMES = Object.fromEntries(GS_PROVINCE_SEEDS.map(p => [p.id, p.name]));
for (const def of GS_COUNTRIES) def.capitalName = PROVIDENCE_NAMES[def.capital] || def.capital;
const cache = new Map();
const CACHE_LIMIT = 64;

export function clearDossierCache() { cache.clear(); }

export function capitalNameOf(defOrId) {
  const def = typeof defOrId === 'string' ? GS_COUNTRY_BY_ID[defOrId] : defOrId;
  return def?.capitalName || PROVIDENCE_NAMES[def?.capital] || def?.capital || '';
}

function buildDossier(scenarioId, countryId, seed, difficulty, worldDetail = 'expanded') {
  const def = GS_COUNTRY_BY_ID[countryId];
  if (!def) return null;
  const scenario = GS_SCENARIO_BY_ID[scenarioId] || GS_SCENARIOS[0];
  const state = createState({ scenarioId: scenario.id, seed, playerId: countryId, difficulty, worldDetail });
  const c = state.countries[countryId];
  initializeObjectives(state, c);
  const provs = countryProvinces(state, countryId);
  const outputs = provs.map(p => ({ p, out: provinceOutput(state, p) }));
  const sumOut = (key) => outputs.reduce((n, x) => n + (x.out[key] || 0), 0);
  const population = provs.reduce((n, p) => n + p.population, 0);
  const urbanPop = provs.reduce((n, p) => n + p.population * (p.urbanShare || 0.14), 0);
  const economyStrength = provs.reduce((n, p) => n + (p.economy * (p.population / 1000) * 0.045 + (p.buildings.market || 0) * 2.2), 0);
  const monthlyIncome = sumOut('tax') + sumOut('trade');
  const foodOutput = sumOut('food');
  const foodNeed = (population / 1000) * 0.42;
  const armies = state.armies.filter(a => a.country === countryId);
  const fleets = state.fleets.filter(f => f.country === countryId);
  const regiments = armies.reduce((n, a) => n + a.strength, 0);
  const ships = fleets.reduce((n, f) => n + f.ships, 0);
  const maxManpower = Math.max(4000, population * 0.06);
  const terrainCounts = {};
  let coastal = 0;
  const climates = new Set();
  const landNeighbours = new Set();
  const seaNeighbours = new Set();
  for (const p of provs) {
    const geo = state.world.provinces[p.index];
    terrainCounts[p.terrain] = (terrainCounts[p.terrain] || 0) + 1;
    if (geo?.coastal) coastal++;
    if (p.climate) climates.add(p.climate);
    for (const ni of geo?.neighbors || []) {
      const q = state.world.provinces[ni];
      const other = q ? state.provinces[q.id] : null;
      if (other && other.owner !== countryId) landNeighbours.add(other.owner);
    }
    for (const ni of geo?.seaNeighbors || []) {
      const q = state.world.provinces[ni];
      const other = q ? state.provinces[q.id] : null;
      if (other && other.owner !== countryId && !landNeighbours.has(other.owner)) seaNeighbours.add(other.owner);
    }
  }
  const neighbourInfo = [...landNeighbours, ...seaNeighbours].map(id => ({
    id, name: state.countries[id]?.name || id, land: landNeighbours.has(id), sea: !landNeighbours.has(id) && seaNeighbours.has(id),
    relation: Math.round(getRelation(state, countryId, id)),
  }));
  const topOutputs = GS_RESOURCE_IDS.map(id => ({ id, name: GS_RESOURCE_BY_ID[id]?.name || id, value: Math.round(sumOut(id) * 10) / 10 }))
    .sort((a, b) => b.value - a.value).slice(0, 3);
  const laws = Object.entries(c.laws || {}).filter(([, v]) => !!v).length;
  const traits = (def.traits || []).map(id => GS_TRAITS[id]).filter(Boolean).map((tr, i) => ({ id: def.traits[i], name: tr.name, desc: tr.desc, mods: tr.mods }));
  const difficultyInfo = GS_COUNTRY_DIFFICULTY[def.difficulty] || GS_COUNTRY_DIFFICULTY.moderate;
  return {
    id: def.id, name: def.name, color: def.color, color2: def.color2, desc: def.desc, region: def.region || '',
    capital: def.capital, capitalName: state.provinces[def.capital]?.name || '',
    government: def.government, governmentInfo: GS_GOVERNMENTS[def.government] || null,
    culture: def.culture, religion: def.religion, personality: def.personality,
    ruler: { ...c.ruler }, heir: c.heir ? { ...c.heir } : null,
    difficulty: { id: def.difficulty || 'moderate', name: difficultyInfo.name, desc: difficultyInfo.desc },
    traits, advantage: def.advantage || '', drawback: def.drawback || '', interest: def.interest || '',
    population, urbanShare: urbanPop / Math.max(1, population),
    economy: { strength: Math.round(economyStrength * 10) / 10, monthlyIncome: Math.round(monthlyIncome * 10) / 10, foodOutput: Math.round(foodOutput * 10) / 10, foodNeed: Math.round(foodNeed * 10) / 10, foodBalance: Math.round((foodOutput - foodNeed) * 10) / 10, topOutputs },
    military: { regiments: Math.round(regiments * 10) / 10, strength: Math.round(militaryStrength(state, countryId) * 10) / 10, armies: armies.length, fleets: fleets.length, ships, manpower: Math.round(c.manpower), maxManpower: Math.round(maxManpower) },
    resources: { treasury: Math.round(c.treasury), ...Object.fromEntries(GS_RESOURCE_IDS.map(id => [id, Math.round(c.resources[id] || 0)])) },
    neighbours: neighbourInfo, landNeighbourCount: landNeighbours.size, seaRouteCount: seaNeighbours.size,
    geography: { region: def.region || '', provinces: provs.length, coastal, terrains: terrainCounts, climates: [...climates].sort(), avgDevelopment: Math.round(provs.reduce((n, p) => n + p.development, 0) / Math.max(1, provs.length) * 10) / 10 },
    conditions: {
      stability: Math.round(c.stability), legitimacy: Math.round(c.legitimacy), prestige: Math.round(c.prestige), influence: Math.round(c.influence),
      laws, buildings: provs.reduce((n, p) => n + Object.values(p.buildings || {}).reduce((a, b) => a + b, 0), 0),
      armies: armies.length, fleets: fleets.length, provinces: provs.length,
    },
    objectives: (c.objectives || []).map(o => ({ id: o.id, kind: o.kind, title: o.title, desc: o.desc })),
    previewDifficulty: normalizeDifficulty(difficulty), aiDifficultyName: (GS_AI_DIFFICULTIES[normalizeDifficulty(difficulty)] || GS_AI_DIFFICULTIES.standard).name,
    scenario: { id: scenario.id, name: scenario.name, startDate: scenario.startDate, endDate: scenario.endDate },
  };
}

export function countryDossier(scenarioId, countryId, seed = 1066, difficulty = 'standard', worldDetail = 'expanded') {
  const wd = worldDetail === 'classic' ? 'classic' : 'expanded';
  const key = [scenarioId, countryId, Number(seed) || 1066, normalizeDifficulty(difficulty), wd].join('|');
  if (cache.has(key)) return cache.get(key);
  const dossier = buildDossier(scenarioId, countryId, Number(seed) || 1066, normalizeDifficulty(difficulty), wd);
  if (dossier) {
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
    cache.set(key, dossier);
  }
  return dossier;
}

// Lightweight summaries for the eight country cards: baseline data without building eight full preview states.
export function countryCardInfo(def) {
  const diff = GS_COUNTRY_DIFFICULTY[def.difficulty] || GS_COUNTRY_DIFFICULTY.moderate;
  return {
    id: def.id, name: def.name, capitalName: def.capitalName || '', government: def.government,
    governmentName: GS_GOVERNMENTS[def.government]?.name || def.government, personality: def.personality,
    culture: def.culture, difficulty: diff, identityTrait: GS_TRAITS[def.traits?.[0]]?.name || '',
  };
}

export { GS_COUNTRIES };

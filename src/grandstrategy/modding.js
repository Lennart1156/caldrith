// Caldrith Grand Strategy modding layer: strict bundle validation, transactional registry patches and a safe boot hook.
// Mods are plain JSON data. Nothing is applied until the whole bundle has passed validation.
import * as countriesData from './data_countries.js';
import * as worldData from './data_world.js';
import * as politicsData from './data_politics.js';

export const GS_MOD_SCHEMA = 'caldrith-gs-mod/1';
export const SAFE_ID_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
export const SAFE_MOD_ID_PATTERN = /^[a-z][a-z0-9_-]{1,63}$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const SAFE_KEY = /^[A-Za-z][A-Za-z0-9_]*$/;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const BOOT_STORAGE_KEY = 'gs_mods';

// Triggers implemented by eventCanTrigger() in politics.js (plus harmless aliases used by bundled events).
export const MOD_EVENT_TRIGGERS = [
  'always', 'none', 'food_low', 'food_surplus', 'stability_low', 'stability_mid', 'prestige_high',
  'war_exhaustion', 'trade_boom', 'stability_high', 'low_legitimacy', 'high_corruption', 'unrest',
  'at_war', 'peace', 'urban_crowding', 'migration_pressure', 'dynasty', 'low_military_loyalty',
  'plague_risk', 'low_approval', 'economic_crisis', 'famine', 'urban_disease', 'dynasty_age', 'military_unrest',
];
const EVENT_TRIGGERS = new Set(MOD_EVENT_TRIGGERS);

const MODIFIER_KEYS = new Set([
  'foodMult', 'taxMult', 'tradeMult', 'buildSpeed', 'researchMult', 'diploMult', 'adminMult', 'armyAtk', 'armyDef',
  'orgMult', 'supplyMult', 'navalCap', 'popGrowth', 'devDiscount', 'fortMult', 'recruitment', 'marchSpeed',
  'goldUpkeep', 'goldUpkeepDown', 'prestigePerTurn', 'legitimacyPerTurn', 'corruptionDown', 'ironUp', 'stability',
  'legitimacy', 'unity', 'cultureInfluence', 'religiousInfluence', 'population', 'prestige', 'taxRate',
  'stabilityBonus', 'tax', 'admin', 'recruit', 'research', 'diplo', 'army', 'build', 'supply', 'food', 'trade',
  'approval', 'unrest', 'discount', 'upkeep', 'speed', 'cost', 'costMult', 'armyEquip',
]);
const MOD_OBJECTIVE_KINDS = ['growth', 'prosperity', 'development', 'research', 'diplomacy', 'military', 'stability', 'dynasty'];
const OBJECTIVE_REWARD_KEYS = new Set(['gold', 'prestige', 'influence']);
const SCALAR_EFFECT_KEYS = new Set(['gold', 'stability', 'legitimacy', 'prestige', 'influence', 'population']);
const LAW_EFFECT_KEYS = new Set([...MODIFIER_KEYS, 'stability', 'legitimacy', 'taxRate', 'stabilityBonus']);
const BUILDING_EFFECT_KEYS = new Set([
  'agriculture', 'economy', 'infrastructure', 'fortification', 'education', 'supplyCapacity', 'stability', 'defense',
  'production', 'foodMult', 'researchMult', 'tradeMult', 'taxMult', 'adminMult', 'navalCap', 'supplyMult', 'popGrowth',
  'trade', 'tax', 'industry',
]);
const DECISION_REQ_KEYS = new Set(['admin', 'stability', 'prestige', 'goldLt', 'stabilityLt', 'atWar']);
const SCENARIO_BONUS_KEYS = new Set([
  'gold', 'food', 'timber', 'stone', 'iron', 'horses', 'tools', 'cloth', 'salt', 'luxury', 'stability', 'legitimacy',
  'prestige', 'influence', 'population', ...MODIFIER_KEYS,
]);
const COUNTRY_PERSONALITIES = new Set([
  'expansionist', 'balanced', 'naval', 'defensive', 'economic', 'traditionalist', 'opportunistic', 'diplomatic',
  'industrial', 'isolationist', 'ambitious', 'technological', 'stability',
]);
const GOVERNMENT_MOD_KEYS = new Set(['tax', 'stability', 'admin', 'recruit', 'research', 'diplo', 'legitimacy']);

// Sections applied immediately to the registries used by the simulation.
const RUNTIME_SECTIONS = ['techs', 'focuses', 'events', 'decisions', 'buildings', 'templates', 'mapModes', 'doctrines', 'countryIdentities'];
// Content packs applied to registries before a new campaign starts (warned when loaded mid-game).
const BOOT_SECTIONS = ['terrains', 'governments', 'estates', 'laws', 'victories'];
// Heavy content packs: fully validated and stored, but not patched into fixed world/economy pipelines at runtime.
const STORED_SECTIONS = ['countries', 'provinces', 'scenarios', 'resources', 'policies', 'nationalObjectives'];
const ALL_SECTIONS = [...RUNTIME_SECTIONS, ...BOOT_SECTIONS, ...STORED_SECTIONS];
const SECTION_SHAPE = {
  techs: 'list', focuses: 'list', events: 'list', decisions: 'list', buildings: 'list', templates: 'list',
  mapModes: 'list', laws: 'list', victories: 'list', scenarios: 'list', provinces: 'list', countries: 'list',
  terrains: 'map', governments: 'map', estates: 'map', resources: 'list', policies: 'policy',
  doctrines: 'map', countryIdentities: 'map', nationalObjectives: 'list',
};

const runtimeContext = () => ({
  countries: countriesData,
  world: worldData,
  politics: politicsData,
});

function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function ownKeys(v) { return isPlainObject(v) ? Object.keys(v) : []; }
function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
function isNonEmptyString(v, max = 2000) { return typeof v === 'string' && v.trim().length > 0 && v.length <= max; }
function isFiniteNumber(v) { return typeof v === 'number' && Number.isFinite(v); }
function isIntIn(v, lo, hi) { return Number.isInteger(v) && v >= lo && v <= hi; }
function isNumIn(v, lo, hi) { return isFiniteNumber(v) && v >= lo && v <= hi; }
function isHexColor(v) { return typeof v === 'string' && HEX_COLOR.test(v); }
function safeIdentifier(k) { return typeof k === 'string' && SAFE_KEY.test(k) && !UNSAFE_KEYS.has(k); }
function safeId(v) { return typeof v === 'string' && SAFE_ID_PATTERN.test(v); }
function resourceIds(ctx = null) {
  const w = worldData;
  const ids = new Set([...(w.GS_RESOURCE_IDS || []), ...(w.GS_RESOURCES || []).map(r => r.id)]);
  if (ctx && ctx.resources) for (const r of ctx.resources) ids.add(r);
  return ids;
}
function estateIds(ctx) { return ctx.estates; }
function techIds(ctx) { return ctx.techs; }
function buildingIds(ctx) { return ctx.buildings; }
function countryIds(ctx) { return ctx.countries; }
function provinceIds(ctx) { return ctx.provinces; }
function focusIds(ctx) { return ctx.focuses; }
function existingIdSet(section) {
  const W = worldData, P = politicsData, C = countriesData;
  switch (section) {
    case 'techs': return new Set((P.GS_TECHS || []).map(x => x.id));
    case 'focuses': return new Set((P.GS_FOCUSES || []).map(x => x.id));
    case 'events': return new Set((P.GS_EVENTS || []).map(x => x.id));
    case 'decisions': return new Set((P.GS_DECISIONS || []).map(x => x.id));
    case 'buildings': return new Set((W.GS_BUILDINGS || []).map(x => x.id));
    case 'templates': return new Set((W.GS_TEMPLATES || []).map(x => x.id));
    case 'mapModes': return new Set((W.GS_MAP_MODES || []).map(x => x.id));
    case 'terrains': return new Set(Object.keys(W.GS_TERRAINS || {}));
    case 'governments': return new Set(Object.keys(P.GS_GOVERNMENTS || {}));
    case 'estates': return new Set(Object.keys(P.GS_ESTATES || {}));
    case 'laws': return new Set((P.GS_LAWS || []).map(x => x.id));
    case 'victories': return new Set((W.GS_VICTORIES || []).map(x => x.id));
    case 'doctrines': return new Set(Object.keys(P.GS_DOCTRINES || {}));
    case 'countryIdentities': return new Set(Object.keys(P.GS_TRAITS || {}));
    case 'nationalObjectives': return new Set();
    case 'countries': return new Set((C.GS_COUNTRIES || []).map(x => x.id));
    case 'provinces': return new Set((C.GS_PROVINCE_SEEDS || []).map(x => x.id));
    case 'scenarios': return new Set((W.GS_SCENARIOS || []).map(x => x.id));
    case 'resources': return new Set((W.GS_RESOURCES || []).map(x => x.id));
    case 'policies': {
      const set = new Set();
      for (const [area, list] of Object.entries(W.GS_POLICIES || {})) for (const o of list || []) set.add(`${area}:${o.id}`);
      return set;
    }
    default: return new Set();
  }
}

// ------------------------------------------------------------------ validation helpers
function validateEffects(effects, path, add, ctx, opts = {}) {
  if (effects === undefined) return;
  if (!isPlainObject(effects)) { add(path, 'must be an object of effects.'); return; }
  if (Object.keys(effects).length > 80) { add(path, 'has too many effect keys (max 80).'); return; }
  const {
    allowMods = true, allowOne = false, allowEstate = false, allowRelationAll = false, allowScalar = false,
    scalarKeys = null, modifierOnly = false, keySet = null, fractionalKeys = true,
  } = opts;
  const scalar = scalarKeys || new Set([...SCALAR_EFFECT_KEYS, ...resourceIds(ctx)]);
  for (const key of ownKeys(effects)) {
    const p = `${path}.${key}`, value = effects[key];
    const isNewResourceScalar = resourceIds(ctx).has(key);
    if (!safeIdentifier(key)) { add(p, 'unsafe effect key.'); continue; }
    if (key === 'mods') {
      if (!allowMods) { add(p, 'is not allowed here.'); continue; }
      if (!isPlainObject(value)) { add(p, 'must be an object of modifier values.'); continue; }
      for (const mk of ownKeys(value)) {
        const mp = `${p}.${mk}`;
        if (!safeIdentifier(mk)) { add(mp, 'unsafe modifier key.'); continue; }
        if (!MODIFIER_KEYS.has(mk)) { add(mp, `unknown modifier '${mk}'.`); continue; }
        validateModifierValue(mk, value[mk], mp, add, fractionalKeys);
      }
      continue;
    }
    if (key === 'one') {
      if (!allowOne) { add(p, 'is not allowed here.'); continue; }
      if (!isPlainObject(value)) { add(p, 'must be an object of one-off resource gains.'); continue; }
      const res = resourceIds(ctx);
      for (const rk of ownKeys(value)) {
        if (!res.has(rk) && rk !== 'gold') add(`${p}.${rk}`, `unknown resource '${rk}'.`);
        if (!isNumIn(value[rk], -1e6, 1e6)) add(`${p}.${rk}`, 'must be a finite number between -1,000,000 and 1,000,000.');
      }
      continue;
    }
    if (key === 'estate') {
      if (!allowEstate) { add(p, 'is not allowed here.'); continue; }
      if (!isPlainObject(value)) { add(p, 'must be an object of estate loyalty changes.'); continue; }
      for (const ek of ownKeys(value)) {
        if (!ctx.estates.has(ek)) add(`${p}.${ek}`, `unknown estate '${ek}'.`);
        if (!isNumIn(value[ek], -100, 100)) add(`${p}.${ek}`, 'must be a number between -100 and 100.');
      }
      continue;
    }
    if (key === 'relationAll') {
      if (!allowRelationAll) { add(p, 'is not allowed here.'); continue; }
      if (!isNumIn(value, -100, 100)) add(p, 'must be a number between -100 and 100.');
      continue;
    }
          if (typeof value === 'number') {
      if (keySet) {
        if (!keySet.has(key)) { add(p, `unsupported effect key '${key}'.`); continue; }
        validateModifierValue(key, value, p, add, fractionalKeys);
        continue;
      }
      if (modifierOnly) {
        if (!MODIFIER_KEYS.has(key)) { add(p, `unknown modifier '${key}'.`); continue; }
        validateModifierValue(key, value, p, add, fractionalKeys);
        continue;
      }
      if (allowScalar && scalar.has(key)) { validateScalarValue(key, value, p, add); continue; }
      if (isNewResourceScalar) { validateScalarValue(key, value, p, add); continue; }
      if (MODIFIER_KEYS.has(key)) { validateModifierValue(key, value, p, add, fractionalKeys); continue; }
      add(p, `unsupported effect key '${key}'.`);
      continue;
    }
    add(p, 'must be a number or a supported effect block.');
  }
}
function isFractionalModifier(key) { return /(Mult|Rate|Speed|Discount|Down|Up|Growth|Cap|cost|supply)$/.test(key) && !['stability', 'legitimacy', 'unity', 'prestige'].includes(key); }
function validateModifierValue(key, value, path, add, fractionalAllowed = true) {
  if (!isFiniteNumber(value)) { add(path, 'must be a finite number.'); return; }
  if (fractionalAllowed && isFractionalModifier(key)) {
    if (value < -5 || value > 5) add(path, `modifier '${key}' is out of bounds (between -5 and 5).`);
  } else if (value < -100 || value > 100) add(path, `modifier '${key}' is out of bounds (between -100 and 100).`);
}
function validateScalarValue(key, value, path, add) {
  if (!isFiniteNumber(value)) { add(path, 'must be a finite number.'); return; }
  const bounded = ['stability', 'legitimacy', 'prestige', 'influence'].includes(key);
  const lo = bounded ? -100 : -1e6, hi = bounded ? 100 : 1e6;
  if (value < lo || value > hi) add(path, `effect '${key}' is out of bounds (${lo}..${hi}).`);
}
function validateCost(cost, path, add, ctx, opts = {}) {
  if (cost === undefined) return;
  if (!isPlainObject(cost)) { add(path, 'must be an object of costs.'); return; }
  const allowed = new Set(['gold', 'influence', 'prestige', 'manpower', ...resourceIds(ctx)]);
  for (const k of ownKeys(cost)) {
    if (!allowed.has(k)) { add(`${path}.${k}`, `unknown cost key '${k}'.`); continue; }
    const limit = k === 'influence' || k === 'prestige' ? 1000 : 1e6;
    if (!isNumIn(cost[k], 0, limit)) add(`${path}.${k}`, `must be a non-negative number (max ${limit}).`);
    if (opts.integer && !Number.isInteger(cost[k])) add(`${path}.${k}`, 'must be a whole number.');
  }
}
function validateDate(value, path, add) {
  if (typeof value !== 'string') { add(path, 'must be a YYYY-MM-DD date string.'); return null; }
  const m = value.match(DATE_PATTERN);
  if (!m) { add(path, 'must use the YYYY-MM-DD format.'); return null; }
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (y < 500 || y > 2500) { add(path, 'year must be between 500 and 2500.'); return null; }
  if (mo < 1 || mo > 12) { add(path, 'month must be between 01 and 12.'); return null; }
  const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  if (d < 1 || d > dim) { add(path, `day must be between 01 and ${String(dim).padStart(2, '0')}.`); return null; }
  return y * 10000 + mo * 100 + d;
}
function validateIdField(id, path, add, pattern = SAFE_ID_PATTERN, label = 'id') {
  if (typeof id !== 'string' || !pattern.test(id)) {
    add(path, `${label} must match ${pattern} (lowercase letters, digits, underscores; 2-64 chars).`);
    return false;
  }
  return true;
}
function validateString(value, path, add, max = 2000, label = 'value') {
  if (!isNonEmptyString(value, max)) { add(path, `${label} must be a non-empty string (max ${max} chars).`); return false; }
  return true;
}
function collectErrors(errors) { return (path, msg) => errors.push(`${path}: ${msg}`); }

function validateTech(entry, path, add, ctx) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 120, 'name');
  validateString(entry.branch, `${path}.branch`, add, 80, 'branch');
  if (!isIntIn(entry.era, 1, 3)) add(`${path}.era`, 'must be an integer between 1 and 3.');
  if (!isNumIn(entry.cost, 1, 100000)) add(`${path}.cost`, 'must be between 1 and 100,000.');
  if (!isIntIn(entry.days, 4, 7300)) add(`${path}.days`, 'must be an integer between 4 and 7300.');
  if (!Array.isArray(entry.prereq)) add(`${path}.prereq`, 'must be an array of technology ids.');
  else {
    const seen = new Set();
    for (const [i, pre] of entry.prereq.entries()) {
      const p = `${path}.prereq[${i}]`;
      if (!safeId(pre)) { add(p, 'must be a safe technology id.'); continue; }
      if (pre === entry.id) add(p, 'a technology cannot require itself.');
      if (seen.has(pre)) add(p, `lists prerequisite '${pre}' twice.`);
      seen.add(pre);
      if (!ctx.techs.has(pre)) add(p, `unknown technology '${pre}'.`);
    }
  }
  validateEffects(entry.effects, `${path}.effects`, add, ctx, { allowMods: false, modifierOnly: true, fractionalKeys: true });
  validateString(entry.desc, `${path}.desc`, add, 1000, 'description');
}

function validateFocus(entry, path, add, ctx) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 120, 'name');
  validateString(entry.category, `${path}.category`, add, 80, 'category');
  validateString(entry.desc, `${path}.desc`, add, 1000, 'description');
  if (!isIntIn(entry.days, 1, 3650)) add(`${path}.days`, 'must be an integer between 1 and 3650.');
  validateCost(entry.cost, `${path}.cost`, add, ctx);
  if (entry.country !== undefined) {
    if (!safeId(entry.country)) add(`${path}.country`, 'must be a safe realm id.');
    else if (!ctx.countries.has(entry.country)) add(`${path}.country`, `unknown realm '${entry.country}'.`);
  }
  for (const field of ['prereq', 'exclusive']) {
    if (entry[field] === undefined) continue;
    if (!Array.isArray(entry[field])) { add(`${path}.${field}`, 'must be an array of focus ids.'); continue; }
    const seen = new Set();
    for (const [i, ref] of entry[field].entries()) {
      const p = `${path}.${field}[${i}]`;
      if (!safeId(ref)) { add(p, 'must be a safe focus id.'); continue; }
      if (ref === entry.id) add(p, 'a focus cannot reference itself.');
      if (seen.has(ref)) add(p, `lists '${ref}' twice.`);
      seen.add(ref);
      if (!ctx.focuses.has(ref)) add(p, `unknown national focus '${ref}'.`);
    }
  }
  if (entry.effects === undefined) add(`${path}.effects`, 'is required.');
  else validateEffects(entry.effects, `${path}.effects`, add, ctx, {
    allowMods: true, allowOne: true, allowEstate: false, allowScalar: false, modifierOnly: false,
  });
}

function validateEvent(entry, path, add, ctx) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.title, `${path}.title`, add, 160, 'title');
  if (entry.desc === undefined && entry.text === undefined) add(`${path}.desc`, 'description is required.');
  else { validateString(entry.desc ?? entry.text, `${path}.desc`, add, 1500, 'description'); }
  if (entry.category !== undefined) validateString(entry.category, `${path}.category`, add, 80, 'category');
  if (typeof entry.trigger !== 'string' || !EVENT_TRIGGERS.has(entry.trigger)) {
    add(`${path}.trigger`, `unknown event trigger '${entry.trigger ?? ''}' (supported: ${MOD_EVENT_TRIGGERS.join(', ')}).`);
  }
  if (!isNumIn(entry.weight, 1, 100)) add(`${path}.weight`, 'must be between 1 and 100.');
  if (entry.cooldownDays !== undefined && !isIntIn(entry.cooldownDays, 0, 36500)) add(`${path}.cooldownDays`, 'must be an integer between 0 and 36,500.');
  if (!Array.isArray(entry.choices) || entry.choices.length < 1 || entry.choices.length > 6) {
    add(`${path}.choices`, 'must be an array of 1 to 6 choices.'); return;
  }
  for (const [i, ch] of entry.choices.entries()) {
    const cp = `${path}.choices[${i}]`;
    if (!isPlainObject(ch)) { add(cp, 'must be an object.'); continue; }
    validateString(ch.text, `${cp}.text`, add, 300, 'choice text');
    if (ch.effects === undefined) add(`${cp}.effects`, 'is required.');
    else validateEffects(ch.effects, `${cp}.effects`, add, ctx, {
      allowMods: true, allowOne: false, allowEstate: true, allowRelationAll: true, allowScalar: true,
    });
  }
}

function validateDecision(entry, path, add, ctx) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 140, 'name');
  validateString(entry.desc, `${path}.desc`, add, 1000, 'description');
  validateCost(entry.cost, `${path}.cost`, add, ctx);
  if (entry.req !== undefined) {
    if (!isPlainObject(entry.req)) add(`${path}.req`, 'must be an object of requirements.');
    else for (const k of ownKeys(entry.req)) {
      if (!DECISION_REQ_KEYS.has(k)) add(`${path}.req.${k}`, `unsupported requirement key '${k}'.`);
      else if (!isNumIn(entry.req[k], k === 'goldLt' ? 0 : 0, k === 'goldLt' ? 100000 : 100)) add(`${path}.req.${k}`, 'requirement value is out of bounds.');
    }
  }
  if (entry.effects === undefined) add(`${path}.effects`, 'is required.');
  else validateEffects(entry.effects, `${path}.effects`, add, ctx, {
    allowMods: true, allowOne: false, allowEstate: true, allowRelationAll: false, allowScalar: true,
  });
  if (!isIntIn(entry.cooldownDays ?? 180, 0, 36500)) add(`${path}.cooldownDays`, 'must be an integer between 0 and 36,500.');
}

function validateBuilding(entry, path, add, ctx) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 120, 'name');
  validateString(entry.desc, `${path}.desc`, add, 1000, 'description');
  validateCost(entry.cost, `${path}.cost`, add, ctx);
  if (entry.cost === undefined) add(`${path}.cost`, 'is required.');
  if (!isIntIn(entry.days, 1, 3650)) add(`${path}.days`, 'must be an integer between 1 and 3650.');
  if (!isIntIn(entry.maxLevel ?? 1, 1, 20)) add(`${path}.maxLevel`, 'must be an integer between 1 and 20.');
  if (entry.requiresCoast !== undefined && typeof entry.requiresCoast !== 'boolean') add(`${path}.requiresCoast`, 'must be true or false.');
  if (entry.requires !== undefined) {
    if (!isPlainObject(entry.requires)) add(`${path}.requires`, 'must be an object mapping building ids to levels.');
    else for (const k of ownKeys(entry.requires)) {
      const rp = `${path}.requires.${k}`;
      if (!ctx.buildings.has(k)) add(rp, `unknown building '${k}'.`);
      if (!isIntIn(entry.requires[k], 1, 20)) add(rp, 'required level must be an integer between 1 and 20.');
    }
  }
  if (entry.requiresTech !== undefined) {
    if (!safeId(entry.requiresTech)) add(`${path}.requiresTech`, 'must be a safe technology id.');
    else if (!ctx.techs.has(entry.requiresTech)) add(`${path}.requiresTech`, `unknown technology '${entry.requiresTech}'.`);
  }
  if (entry.effects === undefined) add(`${path}.effects`, 'is required.');
  else if (!isPlainObject(entry.effects)) add(`${path}.effects`, 'must be an object.');
  else {
    for (const k of ownKeys(entry.effects)) {
      const ep = `${path}.effects.${k}`;
      if (!BUILDING_EFFECT_KEYS.has(k) && !safeIdentifier(k)) { add(ep, 'unsafe building effect key.'); continue; }
      if (!BUILDING_EFFECT_KEYS.has(k)) { add(ep, `unsupported building effect '${k}'.`); continue; }
      if (!isFiniteNumber(entry.effects[k])) { add(ep, 'must be a finite number.'); continue; }
      const abs = Math.abs(entry.effects[k]);
      if (/(Mult|Rate|Bonus|Discount|speed|power|capacity|growth|Up|Down)/i.test(k) ? abs > 10 : abs > 100) add(ep, 'effect value is out of bounds.');
    }
  }
  if (entry.icon !== undefined && !safeIdentifier(entry.icon)) add(`${path}.icon`, 'must be a safe icon id.');
}

function validateTemplate(entry, path, add, ctx) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 120, 'name');
  validateString(entry.desc, `${path}.desc`, add, 1000, 'description');
  if (!isPlainObject(entry.units)) add(`${path}.units`, 'must be an object mapping unit types to counts.');
  else {
    const allowedUnits = new Set(['infantry', 'cavalry', 'artillery']);
    for (const t of worldData.GS_TEMPLATES || []) for (const k of Object.keys(t.units || {})) allowedUnits.add(k);
    let total = 0;
    for (const k of ownKeys(entry.units)) {
      const up = `${path}.units.${k}`;
      if (!allowedUnits.has(k)) add(up, `unknown unit type '${k}'.`);
      if (!isIntIn(entry.units[k], 0, 200)) add(up, 'must be an integer between 0 and 200.');
      else total += entry.units[k];
    }
    if (total < 1 || total > 300) add(`${path}.units`, 'must contain between 1 and 300 regiments in total.');
  }
  for (const k of ['speed', 'attack', 'defense']) if (!isNumIn(entry[k], 0.1, 5)) add(`${path}.${k}`, 'must be between 0.1 and 5.');
  if (!isNumIn(entry.costPerReg, 1, 1000)) add(`${path}.costPerReg`, 'must be between 1 and 1000.');
  if (entry.upkeepMult !== undefined && !isNumIn(entry.upkeepMult, 0.1, 10)) add(`${path}.upkeepMult`, 'must be between 0.1 and 10.');
  if (entry.requiresTech !== undefined) {
    if (!safeId(entry.requiresTech)) add(`${path}.requiresTech`, 'must be a safe technology id.');
    else if (!ctx.techs.has(entry.requiresTech)) add(`${path}.requiresTech`, `unknown technology '${entry.requiresTech}'.`);
  }
}

function validateMapMode(entry, path, add) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 80, 'name');
  validateString(entry.desc, `${path}.desc`, add, 400, 'description');
  if (entry.legend !== undefined) {
    if (!Array.isArray(entry.legend) || entry.legend.length > 30) add(`${path}.legend`, 'must be an array of at most 30 legend entries.');
    else for (const [i, lg] of entry.legend.entries()) {
      const lp = `${path}.legend[${i}]`;
      if (!isPlainObject(lg)) { add(lp, 'must be an object.'); continue; }
      if (!isHexColor(lg.color) && !(typeof lg.color === 'string' && /^rgba?\([\d.,\s%]+\)$/i.test(lg.color))) add(`${lp}.color`, 'must be a hex colour like #aabbcc.');
      validateString(lg.label, `${lp}.label`, add, 120, 'legend label');
    }
  }
}

function validateScenario(entry, path, add, ctx) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 160, 'name');
  validateString(entry.desc, `${path}.desc`, add, 1000, 'description');
  validateString(entry.objective, `${path}.objective`, add, 600, 'objective');
  const start = validateDate(entry.startDate, `${path}.startDate`, add);
  const end = validateDate(entry.endDate, `${path}.endDate`, add);
  if (start && end && start >= end) add(`${path}.endDate`, 'must be after startDate.');
  if (!isNumIn(entry.playerTreasury, 0, 1e6)) add(`${path}.playerTreasury`, 'must be between 0 and 1,000,000.');
  if (entry.bonus !== undefined) {
    if (!isPlainObject(entry.bonus)) add(`${path}.bonus`, 'must be an object.');
    else for (const k of ownKeys(entry.bonus)) {
      const bp = `${path}.bonus.${k}`;
      if (!SCENARIO_BONUS_KEYS.has(k) && !resourceIds(ctx).has(k)) { add(bp, `unsupported scenario bonus '${k}'.`); continue; }
      if (!isFiniteNumber(entry.bonus[k])) { add(bp, 'must be a finite number.'); continue; }
      if (/(Mult|Rate|Speed|Discount|Growth|Cap)/.test(k) ? Math.abs(entry.bonus[k]) > 5 : Math.abs(entry.bonus[k]) > 1e6) add(bp, 'bonus value is out of bounds.');
    }
  }
}

function validateProvince(entry, path, add, ctx) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 120, 'name');
  if (!safeId(entry.country)) add(`${path}.country`, 'must be a safe realm id.');
  else if (!ctx.countries.has(entry.country)) add(`${path}.country`, `unknown realm '${entry.country}'.`);
  if (!isNumIn(entry.lon, -180, 180)) add(`${path}.lon`, 'must be between -180 and 180.');
  if (!isNumIn(entry.lat, -90, 90)) add(`${path}.lat`, 'must be between -90 and 90.');
  if (!ctx.terrains.has(entry.terrain)) add(`${path}.terrain`, `unknown terrain '${entry.terrain ?? ''}'.`);
  if (entry.resource !== undefined) {
    const allowed = new Set([...resourceIds(ctx), 'grain', 'fish']);
    if (typeof entry.resource !== 'string' || !allowed.has(entry.resource)) add(`${path}.resource`, `unknown resource '${entry.resource ?? ''}'.`);
  }
  if (entry.capital !== undefined && typeof entry.capital !== 'boolean') add(`${path}.capital`, 'must be true or false.');
}

function validateCountry(entry, path, add, ctx) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 120, 'name');
  validateString(entry.short, `${path}.short`, add, 60, 'short name');
  validateString(entry.desc, `${path}.desc`, add, 1000, 'description');
  if (!isHexColor(entry.color)) add(`${path}.color`, 'must be a hex colour like #aabbcc.');
  if (!isHexColor(entry.color2)) add(`${path}.color2`, 'must be a hex colour like #aabbcc.');
  if (!safeId(entry.capital)) add(`${path}.capital`, 'must be a safe province id.');
  else if (!ctx.provinces.has(entry.capital)) add(`${path}.capital`, `unknown province '${entry.capital}'.`);
  if (!ctx.governments.has(entry.government)) add(`${path}.government`, `unknown government '${entry.government ?? ''}'.`);
  validateString(entry.culture, `${path}.culture`, add, 80, 'culture');
  validateString(entry.religion, `${path}.religion`, add, 80, 'religion');
  if (typeof entry.personality !== 'string' || !COUNTRY_PERSONALITIES.has(entry.personality)) add(`${path}.personality`, `unsupported personality '${entry.personality ?? ''}'.`);
  if (!Array.isArray(entry.traits)) add(`${path}.traits`, 'must be an array of national trait ids.');
  else for (const [i, tr] of entry.traits.entries()) {
    if (typeof tr !== 'string' || !(ctx.traits ? ctx.traits.has(tr) : politicsData.GS_TRAITS?.[tr])) add(`${path}.traits[${i}]`, `unknown national trait '${tr}'.`);
  }
  for (const role of ['ruler', 'heir']) {
    const r = entry[role], rp = `${path}.${role}`;
    if (!isPlainObject(r)) { add(rp, 'must be an object.'); continue; }
    validateString(r.name, `${rp}.name`, add, 80, 'name');
    if (!isIntIn(r.age, role === 'ruler' ? 16 : 0, 120)) add(`${rp}.age`, `must be an integer between ${role === 'ruler' ? 16 : 0} and 120.`);
    for (const stat of ['adm', 'dip', 'mil']) if (!isIntIn(r[stat], 1, 10)) add(`${rp}.${stat}`, 'must be an integer between 1 and 10.');
    validateString(r.dynasty, `${rp}.dynasty`, add, 80, 'dynasty');
    if (!Array.isArray(r.traits)) add(`${rp}.traits`, 'must be an array of strings.');
    else for (const [i, tr] of r.traits.entries()) if (!isNonEmptyString(tr, 60)) add(`${rp}.traits[${i}]`, 'must be a non-empty string.');
  }
}

function validateResource(entry, path, add) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 120, 'name');
  if (!isHexColor(entry.color)) add(`${path}.color`, 'must be a hex colour like #aabbcc.');
  if (!isNumIn(entry.basePrice, 0.01, 1000)) add(`${path}.basePrice`, 'must be between 0.01 and 1000.');
}

function validateTerrain(entry, path, add) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 120, 'name');
  for (const k of ['food', 'build', 'defense', 'supply']) if (!isNumIn(entry[k], 0.1, 3)) add(`${path}.${k}`, 'must be between 0.1 and 3.');
  if (!isNumIn(entry.elevation, 0, 1)) add(`${path}.elevation`, 'must be between 0 and 1.');
  if (!isHexColor(entry.color)) add(`${path}.color`, 'must be a hex colour like #aabbcc.');
}

function validateGovernment(entry, path, add) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 120, 'name');
  validateString(entry.desc, `${path}.desc`, add, 1000, 'description');
  if (!isPlainObject(entry.mods)) add(`${path}.mods`, 'must be an object of government modifiers.');
  else for (const k of ownKeys(entry.mods)) {
    if (!GOVERNMENT_MOD_KEYS.has(k)) add(`${path}.mods.${k}`, `unknown government modifier '${k}'.`);
    else if (!isNumIn(entry.mods[k], -5, 5)) add(`${path}.mods.${k}`, 'must be between -5 and 5.');
  }
}

function validateEstate(entry, path, add) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 120, 'name');
  validateString(entry.desc, `${path}.desc`, add, 1000, 'description');
  for (const k of ['influence', 'loyalty', 'wealth']) if (!isNumIn(entry[k], 0, 100)) add(`${path}.${k}`, 'must be between 0 and 100.');
}

function validateLaw(entry, path, add, ctx) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 120, 'name');
  if (!Array.isArray(entry.options) || entry.options.length < 2 || entry.options.length > 8) {
    add(`${path}.options`, 'must contain between 2 and 8 law options.'); return;
  }
  const seen = new Set();
  for (const [i, opt] of entry.options.entries()) {
    const op = `${path}.options[${i}]`;
    if (!isPlainObject(opt)) { add(op, 'must be an object.'); continue; }
    if (validateIdField(opt.id, `${op}.id`, add, SAFE_ID_PATTERN, 'option id')) {
      if (seen.has(opt.id)) add(`${op}.id`, `duplicate option id '${opt.id}'.`);
      seen.add(opt.id);
    }
    validateString(opt.name, `${op}.name`, add, 120, 'name');
    validateString(opt.desc, `${op}.desc`, add, 600, 'description');
    validateEffects(opt.effects, `${op}.effects`, add, ctx, {
      allowMods: false, allowEstate: true, allowScalar: false, keySet: LAW_EFFECT_KEYS, fractionalKeys: true,
    });
    if (opt.estates !== undefined) {
      if (!isPlainObject(opt.estates)) add(`${op}.estates`, 'must be an object of estate loyalty changes.');
      else for (const ek of ownKeys(opt.estates)) {
        if (!ctx.estates.has(ek)) add(`${op}.estates.${ek}`, `unknown estate '${ek}'.`);
        if (!isNumIn(opt.estates[ek], -100, 100)) add(`${op}.estates.${ek}`, 'must be a number between -100 and 100.');
      }
    }
  }
}

function validatePolicy(entry, path, add, ctx) {
  if (!isPlainObject(entry)) { add(path, 'must be an object with area, id, name, desc and effects.'); return; }
  if (!safeId(entry.area)) add(`${path}.area`, 'must be a safe policy area id.');
  validateString(entry.name, `${path}.name`, add, 120, 'name');
  validateString(entry.desc, `${path}.desc`, add, 600, 'description');
  validateEffects(entry.effects, `${path}.effects`, add, ctx, {
    allowMods: false, allowEstate: true, allowScalar: false, keySet: LAW_EFFECT_KEYS, fractionalKeys: true,
  });
}

function validateVictory(entry, path, add) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 120, 'name');
  validateString(entry.desc, `${path}.desc`, add, 600, 'description');
}

function validateDoctrine(entry, path, add, ctx) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 120, 'name');
  validateString(entry.desc, `${path}.desc`, add, 1000, 'description');
  if (!isPlainObject(entry.effects)) add(`${path}.effects`, 'must be an object of doctrine modifiers.');
  else {
    if (Object.keys(entry.effects).length === 0) add(`${path}.effects`, 'must contain at least one modifier.');
    validateEffects(entry.effects, `${path}.effects`, add, ctx, { allowMods: false, modifierOnly: true, fractionalKeys: true });
  }
  if (entry.cost === undefined) add(`${path}.cost`, 'is required (for example { "influence": 15 }).');
  else validateCost(entry.cost, `${path}.cost`, add, ctx);
}

function validateCountryIdentity(entry, path, add) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 120, 'name');
  validateString(entry.desc, `${path}.desc`, add, 1000, 'description');
  if (!isPlainObject(entry.mods)) { add(`${path}.mods`, 'must be an object of national trait modifiers.'); return; }
  const keys = ownKeys(entry.mods);
  if (keys.length === 0) add(`${path}.mods`, 'must contain at least one modifier.');
  if (keys.length > 20) add(`${path}.mods`, 'has too many modifiers (max 20).');
  for (const mk of keys) {
    const mp = `${path}.mods.${mk}`;
    if (!safeIdentifier(mk)) { add(mp, 'unsafe modifier key.'); continue; }
    if (!MODIFIER_KEYS.has(mk)) { add(mp, `unknown modifier '${mk}'.`); continue; }
    validateModifierValue(mk, entry.mods[mk], mp, add, true);
  }
}

function validateNationalObjective(entry, path, add) {
  if (!isPlainObject(entry)) { add(path, 'must be an object.'); return; }
  validateString(entry.name, `${path}.name`, add, 140, 'name');
  validateString(entry.desc, `${path}.desc`, add, 1000, 'description');
  if (!MOD_OBJECTIVE_KINDS.includes(entry.kind)) add(`${path}.kind`, `must be one of: ${MOD_OBJECTIVE_KINDS.join(', ')}.`);
  if (!isNumIn(entry.target, 0, 1e6)) add(`${path}.target`, 'must be between 0 and 1,000,000.');
  if (!isPlainObject(entry.reward)) add(`${path}.reward`, 'must be an object with gold, prestige and/or influence rewards.');
  else {
    const keys = ownKeys(entry.reward);
    if (keys.length === 0) add(`${path}.reward`, 'must contain at least one of gold, prestige or influence.');
    for (const k of keys) {
      if (!OBJECTIVE_REWARD_KEYS.has(k)) { add(`${path}.reward.${k}`, `unsupported reward key '${k}' (allowed: gold, prestige, influence).`); continue; }
      if (!isNumIn(entry.reward[k], 0, 100000)) add(`${path}.reward.${k}`, 'must be between 0 and 100,000.');
    }
  }
}

const SECTION_VALIDATOR = {
  techs: validateTech, focuses: validateFocus, events: validateEvent, decisions: validateDecision, buildings: validateBuilding,
  templates: validateTemplate, mapModes: validateMapMode, scenarios: validateScenario, provinces: validateProvince,
  countries: validateCountry, resources: validateResource, terrains: validateTerrain, governments: validateGovernment,
  estates: validateEstate, laws: validateLaw, policies: validatePolicy, victories: validateVictory,
  doctrines: validateDoctrine, countryIdentities: validateCountryIdentity, nationalObjectives: validateNationalObjective,
};

// Build the complete final id sets before validating cross-references inside the bundle.
function buildFinalSets(rawSections) {
  const W = worldData, P = politicsData, C = countriesData;
  const idsOf = (arr) => new Set((arr || []).map(x => x.id));
  const merged = (base, sec) => new Set([...idsOf(base), ...((sec.add || []).map(x => x.id)), ...((sec.replace || []).map(x => x.id))]);
  const ctx = {
    techs: merged(P.GS_TECHS, rawSections.techs || {}),
    focuses: merged(P.GS_FOCUSES, rawSections.focuses || {}),
    buildings: merged(W.GS_BUILDINGS, rawSections.buildings || {}),
    countries: merged(C.GS_COUNTRIES, rawSections.countries || {}),
    provinces: merged(C.GS_PROVINCE_SEEDS, rawSections.provinces || {}),
    terrains: merged(Object.keys(W.GS_TERRAINS || {}).map(id => ({ id })), rawSections.terrains || {}),
    governments: merged(Object.keys(P.GS_GOVERNMENTS || {}).map(id => ({ id })), rawSections.governments || {}),
    estates: merged(Object.keys(P.GS_ESTATES || {}).map(id => ({ id })), rawSections.estates || {}),
    laws: merged(P.GS_LAWS, rawSections.laws || {}),
    resources: merged(worldData.GS_RESOURCES, rawSections.resources || {}),
    traits: merged(Object.keys(P.GS_TRAITS || {}).map(id => ({ id })), rawSections.countryIdentities || {}),
  };
  return ctx;
}

function validateCrossReferences(rawSections, ctx, add) {
  // Countries <-> provinces consistency (for additions/replacements in the stored content packs).
  if (rawSections.countries || rawSections.provinces) {
    const C = countriesData, existingCountries = C.GS_COUNTRIES || [], existingProvinces = C.GS_PROVINCE_SEEDS || [];
    const finalCountries = new Map(existingCountries.map(c => [c.id, c]));
    const finalProvinces = new Map(existingProvinces.map(p => [p.id, p]));
    for (const arr of [...(rawSections.countries?.add || []), ...(rawSections.countries?.replace || [])]) {
      if (isPlainObject(arr) && typeof arr.id === 'string') finalCountries.set(arr.id, arr);
    }
    for (const arr of [...(rawSections.provinces?.add || []), ...(rawSections.provinces?.replace || [])]) {
      if (isPlainObject(arr) && typeof arr.id === 'string') finalProvinces.set(arr.id, arr);
    }
    for (const c of finalCountries.values()) {
      if (!isPlainObject(c) || typeof c.capital !== 'string') continue;
      const cap = finalProvinces.get(c.capital);
      if (!cap) add(`content.countries.${c.id}.capital`, `capital province '${c.capital}' does not exist.`);
      else if (cap.country !== c.id) add(`content.countries.${c.id}.capital`, `capital province '${c.capital}' belongs to '${cap.country ?? 'nobody'}'.`);
    }
    for (const p of finalProvinces.values()) {
      if (!isPlainObject(p) || typeof p.country !== 'string') continue;
      if (!finalCountries.has(p.country)) add(`content.provinces.${p.id}.country`, `unknown realm '${p.country}'.`);
    }
  }
  // Technology and focus dependency cycles (existing data is acyclic; only need to check if the bundle touches them).
  const checkCycle = (label, nodes, edges, pathPrefix) => {
    const state = new Map();
    const visit = (id, stack) => {
      if (state.get(id) === 2) return;
      if (state.get(id) === 1) { add(`${pathPrefix}.${id}`, `cyclic ${label} prerequisites: ${[...stack, id].join(' -> ')}.`); return; }
      state.set(id, 1); stack.push(id);
      for (const n of edges.get(id) || []) if (nodes.has(n)) visit(n, stack);
      stack.pop(); state.set(id, 2);
    };
    for (const id of nodes) visit(id, []);
  };
  if (rawSections.techs) {
    const nodes = new Set(ctx.techs), edges = new Map();
    for (const t of politicsData.GS_TECHS || []) edges.set(t.id, t.prereq || []);
    for (const arr of [rawSections.techs.add, rawSections.techs.replace]) for (const t of arr) if (isPlainObject(t) && t.id) edges.set(t.id, Array.isArray(t.prereq) ? t.prereq : []);
    checkCycle('technology', nodes, edges, 'content.techs');
  }
  if (rawSections.focuses) {
    const nodes = new Set(ctx.focuses), edges = new Map();
    for (const f of politicsData.GS_FOCUSES || []) edges.set(f.id, f.prereq || []);
    for (const arr of [rawSections.focuses.add, rawSections.focuses.replace]) for (const f of arr) if (isPlainObject(f) && f.id) edges.set(f.id, Array.isArray(f.prereq) ? f.prereq : []);
    checkCycle('focus', nodes, edges, 'content.focuses');
  }
}

// ------------------------------------------------------------------ public validation
export function validateModBundle(bundle) {
  const errors = [], warnings = [];
  const add = collectErrors(errors);
  const plan = { schema: GS_MOD_SCHEMA, id: null, name: null, version: null, author: null, description: null, sections: {}, warnings, errors };
  if (!isPlainObject(bundle)) {
    add('bundle', 'must be a JSON object.');
    return { ok: false, errors, warnings: [], plan: null };
  }
  if (bundle.schema !== GS_MOD_SCHEMA) add('schema', `must be "${GS_MOD_SCHEMA}".`);
  if (typeof bundle.id !== 'string' || !SAFE_MOD_ID_PATTERN.test(bundle.id)) add('id', 'must match lowercase letters, digits, underscores or hyphens (2-64 chars).');
  validateString(bundle.name, 'name', add, 120, 'name');
  validateString(bundle.version, 'version', add, 40, 'version');
  if (bundle.author !== undefined && !isNonEmptyString(bundle.author, 120)) add('author', 'must be a non-empty string (max 120 chars).');
  if (bundle.description !== undefined && !isNonEmptyString(bundle.description, 2000)) add('description', 'must be a non-empty string (max 2000 chars).');
  // Reject unknown top-level fields that are likely mistakes, while allowing metadata-ish extras starting with x_ or _.
  for (const k of ownKeys(bundle)) {
    if (['schema', 'id', 'name', 'version', 'author', 'description', 'content'].includes(k)) continue;
    if (!/^[xX]_/.test(k)) add(k, 'unknown top-level field (use x_ prefix for custom metadata).');
  }
  if (!isPlainObject(bundle.content)) {
    add('content', 'must be an object with content sections.');
    return { ok: false, errors, warnings, plan: null };
  }
  let contentCount = 0;
  const rawSections = {};
  for (const sec of ownKeys(bundle.content)) {
    if (!ALL_SECTIONS.includes(sec)) { add(`content.${sec}`, `unknown content section (allowed: ${ALL_SECTIONS.join(', ')}).`); continue; }
    const value = bundle.content[sec];
    if (!isPlainObject(value)) { add(`content.${sec}`, 'must be an object with add and/or replace arrays.'); continue; }
    for (const k of ownKeys(value)) if (!['add', 'replace'].includes(k)) add(`content.${sec}.${k}`, 'unknown section key (only add and replace are allowed).');
    const secObj = { add: [], replace: [] };
    for (const op of ['add', 'replace']) {
      if (value[op] === undefined) continue;
      if (!Array.isArray(value[op])) { add(`content.${sec}.${op}`, 'must be an array.'); continue; }
      if (value[op].length > 500) { add(`content.${sec}.${op}`, 'must contain at most 500 entries.'); continue; }
      for (const [i, entry] of value[op].entries()) {
        const ep = `content.${sec}.${op}[${i}]`;
        if (!isPlainObject(entry)) { add(ep, 'must be an object.'); continue; }
        const idField = SECTION_SHAPE[sec] === 'list' || SECTION_SHAPE[sec] === 'map' || SECTION_SHAPE[sec] === 'policy' ? 'id' : null;
        if (idField) {
          if (!validateIdField(entry.id, `${ep}.id`, add)) continue;
        } else continue;
        secObj[op].push(entry);
        contentCount++;
      }
    }
    rawSections[sec] = secObj;
  }
  if (!contentCount && errors.length === 0) add('content', 'must contain at least one content entry.');

  // Duplicate and collision checks per section, using existing registry ids.
  for (const sec of Object.keys(rawSections)) {
    const secObj = rawSections[sec], existing = existingIdSet(sec), shape = SECTION_SHAPE[sec];
    const keyOf = shape === 'policy' ? (e) => `${e.area}:${e.id}` : (e) => e.id;
    const addKeys = new Set(), replaceKeys = new Set();
    for (const [op, targetSet] of [['add', addKeys], ['replace', replaceKeys]]) {
      for (const [i, entry] of secObj[op].entries()) {
        const key = keyOf(entry), path = `content.${sec}.${op}[${i}]`;
        if (shape === 'policy') {
          if (!safeId(entry.area)) { add(`${path}.area`, 'must be a safe policy area id.'); continue; }
          if (!validateIdField(entry.id, `${path}.id`, add)) continue;
        }
        if (targetSet.has(key)) add(path, `duplicate id '${key}' in ${sec}.${op}.`);
        targetSet.add(key);
        if (op === 'add' && existing.has(key)) add(`${path}.id`, `'${key}' already exists; use replace instead of add.`);
        if (op === 'replace' && !existing.has(key)) {
          add(`${path}.id`, `'${key}' does not exist in the base game; use add instead of replace.`);
        }
      }
    }
    for (const key of addKeys) if (replaceKeys.has(key)) add(`content.${sec}`, `'${key}' appears in both add and replace.`);
  }

  const ctx = buildFinalSets(rawSections);
  validateCrossReferences(rawSections, ctx, add);

  // Content validation.
  for (const sec of Object.keys(rawSections)) {
    const validator = SECTION_VALIDATOR[sec];
    for (const op of ['add', 'replace']) {
      for (const [i, entry] of rawSections[sec][op].entries()) {
        const path = `content.${sec}.${op}[${i}]`;
        try { validator(entry, path, add, ctx); } catch (err) { add(path, 'validation failed: ' + (err?.message || err)); }
      }
    }
  }

  // Warnings about sections that are boot-only or stored-only.
  for (const sec of Object.keys(rawSections)) {
    if (BOOT_SECTIONS.includes(sec)) warnings.push(`Section '${sec}' is a boot content pack: it applies to new campaigns only.`);
    if (STORED_SECTIONS.includes(sec)) warnings.push(`Section '${sec}' was validated and stored as a boot content pack; this layer does not patch it into the running world/economy.`);
    if (sec === 'policies') warnings.push(`Policy options in new areas may need campaign integration before their effects apply.`);
  }
  if (errors.length) return { ok: false, errors, warnings, plan: null };
  plan.id = bundle.id; plan.name = bundle.name; plan.version = bundle.version;
  plan.author = bundle.author ?? null; plan.description = bundle.description ?? null;
  plan.sections = rawSections;
  return { ok: true, errors: [], warnings, plan };
}

// ------------------------------------------------------------------ registry mutation and snapshots
const mutableRegistry = () => ({
  techs: politicsData.GS_TECHS, techMap: politicsData.GS_TECH_BY_ID,
  focuses: politicsData.GS_FOCUSES, focusMap: politicsData.GS_FOCUS_BY_ID,
  events: politicsData.GS_EVENTS, eventMap: politicsData.GS_EVENT_BY_ID,
  decisions: politicsData.GS_DECISIONS, decisionMap: politicsData.GS_DECISION_BY_ID,
  buildings: worldData.GS_BUILDINGS, buildingMap: worldData.GS_BUILDING_BY_ID,
  templates: worldData.GS_TEMPLATES, templateMap: worldData.GS_TEMPLATE_BY_ID,
  mapModes: worldData.GS_MAP_MODES,
  terrains: worldData.GS_TERRAINS,
  governments: politicsData.GS_GOVERNMENTS,
  estates: politicsData.GS_ESTATES, estateKeys: politicsData.GS_ESTATE_KEYS,
  laws: politicsData.GS_LAWS, lawMap: politicsData.GS_LAW_BY_ID,
  victories: worldData.GS_VICTORIES,
  doctrines: politicsData.GS_DOCTRINES, doctrineKeys: politicsData.GS_DOCTRINE_KEYS,
  traits: politicsData.GS_TRAITS,
});
// GS_ESTATE_KEYS is a live binding in data_politics.js. When it is missing, fall back to Object.keys of GS_ESTATES.
function estateKeysArray() {
  if (Array.isArray(politicsData.GS_ESTATE_KEYS)) return politicsData.GS_ESTATE_KEYS;
  return Object.keys(politicsData.GS_ESTATES || {});
}
function captureMutable() {
  const R = mutableRegistry(), snap = {};
  for (const [k, target] of Object.entries(R)) snap[k] = clone(target);
  snap.estateKeys = clone(estateKeysArray());
  return snap;
}
function restoreMutable(snap) {
  const R = mutableRegistry();
  for (const [k, target] of Object.entries(R)) {
    if (Array.isArray(target) && Array.isArray(snap[k])) target.splice(0, target.length, ...clone(snap[k]));
    else if (isPlainObject(target) && isPlainObject(snap[k])) {
      for (const key of Object.keys(target)) delete target[key];
      Object.assign(target, clone(snap[k]));
    }
  }
  const keys = estateKeysArray();
  if (Array.isArray(keys) && Array.isArray(snap.estateKeys)) keys.splice(0, keys.length, ...clone(snap.estateKeys));
}
function rebuildListAndMap(list, map) {
  if (!isPlainObject(map)) return;
  for (const key of Object.keys(map)) delete map[key];
  for (const item of list) if (item && typeof item.id === 'string') map[item.id] = item;
}
function applyListSection(list, map, entries) {
  if (!Array.isArray(list)) throw new Error('Registry list is unavailable.');
  let order = list.map(x => x.id);
  for (const entry of entries.add || []) { list.push(entry); order.push(entry.id); }
  for (const entry of entries.replace || []) {
    const idx = list.findIndex(x => x.id === entry.id);
    if (idx < 0) throw new Error(`Replace target '${entry.id}' disappeared.`);
    list[idx] = entry; // replace in place keeps registry order stable
  }
  rebuildListAndMap(list, map);
}
function applyMapSection(obj, entries, { estateKeys = null, keyList = null } = {}) {
  if (!isPlainObject(obj)) throw new Error('Registry map is unavailable.');
  for (const entry of [...(entries.add || []), ...(entries.replace || [])]) {
    const { id, ...rest } = entry;
    if (obj[id] !== undefined && (entries.add || []).includes(entry)) throw new Error(`Registry key '${id}' already exists.`);
    obj[id] = rest;
    if (estateKeys && !estateKeys.includes(id)) estateKeys.push(id);
    if (keyList && !keyList.includes(id)) keyList.push(id);
  }
}
function applyLawsSection(entries) {
  const list = politicsData.GS_LAWS, map = politicsData.GS_LAW_BY_ID;
  if (!Array.isArray(list) || !isPlainObject(map)) throw new Error('Law registry is unavailable.');
  for (const entry of entries.add || []) list.push(entry);
  for (const entry of entries.replace || []) {
    const idx = list.findIndex(x => x.id === entry.id);
    if (idx < 0) throw new Error(`Replace target '${entry.id}' disappeared.`);
    list[idx] = entry;
  }
  rebuildListAndMap(list, map);
}

let baseSnapshot = null;
let loadedMods = [];
let storedPacks = [];

function applyPlan(plan, opts = {}) {
  const sec = plan.sections;
  const warnings = [...plan.warnings];
  const applied = [], stored = [];
  const before = captureMutable();
  try {
    const mutate = (fn) => { if (!opts.dryRun) fn(); };
    mutate(() => {
      // Runtime content.
      if (sec.techs) applyListSection(politicsData.GS_TECHS, politicsData.GS_TECH_BY_ID, sec.techs);
      if (sec.focuses) applyListSection(politicsData.GS_FOCUSES, politicsData.GS_FOCUS_BY_ID, sec.focuses);
      if (sec.events) applyListSection(politicsData.GS_EVENTS, politicsData.GS_EVENT_BY_ID, sec.events);
      if (sec.decisions) applyListSection(politicsData.GS_DECISIONS, politicsData.GS_DECISION_BY_ID, sec.decisions);
      if (sec.buildings) applyListSection(worldData.GS_BUILDINGS, worldData.GS_BUILDING_BY_ID, sec.buildings);
      if (sec.templates) applyListSection(worldData.GS_TEMPLATES, worldData.GS_TEMPLATE_BY_ID, sec.templates);
      if (sec.mapModes) applyListSection(worldData.GS_MAP_MODES, null, sec.mapModes);
      if (sec.doctrines) applyMapSection(politicsData.GS_DOCTRINES, sec.doctrines, { keyList: politicsData.GS_DOCTRINE_KEYS });
      if (sec.countryIdentities) applyMapSection(politicsData.GS_TRAITS, sec.countryIdentities);
      // Boot content packs: safe to patch before state creation; mid-game they only affect new campaigns.
      if (sec.terrains) applyMapSection(worldData.GS_TERRAINS, sec.terrains);
      if (sec.governments) applyMapSection(politicsData.GS_GOVERNMENTS, sec.governments);
      if (sec.estates) applyMapSection(politicsData.GS_ESTATES, sec.estates, { estateKeys: estateKeysArray() });
      if (sec.laws) applyLawsSection(sec.laws);
      if (sec.victories) applyListSection(worldData.GS_VICTORIES, null, sec.victories);
    });
  } catch (err) {
    restoreMutable(before);
    throw err;
  }

  for (const s of RUNTIME_SECTIONS) if (sec[s]) applied.push(s);
  for (const s of BOOT_SECTIONS) if (sec[s]) applied.push(s);
  for (const s of STORED_SECTIONS) if (sec[s]) stored.push(s);

  if (!opts.dryRun) {
    if (!baseSnapshot) baseSnapshot = clone(before);
    if (stored.length) storedPacks.push({ modId: plan.id, version: plan.version, sections: clone(Object.fromEntries(stored.map(s => [s, sec[s]]))) });
    loadedMods.push({
      id: plan.id, name: plan.name, version: plan.version, author: plan.author, description: plan.description,
      sections: applied, storedSections: stored, warnings: [...warnings], source: opts.source || 'manual',
    });
  }
  return { applied, stored, warnings };
}

export function applyModBundle(bundle, opts = {}) {
  if (isPlainObject(bundle) && typeof bundle.id === 'string' && loadedMods.some(m => m.id === bundle.id)) {
    return { ok: false, errors: [`id: mod '${bundle.id}' is already loaded.`], warnings: [], applied: [], stored: [] };
  }
  const validation = validateModBundle(bundle);
  if (!validation.ok) return { ok: false, errors: validation.errors, warnings: validation.warnings, applied: [], stored: [] };
  try {
    const result = applyPlan(validation.plan, opts);
    if (opts.dryRun) return { ok: true, dryRun: true, errors: [], warnings: result.warnings, applied: result.applied, stored: result.stored };
    return { ok: true, errors: [], warnings: result.warnings, applied: result.applied, stored: result.stored, mod: { id: bundle.id, name: bundle.name, version: bundle.version } };
  } catch (err) {
    return { ok: false, errors: [`apply: ${err?.message || err}`], warnings: validation.warnings, applied: [], stored: [] };
  }
}

export function listLoadedMods() {
  return loadedMods.map(m => { const c = clone(m); c.stored = storedPacks.filter(p => p.modId === m.id).map(p => ({ modId: p.modId, version: p.version, sections: Object.keys(p.sections) })); return c; });
}

export function removeMods() {
  const removed = loadedMods.length;
  if (baseSnapshot) { restoreMutable(baseSnapshot); baseSnapshot = null; }
  loadedMods = [];
  storedPacks = [];
  return { ok: true, removed };
}

// ------------------------------------------------------------------ safe boot hook
function parseModSource(raw, label, errors) {
  let data = raw;
  if (typeof raw === 'string') {
    try { data = JSON.parse(raw); }
    catch (err) { errors.push(`${label}: invalid JSON (${err?.message || 'parse error'}) - ignored.`); return []; }
  }
  if (Array.isArray(data)) return data;
  if (isPlainObject(data)) return [data];
  errors.push(`${label}: expected a mod bundle object or an array of bundles - ignored.`);
  return [];
}

// Browser-safe: reads window.CALDRITH_MODS and localStorage 'gs_mods' before any state is created.
// In Node tests, pass { window, storage } explicitly. Missing browser globals are handled without throwing.
export function loadBootMods(options = {}) {
  const errors = [], warnings = [], loaded = [];
  let win = null, storage = null;
  try {
    if (options.window !== undefined) win = options.window;
    else if (typeof window !== 'undefined') win = window;
    if (options.storage !== undefined) storage = options.storage;
    else if (options.localStorage !== undefined) storage = options.localStorage;
    else if (typeof localStorage !== 'undefined') storage = localStorage;
  } catch { win = null; storage = null; }
  if (!win && !storage) return { ok: true, loaded: 0, errors: [], warnings: [], mods: [] };

  const candidates = [];
  if (win) {
    try {
      if (win.CALDRITH_MODS !== undefined && win.CALDRITH_MODS !== null) {
        for (const b of parseModSource(win.CALDRITH_MODS, 'window.CALDRITH_MODS', errors)) candidates.push({ bundle: b, label: 'window.CALDRITH_MODS', source: 'boot:window' });
      }
    } catch (err) { errors.push(`window.CALDRITH_MODS: could not be read (${err?.message || err}) - ignored.`); }
  }
  if (storage) {
    try {
      const raw = typeof storage.getItem === 'function' ? storage.getItem(BOOT_STORAGE_KEY) : null;
      if (raw !== null && raw !== undefined && raw !== '') {
        for (const b of parseModSource(raw, `localStorage.${BOOT_STORAGE_KEY}`, errors)) candidates.push({ bundle: b, label: `localStorage.${BOOT_STORAGE_KEY}`, source: 'boot:storage' });
      }
    } catch (err) { errors.push(`localStorage.${BOOT_STORAGE_KEY}: could not be read (${err?.message || err}) - ignored.`); }
  }
  for (const { bundle, label, source } of candidates) {
    const res = applyModBundle(bundle, { source });
    if (res.ok) {
      loaded.push(res.mod.id);
      for (const w of res.warnings || []) warnings.push(`${res.mod.id}: ${w}`);
    } else {
      for (const e of res.errors || []) errors.push(`${label}${isPlainObject(bundle) && bundle.id ? ` [${bundle.id}]` : ''}: ${e}`);
    }
  }
  return { ok: errors.length === 0, loaded: loaded.length, errors, warnings, mods: clone(loadedMods) };
}

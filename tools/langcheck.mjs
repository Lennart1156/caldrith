// Language key extraction and translation check for Caldrith.
//   node tools/langcheck.mjs --emit   writes tools/langkeys.json (every English text that needs a translation)
//   node tools/langcheck.mjs          checks src/lang/de.js and src/lang/pl.js against the keys
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');

// Keys that the code looks up dynamically (resource ids, unit classes, stances, formations, relations).
export const DYNAMIC_KEYS = [
  'food', 'wood', 'gold', 'stone',
  'villager', 'infantry', 'archer', 'cavalry', 'siege', 'naval', 'trade',
  'aggressive', 'defensive', 'guard', 'hold', 'stand', 'box', 'line', 'column', 'loose',
  'war', 'peace', 'ally',
];
// Context notes to help translators.
export const NOTES = {
  'food': 'Resource name in lowercase lists (e.g. "3 workers" rows)',
  'wood': 'Resource name in lowercase lists',
  'gold': 'Resource name in lowercase lists',
  'stone': 'Resource name in lowercase lists',
  'villager': 'Unit class name (lowercase)',
  'infantry': 'Unit class name (lowercase)',
  'archer': 'Unit class name (lowercase)',
  'cavalry': 'Unit class name (lowercase)',
  'siege': 'Unit class name (lowercase), or "siege damage" short form',
  'naval': 'Unit class name (lowercase)',
  'trade': 'Unit class name (lowercase)',
  'aggressive': 'Stance name (single word)',
  'defensive': 'Stance, formation and personality name (single word)',
  'guard': 'Stance name (single word)',
  'hold': 'Stance name (single word)',
  'stand': 'Stance name (single word)',
  'box': 'Formation name', 'line': 'Formation name', 'column': 'Formation name', 'loose': 'Formation name',
  'war': 'Diplomatic relation name', 'peace': 'Diplomatic relation name', 'ally': 'Diplomatic relation name',
  'On': 'Toggle state (Auto: On)', 'Off': 'Toggle state and touch controls option (Auto: Off)',
  'Automatic': 'Touch controls option',
  'Close': 'Button', 'Back': 'Button', 'Cancel': 'Button', 'Save': 'Button', 'Load': 'Button', 'Delete': 'Button',
  'Food': 'Resource name (capitalised)', 'Wood': 'Resource name (capitalised)', 'Gold': 'Resource name (capitalised)', 'Stone': 'Resource name (capitalised)',
  'Time {v}': 'Research time in seconds, e.g. Time 20s',
  'Range {v}': 'Unit range, {v} is "3 tiles" or "melee"',
  'Attack {v}': 'Attack value',
  'Health {v}': 'Health value',
  'Pop {v}': 'Population cost',
  'Age': 'Table column: age of a player',
  'Slot': 'Table column: save slot or player slot',
  'Civ': 'Short for Civilization (table column or label)',
  'Custom': 'Custom map name in the editor',
};

function jsUnescape(s) {
  return s.replace(/\\(['"\\`])/g, '$1').replace(/\\n/g, '\n').replace(/\\t/g, '\t');
}

function jsFiles(dir, rel = '') {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, ent.name); const r = rel ? rel + '/' + ent.name : ent.name;
    if (ent.isDirectory()) {
      if (r === 'lang') continue; // translation dictionaries themselves are not scanned for keys
      out.push(...jsFiles(full, r));
    } else if (ent.name.endsWith('.js') && !/_test\.js$/.test(ent.name)) out.push({ full, rel: r });
  }
  return out;
}

export function extractKeys() {
  const keys = new Map(); // key -> first file
  for (const { full, rel } of jsFiles(SRC)) {
    const text = fs.readFileSync(full, 'utf8');
    const re = /(?:^|[^A-Za-z0-9_$.])(?:t|tr)\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`)/g;
    let m;
    while ((m = re.exec(text))) {
      const raw = m[1] != null ? m[1] : m[2] != null ? m[2] : m[3];
      const key = jsUnescape(raw || '');
      if (!key || key.includes('${')) continue;
      if (!keys.has(key)) keys.set(key, rel);
    }
  }
  for (const k of DYNAMIC_KEYS) if (!keys.has(k)) keys.set(k, 'dynamic');
  return keys;
}

async function registryKeys() {
  const cfg = await import('../src/config.js');
  const camp = await import('../src/campaign.js');
  const out = new Map();
  const add = (s, where) => { if (typeof s === 'string' && s && !out.has(s)) out.set(s, where); };
  const fields = (e, fs, where) => { for (const f of fs) add(e[f], where); };
  for (const x of cfg.TERRAIN) fields(x, ['name'], 'config');
  for (const x of cfg.RESOURCES) fields(x, ['name'], 'config');
  for (const x of cfg.AGES) fields(x, ['name', 'short'], 'config');
  for (const x of cfg.CIVS) fields(x, ['archetype', 'desc'], 'config');
  for (const k in cfg.DIFFICULTY) fields(cfg.DIFFICULTY[k], ['name'], 'config');
  for (const k in cfg.PERSONALITIES) fields(cfg.PERSONALITIES[k], ['name', 'desc'], 'config');
  for (const x of cfg.MAP_TYPES) fields(x, ['name', 'desc'], 'config');
  for (const x of cfg.MAP_SIZES) fields(x, ['name'], 'config');
  for (const x of cfg.START_RESOURCES) fields(x, ['name'], 'config');
  for (const x of cfg.VICTORY_INFO) fields(x, ['name', 'desc'], 'config');
  for (const k in cfg.UNITS) fields(cfg.UNITS[k], ['name', 'desc'], 'config');
  for (const k in cfg.BUILDINGS) fields(cfg.BUILDINGS[k], ['name', 'desc'], 'config');
  for (const x of cfg.TECHS) fields(x, ['name', 'desc'], 'config');
  for (const k in cfg.RESOURCE_INFO) fields(cfg.RESOURCE_INFO[k], ['name'], 'config');
  for (const k in cfg.ANIMALS) fields(cfg.ANIMALS[k], ['name'], 'config');
  for (const c of camp.CAMPAIGNS) {
    fields(c, ['chapter', 'title', 'desc', 'intro', 'hint'], 'campaign');
    for (const o of c.objectives) add(o.text, 'campaign');
    for (const p of c.cfg.players) add(p.name, 'campaign');
  }
  // ---- Grand Strategy data dictionaries (names, descriptions, effects, help and UI labels)
  try {
    const gsC = await import('../src/grandstrategy/data_countries.js');
    const gsP = await import('../src/grandstrategy/data_politics.js');
    const gsW = await import('../src/grandstrategy/data_world.js');
    const gsUI = await import('../src/grandstrategy/ui_panels.js');
    const gsS = await import('../src/grandstrategy/state.js');
    const list = (arr, fs2, where) => { for (const x of arr || []) fields(x, fs2, where); };
    const dict = (obj, fs2, where) => { for (const x of Object.values(obj || {})) if (x && typeof x === 'object') fields(x, fs2, where); };
    list(gsC.GS_COUNTRIES, ['name', 'short', 'desc', 'region', 'advantage', 'drawback', 'interest'], 'gs-countries');
    for (const m of gsS.GS_MONTH_KEYS || []) add(m, 'gs-state');
    const diffBak = gsP.GS_AI_DIFFICULTIES || {}; dict(diffBak, ['name', 'desc'], 'gs-politics');
    dict(gsW.GS_COUNTRY_DIFFICULTY || {}, ['name', 'desc'], 'gs-world');
    list(gsW.GS_ACHIEVEMENTS || [], ['name', 'desc'], 'gs-world');
    for (const p of Object.values(gsW.GS_POLICIES || {})) list(p, ['name', 'desc'], 'gs-world');
    list(gsC.GS_PROVINCE_SEEDS, ['name'], 'gs-countries');
    for (const k of ['expansionist', 'diplomatic', 'defensive', 'economic', 'industrial', 'naval', 'isolationist', 'opportunistic', 'traditionalist', 'ambitious', 'balanced', 'technological', 'stability', 'militaristic']) add(k, 'gs-ai');
    // 1.9.0 living-world tables and explainable AI decision catalogue.
    const gsL = await import('../src/grandstrategy/data_living.js');
    const gsAI = await import('../src/grandstrategy/ai.js');
    dict(gsAI.AI_GRAND_STRATEGIES, ['name', 'desc'], 'gs-ai');
    for (const st of gsL.GS_AUTONOMY_STAGES || []) fields(st, ['name', 'desc'], 'gs-living');
    fields(gsL.GS_INVESTMENT || {}, ['name', 'desc'], 'gs-living');
    dict(gsL.GS_AI_DECISIONS, ['label', 'text'], 'gs-living');
    dict(gsL.GS_AI_REASONS, ['label', 'text'], 'gs-living');
    list(gsP.GS_TECHS, ['name', 'branch', 'desc'], 'gs-politics');
    dict(gsP.GS_GOVERNMENTS, ['name', 'desc'], 'gs-politics');
    dict(gsP.GS_DOCTRINES, ['name', 'desc'], 'gs-politics');
    dict(gsP.GS_ESTATES, ['name', 'desc'], 'gs-politics');
    for (const law of gsP.GS_LAWS || []) { fields(law, ['name', 'desc'], 'gs-politics'); list(law.options, ['name', 'desc'], 'gs-politics'); }
    dict(gsP.GS_TRAITS, ['name', 'desc'], 'gs-politics');
    list(gsP.GS_ADVISOR_ROLES, ['name', 'desc'], 'gs-politics');
    for (const s of gsP.GS_ADVISOR_TRAITS || []) add(s, 'gs-politics');
    list(gsP.GS_FOCUSES, ['name', 'category', 'desc'], 'gs-politics');
    list(gsP.GS_DECISIONS, ['name', 'desc'], 'gs-politics');
    for (const ev of gsP.GS_EVENTS || []) { fields(ev, ['category', 'title', 'desc'], 'gs-politics'); list(ev.choices, ['text'], 'gs-politics'); }
    for (const ev of gsP.GS_CHAIN_EVENTS || []) { fields(ev, ['category', 'title', 'desc', 'text'], 'gs-politics'); list(ev.choices, ['text'], 'gs-politics'); }
    list(gsW.GS_PROJECTS || [], ['name', 'desc'], 'gs-world');
    list(gsW.GS_WONDERS || [], ['name', 'desc'], 'gs-world');
    list(gsW.GS_GOLDEN_AGES || [], ['name', 'desc'], 'gs-world');
    dict(gsW.GS_PROVINCE_ROLES || {}, ['name', 'desc'], 'gs-world');
    for (const s of gsW.GS_TRADE_HUB_TIERS || []) add(s, 'gs-world');
    for (const s of gsW.GS_TRADE_HUB_DESCS || []) add(s, 'gs-world');
    dict(gsW.GS_LANDMARKS || {}, ['name', 'desc'], 'gs-world');
    list(gsW.GS_PROJECTS || [], ['name', 'desc'], 'gs-world');
    list(gsW.GS_RESOURCES, ['name'], 'gs-world');
    dict(gsW.GS_TERRAINS, ['name'], 'gs-world');
    list(gsW.GS_BUILDINGS, ['name', 'desc'], 'gs-world');
    list(gsW.GS_TEMPLATES, ['name', 'desc'], 'gs-world');
    dict(gsW.GS_CULTURES, ['name'], 'gs-world');
    dict(gsW.GS_RELIGIONS, ['name'], 'gs-world');
    list(gsW.GS_SCENARIOS, ['name', 'desc', 'objective'], 'gs-world');
    list(gsW.GS_MAP_MODES, ['name', 'desc'], 'gs-world');
    list(gsW.GS_VICTORIES, ['name', 'desc'], 'gs-world');
    list(gsW.GS_HELP_TOPICS, ['title', 'text', 'body'], 'gs-world');
    for (const s of [...(gsW.GS_GENERAL_TRAITS || []), ...(gsW.GS_ADMIRAL_TRAITS || [])]) add(s, 'gs-world');
    for (const s of ['Snow', 'Cold', 'Fog', 'Rain', 'Clear', 'Drought', 'Heat', 'Storms', 'Winter', 'Spring', 'Summer', 'Autumn']) add(s, 'gs-weather');
    for (const s of ['Subarctic', 'Cool Temperate', 'Temperate', 'Continental', 'Mediterranean']) add(s, 'gs-weather');
    for (const s of ['Militarist', 'Diplomat', 'Reformer', 'Traditionalist', 'Trader']) add(s, 'gs-ui');
    list(gsUI.PANELS, ['name'], 'gs-ui');
    for (const v of Object.values(gsUI.UI_KEYS?.statusLabels || {})) add(v, 'gs-ui');
    for (const v of Object.values(gsUI.UI_KEYS?.effectLabels || {})) add(v, 'gs-ui');
    for (const v of Object.values(gsUI.UI_KEYS?.costLabels || {})) add(v, 'gs-ui');
    for (const v of gsUI.UI_KEYS?.extra || []) add(v, 'gs-ui');
    // 2.0.0 The Age of Empires registries.
    const gsE = await import('../src/grandstrategy/data_empires.js');
    list(gsE.GS_CIV_STAGES, ['name', 'desc'], 'gs-empires');
    list(gsE.GS_PROFESSIONS, ['name'], 'gs-empires');
    dict(gsE.GS_REGIONS, ['name', 'desc'], 'gs-empires');
    dict(gsE.GS_LANGUAGES, ['name'], 'gs-empires');
    dict(gsE.GS_TRADITIONS, ['name', 'desc'], 'gs-empires');
    list(gsE.GS_REFORM_CATEGORIES, ['name'], 'gs-empires');
    list(gsE.GS_REFORMS, ['name', 'desc'], 'gs-empires');
    dict(gsE.GS_FACTIONS, ['name', 'desc'], 'gs-empires');
    dict(gsE.GS_COUNCILS, ['name', 'desc', 'legitimacySource'], 'gs-empires');
    for (const sec of gsE.GS_INDUSTRY?.sectors || []) fields(sec, ['name', 'desc'], 'gs-empires');
    list(gsE.GS_INDUSTRY?.goods || [], ['name', 'desc'], 'gs-empires');
    dict(gsE.GS_ORGANIZATION_TYPES, ['name', 'desc'], 'gs-empires');
    dict(gsE.GS_POLITICAL_MOVEMENTS, ['name', 'desc'], 'gs-empires');
    dict(gsE.GS_AMBITIONS, ['name', 'desc'], 'gs-empires');
    list(gsE.GS_TUTORIALS, ['title', 'text'], 'gs-empires');
    dict(gsE.GS_WORLD_DETAILS, ['name', 'desc'], 'gs-empires');
    list(gsE.GS_TARIFFS, ['name', 'desc'], 'gs-empires');
    for (const k of ['administration', 'military', 'economy', 'education', 'religion', 'law', 'infrastructure', 'government']) add(k, 'gs-empires-ui');
    for (const k of gsP.GS_ESTATE_KEYS || []) add(k, 'gs-empires-ui');
    for (const s of ['Marriage claim', 'Claim', 'until', 'married', 'Serve the dynasty', 'Stage', 'Next stage', 'Ruler ambition', 'Reign since', 'Regency', 'Succession law', 'Heir', 'Family', 'Dynastic claims', 'Personal relations', 'Selected province', 'Embargoed', 'Active', 'Inactive', 'Leader', 'Cohesion', 'Entry fee', 'Minimum members', 'Province effect', 'Civilisation stage', 'Needs', 'In force']) add(s, 'gs-empires-ui');
    // Labels used by dynamic modifier and institution lookups in ui_empires.js.
    for (const k of ['armyAtk', 'armyDef', 'orgMult', 'supplyMult', 'navalCap', 'popGrowth', 'recruitment', 'marchSpeed', 'goldUpkeep', 'goldUpkeepDown', 'prestigePerTurn', 'legitimacyPerTurn', 'production', 'armyRecovery', 'armyEquip', 'corruptionDown', 'stability', 'legitimacy', 'unity', 'cultureInfluence', 'tolerance', 'research', 'diploMult', 'buildSpeed', 'researchMult', 'adminMult', 'foodMult', 'taxMult', 'tradeMult', 'stabilityBonus']) add(k, 'gs-empires-ui');
    const gsH = await import('../src/grandstrategy/data_history.js');
    const gsSo = await import('../src/grandstrategy/society.js');
    const gsCr = await import('../src/grandstrategy/crisis.js');
    const gsMi = await import('../src/grandstrategy/military.js');
    dict(gsH.GS_CIVIL_WAR_FACTIONS, ['name', 'desc', 'agenda', 'leaderTitle'], 'gs-history');
    for (const ev of gsH.GS_CRISIS_EVENTS || []) { fields(ev, ['category', 'title', 'desc', 'text'], 'gs-history'); list(ev.choices, ['text'], 'gs-history'); }
    list(gsH.GS_SPY_MISSIONS, ['name', 'desc'], 'gs-history');
    dict(gsH.GS_GENERAL_ABILITIES, ['desc'], 'gs-history');
    dict(gsH.GS_CITY_IDENTITIES, ['name', 'desc'], 'gs-history');
    dict(gsSo.OCCUPATION_POLICIES, ['name', 'desc'], 'gs-history');
    for (const s of gsSo.SETTLEMENT_TIER_NAMES || []) add(s, 'gs-history');
    for (const s of Object.values(gsCr.CRISIS_STAGE_LABELS || {})) add(s, 'gs-history');
    for (const s of Object.values(gsMi.SIEGE_PHASE_LABELS || {})) add(s, 'gs-history');
  } catch (e) { console.error('GS registry error: ' + e.message); }
  // ---- Error / reason messages shown in toasts and panels (validated commands and rules)
  const gsDir = path.join(SRC, 'grandstrategy');
  for (const f of fs.readdirSync(gsDir).filter(x => x.endsWith('.js'))) {
    const text = fs.readFileSync(path.join(gsDir, f), 'utf8');
    const patterns = [/fail\(\s*'((?:[^'\\]|\\.)*)'/g, /fail\(\s*"((?:[^"\\]|\\.)*)"/g, /reason:\s*'((?:[^'\\]|\\.)*)'/g, /reason = '((?:[^'\\]|\\.)*)'/g];
    for (const re of patterns) {
      let m; while ((m = re.exec(text))) { const k = jsUnescape(m[1]); if (k && !k.includes('${')) add(k, 'gs-reasons'); }
    }
    const dyn = /'(history|notify|province)\.[A-Za-z0-9_]+'/g;
    let dm; while ((dm = dyn.exec(text))) add(dm[0].slice(1, -1), 'gs-dynamic');
  }
  return out;
}

export async function allKeys() {
  const code = extractKeys();
  const reg = await registryKeys();
  const merged = new Map();
  for (const [k, f] of code) merged.set(k, f);
  for (const [k, f] of reg) if (!merged.has(k)) merged.set(k, f);
  return merged;
}

function placeholders(s) { return [...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(','); }

async function main() {
  const merged = await allKeys();
  const keys = [...merged.keys()].sort((a, b) => a.localeCompare(b));
  if (process.argv.includes('--emit')) {
    const notes = {}; for (const k of keys) if (NOTES[k]) notes[k] = NOTES[k];
    const out = path.join(ROOT, 'tools', 'langkeys.json');
    fs.writeFileSync(out, JSON.stringify({ count: keys.length, notes, keys }, null, 1) + '\n');
    console.log('Wrote ' + out + ' with ' + keys.length + ' keys.');
    return;
  }
  let bad = 0;
  const en = (await import('../src/lang/en.js')).default;
  const dynKeys = keys.filter(k => /^(history|notify|province)\./.test(k));
  const enMissing = dynKeys.filter(k => typeof en[k] !== 'string' || !en[k].trim());
  const deDefaults = (await import('../src/lang/de.js')).default;
  const enBadPh = dynKeys.filter(k => en[k] && placeholders(en[k]) !== placeholders(deDefaults[k] || ''));
  for (const code of ['de', 'pl']) {
    let dict = {};
    try { dict = (await import('../src/lang/' + code + '.js')).default; } catch (e) { console.error('cannot import ' + code + ': ' + e.message); bad++; continue; }
    const missing = keys.filter(k => typeof dict[k] !== 'string' || !dict[k].trim());
    const extra = Object.keys(dict).filter(k => !merged.has(k));
    const badPh = keys.filter(k => !/^(history|notify|province)\./.test(k) && dict[k] && placeholders(k) !== placeholders(dict[k]));
    console.log(`[${code}] keys=${keys.length} translated=${keys.length - missing.length} missing=${missing.length} extra=${extra.length} placeholder-mismatch=${badPh.length}`);
    if (missing.length) { console.log('  missing: ' + missing.slice(0, 40).join(' | ') + (missing.length > 40 ? ' …' : '')); bad++; }
    if (badPh.length) { console.log('  placeholder mismatch: ' + badPh.slice(0, 20).join(' | ')); bad++; }
    if (extra.length) console.log('  unused (ok to remove): ' + extra.slice(0, 20).join(' | '));
  }
  console.log(`[en] dynamic keys=${dynKeys.length} defaults=${dynKeys.length - enMissing.length} missing=${enMissing.length} placeholder-mismatch=${enBadPh.length}`);
  if (enMissing.length) { console.log('  missing English defaults: ' + enMissing.slice(0, 20).join(' | ')); bad++; }
  if (enBadPh.length) { console.log('  English placeholder mismatch: ' + enBadPh.slice(0, 20).join(' | ')); bad++; }
  if (bad) { console.log('LANG CHECK FAILED'); process.exitCode = 1; } else console.log('LANG CHECK PASSED');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

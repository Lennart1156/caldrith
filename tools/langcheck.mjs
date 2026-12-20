// Language key extraction and translation check for Ember Crown.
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

export function extractKeys() {
  const keys = new Map(); // key -> first file
  for (const f of fs.readdirSync(SRC).filter(x => x.endsWith('.js')).sort()) {
    const text = fs.readFileSync(path.join(SRC, f), 'utf8');
    const re = /(?:^|[^A-Za-z0-9_$.])(?:t|tr)\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g;
    let m;
    while ((m = re.exec(text))) {
      const raw = m[1] != null ? m[1] : m[2];
      const key = jsUnescape(raw);
      if (!key || key.includes('${')) continue;
      if (!keys.has(key)) keys.set(key, f);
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
  for (const code of ['de', 'pl']) {
    let dict = {};
    try { dict = (await import('../src/lang/' + code + '.js')).default; } catch (e) { console.error('cannot import ' + code + ': ' + e.message); bad++; continue; }
    const missing = keys.filter(k => typeof dict[k] !== 'string' || !dict[k].trim());
    const extra = Object.keys(dict).filter(k => !merged.has(k));
    const badPh = keys.filter(k => dict[k] && placeholders(k) !== placeholders(dict[k]));
    console.log(`[${code}] keys=${keys.length} translated=${keys.length - missing.length} missing=${missing.length} extra=${extra.length} placeholder-mismatch=${badPh.length}`);
    if (missing.length) { console.log('  missing: ' + missing.slice(0, 40).join(' | ') + (missing.length > 40 ? ' …' : '')); bad++; }
    if (badPh.length) { console.log('  placeholder mismatch: ' + badPh.slice(0, 20).join(' | ')); bad++; }
    if (extra.length) console.log('  unused (ok to remove): ' + extra.slice(0, 20).join(' | '));
  }
  if (bad) { console.log('LANG CHECK FAILED'); process.exitCode = 1; } else console.log('LANG CHECK PASSED');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

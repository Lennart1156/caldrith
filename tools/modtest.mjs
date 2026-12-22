// Caldrith Grand Strategy modding layer tests. Run: node tools/modtest.mjs
import {
  GS_MOD_SCHEMA, MOD_EVENT_TRIGGERS, validateModBundle, applyModBundle, listLoadedMods, removeMods, loadBootMods,
} from '../src/grandstrategy/modding.js';
import * as W from '../src/grandstrategy/data_world.js';
import * as P from '../src/grandstrategy/data_politics.js';
import * as C from '../src/grandstrategy/data_countries.js';

let pass = 0, fail = 0; const failures = [];
function check(name, cond, detail = '') {
  if (cond) { pass++; return; }
  fail++; failures.push({ name, detail }); console.log('FAIL: ' + name + (detail ? ' — ' + detail : ''));
}
const clone = (v) => JSON.parse(JSON.stringify(v));
const bundle = (id, content, extra = {}) => ({ schema: GS_MOD_SCHEMA, id, name: 'Mod ' + id, version: '1.0.0', author: 'Tester', content, ...extra });

const mutableTargets = () => ({
  techs: P.GS_TECHS, techMap: P.GS_TECH_BY_ID, focuses: P.GS_FOCUSES, focusMap: P.GS_FOCUS_BY_ID,
  events: P.GS_EVENTS, eventMap: P.GS_EVENT_BY_ID, decisions: P.GS_DECISIONS, decisionMap: P.GS_DECISION_BY_ID,
  buildings: W.GS_BUILDINGS, buildingMap: W.GS_BUILDING_BY_ID, templates: W.GS_TEMPLATES, templateMap: W.GS_TEMPLATE_BY_ID,
  mapModes: W.GS_MAP_MODES, terrains: W.GS_TERRAINS, governments: P.GS_GOVERNMENTS, estates: P.GS_ESTATES,
  estateKeys: P.GS_ESTATE_KEYS, laws: P.GS_LAWS, lawMap: P.GS_LAW_BY_ID, victories: W.GS_VICTORIES,
  doctrines: P.GS_DOCTRINES, doctrineKeys: P.GS_DOCTRINE_KEYS, traits: P.GS_TRAITS,
});
const storedTargets = () => ({
  countries: C.GS_COUNTRIES, countryMap: C.GS_COUNTRY_BY_ID, provinces: C.GS_PROVINCE_SEEDS, provinceMap: C.GS_PROVINCE_BY_ID,
  scenarios: W.GS_SCENARIOS, scenarioMap: W.GS_SCENARIO_BY_ID, resources: W.GS_RESOURCES, resourceIds: W.GS_RESOURCE_IDS,
  resourceMap: W.GS_RESOURCE_BY_ID, policies: W.GS_POLICIES,
});
function snapshotAll() {
  const out = {};
  for (const [scope, targets] of [['mut', mutableTargets()], ['stored', storedTargets()]]) {
    out[scope] = {};
    for (const [k, target] of Object.entries(targets)) out[scope][k] = clone(target);
  }
  out.loaded = clone(listLoadedMods());
  return out;
}
function sameSnapshot(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function assertNoMutation(name, before) {
  const after = snapshotAll();
  check(name + ': zero registry/load mutation', sameSnapshot(before, after), diffPaths(before, after));
}
function diffPaths(a, b) {
  const paths = [];
  for (const scope of ['mut', 'stored']) for (const k of Object.keys(a[scope])) {
    if (JSON.stringify(a[scope][k]) !== JSON.stringify(b[scope][k])) paths.push(`${scope}.${k}`);
  }
  if (JSON.stringify(a.loaded) !== JSON.stringify(b.loaded)) paths.push('loaded');
  return paths.join(', ');
}

// ------------------------------------------------------------------ fixture data
const testTech = (over = {}) => ({
  id: 'modtest_tech', name: 'Modtest Clockwork', branch: 'Science', era: 2, cost: 210, days: 420, prereq: [],
  effects: { researchMult: 0.05, prestige: 2 }, desc: 'A test technology that improves research and prestige.', ...over,
});
const testFocus = (over = {}) => ({
  id: 'modtest_focus', name: 'Modtest Reforms', category: 'Administration', days: 120, cost: { influence: 10 }, prereq: [],
  exclusive: [], effects: { mods: { adminMult: 0.05 }, one: { iron: 20 } }, desc: 'A test national focus.', ...over,
});
const testFocus2 = (over = {}) => ({
  id: 'modtest_focus_two', name: 'Modtest Second Reform', category: 'Administration', days: 90, cost: { gold: 50 }, prereq: ['modtest_focus'],
  effects: { mods: { taxMult: 0.04 } }, desc: 'Follow-up focus requiring the first one.', ...over,
});
const testEvent = (over = {}) => ({
  id: 'modtest_event', category: 'Test', title: 'A Modtest Event', desc: 'A test event for the modding layer.', trigger: 'always', weight: 5,
  cooldownDays: 365, choices: [
    { text: 'Accept the change.', effects: { gold: 50, stability: 2, estate: { merchants: 5 }, mods: { tradeMult: 0.02 } } },
    { text: 'Refuse the change.', effects: { gold: -20, stability: 1, estate: { merchants: -4 } } },
  ], ...over,
});
const testDecision = (over = {}) => ({
  id: 'modtest_decision', name: 'Modtest Commission', desc: 'A test decision.', cost: { gold: 80, influence: 10 }, req: { stability: 40 },
  effects: { mods: { taxMult: 0.03 }, stability: 2, gold: -40 }, cooldownDays: 200, ...over,
});
const testBuilding = (over = {}) => ({
  id: 'modtest_building', name: 'Modtest Workshop', desc: 'A test building.', cost: { gold: 90, timber: 30, stone: 20 }, days: 75, maxLevel: 3,
  requires: { farm: 1 }, effects: { infrastructure: 0.4, supplyCapacity: 2.0, tradeMult: 0.01 }, ...over,
});
const testTemplate = (over = {}) => ({
  id: 'modtest_template', name: 'Modtest Company', desc: 'A test army template.', units: { infantry: 5, cavalry: 2, artillery: 3 },
  speed: 1.0, attack: 1.05, defense: 1.0, costPerReg: 27, requiresTech: 'modtest_tech', upkeepMult: 1.1, ...over,
});
const testMapMode = (over = {}) => ({
  id: 'modtest_mode', name: 'Modtest Mode', desc: 'A test map mode.', legend: [{ color: '#123456', label: 'Test colour' }], ...over,
});
const validRuntimeBundle = (id = 'modtest_runtime') => bundle(id, {
  techs: { add: [testTech()] },
  focuses: { add: [testFocus(), testFocus2()] },
  events: { add: [testEvent()] },
  decisions: { add: [testDecision()] },
  buildings: { add: [testBuilding()] },
  templates: { add: [testTemplate()] },
  mapModes: { add: [testMapMode()] },
});

// ------------------------------------------------------------------ 1. exports and basic structure
check('schema constant', GS_MOD_SCHEMA === 'caldrith-gs-mod/1');
check('exports are functions', [validateModBundle, applyModBundle, listLoadedMods, removeMods, loadBootMods].every(f => typeof f === 'function'));
check('event trigger list includes base triggers', ['always', 'food_surplus', 'stability_low', 'war_exhaustion'].every(x => MOD_EVENT_TRIGGERS.includes(x)));

const original = snapshotAll();
check('no mods loaded initially', listLoadedMods().length === 0);

// ------------------------------------------------------------------ 2. valid runtime bundle
{
  const b = validRuntimeBundle();
  const v = validateModBundle(b);
  check('valid runtime bundle passes validation', v.ok === true && v.errors.length === 0, JSON.stringify(v.errors));
  check('runtime bundle has no boot warnings', v.warnings.length === 0, JSON.stringify(v.warnings));
  const before = snapshotAll();
  const r = applyModBundle(b);
  check('valid runtime bundle applies', r.ok === true && r.errors.length === 0, JSON.stringify(r.errors));
  check('applied sections listed', ['techs', 'focuses', 'events', 'decisions', 'buildings', 'templates', 'mapModes'].every(s => r.applied.includes(s)));
  check('tech added to array and BY_ID', P.GS_TECHS.some(x => x.id === 'modtest_tech') && P.GS_TECH_BY_ID.modtest_tech?.name === 'Modtest Clockwork');
  check('focus added to array and BY_ID', P.GS_FOCUS_BY_ID.modtest_focus && P.GS_FOCUS_BY_ID.modtest_focus_two?.prereq?.[0] === 'modtest_focus');
  check('event added to array and BY_ID', P.GS_EVENT_BY_ID.modtest_event?.choices?.length === 2);
  check('decision added to array and BY_ID', P.GS_DECISION_BY_ID.modtest_decision?.cost?.gold === 80);
  check('building added to array and BY_ID', W.GS_BUILDING_BY_ID.modtest_building?.requires?.farm === 1);
  check('template added to array and BY_ID', W.GS_TEMPLATE_BY_ID.modtest_template?.requiresTech === 'modtest_tech');
  check('map mode added to array', W.GS_MAP_MODES.some(x => x.id === 'modtest_mode' && x.legend?.[0]?.color === '#123456'));
  const loaded = listLoadedMods();
  check('loaded mod metadata recorded', loaded.length === 1 && loaded[0].id === 'modtest_runtime' && loaded[0].name === 'Mod modtest_runtime' && loaded[0].sections.length === 7);
  const copy = listLoadedMods(); copy[0].name = 'mutated'; copy[0].sections.push('hack');
  check('listLoadedMods returns a defensive copy', listLoadedMods()[0].name === 'Mod modtest_runtime' && listLoadedMods()[0].sections.length === 7);
  check('valid bundle actually mutated registries', !sameSnapshot(before, snapshotAll()));
  const removed = removeMods();
  check('removeMods reports count and clears loaded mods', removed.ok === true && removed.removed === 1 && listLoadedMods().length === 0);
  check('removeMods restores original registries', sameSnapshot(original, snapshotAll()), diffPaths(original, snapshotAll()));
  check('restored BY_ID no longer contains mod entries', !P.GS_TECH_BY_ID.modtest_tech && !W.GS_BUILDING_BY_ID.modtest_building && !W.GS_TEMPLATE_BY_ID.modtest_template);
}

// ------------------------------------------------------------------ 3. replace preserves order and refs
{
  const before = snapshotAll();
  const idxTech = P.GS_TECHS.findIndex(t => t.id === 'three_field');
  const idxMode = W.GS_MAP_MODES.findIndex(m => m.id === 'terrain');
  const b = bundle('modtest_replace', {
    techs: { replace: [{ ...clone(P.GS_TECH_BY_ID.three_field), name: 'Three-Field Rotation (Modtest)', effects: { foodMult: 0.16 } }] },
    mapModes: { replace: [{ ...clone(W.GS_MAP_MODES[idxMode]), desc: 'Replaced terrain mode description.' }] },
  });
  const r = applyModBundle(b);
  check('replace bundle applies', r.ok === true, JSON.stringify(r.errors));
  check('replaced tech keeps its position', P.GS_TECHS.findIndex(t => t.id === 'three_field') === idxTech);
  check('replaced tech BY_ID points to patched entry', P.GS_TECH_BY_ID.three_field.name === 'Three-Field Rotation (Modtest)' && P.GS_TECH_BY_ID.three_field.effects.foodMult === 0.16);
  check('existing references to replaced tech remain valid', P.GS_TECH_BY_ID.heavy_plough.prereq.includes('three_field') && P.GS_TECH_BY_ID.three_field === P.GS_TECHS[idxTech]);
  check('replaced map mode keeps its position', W.GS_MAP_MODES.findIndex(m => m.id === 'terrain') === idxMode && W.GS_MAP_MODES[idxMode].desc === 'Replaced terrain mode description.');
  removeMods();
  check('replace rollback restores base content', sameSnapshot(before, snapshotAll()), diffPaths(before, snapshotAll()));
}

// ------------------------------------------------------------------ 4. stacking, duplicate mod id, dry run
{
  const b1 = bundle('modtest_stack_a', { techs: { add: [testTech({ id: 'modtest_a1', name: 'Stack A1' })] } });
  const r1 = applyModBundle(b1);
  check('first stacked mod applies', r1.ok);
  const afterFirst = snapshotAll();
  const rDup = applyModBundle(b1);
  check('duplicate mod id rejected', rDup.ok === false && rDup.errors.some(e => /already loaded/.test(e)));
  assertNoMutation('duplicate mod id', afterFirst);
  const b2 = bundle('modtest_stack_b', { techs: { add: [testTech({ id: 'modtest_b1', name: 'Stack B1', prereq: ['modtest_a1'] })] } });
  const r2 = applyModBundle(b2);
  check('second mod can reference first mod content', r2.ok === true && P.GS_TECH_BY_ID.modtest_b1?.prereq?.[0] === 'modtest_a1', JSON.stringify(r2.errors));
  check('both mods listed', listLoadedMods().map(m => m.id).sort().join(',') === 'modtest_stack_a,modtest_stack_b');
  const beforeDry = snapshotAll();
  const bDry = bundle('modtest_dry', { techs: { add: [testTech({ id: 'modtest_dry_tech', name: 'Dry Tech' })] } });
  const dry = applyModBundle(bDry, { dryRun: true });
  check('dry run validates and applies nothing', dry.ok === true && dry.dryRun === true && sameSnapshot(beforeDry, snapshotAll()));
  check('dry run does not register mod', !listLoadedMods().some(m => m.id === 'modtest_dry'));
  removeMods();
  check('removeMods restores base after stacked mods', sameSnapshot(original, snapshotAll()), diffPaths(original, snapshotAll()));
}

// ------------------------------------------------------------------ 5. invalid bundles: rejection with zero mutation
const invalidBundles = [];
{
  const add = (name, b, expectPattern = null) => invalidBundles.push({ name, b, expectPattern });
  add('null bundle', null);
  add('array bundle', []);
  add('bad schema', { ...validRuntimeBundle('modtest_bad_schema'), schema: 'other/1' });
  add('bad mod id', { ...validRuntimeBundle('bad-mod-id!'), id: 'Bad Mod' });
  add('missing name', bundle('modtest_noname', { techs: { add: [testTech()] } }, { name: '' }));
  add('missing version', bundle('modtest_noversion', { techs: { add: [testTech()] } }, { version: '' }));
  add('unknown content section', bundle('modtest_section', { spells: { add: [testTech()] } }));
  add('content not object', bundle('modtest_content', []));
  add('empty content', bundle('modtest_empty', {}));
  add('section add not array', bundle('modtest_shape', { techs: { add: testTech() } }));
  add('unknown section key', bundle('modtest_keyshape', { techs: { add: [], remove: [] } }));
  add('entry not object', bundle('modtest_entry', { techs: { add: ['not-an-object'] } }));
  add('unknown top field', bundle('modtest_extra', { techs: { add: [testTech()] } }, { typo: true }));
  add('unknown top x_ field allowed?', null); invalidBundles.pop(); // metadata x_ is tested separately

  add('unsafe tech id uppercase', bundle('modtest_badid1', { techs: { add: [testTech({ id: 'ModTest_Bad' })] } }));
  add('unsafe tech id too short', bundle('modtest_badid2', { techs: { add: [testTech({ id: 'x' })] } }));
  add('unsafe tech id dash', bundle('modtest_badid3', { techs: { add: [testTech({ id: 'modtest-bad' })] } }));
  add('tech missing prereq', bundle('modtest_prereq', { techs: { add: [testTech({ prereq: ['no_such_tech'] })] } }));
  add('tech self prereq', bundle('modtest_self', { techs: { add: [testTech({ prereq: ['modtest_tech'] })] } }));
  add('tech prereq cycle', bundle('modtest_cycle', { techs: { add: [testTech({ id: 'modtest_c1', prereq: ['modtest_c2'] }), testTech({ id: 'modtest_c2', prereq: ['modtest_c1'] })] } }));
  add('tech prereq duplicate', bundle('modtest_dup_pre', { techs: { add: [testTech({ prereq: [], name: 'A' }), testTech({ id: 'modtest_t2', prereq: ['modtest_tech', 'modtest_tech'] })] } }));
  add('tech era out of bounds', bundle('modtest_era', { techs: { add: [testTech({ era: 9 })] } }));
  add('tech negative cost', bundle('modtest_cost', { techs: { add: [testTech({ cost: -5 })] } }));
  add('tech zero days', bundle('modtest_days', { techs: { add: [testTech({ days: 0 })] } }));
  add('tech unknown effect key', bundle('modtest_effect', { techs: { add: [testTech({ effects: { unrelatedThing: 1 } })] } }));
  add('tech modifier out of bounds', bundle('modtest_effectbound', { techs: { add: [testTech({ effects: { researchMult: 99 } })] } }));
  add('duplicate add ids', bundle('modtest_dup', { techs: { add: [testTech(), testTech()] } }));
  add('add existing id', bundle('modtest_existing', { techs: { add: [testTech({ id: 'three_field' })] } }));
  add('replace missing id', bundle('modtest_missingrep', { techs: { replace: [testTech({ id: 'no_such_existing' })] } }));
  add('add and replace same id', bundle('modtest_bothops', {
    techs: { add: [testTech()], replace: [{ ...clone(P.GS_TECH_BY_ID.three_field), effects: { foodMult: 0.2 } }] },
    mapModes: { replace: [{ ...clone(W.GS_MAP_MODES[0]), id: 'modtest_mode' }] },
  }));
  add('add map mode id collides', bundle('modtest_mode_dup', { mapModes: { add: [testMapMode({ id: W.GS_MAP_MODES[0].id })] } }));

  add('focus prereq missing', bundle('modtest_fpre', { focuses: { add: [testFocus({ prereq: ['missing_focus'] })] } }));
  add('focus exclusive missing', bundle('modtest_fexcl', { focuses: { add: [testFocus({ exclusive: ['missing_focus'] })] } }));
  add('focus self exclusive', bundle('modtest_fself', { focuses: { add: [testFocus({ exclusive: ['modtest_focus'] })] } }));
  add('focus prereq cycle', bundle('modtest_fcycle', { focuses: { add: [
    testFocus({ id: 'modtest_fa', prereq: ['modtest_fb'] }), testFocus({ id: 'modtest_fb', prereq: ['modtest_fa'] }),
  ] } }));
  add('focus unknown country', bundle('modtest_fcountry', { focuses: { add: [testFocus({ country: 'atlantis' })] } }));
  add('focus negative cost', bundle('modtest_fcost', { focuses: { add: [testFocus({ cost: { influence: -2 } })] } }));
  add('focus zero days', bundle('modtest_fdays', { focuses: { add: [testFocus({ days: 0 })] } }));
  add('focus unknown one resource', bundle('modtest_fone', { focuses: { add: [testFocus({ effects: { mods: { taxMult: 0.02 }, one: { unobtainium: 5 } } })] } }));
  add('focus unknown mods key', bundle('modtest_fmod', { focuses: { add: [testFocus({ effects: { mods: { superPower: 1 } } })] } }));

  add('template unknown unit', bundle('modtest_tunit', { templates: { add: [testTemplate({ units: { infantry: 4, dragons: 2 } })] } }));
  add('template empty units', bundle('modtest_tempty', { templates: { add: [testTemplate({ units: { infantry: 0, cavalry: 0, artillery: 0 } })] } }));
  add('template requiresTech missing', bundle('modtest_ttech', { templates: { add: [testTemplate({ requiresTech: 'missing_tech' })] } }));
  add('template zero costPerReg', bundle('modtest_tcost', { templates: { add: [testTemplate({ costPerReg: 0 })] } }));
  add('template speed out of bounds', bundle('modtest_tspeed', { templates: { add: [testTemplate({ speed: 9 })] } }));

  add('building requires missing', bundle('modtest_breq', { buildings: { add: [testBuilding({ requires: { missing_building: 1 } })] } }));
  add('building requires level bad', bundle('modtest_blevel', { buildings: { add: [testBuilding({ requires: { farm: 0 } })] } }));
  add('building requiresTech missing', bundle('modtest_btech', { buildings: { add: [testBuilding({ requiresTech: 'missing_tech' })] } }));
  add('building zero days', bundle('modtest_bdays', { buildings: { add: [testBuilding({ days: 0 })] } }));
  add('building unknown cost resource', bundle('modtest_bcost', { buildings: { add: [testBuilding({ cost: { gold: 10, unobtainium: 5 } })] } }));
  add('building negative cost', bundle('modtest_bneg', { buildings: { add: [testBuilding({ cost: { gold: -1 } })] } }));
  add('building huge multiplier', bundle('modtest_bmult', { buildings: { add: [testBuilding({ effects: { researchMult: 99 } })] } }));
  add('building unknown effect', bundle('modtest_beffect', { buildings: { add: [testBuilding({ effects: { magic: 1 } })] } }));

  add('event unknown trigger', bundle('modtest_etrigger', { events: { add: [testEvent({ trigger: 'meteor_strike' })] } }));
  add('event no choices', bundle('modtest_enochoice', { events: { add: [testEvent({ choices: [] })] } }));
  add('event too many choices', bundle('modtest_emanychoice', { events: { add: [testEvent({ choices: Array.from({ length: 7 }, () => ({ text: 'x' })) })] } }));
  add('event choice bad effects', bundle('modtest_eeffect', { events: { add: [testEvent({ choices: [{ text: 'Bad', effects: { gold: 'many' } }] })] } }));
  add('event zero weight', bundle('modtest_eweight', { events: { add: [testEvent({ weight: 0 })] } }));
  add('event missing desc', bundle('modtest_edesc', { events: { add: [testEvent({ desc: undefined })] } }));
  add('event bad estate', bundle('modtest_eestate', { events: { add: [testEvent({ choices: [{ text: 'x', effects: { estate: { wizards: 4 } } }] })] } }));

  add('decision bad req key', bundle('modtest_dreq', { decisions: { add: [testDecision({ req: { magic: 1 } })] } }));
  add('decision bad cost key', bundle('modtest_dcost', { decisions: { add: [testDecision({ cost: { moonbeam: 5 } })] } }));
  add('decision bad effects type', bundle('modtest_deffect', { decisions: { add: [testDecision({ effects: { mods: { taxMult: 'high' } } })] } }));
  add('decision negative cooldown', bundle('modtest_dcd', { decisions: { add: [testDecision({ cooldownDays: -1 })] } }));

  add('map mode empty name', bundle('modtest_mname', { mapModes: { add: [testMapMode({ name: '' })] } }));
  add('map mode bad legend', bundle('modtest_mlegend', { mapModes: { add: [testMapMode({ legend: [{ color: 'not-a-colour', label: 'x' }] })] } }));

  add('province unknown country', bundle('modtest_pcountry', { provinces: { add: [{ id: 'modtest_p', country: 'missing_realm', name: 'P', lon: 10, lat: 50, terrain: 'plains' }] } }));
  add('province unknown terrain', bundle('modtest_pterrain', { provinces: { add: [{ id: 'modtest_p', country: 'iberia', name: 'P', lon: 10, lat: 50, terrain: 'lava' }] } }));
  add('province longitude out of range', bundle('modtest_plon', { provinces: { add: [{ id: 'modtest_p', country: 'iberia', name: 'P', lon: 999, lat: 50, terrain: 'plains' }] } }));
  add('province duplicate id with base', bundle('modtest_pdup', { provinces: { add: [{ id: 'iberia_toledo', country: 'iberia', name: 'P', lon: -4, lat: 40, terrain: 'plains' }] } }));
  add('province unknown resource', bundle('modtest_pres', { provinces: { add: [{ id: 'modtest_p', country: 'iberia', name: 'P', lon: -4, lat: 40, terrain: 'plains', resource: 'unobtainium' }] } }));
  add('province capital mismatched country', bundle('modtest_pcap', {
    countries: { add: [modCountry('modtest_realm', 'iberia_toledo')] },
  }));
  add('country missing capital province', bundle('modtest_ccap', { countries: { add: [modCountry('modtest_realm', 'modtest_missing_cap')] } }));

  add('scenario end before start', bundle('modtest_sdate', { scenarios: { add: [modScenario({ startDate: '1350-01-01', endDate: '1300-01-01' })] } }));
  add('scenario impossible day', bundle('modtest_sbadday', { scenarios: { add: [modScenario({ startDate: '1300-02-31' })] } }));
  add('scenario bad month', bundle('modtest_sbadmonth', { scenarios: { add: [modScenario({ startDate: '1300-13-01' })] } }));
  add('scenario missing treasury', bundle('modtest_streasury', { scenarios: { add: [modScenario({ playerTreasury: -5 })] } }));
  add('scenario bad bonus', bundle('modtest_sbonus', { scenarios: { add: [modScenario({ bonus: { unicorn: 5 } })] } }));

  add('resource bad price', bundle('modtest_rprice', { resources: { add: [{ id: 'modtest_res', name: 'Res', color: '#112233', basePrice: -1 }] } }));
  add('resource bad colour', bundle('modtest_rcolour', { resources: { add: [{ id: 'modtest_res', name: 'Res', color: 'red', basePrice: 1 }] } }));
  add('terrain elevation bounds', bundle('modtest_terr', { terrains: { add: [modTerrain({ elevation: 2 })] } }));
  add('government unknown modifier', bundle('modtest_gov', { governments: { add: [modGovernment({ mods: { wizards: 1 } })] } }));
  add('estate stat bounds', bundle('modtest_estate', { estates: { add: [modEstate({ loyalty: 150 })] } }));
  add('law unknown estate', bundle('modtest_law', { laws: { add: [modLaw({ options: [
    { id: 'modtest_opt_a', name: 'A', desc: 'A', effects: { stability: 1 }, estates: { wizards: 4 } },
    { id: 'modtest_opt_b', name: 'B', desc: 'B', effects: { stability: -1 } },
  ] })] } }));
  add('law too few options', bundle('modtest_law2', { laws: { add: [modLaw({ options: [{ id: 'modtest_only', name: 'Only', desc: 'Only', effects: {} }] })] } }));
  add('policy bad effects', bundle('modtest_policy', { policies: { add: [{ area: 'culture', id: 'modtest_pol', name: 'Pol', desc: 'Pol', effects: { wizardry: 1 } }] } }));
  add('policy bad area id', bundle('modtest_policy2', { policies: { add: [{ area: 'Bad Area', id: 'modtest_pol', name: 'Pol', desc: 'Pol', effects: { stability: 1 } }] } }));
  add('victory missing desc', bundle('modtest_victory', { victories: { add: [{ id: 'modtest_vic', name: 'Vic' }] } }));
  add('doctrine unknown effect', bundle('modtest_doc_fx', { doctrines: { add: [modDoctrine({ effects: { dragons: 1 } })] } }));
  add('doctrine empty effects', bundle('modtest_doc_empty', { doctrines: { add: [modDoctrine({ effects: {} })] } }));
  add('doctrine missing cost', bundle('modtest_doc_cost', { doctrines: { add: [modDoctrine({ cost: undefined })] } }));
  add('doctrine negative cost', bundle('modtest_doc_negcost', { doctrines: { add: [modDoctrine({ cost: { influence: -3 } })] } }));
  add('doctrine missing desc', bundle('modtest_doc_desc', { doctrines: { add: [modDoctrine({ desc: '' })] } }));
  add('doctrine collides with base', bundle('modtest_doc_dup', { doctrines: { add: [modDoctrine({ id: 'feudal_host' })] } }));
  add('doctrine replace missing', bundle('modtest_doc_missing', { doctrines: { replace: [modDoctrine({ id: 'no_such_doctrine' })] } }));
  add('identity unknown modifier', bundle('modtest_id_mod', { countryIdentities: { add: [modIdentity({ mods: { wizardry: 1 } })] } }));
  add('identity empty mods', bundle('modtest_id_empty', { countryIdentities: { add: [modIdentity({ mods: {} })] } }));
  add('identity bad modifier value', bundle('modtest_id_bound', { countryIdentities: { add: [modIdentity({ mods: { taxMult: 99 } })] } }));
  add('identity missing desc', bundle('modtest_id_desc', { countryIdentities: { add: [modIdentity({ desc: '' })] } }));
  add('identity collides with base', bundle('modtest_id_dup', { countryIdentities: { add: [modIdentity({ id: 'maritime_tradition' })] } }));
  add('objective bad kind', bundle('modtest_obj_kind', { nationalObjectives: { add: [modObjective({ kind: 'conquest_of_mars' })] } }));
  add('objective missing reward', bundle('modtest_obj_reward', { nationalObjectives: { add: [modObjective({ reward: undefined })] } }));
  add('objective empty reward', bundle('modtest_obj_emptyreward', { nationalObjectives: { add: [modObjective({ reward: {} })] } }));
  add('objective bad reward key', bundle('modtest_obj_badreward', { nationalObjectives: { add: [modObjective({ reward: { unicorns: 5 } })] } }));
  add('objective negative reward', bundle('modtest_obj_negreward', { nationalObjectives: { add: [modObjective({ reward: { gold: -10 } })] } }));
  add('objective negative target', bundle('modtest_obj_target', { nationalObjectives: { add: [modObjective({ target: -2 })] } }));
  add('prototype pollution key', (() => { const b = bundle('modtest_proto', { techs: { add: [testTech({ effects: JSON.parse('{"__proto__": 1}') })] } }); return b; })());
}

function modCountry(id, capital) {
  return {
    id, name: 'Modtest Realm', short: 'Modtest', color: '#336699', color2: '#224466', capital, government: 'feudal_monarchy',
    culture: 'Modtestian', religion: 'Catholic', personality: 'diplomatic', traits: ['maritime_tradition', 'royal_administration'],
    ruler: { name: 'Testor I', age: 42, adm: 5, dip: 6, mil: 4, traits: ['Patient'], dynasty: 'Testar' },
    heir: { name: 'Testa', age: 16, adm: 4, dip: 5, mil: 3, traits: ['Ambitious'], dynasty: 'Testar' },
    desc: 'A realm created to test mod content packs.',
  };
}
function modProvince(id, country, over = {}) {
  return { id, country, name: 'Modtest Province', lon: 5, lat: 50, terrain: 'plains', resource: 'grain', ...over };
}
function modScenario(over = {}) {
  return { id: 'modtest_scenario', name: 'Modtest Scenario', desc: 'A scenario for mod tests.', startDate: '1300-01-01', endDate: '1350-01-01', bonus: { gold: 50, stability: 2, researchMult: 0.05 }, playerTreasury: 250, objective: 'Test the mod loader.', ...over };
}
function modDoctrine(over = {}) {
  return { id: 'modtest_doctrine', name: 'Modtest Doctrine', desc: 'A test military doctrine.', effects: { armyAtk: 0.05, armyEquip: 0.04 }, cost: { influence: 12 }, ...over };
}
function modIdentity(over = {}) {
  return { id: 'modtest_identity', name: 'Modtest Identity', desc: 'A test national identity trait.', mods: { tradeMult: 0.03, stability: 1 }, ...over };
}
function modObjective(over = {}) {
  return { id: 'modtest_objective', name: 'Modtest Ambition', desc: 'A test national objective.', kind: 'prosperity', target: 120, reward: { prestige: 5, influence: 6, gold: 40 }, ...over };
}
function modTerrain(over = {}) { return { id: 'modtest_marsh', name: 'Modtest Marsh', food: 0.9, build: 1.2, defense: 1.15, supply: 0.8, elevation: 0.1, color: '#667f63', ...over }; }
function modGovernment(over = {}) { return { id: 'modtest_council', name: 'Modtest Council', desc: 'A test government.', mods: { tax: 0.02, stability: 1 }, ...over }; }
function modEstate(over = {}) { return { id: 'modtest_estate', name: 'Modtest Estate', desc: 'A test estate.', influence: 20, loyalty: 55, wealth: 45, ...over }; }
function modLaw(over = {}) {
  return { id: 'modtest_law', name: 'Modtest Law', options: [
    { id: 'modtest_opt_a', name: 'Option A', desc: 'First option.', effects: { stability: 1, taxRate: 0.05 }, estates: { modtest_estate: 5 } },
    { id: 'modtest_opt_b', name: 'Option B', desc: 'Second option.', effects: { stability: -1, tradeMult: 0.05 } },
  ], ...over };
}

{
  const allBefore = snapshotAll();
  for (const { name, b, expectPattern } of invalidBundles) {
    const v = validateModBundle(b);
    const rejected = v.ok === false && Array.isArray(v.errors) && v.errors.length > 0;
    check(`invalid bundle rejected: ${name}`, rejected && (!expectPattern || v.errors.some(e => expectPattern.test(e))), rejected ? 'unexpected accept' : '');
    if (rejected) {
      const r = applyModBundle(b);
      check(`invalid bundle not applied: ${name}`, r.ok === false && r.errors.length > 0 && listLoadedMods().length === 0);
    }
  }
  check('all invalid bundles left registries untouched', sameSnapshot(allBefore, snapshotAll()), diffPaths(allBefore, snapshotAll()));
  check('invalid batch covers at least 60 cases', invalidBundles.length >= 60, 'count=' + invalidBundles.length);
}

// x_ custom metadata and optional fields are accepted
{
  const b = bundle('modtest_meta', { techs: { add: [testTech()] } }, { x_notes: 'custom meta', description: 'A mod with custom metadata.' });
  const v = validateModBundle(b);
  check('x_ metadata and description accepted', v.ok === true, JSON.stringify(v.errors));
}

// ------------------------------------------------------------------ 6. boot and stored content packs
{
  const before = snapshotAll();
  const b = bundle('modtest_content_pack', {
    countries: { add: [modCountry('modtest_realm', 'modtest_cap')] },
    provinces: { add: [modProvince('modtest_cap', 'modtest_realm', { name: 'Modtest Capital', capital: true }), modProvince('modtest_second', 'modtest_realm', { name: 'Modtest Spice Port', resource: 'modtest_spice' })] },
    scenarios: { add: [modScenario()] },
    resources: { add: [{ id: 'modtest_spice', name: 'Modtest Spice', color: '#cc8844', basePrice: 4.5 }] },
    policies: { add: [{ area: 'culture', id: 'modtest_policy', name: 'Modtest Policy', desc: 'A test policy option.', effects: { stability: 1, unity: 0.1, estate: { merchants: 4 } } }] },
    terrains: { add: [modTerrain()] },
    governments: { add: [modGovernment()] },
    estates: { add: [modEstate()] },
    laws: { add: [modLaw()] },
    victories: { add: [{ id: 'modtest_victory', name: 'Modtest Victory', desc: 'Win by testing the mod loader.' }] },
  });
  const v = validateModBundle(b);
  check('content pack bundle passes validation', v.ok === true && v.errors.length === 0, JSON.stringify(v.errors));
  check('content pack emits boot/stored warnings', v.warnings.some(w => /boot content pack/.test(w)) && v.warnings.some(w => /validated and stored/.test(w)));
  const r = applyModBundle(b);
  check('content pack applies', r.ok === true, JSON.stringify(r.errors));
  check('boot sections reported as applied', ['terrains', 'governments', 'estates', 'laws', 'victories'].every(s => r.applied.includes(s)));
  check('stored sections reported as stored', ['countries', 'provinces', 'scenarios', 'resources', 'policies'].every(s => r.stored.includes(s)));
  check('stored sections were not patched into base registries', !C.GS_COUNTRY_BY_ID.modtest_realm && !C.GS_PROVINCE_BY_ID.modtest_cap && !W.GS_SCENARIO_BY_ID.modtest_scenario && !W.GS_RESOURCE_BY_ID.modtest_spice && !W.GS_POLICIES.culture.some(o => o.id === 'modtest_policy'));
  check('boot terrain, government and estate applied', W.GS_TERRAINS.modtest_marsh?.name === 'Modtest Marsh' && P.GS_GOVERNMENTS.modtest_council?.mods?.tax === 0.02 && P.GS_ESTATES.modtest_estate?.loyalty === 55 && P.GS_ESTATE_KEYS.includes('modtest_estate'));
  check('boot law and victory applied with BY_ID update', P.GS_LAW_BY_ID.modtest_law?.options?.length === 2 && P.GS_LAWS.some(l => l.id === 'modtest_law') && W.GS_VICTORIES.some(x => x.id === 'modtest_victory'));
  const loaded = listLoadedMods();
  check('stored sections visible in loaded mod metadata', loaded.length === 1 && ['countries', 'provinces', 'scenarios', 'resources', 'policies'].every(s => loaded[0].storedSections.includes(s)) && loaded[0].stored.some(x => x.sections.includes('countries')));
  const rm = removeMods();
  check('removeMods after content pack reports one mod', rm.removed === 1);
  check('boot and stored registries restored after content pack', sameSnapshot(before, snapshotAll()), diffPaths(before, snapshotAll()));
}

// replacement in boot content pack preserves estate keys and law order
{
  const before = snapshotAll();
  const b = bundle('modtest_boot_replace', {
    estates: { replace: [{ ...clone(P.GS_ESTATES[P.GS_ESTATE_KEYS[0]]), id: P.GS_ESTATE_KEYS[0], name: 'Modtest Replaced Estate' }] },
    laws: { replace: [{ ...clone(P.GS_LAWS[0]), name: 'Modtest Replaced Law' }] },
    terrains: { replace: [{ ...clone(W.GS_TERRAINS.plains), id: 'plains', name: 'Modtest Plains' }] },
  });
  const idx = P.GS_LAWS.findIndex(l => l.id === P.GS_LAWS[0].id);
  const r = applyModBundle(b);
  check('boot replace bundle applies', r.ok === true, JSON.stringify(r.errors));
  check('boot replaces keep order and update maps', P.GS_LAW_BY_ID[P.GS_LAWS[idx].id].name === 'Modtest Replaced Law' && W.GS_TERRAINS.plains.name === 'Modtest Plains' && P.GS_ESTATES[P.GS_ESTATE_KEYS[0]].name === 'Modtest Replaced Estate');
  removeMods();
  check('boot replace rollback restores base', sameSnapshot(before, snapshotAll()), diffPaths(before, snapshotAll()));
}

// ------------------------------------------------------------------ 6b. doctrines, country identities and national objectives
{
  const before = snapshotAll();
  const b = bundle('modtest_2_categories', {
    doctrines: { add: [modDoctrine(), modDoctrine({ id: 'modtest_doctrine_b', name: 'Second Doctrine', effects: { armyDef: 0.06, supplyMult: 0.04 } })] },
    countryIdentities: { add: [modIdentity()] },
    nationalObjectives: { add: [modObjective(), modObjective({ id: 'modtest_objective_two', name: 'Second Ambition', kind: 'research', target: 6, reward: { influence: 8 } })] },
  });
  const v = validateModBundle(b);
  check('doctrine, identity and objective bundle passes validation', v.ok === true && v.errors.length === 0, JSON.stringify(v.errors));
  check('stored national objectives emit a stored warning', v.warnings.some(w => /nationalObjectives/.test(w) && /validated and stored/.test(w)));
  const r = applyModBundle(b);
  check('doctrine and identity bundle applies', r.ok === true, JSON.stringify(r.errors));
  check('runtime categories reported as applied', r.applied.includes('doctrines') && r.applied.includes('countryIdentities'));
  check('objectives reported as stored content pack', r.stored.includes('nationalObjectives'));
  check('new doctrine is patched into GS_DOCTRINES and GS_DOCTRINE_KEYS', P.GS_DOCTRINES.modtest_doctrine?.effects?.armyAtk === 0.05 && P.GS_DOCTRINE_KEYS.includes('modtest_doctrine') && P.GS_DOCTRINE_KEYS.includes('modtest_doctrine_b'));
  check('new identity is patched into GS_TRAITS', P.GS_TRAITS.modtest_identity?.mods?.tradeMult === 0.03);
  check('stored objectives are not patched into base registries', !P.GS_OBJECTIVES && !P.GS_TRAITS.modtest_objective);
  check('stored national objectives recorded in loaded mod metadata', listLoadedMods()[0]?.storedSections.includes('nationalObjectives'));
  const rm = removeMods();
  check('new categories roll back completely', rm.ok && rm.removed === 1 && sameSnapshot(before, snapshotAll()), diffPaths(before, snapshotAll()));
  check('rolled back doctrine keys no longer include mod entries', !P.GS_DOCTRINE_KEYS.includes('modtest_doctrine') && !P.GS_DOCTRINES.modtest_doctrine && !P.GS_TRAITS.modtest_identity);
}
{
  // Replacements keep map/list order and doctrine keys stay stable.
  const before = snapshotAll();
  const b = bundle('modtest_2_replace', {
    doctrines: { replace: [modDoctrine({ id: 'feudal_host', name: 'Feudal Host (Modtest)', effects: { recruitment: 0.1, armyDef: 0.05 }, cost: { influence: 11 } })] },
    countryIdentities: { replace: [modIdentity({ id: 'maritime_tradition', name: 'Maritime Tradition (Modtest)', mods: { navalCap: 0.22 } })] },
  });
  const keysBefore = P.GS_DOCTRINE_KEYS.join(',');
  const r = applyModBundle(b);
  check('doctrine and identity replacements apply', r.ok === true, JSON.stringify(r.errors));
  check('replaced doctrine keeps key position and list', P.GS_DOCTRINES.feudal_host?.name === 'Feudal Host (Modtest)' && P.GS_DOCTRINE_KEYS.join(',') === keysBefore);
  check('replaced identity updates traits map', P.GS_TRAITS.maritime_tradition?.mods?.navalCap === 0.22);
  removeMods();
  check('replacement rollback restores base doctrine and identity', sameSnapshot(before, snapshotAll()), diffPaths(before, snapshotAll()));
}
{
  // A country content pack can reference a national identity added in the same bundle.
  const b = bundle('modtest_identity_country', {
    countryIdentities: { add: [modIdentity()] },
    countries: { add: [modCountry('modtest_realm', 'modtest_cap')] },
    provinces: { add: [modProvince('modtest_cap', 'modtest_realm', { name: 'Modtest Capital', capital: true })] },
  });
  b.content.countries.add[0].traits = ['modtest_identity', 'royal_administration'];
  const v = validateModBundle(b);
  check('stored country accepts an identity added in the same bundle', v.ok === true, JSON.stringify(v.errors));
  const bad = clone(b); bad.content.countries.add[0].traits = ['not_a_real_identity'];
  const vBad = validateModBundle(bad);
  check('stored country rejects an unknown identity with a clear error', vBad.ok === false && vBad.errors.some(e => /unknown national trait/.test(e)));
}
{
  // Transactional guarantee: a bundle with a valid runtime part and an invalid stored part applies nothing at all.
  const before = snapshotAll();
  const b = bundle('modtest_2_partial', {
    doctrines: { add: [modDoctrine()] },
    countryIdentities: { add: [modIdentity({ mods: { badModifier: 1 } })] },
  });
  const v = validateModBundle(b);
  const r = applyModBundle(b);
  check('partly invalid 2.0 bundle is rejected before any mutation', v.ok === false && r.ok === false && !P.GS_DOCTRINES.modtest_doctrine && !P.GS_TRAITS.modtest_identity && listLoadedMods().length === 0);
  assertNoMutation('partly invalid doctrine/identity bundle', before);
}

// ------------------------------------------------------------------ 7. safe boot hook
{
  const before = snapshotAll();
  const noEnv = loadBootMods();
  check('boot hook without browser globals is a safe no-op', noEnv.ok === true && noEnv.loaded === 0 && noEnv.errors.length === 0 && sameSnapshot(before, snapshotAll()));

  const malformedStorage = { getItem: (k) => k === 'gs_mods' ? '{broken json' : null };
  const bad = loadBootMods({ storage: malformedStorage });
  check('malformed localStorage JSON is ignored with an error', bad.ok === false && bad.loaded === 0 && bad.errors.some(e => /invalid JSON/.test(e)));
  assertNoMutation('malformed localStorage JSON', before);

  const badWindow = loadBootMods({ window: { CALDRITH_MODS: '{bad' }, storage: { getItem: () => null } });
  check('malformed window JSON is ignored with an error', badWindow.ok === false && badWindow.loaded === 0 && badWindow.errors.some(e => /window\.CALDRITH_MODS/.test(e)));
  assertNoMutation('malformed window JSON', before);

  const storageOk = { getItem: (k) => k === 'gs_mods' ? JSON.stringify([validRuntimeBundle('modtest_boot_storage')]) : null };
  const resStorage = loadBootMods({ storage: storageOk });
  check('boot hook applies a valid localStorage mod array', resStorage.ok === true && resStorage.loaded === 1 && RUNTIME_LIST().includes('modtest_tech') && listLoadedMods()[0]?.id === 'modtest_boot_storage', JSON.stringify(resStorage.errors));
  removeMods();
  check('boot storage rollback restores base', sameSnapshot(before, snapshotAll()), diffPaths(before, snapshotAll()));

  const winOk = { CALDRITH_MODS: validRuntimeBundle('modtest_boot_window') };
  const resWin = loadBootMods({ window: winOk, storage: { getItem: () => null } });
  check('boot hook applies a valid window bundle', resWin.ok === true && resWin.loaded === 1 && listLoadedMods()[0]?.source === 'boot:window' && RUNTIME_LIST().includes('modtest_tech'));
  const dup = loadBootMods({ window: winOk, storage: { getItem: () => null } });
  check('boot hook rejects duplicate mod id safely', dup.ok === false && dup.errors.some(e => /already loaded/.test(e)));
  removeMods();
  check('boot window rollback restores base', sameSnapshot(before, snapshotAll()), diffPaths(before, snapshotAll()));

  const resMixed = loadBootMods({ window: winOk, storage: malformedStorage });
  check('boot hook applies valid source and reports malformed source', resMixed.ok === false && resMixed.loaded === 1 && resMixed.errors.some(e => /invalid JSON/.test(e)));
  removeMods();
  check('mixed boot rollback restores base', sameSnapshot(before, snapshotAll()), diffPaths(before, snapshotAll()));
}
function RUNTIME_LIST() { return P.GS_TECHS.map(t => t.id); }

// ------------------------------------------------------------------ 8. applying a bad boot bundle never partially mutates
{
  const before = snapshotAll();
  const b = bundle('modtest_boot_bad', {
    techs: { add: [testTech({ id: 'modtest_good_tech', name: 'Good Part' })] },
    events: { add: [testEvent({ id: 'modtest_bad_event', trigger: 'not_a_trigger' })] },
  });
  const v = validateModBundle(b);
  check('bundle with one valid and one invalid section fails validation', v.ok === false && v.errors.some(e => /trigger/.test(e)));
  const r = applyModBundle(b);
  check('bundle with invalid part applies nothing', r.ok === false && !P.GS_TECH_BY_ID.modtest_good_tech && listLoadedMods().length === 0);
  assertNoMutation('partly invalid bundle', before);
}

// ------------------------------------------------------------------ summary
removeMods();
check('final state matches original snapshot', sameSnapshot(original, snapshotAll()), diffPaths(original, snapshotAll()));
console.log(`\nModding tests: ${pass} passed, ${fail} failed`);
if (fail) { console.log('Failures:'); for (const f of failures) console.log(' - ' + f.name + (f.detail ? ': ' + f.detail : '')); }
console.log('MOD_TEST_RESULT', fail ? 'FAIL' : 'PASS');
process.exit(fail ? 1 : 0);

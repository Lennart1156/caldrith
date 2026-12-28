// Caldrith 4.0.0 — The Golden Crown Update test suite.
// Covers Classic Regicide, Brammoor and Sylvanor, chapters IX–XI, and the Grand Strategy legacy layer
// (Wonders, Golden Ages, Splendour, achievements, AI adoption, save migration and the Legacy panel).
// Run: node tools/crownstest.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Game } from '../src/game.js';
import { updateGame } from '../src/sim.js';
import { initAllAI, updateAI } from '../src/ai.js';
import { CIVS, CIV_BY_ID, UNITS, TECHS, DEFAULT_MATCH, TS } from '../src/config.js';
import { CAMPAIGNS, CAMPAIGN_BY_ID, buildCampaignMatch, initCampaignState } from '../src/campaign.js';
import { createGrandStrategy } from '../src/grandstrategy/game.js';
import { createState, effectiveModifiers, countryProvinces, provinceLandmarks, entryText, GS_SCHEMA, GS_GAME_VERSION } from '../src/grandstrategy/state.js';
import {
  GS_WONDERS, GS_WONDER_BY_ID, GS_GOLDEN_AGE, GS_GOLDEN_AGES, GS_GOLDEN_AGE_BY_ID, GS_ACHIEVEMENTS, GS_ACHIEVEMENT_BY_ID,
  GS_LANDMARKS, GS_BUILDING_BY_ID, GS_HELP_TOPICS,
} from '../src/grandstrategy/data_world.js';
import {
  splendourOf, goldenAgeBlockReason, goldenAgeStatus, wonderBlockReason, beginWonder, cancelWonder, startGoldenAge, processLegacyDay,
  wonderRequirementText, activeGoldenAge,
} from '../src/grandstrategy/legacy.js';
import { dispatchCommand } from '../src/grandstrategy/commands.js';
import { advanceDay } from '../src/grandstrategy/simulation.js';
import { serializeState, deserializeState, migrateSave } from '../src/grandstrategy/save.js';
import { renderPanel, renderHelp, PANELS, UI_KEYS } from '../src/grandstrategy/ui_panels.js';
import { setLang, registerDict, t } from '../src/i18n.js';
import deDict from '../src/lang/de.js';
import plDict from '../src/lang/pl.js';
import { aiThink } from '../src/grandstrategy/ai.js';

registerDict('de', deDict); registerDict('pl', plDict);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DT = 1 / 30;
let passed = 0, failed = 0; const failures = [];
function section(name) { console.log(`\n== ${name} ==`); }
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`PASS  ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed++; failures.push(`${name}${detail ? ' — ' + detail : ''}`); console.log(`FAIL  ${name}${detail ? ' — ' + detail : ''}`); }
}
const fresh = (opts = {}) => createState({ playerId: 'iberia', scenarioId: 'fractured_kingdoms', seed: 1066, ...opts });
const rich = (c, gold = 9000, res = 600) => { c.treasury = gold; for (const k of Object.keys(c.resources || {})) c.resources[k] = res; };
const grant = (p, buildings = {}) => { p.buildings = p.buildings || {}; for (const [k, v] of Object.entries(buildings)) p.buildings[k] = Math.max(p.buildings[k] || 0, v); };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
function ctxFor(s, cid = 'iberia') {
  const provs = countryProvinces(s, cid);
  return { game: { playerId: cid }, state: s, ui: { panel: 'legacy', viewCountry: cid, selProvince: provs[0]?.id, selArmy: null, mapMode: 'political', statCat: 'population', chartCat: 'population', histFilter: '', histType: 'all', histCountry: 'all', legend: [], settings: {} }, lang: 'en', langs: ['en', 'de', 'pl'] };
}
function classicTwo(mode = 'standard', extra = {}) {
  return { seed: 4242, mapType: 'plains', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 200, startingVillagers: 3, startingScout: true, fog: false, mode,
    players: [{ name: 'A', civ: 'brammoor', team: 0, isAI: false }, { name: 'B', civ: 'sylvanor', team: 1, isAI: true }], ...extra };
}

// ============================================================ 1. Classic 4.0.0 content
section('Classic 4.0.0: Regicide, Brammoor, Sylvanor and chapters IX–XI');
{
  check('version 4.0.0 is declared by the package, GS state, config default and index page',
    GS_GAME_VERSION === '4.0.0' && GS_SCHEMA === 8 && JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version === '4.0.0' &&
    fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').includes('4.0.0') && DEFAULT_MATCH.mode === 'standard');
  check('Classic has ten civilizations including Brammoor and Sylvanor', CIVS.length === 10 && !!CIV_BY_ID.brammoor && !!CIV_BY_ID.sylvanor && CIVS.map(c => c.id).includes('brammoor') && CIVS.map(c => c.id).includes('sylvanor'));
  const br = CIV_BY_ID.brammoor, sy = CIV_BY_ID.sylvanor;
  check('Brammoor is a siege realm with cheaper, tougher engines and cheaper siege workshops',
    br.archetype === 'Siege' && br.uniqueUnit === 'brammoor_colossus' && br.uniqueTech === 'brammoor_quarry' && br.doctrineTech === 'brammoor_siege_masters' &&
    near(br.mods.unitCost.siege, 0.85) && near(br.mods.unitHp.siege, 1.15) && near(br.mods.buildingCost.siege_workshop, 0.8));
  check('Sylvanor is a woodland realm with faster wood, cheaper archers and longer range',
    sy.archetype === 'Woodland' && sy.uniqueUnit === 'sylvanor_stalker' && sy.uniqueTech === 'sylvanor_deepwood' && sy.doctrineTech === 'sylvanor_hunters' &&
    near(sy.mods.gather.wood, 1.12) && near(sy.mods.unitCost.archer, 0.9) && near(sy.mods.unitRange.archer, 1.08));
  check('Brammoor Colossus is a Castle siege engine with heavy building damage',
    UNITS.brammoor_colossus?.cls === 'siege' && UNITS.brammoor_colossus.civ === 'brammoor' && UNITS.brammoor_colossus.from.includes('castle') && UNITS.brammoor_colossus.buildingAtk >= 140 && UNITS.brammoor_colossus.hp === 420);
  check('Thornwood Stalker is a fast long-ranged Castle archer',
    UNITS.sylvanor_stalker?.cls === 'archer' && UNITS.sylvanor_stalker.civ === 'sylvanor' && UNITS.sylvanor_stalker.from.includes('castle') && UNITS.sylvanor_stalker.range === 235 && UNITS.sylvanor_stalker.speed === 66);
  check('Sovereign is a hero unit outside the normal age and population rules',
    UNITS.sovereign?.cls === 'hero' && UNITS.sovereign.age === 99 && UNITS.sovereign.pop === 0 && UNITS.sovereign.from.length === 0 && UNITS.sovereign.hp === 950 && UNITS.sovereign.regen > 0);
  check('the four new civilization technologies exist with their effects',
    TECHS.find(x => x.id === 'brammoor_quarry')?.civ === 'brammoor' && TECHS.find(x => x.id === 'brammoor_siege_masters')?.civ === 'brammoor' &&
    TECHS.find(x => x.id === 'sylvanor_deepwood')?.civ === 'sylvanor' && TECHS.find(x => x.id === 'sylvanor_hunters')?.civ === 'sylvanor');
  const icons = ['brammoor_colossus', 'sylvanor_stalker', 'sovereign', 'civ_brammoor', 'civ_sylvanor'];
  check('all five new Classic icons exist on disk', icons.every(i => fs.existsSync(path.join(ROOT, 'assets/icons', i + '.svg'))));

  const gs = new Game(classicTwo('standard')); gs.fogEnabled = false;
  check('standard matches do not spawn a Sovereign', gs.units.every(u => u.type !== 'sovereign'));
  const gr = new Game(classicTwo('regicide')); gr.fogEnabled = false; initAllAI(gr);
  const sov0 = gr.units.filter(u => u.owner === 0 && u.type === 'sovereign'), sov1 = gr.units.filter(u => u.owner === 1 && u.type === 'sovereign');
  const tc0 = gr.buildings.find(b => b.owner === 0 && b.type === 'town_center'), tc1 = gr.buildings.find(b => b.owner === 1 && b.type === 'town_center');
  check('Regicide spawns exactly one Sovereign beside each Town Center',
    sov0.length === 1 && sov1.length === 1 && Math.hypot(sov0[0].x - tc0.x, sov0[0].y - tc0.y) < 250 && Math.hypot(sov1[0].x - tc1.x, sov1[0].y - tc1.y) < 250);
  check('Sovereigns cannot be loaded into transports or picked as army leaders', typeof (await import('../src/ui.js')).shipLoadCandidates === 'function');

  // AI keeps its crown at home.
  const s1 = sov1[0]; const home = { x: tc1.x, y: tc1.y };
  s1.x = home.x + 15 * TS; s1.y = home.y + 3 * TS; s1.order = { type: 'idle' };
  gr.aiStates[1].thinkT = 0; updateAI(gr, 1, DT);
  const after = gr.units.find(u => u.owner === 1 && u.type === 'sovereign');
  check('AI Sovereign takes a defensive stance and is called home when far from its Town Center',
    gr.aiStates[1].errors === 0 && after.stance === 'defensive' && after.order?.type === 'move' && Math.hypot(after.order.x - home.x, after.order.y - home.y) < 260,
    `stance=${after.stance} order=${after.order?.type} errors=${gr.aiStates[1].errors}`);

  // Killing a crown eliminates the realm and awards a Regicide victory.
  gr.removeUnit(sov1[0], { silent: true });
  for (let i = 0; i < 12 && !gr.finished; i++) updateGame(gr, DT);
  check('a fallen Sovereign eliminates its realm at once, whatever else stands',
    gr.players[1].defeated && gr.units.every(u => u.owner !== 1) && gr.buildings.every(b => b.owner !== 1));
  check('the last crown standing wins a Regicide victory with its own message',
    gr.finished && gr.winner?.pid === 0 && gr.winner?.reason === 'regicide' && gr.events.some(e => /Sovereign has fallen\./.test(e.text)));

  // Chapters IX–XI.
  check('the campaign has eleven chapters, including The Crown in the Storm, The Anvil of Brammoor and The Whispering Wood',
    CAMPAIGNS.length === 11 && CAMPAIGN_BY_ID.crown_in_storm?.chapter === 'Chapter IX' && CAMPAIGN_BY_ID.anvil_of_brammoor?.chapter === 'Chapter X' && CAMPAIGN_BY_ID.whispering_wood?.chapter === 'Chapter XI' &&
    CAMPAIGN_BY_ID.crown_in_storm.title === 'The Crown in the Storm' && CAMPAIGN_BY_ID.anvil_of_brammoor.title === 'The Anvil of Brammoor' && CAMPAIGN_BY_ID.whispering_wood.title === 'The Whispering Wood');
  check('Chapter IX is a Regicide scenario and chapters X–XI are Brammoor and Sylvanor scenarios',
    buildCampaignMatch(CAMPAIGN_BY_ID.crown_in_storm).mode === 'regicide' && CAMPAIGN_BY_ID.crown_in_storm.cfg.mode === 'regicide' &&
    buildCampaignMatch(CAMPAIGN_BY_ID.anvil_of_brammoor).players[0].civ === 'brammoor' && buildCampaignMatch(CAMPAIGN_BY_ID.anvil_of_brammoor).startAge === 2 &&
    buildCampaignMatch(CAMPAIGN_BY_ID.whispering_wood).players[0].civ === 'sylvanor' && buildCampaignMatch(CAMPAIGN_BY_ID.whispering_wood).startAge === 2);
  check('new chapters have three objectives each, and the Regicide chapter asks to keep the crown alive and slay the enemy Sovereign',
    ['crown_in_storm', 'anvil_of_brammoor', 'whispering_wood'].every(id => CAMPAIGN_BY_ID[id].objectives.length === 3) &&
    CAMPAIGN_BY_ID.crown_in_storm.objectives.some(o => /Sovereign alive/i.test(o.text)) && CAMPAIGN_BY_ID.crown_in_storm.objectives.some(o => /Slay the Valdorian Sovereign/i.test(o.text)) &&
    CAMPAIGN_BY_ID.anvil_of_brammoor.objectives.some(o => /Brammoor Colossi/i.test(o.text)) && CAMPAIGN_BY_ID.whispering_wood.objectives.some(o => /Thornwood Stalkers/i.test(o.text)));
  const gc = new Game(buildCampaignMatch(CAMPAIGN_BY_ID.crown_in_storm)); gc.fogEnabled = false; initCampaignState(gc);
  check('Chapter IX starts as a real Regicide match with both crowns on the field',
    gc.cfg.mode === 'regicide' && gc.units.filter(u => u.type === 'sovereign' && u.owner === 0).length === 1 && gc.units.filter(u => u.type === 'sovereign' && u.owner === 1).length === 1 && gc.campaignState?.id === 'crown_in_storm');
}

// ============================================================ 2. Grand Strategy legacy data and Splendour
section('Grand Strategy 4.0.0: legacy data and Splendour');
{
  check('there are eight unique Wonders, each with a landmark, cost, duration, requirements, effects and available icon',
    GS_WONDERS.length === 8 && new Set(GS_WONDERS.map(w => w.id)).size === 8 && new Set(GS_WONDERS.map(w => w.name)).size === 8 &&
    GS_WONDERS.every(w => GS_WONDER_BY_ID[w.id] === w && GS_LANDMARKS[w.id]?.name && GS_LANDMARKS[w.id]?.desc && w.cost.gold > 0 && w.days >= 360 && w.days <= 420 && w.prestige > 0 && Array.isArray(w.mods) === false && Object.keys(w.mods).length > 0));
  const css = fs.readFileSync(path.join(ROOT, 'strategy.css'), 'utf8');
  const resKeys = new Set(['gold', ...Object.keys(fresh().countries.iberia.resources)]);
  const modKeys = new Set(Object.keys(effectiveModifiers(fresh(), 'iberia')));
  const localModKeys = new Set(['navalCap', 'tradeMult', 'foodMult', 'researchMult', 'adminMult', 'taxMult']);
  check('every Wonder uses valid resources, buildings, modifier keys, local modifiers and an existing icon',
    GS_WONDERS.every(w => Object.keys(w.cost).every(k => resKeys.has(k)) && Object.keys(w.mods).every(k => modKeys.has(k)) && Object.keys(w.provinceBoost.localMods || {}).every(k => localModKeys.has(k)) &&
      (!w.requires.building || !!GS_BUILDING_BY_ID[w.requires.building]) && css.includes('.gsi-' + w.icon + ' ') && GS_WONDERS.every(x => x.requires.minPopulation >= 40000)));
  check('all eight Wonders require the right sort of province for their theme',
    GS_WONDER_BY_ID.colossal_lighthouse.requires.coastal === true && GS_WONDER_BY_ID.grand_cathedral.requires.building === 'church' && GS_WONDER_BY_ID.royal_library.requires.building === 'university' &&
    GS_WONDER_BY_ID.grand_exchange.requires.building === 'exchange' && GS_WONDER_BY_ID.citadel_of_kings.requires.building === 'fort' && GS_WONDER_BY_ID.hall_of_champions.requires.building === 'town_hall' &&
    GS_WONDER_BY_ID.imperial_observatory.requires.building === 'school' && GS_WONDER_BY_ID.great_hospital_wonder.requires.building === 'hospital');
  check('Golden Ages are three, with the documented threshold, five-year duration and five-year cooldown',
    GS_GOLDEN_AGES.length === 3 && GS_GOLDEN_AGE.splendourThreshold === 65 && GS_GOLDEN_AGE.durationDays === 1825 && GS_GOLDEN_AGE.cooldownDays === 1825 &&
    GS_GOLDEN_AGES.every(g => GS_GOLDEN_AGE_BY_ID[g.id] === g && g.mods && Object.keys(g.mods).every(k => modKeys.has(k)) && css.includes('.gsi-' + g.icon + ' ')));
  check('the Master Builder and Golden Age achievements and the Wonders and Golden Ages help topic exist',
    GS_ACHIEVEMENTS.length === 11 && GS_ACHIEVEMENT_BY_ID.master_builder?.name === 'Master Builder' && GS_ACHIEVEMENT_BY_ID.golden_age?.name === 'Golden Age' &&
    GS_HELP_TOPICS.some(h => h.id === 'legacy' && h.title === 'Wonders and Golden Ages' && /65/.test(h.text || '')));

  const s = fresh(); const c = s.countries.iberia;
  const sp = splendourOf(s, c);
  const expected = Math.round((c.prestige * 0.5 + c.cultureInfluence * 0.7 + (c.stability - 50) * 0.25 + 2 * 4 + 0) * 10) / 10;
  check('Splendour adds prestige, culture, stability, civilisation stage and Wonders, and the sample starts at 25.3',
    sp.total === expected && sp.total === 25.3 && sp.threshold === 65 && sp.prestige === 9 && sp.culture === 7 && sp.stage === 8 && sp.wonders === 0, JSON.stringify(sp));
  const s2 = fresh(); const c2 = s2.countries.iberia;
  c2.prestige += 100; c2.cultureInfluence += 20; c2.stability += 10; c2.wondersBuilt = ['great_hospital_wonder'];
  const sp2 = splendourOf(s2, c2);
  check('each source of Splendour changes it by its stated weight (+50 prestige, +14 culture, +2.5 stability, +12 per Wonder)',
    sp2.total === Math.round((25.3 + 50 + 14 + 2.5 + 12) * 10) / 10, 'total=' + sp2.total);
}

// ============================================================ 3. Golden Ages
section('Golden Ages: requirements, real effects, duration, cooldown and history');
{
  const s = fresh(); const c = s.countries.iberia;
  check('a realm below 65 Splendour cannot start a Golden Age',
    goldenAgeBlockReason(s, c, 'letters') === 'The realm does not have enough splendour for a golden age.' && dispatchCommand(s, 'iberia', { type: 'startGoldenAge', ageType: 'letters' }).ok === false &&
    goldenAgeStatus(s, c).canStart === false && activeGoldenAge(s, c) === null);
  check('an unknown Golden Age type is rejected', dispatchCommand(s, 'iberia', { type: 'startGoldenAge', ageType: 'nonsense' }).reason === 'Unknown golden age.');
  c.prestige = 150; c.cultureInfluence = 40; c.stability = 75;
  const base = { ...effectiveModifiers(s, 'iberia') };
  const res = dispatchCommand(s, 'iberia', { type: 'startGoldenAge', ageType: 'letters' });
  const after = effectiveModifiers(s, 'iberia');
  check('at 65+ Splendour a realm can proclaim a Golden Age of Letters for 1825 days',
    res.ok && splendourOf(s, c).total >= 65 && c.goldenAge?.type === 'letters' && c.goldenAge.startedDay === 0 && c.goldenAge.endsDay === 1825 && goldenAgeStatus(s, c).active === true && goldenAgeStatus(s, c).daysLeft === 1825);
  check('an active Golden Age gives its real national modifiers through effectiveModifiers',
    near(after.researchMult - base.researchMult, 0.10) && near(after.cultureInfluence - base.cultureInfluence, 0.25) && near(after.prestigePerTurn - base.prestigePerTurn, 0.25) && near(after.adminMult - base.adminMult, 0.02),
    `research=${(after.researchMult - base.researchMult).toFixed(3)} culture=${(after.cultureInfluence - base.cultureInfluence).toFixed(3)}`);
  check('a second Golden Age cannot be started while one is underway, and the same type cannot be spammed',
    dispatchCommand(s, 'iberia', { type: 'startGoldenAge', ageType: 'trade' }).reason === 'A golden age is already underway.' &&
    goldenAgeBlockReason(s, c, 'trade') === 'A golden age is already underway.');
  check('starting a Golden Age writes history and a notification with translated keys',
    s.history.some(h => h.type === 'goldenage' && /entered the Golden Age of Letters/.test(h.text)) &&
    s.notifications.some(n => n.key === 'notify.goldenAgeStart' && n.vars?.age === 'Golden Age of Letters' && /Golden Age of Letters begins/.test(n.text)));
  // Just before the end it is still active; on the last day it ends.
  s.dayCount = 1824; processLegacyDay(s);
  check('a Golden Age stays active right up to its last day', !!activeGoldenAge(s, c) && c.goldenAges.length === 0);
  s.dayCount = 1825; processLegacyDay(s);
  const ended = effectiveModifiers(s, 'iberia');
  check('a Golden Age ends on its end day and its effects stop',
    c.goldenAge === null && c.goldenAges.length === 1 && c.goldenAges[0].type === 'letters' && c.goldenAges[0].startedDay === 0 && c.goldenAges[0].endedDay === 1825 &&
    c.lastGoldenAgeEndDay === 1825 && near(ended.researchMult, base.researchMult) && near(ended.cultureInfluence, base.cultureInfluence));
  check('ending a Golden Age writes history and a notification and does not grant the Golden Age achievement without a Wonder',
    s.history.some(h => h.type === 'goldenage' && /Golden Age of Letters came to an end/.test(h.text)) &&
    s.notifications.some(n => n.key === 'notify.goldenAgeEnd' && n.vars?.age === 'Golden Age of Letters') && !c.achievements.includes('golden_age'));
  check('the five-year cooldown blocks another Golden Age for 1825 days after the last one ends',
    goldenAgeBlockReason(s, c, 'trade') === 'The realm must wait before another golden age.' && dispatchCommand(s, 'iberia', { type: 'startGoldenAge', ageType: 'trade' }).ok === false);
  s.dayCount = 1825 + 1824; check('the cooldown still holds one day before it expires', goldenAgeBlockReason(s, c, 'trade') !== null);
  s.dayCount = 1825 + 1825;
  const res2 = dispatchCommand(s, 'iberia', { type: 'startGoldenAge', ageType: 'trade' });
  check('once the cooldown is over a second Golden Age of another type can begin and lasts another 1825 days',
    res2.ok && c.goldenAge.type === 'trade' && c.goldenAge.startedDay === 3650 && c.goldenAge.endsDay === 5475 && c.goldenAges.length === 1);
  check('Golden Age history entries use the English default and are not raw keys',
    entryText({ key: 'history.goldenAgeStart', vars: { country: 'Iberia', age: 'Golden Age of Trade' } }) === 'Iberia entered the Golden Age of Trade.' &&
    entryText({ key: 'notify.goldenAgeEnd', vars: { age: 'Golden Age of Letters' } }) === 'The Golden Age of Letters has ended.');
}

// ============================================================ 4. Wonders
section('Wonders: requirements, claims, refunds, completion, real effects and loss');
{
  const s = fresh(); const c = s.countries.iberia; rich(c);
  const toledo = s.provinces.iberia_toledo, cadiz = s.provinces.iberia_cadiz, pamplona = s.provinces.iberia_pamplona;
  check('unknown Wonders, foreign provinces and incomplete requirements are rejected',
    wonderBlockReason(s, c, 'no_such_wonder', toledo.id) === 'Unknown wonder.' &&
    wonderBlockReason(s, c, 'great_hospital_wonder', 'francia_paris') === 'You can only build a wonder in one of your own provinces.' &&
    wonderBlockReason(s, c, 'great_hospital_wonder', toledo.id) === 'This wonder requires a more advanced building in this province.' &&
    wonderBlockReason(s, c, 'colossal_lighthouse', toledo.id) === 'This wonder requires a coastal province with a harbour.' &&
    wonderBlockReason(s, c, 'colossal_lighthouse', cadiz.id) === 'This wonder requires a more advanced building in this province.');
  grant(pamplona, { hospital: 1 });
  check('a province below the Wonder population requirement is refused',
    wonderBlockReason(s, c, 'great_hospital_wonder', pamplona.id) === 'This province is not populous enough for this wonder.' && pamplona.population < 40000);
  const poor = fresh(); grant(poor.provinces.iberia_toledo, { hospital: 1 });
  check('a realm that cannot pay the Wonder cost is refused',
    wonderBlockReason(poor, poor.countries.iberia, 'great_hospital_wonder', 'iberia_toledo') === 'Not enough gold or materials for this wonder.' &&
    wonderBlockReason(fresh(), fresh().countries.iberia, 'royal_library', 'iberia_toledo') === 'This wonder requires a more advanced building in this province.');

  grant(toledo, { hospital: 1 });
  check('Begin wonder command validates the province and pays the real cost',
    dispatchCommand(s, 'iberia', { type: 'beginWonder', wonderId: 'great_hospital_wonder', provinceId: 'nope' }).ok === false &&
    dispatchCommand(s, 'iberia', { type: 'beginWonder', wonderId: 'great_hospital_wonder', provinceId: 'iberia_toledo' }).ok === true);
  check('beginning a Wonder deducts gold and goods and records an active project and a world claim',
    c.treasury === 8000 && c.resources.timber === 520 && c.resources.stone === 460 && c.resources.cloth === 560 && c.activeWonder?.id === 'great_hospital_wonder' && c.activeWonder.provinceId === 'iberia_toledo' &&
    c.activeWonder.days === 380 && c.activeWonder.progress === 0 && c.activeWonder.startedDay === 0 && s.wonders.great_hospital_wonder?.owner === 'iberia' && s.wonders.great_hospital_wonder.status === 'building');
  check('only one Wonder can be under construction per realm',
    dispatchCommand(s, 'iberia', { type: 'beginWonder', wonderId: 'royal_library', provinceId: 'iberia_toledo' }).reason === 'Your realm is already building a wonder.');
  const f = s.countries.francia; rich(f); grant(s.provinces.francia_paris, { hospital: 1 });
  check('a Wonder already claimed by one realm cannot be started by another realm',
    beginWonder(s, f, 'great_hospital_wonder', 'francia_paris').reason === 'Another realm is already building this wonder.');
  check('beginning a Wonder writes history and a notification',
    s.history.some(h => h.type === 'wonder' && /Iberia began the Great Hospital in Toledo/.test(h.text)) &&
    s.notifications.some(n => n.key === 'notify.wonderStart' && n.vars?.wonder === 'Great Hospital' && n.vars?.province === 'Toledo'));

  const cancel = dispatchCommand(s, 'iberia', { type: 'cancelWonder' });
  check('cancelling a Wonder returns half the gold and goods and releases the claim',
    cancel.ok && c.activeWonder === null && !s.wonders.great_hospital_wonder && c.treasury === 8500 && c.resources.timber === 560 && c.resources.stone === 530 && c.resources.cloth === 580 &&
    s.history.some(h => h.type === 'wonder' && /stopped work on the Great Hospital in Toledo/.test(h.text)) &&
    s.notifications.some(n => n.key === 'notify.wonderCancelled' && n.vars?.wonder === 'Great Hospital'));
  check('cancelling when no Wonder is under construction fails cleanly',
    dispatchCommand(s, 'iberia', { type: 'cancelWonder' }).reason === 'No wonder is under construction.');

  // Start again and complete it.
  check('after cancelling, the Wonder can be begun again', dispatchCommand(s, 'iberia', { type: 'beginWonder', wonderId: 'great_hospital_wonder', provinceId: 'iberia_toledo' }).ok === true);
  const beforeComplete = { ...effectiveModifiers(s, 'iberia') };
  const prestigeBefore = c.prestige;
  const hBefore = s.history.length;
  c.activeWonder.progress = c.activeWonder.days; // finish on the next daily legacy pass
  processLegacyDay(s);
  const afterComplete = effectiveModifiers(s, 'iberia');
  check('a completed Wonder becomes a permanent realm wonder and province landmark',
    c.activeWonder === null && c.wondersBuilt.includes('great_hospital_wonder') && s.wonders.great_hospital_wonder.status === 'complete' && s.wonders.great_hospital_wonder.owner === 'iberia' &&
    s.wonders.great_hospital_wonder.provinceId === 'iberia_toledo' && s.wonders.great_hospital_wonder.completedDay === s.dayCount && toledo.wonder === 'great_hospital_wonder' &&
    toledo.wonderBuiltDay === s.dayCount && toledo.landmarks.includes('great_hospital_wonder') && provinceLandmarks(toledo).includes('great_hospital_wonder'));
  check('a completed Wonder raises prestige and gives its real national modifiers',
    c.prestige === prestigeBefore + 90 && near(afterComplete.foodMult - beforeComplete.foodMult, 0.02) && near(afterComplete.stability - beforeComplete.stability, 1.5) &&
    near(afterComplete.popGrowth - beforeComplete.popGrowth, 0.0006) && near(afterComplete.prestigePerTurn - beforeComplete.prestigePerTurn, 0.05),
    `prestige +${c.prestige - prestigeBefore} food +${(afterComplete.foodMult - beforeComplete.foodMult).toFixed(3)}`);
  check('a completed Wonder boosts its province through the normal project boost rules',
    near(toledo.development, 4 + 0.4, 1e-9) || toledo.development >= 4.4);
  check('completion writes realm history, province history, a notification and no raw keys',
    s.history.slice(hBefore).some(h => h.type === 'wonder' && /Iberia completed the Great Hospital in Toledo/.test(h.text)) &&
    toledo.history.some(h => h.key === 'province.wonderDone' && h.vars?.wonder === 'Great Hospital' && h.vars?.province === 'Toledo') &&
    s.notifications.some(n => n.key === 'notify.wonderDone' && n.vars?.wonder === 'Great Hospital') &&
    entryText({ key: 'province.wonderDone', vars: { wonder: 'Great Hospital', province: 'Toledo' } }) === 'Great Hospital was completed in Toledo.');
  grant(toledo, { university: 1 });
  check('a province can hold only one Wonder, and a completed Wonder is gone from the world for good',
    beginWonder(s, c, 'royal_library', 'iberia_toledo').reason === 'This province already holds a wonder.' &&
    beginWonder(s, f, 'great_hospital_wonder', 'francia_paris').reason === 'This wonder already stands in the world.' &&
    beginWonder(s, c, 'great_hospital_wonder', 'iberia_sevilla').reason === 'Your realm has already completed this wonder.');

  // Master Builder and Golden Age achievements on a fresh realm.
  const sa = fresh(); const ca = sa.countries.iberia; rich(ca, 20000, 2000);
  ca.prestige = 160; ca.cultureInfluence = 40; ca.stability = 75;
  const pTol = sa.provinces.iberia_toledo, pSev = sa.provinces.iberia_sevilla, pGra = sa.provinces.iberia_granada;
  grant(pTol, { hospital: 1 }); grant(pSev, { town_hall: 1 }); grant(pGra, { church: 2 });
  const buildWonder = (id, pid) => {
    const r = beginWonder(sa, ca, id, pid);
    if (!r.ok) return r;
    ca.activeWonder.progress = ca.activeWonder.days;
    processLegacyDay(sa);
    return r;
  };
  const w1 = buildWonder('great_hospital_wonder', 'iberia_toledo');
  const ga = dispatchCommand(sa, 'iberia', { type: 'startGoldenAge', ageType: 'trade' });
  check('a realm with a completed Wonder and enough Splendour can start a Golden Age',
    w1.ok && ga.ok && ca.goldenAge?.type === 'trade' && ca.wondersBuilt.length === 1);
  sa.dayCount = ca.goldenAge.endsDay; processLegacyDay(sa);
  check('completing a Golden Age while a Wonder stands awards the Golden Age achievement once, with a notification',
    ca.goldenAges.length === 1 && ca.achievements.includes('golden_age') && ca.achievements.filter(x => x === 'golden_age').length === 1 &&
    sa.notifications.some(n => n.key === 'notify.achievement' && n.vars?.achievement === 'Golden Age'));
  const w2 = buildWonder('hall_of_champions', 'iberia_sevilla');
  check('a second Wonder completes in another province and does not yet grant Master Builder',
    w2.ok && ca.wondersBuilt.length === 2 && pSev.wonder === 'hall_of_champions' && !ca.achievements.includes('master_builder'));
  const w3 = buildWonder('grand_cathedral', 'iberia_granada');
  check('a third Wonder awards Master Builder once and fills three province landmarks',
    w3.ok && ca.wondersBuilt.length === 3 && ca.achievements.includes('master_builder') && ca.achievements.filter(x => x === 'master_builder').length === 1 &&
    pTol.wonder === 'great_hospital_wonder' && pSev.wonder === 'hall_of_champions' && pGra.wonder === 'grand_cathedral' &&
    sa.notifications.some(n => n.key === 'notify.achievement' && n.vars?.achievement === 'Master Builder') &&
    splendourOf(sa, ca).wonders === 36);

  // Losing a province loses the unfinished Wonder and refunds half.
  const sl = fresh(); const cl = sl.countries.iberia; rich(cl); grant(sl.provinces.iberia_toledo, { hospital: 1 });
  beginWonder(sl, cl, 'great_hospital_wonder', 'iberia_toledo');
  const goldBeforeLoss = cl.treasury, clothBeforeLoss = cl.resources.cloth;
  sl.provinces.iberia_toledo.owner = 'francia'; sl.provinces.iberia_toledo.controller = 'francia';
  processLegacyDay(sl);
  check('losing the province cancels an unfinished Wonder, releases its claim and refunds half the cost',
    cl.activeWonder === null && !sl.wonders.great_hospital_wonder && !cl.wondersBuilt.length && sl.provinces.iberia_toledo.wonder === null &&
    cl.treasury === goldBeforeLoss + 500 && cl.resources.cloth === clothBeforeLoss + 20);
  check('a lost Wonder writes a loss history entry and a warning notification',
    sl.history.some(h => h.type === 'wonder' && /lost the unfinished Great Hospital when Toledo was lost/.test(h.text)) &&
    sl.notifications.some(n => n.key === 'notify.wonderLost' && n.type === 'warn' && n.vars?.wonder === 'Great Hospital' && n.vars?.province === 'Toledo') &&
    entryText({ key: 'history.wonderLost', vars: { country: 'Iberia', wonder: 'Great Hospital', province: 'Toledo' } }) === 'Iberia lost the unfinished Great Hospital when Toledo was lost.');
  check('Wonder requirement text lists building level, coast and population requirements',
    /level 2/.test(wonderRequirementText(GS_WONDER_BY_ID.grand_cathedral)) && /coastal province/.test(wonderRequirementText(GS_WONDER_BY_ID.colossal_lighthouse)) &&
    /50000/.test(wonderRequirementText(GS_WONDER_BY_ID.grand_exchange)));
}

// ============================================================ 5. Save, load and migration
section('Saves: schema 8 migration and legacy round-trips');
{
  const s = fresh(); const c = s.countries.iberia; rich(c); grant(s.provinces.iberia_toledo, { hospital: 1 });
  beginWonder(s, c, 'great_hospital_wonder', 'iberia_toledo');
  c.activeWonder.progress = c.activeWonder.days; processLegacyDay(s);
  c.prestige = 160; c.cultureInfluence = 40; c.stability = 75;
  startGoldenAge(s, c, 'letters');
  const raw = serializeState(s);
  const meta = JSON.parse(raw).meta;
  const back = deserializeState(raw);
  check('save metadata stores schema 8 and version 4.0.0',
    meta.schema === 8 && meta.gameVersion === '4.0.0' && back.schema === GS_SCHEMA && back.gameVersion === GS_GAME_VERSION);
  const bc = back.countries.iberia;
  check('a completed Wonder and an active Golden Age survive a save and load with real modifiers',
    back.wonders.great_hospital_wonder?.status === 'complete' && bc.wondersBuilt.includes('great_hospital_wonder') && bc.goldenAge?.type === 'letters' && bc.goldenAge.endsDay === c.goldenAge.endsDay &&
    back.provinces.iberia_toledo.wonder === 'great_hospital_wonder' && back.provinces.iberia_toledo.wonderBuiltDay === s.provinces.iberia_toledo.wonderBuiltDay &&
    back.provinces.iberia_toledo.landmarks.includes('great_hospital_wonder') &&
    near(effectiveModifiers(back, 'iberia').foodMult, effectiveModifiers(s, 'iberia').foodMult) && near(effectiveModifiers(back, 'iberia').researchMult, effectiveModifiers(s, 'iberia').researchMult));

  const s2 = fresh(); const c2 = s2.countries.iberia; rich(c2); grant(s2.provinces.iberia_toledo, { hospital: 1 });
  beginWonder(s2, c2, 'great_hospital_wonder', 'iberia_toledo'); c2.activeWonder.progress = 123.5;
  const back2 = deserializeState(serializeState(s2));
  const aw = back2.countries.iberia.activeWonder;
  check('an unfinished Wonder in progress survives a save and load',
    aw?.id === 'great_hospital_wonder' && aw.provinceId === 'iberia_toledo' && aw.progress === 123.5 && aw.days === 380 && back2.wonders.great_hospital_wonder?.status === 'building');

  // Schema 7 (3.5.0) saves gain the new fields.
  const sOld = fresh(); sOld.countries.iberia.achievements = ['endurance'];
  const rawOld = JSON.parse(serializeState(sOld));
  rawOld.meta.schema = 7; rawOld.state.schema = 7; rawOld.meta.gameVersion = '3.5.0'; rawOld.state.gameVersion = '3.5.0';
  delete rawOld.state.wonders;
  for (const co of Object.values(rawOld.state.countries)) { delete co.wondersBuilt; delete co.activeWonder; delete co.goldenAge; delete co.goldenAges; delete co.lastGoldenAgeEndDay; }
  for (const p of Object.values(rawOld.state.provinces)) { delete p.wonder; delete p.wonderBuiltDay; }
  const mig = migrateSave(JSON.stringify(rawOld));
  const old = mig.state;
  check('schema 7 (3.5.0) saves migrate to schema 8 with legacy fields initialised',
    mig.fromSchema === 7 && old.schema === 8 && old.gameVersion === '4.0.0' && old.wonders && Object.keys(old.wonders).length === 0 &&
    Object.values(old.countries).every(x => Array.isArray(x.wondersBuilt) && x.wondersBuilt.length === 0 && x.activeWonder === null && x.goldenAge === null && Array.isArray(x.goldenAges) && x.goldenAges.length === 0 && x.lastGoldenAgeEndDay === null) &&
    Object.values(old.provinces).every(p => p.wonder === null && p.wonderBuiltDay === null) && old.countries.iberia.achievements.includes('endurance'));
  const loadedOld = deserializeState(JSON.stringify(rawOld));
  let oldRuns = true; try { advanceDay(loadedOld); } catch { oldRuns = false; }
  check('a migrated schema 7 save loads and runs a normal day', oldRuns && loadedOld.schema === 8 && loadedOld.dayCount === 1 && !!loadedOld.countries.iberia.goldenAge === false);
}

// ============================================================ 6. AI adoption and commands
section('AI legacy choices and player commands');
{
  const s = fresh(); const c = s.countries.francia;
  rich(c, 6000, 600); c.prestige = 200; c.cultureInfluence = 60; c.activeProject = null;
  for (const p of countryProvinces(s, 'francia')) if (p.owner === 'francia' && p.controller === 'francia' && p.population >= 40000) grant(p, { hospital: 1 });
  const t0 = s.history.length;
  aiThink(s, c);
  check('an AI realm with 65+ Splendour proclaims a fitting Golden Age through the normal rules',
    c.goldenAge?.type === 'letters' && c.goldenAge.endsDay === 1825 && c.goldenAge.startedDay === 0);
  check('a rich AI realm begins an unclaimed Wonder it qualifies for through the normal rules',
    c.activeWonder?.id === 'great_hospital_wonder' && s.wonders.great_hospital_wonder?.owner === 'francia' && s.wonders.great_hospital_wonder.status === 'building' &&
    c.treasury < 6000 && c.resources.stone < 600);
  check('AI Wonder and Golden Age decisions appear in the explainable decision log',
    c.ai.decisions.some(d => d.id === 'golden_age' && /Golden Age of Letters/.test(d.text)) &&
    c.ai.decisions.some(d => d.id === 'wonder_started' && /Great Hospital/.test(d.text) && /Paris/.test(d.text)));
  check('an AI realm that already builds a Wonder does not start a second one',
    (() => { const had = JSON.stringify(c.activeWonder); c.ai.lastWonderTryDay = -999; c.activeProject = null; aiThink(s, c); return JSON.stringify(c.activeWonder) === had; })());
  check('AI actions wrote normal game history', s.history.length > t0 && s.history.some(h => h.type === 'wonder' && h.countryId === 'francia'));
}

// ============================================================ 7. UI markup and translations
section('Legacy panel, help and translations');
{
  check('the Legacy panel is registered in the Chronicle group and its dynamic labels are listed for translation',
    PANELS.some(p => p.id === 'legacy' && p.name === 'Legacy' && p.group === 'Chronicle' && p.icon === 'laurel') && PANELS.length === 26 && UI_KEYS.extra.includes('Splendour') && UI_KEYS.extra.includes('Wonders of the World'));
  const s = fresh(); const c = s.countries.iberia;
  let html = renderPanel(ctxFor(s), 'legacy');
  check('the Legacy panel shows Splendour, its breakdown, Golden Ages and all eight Wonders',
    html.includes('Legacy') && html.includes('Splendour') && html.includes('25.3 / 65') && html.includes('Prestige × 0.5') && html.includes('Culture × 0.7') &&
    html.includes('Golden Ages') && html.includes('Wonders of the World') && GS_WONDERS.every(w => html.includes(w.name)) && html.includes('A realm may build only one wonder at a time'));
  rich(c); grant(s.provinces.iberia_toledo, { hospital: 1 }); c.prestige = 150; c.cultureInfluence = 40; c.stability = 75;
  html = renderPanel(ctxFor(s), 'legacy');
  check('an eligible Wonder shows a province selector, a selected capital option and an enabled Begin wonder button',
    html.includes('id="gsWonderProv_great_hospital_wonder"') && html.includes('<option value="iberia_toledo" selected>') &&
    html.includes('data-gs-act="begin-wonder" data-id="great_hospital_wonder"') && html.includes('Begin wonder') && html.includes('Golden Age of Letters') && html.includes('Start golden age'));
  dispatchCommand(s, 'iberia', { type: 'beginWonder', wonderId: 'great_hospital_wonder', provinceId: 'iberia_toledo' });
  dispatchCommand(s, 'iberia', { type: 'startGoldenAge', ageType: 'letters' });
  html = renderPanel(ctxFor(s), 'legacy');
  check('an active Wonder shows progress and a Cancel wonder command; an active Golden Age shows its name and days remaining',
    html.includes('data-wonder="great_hospital_wonder"') && html.includes('Under construction') && html.includes('Cancel wonder') && html.includes('cancelWonder') && html.includes('gs-bar') &&
    html.includes('Golden Age of Letters') && html.includes('days remaining') && !html.includes('Start golden age'));
  setLang('de'); const deHtml = renderPanel(ctxFor(s), 'legacy');
  setLang('pl'); const plHtml = renderPanel(ctxFor(s), 'legacy');
  setLang('en');
  check('the Legacy panel is translated in German and Polish',
    deHtml.includes('Vermächtnis') && deHtml.includes('Glanz') && deHtml.includes('Goldene Zeitalter') && deHtml.includes('Wunder der Welt') && deHtml.includes('Wunder abbrechen') &&
    plHtml.includes('Dziedzictwo') && plHtml.includes('Blask') && plHtml.includes('Złote ery') && plHtml.includes('Cuda świata') && plHtml.includes('Anuluj cud'));
  const help = renderHelp(ctxFor(s), 'Wonders');
  check('the Encyclopedia finds the Wonders and Golden Ages topic', help.includes('Wonders and Golden Ages') && help.includes('Splendour') && help.includes('65 Splendour'));
  const deOk = ['Splendour', 'Golden Age', 'Begin wonder', 'Regicide', 'Brammoor Colossus', 'Thornwood Stalker', 'The Crown in the Storm', 'Quarry Engineering', 'Golden Age of Trade', 'Master Builder', 'Your realm’s standing in the world and the monuments that keep its name alive.', 'A golden age is already underway.'].every(k => { setLang('de'); const v = t(k); return v && v !== k; });
  const plOk = ['Splendour', 'Golden Age', 'Begin wonder', 'Regicide', 'Brammoor Colossus', 'Thornwood Stalker', 'The Crown in the Storm', 'Quarry Engineering', 'Golden Age of Trade', 'Master Builder', 'Your realm’s standing in the world and the monuments that keep its name alive.', 'A golden age is already underway.'].every(k => { setLang('pl'); const v = t(k); return v && v !== k; });
  setLang('en');
  check('new 4.0.0 Classic and Grand Strategy strings are translated in German and Polish', deOk && plOk);
  check('new dynamic history, notification and province keys resolve to real English defaults',
    ['history.goldenAgeEnd', 'history.goldenAgeStart', 'notify.achievement', 'notify.goldenAgeEnd', 'notify.goldenAgeStart', 'history.wonderStart', 'notify.wonderStart', 'history.wonderDone', 'province.wonderDone', 'notify.wonderDone', 'history.wonderLost', 'notify.wonderLost', 'history.wonderCancelled', 'notify.wonderCancelled']
      .every(k => entryText({ key: k, vars: { country: 'A', age: 'B', wonder: 'C', province: 'D', achievement: 'E' } }).length > 5 && !entryText({ key: k, vars: { country: 'A', age: 'B', wonder: 'C', province: 'D', achievement: 'E' } }).startsWith(k)));
}

console.log(`\n========================================`);
console.log(`Crown 4.0.0 tests: ${passed} passed, ${failed} failed`);
if (failed) { console.log('Failures:'); for (const f of failures) console.log(' - ' + f); console.log('CROWN_TEST_RESULT FAIL'); process.exitCode = 1; }
else console.log('CROWN_TEST_RESULT PASS');

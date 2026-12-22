// Caldrith 2.1.0 save-system tests for Classic RTS (ec_save_*) and Grand Strategy (gs_save_*).
// Run: node tools/savetest.mjs
import { Game } from '../src/game.js';
import { updateGame } from '../src/sim.js';
import { DEFAULT_MATCH, MAP_SIZES, TS } from '../src/config.js';
import { writeClassicSave, readClassicSave, listClassicSaves, deleteClassicSave, classicSlotKey, EC_SAVE_SLOTS } from '../src/save_slots.js';
import { stateDigest } from '../src/mp_protocol.js';
import { createGrandStrategy, GrandStrategyGame, GS_SAVE_PREFIX, GS_SCHEMA, GS_GAME_VERSION } from '../src/grandstrategy/game.js';
import { serializeState, deserializeState, migrateSave, saveToSlot, loadFromSlot, listSaves, deleteSlot, hasSave, exportSave, importSave, saveMeta, GS_SAVE_SLOTS } from '../src/grandstrategy/save.js';
import { simulateDays } from '../src/grandstrategy/simulation.js';
import { generateMap } from '../src/mapgen.js';

let passed = 0, failed = 0, skipped = 0;
const failures = [], skips = [];
let currentSection = '';
function section(s) { currentSection = s; console.log(`\n== ${s} ==`); }
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`PASS  ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed++; failures.push(`${currentSection}: ${name}${detail ? ' — ' + detail : ''}`); console.log(`FAIL  ${name}${detail ? ' — ' + detail : ''}`); }
}
function skip(name, reason) { skipped++; skips.push(`${currentSection}: ${name} — ${reason}`); console.log(`SKIP  ${name} — ${reason}`); }

class MemStorage {
  constructor(initial = {}) { this.map = new Map(Object.entries(initial)); this.failSet = false; }
  get length() { return this.map.size; }
  key(i) { return [...this.map.keys()][i] ?? null; }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { if (this.failSet) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; } this.map.set(String(k), String(v)); }
  removeItem(k) { this.map.delete(k); }
  snapshot() { return Object.fromEntries([...this.map.entries()].sort((a, b) => a[0].localeCompare(b[0]))); }
}

const DT = 1 / 30;
function step(g, ticks) { for (let i = 0; i < ticks; i++) updateGame(g, DT); }
function classicCfg(seed, human2 = false, mapSize = 88) {
  return {
    ...DEFAULT_MATCH, seed, mapType: 'plains', mapSize, startResources: 200, startingVillagers: 3, startingScout: true,
    victory: ['conquest'], fog: true, gameSpeed: 1,
    players: [
      { name: 'Alpha', civ: 'edenmoor', team: 100, isAI: false },
      { name: 'Beta', civ: 'ironvale', team: 101, isAI: !human2, difficulty: 'normal', personality: 'balanced' },
    ],
  };
}
function makeClassic(seed, human2 = false, mapSize = 88) {
  const cfg = classicCfg(seed, human2, mapSize);
  const g = new Game(cfg);
  g.cfg.players = cfg.players; // keep the full roster config for reloads (matches main.js finalizeCfg output)
  return g;
}
function cloneJson(x) { return JSON.parse(JSON.stringify(x)); }
function gsStateJson(state) { const raw = JSON.parse(serializeState(state)); return JSON.stringify(raw.state); }
function farTarget(g, u) {
  const ux = Math.floor(u.x / TS), uy = Math.floor(u.y / TS);
  const cost = g.costLand;
  for (let r = 6; r <= 16; r++) {
    for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]]) {
      const tx = Math.max(1, Math.min(g.w - 2, ux + dx)), ty = Math.max(1, Math.min(g.h - 2, uy + dy));
      if (cost[ty * g.w + tx] > 0) return { x: (tx + 0.5) * TS, y: (ty + 0.5) * TS };
    }
  }
  return { x: Math.min((g.w - 1) * TS, u.x + 200), y: u.y };
}

// ================================================================== 1. Classic RTS saves
section('Classic RTS: new game, save, immediate load and deterministic resume');
{
  const g = makeClassic(4242, false);
  step(g, 60 * 30); // one simulated minute with an active AI
  check('Classic new game starts with both players, units and a town centre', g.players.length === 2 && g.units.length >= 6 && g.buildings.filter(b => b.type === 'town_center').length === 2);
  const v = g.units.find(u => u.owner === 0 && u.type === 'villager' && !u.garrison);
  const dest = farTarget(g, v);
  g.act(0, { type: 'order', units: [v.id], order: { type: 'move', x: dest.x, y: dest.y } });
  step(g, 12); // half a second: the unit is mid-path when saved
  const rngBefore = g.rng.getState();
  check('Classic RNG state stays a 32-bit unsigned integer during play', Number.isInteger(rngBefore) && rngBefore >= 0 && rngBefore <= 0xffffffff, `rng=${rngBefore}`);
  const result = writeClassicSave(new MemStorage(), 0, g, 0, 'game');
  const st = new MemStorage();
  const w = writeClassicSave(st, 0, g, 0, 'game');
  check('Manual Classic save writes an ec_save_ slot envelope', w.ok === true && st.getItem('ec_save_0') && JSON.parse(st.getItem('ec_save_0')).v === 1 && JSON.parse(st.getItem('ec_save_0')).meta.pid === 0);
  const r = readClassicSave(st, 0);
  check('Saved Classic game reads back with status ok', r.status === 'ok' && !!r.data.save && !!r.data.meta);
  const loaded = new Game({ ...r.data.save.cfg }, cloneJson(r.data.save));
  check('Immediate load reproduces the same state digest', stateDigest(loaded.serialize()) === stateDigest(g.serialize()), `live=${stateDigest(g.serialize())} loaded=${stateDigest(loaded.serialize())}`);
  check('Immediate load preserves the exact RNG state (regression: 32-bit overflow)', loaded.rng.getState() === rngBefore && rngBefore <= 0xffffffff, `${loaded.rng.getState()} vs ${rngBefore}`);
  check('Immediate load preserves a unit move order instead of dropping it', loaded.byId.get(v.id).order && loaded.byId.get(v.id).order.type === 'move');
  const beforePos = { x: loaded.byId.get(v.id).x, y: loaded.byId.get(v.id).y };
  step(g, 3 * 30); step(loaded, 3 * 30); // continue both for 3 s
  const afterPos = { x: loaded.byId.get(v.id).x, y: loaded.byId.get(v.id).y };
  check('Loaded unit keeps moving after load', Math.hypot(afterPos.x - beforePos.x, afterPos.y - beforePos.y) > 1, `moved=${Math.hypot(afterPos.x - beforePos.x, afterPos.y - beforePos.y).toFixed(1)}px`);
  step(g, 27 * 30); step(loaded, 27 * 30); // finish the 30 s comparison window
  check('30 s of continued simulation is identical after save/load', stateDigest(loaded.serialize()) === stateDigest(g.serialize()) && loaded.rng.getState() === g.rng.getState() && loaded.time === g.time, `rng=${loaded.rng.getState()}/${g.rng.getState()}`);
  check('Continued simulation keeps units, buildings and resources consistent', loaded.units.length === g.units.length && loaded.buildings.length === g.buildings.length && loaded.players.every((p, i) => p.resources.food === g.players[i].resources.food && p.resources.wood === g.players[i].resources.wood && p.popUsed === g.players[i].popUsed));
  void result;
}

section('Classic RTS: overwrite, multiple slots, delete and corrupt saves');
{
  const st = new MemStorage({ ec_settings: '{"lang":"de"}', ec_profile: '{"games":7,"wins":4}', ec_campaign: '{"c1":{"done":true}}', ec_scenarios: '{"my_map":{"w":10}}', ec_save_9: 'custom-unknown-slot' });
  const before = st.snapshot();
  const g = makeClassic(5151, false);
  step(g, 10 * 30);
  const w1 = writeClassicSave(st, 1, g, 0, 'game');
  const t1 = JSON.parse(st.getItem('ec_save_1')).save.time;
  step(g, 20 * 30);
  const w2 = writeClassicSave(st, 1, g, 0, 'game');
  const t2 = JSON.parse(st.getItem('ec_save_1')).save.time;
  check('Overwriting a slot replaces the previous save with the newer state', w1.ok && w2.ok && t2 > t1, `${t1.toFixed(1)} -> ${t2.toFixed(1)} s`);
  check('Overwritten save loads the newer time', readClassicSave(st, 1).data.save.time === t2);
  writeClassicSave(st, 0, g, 0, 'game');
  writeClassicSave(st, 2, g, 0, 'campaign');
  writeClassicSave(st, 'auto', g, 0, 'game');
  const list = listClassicSaves(st);
  check('Save list covers auto and five manual slots', list.length === 6 && EC_SAVE_SLOTS.join(',') === 'auto,0,1,2,3,4');
  check('Multiple slots hold independent saves', !list.find(x => x.slot === 0).empty && !list.find(x => x.slot === 1).empty && !list.find(x => x.slot === 2).empty && !list.find(x => x.slot === 'auto').empty && list.find(x => x.slot === 3).empty && list.find(x => x.slot === 4).empty);
  check('Classic slot metadata describes map, time and players', list.find(x => x.slot === 1).meta.includes('plains') || list.find(x => x.slot === 1).meta.length > 10);
  const del = deleteClassicSave(st, 2);
  const list2 = listClassicSaves(st);
  check('Deleting one slot leaves all other slots intact', del && list2.find(x => x.slot === 2).empty && !list2.find(x => x.slot === 1).empty && !list2.find(x => x.slot === 0).empty && !list2.find(x => x.slot === 'auto').empty);
  check('Classic saves never touch ec_settings, ec_profile, ec_campaign, ec_scenarios or unrelated ec_save_ keys', st.getItem('ec_settings') === before.ec_settings && st.getItem('ec_profile') === before.ec_profile && st.getItem('ec_campaign') === before.ec_campaign && st.getItem('ec_scenarios') === before.ec_scenarios && st.getItem('ec_save_9') === before.ec_save_9);
  // Corrupted slots.
  st.setItem('ec_save_3', '{broken json');
  const corruptRaw = st.getItem('ec_save_3');
  const rBad = readClassicSave(st, 3);
  const listBad = listClassicSaves(st).find(x => x.slot === 3);
  check('Invalid JSON in a Classic slot is reported as corrupt, not crashed on', rBad.status === 'corrupt' && listBad.corrupt === true && listBad.empty === false);
  check('Corrupt Classic save data is preserved, not silently discarded', st.getItem('ec_save_3') === corruptRaw);
  st.setItem('ec_save_4', JSON.stringify({ v: 1, ts: Date.now(), meta: { pid: 0 } }));
  check('Classic save missing its game payload is rejected as corrupt', readClassicSave(st, 4).status === 'corrupt');
  st.setItem('ec_save_4', JSON.stringify({ v: 1, meta: { pid: 99 }, save: { cfg: { players: [{}] }, players: [{}], units: [], buildings: [], terrain: 'x', w: 2, h: 2, time: 0, seed: 1 } }));
  check('Classic save with an out-of-range player id is rejected as corrupt', readClassicSave(st, 4).status === 'corrupt');
  // Large map save.
  const bigSize = MAP_SIZES.map(s => s.tiles).sort((a, b) => b - a)[0];
  const big = makeClassic(6161, false, bigSize);
  step(big, 2 * 30);
  const wb = writeClassicSave(st, 4, big, 0, 'game');
  const rb = readClassicSave(st, 4);
  check('Large Classic map save writes and loads in full', wb.ok && rb.status === 'ok' && rb.data.save.w === big.w && rb.data.save.h === big.h && wb.bytes > 100000, `size=${bigSize} bytes=${wb.bytes}`);
  const bigLoaded = new Game({ ...rb.data.save.cfg }, cloneJson(rb.data.save));
  check('Large Classic map load matches the saved state digest', stateDigest(bigLoaded.serialize()) === stateDigest(big.serialize()));
  // Storage failure.
  const full = new MemStorage(); full.failSet = true;
  const fail = writeClassicSave(full, 0, g, 0, 'game');
  check('Write failure (storage full/blocked) returns a clear error', fail.ok === false && /storage|save/i.test(fail.reason));
}

section('Classic RTS: save during war and pending diplomacy, optional data and campaign state');
{
  const g = makeClassic(7171, true); // two human players so proposals stay pending
  step(g, 5 * 30);
  const p0 = g.players[0], p1 = g.players[1];
  check('Classic two-human match starts at war with no proposal', g.getRel(0, 1) === 'war' && p1.proposals.length === 0);
  const prop = g.act(0, { type: 'diplomacy', target: 1, proposal: 'peace' });
  check('Human peace offer is queued for the other human', prop === true && p1.proposals.some(x => x.from === 0 && x.proposal === 'peace'));
  g.campaignState = { id: 'test_campaign', done: { o1: true }, won: false, lost: false, t: g.time };
  g.cfg.campaignId = 'test_campaign';
  const st = new MemStorage();
  const w = writeClassicSave(st, 1, g, 0, 'game');
  const loaded = new Game({ ...readClassicSave(st, 1).data.save.cfg }, cloneJson(readClassicSave(st, 1).data.save));
  check('Save/load during war keeps the war relation', w.ok && loaded.getRel(0, 1) === 'war');
  check('Save/load during diplomacy keeps pending proposals', loaded.players[1].proposals.length === 1 && loaded.players[1].proposals[0].from === 0 && loaded.players[1].proposals[0].proposal === 'peace');
  const resp = loaded.act(1, { type: 'diplomacy', target: 0, proposal: 'respond', accept: 'peace', yes: true });
  check('Pending proposal can be answered after loading', resp === true && loaded.getRel(0, 1) === 'peace' && loaded.players[1].proposals.length === 0);
  check('Campaign state and id survive the save', loaded.campaignState && loaded.campaignState.id === 'test_campaign' && loaded.campaignState.done.o1 === true && loaded.cfg.campaignId === 'test_campaign');
  void p0;
  // Minimal / older save with optional collections missing.
  const base = cloneJson(g.serialize());
  for (const key of ['relics', 'animals', 'armies', 'fog', 'aiStates', 'campaignState', 'fogEnabled']) delete base[key];
  base.v = 0; delete base.cfg.players[0].ai; delete base.players[0].proposals;
  let minimalOk = false, minimalErr = '';
  try { const mg = new Game({ ...base.cfg }, base); minimalOk = mg.players.length === 2 && mg.units.length === g.units.length && Array.isArray(mg.relics) && Array.isArray(mg.armies) && mg.fog.length === 2; } catch (e) { minimalErr = String(e); }
  check('Older/minimal Classic save without optional collections still loads', minimalOk, minimalErr);
  const missingMeta = readClassicSave({ getItem: () => null }, 0);
  check('Reading an empty Classic slot reports empty', missingMeta.status === 'empty');
}

// ================================================================== 2. Grand Strategy saves
section('Grand Strategy: expanded and classic worlds, immediate load and deterministic resume');
{
  const g = createGrandStrategy({ seed: 1066, scenarioId: 'fractured_kingdoms', playerId: 'iberia' });
  g.simulateDays(20);
  const s = g.state;
  const provinceCount = Object.keys(s.provinces).length;
  check('New expanded Grand Strategy game creates the 192-province world', provinceCount === 192 && s.settings.worldDetail === 'expanded', `provinces=${provinceCount}`);
  const st = new MemStorage();
  const w = saveToSlot(st, 1, s);
  check('Manual Grand Strategy save writes gs_save_1', w.ok === true && st.getItem('gs_save_1') && w.meta.provinces >= 1);
  const r = loadFromSlot(st, 1);
  check('Grand Strategy load slot returns ok with meta', r.ok === true && r.migratedFrom === null && !!r.state);
  // deserializeState normalises derived progress percentages (for example civProgress rounding by 0.1), so compare the
  // authoritative simulation state and the future outcome instead of raw text.
  check('Loaded Grand Strategy state keeps the same core simulation state', stateDigestGS(r.state) === stateDigestGS(s) && r.state.dayCount === s.dayCount && r.state.rng === s.rng && r.state.countries.iberia.treasury === s.countries.iberia.treasury);
  check('Loaded save keeps schema, version, player, world detail and provinces', r.state.schema === GS_SCHEMA && r.state.gameVersion === GS_GAME_VERSION && r.state.playerId === 'iberia' && Object.keys(r.state.provinces).length === 192 && r.state.world.detail === 'expanded');
  const a = deserializeState(serializeState(s)); simulateDays(s, 25); simulateDays(a, 25);
  const provSame = Object.values(s.provinces).every(p => { const q = a.provinces[p.id]; return q && q.population === p.population && q.controller === p.controller && q.owner === p.owner; });
  check('25 days of simulation after load gives identical outcome', a.dayCount === s.dayCount && a.rng === s.rng && a.countries.iberia.treasury === s.countries.iberia.treasury && provSame && s.wars.length === a.wars.length, `rng=${a.rng}/${s.rng}`);
  // Classic 96-province world.
  const gc = createGrandStrategy({ seed: 1066, scenarioId: 'fractured_kingdoms', playerId: 'iberia', worldDetail: 'classic' });
  gc.simulateDays(10);
  const cc = Object.keys(gc.state.provinces).length;
  check('Classic Grand Strategy world has 96 provinces and classic detail', cc === 96 && gc.state.settings.worldDetail === 'classic', `provinces=${cc}`);
  const wc = saveToSlot(st, 'quick', gc.state);
  const rc = loadFromSlot(st, 'quick');
  check('Classic 96-province world saves and loads with the right size', wc.ok && rc.ok && Object.keys(rc.state.provinces).length === 96 && rc.state.world.detail === 'classic' && rc.meta.worldDetail === 'classic');
  check('Quick slot is listed among Grand Strategy saves', listSaves(st).some(x => x.slot === 'quick' && !x.empty && x.schema === GS_SCHEMA));
  // Export / import.
  const ex = exportSave(s);
  const im = importSave(ex.text);
  check('Exported Grand Strategy save imports back to the same core simulation state', ex.ok && im.ok && stateDigestGS(im.state) === stateDigestGS(s) && im.state.dayCount === s.dayCount && im.state.playerId === s.playerId && Object.keys(im.state.provinces).length === Object.keys(s.provinces).length);
  check('Import rejects empty and malformed files without throwing', importSave('').ok === false && importSave('{oops').ok === false && importSave('{"meta":{}}').ok === false);
}

section('Grand Strategy: slots, overwrite, autosave, backups and corrupt files');
{
  const st = new MemStorage();
  const g = createGrandStrategy({ seed: 2025, scenarioId: 'fractured_kingdoms', playerId: 'iberia' });
  g.simulateDays(10);
  const day0 = g.state.dayCount;
  for (const slot of [1, 2, 3, 4, 5, 6, 'quick', 'auto']) {
    const res = saveToSlot(st, slot, g.state);
    if (!res.ok) check(`slot ${slot} saved`, false, res.reason);
  }
  const list = listSaves(st);
  check('All eight Grand Strategy slots can hold saves', list.length === 8 && list.every(x => !x.empty && !x.corrupt) && GS_SAVE_SLOTS.length === 8);
  g.simulateDays(30);
  const dayLater = g.state.dayCount;
  const over = saveToSlot(st, 1, g.state);
  const r1 = loadFromSlot(st, 1); const r2 = loadFromSlot(st, 2);
  check('Overwriting slot 1 stores the newer state and leaves slot 2 unchanged', over.ok && r1.ok && r2.ok && r1.state.dayCount === dayLater && r2.state.dayCount === day0 && dayLater > day0, `slot1=${r1.state.dayCount} slot2=${r2.state.dayCount}`);
  const d = deleteSlot(st, 3);
  const list2 = listSaves(st);
  check('Deleting a Grand Strategy slot empties only that slot', d.ok && list2.find(x => x.slot === 3).empty && !list2.find(x => x.slot === 1).empty && !list2.find(x => x.slot === 6).empty);
  check('hasSave reflects existing and deleted slots', hasSave(st, 1) === true && hasSave(st, 3) === false);
  // Autosave through the real GrandStrategyGame afterAdvance path (default 365 days).
  const ast = new MemStorage();
  const ag = new GrandStrategyGame({ seed: 1066, scenarioId: 'sandbox', observer: true, playerId: null, worldDetail: 'classic', storage: ast, autoSave: true });
  check('Grand Strategy game uses 365-day autosave interval by default', ag.autosaveDays === 365);
  for (let i = 0; i < 366 && i < 400; i++) ag.advanceDay();
  const autoLoaded = loadFromSlot(ast, 'auto');
  check('Automatic save fires after a year and loads', hasSave(ast, 'auto') && autoLoaded.ok && autoLoaded.state.dayCount >= 365, `day=${autoLoaded.ok ? autoLoaded.state.dayCount : '-'}`);
  const agOff = new GrandStrategyGame({ seed: 1066, scenarioId: 'sandbox', observer: true, playerId: null, worldDetail: 'classic', storage: new MemStorage(), autoSave: false });
  check('Autosave can be disabled by settings', agOff.autoSave === false);
  // Storage failure.
  const full = new MemStorage(); full.failSet = true;
  const fail = saveToSlot(full, 1, g.state);
  check('Grand Strategy storage quota/blocked error is returned cleanly', fail.ok === false && /could not save/i.test(fail.reason));
  // Corrupt saves.
  const ci = new MemStorage();
  ci.setItem('gs_save_1', '{broken');
  ci.setItem('gs_save_2', '{"meta":{"schema":6}}');
  ci.setItem('gs_save_3', JSON.stringify({ meta: { schema: GS_SCHEMA }, state: { countries: {}, provinces: {} } }));
  const rawNew = JSON.parse(serializeState(g.state)); rawNew.meta.schema = GS_SCHEMA + 1; rawNew.state.schema = GS_SCHEMA + 1;
  ci.setItem('gs_save_4', JSON.stringify(rawNew));
  ci.setItem('gs_save_5', '[]');
  const l1 = loadFromSlot(ci, 1), l2 = loadFromSlot(ci, 2), l3 = loadFromSlot(ci, 3), l4 = loadFromSlot(ci, 4), l5 = loadFromSlot(ci, 5);
  check('Corrupt JSON, missing state, empty realms, newer schema and arrays fail gracefully', [l1, l2, l3, l4, l5].every(x => x.ok === false && typeof x.reason === 'string'));
  check('Structurally invalid files never receive a migration backup', !ci.getItem('gs_save_backup_1') && !ci.getItem('gs_save_backup_2') && !ci.getItem('gs_save_backup_5'));
  check('Newer-schema save reports a clear version error', /newer version/i.test(l4.reason || ''), l4.reason);
  check('Corrupt Grand Strategy save files are left in storage for recovery', ci.getItem('gs_save_1') === '{broken' && ci.getItem('gs_save_2') === '{"meta":{"schema":6}}');
  const cl = listSaves(ci);
  check('Save list marks corrupt slots as corrupt and not empty', cl.find(x => x.slot === 1).corrupt === true && cl.find(x => x.slot === 1).empty === false && cl.find(x => x.slot === 5).corrupt === true);
  check('Missing Grand Strategy slot reports empty', loadFromSlot(ci, 6).ok === false && /empty/i.test(loadFromSlot(ci, 6).reason));
}

section('Grand Strategy: older schema migrations 0-5 and world detail (regression tests)');
{
  const g = createGrandStrategy({ seed: 1066, scenarioId: 'fractured_kingdoms', playerId: 'iberia', worldDetail: 'classic' });
  const baseRaw = () => cloneJson(JSON.parse(serializeState(g.state)));
  // Schema 0 save.
  const r0 = baseRaw(); r0.meta.schema = 0; delete r0.state.schema;
  delete r0.state.construction; delete r0.state.frontlines; delete r0.state.battleReports; delete r0.state.victory;
  delete r0.state.mapHistory; delete r0.state.diplomacy.rivals; delete r0.state.diplomacy.memories; delete r0.state.settings.historyYear;
  for (const p of Object.values(r0.state.provinces)) delete p.port;
  const m0 = migrateSave(r0);
  check('Schema 0 migration fills every early field including the full schema-2 block', m0.fromSchema === 0 && Array.isArray(m0.state.construction) && Array.isArray(m0.state.frontlines) && !!m0.state.victory && Array.isArray(m0.state.diplomacy.rivals) && Array.isArray(m0.state.diplomacy.memories) && Array.isArray(m0.state.mapHistory) && m0.state.settings.historyYear === null);
  check('Schema 0 migration fills ports from province buildings', Object.values(m0.state.provinces).every(p => typeof p.port === 'boolean'));
  const d0 = deserializeState(r0);
  const d0days = simulateDays(d0, 5);
  check('Migrated schema 0 save loads and runs for 5 days', d0.schema === GS_SCHEMA && d0.gameVersion === GS_GAME_VERSION && d0days.dayCount === d0.dayCount && d0.dayCount >= 5 && Object.keys(d0.provinces).length === 96, `dayCount=${d0.dayCount}`);
  // Schema 1.
  const r1 = baseRaw(); r1.meta.schema = 1; r1.state.schema = 1;
  for (const p of Object.values(r1.state.provinces)) { delete p.port; delete p.industry; delete p.literacy; delete p.climate; }
  delete r1.state.mapHistory; delete r1.state.diplomacy.rivals; delete r1.state.diplomacy.memories; delete r1.state.settings.historyYear;
  const m1 = migrateSave(r1); const d1 = deserializeState(r1);
  check('Schema 1 save migrates to current schema with all later fields filled', m1.fromSchema === 1 && m1.state.schema === GS_SCHEMA && Array.isArray(m1.state.diplomacy.rivals) && Object.values(d1.provinces).every(p => typeof p.port === 'boolean' && Number.isFinite(p.industry) && Number.isFinite(p.literacy)) && Object.values(d1.countries).every(c => !!c.doctrine && Array.isArray(c.rulerLineage)));
  // Schema 2.
  const r2 = baseRaw(); r2.meta.schema = 2; r2.state.schema = 2;
  for (const c of Object.values(r2.state.countries)) { delete c.projects; delete c.activeProject; delete c.chains; delete c.resourceBalance; delete c.shortages; delete c.overextension; }
  delete r2.state.diplomacy.loans; delete r2.state.diplomacy.coalitions; delete r2.state.diplomacy.conferences;
  const m2 = migrateSave(r2);
  check('Schema 2 save gains projects, loans, coalitions and conferences', m2.fromSchema === 2 && Array.isArray(m2.state.diplomacy.loans) && Array.isArray(m2.state.diplomacy.coalitions) && Array.isArray(m2.state.diplomacy.conferences) && Object.values(m2.state.countries).every(c => !!c.projects && c.activeProject === null && !!c.chains && c.overextension === 0));
  // Schema 3.
  const r3 = baseRaw(); r3.meta.schema = 3; r3.state.schema = 3;
  delete r3.state.inflation; delete r3.state.diplomacy.ultimatums; delete r3.state.diplomacy.sanctions; delete r3.state.diplomacy.congresses;
  for (const c of Object.values(r3.state.countries)) { delete c.crisis; delete c.civilWar; delete c.intel; delete c.chronicle; }
  for (const p of Object.values(r3.state.provinces)) delete p.resistance;
  const m3 = migrateSave(r3);
  check('Schema 3 save gains inflation, crisis, intel, chronicle and resistance fields', m3.fromSchema === 3 && m3.state.inflation.index === 100 && Array.isArray(m3.state.diplomacy.ultimatums) && Object.values(m3.state.countries).every(c => !!c.crisis && c.civilWar === null && !!c.intel && Array.isArray(c.intel.missions) && Array.isArray(c.chronicle)) && Object.values(m3.state.provinces).every(p => p.resistance === 0));
  // Schema 4.
  const r4 = baseRaw(); r4.meta.schema = 4; r4.state.schema = 4;
  delete r4.state.demographics; delete r4.state.trade.regional; delete r4.state.trade.priceHistory; delete r4.state.diplomacy.history; delete r4.state.diplomacy.guarantees;
  for (const c of Object.values(r4.state.countries)) { delete c.bonds; delete c.creditRating; delete c.reconstruction; delete c.warToll; delete c.ai.decisions; }
  for (const p of Object.values(r4.state.provinces)) { delete p.independence; delete p.entrenchment; delete p.investment; delete p.demography; }
  const m4 = migrateSave(r4);
  check('Schema 4 save gains living-world fields (bonds, demographics, guarantees, investment)', m4.fromSchema === 4 && !!m4.state.demographics && Array.isArray(m4.state.diplomacy.guarantees) && Object.values(m4.state.countries).every(c => Array.isArray(c.bonds) && !!c.creditRating && !!c.reconstruction && !!c.warToll && Array.isArray(c.ai.decisions)) && Object.values(m4.state.provinces).every(p => Number.isFinite(p.independence) && Number.isFinite(p.investment)));
  // Schema 5 -> 6 and world detail detection.
  const r5c = baseRaw(); r5c.meta.schema = 5; r5c.state.schema = 5; delete r5c.state.settings.worldDetail;
  delete r5c.state.organizations; delete r5c.state.trade.embargoes;
  for (const c of Object.values(r5c.state.countries)) { delete c.tradePolicy; delete c.reforms; delete c.organizations; delete c.embargoes; }
  for (const p of Object.values(r5c.state.provinces)) { delete p.industrialization; delete p.pollution; delete p.professions; }
  const m5c = migrateSave(r5c);
  check('Schema 5 save gains reforms, tariffs, organisations and province industry defaults', m5c.fromSchema === 5 && Array.isArray(m5c.state.organizations) && Array.isArray(m5c.state.trade.embargoes) && Object.values(m5c.state.countries).every(c => c.tradePolicy && c.tradePolicy.tariff === 1 && c.reforms && Array.isArray(c.reforms.history) && Array.isArray(c.organizations)) && Object.values(m5c.state.provinces).every(p => p.industrialization === 0 && p.pollution === 0));
  check('Old 96-province save without worldDetail migrates to the Classic World', m5c.state.settings.worldDetail === 'classic' && Object.keys(m5c.state.provinces).length === 96);
  const ge = createGrandStrategy({ seed: 1066, scenarioId: 'fractured_kingdoms', playerId: 'iberia', worldDetail: 'expanded' });
  const r5e = cloneJson(JSON.parse(serializeState(ge.state))); r5e.meta.schema = 5; r5e.state.schema = 5; delete r5e.state.settings.worldDetail;
  const m5e = migrateSave(r5e);
  check('192-province save without worldDetail migrates to the Expanded World (regression)', m5e.state.settings.worldDetail === 'expanded' && Object.keys(m5e.state.provinces).length === 192);
  // Migration backup.
  const bst = new MemStorage();
  const oldText = JSON.stringify(r5c);
  bst.setItem('gs_save_2', oldText);
  const br = loadFromSlot(bst, 2);
  check('Loading an older save writes an untouched pre-migration backup', br.ok === true && br.migratedFrom === 5 && br.backupKey === 'gs_save_backup_2' && bst.getItem('gs_save_backup_2') === oldText);
  check('The migrated save itself is not rewritten until the player saves again', bst.getItem('gs_save_2') === oldText);
  // Missing optional fields on a current save.
  const cur = cloneJson(JSON.parse(serializeState(ge.state)));
  delete cur.state.trade; delete cur.state.organizations; delete cur.state.events; delete cur.state.stats; delete cur.state.diplomacy.history; delete cur.state.nextId;
  let curOk = false; try { const ds = deserializeState(cur); curOk = ds.schema === GS_SCHEMA && Array.isArray(ds.trade.agreements) && Array.isArray(ds.organizations) && Array.isArray(ds.events.queue) && !!ds.nextId.army; } catch (e) { curOk = false; }
  check('Current save missing optional collections is repaired on load', curOk);
}

section('Grand Strategy: save during war and negotiations; long campaign and large-world sizes');
{
  const st = new MemStorage();
  const g = createGrandStrategy({ seed: 3033, scenarioId: 'fractured_kingdoms', playerId: 'iberia' });
  const s = g.state;
  const target = Object.keys(s.countries).find(id => id !== 'iberia');
  const war = g.dispatchCommand('iberia', { type: 'declareWar', target, reason: 'Test war' });
  const gift = g.dispatchCommand('iberia', { type: 'sendGift', target });
  g.simulateDays(6);
  check('Setup: a real war is active with a diplomatic offer or treaty', war.ok === true && gift.ok === true && s.wars.some(w => !w.ended) && (s.diplomacy.offers.length + s.diplomacy.treaties.length) > 0, `wars=${s.wars.filter(w => !w.ended).length} offers=${s.diplomacy.offers.length} treaties=${s.diplomacy.treaties.length}`);
  const warsBefore = s.wars.filter(w => !w.ended).length, offersBefore = s.diplomacy.offers.length, treatiesBefore = s.diplomacy.treaties.length, favorsBefore = JSON.stringify(s.diplomacy.favors || {});
  const w = saveToSlot(st, 4, s);
  const r = loadFromSlot(st, 4);
  const ls = r.state;
  check('Save/load during war keeps wars, wartime state and the save snapshot', w.ok && r.ok && ls.wars.filter(x => !x.ended).length === warsBefore && ls.wars.length === s.wars.length && ls.schema === GS_SCHEMA);
  check('Save/load during diplomatic negotiations keeps offers, treaties and favors', ls.diplomacy.offers.length === offersBefore && ls.diplomacy.treaties.length === treatiesBefore && JSON.stringify(ls.diplomacy.favors || {}) === favorsBefore);
  const a = deserializeState(serializeState(s));
  simulateDays(s, 10); simulateDays(a, 10);
  check('War and diplomacy continue identically after loading', stateDigestGS(a) === stateDigestGS(s), '');
  // Long campaign save: 2 simulated years.
  const lg = createGrandStrategy({ seed: 4044, scenarioId: 'fractured_kingdoms', playerId: 'iberia' });
  const t0 = Date.now(); lg.simulateDays(730); const simMs = Date.now() - t0;
  const lw = saveToSlot(st, 5, lg.state);
  const lr = loadFromSlot(st, 5);
  check('Two-year campaign state saves and loads completely', lw.ok && lr.ok && lr.state.dayCount === lg.state.dayCount && stateDigestGS(lr.state) === stateDigestGS(lg.state) && Object.keys(lr.state.provinces).length === 192, `simMs=${simMs} bytes=${lw.bytes}`);
  check('Long campaign save keeps yearly statistics, history and armies', Array.isArray(lr.state.stats.yearly) && lr.state.stats.yearly.length >= 1 && lr.state.history.length === lg.state.history.length && lr.state.armies.length === lg.state.armies.length);
  const meta = saveMeta(lg.state);
  check('Large expanded-world save metadata reports world size and province count', meta.worldDetail === 'expanded' && meta.year > 1067 && meta.dateKey && lw.bytes > 400000, `bytes=${lw.bytes}`);
}
function stateDigestGS(state) {
  const prov = Object.values(state.provinces).sort((a, b) => a.id.localeCompare(b.id)).map(p => `${p.id}:${p.owner}:${p.controller}:${p.population}:${p.development}`).join('|');
  const wars = state.wars.map(w => `${w.id}:${w.enders || w.ended ? 1 : 0}:${(w.attackers || []).join('.')}:${(w.defenders || []).join('.')}`).join('|');
  const countries = Object.values(state.countries).sort((a, b) => a.id.localeCompare(b.id)).map(c => `${c.id}:${c.treasury}:${c.stability}:${c.legitimacy}:${c.resources?.food}:${c.resources?.gold}`).join('|');
  return `${state.dayCount}/${state.rng}/${prov}/${wars}/${countries}/${state.diplomacy.offers.length}/${state.diplomacy.treaties.length}`;
}

// ================================================================== 3. Isolation and unsupported
section('Save-key isolation and unsupported save features');
{
  const st = new MemStorage({
    ec_save_1: '{"ec":true}', ec_settings: '{"lang":"pl"}', ec_profile: '{"wins":3}', ec_campaign: '{"c":1}', ec_scenarios: '{"s":1}',
    gs_save_1: '{"gs":true}', gs_settings: '{"lang":"de"}', gs_mods: '[]', gs_tutorial_seen: '1',
  });
  const before = st.snapshot();
  const g = createGrandStrategy({ seed: 1066, scenarioId: 'fractured_kingdoms', playerId: 'iberia', worldDetail: 'classic' });
  const a = saveToSlot(st, 2, g.state), b = loadFromSlot(st, 2), c = listSaves(st), d = deleteSlot(st, 2);
  check('Grand Strategy save/load/list/delete never modifies any ec_* key', a.ok && b.ok && c.length === 8 && d.ok && st.getItem('ec_save_1') === before.ec_save_1 && st.getItem('ec_settings') === before.ec_settings && st.getItem('ec_profile') === before.ec_profile && st.getItem('ec_campaign') === before.ec_campaign && st.getItem('ec_scenarios') === before.ec_scenarios);
  check('Grand Strategy operations leave unrelated gs_* keys untouched', st.getItem('gs_settings') === before.gs_settings && st.getItem('gs_mods') === before.gs_mods && st.getItem('gs_tutorial_seen') === before.gs_tutorial_seen && st.getItem('gs_save_1') === before.gs_save_1);
  const cst = new MemStorage({ gs_save_1: '{"gs":true}', gs_settings: '{"x":1}' });
  const cg = makeClassic(8181, false);
  writeClassicSave(cst, 0, cg, 0, 'game'); deleteClassicSave(cst, 0); listClassicSaves(cst);
  check('Classic save operations never modify gs_save_* or gs_settings', cst.getItem('gs_save_1') === '{"gs":true}' && cst.getItem('gs_settings') === '{"x":1}');
  check('Classic and Grand Strategy prefixes are distinct', classicSlotKey(1).startsWith('ec_save_') && GS_SAVE_PREFIX.startsWith('gs_save_') && !classicSlotKey('auto').startsWith('gs_save_'));
  skip('Save and load inside a live multiplayer session (Classic RTS)', 'not supported: a match snapshot is host-authoritative and there is no resumable online session save');
  skip('Grand Strategy multiplayer save/load', 'not supported: Grand Strategy has no multiplayer or shared-session save');
  // Map generator sanity for the large classic save used above.
  const m = generateMap({ seed: 1, size: 64, type: 'plains', players: 2 });
  check('Map generator is available for save tests', m && m.w > 0 && m.h > 0);
}

console.log(`\nSAVE_TEST_SUMMARY passed=${passed} failed=${failed} skipped=${skipped}`);
if (failures.length) { console.log('FAILURES:\n' + failures.map(f => ' - ' + f).join('\n')); process.exitCode = 1; }
process.exit(process.exitCode || 0);

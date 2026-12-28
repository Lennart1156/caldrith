// Caldrith — application entry: state, fixed-step loop, screens, save/load, multiplayer glue, editor.
import {
  TS, T, CIVS, CIV_BY_ID, UNITS, BUILDINGS, AGES, DIFFICULTY, RESOURCES, RES_IDS, RESOURCE_INFO, ANIMALS, BUILDINGS as BD, DEFAULT_MATCH, START_RESOURCES, MAP_SIZES,
} from './config.js';
import { t, setLang, detectLang, registerDict } from './i18n.js';
import { ic } from './icons.js';
import de from './lang/de.js';
import pl from './lang/pl.js';
registerDict('de', de); registerDict('pl', pl);
import { fmtTime } from './util.js';
import { Game, isMilitaryUnitType, isGarrisonUnitType, TOWER_GARRISON_TYPES } from './game.js';
import { updateGame } from './sim.js';
import { initAllAI, createAIState, updateAI } from './ai.js';
import { Renderer } from './renderer.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { Net } from './net.js';
import { UI, DEFAULT_SETTINGS, DEFAULT_KEYS, orderFeedbackText, selectionSummary, stanceLabel, shipLoadCandidates, garrisonCandidates } from './ui.js';
import { CAMPAIGN_BY_ID, buildCampaignMatch, initCampaignState, updateCampaign, saveCampaignProgress } from './campaign.js';
import { buildMultiplayerCfg, HostSession, ClientSession } from './mp_protocol.js';
import { readClassicSave, writeClassicSave, listClassicSaves, deleteClassicSave } from './save_slots.js';

const DT = 1 / 30;
const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const WALLS = new Set(['palisade', 'stone_wall', 'gate']);
const STANCE_ORDER = ['aggressive', 'defensive', 'guard', 'hold'];
const FORMS = ['box', 'line', 'column', 'defensive', 'loose'];
const $ = (id) => document.getElementById(id);

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem('ec_settings') || '{}') || {};
    return { ...DEFAULT_SETTINGS, lang: detectLang(), ...s, keys: { ...DEFAULT_KEYS, ...(s.keys || {}) } };
  } catch (e) { return { ...DEFAULT_SETTINGS, lang: detectLang(), keys: { ...DEFAULT_KEYS } }; }
}

const app = {
  screen: 'menu', mode: 'menu', g: null, pid: 0, mapName: '',
  cam: { x: 0, y: 0, zoom: 1 }, sel: { units: [], bId: null }, place: null, wallDrag: null, attackCursor: false,
  hover: null, hoverWorld: null, drag: null, groups: {}, settings: loadSettings(),
  editor: null, editorSnapshot: null, campaign: null, scenario: null, lastStats: null,
  paused: false, uiOpen: false, net: null, audio: null, ui: null, main: null, renderer: null, input: null,
  income: { food: 0, wood: 0, gold: 0, stone: 0 }, prevGathered: { food: 0, wood: 0, gold: 0, stone: 0 },
  idleVillagers: 0, acc: 0, incT: 0, hudT: 0, snapT: 0, autosaveT: 0, lastEvent: 0, endShown: false, mp: null,
  buildMenu: null, formation: 'box', lastCfg: null, lastAlertSound: 0, lastProposals: 0, agePrev: 0, zmode: 0, touch: { mode: 'select' },
  mpHost: null, mpClient: null, mpRoster: null, spectating: false, reconnectTimer: 0, reconnectTries: 0,
};

const STAGE = () => { /* debug hook (no-op) */ };
// ============================================================ config helpers
function teamFrom(v, i) { return (v == null || v === 'none' || v === '') ? 100 + i : Number(v) - 1; }
function finalizeCfg(cfg) {
  const out = { ...DEFAULT_MATCH, ...cfg };
  let list;
  if (Array.isArray(out.players)) list = out.players.map(p => ({ ...p }));
  else {
    const n = Math.max(2, Math.min(8, Number(out.players) || 2));
    list = [];
    const pl = cfg.playerList || [];
    for (let i = 0; i < n; i++) {
      if (pl[i]) list.push({ ...pl[i] });
      else if (i === 0) list.push({ name: 'Sovereign', civ: cfg.civ || 'edenmoor', team: teamFrom(cfg.team0, 0), isAI: false });
      else list.push({
        name: (cfg.names && cfg.names[i]) || ('AI ' + i), civ: (cfg.aiCivs && cfg.aiCivs[i]) || CIVS[(i * 3) % CIVS.length].id,
        team: teamFrom(cfg.aiTeams && cfg.aiTeams[i], i), isAI: true,
        difficulty: (cfg.aiDiffs && cfg.aiDiffs[i]) || cfg.difficulty || 'normal', personality: (cfg.aiPers && cfg.aiPers[i]) || 'balanced',
      });
    }
  }
  out.players = list.map((p, i) => ({
    name: String(p.name || ('Player ' + (i + 1))).slice(0, 20), civ: CIV_BY_ID[p.civ] ? p.civ : 'edenmoor',
    team: p.team != null ? p.team : 100 + i, isAI: !!p.isAI, difficulty: p.difficulty || 'normal',
    personality: p.personality || 'balanced', colorIdx: i,
  }));
  if (typeof out.mapSize === 'string') { const ms = MAP_SIZES.find(x => x.id === out.mapSize); out.mapSize = ms ? ms.tiles : 88; }
  out.mapSize = Number(out.mapSize) || 88;
  if (typeof out.startResources === 'string') { const sr = START_RESOURCES.find(x => x.id === out.startResources); out.startResources = sr ? sr.amount : 200; }
  out.victory = (out.victory && out.victory.length) ? out.victory.slice() : ['conquest', 'wonder', 'relic'];
  out.mode = out.mode === 'regicide' ? 'regicide' : 'standard';
  if (!out.seed) out.seed = (Math.floor(Math.random() * 1e9) + 1) >>> 0;
  delete out.playerList;
  return out;
}
function ensureAI(g) { for (const p of g.players) if (p.isAI && !g.aiStates[p.id]) createAIState(g, p.id); }

// ============================================================ saves
function listSaves() { return listClassicSaves(localStorage); }
function saveGame(slot, silent = false) {
  const g = app.g; if (!g || app.screen !== 'game') return false;
  const res = writeClassicSave(localStorage, slot, g, app.pid, app.mode);
  if (res.ok) {
    if (!silent) app.ui.toast(t('Game saved to {slot}.', { slot: slot === 'auto' ? t('Autosave') : t('Slot {n}', { n: slot + 1 }) }), 'good');
    return true;
  }
  if (!silent) app.ui.toast(t('Could not save: browser storage is full or blocked.'), 'bad');
  return false;
}
function deleteSave(slot) { if (!deleteClassicSave(localStorage, slot)) app.ui.toast(t('Could not save: browser storage is full or blocked.'), 'bad'); else app.ui.toast(t('Save deleted.')); }

// ============================================================ camera & selection helpers
function clampCamera() {
  const g = app.g; if (!g || !app.renderer) return;
  const cw = window.innerWidth, ch = window.innerHeight, z = app.cam.zoom;
  const hw = cw / 2 / z, hh = ch / 2 / z;
  const W = g.w * TS, H = g.h * TS;
  app.cam.x = W <= hw * 2 ? W / 2 : Math.max(hw, Math.min(W - hw, app.cam.x));
  app.cam.y = H <= hh * 2 ? H / 2 : Math.max(hh, Math.min(H - hh, app.cam.y));
}
function centerOn(x, y) { app.cam.x = x; app.cam.y = y; clampCamera(); }
function ownSelectedUnits() {
  const g = app.g; if (!g) return [];
  const out = [];
  for (const id of app.sel.units) { const u = g.byId.get(id); if (u && !u.dead && u.kind === 'unit' && u.owner === app.pid && !u.garrison) out.push(u); }
  return out;
}
function countIdle() {
  const g = app.g; if (!g) return 0;
  let n = 0; for (const u of g.units) if (u.owner === app.pid && u.type === 'villager' && !u.garrison && u.order && u.order.type === 'idle') n++;
  return n;
}
function ownTC() {
  const g = app.g; if (!g) return null;
  return g.buildings.find(b => b.owner === app.pid && b.type === 'town_center' && !b.dead) || null;
}
function themeFor(g) {
  return ['islands', 'archipelago', 'lakes'].includes(g.mapType) ? 'water' : 'grass';
}

// ============================================================ commands
function sendCommand(action) {
  const g = app.g; if (!g || app.screen !== 'game') return false;
  if (app.spectating) { app.audio.play('error'); return false; }
  if (app.mode === 'mpClient') {
    if (!app.net || !app.net.connected) return false;
    const sent = app.net.sendCommand(app.pid, action);
    if (!sent) app.audio.play('error');
    return sent;
  }
  const ok = g.act(app.pid, action);
  if (!ok) { app.audio.play('error'); }
  return ok;
}

// ============================================================ match lifecycle
function resetMatchState() {
  app.place = null; app.wallDrag = null; app.attackCursor = false; app.rallyPick = null; app.buildMenu = null; app.sel = { units: [], bId: null };
  app.groups = {}; app.drag = null; app.hover = null; app.orderFx = []; app.paused = false; app.endShown = false; app.acc = 0; app.incT = 0; app.hudT = 0; app.snapT = 0; app.autosaveT = 0;
  app.income = { food: 0, wood: 0, gold: 0, stone: 0 };
  app.lastAlertSound = 0; app.lastProposals = 0;
  app.mpHost = null; app.mpClient = null; app.mpRoster = null; app.spectating = false;
}
function enterGame(g, opts) {
  STAGE('enterGame');
  app.orderFx = []; app.lastHover = null;
  app.g = g; app.pid = opts.pid || 0; app.screen = 'game'; app.mode = opts.mode || 'game'; app.mp = (opts.mode === 'mpHost' || opts.mode === 'mpClient') ? opts.mode : null;
  app.mapName = g.mapName || g.cfg.mapType; app.lastEvent = g.eventSeq || 0;
  app.prevGathered = { ...g.players[app.pid].stats.gathered }; app.agePrev = g.players[app.pid].age; app.idleVillagers = countIdle();
  STAGE('setGame');
  app.renderer.setGame(g);
  STAGE('centerOn');
  const tc = ownTC(); const p = g.players[app.pid];
  centerOn(tc ? tc.x : (p.startX || (g.w * TS) / 2), tc ? tc.y : (p.startY || (g.h * TS) / 2));
  app.renderer.mmBaseG = null;
  $('hud').classList.remove('hidden'); $('editorBar').classList.add('hidden'); document.body.classList.remove('editor-mode'); document.body.classList.remove('show-info');
  const th = $('touchHint');
  if (th) { if (main.touchOn()) { th.classList.remove('hidden'); clearTimeout(app._thT); app._thT = setTimeout(() => th.classList.add('hidden'), 9000); } else th.classList.add('hidden'); }
  STAGE('hideUI');
  app.ui.closeModal(); app.ui.hide(); app.ui.lastSig = '';
  STAGE('audio');
  app.audio.init(); app.audio.startMusic(); app.audio.startAmbient(themeFor(g));
  STAGE('updateHud');
  app.ui.updateHud();
  STAGE('minimap');
  app.renderer.drawMinimap(app);
  STAGE('entered');
}
function startMatch(cfg, opts = {}) {
  STAGE('startMatch');
  const full = finalizeCfg(cfg);
  STAGE('finalized');
  app.lastCfg = { ...app.lastCfg, ...cfg, players: full.players.length, playerList: null, mapSize: typeof cfg.mapSize === 'string' ? cfg.mapSize : app.lastCfg.mapSize, startResources: typeof cfg.startResources === 'string' ? cfg.startResources : app.lastCfg.startResources, names: Object.fromEntries(full.players.map((p, i) => [i, p.name])), aiCivs: Object.fromEntries(full.players.map((p, i) => [i, p.civ])), aiDiffs: Object.fromEntries(full.players.map((p, i) => [i, p.difficulty])), aiPers: Object.fromEntries(full.players.map((p, i) => [i, p.personality])), aiTeams: Object.fromEntries(full.players.map((p, i) => [i, p.team >= 100 ? 'none' : p.team + 1])), civ: full.players[0].civ, team0: full.players[0].team >= 100 ? 'none' : full.players[0].team + 1 };
  const g = opts.save ? new Game({ ...full }, opts.save) : new Game(full);
  STAGE('newGameDone');
  resetMatchState();
  app.editor = null; app.scenario = null; app.campaign = null;
  if (full.campaignId && !opts.save) { STAGE('initCampaign'); initCampaignState(g); app.campaign = { id: full.campaignId }; }
  if (full.campaignId && opts.save) app.campaign = { id: full.campaignId };
  if (opts.objectives && opts.objectives.length) { app.scenario = { objectives: opts.objectives }; g.campaignState = g.campaignState || { id: null, done: {}, won: false, lost: false, t: 0 }; }
  STAGE('ensureAI');
  ensureAI(g);
  enterGame(g, opts);
  STAGE('horn');
  app.audio.play('horn');
  app.ui.toast(t('The battle for {map} begins. Lead {name} to glory.', { map: g.mapName, name: g.players[app.pid].name }), 'good');
}
function loadSave(slot) {
  const r = readClassicSave(localStorage, slot);
  if (r.status === 'empty') { app.ui.toast(t('This save is empty.'), 'bad'); return false; }
  if (r.status !== 'ok') {
    app.ui.toast(t('The save could not be loaded (it may come from an older version).'), 'bad');
    return false;
  }
  const d = r.data;
  try {
    if (app.net) app.net.close();
    const s = d.save; const cfg = { ...s.cfg };
    startMatch(cfg, { save: s, pid: d.meta.pid || 0, mode: 'game' });
    // campaign saves restore their own campaign state and objectives
    if (s.campaignState && s.cfg.campaignId) app.campaign = { id: s.cfg.campaignId };
    app.ui.toast(t('Game loaded.'), 'good');
    return true;
  } catch (e) {
    console.error('load save failed', e);
    app.ui.toast(t('The save could not be loaded (it may come from an older version).'), 'bad');
    return false;
  }
}
function startCampaign(id) {
  const c = CAMPAIGN_BY_ID[id]; if (!c) return;
  startMatch(buildCampaignMatch(c));
  app.ui.toast(`${c.chapter} — ${c.title}`, 'good');
}
function startMultiplayer() {
  const net = app.net;
  if (!net.isHost || !net.lobby) { app.ui.toast(t('Only the host can start the match.'), 'bad'); return; }
  if (!net.connected) { app.ui.toast(t('Connection closed.'), 'bad'); return; }
  const { cfg, roster } = buildMultiplayerCfg(net.lobby.cfg, net.lobby);
  net.lobby.cfg = cfg;
  net.startMatch(cfg, roster);
}
function onNetStart(cfg, isHost, roster) {
  const list = Array.isArray(roster) ? roster : [];
  const me = list.find(r => r.id === app.net.id);
  const spectating = !me || me.spectator || me.pid < 0;
  if (isHost) {
    startMatch(cfg, { mode: 'mpHost', pid: 0 });
    app.mpHost = new HostSession(list);
    app.mpClient = null;
    app.mpRoster = list;
    app.spectating = spectating;
    if (spectating) app.ui.toast(t('You are watching this match as a spectator.'), 'good');
  } else {
    startMatch(cfg, { mode: 'mpClient', pid: spectating ? 0 : me.pid });
    app.mpHost = null; app.mpClient = new ClientSession(); app.mpRoster = list; app.spectating = spectating;
    app.ui.hide();
    if (spectating) app.ui.toast(t('You are watching this match as a spectator.'), 'good');
  }
}
function onNetSnapshot(save, meta) {
  if (app.screen !== 'game' || app.mode !== 'mpClient' || !save || !meta || !app.mpClient) return;
  const res = app.mpClient.verifySnapshot({ save, seq: meta.seq, tick: meta.tick, hash: meta.hash }, (s) => new Game({ ...s.cfg }, s));
  if (!res.ok) {
    if (res.desync) {
      console.error('multiplayer snapshot desync', res.reason, res.seq, res.expected, res.got);
      app.net.sendDesync(res);
      app.ui.toast(t('The host state could not be verified. Waiting for a fresh update.'), 'bad');
    }
    return;
  }
  const g = res.game;
  app.g = g; app.mapName = g.mapName || app.mapName;
  app.renderer.setGame(g);
  const alive = app.sel.units.filter(id => { const u = g.byId.get(id); return u && !u.dead; });
  app.sel = { units: alive, bId: app.sel.bId && g.byId.get(app.sel.bId) ? app.sel.bId : null };
  app.net.sendAck(res.seq, res.hash, true);
  if (g.finished && !app.endShown) finishMatch();
}
function sendHostSnapshot() {
  if (!app.g || !app.mpHost || !app.net || !app.net.isHost) return;
  try {
    const pkt = app.mpHost.makeSnapshot(app.g);
    app.net.sendSnapshot(pkt.save, { seq: pkt.seq, tick: pkt.tick, hash: pkt.hash });
  } catch (e) { console.error('multiplayer snapshot error', e); }
}
function leaveMultiplayer(message, kind = 'bad') {
  clearTimeout(app.reconnectTimer); app.reconnectTimer = 0; app.reconnectTries = 0;
  quitToMenu();
  if (app.ui && message) app.ui.toast(message, kind);
}
// A client whose connection dropped tries to rejoin the running match a few times before giving up.
function tryReconnectClient() {
  if (!app.net || app.screen !== 'game' || app.mp !== 'mpClient' || app.net.mode !== 'ws') return;
  if ((app.reconnectTries || 0) >= 5) { leaveMultiplayer(t('The connection to the host was lost.'), 'bad'); return; }
  app.reconnectTries = (app.reconnectTries || 0) + 1;
  clearTimeout(app.reconnectTimer);
  app.reconnectTimer = setTimeout(() => {
    if (!app.net || app.screen !== 'game' || app.mp !== 'mpClient' || app.net.connected) return;
    if (!app.net.reconnectOnline()) tryReconnectClient();
  }, 400 + app.reconnectTries * 300);
}
function quitToMenu() {
  clearTimeout(app.reconnectTimer); app.reconnectTimer = 0; app.reconnectTries = 0;
  if (app.net && (app.net.connected || app.net.lobby)) app.net.close();
  app.audio.stopAmbient();
  app.screen = 'menu'; app.mode = 'menu'; app.mp = null; app.g = null; app.paused = false; app.uiOpen = false;
  app.editor = null; app.scenario = null; app.campaign = null; app.place = null; app.wallDrag = null; app.attackCursor = false; app.drag = null;
  app.mpHost = null; app.mpClient = null; app.mpRoster = null; app.spectating = false;
  $('hud').classList.add('hidden'); $('editorBar').classList.add('hidden'); document.body.classList.remove('editor-mode'); document.body.classList.remove('show-info');
  const th = $('touchHint'); if (th) th.classList.add('hidden');
  app.ui.closeModal(); app.ui.showMain();
}

// ============================================================ simulation step
function updateProfile(won) {
  try {
    const prof = JSON.parse(localStorage.getItem('ec_profile') || '{}') || {};
    prof.games = (prof.games || 0) + 1; prof.wins = (prof.wins || 0) + (won ? 1 : 0); prof.losses = (prof.losses || 0) + (won ? 0 : 1);
    localStorage.setItem('ec_profile', JSON.stringify(prof));
  } catch (e) { /* ignore */ }
}
function checkScenario(g) {
  const sc = app.scenario, st = g.campaignState; if (!sc || !st || g.finished) return;
  const pid = app.pid, p = g.players[pid];
  let all = sc.objectives.length > 0;
  for (const o of sc.objectives) {
    if (!st.done[o.id]) {
      let ok = false;
      if (o.type === 'conquest') ok = !g.buildings.some(b => b.owner !== pid && !g.isAlly(pid, b.owner) && b.type === 'town_center');
      else if (o.type === 'build') ok = g.buildings.filter(b => b.owner === pid && b.done && (!o.b || b.type === o.b)).length >= o.n;
      else if (o.type === 'gather') ok = p.stats.gatheredTotal >= o.n;
      else if (o.type === 'age') ok = p.age >= o.n;
      else if (o.type === 'time') ok = g.time >= o.n;
      if (ok) { st.done[o.id] = true; g.msg(pid, t('Objective complete: {text}', { text: o.text }), 'good'); }
    }
    if (!st.done[o.id]) all = false;
  }
  if (all) { g.finished = true; g.winner = { pid, allies: [pid], reason: 'conquest' }; }
  else if (p.defeated || (g.time > 5 && !g.buildings.some(b => b.owner === pid && b.type === 'town_center') && sc.objectives.some(o => o.type !== 'gather'))) {
    g.finished = true; g.winner = g.winner || { pid: -1, allies: [], reason: 'defeat' };
  }
}
function stepSim(g, dt) {
  STAGE('ai');
  for (const p of g.players) if (p.isAI) { try { updateAI(g, p.id, dt); } catch (e) { console.error('AI error', e); } }
  STAGE('updateGame');
  updateGame(g, dt);
  STAGE('updated');
  if (app.mode === 'mpClient') return;
  if (g.cfg.campaignId && g.campaignState && !g.campaignState.won && !g.campaignState.lost) {
    try { updateCampaign(g, app.pid); } catch (e) { console.error('campaign error', e); }
  }
  if (app.scenario) checkScenario(g);
}
function finishMatch() {
  const g = app.g; if (!g) return;
  app.endShown = true; app.paused = true;
  const won = !!(g.winner && g.winner.allies && g.winner.allies.includes(app.pid));
  const draw = g.winner && g.winner.reason === 'draw';
  // record statistics
  app.lastStats = {
    pid: app.pid, won, draw, time: g.time, mapName: g.mapName, mapType: g.mapType, reason: g.winner ? g.winner.reason : '',
    winnerName: g.winner && g.winner.pid >= 0 && g.players[g.winner.pid] ? g.players[g.winner.pid].name : '—',
    players: g.players.map(p => ({ id: p.id, name: p.name, civ: CIV_BY_ID[p.civ].name, age: p.age, stats: { ...p.stats } })),
    timeline: Array.isArray(g.timeline) ? g.timeline.map(s => ({ t: s.t, p: s.p.map(x => x.slice()) })) : [],
  };
  if (g.cfg.campaignId && g.campaignState && CAMPAIGN_BY_ID[g.cfg.campaignId]) {
    const c = CAMPAIGN_BY_ID[g.cfg.campaignId];
    if (g.campaignState.won) saveCampaignProgress(c.id);
    updateProfile(!!g.campaignState.won);
    app.audio.stopAmbient(); app.audio.play(g.campaignState.won ? 'victory' : 'defeat');
    app.ui.showCampaignResult(!!g.campaignState.won, c);
    return;
  }
  if (!app.mp) updateProfile(draw ? false : won);
  app.audio.stopAmbient(); app.audio.play(draw ? 'horn' : won ? 'victory' : 'defeat');
  app.ui.showVictory();
}

// ============================================================ events -> alerts / sounds / announcements
let lastAnnounce = 0;
function announce(text, ms = 2600) {
  const el = $('announce'); if (!el) return;
  el.innerHTML = text; el.classList.remove('hidden');
  clearTimeout(lastAnnounce); lastAnnounce = setTimeout(() => el.classList.add('hidden'), ms);
}
// ---------- 3.0.0 order feedback (visual only, never part of the simulation state) ----------
function announceOrder(kind, info = {}) {
  const text = orderFeedbackText(kind, info);
  if (!text) return;
  const iconFor = { move: 't_crosshair_arrow', attackMove: 'war', attack: 'war', patrol: 't_crosshair_arrow', stop: 'stop', guard: 'guard', stance: 'stance', formation: 'formation', group: 't_tattered_banner', attackCursor: 't_crosshair_arrow' };
  announce(`${ic(iconFor[kind] || 'war')} ${String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}`, 2100);
}
function unitCentroid(units, fallback = { x: 0, y: 0 }) {
  if (!units || !units.length) return fallback;
  let x = 0, y = 0; for (const u of units) { x += u.x; y += u.y; }
  return { x: x / units.length, y: y / units.length };
}
function pushOrderFx(entry) {
  if (!Array.isArray(app.orderFx)) app.orderFx = [];
  app.orderFx.push({ ...entry, t: performance.now() });
  if (app.orderFx.length > 20) app.orderFx.splice(0, app.orderFx.length - 20);
}
function orderFeedback(kind, units, ok, extra = {}) {
  if (!ok) return;
  const list = (units || []).filter(u => u && !u.dead);
  const c = unitCentroid(list, extra);
  const n = extra.count != null ? extra.count : list.length;
  if (kind === 'move' || kind === 'attackMove') {
    announceOrder(kind, { count: n, formation: extra.form || app.formation });
    pushOrderFx({ type: kind, x: extra.x ?? c.x, y: extra.y ?? c.y, ax: c.x, ay: c.y, form: extra.form || app.formation, count: n });
  } else if (kind === 'attack') {
    announceOrder('attack', { target: extra.targetName || '' });
    pushOrderFx({ type: 'attack', x: extra.x ?? c.x, y: extra.y ?? c.y, ax: c.x, ay: c.y, count: n });
  } else if (kind === 'patrol') {
    announceOrder('patrol', { count: n });
    pushOrderFx({ type: 'patrol', ax: c.x, ay: c.y, bx: extra.x ?? c.x, by: extra.y ?? c.y, count: n });
  } else if (kind === 'stop') {
    announceOrder('stop', { count: n });
    pushOrderFx({ type: 'stop', points: list.slice(0, 40).map(u => ({ x: u.x, y: u.y })) });
  } else if (kind === 'guard') {
    announceOrder('guard', { count: n });
    pushOrderFx({ type: 'guard', points: list.slice(0, 40).map(u => ({ x: u.x, y: u.y })) });
  } else if (kind === 'formation') {
    announceOrder('formation', { formation: app.formation });
    pushOrderFx({ type: 'formation', x: c.x, y: c.y, form: app.formation, count: n });
  } else if (kind === 'group') {
    announceOrder('group', { group: extra.group, count: n, comp: extra.comp || '' });
  } else if (kind === 'attackCursor') {
    announceOrder('attackCursor', {});
  }
}
function selectedCompositionText(units) {
  const sum = selectionSummary(units);
  return sum.byType.slice(0, 3).map(r => `${t(r.def.name || r.type)} ×${r.count}`).join(', ');
}
function consumeEvents() {
  const g = app.g; if (!g) return;
  const now = performance.now();
  const box = $('alerts');
  for (const ev of g.events) {
    if (ev.id <= app.lastEvent) continue;
    app.lastEvent = ev.id;
    if (ev.pid !== 255 && ev.pid !== app.pid) continue;
    // alert line
    if (box) {
      const d = document.createElement('div'); d.className = 'alert ' + ev.kind; d.textContent = ev.text; box.appendChild(d);
      while (box.children.length > 5) box.removeChild(box.firstChild);
      setTimeout(() => d.remove(), 9000);
    }
    // sounds
    if (ev.kind === 'bad' || ev.kind === 'warn') { if (now - app.lastAlertSound > 1400) { app.lastAlertSound = now; app.audio.play('alert'); } }
    else if (ev.kind === 'diplo') app.audio.play('diplo');
    else if (ev.kind === 'good') app.audio.play('research_done');
  }
  // age up announcement
  const p = g.players[app.pid];
  if (p && p.age > app.agePrev) {
    app.agePrev = p.age; announce(`${ic('ageup')} ${AGES[p.age].name}`, 3000); app.audio.play('age_up');
    const nb = Object.keys(BD).filter(k => BD[k].age === p.age).map(k => BD[k].name);
    const nu = Object.keys(UNITS).filter(k => UNITS[k].age === p.age && !UNITS[k].civ).map(k => UNITS[k].name);
    app.ui.toast(t('New buildings: {b}. New units: {u}.', { b: nb.map(x => x).join(', '), u: nu.join(', ') }), 'good');
  }
  // diplomatic offers
  if (p) {
    const n = (p.proposals || []).length;
    if (n > app.lastProposals) { app.audio.play('diplo'); app.ui.toast(t('New diplomatic offer. Click "Diplomacy" beside the minimap.'), 'good'); }
    app.lastProposals = n;
  }
}

// ============================================================ placement & editor
function placeAt(bx, by, btype) {
  const g = app.g, pid = app.pid, def = BUILDINGS[btype];
  if (!g || !def) return false;
  const ok = g.canPlace(pid, btype, bx, by);
  if (!ok) { app.audio.play('error'); const n = performance.now(); if (!app._placeMsgT || n - app._placeMsgT > 900) { app._placeMsgT = n; app.ui.toast(t('You cannot build there.'), 'bad'); } return false; }
  const r = sendCommand({ type: 'place', btype, tx: bx, ty: by });
  if (r !== false) app.audio.play('place');
  return r !== false;
}
function editorRefreshUI() {
  const ed = app.editor; if (!ed) return;
  const pidEl = $('edPid'); if (pidEl) pidEl.value = ed.pid;
}

// ============================================================ MAIN API
const main = {
  audio: null, renderer: null,
  // ---------- input callbacks
  onResize() { if (app.renderer) app.renderer.resize(); clampCamera(); },
  releaseKeys() { /* nothing extra */ },
  clampCamera,
  onCancel() {
    if (app.screen === 'menu') { app.ui.closeModal(); return; }
    if (app.uiOpen) { if (app.screen === 'game' || app.screen === 'editor') { this.resume(); } return; }
    if (!app.ui.closeModal) return;
    const modalOpen = !$('modal').classList.contains('hidden');
    if (modalOpen) { app.ui.closeModal(); return; }
    if (app.place) { app.place = null; app.wallDrag = null; return; }
    if (app.attackCursor) { app.attackCursor = false; return; }
    if (app.rallyPick) { app.rallyPick = null; app.ui.lastSig = ''; if (app.input) app.input._updCursor(); return; }
    if (app.buildMenu) { app.buildMenu = null; app.ui.lastSig = ''; return; }
    if (app.sel.units.length || app.sel.bId) { app.sel = { units: [], bId: null }; app.ui.lastSig = ''; return; }
    if (app.screen === 'game') this.openPause();
    else if (app.screen === 'editor') this.openPause();
  },
  onSelect(ids, add) {
    if (!app.g) return;
    app.rallyPick = null;
    const cur = add ? app.sel.units.slice() : [];
    for (const id of ids) { const u = app.g.byId.get(id); if (!u || u.dead || u.kind !== 'unit') continue; const i = cur.indexOf(id); if (i >= 0) { if (add) cur.splice(i, 1); } else cur.push(id); }
    app.sel = { units: cur.slice(0, 80), bId: null };
    if (cur.length) app.audio.play('select');
    app.ui.lastSig = '';
  },
  onSelectEntity(ent, shift) {
    if (!app.g) return;
    app.rallyPick = null;
    if (!ent) { if (!shift) { app.sel = { units: [], bId: null }; app.ui.lastSig = ''; } return; }
    if (ent.kind === 'unit') {
      if (shift) this.onSelect([ent.id], true); else { app.sel = { units: [ent.id], bId: null }; app.audio.play('select'); app.ui.lastSig = ''; }
    } else if (ent.kind === 'building') {
      app.sel = { units: [], bId: ent.id }; app.audio.play('select'); app.ui.lastSig = '';
    } else {
      app.sel = { units: [], bId: null }; app.ui.lastSig = '';
      if (ent.kind === 'resource') { const info = RESOURCE_INFO[ent.rtype]; app.ui.toast(t('{name} — {n} left', { name: info ? info.name : ent.rtype, n: Math.ceil(ent.amount) })); }
      else if (ent.kind === 'animal') { const a = ANIMALS[ent.atype]; app.ui.toast(t('{name} — {n} health', { name: a ? a.name : ent.atype, n: Math.ceil(ent.hp) })); }
      else if (ent.kind === 'relic') app.ui.toast(t('Ancient relic — send a villager to claim it. Hold relics to win a relic victory.'));
    }
  },
  selectIdle() {
    const g = app.g; if (!g) return;
    const list = g.units.filter(u => u.owner === app.pid && u.type === 'villager' && !u.garrison && u.order && u.order.type === 'idle');
    if (!list.length) { app.ui.toast(t('No idle villagers.')); return; }
    app.zmode = (app.zmode + 1) % list.length; const u = list[app.zmode % list.length];
    app.sel = { units: [u.id], bId: null }; app.ui.lastSig = ''; centerOn(u.x, u.y); app.audio.play('select');
  },
  selectIdleMilitary() {
    const g = app.g; if (!g || app.screen !== 'game') return;
    const list = g.units.filter(u => u.owner === app.pid && !u.garrison && isMilitaryUnitType(u.type) && u.order && u.order.type === 'idle' && !u.combatTarget);
    if (!list.length) { app.ui.toast(t('No idle soldiers.')); return; }
    app.zmil = ((app.zmil || 0) + 1) % list.length; const u = list[app.zmil % list.length];
    app.sel = { units: [u.id], bId: null }; app.ui.lastSig = ''; centerOn(u.x, u.y); app.audio.play('select');
  },
  toggleBell() {
    const g = app.g; if (!g || app.screen !== 'game' || app.spectating) return;
    const ok = sendCommand({ type: 'bell' });
    if (ok) app.audio.play('bell');
  },
  sendPing(wx, wy) {
    const g = app.g; if (!g || app.screen !== 'game') return;
    if (Number.isFinite(wx) && Number.isFinite(wy) && sendCommand({ type: 'ping', x: wx, y: wy })) app.audio.play('click');
  },
  centerHome() {
    const g = app.g; if (!g) return;
    const tc = ownTC(); const p = g.players[app.pid];
    if (tc) centerOn(tc.x, tc.y); else if (p) centerOn(p.startX, p.startY);
  },
  togglePause() {
    if (app.screen !== 'game') return;
    if (app.mp === 'mpClient') { app.ui.toast(t('Only the host can pause a multiplayer match.')); return; }
    if (app.uiOpen) { this.resume(); return; }
    app.paused = !app.paused;
    if (app.paused) app.ui.showPause();
  },
  openPause() { if (app.screen !== 'game' && app.screen !== 'editor') return; app.paused = true; app.ui.showPause(); },
  resume() { app.paused = false; app.ui.hide(); app.ui.closeModal(); app.audio.init(); },
  changeSpeed(dir) {
    const g = app.g; if (!g || app.screen !== 'game' || app.mp === 'mpClient') return;
    let i = SPEEDS.indexOf(g.speed); if (i < 0) i = 1;
    i = Math.max(0, Math.min(SPEEDS.length - 1, i + dir));
    g.speed = SPEEDS[i]; g.cfg.gameSpeed = g.speed; app.ui.toast(t('Game speed: {speed}×', { speed: g.speed }));
  },
  cycleSpeed() {
    const g = app.g; if (!g || app.screen !== 'game' || app.mp === 'mpClient') return;
    let i = SPEEDS.indexOf(g.speed); if (i < 0) i = 1;
    g.speed = SPEEDS[(i + 1) % SPEEDS.length]; g.cfg.gameSpeed = g.speed; app.ui.lastSig = '';
  },
  toggleAutoAssign() {
    const g = app.g, p = g && g.players[app.pid]; if (!p) return;
    const want = !p.autoAssign;
    if (sendCommand({ type: 'autoAssign', value: want })) app.ui.toast(want ? t('Automatic worker assignment: ON. Idle villagers will find work.') : t('Automatic worker assignment: OFF.'));
  },
  toggleAutoScout() {
    const g = app.g, p = g && g.players[app.pid]; if (!p) return;
    const want = !p.autoScout;
    if (sendCommand({ type: 'autoScout', value: want })) app.ui.toast(want ? t('Auto-scout: ON. An idle scout explores the map.') : t('Auto-scout: OFF.'));
  },
  saveGroup(n) {
    const ids = ownSelectedUnits().map(u => u.id);
    if (!ids.length) return;
    app.groups[n] = ids; app.ui.toast(t('Group {n} saved ({count} units).', { n, count: ids.length }));
  },
  selectGroup(n) {
    const g = app.g; if (!g || !app.groups[n]) return;
    const ids = app.groups[n].filter(id => { const u = g.byId.get(id); return u && !u.dead && u.kind === 'unit' && u.owner === app.pid; });
    app.groups[n] = ids;
    if (!ids.length) { app.ui.toast(t('Group {n} is empty.', { n })); return; }
    app.sel = { units: ids, bId: null }; app.ui.lastSig = '';
    const u = g.byId.get(ids[0]); if (u) centerOn(u.x, u.y);
    app.audio.play('select');
    const units = ids.map(id => g.byId.get(id)).filter(Boolean);
    orderFeedback('group', units, true, { group: n, count: ids.length, comp: selectedCompositionText(units) });
  },
  formArmy() {
    const g = app.g; if (!g || app.screen !== 'game') return;
    const units = ownSelectedUnits().filter(u => { const def = UNITS[u.type]; return def && def.cls !== 'villager' && !def.worker && !def.trader && def.atk > 0; });
    if (!units.length) { app.ui.toast(t('Select soldiers to form an army.')); return; }
    const ok = sendCommand({ type: 'armyCreate', units: units.map(u => u.id) });
    if (ok && app.mode !== 'mpClient') app.ui.toast(t('Army formed.'));
  },
  selectArmy(id) {
    const g = app.g; if (!g) return;
    const a = g.armyById(id); if (!a) { app.ui.toast(t('This army no longer exists.')); return; }
    const ids = a.units.filter(uid => { const u = g.byId.get(uid); return u && !u.dead && !u.garrison; });
    if (!ids.length) { app.ui.toast(t('This army has no soldiers.')); return; }
    app.rallyPick = null; app.sel = { units: ids.slice(0, 80), bId: null }; app.ui.lastSig = '';
    const u = g.byId.get(ids[0]); if (u) centerOn(u.x, u.y);
    app.audio.play('select');
  },
  // Left-click on the map while a building rally mode is armed.
  onRallyPick(wx, wy) {
    const g = app.g, rp = app.rallyPick; if (!g || !rp || app.screen !== 'game') return;
    const b = g.byId.get(rp.bId);
    if (!b || b.dead || b.owner !== app.pid) { app.rallyPick = null; app.ui.lastSig = ''; if (app.input) app.input._updCursor(); return; }
    const ent = app.renderer.pickAt(app, wx, wy);
    let rally = null;
    if (rp.mode === 'move' || rp.mode === 'defend') {
      rally = { type: rp.mode, x: wx, y: wy };
    } else if (rp.mode === 'gather') {
      const okRes = ent && ((ent.kind === 'resource' && ent.amount > 0) || (ent.kind === 'animal' && ent.hp > 0) || (ent.kind === 'building' && ent.owner === app.pid && ent.done && BUILDINGS[ent.type].farm));
      if (!okRes) { app.ui.toast(t('Choose a resource, farm or animal.'), 'bad'); app.audio.play('error'); return; }
      rally = { type: 'gather', targetId: ent.id };
    } else if (rp.mode === 'guard') {
      if (!ent || ent.kind !== 'building' || ent.owner !== app.pid) { app.ui.toast(t('Choose one of your own buildings.'), 'bad'); app.audio.play('error'); return; }
      rally = { type: 'guard', targetId: ent.id };
    } else return;
    const ok = sendCommand({ type: 'rally', building: b.id, rally });
    if (!ok) { app.ui.toast(t('This building cannot use that rally order.'), 'bad'); return; }
    app.audio.play('command');
    app.rallyPick = null; app.ui.lastSig = '';
    if (app.input) app.input._updCursor();
  },
  // Right-click the map while a production building is selected.
  assignRally(b, ent, wx, wy, shift) {
    const g = app.g; if (!g || !b || b.owner !== app.pid) return false;
    const combat = g.canRallyCombat(b.type), gather = g.canRallyGather(b.type);
    const fog = ent ? app.renderer.fogAt(app, Math.floor(ent.x / TS), Math.floor(ent.y / TS)) : 2;
    let rally = null;
    if (ent && fog !== 0) {
      if (ent.kind === 'resource' && ent.amount > 0) {
        if (gather && (b.type === 'town_center' || ent.rtype !== 'fish')) rally = { type: 'gather', targetId: ent.id };
        else if (combat) rally = { type: shift ? 'defend' : 'move', x: wx, y: wy };
      } else if (ent.kind === 'animal' && ent.hp > 0 && gather) {
        rally = { type: 'gather', targetId: ent.id };
      } else if (ent.kind === 'building' && ent.owner === app.pid) {
        if (ent.done && BUILDINGS[ent.type].farm && gather) rally = { type: 'gather', targetId: ent.id };
        else if (combat) rally = { type: 'guard', targetId: ent.id };
      } else if (ent.kind === 'unit' && ent.owner === app.pid && combat) {
        const army = (g.armies || []).find(a => a.owner === app.pid && a.units.includes(ent.id));
        if (army) rally = { type: 'army', armyId: army.id };
        else rally = { type: shift ? 'defend' : 'move', x: wx, y: wy };
      }
    }
    if (!rally) rally = { type: shift && combat ? 'defend' : 'move', x: wx, y: wy };
    const ok = sendCommand({ type: 'rally', building: b.id, rally });
    if (ok) { app.audio.play('command'); app.ui.lastSig = ''; }
    else app.ui.toast(t('This building cannot use that rally order.'), 'bad');
    return ok;
  },
  toggleBuildMenu() {
    if (app.screen !== 'game') return;
    const units = ownSelectedUnits();
    if (!units.some(u => u.type === 'villager')) return;
    app.buildMenu = app.buildMenu ? null : (app.ui.buildTab || 'eco');
    app.ui.lastSig = '';
  },
  toggleAttackMove() {
    if (app.screen !== 'game') return;
    if (!ownSelectedUnits().some(u => u.type !== 'villager')) return;
    app.attackCursor = !app.attackCursor; app.ui.lastSig = '';
    if (app.attackCursor) orderFeedback('attackCursor', [], true);
  },
  commandHotkey(name) {
    const g = app.g; if (!g || app.screen !== 'game') return;
    const units = ownSelectedUnits();
    const b = app.sel.bId ? g.byId.get(app.sel.bId) : null;
    if (name === 'delete') {
      const ids = [];
      if (units.length) for (const u of units) ids.push(u.id);
      else if (b && b.owner === app.pid) ids.push(b.id);
      if (!ids.length) return;
      for (const id of ids) { const e = g.byId.get(id); if (e && e.kind === 'building' && e.type === 'town_center' && g.buildings.filter(x => x.owner === app.pid && x.type === 'town_center').length <= 1) { app.ui.toast(t('You cannot demolish your last Town Center.'), 'bad'); return; } }
      sendCommand({ type: 'delete', ids }); app.sel = { units: [], bId: null }; app.ui.lastSig = '';
      return;
    }
    if (!units.length) return;
    if (name === 'unload') {
      const ships = units.filter(u => UNITS[u.type] && UNITS[u.type].capacity > 0 && u.cargo && u.cargo.length);
      if (!ships.length) return;
      const ok = sendCommand({ type: 'order', units: ships.map(u => u.id), order: { type: 'unload' } });
      if (ok) { app.audio.play('command'); app.ui.lastSig = ''; }
      return;
    }
    if (name === 'stop') { const ok = sendCommand({ type: 'order', units: units.map(u => u.id), order: { type: 'stop' } }); orderFeedback('stop', units, ok); return; }
    if (name === 'guard') { const ok = sendCommand({ type: 'order', units: units.map(u => u.id), order: { type: 'guard' } }); orderFeedback('guard', units, ok); return; }
    if (name === 'stance') {
      const mil = units.filter(u => u.type !== 'villager'); if (!mil.length) return;
      const cur = mil[0].stance; const i = STANCE_ORDER.indexOf(cur);
      const nx = STANCE_ORDER[(i + 1) % STANCE_ORDER.length];
      const ok = (nx === 'guard' || nx === 'hold') ? sendCommand({ type: 'order', units: mil.map(u => u.id), order: { type: nx } }) : sendCommand({ type: 'order', units: mil.map(u => u.id), order: { type: 'stance', stance: nx } });
      if (ok) { app.ui.toast(t('Stance: {stance}', { stance: stanceLabel(nx) })); announceOrder('stance', { stance: nx }); }
      app.ui.lastSig = '';
      return;
    }
    if (name === 'formation') {
      const i = FORMS.indexOf(app.formation); app.formation = FORMS[(i + 1) % FORMS.length];
      orderFeedback('formation', units, true); app.ui.lastSig = ''; return;
    }
    if (name === 'waypoint' || name === 'attackMove') { this.toggleAttackMove(); return; }
  },
  onCommandAt(wx, wy, shift) {
    const g = app.g; if (!g || app.screen !== 'game') return;
    const units = ownSelectedUnits(); if (!units.length) return;
    const mil = units.filter(u => u.type !== 'villager');
    const who = mil.length ? mil : units;
    const ok = sendCommand({ type: 'order', units: who.map(u => u.id), order: { type: 'attackMove', x: wx, y: wy, form: app.formation } });
    app.attackCursor = false;
    if (ok) { orderFeedback('attackMove', who, ok, { x: wx, y: wy, form: app.formation }); app.audio.play('command'); }
  },
  onCommand(ent, wx, wy, shift) {
    const g = app.g; if (!g || app.screen !== 'game') return;
    const units = ownSelectedUnits();
    if (!units.length) {
      const b = app.sel.bId ? g.byId.get(app.sel.bId) : null;
      if (b && b.owner === app.pid && b.done && g.isRallyBuilding(b.type)) { this.assignRally(b, ent, wx, wy, shift); return; }
      if (b && b.owner === app.pid && b.type === 'town_center' && ent && ent.kind === 'resource') app.ui.toast(t('Select a villager, then right-click the resource to gather.'));
      return;
    }
    const ids = units.map(u => u.id);
    const vill = units.filter(u => u.type === 'villager');
    const others = units.filter(u => u.type !== 'villager');
    let order = null, who = ids, form = app.formation;
    const fog = ent ? app.renderer.fogAt(app, Math.floor(ent.x / TS), Math.floor(ent.y / TS)) : 2;
    if (ent && fog !== 0) {
      const isOwn = ent.owner === app.pid;
      const cap = UNITS[ent.type] && UNITS[ent.type].capacity;
      if (ent.kind === 'building' && isOwn && !ent.done && vill.length) { order = { type: 'build', targetId: ent.id }; who = vill.map(u => u.id); }
      else if (ent.kind === 'building' && isOwn && ent.done && ent.hp < ent.maxHp && vill.length) { order = { type: 'repair', targetId: ent.id }; who = vill.map(u => u.id); }
      else if (ent.kind === 'building' && isOwn && ent.done && BUILDINGS[ent.type].farm && vill.length) { order = { type: 'gather', targetId: ent.id }; who = vill.map(u => u.id); }
      else if (ent.kind === 'building' && isOwn && ent.done && ent.type === 'town_center' && vill.length) { order = { type: 'garrison', targetId: ent.id }; who = vill.map(u => u.id); }
      else if (ent.kind === 'building' && isOwn && ent.done && TOWER_GARRISON_TYPES.has(ent.type)) {
        const gc = garrisonCandidates(units, ent);
        const trySoldiers = gc.length ? gc : units.filter(u => isGarrisonUnitType(u.type));
        if (trySoldiers.length) { order = { type: 'garrison', targetId: ent.id }; who = trySoldiers.map(u => u.id); }
      }
      else if (ent.kind === 'unit' && isOwn && cap) {
        const board = shipLoadCandidates(units, ent);
        if (board.length) { order = { type: 'load', targetId: ent.id }; who = board.map(u => u.id); }
      }
      else if (ent.kind === 'resource' && vill.length) { order = { type: 'gather', targetId: ent.id }; who = vill.map(u => u.id); if (!others.length) form = 'box'; }
      else if (ent.kind === 'animal') {
        if (ent.hp > 0 && vill.length && !others.length) { order = { type: 'gather', targetId: ent.id }; who = vill.map(u => u.id); }
        else if (ent.hp > 0) { order = { type: 'attack', targetId: ent.id }; who = (others.length ? others : units).map(u => u.id); }
      }
      else if (ent.kind === 'relic' && vill.length) { order = { type: 'gather', targetId: ent.id }; who = vill.map(u => u.id); }
      else if ((ent.kind === 'unit' || ent.kind === 'building') && ent.owner != null && ent.owner !== app.pid && !g.isAlly(app.pid, ent.owner)) {
        order = { type: 'attack', targetId: ent.id }; who = (others.length ? others : units).map(u => u.id);
        if (vill.length && others.length) { /* villagers walk with the army */ who = ids; order = { type: 'attackMove', x: ent.x, y: ent.y, form }; }
      }
    }
    if (!order) {
      if (!who.length) who = ids;
      order = { type: 'move', x: wx, y: wy, form };
    }
    const ok = sendCommand({ type: 'order', units: who, order });
    if (ok) {
      const whoUnits = who.map(id => g.byId.get(id)).filter(u => u && !u.dead);
      if (order.type === 'move' || order.type === 'attackMove') orderFeedback(order.type, whoUnits, ok, { x: wx, y: wy, form: order.form || form });
      else if (order.type === 'patrol') orderFeedback('patrol', whoUnits, ok, { x: wx, y: wy });
      else if (order.type === 'attack') {
        const targetDef = ent ? (ent.kind === 'unit' ? UNITS[ent.type] : ent.kind === 'building' ? BUILDINGS[ent.type] : ent.kind === 'animal' ? ANIMALS[ent.atype] : null) : null;
        orderFeedback('attack', whoUnits, ok, { x: ent ? ent.x : wx, y: ent ? ent.y : wy, targetName: targetDef ? t(targetDef.name) : '' });
      }
      app.audio.play('command');
    }
  },
  minimapCommand(wx, wy) {
    if (app.screen !== 'game') return;
    const g = app.g; if (!g) return;
    const units = ownSelectedUnits(); if (!units.length) return;
    const kind = app.attackCursor ? 'attackMove' : 'move';
    const ok = sendCommand({ type: 'order', units: units.map(u => u.id), order: { type: kind, x: wx, y: wy, form: app.formation } });
    app.attackCursor = false;
    if (ok) { orderFeedback(kind, units, ok, { x: wx, y: wy, form: app.formation }); app.audio.play('command'); }
  },
  onPlaceClick(wx, wy, shift) {
    const g = app.g, pl = app.place; if (!g || !pl) return;
    const def = BUILDINGS[pl.btype]; if (!def) { app.place = null; return; }
    const bx = Math.round(wx / TS - def.size / 2), by = Math.round(wy / TS - def.size / 2);
    placeAt(bx, by, pl.btype);
    if (!shift) app.place = null;
    app.wallDrag = null;
    app.ui.lastSig = '';
  },
  onPlaceWalls(list, shift) {
    const g = app.g, pl = app.place; if (!g || !pl || !list || !list.length) return;
    let any = false;
    for (const t of list) { if (placeAt(t.x, t.y, pl.btype)) any = true; }
    if (!any) app.audio.play('error');
    if (!shift) app.place = null;
    app.wallDrag = null;
    app.ui.lastSig = '';
  },
  sendCommand,

  // ---------- screens
  quitToMenu,
  startMatch,
  startCampaign,
  startMultiplayer,
  loadSave,
  saveGame,
  listSaves,
  deleteSave,
  onNetStart,
  onNetSnapshot,
  touchOn() {
    const s = (app.settings && app.settings.touch) || 'auto';
    if (s === 'on') return true;
    if (s === 'off') return false;
    try {
      if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
      if ('ontouchstart' in window) return true;
      if (navigator.maxTouchPoints > 0) return true;
    } catch (e) { /* ignore */ }
    return false;
  },
  applySettings() {
    const s = app.settings;
    if (s.lang) setLang(s.lang);
    if (app.ui && app._appliedLang !== s.lang) { app._appliedLang = s.lang; try { app.ui.applyStaticText(); } catch (e) { /* UI not ready yet */ } }
    app.audio.setEnabled(!!s.sound);
    app.audio.setVolumes(Number(s.vol) || 0, Number(s.music) || 0, Number(s.amb) || 0);
    try {
      const on = this.touchOn();
      document.body.classList.toggle('touch', on);
      if (!on) document.body.classList.remove('show-info');
      const add = $('tbAdd'); if (add) add.classList.toggle('on', !!(on && app.touch && app.touch.add));
    } catch (e) { /* ignore */ }
    clampCamera();
  },
  saveSettings() { try { localStorage.setItem('ec_settings', JSON.stringify(app.settings)); } catch (e) { /* ignore */ } },
  setSettings(patch) { Object.assign(app.settings, patch); this.saveSettings(); this.applySettings(); },
  toggleFullscreen() {
    try {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => app.ui.toast(t('Fullscreen is not available in this browser.')));
      else document.exitFullscreen();
    } catch (e) { app.ui.toast(t('Fullscreen is not available in this browser.')); }
  },

  // ---------- editor
  toggleEditorPanel() {
    if (app.screen !== 'editor') return;
    const el = $('editorBar'); el.classList.toggle('hidden');
    if (!el.classList.contains('hidden')) app.ui.showEditorPanel();
  },
  openEditor() {
    if (app.net) app.net.close();
    const cfg = finalizeCfg({
      mapType: (app.lastCfg && app.lastCfg.mapType) || 'plains', mapSize: 'small', seed: (Math.floor(Math.random() * 1e9) + 1) >>> 0,
      victory: ['conquest'], fog: false, startAge: 0, startResources: 'standard', gameSpeed: 1, startingVillagers: 3, startingScout: false,
      players: [{ name: 'Player 1', civ: 'edenmoor', team: 0, isAI: false }, { name: 'Opponent', civ: 'ravengard', team: 1, isAI: true, difficulty: 'normal', personality: 'balanced' }],
    });
    const g = new Game(cfg);
    g.fogEnabled = false;
    app.g = g; app.pid = 0; app.screen = 'editor'; app.mode = 'editor'; app.mp = null; app.paused = true; app.uiOpen = false;
    app.sel = { units: [], bId: null }; app.place = null; app.attackCursor = false; app.groups = {}; app.scenario = null; app.campaign = null; app.endShown = false; app.mapName = g.mapName;
    app.editor = { tool: 'select', pid: 0, unit: 'villager', bld: 'house', res: 'tree', objectives: [], name: 'My Scenario' };
    app.lastEvent = g.eventSeq || 0;
    app.renderer.setGame(g); app.renderer.mmBaseG = null;
    const tc = ownTC(); centerOn(tc ? tc.x : g.w * TS / 2, tc ? tc.y : g.h * TS / 2);
    $('hud').classList.remove('hidden'); $('editorBar').classList.remove('hidden'); document.body.classList.add('editor-mode');
    app.ui.closeModal(); app.ui.hide(); app.ui.lastSig = '';
    app.audio.init(); app.audio.startMusic(); app.audio.startAmbient('grass');
    app.ui.showEditorPanel(); app.ui.updateHud(); app.renderer.drawMinimap(app);
  },
  editorClick(w, shift) {
    const g = app.g, ed = app.editor; if (!g || !ed) return;
    const tx = Math.floor(w.x / TS), ty = Math.floor(w.y / TS);
    if (tx < 1 || ty < 1 || tx >= g.w - 1 || ty >= g.h - 1) return;
    const tool = shift && ed.tool !== 'start' ? 'erase' : ed.tool;
    if (tool === 'select') { const ent = app.renderer.pickAt(app, w.x, w.y); this.onSelectEntity(ent, false); return; }
    if (tool === 'start') {
      const p = g.players[ed.pid]; p.startX = w.x; p.startY = w.y;
      if (!g.starts) g.starts = []; g.starts[ed.pid] = { x: tx, y: ty };
      app.ui.toast(t('{name}: start position set.', { name: p.name })); app.audio.play('place'); return;
    }
    if (tool === 'erase') {
      const ent = app.renderer.pickAt(app, w.x, w.y);
      if (ent) {
        if (ent.kind === 'unit') g.removeUnit(ent, { silent: true });
        else if (ent.kind === 'building') g.removeBuilding(ent, false);
        else if (ent.kind === 'resource') g.removeResource(ent);
        else if (ent.kind === 'animal') { ent.dead = true; const i = g.animals.indexOf(ent); if (i >= 0) g.animals.splice(i, 1); g.byId.delete(ent.id); }
        else if (ent.kind === 'relic') { const i = g.relics.indexOf(ent); if (i >= 0) g.relics.splice(i, 1); g.byId.delete(ent.id); }
        app.audio.play('click'); app.ui.lastSig = '';
      }
      return;
    }
    if (tool === 'unit') {
      const def = UNITS[ed.unit]; if (!def) return;
      const pos = g.findFreeSpotNear(w.x, w.y, def.cls === 'naval');
      g.addUnit(ed.unit, ed.pid, pos.x, pos.y);
      app.audio.play('select');
    } else if (tool === 'building') {
      const def = BUILDINGS[ed.bld]; if (!def) return;
      const bx = tx - Math.floor(def.size / 2), by = ty - Math.floor(def.size / 2);
      const b = g.placeBuilding(ed.pid, ed.bld, bx, by, { free: true, complete: true });
      if (!b) { app.audio.play('error'); app.ui.toast(t('That building does not fit here.'), 'bad'); } else app.audio.play('place');
    } else if (tool === 'resource') {
      const r = ed.res;
      if (r === 'relic') {
        if (g.relics.some(x => x.tx === tx && x.ty === ty)) return;
        g.addRelic(tx, ty);
      } else if (['deer', 'boar', 'wolf'].includes(r)) g.addAnimal(r, (tx + 0.5) * TS, (ty + 0.5) * TS);
      else if (RESOURCE_INFO[r]) {
        if (g.resAt[ty * g.w + tx]) { app.audio.play('error'); return; }
        if (r === 'fish' && g.terrain[ty * g.w + tx] !== T.WATER) { app.ui.toast(t('Fish need water.'), 'bad'); app.audio.play('error'); return; }
        g.addResource(r, tx, ty);
      }
      app.audio.play('click');
    }
    app.ui.lastSig = ''; app.renderer.mmBaseG = null;
  },
  editorRightClick(w) {
    const g = app.g; if (!g) return;
    const ent = app.renderer.pickAt(app, w.x, w.y);
    if (ent) this.onSelectEntity(ent, false); else this.onSelectEntity(null, false);
  },
  editorHover() { /* ghost drawing handled by renderer for placement only */ },
  editorAddObjective() {
    const ed = app.editor; if (!ed) return;
    const type = $('edObjType').value, n = Math.max(1, Number($('edObjN').value) || 1), b = ($('edObjB').value || '').trim();
    let text = ($('edObjText').value || '').trim();
    if (!text) text = type === 'conquest' ? t('Destroy all enemy Town Centers') : type === 'build' ? t('Build {n} {b}', { n, b: b || t('buildings') }) : type === 'gather' ? t('Gather {n} resources in total', { n }) : type === 'age' ? t('Reach Age {age}', { age: ['I', 'II', 'III', 'IV'][Math.min(3, n - 1)] || n }) : t('Survive until {time}', { time: fmtTime(n) });
    ed.objectives.push({ id: 'o' + Date.now() + '_' + ed.objectives.length, type, n, b, text });
    app.ui.toast(t('Objective added.'));
  },
  editorSave() {
    const g = app.g, ed = app.editor; if (!g || !ed) return;
    const name = (($('edName') && $('edName').value) || ed.name || 'My Scenario').trim().slice(0, 30) || 'My Scenario';
    try {
      const all = JSON.parse(localStorage.getItem('ec_scenarios') || '{}') || {};
      all[name] = { name, ts: Date.now(), cfg: { mapType: g.mapType, mapSize: g.cfg.mapSize }, save: g.serialize(), objectives: ed.objectives.slice(), playerCount: g.players.length };
      localStorage.setItem('ec_scenarios', JSON.stringify(all));
      ed.name = name; if ($('edName')) $('edName').value = name;
      app.ui.refreshEditorList(); app.ui.toast(t('Scenario "{name}" saved.', { name }), 'good');
    } catch (e) { app.ui.toast(t('Could not save the scenario: browser storage is full.'), 'bad'); }
  },
  editorLoad(name) {
    try {
      const all = JSON.parse(localStorage.getItem('ec_scenarios') || '{}') || {};
      const data = all[name]; if (!data || !data.save) { app.ui.toast(t('Scenario not found.'), 'bad'); return; }
      const s = data.save; const cfg = { ...s.cfg, fog: false, campaignId: null };
      const g = new Game(cfg, { ...s, fogEnabled: false, campaignState: null });
      g.fog = g.players.map(() => new Uint8Array(g.w * g.h).fill(2));
      app.g = g; app.pid = 0; app.screen = 'editor'; app.mode = 'editor'; app.mp = null; app.paused = true; app.uiOpen = false;
      app.sel = { units: [], bId: null }; app.place = null; app.groups = {}; app.scenario = null; app.campaign = null; app.endShown = false; app.mapName = g.mapName;
      app.editor = { tool: 'select', pid: 0, unit: 'villager', bld: 'house', res: 'tree', objectives: (data.objectives || []).slice(), name };
      app.lastEvent = g.eventSeq || 0;
      app.renderer.setGame(g); app.renderer.mmBaseG = null;
      const tc = ownTC(); centerOn(tc ? tc.x : g.w * TS / 2, tc ? tc.y : g.h * TS / 2);
      $('hud').classList.remove('hidden'); $('editorBar').classList.remove('hidden'); document.body.classList.add('editor-mode');
      app.ui.closeModal(); app.ui.hide(); app.ui.lastSig = '';
      app.audio.init(); app.audio.startMusic(); app.audio.startAmbient('grass');
      app.ui.showEditorPanel(); app.ui.updateHud(); app.renderer.drawMinimap(app);
      app.ui.toast(t('Scenario "{name}" loaded.', { name }), 'good');
    } catch (e) { console.error(e); app.ui.toast(t('Could not load this scenario.'), 'bad'); }
  },
  editorDelete(name) {
    try { const all = JSON.parse(localStorage.getItem('ec_scenarios') || '{}') || {}; delete all[name]; localStorage.setItem('ec_scenarios', JSON.stringify(all)); app.ui.toast(t('Scenario deleted.')); } catch (e) { /* ignore */ }
  },
  editorTest() {
    const g = app.g, ed = app.editor; if (!g || !ed) return;
    const snapshot = g.serialize();
    const cfg = { ...g.cfg, campainId: null, campaignId: null, fog: true, victory: ['conquest'], seed: g.seed, players: g.players.map(p => ({ name: p.name, civ: p.civ, team: p.team, isAI: p.isAI, difficulty: p.difficulty, personality: p.personality })) };
    startMatch(cfg, { save: snapshot, objectives: ed.objectives.slice(), pid: 0, mode: 'game' });
    if (app.net && app.net.connected) app.net.close();
  },
};

// ============================================================ frame loop
let lastT = performance.now();
function sampleIncome(dtSec) {
  const g = app.g, p = g && g.players[app.pid]; if (!p) return;
  const gr = p.stats.gathered;
  for (const r of RES_IDS) {
    const d = (gr[r] || 0) - (app.prevGathered[r] || 0);
    const rate = dtSec > 0 ? d / dtSec * 60 : 0;
    app.income[r] = (app.income[r] || 0) * 0.5 + rate * 0.5;
    app.prevGathered[r] = gr[r] || 0;
  }
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0.001, (now - lastT) / 1000)); lastT = now;
  if (app.net) app.net.tick();
  if (app.screen === 'menu') { if (app.ui && app.ui.hideHoverCard) app.ui.hideHoverCard(); return; }
  app.input.update(dt);
  const g = app.g;
  if (app.screen === 'game' && g) {
    if (!app.paused && !app.uiOpen) {
      if (app.mode !== 'mpClient') {
        app.acc += dt * (g.speed || 1);
        let steps = 0; const maxSteps = app.mode === 'mpHost' ? 6 : 9;
        while (app.acc >= DT && steps < maxSteps) { try { stepSim(g, DT); } catch (e) { console.error('sim error', e); } app.acc -= DT; steps++; }
        if (app.acc > DT * 4) app.acc = 0;
      } else app.acc = 0;
    }
    if (app.mode === 'mpHost') {
      app.snapT += dt;
      if (app.snapT >= 0.33) { app.snapT = 0; sendHostSnapshot(); }
    }
    app.incT += dt; if (app.incT >= 1) { sampleIncome(app.incT); app.incT = 0; }
    if (app.mode === 'game' && !app.endShown) {
      app.autosaveT += dt * (g.speed || 1);
      if (app.autosaveT > 75) { app.autosaveT = 0; if (app.settings.autosave) saveGame('auto', true); }
    }
    STAGE('draw');
    app.renderer.draw(app, dt);
    STAGE('drawn');
    app.hudT += dt;
    if (app.hudT >= 0.1) {
      app.hudT = 0; app.idleVillagers = countIdle();
      STAGE('hud'); app.ui.updateHud(); if (app.ui.updateHoverCard) app.ui.updateHoverCard(app); STAGE('minimap'); app.renderer.drawMinimap(app); STAGE('events'); consumeEvents(); STAGE('frameEnd');
    }
    if (g.finished && !app.endShown && app.mode !== 'mpClient') finishMatch();
  } else if (app.screen === 'editor' && g) {
    app.renderer.draw(app, dt);
    if (app.ui.updateHoverCard) app.ui.updateHoverCard(app);
    app.hudT += dt; if (app.hudT >= 0.25) { app.hudT = 0; app.idleVillagers = countIdle(); app.ui.updateHud(); app.renderer.drawMinimap(app); }
  }
}

// ============================================================ boot
function boot() {
  app.audio = new Sound(); main.audio = app.audio;
  app.renderer = new Renderer($('game'), $('minimap')); main.renderer = app.renderer;
  app.lastCfg = { ...DEFAULT_MATCH, players: 2, civ: 'edenmoor', team0: 'none' };
  app.net = new Net({
    onStatus(text, ok) { app.ui.setMpStatus(text, ok); },
    onLobby(lobby) {
      if (app.screen === 'menu') app.ui.refreshLobby();
    },
    onStart(cfg, isHost, roster) { onNetStart(cfg, isHost, roster); },
    onSnapshot(save, meta) { onNetSnapshot(save, meta); },
    onCmd(from, pid, action, seq) {
      if (app.screen !== 'game' || app.mode !== 'mpHost' || !app.g || !app.mpHost) return;
      if (app.g.finished) { app.mpHost.finished = true; return; }
      const res = app.mpHost.acceptCommand(from, pid, action, seq);
      if (!res.ok) { if (res.reason !== 'duplicate') console.warn('remote cmd rejected', from, res.reason); return; }
      const ok = app.g.act(res.pid, res.action);
      if (!ok) console.warn('remote command failed in simulation', from, res.action.type);
    },
    onAck(from, msg) {
      if (!app.mpHost) return;
      const res = app.mpHost.noteAck(from, msg);
      if (!res.ok) console.warn('snapshot ack mismatch', from, res.reason);
    },
    onDesync(from, msg) {
      if (!app.mpHost) return;
      const entry = app.mpHost.noteDesync(from, msg);
      console.error('client reported desync', entry);
      if (app.screen === 'game' && app.mode === 'mpHost') sendHostSnapshot();
    },
    onError(code) {
      const text = (code === 'lobby_full' || code === 'room_full') ? t('The lobby is full.')
        : (code === 'no_host' || code === 'host_exists') ? t('The room has no host yet. Check the room code.')
        : code === 'match_started' ? t('The match has already started.')
        : t('Invalid command.');
      if (app.ui) { app.ui.setMpStatus(text, false); app.ui.toast(text, 'bad'); }
      if (app._pendingJoinRetry) { clearTimeout(app._pendingJoinRetry); app._pendingJoinRetry = 0; }
    },
    onChat(from, text) {
      app.ui.chatLines.push(`<b>${String(from).replace(/[<>&]/g, '')}:</b> ${String(text).replace(/[<>&]/g, '')}`);
      app.ui.refreshLobby();
      if (app.screen === 'game' && app.mode !== 'game') app.ui.toast(`${from}: ${text}`);
    },
    onPeerLeft(from) {
      if (app.screen === 'game' && app.mp && app.net && app.net.lobby && app.net.lobby.hostId === from) return; // the relay sends the new host next
      if (app.ui) app.ui.toast(t('A player left the room.'));
    },
    onRejoined() {
      app.reconnectTries = 0;
      clearTimeout(app.reconnectTimer); app.reconnectTimer = 0;
      if (app.ui) app.ui.toast(t('Reconnected to the match.'), 'good');
    },
    onHostChanged(hostId, isSelf) {
      if (app.screen !== 'game' || !app.net || !app.net.lobby) return;
      if (isSelf) {
        if (app.mode !== 'mpClient' || !app.g) return;
        const me = (app.mpRoster || []).find(r => r.id === app.net.id);
        app.pid = me && Number.isInteger(me.pid) && me.pid >= 0 ? me.pid : 0;
        app.mode = 'mpHost'; app.mp = 'mpHost';
        app.mpHost = new HostSession(app.mpRoster || [], { lastSnapSeq: app.mpClient ? app.mpClient.lastSnapSeq : 0 });
        app.mpClient = null; app.acc = 0; app.snapT = 0;
        ensureAI(app.g);
        app.ui.toast(t('You are now the host.'), 'good');
        sendHostSnapshot();
      } else {
        if (app.mpClient) { app.mpClient.lastSnapSeq = -1; app.mpClient.lastTick = -1; app.mpClient.lastHash = null; }
        app.ui.toast(t('A new host took over the match.'));
      }
    },
    onPeerRejoined(from) {
      if (app.screen === 'game' && app.mp === 'mpHost' && app.net.isHost) {
        const r = (app.mpRoster || []).find(x => x.id === from);
        if (r && app.net.lobby && !app.net.lobby.members.some(m => m.id === from)) {
          app.net.lobby.members.push({ id: r.id, name: r.name, inGame: r.inGame !== false, spectator: !!r.spectator, pid: r.pid });
        }
        sendHostSnapshot();
      }
      if (app.ui) app.ui.toast(t('A player rejoined the match.'), 'good');
    },
    onClosed() {
      if (app.ui) app.ui.setMpStatus(t('Connection closed.'), false);
      if (app.screen === 'game' && app.mp) {
        if (app.mp === 'mpClient' && app.net.mode === 'ws') {
          if (app.ui && !app.reconnectTries) app.ui.toast(t('Connection lost. Reconnecting…'), 'bad');
          tryReconnectClient();
          return;
        }
        const msg = app.mp === 'mpClient' ? t('The connection to the host was lost.') : t('Connection closed.');
        leaveMultiplayer(msg, 'bad');
      }
    },
  });
  app.ui = new UI(app);
  app.input = new Input(app, main);
  app.main = main; app.ui.app = app;
  setLang(app.settings.lang || 'en');
  app.renderer.resize();
  main.applySettings();
  app.ui.bindHud();
  app.ui.applyStaticText();
  // unlocks audio on the first user gesture (browser policy)
  const unlock = () => { app.audio.init(); app.audio.startMusic(); };
  document.addEventListener('pointerdown', unlock, { once: true });
  document.addEventListener('keydown', unlock, { once: true });
  app.ui.showMain();
  window.__APP__ = app; window.__MAIN__ = main;
  requestAnimationFrame((t) => { lastT = t; frame(t); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

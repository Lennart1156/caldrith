// Menus, HUD, tooltips, lobby and editor interface for Caldrith.
import {
  CIVS, CIV_BY_ID, UNITS, BUILDINGS, TECHS, TECH_BY_ID, AGES, AGE_COST, AGE_TIME, DIFFICULTY, PERSONALITIES,
  MAP_TYPES, MAP_SIZES, START_RESOURCES, VICTORY_INFO, RESOURCES, RES_IDS, PLAYER_COLORS, BALANCE, resName,
} from './config.js';
import { fmtTime } from './util.js';
import { CAMPAIGNS, CAMPAIGN_BY_ID, campaignUnlocked, loadCampaignProgress, buildCampaignMatch } from './campaign.js';
import { t, getLang, setLang, LANGS } from './i18n.js';
import { victoryReason } from './sim.js';
import { TOWER_GARRISON_TYPES, canGarrisonUnit } from './game.js';
import { ic } from './icons.js';

const BRAND_NAME = 'CALDRITH';
const BRAND_SUBTITLE = 'THE AGES OF CIVILIZATION';
const BRAND_TITLE = 'Caldrith: The Ages of Civilization';

export const DEFAULT_KEYS = {
  home: 'KeyH', buildMenu: 'KeyB', attackMove: 'KeyQ', stop: 'KeyX', guard: 'KeyG', stance: 'KeyC',
  formation: 'KeyV', delete: 'Delete', idle: 'Period', pause: 'KeyP', fullscreen: 'KeyF', waypoint: 'KeyT',
  bell: 'KeyR', idleMilitary: 'Comma',
};
export const KEY_LABELS = {
  home: 'Go to Town Center', buildMenu: 'Open building menu', attackMove: 'Attack-move cursor', stop: 'Stop',
  guard: 'Guard position', stance: 'Cycle unit stance', formation: 'Cycle formation', delete: 'Delete selected',
  idle: 'Select idle villager', pause: 'Pause / resume', fullscreen: 'Toggle fullscreen', waypoint: 'Move / attack-move',
  bell: 'Ring the Town Bell', idleMilitary: 'Select idle soldier',
};
export const DEFAULT_SETTINGS = {
  sound: true, vol: 0.7, music: 0.35, amb: 0.4, edgeScroll: true, dayNight: true, showHp: true, autosave: true,
  keys: { ...DEFAULT_KEYS }, lastName: '', lastCiv: 'edenmoor', lang: 'en', touch: 'auto',
};
const RES_ICON = Object.fromEntries(RESOURCES.map(r => [r.id, r.icon]));
const FORMATIONS = [['box', 'Box'], ['line', 'Line'], ['column', 'Column'], ['defensive', 'Defensive'], ['loose', 'Loose']];
const STANCES = [['aggressive', 'Aggressive'], ['defensive', 'Defensive'], ['stand', 'Stand ground'], ['hold', 'Hold position']];
const BUILD_TABS = [
  ['eco', 'Economy', ['town_center', 'house', 'storehouse', 'mill', 'lumber_camp', 'mining_camp', 'market', 'farm', 'dock']],
  ['mil', 'Military', ['barracks', 'archery_range', 'stable', 'siege_workshop', 'blacksmith', 'castle']],
  ['def', 'Defense', ['watchtower', 'fortified_tower', 'palisade', 'stone_wall', 'gate', 'wonder']],
];
const KEYNAME = (code) => (code || '').replace(/^Key/, '').replace(/^Digit/, '').replace('Arrow', 'Arrow ').replace('Period', '.').replace('Comma', ',').toUpperCase();

// ---------- 3.0.0 battle readability and control feedback helpers (pure, also tested headlessly) ----------
export function formationLabel(form) { const f = FORMATIONS.find(x => x[0] === form); return t(f ? f[1] : 'Box'); }
export function stanceLabel(stance) { const s = STANCES.find(x => x[0] === stance); return t(s ? s[1] : 'Aggressive'); }
export function unitTaskName(u) {
  const o = (u && u.order) || {};
  if (o.type === 'gather') return t('Gathering {res}', { res: resName(u.resType || '') }) + (u.taskPhase === 'toDrop' ? ' ' + t('(returning)') : '');
  if (o.type === 'build') return t('Constructing');
  if (o.type === 'repair') return t('Repairing');
  if (o.type === 'attack') return t('Attacking');
  if (o.type === 'attackMove') return t('Attack-move');
  if (o.type === 'move') return t('Moving');
  if (o.type === 'patrol') return t('Patrolling');
  if (o.type === 'load') return t('Boarding ship');
  if (o.type === 'unload') return t('Unloading cargo');
  if (o.type === 'enter') return u && u.type === 'villager' ? t('Taking shelter') : t('Entering the garrison');
  if (u && u.stance === 'hold' && o.type === 'idle') return t('Holding position');
  if (u && u.stance === 'guard' && o.type === 'idle') return t('Guarding');
  return t('Idle');
}
// Selected land units (soldiers, villagers and other land units) that can board the given transport ship.
export function shipLoadCandidates(units = [], ship = null) {
  if (!ship || ship.kind !== 'unit' || !UNITS[ship.type] || !(UNITS[ship.type].capacity > 0)) return [];
  return units.filter(u => u && u.kind === 'unit' && !u.dead && !u.garrison && !u.isShip && u.id !== ship.id && u.owner === ship.owner && !(UNITS[u.type] && UNITS[u.type].cls === 'hero'));
}
// Selected land soldiers (infantry, archers, cavalry) that can enter the given tower or castle garrison.
export function garrisonCandidates(units = [], building = null) {
  if (!building || building.kind !== 'building' || building.dead || !building.done) return [];
  return units.filter(u => canGarrisonUnit(building, u));
}
// Composition, combined health and current orders for a multi-unit selection.
export function selectionSummary(units = []) {
  const alive = units.filter(u => u && !u.dead);
  const byType = new Map(), orders = new Map();
  let hp = 0, maxHp = 0, soldiers = 0, villagers = 0;
  for (const u of alive) {
    const def = UNITS[u.type] || {};
    if (u.type === 'villager') villagers++;
    else if (def.atk > 0 && !def.worker && !def.trader) soldiers++;
    if (!byType.has(u.type)) byType.set(u.type, { type: u.type, def, count: 0, hp: 0, maxHp: 0 });
    const row = byType.get(u.type); row.count++; row.hp += u.hp || 0; row.maxHp += u.maxHp || 0;
    hp += u.hp || 0; maxHp += u.maxHp || 0;
    const label = u.combatTarget && (u.order?.type === 'move' || u.order?.type === 'attackMove') ? t('Attacking') : unitTaskName(u);
    orders.set(label, (orders.get(label) || 0) + 1);
  }
  const byTypeList = [...byType.values()].sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
  const orderList = [...orders.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return {
    count: alive.length, hp, maxHp, hpPct: maxHp > 0 ? Math.round(hp / maxHp * 100) : 0,
    byType: byTypeList, soldiers, villagers, orders: orderList,
    compositionText: byTypeList.map(r => `${t(r.def.name || r.type)} ×${r.count}`).join(', '),
  };
}
// Shared hover status model for units and buildings so the hover card reads like the selection panel.
export function hoverStatusModel(g, ent, pid) {
  if (!g || !ent || ent.dead) return null;
  if (ent.kind === 'unit') {
    const def = UNITS[ent.type]; if (!def) return null;
    const p = g.players[ent.owner], own = ent.owner === pid, ally = !own && g.isAlly(pid, ent.owner);
    const relation = own ? t('Your unit') : ally ? t('Ally') : g.getRel(pid, ent.owner) === 'war' ? t('Enemy') : t(g.getRel(pid, ent.owner));
    const hp = Math.max(0, Math.ceil(ent.hp)), maxHp = ent.maxHp || 0;
    const attacking = !!(ent.combatTarget && (ent.order?.type === 'move' || ent.order?.type === 'attackMove' || ent.order?.type === 'attack'));
    const statusText = attacking ? t('Attacking') : unitTaskName(ent);
    const extra = ent.carry && ent.carry.amount > 1 && ent.carry.type ? `${t('Carrying:')} ${Math.floor(ent.carry.amount)} ${resName(ent.carry.type)}` : '';
    const stance = own && ent.stance ? t('Stance: {stance}', { stance: stanceLabel(ent.stance) }) : '';
    return { kind: 'unit', id: ent.id, name: t(def.name), icon: def.icon, ownerName: p ? p.name : '', relation, hp, maxHp, hpPct: maxHp > 0 ? Math.round(hp / maxHp * 100) : 0, statusText, extra, stance };
  }
  if (ent.kind === 'building') {
    const def = BUILDINGS[ent.type]; if (!def) return null;
    const p = g.players[ent.owner], own = ent.owner === pid, ally = !own && g.isAlly(pid, ent.owner);
    const relation = own ? t('Your building') : ally ? t('Ally') : g.getRel(pid, ent.owner) === 'war' ? t('Enemy') : t(g.getRel(pid, ent.owner));
    let statusText = '';
    if (!ent.done) statusText = `${t('Building:')} ${Math.round((ent.progress || 0) * 100)}%`;
    else if (ent.research) statusText = `${t('Researching')} ${Math.round((ent.research.progress || 0) * 100)}%`;
    else if (ent.advance) statusText = `${t('Advancing to')} ${AGES[ent.advance.to]?.short || ''} · ${Math.round((ent.advance.progress || 0) * 100)}%`;
    else if (ent.queue && ent.queue.length) statusText = `${t('Train Units')}: ${t(UNITS[ent.queue[0].type]?.name || ent.queue[0].type)} ${Math.round((ent.queue[0].progress || 0) * 100)}%`;
    const hp = Math.max(0, Math.ceil(ent.hp)), maxHp = ent.maxHp || 0;
    const extra = ent.type === 'farm' ? `${t('Food left:')} ${Math.max(0, Math.ceil(ent.food || 0))}` : '';
    return { kind: 'building', id: ent.id, name: t(def.name), icon: def.icon, ownerName: p ? p.name : '', relation, hp, maxHp, hpPct: maxHp > 0 ? Math.round(hp / maxHp * 100) : 0, statusText, extra, stance: '' };
  }
  return null;
}
// One-line order confirmation shown in the central announcement banner.
export function orderFeedbackText(kind, opts = {}) {
  const n = Math.max(0, Number(opts.count) || 0);
  const form = formationLabel(opts.formation);
  switch (kind) {
    case 'move': return t('Move: {n} units · {formation}', { n, formation: form });
    case 'attackMove': return t('Attack-move: {n} units · {formation}', { n, formation: form });
    case 'attack': return `${t('Attacking')} — ${opts.target || ''}`;
    case 'patrol': return t('Patrol: {n} units', { n });
    case 'stop': return t('Stop: {n} units', { n });
    case 'guard': return t('Guard: {n} units', { n });
    case 'stance': return t('Stance: {stance}', { stance: stanceLabel(opts.stance) });
    case 'formation': return t('Formation: {formation}', { formation: form });
    case 'group': return t('Group {n}: {count} units · {comp}', { n: opts.group, count: n, comp: opts.comp || '' });
    case 'attackCursor': return t('Attack-move: click a target point');
    default: return '';
  }
}

export function costHtml(cost, p) {
  return RES_IDS.filter(r => cost[r]).map(r => {
    const short = p && p.resources[r] < cost[r];
    return `<span class="c ${short ? 'no' : ''}">${ic(RES_ICON[r])}${cost[r]}</span>`;
  }).join('');
}
export function modsSummary(c) {
  const m = c.mods || {}, out = [];
  const pct = (v) => `${v > 0 ? '+' : ''}${Math.round((v - 1) * 100)}%`;
  const listOf = (obj, nameOf) => Object.entries(obj).map(([k, v]) => `${nameOf ? nameOf(k) : resName(k)} ${pct(v)}`).join(', ');
  if (m.gather) { const g = {}; for (const k of RES_IDS) if (m.gather[k] && m.gather[k] !== 1) g[k] = m.gather[k]; if (Object.keys(g).length) out.push(t('Gathering: {list}', { list: listOf(g) })); }
  if (m.farmRate) out.push(t('Farms {v}', { v: pct(m.farmRate) }));
  if (m.carry) out.push(t('Carry capacity {v}', { v: pct(m.carry) }));
  if (m.buildSpeed) out.push(t('Build speed {v}', { v: pct(m.buildSpeed) }));
  if (m.tradeProfit) out.push(t('Trade income {v}', { v: pct(m.tradeProfit) }));
  if (m.researchSpeed) out.push(t('Research speed {v}', { v: pct(m.researchSpeed) }));
  if (m.trainSpeed) out.push(t('Training speed {v}', { v: pct(m.trainSpeed) }));
  if (m.towerDmg) out.push(t('Tower damage {v}', { v: pct(m.towerDmg) }));
  if (m.towerRange) out.push(t('Tower range {v}', { v: pct(m.towerRange) }));
  if (m.wallHp) out.push(t('Wall health {v}', { v: pct(m.wallHp) }));
  if (m.buildingHp) out.push(t('Building health {v}', { v: pct(m.buildingHp) }));
  if (m.unitAtk) out.push(t('Unit attack: {list}', { list: listOf(m.unitAtk, k => t(k)) }));
  if (m.unitHp) out.push(t('Unit health: {list}', { list: listOf(m.unitHp, k => t(k)) }));
  if (m.unitSpeed) out.push(t('Unit speed: {list}', { list: listOf(m.unitSpeed, k => t(k)) }));
  if (m.unitRange) out.push(t('Unit range: {list}', { list: listOf(m.unitRange, k => t(k)) }));
  if (m.buildingCost) out.push(t('Cheaper buildings: {list}', { list: Object.entries(m.buildingCost).map(([k, v]) => `${BUILDINGS[k] ? BUILDINGS[k].name : k} ${Math.round(v * 100)}%`).join(', ') }));
  if (m.unitCost) out.push(t('Cheaper units: {list}', { list: Object.entries(m.unitCost).map(([k, v]) => `${UNITS[k] ? UNITS[k].name : k} ${Math.round(v * 100)}%`).join(', ') }));
  if (m.startBonus) out.push(t('Extra starting resources'));
  return out;
}

export class UI {
  constructor(app) {
    this.app = app;
    this.lastSig = ''; this.lastEvents = 0; this.bindingKey = null; this.tipEl = null; this.chatLines = [];
    this.buildTab = 'eco'; this.listeners();
  }

  // ============================================================ helpers
  overlay(html, inGame = false) {
    const o = document.getElementById('overlay');
    o.innerHTML = html; o.classList.remove('hidden');
    o.classList.toggle('in-game', inGame);
    this.app.uiOpen = true;
  }
  hide() {
    const o = document.getElementById('overlay');
    o.innerHTML = ''; o.classList.add('hidden'); this.app.uiOpen = false;
  }
  modal(html) {
    const m = document.getElementById('modal');
    m.innerHTML = `<div class="modal-box">${html}</div>`; m.classList.remove('hidden');
  }
  closeModal() { const m = document.getElementById('modal'); m.innerHTML = ''; m.classList.add('hidden'); }
  toast(text, kind = 'info') {
    const t = document.getElementById('toasts');
    const d = document.createElement('div'); d.className = 'toast'; d.textContent = text;
    if (kind === 'bad') d.style.borderColor = '#ef7a6a'; else if (kind === 'good') d.style.borderColor = '#7ed07a';
    t.appendChild(d); setTimeout(() => d.remove(), 3200);
  }
  head(title, sub, backAct = 'back-main') {
    return `<div class="screen-head"><button class="btn small" data-act="${backAct}">${ic('back')} ${t('Back')}</button><h2>${title}</h2><span class="sub">${sub || ''}</span></div>`;
  }

  // ============================================================ MAIN MENU
  showMain() {
    const saves = this.app.main.listSaves().filter(s => !s.empty).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    const latest = saves[0];
    const contSub = latest ? latest.meta : t('No saved game yet');
    const langSwitch = `<div class="lang-switch">${LANGS.map(l => `<button class="lang-btn ${getLang() === l.id ? 'on' : ''}" data-act="set-lang" data-lang="${l.id}">${l.name}</button>`).join('')}</div>`;
    this.overlay(`<div class="main-menu">
      <div class="mm-vignette"></div>
      <div class="mm-frame">
        <header class="mm-top">
          <div class="mm-brand"><img src="assets/brand/caldrith-mark.svg" alt="" width="54" height="54"><div><span class="mm-brand-sub">${BRAND_SUBTITLE}</span><div class="mm-brand-name">${BRAND_NAME}</div></div></div>
          <div class="mm-top-right">${langSwitch}</div>
        </header>
        <div class="mm-body">
          <div class="mm-column">
            <nav class="mm-panel" aria-label="${t('Main Menu')}">
              <div class="mm-panel-head"><span>${t('Main Menu')}</span><em>${t('Classic RTS')}</em></div>
              <button class="mm-item primary" data-act="menu-single"><span class="mm-ic">${ic('menu_single')}</span><span class="mm-copy"><b>${t('New Game')}</b><small>${t('Start a new match')}</small></span><span class="mm-go">${ic('back')}</span></button>
              <button class="mm-item" ${latest ? 'data-act="continue-latest"' : 'disabled'}><span class="mm-ic">${ic('play')}</span><span class="mm-copy"><b>${t('Continue')}</b><small>${contSub}</small></span><span class="mm-go">${ic('back')}</span></button>
              <button class="mm-item" data-act="show-load"><span class="mm-ic">${ic('load')}</span><span class="mm-copy"><b>${t('Load Game')}</b><small>${t('Choose a saved campaign')}</small></span><span class="mm-go">${ic('back')}</span></button>
              <button class="mm-item" data-act="menu-multi"><span class="mm-ic">${ic('menu_multi')}</span><span class="mm-copy"><b>${t('Multiplayer')}</b><small>${t('Play with other rulers')}</small></span><span class="mm-go">${ic('back')}</span></button>
              <button class="mm-item" data-act="menu-campaign"><span class="mm-ic">${ic('menu_campaign')}</span><span class="mm-copy"><b>${t('Campaigns')}</b><small>${t('Eleven chapters in the story of Caldrith')}</small></span><span class="mm-go">${ic('back')}</span></button>
              <button class="mm-item" data-act="menu-settings"><span class="mm-ic">${ic('menu_settings')}</span><span class="mm-copy"><b>${t('Settings')}</b><small>${t('Audio, controls and hotkeys')}</small></span><span class="mm-go">${ic('back')}</span></button>
              <button class="mm-item" data-act="menu-credits"><span class="mm-ic">${ic('info')}</span><span class="mm-copy"><b>${t('Credits')}</b><small>${t('The people behind Caldrith')}</small></span><span class="mm-go">${ic('back')}</span></button>
              <button class="mm-item" data-act="menu-exit"><span class="mm-ic">${ic('menu_exit')}</span><span class="mm-copy"><b>${t('Exit')}</b><small>${t('Leave the game')}</small></span><span class="mm-go">${ic('back')}</span></button>
            </nav>
            <div class="mm-secondary">
              <span class="mm-sec-label">${t('More ways to play')}</span>
              <div class="mm-sec-row">
                <button data-act="menu-skirmish">${ic('menu_skirmish')} ${t('Skirmish')}</button>
                <button data-act="menu-editor">${ic('menu_editor')} ${t('Scenario Editor')}</button>
                <button data-act="menu-techtree">${ic('menu_techtree')} ${t('Technology Tree')}</button>
                <button data-act="menu-civs">${ic('menu_civs')} ${t('Civilization Overview')}</button>
                <button data-act="menu-stats">${ic('menu_stats')} ${t('Statistics')}</button>
              </div>
            </div>
            <div class="mm-modes">
              <button class="mm-mode active" data-act="classic-rts"><span class="ge-badge">RTS</span><span><b>${t('Classic RTS')}</b><small>${t('The original real-time strategy game')}</small></span></button>
              <button class="mm-mode" data-act="gs-2d"><span class="ge-badge">GS</span><span><b>${t('Grand Strategy')}</b><small>${t('Govern a realm on one living 2D and 3D world map')}</small></span></button>
            </div>
          </div>
          <div class="mm-stage">
            <div class="mm-title-lockup"><div class="mm-title-rule"><i></i></div><div class="mm-title">${BRAND_NAME}</div><div class="mm-tagline">${BRAND_SUBTITLE}</div><div class="mm-rule-line"></div></div>
            <div class="mm-foot">
              <span>${t('Made by Lennart1156 and Freebuff')}</span>
              <span>${t('Caldrith is an original strategy game. All civilizations, maps, units and sounds are original creations.')}</span>
            </div>
          </div>
        </div>
      </div>
    </div>`);
  }

  showCredits() {
    this.overlay(`<div class="screen credits-screen">
      ${this.head(t('Credits'), t('The people behind Caldrith'), 'back-main')}
      <div class="credits-hero">
        <div class="credits-shade"></div>
        <img class="credits-mark" src="assets/brand/caldrith-mark.svg" alt="" width="76" height="76">
        <h2>${BRAND_NAME}</h2>
        <div class="credits-tag">${BRAND_SUBTITLE}</div>
      </div>
      <div class="credits-cols">
        <div class="panel-box credits-box">
          <h3>${t('Made by Lennart1156 and Freebuff')}</h3>
          <p>${t('Game Tester: Luis')}</p>
          <p>${t('Caldrith is an original strategy game. All civilizations, maps, units and sounds are original creations.')}</p>
          <p>${t('All icons, art and sounds are original work made for this game.')}</p>
        </div>
        <div class="panel-box credits-box">
          <h3>${t('Art and Typefaces')}</h3>
          <p>${t('Original interface artwork, heraldry and iconography created for Caldrith.')}</p>
          <p>${t('Typefaces: Cormorant Garamond, Cinzel and Barlow Semi Condensed (SIL Open Font License).')}</p>
          <div class="credits-flourish"><i></i><span>${BRAND_NAME}</span><i></i></div>
        </div>
      </div>
    </div>`);
  }

  // ============================================================ MATCH SETUP
  setupRow(i, cfg) {
    const civs = CIVS.map(c => `<option value="${c.id}">${c.name} — ${c.archetype}</option>`).join('');
    const diffs = Object.entries(DIFFICULTY).map(([k, d]) => `<option value="${k}">${d.name}</option>`).join('');
    const pers = Object.entries(PERSONALITIES).map(([k, d]) => `<option value="${k}">${d.name}</option>`).join('');
    const teams = `<option value="none">${t('Free for all')}</option>` + [1, 2, 3, 4].map(n => `<option value="${n}">${t('Team {n}', { n })}</option>`).join('');
    if (i === 0) {
      return `<tr data-slot="0"><td><span class="pc" style="background:${PLAYER_COLORS[0].main}"></span><b>${t('You')}</b></td>
        <td><input type="text" id="pn0" maxlength="16" value="${t('Sovereign')}"></td>
        <td><select id="pc0">${civs}</select></td><td>—</td><td>—</td>
        <td><select id="pt0">${teams}</select></td></tr>`;
    }
    const civIdx = i % CIVS.length;
    return `<tr data-slot="${i}"><td><span class="pc" style="background:${PLAYER_COLORS[i % PLAYER_COLORS.length].main}"></span>${t('AI {n}', { n: i })}</td>
      <td><input type="text" id="pn${i}" maxlength="16" value="${(CIVS[civIdx].leaders[0] || 'Lord')}"></td>
      <td><select id="pc${i}">${civs}</select></td>
      <td><select id="pd${i}">${diffs}</select></td><td><select id="pp${i}">${pers}</select></td>
      <td><select id="pt${i}">${teams}</select></td></tr>`;
  }
  showSetup(mode = 'single') {
    const cfg = { ...this.app.lastCfg };
    const mtypes = MAP_TYPES.map(t => `<option value="${t.id}">${t.name}</option>`).join('');
    const msizes = MAP_SIZES.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
    const sres = START_RESOURCES.map(s => `<option value="${s.id}">${s.name} (${s.amount})</option>`).join('');
    const ages = AGES.map((a, i) => `<option value="${i}">${a.name}</option>`).join('');
    const vics = VICTORY_INFO.map(v => `<label title="${v.desc}"><input type="checkbox" class="vic" value="${v.id}" ${cfg.victory.includes(v.id) ? 'checked' : ''}> ${v.name}</label>`).join('');
    let rows = '';
    for (let i = 0; i < 8; i++) rows += this.setupRow(i, cfg);
    this.overlay(`<div class="screen">
      ${this.head(mode === 'skirmish' ? t('Skirmish') : t('Single Player'), t('Configure the match, then sound the horn.'), 'back-main')}
      <div class="cols">
        <div class="panel-box">
          <h3 style="margin:0 0 8px;color:var(--gold2);font-family:Georgia,serif">${t('Match Configuration')}</h3>
          <div class="form-row"><label>${t('Map type')}</label><button type="button" class="map-pick" id="cfMapBtn" data-act="map-pick"><span class="mp-ic">${ic('t_scroll_quill')}</span><span class="mp-name" id="cfMapBtnName"></span><span class="mp-arrow">${ic('back')}</span></button><select id="cfMap" class="map-hidden-select" tabindex="-1" aria-hidden="true">${mtypes}</select></div>
          <div class="hint" id="cfMapDesc" style="margin:-4px 0 8px"></div>
          <div class="form-row"><label>${t('Game mode')}</label><select id="cfMode"><option value="standard">${t('Standard')}</option><option value="regicide">${t('Regicide')}</option></select></div>
          <div class="hint" id="cfModeDesc" style="margin:-4px 0 8px"></div>
          <div class="form-row"><label>${t('Map size')}</label><select id="cfSize">${msizes}</select></div>
          <div class="form-row"><label>${t('Number of players')}</label><select id="cfPlayers">${[2, 3, 4, 5, 6, 7, 8].map(n => `<option value="${n}">${n}</option>`).join('')}</select></div>
          <div class="form-row"><label>${t('Starting resources')}</label><select id="cfRes">${sres}</select></div>
          <div class="form-row"><label>${t('Starting age')}</label><select id="cfAge">${ages}</select></div>
          <div class="form-row"><label>${t('Starting villagers')}</label><select id="cfVill">${[3, 5, 8].map(n => `<option value="${n}">${n}</option>`).join('')}</select></div>
          <div class="form-row"><label>${t('Game speed')}</label><select id="cfSpeed">${[[0.75, t('Slow (0.75×)')], [1, t('Normal (1×)')], [1.25, t('Quick (1.25×)')], [1.5, t('Fast (1.5×)')], [2, t('Very fast (2×)')]].map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></div>
          <div class="form-row"><label>${t('Random map seed')}</label><input type="number" id="cfSeed" value="0" min="0" max="999999999" title="${t('0 = random seed each match')}"><button class="btn small" data-act="setup-reroll" title="${t('Pick a new random seed')}">${ic('dice')}</button></div>
          <div class="form-row wide"><label>${t('Victory conditions')}</label><div class="chk-row">${vics}</div></div>
          <div class="form-row wide"><label>${t('Options')}</label><div class="chk-row">
            <label><input type="checkbox" id="cfScout" checked> ${t('Starting scout')}</label>
            <label><input type="checkbox" id="cfFog" checked> ${t('Fog of war')}</label>
          </div></div>
          <div class="info-box" style="margin-top:8px">${t('Need an older battle?')} <button class="btn small" data-act="show-load">${ic('load')} ${t('Load Game')}</button></div>
          <div class="actions"><button class="btn" data-act="back-main">${t('Cancel')}</button><button class="btn primary" data-act="setup-start">${ic('war')} ${t('Start Match')}</button></div>
        </div>
        <div class="panel-box">
          <h3 style="margin:0 0 8px;color:var(--gold2);font-family:Georgia,serif">${t('Players & Teams')}</h3>
          <div class="hint" style="margin-bottom:6px">${t('Player 1 is you. Players 2+ are controlled by the computer. Choose the same team to fight side by side.')}</div>
          <div class="slot-wrap">
          <table class="slot-table" id="slotTable">
            <thead><tr><th>${t('Slot')}</th><th>${t('Name')}</th><th>${t('Civilization')}</th><th>${t('Difficulty')}</th><th>${t('Style')}</th><th>${t('Team')}</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
          </div>
        </div>
      </div>
    </div>`);
    const S = (id) => document.getElementById(id);
    S('cfMap').value = cfg.mapType; S('cfSize').value = cfg.mapSize; S('cfRes').value = cfg.startResources;
    S('cfAge').value = cfg.startAge; S('cfSpeed').value = cfg.gameSpeed; S('cfPlayers').value = cfg.players;
    S('cfVill').value = cfg.startingVillagers; S('cfScout').checked = cfg.startingScout; S('cfFog').checked = cfg.fog; S('cfSeed').value = cfg.seed || 0;
    S('cfMode').value = cfg.mode === 'regicide' ? 'regicide' : 'standard';
    const syncModeDesc = () => {
      S('cfModeDesc').textContent = S('cfMode').value === 'regicide'
        ? t('Regicide: each realm begins with a Sovereign. If your Sovereign falls, your realm is defeated.')
        : t('Standard: destroy Town Centers, build a Wonder or hold Relics to win.');
    };
    S('cfMode').addEventListener('change', syncModeDesc); syncModeDesc();
    S('pc0').value = cfg.civ || 'edenmoor';
    for (let i = 1; i < 8; i++) {
      S('pn' + i).value = (cfg.names && cfg.names[i]) || ['', 'Baron Ironvale', 'Lady Morvane', 'Chief Drakkar', 'Archon Tessa', 'Lord Harrow', 'Khan Vero', 'Duchess Aline'][i];
      S('pc' + i).value = (cfg.aiCivs && cfg.aiCivs[i]) || CIVS[(i * 3) % CIVS.length].id;
      S('pd' + i).value = (cfg.aiDiffs && cfg.aiDiffs[i]) || cfg.difficulty;
      S('pp' + i).value = (cfg.aiPers && cfg.aiPers[i]) || Object.keys(PERSONALITIES)[i % 5];
      S('pt' + i).value = (cfg.aiTeams && cfg.aiTeams[i]) || 'none';
    }
    S('pt0').value = cfg.team0 || 'none';
    const syncRows = () => {
      const n = Number(S('cfPlayers').value);
      document.querySelectorAll('#slotTable tbody tr').forEach(tr => { tr.style.display = Number(tr.dataset.slot) < n ? '' : 'none'; });
    };
    S('cfPlayers').addEventListener('change', syncRows); syncRows();
    // Europe — Nations: all eight kingdoms are meant to be played, so selecting this map fills all 8 slots
    // (the player can still lower the number; unused kingdoms then stay neutral land).
    const syncNationMap = () => {
      if (S('cfMap').value === 'europe_nations' && S('cfPlayers').value !== '8') {
        S('cfPlayers').value = '8';
        S('cfPlayers').dispatchEvent(new Event('change'));
      }
    };
    const syncMapDesc = () => {
      const mt = MAP_TYPES.find(x => x.id === S('cfMap').value);
      const nations = S('cfMap').value === 'europe_nations';
      S('cfMapDesc').textContent = (mt ? mt.desc : '') + (nations ? ' ' + t('Borders matter: armies cannot enter another realm while its ruler is at peace with you. Declare war in the Diplomacy panel first.') : '');
      const nm = S('cfMapBtnName'); if (nm) nm.textContent = mt ? mt.name : S('cfMap').value;
    };
    S('cfMap').addEventListener('change', () => { syncNationMap(); syncMapDesc(); });
    syncMapDesc();
  }
  // Touch-friendly map chooser: a grid of cards instead of a native select, so the list also opens
  // correctly on phones (the native dropdown opened the keyboard there instead of the options).
  showMapPicker() {
    const cur = document.getElementById('cfMap') ? document.getElementById('cfMap').value : '';
    const cards = MAP_TYPES.map(m => `<button type="button" class="map-card ${m.id === cur ? 'on' : ''}" data-act="map-choose" data-id="${m.id}"><b>${m.name}</b><span>${m.desc}</span></button>`).join('');
    this.modal(`<h3>${t('Choose a map')}</h3><div class="map-grid">${cards}</div><div class="actions"><button class="btn" data-act="modal-close">${t('Close')}</button></div>`);
  }
  readSetup() {
    const S = (id) => document.getElementById(id);
    const n = Number(S('cfPlayers').value);
    const players = [];
    const teamOf = (v, i) => (v === 'none' ? 100 + i : Number(v) - 1);
    players.push({ name: S('pn0').value || t('Sovereign'), civ: S('pc0').value, team: teamOf(S('pt0').value, 0), isAI: false });
    const aiCivs = {}, aiDiffs = {}, aiPers = {}, aiTeams = {}, names = {};
    for (let i = 1; i < n; i++) {
      aiCivs[i] = S('pc' + i).value; aiDiffs[i] = S('pd' + i).value; aiPers[i] = S('pp' + i).value; aiTeams[i] = S('pt' + i).value; names[i] = S('pn' + i).value;
      players.push({ name: S('pn' + i).value || t('AI {n}', { n: i }), civ: aiCivs[i], team: teamOf(aiTeams[i], i), isAI: true, difficulty: aiDiffs[i], personality: aiPers[i] });
    }
    const victory = Array.from(document.querySelectorAll('.vic:checked')).map(c => c.value);
    if (!victory.length) victory.push('conquest');
    return {
      mapType: S('cfMap').value, mapSize: S('cfSize').value, players: n, difficulty: (aiDiffs[1] || 'normal'), civ: S('pc0').value,
      startResources: S('cfRes').value, startAge: Number(S('cfAge').value), gameSpeed: Number(S('cfSpeed').value), victory,
      startingVillagers: Number(S('cfVill').value), startingScout: S('cfScout').checked, fog: S('cfFog').checked,
      mode: S('cfMode').value === 'regicide' ? 'regicide' : 'standard',
      seed: Number(S('cfSeed').value) || 0, team0: S('pt0').value, aiCivs, aiDiffs, aiPers, aiTeams, names, playerList: players,
      campaignId: null,
    };
  }

  // ============================================================ CAMPAIGN
  showCampaign() {
    const prog = loadCampaignProgress();
    const cards = CAMPAIGNS.map((c, i) => {
      const done = prog[c.id] && prog[c.id].done, unlocked = campaignUnlocked(c.id);
      return `<div class="camp-card ${unlocked ? '' : 'locked'}" ${unlocked ? `data-act="campaign-brief" data-id="${c.id}"` : ''}>
        ${done ? '<span class="done-badge">' + ic('check') + '</span>' : ''}
        <div class="ch">${c.chapter} ${unlocked ? '' : '· ' + ic('lock') + ' ' + t('Locked')}</div>
        <h3>${c.title}</h3>
        <p>${c.desc}</p>
        <div class="meta"><span>${ic(CIV_BY_ID[c.civ].banner)} ${CIV_BY_ID[c.civ].name}</span><span>${MAP_TYPES.find(m => m.id === c.mapType).name}</span><span>${DIFFICULTY[c.difficulty].name}</span></div>
      </div>`;
    }).join('');
    this.overlay(`<div class="screen">${this.head(t('Campaign'), t('Eleven chapters in the story of Caldrith'), 'back-main')}
      <div class="camp-list">${cards}</div>
      <div class="hint" style="margin-top:12px">${t('Finish a chapter to unlock the next one. Progress is saved in this browser.')}</div></div>`);
  }
  showBrief(cid) {
    const c = CAMPAIGN_BY_ID[cid]; if (!c) return;
    this.modal(`<h3>${c.chapter} — ${c.title}</h3>
      <div class="hint">${ic(CIV_BY_ID[c.civ].banner)} ${CIV_BY_ID[c.civ].name} · ${MAP_TYPES.find(m => m.id === c.mapType).name} · ${MAP_SIZES.find(s => s.id === c.mapSize).name} · ${DIFFICULTY[c.difficulty].name}</div>
      <p>${c.intro}</p>
      <h4 style="color:var(--gold);margin:10px 0 4px">${t('Objectives')}</h4>
      <ul style="margin:0 0 8px 18px;padding:0;line-height:1.6">${c.objectives.map(o => `<li>${o.text}</li>`).join('')}</ul>
      <div class="info-box"><b>${t('Advisor:')}</b> ${c.hint}</div>
      <div class="actions"><button class="btn" data-act="campaign-back">${t('Back')}</button><button class="btn primary" data-act="campaign-start" data-id="${c.id}">${t('Begin Chapter')}</button></div>`);
  }

  // ============================================================ MULTIPLAYER
  showMultiplayer() {
    const st = this.app.net;
    const members = (st.lobby && st.lobby.members) || [];
    const lobbyHtml = st.lobby ? this.lobbyHtml(st.lobby) : `<div class="hint">${t('No lobby yet. Create a room or join one with a room code. To test in one browser, open this game in two tabs and use the same room code with “This browser (tabs)”.')}</div>`;
    const chat = this.chatLines.slice(-12).map(l => `<div class="small">${l}</div>`).join('') || `<div class="hint">${t('No messages yet.')}</div>`;
    this.overlay(`<div class="screen">${this.head(t('Multiplayer'), t('Host or join a match. The host runs the battle and sends updates to every player.'), 'back-main')}
      <div class="cols">
        <div class="panel-box">
          <div class="form-row"><label>${t('Your name')}</label><input type="text" id="mpName" maxlength="16" value="${(this.app.settings.lastName || t('Sovereign'))}"></div>
          <div class="form-row"><label>${t('Room code')}</label><input type="text" id="mpRoom" maxlength="20" value="caldrith"></div>
          <div class="form-row"><label>${t('Connection')}</label><select id="mpMode"><option value="local">${t('This browser (tabs on one computer)')}</option><option value="ws">${t('Online server (WebSocket)')}</option></select></div>
          <div class="form-row"><label>${t('Server address')}</label><input type="text" id="mpUrl" placeholder="${t('Automatic (this site)')}"></div>
          <div class="form-row wide"><div class="chk-row"><label><input type="checkbox" id="mpSpectate"> ${t('Join as spectator')}</label></div></div>
          <div class="actions" style="justify-content:flex-start">
            <button class="btn primary" data-act="mp-create">${t('Create Room (Host)')}</button>
            <button class="btn" data-act="mp-join">${t('Join Room')}</button>
            <button class="btn danger" data-act="mp-leave">${t('Disconnect')}</button>
          </div>
          <div id="mpStatus" class="info-box" style="margin-top:10px">${t('Not connected.')}</div>
          <div class="hint" style="margin-top:8px">${t('Online play needs the game server (<code>node tools/server.mjs</code>). If this page was opened from that server, the address is filled in automatically.')}</div>
        </div>
        <div class="panel-box">
          <h3 style="margin:0 0 6px;color:var(--gold2);font-family:Georgia,serif">${t('Lobby')}</h3>
          <div id="mpLobby">${lobbyHtml}</div>
          <h4 style="color:var(--gold);margin:10px 0 4px">${t('Chat')}</h4>
          <div id="mpChat" style="max-height:110px;overflow-y:auto;background:rgba(0,0,0,.25);border:1px solid var(--line);border-radius:6px;padding:6px 8px;margin-bottom:6px">${chat}</div>
          <div class="form-row"><input type="text" id="mpChatInput" maxlength="200" placeholder="${t('Write a message…')}"><button class="btn small" data-act="mp-send-chat">${t('Send')}</button></div>
        </div>
      </div>
      <div class="panel-box" style="margin-top:12px"><div class="hint">${t('The host uses the same match settings as Single Player. Open the host’s match configuration below, then press “Start Multiplayer Match”.')}</div>
        <div class="actions" style="justify-content:flex-start"><button class="btn small" data-act="mp-settings">${ic('cog')} ${t('Match Configuration (host)')}</button><button class="btn primary" data-act="mp-start">${ic('play')} ${t('Start Multiplayer Match (host)')}</button></div></div>
    </div>`);
    void members;
  }
  lobbyHtml(lobby) {
    const rows = lobby.members.map((m, i) => `<tr><td>${i + 1}</td><td>${m.name}${m.id === lobby.hostId ? ' ' + ic('crown') : ''}</td><td>${m.spectator ? t('Spectator') : t('Player {n}', { n: lobby.members.filter((x, k) => k <= i && !x.spectator).length })}</td></tr>`).join('');
    const mapN = (MAP_TYPES.find(m => m.id === lobby.cfg.mapType) || {}).name || lobby.cfg.mapType;
    const sizeN = (MAP_SIZES.find(s => s.id === lobby.cfg.mapSize) || {}).name || lobby.cfg.mapSize;
    return `<table class="stat-table"><thead><tr><th>#</th><th>${t('Member')}</th><th>${t('Role')}</th></tr></thead><tbody>${rows || `<tr><td colspan="3" class="hint">${t('Waiting for players…')}</td></tr>`}</tbody></table>
      <div class="hint" style="margin-top:6px">${t('Room: <b>{room}</b> · {map} · {size} · {players} players', { room: lobby.room, map: mapN, size: sizeN, players: lobby.cfg.players })}</div>`;
  }
  refreshLobby() {
    const el = document.getElementById('mpLobby'); if (el && this.app.net.lobby) el.innerHTML = this.lobbyHtml(this.app.net.lobby);
    const cs = document.getElementById('mpChat'); if (cs) cs.innerHTML = this.chatLines.slice(-12).map(l => `<div class="small">${l}</div>`).join('') || `<div class="hint">${t('No messages yet.')}</div>`;
  }
  setMpStatus(text, ok = true) { const el = document.getElementById('mpStatus'); if (el) { el.textContent = text; el.style.borderColor = ok ? 'var(--line)' : 'var(--bad)'; } }

  // ============================================================ LOAD / SAVES
  showLoad() {
    const saves = this.app.main.listSaves();
    const rows = saves.map(s => `<div class="save-item ${s.empty ? 'empty' : ''}"><div class="si"><b>${s.title}</b><div class="sm">${s.meta}</div></div>
      <div class="two-btns">${s.empty ? '' : `<button class="btn small primary" data-act="load-slot" data-slot="${s.slot}">${t('Load')}</button>`}<button class="btn small danger" data-act="delete-slot" data-slot="${s.slot}">${t('Delete')}</button></div></div>`).join('');
    const body = `<div class="save-list">${rows}</div><div class="hint" style="margin-top:8px">${t('Saves keep the whole world: units, buildings, resources, research, diplomacy, fog of war, AI plans and time.')}</div>`;
    if (this.app.screen === 'menu' && !this.app.g) {
      this.overlay(`<div class="screen">${this.head(t('Load Game'), t('Choose a saved campaign'), 'back-main')}<div class="panel-box save-dossier"><h3 style="margin-top:0">${t('Saved Games')}</h3>${body}</div></div>`);
    } else {
      this.modal(`<h3>${t('Load Game')}</h3>${body}<div class="actions"><button class="btn" data-act="modal-close">${t('Close')}</button></div>`);
    }
  }

  // ============================================================ TECH TREE
  showTechTree() {
    const cats = [['economy', t('Economy')], ['military', t('Military')], ['defense', t('Defense')], ['civilization', t('Civilization & Unique Technologies')]];
    const cell = (tech) => {
      const req = tech.req && tech.req.length ? `<div class="td">${t('Needs: {list}', { list: tech.req.map(r => TECH_BY_ID[r] ? TECH_BY_ID[r].name : r).join(', ') })}</div>` : '';
      const civ = tech.civ ? `<div class="tc">${ic(CIV_BY_ID[tech.civ].banner)} ${t('{civ} only', { civ: CIV_BY_ID[tech.civ].name })}</div>` : '';
      return `<div class="tech-card"><div class="tn">${ic(tech.icon || 'research')} ${tech.name}</div><div class="td">${tech.desc}</div>${civ}
        <div class="tc">${costHtml(tech.cost)} · ${tech.time}s</div><div class="td">${t('At: {building} · {age}', { building: BUILDINGS[tech.at] ? BUILDINGS[tech.at].name : tech.at, age: AGES[tech.age].short })}</div>${req}</div>`;
    };
    const rows = cats.map(([cat, label]) => {
      const head = `<div style="display:grid;grid-template-columns:120px repeat(4,minmax(175px,1fr));gap:8px;margin-top:6px"><div></div>${AGES.map(a => `<div style="text-align:center;color:var(--dim);font-size:11.5px">${a.short}</div>`).join('')}</div>`;
      const body = AGES.map((a, ai) => {
        const list = TECHS.filter(x => x.cat === cat && x.age === ai);
        return `<div class="tech-cell">${list.map(cell).join('') || '<div class="hint">—</div>'}</div>`;
      }).join('');
      return `<div class="tech-cat-head">${label}</div>${head}<div class="tech-age-row"><div class="tech-age-label">${label}</div>${body}</div>`;
    }).join('');
    this.overlay(`<div class="screen">${this.head(t('Technology Tree'), t('Every technology, its cost, building, age and prerequisites'), 'back-main')}
      <div class="panel-box tech-wrap">${rows}</div></div>`);
  }

  // ============================================================ CIVILIZATIONS
  showCivs() {
    const cards = CIVS.map(c => {
      const uq = UNITS[c.uniqueUnit], ut = TECH_BY_ID[c.uniqueTech];
      const bonus = modsSummary(c).map(b => `<li>${b}</li>`).join('');
      return `<div class="civ-card"><h3>${ic(c.banner)} ${c.name}</h3><div class="arch">${t('{arch} civilization', { arch: c.archetype })}</div>
        <p>${c.desc}</p><ul style="margin:0 0 8px 17px;padding:0;font-size:12px;color:#e7d9bd;line-height:1.45">${bonus}</ul>
        <div class="uni">${t('Unique unit:')} <b>${ic(uq.icon)} ${uq.name}</b> (${t(uq.cls)}, ${t('Age {age}', { age: ['I', 'II', 'III', 'IV'][uq.age] })}) — ${uq.desc}</div>
        <div class="uni" style="margin-top:4px">${t('Unique tech:')} <b>${ic(ut.icon || 'research')} ${ut.name}</b> — ${ut.desc}</div>
        ${c.doctrineTech && TECH_BY_ID[c.doctrineTech] ? `<div class="uni" style="margin-top:4px">${t('Doctrine tech:')} <b>${ic(TECH_BY_ID[c.doctrineTech].icon || 'research')} ${TECH_BY_ID[c.doctrineTech].name}</b> — ${TECH_BY_ID[c.doctrineTech].desc}</div>` : ''}</div>`;
    }).join('');
    this.overlay(`<div class="screen">${this.head(t('Civilization Overview'), t('Eight original realms, each with its own strengths'), 'back-main')}
      <div class="civ-grid">${cards}</div></div>`);
  }

  // ============================================================ STATISTICS
  showStats() {
    let prof = {};
    try { prof = JSON.parse(localStorage.getItem('ec_profile') || '{}'); } catch (e) { prof = {}; }
    const last = this.app.lastStats;
    let lastHtml = `<div class="hint">${t('No match finished in this session yet.')}</div>`;
    if (last) {
      const rows = last.players.map(p => `<tr class="${p.id === last.pid ? 'me' : ''}"><td>${p.name}</td><td>${p.civ}</td><td>${AGES[p.age].short}</td><td>${Math.round(p.stats.gatheredTotal)}</td><td>${p.stats.trained}</td><td>${p.stats.killed}</td><td>${p.stats.razed}</td><td>${p.stats.lost}</td><td>${p.stats.built}</td><td>${p.stats.research}</td></tr>`).join('');
      const lt = Array.isArray(last.timeline) ? last.timeline : [];
      const chart = lt.length >= 2 ? `<div class="hint" style="margin-top:8px"><b>${t('Battle timeline')}</b> — ${t('Resources gathered over time for each realm.')}</div><div class="hint" style="display:flex;flex-wrap:wrap;gap:10px;margin:4px 0">${last.players.map(p => `<span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${(PLAYER_COLORS[p.id % PLAYER_COLORS.length] || {}).main || '#e8b84a'};margin-right:4px"></i>${escapeHtml(p.name)}</span>`).join('')}</div><canvas id="statsChart" width="760" height="170" style="width:100%;height:auto;display:block;border:1px solid var(--line);border-radius:4px"></canvas>` : '';
      lastHtml = `<div class="hint">${t('Map: {map} · Duration {time} · Winner: {winner} ({reason})', { map: last.mapName || last.mapType, time: fmtTime(last.time), winner: last.winnerName || '—', reason: last.reason || '—' })}</div>
        <table class="stat-table" style="margin-top:6px"><thead><tr><th>${t('Player')}</th><th>${t('Civ')}</th><th>${t('Age')}</th><th>${t('Gathered')}</th><th>${t('Trained')}</th><th>${t('Kills')}</th><th>${t('Razed')}</th><th>${t('Lost')}</th><th>${t('Built')}</th><th>${t('Techs')}</th></tr></thead><tbody>${rows}</tbody></table>${chart}`;
    }
    const profCards = `<div class="victory-stats">
      <div class="vs-card"><div class="v">${prof.games || 0}</div><div class="l">${t('Matches played')}</div></div>
      <div class="vs-card"><div class="v">${prof.wins || 0}</div><div class="l">${t('Victories')}</div></div>
      <div class="vs-card"><div class="v">${prof.losses || 0}</div><div class="l">${t('Defeats')}</div></div>
      <div class="vs-card"><div class="v">${Object.keys(loadCampaignProgress()).length} / ${CAMPAIGNS.length}</div><div class="l">${t('Campaign chapters')}</div></div>
    </div>`;
    const saves = this.app.main.listSaves();
    const saveRows = saves.map(s => `<tr><td>${s.title}</td><td>${s.meta}</td><td><button class="btn small primary" data-act="load-slot" data-slot="${s.slot}">${t('Load')}</button> <button class="btn small danger" data-act="delete-slot" data-slot="${s.slot}">${t('Delete')}</button></td></tr>`).join('');
    this.overlay(`<div class="screen">${this.head(t('Statistics'), t('Career record, last battle and saved games'), 'back-main')}
      <div class="panel-box" style="margin-bottom:12px"><h3 style="margin:0 0 6px;color:var(--gold2);font-family:Georgia,serif">${t('Career')}</h3>${profCards}</div>
      <div class="panel-box" style="margin-bottom:12px"><h3 style="margin:0 0 6px;color:var(--gold2);font-family:Georgia,serif">${t('Last Match')}</h3>${lastHtml}</div>
      <div class="panel-box"><h3 style="margin:0 0 6px;color:var(--gold2);font-family:Georgia,serif">${t('Saved Games')}</h3>
        ${saveRows ? `<table class="stat-table"><thead><tr><th>${t('Slot')}</th><th>${t('Details')}</th><th>${t('Actions')}</th></tr></thead><tbody>${saveRows}</tbody></table>` : `<div class="hint">${t('No saved games yet. Use the menu inside a match to save.')}</div>`}</div></div>`);
    if (last && Array.isArray(last.timeline) && last.timeline.length >= 2) this.drawTimeline('statsChart', last.timeline, last.players.map(p => (PLAYER_COLORS[p.id % PLAYER_COLORS.length] || {}).main || '#e8b84a'));
  }

  // ============================================================ SETTINGS
  showSettings(backToPause = false) {
    const s = this.app.settings;
    const keyRows = Object.keys(DEFAULT_KEYS).map(k => `<div class="key-row"><span>${t(KEY_LABELS[k])}</span><button class="key-btn ${this.bindingKey === k ? 'listening' : ''}" data-act="key-bind" data-key="${k}">${this.bindingKey === k ? t('Press a key…') : KEYNAME(s.keys[k])}</button></div>`).join('');
    const langOpts = LANGS.map(l => `<option value="${l.id}" ${s.lang === l.id ? 'selected' : ''}>${l.name}</option>`).join('');
    this.overlay(`<div class="screen">${this.head(t('Settings'), t('Audio, camera and controls'), backToPause ? 'pause-back' : 'back-main')}
      <div class="cols">
        <div class="panel-box">
          <h3 style="margin:0 0 8px;color:var(--gold2);font-family:Georgia,serif">${t('Audio')}</h3>
          <div class="form-row"><label>${t('Sound enabled')}</label><input type="checkbox" id="stSound" ${s.sound ? 'checked' : ''}></div>
          <div class="form-row"><label>${t('Master volume')}</label><input type="range" id="stVol" min="0" max="1" step="0.05" value="${s.vol}"><span id="stVolV" class="small">${Math.round(s.vol * 100)}%</span></div>
          <div class="form-row"><label>${t('Music volume')}</label><input type="range" id="stMusic" min="0" max="1" step="0.05" value="${s.music}"><span id="stMusicV" class="small">${Math.round(s.music * 100)}%</span></div>
          <div class="form-row"><label>${t('Ambient volume')}</label><input type="range" id="stAmb" min="0" max="1" step="0.05" value="${s.amb}"><span id="stAmbV" class="small">${Math.round(s.amb * 100)}%</span></div>
          <div class="form-row"><label>${t('Test sound')}</label><button class="btn small" data-act="st-test-sound">${ic('play')} ${t('Play a sound')}</button></div>
          <h3 style="margin:14px 0 8px;color:var(--gold2);font-family:Georgia,serif">${t('Language')}</h3>
          <div class="form-row"><label>${t('Language')}</label><select id="stLang">${langOpts}</select></div>
          <h3 style="margin:14px 0 8px;color:var(--gold2);font-family:Georgia,serif">${t('Display & Game')}</h3>
          <div class="form-row"><label>${t('Edge scrolling')}</label><input type="checkbox" id="stEdge" ${s.edgeScroll ? 'checked' : ''}></div>
          <div class="form-row"><label>${t('Day / night light')}</label><input type="checkbox" id="stDay" ${s.dayNight ? 'checked' : ''}></div>
          <div class="form-row"><label>${t('Automatic saving')}</label><input type="checkbox" id="stAuto" ${s.autosave ? 'checked' : ''}></div>
          <div class="form-row"><label>${t('Fullscreen')}</label><button class="btn small" data-act="st-fullscreen">${ic('fullscreen')} ${t('Toggle fullscreen ({key})', { key: KEYNAME(s.keys.fullscreen) })}</button></div>
        </div>
        <div class="panel-box"><h3 style="margin:0 0 8px;color:var(--gold2);font-family:Georgia,serif">${t('Keyboard Controls')}</h3>
          <div class="hint" style="margin-bottom:6px">${t('Click a key button, then press the new key. Camera: W A S D or arrow keys, mouse wheel = zoom, middle mouse = drag map. Group hotkeys: Ctrl+1…9 saves a group, 1…9 selects it. Note: A, S, W and D move the camera, so attack-move and stop use Q and X.')}</div>
          ${keyRows}
          <div class="hint" style="margin-top:6px">${t('Town Bell: {bell}. Idle soldier: {mil}. Hold Alt and click the minimap to send a map ping to all players.', { bell: KEYNAME(s.keys.bell), mil: KEYNAME(s.keys.idleMilitary) })}</div>
          <div class="actions"><button class="btn small" data-act="key-reset">${t('Reset to defaults')}</button></div>
          <h3 style="margin:14px 0 8px;color:var(--gold2);font-family:Georgia,serif">${t('Touch Controls')}</h3>
          <div class="hint">${t('Drag with one finger to move the camera. Tap a unit or building to select it. Tap the map to move, gather, build or attack with your selected units. Pinch with two fingers to zoom. Tap the minimap to jump there. Use the buttons to open the build menu and commands.')}</div>
          <div class="form-row"><label>${t('Touch controls')}</label><select id="stTouch"><option value="auto" ${s.touch !== 'on' && s.touch !== 'off' ? 'selected' : ''}>${t('Automatic')}</option><option value="on" ${s.touch === 'on' ? 'selected' : ''}>${t('Always on')}</option><option value="off" ${s.touch === 'off' ? 'selected' : ''}>${t('Off')}</option></select></div>
        </div>
      </div>
      <div class="actions"><button class="btn primary" data-act="settings-done">${t('Done')}</button></div>
    </div>`, this.app.screen === 'game');
    const S = (id) => document.getElementById(id);
    const ch = () => { this.app.main.setSettings({ sound: S('stSound').checked, vol: Number(S('stVol').value), music: Number(S('stMusic').value), amb: Number(S('stAmb').value), edgeScroll: S('stEdge').checked, dayNight: S('stDay').checked, autosave: S('stAuto').checked, touch: S('stTouch').value }); S('stVolV').textContent = Math.round(Number(S('stVol').value) * 100) + '%'; S('stMusicV').textContent = Math.round(Number(S('stMusic').value) * 100) + '%'; S('stAmbV').textContent = Math.round(Number(S('stAmb').value) * 100) + '%'; };
    for (const id of ['stSound', 'stEdge', 'stDay', 'stAuto', 'stTouch']) S(id).addEventListener('change', ch);
    for (const id of ['stVol', 'stMusic', 'stAmb']) S(id).addEventListener('input', ch);
    S('stLang').addEventListener('change', () => {
      const lang = S('stLang').value;
      this.app.main.setSettings({ lang });
      this.applyStaticText();
      this.showSettings(backToPause);
      this.app.ui.lastSig = '';
    });
  }

  // ============================================================ PAUSE / VICTORY
  showPause() {
    const a = this.app;
    this.overlay(`<div class="screen" style="width:min(560px,94vw)">
      <div class="panel-box" style="text-align:center">
        <h2 style="font-family:Georgia,serif;color:var(--gold2);margin:0 0 4px">${a.mode === 'editor' ? t('Scenario Editor') : t('Game Paused')}</h2>
        <div class="hint" style="margin-bottom:12px">${a.mode === 'editor' ? t('The simulation is stopped while you edit the map.') : `${a.mapName || ''} · ${fmtTime(a.g.time)}`}</div>
        <div style="display:flex;flex-direction:column;gap:8px">
          <button class="btn primary" data-act="pause-resume">${ic('play')} ${t('Resume')}</button>
          ${a.mode === 'game' ? `<button class="btn" data-act="pause-save">${ic('save')} ${t('Save Game')}</button><button class="btn" data-act="pause-load">${ic('load')} ${t('Load Game')}</button>` : ''}
          <button class="btn" data-act="pause-settings">${ic('cog')} ${t('Settings')}</button>
          ${a.mode === 'game' ? `<button class="btn danger" data-act="pause-quit">${ic('quit')} ${t('Quit to Main Menu')}</button>` : `<button class="btn danger" data-act="pause-quit">${t('Back to Main Menu')}</button>`}
        </div>
      </div></div>`, true);
  }
  showVictory() {
    const a = this.app, g = a.g;
    if (!g || !g.winner) return;
    const won = g.winner.allies.includes(a.pid);
    const reason = victoryReason(g.winner.reason);
    const rows = g.players.map(p => `<tr class="${p.id === a.pid ? 'me' : ''}"><td>${p.name}</td><td>${CIV_BY_ID[p.civ].name}</td><td>${AGES[p.age].short}</td><td>${Math.round(p.stats.gatheredTotal)}</td><td>${p.stats.trained}</td><td>${p.stats.killed}</td><td>${p.stats.razed}</td><td>${p.stats.lost}</td></tr>`).join('');
    const tl = Array.isArray(g.timeline) ? g.timeline : [];
    const tlHtml = tl.length >= 2 ? `<div class="panel-box" style="margin:10px 0"><h3 style="margin:0 0 4px;color:var(--gold2);font-family:Georgia,serif">${t('Battle timeline')}</h3><div class="hint">${t('Resources gathered over time for each realm.')}</div><div class="hint" style="display:flex;flex-wrap:wrap;gap:10px;margin:5px 0 2px">${g.players.map(p => `<span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${p.color.main};margin-right:4px"></i>${escapeHtml(p.name)}</span>`).join('')}</div><canvas id="victoryChart" width="760" height="180" style="width:100%;height:auto;display:block;border:1px solid var(--line);border-radius:4px;margin-top:4px"></canvas></div>` : '';
    this.overlay(`<div class="screen" style="width:min(860px,96vw)"><div class="panel-box">
      <div class="title-block" style="margin-top:0"><h1 style="font-size:34px">${g.winner.reason === 'draw' ? t('Draw') : won ? t('Victory!') : t('Defeat')}</h1>
      <div class="tag">${reason} · ${fmtTime(g.time)}</div></div>
      <div class="victory-stats">
        <div class="vs-card"><div class="v">${Math.round(g.players[a.pid].stats.gatheredTotal)}</div><div class="l">${t('Resources gathered')}</div></div>
        <div class="vs-card"><div class="v">${g.players[a.pid].stats.killed}</div><div class="l">${t('Enemies defeated')}</div></div>
        <div class="vs-card"><div class="v">${g.players[a.pid].stats.razed}</div><div class="l">${t('Buildings razed')}</div></div>
        <div class="vs-card"><div class="v">${g.players[a.pid].stats.built}</div><div class="l">${t('Buildings built')}</div></div>
      </div>
      ${tlHtml}
      <table class="stat-table"><thead><tr><th>${t('Player')}</th><th>${t('Civilization')}</th><th>${t('Age')}</th><th>${t('Gathered')}</th><th>${t('Trained')}</th><th>${t('Kills')}</th><th>${t('Razed')}</th><th>${t('Lost')}</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="actions"><button class="btn" data-act="victory-menu">${t('Main Menu')}</button><button class="btn primary" data-act="victory-continue">${t('Continue Playing')}</button></div>
    </div></div>`, true);
    if (tl.length >= 2) this.drawTimeline('victoryChart', tl, g.players.map(p => p.color.main));
  }
  // Line chart for the battle timeline: index 0 of every player row is the total resources gathered.
  drawTimeline(canvasId, timeline, colors) {
    const cv = document.getElementById(canvasId); if (!cv || !timeline || timeline.length < 2) return;
    const ctx = cv.getContext && cv.getContext('2d'); if (!ctx) return;
    const w = cv.width, h = cv.height;
    ctx.fillStyle = '#1b1610'; ctx.fillRect(0, 0, w, h);
    const padL = 56, padR = 16, padT = 14, padB = 24;
    const t0 = timeline[0].t, t1 = Math.max(timeline[timeline.length - 1].t, t0 + 1);
    let max = 1; for (const s of timeline) for (const p of (s.p || [])) max = Math.max(max, (p && p[0]) || 0);
    const step = max > 8000 ? 2000 : max > 4000 ? 1000 : max > 1000 ? 500 : 100; max = Math.ceil(max / step) * step || step;
    ctx.strokeStyle = 'rgba(217,179,95,0.2)'; ctx.lineWidth = 1; ctx.font = '11px Georgia'; ctx.fillStyle = '#c9b98f';
    for (let i = 0; i <= 4; i++) {
      const y = padT + (h - padT - padB) * i / 4; ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
      ctx.textAlign = 'right'; ctx.fillText(String(Math.round(max * (1 - i / 4))), padL - 6, y + 4);
    }
    const fmtT = (v) => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`;
    ctx.textAlign = 'left'; ctx.fillText(fmtT(t0), padL, h - 7);
    ctx.textAlign = 'right'; ctx.fillText(fmtT(t1), w - padR, h - 7); ctx.textAlign = 'left';
    (timeline[0].p || []).forEach((_, idx) => {
      ctx.strokeStyle = colors[idx] || '#e8b84a'; ctx.lineWidth = 2.2; ctx.beginPath();
      timeline.forEach((s, i) => {
        const x = padL + ((s.t - t0) / (t1 - t0)) * (w - padL - padR);
        const y = padT + (1 - (((s.p[idx] || [])[0] || 0) / max)) * (h - padT - padB);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });
  }
  showCampaignResult(won, c) {
    const a = this.app, g = a.g;
    this.overlay(`<div class="screen" style="width:min(620px,94vw)"><div class="panel-box" style="text-align:center">
      <div class="title-block" style="margin-top:0"><h1 style="font-size:32px">${won ? t('Chapter Complete') : t('Defeat')}</h1><div class="tag">${c.chapter} — ${c.title}</div></div>
      <p style="color:#e7d9bd">${won ? t('The realm remembers your name. The next chapter now awaits.') : t('The banner has fallen. Gather your strength and try again.')}</p>
      <div class="hint">${t('Time: {time} · Resources gathered: {gathered} · Enemies defeated: {killed}', { time: fmtTime(g.time), gathered: Math.round(g.players[0].stats.gatheredTotal), killed: g.players[0].stats.killed })}</div>
      <div class="actions" style="justify-content:center"><button class="btn" data-act="victory-menu">${t('Campaign List')}</button><button class="btn primary" data-act="pause-resume">${t('Continue Looking')}</button></div>
    </div></div>`, true);
  }

  // ============================================================ HUD
  bindHud() {
    const a = this.app;
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = (e) => { a.main.audio.play('click'); fn(e); }; };
    on('btnIdle', () => a.main.selectIdle());
    on('btnAuto', () => a.main.toggleAutoAssign());
    on('btnScout', () => a.main.toggleAutoScout());
    on('btnSpeed', () => a.main.cycleSpeed());
    on('btnPause', () => a.main.togglePause());
    on('btnMenu', () => a.main.openPause());
    on('mmHome', () => a.main.centerHome());
    on('mmIdle', () => a.main.selectIdle());
    on('mmDiplo', () => this.showDiplomacy());
    const tog = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = (ev) => { ev.preventDefault(); a.main.audio.init(); a.main.audio.play('click'); fn(ev); }; };
    tog('tbAdd', () => { a.touch.add = !a.touch.add; const el = document.getElementById('tbAdd'); if (el) el.classList.toggle('on', !!a.touch.add); this.lastSig = ''; });
    tog('tbCancel', () => a.main.onCancel());
    tog('tbInfo', () => { document.body.classList.toggle('show-info'); const el = document.getElementById('tbInfo'); if (el) el.classList.toggle('on', document.body.classList.contains('show-info')); });
    tog('tbFull', () => a.main.toggleFullscreen());
    this.ensureHoverCard();
  }
  ensureHoverCard() {
    if (typeof document === 'undefined' || !document.body) return this.hoverCardEl || null;
    let el = document.getElementById('hoverCard');
    if (!el) { el = document.createElement('div'); el.id = 'hoverCard'; el.className = 'hover-card hidden'; el.setAttribute('aria-hidden', 'true'); document.body.appendChild(el); }
    this.hoverCardEl = el; return el;
  }
  hideHoverCard() {
    const el = this.hoverCardEl || (typeof document !== 'undefined' ? document.getElementById('hoverCard') : null);
    if (el) { if (!el.classList.contains('hidden')) el.classList.add('hidden'); if (el.innerHTML) el.innerHTML = ''; el.setAttribute('aria-hidden', 'true'); }
    this._hoverSig = '';
  }
  // Small status card beside the cursor for the hovered unit or building. It never enters the simulation state.
  updateHoverCard(app) {
    if (!app || app.screen !== 'game' || !app.g || !app.g.players || !app.g.players[app.pid]) { this.hideHoverCard(); return; }
    const modalEl = document.getElementById('modal'), overlayEl = document.getElementById('overlay'), hudEl = document.getElementById('hud');
    const blocked = (modalEl && !modalEl.classList.contains('hidden')) || (overlayEl && !overlayEl.classList.contains('hidden'))
      || (hudEl && hudEl.classList.contains('hidden')) || (app.input && app.input.mouse && app.input.mouse.overUi) || app.paused || app.endShown;
    const model = !blocked && app.hover ? hoverStatusModel(app.g, app.hover, app.pid) : null;
    const el = this.ensureHoverCard(); if (!el) return;
    if (!model) { this.hideHoverCard(); return; }
    const sig = `${model.kind}|${model.id}|${model.hp}|${model.hpPct}|${model.statusText}|${model.extra}|${model.stance}|${model.ownerName}|${model.relation}`;
    if (sig !== this._hoverSig) {
      this._hoverSig = sig;
      el.innerHTML = `<div class="hc-head">${ic(model.icon || (model.kind === 'building' ? 'build' : 'war'))}<b>${escapeHtml(model.name)}</b><span class="hc-owner">${escapeHtml(model.ownerName)} · ${escapeHtml(model.relation)}</span></div>
        <div class="hc-hp"><span>${t('Health:')} <b>${model.hp} / ${model.maxHp}</b></span><div class="hpbar ${model.hpPct < 35 ? 'bad' : model.hpPct < 65 ? 'warn' : ''}"><i style="width:${model.hpPct}%"></i></div></div>
        ${model.statusText ? `<div class="hc-status">${model.kind === 'unit' ? `<b>${t('Task:')}</b> ` : ''}${escapeHtml(model.statusText)}</div>` : ''}
        ${model.stance ? `<div class="hc-status">${escapeHtml(model.stance)}</div>` : ''}
        ${model.extra ? `<div class="hc-extra">${escapeHtml(model.extra)}</div>` : ''}`;
    }
    const m = app.input && app.input.mouse ? app.input.mouse : null; if (!m) return;
    const cw = (typeof window !== 'undefined' && window.innerWidth) || 1280, ch = (typeof window !== 'undefined' && window.innerHeight) || 720;
    el.style.left = Math.max(8, Math.min(cw - 252, m.x + 18)) + 'px';
    el.style.top = Math.max(8, Math.min(ch - 120, m.y + 18)) + 'px';
    el.classList.remove('hidden'); el.setAttribute('aria-hidden', 'false');
  }
  // Update the static button labels and titles (index.html) to the active language and touch mode.
  applyStaticText() {
    const S = (id) => document.getElementById(id);
    const set = (id, text, title) => { const el = S(id); if (!el) return; if (text != null) el.textContent = text; if (title != null) el.title = title; };
    set('btnMenu', t('Menu'), t('Game menu (Esc)'));
    set('btnIdle', null, t('Select an idle villager (.)'));
    set('btnAuto', null, t('Toggle automatic worker assignment for idle villagers'));
    set('btnScout', null, t('Auto-scout: an idle scout explores the map automatically'));
    set('btnSpeed', null, t('Game speed (Pause = P, +/- = speed)'));
    set('btnPause', null, t('Pause / resume (P)'));
    set('mmHome', t('Home'), t('Go to Town Center (H)'));
    set('mmIdle', t('Idle'), t('Next idle villager (.)'));
    set('mmDiplo', t('Diplomacy'), t('Diplomacy'));
    set('tbAdd', null, t('Add to selection'));
    set('tbCancel', null, t('Cancel'));
    set('tbInfo', null, t('Show or hide the information panels'));
    set('tbFull', null, t('Toggle fullscreen'));
    set('bootText', t('Forging the world…'));
    set('touchHint', t('Tap the map to give orders. Drag to move the camera. Pinch to zoom.'));
    set('rotateText', t('Turn your phone sideways for a wider view.'));
    const addBtn = S('tbAdd'); if (addBtn) addBtn.title = t('Add to selection');
    document.title = BRAND_TITLE;
    const add = S('tbAdd'); if (add) add.classList.toggle('on', !!(this.app && this.app.touch && this.app.touch.add));
    this.lastSig = '';
    if (this.app && this.app.g) this.updateHud();
  }
  isTouchUI() { const m = this.app && (this.app.main || this.app); return !!(m && m.touchOn && m.touchOn()); }
  costLine(cost, extra) { return t('Cost: {list}', { list: RES_IDS.filter(r => cost[r]).map(r => `${cost[r]} ${resName(r)}`).join(', ') + (extra ? ' · ' + extra : '') }); }
  rangeText(range) { return range > 0 ? t('{n} tiles', { n: Math.round(range / 32) }) : t('melee'); }
  unitStats(def) {
    return [t('Health {v}', { v: def.hp }), t('Attack {v}', { v: def.atk + (def.buildingAtk ? ' / ' + t('siege {n}', { n: def.buildingAtk }) : '') }), t('Range {v}', { v: this.rangeText(def.range) }), t('Armour {v}', { v: def.armor.melee + '/' + def.armor.ranged }), t('Speed {v}', { v: def.speed }), t('Vision {v}', { v: def.vision }), t('Pop {v}', { v: def.pop }), t('Train time {v}', { v: def.time + 's' })].join(' · ');
  }
  buildingStats(def) {
    const s = [t('Health {v}', { v: def.hp }), t('Build time {v}', { v: def.time + 's' }), t('Size {a}×{b}', { a: def.size, b: def.size })];
    if (def.attack) s.push(t('Attack {v}', { v: def.attack.atk }), t('Range {v}', { v: this.rangeText(def.attack.range) }));
    if (def.pop) s.push(t('+{n} population', { n: def.pop }));
    if (def.trains) s.push(t('Trains: {list}', { list: def.trains.filter(x => x !== '__unique__').map(x => UNITS[x].name).join(', ') }));
    if (def.dropoff) s.push(t('Drop-off: {list}', { list: def.dropoff.map(x => resName(x)).join(', ') }));
    return s.join(' · ');
  }
  componentTip(o) { return `data-tip-title="${o.title.replace(/"/g, '&quot;')}" data-tip-desc="${(o.desc || '').replace(/"/g, '&quot;')}" data-tip-stats="${(o.stats || '').replace(/"/g, '&quot;')}" data-tip-cost="${(o.cost || '').replace(/"/g, '&quot;')}"`; }
  unitTipHtml(u, pid, g) {
    const def = UNITS[u.type], cost = g.unitCost(pid, u.type);
    return this.componentTip({ title: def.name, desc: def.desc, stats: this.unitStats(def), cost: this.costLine(cost, AGES[def.age].short) });
  }
  buildingTipHtml(btype, pid, g) {
    const def = BUILDINGS[btype], cost = g.buildingCost(pid, btype);
    return this.componentTip({ title: def.name, desc: def.desc, stats: this.buildingStats(def), cost: this.costLine(cost, AGES[def.age].short) });
  }
  techTipHtml(tc) {
    const req = tc.req && tc.req.length ? ' · ' + t('Needs {list}', { list: tc.req.map(r => TECH_BY_ID[r].name).join(', ') }) : '';
    return this.componentTip({ title: tc.name, desc: tc.desc, stats: t('Research time {v}', { v: tc.time + 's' }) + ` · ${AGES[tc.age].short} · ` + t('At {building}', { building: BUILDINGS[tc.at] ? BUILDINGS[tc.at].name : tc.at }) + req, cost: this.costLine(tc.cost) });
  }

  updateHud() {
    const a = this.app, g = a.g; if (!g) return;
    const p = g.players[a.pid]; if (!p) return;
    // top resources
    const rg = document.getElementById('resGroup');
    const inc = a.income || {};
    rg.innerHTML = RESOURCES.map(r => {
      const v = Math.floor(p.resources[r.id]);
      const rate = inc[r.id] || 0;
      return `<div class="res ${v < 20 ? 'low' : ''} ${this.componentTip({ title: r.name, desc: r.desc || t('Current stock of {name}.', { name: r.name }), stats: t('Income: {rate} per minute', { rate: rate.toFixed(0) }) })}">${ic(r.icon)}<span class="val">${v}</span><span class="rate">${rate >= 0 ? '+' : ''}${rate.toFixed(0)}/m</span></div>`;
    }).join('');
    document.getElementById('ageBadge').textContent = AGES[p.age].name + (g.cfg.mode === 'regicide' ? ' · ' + t('Regicide') : '');
    document.getElementById('timeBadge').textContent = fmtTime(g.time);
    document.getElementById('popBadge').innerHTML = `${ic('pop')} ${p.popUsed + p.popQueued} / ${p.popCap}`;
    document.getElementById('timeBadge').title = t('Map: {map} · Seed {seed}', { map: g.mapName, seed: g.seed });
    document.getElementById('btnIdle').textContent = t('Idle: {n}', { n: a.idleVillagers });
    const autoBtn = document.getElementById('btnAuto'); autoBtn.textContent = t('Auto: {state}', { state: p.autoAssign ? t('On') : t('Off') }); autoBtn.classList.toggle('on', !!p.autoAssign);
    const scoutBtn = document.getElementById('btnScout'); if (scoutBtn) { scoutBtn.textContent = t('Scout: {state}', { state: p.autoScout ? t('On') : t('Off') }); scoutBtn.classList.toggle('on', !!p.autoScout); }
    document.getElementById('btnSpeed').textContent = a.paused ? t('Paused') : g.speed + '×';
    document.getElementById('btnPause').innerHTML = a.paused ? ic('play') + ' ' + t('Resume') : ic('pause') + ' ' + t('Pause');
    this.updateSel(); this.updateEcon(); this.updateObjectives(); this.updateCmd();
  }
  updateObjectives() {
    const a = this.app, g = a.g; const el = document.getElementById('objectives');
    const c = g.cfg.campaignId ? CAMPAIGN_BY_ID[g.cfg.campaignId] : null;
    const sc = a.scenario;
    const list = c ? c.objectives : (sc ? sc.objectives : null);
    const reg = g.cfg.mode === 'regicide';
    if ((!list || !g.campaignState) && !reg) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    if (!list || !g.campaignState) {
      const crowns = g.players.filter(q => !q.defeated && g.units.some(u => u.owner === q.id && u.type === 'sovereign')).length;
      const alive = g.units.some(u => u.owner === a.pid && u.type === 'sovereign');
      el.innerHTML = `<h4>${t('Regicide')}</h4><div class="obj ${alive ? '' : 'done'}"><span class="tick">${alive ? ic('check') : ''}</span><span>${t('Protect your Sovereign. If it falls, your realm falls with it.')}</span></div><div class="obj"><span class="tick"></span><span>${t('Crowns remaining: {n}', { n: crowns })}</span></div>`;
      return;
    }
    el.innerHTML = `<h4>${c ? t('{chapter} · Objectives', { chapter: c.chapter }) : t('Scenario · Objectives')}</h4>` + list.map(o => `<div class="obj ${g.campaignState.done && g.campaignState.done[o.id] ? 'done' : ''}"><span class="tick">${g.campaignState.done && g.campaignState.done[o.id] ? ic('check') : ''}</span><span>${o.text}</span></div>`).join('');
    if (reg) {
      const crowns = g.players.filter(q => !q.defeated && g.units.some(u => u.owner === q.id && u.type === 'sovereign')).length;
      el.innerHTML += `<div class="obj"><span class="tick"></span><span>${t('Crowns remaining: {n}', { n: crowns })}</span></div>`;
    }
  }
  updateSel() {
    const a = this.app, g = a.g; const el = document.getElementById('selPanel');
    const units = a.sel.units.map(id => g.byId.get(id)).filter(u => u && !u.dead && u.kind === 'unit');
    const b = a.sel.bId ? g.byId.get(a.sel.bId) : null;
    if (units.length === 1) {
      const u = units[0], def = UNITS[u.type], own = u.owner === a.pid;
      let extra = '';
      if (u.carry.amount > 1 && u.carry.type) extra += `<span><b>${t('Carrying:')}</b> ${Math.floor(u.carry.amount)} ${resName(u.carry.type)}</span>`;
      if (u.cargo && u.cargo.length) extra += `<span><b>${t('Cargo:')}</b> ${u.cargo.length} / ${def.capacity || 0}</span>`;
      if (own) extra += `<span><b>${t('Task:')}</b> ${this.taskName(u)}</span>`;
      const hpPct = Math.round(100 * u.hp / u.maxHp);
      const rel = own ? t('Your unit') : g.getRel(a.pid, u.owner) === 'war' ? t('Enemy') : t(g.getRel(a.pid, u.owner));
      el.innerHTML = `<div class="title">${ic(def.icon)} ${def.name}</div>
        <div class="sub">${g.players[u.owner].name} · ${rel}</div>
        <div class="hpbar ${hpPct < 35 ? 'bad' : hpPct < 65 ? 'warn' : ''}"><i style="width:${hpPct}%"></i></div>
        <div class="stats"><span><b>${t('Health:')}</b> ${Math.ceil(u.hp)} / ${u.maxHp}</span><span><b>${t('Attack:')}</b> ${u.atk}${u.buildingAtk ? ' / ' + u.buildingAtk : ''}</span>
        <span><b>${t('Armour:')}</b> ${u.armorM} / ${u.armorR}</span><span><b>${t('Range:')}</b> ${u.range > 0 ? (u.range / 32).toFixed(1) : t('melee')}</span>
        <span><b>${t('Speed:')}</b> ${u.speed}</span><span><b>${t('Vision:')}</b> ${u.vision}</span>${own && u.stance ? `<span><b>${t('Stance: {stance}', { stance: stanceLabel(u.stance) })}</b></span>` : ''}${extra}</div>`;
    } else if (units.length > 1) {
      const sum = selectionSummary(units);
      const hint = this.isTouchUI() ? t('Tap the map to move, attack or gather.') : t('Right-click to move, attack or gather. Hotkeys: Q attack-move · X stop · G guard · C stance · V formation');
      const orderLine = sum.orders.slice(0, 4).map(o => `${o.label} ×${o.count}`).join(' · ');
      el.innerHTML = `<div class="title">${ic('war')} ${t('{n} units selected', { n: units.length })}</div>
        <div class="sub">${sum.byType.map(r => `<span class="comp-chip">${ic(r.def.icon || 'war')} ${escapeHtml(r.def.name)} ×${r.count}</span>`).join('')}</div>
        <div class="hpbar ${sum.hpPct < 35 ? 'bad' : sum.hpPct < 65 ? 'warn' : ''}" title="${escapeHtml(t('Combined health'))}"><i style="width:${sum.hpPct}%"></i></div>
        <div class="stats"><span><b>${t('Combined health')}:</b> ${Math.ceil(sum.hp)} / ${Math.ceil(sum.maxHp)}</span><span><b>${t('Formation: {formation}', { formation: formationLabel(a.formation) })}</b></span>${sum.soldiers || sum.villagers ? `<span><b>${t('Army:')}</b> ${sum.soldiers}</span><span><b>${t('Villagers:')}</b> ${sum.villagers}</span>` : ''}${orderLine ? `<span style="grid-column:1/-1"><b>${t('Orders')}:</b> ${escapeHtml(orderLine)}</span>` : ''}</div>
        <div class="small" style="margin-top:5px">${hint}</div>`;
    } else if (b && !b.dead) {
      const def = BUILDINGS[b.type], p = g.players[b.owner], own = b.owner === a.pid;
      const hpPct = Math.round(100 * b.hp / b.maxHp);
      const garBonus = g.garrisonAttackBonus(b);
      let extra = '';
      if (b.type === 'farm') extra += `<span><b>${t('Food left:')}</b> ${Math.max(0, Math.ceil(b.food))}</span>`;
      if (b.type === 'town_center') extra += `<span><b>${t('Sheltered:')}</b> ${(b.cargo || []).length} / ${BALANCE.tcShelter}</span>`;
      if (TOWER_GARRISON_TYPES.has(b.type)) extra += `<span><b>${t('Garrison')}:</b> ${(b.cargo || []).length} / ${g.garrisonCapacity(b.type)}</span>`;
      if (def.pop) extra += `<span><b>${t('Population bonus:')}</b> +${def.pop}</span>`;
      if (!b.done) extra += `<span><b>${t('Building:')}</b> ${Math.round(b.progress * 100)}%</span>`;
      if (own && g.isRallyBuilding(b.type)) extra += `<span><b>${t('Rally:')}</b> ${this.rallyText(g, b)}</span>`;
      const rel = own ? t('Your building') : g.isAlly(a.pid, b.owner) ? t('Ally') : t(g.getRel(a.pid, b.owner));
      const city = b.type === 'town_center' ? this._cityLabel(g, b) : '';
      el.innerHTML = `<div class="title">${ic(def.icon)} ${city || def.name}</div><div class="sub">${city ? def.name + ' · ' : ''}${p.name} · ${rel}</div>
        <div class="hpbar ${own ? '' : 'blue'} ${hpPct < 35 ? 'bad' : ''}"><i style="width:${hpPct}%"></i></div>
        <div class="stats"><span><b>${t('Health:')}</b> ${Math.ceil(b.hp)} / ${b.maxHp}</span>${def.attack ? `<span><b>${t('Attack:')}</b> ${b.atk}${garBonus ? ` (+${garBonus})` : ''} · ${t('Range:')} ${(b.range / 32).toFixed(1)}</span>` : ''}${extra}</div>`;
        if (b.type === 'town_center' && own && b.done && (b.cargo || []).length) el.innerHTML += `<div class="small" style="margin-top:5px">${t('{n} villagers are sheltering in this Town Center.', { n: (b.cargo || []).length })}</div>`;
    } else if (this.isTouchUI()) {
      el.innerHTML = `<h4>${t('Selection')}</h4><div class="hint">${t('Tap one of your units or buildings to select it. Drag with one finger to move the camera. Pinch with two fingers to zoom. Tap the map to give orders.')}<br><br>${t('Use the add button to add units to the selection, and the cancel button to cancel.')}</div>`;
    } else {
      el.innerHTML = `<h4>${t('Selection')}</h4><div class="hint">${t('Left-click a unit or building, or drag a box around your units. Right-click to give orders.')}<br><br><em>H</em> ${t('Town Center')} · <em>B</em> ${t('Build')} · <em>Q</em> ${t('Attack-move')} · <em>X</em> ${t('Stop')} · <em>.</em> ${t('Idle villager')} · <em>,</em> ${t('Idle soldier')} · <em>R</em> ${t('Town Bell')} · <em>Esc</em> ${t('Cancel')}</div>`;
    }
  }
  // City name for a Town Center: the civ's city list in order of founding (matches the banner on the map).
  _cityLabel(g, b) {
    const p = g.players[b.owner]; if (!p) return '';
    const civ = CIV_BY_ID[p.civ]; const names = civ && civ.cities;
    if (!names || !names.length) return '';
    let idx = 0;
    for (const o of g.buildings) if (o.type === 'town_center' && o.owner === b.owner && !o.dead && o.id < b.id) idx++;
    return names[idx % names.length];
  }
  rallyText(g, b) {
    const r = b.rally; if (!r) return t('No rally point');
    if (r.type === 'move') return t('Move to location');
    if (r.type === 'defend') return t('Defend location');
    if (r.type === 'gather') return t('Gather {res}', { res: r.resType ? resName(r.resType) : '' });
    if (r.type === 'guard') {
      const tb = g.byId.get(r.targetId);
      return t('Guard {name}', { name: tb && !tb.dead ? BUILDINGS[tb.type].name : t('building') });
    }
    if (r.type === 'army') {
      const a = g.armyById(r.armyId);
      return t('Join {name}', { name: a ? t('Army {n}', { n: a.num }) : t('a disbanded army') });
    }
    return t('No rally point');
  }
  _rallyCol(a, g, pid, b, touch) {
    const combat = g.canRallyCombat(b.type), gather = g.canRallyGather(b.type);
    const rpMode = a.rallyPick && a.rallyPick.bId === b.id ? a.rallyPick.mode : null;
    const rbtn = (act, data, icon, name, title, desc, on, disabled, count) => `<button class="cbtn ${on ? 'on' : ''} ${disabled ? 'disabled' : ''}" ${disabled ? 'disabled' : ''} data-act="${act}" ${data || ''} ${this.componentTip({ title, desc })}>${ic(icon, 'ci')}<span class="cn">${name}</span>${count ? `<span class="cnt">${count}</span>` : ''}</button>`;
    const modes = [rbtn('rally-mode', 'data-mode="move"', 'war', t('Rally: Move'), t('Move to location'), t('New units move to the chosen spot.'), rpMode === 'move')];
    if (combat) modes.push(rbtn('rally-mode', 'data-mode="defend"', 'guard', t('Rally: Defend'), t('Defend location'), t('New units move to the chosen spot and defend the area around it.'), rpMode === 'defend'));
    if (combat) modes.push(rbtn('rally-mode', 'data-mode="guard"', 'watchtower', t('Rally: Guard'), t('Guard a building'), t('New units move to one of your buildings and guard it.'), rpMode === 'guard'));
    if (gather) modes.push(rbtn('rally-mode', 'data-mode="gather"', 't_knapsack', t('Rally: Gather'), t('Gather resources'), t('New villagers and fishing boats gather the chosen resource.'), rpMode === 'gather'));
    modes.push(rbtn('rally-clear', '', 'cancel', t('Rally: Remove'), t('Remove rally point'), t('New units stay near the building again.'), false, !b.rally));
    const armies = (g.armies || []).filter(x => x.owner === pid);
    const armyBtns = armies.map(x => rbtn('rally-army', `data-army="${x.id}"`, 't_tattered_banner', t('Army {n}', { n: x.num }), t('Join {name}', { name: t('Army {n}', { n: x.num }) }), t('New soldiers move to this army and join it.'), false, !combat, x.units.length)).join('');
    const pickHint = rpMode === 'move' || rpMode === 'defend' ? t('Click the map to place the rally point.') : rpMode === 'guard' ? t('Click one of your own buildings to guard it.') : rpMode === 'gather' ? t('Click a resource, farm or animal to gather.') : '';
    const hint = touch
      ? t('Press a rally button, then tap the map. Tap a resource, own building or soldier to set its order directly.')
      : t('Right-click the map: ground moves there, a resource gathers, your building guards, a soldier in an army joins it. Shift+right-click defends the spot.');
    return `<div class="cmd-col" style="min-width:210px"><h4>${t('Rally Point')}</h4><div class="cmd-grid">${modes.join('')}</div>
      ${armyBtns ? `<div class="hint" style="margin-top:4px">${t('Join army:')}</div><div class="cmd-grid">${armyBtns}</div>` : (combat ? `<div class="hint" style="margin-top:4px">${t('No armies yet. Select soldiers and press Form Army first.')}</div>` : '')}
      <div class="info-box" style="margin-top:4px">${t('Rally:')} <b>${this.rallyText(g, b)}</b>${pickHint ? `<br><span style="color:var(--warn)">${pickHint}</span>` : ''}</div>
      <div class="hint">${hint}</div></div>`;
  }
  taskName(u) { return unitTaskName(u); }
  updateEcon() {
    const a = this.app, g = a.g, pid = a.pid; const el = document.getElementById('econPanel');
    const vs = g.units.filter(u => u.owner === pid && u.type === 'villager' && !u.garrison);
    let idle = 0, build = 0; const c = { food: 0, wood: 0, gold: 0, stone: 0 }; let busy = 0;
    for (const u of vs) {
      const o = u.order || {};
      if (o.type === 'idle') idle++;
      else if (o.type === 'build' || o.type === 'repair') build++;
      else if (o.type === 'gather' && c[u.resType] != null) c[u.resType]++;
      if (o.type !== 'idle' && (u.working || u.path.length || o.type !== 'gather')) busy++;
    }
    const n = Math.max(1, vs.length);
    const total = c.food + c.wood + c.gold + c.stone + build + idle;
    const p = g.players[pid];
    const inc = a.income || {};
    const need = [];
    if (inc.food < 0) need.push('food');
    if (p.resources.wood < 50 && (p.resources.wood + (inc.wood || 0)) < 50) need.push('wood');
    const colors = { food: '#d98a3a', wood: '#a2703c', gold: '#e8c23a', stone: '#9aa3ab' };
    const bar = (res) => `<i style="width:${(c[res] / n * 100).toFixed(1)}%;background:${colors[res]}" title="${res}: ${c[res]}"></i>`;
    const iconOf = (id) => (RESOURCES.find(x => x.id === id) || {}).icon || 'food';
    const row = (id) => `<div class="econ-row"><span class="lbl">${ic(iconOf(id))} ${t(id)}</span><span style="flex:1">${t('{n} workers · {r}/m', { n: c[id], r: (inc[id] || 0).toFixed(0) })}</span></div>`;
    el.innerHTML = `<h4>${t('Economy')}</h4>
      <div class="econ-row"><span class="lbl">${t('Workers')}</span><div class="ebar"><i style="width:${((build + idle) / n * 100).toFixed(1)}%;background:#7a6a4a"></i>${bar('food')}${bar('wood')}${bar('gold')}${bar('stone')}</div><span class="cnt">${t('{n} total', { n: vs.length })}</span></div>
      ${row('food')}${row('wood')}${row('gold')}${row('stone')}
      <div class="econ-row"><span class="lbl">${t('Other')}</span><span style="flex:1">${t('{n} building', { n: build })} · <b style="color:${idle ? '#f0c05a' : 'inherit'}">${t('{n} idle', { n: idle })}</b></span></div>
      <div class="small">${t('Efficiency:')} <b style="color:var(--gold2)">${Math.round(busy / n * 100)}%</b> ${t('busy')}${need.length ? ` · <span style="color:var(--bad)">${t('Shortage: {list}', { list: need.map(x => t(x)).join(', ') })}</span>` : ''}</div>`;
    // groups
    const gp = document.getElementById('groupsPanel');
    const gs = Object.keys(a.groups || {}).filter(k => { const arr = (a.groups[k] || []).filter(id => { const u = g.byId.get(id); return u && !u.dead; }); a.groups[k] = arr; return arr.length; });
    const ghint = this.isTouchUI() ? t('Control groups need a keyboard.') : t('Select units and press Ctrl+1…9 to make a group.');
    gp.innerHTML = `<h4>${t('Control Groups')}</h4><div class="group-row">${gs.length ? gs.map(k => `<button class="group-pill" data-act="sel-group" data-n="${k}">${k} · ${t('{n} units', { n: a.groups[k].length })}</button>`).join('') : `<span class="hint">${ghint}</span>`}</div>`;
  }
  updateCmd() {
    const a = this.app, g = a.g, pid = a.pid; if (!g) return;
    const el = document.getElementById('cmdPanel');
    const units = a.sel.units.map(id => g.byId.get(id)).filter(u => u && !u.dead && u.kind === 'unit' && u.owner === pid);
    const b = a.sel.bId ? g.byId.get(a.sel.bId) : null;
    const p = g.players[pid];
    const touch = this.isTouchUI();
    const sig = [a.sel.units.join(','), a.sel.bId || '', a.buildMenu || '', this.buildTab, a.place ? a.place.btype : '', p.age, p.researched.length, Math.round(g.time * 2), a.sel.units.length, a.formation || 'box', b ? Math.round((b.queue ? b.queue.length : 0)) + ':' + (b.research ? 1 : 0) + (b.advance ? 1 : 0) + (b.done ? 1 : 0) + (b.rally ? ':' + b.rally.type + (b.rally.resType || '') + (b.rally.targetId || '') + (b.rally.armyId || '') + Math.round(b.rally.x || 0) + ',' + Math.round(b.rally.y || 0) : '') + ':' + (Array.isArray(b.cargo) ? b.cargo.length : 0) : '', p.bellOn ? 'B' : '', a.rallyPick ? a.rallyPick.bId + ':' + a.rallyPick.mode : '', (g.armies || []).map(x => x.id + ':' + x.owner + ':' + x.units.length + ':' + x.num).join(','), a.attackCursor ? 1 : 0, touch ? 'T' : 'M'].join('|');
    if (sig === this.lastSig) return; this.lastSig = sig;
    const parts = [];
    const btn = (o) => `<button class="cbtn ${o.disabled ? 'disabled' : ''}" ${o.disabled ? 'disabled' : ''} data-act="${o.act}" ${o.data || ''} ${this.componentTip({ title: o.title, desc: o.desc, stats: o.stats, cost: o.cost })}>${ic(o.icon, 'ci')}<span class="cn">${o.name}</span>${o.hot ? `<span class="hot">${o.hot}</span>` : ''}${o.count ? `<span class="cnt">${o.count}</span>` : ''}</button>`;
    // ---- building selected & owned
    if (b && !b.dead && b.owner === pid && units.length === 0) {
      const def = BUILDINGS[b.type];
      // production
      if (b.done) {
        const trainable = g.trainableUnits(pid, b.type).filter(tu => !['fishing_boat', 'trade_ship'].includes(tu) || b.type === 'dock');
        if (trainable.length) {
          const col = `<div class="cmd-col"><h4>${t('Train Units')}</h4><div class="cmd-grid">${trainable.map(tu => {
            const u = UNITS[tu], cost = g.unitCost(pid, tu);
            const can = g.canAfford(pid, cost) && g.popSpace(pid) >= u.pop;
            const stats = [t('Health {v}', { v: u.hp }), t('Attack {v}', { v: u.atk + (u.buildingAtk ? '/' + u.buildingAtk : '') }), t('Range {v}', { v: this.rangeText(u.range) }), t('Time {v}', { v: u.time + 's' }), t('Pop {v}', { v: u.pop })].join(' · ');
            return btn({ act: 'train', data: `data-unit="${tu}"`, icon: u.icon, name: u.name, hot: '', title: u.name, desc: u.desc, stats, cost: this.costLine(cost), disabled: !can });
          }).join('')}</div>${this.queueHtml(b)}</div>`;
          parts.push(col);
        }
        // rally point
        if (g.isRallyBuilding(b.type)) parts.push(this._rallyCol(a, g, pid, b, touch));
        // techs
        const techs = g.techsAt(pid, b.type);
        if (techs.length) {
          parts.push(`<div class="cmd-col"><h4>${t('Research')}</h4><div class="cmd-grid">${techs.map(tid => {
            const tc = TECH_BY_ID[tid]; const can = g.canAfford(pid, tc.cost) && !b.research && !b.advance && !(b.type === 'town_center' && b.queue.length);
            const stats = t('Time {v}', { v: tc.time + 's' }) + (tc.req && tc.req.length ? ' · ' + t('Needs {list}', { list: tc.req.map(r => TECH_BY_ID[r].name).join(', ') }) : '');
            return btn({ act: 'tech', data: `data-tech="${tid}"`, icon: 'research', name: tc.name, title: tc.name, desc: tc.desc, stats, cost: this.costLine(tc.cost), disabled: !can });
          }).join('')}</div>${b.research ? `<div class="info-box">${t('Researching')} <b>${b.research.name || (TECH_BY_ID[b.research.tech] ? TECH_BY_ID[b.research.tech].name : b.research.id || t('technology'))}</b> · ${Math.round((b.research.progress || 0) * 100)}%</div>` : ''}</div>`);
        }
        // age advance
        if (b.type === 'town_center' && p.age < 3) {
          const nx = p.age + 1, cost = AGE_COST[nx];
          const can = g.canAfford(pid, cost) && !b.advance && !b.research;
          const unlockB = Object.keys(BUILDINGS).filter(k => BUILDINGS[k].age === nx).map(k => BUILDINGS[k].name);
          const unlockU = Object.keys(UNITS).filter(k => UNITS[k].age === nx && !UNITS[k].civ).map(k => UNITS[k].name);
          parts.push(`<div class="cmd-col"><h4>${t('Advance Age')}</h4><div class="cmd-grid">${btn({ act: 'age', icon: 'ageup', name: AGES[nx].short, hot: '', title: t('Advance to {age}', { age: AGES[nx].name }), desc: t('Requires the Town Center. Takes {time} seconds.', { time: AGE_TIME[nx] }), stats: t('Unlocks buildings: {b}. Unlocks units: {u}.', { b: unlockB.join(', '), u: unlockU.join(', ') }), cost: this.costLine(cost), disabled: !can })}</div>${b.advance ? `<div class="info-box">${t('Advancing to')} <b>${AGES[b.advance.to].short}</b> · ${Math.round((b.advance.progress || 0) * 100)}%</div>` : `<div class="info-box">${t('Next age:')} <b>${AGES[nx].short}</b>. ${t('New buildings: {list}', { list: unlockB.slice(0, 4).join(', ') + (unlockB.length > 4 ? '…' : '') })}</div>`}</div>`);
        }
        // town bell & shelter
        if (b.type === 'town_center') {
          const shel = (b.cargo || []).length, bellOn = !!p.bellOn;
          const shStats = t('Sheltered: {n} / {cap}', { n: shel, cap: BALANCE.tcShelter });
          parts.push(`<div class="cmd-col" style="min-width:170px"><h4>${t('Town Center')}</h4><div class="cmd-grid">
            ${btn({ act: 'bell', icon: 'bell', name: bellOn ? t('Release villagers') : t('Town Bell'), hot: KEYNAME(a.settings.keys.bell), title: bellOn ? t('Release villagers') : t('Town Bell'), desc: bellOn ? t('Sends the sheltered villagers back to the work they had before.') : t('Calls every villager into the nearest Town Center. Ring it again to send them back to work.'), stats: shStats })}
            ${shel ? btn({ act: 'ungarrison', icon: 'quit', name: t('Ungarrison'), title: t('Ungarrison'), desc: t('Sends the sheltered villagers outside.'), stats: shStats }) : ''}
          </div><div class="hint" style="margin-top:4px">${t('Units inside recover {rate} health per second.', { rate: BALANCE.garrisonHeal })}</div></div>`);
        }
        // tower and castle garrison
        if (TOWER_GARRISON_TYPES.has(b.type)) {
          const gar = (b.cargo || []).length, cap = g.garrisonCapacity(b.type);
          const garStats = `${t('Garrison')}: ${gar} / ${cap}`;
          parts.push(`<div class="cmd-col" style="min-width:200px"><h4>${t('Garrison')}</h4><div class="cmd-grid">
            ${gar ? btn({ act: 'ungarrison', icon: 'quit', name: t('Ungarrison'), title: t('Ungarrison'), desc: t('Sends the garrisoned soldiers outside.'), stats: garStats }) : ''}
          </div><div class="info-box" style="margin-top:4px"><b>${garStats}</b><br>${t('Each garrisoned soldier adds half its attack to the tower shot.')}<br>${t('Units inside recover {rate} health per second.', { rate: BALANCE.garrisonHeal })}</div></div>`);
        }
        // market
        if (b.type === 'market') {
          parts.push(`<div class="cmd-col" style="min-width:210px"><h4>${t('Market')}</h4>
            ${RES_IDS.filter(r => r !== 'gold').map(r => `<div class="trade-row"><span style="width:64px">${ic(RES_ICON[r])} ${resName(r)}</span><span class="price">${Math.round(g.marketPrice(pid, r) * 100)}%</span><button class="btn small" data-act="trade" data-res="${r}" data-dir="sell" title="${t('Sell {n} {res} for gold', { n: BALANCE.marketAmount, res: resName(r) })}">${t('Sell')}</button><button class="btn small" data-act="trade" data-res="${r}" data-dir="buy" title="${t('Buy {n} {res} with gold', { n: BALANCE.marketAmount, res: resName(r) })}">${t('Buy')}</button></div>`).join('')}
            <div class="hint">${t('Prices rise when you buy and fall when you sell. They drift back over time.')}</div></div>`);
        }
      } else {
        parts.push(`<div class="info-box" style="align-self:center">${ic('build')} <b>${def.name}</b> ${t('is under construction ({p}%). Select a villager and right-click the site to help build.', { p: Math.round(b.progress * 100) })}</div>`);
        if (b.type === 'farm') parts.push(`<div class="info-box" style="align-self:center">${t('Right-click the farm with a villager to work it.')}</div>`);
      }
      if (b.type !== 'town_center' || g.buildings.filter(x => x.owner === pid && x.type === 'town_center').length > 1) {
        parts.push(`<div class="cmd-col" style="min-width:70px"><h4>${t('Manage')}</h4><div class="cmd-grid">${btn({ act: 'delete-sel', icon: 'delete', name: t('Demolish'), title: t('Demolish building'), desc: t('Removes the selected building.'), disabled: !b.done })}</div></div>`);
      }
      el.innerHTML = parts.join('');
      return;
    }
    // ---- own units selected
    if (units.length) {
      const allVill = units.every(u => u.type === 'villager');
      const mil = units.filter(u => u.type !== 'villager');
      const cmd = (act, data, icon, name, title, desc, hot = '', disabled = false) => btn({ act, data, icon, name, title, desc, hot, disabled });
      if (a.buildMenu && allVill) {
        const tabs = BUILD_TABS.map(([id, label]) => `<button class="pill-tab ${this.buildTab === id ? 'active' : ''}" data-act="build-tab" data-tab="${id}">${t(label)}</button>`).join('');
        const tab = BUILD_TABS.find(x => x[0] === this.buildTab) || BUILD_TABS[0];
        const list = tab[2].filter(k => BUILDINGS[k] && p.age >= BUILDINGS[k].age);
        const closeHint = touch ? t('tap the cancel button or Cancel to close') : t('right-click or Esc to close');
        parts.push(`<div class="cmd-col" style="min-width:420px"><h4>${t('Build')} <span style="float:right;font-weight:400;color:var(--dim)">${closeHint}</span></h4><div class="pill-tabs">${tabs}</div><div class="cmd-grid" style="margin-top:6px">${list.map(k => {
          const def = BUILDINGS[k], cost = g.buildingCost(pid, k);
          const can = g.canAfford(pid, cost);
          return btn({ act: 'place', data: `data-btype="${k}"`, icon: def.icon, name: def.name, title: def.name, desc: def.desc, stats: this.buildingStats(def), cost: this.costLine(cost), disabled: !can });
        }).join('')}</div></div>`);
      } else {
        const cmds = [];
        if (allVill) cmds.push(cmd('open-build', '', 'build', t('Build'), t('Build a structure'), t('Opens the building menu (B).'), 'B'));
        if (mil.length) {
          cmds.push(cmd('attack-move', '', 'war', t('Attack Move'), t('Attack-move'), t('Units march to the clicked point and attack every enemy they meet along the way (Q, then click).'), 'Q', false));
          cmds.push(cmd('cmd', 'data-cmd="guard"', 'guard', t('Guard'), t('Guard position'), t('Units guard their current position and chase nearby enemies a short distance (G).'), 'G'));
          cmds.push(cmd('cmd', 'data-cmd="stop"', 'stop', t('Stop'), t('Stop'), t('Cancels the current orders (X).'), 'X'));
          const canArmy = mil.some(u => { const def = UNITS[u.type]; return def && def.cls !== 'villager' && !def.worker && !def.trader && def.atk > 0; });
          if (canArmy) cmds.push(cmd('army-create', '', 't_tattered_banner', t('Form Army'), t('Form Army'), t('Forms a new army from the selected soldiers. Use a building rally point to send new soldiers into it.')));
          const loadedShips = units.filter(u => UNITS[u.type] && UNITS[u.type].capacity > 0 && u.cargo && u.cargo.length);
          if (loadedShips.length) cmds.push(cmd('cmd', 'data-cmd="unload"', 'quit', t('Unload'), t('Unload'), t('Sends all passengers from the selected transport ships ashore.')));
        }
        if (allVill) cmds.push(cmd('cmd', 'data-cmd="stop"', 'stop', t('Stop'), t('Stop'), t('Cancels the current orders (X).'), 'X'));
        if (mil.length) {
          const st = units[0].stance;
          const stName = t((STANCES.find(s => s[0] === st) || STANCES[0])[1]);
          cmds.push(cmd('stance', '', 'stance', t('Stance: {stance}', { stance: stName }), t('Cycle stance'), t('Aggressive: chases enemies. Defensive: fights near its post. Stand ground: never leaves its spot. Hold position: does not move at all. (C)'), 'C'));
          cmds.push(cmd('formation', '', 'formation', t('Formation'), t('Cycle formation'), t('Changes the formation used by the next move order: box, line, column, defensive, loose (V).'), 'V'));
        }
        cmds.push(cmd('delete-sel', '', 'delete', t('Delete'), t('Delete selected units'), t('Removes the selected units from the game. (Delete)'), 'Del'));
        parts.push(`<div class="cmd-col"><h4>${t('Commands')}</h4><div class="cmd-grid">${cmds.join('')}</div></div>`);
      }
      const info = allVill
        ? (touch
          ? `<div class="info-box"><b>${t('Villagers:')}</b> ${t('Tap a tree, berry bush, gold or stone vein to gather. Tap an animal to hunt. Tap a shoreline or fish shoal to fish. Tap the ground to move, or an enemy to fight. Tap a damaged friendly building to repair it.')} ${t('Tap your Transport Ship to board it.')}</div>`
          : `<div class="info-box"><b>${t('Villagers:')}</b> ${t('Right-click a tree, berry bush, gold or stone vein to gather. Right-click an animal to hunt. Right-click a shoreline or fish shoal to fish. Right-click the ground to move, or an enemy to fight. Right-click a damaged friendly building to repair it.')} ${t('Right-click your Transport Ship to board it.')}</div>`)
        : (touch
          ? `<div class="info-box"><b>${t('Army:')}</b> ${t('Tap the ground to move (in formation). Tap an enemy to attack it. Use the attack-move button, then tap a target point.')} ${t('Tap your Watchtower, Fortified Tower or Castle to garrison soldiers.')}</div>`
          : `<div class="info-box"><b>${t('Army:')}</b> ${t('Right-click the ground to move (in formation). Right-click an enemy to attack it.')} ${t('Press {key} then click to attack-move. Stance {stance}, formation {formation}.', { key: 'Q', stance: 'C', formation: 'V' })} ${t('Right-click your Watchtower, Fortified Tower or Castle to garrison soldiers.')}</div>`);
      parts.push(`<div class="cmd-col" style="flex:1;max-width:340px"><h4>${t('Orders')}</h4>${info}<div class="hint" style="margin-top:4px">${t('{n} selected', { n: units.length })} · ${t('Formation: {formation}', { formation: formationLabel(a.formation) })}${a.attackCursor ? ` · <b style="color:var(--bad)">${t('Attack-move: click a target point')}</b>` : ''}${touch && a.place ? ` · <b style="color:var(--warn)">${t('Placing: tap the map')}</b>` : ''}</div></div>`);
      const armies = (g.armies || []).filter(x => x.owner === pid);
      if (armies.length) parts.push(`<div class="cmd-col" style="min-width:150px"><h4>${t('Armies')}</h4><div class="cmd-grid">${armies.map(x => `<button class="cbtn" data-act="sel-army" data-army="${x.id}" ${this.componentTip({ title: t('Army {n}', { n: x.num }), desc: t('Selects all soldiers in this army.'), stats: t('{n} soldiers', { n: x.units.length }) })}>${ic('t_tattered_banner', 'ci')}<span class="cn">${t('Army {n}', { n: x.num })}</span><span class="cnt">${x.units.length}</span></button>`).join('')}</div></div>`);
      el.innerHTML = parts.join('');
      return;
    }
    const mainHint = touch
      ? t('Tap one of your units or buildings to see its commands here.') + '<br><br>' + t('Drag with one finger to move the camera. Pinch with two fingers to zoom. Tap the minimap to jump there.') + '<br><br>' + (a.mode === 'editor' ? t('Use the editor panel to place units, buildings, resources and to set objectives.') : t('Tip: press {key} to find your Town Center, then select it to train villagers.', { key: 'H' }))
      : t('Select one of your units or buildings to see its commands here.') + `<br><br><b>${t('Camera:')}</b> ${t('W A S D / arrows / screen edge / minimap · mouse wheel zoom · middle mouse drag.')}<br><b>${t('Hotkeys:')}</b> ${t('H Town Center · B Build · Q Attack-move · X Stop · G Guard · C Stance · V Formation · Delete · . Idle villager · P Pause · Ctrl+1…9 groups. (W A S D move the camera.)')}<br><br>` + (a.mode === 'editor' ? t('Use the editor panel on the left to place units, buildings, resources and to set objectives.') : t('Tip: press H to find your Town Center, then select it to train villagers.'));
    const me = g.players[a.pid];
    const vilN = g.units.filter(u => u.owner === a.pid && u.type === 'villager').length;
    const armyN = g.units.filter(u => u.owner === a.pid && UNITS[u.type] && ['infantry', 'archer', 'cavalry', 'siege', 'naval'].includes(UNITS[u.type].cls) && !UNITS[u.type].worker && !UNITS[u.type].trader).length;
    el.innerHTML = `<div class="cmd-col" style="flex:1"><h4>${a.mode === 'editor' ? t('Scenario Editor') : t('Commands')}</h4><div class="hint">${mainHint}</div></div>
      <div class="cmd-col" style="min-width:230px"><h4>${t('Match')}</h4><div class="info-box">${me.name} · ${ic(CIV_BY_ID[me.civ].banner)} ${CIV_BY_ID[me.civ].name}<br>${t('Population:')} <b>${me.popUsed + me.popQueued} / ${me.popCap}</b> · ${t('Villagers:')} <b>${vilN}</b> · ${t('Army:')} <b>${armyN}</b></div></div>`;
  }
  queueHtml(b) {
    if (!b.queue || !b.queue.length) return `<div class="small">${t('Queue empty')}</div>`;
    return `<div class="queue">${b.queue.map((q, i) => {
      const u = UNITS[q.type]; const pct = i === 0 ? Math.round((q.progress || 0) * 100) : 0;
      return `<div class="qitem" data-act="cancelq" data-idx="${i}" title="${t('Click to cancel and refund {name}', { name: u.name })}">${ic(u.icon)}<span class="qx">${ic('cancel')}</span><span class="qq">${i === 0 ? pct + '%' : ''}</span><span class="qp" style="width:${i === 0 ? pct : 0}%"></span></div>`;
    }).join('')}</div>`;
  }

  // ============================================================ DIPLOMACY
  showDiplomacy() {
    const a = this.app, g = a.g, pid = a.pid; if (!g) return;
    const relName = { war: ic('war') + ' ' + t('At War'), peace: ic('peace') + ' ' + t('Peace'), ally: ic('ally') + ' ' + t('Ally') };
    const rows = g.players.filter(p => p.id !== pid).map(p => {
      const rel = g.getRel(pid, p.id), ally = rel === 'ally';
      return `<div class="save-item" style="flex-wrap:wrap"><div class="si"><b>${p.name}</b> <span class="hint">${CIV_BY_ID[p.civ].name} · ${relName[rel]}${p.defeated ? ' · ' + t('Defeated') : ''} · ${t('Military power {n}', { n: Math.round(g.militaryPower(p.id)) })}</span>
        <div class="sm">${t('Opinion: {n} / 100', { n: Math.round(g.players[pid].relScore[p.id] ?? 50) })}${g.players[pid].shareVision[p.id] ? ' · ' + t('Sharing vision') : ''}</div></div>
        <div class="two-btns" style="flex-wrap:wrap">${p.defeated ? '' : `
          ${rel !== 'war' ? `<button class="btn small danger" data-act="diplo" data-target="${p.id}" data-prop="war">${t('Declare War')}</button>` : ''}
          ${rel === 'war' ? `<button class="btn small" data-act="diplo" data-target="${p.id}" data-prop="peace">${t('Offer Peace')}</button>` : ''}
          ${rel === 'peace' ? `<button class="btn small" data-act="diplo" data-target="${p.id}" data-prop="ally">${t('Propose Alliance')}</button>` : ''}
          ${ally ? `<button class="btn small" data-act="diplo" data-target="${p.id}" data-prop="breakAlliance">${t('Break Alliance')}</button>${g.players[pid].shareVision[p.id] ? '' : `<button class="btn small" data-act="diplo" data-target="${p.id}" data-prop="shareVision">${t('Share Vision')}</button>`}` : ''}
          <button class="btn small" data-act="diplo" data-target="${p.id}" data-prop="gift" data-res="gold" aria-label="${t('Gift')} 100 ${resName('gold')}">${t('Gift')} 100 ${ic(RES_ICON.gold)}</button>
          <button class="btn small" data-act="diplo" data-target="${p.id}" data-prop="gift" data-res="food" aria-label="${t('Gift')} 100 ${resName('food')}">${t('Gift')} 100 ${ic(RES_ICON.food)}</button>`}</div></div>`;
    }).join('');
    const incoming = (g.players[pid].proposals || []).map(q => `<div class="save-item"><div class="si"><b>${g.players[q.from].name}</b> ${t('offers')} <b>${t(q.proposal)}</b></div><div class="two-btns"><button class="btn small primary" data-act="diplo-respond" data-from="${q.from}" data-prop="${q.proposal}" data-yes="1">${t('Accept')}</button><button class="btn small danger" data-act="diplo-respond" data-from="${q.from}" data-prop="${q.proposal}" data-yes="0">${t('Decline')}</button></div></div>`).join('');
    this.modal(`<h3>${t('Diplomacy')}</h3>${incoming ? `<h4 style="color:var(--gold);margin:0 0 6px">${t('Offers for you')}</h4><div class="save-list" style="margin-bottom:10px">${incoming}</div>` : ''}
      <div class="save-list">${rows}</div>
      ${g.nationAt ? `<div class="hint" style="margin-top:8px">${t('Borders matter: armies cannot enter another realm while its ruler is at peace with you. Declare war in the Diplomacy panel first.')}</div>` : ''}
      <div class="hint" style="margin-top:8px">${t('AI leaders answer by their personality, their military strength and their opinion of you. Peace and alliances stop attacks from both sides.')}</div>
      <div class="actions"><button class="btn" data-act="modal-close">${t('Close')}</button></div>`);
  }

  // ============================================================ EDITOR PANEL
  showEditorPanel() {
    const a = this.app, ed = a.editor; if (!ed) return;
    const civs = CIVS.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
    const units = Object.keys(UNITS).map(k => `<option value="${k}">${UNITS[k].name}</option>`).join('');
    const blds = Object.keys(BUILDINGS).map(k => `<option value="${k}">${BUILDINGS[k].name}</option>`).join('');
    const res = Object.keys(RESOURCES).map((k, i) => `<option value="${RESOURCES[i].id}">${t('{name} node', { name: RESOURCES[i].name })}</option>`).join('') + ['tree:Tree', 'berries:Berry Bush', 'gold:Gold Vein', 'stone:Stone Outcrop', 'relic:Relic', 'deer:Deer', 'boar:Boar', 'wolf:Wolf'].map(x => { const [id, label] = x.split(':'); return `<option value="${id}">${t(label)}</option>`; }).join('');
    const tools = [['select', 'editor_select', t('Select')], ['unit', 'editor_unit', t('Unit')], ['building', 'editor_building', t('Building')], ['resource', 'editor_resource', t('Resource')], ['erase', 'editor_erase', t('Erase')], ['start', 'editor_start', t('Start Pos')]];
    const objHtml = ed.objectives.map((o, i) => `<div class="save-item" style="padding:4px 6px"><div class="si" style="font-size:12px">${o.text || t('(no text)')} <span class="hint">[${o.type}]</span></div><button class="btn small danger" data-act="ed-del-obj" data-i="${i}">${ic('cancel')}</button></div>`).join('') || `<div class="hint">${t('No objectives yet. The scenario ends when all objectives are complete.')}</div>`;
    const el = document.getElementById('editorBar');
    el.classList.remove('hidden');
    if (el.dataset.ready !== '1') { el.dataset.ready = '1'; }
    el.innerHTML = `<div class="card"><h4>${t('Scenario Editor')}</h4>
      <div class="hint">${t('Map:')} <b>${a.g.mapName || t('Custom')}</b> · ${t('{w}×{h} tiles. The simulation is paused; edit freely.', { w: a.g.w, h: a.g.h })}</div>
      <div class="ed-grid" style="margin-top:6px">${tools.map(([id, icon, label]) => `<button class="ed-tool ${ed.tool === id ? 'active' : ''}" data-act="ed-tool" data-tool="${id}">${ic(icon)}<span>${label}</span></button>`).join('')}</div></div>
      <div class="card"><h4>${t('Brush')}</h4>
        <div class="form-row"><label style="width:60px">${t('Owner')}</label><select id="edPid">${a.g.players.map(p => `<option value="${p.id}">${p.name}</option>`).join('')}</select></div>
        <div class="form-row"><label style="width:60px">${t('Civ')}</label><select id="edCiv">${civs}</select></div>
        <div class="form-row"><label style="width:60px">${t('Unit')}</label><select id="edUnit">${units}</select></div>
        <div class="form-row"><label style="width:60px">${t('Building')}</label><select id="edBld">${blds}</select></div>
        <div class="form-row"><label style="width:60px">${t('Object')}</label><select id="edRes">${res}</select></div>
        <div class="hint">${t('Left-click the map to place the brush. Shift+click removes. Right-click selects what is under the cursor. Start Pos sets the chosen player\'s start point.')}</div></div>
      <div class="card"><h4>${t('Players & AI')}</h4>
        ${a.g.players.map(p => `<div class="form-row" style="margin:4px 0"><label style="width:74px">${p.name}</label><select data-ed-ai="${p.id}"><option value="human" ${!p.isAI ? 'selected' : ''}>${t('Human')}</option><option value="easy" ${p.isAI && p.difficulty === 'easy' ? 'selected' : ''}>${t('AI Easy')}</option><option value="normal" ${p.isAI && p.difficulty === 'normal' ? 'selected' : ''}>${t('AI Normal')}</option><option value="hard" ${p.isAI && p.difficulty === 'hard' ? 'selected' : ''}>${t('AI Hard')}</option><option value="expert" ${p.isAI && p.difficulty === 'expert' ? 'selected' : ''}>${t('AI Expert')}</option></select></div>`).join('')}
        <div class="form-row" style="margin:4px 0"><label style="width:74px">${t('Gold start')}</label><input type="number" id="edGold" value="${Math.round(a.g.players[0].resources.gold)}" min="0" step="50"></div></div>
      <div class="card"><h4>${t('Objectives')}</h4>
        <div class="form-row"><label style="width:60px">${t('Type')}</label><select id="edObjType"><option value="conquest">${t('Destroy all enemy Town Centers')}</option><option value="build">${t('Have a building (count)')}</option><option value="gather">${t('Gather total resources')}</option><option value="age">${t('Reach an age (II/III/IV)')}</option><option value="time">${t('Survive until time (seconds)')}</option></select></div>
        <div class="form-row"><label style="width:60px">${t('Count')}</label><input type="number" id="edObjN" value="1" min="1"><input type="text" id="edObjB" placeholder="${t('building id (e.g. tower, castle)')}" style="width:120px"></div>
        <div class="form-row"><label style="width:60px">${t('Text')}</label><input type="text" id="edObjText" maxlength="80" placeholder="${t('Short objective text')}"></div>
        <button class="btn small" data-act="ed-add-obj">${ic('plus')} ${t('Add Objective')}</button>
        <div class="save-list" style="margin-top:6px">${objHtml}</div></div>
      <div class="card"><h4>${t('Save & Play')}</h4>
        <div class="form-row"><label style="width:60px">${t('Name')}</label><input type="text" id="edName" maxlength="30" value="${ed.name || t('My Scenario')}"></div>
        <div class="actions" style="justify-content:flex-start;margin-top:6px"><button class="btn small primary" data-act="ed-save">${ic('save')} ${t('Save')}</button><button class="btn small" data-act="ed-test">${ic('play')} ${t('Test Play')}</button><button class="btn small danger" data-act="ed-exit">${t('Exit')}</button></div>
        <div class="save-list" style="margin-top:6px" id="edList"></div></div>`;
    const S = (id) => document.getElementById(id);
    if (S('edPid')) { S('edPid').value = ed.pid; S('edCiv').value = a.g.players[ed.pid].civ; S('edUnit').value = ed.unit; S('edBld').value = ed.bld; S('edRes').value = ed.res; S('edName').value = ed.name || t('My Scenario'); }
    this.refreshEditorList();
    this.bindEditorPanel();
  }
  bindEditorPanel() {
    const a = this.app, ed = a.editor;
    const S = (id) => document.getElementById(id);
    if (S('edPid')) S('edPid').onchange = (e) => { ed.pid = Number(e.target.value); const p = a.g.players[ed.pid]; if (S('edCiv')) S('edCiv').value = p.civ; };
    if (S('edCiv')) S('edCiv').onchange = (e) => { const p = a.g.players[ed.pid]; p.civ = e.target.value; a.g.refreshPlayer(ed.pid); a.main.audio.play('click'); };
    if (S('edUnit')) S('edUnit').onchange = (e) => { ed.unit = e.target.value; };
    if (S('edBld')) S('edBld').onchange = (e) => { ed.bld = e.target.value; };
    if (S('edRes')) S('edRes').onchange = (e) => { ed.res = e.target.value; };
    document.querySelectorAll('[data-ed-ai]').forEach(sel => {
      sel.onchange = (e) => {
        const p = a.g.players[Number(sel.dataset.edAi)];
        if (e.target.value === 'human') { p.isAI = false; } else { p.isAI = true; p.difficulty = e.target.value; }
      };
    });
  }
  refreshEditorList() {
    const el = document.getElementById('edList'); if (!el) return;
    let list = [];
    try { list = JSON.parse(localStorage.getItem('ec_scenarios') || '{}'); } catch (e) { list = {}; }
    const keys = Object.keys(list);
    el.innerHTML = keys.length ? keys.map(k => `<div class="save-item" style="padding:4px 6px"><div class="si" style="font-size:12px">${k}</div><button class="btn small" data-act="ed-load" data-id="${k}">${t('Load')}</button><button class="btn small danger" data-act="ed-delete" data-id="${k}">${ic('cancel')}</button></div>`).join('') : `<div class="hint">${t('Saved scenarios appear here.')}</div>`;
  }

  // ============================================================ EVENT DELEGATION
  listeners() {
    const a = this.app;
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      if (el.disabled) return;
      void 0;
      const act = el.dataset.act, d = el.dataset;
      a.main.audio.init();
      if (act !== 'key-bind') a.main.audio.play('click');
      this.act(act, el, d, e);
    });
    let tipTarget = null;
    const showTip = (e) => {
      const el = e.target.closest('[data-tip-title]');
      const tip = document.getElementById('tooltip');
      if (!el) { tip.classList.add('hidden'); tipTarget = null; return; }
      if (el === tipTarget) return;
      tipTarget = el;
      tip.innerHTML = `<h5>${dhtml(el.dataset.tipTitle)}</h5><div class="tt-desc">${dhtml(el.dataset.tipDesc || '')}</div>${el.dataset.tipStats ? `<div class="tt-stats">${dhtml(el.dataset.tipStats)}</div>` : ''}${el.dataset.tipCost ? `<div class="tt-cost cost-list">${escapeHtml(el.dataset.tipCost)}</div>` : ''}`;
      tip.classList.remove('hidden');
    };
    document.addEventListener('mousemove', (e) => {
      showTip(e);
      const tip = document.getElementById('tooltip');
      if (tip.classList.contains('hidden')) return;
      const w = tip.offsetWidth, h = tip.offsetHeight;
      let x = e.clientX + 16, y = e.clientY + 16;
      if (x + w > innerWidth - 8) x = e.clientX - w - 12;
      if (y + h > innerHeight - 8) y = Math.max(8, e.clientY - h - 12);
      tip.style.left = x + 'px'; tip.style.top = y + 'px';
    });
    document.addEventListener('keydown', (e) => {
      if (this.bindingKey) {
        e.preventDefault(); e.stopPropagation();
        if (e.code !== 'Escape') { a.settings.keys[this.bindingKey] = e.code; a.main.saveSettings(); }
        this.bindingKey = null;
        this.showSettings(a.screen === 'game' && a.paused);
        return;
      }
      if (e.code === 'Enter' && document.getElementById('mpChatInput') === document.activeElement) { this.act('mp-send-chat', null, {}, e); }
      if (e.code === 'Escape' && !document.getElementById('modal').classList.contains('hidden')) { this.closeModal(); }
    }, true);
  }
  act(act, el, d, e) {
    const a = this.app, m = a.main;
    switch (act) {
      // ---- main menu
      case 'classic-rts': this.toast(t('Classic RTS is active.')); break;
      case 'continue-latest': {
        const saves = this.app.main.listSaves().filter(s => !s.empty).sort((a, b) => (b.ts || 0) - (a.ts || 0));
        if (saves[0]) this.app.main.loadSave(saves[0].slot); else this.toast(t('No saved game yet'), 'bad');
        break;
      }
      case 'menu-credits': this.showCredits(); break;
      case 'gs-2d': window.location.href = 'strategy.html'; break;
      // Compatibility only: the 3D view is now a camera preset inside the one world map, not a separate entry.
      case 'gs-3d': window.location.href = 'strategy.html?mode=3d'; break;
      case 'menu-single': case 'menu-skirmish': this.showSetup(act === 'menu-skirmish' ? 'skirmish' : 'single'); break;
      case 'menu-multi': this.showMultiplayer(); break;
      case 'menu-campaign': this.showCampaign(); break;
      case 'menu-editor': m.openEditor(); break;
      case 'menu-techtree': this.showTechTree(); break;
      case 'menu-civs': this.showCivs(); break;
      case 'menu-stats': this.showStats(); break;
      case 'menu-settings': this.showSettings(false); break;
      case 'menu-exit':
        this.modal(`<h3>${t('Exit Caldrith')}</h3><p>${t('Thank you for playing. If this tab did not close by itself, you can close it now. Your campaign progress and saves are kept in this browser.')}</p><div class="actions"><button class="btn" data-act="modal-close">${t('Stay')}</button><button class="btn primary" data-act="exit-now">${t('Close Game')}</button></div>`);
        break;
      case 'exit-now': window.close(); this.modal(`<h3>${t('Safe travels!')}</h3><p>${t('Your browser does not let a page close itself. Please close this tab or window.')}</p><div class="actions"><button class="btn primary" data-act="modal-close">${t('Back')}</button></div>`); break;
      case 'set-lang': {
        if (d.lang) a.settings.lang = d.lang;
        m.setSettings({ lang: d.lang }); this.applyStaticText();
        if (a.screen === 'menu' && a.uiOpen) this.showMain();
        else if (a.screen === 'game' && a.uiOpen) { if (a.paused) this.showPause(); else this.showSettings(false); }
        break;
      }
      case 'back-main': m.quitToMenu(); break;
      case 'modal-close': this.closeModal(); break;
      case 'setup-reroll': { const s = document.getElementById('cfSeed'); s.value = Math.floor(Math.random() * 1e9); break; }
      case 'map-pick': this.showMapPicker(); break;
      case 'map-choose': { const s = document.getElementById('cfMap'); if (s && MAP_TYPES.some(m => m.id === d.id)) { s.value = d.id; s.dispatchEvent(new Event('change', { bubbles: true })); } this.closeModal(); break; }
      case 'setup-start': { const cfg = this.readSetup(); a.lastCfg = { ...a.lastCfg, ...cfg }; m.startMatch(cfg); break; }
      case 'show-load': this.showLoad(); break;
      case 'load-slot': this.closeModal(); m.loadSave(d.slot); break;
      case 'delete-slot': m.deleteSave(d.slot); this.closeModal(); if (a.screen === 'menu' && a.menuScreen === 'stats') this.showStats(); else if (a.screen === 'menu') this.showLoad(); break;
      // ---- campaign
      case 'campaign-brief': this.showBrief(d.id); break;
      case 'campaign-back': this.closeModal(); this.showCampaign(); break;
      case 'campaign-start': this.closeModal(); m.startCampaign(d.id); break;
      // ---- multiplayer
      case 'mp-create': {
        const name = document.getElementById('mpName').value.trim() || 'Host';
        a.settings.lastName = name; m.saveSettings();
        const mode = document.getElementById('mpMode').value;
        const room = document.getElementById('mpRoom').value.trim() || 'caldrith';
        const spec = document.getElementById('mpSpectate').checked;
        if (mode === 'ws') a.net.connectOnline(room, name, document.getElementById('mpUrl').value.trim() || null);
        else a.net.connectLocal(room, name);
        a.net.createRoom({ ...a.lastCfg, players: 2 }, spec);
        break;
      }
      case 'mp-join': {
        const name = document.getElementById('mpName').value.trim() || 'Guest';
        a.settings.lastName = name; m.saveSettings();
        const mode = document.getElementById('mpMode').value;
        const room = document.getElementById('mpRoom').value.trim() || 'caldrith';
        const spec = document.getElementById('mpSpectate').checked;
        if (mode === 'ws') a.net.connectOnline(room, name, document.getElementById('mpUrl').value.trim() || null);
        else a.net.connectLocal(room, name);
        a.net.joinRoom(spec);
        break;
      }
      case 'mp-leave': a.net.close(); this.setMpStatus(t('Disconnected.'), false); this.refreshLobby(); break;
      case 'mp-start': m.startMultiplayer(); break;
      case 'mp-settings': { if (!a.net.isHost) { this.setMpStatus(t('Only the host can change the match settings.'), false); break; } const cfg = a.net.lobby.cfg; this.showMpSettings(cfg); break; }
      case 'mp-settings-back': this.showMultiplayer(); break;
      case 'mp-settings-apply': { const cfg = this.readSetup(); a.net.lobby.cfg = { ...a.net.lobby.cfg, ...cfg }; this.mpCfg = cfg; a.net.send({ t: 'lobby', lobby: a.net.lobby }); this.showMultiplayer(); this.toast(t('Match settings sent to the lobby.')); break; }
      case 'mp-send-chat': {
        const inp = document.getElementById('mpChatInput');
        if (!inp || !inp.value.trim()) break;
        a.net.sendChat(inp.value.trim()); this.chatLines.push(`<b>${escapeHtml(a.settings.lastName || 'You')}:</b> ${escapeHtml(inp.value.trim())}`); inp.value = ''; this.refreshLobby(); break;
      }
      // ---- settings
      case 'st-test-sound': m.audio.init(); m.audio.play('horn'); break;
      case 'st-fullscreen': m.toggleFullscreen(); break;
      case 'key-bind': this.bindingKey = d.key; this.showSettings(a.screen === 'game' && a.paused); break;
      case 'key-reset': a.settings.keys = { ...DEFAULT_KEYS }; m.saveSettings(); this.showSettings(a.screen === 'game' && a.paused); break;
      case 'settings-done': m.saveSettings(); if (a.screen === 'game') { this.showPause(); a.paused = true; } else this.showMain(); break;
      case 'pause-back': this.showPause(); break;
      // ---- pause / victory
      case 'pause-resume': this.closeModal(); this.hide(); m.resume(); break;
      case 'pause-save': this.showSaveDialog(); break;
      case 'pause-load': this.showLoad(); break;
      case 'pause-settings': this.showSettings(true); break;
      case 'pause-quit': this.hide(); m.quitToMenu(); break;
      case 'victory-continue': this.hide(); m.resume(); break;
      case 'victory-menu': this.hide(); m.quitToMenu(); break;
      // ---- hud command actions
      case 'sel-group': m.selectGroup(Number(d.n)); break;
      case 'open-build': a.buildMenu = 'eco'; this.lastSig = ''; break;
      case 'build-tab': this.buildTab = d.tab; this.lastSig = ''; break;
      case 'place': a.place = { btype: d.btype }; a.buildMenu = null; this.lastSig = ''; break;
      case 'attack-move': a.attackCursor = !a.attackCursor; a.rallyPick = null; this.lastSig = ''; break;
      case 'train': { const b = a.g.byId.get(a.sel.bId); if (b) m.sendCommand({ type: 'train', building: b.id, unit: d.unit }); this.lastSig = ''; break; }
      case 'cancelq': { const b = a.g.byId.get(a.sel.bId); if (b) { m.sendCommand({ type: 'cancelTrain', building: b.id, index: Number(d.idx) }); this.lastSig = ''; } break; }
      case 'tech': { const b = a.g.byId.get(a.sel.bId); if (b) { m.sendCommand({ type: 'research', building: b.id, tech: d.tech }); this.lastSig = ''; } break; }
      case 'age': { const b = a.g.byId.get(a.sel.bId); if (b) { m.sendCommand({ type: 'age', building: b.id }); this.lastSig = ''; } break; }
      case 'trade': { const b = a.g.byId.get(a.sel.bId); if (b) { m.sendCommand({ type: 'trade', res: d.res, dir: d.dir, amount: BALANCE.marketAmount }); this.lastSig = ''; } break; }
      case 'rally-mode': {
        const b = a.g.byId.get(a.sel.bId); if (!b) break;
        const same = a.rallyPick && a.rallyPick.bId === b.id && a.rallyPick.mode === d.mode;
        a.rallyPick = same ? null : { bId: b.id, mode: d.mode };
        a.attackCursor = false; a.buildMenu = null; this.lastSig = '';
        if (a.input) a.input._updCursor();
        break;
      }
      case 'rally-army': { const b = a.g.byId.get(a.sel.bId); if (b) m.sendCommand({ type: 'rally', building: b.id, rally: { type: 'army', armyId: Number(d.army) } }); a.rallyPick = null; this.lastSig = ''; break; }
      case 'rally-clear': { const b = a.g.byId.get(a.sel.bId); if (b) m.sendCommand({ type: 'rally', building: b.id, rally: null }); a.rallyPick = null; this.lastSig = ''; break; }
      case 'army-create': m.formArmy(); break;
      case 'sel-army': m.selectArmy(Number(d.army)); break;
      case 'cmd': m.commandHotkey(d.cmd); break;
      case 'bell': m.toggleBell(); break;
      case 'ungarrison': { const b = a.g.byId.get(a.sel.bId); if (b) { m.sendCommand({ type: 'order', units: [], order: { type: 'ungarrison', targetId: b.id } }); this.lastSig = ''; } break; }
      case 'stance': m.commandHotkey('stance'); break;
      case 'formation': m.commandHotkey('formation'); break;
      case 'delete-sel': m.commandHotkey('delete'); break;
      // ---- diplomacy
      case 'diplo': {
        if (d.prop === 'gift') {
          const resp = { type: 'diplomacy', target: Number(d.target), proposal: 'gift', res: d.res, amount: 100 };
          m.sendCommand(resp);
        } else m.sendCommand({ type: 'diplomacy', target: Number(d.target), proposal: d.prop });
        this.closeModal(); setTimeout(() => { if (a.screen === 'game') this.showDiplomacy(); }, 120);
        break;
      }
      case 'diplo-respond': m.sendCommand({ type: 'diplomacy', target: Number(d.from), proposal: 'respond', accept: d.prop, yes: d.yes === '1' }); this.closeModal(); break;
      // ---- editor
      case 'ed-tool': a.editor.tool = d.tool; this.showEditorPanel(); break;
      case 'ed-add-obj': m.editorAddObjective(); this.showEditorPanel(); break;
      case 'ed-del-obj': a.editor.objectives.splice(Number(d.i), 1); this.showEditorPanel(); break;
      case 'ed-save': m.editorSave(); break;
      case 'ed-test': m.editorTest(); break;
      case 'ed-exit': this.hide(); m.quitToMenu(); break;
      case 'ed-load': m.editorLoad(d.id); break;
      case 'ed-delete': m.editorDelete(d.id); this.refreshEditorList(); break;
      default: break;
    }
  }
  showMpSettings(cfg) {
    // reuse the setup screen in "multiplayer host" mode
    this._mpSetup = true;
    this.showSetup('skirmish');
    const btn = document.querySelector('[data-act="setup-start"]');
    if (btn) { btn.dataset.act = 'mp-settings-apply'; btn.innerHTML = ic('check') + ' ' + t('Apply to Lobby'); }
    const back = document.querySelector('.screen-head [data-act="back-main"]');
    if (back) back.dataset.act = 'mp-settings-back';
    const S = (id) => document.getElementById(id);
    if (cfg) {
      if (cfg.mapType) S('cfMap').value = cfg.mapType; if (cfg.mapSize) S('cfSize').value = cfg.mapSize;
      const n = typeof cfg.players === 'number' ? cfg.players : (Array.isArray(cfg.players) ? cfg.players.length : 2);
      S('cfPlayers').value = Math.max(2, Math.min(8, n)); S('cfPlayers').dispatchEvent(new Event('change'));
      if (cfg.civ) S('pc0').value = cfg.civ;
    }
  }
  showSaveDialog() {
    const saves = this.app.main.listSaves().filter(s => s.slot !== 'auto');
    const rows = saves.map(s => `<div class="save-item"><div class="si"><b>${s.title}</b><div class="sm">${s.meta}</div></div>
      <button class="btn small primary" data-act="save-slot" data-slot="${s.slot}">${s.empty ? t('Save here') : t('Overwrite')}</button></div>`).join('');
    this.modal(`<h3>${t('Save Game')}</h3><div class="save-list">${rows}</div><div class="hint" style="margin-top:8px">${t('Saves keep the whole world: units, buildings, resources, research, diplomacy, fog of war, AI plans and time.')}</div><div class="actions"><button class="btn" data-act="modal-close">${t('Cancel')}</button></div>`);
    const box = document.querySelector('#modal .modal-box');
    box.querySelectorAll('[data-act="save-slot"]').forEach(b => { b.onclick = () => { this.app.main.saveGame(Number(b.dataset.slot), b.dataset.slot === 'auto'); this.closeModal(); this.toast(t('Game saved.'), 'good'); }; });
  }
}
function escapeHtml(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function dhtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

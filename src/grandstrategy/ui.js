// Grand Strategy application UI: start screen, 2D/3D switching, panels, commands, modals, settings, saves and live loop.
import { t, setLang, detectLang, LANGS, registerDict } from '../i18n.js';
import de from '../lang/de.js';
import pl from '../lang/pl.js';
registerDict('de', de); registerDict('pl', pl);

import { GS_COUNTRIES } from './data_countries.js';
import { GS_SCENARIOS, GS_MAP_MODES, GS_HELP_TOPICS } from './data_world.js';
import { GS_FOCUS_BY_ID, GS_TECH_BY_ID, GS_GOVERNMENTS, GS_EVENTS, GS_EVENT_BY_ID, GS_AI_DIFFICULTY_IDS } from './data_politics.js';
import { Map2D, mapLegend, routeLegendHtml } from './ui_map2d.js';
import { renderMPModal, renderMPBar, renderMPStartCard, randomRoomCode, mpErrorKey } from './ui_mp.js';
import { GSMultiplayerSession } from './multiplayer.js';
import { GSNet, makePeerId, normalizeRoomCode } from '../gs_net.js';
import {
  decorateStaticControls, ensureSkipLink, syncHiddenFocus, decoratePanelRegion, syncNavAria,
  trapTabKey, escapePolicy, shortcutForEvent, nextPanelId, focusMapControls,
  setupDialog, teardownDialog, modalBackground, isTypingTarget,
} from './a11y.js';
import {
  PANELS, renderTopbar, renderNav, renderLegend, renderPanel, renderHelp, renderEventModal, renderStartScreen, renderSavesModal, renderSettingsModal, renderNotifications,
  renderProvincePanel, tooltipForProvince, esc, fmt, pct, UI_KEYS,
} from './ui_panels.js';
import { GrandStrategyGame, GS_SAVE_PREFIX, GS_AUTOSAVE_SLOT } from './game.js';
import { listSaves, saveToSlot, loadFromSlot, deleteSlot, exportSave, importSave, GS_SAVE_SLOTS, deserializeState, serializeState } from './save.js';
import { marketPrice, buildingCostFor, canPayCost } from './economy.js';
import { templateCost, findGeneral } from './military.js';
import { Renderer3D, webgl2Supported } from '../renderer3d/renderer3d.js';
import { resolveGraphics } from '../renderer3d/effects.js';
import { applyModBundle, removeMods, listLoadedMods } from './modding.js';
import { renderTutorial } from './ui_empires.js';
import { countryProvinces, isHumanSeat } from './state.js';

const DEFAULT_GS_SETTINGS = {
  lang: null, uiScale: 1, textScale: 1, colorblind: false, showBorders: true, showLabels: true, autosave: true, tutorials: true, camera: null,
  graphics3d: { quality: 'medium', waterQuality: 0.7, wave: 0.8, effects: true, renderDistance: 0.9, labelDensity: 0.8, resolutionScale: 0.9, terrainQuality: 1, showRoutes: true, showLabels: true, shadows: true, clouds: true, timeOfDay: true, shadowSize: 1024 },
};
function loadGsSettings() {
  let raw = {}, rts = {};
  try { raw = JSON.parse(localStorage.getItem('gs_settings') || '{}') || {}; } catch { raw = {}; }
  try { rts = JSON.parse(localStorage.getItem('ec_settings') || '{}') || {}; } catch { rts = {}; }
  return { ...DEFAULT_GS_SETTINGS, ...raw, lang: raw.lang || rts.lang || detectLang(), graphics3d: { ...DEFAULT_GS_SETTINGS.graphics3d, ...(raw.graphics3d || {}) } };
}

export class GrandStrategyUI {
  constructor() {
    this.settings = loadGsSettings();
    this.lang = this.settings.lang;
    const q = new URLSearchParams(location.search);
    this.autoParam = q.get('auto') === '1' || q.has('scenario') || q.has('country');
    this.ui = {
      mode3d: false, startIn3D: q.get('mode') === '3d', screen: 'start', fallback3d: false, fallbackReason: '',
      hudOpen: false,
      startScenario: (q.get('scenario') && GS_SCENARIOS.some(s => s.id === q.get('scenario'))) ? q.get('scenario') : 'fractured_kingdoms',
      startCountry: (q.get('country') && GS_COUNTRIES.some(c => c.id === q.get('country'))) ? q.get('country') : 'iberia',
      startSeed: Number(q.get('seed')) || 1066, startObserver: q.get('observer') === '1',
      startWorldDetail: q.get('world') === 'classic' ? 'classic' : 'expanded',
      startDifficulty: GS_AI_DIFFICULTY_IDS.includes(q.get('difficulty')) ? q.get('difficulty') : 'standard',
      tutorialStep: 0, notifFilter: 'all',
      panel: 'overview', viewCountry: null, selProvince: null, selArmy: null, mapMode: q.get('mapmode') || 'political',
      histFilter: '', histType: 'all', histCountry: 'all', statCat: 'population', chartCat: 'population',
      modal: null, helpQuery: '', saves: [], legend: [],
    };
    this.game = null; this.map2d = null; this.renderer3d = null;
    this.raf = 0; this.lastFrame = 0; this.lastTopUpdate = 0; this.lastPanelUpdate = 0; this.liveDirty = true;
    this.topbarHover = false; this.sidebarHover = false; this.modalOpen = false;
    this.mp = null; this._mpStartedView = false; this._lastMpBar = 0; this._lastMpBarHtml = '';
    this.pendingConfirm = null; this.lastMouse = { x: 0, y: 0 }; this.eventPaused = false; this.lastEventCheck = 0;
    this.$ = (id) => document.getElementById(id);
    this._bound = [];
    this._lastViewUi = 0; this._lastCameraJson = ''; this._lastCameraSave = 0; this._lastTiltInput = 0; this._viewClass = null; this._lastDebug = 0;
  }

  saveSettings() { try { localStorage.setItem('gs_settings', JSON.stringify(this.settings)); } catch { /* ignore */ } }
  applySettings() {
    const s = this.settings;
    document.documentElement.style.setProperty('--gs-ui-scale', s.uiScale || 1);
    document.documentElement.style.setProperty('--gs-text-scale', s.textScale || 1);
    const app = this.$('gsApp');
    if (app) app.style.zoom = (s.uiScale && s.uiScale !== 1) ? s.uiScale : '';
    if (this.map2d) this.map2d.setToggles(s.showBorders !== false, s.showLabels !== false);
    if (this.renderer3d && this.renderer3d.ready) this.renderer3d.setGraphics({ showBorders: s.showBorders !== false, showLabels: s.showLabels !== false });
    if (this.game) {
      this.game.state.settings.showBorders = s.showBorders !== false;
      this.game.state.settings.showLabels = s.showLabels !== false;
      this.game.state.settings.colorblind = !!s.colorblind;
      this.game.autoSave = this.isMP() ? false : s.autosave !== false;
    }
    this.syncMapToggleButtons();
  }
  applyChromeLabels() {
    // Buttons that also contain an icon update only their text span; labels update directly.
    const setText = (id, text) => { const el = this.$(id); if (!el) return; const tgt = el.querySelector?.(':scope > span:not(.tb-badge)') || el; if (tgt.textContent !== text) tgt.textContent = text; };
    setText('gsNavSub', t('Grand Strategy'));
    setText('gsMapModeLabel', t('Map mode')); setText('gsToggleBorders', t('Borders')); setText('gsToggleLabels', t('Labels'));
    setText('gsView2D', t('Top-down 2D')); setText('gsView3D', t('3D view')); setText('gsTiltLabel', t('Tilt'));
    setText('gsHudTitle', t('View settings')); setText('gsQualityLabel', t('Graphics')); setText('gsWaterLabel', t('Water quality'));
    setText('gsEffectsLabel', t('Effects')); setText('gsDistLabel', t('Render distance')); setText('gsLabelDensityLabel', t('Label density'));
    setText('gsResLabel', t('Resolution scale')); setText('gsRoutesLabel', t('Trade and movement lines'));
    setText('gsShadowsLabel', t('Shadows')); setText('gsCloudsLabel', t('Clouds and daylight')); setText('gs3dReset', t('Top-down map'));
    setText('gs3dDebugToggle', t('Debug panel')); setText('gsHudHelp', t('Left-drag pans in 2D and tilts/orbits in 3D. Right-drag or Shift-drag pans. Ctrl-drag also tilts in 2D. Wheel or pinch zooms. W A S D pans, Q / E rotates, R returns to the top-down map, V switches 2D/3D view, F focuses the selected province or capital.'));
    const search = this.$('gsSearch'); if (search) search.placeholder = t('Search province or kingdom…');
    const off = this.$('gsViewState'); if (off && !this.isUnifiedActive()) off.textContent = t('2D political map');
  }
  syncMapToggleButtons() {
    const b = this.$('gsToggleBorders'); const l = this.$('gsToggleLabels');
    if (b) b.classList.toggle('on', this.settings.showBorders !== false);
    if (l) l.classList.toggle('on', this.settings.showLabels !== false);
  }
  on(el, type, fn, opts) { if (!el) return; el.addEventListener(type, fn, opts); this._bound.push([el, type, fn, opts]); }

  boot() {
    setLang(this.lang);
    this.viewCtx = { game: null, state: null, ui: this.ui, lang: this.lang, langs: LANGS };
    this.map2d = new Map2D(this.$('gsMap'), this.$('gsMinimap'), {
      onSelect: (p) => this.selectProvince(p.id),
      onHover: (p, x, y) => this.onHover2D(p, x, y),
      onHoverMove: (x, y) => { this.lastMouse = { x, y }; const tip = this.$('gsTip'); if (tip && !tip.classList.contains('hidden')) { tip.style.left = Math.min(window.innerWidth - 310, x + 16) + 'px'; tip.style.top = Math.min(window.innerHeight - 100, y + 16) + 'px'; } },
      onBackground: () => {},
    });
    this.applySettings();
    this.bindStatic();
    this.populateMapModes();
    this.applyChromeLabels();
    this.syncHudToggle();
    ensureSkipLink(document, t('Skip to the realm panel'));
    decorateStaticControls(document, { gsSearch: t('Search province or kingdom…'), gsMapMode: t('Map mode') });
    decoratePanelRegion(this.$('gsContent'), t('Realm panel'));
    syncHiddenFocus(document.body);
    if (this.autoParam) {
      this.startGame({ scenarioId: this.ui.startScenario, countryId: this.ui.startCountry, seed: this.ui.startSeed, observer: this.ui.startObserver, difficulty: this.ui.startDifficulty, worldDetail: this.ui.startWorldDetail });
    } else {
      this.renderStart();
    }
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame((n) => this.frame(n));
  }
  populateMapModes() {
    const sel = this.$('gsMapMode'); if (!sel) return;
    sel.innerHTML = GS_MAP_MODES.map(m => `<option value="${m.id}">${esc(t(m.name))}</option>`).join('');
    if (!GS_MAP_MODES.some(m => m.id === this.ui.mapMode)) this.ui.mapMode = 'political';
    sel.value = this.ui.mapMode;
  }
  renderStart() {
    this.ui.screen = 'start';
    this._mpStartedView = false;
    this.$('gsGame').classList.add('hidden');
    this.$('gsMpBar')?.classList.add('hidden');
    const st = this.$('gsStart'); st.classList.remove('hidden');
    st.innerHTML = renderStartScreen(this.game?.state || null, this.ui);
    const anchor = st.querySelector('.start-load');
    if (anchor) anchor.insertAdjacentHTML('afterend', renderMPStartCard());
    else st.querySelector('.start-side')?.insertAdjacentHTML('beforeend', renderMPStartCard());
    decorateStaticControls(st);
    syncHiddenFocus(st);
  }
  readStartInputs() {
    const seedEl = this.$('gsStartSeed'); if (seedEl) this.ui.startSeed = Number(seedEl.value) || 1066;
    const obsEl = this.$('gsStartObserver'); if (obsEl) this.ui.startObserver = !!obsEl.checked;
  }

  bindStatic() {
    const $ = this.$;
    document.addEventListener('click', (e) => {
      const cmdEl = e.target.closest?.('[data-gs-cmd]');
      if (cmdEl) { e.preventDefault(); try { this.issueCmd(JSON.parse(cmdEl.dataset.gsCmd)); } catch (err) { this.toast('Invalid command.', 'bad'); } return; }
      const actEl = e.target.closest?.('[data-gs-act]');
      if (actEl) { e.preventDefault(); this.handleAct(actEl.dataset.gsAct, actEl, e); }
    });
    document.addEventListener('change', (e) => this.onChange(e));
    document.addEventListener('input', (e) => this.onInput(e));
    window.addEventListener('mousemove', (e) => { this.lastMouse = { x: e.clientX, y: e.clientY }; });
    this.topbarHover = false; this.sidebarHover = false;
    const tb = $('gsTopbar'); const sb = $('gsSidebar');
    tb?.addEventListener('mouseenter', () => { this.topbarHover = true; });
    tb?.addEventListener('mouseleave', () => { this.topbarHover = false; });
    sb?.addEventListener('mouseenter', () => { this.sidebarHover = true; });
    sb?.addEventListener('mouseleave', () => { this.sidebarHover = false; });
    $('gsMapMode')?.addEventListener('change', (e) => this.applyMapMode(e.target.value));
    $('gsToggleBorders')?.addEventListener('click', () => { this.settings.showBorders = this.settings.showBorders === false; this.saveSettings(); this.applySettings(); this.map2d.invalidate(); if (this.renderer3d) { this.renderer3d.rebuildBorders(); } this.renderTopOnly(); });
    $('gsToggleLabels')?.addEventListener('click', () => { this.settings.showLabels = this.settings.showLabels === false; this.saveSettings(); this.applySettings(); this.map2d.invalidate(); this.renderTopOnly(); });
    $('gsZoomIn')?.addEventListener('click', () => this.zoomBy(1.25));
    $('gsZoomOut')?.addEventListener('click', () => this.zoomBy(0.8));
    $('gsFocusCap')?.addEventListener('click', () => this.focusCapital());
    $('gsSearch')?.addEventListener('change', (e) => this.searchPick(e.target.value));
    $('gsSearch')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.searchPick(e.target.value); } });
    $('gsMap')?.addEventListener('contextmenu', (e) => e.preventDefault());
    $('gsView2D')?.addEventListener('click', () => this.setViewPreset('2d'));
    $('gsView3D')?.addEventListener('click', () => this.setViewPreset('3d'));
    $('gs3dReset')?.addEventListener('click', () => this.setViewPreset('2d'));
    $('gsTilt')?.addEventListener('input', (e) => { this._lastTiltInput = performance.now(); this.setTiltFromSlider(Number(e.target.value)); });
    $('gs3dHudToggle')?.addEventListener('click', () => this.toggleHud());
    $('gs3dDebugToggle')?.addEventListener('click', () => $('gs3dDebug')?.classList.toggle('hidden'));
    $('gs3dQuality')?.addEventListener('change', (e) => this.change3DGraphics({ quality: e.target.value }, true));
    $('gs3dWater')?.addEventListener('input', (e) => this.change3DGraphics({ waterQuality: Number(e.target.value) }));
    $('gs3dEffects')?.addEventListener('change', (e) => this.change3DGraphics({ effects: e.target.checked }));
    $('gs3dDist')?.addEventListener('input', (e) => this.change3DGraphics({ renderDistance: Number(e.target.value) }));
    $('gs3dLabelsRange')?.addEventListener('input', (e) => this.change3DGraphics({ labelDensity: Number(e.target.value) }));
    $('gs3dRes')?.addEventListener('input', (e) => this.change3DGraphics({ resolutionScale: Number(e.target.value) }));
    $('gs3dRoutes')?.addEventListener('change', (e) => this.change3DGraphics({ showRoutes: e.target.checked }));
    $('gs3dShadows')?.addEventListener('change', (e) => this.change3DGraphics({ shadows: e.target.checked }));
    $('gs3dClouds')?.addEventListener('change', (e) => this.change3DGraphics({ clouds: e.target.checked, timeOfDay: e.target.checked }));
    window.addEventListener('resize', () => { this.map2d?.invalidate(); });
    window.addEventListener('keydown', (e) => this.onKey(e));
  }
  syncHudToggle() {
    const body = this.$('gs3dHudBody'); const btn = this.$('gs3dHudToggle');
    if (body) body.classList.toggle('hidden', !this.ui.hudOpen);
    if (btn) btn.setAttribute('aria-expanded', this.ui.hudOpen ? 'true' : 'false');
    btn?.classList.toggle('hud-open', this.ui.hudOpen);
  }
  toggleHud() { this.ui.hudOpen = !this.ui.hudOpen; this.syncHudToggle(); }
  onKey(e) {
    const modal = this.$('gsModal');
    if (this.modalOpen) {
      const policy = escapePolicy(e, { modalOpen: true, kind: this.ui.modal });
      if (policy === 'close') { e.preventDefault?.(); this.closeModal(); return; }
      if (policy === 'ignore') { if (e.key === 'Escape' || e.code === 'Escape') e.preventDefault?.(); return; }
      if (e.key === 'Tab') { trapTabKey(e, modal); return; }
      return;
    }
    if (isTypingTarget(e.target)) return;
    if (!this.game || this.ui.screen !== 'game') return;
    const unified = this.isUnifiedActive();
    const action = shortcutForEvent(e, { unified });
    if (!action) return;
    switch (action) {
      case 'pause': e.preventDefault?.(); this.issueCmd({ type: 'togglePause' }); break;
      case 'speed': {
        const m = /^(?:Digit|Numpad)([1-5])$/.exec(e.code || '');
        if (m) { e.preventDefault?.(); this.issueCmd({ type: 'setSpeed', speed: Number(m[1]) }); }
        break;
      }
      case 'nextMapMode': e.preventDefault?.(); this.cycleMapMode(); break;
      case 'borders': e.preventDefault?.(); this.$('gsToggleBorders')?.click(); break;
      case 'labels': e.preventDefault?.(); this.$('gsToggleLabels')?.click(); break;
      case 'focusCapital': e.preventDefault?.(); if (unified && this.ui.selProvince) this.renderer3d.focusProvince(this.ui.selProvince, true); else this.focusCapital(); break;
      case 'focusMapControls': e.preventDefault?.(); focusMapControls(); break;
      case 'prevPanel': case 'nextPanel': {
        e.preventDefault?.();
        const ids = PANELS.map(p => p.id);
        const next = nextPanelId(ids, this.ui.panel, action === 'nextPanel' ? 1 : -1);
        if (next) { this.ui.panel = next; this.renderAll(true); const box = this.$('gsContent'); if (box) { box.focus?.(); box.scrollTop = 0; } }
        break;
      }
      case 'notifications': e.preventDefault?.(); this.openNotifications(); break;
      case 'tutorial': e.preventDefault?.(); this.openTutorial(0); break;
      case 'help': e.preventDefault?.(); this.openHelp(); break;
      case 'saves': e.preventDefault?.(); this.openSaves(); break;
      case 'zoomIn': e.preventDefault?.(); this.zoomBy(1.2); break;
      case 'zoomOut': e.preventDefault?.(); this.zoomBy(0.84); break;
      case 'pan': {
        if (unified) break;
        e.preventDefault?.();
        const dx = (e.code === 'ArrowRight' || e.code === 'KeyD') ? 70 : (e.code === 'ArrowLeft' || e.code === 'KeyA') ? -70 : 0;
        const dy = (e.code === 'ArrowDown' || e.code === 'KeyS') ? 70 : (e.code === 'ArrowUp' || e.code === 'KeyW') ? -70 : 0;
        this.map2d?.panBy(dx, dy);
        break;
      }
      default: break;
    }
  }
  cycleMapMode() { const ids = GS_MAP_MODES.map(m => m.id); const i = ids.indexOf(this.ui.mapMode); this.applyMapMode(ids[(i + 1) % ids.length]); }
  applyMapMode(mode) {
    if (!GS_MAP_MODES.some(m => m.id === mode)) return;
    this.ui.mapMode = mode;
    if (this.$('gsMapMode')) this.$('gsMapMode').value = mode;
    this.map2d?.setMode(mode);
    if (this.renderer3d) this.renderer3d.setMapMode(mode);
    if (this.game) {
      this.game.state.settings.mapMode = mode;
      this.onHover2D(null);
      this.renderAll(true);
    }
  }
  zoomBy(f) { if (this.isUnifiedActive()) this.renderer3d.camera.zoomSmooth(f > 1 ? -1 : 1); else this.map2d?.zoomBy(f); }
  focusCapital() {
    if (!this.game) return;
    const s = this.game.state; const meId = this.game.playerId; const c = meId ? s.countries[meId] : null;
    const pid = c ? c.capital : null;
    if (!pid) return;
    if (this.isUnifiedActive()) this.renderer3d.focusProvince(pid, true); else { this.map2d.focusProvince(pid, 2.2); }
    this.selectProvince(pid);
  }
  searchPick(query) {
    if (!this.game || !query) return;
    const s = this.game.state; const q = String(query).toLowerCase().trim();
    const prov = Object.values(s.provinces).find(p => (t(p.name) || '').toLowerCase().includes(q) || p.id.toLowerCase().includes(q) || p.name.toLowerCase().includes(q));
    const country = Object.values(s.countries).find(c => (t(c.name) || '').toLowerCase().includes(q) || c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q));
    if (prov && (!country || (t(prov.name) || '').toLowerCase().startsWith(q))) {
      if (this.isUnifiedActive()) this.renderer3d.focusProvince(prov.id, true); else this.map2d.focusProvince(prov.id, 2.3);
      this.selectProvince(prov.id);
    } else if (country) {
      this.ui.viewCountry = country.id; this.ui.panel = 'overview';
      const cap = s.provinces[country.capital];
      if (cap) { if (this.isUnifiedActive()) this.renderer3d.focusProvince(cap.id, true); else this.map2d.focusProvince(cap.id, 1.6); }
      this.renderAll(true);
    } else this.toast(t('No province or kingdom matches that name.'), 'bad');
  }
  populateSearchList() {
    if (!this.game) return;
    const s = this.game.state; const dl = this.$('gsSearchList'); if (!dl) return;
    const names = [...Object.values(s.countries).map(c => t(c.name)), ...Object.values(s.provinces).map(p => t(p.name))];
    dl.innerHTML = [...new Set(names)].sort().map(n => `<option value="${esc(n)}"></option>`).join('');
  }

  // ================================================================ start and load game
  startGame({ scenarioId, countryId, seed, observer, difficulty, worldDetail, state = null }) {
    this.teardownRenderer();
    this.ui.fallback3d = false; this.ui.fallbackReason = '';
    const diff = GS_AI_DIFFICULTY_IDS.includes(difficulty) ? difficulty : (GS_AI_DIFFICULTY_IDS.includes(this.ui.startDifficulty) ? this.ui.startDifficulty : 'standard');
    if (state) {
      this.game = new GrandStrategyGame({ state, storage: localStorage, autoSave: this.settings.autosave });
    } else {
      const wd = worldDetail === 'classic' ? 'classic' : (this.ui.startWorldDetail === 'classic' && worldDetail == null ? 'classic' : 'expanded');
      this.game = new GrandStrategyGame({ scenarioId, seed, playerId: observer ? null : countryId, observer, difficulty: diff, worldDetail: worldDetail || wd, storage: localStorage, autoSave: this.settings.autosave });
    }
    const s = this.game.state;
    if (!GS_AI_DIFFICULTY_IDS.includes(s.settings.difficulty)) s.settings.difficulty = state ? 'standard' : diff;
    this.ui.startDifficulty = s.settings.difficulty;
    s.settings.showBorders = this.settings.showBorders !== false;
    s.settings.showLabels = this.settings.showLabels !== false;
    s.settings.colorblind = !!this.settings.colorblind;
    if (!state) s.settings.mapMode = GS_MAP_MODES.some(m => m.id === this.ui.mapMode) ? this.ui.mapMode : 'political';
    if (s.settings.mapMode && GS_MAP_MODES.some(m => m.id === s.settings.mapMode)) this.ui.mapMode = s.settings.mapMode;
    else this.ui.mapMode = 'political';
    if (this.$('gsMapMode')) this.$('gsMapMode').value = this.ui.mapMode;
    this.ui.screen = 'game'; this.ui.panel = 'overview'; this.ui.viewCountry = s.playerId || null;
    this.ui.selProvince = null; this.ui.selArmy = null; this.ui.histFilter = ''; this.ui.histType = 'all'; this.ui.histCountry = 'all';
    this.ui.eventPaused = false; this.eventPaused = false;
    this.$('gsStart').classList.add('hidden');
    this.$('gsGame').classList.remove('hidden');
    this.viewCtx = { game: this.game, state: s, ui: this.ui, lang: this.lang, langs: LANGS };
    this.map2d.setGame(this.game);
    this.map2d.setMode(this.ui.mapMode);
    this.map2d.setToggles(this.settings.showBorders !== false, this.settings.showLabels !== false);
    this.map2d.setSelection(null, this.ui.viewCountry);
    this.populateSearchList();
    this.applySettings();
    this._lastSigCheck = 0;
    this.liveDirty = true;
    this.renderAll(true);
    const savedCamera = s.settings.camera || this.settings.camera || null;
    const initialMode = savedCamera ? 'saved' : (this.ui.startIn3D ? '3d' : '2d');
    this.ui.startIn3D = false;
    this.enableUnifiedMap(initialMode, savedCamera);
    this.updateViewUi(true);
    // First-game guidance appears once, unless tutorials are disabled. It never pauses or changes state.
    if (!state && !s.observer && this.settings.tutorials !== false) {
      let seen = false; try { seen = localStorage.getItem('gs_tutorial_seen') === '1'; } catch { seen = false; }
      if (!seen) { try { localStorage.setItem('gs_tutorial_seen', '1'); } catch { /* ignore */ } setTimeout(() => { if (this.game && this.ui.screen === 'game' && !this.modalOpen) this.openTutorial(0); }, 650); }
    }
  }
  isUnifiedActive() { return !!(this.renderer3d && !this.ui.fallback3d && this.renderer3d.ready); }
  teardownRenderer() {
    if (this.renderer3d) { try { this.renderer3d.dispose(); } catch { /* ignore */ } this.renderer3d = null; }
    this.$('gsMap3d')?.classList.add('hidden'); this.$('gs3dLabels')?.classList.add('hidden');
    this.$('gs3dHud')?.classList.add('hidden'); this.$('gs3dDebug')?.classList.add('hidden'); this.$('gs3dFallback')?.classList.add('hidden');
    const app = this.$('gsApp'); app?.classList.remove('gs-webgl', 'gs-transition', 'gs-fallback-2d');
    this._viewClass = null; this._lastCameraJson = ''; this._lastViewUi = 0;
  }
  // The WebGL2 world map is the primary view. The Canvas 2D map is the fallback when WebGL2 fails or is lost.
  enableUnifiedMap(initialMode = '2d', savedCamera = null) {
    if (!this.game) return false;
    if (this.ui.fallback3d) { this.showFallback(this.ui.fallbackReason || 'WebGL2 is not supported by this browser or device.'); return false; }
    if (!this.renderer3d) {
      if (!webgl2Supported()) { this.ui.fallback3d = true; this.ui.fallbackReason = 'WebGL2 is not supported by this browser or device.'; this.showFallback(this.ui.fallbackReason); return false; }
      const canvas = this.$('gsMap3d');
      const r = new Renderer3D(canvas, {
        labelCanvas: this.$('gs3dLabels'), graphics: this.settings.graphics3d,
        onSelect: (id) => this.selectProvince(id),
        onHover: (id) => this.hover3D(id),
        onContextLost: (reason) => this.handleContextLost(reason),
        onContextRestored: () => this.handleContextRestored(),
        onBackground: () => {},
      });
      const init = r.init();
      if (!init.ok) { this.ui.fallback3d = true; this.ui.fallbackReason = init.reason || 'WebGL2 context could not be created.'; this.showFallback(this.ui.fallbackReason); return false; }
      this.renderer3d = r;
    }
    const r = this.renderer3d;
    r.setGame(this.game);
    r.setMapMode(this.ui.mapMode);
    r.setSelection(this.ui.selProvince, this.ui.viewCountry);
    r.setGraphics(this.settings.graphics3d);
    if (initialMode === '3d') r.setViewPreset('3d', true);
    else if (initialMode === 'saved') {
      if (!this.game.state.settings.camera && savedCamera) r.setCameraState(savedCamera, true);
      if (savedCamera) this.game.state.settings.camera = savedCamera;
    } else if (initialMode === 'keep') {
      // Context restoration keeps the player's pre-loss camera (2D, 3D or in between).
      if (savedCamera) { r.setCameraState(savedCamera, true); this.game.state.settings.camera = savedCamera; }
    } else r.camera.setViewPreset('2d', true);
    r.refresh();
    r.start();
    this.$('gs3dFallback')?.classList.add('hidden');
    this.$('gsMap')?.classList.add('hidden');
    this.$('gsMap3d')?.classList.remove('hidden');
    this.$('gs3dLabels')?.classList.remove('hidden');
    this.$('gs3dHud')?.classList.remove('hidden');
    this.$('gsMinimap')?.closest('.gs-minimap-wrap')?.classList.add('hidden');
    const app = this.$('gsApp'); app?.classList.add('gs-webgl'); app?.classList.remove('gs-fallback-2d', 'gs-transition');
    this.sync3DControls();
    this.syncHudToggle();
    this._viewClass = null; this._lastCameraJson = '';
    this.updateViewUi(true, true);
    this.renderAll(true);
    return true;
  }
  // Controlled fallback: the Canvas 2D map keeps working with the same state and saves.
  showFallback(reason) {
    this.ui.fallback3d = true; this.ui.fallbackReason = reason || '';
    if (this.renderer3d) { try { this.renderer3d.stop(); } catch { /* ignore */ } }
    const fb = this.$('gs3dFallback');
    if (fb) {
      fb.innerHTML = `<h3>${esc(t('The full world view is not available on this device.'))}</h3><p>${esc(t('The 2D political map uses the same save and simulation. Nothing was lost.'))}</p>${reason ? `<p class="small muted">${esc(reason)}</p>` : ''}<div class="gs-actions"><button class="gs-btn primary" id="gsFallback2d">${esc(t('Continue with 2D map'))}</button><button class="gs-btn" id="gsRetry3d">${esc(t('Retry 3D view'))}</button></div>`;
      fb.classList.remove('hidden');
      fb.querySelector('#gsFallback2d')?.addEventListener('click', () => { fb.classList.add('hidden'); });
      fb.querySelector('#gsRetry3d')?.addEventListener('click', () => { this.retryUnified(); });
    }
    this.$('gsMap')?.classList.remove('hidden');
    this.$('gsMap3d')?.classList.add('hidden'); this.$('gs3dLabels')?.classList.add('hidden'); this.$('gs3dHud')?.classList.add('hidden'); this.$('gs3dDebug')?.classList.add('hidden');
    this.$('gsMinimap')?.closest('.gs-minimap-wrap')?.classList.remove('hidden');
    const app = this.$('gsApp'); app?.classList.remove('gs-webgl', 'gs-mode-3d', 'gs-transition'); app?.classList.add('gs-mode-2d', 'gs-fallback-2d');
    this.ui.mode3d = false;
    this.map2d?.invalidate();
    this.updateViewUi(true);
    this.renderAll(true);
  }
  retryUnified() {
    this.ui.fallback3d = false; this.ui.fallbackReason = '';
    this.teardownRenderer();
    if (this.game) this.enableUnifiedMap('2d');
  }
  handleContextLost(reason) {
    this.persistCamera(true);
    this.showFallback(reason || 'WebGL context was lost.');
    this.toast(t('WebGL context was lost. Switched to the 2D map; the game and saves are unchanged.'), 'warn');
  }
  // 1.9.0: when the browser restores the WebGL context, the renderer rebuilds its resources and the unified map resumes.
  handleContextRestored() {
    if (!this.renderer3d || !this.renderer3d.ready) return;
    this.ui.fallback3d = false; this.ui.fallbackReason = '';
    const fb = this.$('gs3dFallback'); if (fb) fb.classList.add('hidden');
    const cam = this.game?.state?.settings?.camera || this.settings.camera || null;
    if (this.game) this.enableUnifiedMap('keep', cam);
    this.toast(t('The 3D world view was restored.'), 'good');
  }
  // Compatibility helper for older callers/tests: switches smooth camera presets instead of a hard scene swap.
  setMode3D(on) {
    if (on) this.setViewPreset('3d'); else this.setViewPreset('2d');
  }
  setViewPreset(mode) {
    if (this.isUnifiedActive()) {
      this.renderer3d.setViewPreset(mode, false);
      this.updateViewUi(true);
    } else if (mode === '3d' && this.ui.fallback3d) {
      this.retryUnified();
      if (this.isUnifiedActive()) this.renderer3d.setViewPreset('3d', false);
    } else if (mode === '2d' && this.map2d) {
      this.map2d.invalidate();
    }
  }
  setTiltFromSlider(value) {
    if (this.isUnifiedActive()) { this.renderer3d.setTiltNorm(value / 100); this.updateViewUi(true); }
  }
  syncViewUi(force = false, instant = false) {
    if (!this.game) return;
    const now = performance.now();
    if (!force && now - this._lastViewUi < 90) return;
    this._lastViewUi = now;
    if (this.isUnifiedActive()) {
      const r = this.renderer3d;
      const info = r.getViewInfo();
      const is3d = info.blend >= 0.5;
      this.ui.mode3d = is3d;
      const mode = info.mode;
      if (instant || this._viewClass !== mode) {
        this._viewClass = mode;
        const app = this.$('gsApp');
        app?.classList.toggle('gs-mode-3d', is3d); app?.classList.toggle('gs-mode-2d', !is3d); app?.classList.toggle('gs-transition', mode === 'transition');
      }
      const stateEl = this.$('gsViewState');
      const label = mode === '3d' ? t('3D world view') : mode === '2d' ? t('2D political map') : t('Transitioning view');
      if (stateEl && stateEl.textContent !== label) stateEl.textContent = label;
      const on2 = this.$('gsView2D'), on3 = this.$('gsView3D');
      on2?.classList.toggle('on', !is3d);
      on3?.classList.toggle('on', is3d);
      const tb2 = this.$('gsTopbar')?.querySelector('[data-gs-act="view-2d"]'), tb3 = this.$('gsTopbar')?.querySelector('[data-gs-act="view-3d"]');
      tb2?.classList.toggle('on', !is3d); tb3?.classList.toggle('on', is3d);
      if (now - this._lastTiltInput > 350) {
        const tilt = this.$('gsTilt'); if (tilt && document.activeElement !== tilt) { const v = String(Math.round(info.tiltNorm * 100)); if (tilt.value !== v) tilt.value = v; }
      }
      this.persistCamera(false, now);
      if (!force && now - this._lastDebug > 350) {
        this._lastDebug = now;
        const dbg = this.$('gs3dDebug');
        if (dbg && !dbg.classList.contains('hidden')) dbg.textContent = JSON.stringify(r.getDebug(), null, 1);
      }
    } else {
      this.ui.mode3d = false;
      const label = this.$('gsViewState'); if (label) label.textContent = t('2D political map');
      this.$('gsView2D')?.classList.add('on'); this.$('gsView3D')?.classList.remove('on');
    }
  }
  updateViewUi(force = false, instant = false) { this.syncViewUi(force, instant); }
  persistCamera(force = false, now = performance.now()) {
    if (!this.isUnifiedActive() || !this.game) return;
    const cam = this.renderer3d.getCameraState();
    const js = JSON.stringify(cam);
    if (js === this._lastCameraJson && !force) return;
    this._lastCameraJson = js;
    this.settings.camera = cam;
    this.game.state.settings.camera = cam;
    if (force || now - this._lastCameraSave > 1200) { this._lastCameraSave = now; this.saveSettings(); }
  }
  change3DGraphics(patch, fromPreset = false) {
    let g = { ...this.settings.graphics3d, ...patch };
    if (fromPreset && patch.quality !== 'custom') {
      g = { ...resolveGraphics({ ...g, quality: patch.quality }), quality: patch.quality };
    } else if (!fromPreset && patch.quality === undefined && g.quality !== 'custom') {
      g.quality = 'custom';
    }
    this.settings.graphics3d = g; this.saveSettings();
    if (this.renderer3d) this.renderer3d.setGraphics(g);
    this.sync3DControls();
  }
  sync3DControls() {
    const g = this.settings.graphics3d;
    const q = this.$('gs3dQuality'); if (q) q.value = g.quality || 'medium';
    const set = (id, v) => { const el = this.$(id); if (el && el.type !== 'checkbox') el.value = v; else if (el) el.checked = !!v; };
    set('gs3dWater', g.waterQuality); set('gs3dEffects', g.effects); set('gs3dDist', g.renderDistance);
    set('gs3dLabelsRange', g.labelDensity); set('gs3dRes', g.resolutionScale); set('gs3dRoutes', g.showRoutes !== false);
    set('gs3dShadows', g.shadows !== false); set('gs3dClouds', g.clouds !== false && g.timeOfDay !== false);
  }
  hover3D(id) {
    const tip = this.$('gsTip'); if (!tip) return;
    if (!id || !this.game) { tip.classList.add('hidden'); return; }
    const p = this.game.state.provinces[id]; if (!p) { tip.classList.add('hidden'); return; }
    tip.innerHTML = tooltipForProvince(this.game.state, p);
    tip.classList.remove('hidden');
    tip.style.left = Math.min(window.innerWidth - 310, this.lastMouse.x + 16) + 'px';
    tip.style.top = Math.min(window.innerHeight - 110, this.lastMouse.y + 16) + 'px';
  }
  onHover2D(p, x, y) {
    const tip = this.$('gsTip'); if (!tip) return;
    if (!p || !this.game) { tip.classList.add('hidden'); return; }
    tip.innerHTML = tooltipForProvince(this.game.state, p);
    tip.classList.remove('hidden');
    tip.style.left = Math.min(window.innerWidth - 310, (x ?? this.lastMouse.x) + 16) + 'px';
    tip.style.top = Math.min(window.innerHeight - 110, (y ?? this.lastMouse.y) + 16) + 'px';
  }
  selectProvince(id) {
    if (!this.game) return;
    const p = this.game.state.provinces[id]; if (!p) return;
    this.ui.selProvince = id; this.ui.panel = 'province';
    this.map2d.setMode(this.ui.mapMode); // triggers base rebuild with selection
    this.map2d.setSelection(id, this.ui.viewCountry);
    if (this.renderer3d) this.renderer3d.setSelection(id, this.ui.viewCountry);
    this.renderAll(true);
    this.onHover2D(null);
  }

  // ================================================================ rendering
  renderTopOnly() {
    if (!this.game) return;
    this.viewCtx = { game: this.game, state: this.game.state, ui: this.ui, lang: this.lang, langs: LANGS };
    this.ui.legend = mapLegend(this.ui.mapMode, this.game.state);
    this.$('gsTopbar').innerHTML = renderTopbar(this.viewCtx);
    this.$('gsLegend').innerHTML = renderLegend(this.viewCtx) + routeLegendHtml(this.viewCtx);
    syncNavAria(this.$('gsNav'));
    syncHiddenFocus(document.body);
    this.syncMPBar();
  }
  // Live refresh of the top bar without replacing buttons, so clicks are never lost while the clock runs.
  updateTopbarLive() {
    if (!this.game) return;
    const tb = this.$('gsTopbar'); if (!tb) return;
    this.viewCtx = { game: this.game, state: this.game.state, ui: this.ui, lang: this.lang, langs: LANGS };
    const temp = document.createElement('div'); temp.innerHTML = renderTopbar(this.viewCtx);
    for (const sel of ['.tb-nation', '.tb-date', '.tb-res', '.tb-obj']) {
      const a = tb.querySelector(sel), b = temp.querySelector(sel);
      if (a && b && a.innerHTML !== b.innerHTML) a.innerHTML = b.innerHTML;
    }
    const oldTime = tb.querySelector('.tb-time'), newTime = temp.querySelector('.tb-time');
    if (oldTime && newTime) {
      const op = oldTime.querySelector('[data-gs-cmd*="togglePause"]'), np = newTime.querySelector('[data-gs-cmd*="togglePause"]');
      if (op && np) { if (op.innerHTML !== np.innerHTML) op.innerHTML = np.innerHTML; if (op.className !== np.className) op.className = np.className; }
      const os = oldTime.querySelectorAll('.tb-btn.speed'), ns = newTime.querySelectorAll('.tb-btn.speed');
      ns.forEach((nb, i) => { const ob = os[i]; if (ob) { if (ob.className !== nb.className) ob.className = nb.className; } });
      const ol = oldTime.querySelector('.tb-paused'), nl = newTime.querySelector('.tb-paused');
      if (nl && !ol) { const sp = document.createElement('span'); sp.className = 'tb-paused'; sp.textContent = t('Paused'); oldTime.appendChild(sp); }
      else if (!nl && ol) ol.remove();
    }
    const oldAct = tb.querySelector('.tb-actions'), newAct = temp.querySelector('.tb-actions');
    if (oldAct && newAct) {
      const pairs = [['[data-gs-act="notifications"]']];
      for (const [sel] of pairs) {
        const ob = oldAct.querySelector(sel), nb = newAct.querySelector(sel);
        if (ob && nb) { if (ob.innerHTML !== nb.innerHTML) ob.innerHTML = nb.innerHTML; if (ob.className !== nb.className) ob.className = nb.className; }
      }
    }
  }
  renderContent() {
    if (!this.game) return;
    this.viewCtx = { game: this.game, state: this.game.state, ui: this.ui, lang: this.lang, langs: LANGS };
    if (!PANELS.some(p => p.id === this.ui.panel) && this.ui.panel !== 'province') this.ui.panel = 'overview';
    const box = this.$('gsContent'); const scroll = box ? box.scrollTop : 0;
    if (!box) return;
    box.innerHTML = renderPanel(this.viewCtx, this.ui.panel);
    box.scrollTop = scroll;
    const panelDef = PANELS.find(p => p.id === this.ui.panel);
    decoratePanelRegion(box, t(panelDef?.name || 'Realm panel'));
    if (this.ui.panel === 'statistics') this.drawChart();
  }
  renderAll(force = false) {
    if (!this.game) return;
    this.viewCtx = { game: this.game, state: this.game.state, ui: this.ui, lang: this.lang, langs: LANGS };
    this.ui.legend = mapLegend(this.ui.mapMode, this.game.state);
    this.$('gsTopbar').innerHTML = renderTopbar(this.viewCtx);
    this.$('gsNav').innerHTML = renderNav(this.viewCtx);
    this.$('gsLegend').innerHTML = renderLegend(this.viewCtx) + routeLegendHtml(this.viewCtx);
    this.renderContent();
    syncNavAria(this.$('gsNav'));
    syncHiddenFocus(document.body);
    this.syncMPBar();
  }
  drawChart() {
    const s = this.game?.state; const meId = this.game?.playerId; const c = meId ? s?.countries[meId] : null;
    const cv = this.$('gsStatChart'); if (!cv || !c) return;
    const ctx = cv.getContext('2d'); const w = cv.width, h = cv.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#1b1610'; ctx.fillRect(0, 0, w, h);
    const cat = this.ui.chartCat || 'population';
    const snaps = (s.stats?.yearly || []).map(y => ({ year: y.year, v: y.countries?.[c.id]?.[cat] ?? null })).filter(x => x.v != null);
    // add current live value for the current year
    let current = null;
    if (cat === 'population') current = Object.values(s.provinces).filter(p => p.owner === c.id).reduce((n, p) => n + p.population, 0);
    else if (cat === 'economy') current = (c.economy.lastMonth ? c.economy.lastMonth.totalIncome : 0) * 12;
    else if (cat === 'prestige') current = c.prestige;
    else if (cat === 'treasury') current = c.treasury;
    else if (cat === 'army') current = s.armies.filter(a => a.country === c.id).reduce((n, a) => n + a.strength, 0);
    else if (cat === 'output') current = countryProvinces(s, c.id).reduce((n, p) => n + p.economy * (p.population / 1000) * 0.045 + (p.tradeIncome || 0) * 0.2, 0);
    else if (cat === 'industry') current = c.industrialization?.level || 0;
    else if (cat === 'stability') current = c.stability;
    else if (cat === 'legitimacy') current = c.legitimacy;
    if (current != null) { const last = snaps[snaps.length - 1]; if (last && last.year === s.date.year) last.v = current; else snaps.push({ year: s.date.year, v: current }); }
    const padL = 52, padR = 14, padT = 16, padB = 24;
    ctx.strokeStyle = 'rgba(217,179,95,0.2)'; ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const y = padT + (h - padT - padB) * i / 4; ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke(); }
    if (!snaps.length) { ctx.fillStyle = '#b7a788'; ctx.font = '12px Georgia'; ctx.fillText('No yearly data yet.', padL, h / 2); return; }
    const vals = snaps.map(x => x.v); let min = Math.min(...vals), max = Math.max(...vals);
    if (min === max) { min = Math.min(0, min * 0.8); max = max + Math.max(10, Math.abs(max) * 0.2); }
    const px = (i) => padL + (snaps.length === 1 ? 0.5 : i / (snaps.length - 1)) * (w - padL - padR);
    const py = (v) => padT + (1 - (v - min) / (max - min || 1)) * (h - padT - padB);
    ctx.fillStyle = '#c9b98f'; ctx.font = '10px Georgia'; ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) { const v = max - (max - min) * i / 4; ctx.fillText(fmt(v, v >= 1000 ? 0 : 1), padL - 5, padT + (h - padT - padB) * i / 4 + 3); }
    ctx.textAlign = 'left'; ctx.fillText(String(snaps[0].year), padL, h - 7);
    ctx.textAlign = 'right'; ctx.fillText(String(snaps[snaps.length - 1].year), w - padR, h - 7);
    ctx.beginPath(); snaps.forEach((x, i) => { const X = px(i), Y = py(x.v); if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y); });
    ctx.strokeStyle = '#f0d48f'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#d9b35f'; for (let i = 0; i < snaps.length; i++) { ctx.beginPath(); ctx.arc(px(i), py(snaps[i].v), 2.2, 0, Math.PI * 2); ctx.fill(); }
  }

  // ================================================================ command and action handling
  reasonText(reason, fallback = 'That action is not possible.') {
    const raw = String(reason || fallback);
    const direct = t(raw); if (direct !== raw) return direct;
    const i = raw.indexOf(': ');
    if (i > 0) { const head = raw.slice(0, i); const th = t(head); if (th !== head) return `${th}: ${raw.slice(i + 2)}`; }
    return raw;
  }
  issueCmd(cmd) {
    if (!this.game || !cmd) return;
    const session = this.isMP() ? this.mp.session : null;
    const res = session ? session.issueCommand(cmd) : this.game.dispatchCommand(this.game.playerId, cmd);
    if (!res) return res;
    if (!res.ok) { this.toast(this.reasonText(res.reason, 'That action is not possible.'), 'bad'); return res; }
    const timeCmd = cmd.type === 'setSpeed' || cmd.type === 'togglePause' || cmd.type === 'pause' || cmd.type === 'resume';
    if (res.pending) {
      if (!timeCmd) this.liveDirty = true;
      this.syncMPBar();
      return res;
    }
    this.commandToast(cmd, res);
    if (!timeCmd) this.liveDirty = true;
    if (this.ui.modal === 'saves' && cmd.type === 'load-slot') return res;
    if (cmd.type === 'resolveEvent') { /* modal handled in handleAct */ return res; }
    this.renderAll(true);
    return res;
  }
  commandToast(cmd, res) {
    if (!res) return;
    if (res.counteroffer && res.counteroffer.sweetener != null) this.toast(`${t('Counter-offer')}: ${fmt(res.counteroffer.sweetener)} ${t('Gold')} ${t('sweetener')}.`, 'warn');
    else if (res.accepted === false) this.toast(`${t('Offer declined')}: ${this.reasonText(res.reason || '')}`, 'warn');
    else if (res.accepted === true) this.toast(t('Offer accepted.'), 'good');
    else if (cmd.type === 'recruitArmy') this.toast(t('Army recruited.'), 'good');
    else if (cmd.type === 'buildFleet') this.toast(t('Fleet built.'), 'good');
    else if (cmd.type === 'createFrontline') this.toast(t('Frontline created.'), 'good');
    else if (cmd.type === 'changeGovernment') this.toast(t('Government reformed.'), 'good');
    else if (cmd.type === 'respondOffer') this.toast(res.accepted ? t('Offer accepted.') : t('Offer declined.'), res.accepted ? 'good' : 'info');
  }
  refreshModal() {
    if (!this.modalOpen) return;
    if (this.ui.modal === 'saves') this.openSaves(true);
    else if (this.ui.modal === 'settings') this.openSettings(true);
    else if (this.ui.modal === 'help') this.openHelp(this.ui.helpQuery, true);
    else if (this.ui.modal === 'notifications') this.openNotifications(true);
    else if (this.ui.modal === 'tutorial') this.openTutorial(this.ui.tutorialStep || 0);
    else if (this.ui.modal === 'mp') this.openModal(renderMPModal(this.mp, this.ui), 'mp');
  }
  ctx() { return { game: this.game, state: this.game?.state, ui: this.ui, lang: this.lang, langs: LANGS }; }
  handleAct(act, el, e) {
    const s = this.game?.state; const d = el.dataset || {};
    switch (act) {
      case 'panel': this.ui.panel = d.panel; if (d.panel !== 'province') { /* keep province selection */ } this.renderAll(true); break;
      case 'select-province': this.selectProvince(d.id); break;
      case 'select-army': this.ui.selArmy = this.ui.selArmy === d.id ? null : d.id; this.renderAll(true); if (this.ui.selArmy) this.toast(t('Army selected. Click a province and choose "Move selected army here".')); break;
      case 'view-country': this.ui.viewCountry = d.id; this.ui.panel = 'overview'; this.map2d.setSelection(this.ui.selProvince, d.id); if (this.renderer3d) this.renderer3d.setSelection(this.ui.selProvince, d.id); this.renderAll(true); break;
      case 'focus-capital': this.focusCapital(); break;
      case 'map-mode': this.applyMapMode(d.mode); break;
      case 'stats-cat': this.ui.statCat = d.id; this.renderContent(); break;
      case 'chart-cat': this.ui.chartCat = d.id; this.renderContent(); break;
      case 'start-scenario': this.readStartInputs(); this.ui.startScenario = d.id; this.renderStart(); break;
      case 'start-country': this.readStartInputs(); this.ui.startCountry = d.id; this.ui.startObserver = false; this.renderStart(); break;
      case 'start-difficulty': this.readStartInputs(); this.ui.startDifficulty = GS_AI_DIFFICULTY_IDS.includes(d.id) ? d.id : 'standard'; this.renderStart(); break;
      case 'start-world': this.readStartInputs(); this.ui.startWorldDetail = d.id === 'classic' ? 'classic' : 'expanded'; this.renderStart(); break;
      case 'start-world': this.readStartInputs(); this.ui.startWorldDetail = d.id === 'classic' ? 'classic' : 'expanded'; this.renderStart(); break;
      case 'start-game': {
        this.readStartInputs();
        this.startGame({ scenarioId: this.ui.startScenario, countryId: this.ui.startCountry, seed: this.ui.startSeed, observer: this.ui.startObserver, difficulty: this.ui.startDifficulty, worldDetail: this.ui.startWorldDetail });
        break;
      }
      case 'load-modal': this.openSaves(); break;
      case 'save-modal': if (!this.game) break; this.openSaves(); break;
      case 'save-slot': {
        if (!this.game) break;
        this.persistCamera(true);
        const res = this.game.save(d.slot, localStorage);
        if (res.ok) this.toast(t('Game saved.'), 'good'); else this.toast(this.reasonText(res.reason, 'Could not save.'), 'bad');
        this.openSaves(true); break;
      }
      case 'load-slot': {
        const res = loadFromSlot(localStorage, d.slot);
        if (!res.ok) { this.toast(this.reasonText(res.reason, 'Could not load save.'), 'bad'); break; }
        this.closeModal();
        if (res.state.multiplayer?.enabled) {
          this.openMPRehost(res.state);
          this.toast(t('This save belongs to a shared campaign. Host it again to continue with your friends.'), 'info');
          break;
        }
        this.startGame({ state: res.state });
        this.toast(t(res.backupKey || res.migratedFrom != null ? 'Save loaded and migrated. A backup of the old save was kept.' : 'Save loaded.'), 'good'); break;
      }
      case 'export-save': {
        if (!this.game) break;
        this.persistCamera(true);
        const res = exportSave(this.game.state);
        if (!res.ok) { this.toast(this.reasonText(res.reason, 'Export failed.'), 'bad'); break; }
        try {
          const blob = new Blob([res.text], { type: 'application/json' });
          const url = URL.createObjectURL(blob); const a = document.createElement('a');
          a.href = url; a.download = res.filename || 'caldrith-save.json'; document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1500);
          this.toast(t('Save exported.'), 'good');
        } catch (err) { this.toast(t('Export failed.'), 'bad'); }
        break;
      }
      case 'import-save': {
        const input = this.$('gsImportFile'); const file = input?.files?.[0];
        if (!file) { this.toast(t('Choose a save file first.'), 'bad'); break; }
        const reader = new FileReader();
        reader.onload = () => {
          const res = importSave(String(reader.result || ''));
          if (!res.ok) { this.toast(this.reasonText(res.reason, 'Import failed.'), 'bad'); return; }
          this.closeModal();
          if (res.state.multiplayer?.enabled) { this.openMPRehost(res.state); this.toast(t('This save belongs to a shared campaign. Host it again to continue with your friends.'), 'info'); return; }
          this.startGame({ state: res.state });
          this.toast(res.backupKey || res.migratedFrom != null ? t('Save imported and migrated. A backup was kept.') : t('Save imported.'), 'good');
        };
        reader.onerror = () => this.toast(t('Could not read the save file.'), 'bad');
        reader.readAsText(file); break;
      }
      case 'delete-slot': {
        const slot = d.slot;
        this.openConfirm(t('Delete this save?'), t('This cannot be undone.'), () => { deleteSlot(localStorage, slot); this.openSaves(true); });
        break;
      }
      case 'help-modal': this.openHelp(); break;
      case 'tutorial-modal': this.openTutorial(this.ui.tutorialStep || 0); break;
      case 'tutorial-step': this.ui.tutorialStep = Math.max(0, Number(d.step) || 0); this.openTutorial(this.ui.tutorialStep); break;
      case 'notif-filter': this.ui.notifFilter = d.id || 'all'; this.openNotifications(true); break;
      case 'settings-modal': this.openSettings(); break;
      case 'notifications': this.openNotifications(); break;
      case 'clear-notifications': if (s) { const myId = this.game?.playerId ?? s.playerId; s.notifications.forEach(n => { if (n.countryId === myId || n.countryId === undefined) n.read = true; }); this.openNotifications(true); } break;
      case 'exit-menu': {
        const mpNow = this.isMP();
        const title = mpNow ? t('Leave shared campaign?') : t('Return to the main menu?');
        const text = mpNow ? t("Your realm stays in the host's copy. You can rejoin the same room with your name while the campaign is running.") : t('The latest autosave remains available in this browser.');
        this.openConfirm(title, text, () => { if (mpNow) this.leaveMP({ toMenu: true, silent: true }); else { if (this.renderer3d) this.renderer3d.stop(); this.game = null; location.href = 'game.html'; } });
        break;
      }
      case 'mp-open': this.openMP(); break;
      case 'mp-create': this.createMPHost(); break;
      case 'mp-join': this.joinMPRoom(); break;
      case 'mp-rehost-start': this.rehostMP(); break;
      case 'mp-start': this.startMPCampaign(); break;
      case 'mp-claim': if (this.mp?.session && d.id) this.mp.session.claimSeat(d.id); break;
      case 'mp-leave': this.confirmLeaveMP(); break;
      case 'mp-copy-room': { const room = this.mp?.session?.room || this.mp?.room || ''; try { navigator.clipboard?.writeText?.(room); } catch { /* clipboard unavailable */ } this.toast(`${t('Room code')}: ${room}`, 'info'); break; }
      case 'mp-menu': this.leaveMP({ toMenu: true }); break;
      case 'toggle-3d': this.setViewPreset(this.ui.mode3d ? '2d' : '3d'); break;
      case 'view-2d': this.setViewPreset('2d'); break;
      case 'view-3d': this.setViewPreset('3d'); break;
      case 'history-map': {
        if (!s) break;
        const year = Number(this.$('gsHistMapYear')?.value);
        if (!Number.isFinite(year)) break;
        s.settings.historyYear = year;
        this.map2d?.invalidate();
        if (this.renderer3d) { this.renderer3d.terrainSig = ''; this.renderer3d.rebuildTerrain?.(); }
        this.renderAll(true);
        break;
      }
      case 'history-live': {
        if (!s) break;
        s.settings.historyYear = null;
        this.map2d?.invalidate();
        if (this.renderer3d) { this.renderer3d.terrainSig = ''; this.renderer3d.rebuildTerrain?.(); }
        this.renderAll(true);
        break;
      }
      case 'apply-mod': {
        const input = this.$('gsModFile'); const file = input?.files && input.files[0];
        if (!file) { this.toast(t('Choose a mod pack file first.'), 'bad'); break; }
        const reader = new FileReader();
        reader.onload = () => {
          let bundle; try { bundle = JSON.parse(String(reader.result || '')); } catch { this.toast(t('The mod file is not valid JSON.'), 'bad'); return; }
          const res = applyModBundle(bundle, { source: 'file' });
          if (!res.ok) { this.toast(`${t('Mod rejected')}: ${(res.errors || []).slice(0, 3).join(' · ')}`, 'bad'); return; }
          // Persist the validated bundle so the mod is loaded again after a restart (loadBootMods reads 'gs_mods').
          try {
            let stored = [];
            const rawStored = localStorage.getItem('gs_mods');
            if (rawStored) { try { stored = JSON.parse(rawStored); } catch { stored = []; } }
            if (!Array.isArray(stored)) stored = stored ? [stored] : [];
            stored = stored.filter(x => x && x.id !== bundle.id); stored.push(bundle);
            localStorage.setItem('gs_mods', JSON.stringify(stored));
          } catch { /* storage may be unavailable; the mod stays active for this session */ }
          this.populateMapModes();
          this.renderAll(true);
          this.openSettings(true);
          this.toast(`${t('Mod loaded')}: ${bundle.name || bundle.id}${res.warnings?.length ? ' (' + res.warnings[0] + ')' : ''}`, 'good');
        };
        reader.onerror = () => this.toast(t('Could not read the mod file.'), 'bad');
        reader.readAsText(file);
        break;
      }
      case 'remove-mods': {
        const res = removeMods();
        try { localStorage.removeItem('gs_mods'); if (typeof window !== 'undefined') window.CALDRITH_MODS = null; } catch { /* ignore storage errors */ }
        this.populateMapModes();
        if (this.game) {
          if (!GS_MAP_MODES.some(m => m.id === this.ui.mapMode)) this.applyMapMode('political');
          this.renderAll(true);
        }
        this.openSettings(true);
        this.toast(t('Mods removed') + (res.removed ? ` (${res.removed})` : ''), 'info');
        break;
      }
      case 'lang': this.settings.lang = d.id; this.saveSettings(); this.lang = d.id; setLang(d.id); this.populateMapModes(); this.applyChromeLabels(); this.populateSearchList(); if (this.ui.screen === 'start') this.renderStart(); else { this.renderAll(true); this.updateViewUi(true); this.refreshModal(); } break;
      case 'modal-close': this.closeModal(); break;
      case 'confirm-yes': { const fn = this.pendingConfirm; this.pendingConfirm = null; this.closeModal(); if (fn) fn(); break; }
      case 'confirm-no': this.pendingConfirm = null; this.closeModal(); break;
      case 'respond-offer': this.issueCmd({ type: 'respondOffer', offerId: d.id, accept: d.accept === '1' }); break;
      case 'respond-ultimatum': this.issueCmd({ type: 'respondUltimatum', ultimatumId: d.id, accept: d.accept === '1' }); break;
      case 'sign-secret-treaty': { const treaty = this.$(`gsSecretType_${d.target}`)?.value; if (d.target && treaty) this.issueCmd({ type: 'signSecretTreaty', target: d.target, treaty }); break; }
      case 'send-ultimatum': {
        const target = d.target; if (!target) break; const kind = this.$(`gsUltKind_${target}`)?.value || 'gold';
        const gold = Number(this.$(`gsUltGold_${target}`)?.value || 0); const provinceId = this.$(`gsUltProv_${target}`)?.value;
        this.issueCmd({ type: 'sendUltimatum', target, demand: kind, gold, provinceId }); break;
      }
      case 'impose-sanctions': if (d.target) this.issueCmd({ type: 'imposeSanctions', target: d.target }); break;
      case 'lift-sanctions': if (d.target) this.issueCmd({ type: 'liftSanctions', target: d.target }); break;
      case 'plan-invasion': { const [armyId, provinceId] = String(this.$('gsInvasionTarget')?.value || '').split('|'); if (armyId && provinceId) this.issueCmd({ type: 'planInvasion', armyId, provinceId }); break; }
      case 'invite-to-war': if (d.ally && d.enemy) this.issueCmd({ type: 'inviteToWar', target: d.ally, enemy: d.enemy }); break;
      case 'propose-peace': {
        const card = el.closest('.gs-card'); const target = d.target; const warId = d.war;
        const transfer = card ? [...card.querySelectorAll('.peace-prov:checked')].map(cb => cb.value) : [];
        const reparations = Number(card?.querySelector('.gs-num')?.value || 0);
        if (!target) break;
        this.issueCmd({ type: 'proposePeace', target, terms: { transfer, reparations } });
        break;
      }
      case 'propose-white': if (d.target) this.issueCmd({ type: 'proposePeace', target: d.target, terms: {} }); break;
      case 'recruit-army': {
        const templateId = this.$('gsRecruitTpl')?.value || 'balanced'; const provinceId = this.$('gsRecruitProv')?.value; const generalId = this.$('gsRecruitGen')?.value || null;
        if (!provinceId) { this.toast(t('Choose a province.'), 'bad'); break; }
        this.issueCmd({ type: 'recruitArmy', provinceId, templateId, generalId });
        break;
      }
      case 'create-frontline': {
        const targetCountry = this.$('gsFrontTarget')?.value; const stance = this.$('gsFrontStance')?.value || 'defend';
        if (!targetCountry || !s) break;
        let ids = this.ui.selArmy ? [this.ui.selArmy] : s.armies.filter(a => a.country === (this.game.playerId || s.playerId) && !a.battleId).map(a => a.id);
        if (!ids.length) { this.toast(t('You need at least one army.'), 'bad'); break; }
        this.issueCmd({ type: 'createFrontline', targetCountry, armyIds: ids, stance });
        break;
      }
      case 'build-fleet': {
        const provinceId = this.$('gsFleetPort')?.value; const ships = Number(this.$('gsFleetShips')?.value || 0); const transports = Number(this.$('gsFleetTrans')?.value || 0);
        if (provinceId) this.issueCmd({ type: 'buildFleet', provinceId, ships, transports });
        break;
      }
      case 'trade-route-to': { const sel = this.$('gsTradePartner'); if (sel) { sel.value = d.id; sel.focus(); } break; }
      case 'create-trade-route': {
        const target = this.$('gsTradePartner')?.value; const resource = this.$('gsTradeRes')?.value; const role = this.$('gsTradeRole')?.value; const amount = Number(this.$('gsTradeAmount')?.value || 2);
        if (target && resource) this.issueCmd({ type: 'createTradeRoute', target, resource, role, amount });
        break;
      }
      case 'offer-province': {
        const target = d.target; const provinceId = this.$(`gsOfferProv_${target}`)?.value;
        if (!provinceId) { this.toast(t('Choose a province.'), 'bad'); break; }
        this.issueCmd({ type: 'offerProvincePurchase', target, provinceId });
        break;
      }
      case 'apply-pressure': {
        const target = d.target; const kind = d.kind;
        const rival = kind === 'end_rivalry' ? this.$(`gsPressureRival_${target}`)?.value : undefined;
        if (kind === 'end_rivalry' && !rival) { this.toast(t('Name a third realm whose rivalry should end.'), 'bad'); break; }
        const command = { type: 'applyDiplomaticPressure', target, kind };
        if (rival) command.rival = rival;
        this.issueCmd(command);
        break;
      }
      case 'sell-province': {
        const target = d.target; const provinceId = this.$(`gsSellProv_${target}`)?.value;
        if (!provinceId) { this.toast(t('Choose a province.'), 'bad'); break; }
        this.issueCmd({ type: 'sellProvince', target, provinceId }); break;
      }
      case 'propose-swap': {
        const target = d.target; const provinceId = this.$(`gsSwapOwn_${target}`)?.value; const targetProvinceId = this.$(`gsSwapTheir_${target}`)?.value;
        if (!provinceId || !targetProvinceId) { this.toast(t('Choose two provinces.'), 'bad'); break; }
        this.issueCmd({ type: 'proposeProvinceSwap', target, provinceId, targetProvinceId }); break;
      }
      case 'send-aid': {
        const target = d.target; const amount = Number(this.$(`gsAid_${target}`)?.value || 0);
        this.issueCmd({ type: 'sendAid', target, amount }); break;
      }
      case 'propose-loan': {
        const target = d.target; const direction = this.$(`gsLoanDir_${target}`)?.value || 'lend'; const amount = Number(this.$(`gsLoanAmt_${target}`)?.value || 0); const months = Number(this.$(`gsLoanMonths_${target}`)?.value || 60);
        this.issueCmd({ type: 'proposeLoan', target, amount, months, direction }); break;
      }
      case 'repay-loan': this.issueCmd({ type: 'repayLoan', loanId: d.id }); break;
      case 'host-conference': this.issueCmd({ type: 'hostConference', topic: d.topic || 'peace' }); break;
      case 'mediate-peace': {
        const pair = String(this.$('gsMediateWar')?.value || '').split('|');
        if (pair.length === 2 && pair[0] && pair[1]) this.issueCmd({ type: 'mediatePeace', a: pair[0], b: pair[1] });
        break;
      }
      case 'begin-wonder': {
        const wonderId = d.id; const provinceId = this.$(`gsWonderProv_${wonderId}`)?.value;
        if (!provinceId) { this.toast(t('Choose a province.'), 'bad'); break; }
        this.issueCmd({ type: 'beginWonder', wonderId, provinceId });
        break;
      }
      case 'form-coalition': this.issueCmd({ type: 'formCoalition', target: d.target }); break;
      case 'leave-coalition': this.issueCmd({ type: 'leaveCoalition', coalitionId: d.id }); break;
      case 'request-guarantee': this.issueCmd({ type: 'requestGuarantee', target: d.target }); break;
      case 'propose-treaty': {
        const sweet = Math.max(0, Math.min(300, Math.round(Number(this.$(`gsSweetener_${d.target}`)?.value) || 0)));
        if (d.target && d.treaty) this.issueCmd({ type: 'proposeTreaty', target: d.target, treaty: d.treaty, ...(sweet > 0 ? { sweetener: sweet } : {}) });
        break;
      }
      case 'event-choice': {
        const id = Number(d.id); const choiceIndex = Number(d.choice || 0);
        if (!this.game) break;
        const wasPaused = this.eventPaused;
        const res = this.issueCmd({ type: 'resolveEvent', eventId: id, choiceIndex });
        if (!res || !res.ok) break;
        this.closeModal();
        if (!this.isMPClient() && !wasPaused) this.issueCmd({ type: 'resume' });
        this.eventPaused = false;
        this.renderAll(true);
        break;
      }
      default: break;
    }
  }
  onChange(e) {
    const el = e.target; if (!el || !el.dataset) return;
    if (el.id === 'mpRealm' && this.mp) { this.mp.hostCountry = el.value; return; }
    const kind = el.dataset.gsChange;
    if (kind === 'setting') {
      const key = el.dataset.key; const div = Number(el.dataset.div || 1);
      let val = el.type === 'checkbox' ? el.checked : Number(el.value) / div;
      this.settings[key] = val; this.saveSettings(); this.applySettings();
      if (key === 'uiScale' || key === 'textScale') this.settings = { ...this.settings, [key]: val };
      return;
    }
    if (el.id === 'gsStartObserver') { this.ui.startObserver = !!el.checked; }
    if (kind === 'tutorial-setting') { this.settings.tutorials = !!el.checked; this.saveSettings(); this.openTutorial(this.ui.tutorialStep || 0); return; }
    if (!this.game) return;
    const value = el.value;
    switch (kind) {
      case 'law': this.issueCmd({ type: 'changeLaw', category: el.dataset.category, option: value }); break;
      case 'policy': this.issueCmd({ type: 'setPolicy', category: el.dataset.category, option: value }); break;
      case 'build-province': this.ui.selProvince = value; this.map2d.setSelection(value, this.ui.viewCountry); if (this.renderer3d) this.renderer3d.setSelection(value, this.ui.viewCountry); this.renderContent(); break;
      case 'assign-general': this.issueCmd({ type: 'assignGeneral', armyId: el.dataset.army, generalId: value || null }); break;
      case 'assign-frontline': this.issueCmd({ type: 'assignFrontlineArmy', armyId: el.dataset.army, frontlineId: value || null }); break;
      case 'move-fleet': if (value) this.issueCmd({ type: 'moveFleet', fleetId: el.dataset.fleet, provinceId: value }); break;
      case 'assign-admiral': this.issueCmd({ type: 'assignAdmiral', fleetId: el.dataset.fleet, admiralId: value || null }); break;
      default: break;
    }
    if (el.id === 'gsHistType') { this.ui.histType = value; this.renderContent(); }
    if (el.id === 'gsHistYear') { this.ui.histYear = value; this.renderContent(); }
    if (el.id === 'gsHistCountry') { this.ui.histCountry = value; this.renderContent(); }
    if (el.id === 'gsHistSearch') { this.ui.histFilter = value; this.renderContent(); }
  }
  onInput(e) {
    const el = e.target; if (!el) return;
    if (el.id === 'mpName' && this.mp) { this.mp.name = el.value; return; }
    if (el.id === 'mpRoom' && this.mp) { this.mp.room = el.value; return; }
    if (el.dataset?.gsChange === 'setting') {
      const key = el.dataset.key; const div = Number(el.dataset.div || 1);
      this.settings[key] = el.type === 'checkbox' ? el.checked : Number(el.value) / div; this.saveSettings(); this.applySettings();
      return;
    }
    if (el.id === 'gsStartSeed') { this.ui.startSeed = Number(el.value) || 1066; return; }
    if (el.id === 'gsStartObserver') { this.ui.startObserver = !!el.checked; return; }
    if (el.id === 'gsHistSearch') { this.ui.histFilter = el.value; const pos = el.selectionStart; this.renderContent(); const n = this.$('gsHistSearch'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }
    else if (el.id === 'gsHelpSearch') { this.ui.helpQuery = el.value; this.openHelp(el.value, true); }
  }
  openModal(html, kind) {
    const m = this.$('gsModal'); if (!m) return;
    const bg = modalBackground(document);
    if (this.modalOpen) teardownDialog(m, { background: bg });
    this.ui.modal = kind; this.modalOpen = true;
    m.innerHTML = html; m.classList.remove('hidden');
    if (kind !== 'event') this.$('gsContent')?.scrollTo?.(0, 0);
    setupDialog(m, {
      kind, background: bg,
      initialFocus: kind === 'event' ? '[data-gs-act="event-choice"]' : (kind === 'confirm' ? '[data-gs-act="confirm-yes"]' : null),
    });
    this._modalEl = m;
  }
  closeModal() {
    const m = this.$('gsModal'); if (!m) return;
    if (this.modalOpen) teardownDialog(m, { background: modalBackground(document) });
    m.classList.add('hidden'); m.innerHTML = '';
    this.modalOpen = false; this.ui.modal = null; this.pendingConfirm = null; this._modalEl = null;
    syncHiddenFocus(document.body);
  }
  openConfirm(title, text, fn) {
    this.pendingConfirm = fn;
    this.openModal(`<div class="gs-modal-body"><h3>${esc(title)}</h3><p>${esc(text)}</p><div class="gs-actions"><button class="gs-btn primary" data-gs-act="confirm-yes">${esc(t('Confirm'))}</button><button class="gs-btn" data-gs-act="confirm-no">${esc(t('Cancel'))}</button></div></div>`, 'confirm');
  }
  openSaves(keepModal = false) {
    this.ui.saves = listSaves(localStorage);
    const html = renderSavesModal(this.ctx());
    this.openModal(html, 'saves');
  }
  openSettings(keep = false) {
    const ctx = this.ctx();
    if (this.isUnifiedActive()) ctx.ui.settings = { ...this.settings, raw3d: JSON.stringify(this.renderer3d?.getDebug?.() || {}, null, 1) };
    else ctx.ui.settings = { ...this.settings, raw3d: null };
    this.openModal(renderSettingsModal(ctx), 'settings');
  }
  openTutorial(step = 0) {
    this.ui.tutorialStep = step;
    const ctx = this.ctx(); ctx.ui = { ...this.ui, settings: this.settings };
    this.openModal(renderTutorial(ctx), 'tutorial');
  }
  openHelp(query = '', keep = false) {
    if (query !== undefined) this.ui.helpQuery = query;
    this.openModal(renderHelp(this.ctx(), this.ui.helpQuery || ''), 'help');
    const inp = this.$('gsHelpSearch'); if (inp && keep) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }
  openNotifications(keep = false) {
    this.openModal(renderNotifications(this.ctx()), 'notifications');
  }
  openEventModal(entry) {
    this.openModal(renderEventModal(this.ctx(), entry), 'event');
    if (this.game && !this.game.state.observer && !this.isMPClient()) {
      this.eventPaused = this.game.state.paused;
      if (!this.eventPaused) this.issueCmd({ type: 'pause' });
    }
  }
  toast(text, kind = 'info') {
    const box = this.$('gsToasts'); if (!box) return;
    const d = document.createElement('div'); d.className = 'toast ' + (kind === 'warn' ? '' : kind); d.textContent = text;
    box.appendChild(d);
    setTimeout(() => d.remove(), 3600);
    while (box.children.length > 5) box.firstChild.remove();
  }

  // ================================================================ shared campaigns (3.0.0)
  isMP() { return !!(this.mp && this.mp.session); }
  isMPHost() { return this.isMP() && this.mp.session.role === 'host'; }
  isMPClient() { return this.isMP() && this.mp.session.role === 'client'; }
  mpDefaults() {
    let name = '';
    try { name = localStorage.getItem('gs_mp_name') || ''; } catch { name = ''; }
    if (!name) name = t(GS_COUNTRIES.find(c => c.id === this.ui.startCountry)?.name || 'Host');
    return { name: name.slice(0, 24), room: randomRoomCode() };
  }
  saveMPName(name) { try { localStorage.setItem('gs_mp_name', String(name || '').slice(0, 24)); } catch { /* storage */ } }
  openMP() {
    if (this.isMP()) { this.openModal(renderMPModal(this.mp, this.ui), 'mp'); return; }
    const d = this.mpDefaults();
    this.mp = {
      phase: 'entry', role: 'host', session: null, net: null,
      name: d.name, room: d.room, hostCountry: this.ui.startCountry || 'iberia',
      config: { scenarioId: this.ui.startScenario, seed: this.ui.startSeed, difficulty: this.ui.startDifficulty, worldDetail: this.ui.startWorldDetail },
      error: null, endReason: null,
    };
    this.openModal(renderMPModal(this.mp, this.ui), 'mp');
  }
  readMPInputs() {
    if (!this.mp) return;
    const nameEl = this.$('mpName'); const roomEl = this.$('mpRoom'); const realmEl = this.$('mpRealm');
    if (nameEl) this.mp.name = nameEl.value;
    if (roomEl) this.mp.room = roomEl.value;
    if (realmEl) this.mp.hostCountry = realmEl.value;
    this.mp.name = String(this.mp.name || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24) || 'Player';
    this.mp.room = normalizeRoomCode(this.mp.room || '');
    this.mp.error = this.mp.room.length >= 2 ? null : 'Invalid room code.';
    if (!this.mp.hostCountry) this.mp.hostCountry = this.ui.startCountry || 'iberia';
  }
  makeMPSession(role, net, opts = {}) {
    return new GSMultiplayerSession({
      role, net, name: opts.name, room: opts.room, hostCountry: opts.hostCountry,
      config: opts.config || {}, savedState: opts.savedState || null, connect: false, storage: localStorage,
      callbacks: {
        onGame: (game, info) => this.onMPGame(game, info),
        onUpdate: (kind) => this.onMPUpdate(kind),
        onCommandApplied: (cmd, result, seq, mine) => this.onMPCommandApplied(cmd, result, seq, mine),
        onCommandRejected: (seq, reason) => this.toast(this.reasonText(reason, 'That action is not possible.'), 'bad'),
        onDays: () => { this.liveDirty = true; },
        onStateReplaced: (st, reason) => this.onMPStateReplaced(st, reason),
        onEnded: (reason) => this.onMPEnded(reason),
        onError: (code) => this.onMPError(code),
      },
    });
  }
  createMPHost() {
    if (!this.mp) return;
    this.readMPInputs();
    if (this.mp.error) { this.openModal(renderMPModal(this.mp, this.ui), 'mp'); return; }
    this.saveMPName(this.mp.name);
    const config = { ...this.mp.config };
    const net = new GSNet({ id: makePeerId(), name: this.mp.name, url: this.mp.url || null });
    this.mp = { ...this.mp, phase: 'connecting', role: 'host', net, session: null, config, error: null };
    const session = this.makeMPSession('host', net, { name: this.mp.name, room: this.mp.room, hostCountry: this.mp.hostCountry, config });
    this.mp.session = session;
    this.openModal(renderMPModal(this.mp, this.ui), 'mp');
    if (session.connect() !== true) this.onMPError('The shared campaign connection failed.');
  }
  joinMPRoom() {
    if (!this.mp) return;
    this.readMPInputs();
    if (this.mp.error) { this.openModal(renderMPModal(this.mp, this.ui), 'mp'); return; }
    this.saveMPName(this.mp.name);
    const net = new GSNet({ id: makePeerId(), name: this.mp.name, url: this.mp.url || null });
    this.mp = { ...this.mp, phase: 'connecting', role: 'client', net, session: null, error: null, config: null };
    const session = this.makeMPSession('client', net, { name: this.mp.name, room: this.mp.room });
    this.mp.session = session;
    this.openModal(renderMPModal(this.mp, this.ui), 'mp');
    if (session.connect() !== true) this.onMPError('The shared campaign connection failed.');
  }
  openMPRehost(state) {
    if (!state?.multiplayer?.enabled) return;
    const seats = state.multiplayer.seats || {};
    const d = this.mpDefaults();
    const hostC = state.multiplayer.hostCountry || state.playerId;
    const name = seats[hostC]?.name || d.name;
    this.mp = {
      phase: 'rehost', role: 'host', session: null, net: null,
      name: String(name).slice(0, 24), room: d.room, hostCountry: hostC,
      savedState: state, config: { scenarioId: state.scenarioId, seed: state.seed }, error: null, endReason: null, saved: true,
    };
    this.openModal(renderMPModal(this.mp, this.ui), 'mp');
  }
  rehostMP() {
    if (!this.mp?.savedState) return;
    this.readMPInputs();
    if (this.mp.error) { this.openModal(renderMPModal(this.mp, this.ui), 'mp'); return; }
    this.saveMPName(this.mp.name);
    const net = new GSNet({ id: makePeerId(), name: this.mp.name, url: this.mp.url || null });
    this.mp = { ...this.mp, phase: 'connecting', net, session: null, error: null };
    const session = this.makeMPSession('host', net, { name: this.mp.name, room: this.mp.room, hostCountry: this.mp.hostCountry, config: this.mp.config, savedState: this.mp.savedState });
    this.mp.session = session;
    this.openModal(renderMPModal(this.mp, this.ui), 'mp');
    if (session.connect() !== true) this.onMPError('The shared campaign connection failed.');
  }
  startMPCampaign() {
    const mp = this.mp;
    if (!mp || !mp.session || mp.session.role !== 'host') return;
    if (!mp.session.net?.connected) { this.toast(t('Connecting…'), 'warn'); return; }
    let game;
    if (mp.savedState) {
      game = new GrandStrategyGame({ state: deserializeState(serializeState(mp.savedState)), trustedState: true, storage: localStorage, autoSave: false });
    } else {
      const cfg = mp.config || {};
      const diff = GS_AI_DIFFICULTY_IDS.includes(cfg.difficulty) ? cfg.difficulty : 'standard';
      game = new GrandStrategyGame({ scenarioId: cfg.scenarioId, seed: Number(cfg.seed) || 1066, playerId: mp.hostCountry, observer: false, difficulty: diff, worldDetail: cfg.worldDetail || 'expanded', storage: localStorage, autoSave: false });
    }
    const res = mp.session.hostStart(game);
    if (!res.ok) { this.toast(this.reasonText(res.reason, 'The host could not start this campaign.'), 'bad'); return; }
    mp.phase = 'in_game'; mp.error = null;
    this._mpStartedView = false;
    this.closeModal();
    this.activateMPGame(game, { reason: 'start' });
    this.toast(t('Shared campaign started.'), 'good');
  }
  leaveMP(opts = {}) {
    const mp = this.mp;
    this.mp = null; this._mpStartedView = false;
    if (mp?.session) { try { mp.session.leave(); } catch { /* closing */ } }
    const net = mp?.net;
    if (net) setTimeout(() => { try { net.destroy(); } catch { /* closed */ } }, 120);
    this.$('gsMpBar')?.classList.add('hidden'); this._lastMpBarHtml = '';
    if (this.modalOpen && (this.ui.modal === 'mp' || this.ui.modal === 'confirm')) this.closeModal();
    if (opts.toMenu) {
      if (this.renderer3d) { try { this.renderer3d.stop(); } catch { /* ignore */ } }
      this.game = null; location.href = 'game.html'; return;
    }
    this.game = null;
    this.teardownRenderer();
    this.renderStart();
  }
  confirmLeaveMP() {
    const mp = this.mp; if (!mp) return;
    if (mp.phase === 'in_game' || (mp.session?.started && !mp.session.ended)) {
      this.openConfirm(t('Leave shared campaign?'), t("Your realm stays in the host's copy. You can rejoin the same room with your name while the campaign is running."), () => this.leaveMP());
    } else this.leaveMP();
  }
  onMPUpdate(kind) {
    const mp = this.mp; if (!mp) return;
    if (kind === 'lobby') {
      if (['entry', 'connecting', 'rehost', 'lobby'].includes(mp.phase)) mp.phase = 'lobby';
      mp.error = null;
      if (this.ui.modal === 'mp' && !mp.session?.started) this.openModal(renderMPModal(this.mp, this.ui), 'mp');
    } else if (kind === 'joining') {
      if (mp.phase !== 'lobby') mp.phase = 'connecting';
    } else if (kind === 'starting') {
      if (mp.phase !== 'in_game') mp.phase = 'starting';
    } else if (kind === 'synced') {
      if (mp.phase !== 'in_game') { mp.phase = 'in_game'; if (this.ui.modal === 'mp') this.closeModal(); }
      this.syncMPBar();
    } else if (kind === 'reconnecting') {
      this.toast(t('Connection lost. Reconnecting…'), 'warn'); this.syncMPBar();
    } else if (kind === 'rejoined') {
      this.toast(t('Reconnected to the host.'), 'good');
    } else if (kind === 'day' || kind === 'command') {
      this.liveDirty = true; this.syncMPBar();
    } else if (kind === 'ended') {
      this.syncMPBar();
    }
  }
  onMPError(code) {
    const mp = this.mp; if (!mp) return;
    const key = mpErrorKey(code);
    if (mp.phase === 'connecting' || mp.phase === 'starting') {
      const session = mp.session;
      mp.session = null; mp.net = null;
      mp.phase = mp.savedState ? 'rehost' : 'entry'; mp.error = key;
      if (session) { try { session.dispose(); } catch { /* ignore */ } }
      if (this.ui.modal === 'mp') this.openModal(renderMPModal(this.mp, this.ui), 'mp');
      else this.toast(this.reasonText(key), 'bad');
      return;
    }
    mp.error = key;
    this.toast(this.reasonText(key), 'bad');
    if (this.ui.modal === 'mp' && !mp.session?.started) this.openModal(renderMPModal(this.mp, this.ui), 'mp');
    else this.syncMPBar();
  }
  onMPGame(game, info = {}) {
    const mp = this.mp; if (!mp) return;
    mp.phase = 'in_game'; mp.error = null;
    if (this.ui.modal === 'mp') this.closeModal();
    this.activateMPGame(game, info);
    if (info.reason === 'resync' && info.resync) this.toast(t('Shared campaign resynchronised from the host.'), 'info');
  }
  onMPStateReplaced(state, reason) {
    if (!this.game) return;
    const old = this.game.state;
    for (const k of ['showBorders', 'showLabels', 'colorblind', 'camera', 'mapMode', 'historyYear']) if (old.settings?.[k] !== undefined) state.settings[k] = old.settings[k];
    this.game.state = state;
    this.game.localPlayerId = this.mp?.session?.localSeat || this.game.localPlayerId;
    this.viewCtx = { game: this.game, state, ui: this.ui, lang: this.lang, langs: LANGS };
    this.map2d?.setGame(this.game);
    if (this.renderer3d) { try { this.renderer3d.setGame(this.game); this.renderer3d.refresh?.(); } catch { /* ignore */ } }
    if (this.ui.screen === 'game') { this.liveDirty = true; this.renderAll(true); this.updateViewUi(true); }
  }
  onMPCommandApplied(cmd, result, seq, mine) {
    this.liveDirty = true;
    if (mine && cmd) {
      const timeCmd = cmd.type === 'setSpeed' || cmd.type === 'togglePause' || cmd.type === 'pause' || cmd.type === 'resume';
      if (!timeCmd) this.commandToast(cmd, result || { ok: true });
    }
    if (this.ui.screen === 'game' && !this.modalOpen) this.renderAll(true);
    this.syncMPBar();
  }
  onMPEnded(reason) {
    const mp = this.mp; if (!mp) return;
    mp.phase = 'ended'; mp.endReason = reason || '';
    this.liveDirty = true;
    this.openModal(renderMPModal(this.mp, this.ui), 'mp');
    this.toast(this.reasonText(reason || 'Shared campaign ended.', 'Shared campaign ended.'), 'warn');
    this.syncMPBar();
  }
  activateMPGame(game, info = {}) {
    const keep = this._mpStartedView && this.game && this.ui.screen === 'game' && info.reason !== 'start'
      ? { panel: this.ui.panel, selProvince: this.ui.selProvince, selArmy: this.ui.selArmy, mapMode: this.ui.mapMode, camera: this.game.state?.settings?.camera || null }
      : null;
    this.teardownRenderer();
    this.game = game;
    const s = game.state;
    this.ui.startDifficulty = GS_AI_DIFFICULTY_IDS.includes(s.settings.difficulty) ? s.settings.difficulty : (this.ui.startDifficulty || 'standard');
    s.settings.showBorders = this.settings.showBorders !== false;
    s.settings.showLabels = this.settings.showLabels !== false;
    s.settings.colorblind = !!this.settings.colorblind;
    if (keep?.camera) s.settings.camera = keep.camera;
    this.ui.mapMode = GS_MAP_MODES.some(m => m.id === s.settings.mapMode) ? s.settings.mapMode : 'political';
    if (this.$('gsMapMode')) this.$('gsMapMode').value = this.ui.mapMode;
    const mySeat = game.playerId || s.playerId;
    if (keep) {
      this.ui.panel = (PANELS.some(p => p.id === keep.panel) || keep.panel === 'province') ? keep.panel : 'overview';
      this.ui.selProvince = s.provinces[keep.selProvince] ? keep.selProvince : null;
      this.ui.selArmy = keep.selArmy;
      this.ui.viewCountry = mySeat || null;
    } else {
      this.ui.panel = 'overview'; this.ui.viewCountry = mySeat || null;
      this.ui.selProvince = null; this.ui.selArmy = null;
      this.ui.histFilter = ''; this.ui.histType = 'all'; this.ui.histCountry = 'all';
    }
    this.ui.eventPaused = false; this.eventPaused = false;
    this.ui.screen = 'game';
    this.$('gsStart')?.classList.add('hidden');
    this.$('gsGame')?.classList.remove('hidden');
    this.viewCtx = { game: this.game, state: s, ui: this.ui, lang: this.lang, langs: LANGS };
    this.map2d.setGame(this.game);
    this.map2d.setMode(this.ui.mapMode);
    this.map2d.setToggles(this.settings.showBorders !== false, this.settings.showLabels !== false);
    this.map2d.setSelection(this.ui.selProvince, this.ui.viewCountry);
    this.populateSearchList();
    this.applySettings();
    this._lastSigCheck = 0; this.liveDirty = true;
    this.renderAll(true);
    const cam = keep?.camera || s.settings.camera || this.settings.camera || null;
    const initialMode = keep ? 'keep' : (cam ? 'saved' : (this.ui.startIn3D ? '3d' : '2d'));
    this.ui.startIn3D = false;
    this.enableUnifiedMap(initialMode, cam);
    this.updateViewUi(true);
    this._mpStartedView = true;
    this.syncMPBar();
  }
  syncMPBar() {
    const bar = this.$('gsMpBar'); if (!bar) return;
    const html = renderMPBar(this.mp, this.game);
    if (!html) { bar.classList.add('hidden'); bar.innerHTML = ''; this._lastMpBarHtml = ''; return; }
    if (html !== this._lastMpBarHtml) { bar.innerHTML = html; this._lastMpBarHtml = html; }
    bar.classList.remove('hidden');
  }

  // ================================================================ live loop
  frame(now) {
    try {
    const dt = Math.min(120, now - this.lastFrame); this.lastFrame = now;
    if (this.game && this.ui.screen === 'game') {
      const s = this.game.state;
      let days = 0;
      if (!this.isMP()) days = this.game.advanceRealTime(dt);
      else if (this.isMPHost() && this.mp.phase === 'in_game' && !this.mp.session.ended) {
        days = this.game.advanceRealTime(dt);
        if (days > 0) this.mp.session.afterHostAdvance(days);
      }
      if (days > 0) this.liveDirty = true;
      if (!this.isUnifiedActive()) {
        try { this.map2d.render(now); } catch (err) { console.error('map2d', err); }
      }
      this.syncViewUi(false);
      if (this.liveDirty && now - this.lastTopUpdate > 300) {
        this.lastTopUpdate = now;
        this.updateTopbarLive();
      }
      if (this.liveDirty && now - this.lastPanelUpdate > 1100 && !this.sidebarHover && !this.modalOpen) {
        const ae = document.activeElement; const tag = ae?.tagName;
        if (!(ae && this.$('gsContent')?.contains(ae) && (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA'))) {
          const keepId = ae && this.$('gsContent')?.contains(ae) ? ae.id : '';
          this.lastPanelUpdate = now;
          this.renderContent();
          if (keepId) this.$(keepId)?.focus?.();
        }
      }
      if (this.isMP() && now - this._lastMpBar > 650) { this._lastMpBar = now; this.syncMPBar(); }
      // Player events pause the simulation until a choice is made.
      if (!this.modalOpen && !s.observer && this.game.playerId && now - this.lastEventCheck > 300) {
        this.lastEventCheck = now;
        const entry = s.events.queue.find(e => e.countryId === this.game.playerId);
        if (entry) this.openEventModal(entry);
        else if (this.isMPHost() && this.mp.phase === 'in_game' && !s.paused && s.events.queue.some(e => isHumanSeat(s, e.countryId))) {
          // Pause for a guest's pending event so every seat can decide without losing days.
          this.issueCmd({ type: 'pause' });
        }
      }
    }

    } catch (err) { console.error("gs frame", err); this.lastFrame = now; }
    this.raf = requestAnimationFrame((n) => this.frame(n));
  }
}


// Grand Strategy application UI: start screen, 2D/3D switching, panels, commands, modals, settings, saves and live loop.
import { t, setLang, detectLang, LANGS, registerDict } from '../i18n.js';
import de from '../lang/de.js';
import pl from '../lang/pl.js';
registerDict('de', de); registerDict('pl', pl);

import { GS_COUNTRIES } from './data_countries.js';
import { GS_SCENARIOS, GS_MAP_MODES, GS_HELP_TOPICS } from './data_world.js';
import { GS_FOCUS_BY_ID, GS_TECH_BY_ID, GS_GOVERNMENTS, GS_EVENTS, GS_EVENT_BY_ID } from './data_politics.js';
import { Map2D, mapLegend } from './ui_map2d.js';
import {
  PANELS, renderTopbar, renderNav, renderLegend, renderPanel, renderHelp, renderEventModal, renderStartScreen, renderSavesModal, renderSettingsModal, renderNotifications,
  renderProvincePanel, tooltipForProvince, esc, fmt, pct, UI_KEYS,
} from './ui_panels.js';
import { GrandStrategyGame, GS_SAVE_PREFIX, GS_AUTOSAVE_SLOT } from './game.js';
import { listSaves, saveToSlot, loadFromSlot, deleteSlot, GS_SAVE_SLOTS, deserializeState } from './save.js';
import { marketPrice, buildingCostFor, canPayCost } from './economy.js';
import { templateCost, findGeneral } from './military.js';
import { Renderer3D, webgl2Supported } from '../renderer3d/renderer3d.js';
import { resolveGraphics } from '../renderer3d/effects.js';

const DEFAULT_GS_SETTINGS = {
  lang: null, uiScale: 1, textScale: 1, colorblind: false, showBorders: true, showLabels: true, autosave: true,
  graphics3d: { quality: 'medium', waterQuality: 0.7, wave: 0.8, effects: true, renderDistance: 0.9, labelDensity: 0.8, resolutionScale: 0.9, terrainQuality: 1, showRoutes: true, showLabels: true },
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
      mode3d: q.get('mode') === '3d', screen: 'start', fallback3d: false,
      startScenario: (q.get('scenario') && GS_SCENARIOS.some(s => s.id === q.get('scenario'))) ? q.get('scenario') : 'fractured_kingdoms',
      startCountry: (q.get('country') && GS_COUNTRIES.some(c => c.id === q.get('country'))) ? q.get('country') : 'iberia',
      startSeed: Number(q.get('seed')) || 1066, startObserver: q.get('observer') === '1',
      panel: 'overview', viewCountry: null, selProvince: null, selArmy: null, mapMode: q.get('mapmode') || 'political',
      histFilter: '', histType: 'all', histCountry: 'all', statCat: 'population', chartCat: 'population',
      modal: null, helpQuery: '', saves: [], legend: [], tutorialStep: 0,
    };
    this.game = null; this.map2d = null; this.renderer3d = null;
    this.raf = 0; this.lastFrame = 0; this.lastTopUpdate = 0; this.lastPanelUpdate = 0; this.liveDirty = true;
    this.topbarHover = false; this.sidebarHover = false; this.modalOpen = false;
    this.pendingConfirm = null; this.lastMouse = { x: 0, y: 0 }; this.eventPaused = false; this.lastEventCheck = 0;
    this.$ = (id) => document.getElementById(id);
    this._bound = [];
  }

  saveSettings() { try { localStorage.setItem('gs_settings', JSON.stringify(this.settings)); } catch { /* ignore */ } }
  applySettings() {
    const s = this.settings;
    document.documentElement.style.setProperty('--gs-ui-scale', s.uiScale || 1);
    document.documentElement.style.setProperty('--gs-text-scale', s.textScale || 1);
    const app = this.$('gsApp');
    if (app) app.style.zoom = (s.uiScale && s.uiScale !== 1) ? s.uiScale : '';
    if (this.map2d) this.map2d.setToggles(s.showBorders !== false, s.showLabels !== false);
    if (this.game) {
      this.game.state.settings.showBorders = s.showBorders !== false;
      this.game.state.settings.showLabels = s.showLabels !== false;
      this.game.state.settings.colorblind = !!s.colorblind;
      this.game.autoSave = s.autosave !== false;
    }
    this.syncMapToggleButtons();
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
    if (this.autoParam) {
      this.ui.startScenario = qOr('scenario', this.ui.startScenario); // already parsed above
      this.startGame({ scenarioId: this.ui.startScenario, countryId: this.ui.startCountry, seed: this.ui.startSeed, observer: this.ui.startObserver });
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
    this.$('gsGame').classList.add('hidden');
    const st = this.$('gsStart'); st.classList.remove('hidden');
    st.innerHTML = renderStartScreen(this.game?.state || null, this.ui);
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
    $('gsToggleBorders')?.addEventListener('click', () => { this.settings.showBorders = this.settings.showBorders === false; this.saveSettings(); this.applySettings(); this.map2d.invalidate(); if (this.renderer3d) { this.renderer3d.graphics.showBorders = this.settings.showBorders !== false; this.renderer3d.rebuildBorders(); } this.renderTopOnly(); });
    $('gsToggleLabels')?.addEventListener('click', () => { this.settings.showLabels = this.settings.showLabels === false; this.saveSettings(); this.applySettings(); if (this.renderer3d) this.renderer3d.setGraphics({ showLabels: this.settings.showLabels !== false }); this.renderTopOnly(); });
    $('gsZoomIn')?.addEventListener('click', () => this.zoomBy(1.25));
    $('gsZoomOut')?.addEventListener('click', () => this.zoomBy(0.8));
    $('gsFocusCap')?.addEventListener('click', () => this.focusCapital());
    $('gsSearch')?.addEventListener('change', (e) => this.searchPick(e.target.value));
    $('gsSearch')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.searchPick(e.target.value); } });
    $('gsMap')?.addEventListener('contextmenu', (e) => e.preventDefault());
    $('gsReturn2D')?.addEventListener('click', () => this.setMode3D(false));
    $('gs3dReset')?.addEventListener('click', () => this.renderer3d?.resetCamera());
    $('gs3dDebugToggle')?.addEventListener('click', () => $('gs3dDebug')?.classList.toggle('hidden'));
    $('gs3dQuality')?.addEventListener('change', (e) => this.change3DGraphics({ quality: e.target.value }, true));
    $('gs3dWater')?.addEventListener('input', (e) => this.change3DGraphics({ waterQuality: Number(e.target.value) }));
    $('gs3dEffects')?.addEventListener('change', (e) => this.change3DGraphics({ effects: e.target.checked }));
    $('gs3dDist')?.addEventListener('input', (e) => this.change3DGraphics({ renderDistance: Number(e.target.value) }));
    $('gs3dLabelsRange')?.addEventListener('input', (e) => this.change3DGraphics({ labelDensity: Number(e.target.value) }));
    $('gs3dRes')?.addEventListener('input', (e) => this.change3DGraphics({ resolutionScale: Number(e.target.value) }));
    $('gs3dRoutes')?.addEventListener('change', (e) => this.change3DGraphics({ showRoutes: e.target.checked }));
    window.addEventListener('resize', () => { this.map2d?.invalidate(); });
    window.addEventListener('keydown', (e) => this.onKey(e));
  }
  onKey(e) {
    const tag = e.target?.tagName;
    const typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
    if (e.code === 'Escape') {
      if (this.modalOpen) { if (this.ui.modal !== 'event') this.closeModal(); }
      return;
    }
    if (typing || !this.game || this.ui.screen !== 'game') return;
    if (this.modalOpen) return;
    if (this.ui.mode3d && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) return;
    if (e.code === 'Space') { e.preventDefault(); this.issueCmd({ type: 'togglePause' }); }
    else if (e.code.startsWith('Digit') && e.code.length === 6) { const n = Number(e.code.slice(5)); if (n >= 1 && n <= 5) this.issueCmd({ type: 'setSpeed', speed: n }); }
    else if (e.code === 'KeyM') this.cycleMapMode();
    else if (e.code === 'KeyB') this.$('gsToggleBorders')?.click();
    else if (e.code === 'KeyL') this.$('gsToggleLabels')?.click();
    else if (e.code === 'KeyF') this.focusCapital();
    else if (e.code === 'KeyH') this.openHelp();
    else if (e.code === 'KeyS') this.openSaves();
    else if (!this.ui.mode3d && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
      e.preventDefault();
      const dx = (e.code === 'ArrowRight' || e.code === 'KeyD') ? 70 : (e.code === 'ArrowLeft' || e.code === 'KeyA') ? -70 : 0;
      const dy = (e.code === 'ArrowDown' || e.code === 'KeyS') ? 70 : (e.code === 'ArrowUp' || e.code === 'KeyW') ? -70 : 0;
      this.map2d?.panBy(dx, dy);
    }
    else if (e.code === 'Equal' || e.code === 'NumpadAdd') this.zoomBy(1.2);
    else if (e.code === 'Minus' || e.code === 'NumpadSubtract') this.zoomBy(0.84);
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
  zoomBy(f) { if (this.ui.mode3d && this.renderer3d) this.renderer3d.camera.zoom(f > 1 ? -1 : 1); else this.map2d?.zoomBy(f); }
  focusCapital() {
    if (!this.game) return;
    const s = this.game.state; const c = s.playerId ? s.countries[s.playerId] : null;
    const pid = c ? c.capital : null;
    if (!pid) return;
    if (this.ui.mode3d && this.renderer3d) this.renderer3d.focusProvince(pid); else { this.map2d.focusProvince(pid, 2.2); }
    this.selectProvince(pid);
  }
  searchPick(query) {
    if (!this.game || !query) return;
    const s = this.game.state; const q = String(query).toLowerCase().trim();
    const prov = Object.values(s.provinces).find(p => (t(p.name) || '').toLowerCase().includes(q) || p.id.toLowerCase().includes(q) || p.name.toLowerCase().includes(q));
    const country = Object.values(s.countries).find(c => (t(c.name) || '').toLowerCase().includes(q) || c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q));
    if (prov && (!country || (t(prov.name) || '').toLowerCase().startsWith(q))) {
      if (this.ui.mode3d && this.renderer3d) this.renderer3d.focusProvince(prov.id); else this.map2d.focusProvince(prov.id, 2.3);
      this.selectProvince(prov.id);
    } else if (country) {
      this.ui.viewCountry = country.id; this.ui.panel = 'overview';
      const cap = s.provinces[country.capital];
      if (cap) { if (this.ui.mode3d && this.renderer3d) this.renderer3d.focusProvince(cap.id); else this.map2d.focusProvince(cap.id, 1.6); }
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
  startGame({ scenarioId, countryId, seed, observer, state = null }) {
    this.teardownRenderer();
    if (state) {
      this.game = new GrandStrategyGame({ state, storage: localStorage, autoSave: this.settings.autosave });
    } else {
      this.game = new GrandStrategyGame({ scenarioId, seed, playerId: observer ? null : countryId, observer, storage: localStorage, autoSave: this.settings.autosave });
    }
    const s = this.game.state;
    s.settings.showBorders = this.settings.showBorders !== false;
    s.settings.showLabels = this.settings.showLabels !== false;
    s.settings.colorblind = !!this.settings.colorblind;
    s.settings.mapMode = GS_MAP_MODES.some(m => m.id === this.ui.mapMode) ? this.ui.mapMode : 'political';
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
    if (this.ui.mode3d) this.enable3D(); else this.show2DCanvas();
  }
  teardownRenderer() {
    if (this.renderer3d) { try { this.renderer3d.dispose(); } catch { /* ignore */ } this.renderer3d = null; }
    this.$('gsMap3d')?.classList.add('hidden'); this.$('gs3dLabels')?.classList.add('hidden');
    this.$('gs3dHud')?.classList.add('hidden'); this.$('gs3dBanner')?.classList.add('hidden'); this.$('gs3dDebug')?.classList.add('hidden');
  }
  show2DCanvas() {
    this.$('gsMap')?.classList.remove('hidden'); this.$('gsMap3d')?.classList.add('hidden'); this.$('gs3dLabels')?.classList.add('hidden');
    this.$('gs3dHud')?.classList.add('hidden'); this.$('gs3dBanner')?.classList.add('hidden'); this.$('gsMinimap')?.parentElement?.classList.remove('hidden');
    this.$('gsApp')?.classList.remove('gs-mode-3d'); this.$('gsApp')?.classList.add('gs-mode-2d');
  }
  enable3D() {
    if (!this.game) return;
    if (this.ui.fallback3d) { this.showFallback(this.ui.fallbackReason || t('WebGL2 is not available in this browser.')); return; }
    if (!this.renderer3d) {
      if (!webgl2Supported()) { this.ui.fallback3d = true; this.ui.fallbackReason = 'WebGL2 is not supported by this browser or device.'; this.showFallback(this.ui.fallbackReason); return; }
      const canvas = this.$('gsMap3d');
      const r = new Renderer3D(canvas, {
        labelCanvas: this.$('gs3dLabels'), graphics: this.settings.graphics3d,
        onSelect: (id) => this.selectProvince(id),
        onHover: (id) => this.hover3D(id),
      });
      const init = r.init();
      if (!init.ok) { this.ui.fallback3d = true; this.ui.fallbackReason = init.reason || 'WebGL2 context could not be created.'; this.showFallback(this.ui.fallbackReason); return; }
      this.renderer3d = r;
    }
    const r = this.renderer3d;
    r.setGame(this.game);
    r.setMapMode(this.ui.mapMode);
    r.setSelection(this.ui.selProvince, this.ui.viewCountry);
    r.setGraphics(this.settings.graphics3d);
    r.refresh();
    r.start();
    this.$('gsFallback')?.classList.add('hidden');
    this.$('gsMap')?.classList.add('hidden');
    this.$('gsMap3d')?.classList.remove('hidden');
    this.$('gs3dLabels')?.classList.remove('hidden');
    this.$('gs3dHud')?.classList.remove('hidden');
    this.$('gs3dBanner')?.classList.remove('hidden');
    this.$('gsMinimap')?.parentElement?.classList.add('hidden');
    this.$('gsApp')?.classList.add('gs-mode-3d'); this.$('gsApp')?.classList.remove('gs-mode-2d');
    this.sync3DControls();
    this.renderAll(true);
  }
  showFallback(reason) {
    this.$('gs3dFallback')?.classList.remove('hidden');
    const fb = this.$('gs3dFallback');
    if (fb) fb.innerHTML = `<h3>${esc(t('GRAND STRATEGY – 3D BETA'))}</h3><p>${esc(t('The 3D Beta could not start on this device.'))}</p><p class="small muted">${esc(reason || '')}</p><p>${esc(t('The 2D political map uses the same save and simulation. Nothing was lost.'))}</p><button class="gs-btn primary" id="gsFallback2d">${esc(t('Return to 2D'))}</button>`;
    fb?.querySelector('#gsFallback2d')?.addEventListener('click', () => { this.ui.fallback3d = false; this.ui.mode3d = false; this.setMode3D(false); });
    this.$('gsMap')?.classList.remove('hidden'); this.$('gsMap3d')?.classList.add('hidden'); this.$('gs3dLabels')?.classList.add('hidden');
    this.$('gs3dHud')?.classList.add('hidden'); this.$('gs3dBanner')?.classList.add('hidden');
    this.$('gsApp')?.classList.remove('gs-mode-3d'); this.$('gsApp')?.classList.add('gs-mode-2d');
    this.renderAll(true);
  }
  setMode3D(on) {
    this.ui.mode3d = !!on;
    if (on) {
      if (this.$('gs3dFallback')) this.$('gs3dFallback').classList.add('hidden');
      this.enable3D();
    } else {
      if (this.renderer3d) this.renderer3d.stop();
      this.$('gs3dFallback')?.classList.add('hidden');
      this.show2DCanvas();
      this.map2d.invalidate();
      this.ui.fallback3d = false;
      this.renderAll(true);
    }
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
    const set = (id, prop, v) => { const el = this.$(id); if (el && el.type !== 'checkbox') el.value = v; else if (el) el.checked = !!v; };
    set('gs3dWater', 'waterQuality', g.waterQuality); set('gs3dEffects', 'effects', g.effects); set('gs3dDist', 'renderDistance', g.renderDistance);
    set('gs3dLabelsRange', 'labelDensity', g.labelDensity); set('gs3dRes', 'resolutionScale', g.resolutionScale); set('gs3dRoutes', 'showRoutes', g.showRoutes !== false);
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
    this.$('gsLegend').innerHTML = renderLegend(this.viewCtx);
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
      if (op && np) { if (op.textContent !== np.textContent) op.textContent = np.textContent; if (op.className !== np.className) op.className = np.className; }
      const os = oldTime.querySelectorAll('.tb-btn.speed'), ns = newTime.querySelectorAll('.tb-btn.speed');
      ns.forEach((nb, i) => { const ob = os[i]; if (ob) { if (ob.className !== nb.className) ob.className = nb.className; } });
      const ol = oldTime.querySelector('.tb-paused'), nl = newTime.querySelector('.tb-paused');
      if (nl && !ol) { const sp = document.createElement('span'); sp.className = 'tb-paused'; sp.textContent = t('Paused'); oldTime.appendChild(sp); }
      else if (!nl && ol) ol.remove();
    }
    const oldAct = tb.querySelector('.tb-actions'), newAct = temp.querySelector('.tb-actions');
    if (oldAct && newAct) {
      const pairs = [['[data-gs-act="notifications"]'], ['[data-gs-act="toggle-3d"]']];
      for (const [sel] of pairs) {
        const ob = oldAct.querySelector(sel), nb = newAct.querySelector(sel);
        if (ob && nb) { if (ob.textContent !== nb.textContent) ob.textContent = nb.textContent; if (ob.className !== nb.className) ob.className = nb.className; }
      }
    }
  }
  renderContent() {
    if (!this.game) return;
    this.viewCtx = { game: this.game, state: this.game.state, ui: this.ui, lang: this.lang, langs: LANGS };
    if (!PANELS.some(p => p.id === this.ui.panel) && this.ui.panel !== 'province') this.ui.panel = 'overview';
    const box = this.$('gsContent'); const scroll = box ? box.scrollTop : 0;
    box.innerHTML = renderPanel(this.viewCtx, this.ui.panel);
    if (box) box.scrollTop = scroll;
    if (this.ui.panel === 'statistics') this.drawChart();
  }
  renderAll(force = false) {
    if (!this.game) return;
    this.viewCtx = { game: this.game, state: this.game.state, ui: this.ui, lang: this.lang, langs: LANGS };
    this.ui.legend = mapLegend(this.ui.mapMode, this.game.state);
    this.$('gsTopbar').innerHTML = renderTopbar(this.viewCtx);
    this.$('gsNav').innerHTML = renderNav(this.viewCtx);
    this.$('gsLegend').innerHTML = renderLegend(this.viewCtx);
    this.renderContent();
  }
  drawChart() {
    const s = this.game?.state; const c = s?.playerId ? s.countries[s.playerId] : null;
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
  issueCmd(cmd) {
    if (!this.game || !cmd) return;
    const playerId = this.game.playerId;
    const res = this.game.dispatchCommand(playerId, cmd);
    if (!res.ok) { this.toast(t(res.reason || 'That action is not possible.'), 'bad'); return res; }
    if (res.accepted === false) this.toast(`${t('Offer declined')}: ${t(res.reason || '')}`, 'warn');
    else if (res.accepted === true) this.toast(t('Offer accepted.'), 'good');
    else if (cmd.type === 'recruitArmy') this.toast(t('Army recruited.'), 'good');
    else if (cmd.type === 'buildFleet') this.toast(t('Fleet built.'), 'good');
    else if (cmd.type === 'createFrontline') this.toast(t('Frontline created.'), 'good');
    else if (cmd.type === 'changeGovernment') this.toast(t('Government reformed.'), 'good');
    else if (cmd.type === 'resolveEvent') { /* handled by caller */ }
    else if (cmd.type === 'respondOffer') this.toast(res.accepted ? t('Offer accepted.') : t('Offer declined.'), res.accepted ? 'good' : 'info');
    if (cmd.type !== 'setSpeed' && cmd.type !== 'togglePause' && cmd.type !== 'pause' && cmd.type !== 'resume') this.liveDirty = true;
    if (this.ui.modal === 'saves' && cmd.type === 'load-slot') return res;
    if (cmd.type === 'resolveEvent') { /* modal handled in handleAct */ return res; }
    this.renderAll(true);
    return res;
  }
  refreshModal() {
    if (!this.modalOpen) return;
    const ctx = this.ctx();
    if (this.ui.modal === 'saves') this.openSaves(true);
    else if (this.ui.modal === 'settings') this.openSettings(true);
    else if (this.ui.modal === 'help') this.openHelp(this.ui.helpQuery, true);
    else if (this.ui.modal === 'notifications') this.openNotifications(true);
    void ctx;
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
      case 'start-scenario': this.ui.startScenario = d.id; this.renderStart(); break;
      case 'start-country': this.ui.startCountry = d.id; this.ui.startObserver = false; this.renderStart(); break;
      case 'start-game': {
        const seedEl = this.$('gsStartSeed'); const obsEl = this.$('gsStartObserver');
        this.ui.startSeed = Number(seedEl?.value) || 1066; this.ui.startObserver = !!obsEl?.checked;
        this.startGame({ scenarioId: this.ui.startScenario, countryId: this.ui.startCountry, seed: this.ui.startSeed, observer: this.ui.startObserver });
        break;
      }
      case 'load-modal': this.openSaves(); break;
      case 'save-modal': if (!this.game) break; this.openSaves(); break;
      case 'save-slot': {
        if (!this.game) break;
        const res = this.game.save(d.slot, localStorage);
        if (res.ok) this.toast(t('Game saved.'), 'good'); else this.toast(t(res.reason || 'Could not save.'), 'bad');
        this.openSaves(true); break;
      }
      case 'load-slot': {
        const res = loadFromSlot(localStorage, d.slot);
        if (!res.ok) { this.toast(t(res.reason || 'Could not load save.'), 'bad'); break; }
        const was3d = this.ui.mode3d;
        this.closeModal();
        this.startGame({ state: res.state });
        if (was3d) this.setMode3D(true);
        this.toast(t('Save loaded.'), 'good'); break;
      }
      case 'delete-slot': {
        const slot = d.slot;
        this.openConfirm(t('Delete this save?'), t('This cannot be undone.'), () => { deleteSlot(localStorage, slot); this.openSaves(true); });
        break;
      }
      case 'help-modal': this.openHelp(); break;
      case 'settings-modal': this.openSettings(); break;
      case 'notifications': this.openNotifications(); break;
      case 'clear-notifications': if (s) { s.notifications.forEach(n => { if (n.countryId === s.playerId || n.countryId === undefined) n.read = true; }); this.openNotifications(true); } break;
      case 'exit-menu': this.openConfirm(t('Return to the main menu?'), t('The latest autosave remains available in this browser.'), () => { if (this.renderer3d) this.renderer3d.stop(); this.game = null; location.href = 'game.html'; }); break;
      case 'toggle-3d': this.setMode3D(!this.ui.mode3d); break;
      case 'lang': this.settings.lang = d.id; this.saveSettings(); this.lang = d.id; setLang(d.id); this.populateMapModes(); this.populateSearchList(); if (this.ui.screen === 'start') this.renderStart(); else { this.renderAll(true); this.refreshModal(); } break;
      case 'modal-close': this.closeModal(); break;
      case 'confirm-yes': { const fn = this.pendingConfirm; this.pendingConfirm = null; this.closeModal(); if (fn) fn(); break; }
      case 'confirm-no': this.pendingConfirm = null; this.closeModal(); break;
      case 'respond-offer': this.issueCmd({ type: 'respondOffer', offerId: d.id, accept: d.accept === '1' }); break;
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
        let ids = this.ui.selArmy ? [this.ui.selArmy] : s.armies.filter(a => a.country === s.playerId && !a.battleId).map(a => a.id);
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
      case 'event-choice': {
        const id = Number(d.id); const choiceIndex = Number(d.choice || 0);
        if (!this.game) break;
        const res = this.game.dispatchCommand(this.game.playerId, { type: 'resolveEvent', eventId: id, choiceIndex });
        if (!res.ok) { this.toast(t(res.reason || 'That action is not possible.'), 'bad'); break; }
        this.closeModal();
        if (!this.eventPaused) this.game.dispatchCommand(this.game.playerId, { type: 'resume' });
        this.eventPaused = false;
        this.renderAll(true);
        break;
      }
      default: break;
    }
  }
  onChange(e) {
    const el = e.target; if (!el || !el.dataset) return;
    const kind = el.dataset.gsChange;
    if (kind === 'setting') {
      const key = el.dataset.key; const div = Number(el.dataset.div || 1);
      let val = el.type === 'checkbox' ? el.checked : Number(el.value) / div;
      this.settings[key] = val; this.saveSettings(); this.applySettings();
      if (key === 'uiScale' || key === 'textScale') this.settings = { ...this.settings, [key]: val };
      return;
    }
    if (!this.game) return;
    const value = el.value;
    switch (kind) {
      case 'law': this.issueCmd({ type: 'changeLaw', category: el.dataset.category, option: value }); break;
      case 'policy': this.issueCmd({ type: 'setPolicy', category: el.dataset.category, option: value }); break;
      case 'build-province': this.ui.selProvince = value; this.map2d.setSelection(value, this.ui.viewCountry); if (this.renderer3d) this.renderer3d.setSelection(value, this.ui.viewCountry); this.renderContent(); break;
      case 'assign-general': this.issueCmd({ type: 'assignGeneral', armyId: el.dataset.army, generalId: value || null }); break;
      case 'move-fleet': if (value) this.issueCmd({ type: 'moveFleet', fleetId: el.dataset.fleet, provinceId: value }); break;
      case 'assign-admiral': this.issueCmd({ type: 'assignAdmiral', fleetId: el.dataset.fleet, admiralId: value || null }); break;
      default: break;
    }
    if (el.id === 'gsHistType') { this.ui.histType = value; this.renderContent(); }
    if (el.id === 'gsHistCountry') { this.ui.histCountry = value; this.renderContent(); }
    if (el.id === 'gsHistSearch') { this.ui.histFilter = value; this.renderContent(); }
  }
  onInput(e) {
    const el = e.target; if (!el) return;
    if (el.dataset?.gsChange === 'setting') {
      const key = el.dataset.key; const div = Number(el.dataset.div || 1);
      this.settings[key] = el.type === 'checkbox' ? el.checked : Number(el.value) / div; this.saveSettings(); this.applySettings();
      return;
    }
    if (el.id === 'gsHistSearch') { this.ui.histFilter = el.value; const pos = el.selectionStart; this.renderContent(); const n = this.$('gsHistSearch'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }
    else if (el.id === 'gsHelpSearch') { this.ui.helpQuery = el.value; this.openHelp(el.value, true); }
  }
  openModal(html, kind) {
    this.ui.modal = kind; this.modalOpen = true;
    const m = this.$('gsModal'); m.innerHTML = html; m.classList.remove('hidden');
    if (kind !== 'event') this.$('gsContent')?.scrollTo?.(0, 0);
  }
  closeModal() {
    const m = this.$('gsModal'); m.classList.add('hidden'); m.innerHTML = '';
    this.modalOpen = false; this.ui.modal = null; this.pendingConfirm = null;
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
    if (this.ui.mode3d) ctx.ui.settings = { ...this.settings, raw3d: JSON.stringify(this.renderer3d?.getDebug?.() || {}, null, 1) };
    else ctx.ui.settings = { ...this.settings, raw3d: null };
    this.openModal(renderSettingsModal(ctx), 'settings');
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
    if (this.game && !this.game.state.observer) {
      this.eventPaused = this.game.state.paused;
      if (!this.eventPaused) this.game.dispatchCommand(this.game.playerId, { type: 'pause' });
    }
  }
  toast(text, kind = 'info') {
    const box = this.$('gsToasts'); if (!box) return;
    const d = document.createElement('div'); d.className = 'toast ' + (kind === 'warn' ? '' : kind); d.textContent = text;
    box.appendChild(d);
    setTimeout(() => d.remove(), 3600);
    while (box.children.length > 5) box.firstChild.remove();
  }

  // ================================================================ live loop
  frame(now) {
    try {
    const dt = Math.min(120, now - this.lastFrame); this.lastFrame = now;
    if (this.game && this.ui.screen === 'game') {
      const days = this.game.advanceRealTime(dt);
      if (days > 0) this.liveDirty = true;
      if (!this.ui.mode3d && !this.ui.fallback3d) {
        try { this.map2d.render(now); } catch (err) { console.error('map2d', err); }
      }
      if (this.liveDirty && now - this.lastTopUpdate > 300) {
        this.lastTopUpdate = now;
        this.updateTopbarLive();
      }
      if (this.liveDirty && now - this.lastPanelUpdate > 1100 && !this.sidebarHover && !this.modalOpen) {
        const ae = document.activeElement; const tag = ae?.tagName;
        if (!(ae && this.$('gsContent')?.contains(ae) && (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA'))) {
          this.lastPanelUpdate = now;
          this.renderContent();
        }
      }
      // Player events pause the simulation until a choice is made.
      if (!this.modalOpen && !this.game.state.observer && this.game.playerId && now - this.lastEventCheck > 300) {
        this.lastEventCheck = now;
        const entry = this.game.state.events.queue.find(e => e.countryId === this.game.playerId);
        if (entry) this.openEventModal(entry);
      }
      if (this.ui.mode3d && this.renderer3d && now - (this._lastDebug || 0) > 400) {
        this._lastDebug = now;
        const dbg = this.$('gs3dDebug');
        if (dbg && !dbg.classList.contains('hidden')) dbg.textContent = JSON.stringify(this.renderer3d.getDebug(), null, 1);
      }
    }

    } catch (err) { console.error("gs frame", err); this.lastFrame = now; }
    this.raf = requestAnimationFrame((n) => this.frame(n));
  }
}

function qOr(name, fallback) { try { const q = new URLSearchParams(location.search); return q.get(name) || fallback; } catch { return fallback; } }

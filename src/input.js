// Mouse, keyboard, touch and camera controls. All player intents are routed to the main app object.
// Mouse stays the primary desktop input. Touch (phones and tablets) uses: one-finger drag = pan,
// one-finger tap = select / give order, two-finger pinch = zoom, two-finger tap = cancel,
// minimap tap or drag = move the camera. Touch uses Pointer Events, so it also works on hybrid laptops.
import { TS, BUILDINGS } from './config.js';
import { shipLoadCandidates, garrisonCandidates } from './ui.js';

const WALLS = new Set(['palisade', 'stone_wall', 'gate']);
const ZOOM_MIN = 0.42, ZOOM_MAX = 1.7;

export class Input {
  constructor(app, appMain) {
    this.app = app; this.main = appMain;
    this.canvas = document.getElementById('game'); this.minimap = document.getElementById('minimap');
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, inWin: false };
    this.down = null;           // { button, x, y, world }
    this.mmDown = false;
    this.pan = null;            // middle mouse pan
    this.lastClickT = 0; this.lastClickEnt = null;
    this.edge = 18;
    this.pointers = new Map();  // active touch pointers: id -> { x, y }
    this.touch = { id: null, x0: 0, y0: 0, lx: 0, ly: 0, moved: false, t0: 0, multi: false, pinch: null, two: null };
    this.mmTouch = null;        // touch id that controls the minimap camera
    this.lastTouchT = -1e9;
    this._bind();
  }
  _bind() {
    const cv = this.canvas;
    window.addEventListener('keydown', (e) => this._keydown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.main.releaseKeys && this.main.releaseKeys(); });
    window.addEventListener('resize', () => { this.main.onResize && this.main.onResize(); });
    window.addEventListener('orientationchange', () => setTimeout(() => { this.main.onResize && this.main.onResize(); }, 180));
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('mousedown', (e) => this._mousedown(e));
    window.addEventListener('mousemove', (e) => this._mousemove(e));
    window.addEventListener('mouseup', (e) => this._mouseup(e));
    cv.addEventListener('wheel', (e) => this._wheel(e), { passive: false });
    cv.addEventListener('mouseleave', () => { this.mouse.inWin = false; });
    cv.addEventListener('mouseenter', () => { this.mouse.inWin = true; });
    this.minimap.addEventListener('contextmenu', (e) => e.preventDefault());
    this.minimap.addEventListener('mousedown', (e) => this._mmdown(e));
    window.addEventListener('mouseup', () => { this.mmDown = false; });
    // touch (and pen) input through pointer events
    cv.addEventListener('pointerdown', (e) => this._pdown(e));
    cv.addEventListener('pointermove', (e) => this._pmove(e));
    cv.addEventListener('pointerup', (e) => this._pup(e, false));
    cv.addEventListener('pointercancel', (e) => this._pup(e, true));
    this.minimap.addEventListener('pointerdown', (e) => this._mmpdown(e));
    this.minimap.addEventListener('pointermove', (e) => this._mmpmove(e));
    this.minimap.addEventListener('pointerup', (e) => this._mmpup(e));
    this.minimap.addEventListener('pointercancel', (e) => this._mmpup(e));
    // keep the page still when a touch drag ends outside the canvas
    document.addEventListener('gesturestart', (e) => { if (e.target && e.target.closest && e.target.closest('#game, #minimap, #hud')) e.preventDefault(); }, { passive: false });
  }
  _recentTouch() { return (typeof performance !== 'undefined' ? performance.now() : 0) - this.lastTouchT < 700; }
  _inField(e) {
    const t = e.target;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  }
  _keydown(e) {
    if (this._inField(e)) return;
    const app = this.app; const K = app.settings.keys;
    if (app.screen !== 'game' && app.screen !== 'editor') return;
    const code = e.code;
    // camera keys always tracked
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) { this.keys.add(code); }
    if (code === 'Escape') { e.preventDefault(); this.main.onCancel(); return; }
    if (code === 'Tab') { e.preventDefault(); this.main.selectIdle(); return; }
    if (code === 'Period') { this.main.selectIdle(); return; }
    if (code === 'KeyP' && app.screen === 'game') { this.main.togglePause(); return; }
    if ((code === 'Equal' || code === 'NumpadAdd') && app.screen === 'game') { this.main.changeSpeed(1); return; }
    if ((code === 'Minus' || code === 'NumpadSubtract') && app.screen === 'game') { this.main.changeSpeed(-1); return; }
    if (code === 'F9') { e.preventDefault(); this.main.toggleEditorPanel && this.main.toggleEditorPanel(); return; }
    if (app.screen !== 'game') return;
    if (e.ctrlKey || e.altKey || e.metaKey) {
      const m = /^Digit([1-9])$/.exec(code);
      if (m) { e.preventDefault(); this.main.saveGroup(Number(m[1])); }
      return;
    }
    const m = /^Digit([1-9])$/.exec(code);
    if (m) { this.main.selectGroup(Number(m[1])); return; }
    const act = Object.keys(K).find(k => K[k] === code);
    if (act) {
      e.preventDefault();
      if (act === 'buildMenu') this.main.toggleBuildMenu();
      else if (act === 'attackMove') this.main.toggleAttackMove();
      else if (act === 'stop') this.main.commandHotkey('stop');
      else if (act === 'guard') this.main.commandHotkey('guard');
      else if (act === 'delete') this.main.commandHotkey('delete');
      else if (act === 'home') this.main.centerHome();
      else if (act === 'idle') this.main.selectIdle();
      else if (act === 'pause') this.main.togglePause();
      else if (act === 'fullscreen') this.main.toggleFullscreen();
      else if (act === 'stance') this.main.commandHotkey('stance');
      else if (act === 'formation') this.main.commandHotkey('formation');
      else if (act === 'waypoint') this.main.commandHotkey('waypoint');
      else if (act === 'bell') this.main.toggleBell();
      else if (act === 'idleMilitary') this.main.selectIdleMilitary();
    }
  }
  _mousedown(e) {
    const app = this.app;
    if (app.screen !== 'game' && app.screen !== 'editor') return;
    if (this._recentTouch()) return;
    this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.inWin = true;
    if (e.button === 1) { this.pan = { x: e.clientX, y: e.clientY, cx: app.cam.x, cy: app.cam.y }; e.preventDefault(); return; }
    const w = this.main.renderer.toWorld(app, e.clientX, e.clientY);
    if (app.mode === 'editor') {
      if (e.button === 0) { this.main.editorClick(w, e.shiftKey, e.button); return; }
      if (e.button === 2) { this.main.editorRightClick(w); return; }
    }
    if (e.button === 0) {
      if (app.rallyPick && app.screen === 'game') { this.main.onRallyPick(w.x, w.y); this._updCursor(); return; }
      if (app.attackCursor && app.screen === 'game') { app.attackCursor = false; this.main.onCommandAt(w.x, w.y, e.shiftKey, 'attackMove'); this._updCursor(); return; }
      if (app.place) {
        this.down = { button: 0, x: e.clientX, y: e.clientY, world: w, placing: true };
        if (WALLS.has(app.place.btype)) app.wallDrag = [{ x: Math.floor(w.x / TS), y: Math.floor(w.y / TS) }];
        return;
      }
      this.down = { button: 0, x: e.clientX, y: e.clientY, world: w };
      app.drag = { active: false, x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY };
    } else if (e.button === 2) {
      if (app.rallyPick) { app.rallyPick = null; app.ui.lastSig = ''; this._updCursor(); return; }
      if (app.place) { this.main.onCancel(); return; }
      if (app.attackCursor) { app.attackCursor = false; this._updCursor(); return; }
      if (app.screen === 'game') this._rightCommand(w, e.shiftKey);
    }
  }
  _mousemove(e) {
    const app = this.app;
    if (this._recentTouch()) return;
    this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.inWin = true;
    // Edge scrolling must not run while the pointer is on HUD controls, menus or overlays:
    // clicking the top bar, a side panel or the minimap should never drift the camera.
    const t = e.target;
    this.mouse.overUi = !!(t && t.closest && t.closest('#topbar, #leftPanel, #econPanel, #selPanel, #bottomBar, #minimapWrap, #cmdPanel, #overlay, #modal, #boot, #toasts, .panel, .card'));
    if (this.pan) {
      const z = app.cam.zoom;
      app.cam.x = this.pan.cx - (e.clientX - this.pan.x) / z; app.cam.y = this.pan.cy - (e.clientY - this.pan.y) / z;
      this.main.clampCamera && this.main.clampCamera();
      return;
    }
    if (app.screen !== 'game' && app.screen !== 'editor') return;
    const w = this.main.renderer.toWorld(app, e.clientX, e.clientY);
    app.hoverWorld = w;
    if (this.down) {
      if (this.down.placing) {
        if (app.place && WALLS.has(app.place.btype) && app.wallDrag) {
          const a = app.wallDrag[0];
          const bx = Math.floor(w.x / TS), by = Math.floor(w.y / TS);
          app.wallDrag = [];
          const dx = Math.abs(bx - a.x), dy = Math.abs(by - a.y), n = Math.max(dx, dy);
          for (let k = 0; k <= n; k++) app.wallDrag.push({ x: Math.round(a.x + (bx - a.x) * (n ? k / n : 0)), y: Math.round(a.y + (by - a.y) * (n ? k / n : 0)) });
        }
        return;
      }
      const d = app.drag;
      if (d && (Math.abs(e.clientX - d.x0) > 5 || Math.abs(e.clientY - d.y0) > 5)) d.active = true;
      if (d) { d.x1 = e.clientX; d.y1 = e.clientY; }
      return;
    }
    if (app.mode === 'editor') { this.main.editorHover && this.main.editorHover(w); return; }
    // hover highlight (throttled)
    const now = performance.now();
    if (!this._lastHover || now - this._lastHover > 70) {
      this._lastHover = now;
      app.hover = app.screen === 'game' ? this.main.renderer.pickAt(app, w.x, w.y) : null;
    }
    this._updCursor();
  }
  _updCursor() {
    const app = this.app, cv = this.canvas;
    if (app.mode === 'editor') { cv.style.cursor = app.editor && app.editor.tool !== 'select' ? 'crosshair' : 'default'; return; }
    cv.style.cursor = app.place || app.attackCursor || app.rallyPick ? 'crosshair' : 'default';
  }
  _mouseup(e) {
    const app = this.app;
    if (this._recentTouch()) return;
    if (this.pan && e.button === 1) { this.pan = null; return; }
    if (e.button !== 0 || !this.down) return;
    const d = this.down; this.down = null;
    if (app.screen !== 'game') { if (d.placing) this.main.onCancel(); return; }
    const w = this.main.renderer.toWorld(app, e.clientX, e.clientY);
    if (d.placing) {
      if (app.place && WALLS.has(app.place.btype) && app.wallDrag && app.wallDrag.length) {
        const list = app.wallDrag.slice(); app.wallDrag = null;
        this.main.onPlaceWalls(list, e.shiftKey);
      } else {
        app.wallDrag = null;
        this.main.onPlaceClick(w.x, w.y, e.shiftKey);
      }
      return;
    }
    const drag = app.drag; app.drag = null;
    if (drag && drag.active) {
      const units = this.main.renderer.pickBox(app, drag.x0, drag.y0, drag.x1, drag.y1);
      this.main.onSelect(units.map(u => u.id), e.shiftKey, true);
      return;
    }
    const ent = this.main.renderer.pickAt(app, w.x, w.y);
    const now = performance.now();
    if (ent && ent.kind === 'unit' && ent.owner === app.pid && this.lastClickEnt === ent && now - this.lastClickT < 380) {
      // double click: all own units of the same type on screen
      const ids = [];
      for (const u of app.g.units) {
        if (u.owner === app.pid && !u.garrison && !u.dead && u.type === ent.type) {
          const p2 = this.main.renderer.toScreen(app, u.x, u.y);
          if (p2.x >= 0 && p2.y >= 0 && p2.x <= window.innerWidth && p2.y <= window.innerHeight) ids.push(u.id);
        }
      }
      this.main.onSelect(ids, e.shiftKey, true);
    } else {
      this.main.onSelectEntity(ent, e.shiftKey);
    }
    this.lastClickT = now; this.lastClickEnt = ent;
  }
  _rightCommand(w, shift) {
    const app = this.app, r = this.main.renderer;
    const ent = r.pickAt(app, w.x, w.y);
    this.main.onCommand(ent, w.x, w.y, shift);
  }
  _wheel(e) {
    const app = this.app; if (app.screen !== 'game' && app.screen !== 'editor') return;
    e.preventDefault();
    const before = this.main.renderer.toWorld(app, e.clientX, e.clientY);
    const f = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    app.cam.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, app.cam.zoom * f));
    const after = this.main.renderer.toWorld(app, e.clientX, e.clientY);
    app.cam.x += before.x - after.x; app.cam.y += before.y - after.y;
    this.main.clampCamera && this.main.clampCamera();
  }
  _mmdown(e) {
    const app = this.app; if (app.screen !== 'game' || !app.g) return;
    if (this._recentTouch()) return;
    const rect = this.minimap.getBoundingClientRect();
    const fx = (e.clientX - rect.left) / rect.width, fy = (e.clientY - rect.top) / rect.height;
    const wx = fx * app.g.w * TS, wy = fy * app.g.h * TS;
    if (e.button === 0 && e.altKey) { this.main.sendPing(wx, wy); }
    else if (e.button === 0) { app.cam.x = wx; app.cam.y = wy; this.mmDown = true; this.main.clampCamera && this.main.clampCamera(); }
    else if (e.button === 2) { this.main.minimapCommand(wx, wy); }
    e.preventDefault();
  }

  // ============================================================ touch input
  _pdown(e) {
    if (e.pointerType === 'mouse') return;
    this.lastTouchT = performance.now();
    const app = this.app;
    if (app.screen !== 'game' && app.screen !== 'editor') return;
    e.preventDefault();
    try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    this.mouse.inWin = false;
    const hint = document.getElementById('touchHint'); if (hint) hint.classList.add('hidden');
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const t = this.touch;
    if (this.pointers.size === 1) {
      t.id = e.pointerId; t.x0 = e.clientX; t.y0 = e.clientY; t.lx = e.clientX; t.ly = e.clientY;
      t.moved = false; t.t0 = performance.now(); t.multi = false; t.pinch = null; t.two = null;
    } else if (this.pointers.size === 2) {
      const pts = [...this.pointers.values()];
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      t.multi = true; t.moved = true;
      t.pinch = { d: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), zoom: app.cam.zoom, mid, cx: app.cam.x, cy: app.cam.y };
      t.two = { t0: performance.now(), moved: false, x: mid.x, y: mid.y, d0: t.pinch.d };
    }
  }
  _pmove(e) {
    if (e.pointerType === 'mouse') return;
    this.lastTouchT = performance.now();
    const app = this.app;
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (app.screen !== 'game' && app.screen !== 'editor') return;
    e.preventDefault();
    const t = this.touch;
    if (this.pointers.size >= 2 && t.pinch) {
      const pts = [...this.pointers.values()].slice(0, 2);
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const mx = (pts[0].x + pts[1].x) / 2, my = (pts[0].y + pts[1].y) / 2;
      const p = t.pinch;
      if (t.two && (Math.abs(d - t.two.d0) > 16 || Math.hypot(mx - t.two.x, my - t.two.y) > 16)) t.two.moved = true;
      const cw = window.innerWidth, ch = window.innerHeight;
      const nz = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, p.zoom * (d / Math.max(1, p.d))));
      const wx = (p.mid.x - cw / 2) / p.zoom + p.cx, wy = (p.mid.y - ch / 2) / p.zoom + p.cy;
      app.cam.zoom = nz; app.cam.x = wx - (mx - cw / 2) / nz; app.cam.y = wy - (my - ch / 2) / nz;
      this.main.clampCamera && this.main.clampCamera();
      return;
    }
    if (this.pointers.size === 1 && t.id === e.pointerId) {
      const dx = e.clientX - t.lx, dy = e.clientY - t.ly;
      if (!t.moved && Math.hypot(e.clientX - t.x0, e.clientY - t.y0) > 9) t.moved = true;
      if (t.moved) {
        const z = app.cam.zoom;
        app.cam.x -= dx / z; app.cam.y -= dy / z;
        this.main.clampCamera && this.main.clampCamera();
      }
      t.lx = e.clientX; t.ly = e.clientY;
    }
  }
  _pup(e, cancelled) {
    if (e.pointerType === 'mouse') return;
    this.lastTouchT = performance.now();
    const app = this.app;
    if (!this.pointers.has(e.pointerId)) return;
    const t = this.touch;
    const wasSingle = this.pointers.size === 1 && t.id === e.pointerId && !t.multi;
    this.pointers.delete(e.pointerId);
    try { this.canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (this.pointers.size === 0) {
      const two = t.two;
      if (t.multi && two && !two.moved && performance.now() - two.t0 < 450) this._twoFingerTap(two.x, two.y);
      else if (wasSingle && !cancelled && !t.moved && performance.now() - t.t0 < 650) this._touchTap(e.clientX, e.clientY);
      if (t.pinch) this.lastZoomT = performance.now();
      t.id = null; t.pinch = null; t.multi = false; t.two = null;
    }
  }
  _twoFingerTap(x, y) {
    const app = this.app;
    if (app.screen !== 'game' && app.screen !== 'editor') return;
    if (app.mode === 'editor') {
      if (app.editor && app.editor.tool === 'select' && app.g) {
        const w = this.main.renderer.toWorld(app, x, y);
        this.main.editorRightClick(w);
      } else this.main.onCancel();
      return;
    }
    if (app.place || app.attackCursor || app.buildMenu || app.rallyPick) { this.main.onCancel(); return; }
    this.main.onSelectEntity(null, false);
  }
  _touchTap(x, y) {
    const app = this.app, main = this.main, r = main.renderer;
    if (app.screen !== 'game' && app.screen !== 'editor') return;
    if (!app.g) return;
    if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return;
    const w = r.toWorld(app, x, y);
    app.hoverWorld = w;
    if (app.mode === 'editor') {
      if (app.editor && app.editor.tool !== 'select') { main.editorClick(w, false); return; }
      const ent0 = r.pickAt(app, w.x, w.y);
      main.onSelectEntity(ent0, false);
      return;
    }
    if (app.rallyPick) { main.onRallyPick(w.x, w.y); app.ui.lastSig = ''; return; }
    if (app.place) { main.onPlaceClick(w.x, w.y, true); app.ui.lastSig = ''; return; }
    if (app.attackCursor) { app.attackCursor = false; main.onCommandAt(w.x, w.y, false); app.ui.lastSig = ''; return; }
    const ent = r.pickAt(app, w.x, w.y);
    const add = !!(app.touch && app.touch.add);
    const selUnits = [];
    for (const id of app.sel.units) { const u = app.g.byId.get(id); if (u && !u.dead && u.kind === 'unit' && u.owner === app.pid && !u.garrison) selUnits.push(u); }
    const villagers = selUnits.filter(u => u.type === 'villager');
    const ownUnit = ent && ent.kind === 'unit' && ent.owner === app.pid && !ent.garrison;
    const ownBld = ent && ent.kind === 'building' && ent.owner === app.pid;
    // villagers get to work on a friendly building by tapping it: help build, repair, or work a farm
    if (villagers.length && ownBld && !add) {
      const def = BUILDINGS[ent.type];
      const needWork = !ent.done || ent.hp < ent.maxHp || (def && def.farm);
      if (needWork) { main.onCommand(ent, w.x, w.y, false); return; }
    }
    if (ownUnit && !add && selUnits.length && shipLoadCandidates(selUnits, ent).length) { main.onCommand(ent, w.x, w.y, false); return; }
    if (ownBld && !add && selUnits.length && garrisonCandidates(selUnits, ent).length) { main.onCommand(ent, w.x, w.y, false); return; }
    if (ownUnit && !add) { main.onSelect([ent.id], false); return; }
    if (ownBld && !add) { main.onSelectEntity(ent, false); return; }
    if (selUnits.length) { main.onCommand(ent, w.x, w.y, false); return; }
    main.onSelectEntity(ent, add);
  }
  _mmpdown(e) {
    if (e.pointerType === 'mouse') return;
    const app = this.app; if (app.screen !== 'game' || !app.g) return;
    e.preventDefault(); this.lastTouchT = performance.now();
    try { this.minimap.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    this.mmTouch = e.pointerId;
    this._mmTouchMove(e.clientX, e.clientY);
  }
  _mmTouchMove(cx, cy) {
    const app = this.app, g = app.g; if (!g) return;
    const rect = this.minimap.getBoundingClientRect();
    const fx = Math.max(0, Math.min(1, (cx - rect.left) / rect.width)), fy = Math.max(0, Math.min(1, (cy - rect.top) / rect.height));
    app.cam.x = fx * g.w * TS; app.cam.y = fy * g.h * TS;
    this.main.clampCamera && this.main.clampCamera();
  }
  _mmpmove(e) {
    if (e.pointerType === 'mouse') return;
    if (this.mmTouch !== e.pointerId) return;
    e.preventDefault(); this.lastTouchT = performance.now();
    this._mmTouchMove(e.clientX, e.clientY);
  }
  _mmpup(e) {
    if (e.pointerType === 'mouse') return;
    if (this.mmTouch === e.pointerId) { this.mmTouch = null; try { this.minimap.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ } }
  }
  // per-frame camera update
  update(dt) {
    const app = this.app;
    if (app.screen !== 'game' && app.screen !== 'editor') return;
    const cam = app.cam, z = cam.zoom;
    let vx = 0, vy = 0;
    const sp = 900 * dt / z;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) vx -= sp;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) vx += sp;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) vy -= sp;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) vy += sp;
    if (app.settings.edgeScroll !== false && this.mouse.inWin && !this.mouse.overUi && !this.pan && !this.pointers.size && !this._recentTouch()) {
      const e = this.edge, mx = this.mouse.x, my = this.mouse.y;
      if (mx <= e) vx -= sp; else if (mx >= window.innerWidth - e) vx += sp;
      if (my <= e) vy -= sp; else if (my >= window.innerHeight - e) vy += sp;
    }
    if (vx || vy) { cam.x += vx; cam.y += vy; this.main.clampCamera && this.main.clampCamera(); }
    if (this.mmDown && app.g) {
      const rect = this.minimap.getBoundingClientRect();
      const fx = Math.max(0, Math.min(1, (this.mouse.x - rect.left) / rect.width)), fy = Math.max(0, Math.min(1, (this.mouse.y - rect.top) / rect.height));
      cam.x = fx * app.g.w * TS; cam.y = fy * app.g.h * TS;
      this.main.clampCamera && this.main.clampCamera();
    }
  }
}

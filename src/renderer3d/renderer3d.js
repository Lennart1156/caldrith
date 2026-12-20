// WebGL2 Grand Strategy 3D Beta renderer. Real terrain mesh, water shader, borders, markers and picking.
// It reads the same authoritative Grand Strategy state as the 2D political map and never changes country state.
import { t } from '../i18n.js';
import { OrbitCamera } from './camera.js';
import { TERRAIN_VS, TERRAIN_FS, WATER_VS, WATER_FS, LINE_VS, LINE_FS, createProgram, QUALITY_PRESETS } from './materials.js';
import { buildTerrainMesh, buildWaterPlane, heightAtNorm } from './terrain3d.js';
import { buildBorders, buildProvinceHighlight, buildMarkers, buildRoutes, buildLabels } from './province3d.js';
import { pickProvince3D, projectPoint } from './picking.js';
import { resolveGraphics, FrameCounter } from './effects.js';
import { buildProvinceStyles } from '../grandstrategy/ui_map2d.js';

export function webgl2Supported() {
  try { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); } catch { return false; }
}

export class Renderer3D {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.labelCanvas = opts.labelCanvas || document.getElementById('gs3dLabels');
    this.opts = opts;
    this.camera = new OrbitCamera();
    this.gl = null; this.ready = false; this.active = false; this.failed = null;
    this.game = null; this.state = null; this.mapMode = 'political';
    this.selProvince = null; this.selCountry = null;
    this.graphics = resolveGraphics(opts.graphics || { quality: 'medium' });
    this.fps = new FrameCounter();
    this.raf = 0; this.lastNow = 0; this.lastTerrainBuild = 0; this.lastMarkerBuild = 0; this.lastHover = 0;
    this.terrainSig = ''; this.lastBuildDay = -1;
    this.stats = { triangles: 0, drawCalls: 0, labels: 0, resolution: '0×0' };
    this.keys = new Set();
    this.drag = null; this.pointers = new Map(); this.pinch = 0;
    this.hoverId = null;
    this._boundHandlers = [];
    this._timeStart = performance.now();
    this.resize();
  }
  init() {
    try {
      if (typeof document === 'undefined') return { ok: false, reason: 'No DOM available.' };
      const gl = this.canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
      if (!gl) { this.failed = 'WebGL2 is not supported by this browser or device.'; return { ok: false, reason: this.failed }; }
      this.gl = gl;
      this.progTerrain = createProgram(gl, TERRAIN_VS, TERRAIN_FS);
      this.progWater = createProgram(gl, WATER_VS, WATER_FS);
      this.progLine = createProgram(gl, LINE_VS, LINE_FS);
      this.uT = { vp: gl.getUniformLocation(this.progTerrain, 'uViewProj'), sun: gl.getUniformLocation(this.progTerrain, 'uSunDir'), highlight: gl.getUniformLocation(this.progTerrain, 'uHighlight'), dim: gl.getUniformLocation(this.progTerrain, 'uDim') };
      this.uW = { vp: gl.getUniformLocation(this.progWater, 'uViewProj'), time: gl.getUniformLocation(this.progWater, 'uTime'), wave: gl.getUniformLocation(this.progWater, 'uWave'), quality: gl.getUniformLocation(this.progWater, 'uWaterQuality') };
      this.uL = gl.getUniformLocation(this.progLine, 'uViewProj');
      this.createWater();
      this.bindEvents();
      this.ready = true;
      return { ok: true };
    } catch (err) {
      this.failed = String(err?.message || err);
      this.ready = false;
      return { ok: false, reason: this.failed };
    }
  }
  createBuffer() { const gl = this.gl; return { buf: gl.createBuffer(), vao: gl.createVertexArray() }; }
  uploadMesh(target, data) {
    const gl = this.gl;
    if (target.vao) gl.deleteVertexArray(target.vao);
    if (target.pos) gl.deleteBuffer(target.pos);
    if (target.col) gl.deleteBuffer(target.col);
    if (target.nrm) gl.deleteBuffer(target.nrm);
    if (target.idx) gl.deleteBuffer(target.idx);
    target.vao = gl.createVertexArray(); gl.bindVertexArray(target.vao);
    target.pos = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, target.pos); gl.bufferData(gl.ARRAY_BUFFER, data.positions, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    if (data.colors) { target.col = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, target.col); gl.bufferData(gl.ARRAY_BUFFER, data.colors, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, data.colors.length === data.positions.length / 3 * 4 ? 4 : 3, gl.FLOAT, false, 0, 0); }
    if (data.normals) { target.nrm = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, target.nrm); gl.bufferData(gl.ARRAY_BUFFER, data.normals, gl.STATIC_DRAW); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0); }
    if (data.indices) { target.idx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, target.idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW); target.count = data.indices.length; } else target.count = data.positions.length / 3;
    target.vertCount = data.positions.length / 3;
    gl.bindVertexArray(null);
  }
  createWater() {
    const gl = this.gl; const plane = buildWaterPlane();
    this.water = this.createBuffer();
    gl.bindVertexArray(this.water.vao);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, plane.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.terrain = this.createBuffer(); this.borders = this.createBuffer(); this.markers = this.createBuffer(); this.routes = this.createBuffer(); this.highlight = this.createBuffer();
  }
  setGame(game) {
    this.game = game; this.state = game?.state || null;
    if (this.state) {
      const c = this.state.playerId ? this.state.countries[this.state.playerId] : null;
      const cap = c ? this.state.world.provinces.find(g => g.id === c.capital) : null;
      if (cap) this.camera.focusNorm(cap.centerNorm.x, cap.centerNorm.y, 1.3);
      this.terrainSig = ''; this.lastTerrainBuild = 0; this.lastMarkerBuild = 0;
    }
  }
  setMapMode(mode) { this.mapMode = mode; this.terrainSig = ''; }
  setSelection(provinceId, countryId) {
    if (this.selProvince === provinceId && this.selCountry === countryId) return;
    this.selProvince = provinceId || null; this.selCountry = countryId || null; this.terrainSig = '';
    if (this.ready && this.state) this.rebuildHighlight();
  }
  setGraphics(graphics = {}) {
    this.graphics = resolveGraphics({ ...this.graphics, ...graphics });
    this.camera.far = 8 + (this.graphics.renderDistance || 1) * 12;
    this.canvas.style.imageRendering = 'auto';
  }
  focusProvince(provinceId) {
    if (!this.state) return;
    const geo = this.state.world.provinces.find(g => g.id === provinceId); if (!geo) return;
    this.camera.focusNorm(geo.centerNorm.x, geo.centerNorm.y, Math.min(this.camera.dist, 0.9));
  }
  resetCamera() { this.camera.reset(); }
  refresh() { this.terrainSig = ''; }

  rebuildTerrain() {
    const s = this.state; if (!s || !this.gl) return;
    const styles = buildProvinceStyles(s, this.mapMode, s.playerId, !!s.settings?.colorblind);
    const mesh = buildTerrainMesh(s, styles);
    this.uploadMesh(this.terrain, mesh);
    this.stats.triangles = mesh.triangleCount;
    this.rebuildBorders(styles);
    this.rebuildHighlight();
    this.lastTerrainBuild = performance.now();
    this.lastBuildDay = s.dayCount;
    this.terrainSig = this.computeTerrainSig();
  }
  rebuildBorders() {
    const s = this.state; if (!s || !this.gl) return;
    const borders = buildBorders(s, this.selProvince, this.selCountry, this.graphics.showBorders !== false);
    this.uploadMesh(this.borders, borders);
  }
  rebuildHighlight() {
    const s = this.state; if (!s || !this.gl) return;
    this.uploadMesh(this.highlight, buildProvinceHighlight(s, this.selProvince));
  }
  rebuildDynamic() {
    const s = this.state; if (!s || !this.gl) return;
    this.uploadMesh(this.markers, buildMarkers(s));
    const routes = buildRoutes(s);
    if (this.graphics.showRoutes !== false) this.uploadMesh(this.routes, routes); else this.routes.count = 0;
    this.lastMarkerBuild = performance.now();
  }
  computeTerrainSig() {
    const s = this.state; if (!s) return '';
    let sig = this.mapMode + '|' + (s.settings?.colorblind ? 1 : 0) + '|' + (this.selCountry || '');
    for (const p of Object.values(s.provinces)) sig += p.controller === p.owner ? p.owner.slice(0, 1) : 'X';
    return sig;
  }
  resize() {
    const c = this.canvas;
    const cssW = Math.max(200, c.clientWidth || 640), cssH = Math.max(160, c.clientHeight || 400);
    const dpr = Math.min(2, window.devicePixelRatio || 1) * (this.graphics.resolutionScale || 1);
    const w = Math.max(160, Math.round(cssW * dpr)), h = Math.max(120, Math.round(cssH * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    this.cssW = cssW; this.cssH = cssH; this.pixelRatio = dpr;
    this.camera.aspect = cssW / cssH;
    if (this.labelCanvas) {
      const ldpr = Math.min(2, window.devicePixelRatio || 1);
      const lw = Math.round(cssW * ldpr), lh = Math.round(cssH * ldpr);
      if (this.labelCanvas.width !== lw || this.labelCanvas.height !== lh) { this.labelCanvas.width = lw; this.labelCanvas.height = lh; }
      this.labelDpr = ldpr;
    }
    this.stats.resolution = `${c.width}×${c.height}`;
  }
  checkRebuild(now) {
    const s = this.state; if (!s || !this.ready) return;
    if (!this._lastSigCheck || now - this._lastSigCheck > 250) {
      this._lastSigCheck = now;
      const sig = this.computeTerrainSig();
      if (sig !== this.terrainSig && this.terrain) this.rebuildTerrain();
    }
    if (now - this.lastTerrainBuild > 1600 && s.dayCount !== this.lastBuildDay) this.rebuildTerrain();
    if (now - this.lastMarkerBuild > 450) this.rebuildDynamic();
  }
  renderFrame(now) {
    const gl = this.gl, s = this.state; if (!gl || !s || !this.ready) return;
    this.resize();
    this.checkRebuild(now);
    if (!this.terrain.vertCount) return;
    // keyboard camera movement
    if (this.active && this.keys.size) {
      const dt = Math.min(0.05, (now - (this._lastNow || now)) / 1000);
      let f = 0, r = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) f += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) f -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) r += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) r -= 1;
      if (f || r) this.camera.move(f, r, dt);
      if (this.keys.has('KeyQ')) this.camera.yaw += dt * 1.1;
      if (this.keys.has('KeyE')) this.camera.yaw -= dt * 1.1;
    }
    this._lastNow = now;
    const g = this.graphics;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0.055, 0.105, 0.165, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    const mats = this.camera.matrices();
    let draws = 0;
    // Terrain
    gl.useProgram(this.progTerrain);
    gl.uniformMatrix4fv(this.uT.vp, false, mats.viewProj);
    gl.uniform3f(this.uT.sun, 0.45, 0.78, 0.38);
    gl.uniform1f(this.uT.highlight, 0);
    gl.uniform1f(this.uT.dim, 1.0);
    gl.bindVertexArray(this.terrain.vao);
    gl.drawElements(gl.TRIANGLES, this.terrain.count, gl.UNSIGNED_INT, 0);
    draws++;
    // Water surface with animated waves
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.useProgram(this.progWater);
    gl.uniformMatrix4fv(this.uW.vp, false, mats.viewProj);
    const time = (now - this._timeStart) / 1000;
    gl.uniform1f(this.uW.time, g.effects ? time : 0);
    gl.uniform1f(this.uW.wave, g.wave);
    gl.uniform1f(this.uW.quality, g.waterQuality);
    gl.bindVertexArray(this.water.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    draws++; gl.depthMask(true); gl.disable(gl.BLEND);
    // Lines: borders, selection, routes
    gl.useProgram(this.progLine);
    gl.uniformMatrix4fv(this.uL, false, mats.viewProj);
    for (const layer of [this.borders, this.highlight, this.routes]) {
      if (!layer || !layer.count) continue;
      gl.bindVertexArray(layer.vao);
      gl.drawArrays(gl.LINES, 0, layer.count);
      draws++;
    }
    // Markers: capitals, armies, fleets, battles (unlit coloured triangles)
    if (this.markers.count) { gl.bindVertexArray(this.markers.vao); gl.drawArrays(gl.TRIANGLES, 0, this.markers.count); draws++; }
    gl.bindVertexArray(null);
    this.stats.drawCalls = draws;
    this.drawLabels(mats, g);
  }
  drawLabels(mats, g) {
    if (!this.labelCanvas) return;
    const ctx = this.labelCanvas.getContext('2d'); if (!ctx) return;
    const dpr = this.labelDpr || 1; const w = this.cssW, h = this.cssH;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.labelCanvas.width, this.labelCanvas.height);
    ctx.scale(dpr, dpr);
    const labels = buildLabels(this.state, this.camera, w, h, g.labelDensity, g.showLabels !== false);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const lb of labels) {
      if (lb.kind === 'country') {
        ctx.font = 'bold 13px Georgia, serif'; const tw = ctx.measureText(lb.text).width;
        ctx.fillStyle = 'rgba(10,14,22,0.72)'; ctx.fillRect(lb.x - tw / 2 - 6, lb.y - 16, tw + 12, 20);
        ctx.strokeStyle = 'rgba(240,201,106,0.8)'; ctx.lineWidth = 1; ctx.strokeRect(lb.x - tw / 2 - 6, lb.y - 16, tw + 12, 20);
        ctx.fillStyle = lb.color; ctx.fillText(lb.text, lb.x, lb.y - 6);
      } else if (lb.kind === 'province') {
        ctx.font = '11px Georgia, serif'; const tw = ctx.measureText(lb.text).width;
        ctx.fillStyle = 'rgba(10,14,22,0.55)'; ctx.fillRect(lb.x - tw / 2 - 3, lb.y - 7, tw + 6, 14);
        ctx.fillStyle = lb.color; ctx.fillText(lb.text, lb.x, lb.y);
      } else {
        ctx.font = 'bold 11px Georgia, serif'; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = 3; ctx.strokeText(lb.text, lb.x, lb.y);
        ctx.fillStyle = lb.color; ctx.fillText(lb.text, lb.x, lb.y);
      }
    }
    this.stats.labels = labels.length;
  }
  loop(now) {
    if (!this.active) return;
    this.fps.tick(now);
    try { this.renderFrame(now); } catch (err) { console.error('3D render', err); }
    this.raf = requestAnimationFrame((t) => this.loop(t));
  }
  start() { if (!this.ready) return; this.active = true; if (!this.raf) { this._timeStart = performance.now(); this.raf = requestAnimationFrame((t) => this.loop(t)); } }
  stop() { this.active = false; if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; } }
  getDebug() {
    return {
      fps: this.fps.fps, frameMs: Math.round(this.fps.lastFrameMs * 10) / 10, triangles: this.stats.triangles, drawCalls: this.stats.drawCalls, labels: this.stats.labels,
      resolution: this.stats.resolution, quality: this.graphics.quality, webgl2: this.ready, err: this.failed || null,
      camera: { dist: Math.round(this.camera.dist * 100) / 100, yaw: Math.round(this.camera.yaw * 100) / 100, pitch: Math.round(this.camera.pitch * 100) / 100 },
      selection: this.selProvince, mode: this.mapMode, simulatedDate: this.state ? `${this.state.date.day}.${this.state.date.month}.${this.state.date.year}` : '',
    };
  }
  pickAt(clientX, clientY) {
    if (!this.state || !this.ready) return null;
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left, sy = clientY - rect.top;
    return pickProvince3D(this.state, this.camera, sx, sy, this.cssW, this.cssH, (nx, ny) => heightAtNorm(this.state, nx, ny));
  }
  bindEvents() {
    const c = this.canvas;
    const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); this._boundHandlers.push([target, type, fn, opts]); };
    on(c, 'contextmenu', (e) => e.preventDefault());
    on(c, 'pointerdown', (e) => {
      c.setPointerCapture?.(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) { const p = [...this.pointers.values()]; this.pinch = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y); this.drag = null; return; }
      this.drag = { x: e.clientX, y: e.clientY, moved: 0, button: e.button, shift: e.shiftKey, mode: (e.button === 2 || e.button === 1 || e.shiftKey) ? 'pan' : 'orbit' };
    });
    on(c, 'pointermove', (e) => {
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const p = [...this.pointers.values()]; const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        if (this.pinch) this.camera.zoom(this.pinch - d);
        this.pinch = d; return;
      }
      if (this.drag) {
        const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
        this.drag.moved += Math.hypot(dx, dy); this.drag.x = e.clientX; this.drag.y = e.clientY;
        if (this.drag.mode === 'pan') this.camera.pan(dx, dy); else this.camera.orbit(dx, dy);
        return;
      }
      const now = performance.now();
      if (now - this.lastHover > 70 && this.active) {
        this.lastHover = now;
        const id = this.pickAt(e.clientX, e.clientY);
        if (id !== this.hoverId) { this.hoverId = id; if (this.opts.onHover) this.opts.onHover(id); }
      }
    });
    const up = (e) => {
      const had = this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = 0;
      if (this.drag && had) {
        const drag = this.drag; this.drag = null;
        if (drag.moved < 6 && drag.button === 0 && !drag.shift) {
          const id = this.pickAt(e.clientX, e.clientY);
          if (id) { if (this.opts.onSelect) this.opts.onSelect(id); }
          else if (this.opts.onBackground) this.opts.onBackground();
        }
      }
    };
    on(c, 'pointerup', up); on(c, 'pointercancel', up);
    on(c, 'wheel', (e) => { e.preventDefault(); this.camera.zoom(e.deltaY); }, { passive: false });
    on(c, 'pointerleave', () => { this.hoverId = null; if (this.opts.onHover) this.opts.onHover(null); });
    on(window, 'keydown', (e) => {
      if (!this.active) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) { this.keys.add(e.code); e.preventDefault(); }
      else if (e.code === 'KeyR') this.resetCamera();
      else if (e.code === 'KeyF' && this.selProvince) this.focusProvince(this.selProvince);
      else if (e.code === 'Equal' || e.code === 'NumpadAdd') this.camera.zoom(-1);
      else if (e.code === 'Minus' || e.code === 'NumpadSubtract') this.camera.zoom(1);
    });
    on(window, 'keyup', (e) => { this.keys.delete(e.code); });
    on(window, 'blur', () => { this.keys.clear(); this.drag = null; this.pointers.clear(); });
  }
  dispose() {
    this.stop();
    for (const [target, type, fn, opts] of this._boundHandlers) { try { target.removeEventListener(type, fn, opts); } catch { /* ignore */ } }
    this._boundHandlers = [];
    const gl = this.gl; if (!gl) return;
    for (const layer of [this.terrain, this.water, this.borders, this.markers, this.routes, this.highlight]) {
      if (!layer) continue;
      if (layer.vao) gl.deleteVertexArray(layer.vao); for (const k of ['pos', 'col', 'nrm', 'idx']) if (layer[k]) gl.deleteBuffer(layer[k]);
    }
    for (const p of [this.progTerrain, this.progWater, this.progLine]) if (p) gl.deleteProgram(p);
    this.ready = false;
  }
}

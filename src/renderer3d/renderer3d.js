// Unified Caldrith world renderer. One WebGL2 canvas draws the living world from the same authoritative
// Grand Strategy state as the 2D fallback map. The camera blends continuously between a flat top-down
// orthographic political map and a tilted perspective 3D world with terrain, water, rivers, lakes, roads,
// towns, animated armies, dynamic sun shadows, clouds and territory overlays. It never mutates state.
import { t } from '../i18n.js';
import { OrbitCamera, CAMERA_LIMITS, mat4LookAt, mat4Mul, mat4Ortho, clamp } from './camera.js';
import {
  TERRAIN_VS, TERRAIN_FS, WATER_VS, WATER_FS, LINE_VS, LINE_FS, CLOUD_VS, CLOUD_FS, DEPTH_VS, DEPTH_FS,
  createProgram, QUALITY_PRESETS,
} from './materials.js';
import { buildTerrainMesh, buildWaterPlane, buildCloudPlane, heightAtNorm, hexRgb } from './terrain3d.js';
import {
  buildBorders, buildProvinceHighlight, buildMarkers, buildRoutes, buildLabels, buildRoads, buildRiversAndLakes,
} from './province3d.js';
import { pickProvince3D } from './picking.js';
import { resolveGraphics, FrameCounter } from './effects.js';
import { MAP_LABEL_STYLE } from './map_style.js';
import { buildProvinceStyles } from '../grandstrategy/ui_map2d.js';
import { seasonOf } from '../grandstrategy/state.js';

export function webgl2Supported() {
  try { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); } catch { return false; }
}

function normalize3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export class Renderer3D {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.labelCanvas = opts.labelCanvas || (typeof document !== 'undefined' ? document.getElementById('gs3dLabels') : null);
    this.opts = opts;
    this.camera = new OrbitCamera();
    if (opts.cameraLimits) this.camera.setLimits(opts.cameraLimits);
    this.gl = null; this.ready = false; this.active = false; this.failed = null; this.contextLost = false;
    this.game = null; this.state = null; this.mapMode = 'political';
    this.selProvince = null; this.selCountry = null;
    this.graphics = resolveGraphics(opts.graphics || { quality: 'medium' });
    this.fps = new FrameCounter();
    this.raf = 0; this.lastNow = 0; this.lastTerrainBuild = 0; this.lastMarkerBuild = 0; this.lastHover = 0;
    this.terrainSig = -1; this.borderSig = -1; this._lastLabelKey = ''; this.lastBuildDay = -1; this.lastDynamicDay = -1; this._lastDetail = -1; this._lastSigCheck = 0;
    this.stats = { triangles: 0, drawCalls: 0, labels: 0, resolution: '0×0', lod: 1, blend: 0, view: '2d', shadows: false, autoQuality: null, contextRecoveries: 0 };
    this._eventsBound = false; this._lastAdaptCheck = 0; this._contextRestoreCount = 0;
    this.keys = new Set();
    this.drag = null; this.pointers = new Map(); this.pinch = 0; this.pinchMid = null;
    this.hoverId = null;
    this.shadowFbo = null; this.shadowTex = null; this.shadowSize = 0; this.shadowReady = false; this.dummyTex = null;
    this._lastShadowTime = 0; this._lastShadowSun = null; this._shadowRelief = -1; this.lightVP = null;
    this.sunDir = [0.45, 0.78, 0.38]; this.sunColor = [1, 0.96, 0.88]; this.ambientColor = [0.55, 0.58, 0.62];
    this.cloudOpacity = 0.18; this.fogColor = [0.075, 0.11, 0.16]; this.fogDensity = 0.12; this.dayHour = 11;
    this._boundHandlers = [];
    this._timeStart = (typeof performance !== 'undefined' ? performance.now() : 0);
    this.resize();
  }

  init() {
    try {
      if (typeof document === 'undefined') return { ok: false, reason: 'No DOM available.' };
      const gl = this.canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
      if (!gl) { this.failed = 'WebGL2 is not supported by this browser or device.'; return { ok: false, reason: this.failed }; }
      this.gl = gl;
      gl.getExtension('EXT_color_buffer_float');
      this.progTerrain = createProgram(gl, TERRAIN_VS, TERRAIN_FS);
      this.progWater = createProgram(gl, WATER_VS, WATER_FS);
      this.progLine = createProgram(gl, LINE_VS, LINE_FS);
      this.progCloud = createProgram(gl, CLOUD_VS, CLOUD_FS);
      this.progDepth = createProgram(gl, DEPTH_VS, DEPTH_FS);
      this.uT = {
        vp: gl.getUniformLocation(this.progTerrain, 'uViewProj'), height: gl.getUniformLocation(this.progTerrain, 'uHeightScale'),
        relief: gl.getUniformLocation(this.progTerrain, 'uRelief'), sun: gl.getUniformLocation(this.progTerrain, 'uSunDir'),
        sunColor: gl.getUniformLocation(this.progTerrain, 'uSunColor'), ambient: gl.getUniformLocation(this.progTerrain, 'uAmbientColor'),
        cam: gl.getUniformLocation(this.progTerrain, 'uCameraPos'), fogColor: gl.getUniformLocation(this.progTerrain, 'uFogColor'),
        fog: gl.getUniformLocation(this.progTerrain, 'uFogDensity'), highlight: gl.getUniformLocation(this.progTerrain, 'uHighlight'),
        dim: gl.getUniformLocation(this.progTerrain, 'uDim'), useShadow: gl.getUniformLocation(this.progTerrain, 'uUseShadow'),
        shadowTexel: gl.getUniformLocation(this.progTerrain, 'uShadowTexel'), lightVP: gl.getUniformLocation(this.progTerrain, 'uLightViewProj'),
        shadowMap: gl.getUniformLocation(this.progTerrain, 'uShadowMap'),
      };
      this.uW = {
        vp: gl.getUniformLocation(this.progWater, 'uViewProj'), time: gl.getUniformLocation(this.progWater, 'uTime'),
        wave: gl.getUniformLocation(this.progWater, 'uWave'), quality: gl.getUniformLocation(this.progWater, 'uWaterQuality'),
        relief: gl.getUniformLocation(this.progWater, 'uRelief'),
      };
      this.uL = { vp: gl.getUniformLocation(this.progLine, 'uViewProj'), relief: gl.getUniformLocation(this.progLine, 'uRelief'), lift: gl.getUniformLocation(this.progLine, 'uLift') };
      this.uQ = {
        vp: gl.getUniformLocation(this.progCloud, 'uViewProj'), relief: gl.getUniformLocation(this.progCloud, 'uRelief'),
        time: gl.getUniformLocation(this.progCloud, 'uTime'), opacity: gl.getUniformLocation(this.progCloud, 'uCloudOpacity'),
        color: gl.getUniformLocation(this.progCloud, 'uCloudColor'),
      };
      this.uD = { lightVP: gl.getUniformLocation(this.progDepth, 'uLightViewProj'), height: gl.getUniformLocation(this.progDepth, 'uHeightScale') };
      this.dummyTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.dummyTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.bindTexture(gl.TEXTURE_2D, null);
      this.terrain = this.makeTarget(); this.borders = this.makeTarget(); this.markers = this.makeTarget();
      this.routes = this.makeTarget(); this.highlight = this.makeTarget(); this.roads = this.makeTarget(); this.rivers = this.makeTarget();
      this.water = this.makeFlatLayer(buildWaterPlane().positions);
      this.cloud = this.makeFlatLayer(buildCloudPlane().positions);
      this.initShadowMap();
      if (!this._eventsBound) { this.bindEvents(); this._eventsBound = true; }
      this.ready = true;
      return { ok: true };
    } catch (err) {
      this.failed = String(err?.message || err);
      this.ready = false;
      return { ok: false, reason: this.failed };
    }
  }

  makeTarget() { return { vao: null, pos: null, col: null, nrm: null, idx: null, count: 0, vertCount: 0 }; }
  makeFlatLayer(positions) {
    const gl = this.gl; const target = this.makeTarget();
    target.vao = gl.createVertexArray(); gl.bindVertexArray(target.vao);
    target.pos = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, target.pos);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    target.vertCount = positions.length / 3; target.count = target.vertCount;
    return target;
  }
  uploadMesh(target, data) {
    const gl = this.gl;
    if (target.vao) gl.deleteVertexArray(target.vao);
    for (const k of ['pos', 'col', 'nrm', 'idx']) if (target[k]) gl.deleteBuffer(target[k]);
    target.pos = target.col = target.nrm = target.idx = null;
    target.vao = gl.createVertexArray(); gl.bindVertexArray(target.vao);
    target.pos = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, target.pos); gl.bufferData(gl.ARRAY_BUFFER, data.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    if (data.colors) {
      target.col = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, target.col); gl.bufferData(gl.ARRAY_BUFFER, data.colors, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, data.colors.length === data.positions.length / 3 * 4 ? 4 : 3, gl.FLOAT, false, 0, 0);
    }
    if (data.normals) {
      target.nrm = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, target.nrm); gl.bufferData(gl.ARRAY_BUFFER, data.normals, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);
    }
    if (data.indices) {
      target.idx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, target.idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
      target.count = data.indices.length;
    } else target.count = data.positions.length / 3;
    target.vertCount = data.positions.length / 3;
    gl.bindVertexArray(null);
  }

  // Real-time-depth shadow map for the terrain (sun direction changes with day time and season).
  initShadowMap() {
    this.shadowReady = false;
    const gl = this.gl;
    if (!gl) return false;
    try {
      const size = Math.max(256, Math.min(2048, Math.round(this.graphics.shadowSize || 1024)));
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D, null);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        gl.deleteFramebuffer(fbo); gl.deleteTexture(tex);
        this.shadowReady = false;
        return false;
      }
      this.shadowFbo = fbo; this.shadowTex = tex; this.shadowSize = size; this.shadowReady = true;
      return true;
    } catch {
      this.shadowReady = false;
      return false;
    }
  }
  ensureShadowMap() {
    if (!this.gl) return false;
    const wanted = Math.max(256, Math.min(2048, Math.round(this.graphics.shadowSize || 1024)));
    if (this.shadowReady && this.shadowSize === wanted) return true;
    if (this.shadowFbo) this.gl.deleteFramebuffer(this.shadowFbo);
    if (this.shadowTex) this.gl.deleteTexture(this.shadowTex);
    this.shadowFbo = null; this.shadowTex = null;
    return this.initShadowMap();
  }

  setGame(game) {
    this.game = game; this.state = game?.state || null;
    if (this.state) {
      const s = this.state;
      if (s.settings && s.settings.camera) this.camera.setState(s.settings.camera, true);
      else this.camera.setViewPreset('2d', true);
      this.terrainSig = -1; this.borderSig = -1; this._lastLabelKey = ''; this.lastTerrainBuild = 0; this.lastMarkerBuild = 0; this.lastDynamicDay = -1; this._lastSigCheck = 0;
      this._lastShadowSun = null;
    }
  }
  setMapMode(mode) { this.mapMode = mode; this.terrainSig = -1; this.borderSig = -1; }
  setSelection(provinceId, countryId) {
    if (this.selProvince === provinceId && this.selCountry === countryId) return;
    this.selProvince = provinceId || null; this.selCountry = countryId || null;
    // Selection only changes outlines, borders and labels; the terrain mesh itself is not rebuilt.
    this.borderSig = -1; this._lastLabelKey = '';
    if (this.ready && this.state) { this.rebuildBorders(); this.rebuildHighlight(); }
  }
  // Full recovery from a lost WebGL context: programs, buffers and shadow map are recreated on the same canvas.
  recoverContext() {
    if (!this.gl) return false;
    try {
      this.failed = null; this.contextLost = false;
      this.terrain = null; this.borders = null; this.markers = null; this.routes = null; this.highlight = null; this.roads = null; this.rivers = null;
      this.water = null; this.cloud = null; this.shadowFbo = null; this.shadowTex = null; this.shadowReady = false; this.shadowSize = 0; this.dummyTex = null;
      this.progTerrain = null; this.progWater = null; this.progLine = null; this.progCloud = null; this.progDepth = null;
      const res = this.init();
      if (res.ok) {
        this.terrainSig = -1; this.borderSig = -1; this._lastLabelKey = ''; this.lastBuildDay = -1; this.lastDynamicDay = -1; this._lastSigCheck = 0; this._lastDetail = -1; this._lastShadowSun = null;
        this._contextRestoreCount++; this.stats.contextRecoveries = this._contextRestoreCount;
        if (this.state) this.rebuildTerrain();
        if (this.active || this.opts.autoResumeOnRestore !== false) this.start();
        if (this.opts.onContextRestored) { try { this.opts.onContextRestored(this.getDebug()); } catch { /* listener errors must not break the renderer */ } }
      }
      return res.ok;
    } catch (err) {
      this.failed = String(err?.message || err); this.ready = false;
      return false;
    }
  }
  // Adaptive quality: step the preset down when the frame rate stays low, so weaker GPUs keep a usable map.
  adaptQuality(now) {
    if (this.graphics.adaptive === false) return;
    const fps = this.fps.fps;
    if (!fps || now - this._lastAdaptCheck < 3500) return;
    this._lastAdaptCheck = now;
    if (fps < 24 && this.graphics.quality !== 'low' && this.graphics.quality !== 'custom') {
      const next = this.graphics.quality === 'high' ? 'medium' : 'low';
      this.setGraphics({ quality: next });
      this.stats.autoQuality = next;
      this.resize();
    }
  }
  setGraphics(graphics = {}) {
    const prevShadowSize = this.graphics.shadowSize;
    this.graphics = resolveGraphics({ ...this.graphics, ...graphics });
    this.borderSig = -1; this._lastLabelKey = '';
    this.camera.far = 8 + (this.graphics.renderDistance || 1) * 12;
    this.canvas.style.imageRendering = 'auto';
    if (this.ready && this.graphics.shadowSize !== prevShadowSize) this.ensureShadowMap();
    if (this.ready && this.state) { this.rebuildBorders(); this.rebuildDynamic(true); }
  }
  focusProvince(provinceId, smooth = true) {
    if (!this.state) return;
    const geo = this.state.world.provinces.find(g => g.id === provinceId); if (!geo) return;
    const close = Math.min(this.camera.dist, 1.42);
    this.camera.focusNorm(geo.centerNorm.x, geo.centerNorm.y, close, { smooth, pitch: this.camera.pitch });
  }
  resetCamera() { this.camera.setViewPreset('2d', false); }
  setViewPreset(mode, instant = false) { this.camera.setViewPreset(mode, instant); return this.camera.getState(); }
  setTiltNorm(v) { this.camera.setTiltNorm(v); }
  getCameraState() { return this.camera.getState(); }
  setCameraState(saved, instant = true) { this.camera.setState(saved, instant); }
  getViewInfo() {
    return {
      mode: this.camera.viewMode(), target3D: this.camera.target3D, projection: this.camera.projectionMode(),
      blend: Math.round(this.camera.viewBlend * 1000) / 1000, relief: Math.round(this.camera.reliefScale() * 1000) / 1000,
      tiltNorm: Math.round(this.camera.tiltNorm() * 1000) / 1000, dist: Math.round(this.camera.dist * 1000) / 1000,
    };
  }
  refresh() { this.terrainSig = ''; }

  detailLevel() {
    const cam = this.camera;
    if (cam.viewBlend < 0.5) return cam.dist > 2.0 ? 0.3 : cam.dist > 1.45 ? 0.55 : 1;
    return cam.dist > 2.1 ? 0.35 : cam.dist > 1.75 ? 0.55 : cam.dist > 1.35 ? 0.72 : 1;
  }
  rebuildTerrain() {
    const s = this.state; if (!s || !this.gl) return;
    const styles = buildProvinceStyles(s, this.mapMode, s.playerId, !!s.settings?.colorblind);
    const mesh = buildTerrainMesh(s, styles);
    this.uploadMesh(this.terrain, mesh);
    this.stats.triangles = mesh.triangleCount;
    this.rebuildStatic();
    this.rebuildDynamic(true);
    this.lastTerrainBuild = performance.now();
    this.lastBuildDay = s.dayCount;
    this.terrainSig = this.computeTerrainSig();
  }
  rebuildBorders(force = false) {
    const s = this.state; if (!s || !this.gl) return;
    const sig = this.computeBorderSig();
    if (!force && sig === this.borderSig) return;
    this.borderSig = sig;
    this.uploadMesh(this.borders, buildBorders(s, this.selProvince, this.selCountry, this.graphics.showBorders !== false, 1));
  }
  rebuildHighlight() {
    const s = this.state; if (!s || !this.gl) return;
    this.uploadMesh(this.highlight, buildProvinceHighlight(s, this.selProvince, 1));
  }
  rebuildStatic() {
    const s = this.state; if (!s || !this.gl) return;
    const detail = this.detailLevel(); this._lastDetail = detail;
    this.rebuildBorders();
    this.rebuildHighlight();
    this.uploadMesh(this.roads, buildRoads(s, 1, detail));
    this.uploadMesh(this.rivers, buildRiversAndLakes(s, 1, detail));
  }
  rebuildDynamic(force = false) {
    const s = this.state; if (!s || !this.gl) return;
    const detail = this.detailLevel(); this._lastDetail = detail;
    this.uploadMesh(this.markers, buildMarkers(s, { heightScale: 1, detail }));
    const routes = this.graphics.showRoutes !== false ? buildRoutes(s, 1) : { positions: new Float32Array(0), colors: new Float32Array(0), count: 0 };
    this.uploadMesh(this.routes, routes);
    this.lastMarkerBuild = performance.now();
    this.lastDynamicDay = s.dayCount;
    void force;
  }
  // Compact 32-bit hashes replace long strings: no per-check string allocation, still sensitive to every map input.
  computeTerrainSig() {
    const s = this.state; if (!s) return -1;
    let h = 2166136261;
    const add = (str) => { for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } };
    add(this.mapMode); add(s.settings?.colorblind ? 'c' : '-'); add(String(s.settings?.historyYear || 'live'));
    for (const p of Object.values(s.provinces)) { add(p.owner || ''); add('>'); add(p.controller || ''); add(p.controller === p.owner ? 'o' : 'x'); }
    return h | 0;
  }
  computeBorderSig() {
    const s = this.state; if (!s) return -1;
    let h = 2166136261;
    const add = (str) => { for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } };
    add(this.mapMode); add(this.selCountry || ''); add(this.selProvince || ''); add(this.graphics.showBorders === false ? '0' : '1');
    for (const p of Object.values(s.provinces)) { add(p.owner || ''); add('>'); add(p.controller || ''); }
    return h | 0;
  }
  resize() {
    if (!this.canvas || typeof window === 'undefined') return;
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
    this._lastLabelKey = '';
    this.stats.resolution = `${c.width}×${c.height}`;
  }
  checkRebuild(now) {
    const s = this.state; if (!s || !this.ready) return;
    if (!this._lastSigCheck || now - this._lastSigCheck > 280) {
      this._lastSigCheck = now;
      const sig = this.computeTerrainSig();
      if (sig !== this.terrainSig && this.terrain) this.rebuildTerrain();
    }
    if (!this.terrain || !this.terrain.vao) return;
    const detail = this.detailLevel();
    // A small deadband stops detail levels from flickering at the threshold while zooming.
    const detailChanged = Math.abs(detail - this._lastDetail) > 0.08;
    if (detailChanged) this.rebuildStatic();
    const dynamicMap = this.mapMode === 'weather' || this.mapMode === 'stability' || this.mapMode === 'supply' || this.mapMode === 'trade';
    if (s.dayCount !== this.lastBuildDay && now - this.lastTerrainBuild > 1500) {
      this.lastBuildDay = s.dayCount;
      if (dynamicMap) { if (now - this.lastTerrainBuild > 3200) this.rebuildTerrain(); }
      else this.rebuildBorders();
    }
    // Marker geometry is heavier (towns, armies, fleets, routes); rebuild it less often while the player drags the camera.
    const markerDelay = (this.drag || this.pointers.size > 0) ? 900 : 450;
    if (now - this.lastMarkerBuild > markerDelay && (s.dayCount !== this.lastDynamicDay || detailChanged)) this.rebuildDynamic();
  }

  // Sun direction, colours, season and slow time-of-day cycle. This only affects rendering.
  updateSun(now) {
    const s = this.state; if (!s) return;
    const g = this.graphics;
    const season = seasonOf(s.date);
    const seasonElev = { Winter: 0.38, Spring: 0.56, Summer: 0.70, Autumn: 0.50 }[season] ?? 0.56;
    const seasonWarm = { Winter: 0.86, Spring: 1.0, Summer: 1.06, Autumn: 1.0 }[season] ?? 1.0;
    const elapsed = Math.max(0, (now - this._timeStart) / 1000);
    // One full day/night cycle in about 10 real minutes; time-of-day only drives light, never the simulation.
    const hours = g.timeOfDay === false ? 11.0 : (10.0 + elapsed * 0.04) % 24;
    this.dayHour = hours;
    const dayArc = Math.sin(((hours - 5.5) / 13.0) * Math.PI);
    const dayLight = clamp((dayArc + 0.25) / 0.85, 0.12, 1.0);
    const elevation = clamp(seasonElev * (0.55 + 0.45 * Math.max(0.05, dayArc)) + 0.12, 0.2, 0.95);
    const azimuth = ((hours - 6) / 12) * Math.PI;
    const cosEl = Math.cos(elevation * Math.PI * 0.5), sinEl = Math.sin(elevation * Math.PI * 0.5);
    const sun = normalize3([Math.cos(azimuth) * cosEl, sinEl, 0.34 + Math.sin(azimuth) * 0.22 * cosEl]);
    const warm = clamp(1 - sinEl / 0.55, 0, 1);
    const baseSun = [1.0, 0.96 - warm * 0.16, 0.86 - warm * 0.34];
    this.sunDir = sun;
    this.sunColor = [baseSun[0] * dayLight, baseSun[1] * dayLight, baseSun[2] * dayLight];
    const ambBase = 0.42 + 0.25 * dayLight;
    this.ambientColor = [ambBase * 0.72 * seasonWarm, ambBase * 0.78 * seasonWarm, ambBase * 0.92];
    const weatherCloud = g.clouds && g.effects ? clamp(0.045 + (season === 'Winter' ? 0.025 : season === 'Autumn' ? 0.015 : 0.005), 0, 0.1) : 0;
    this.cloudOpacity = weatherCloud;
    this.fogDensity = 0.12 + (season === 'Winter' ? 0.055 : season === 'Autumn' ? 0.02 : 0.01);
    const fogMix = clamp(0.25 + warm * 0.35, 0, 1);
    this.fogColor = [
      0.055 + fogMix * 0.10 * dayLight, 0.085 + fogMix * 0.085 * dayLight, 0.13 + fogMix * 0.05 * dayLight,
    ];
    // Directional light view-projection for the terrain shadow map.
    const up = Math.abs(sun[1]) > 0.96 ? [0, 0, 1] : [0, 1, 0];
    const eye = [sun[0] * 2.4, 0.03 + sun[1] * 2.4, sun[2] * 2.4];
    const view = mat4LookAt(eye, [0, 0.02, 0], up);
    const ortho = mat4Ortho(-1.0, 1.0, -0.86, 0.86, 0.05, 5.5);
    this.lightVP = mat4Mul(ortho, view);
  }

  renderShadowPass(now, relief) {
    const gl = this.gl, g = this.graphics;
    const enabled = g.shadows !== false && g.effects !== false;
    if (!enabled || relief < 0.02 || !this.shadowReady) return false;
    if (!this.ensureShadowMap()) return false;
    const sun = this.sunDir;
    const moved = !this._lastShadowSun || Math.abs(sun[0] - this._lastShadowSun[0]) + Math.abs(sun[1] - this._lastShadowSun[1]) + Math.abs(sun[2] - this._lastShadowSun[2]) > 0.008;
    if (!moved && now - this._lastShadowTime < 280 && Math.abs(this._shadowRelief - relief) < 0.01) return true;
    this._lastShadowTime = now; this._lastShadowSun = sun.slice(); this._shadowRelief = relief;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.progDepth);
    gl.uniformMatrix4fv(this.uD.lightVP, false, this.lightVP);
    gl.uniform1f(this.uD.height, relief);
    gl.bindVertexArray(this.terrain.vao);
    gl.drawElements(gl.TRIANGLES, this.terrain.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }

  renderFrame(now) {
    const gl = this.gl, s = this.state; if (!gl || !s || !this.ready) return;
    this.resize();
    const dt = Math.min(0.05, Math.max(0.001, (now - (this._lastNow || now)) / 1000));
    this._lastNow = now;
    // Keyboard camera movement.
    if (this.active && this.keys.size) {
      let f = 0, r = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) f += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) f -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) r += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) r -= 1;
      if (f || r) this.camera.move(f, r, dt);
      if (this.keys.has('KeyQ')) { this.camera.goal = null; this.camera.yaw += dt * 1.1; }
      if (this.keys.has('KeyE')) { this.camera.goal = null; this.camera.yaw -= dt * 1.1; }
    }
    this.camera.update(dt);
    this.checkRebuild(now);
    if (!this.terrain || !this.terrain.vertCount) return;
    this.updateSun(now);
    const mats = this.camera.matrices();
    const relief = mats.heightScale;
    const g = this.graphics;
    const useShadows = g.shadows !== false && g.effects !== false && relief > 0.05 && this.shadowReady;
    if (useShadows) this.renderShadowPass(now, relief);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const fc = this.fogColor;
    gl.clearColor(fc[0], fc[1], fc[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    let draws = 0;
    // --- terrain
    gl.useProgram(this.progTerrain);
    gl.uniformMatrix4fv(this.uT.vp, false, mats.viewProj);
    gl.uniform1f(this.uT.height, relief);
    gl.uniform1f(this.uT.relief, relief);
    gl.uniform3f(this.uT.sun, this.sunDir[0], this.sunDir[1], this.sunDir[2]);
    gl.uniform3f(this.uT.sunColor, this.sunColor[0], this.sunColor[1], this.sunColor[2]);
    gl.uniform3f(this.uT.ambient, this.ambientColor[0], this.ambientColor[1], this.ambientColor[2]);
    gl.uniform3f(this.uT.cam, mats.eye[0], mats.eye[1], mats.eye[2]);
    gl.uniform3f(this.uT.fogColor, fc[0], fc[1], fc[2]);
    gl.uniform1f(this.uT.fog, this.fogDensity);
    gl.uniform1f(this.uT.highlight, 0);
    gl.uniform1f(this.uT.dim, 1.0);
    gl.uniform1f(this.uT.useShadow, useShadows ? 1 : 0);
    gl.uniform1f(this.uT.shadowTexel, this.shadowSize ? 1 / this.shadowSize : 1 / 1024);
    if (this.lightVP) gl.uniformMatrix4fv(this.uT.lightVP, false, this.lightVP);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowReady ? this.shadowTex : this.dummyTex);
    gl.uniform1i(this.uT.shadowMap, 0);
    gl.bindVertexArray(this.terrain.vao);
    gl.drawElements(gl.TRIANGLES, this.terrain.count, gl.UNSIGNED_INT, 0);
    draws++;
    // --- water surface (waves and sparkle fade with relief; sea plane sits under the flat 2D land)
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.useProgram(this.progWater);
    gl.uniformMatrix4fv(this.uW.vp, false, mats.viewProj);
    const time = (now - this._timeStart) / 1000;
    gl.uniform1f(this.uW.time, g.effects ? time : 0);
    gl.uniform1f(this.uW.wave, g.wave);
    gl.uniform1f(this.uW.quality, g.waterQuality);
    gl.uniform1f(this.uW.relief, relief);
    gl.bindVertexArray(this.water.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    draws++; gl.depthMask(true); gl.disable(gl.BLEND);
    // --- rivers, roads, borders, selected province outline and routes (terrain-following lines)
    gl.useProgram(this.progLine);
    gl.uniformMatrix4fv(this.uL.vp, false, mats.viewProj);
    gl.uniform1f(this.uL.relief, relief);
    gl.uniform1f(this.uL.lift, 0.006);
    // Blended line work: rivers, roads, borders, selection and quiet dashed trade routes keep their alpha.
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    for (const layer of [this.routes, this.roads, this.rivers, this.borders, this.highlight]) {
      if (!layer || !layer.count) continue;
      gl.bindVertexArray(layer.vao);
      gl.drawArrays(gl.LINES, 0, layer.count);
      draws++;
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
    // --- markers: towns, capitals, armies, fleets, battles (unlit coloured solids, flat in 2D map view)
    if (this.markers.count) {
      gl.uniform1f(this.uL.lift, 0.008);
      gl.bindVertexArray(this.markers.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.markers.count);
      draws++;
    }
    // --- procedural clouds and atmosphere (3D only)
    if (g.clouds !== false && g.effects !== false && this.cloudOpacity > 0.005 && relief > 0.2) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.DEPTH_TEST);
      gl.useProgram(this.progCloud);
      gl.uniformMatrix4fv(this.uQ.vp, false, mats.viewProj);
      gl.uniform1f(this.uQ.relief, relief);
      gl.uniform1f(this.uQ.time, time);
      gl.uniform1f(this.uQ.opacity, this.cloudOpacity);
      gl.uniform3f(this.uQ.color, 0.86, 0.9, 0.96);
      gl.bindVertexArray(this.cloud.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      draws++; gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
    this.stats.drawCalls = draws;
    this.stats.blend = Math.round(relief * 1000) / 1000;
    this.stats.view = this.camera.viewMode();
    this.stats.lod = this.detailLevel();
    this.stats.shadows = useShadows;
    this.drawLabels(mats, g, relief);
  }

  drawLabels(mats, g, relief) {
    if (!this.labelCanvas) return;
    const ctx = this.labelCanvas.getContext('2d'); if (!ctx) return;
    const dpr = this.labelDpr || 1; const w = this.cssW, h = this.cssH;
    // Skip redundant label repaints while camera, selection and simulation day are unchanged.
    const cam = this.camera;
    const key = [Math.round(cam.target.x * 500), Math.round(cam.target.z * 500), Math.round(cam.yaw * 250), Math.round(cam.pitch * 250), Math.round(cam.dist * 250), Math.round((cam.viewBlend || 0) * 250), w, h, this.selProvince || '', this.selCountry || '', this.hoverId || '', this.state?.dayCount ?? 0, g.labelDensity, g.showLabels !== false ? 1 : 0, Math.round(relief * 100)].join('|');
    if (key === this._lastLabelKey) return;
    this._lastLabelKey = key;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.labelCanvas.width, this.labelCanvas.height);
    ctx.scale(dpr, dpr);
    const labels = buildLabels(this.state, this.camera, w, h, g.labelDensity, g.showLabels !== false, {
      heightScale: relief, selectedProvince: this.selProvince, hoverProvince: this.hoverId, selectedCountry: this.selCountry,
    });
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const ls = MAP_LABEL_STYLE;
    for (const lb of labels) {
      const box = lb.rect || (() => { const tw = lb.tw || 40; return { x0: lb.x - tw / 2, x1: lb.x + tw / 2, y0: lb.y - (lb.th || 16) / 2, y1: lb.y + (lb.th || 16) / 2 }; })();
      const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
      if (lb.kind === 'country') {
        const size = this.camera.viewBlend < 0.5 ? ls.country.fontSize3d : ls.country.fontSize3dTilted;
        ctx.font = `700 ${size}px Cinzel, "Cormorant Garamond", Georgia, serif`;
        ctx.fillStyle = 'rgba(12,10,8,0.80)'; ctx.fillRect(box.x0, box.y0, bw, bh);
        ctx.strokeStyle = 'rgba(216,184,120,0.84)'; ctx.lineWidth = 1; ctx.strokeRect(box.x0, box.y0, bw, bh);
        ctx.fillStyle = 'rgba(226,199,140,0.9)'; ctx.fillRect(box.x0 + 1, box.y1 - 2, bw - 2, 1);
        ctx.strokeStyle = ls.halo.color; ctx.lineWidth = ls.halo.width3d; ctx.strokeText(lb.text, lb.x, lb.y + 0.5);
        ctx.fillStyle = '#f6e6c2'; ctx.fillText(lb.text, lb.x, lb.y + 0.5);
      } else if (lb.kind === 'province') {
        ctx.font = `${lb.selected ? '700' : '600'} ${lb.selected ? ls.province.selectedFontSize3d : ls.province.fontSize3d}px "Cormorant Garamond", Georgia, serif`;
        ctx.fillStyle = lb.selected ? ls.plate.selectedCss : 'rgba(12,10,8,0.66)'; ctx.fillRect(box.x0, box.y0, bw, bh);
        if (lb.selected) { ctx.strokeStyle = 'rgba(216,184,120,0.88)'; ctx.lineWidth = 1; ctx.strokeRect(box.x0, box.y0, bw, bh); }
        ctx.strokeStyle = ls.halo.color; ctx.lineWidth = ls.halo.width3d; ctx.strokeText(lb.text, lb.x, lb.y + 0.5);
        ctx.fillStyle = lb.selected ? '#ffefc0' : '#f2e4c4'; ctx.fillText(lb.text, lb.x, lb.y + 0.5);
      } else {
        ctx.font = `700 ${ls.army.fontSize3d}px "Barlow Semi Condensed", "Segoe UI", sans-serif`;
        ctx.strokeStyle = ls.halo.color; ctx.lineWidth = ls.halo.width3d + 0.6; ctx.strokeText(lb.text, lb.x, lb.y);
        ctx.fillStyle = lb.color; ctx.fillText(lb.text, lb.x, lb.y);
      }
    }
    this.stats.labels = labels.length;
  }

  loop(now) {
    if (!this.active) return;
    this.fps.tick(now);
    try { this.renderFrame(now); this.adaptQuality(now); } catch (err) { console.error('world render', err); this.failed = String(err?.message || err); }
    this.raf = requestAnimationFrame((n) => this.loop(n));
  }
  start() { if (!this.ready) return; this.active = true; if (!this.raf) { this._timeStart = performance.now(); this.raf = requestAnimationFrame((n) => this.loop(n)); } }
  stop() { this.active = false; if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; } }
  getDebug() {
    return {
      fps: this.fps.fps, frameMs: Math.round(this.fps.lastFrameMs * 10) / 10, triangles: this.stats.triangles, drawCalls: this.stats.drawCalls, labels: this.stats.labels,
      resolution: this.stats.resolution, quality: this.graphics.quality, webgl2: this.ready, err: this.failed || null,
      camera: {
        dist: Math.round(this.camera.dist * 100) / 100, yaw: Math.round(this.camera.yaw * 100) / 100, pitch: Math.round(this.camera.pitch * 100) / 100,
        target: { x: Math.round(this.camera.target.x * 100) / 100, z: Math.round(this.camera.target.z * 100) / 100 },
      },
      view: this.getViewInfo(), projection: this.camera.projectionMode(), viewBlend: Math.round(this.camera.viewBlend * 100) / 100, relief: Math.round(this.camera.reliefScale() * 100) / 100,
      lod: this.stats.lod, shadows: !!(this.shadowReady && this.stats.shadows), shadowSize: this.shadowSize, clouds: this.graphics.clouds !== false, sunHour: Math.round(this.dayHour * 10) / 10,
      selection: this.selProvince, mode: this.mapMode, simulatedDate: this.state ? `${this.state.date.day}.${this.state.date.month}.${this.state.date.year}` : '',
    };
  }
  pickAt(clientX, clientY) {
    if (!this.state || !this.ready) return null;
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left, sy = clientY - rect.top;
    return pickProvince3D(this.state, this.camera, sx, sy, this.cssW, this.cssH, (nx, ny) => heightAtNorm(this.state, nx, ny), this.camera.reliefScale());
  }
  bindEvents() {
    const c = this.canvas;
    const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); this._boundHandlers.push([target, type, fn, opts]); };
    on(c, 'webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true; this.failed = 'WebGL context was lost.'; this.ready = false; this.stop();
      if (this.opts.onContextLost) { try { this.opts.onContextLost(this.failed); } catch { /* UI fallback must not throw */ } }
    });
    on(c, 'webglcontextrestored', () => {
      this.contextLost = false;
      // Restore programs, buffers and layers in place, then repaint the same simulation state.
      const ok = this.recoverContext();
      if (ok) this.refresh();
      else if (this.opts.onContextRestored) { try { this.opts.onContextRestored(null); } catch { /* ignore */ } }
    });
    on(c, 'contextmenu', (e) => e.preventDefault());
    on(c, 'pointerdown', (e) => {
      c.setPointerCapture?.(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const p = [...this.pointers.values()];
        this.pinch = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        this.pinchMid = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
        this.drag = null; return;
      }
      let mode = 'pan';
      if (e.button === 0 && !e.shiftKey && !e.ctrlKey && !e.altKey) mode = this.camera.viewBlend < 0.5 ? 'pan' : 'orbit';
      if (e.ctrlKey || e.altKey) mode = 'orbit';
      if (e.button === 2 || e.button === 1 || e.shiftKey) mode = 'pan';
      this.drag = { x: e.clientX, y: e.clientY, moved: 0, button: e.button, shift: e.shiftKey, ctrl: e.ctrlKey || e.altKey, mode };
    });
    on(c, 'pointermove', (e) => {
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const p = [...this.pointers.values()]; const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        const mid = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
        if (this.pinch > 0 && d > 0) this.camera.zoomByFactor(d / this.pinch);
        if (this.pinchMid) this.camera.pan((mid.x - this.pinchMid.x) * 0.6, (mid.y - this.pinchMid.y) * 0.6);
        this.pinch = d; this.pinchMid = mid;
        return;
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
      if (this.pointers.size < 2) { this.pinch = 0; this.pinchMid = null; }
      if (this.drag && had && this.pointers.size === 0) {
        const drag = this.drag; this.drag = null;
        if (drag.moved < 6 && drag.button === 0 && !drag.shift && !drag.ctrl) {
          const id = this.pickAt(e.clientX, e.clientY);
          if (id) { if (this.opts.onSelect) this.opts.onSelect(id); }
          else if (this.opts.onBackground) this.opts.onBackground();
        }
      }
    };
    on(c, 'pointerup', up); on(c, 'pointercancel', up);
    on(c, 'wheel', (e) => { e.preventDefault(); this.camera.zoomSmooth(e.deltaY > 0 ? 1 : -1); }, { passive: false });
    on(c, 'pointerleave', () => { this.hoverId = null; if (this.opts.onHover) this.opts.onHover(null); });
    on(window, 'keydown', (e) => {
      if (!this.active) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.target?.isContentEditable || e.target?.closest?.('[contenteditable="true"]')) return;
      // Do not move the camera behind an open dialog (modal background is inert).
      const modal = document.getElementById('gsModal');
      if (modal && !modal.classList.contains('hidden')) return;
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) { this.keys.add(e.code); e.preventDefault(); }
      else if (e.code === 'KeyR') { this.resetCamera(); e.preventDefault(); }
      else if (e.code === 'KeyV') { const to3d = !this.camera.target3D; this.setViewPreset(to3d ? '3d' : '2d', false); e.preventDefault(); }
      else if (e.code === 'Equal' || e.code === 'NumpadAdd') { this.camera.zoomSmooth(-1); e.preventDefault(); }
      else if (e.code === 'Minus' || e.code === 'NumpadSubtract') { this.camera.zoomSmooth(1); e.preventDefault(); }
    });
    on(window, 'keyup', (e) => { this.keys.delete(e.code); });
    on(window, 'blur', () => { this.keys.clear(); this.drag = null; this.pointers.clear(); this.pinch = 0; this.pinchMid = null; });
  }
  dispose() {
    this.stop();
    for (const [target, type, fn, opts] of this._boundHandlers) { try { target.removeEventListener(type, fn, opts); } catch { /* ignore */ } }
    this._boundHandlers = [];
    const gl = this.gl; if (!gl) return;
    const layers = [this.terrain, this.water, this.cloud, this.borders, this.markers, this.routes, this.highlight, this.roads, this.rivers];
    for (const layer of layers) {
      if (!layer) continue;
      if (layer.vao) gl.deleteVertexArray(layer.vao);
      for (const k of ['pos', 'col', 'nrm', 'idx']) if (layer[k]) gl.deleteBuffer(layer[k]);
    }
    if (this.shadowFbo) gl.deleteFramebuffer(this.shadowFbo);
    if (this.shadowTex) gl.deleteTexture(this.shadowTex);
    if (this.dummyTex) gl.deleteTexture(this.dummyTex);
    for (const p of [this.progTerrain, this.progWater, this.progLine, this.progCloud, this.progDepth]) if (p) gl.deleteProgram(p);
    this.ready = false;
  }
}

// The unified map renderer is also exported under its product name.
export { Renderer3D as WorldRenderer };

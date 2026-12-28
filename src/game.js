// Core game state and rules. No DOM access here: the whole file also runs in Node for tests.
import {
  TS, T, TERRAIN, BALANCE, CIV_BY_ID, UNITS, BUILDINGS, TECHS, TECH_BY_ID, AGES, AGE_COST, AGE_TIME,
  PLAYER_COLORS, DIFFICULTY, PERSONALITIES, RES_IDS, RESOURCE_INFO, ANIMALS, DEFAULT_MATCH, resName,
  PATH_MODS, PATH_MOD_SCALE,
} from './config.js';
import { RNG, clamp, dist, dist2, b64enc, b64dec, SpatialHash } from './util.js';
import { t, t as tr } from './i18n.js';
import { generateMap, EUROPE_BOUNDS, europeCountryAt } from './mapgen.js';
import { Pathfinder } from './pathfind.js';

export const SHIP_TYPES = new Set(Object.keys(UNITS).filter(k => UNITS[k].cls === 'naval'));
// Buildings that can hold a rally point for their produced units.
export const RALLY_BUILDINGS = new Set(['town_center', 'barracks', 'archery_range', 'stable', 'siege_workshop', 'dock']);

export function isMilitaryUnitType(type) {
  const def = UNITS[type];
  if (!def || type === 'scout' || def.worker || def.trader) return false;
  if (['infantry', 'archer', 'cavalry', 'siege'].includes(def.cls)) return true;
  return def.cls === 'naval' && def.atk > 0;
}
// Regicide hero units: never trained, garrisoned, shipped or put into armies. Their death ends the realm.
export function isHeroUnitType(type) { return !!(UNITS[type] && UNITS[type].cls === 'hero'); }

// Towers and castles that can hold a garrison of soldiers (the keys of BALANCE.towerGarrison).
export const TOWER_GARRISON_TYPES = new Set(Object.keys(BALANCE.towerGarrison || {}));
// Land soldiers (infantry, archers, cavalry) that can stand in a tower garrison. Scouts, villagers, siege and ships cannot.
export function isGarrisonUnitType(type) {
  const def = UNITS[type];
  return !!def && isMilitaryUnitType(type) && def.cls !== 'naval' && def.cls !== 'siege';
}
// Pure eligibility check shared by the game rules and the UI candidate helper.
export function canGarrisonUnit(b, u) {
  return !!(b && !b.dead && b.kind === 'building' && b.done && TOWER_GARRISON_TYPES.has(b.type) && u && u.kind === 'unit' && !u.dead
    && u.owner === b.owner && !u.garrison && !u.isShip && isGarrisonUnitType(u.type)
    && (Array.isArray(b.cargo) ? b.cargo.length : 0) < (BALANCE.towerGarrison[b.type] || 0));
}

export function newPlayerStats() {
  return {
    gathered: { food: 0, wood: 0, gold: 0, stone: 0 }, gatheredTotal: 0,
    spent: { food: 0, wood: 0, gold: 0, stone: 0 }, spentTotal: 0,
    trained: 0, lost: 0, killed: 0, built: 0, constructed: 0, builtByType: {},
    research: 0, techs: [], ageTimes: { 1: null, 2: null, 3: null },
    razed: 0, buildingsLost: 0, tradeGold: 0,
    producedByType: {}, villagersProduced: 0, militaryProduced: 0,
    militaryLost: 0, militaryLostByType: {},
  };
}

function ensurePlayerStats(st) {
  const base = newPlayerStats();
  if (!st || typeof st !== 'object') return base;
  for (const [k, v] of Object.entries(base)) {
    if (st[k] == null) st[k] = v;
    else if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [k2, v2] of Object.entries(v)) if (st[k][k2] == null) st[k][k2] = v2;
    }
  }
  for (let a = 1; a <= 3; a++) if (st.ageTimes[a] === undefined) st.ageTimes[a] = null;
  return st;
}

export function defaultBonus() {
  return {
    gather: { food: 1, wood: 1, gold: 1, stone: 1 },
    farmRate: 1, carry: 1, buildSpeed: 1, tradeProfit: 1, marketFee: 1, researchSpeed: 1, trainSpeed: 1,
    towerDmg: 1, towerRange: 1, wallHp: 1, buildingHp: 1, villagerHp: 1,
    housePop: 0, popBonus: 0,
    unitAtk: {}, unitHp: {}, unitSpeed: {}, unitRange: {}, unitArmor: {},
    unitCost: {}, buildingCost: {}, startBonus: { food: 0, wood: 0, gold: 0, stone: 0 },
  };
}

export function applyMods(b, m) {
  if (!m) return;
  const mulKeys = ['gather', 'unitAtk', 'unitHp', 'unitSpeed', 'unitRange', 'unitCost', 'buildingCost'];
  for (const k of mulKeys) if (m[k]) for (const [c, v] of Object.entries(m[k])) b[k][c] = (b[k][c] ?? 1) * v;
  if (m.unitArmor) for (const [c, v] of Object.entries(m.unitArmor)) b.unitArmor[c] = (b.unitArmor[c] || 0) + v;
  for (const k of ['farmRate', 'carry', 'buildSpeed', 'tradeProfit', 'marketFee', 'researchSpeed', 'trainSpeed', 'towerDmg', 'towerRange', 'wallHp', 'buildingHp', 'villagerHp']) {
    if (m[k] != null) b[k] *= m[k];
  }
  if (m.housePop) b.housePop += m.housePop;
  if (m.popBonus) b.popBonus += m.popBonus;
  if (m.startBonus) for (const [c, v] of Object.entries(m.startBonus)) b.startBonus[c] = (b.startBonus[c] || 0) + v;
}

export function formationSlots(n, form, spacing) {
  const out = [];
  if (n <= 1) { out.push({ r: 0, f: 0 }); return out; }
  if (form === 'column') { for (let i = 0; i < n; i++) out.push({ r: 0, f: i * spacing }); return out; }
  if (form === 'line') { for (let i = 0; i < n; i++) out.push({ r: (i - (n - 1) / 2) * spacing, f: 0 }); return out; }
  if (form === 'defensive') {
    const rows = n > 12 ? 3 : 2;
    const cols = Math.ceil(n / rows);
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / cols), col = i % cols;
      out.push({ r: (col - (cols - 1) / 2) * spacing, f: (row - (rows - 1) / 2) * spacing * 1.5 });
    }
    return out;
  }
  if (form === 'loose') spacing *= 1.9;
  const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols), col = i % cols;
    out.push({ r: (col - (cols - 1) / 2) * spacing, f: (row - (rows - 1) / 2) * spacing });
  }
  return out;
}

export class Game {
  constructor(cfg, save = null) {
    const base = { ...DEFAULT_MATCH, ...cfg };
    this.cfg = {
      seed: base.seed >>> 0, mapType: base.mapType, mapSize: base.mapSize, players: base.players,
      startResources: base.startResources, startAge: base.startAge, gameSpeed: base.gameSpeed || 1,
      victory: base.victory, startingVillagers: base.startingVillagers, startingScout: base.startingScout,
      fog: base.fog, campaignId: base.campaignId || null, mode: base.mode === 'regicide' ? 'regicide' : 'standard',
    };
    this.seed = this.cfg.seed;
    this.rng = new RNG((this.seed ^ 0x5bd1e995) || 1);
    this.time = 0; this.tick = 0; this.speed = this.cfg.gameSpeed || 1;
    this.nextId = 1;
    this.finished = false; this.winner = null;
    this.units = []; this.buildings = []; this.resources = []; this.animals = []; this.relics = [];
    this.armies = [];
    this.projectiles = []; this.effects = [];
    this.byId = new Map();
    this.players = [];
    this.svgTick = 0;
    this.hash = new SpatialHash(96);
    this.pathQueue = [];
    this.pathReqSeq = 0;
    this.events = []; this.eventSeq = 0;
    this.alerts = [];
    this.pings = [];
    this.timeline = [];
    this.aiStates = {};
    this.campaignState = null;
    this.fogEnabled = this.cfg.fog !== false;
    this.victory = (this.cfg.victory && this.cfg.victory.length ? this.cfg.victory : ['conquest']).slice();
    this.mapName = '';
    this.mapType = this.cfg.mapType;
    this.nationAt = null; this.landCostCache = new Map(); this.diploStamp = 0;
    this.roadAt = null; this.roadKey = '';
    this.pathEpoch = 0; this.pathCostCache = new Map();
    this.routeEpoch = 0; this.routeScanEpoch = -1; this.routeDirty = null;
    this.fog = [];
    this.effectPool = [];
    this.projPool = [];
    if (save) this._load(save); else this._newGame();
  }

  // ---------------------------------------------------------------- events
  msg(pid, text, kind = 'info', x = 0, y = 0) {
    this.eventSeq++;
    this.events.push({ id: this.eventSeq, t: this.time, pid, text, kind, x, y });
    if (this.events.length > 80) this.events.splice(0, this.events.length - 80);
  }

  // ---------------------------------------------------------------- setup
  _newGame() {
    const cfg = this.cfg;
    const map = cfg.map || generateMap({ seed: this.seed, size: cfg.mapSize, type: cfg.mapType, players: cfg.players.length });
    this.w = map.w; this.h = map.h; this.terrain = map.terrain;
    this.starts = map.starts; this.mapName = map.name; this.mapType = map.type || cfg.mapType;
    this._buildGrids();
    this._buildNations();

    cfg.players.forEach((ps, i) => this._addPlayer(ps, i));
    // Apply civilization (and difficulty) bonuses before the starting settlement and units are created.
    for (const p of this.players) {
      this.computeBonus(p);
      for (const [r, v] of Object.entries(p.bonus.startBonus || {})) p.resources[r] = (p.resources[r] || 0) + v;
    }
    this.fog = this.players.map(() => new Uint8Array(this.w * this.h));
    for (const r of map.resources) this.addResource(r.type, r.tx, r.ty, r.amount, true);
    for (const a of map.animals) this.addAnimal(a.type, a.x, a.y);
    for (const rl of map.relics) this.addRelic(rl.tx, rl.ty);

    // Starting settlement for each player
    for (const p of this.players) {
      const s = this.starts[p.id];
      const tx = clamp(s.x - 1, 1, this.w - 4), ty = clamp(s.y - 1, 1, this.h - 4);
      // find a valid 3x3 spot for the Town Center near the planned start
      let spot = this.findBuildSpot(p.id, 'town_center', s.x, s.y, 4);
      let b = this.placeBuilding(p.id, 'town_center', spot ? spot.bx : tx, spot ? spot.by : ty, { free: true, complete: true });
      p.startX = b ? b.x : (s.x + 0.5) * TS; p.startY = b ? b.y : (s.y + 0.5) * TS;
      // Keep starting units inside their own realm on bordered maps: a villager placed across a peaceful
      // border could never walk home again.
      const placeHome = (x, y) => {
        const pos0 = this.findFreeSpotNear(x, y, false);
        if (!this.nationAt) return pos0;
        const own = (px, py) => {
          const nx = clamp(Math.floor(px / TS), 0, this.w - 1), ny = clamp(Math.floor(py / TS), 0, this.h - 1);
          const no = this.nationOwnerAt(nx, ny);
          return no === -1 || no === p.id;
        };
        if (own(pos0.x, pos0.y)) return pos0;
        const bx = clamp(Math.floor(p.startX / TS), 1, this.w - 2), by = clamp(Math.floor(p.startY / TS), 1, this.h - 2);
        for (let r = 1; r <= 14; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const tx = bx + dx, ty = by + dy;
          if (tx < 1 || ty < 1 || tx >= this.w - 1 || ty >= this.h - 1) continue;
          const no = this.nationOwnerAt(tx, ty);
          if (no !== -1 && no !== p.id) continue;
          const spot2 = this.findFreeSpotNear((tx + 0.5) * TS, (ty + 0.5) * TS, false);
          if (own(spot2.x, spot2.y)) return spot2;
        }
        return pos0;
      };
      const nv = cfg.startingVillagers != null ? cfg.startingVillagers : 3;
      for (let k = 0; k < nv; k++) {
        const a = (k / Math.max(1, nv)) * Math.PI * 2 + 0.6;
        const pos = placeHome(p.startX + Math.cos(a) * 70, p.startY + Math.sin(a) * 70);
        this.addUnit('villager', p.id, pos.x, pos.y);
      }
      if (cfg.startingScout) {
        const pos = placeHome(p.startX + 80, p.startY + 40);
        this.addUnit('scout', p.id, pos.x, pos.y);
      }
      if (cfg.mode === 'regicide') {
        // Every realm begins with one Sovereign beside its Town Center. Its death ends the realm.
        const pos = placeHome(p.startX - 92, p.startY + 36);
        this.addUnit('sovereign', p.id, pos.x, pos.y);
      }
      this.recomputeFog(p.id);
    }
    for (const p of this.players) this.recomputeFog(p.id);
  }

  _addPlayer(ps, i) {
    const civ = CIV_BY_ID[ps.civ] ? ps.civ : 'edenmoor';
    const di = i % PLAYER_COLORS.length;
    const p = {
      id: i, name: ps.name || `Player ${i + 1}`, civ, colorIdx: ps.colorIdx != null ? ps.colorIdx : di,
      color: PLAYER_COLORS[ps.colorIdx != null ? ps.colorIdx : di],
      team: ps.team != null ? ps.team : i, isAI: !!ps.isAI,
      difficulty: ps.difficulty || 'normal', personality: ps.personality || 'balanced',
      resources: { food: 0, wood: 0, gold: 0, stone: 0 }, age: ps.startAge != null ? ps.startAge : (this.cfg.startAge || 0),
      researched: [], bonus: defaultBonus(),
      popUsed: 0, popQueued: 0, popCap: 0,
      diplo: {}, relScore: {}, shareVision: {}, proposals: [],
      market: { pressure: { food: 0, wood: 0, gold: 0, stone: 0 } },
      stats: newPlayerStats(),
      defeated: false, wonderT: 0, relicT: 0, autoAssign: false, bellOn: false, autoScout: false,
      startX: 0, startY: 0, attackGroup: [], lastAlertT: -99, ai: null,
      ageAdvancingTo: null,
    };
    let amt = ps.startResources != null ? ps.startResources : this.cfg.startResources;
    if (typeof amt === 'number') amt = { food: amt, wood: amt, gold: Math.round(amt / 2), stone: Math.round(amt / 2) };
    if (!amt) amt = { food: 200, wood: 200, gold: 100, stone: 100 };
    for (const r of RES_IDS) p.resources[r] = amt[r] || 0;
    this.players.push(p);
    // Initial diplomacy: teammates are allied. On Europe — Nations the kingdoms start at peace, because
    // borders are closed to armies unless the two rulers are at war (war is declared in the Diplomacy panel).
    const startRel = (allied) => allied ? 'ally' : (this.mapType === 'europe_nations' ? 'peace' : 'war');
    for (const q of this.players) {
      if (q === p) continue;
      const allied = q.team === p.team;
      p.diplo[q.id] = startRel(allied);
      p.relScore[q.id] = allied ? 90 : 50;
      if (q.diplo[p.id] == null) { q.diplo[p.id] = startRel(allied); q.relScore[p.id] = allied ? 90 : 50; }
    }
  }

  _buildGrids() {
    const n = this.w * this.h;
    this.pathEpoch = (this.pathEpoch || 0) + 1;
    this.pathCostCache = new Map();
    this.landVersion = (this.landVersion || 0) + 1; this.landCostCache = new Map();
    this.routeDirty = null; this.routeScanEpoch = -1;
    this.routeEpoch = (this.routeEpoch || 0) + 1;
    this.costLand = new Float32Array(n);
    this.costShip = new Float32Array(n);
    this.blockLand = new Uint8Array(n);
    this.blockShip = new Uint8Array(n);
    this.gateOwner = new Uint8Array(n);
    this.resAt = new Int32Array(n);
    this.paths = new Pathfinder(this.w, this.h);
    for (let i = 0; i < n; i++) this.refreshTile(i);
    this.fog = this.players.map(() => new Uint8Array(n));
  }

  refreshTile(i) {
    const t = this.terrain[i];
    const info = TERRAIN[t];
    const nl = (t === T.WATER || t === T.MOUNTAIN || this.blockLand[i]) ? 0 : info.cost;
    const ns = (t === T.WATER && !this.blockShip[i]) ? 1 : 0;
    if (this.costLand) { const p = this.costLand[i]; this.costLand[i] = nl; if (this.costLand[i] !== p) { this.landVersion = (this.landVersion || 0) + 1; this._bumpPathEpoch(); } }
    if (this.costShip) { const p = this.costShip[i]; this.costShip[i] = ns; if (this.costShip[i] !== p) this._bumpPathEpoch(); }
  }

  // Path caches are keyed by pathEpoch. routeEpoch additionally marks changes that can change which
  // route is best (roads, diplomacy, fallen realms) and triggers a replan scan for moving units.
  invalidatePaths(route = false, rect = null) {
    this.pathEpoch = (this.pathEpoch || 0) + 1;
    if (!route) return;
    this.routeEpoch = (this.routeEpoch || 0) + 1;
    if (rect && this.w > 0) {
      const d = this.routeDirty;
      if (!d) this.routeDirty = { x0: rect.x0, y0: rect.y0, x1: rect.x1, y1: rect.y1 };
      else {
        if (rect.x0 < d.x0) d.x0 = rect.x0; if (rect.y0 < d.y0) d.y0 = rect.y0;
        if (rect.x1 > d.x1) d.x1 = rect.x1; if (rect.y1 > d.y1) d.y1 = rect.y1;
      }
    } else {
      this.routeDirty = { x0: 0, y0: 0, x1: this.w - 1, y1: this.h - 1 };
    }
  }
  _bumpPathEpoch() { this.invalidatePaths(false); }

  // ---------------------------------------------------------------- bonuses & stats
  computeBonus(p) {
    const b = defaultBonus();
    applyMods(b, CIV_BY_ID[p.civ].mods);
    for (const tid of p.researched) { const t = TECH_BY_ID[tid]; if (t) applyMods(b, t.mods); }
    if (p.isAI) {
      const d = DIFFICULTY[p.difficulty] || DIFFICULTY.normal;
      for (const r of RES_IDS) b.gather[r] *= d.gatherMult;
      b.researchSpeed *= d.researchMult;
      b.trainSpeed *= d.trainMult;
    }
    p.bonus = b;
  }

  refreshPlayer(pid) {
    const p = this.players[pid];
    this.computeBonus(p);
    for (const b of this.buildings) if (b.owner === pid) this.refreshBuilding(b);
    for (const u of this.units) if (u.owner === pid) this.refreshUnit(u);
    this.recomputePopCap(pid);
  }

  unitStats(pid, type) {
    const base = UNITS[type];
    const b = this.players[pid].bonus;
    const cls = base.cls;
    const hpM = (b.unitHp[cls] || 1) * (cls === 'villager' ? b.villagerHp : 1);
    const atkM = b.unitAtk[cls] || 1;
    const armAdd = (b.unitArmor[cls] || 0) + (b.unitArmor.all || 0);
    return {
      hp: Math.max(1, Math.round(base.hp * hpM)),
      atk: Math.round(base.atk * atkM * 10) / 10,
      buildingAtk: base.buildingAtk ? Math.round(base.buildingAtk * atkM * 10) / 10 : 0,
      range: base.range * (b.unitRange[cls] || 1),
      minRange: base.minRange || 0,
      reload: base.reload,
      armorM: base.armor.melee + armAdd, armorR: base.armor.ranged + armAdd,
      speed: base.speed * (b.unitSpeed[cls] || 1),
      vision: base.vision + (cls === 'cavalry' ? 0 : 0), radius: base.radius,
      regen: base.regen || 0, pop: base.pop,
    };
  }

  buildingStats(pid, btype) {
    const base = BUILDINGS[btype];
    const b = this.players[pid].bonus;
    const hpM = base.wall ? b.wallHp : b.buildingHp;
    return {
      hp: Math.round(base.hp * hpM),
      atk: base.attack ? Math.round(base.attack.atk * b.towerDmg * 10) / 10 : 0,
      range: base.attack ? base.attack.range * b.towerRange : 0,
      reload: base.attack ? base.attack.reload : 0,
      armorM: base.armor.melee, armorR: base.armor.ranged,
    };
  }

  refreshUnit(u) {
    const st = this.unitStats(u.owner, u.type);
    const ratio = u.maxHp > 0 ? u.hp / u.maxHp : 1;
    u.maxHp = st.hp; u.hp = clamp(Math.round(st.hp * ratio), 1, st.hp);
    u.atk = st.atk; u.buildingAtk = st.buildingAtk; u.range = st.range; u.minRange = st.minRange;
    u.reload = st.reload; u.armorM = st.armorM; u.armorR = st.armorR;
    u.speed = st.speed; u.vision = st.vision; u.radius = st.radius; u.regen = st.regen;
  }

  refreshBuilding(b) {
    const st = this.buildingStats(b.owner, b.type);
    const ratio = b.maxHp > 0 ? b.hp / b.maxHp : 1;
    b.maxHp = st.hp;
    b.hp = b.done ? clamp(Math.round(st.hp * ratio), 1, st.hp) : clamp(b.hp, 1, st.hp);
    b.atk = st.atk; b.range = st.range; b.reload = st.reload; b.armorM = st.armorM; b.armorR = st.armorR;
  }

  unitCost(pid, type) {
    const base = UNITS[type].cost, b = this.players[pid].bonus, cls = UNITS[type].cls;
    const m = (b.unitCost[cls] ?? 1) * (b.unitCost[type] ?? 1);
    const out = {};
    for (const k of RES_IDS) if (base[k]) out[k] = Math.max(1, Math.round(base[k] * m));
    return out;
  }

  buildingCost(pid, btype) {
    const base = BUILDINGS[btype].cost, b = this.players[pid].bonus;
    const m = (b.buildingCost[btype] ?? 1) * (b.buildingCost.all ?? 1);
    const out = {};
    for (const k of RES_IDS) if (base[k]) out[k] = Math.max(1, Math.round(base[k] * m));
    return out;
  }

  canAfford(pid, cost) {
    const r = this.players[pid].resources;
    for (const k of RES_IDS) if ((cost[k] || 0) > (r[k] || 0)) return false;
    return true;
  }
  pay(pid, cost) {
    const p = this.players[pid], r = p.resources, st = p.stats;
    for (const k of RES_IDS) if (cost[k]) { r[k] -= cost[k]; st.spent[k] += cost[k]; st.spentTotal += cost[k]; }
  }
  refund(pid, cost, ratio = 1) {
    const p = this.players[pid], r = p.resources, st = p.stats;
    for (const k of RES_IDS) if (cost[k]) {
      const amt = Math.round(cost[k] * ratio);
      r[k] += amt;
      st.spent[k] = Math.max(0, st.spent[k] - amt);
      st.spentTotal = Math.max(0, st.spentTotal - amt);
    }
  }
  recordProduction(pid, type) {
    const st = this.players[pid] && this.players[pid].stats;
    if (!st) return;
    st.producedByType[type] = (st.producedByType[type] || 0) + 1;
    if (type === 'villager') st.villagersProduced++;
    else if (isMilitaryUnitType(type)) st.militaryProduced++;
  }
  addResourceTo(pid, res, amount) { const p = this.players[pid]; p.resources[res] += amount; p.stats.gathered[res] += amount; p.stats.gatheredTotal += amount; }

  // ---------------------------------------------------------------- population
  recomputePopCap(pid) {
    const p = this.players[pid];
    let cap = p.bonus.popBonus;
    for (const b of this.buildings) {
      if (b.owner !== pid || !b.done) continue;
      const def = BUILDINGS[b.type];
      if (def.pop) cap += def.pop + (b.type === 'house' ? p.bonus.housePop : 0);
    }
    p.popCap = Math.min(BALANCE.popHardCap, cap);
  }
  recalcPop() {
    for (const p of this.players) { p.popUsed = 0; p.popQueued = 0; }
    for (const u of this.units) this.players[u.owner].popUsed += UNITS[u.type].pop;
    for (const b of this.buildings) {
      if (!b.queue) continue;
      for (const q of b.queue) this.players[b.owner].popQueued += UNITS[q.type].pop;
    }
    for (const p of this.players) this.recomputePopCap(p.id);
  }
  popSpace(pid) {
    const p = this.players[pid];
    return p.popCap - p.popUsed - p.popQueued;
  }

  // ---------------------------------------------------------------- Europe — Nations borders
  // Kingdom index for every land tile (255 = open land with no kingdom), built once from the map polygons.
  _buildNations() {
    this.landCostCache = new Map();
    this.diploStamp = (this.diploStamp || 0) + 1;
    this.nationAt = null;
    if (this.mapType !== 'europe_nations') return;
    const n = this.w * this.h;
    const arr = new Uint8Array(n).fill(255);
    const { lonMin, lonMax, latMin, latMax } = EUROPE_BOUNDS;
    for (let y = 0; y < this.h; y++) {
      const lat = latMax - ((y + 0.5) / this.h) * (latMax - latMin);
      for (let x = 0; x < this.w; x++) {
        const lon = lonMin + ((x + 0.5) / this.w) * (lonMax - lonMin);
        const ci = europeCountryAt(lon, lat);
        if (ci >= 0) arr[y * this.w + x] = ci;
      }
    }
    this.nationAt = arr;
  }
  // Owner player of the kingdom on this tile, or -1 for neutral land and for a fallen or unused kingdom.
  nationOwnerAt(tx, ty) {
    if (!this.nationAt || tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return -1;
    const ci = this.nationAt[ty * this.w + tx];
    if (ci === 255) return -1;
    const p = this.players[ci];
    return p && !p.defeated ? ci : -1;
  }
  // True when this tile belongs to another realm and the unit's owner is not at war with that realm.
  tileClosedTo(owner, tx, ty) {
    if (owner == null || !this.players[owner]) return false; // animals and other neutral actors ignore borders
    const o = this.nationOwnerAt(tx, ty);
    return o >= 0 && o !== owner && this.getRel(owner, o) !== 'war';
  }
  // Land path costs for one player: like costLand, but every other realm at peace is closed (a border wall).
  // Cached per relation change so pathfinding and movement can use it everywhere costLand was used.
  landCostFor(owner) {
    if (!this.nationAt || owner == null || !this.players[owner]) return this.costLand;
    const hit = this.landCostCache.get(owner);
    if (hit && hit.stamp === this.diploStamp && hit.epoch === this.landVersion) return hit.arr;
    const arr = new Float32Array(this.costLand);
    for (let y = 0; y < this.h; y++) {
      const row = y * this.w;
      for (let x = 0; x < this.w; x++) {
        const i = row + x;
        if (arr[i] > 0 && this.tileClosedTo(owner, x, y)) arr[i] = 0;
      }
    }
    this.landCostCache.set(owner, { stamp: this.diploStamp, epoch: this.landVersion, arr });
    return arr;
  }

  // Road-aware path cost grid for one realm and one unit class (cached per pathEpoch).
  // Tile cost = terrain cost * unit-class terrain modifier / road speed on that realm's own roads.
  // Closed foreign realms are already 0 in landCostFor(owner); ships use the water grid without roads.
  pathGrid(owner, cls = 'infantry') {
    cls = cls || 'infantry';
    const ship = cls === 'naval';
    const key = (owner == null ? -1 : owner) + ':' + cls;
    if (!this.pathCostCache) this.pathCostCache = new Map();
    const hit = this.pathCostCache.get(key);
    if (hit && hit.epoch === this.pathEpoch) return hit;
    const n = this.w * this.h;
    const arr = new Float32Array(n);
    const base = ship ? this.costShip : (owner != null && this.players[owner] ? this.landCostFor(owner) : this.costLand);
    const mod = PATH_MODS[cls] || null;
    const modScale = mod && PATH_MOD_SCALE[cls] != null ? PATH_MOD_SCALE[cls] : 1;
    const roadFactor = 1 / (BALANCE.roadSpeed || 1);
    const roads = !ship && owner != null && this.roadAt && this.roadAt.length === n ? this.roadAt : null;
    const own = owner != null ? owner + 1 : 0;
    const terrain = this.terrain;
    let minCost = Infinity;
    for (let i = 0; i < n; i++) {
      let c = base[i];
      if (c <= 0) continue;
      if (mod) c *= 1 + ((mod[terrain[i]] || 1) - 1) * modScale;
      if (roads && roads[i] === own) c *= roadFactor;
      arr[i] = c;
      if (c < minCost) minCost = c;
    }
    if (!isFinite(minCost)) minCost = 1;
    const entry = { epoch: this.pathEpoch, arr, minCost };
    this.pathCostCache.set(key, entry);
    return entry;
  }
  pathCostFor(owner, cls = 'infantry') { return this.pathGrid(owner, cls).arr; }
  pathClassFor(u) {
    if (u.isShip) return 'naval';
    const def = UNITS[u.type];
    return def && def.cls && PATH_MODS[def.cls] ? def.cls : 'infantry';
  }
  pathGridFor(u) { return this.pathGrid(u.owner, this.pathClassFor(u)); }

  // ---------------------------------------------------------------- roads
  // Every completed building links by a dirt road to the nearest other completed building of the same realm.
  // A tile stores owner + 1, so only land units of that realm get the road speed (BALANCE.roadSpeed).
  // Roads are derived from the buildings on demand, so they stay deterministic and need no data in a save.
  refreshRoads() {
    let cnt = 0, sum = 0;
    for (const b of this.buildings) if (!b.dead && b.done && b.owner != null) { cnt++; sum += b.id * 31 + b.owner; }
    const key = cnt + ':' + sum;
    const n = this.w * this.h;
    if (this.roadKey === key && this.roadAt && this.roadAt.length === n) return;
    this.roadKey = key;
    const prev = this.roadAt && this.roadAt.length === n ? this.roadAt.slice() : null;
    if (!this.roadAt || this.roadAt.length !== n) this.roadAt = new Uint8Array(n);
    this.roadAt.fill(0);
    const list = this.buildings.filter(b => !b.dead && b.done && b.owner != null && b.type !== 'dock' && !(BUILDINGS[b.type] && BUILDINGS[b.type].farm));
    const maxD2 = (26 * TS) * (26 * TS);
    for (const b of list) {
      let near = null, nd = maxD2;
      for (const o of list) {
        if (o === b || o.owner !== b.owner) continue;
        const d = dist2(b.x, b.y, o.x, o.y);
        if (d < nd) { nd = d; near = o; }
      }
      if (near) this._markRoad(b, near);
    }
    // Invalidate path costs and mark the changed road tiles so units near the change can replan.
    if (!prev) this.invalidatePaths(true, null);
    else {
      let x0 = this.w, y0 = this.h, x1 = -1, y1 = -1;
      for (let y = 0; y < this.h; y++) {
        const row = y * this.w;
        for (let x = 0; x < this.w; x++) {
          const i = row + x;
          if (prev[i] === this.roadAt[i]) continue;
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
      if (x1 >= 0) this.invalidatePaths(true, { x0, y0, x1, y1 });
      else this.invalidatePaths(false);
    }
  }
  _markRoad(a, b) {
    const w = this.w, h = this.h;
    let x0 = clamp(Math.floor(a.x / TS), 0, w - 1), y0 = clamp(Math.floor(a.y / TS), 0, h - 1);
    const x1 = clamp(Math.floor(b.x / TS), 0, w - 1), y1 = clamp(Math.floor(b.y / TS), 0, h - 1);
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, guard = 0;
    while (guard++ < 400) {
      const i = y0 * w + x0, t = this.terrain[i];
      if (t === T.WATER || t === T.MOUNTAIN) break; // no roads across sea or peaks
      if (this.tileClosedTo(a.owner, x0, y0)) break;  // nor through a realm that is at peace
      this.roadAt[i] = a.owner + 1;                    // value = owner id + 1 (0 = no road)
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  // ---------------------------------------------------------------- diplomacy
  getRel(a, b) { return this.players[a].diplo[b] || 'war'; }
  setRel(a, b, rel) { this.players[a].diplo[b] = rel; this.players[b].diplo[a] = rel; this.diploStamp++; this.invalidatePaths(true, null); }
  isAlly(a, b) { return a === b || this.getRel(a, b) === 'ally'; }
  isEnemy(a, b) { return a !== b && b != null && this.getRel(a, b) === 'war' && !this.players[b].defeated; }
  visionAllies(pid) {
    const out = [pid];
    const p = this.players[pid];
    for (const q of this.players) {
      if (q.id === pid) continue;
      if (this.getRel(pid, q.id) === 'ally' || p.shareVision[q.id]) out.push(q.id);
    }
    return out;
  }

  // ---------------------------------------------------------------- entities
  addResource(rtype, tx, ty, amount, quiet = false, px = null, py = null) {
    const info = RESOURCE_INFO[rtype];
    const i = ty * this.w + tx;
    const e = {
      id: this.nextId++, kind: 'resource', rtype, tx, ty,
      x: px != null ? px : (tx + 0.5) * TS, y: py != null ? py : (ty + 0.5) * TS,
      amount: amount != null ? amount : info.amount, maxAmount: amount != null ? amount : info.amount,
      owner: null, dead: false,
    };
    if (info.blocked) { this.blockLand[i] = 1; this.refreshTile(i); }
    this.resAt[i] = e.id;
    this.resources.push(e); this.byId.set(e.id, e);
    return e;
  }

  removeResource(e) {
    if (e.dead) return;
    e.dead = true;
    const i = e.ty * this.w + e.tx;
    if (this.resAt[i] === e.id) {
      this.resAt[i] = 0;
      if (RESOURCE_INFO[e.rtype].blocked) { this.blockLand[i] = 0; this.refreshTile(i); }
    }
    this._splice(this.resources, e);
    this.byId.delete(e.id);
  }

  addRelic(tx, ty) {
    const e = { id: this.nextId++, kind: 'relic', tx, ty, x: (tx + 0.5) * TS, y: (ty + 0.5) * TS, holder: null, claimPid: null, claimT: 0 };
    this.relics.push(e); this.byId.set(e.id, e);
    return e;
  }

  addAnimal(type, x, y) {
    const def = ANIMALS[type];
    const e = {
      id: this.nextId++, kind: 'animal', atype: type, owner: null, x, y, hp: def.hp, maxHp: def.hp,
      state: 'idle', destX: x, destY: y, timer: this.rng.range(0.5, 3), targetId: null, cd: 0,
      fleeing: false, engagedBy: null, dead: false, radius: def.radius, facing: 0,
    };
    this.animals.push(e); this.byId.set(e.id, e);
    return e;
  }

  addUnit(type, owner, x, y, opts = {}) {
    const def = UNITS[type];
    const st = this.unitStats(owner, type);
    const u = {
      id: this.nextId++, kind: 'unit', type, owner, x, y,
      hp: opts.hp != null ? Math.min(st.hp, opts.hp) : st.hp, maxHp: st.hp,
      atk: st.atk, buildingAtk: st.buildingAtk, range: st.range, minRange: st.minRange, reload: st.reload, cd: 0,
      armorM: st.armorM, armorR: st.armorR, speed: st.speed, vision: st.vision, radius: st.radius, regen: st.regen,
      facing: 0, animT: this.rng.range(0, 6), order: { type: 'idle' }, stance: 'aggressive',
      path: [], pathIdx: 0, dest: null, pathPending: false, pathReqId: 0, stuckT: 0, lastX: x, lastY: y, repathT: 0, noPathT: 0,
      combatTarget: 0, targetId: 0, resType: null, taskPhase: null, gatherT: 0, carry: { type: null, amount: 0 },
      homeX: x, homeY: y, cargo: [], garrison: 0, isShip: SHIP_TYPES.has(type),
      building: false, working: false, huntId: 0, tradeFrom: 0, tradeTo: 0, tradePhase: 'none', tradeCd: 0, moveForm: null,
    };
    this.units.push(u); this.byId.set(u.id, u);
    this.players[owner].popUsed += def.pop;
    this.players[owner].stats.trained++;
    return u;
  }

  addBuilding(pid, btype, bx, by, opts = {}) {
    const def = BUILDINGS[btype];
    const complete = !!opts.complete;
    const st = this.buildingStats(pid, btype);
    const size = def.size;
    const b = {
      id: this.nextId++, kind: 'building', type: btype, owner: pid, bx, by, size,
      x: (bx + size / 2) * TS, y: (by + size / 2) * TS,
      hp: complete ? st.hp : Math.max(1, Math.round(st.hp * 0.1)), maxHp: st.hp,
      armorM: st.armorM, armorR: st.armorR, atk: st.atk, range: st.range, reload: st.reload, cd: 0,
      done: complete, progress: complete ? 1 : 0, buildWork: complete ? def.time : 0,
      queue: [], research: null, advance: null, targetId: 0, food: 0, dead: false, hitT: 0, rally: null,
      cargo: [], age: def.age, capacity: def.farm ? def.farm.food : 0,
    };
    if (def.farm) {
      // farm yield scales with age and farmRate at the moment of construction is applied while gathering
      b.food = Math.round(def.farm.food * (1 + 0.15 * this.players[pid].age));
    }
    this._blockBuilding(b, true);
    this.buildings.push(b); this.byId.set(b.id, b);
    if (complete) {
      this.recomputePopCap(pid);
      if (def.attack) b.cd = 0.5;
    }
    return b;
  }

  _blockBuilding(b, on) {
    if (BUILDINGS[b.type] && BUILDINGS[b.type].gate) { this.landVersion = (this.landVersion || 0) + 1; this._bumpPathEpoch(); }
    for (let dy = 0; dy < b.size; dy++) for (let dx = 0; dx < b.size; dx++) {
      const tx = b.bx + dx, ty = b.by + dy;
      if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) continue;
      const i = ty * this.w + tx;
      const def = BUILDINGS[b.type];
      if (on) {
        this.resAt[i] = b.id; // reserves the tile against any other construction (even walkable farms)
        if (def.gate) { this.gateOwner[i] = b.owner + 1; }
        else if (this.terrain[i] === T.WATER) { this.blockShip[i] = 1; }
        else if (!def.farm) { this.blockLand[i] = 1; } // farm fields stay walkable
      } else {
        this.gateOwner[i] = 0; this.blockLand[i] = 0; this.blockShip[i] = 0; this.resAt[i] = 0;
      }
      this.refreshTile(i);
    }
  }

  removeBuilding(b, razed = false, silent = false) {
    if (b.dead) return;
    b.dead = true;
    const def = BUILDINGS[b.type];
    this._blockBuilding(b, false);
    const p = this.players[b.owner];
    // Villagers sheltering in a Town Center and soldiers garrisoned in a tower or castle die with it.
    if (Array.isArray(b.cargo) && b.cargo.length) {
      for (const cid of b.cargo.slice()) {
        const cu = this.byId.get(cid);
        if (cu && !cu.dead) {
          cu.garrison = 0;
          if (isMilitaryUnitType(cu.type)) { p.stats.militaryLost++; p.stats.militaryLostByType[cu.type] = (p.stats.militaryLostByType[cu.type] || 0) + 1; }
          this.removeUnit(cu, { silent: true });
        }
      }
      b.cargo.length = 0;
    }
    if (b.type === 'town_center' && p.bellOn && !this.buildings.some(o => o.type === 'town_center' && o.owner === b.owner && o.done && !o.dead)) p.bellOn = false;
    if (b.queue) for (const q of b.queue) p.popQueued -= UNITS[q.type].pop;
    this._splice(this.buildings, b);
    this.byId.delete(b.id);
    this.recomputePopCap(b.owner);
    if (!silent) p.stats.buildingsLost++;
    if (b.advance) { p.ageAdvancingTo = null; }
    if (!silent) {
      this.spawnEffect('explode', b.x, b.y, { r: b.size * 22 });
      this.msg(b.owner, t('{name} destroyed!', { name: def.name }), 'bad', b.x, b.y);
    }
    for (const u of this.units) if (u.combatTarget === b.id) u.combatTarget = 0;
    for (const o of this.buildings) if (o.targetId === b.id) o.targetId = 0;
    // builders heading to this site go idle
    for (const u of this.units) if (u.targetId === b.id && u.order && (u.order.type === 'build' || u.order.type === 'repair' || u.order.type === 'gather')) { u.order = { type: 'idle' }; u.targetId = 0; u.path = []; }
  }

  removeUnit(u, opts = {}) {
    if (!u || u.dead) return;
    u.dead = true;
    const def = UNITS[u.type];
    this._splice(this.units, u);
    this.byId.delete(u.id);
    const p = this.players[u.owner];
    p.popUsed -= def.pop;
    if (!opts.silent) {
      p.stats.lost++;
      if (isMilitaryUnitType(u.type)) {
        p.stats.militaryLost++;
        p.stats.militaryLostByType[u.type] = (p.stats.militaryLostByType[u.type] || 0) + 1;
      }
      this.spawnEffect('death', u.x, u.y, { color: p.color.main });
    }
    if (u.cargo && u.cargo.length) {
      for (const cid of u.cargo.slice()) {
        const cu = this.byId.get(cid);
        if (cu) {
          cu.garrison = 0;
          if (isMilitaryUnitType(cu.type)) {
            p.stats.militaryLost++;
            p.stats.militaryLostByType[cu.type] = (p.stats.militaryLostByType[cu.type] || 0) + 1;
          }
          this.removeUnit(cu, { silent: true });
        }
      }
      u.cargo.length = 0;
    }
    // A removed unit must never stay in a building or transport cargo list.
    u.garrison = 0;
    for (const b of this.buildings) {
      if (!Array.isArray(b.cargo)) continue;
      const i = b.cargo.indexOf(u.id); if (i >= 0) b.cargo.splice(i, 1);
    }
    for (const o of this.units) {
      if (!Array.isArray(o.cargo)) continue;
      const i = o.cargo.indexOf(u.id); if (i >= 0) o.cargo.splice(i, 1);
    }
    if (!opts.silent) { this.byId.delete(u.id); }
  }

  _splice(arr, e) { const i = arr.indexOf(e); if (i >= 0) arr.splice(i, 1); }

  // ---------------------------------------------------------------- placement
  canPlace(pid, btype, bx, by) {
    const def = BUILDINGS[btype];
    if (this.players[pid].age < def.age) return false;
    const size = def.size;
    if (bx < 0 || by < 0 || bx + size > this.w || by + size > this.h) return false;
    const isDock = btype === 'dock';
    if (isDock) {
      let shore = false;
      for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
        const i = (by + dy) * this.w + bx + dx;
        if (this.terrain[i] !== T.WATER) return false;
        if (this.blockShip[i] || this.resAt[i]) return false;
      }
      for (let dy = -1; dy <= size; dy++) for (let dx = -1; dx <= size; dx++) {
        const x = bx + dx, y = by + dy;
        if (x < 0 || y < 0 || x >= this.w || y >= this.h) continue;
        const i = y * this.w + x;
        if (this.terrain[i] !== T.WATER && this.terrain[i] !== T.MOUNTAIN) shore = true;
      }
      return shore;
    }
    for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
      const x = bx + dx, y = by + dy;
      const i = y * this.w + x;
      const info = TERRAIN[this.terrain[i]];
      if (!info.build) return false;
      if (this.blockLand[i] || this.gateOwner[i] || this.resAt[i]) return false;
    }
    if (btype === 'farm') {
      const cx = bx + size / 2, cy = by + size / 2;
      let ok = false;
      for (const b of this.buildings) {
        if (b.owner !== pid || !b.done) continue;
        if (b.type !== 'mill' && b.type !== 'town_center') continue;
        if (Math.hypot(b.x / TS - cx, b.y / TS - cy) <= 10) { ok = true; break; }
      }
      return ok;
    }
    return true;
  }

  findBuildSpot(pid, btype, cx, cy, radius = 10) {
    const size = BUILDINGS[btype].size;
    for (let r = 0; r <= radius; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const bx = cx + dx, by = cy + dy;
        if (this.canPlace(pid, btype, bx, by)) return { bx, by };
      }
    }
    return null;
  }

  placeBuilding(pid, btype, bx, by, opts = {}) {
    const p = this.players[pid];
    const def = BUILDINGS[btype];
    if (!opts.free) {
      if (!this.canPlace(pid, btype, bx, by)) return null;
      const cost = this.buildingCost(pid, btype);
      if (!this.canAfford(pid, cost)) return null;
      this.pay(pid, cost);
    }
    const b = this.addBuilding(pid, btype, bx, by, { complete: !!opts.complete });
    if (!opts.complete) {
      // clear units standing inside the footprint
      for (const u of this.units) {
        if (u.owner !== pid || u.garrison) continue;
        const tx = Math.floor(u.x / TS), ty = Math.floor(u.y / TS);
        if (tx >= bx && tx < bx + def.size && ty >= by && ty < by + def.size) {
          const pos = this.findFreeSpotNear(b.x + (u.x >= b.x ? 1 : -1) * (def.size * TS / 2 + 18), b.y, u.isShip, 12, pid);
          u.x = pos.x; u.y = pos.y;
        }
      }
    } else {
      p.stats.built++;
    }
    return b;
  }

  findFreeSpotNear(x, y, ship = false, rMax = 12, owner = null) {
    const w = this.w, h = this.h;
    x = clamp(x, TS, (w - 1) * TS); y = clamp(y, TS, (h - 1) * TS);
    const cost = ship ? this.costShip : this.costLand;
    const tx0 = Math.floor(x / TS), ty0 = Math.floor(y / TS);
    const realm = owner != null && this.nationAt;
    for (let r = 0; r <= rMax; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const tx = tx0 + dx, ty = ty0 + dy;
        if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
        if (cost[ty * w + tx] > 0 && (!realm || !this.tileClosedTo(owner, tx, ty))) return { x: (tx + 0.5) * TS, y: (ty + 0.5) * TS };
      }
    }
    return { x, y };
  }

  nearestDropoff(pid, x, y, res) {
    let best = null, bd = 1e12;
    for (const b of this.buildings) {
      if (b.owner !== pid || !b.done) continue;
      const def = BUILDINGS[b.type];
      if (!def.dropoff || !def.dropoff.includes(res)) continue;
      const d = dist2(x, y, b.x, b.y);
      if (d < bd) { bd = d; best = b; }
    }
    // allied markets/town centers are not used automatically; only own buildings
    return best;
  }

  // ---------------------------------------------------------------- production / research / age
  trainableUnits(pid, btype) {
    const p = this.players[pid];
    const def = BUILDINGS[btype];
    const arr = [];
    for (const t of (def.trains || [])) {
      if (t === '__unique__') continue;
      if (UNITS[t].age <= 99) arr.push(t);
    }
    const uq = CIV_BY_ID[p.civ].uniqueUnit;
    if (UNITS[uq].from.includes(btype) && !arr.includes(uq)) arr.push(uq);
    return arr.filter(t => p.age >= UNITS[t].age && (!UNITS[t].civ || UNITS[t].civ === p.civ));
  }

  isRallyBuilding(btype) { return RALLY_BUILDINGS.has(btype); }
  // A building can rally combat orders if it trains a fighting unit (not a villager, worker or trader).
  canRallyCombat(btype) {
    if (!RALLY_BUILDINGS.has(btype)) return false;
    const def = BUILDINGS[btype]; if (!def) return false;
    const list = (def.trains || []).concat(Object.keys(UNITS).filter(k => !UNITS[k].civ && (UNITS[k].from || []).includes(btype)));
    return list.some(k => UNITS[k] && UNITS[k].cls !== 'villager' && !UNITS[k].worker && !UNITS[k].trader && UNITS[k].atk > 0);
  }
  canRallyGather(btype) { return btype === 'town_center' || btype === 'dock'; }
  armyById(id) { return (this.armies || []).find(a => a.id === id) || null; }

  techAvailable(pid, tid) {
    const p = this.players[pid], t = TECH_BY_ID[tid];
    if (!t || p.researched.includes(tid)) return false;
    if (p.age < t.age) return false;
    if (t.civ && t.civ !== p.civ) return false;
    for (const r of t.req) if (!p.researched.includes(r)) return false;
    return true;
  }

  techsAt(pid, btype) {
    return TECHS.filter(t => t.at === btype && this.techAvailable(pid, t.id)).map(t => t.id);
  }

  ageCost(pid) {
    const p = this.players[pid];
    return p.age < 3 ? AGE_COST[p.age + 1] : null;
  }

  // ---------------------------------------------------------------- market & trade
  marketPrice(pid, res) {
    const pr = this.players[pid].market.pressure;
    return clamp(1 + (pr[res] || 0), BALANCE.marketMin, BALANCE.marketMax);
  }

  // ---------------------------------------------------------------- effects & projectiles (pooled)
  spawnEffect(kind, x, y, opts = {}) {
    if (this.effects.length > 350) return;
    const e = this.effectPool.pop() || {};
    e.kind = kind; e.x = x; e.y = y; e.t = 0; e.dur = opts.dur || 0.45;
    e.r = opts.r || 10; e.color = opts.color || '#fff'; e.text = opts.text || '';
    e.vx = opts.vx || 0; e.vy = opts.vy || 0; e.dead = false;
    this.effects.push(e);
  }

  // ---------------------------------------------------------------- orders
  requestPath(u, gx, gy, finalPx = true) {
    const w = this.w, h = this.h;
    const ship = u.isShip;
    const cost = ship ? this.costShip : this.landCostFor(u.owner);
    const tx = clamp(Math.floor(gx / TS), 0, w - 1), ty = clamp(Math.floor(gy / TS), 0, h - 1);
    const stx = clamp(Math.floor(u.x / TS), 0, w - 1), sty = clamp(Math.floor(u.y / TS), 0, h - 1);
    const gates = this.gateOwner;
    const goal = this.paths.nearestPassable(cost, gates, u.owner, tx, ty, ship ? 6 : 5);
    if (!goal) { u.path = []; u.pathPending = false; u.noPathT = 1.2; return; }
    const start = this.paths.nearestPassable(cost, gates, u.owner, stx, sty, 3);
    if (!start) {
      // stuck inside blocked terrain: relocate to nearest passable
      const free = this.findFreeSpotNear(u.x, u.y, ship, 10, u.owner);
      u.x = free.x; u.y = free.y;
    }
    u.pathGoalX = gx; u.pathGoalY = gy;
    const reqId = ++this.pathReqSeq;
    u.pathReqId = reqId; u.pathPending = true;
    if (this.pathQueue.length >= 400) {
      // drop the oldest requests and release their units so they never hang in a pending state
      const drop = this.pathQueue.splice(0, this.pathQueue.length - 399);
      for (const d of drop) {
        if (d.u && d.u.pathReqId === d.reqId && d.u.pathPending) { d.u.pathPending = false; d.u.noPathT = 0.2; }
      }
    }
    this.pathQueue.push({ u, reqId, sx: start ? start.x : stx, sy: start ? start.y : sty, gx: goal.x, gy: goal.y, ship, owner: u.owner, cls: this.pathClassFor(u), finalX: gx, finalY: gy });
  }

  // ---------------------------------------------------------------- Town Center shelter (Town Bell, garrison orders)
  shelterReach(u, b) { return dist(u.x, u.y, b.x, b.y) <= (b.size * TS / 2) + 26; }
  canShelter(b, u) {
    return !!(b && !b.dead && b.kind === 'building' && b.done && b.type === 'town_center' && u && u.kind === 'unit'
      && u.type === 'villager' && !u.isShip && u.owner === b.owner && !u.garrison
      && (Array.isArray(b.cargo) ? b.cargo.length : 0) < BALANCE.tcShelter);
  }
  // ---------------------------------------------------------------- Tower and castle garrisons
  garrisonCapacity(btype) { return TOWER_GARRISON_TYPES.has(btype) ? (BALANCE.towerGarrison[btype] || 0) : 0; }
  garrisonReach(u, b) { return dist(u.x, u.y, b.x, b.y) <= (b.size * TS / 2) + 26; }
  canGarrison(b, u) { return canGarrisonUnit(b, u); }
  // Each garrisoned soldier adds a share (half) of its current attack to the building's defensive shot.
  garrisonAttackBonus(b) {
    if (!b || !TOWER_GARRISON_TYPES.has(b.type) || !Array.isArray(b.cargo) || !b.cargo.length) return 0;
    let sum = 0;
    for (const cid of b.cargo) {
      const u = this.byId.get(cid);
      if (u && !u.dead && u.owner === b.owner && !u.isShip && isGarrisonUnitType(u.type)) sum += u.atk || 0;
    }
    return Math.round(sum * BALANCE.towerGarrisonShare);
  }
  detachFromArmy(u) {
    if (!this.armies || !this.armies.length) return;
    for (const a of this.armies) if (a.units.includes(u.id)) a.units = a.units.filter(id => id !== u.id);
    this.armies = this.armies.filter(a => a.units.length > 0);
  }
  enterGarrison(u, b) {
    if (!this.canGarrison(b, u)) return false;
    if (!Array.isArray(b.cargo)) b.cargo = [];
    u.garrison = b.id; u.path = []; u.pathIdx = 0; u.pathPending = false; u.pathReqId = 0;
    u.order = { type: 'idle' }; u.combatTarget = 0; u.targetId = 0; u.taskPhase = null; u.working = false; u.huntId = 0; u.fleeT = 0; u.resType = null;
    u.repathT = 0; u.noPathT = 0; u.stuckT = 0; u.lastX = u.x; u.lastY = u.y;
    this.detachFromArmy(u);
    b.cargo.push(u.id);
    return true;
  }
  enterShelter(u, b) {
    if (!this.canShelter(b, u)) return false;
    if (!Array.isArray(b.cargo)) b.cargo = [];
    u.garrison = b.id; u.path = []; u.pathIdx = 0; u.pathPending = false; u.pathReqId = 0;
    u.order = { type: 'idle' }; u.combatTarget = 0; u.targetId = 0; u.taskPhase = null; u.working = false; u.huntId = 0; u.fleeT = 0; u.resType = null;
    b.cargo.push(u.id);
    return true;
  }
  _ejectUnitFromBuilding(b, u, idx = 0) {
    if (!Array.isArray(b.cargo)) b.cargo = [];
    const i = b.cargo.indexOf(u.id); if (i >= 0) b.cargo.splice(i, 1);
    const ang = (idx * 2.39996) + 0.7;
    const px = b.x + Math.cos(ang) * (b.size * TS / 2 + 26), py = b.y + Math.sin(ang) * (b.size * TS / 2 + 26);
    const pos = this.findFreeSpotNear(px, py, false, 12, u.owner);
    u.x = pos.x; u.y = pos.y; u.homeX = pos.x; u.homeY = pos.y; u.garrison = 0;
    u.path = []; u.pathIdx = 0; u.pathPending = false; u.pathReqId = 0; u.combatTarget = 0;
    u.repathT = 0; u.noPathT = 0; u.stuckT = 0; u.lastX = u.x; u.lastY = u.y;
  }
  // Send a villager back to the work it had before the Town Bell rang (or make it idle).
  restoreBellOrder(u) {
    const bp = u.bellPrev; u.bellPrev = null;
    u.path = []; u.pathIdx = 0; u.pathPending = false; u.pathReqId = 0; u.combatTarget = 0; u.targetId = 0;
    u.taskPhase = null; u.working = false; u.huntId = 0; u.repathT = 0; u.noPathT = 0; u.fleeT = 0;
    if (bp && bp.order) {
      u.order = { ...bp.order };
      u.resType = bp.resType != null ? bp.resType : null;
      u.taskPhase = bp.taskPhase != null ? bp.taskPhase : null;
      u.targetId = bp.targetId || 0;
      u.huntId = bp.huntId || 0;
      if (bp.carry) u.carry = { ...bp.carry };
      if (u.order.type === 'gather' && u.order.targetId) { u.taskPhase = u.taskPhase || 'toRes'; }
    } else u.order = { type: 'idle' };
  }
  ungarrisonBuilding(b) {
    if (!b || b.dead || !Array.isArray(b.cargo) || !b.cargo.length) return 0;
    let n = 0;
    for (const cid of b.cargo.slice()) {
      const u = this.byId.get(cid);
      if (!u || u.dead) { b.cargo = b.cargo.filter(x => x !== cid); continue; }
      this._ejectUnitFromBuilding(b, u, n);
      u.order = { type: 'idle' };
      n++;
    }
    return n;
  }
  // Ring the Town Bell: every villager takes shelter in the nearest completed Town Center; ringing it again sends them back to work.
  townBell(pid) {
    const p = this.players[pid]; if (!p) return false;
    const tcs = this.buildings.filter(b => b.owner === pid && b.type === 'town_center' && b.done && !b.dead);
    if (!tcs.length) { this.msg(pid, t('You need a completed Town Center to ring the Town Bell.'), 'warn'); return false; }
    if (!p.bellOn) {
      p.bellOn = true;
      let n = 0;
      for (const u of this.units.slice()) {
        if (u.owner !== pid || u.type !== 'villager' || u.garrison || u.dead) continue;
        let best = null, bd = Infinity;
        for (const tc of tcs) { const d = dist2(u.x, u.y, tc.x, tc.y); if (d < bd) { bd = d; best = tc; } }
        if (!best) continue;
        if (!u.bellPrev) u.bellPrev = { order: { ...u.order }, resType: u.resType, taskPhase: u.taskPhase, targetId: u.targetId, huntId: u.huntId, carry: { ...u.carry } };
        if (this.shelterReach(u, best)) { if (this.enterShelter(u, best)) n++; continue; }
        u.order = { type: 'enter', targetId: best.id };
        u.combatTarget = 0; u.taskPhase = null; u.working = false; u.path = []; u.pathIdx = 0; u.pathPending = false; u.pathReqId = 0; u.repathT = 0; u.noPathT = 0; u.fleeT = 0;
        this.requestPath(u, best.x, best.y);
        n++;
      }
      this.msg(pid, t('The Town Bell rings — villagers take shelter.'), 'info');
      return true;
    }
    p.bellOn = false;
    let n = 0;
    for (const tc of tcs) {
      for (const cid of (tc.cargo || []).slice()) {
        const u = this.byId.get(cid);
        if (!u || u.dead) continue;
        this._ejectUnitFromBuilding(tc, u, n);
        this.restoreBellOrder(u);
        n++;
      }
    }
    for (const u of this.units.slice()) {
      if (u.owner !== pid || u.dead || u.type !== 'villager' || u.garrison || !u.bellPrev) continue;
      this.restoreBellOrder(u);
      n++;
    }
    this.msg(pid, t('The Town Bell rings — villagers return to work.'), 'info');
    return true;
  }

  applyOrder(pid, ids, order, silent = false) {
    const type = order && order.type;
    if (type === 'ungarrison') {
      const b = this.byId.get(order.targetId);
      if (!b || b.dead || b.kind !== 'building' || b.owner !== pid) return false;
      const n = this.ungarrisonBuilding(b);
      if (n && !silent) this.msg(pid, b.type === 'town_center' ? t('{n} villagers left the Town Center.', { n }) : t('{n} soldiers left the {name}.', { n, name: BUILDINGS[b.type].name }), 'info');
      return n > 0;
    }
    const units = [];
    for (const id of ids) {
      const u = this.byId.get(id);
      if (u && u.kind === 'unit' && u.owner === pid && !u.garrison) units.push(u);
    }
    if (!units.length) return false;
    if (type === 'garrison') {
      const b = this.byId.get(order.targetId != null ? order.targetId : order.target);
      if (!b || b.dead || b.kind !== 'building' || b.owner !== pid || !b.done) return false;
      const tower = TOWER_GARRISON_TYPES.has(b.type);
      if (b.type !== 'town_center' && !tower) return false;
      if (!Array.isArray(b.cargo)) b.cargo = [];
      let ok = false;
      for (const u of units) {
        if (tower) {
          if (!isGarrisonUnitType(u.type) || u.garrison) continue;
          if (b.cargo.length >= this.garrisonCapacity(b.type)) break;
          if (this.garrisonReach(u, b)) { ok = this.enterGarrison(u, b) || ok; continue; }
          u.order = { type: 'enter', targetId: b.id };
          u.resType = null; u.taskPhase = null; u.targetId = 0; u.combatTarget = 0; u.working = false; u.huntId = 0; u.fleeT = 0;
          u.path = []; u.pathIdx = 0; u.pathPending = false; u.pathReqId = 0; u.repathT = 0; u.noPathT = 0;
          this.requestPath(u, b.x, b.y);
          ok = true;
          continue;
        }
        if (u.type !== 'villager' || u.isShip || u.garrison) continue;
        if (b.cargo.length >= BALANCE.tcShelter) break;
        if (this.shelterReach(u, b)) { ok = this.enterShelter(u, b) || ok; continue; }
        u.order = { type: 'enter', targetId: b.id };
        u.resType = null; u.taskPhase = null; u.targetId = 0; u.combatTarget = 0; u.working = false; u.huntId = 0;
        u.path = []; u.pathIdx = 0; u.pathPending = false; u.pathReqId = 0; u.repathT = 0; u.noPathT = 0;
        this.requestPath(u, b.x, b.y);
        ok = true;
      }
      return ok;
    }
    if (type === 'move' || type === 'attackMove') {
      const dx = clamp(order.x, TS * 0.5, (this.w - 0.5) * TS), dy = clamp(order.y, TS * 0.5, (this.h - 0.5) * TS);
      let cx = 0, cy = 0;
      for (const u of units) { cx += u.x; cy += u.y; }
      cx /= units.length; cy /= units.length;
      const ang = Math.atan2(dy - cy, dx - cx) || 0;
      const fx = Math.cos(ang), fy = Math.sin(ang), rx = -fy, ry = fx;
      const anyShip = units.some(u => u.isShip), anyLand = units.some(u => !u.isShip);
      // Europe — Nations: an army may not march into a realm its owner is at peace with.
      if (!anyShip) {
        const dtx = clamp(Math.floor(dx / TS), 0, this.w - 1), dty = clamp(Math.floor(dy / TS), 0, this.h - 1);
        for (const u of units) {
          if (u.isShip) continue;
          if (this.tileClosedTo(u.owner, dtx, dty)) {
            const o = this.nationOwnerAt(dtx, dty);
            this.msg(pid, t('You are at peace with {name}. Declare war to enter their land.', { name: this.players[o].name }), 'warn');
            return false;
          }
        }
      }
      const spacing = anyShip ? 38 : 23;
      const form = units.length > 1 ? (order.form || 'box') : 'single';
      const slots = formationSlots(units.length, form, spacing);
      // A ship click can land far inland: resolve the closest water tile to the click once for the whole group.
      let shipFallback = null, shipFallbackDone = false;
      // assign slots by proximity for tighter groups
      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        let sx = dx + slots[i].r * rx + slots[i].f * fx;
        let sy = dy + slots[i].r * ry + slots[i].f * fy;
        sx = clamp(sx, TS * 0.5, (this.w - 0.5) * TS); sy = clamp(sy, TS * 0.5, (this.h - 0.5) * TS);
        // keep the formation slot on passable terrain; if the slot is in water or a wall, fall back to the centre
        const cg = u.isShip ? this.costShip : this.landCostFor(u.owner);
        const stx = clamp(Math.floor(sx / TS), 0, this.w - 1), sty = clamp(Math.floor(sy / TS), 0, this.h - 1);
        if (!this.paths.passable(cg, this.gateOwner, u.owner, sty * this.w + stx)) {
          let np = this.paths.nearestPassable(cg, this.gateOwner, u.owner, stx, sty, u.isShip ? 4 : 2);
          if (!np && u.isShip) {
            if (!shipFallbackDone) {
              const dtx = clamp(Math.floor(dx / TS), 0, this.w - 1), dty = clamp(Math.floor(dy / TS), 0, this.h - 1);
              shipFallback = this.paths.nearestPassable(this.costShip, this.gateOwner, u.owner, dtx, dty, Math.max(this.w, this.h));
              shipFallbackDone = true;
            }
            np = shipFallback;
          }
          if (np) { sx = (np.x + 0.5) * TS; sy = (np.y + 0.5) * TS; } else { sx = dx; sy = dy; }
        }
        // Ships keep their resolved water slot as the fallback centre; a land group retries at the click centre.
        u.order = { type, x: sx, y: sy, form, cx: u.isShip ? sx : dx, cy: u.isShip ? sy : dy };
        u.dest = { x: sx, y: sy };
        u.combatTarget = 0; u.targetId = 0; u.taskPhase = null; u.working = false; u.huntId = 0;
        u.path = []; u.pathIdx = 0; u.stuckT = 0; u.pathPending = false;
        this.requestPath(u, sx, sy);
      }
      void anyLand;
      return true;
    }
    if (type === 'attack') {
      const t = this.byId.get(order.targetId);
      if (!t) return false;
      if (t.kind === 'unit' || t.kind === 'building') {
        if (!this.isEnemy(pid, t.owner)) return false;
      } else if (t.kind !== 'animal' && t.kind !== 'relic') return false;
      for (const u of units) {
        if (u.isShip && t.kind === 'animal') continue;
        u.order = { type: 'attack', targetId: t.id };
        u.combatTarget = t.id; u.targetId = 0; u.taskPhase = null; u.working = false;
        u.path = []; u.pathIdx = 0; u.pathPending = false;
        this.requestPath(u, t.x, t.y);
      }
      return true;
    }
    if (type === 'stop') {
      for (const u of units) { u.order = { type: 'idle' }; u.path = []; u.combatTarget = 0; u.targetId = 0; u.taskPhase = null; u.dest = null; u.working = false; u.pathPending = false; u.huntId = 0; u.tradePhase = 'none'; u.tradeFrom = 0; u.tradeTo = 0; }
      return true;
    }
    if (type === 'hold') {
      for (const u of units) { u.stance = 'hold'; u.order = { type: 'idle' }; u.path = []; u.combatTarget = 0; u.working = false; u.homeX = u.x; u.homeY = u.y; }
      return true;
    }
    if (type === 'guard') {
      for (const u of units) { u.stance = 'guard'; u.order = { type: 'idle' }; u.path = []; u.homeX = u.x; u.homeY = u.y; u.combatTarget = 0; }
      return true;
    }
    if (type === 'patrol') {
      const tx = clamp(order.x, TS * 0.5, (this.w - 0.5) * TS), ty = clamp(order.y, TS * 0.5, (this.h - 0.5) * TS);
      for (const u of units) {
        u.order = { type: 'patrol', ax: u.x, ay: u.y, bx: tx, by: ty, going: true };
        u.path = []; u.pathIdx = 0; u.combatTarget = 0; u.pathPending = false;
        this.requestPath(u, tx, ty);
      }
      return true;
    }
    if (type === 'gather') {
      const t = this.byId.get(order.targetId);
      if (!t) return false;
      let ok = false;
      for (const u of units) {
        if (u.type === 'villager') {
          if (t.kind === 'resource') {
            if (t.rtype === 'fish') { /* shore fishing handled in sim */ }
            u.order = { type: 'gather', targetId: t.id };
            u.resType = RESOURCE_INFO[t.rtype].res; u.taskPhase = 'toRes'; u.targetId = t.id;
            u.combatTarget = 0; u.working = false; u.path = []; u.pathPending = false; u.huntId = 0;
            this.requestPath(u, t.x, t.y);
            ok = true;
          } else if (t.kind === 'building' && t.owner === pid && t.done && BUILDINGS[t.type].farm) {
            u.order = { type: 'gather', targetId: t.id };
            u.resType = 'food'; u.taskPhase = 'toRes'; u.targetId = t.id;
            u.combatTarget = 0; u.working = false; u.path = []; u.pathPending = false; u.huntId = 0;
            this.requestPath(u, t.x, t.y);
            ok = true;
          } else if (t.kind === 'animal') {
            u.order = { type: 'gather', targetId: t.id, hunt: true };
            u.resType = 'food'; u.taskPhase = 'toRes'; u.targetId = t.id; u.huntId = t.id;
            u.combatTarget = 0; u.working = false; u.path = []; u.pathPending = false;
            this.requestPath(u, t.x, t.y);
            ok = true;
          }
        } else if (u.type === 'fishing_boat' && t.kind === 'resource' && t.rtype === 'fish') {
          u.order = { type: 'gather', targetId: t.id };
          u.resType = 'food'; u.taskPhase = 'toRes'; u.targetId = t.id; u.combatTarget = 0; u.working = false;
          u.path = []; u.pathPending = false;
          this.requestPath(u, t.x, t.y);
          ok = true;
        }
      }
      return ok;
    }
    if (type === 'build' || type === 'repair') {
      const t = this.byId.get(order.targetId);
      if (!t || t.kind !== 'building' || t.owner !== pid) return false;
      if (type === 'build' && t.done) return false;
      if (type === 'repair' && (!t.done || t.hp >= t.maxHp)) return false;
      let ok = false;
      for (const u of units) {
        if (u.type !== 'villager') continue;
        u.order = { type, targetId: t.id };
        u.targetId = t.id; u.combatTarget = 0; u.taskPhase = null; u.working = false; u.path = []; u.pathPending = false; u.huntId = 0;
        this.requestPath(u, t.x, t.y);
        ok = true;
      }
      return ok;
    }
    if (type === 'load') {
      const sh = this.byId.get(order.targetId);
      if (!sh || sh.kind !== 'unit' || sh.owner !== pid || !UNITS[sh.type].capacity) return false;
      let ok = false;
      for (const u of units) {
        if (u.isShip || u.id === sh.id || isHeroUnitType(u.type)) continue;
        u.order = { type: 'load', targetId: sh.id }; u.combatTarget = 0; u.targetId = 0; u.path = []; u.pathPending = false; u.taskPhase = null;
        this.requestPath(u, sh.x, sh.y); ok = true;
      }
      return ok;
    }
    if (type === 'unload') {
      // ax / ay (optional) name the beachhead: unloaded troops then go ashore only on that land mass.
      for (const u of units) if (UNITS[u.type].capacity) { u.order = { type: 'unload', ax: order.ax, ay: order.ay }; u.path = []; }
      return true;
    }
    if (type === 'stance') {
      for (const u of units) u.stance = order.stance || 'aggressive';
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- rally points & armies
  setRally(pid, action) {
    const b = this.byId.get(action.building);
    if (!b || b.kind !== 'building' || b.owner !== pid || !b.done) return false;
    if (!this.isRallyBuilding(b.type)) return false;
    const r = action.rally;
    if (r == null) { b.rally = null; return true; }
    if (typeof r !== 'object') return false;
    const type = r.type;
    if (type === 'move' || type === 'defend') {
      const x = Number(r.x), y = Number(r.y);
      if (!isFinite(x) || !isFinite(y)) return false;
      if (type === 'defend' && !this.canRallyCombat(b.type)) return false;
      b.rally = { type, x: clamp(x, TS * 0.5, (this.w - 0.5) * TS), y: clamp(y, TS * 0.5, (this.h - 0.5) * TS) };
      return true;
    }
    if (type === 'gather') {
      if (!this.canRallyGather(b.type)) return false;
      const t = this.byId.get(r.targetId);
      if (!t || t.dead) return false;
      let resType = null;
      if (t.kind === 'resource' && t.amount > 0) {
        const info = RESOURCE_INFO[t.rtype]; if (!info) return false;
        if (b.type === 'dock' && t.rtype !== 'fish') return false;
        resType = info.res;
      } else if (t.kind === 'animal' && t.hp > 0) {
        if (b.type === 'dock') return false;
        resType = 'food';
      } else if (t.kind === 'building' && t.owner === pid && t.done && BUILDINGS[t.type].farm && t.food > 0) {
        if (b.type === 'dock') return false;
        resType = 'food';
      } else return false;
      b.rally = { type: 'gather', targetId: t.id, resType, x: t.x, y: t.y };
      return true;
    }
    if (type === 'guard') {
      if (!this.canRallyCombat(b.type)) return false;
      const tb = this.byId.get(r.targetId);
      if (!tb || tb.dead || tb.kind !== 'building' || tb.owner !== pid) return false;
      b.rally = { type: 'guard', targetId: tb.id, x: tb.x, y: tb.y };
      return true;
    }
    if (type === 'army') {
      if (!this.canRallyCombat(b.type)) return false;
      const a = this.armyById(r.armyId);
      if (!a || a.owner !== pid) return false;
      b.rally = { type: 'army', armyId: a.id, x: a.x, y: a.y };
      return true;
    }
    return false;
  }

  armyCreate(pid, unitIds) {
    const ids = [];
    for (const id of (unitIds || [])) {
      const u = this.byId.get(id);
      if (!u || u.kind !== 'unit' || u.owner !== pid || u.garrison) continue;
      const def = UNITS[u.type];
      if (!def || def.cls === 'villager' || def.cls === 'hero' || def.worker || def.trader || !(def.atk > 0)) continue;
      if (!ids.includes(id)) ids.push(id);
    }
    if (!ids.length) return false;
    for (const a of this.armies) if (a.owner === pid) a.units = a.units.filter(id => !ids.includes(id));
    this.armies = this.armies.filter(a => a.units.length > 0);
    let num = 0;
    for (const a of this.armies) if (a.owner === pid && a.num > num) num = a.num;
    let sx = 0, sy = 0, n = 0;
    for (const id of ids) { const u = this.byId.get(id); sx += u.x; sy += u.y; n++; }
    const army = { id: this.nextId++, kind: 'army', owner: pid, num: num + 1, units: ids, x: sx / n, y: sy / n };
    this.armies.push(army);
    return army.id;
  }

  // ---------------------------------------------------------------- unified action dispatch (single player + network)
  act(pid, action) {
    if (!action || pid == null || !this.players[pid] || this.players[pid].defeated) return false;
    const p = this.players[pid];
    switch (action.type) {
      case 'order': return this.applyOrder(pid, action.units || [], action.order || {}, !!action.silent);
      case 'train': {
        const b = this.byId.get(action.building);
        if (!b || b.kind !== 'building' || b.owner !== pid || !b.done) return false;
        const def = BUILDINGS[b.type];
        if (b.queue.length >= 5) { if (!action.silent) this.msg(pid, t('Production queue is full.'), 'warn'); return false; }
        const utype = action.unit;
        if (!this.trainableUnits(pid, b.type).includes(utype)) return false;
        if (!UNITS[utype] || !def.trains && !UNITS[utype].from.includes(b.type)) {
          if (!UNITS[utype] || !UNITS[utype].from.includes(b.type)) return false;
        }
        if (p.age < UNITS[utype].age) { if (!action.silent) this.msg(pid, t('Requires a later age.'), 'warn'); return false; }
        if (this.popSpace(pid) < UNITS[utype].pop) { if (!action.silent) this.msg(pid, t('Population limit reached. Build more houses.'), 'warn'); return false; }
        const cost = this.unitCost(pid, utype);
        if (!this.canAfford(pid, cost)) { if (!action.silent) this.msg(pid, t('Not enough resources.'), 'warn'); return false; }
        this.pay(pid, cost);
        b.queue.push({ type: utype, progress: 0, baseTime: UNITS[utype].time });
        p.popQueued += UNITS[utype].pop;
        return true;
      }
      case 'cancelTrain': {
        const b = this.byId.get(action.building);
        if (!b || b.kind !== 'building' || b.owner !== pid || !b.done) return false;
        const idx = action.index != null ? action.index : b.queue.length - 1;
        if (!Number.isInteger(idx) || idx < 0 || idx >= b.queue.length) return false;
        const q = b.queue[idx];
        p.popQueued -= UNITS[q.type].pop;
        this.refund(pid, this.unitCost(pid, q.type), 1);
        b.queue.splice(idx, 1);
        return true;
      }
      case 'research': {
        const b = this.byId.get(action.building);
        const t = TECH_BY_ID[action.tech];
        if (!b || b.kind !== 'building' || b.owner !== pid || !b.done || !t) return false;
        if (t.at !== b.type) return false;
        if (!this.techAvailable(pid, t.id)) { if (!action.silent) this.msg(pid, tr('Prerequisites not met.'), 'warn'); return false; }
        if (b.research || b.advance) { if (!action.silent) this.msg(pid, tr('Building is busy.'), 'warn'); return false; }
        const cost = t.cost;
        if (!this.canAfford(pid, cost)) { if (!action.silent) this.msg(pid, tr('Not enough resources.'), 'warn'); return false; }
        this.pay(pid, cost);
        b.research = { id: t.id, progress: 0, time: t.time / p.bonus.researchSpeed };
        return true;
      }
      case 'age': {
        const b = this.byId.get(action.building);
        if (!b || b.kind !== 'building' || b.owner !== pid || b.type !== 'town_center' || !b.done) return false;
        if (p.age >= 3) return false;
        if (b.research || b.advance) { if (!action.silent) this.msg(pid, tr('Town Center is busy.'), 'warn'); return false; }
        const cost = AGE_COST[p.age + 1];
        if (!this.canAfford(pid, cost)) { if (!action.silent) this.msg(pid, tr('Not enough resources to advance.'), 'warn'); return false; }
        this.pay(pid, cost);
        b.advance = { to: p.age + 1, progress: 0, time: AGE_TIME[p.age + 1] };
        p.ageAdvancingTo = p.age + 1;
        return true;
      }
      case 'place': {
        const def = BUILDINGS[action.btype];
        if (!def) return false;
        if (p.age < def.age) { if (!action.silent) this.msg(pid, tr('Requires a later age.'), 'warn'); return false; }
        const cost = this.buildingCost(pid, action.btype);
        if (!this.canAfford(pid, cost)) { if (!action.silent) this.msg(pid, tr('Not enough resources.'), 'warn'); return false; }
        if (!this.canPlace(pid, action.btype, action.tx, action.ty)) { if (!action.silent) this.msg(pid, tr('Cannot build there.'), 'warn'); return false; }
        const b = this.placeBuilding(pid, action.btype, action.tx, action.ty);
        if (!b) return false;
        // assign builders
        const builders = [];
        for (const id of (action.builders || [])) {
          const u = this.byId.get(id);
          if (u && u.kind === 'unit' && u.owner === pid && u.type === 'villager') builders.push(u.id);
        }
        if (!builders.length) {
          // quality of life: grab the closest idle villager near the site
          let best = null, bd = 1e12;
          for (const u of this.units) {
            if (u.owner !== pid || u.type !== 'villager' || u.garrison) continue;
            if (u.order.type !== 'idle' && !(u.order.type === 'gather' && u.carry.amount === 0)) continue;
            const d = dist2(u.x, u.y, b.x, b.y);
            if (d < bd && d < 45 * TS * 45 * TS) { bd = d; best = u; }
          }
          if (best) builders.push(best.id);
        }
        if (builders.length) this.applyOrder(pid, builders, { type: 'build', targetId: b.id });
        return b.id;
      }
      case 'delete': {
        for (const id of (action.ids || [])) {
          const e = this.byId.get(id);
          if (!e || e.owner !== pid) continue;
          if (e.kind === 'unit') this.removeUnit(e, { silent: true });
          else if (e.kind === 'building') this.removeBuilding(e, false);
        }
        return true;
      }
      case 'trade': {
        return this.marketTrade(pid, action.res, action.dir, action.amount || BALANCE.marketAmount);
      }
      case 'rally': return this.setRally(pid, action);
      case 'armyCreate': return this.armyCreate(pid, action.units);
      case 'diplomacy': return this.diplomacy(pid, action);
      case 'bell': return this.townBell(pid);
      case 'ping': {
        const x = action.x, y = action.y;
        if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return false;
        this.pings.push({ pid, x: clamp(x, 0, this.w * TS), y: clamp(y, 0, this.h * TS), t: this.time });
        if (this.pings.length > 12) this.pings.splice(0, this.pings.length - 12);
        return true;
      }
      case 'autoAssign': {
        p.autoAssign = !!action.value;
        return true;
      }
      case 'autoScout': {
        p.autoScout = !!action.value;
        p.scoutT = 0;
        return true;
      }
      default: return false;
    }
  }

  marketTrade(pid, res, dir, amount) {
    if (!res || res === 'gold' || !RES_IDS.includes(res)) return false;
    if (amount == null) amount = BALANCE.marketAmount;
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > 100000 || Math.floor(amount) !== amount) return false;
    const p = this.players[pid];
    const hasMarket = this.buildings.some(b => b.owner === pid && b.done && BUILDINGS[b.type].trade);
    if (!hasMarket) { this.msg(pid, tr('Build a Market to trade.'), 'warn'); return false; }
    const factor = this.marketPrice(pid, res);
    if (dir === 'sell') {
      if (p.resources[res] < amount) { this.msg(pid, tr('Not enough resources to sell.'), 'warn'); return false; }
      const gain = Math.round(amount * factor);
      p.resources[res] -= amount; p.resources.gold += gain;
      p.market.pressure[res] = clamp((p.market.pressure[res] || 0) - BALANCE.marketPressureStep * (amount / 100), -0.55, 0.55);
      this.msg(pid, tr('Sold {amount} {res} for {gain} gold.', { amount, res: resName(res), gain }), 'trade');
      return true;
    }
    if (dir === 'buy') {
      const cost = Math.round(amount * factor * BALANCE.marketFee * (p.bonus.marketFee || 1));
      if (p.resources.gold < cost) { this.msg(pid, tr('Not enough gold.'), 'warn'); return false; }
      p.resources.gold -= cost; p.resources[res] += amount;
      p.market.pressure[res] = clamp((p.market.pressure[res] || 0) + BALANCE.marketPressureStep * (amount / 100), -0.55, 0.55);
      this.msg(pid, tr('Bought {amount} {res} for {cost} gold.', { amount, res: resName(res), cost }), 'trade');
      return true;
    }
    return false;
  }

  diplomacy(pid, action) {
    const tp = this.players[action.target];
    if (!tp || action.target === pid) return false;
    const p = this.players[pid];
    const prop = action.proposal;
    if (prop === 'war') {
      if (this.getRel(pid, tp.id) === 'ally') return false;
      this.setRel(pid, tp.id, 'war');
      p.relScore[tp.id] = Math.min(p.relScore[tp.id] ?? 50, 20);
      tp.relScore[pid] = Math.min(tp.relScore[pid] ?? 50, 20);
      this.msg(pid, tr('You declared war on {name}.', { name: tp.name }), 'diplo');
      this.msg(tp.id, tr('{name} declared war on you!', { name: p.name }), 'bad');
      return true;
    }
    if (prop === 'breakAlliance') {
      if (this.getRel(pid, tp.id) !== 'ally') return false;
      this.setRel(pid, tp.id, 'peace');
      p.relScore[tp.id] = 30; tp.relScore[pid] = 30;
      this.msg(pid, tr('Alliance with {name} ended.', { name: tp.name }), 'diplo');
      return true;
    }
    if (prop === 'gift') {
      const res = action.res, amount = Math.round(action.amount || 0);
      if (!RES_IDS.includes(res) || amount <= 0 || p.resources[res] < amount) return false;
      p.resources[res] -= amount; tp.resources[res] += amount;
      p.relScore[tp.id] = clamp((p.relScore[tp.id] ?? 50) + amount / 40, 0, 100);
      tp.relScore[pid] = clamp((tp.relScore[pid] ?? 50) + amount / 30, 0, 100);
      this.msg(tp.id, tr('{name} sent you {amount} {res}.', { name: p.name, amount, res: resName(res) }), 'diplo');
      return true;
    }
    if (prop === 'peace' || prop === 'ally') {
      const cur = this.getRel(pid, tp.id);
      if (prop === 'peace' && (cur === 'peace' || cur === 'ally')) return false;
      if (prop === 'ally' && cur === 'ally') return false;
      if (tp.isAI) {
        const score = tp.relScore[pid] ?? 50;
        const pers = PERSONALITIES[tp.personality] || PERSONALITIES.balanced;
        const myPower = this.militaryPower(pid), theirPower = this.militaryPower(tp.id);
        let accept = false;
        if (prop === 'peace') {
          // Peace is only accepted when outmatched, or by peaceful leaders who trust the other side.
          accept = (theirPower > myPower * 1.5) || (theirPower > myPower * 1.15 && score >= 50) || (score >= 72 && pers.aggression < 0.5);
          // A leader who is clearly winning does not sign a truce (peaceful leaders may still do).
          if (theirPower > myPower * 1.3 && pers.aggression >= 0.45) accept = false;
          // Aggressive leaders only stop a war when they are clearly outmatched.
          if (pers.aggression > 0.75 && theirPower > myPower * 0.75) accept = false;
          if (this.time < 150) accept = false;
        } else {
          accept = score >= 68 && pers.aggression < 0.85 && cur !== 'war';
        }
        if (accept) {
          this.setRel(pid, tp.id, prop);
          p.relScore[tp.id] = clamp((p.relScore[tp.id] ?? 50) + 15, 0, 100);
          tp.relScore[pid] = clamp((tp.relScore[pid] ?? 50) + 15, 0, 100);
          this.msg(pid, tr('{name} accepted your offer of {prop}.', { name: tp.name, prop: tr(prop) }), 'diplo');
          this.msg(tp.id, tr('You accepted {name}\'s offer of {prop}.', { name: p.name, prop: tr(prop) }), 'diplo');
          return true;
        }
        this.msg(pid, tr('{name} rejected your offer of {prop}.', { name: tp.name, prop: tr(prop) }), 'warn');
        return false;
      }
      // human target: queue a proposal they must answer in the UI
      if (!tp.proposals.some(q => q.from === pid && q.proposal === prop)) tp.proposals.push({ from: pid, proposal: prop });
      this.msg(pid, tr('Proposal sent to {name}.', { name: tp.name }), 'diplo');
      return true;
    }
    if (prop === 'respond') {
      const q = p.proposals.find(x => x.from === action.target && x.proposal === action.accept);
      if (!q) return false;
      p.proposals = p.proposals.filter(x => x !== q);
      if (action.yes) {
        this.setRel(pid, q.from, q.proposal);
        p.relScore[q.from] = clamp((p.relScore[q.from] ?? 50) + 15, 0, 100);
        this.players[q.from].relScore[pid] = clamp((this.players[q.from].relScore[pid] ?? 50) + 15, 0, 100);
        this.msg(q.from, tr('{name} accepted your offer of {prop}.', { name: p.name, prop: tr(q.proposal) }), 'diplo');
      } else {
        this.msg(q.from, tr('{name} rejected your offer of {prop}.', { name: p.name, prop: tr(q.proposal) }), 'warn');
      }
      return true;
    }
    if (prop === 'shareVision') {
      if (this.getRel(pid, tp.id) !== 'ally') return false;
      p.shareVision[tp.id] = true;
      this.msg(pid, tr('Sharing vision with {name}.', { name: tp.name }), 'diplo');
      return true;
    }
    return false;
  }

  militaryPower(pid) {
    let pw = 0;
    for (const u of this.units) if (u.owner === pid && !u.garrison) { const def = UNITS[u.type]; if (['infantry', 'archer', 'cavalry', 'siege', 'naval'].includes(def.cls) && !def.worker && !def.trader) pw += u.atk * (u.hp / Math.max(1, u.maxHp)) + 2; }
    return pw;
  }

  // Land tiles controlled by each player. Europe — Nations uses the fixed kingdom borders;
  // all other maps use the same building-influence rule as the territory overlay.
  territoryCounts() {
    const w = this.w, h = this.h, n = w * h;
    const out = new Array(this.players.length).fill(0);
    if (this.nationAt && this.nationAt.length === n) {
      for (let i = 0; i < n; i++) {
        if (this.terrain[i] === T.WATER) continue;
        const ci = this.nationAt[i];
        if (ci < out.length && this.players[ci] && !this.players[ci].defeated) out[ci]++;
      }
      return out;
    }
    const own = new Uint8Array(n).fill(255);
    const score = new Float32Array(n).fill(1e9);
    for (const b of this.buildings) {
      if (b.dead || b.owner == null || !this.players[b.owner] || !b.done) continue;
      if (b.type === 'dock' || b.type === 'farm') continue;
      const cx = Math.floor(b.x / TS), cy = Math.floor(b.y / TS);
      const r = 5 + b.size * 1.5 + (b.type === 'town_center' || b.type === 'castle' ? 1.5 : 0);
      const bias = (b.type === 'town_center' || b.type === 'castle') ? -2.2 : 0;
      const x0 = Math.max(0, cx - 12), x1 = Math.min(w - 1, cx + 12);
      const y0 = Math.max(0, cy - 12), y1 = Math.min(h - 1, cy + 12);
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        const i = ty * w + tx;
        if (this.terrain[i] === T.WATER) continue;
        const d = Math.hypot(tx - cx, ty - cy) + bias;
        if (d <= r && d < score[i]) { score[i] = d; own[i] = b.owner; }
      }
    }
    for (let i = 0; i < n; i++) if (own[i] !== 255) out[own[i]]++;
    return out;
  }

  // ---------------------------------------------------------------- fog of war
  recomputeFog(pid) {
    if (!this.fog[pid]) return;
    const vis = this.fog[pid], w = this.w, h = this.h;
    for (let i = 0; i < vis.length; i++) if (vis[i] === 2) vis[i] = 1;
    if (!this.fogEnabled) { vis.fill(2); return; }
    const p = this.players[pid];
    if (p.defeated) return;
    const reveal = (x, y, r) => {
      const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
      const r2 = r * r;
      const x0 = Math.max(0, Math.floor(tx - r)), x1 = Math.min(w - 1, Math.ceil(tx + r));
      const y0 = Math.max(0, Math.floor(ty - r)), y1 = Math.min(h - 1, Math.ceil(ty + r));
      for (let yy = y0; yy <= y1; yy++) {
        const dy = yy - ty;
        for (let xx = x0; xx <= x1; xx++) {
          const dx = xx - tx;
          if (dx * dx + dy * dy <= r2 + r) vis[yy * w + xx] = 2;
        }
      }
    };
    const friends = this.visionAllies(pid);
    for (const u of this.units) {
      if (u.garrison || !friends.includes(u.owner)) continue;
      reveal(u.x, u.y, u.vision);
    }
    for (const b of this.buildings) {
      if (!friends.includes(b.owner)) continue;
      reveal(b.x, b.y, this.buildingVision(b.type) + (BUILDINGS[b.type].size - 1) * 0.5);
    }
  }

  buildingVision(btype) {
    switch (btype) {
      case 'town_center': return 8;
      case 'watchtower': return 9;
      case 'fortified_tower': return 10;
      case 'castle': return 10;
      case 'wonder': return 9;
      case 'dock': return 7;
      default: return 5;
    }
  }

  isVisiblePx(pid, x, y) {
    if (!this.fogEnabled) return true;
    const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
    if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return false;
    return this.fog[pid][ty * this.w + tx] === 2;
  }
  isExploredPx(pid, x, y) {
    if (!this.fogEnabled) return true;
    const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
    if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return false;
    return this.fog[pid][ty * this.w + tx] >= 1;
  }

  // ---------------------------------------------------------------- serialization
  serialize() {
    const pj = (p) => ({
      id: p.id, name: p.name, civ: p.civ, colorIdx: p.colorIdx, team: p.team, isAI: p.isAI,
      difficulty: p.difficulty, personality: p.personality, resources: { ...p.resources }, age: p.age,
      researched: p.researched.slice(), diplo: { ...p.diplo }, relScore: { ...p.relScore }, shareVision: { ...p.shareVision },
      market: { pressure: { ...p.market.pressure } }, stats: JSON.parse(JSON.stringify(p.stats)),
      popUsed: p.popUsed, popQueued: p.popQueued, popCap: p.popCap, defeated: p.defeated,
      wonderT: p.wonderT, relicT: p.relicT, autoAssign: p.autoAssign, bellOn: !!p.bellOn, autoScout: !!p.autoScout, startX: p.startX, startY: p.startY,
      proposals: p.proposals.slice(), ageAdvancingTo: p.ageAdvancingTo, ai: p.ai || null,
    });
    const uj = (u) => {
      const o = { ...u };
      o.path = []; o.pathPending = false; o.pathReqId = 0;
      return o;
    };
    const bj = (b) => ({ ...b, rally: b.rally ? { ...b.rally } : null, targetId: 0, hitT: 0, cargo: Array.isArray(b.cargo) ? b.cargo.slice() : [] });
    return {
      v: 1, cfg: this.cfg, seed: this.seed, rng: this.rng.getState(), time: this.time, tick: this.tick, speed: this.speed,
      nextId: this.nextId, finished: this.finished, winner: this.winner, victory: this.victory.slice(),
      w: this.w, h: this.h, mapName: this.mapName, mapType: this.mapType, terrain: b64enc(this.terrain), starts: this.starts,
      players: this.players.map(pj),
      armies: (this.armies || []).map(a => ({ ...a, units: a.units.slice() })),
      units: this.units.map(uj), buildings: this.buildings.map(bj),
      resources: this.resources.map(e => ({ ...e })), animals: this.animals.map(e => ({ ...e })),
      relics: this.relics.map(e => ({ ...e })),
      pings: (this.pings || []).slice(),
      timeline: Array.isArray(this.timeline) ? this.timeline.map(s => ({ t: s.t, p: (s.p || []).map(x => x.slice()) })) : [],
      fog: this.fog.map(f => b64enc(f)),
      aiStates: JSON.parse(JSON.stringify(this.aiStates || {})),
      campaignState: this.campaignState ? JSON.parse(JSON.stringify(this.campaignState)) : null,
      fogEnabled: this.fogEnabled,
    };
  }

  _load(d) {
    this.seed = d.seed; this.rng = new RNG(1); this.rng.setState(d.rng);
    this.time = d.time; this.tick = d.tick; this.speed = d.speed || 1; this.nextId = d.nextId;
    this.finished = !!d.finished; this.winner = d.winner || null; this.victory = d.victory || ['conquest'];
    this.w = d.w; this.h = d.h; this.terrain = b64dec(d.terrain); this.starts = d.starts || [];
    this.mapName = d.mapName || ''; this.mapType = d.mapType || this.cfg.mapType;
    this.fogEnabled = d.fogEnabled !== false;
    this.cfg.campaignId = d.cfg?.campaignId || this.cfg.campaignId || null;
    this._buildGrids();
    this._buildNations();
    // players
    this.players = [];
    for (const src of d.players) {
      const p = { ...src };
      p.color = PLAYER_COLORS[p.colorIdx != null ? p.colorIdx : p.id % PLAYER_COLORS.length];
      p.bonus = defaultBonus();
      p.stats = ensurePlayerStats(p.stats);
      p.proposals = src.proposals || [];
      p.bellOn = !!src.bellOn;
      p.autoScout = !!src.autoScout;
      p.scoutT = 0;
      p.ai = src.ai || null;
      this.players.push(p);
    }
    for (const p of this.players) this.computeBonus(p);
    // entities: resources first, then buildings, units, animals, relics
    this.resources = []; this.buildings = []; this.units = []; this.animals = []; this.relics = []; this.armies = [];
    this.projectiles = []; this.effects = []; this.byId = new Map(); this.events = []; this.pathQueue = [];
    for (const r of (d.resources || [])) {
      const e = { ...r, dead: false };
      const info = RESOURCE_INFO[e.rtype];
      const i = e.ty * this.w + e.tx;
      if (info && info.blocked) { this.blockLand[i] = 1; this.refreshTile(i); }
      if (this.resAt) this.resAt[i] = e.id;
      this.resources.push(e); this.byId.set(e.id, e);
    }
    for (const src of (d.buildings || [])) {
      const b = { ...src, rally: src.rally ? { ...src.rally } : null, dead: false, targetId: 0, hitT: 0 };
      if (!b.queue) b.queue = [];
      b.cargo = Array.isArray(src.cargo) ? src.cargo.slice() : [];
      this._blockBuilding(b, true);
      this.buildings.push(b); this.byId.set(b.id, b);
    }
    for (const src of (d.units || [])) {
      const u = { ...src, path: [], pathIdx: 0, pathPending: false, pathReqId: 0, dead: false };
      this.units.push(u); this.byId.set(u.id, u);
    }
    for (const src of (d.animals || [])) {
      const a = { ...src, dead: false };
      this.animals.push(a); this.byId.set(a.id, a);
    }
    this.armies = (d.armies || []).filter(a => a && Array.isArray(a.units) && a.units.length).map(a => ({ ...a, kind: 'army', num: a.num || 1, units: a.units.slice(), x: Number(a.x) || 0, y: Number(a.y) || 0 }));
    for (const src of (d.relics || [])) {
      const r = { ...src };
      this.relics.push(r); this.byId.set(r.id, r);
    }
    this.fog = (d.fog || []).map(f => b64dec(f));
    if (!this.fog.length || this.fog.length !== this.players.length) this.fog = this.players.map(() => new Uint8Array(this.w * this.h));
    this.aiStates = d.aiStates || {};
    this.campaignState = d.campaignState || null;
    this.pings = Array.isArray(d.pings) ? d.pings.filter(q => q && Number.isFinite(q.x) && Number.isFinite(q.y)).map(q => ({ pid: q.pid | 0, x: q.x, y: q.y, t: Number(q.t) || 0 })) : [];
    this.timeline = Array.isArray(d.timeline) ? d.timeline.filter(s => s && Number.isFinite(s.t) && Array.isArray(s.p)).map(s => ({ t: s.t, p: s.p.map(x => Array.isArray(x) ? x.slice(0, 5) : [0, 0, 0, 0, 0]) })) : [];
    this.recalcPop();
    for (const p of this.players) { this.recomputePopCap(p.id); }
    if (this.winner) this.winner = d.winner;
  }
}

// Headless simulation smoke test (no DOM). Run: node tools/simtest.mjs
import { Game } from '../src/game.js';
import { updateGame, assignIdleVillagers } from '../src/sim.js';
import { initAllAI, updateAI } from '../src/ai.js';
import { T, TS, UNITS, BUILDINGS, RES_IDS, BALANCE, PERSONALITIES, DIFFICULTY } from '../src/config.js';
import { generateMap, EUROPE_BOUNDS, EUROPE_COUNTRIES, europeCountryAt } from '../src/mapgen.js';
import { navalGeo, isLandReachable, coastApproach, findDockSite, findMusterSpots, navalProfile, analyzeNaval, evalNavalThreat, findLandingSpot, targetLandmass } from '../src/ainaval.js';

const DT = 1 / 30;
let failures = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
  if (!cond) failures++;
};

function step(g, seconds, withAI = true) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    if (withAI) for (const p of g.players) if (p.isAI) updateAI(g, p.id, DT);
    updateGame(g, DT);
  }
}

// ---------- Test 1: basic game setup & economy
const cfg = {
  seed: 4242, mapType: 'continental', mapSize: 88, gameSpeed: 1, victory: ['conquest', 'wonder', 'relic'],
  startResources: 200, startingVillagers: 3, startingScout: true, fog: true,
  players: [
    { name: 'Tester', civ: 'edenmoor', team: 0, isAI: false },
    { name: 'AI Kaldmark', civ: 'kaldmark', team: 1, isAI: true, difficulty: 'normal', personality: 'balanced' },
  ],
};
const g = new Game(cfg);
initAllAI(g);
console.log(`Map: ${g.mapName} ${g.w}x${g.h}, resources=${g.resources.length}, animals=${g.animals.length}, relics=${g.relics.length}`);
check('setup: 2 town centers', g.buildings.filter(b => b.type === 'town_center').length === 2);
check('setup: villagers spawned', g.units.filter(u => u.type === 'villager').length === 6);
check('setup: pop cap 10 each', g.players.every(p => p.popCap === 10));
check('setup: relic count >= 3', g.relics.length >= 3, `relics=${g.relics.length}`);

// order the human villagers to gather nearby resources
let wood0 = g.players[0].resources.wood;
const myVills = g.units.filter(u => u.owner === 0 && u.type === 'villager').map(u => u.id);
const tc0 = g.buildings.find(b => b.owner === 0 && b.type === 'town_center');
let tree = null, tbd = 1e18;
for (const r of g.resources) {
  if (r.rtype !== 'tree' || !g.isExploredPx(0, r.x, r.y)) continue;
  const d = Math.hypot(r.x - tc0.x, r.y - tc0.y);
  if (d < tbd) { tbd = d; tree = r; }
}
check('human: tree found', !!tree);
g.applyOrder(0, myVills, { type: 'gather', targetId: tree.id });
step(g, 45, false);
check('economy: wood gathered', g.players[0].resources.wood > wood0, `wood ${wood0} -> ${Math.round(g.players[0].resources.wood)}`);
check('economy: villagers carrying or gathering', g.units.filter(u => u.owner === 0).some(u => u.carry.amount > 0 || u.order.type === 'gather'));

// build a house
const tc = g.buildings.find(b => b.owner === 0 && b.type === 'town_center');
const spot = g.findBuildSpot(0, 'house', Math.floor(tc.x / TS), Math.floor(tc.y / TS), 6);
const hid = g.act(0, { type: 'place', btype: 'house', tx: spot.bx, ty: spot.by, builders: myVills.slice(0, 2) });
check('build: house site placed', typeof hid === 'number' && !!g.byId.get(hid));
step(g, 30, false);
const house = g.byId.get(hid);
check('build: house completed', house && house.done, house ? `progress=${house.progress.toFixed(2)}` : 'missing');
check('pop: house raised cap to 15', g.players[0].popCap === 15, `cap=${g.players[0].popCap}`);

// train a villager
const food0 = g.players[0].resources.food;
const okTrain = g.act(0, { type: 'train', building: tc.id, unit: 'villager' });
check('train: villager queued', okTrain);
step(g, 20, false);
check('train: villager produced', g.units.filter(u => u.owner === 0 && u.type === 'villager').length >= 4);
check('train: food spent', g.players[0].resources.food < food0 + 500);

// ---------- Test 2: AI plays for 3 minutes
step(g, 180, true);
const ai = g.players[1];
const aiV = g.units.filter(u => u.owner === 1 && u.type === 'villager').length;
const aiB = g.buildings.filter(b => b.owner === 1).length;
const aiMil = g.units.filter(u => u.owner === 1 && ['infantry', 'archer', 'cavalry'].includes(UNITS[u.type].cls)).length;
console.log(`AI after 205s: villagers=${aiV}, buildings=${aiB}, military=${aiMil}, age=${ai.age}, res=${JSON.stringify(Object.fromEntries(RES_IDS.map(r => [r, Math.round(ai.resources[r])])))}`);
check('AI: economy grew', aiV >= 6, `villagers=${aiV}`);
check('AI: constructed buildings', aiB >= 3, `buildings=${aiB}`);

// ---------- Test 3: save / load roundtrip
const snap = g.serialize();
const json = JSON.stringify(snap);
const g2 = new Game({ ...cfg, seed: 4242 }, JSON.parse(json));
check('save/load: same unit count', g2.units.length === g.units.length, `${g.units.length} vs ${g2.units.length}`);
check('save/load: same building count', g2.buildings.length === g.buildings.length);
check('save/load: resources preserved', Math.round(g2.players[0].resources.wood) === Math.round(g.players[0].resources.wood));
check('save/load: fog preserved', g2.fog[0].every((v, i) => v === g.fog[0][i]));
step(g2, 10, true);
check('save/load: simulation continues', g2.time > g.time);

// ---------- Test 4: AI vs AI to completion (up to 12 sim minutes)
const cfg2 = {
  seed: 777, mapType: 'plains', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 200,
  startingVillagers: 3, startingScout: true, fog: true,
  players: [
    { name: 'AI A', civ: 'kaldmark', team: 0, isAI: true, difficulty: 'hard', personality: 'aggressive' },
    { name: 'AI B', civ: 'valdoria', team: 1, isAI: true, difficulty: 'normal', personality: 'defensive' },
  ],
};
// Full AI-vs-AI matches: every one must end with a winner and no AI errors. Cap: 45 sim minutes.
const AI_MATCHES = [
  { seed: 777, mapType: 'plains', mapSize: 64, dA: 'hard', pA: 'aggressive', dB: 'normal', pB: 'defensive' },
  { seed: 1234, mapType: 'plains', mapSize: 64, dA: 'normal', pA: 'balanced', dB: 'normal', pB: 'balanced' },
];
for (const m of AI_MATCHES) {
  const t0 = Date.now();
  const gm = new Game({
    seed: m.seed, mapType: m.mapType, mapSize: m.mapSize, gameSpeed: 1, victory: ['conquest', 'wonder', 'relic'], startResources: 200,
    startingVillagers: 3, startingScout: true, fog: true,
    players: [
      { name: 'AI A', civ: 'kaldmark', team: 0, isAI: true, difficulty: m.dA, personality: m.pA },
      { name: 'AI B', civ: 'valdoria', team: 1, isAI: true, difficulty: m.dB, personality: m.pB },
    ],
  });
  initAllAI(gm);
  let simSeconds = 0, bothAge2 = false;
  for (let i = 0; i < 45 * 60 * 30 && !gm.finished; i++) {
    updateAI(gm, 0, DT); updateAI(gm, 1, DT); updateGame(gm, DT); simSeconds += DT;
    if (!bothAge2 && gm.players.every(p => p.age >= 1)) bothAge2 = true;
  }
  const elapsed = (Date.now() - t0) / 1000;
  const tag = `AI vs AI #${m.seed} ${m.pA} vs ${m.pB} (${m.mapType})`;
  const errs = gm.players.reduce((n, p) => n + (p.isAI ? (gm.aiStates[p.id]?.errors || 0) : 0), 0);
  console.log(`${tag}: ${simSeconds.toFixed(0)}s simulated in ${elapsed.toFixed(2)}s real; finished=${gm.finished}; winner=${JSON.stringify(gm.winner)}; units=${gm.units.length}; buildings=${gm.buildings.length}`);
  for (const p of gm.players) console.log(`  ${p.name}: age=${p.age} res=${JSON.stringify(Object.fromEntries(RES_IDS.map(r => [r, Math.round(p.resources[r])])))} | gathered=${Math.round(p.stats.gatheredTotal)} trained=${p.stats.trained} lost=${p.stats.lost} killed=${p.stats.killed} razed=${p.stats.razed}`);
  check(`${tag}: ends with a winner`, !!gm.finished && !!gm.winner && !!gm.winner.reason, gm.finished ? `${Math.round(gm.time)}s, reason=${gm.winner.reason}` : `timeout at ${Math.round(gm.time)}s`);
  check(`${tag}: no AI errors`, errs === 0, `errors=${errs}${gm.aiStates[0]?.lastErr ? ' last=' + gm.aiStates[0].lastErr : ''}${gm.aiStates[1]?.lastErr ? ' last=' + gm.aiStates[1].lastErr : ''}`);
  check(`${tag}: both sides reached Age II`, bothAge2);
}

// ---------- Test 6: map generation — starts always connected on land maps, viable islands on water maps
function islandOf(g, pid) {
  // 4-connected flood over land the player can walk on, starting from the player's Town Center
  const tc = g.buildings.find(b => b.owner === pid && b.type === 'town_center');
  const w = g.w, h = g.h;
  const sx = Math.floor((tc ? tc.x : g.players[pid].startX) / TS);
  const sy = Math.floor((tc ? tc.y : g.players[pid].startY) / TS);
  const st = g.paths.nearestPassable(g.costLand, g.gateOwner, pid, sx, sy, 4);
  if (!st || !Number.isFinite(st.x) || !Number.isFinite(st.y)) return null;
  const seen = new Uint8Array(w * h), q = [st.y * w + st.x];
  seen[q[0]] = 1;
  for (let qi = 0; qi < q.length; qi++) {
    const cur = q[qi], cx = cur % w, cy = (cur / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (seen[ni] || !g.paths.passable(g.costLand, g.gateOwner, pid, ni)) continue;
      seen[ni] = 1; q.push(ni);
    }
  }
  return { tiles: q, seen, has: (tx, ty) => !!seen[ty * w + tx] };
}
for (const mapType of ['continental', 'plains', 'desert', 'forest', 'mountains', 'rivers', 'lakes', 'europe']) {
  let bad = 0, cases = 0;
  for (const seed of [1, 2, 3, 4]) for (const nPlayers of [2, 4, 6]) {
    cases++;
    const gm = new Game({ seed, mapType, mapSize: 72, gameSpeed: 1, victory: ['conquest'], startResources: 200, startingVillagers: 3, startingScout: true, fog: false,
      players: Array.from({ length: nPlayers }, (_, i) => ({ name: 'P' + i, civ: 'kaldmark', team: i % 2, isAI: true, difficulty: 'normal', personality: 'balanced' })) });
    const isl0 = islandOf(gm, 0);
    for (let pid = 1; pid < nPlayers; pid++) {
      const tc = gm.buildings.find(b => b.owner === pid && b.type === 'town_center');
      // the Town Center itself blocks its centre tile, so look for the first walkable tile next to it
      const np = tc && gm.paths.nearestPassable(gm.costLand, gm.gateOwner, pid, Math.floor(tc.x / TS), Math.floor(tc.y / TS), 4);
      if (!tc || !np || !isl0 || !isl0.has(np.x, np.y)) { bad++; console.log(`  disconnected: ${mapType} seed=${seed} players=${nPlayers} pid=${pid}`); break; }
    }
  }
  check(`mapgen ${mapType}: all starts connected (${cases} maps)`, bad === 0, `bad=${bad}`);
}
for (const mapType of ['islands', 'archipelago']) {
  let bad = 0, cases = 0, minIsland = 1e9;
  for (const seed of [1, 2, 3, 4]) for (const nPlayers of [2, 4]) {
    cases++;
    const gm = new Game({ seed, mapType, mapSize: 72, gameSpeed: 1, victory: ['conquest'], startResources: 200, startingVillagers: 3, startingScout: true, fog: false,
      players: Array.from({ length: nPlayers }, (_, i) => ({ name: 'P' + i, civ: 'kaldmark', team: i % 2, isAI: true, difficulty: 'normal', personality: 'balanced' })) });
    const isls = gm.players.map(p => islandOf(gm, p.id));
    const w = gm.w;
    for (let pid = 0; pid < nPlayers; pid++) {
      const isl = isls[pid];
      if (!isl) { bad++; break; }
      minIsland = Math.min(minIsland, isl.tiles.length);
      const kinds = new Set();
      for (const r of gm.resources) {
        if (r.dead || r.amount <= 0) continue;
        const rx = Math.floor(r.x / TS), ry = Math.floor(r.y / TS);
        let touch = false;
        for (let dy = -3; dy <= 3 && !touch; dy++) for (let dx = -3; dx <= 3; dx++) {
          const nx = rx + dx, ny = ry + dy;
          if (nx >= 0 && ny >= 0 && nx < w && ny < gm.h && isl.seen[ny * w + nx]) { touch = true; break; }
        }
        if (touch) kinds.add(r.rtype);
      }
      const need = ['tree', 'gold', 'stone', 'fish'];
      if (isl.tiles.length < 60 || need.some(k => !kinds.has(k))) { bad++; console.log(`  poor island: ${mapType} seed=${seed} pid=${pid} tiles=${isl.tiles.length} kinds=${[...kinds].join(',')}`); break; }
      for (let q = pid + 1; q < nPlayers; q++) {
        const tc = gm.buildings.find(b => b.owner === q && b.type === 'town_center');
        if (tc && isls[q] && isl.has(Math.floor(tc.x / TS), Math.floor(tc.y / TS))) { bad++; console.log(`  shared island: ${mapType} seed=${seed} p${pid}/p${q}`); }
      }
    }
  }
  check(`mapgen ${mapType}: every start has its own viable island (${cases} maps)`, bad === 0, `bad=${bad}, smallest island=${minIsland} tiles`);
}

// ---------- Test 6b: Europe map — 8 named sites with full start resources, recognisable coastlines and ridges
{
  let bad = 0, cases = 0;
  for (const seed of [1, 7, 42]) for (const mapSize of [64, 88, 112, 144]) for (const nPlayers of [2, 5, 8]) {
    cases++;
    const gm = new Game({ seed, mapType: 'europe', mapSize, gameSpeed: 1, victory: ['conquest'], startResources: 200, startingVillagers: 3, startingScout: true, fog: false,
      players: Array.from({ length: nPlayers }, (_, i) => ({ name: 'P' + i, civ: 'kaldmark', team: i % 2, isAI: true, difficulty: 'normal', personality: 'balanced' })) });
    for (const p of gm.players) {
      const tc = gm.buildings.find(b => b.owner === p.id && b.type === 'town_center');
      if (!tc) { bad++; console.log(`  no TC: europe seed=${seed} size=${mapSize} p${p.id}`); break; }
      const cx = tc.x / TS, cy = tc.y / TS;
      const near = (kind, r) => gm.resources.filter(res => !res.dead && res.rtype === kind && Math.hypot(res.x / TS - cx, res.y / TS - cy) <= r).length;
      if (near('tree', 16) < 15 || near('gold', 14) < 3 || near('stone', 14) < 2 || near('berries', 12) < 2) { bad++; console.log(`  poor start: europe seed=${seed} size=${mapSize} p${p.id}`); break; }
    }
  }
  check(`mapgen europe: every start has a Town Center and basic resources (${cases} maps)`, bad === 0, `bad=${bad}`);
  const m = generateMap({ seed: 7, size: 112, type: 'europe', players: 8 });
  const B = EUROPE_BOUNDS;
  const ter = (lon, lat) => m.terrain[Math.floor(((B.latMax - lat) / (B.latMax - B.latMin)) * m.h) * m.w + Math.floor(((lon - B.lonMin) / (B.lonMax - B.lonMin)) * m.w)];
  const wantWater = [[-15, 45], [3, 56], [17, 36], [34, 43.5], [19, 56.5], [-6, 45.5]];
  const wantLand = [[-3.6, 40], [2.4, 47], [-1.2, 52.2], [-8, 53.3], [10.6, 45.1], [10.2, 51], [15.2, 60.2], [32, 55], [21.5, 43], [33, 39], [5, 35.2], [-18, 65]];
  const wantMount = [[10.0, 46.6], [0.5, 42.7], [12, 64.5], [24, 47.5], [41, 43.2]];
  const wOk = wantWater.every(([lo, la]) => ter(lo, la) === T.WATER);
  const lOk = wantLand.every(([lo, la]) => { const t = ter(lo, la); return t !== T.WATER && t !== T.MOUNTAIN; });
  const mOk = wantMount.every(([lo, la]) => ter(lo, la) === T.MOUNTAIN);
  check('mapgen europe: coastlines match Europe (Atlantic, North Sea, Baltic, Med, Black Sea; Iberia, Britain, Italy, Scandinavia, Anatolia, Africa)', wOk && lOk, `water=${wOk} land=${lOk}`);
  check('mapgen europe: mountain ridges (Alps, Pyrenees, Scandes, Carpathians, Caucasus)', mOk);
  const starts8 = generateMap({ seed: 3, size: 88, type: 'europe', players: 8 }).starts;
  const sites = new Set(starts8.map(s => s.x + ',' + s.y));
  check('mapgen europe: all 8 named starting sites are different and used for 8 players', sites.size === 8 && starts8.length === 8, `unique=${sites.size}`);
}

// ---------- Test 6c: Europe — Nations — eight kingdoms with borders, one kingdom per player slot
{
  const names = ['Iberia', 'Francia', 'Britannia', 'Germania', 'Italia', 'Byzantium', 'Scandinavia', 'Rus'];
  check('mapgen europe_nations: eight kingdoms defined', EUROPE_COUNTRIES.length === 8 && EUROPE_COUNTRIES.every((c, i) => c.name === names[i]));
  const spots = {
    Madrid: [-3.7, 40.4, 0], Lisbon: [-9.1, 38.7, 0], Paris: [2.3, 48.8, 1], London: [-0.1, 51.5, 2],
    Dublin: [-6.3, 53.4, 2], Berlin: [13.4, 52.5, 3], Amsterdam: [4.9, 52.4, 3], Rome: [12.5, 41.9, 4],
    Naples: [14.3, 40.9, 4], Athens: [23.7, 38.0, 5], Istanbul: [29.0, 41.0, 5], Kyiv: [30.5, 50.4, 7],
    Moscow: [37.6, 55.7, 7], Stockholm: [18.1, 59.3, 6], Oslo: [10.7, 59.9, 6], Helsinki: [24.9, 60.2, 7],
    Tunis: [10.2, 36.8, -1], Reykjavik: [-21.9, 64.1, -1],
  };
  const wrong = Object.entries(spots).filter(([, s]) => europeCountryAt(s[0], s[1]) !== s[2]);
  check('mapgen europe_nations: known cities lie in their kingdom (Tunis and Reykjavik stay neutral)', wrong.length === 0, wrong.map(([n]) => n).join(','));
  const lonlat = (m, s) => [EUROPE_BOUNDS.lonMin + ((s.x + 0.5) / m.w) * (EUROPE_BOUNDS.lonMax - EUROPE_BOUNDS.lonMin), EUROPE_BOUNDS.latMax - ((s.y + 0.5) / m.h) * (EUROPE_BOUNDS.latMax - EUROPE_BOUNDS.latMin)];
  const m8 = generateMap({ seed: 3, size: 88, type: 'europe_nations', players: 8 });
  const m2 = generateMap({ seed: 3, size: 88, type: 'europe_nations', players: 2 });
  const ok8 = m8.starts.length === 8 && m8.starts.every((s, i) => europeCountryAt(...lonlat(m8, s)) === i);
  const ok2 = m2.starts.length === 2 && m2.starts.every((s, i) => europeCountryAt(...lonlat(m2, s)) === i);
  check('mapgen europe_nations: 8 players start one per kingdom (Iberia ... Rus); 2 players take slots 1 and 2', ok8 && ok2);
  let bad = 0, cases = 0, displaced = 0;
  for (const seed of [1, 7, 42]) for (const mapSize of [64, 88, 112]) {
    cases++;
    const gm = new Game({ seed, mapType: 'europe_nations', mapSize, gameSpeed: 1, victory: ['conquest'], startResources: 200, startingVillagers: 3, startingScout: true, fog: false,
      players: Array.from({ length: 8 }, (_, i) => ({ name: 'P' + i, civ: 'kaldmark', team: i % 2, isAI: true, difficulty: 'normal', personality: 'balanced' })) });
    if (gm.buildings.filter(b => b.type === 'town_center').length !== 8) { bad++; console.log(`  missing TC: nations seed=${seed} size=${mapSize}`); continue; }
    for (const p of gm.players) {
      const tc = gm.buildings.find(b => b.owner === p.id && b.type === 'town_center');
      if (!tc) { bad++; break; }
      const lon = EUROPE_BOUNDS.lonMin + (tc.x / (gm.w * TS)) * (EUROPE_BOUNDS.lonMax - EUROPE_BOUNDS.lonMin);
      const lat = EUROPE_BOUNDS.latMax - (tc.y / (gm.h * TS)) * (EUROPE_BOUNDS.latMax - EUROPE_BOUNDS.latMin);
      if (europeCountryAt(lon, lat) !== p.id) displaced++;
      const cx = tc.x / TS, cy = tc.y / TS;
      const near = (kind, r) => gm.resources.filter(res => !res.dead && res.rtype === kind && Math.hypot(res.x / TS - cx, res.y / TS - cy) <= r).length;
      if (near('tree', 16) < 15 || near('gold', 14) < 3 || near('stone', 14) < 2 || near('berries', 12) < 2) { bad++; console.log(`  poor start: nations seed=${seed} size=${mapSize} p${p.id}`); break; }
    }
  }
  check(`mapgen europe_nations: every kingdom has its Town Center and basic resources (${cases} maps, 8 players)`, bad === 0, `bad=${bad}`);
  check('mapgen europe_nations: each capital stands inside its own kingdom', displaced === 0, `displaced=${displaced}`);
  // Short AI match: all eight rulers start and play with no errors.
  const gn = new Game({ seed: 11, mapType: 'europe_nations', mapSize: 88, gameSpeed: 1, victory: ['conquest'], startResources: 200, startingVillagers: 3, startingScout: true, fog: true,
    players: Array.from({ length: 8 }, (_, i) => ({ name: 'P' + i, civ: ['edenmoor', 'aurelia', 'luminar', 'kaldmark', 'grimhold', 'ravengard', 'thalassara', 'valdoria'][i], team: i % 2, isAI: true, difficulty: 'normal', personality: 'balanced' })) });
  initAllAI(gn);
  step(gn, 180, true);
  const aiErr = gn.players.reduce((s, p) => s + ((gn.aiStates[p.id] && gn.aiStates[p.id].errors) || 0), 0);
  const allAlive = gn.players.every(p => gn.buildings.some(b => b.owner === p.id && b.type === 'town_center'));
  check('nations: eight AI rulers play for 3 minutes with no errors and keep their capitals', aiErr === 0 && allAlive, `errors=${aiErr}, towns=${allAlive}`);
}

// ---------- Test 6d: Europe — Nations borders — armies cannot enter a realm they are at peace with
{
  const mkCfg = (mapType, seed = 11, mapSize = 88) => ({ seed, mapType, mapSize, gameSpeed: 1, victory: ['conquest'], startResources: 200, startingVillagers: 3, startingScout: true, fog: false,
    players: Array.from({ length: 8 }, (_, i) => ({ name: 'P' + i, civ: 'kaldmark', team: i, isAI: i > 0, difficulty: 'normal', personality: 'balanced' })) });
  const gb = new Game(mkCfg('europe_nations'));
  initAllAI(gb);
  check('borders: kingdoms start at peace on Europe — Nations', gb.getRel(0, 1) === 'peace' && gb.getRel(1, 2) === 'peace');
  check('borders: other maps keep the old start (everyone at war)', g.getRel(0, 1) === 'war' && g.nationAt === null);
  check('borders: nation tile grid exists on Europe — Nations', !!gb.nationAt && gb.nationAt.length === gb.w * gb.h);
  const myTCb = gb.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  const tc1b = gb.buildings.find(b => b.owner === 1 && b.type === 'town_center');
  const t1x = Math.floor(tc1b.x / TS), t1y = Math.floor(tc1b.y / TS);
  const t0x = Math.floor(myTCb.x / TS), t0y = Math.floor(myTCb.y / TS);
  check('borders: another kingdom is closed at peace and home land is open', gb.tileClosedTo(0, t1x, t1y) && !gb.tileClosedTo(0, t0x, t0y));
  const freeIn = (owner, tc) => {
    const cx = Math.floor(tc.x / TS), cy = Math.floor(tc.y / TS);
    for (let r = 0; r <= 14; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= gb.w || y >= gb.h) continue;
      const i = y * gb.w + x;
      if (gb.nationAt[i] === owner && gb.costLand[i] > 0) return { x, y };
    }
    return null;
  };
  const f0 = freeIn(0, myTCb), f1 = freeIn(1, tc1b);
  const costB = gb.landCostFor(0);
  check('borders: path cost is 0 in a peaceful realm and stays open at home', !!f0 && !!f1 && costB[f1.y * gb.w + f1.x] === 0 && costB[f0.y * gb.w + f0.x] > 0);
  let neutral = null;
  for (let ty = 4; ty < gb.h - 4 && !neutral; ty++) for (let tx = 4; tx < gb.w - 4; tx++) { const i = ty * gb.w + tx; if (gb.nationAt[i] === 255 && gb.costLand[i] > 0) { neutral = { tx, ty }; break; } }
  check('borders: neutral land outside the kingdoms is open', !!neutral && !gb.tileClosedTo(0, neutral.tx, neutral.ty), neutral ? `at ${neutral.tx},${neutral.ty}` : 'none');
  const myVillB = gb.units.find(u => u.owner === 0 && u.type === 'villager');
  const evBefore = gb.eventSeq;
  const refused = gb.applyOrder(0, [myVillB.id], { type: 'move', x: tc1b.x, y: tc1b.y });
  const refusedMsg = gb.events.some(e => e.id > evBefore && /at peace/.test(e.text));
  check('borders: move order into a peaceful realm is refused with a message', refused === false && refusedMsg);
  const warOk = gb.act(0, { type: 'diplomacy', target: 1, proposal: 'war' });
  check('borders: declaring war opens the border', warOk && gb.getRel(0, 1) === 'war' && !!f1 && !gb.tileClosedTo(0, f1.x, f1.y) && gb.landCostFor(0)[f1.y * gb.w + f1.x] > 0);
  const marchOk = gb.applyOrder(0, [myVillB.id], { type: 'move', x: tc1b.x, y: tc1b.y });
  check('borders: move order into the enemy realm is accepted after the declaration', marchOk === true);
  gb.setRel(0, 1, 'peace');
  check('borders: making peace closes the border again', gb.tileClosedTo(0, t1x, t1y));
  gb.act(0, { type: 'diplomacy', target: 2, proposal: 'war' });
  const saveB = JSON.parse(JSON.stringify(gb.serialize()));
  const g2n = new Game(mkCfg('europe_nations'), saveB);
  check('borders: save/load keeps the kingdom grid and relations', !!g2n.nationAt && g2n.getRel(0, 1) === 'peace' && g2n.getRel(0, 2) === 'war' && g2n.tileClosedTo(0, t1x, t1y));
  // AI rulers: they declare war on their own, fight, and never enter a realm they are at peace with.
  const gw = new Game({ ...mkCfg('europe_nations', 7, 64), fog: true });
  initAllAI(gw);
  step(gw, 420, true);
  let warPairs = 0, violations = 0;
  for (let i = 0; i < gw.players.length; i++) for (let j = i + 1; j < gw.players.length; j++) if (gw.getRel(i, j) === 'war') warPairs++;
  for (const u of gw.units) {
    if (u.isShip || u.garrison || u.dead || u.owner == null || u.owner >= gw.players.length) continue;
    if (gw.tileClosedTo(u.owner, Math.floor(u.x / TS), Math.floor(u.y / TS))) violations++;
  }
  const errW = gw.players.reduce((s, p) => s + ((gw.aiStates[p.id] && gw.aiStates[p.id].errors) || 0), 0);
  const gatheredW = gw.players.map(p => Math.round(p.stats.gatheredTotal));
  check('borders: AI rulers declare war on their own within 7 minutes', warPairs > 0, `war pairs=${warPairs}, gathered=${gatheredW.join('/')}`);
  check('borders: AI units never stand in a realm they are at peace with', violations === 0, `violations=${violations}`);
  check('borders: 8-AI nations run with 0 AI errors', errW === 0, `errors=${errW}`);
}

// ---------- Test 6e: roads — completed buildings link by dirt roads and land units move faster on them
{
  const rCfg = { ...cfg, seed: 77, mapType: 'continental', fog: false, players: [{ name: 'Roads', civ: 'edenmoor', team: 0, isAI: false }, { name: 'Idle', civ: 'grimhold', team: 1, isAI: false }] };
  const gr = new Game(rCfg);
  const tc = gr.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  const st = gr.findBuildSpot(0, 'storehouse', tc.bx, tc.by, 10);
  const b2 = gr.placeBuilding(0, 'storehouse', st.bx, st.by, { free: true, complete: true });
  gr.refreshRoads();
  const nRoads = (game) => game.roadAt ? game.roadAt.reduce((s, v) => s + v, 0) : 0;
  check('roads: two completed buildings create road tiles between them', !!b2 && nRoads(gr) > 0, `tiles=${nRoads(gr)}`);
  const savR = JSON.parse(JSON.stringify(gr.serialize()));
  const gr2 = new Game(rCfg, savR);
  gr2.refreshRoads();
  check('roads: roads are rebuilt from the buildings after save/load', nRoads(gr2) === nRoads(gr), `rebuilt=${nRoads(gr2)}`);
  // speed test: a free land corridor of 9 tiles, a villager walks 0.5 s with and without a road under it
  const w = gr.w;
  let run = null;
  for (let r = 2; r <= 9 && !run; r++) for (let dy = -r; dy <= r && !run; dy++) for (let dx = -12; dx <= 0 && !run; dx++) {
    const y = tc.by + dy, x0 = tc.bx + dx;
    if (y < 1 || y >= gr.h - 1 || x0 < 1 || x0 + 8 >= w - 1) continue;
    let ok = true;
    for (let k = 0; k < 9; k++) if (gr.costLand[y * w + x0 + k] <= 0) { ok = false; break; }
    if (ok) run = { x: x0, y };
  }
  const vil = gr.units.find(u => u.owner === 0 && u.type === 'villager');
  const trial = (withRoad) => {
    gr.roadAt.fill(0);
    if (withRoad) for (let k = 0; k <= 8; k++) gr.roadAt[run.y * w + run.x + k] = 1;
    const u = gr.units.find(x => x.id === vil.id);
    u.x = (run.x + 0.5) * TS; u.y = (run.y + 0.5) * TS; u.path = []; u.pathIdx = 0; u.pathPending = false; u.order = { type: 'idle' }; u.targetId = 0; u.working = false;
    const ok = gr.applyOrder(0, [u.id], { type: 'move', x: (run.x + 8 + 0.5) * TS, y: (run.y + 0.5) * TS });
    step(gr, 0.5, false);
    return ok ? u.x - (run.x + 0.5) * TS : -1;
  };
  const dRoad = run ? trial(true) : -1, dPlain = run ? trial(false) : -1;
  const ratio = dPlain > 0 ? dRoad / dPlain : 0;
  check('roads: a land unit moves faster on a road tile', dRoad > 0 && dPlain > 0 && ratio > 1.08 && ratio < 1.25, `road=${dRoad.toFixed(1)} plain=${dPlain.toFixed(1)} ratio=${ratio.toFixed(2)} (expected ${BALANCE.roadSpeed})`);
}

// ---------- Test 5: market, research & age advance for human
const g4 = new Game({ ...cfg, seed: 99, players: [{ name: 'Tester', civ: 'aurelia', team: 0, isAI: false }, { name: 'Idle', civ: 'grimhold', team: 1, isAI: false }] });
g4.players[0].resources = { food: 3000, wood: 3000, gold: 3000, stone: 3000 };
const mkSpot = g4.findBuildSpot(0, 'market', Math.floor(g4.players[0].startX / TS), Math.floor(g4.players[0].startY / TS), 8);
const mk = g4.act(0, { type: 'place', btype: 'market', tx: mkSpot.bx, ty: mkSpot.by, builders: [] });
step(g4, 40, false);
check('market: built', g4.byId.get(mk)?.done);
const goldBefore = g4.players[0].resources.gold;
check('market: sell food', g4.act(0, { type: 'trade', res: 'food', dir: 'sell', amount: 100 }));
check('market: gold increased', g4.players[0].resources.gold > goldBefore);
const tc4 = g4.buildings.find(b => b.owner === 0 && b.type === 'town_center');
check('age: advance started', !!g4.act(0, { type: 'age', building: tc4.id }));
step(g4, 40, false);
check('age: advanced to Age II', g4.players[0].age === 1);
const tc4b = g4.byId.get(tc4.id);
const techOk = g4.act(0, { type: 'research', building: tc4b.id, tech: 'masonry' });
check('research: masonry started', !!techOk);
step(g4, 35, false);
check('research: masonry done', g4.players[0].researched.includes('masonry'));
check('research: effect applied', g4.players[0].bonus.buildingHp > 1.1, `buildingHp=${g4.players[0].bonus.buildingHp.toFixed(2)}`);

// ---------- Test 7: naval warfare — docks, transports, loading, escorts, landings, fog, save/load, commands
{
  const baseCfg = (mapType, seed, over = {}) => ({
    seed, mapType, mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 600, startingVillagers: 3, startingScout: true, fog: true,
    players: [
      { name: 'A', civ: 'kaldmark', team: 0, isAI: false, difficulty: 'normal', personality: 'balanced' },
      { name: 'B', civ: 'valdoria', team: 1, isAI: false, difficulty: 'normal', personality: 'balanced' },
    ], ...over,
  });
  const gn = new Game(baseCfg('islands', 777));
  initAllAI(gn);
  const tcA = gn.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  const tcB = gn.buildings.find(b => b.owner === 1 && b.type === 'town_center');
  const geoA = navalGeo(gn, 0, tcA);
  const geoB = navalGeo(gn, 1, tcB);
  check('naval pathfinding: islands have no land route between the two bases', !isLandReachable(gn, 0, geoA, tcB.x, tcB.y, 3) && !isLandReachable(gn, 1, geoB, tcA.x, tcA.y, 3));
  const coast = coastApproach(gn, 0, geoA, tcB.x, tcB.y, 14);
  check('naval pathfinding: open sea reaches the enemy coast', !!coast && gn.costShip[coast.ty * gn.w + coast.tx] > 0 && geoA.water[coast.ty * gn.w + coast.tx] === 1, coast ? `tile=${coast.tx},${coast.ty}` : 'no coast');
  const dockSite = findDockSite(gn, 0, tcA, geoA);
  check('dock: a coastal site next to the base is found', !!dockSite, dockSite ? `tile=${dockSite.bx},${dockSite.by}` : 'none');

  // dock construction and transport production through ordinary player commands
  gn.players[0].resources = { food: 2000, wood: 2000, gold: 1000, stone: 600 };
  gn.players[0].age = 1; // Age II unlocks transport ships and warships
  const vilIds = gn.units.filter(u => u.owner === 0 && u.type === 'villager').map(u => u.id);
  const dockId = gn.act(0, { type: 'place', btype: 'dock', tx: dockSite.bx, ty: dockSite.by, builders: vilIds });
  check('dock: site placed at the coastal site', typeof dockId === 'number' && !!gn.byId.get(dockId));
  step(gn, 45, false);
  const dock = gn.byId.get(dockId);
  check('dock: construction completes', !!(dock && dock.done), dock ? `progress=${dock.progress.toFixed(2)}` : 'missing');
  const nUnits0 = gn.units.filter(u => u.owner === 0).length;
  const trOk = gn.act(0, { type: 'train', building: dockId, unit: 'transport_ship' });
  check('transport: production queued at the dock', trOk === true);
  step(gn, 25, false);
  const transport = gn.units.find(u => u.owner === 0 && u.type === 'transport_ship');
  check('transport: dock produces the ship', !!transport && gn.units.filter(u => u.owner === 0).length > nUnits0, transport ? `at ${Math.round(transport.x)},${Math.round(transport.y)}` : 'none');
  const wOnShip = transport ? Math.floor(transport.y / TS) * gn.w + Math.floor(transport.x / TS) : -1;
  check('transport: capacity is 10, starts empty and sits on open water', !!transport && UNITS.transport_ship.capacity === 10 && transport.cargo.length === 0 && gn.costShip[wOnShip] > 0 && geoA.water[wOnShip] === 1);

  // load a squad next to the ship: 11 soldiers compete for 10 places
  const spots = findMusterSpots(gn, 0, geoA, tcA, null, 6);
  let moor = null, beach = null;
  for (const sp of spots) {
    for (let dy = -1; dy <= 1 && !beach; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const lx = sp.tx + dx, ly = sp.ty + dy;
      if (lx < 0 || ly < 0 || lx >= gn.w || ly >= gn.h) continue;
      const li = ly * gn.w + lx;
      if (gn.costLand[li] > 0 && !gn.gateOwner[li] && geoA.land[li]) { beach = { tx: lx, ty: ly }; moor = sp; break; }
    }
    if (beach) break;
  }
  check('transport: a mooring spot next to our shore exists', !!moor && !!beach);
  transport.x = moor.x; transport.y = moor.y; transport.path = []; transport.pathIdx = 0; transport.order = { type: 'idle' };
  const squad = [];
  for (let k = 0; k < 11; k++) {
    const u = gn.addUnit('swordsman', 0, (beach.tx + 0.5) * TS, (beach.ty + 0.5) * TS);
    squad.push(u);
  }
  check('transport: foreign player cannot load our ship', gn.applyOrder(1, [squad[0].id], { type: 'load', targetId: transport.id }) === false);
  const loadOk = gn.act(0, { type: 'order', units: squad.map(u => u.id), order: { type: 'load', targetId: transport.id } });
  check('transport: load order accepted through g.act', loadOk === true);
  step(gn, 2, false);
  const aboard = transport.cargo.map(id => gn.byId.get(id)).filter(Boolean);
  const left = squad.filter(u => !gn.byId.get(u.id).garrison);
  check('transport: capacity 10 is respected — 10 of 11 soldiers board, 1 stays ashore', transport.cargo.length === 10 && left.length === 1, `cargo=${transport.cargo.length}, ashore=${left.length}`);
  check('transport: every passenger belongs to the ship owner and points to the ship', aboard.length === 10 && aboard.every(u => u.owner === 0 && u.garrison === transport.id && gn.byId.get(transport.id).cargo.includes(u.id)));

  // save / load with units aboard, then unload through the command path (multiplayer compatibility)
  const snapN = JSON.parse(JSON.stringify(gn.serialize()));
  const gl = new Game(baseCfg('islands', 777), snapN);
  const sh2 = gl.byId.get(transport.id);
  const cargoOk = !!sh2 && sh2.cargo.length === 10 && sh2.cargo.every(id => { const cu = gl.byId.get(id); return cu && cu.owner === 0 && cu.garrison === sh2.id; });
  check('save/load: transport keeps its 10 passengers after loading a save', cargoOk);
  const extra = gl.byId.get(left[0].id);
  if (extra) gl.applyOrder(0, [extra.id], { type: 'stop' });
  const unloadOk = gl.act(0, { type: 'order', units: [sh2.id], order: { type: 'unload' } });
  check('save/load: unload order accepted after loading', unloadOk === true);
  step(gl, 4, false);
  const landed = gl.units.filter(u => u.owner === 0 && u.type === 'swordsman' && gl.byId.get(u.id));
  check('unload: all 10 passengers leave the ship and stand on land', sh2.cargo.length === 0 && landed.length === 11 && landed.every(u => !u.garrison && gl.costLand[Math.floor(u.y / TS) * gl.w + Math.floor(u.x / TS)] > 0), `cargo=${sh2.cargo.length}, onLand=${landed.length}`);

  // ship destruction with cargo: passengers are removed cleanly and population is freed
  const gnShip = gn.byId.get(transport.id);
  const popBefore = gn.players[0].popUsed;
  const ownedBefore = gn.units.filter(u => u.owner === 0).length;
  gn.removeUnit(gnShip, {});
  check('ship loss: destroyed transport takes its cargo with it (no orphaned soldiers)', !gn.byId.get(transport.id) && gn.units.filter(u => u.garrison === transport.id).length === 0 && gn.units.filter(u => u.owner === 0).length === ownedBefore - 11, `units ${ownedBefore} -> ${gn.units.filter(u => u.owner === 0).length}`);
  check('ship loss: population of ship and cargo is freed', gn.players[0].popUsed === popBefore - (UNITS.transport_ship.pop + 10 * UNITS.swordsman.pop), `pop ${popBefore} -> ${gn.players[0].popUsed}`);
}

// ---------- Test 7b: escorts, threat evaluation, fog-limited landing choice, personalities and difficulty
{
  const eCfg = (over = {}) => ({
    seed: 777, mapType: 'islands', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 600, startingVillagers: 3, startingScout: true, fog: true,
    players: [
      { name: 'A', civ: 'kaldmark', team: 0, isAI: true, difficulty: 'normal', personality: 'balanced' },
      { name: 'B', civ: 'valdoria', team: 1, isAI: true, difficulty: 'normal', personality: 'balanced' },
    ], ...over,
  });
  // threat evaluation on open water
  const ge = new Game(eCfg({ fog: false, players: eCfg().players.map(p => ({ ...p, isAI: false })) }));
  initAllAI(ge);
  const tc0 = ge.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  const geoE = navalGeo(ge, 0, tc0);
  const moor = findMusterSpots(ge, 0, geoE, tc0, null, 1)[0];
  const mx = moor.x, my = moor.y;
  const tr = ge.addUnit('transport_ship', 0, mx, my);
  const friend1 = ge.addUnit('warship', 0, mx + 60, my);
  const foe = [ge.addUnit('warship', 1, mx + 130, my), ge.addUnit('warship', 1, mx + 130, my + 50), ge.addUnit('warship', 1, mx + 130, my - 50)];
  const profB = navalProfile(PERSONALITIES.balanced, DIFFICULTY.normal);
  const thWeak = evalNavalThreat(ge, 0, [tr], [friend1], profB);
  check('escort: a lone transport facing three warships is outmatched', thWeak.enemyNear === true && thWeak.outmatched === true && thWeak.engage === false, `enemyPow=${thWeak.enemyPow.toFixed(1)}, ourPow=${thWeak.ourPow.toFixed(1)}`);
  friend1.dead = true; ge.units.splice(ge.units.indexOf(friend1), 1);
  const escorts = [];
  for (let k = 0; k < 4; k++) escorts.push(ge.addUnit('warship', 0, mx - 40, my + (k - 1.5) * 45));
  const thStrong = evalNavalThreat(ge, 0, [tr], escorts, profB);
  check('escort: a strong escort engages the enemy fleet', thStrong.outmatched === false && thStrong.engage === true && thStrong.engageId > 0, `enemyPow=${thStrong.enemyPow.toFixed(1)}, ourPow=${thStrong.ourPow.toFixed(1)}`);
  for (const f of foe) { f.dead = true; ge.units.splice(ge.units.indexOf(f), 1); }
  const thCalm = evalNavalThreat(ge, 0, [tr], escorts, profB);
  check('escort: no needless fight when no enemy fleet is near', thCalm.enemyNear === false && thCalm.outmatched === false && thCalm.engage === false);

  // fog-limited intelligence and landing choice
  const gf = new Game(eCfg({ startResources: 200 }));
  const t0f = gf.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  const t1f = gf.buildings.find(b => b.owner === 1 && b.type === 'town_center');
  const g0f = navalGeo(gf, 0, t0f);
  const p0 = gf.players[0];
  for (let k = 0; k < 5; k++) { const sp = gf.findFreeSpotNear(t0f.x + 50 + k * 6, t0f.y + 70, false); gf.addUnit('villager', 0, sp.x, sp.y); }
  const st0 = { known: {}, seenBld: {} };
  const plan0 = analyzeNaval(gf, 0, st0, p0, PERSONALITIES.balanced, DIFFICULTY.normal, t0f);
  check('naval strategy: islands AI sees the enemy across the water and wants a dock', plan0.acrossWater === true && !!plan0.target && plan0.target.pid === 1 && plan0.wantDock === true && plan0.needDock === true, `target=${plan0.target ? plan0.target.pid : 'none'} wantDock=${plan0.wantDock} dock=${plan0.needDock}`);
  check('naval strategy: land route to the target is rejected', !isLandReachable(gf, 0, g0f, plan0.target.x, plan0.target.y, 3));
  const seenB = Object.values(st0.seenBld || {});
  const leaked = seenB.filter(e => { const b = gf.byId.get(e.id); return b && gf.fog[0][Math.floor(b.y / TS) * gf.w + Math.floor(b.x / TS)] === 0; });
  check('fog: AI memory holds no enemy building in unexplored ground', leaked.length === 0, `known=${seenB.length}, leaked=${leaked.length}`);
  check('fog: far enemy base is not yet scouted (target uses the public start position)', !gf.isExploredPx(0, t1f.x, t1f.y) && (plan0.target.id === 0 || gf.isExploredPx(0, plan0.target.x, plan0.target.y)));
  const noSpot = findLandingSpot(gf, 0, st0, g0f, t1f.x, t1f.y, {});
  check('landing: no landing site is picked on an unexplored coast', noSpot === null);
  // scout the enemy shore: reveal the fog around the enemy town centre
  const cx1 = Math.floor(t1f.x / TS), cy1 = Math.floor(t1f.y / TS);
  for (let dy = -13; dy <= 13; dy++) for (let dx = -13; dx <= 13; dx++) {
    if (dx * dx + dy * dy > 13 * 13) continue;
    const fx = cx1 + dx, fy = cy1 + dy;
    if (fx >= 0 && fy >= 0 && fx < gf.w && fy < gf.h) gf.fog[0][fy * gf.w + fx] = 1;
  }
  const spot = findLandingSpot(gf, 0, st0, g0f, t1f.x, t1f.y, { pers: PERSONALITIES.balanced });
  const lm = targetLandmass(gf, t1f.x, t1f.y);
  check('landing: a beachhead is chosen on the enemy land mass in explored ground', !!spot && !!lm && !!lm.mask[Math.floor(spot.y / TS) * gf.w + Math.floor(spot.x / TS)] && gf.fog[0][Math.floor(spot.y / TS) * gf.w + Math.floor(spot.x / TS)] > 0 && gf.costLand[Math.floor(spot.y / TS) * gf.w + Math.floor(spot.x / TS)] > 0 && gf.costShip[Math.floor(spot.parkY / TS) * gf.w + Math.floor(spot.parkX / TS)] > 0, spot ? `beach=${spot.tx},${spot.ty} score=${spot.score.toFixed(1)}` : 'none');
  check('landing: the site has a parking water tile in reachable open sea', !!spot && g0f.water[Math.floor(spot.parkY / TS) * gf.w + Math.floor(spot.parkX / TS)] === 1);

  // personalities and difficulty change fleet planning, never resources
  const pA = navalProfile(PERSONALITIES.aggressive, DIFFICULTY.normal);
  const pD = navalProfile(PERSONALITIES.defensive, DIFFICULTY.normal);
  const pE = navalProfile(PERSONALITIES.economic, DIFFICULTY.normal);
  const pX = navalProfile(PERSONALITIES.expansionist, DIFFICULTY.normal);
  check('personalities: aggressive raids earlier with fewer escorts than defensive', pA.prepVill < pD.prepVill && pA.waveMul < pD.waveMul && pA.escortRatio < pD.escortRatio && pA.retreatRatio > pD.retreatRatio);
  check('personalities: economic prepares a bigger economy before sailing, expansionist is fastest to expand', pE.prepVill > navalProfile(PERSONALITIES.balanced, DIFFICULTY.normal).prepVill && pX.prepVill < navalProfile(PERSONALITIES.balanced, DIFFICULTY.normal).prepVill && pX.escortRatio < 1);
  const capOld = p0.popCap; p0.popCap = 60;
  const planA = analyzeNaval(gf, 0, st0, p0, PERSONALITIES.aggressive, DIFFICULTY.normal, t0f);
  const planD = analyzeNaval(gf, 0, st0, p0, PERSONALITIES.defensive, DIFFICULTY.normal, t0f);
  check('personalities: aggressive plans a smaller, lighter wave than defensive for the same island', planA.waveSize < planD.waveSize && planA.escortsWanted <= planD.escortsWanted, `aggressive=${planA.waveSize}/${planA.escortsWanted} defensive=${planD.waveSize}/${planD.escortsWanted}`);
  const planEasy = analyzeNaval(gf, 0, st0, p0, PERSONALITIES.balanced, DIFFICULTY.easy, t0f);
  const planExpert = analyzeNaval(gf, 0, st0, p0, PERSONALITIES.balanced, DIFFICULTY.expert, t0f);
  p0.popCap = capOld;
  const dEasy = navalProfile(PERSONALITIES.balanced, DIFFICULTY.easy), dExpert = navalProfile(PERSONALITIES.balanced, DIFFICULTY.expert);
  check('difficulty: expert plans a heavier fleet and reacts faster than easy', (planExpert.waveSize > planEasy.waveSize || planExpert.escortsWanted > planEasy.escortsWanted) && dExpert.reaction > dEasy.reaction && dExpert.orderEvery < dEasy.orderEvery, `easy=${planEasy.waveSize}/${planEasy.escortsWanted} expert=${planExpert.waveSize}/${planExpert.escortsWanted}`);
  const freeRes = Object.values(DIFFICULTY).some(d => Object.keys(d).some(k => /^(resources?|bonus|free|gift)/i.test(k)));
  const gStart = new Game(eCfg({ players: [
    { name: 'A', civ: 'kaldmark', team: 0, isAI: true, difficulty: 'expert', personality: 'balanced' },
    { name: 'B', civ: 'valdoria', team: 1, isAI: true, difficulty: 'easy', personality: 'balanced' },
  ] }));
  const startSame = ['food', 'wood', 'gold', 'stone'].every(r => gStart.players[0].resources[r] === gStart.players[1].resources[r] && gStart.players[0].resources[r] === (r === 'food' || r === 'wood' ? 600 : 300));
  check('difficulty: no free resources — easy and expert both start with the same set resources', !freeRes && startSame, `expert=${JSON.stringify(gStart.players[0].resources)} easy=${JSON.stringify(gStart.players[1].resources)}`);
}

// ---------- Test 8: seeded AI-vs-AI matches on Islands and Archipelago reach conquest by sea
const NAVAL_MATCHES = [
  { seed: 777, mapType: 'islands', dA: 'hard', pA: 'aggressive', dB: 'normal', pB: 'defensive' },
  { seed: 2026, mapType: 'islands', dA: 'normal', pA: 'expansionist', dB: 'normal', pB: 'economic' },
  { seed: 777, mapType: 'archipelago', dA: 'normal', pA: 'balanced', dB: 'normal', pB: 'balanced' },
  { seed: 1234, mapType: 'archipelago', dA: 'normal', pA: 'balanced', dB: 'normal', pB: 'balanced' },
];
{
  const landSet = (g, pid) => {
    const tc = g.buildings.find(b => b.owner === pid && b.type === 'town_center');
    const w = g.w, h = g.h;
    const out = new Uint8Array(w * h);
    if (!tc) return out;
    const st = g.paths.nearestPassable(g.costLand, g.gateOwner, pid, Math.floor(tc.x / TS), Math.floor(tc.y / TS), 6);
    if (!st) return out;
    const q = [st.y * w + st.x]; out[q[0]] = 1;
    for (let qi = 0; qi < q.length; qi++) {
      const c = q[qi], cx = c % w, cy = (c / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if (out[ni] || g.costLand[ni] <= 0) continue;
        out[ni] = 1; q.push(ni);
      }
    }
    return out;
  };
  for (const m of NAVAL_MATCHES) {
    const t0 = Date.now();
    const gm = new Game({
      seed: m.seed, mapType: m.mapType, mapSize: 64, gameSpeed: 1, victory: ['conquest', 'wonder', 'relic'], startResources: 200,
      startingVillagers: 3, startingScout: true, fog: true,
      players: [
        { name: 'AI A', civ: 'kaldmark', team: 0, isAI: true, difficulty: m.dA, personality: m.pA },
        { name: 'AI B', civ: 'valdoria', team: 1, isAI: true, difficulty: m.dB, personality: m.pB },
      ],
    });
    initAllAI(gm);
    let simSeconds = 0, bothAge2 = false;
    const seenDock = [false, false], landingOnEnemy = [false, false], firstLand = [0, 0];
    const landWaves = [0, 0], landWrong = [0, 0];
    const prevLand = [0, 0];
    for (let i = 0; i < 45 * 60 * 30 && !gm.finished; i++) {
      updateAI(gm, 0, DT); updateAI(gm, 1, DT); updateGame(gm, DT); simSeconds += DT;
      if (!bothAge2 && gm.players.every(p => p.age >= 1)) bothAge2 = true;
      if ((i & 15) === 0) {
        for (const b of gm.buildings) if (b.type === 'dock' && b.done && b.owner < 2) seenDock[b.owner] = true;
        for (const pid of [0, 1]) {
          const st = gm.aiStates[pid] && gm.aiStates[pid].naval;
          const lands = (st && st.stats && st.stats.landings) || 0;
          if (lands > prevLand[pid]) {
            prevLand[pid] = lands;
            if (!firstLand[pid]) firstLand[pid] = gm.time;
            const enemy = 1 - pid;
            const es = landSet(gm, enemy);
            if (st.assault && st.assault.ids) {
              for (const id of st.assault.ids) {
                const u = gm.byId.get(id);
                if (u && es[Math.floor(u.y / TS) * gm.w + Math.floor(u.x / TS)]) { landingOnEnemy[pid] = true; break; }
              }
              // regression: a wave that has come ashore must stand on the enemy home island only, never on a
              // stray islet across a channel (unloaded troops then stand still and the wave is lost)
              let ashore = 0, wrongShore = 0;
              for (const id of st.assault.ids) {
                const u = gm.byId.get(id);
                if (!u || u.garrison) continue;
                ashore++;
                if (!es[Math.floor(u.y / TS) * gm.w + Math.floor(u.x / TS)]) wrongShore++;
              }
              if (ashore) { landWaves[pid]++; if (wrongShore) landWrong[pid]++; }
            }
          }
        }
      }
    }
    const elapsed = (Date.now() - t0) / 1000;
    const errs = gm.players.reduce((n, p) => n + (p.isAI ? (gm.aiStates[p.id]?.errors || 0) : 0), 0);
    const sts = gm.players.map(p => (gm.aiStates[p.id]?.naval?.stats) || {});
    const tag = `AI vs AI #${m.seed} ${m.pA} vs ${m.pB} (${m.mapType})`;
    console.log(`${tag}: ${simSeconds.toFixed(0)}s simulated in ${elapsed.toFixed(2)}s real; winner=${gm.winner ? 'P' + gm.winner.pid + ' ' + gm.winner.reason : 'none'}; invasions=${sts.map(s => s.invasions || 0).join('/')} landings=${sts.map(s => s.landings || 0).join('/')} lostTransports=${sts.map(s => s.lostTransports || 0).join('/')} fails=${sts.map(s => s.fails || 0).join('/')}`);
    const winPid = gm.winner ? gm.winner.pid : -1;
    check(`${tag}: ends in conquest by a naval invasion`, !!gm.finished && !!gm.winner && gm.winner.reason === 'conquest', gm.finished ? `${Math.round(gm.time)}s, winner=P${winPid} ${gm.winner.reason}` : `timeout at ${Math.round(gm.time)}s`);
    check(`${tag}: no AI errors`, errs === 0, `errors=${errs}`);
    check(`${tag}: both sides reached Age II and built a dock`, bothAge2 && seenDock[0] && seenDock[1], `age2=${bothAge2}, docks=${seenDock.join('/')}`);
    check(`${tag}: both sides launched invasions and the winner landed on the enemy island`, (sts[0].invasions || 0) > 0 && (sts[1].invasions || 0) > 0 && winPid >= 0 && (sts[winPid].landings || 0) > 0 && landingOnEnemy[winPid], `landingOnEnemy=${landingOnEnemy.join('/')}, firstLand=${firstLand.map(t => Math.round(t)).join('/')}s`);
    check(`${tag}: every landed wave goes ashore on the enemy island`, landWaves[winPid] > 0 && landWrong[0] + landWrong[1] === 0, `waves=${landWaves.join('/')}, wrongShore=${landWrong.join('/')}`);
    // fleet bookkeeping invariant: every passenger belongs to a live ship of its owner and every cargo slot points back
    let cargoBad = 0;
    for (const u of gm.units) {
      if (u.garrison) {
        const sh = gm.byId.get(u.garrison);
        if (!sh || sh.dead || sh.owner !== u.owner || !sh.cargo.includes(u.id)) cargoBad++;
      }
      if (u.cargo && u.cargo.length) {
        for (const id of u.cargo) { const cu = gm.byId.get(id); if (!cu || cu.dead || cu.garrison !== u.id || cu.owner !== u.owner) cargoBad++; }
      }
    }
    check(`${tag}: ship cargo and passengers stay consistent (including after ship losses)`, cargoBad === 0, `bad=${cargoBad}`);
  }
}

// ---------- Test 9: a wave whose target is wiped out mid-voyage retargets the next enemy instead of stalling (3 rulers)
{
  const gm = new Game({
    seed: 777, mapType: 'islands', mapSize: 64, gameSpeed: 1, victory: ['conquest', 'wonder', 'relic'], startResources: 200,
    startingVillagers: 3, startingScout: true, fog: true,
    players: [
      { name: 'A', civ: 'kaldmark', team: 0, isAI: true, difficulty: 'normal', personality: 'balanced' },
      { name: 'B', civ: 'valdoria', team: 1, isAI: true, difficulty: 'normal', personality: 'balanced' },
      { name: 'C', civ: 'aurelia', team: 2, isAI: true, difficulty: 'normal', personality: 'balanced' },
    ],
  });
  initAllAI(gm);
  let pidDef = -1, victim = -1;
  for (let i = 0; i < 20 * 60 * 30 && !gm.finished && pidDef < 0; i++) {
    updateAI(gm, 0, DT); updateAI(gm, 1, DT); updateAI(gm, 2, DT); updateGame(gm, DT);
    for (const pid of [0, 1, 2]) {
      const nv = gm.aiStates[pid] && gm.aiStates[pid].naval;
      if (!nv || !nv.inv) continue;
      if (nv.inv.stage === 'sail' && nv.targetPid >= 0 && nv.targetPid !== pid && !gm.players[nv.targetPid].defeated) { pidDef = pid; victim = nv.targetPid; break; }
    }
  }
  check('naval: 3-ruler Islands match launches a sailing wave', pidDef >= 0, pidDef >= 0 ? `P${pidDef} sails against P${victim} at ${Math.round(gm.time)}s` : 'no wave in 20 min');
  if (pidDef >= 0) {
    // wipe the victim out the same way elimination does in sim.js
    const tv = gm.players[victim]; tv.defeated = true; tv.wonderT = 0; tv.relicT = 0;
    gm.diploStamp = (gm.diploStamp || 0) + 1; if (gm.landCostCache) gm.landCostCache.clear();
    for (const r of gm.relics) if (r.holder === victim) { r.holder = null; r.claimT = 0; r.claimPid = null; }
    for (const u of gm.units.slice()) if (u.owner === victim) gm.removeUnit(u, { silent: true });
    for (const b of gm.buildings.slice()) if (b.owner === victim) gm.removeBuilding(b, false, true);
    const st = gm.aiStates[pidDef];
    const lands0 = st.naval.stats.landings || 0;
    let recoveredAt = 0;
    for (let k = 0; k < 180 * 30 && !gm.finished && !recoveredAt; k++) {
      updateAI(gm, 0, DT); updateAI(gm, 1, DT); updateAI(gm, 2, DT); updateGame(gm, DT);
      const nv = st.naval;
      const tgtAlive = nv.targetPid >= 0 && !gm.players[nv.targetPid].defeated;
      if (tgtAlive && nv.targetPid !== victim) recoveredAt = gm.time;
      else if ((nv.stats.landings || 0) > lands0) recoveredAt = gm.time;
    }
    check('naval: after the target is wiped out mid-voyage the wave retargets a living enemy or lands', recoveredAt > 0, recoveredAt ? `recovered at ${Math.round(recoveredAt)}s, target P${gm.aiStates[pidDef].naval.targetPid}` : `stalled: stage=${gm.aiStates[pidDef].naval.inv.stage} target=${gm.aiStates[pidDef].naval.targetPid}`);
  }
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

// Headless simulation smoke test (no DOM). Run: node tools/simtest.mjs
import { Game } from '../src/game.js';
import { updateGame, assignIdleVillagers } from '../src/sim.js';
import { initAllAI, updateAI } from '../src/ai.js';
import { T, TS, UNITS, BUILDINGS, RES_IDS, BALANCE } from '../src/config.js';
import { generateMap, EUROPE_BOUNDS, EUROPE_COUNTRIES, europeCountryAt } from '../src/mapgen.js';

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

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

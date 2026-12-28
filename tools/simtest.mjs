// Headless simulation smoke test (no DOM). Run: node tools/simtest.mjs
import { Game } from '../src/game.js';
import { updateGame, assignIdleVillagers } from '../src/sim.js';
import { initAllAI, updateAI, findVictoryThreat } from '../src/ai.js';
import { T, TS, UNITS, BUILDINGS, RES_IDS, BALANCE, PERSONALITIES, DIFFICULTY, CIVS, TECHS, BALANCE_TEST } from '../src/config.js';
import { generateMap, EUROPE_BOUNDS, EUROPE_COUNTRIES, europeCountryAt } from '../src/mapgen.js';
import { navalGeo, isLandReachable, coastApproach, findDockSite, findMusterSpots, navalProfile, analyzeNaval, evalNavalThreat, findLandingSpot, targetLandmass, pickWarship } from '../src/ainaval.js';
import { buildMatchSpecs, runMatch, analyzeResults, formatReport, pairingRound } from './balance.mjs';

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
// Both seats use the same civilization so the checks measure AI traits and difficulty, not civ bonuses.
// The 96 map gives both sides room to reach Age II before an early rush can end the match.
const AI_MATCHES = [
  { seed: 777, mapType: 'plains', mapSize: 96, dA: 'hard', pA: 'aggressive', dB: 'normal', pB: 'defensive' },
  { seed: 1234, mapType: 'plains', mapSize: 96, dA: 'normal', pA: 'balanced', dB: 'normal', pB: 'balanced' },
];
for (const m of AI_MATCHES) {
  const t0 = Date.now();
  const gm = new Game({
    seed: m.seed, mapType: m.mapType, mapSize: m.mapSize, gameSpeed: 1, victory: ['conquest', 'wonder', 'relic'], startResources: 200,
    startingVillagers: 3, startingScout: true, fog: true,
    players: [
      { name: 'AI A', civ: 'kaldmark', team: 0, isAI: true, difficulty: m.dA, personality: m.pA },
      { name: 'AI B', civ: 'kaldmark', team: 1, isAI: true, difficulty: m.dB, personality: m.pB },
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
    { name: 'B', civ: 'kaldmark', team: 1, isAI: true, difficulty: 'easy', personality: 'balanced' },
  ] }));
  const startSame = ['food', 'wood', 'gold', 'stone'].every(r => gStart.players[0].resources[r] === gStart.players[1].resources[r] && gStart.players[0].resources[r] === (r === 'food' || r === 'wood' ? 600 : 300));
  check('difficulty: no free resources — easy and expert both start with the same set resources', !freeRes && startSame, `expert=${JSON.stringify(gStart.players[0].resources)} easy=${JSON.stringify(gStart.players[1].resources)}`);
}

// ---------- Test 7c: ship move orders — every ship type, clicks on land and unreachable water
{
  const shipCfg = (mapType = 'islands', seed = 777, over = {}) => ({
    seed, mapType, mapSize: mapType === 'lakes' ? 88 : 64, gameSpeed: 1, victory: ['conquest'], startResources: 600,
    startingVillagers: 3, startingScout: true, fog: false,
    players: [
      { name: 'A', civ: 'thalassara', team: 0, isAI: false },
      { name: 'B', civ: 'valdoria', team: 1, isAI: false },
    ], ...over,
  });
  const shipTypes = ['fishing_boat', 'transport_ship', 'warship', 'advanced_warship', 'trade_ship', 'thalassara_reaver'];
  const onShipWater = (g, u) => g.costShip[Math.floor(u.y / TS) * g.w + Math.floor(u.x / TS)] > 0;

  const baseMap = new Game(shipCfg());
  const W = baseMap.w, H = baseMap.h;
  // Largest connected sea, with no corner cutting, for open-water move targets.
  const seaSeen = new Uint8Array(W * H);
  let sea = [];
  for (let i = 0; i < W * H; i++) {
    if (baseMap.costShip[i] <= 0 || seaSeen[i]) continue;
    const q = [i]; seaSeen[i] = 1;
    for (let h = 0; h < q.length; h++) {
      const c = q[h], cx = c % W, cy = (c / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const ni = ny * W + nx;
        if (seaSeen[ni] || baseMap.costShip[ni] <= 0) continue;
        if (dx && dy && (baseMap.costShip[cy * W + nx] <= 0 || baseMap.costShip[ny * W + cx] <= 0)) continue;
        seaSeen[ni] = 1; q.push(ni);
      }
    }
    if (q.length > sea.length) sea = q;
  }
  const openStart = sea[Math.floor(sea.length / 2)];
  const openSx = (openStart % W + 0.5) * TS, openSy = (((openStart / W) | 0) + 0.5) * TS;
  let openDest = null, openBest = 0;
  for (const i of sea) {
    const x = (i % W + 0.5) * TS, y = (((i / W) | 0) + 0.5) * TS, d = Math.hypot(x - openSx, y - openSy);
    if (d > 8 * TS && d < 16 * TS && d > openBest) { openBest = d; openDest = { x, y }; }
  }
  let allMoved = true; const openDetail = [];
  for (const type of shipTypes) {
    const g = new Game(shipCfg()); g.players[0].age = 3; g.players[0].autoAssign = false;
    const u = g.addUnit(type, 0, openSx, openSy);
    const ok = g.act(0, { type: 'order', units: [u.id], order: { type: 'move', x: openDest.x, y: openDest.y, form: 'box' } });
    step(g, 20, false);
    const moved = Math.hypot(u.x - openSx, u.y - openSy);
    const arrived = Math.hypot(u.x - openDest.x, u.y - openDest.y) < TS;
    if (!ok || moved < 5 * TS || !arrived || !onShipWater(g, u) || u.order.type !== 'idle') allMoved = false;
    openDetail.push(`${type}:${Math.round(moved)}px/${u.order.type}`);
  }
  check('ship move: every ship type (fishing, transport, war, advanced war, trade, unique) follows a move order and arrives on open water', allMoved, openDetail.join(', '));

  // A far-inland click must move a ship to the closest water.
  let far = null, farWater = null;
  for (let ty = 7; ty < H - 7 && !far; ty++) {
    for (let tx = 7; tx < W - 7 && !far; tx++) {
      if (baseMap.costLand[ty * W + tx] <= 0) continue;
      let waterNear = false;
      for (let dy = -7; dy <= 7 && !waterNear; dy++) for (let dx = -7; dx <= 7; dx++) {
        if (baseMap.costShip[(ty + dy) * W + tx + dx] > 0) { waterNear = true; break; }
      }
      if (!waterNear) far = { tx, ty };
    }
  }
  let farBest = 1e18;
  for (let i = 0; i < W * H; i++) {
    if (baseMap.costShip[i] <= 0) continue;
    const dx = (i % W) - far.tx, dy = ((i / W) | 0) - far.ty, d = dx * dx + dy * dy;
    if (d < farBest) { farBest = d; farWater = { x: i % W, y: (i / W) | 0 }; }
  }
  // Start a few water tiles away in the same sea, so the move is visible.
  const reach = new Int16Array(W * H).fill(-1);
  const farStartI = farWater.y * W + farWater.x;
  reach[farStartI] = 0; const rq = [farStartI];
  for (let h = 0; h < rq.length; h++) {
    const c = rq[h], cx = c % W, cy = (c / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx;
      if (reach[ni] >= 0 || baseMap.costShip[ni] <= 0) continue;
      reach[ni] = reach[c] + 1; rq.push(ni);
    }
  }
  let shoreStart = null, shoreBest = 99;
  for (let i = 0; i < W * H; i++) {
    if (reach[i] <= 0) continue;
    const d = Math.hypot((i % W) - farWater.x, ((i / W) | 0) - farWater.y);
    const delta = Math.abs(d - 5);
    if (d >= 3.5 && d <= 7 && delta < shoreBest) { shoreBest = delta; shoreStart = { x: i % W, y: (i / W) | 0 }; }
  }
  let inlandOk = true; const inlandDetail = [];
  for (const type of shipTypes) {
    const g = new Game(shipCfg()); g.players[0].age = 3; g.players[0].autoAssign = false;
    const sx = (shoreStart.x + 0.5) * TS, sy = (shoreStart.y + 0.5) * TS;
    const u = g.addUnit(type, 0, sx, sy);
    const ok = g.act(0, { type: 'order', units: [u.id], order: { type: 'move', x: (far.tx + 0.5) * TS, y: (far.ty + 0.5) * TS, form: 'box' } });
    step(g, 25, false);
    const moved = Math.hypot(u.x - sx, u.y - sy);
    if (!ok || moved < 1.5 * TS || !onShipWater(g, u) || u.order.type !== 'idle') inlandOk = false;
    inlandDetail.push(`${type}:${Math.round(moved)}px/${u.order.type}`);
  }
  check('ship move: every ship type moves to water when ordered onto land more than six tiles from the shore', inlandOk, inlandDetail.join(', '));

  // Mixed group click onto land: all ships move and stay on water.
  {
    const g = new Game(shipCfg()); g.players[0].age = 3; g.players[0].autoAssign = false;
    const spots = [{ x: shoreStart.x, y: shoreStart.y }];
    for (let r = 1; r <= 4 && spots.length < 4; r++) for (let dy = -r; dy <= r && spots.length < 4; dy++) for (let dx = -r; dx <= r && spots.length < 4; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const tx = shoreStart.x + dx, ty = shoreStart.y + dy;
      if (tx < 0 || ty < 0 || tx >= W || ty >= H) continue;
      if (baseMap.costShip[ty * W + tx] > 0 && reach[ty * W + tx] >= 0) spots.push({ x: tx, y: ty });
    }
    const groupTypes = ['warship', 'transport_ship', 'fishing_boat', 'trade_ship'];
    const ships = groupTypes.map((type, i) => g.addUnit(type, 0, (spots[i].x + 0.5) * TS, (spots[i].y + 0.5) * TS));
    const before = ships.map(u => ({ x: u.x, y: u.y }));
    const ok = g.act(0, { type: 'order', units: ships.map(u => u.id), order: { type: 'move', x: (far.tx + 0.5) * TS, y: (far.ty + 0.5) * TS, form: 'box' } });
    step(g, 30, false);
    const movedAll = ships.every((u, i) => Math.hypot(u.x - before[i].x, u.y - before[i].y) > 1.5 * TS && onShipWater(g, u) && u.order.type === 'idle');
    check('ship move: a mixed group ordered onto far land moves together and every ship stops on water', ok && movedAll, ships.map((u, i) => `${u.type}:${Math.round(Math.hypot(u.x - before[i].x, u.y - before[i].y))}px/${u.order.type}`).join(', '));
  }

  // A ship ordered into a lake it cannot reach stops at the closest reachable water instead of looping in a move order.
  {
    const lm = new Game(shipCfg('lakes', 42));
    const LW = lm.w, LH = lm.h;
    const comp = new Int32Array(LW * LH).fill(-1); const comps = [];
    for (let i = 0; i < LW * LH; i++) {
      if (lm.costShip[i] <= 0 || comp[i] >= 0) continue;
      const id = comps.length, q = [i]; comp[i] = id;
      for (let h = 0; h < q.length; h++) {
        const c = q[h], cx = c % LW, cy = (c / LW) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= LW || ny >= LH) continue;
          const ni = ny * LW + nx;
          if (comp[ni] >= 0 || lm.costShip[ni] <= 0) continue;
          comp[ni] = id; q.push(ni);
        }
      }
      comps.push(q);
    }
    comps.sort((a, b) => b.length - a.length);
    const fromI = comps[0][Math.floor(comps[0].length / 2)];
    let toI = comps[1][0], toBest = 1e18;
    for (let k = 1; k < comps.length; k++) for (const i of comps[k]) {
      const dx = (i % LW) - (fromI % LW), dy = ((i / LW) | 0) - ((fromI / LW) | 0), d = dx * dx + dy * dy;
      if (d < toBest) { toBest = d; toI = i; }
    }
    let unreachableOk = true; const unreachableDetail = [];
    for (const type of ['warship', 'fishing_boat']) {
      const g = new Game(shipCfg('lakes', 42));
      const sx = (fromI % LW) + 0.5, sy = ((fromI / LW) | 0) + 0.5;
      const tx = (toI % LW) + 0.5, ty = ((toI / LW) | 0) + 0.5;
      const u = g.addUnit(type, 0, sx * TS, sy * TS);
      const ok = g.act(0, { type: 'order', units: [u.id], order: { type: 'move', x: tx * TS, y: ty * TS, form: 'box' } });
      step(g, 80, false);
      const moved = Math.hypot(u.x - sx * TS, u.y - sy * TS);
      if (!ok || moved < 2 * TS || u.order.type !== 'idle' || u.pathPending || !onShipWater(g, u)) unreachableOk = false;
      unreachableDetail.push(`${type}:${Math.round(moved)}px/${u.order.type}${u.pathPending ? '/pending' : ''}`);
    }
    check('ship move: a ship sent to unreachable water sails to the closest reachable water and stops idle', unreachableOk, unreachableDetail.join(', '));
  }
}

// ---------- Test 7d: villagers board and leave a transport ship
{
  const vCfg = {
    seed: 777, mapType: 'islands', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 600,
    startingVillagers: 3, startingScout: true, fog: false,
    players: [
      { name: 'A', civ: 'kaldmark', team: 0, isAI: false, difficulty: 'normal', personality: 'balanced' },
      { name: 'B', civ: 'valdoria', team: 1, isAI: false, difficulty: 'normal', personality: 'balanced' },
    ],
  };
  const gv = new Game(vCfg); initAllAI(gv);
  gv.players[0].autoAssign = false;
  const tcV = gv.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  const geoV = navalGeo(gv, 0, tcV);
  let moorV = null, beachV = null;
  for (const sp of findMusterSpots(gv, 0, geoV, tcV, null, 6)) {
    for (let dy = -1; dy <= 1 && !beachV; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const lx = sp.tx + dx, ly = sp.ty + dy;
      if (lx < 0 || ly < 0 || lx >= gv.w || ly >= gv.h) continue;
      const li = ly * gv.w + lx;
      if (gv.costLand[li] > 0 && !gv.gateOwner[li] && geoV.land[li]) { beachV = { tx: lx, ty: ly }; moorV = sp; break; }
    }
    if (beachV) break;
  }
  check('villagers by boat: a mooring spot next to our shore exists', !!moorV && !!beachV);
  const boat = gv.addUnit('transport_ship', 0, moorV.x, moorV.y);
  boat.path = []; boat.pathIdx = 0; boat.order = { type: 'idle' };
  const bx = (beachV.tx + 0.5) * TS, by = (beachV.ty + 0.5) * TS;
  const v1 = gv.addUnit('villager', 0, bx, by);
  const v2 = gv.addUnit('villager', 0, bx, by);
  const s1 = gv.addUnit('swordsman', 0, bx, by);
  v1.carry = { type: 'wood', amount: 8 };
  const vLoadOk = gv.act(0, { type: 'order', units: [v1.id], order: { type: 'load', targetId: boat.id } });
  step(gv, 2, false);
  check('villagers by boat: a villager accepts a load order and boards the transport ship', vLoadOk === true && boat.cargo.includes(v1.id) && v1.garrison === boat.id && v1.order.type === 'idle' && !!gv.byId.get(v1.id), `cargo=${boat.cargo.length}, order=${v1.order.type}`);
  const mixOk = gv.act(0, { type: 'order', units: [v2.id, s1.id], order: { type: 'load', targetId: boat.id } });
  step(gv, 2, false);
  check('villagers by boat: villagers and soldiers board the same ship together', mixOk === true && boat.cargo.length === 3 && boat.cargo.includes(v2.id) && boat.cargo.includes(s1.id) && v2.garrison === boat.id && s1.garrison === boat.id, `cargo=${boat.cargo.length}`);
  check('villagers by boat: carried resources stay with the villager while aboard', v1.carry.type === 'wood' && Math.abs(v1.carry.amount - 8) < 0.001);
  const snapV = JSON.parse(JSON.stringify(gv.serialize()));
  const lv = new Game(vCfg, snapV);
  const boatL = lv.byId.get(boat.id);
  const vL = lv.byId.get(v1.id);
  check('villagers by boat: save/load keeps villagers aboard the transport ship', !!boatL && boatL.cargo.length === 3 && !!vL && vL.garrison === boat.id && vL.type === 'villager');
  const unloadOk = lv.act(0, { type: 'order', units: [boatL.id], order: { type: 'unload' } });
  step(lv, 3, false);
  const vL1 = lv.byId.get(v1.id), vL2 = lv.byId.get(v2.id), sL = lv.byId.get(s1.id);
  const onLand = (u) => !!u && !u.garrison && u.order.type === 'idle' && lv.costLand[Math.floor(u.y / TS) * lv.w + Math.floor(u.x / TS)] > 0;
  check('villagers by boat: unload puts villagers and soldiers on land and empties the ship', unloadOk === true && boatL.cargo.length === 0 && onLand(vL1) && onLand(vL2) && onLand(sL), `cargo=${boatL.cargo.length}, v1=${vL1 ? vL1.order.type : 'gone'}, v2=${vL2 ? vL2.order.type : 'gone'}`);
}

// ---------- Test 7e: soldiers garrison Watchtowers and Castles
{
  const cfgT = {
    seed: 777, mapType: 'plains', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 600,
    startingVillagers: 3, startingScout: true, fog: false,
    players: [
      { name: 'A', civ: 'kaldmark', team: 0, isAI: false, difficulty: 'normal', personality: 'balanced' },
      { name: 'B', civ: 'valdoria', team: 1, isAI: false, difficulty: 'normal', personality: 'balanced' },
    ],
  };
  const gt = new Game(cfgT); initAllAI(gt);
  gt.players[0].autoAssign = false; gt.players[0].age = 3; gt.refreshPlayer(0);
  const tcT = gt.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  const tcx = Math.floor(tcT.x / TS), tcy = Math.floor(tcT.y / TS);
  const spotT = gt.findBuildSpot(0, 'watchtower', tcx, tcy, 8);
  const spotT2 = gt.findBuildSpot(0, 'watchtower', tcx, tcy, 12);
  check('tower garrison: free build spots for two Watchtowers exist', !!spotT && !!spotT2);
  const tower = gt.addBuilding(0, 'watchtower', spotT.bx, spotT.by, { complete: true });
  const tower2 = gt.addBuilding(0, 'watchtower', spotT2.bx, spotT2.by, { complete: true });
  const nearT = (dx, dy = 0) => gt.findFreeSpotNear(tower.x + dx, tower.y + dy, false, 12, 0);
  const p1 = nearT(70), p2 = nearT(28);
  const s1 = gt.addUnit('swordsman', 0, p1.x, p1.y), a1 = gt.addUnit('archer', 0, p2.x, p2.y);
  const fakeUnit = (o = {}) => ({ kind: 'unit', id: 9000, owner: 0, type: 'swordsman', isShip: false, garrison: 0, dead: false, atk: 8, ...o });
  const fakeTower = (o = {}) => ({ kind: 'building', id: 9999, owner: 0, type: 'watchtower', done: true, dead: false, cargo: [], ...o });
  check('tower garrison: only own land soldiers can enter; Watchtower, Fortified Tower and Castle hold 4, 6 and 8',
    gt.canGarrison(tower, s1) && gt.canGarrison(tower, a1) && !gt.canGarrison(tower, fakeUnit({ type: 'villager' })) && !gt.canGarrison(tower, fakeUnit({ type: 'battering_ram' })) &&
    !gt.canGarrison(tower, fakeUnit({ type: 'scout' })) && !gt.canGarrison(tower, fakeUnit({ type: 'transport_ship', isShip: true })) && !gt.canGarrison(tower, fakeUnit({ owner: 1 })) &&
    !gt.canGarrison(tcT, s1) && gt.garrisonCapacity('watchtower') === 4 && gt.garrisonCapacity('fortified_tower') === 6 && gt.garrisonCapacity('castle') === 8 &&
    gt.canGarrison(fakeTower({ type: 'castle', cargo: new Array(7).fill(0) }), s1) && !gt.canGarrison(fakeTower({ type: 'castle', cargo: new Array(8).fill(0) }), s1) &&
    gt.canGarrison(fakeTower({ type: 'fortified_tower', cargo: new Array(5).fill(0) }), s1) && !gt.canGarrison(fakeTower({ type: 'fortified_tower', cargo: new Array(6).fill(0) }), s1));
  const vT = gt.addUnit('villager', 0, p2.x, p2.y);
  const gOrder = gt.act(0, { type: 'order', units: [s1.id, a1.id, vT.id], order: { type: 'garrison', targetId: tower.id } });
  step(gt, 3, false);
  const bonusT = gt.garrisonAttackBonus(tower);
  check('tower garrison: soldiers walk into the tower, villagers stay out and the garrison adds attack',
    gOrder === true && tower.cargo.length === 2 && tower.cargo.includes(s1.id) && tower.cargo.includes(a1.id) && s1.garrison === tower.id && a1.garrison === tower.id &&
    s1.order.type === 'idle' && a1.order.type === 'idle' && vT.garrison === 0 && bonusT === Math.round((s1.atk + a1.atk) * BALANCE.towerGarrisonShare) && bonusT > 0,
    `cargo=${tower.cargo.length}, bonus=${bonusT}`);
  const pAdj = gt.findFreeSpotNear(tower2.x + 20, tower2.y, false, 10, 0);
  const five = [];
  for (let i = 0; i < 5; i++) five.push(gt.addUnit('swordsman', 0, pAdj.x, pAdj.y));
  const capOrder = gt.act(0, { type: 'order', units: five.map(u => u.id), order: { type: 'garrison', targetId: tower2.id } });
  step(gt, 2, false);
  const outsideT = five.find(u => u.garrison !== tower2.id);
  check('tower garrison: a Watchtower holds at most 4 soldiers and extra soldiers stay outside',
    capOrder === true && tower2.cargo.length === 4 && five.filter(u => u.garrison === tower2.id).length === 4 && !!outsideT && !outsideT.dead,
    `cargo=${tower2.cargo.length}, outside=${five.filter(u => !u.garrison).length}`);
  const milLostBefore = gt.players[0].stats.militaryLost;
  gt.removeBuilding(tower2, true);
  check('tower garrison: a destroyed tower kills its garrison and counts the military losses',
    five.filter(u => u.dead).length === 4 && !!outsideT && gt.byId.has(outsideT.id) && gt.players[0].stats.militaryLost - milLostBefore === 4,
    `dead=${five.filter(u => u.dead).length}, lost=+${gt.players[0].stats.militaryLost - milLostBefore}`);
  const pEnemy = gt.findFreeSpotNear(tower.x + 110, tower.y, false, 12, 1);
  gt.addUnit('swordsman', 1, pEnemy.x, pEnemy.y);
  let firedAtk = 0;
  for (let i = 0; i < 30 && !firedAtk; i++) {
    updateGame(gt, DT);
    for (const pr of gt.projectiles) if (pr.srcType === 'watchtower' && pr.owner === 0) firedAtk = pr.atk;
  }
  check('tower garrison: a garrisoned tower fires a stronger shot', firedAtk === tower.atk + bonusT && bonusT > 0, `atk=${firedAtk} base=${tower.atk} bonus=${bonusT}`);
  const snapT = JSON.parse(JSON.stringify(gt.serialize()));
  const lt = new Game(cfgT, snapT);
  const towerL = lt.byId.get(tower.id), s1L = lt.byId.get(s1.id), a1L = lt.byId.get(a1.id);
  check('tower garrison: save/load keeps soldiers inside the tower and keeps the attack bonus',
    !!towerL && towerL.cargo.length === 2 && towerL.cargo.includes(s1.id) && towerL.cargo.includes(a1.id) && !!s1L && s1L.garrison === tower.id && !!a1L && a1L.garrison === tower.id && lt.garrisonAttackBonus(towerL) === bonusT);
  for (const ou of lt.units.slice()) if (ou.owner === 1 && ou.type === 'swordsman') lt.removeUnit(ou, { silent: true });
  if (s1L) { s1L.stance = 'guard'; s1L.homeX = tower.x - 400; s1L.homeY = tower.y; }
  const unloadT = lt.act(0, { type: 'order', units: [], order: { type: 'ungarrison', targetId: towerL.id } });
  const s1Raw = lt.byId.get(s1.id);
  const guardHomeFixed = !!s1Raw && !s1Raw.garrison && Math.abs(s1Raw.homeX - s1Raw.x) < 0.001 && Math.abs(s1Raw.homeY - s1Raw.y) < 0.001;
  step(lt, 1, false);
  const onLandT = (u) => !!u && !u.garrison && u.order.type === 'idle' && lt.costLand[Math.floor(u.y / TS) * lt.w + Math.floor(u.x / TS)] > 0;
  const s1U = lt.byId.get(s1.id), a1U = lt.byId.get(a1.id);
  check('tower garrison: Ungarrison puts soldiers on land with an idle order and empties the tower',
    unloadT === true && towerL.cargo.length === 0 && onLandT(s1U) && onLandT(a1U) && lt.events.some(e => e.pid === 0 && /soldiers left the Watchtower/.test(e.text)),
    `cargo=${towerL.cargo.length}, s1=${s1U ? s1U.order.type : 'gone'}, a1=${a1U ? a1U.order.type : 'gone'}`);
  let guardEngaged = false, guardHpText = '';
  if (s1U) {
    const eSpot = lt.findFreeSpotNear(s1U.x + 55, s1U.y, false, 8, 1);
    const eGuard = lt.addUnit('swordsman', 1, eSpot.x, eSpot.y);
    const eHp0 = eGuard.hp;
    step(lt, 1.5, false);
    guardEngaged = s1U.combatTarget === eGuard.id || eGuard.hp < eHp0;
    guardHpText = `hp ${eHp0} -> ${Math.round(eGuard.hp)}`;
  }
  check('tower garrison: a guard-stance soldier guards its new post after ungarrison', guardHomeFixed && guardEngaged, `home=${guardHomeFixed} engaged=${guardEngaged} ${guardHpText}`);
  const delOk = gt.act(0, { type: 'delete', ids: [s1.id] });
  const a1Still = gt.byId.get(a1.id);
  check('tower garrison: deleting a garrisoned soldier clears its cargo slot and attack bonus',
    delOk === true && !gt.byId.has(s1.id) && tower.cargo.length === 1 && !tower.cargo.includes(s1.id) && gt.garrisonAttackBonus(tower) === Math.round((a1Still ? a1Still.atk : 0) * BALANCE.towerGarrisonShare),
    `cargo=${tower.cargo.length}, bonus=${gt.garrisonAttackBonus(tower)}`);
  const gcT = new Game(cfgT); gcT.players[0].age = 3; gcT.refreshPlayer(0);
  const findSpotFor = (type, size) => {
    for (let y = 1; y < gcT.h - size - 1; y++) for (let x = 1; x < gcT.w - size - 1; x++) if (gcT.canPlace(0, type, x, y)) return { bx: x, by: y };
    return null;
  };
  const fSpot = findSpotFor('fortified_tower', 1), cSpot = findSpotFor('castle', 4);
  const fort = fSpot ? gcT.addBuilding(0, 'fortified_tower', fSpot.bx, fSpot.by, { complete: true }) : null;
  const cast = cSpot ? gcT.addBuilding(0, 'castle', cSpot.bx, cSpot.by, { complete: true }) : null;
  const fillGarrison = (b, type, n) => {
    if (!b) return 0;
    const pos = gcT.findFreeSpotNear(b.x, b.y, false, 12, 0);
    const ids = [];
    for (let i = 0; i < n; i++) ids.push(gcT.addUnit(type, 0, pos.x, pos.y).id);
    gcT.act(0, { type: 'order', units: ids, order: { type: 'garrison', targetId: b.id } });
    step(gcT, 3, false);
    return (b.cargo || []).length;
  };
  const fCount = fillGarrison(fort, 'archer', 6), cCount = fillGarrison(cast, 'swordsman', 8);
  const fUnit = fort && fort.cargo.length ? gcT.byId.get(fort.cargo[0]) : null;
  const cUnit = cast && cast.cargo.length ? gcT.byId.get(cast.cargo[0]) : null;
  check('tower garrison: real Fortified Towers hold 6 soldiers and Castles hold 8 with a scaled attack bonus',
    !!fort && !!cast && fCount === 6 && cCount === 8 && !!fUnit && !!cUnit &&
    gcT.garrisonAttackBonus(fort) === Math.round(6 * fUnit.atk * BALANCE.towerGarrisonShare) &&
    gcT.garrisonAttackBonus(cast) === Math.round(8 * cUnit.atk * BALANCE.towerGarrisonShare),
    `fort=${fCount} bonus=${fort ? gcT.garrisonAttackBonus(fort) : 0}, castle=${cCount} bonus=${cast ? gcT.garrisonAttackBonus(cast) : 0}`);
}

// ---------- Test 7f: 3.4.0 garrison rest, shelter recovery and AI tower defenders
{
  const cfgR = {
    seed: 781, mapType: 'plains', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 200,
    startingVillagers: 3, startingScout: true, fog: false,
    players: [
      { name: 'A', civ: 'kaldmark', team: 0, isAI: false, difficulty: 'normal', personality: 'balanced' },
      { name: 'B', civ: 'valdoria', team: 1, isAI: false, difficulty: 'normal', personality: 'balanced' },
    ],
  };
  check('garrison recovery: the rest rate is a positive tunable value', BALANCE.garrisonHeal > 0, `rate=${BALANCE.garrisonHeal}`);
  const gh = new Game(cfgR);
  gh.players[0].autoAssign = false; gh.players[0].age = 3; gh.refreshPlayer(0);
  const tcH = gh.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  const spotH = gh.findBuildSpot(0, 'watchtower', Math.floor(tcH.x / TS), Math.floor(tcH.y / TS), 8);
  const towerH = gh.addBuilding(0, 'watchtower', spotH.bx, spotH.by, { complete: true });
  const pH = gh.findFreeSpotNear(towerH.x + 20, towerH.y, false, 10, 0);
  const swH = gh.addUnit('swordsman', 0, pH.x, pH.y), arH = gh.addUnit('archer', 0, pH.x, pH.y), spH = gh.addUnit('spearman', 0, pH.x, pH.y);
  gh.act(0, { type: 'order', units: [swH.id, arH.id, spH.id], order: { type: 'garrison', targetId: towerH.id } });
  step(gh, 1, false);
  swH.hp = 30; arH.hp = 20;
  const outPosH = gh.findFreeSpotNear(towerH.x + 90, towerH.y, false, 10, 0);
  const outH = gh.addUnit('swordsman', 0, outPosH.x, outPosH.y); outH.hp = 30;
  step(gh, 5, false);
  const healed5 = Math.abs(swH.hp - (30 + BALANCE.garrisonHeal * 5)) < 0.05 && Math.abs(arH.hp - (20 + BALANCE.garrisonHeal * 5)) < 0.05;
  const fullStay = Math.abs(spH.hp - spH.maxHp) < 0.001;
  const outStay = Math.abs(outH.hp - 30) < 0.001;
  step(gh, 60, false);
  const capped = Math.abs(swH.hp - swH.maxHp) < 0.001 && Math.abs(arH.hp - arH.maxHp) < 0.001;
  check('garrison recovery: wounded soldiers heal inside a Watchtower up to full health, outside units do not',
    towerH.cargo.length === 3 && healed5 && fullStay && outStay && capped,
    `sw=${swH.hp} ar=${arH.hp} full=${spH.hp}/${spH.maxHp} outside=${outH.hp}`);
  const tcPos = gh.findFreeSpotNear(tcH.x + 60, tcH.y, false, 12, 0);
  const vH = gh.addUnit('villager', 0, tcPos.x, tcPos.y);
  gh.act(0, { type: 'order', units: [vH.id], order: { type: 'garrison', targetId: tcH.id } });
  step(gh, 1, false);
  const inTc = vH.garrison === tcH.id;
  vH.hp = 10;
  step(gh, 5, false);
  const vHeal = Math.abs(vH.hp - (10 + BALANCE.garrisonHeal * 5)) < 0.05;
  check('garrison recovery: a wounded villager recovers while sheltered in the Town Center',
    inTc && tcH.cargo.includes(vH.id) && vHeal, `garrison=${vH.garrison} hp=${vH.hp}`);

  const cfgA = {
    seed: 7814, mapType: 'plains', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 200,
    startingVillagers: 3, startingScout: true, fog: false,
    players: [
      { name: 'A', civ: 'kaldmark', team: 0, isAI: false, difficulty: 'normal', personality: 'balanced' },
      { name: 'B', civ: 'valdoria', team: 1, isAI: true, difficulty: 'normal', personality: 'defensive' },
    ],
  };
  const ga = new Game(cfgA); initAllAI(ga);
  ga.players[1].autoAssign = false; ga.players[1].age = 3; ga.refreshPlayer(1);
  const tcA = ga.buildings.find(b => b.owner === 1 && b.type === 'town_center');
  const spotA = ga.findBuildSpot(1, 'watchtower', Math.floor(tcA.x / TS), Math.floor(tcA.y / TS), 8);
  const towerA = ga.addBuilding(1, 'watchtower', spotA.bx, spotA.by, { complete: true });
  const nearA = ga.findFreeSpotNear(towerA.x + 4 * TS, towerA.y, false, 10, 1);
  const aiArchers = [];
  for (let i = 0; i < 6; i++) aiArchers.push(ga.addUnit('archer', 1, nearA.x, nearA.y));
  for (let i = 0; i < 150; i++) { updateAI(ga, 1, DT); updateGame(ga, DT); }
  check('AI tower defenders: a quiet AI tower stays empty',
    towerA.cargo.length === 0 && aiArchers.every(u => !u.garrison) && (ga.aiStates[1].errors || 0) === 0,
    `cargo=${towerA.cargo.length} errors=${ga.aiStates[1].errors || 0}`);
  const ramPos = ga.findFreeSpotNear(towerA.x - 4 * TS, towerA.y, false, 10, 0);
  const ramA = ga.addUnit('battering_ram', 0, ramPos.x, ramPos.y);
  ramA.stance = 'hold'; ramA.order = { type: 'idle' }; ramA.hp = 5000; ramA.maxHp = 5000;
  let tGarrison = 0, maxGarCargo = 0;
  for (let i = 0; i < 450; i++) { updateAI(ga, 1, DT); updateGame(ga, DT); tGarrison += DT; maxGarCargo = Math.max(maxGarCargo, towerA.cargo.length); }
  const aiGarrisoned = towerA.cargo.length === 2 && maxGarCargo === 2 && ga.garrisonAttackBonus(towerA) > 0 && towerA.cargo.every(id => ga.byId.get(id) && ga.byId.get(id).owner === 1);
  check('AI tower defenders: nearby soldiers man a threatened Watchtower with a defensive half-garrison',
    aiGarrisoned, `cargo=${towerA.cargo.length} max=${maxGarCargo} bonus=${ga.garrisonAttackBonus(towerA)} after=${tGarrison.toFixed(1)}s errors=${ga.aiStates[1].errors || 0}`);
  for (let i = 0; i < 660; i++) { updateAI(ga, 1, DT); updateGame(ga, DT); maxGarCargo = Math.max(maxGarCargo, towerA.cargo.length); }
  check('AI tower defenders: the garrison stays inside while the enemy remains near',
    !ramA.dead && towerA.cargo.length === 2 && maxGarCargo === 2 && ga.garrisonAttackBonus(towerA) > 0,
    `cargo=${towerA.cargo.length} max=${maxGarCargo} ramHp=${Math.round(ramA.hp)} towerHp=${Math.round(towerA.hp)} errors=${ga.aiStates[1].errors || 0}`);
  const insideIds = towerA.cargo.slice();
  ga.removeUnit(ramA, { silent: true });
  let tRelease = 0;
  for (let i = 0; i < 750 && towerA.cargo.length > 0; i++) { updateAI(ga, 1, DT); updateGame(ga, DT); tRelease += DT; }
  const releasedInside = insideIds.map(id => ga.byId.get(id)).filter(u => u && !u.dead && !u.garrison);
  check('AI tower defenders: the garrison comes back out after the area is quiet',
    towerA.cargo.length === 0 && insideIds.length === 2 && releasedInside.length === insideIds.length && (ga.aiStates[1].errors || 0) === 0,
    `cargo=${towerA.cargo.length} released=${releasedInside.length}/${insideIds.length} after=${tRelease.toFixed(1)}s errors=${ga.aiStates[1].errors || 0}`);
  const aiHalfCapFor = (btype, nUnits) => {
    const gc = new Game({ ...cfgA });
    initAllAI(gc);
    gc.players[1].autoAssign = false; gc.players[1].age = 3; gc.refreshPlayer(1);
    const tcC = gc.buildings.find(b => b.owner === 1 && b.type === 'town_center');
    const spotC = gc.findBuildSpot(1, btype, Math.floor(tcC.x / TS), Math.floor(tcC.y / TS), 12) || (() => {
      for (let y = 1; y < gc.h - 5; y++) for (let x = 1; x < gc.w - 5; x++) if (gc.canPlace(1, btype, x, y)) return { bx: x, by: y };
      return null;
    })();
    if (!spotC) return { ok: false, cargo: 0, maxCargo: 0, errors: 1 };
    const b = gc.addBuilding(1, btype, spotC.bx, spotC.by, { complete: true });
    const pos = gc.findFreeSpotNear(b.x + 4 * TS, b.y, false, 10, 1);
    for (let i = 0; i < nUnits; i++) gc.addUnit('archer', 1, pos.x, pos.y);
    const rp = gc.findFreeSpotNear(b.x - 4 * TS, b.y, false, 10, 0);
    const ram = gc.addUnit('battering_ram', 0, rp.x, rp.y);
    ram.stance = 'hold'; ram.order = { type: 'idle' }; ram.hp = 5000; ram.maxHp = 5000;
    let maxCargo = 0;
    for (let i = 0; i < 450; i++) { updateAI(gc, 1, DT); updateGame(gc, DT); maxCargo = Math.max(maxCargo, b.cargo.length); }
    return { ok: true, cargo: b.cargo.length, maxCargo, errors: gc.aiStates[1].errors || 0 };
  };
  const fRes = aiHalfCapFor('fortified_tower', 8), cRes = aiHalfCapFor('castle', 8);
  check('AI tower defenders: Fortified Towers take 3 soldiers and Castles take 4 as their half-garrison',
    fRes.ok && cRes.ok && fRes.cargo === 3 && fRes.maxCargo === 3 && cRes.cargo === 4 && cRes.maxCargo === 4 && !fRes.errors && !cRes.errors,
    `fort=${fRes.cargo}/${fRes.maxCargo} castle=${cRes.cargo}/${cRes.maxCargo}`);
}

// ---------- Test 7g: 3.5.0 AI Castles, realm champions and special ships
{
  const cfgC = {
    seed: 5151, mapType: 'plains', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 200,
    startingVillagers: 3, startingScout: true, fog: false,
    players: [
      { name: 'Tester', civ: 'edenmoor', team: 0, isAI: false, difficulty: 'normal', personality: 'balanced' },
      { name: 'AI Valdoria', civ: 'valdoria', team: 1, isAI: true, difficulty: 'normal', personality: 'balanced' },
    ],
  };
  // A: at Age III the AI saves wood and stone for a Castle instead of spending stone on towers.
  const gc = new Game(cfgC); initAllAI(gc);
  const pc = gc.players[1], tcC = gc.buildings.find(b => b.owner === 1 && b.type === 'town_center');
  const txC = Math.floor(tcC.x / TS), tyC = Math.floor(tcC.y / TS);
  pc.age = 2; pc.resources = { food: 700, wood: 450, gold: 400, stone: 200 };
  for (const bt of ['lumber_camp', 'mill', 'barracks', 'mining_camp', 'market', 'blacksmith', 'archery_range', 'stable', 'siege_workshop']) {
    const s = gc.findBuildSpot(1, bt, txC, tyC, 14);
    if (s) gc.placeBuilding(1, bt, s.bx, s.by, { free: true, complete: true });
  }
  for (let k = 0; k < 11; k++) { const s = gc.findFreeSpotNear(tcC.x + (k % 5 - 2) * 40, tcC.y + 70 + (k % 3) * 30, false, 8, 1); gc.addUnit('villager', 1, s.x, s.y); }
  const stC = gc.aiStates[1]; stC.thinkT = 0;
  for (let i = 0; i < 30 * 12; i++) { updateAI(gc, 1, DT); updateGame(gc, DT); }
  const gatherC = {};
  for (const v of gc.units) if (v.owner === 1 && v.type === 'villager' && v.order.type === 'gather') gatherC[v.resType] = (gatherC[v.resType] || 0) + 1;
  const towersBefore = gc.buildings.filter(b => b.owner === 1 && (b.type === 'watchtower' || b.type === 'fortified_tower')).length;
  const castleBefore = gc.buildings.some(b => b.owner === 1 && b.type === 'castle');
  pc.resources.wood = 900; pc.resources.stone = 500;
  stC.thinkT = 0; updateAI(gc, 1, DT);
  const castleC = gc.buildings.find(b => b.owner === 1 && b.type === 'castle');
  const woodSpentC = Math.round(900 - pc.resources.wood), stoneSpentC = Math.round(500 - pc.resources.stone);
  check('AI castle plan: gatherers go to stone, towers wait and a Castle is placed once wood and stone are ready',
    (gatherC.stone || 0) >= 1 && towersBefore === 0 && !castleBefore && !!castleC && !castleC.done && stoneSpentC === 300 && woodSpentC >= 650 && woodSpentC <= 710 && (stC.errors || 0) === 0,
    `stoneGatherers=${gatherC.stone || 0} towersBefore=${towersBefore} castle=${!!castleC} woodSpent=${woodSpentC} stoneSpent=${stoneSpentC} errors=${stC.errors || 0}`);

  // B: every realm whose unique unit comes from a Castle trains that unit once its Castle stands.
  for (const civ of CIVS.filter(c => UNITS[c.uniqueUnit].from.includes('castle'))) {
    const gch = new Game({ ...cfgC, players: [cfgC.players[0], { ...cfgC.players[1], name: 'AI ' + civ.name, civ: civ.id }] });
    initAllAI(gch);
    const pch = gch.players[1], tcH = gch.buildings.find(b => b.owner === 1 && b.type === 'town_center');
    pch.age = 3; pch.resources = { food: 2000, wood: 2000, gold: 1200, stone: 1200 };
    for (let k = 0; k < 11; k++) { const s = gch.findFreeSpotNear(tcH.x + (k % 5 - 2) * 40, tcH.y + 70 + (k % 3) * 30, false, 8, 1); gch.addUnit('villager', 1, s.x, s.y); }
    for (let k = 0; k < 5; k++) { const s = gch.findBuildSpot(1, 'house', Math.floor(tcH.x / TS), Math.floor(tcH.y / TS), 14); if (s) gch.placeBuilding(1, 'house', s.bx, s.by, { free: true, complete: true }); }
    const stH = gch.aiStates[1]; stH.thinkT = 0; updateAI(gch, 1, DT);
    const castleH = gch.buildings.find(b => b.owner === 1 && b.type === 'castle');
    // Test shortcut: complete the placed Castle so unique-unit training is checked without an 80 s build walk.
    if (castleH) { castleH.done = true; castleH.progress = 1; gch.refreshBuilding(castleH); gch.recomputePopCap(1); }
    pch.resources = { food: 1500, wood: 800, gold: 1200, stone: 500 };
    for (let i = 0; i < 30 * 70; i++) { updateAI(gch, 1, DT); updateGame(gch, DT); }
    const made = pch.stats.producedByType[civ.uniqueUnit] || 0;
    check(`AI castle champions: ${civ.name} builds a Castle and trains its unique unit (${UNITS[civ.uniqueUnit].name})`,
      !!castleH && made >= 1 && (stH.errors || 0) === 0, `placed=${!!castleH} produced=${made} errors=${stH.errors || 0}`);
  }

  // C: Thalassara adds its Tide Reaver flagship from the Dock, and late-age AI upgrades to Advanced Warships.
  // These checks start below cost, so the first-ship hold must accumulate what the Dock UU needs; they
  // also cover wood-poor islands and a lost flagship.
  const mkThal = (sea, res, extras) => {
    const g = new Game({ seed: 2026, mapType: 'islands', mapSize: 64, gameSpeed: 1, victory: ['conquest', 'wonder', 'relic'], startResources: 200,
      startingVillagers: 3, startingScout: true, fog: false,
      players: [
        { name: 'AI Thalassara', civ: 'thalassara', team: 0, isAI: true, difficulty: 'normal', personality: 'balanced' },
        { name: 'AI Kaldmark', civ: 'kaldmark', team: 1, isAI: true, difficulty: 'normal', personality: 'balanced' },
      ] });
    initAllAI(g);
    const p = g.players[0], tc0 = g.buildings.find(b => b.owner === 0 && b.type === 'town_center');
    p.age = 3; p.resources = { ...res };
    if (sea) for (const r of g.resources) if (r.rtype === 'tree') { r.amount = 0; r.dead = true; }
    const geo = navalGeo(g, 0, tc0), site = findDockSite(g, 0, tc0, geo);
    if (site) g.placeBuilding(0, 'dock', site.bx, site.by, { free: true, complete: true });
    for (let k = 0; k < 5; k++) { const s = g.findBuildSpot(0, 'house', Math.floor(tc0.x / TS), Math.floor(tc0.y / TS), 14); if (s) g.placeBuilding(0, 'house', s.bx, s.by, { free: true, complete: true }); }
    for (const bt of extras) {
      if (bt === 'lumber_camp') {
        // Place the camp beside the nearest tree, as the AI does when no camp exists yet.
        let best = null, bd = 1e9;
        for (const r of g.resources) { if (r.amount <= 0 || r.rtype !== 'tree') continue; const d = Math.hypot(r.x - tc0.x, r.y - tc0.y); if (d < bd) { bd = d; best = r; } }
        const s = best && g.findBuildSpot(0, 'lumber_camp', Math.floor(best.x / TS), Math.floor(best.y / TS), 5);
        if (s) g.placeBuilding(0, 'lumber_camp', s.bx, s.by, { free: true, complete: true });
        continue;
      }
      const s = g.findBuildSpot(0, bt, Math.floor(tc0.x / TS), Math.floor(tc0.y / TS), 16);
      if (s) g.placeBuilding(0, bt, s.bx, s.by, { free: true, complete: true });
    }
    for (let k = 0; k < 11; k++) { const s = g.findFreeSpotNear(tc0.x + (k % 5 - 2) * 40, tc0.y + 70 + (k % 3) * 30, false, 8, 0); g.addUnit('villager', 0, s.x, s.y); }
    const st = g.aiStates[0]; st.thinkT = 0;
    return { g, p, st, site };
  };
  const LAND_MIL = ['spearman', 'swordsman', 'archer', 'crossbowman', 'longbowman', 'elite_archer', 'elite_infantry', 'heavy_infantry', 'light_cavalry', 'heavy_cavalry', 'mounted_archer', 'battering_ram', 'catapult', 'trebuchet', 'monk'];
  const landMade = (p) => LAND_MIL.reduce((n, t) => n + (p.stats.producedByType[t] || 0), 0);

  // C1: start below 180 wood / 80 gold: the hold must let gatherers close the gap and raise the flagship.
  const gt7 = mkThal(false, { food: 1000, wood: 100, gold: 200, stone: 100 }, ['lumber_camp', 'mill', 'barracks', 'mining_camp']).g;
  const pt7 = gt7.players[0], stT7 = gt7.aiStates[0];
  for (let i = 0; i < 30 * 100; i++) { updateAI(gt7, 0, DT); updateGame(gt7, DT); }
  check('AI naval champion: Thalassara accumulates 180 wood and 80 gold from below cost, then fields a Tide Reaver from its Dock',
    gt7.buildings.some(b => b.owner === 0 && b.type === 'dock' && b.done) && (pt7.stats.producedByType.thalassara_reaver || 0) === 1 && (stT7.errors || 0) === 0,
    `woodStart=100 goldStart=200 reavers=${pt7.stats.producedByType.thalassara_reaver || 0} errors=${stT7.errors || 0}`);

  // C2: wood-poor island (no trees, 0 wood, 1000 gold) with a market must buy wood, raise the flagship,
  // train land troops and research instead of freezing under the hold.
  const gw = mkThal(true, { food: 2000, wood: 0, gold: 1000, stone: 100 }, ['market', 'barracks', 'archery_range', 'blacksmith']);
  for (let i = 0; i < 30 * 180; i++) { updateAI(gw.g, 0, DT); updateGame(gw.g, DT); }
  check('AI naval champion: on a wood-poor island with a market Thalassara buys wood, raises a Tide Reaver, trains land troops and researches',
    !!gw.site && (gw.p.stats.producedByType.thalassara_reaver || 0) >= 1 && landMade(gw.p) >= 1 && gw.p.stats.techs.length >= 1 && (gw.st.errors || 0) === 0,
    `dock=${!!gw.site} wood=${Math.round(gw.p.resources.wood)} gold=${Math.round(gw.p.resources.gold)} reavers=${gw.p.stats.producedByType.thalassara_reaver || 0} land=${landMade(gw.p)} techs=${gw.p.stats.techs.length} errors=${gw.st.errors || 0}`);

  // C3: the same island without a market cannot buy wood: the hold must give up quickly and normal play resumes.
  const gn = mkThal(true, { food: 2000, wood: 0, gold: 500, stone: 100 }, ['barracks', 'archery_range', 'blacksmith']);
  let firstLand = null, firstTech = null;
  for (let i = 0; i < 30 * 120; i++) {
    updateAI(gn.g, 0, DT); updateGame(gn.g, DT);
    if (firstLand == null && landMade(gn.p) >= 1) firstLand = gn.g.time;
    if (firstTech == null && gn.p.stats.techs.length >= 1) firstTech = gn.g.time;
  }
  check('AI naval champion: without a market a wood-poor island gives up the hold quickly and still trains land troops and researches',
    firstLand != null && firstLand < 60 && firstTech != null && (gn.st.errors || 0) === 0,
    `firstLand=${firstLand == null ? 'never' : firstLand.toFixed(1) + 's'} firstTech=${firstTech == null ? 'never' : firstTech.toFixed(1) + 's'} land=${landMade(gn.p)} techs=${gn.p.stats.techs.length} errors=${gn.st.errors || 0}`);

  // C4: a lost Tide Reaver is replaced, but the first-ship hold does not re-arm for the replacement.
  const gr = mkThal(false, { food: 1000, wood: 300, gold: 200, stone: 100 }, ['lumber_camp', 'mill', 'barracks', 'mining_camp']);
  for (let i = 0; i < 30 * 90; i++) { updateAI(gr.g, 0, DT); updateGame(gr.g, DT); }
  const beforeLoss = gr.p.stats.producedByType.thalassara_reaver || 0;
  const lostShip = gr.g.units.find(u => u.owner === 0 && !u.dead && u.type === 'thalassara_reaver');
  if (lostShip) gr.g.removeUnit(lostShip, { silent: true });
  gr.p.resources.wood = 300; gr.p.resources.gold = 200; gr.st.thinkT = 0;
  for (let i = 0; i < 30 * 90; i++) { updateAI(gr.g, 0, DT); updateGame(gr.g, DT); }
  const afterLoss = gr.p.stats.producedByType.thalassara_reaver || 0;
  check('AI naval champion: a lost Tide Reaver is replaced without re-arming the first-ship wood and gold hold',
    beforeLoss >= 1 && afterLoss > beforeLoss && (gr.st.errors || 0) === 0,
    `before=${beforeLoss} after=${afterLoss} hold=${gr.st.eliteHoldT == null ? 'off' : 'on'} errors=${gr.st.errors || 0}`);

  // C5: a Castle the AI can afford but cannot place (no site for 20 s) releases its saving plan instead of deadlocking.
  const gs = new Game({ ...cfgC }); initAllAI(gs);
  const ps = gs.players[1], tcs = gs.buildings.find(b => b.owner === 1 && b.type === 'town_center');
  ps.age = 2; ps.resources = { food: 700, wood: 2000, gold: 400, stone: 800 };
  for (const bt of ['lumber_camp', 'mill', 'barracks', 'mining_camp', 'market', 'blacksmith', 'archery_range', 'stable', 'siege_workshop']) {
    const s = gs.findBuildSpot(1, bt, Math.floor(tcs.x / TS), Math.floor(tcs.y / TS), 14);
    if (s) gs.placeBuilding(1, bt, s.bx, s.by, { free: true, complete: true });
  }
  for (let k = 0; k < 11; k++) { const s = gs.findFreeSpotNear(tcs.x + (k % 5 - 2) * 40, tcs.y + 70 + (k % 3) * 30, false, 8, 1); gs.addUnit('villager', 1, s.x, s.y); }
  const stS = gs.aiStates[1]; stS.thinkT = 0;
  const origCanPlace = gs.canPlace.bind(gs);
  gs.canPlace = (pid, btype, bx, by) => btype === 'castle' ? false : origCanPlace(pid, btype, bx, by);
  let readyAt = null;
  for (let i = 0; i < 30 * 8; i++) { updateAI(gs, 1, DT); updateGame(gs, DT); if (readyAt == null && stS.castleReadyT != null) readyAt = gs.time; }
  const towersEarly = gs.buildings.filter(b => b.owner === 1 && (b.type === 'watchtower' || b.type === 'fortified_tower')).length;
  let towerAt = null;
  for (let i = 0; i < 30 * 20; i++) { updateAI(gs, 1, DT); updateGame(gs, DT); if (towerAt == null && gs.buildings.some(b => b.owner === 1 && (b.type === 'watchtower' || b.type === 'fortified_tower'))) towerAt = gs.time; }
  const towersAfter = gs.buildings.filter(b => b.owner === 1 && (b.type === 'watchtower' || b.type === 'fortified_tower')).length;
  const castleBlocked = gs.buildings.some(b => b.owner === 1 && b.type === 'castle');
  gs.canPlace = origCanPlace; ps.resources = { food: 700, wood: 900, gold: 400, stone: 500 }; stS.thinkT = 0; updateAI(gs, 1, DT);
  const castlePlaced = gs.buildings.some(b => b.owner === 1 && b.type === 'castle');
  check('AI castle plan: when no Castle site opens for 20 s the saving plan releases, other building resumes, and a Castle is placed once a site exists',
    readyAt != null && towersEarly === 0 && !castleBlocked && towersAfter >= 1 && towerAt != null && towerAt >= 19 && castlePlaced && (stS.errors || 0) === 0,
    `readyAt=${readyAt == null ? 'never' : readyAt.toFixed(1) + 's'} towersEarly=${towersEarly} towersAfter=${towersAfter} towerAt=${towerAt == null ? 'never' : towerAt.toFixed(1) + 's'} castleBeforeRestore=${castleBlocked} castlePlaced=${castlePlaced} errors=${stS.errors || 0}`);
  gt7.players[0].resources = { food: 2000, wood: 5000, gold: 5000, stone: 2000 };
  gt7.players[1].resources = { food: 2000, wood: 5000, gold: 5000, stone: 2000 };
  const thPick = pickWarship(gt7, 0, ['warship', 'thalassara_reaver', 'advanced_warship']);
  const kdPick = pickWarship(gt7, 1, ['warship', 'advanced_warship']);
  check('AI warship choice: a realm unique ship comes first and Advanced Warships replace Warships in the last age',
    thPick === 'thalassara_reaver' && kdPick === 'advanced_warship', `thalassara=${thPick} kaldmark=${kdPick}`);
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
        { name: 'AI B', civ: 'kaldmark', team: 1, isAI: true, difficulty: m.dB, personality: m.pB },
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

// ---------- Test 10: advanced rally points — set/change/remove, villagers, infantry, ships, multiple buildings, save/load, unreachable
{
  const base = {
    seed: 4242, mapType: 'continental', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 2000, startingVillagers: 3, startingScout: true, fog: true,
    players: [
      { name: 'A', civ: 'edenmoor', team: 0, isAI: false, difficulty: 'normal', personality: 'balanced' },
      { name: 'B', civ: 'valdoria', team: 1, isAI: false, difficulty: 'normal', personality: 'balanced' },
    ],
  };
  const gr = new Game(base);
  const p0 = gr.players[0];
  p0.age = 3; p0.autoAssign = false; p0.resources = { food: 5000, wood: 5000, gold: 3000, stone: 2000 };
  const tc = gr.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  for (let k = 0; k < 3; k++) {
    const hs = gr.findBuildSpot(0, 'house', Math.floor(tc.x / TS), Math.floor(tc.y / TS), 10);
    if (hs) gr.placeBuilding(0, 'house', hs.bx, hs.by, { free: true, complete: true });
  }
  check('rally: all six production buildings are supported', ['town_center', 'barracks', 'archery_range', 'stable', 'siege_workshop', 'dock'].every(k => gr.isRallyBuilding(k)) && !gr.isRallyBuilding('house') && !gr.isRallyBuilding('market'));
  const houseSpot = gr.findBuildSpot(0, 'house', Math.floor(tc.x / TS), Math.floor(tc.y / TS), 10);
  const plainHouse = houseSpot ? gr.placeBuilding(0, 'house', houseSpot.bx, houseSpot.by, { free: true, complete: true }) : null;
  check('rally: non-production building cannot take a rally point', !!plainHouse && gr.act(0, { type: 'rally', building: plainHouse.id, rally: { type: 'move', x: tc.x, y: tc.y } }) === false && !plainHouse.rally);

  // set, change, remove
  const rx = tc.x + 6 * TS, ry = tc.y + 2 * TS;
  const okSet = gr.act(0, { type: 'rally', building: tc.id, rally: { type: 'move', x: rx, y: ry } });
  check('rally: set a move rally point on the Town Center', okSet === true && !!tc.rally && tc.rally.type === 'move' && Math.abs(tc.rally.x - rx) < 1 && Math.abs(tc.rally.y - ry) < 1);
  check('rally: another player cannot change our rally point', gr.act(1, { type: 'rally', building: tc.id, rally: { type: 'defend', x: rx, y: ry } }) === false && tc.rally.type === 'move');
  const okDef = gr.act(0, { type: 'rally', building: tc.id, rally: { type: 'defend', x: rx + 32, y: ry } });
  check('rally: change the move rally point to a defend point', okDef === true && tc.rally.type === 'defend' && Math.abs(tc.rally.x - rx - 32) < 1);
  check('rally: invalid rally order rejected', gr.act(0, { type: 'rally', building: tc.id, rally: { type: 'bogus' } }) === false && gr.act(0, { type: 'rally', building: tc.id, rally: { type: 'gather', targetId: 99999999 } }) === false);
  gr.act(0, { type: 'rally', building: tc.id, rally: null });
  check('rally: remove the rally point', tc.rally === null && gr.act(0, { type: 'rally', building: tc.id, rally: { type: 'defend', x: rx, y: ry } }) === true && tc.rally.type === 'defend');

  // Town Center villagers auto-gather
  let tree = null, td = 1e18;
  for (const r of gr.resources) {
    if (r.rtype !== 'tree' || r.amount <= 0) continue;
    const d = Math.hypot(r.x - tc.x, r.y - tc.y);
    if (d < td) { td = d; tree = r; }
  }
  check('rally: found a tree near the Town Center for the gather test', !!tree && td < 16 * TS);
  const okGather = gr.act(0, { type: 'rally', building: tc.id, rally: { type: 'gather', targetId: tree.id } });
  check('rally: Town Center accepts a gather rally on a tree', okGather === true && tc.rally.type === 'gather' && tc.rally.targetId === tree.id && tc.rally.resType === 'wood');
  const woodBefore = p0.resources.wood;
  const beforeVill = new Set(gr.units.map(u => u.id));
  check('rally: villager queued at the Town Center', gr.act(0, { type: 'train', building: tc.id, unit: 'villager', silent: true }) === true);
  step(gr, 15, false);
  const newVill = gr.units.find(u => u.owner === 0 && u.type === 'villager' && !beforeVill.has(u.id));
  check('rally: produced villager receives the gather rally order', !!newVill && newVill.order.type === 'gather' && newVill.order.targetId === tree.id && newVill.order.rally === true);
  step(gr, 50, false);
  check('rally: produced villager gathers wood automatically', !!newVill && !newVill.dead && newVill.order.type === 'gather' && p0.resources.wood > woodBefore + 5, `wood ${Math.round(woodBefore)} -> ${Math.round(p0.resources.wood)}`);

  // Barracks: move, guard, defend, army rally
  const bspot = gr.findBuildSpot(0, 'barracks', Math.floor(tc.x / TS), Math.floor(tc.y / TS), 12);
  const bar = bspot ? gr.placeBuilding(0, 'barracks', bspot.bx, bspot.by, { free: true, complete: true }) : null;
  check('rally: barracks built for the rally tests', !!bar && bar.done && gr.canRallyCombat('barracks') && !gr.canRallyGather('barracks'));
  const mv = gr.findFreeSpotNear(bar.x + 4 * TS, bar.y, false, 8, 0);
  check('rally: barracks accepts a move rally', gr.act(0, { type: 'rally', building: bar.id, rally: { type: 'move', x: mv.x, y: mv.y } }) === true && bar.rally.type === 'move');
  let beforeU = new Set(gr.units.map(u => u.id));
  check('rally: infantry queued at the barracks', gr.act(0, { type: 'train', building: bar.id, unit: 'spearman', silent: true }) === true);
  step(gr, 15.2, false);
  const spMove = gr.units.find(u => u.owner === 0 && u.type === 'spearman' && !beforeU.has(u.id));
  check('rally: produced infantry receives the move rally order', !!spMove && spMove.order.type === 'move' && spMove.order.rally === true && Math.abs(spMove.order.x - mv.x) < 1 && Math.abs(spMove.order.y - mv.y) < 1);
  step(gr, 10, false);
  check('rally: produced infantry arrives at the move rally point', !!spMove && spMove.order.type === 'idle' && Math.hypot(spMove.x - mv.x, spMove.y - mv.y) < 1.5 * TS);

  // guard a building
  check('rally: barracks accepts a guard building rally', gr.act(0, { type: 'rally', building: bar.id, rally: { type: 'guard', targetId: tc.id } }) === true && bar.rally.type === 'guard' && bar.rally.targetId === tc.id);
  beforeU = new Set(gr.units.map(u => u.id));
  check('rally: second infantry queued for guard rally', gr.act(0, { type: 'train', building: bar.id, unit: 'spearman', silent: true }) === true);
  step(gr, 26, false);
  const spGuard = gr.units.find(u => u.owner === 0 && u.type === 'spearman' && !beforeU.has(u.id));
  check('rally: produced infantry marches to the guarded building and guards it', !!spGuard && spGuard.order.type === 'idle' && spGuard.stance === 'guard' && Math.abs(spGuard.homeX - tc.x) < 1 && Math.abs(spGuard.homeY - tc.y) < 1, spGuard ? `stance=${spGuard.stance} home=${Math.round(spGuard.homeX)},${Math.round(spGuard.homeY)}` : 'missing');

  // defend a location
  const dpt = gr.findFreeSpotNear(bar.x - 4 * TS, bar.y + 3 * TS, false, 8, 0);
  check('rally: barracks accepts a defend location rally', gr.act(0, { type: 'rally', building: bar.id, rally: { type: 'defend', x: dpt.x, y: dpt.y } }) === true && bar.rally.type === 'defend' && Math.abs(bar.rally.x - dpt.x) < 1);
  beforeU = new Set(gr.units.map(u => u.id));
  check('rally: third infantry queued for defend rally', gr.act(0, { type: 'train', building: bar.id, unit: 'spearman', silent: true }) === true);
  step(gr, 27, false);
  const spDef = gr.units.find(u => u.owner === 0 && u.type === 'spearman' && !beforeU.has(u.id));
  check('rally: produced infantry defends the chosen spot', !!spDef && spDef.order.type === 'idle' && spDef.stance === 'guard' && Math.abs(spDef.homeX - dpt.x) < 1 && Math.abs(spDef.homeY - dpt.y) < 1 && Math.hypot(spDef.x - dpt.x, spDef.y - dpt.y) < 1.5 * TS, spDef ? `dist=${(Math.hypot(spDef.x - dpt.x, spDef.y - dpt.y) / TS).toFixed(2)} tiles` : 'missing');

  // join an existing army (the guarding spearman keeps its post, so the army anchor stays near the Town Center)
  const vill0 = gr.units.find(u => u.owner === 0 && u.type === 'villager');
  check('rally: villagers cannot form an army', gr.act(0, { type: 'armyCreate', units: [vill0.id] }) === false && gr.armies.length === 0);
  const armyId = gr.act(0, { type: 'armyCreate', units: [spGuard.id] });
  const army = gr.armyById(armyId);
  check('rally: soldiers can form an army', typeof armyId === 'number' && !!army && army.owner === 0 && army.units.length === 1 && army.units[0] === spGuard.id);
  step(gr, 0.5, false);
  check('rally: army anchor follows its soldiers', !!army && Math.hypot(army.x - spGuard.x, army.y - spGuard.y) < 2);
  check('rally: barracks accepts a join-army rally', gr.act(0, { type: 'rally', building: bar.id, rally: { type: 'army', armyId } }) === true && bar.rally.type === 'army' && bar.rally.armyId === armyId);
  check('rally: rally to another player army is rejected', gr.act(0, { type: 'rally', building: bar.id, rally: { type: 'army', armyId: 999999 } }) === false && bar.rally.armyId === armyId);
  beforeU = new Set(gr.units.map(u => u.id));
  check('rally: fourth infantry queued for army rally', gr.act(0, { type: 'train', building: bar.id, unit: 'spearman', silent: true }) === true);
  step(gr, 24, false);
  const spArmy = gr.units.find(u => u.owner === 0 && u.type === 'spearman' && !beforeU.has(u.id));
  check('rally: produced infantry marches to the army and joins it', !!spArmy && army.units.includes(spArmy.id) && army.units.length === 2, spArmy ? `army=${army.units.length}` : 'missing');

  // multiple production buildings with independent rally points
  const aspot = gr.findBuildSpot(0, 'archery_range', Math.floor(tc.x / TS), Math.floor(tc.y / TS), 14);
  const arch = aspot ? gr.placeBuilding(0, 'archery_range', aspot.bx, aspot.by, { free: true, complete: true }) : null;
  check('rally: archery range built for the multi-building test', !!arch && arch.done);
  const dpt2 = gr.findFreeSpotNear(arch.x + 4 * TS, arch.y - 2 * TS, false, 8, 0);
  gr.act(0, { type: 'rally', building: bar.id, rally: { type: 'guard', targetId: tc.id } });
  gr.act(0, { type: 'rally', building: arch.id, rally: { type: 'defend', x: dpt2.x, y: dpt2.y } });
  check('rally: three buildings hold three different rally points', tc.rally.type === 'gather' && bar.rally.type === 'guard' && arch.rally.type === 'defend' && tc.rally.targetId === tree.id && arch.rally.targetId == null);
  const beforeMulti = new Set(gr.units.map(u => u.id));
  const q1 = gr.act(0, { type: 'train', building: tc.id, unit: 'villager', silent: true });
  const q2 = gr.act(0, { type: 'train', building: bar.id, unit: 'spearman', silent: true });
  const q3 = gr.act(0, { type: 'train', building: arch.id, unit: 'archer', silent: true });
  check('rally: all three buildings queue production at the same time', q1 && q2 && q3);
  step(gr, 19, false);
  const mVill = gr.units.find(u => u.owner === 0 && u.type === 'villager' && !beforeMulti.has(u.id));
  const mSp = gr.units.find(u => u.owner === 0 && u.type === 'spearman' && !beforeMulti.has(u.id));
  const mArch = gr.units.find(u => u.owner === 0 && u.type === 'archer' && !beforeMulti.has(u.id));
  check('rally: each building\'s new unit gets its own rally order', !!mVill && mVill.order.type === 'gather' && mVill.order.targetId === tree.id && !!mSp && (mSp.order.rally === true || mSp.stance === 'guard') && !!mArch && mArch.order.type === 'move' && Math.abs(mArch.order.x - dpt2.x) < 1 && Math.abs(mArch.order.y - dpt2.y) < 1);
  step(gr, 12, false);
  check('rally: multi-building units finish at their own posts', !!mSp && mSp.stance === 'guard' && Math.abs(mSp.homeX - tc.x) < 1 && !!mArch && mArch.stance === 'guard' && Math.abs(mArch.homeX - dpt2.x) < 1 && Math.hypot(mArch.x - dpt2.x, mArch.y - dpt2.y) < 1.5 * TS);

  // save / load persistence
  const snapR = JSON.parse(JSON.stringify(gr.serialize()));
  const gl = new Game({ ...base, seed: 4242 }, snapR);
  const ltc = gl.byId.get(tc.id), lbar = gl.byId.get(bar.id), larch = gl.byId.get(arch.id);
  check('rally save/load: all building rally points survive', !!ltc && !!ltc.rally && ltc.rally.type === 'gather' && ltc.rally.targetId === tree.id && !!lbar && !!lbar.rally && lbar.rally.type === 'guard' && lbar.rally.targetId === tc.id && !!larch && !!larch.rally && larch.rally.type === 'defend' && Math.abs(larch.rally.x - dpt2.x) < 1);
  const glArmy = gl.armies.find(a => a.owner === 0 && a.id === armyId);
  check('rally save/load: armies and their members survive', gl.armies.length === gr.armies.length && !!glArmy && glArmy.units.length === 2 && glArmy.units.includes(spArmy.id));
  const lbefore = new Set(gl.units.map(u => u.id));
  gl.players[0].resources = { food: 5000, wood: 5000, gold: 3000, stone: 2000 };
  lbar.queue = [];
  check('rally save/load: production queued after loading', gl.act(0, { type: 'train', building: lbar.id, unit: 'spearman', silent: true }) === true);
  step(gl, 16, false);
  const lsp = gl.units.find(u => u.owner === 0 && u.type === 'spearman' && !lbefore.has(u.id));
  check('rally save/load: unit produced after loading follows the saved rally point', !!lsp && ((lsp.order.type === 'move' && lsp.order.rally === true) || lsp.stance === 'guard') && Math.hypot((lsp.order.x ?? lsp.homeX) - ltc.x, (lsp.order.y ?? lsp.homeY) - ltc.y) < 7 * TS);

  // Dock: ships move to a naval rally destination
  const gd = new Game({ ...base, mapType: 'islands', seed: 777 });
  gd.players[0].age = 1; gd.players[0].resources = { food: 3000, wood: 3000, gold: 2000, stone: 1000 };
  const gtc = gd.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  const geo = navalGeo(gd, 0, gtc);
  const dsite = findDockSite(gd, 0, gtc, geo);
  const dock = dsite ? gd.placeBuilding(0, 'dock', dsite.bx, dsite.by, { free: true, complete: true }) : null;
  check('rally: dock built on the islands map', !!dock && dock.done && gd.isRallyBuilding('dock'));
  let dest = null;
  for (let r = 6; r <= 16 && !dest; r++) for (let a = 0; a < 16 && !dest; a++) {
    const tx = Math.floor(dock.x / TS) + Math.round(Math.cos(a * Math.PI / 8) * r), ty = Math.floor(dock.y / TS) + Math.round(Math.sin(a * Math.PI / 8) * r);
    if (tx < 1 || ty < 1 || tx >= gd.w - 1 || ty >= gd.h - 1) continue;
    const i = ty * gd.w + tx;
    if (gd.costShip[i] > 0 && geo.water[i] === 1) dest = { x: (tx + 0.5) * TS, y: (ty + 0.5) * TS };
  }
  check('rally: a reachable naval destination exists near the dock', !!dest);
  const okNaval = gd.act(0, { type: 'rally', building: dock.id, rally: { type: 'move', x: dest.x, y: dest.y } });
  check('rally: dock accepts a naval move rally', okNaval === true && !!dock.rally && Math.abs(dock.rally.x - dest.x) < 1 && Math.abs(dock.rally.y - dest.y) < 1);
  const treeAny = gd.resources.find(r => r.rtype === 'tree');
  check('rally: dock rejects a land gather rally', gd.act(0, { type: 'rally', building: dock.id, rally: { type: 'gather', targetId: treeAny.id } }) === false && dock.rally.type === 'move');
  const beforeShip = new Set(gd.units.map(u => u.id));
  check('rally: warship queued at the dock', gd.act(0, { type: 'train', building: dock.id, unit: 'warship', silent: true }) === true);
  step(gd, 28.5, false);
  const ship = gd.units.find(u => u.owner === 0 && u.type === 'warship' && !beforeShip.has(u.id));
  check('rally: dock produces the ship with the naval move order', !!ship && ship.order.type === 'move' && ship.order.rally === true && Math.abs(ship.order.x - dest.x) < 1 && Math.abs(ship.order.y - dest.y) < 1);
  step(gd, 16, false);
  const shipOnWater = !!ship && gd.costShip[Math.floor(ship.y / TS) * gd.w + Math.floor(ship.x / TS)] > 0;
  check('rally: produced ship sails to the naval rally point', !!ship && shipOnWater && Math.hypot(ship.x - dest.x, ship.y - dest.y) < 3 * TS, ship ? `remaining ${(Math.hypot(ship.x - dest.x, ship.y - dest.y) / TS).toFixed(2)} tiles` : 'missing');

  // unreachable destination (land unit ordered to open sea)
  const isDeep = (tx, ty) => {
    for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
      const x = tx + dx, y = ty + dy;
      if (x < 0 || y < 0 || x >= gd.w || y >= gd.h) continue;
      if (gd.costLand[y * gd.w + x] > 0) return false;
    }
    return true;
  };
  let deep = null;
  for (let ty = 2; ty < gd.h - 2 && !deep; ty++) for (let tx = 2; tx < gd.w - 2 && !deep; tx++) {
    if (gd.terrain[ty * gd.w + tx] === T.WATER && isDeep(tx, ty)) deep = { x: (tx + 0.5) * TS, y: (ty + 0.5) * TS };
  }
  check('rally: deep open water found for the unreachable test', !!deep);
  const bspotG = gd.findBuildSpot(0, 'barracks', Math.floor(gtc.x / TS), Math.floor(gtc.y / TS), 12);
  const gbar = bspotG ? gd.placeBuilding(0, 'barracks', bspotG.bx, bspotG.by, { free: true, complete: true }) : null;
  check('rally: barracks built on the island for the unreachable test', !!gbar && gbar.done);
  gd.act(0, { type: 'rally', building: gbar.id, rally: { type: 'move', x: deep.x, y: deep.y } });
  const evBefore = gd.eventSeq;
  const beforeUn = new Set(gd.units.map(u => u.id));
  check('rally: infantry queued for the unreachable rally', gd.act(0, { type: 'train', building: gbar.id, unit: 'spearman', silent: true }) === true);
  step(gd, 17, false);
  const spUn = gd.units.find(u => u.owner === 0 && u.type === 'spearman' && !beforeUn.has(u.id));
  const warnUn = gd.events.some(e => e.id > evBefore && e.pid === 0 && e.kind === 'warn' && /unreachable/i.test(e.text));
  const unOnLand = !!spUn && gd.costLand[Math.floor(spUn.y / TS) * gd.w + Math.floor(spUn.x / TS)] > 0;
  check('rally: unreachable rally point shows a warning notification', warnUn, gd.events.filter(e => e.id > evBefore && e.pid === 0).map(e => e.text).join(' | '));
  check('rally: unit with unreachable rally stops or takes the nearest reachable spot on land', !!spUn && unOnLand && (spUn.order.type === 'idle' || (spUn.order.type === 'move' && spUn.order.rally === true && Math.hypot(spUn.order.x - deep.x, spUn.order.y - deep.y) > TS * 5)), spUn ? `order=${spUn.order.type} at ${Math.round(spUn.x)},${Math.round(spUn.y)}` : 'missing');
}

// ---------- Test 11: multiplayer synchronization of rally points and armies (host act + snapshot to client)
{
  const base = {
    seed: 4242, mapType: 'continental', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 2000, startingVillagers: 3, startingScout: true, fog: true,
    players: [
      { name: 'Host', civ: 'edenmoor', team: 0, isAI: false, difficulty: 'normal', personality: 'balanced' },
      { name: 'Guest', civ: 'valdoria', team: 1, isAI: false, difficulty: 'normal', personality: 'balanced' },
    ],
  };
  const host = new Game(base);
  host.players[1].age = 3; host.players[1].resources = { food: 5000, wood: 5000, gold: 3000, stone: 2000 };
  const tcH = host.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  const tcG = host.buildings.find(b => b.owner === 1 && b.type === 'town_center');
  const gspot = host.findBuildSpot(1, 'barracks', Math.floor(tcG.x / TS), Math.floor(tcG.y / TS), 12);
  const gbar = gspot ? host.placeBuilding(1, 'barracks', gspot.bx, gspot.by, { free: true, complete: true }) : null;
  check('multiplayer: guest barracks built on the host', !!gbar && gbar.done);
  const pt = host.findFreeSpotNear(gbar.x + 4 * TS, gbar.y, false, 8, 1);
  // the net host runs g.act(pid, action) for commands from a client
  const okMove = host.act(1, { type: 'rally', building: gbar.id, rally: { type: 'move', x: pt.x, y: pt.y } });
  check('multiplayer: guest rally command accepted through the host action path', okMove === true && !!gbar.rally && gbar.rally.type === 'move' && Math.abs(gbar.rally.x - pt.x) < 1);
  check('multiplayer: players cannot set rally points on foreign buildings', host.act(1, { type: 'rally', building: tcH.id, rally: { type: 'move', x: tcH.x, y: tcH.y } }) === false && host.act(0, { type: 'rally', building: gbar.id, rally: null }) === false && gbar.rally.type === 'move');
  const clientA = new Game(base, JSON.parse(JSON.stringify(host.serialize())));
  const cbarA = clientA.byId.get(gbar.id);
  check('multiplayer: rally point reaches the client through the snapshot', !!cbarA && !!cbarA.rally && cbarA.rally.type === 'move' && Math.abs(cbarA.rally.x - pt.x) < 1 && Math.abs(cbarA.rally.y - pt.y) < 1);

  // unit produced on the host after a guest rally command carries the rally order in the next snapshot
  const beforeS1 = new Set(host.units.map(u => u.id));
  check('multiplayer: guest queues infantry at its barracks', host.act(1, { type: 'train', building: gbar.id, unit: 'spearman', silent: true }) === true);
  let sp1 = null;
  for (let i = 0; i < 700 && !sp1; i++) {
    updateGame(host, DT);
    sp1 = host.units.find(u => u.owner === 1 && u.type === 'spearman' && !beforeS1.has(u.id));
  }
  check('multiplayer: host spawns the guest unit with the rally move order', !!sp1 && sp1.order.type === 'move' && sp1.order.rally === true && Math.abs(sp1.order.x - pt.x) < 1 && Math.abs(sp1.order.y - pt.y) < 1);
  const clientB = new Game(base, JSON.parse(JSON.stringify(host.serialize())));
  const csp1 = sp1 ? clientB.byId.get(sp1.id) : null;
  check('multiplayer: client snapshot contains the spawned unit and its rally order', !!csp1 && csp1.order.type === 'move' && csp1.order.rally === true && Math.abs(csp1.order.x - pt.x) < 1 && Math.abs(clientB.byId.get(gbar.id).rally.x - pt.x) < 1 && clientB.byId.get(gbar.id).rally.type === 'move');

  // guest forms an army around a soldier that holds its post, switches the barracks rally to it, produces a soldier that joins the army on the host; client sees it too
  const gSoldier = host.addUnit('spearman', 1, pt.x, pt.y);
  host.applyOrder(1, [gSoldier.id], { type: 'guard' });
  const armyId = host.act(1, { type: 'armyCreate', units: [gSoldier.id] });
  const gArmy = host.armyById(armyId);
  check('multiplayer: guest army created through the host action path', typeof armyId === 'number' && !!gArmy && gArmy.owner === 1 && gArmy.units.includes(gSoldier.id));
  check('multiplayer: guest switches the barracks rally to the new army', host.act(1, { type: 'rally', building: gbar.id, rally: { type: 'army', armyId } }) === true && gbar.rally.type === 'army' && gbar.rally.armyId === armyId);
  const clientC = new Game(base, JSON.parse(JSON.stringify(host.serialize())));
  const cArmyC = clientC.armies.find(a => a.id === armyId);
  check('multiplayer: army and join-army rally sync to the client', !!cArmyC && cArmyC.owner === 1 && cArmyC.units.includes(gSoldier.id) && clientC.byId.get(gbar.id).rally.type === 'army' && clientC.byId.get(gbar.id).rally.armyId === armyId);
  const beforeS2 = new Set(host.units.map(u => u.id));
  check('multiplayer: second guest infantry queued for the army rally', host.act(1, { type: 'train', building: gbar.id, unit: 'spearman', silent: true }) === true);
  step(host, 24, false);
  const sp2 = host.units.find(u => u.owner === 1 && u.type === 'spearman' && !beforeS2.has(u.id));
  check('multiplayer: produced soldier joins the guest army on the host', !!sp2 && gArmy.units.includes(sp2.id) && gArmy.units.length === 2);
  const clientD = new Game(base, JSON.parse(JSON.stringify(host.serialize())));
  const cArmyD = clientD.armies.find(a => a.id === armyId);
  const csp2 = sp2 ? clientD.byId.get(sp2.id) : null;
  check('multiplayer: client snapshot shows the joined soldier and the army anchor', !!cArmyD && !!csp2 && cArmyD.units.includes(sp2.id) && cArmyD.units.length === 2 && Math.abs(cArmyD.x - gArmy.x) < 1 && Math.abs(cArmyD.y - gArmy.y) < 1);
}

// ---------- Test 12: road-aware pathfinding — weighted A* costs, ownership, borders, replanning, caching
{
  const baseCfg = (over = {}) => ({
    seed: 31, mapType: 'continental', mapSize: 64, gameSpeed: 1, victory: ['wonder'], startResources: 200,
    startingVillagers: 1, startingScout: false, fog: false,
    players: [
      { name: 'Road A', civ: 'edenmoor', team: 0, isAI: false },
      { name: 'Road B', civ: 'grimhold', team: 1, isAI: false },
    ], ...over,
  });
  // Flat test board: all grass, no resources or buildings, one parked villager per player so nobody is eliminated.
  const board = (over = {}) => {
    const g = new Game(baseCfg(over));
    for (const u of g.units.slice()) g.removeUnit(u, { silent: true });
    for (const b of g.buildings.slice()) g.removeBuilding(b, false, true);
    for (const r of g.resources.slice()) g.removeResource(r);
    for (const a of g.animals) { a.dead = true; g.byId.delete(a.id); }
    g.animals.length = 0;
    const n = g.w * g.h;
    for (let i = 0; i < n; i++) { g.terrain[i] = T.GRASS; g.blockLand[i] = 0; g.blockShip[i] = 0; g.gateOwner[i] = 0; g.resAt[i] = 0; }
    for (let i = 0; i < n; i++) g.refreshTile(i);
    if (!g.roadAt || g.roadAt.length !== n) g.roadAt = new Uint8Array(n); else g.roadAt.fill(0);
    g.roadKey = '0:0';
    g.invalidatePaths(true, null);
    g.players.forEach((p, i) => {
      p.autoAssign = false;
      const d = g.addUnit('villager', i, (g.w - 2 - i * 2 + 0.5) * TS, (g.h - 2 + 0.5) * TS);
      d.stance = 'hold';
    });
    return g;
  };
  const put = (g, tx, ty, t) => { g.terrain[ty * g.w + tx] = t; g.refreshTile(ty * g.w + tx); };
  const paint = (g, owner, pts) => { for (const [x, y] of pts) if (x >= 0 && y >= 0 && x < g.w && y < g.h) g.roadAt[y * g.w + x] = owner + 1; };
  const spawn = (g, type, owner, tx, ty) => g.addUnit(type, owner, (tx + 0.5) * TS, (ty + 0.5) * TS);
  const travel = (g, u, gx, gy, maxT = 90, onTick = null) => {
    if (!g.applyOrder(u.owner, [u.id], { type: 'move', x: (gx + 0.5) * TS, y: (gy + 0.5) * TS })) return maxT;
    let t = 0;
    while (t < maxT && u.order.type !== 'idle') {
      if (onTick) onTick(t, u);
      updateGame(g, DT); t += DT;
    }
    return u.order.type === 'idle' ? t : maxT;
  };
  const f2 = (v) => Number(v).toFixed(2);

  // --- 12a: cost components, caching, ownership, terrain modifiers, blocked terrain, water, real road rebuilds
  {
    const g = board();
    put(g, 15, 20, T.FOREST); put(g, 16, 20, T.SAND); put(g, 17, 20, T.HILL);
    const gv = g.pathGrid(0, 'villager'), gc = g.pathGrid(0, 'cavalry'), gs = g.pathGrid(0, 'siege');
    const fi = 20 * g.w + 15, si = 20 * g.w + 16, hi = 20 * g.w + 17;
    check('road-aware: path cost grid is cached while the path epoch is unchanged', g.pathGrid(0, 'villager') === gv && g.pathCostFor(0, 'villager') === gv.arr && gv.epoch === g.pathEpoch);
    check('road-aware: unit-class terrain modifiers shape path costs (siege > cavalry > villager in forest; cavalry faster in sand)',
      gs.arr[fi] > gc.arr[fi] && gc.arr[fi] > gv.arr[fi] && gc.arr[si] < gv.arr[si] && gs.arr[hi] > gv.arr[hi],
      `forest vill/cav/siege=${f2(gv.arr[fi])}/${f2(gc.arr[fi])}/${f2(gs.arr[fi])} sand cav/vill=${f2(gc.arr[si])}/${f2(gv.arr[si])}`);
    put(g, 20, 20, T.WATER); put(g, 21, 20, T.MOUNTAIN);
    g.addResource('tree', 22, 20, 100, true);
    g.invalidatePaths(false);
    const gv2 = g.pathCostFor(0, 'villager'), gn2 = g.pathGrid(0, 'naval');
    check('road-aware: blocked terrain, mountains, water and trees have zero land cost',
      gv2[20 * g.w + 20] === 0 && gv2[20 * g.w + 21] === 0 && gv2[20 * g.w + 22] === 0 && gv2[20 * g.w + 23] > 0);
    check('road-aware: ships use the water cost grid (water open, land blocked)', gn2.arr[20 * g.w + 20] > 0 && gn2.arr[20 * g.w + 23] === 0);
    const boat = spawn(g, 'transport_ship', 0, 20, 20);
    check('road-aware: ship units select the naval path class', g.pathClassFor(boat) === 'naval' && g.pathGridFor(boat).arr[20 * g.w + 20] > 0);
    paint(g, 0, [[10, 20], [11, 20]]);
    paint(g, 1, [[12, 20], [15, 20]]);
    g.invalidatePaths(true, null);
    const ownGrid = g.pathGrid(0, 'villager'), otherGrid = g.pathGrid(1, 'villager');
    const ow = 20 * g.w + 10, fw = 20 * g.w + 12;
    check('road-aware: own road lowers cost by roadSpeed, foreign road gives no bonus',
      Math.abs(ownGrid.arr[ow] - 1 / BALANCE.roadSpeed) < 1e-4 && Math.abs(ownGrid.arr[fw] - 1) < 1e-4 &&
      Math.abs(otherGrid.arr[ow] - 1) < 1e-4 && Math.abs(otherGrid.arr[fw] - 1 / BALANCE.roadSpeed) < 1e-4,
      `p0 own=${f2(ownGrid.arr[ow])} foreign=${f2(ownGrid.arr[fw])}`);
    check('road-aware: changing roads invalidates the cached cost grid', ownGrid !== gv && ownGrid.epoch === g.pathEpoch);

    // real roads from two completed buildings and removal of one building
    const gb = board();
    gb.placeBuilding(0, 'town_center', 18, 24, { free: true, complete: true });
    const shop = gb.placeBuilding(0, 'storehouse', 26, 24, { free: true, complete: true });
    gb.refreshRoads();
    const roadTiles = gb.roadAt.reduce((s, v) => s + (v ? 1 : 0), 0);
    const firstRoad = gb.roadAt.findIndex((v, i) => v === 1 && gb.costLand[i] > 0);
    const before = gb.pathGrid(0, 'villager'), beforeOther = gb.pathGrid(1, 'villager');
    const e0 = gb.pathEpoch, rE0 = gb.routeEpoch;
    check('road-aware: completed buildings generate real road tiles that lower only the owner\'s cost',
      roadTiles > 0 && firstRoad >= 0 && before.arr[firstRoad] < 0.9 && Math.abs(beforeOther.arr[firstRoad] - before.arr[firstRoad]) > 0.05,
      `tiles=${roadTiles} own=${f2(before.arr[firstRoad])} other=${f2(beforeOther.arr[firstRoad])}`);
    gb.removeBuilding(shop, false, true);
    gb.refreshRoads();
    check('road-aware: removing a building rebuilds roads and bumps path and route epochs',
      gb.pathEpoch > e0 && gb.routeEpoch > rE0 && gb.pathGrid(0, 'villager') !== before && gb.roadAt.reduce((s, v) => s + (v ? 1 : 0), 0) === 0,
      `epoch ${e0}->${gb.pathEpoch}, route ${rE0}->${gb.routeEpoch}`);
  }

  // --- 12b: direct route without roads vs longer route with roads, absurd detour, foreign-owned road
  let tPlain20 = 0, tRoad20 = 0;
  {
    const gp = board(); const up = spawn(gp, 'villager', 0, 8, 20);
    tPlain20 = travel(gp, up, 28, 20);
    check('road-aware: direct route without roads gives the plain travel-time baseline', tPlain20 > 10 && tPlain20 < 12 && up.order.type === 'idle', `${f2(tPlain20)}s for 20 tiles`);

    const gr = board(); const ur = spawn(gr, 'villager', 0, 8, 20);
    for (let x = 8; x <= 28; x++) paint(gr, 0, [[x, 19]]);
    paint(gr, 0, [[8, 20], [28, 20]]);
    gr.invalidatePaths(true, null);
    let sawRoad = 0, distTiles = 0, px = ur.x, py = ur.y;
    tRoad20 = travel(gr, ur, 28, 20, 90, () => {
      distTiles += Math.hypot(ur.x - px, ur.y - py) / TS; px = ur.x; py = ur.y;
      if (Math.floor(ur.y / TS) === 19) sawRoad++;
    });
    check('road-aware: longer route with a road is chosen and is faster in simulated travel time',
      tRoad20 < tPlain20 - 0.4 && sawRoad > 150 && distTiles > 20.0,
      `plain=${f2(tPlain20)}s road=${f2(tRoad20)}s distance=${f2(distTiles)} tiles roadTicks=${sawRoad}`);

    // a huge detour to reach a road is not worth it
    const gl = board(); const ul = spawn(gl, 'villager', 0, 8, 20);
    for (let x = 8; x <= 28; x++) paint(gl, 0, [[x, 15]]);
    for (let y = 15; y <= 20; y++) { paint(gl, 0, [[8, y]]); paint(gl, 0, [[28, y]]); }
    gl.invalidatePaths(true, null);
    let minY = 99;
    const tLong = travel(gl, ul, 28, 20, 90, () => { minY = Math.min(minY, Math.floor(ul.y / TS)); });
    check('road-aware: a road that needs an absurd detour is ignored', minY >= 19 && tLong < tPlain20 + 0.5, `minY=${minY} time=${f2(tLong)}s`);

    // roads of another civilization give neither cost bonus nor travel-time bonus
    const gf = board(); const uf = spawn(gf, 'villager', 0, 8, 20);
    for (let x = 8; x <= 28; x++) paint(gf, 1, [[x, 19]]);
    paint(gf, 1, [[8, 20], [28, 20]]);
    gf.invalidatePaths(true, null);
    let sawForeign = 0;
    const tForeign = travel(gf, uf, 28, 20, 90, () => { if (Math.floor(uf.y / TS) === 19) sawForeign++; });
    check('road-aware: a road owned by another civilization is not used and gives no speed bonus',
      sawForeign === 0 && tForeign > tPlain20 - 0.25 && tForeign < tPlain20 + 0.25,
      `foreign=${f2(tForeign)}s plain=${f2(tPlain20)}s detourTicks=${sawForeign}`);
  }

  // --- 12c: route with multiple terrain types (hills, dirt, grass, sand, forest floor) and a road
  {
    const mkMixed = (withRoad) => {
      const g = board(); const u = spawn(g, 'villager', 0, 8, 19);
      for (let x = 9; x <= 27; x++) for (let y = 18; y <= 20; y++) put(g, x, y, T.HILL);
      for (let x = 9; x <= 27; x++) {
        const k = x % 4;
        put(g, x, 18, k === 0 ? T.DIRT : k === 1 ? T.GRASS : k === 2 ? T.SAND : T.FOREST);
      }
      put(g, 8, 18, T.DIRT); put(g, 8, 19, T.DIRT); put(g, 28, 18, T.DIRT); put(g, 28, 19, T.DIRT);
      if (withRoad) {
        for (let x = 8; x <= 28; x++) paint(g, 0, [[x, 18]]);
        paint(g, 0, [[8, 19], [28, 19]]);
      }
      g.invalidatePaths(true, null);
      return { g, u };
    };
    let m = mkMixed(false);
    let hillTicks = 0;
    const tNoRoad = travel(m.g, m.u, 28, 19, 60, () => { if (m.g.terrain[Math.floor(m.u.y / TS) * m.g.w + Math.floor(m.u.x / TS)] === T.HILL) hillTicks++; });
    m = mkMixed(true);
    const kinds = new Set(); let roadTicks = 0;
    const tMix = travel(m.g, m.u, 28, 19, 60, () => {
      const i = Math.floor(m.u.y / TS) * m.g.w + Math.floor(m.u.x / TS);
      kinds.add(m.g.terrain[i]); if (m.g.roadAt[i] === 1) roadTicks++;
    });
    check('road-aware: mixed-terrain routing avoids expensive hills when possible', hillTicks === 0 && tNoRoad > 11, `noRoad=${f2(tNoRoad)}s hillTicks=${hillTicks}`);
    check('road-aware: mixed-terrain road route is used end to end and faster in simulated time',
      roadTicks > 200 && kinds.size >= 3 && kinds.has(T.DIRT) && kinds.has(T.SAND) && kinds.has(T.FOREST) && tMix < tNoRoad - 1,
      `road=${f2(tMix)}s noRoad=${f2(tNoRoad)}s kinds=${kinds.size} roadTicks=${roadTicks}`);
  }

  // --- 12d: closed diplomatic borders and changed relations trigger route recalculation
  {
    const mkBorder = (rel) => {
      const g = board();
      g.nationAt = new Uint8Array(g.w * g.h).fill(255);
      for (let y = 4; y <= 20; y++) for (let x = 12; x <= 15; x++) g.nationAt[y * g.w + x] = 1;
      g.landCostCache = new Map();
      g.setRel(0, 1, rel);
      g.invalidatePaths(true, null);
      return g;
    };
    const countRealm = (g, tx, ty) => Math.floor(ty / TS) >= 0 && g.nationAt[Math.floor(ty / TS) * g.w + Math.floor(tx / TS)] === 1;
    const gp = mkBorder('peace');
    const up = spawn(gp, 'villager', 0, 5, 12);
    let inRealmP = 0;
    const tPeace = travel(gp, up, 25, 12, 90, (_, u) => { if (countRealm(gp, u.x, u.y)) inRealmP++; });
    const closedCost = gp.pathCostFor(0, 'villager')[12 * gp.w + 13];
    check('road-aware: closed diplomatic border removes foreign realm tiles from the path cost grid', closedCost === 0 && gp.pathCostFor(0, 'villager')[12 * gp.w + 5] > 0);
    check('road-aware: at peace a unit detours around the closed realm and never enters it', inRealmP === 0 && tPeace > tPlain20 + 3, `peace=${f2(tPeace)}s inRealmTicks=${inRealmP}`);

    // war is declared mid-route: replan straight through the opened border
    const gw = mkBorder('peace');
    const uw = spawn(gw, 'villager', 0, 5, 12);
    let warAt = 0, inRealmW = 0;
    const tOpen = travel(gw, uw, 25, 12, 90, (tt, u) => {
      if (tt >= 2 && !warAt) { warAt = tt; gw.setRel(0, 1, 'war'); }
      if (warAt && countRealm(gw, u.x, u.y)) inRealmW++;
    });
    check('road-aware: opening the border mid-route replans through it and cuts travel time',
      inRealmW > 0 && tOpen < tPeace - 2 && gw.pathCostFor(0, 'villager')[12 * gw.w + 13] > 0,
      `open=${f2(tOpen)}s peace=${f2(tPeace)}s inRealmTicks=${inRealmW}`);

    // peace is signed mid-route: replan around the newly closed border
    const gc = mkBorder('war');
    const uc = spawn(gc, 'villager', 0, 5, 12);
    let closedAt = 0, inRealmC = 0;
    const tClose = travel(gc, uc, 25, 12, 90, (tt, u) => {
      if (tt >= 2 && !closedAt) { closedAt = tt; gc.setRel(0, 1, 'peace'); }
      if (closedAt && countRealm(gc, u.x, u.y)) inRealmC++;
    });
    check('road-aware: closing the border mid-route replans around it and never enters the realm',
      closedAt > 0 && inRealmC === 0 && tClose > tPlain20 + 2 && uc.order.type === 'idle',
      `close=${f2(tClose)}s inRealmTicks=${inRealmC}`);
  }

  // --- 12e: newly built road, destroyed road, hysteresis and route stability
  {
    // newly built road appears ahead mid-route
    const gn = board(); const un = spawn(gn, 'villager', 0, 8, 20);
    gn.applyOrder(0, [un.id], { type: 'move', x: 28.5 * TS, y: 20.5 * TS });
    let built = false, sawNew = 0, switches = 0, refAtBuild = null, tNew = 0;
    while (tNew < 90 && un.order.type !== 'idle') {
      if (!built && tNew >= 1.0) {
        built = true;
        for (let x = 8; x <= 28; x++) paint(gn, 0, [[x, 19]]);
        paint(gn, 0, [[8, 20], [28, 20]]);
        gn.invalidatePaths(true, { x0: 8, y0: 19, x1: 28, y1: 20 });
        refAtBuild = un.path;
      }
      if (built && Math.floor(un.y / TS) === 19) sawNew++;
      if (built && refAtBuild && un.path.length && un.path !== refAtBuild) { switches++; refAtBuild = un.path; }
      updateGame(gn, DT); tNew += DT;
    }
    check('road-aware: a newly built road mid-route triggers a faster replan',
      built && switches >= 1 && sawNew > 100 && tNew < tPlain20 - 0.5,
      `newRoad=${f2(tNew)}s plain=${f2(tPlain20)}s switches=${switches} roadTicks=${sawNew}`);

    // road destroyed ahead near the goal: replan cuts the corner; compact detour road vs plain baseline
    const mkDetour = () => {
      const g = board(); const u = spawn(g, 'villager', 0, 8, 22);
      for (let x = 8; x <= 44; x++) paint(g, 0, [[x, 20]]);
      for (let y = 20; y <= 22; y++) { paint(g, 0, [[8, y]]); paint(g, 0, [[44, y]]); }
      g.invalidatePaths(true, null);
      return { g, u };
    };
    const gPlain36 = board(); const uPlain36 = spawn(gPlain36, 'villager', 0, 8, 22);
    const tPlain36 = travel(gPlain36, uPlain36, 44, 22);
    let m = mkDetour();
    let sawDetour = 0;
    const tRoad36 = travel(m.g, m.u, 44, 22, 90, () => { if (Math.floor(m.u.y / TS) === 20) sawDetour++; });
    m = mkDetour();
    const gd = m.g, ud = m.u;
    gd.applyOrder(0, [ud.id], { type: 'move', x: 44.5 * TS, y: 22.5 * TS });
    let cut = false, cutSwitches = 0, cutRef = null, yAt42 = 0, tCut = 0;
    while (tCut < 90 && ud.order.type !== 'idle') {
      if (!cut && Math.floor(ud.y / TS) === 20 && ud.x >= 40 * TS) {
        cut = true;
        for (let x = 40; x <= 44; x++) gd.roadAt[20 * gd.w + x] = 0;
        for (let y = 20; y <= 22; y++) gd.roadAt[y * gd.w + 44] = 0;
        gd.invalidatePaths(true, { x0: 40, y0: 20, x1: 44, y1: 22 });
        cutRef = ud.path;
      }
      if (cut && cutRef && ud.path.length && ud.path !== cutRef) { cutSwitches++; cutRef = ud.path; }
      if (cut && !yAt42 && ud.x > 42.5 * TS) yAt42 = ud.y / TS;
      updateGame(gd, DT); tCut += DT;
    }
    check('road-aware: a compact road detour is faster than the plain route in simulated time',
      sawDetour > 200 && tRoad36 < tPlain36 - 1, `road=${f2(tRoad36)}s plain=${f2(tPlain36)}s detourTicks=${sawDetour}`);
    check('road-aware: a destroyed road ahead triggers a replan and a changed route time',
      cut && cutSwitches >= 1 && yAt42 > 21 && tCut >= tRoad36 && tCut < tPlain36 - 0.5,
      `intact=${f2(tRoad36)}s destroyed=${f2(tCut)}s plain=${f2(tPlain36)}s switches=${cutSwitches} yAt42=${f2(yAt42)}`);

    // hysteresis: a road that would only save <5% of the remaining route does not replace the current route,
    // while a clearly better road does; repeated world updates on symmetric roads never flip the route.
    const tryRoadRow = (row) => {
      const g = board(); const u = spawn(g, 'villager', 0, 8, 20);
      g.applyOrder(0, [u.id], { type: 'move', x: 30.5 * TS, y: 20.5 * TS });
      let laid = false, sawRow = 0, sw = 0, last = null, t = 0;
      while (t < 60 && u.order.type !== 'idle') {
        if (!laid && t >= 1.0) {
          laid = true;
          for (let x = 10; x <= 30; x++) paint(g, 0, [[x, row]]);
          for (let y = row; y <= 20; y++) { paint(g, 0, [[10, y]]); paint(g, 0, [[30, y]]); }
          g.invalidatePaths(true, { x0: 10, y0: row, x1: 30, y1: 20 });
        }
        if (laid && Math.floor(u.y / TS) === row) sawRow++;
        if (u.path.length && u.path !== last) { sw++; last = u.path; }
        updateGame(g, DT); t += DT;
      }
      return { t, sawRow, sw };
    };
    const near = tryRoadRow(18), good = tryRoadRow(19);
    check('road-aware: hysteresis keeps the current route when a new road gives only a small gain',
      near.sawRow === 0 && near.sw === 1, `small-gain route row=${near.sawRow} switches=${near.sw} time=${f2(near.t)}s`);
    check('road-aware: a clearly better new road replaces the route once',
      good.sawRow > 100 && good.sw >= 2 && good.t < near.t - 0.5, `better-row ticks=${good.sawRow} switches=${good.sw} time=${f2(good.t)}s`);

    const gs = board(); const us = spawn(gs, 'villager', 0, 8, 20);
    for (let x = 8; x <= 28; x++) { paint(gs, 0, [[x, 19]]); paint(gs, 0, [[x, 21]]); }
    paint(gs, 0, [[8, 20], [28, 20]]);
    gs.invalidatePaths(true, null);
    let symSw = 0, symLast = null, nextBump = 0.4;
    const tSym = travel(gs, us, 28, 20, 60, (tt) => {
      if (tt >= nextBump) { nextBump += 0.4; gs.invalidatePaths(true, { x0: 8, y0: 19, x1: 28, y1: 21 }); }
      if (us.path.length && us.path !== symLast) { symSw++; symLast = us.path; }
    });
    check('road-aware: repeated world updates with equal routes never flip the unit back and forth',
      symSw === 1 && tSym < tPlain20 - 0.4, `switches=${symSw} time=${f2(tSym)}s`);
  }

  // --- 12f: large map with several possible routes + deterministic result
  {
    const runLarge = () => {
      const g = board({ mapSize: 144 }); const u = spawn(g, 'villager', 0, 10, 70);
      for (let x = 10; x <= 130; x++) for (let y = 69; y <= 71; y++) put(g, x, y, T.HILL);
      for (let x = 10; x <= 130; x++) { paint(g, 0, [[x, 68]]); paint(g, 0, [[x, 66]]); }
      for (let y = 66; y <= 70; y++) { paint(g, 0, [[10, y]]); paint(g, 0, [[130, y]]); }
      g.invalidatePaths(true, null);
      let minY = 999, maxY = 0;
      const t = travel(g, u, 130, 70, 180, () => { const ty = Math.floor(u.y / TS); if (ty < minY) minY = ty; if (ty > maxY) maxY = ty; });
      return { t, minY, maxY };
    };
    const gp = board({ mapSize: 144 }); const up = spawn(gp, 'villager', 0, 10, 70);
    const tPlainLarge = travel(gp, up, 130, 70, 180);
    const l1 = runLarge(), l2 = runLarge();
    check('road-aware: on a large map with several road routes the fastest route is chosen',
      l1.minY === 68 && l1.maxY <= 70 && l1.t < tPlainLarge - 3,
      `near-road=${f2(l1.t)}s plain=${f2(tPlainLarge)}s minY=${l1.minY} maxY=${l1.maxY}`);
    check('road-aware: large-map routing is deterministic',
      l1.t === l2.t && l1.minY === l2.minY && l1.maxY === l2.maxY,
      `run1=${f2(l1.t)}s run2=${f2(l2.t)}s`);
  }

  // --- 12g: formation movement, villager resource/drop-off trips, AI army attack-move on roads
  {
    const gf = board();
    for (let x = 8; x <= 28; x++) paint(gf, 0, [[x, 19]]);
    paint(gf, 0, [[8, 20], [28, 20]]);
    gf.invalidatePaths(true, null);
    const a = gf.addUnit('spearman', 0, 8.5 * TS, 20.2 * TS);
    const b = gf.addUnit('spearman', 0, 8.5 * TS, 20.8 * TS);
    gf.applyOrder(0, [a.id, b.id], { type: 'move', x: 28.5 * TS, y: 20.5 * TS, form: 'line' });
    const da = Math.hypot(a.dest.x - b.dest.x, a.dest.y - b.dest.y) / TS;
    let tForm = 0, formRoad = 0;
    while (tForm < 40 && (a.order.type !== 'idle' || b.order.type !== 'idle')) {
      if (Math.floor(a.y / TS) === 19 || Math.floor(b.y / TS) === 19) formRoad++;
      updateGame(gf, DT); tForm += DT;
    }
    const aOff = Math.hypot(a.x - a.dest.x, a.y - a.dest.y), bOff = Math.hypot(b.x - b.dest.x, b.y - b.dest.y);
    check('road-aware: formation movement keeps distinct slots and both units arrive over the road',
      a.order.type === 'idle' && b.order.type === 'idle' && da > 0.5 && aOff < 22 && bOff < 22 && formRoad > 100,
      `time=${f2(tForm)}s slotDist=${f2(da)} tiles off=${f2(aOff)}/${f2(bOff)}px roadTicks=${formRoad}`);

    const runGather = (withRoad) => {
      const g = board();
      g.placeBuilding(0, 'town_center', 8, 10, { free: true, complete: true });
      g.refreshRoads();
      const tree = g.addResource('tree', 26, 11, 500, true);
      const v = g.addUnit('villager', 0, 12.5 * TS, 11.5 * TS);
      if (withRoad) for (let x = 12; x <= 25; x++) paint(g, 0, [[x, 11]]);
      g.invalidatePaths(true, null);
      const startWood = g.players[0].resources.wood;
      const ok = g.applyOrder(0, [v.id], { type: 'gather', targetId: tree.id });
      let t = 0;
      while (t < 45 && g.players[0].resources.wood <= startWood) { updateGame(g, DT); t += DT; }
      return { ok, first: g.players[0].resources.wood > startWood ? t : 0 };
    };
    const gnr = runGather(false), grd = runGather(true);
    check('road-aware: villagers use roads between resource and drop-off and deliver sooner',
      gnr.ok && grd.ok && gnr.first > 0 && grd.first > 0 && grd.first < gnr.first - 0.5,
      `noRoad=${f2(gnr.first)}s road=${f2(grd.first)}s`);

    const runAiArmy = (withRoad) => {
      const g = board({ players: [{ name: 'Road A', civ: 'edenmoor', team: 0, isAI: false }, { name: 'Road B', civ: 'grimhold', team: 1, isAI: true }] });
      const u = spawn(g, 'spearman', 1, 8, 20);
      if (withRoad) {
        for (let x = 8; x <= 28; x++) paint(g, 1, [[x, 19]]);
        paint(g, 1, [[8, 20], [28, 20]]);
      }
      g.invalidatePaths(true, null);
      const okAi = g.act(1, { type: 'order', units: [u.id], order: { type: 'attackMove', x: 28.5 * TS, y: 20.5 * TS }, silent: true });
      let t = 0, saw = 0;
      while (t < 60 && u.order.type !== 'idle') {
        if (Math.floor(u.y / TS) === 19) saw++;
        updateGame(g, DT); t += DT;
      }
      return { okAi, t, saw, idle: u.order.type === 'idle' };
    };
    const ap = runAiArmy(false), ar = runAiArmy(true);
    check('road-aware: AI armies attack-move along their own roads when that is faster',
      ap.okAi && ar.okAi && ap.idle && ar.idle && ar.saw > 100 && ar.t < ap.t - 0.4,
      `plain=${f2(ap.t)}s road=${f2(ar.t)}s roadTicks=${ar.saw}`);
  }
}

// ---------- Test 13: civilization balance statistics and automated match framework
{
  check('balance: ten civilizations exist with unique units, unique techs and mods',
    CIVS.length === 10 && CIVS.every(c => UNITS[c.uniqueUnit] && UNITS[c.uniqueUnit].civ === c.id && TECHS.some(t => t.id === c.uniqueTech && t.civ === c.id) && TECHS.some(t => t.id === c.doctrineTech && t.civ === c.id) && c.mods && Object.keys(c.mods).length > 0),
    `civs=${CIVS.length}`);
  let rrTotal = 0, rrDuplicates = 0;
  const seenPairs = new Set();
  for (let round = 0; round < CIVS.length - 1; round++) {
    const pairs = pairingRound(round);
    rrTotal += pairs.length;
    const flat = pairs.flat();
    if (new Set(flat).size !== CIVS.length || flat.length !== CIVS.length) rrDuplicates++;
    for (const [a, b] of pairs) { const k = a < b ? a + ':' + b : b + ':' + a; if (seenPairs.has(k)) rrDuplicates++; seenPairs.add(k); }
  }
  check('balance: pairing schedule covers every civilization once per round and every pair once',
    rrTotal === 45 && rrDuplicates === 0 && seenPairs.size === 45, `pairs=${seenPairs.size}, duplicates=${rrDuplicates}`);
  const allScenarios = [...BALANCE_TEST.scenarios, ...(BALANCE_TEST.multiplayerScenarios || [])];
  const dim = (fn) => new Set(allScenarios.map(fn));
  check('balance: scenario matrix covers map types, map sizes, personalities, difficulties and starting resources',
    dim(s => s.mapType).size >= 7 && dim(s => s.mapSize).size >= 4 && dim(s => s.personality || (s.mixedSides || []).join('/')).size >= 5 && dim(s => s.difficulty).size >= 4 && dim(s => s.startResources).size >= 4 && BALANCE_TEST.repeat >= 2,
    `maps=${dim(s => s.mapType).size} sizes=${dim(s => s.mapSize).size} res=${dim(s => s.startResources).size}`);

  const bg = new Game({
    seed: 99, mapType: 'plains', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 1000,
    startingVillagers: 5, startingScout: false, fog: false,
    players: [
      { name: 'Stats A', civ: 'edenmoor', team: 0, isAI: false },
      { name: 'Stats B', civ: 'kaldmark', team: 1, isAI: false },
    ],
  });
  const p0 = bg.players[0], p1 = bg.players[1];
  const spent0 = p0.stats.spentTotal;
  bg.pay(0, { food: 50, wood: 25 });
  const paidOk = p0.stats.spentTotal === spent0 + 75 && p0.stats.spent.food >= 50 && p0.stats.spent.wood >= 25;
  bg.refund(0, { food: 50, wood: 25 }, 1);
  const refundOk = p0.stats.spentTotal === spent0;
  check('balance stats: pay records resources spent and refund removes the paid cost', paidOk && refundOk, `spent=${p0.stats.spentTotal}`);

  // Construct a real house with a villager -> constructed, builtByType.
  const btc = bg.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  const btx = Math.floor(btc.x / TS), bty = Math.floor(btc.y / TS);
  const hspot = bg.findBuildSpot(0, 'house', btx, bty, 10);
  const bv = bg.units.find(u => u.owner === 0 && u.type === 'villager');
  const houseId = hspot ? bg.act(0, { type: 'place', btype: 'house', tx: hspot.bx, ty: hspot.by, builders: [bv.id] }) : 0;
  step(bg, 25, false);
  const house = typeof houseId === 'number' ? bg.byId.get(houseId) : null;
  check('balance stats: completed construction increments constructed and builtByType',
    !!house && house.done && p0.stats.constructed >= 1 && p0.stats.builtByType.house >= 1 
    , `constructed=${p0.stats.constructed}, house=${p0.stats.builtByType.house || 0}`);

  // Train a villager -> producedByType.villager and villagersProduced (starting villagers are not counted).
  const startVill = p0.stats.villagersProduced;
  const qv = bg.act(0, { type: 'train', building: btc.id, unit: 'villager', silent: true });
  step(bg, 18, false);
  check('balance stats: trained villagers are counted separately from starting villagers',
    qv && p0.stats.villagersProduced === startVill + 1 && p0.stats.producedByType.villager === startVill + 1,
    `produced=${p0.stats.villagersProduced}`);

  // Advance age -> ageTimes[1] records the completion time.
  const ageAct = bg.act(0, { type: 'age', building: btc.id, silent: true });
  step(bg, 32, false);
  check('balance stats: age advance records the completion time', ageAct && p0.age === 1 && p0.stats.ageTimes[1] > 0, `age=${p0.age}, t=${p0.stats.ageTimes[1] ? p0.stats.ageTimes[1].toFixed(1) : 'none'}`);

  // Research at the Town Center -> techs list and count.
  const resAct = bg.act(0, { type: 'research', building: btc.id, tech: 'civic_planning', silent: true });
  step(bg, 28, false);
  check('balance stats: completed technologies are recorded in the tech list',
    resAct && p0.researched.includes('civic_planning') && p0.stats.techs.includes('civic_planning') && p0.stats.research >= 1,
    `techs=${p0.stats.techs.join(',')}`);

  // Train a military unit from a free barracks -> militaryProduced and producedByType.
  const barSpot = bg.findBuildSpot(0, 'barracks', btx, bty, 12);
  const bar = barSpot ? bg.placeBuilding(0, 'barracks', barSpot.bx, barSpot.by, { free: true, complete: true }) : null;
  const qm = bar ? bg.act(0, { type: 'train', building: bar.id, unit: 'spearman', silent: true }) : false;
  step(bg, 18, false);
  check('balance stats: trained military units increment militaryProduced and producedByType',
    !!bar && qm && p0.stats.militaryProduced >= 1 && p0.stats.producedByType.spearman === 1,
    `military=${p0.stats.militaryProduced}, spearman=${p0.stats.producedByType.spearman || 0}`);

  // Military losses vs villager losses.
  const foeMil = bg.addUnit('spearman', 1, p1.startX + 70, p1.startY + 70);
  const beforeMilLost = p1.stats.militaryLost;
  bg.removeUnit(foeMil);
  const foeVill = bg.units.find(u => u.owner === 1 && u.type === 'villager');
  const afterMilLost = p1.stats.militaryLost;
  if (foeVill) bg.removeUnit(foeVill);
  check('balance stats: military losses count combat units, not villagers',
    p1.stats.militaryLost === afterMilLost && afterMilLost === beforeMilLost + 1 && p1.stats.militaryLostByType.spearman === 1 && p1.stats.militaryLost === afterMilLost,
    `militaryLost=${p1.stats.militaryLost}, villagerLoss=${foeVill ? 'ok' : 'none'}`);

  // Territory counts: deterministic land control for normal maps and kingdom land on Europe — Nations.
  const t0 = bg.territoryCounts(), t1 = bg.territoryCounts();
  const tSum = t0.reduce((a, b) => a + b, 0);
  check('balance stats: territory counts are deterministic and cover owned land',
    JSON.stringify(t0) === JSON.stringify(t1) && tSum > 0 && t0[0] > 0 && t0[1] > 0,
    `tiles=${t0.join('/')}`);
  const ng = new Game({
    seed: 11, mapType: 'europe_nations', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 200,
    startingVillagers: 3, startingScout: true, fog: true,
    players: CIVS.slice(0, 8).map((c, i) => ({ name: c.name, civ: c.id, team: i, isAI: true, difficulty: 'normal', personality: 'balanced' })),
  });
  const nt = ng.territoryCounts();
  check('balance stats: Europe — Nations territory uses the eight kingdom borders',
    nt.length === 8 && nt.every(v => v > 0) && nt.reduce((a, b) => a + b, 0) > 0,
    `kingdomTiles=${nt.join('/')}`);

  // Save/load keeps the new statistics.
  const snapB = JSON.parse(JSON.stringify(bg.serialize()));
  const bg2 = new Game({ seed: 99, mapType: 'plains', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 1000, startingVillagers: 5, startingScout: false, fog: false,
    players: [{ name: 'Stats A', civ: 'edenmoor', team: 0, isAI: false }, { name: 'Stats B', civ: 'kaldmark', team: 1, isAI: false }] }, snapB);
  check('balance stats: save and load keep spent, production, losses and age timing',
    bg2.players[0].stats.spentTotal === p0.stats.spentTotal && bg2.players[0].stats.militaryProduced === p0.stats.militaryProduced && bg2.players[0].stats.ageTimes[1] === p0.stats.ageTimes[1] && bg2.players[1].stats.militaryLost === p1.stats.militaryLost && bg2.players[0].stats.techs.includes('civic_planning'),
    `spent=${bg2.players[0].stats.spentTotal}`);

  // Civilization bonuses must be active from the first second, including extra starting resources.
  const civG = new Game({ seed: 7, mapType: 'plains', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 200, startingVillagers: 3, startingScout: true, fog: false,
    players: [{ name: 'Bonus A', civ: 'edenmoor', team: 0, isAI: false }, { name: 'Bonus B', civ: 'aurelia', team: 1, isAI: false }] });
  check('balance stats: civilization bonuses apply at match start (gather, trade, starting resources)',
    Math.abs(civG.players[0].bonus.gather.food - 1.05) < 1e-9 && Math.abs(civG.players[1].bonus.tradeProfit - 1.35) < 1e-9 &&
    Math.round(civG.players[0].resources.food) === 250 && Math.round(civG.players[0].resources.wood) === 250 &&
    Math.round(civG.players[0].resources.gold) === 125 && Math.round(civG.players[0].resources.stone) === 125,
    `food=${Math.round(civG.players[0].resources.food)}, trade=${civG.players[1].bonus.tradeProfit}`);

  // Trade income collection and Aurelia's trade bonus on an identical route.
  const tradeRun = (civ) => {
    const tg = new Game({ seed: 5, mapType: 'plains', mapSize: 64, gameSpeed: 1, victory: ['conquest'], startResources: 200, startingVillagers: 3, startingScout: true, fog: false,
      players: [{ name: 'Trade A', civ, team: 0, isAI: false }, { name: 'Trade B', civ: 'kaldmark', team: 1, isAI: false }] });
    const tc = tg.buildings.find(b => b.owner === 0 && b.type === 'town_center');
    const tx = Math.floor(tc.x / TS), ty = Math.floor(tc.y / TS);
    const spots = [];
    for (let r = 10; r <= 18; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const d = Math.hypot((tx + dx + 1) * TS - tc.x, (ty + dy + 1) * TS - tc.y);
        if (d >= (BALANCE.tradeMinDist + 2) * TS && tg.canPlace(0, 'market', tx + dx, ty + dy)) spots.push({ bx: tx + dx, by: ty + dy, d });
      }
    }
    const spot = spots.sort((a, b) => b.d - a.d)[0];
    if (!spot) return null;
    const m = tg.placeBuilding(0, 'market', spot.bx, spot.by, { free: true, complete: true });
    tg.addUnit('trade_cart', 0, m.x + 50, m.y + 50);
    for (let i = 0; i < 2400; i++) updateGame(tg, DT);
    return { gold: tg.players[0].stats.tradeGold, gathered: tg.players[0].stats.gathered.gold };
  };
  const tradeBase = tradeRun('kaldmark'), tradeAur = tradeRun('aurelia');
  check('balance stats: a trade route pays gold and records trade income',
    !!tradeBase && tradeBase.gold > 0 && tradeBase.gathered >= tradeBase.gold,
    tradeBase ? `gold=${tradeBase.gold}` : 'no route');
  check('balance stats: Aurelia trade bonus raises income on the same route',
    !!tradeAur && tradeAur.gold > tradeBase.gold && tradeAur.gold <= tradeBase.gold * 1.6,
    tradeBase && tradeAur ? `kaldmark=${tradeBase.gold}, aurelia=${tradeAur.gold}` : 'no route');

  // Framework: deterministic short match, full statistics surface and readable report.
  const fullSpecs = buildMatchSpecs();
  const expectedSpecs = BALANCE_TEST.scenarios.reduce((s, sc) => s + (CIVS.length / 2) * (sc.repeat != null ? sc.repeat : BALANCE_TEST.repeat), 0) + (BALANCE_TEST.multiplayerScenarios || []).reduce((s, sc) => s + (sc.repeat != null ? sc.repeat : BALANCE_TEST.repeat), 0);
  check('balance framework: full matrix builds repeat matches for all civilizations',
    fullSpecs.length === expectedSpecs && fullSpecs.every(s => s.players.some(p => CIVS.some(c => c.id === p.civ))),
    `matches=${fullSpecs.length}`);
  const specA = { ...fullSpecs.find(s => s.group === 'two_player'), maxSeconds: 30, sampleEvery: 5, territorySampleEvery: 15 };
  const m1 = runMatch(specA), m2 = runMatch(specA);
  const required = ['resourcesGathered', 'resourcesSpent', 'villagersProduced', 'militaryProduced', 'buildingsConstructed', 'ageTimes', 'techs', 'militaryLost', 'militaryStrength', 'peakMilitaryStrength', 'tradeIncome', 'territoryControlled', 'peakTerritory', 'uniqueUnitProduced', 'uniqueTechResearched'];
  const statOk = m1.players.every(p => required.every(k => p[k] != null) && p.resourcesGatheredTotal >= 0 && p.resourcesSpentTotal >= 0 && typeof p.resourcesSpent.food === 'number' && typeof p.ageTimes[1] !== 'undefined' && Array.isArray(p.techs));
  check('balance framework: runMatch collects winner, duration, civ and all requested statistics',
    m1.players.length === 2 && m1.players.every(p => CIVS.some(c => c.id === p.civ)) && typeof m1.duration === 'number' && m1.duration <= 30.034 && statOk && m1.errors === 0,
    `duration=${m1.duration.toFixed(1)}s, errors=${m1.errors}`);
  check('balance framework: repeated matches with the same deterministic seed are identical',
    JSON.stringify(m1) === JSON.stringify(m2), `winner=${m1.winnerCiv || 'timeout'}`);
  const analysis = analyzeResults([m1]);
  const report = formatReport(analysis, { scenarios: 1, mapTypes: [m1.mapType], mapSizes: [m1.mapSize], maxSeconds: 30, adjustments: [] });
  check('balance framework: analysis aggregates all ten civilizations and report has all sections',
    analysis.civRows.length === 10 && analysis.ranked.length === 10 && analysis.civRows.reduce((s, r) => s + r.games, 0) === 2 &&
    ['## Method', '## Civilization summary', '### Victory types', '### Unique units', '### Economic bonuses', '### Civilization-specific technologies', '### Age progression', '## Balance changes from earlier passes'].every(h => report.includes(h)),
    `reportChars=${report.length}`);
  check('balance framework: unique-unit and technology studies reference every civilization',
    analysis.uuRows.length === 10 && analysis.techRows.length === 10 && analysis.econRows.length === 10 && analysis.uuRows.every(u => u.cost > 0 && u.valueRatio > 0),
    `uu=${analysis.uuRows.length}, techs=${analysis.techRows.length}`);
}

// =================================================================== 2.1.0 REGRESSION TESTS
{
  const cfg = { seed: 9101, mapType: 'plains', mapSize: 72, gameSpeed: 1, victory: ['conquest'], startResources: 200, startingVillagers: 3, startingScout: true, fog: false, players: [{ name: 'Alpha', civ: 'edenmoor', team: 100, isAI: false }, { name: 'Beta', civ: 'ironvale', team: 101, isAI: true, difficulty: 'normal', personality: 'balanced' }] };
  const g = new Game(cfg);
  for (let i = 0; i < 90; i++) updateGame(g, DT);
  const saved = JSON.parse(JSON.stringify(g.serialize()));
  check('regression: Classic RNG state is stored as an unsigned 32-bit integer', Number.isInteger(saved.rng) && saved.rng >= 0 && saved.rng <= 0xffffffff, `rng=${saved.rng}`);
  const loaded = new Game({ ...cfg }, saved);
  check('regression: loading a Classic save restores the exact RNG state', loaded.rng.getState() === g.rng.getState() && loaded.rng.getState() === saved.rng);
  for (let i = 0; i < 180; i++) { updateGame(g, DT); updateGame(loaded, DT); }
  const sLive = g.serialize(), sLoad = loaded.serialize();
  check('regression: live and loaded games stay deterministic after load', sLive.rng === sLoad.rng && sLive.time === sLoad.time && sLive.units.length === sLoad.units.length && sLive.units.every((u, i) => u.x === sLoad.units[i].x && u.y === sLoad.units[i].y && u.hp === sLoad.units[i].hp), `rng=${sLive.rng}/${sLoad.rng}`);
  check('regression: RNG state stays 32-bit after long play', sLive.rng >= 0 && sLive.rng <= 0xffffffff);
  // marketTrade input validation: negative, zero, fractional, oversized and non-numeric amounts are rejected.
  const p0 = g.players[0];
  const tc = g.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  const mkt = { ...tc, id: 'reg_market', type: 'market', w: 2, h: 2, tx: tc.tx, ty: tc.ty, queue: [], buildProgress: 0, rally: null, done: true, hp: 600, maxHp: 600 };
  g.buildings.push(mkt); g.byId.set(mkt.id, mkt);
  const tcQueueBefore = tc.queue.length;
  p0.resources.food = 500; p0.resources.gold = 0;
  const snapRes = JSON.stringify(p0.resources);
  const badResults = [-10, 0, 2.5, 100001, Infinity, NaN, '10'].map(a => g.marketTrade(0, 'food', 'sell', a));
  check('regression: marketTrade rejects negative, zero, fractional, oversized and non-numeric amounts', badResults.every(r => r === false) && JSON.stringify(p0.resources) === snapRes);
  const okTrade = g.marketTrade(0, 'food', 'sell', 10);
  check('regression: valid marketTrade still sells the requested amount', okTrade === true && p0.resources.food === 490 && p0.resources.gold > 0);
  // cancelTrain index validation.
  const trained = g.act(0, { type: 'train', building: tc.id, unit: 'villager', silent: true });
  const qlen = tc.queue.length;
  let threw = false; const badCancel = [];
  try { for (const idx of [1.5, '0', 99, -1, NaN]) badCancel.push(g.act(0, { type: 'cancelTrain', building: tc.id, index: idx })); } catch (e) { threw = true; }
  check('regression: cancelTrain rejects non-integer and out-of-range indexes without throwing', trained === true && qlen === tcQueueBefore + 1 && !threw && badCancel.every(r => r === false) && tc.queue.length === qlen);
  const cancelled = g.act(0, { type: 'cancelTrain', building: tc.id, index: 0 });
  check('regression: valid cancelTrain still removes the queued unit', cancelled === true && tc.queue.length === qlen - 1);
}

// ---------- Test 15: 2.2.0 Town Bell, Town Center shelter, map pings and battle timeline
{
  const cfgT = {
    seed: 5151, mapType: 'continental', mapSize: 88, gameSpeed: 1, victory: ['conquest', 'wonder', 'relic'],
    startResources: 200, startingVillagers: 3, startingScout: true, fog: true,
    players: [{ name: 'Belfry', civ: 'edenmoor', team: 0, isAI: false }, { name: 'Rival', civ: 'kaldmark', team: 1, isAI: false }],
  };
  const tb = new Game(cfgT);
  const tcB = tb.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  const villsB = tb.units.filter(u => u.owner === 0 && u.type === 'villager');
  const vids = villsB.map(u => u.id);
  let treeB = null, bdT = 1e18;
  for (const r of tb.resources) { if (r.rtype !== 'tree' || !tb.isExploredPx(0, r.x, r.y)) continue; const d = Math.hypot(r.x - tcB.x, r.y - tcB.y); if (d < bdT) { bdT = d; treeB = r; } }
  check('2.2.0 bell: villagers start gathering wood', !!treeB && tb.applyOrder(0, vids, { type: 'gather', targetId: treeB.id }) === true);
  for (let i = 0; i < 30 * 8; i++) updateGame(tb, DT);
  const woodBefore = tb.players[0].resources.wood;
  check('2.2.0 bell: first ring is accepted', tb.act(0, { type: 'bell' }) === true && tb.players[0].bellOn === true);
  for (let i = 0; i < 30 * 10; i++) updateGame(tb, DT);
  check('2.2.0 bell: every villager takes shelter in the Town Center', tcB.cargo.length === 3 && villsB.every(u => u.garrison === tcB.id), `cargo=${tcB.cargo.length}`);
  check('2.2.0 bell: sheltered villagers stop gathering', tb.players[0].resources.wood === woodBefore);
  check('2.2.0 bell: the second ring releases them', tb.act(0, { type: 'bell' }) === true && tb.players[0].bellOn === false && tcB.cargo.length === 0 && villsB.every(u => u.garrison === 0));
  check('2.2.0 bell: villagers resume the work they had before', villsB.every(u => u.order.type === 'gather' && u.order.targetId === treeB.id));
  for (let i = 0; i < 30 * 20; i++) updateGame(tb, DT);
  check('2.2.0 bell: wood keeps coming in after the second ring', tb.players[0].resources.wood > woodBefore, `wood ${woodBefore} -> ${Math.round(tb.players[0].resources.wood)}`);
  check('2.2.0 timeline: battle timeline samples every 30 s', tb.timeline.length >= 2 && tb.timeline.every((s, i) => Array.isArray(s.p) && s.p.length === 2 && s.p[0].length === 5 && (i === 0 || s.t > tb.timeline[i - 1].t)), `samples=${tb.timeline.length}`);
  // save/load while the bell is active
  tb.act(0, { type: 'bell' });
  for (let i = 0; i < 30 * 10; i++) updateGame(tb, DT);
  const saveT = JSON.parse(JSON.stringify(tb.serialize()));
  const tb2 = new Game(cfgT, saveT);
  const tcB2 = tb2.byId.get(tcB.id);
  check('2.2.0 bell: save/load keeps sheltered villagers, bell state and timeline', tcB2.cargo.length === 3 && tb2.players[0].bellOn === true && tb2.units.filter(u => u.garrison === tcB.id).length === 3 && tb2.timeline.length === saveT.timeline.length && tb2.timeline.length >= 2, `timeline=${tb2.timeline.length}`);
  check('2.2.0 bell: ringing again after load releases them safely', tb2.act(0, { type: 'bell' }) === true && tcB2.cargo.length === 0 && tb2.players[0].bellOn === false && tb2.units.filter(u => u.owner === 0 && u.type === 'villager' && !u.garrison).length === 3);
  // explicit garrison / ungarrison orders
  check('2.2.0 shelter: a garrison order is accepted for villagers', tb2.applyOrder(0, vids, { type: 'garrison', targetId: tcB2.id }) === true);
  for (let i = 0; i < 30 * 10; i++) updateGame(tb2, DT);
  check('2.2.0 shelter: villagers ordered into the Town Center are sheltered', tcB2.cargo.length === 3);
  check('2.2.0 shelter: ungarrison order sends them outside again', tb2.act(0, { type: 'order', units: [], order: { type: 'ungarrison', targetId: tcB2.id } }) === true && tcB2.cargo.length === 0 && tb2.units.filter(u => u.owner === 0 && u.type === 'villager' && !u.garrison).length === 3);
  check('2.2.0 shelter: soldiers cannot take shelter in a Town Center', tb2.applyOrder(0, tb2.units.filter(u => u.owner === 0 && u.type === 'scout').map(u => u.id), { type: 'garrison', targetId: tcB2.id }) === false && tcB2.cargo.length === 0);
  // capacity and Town Center destruction
  const capG = new Game(cfgT);
  const tcC = capG.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  for (let i = 0; i < 20; i++) capG.addUnit('villager', 0, tcC.x + 48 + i * 3, tcC.y + 42);
  const allV = capG.units.filter(u => u.owner === 0 && u.type === 'villager');
  capG.applyOrder(0, allV.map(u => u.id), { type: 'garrison', targetId: tcC.id });
  for (let i = 0; i < 30 * 5; i++) updateGame(capG, DT);
  check('2.2.0 shelter: a Town Center shelters at most 15 villagers', tcC.cargo.length === 15 && capG.units.filter(u => u.owner === 0 && u.type === 'villager' && !u.garrison).length === allV.length - 15, `cargo=${tcC.cargo.length}`);
  capG.applyOrder(0, allV.map(u => u.id), { type: 'stop' });
  capG.act(0, { type: 'bell' });
  for (let i = 0; i < 30 * 6; i++) updateGame(capG, DT);
  const carryBefore = tcC.cargo.length;
  capG.removeBuilding(tcC, true);
  check('2.2.0 shelter: villagers die when their Town Center is destroyed', carryBefore >= 1 && tcC.cargo.length === 0 && capG.units.filter(u => u.owner === 0 && u.type === 'villager' && u.garrison === tcC.id).length === 0, `sheltered=${carryBefore}`);
  // elimination must not strike a realm whose last villagers are sheltered
  const elG = new Game(cfgT);
  const tcE = elG.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  const vE = elG.units.filter(u => u.owner === 0 && u.type === 'villager');
  elG.applyOrder(0, vE.map(u => u.id), { type: 'garrison', targetId: tcE.id });
  elG.players[0].resources.food = 0;
  for (let i = 0; i < 30 * 6; i++) updateGame(elG, DT);
  check('2.2.0 shelter: sheltered villagers still count for elimination', tcE.cargo.length === 3 && elG.players[0].defeated === false, `cargo=${tcE.cargo.length}`);
  elG.removeBuilding(tcE, true);
  for (let i = 0; i < 30; i++) updateGame(elG, DT);
  check('2.2.0 shelter: losing the Town Center and its villagers ends the realm', elG.players[0].defeated === true);
  // map pings
  const pg = new Game(cfgT);
  check('2.2.0 ping: valid map ping is accepted', pg.act(0, { type: 'ping', x: 640, y: 640 }) === true && pg.pings.length === 1 && pg.pings[0].pid === 0);
  check('2.2.0 ping: invalid coordinates are rejected', pg.act(0, { type: 'ping', x: NaN, y: 10 }) === false && pg.act(0, { type: 'ping', x: '10', y: null }) === false && pg.pings.length === 1);
  for (let i = 0; i < 20; i++) pg.act(0, { type: 'ping', x: 100 + i, y: 100 });
  check('2.2.0 ping: the ping list is capped', pg.pings.length <= 12, `pings=${pg.pings.length}`);
  for (let i = 0; i < 30 * 7; i++) updateGame(pg, DT);
  check('2.2.0 ping: pings expire after six seconds', pg.pings.length === 0);
}

// ---------- Test 16: 2.2.0 auto-scout for idle scouts
{
  const cfgS = {
    seed: 6161, mapType: 'continental', mapSize: 88, gameSpeed: 1, victory: ['conquest', 'wonder', 'relic'],
    startResources: 200, startingVillagers: 3, startingScout: true, fog: true,
    players: [{ name: 'Scout', civ: 'edenmoor', team: 0, isAI: false }, { name: 'Rival', civ: 'kaldmark', team: 1, isAI: false }],
  };
  const gs = new Game(cfgS);
  const sc = gs.units.find(u => u.owner === 0 && u.type === 'scout');
  const sx = sc.x, sy = sc.y;
  check('2.2.0 auto-scout: off by default and the scout starts idle', gs.players[0].autoScout === false && sc.order.type === 'idle');
  check('2.2.0 auto-scout: the toggle action is accepted', gs.act(0, { type: 'autoScout', value: true }) === true && gs.players[0].autoScout === true);
  for (let i = 0; i < 15; i++) updateGame(gs, DT);
  check('2.2.0 auto-scout: an idle scout gets a move order toward unexplored ground', sc.order.type === 'move' && Number.isFinite(sc.order.x) && Number.isFinite(sc.order.y), `order=${sc.order.type}`);
  for (let i = 0; i < 30 * 15; i++) updateGame(gs, DT);
  const moved = Math.hypot(sc.x - sx, sc.y - sy);
  check('2.2.0 auto-scout: the scout keeps moving into unexplored land', moved > 40 && (sc.order.type === 'move' || sc.order.type === 'idle'), `moved=${moved.toFixed(1)}px order=${sc.order.type}`);
  const saveS = JSON.parse(JSON.stringify(gs.serialize()));
  const gs2 = new Game(cfgS, saveS);
  check('2.2.0 auto-scout: the toggle survives save/load', gs2.players[0].autoScout === true);
  gs.act(0, { type: 'order', units: [sc.id], order: { type: 'stop' } });
  check('2.2.0 auto-scout: a manual stop leaves the scout idle', sc.order.type === 'idle');
  for (let i = 0; i < 30 * 3; i++) updateGame(gs, DT);
  check('2.2.0 auto-scout: auto-scout gives a stopped idle scout a new explore order', sc.order.type === 'move', `order=${sc.order.type}`);
  gs.act(0, { type: 'autoScout', value: false });
  gs.act(0, { type: 'order', units: [sc.id], order: { type: 'stop' } });
  const ox = sc.x, oy = sc.y;
  for (let i = 0; i < 30 * 4; i++) updateGame(gs, DT);
  check('2.2.0 auto-scout: switching it off leaves the scout idle', gs.players[0].autoScout === false && sc.order.type === 'idle' && Math.hypot(sc.x - ox, sc.y - oy) < 5, `order=${sc.order.type}`);
}

// ---------- Test 17: 2.3.0 AI responds to an enemy close to a Wonder or Relic victory
{
  const cfgV = {
    seed: 7171, mapType: 'continental', mapSize: 88, gameSpeed: 1, victory: ['conquest', 'wonder', 'relic'],
    startResources: 200, startingVillagers: 3, startingScout: true, fog: true,
    players: [{ name: 'Builder', civ: 'edenmoor', team: 0, isAI: false }, { name: 'Challenger', civ: 'kaldmark', team: 1, isAI: true, difficulty: 'normal', personality: 'balanced' }],
  };
  const gv = new Game(cfgV); initAllAI(gv);
  const tc0 = gv.buildings.find(b => b.owner === 0 && b.type === 'town_center');
  const tc1 = gv.buildings.find(b => b.owner === 1 && b.type === 'town_center');
  const wb = gv.addBuilding(0, 'wonder', Math.min(gv.w - 6, Math.floor(tc0.x / TS) + 5), Math.min(gv.h - 6, Math.floor(tc0.y / TS)), { complete: true });
  const army = [];
  for (let i = 0; i < 4; i++) { const pos = gv.findFreeSpotNear(tc1.x + 6 * TS, tc1.y + 6 * TS, false, 12, 1); army.push(gv.addUnit('spearman', 1, pos.x, pos.y)); }
  const geoV = navalGeo(gv, 1, { x: tc1.x, y: tc1.y });
  check('2.3.0 victory threat: a Wonder with no victory timer is not a threat', gv.players[0].wonderT === 0 && findVictoryThreat(gv, 1, gv.aiStates[1], { geo: geoV }, { x: tc1.x, y: tc1.y }) === null);
  gv.players[0].wonderT = 60;
  const wThreat = findVictoryThreat(gv, 1, gv.aiStates[1], { geo: geoV }, { x: tc1.x, y: tc1.y });
  check('2.3.0 victory threat: an enemy Wonder with 120 s left is detected as the target', !!wThreat && wThreat.type === 'wonder' && wThreat.owner === 0 && wThreat.targetId === wb.id && Math.round(wThreat.remaining) === BALANCE.wonderTime - 60 && wThreat.x > 0 && wThreat.y > 0, JSON.stringify(wThreat));
  gv.aiStates[1].thinkT = 0;
  updateAI(gv, 1, DT);
  const stV = gv.aiStates[1];
  check('2.3.0 victory threat: the AI marches at once with a small army toward the Wonder', stV.attackPhase === 'attack' && stV.victoryKind === 'wonder' && stV.victoryTargetId === wb.id && stV.attackTargetId === wb.id && army.every(u => u.order.type === 'attackMove' || u.order.type === 'attack') && !stV.lastErr, `phase=${stV.attackPhase} kind=${stV.victoryKind} err=${stV.lastErr || 'none'}`);
  const startDist = Math.min(...army.map(u => Math.hypot(u.x - wb.x, u.y - wb.y)));
  const startPos = army.map(u => ({ x: u.x, y: u.y }));
  for (let i = 0; i < 30 * 20; i++) { updateAI(gv, 1, DT); updateGame(gv, DT); }
  const stV2 = gv.aiStates[1];
  const closest = Math.min(...army.map(u => Math.hypot(u.x - wb.x, u.y - wb.y)));
  const moved = Math.max(...army.map((u, i) => Math.hypot(u.x - startPos[i].x, u.y - startPos[i].y)));
  check('2.3.0 victory threat: the relief army actually marches on the Wonder', moved > 100 && closest < startDist - 100 && stV2.victoryKind === 'wonder' && stV2.attackPhase === 'attack', `closest=${closest.toFixed(0)} start=${startDist.toFixed(0)} moved=${moved.toFixed(0)} kind=${stV2.victoryKind} phase=${stV2.attackPhase}`);
  // An attack already in progress must switch to the Wonder instead of running out the clock.
  stV2.victoryKind = null; stV2.victoryTargetId = 0; stV2.attackTargetId = 0; stV2.attackX = tc1.x; stV2.attackY = tc1.y; stV2.victoryOrderT = -999; stV2.thinkT = 0;
  gv.players[0].wonderT = 60;
  updateAI(gv, 1, DT);
  check('2.3.0 victory threat: an AI already attacking switches to the Wonder', stV2.attackPhase === 'attack' && stV2.victoryKind === 'wonder' && stV2.victoryTargetId === wb.id && stV2.attackTargetId === wb.id && !stV2.lastErr, `phase=${stV2.attackPhase} kind=${stV2.victoryKind} target=${stV2.attackTargetId} err=${stV2.lastErr || 'none'}`);

  // Relic lead: enemy holds the needed relics and the relic timer is running.
  const cfgR = { ...cfgV, seed: 7172, victory: ['conquest', 'wonder', 'relic'] };
  const gr = new Game(cfgR); initAllAI(gr);
  const need = Math.ceil(gr.relics.length / 2);
  for (let i = 0; i < need; i++) gr.relics[i].holder = 0;
  gr.players[0].relicT = 60;
  const tc1r = gr.buildings.find(b => b.owner === 1 && b.type === 'town_center');
  const armyR = [];
  for (let i = 0; i < 4; i++) { const pos = gr.findFreeSpotNear(tc1r.x + 6 * TS, tc1r.y + 6 * TS, false, 12, 1); armyR.push(gr.addUnit('spearman', 1, pos.x, pos.y)); }
  const geoR = navalGeo(gr, 1, { x: tc1r.x, y: tc1r.y });
  const rThreat = findVictoryThreat(gr, 1, gr.aiStates[1], { geo: geoR }, { x: tc1r.x, y: tc1r.y });
  check('2.3.0 victory threat: an enemy relic lead with 90 s left is detected as the target', need >= 1 && !!rThreat && rThreat.type === 'relic' && rThreat.owner === 0 && gr.relics.some(r => r.holder === 0 && r.id === rThreat.relicId) && Math.round(rThreat.remaining) === BALANCE.relicTime - 60, JSON.stringify(rThreat));
  gr.aiStates[1].thinkT = 0;
  updateAI(gr, 1, DT);
  const stR = gr.aiStates[1];
  check('2.3.0 victory threat: the AI marches on the relic position and keeps the relic as its objective', stR.attackPhase === 'attack' && stR.victoryKind === 'relic' && stR.attackTargetId === 0 && Math.hypot(stR.attackX - rThreat.x, stR.attackY - rThreat.y) < 1 && armyR.every(u => u.order.type === 'attackMove') && !stR.lastErr, `phase=${stR.attackPhase} kind=${stR.victoryKind} err=${stR.lastErr || 'none'}`);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

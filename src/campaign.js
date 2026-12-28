// Single-player campaigns: eleven original scenarios with scripted objectives and rewards.
import { TS, UNITS, BUILDINGS, TECH_BY_ID } from './config.js';
import { registerTranslatable, t } from './i18n.js';

function place(g, pid, btype, tx, ty, r = 8) {
  const spot = g.findBuildSpot(pid, btype, tx, ty, r);
  if (!spot) return null;
  return g.placeBuilding(pid, btype, spot.bx, spot.by, { free: true, complete: true });
}
function spawn(g, pid, type, n, ox = 0, oy = 0, radius = 70) {
  const p = g.players[pid];
  for (let k = 0; k < n; k++) {
    const a = (k / Math.max(1, n)) * Math.PI * 2;
    const pos = g.findFreeSpotNear(p.startX + ox + Math.cos(a) * radius, p.startY + oy + Math.sin(a) * radius, UNITS[type].cls === 'naval');
    g.addUnit(type, pid, pos.x, pos.y);
  }
}
function give(g, pid, res) { const p = g.players[pid]; for (const k of Object.keys(res)) p.resources[k] = (p.resources[k] || 0) + res[k]; }
function tcs(g, pid) { return g.buildings.filter(b => b.owner === pid && b.type === 'town_center').length; }
function count(g, pid, type) { return g.buildings.filter(b => b.owner === pid && b.type === type).length; }
function doneCount(g, pid) { return g.buildings.filter(b => b.owner === pid && b.done).length; }
function unitsOf(g, pid, cls) { return g.units.filter(u => u.owner === pid && UNITS[u.type].cls === cls); }
function armyOf(g, pid) { return g.units.filter(u => u.owner === pid && ['infantry', 'archer', 'cavalry', 'siege'].includes(UNITS[u.type].cls) && !UNITS[u.type].worker); }
function enemyTcLeft(g, pid) {
  return g.buildings.some(b => b.owner !== pid && !g.isAlly(pid, b.owner) && b.type === 'town_center');
}

export const CAMPAIGNS = [
  {
    id: 'first_furrow', chapter: 'Chapter I', title: 'The First Furrow', civ: 'valdoria', mapType: 'plains', mapSize: 'small', difficulty: 'easy',
    desc: 'Queen Elowen grants you a river valley. Build a home for your people, raise farms and lead Valdoria into a new age.',
    intro: 'Welcome, Steward. Your small band has pitched its tents beside a fertile valley. There is no enemy here — only the land and the seasons. Learn to gather, to build and to grow. When your farms stand and your people enter the Second Age, the valley is yours.',
    hint: 'Select villagers and right-click trees, berries or gold. Build a Mill near berries, then farms beside it. Advance to Age II from the Town Center.',
    cfg: { mapType: 'plains', mapSize: 'small', victory: ['conquest'], startResources: 'standard', startAge: 0, players: [
      { name: 'Valdoria', civ: 'valdoria', team: 0, isAI: false }, { name: 'Brigands', civ: 'ravengard', team: 1, isAI: true, difficulty: 'easy', personality: 'defensive' } ] },
    setup(g) {
      const tc = g.buildings.find(b => b.owner === 0 && b.type === 'town_center');
      spawn(g, 0, 'villager', 5, 0, 80, 80);
      if (tc) place(g, 0, 'house', Math.floor(tc.bx - 4), Math.floor(tc.by + 2), 5);
      give(g, 0, { food: 200, wood: 200 });
    },
    objectives: [
      { id: 'age2', text: 'Advance to Age II', check: (g) => g.players[0].age >= 1 },
      { id: 'food', text: 'Gather 700 food in total', check: (g) => g.players[0].stats.gathered.food >= 700 },
      { id: 'farms', text: 'Have 3 working farms', check: (g) => count(g, 0, 'farm') >= 3 },
    ],
  },
  {
    id: 'ravens_dawn', chapter: 'Chapter II', title: 'Ravens at Dawn', civ: 'kaldmark', mapType: 'forest', mapSize: 'small', difficulty: 'easy',
    desc: 'Ravengard raiders burned the border hamlets. Warlord Brandt wants blood — and a lesson taught in iron.',
    intro: 'The ravens came at dawn. By noon the hamlets were ash. Your warband holds the old hillfort and a score of willing hands. Raise a barracks, muster spearmen and break the Ravengard camp before their riders grow bold.',
    hint: 'Spearmen counter cavalry. Build a Barracks, train an army, then attack-move into the enemy settlement.',
    cfg: { mapType: 'forest', mapSize: 'small', victory: ['conquest'], startResources: 'standard', startAge: 0, players: [
      { name: 'Kaldmark', civ: 'kaldmark', team: 0, isAI: false }, { name: 'Ravengard', civ: 'ravengard', team: 1, isAI: true, difficulty: 'easy', personality: 'aggressive' } ] },
    setup(g) {
      spawn(g, 0, 'spearman', 3, 0, 70, 70);
      spawn(g, 0, 'villager', 4, 0, 70, 70);
      give(g, 0, { food: 300, wood: 300 });
    },
    objectives: [
      { id: 'army', text: 'Muster 8 soldiers', check: (g) => armyOf(g, 0).length >= 8 },
      { id: 'tc', text: 'Destroy the Ravengard Town Center', check: (g) => !enemyTcLeft(g, 0) },
    ],
  },
  {
    id: 'salt_and_sail', chapter: 'Chapter III', title: 'Salt and Sail', civ: 'thalassara', mapType: 'islands', mapSize: 'medium', difficulty: 'easy',
    desc: 'The Thalassaran league lives by its boats. A rival port squats on the next island, taxing every hull that passes.',
    intro: 'Wind and salt, Admiral. Your harbour sits on a green island, and across the strait lies the rival port. Feed your people from the sea, build a fleet, carry your soldiers across the water and take their Town Center.',
    hint: 'Build a Dock on the shore. Fishing Boats gather food from shoals. A Transport Ship carries land units — right-click a shore to unload.',
    cfg: { mapType: 'islands', mapSize: 'medium', victory: ['conquest'], startResources: 'high', startAge: 1, players: [
      { name: 'Thalassara', civ: 'thalassara', team: 0, isAI: false }, { name: 'Aurelian Port', civ: 'aurelia', team: 1, isAI: true, difficulty: 'easy', personality: 'economic' } ] },
    setup(g) {
      spawn(g, 0, 'villager', 6, 0, 60, 80);
      spawn(g, 0, 'archer', 2, 0, 60, 80);
      give(g, 0, { wood: 300 });
    },
    objectives: [
      { id: 'dock', text: 'Build a Dock', check: (g) => count(g, 0, 'dock') >= 1 },
      { id: 'fish', text: 'Have 2 Fishing Boats working', check: (g) => g.units.filter(u => u.owner === 0 && u.type === 'fishing_boat').length >= 2 },
      { id: 'tc', text: 'Destroy the rival Town Center', check: (g) => !enemyTcLeft(g, 0) },
    ],
  },
  {
    id: 'silver_road', chapter: 'Chapter IV', title: 'The Silver Road', civ: 'aurelia', mapType: 'continental', mapSize: 'medium', difficulty: 'normal',
    desc: 'Gold talks. The Aurelian merchant council wants a trade road, a market and enough coin to buy the loyalty of the border lords.',
    intro: 'Doge Castellan has given you a charter and a mule. Open a market, run trade carts between your towns, study new arts and fill the vaults. Do this and the border lords will kneel without a single arrow loosed.',
    hint: 'A Trade Cart earns gold on every trip between two of your Markets or Town Centers. Research technologies to unlock new buildings and units.',
    cfg: { mapType: 'continental', mapSize: 'medium', victory: ['conquest', 'economic'], startResources: 'high', startAge: 0, players: [
      { name: 'Aurelia', civ: 'aurelia', team: 0, isAI: false }, { name: 'Grimhold Watch', civ: 'grimhold', team: 1, isAI: true, difficulty: 'normal', personality: 'defensive' } ] },
    setup(g) {
      spawn(g, 0, 'villager', 6, 0, 70, 80);
      give(g, 0, { gold: 250, wood: 250 });
    },
    objectives: [
      { id: 'market', text: 'Build a Market', check: (g) => count(g, 0, 'market') >= 1 },
      { id: 'trade', text: 'Earn 150 gold from trade carts', check: (g) => g.players[0].stats.tradeGold >= 150 },
      { id: 'tech', text: 'Research 3 technologies', check: (g) => g.players[0].researched.length >= 3 },
      { id: 'coin', text: 'Gather 6000 resources in total', check: (g) => g.players[0].stats.gatheredTotal >= 6000 },
    ],
  },
  {
    id: 'long_wall', chapter: 'Chapter V', title: 'The Long Wall', civ: 'grimhold', mapType: 'mountains', mapSize: 'medium', difficulty: 'normal',
    desc: 'Kaldmark war-bands pour through the mountain passes. Hold the stone gate for ten minutes, then throw the invaders back.',
    intro: 'Castellan Dorn trusts you with the mountain gate. The Kaldmark drums are already echoing in the pass. Fortify the chokepoint, survive the storm, then march on their camp and end the raids.',
    hint: 'Grimhold walls and towers are the strongest in the realm. Build Watchtowers at the gap and keep soldiers on guard duty behind them.',
    cfg: { mapType: 'mountains', mapSize: 'medium', victory: ['conquest'], startResources: 'high', startAge: 1, players: [
      { name: 'Grimhold', civ: 'grimhold', team: 0, isAI: false }, { name: 'Kaldmark Host', civ: 'kaldmark', team: 1, isAI: true, difficulty: 'normal', personality: 'aggressive' } ] },
    setup(g) {
      spawn(g, 0, 'spearman', 4, 0, 70, 70);
      spawn(g, 0, 'villager', 6, 0, 70, 70);
      give(g, 0, { stone: 250, wood: 250 });
    },
    objectives: [
      { id: 'age2', text: 'Advance to Age II', check: (g) => g.players[0].age >= 1 },
      { id: 'towers', text: 'Build 3 Watchtowers', check: (g) => count(g, 0, 'watchtower') + count(g, 0, 'fortified_tower') >= 3 },
      { id: 'hold', text: 'Hold your Town Center until 6:00', check: (g) => g.time >= 360 && tcs(g, 0) > 0 },
      { id: 'tc', text: 'Destroy the Kaldmark Town Center', check: (g) => !enemyTcLeft(g, 0) },
    ],
  },
  {
    id: 'imperial_crown', chapter: 'Chapter VI', title: 'The Imperial Crown', civ: 'luminar', mapType: 'continental', mapSize: 'large', difficulty: 'hard',
    desc: 'Two rival powers divide the continent. Luminar has the scholars, the gold and the rightful claim. Build a wonder — or take the crown by force.',
    intro: 'Archon Selene has named you heir to the imperial crown. Two rival powers deny it: Edenmoor to the west, Ravengard to the east. Reach the Imperial Age, raise a Castle and a Wonder, and defend it — or conquer them both.',
    hint: 'Imperial Age unlocks Castles and Wonders. Remember: all victory rules are active. A Wonder must stand for 3 minutes to win.',
    cfg: { mapType: 'continental', mapSize: 'large', victory: ['conquest', 'wonder'], startResources: 'rich', startAge: 1, players: [
      { name: 'Luminar', civ: 'luminar', team: 0, isAI: false },
      { name: 'Edenmoor', civ: 'edenmoor', team: 1, isAI: true, difficulty: 'normal', personality: 'balanced' },
      { name: 'Ravengard', civ: 'ravengard', team: 2, isAI: true, difficulty: 'normal', personality: 'expansionist' } ] },
    setup(g) {
      spawn(g, 0, 'villager', 8, 0, 80, 90);
      spawn(g, 0, 'archer', 3, 0, 80, 90);
      spawn(g, 0, 'spearman', 3, 0, 80, 90);
      give(g, 0, { food: 500, wood: 500, gold: 300, stone: 300 });
    },
    objectives: [
      { id: 'age4', text: 'Reach the Imperial Age (Age IV)', check: (g) => g.players[0].age >= 3 },
      { id: 'castle', text: 'Build a Castle', check: (g) => count(g, 0, 'castle') >= 1 },
      { id: 'wonder', text: 'Build a Wonder', check: (g) => count(g, 0, 'wonder') >= 1 },
      { id: 'win', text: 'Win the match (conquest or wonder victory)', check: (g) => g.finished && g.winner && g.winner.pid === 0 },
    ],
  },
  {
    id: 'verdant_compact', chapter: 'Chapter VII', title: 'The Verdant Compact', civ: 'edenmoor', mapType: 'lakes', mapSize: 'medium', difficulty: 'normal',
    desc: 'The free towns of Edenmoor have sworn a compact. Grow a balanced commonwealth of farms, markets and schools before the mountain lords grow jealous.',
    intro: 'Chancellor Alden trusts you to bind the free towns into one prosperous league. Raise two Markets, carry your people into the Third Age, study five technologies and complete twelve buildings. The Grimhold watch the lakes from their hills; keep a garrison ready while you build.',
    hint: 'Edenmoor has no single weakness. Balance farms with markets and schools, and keep soldiers at home. Every completed building counts towards the compact.',
    cfg: { mapType: 'lakes', mapSize: 'medium', victory: ['conquest'], startResources: 'high', startAge: 0, players: [
      { name: 'Edenmoor', civ: 'edenmoor', team: 0, isAI: false }, { name: 'Grimhold Envoys', civ: 'grimhold', team: 1, isAI: true, difficulty: 'easy', personality: 'defensive' } ] },
    setup(g) {
      spawn(g, 0, 'villager', 6, 0, 70, 80);
      spawn(g, 0, 'archer', 2, 0, 70, 80);
      give(g, 0, { food: 300, wood: 300, gold: 150 });
    },
    objectives: [
      { id: 'markets', text: 'Build 2 Markets', check: (g) => count(g, 0, 'market') >= 2 },
      { id: 'age3', text: 'Advance to Age III', check: (g) => g.players[0].age >= 2 },
      { id: 'techs', text: 'Research 5 technologies', check: (g) => g.players[0].researched.length >= 5 },
      { id: 'buildings', text: 'Complete 12 buildings', check: (g) => doneCount(g, 0) >= 12 },
    ],
  },
  {
    id: 'raven_road', chapter: 'Chapter VIII', title: 'The Raven Road', civ: 'ravengard', mapType: 'steppe', mapSize: 'medium', difficulty: 'hard',
    desc: 'Khan Soran\'s riders hold the open steppe. Kaldmark and the Grimhold march on the grasslands from two sides.',
    intro: 'The tribes have united beneath the Raven Banner, and the open steppe is yours to defend. Raise two Stables, muster twelve horsemen, build a Castle and break both enemy hosts. Strike before their siege camps close around you.',
    hint: 'Cavalry rules the open grass. Raid enemy villagers with light riders, then bring siege weapons to break their walls and towers.',
    cfg: { mapType: 'steppe', mapSize: 'medium', victory: ['conquest'], startResources: 'high', startAge: 1, players: [
      { name: 'Ravengard', civ: 'ravengard', team: 0, isAI: false },
      { name: 'Kaldmark Host', civ: 'kaldmark', team: 1, isAI: true, difficulty: 'normal', personality: 'aggressive' },
      { name: 'Grimhold Watch', civ: 'grimhold', team: 1, isAI: true, difficulty: 'normal', personality: 'defensive' } ] },
    setup(g) {
      spawn(g, 0, 'villager', 6, 0, 75, 85);
      spawn(g, 0, 'light_cavalry', 3, 0, 75, 85);
      spawn(g, 0, 'spearman', 2, 0, 75, 85);
      give(g, 0, { food: 400, wood: 300, gold: 150 });
    },
    objectives: [
      { id: 'stables', text: 'Build 2 Stables', check: (g) => count(g, 0, 'stable') >= 2 },
      { id: 'cavalry', text: 'Muster 12 cavalry', check: (g) => unitsOf(g, 0, 'cavalry').length >= 12 },
      { id: 'castle', text: 'Build a Castle', check: (g) => count(g, 0, 'castle') >= 1 },
      { id: 'tc', text: 'Destroy both enemy Town Centers', check: (g) => !enemyTcLeft(g, 0) },
    ],
  },
  {
    id: 'crown_in_storm', chapter: 'Chapter IX', title: 'The Crown in the Storm', civ: 'kaldmark', mapType: 'highlands', mapSize: 'medium', difficulty: 'normal',
    desc: 'The Valdorian crown marches into the storm-lashed highlands to break Kaldmark. In Regicide, thrones — not walls — decide the war.',
    intro: 'Warlord Brandt has placed the Iron Crown upon your brow. The Valdorian host climbs the high passes with its Sovereign at the head. Keep your own crown safe beside the Town Center, muster a host, and hunt down the enemy Sovereign before the storm breaks your realm.',
    hint: 'Regicide: if your Sovereign falls, your realm is defeated at once. Keep it home, guard the passes, and strike for the enemy crown with your army.',
    cfg: { mapType: 'highlands', mapSize: 'medium', victory: ['wonder'], startResources: 'high', startAge: 0, mode: 'regicide', players: [
      { name: 'Kaldmark', civ: 'kaldmark', team: 0, isAI: false },
      { name: 'Valdoria', civ: 'valdoria', team: 1, isAI: true, difficulty: 'normal', personality: 'aggressive' } ] },
    setup(g) {
      spawn(g, 0, 'villager', 6, 0, 70, 80);
      spawn(g, 0, 'spearman', 4, 0, 70, 80);
      spawn(g, 0, 'archer', 2, 0, 70, 80);
      give(g, 0, { food: 400, wood: 350, gold: 200 });
    },
    objectives: [
      { id: 'crown', text: 'Keep your Sovereign alive', check: (g) => g.units.some(u => u.owner === 0 && u.type === 'sovereign') },
      { id: 'army', text: 'Muster 12 soldiers', check: (g) => armyOf(g, 0).length >= 12 },
      { id: 'slay', text: 'Slay the Valdorian Sovereign', check: (g) => g.players[1].defeated || !g.units.some(u => u.owner === 1 && u.type === 'sovereign') },
    ],
  },
  {
    id: 'anvil_of_brammoor', chapter: 'Chapter X', title: 'The Anvil of Brammoor', civ: 'brammoor', mapType: 'mountains', mapSize: 'medium', difficulty: 'normal',
    desc: 'The Grimhold gate has never fallen. Forgemaster Brokk believes that with Brammoor iron and Brammoor engines, it will.',
    intro: 'The stone gate of the Grimhold blocks the pass, and every ram you send against it comes back in splinters. Rise to the Imperial Age, raise a Siege Workshop, and set the Brammoor Colossi loose. A mountain gate is only stone — and stone can be broken.',
    hint: 'Brammoor siege is cheaper and tougher. Build a Siege Workshop, train three Brammoor Colossi at your Castle, and batter down the Grimhold Town Center.',
    cfg: { mapType: 'mountains', mapSize: 'medium', victory: ['wonder'], startResources: 'rich', startAge: 2, mode: 'standard', players: [
      { name: 'Brammoor', civ: 'brammoor', team: 0, isAI: false },
      { name: 'Grimhold', civ: 'grimhold', team: 1, isAI: true, difficulty: 'normal', personality: 'defensive' } ] },
    setup(g) {
      spawn(g, 0, 'villager', 8, 0, 75, 85);
      spawn(g, 0, 'spearman', 4, 0, 75, 85);
      spawn(g, 0, 'catapult', 1, 0, 75, 85);
      give(g, 0, { food: 500, wood: 600, gold: 500, stone: 300 });
      const tc = g.buildings.find(b => b.owner === 0 && b.type === 'town_center');
      if (tc) for (const [dx, dy] of [[6, -4], [-7, -4], [6, 5], [-7, 5]]) if (place(g, 0, 'castle', Math.floor(tc.bx + dx), Math.floor(tc.by + dy), 6)) break;
    },
    objectives: [
      { id: 'workshop', text: 'Build a Siege Workshop', check: (g) => count(g, 0, 'siege_workshop') >= 1 },
      { id: 'colossi', text: 'Train 3 Brammoor Colossi', check: (g) => g.units.filter(u => u.owner === 0 && u.type === 'brammoor_colossus').length >= 3 },
      { id: 'tc', text: 'Destroy the Grimhold Town Center', check: (g) => !enemyTcLeft(g, 0) },
    ],
  },
  {
    id: 'whispering_wood', chapter: 'Chapter XI', title: 'The Whispering Wood', civ: 'sylvanor', mapType: 'forest', mapSize: 'medium', difficulty: 'normal',
    desc: 'Kaldmark axemen are cutting a road through the old forest. Sylvanor has sworn that no foreign crown will rule the whispering wood.',
    intro: 'The trees remember every trespass. Warden Elspeth has given you the longbow and the silent path. Study Deepwood Lore, raise Thornwood Stalkers at your Castle, and drive the Kaldmark host from the forest before its axes reach the heart grove.',
    hint: 'Sylvanor archers are cheap, fast and long-ranged. Research Deepwood Lore at the Town Center, train three Thornwood Stalkers at your Castle, then destroy the Kaldmark Town Center.',
    cfg: { mapType: 'forest', mapSize: 'medium', victory: ['wonder'], startResources: 'rich', startAge: 2, mode: 'standard', players: [
      { name: 'Sylvanor', civ: 'sylvanor', team: 0, isAI: false },
      { name: 'Kaldmark Host', civ: 'kaldmark', team: 1, isAI: true, difficulty: 'normal', personality: 'aggressive' } ] },
    setup(g) {
      spawn(g, 0, 'villager', 8, 0, 75, 85);
      spawn(g, 0, 'archer', 4, 0, 75, 85);
      spawn(g, 0, 'spearman', 2, 0, 75, 85);
      give(g, 0, { food: 500, wood: 600, gold: 400 });
      const tc = g.buildings.find(b => b.owner === 0 && b.type === 'town_center');
      if (tc) for (const [dx, dy] of [[6, -4], [-7, -4], [6, 5], [-7, 5]]) if (place(g, 0, 'castle', Math.floor(tc.bx + dx), Math.floor(tc.by + dy), 6)) break;
    },
    objectives: [
      { id: 'lore', text: 'Research Deepwood Lore', check: (g) => g.players[0].researched.includes('sylvanor_deepwood') },
      { id: 'stalkers', text: 'Train 3 Thornwood Stalkers', check: (g) => g.units.filter(u => u.owner === 0 && u.type === 'sylvanor_stalker').length >= 3 },
      { id: 'tc', text: 'Destroy the Kaldmark Town Center', check: (g) => !enemyTcLeft(g, 0) },
    ],
  },
];

export const CAMPAIGN_BY_ID = Object.fromEntries(CAMPAIGNS.map(c => [c.id, c]));

// Translate chapter titles, stories, objectives and scripted player names in place.
registerTranslatable(() => {
  for (const c of CAMPAIGNS) {
    if (!c.__en) {
      c.__en = { chapter: c.chapter, title: c.title, desc: c.desc, intro: c.intro, hint: c.hint, obj: c.objectives.map(o => o.text), players: c.cfg.players.map(p => p.name) };
    }
    c.chapter = t(c.__en.chapter); c.title = t(c.__en.title); c.desc = t(c.__en.desc); c.intro = t(c.__en.intro); c.hint = t(c.__en.hint);
    for (let i = 0; i < c.objectives.length; i++) c.objectives[i].text = t(c.__en.obj[i]);
    for (let i = 0; i < c.cfg.players.length; i++) c.cfg.players[i].name = t(c.__en.players[i]);
  }
});

export function buildCampaignMatch(c) {
  return {
    mapType: c.mapType, mapSize: c.mapSize, victory: c.cfg.victory.slice(), startResources: c.cfg.startResources,
    startAge: c.cfg.startAge, mode: c.cfg.mode === 'regicide' ? 'regicide' : 'standard', gameSpeed: 1, fog: true, startingVillagers: 3, startingScout: true,
    players: c.cfg.players.map(p => ({ ...p })), campaignId: c.id, seed: 0, aiPersonalities: [], expedition: false,
  };
}

export function initCampaignState(g) {
  g.campaignState = { id: g.cfg.campaignId, done: {}, won: false, lost: false, t: 0 };
  const c = CAMPAIGN_BY_ID[g.cfg.campaignId];
  if (c && c.setup) c.setup(g);
}

// Evaluate campaign objectives; returns 'won' | 'lost' | null
export function updateCampaign(g, pid) {
  const c = CAMPAIGN_BY_ID[g.cfg.campaignId]; const st = g.campaignState;
  if (!c || !st || st.won || st.lost || g.time < 1) return null;
  st.t += 0;
  let all = true;
  for (const o of c.objectives) {
    if (!st.done[o.id] && o.check(g, pid)) {
      st.done[o.id] = true;
      g.msg(pid, t('Objective complete: {text}', { text: o.text }), 'good');
      g.eventSeq++; g.events.push({ id: g.eventSeq, t: g.time, pid, text: t('Objective complete: {text}', { text: o.text }), kind: 'good', x: 0, y: 0 });
    }
    if (!st.done[o.id]) all = false;
  }
  const p = g.players[pid];
  if (p.defeated || (c.requiresTC !== false && tcs(g, pid) === 0 && g.time > 5)) {
    st.lost = true; g.finished = true; g.winner = g.winner || { pid: -1, allies: [], reason: 'campaign' };
    return 'lost';
  }
  if (all) {
    st.won = true; g.finished = true; g.winner = { pid, allies: [pid], reason: 'campaign' };
    return 'won';
  }
  return null;
}

// ---------------- campaign progress persistence ----------------
export function loadCampaignProgress() {
  try { return JSON.parse(localStorage.getItem('ec_campaign') || '{}') || {}; } catch (e) { return {}; }
}
export function saveCampaignProgress(cid) {
  try { const p = loadCampaignProgress(); p[cid] = { done: true, date: Date.now() }; localStorage.setItem('ec_campaign', JSON.stringify(p)); } catch (e) { /* storage unavailable */ }
}
export function campaignUnlocked(cid) {
  const idx = CAMPAIGNS.findIndex(c => c.id === cid);
  if (idx <= 0) return true;
  const prog = loadCampaignProgress();
  return !!(prog[CAMPAIGNS[idx - 1].id] && prog[CAMPAIGNS[idx - 1].id].done);
}
export { UNITS, BUILDINGS, TS, TECH_BY_ID };

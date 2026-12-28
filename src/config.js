// Central game data and balance. Every tunable value lives here or in BALANCE.
// All civilizations, units, buildings, techs and maps are original creations.
import { registerTranslatable, t } from './i18n.js';

export const TS = 32;
export const T = { GRASS: 0, PLAINS: 1, SAND: 2, DIRT: 3, FOREST: 4, HILL: 5, MOUNTAIN: 6, WATER: 7 };

export const TERRAIN = [
  { name: 'Grassland', cost: 1.0, build: true, land: true, colors: ['#567f38', '#5b853c', '#517a34'] },
  { name: 'Plains', cost: 1.0, build: true, land: true, colors: ['#7e9145', '#849849', '#788b41'] },
  { name: 'Sand', cost: 1.15, build: true, land: true, colors: ['#cdb576', '#d3bc80', '#c6ad6e'] },
  { name: 'Dirt', cost: 1.0, build: true, land: true, colors: ['#8a6f4c', '#917751', '#826847'] },
  { name: 'Forest Floor', cost: 1.35, build: true, land: true, colors: ['#3f6631', '#436b34', '#3a5f2d'] },
  { name: 'Hills', cost: 1.55, build: false, land: true, colors: ['#6f7747', '#767e4c', '#687042'] },
  { name: 'Mountains', cost: 0, build: false, land: false, colors: ['#6d6660', '#766e67', '#655d58'] },
  { name: 'Water', cost: 1.0, build: false, land: false, water: true, colors: ['#2c628c', '#306a96', '#285b84'] },
];

// Per unit class pathfinding terrain cost multipliers, indexed by terrain id (T).
// They multiply the base terrain cost, so heavy units avoid hindering ground more strongly.
export const PATH_MODS = {
  villager: [1.0, 1.0, 1.05, 1.0, 1.05, 1.15, 1.0, 1.0],
  infantry: [1.0, 1.0, 1.05, 1.0, 1.10, 1.20, 1.0, 1.0],
  archer: [1.0, 1.0, 1.05, 1.0, 1.00, 1.10, 1.0, 1.0],
  cavalry: [1.0, 1.0, 0.90, 1.0, 1.35, 1.40, 1.0, 1.0],
  siege: [1.0, 1.0, 1.15, 1.0, 1.60, 1.70, 1.0, 1.0],
  trade: [1.0, 1.0, 1.05, 1.0, 1.10, 1.20, 1.0, 1.0],
  hero: [1.0, 1.0, 1.05, 1.0, 1.10, 1.20, 1.0, 1.0],
  naval: [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0],
};
// Villagers and trade carts keep only gentle terrain preferences; combat classes use the full modifiers above.
export const PATH_MOD_SCALE = { villager: 0.6, trade: 0.6 };
export const PATH_RULES = {
  // A* heuristic weight (1 = admissible octile heuristic, slightly more finds the goal faster).
  heuristicWeight: 1.001,
  // An automatic replan only replaces the current route when it is at least this fraction cheaper,
  // so routes with nearly equal cost never make a unit switch back and forth.
  switchMargin: 0.05,
};

export const BALANCE = {
  roadSpeed: 1.15,
  baseCarry: 10,
  gather: { food: 0.85, wood: 0.75, gold: 0.70, stone: 0.65, farm: 0.80, fishing: 0.90, hunt: 0.95 },
  buildRate: 1.0,
  repairWoodPerSec: 0.10,
  marketAmount: 100,
  marketFee: 1.10,
  marketPressureStep: 0.035,
  marketMin: 0.45,
  marketMax: 1.55,
  marketDrift: 0.004,
  tradeBase: 0, tradePerTile: 2.2, tradeMinDist: 9, tradeFreeTiles: 4,
  relicClaimTime: 5,
  wonderTime: 180,
  relicTime: 150,
  econTarget: 12000,
  popHardCap: 200,
  aggroRange: 170,
  leash: 240,
  garrisonHeal: 2, // HP per second recovered by units inside a tower, castle or Town Center
  tcShelter: 15,
  towerGarrison: { watchtower: 4, fortified_tower: 6, castle: 8 },
  towerGarrisonShare: 0.5,
  housePop: 5,
  basePop: 10,
  startUnits: { villagers: 3, scout: true },
};

export const RESOURCES = [
  { id: 'food', name: 'Food', icon: 'food', color: '#d98a3a' },
  { id: 'wood', name: 'Wood', icon: 'wood', color: '#a2703c' },
  { id: 'gold', name: 'Gold', icon: 'gold', color: '#e8c23a' },
  { id: 'stone', name: 'Stone', icon: 'stone', color: '#9aa3ab' },
];
export const RES_IDS = ['food', 'wood', 'gold', 'stone'];
export function resName(id) { const r = RESOURCES.find(x => x.id === id); return r ? r.name : id; }

export const AGES = [
  { name: 'Age I — Early Settlement', short: 'Early Settlement' },
  { name: 'Age II — Developing Civilization', short: 'Developing Civilization' },
  { name: 'Age III — Advanced Civilization', short: 'Advanced Civilization' },
  { name: 'Age IV — Imperial Civilization', short: 'Imperial Civilization' },
];
export const AGE_COST = { 1: { food: 500 }, 2: { food: 800, gold: 200 }, 3: { food: 1000, gold: 800 } };
export const AGE_TIME = { 1: 30, 2: 45, 3: 60 };

export const PLAYER_COLORS = [
  { name: 'Azure', main: '#2f7ee6', dark: '#1b4f96', light: '#7db4ff' },
  { name: 'Crimson', main: '#d8403a', dark: '#8f221e', light: '#ff8a80' },
  { name: 'Verdant', main: '#3fa34d', dark: '#245f2c', light: '#8ee08e' },
  { name: 'Amber', main: '#e0a72e', dark: '#8f6712', light: '#ffd77a' },
  { name: 'Violet', main: '#9a4fd0', dark: '#5c2a85', light: '#cfa0f0' },
  { name: 'Teal', main: '#1fa9a0', dark: '#0e625d', light: '#7de0da' },
  { name: 'Rose', main: '#d8579b', dark: '#8a2f5f', light: '#f5a3c9' },
  { name: 'Slate', main: '#7a8794', dark: '#46505a', light: '#b6c1cc' },
];

// ---------------------------------------------------------------------------
// Civilizations
// mods are merged into player bonuses. Keys:
//  gather{}, farmRate, carry, buildSpeed, tradeProfit, researchSpeed, trainSpeed,
//  towerDmg, towerRange, wallHp, buildingHp, villagerHp, housePop, popBonus,
//  unitAtk{}, unitHp{}, unitSpeed{}, unitRange{}, unitArmor{}(additive),
//  buildingCost{}, unitCost{}, startBonus{}
// ---------------------------------------------------------------------------
export const CIVS = [
  {
    id: 'valdoria', name: 'Valdoria', archetype: 'Agricultural', banner: 'civ_valdoria',
    desc: 'A farming realm of rich river valleys. Valdorian farms and foragers outproduce all others.',
    mods: { gather: { food: 1.12 }, farmRate: 1.15, buildingCost: { mill: 0.8, farm: 0.85 } },
    uniqueUnit: 'valdoria_warden', uniqueTech: 'valdoria_harvest', doctrineTech: 'valdoria_yeomanry',
    leaders: ['Queen Elowen', 'Steward Marlow', 'Duke Harven'],
    cities: ['Elowen', 'Marlow', 'Harven', 'Wynne', 'Tamsin', 'Orchard'],
  },
  {
    id: 'kaldmark', name: 'Kaldmark', archetype: 'Military', banner: 'civ_kaldmark',
    desc: 'A martial confederation of iron forges. Kaldmark trains infantry cheaper and hits harder with them.',
    mods: { unitCost: { infantry: 0.8 }, unitAtk: { infantry: 1.10 }, trainSpeed: 1.05 },
    uniqueUnit: 'kaldmark_ironbreaker', uniqueTech: 'kaldmark_warforge', doctrineTech: 'kaldmark_shieldwall',
    leaders: ['Warlord Brandt', 'Jarl Halstead', 'Captain Ostergaard'],
    cities: ['Brandt', 'Halstead', 'Ostergaard', 'Ironside', 'Skalder', 'Wolfsbane'],
  },
  {
    id: 'thalassara', name: 'Thalassara', archetype: 'Naval', banner: 'civ_thalassara',
    desc: 'A seafaring league of island ports. Thalassaran ships are tougher and their docks cheaper.',
    mods: { unitHp: { naval: 1.20 }, buildingCost: { dock: 0.65 }, gather: { food: 1.12 } },
    uniqueUnit: 'thalassara_reaver', uniqueTech: 'thalassara_deepsea', doctrineTech: 'thalassara_marines',
    leaders: ['Admiral Nerissa', 'Commodore Vane', 'Navigator Liana'],
    cities: ['Nerissa', 'Vane', 'Liana', 'Corsair', 'Maris', 'Tidewell'],
  },
  {
    id: 'aurelia', name: 'Aurelia', archetype: 'Trading', banner: 'civ_aurelia',
    desc: 'A merchant republic where gold opens every gate. Aurelian markets and trade carts earn more.',
    mods: { tradeProfit: 1.35, buildingCost: { market: 0.85 } },
    uniqueUnit: 'aurelia_lancer', uniqueTech: 'aurelia_ledger', doctrineTech: 'aurelia_bank',
    leaders: ['Doge Castellan', 'Magnate Vespari', 'Lady Sarnia'],
    cities: ['Castellan', 'Vespari', 'Sarnia', 'Gilded', 'Mercato', 'Lorenzo'],
  },
  {
    id: 'grimhold', name: 'Grimhold', archetype: 'Defensive', banner: 'civ_grimhold',
    desc: 'A mountain stronghold of stone masons. Grimhold walls, towers and buildings endure far longer.',
    mods: { wallHp: 1.35, buildingHp: 1.15, towerDmg: 1.15 },
    uniqueUnit: 'grimhold_sentinel', uniqueTech: 'grimhold_bulwark', doctrineTech: 'grimhold_engineers',
    leaders: ['Castellan Dorn', 'Warden Haldor', 'Baroness Karst'],
    cities: ['Dorn', 'Haldor', 'Karst', 'Stonegate', 'Bulwark', 'Thane'],
  },
  {
    id: 'ravengard', name: 'Ravengard', archetype: 'Cavalry', banner: 'civ_ravengard',
    desc: 'A realm of open steppe and swift riders. Ravengard cavalry is faster, tougher and cheaper.',
    mods: { unitHp: { cavalry: 1.15 }, unitSpeed: { cavalry: 1.08 }, unitCost: { cavalry: 0.9 } },
    uniqueUnit: 'ravengard_rider', uniqueTech: 'ravengard_banner', doctrineTech: 'ravengard_outriders',
    leaders: ['Khan Soran', 'Rider-Marshal Vex', 'Hetman Corvin'],
    cities: ['Soran', 'Vex', 'Corvin', 'Steppe', 'Windrider', 'Khorva'],
  },
  {
    id: 'luminar', name: 'Luminar', archetype: 'Technological', banner: 'civ_luminar',
    desc: 'A scholarly principality of observatories and artificers. Luminar researches faster and sees farther.',
    mods: { researchSpeed: 1.25, towerRange: 1.10 },
    uniqueUnit: 'luminar_marksman', uniqueTech: 'luminar_codex', doctrineTech: 'luminar_artillery',
    leaders: ['Archon Selene', 'Scholar Orin', 'Magistra Fenn'],
    cities: ['Selene', 'Orin', 'Fenn', 'Prisma', 'Aether', 'Solstice'],
  },
  {
    id: 'edenmoor', name: 'Edenmoor', archetype: 'Balanced', banner: 'civ_edenmoor',
    desc: 'A federation of free towns with no weakness and no excess. Edenmoor does everything well.',
    mods: {
      gather: { food: 1.05, wood: 1.05, gold: 1.05, stone: 1.05 }, unitHp: { infantry: 1.05, archer: 1.05, cavalry: 1.05 },
      buildingHp: 1.05, researchSpeed: 1.05, startBonus: { food: 50, wood: 50, gold: 25, stone: 25 },
    },
    uniqueUnit: 'edenmoor_champion', uniqueTech: 'edenmoor_united', doctrineTech: 'edenmoor_common_levy',
    leaders: ['Chancellor Alden', 'Speaker Mira', 'Provost Ferran'],
    cities: ['Alden', 'Mira', 'Ferran', 'Freehold', 'Verdant', 'Concord'],
  },
  {
    id: 'brammoor', name: 'Brammoor', archetype: 'Siege', banner: 'civ_brammoor',
    desc: 'A mountain realm of quarries and siege yards. Brammoor builds tougher siege engines for less and its workshops cost less.',
    mods: { unitCost: { siege: 0.85 }, unitHp: { siege: 1.15 }, buildingCost: { siege_workshop: 0.8 } },
    uniqueUnit: 'brammoor_colossus', uniqueTech: 'brammoor_quarry', doctrineTech: 'brammoor_siege_masters',
    leaders: ['Forgemaster Brokk', 'Quarry Lord Harel', 'Lady Marrow'],
    cities: ['Brokk', 'Harel', 'Marrow', 'Anvilgate', 'Deepstone', 'Rampart'],
  },
  {
    id: 'sylvanor', name: 'Sylvanor', archetype: 'Woodland', banner: 'civ_sylvanor',
    desc: 'A forest confederation of archers and trackers. Sylvanor gathers wood faster and fields cheaper archers with a longer reach.',
    mods: { gather: { wood: 1.12 }, unitCost: { archer: 0.9 }, unitRange: { archer: 1.08 } },
    uniqueUnit: 'sylvanor_stalker', uniqueTech: 'sylvanor_deepwood', doctrineTech: 'sylvanor_hunters',
    leaders: ['Warden Elspeth', 'Tracker Owain', 'Matriarch Brenna'],
    cities: ['Elspeth', 'Owain', 'Brenna', 'Thornwood', 'Greymoss', 'Oakhollow'],
  },
];
export const CIV_BY_ID = Object.fromEntries(CIVS.map(c => [c.id, c]));

export const DIFFICULTY = {
  easy: { name: 'Easy', gatherMult: 0.90, researchMult: 0.9, trainMult: 0.9, villagerTarget: 16, armyTier: 8, thinkEvery: 1.8, buildSpeed: 0.85, reaction: 0.5 },
  normal: { name: 'Normal', gatherMult: 1.0, researchMult: 1.0, trainMult: 1.0, villagerTarget: 22, armyTier: 12, thinkEvery: 1.2, buildSpeed: 1.0, reaction: 0.75 },
  hard: { name: 'Hard', gatherMult: 1.12, researchMult: 1.1, trainMult: 1.1, villagerTarget: 28, armyTier: 18, thinkEvery: 0.9, buildSpeed: 1.1, reaction: 0.9 },
  expert: { name: 'Expert', gatherMult: 1.25, researchMult: 1.2, trainMult: 1.2, villagerTarget: 34, armyTier: 24, thinkEvery: 0.7, buildSpeed: 1.2, reaction: 1.0 },
};

export const PERSONALITIES = {
  balanced: { name: 'Balanced', desc: 'Steady growth, measured attacks.', wood: 0.37, food: 0.36, gold: 0.20, stone: 0.07, ageTier: 1.0, attackFactor: 1.0, wall: 0.3, expansion: 0.5, wonder: 0.5, aggression: 0.55 },
  defensive: { name: 'Defensive', desc: 'Turtles behind walls and towers, strikes only when strong.', wood: 0.35, food: 0.37, gold: 0.20, stone: 0.08, ageTier: 1.1, attackFactor: 1.35, wall: 0.95, expansion: 0.25, wonder: 0.7, aggression: 0.25 },
  aggressive: { name: 'Aggressive', desc: 'Builds early barracks and raids often.', wood: 0.34, food: 0.39, gold: 0.23, stone: 0.04, ageTier: 0.95, attackFactor: 0.65, wall: 0.1, expansion: 0.4, wonder: 0.3, aggression: 0.95 },
  economic: { name: 'Economic', desc: 'Booms its economy before building a late army.', wood: 0.36, food: 0.35, gold: 0.25, stone: 0.04, ageTier: 1.15, attackFactor: 1.2, wall: 0.4, expansion: 0.7, wonder: 0.8, aggression: 0.3 },
  expansionist: { name: 'Expansionist', desc: 'Claims new resource sites and builds forward bases.', wood: 0.38, food: 0.36, gold: 0.21, stone: 0.05, ageTier: 1.0, attackFactor: 0.9, wall: 0.35, expansion: 1.0, wonder: 0.5, aggression: 0.6 },
};

export const MAP_TYPES = [
  { id: 'continental', name: 'Continental', desc: 'Large connected landmass with lakes and rivers.' },
  { id: 'islands', name: 'Islands', desc: 'Several large islands separated by sea.' },
  { id: 'archipelago', name: 'Archipelago', desc: 'Many small islands; navies matter.' },
  { id: 'desert', name: 'Desert', desc: 'Dry dunes, scarce wood, rich gold.' },
  { id: 'forest', name: 'Forest', desc: 'Dense woodlands, abundant timber.' },
  { id: 'plains', name: 'Plains', desc: 'Open grassland, excellent for farming.' },
  { id: 'mountains', name: 'Mountains', desc: 'Ridges and narrow passes.' },
  { id: 'rivers', name: 'Rivers', desc: 'Land cut by winding rivers.' },
  { id: 'lakes', name: 'Lakes', desc: 'Rolling land with many lakes.' },
  { id: 'highlands', name: 'Highlands', desc: 'Rolling ridges, steep hills and narrow passes with scattered stone.' },
  { id: 'steppe', name: 'Steppe', desc: 'Wide open grassland with sparse woods and rich gold veins.' },
  { id: 'mixed', name: 'Mixed', desc: 'Random combination of terrain styles.' },
  { id: 'europe', name: 'Europe', desc: 'A hand-drawn map of Europe: Iberia, the British Isles, Italy, Scandinavia, the Balkans and the eastern plains.' },
  { id: 'europe_nations', name: 'Europe — Nations', desc: 'Europe divided into eight kingdoms with drawn borders: Iberia, Francia, Britannia, Germania, Italia, Byzantium, Scandinavia and Rus. Each kingdom belongs to the player with the same slot number; pick 8 players so every country is ruled by a player or an AI.' },
];
export const MAP_SIZES = [
  { id: 'small', name: 'Small (64)', tiles: 64 }, { id: 'medium', name: 'Medium (88)', tiles: 88 },
  { id: 'large', name: 'Large (112)', tiles: 112 }, { id: 'huge', name: 'Huge (144)', tiles: 144 },
];
export const START_RESOURCES = [
  { id: 'low', name: 'Low', amount: 100 }, { id: 'standard', name: 'Standard', amount: 200 },
  { id: 'high', name: 'High', amount: 400 }, { id: 'rich', name: 'Rich', amount: 1000 },
];
export const VICTORY_INFO = [
  { id: 'conquest', name: 'Conquest', desc: 'Destroy every Town Center of every enemy.' },
  { id: 'wonder', name: 'Wonder', desc: 'Finish a Wonder and defend it for 3 minutes.' },
  { id: 'relic', name: 'Relics', desc: 'Control most relics on the map for 2.5 minutes.' },
  { id: 'economic', name: 'Economic', desc: 'Gather the target total of resources first.' },
];

// ---------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------
export const UNITS = {
  villager: { name: 'Villager', icon: 'villager', cls: 'villager', age: 0, from: ['town_center'], cost: { food: 50 }, pop: 1, time: 14, hp: 45, atk: 4, range: 0, reload: 1.5, armor: { melee: 0, ranged: 0 }, speed: 58, vision: 4, radius: 7, bonus: {}, desc: 'Gathers resources, constructs and repairs buildings. Fights only in self-defence.' },
  scout: { name: 'Scout', icon: 'scout', cls: 'cavalry', age: 0, from: ['town_center', 'stable'], cost: { food: 80 }, pop: 1, time: 18, hp: 65, atk: 5, range: 0, reload: 1.4, armor: { melee: 0, ranged: 0 }, speed: 112, vision: 9, radius: 8, bonus: {}, desc: 'Fast rider with a wide line of sight. Ideal for exploration.' },
  spearman: { name: 'Spearman', icon: 'spearman', cls: 'infantry', age: 0, from: ['barracks'], cost: { food: 35, wood: 25 }, pop: 1, time: 15, hp: 60, atk: 7, range: 0, reload: 1.6, armor: { melee: 1, ranged: 0 }, speed: 60, vision: 4, radius: 7, bonus: { cavalry: 2.5, siege: 1.5 }, desc: 'Cheap infantry. Strong counter to cavalry and siege.' },
  swordsman: { name: 'Swordsman', icon: 'swordsman', cls: 'infantry', age: 1, from: ['barracks'], cost: { food: 60, gold: 20 }, pop: 1, time: 18, hp: 90, atk: 10, range: 0, reload: 1.5, armor: { melee: 2, ranged: 1 }, speed: 58, vision: 4, radius: 7, bonus: {}, desc: 'Well-rounded line infantry.' },
  heavy_infantry: { name: 'Heavy Infantry', icon: 'heavy_infantry', cls: 'infantry', age: 2, from: ['barracks'], cost: { food: 75, gold: 40 }, pop: 1, time: 22, hp: 140, atk: 14, range: 0, reload: 1.6, armor: { melee: 3, ranged: 2 }, speed: 55, vision: 4, radius: 8, bonus: { cavalry: 1.5 }, desc: 'Armoured foot soldier that holds the line.' },
  elite_infantry: { name: 'Elite Infantry', icon: 'elite_infantry', cls: 'infantry', age: 3, from: ['barracks'], cost: { food: 90, gold: 70 }, pop: 1, time: 26, hp: 200, atk: 19, range: 0, reload: 1.6, armor: { melee: 4, ranged: 3 }, speed: 56, vision: 4, radius: 8, bonus: { cavalry: 2, infantry: 1.25 }, desc: 'Imperial guard. Deadly in close combat.' },
  archer: { name: 'Archer', icon: 'archer', cls: 'archer', age: 1, from: ['archery_range'], cost: { wood: 35, gold: 25 }, pop: 1, time: 18, hp: 55, atk: 6, range: 150, reload: 2.0, armor: { melee: 0, ranged: 0 }, speed: 60, vision: 6, radius: 7, bonus: { infantry: 1.5 }, projectile: 'arrow', desc: 'Ranged infantry. Punishes slow, lightly armoured foot soldiers.' },
  crossbowman: { name: 'Crossbowman', icon: 'crossbowman', cls: 'archer', age: 2, from: ['archery_range'], cost: { wood: 40, gold: 40 }, pop: 1, time: 21, hp: 75, atk: 10, range: 165, reload: 2.2, armor: { melee: 0, ranged: 1 }, speed: 58, vision: 6, radius: 7, bonus: { infantry: 1.6 }, projectile: 'bolt', desc: 'Armour-piercing bolts. Strong against infantry.' },
  longbowman: { name: 'Longbowman', icon: 'longbowman', cls: 'archer', age: 2, from: ['archery_range'], cost: { wood: 45, gold: 55 }, pop: 1, time: 24, hp: 80, atk: 12, range: 200, reload: 2.3, armor: { melee: 0, ranged: 1 }, speed: 57, vision: 7, radius: 7, bonus: { infantry: 1.6 }, projectile: 'arrow', desc: 'Outranges every other foot archer.' },
  elite_archer: { name: 'Elite Archer', icon: 'elite_archer', cls: 'archer', age: 3, from: ['archery_range'], cost: { wood: 50, gold: 80 }, pop: 1, time: 26, hp: 95, atk: 15, range: 220, reload: 2.4, armor: { melee: 1, ranged: 2 }, speed: 58, vision: 7, radius: 7, bonus: { infantry: 1.8 }, projectile: 'arrow', desc: 'Master archer of the imperial armies.' },
  light_cavalry: { name: 'Light Cavalry', icon: 'light_cavalry', cls: 'cavalry', age: 1, from: ['stable'], cost: { food: 80, gold: 20 }, pop: 1, time: 22, hp: 120, atk: 9, range: 0, reload: 1.7, armor: { melee: 1, ranged: 1 }, speed: 105, vision: 6, radius: 9, bonus: { archer: 1.6, siege: 1.5, villager: 1.5 }, desc: 'Fast rider that hunts archers, siege and villagers.' },
  heavy_cavalry: { name: 'Heavy Cavalry', icon: 'heavy_cavalry', cls: 'cavalry', age: 2, from: ['stable'], cost: { food: 100, gold: 60 }, pop: 1, time: 26, hp: 180, atk: 14, range: 0, reload: 1.8, armor: { melee: 2, ranged: 2 }, speed: 95, vision: 6, radius: 10, bonus: { archer: 2, siege: 1.8, villager: 2 }, desc: 'Armoured shock cavalry. Vulnerable to spearmen.' },
  mounted_archer: { name: 'Mounted Archer', icon: 'mounted_archer', cls: 'cavalry', age: 3, from: ['stable'], cost: { food: 90, wood: 30, gold: 70 }, pop: 1, time: 28, hp: 120, atk: 11, range: 160, reload: 2.6, armor: { melee: 1, ranged: 1 }, speed: 100, vision: 7, radius: 9, bonus: { infantry: 1.4 }, projectile: 'arrow', desc: 'Mobile horse archer; strikes and keeps distance.' },
  battering_ram: { name: 'Battering Ram', icon: 'battering_ram', cls: 'siege', age: 2, from: ['siege_workshop'], cost: { wood: 160, gold: 75 }, pop: 3, time: 32, hp: 200, atk: 6, buildingAtk: 90, range: 0, reload: 3.0, armor: { melee: 0, ranged: 6 }, speed: 34, vision: 3, radius: 12, bonus: {}, desc: 'Heavy anti-building ram. Very resistant to arrows.' },
  catapult: { name: 'Catapult', icon: 'catapult', cls: 'siege', age: 2, from: ['siege_workshop'], cost: { wood: 180, gold: 120 }, pop: 4, time: 38, hp: 150, atk: 32, buildingAtk: 70, range: 240, minRange: 60, reload: 4.2, armor: { melee: 0, ranged: 4 }, speed: 28, vision: 5, radius: 12, bonus: {}, projectile: 'boulder', splash: 46, desc: 'Siege engine with splash damage against troops and buildings.' },
  trebuchet: { name: 'Trebuchet', icon: 'trebuchet', cls: 'siege', age: 3, from: ['siege_workshop'], cost: { wood: 220, gold: 180 }, pop: 5, time: 45, hp: 160, atk: 40, buildingAtk: 150, range: 330, minRange: 80, reload: 6.0, armor: { melee: 0, ranged: 5 }, speed: 24, vision: 6, radius: 13, bonus: {}, projectile: 'boulder', splash: 40, desc: 'Long-range siege weapon that demolishes fortifications.' },
  siege_tower: { name: 'Siege Tower', icon: 'siege_tower', cls: 'siege', age: 3, from: ['siege_workshop'], cost: { wood: 200, gold: 120 }, pop: 5, time: 40, hp: 500, atk: 10, buildingAtk: 25, range: 0, reload: 2.5, armor: { melee: 5, ranged: 10 }, speed: 30, vision: 4, radius: 13, bonus: {}, desc: 'Armoured mobile tower that shrugs off arrows while it crushes gates.' },
  fishing_boat: { name: 'Fishing Boat', icon: 'fishing_boat', cls: 'naval', age: 0, from: ['dock'], cost: { wood: 75 }, pop: 1, time: 16, hp: 90, atk: 0, range: 0, reload: 0, armor: { melee: 0, ranged: 2 }, speed: 76, vision: 6, radius: 10, bonus: {}, worker: true, desc: 'Gathers fish from shoals and returns food to a Dock.' },
  transport_ship: { name: 'Transport Ship', icon: 'transport_ship', cls: 'naval', age: 1, from: ['dock'], cost: { wood: 100 }, pop: 2, time: 25, hp: 250, atk: 0, range: 0, reload: 0, armor: { melee: 0, ranged: 4 }, speed: 82, vision: 6, radius: 12, bonus: {}, capacity: 10, desc: 'Carries up to 10 land units across water.' },
  warship: { name: 'Warship', icon: 'warship', cls: 'naval', age: 1, from: ['dock'], cost: { wood: 150, gold: 50 }, pop: 2, time: 28, hp: 300, atk: 14, range: 170, reload: 2.2, armor: { melee: 0, ranged: 3 }, speed: 74, vision: 7, radius: 12, bonus: { naval: 1.5 }, projectile: 'bolt', desc: 'Arrow-firing warship that controls coastlines.' },
  advanced_warship: { name: 'Advanced Warship', icon: 'advanced_warship', cls: 'naval', age: 3, from: ['dock'], cost: { wood: 250, gold: 100 }, pop: 3, time: 40, hp: 520, atk: 24, range: 200, reload: 2.4, armor: { melee: 2, ranged: 5 }, speed: 70, vision: 8, radius: 14, bonus: { naval: 2 }, buildingAtk: 20, projectile: 'ballista', desc: 'Heavy flagship with a ship-mounted ballista.' },
  trade_cart: { name: 'Trade Cart', icon: 'trade_cart', cls: 'trade', age: 0, from: ['market'], cost: { wood: 80, gold: 40 }, pop: 1, time: 20, hp: 110, atk: 0, range: 0, reload: 0, armor: { melee: 0, ranged: 2 }, speed: 62, vision: 5, radius: 9, bonus: {}, trader: true, post: 'market', desc: 'Travels between your markets or Town Centers and earns gold. Enemies can raid it.' },
  trade_ship: { name: 'Trade Ship', icon: 'trade_ship', cls: 'naval', age: 2, from: ['dock'], cost: { wood: 120, gold: 30 }, pop: 2, time: 25, hp: 220, atk: 0, range: 0, reload: 0, armor: { melee: 0, ranged: 3 }, speed: 86, vision: 6, radius: 12, bonus: {}, trader: true, post: 'dock', desc: 'Sea merchant that trades between two Docks for gold.' },
  // ---- Unique units ----
  valdoria_warden: { name: 'Harvester Warden', icon: 'valdoria_warden', cls: 'infantry', civ: 'valdoria', age: 2, from: ['castle'], cost: { food: 80, gold: 30 }, pop: 1, time: 20, hp: 140, atk: 12, range: 0, reload: 1.6, armor: { melee: 2, ranged: 2 }, speed: 60, vision: 4, radius: 8, bonus: { cavalry: 2.5, siege: 1.5 }, desc: 'Valdorian elite polearm guard. Crushes cavalry and siege.' },
  kaldmark_ironbreaker: { name: 'Ironbreaker', icon: 'kaldmark_ironbreaker', cls: 'infantry', civ: 'kaldmark', age: 3, from: ['castle'], cost: { food: 85, gold: 55 }, pop: 1, time: 24, hp: 215, atk: 21, range: 0, reload: 1.6, armor: { melee: 4, ranged: 2 }, speed: 58, vision: 4, radius: 9, bonus: { infantry: 1.4, cavalry: 1.5 }, desc: 'Kaldmark great-axe elite. Tears through other infantry.' },
  thalassara_reaver: { name: 'Tide Reaver', icon: 'thalassara_reaver', cls: 'naval', civ: 'thalassara', age: 2, from: ['dock'], cost: { wood: 180, gold: 80 }, pop: 2, time: 34, hp: 430, atk: 19, range: 185, reload: 2.1, armor: { melee: 1, ranged: 4 }, speed: 82, vision: 8, radius: 13, bonus: { naval: 2 }, buildingAtk: 24, projectile: 'bolt', desc: 'Thalassaran raider galley with a reinforced ram bow.' },
  aurelia_lancer: { name: 'Gilded Lancer', icon: 'aurelia_lancer', cls: 'cavalry', civ: 'aurelia', age: 3, from: ['castle'], cost: { food: 95, gold: 70 }, pop: 1, time: 26, hp: 190, atk: 16, range: 0, reload: 1.7, armor: { melee: 2, ranged: 2 }, speed: 108, vision: 6, radius: 10, bonus: { archer: 2, siege: 2, villager: 2 }, desc: 'Aurelian mercenary lancer; swift and richly armoured.' },
  grimhold_sentinel: { name: 'Bulwark Sentinel', icon: 'grimhold_sentinel', cls: 'infantry', civ: 'grimhold', age: 2, from: ['castle'], cost: { food: 75, gold: 35 }, pop: 1, time: 22, hp: 195, atk: 10, range: 0, reload: 1.7, armor: { melee: 5, ranged: 4 }, speed: 48, vision: 4, radius: 9, bonus: { cavalry: 2.5 }, desc: 'Grimhold shield-wall veteran. Almost impossible to shoot down.' },
  ravengard_rider: { name: 'Storm Rider', icon: 'ravengard_rider', cls: 'cavalry', civ: 'ravengard', age: 2, from: ['castle'], cost: { food: 100, gold: 50 }, pop: 1, time: 24, hp: 170, atk: 13, range: 0, reload: 1.7, armor: { melee: 2, ranged: 2 }, speed: 104, vision: 6, radius: 10, bonus: { archer: 2, siege: 2, villager: 2 }, desc: 'Ravengard outrider that runs down ranged troops and siege.' },
  luminar_marksman: { name: 'Prism Marksman', icon: 'luminar_marksman', cls: 'archer', civ: 'luminar', age: 3, from: ['castle'], cost: { wood: 50, gold: 80 }, pop: 1, time: 25, hp: 85, atk: 16, range: 230, reload: 2.2, armor: { melee: 1, ranged: 2 }, speed: 60, vision: 8, radius: 7, bonus: { infantry: 1.7 }, projectile: 'bolt', desc: 'Luminar sharpshooter with a crystal sight and huge range.' },
  edenmoor_champion: { name: 'Verdant Champion', icon: 'edenmoor_champion', cls: 'infantry', civ: 'edenmoor', age: 3, from: ['castle'], cost: { food: 80, gold: 55 }, pop: 1, time: 24, hp: 200, atk: 17, range: 0, reload: 1.6, armor: { melee: 3, ranged: 3 }, speed: 60, vision: 4, radius: 9, bonus: { cavalry: 2, infantry: 1.2 }, regen: 1.2, desc: 'Edenmoor guardian who slowly regenerates health.' },
  brammoor_colossus: { name: 'Brammoor Colossus', icon: 'brammoor_colossus', cls: 'siege', civ: 'brammoor', age: 3, from: ['castle'], cost: { wood: 220, gold: 140 }, pop: 4, time: 44, hp: 420, atk: 30, buildingAtk: 140, range: 260, minRange: 70, reload: 5.0, armor: { melee: 3, ranged: 8 }, speed: 26, vision: 6, radius: 15, bonus: {}, projectile: 'boulder', splash: 50, desc: 'Brammoor armoured bombard. A towering siege engine that hurls heavy stones and shrugs off arrows.' },
  sylvanor_stalker: { name: 'Thornwood Stalker', icon: 'sylvanor_stalker', cls: 'archer', civ: 'sylvanor', age: 3, from: ['castle'], cost: { wood: 55, gold: 70 }, pop: 1, time: 25, hp: 90, atk: 15, range: 235, reload: 2.2, armor: { melee: 1, ranged: 2 }, speed: 66, vision: 8, radius: 7, bonus: { infantry: 1.7 }, projectile: 'arrow', desc: 'Sylvanor master archer. Moves swiftly through the woods and looses long, silent shots.' },
  sovereign: { name: 'Sovereign', icon: 'sovereign', cls: 'hero', age: 99, from: [], cost: {}, pop: 0, time: 0, hp: 950, atk: 32, buildingAtk: 12, range: 1.3, reload: 1.1, armor: { melee: 4, ranged: 5 }, speed: 78, vision: 9, radius: 10, bonus: { infantry: 1.3, cavalry: 1.3, siege: 1.5, archer: 1.15 }, regen: 1.5, desc: 'Crowned ruler of the realm. In Regicide, if the Sovereign falls, the realm is defeated.' },
};

// ---------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------
export const BUILDINGS = {
  town_center: { name: 'Town Center', icon: 'town_center', size: 3, age: 0, cost: { wood: 275, stone: 100 }, time: 60, hp: 2400, armor: { melee: 4, ranged: 8 }, pop: BALANCE.basePop, dropoff: ['food', 'wood', 'gold', 'stone'], trains: ['villager', 'scout'], attack: { atk: 7, range: 190, reload: 2.2 }, desc: 'Heart of the settlement. Trains villagers, accepts all resources, advances ages and researches civilization and defence techs.' },
  house: { name: 'House', icon: 'house', size: 2, age: 0, cost: { wood: 30 }, time: 14, hp: 550, armor: { melee: 2, ranged: 3 }, pop: BALANCE.housePop, desc: 'Increases population limit.' },
  storehouse: { name: 'Storehouse', icon: 'storehouse', size: 2, age: 0, cost: { wood: 50 }, time: 16, hp: 650, armor: { melee: 2, ranged: 3 }, dropoff: ['food', 'wood', 'gold', 'stone'], desc: 'General drop-off point for all resources. Good for distant camps.' },
  mill: { name: 'Mill', icon: 'mill', size: 2, age: 0, cost: { wood: 100 }, time: 18, hp: 600, armor: { melee: 2, ranged: 3 }, dropoff: ['food'], desc: 'Food drop-off. Farms must be placed within 10 tiles of a Mill or Town Center.' },
  lumber_camp: { name: 'Lumber Camp', icon: 'lumber_camp', size: 2, age: 0, cost: { wood: 100 }, time: 16, hp: 600, armor: { melee: 2, ranged: 3 }, dropoff: ['wood'], desc: 'Wood drop-off point near forests.' },
  mining_camp: { name: 'Mining Camp', icon: 'mining_camp', size: 2, age: 0, cost: { wood: 100 }, time: 16, hp: 600, armor: { melee: 2, ranged: 3 }, dropoff: ['gold', 'stone'], desc: 'Gold and stone drop-off point.' },
  market: { name: 'Market', icon: 'market', size: 2, age: 0, cost: { wood: 175 }, time: 24, hp: 800, armor: { melee: 3, ranged: 4 }, dropoff: ['food', 'wood', 'gold', 'stone'], trains: ['trade_cart'], trade: true, desc: 'Exchange resources at dynamic prices, train Trade Carts and serve as a trade post.' },
  farm: { name: 'Farm', icon: 'farm', size: 2, age: 0, cost: { wood: 60 }, time: 12, hp: 300, armor: { melee: 0, ranged: 0 }, farm: { food: 350 }, desc: 'Renewable food source worked by a villager. Needs a Mill or Town Center within 10 tiles. Can be rebuilt when exhausted.' },
  dock: { name: 'Dock', icon: 'dock', size: 3, age: 0, cost: { wood: 150 }, time: 26, hp: 900, armor: { melee: 2, ranged: 5 }, dropoff: ['food'], trains: ['fishing_boat', 'transport_ship', 'warship', 'trade_ship'], trade: true, shore: true, desc: 'Must be built on shallow water next to land. Trains ships, accepts fish and acts as a trade post.' },
  barracks: { name: 'Barracks', icon: 'barracks', size: 3, age: 0, cost: { wood: 150 }, time: 28, hp: 1000, armor: { melee: 3, ranged: 5 }, trains: ['spearman', 'swordsman', 'heavy_infantry', 'elite_infantry'], desc: 'Trains infantry and researches Conscription.' },
  archery_range: { name: 'Archery Range', icon: 'archery_range', size: 3, age: 1, cost: { wood: 175 }, time: 30, hp: 900, armor: { melee: 2, ranged: 4 }, trains: ['archer', 'crossbowman', 'longbowman', 'elite_archer'], desc: 'Trains archers.' },
  stable: { name: 'Stable', icon: 'stable', size: 3, age: 1, cost: { wood: 175 }, time: 30, hp: 1000, armor: { melee: 2, ranged: 4 }, trains: ['scout', 'light_cavalry', 'heavy_cavalry', 'mounted_archer'], desc: 'Trains cavalry.' },
  siege_workshop: { name: 'Siege Workshop', icon: 'siege_workshop', size: 3, age: 2, cost: { wood: 200 }, time: 34, hp: 1000, armor: { melee: 2, ranged: 4 }, trains: ['battering_ram', 'catapult', 'trebuchet', 'siege_tower'], desc: 'Builds siege weapons.' },
  blacksmith: { name: 'Blacksmith', icon: 'blacksmith', size: 3, age: 1, cost: { wood: 150 }, time: 28, hp: 1000, armor: { melee: 2, ranged: 4 }, desc: 'Researches military attack, armour and range technologies.' },
  castle: { name: 'Castle', icon: 'castle', size: 4, age: 2, cost: { wood: 650, stone: 300 }, time: 80, hp: 4500, armor: { melee: 6, ranged: 12 }, trains: ['__unique__'], attack: { atk: 12, range: 220, reload: 2.0 }, desc: 'Powerful fortress that fires arrows and trains your civilization\'s unique unit.' },
  watchtower: { name: 'Watchtower', icon: 'watchtower', size: 1, age: 1, cost: { wood: 100, stone: 50 }, time: 20, hp: 800, armor: { melee: 3, ranged: 6 }, attack: { atk: 8, range: 190, reload: 2.2 }, desc: 'Defensive tower that shoots enemies and reveals the area.' },
  fortified_tower: { name: 'Fortified Tower', icon: 'fortified_tower', size: 1, age: 2, cost: { wood: 200, stone: 150 }, time: 32, hp: 1500, armor: { melee: 5, ranged: 9 }, attack: { atk: 14, range: 215, reload: 2.0 }, desc: 'Heavy stone tower with a long reach.' },
  palisade: { name: 'Wooden Wall', icon: 'palisade', size: 1, age: 0, cost: { wood: 2 }, time: 3, hp: 250, armor: { melee: 2, ranged: 4 }, wall: true, desc: 'Cheap wooden barrier. Drag to build a whole wall line.' },
  stone_wall: { name: 'Stone Wall', icon: 'stone_wall', size: 1, age: 1, cost: { stone: 5 }, time: 5, hp: 1200, armor: { melee: 4, ranged: 8 }, wall: true, desc: 'Durable stone barrier. Drag to build a whole wall line.' },
  gate: { name: 'Gate', icon: 'gate', size: 1, age: 1, cost: { stone: 30 }, time: 8, hp: 1500, armor: { melee: 4, ranged: 8 }, wall: true, gate: true, desc: 'Your own units can pass through your gates. Enemy units cannot.' },
  wonder: { name: 'Wonder', icon: 'wonder', size: 4, age: 3, cost: { food: 1000, wood: 1000, gold: 1000, stone: 1000 }, time: 180, hp: 5000, armor: { melee: 6, ranged: 12 }, wonder: true, desc: 'Monumental building. If it stands for 3 minutes you win a Wonder victory (when that rule is enabled).' },
};

// ---------------------------------------------------------------------------
// Technologies
// ---------------------------------------------------------------------------
export const TECHS = [
  // Economy
  { id: 'axes', icon: 't_wood_axe', name: 'Iron Axes', cat: 'economy', age: 0, at: 'lumber_camp', cost: { food: 100, wood: 50 }, time: 20, req: [], mods: { gather: { wood: 1.2 } }, desc: 'Villagers chop wood 20% faster.' },
  { id: 'plough', icon: 't_plow', name: 'Iron Plough', cat: 'economy', age: 0, at: 'mill', cost: { food: 150, wood: 60 }, time: 22, req: [], mods: { farmRate: 1.2 }, desc: 'Farms produce food 20% faster.' },
  { id: 'gold_mining', icon: 't_gold_mine', name: 'Gold Mining', cat: 'economy', age: 0, at: 'mining_camp', cost: { food: 120, wood: 75 }, time: 20, req: [], mods: { gather: { gold: 1.2 } }, desc: 'Villagers mine gold 20% faster.' },
  { id: 'stone_mining', icon: 't_war_pick', name: 'Stone Mining', cat: 'economy', age: 0, at: 'mining_camp', cost: { food: 120, wood: 75 }, time: 20, req: [], mods: { gather: { stone: 1.2 } }, desc: 'Villagers mine stone 20% faster.' },
  { id: 'wheelbarrow', icon: 't_wheelbarrow', name: 'Wheelbarrow', cat: 'economy', age: 1, at: 'town_center', cost: { food: 175, wood: 50 }, time: 25, req: [], mods: { carry: 1.25, unitSpeed: { villager: 1.1 } }, desc: 'Villagers carry 25% more and walk 10% faster.' },
  { id: 'double_axe', icon: 't_sharp_axe', name: 'Double-Bit Axe', cat: 'economy', age: 1, at: 'lumber_camp', cost: { food: 200, wood: 100 }, time: 30, req: ['axes'], mods: { gather: { wood: 1.2 } }, desc: 'Villagers chop wood another 20% faster.' },
  { id: 'heavy_plough', icon: 't_plow', name: 'Heavy Plough', cat: 'economy', age: 1, at: 'mill', cost: { food: 250, wood: 120 }, time: 30, req: ['plough'], mods: { farmRate: 1.25 }, desc: 'Farms produce food another 25% faster.' },
  { id: 'gold_shaft', icon: 't_mine_wagon', name: 'Shaft Mining', cat: 'economy', age: 1, at: 'mining_camp', cost: { food: 220, wood: 120 }, time: 30, req: ['gold_mining'], mods: { gather: { gold: 1.2 } }, desc: 'Villagers mine gold another 20% faster.' },
  { id: 'stone_saw', icon: 't_saw', name: 'Stone Saws', cat: 'economy', age: 1, at: 'mining_camp', cost: { food: 220, wood: 120 }, time: 30, req: ['stone_mining'], mods: { gather: { stone: 1.2 } }, desc: 'Villagers mine stone another 20% faster.' },
  { id: 'pack_harness', icon: 't_knapsack', name: 'Pack Harness', cat: 'economy', age: 2, at: 'town_center', cost: { food: 300, wood: 150 }, time: 35, req: ['wheelbarrow'], mods: { carry: 1.3 }, desc: 'Villagers carry 30% more resources.' },
  { id: 'banking', icon: 't_coins', name: 'Banking', cat: 'economy', age: 2, at: 'market', cost: { food: 200, gold: 100 }, time: 35, req: [], mods: { tradeProfit: 1.35 }, desc: 'Trade carts and trade ships earn 35% more gold.' },
  { id: 'guild_charter', icon: 't_scroll_quill', name: 'Merchant Guilds', cat: 'economy', age: 3, at: 'market', cost: { food: 300, wood: 200 }, time: 45, req: ['banking'], mods: { tradeProfit: 1.4 }, desc: 'Trade income increases another 40%.' },
  // Military
  { id: 'forging', icon: 't_anvil_impact', name: 'Forging', cat: 'military', age: 1, at: 'blacksmith', cost: { food: 150, gold: 75 }, time: 25, req: [], mods: { unitAtk: { infantry: 1.15, cavalry: 1.15, archer: 1.1 } }, desc: 'Infantry and cavalry hit 15% harder; archers 10% harder.' },
  { id: 'scale_armor', icon: 't_metal_scales', name: 'Scale Armour', cat: 'military', age: 1, at: 'blacksmith', cost: { food: 150, gold: 100 }, time: 25, req: [], mods: { unitHp: { infantry: 1.15, cavalry: 1.15, villager: 1.1 } }, desc: 'Infantry and cavalry gain 15% health; villagers 10%.' },
  { id: 'fletching', icon: 't_arrow_flights', name: 'Fletching', cat: 'military', age: 1, at: 'blacksmith', cost: { food: 120, gold: 80 }, time: 25, req: [], mods: { unitAtk: { archer: 1.15 }, unitRange: { archer: 1.1 } }, desc: 'Archers deal 15% more damage and shoot 10% farther.' },
  { id: 'padded_armor', icon: 't_leather_armor', name: 'Padded Archer Armour', cat: 'military', age: 1, at: 'blacksmith', cost: { food: 100, wood: 80 }, time: 20, req: [], mods: { unitArmor: { archer: 1 } }, desc: 'Archers gain +1 armour.' },
  { id: 'iron_casting', icon: 't_metal_plate', name: 'Iron Casting', cat: 'military', age: 2, at: 'blacksmith', cost: { food: 220, gold: 150 }, time: 35, req: ['forging'], mods: { unitAtk: { infantry: 1.15, cavalry: 1.15, archer: 1.1 } }, desc: 'Military attack rises another 15% (archers 10%).' },
  { id: 'chain_mail', icon: 't_chain_mail', name: 'Chain Mail', cat: 'military', age: 2, at: 'blacksmith', cost: { food: 220, gold: 150 }, time: 35, req: ['scale_armor'], mods: { unitHp: { infantry: 1.15, cavalry: 1.15 } }, desc: 'Infantry and cavalry gain 15% more health.' },
  { id: 'bodkin_arrow', icon: 't_arrowhead', name: 'Bodkin Arrow', cat: 'military', age: 2, at: 'blacksmith', cost: { food: 180, gold: 120 }, time: 30, req: ['fletching'], mods: { unitAtk: { archer: 1.2 } }, desc: 'Archers deal 20% more damage.' },
  { id: 'conscription', icon: 't_swordman', name: 'Conscription', cat: 'military', age: 2, at: 'barracks', cost: { food: 200, gold: 100 }, time: 30, req: [], mods: { trainSpeed: 1.25 }, desc: 'All military units train 25% faster.' },
  { id: 'siege_engineering', icon: 't_gear_hammer', name: 'Siege Engineering', cat: 'military', age: 2, at: 'siege_workshop', cost: { wood: 200, gold: 150 }, time: 35, req: [], mods: { unitAtk: { siege: 1.25 }, unitSpeed: { siege: 1.15 } }, desc: 'Siege weapons deal 25% more damage and move 15% faster.' },
  { id: 'plate_armor', icon: 't_breastplate', name: 'Plate Armour', cat: 'military', age: 3, at: 'blacksmith', cost: { food: 300, gold: 250 }, time: 45, req: ['chain_mail'], mods: { unitHp: { infantry: 1.2, cavalry: 1.2 } }, desc: 'Infantry and cavalry gain 20% more health.' },
  { id: 'blast_furnace', icon: 't_fire', name: 'Blast Furnace', cat: 'military', age: 3, at: 'blacksmith', cost: { food: 300, gold: 250 }, time: 45, req: ['iron_casting'], mods: { unitAtk: { infantry: 1.2, cavalry: 1.2, archer: 1.15 } }, desc: 'Military attack rises by 20% (archers 15%).' },
  { id: 'bracer', icon: 't_bracer', name: 'Bracer', cat: 'military', age: 3, at: 'blacksmith', cost: { food: 250, gold: 200 }, time: 40, req: ['bodkin_arrow'], mods: { unitAtk: { archer: 1.2 }, unitRange: { archer: 1.15 } }, desc: 'Archers deal 20% more damage and shoot 15% farther.' },
  // Defense
  { id: 'masonry', icon: 't_brick_wall', name: 'Masonry', cat: 'defense', age: 1, at: 'town_center', cost: { food: 120, wood: 100 }, time: 25, req: [], mods: { buildingHp: 1.2, wallHp: 1.25 }, desc: 'Buildings gain 20% health; walls 25%.' },
  { id: 'tower_upgrades', icon: 't_watchtower', name: 'Signal Towers', cat: 'defense', age: 1, at: 'town_center', cost: { wood: 150, stone: 100 }, time: 30, req: [], mods: { towerDmg: 1.3, towerRange: 1.15 }, desc: 'Towers and Town Centers deal 30% more damage and see 15% farther.' },
  { id: 'hoardings', icon: 't_wooden_fence', name: 'Hoardings', cat: 'defense', age: 2, at: 'town_center', cost: { food: 250, stone: 200 }, time: 35, req: ['masonry'], mods: { buildingHp: 1.2, wallHp: 1.3 }, desc: 'Buildings gain 20% health; walls 30%.' },
  { id: 'ballistics', icon: 't_crosshair_arrow', name: 'Ballistics', cat: 'defense', age: 3, at: 'town_center', cost: { food: 250, gold: 200 }, time: 40, req: ['tower_upgrades'], mods: { towerDmg: 1.3, towerRange: 1.1 }, desc: 'Towers and Town Centers deal 30% more damage and see 10% farther.' },
  { id: 'fortifications', icon: 't_locked_fortress', name: 'Fortifications', cat: 'defense', age: 3, at: 'town_center', cost: { wood: 300, stone: 250 }, time: 45, req: ['hoardings'], mods: { wallHp: 1.4, buildingHp: 1.15 }, desc: 'Walls gain 40% health; buildings 15%.' },
  // Civilization
  { id: 'civic_planning', icon: 't_village', name: 'Civic Planning', cat: 'civilization', age: 1, at: 'town_center', cost: { food: 150, wood: 100 }, time: 25, req: [], mods: { housePop: 3, popBonus: 5 }, desc: 'Houses hold 3 more people; population cap +5.' },
  { id: 'scholarly_court', icon: 't_spell_book', name: 'Scholarly Court', cat: 'civilization', age: 2, at: 'town_center', cost: { food: 200, gold: 150 }, time: 35, req: [], mods: { researchSpeed: 1.2 }, desc: 'All technologies research 20% faster.' },
  { id: 'imperial_authority', icon: 't_imperial_crown', name: 'Imperial Authority', cat: 'civilization', age: 3, at: 'town_center', cost: { food: 400, gold: 300 }, time: 50, req: [], mods: { unitHp: { infantry: 1.1, cavalry: 1.1, archer: 1.1 }, popBonus: 10 }, desc: 'All military units gain 10% health; population cap +10.' },
  // Unique civilization techs
  { id: 'valdoria_harvest', icon: 't_wheat', name: 'Abundant Harvest', cat: 'civilization', civ: 'valdoria', age: 2, at: 'town_center', cost: { food: 250, wood: 150 }, time: 35, req: [], mods: { gather: { food: 1.15 }, farmRate: 1.25 }, desc: 'Food gathering +15%, farm output +25%.' },
  { id: 'kaldmark_warforge', icon: 't_anvil', name: 'War Forge', cat: 'civilization', civ: 'kaldmark', age: 3, at: 'town_center', cost: { food: 300, gold: 200 }, time: 40, req: [], mods: { unitAtk: { infantry: 1.15 }, trainSpeed: 1.15 }, desc: 'Infantry attack +15%; military trains 15% faster.' },
  { id: 'thalassara_deepsea', icon: 't_ship_wheel', name: 'Deep Sea Masters', cat: 'civilization', civ: 'thalassara', age: 2, at: 'town_center', cost: { food: 200, gold: 150 }, time: 35, req: [], mods: { unitAtk: { naval: 1.25 }, gather: { food: 1.1 } }, desc: 'Ships deal 25% more damage; food gathering +10%.' },
  { id: 'aurelia_ledger', icon: 't_abacus', name: 'Golden Ledger', cat: 'civilization', civ: 'aurelia', age: 2, at: 'town_center', cost: { food: 200, gold: 200 }, time: 35, req: [], mods: { tradeProfit: 1.4, researchSpeed: 1.1 }, desc: 'Trade income +40%; research 10% faster.' },
  { id: 'grimhold_bulwark', icon: 't_stone_tower', name: 'Stone Bulwark', cat: 'civilization', civ: 'grimhold', age: 2, at: 'town_center', cost: { wood: 250, stone: 200 }, time: 35, req: [], mods: { buildingHp: 1.2, towerDmg: 1.25 }, desc: 'Buildings gain 20% health; tower damage +25%.' },
  { id: 'ravengard_banner', icon: 't_tattered_banner', name: 'Raven Banner', cat: 'civilization', civ: 'ravengard', age: 3, at: 'town_center', cost: { food: 300, gold: 200 }, time: 40, req: [], mods: { unitAtk: { cavalry: 1.2 }, unitSpeed: { cavalry: 1.1 } }, desc: 'Cavalry attack +20%; cavalry speed +10%.' },
  { id: 'luminar_codex', icon: 't_book_cover', name: 'Astral Codex', cat: 'civilization', civ: 'luminar', age: 2, at: 'town_center', cost: { food: 250, gold: 200 }, time: 35, req: [], mods: { researchSpeed: 1.3, unitRange: { archer: 1.1 } }, desc: 'Research 30% faster; archers shoot 10% farther.' },
  { id: 'edenmoor_united', icon: 't_shaking_hands', name: 'United Provinces', cat: 'civilization', civ: 'edenmoor', age: 3, at: 'town_center', cost: { food: 250, wood: 250 }, time: 40, req: [], mods: { carry: 1.2, unitHp: { infantry: 1.1, cavalry: 1.1, archer: 1.1 } }, desc: 'Villagers carry 20% more; military units gain 10% health.' },
  // ---- Civilization military doctrines (2.0.0): a second unique technology for every realm.
  { id: 'valdoria_yeomanry', icon: 't_wheat', name: 'Yeoman Levy', cat: 'military', civ: 'valdoria', age: 2, at: 'barracks', cost: { food: 180, wood: 100 }, time: 30, req: [], mods: { unitHp: { infantry: 1.12 }, gather: { food: 1.05 } }, desc: 'Freeholder levies give infantry 12% more health and food gathering +5%.' },
  { id: 'kaldmark_shieldwall', icon: 't_metal_plate', name: 'Shield Wall', cat: 'military', civ: 'kaldmark', age: 2, at: 'barracks', cost: { food: 200, gold: 100 }, time: 30, req: [], mods: { unitArmor: { infantry: 1 }, unitHp: { infantry: 1.08 } }, desc: 'Locked shields give infantry +1 armour and 8% more health.' },
  { id: 'thalassara_marines', icon: 't_ship_wheel', name: 'Marine Companies', cat: 'military', civ: 'thalassara', age: 2, at: 'dock', cost: { wood: 180, gold: 120 }, time: 32, req: [], mods: { unitAtk: { naval: 1.15 }, unitHp: { naval: 1.1 } }, desc: 'Trained marines make warships deal 15% more damage and gain 10% health.' },
  { id: 'aurelia_bank', icon: 't_abacus', name: 'Bank of Aurelia', cat: 'economy', civ: 'aurelia', age: 3, at: 'market', cost: { food: 250, gold: 250 }, time: 40, req: ['banking'], mods: { tradeProfit: 1.25, marketFee: 0.85 }, desc: 'Trade income +25%; Market purchases cost 15% less gold.' },
  { id: 'grimhold_engineers', icon: 't_gear_hammer', name: 'Fortress Engineers', cat: 'military', civ: 'grimhold', age: 3, at: 'siege_workshop', cost: { wood: 220, stone: 150 }, time: 40, req: ['siege_engineering'], mods: { unitHp: { siege: 1.2 }, buildingHp: 1.1 }, desc: 'Siege engines gain 20% health and all buildings gain 10% health.' },
  { id: 'ravengard_outriders', icon: 't_tattered_banner', name: 'Steppe Outriders', cat: 'military', civ: 'ravengard', age: 2, at: 'stable', cost: { food: 200, gold: 120 }, time: 32, req: [], mods: { unitSpeed: { cavalry: 1.08 }, unitAtk: { cavalry: 1.08 } }, desc: 'Cavalry moves 8% faster and deals 8% more damage.' },
  { id: 'luminar_artillery', icon: 't_crosshair_arrow', name: 'Calculated Bombardment', cat: 'military', civ: 'luminar', age: 3, at: 'siege_workshop', cost: { wood: 220, gold: 200 }, time: 40, req: ['siege_engineering'], mods: { unitAtk: { siege: 1.12 }, unitRange: { siege: 1.12 } }, desc: 'Siege engines deal 12% more damage and fire 12% farther.' },
  { id: 'edenmoor_common_levy', icon: 't_shaking_hands', name: 'Common Levy', cat: 'military', civ: 'edenmoor', age: 2, at: 'town_center', cost: { food: 200, wood: 120 }, time: 30, req: [], mods: { trainSpeed: 1.12, unitCost: { infantry: 0.9, archer: 0.92 } }, desc: 'Military trains 12% faster; infantry costs 10% less and archers 8% less.' },
  { id: 'brammoor_quarry', icon: 't_war_pick', name: 'Quarry Engineering', cat: 'civilization', civ: 'brammoor', age: 2, at: 'town_center', cost: { wood: 250, stone: 150 }, time: 35, req: [], mods: { unitCost: { siege: 0.88 }, unitHp: { siege: 1.15 } }, desc: 'Siege engines cost 12% less and gain 15% health.' },
  { id: 'sylvanor_deepwood', icon: 't_wood_axe', name: 'Deepwood Lore', cat: 'civilization', civ: 'sylvanor', age: 2, at: 'town_center', cost: { food: 200, wood: 150 }, time: 35, req: [], mods: { gather: { wood: 1.15 }, unitRange: { archer: 1.1 } }, desc: 'Wood gathering +15%; archers shoot 10% farther.' },
  { id: 'brammoor_siege_masters', icon: 't_gear_hammer', name: 'Siege Masters', cat: 'military', civ: 'brammoor', age: 3, at: 'siege_workshop', cost: { wood: 220, gold: 160 }, time: 40, req: ['siege_engineering'], mods: { unitAtk: { siege: 1.18 }, unitSpeed: { siege: 1.1 } }, desc: 'Siege weapons deal 18% more damage and move 10% faster.' },
  { id: 'sylvanor_hunters', icon: 't_arrow_flights', name: 'Silent Hunters', cat: 'military', civ: 'sylvanor', age: 3, at: 'archery_range', cost: { food: 220, wood: 150 }, time: 38, req: [], mods: { unitAtk: { archer: 1.15 }, unitSpeed: { archer: 1.08 } }, desc: 'Archers deal 15% more damage and move 8% faster.' },
  // ---- General military doctrines and economic improvements (2.0.0)
  { id: 'coinage', icon: 't_coins', name: 'Coinage', cat: 'economy', age: 1, at: 'market', cost: { food: 150, gold: 80 }, time: 25, req: [], mods: { tradeProfit: 1.2, marketFee: 0.92 }, desc: 'Trade income +20%; Market purchases cost 8% less gold.' },
  { id: 'crop_rotation', icon: 't_plow', name: 'Crop Rotation', cat: 'economy', age: 2, at: 'mill', cost: { food: 250, wood: 100 }, time: 30, req: ['heavy_plough'], mods: { farmRate: 1.18, gather: { food: 1.06 } }, desc: 'Farms produce 18% more food and villagers gather food 6% faster.' },
  { id: 'field_logistics', icon: 't_wheelbarrow', name: 'Field Logistics', cat: 'military', age: 2, at: 'town_center', cost: { food: 200, wood: 100 }, time: 30, req: [], mods: { unitSpeed: { infantry: 1.06, siege: 1.1 }, carry: 1.12 }, desc: 'Infantry moves 6% faster, siege 10% faster and villagers carry 12% more.' },
  { id: 'combined_arms', icon: 't_swordman', name: 'Combined Arms', cat: 'military', age: 2, at: 'barracks', cost: { food: 200, gold: 150 }, time: 35, req: [], mods: { unitAtk: { infantry: 1.08, archer: 1.08, cavalry: 1.08 } }, desc: 'Infantry, archers and cavalry deal 8% more damage.' },
  { id: 'naval_architecture', icon: 't_ship_wheel', name: 'Naval Architecture', cat: 'military', age: 2, at: 'dock', cost: { wood: 200, gold: 100 }, time: 35, req: [], mods: { unitHp: { naval: 1.15 }, unitSpeed: { naval: 1.08 } }, desc: 'Ships gain 15% health and move 8% faster.' },
  { id: 'siege_tactics', icon: 't_gear_hammer', name: 'Siege Tactics', cat: 'military', age: 3, at: 'siege_workshop', cost: { wood: 250, gold: 150 }, time: 40, req: ['siege_engineering'], mods: { unitAtk: { siege: 1.15 }, unitArmor: { siege: 1 } }, desc: 'Siege weapons deal 15% more damage and gain +1 armour.' },
];
export const TECH_BY_ID = Object.fromEntries(TECHS.map(t => [t.id, t]));

export const RESOURCE_INFO = {
  tree: { name: 'Tree', res: 'wood', amount: 140, blocked: true, icon: 'tree' },
  berries: { name: 'Berry Bush', res: 'food', amount: 150, blocked: true, icon: 'berries' },
  gold: { name: 'Gold Vein', res: 'gold', amount: 450, blocked: true, icon: 'gold' },
  stone: { name: 'Stone Outcrop', res: 'stone', amount: 400, blocked: true, icon: 'stone' },
  fish: { name: 'Fish Shoal', res: 'food', amount: 220, blocked: false, icon: 'fish' },
  carcass: { name: 'Carcass', res: 'food', amount: 120, blocked: false, icon: 'carcass' },
};

export const ANIMALS = {
  deer: { name: 'Deer', icon: 'deer', hp: 30, food: 140, speed: 85, radius: 8, aggressive: false, skittish: true, atk: 0 },
  boar: { name: 'Boar', icon: 'boar', hp: 75, food: 200, speed: 62, radius: 9, aggressive: false, skittish: false, atk: 7, retal: true },
  wolf: { name: 'Wolf', icon: 'wolf', hp: 45, food: 60, speed: 92, radius: 8, aggressive: true, skittish: false, atk: 6 },
};

// ---------------------------------------------------------------------------
// Language support: names and descriptions are translated in place when the language changes.
// The English originals are stored on each entry (__en) the first time.
// ---------------------------------------------------------------------------
function trEntry(e, fields) {
  if (!e || typeof e !== 'object') return;
  if (!e.__en) { e.__en = {}; for (const f of fields) if (typeof e[f] === 'string') e.__en[f] = e[f]; }
  for (const f of fields) if (e.__en[f] != null) { const v = t(e.__en[f]); if (e[f] !== v) e[f] = v; }
}
registerTranslatable(() => {
  for (const x of TERRAIN) trEntry(x, ['name']);
  for (const x of RESOURCES) trEntry(x, ['name']);
  for (const x of AGES) trEntry(x, ['name', 'short']);
  for (const x of CIVS) trEntry(x, ['archetype', 'desc']);
  for (const k in DIFFICULTY) trEntry(DIFFICULTY[k], ['name']);
  for (const k in PERSONALITIES) trEntry(PERSONALITIES[k], ['name', 'desc']);
  for (const x of MAP_TYPES) trEntry(x, ['name', 'desc']);
  for (const x of MAP_SIZES) trEntry(x, ['name']);
  for (const x of START_RESOURCES) trEntry(x, ['name']);
  for (const x of VICTORY_INFO) trEntry(x, ['name', 'desc']);
  for (const k in UNITS) trEntry(UNITS[k], ['name', 'desc']);
  for (const k in BUILDINGS) trEntry(BUILDINGS[k], ['name', 'desc']);
  for (const x of TECHS) trEntry(x, ['name', 'desc']);
  for (const k in RESOURCE_INFO) trEntry(RESOURCE_INFO[k], ['name']);
  for (const k in ANIMALS) trEntry(ANIMALS[k], ['name']);
});

// Automated civilization balance study: deterministic match matrix, sampling and analysis thresholds.
// All scenario seeds, caps and thresholds live here so the balance runner stays data-driven.
export const BALANCE_TEST = {
  maxSeconds: 40 * 60,
  sampleEvery: 15,
  territorySampleEvery: 60,
  repeat: 2,
  thresholds: { highWinRate: 0.65, lowWinRate: 0.35, minGames: 8, rareUniqueUnit: 0.5, weakTechRate: 0.4, tradeMinForExcess: 50 },
  // Applied values kept after the 57-match study with bonuses active from match start. Every entry is printed in BALANCE_REPORT.md.
  adjustments: [
    { civ: 'Aurelia', change: 'Market cost discount 25% → 15% (buildingCost.market 0.75 → 0.85) and removal of the hidden +5% research bonus (researchSpeed 1.05 removed)', reason: 'Applied before the start-bonus fix to trim a high win rate; that earlier 82% evidence is superseded. In the 2.4.0 57-match run Aurelia has 6/12 decisive wins (50%), gathers 95% of the field average and is not flagged high; trade profit stays 1.35 and the market discount stays at 15% off. Keep the trading identity; no further cut until more repeats confirm.' },
    { civ: 'Kaldmark', change: 'No value change kept: infantry attack stays ×1.10, infantry cost ×0.80 and training speed ×1.05 (the earlier trial trim to 1.08 was reverted)', reason: '2.4.0 run: 7/10 decisive wins (70%), gathered 98% of the field average. This is the highest decisive win rate and Kaldmark is flagged high. The sample is only 10 decisive matches, so keep the cheap, fast infantry identity and review the cost discount only if more repeats stay above the threshold.' },
    { civ: 'Valdoria', change: 'No value change kept: food gathering stays ×1.12, farm output ×1.15, mill cost ×0.80 and farm cost ×0.85 (earlier trial buffs were reverted)', reason: 'With bonuses active from match start, Valdoria has 6/9 decisive wins (67%) in the 2.4.0 run and gathers 119% of the field average (high win rate and excessive-economy flags). The earlier low 13% result came from runs before the Game constructor applied civilization bonuses. Keep the farming identity and review the food/farm bonus if more repeats stay high.' },
    { civ: 'Thalassara', change: 'Food gathering 5% → 12% (gather.food 1.05 → 1.12), dock cost 30% → 35% off (buildingCost.dock 0.70 → 0.65) and Deep Sea Masters cost 400 → 350 resources (food 200, gold 150)', reason: 'Applied earlier; the 2.4.0 run still flags Thalassara low at 2/10 decisive wins (20%) with 5 timeouts and 101% of field gathering. Its dock and naval bonuses do little on most land maps. The buffs stay for now; a follow-up issue tracks a further look at land-map economy or Deep Sea Masters value, not removal of the naval identity.' },
    { civ: 'Luminar', change: 'Research speed 30% → 25% (researchSpeed 1.30 → 1.25)', reason: '2.4.0 run: 5/10 decisive wins (50%), gathers 101% of the field average and has no excessive-economy flag, so the earlier research trim stays. Luminar reaches Age IV later than the field average (1565s vs 1394s) and researches Astral Codex in 20% (2) of games; follow-up: review late-game research access rather than cut research further.' },
    { civ: 'Edenmoor', change: 'United Provinces cost 600 → 500 resources (food 250, wood 250)', reason: '2.4.0 run: 6/10 decisive wins (60%), gathers 110% of the field average (below the excessive-economy threshold), and United Provinces is still researched in 0/15 games. The start bonus (+50 food, +50 wood, +25 gold, +25 stone) and 5% gathering are active from the first second. Keep the balanced identity; the next step is to review the start bonus with more repeats and improve Age IV technology access, not to change values from this single run.'
  },
    { civ: 'Grimhold', change: 'No value change in 2.4.0 (defensive identity and Stone Bulwark unchanged)', reason: '2.4.0 run: 4/12 decisive wins (33%), gathers 75% of the field average and researches Stone Bulwark in 0% of games; flagged low. A follow-up issue tracks a review of Grimhold’s economy and Stone Bulwark access on open maps before any change to defensive bonuses.' },
  ],
  scenarios: [
    { id: 'plains_balanced_standard', mapType: 'plains', mapSize: 64, difficulty: 'normal', personality: 'balanced', startResources: 200, pairingRound: 0, baseSeed: 3100 },
    { id: 'desert_aggressive_low', mapType: 'desert', mapSize: 64, difficulty: 'hard', personality: 'aggressive', startResources: 100, pairingRound: 1, baseSeed: 3200 },
    { id: 'islands_expansionist_easy', mapType: 'islands', mapSize: 64, difficulty: 'easy', personality: 'expansionist', startResources: 200, pairingRound: 2, baseSeed: 3300 },
    { id: 'forest_balanced_standard', mapType: 'forest', mapSize: 64, difficulty: 'normal', personality: 'balanced', startResources: 200, pairingRound: 3, baseSeed: 3400, maxSeconds: 30 * 60 },
    { id: 'mountains_defensive_expert', mapType: 'mountains', mapSize: 88, difficulty: 'expert', personality: 'defensive', startResources: 200, pairingRound: 4, baseSeed: 3500, repeat: 1, maxSeconds: 20 * 60 },
    { id: 'archipelago_balanced_rich', mapType: 'archipelago', mapSize: 64, difficulty: 'hard', personality: 'balanced', startResources: 1000, pairingRound: 6, baseSeed: 3700, repeat: 1, maxSeconds: 25 * 60 },
    { id: 'continental_large_aggressive_rich', mapType: 'continental', mapSize: 112, difficulty: 'normal', personality: 'aggressive', startResources: 1000, startAge: 3, pairingRound: 5, baseSeed: 3600, maxSeconds: 25 * 60 },
    { id: 'plains_economic_high', mapType: 'plains', mapSize: 64, difficulty: 'normal', personality: 'economic', startResources: 400, pairingRound: 7, baseSeed: 4100, repeat: 1, maxSeconds: 25 * 60 },
    { id: 'continental_huge_balanced', mapType: 'continental', mapSize: 144, difficulty: 'normal', personality: 'balanced', startResources: 200, pairingRound: 0, baseSeed: 3800, repeat: 1, maxSeconds: 15 * 60 },
  ],
  multiplayerScenarios: [
    { id: 'europe_nations_eight_realms', mapType: 'europe_nations', mapSize: 88, difficulty: 'normal', personality: 'balanced', startResources: 200, players: 8, baseSeed: 4300, repeat: 1, maxSeconds: 15 * 60 },
  ],
};

export const DEFAULT_MATCH = {
  mode: 'standard', mapType: 'continental', mapSize: 'medium', players: 2, aiCount: 1, difficulty: 'normal',
  civ: 'edenmoor', startResources: 'standard', startAge: 0, gameSpeed: 1,
  victory: ['conquest', 'wonder', 'relic'], startingVillagers: 3, startingScout: true, fog: true,
  teams: 'free', aiPersonalities: ['balanced', 'aggressive', 'defensive', 'economic', 'expansionist', 'balanced', 'balanced'],
  seed: 0,
};

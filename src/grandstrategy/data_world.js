// Grand Strategy world content: resources, constructions, armies, fleets, scenarios, map modes and help.
export const GS_RESOURCES = [
  { id: 'food', name: 'Food', color: '#c9a35a', basePrice: 1.0 },
  { id: 'timber', name: 'Timber', color: '#8b6b45', basePrice: 1.2 },
  { id: 'stone', name: 'Stone', color: '#a7a7a0', basePrice: 1.1 },
  { id: 'iron', name: 'Iron', color: '#7d8791', basePrice: 2.0 },
  { id: 'horses', name: 'Horses', color: '#a9855f', basePrice: 2.4 },
  { id: 'tools', name: 'Tools', color: '#b58d60', basePrice: 2.2 },
  { id: 'cloth', name: 'Cloth', color: '#b26e92', basePrice: 2.0 },
  { id: 'salt', name: 'Salt', color: '#d4d4cc', basePrice: 1.8 },
  { id: 'luxury', name: 'Luxury Goods', color: '#d0a13f', basePrice: 3.2 },
  { id: 'coal', name: 'Coal', color: '#4c4c50', basePrice: 1.8 },
  { id: 'steel', name: 'Steel', color: '#9aa9b8', basePrice: 3.4 },
];
export const GS_RESOURCE_IDS = GS_RESOURCES.map(r => r.id);
export const GS_RESOURCE_BY_ID = Object.fromEntries(GS_RESOURCES.map(r => [r.id, r]));

export const GS_TERRAINS = {
  plains: { name: 'Plains', food: 1.15, build: 0.95, defense: 0.95, supply: 1.05, elevation: 0.18, color: '#879b56' },
  coast: { name: 'Coast', food: 1.05, build: 0.95, defense: 0.9, supply: 1.1, elevation: 0.12, color: '#6f9b86' },
  hills: { name: 'Hills', food: 0.92, build: 1.05, defense: 1.18, supply: 0.95, elevation: 0.42, color: '#978a5f' },
  forest: { name: 'Forest', food: 0.88, build: 1.12, defense: 1.12, supply: 0.9, elevation: 0.3, color: '#547a53' },
  mountains: { name: 'Mountains', food: 0.72, build: 1.3, defense: 1.38, supply: 0.78, elevation: 0.75, color: '#8b877e' },
};

export const GS_BUILDINGS = [
  { id: 'lumber', name: 'Sawmills', desc: 'Water-driven saws and forestclearance raise local timber output.', cost: { gold: 75, timber: 15, tools: 8 }, days: 65, maxLevel: 3, effects: { economy: 0.05, production: 0.02 }, icon: 'workshop' },
  { id: 'farm', name: 'Farmsteads', desc: 'Clearance, drainage and tenant farms raise food output.', cost: { gold: 70, timber: 30 }, days: 60, maxLevel: 4, effects: { agriculture: 0.18, foodMult: 0.03 }, icon: 'farm' },
  { id: 'road', name: 'Dirt Roads', desc: 'Better tracks speed trade, supply and army movement.', cost: { gold: 55, timber: 20, stone: 15 }, days: 50, maxLevel: 4, effects: { infrastructure: 0.7, supplyCapacity: 2.1 }, icon: 'road' },
  { id: 'market', name: 'Market Town', desc: 'A chartered market raises local tax and trade income.', cost: { gold: 110, timber: 35 }, days: 80, maxLevel: 3, effects: { economy: 0.16, taxMult: 0.015, tradeMult: 0.015 }, icon: 'market' },
  { id: 'exchange', name: 'Merchant Exchange', desc: 'A great hall of merchants, brokers and warehouses turns a market town into a regional trade centre.', cost: { gold: 165, timber: 35, stone: 35 }, days: 115, maxLevel: 2, requires: { market: 2 }, effects: { economy: 0.14, tradeMult: 0.035, taxMult: 0.012 }, icon: 'market' },
  { id: 'workshop', name: 'Workshops', desc: 'Craftsmen produce tools, cloth and goods for trade.', cost: { gold: 100, timber: 30, iron: 15 }, days: 80, maxLevel: 3, effects: { economy: 0.12, production: 0.025 }, icon: 'workshop' },
  { id: 'mine', name: 'Mines', desc: 'Shafts and smelters raise mineral and metal output.', cost: { gold: 95, timber: 25, tools: 10 }, days: 75, maxLevel: 3, effects: { economy: 0.1, production: 0.03 }, icon: 'mine' },
  { id: 'port', name: 'Harbour', desc: 'Quays, cranes and shipwrights expand trade and naval capacity.', cost: { gold: 120, timber: 45 }, days: 100, maxLevel: 3, requiresCoast: true, effects: { economy: 0.12, tradeMult: 0.02, navalCap: 0.03, supplyCapacity: 2.8 }, icon: 'port' },
  { id: 'fort', name: 'Fortifications', desc: 'Stone walls and towers strengthen the defence of the province.', cost: { gold: 100, stone: 60 }, days: 90, maxLevel: 3, effects: { fortification: 0.5, defense: 0.04 }, icon: 'fort' },
  { id: 'school', name: 'Grammar School', desc: 'Literate clerks and craftsmen improve research.', cost: { gold: 90, timber: 25 }, days: 80, maxLevel: 3, effects: { education: 0.36, researchMult: 0.015 }, icon: 'school' },
  { id: 'church', name: 'Church and Monastery', desc: 'Endowed communities support learning, order and legitimacy.', cost: { gold: 85, stone: 35 }, days: 85, maxLevel: 2, effects: { stability: 2, researchMult: 0.006 }, icon: 'church' },
  { id: 'town_hall', name: 'Town Hall', desc: 'Stewards, courts and records improve administration and tax.', cost: { gold: 110, timber: 25, stone: 25 }, days: 95, maxLevel: 2, effects: { economy: 0.1, taxMult: 0.015, adminMult: 0.02 }, icon: 'town_hall' },
  { id: 'warehouse', name: 'Warehouses', desc: 'Storehouses hold grain and goods, raising supply capacity.', cost: { gold: 75, timber: 40 }, days: 65, maxLevel: 3, effects: { supplyCapacity: 3.2, tradeMult: 0.008 }, icon: 'warehouse' },
  { id: 'university', name: 'University', desc: 'Masters and students advance science and administration.', cost: { gold: 170, timber: 30, stone: 40 }, days: 160, maxLevel: 1, requires: { school: 1 }, effects: { education: 0.7, researchMult: 0.025, adminMult: 0.015 }, icon: 'university' },
  { id: 'bridge', name: 'Bridges and Culverts', desc: 'Stone bridges and drained crossings speed trade, supply and marches.', cost: { gold: 70, timber: 15, stone: 45 }, days: 65, maxLevel: 2, requires: { road: 1 }, effects: { infrastructure: 0.5, supplyCapacity: 1.8, tradeMult: 0.012 }, icon: 'road' },
  { id: 'granary', name: 'Public Granaries', desc: 'Crown granaries store grain against famine and feed passing armies.', cost: { gold: 80, timber: 40, stone: 15 }, days: 75, maxLevel: 3, effects: { supplyCapacity: 2.2, foodMult: 0.025, agriculture: 0.06 }, icon: 'warehouse' },
  { id: 'coal_mine', name: 'Coal Mines', desc: 'Deeper pits raise coal for forges, factories and railways; the work is dirty and dangerous.', cost: { gold: 110, timber: 30, tools: 12 }, days: 85, maxLevel: 3, effects: { economy: 0.08, production: 0.025 }, icon: 'mine' },
  { id: 'factory', name: 'Factories', desc: 'Brick halls of looms, forges and machines turn coal and raw goods into manufactures.', cost: { gold: 180, timber: 35, iron: 25, stone: 20 }, days: 110, maxLevel: 3, requires: { workshop: 1 }, effects: { economy: 0.16, production: 0.04, tradeMult: 0.012 }, icon: 'workshop' },
  { id: 'steelworks', name: 'Steelworks', desc: 'Blast furnaces and rolling mills turn iron and coal into steel for tools, weapons and rails.', cost: { gold: 220, timber: 30, iron: 40, stone: 25 }, days: 140, maxLevel: 2, requires: { factory: 1, coal_mine: 1 }, effects: { economy: 0.14, production: 0.04 }, icon: 'mine' },
  { id: 'railroad', name: 'Railways', desc: 'Iron roads, cuttings and stations move goods, grain and troops far faster than carts.', cost: { gold: 260, timber: 45, iron: 55, stone: 40 }, days: 150, maxLevel: 3, requires: { road: 1 }, effects: { infrastructure: 0.8, supplyCapacity: 3.0, tradeMult: 0.02 }, icon: 'road' },
  { id: 'supply_depot', name: 'Supply Depots', desc: 'Crown storehouses, forage parks and remount yards feed passing armies and strengthen the supply network.', cost: { gold: 95, timber: 35, stone: 20 }, days: 70, maxLevel: 2, effects: { supplyCapacity: 3.8 }, icon: 'wagon' },
  { id: 'hospital', name: 'Town Hospitals', desc: 'Clean water, wards and trained barber-surgeons reduce disease and raise the quality of town life.', cost: { gold: 130, stone: 35, timber: 15 }, days: 90, maxLevel: 2, effects: { education: 0.12, stability: 1 }, icon: 'church' },
];
export const GS_BUILDING_BY_ID = Object.fromEntries(GS_BUILDINGS.map(b => [b.id, b]));

// National projects are long-term public programmes paid from the treasury. Each level gives permanent effects; costs rise steeply so rich realms must choose real investments.
export const GS_PROJECTS = [
  { id: 'highways', name: 'Royal Highways', desc: 'Surveyed roads, stone bridges and post stages link the provinces and speed trade, building and armies.', maxLevel: 5, cost: { gold: 320, timber: 70, stone: 80 }, costGrowth: 1.65, days: 170, mods: { buildSpeed: 0.03, tradeMult: 0.03, marchSpeed: 0.04, supplyMult: 0.025 }, provinceBoost: { infrastructure: 0.1 }, icon: 'road' },
  { id: 'dockyards', name: 'Royal Dockyards', desc: 'State shipyards, ropewalks and naval stores expand the fleet and maritime commerce.', maxLevel: 5, cost: { gold: 340, timber: 90, iron: 25 }, costGrowth: 1.65, days: 185, mods: { navalCap: 0.1, tradeMult: 0.035, supplyMult: 0.015 }, provinceBoost: { localMods: { navalCap: 0.015, tradeMult: 0.006 } }, icon: 'anchor' },
  { id: 'granaries', name: 'Crown Granaries', desc: 'Public granaries, drainage and seed stores protect the realm from famine and support growth.', maxLevel: 5, cost: { gold: 280, timber: 60, stone: 55 }, costGrowth: 1.6, days: 160, mods: { foodMult: 0.05, popGrowth: 0.0004, stability: 0.6 }, provinceBoost: { agriculture: 0.05, localMods: { foodMult: 0.015 } }, icon: 'warehouse' },
  { id: 'academies', name: 'Royal Academies', desc: 'Chartered academies, libraries and salaried clerks raise learning and administration.', maxLevel: 5, cost: { gold: 300, timber: 45, stone: 65 }, costGrowth: 1.65, days: 195, mods: { researchMult: 0.05, adminMult: 0.04 }, provinceBoost: { localMods: { researchMult: 0.01, adminMult: 0.01 } }, icon: 'book' },
  { id: 'exchanges', name: 'Chartered Exchanges', desc: 'Royal charters, fairs and banking houses make the realm a centre of trade and credit.', maxLevel: 5, cost: { gold: 360, timber: 55, stone: 55 }, costGrowth: 1.7, days: 190, mods: { tradeMult: 0.04, taxMult: 0.03, interestDown: 0.08 }, provinceBoost: { economy: 0.04, localMods: { tradeMult: 0.015 } }, icon: 'trade' },
  { id: 'citadels', name: 'Border Citadels', desc: 'Modern forts, arsenals and border roads deter invasion and steady the army.', maxLevel: 5, cost: { gold: 320, timber: 45, stone: 100, iron: 30 }, costGrowth: 1.65, days: 180, mods: { armyDef: 0.05, fortMult: 0.08, armyEquip: 0.05 }, provinceBoost: { fortification: 0.15 }, icon: 'fort' },
  // Realm projects (2.4.0): each realm has one unique long-term programme tied to its history and traditions.
  { id: 'frontier_settlement', name: 'Frontier Settlement', desc: 'Settlers, frontier fords and pilgrim hospices extend the realm’s reach, feed its towns and speed its columns.', country: 'iberia', maxLevel: 5, cost: { gold: 300, timber: 55, stone: 60 }, costGrowth: 1.6, days: 165, mods: { marchSpeed: 0.04, buildSpeed: 0.035, popGrowth: 0.0004, foodMult: 0.02 }, provinceBoost: { development: 0.12, infrastructure: 0.1 }, icon: 'road' },
  { id: 'royal_bailiwick', name: 'Royal Bailiwick', desc: 'Paid bailiffs and royal courts replace local lords in the domain, raising tax, order and the pace of royal works.', country: 'francia', maxLevel: 5, cost: { gold: 320, timber: 45, stone: 70 }, costGrowth: 1.65, days: 175, mods: { adminMult: 0.05, taxMult: 0.035, buildSpeed: 0.03 }, provinceBoost: { economy: 0.04, localMods: { adminMult: 0.01, taxMult: 0.012 } }, icon: 'book' },
  { id: 'staple_port', name: 'Staple Port', desc: 'A chartered staple wharf, wool halls and convoy ships carry the realm’s wool to foreign markets and fill the customs.', country: 'britannia', maxLevel: 5, cost: { gold: 340, timber: 80, iron: 20 }, costGrowth: 1.65, days: 180, mods: { tradeMult: 0.04, navalCap: 0.08, taxMult: 0.025 }, provinceBoost: { localMods: { tradeMult: 0.012, navalCap: 0.012 } }, icon: 'anchor' },
  { id: 'imperial_city_charters', name: 'Imperial City Charters', desc: 'Charters for free imperial cities raise companies, markets and town walls while binding the towns to the crown.', country: 'germania', maxLevel: 5, cost: { gold: 330, timber: 60, stone: 60 }, costGrowth: 1.65, days: 185, mods: { tradeMult: 0.03, buildSpeed: 0.04, stability: 0.6 }, provinceBoost: { economy: 0.045, localMods: { tradeMult: 0.012 } }, icon: 'trade' },
  { id: 'banking_network', name: 'Banking Network', desc: 'Branches and correspondents of the great banking houses lend to princes, discount crown debt and draw trade toward the republics.', country: 'italia', maxLevel: 5, cost: { gold: 360, timber: 45, stone: 55 }, costGrowth: 1.7, days: 185, mods: { tradeMult: 0.035, interestDown: 0.1, taxMult: 0.03 }, provinceBoost: { economy: 0.04, localMods: { tradeMult: 0.015 } }, icon: 'trade' },
  { id: 'theme_estates', name: 'Theme Estates', desc: 'Soldier-farmers hold their lands in return for service. The themes feed the army, man the walls and steady the provinces.', country: 'byzantium', maxLevel: 5, cost: { gold: 320, timber: 50, stone: 90 }, costGrowth: 1.65, days: 180, mods: { armyDef: 0.05, recruitment: 0.04, supplyMult: 0.03, taxMult: 0.02 }, provinceBoost: { fortification: 0.12, development: 0.08 }, icon: 'fort' },
  { id: 'leidang_fleet', name: 'Leidang Fleet', desc: 'Coastal districts build, crew and provision the summer fleet, guarding the fjords and carrying trade across the northern seas.', country: 'scandinavia', maxLevel: 5, cost: { gold: 330, timber: 95, iron: 20 }, costGrowth: 1.65, days: 175, mods: { navalCap: 0.12, recruitment: 0.035, tradeMult: 0.03 }, provinceBoost: { localMods: { navalCap: 0.015, tradeMult: 0.008 } }, icon: 'anchor' },
  { id: 'river_ports', name: 'River Ports', desc: 'Portage stations, river wharves and toll posts carry furs, timber and troops between the great rivers.', country: 'rus', maxLevel: 5, cost: { gold: 310, timber: 75, stone: 50 }, costGrowth: 1.6, days: 170, mods: { tradeMult: 0.045, supplyMult: 0.04, marchSpeed: 0.035 }, provinceBoost: { infrastructure: 0.1, localMods: { tradeMult: 0.012 } }, icon: 'trade' },
];
export const GS_PROJECT_BY_ID = Object.fromEntries(GS_PROJECTS.map(p => [p.id, p]));

// Wonders (4.0.0): one-of-a-kind monuments. A realm may build one wonder at a time, each wonder can be claimed
// only once in the world, and it must stand in a province that meets its requirements.
export const GS_WONDERS = [
  { id: 'grand_cathedral', name: 'Grand Cathedral', desc: 'A soaring cathedral of gilded spires and stained glass. Pilgrims and princes alike bow to its splendour.', cost: { gold: 1200, timber: 100, stone: 260, cloth: 40 }, days: 400, requires: { building: 'church', level: 2, minPopulation: 40000 }, mods: { stability: 2, legitimacyPerTurn: 0.08, cultureInfluence: 0.12, prestigePerTurn: 0.12 }, provinceBoost: { development: 0.6, localMods: { adminMult: 0.008 } }, prestige: 120, icon: 'temple' },
  { id: 'royal_library', name: 'Royal Library', desc: 'A vast library of manuscripts, maps and star tables, open to every scholar of the realm.', cost: { gold: 1100, timber: 80, stone: 140, cloth: 50 }, days: 390, requires: { building: 'university', level: 1, minPopulation: 45000 }, mods: { researchMult: 0.08, adminMult: 0.03, cultureInfluence: 0.08, prestigePerTurn: 0.06 }, provinceBoost: { development: 0.5, localMods: { researchMult: 0.01 } }, prestige: 110, icon: 'book' },
  { id: 'grand_exchange', name: 'Grand Exchange', desc: 'A marble exchange where bankers, brokers and merchants set the price of goods across the continent.', cost: { gold: 1300, timber: 60, stone: 90, luxury: 40 }, days: 380, requires: { building: 'exchange', level: 1, minPopulation: 50000 }, mods: { tradeMult: 0.08, taxMult: 0.04, interestDown: 0.08, prestigePerTurn: 0.06 }, provinceBoost: { economy: 0.25, development: 0.4, localMods: { tradeMult: 0.012, taxMult: 0.006 } }, prestige: 100, icon: 'coins' },
  { id: 'colossal_lighthouse', name: 'Colossal Lighthouse', desc: 'A tower of white stone whose beacon guides every hull safely into harbour.', cost: { gold: 1100, timber: 140, stone: 160, iron: 20 }, days: 390, requires: { coastal: true, building: 'port', level: 2, minPopulation: 40000 }, mods: { navalCap: 0.15, tradeMult: 0.05, supplyMult: 0.03, prestigePerTurn: 0.08 }, provinceBoost: { economy: 0.15, development: 0.4, localMods: { tradeMult: 0.008, navalCap: 0.012 } }, prestige: 100, icon: 'anchor' },
  { id: 'citadel_of_kings', name: 'Citadel of Kings', desc: 'An unbroken ring of curtain walls and royal towers, built to hold against any host.', cost: { gold: 1200, timber: 60, stone: 280, iron: 60 }, days: 410, requires: { building: 'fort', level: 2, minPopulation: 45000 }, mods: { armyDef: 0.10, fortMult: 0.12, armyEquip: 0.05, stability: 1 }, provinceBoost: { fortification: 0.5, development: 0.3 }, prestige: 110, icon: 'shield' },
  { id: 'hall_of_champions', name: 'Hall of Champions', desc: 'Statues and banners of the realm’s greatest soldiers inspire every recruit who passes beneath them.', cost: { gold: 1000, timber: 80, stone: 120, iron: 40, horses: 30 }, days: 380, requires: { building: 'town_hall', level: 1, minPopulation: 40000 }, mods: { armyAtk: 0.08, recruitment: 0.08, armyEquip: 0.04, prestigePerTurn: 0.10 }, provinceBoost: { development: 0.5, localMods: { adminMult: 0.006 } }, prestige: 110, icon: 'swords' },
  { id: 'imperial_observatory', name: 'Imperial Observatory', desc: 'Astronomers chart the heavens from a copper dome, and their tables guide fleets, farmers and generals.', cost: { gold: 1150, timber: 60, stone: 170, tools: 40 }, days: 420, requires: { building: 'school', level: 3, minPopulation: 50000 }, mods: { researchMult: 0.10, prestigePerTurn: 0.12, cultureInfluence: 0.06 }, provinceBoost: { development: 0.6, localMods: { researchMult: 0.01 } }, prestige: 130, icon: 'star' },
  { id: 'great_hospital_wonder', name: 'Great Hospital', desc: 'Clean wards, herb gardens and salaried physicians care for the sick of the whole realm.', cost: { gold: 1000, timber: 80, stone: 140, cloth: 40 }, days: 380, requires: { building: 'hospital', level: 1, minPopulation: 40000 }, mods: { popGrowth: 0.0006, stability: 1.5, foodMult: 0.02, prestigePerTurn: 0.05 }, provinceBoost: { development: 0.4, localMods: { foodMult: 0.01 } }, prestige: 90, icon: 'people' },
];
export const GS_WONDER_BY_ID = Object.fromEntries(GS_WONDERS.map(w => [w.id, w]));

// Golden Ages (4.0.0): earned with Splendour, they last five years and need five quiet years before the next one.
export const GS_GOLDEN_AGE = { splendourThreshold: 65, durationDays: 1825, cooldownDays: 1825 };
export const GS_GOLDEN_AGES = [
  { id: 'letters', name: 'Golden Age of Letters', desc: 'Poets, scholars and architects crowd the court; learning, culture and prestige flourish.', mods: { researchMult: 0.10, cultureInfluence: 0.25, prestigePerTurn: 0.25, adminMult: 0.02 }, icon: 'book' },
  { id: 'trade', name: 'Golden Age of Trade', desc: 'Fairs, banks and workshops prosper; trade, taxes and public works quicken.', mods: { tradeMult: 0.10, taxMult: 0.05, buildSpeed: 0.05, interestDown: 0.10 }, icon: 'coins' },
  { id: 'arms', name: 'Golden Age of Arms', desc: 'Veterans return in triumph and drill the levies; armies fight and recover better.', mods: { armyAtk: 0.08, armyDef: 0.08, recruitment: 0.06, armyEquip: 0.05 }, icon: 'swords' },
];
export const GS_GOLDEN_AGE_BY_ID = Object.fromEntries(GS_GOLDEN_AGES.map(g => [g.id, g]));

// Province roles follow from terrain, natural resources and real buildings. They give each province a visible identity.
export const GS_PROVINCE_ROLES = {
  trade: { name: 'Trade Centre', desc: 'Markets, exchanges and busy streets make this province a hub of commerce.' },
  maritime: { name: 'Maritime Hub', desc: 'Harbours, fishing and sea trade shape the life of this coast.' },
  crafts: { name: 'Craft Centre', desc: 'Workshops and skilled artisans turn raw goods into tools and cloth.' },
  mining: { name: 'Mining District', desc: 'Mines and quarries supply stone and iron for the realm.' },
  timber: { name: 'Timber Country', desc: 'Forests, sawmills and river floats provide timber and fuel.' },
  pastoral: { name: 'Horse Country', desc: 'Pastures and stud farms breed horses for trade and war.' },
  grain: { name: 'Grain Country', desc: 'Broad fields and farmsteads feed the towns and armies.' },
  frontier: { name: 'Frontier March', desc: 'Forts and hill passes guard a restless border region.' },
  industry: { name: 'Industrial District', desc: 'Factories, steelworks and coal pits make this the workshop of the realm.' },
};
export const GS_TRADE_HUB_TIERS = ['Local Market', 'Market Town', 'Trade Centre', 'Great Exchange', 'Continental Entrepot'];
export const GS_TRADE_HUB_DESCS = [
  'A small weekly market serves the surrounding villages.',
  'A chartered market town draws traders from the district.',
  'A regional trade centre with warehouses, brokers and fairs.',
  'A great exchange whose prices are heard across the realm.',
  'A continental entrepot that draws ships and caravans from many lands.',
];

// Landmarks are earned by real buildings, development and history. They are shown on the province panel and create local identity.
export const GS_LANDMARKS = {
  royal_seat: { name: 'Royal Seat', desc: 'The crown’s seat, with its palace, courts and archives.' },
  great_market: { name: 'Great Market', desc: 'A famous market whose fairs attract merchants from afar.' },
  great_harbour: { name: 'Great Harbour', desc: 'A deep-water harbour with quays and shipwrights.' },
  university: { name: 'University', desc: 'Masters and students from many lands study here.' },
  citadel: { name: 'Royal Citadel', desc: 'A fortress that has never easily fallen.' },
  pilgrimage_site: { name: 'Pilgrimage Site', desc: 'A sanctuary that draws pilgrims and their offerings.' },
  crossroads: { name: 'Crossroads', desc: 'Roads and bridges meet here, carrying people and goods.' },
  industrial_quarter: { name: 'Industrial Quarter', desc: 'Workshops, forges and fulling mills crowd this district.' },
  merchant_exchange: { name: 'Merchant Exchange', desc: 'A hall where merchants, bankers and brokers meet.' },
  industrial_city: { name: 'Industrial City', desc: 'Chimneys, mills and crowded workers’ quarters mark a new age of industry.' },
  railway_junction: { name: 'Railway Junction', desc: 'Iron roads meet here, carrying people, coal and goods at unheard speed.' },
  great_hospital: { name: 'Great Hospital', desc: 'Physicians, apothecaries and clean wards serve the sick of the whole region.' },
  grand_cathedral: { name: 'Grand Cathedral', desc: 'A soaring cathedral whose gilded spires draw pilgrims from every kingdom.' },
  royal_library: { name: 'Royal Library', desc: 'A vast library of manuscripts, maps and star tables.' },
  grand_exchange: { name: 'Grand Exchange', desc: 'A marble exchange where the price of goods is set for the continent.' },
  colossal_lighthouse: { name: 'Colossal Lighthouse', desc: 'A tower of white stone whose beacon guides ships into harbour.' },
  citadel_of_kings: { name: 'Citadel of Kings', desc: 'An unbroken ring of royal walls and towers.' },
  hall_of_champions: { name: 'Hall of Champions', desc: 'Statues and banners honour the realm’s greatest soldiers.' },
  imperial_observatory: { name: 'Imperial Observatory', desc: 'Astronomers chart the heavens beneath a copper dome.' },
  great_hospital_wonder: { name: 'Great Hospital', desc: 'Clean wards, herb gardens and salaried physicians care for the sick of the whole realm.' },
};

export const GS_TEMPLATES = [
  { id: 'garrison', name: 'Garrison', desc: 'A balanced defensive force for towns and borders.', units: { infantry: 7, cavalry: 0, artillery: 1 }, speed: 0.9, attack: 0.9, defense: 1.15, costPerReg: 22 },
  { id: 'balanced', name: 'Balanced Host', desc: 'Infantry, horse and siege in equal measure.', units: { infantry: 5, cavalry: 3, artillery: 2 }, speed: 1.0, attack: 1.0, defense: 1.0, costPerReg: 26 },
  { id: 'cavalry', name: 'Cavalry Host', desc: 'Fast horsemen for open plains and pursuit.', units: { infantry: 2, cavalry: 7, artillery: 1 }, speed: 1.25, attack: 1.12, defense: 0.88, costPerReg: 30 },
  { id: 'infantry', name: 'Infantry Legion', desc: 'Deep ranks of spears and shields.', units: { infantry: 9, cavalry: 1, artillery: 0 }, speed: 0.92, attack: 1.02, defense: 1.12, costPerReg: 23 },
  { id: 'siege', name: 'Siege Train', desc: 'Artillery to break forts, guarded by a small escort.', units: { infantry: 4, cavalry: 1, artillery: 5 }, speed: 0.8, attack: 1.18, defense: 0.85, costPerReg: 28 },
  { id: 'royal_guard', name: 'Royal Guard', desc: 'Elite retainers with high morale and organisation.', units: { infantry: 5, cavalry: 3, artillery: 1 }, speed: 1.0, attack: 1.15, defense: 1.12, costPerReg: 38, requiresTech: 'standing_companies' },
  { id: 'mercenary', name: 'Mercenary Company', desc: 'Veteran soldiers for hire; quick to raise, costly to keep.', units: { infantry: 6, cavalry: 3, artillery: 1 }, speed: 1.05, attack: 1.08, defense: 0.98, costPerReg: 34, upkeepMult: 1.5 },
];
export const GS_TEMPLATE_BY_ID = Object.fromEntries(GS_TEMPLATES.map(t => [t.id, t]));

export const GS_GENERAL_TRAITS = ['Cautious', 'Defensive', 'Aggressive', 'Organized', 'Diplomatic', 'Experienced', 'Logistics-focused', 'Bold'];
export const GS_ADMIRAL_TRAITS = ['Bold', 'Cautious', 'Seafarer', 'Organized', 'Raider', 'Patient'];

export const GS_CULTURES = {
  Iberian: { name: 'Iberian', color: '#c96c4a' }, Frankish: { name: 'Frankish', color: '#5d86c4' },
  Britannic: { name: 'Britannic', color: '#c6a24a' }, Germanic: { name: 'Germanic', color: '#8a9b65' },
  Italian: { name: 'Italian', color: '#b06fb4' }, Greek: { name: 'Greek', color: '#c25a76' },
  Norse: { name: 'Norse', color: '#58aaa5' }, Slavic: { name: 'Slavic', color: '#d18d54' },
};
export const GS_RELIGIONS = {
  Catholic: { name: 'Catholic', color: '#d9b75a' }, Orthodox: { name: 'Orthodox', color: '#7d94c9' },
  'Old Faith': { name: 'Old Faith', color: '#6da07b' },
};
export const GS_POLICIES = {
  culture: [
    { id: 'cultural_autonomy', name: 'Cultural Autonomy', desc: 'Regions keep local customs and tongues; stability rises, unity grows slowly.', effects: { stability: 2, unity: 0.05 } },
    { id: 'integration', name: 'Cultural Integration', desc: 'Common law and language bind the realm; research and unity rise, unrest grows.', effects: { stability: -1, researchMult: 0.05, unity: 0.2 } },
    { id: 'patronage', name: 'Royal Patronage', desc: 'The court funds arts and chronicles; prestige and culture flourish.', effects: { prestigePerTurn: 0.2, cultureInfluence: 0.15, stability: 1 } },
  ],
  religion: [
    { id: 'tolerance', name: 'Religious Tolerance', desc: 'Minority congregations keep their worship; trade and population benefit.', effects: { tradeMult: 0.04, popGrowth: 0.0004, stability: -1 } },
    { id: 'established_faith', name: 'Established Faith', desc: 'The official faith is endowed and protected; stability and legitimacy rise.', effects: { stability: 2, legitimacyPerTurn: 0.04, researchMult: -0.02 } },
    { id: 'reform', name: 'Religious Reform', desc: 'Reorganise church lands and schools; research and unrest both grow.', effects: { researchMult: 0.04, stability: -2, estate: { clergy: -10 } } },
  ],
};

export const GS_SCENARIOS = [
  { id: 'fractured_kingdoms', name: 'The Fractured Kingdoms', desc: 'Old crowns compete for land and influence after a century of division.', startDate: '1066-01-01', endDate: '1200-01-01', bonus: {}, playerTreasury: 260, objective: 'Grow your realm and outlast your rivals.' },
  { id: 'rise_of_caldrith', name: 'The Rise of Caldrith', desc: 'A young realm seeks its place among older powers.', startDate: '1000-01-01', endDate: '1150-01-01', bonus: { stability: 3, prestige: 5 }, playerTreasury: 280, objective: 'Lead your kingdom into a golden age.' },
  { id: 'rival_crowns', name: 'The Age of Rival Crowns', desc: 'Powerful dynasties challenge each other across the continent.', startDate: '1120-03-01', endDate: '1260-01-01', bonus: { armyAtk: 0.05 }, playerTreasury: 220, objective: 'Win glory on the battlefield and at court.' },
  { id: 'continental_crisis', name: 'The Great Continental Crisis', desc: 'Famine and war threaten every border at once.', startDate: '1180-01-01', endDate: '1320-01-01', bonus: { food: -120, stability: -4 }, playerTreasury: 180, objective: 'Survive the crisis and rebuild.' },
  { id: 'imperial_alliance', name: 'The Last Imperial Alliance', desc: 'Old alliances strain as new ambitions rise.', startDate: '1210-05-01', endDate: '1350-01-01', bonus: { diploMult: 0.05 }, playerTreasury: 240, objective: 'Hold your alliance together or build a new order.' },
  { id: 'northern_ascendancy', name: 'The Northern Ascendancy', desc: 'Seafaring lords look south to richer shores.', startDate: '900-01-01', endDate: '1050-01-01', bonus: { navalCap: 0.1, timber: 80 }, playerTreasury: 220, objective: 'Make the northern seas your own.' },
  { id: 'fall_of_empire', name: 'The Fall of the Old Empire', desc: 'The old order crumbles and every province must choose a side.', startDate: '980-04-01', endDate: '1120-01-01', bonus: { legitimacy: 4, stability: -3 }, playerTreasury: 240, objective: 'Claim the legacy of the old empire.' },
  { id: 'century_of_prosperity', name: 'The Century of Prosperity', desc: 'Peace and trade allow towns and learning to flourish.', startDate: '1100-01-01', endDate: '1200-01-01', bonus: { tradeMult: 0.08, gold: 80 }, playerTreasury: 320, objective: 'Build the wealthiest and most learned realm.' },
  { id: 'broken_crowns', name: 'The War of Broken Crowns', desc: 'A disputed succession has set every neighbour against every other.', startDate: '1150-01-01', endDate: '1290-01-01', bonus: { armyDef: 0.08, stability: -2 }, playerTreasury: 200, objective: 'Reunite the broken crowns under your banner.' },
  { id: 'new_imperial_age', name: 'The New Imperial Age', desc: 'Gunpowder, banks and standing armies change the rules of power.', startDate: '1250-01-01', endDate: '1400-01-01', bonus: { researchMult: 0.06, buildSpeed: 0.05 }, playerTreasury: 260, objective: 'Forge a new empire for a new age.' },
  { id: 'sandbox', name: 'Sandbox Chronicle', desc: 'No historical pressure: watch the kingdoms live and write your own story.', startDate: '1066-01-01', endDate: '1400-01-01', bonus: { gold: 150, stability: 2 }, playerTreasury: 300, objective: 'Write your own story.' },
  { id: 'age_of_empires', name: 'The Age of Empires', desc: 'Crowns build ministries, companies and fleets while old liberties are bargained away in councils and parliaments.', startDate: '1300-01-01', endDate: '1650-01-01', bonus: { adminMult: 0.04, researchMult: 0.03 }, playerTreasury: 280, objective: 'Build a state that outlasts its rivals.' },
  { id: 'iron_and_steam', name: 'Iron and Steam', desc: 'Coal, rails and factories begin to remake the old kingdoms; those who master them will rule the new age.', startDate: '1450-01-01', endDate: '1800-01-01', bonus: { buildSpeed: 0.05, researchMult: 0.05 }, playerTreasury: 320, objective: 'Lead your realm into the industrial age.' },
  { id: 'crowns_and_charters', name: 'Crowns and Charters', desc: 'Towns, guilds and great lords bargain with the crown over law, taxes and privileges.', startDate: '1215-01-01', endDate: '1500-01-01', bonus: { tradeMult: 0.05, stability: 2 }, playerTreasury: 290, objective: 'Balance crown, estates and towns without losing the realm.' },
];
export const GS_SCENARIO_BY_ID = Object.fromEntries(GS_SCENARIOS.map(s => [s.id, s]));

// Country difficulty describes how hard a realm is to govern from day one. It is shown on the country cards.
export const GS_COUNTRY_DIFFICULTY = {
  easy: { name: 'Easy', desc: 'A wealthy realm with safe borders and room to learn the game.' },
  moderate: { name: 'Moderate', desc: 'A stable realm with real rivals and pressure on one or two borders.' },
  hard: { name: 'Hard', desc: 'A poorer or exposed realm with dangerous neighbours and little margin for error.' },
};

// Achievements are stored on each realm by checkVictory and shown in the Achievements panel.
export const GS_ACHIEVEMENTS = [
  { id: 'territorial_dominance', name: 'Territorial Dominance', desc: 'Control half of all provinces directly or through your alliance.' },
  { id: 'economic_supremacy', name: 'Economic Supremacy', desc: 'Have the largest economy and a treasury of at least 2000 gold.' },
  { id: 'diplomatic_influence', name: 'Diplomatic Influence', desc: 'Have three alliances and the highest prestige.' },
  { id: 'cultural_influence', name: 'Cultural Influence', desc: 'Have the highest culture influence and stability above 65.' },
  { id: 'technological_leadership', name: 'Technological Leadership', desc: 'Research 14 technologies before any rival.' },
  { id: 'religious_influence', name: 'Religious Influence', desc: 'Have the highest religious influence and tolerance above 60.' },
  { id: 'dynastic_prestige', name: 'Dynastic Prestige', desc: 'Reach 150 prestige with a secure succession.' },
  { id: 'endurance', name: 'Historical Survival', desc: 'Reach the scenario end date as an independent realm.' },
  { id: 'national_objectives', name: 'National Destiny', desc: 'Complete all three national objectives of your realm.' },
  { id: 'master_builder', name: 'Master Builder', desc: 'Complete three Wonders in the same realm.' },
  { id: 'golden_age', name: 'Golden Age', desc: 'Complete a Golden Age while a Wonder stands.' },
];
export const GS_ACHIEVEMENT_BY_ID = Object.fromEntries(GS_ACHIEVEMENTS.map(a => [a.id, a]));

export const GS_MAP_MODES = [
  { id: 'political', name: 'Political', desc: 'Realms and their political borders.' },
  { id: 'terrain', name: 'Terrain', desc: 'Plains, hills, mountains, forests and coasts.' },
  { id: 'elevation', name: 'Elevation', desc: 'Height of the land from coast to peaks.' },
  { id: 'population', name: 'Population', desc: 'Number of inhabitants in each province.' },
  { id: 'economy', name: 'Economic Output', desc: 'Monthly economic output of each province.' },
  { id: 'infrastructure', name: 'Infrastructure', desc: 'Roads, bridges, ports and public works.' },
  { id: 'resource', name: 'Resources', desc: 'Main natural resource of each province.' },
  { id: 'culture', name: 'Culture', desc: 'Dominant culture of each province.' },
  { id: 'religion', name: 'Religion', desc: 'Dominant religion of each province.' },
  { id: 'diplomatic', name: 'Diplomatic', desc: 'Relations with the selected realm: federations, allies, friends, neutrals and enemies.' },
  { id: 'military', name: 'Military', desc: 'Army strength in each province.' },
  { id: 'supply', name: 'Supply', desc: 'Supply capacity and provinces with supply problems.' },
  { id: 'trade', name: 'Trade', desc: 'Trade income and active trade routes.' },
  { id: 'stability', name: 'Political Stability', desc: 'Local stability and unrest.' },
  { id: 'war_exhaustion', name: 'War Exhaustion', desc: 'How tired each realm is of war.' },
  { id: 'strategic', name: 'Strategic Importance', desc: 'Value of provinces for defence, trade and supply.' },
  { id: 'ownership', name: 'Ownership', desc: 'Legal owner of every province.' },
  { id: 'occupation', name: 'Occupation', desc: 'Military controller where it differs from the owner.' },
  { id: 'development', name: 'Development', desc: 'Overall development of each province.' },
  { id: 'naval', name: 'Naval Access', desc: 'Coastal provinces, ports and fleets.' },
  { id: 'weather', name: 'Weather', desc: 'Current season and weather in each region.' },
  { id: 'research', name: 'Research and Learning', desc: 'Literacy, schools and the owner’s research standing.' },
  { id: 'influence', name: 'Spheres of Influence', desc: 'Diplomatic blocs: federation, alliance, vassalage, guarantees and trade ties with the selected realm.' },
  { id: 'unrest', name: 'Unrest and Crisis', desc: 'Cultural tension, occupation resistance and political crisis pressure in each province.' },
  { id: 'industrialization', name: 'Industrialisation', desc: 'Factories, coal mines, railways and the share of workers in industry.' },
  { id: 'language', name: 'Language', desc: 'Dominant local language and regional speech of each province.' },
  { id: 'wealth', name: 'Regional Wealth', desc: 'Living standards and accumulated regional wealth.' },
  { id: 'civ_stage', name: 'Civilisation Stage', desc: 'Institutional development stage of each realm.' },
];

export const GS_VICTORIES = [
  { id: 'territorial', name: 'Territorial Dominance', desc: 'Control half of all provinces directly or through your alliance.' },
  { id: 'economic', name: 'Economic Supremacy', desc: 'Have the largest economy and a treasury of at least 2000 gold.' },
  { id: 'diplomatic', name: 'Diplomatic Influence', desc: 'Have three alliances and the highest prestige.' },
  { id: 'cultural', name: 'Cultural Influence', desc: 'Have the highest culture influence and stability above 65.' },
  { id: 'technological', name: 'Technological Leadership', desc: 'Research 14 technologies before any rival.' },
  { id: 'religious', name: 'Religious Influence', desc: 'Have the highest religious influence and tolerance above 60.' },
  { id: 'dynastic', name: 'Dynastic Prestige', desc: 'Reach 150 prestige with a secure succession.' },
  { id: 'survival', name: 'Historical Survival', desc: 'Reach the scenario end date as an independent realm.' },
];

export const GS_HELP_TOPICS = [
  { id: 'map', title: 'One Living World Map', text: 'The map is one shared world. Far out and looking down it is a clear 2D political map; tilt and zoom in and it smoothly becomes a 3D landscape of hills, rivers, towns and marching armies. Use the 2D and 3D buttons to glide between views, or drag with the right mouse button, Shift or the tilt slider. Pan with left-drag or W A S D, rotate with Q and E, zoom with the wheel or + and −, reset with R and focus your capital with F. Provinces and provinces IDs are identical in both views, and picks work in each.' },
  { id: 'time', title: 'Time Controls', text: 'The simulation runs on a daily calendar. Use Space to pause, and 1 to 5 for speed. Monthly updates collect taxes and pay upkeep. Yearly updates handle demographics and history. In Observer Mode you can watch all AI realms without controlling one.' },
  { id: 'economy', title: 'National Economy', text: 'Each province produces food, timber, stone and other goods every month. Your treasury receives taxes and trade income and pays for armies, fleets, courts and research. Build farms and markets to grow the economy. Keep enough food to feed your population.' },
  { id: 'province', title: 'Provinces', text: 'Open the Construction panel to build farms, roads, markets, ports, forts, schools and more in the selected province. You can also develop a province directly for gold. Occupation is separate from ownership: a province changes owner only through a peace treaty.' },
  { id: 'politics', title: 'Politics and Estates', text: 'Stability, legitimacy and the loyalty of the eight estates shape your realm: nobility, clergy, merchants, guilds, peasantry, military, burghers and administration. Change laws in the Government panel; each law helps some groups and hurts others. Pick a military doctrine in the Military panel. National decisions and events change the realm for good or ill.' },
  { id: 'focus', title: 'National Focus', text: 'Choose one national focus at a time. Focuses take time and give permanent bonuses. Some paths exclude each other, so each campaign can follow a different route.' },
  { id: 'research', title: 'Research', text: 'Pick a technology in the Research panel. Research takes daily progress and gives permanent effects to your economy, army, navy, diplomacy or administration. Later technologies need earlier ones.' },
  { id: 'diplomacy', title: 'Diplomacy', text: 'Use the Diplomacy panel to improve relations, sign trade agreements, non-aggression pacts, defensive pacts, alliances, military access, royal marriages, guarantees and federations. Realms remember broken treaties and rivalries; vassals build liberty desire and may declare independence. Declare war with a war goal and negotiate peace when the war has a winner.' },
  { id: 'military', title: 'Armies and War', text: 'Recruit armies in the Military panel and choose a template, then pick a doctrine such as Feudal Host, Standing Army, Cavalry Shock or Defensive Warfare. Armies gain experience, equipment and supply; generals grow in skill after battles. Create frontlines against a rival and assign armies to them. An army that enters an enemy province fights its defenders and, if it wins, occupies it.' },
  { id: 'navy', title: 'Navy and Sea Crossings', text: 'Build fleets at coastal provinces with a port. Fleets can move between connected coastal provinces. An army can cross a sea crossing when a fleet with enough transports waits in its province.' },
  { id: 'peace', title: 'Peace Negotiations', text: 'Open the Diplomacy panel during a war and choose Negotiate Peace. You may demand occupied provinces, reparations or independence for vassals. AI realms accept only fair offers that match the war score.' },
  { id: 'save', title: 'Saves and World View', text: 'Grand Strategy saves use their own slots and never touch Classic RTS saves. The 2D top-down and 3D tilted views show the same save, the same provinces, armies and simulation; changing the camera never changes the game state. Camera position, map mode and settings are saved with each campaign. If WebGL2 is unavailable or lost, the game continues on a 2D canvas map without data loss.' },
  { id: 'history', title: 'Chronicle and Historical Maps', text: 'The World Chronicle lists successions, wars, treaties, discoveries and disasters. The Statistics panel compares realms over time. In the Chronicle you can pick a past year and show that year’s borders on the map; switch back to the live map when you want to give orders.' },
  { id: 'difficulty', title: 'AI Difficulty and Realm Identity', text: 'AI difficulty changes how well computer realms plan: how often they think, how deeply they weigh options, how carefully they evaluate wars and how well they keep reserves. It never gives them extra gold, troops or combat bonuses. Each playable realm has its own government, laws, resources, economy, army, national traits, diplomatic interests and long-term objectives. During the campaign, open Intelligence and the Achievements panel to see foreign goals and your own progress.' },
  { id: 'mods', title: 'Mods and Data Validation', text: 'Most content is data-driven: technologies, focuses, events, decisions, buildings, army templates and map modes can be added by validated JSON mod packs. A bad pack is rejected as a whole and cannot damage a campaign. See MODDING.md in the repository for the bundle format.' },
  { id: 'civ_stage', title: 'Civilisation and Institutions', text: 'Every realm develops through historical stages: tribal organisation, early and feudal kingdoms, centralised monarchy, administrative state, industrialising state and modernising civilisation. Progress follows real institutions, literacy, output and industry, so the path differs by realm. The stage shapes government, trade and reform choices.' },
  { id: 'industry', title: 'Industry, Coal and Railways', text: 'Industrialisation appears only when infrastructure, coal, factories, workers and technology are present. Build coal mines, factories and railways; research industrial technologies; watch pollution, inequality and workers’ unrest. Factories and rails raise output and supply, but crowded towns bring disease and labour trouble.' },
  { id: 'reforms', title: 'Reforms and Councils', text: 'Each government has its own council: royal council, parliament, city senate, clan assembly, synod or war council. Reforms are real choices with costs, requirements and estate opposition. Only one reform of each category is in force, so every path has trade-offs.' },
  { id: 'legacy', title: 'Wonders and Golden Ages', text: 'Open the Legacy panel to see your realm’s Splendour, earned from prestige, culture, stability, civilisation stage and completed Wonders. At 65 Splendour a realm may proclaim one of three Golden Ages for five years, then must wait five years before the next. Eight Wonders can be built in a province that meets the building, population and coast requirements; each Wonder exists only once in the world and only one can be under construction per realm.' },
];

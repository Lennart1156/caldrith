// Grand Strategy 2.0.0 — The Age of Empires data: regional identity, civilisation stages, professions,
// reforms, political factions and councils, industry, international organisations, tutorials and movements.
// All balance values and English source strings live here so the interface and language checker can read them.

export const GS_CIV_STAGES = [
  { id: 'tribal_organisation', tier: 0, name: 'Tribal Organisation', desc: 'Clans and local chiefs rule through custom, kinship and the muster of free warriors.', mods: { taxMult: -0.06, adminMult: -0.08, recruitment: 0.06, stability: 1 } },
  { id: 'early_kingdom', tier: 1, name: 'Early Kingdom', desc: 'A crowned ruler binds several tribes under one law, one coin and one warband.', mods: { adminMult: 0.02, legitimacyPerTurn: 0.02, taxMult: 0.02 } },
  { id: 'feudal_kingdom', tier: 2, name: 'Feudal Kingdom', desc: 'Lords, bishops and knights hold land in return for counsel, courts and armed service.', mods: { recruitment: 0.05, armyDef: 0.04, adminMult: -0.02, stability: 1 } },
  { id: 'centralised_monarchy', tier: 3, name: 'Centralised Monarchy', desc: 'Salaried officials, standing courts and royal garrisons replace local lords.', mods: { adminMult: 0.06, taxMult: 0.04, legitimacyPerTurn: 0.03 } },
  { id: 'administrative_state', tier: 4, name: 'Administrative State', desc: 'Departments, archives, surveys and written law make the realm a government of records.', mods: { adminMult: 0.1, taxMult: 0.06, researchMult: 0.05, corruptionDown: 0.04 } },
  { id: 'industrialising_state', tier: 5, name: 'Industrialising State', desc: 'Factories, coal and railways remake the old agrarian order and create a new working class.', mods: { production: 0.05, tradeMult: 0.05, buildSpeed: 0.04, researchMult: 0.04, stability: -1 } },
  { id: 'modernising_civilisation', tier: 6, name: 'Modernising Civilisation', desc: 'Schools, railways, ministries and public opinion make the nation a daily participant in its own rule.', mods: { researchMult: 0.1, adminMult: 0.08, production: 0.08, tradeMult: 0.06, stability: 1 } },
];
export const GS_CIV_STAGE_BY_ID = Object.fromEntries(GS_CIV_STAGES.map(s => [s.id, s]));

export const GS_PROFESSIONS = [
  { id: 'farmers', name: 'Farmers' },
  { id: 'labourers', name: 'Unskilled labourers' },
  { id: 'artisans', name: 'Artisans' },
  { id: 'merchants', name: 'Merchants' },
  { id: 'clergy', name: 'Clergy' },
  { id: 'nobility', name: 'Nobility' },
  { id: 'soldiers', name: 'Soldiers' },
  { id: 'administrators', name: 'Administrators' },
  { id: 'skilled_workers', name: 'Skilled workers' },
  { id: 'scholars', name: 'Scholars' },
];
export const GS_PROFESSION_IDS = GS_PROFESSIONS.map(p => p.id);

// Regional identities: every province belongs to one historic region with a culture, language and tradition.
export const GS_REGIONS = {
  iberian_meseta: { name: 'Iberian Meseta', desc: 'High dry tablelands of grain, sheep and old frontier towns.' },
  atlantic_shore: { name: 'Atlantic Shore', desc: 'Rainy harbours and fishing ports facing the open western ocean.' },
  pyrenean_march: { name: 'Pyrenean March', desc: 'Mountain passes and hill forts guarding the entrance to the peninsula.' },
  mediterranean_coast: { name: 'Mediterranean Coast', desc: 'Sunlit harbours, salt pans and orchards along the southern sea.' },
  gallic_heartland: { name: 'Gallic Heartland', desc: 'Broad river valleys and royal fields at the centre of the western kingdom.' },
  channel_coast: { name: 'Channel Coast', desc: 'Busy ports, wool towns and fishing fleets along the narrow sea.' },
  alpine_marches: { name: 'Alpine Marches', desc: 'High valleys, passes and river towns between the great mountains and the coast.' },
  british_lowlands: { name: 'British Lowlands', desc: 'Rich farmland, markets and old cathedral towns of the southern island.' },
  highland_coast: { name: 'Highland and Irish Coast', desc: 'Hills, lochs and rugged sea coasts of the north and west.' },
  rhenish_lands: { name: 'Rhenish Lands', desc: 'Crowded river towns, mines and imperial markets of the western empire.' },
  imperial_east: { name: 'Imperial East', desc: 'Forests, river crossings and rich towns of the eastern empire.' },
  alpine_italia: { name: 'Alpine Italia', desc: 'Lombard plains and mountain valleys famous for crafts and banking.' },
  italian_peninsula: { name: 'Italian Peninsula', desc: 'Hills, vineyards and old cities running down the central peninsula.' },
  balkan_aegean: { name: 'Balkan and Aegean', desc: 'Mountain roads, imperial cities and busy Greek harbours.' },
  anatolian_plateau: { name: 'Anatolian Plateau', desc: 'High plains and mountain borders between the inland sea and the east.' },
  northern_fjords: { name: 'Northern Fjords', desc: 'Narrow seas, mountain coasts and forests of the far north.' },
  baltic_shore: { name: 'Baltic Shore', desc: 'Cold coasts, timber, amber and island crossings of the northern sea.' },
  eastern_forests: { name: 'Eastern Forests', desc: 'Vast woodlands, river ways and fur markets of the eastern plains.' },
  pontic_steppe: { name: 'Pontic Steppe', desc: 'Open grassland, horse pastures and long borders facing the south.' },
};

export const GS_LANGUAGES = {
  Iberian: { name: 'Iberian Romance', color: '#c96c4a' },
  Frankish: { name: 'Frankish', color: '#5d86c4' },
  Britannic: { name: 'Britannic', color: '#c6a24a' },
  Germanic: { name: 'Germanic', color: '#8a9b65' },
  Italian: { name: 'Italian', color: '#b06fb4' },
  Greek: { name: 'Greek', color: '#c25a76' },
  Norse: { name: 'Norse', color: '#58aaa5' },
  Slavic: { name: 'Slavic', color: '#d18d54' },
  Basque: { name: 'Basque', color: '#a6864f' },
  Breton: { name: 'Breton', color: '#6c8c9a' },
  Welsh: { name: 'Welsh', color: '#8d7ca8' },
  Czech: { name: 'Czech', color: '#9b8a62' },
};

export const GS_TRADITIONS = {
  hill_shepherds: { name: 'Hill Shepherds', desc: 'Seasonal pasture and hardy flocks shape the hill economy.' },
  coastal_fishers: { name: 'Coastal Fishers', desc: 'Fishing, salt and boat building sustain the shore.' },
  forest_hunters: { name: 'Forest Folk', desc: 'Woodland hunting, timber and charcoal shape village life.' },
  river_merchants: { name: 'River Traders', desc: 'Barges and river fairs carry goods far inland.' },
  courtly_heartland: { name: 'Courtly Heartland', desc: 'Royal estates, law courts and old noble houses dominate.' },
  mountain_clans: { name: 'Mountain Clans', desc: 'Clan levies and mountain passes give a fierce local identity.' },
  frontier_garrisons: { name: 'Frontier Garrisons', desc: 'Border forts and soldier families guard a restless march.' },
  monastic_lands: { name: 'Monastic Lands', desc: 'Abbeys, pilgrimage roads and church estates dominate.' },
  guild_towns: { name: 'Guild Towns', desc: 'Chartered crafts and town councils give the region a civic voice.' },
  horse_lords: { name: 'Horse Lords', desc: 'Pastures and stud farms breed mounts for trade and war.' },
  mining_communities: { name: 'Mining Communities', desc: 'Pits, forges and quarrymen shape the local economy.' },
  orchard_valleys: { name: 'Orchard Valleys', desc: 'Olives, vines and fruit orchards give a gentle, wealthy landscape.' },
};

export const GS_REFORM_CATEGORIES = [
  { id: 'administrative', name: 'Administrative reforms' }, { id: 'military', name: 'Military reforms' },
  { id: 'economic', name: 'Economic reforms' }, { id: 'agricultural', name: 'Agricultural reforms' },
  { id: 'educational', name: 'Educational reforms' }, { id: 'religious', name: 'Religious reforms' },
  { id: 'legal', name: 'Legal reforms' }, { id: 'infrastructure', name: 'Infrastructure reforms' },
  { id: 'government', name: 'Government reforms' },
];

// Reforms cost gold and influence, need real conditions, please some estates and anger others.
// Only one reform of each category is in force at a time, so there are real trade-offs.
export const GS_REFORMS = [
  { id: 'merit_appointments', category: 'administrative', name: 'Merit Appointments', desc: 'Examinations and salaried clerks replace inherited office. Tax and administration rise; nobles lose their grip on office.', cost: { gold: 220, influence: 22 }, needs: { admin: 45, stageTier: 1 }, effects: { adminMult: 0.07, taxMult: 0.04, corruptionDown: 0.05 }, estates: { officials: 10, nobility: -8, burghers: 4 } },
  { id: 'landed_officials', category: 'administrative', name: 'Landed Officials', desc: 'Great families keep local office in return for steadiness. Order and noble loyalty rise; reform and tax lag.', cost: { gold: 140, influence: 9 }, needs: { admin: 30, stageTier: 0 }, effects: { stability: 2, adminMult: 0.02, taxMult: -0.02 }, estates: { nobility: 12, officials: -4, peasantry: -3 } },
  { id: 'standing_regiments', category: 'military', name: 'Standing Regiments', desc: 'Permanent paid regiments drill in every season. Stronger armies cost more gold and alarm the old militia towns.', cost: { gold: 260, influence: 20 }, needs: { stageTier: 2 }, effects: { armyAtk: 0.07, armyDef: 0.05, orgMult: 0.06, recruitment: 0.05, goldUpkeep: 0.025 }, estates: { military: 12, nobility: -4, peasantry: -5 } },
  { id: 'militia_levies', category: 'military', name: 'Militia Levies', desc: 'Free villages train their own companies. Cheap defence and popular goodwill, but slower, weaker field armies.', cost: { gold: 120, influence: 12 }, needs: { stageTier: 0 }, effects: { recruitment: 0.1, armyDef: 0.05, armyAtk: -0.04 }, estates: { peasantry: 10, burghers: 5, military: -6 } },
  { id: 'chartered_trade', category: 'economic', name: 'Chartered Companies', desc: 'Joint-stock companies pool capital for factories and distant markets. Trade and production rise; guilds and old merchants protest.', cost: { gold: 250, influence: 22 }, needs: { stageTier: 2, tech: 'merchant_guilds' }, effects: { tradeMult: 0.08, production: 0.04, taxMult: 0.03 }, estates: { merchants: 10, burghers: 6, guilds: -7 } },
  { id: 'crown_monopoly', category: 'economic', name: 'Crown Monopolies', desc: 'The crown controls salt, mines and key trades. Steady revenue, but merchants and consumers resent the fixed prices.', cost: { gold: 180, influence: 14 }, needs: { stageTier: 1 }, effects: { taxMult: 0.07, tradeMult: -0.05, goldUpkeepDown: 0.03 }, estates: { officials: 8, merchants: -10, guilds: -6, nobility: 3 } },
  { id: 'enclosure_acts', category: 'agricultural', name: 'Enclosure Acts', desc: 'Common fields are fenced into larger farms. Food output and wool grow, but many villagers lose customary rights and drift to towns.', cost: { gold: 200, influence: 20 }, needs: { stageTier: 2 }, effects: { foodMult: 0.09, production: 0.03, popGrowth: -0.0003 }, estates: { nobility: 8, merchants: 4, peasantry: -12 } },
  { id: 'open_fields', category: 'agricultural', name: 'Open Field Rights', desc: 'Villages keep common pastures and strip fields. Rural loyalty and population grow; larger estates lose income.', cost: { gold: 140, influence: 10 }, needs: { stageTier: 0 }, effects: { foodMult: 0.04, popGrowth: 0.0007, stability: 1 }, estates: { peasantry: 12, nobility: -7 } },
  { id: 'public_schools', category: 'educational', name: 'Public Schools', desc: 'Town and parish schools teach letters and sums. Research and literacy rise; church schools and noble tutors lose influence.', cost: { gold: 240, influence: 22 }, needs: { stageTier: 2 }, effects: { researchMult: 0.08, adminMult: 0.03, production: 0.02 }, estates: { burghers: 8, officials: 6, clergy: -7 } },
  { id: 'monastic_curriculum', category: 'educational', name: 'Monastic Curriculum', desc: 'Abbeys keep the schools and the libraries. Learning grows steadily and the church is pleased, but reform moves slowly.', cost: { gold: 140, influence: 7 }, needs: { stageTier: 0 }, effects: { researchMult: 0.05, stability: 1, cultureInfluence: 0.05 }, estates: { clergy: 12, peasantry: 3, burghers: -3 } },
  { id: 'toleration_edict', category: 'religious', name: 'Edict of Toleration', desc: 'Minority congregations keep their worship and their trades. Trade, population and unity grow; the established clergy object.', cost: { gold: 180, influence: 18 }, needs: { stageTier: 1 }, effects: { tradeMult: 0.05, popGrowth: 0.0006, stability: 1, unity: 0.04 }, estates: { clergy: -9, merchants: 8, burghers: 5 } },
  { id: 'reformed_church', category: 'religious', name: 'Reformed Church', desc: 'Church lands and schools are reorganised under the crown. Research and revenue rise; conservative clergy and peasants resist.', cost: { gold: 220, influence: 18 }, needs: { stageTier: 2 }, effects: { taxMult: 0.05, researchMult: 0.04, stability: -1 }, estates: { clergy: -12, officials: 8, peasantry: -4 } },
  { id: 'codified_law', category: 'legal', name: 'Codified Law', desc: 'One written code replaces local customs. Trade, administration and stability gain; regional lords and old courts lose power.', cost: { gold: 240, influence: 22 }, needs: { stageTier: 2, admin: 50 }, effects: { stability: 2, taxMult: 0.04, tradeMult: 0.04, adminMult: 0.04 }, estates: { officials: 10, burghers: 6, merchants: 5, nobility: -7 } },
  { id: 'customary_courts', category: 'legal', name: 'Customary Courts', desc: 'Local courts keep their ancient customs. Provincial loyalty and stability rise; central trade law and revenue grow slowly.', cost: { gold: 130, influence: 7 }, needs: { stageTier: 0 }, effects: { stability: 2, unity: 0.03, taxMult: -0.02 }, estates: { nobility: 8, peasantry: 7, burghers: 3 } },
  { id: 'state_highways', category: 'infrastructure', name: 'State Highways', desc: 'Surveyed royal roads, bridges and post stations speed trade, armies and building. They cost gold and employ many labourers.', cost: { gold: 260, influence: 18 }, needs: { stageTier: 2 }, effects: { buildSpeed: 0.06, tradeMult: 0.05, marchSpeed: 0.06, supplyMult: 0.04 }, estates: { merchants: 6, burghers: 5, officials: 5, nobility: -2 } },
  { id: 'local_works', category: 'infrastructure', name: 'Local Public Works', desc: 'Villages and towns repair their own mills, drains and walls. Cheap, steady and popular, but slower for great campaigns.', cost: { gold: 120, influence: 6 }, needs: { stageTier: 0 }, effects: { buildSpeed: 0.03, foodMult: 0.03, supplyMult: 0.02, stability: 1 }, estates: { peasantry: 8, guilds: 6, burghers: 4 } },
  { id: 'parliamentary_charter', category: 'government', name: 'Parliamentary Charter', desc: 'A permanent assembly of estates shares law and taxation. Stability and research rise, but the crown loses some freedom of action.', cost: { gold: 260, influence: 28 }, needs: { stageTier: 3, legitimacy: 50 }, effects: { stability: 3, taxMult: 0.04, researchMult: 0.05, adminMult: -0.02 }, estates: { burghers: 10, merchants: 7, peasantry: 5, nobility: -6, officials: 3 } },
  { id: 'royal_council_reform', category: 'government', name: 'Royal Council Reform', desc: 'A small council of trusted ministers directs the realm. Administration and control rise; estates and towns complain of exclusion.', cost: { gold: 220, influence: 24 }, needs: { stageTier: 2 }, effects: { adminMult: 0.08, taxMult: 0.04, stability: -1, legitimacyPerTurn: 0.03 }, estates: { officials: 10, nobility: 4, burghers: -6, peasantry: -3 } },
];
export const GS_REFORM_BY_ID = Object.fromEntries(GS_REFORMS.map(r => [r.id, r]));

export const GS_FACTIONS = {
  crown: { name: 'Crown', desc: 'Ministers, courtiers and royal servants who defend the ruler’s authority.' },
  nobles: { name: 'Nobility', desc: 'Great landholders who guard local privilege, offices and estates.' },
  merchants: { name: 'Merchant Interest', desc: 'Traders, bankers and shipowners who want open markets and secure routes.' },
  clergy: { name: 'Religious Interest', desc: 'Bishops and abbots who defend the faith, church lands and schools.' },
  military: { name: 'Military Interest', desc: 'Officers and veterans who demand pay, honour and a strong army.' },
  commons: { name: 'Commons', desc: 'Farmers, artisans and townspeople who want low dues, justice and bread.' },
};
export const GS_FACTION_IDS = Object.keys(GS_FACTIONS);

// Councils and assemblies give every government type a different internal political game.
export const GS_COUNCILS = {
  absolute_monarchy: { name: 'Crown Council', desc: 'Ministers chosen by the king direct policy. Decisions are quick, but the estates have no lawful voice and grumble in private.', legitimacySource: 'Royal decree', seats: { crown: 5, nobles: 2, clergy: 1, military: 1, merchants: 0, commons: 0 }, effects: { adminMult: 0.05, taxMult: 0.03, stability: -1 } },
  feudal_monarchy: { name: 'Royal Council of Lords', desc: 'Great lords, bishops and captains advise the crown. Their consent brings stability; ignoring them brings resistance.', legitimacySource: 'Oaths of the lords', seats: { crown: 3, nobles: 4, clergy: 2, military: 2, merchants: 0, commons: 0 }, effects: { stability: 1, adminMult: -0.02, recruitment: 0.03 } },
  constitutional_monarchy: { name: 'Parliament of Estates', desc: 'Crown, lords and elected townsmen share law and taxes. Consent raises stability and learning; rival benches can deadlock reform.', legitimacySource: 'Charter and assembly', seats: { crown: 2, nobles: 2, merchants: 2, commons: 2, clergy: 1, military: 1 }, effects: { stability: 2, taxMult: 0.02, researchMult: 0.03 } },
  republic: { name: 'City Senate', desc: 'Elected magistrates and merchant houses govern through committees. Trade and learning flourish; generals are watched with suspicion.', legitimacySource: 'Election of magistrates', seats: { merchants: 4, commons: 3, nobles: 2, military: 1, clergy: 0, crown: 0 }, effects: { tradeMult: 0.05, taxMult: 0.02, armyDef: -0.02, researchMult: 0.03 } },
  oligarchy: { name: 'Council of Magnates', desc: 'A handful of rich families and prince-bishops choose the ruler. Wealth and order come first; the commons have no share.', legitimacySource: 'Compact of the great houses', seats: { nobles: 4, merchants: 3, clergy: 2, crown: 1, military: 1, commons: 0 }, effects: { taxMult: 0.04, tradeMult: 0.02, stability: -1 } },
  tribal_confederation: { name: 'Assembly of Clans', desc: 'Free clans meet in arms to judge law and war. The high king must persuade; common warriors have a real voice.', legitimacySource: 'Consent of the clans', seats: { commons: 4, military: 3, nobles: 2, crown: 1, clergy: 0, merchants: 0 }, effects: { recruitment: 0.05, stability: 1, adminMult: -0.05 } },
  theocracy: { name: 'Holy Synod', desc: 'Bishops and abbots govern with the ruler. Religious unity steadies the realm; other faiths and worldly reformers are suspect.', legitimacySource: 'Sacred law', seats: { clergy: 5, nobles: 2, crown: 2, commons: 1, military: 0, merchants: 0 }, effects: { stability: 2, legitimacyPerTurn: 0.04, researchMult: -0.02, tolerance: 0 } },
  military_government: { name: 'Council of War', desc: 'Commanders and marshals rule through garrison law. Armies answer quickly; towns and farmers resent the weight of the sword.', legitimacySource: 'Victory and the army', seats: { military: 5, crown: 2, nobles: 2, officials: 1, commons: 0, merchants: 0 }, effects: { armyAtk: 0.05, recruitment: 0.04, stability: -2, tradeMult: -0.03 } },
};

export const GS_INDUSTRY = {
  sectors: [
    { id: 'agriculture', name: 'Agriculture', desc: 'Grain, livestock, wool and orchards employ most rural households.' },
    { id: 'mining', name: 'Mining and Fuel', desc: 'Iron, coal, stone and salt feed forges, roads and factories.' },
    { id: 'manufacturing', name: 'Manufacturing', desc: 'Workshops, textile mills and metalworks turn raw goods into tools, cloth and wares.' },
    { id: 'construction', name: 'Construction', desc: 'Masons, carpenters and navvies build roads, docks, works and towns.' },
    { id: 'commerce', name: 'Commerce', desc: 'Markets, exchanges, ports and merchant houses move goods and credit.' },
    { id: 'services', name: 'Learning and Services', desc: 'Schools, courts, medicine, clergy and households serve the towns.' },
  ],
  goods: [
    { id: 'coal', name: 'Coal', desc: 'Fuel for forges, factories and railways; mines raise output where coal is found.' },
    { id: 'steel', name: 'Steel', desc: 'Strong metal for tools, weapons and rails; needs iron, coal and skilled works.' },
  ],
  // Industrialisation rises only with real infrastructure, coal, factories, workers and technology.
  thresholds: { cottage: 8, workshop_era: 32, early_industry: 58, industrial: 82 },
  monthlyPollution: { factory: 0.22, coalMine: 0.12, railroad: 0.02 },
  unrestPerPollution: 0.07, inequalityDrag: 0.12,
};

export const GS_ORGANIZATION_TYPES = {
  trade_league: { name: 'Regional Trade League', desc: 'Free-trade league of ports and market cities. Members lower tariffs, share routes and protect merchant shipping.', minMembers: 3, joinCost: { gold: 80 }, upkeep: { gold: 2.0 }, effects: { tradeMult: 0.04, taxMult: 0.015 } },
  defensive_alliance: { name: 'Defensive Alliance', desc: 'A standing pact of realms that answer an attack on any member. Members gain drill coordination and a common war call.', minMembers: 3, joinCost: { gold: 60 }, upkeep: { gold: 1.5 }, effects: { armyDef: 0.04, orgMult: 0.03 } },
  cultural_association: { name: 'Cultural Association', desc: 'An association of courts and academies that shares arts, schools and learning. Members gain research and cultural influence.', minMembers: 3, joinCost: { gold: 60 }, upkeep: { gold: 1.2 }, effects: { researchMult: 0.04, cultureInfluence: 0.12 } },
  economic_union: { name: 'Economic Union', desc: 'A deep union with common tariffs, standards, roads and credit. Members gain strong trade and efficiency, at a real annual fee and loss of some tariff freedom.', minMembers: 4, joinCost: { gold: 140 }, upkeep: { gold: 3.0 }, effects: { tradeMult: 0.07, taxMult: 0.03, buildSpeed: 0.03 } },
  permanent_congress: { name: 'Permanent Congress', desc: 'Resident envoys meet at a fixed city to mediate quarrels and keep the peace. Members gain diplomatic standing and slower tension growth.', minMembers: 4, joinCost: { gold: 100 }, upkeep: { gold: 1.8 }, effects: { diploMult: 0.08, prestigePerTurn: 0.04 } },
};

export const GS_POLITICAL_MOVEMENTS = {
  reformists: { name: 'Reform Movement', desc: 'Lawyers, townsmen and younger nobles demand wider representation and legal reform.' },
  regionalists: { name: 'Regional Movement', desc: 'A province or group of provinces asks for local courts, language rights and lower dues.' },
  agrarians: { name: 'Agrarian Movement', desc: 'Villagers demand lower rents, seed stores and protection from enclosure.' },
  workers: { name: 'Workers’ Movement', desc: 'Factory hands and miners ask for shorter hours, safer works and fair wages.' },
  traditionalists: { name: 'Old Faith and Order', desc: 'Clergy, lords and villagers defend old custom against modernising laws.' },
  royalists: { name: 'Royalist League', desc: 'Loyal towns and officers rally against a weak or contested crown.' },
};

export const GS_AMBITIONS = {
  unifier: { name: 'Unifier', desc: 'Wishes to unite scattered lands under one law and one crown.' },
  builder: { name: 'Royal Builder', desc: 'Wishes to fill the realm with roads, schools and great works.' },
  conqueror: { name: 'Conqueror', desc: 'Wishes to win glory and territory through war.' },
  lawgiver: { name: 'Lawgiver', desc: 'Wishes to write law, reform institutions and be remembered as a just ruler.' },
  patron: { name: 'Patron of Arts', desc: 'Wishes to make the court famous for learning, faith and culture.' },
  merchant: { name: 'Merchant Prince', desc: 'Wishes to make the realm rich through trade and finance.' },
};

export const GS_TUTORIALS = [
  { id: 'first_steps', title: 'First Steps', text: 'You can pause with Space, change speed with 1 to 5, and switch panels on the left. You play as one realm. The map is the shared 2D/3D world: far out it is a clear political map, tilted in it is a 3D landscape.' },
  { id: 'economy', title: 'Your Economy', text: 'Open Economy to see monthly income and costs. Build farms, roads and markets in Construction. Watch the treasury, food and strategic goods; shortages slow building and research. Crown Investment raises a chosen province for gold.' },
  { id: 'diplomacy', title: 'Diplomacy', text: 'Open Diplomacy to improve relations, sign trade agreements and alliances, send gifts, loans or aid, and negotiate peace. Treaties need real consent; weak or threatened realms may accept guarantees or coalitions against a common rival.' },
  { id: 'military', title: 'Armies and Logistics', text: 'Recruit armies in Military, choose a template and doctrine, assign a general and move them across the map. Supply and depots limit where they can march; winter, mountains and low infrastructure slow movement. Sieges take phases.' },
  { id: 'province', title: 'Province Management', text: 'Click a province to inspect its people, terrain, resources, infrastructure, professions, religion and history. Build there, develop it, grant home rule or defend it. Each region has real potential and a local identity.' },
  { id: 'politics', title: 'Realm and Politics', text: 'In Politics, Government and Court you see factions, estates, legitimacy and stability. In Reforms you choose reforms with real costs and opposition. In Culture and Religion you shape local identities slowly over decades.' },
  { id: 'advanced', title: 'Advanced Strategy', text: 'Open Chronicle and Statistics for timelines, historical maps and comparisons. Shape national development: civilisation stage, industrialisation, trade policy, organisations and claims. Use Intelligence to read the plans of rivals, but remember their ruler, dynasty and factions also act.' },
  { id: 'industry', title: 'Industry and Trade', text: 'Industrialisation needs coal, factories, railways and skilled workers. Build mines, factories and rail lines, research industrial technologies and use Tariffs and trade routes to turn influence into gold. Industry brings wealth, pollution and unrest.' },
];

export const GS_WORLD_DETAILS = {
  expanded: { name: 'Expanded World', desc: '192 provinces with deeper regional identities, smaller territories and more strategic choices.' },
  classic: { name: 'Classic World', desc: 'The original 96-province world, lighter to run on slow devices.' },
};

export const GS_GOODS_BY_ID = Object.fromEntries(GS_INDUSTRY.goods.map(g => [g.id, g]));
export const GS_TARIFFS = [
  { id: 0, name: 'Free Trade', desc: 'No tariffs. Trade and foreign relations flourish, but the treasury takes no customs dues.', effects: { tradeMult: 0.07, diploMult: 0.03, taxMult: -0.02 } },
  { id: 1, name: 'Moderate Dues', desc: 'Customary tolls at the ports and borders.', effects: { tradeMult: 0.01, taxMult: 0.02 } },
  { id: 2, name: 'Protective Tariffs', desc: 'Higher duties shelter workshops and fill the treasury; foreign merchants and trade suffer.', effects: { tradeMult: -0.04, taxMult: 0.06, production: 0.03 } },
  { id: 3, name: 'Autarkic Tariffs', desc: 'Very high walls around the home market. Home production and revenue gain, diplomacy and trade fall.', effects: { tradeMult: -0.1, taxMult: 0.09, production: 0.05, diploMult: -0.05 } },
];
export const GS_TARIFF_BY_ID = Object.fromEntries(GS_TARIFFS.map(t => [t.id, t]));

// Grand Strategy technologies, governments, laws, estates, focuses, decisions, traits and events.
export const GS_TECHS = [
  { id: 'three_field', name: 'Three-Field Rotation', branch: 'Agriculture', era: 1, cost: 120, days: 320, prereq: [], effects: { foodMult: 0.12 }, desc: 'Alternating crops restores the soil and raises harvests.' },
  { id: 'heavy_plough', name: 'Heavy Plough', branch: 'Agriculture', era: 2, cost: 220, days: 540, prereq: ['three_field'], effects: { foodMult: 0.1, devDiscount: 0.1 }, desc: 'Iron ploughs open the heavy northern soils.' },
  { id: 'stone_architecture', name: 'Stone Architecture', branch: 'Construction', era: 1, cost: 140, days: 320, prereq: [], effects: { buildSpeed: 0.12, fortMult: 0.1 }, desc: 'Masons raise stronger walls and quicker works.' },
  { id: 'guild_masons', name: 'Guild of Masons', branch: 'Construction', era: 2, cost: 240, days: 540, prereq: ['stone_architecture'], effects: { buildSpeed: 0.15, supplyMult: 0.08 }, desc: 'Organised master builders shorten every project.' },
  { id: 'chancery', name: 'Royal Chancery', branch: 'Administration', era: 1, cost: 130, days: 320, prereq: [], effects: { taxMult: 0.1, adminMult: 0.1 }, desc: 'Trained clerks keep royal records and collect dues.' },
  { id: 'crown_audit', name: 'Crown Audit', branch: 'Administration', era: 2, cost: 260, days: 540, prereq: ['chancery'], effects: { taxMult: 0.12, corruptionDown: 0.08 }, desc: 'Regular audits reduce waste in the treasury.' },
  { id: 'merchant_guilds', name: 'Merchant Guilds', branch: 'Trade', era: 1, cost: 130, days: 320, prereq: [], effects: { tradeMult: 0.12, taxMult: 0.05 }, desc: 'Chartered merchants open new markets.' },
  { id: 'bill_of_exchange', name: 'Bills of Exchange', branch: 'Trade', era: 2, cost: 250, days: 540, prereq: ['merchant_guilds'], effects: { tradeMult: 0.15, goldUpkeepDown: 0.08 }, desc: 'Letters of credit move gold without carrying it.' },
  { id: 'compass_and_charts', name: 'Compass and Sea Charts', branch: 'Navigation', era: 1, cost: 150, days: 320, prereq: [], effects: { navalCap: 0.15, tradeMult: 0.06 }, desc: 'Better charts make long voyages safer.' },
  { id: 'carracks', name: 'Carracks', branch: 'Maritime', era: 2, cost: 270, days: 540, prereq: ['compass_and_charts'], effects: { navalCap: 0.25, armyDef: 0.05 }, desc: 'Deep-hulled ships carry troops and cargo across open sea.' },
  { id: 'feudal_host', name: 'Feudal Host', branch: 'Military Organization', era: 1, cost: 130, days: 320, prereq: [], effects: { armyAtk: 0.08, orgMult: 0.06 }, desc: 'Clear obligations bring vassals to the banner faster.' },
  { id: 'standing_companies', name: 'Standing Companies', branch: 'Military Organization', era: 2, cost: 260, days: 540, prereq: ['feudal_host'], effects: { armyAtk: 0.1, armyDef: 0.08, recruitment: 0.1 }, desc: 'Paid companies drill through every season.' },
  { id: 'supply_trains', name: 'Supply Trains', branch: 'Logistics', era: 1, cost: 140, days: 320, prereq: [], effects: { supplyMult: 0.18, marchSpeed: 0.08 }, desc: 'Wagons and depots keep armies fed on the march.' },
  { id: 'royal_roads', name: 'Royal Roads', branch: 'Logistics', era: 2, cost: 250, days: 540, prereq: ['supply_trains'], effects: { supplyMult: 0.12, tradeMult: 0.08, marchSpeed: 0.08 }, desc: 'Paved highways tie the realm together.' },
  { id: 'monastic_schools', name: 'Monastic Schools', branch: 'Education', era: 1, cost: 120, days: 320, prereq: [], effects: { researchMult: 0.1, stabilityBonus: 1 }, desc: 'Monasteries copy books and teach Latin.' },
  { id: 'first_universities', name: 'First Universities', branch: 'Science', era: 2, cost: 250, days: 540, prereq: ['monastic_schools'], effects: { researchMult: 0.16, devDiscount: 0.08 }, desc: 'Masters and students gather in chartered towns.' },
  { id: 'blast_forges', name: 'Blast Forges', branch: 'Metallurgy', era: 2, cost: 230, days: 540, prereq: [], effects: { armyAtk: 0.06, buildSpeed: 0.08, ironUp: 0.12 }, desc: 'Water-driven bellows pour stronger iron.' },
  { id: 'royal_embassies', name: 'Royal Embassies', branch: 'Diplomacy', era: 1, cost: 130, days: 320, prereq: [], effects: { diploMult: 0.15, prestige: 5 }, desc: 'Permanent envoys speak for the crown abroad.' },
  { id: 'law_of_nations', name: 'Law of Nations', branch: 'Diplomacy', era: 2, cost: 240, days: 540, prereq: ['royal_embassies'], effects: { diploMult: 0.12, stabilityBonus: 1 }, desc: 'Courts and treaties settle disputes before war.' },
  { id: 'herbals', name: 'Herbal Medicine', branch: 'Medicine', era: 1, cost: 120, days: 320, prereq: [], effects: { popGrowth: 0.001, stabilityBonus: 1 }, desc: 'Simple remedies slow the spread of fevers.' },
  { id: 'city_hospitals', name: 'City Hospitals', branch: 'Medicine', era: 2, cost: 240, days: 540, prereq: ['herbals'], effects: { popGrowth: 0.002, stabilityBonus: 1 }, desc: 'Hospitals protect town populations from plague.' },
  { id: 'cathedral_building', name: 'Cathedral Building', branch: 'Architecture', era: 2, cost: 230, days: 540, prereq: ['stone_architecture'], effects: { prestigePerTurn: 0.2, stabilityBonus: 1, fortMult: 0.06 }, desc: 'Great churches stand as symbols of the realm.' },
  { id: 'council_of_state', name: 'Council of State', branch: 'Government', era: 2, cost: 250, days: 540, prereq: ['chancery'], effects: { adminMult: 0.12, legitimacyPerTurn: 0.05 }, desc: 'A formal council shapes royal policy.' },
  { id: 'codified_law', name: 'Codified Law', branch: 'Government', era: 2, cost: 260, days: 540, prereq: ['council_of_state'], effects: { stabilityBonus: 2, taxMult: 0.06 }, desc: 'Written law replaces local custom.' },
  { id: 'land_reclamation', name: 'Land Reclamation', branch: 'Agriculture', era: 2, cost: 230, days: 540, prereq: ['three_field'], effects: { foodMult: 0.08, popGrowth: 0.0005 }, desc: 'Dikes, ditches and cleared woodland add new fields and homes.' },
  { id: 'chartered_companies', name: 'Chartered Companies', branch: 'Trade', era: 2, cost: 240, days: 540, prereq: ['merchant_guilds'], effects: { tradeMult: 0.12, taxMult: 0.04 }, desc: 'Joint-stock companies pool capital for distant markets.' },
  { id: 'military_academy', name: 'Military Academy', branch: 'Military Organization', era: 2, cost: 250, days: 540, prereq: ['feudal_host'], effects: { armyAtk: 0.06, armyDef: 0.06, orgMult: 0.08 }, desc: 'Trained officers teach drill, siegecraft and staff work.' },
  { id: 'road_engineering', name: 'Road Engineering', branch: 'Logistics', era: 2, cost: 240, days: 540, prereq: ['supply_trains'], effects: { supplyMult: 0.1, marchSpeed: 0.1, buildSpeed: 0.05 }, desc: 'Surveyed grades, culverts and bridges speed every column.' },
  { id: 'state_archive', name: 'State Archive', branch: 'Administration', era: 2, cost: 240, days: 540, prereq: ['chancery'], effects: { adminMult: 0.08, researchMult: 0.05, corruptionDown: 0.05 }, desc: 'A central archive preserves charters, rolls and accounts for royal officers.' },
  { id: 'shipbuilding_yards', name: 'Shipbuilding Yards', branch: 'Maritime', era: 2, cost: 240, days: 540, prereq: ['compass_and_charts'], effects: { navalCap: 0.2, tradeMult: 0.05, buildSpeed: 0.04 }, desc: 'Royal yards standardise hulls and train shipwrights.' },
  { id: 'watermills', name: 'Watermills', branch: 'Energy', era: 2, cost: 230, days: 520, prereq: ['stone_architecture'], effects: { production: 0.08, buildSpeed: 0.05, foodMult: 0.03 }, desc: 'Water wheels drive mills and bellows, raising province production and speeding works.' },
  { id: 'royal_post', name: 'Royal Post', branch: 'Communication', era: 1, cost: 140, days: 320, prereq: [], effects: { adminMult: 0.08, diploMult: 0.08, marchSpeed: 0.05, tradeMult: 0.04 }, desc: 'Relay stations carry royal orders, envoys and dispatches across the realm.' },
  { id: 'printing_workshops', name: 'Printing Workshops', branch: 'Communication', era: 2, cost: 260, days: 540, prereq: ['royal_post'], effects: { researchMult: 0.12, prestigePerTurn: 0.15, cultureInfluence: 0.1 }, desc: 'Printed books and gazettes spread learning, fame and culture.' },
  { id: 'banking_houses', name: 'Banking Houses', branch: 'Trade', era: 2, cost: 250, days: 520, prereq: ['bill_of_exchange'], effects: { interestDown: 0.35, tradeMult: 0.08, taxMult: 0.04 }, desc: 'Bankers discount crown debt and lend at lower interest, cutting the cost of borrowing.' },
  { id: 'coke_bloomeries', name: 'Coke Bloomeries', branch: 'Industry', era: 2, cost: 260, days: 540, prereq: ['blast_forges'], effects: { production: 0.06, ironUp: 0.1, buildSpeed: 0.04 }, desc: 'Coke-fired furnaces smelt stronger iron and steel with far less charcoal.' },
  { id: 'coal_steam_engines', name: 'Coal and Steam Engines', branch: 'Industry', era: 3, cost: 300, days: 600, prereq: ['watermills'], effects: { production: 0.08, buildSpeed: 0.06, tradeMult: 0.04 }, desc: 'Pumping engines drain deep mines and turn the first factories.' },
  { id: 'textile_mills', name: 'Textile Mills', branch: 'Industry', era: 3, cost: 280, days: 560, prereq: ['chartered_companies'], effects: { tradeMult: 0.08, production: 0.06 }, desc: 'Mechanised looms turn wool and cotton into cloth for distant markets.' },
  { id: 'railways_tech', name: 'Railways', branch: 'Industry', era: 3, cost: 360, days: 700, prereq: ['coal_steam_engines'], effects: { marchSpeed: 0.12, supplyMult: 0.1, tradeMult: 0.08, buildSpeed: 0.04 }, desc: 'Iron roads move grain, coal, goods and troops at unheard speed.' },
  { id: 'steel_process', name: 'Mass Steel Process', branch: 'Industry', era: 3, cost: 380, days: 720, prereq: ['coke_bloomeries'], effects: { production: 0.06, armyEquip: 0.1, buildSpeed: 0.04 }, desc: 'Bessemer-style converters pour cheap steel for rails, tools and guns.' },
  { id: 'mechanized_agriculture', name: 'Mechanised Agriculture', branch: 'Agriculture', era: 3, cost: 300, days: 620, prereq: ['land_reclamation'], effects: { foodMult: 0.1, popGrowth: 0.0005 }, desc: 'Seed drills, threshing machines and drained fields feed growing towns.' },
  { id: 'public_instruction', name: 'Public Instruction', branch: 'Education', era: 2, cost: 280, days: 560, prereq: ['printing_workshops'], effects: { researchMult: 0.1, cultureInfluence: 0.08, adminMult: 0.04 }, desc: 'State schools and printed primers teach letters far beyond the old schools.' },
  { id: 'limited_liability', name: 'Limited Liability', branch: 'Trade', era: 3, cost: 340, days: 660, prereq: ['chartered_companies', 'banking_houses'], effects: { tradeMult: 0.1, taxMult: 0.04 }, desc: 'Share companies with limited liability can raise capital for canals, mines and factories.' },
];
export const GS_TECH_BY_ID = Object.fromEntries(GS_TECHS.map(x => [x.id, x]));
// Risk tolerance of each AI personality (0 = very cautious, 1 = reckless). Used by war and treaty evaluation.
export const GS_AI_RISK = {
  expansionist: 0.75, defensive: 0.25, diplomatic: 0.3, economic: 0.3, industrial: 0.45, naval: 0.55, isolationist: 0.2,
  opportunistic: 0.7, traditionalist: 0.3, ambitious: 0.65, balanced: 0.45, technological: 0.3, stability: 0.15, militaristic: 0.9,
};

// AI difficulty changes decision quality and planning, never resources or combat bonuses.
export const GS_AI_DIFFICULTIES = {
  easy: {
    name: 'Easy', desc: 'The AI thinks less often, plans less deeply and often settles for its second-best choice. It gets no bonuses.',
    thinkEvery: 20, sloppiness: 0.45, doubleProject: false, foresight: 0.2, warCaution: 0.3, diplomacySkill: 0.6, reserveBuffer: -15, devThreshold: 300,
  },
  standard: {
    name: 'Standard', desc: 'The AI uses sound judgement, keeps reserves and responds to wars and shortages in good time. It gets no bonuses.',
    thinkEvery: 12, sloppiness: 0.12, doubleProject: true, foresight: 0.5, warCaution: 0, diplomacySkill: 0.85, reserveBuffer: 0, devThreshold: 230,
  },
  hard: {
    name: 'Hard', desc: 'The AI plans further ahead, weighs threats carefully, starts extra public works and reacts faster. It gets no bonuses.',
    thinkEvery: 8, sloppiness: 0.03, doubleProject: true, foresight: 0.8, warCaution: -0.08, diplomacySkill: 0.95, reserveBuffer: 25, devThreshold: 200,
  },
  expert: {
    name: 'Expert', desc: 'The AI checks every option every few days, predicts shortages, weighs alliances and acts only when the odds are strong. It gets no bonuses.',
    thinkEvery: 5, sloppiness: 0, doubleProject: true, foresight: 1, warCaution: -0.15, diplomacySkill: 1, reserveBuffer: 45, devThreshold: 170,
  },
};
export const GS_AI_DIFFICULTY_IDS = Object.keys(GS_AI_DIFFICULTIES);

// Military doctrines shape how a realm fights. Each realm can maintain one doctrine at a time.
export const GS_DOCTRINES = {
  feudal_host: { name: 'Feudal Host', desc: 'Retinues and levies fight for land and lord; cheap to keep and steady on defence.', effects: { recruitment: 0.08, armyDef: 0.06, orgMult: 0.02 }, cost: { influence: 10 } },
  standing_army: { name: 'Standing Army', desc: 'Paid regiments drill all year. Better organisation and attack, higher upkeep.', effects: { orgMult: 0.1, armyAtk: 0.05, goldUpkeep: 0.03 }, cost: { influence: 15 } },
  cavalry_shock: { name: 'Cavalry Shock', desc: 'Heavy horse break lines on open ground. Strong attack and speed, weaker defence.', effects: { armyAtk: 0.12, marchSpeed: 0.08, armyDef: -0.03 }, cost: { influence: 15 } },
  defensive_war: { name: 'Defensive Warfare', desc: 'Forts, musters and local garrisons wear down invaders.', effects: { armyDef: 0.14, fortMult: 0.12, armyAtk: -0.02 }, cost: { influence: 10 } },
  combined_arms: { name: 'Combined Arms', desc: 'Infantry, horse and artillery train to support each other on the march and in battle.', effects: { armyAtk: 0.08, armyDef: 0.04, orgMult: 0.06, marchSpeed: 0.04 }, cost: { influence: 18 } },
  professional_corps: { name: 'Professional Officer Corps', desc: 'Long-service officers, staff work and regular pay make a small army steady and well equipped.', effects: { orgMult: 0.1, armyEquip: 0.08, recruitment: 0.06, goldUpkeep: 0.025 }, cost: { influence: 20 } },
  bastion_defence: { name: 'Bastion Defence', desc: 'Angular forts, depots and interlocking fire cover the frontiers and break sieges.', effects: { armyDef: 0.16, fortMult: 0.16, supplyMult: 0.04, armyAtk: -0.03 }, cost: { influence: 15 } },
  irregular_levies: { name: 'Irregular Levies', desc: 'Local companies fight on their own ground with little drill and cheap upkeep.', effects: { recruitment: 0.16, armyDef: 0.06, supplyMult: 0.06, armyAtk: -0.04, orgMult: -0.04 }, cost: { influence: 10 } },
};
export const GS_DOCTRINE_KEYS = Object.keys(GS_DOCTRINES);

export const GS_GOVERNMENTS = {
  absolute_monarchy: { name: 'Absolute Monarchy', desc: 'The crown rules directly through appointed officials.', mods: { tax: 0.05, stability: 0, admin: 0.12, recruit: 0, research: 0, diplo: 0, legitimacy: 2 } },
  feudal_monarchy: { name: 'Feudal Monarchy', desc: 'Lords hold land in return for counsel and soldiers.', mods: { tax: -0.04, stability: 2, admin: -0.05, recruit: 0.08, research: 0, diplo: 0, legitimacy: 1 } },
  constitutional_monarchy: { name: 'Constitutional Monarchy', desc: 'A charter shares power between crown and assembly.', mods: { tax: 0.02, stability: 3, admin: 0.08, recruit: 0, research: 0.08, diplo: 0.08, legitimacy: 0 } },
  republic: { name: 'Republic', desc: 'Merchant and noble councils elect the head of state.', mods: { tax: 0.04, stability: 1, admin: 0.05, recruit: -0.04, research: 0.08, diplo: 0.06, legitimacy: -2 } },
  oligarchy: { name: 'Oligarchy', desc: 'A few wealthy families control the state.', mods: { tax: 0.08, stability: -1, admin: 0.04, recruit: 0, research: 0, diplo: -0.04, legitimacy: -1 } },
  tribal_confederation: { name: 'Tribal Confederation', desc: 'Free clans join for war and law under a high king.', mods: { tax: -0.08, stability: 0, admin: -0.1, recruit: 0.14, research: -0.04, diplo: 0, legitimacy: 0 } },
  theocracy: { name: 'Theocracy', desc: 'Religious authority guides the state and its law.', mods: { tax: 0.02, stability: 3, admin: 0, recruit: 0, research: 0.04, diplo: -0.04, legitimacy: 3 } },
  military_government: { name: 'Military Government', desc: 'Commanders rule through martial law and garrison duty.', mods: { tax: 0.04, stability: -2, admin: 0.02, recruit: 0.16, research: -0.06, diplo: -0.08, legitimacy: 0 } },
};

export const GS_ESTATES = {
  nobility: { name: 'Nobility', desc: 'Landholding lords and their retinues.', influence: 35, loyalty: 58, wealth: 60 },
  clergy: { name: 'Clergy', desc: 'Bishops, monasteries and parish priests.', influence: 25, loyalty: 60, wealth: 40 },
  merchants: { name: 'Merchants', desc: 'Traders, bankers and shipowners.', influence: 22, loyalty: 55, wealth: 55 },
  guilds: { name: 'Guilds', desc: 'Masters of the town crafts.', influence: 18, loyalty: 55, wealth: 35 },
  peasantry: { name: 'Peasantry', desc: 'Farmers, tenants and village communities.', influence: 30, loyalty: 52, wealth: 15 },
  military: { name: 'Military Leadership', desc: 'Captains, generals and the officer corps.', influence: 22, loyalty: 56, wealth: 30 },
  burghers: { name: 'Burghers', desc: 'Free townspeople, civic councils and the learned professions.', influence: 20, loyalty: 56, wealth: 45 },
  officials: { name: 'Administration', desc: 'Clerks, judges, tax collectors and royal stewards.', influence: 18, loyalty: 58, wealth: 35 },
};

export const GS_LAWS = [
  { id: 'taxation', name: 'Taxation', options: [
    { id: 'low_tax', name: 'Low Taxation', desc: 'Light dues keep the peace but fill the treasury slowly.', effects: { taxRate: -0.25, stability: 2, legitimacy: 1 }, estates: { peasantry: 8, merchants: 4, nobility: 2 } },
    { id: 'standard_tax', name: 'Traditional Dues', desc: 'Customary levies with few disputes.', effects: { taxRate: 0, stability: 0, legitimacy: 0 }, estates: { officials: 2 } },
    { id: 'high_tax', name: 'Heavy Taxation', desc: 'High dues pay for war but anger the estates.', effects: { taxRate: 0.35, stability: -3, legitimacy: -1 }, estates: { peasantry: -12, merchants: -8, nobility: -4, clergy: -2, military: 4, burghers: -6 } },
  ] },
  { id: 'military_obligations', name: 'Military Obligations', options: [
    { id: 'feudal_levy', name: 'Feudal Levy', desc: 'Vassals serve for a fixed season.', effects: { recruit: 0.08, armyDef: 0.04 }, estates: { nobility: 6, peasantry: -2 } },
    { id: 'militia_service', name: 'Militia Service', desc: 'Villages and towns train every free man.', effects: { recruit: 0.04, stability: 1 }, estates: { peasantry: 5, guilds: 4, nobility: -6 } },
    { id: 'professional_army', name: 'Professional Army', desc: 'Long-service soldiers drill all year.', effects: { recruit: -0.04, armyAtk: 0.1, armyDef: 0.06 }, estates: { military: 10, nobility: -4, peasantry: -3, officials: 4 } },
  ] },
  { id: 'land_ownership', name: 'Land Ownership', options: [
    { id: 'noble_estates', name: 'Noble Estates', desc: 'Lords own most farmland and collect local rents.', effects: { taxRate: -0.08, stability: 1 }, estates: { nobility: 12, peasantry: -8 } },
    { id: 'crown_lands', name: 'Crown Lands', desc: 'The crown holds land and pays its own stewards.', effects: { taxRate: 0.12, admin: 0.04 }, estates: { nobility: -10, peasantry: -2 } },
    { id: 'free_peasantry', name: 'Free Peasantry', desc: 'Freeholders pay tax directly to the crown.', effects: { taxRate: 0.04, popGrowth: 0.001, stability: 1 }, estates: { peasantry: 12, nobility: -8 } },
  ] },
  { id: 'trade_regulation', name: 'Trade Regulation', options: [
    { id: 'free_trade', name: 'Free Trade', desc: 'Low tolls invite foreign merchants.', effects: { tradeMult: 0.15, taxRate: -0.04 }, estates: { merchants: 10, guilds: -6, burghers: 6 } },
    { id: 'guild_charters', name: 'Guild Charters', desc: 'Town guilds control quality and prices.', effects: { tradeMult: 0.04, stability: 1 }, estates: { guilds: 12, merchants: -4, peasantry: -2 } },
    { id: 'royal_monopolies', name: 'Royal Monopolies', desc: 'The crown controls salt, mines and key trades.', effects: { taxRate: 0.1, tradeMult: -0.08 }, estates: { merchants: -10, guilds: -4, nobility: 3, burghers: -6, officials: 4 } },
  ] },
  { id: 'religious_tolerance', name: 'Religious Tolerance', options: [
    { id: 'strict_faith', name: 'Strict Faith', desc: 'One faith is protected and others are watched.', effects: { stability: 1, researchMult: -0.04 }, estates: { clergy: 12, peasantry: -3 } },
    { id: 'pluralist', name: 'Pluralist Court', desc: 'Minority congregations keep their customs.', effects: { stability: -1, tradeMult: 0.08, popGrowth: 0.0005 }, estates: { clergy: -8, merchants: 8 } },
    { id: 'secular_court', name: 'Secular Court', desc: 'The state keeps faith at home and law in court.', effects: { researchMult: 0.08, stability: -2 }, estates: { clergy: -14, guilds: 4, merchants: 4, officials: 6, burghers: 4 } },
  ] },
  { id: 'education', name: 'Education', options: [
    { id: 'church_schools', name: 'Church Schools', desc: 'Parish and monastic schools teach basic letters.', effects: { researchMult: 0.05, stability: 1 }, estates: { clergy: 8 } },
    { id: 'royal_academy', name: 'Royal Academy', desc: 'The crown funds scholars and scribes.', effects: { researchMult: 0.12, goldUpkeep: 0.02 }, estates: { clergy: -2, merchants: 4 } },
    { id: 'town_schools', name: 'Town Schools', desc: 'Towns fund grammar schools for craftsmen and clerks.', effects: { researchMult: 0.08, tradeMult: 0.05 }, estates: { guilds: 8, merchants: 4, peasantry: 2, burghers: 6 } },
  ] },
  { id: 'administration', name: 'Administration', options: [
    { id: 'local_lords', name: 'Local Lords', desc: 'Lords administer justice and taxes in their lands.', effects: { admin: -0.1, taxRate: -0.06, stability: 1 }, estates: { nobility: 10 } },
    { id: 'royal_officials', name: 'Royal Officials', desc: 'Appointed stewards answer to the crown.', effects: { admin: 0.12, taxRate: 0.06 }, estates: { nobility: -8, officials: 10 } },
    { id: 'central_chancery', name: 'Central Chancery', desc: 'A trained bureaucracy records and audits the realm.', effects: { admin: 0.18, taxRate: 0.08, goldUpkeep: 0.04 }, estates: { merchants: 4, nobility: -4, officials: 12, burghers: -4 } },
  ] },
  { id: 'regional_autonomy', name: 'Regional Autonomy', options: [
    { id: 'unitary', name: 'Unitary Rule', desc: 'One law and one governor for all provinces.', effects: { stability: -1, legitimacy: 1, admin: 0.06 }, estates: { nobility: -4, officials: 6 } },
    { id: 'autonomous_duchies', name: 'Autonomous Duchies', desc: 'Regional lords keep local courts and customs.', effects: { stability: 2, taxRate: -0.06 }, estates: { nobility: 8, peasantry: 3 } },
    { id: 'federal_compact', name: 'Federal Compact', desc: 'Provinces send representatives to a common assembly.', effects: { stability: 1, researchMult: 0.04, taxRate: -0.03 }, estates: { guilds: 6, merchants: 4, nobility: 2, burghers: 6 } },
  ] },
  { id: 'succession_law', name: 'Succession Law', options: [
    { id: 'primogeniture', name: 'Primogeniture', desc: 'The eldest child inherits the throne.', effects: { stability: 1, legitimacy: 1 }, estates: { nobility: 4 } },
    { id: 'elective', name: 'Elective Monarchy', desc: 'Great lords and prelates elect the next ruler.', effects: { stability: -1, legitimacy: 2 }, estates: { nobility: 8, clergy: 4, peasantry: -3 } },
    { id: 'seniority', name: 'Seniority', desc: 'The eldest member of the dynasty reigns.', effects: { stability: 0, legitimacy: 0 }, estates: { nobility: 2, military: 2 } },
  ] },
  { id: 'court_policy', name: 'Court Policy', options: [
    { id: 'modest_court', name: 'Modest Court', desc: 'A small court keeps expenses low.', effects: { goldUpkeep: -0.04, prestigePerTurn: -0.1, stability: 0 }, estates: { peasantry: 3, nobility: -2 } },
    { id: 'splendid_court', name: 'Splendid Court', desc: 'Ceremony and patronage raise the crown’s standing.', effects: { prestigePerTurn: 0.3, goldUpkeep: 0.08, legitimacy: 1 }, estates: { nobility: 6, clergy: 3, peasantry: -4 } },
    { id: 'austere_court', name: 'Austere Court', desc: 'Plain living and strict accounts mark the palace.', effects: { goldUpkeep: -0.02, corruptionDown: 0.04, prestigePerTurn: -0.05 }, estates: { clergy: 4, guilds: 2, nobility: -4 } },
  ] },
  { id: 'infrastructure_investment', name: 'Infrastructure Investment', options: [
    { id: 'traditional_works', name: 'Traditional Works', desc: 'Local communities maintain roads and bridges.', effects: { buildSpeed: 0.04 }, estates: { peasantry: 4 } },
    { id: 'royal_works', name: 'Royal Works', desc: 'The crown funds roads, ports and storehouses.', effects: { buildSpeed: 0.12, goldUpkeep: 0.03, supplyMult: 0.06 }, estates: { merchants: 5, guilds: 3, burghers: 4, officials: 4 } },
    { id: 'grand_projects', name: 'Grand Projects', desc: 'Great public works cost much and serve for ages.', effects: { buildSpeed: 0.18, supplyMult: 0.1, goldUpkeep: 0.07, stability: -1 }, estates: { peasantry: 2, guilds: 6, merchants: 4, officials: 6 } },
  ] },
];
export const GS_LAW_BY_ID = Object.fromEntries(GS_LAWS.map(l => [l.id, l]));

export const GS_TRAITS = {
  reconquista_spirit: { name: 'Reconquest Spirit', desc: 'Frontier levies and crusading nobles fight with zeal and win prestige.', mods: { recruitment: 0.08, armyAtk: 0.05, prestigePerTurn: 0.06 } },
  chivalric_court: { name: 'Chivalric Court', desc: 'Knights and courtly culture raise royal prestige and martial pride.', mods: { prestigePerTurn: 0.14, armyAtk: 0.04, stability: 1 } },
  island_arbiters: { name: 'Island Arbiters', desc: 'Sea power and diplomacy let the island crown balance its neighbours.', mods: { navalCap: 0.15, diploMult: 0.06, tradeMult: 0.04 } },
  imperial_diets: { name: 'Imperial Diets', desc: 'Princes and towns bargain in common assemblies, slowing decisions but easing rule.', mods: { adminMult: 0.06, stability: 1, taxMult: -0.02 } },
  merchant_league: { name: 'Merchant League', desc: 'Banks, ships and trade fairs bind the cities together and fill the treasury.', mods: { tradeMult: 0.12, navalCap: 0.1, recruitment: -0.04 } },
  imperial_bureaucracy: { name: 'Imperial Bureaucracy', desc: 'Trained clerks and a long imperial tradition sustain the state.', mods: { adminMult: 0.1, taxMult: 0.04, legitimacyPerTurn: 0.04 } },
  northern_seafarers: { name: 'Northern Seafarers', desc: 'Longships and hard winters breed tough sailors and soldiers.', mods: { navalCap: 0.16, recruitment: 0.06, marchSpeed: 0.04 } },
  river_trade: { name: 'River Trade', desc: 'Great rivers carry furs, grain and timber to distant markets.', mods: { tradeMult: 0.08, buildSpeed: 0.04, foodMult: 0.03 } },
  maritime_tradition: { name: 'Maritime Tradition', desc: 'Shipbuilders and sailors are part of daily life.', mods: { navalCap: 0.2, tradeMult: 0.06 } },
  mountain_defenders: { name: 'Mountain Defenders', desc: 'Highlanders defend narrow passes with ease.', mods: { armyDef: 0.12, supplyMult: 0.04 } },
  skilled_merchants: { name: 'Skilled Merchants', desc: 'Counting houses and fairs enrich the realm.', mods: { tradeMult: 0.1, taxMult: 0.04 } },
  agricultural_heartland: { name: 'Agricultural Heartland', desc: 'Broad fields feed the towns and armies.', mods: { foodMult: 0.1, popGrowth: 0.0006 } },
  royal_administration: { name: 'Royal Administration', desc: 'Clerks and stewards serve the crown well.', mods: { taxMult: 0.06, adminMult: 0.08 } },
  frontier_kingdom: { name: 'Frontier Kingdom', desc: 'Settlers and soldiers guard a restless border.', mods: { recruitment: 0.08, stability: -2 } },
  cultural_centre: { name: 'Cultural Centre', desc: 'Schools, artists and scholars gather here.', mods: { researchMult: 0.08, prestigePerTurn: 0.15 } },
  ancient_dynasty: { name: 'Ancient Dynasty', desc: 'An old line of rulers commands deep loyalty.', mods: { legitimacy: 4, stability: 1 } },
  military_aristocracy: { name: 'Military Aristocracy', desc: 'Lords are first of all commanders.', mods: { armyAtk: 0.06, recruitment: 0.06, taxMult: -0.03 } },
  religious_authority: { name: 'Religious Authority', desc: 'Faith supports the throne and the law.', mods: { stability: 2, legitimacyPerTurn: 0.04 } },
  pilgrim_roads: { name: 'Pilgrim Roads', desc: 'The road to Santiago carries pilgrims, merchants and royal authority into the frontier.', mods: { marchSpeed: 0.06, tradeMult: 0.05, prestigePerTurn: 0.08 } },
  capetian_domain: { name: 'Capetian Domain', desc: 'The royal domain around Paris is taxed and administered directly by crown officers.', mods: { adminMult: 0.06, taxMult: 0.05, buildSpeed: 0.04 } },
  wool_staple: { name: 'Wool Staple', desc: 'English wool passes through a chartered staple port and pays the crown at every sale.', mods: { taxMult: 0.06, tradeMult: 0.07, navalCap: 0.06 } },
  free_imperial_cities: { name: 'Free Imperial Cities', desc: 'Chartered towns and imperial cities raise companies and fund walls and harbours.', mods: { tradeMult: 0.07, buildSpeed: 0.05, stability: 1 } },
  banking_families: { name: 'Banking Families', desc: 'Great banking houses lend to crowns and share their profits with the republics.', mods: { tradeMult: 0.07, interestDown: 0.10, prestigePerTurn: 0.05 } },
  theme_soldiers: { name: 'Theme Soldiers', desc: 'Soldier-farmers hold their land in return for service in the imperial themes.', mods: { armyDef: 0.06, recruitment: 0.05, supplyMult: 0.05 } },
  fjord_shipwrights: { name: 'Fjord Shipwrights', desc: 'Coastal communities build and crew longships through the long northern summer.', mods: { navalCap: 0.08, buildSpeed: 0.05, tradeMult: 0.05 } },
  river_portages: { name: 'River Portages', desc: 'Portages and river towns carry furs, timber and troops between the great rivers.', mods: { tradeMult: 0.07, supplyMult: 0.06, marchSpeed: 0.04 } },
};

export const GS_ESTATE_KEYS = ['nobility', 'clergy', 'merchants', 'guilds', 'peasantry', 'military', 'burghers', 'officials'];
export const GS_ADVISOR_ROLES = [
  { id: 'chancellor', name: 'Chancellor', effect: 'admin', desc: 'Raises administrative efficiency.' },
  { id: 'treasurer', name: 'Treasurer', effect: 'tax', desc: 'Improves tax collection.' },
  { id: 'trade_master', name: 'Master of Trade', effect: 'trade', desc: 'Improves trade income.' },
  { id: 'diplomat', name: 'Chief Diplomat', effect: 'diplo', desc: 'Improves diplomacy and prestige.' },
  { id: 'commander', name: 'Military Commander', effect: 'army', desc: 'Improves army strength in the field.' },
  { id: 'administrator', name: 'Master of Administration', effect: 'build', desc: 'Speeds construction and lowers costs.' },
  { id: 'scholar', name: 'Royal Scholar', effect: 'research', desc: 'Raises research speed.' },
  { id: 'logistician', name: 'Logistics Advisor', effect: 'supply', desc: 'Improves supply limits.' },
];
export const GS_ADVISOR_TRAITS = ['Efficient', 'Honest', 'Ambitious', 'Cautious', 'Learned', 'Loyal', 'Shrewd', 'Practical', 'Proud', 'Patient'];

export const GS_FOCUSES = [
  { id: 'agrarian_reform', name: 'Agrarian Reform', category: 'Economy', days: 120, cost: { influence: 10 }, prereq: [], effects: { mods: { foodMult: 0.08 } }, desc: 'Survey fields, drain marshes and improve tenant rights.' },
  { id: 'market_reform', name: 'Market Reform', category: 'Economy', days: 140, cost: { influence: 15, gold: 100 }, prereq: [], effects: { mods: { tradeMult: 0.1, taxMult: 0.04 } }, desc: 'Standard weights, fairs and tolls strengthen commerce.' },
  { id: 'mining_development', name: 'Mining Development', category: 'Economy', days: 150, cost: { influence: 15, gold: 120 }, prereq: ['agrarian_reform'], effects: { mods: { buildSpeed: 0.06 }, one: { iron: 40, stone: 40 } }, desc: 'Royal mines and skilled smelters open new wealth.' },
  { id: 'centralization', name: 'Centralization', category: 'Politics', days: 150, cost: { influence: 20 }, prereq: [], exclusive: ['regional_privileges'], effects: { mods: { adminMult: 0.1, taxMult: 0.06, stability: -2 } }, desc: 'Appoint governors and reduce the power of local lords.' },
  { id: 'regional_privileges', name: 'Regional Privileges', category: 'Politics', days: 150, cost: { influence: 15 }, prereq: [], exclusive: ['centralization'], effects: { mods: { stability: 4, adminMult: -0.04 } }, desc: 'Confirm local charters and win the loyalty of the provinces.' },
  { id: 'constitutional_development', name: 'Constitutional Development', category: 'Politics', days: 180, cost: { influence: 25, gold: 150 }, prereq: ['regional_privileges'], effects: { mods: { stability: 3, legitimacyPerTurn: 0.05 } }, desc: 'A written charter defines the rights of crown and estates.' },
  { id: 'army_reform', name: 'Army Reform', category: 'Military', days: 140, cost: { influence: 15, gold: 100 }, prereq: [], effects: { mods: { armyAtk: 0.08, orgMult: 0.06 } }, desc: 'Standard drill, pay and weapons for the field army.' },
  { id: 'defensive_development', name: 'Defensive Development', category: 'Military', days: 140, cost: { influence: 10, gold: 80 }, prereq: [], effects: { mods: { armyDef: 0.12, fortMult: 0.15 } }, desc: 'Repair border castles and supply the garrisons.' },
  { id: 'naval_expansion', name: 'Naval Expansion', category: 'Military', days: 160, cost: { influence: 15, gold: 120 }, prereq: [], effects: { mods: { navalCap: 0.3, tradeMult: 0.06 } }, desc: 'New slips, docks and crews extend control of the sea.' },
  { id: 'trade_agreements', name: 'Trade Agreements', category: 'Diplomacy', days: 120, cost: { influence: 15 }, prereq: [], effects: { mods: { tradeMult: 0.08, diploMult: 0.08 } }, desc: 'Send envoys to negotiate better terms with neighbours.' },
  { id: 'foreign_influence', name: 'Foreign Influence', category: 'Diplomacy', days: 160, cost: { influence: 20, gold: 100 }, prereq: ['trade_agreements'], effects: { mods: { diploMult: 0.15, prestigePerTurn: 0.2 } }, desc: 'Marriages, subsidies and envoys win friends abroad.' },
  { id: 'cultural_institutions', name: 'Cultural Institutions', category: 'Culture', days: 140, cost: { influence: 15, gold: 80 }, prereq: [], effects: { mods: { prestigePerTurn: 0.25, stability: 1 } }, desc: 'Patronage of chroniclers, poets and craftsmen.' },
  { id: 'religious_institutions', name: 'Religious Institutions', category: 'Culture', days: 130, cost: { influence: 10 }, prereq: [], effects: { mods: { stability: 2, legitimacyPerTurn: 0.04 } }, desc: 'Endow bishoprics and monasteries to support the realm.' },
  { id: 'scientific_advancement', name: 'Scientific Advancement', category: 'Culture', days: 170, cost: { influence: 20, gold: 120 }, prereq: ['cultural_institutions'], effects: { mods: { researchMult: 0.15 } }, desc: 'Fund translation of ancient learning and new experiments.' },
  { id: 'provincial_government', name: 'Provincial Government', category: 'Administration', days: 130, cost: { influence: 15 }, prereq: [], effects: { mods: { adminMult: 0.08, buildSpeed: 0.08 } }, desc: 'Clear duties for provincial courts and stewards.' },
  { id: 'tax_reform', name: 'Tax Reform', category: 'Administration', days: 160, cost: { influence: 20, gold: 100 }, prereq: ['provincial_government'], effects: { mods: { taxMult: 0.12 } }, desc: 'Assess land and trade fairly and collect more with less waste.' },
  { id: 'legal_standardization', name: 'Legal Standardization', category: 'Administration', days: 170, cost: { influence: 20, gold: 80 }, prereq: ['provincial_government'], effects: { mods: { stability: 2, corruptionDown: 0.06 } }, desc: 'One written law for the whole realm.' },
  { id: 'focus_iberia', name: 'Reconquista Charters', category: 'Military', country: 'iberia', days: 140, cost: { influence: 15 }, prereq: [], effects: { mods: { armyAtk: 0.08, recruitment: 0.08 } }, desc: 'Frontier charters grant privileges to soldier-settlers.' },
  { id: 'focus_francia', name: 'Royal Domain', category: 'Administration', country: 'francia', days: 140, cost: { influence: 15 }, prereq: [], effects: { mods: { adminMult: 0.1, taxMult: 0.08 } }, desc: 'Expand the crown lands and their courts.' },
  { id: 'focus_britannia', name: 'Channel Fleet', category: 'Military', country: 'britannia', days: 140, cost: { influence: 15 }, prereq: [], effects: { mods: { navalCap: 0.3, tradeMult: 0.08 } }, desc: 'A permanent fleet guards the Channel and the wool trade.' },
  { id: 'focus_germania', name: 'Imperial Reforms', category: 'Politics', country: 'germania', days: 150, cost: { influence: 20 }, prereq: [], effects: { mods: { armyAtk: 0.06, legitimacyPerTurn: 0.06 } }, desc: 'Reform the empire to bind the great duchies to the crown.' },
  { id: 'focus_italia', name: 'Maritime Republics', category: 'Economy', country: 'italia', days: 130, cost: { influence: 15 }, prereq: [], effects: { mods: { tradeMult: 0.14, navalCap: 0.15 } }, desc: 'Charter the port cities and their merchant fleets.' },
  { id: 'focus_byzantium', name: 'Imperial Restoration', category: 'Administration', country: 'byzantium', days: 160, cost: { influence: 20, gold: 100 }, prereq: [], effects: { mods: { taxMult: 0.1, stability: 2, legitimacy: 3 } }, desc: 'Restore the old offices and the authority of the emperor.' },
  { id: 'focus_scandinavia', name: 'Northern Fleets', category: 'Military', country: 'scandinavia', days: 140, cost: { influence: 15, gold: 80 }, prereq: [], effects: { mods: { navalCap: 0.25, armyAtk: 0.06 } }, desc: 'Levy ships and warriors from the fjords.' },
  { id: 'focus_rus', name: 'River Principalities', category: 'Economy', country: 'rus', days: 140, cost: { influence: 15 }, prereq: [], effects: { mods: { tradeMult: 0.1, supplyMult: 0.08 } }, desc: 'Bind the river towns with common tolls and warehouses.' },
  { id: 'focus_iberia_2', name: 'Reconquista Hosts', category: 'Military', country: 'iberia', days: 160, cost: { influence: 20, gold: 80 }, prereq: ['focus_iberia'], effects: { mods: { armyAtk: 0.08, armyDef: 0.06, prestigePerTurn: 0.1 } }, desc: 'The frontier brotherhoods become a permanent royal army.' },
  { id: 'focus_francia_2', name: 'Estates General', category: 'Politics', country: 'francia', days: 170, cost: { influence: 20 }, prereq: ['focus_francia'], effects: { mods: { stability: 3, taxMult: 0.08, adminMult: 0.06 } }, desc: 'A regular assembly of clergy, nobles and towns grants steady taxes.' },
  { id: 'focus_britannia_2', name: 'Wool Staple', category: 'Economy', country: 'britannia', days: 150, cost: { influence: 20, gold: 60 }, prereq: ['focus_britannia'], effects: { mods: { tradeMult: 0.12, taxMult: 0.06 }, one: { gold: 120 } }, desc: 'A royal staple port controls the wool trade and fills the treasury.' },
  { id: 'focus_germania_2', name: 'Imperial Diet', category: 'Politics', country: 'germania', days: 180, cost: { influence: 25 }, prereq: ['focus_germania'], effects: { mods: { stability: 3, legitimacyPerTurn: 0.08, diploMult: 0.08 } }, desc: 'The Electors and cities agree on common peace and taxes.' },
  { id: 'focus_italia_2', name: 'Banking Houses', category: 'Economy', country: 'italia', days: 160, cost: { influence: 20 }, prereq: ['focus_italia'], effects: { mods: { tradeMult: 0.12, taxMult: 0.08 }, one: { gold: 150 } }, desc: 'Great banking families lend to crowns and share their profits.' },
  { id: 'focus_byzantium_2', name: 'Themata Reforms', category: 'Administration', country: 'byzantium', days: 180, cost: { influence: 20, gold: 100 }, prereq: ['focus_byzantium'], effects: { mods: { taxMult: 0.1, armyDef: 0.08, supplyMult: 0.08 } }, desc: 'Soldier-farmers hold their land in return for service and taxes.' },
  { id: 'focus_scandinavia_2', name: 'Baltic Trade', category: 'Economy', country: 'scandinavia', days: 150, cost: { influence: 15, gold: 60 }, prereq: ['focus_scandinavia'], effects: { mods: { tradeMult: 0.1, navalCap: 0.2, armyAtk: 0.05 } }, desc: 'Norse and Novgorod merchants meet under the protection of the fleet.' },
  { id: 'focus_rus_2', name: 'Charters of the Towns', category: 'Administration', country: 'rus', days: 160, cost: { influence: 20 }, prereq: ['focus_rus'], effects: { mods: { adminMult: 0.08, stability: 2, taxMult: 0.08 } }, desc: 'Town charters and princely stewards bring order to the river lands.' },
  { id: 'industrial_workshops', name: 'Industrial Workshops', category: 'Economy', days: 170, cost: { influence: 20, gold: 120 }, prereq: ['market_reform'], effects: { mods: { buildSpeed: 0.08, tradeMult: 0.08 }, one: { iron: 30, tools: 20 } }, desc: 'Water mills, fulling sheds and foundries work for the royal market.' },
  { id: 'professional_bureaucracy', name: 'Professional Bureaucracy', category: 'Administration', days: 170, cost: { influence: 20, gold: 100 }, prereq: ['provincial_government'], effects: { mods: { adminMult: 0.1, taxMult: 0.06, corruptionDown: 0.04 } }, desc: 'Salaried clerks and regular audits replace local favour.' },
  { id: 'general_staff', name: 'General Staff', category: 'Military', days: 170, cost: { influence: 20, gold: 100 }, prereq: ['army_reform'], effects: { mods: { orgMult: 0.1, armyAtk: 0.06, armyDef: 0.04 } }, desc: 'A small staff plans marches, supply and sieges in advance.' },
  { id: 'public_schools', name: 'Public Schools', category: 'Culture', days: 170, cost: { influence: 20, gold: 120 }, prereq: ['cultural_institutions'], effects: { mods: { researchMult: 0.1, popGrowth: 0.0004 } }, desc: 'Towns and parishes open schools for townspeople and clerks.' },
];
export const GS_FOCUS_BY_ID = Object.fromEntries(GS_FOCUSES.map(f => [f.id, f]));

export const GS_DECISIONS = [
  { id: 'royal_council', name: 'Establish a Royal Council', desc: 'Gather the great officers to advise the crown.', cost: { gold: 120, influence: 10 }, req: {}, effects: { mods: { adminMult: 0.08 }, stability: 2 }, cooldownDays: 365 },
  { id: 'reform_taxation', name: 'Reform Taxation', desc: 'Send assessors to record land and trade.', cost: { gold: 150, influence: 15 }, req: { admin: 50 }, effects: { mods: { taxMult: 0.08 }, legitimacy: -2 }, cooldownDays: 365 },
  { id: 'grant_privileges', name: 'Grant Regional Privileges', desc: 'Confirm local courts and customs.', cost: { influence: 15 }, req: {}, effects: { stability: 4, legitimacy: 1 }, cooldownDays: 300 },
  { id: 'royal_marriage_festival', name: 'Hold a Royal Wedding', desc: 'A grand celebration binds the dynasty to its people.', cost: { gold: 200 }, req: { prestige: 10 }, effects: { stability: 3, legitimacy: 4, prestige: 4 }, cooldownDays: 400 },
  { id: 'protect_guilds', name: 'Protect the Guilds', desc: 'Confirm guild privileges and settle disputes.', cost: { gold: 60, influence: 10 }, req: {}, effects: { stability: 2, estate: { guilds: 10, merchants: -3 } }, cooldownDays: 300 },
  { id: 'expand_education', name: 'Expand Education', desc: 'Endow schools and pay their masters.', cost: { gold: 150, influence: 10 }, req: { stability: 40 }, effects: { mods: { researchMult: 0.06 }, estate: { clergy: 4, guilds: 4 } }, cooldownDays: 365 },
  { id: 'settle_frontier', name: 'Settle the Frontier', desc: 'Offer land and tax relief to new settlers.', cost: { gold: 150, timber: 60 }, req: {}, effects: { mods: { foodMult: 0.04 }, population: 6000 }, cooldownDays: 400 },
  { id: 'mint_debased_coin', name: 'Mint Debased Coin', desc: 'Fill the treasury today; merchants will remember tomorrow.', cost: { influence: 10 }, req: { goldLt: 100 }, effects: { gold: 250, stability: -3, legitimacy: -2, estate: { merchants: -8 } }, cooldownDays: 240 },
  { id: 'amnesty', name: 'Proclaim Amnesty', desc: 'Release prisoners and calm unrest.', cost: { gold: 80 }, req: { stabilityLt: 55 }, effects: { stability: 5, legitimacy: 1, estate: { peasantry: 6 } }, cooldownDays: 240 },
  { id: 'patronize_chroniclers', name: 'Patronize Chroniclers', desc: 'Record the deeds of the dynasty for posterity.', cost: { gold: 100 }, req: {}, effects: { prestige: 6, legitimacy: 2, stability: 1 }, cooldownDays: 365 },
  { id: 'convene_estates', name: 'Convene the Estates', desc: 'Summon nobles, clergy, towns and peasants to hear their grievances.', cost: { gold: 60 }, req: {}, effects: { stability: 3, legitimacy: 2, estate: { nobility: 4, clergy: 3, burghers: 4, officials: 5, peasantry: 3 } }, cooldownDays: 240 },
  { id: 'war_taxes', name: 'Levy War Taxes', desc: 'Extraordinary dues pay for the campaign, at a price in goodwill.', cost: { influence: 10 }, req: { atWar: true }, effects: { gold: 180, stability: -3, warExhaustion: -3, estate: { peasantry: -8, burghers: -5, military: 5 } }, cooldownDays: 180 },
  { id: 'raise_tariffs', name: 'Raise Customs Duties', desc: 'Higher tolls fill the treasury today; merchants and neighbours complain.', cost: { influence: 8 }, req: {}, effects: { gold: 90, estate: { merchants: -5, guilds: 4, officials: 3 }, mods: { tradeMult: -0.03 } }, cooldownDays: 300 },
  // 2.3.0: one national decision per realm, tied to its identity and available only to that realm.
  { id: 'iberia_frontier_ordinance', country: 'iberia', category: 'National decision', name: 'Ordinance of the Frontier', desc: 'Settle soldier-farmers on the border with charters, pay and local courts.', cost: { gold: 120, influence: 10 }, req: { prestige: 12 }, effects: { mods: { armyAtk: 0.05, recruitment: 0.06 }, stability: 2, estate: { nobility: 4, peasantry: 3 }, population: 3000 }, cooldownDays: 540 },
  { id: 'francia_estates_general', country: 'francia', category: 'National decision', name: 'Convene the Estates General', desc: 'Summon clergy, nobles and towns to grant steady taxes and confirm the crown.', cost: { gold: 140, influence: 12 }, req: { admin: 50 }, effects: { mods: { adminMult: 0.06, taxMult: 0.05 }, stability: 2, estate: { burghers: 5, clergy: 4, nobility: 3 } }, cooldownDays: 540 },
  { id: 'britannia_wool_staple', country: 'britannia', category: 'National decision', name: 'Charter the Wool Staple', desc: 'Gather the wool export at one chartered port under royal tolls.', cost: { gold: 100, influence: 10 }, req: {}, effects: { mods: { tradeMult: 0.08, taxMult: 0.04 }, estate: { merchants: 6, guilds: 3 } }, cooldownDays: 540 },
  { id: 'germania_imperial_diet', country: 'germania', category: 'National decision', name: 'Confirm the Imperial Diet', desc: 'Bind the princes, prelates and free cities by a common peace and a common court.', cost: { gold: 120, influence: 14 }, req: { prestige: 15 }, effects: { mods: { diploMult: 0.05, adminMult: 0.05 }, stability: 3, legitimacy: 2, estate: { nobility: 4, officials: 4, burghers: 3 } }, cooldownDays: 540 },
  { id: 'italia_bank_charter', country: 'italia', category: 'National decision', name: 'Charter the Banking Houses', desc: 'Recognise the great banks and let their credit carry the republics.', cost: { gold: 120, influence: 12 }, req: {}, effects: { mods: { tradeMult: 0.08, interestDown: 0.08 }, estate: { merchants: 6, burghers: 4 } }, cooldownDays: 540 },
  { id: 'byzantium_themata', country: 'byzantium', category: 'National decision', name: 'Restore the Themata', desc: 'Settle soldiers on state land in return for service, drill and frontier duty.', cost: { gold: 150, influence: 12 }, req: { prestige: 15 }, effects: { mods: { armyDef: 0.06, supplyMult: 0.06, taxMult: 0.03 }, estate: { military: 5, peasantry: 4 } }, cooldownDays: 540 },
  { id: 'scandinavia_leidang', country: 'scandinavia', category: 'National decision', name: 'Proclaim the Leidang', desc: 'Call the coastal districts to maintain war boats and crews for the realm.', cost: { gold: 80, influence: 10 }, req: {}, effects: { mods: { recruitment: 0.07, navalCap: 0.1, armyAtk: 0.03 }, estate: { military: 5, peasantry: 2 } }, cooldownDays: 540 },
  { id: 'rus_town_charters', country: 'rus', category: 'National decision', name: 'Charter the River Towns', desc: 'Grant the river towns courts and tolls in return for taxes and river service.', cost: { gold: 100, influence: 10 }, req: {}, effects: { mods: { tradeMult: 0.07, adminMult: 0.05 }, stability: 2, estate: { merchants: 5, burghers: 4 } }, cooldownDays: 540 },
];
export const GS_DECISION_BY_ID = Object.fromEntries(GS_DECISIONS.map(d => [d.id, d]));

export const GS_EVENTS = [
  { id: 'good_harvest', category: 'Agricultural', title: 'A Bountiful Harvest', desc: 'Warm rain and long sun have filled the barns across the realm.', trigger: 'food_surplus', weight: 10, cooldownDays: 180, choices: [
    { text: 'Store the surplus against hard years.', effects: { food: 140, stability: 1 } },
    { text: 'Sell the surplus at the fairs.', effects: { gold: 110, estate: { merchants: 5, peasantry: 2 } } },
  ] },
  { id: 'failed_harvest', category: 'Agricultural', title: 'Harvest Failure', desc: 'Cold rains have ruined the grain before it ripened.', trigger: 'food_low', weight: 14, cooldownDays: 200, choices: [
    { text: 'Open the royal granaries.', effects: { food: 60, gold: -80, stability: 2, estate: { peasantry: 8 } } },
    { text: 'Let the estates carry the loss.', effects: { stability: -4, legitimacy: -2, estate: { peasantry: -10, nobility: 2 } } },
  ] },
  { id: 'noble_demand', category: 'Political', title: 'A Powerful Noble Demands Autonomy', desc: 'A great lord claims ancient rights over his lands and courts.', trigger: 'stability_mid', weight: 9, cooldownDays: 240, choices: [
    { text: 'Confirm his privileges.', effects: { stability: 2, legitimacy: -2, estate: { nobility: 10 } } },
    { text: 'Refuse and summon him to court.', effects: { stability: -2, legitimacy: 3, estate: { nobility: -12, peasantry: 3 } } },
  ] },
  { id: 'new_guild', category: 'Economic', title: 'A New Merchant Guild', desc: 'Leading traders ask for a charter and a hall in the capital.', trigger: 'none', weight: 8, cooldownDays: 240, choices: [
    { text: 'Grant the charter.', effects: { gold: 40, estate: { merchants: 8, guilds: -4 }, mods: { tradeMult: 0.04 } } },
    { text: 'Keep trade under crown control.', effects: { gold: 90, estate: { merchants: -8, guilds: 4 } } },
  ] },
  { id: 'provincial_rebellion', category: 'Political', title: 'Provincial Unrest', desc: 'Hard taxes and distant officials have provoked angry crowds in the provinces.', trigger: 'stability_low', weight: 12, cooldownDays: 200, choices: [
    { text: 'Send troops and restore order.', effects: { gold: -80, stability: 3, legitimacy: -1, estate: { peasantry: -6 } } },
    { text: 'Negotiate and lower the demands.', effects: { gold: -40, stability: 4, estate: { peasantry: 8, nobility: -3 } } },
  ] },
  { id: 'trade_crisis', category: 'Economic', title: 'A Trade Crisis', desc: 'A foreign war and storms at sea have disrupted the merchant routes.', trigger: 'trade_boom', weight: 7, cooldownDays: 220, choices: [
    { text: 'Subsidise the merchant houses.', effects: { gold: -100, estate: { merchants: 8 }, stability: 1 } },
    { text: 'Let the market find its own balance.', effects: { gold: 40, stability: -2, estate: { merchants: -8, guilds: 3 } } },
  ] },
  { id: 'diplomatic_incident', category: 'Diplomatic', title: 'A Diplomatic Incident', desc: 'A border dispute with a neighbouring realm has turned violent.', trigger: 'none', weight: 8, cooldownDays: 260, choices: [
    { text: 'Offer compensation and apologies.', effects: { gold: -70, prestige: -2, relationAll: 5 } },
    { text: 'Stand firm and demand satisfaction.', effects: { prestige: 4, legitimacy: 2, relationAll: -6 } },
  ] },
  { id: 'cultural_renaissance', category: 'Cultural', title: 'A Cultural Renaissance', desc: 'Scholars, painters and builders bring new fame to the court.', trigger: 'prestige_high', weight: 7, cooldownDays: 300, choices: [
    { text: 'Found a royal library.', effects: { gold: -100, prestige: 6, mods: { researchMult: 0.05 }, stability: 1 } },
    { text: 'Hold a grand festival.', effects: { gold: -60, prestige: 4, stability: 3 } },
  ] },
  { id: 'royal_succession', category: 'Dynastic', title: 'A Question of Succession', desc: 'The heir’s right is questioned by a rival branch of the dynasty.', trigger: 'always', weight: 5, cooldownDays: 500, choices: [
    { text: 'Confirm the heir and bind the rivals with offices.', effects: { gold: -80, stability: 2, legitimacy: 2, estate: { nobility: 4 } } },
    { text: 'Let the estates decide.', effects: { legitimacy: -2, stability: 1, estate: { nobility: 8, peasantry: 2 } } },
  ] },
  { id: 'plague', category: 'Natural Disaster', title: 'Fever in the Towns', desc: 'A sickness spreads through crowded streets and markets.', trigger: 'none', weight: 5, cooldownDays: 400, choices: [
    { text: 'Close the gates and fund the hospitals.', effects: { gold: -120, population: -3000, stability: 1 } },
    { text: 'Trust prayer and keep the markets open.', effects: { population: -7000, stability: -3, estate: { clergy: 4, peasantry: -6 } } },
  ] },
  { id: 'new_discovery', category: 'Technological', title: 'A Curious Discovery', desc: 'A workshop has built a machine that saves labour and sparks debate.', trigger: 'always', weight: 6, cooldownDays: 280, choices: [
    { text: 'Reward the inventor and share the design.', effects: { gold: -50, prestige: 2, mods: { researchMult: 0.04, buildSpeed: 0.03 } } },
    { text: 'Keep the device a crown secret.', effects: { prestige: 3, gold: 30 } },
  ] },
  { id: 'war_weariness', category: 'Military', title: 'War Weariness', desc: 'Years of campaigning have drained the villages and filled the churches with widows.', trigger: 'war_exhaustion', weight: 10, cooldownDays: 180, choices: [
    { text: 'Promise the estates a council and pay the veterans.', effects: { gold: -100, stability: 2, legitimacy: -1 } },
    { text: 'Levy new taxes to finish the war.', effects: { gold: 100, stability: -4, estate: { peasantry: -8, military: 4 } } },
  ] },
  { id: 'disease_outbreak', category: 'Natural Disaster', title: 'Fever in the Crowded Towns', desc: 'Crowded streets and poor water have brought a deadly fever to the towns.', trigger: 'urban_disease', weight: 8, cooldownDays: 320, choices: [
    { text: 'Fund the hospitals and close the worst lanes.', effects: { gold: -90, population: -2000, stability: 1, estate: { officials: 3, burghers: 4, clergy: 3 } } },
    { text: 'Keep the markets open and trust prayer.', effects: { gold: -30, population: -5500, stability: -2, estate: { merchants: -6, clergy: 4, burghers: -4 } } },
  ] },
  { id: 'migration_wave', category: 'Demographic', title: 'Waves of Settlers', desc: 'Crowded villages and border wars send families looking for land and work.', trigger: 'migration_pressure', weight: 7, cooldownDays: 300, choices: [
    { text: 'Welcome the settlers and grant them land.', effects: { population: 4200, food: -30, estate: { burghers: 4, peasantry: 6, officials: 3 } } },
    { text: 'Close the borders and protect local custom.', effects: { stability: 1, estate: { peasantry: 4, guilds: 3, clergy: 3 } } },
  ] },
  { id: 'dynastic_marriage', category: 'Dynastic', title: 'A Marriage Alliance Proposed', desc: 'An old neighbouring house offers a marriage that would bind the dynasties together.', trigger: 'dynasty_age', weight: 6, cooldownDays: 400, choices: [
    { text: 'Arrange the marriage and send a dowry.', effects: { gold: -60, prestige: 4, legitimacy: 3, relationAll: 3 } },
    { text: 'Keep the bloodline close and marry at home.', effects: { stability: 1, legitimacy: 1, estate: { nobility: 5, clergy: 3 } } },
  ] },
  { id: 'military_discontent', category: 'Military', title: 'Discontent in the Garrisons', desc: 'Unpaid officers and weary soldiers speak openly of their grievances.', trigger: 'military_unrest', weight: 9, cooldownDays: 220, choices: [
    { text: 'Pay the arrears and confirm the veterans’ privileges.', effects: { gold: -110, stability: 1, estate: { military: 12, officials: 2 } } },
    { text: 'Purge the ringleaders and tighten discipline.', effects: { stability: -2, legitimacy: 1, estate: { military: -14, nobility: -4 } } },
  ] },
  { id: 'trade_dispute', category: 'Economic', title: 'A Dispute over Tolls', desc: 'Foreign merchants and local guilds clash over tolls and market rights.', trigger: 'trade_boom', weight: 7, cooldownDays: 240, choices: [
    { text: 'Impose higher customs duties.', effects: { gold: 70, relationAll: -3, estate: { merchants: -6, guilds: 4, officials: 3 } } },
    { text: 'Arbitrate a fair settlement.', effects: { prestige: 2, relationAll: 4, estate: { merchants: 5, burghers: 3 } } },
  ] },
  { id: 'recession_panic', category: 'Economic', title: 'Panic in the Markets', desc: 'Falling orders and anxious creditors have spread fear through the towns as the realm enters recession.', trigger: 'recession', weight: 12, cooldownDays: 240, choices: [
    { text: 'Guarantee credit and fund public works.', effects: { gold: -120, stability: 2, estate: { merchants: 8, burghers: 5, guilds: 4, officials: 2 }, mods: { buildSpeed: 0.05 } } },
    { text: 'Cut spending and let the market correct itself.', effects: { gold: 50, stability: -3, estate: { merchants: -8, peasantry: -5, guilds: -3 }, mods: { tradeMult: -0.03 } } },
  ] },
  { id: 'industrial_boom', category: 'Economic', title: 'The Workshops Hum', desc: 'Mills, forges and mines work through the night as the economic boom fills every order book.', trigger: 'economic_boom', weight: 9, cooldownDays: 300, choices: [
    { text: 'Charter new companies and share the profits.', effects: { gold: 80, prestige: 2, estate: { merchants: 8, guilds: 6, burghers: 4 }, mods: { production: 0.03 } } },
    { text: 'Let the guilds manage the expansion themselves.', effects: { stability: 2, estate: { guilds: 9, merchants: 2, peasantry: 2 }, mods: { tradeMult: 0.03 } } },
  ] },
  { id: 'infrastructure_failure', category: 'Infrastructure', title: 'A Bridge Gives Way', desc: 'Neglected roads and old crossings have failed under heavy traffic in a crowded province, cutting off markets and farms.', trigger: 'infrastructure_strain', weight: 9, cooldownDays: 260, choices: [
    { text: 'Fund engineers and rebuild at once.', effects: { gold: -80, stability: 1, estate: { burghers: 4, guilds: 4, officials: 4 }, mods: { buildSpeed: 0.03 } } },
    { text: 'Leave repairs to the local lords.', effects: { gold: -25, stability: -3, population: -800, estate: { peasantry: -5, nobility: 3 } } },
  ] },
  { id: 'border_dispute', category: 'Diplomatic', title: 'Shots on the Border', desc: 'Rival claims and a restless frontier have turned a local quarrel into a border dispute with a rival realm.', trigger: 'border_tension', weight: 9, cooldownDays: 260, choices: [
    { text: 'Stand firm and demand full satisfaction.', effects: { prestige: 4, legitimacy: 2, relationAll: -5, estate: { military: 7, nobility: 4 } } },
    { text: 'Submit the dispute to neutral arbiters.', effects: { gold: -50, prestige: -1, relationAll: 4, estate: { merchants: 4, burghers: 4, officials: 3 } } },
  ] },
  { id: 'grand_conference', category: 'Diplomatic', title: 'A Grand Conference of Realms', desc: 'With tension high across the continent, envoys propose a grand conference to settle borders, trade and peace.', trigger: 'high_tension', weight: 8, cooldownDays: 400, choices: [
    { text: 'Host the conference in your capital.', effects: { gold: -90, prestige: 7, influence: 8, relationAll: 5, estate: { merchants: 5, officials: 4, nobility: 3 } } },
    { text: 'Send only a modest embassy.', effects: { gold: -20, prestige: 2, relationAll: 2, estate: { officials: 3 } } },
  ] },
  { id: 'scientific_society', category: 'Technological', title: 'A Society of Natural Philosophers', desc: 'Teachers, physicians and instrument makers ask to meet under a royal charter to share experiments and journals.', trigger: 'always', weight: 5, cooldownDays: 420, choices: [
    { text: 'Charter the society and fund its journal.', effects: { gold: -90, prestige: 3, mods: { researchMult: 0.05 }, estate: { burghers: 5, clergy: -2, officials: 3 } } },
    { text: 'Let the scholars meet privately with a small gift.', effects: { gold: -25, prestige: 1, estate: { burghers: 2, officials: 2 } } },
  ] },
  { id: 'factory_opening', category: 'Economic', title: 'Smoke over the Valley', desc: 'A new manufactory with water frames and coal fires opens outside the walls, drawing workers from the fields.', trigger: 'economic_boom', weight: 7, cooldownDays: 360, choices: [
    { text: 'Grant a charter, a road and tax relief.', effects: { gold: -70, mods: { production: 0.04, tradeMult: 0.03 }, estate: { merchants: 7, guilds: -5, burghers: 4 } } },
    { text: 'Let the guilds inspect the machinery and set rules.', effects: { gold: 30, stability: 1, estate: { guilds: 7, merchants: -3 } } },
  ] },
  { id: 'industrial_unrest', category: 'Industrial', title: 'Strike in the Mills', desc: 'Long hours, low pay and cold hearths have brought mill hands and miners together to demand a wage and safer works.', trigger: 'urban_crowding', weight: 10, cooldownDays: 300, choices: [
    { text: 'Meet the workers and pass a factory regulation.', effects: { gold: -80, stability: 3, unrest: -3, estate: { burghers: 6, peasantry: 4, merchants: -4, guilds: -2 } } },
    { text: 'Send the guard and protect the mill owners.', effects: { gold: -20, stability: -2, unrest: 4, estate: { merchants: 6, military: 4, burghers: -8, peasantry: -4 } } },
  ] },
  { id: 'regional_awakening', category: 'Cultural', title: 'A Tongue Awakens', desc: 'Writers and local notables in a border province have begun to print its old language and demand courts and schools in it.', trigger: 'cultural_tension_high', weight: 9, cooldownDays: 400, choices: [
    { text: 'Recognise the language in courts and schools.', effects: { gold: -60, stability: 2, legitimacy: 1, estate: { burghers: 4, officials: 3, peasantry: 4, nobility: -3 }, mods: { cultureInfluence: 0.04 } } },
    { text: 'Insist on one common tongue and one law.', effects: { stability: -2, legitimacy: 2, estate: { officials: 5, military: 3, burghers: -4, peasantry: -3 } } },
  ] },
  { id: 'charter_demands', category: 'Political', title: 'A Demand for a Charter', desc: 'Town deputies and reform-minded nobles present a draft charter for a permanent assembly and consent to new taxes.', trigger: 'crisis_tension', weight: 10, cooldownDays: 360, choices: [
    { text: 'Receive the deputies and promise a charter.', effects: { gold: -60, stability: 3, legitimacy: -1, estate: { burghers: 7, merchants: 4, peasantry: 3, nobility: -4, officials: 2 }, mods: { stability: 1 } } },
    { text: 'Dismiss the deputies and rule by old right.', effects: { stability: -3, unrest: 4, legitimacy: 1, estate: { nobility: 4, military: 3, burghers: -8, merchants: -3 } } },
  ] },
  { id: 'railway_inauguration', category: 'Infrastructure', title: 'The First Railway Opens', desc: 'A line of iron road now links a coal field with a market town. Crowds gather as the first engine steams into the station.', trigger: 'trade_boom', weight: 6, cooldownDays: 500, choices: [
    { text: 'Celebrate the opening and plan a royal network.', effects: { gold: -100, prestige: 5, mods: { tradeMult: 0.04, buildSpeed: 0.04 }, estate: { merchants: 6, burghers: 5, guilds: -3 } } },
    { text: 'Sell shares to repay the crown’s costs.', effects: { gold: 70, prestige: 1, estate: { merchants: 6, guilds: -1 } } },
  ] },
  { id: 'great_frost', category: 'Natural Disaster', title: 'The Great Frost', desc: 'Rivers freeze from bank to bank and snow lies over the fields for months. Villages run short of fuel and bread.', trigger: 'food_low', weight: 10, cooldownDays: 330, choices: [
    { text: 'Open granaries and buy foreign grain.', effects: { gold: -100, food: 80, stability: 2, estate: { peasantry: 7, burghers: 3 } } },
    { text: 'Trust the lords and abbeys to relieve their own.', effects: { population: -1800, stability: -3, estate: { peasantry: -6, nobility: 2, clergy: 2 } } },
  ] },
  { id: 'royal_marriage_court', category: 'Dynastic', title: 'A Foreign Marriage', desc: 'A neighbouring dynasty offers a marriage that would bring a dowry, a claim and a friend at court.', trigger: 'dynasty_age', weight: 7, cooldownDays: 480, choices: [
    { text: 'Conclude the marriage and record the claim.', effects: { gold: 60, prestige: 4, legitimacy: 2, relationAll: 2, estate: { nobility: 6, clergy: 2 } } },
    { text: 'Marry within the realm instead.', effects: { gold: -30, stability: 2, legitimacy: 1, estate: { nobility: 2, peasantry: 2 } } },
  ] },
];
export const GS_EVENT_BY_ID = Object.fromEntries(GS_EVENTS.map(e => [e.id, e]));

// Event chains: each chain has numbered stages. A stage becomes possible only through real state conditions
// (crisis, long peace, succession, trade hub, lost war, great work, vassal liberty, crowded city).
// Stage 0 is the opening event; after a choice is resolved the next stage unlocks. Triggers are evaluated in politics.js.
export const GS_CHAIN_EVENTS = [
  // 1. Economic crisis -> reform demands -> charter or crackdown
  { id: 'chain_reform_petitions', chain: 'reform_demands', stage: 0, category: 'Political', trigger: 'reform_crisis', weight: 16, cooldownDays: 300,
    title: 'Petitions of the Estates', desc: 'Hard times have brought guilds, clergy and peasants to the palace with demands for reform.',
    choices: [
      { text: 'Negotiate a reform programme with the estates.', effects: { gold: -70, stability: 4, legitimacy: 2, estate: { peasantry: 6, burghers: 5, merchants: 3, officials: 3, nobility: -2 } } },
      { text: 'Refuse the demands and uphold the old order.', effects: { stability: -4, unrest: 5, estate: { nobility: 4, clergy: 3, peasantry: -8, burghers: -5 } } },
    ] },
  { id: 'chain_reform_charter', chain: 'reform_demands', stage: 1, category: 'Political', trigger: 'reform_movement', weight: 14, cooldownDays: 240,
    title: 'A Reform Movement Spreads', desc: 'The towns and estates have organised leagues that demand a voice in law and taxes.',
    choices: [
      { text: 'Grant a charter of estates and towns.', effects: { influence: -8, stability: 5, legitimacy: 2, estate: { burghers: 8, merchants: 5, peasantry: 5, nobility: -4 }, tempMods: { days: 1825, mods: { taxMult: 0.03, stability: 1 }   } } },
      { text: 'Dissolve the leagues and arrest their leaders.', effects: { gold: -60, stability: -3, unrest: 3, estate: { burghers: -10, peasantry: -6, military: 4, nobility: 4 } } },
    ] },

  // 2. Long peace -> years of plenty -> golden age
  { id: 'chain_years_of_plenty', chain: 'peace_dividend', stage: 0, category: 'Economic', trigger: 'long_peace', weight: 12, cooldownDays: 500,
    title: 'Years of Plenty', desc: 'Years without war have filled the granaries and the fairs. The towns ask how the peace should be spent.',
    choices: [
      { text: 'Charter fairs, roads and new markets.', effects: { gold: -80, prestige: 2, estate: { merchants: 6, burghers: 5, guilds: 4 }, tempMods: { days: 1825, mods: { tradeMult: 0.06, buildSpeed: 0.04 }   } } },
      { text: 'Lower dues and let the people prosper.', effects: { gold: -30, stability: 3, estate: { peasantry: 7, merchants: 3 }, tempMods: { days: 1825, mods: { popGrowth: 0.004 }   } } },
    ] },
  { id: 'chain_golden_age', chain: 'peace_dividend', stage: 1, category: 'Economic', trigger: 'peace_high', weight: 12, cooldownDays: 500,
    title: 'A Golden Age of Trade', desc: 'A decade of peace has made the realm a crossroads of merchants and scholars. The cities ask for fuller charters.',
    choices: [
      { text: 'Endow the cities and their companies.', effects: { gold: -120, prestige: 4, estate: { merchants: 8, burghers: 6, guilds: 3 }, tempMods: { days: 3650, mods: { tradeMult: 0.05, researchMult: 0.03 }   } } },
      { text: 'Keep the peace without new privileges.', effects: { stability: 2, legitimacy: 1, estate: { nobility: 4, peasantry: 3 } } },
    ] },

  // 3. Throne change -> new crown -> rival court
  { id: 'chain_new_crown', chain: 'succession_crisis', stage: 0, category: 'Dynastic', trigger: 'recent_succession', weight: 18, cooldownDays: 365,
    title: 'The New Crown', desc: 'A new ruler has taken the throne. The great houses watch closely to see how the succession will be secured.',
    choices: [
      { text: 'Summon the estates and confirm the succession.', effects: { gold: -60, stability: 3, legitimacy: 4, estate: { nobility: 5, clergy: 4, burghers: 3 } } },
      { text: 'Assert the crown’s right without delay.', effects: { prestige: 3, legitimacy: 1, stability: -2, estate: { nobility: -6, military: 4 } } },
    ] },
  { id: 'chain_rival_court', chain: 'succession_crisis', stage: 1, category: 'Dynastic', trigger: 'succession_feud', weight: 15, cooldownDays: 300,
    title: 'A Rival Court', desc: 'A rival branch of the dynasty has gathered malcontents and foreign envoys at a separate court.',
    choices: [
      { text: 'Compromise and grant the rivals offices.', effects: { gold: -50, stability: 3, legitimacy: 2, estate: { nobility: 7, burghers: -2 } } },
      { text: 'Confront the rival court and seize its lands.', effects: { legitimacy: 2, stability: -4, estate: { nobility: -10, military: 5 }, tempMods: { days: 730, mods: { armyDef: 0.03 }   } } },
    ] },

  // 4. Successful trade hub -> merchant charter -> great exchange
  { id: 'chain_merchant_charter', chain: 'trade_charter_city', stage: 0, category: 'Economic', trigger: 'trade_hub', provinceContext: 'trade_hub', weight: 15, cooldownDays: 420,
    title: 'A Merchant Charter in {province}', desc: 'Merchants of {province} have prospered from trade and ask for a charter to govern their market, weigh goods and keep a hall.',
    choices: [
      { text: 'Grant the charter and endow the exchange.', effects: { gold: -70, estate: { merchants: 6, burghers: 4, guilds: -2 } }, provinceBoost: { economy: 0.08, urbanShare: 0.02, localMods: { tradeMult: 0.03 }  } },
      { text: 'Tax the foreign merchants and keep the market under crown officers.', effects: { gold: 60, stability: 1, estate: { merchants: -4, officials: 4 } } },
    ] },
  { id: 'chain_great_exchange', chain: 'trade_charter_city', stage: 1, category: 'Economic', trigger: 'trade_hub_high', provinceContext: 'trade_hub', weight: 14, cooldownDays: 420,
    title: '{province} Becomes a Great Exchange', desc: 'The market of {province} now draws ships and caravans from across the continent. Its citizens ask for a permanent charter of rights.',
    choices: [
      { text: 'Confirm the city’s charter and its privileges.', effects: { prestige: 3, stability: 1, estate: { merchants: 8, burghers: 7, guilds: 3, nobility: -3 } }, provinceBoost: { economy: 0.1, localMods: { tradeMult: 0.04, taxMult: 0.02 }  } },
      { text: 'Keep the city under direct royal rule.', effects: { gold: 50, legitimacy: 2, estate: { officials: 4, nobility: 3, burghers: -5, merchants: -4 } } },
    ] },

  // 5. Lost war -> inquiry -> reform league
  { id: 'chain_after_defeat', chain: 'lost_war_reform', stage: 0, category: 'Military', trigger: 'recent_defeat', weight: 18, cooldownDays: 365,
    title: 'After the Defeat', desc: 'The late war ended badly. Veterans, towns and estates demand an inquiry into the conduct of the war.',
    choices: [
      { text: 'Reform the army and open the officers’ rolls.', effects: { gold: -80, prestige: -1, stability: 2, estate: { burghers: 4, military: -3, officials: 3 }, tempMods: { days: 1825, mods: { armyDef: 0.05, armyEquip: 0.05 }   } } },
      { text: 'Blame the commanders and quiet the talk.', effects: { stability: -2, legitimacy: 1, estate: { military: -8, nobility: 3 } } },
    ] },
  { id: 'chain_reform_league', chain: 'lost_war_reform', stage: 1, category: 'Political', trigger: 'defeat_unrest', weight: 15, cooldownDays: 300,
    title: 'The Reform League', desc: 'The defeat still weighs on the realm. A league of towns and disgruntled officers demands a permanent council of war and finance.',
    choices: [
      { text: 'Create a council of war and finance.', effects: { influence: -8, stability: 4, estate: { burghers: 5, military: 4, officials: 4, nobility: -4 }, tempMods: { days: 3650, mods: { adminMult: 0.04, armyDef: 0.03 }   } } },
      { text: 'Dissolve the league.', effects: { stability: -4, estate: { burghers: -8, military: -6, peasantry: -3, nobility: 4 } } },
    ] },

  // 6. Great work -> regional change -> new regional centre
  { id: 'chain_new_work', chain: 'great_work_region', stage: 0, category: 'Economic', trigger: 'project_done', provinceContext: 'great_work', weight: 20, cooldownDays: 600,
    title: 'A Great Work Changes {province}', desc: 'The new {project} is complete. Traders, craftsmen and settlers already gather near {province}, and the region is changing.',
    choices: [
      { text: 'Help the towns and settlers to settle.', effects: { gold: -50, stability: 2, estate: { burghers: 4, merchants: 4, peasantry: 4 } }, provinceBoost: { development: 1, economy: 0.06  } },
      { text: 'Lease the new works to the guilds for revenue.', effects: { gold: 70, estate: { guilds: 5, merchants: -2 } }, provinceBoost: { localMods: { tradeMult: 0.02 }  } },
    ] },
  { id: 'chain_regional_centre', chain: 'great_work_region', stage: 1, category: 'Economic', trigger: 'project_followup', provinceContext: 'great_work', weight: 15, cooldownDays: 600,
    title: 'A New Regional Centre', desc: 'The works around {province} attract craftsmen and merchants. It is becoming the economic heart of the region.',
    choices: [
      { text: 'Charter a regional fair and exchange.', effects: { gold: -60, prestige: 2, estate: { merchants: 6, guilds: 4, burghers: 4 } }, provinceBoost: { economy: 0.08, localMods: { tradeMult: 0.04 }  } },
      { text: 'Collect tolls for the crown.', effects: { gold: 60, estate: { officials: 4, nobility: 2 } } },
    ] },

  // 7. Powerful vassal -> autonomy demand -> ultimatum
  { id: 'chain_vassal_autonomy', chain: 'vassal_autonomy', stage: 0, category: 'Diplomatic', trigger: 'vassal_demand', vassalContext: true, weight: 18, cooldownDays: 400,
    title: 'A Vassal Demands Autonomy', desc: '{vassal} has grown proud and wealthy. Its envoys demand fuller rights of law, tax and war.',
    choices: [
      { text: 'Grant wider autonomy within the realm.', effects: { stability: 2, prestige: -2, estate: { nobility: 3, burghers: 3 } }, vassalEffect: { liberty: -20, relation: 10  } },
      { text: 'Refuse and remind the vassal of its oath.', effects: { prestige: 2, stability: -1, estate: { nobility: 2, military: 2 } }, vassalEffect: { liberty: 12, relation: -10  } },
    ] },
  { id: 'chain_vassal_ultimatum', chain: 'vassal_autonomy', stage: 1, category: 'Diplomatic', trigger: 'vassal_ultimatum', vassalContext: true, weight: 18, cooldownDays: 300,
    title: '{vassal} Threatens to Break Its Oath', desc: 'Talks have failed. {vassal} gathers its own councils and warns that it may end its vassalage by force.',
    choices: [
      { text: 'Negotiate a new compact and lower its tribute.', effects: { gold: -60, prestige: -2, stability: 1 }, vassalEffect: { liberty: -25, relation: 8  } },
      { text: 'Prepare to enforce the oath.', effects: { prestige: 2, estate: { military: 5, nobility: 4 } }, vassalEffect: { liberty: 8, relation: -12  } },
    ] },

  // 8. Local development problem in a crowded trade city -> municipal reform
  { id: 'chain_crowded_city', chain: 'crowded_city', stage: 0, category: 'Demographic', trigger: 'crowded_hub', provinceContext: 'crowded_hub', weight: 14, cooldownDays: 480,
    title: 'Overcrowding in {province}', desc: 'Too many people have crowded into {province}. Rents are rising, lanes are choked and the poor quarters lack water and work.',
    choices: [
      { text: 'Fund new lanes, drains and granaries.', effects: { gold: -70, stability: 2, estate: { burghers: 4, peasantry: 4, officials: 3 } }, provinceBoost: { infrastructure: 0.2, localMods: { tradeMult: 0.02 }  } },
      { text: 'Let the guilds manage the influx and share the cost.', effects: { gold: 20, estate: { guilds: 5, merchants: 3, peasantry: -3 } }, provinceBoost: { unemployment: -0.02 } },
    ] },
  { id: 'chain_city_charter', chain: 'crowded_city', stage: 1, category: 'Economic', trigger: 'city_reform', provinceContext: 'crowded_hub', weight: 14, cooldownDays: 420,
    title: 'A New Municipal Charter for {province}', desc: 'The wards of {province} have drawn up a charter for streets, markets and poor relief. The crown must decide how much power to grant.',
    choices: [
      { text: 'Grant the city a charter of self-government.', effects: { prestige: 2, stability: 2, estate: { burghers: 7, merchants: 5, guilds: 4, nobility: -3 } }, provinceBoost: { economy: 0.07, localMods: { taxMult: 0.02 }  } },
      { text: 'Keep the city under royal officials.', effects: { gold: 40, legitimacy: 2, estate: { officials: 5, nobility: 3, burghers: -6 } } },
    ] },

  // 2.4.0 realm chains: one chain of two stages for each of the eight realms. The country field limits a chain to its realm;
  // every trigger still depends on real state (peace, succession, trade hub, defeat, unrest).
  // Iberia: frontier settlement -> pilgrim road
  { id: 'chain_iberian_settlers', chain: 'iberian_frontier', stage: 0, country: 'iberia', category: 'Economic', trigger: 'long_peace', weight: 14, cooldownDays: 500,
    title: 'Settlers for the Frontier', desc: 'Peace has brought settlers, mule trains and new ploughs to the frontier. The towns ask the crown to endow new villages beyond the old marches.',
    choices: [
      { text: 'Endow the frontier villages with land, seed and mules.', effects: { gold: -70, stability: 1, prestige: 2, estate: { peasantry: 5, nobility: 3, burghers: 2 }, tempMods: { days: 1825, mods: { foodMult: 0.04, popGrowth: 0.0008, marchSpeed: 0.03 } } } },
      { text: 'Leave the frontier to the lords and their retainers.', effects: { stability: -1, estate: { nobility: 7, peasantry: -4, military: 3 } } },
    ] },
  { id: 'chain_iberian_pilgrims', chain: 'iberian_frontier', stage: 1, country: 'iberia', category: 'Economic', trigger: 'peace_high', weight: 14, cooldownDays: 600,
    title: 'The Pilgrim Road', desc: 'Pilgrims now walk in safety to the holy city, and inns, hospitals and markets spring up along their road. The realm must decide who will guide and tax this traffic.',
    choices: [
      { text: 'Open the pilgrim road and endow hospices along it.', effects: { gold: -60, prestige: 4, stability: 2, estate: { clergy: 5, merchants: 4, burghers: 3 }, tempMods: { days: 3650, mods: { tradeMult: 0.04, prestigePerTurn: 0.08, cultureInfluence: 0.05 } } } },
      { text: 'Tax the pilgrims and keep the road under crown officers.', effects: { gold: 80, legitimacy: 1, estate: { clergy: -4, officials: 4 } } },
    ] },

  // Francia: royal bailiffs -> assembly of the realm
  { id: 'chain_francian_bailiffs', chain: 'capetian_crown', stage: 0, country: 'francia', category: 'Political', trigger: 'recent_succession', weight: 16, cooldownDays: 420,
    title: 'The King’s Bailiffs', desc: 'A new king means new officers. The towns and lesser lords ask how far the royal domain and its bailiffs will reach.',
    choices: [
      { text: 'Send bailiffs into the royal domain to judge and collect dues.', effects: { gold: -60, legitimacy: 2, estate: { officials: 6, nobility: -3, peasantry: 3 }, tempMods: { days: 1825, mods: { taxMult: 0.04, adminMult: 0.04 } } } },
      { text: 'Leave justice and dues to the great lords.', effects: { stability: 2, estate: { nobility: 8, peasantry: -4 } } },
    ] },
  { id: 'chain_francian_assembly', chain: 'capetian_crown', stage: 1, country: 'francia', category: 'Political', trigger: 'reform_movement', weight: 15, cooldownDays: 480,
    title: 'An Assembly of the Realm', desc: 'Towns, clergy and lesser nobles demand a standing assembly to consent to taxes and advise the crown.',
    choices: [
      { text: 'Let the assembly of the realm meet and consent to taxes.', effects: { influence: -8, stability: 4, legitimacy: 1, estate: { burghers: 6, clergy: 4, peasantry: 4, nobility: -3 }, tempMods: { days: 3650, mods: { adminMult: 0.05, taxMult: 0.03, stability: 1 } } } },
      { text: 'Rule without an assembly and humble its spokesmen.', effects: { gold: -50, stability: -3, estate: { burghers: -8, clergy: -4, officials: 4, nobility: 4 } } },
    ] },

  // Britannia: wool staple -> narrow sea trade
  { id: 'chain_british_staple', chain: 'british_wool', stage: 0, country: 'britannia', category: 'Economic', trigger: 'trade_hub', provinceContext: 'trade_hub', weight: 16, cooldownDays: 480,
    title: 'The Wool Staple of {province}', desc: 'Wool from the shires is gathered, weighed and sold in {province}. Merchants ask for a chartered staple and a walled hall.',
    choices: [
      { text: 'Charter the staple and build its hall and wharves.', effects: { gold: -70, prestige: 2, estate: { merchants: 6, burghers: 4, guilds: -2, peasantry: 2 } }, provinceBoost: { economy: 0.08, localMods: { tradeMult: 0.03 } } },
      { text: 'Sell the staple rights to the highest bidder.', effects: { gold: 90, estate: { merchants: 3, officials: 3, guilds: -3 } } },
    ] },
  { id: 'chain_british_narrow_sea', chain: 'british_wool', stage: 1, country: 'britannia', category: 'Economic', trigger: 'long_peace', weight: 14, cooldownDays: 600,
    title: 'The Narrow Sea Trade', desc: 'With the staple secure, merchants ask for convoy ships and a charter to carry wool and cloth across the Narrow Sea.',
    choices: [
      { text: 'Charter convoy ships and a company of the Narrow Sea trade.', effects: { gold: -80, prestige: 2, estate: { merchants: 6, guilds: 4, burghers: 4 }, tempMods: { days: 3650, mods: { tradeMult: 0.05, navalCap: 0.06, taxMult: 0.015 } } } },
      { text: 'Keep the crown’s ships at home and lower the customs.', effects: { gold: -20, stability: 2, estate: { peasantry: 4, merchants: 2 }, tempMods: { days: 1825, mods: { tradeMult: 0.025, popGrowth: 0.0006 } } } },
    ] },

  // Germania: free cities -> imperial diet
  { id: 'chain_germanic_cities', chain: 'germanic_diet', stage: 0, country: 'germania', category: 'Political', trigger: 'reform_movement', weight: 16, cooldownDays: 480,
    title: 'The Free Cities Demand a Voice', desc: 'The chartered towns have grown rich and proud. Their burgomasters demand a seat in the imperial councils and firm charters for their markets.',
    choices: [
      { text: 'Confirm the city charters and let the towns send envoys.', effects: { gold: -50, stability: 2, estate: { burghers: 7, merchants: 5, guilds: 3, nobility: -4 }, tempMods: { days: 3650, mods: { tradeMult: 0.04, buildSpeed: 0.03, stability: 1 } } } },
      { text: 'Place the towns under crown stewards.', effects: { gold: 40, legitimacy: 2, stability: -2, estate: { officials: 5, nobility: 4, burghers: -8, merchants: -4 } } },
    ] },
  { id: 'chain_imperial_diet', chain: 'germanic_diet', stage: 1, country: 'germania', category: 'Political', trigger: 'long_peace', weight: 14, cooldownDays: 600,
    title: 'The Imperial Diet Convenes', desc: 'Princes, bishops and free cities gather in a general diet. They will confirm the imperial peace if the crown shares the power to tax and make war.',
    choices: [
      { text: 'Confirm the imperial peace and bind the diet to the crown.', effects: { influence: -8, prestige: 3, stability: 3, estate: { burghers: 5, officials: 4, nobility: 2 }, tempMods: { days: 3650, mods: { adminMult: 0.04, taxMult: 0.02, stability: 1 } } } },
      { text: 'Dismiss the diet and rule by imperial decree.', effects: { gold: 30, legitimacy: 1, stability: -3, estate: { nobility: 4, officials: 3, burghers: -6, clergy: -3 } } },
    ] },

  // Italia: banking houses -> funded public debt
  { id: 'chain_italian_banks', chain: 'italian_finance', stage: 0, country: 'italia', category: 'Economic', trigger: 'trade_hub', provinceContext: 'trade_hub', weight: 16, cooldownDays: 480,
    title: 'The Bankers of {province}', desc: 'Banking families of {province} discount bills for half of Europe. They ask for patents of exchange and a hall beside the market.',
    choices: [
      { text: 'Grant the banking houses their patents and a merchant hall.', effects: { gold: -60, prestige: 2, estate: { merchants: 7, burghers: 4, guilds: -2 }, provinceBoost: { economy: 0.07, localMods: { tradeMult: 0.03, taxMult: 0.015 } } } },
      { text: 'Tax the bankers’ profits and borrow from them on strict terms.', effects: { gold: 90, estate: { merchants: -4, officials: 4, clergy: 2 } } },
    ] },
  { id: 'chain_italian_debt', chain: 'italian_finance', stage: 1, country: 'italia', category: 'Economic', trigger: 'trade_hub_high', provinceContext: 'trade_hub_high', weight: 14, cooldownDays: 540,
    title: 'The Public Debt of {province}', desc: 'The great houses of {province} offer to consolidate the crown’s loans into a funded public debt, paid from customs and secured on the city’s credit.',
    choices: [
      { text: 'Found a public debt secured on the customs of {province}.', effects: { influence: -6, prestige: 2, estate: { merchants: 6, burghers: 5, officials: 3, peasantry: -2 }, tempMods: { days: 3650, mods: { tradeMult: 0.04, taxMult: 0.02 } } }, provinceBoost: { economy: 0.06, localMods: { tradeMult: 0.02 } } },
      { text: 'Refuse the debt and pay the bankers in coin.', effects: { gold: -90, legitimacy: 1, estate: { merchants: -5, officials: 3, guilds: 3 } } },
    ] },

  // Byzantium: restored themes -> league of the generals
  { id: 'chain_byzantine_themes', chain: 'byzantine_restoration', stage: 0, country: 'byzantium', category: 'Military', trigger: 'recent_defeat', weight: 18, cooldownDays: 480,
    title: 'The Themata Reborn', desc: 'After the defeat, the provinces ask to raise the old themes again: soldier-farmers holding land in return for service.',
    choices: [
      { text: 'Restore the themes and settle soldier-farmers on the land.', effects: { gold: -70, stability: 1, prestige: 1, estate: { peasantry: 5, military: 5, nobility: -3 }, tempMods: { days: 1825, mods: { armyDef: 0.06, recruitment: 0.04, supplyMult: 0.03 } } } },
      { text: 'Hire mercenaries and pay them from the treasury.', effects: { gold: -60, prestige: 2, estate: { military: 4, merchants: -2, officials: 2 }, tempMods: { days: 1095, mods: { armyAtk: 0.04, armyDef: 0.015 } } } },
    ] },
  { id: 'chain_byzantine_strategoi', chain: 'byzantine_restoration', stage: 1, country: 'byzantium', category: 'Political', trigger: 'defeat_unrest', weight: 15, cooldownDays: 420,
    title: 'The Strategoi’s League', desc: 'The generals of the themes have formed a league. They demand a permanent council of war and a share of the taxes for the armies.',
    choices: [
      { text: 'Create the council of war and grant the themes their tax share.', effects: { influence: -8, stability: 3, estate: { military: 6, peasantry: 4, nobility: -3, officials: 2 }, tempMods: { days: 3650, mods: { armyDef: 0.04, adminMult: 0.03, recruitment: 0.02 } } } },
      { text: 'Dissolve the league and recall its generals.', effects: { stability: -3, estate: { military: -8, nobility: 4, officials: 3, peasantry: -3 } } },
    ] },

  // Scandinavia: summer fleet -> sea kingdom
  { id: 'chain_norse_leidang', chain: 'norse_fleet', stage: 0, country: 'scandinavia', category: 'Military', trigger: 'recent_succession', weight: 16, cooldownDays: 420,
    title: 'The New Jarl’s Fleet', desc: 'The thing has acclaimed a new ruler. Coastal districts offer to man the leidang, the summer fleet, if the crown confirms their old rights.',
    choices: [
      { text: 'Proclaim the leidang and confirm the coastal districts’ rights.', effects: { gold: -50, prestige: 2, stability: 2, estate: { peasantry: 4, military: 4, merchants: 3, nobility: -2 }, tempMods: { days: 1825, mods: { navalCap: 0.08, recruitment: 0.03, tradeMult: 0.02 } } } },
      { text: 'Rely on the great men’s retinues and their ships.', effects: { stability: -1, estate: { nobility: 7, military: 2, peasantry: -4 } } },
    ] },
  { id: 'chain_norse_seas', chain: 'norse_fleet', stage: 1, country: 'scandinavia', category: 'Economic', trigger: 'long_peace', weight: 14, cooldownDays: 600,
    title: 'The Sea Kingdom', desc: 'The fjords are quiet and the ships lie ready. Merchants and bonders ask for a royal charter to trade and settle across the northern seas.',
    choices: [
      { text: 'Charter trading voyages and settle the western isles.', effects: { gold: -70, prestige: 3, estate: { merchants: 6, peasantry: 4, military: 2 }, tempMods: { days: 3650, mods: { tradeMult: 0.045, navalCap: 0.05, prestigePerTurn: 0.05 } } } },
      { text: 'Keep the fleet at home and turn to fishing and farming.', effects: { stability: 2, estate: { peasantry: 5, nobility: -2 }, tempMods: { days: 1825, mods: { foodMult: 0.04, popGrowth: 0.0006 } } } },
    ] },

  // Rus: river portage -> compact of the princes
  { id: 'chain_rus_portages', chain: 'rus_river_trade', stage: 0, country: 'rus', category: 'Economic', trigger: 'trade_hub', provinceContext: 'trade_hub', weight: 16, cooldownDays: 480,
    title: 'The River Portage of {province}', desc: 'Boats laden with furs, wax and timber are dragged over the portage at {province}. Merchants ask the prince to clear the way and charter their town.',
    choices: [
      { text: 'Clear the portage, charter the town and lower the tolls.', effects: { gold: -60, prestige: 2, estate: { merchants: 6, burghers: 4, peasantry: 2 }, provinceBoost: { economy: 0.07, infrastructure: 0.1, localMods: { tradeMult: 0.025 } } } },
      { text: 'Raise the tolls and keep the portage for the prince’s men.', effects: { gold: 70, legitimacy: 1, estate: { officials: 4, merchants: -4, military: 2 } } },
    ] },
  { id: 'chain_rus_princes', chain: 'rus_river_trade', stage: 1, country: 'rus', category: 'Dynastic', trigger: 'recent_succession', weight: 15, cooldownDays: 480,
    title: 'The Compact of the Princes', desc: 'The great towns and lesser princes will accept the new ruler if the prince swears a compact: a council, a common court and no new tolls without consent.',
    choices: [
      { text: 'Swear the compact and rule with the council of princes.', effects: { influence: -8, stability: 4, legitimacy: 2, estate: { burghers: 4, merchants: 4, nobility: 3, peasantry: 3 }, tempMods: { days: 3650, mods: { tradeMult: 0.035, adminMult: 0.04, supplyMult: 0.03 } } } },
      { text: 'Refuse the compact and rule as the eldest prince alone.', effects: { prestige: 2, stability: -3, estate: { nobility: 4, military: 3, burghers: -6, merchants: -4 } } },
    ] },
];
export const GS_CHAIN_EVENT_BY_ID = Object.fromEntries(GS_CHAIN_EVENTS.map(e => [e.id, e]));
export const GS_EVENT_IDS = new Set([...GS_EVENTS.map(e => e.id), ...GS_CHAIN_EVENTS.map(e => e.id)]);

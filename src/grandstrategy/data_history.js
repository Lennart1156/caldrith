// Grand Strategy 1.8.0: living world content — civil-war factions, crisis events, espionage missions,
// general abilities and big-city identities. All display text is English source text passed through t().

export const GS_CIVIL_WAR_FACTIONS = {
  nobles: {
    id: 'nobles', name: 'League of the Nobles', leaderTitle: 'Lord Protector', government: 'feudal_monarchy',
    desc: 'Great lords and their retinues rise against a crown that has taken their rights and their influence.',
    agenda: 'Restore noble privileges, local courts and the autonomy of the great estates.',
    color: '#7a4b8f', color2: '#452756', estates: ['nobility', 'military'], supportEstates: ['nobility'],
  },
  commons: {
    id: 'commons', name: 'Free Commons', leaderTitle: 'Tribune', government: 'republic',
    desc: 'Peasants, guildsmen and townsfolk demand lower dues and a voice in the laws that bind them.',
    agenda: 'Lower the taxes, cancel debts and grant towns and villages a charter of rights.',
    color: '#b06a2f', color2: '#663a17', estates: ['peasantry', 'guilds', 'burghers'], supportEstates: ['peasantry', 'guilds'],
  },
  burghers: {
    id: 'burghers', name: 'League of Free Cities', leaderTitle: 'First Citizen', government: 'oligarchy',
    desc: 'Wealthy towns and merchant councils take up arms to win civic charters and free trade.',
    agenda: 'Free the cities from crown dues and let merchant councils rule their own affairs.',
    color: '#3f7f9f', color2: '#23475a', estates: ['burghers', 'merchants'], supportEstates: ['burghers', 'merchants'],
  },
  military: {
    id: 'military', name: 'Sword Council', leaderTitle: 'Lord Marshal', government: 'military_government',
    desc: 'Unpaid officers and veteran captains seize the state to restore order by the sword.',
    agenda: 'Put the army in charge, pay the soldiers and rule the realm by martial law.',
    color: '#8c3b32', color2: '#50211c', estates: ['military', 'nobility'], supportEstates: ['military'],
  },
  clergy: {
    id: 'clergy', name: 'League of the Faith', leaderTitle: 'High Prior', government: 'theocracy',
    desc: 'Bishops, monks and devout crowds rise to defend the faith against a worldly court.',
    agenda: 'Restore the church’s lands and courts and rule the realm by sacred law.',
    color: '#a58a3c', color2: '#5f4f20', estates: ['clergy', 'peasantry'], supportEstates: ['clergy'],
  },
  separatists: {
    id: 'separatists', name: 'Free Provinces', leaderTitle: 'Voice of the Provinces', government: 'republic',
    desc: 'Provinces of a different tongue and custom break away from a distant crown.',
    agenda: 'Break away from the crown and rule the provinces as an independent realm.',
    color: '#4f8a5c', color2: '#2a4b32', estates: ['burghers', 'peasantry'], supportEstates: ['burghers', 'peasantry'],
  },
};

// Crisis and revolution events react to real political pressure, civil war, inflation, cultural conflict and espionage scandals.
export const GS_CRISIS_EVENTS = [
  {
    id: 'crisis_lords_plot', category: 'Crisis', trigger: 'crisis_noble', weight: 14, cooldownDays: 220,
    title: 'The Lords Plot in Secret',
    desc: 'Discontented nobles meet in country castles and speak of ancient rights and a new protector.',
    choices: [
      { text: 'Arrest the ringleaders and seize their estates.', effects: { gold: 70, stability: -2, crisisRelief: 10, estate: { nobility: -14, peasantry: 4, officials: 3 } } },
      { text: 'Buy their loyalty with new privileges.', effects: { gold: -90, crisisRelief: 14, legitimacy: -2, estate: { nobility: 12, burghers: -4, peasantry: -4 } } },
    ],
  },
  {
    id: 'crisis_tax_revolt', category: 'Crisis', trigger: 'crisis_tension', weight: 13, cooldownDays: 200,
    title: 'Tax Collectors Besieged in the Towns',
    desc: 'Angry crowds have driven the collectors from the market squares and refuse to pay the new dues.',
    choices: [
      { text: 'Cancel the new dues and hear the complaints.', effects: { crisisRelief: 16, stability: 3, estate: { peasantry: 8, burghers: 5, officials: -4, merchants: -2 } } },
      { text: 'Send the garrison and collect every coin.', effects: { gold: 80, stability: -3, crisisRelief: 4, estate: { peasantry: -10, military: 5, merchants: 3 } } },
    ],
  },
  {
    id: 'crisis_mutiny', category: 'Crisis', trigger: 'crisis_army', weight: 13, cooldownDays: 220,
    title: 'The Officers Present a List of Grievances',
    desc: 'Colonels and captains demand their arrears and a charter for the army before they march again.',
    choices: [
      { text: 'Pay the arrears and confirm the soldiers’ charter.', effects: { gold: -100, crisisRelief: 14, stability: 2, estate: { military: 14, officials: -2 } } },
      { text: 'Replace the mutinous colonels.', effects: { stability: -3, crisisRelief: 6, legitimacy: 1, estate: { military: -16, nobility: -3, officials: 3 } } },
    ],
  },
  {
    id: 'crisis_march_on_palace', category: 'Crisis', trigger: 'crisis_high', weight: 18, cooldownDays: 260,
    title: 'A Revolutionary Crowd Marches on the Palace',
    desc: 'Thousands of townsfolk and peasants fill the streets with banners and demand a new order.',
    choices: [
      { text: 'Grant a charter and a general assembly.', effects: { crisisRelief: 28, legitimacy: -4, stability: 3, estate: { burghers: 10, peasantry: 8, nobility: -6 }, tempMods: { days: 1825, mods: { taxMult: -0.03, stability: 1 } } } },
      { text: 'Order the guard to clear the square.', effects: { stability: -5, crisisRelief: 8, unrest: 6, estate: { burghers: -10, peasantry: -8, military: 5, nobility: 4 } } },
      { text: 'Flee the capital and rally the loyal provinces.', effects: { gold: -50, legitimacy: -8, stability: -3, crisisRelief: 12, estate: { nobility: 5, military: 5, burghers: -5 } } },
    ],
  },
  {
    id: 'crisis_realm_divides', category: 'Crisis', trigger: 'civil_war_active', weight: 14, cooldownDays: 150,
    title: 'The Realm Divides',
    desc: 'Brothers, neighbours and old regiments now stand on opposite sides of a bitter civil war.',
    choices: [
      { text: 'Offer a truce and a council with the rebels.', effects: { crisisRelief: 10, legitimacy: -1, stability: 2, estate: { burghers: 4, peasantry: 4, military: -3 } } },
      { text: 'Call up every loyal retinue.', effects: { gold: -80, stability: 2, estate: { military: 8, nobility: 4, peasantry: -4 } } },
    ],
  },
  {
    id: 'crisis_new_order', category: 'Crisis', trigger: 'revolution_recent', weight: 16, cooldownDays: 500,
    title: 'A New Order Is Proclaimed',
    desc: 'After the revolution the realm must decide what the new order will mean in law and in daily life.',
    choices: [
      { text: 'Bind the new order with a charter of rights.', effects: { crisisRelief: 22, stability: 4, legitimacy: 4, estate: { burghers: 8, peasantry: 6, officials: 4, nobility: -5 }, tempMods: { days: 1460, mods: { researchMult: 0.03, tradeMult: 0.03 } } } },
      { text: 'Rule by decree and reward the victors.', effects: { crisisRelief: 12, stability: -2, gold: 40, estate: { military: 8, peasantry: 3, merchants: -5, clergy: -5 } } },
    ],
  },
  {
    id: 'crisis_cultural_riots', category: 'Crisis', trigger: 'cultural_tension_high', weight: 13, cooldownDays: 230,
    title: 'Riots over Tongue and Custom',
    desc: 'A province of another tongue has risen against officials, taxes and the common law of the crown.',
    choices: [
      { text: 'Grant the province cultural autonomy.', effects: { crisisRelief: 8, stability: 2, provinceEffect: { autonomy: 18, tension: -22 }, estate: { burghers: 4, peasantry: 5, nobility: -2 } } },
      { text: 'Enforce the common tongue and law.', effects: { stability: -2, provinceEffect: { autonomy: -12, tension: 12, assimilation: 0.04 }, estate: { officials: 5, clergy: 2, burghers: -5, peasantry: -4 } } },
    ],
  },
  {
    id: 'crisis_debased_coin', category: 'Economic', trigger: 'inflation_high', weight: 13, cooldownDays: 280,
    title: 'Coin of the Realm Is Debased',
    desc: 'Prices climb every market day and soldiers and clerks complain that their pay buys less than before.',
    choices: [
      { text: 'Call in the coin and restore its weight.', effects: { gold: -70, inflationRelief: 10, stability: 2, estate: { merchants: 6, burghers: 4, peasantry: 3 } } },
      { text: 'Pay the debts in light coin.', effects: { gold: 70, inflationRelief: -6, stability: -2, estate: { merchants: -6, peasantry: -5, crown: 0 } } },
    ],
  },
  {
    id: 'crisis_foreign_agents', category: 'Diplomatic', trigger: 'spy_scandal', weight: 13, cooldownDays: 260,
    title: 'Agents of a Foreign Court Arrested',
    desc: 'Guards have seized couriers with ciphered letters and maps of border fortresses.',
    choices: [
      { text: 'Use the affair to demand an apology.', effects: { prestige: 3, relationAll: -2, crisisRelief: 2 } },
      { text: 'Keep the matter quiet and trade the prisoners.', effects: { gold: 50, prestige: -1 } },
    ],
  },
  {
    id: 'crisis_siege_relief', category: 'Military', trigger: 'siege_active', weight: 11, cooldownDays: 200,
    title: 'A Besieged City Appeals for Help',
    desc: 'Smoke rises over the walls and the garrison sends riders begging for relief and powder.',
    choices: [
      { text: 'Gather a relief force and pay the garrison.', effects: { gold: -70, stability: 2, estate: { military: 6, peasantry: 3 } } },
      { text: 'Order the city to hold to the last.', effects: { stability: -2, prestige: 1, estate: { military: -4, peasantry: -3 } } },
    ],
  },
  {
    id: 'crisis_ultimatum_shock', category: 'Diplomatic', trigger: 'ultimatum_recent', weight: 12, cooldownDays: 220,
    title: 'A Foreign Ultimatum Shocks the Court',
    desc: 'An envoy has delivered a sealed demand with a deadline, and the court argues late into the night.',
    choices: [
      { text: 'Stand firm and seek allies.', effects: { prestige: 3, legitimacy: 2, estate: { military: 5, nobility: 3, merchants: -2 } } },
      { text: 'Seek terms before the deadline.', effects: { gold: -40, prestige: -2, stability: 1, estate: { merchants: 4, burghers: 3, military: -4 } } },
    ],
  },
];

export const GS_CRISIS_EVENT_BY_ID = Object.fromEntries(GS_CRISIS_EVENTS.map(e => [e.id, e]));

// Espionage missions: real costs, travel time, success chance from the local network and counterintelligence, and discovery risk.
export const GS_SPY_MISSIONS = [
  { id: 'infiltrate', name: 'Infiltrate the Court', desc: 'Place agents in the target realm and build a lasting spy network.', cost: { gold: 45 }, days: 80, risk: 0.08, minNetwork: 0, effect: 'network' },
  { id: 'army_report', name: 'Army Report', desc: 'Learn the true size, supply and plans of the foreign armies.', cost: { gold: 40, influence: 3 }, days: 65, risk: 0.15, minNetwork: 12, effect: 'army' },
  { id: 'economy_report', name: 'Economic Report', desc: 'Learn the foreign treasury, income, debt and economic mood.', cost: { gold: 40, influence: 3 }, days: 65, risk: 0.14, minNetwork: 12, effect: 'economy' },
  { id: 'expose_secrets', name: 'Expose Secret Treaties', desc: 'Uncover secret agreements between the target and other courts.', cost: { gold: 55, influence: 5 }, days: 80, risk: 0.16, minNetwork: 22, effect: 'treaties' },
  { id: 'incite_unrest', name: 'Incite Unrest', desc: 'Fund malcontents and spread rumours to raise unrest and crisis pressure in the target realm.', cost: { gold: 85, influence: 8 }, days: 105, risk: 0.30, minNetwork: 28, effect: 'unrest' },
  { id: 'sabotage', name: 'Sabotage Arsenals', desc: 'Burn stores and spoil powder: the target loses organisation, equipment and some gold.', cost: { gold: 95, influence: 8 }, days: 105, risk: 0.32, minNetwork: 28, effect: 'sabotage' },
];
export const GS_SPY_MISSION_BY_ID = Object.fromEntries(GS_SPY_MISSIONS.map(m => [m.id, m]));

// General traits now carry real numeric abilities that feed into battles, supply and retreats.
export const GS_GENERAL_ABILITIES = {
  Aggressive: { desc: 'Attacks with fury: better attack, but more casualties.', attack: 0.06, loss: 0.03 },
  Defensive: { desc: 'Digs in and holds ground: stronger defence.', defense: 0.07 },
  Organized: { desc: 'Keeps order in the ranks: faster recovery after battle.', recovery: 0.12 },
  'Logistics-focused': { desc: 'Stretches supplies: lower supply need and faster marches.', supply: -0.15, speed: 0.05 },
  Cautious: { desc: 'Avoids needless risk: steadier defence and lighter retreat losses.', defense: 0.04, retreat: 0.15 },
  Bold: { desc: 'Leads from the front: stronger attack and higher morale.', attack: 0.04, morale: 5 },
  Experienced: { desc: 'A veteran of many campaigns: faster experience gain.', xp: 0.25 },
  Diplomatic: { desc: 'Holds the army together through hard marches: less war weariness.', weariness: -0.1 },
};
export const GS_GENERAL_TRAIT_EFFECTS = GS_GENERAL_ABILITIES;

// Big cities develop their own identity and economic focus once population and urban life pass a real threshold.
export const GS_CITY_IDENTITIES = {
  royal_capital: { name: 'Royal Capital', desc: 'The seat of crown, court and archives: tax and prestige radiate from here.', effects: { taxMult: 0.04, tradeMult: 0.02 } },
  market_city: { name: 'Market City', desc: 'Fairs, warehouses and brokers make this city a centre of trade.', effects: { tradeMult: 0.05, taxMult: 0.02 } },
  harbour_city: { name: 'Harbour City', desc: 'Quays, shipping and sea merchants shape the life of this city.', effects: { tradeMult: 0.07 } },
  academic_city: { name: 'City of Learning', desc: 'Schools, scriptoria and scholars draw students from many lands.', effects: { researchMult: 0.06 } },
  industrial_city: { name: 'City of Workshops', desc: 'Forges, looms and workshops crowd the streets and fill the markets.', effects: { production: 0.05 } },
  pilgrimage_city: { name: 'Pilgrim City', desc: 'Sanctuaries and processions bring pilgrims, offerings and fame.', effects: { stability: 1, cultureInfluence: 0.05 } },
  fortress_city: { name: 'Fortress City', desc: 'Walls, arsenals and garrisons make this city a shield of the realm.', effects: { armyDef: 0.02, fortMult: 0.05 } },
};

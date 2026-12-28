// Grand Strategy 1.9.0 living-world data: demography, migration, autonomy movements, credit, reconstruction,
// regional trade, crown investments and AI planning. All numbers that balance these systems live here.

export const GS_DEMOGRAPHY = {
  baseBirth: 0.00105, baseDeath: 0.00075,
  urbanBirthDrag: 0.22, urbanDeathAdd: 0.10,
  prosperityBirthBonus: 0.12, unemploymentBirthDrag: 2.2,
  highTaxBirthMult: 0.94, lowTaxBirthMult: 1.03,
  warBirthMult: 0.82, famineBirthMult: 0.5, occupationBirthMult: 0.86,
  famineDeathMult: 2.4, warDeathMult: 1.18, devastationDeathAdd: 0.00004,
  maxMonthlyGrowth: 0.0016, minProvincePopulation: 600,
  prolongedWarDays: 365, warTollExhaustion: 0.08, warTollEstateLoyalty: 0.6,
};

export const GS_MIGRATION = {
  monthlyRate: 0.0005, appealRate: 0.00008, minRate: 0.0001, maxRate: 0.0025, minMovers: 5,
  internalThreshold: 3.5, foreignThreshold: 9, foreignRate: 0.45,
  refugeeRate: 0.0011, refugeeFlight: 0.0009, minForeignLivingStandard: 41, sameCulturePull: 4,
};

export const GS_INDEPENDENCE = {
  otherCultureBase: 28, minorityShare: 60, tensionFactor: 0.7, autonomyRelief: 0.38, kinStatePull: 8, drift: 0.06,
};

export const GS_AUTONOMY_STAGES = [
  { id: 'crown_rule', name: 'Crown Rule', min: 0, desc: 'Royal officials and common law govern directly; taxes are high but minorities grow restless.' },
  { id: 'local_customs', name: 'Local Customs', min: 20, desc: 'Local customs and tongues are tolerated; dues ease a little and unrest falls.' },
  { id: 'chartered_province', name: 'Chartered Province', min: 40, desc: 'A royal charter grants local courts and lower dues for a modest loss of tax.' },
  { id: 'home_rule', name: 'Home Rule', min: 60, desc: 'The province governs its own affairs under the crown and rarely questions its loyalty.' },
  { id: 'federal_partner', name: 'Federal Partner', min: 80, desc: 'A federal partner keeps its own laws, militia and treasury; independence movements fade away.' },
];

export const GS_INDEPENDENCE_ACTIONS = { homeRule: { gold: 40, influence: 14 }, suppress: { gold: 70, influence: 8 } };

export const GS_RECONSTRUCTION = { shareOfTaxBase: 0.03, goldPerDevastation: 18, progressPerPoint: 1.2, recoverPerGold: 0.055 };

export const GS_CREDIT = {
  maturityMonths: 60, minAmount: 50, maxAmount: 600, maxActive: 4, baseRate: 0.006,
  ratings: [
    { id: 'AAA', min: 80, rate: 0.004 }, { id: 'AA', min: 70, rate: 0.005 }, { id: 'A', min: 60, rate: 0.006 },
    { id: 'BBB', min: 50, rate: 0.0075 }, { id: 'BB', min: 38, rate: 0.010 }, { id: 'B', min: 25, rate: 0.013 }, { id: 'CCC', min: 0, rate: 0.017 },
  ],
};

export const GS_INVESTMENT = {
  name: 'Crown Investment',
  desc: 'Crown funds endow roads, mills, drains and workshops in a province; each level raises its economy and pays a lasting return.',
  maxLevel: 5, baseCost: 240, costGrowth: 1.65,
  effects: { economy: 0.035, infrastructure: 0.06, tradeMult: 0.005, taxMult: 0.004 },
};

export const GS_TRADE = {
  regionalMin: 0.72, regionalMax: 1.55, routeCostRate: 0.10, routeRiskBase: 0.06, sanctionRouteRisk: 0.35,
  priceHistoryMax: 240, shortageTaxSlowdown: 0.2, shortageApprovalDrop: 0.35, warExhaustionBuildSlowdown: 0.25,
};

// AI planning thresholds. These shape judgement only: the AI never receives resources, troops or combat bonuses.
export const GS_AI_PLANNING = {
  warReadyTreasury: 130, warReadyFood: 85, warReadyStrategic: 16, warReadyOrg: 62, warReadyEquipment: 58,
  borderBuildupFactor: 1.3, borderBuildupRadius: 300, threatAllianceScore: 42, tradeProtectRelation: 15,
  recoveryLossDays: 1500, prepMaxDays: 720,
};

// Explainable AI decision catalogue. `text` is the English sentence template shown in the Intelligence panel.
export const GS_AI_DECISIONS = {
  war_prep: { label: 'War preparation', text: 'Preparing the economy and army before a war against {target} (preparation {score}/100).' },
  war_ready: { label: 'Ready for war', text: 'The realm is ready for war against {target}; stockpiles and drill reached {score}/100.' },
  war_avoided: { label: 'War postponed', text: 'Postponed war against {target}: {reason}.' },
  war_declared: { label: 'War declared', text: 'Declared war on {target} with {ratio}x the estimated strength of the defender side.' },
  threat_alert: { label: 'Border threat', text: 'Detected a military buildup by {target} near the border; defence is being prepared.' },
  ally_sought: { label: 'Alliance sought', text: 'Sought an alliance with {target} against the growing power of {aggressor}.' },
  ally_signed: { label: 'Alliance signed', text: 'Signed a {treaty} with {target} to guard against {aggressor}.' },
  guarantee_seek: { label: 'Guarantee sought', text: 'Asked {target} for a guarantee against {aggressor}.' },
  trade_protect: { label: 'Trade protection', text: 'Protected the trade route with {target} while it is at war.' },
  trade_aid: { label: 'Trade partner aided', text: 'Sent aid to the trade partner {target} to keep the route open.' },
  trade_reroute: { label: 'Trade rerouted', text: 'Opened a more profitable trade route with {target} in {resource}.' },
  trade_cut: { label: 'Trade cut', text: 'Ended the unprofitable or unsafe trade route with {target}.' },
  peace_seek: { label: 'Peace sought', text: 'Seeks peace with {target}: {reason}.' },
  peace_accept: { label: 'Peace accepted', text: 'Accepted peace with {target}: the war had turned against the realm.' },
  recover_territory: { label: 'Recovery plan', text: 'Recovery plan after losing {n} province(s); rebuilding the army and home front first.' },
  economy_first: { label: 'Economy first', text: 'Put the economy first: {reason}.' },
  bond_issued: { label: 'Bond issued', text: 'Issued crown bonds for {amount} gold at {rate}% monthly interest.' },
  investment: { label: 'Crown investment', text: 'Invested {amount} gold in {province} (level {level}).' },
  reconstruction: { label: 'Reconstruction', text: 'Funded reconstruction in {n} war-torn province(s).' },
  autonomy_granted: { label: 'Autonomy granted', text: 'Granted home rule to {province} to calm its independence movement.' },
  movement_suppressed: { label: 'Movement suppressed', text: 'Suppressed the independence movement in {province}.' },
  strategy_change: { label: 'Strategy change', text: 'Changed grand strategy to {strategy}.' },
  development: { label: 'Province development', text: 'Developed {province} to suit its role as {role}.' },
  vassal_privileges: { label: 'Vassal privileges', text: 'Confirmed the privileges of {vassal} to ease its desire for liberty.' },
  vassal_tribute: { label: 'Vassal tribute', text: 'Demanded {amount} gold in tribute from {vassal}.' },
  independence_negotiated: { label: 'Independence negotiated', text: 'Negotiated independence with {other} for {amount} gold.' },
  reinforce: { label: 'Army reinforced', text: 'Brought {army} back up to strength.' },
  entrench: { label: 'Defences prepared', text: 'Prepared defences in {province} (entrenchment {value}%).' },
  naval_invasion: { label: 'Naval invasion planned', text: 'Planned a naval invasion of {province} with {army}.' },
  border_defense: { label: 'Border defence', text: 'Moved {army} to defend the border against {target}.' },
  org_founded: { label: 'Organisation founded', text: 'Founded the {organization} with {members} partner realm(s) to strengthen the realm.' },
  org_joined: { label: 'Organisation joined', text: 'Joined the {organization} for closer trade and cooperation.' },
  org_left: { label: 'Organisation left', text: 'Left the {organization} because it went to war with a fellow member.' },
  ultimatum_sent: { label: 'Ultimatum accepted', text: 'Sent an ultimatum to {target}; the demand was accepted.' },
  ultimatum_defied: { label: 'Ultimatum defied', text: 'Sent an ultimatum to {target}; the demand was defied.' },
  congress_hosted: { label: 'Peace congress hosted', text: 'Hosted a peace congress with {participants} participating realm(s); {settled} war(s) were settled.' },
  society_warning: { label: 'Social distress', text: 'Put the economy first: unemployment is {unemployment}% and living standards are {living}/100.' },
  wonder_started: { label: 'Wonder begun', text: 'Began the {wonder} in {province}.' },
  wonder_completed: { label: 'Wonder completed', text: 'Completed the {wonder}; its fame raises the realm’s splendour.' },
  golden_age: { label: 'Golden age', text: 'Proclaimed the {age} at {splendour} splendour.' },
};

// Reason phrases used inside AI explanations.
export const GS_AI_REASONS = {
  weak_economy: { label: 'Weak economy', text: 'the economy is weak' },
  war_exhaustion: { label: 'War exhaustion', text: 'the war has exhausted the realm' },
  capital_threat: { label: 'Capital threatened', text: 'the capital is threatened' },
  losing_war: { label: 'Losing war', text: 'the war is being lost' },
  no_allies: { label: 'No allies', text: 'no allies will join' },
  shortages: { label: 'Shortages', text: 'strategic goods are short' },
  low_readiness: { label: 'Low readiness', text: 'the army is not drilled or equipped' },
  low_treasury: { label: 'Low treasury', text: 'the treasury is too thin' },
  recovering: { label: 'Recovering', text: 'the realm is recovering from a lost war' },
  trade_threat: { label: 'Trade route threatened', text: 'a trade partner is under attack' },
};

// Grand Strategy side panels, legend, encyclopedia and event dialogs. Every panel reads live state and sends commands only.
import { t } from '../i18n.js';
import { GS_COUNTRIES } from './data_countries.js';
import {
  GS_TECHS, GS_TECH_BY_ID, GS_LAWS, GS_LAW_BY_ID, GS_GOVERNMENTS, GS_ESTATES, GS_ESTATE_KEYS, GS_FOCUSES, GS_FOCUS_BY_ID,
  GS_DECISIONS, GS_DECISION_BY_ID, GS_TRAITS, GS_ADVISOR_ROLES, GS_EVENTS, GS_EVENT_BY_ID, GS_CHAIN_EVENT_BY_ID, GS_DOCTRINES, GS_DOCTRINE_KEYS,
  GS_AI_DIFFICULTIES, GS_AI_DIFFICULTY_IDS,
} from './data_politics.js';
import {
  GS_RESOURCES, GS_RESOURCE_IDS, GS_RESOURCE_BY_ID, GS_BUILDINGS, GS_BUILDING_BY_ID, GS_TEMPLATES, GS_TEMPLATE_BY_ID,
  GS_TERRAINS, GS_SCENARIOS, GS_SCENARIO_BY_ID, GS_MAP_MODES, GS_VICTORIES, GS_HELP_TOPICS, GS_CULTURES, GS_RELIGIONS, GS_POLICIES,
  GS_COUNTRY_DIFFICULTY, GS_ACHIEVEMENTS, GS_PROJECTS, GS_PROJECT_BY_ID, GS_PROVINCE_ROLES, GS_TRADE_HUB_TIERS, GS_TRADE_HUB_DESCS, GS_LANDMARKS,
  GS_WONDERS, GS_WONDER_BY_ID, GS_GOLDEN_AGES, GS_GOLDEN_AGE, GS_GOLDEN_AGE_BY_ID,
} from './data_world.js';
import {
  countryProvinces, controlledProvinces, getRelation, pairKey, getTreaty, hasTreaty, areAtWar, effectiveModifiers, provinceOutput,
  provinceWeather, provinceClimate, seasonOf, formatDate, dateKey, eraOf, getRankings, countryScore, mapSnapshotAt, provinceWorkforce,
  entryText, provinceSpecialization, provinceTradeHubLevel, provinceIntegration, provinceLandmarks, provinceCultureShare,
} from './state.js';
import { marketPrice, localMarketPrice, buildingCostFor, canPayCost, getBudget, BUDGET_AREAS, BUDGET_LEVEL_NAMES, projectCost, projectDays, projectLevel, tradeRouteProfit, creditRatingOf, crownInvestmentCost } from './economy.js';
import { GS_AUTONOMY_STAGES, GS_INDEPENDENCE_ACTIONS, GS_INVESTMENT, GS_CREDIT } from './data_living.js';
import { autonomyStageOf, highIndependenceProvinces } from './livingworld.js';
import { getEventDef, getEventVars, decisionAvailable } from './politics.js';
import { objectiveProgress, objectivesSummary } from './objectives.js';
import { templateCost, findGeneral, armySummary, provinceDefenseValue, generalAbilities, invasionTargetsFor, SIEGE_PHASE_LABELS, SIEGE_PHASES, OCCUPATION_POLICY_IDS } from './military.js';
import { TREATY_NAMES, diplomaticStatus, evaluateTreaty, evaluatePeace, overlordOf, vassalsOf, validatePeaceTerms, warScoreMarginFor, areRivals, getRivals, getMemories, worldTension, getReputation, provinceSalePrice, getFavor, favorsOf, aiThreatAssessment, activeLoansFor, loanRate, maxLoanAmount, provinceSwapValue, aggressionScore, getSecretTreaties, sanctionsOn, sanctionsBy, hasSanctionBetween, SECRET_TREATY_TYPES, getDiplomaticHistory } from './diplomacy.js';
import { countryDossier, countryCardInfo } from './dossier.js';
import { aiExplain, aiIntentions } from './ai.js';
import { listLoadedMods } from './modding.js';
import { GS_CIVIL_WAR_FACTIONS, GS_SPY_MISSIONS, GS_SPY_MISSION_BY_ID, GS_CITY_IDENTITIES } from './data_history.js';
import { CRISIS_STAGE_LABELS, CIVIL_WAR_ACTION_COSTS, crisisPressure, factionSupport } from './crisis.js';
import { networkOf, missionChance, discoveryRisk, missionAvailable } from './espionage.js';
import { OCCUPATION_POLICIES, SETTLEMENT_TIER_NAMES } from './society.js';
import { renderEmpirePanel, renderTutorial, GS_WORLD_DETAILS, GS_TUTORIALS } from './ui_empires.js';
import { GS_SHORTCUTS, GS_SHORTCUT_GROUPS, GS_SHORTCUT_HELP_TITLE } from './a11y.js';
import { splendourOf, goldenAgeStatus, goldenAgeBlockReason, wonderBlockReason, wonderRequirementText } from './legacy.js';

export const PANELS = [
  { id: 'overview', name: 'Country overview', icon: 'crown', group: 'Realm' },
  { id: 'civilization', name: 'Civilization', icon: 'crown', group: 'Realm' },
  { id: 'politics', name: 'Politics', icon: 'scales', group: 'Realm' },
  { id: 'reforms', name: 'Reforms and movements', icon: 'scales', group: 'Realm' },
  { id: 'factions', name: 'Factions and civil war', icon: 'laurel', group: 'Realm' },
  { id: 'government', name: 'Government', icon: 'throne', group: 'Realm' },
  { id: 'court', name: 'Royal court', icon: 'knight', group: 'Realm' },
  { id: 'focus', name: 'National focus', icon: 'focus', group: 'Realm' },
  { id: 'economy', name: 'Economy', icon: 'coins', group: 'Governance' },
  { id: 'construction', name: 'Construction', icon: 'hammer', group: 'Governance' },
  { id: 'trade', name: 'Trade', icon: 'trade', group: 'Governance' },
  { id: 'industry', name: 'Industry and policy', icon: 'hammer', group: 'Governance' },
  { id: 'research', name: 'Research', icon: 'book', group: 'Governance' },
  { id: 'decisions', name: 'Decisions', icon: 'seal', group: 'Governance' },
  { id: 'diplomacy', name: 'Diplomacy', icon: 'envelope', group: 'Foreign affairs' },
  { id: 'military', name: 'Military', icon: 'swords', group: 'Foreign affairs' },
  { id: 'navy', name: 'Navy', icon: 'anchor', group: 'Foreign affairs' },
  { id: 'logistics', name: 'Logistics', icon: 'wagon', group: 'Foreign affairs' },
  { id: 'intelligence', name: 'Intelligence', icon: 'eye', group: 'Foreign affairs' },
  { id: 'population', name: 'Population', icon: 'people', group: 'Society' },
  { id: 'culture', name: 'Culture', icon: 'lyre', group: 'Society' },
  { id: 'religion', name: 'Religion', icon: 'temple', group: 'Society' },
  { id: 'statistics', name: 'Statistics', icon: 'chart', group: 'Chronicle' },
  { id: 'history', name: 'World history', icon: 'hourglass', group: 'Chronicle' },
  { id: 'legacy', name: 'Legacy', icon: 'laurel', group: 'Chronicle' },
  { id: 'achievements', name: 'Achievements', icon: 'laurel', group: 'Chronicle' },
];

export function gsi(name, cls = '') { return `<i class="gsi gsi-${name}${cls ? ' ' + cls : ''}" aria-hidden="true"></i>`; }
const RES_ICONS = { food: 'wheat', timber: 'timber', stone: 'stone', iron: 'iron', horses: 'knight', tools: 'hammer', cloth: 'tag', salt: 'scales', luxury: 'crown', coal: 'hammer', steel: 'iron' };
function resourceIcon(id) { return gsi(RES_ICONS[id] || 'coin'); }
export function esc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
export function fmt(n, d = 0) { const v = Number(n) || 0; return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }
export function pct(v) { return Math.round((Number(v) || 0) * 100) + '%'; }
function bar(v, max = 100, cls = '') { const p = Math.max(0, Math.min(100, (Number(v) || 0) / max * 100)); return `<div class="gs-bar ${cls}"><span style="width:${p}%"></span></div>`; }
function cmdBtn(label, cmd, cls = '', title = '') { return `<button class="gs-btn ${cls}" data-gs-cmd='${esc(JSON.stringify(cmd))}' ${title ? `title="${esc(title)}"` : ''}>${label}</button>`; }
function actBtn(label, act, data = {}, cls = '', title = '') { const attrs = Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' '); return `<button class="gs-btn ${cls}" data-gs-act="${act}" ${attrs} ${title ? `title="${esc(title)}"` : ''}>${label}</button>`; }
function flag(c, size = 34) {
  const w = Math.round(size * 0.84);
  return `<span class="gs-flag" style="--c1:${c.color};--c2:${c.color2};width:${w}px;height:${size}px" title="${esc(t(c.name))}"><img src="assets/heraldry/${esc(c.id)}.svg" alt=""></span>`;
}
function portrait(c, cls = '') {
  return `<img class="gs-portrait${cls ? ' ' + cls : ''}" src="assets/art/portraits/${esc(c.id)}.jpg" alt="" loading="lazy">`;
}
function panelIcon(ctx, panelId) {
  const p = PANELS.find(x => x.id === panelId);
  return p ? gsi(p.icon) : '';
}
function meOf(ctx) { const id = ctx.game?.playerId ?? ctx.state.playerId; return id ? ctx.state.countries[id] : null; }
function viewCountry(ctx) { return ctx.ui.viewCountry && ctx.state.countries[ctx.ui.viewCountry] ? ctx.state.countries[ctx.ui.viewCountry] : meOf(ctx) || Object.values(ctx.state.countries)[0]; }
function nameOf(ctx, cid) { return t(ctx.state.countries[cid]?.name || cid); }
function provName(ctx, pid) { return t(ctx.state.provinces[pid]?.name || pid); }

const EFFECT_LABELS = {
  foodMult: 'Food output', taxMult: 'Tax income', tradeMult: 'Trade income', buildSpeed: 'Construction speed', researchMult: 'Research speed',
  diploMult: 'Diplomacy', adminMult: 'Administration', armyAtk: 'Army attack', armyDef: 'Army defence', orgMult: 'Organisation', supplyMult: 'Supply capacity',
  navalCap: 'Naval capacity', popGrowth: 'Population growth', devDiscount: 'Development cost', fortMult: 'Fortification', recruitment: 'Recruitment',
  marchSpeed: 'March speed', goldUpkeep: 'Gold upkeep', goldUpkeepDown: 'Upkeep reduction', prestigePerTurn: 'Prestige per month', legitimacyPerTurn: 'Legitimacy per month',
  warExhaustion: 'War exhaustion', production: 'Production', interestDown: 'Interest reduction', armyRecovery: 'Army recovery', armyEquip: 'Army equipment',
  corruptionDown: 'Corruption reduction', ironUp: 'Iron output', stability: 'Stability', legitimacy: 'Legitimacy', unity: 'National unity', cultureInfluence: 'Cultural influence',
  taxRate: 'Tax rate', prestige: 'Prestige', culture: 'Culture', religion: 'Religion', stabilityBonus: 'Stability',
};
const COST_LABELS = { gold: 'Gold', timber: 'Timber', stone: 'Stone', food: 'Food', iron: 'Iron', horses: 'Horses', tools: 'Tools', cloth: 'Cloth', salt: 'Salt', luxury: 'Luxury', coal: 'Coal', steel: 'Steel', manpower: 'Manpower', influence: 'Influence', prestige: 'Prestige' };
const BUDGET_AREA_LABELS = { army: 'Army budget', works: 'Public works budget', court: 'Court and learning budget' };
const BUDGET_AREA_DESC = {
  army: 'Higher levels raise army upkeep but improve drill, organisation recovery and equipment refits.',
  works: 'Higher levels speed construction but raise the upkeep of buildings and public works.',
  court: 'Higher levels cost more but raise research, prestige and administration.',
};
const CYCLE_DESC = {
  Boom: 'Boom: tax and trade income rise, and unrest falls.',
  Stable: 'Stable: tax and trade income follow normal levels.',
  Recession: 'Recession: tax and trade income fall, and unrest grows.',
  Depression: 'Depression: income falls sharply, population shrinks and unrest rises.',
};
const GOAL_LABELS = {
  survive: 'Survive', economic_recovery: 'Economic recovery', food_security: 'Food security', treasury: 'Rebuild treasury', expand: 'Expand',
  military_readiness: 'Military readiness', fortify_border: 'Fortify borders', industrialize: 'Industrialise', diplomatic_network: 'Diplomatic network',
  naval_dominance: 'Naval dominance', research_lead: 'Research lead', self_sufficiency: 'Self-sufficiency', exploit_weakness: 'Exploit weakness',
  stability: 'Stability', develop_homeland: 'Develop homeland', war_economy: 'War economy',
};
const ECONOMY_INTENTS = { balanced: 'Balanced budget', war_footing: 'War footing', recovery: 'Economic recovery', development: 'Development', trade: 'Trade and growth' };
const MILITARY_INTENTS = { peace: 'At peace', defend: 'Defend the realm', attack: 'Press the attack', recover: 'Recover from war', prepare: 'Prepare a campaign', ready: 'Ready to strike', deter: 'Deter threats' };
const DIPLOMACY_INTENTS = { neutral: 'Cautious neutrality', alliances: 'Seek alliances', trade: 'Expand trade', rivals: 'Contest rivals', isolation: 'Stay aloof' };
const SOCIETY_INTENTS = { stable: 'Stable and content', strained: 'Strained', unrest: 'Unrest and crisis', rebuilding: 'Rebuilding after war' };
const INTENT_REASON_LABELS = { war: 'At war', recession: 'Recession', depression: 'Depression', high_unemployment: 'High unemployment', low_living_standards: 'Low living standards', shortages: 'Shortages', low_treasury: 'Low treasury', debt: 'High debt', growth: 'Economic boom' };
const THREAT_LEVELS = { low: 'Low', guarded: 'Guarded', elevated: 'Elevated', high: 'High' };
const THREAT_FACTORS = {
  shared_border: 'Shared border', sea_route: 'Sea route', at_war: 'At war', rival: 'Rival', hostile: 'Hostile relations', friendly: 'Friendly relations',
  treaty: 'Treaty protection', stronger_army: 'Stronger army nearby', larger_army: 'Larger army nearby', weaker_army: 'Weaker army nearby',
  aggressive_ai: 'Aggressive ruler', war_weary: 'War-weary',
};
function effectText(effects, withMods = true) {
  if (!effects) return '';
  const parts = [];
  for (const [k, v] of Object.entries(effects)) {
    if (k === 'mods' || k === 'one' || k === 'estate') continue;
    if (typeof v !== 'number') continue;
    const label = t(EFFECT_LABELS[k] || k);
    const isPct = /Mult|Rate|Bonus|Discount|speed|power|capacity|growth|Up|Down/.test(k) && Math.abs(v) < 5;
    parts.push(`${v > 0 ? '+' : ''}${isPct ? Math.round(v * 100) + '%' : v} ${label}`);
  }
  if (withMods && effects.mods) for (const [k, v] of Object.entries(effects.mods)) parts.push(`${v > 0 ? '+' : ''}${Math.abs(v) < 5 ? Math.round(v * 100) + '%' : v} ${t(EFFECT_LABELS[k] || k)}`);
  if (withMods && effects.localMods) for (const [k, v] of Object.entries(effects.localMods)) parts.push(`${v > 0 ? '+' : ''}${Math.abs(v) < 5 ? Math.round(v * 100) + '%' : v} ${t(EFFECT_LABELS[k] || k)}`);
  if (withMods && effects.one) for (const [k, v] of Object.entries(effects.one)) parts.push(`+${v} ${t(COST_LABELS[k] || k)}`);
  if (effects.estate) for (const [k, v] of Object.entries(effects.estate)) parts.push(`${v > 0 ? '+' : ''}${v} ${t(GS_ESTATES[k]?.name || k)}`);
  return parts.join(' · ');
}
function costText(cost) { return Object.entries(cost || {}).map(([k, v]) => `${v} ${t(COST_LABELS[k] || k)}`).join(', ') || t('None'); }
function modifierLabel(m) {
  const id = String(m?.label || m?.id || '');
  if (id.startsWith('event_')) { const raw = id.slice(6).replace(/_temp$/, ''); const e = getEventDef(raw) || GS_EVENT_BY_ID[raw] || GS_CHAIN_EVENT_BY_ID[raw]; if (e) return e.title; }
  if (id.startsWith('conference_')) return t('International conference') + ' (' + t(id.endsWith('_trade') ? 'Trade' : 'Peace') + ')';
  if (id === 'Recent Succession') return t('Recent Succession');
  if (id.startsWith('decision_')) { const d = GS_DECISION_BY_ID[id.slice(9)]; if (d) return d.name; }
  if (id.startsWith('focus_')) { const f = GS_FOCUS_BY_ID[id.slice(6)]; if (f) return f.name; }
  if (id.startsWith('succession_')) return 'Recent Succession';
  return id;
}
export function tooltipForProvince(state, p) {
  if (!p) return '';
  const c = state.countries[p.owner];
  const out = provinceOutput(state, p);
  const geo = state.world.provinces[p.index];
  const clim = provinceClimate(state, geo?.lat || 50, geo?.lon || 10);
  return `<b>${esc(t(p.name))}</b> — ${esc(t(c?.name || ''))}${p.controller !== p.owner ? ' · ' + t('Occupied') : ''}<br>${t('Population')}: ${fmt(p.population)} · ${t('Terrain')}: ${esc(t(GS_TERRAINS[p.terrain]?.name || p.terrain))} · ${t('Weather')}: ${esc(t(clim.weather))} (${clim.temperature}°C)<br>${t('Income')}: ${fmt(out.tax, 1)} ${t('Gold')} · ${t('Stability')}: ${fmt(p.stability)} · ${t('Living standards')}: ${fmt(p.livingStandard ?? 45)}<br>${t('Supply')}: ${pct(p.supplyRatio ?? 1)} · ${t('Literacy')}: ${pct(p.literacy ?? 0.1)}<br>${t('Autonomy')}: ${fmt(p.culturalAutonomy || 0)} · ${t('Independence movement')}: ${fmt(p.independence || 0)} · ${t('Migration')}: ${(p.migrationNet || 0) > 0 ? '+' : ''}${fmt(p.migrationNet || 0)}`;
}

export function renderTopbar(ctx) {
  const s = ctx.state; const myId = ctx.game?.playerId ?? s.playerId; const c = myId ? s.countries[myId] : null;
  const pop = c ? countryProvinces(s, c.id).reduce((n, p) => n + p.population, 0) : Object.values(s.provinces).reduce((n, p) => n + p.population, 0);
  const unread = s.notifications.filter(n => !n.read && (myId == null || n.countryId === myId || n.countryId === undefined)).length;
  const focus = c ? (c.focus ? GS_FOCUS_BY_ID[c.focus.id] : null) : null;
  const research = c && c.research ? GS_TECH_BY_ID[c.research.id] : null;
  const balance = c && c.economy?.lastMonth ? c.economy.lastMonth.balance : null;
  const wars = c ? s.wars.filter(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id))) : [];
  const tension = worldTension(s);
  const feedPaused = s.paused || !s.speed;
  const cell = (icon, label, value, extra = '', cls = '', tip = '') => `<span class="tb-cell ${cls}" title="${esc(tip || label)}">${gsi(icon)}<span class="tb-cell-text"><span class="tb-k">${esc(t(label))}</span><b>${value}</b></span>${extra}</span>`;
  return `
    ${c ? `<div class="tb-nation">${flag(c, 38)}<div class="tb-nation-text"><div class="tb-name">${esc(t(c.name))}</div><div class="tb-sub">${esc(t(GS_GOVERNMENTS[c.government]?.name || c.government))} · ${esc(t(c.ruler?.name || ''))}</div></div></div>` : `<div class="tb-nation"><div class="tb-nation-text"><div class="tb-name">${t('Observer Mode')}</div><div class="tb-sub">${t('Watch the world unfold')}</div></div></div>`}
    <div class="tb-date" title="${esc(t(eraOf(s.date.year)))} · ${esc(t(GS_SCENARIO_BY_ID[s.scenarioId]?.name || s.scenarioId))}"><div class="tb-date-main">${esc(formatDate(s.date))}</div><div class="tb-sub">${esc(t(GS_SCENARIO_BY_ID[s.scenarioId]?.name || s.scenarioId))}</div></div>
    ${c ? `<div class="tb-res" aria-label="${esc(t('Realm'))} ledger">
      ${cell('coin', 'Treasury', fmt(c.treasury), balance != null ? `<em class="tb-delta ${balance >= 0 ? 'pos' : 'neg'}">${balance >= 0 ? '+' : ''}${fmt(balance, 1)}</em>` : '', 'tb-gold', `${t('Treasury')} · ${t('Monthly balance')}: ${balance != null ? fmt(balance, 1) : '—'}`)}
      ${cell('wheat', 'Food', fmt(c.resources.food), '', c.resources.food < 40 ? 'neg' : '', `${t('Food')} · ${t('Stock')}`)}
      ${cell('timber', 'Timber', fmt(c.resources.timber), '', '', `${t('Timber')} · ${t('Stock')}`)}
      ${cell('stone', 'Stone', fmt(c.resources.stone), '', '', `${t('Stone')} · ${t('Stock')}`)}
      ${cell('iron', 'Iron', fmt(c.resources.iron), '', '', `${t('Iron')} · ${t('Stock')}`)}
      ${cell('people', 'Population', fmt(pop), '', '', `${t('Population')}`)}
      ${cell('scales', 'Stability', `${fmt(c.stability)}%`, '', `tb-stab-cell ${c.stability < 35 ? 'bad' : c.stability > 65 ? 'good' : ''}`, `${t('Stability')}`)}
    </div>` : `<div class="tb-res tb-res-empty"><span class="tb-observer-note">${esc(t(GS_SCENARIO_BY_ID[s.scenarioId]?.objective || ''))}</span></div>`}
    <div class="tb-obj">${c ? `
      <span class="tb-status">${gsi('laurel')}<span class="tb-k">${t('National focus')}</span><b>${focus ? `${esc(t(focus.name))} <em>${Math.round(c.focus.progress)}/${focus.days} ${t('days')}</em>` : esc(t('None'))}</b></span>
      <span class="tb-status">${gsi('book')}<span class="tb-k">${t('Research')}</span><b>${research ? `${esc(t(research.name))} <em>${Math.round(c.research.progress)}/${research.days} ${t('days')}</em>` : esc(t('None'))}</b></span>
      <span class="tb-status tb-diplo ${wars.length ? 'war' : ''}" title="${t('International tension')} ${fmt(tension, 0)}">${gsi('alert')}<span class="tb-k">${t('Diplomacy')}</span><b>${wars.length ? `${wars.length} ${t('At war')}` : t('At peace')}${wars.length ? ` <em>${t('War exhaustion')} ${fmt(c.warExhaustion, 0)}%</em>` : ''}</b></span>` : `<span class="tb-status"><span class="tb-k">${t('Scenario')}</span><b>${esc(t(GS_SCENARIO_BY_ID[s.scenarioId]?.objective || ''))}</b></span>`}</div>
    <div class="tb-time">
      <button type="button" class="tb-btn tb-play ${s.paused ? 'on' : ''}" data-gs-cmd='${esc(JSON.stringify({ type: 'togglePause' }))}' title="${t('Pause or resume')} (Space)" aria-label="${t('Pause or resume')}" aria-pressed="${s.paused ? 'true' : 'false'}">${s.paused ? gsi('play') : gsi('pause')}</button>
      <span class="tb-speeds" role="group" aria-label="${t('Speed')}">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="tb-btn speed ${!s.paused && s.speed === n ? 'on' : ''}" data-gs-cmd='${esc(JSON.stringify({ type: 'setSpeed', speed: n }))}' title="${t('Speed')} ${n}" aria-label="${t('Speed')} ${n}" aria-pressed="${!s.paused && s.speed === n ? 'true' : 'false'}">${n}×</button>`).join('')}</span>
      ${feedPaused ? `<span class="tb-paused">${t('Paused')}</span>` : ''}
    </div>
    <div class="tb-actions">
      <span class="tb-view-pair"><button type="button" class="tb-btn ${!ctx.ui.mode3d ? 'on' : ''}" data-gs-act="view-2d" title="${t('Top-down 2D political map')}" aria-label="${t('Top-down 2D political map')}" aria-pressed="${!ctx.ui.mode3d ? 'true' : 'false'}">${gsi('map2d')}<span>2D</span></button><button type="button" class="tb-btn ${ctx.ui.mode3d ? 'on' : ''}" data-gs-act="view-3d" title="${t('3D world view')}" aria-label="${t('3D world view')}" aria-pressed="${ctx.ui.mode3d ? 'true' : 'false'}">${gsi('map3d')}<span>3D</span></button></span>
      <button type="button" class="tb-btn tb-icon ${unread ? 'bell-on' : ''}" data-gs-act="notifications" title="${t('Notifications')}" aria-label="${t('Notifications')}">${gsi('bell')}${unread ? `<span class="tb-badge">${unread}</span>` : ''}</button>
      <button type="button" class="tb-btn tb-icon" data-gs-act="save-modal" title="${t('Saves')} (Shift + S)" aria-label="${t('Saves')}">${gsi('save')}</button>
      <button type="button" class="tb-btn tb-icon" data-gs-act="help-modal" title="${t('Help')} (H / ?)" aria-label="${t('Help')}">${gsi('help')}</button>
      <button type="button" class="tb-btn tb-icon" data-gs-act="settings-modal" title="${t('Settings')}" aria-label="${t('Settings')}">${gsi('settings')}</button>
      <button type="button" class="tb-btn tb-icon danger" data-gs-act="exit-menu" title="${t('Return to main menu')}" aria-label="${t('Return to main menu')}">${gsi('close')}</button>
    </div>`;
}

export function renderNav(ctx) {
  let lastGroup = null;
  return PANELS.map(p => {
    const groupHead = p.group && p.group !== lastGroup ? `<div class="nav-group" role="presentation"><span>${esc(t(p.group))}</span></div>` : '';
    lastGroup = p.group;
    const on = ctx.ui.panel === p.id;
    return `${groupHead}<button type="button" class="nav-btn ${on ? 'on' : ''}" data-gs-act="panel" data-panel="${p.id}" title="${esc(t(p.name))}"${on ? ' aria-current="page"' : ''}>${gsi(p.icon)}<em>${esc(t(p.name))}</em></button>`;
  }).join('');
}

export function renderLegend(ctx) {
  const mode = ctx.ui.mapMode; const items = ctx.ui.legend || [];
  const desc = GS_MAP_MODES.find(m => m.id === mode)?.desc || '';
  const histYear = ctx.state?.settings?.historyYear; const histSnap = histYear != null ? mapSnapshotAt(ctx.state, histYear) : null;
  return `<div class="legend-title">${esc(t(GS_MAP_MODES.find(m => m.id === mode)?.name || mode))}</div><div class="legend-desc">${esc(t(desc))}</div>${histSnap ? `<div class="gs-note warn small">${esc(t('Historical map'))}: ${histSnap.year}</div>` : ''}<div class="legend-items">${items.map(i => `<span><i style="background:${i.color}"></i>${esc(t(i.label))}</span>`).join('')}</div>`;
}

// ------------------------------------------------------------------ province panel
export function renderProvincePanel(ctx) {
  const s = ctx.state; const p = s.provinces[ctx.ui.selProvince];
  if (!p) return `<div class="panel-pad"><p>${t('Select a province on the map.')}</p></div>`;
  const owner = s.countries[p.owner], ctrl = s.countries[p.controller]; const out = provinceOutput(s, p);
  const geo = s.world.provinces[p.index]; const clim = provinceClimate(s, geo?.lat || 50, geo?.lon || 10); const weather = clim.weather;
  const wf = provinceWorkforce(p); const terrain = GS_TERRAINS[p.terrain] || {};
  const me = meOf(ctx); const own = me && p.owner === me.id && p.controller === me.id;
  const queue = (me?.construction || []).filter(x => x.provinceId === p.id);
  const b = p.buildings || {};
  const roleId = provinceSpecialization(p); const role = GS_PROVINCE_ROLES[roleId] || {};
  const hub = provinceTradeHubLevel(p); const integ = provinceIntegration(s, p);
  const landmarks = provinceLandmarks(p); const mig = p.migrationNet || 0;
  const stage = autonomyStageOf(p); const indep = p.independence || 0;
  const investCost = me ? crownInvestmentCost(s, me, p) : GS_INVESTMENT.baseCost;
  const investLevel = Math.floor(p.investment || 0);
  const hereArmies = s.armies.filter(a => a.province === p.id && a.strength > 0.1);
  const hereFleets = s.fleets.filter(f => f.province === p.id);
  const buildList = GS_BUILDINGS.map(def => {
    const cost = me ? buildingCostFor(s, me, def, p) : def.cost; const lvl = b[def.id] || 0; const max = def.maxLevel || 1;
    const clickable = me && own;
    return `<div class="gs-row-card">
      <div><b>${esc(t(def.name))}</b> <span class="muted">${lvl}/${max}</span><div class="muted small">${esc(t(def.desc))}</div>
      <div class="small">${t('Cost')}: ${esc(costText(cost))} · ${t('Time')}: ${def.days} ${t('days')} · ${esc(effectText(def.effects))}</div></div>
      <div>${clickable ? cmdBtn(t('Build'), { type: 'build', provinceId: p.id, buildingId: def.id }, lvl >= max ? 'off' : '') : ''}</div>
    </div>`;
  }).join('');
  return `<div class="panel-pad">
    <div class="prov-head"><div><h3>${esc(t(p.name))}</h3><div class="muted">${esc(t(owner?.name || ''))}${p.controller !== p.owner ? ` · ${t('Controlled by')} ${esc(t(ctrl?.name || ''))}` : ''} ${p.capital ? '· ★ ' + t('Capital') : ''} · ${actBtn(t('Inspect realm'), 'view-country', { id: p.owner }, 'tiny')}</div></div>${flag(owner)}</div>
    ${p.controller !== p.owner ? `<div class="gs-note warn">${t('This province is occupied. Ownership changes only through a peace treaty or a valid political decision.')}</div>` : ''}
    <div class="gs-grid2">
      <div><span class="muted">${t('Terrain')}</span><b>${esc(t(GS_TERRAINS[p.terrain]?.name || p.terrain))}</b></div>
      <div><span class="muted">${t('Weather')}</span><b>${esc(t(weather))} · ${clim.temperature}°C · ${esc(t(seasonOf(s.date)))}</b></div>
      <div><span class="muted">${t('Climate')}</span><b>${esc(t(clim.zone))}</b></div>
      <div><span class="muted">${t('Population')}</span><b>${fmt(p.population)}</b></div>
      <div><span class="muted">${t('Living standards')}</span><b>${fmt(p.livingStandard ?? 45, 1)} / 100</b></div>
      <div><span class="muted">${t('Literacy')}</span><b>${pct(p.literacy ?? 0.1)}</b></div>
      <div><span class="muted">${t('Unemployment')}</span><b>${pct(p.unemployment ?? 0.06)}</b></div>
      <div><span class="muted">${t('Workforce')}</span><b>${fmt(wf.workforce)} (${fmt(wf.employed)} ${t('employed')})</b></div>
      <div><span class="muted">${t('Education')}</span><b>${fmt(wf.education)} / 100</b></div>
      <div><span class="muted">${t('Urban / rural')}</span><b>${fmt(wf.urban)} / ${fmt(wf.rural)}</b></div>
      <div><span class="muted">${t('Industry')}</span><b>${fmt(p.industry ?? 0, 2)}</b></div>
      <div><span class="muted">${t('Culture')}</span><b>${esc(t(GS_CULTURES[p.culture]?.name || p.culture))}</b></div>
      <div><span class="muted">${t('Religion')}</span><b>${esc(t(GS_RELIGIONS[p.religion]?.name || p.religion))}</b></div>
      <div><span class="muted">${t('Resource')}</span><b>${esc(t(GS_RESOURCE_BY_ID[p.resource === 'grain' || p.resource === 'fish' ? 'food' : p.resource]?.name || p.resource))}</b></div>
      <div><span class="muted">${t('Development')}</span><b>${fmt(p.development, 1)} / 10</b></div>
      <div><span class="muted">${t('Infrastructure')}</span><b>${fmt(p.infrastructure, 2)}</b></div>
      <div><span class="muted">${t('Fortification')}</span><b>${fmt(p.fortification, 1)}</b></div>
      <div><span class="muted">${t('Port')}</span><b>${geo?.coastal ? (p.buildings.port ? t('Harbour') : t('Coastal')) : t('Inland')}</b></div>
      <div><span class="muted">${t('Local stability')}</span><b>${fmt(p.stability)}% ${bar(p.stability)}</b></div>
      <div><span class="muted">${t('Supply')}</span><b>${pct(p.supplyRatio ?? 1)} (${fmt(p.supplyDemand || 0, 1)}/${fmt(p.supplyCap || 0, 1)})</b></div>
      <div><span class="muted">${t('Tax income')}</span><b>${fmt(out.tax, 2)} ${t('Gold')}</b></div>
      <div><span class="muted">${t('Trade income')}</span><b>${fmt(out.trade, 2)} ${t('Gold')}</b></div>
      <div><span class="muted">${t('Food output')}</span><b>${fmt(out.food, 1)}</b></div>
      <div><span class="muted">${t('Strategic value')}</span><b>${fmt(p.strategicValue + p.fortification * 2, 1)}</b></div>
      <div><span class="muted">${t('Devastation')}</span><b>${fmt(p.devastation || 0)}%</b></div>
      <div><span class="muted">${t('Garrison defence')}</span><b>${fmt(provinceDefenseValue(s, p), 1)}</b></div>
      <div><span class="muted">${t('Entrenchment')}</span><b>${fmt(p.entrenchment || 0)}%</b></div>
      <div><span class="muted">${t('Autonomy')}</span><b>${fmt(p.culturalAutonomy || 0)} / 100 · ${esc(t(stage.name))}</b></div>
      <div><span class="muted">${t('Crown investment')}</span><b>${investLevel} / ${GS_INVESTMENT.maxLevel}</b></div>
      <div><span class="muted">${t('Reconstruction')}</span><b>${fmt(p.rebuildProgress ?? 100)}%</b></div>
    </div>
    <div class="gs-sec-title">${t('Regional profile')}</div>
    <div class="gs-card">
      <div class="gs-row"><b>${gsi('seal')} ${esc(t(role.name || ''))}</b><span class="chip gold">${esc(t(GS_TRADE_HUB_TIERS[hub] || ''))} · ${t('Trade hub')} ${hub + 1}/5</span></div>
      <div class="small muted">${esc(t(role.desc || ''))}</div>
      <div class="small muted">${esc(t(GS_TRADE_HUB_DESCS[hub] || ''))}</div>
      <div class="gs-grid2" style="margin-top:5px">
        <div><span class="muted">${t('Regional integration')}</span><b>+${Math.round(integ * 100)}% ${t('economy and trade')}</b></div>
        <div><span class="muted">${t('Net migration')}</span><b class="${mig >= 0 ? 'good' : 'bad'}">${mig > 0 ? '+' : ''}${fmt(mig)}</b></div>
        <div><span class="muted">${t('Arrivals / departures')}</span><b>${fmt(p.migrationIn || 0)} / ${fmt(p.migrationOut || 0)}</b></div>
        <div><span class="muted">${t('Refugees in / out')}</span><b>${fmt(p.refugeeIn || 0)} / ${fmt(p.refugeesOut || 0)}</b></div>
        <div><span class="muted">${t('Crown investment')}</span><b>${investLevel} / ${GS_INVESTMENT.maxLevel}</b></div>
        <div><span class="muted">${t('Independence movement')}</span><b class="${indep >= 50 ? 'bad' : indep >= 25 ? '' : 'good'}">${fmt(indep)} / 100</b></div>
      </div>
      ${bar(indep, 100, indep >= 50 ? 'bad' : indep >= 25 ? '' : 'good')}
      <div class="small muted">${esc(t(stage.desc))}</div>
      ${landmarks.length ? `<div class="chips" style="margin-top:5px">${landmarks.map(id => `<span class="chip gold" title="${esc(t(GS_LANDMARKS[id]?.desc || ''))}">${gsi('laurel')} ${esc(t(GS_LANDMARKS[id]?.name || id))}</span>`).join('')}</div>` : ''}
      ${own ? `<div class="gs-actions wrap" style="margin-top:6px">${cmdBtn(t('Grant home rule') + ' (' + GS_INDEPENDENCE_ACTIONS.homeRule.gold + ' ' + t('Gold') + ', ' + GS_INDEPENDENCE_ACTIONS.homeRule.influence + ' ' + t('Influence') + ')', { type: 'grantHomeRule', provinceId: p.id }, indep >= 25 ? 'primary' : '', t('Raises cultural autonomy and calms the independence movement.'))}${cmdBtn(t('Suppress movement') + ' (' + GS_INDEPENDENCE_ACTIONS.suppress.gold + ' ' + t('Gold') + ', ' + GS_INDEPENDENCE_ACTIONS.suppress.influence + ' ' + t('Influence') + ')', { type: 'suppressMovement', provinceId: p.id }, 'danger', t('Lowers independence quickly but raises cultural tension.'))}${investLevel < GS_INVESTMENT.maxLevel ? cmdBtn(t('Crown investment') + ' (' + investCost + ' ' + t('Gold') + ')', { type: 'investProvince', provinceId: p.id }, '', t(GS_INVESTMENT.desc)) : ''}</div>` : ''}
    </div>
    <div class="gs-note small">${gsi('compass')} <span><b>${t('Geography')}:</b> ${terrain.desc ? esc(t(terrain.desc)) + ' ' : ''}${t('Construction cost')} ×${fmt(terrain.build ?? 1, 1)} · ${t('Defence')} ×${fmt(terrain.defense ?? 1, 1)} · ${t('Supply')} ×${fmt(terrain.supply ?? 1, 1)}${geo?.coastal ? ' · ' + t('Coastal province') : ''}</span></div>
    <div class="gs-sec-title">${t('Neighbouring provinces')}</div>
    <div class="chips">${(geo?.neighbors || []).map(i => { const q = s.world.provinces[i]; return `<button class="chip" data-gs-act="select-province" data-id="${q.id}">${esc(t(s.provinces[q.id]?.name || q.name))}</button>`; }).join('')}</div>
    ${(geo?.seaNeighbors || []).length ? `<div class="chips">${geo.seaNeighbors.map(i => { const q = s.world.provinces[i]; return `<button class="chip sea" data-gs-act="select-province" data-id="${q.id}">⚓ ${esc(t(s.provinces[q.id]?.name || q.name))}</button>`; }).join('')}</div>` : ''}
    <div class="gs-sec-title">${t('Present forces')}</div>
    ${hereArmies.length ? hereArmies.map(a => `<div class="gs-row-card"><span>${flag(s.countries[a.country], 22)} <b>${esc(a.name)}</b> — ${fmt(a.strength, 1)} ${t('regiments')}, ${t('Supply')} ${fmt(a.supply)}%</span><span>${a.country === (ctx.game?.playerId ?? s.playerId) ? actBtn(t('Select'), 'select-army', { id: a.id }, 'tiny') : ''}</span></div>`).join('') : `<div class="muted small">${t('No armies here.')}</div>`}
    ${hereFleets.length ? `<div class="chips">${hereFleets.map(f => `<span class="chip">⚓ ${esc(f.name)} (${f.ships} / ${f.transports})</span>`).join('')}</div>` : ''}
    ${me && ctx.ui.selArmy && own && hereArmies.every(a => a.country !== me.id || a.id !== ctx.ui.selArmy) ? `<div class="gs-actions">${cmdBtn(t('Move selected army here'), { type: 'moveArmy', armyId: ctx.ui.selArmy, provinceId: p.id }, 'primary')}</div>` : ''}
    ${me && ctx.ui.selArmy && !own ? `<div class="gs-actions">${cmdBtn(t('Move selected army here'), { type: 'moveArmy', armyId: ctx.ui.selArmy, provinceId: p.id }, 'primary')}</div>` : ''}
    ${(() => {
      const idDef = p.identity ? GS_CITY_IDENTITIES[p.identity] : null;
      const tierName = SETTLEMENT_TIER_NAMES[Math.max(0, Math.min(3, (p.settlementTier || 1) - 1))];
      const mins = p.minorities || [];
      const meOwn = me && p.owner === me.id && p.controller === me.id;
      return `<div class="gs-sec-title">${t('Culture and society')}</div>
    <div class="gs-card">
      <div class="gs-grid2">
        <div><span class="muted">${t('Settlement')}</span><b>${esc(t(tierName))}</b></div>
        <div><span class="muted">${t('City identity')}</span><b>${idDef ? `${esc(t(idDef.name))}${p.identitySinceYear ? ` <span class="muted small">(${p.identitySinceYear})</span>` : ''}` : t('None')}</b></div>
        <div><span class="muted">${t('Cultural autonomy')}</span><b>${fmt(p.culturalAutonomy || 0)} / 100</b></div>
        <div><span class="muted">${t('Cultural tension')}</span><b class="${(p.culturalTension || 0) > 45 ? 'bad' : ''}">${fmt(p.culturalTension || 0)} / 100</b></div>
        <div><span class="muted">${t('Majority culture')}</span><b>${esc(t(GS_CULTURES[p.culture]?.name || p.culture))} ${pct(provinceCultureShare(p, p.culture))}</b></div>
        <div><span class="muted">${t('Resistance')}</span><b class="${(p.resistance || 0) > 45 ? 'bad' : ''}">${fmt(p.resistance || 0)} / 100</b></div>
      </div>
      ${idDef ? `<div class="small muted">${esc(t(idDef.desc))}</div>` : ''}
      ${mins.length ? `<div class="small" style="margin-top:4px">${t('Minorities')}: ${mins.map(m => `<span class="chip tiny">${esc(t(GS_CULTURES[m.culture]?.name || m.culture))} ${pct(m.share || 0)}</span>`).join(' ')}</div>` : `<div class="small muted">${t('No significant minorities.')}</div>`}
      ${p.siege ? `<div class="gs-note warn small">${t('Siege')}: ${esc(t(SIEGE_PHASE_LABELS[p.siege.phase] || p.siege.phase))} · ${fmt(p.siege.progress || 0)}% · ${t('Attacker')}: ${esc(nameOf(ctx, p.siege.attacker))}</div>` : ''}
      ${meOwn && (mins.length || p.culture !== (me?.culture || p.culture)) && (p.culturalAutonomy || 0) < 85 ? `<div class="gs-actions">${cmdBtn(t('Grant cultural autonomy'), { type: 'grantCulturalAutonomy', provinceId: p.id }, 'tiny')}</div>` : ''}
    </div>`;
    })()}
    <div class="gs-sec-title">${t('Province history')}</div>
    ${(p.history && p.history.length) ? `<div class="hist-list">${p.history.slice(-8).reverse().map(h => `<div class="hist-row"><span class="hist-date">${esc(h.date)}</span><span class="chip tiny-chip">${esc(t(h.type))}</span><span>${esc(entryText(h))}</span></div>`).join('')}</div>` : `<div class="muted small">${t('No local history recorded yet.')}</div>`}
    <div class="gs-sec-title">${t('Buildings')} <span class="muted">${own ? t('Manage construction') : t('Owned provinces only')}</span></div>
    ${own ? `<div class="gs-actions">${cmdBtn(t('Develop province'), { type: 'developProvince', provinceId: p.id }, 'primary', t('Raise development, economy, agriculture and infrastructure.'))}</div>` : ''}
    ${queue.length ? `<div class="muted small">${t('Construction queue')}: ${queue.map(q => `${esc(t(GS_BUILDING_BY_ID[q.type]?.name || q.type))} ${Math.round(q.progress)}/${q.days}`).join(' · ')}</div>` : ''}
    ${buildList}
  </div>`;
}

// ------------------------------------------------------------------ overview
function renderOverview(ctx) {
  const s = ctx.state; const c = viewCountry(ctx); if (!c) return '';
  const provs = countryProvinces(s, c.id), ctrl = controlledProvinces(s, c.id);
  const pop = provs.reduce((n, p) => n + p.population, 0);
  const popCtrl = ctrl.reduce((n, p) => n + p.population, 0);
  const armies = s.armies.filter(a => a.country === c.id); const armyStr = armies.reduce((n, a) => n + a.strength, 0);
  const fleets = s.fleets.filter(f => f.country === c.id);
  const wars = s.wars.filter(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  const allies = s.diplomacy.treaties.filter(x => x.type === 'alliance' && (x.a === c.id || x.b === c.id));
  const mods = effectiveModifiers(s, c.id);
  const rels = Object.values(s.countries).filter(o => o.id !== c.id).map(o => ({ o, r: getRelation(s, c.id, o.id), st: diplomaticStatus(s, c.id, o.id) })).sort((a, b) => b.r - a.r);
  const focus = c.focus ? GS_FOCUS_BY_ID[c.focus.id] : null;
  const techBranchCount = new Set(Object.keys(c.techs || {}).map(id => GS_TECH_BY_ID[id]?.branch).filter(Boolean)).size;
  const rank = getRankings(s).findIndex(r => r.id === c.id) + 1;
  const relLabel = { war: 'At war', alliance: 'Alliance', vassal: 'Vassal', overlord: 'Overlord', access: 'Military access', marriage: 'Royal marriage', guarantee: 'Guarantee', trade: 'Trade agreement', truce: 'Non-aggression pact', peace: 'Peace', self: 'Self', partnership: 'Strategic partnership', company: 'Joint trading company', infrastructure_pact: 'Joint infrastructure pact', federation: 'Federation', defensive_pact: 'Defensive pact' };
  return `<div class="panel-pad overview-panel">
    <div class="ov-hero" style="--c:${c.color}">
      <div class="ov-portrait-frame">${portrait(c)}</div>
      <div class="ov-identity">
        <div class="ov-kicker">${gsi('crown')} ${t('Country overview')}</div>
        <h3>${esc(t(c.name))}</h3>
        <div class="ov-byline">${esc(t(c.short || c.name))} · ${t('Rank')} #${rank || '-'} · ${esc(t(c.personality || ''))}</div>
        <div class="ov-ruler">${esc(c.ruler.name)} <span>${esc(c.dynasty)} · ${t('Age')} ${c.ruler.age}</span></div>
        <div class="ov-tags"><span class="chip gold">${gsi('crownSmall')} ${esc(t(GS_GOVERNMENTS[c.government]?.name || c.government))}</span><span class="chip">${gsi('crown')} ${t('Rank')} #${rank || '-'}</span><span class="chip">${gsi('scales')} ${t('AI difficulty')}: ${esc(t(GS_AI_DIFFICULTIES[s.settings?.difficulty]?.name || 'Standard'))}</span></div>
      </div>
      <div class="ov-arms">${flag(c, 78)}</div>
    </div>
    <div class="ov-stat-strip">
      <div><span>${t('Prestige')}</span><b>${fmt(c.prestige, 1)}</b></div>
      <div><span>${t('Population')}</span><b>${fmt(pop)}</b></div>
      <div><span>${t('Treasury')}</span><b class="${c.treasury < 0 ? 'bad' : ''}">${fmt(c.treasury)}</b></div>
      <div><span>${t('Military strength')}</span><b>${fmt(armyStr, 1)}</b></div>
      <div><span>${t('Stability')}</span><b class="${c.stability < 35 ? 'bad' : c.stability > 65 ? 'good' : ''}">${fmt(c.stability)}%</b></div>
      <div><span>${t('Provinces owned / controlled')}</span><b>${provs.length} / ${ctrl.length}</b></div>
    </div>
    <div class="ov-actions">${actBtn(gsi('focus') + ' ' + t('Focus capital'), 'focus-capital', {}, 'primary')}${actBtn(gsi('knight') + ' ' + t('Inspect capital') + ' · ' + esc(provName(ctx, c.capital)), 'select-province', { id: c.capital })}</div>
    <div class="gs-note">${t('Click any country on the map or in Diplomacy to inspect it. Country traits and active modifiers shape every calculation.')}</div>
    ${(() => { const cyc = c.cycle || { phase: 'Stable', momentum: 0, outputIndex: 100 }; const os = objectivesSummary(c); return `
    <div class="gs-sec-title">${t('National objectives')} <span class="muted">${os.done}/${os.total} ${t('complete')}</span></div>
    ${(c.objectives || []).map(o => { const pr = objectiveProgress(s, c, o); return `<div class="gs-card ${o.done ? 'done' : ''}"><div class="gs-row"><b>${esc(t(o.title))}</b><span class="chip ${o.done ? 'gold' : ''}">${o.done ? t('Completed') : `${fmt(pr.value, pr.value % 1 ? 1 : 0)} / ${fmt(o.target, o.target % 1 ? 1 : 0)}`}</span></div>${bar(o.done ? 100 : pr.pct, 100, o.done ? 'good' : '')}<div class="small muted">${esc(t(o.desc))}${o.reward ? ` · ${t('Reward')}: ${o.reward.gold} ${t('Gold')}, +${o.reward.prestige} ${t('Prestige')}, +${o.reward.influence} ${t('Influence')}` : ''}</div></div>`; }).join('')}
    <div class="gs-sec-title">${t('Economic cycle')} · ${esc(t(cyc.phase))}</div>
    <div class="gs-card"><div class="gs-row"><b>${esc(t(cyc.phase))}</b><span class="small muted">${t('Momentum')} ${cyc.momentum > 0 ? '+' : ''}${fmt(cyc.momentum, 1)}% · ${t('Output index')} ${fmt(cyc.outputIndex, 1)}</span></div><div class="small muted">${esc(t(CYCLE_DESC[cyc.phase] || CYCLE_DESC.Stable))}</div></div>`; })()}
    <div class="gs-note small">${t('Diplomatic reputation')}: <b>${fmt(getReputation(c), 0)} / 100</b> · ${t('The economic cycle follows real output, war exhaustion, devastation and debt.')}</div>
    <div class="gs-sec-title">${t('Realm')} <span class="muted">${esc(t(c.ruler.name))} · ${esc(c.dynasty)}</span></div>
    <div class="gs-grid2">
      <div><span class="muted">${t('Government')}</span><b>${esc(t(GS_GOVERNMENTS[c.government]?.name || c.government))}</b></div>
      <div><span class="muted">${t('Ruler')}</span><b>${esc(c.ruler.name)} (${c.ruler.age}) · ${esc(c.dynasty)}</b></div>
      <div><span class="muted">${t('Capital')}</span><b>${esc(provName(ctx, c.capital))}</b></div>
      <div><span class="muted">${t('Population')}</span><b>${fmt(pop)} (${t('controlled')}: ${fmt(popCtrl)})</b></div>
      <div><span class="muted">${t('Treasury')}</span><b>${fmt(c.treasury)} ${t('Gold')}</b></div>
      <div><span class="muted">${t('Monthly balance')}</span><b class="${(c.economy.lastMonth?.balance || 0) < 0 ? 'bad' : 'good'}">${c.economy.lastMonth ? `${fmt(c.economy.lastMonth.balance, 1)} ${t('Gold')}` : '—'}</b></div>
      <div><span class="muted">${t('Military strength')}</span><b>${fmt(armyStr, 1)} ${t('regiments')} · ${fleets.length} ${t('fleets')}</b></div>
      <div><span class="muted">${t('Stability')}</span><b>${fmt(c.stability)}% ${bar(c.stability, 100, c.stability < 35 ? 'bad' : c.stability > 65 ? 'good' : '')}</b></div>
      <div><span class="muted">${t('Legitimacy')}</span><b>${fmt(c.legitimacy)}% ${bar(c.legitimacy)}</b></div>
      <div><span class="muted">${t('National unity')}</span><b>${fmt(c.unity)}%</b></div>
      <div><span class="muted">${t('War exhaustion')}</span><b>${fmt(c.warExhaustion)}%</b></div>
      <div><span class="muted">${t('Culture')} / ${t('Religion')}</span><b>${esc(t(GS_CULTURES[c.culture]?.name || c.culture))} / ${esc(t(GS_RELIGIONS[c.religion]?.name || c.religion))}</b></div>
      <div><span class="muted">${t('Technology progress')}</span><b>${Object.keys(c.techs || {}).length} ${t('known')} · ${techBranchCount} ${t('branches')}</b></div>
      <div><span class="muted">${t('National focus')}</span><b>${focus ? `${esc(t(focus.name))} ${Math.round(c.focus.progress)}/${focus.days}` : esc(t('None'))}</b></div>
      <div><span class="muted">${t('Credit rating')}</span><b>${esc(c.creditRating || creditRatingOf(s, c).id)} · ${(c.bonds || []).length} ${t('bonds')}</b></div>
      <div><span class="muted">${t('Reconstruction')}</span><b>${c.reconstruction?.active ? `${fmt(c.reconstruction.provinces || 0)} ${t('provinces')}` : t('None')}</b></div>
      <div><span class="muted">${t('War toll')}</span><b>${c.warToll?.active ? t('Prolonged war') : t('None')}</b></div>
      <div><span class="muted">${t('Independence pressure')}</span><b>${fmt(provs.reduce((n, p) => Math.max(n, p.independence || 0), 0))} / 100</b></div>
    </div>
    <div class="gs-sec-title">${t('National ideas and modifiers')}</div>
    <div class="chips">${(c.traits || []).map(tid => { const d = GS_TRAITS[tid]; return d ? `<span class="chip gold" title="${esc(t(d.desc))}">${gsi('laurel')} ${esc(t(d.name))}</span>` : ''; }).join('')}</div>
    ${(c.modifiers || []).length ? `<div class="chips">${c.modifiers.map(m => `<span class="chip" title="${esc(effectText({ mods: m.mods }, false))}">${esc(t(modifierLabel(m)))}${m.expiresDay ? ` (${Math.max(0, m.expiresDay - s.dayCount)}d)` : ''}</span>`).join('')}</div>` : ''}
    <div class="small muted">${t('Active modifiers')}: ${Object.entries(mods).filter(([k, v]) => v && k !== 'taxRate').slice(0, 10).map(([k, v]) => `${t(EFFECT_LABELS[k] || k)} ${v > 0 ? '+' : ''}${Math.abs(v) < 5 ? Math.round(v * 100) + '%' : fmt(v, 1)}`).join(' · ') || t('None')}</div>
    <div class="gs-sec-title">${t('Active wars')} <span class="muted">${wars.length}</span></div>
    ${wars.length ? wars.map(w => { const margin = warScoreMarginFor(s, w, c.id); return `<div class="gs-row-card"><span>${gsi('swords')} <b>${esc(w.reason)}</b> · ${t('War score')} ${fmt(margin, 0)} · ${t('since')} ${esc(w.startDate)}</span></div>`; }).join('') : `<div class="muted small">${t('At peace.')}</div>`}
    <div class="gs-sec-title">${t('Diplomatic relations')}</div>
    <div class="rel-list">${rels.map(x => `<div class="rel-row">${flag(x.o, 22)}<span class="rel-name">${esc(t(x.o.name))} <em class="muted">${esc(t(relLabel[x.st] || x.st))}</em></span><span class="rel-val ${x.r >= 25 ? 'good' : x.r <= -25 ? 'bad' : ''}">${x.r > 0 ? '+' : ''}${Math.round(x.r)}</span></div>`).join('')}</div>
    <div class="gs-sec-title">${t('Alliances')}: ${allies.length}</div>
  </div>`;
}

// ------------------------------------------------------------------ politics & government
function renderPolitics(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return `<div class="panel-pad"><p>${t('Observer Mode: choose a country in a new game to govern.')}</p></div>`;
  const met = [
    ['Stability', c.stability], ['Legitimacy', c.legitimacy], ['Public approval', c.approval], ['National unity', c.unity],
    ['Government authority', c.authority], ['Administrative efficiency', c.adminEfficiency], ['Corruption', c.corruption], ['Internal unrest', c.unrest],
    ['Political influence', c.influence], ['Tolerance', c.tolerance],
  ];
  return `<div class="panel-pad">
    <h3>${t('Politics')}</h3>
    <div class="stat-grid">${met.map(([k, v]) => `<div class="stat-mini"><span class="muted">${esc(t(k))}</span><b>${fmt(v)}%</b>${bar(v, 100, (k === 'Corruption' || k === 'Internal unrest') ? 'bad' : '')}</div>`).join('')}</div>
    <div class="gs-sec-title">${t('Estates and factions')}</div>
    <table class="gs-tbl"><thead><tr><th>${t('Estate')}</th><th>${t('Influence')}</th><th>${t('Loyalty')}</th><th>${t('Wealth')}</th></tr></thead><tbody>
      ${GS_ESTATE_KEYS.map(k => { const e = c.estates[k], d = GS_ESTATES[k]; return `<tr title="${esc(t(d.desc))}"><td><b>${esc(t(d.name))}</b></td><td>${fmt(e.influence)}</td><td>${fmt(e.loyalty)} ${bar(e.loyalty, 100, e.loyalty < 35 ? 'bad' : e.loyalty > 65 ? 'good' : '')}</td><td>${fmt(e.wealth)}</td></tr>`; }).join('')}
    </tbody></table>
    <div class="gs-note small">${t('Policies affect estates differently. Raising taxes or centralising power wins gold and authority but costs loyalty.')}</div>
    <div class="gs-sec-title">${t('Laws and national policies')}</div>
    ${GS_LAWS.map(cat => { const cur = c.laws[cat.id]; const opt = cat.options.find(o => o.id === cur) || cat.options[0]; return `<label class="gs-field"><span>${esc(t(cat.name))}</span><select data-gs-change="law" data-category="${cat.id}">${cat.options.map(o => `<option value="${o.id}" ${o.id === cur ? 'selected' : ''}>${esc(t(o.name))}</option>`).join('')}</select></label><div class="small muted law-desc">${esc(t(opt.desc))} · ${esc(effectText(opt.effects))}</div>`; }).join('')}
    ${Object.entries(GS_POLICIES).map(([area, list]) => { const cur = c.policies[area] || list[0].id; const opt = list.find(o => o.id === cur) || list[0]; return `<label class="gs-field"><span>${t(area === 'culture' ? 'Cultural policy' : 'Religious policy')}</span><select data-gs-change="policy" data-category="${area}">${list.map(o => `<option value="${o.id}" ${o.id === cur ? 'selected' : ''}>${esc(t(o.name))}</option>`).join('')}</select></label><div class="small muted law-desc">${esc(t(opt.desc))}</div>`; }).join('')}
  </div>`;
}

function renderGovernment(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  const gov = GS_GOVERNMENTS[c.government];
  return `<div class="panel-pad">
    <h3>${t('Government')}</h3>
    <div class="gs-card"><div class="gs-row"><b>${esc(t(gov.name))}</b>${flag(c, 34)}</div><p class="muted">${esc(t(gov.desc))}</p><div class="small">${esc(effectText({ mods: Object.fromEntries(Object.entries(gov.mods || {}).map(([k, v]) => [({ tax: 'taxMult', admin: 'adminMult', recruit: 'recruitment', research: 'researchMult', diplo: 'diploMult' }[k] || k), v])) }))}</div></div>
    <div class="gs-grid2">
      <div><span class="muted">${t('Administrative efficiency')}</span><b>${fmt(c.adminEfficiency)}%</b></div>
      <div><span class="muted">${t('Corruption')}</span><b>${fmt(c.corruption)}%</b></div>
      <div><span class="muted">${t('Authority')}</span><b>${fmt(c.authority)}%</b></div>
      <div><span class="muted">${t('Legitimacy')}</span><b>${fmt(c.legitimacy)}%</b></div>
    </div>
    <div class="gs-note">${t('Reforming the form of government costs 35 influence and 10 prestige and needs one year between reforms. It lowers stability and legitimacy for a time.')}</div>
    <div class="gs-sec-title">${t('Forms of government')}</div>
    ${Object.entries(GS_GOVERNMENTS).map(([id, g]) => `<div class="gs-row-card ${id === c.government ? 'sel' : ''}"><div><b>${esc(t(g.name))}</b><div class="small muted">${esc(t(g.desc))}</div></div>${id === c.government ? `<span class="chip gold">${t('Current')}</span>` : cmdBtn(t('Reform'), { type: 'changeGovernment', government: id })}</div>`).join('')}
  </div>`;
}

// ------------------------------------------------------------------ court
function renderCourt(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  const ruler = c.ruler, heir = c.heir;
  const role = GS_ADVISOR_ROLES;
  return `<div class="panel-pad">
    <h3>${t('Royal court')}</h3>
    <div class="gs-card court-card">
      <div class="court-hero">
        <div class="court-portrait-frame">${portrait(c, 'court-portrait')}</div>
        <div class="court-hero-text">
          <div class="ov-kicker">${gsi('crown')} ${esc(c.dynasty)}</div>
          <div class="court-name">${esc(ruler.name)}</div>
          <div class="small muted">${t('Age')} ${ruler.age} · ${t('Reign began')} ${ruler.reignStart || s.date.year - 1}</div>
          <div class="court-abilities"><span>${t('Administration')} <b>${ruler.adm}</b></span><span>${t('Diplomacy')} <b>${ruler.dip}</b></span><span>${t('Military')} <b>${ruler.mil}</b></span></div>
          <div class="small">${(ruler.traits || []).map(x => `<span class="chip">${esc(t(x))}</span>`).join('')} <span class="chip gold">${t('Alignment')}: ${esc(t(ruler.alignment || 'Traditionalist'))}</span></div>
        </div>
      </div>
      ${c.regency ? `<div class="gs-note warn">${t('Regency')}: ${esc(c.regency.regent)} — ${t('until')} ${c.regency.untilYear}. ${t('A regency weakens royal authority until the ruler comes of age.')}</div>` : ''}
      ${c.successionCrisis ? `<div class="gs-note warn">${t('Succession dispute')}: ${esc(c.successionCrisis.rival)} — ${t('until')} ${c.successionCrisis.untilYear}. ${t('A disputed succession lowers stability and legitimacy.')}</div>` : ''}
      <div class="gs-row" style="margin-top:6px"><span>${t('Heir')}: <b>${esc(heir?.name || '—')}</b> (${t('Age')} ${heir?.age ?? '—'})</span><span class="muted small">${t('Succession law')}: ${esc(t(GS_LAW_BY_ID.succession_law.options.find(o => o.id === c.laws.succession_law)?.name || c.laws.succession_law))}</span></div>
    </div>
    <div class="gs-sec-title">${t('Ruler chronicle')}</div>
    ${(c.rulerLineage || []).length ? `<table class="gs-tbl"><thead><tr><th>${t('Ruler')}</th><th>${t('Dynasty')}</th><th>${t('Reign')}</th><th>${t('Alignment')}</th></tr></thead><tbody>${(c.rulerLineage || []).slice().reverse().map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.dynasty || '')}</td><td>${r.reignStart}–${r.reignEnd ?? t('present')}</td><td>${esc(t(r.alignment || ''))}</td></tr>`).join('')}</tbody></table>` : ''}
    <div class="gs-sec-title">${t('Dynasty and family')}</div>
    <div class="chips">${(c.family || []).length ? c.family.map(f => `<span class="chip">${esc(f.name)} (${f.age})</span>`).join('') : `<span class="muted small">${t('No other family members recorded.')}</span>`}</div>
    <div class="gs-sec-title">${t('Advisors')}</div>
    <div class="gs-note small">${t('Appoint advisors to gain real bonuses. Appointment costs 40 gold. Advisors can be dismissed and replaced.')}</div>
    ${role.map(r => {
      const active = c.court.active[r.id]; const pool = c.court.candidates[r.id] || [];
      return `<div class="gs-card"><div class="gs-row"><b>${esc(t(r.name))}</b><span class="small muted">${esc(t(r.desc))}</span></div>
        ${active ? `<div class="gs-row-card sel"><div><b>${esc(active.name)}</b><div class="small muted">${(active.traits || []).map(x => t(x)).join(', ')} · ${t('Effectiveness')} ${Math.round(active.effectiveness * 100)}% · ${t('Loyalty')} ${active.loyalty}%</div></div>${cmdBtn(t('Dismiss'), { type: 'dismissAdvisor', role: r.id })}</div>` : `<div class="small muted">${t('No advisor appointed.')}</div>`}
        ${pool.map(cand => `<div class="gs-row-card"><div><b>${esc(cand.name)}</b> <span class="small muted">${(cand.traits || []).map(x => t(x)).join(', ')} · ${t('Effectiveness')} ${Math.round(cand.effectiveness * 100)}% · ${t('Loyalty')} ${cand.loyalty}%</span></div>${cmdBtn(t('Appoint'), { type: 'appointAdvisor', role: r.id, candidateId: cand.id })}</div>`).join('')}
      </div>`;
    }).join('')}
    <div class="gs-sec-title">${t('Generals')}</div>
    ${(c.generals || []).map(g => `<div class="gs-row-card"><div><b>${esc(g.name)}</b> <span class="muted small">${esc(t(g.rank))} · ${t('Skill')} ${g.skill} · ${t('Experience')} ${Math.round(g.experience || 0)} · ${(g.traits || []).map(x => t(x)).join(', ')} · ${t('Loyalty')} ${g.loyalty}%</span></div><span class="small muted">${g.assignedArmy ? t('Commanding an army') : t('Available')}</span></div>`).join('')}
  </div>`;
}

// ------------------------------------------------------------------ focus
function renderFocus(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  const done = c.focusDone || [];
  const cur = c.focus ? GS_FOCUS_BY_ID[c.focus.id] : null;
  const cats = [...new Set(GS_FOCUSES.map(f => f.category))];
  return `<div class="panel-pad">
    <h3>${t('National focus')}</h3>
    ${cur ? `<div class="gs-card"><div class="gs-row"><b>${esc(t(cur.name))}</b><span>${Math.round(c.focus.progress)} / ${cur.days} ${t('days')}</span></div>${bar(c.focus.progress, cur.days)}<div class="small muted">${esc(t(cur.desc))}</div></div>` : `<div class="gs-note">${t('Choose a national focus. A focus takes time and locks out its rivals.')}</div>`}
    ${cats.map(cat => `<div class="gs-sec-title">${esc(t(cat))}</div>
      ${GS_FOCUSES.filter(f => f.category === cat).map(f => {
        const isDone = done.includes(f.id); const exclusiveBlocked = (f.exclusive || []).some(x => done.includes(x));
        const prereqOk = (f.prereq || []).every(x => done.includes(x));
        const can = !isDone && !exclusiveBlocked && prereqOk && !c.focus;
        return `<div class="gs-card ${isDone ? 'done' : ''}"><div class="gs-row"><b>${esc(t(f.name))}</b><span class="small muted">${f.days} ${t('days')} · ${esc(costText(f.cost))}</span></div>
          <div class="small muted">${esc(t(f.desc))}</div>
          <div class="small">${esc(effectText(f.effects))}</div>
          <div class="gs-row" style="margin-top:4px"><span class="small muted">${(f.prereq || []).length ? t('Requires') + ': ' + f.prereq.map(x => t(GS_FOCUS_BY_ID[x]?.name || x)).join(', ') : ''}${(f.exclusive || []).length ? ' · ' + t('Exclusive with') + ': ' + f.exclusive.map(x => t(GS_FOCUS_BY_ID[x]?.name || x)).join(', ') : ''}</span>
          ${isDone ? `<span class="chip gold">${t('Completed')}</span>` : exclusiveBlocked ? `<span class="chip">${t('Blocked')}</span>` : cmdBtn(t('Start focus'), { type: 'startFocus', focusId: f.id }, can ? 'primary' : 'off')}</div></div>`;
      }).join('')}`).join('')}
  </div>`;
}

// ------------------------------------------------------------------ economy, construction, trade
function renderEconomy(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  const lm = c.economy.lastMonth;
  const expRows = lm ? Object.entries(lm.expenses).map(([k, v]) => `<tr><td>${esc(t({ army: 'Army upkeep', fleet: 'Fleet upkeep', admin: 'Administration', court: 'Court', buildings: 'Buildings', research: 'Research', interest: 'Interest', treaties: 'Treaty upkeep', bonds: 'Bond interest', reconstruction: 'Reconstruction' }[k] || k))}</td><td>${fmt(v, 1)}</td></tr>`).join('') : '';
  const active = c.activeProject; const activeDef = active ? GS_PROJECT_BY_ID[active.id] : null;
  const budget = getBudget(c); const cyc = c.cycle || { phase: 'Stable', momentum: 0, outputIndex: 100, history: [] };
  return `<div class="panel-pad">
    <h3>${t('Economy')}</h3>
    <div class="gs-grid2">
      <div><span class="muted">${t('Treasury')}</span><b>${fmt(c.treasury, 1)} ${t('Gold')}</b></div>
      <div><span class="muted">${t('Debt')}</span><b>${fmt(c.debt || 0, 1)} ${t('Gold')}</b></div>
      <div><span class="muted">${t('Monthly income')}</span><b>${lm ? fmt(lm.totalIncome, 1) : '—'}</b></div>
      <div><span class="muted">${t('Monthly expenses')}</span><b>${lm ? fmt(lm.totalExpenses, 1) : '—'}</b></div>
      <div><span class="muted">${t('Overextension')}</span><b class="${(c.overextension || 0) > 35 ? 'bad' : ''}">${fmt(c.overextension || 0, 0)}%</b></div>
      <div><span class="muted">${t('Administrative burden')}</span><b>${(c.overextension || 0) > 0 ? t('Higher costs and unrest') : t('Balanced')}</b></div>
    </div>
    ${(c.overextension || 0) > 0 ? `<div class="gs-note warn">${t('Overextension: provinces beyond the twelfth raise administrative costs, lower tax income and add unrest. Large conquests need care.')}</div>` : ''}
    ${lm?.recovery ? `<div class="gs-note good">${t('Reconstruction: peace after war brings a temporary recovery bonus to tax and trade income while devastation heals.')}</div>` : ''}
    ${lm ? `<div class="gs-card"><div class="gs-row"><b>${t('Monthly financial summary')}</b><span class="${lm.balance >= 0 ? 'good' : 'bad'}">${lm.balance >= 0 ? '+' : ''}${fmt(lm.balance, 1)} ${t('Gold')}</span></div>
      <table class="gs-tbl"><tbody>
        <tr><td>${t('Provincial taxes')}</td><td>${fmt(lm.tax, 1)}</td></tr>
        <tr><td>${t('Provincial trade')}</td><td>${fmt(lm.trade, 1)}</td></tr>
        <tr><td>${t('Trade agreements (net)')}</td><td>${fmt(lm.agreements || 0, 1)}</td></tr>
        <tr><td><b>${t('Total income')}</b></td><td><b>${fmt(lm.totalIncome, 1)}</b></td></tr>
        ${expRows}
        <tr><td><b>${t('Total expenses')}</b></td><td><b>${fmt(lm.totalExpenses, 1)}</b></td></tr>
      </tbody></table>
      ${lm.cycle ? `<div class="small muted">${t('Economic cycle')}: ${esc(t(lm.cycle))} · ${t('Income multiplier')} ${fmt(lm.cycleTaxMult ?? 1, 2)} · ${t('War exhaustion penalty')} ${fmt((1 - (lm.warIncomeMult ?? 1)) * 100, 0)}%</div>` : ''}
    </div>` : `<div class="gs-note">${t('The first monthly budget arrives on the first day of next month.')}</div>`}
    ${(() => { const bonds = Array.isArray(c.bonds) ? c.bonds : []; const rating = creditRatingOf(s, c); const principal = bonds.reduce((n, b) => n + (b.principal || 0), 0); return `<div class="gs-sec-title">${t('Credit and crown bonds')} <span class="muted">${t('Credit rating')}: ${esc(c.creditRating || rating.id)} · ${fmt(rating.rate * 100, 2)}% ${t('monthly interest')}</span></div>
    <div class="gs-card"><div class="gs-row"><b>${t('Bond debt')}: ${fmt(principal)} ${t('Gold')}</b><span class="small muted">${bonds.length} / ${GS_CREDIT.maxActive} ${t('bonds')} · ${t('Credit score')} ${c.creditScore ?? '—'} / 100</span></div>
      <div class="small muted">${t('Crown bonds raise gold at once and pay a monthly coupon; at maturity the principal must be repaid or the bond is extended at a penalty rate and the credit rating falls.')}</div>
      ${bonds.length ? `<table class="gs-tbl"><thead><tr><th>${t('Issued')}</th><th>${t('Principal')}</th><th>${t('Monthly interest')}</th><th>${t('Months left')}</th><th></th></tr></thead><tbody>${bonds.map(b => `<tr><td>${esc(b.date || '')}</td><td>${fmt(b.principal)}</td><td>${fmt((b.rate || 0) * 100, 2)}%</td><td>${b.monthsLeft ?? 0}</td><td>${cmdBtn(t('Repay'), { type: 'repayBond', bondId: b.id }, 'tiny')}</td></tr>`).join('')}</tbody></table>` : ''}
      <div class="gs-actions wrap">${[75, 150, 300].map(amt => cmdBtn(t('Issue bond') + ' (' + amt + ' ' + t('Gold') + ')', { type: 'issueBond', amount: amt }, 'tiny', t('Raise gold now against future revenue.'))).join('')}</div>
      <div class="small muted">${t('Debt')}: ${fmt(c.debt || 0, 1)} ${t('Gold')} · ${t('Loans and bonds affect the rating; default and prolonged war weigh heaviest.')}</div>
    </div>`; })()}
    <div class="gs-sec-title">${t('Economic cycle')} · ${esc(t(cyc.phase))}</div>
    <div class="gs-card"><div class="gs-row"><b>${esc(t(cyc.phase))}</b><span class="small muted">${t('Momentum')} ${cyc.momentum > 0 ? '+' : ''}${fmt(cyc.momentum, 1)}% · ${t('Output index')} ${fmt(cyc.outputIndex, 1)}</span></div>${bar(Math.max(0, Math.min(100, cyc.outputIndex / 2)), 100, cyc.phase === 'Boom' ? 'good' : (cyc.phase === 'Recession' || cyc.phase === 'Depression') ? 'bad' : '')}<div class="small muted">${esc(t(CYCLE_DESC[cyc.phase] || CYCLE_DESC.Stable))}</div>${(cyc.history || []).length ? `<div class="small muted">${t('Recent phases')}: ${cyc.history.slice(-5).map(h => `${esc(h.date || h.day)} ${esc(t(h.phase))}`).join(' · ')}</div>` : ''}</div>
    <div class="gs-note small">${t('The economic cycle follows real output, war exhaustion, devastation and debt. Boom raises tax and trade income; recession and depression lower income and raise unrest.')}</div>
    <div class="gs-sec-title">${t('Budget priorities')}</div>
    <div class="gs-note small">${t('Higher spending in one area costs more and competes with the others. Choose what the realm needs most now.')}</div>
    ${BUDGET_AREAS.map(area => `<div class="gs-row-card"><div><b>${esc(t(BUDGET_AREA_LABELS[area]))}</b><div class="small muted">${esc(t(BUDGET_AREA_DESC[area]))}</div></div><span class="nowrap">${BUDGET_LEVEL_NAMES.map((nm, i) => cmdBtn(t(nm), { type: 'setBudgetPriority', area, level: i }, 'tiny' + (budget[area] === i ? ' primary on' : ''))).join(' ')}</span></div>`).join('')}
    <div class="gs-sec-title">${t('National projects')} <span class="muted">${t('Long-term public works paid from the treasury')}</span></div>
    <div class="gs-note small">${t('Each project has up to five levels with lasting nationwide effects and a regional boost where it is built. Costs rise with every level. Only one project can run at a time.')}</div>
    ${active && activeDef ? `<div class="gs-card"><div class="gs-row"><b>${gsi('hammer')} ${esc(t(activeDef.name))} · ${t('Level')} ${active.level}/${activeDef.maxLevel}</b><span>${Math.round(active.progress)} / ${active.days} ${t('days')}</span></div>${bar(active.progress, active.days)}<div class="small muted">${esc(t(activeDef.desc))}</div></div>` : ''}
    ${GS_PROJECTS.filter(def => !def.country || def.country === c.id).map(def => { const lv = projectLevel(c, def.id); const max = def.maxLevel || 5; const cost = projectCost(s, c, def); const days = projectDays(c, def); const afford = canPayCost(c, cost); const canStart = !active && lv < max && afford;
      return `<div class="gs-row-card"><div><b>${esc(t(def.name))}</b>${def.country === c.id ? ` <span class="chip gold">${esc(t('Realm project'))}</span>` : ''} <span class="muted">${lv}/${max}</span><div class="small muted">${esc(t(def.desc))}</div><div class="small">${esc(effectText({ mods: def.mods }))} ${t('per level')} · ${t('Next level')}: ${esc(costText(cost))} · ${days} ${t('days')}</div></div><div>${lv >= max ? `<span class="chip gold">${t('Complete')}</span>` : active ? (active.id === def.id ? `<span class="chip">${t('Under construction')}</span>` : '') : cmdBtn(t('Start project'), { type: 'startProject', projectId: def.id }, canStart ? 'primary' : 'off')}</div></div>`; }).join('')}
    <div class="gs-sec-title">${t('Strategic supplies')}</div>
    <table class="gs-tbl"><thead><tr><th>${t('Resource')}</th><th>${t('Production')}</th><th>${t('Demand')}</th><th>${t('Stock')}</th><th>${t('Import dependence')}</th></tr></thead><tbody>
      ${['tools', 'iron', 'horses', 'cloth', 'salt', 'luxury'].map(r => { const bal = c.resourceBalance?.[r] || {}; const short = (c.shortages || []).includes(r); return `<tr><td>${esc(t(GS_RESOURCE_BY_ID[r]?.name || r))} ${short ? `<span class="chip bad">${t('Shortage')}</span>` : ''}</td><td>${fmt(bal.produced || 0, 1)}</td><td>${fmt(bal.consumed || 0, 1)}</td><td>${fmt(c.resources[r] || 0, 1)}</td><td>${bal.importDependence ?? 0}%</td></tr>`; }).join('')}
    </tbody></table>
    <div class="gs-note small">${t('Armies and towns consume strategic goods every month. Trade routes and market purchases cover a gap; without them shortages hurt stability, equipment and growth.')}</div>
    <div class="gs-sec-title">${t('Resources and market')}</div>
    <table class="gs-tbl"><thead><tr><th>${t('Resource')}</th><th>${t('Stock')}</th><th>${t('Local price')}</th><th>${t('Market')}</th></tr></thead><tbody>
      ${GS_RESOURCE_IDS.map(r => `<tr><td>${esc(t(GS_RESOURCE_BY_ID[r]?.name || r))}</td><td>${fmt(c.resources[r], 1)}</td><td>${fmt(localMarketPrice(s, c.id, r), 2)} ${t('Gold')} <span class="muted small">(${fmt(marketPrice(s, r), 2)} ${t('world')})</span></td>
        <td class="nowrap">${cmdBtn(t('Buy 50'), { type: 'marketTrade', resource: r, dir: 'buy', amount: 50 }, 'tiny')} ${cmdBtn(t('Sell 50'), { type: 'marketTrade', resource: r, dir: 'sell', amount: 50 }, 'tiny')}</td></tr>`).join('')}
    </tbody></table>
    <div class="gs-note small">${t('Food is consumed by your population every month. Prices move with supply, demand, war and trade.')}</div>
  </div>`;
}

function renderConstruction(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  const queue = c.construction || [];
  const provs = countryProvinces(s, c.id).filter(p => p.controller === c.id);
  const sel = ctx.ui.selProvince && s.provinces[ctx.ui.selProvince]?.owner === c.id ? s.provinces[ctx.ui.selProvince] : s.provinces[c.capital];
  const geo = sel ? s.world.provinces[sel.index] : null;
  const capacity = 1 + ((c.adminEfficiency || 50) >= 65 ? 1 : 0) + (c.techs.guild_masons ? 1 : 0);
  return `<div class="panel-pad">
    <h3>${t('Construction')}</h3>
    <div class="gs-note small">${t('Parallel building slots')}: ${queue.slice().sort((a, b) => (b.priority || 1) - (a.priority || 1) || a.id - b.id).slice(0, capacity).length} / ${capacity}. ${t('Higher priority projects receive builders first.')}</div>
    ${queue.length ? queue.map(pr => { const def = GS_BUILDING_BY_ID[pr.type], pp = s.provinces[pr.provinceId]; return `<div class="gs-card"><div class="gs-row"><b>${esc(t(def?.name || pr.type))} — ${esc(t(pp?.name || pr.provinceId))}</b><span>${Math.round(pr.progress)} / ${pr.days} ${t('days')}</span></div>${bar(pr.progress, pr.days)}<div class="gs-row"><span class="small muted">${t('Priority')}: ${pr.priority || 1}</span><span class="nowrap">${[1, 2, 3].map(n => cmdBtn(String(n), { type: 'prioritizeConstruction', projectId: pr.id, priority: n }, 'tiny' + ((pr.priority || 1) === n ? ' on' : ''))).join(' ')} ${cmdBtn(t('Cancel'), { type: 'cancelConstruction', projectId: pr.id }, 'tiny danger')}</span></div></div>`; }).join('') : `<div class="gs-note">${t('No construction projects are active.')}</div>`}
    <div class="gs-sec-title">${t('Province')}</div>
    <select data-gs-change="build-province" class="gs-select">${provs.map(p => `<option value="${p.id}" ${sel && p.id === sel.id ? 'selected' : ''}>${esc(t(p.name))}</option>`).join('')}</select>
    ${sel ? `<div class="gs-card"><div class="gs-row"><b>${esc(t(sel.name))}</b><span class="muted small">${t(GS_TERRAINS[sel.terrain]?.name || sel.terrain)}${geo?.coastal ? ' · ' + t('Coast') : ''}</span></div>
      ${GS_BUILDINGS.map(def => { const lvl = sel.buildings[def.id] || 0; const max = def.maxLevel || 1; const cost = buildingCostFor(s, c, def, sel); const queued = queue.filter(q => q.provinceId === sel.id && q.type === def.id).length;
        return `<div class="gs-row-card"><div><b>${esc(t(def.name))}</b> <span class="muted">${lvl}/${max}</span><div class="small muted">${esc(t(def.desc))}</div><div class="small">${esc(costText(cost))} · ${def.days} ${t('days')} · ${esc(effectText(def.effects))}</div></div>${cmdBtn(t('Queue'), { type: 'build', provinceId: sel.id, buildingId: def.id }, lvl + queued >= max ? 'off' : '')}</div>`; }).join('')}
    </div>` : ''}
  </div>`;
}

function renderTrade(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  const partners = Object.values(s.countries).filter(o => o.id !== c.id && !areAtWar(s, c.id, o.id) && hasTreaty(s, 'trade_agreement', c.id, o.id));
  const mine = s.trade.agreements.filter(a => a.a === c.id || a.b === c.id);
  return `<div class="panel-pad">
    <h3>${t('Trade')}</h3>
    <div class="gs-note small">${t('Trade agreements are settled every month. Exporting goods earns gold; importing goods costs gold. A trade agreement is needed before a route can be opened.')}</div>
    <div class="gs-sec-title">${t('Active trade routes')}</div>
    ${mine.length ? `<div class="gs-table-scroll"><table class="gs-tbl"><thead><tr><th>${t('Route')}</th><th>${t('Goods')}</th><th>${t('Amount')}</th><th>${t('Profit')}</th><th>${t('Risk')}</th><th></th></tr></thead><tbody>
      ${mine.map(a => { const est = tradeRouteProfit(s, a); const verdict = est.sanctioned ? t('Sanctioned') : est.verdict === 'good' ? t('Profitable') : est.verdict === 'fair' ? t('Fair') : t('Weak'); return `<tr><td>${a.a === c.id ? `${t('Export to')} ${esc(nameOf(ctx, a.b))}` : `${t('Import from')} ${esc(nameOf(ctx, a.a))}`}</td><td>${esc(t(GS_RESOURCE_BY_ID[a.resource]?.name || a.resource))}</td><td>${a.amount}</td><td class="${est.profit > 0 ? 'good' : 'bad'}">${est.profit > 0 ? '+' : ''}${fmt(est.profit, 2)} <span class="small muted">(${verdict})</span></td><td>${pct(est.risk)}</td><td>${cmdBtn(t('Cancel'), { type: 'cancelTradeRoute', routeId: a.id }, 'tiny danger')}</td></tr>`; }).join('')}
    </tbody></table></div>` : `<div class="muted small">${t('No trade routes yet.')}</div>`}
    <div class="gs-note small">${t('Profit compares the buyer\'s local price with the seller\'s home price after risk. Wars, sanctions and poor relations raise risk; shortages and blockades can make a route a loss.')}</div>
    <div class="gs-sec-title">${t('Open a new route')}</div>
    ${partners.length ? `<div class="gs-form">
      <label class="gs-field"><span>${t('Partner')}</span><select id="gsTradePartner">${partners.map(o => `<option value="${o.id}">${esc(t(o.name))}</option>`).join('')}</select></label>
      <label class="gs-field"><span>${t('Goods')}</span><select id="gsTradeRes">${GS_RESOURCE_IDS.map(r => `<option value="${r}">${esc(t(GS_RESOURCE_BY_ID[r]?.name || r))}</option>`).join('')}</select></label>
      <label class="gs-field"><span>${t('Direction')}</span><select id="gsTradeRole"><option value="import">${t('Import')}</option><option value="export">${t('Export')}</option></select></label>
      <label class="gs-field"><span>${t('Amount')}</span><input id="gsTradeAmount" type="number" min="1" max="8" value="2"></label>
      <div class="gs-actions"><button class="gs-btn primary" data-gs-act="create-trade-route">${t('Open route')}</button></div>
    </div>` : `<div class="gs-note">${t('You have no trade agreement with another realm yet. Sign one in Diplomacy first.')}</div>`}
    <div class="gs-sec-title">${t('Trade agreements and partners')}</div>
    ${partners.length ? partners.map(o => `<div class="gs-row-card"><span>${flag(o, 22)} ${esc(t(o.name))}</span><button class="gs-btn tiny" data-gs-act="trade-route-to" data-id="${o.id}">${t('Prepare route')}</button></div>`).join('') : `<div class="muted small">${t('None')}</div>`}
    <div class="gs-sec-title">${t('Great trade centres')}</div>
    ${(() => { const hubs = Object.values(s.provinces).filter(p => p.owner === c.id && p.controller === c.id).map(p => ({ p, lv: provinceTradeHubLevel(p), role: provinceSpecialization(p) })).sort((a, b) => b.lv - a.lv || b.p.population - a.p.population).slice(0, 5); return hubs.map(x => `<div class="gs-row-card"><div>${actBtn(esc(t(x.p.name)), 'select-province', { id: x.p.id }, 'tiny')} <span class="chip gold">${esc(t(GS_TRADE_HUB_TIERS[x.lv] || ''))}</span> <span class="small muted">${esc(t(GS_PROVINCE_ROLES[x.role]?.name || ''))} · ${fmt(x.p.population)} ${t('people')} · ${t('Trade income')} ${fmt(provinceOutput(s, x.p).trade, 2)}</span></div><span class="small muted">${t('Hub tier')} ${x.lv + 1}/5</span></div>`).join('') || `<div class="muted small">${t('None')}</div>`; })()}
    <div class="gs-note small">${t('Markets, merchant exchanges, harbours and roads raise a province through five trade hub tiers. Hubs add trade, tax, jobs and migration, and attract local event chains.')}</div>
    <div class="gs-sec-title">${t('World market prices')}</div>
    <table class="gs-tbl"><thead><tr><th>${t('Resource')}</th><th>${t('World price')}</th><th>${t('Local price')}</th><th>${t('Stock')}</th></tr></thead><tbody>${GS_RESOURCE_IDS.map(r => { const w = marketPrice(s, r), l = localMarketPrice(s, c.id, r); return `<tr><td>${esc(t(GS_RESOURCE_BY_ID[r]?.name || r))}</td><td>${fmt(w, 2)} ${t('Gold')}</td><td class="${l > w * 1.08 ? 'bad' : l < w * 0.92 ? 'good' : ''}">${fmt(l, 2)} ${t('Gold')} <span class="small muted">(${l >= w ? '+' : ''}${Math.round((l / Math.max(0.01, w) - 1) * 100)}%)</span></td><td>${fmt(c.resources[r], 1)}</td></tr>`; }).join('')}</tbody></table>
    <div class="gs-note small">${t('Local prices follow regional supply and demand and the season around the world price. Scarce goods cost more at home; surplus goods are cheaper.')}</div>
  </div>`;
}

// ------------------------------------------------------------------ research
function renderResearch(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  const cur = c.research ? GS_TECH_BY_ID[c.research.id] : null;
  const branches = [...new Set(GS_TECHS.map(x => x.branch))];
  return `<div class="panel-pad">
    <h3>${t('Research')}</h3>
    ${cur ? `<div class="gs-card"><div class="gs-row"><b>${esc(t(cur.name))}</b><span>${Math.round(c.research.progress)} / ${cur.days} ${t('days')}</span></div>${bar(c.research.progress, cur.days)}<div class="small muted">${esc(t(cur.branch))} · ${esc(t(cur.desc))}</div></div>` : `<div class="gs-note">${t('Choose a technology to research. Research needs gold to begin and monthly funding while it runs.')}</div>`}
    <div class="gs-note small">${t('Technologies unlock real effects: more food, higher taxes, faster building, better armies and more. Realms behind the leader gain a bounded research catch-up bonus.')} ${(c.techLag || 0) > 0 ? `<b>${t('Technology gap')}: ${c.techLag} (+${Math.round(Math.min(0.15, c.techLag * 0.015) * 100)}% ${t('research speed')})</b>` : ''}</div>
    ${branches.map(branch => `<div class="gs-sec-title">${esc(t(branch))}</div>
      ${GS_TECHS.filter(x => x.branch === branch).map(tech => {
        const known = !!c.techs[tech.id]; const prereqOk = (tech.prereq || []).every(p => c.techs[p]);
        const startable = !known && prereqOk && !c.research;
        return `<div class="gs-card ${known ? 'done' : ''}"><div class="gs-row"><b>${esc(t(tech.name))}</b><span class="small muted">${t('Era')} ${tech.era} · ${tech.days} ${t('days')} · ${t('Start cost')} ${Math.round(tech.cost * 0.4)} ${t('Gold')}</span></div>
          <div class="small muted">${esc(t(tech.desc))}</div><div class="small">${esc(effectText(tech.effects))}</div>
          <div class="gs-row" style="margin-top:4px"><span class="small muted">${(tech.prereq || []).length ? t('Requires') + ': ' + tech.prereq.map(p => t(GS_TECH_BY_ID[p]?.name || p)).join(', ') : ''}</span>
          ${known ? `<span class="chip gold">${t('Known')}</span>` : c.research && c.research.id === tech.id ? `<span class="chip">${t('In progress')}</span>` : !prereqOk ? `<span class="chip">${t('Locked')}</span>` : cmdBtn(t('Start research'), { type: 'startResearch', techId: tech.id }, startable ? 'primary' : 'off')}</div></div>`;
      }).join('')}`).join('')}
  </div>`;
}

// ------------------------------------------------------------------ diplomacy
function renderDiplomacy(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  const offers = (s.diplomacy.offers || []).filter(o => o.to === c.id);
  const wars = s.wars.filter(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  const others = Object.values(s.countries).filter(o => o.id !== c.id && !o.defeated);
  const treaties = s.diplomacy.treaties.filter(x => (x.a === c.id || x.b === c.id) && !x.secret);
  const incomingUlts = (s.diplomacy.ultimatums || []).filter(u => u.status === 'pending' && u.to === c.id);
  const outgoingUlts = (s.diplomacy.ultimatums || []).filter(u => u.status === 'pending' && u.from === c.id);
  const mySanctions = sanctionsBy(s, c.id); const onMe = sanctionsOn(s, c.id);
  const secretTreaties = getSecretTreaties(s, c.id);
  const warsWith = {};
  for (const w of wars) { const enemies = w.attackers.includes(c.id) ? w.defenders : w.attackers; for (const e of enemies) warsWith[e] = w; }
  const tension = worldTension(s); const rivals = getRivals(s, c.id);
  const otherWars = s.wars.filter(w => !w.ended && !w.attackers.includes(c.id) && !w.defenders.includes(c.id));
  const loans = activeLoansFor(s, c.id);
  const coalitions = (s.diplomacy.coalitions || []).filter(k => k.active && (k.members.includes(c.id) || k.target === c.id));
  const ownSellable = countryProvinces(s, c.id).filter(p => !p.capital && p.controller === c.id && countryProvinces(s, c.id).length > 1);
  return `<div class="panel-pad">
    <h3>${t('Diplomacy')}</h3>
    <div class="gs-card"><div class="gs-row"><b>${t('International tension')}</b><span>${fmt(tension, 1)} / 100</span></div>${bar(tension, 100, tension > 65 ? 'bad' : tension > 35 ? '' : 'good')}<div class="small muted">${t('Tension rises with wars, battles, rivalries and broken treaties. It makes AI realms more cautious about new wars.')}</div>${rivals.length ? `<div class="small">${t('Rivals')}: ${rivals.map(id => `<span class="chip">${esc(nameOf(ctx, id))}</span>`).join('')}</div>` : ''}</div>
    ${(() => { const rep = getReputation(c); const favors = favorsOf(s, c.id); return `<div class="gs-card"><div class="gs-row"><b>${t('Diplomatic reputation')}</b><span>${fmt(rep, 0)} / 100</span></div>${bar(rep, 100, rep >= 60 ? 'good' : rep < 35 ? 'bad' : '')}<div class="small muted">${t('Reputation rises with fair treaties, gifts and honored alliances. It falls with aggression, broken treaties and coercion. Other courts weigh it in treaties and land sales.')}</div>${favors.length ? `<div class="small">${t('Favors')}: ${favors.map(f => `<span class="chip">${f.direction === 'we_owe' ? `${t('We owe')} ${esc(nameOf(ctx, f.other))} ${fmt(f.amount, 1)}` : `${esc(nameOf(ctx, f.other))} ${t('owes us')} ${fmt(f.amount, 1)}`}</span>`).join(' ')}</div>` : ''}</div>`; })()}
    ${overlordOf(s, c.id) ? `<div class="gs-card"><div class="gs-row"><b>${t('Vassal of')} ${esc(nameOf(ctx, overlordOf(s, c.id)))}</b><span>${t('Liberty desire')}: ${fmt(c.libertyDesire || 0)}%</span></div>${bar(c.libertyDesire || 0, 100, (c.libertyDesire || 0) > 65 ? 'bad' : '')}<div class="gs-actions wrap"><span class="small muted">${t('A vassal with high liberty desire can declare independence and fight a war for freedom.')}</span>${cmdBtn(t('Negotiate independence'), { type: 'negotiateIndependence', target: overlordOf(s, c.id) }, 'tiny')}${cmdBtn(t('Declare independence'), { type: 'declareIndependence' }, 'tiny danger')}</div></div>` : ''}
    ${offers.map(o => {
      const from = s.countries[o.from];
      if (o.kind === 'treaty') return `<div class="gs-card offer"><div class="gs-row"><b>${esc(t(from?.name || o.from))}</b><span class="chip gold">${t('Treaty offer')}</span></div><div class="small">${t('Proposal')}: ${esc(t(TREATY_NAMES[o.type] || o.type))}${o.sweetener ? ` · ${t('Sweetener')}: ${fmt(o.sweetener)} ${t('Gold')}` : ''}</div><div class="gs-actions"><button class="gs-btn primary" data-gs-act="respond-offer" data-id="${o.id}" data-accept="1">${t('Accept')}</button><button class="gs-btn" data-gs-act="respond-offer" data-id="${o.id}" data-accept="0">${t('Decline')}</button></div></div>`;
      if (o.kind === 'war_call') return `<div class="gs-card offer"><div class="gs-row"><b>${esc(t(from?.name || o.from))}</b><span class="chip bad">${t('Call to arms')}</span></div><div class="small">${t('Asks you to join the war against')} ${esc(nameOf(ctx, o.targetId))}.</div><div class="gs-actions"><button class="gs-btn primary" data-gs-act="respond-offer" data-id="${o.id}" data-accept="1">${t('Join the war')}</button><button class="gs-btn" data-gs-act="respond-offer" data-id="${o.id}" data-accept="0">${t('Decline')}</button></div></div>`;
      return `<div class="gs-card offer"><div class="gs-row"><b>${esc(t(from?.name || o.from))}</b><span class="chip gold">${o.counter ? t('Counter-offer') : (o.mediatedBy ? t('Mediated peace offer') : t('Peace offer'))}</span></div><div class="small">${esc(peaceText(ctx, o.terms))}${o.counter && o.originalTerms ? `<span class="muted"> · ${t('Your original offer was refused; this is the counter-offer.')}</span>` : ''}${o.mediatedBy ? `<span class="muted"> · ${t('Mediated by')} ${esc(nameOf(ctx, o.mediatedBy))}</span>` : ''}</div><div class="gs-actions"><button class="gs-btn primary" data-gs-act="respond-offer" data-id="${o.id}" data-accept="1">${t('Accept')}</button><button class="gs-btn" data-gs-act="respond-offer" data-id="${o.id}" data-accept="0">${t('Decline')}</button></div></div>`;
    }).join('')}
    ${incomingUlts.length ? `<div class="gs-sec-title">${t('Ultimatums')}</div>${incomingUlts.map(u => { const from = s.countries[u.from]; const demand = u.terms?.type === 'province' ? `${t('Cede province')}: ${esc(provName(ctx, u.terms.provinceId))}` : `${t('Pay tribute')}: ${fmt(u.terms?.gold || 0)} ${t('Gold')}`; return `<div class="gs-card offer"><div class="gs-row"><b>${esc(t(from?.name || u.from))}</b><span class="chip bad">${t('Ultimatum')} · ${t('Deadline')} ${Math.max(0, u.deadlineDay - s.dayCount)} ${t('days')}</span></div><div class="small">${demand}</div><div class="gs-actions">${actBtn(t('Accept ultimatum'), 'respond-ultimatum', { id: u.id, accept: '1' }, 'primary')} ${actBtn(t('Defy'), 'respond-ultimatum', { id: u.id, accept: '0' }, 'danger')}</div></div>`; }).join('')}` : ''}
    ${outgoingUlts.length ? `<div class="gs-card"><div class="gs-row"><b>${t('Your ultimatums')}</b><span class="small muted">${outgoingUlts.map(u => `${esc(nameOf(ctx, u.to))} · ${Math.max(0, u.deadlineDay - s.dayCount)} ${t('days')}`).join(' · ')}</span></div></div>` : ''}
    <div class="gs-sec-title">${t('Loans, coalitions and conferences')}</div>
    ${loans.length ? loans.map(l => { const other = l.lender === c.id ? l.borrower : l.lender; return `<div class="gs-row-card"><div><b>${l.lender === c.id ? t('Lent to') : t('Borrowed from')} ${esc(nameOf(ctx, other))}</b> — ${fmt(l.balance, 1)} ${t('Gold')} · ${fmt((l.rate || 0) * 100, 1)}% ${t('interest')} · ${l.monthsLeft} ${t('months left')}${l.missed ? ` · <span class="bad">${t('Missed payments')}: ${l.missed}</span>` : ''}</div>${l.borrower === c.id ? cmdBtn(t('Repay loan'), { type: 'repayLoan', loanId: l.id }, 'tiny') : ''}</div>`; }).join('') : `<div class="muted small">${t('No active loans.')}</div>`}
    ${coalitions.map(k => { const againstUs = k.target === c.id; return `<div class="gs-row-card"><div><b>${againstUs ? t('Coalition against your realm') : `${t('Coalition against')} ${esc(nameOf(ctx, k.target))}`}</b><div class="small muted">${t('Members')}: ${k.members.map(id => esc(nameOf(ctx, id))).join(', ')}</div></div>${k.members.includes(c.id) ? cmdBtn(t('Leave coalition'), { type: 'leaveCoalition', coalitionId: k.id }, 'tiny') : ''}</div>`; }).join('')}
    <div class="gs-row-card"><div><b>${t('International conference')}</b><div class="small muted">${t('Host a peace or trade conference (130 gold, 15 influence). Attending courts improve relations, temper wars and lower tension.')}</div></div><span class="nowrap">${cmdBtn(t('Peace conference'), { type: 'hostConference', topic: 'peace' }, 'tiny primary')} ${cmdBtn(t('Trade conference'), { type: 'hostConference', topic: 'trade' }, 'tiny')}</span></div>
    ${otherWars.length ? `<div class="gs-row-card"><div><b>${t('Mediate peace')}</b><div class="small muted">${t('Offer to broker a white peace between two other warring realms (40 gold, 12 influence).')}</div></div><span class="nowrap"><select id="gsMediateWar" class="gs-select tiny">${otherWars.map(w => `<option value="${w.attackers[0] || ''}|${w.defenders[0] || ''}">${esc(nameOf(ctx, w.attackers[0]))} — ${esc(nameOf(ctx, w.defenders[0]))}</option>`).join('')}</select>${actBtn(t('Mediate'), 'mediate-peace', {}, 'tiny primary')}</span></div>` : ''}
    <div class="gs-note small">${t('Loans transfer gold now and are repaid monthly with interest. Missed payments damage trust and reputation; default ruins credit. Coalition members join each other if the target attacks one of them.')}</div>
    <div class="gs-sec-title">${t('Wars')}</div>
    ${wars.length ? wars.map(w => {
      const enemies = (w.attackers.includes(c.id) ? w.defenders : w.attackers).filter(id => id !== c.id);
      const margin = warScoreMarginFor(s, w, c.id);
      const demandable = Object.values(s.provinces).filter(p => enemies.includes(p.owner) && (w.attackers.includes(p.controller) && w.attackers.includes(c.id) || w.defenders.includes(p.controller) && w.defenders.includes(c.id)));
      return `<div class="gs-card"><div class="gs-row"><b>${esc(w.reason)}</b><span class="chip ${margin >= 0 ? 'good' : 'bad'}">${t('War score')} ${margin > 0 ? '+' : ''}${fmt(margin, 0)}</span></div>
        <div class="small muted">${t('Enemies')}: ${enemies.map(id => esc(nameOf(ctx, id))).join(', ')} · ${t('Since')} ${esc(w.startDate)}${w.objective ? ` · ${t('War goal')}: ${esc(provName(ctx, w.objective))}` : ''}${w.objectiveHeld ? ` (${t('held')})` : ''}</div>
        ${demandable.length ? `<div class="small">${t('Occupied provinces you can demand')}: ${demandable.map(p => `<label class="gs-inline"><input type="checkbox" class="peace-prov" value="${p.id}"> ${esc(t(p.name))}</label>`).join(' ')}</div>` : `<div class="small muted">${t('Occupy enemy provinces to demand them in a peace treaty.')}</div>`}
        <div class="gs-row" style="margin-top:5px"><label class="gs-inline">${t('Reparations')}: <input id="peaceRep_${w.id}" type="number" min="0" max="600" value="0" class="gs-num"></label><button class="gs-btn primary" data-gs-act="propose-peace" data-target="${enemies[0] || ''}" data-war="${w.id}">${t('Propose peace')}</button><button class="gs-btn" data-gs-act="propose-white" data-target="${enemies[0] || ''}">${t('White peace')}</button></div>
      </div>`;
    }).join('') : `<div class="gs-note">${t('You are at peace. Use diplomacy to build alliances, trade and security.')}</div>`}
    <div class="gs-sec-title">${t('Foreign realms')}</div>
    ${others.map(o => {
      const rel = getRelation(s, c.id, o.id); const trust = s.diplomacy.trust[pairKey(c.id, o.id)] || 50; const st = diplomaticStatus(s, c.id, o.id);
      const atWar = !!warsWith[o.id];
      const memories = getMemories(s, c.id, o.id); const rival = areRivals(s, c.id, o.id);
      return `<div class="gs-card"><div class="gs-row"><span>${flag(o, 26)} <b>${esc(t(o.name))}</b> <span class="chip ${atWar ? 'bad' : ''}">${esc(t({ war: 'At war', federation: 'Federation', alliance: 'Alliance', defensive_pact: 'Defensive pact', vassal: 'Vassal', overlord: 'Overlord', access: 'Military access', marriage: 'Royal marriage', guarantee: 'Guarantee', trade: 'Trade agreement', truce: 'Non-aggression pact', rival: 'Rival', peace: 'Peace', self: 'Self', partnership: 'Strategic partnership', company: 'Joint trading company', infrastructure_pact: 'Joint infrastructure pact' }[st] || st))}</span></span><span class="small ${rel >= 25 ? 'good' : rel <= -25 ? 'bad' : 'muted'}">${t('Relations')} ${rel > 0 ? '+' : ''}${Math.round(rel)} · ${t('Trust')} ${Math.round(trust)}</span></div>
        <div class="small muted">${esc(t(GS_GOVERNMENTS[o.government]?.name || o.government))} · ${esc(t(o.ruler.name))} · ${t('Prestige')} ${fmt(o.prestige, 0)} · ${t('Provinces')} ${countryProvinces(s, o.id).length}${s.diplomacy.vassals?.[o.id] ? ` · ${t('Liberty desire')} ${fmt(o.libertyDesire || 0)}%` : ''}</div>
        ${memories.length ? `<div class="small bad">${t('Remembers')}: ${memories.map(m => `${esc(m.text)} (${esc(m.date)})`).join(' · ')}</div>` : ''}
        ${(() => {
          const sellable = countryProvinces(s, o.id).filter(p => !p.capital && p.controller === o.id);
          const ownSell = countryProvinces(s, c.id).filter(p => !p.capital && p.controller === c.id && countryProvinces(s, c.id).length > 1);
          const theirSwap = countryProvinces(s, o.id).filter(p => !p.capital && p.controller === o.id);
          const oRivals = getRivals(s, o.id).filter(id => id !== c.id && s.countries[id]);
          const canMarket = !atWar && !hasTreaty(s, 'trade_agreement', c.id, o.id);
          const agg = aggressionScore(s, o.id);
          return `<details class="gs-details"><summary>${t('Territorial offer and pressure')}</summary>
            <div class="small muted">${t('Buying a province needs good relations, trust and reputation, or a seller who needs gold. Capitals are never sold.')}</div>
            ${sellable.length ? `<div class="gs-row" style="margin-top:4px"><select id="gsOfferProv_${o.id}" class="gs-select tiny">${sellable.map(p => `<option value="${p.id}">${esc(t(p.name))} — ${provinceSalePrice(s, o.id, c.id, p.id)} ${t('Gold')}</option>`).join('')}</select>${actBtn(t('Offer to buy'), 'offer-province', { target: o.id }, 'tiny primary')}</div>` : ''}
            ${ownSell.length ? `<div class="gs-row" style="margin-top:4px"><select id="gsSellProv_${o.id}" class="gs-select tiny">${ownSell.map(p => `<option value="${p.id}">${esc(t(p.name))} — ${provinceSalePrice(s, c.id, o.id, p.id)} ${t('Gold')}</option>`).join('')}</select>${actBtn(t('Offer to sell'), 'sell-province', { target: o.id }, 'tiny')}</div>` : ''}
            ${ownSell.length && theirSwap.length ? `<div class="gs-row" style="margin-top:4px"><select id="gsSwapOwn_${o.id}" class="gs-select tiny">${ownSell.map(p => `<option value="${p.id}">${t('Give')}: ${esc(t(p.name))} (${provinceSwapValue(s, p.id)})</option>`).join('')}</select><select id="gsSwapTheir_${o.id}" class="gs-select tiny">${theirSwap.map(p => `<option value="${p.id}">${t('Receive')}: ${esc(t(p.name))} (${provinceSwapValue(s, p.id)})</option>`).join('')}</select>${actBtn(t('Offer exchange'), 'propose-swap', { target: o.id }, 'tiny')}</div>` : ''}
            <div class="small muted" style="margin-top:5px">${t('Pressure costs influence and works best against a weaker realm or one that owes you a favor.')}</div>
            <div class="gs-actions wrap">
              ${oRivals.length ? `<select id="gsPressureRival_${o.id}" class="gs-select tiny">${oRivals.map(id => `<option value="${id}">${esc(nameOf(ctx, id))}</option>`).join('')}</select>${actBtn(t('Press to end rivalry') + ' (15)', 'apply-pressure', { target: o.id, kind: 'end_rivalry' }, 'tiny')}` : ''}
              ${canMarket ? actBtn(t('Press to open market') + ' (20)', 'apply-pressure', { target: o.id, kind: 'open_market' }, 'tiny') : ''}
            </div>
          </details>
          <details class="gs-details"><summary>${t('Economic statecraft')}</summary>
            <div class="gs-row" style="margin-top:4px"><select id="gsAid_${o.id}" class="gs-select tiny"><option value="40">${t('Aid')}: 40 ${t('Gold')}</option><option value="80">${t('Aid')}: 80 ${t('Gold')}</option><option value="150">${t('Aid')}: 150 ${t('Gold')}</option></select>${actBtn(t('Send aid'), 'send-aid', { target: o.id }, 'tiny')}</div>
            <div class="small muted" style="margin-top:5px">${t('Aid raises relations, trust, favors and reputation, especially for a realm in crisis.')}</div>
            <div class="gs-row wrap" style="margin-top:5px"><select id="gsLoanDir_${o.id}" class="gs-select tiny"><option value="lend">${t('We lend')}</option><option value="borrow">${t('We borrow')}</option></select><select id="gsLoanAmt_${o.id}" class="gs-select tiny"><option value="50">50 ${t('Gold')}</option><option value="100" selected>100 ${t('Gold')}</option><option value="200">200 ${t('Gold')}</option></select><select id="gsLoanMonths_${o.id}" class="gs-select tiny"><option value="36">3 ${t('years')}</option><option value="60" selected>5 ${t('years')}</option><option value="120">10 ${t('years')}</option></select>${actBtn(t('Propose loan'), 'propose-loan', { target: o.id }, 'tiny primary')}</div>
            <div class="small muted" style="margin-top:4px">${t('Interest')}: ${fmt(loanRate(s, o.id) * 100, 1)}% ${t('if we lend')} · ${fmt(loanRate(s, c.id) * 100, 1)}% ${t('if we borrow')} · ${t('Loan capacity')}: ${maxLoanAmount(s, c.id)} ${t('Gold')}</div>
            <div class="gs-actions wrap" style="margin-top:5px">
              ${agg.eligible && !atWar ? cmdBtn(t('Form coalition'), { type: 'formCoalition', target: o.id }, 'tiny') : ''}
              <span class="small muted">${t('Coalition pressure is possible against aggressive great powers (many provinces, low reputation or several wars).')} ${agg.eligible ? `<b>${t('Eligible')}</b>` : ''}</span>
            </div>
          </details>
          <details class="gs-details"><summary>${t('Secret diplomacy, ultimatums and sanctions')}</summary>
            <div class="gs-row wrap" style="margin-top:4px"><select id="gsSecretType_${o.id}" class="gs-select tiny">${SECRET_TREATY_TYPES.map(tp => `<option value="${tp}">${esc(t(TREATY_NAMES[tp] || tp))}</option>`).join('')}</select>${actBtn(t('Sign secret treaty'), 'sign-secret-treaty', { target: o.id }, 'tiny')}</div>
            <div class="small muted">${t('Secret treaties stay hidden from other courts until spies expose them or war reveals them.')}</div>
            ${!atWar ? `<div class="gs-row wrap" style="margin-top:5px"><select id="gsUltKind_${o.id}" class="gs-select tiny"><option value="gold">${t('Demand tribute')}</option><option value="province">${t('Demand province')}</option></select><input id="gsUltGold_${o.id}" class="gs-num" type="number" min="20" max="300" value="80" title="${t('Gold')}"><select id="gsUltProv_${o.id}" class="gs-select tiny">${countryProvinces(s, o.id).filter(p => !p.capital && p.controller === o.id && countryProvinces(s, o.id).length > 1).map(p => `<option value="${p.id}">${esc(t(p.name))}</option>`).join('')}</select>${actBtn(t('Send ultimatum'), 'send-ultimatum', { target: o.id }, 'tiny danger')}</div>` : ''}
            <div class="gs-actions wrap" style="margin-top:5px">${sanctionsBy(s, c.id).some(x => x.target === o.id) ? actBtn(t('Lift sanctions'), 'lift-sanctions', { target: o.id }, 'tiny') : (hasSanctionBetween(s, c.id, o.id) ? '' : actBtn(t('Impose sanctions'), 'impose-sanctions', { target: o.id }, 'tiny'))}</div>
          </details>`;
        })()}
        <div class="gs-actions wrap">
          ${actBtn(t('Inspect'), 'view-country', { id: o.id }, 'tiny')}
          ${cmdBtn(t('Improve relations'), { type: 'improveRelations', target: o.id }, 'tiny')}
          ${cmdBtn(t('Send gift (80)'), { type: 'sendGift', target: o.id }, 'tiny')}
          <label class="gs-inline small">${t('Sweetener')} <input id="gsSweetener_${o.id}" type="number" min="0" max="300" value="0" class="gs-num" title="${t('Gold added to a treaty offer to win acceptance.')}"></label>
          ${actBtn(t('Non-aggression'), 'propose-treaty', { treaty: 'non_aggression', target: o.id }, 'tiny')}
          ${actBtn(t('Trade agreement'), 'propose-treaty', { treaty: 'trade_agreement', target: o.id }, 'tiny')}
          ${actBtn(t('Defensive pact'), 'propose-treaty', { treaty: 'defensive_pact', target: o.id }, 'tiny')}
          ${actBtn(t('Alliance'), 'propose-treaty', { treaty: 'alliance', target: o.id }, 'tiny')}
          ${actBtn(t('Federation'), 'propose-treaty', { treaty: 'federation', target: o.id }, 'tiny')}
          ${actBtn(t('Military access'), 'propose-treaty', { treaty: 'military_access', target: o.id }, 'tiny')}
          ${actBtn(t('Royal marriage'), 'propose-treaty', { treaty: 'royal_marriage', target: o.id }, 'tiny')}
          ${actBtn(t('Guarantee'), 'propose-treaty', { treaty: 'guarantee', target: o.id }, 'tiny')}
          ${actBtn(t('Request guarantee'), 'request-guarantee', { target: o.id }, 'tiny')}
          ${actBtn(t('Joint infrastructure pact'), 'propose-treaty', { treaty: 'infrastructure_pact', target: o.id }, 'tiny')}
          ${actBtn(t('Joint trading company'), 'propose-treaty', { treaty: 'trade_company', target: o.id }, 'tiny')}
          ${actBtn(t('Strategic partnership'), 'propose-treaty', { treaty: 'strategic_partnership', target: o.id }, 'tiny')}
          ${actBtn(t('Vassalize'), 'propose-treaty', { treaty: 'vassalize', target: o.id }, 'tiny')}
          ${cmdBtn(rival ? t('End rivalry') : t('Declare rivalry'), { type: 'setRival', target: o.id, value: !rival }, 'tiny')
          }
          ${atWar ? '' : cmdBtn(t('Declare war'), { type: 'declareWar', target: o.id, reason: 'Territorial claims' }, 'tiny danger')}
        </div>
        ${(() => { const hist = getDiplomaticHistory(s, c.id, o.id, 12); return `<details class="gs-details"><summary>${t('Relationship history')} (${hist.length})</summary>${hist.length ? `<div class="hist-list">${hist.map(h => `<div class="hist-row"><span class="hist-date">${esc(h.date)}</span><span class="chip tiny-chip">${esc(t(h.type))}</span><span>${esc(entryText(h))}</span></div>`).join('')}</div>` : `<div class="small muted">${t('No diplomatic history yet.')}</div>`}</details>`; })()}
      </div>`;
    }).join('')}
    <div class="gs-sec-title">${t('Sanctions and peace congresses')}</div>
    <div class="gs-row-card"><div><b>${t('Peace congress')}</b><div class="small muted">${t('Convene the warring courts in a multi-party congress. Wars with a clear front-runner can be settled by a mediated peace.')}</div></div><span class="nowrap">${cmdBtn(t('Open peace congress'), { type: 'peaceCongress' }, 'tiny primary')}</span></div>
    ${mySanctions.length ? `<div class="small">${t('Sanctions imposed by you')}: ${mySanctions.map(x => `<span class="chip">${esc(nameOf(ctx, x.target))}${x.untilDay ? ` · ${Math.max(0, x.untilDay - s.dayCount)} ${t('days')}` : ''}</span>`).join(' ')}</div>` : ''}
    ${onMe.length ? `<div class="small">${t('Sanctions against you')}: ${onMe.map(x => `<span class="chip bad">${esc(nameOf(ctx, x.from))}</span>`).join(' ')}</div>` : ''}
    ${secretTreaties.length ? `<div class="gs-sec-title">${t('Secret treaties')}</div>${secretTreaties.map(tr => `<div class="gs-row-card"><span>🔒 ${esc(t(TREATY_NAMES[tr.type] || tr.type))} — ${esc(nameOf(ctx, tr.a))} / ${esc(nameOf(ctx, tr.b))}${(tr.revealedTo || []).length ? ` <span class="muted small">(${t('exposed')})</span>` : ''}</span>${cmdBtn(t('Cancel'), { type: 'cancelTreaty', target: tr.a === c.id ? tr.b : tr.a, treaty: tr.type }, 'tiny danger')}</div>`).join('')}` : ''}
    <div class="gs-sec-title">${t('Treaties and overlordship')}</div>
    ${treaties.length ? treaties.map(tr => `<div class="gs-row-card"><span>${esc(t(TREATY_NAMES[tr.type] || tr.type))} — ${esc(nameOf(ctx, tr.a))} / ${esc(nameOf(ctx, tr.b))}</span>${tr.a === c.id || tr.b === c.id ? cmdBtn(t('Cancel'), { type: 'cancelTreaty', target: tr.a === c.id ? tr.b : tr.a, treaty: tr.type }, 'tiny danger') : ''}</div>`).join('') : `<div class="muted small">${t('No treaties signed.')}</div>`}
    ${vassalsOf(s, c.id).length ? `<div class="gs-sec-title">${t('Vassals')}</div>` + vassalsOf(s, c.id).map(v => { const vc = s.countries[v]; return `<div class="gs-row-card"><span>${flag(vc, 22)} ${esc(nameOf(ctx, v))} · ${t('Liberty desire')} ${fmt(vc?.libertyDesire || 0)}%</span><span class="nowrap">${cmdBtn(t('Demand tribute'), { type: 'demandVassalTribute', target: v }, 'tiny', t('Demand gold from a vassal; this raises its desire for liberty.'))}${cmdBtn(t('Grant privileges'), { type: 'grantVassalPrivileges', target: v }, 'tiny', t('Confirm a vassal\'s privileges to lower its desire for liberty.'))}${cmdBtn(t('Offer independence'), { type: 'negotiateIndependence', target: v }, 'tiny')}${cmdBtn(t('Grant independence'), { type: 'grantIndependence', vassal: v }, 'tiny')}</span></div>`; }).join('') : ''}
    ${overlordOf(s, c.id) ? `<div class="gs-note">${t('Your realm is a vassal of')} ${esc(nameOf(ctx, overlordOf(s, c.id)))}.</div>` : ''}
  </div>`;
}
function peaceText(ctx, terms = {}) {
  const s = ctx.state;
  const tr = (terms.transfer || []).map(id => t(s.provinces[id]?.name || id)).join(', ');
  return `${t('White peace')}${tr ? ` · ${t('Cede provinces')}: ${tr}` : ''}${terms.reparations ? ` · ${t('Reparations')}: ${terms.reparations} ${t('Gold')}` : ''}`;
}

// ------------------------------------------------------------------ military & navy
function renderMilitary(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  const armies = s.armies.filter(a => a.country === c.id);
  const provs = countryProvinces(s, c.id).filter(p => p.controller === c.id);
  const freeGens = c.generals.filter(g => !g.assignedArmy && g.alive !== false);
  const wars = s.wars.filter(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  const enemyIds = [...new Set(wars.flatMap(w => w.attackers.includes(c.id) ? w.defenders : w.attackers))];
  const myFronts = (s.frontlines || []).filter(f => f.country === c.id);
  const reports = s.battleReports.slice(-8).reverse();
  const doc = GS_DOCTRINES[c.doctrine] || GS_DOCTRINES.feudal_host;
  return `<div class="panel-pad">
    <h3>${t('Military')}</h3>
    <div class="gs-card"><div class="gs-row"><b>${t('Military doctrine')}: ${esc(t(doc.name))}</b><span class="small muted">${esc(t(doc.desc))}</span></div><div class="small">${esc(effectText({ mods: doc.effects }))}</div><div class="chips" style="margin-top:5px">${GS_DOCTRINE_KEYS.map(id => id === c.doctrine ? `<span class="chip gold">${esc(t(GS_DOCTRINES[id].name))}</span>` : cmdBtn(t(GS_DOCTRINES[id].name), { type: 'setDoctrine', doctrineId: id }, 'tiny', `${t(GS_DOCTRINES[id].desc)} — ${costText(GS_DOCTRINES[id].cost)}`)).join('')}</div></div>
    <div class="gs-note small">${t('Select an army, then click a province and use "Move selected army here". Movement follows province borders, needs military access through neutral land and needs transports for sea crossings.')}</div>
    <div class="gs-note small">${t('Armies dig in when ordered to entrench; entrenchment aids defence and sieges but fades on the march. Armies cut off from supply lose organisation and strength each day, and prolonged war exhausts the realm.')}</div>
    <div class="gs-sec-title">${t('Armies')}</div>
    ${armies.length ? armies.map(a => {
      const gen = a.general ? findGeneral(s, c.id, a.general) : null; const p = s.provinces[a.province];
      return `<div class="gs-card ${ctx.ui.selArmy === a.id ? 'sel' : ''}"><div class="gs-row"><b>${esc(a.name)}</b><span class="small muted">${esc(t(p?.name || a.province))} · ${fmt(a.strength, 1)} ${t('regiments')}</span></div>
        <div class="small muted">${esc(armySummary(a))}</div>
        <div class="gs-grid4 small"><span>${t('Org')} ${fmt(a.org)}%</span><span>${t('Morale')} ${fmt(a.morale)}%</span><span>${t('Supply')} ${fmt(a.supply)}%</span><span>${t('Ready')} ${fmt(a.readiness)}%</span></div>
        <div class="gs-grid4 small"><span>${t('Entrenchment')} ${fmt(p?.entrenchment || 0)}%</span><span>${t('Shaken')}: ${a.shaken ? t('Yes') : t('No')}</span><span>${t('War exhaustion')} ${fmt(c.warExhaustion || 0)}%</span><span>${t('Equipment')} ${fmt(a.equipment ?? 70)}%</span></div>
        <div class="gs-grid4 small"><span>${t('Experience')} ${fmt(a.experience || 0)}</span><span>${t('Frontline')}: ${myFronts.length ? `<select data-gs-change="assign-frontline" data-army="${a.id}" class="gs-select tiny"><option value="">${t('Unassigned')}</option>${myFronts.map(f => `<option value="${f.id}" ${a.frontlineId === f.id ? 'selected' : ''}>${esc(nameOf(ctx, f.against))}</option>`).join('')}</select>` : esc(t('None'))}</span><span>${a.frontlineId ? `<span class="chip tiny-chip">${esc(t('Assigned'))}</span>` : ''}</span></div>
        <div class="gs-row"><span class="small">${t('General')}: ${gen ? `${esc(gen.name)} (${t('Skill')} ${gen.skill} · ${t('Experience')} ${Math.round(gen.experience || 0)})` : `<select data-gs-change="assign-general" data-army="${a.id}" class="gs-select tiny"><option value="">${t('No general')}</option>${freeGens.concat(gen ? [gen] : []).map(g => `<option value="${g.id}" ${gen && g.id === gen.id ? 'selected' : ''}>${esc(g.name)} (${g.skill})</option>`).join('')}</select>`}</span>
        <span class="small">${a.battleId ? `<span class="chip bad">${t('In battle')}</span>` : a.order ? `<span class="chip">${t('Marching to')} ${esc(t(s.provinces[a.order.target]?.name || a.order.target))} (${Math.round((a.order.progress || 0) + (a.order.step || 0))}/${(a.order.steps || []).length})</span>` : `<span class="chip">${t('Ready')}</span>`}</span></div>
        ${gen ? `<div class="small">${t('Abilities')}: ${generalAbilities(gen).map(ab => `<span class="chip tiny" title="${esc(t(ab.desc || ''))}">${esc(t(ab.trait))}</span>`).join(' ')}</div>` : ''}
        <div class="gs-actions wrap">${actBtn(t(ctx.ui.selArmy === a.id ? 'Selected' : 'Select'), 'select-army', { id: a.id }, ctx.ui.selArmy === a.id ? 'primary' : 'tiny')}${cmdBtn(t('Entrench'), { type: 'entrenchArmy', armyId: a.id }, 'tiny', t('Prepare fieldworks in the current province.'))}${cmdBtn(t('Reinforce'), { type: 'reinforceArmy', armyId: a.id }, 'tiny', t('Spend gold and manpower to replace losses.'))}${cmdBtn(t('Stop'), { type: 'stopArmy', armyId: a.id }, 'tiny')}${cmdBtn(t('Disband'), { type: 'disbandArmy', armyId: a.id }, 'tiny danger')}</div>
      </div>`;
    }).join('') : `<div class="muted small">${t('No armies. Recruit a force below.')}</div>`}
    <div class="gs-sec-title">${t('Recruit an army')}</div>
    <div class="gs-form">
      <label class="gs-field"><span>${t('Army template')}</span><select id="gsRecruitTpl">${GS_TEMPLATES.map(tp => { const cost = templateCost(tp.id); return `<option value="${tp.id}">${esc(t(tp.name))} — ${cost.regiments} ${t('regiments')}, ${cost.gold} ${t('Gold')}, ${cost.food} ${t('Food')}, ${cost.manpower} ${t('manpower')}</option>`; }).join('')}</select></label>
      <label class="gs-field"><span>${t('Province')}</span><select id="gsRecruitProv">${provs.map(p => `<option value="${p.id}" ${p.id === c.capital ? 'selected' : ''}>${esc(t(p.name))} (${fmt(p.population)})</option>`).join('')}</select></label>
      <label class="gs-field"><span>${t('General')}</span><select id="gsRecruitGen"><option value="">${t('No general')}</option>${freeGens.map(g => `<option value="${g.id}">${esc(g.name)} (${g.skill})</option>`).join('')}</select></label>
      <div class="small muted" id="gsRecruitCost"></div>
      <div class="gs-actions"><button class="gs-btn primary" data-gs-act="recruit-army">${t('Recruit')}</button></div>
    </div>
    <div class="gs-sec-title">${t('Frontlines and battle plans')}</div>
    ${myFronts.length ? myFronts.map(f => `<div class="gs-row-card"><div><b>${esc(t('Against'))}: ${esc(nameOf(ctx, f.against))}</b><div class="small muted">${t('Stance')}: ${esc(t(f.stance === 'advance' ? 'Advance' : 'Defend'))} · ${f.armies.length} ${t('armies')} · ${esc(f.created)}</div></div><span class="nowrap">${cmdBtn(t(f.stance === 'advance' ? 'Hold' : 'Advance'), { type: 'setFrontlineStance', frontlineId: f.id, stance: f.stance === 'advance' ? 'defend' : 'advance' }, 'tiny')}${cmdBtn(t('Delete'), { type: 'deleteFrontline', frontlineId: f.id }, 'tiny danger')}</span></div>`).join('') : `<div class="muted small">${t('No frontlines. Create one against a neighbouring realm or enemy.')}</div>`}
    <div class="gs-form">
      <label class="gs-field"><span>${t('Against')}</span><select id="gsFrontTarget">${Object.values(s.countries).filter(o => o.id !== c.id && !o.defeated).map(o => `<option value="${o.id}" ${enemyIds.includes(o.id) ? 'selected' : ''}>${esc(t(o.name))}${enemyIds.includes(o.id) ? ' ⚔' : ''}</option>`).join('')}</select></label>
      <label class="gs-field"><span>${t('Stance')}</span><select id="gsFrontStance"><option value="defend">${t('Defend')}</option><option value="advance">${t('Advance')}</option></select></label>
      <div class="gs-actions"><button class="gs-btn" data-gs-act="create-frontline">${t('Create frontline')}</button></div>
    </div>
    <div class="gs-sec-title">${t('Battle reports')}</div>
    ${reports.length ? reports.map(r => `<div class="gs-row-card"><div><b>${esc(t(r.provinceName))}</b> — ${esc(t(r.winnerName))} ${t('won')} · ${r.startDate} → ${r.endDate}<div class="small muted">${t('Casualties')}: ${fmt(r.casualtiesA)} / ${fmt(r.casualtiesB)} · ${r.days} ${t('days')}</div></div></div>`).join('') : `<div class="muted small">${t('No battles have been fought yet.')}</div>`}
    <div class="gs-sec-title">${t('Sieges')}</div>
    ${(() => { const sieges = Object.values(s.provinces).filter(p => p.siege && (p.siege.attacker === c.id || p.siege.defender === c.id || p.controller === c.id || p.owner === c.id)); return sieges.length ? sieges.map(p => { const sg = p.siege; const phIdx = Math.max(0, SIEGE_PHASES.indexOf(sg.phase)); return `<div class="gs-card"><div class="gs-row"><b>${esc(t(p.name))}</b><span class="small muted">${t('Attacker')}: ${esc(nameOf(ctx, sg.attacker))} · ${t('Defender')}: ${esc(nameOf(ctx, sg.defender))}</span></div><div class="small">${t('Phase')}: ${esc(t(SIEGE_PHASE_LABELS[sg.phase] || sg.phase))} (${phIdx + 1}/${SIEGE_PHASES.length}) · ${fmt(sg.progress || 0)}% · ${t('Garrison')} ${fmt(sg.garrison || 0, 1)} · ${t('Breaches')}: ${sg.breaches || 0}${sg.paused ? ` · <span class="bad">${t('Paused')}</span>` : ''}</div>${bar(sg.progress || 0)}</div>`; }).join('') : `<div class="muted small">${t('No active sieges.')}</div>`; })()}
    <div class="gs-sec-title">${t('Occupation policy')}</div>
    <div class="gs-card"><div class="chips">${OCCUPATION_POLICY_IDS.map(id => { const pol = OCCUPATION_POLICIES[id] || {}; return cmdBtn(t(pol.name || id), { type: 'setOccupationPolicy', policy: id }, (c.occupationPolicy || 'measured') === id ? 'tiny primary' : 'tiny', t(pol.desc || '')); }).join('')}</div><div class="small muted">${esc(t((OCCUPATION_POLICIES[c.occupationPolicy || 'measured'] || {}).desc || ''))}</div></div>
    <div class="gs-sec-title">${t('Naval invasions')}</div>
    ${(() => { const plan = c.ai?.invasionPlan; const opts = []; for (const a of armies) { if (a.battleId) continue; for (const pid of invasionTargetsFor(s, c.id, a.id)) opts.push({ army: a, pid }); } return `${plan ? `<div class="gs-note good small">${t('Planned invasion')}: ${esc(plan.armyId ? (s.armies.find(x => x.id === plan.armyId)?.name || plan.armyId) : '')} → ${esc(t(plan.targetName || s.provinces[plan.targetId]?.name || plan.targetId || ''))} · ${esc(t({ gather_fleet: 'Gathering fleet', gather: 'Gathering fleet', embark: 'Embarking', sail: 'Sailing', landed: 'Landed' }[plan.step] || plan.step || ''))} ${cmdBtn(t('Cancel plan'), { type: 'cancelInvasion' }, 'tiny danger')}</div>` : ''}${opts.length ? `<div class="gs-row wrap"><select id="gsInvasionTarget" class="gs-select">${opts.map(o => `<option value="${o.army.id}|${o.pid}">${esc(o.army.name)} → ${esc(t(s.provinces[o.pid]?.name || o.pid))}</option>`).join('')}</select>${actBtn(t('Plan naval invasion'), 'plan-invasion', {}, 'primary')}</div><div class="small muted">${t('The realm gathers transports and warships, embarks the army and sails to the target coast. The army lands and starts a siege if the province is fortified.')}</div>` : `<div class="muted small">${t('No army can reach a hostile coast by sea right now.')}</div>`}`; })()}
    <div class="gs-sec-title">${t('Calls to arms')}</div>
    ${wars.length ? (() => { const calls = []; for (const w of wars) { const enemies = (w.attackers.includes(c.id) ? w.defenders : w.attackers).filter(id => id !== c.id); const allies = s.diplomacy.treaties.filter(tr => ['alliance', 'defensive_pact', 'federation'].includes(tr.type) && !tr.secret && (tr.a === c.id || tr.b === c.id)).map(tr => tr.a === c.id ? tr.b : tr.a).filter(id => id !== c.id && !w.attackers.includes(id) && !w.defenders.includes(id) && s.countries[id] && !s.countries[id].defeated); for (const aId of [...new Set(allies)]) for (const eId of enemies) calls.push({ ally: aId, enemy: eId }); } return calls.length ? `<div class="small muted">${t('Ask an ally or subject to join your war. Allies weigh their treaties, strength and interests.')}</div><div class="chips">${calls.map(cl => `<span class="chip">${esc(nameOf(ctx, cl.ally))} vs ${esc(nameOf(ctx, cl.enemy))} ${actBtn(t('Call to arms'), 'invite-to-war', { ally: cl.ally, enemy: cl.enemy }, 'tiny')}</span>`).join(' ')}</div>` : `<div class="muted small">${t('No free ally is available to call to arms.')}</div>`; })() : `<div class="muted small">${t('You are not at war.')}</div>`}
  </div>`;
}

function renderNavy(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  const fleets = s.fleets.filter(f => f.country === c.id);
  const ports = countryProvinces(s, c.id).filter(p => p.controller === c.id && p.buildings.port > 0);
  const coasts = Object.values(s.provinces).filter(p => s.world.provinces[p.index]?.coastal);
  return `<div class="panel-pad">
    <h3>${t('Navy')}</h3>
    <div class="gs-note small">${t('Warships fight for control of the sea; transports carry armies across sea crossings. Move an army across water with the Move command when a fleet with enough transports waits in its province.')}</div>
    <div class="gs-sec-title">${t('Fleets')}</div>
    ${fleets.length ? fleets.map(f => {
      const p = s.provinces[f.province]; const adm = (c.admirals || []).find(a => a.id === f.admiral);
      return `<div class="gs-card"><div class="gs-row"><b>⚓ ${esc(f.name)}</b><span class="small muted">${esc(t(p?.name || f.province))}</span></div>
        <div class="small">${f.ships} ${t('warships')} · ${f.transports} ${t('transports')} · ${t('Org')} ${fmt(f.org)}% · ${t('Morale')} ${fmt(f.morale)}%</div>
        <div class="small muted">${t('Admiral')}: ${adm ? `${esc(adm.name)} (${t('Skill')} ${adm.skill})` : t('None')}${f.order ? ` · ${t('Sailing to')} ${esc(t(s.provinces[f.order.path[f.order.path.length - 1]]?.name || ''))}` : ''}</div>
        <div class="gs-row"><label class="gs-inline small">${t('Move to')} <select data-gs-change="move-fleet" data-fleet="${f.id}" class="gs-select tiny"><option value="">${t('Choose coast')}</option>${coasts.map(cp => `<option value="${cp.id}">${esc(t(cp.name))}${cp.owner === c.id ? ' ★' : ''}</option>`).join('')}</select></label>
        <label class="gs-inline small">${t('Admiral')} <select data-gs-change="assign-admiral" data-fleet="${f.id}" class="gs-select tiny"><option value="">${t('None')}</option>${(c.admirals || []).map(a => `<option value="${a.id}" ${f.admiral === a.id ? 'selected' : ''}>${esc(a.name)} (${a.skill})</option>`).join('')}</select></label></div>
      </div>`;
    }).join('') : `<div class="muted small">${t('No fleets.')}</div>`}
    <div class="gs-sec-title">${t('Shipyards')}</div>
    ${ports.length ? `<div class="gs-form">
      <label class="gs-field"><span>${t('Port')}</span><select id="gsFleetPort">${ports.map(p => `<option value="${p.id}">${esc(t(p.name))}</option>`).join('')}</select></label>
      <label class="gs-field"><span>${t('Warships')}</span><input id="gsFleetShips" type="number" min="0" max="10" value="2"></label>
      <label class="gs-field"><span>${t('Transports')}</span><input id="gsFleetTrans" type="number" min="0" max="6" value="2"></label>
      <div class="gs-actions"><button class="gs-btn primary" data-gs-act="build-fleet">${t('Build fleet')}</button></div>
    </div>` : `<div class="gs-note">${t('Build a harbour in a coastal province first.')}</div>`}
    <div class="gs-actions">${actBtn(t('Open naval map mode'), 'map-mode', { mode: 'naval' })}</div>
  </div>`;
}

function renderLogistics(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  const provs = countryProvinces(s, c.id).filter(p => p.controller === c.id);
  const list = provs.slice().sort((a, b) => (a.supplyRatio ?? 1) - (b.supplyRatio ?? 1));
  const problems = list.filter(p => (p.supplyRatio ?? 1) < 0.75);
  return `<div class="panel-pad">
    <h3>${t('Logistics')}</h3>
    <div class="gs-note small">${t('Supply capacity depends on infrastructure, warehouses, ports, terrain, weather and ownership. An army with low supply loses organisation and morale each day.')}</div>
    <div class="gs-grid2">
      <div><span class="muted">${t('Provinces at risk')}</span><b>${problems.length}</b></div>
      <div><span class="muted">${t('Average supply')}</span><b>${pct(list.reduce((n, p) => n + (p.supplyRatio ?? 1), 0) / Math.max(1, list.length))}</b></div>
    </div>
    ${problems.length ? `<div class="gs-note warn">${t('Provinces with supply problems')}: ${problems.map(p => esc(t(p.name))).join(', ')}</div>` : `<div class="gs-note">${t('All controlled provinces are adequately supplied.')}</div>`}
    <div class="gs-actions">${actBtn(t('Open supply map mode'), 'map-mode', { mode: 'supply' })} ${actBtn(t('Open infrastructure map mode'), 'map-mode', { mode: 'infrastructure' })}</div>
    <div class="gs-sec-title">${t('Supply network')}</div>
    ${list.map(p => { const geo = s.world.provinces[p.index]; const armies = s.armies.filter(a => a.province === p.id && a.country === c.id); return `<div class="gs-card"><div class="gs-row"><b>${esc(t(p.name))}</b><span class="small muted">${t('Capacity')} ${fmt(p.supplyCap || 0, 1)} · ${t('Demand')} ${fmt(p.supplyDemand || 0, 1)} · ${armies.length} ${t('armies')} · ${pct(p.supplyRatio ?? 1)}</span></div>${bar((p.supplyRatio ?? 1) * 100, 100, (p.supplyRatio ?? 1) < 0.75 ? 'bad' : 'good')}
      <div class="small muted">${t('Infrastructure')} ${fmt(p.infrastructure, 2)} · ${t('Roads')} ${p.buildings.road || 0} · ${t('Warehouses')} ${p.buildings.warehouse || 0} · ${t('Port')} ${p.buildings.port || 0}</div>
      <div class="gs-actions">${cmdBtn(t('Build road'), { type: 'build', provinceId: p.id, buildingId: 'road' }, 'tiny')}${cmdBtn(t('Build warehouse'), { type: 'build', provinceId: p.id, buildingId: 'warehouse' }, 'tiny')}${geo?.coastal ? cmdBtn(t('Build harbour'), { type: 'build', provinceId: p.id, buildingId: 'port' }, 'tiny') : ''}</div></div>`; }).join('')}
  </div>`;
}

// ------------------------------------------------------------------ society panels
function renderPopulation(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  const provs = countryProvinces(s, c.id); const ctrl = controlledProvinces(s, c.id);
  const pop = provs.reduce((n, p) => n + p.population, 0);
  const urban = provs.reduce((n, p) => n + p.population * (p.urbanShare || 0.15), 0);
  const workforce = pop * 0.52; const taxable = pop * 0.31;
  const avgStab = provs.reduce((n, p) => n + p.stability, 0) / Math.max(1, provs.length);
  const avgStabCtl = ctrl.reduce((n, p) => n + p.stability, 0) / Math.max(1, ctrl.length);
  const schools = provs.reduce((n, p) => n + (p.buildings.school || 0) + (p.buildings.university || 0) * 2, 0);
  const living = provs.reduce((n, p) => n + (p.livingStandard ?? 45), 0) / Math.max(1, provs.length);
  const literacy = provs.reduce((n, p) => n + p.population * (p.literacy ?? 0.1), 0) / Math.max(1, pop);
  const unemployment = provs.reduce((n, p) => n + p.population * (p.unemployment ?? 0.06), 0) / Math.max(1, pop);
  const sorted = provs.slice().sort((a, b) => b.population - a.population);
  const demo = s.demographics?.last || null;
  return `<div class="panel-pad">
    <h3>${t('Population')}</h3>
    <div class="gs-grid2">
      <div><span class="muted">${t('Total population')}</span><b>${fmt(pop)}</b></div>
      <div><span class="muted">${t('Controlled population')}</span><b>${fmt(ctrl.reduce((n, p) => n + p.population, 0))}</b></div>
      <div><span class="muted">${t('Urban population')}</span><b>${fmt(urban)} (${pct(urban / Math.max(1, pop))})</b></div>
      <div><span class="muted">${t('Rural population')}</span><b>${fmt(pop - urban)}</b></div>
      <div><span class="muted">${t('Workforce')}</span><b>${fmt(workforce)}</b></div>
      <div><span class="muted">${t('Taxable population')}</span><b>${fmt(taxable)}</b></div>
      <div><span class="muted">${t('Literacy and schools')}</span><b>${pct(literacy)} · ${schools} ${t('institutions')}</b></div>
      <div><span class="muted">${t('Living standards')}</span><b>${fmt(living, 1)} / 100</b></div>
      <div><span class="muted">${t('Food security')}</span><b>${c.foodShortage ? t('Shortage') : (c.resources.food > 150 ? t('Secure') : t('Tight'))}</b></div>
      <div><span class="muted">${t('Unemployment')}</span><b>${pct(unemployment)}</b></div>
      <div><span class="muted">${t('Average provincial stability')}</span><b>${fmt(avgStab)}%</b></div>
      <div><span class="muted">${t('Controlled stability')}</span><b>${fmt(avgStabCtl)}%</b></div>
    </div>
    <div class="gs-note small">${t('Population changes slowly each month through births, deaths, food supply, living standards, urbanisation and migration between provinces. Migration is gradual and limited to neighbouring provinces of the same realm; people move toward provinces with better living standards and less unemployment.')}</div>
    ${demo ? `<div class="gs-sec-title">${t('Demography')} <span class="muted">${esc(formatDate(s.date))}</span></div>
    <div class="gs-card"><div class="gs-grid2">
      <div><span class="muted">${t('Births')}</span><b>${fmt(demo.births || 0)}</b></div>
      <div><span class="muted">${t('Deaths')}</span><b>${fmt(demo.deaths || 0)}</b></div>
      <div><span class="muted">${t('Natural growth')}</span><b>${fmt(demo.natural || 0)}</b></div>
      <div><span class="muted">${t('Urbanisation')}</span><b>${fmt(demo.urbanisation || 0, 1)}%</b></div>
      <div><span class="muted">${t('Internal migration')}</span><b>${fmt(demo.internalMigrants || 0)}</b></div>
      <div><span class="muted">${t('Cross-border migration')}</span><b>${fmt(demo.migrants || 0)}</b></div>
      <div><span class="muted">${t('Refugees')}</span><b>${fmt(demo.refugees || 0)}</b></div>
      <div><span class="muted">${t('Average independence movement')}</span><b>${fmt(demo.independenceAvg || 0, 1)}</b></div>
    </div><div class="small muted">${t('Births and deaths follow food, living standards, urban life, taxes, war and famine. People move toward work, peace and markets; refugees flee devastated or occupied provinces.')}</div></div>` : ''}
    ${(s.demographics?.history || []).length ? `<div class="gs-sec-title">${t('World demography by year')}</div>
    <div class="gs-table-scroll"><table class="gs-tbl"><thead><tr><th>${t('Year')}</th><th>${t('Population')}</th><th>${t('Births')}</th><th>${t('Deaths')}</th><th>${t('Natural growth')}</th><th>${t('Migration')}</th><th>${t('Urbanisation')}</th></tr></thead><tbody>
      ${(s.demographics?.history || []).slice(-12).reverse().map(h => `<tr><td>${h.year}</td><td>${fmt(h.population)}</td><td>${fmt(h.births || 0)}</td><td>${fmt(h.deaths || 0)}</td><td class="${(h.natural || 0) >= 0 ? 'good' : 'bad'}">${(h.natural || 0) > 0 ? '+' : ''}${fmt(h.natural || 0)}</td><td>${(h.migrants || 0) > 0 ? '+' : ''}${fmt(h.migrants || 0)}</td><td>${fmt(h.urbanisation || 0, 1)}%</td></tr>`).join('')}
    </tbody></table></div><div class="small muted">${t('Yearly records of the whole world, kept as the campaign runs. They show how births, deaths, migration and urbanisation changed the population.')}</div>` : ''}
    <div class="gs-sec-title">${t('Provinces by population')}</div>
    <div class="gs-table-scroll"><table class="gs-tbl"><thead><tr><th>${t('Province')}</th><th>${t('Population')}</th><th>${t('Urban')}</th><th>${t('Living standards')}</th><th>${t('Literacy')}</th><th>${t('Unemployment')}</th><th>${t('Stability')}</th><th>${t('Migration')}</th><th>${t('Independence movement')}</th></tr></thead><tbody>
      ${sorted.map(p => `<tr><td><button class="link" data-gs-act="select-province" data-id="${p.id}">${esc(t(p.name))}</button></td><td>${fmt(p.population)}</td><td>${pct(p.urbanShare || 0)}</td><td>${fmt(p.livingStandard ?? 45, 1)}</td><td>${pct(p.literacy ?? 0.1)}</td><td>${pct(p.unemployment ?? 0.06)}</td><td>${fmt(p.stability)}%</td><td class="${(p.migrationNet || 0) >= 0 ? 'good' : 'bad'}">${(p.migrationNet || 0) > 0 ? '+' : ''}${fmt(p.migrationNet || 0)}</td><td class="${(p.independence || 0) >= 50 ? 'bad' : ''}">${fmt(p.independence || 0)}</td></tr>`).join('')}
    </tbody></table></div>
  </div>`;
}

function renderCulture(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  const provs = countryProvinces(s, c.id);
  const groups = {}; for (const p of provs) groups[p.culture] = (groups[p.culture] || 0) + p.population;
  const total = Object.values(groups).reduce((a, b) => a + b, 0) || 1;
  const cur = GS_POLICIES.culture.find(x => x.id === c.policies.culture) || GS_POLICIES.culture[0];
  return `<div class="panel-pad">
    <h3>${t('Culture')}</h3>
    <div class="gs-grid2">
      <div><span class="muted">${t('Primary culture')}</span><b>${esc(t(GS_CULTURES[c.culture]?.name || c.culture))}</b></div>
      <div><span class="muted">${t('Cultural influence')}</span><b>${fmt(c.cultureInfluence, 1)}</b></div>
      <div><span class="muted">${t('National unity')}</span><b>${fmt(c.unity)}%</b></div>
      <div><span class="muted">${t('Cultural acceptance')}</span><b>${fmt(c.tolerance)}%</b></div>
    </div>
    <div class="gs-sec-title">${t('Cultural composition')}</div>
    ${Object.entries(groups).map(([k, v]) => `<div class="gs-row-card"><span><i class="swatch" style="background:${GS_CULTURES[k]?.color || '#999'}"></i>${esc(t(GS_CULTURES[k]?.name || k))}</span><span>${fmt(v)} (${pct(v / total)})</span></div>`).join('')}
    <label class="gs-field"><span>${t('Cultural policy')}</span><select data-gs-change="policy" data-category="culture">${GS_POLICIES.culture.map(o => `<option value="${o.id}" ${o.id === cur.id ? 'selected' : ''}>${esc(t(o.name))}</option>`).join('')}</select></label>
    <div class="small muted">${esc(t(cur.desc))}</div>
    <div class="gs-note small">${t('Cultural institutions, integration, local traditions and autonomy all shape unity and stability. Strong policies slowly spread the official culture; integration is never instant.')}</div>
    <div class="gs-actions">${actBtn(t('Open cultural map mode'), 'map-mode', { mode: 'culture' })}</div>
    <div class="gs-sec-title">${t('Cultural buildings')}</div>
    ${provs.slice(0, 8).map(p => `<div class="gs-row-card"><span><button class="link" data-gs-act="select-province" data-id="${p.id}">${esc(t(p.name))}</button> <span class="muted small">${esc(t(GS_CULTURES[p.culture]?.name || p.culture))}</span></span><span class="nowrap">${cmdBtn(t('Build school'), { type: 'build', provinceId: p.id, buildingId: 'school' }, 'tiny')}${cmdBtn(t('Build university'), { type: 'build', provinceId: p.id, buildingId: 'university' }, 'tiny')}</span></div>`).join('')}
  </div>`;
}

function renderReligion(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  const provs = countryProvinces(s, c.id);
  const groups = {}; for (const p of provs) groups[p.religion] = (groups[p.religion] || 0) + p.population;
  const total = Object.values(groups).reduce((a, b) => a + b, 0) || 1;
  const cur = GS_POLICIES.religion.find(x => x.id === c.policies.religion) || GS_POLICIES.religion[0];
  const lawOpt = GS_LAW_BY_ID.religious_tolerance.options.find(o => o.id === c.laws.religious_tolerance);
  return `<div class="panel-pad">
    <h3>${t('Religion')}</h3>
    <div class="gs-grid2">
      <div><span class="muted">${t('Official faith')}</span><b>${esc(t(GS_RELIGIONS[c.religion]?.name || c.religion))}</b></div>
      <div><span class="muted">${t('Religious tolerance')}</span><b>${fmt(c.tolerance)}%</b></div>
      <div><span class="muted">${t('Religious influence')}</span><b>${fmt(c.religiousInfluence, 1)}</b></div>
      <div><span class="muted">${t('Religious law')}</span><b>${esc(t(lawOpt?.name || c.laws.religious_tolerance))}</b></div>
    </div>
    <div class="gs-sec-title">${t('Religious composition')}</div>
    ${Object.entries(groups).map(([k, v]) => `<div class="gs-row-card"><span><i class="swatch" style="background:${GS_RELIGIONS[k]?.color || '#999'}"></i>${esc(t(GS_RELIGIONS[k]?.name || k))}</span><span>${fmt(v)} (${pct(v / total)})</span></div>`).join('')}
    <label class="gs-field"><span>${t('Religious policy')}</span><select data-gs-change="policy" data-category="religion">${GS_POLICIES.religion.map(o => `<option value="${o.id}" ${o.id === cur.id ? 'selected' : ''}>${esc(t(o.name))}</option>`).join('')}</select></label>
    <div class="small muted">${esc(t(cur.desc))}</div>
    <div class="gs-note small">${t('Strict faith supports the clergy and stability but slows research. Tolerance helps trade and population. Reform divides the clergy.')}</div>
    <div class="gs-actions">${actBtn(t('Open religious map mode'), 'map-mode', { mode: 'religion' })}</div>
    <div class="gs-sec-title">${t('Religious institutions')}</div>
    ${provs.slice(0, 8).map(p => `<div class="gs-row-card"><span><button class="link" data-gs-act="select-province" data-id="${p.id}">${esc(t(p.name))}</button> <span class="muted small">${esc(t(GS_RELIGIONS[p.religion]?.name || p.religion))} · ${p.buildings.church || 0}</span></span>${cmdBtn(t('Build church'), { type: 'build', provinceId: p.id, buildingId: 'church' }, 'tiny')}</div>`).join('')}
  </div>`;
}

function renderIntelligence(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  c.intel = c.intel || { network: 20, counter: 20 };
  const others = Object.values(s.countries).filter(o => o.id !== c.id && !o.defeated);
  const accFor = (o) => Math.max(0.3, Math.min(0.95, 0.3 + c.intel.network / 200 + getRelation(s, c.id, o.id) / 350 + (hasTreaty(s, 'trade_agreement', c.id, o.id) ? 0.12 : 0)));
  return `<div class="panel-pad">
    <h3>${t('Intelligence')}</h3>
    <div class="gs-note small">${t('You do not know everything about foreign realms. Reports are estimates. Stronger spy networks and better relations make them more reliable.')}</div>
    <div class="gs-grid2">
      <div><span class="muted">${t('Spy network strength')}</span><b>${fmt(c.intel.network)} / 100</b>${bar(c.intel.network)}</div>
      <div><span class="muted">${t('Counterintelligence')}</span><b>${fmt(c.intel.counter)} / 100</b>${bar(c.intel.counter)}</div>
    </div>
    <div class="gs-actions">${cmdBtn(t('Expand spy network (60 gold)'), { type: 'investIntelligence', kind: 'network', gold: 60 }, 'primary')} ${cmdBtn(t('Improve counterintelligence (60 gold)'), { type: 'investIntelligence', kind: 'counter', gold: 60 })}</div>
    ${(() => { const ta = aiThreatAssessment(s, c.id); return `<div class="gs-sec-title">${t('Threat assessment')} <span class="muted">${esc(t(THREAT_LEVELS[ta.level] || ta.level))} · ${ta.score}/100</span></div>
    <div class="gs-card">${ta.threats.length ? ta.threats.map(x => `<div class="gs-row-card"><div><span>${flag(s.countries[x.id], 22)} <b>${esc(t(x.name))}</b> <span class="chip tiny">${esc(t(THREAT_LEVELS[x.level] || x.level))}</span> <span class="small muted">${x.score}/100</span></span><div class="small muted">${esc(x.factors.map(f => t(THREAT_FACTORS[f] || f)).join(' · '))}</div></div><span class="small muted nowrap">${t('Relation')} ${x.relation > 0 ? '+' : ''}${x.relation}</span></div>`).join('') : `<div class="small muted">${t('No nearby realms pose a threat.')}</div>`}</div>
    <div class="small muted">${t('Threat scores combine shared borders or sea routes, army size, relations, rivalries, treaties and active wars. The AI uses the same assessment when it considers war.')}</div>`; })()}
    <div class="gs-sec-title">${t('Spy networks and missions')}</div>
    ${others.map(o => {
      const net = networkOf(c, o.id); const active = (c.intel.missions || []).find(m => m.targetId === o.id && m.status === 'active');
      return `<div class="gs-card"><div class="gs-row"><span>${flag(o, 22)} <b>${esc(t(o.name))}</b></span><span class="small muted">${t('Spy network')} ${fmt(net, 1)} / 100</span></div>${bar(net)}
        ${active ? `<div class="small">${t('Active mission')}: ${esc(t(GS_SPY_MISSION_BY_ID[active.type]?.name || active.type))} · ${Math.max(0, (active.endDay || 0) - s.dayCount)} ${t('days')} · ${t('Success chance')} ${pct(active.chance || 0)}</div>` : `<div class="gs-row wrap">${GS_SPY_MISSIONS.map(m => { const av = missionAvailable(c, o.id, m.id); const ch = missionChance(c, o, m); const rk = discoveryRisk(c, o, m); return cmdBtn(`${t(m.name)} · ${Math.round(ch * 100)}%`, { type: 'startEspionageMission', target: o.id, missionId: m.id }, av.ok ? 'tiny' : 'tiny off', `${t(m.desc)} · ${t('Cost')}: ${Object.entries(m.cost || {}).map(([k, v]) => `${v} ${t(k === 'gold' ? 'Gold' : 'Influence')}`).join(', ')} · ${t('Discovery risk')}: ${Math.round(rk * 100)}%${av.ok ? '' : ' · ' + t(av.reason, av.vars)}`); }).join('')}</div>`}
      ${(() => { const sec = (c.intel.secrets || {})[o.id]; if (!sec) return ''; const parts = []; if (sec.army) parts.push(`${t('Army report')}: ${fmt(sec.army.total, 1)} ${t('regiments')} (${t('day')} ${sec.army.atDay})`); if (sec.economy) parts.push(`${t('Economic report')}: ${t('Treasury')} ${fmt(sec.economy.treasury)}, ${t('income')} ${fmt(sec.economy.income)}, ${fmt(sec.economy.stability)}% ${t('Stability')} (${t('day')} ${sec.economy.atDay})`); if (sec.treaties) parts.push(`${t('Secret treaties')}: ${(sec.treaties.list || []).length ? sec.treaties.list.map(tr => `${esc(nameOf(ctx, tr.a === o.id ? tr.b : tr.a))} (${esc(t(TREATY_NAMES[tr.type] || tr.type))})`).join(', ') : t('None')}`); return `<div class="small muted">${t('Reports')}: ${parts.join(' · ')}</div>`; })()}
      </div>`;
    }).join('')}
    <div class="gs-sec-title">${t('Foreign reports')}</div>
    ${others.map(o => {
      const acc = accFor(o); const plan = o.ai?.lastPlan || aiExplain(s, o); const goalText = (plan?.goals || []).slice(0, 3).map(g => t(GOAL_LABELS[g] || g)).join(' · ');
      const intents = plan?.intentions || (() => { try { return aiIntentions(s, o); } catch (err) { return null; } })();
      const army = s.armies.filter(a => a.country === o.id).reduce((n, a) => n + a.strength, 0);
      const provs = countryProvinces(s, o.id).length; const est = (lo, hi) => acc >= 0.8 ? fmt(lo, 1) : `${fmt(lo * 0.78, 1)} – ${fmt(hi * 1.18, 1)}`;
      let rumor = t('Quiet and stable.');
      if (o.stability < 40) rumor = t('Unrest and discontent are reported.');
      else if (s.wars.some(w => !w.ended && (w.attackers.includes(o.id) || w.defenders.includes(o.id)))) rumor = t('The realm is at war.');
      else if (o.treasury > 500) rumor = t('The treasury is full and trade is strong.');
      else if (army > 15) rumor = t('The army is growing.');
      return `<div class="gs-card"><div class="gs-row"><span>${flag(o, 24)} <b>${esc(t(o.name))}</b></span><span class="small muted">${t('Reliability')} ${pct(acc)}</span></div>
        <div class="small">${t('Army estimate')}: ${est(army, army + 1.5)} ${t('regiments')} · ${t('Provinces')}: ${provs} · ${t('Stability estimate')}: ${acc >= 0.8 ? fmt(o.stability) + '%' : t(rumor)}</div>
        <div class="small muted">${t('Diplomatic report')}: ${esc(t(diplomaticStatus(s, c.id, o.id)))} · ${t('Trade report')}: ${hasTreaty(s, 'trade_agreement', c.id, o.id) ? t('Trade agreement active') : t('No trade agreement')}</div>
        <div class="small muted">${t('Strategy')}: ${plan?.grandStrategy?.name ? esc(t(plan.grandStrategy.name)) : t('None')} · ${t('AI difficulty')}: ${esc(t(plan?.difficultyName || 'Standard'))}${plan?.budgetReason ? ` · ${t('Budget')}: ${esc(t({ war_footing: 'War footing', recovery: 'Recovery', development: 'Development', balanced: 'Balanced' }[plan.budgetReason] || plan.budgetReason))}` : ''}${plan?.construction ? ` · ${t('Building')}: ${esc(t(GS_BUILDING_BY_ID[plan.construction.buildingId]?.name || plan.construction.buildingId))}` : ''}</div>
        ${goalText ? `<div class="small muted">${t('Objectives')}: ${esc(goalText)}</div>` : ''}
        ${intents ? `<div class="small muted">${t('Economic priority')}: ${esc(t(ECONOMY_INTENTS[intents.economy.id] || intents.economy.id))}${intents.economy.reasons.length ? ` (${intents.economy.reasons.map(r => esc(t(INTENT_REASON_LABELS[r] || r))).join(', ')})` : ''} · ${t('Military intention')}: ${esc(t(MILITARY_INTENTS[intents.military.id] || intents.military.id))}${intents.military.target ? ` ${esc(t(intents.military.target))}` : ''}</div>
        <div class="small muted">${t('Diplomatic intention')}: ${esc(t(DIPLOMACY_INTENTS[intents.diplomacy.id] || intents.diplomacy.id))}${intents.diplomacy.target ? ` ${esc(t(intents.diplomacy.target))}` : ''} · ${t('Social conditions')}: ${esc(t(SOCIETY_INTENTS[intents.society.id] || intents.society.id))} · ${t('Unemployment')} ${fmt(intents.society.unemployment, 1)}% · ${t('Living standards')} ${fmt(intents.society.livingStandard, 0)}/100</div>` : ''}
        ${plan?.recentDecisions?.length ? `<div class="small"><b>${t('Recent decisions')}:</b> ${plan.recentDecisions.slice(0, 3).map(d => `<span title="${esc(t(d.date || ''))}">${esc(entryText(d))}</span>`).join(' · ')}</div>` : ''}
        ${plan?.credit ? `<div class="small muted">${t('Credit rating')}: ${esc(plan.credit.rating)} · ${t('Bonds')}: ${plan.credit.bonds} · ${t('Treasury')}: ${fmt(plan.credit.score ?? plan.treasury ?? 0)}/100</div>` : ''}
        ${plan?.warPrep ? `<div class="small muted">${t('War preparation')}: ${plan.warPrep.ready ? t('Ready') : t('Preparing')} · ${plan.warPrep.score}/100${plan.warPrep.target ? ` · ${esc(t(plan.warPrep.target))}` : ''}</div>` : ''}
        ${plan?.recovery?.active ? `<div class="small muted">${t('Reconstruction')}: ${fmt(plan.recovery.provinces || 0)} ${t('provinces')} · ${fmt(plan.recovery.progress || 0)}%</div>` : ''}
        ${plan?.independence?.provinces?.length ? `<div class="small bad">${t('Independence movements')}: ${plan.independence.provinces.map(x => `${esc(t(x.name))} ${x.value}`).join(', ')}</div>` : ''}
        ${plan?.warToll?.active ? `<div class="small bad">${t('Prolonged war')} · ${t('War exhaustion')} ${plan.warExhaustion}%</div>` : ''}
      </div>`;
    }).join('')}
  </div>`;
}

function renderStatistics(ctx) {
  const s = ctx.state; const c = meOf(ctx);
  const cats = [
    ['population', 'Largest population'], ['economy', 'Strongest economy'], ['army', 'Largest armies'], ['trade', 'Highest trade volume'],
    ['developed', 'Most developed provinces'], ['influence', 'Greatest diplomatic influence'], ['techs', 'Technological leadership'],
    ['prestige', 'Highest prestige'], ['stability', 'Highest stability'], ['provinces', 'Most controlled provinces'],
  ];
  const cat = ctx.ui.statCat || 'population';
  const rows = getRankings(s).slice().sort((a, b) => (b[cat] || 0) - (a[cat] || 0));
  const labels = { population: 'Population', economy: 'Economic output', army: 'Army strength', trade: 'Trade volume', developed: 'Development', influence: 'Diplomatic influence', techs: 'Technologies', prestige: 'Prestige', stability: 'Stability', provinces: 'Controlled provinces' };
  const fmtVal = (v) => (cat === 'developed' ? fmt(v, 2) : fmt(v, 1));
  return `<div class="panel-pad">
    <h3>${t('Statistics')}</h3>
    <div class="chips">${cats.map(([id, label]) => `<button class="chip ${cat === id ? 'gold' : ''}" data-gs-act="stats-cat" data-id="${id}">${esc(t(label))}</button>`).join('')}</div>
    <div class="gs-sec-title">${esc(t(labels[cat]))}</div>
    <table class="gs-tbl"><thead><tr><th>#</th><th>${t('Realm')}</th><th>${esc(t(labels[cat]))}</th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr class="${r.id === (ctx.game?.playerId ?? s.playerId) ? 'me' : ''}"><td>${i + 1}</td><td>${flag(s.countries[r.id], 20)} ${esc(t(r.name))}</td><td>${fmtVal(r[cat] || 0)}</td></tr>`).join('')}
    </tbody></table>
    ${c ? `<div class="gs-sec-title">${t('Charts over time')}</div><div class="chips">${[['population', 'Population'], ['economy', 'Economy'], ['output', 'Economic output'], ['industry', 'Industry'], ['stability', 'Stability'], ['legitimacy', 'Legitimacy'], ['prestige', 'Prestige'], ['treasury', 'Treasury'], ['army', 'Army']].map(([id, label]) => `<button class="chip ${(ctx.ui.chartCat || 'population') === id ? 'gold' : ''}" data-gs-act="chart-cat" data-id="${id}">${esc(t(label))}</button>`).join('')}</div>
    <canvas id="gsStatChart" width="560" height="170" class="gs-chart"></canvas><div class="small muted">${t('Points show yearly values for your realm.')}</div>` : ''}
    <div class="gs-sec-title">${t('Country comparison')}</div>
    <div class="small muted">${t('Every ranking uses its own measure. There is no single score that decides the worth of a realm.')}</div>
  </div>`;
}

function renderAchievements(ctx) {
  const s = ctx.state; const c = meOf(ctx);
  const total = GS_ACHIEVEMENTS.length;
  const mine = new Set(c ? (c.achievements || []) : []);
  const rows = GS_ACHIEVEMENTS.map(def => {
    const holders = Object.values(s.countries).filter(o => (o.achievements || []).includes(def.id));
    const date = (c && c.achievementDates && c.achievementDates[def.id]) || '';
    const unlocked = mine.has(def.id);
    return `<div class="gs-card ach-card ${unlocked ? 'done' : ''}">
      <div class="gs-row"><span class="ach-icon">${gsi('laurel')}</span><div class="ach-head"><b>${esc(t(def.name))}</b><span class="small muted">${esc(t(def.desc))}</span></div><span class="chip ${unlocked ? 'gold' : ''}">${unlocked ? t('Unlocked') : t('Locked')}</span></div>
      ${date ? `<div class="small muted">${t('Unlocked')}: ${esc(date)}</div>` : ''}
      <div class="small muted">${holders.length ? `${t('Realms')}: ${holders.map(o => esc(t(o.name))).join(', ')}` : t('No realm has reached this yet.')}</div>
    </div>`;
  }).join('');
  return `<div class="panel-pad">
    <h3>${t('Achievements')}</h3>
    <div class="gs-note small">${t('Achievements are earned by real in-game results. They never give gameplay bonuses.')} ${c ? `${t('Your realm')}: ${c.achievements?.length || 0} / ${total}` : ''}</div>
    <div class="ach-grid">${rows}</div>
  </div>`;
}

// Legacy panel (4.0.0): Splendour, Golden Ages and the eight Wonders of the world.
function legacyModsText(mods) {
  return Object.entries(mods || {}).map(([k, v]) => {
    const label = t(EFFECT_LABELS[k] || k);
    if (/PerTurn$/.test(k)) return `${v > 0 ? '+' : ''}${v} ${label}`;
    if (/Mult|Rate|Bonus|Discount|speed|power|capacity|growth|Up|Down|Influence|recruit|equip/i.test(k) && Math.abs(v) < 5) {
      const p = v * 100;
      return `${p > 0 ? '+' : ''}${Math.abs(p) < 1 ? p.toFixed(2) : Math.round(p)}% ${label}`;
    }
    return `${v > 0 ? '+' : ''}${v} ${label}`;
  }).join(' · ');
}
function legacyBoostText(pb = {}) {
  const parts = [];
  for (const [k, label] of [['economy', 'Province economy'], ['infrastructure', 'Infrastructure'], ['agriculture', 'Agriculture'], ['development', 'Development'], ['fortification', 'Fortification']]) {
    if (pb[k]) parts.push(`+${pb[k]} ${t(label)}`);
  }
  for (const [k, v] of Object.entries(pb.localMods || {})) parts.push(`${v > 0 ? '+' : ''}${v * 100 < 1 ? (v * 100).toFixed(2) : Math.round(v * 100)}% ${t(EFFECT_LABELS[k] || k)}`);
  return parts.join(' · ');
}
function renderLegacy(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  const sp = splendourOf(s, c);
  const ga = goldenAgeStatus(s, c);
  const gaDef = ga.active ? GS_GOLDEN_AGE_BY_ID[ga.type] : null;
  const gaBlock = ga.canStart ? null : goldenAgeBlockReason(s, c, null);
  const provs = countryProvinces(s, c.id).filter(pr => pr.controller === c.id).slice().sort((a, b) => (a.id === c.capital ? -1 : 0) - (b.id === c.capital ? -1 : 0) || String(a.name).localeCompare(String(b.name)));
  const aw = c.activeWonder; const awDef = aw ? GS_WONDER_BY_ID[aw.id] : null; const awProv = aw ? s.provinces[aw.provinceId] : null;
  const signed = (v) => `${v >= 0 ? '+' : ''}${fmt(v, 1)}`;
  const activeCard = aw && awDef ? `<div class="gs-card legacy-active" data-wonder="${esc(aw.id)}">
      <div class="gs-row"><b>${gsi(awDef.icon)} ${esc(t(awDef.name))}</b><span class="chip tiny">${esc(t('Under construction'))}</span></div>
      <div class="small muted">${esc(t(awProv?.name || aw.provinceId))}</div>
      ${bar(aw.progress, aw.days)}
      <div class="small">${fmt(Math.min(aw.days, aw.progress))} / ${fmt(aw.days)} ${esc(t('days'))} · ${esc(t('remaining'))}: ${fmt(Math.max(0, Math.ceil(aw.days - aw.progress)))} ${esc(t('days'))}</div>
      <div class="gs-row" style="margin-top:6px">${cmdBtn(t('Cancel wonder'), { type: 'cancelWonder' }, 'tiny danger')}</div>
    </div>` : '';
  const gaCard = ga.active && gaDef ? `<div class="gs-card legacy-ga">
      <div class="gs-row"><b>${gsi(gaDef.icon)} ${esc(t(gaDef.name))}</b><span class="chip tiny gold">${fmt(ga.daysLeft)} ${esc(t('days'))} ${esc(t('remaining'))}</span></div>
      <div class="small muted">${esc(t(gaDef.desc))}</div>
      <div class="small">${esc(legacyModsText(gaDef.mods))}</div>
      ${bar(ga.daysLeft, GS_GOLDEN_AGE.durationDays)}
    </div>` : `<div class="gs-card legacy-ga-off">
      <div class="gs-row"><b>${esc(t('No Golden Age is active.'))}</b>${ga.cooldownLeft > 0 ? `<span class="chip tiny">${esc(t('Cooldown'))}: ${fmt(ga.cooldownLeft)} ${esc(t('days'))}</span>` : ''}</div>
      ${gaBlock ? `<div class="small muted">${esc(t(gaBlock))}</div>` : ''}
      <div class="gs-grid2 legacy-ages">${GS_GOLDEN_AGES.map(def => `<div class="legacy-age">
          <div><b>${gsi(def.icon)} ${esc(t(def.name))}</b><div class="small muted">${esc(t(def.desc))}</div><div class="small">${esc(legacyModsText(def.mods))}</div></div>
          <div style="margin-top:5px">${ga.canStart ? cmdBtn(t('Start golden age'), { type: 'startGoldenAge', ageType: def.id }, 'tiny primary') : `<button class="gs-btn tiny off" disabled>${esc(t('Start golden age'))}</button>`}</div>
        </div>`).join('')}</div>
    </div>`;
  const wonderCards = GS_WONDERS.map(def => {
    const reg = s.wonders?.[def.id];
    const builtByMe = (c.wondersBuilt || []).includes(def.id);
    const complete = reg?.status === 'complete' || (builtByMe && !reg);
    const head = `<div class="gs-row"><b>${gsi(def.icon)} ${esc(t(def.name))}</b>${complete ? `<span class="chip tiny gold">${esc(t('Completed'))}</span>` : reg?.status === 'building' ? `<span class="chip tiny">${esc(t('Under construction'))}</span>` : `<span class="chip tiny">${esc(t('Available'))}</span>`}</div>`;
    const effects = `<div class="small">${esc(t('National effects'))}: ${esc(legacyModsText(def.mods))} · +${fmt(def.prestige)} ${esc(t('Prestige'))}</div>
        <div class="small muted">${esc(t('Province effects'))}: ${esc(legacyBoostText(def.provinceBoost))}</div>`;
    if (complete) {
      const ownerId = reg?.owner || c.id; const ownerName = t(s.countries[ownerId]?.name || ownerId); const provName = t(s.provinces[reg?.provinceId]?.name || '');
      return `<div class="gs-card legacy-wonder done" data-wonder="${esc(def.id)}">${head}
        <div class="small muted">${esc(t('Completed by {realm} in {province}', { realm: ownerName, province: provName }))}</div>${effects}</div>`;
    }
    if (reg && reg.status === 'building') {
      const ownerId = reg.owner; const ownerName = t(s.countries[ownerId]?.name || ownerId); const provName = t(s.provinces[reg.provinceId]?.name || reg.provinceId);
      const line = ownerId === c.id ? t('Under construction in {province}', { province: provName }) : t('Under construction by {realm} in {province}', { realm: ownerName, province: provName });
      return `<div class="gs-card legacy-wonder busy" data-wonder="${esc(def.id)}">${head}<div class="small muted">${esc(line)}</div>${effects}</div>`;
    }
    const eligible = provs.some(pr => !wonderBlockReason(s, c, def.id, pr.id));
    const chosen = provs.find(pr => !wonderBlockReason(s, c, def.id, pr.id)) || provs[0];
    const pick = provs.length ? `<select id="gsWonderProv_${def.id}" class="gs-select tiny" aria-label="${esc(t('Province'))}">${provs.map(pr => `<option value="${pr.id}" ${pr.id === chosen?.id ? 'selected' : ''}>${esc(t(pr.name))}</option>`).join('')}</select>` : '';
    const action = eligible ? `<button class="gs-btn tiny primary" data-gs-act="begin-wonder" data-id="${esc(def.id)}">${esc(t('Begin wonder'))}</button>` : `<button class="gs-btn tiny off" disabled>${esc(t('Begin wonder'))}</button>`;
    return `<div class="gs-card legacy-wonder" data-wonder="${esc(def.id)}">${head}
      <div class="small muted">${esc(t(def.desc))}</div>${effects}
      <div class="small muted">${esc(t('Requirements'))}: ${esc(wonderRequirementText(def))} · ${esc(t('Cost'))}: ${esc(costText(def.cost))} · ${fmt(def.days)} ${esc(t('days'))}</div>
      <div class="gs-row" style="margin-top:5px">${pick}${action}</div>
    </div>`;
  }).join('');
  return `<div class="panel-pad legacy-panel">
    <h3>${gsi('laurel')} ${esc(t('Legacy'))}</h3>
    <div class="gs-note small">${esc(t('Your realm’s standing in the world and the monuments that keep its name alive.'))}</div>
    <div class="gs-card legacy-splendour">
      <div class="gs-row"><b>${esc(t('Splendour'))}</b><span class="chip ${sp.total >= sp.threshold ? 'gold' : ''}">${fmt(sp.total, 1)} / ${sp.threshold}</span></div>
      ${bar(sp.total, Math.max(100, sp.threshold))}
      <div class="gs-grid2">
        <div><span class="muted">${esc(t('Prestige × 0.5'))}</span><b>${signed(sp.prestige)}</b></div>
        <div><span class="muted">${esc(t('Culture × 0.7'))}</span><b>${signed(sp.culture)}</b></div>
        <div><span class="muted">${esc(t('Stability × 0.25'))}</span><b>${signed(sp.stability)}</b></div>
        <div><span class="muted">${esc(t('Civilisation stage'))}</span><b>${signed(sp.stage)}</b></div>
        <div><span class="muted">${esc(t('Wonders × 12'))}</span><b>${signed(sp.wonders)}</b></div>
      </div>
      <div class="small muted">${esc(t('Splendour is earned from prestige, cultural influence, stability, civilisation stage and completed Wonders. At {threshold} splendour a realm may proclaim a Golden Age for five years; after it ends, five years must pass before the next.', { threshold: sp.threshold }))}</div>
    </div>
    <div class="gs-sec-title">${esc(t('Golden Ages'))}</div>
    ${gaCard}
    <div class="gs-sec-title">${esc(t('Wonders of the World'))}</div>
    ${activeCard}
    <div class="gs-note small">${esc(t('A realm may build only one wonder at a time, and each wonder can be built only once in the world.'))}</div>
    ${wonderCards}
  </div>`;
}

function renderFactions(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  c.crisis = c.crisis || { pressure: 0, stage: 'calm' };
  const pressure = c.crisis.pressure || 0;
  const stage = c.civilWar ? 'civil_war' : (c.crisis.stage || 'calm');
  const factions = Object.values(GS_CIVIL_WAR_FACTIONS);
  const supports = factions.map(f => ({ f, support: factionSupport(s, c, f.id) })).sort((a, b) => b.support - a.support);
  const rebelProvs = c.civilWar ? Object.values(s.provinces).filter(p => p.owner === c.civilWar.rebelId || p.controller === c.civilWar.rebelId) : [];
  const rebel = c.civilWar ? s.countries[c.civilWar.rebelId] : null;
  return `<div class="panel-pad">
    <h3>${t('Factions and civil war')}</h3>
    <div class="gs-card"><div class="gs-row"><b>${t('Political crisis pressure')}</b><span class="chip ${stage === 'crisis' || stage === 'civil_war' ? 'bad' : stage === 'tension' ? '' : 'good'}">${fmt(pressure, 1)} / 100 · ${esc(t(CRISIS_STAGE_LABELS[stage] || stage))}</span></div>${bar(pressure, 100, stage === 'crisis' || stage === 'civil_war' ? 'bad' : stage === 'tension' ? '' : 'good')}
      <div class="small muted">${t('Pressure grows from low stability and legitimacy, high taxes, wartime exhaustion, food shortages, inflation, cultural tension, occupation and unhappy estates. It falls with relief, reform and victory.')}</div></div>
    ${c.civilWar ? `<div class="gs-card"><div class="gs-row"><b>${esc(t('Civil war'))}: ${esc(nameOf(ctx, c.civilWar.rebelId))}</b><span class="chip bad">${fmt(rebelProvs.length)} ${t('provinces')}</span></div>
      <div class="small">${t('Faction')}: ${esc(t(GS_CIVIL_WAR_FACTIONS[c.civilWar.faction]?.name || c.civilWar.faction))}${rebel?.leader ? ` · ${t('Leader')}: ${esc(rebel.leader)}` : ''} · ${t('Since')} ${esc(s.wars.find(w => w.id === c.civilWar.warId)?.startDate || '')}</div>
      <div class="small muted">${esc(t(GS_CIVIL_WAR_FACTIONS[c.civilWar.faction]?.agenda || ''))}</div>
      <div class="gs-actions wrap">
        ${cmdBtn(t('Negotiate settlement') + ' (' + CIVIL_WAR_ACTION_COSTS.negotiate.gold + ' ' + t('Gold') + ', ' + CIVIL_WAR_ACTION_COSTS.negotiate.influence + ' ' + t('Influence') + ')', { type: 'negotiateRebellion' }, 'primary')}
        ${cmdBtn(t('Suppress rebellion') + ' (' + CIVIL_WAR_ACTION_COSTS.suppress.gold + ' ' + t('Gold') + ', ' + CIVIL_WAR_ACTION_COSTS.suppress.influence + ' ' + t('Influence') + ')', { type: 'suppressRebellion' }, 'danger')}
        ${cmdBtn(t('Grant compromise'), { type: 'civilWarOutcome', outcome: 'compromise' }, 'tiny')}
        ${cmdBtn(t('Accept secession'), { type: 'civilWarOutcome', outcome: 'secession' }, 'tiny')}
        ${cmdBtn(t('Let revolution win'), { type: 'civilWarOutcome', outcome: 'revolution' }, 'tiny')}
      </div>
      <div class="small muted">${t('Compromise keeps the realm together with concessions. Secession lets the rebel provinces go as an independent realm. A revolution changes the government and laws.')}</div>
    </div>` : (pressure >= 45 ? `<div class="gs-note warn small">${t('Pressure is high. If it keeps rising and a faction has enough backing, a civil war or revolution may break out.')}</div>` : '')}
    <div class="gs-sec-title">${t('Political factions')}</div>
    ${supports.map(({ f, support }) => `<div class="gs-card"><div class="gs-row"><b>${esc(t(f.name))}</b><span class="small muted">${t('Support')} ${fmt(support, 0)}</span></div>${bar(Math.min(100, support))}<div class="small muted">${esc(t(f.desc))}</div><div class="small muted">${t('Agenda')}: ${esc(t(f.agenda))}</div></div>`).join('')}
    ${(() => { const hot = highIndependenceProvinces(s, c, 40); return hot.length ? `<div class="gs-note warn small">${t('Independence movements')}: ${hot.map(p => `${actBtn(esc(t(p.name)), 'select-province', { id: p.id }, 'tiny')} ${fmt(p.independence || 0)}`).join(' · ')}</div>` : ''; })()}
    <div class="gs-note small">${t('Each faction draws support from real estates, war weariness, taxes and cultural tensions. A civil war starts when pressure is high and a faction has enough backing.')}</div>
  </div>`;
}

function renderHistory(ctx) {
  const s = ctx.state;
  const filter = (ctx.ui.histFilter || '').toLowerCase();
  const type = ctx.ui.histType || 'all';
  const country = ctx.ui.histCountry || 'all';
  const types = [...new Set(s.history.map(h => h.type))];
  const year = ctx.ui.histYear || 'all';
  const years = [...new Set(s.history.map(h => h.year).filter(y => y != null))].sort((a, b) => b - a);
  const list = s.history.map(h => ({ ...h, shown: entryText(h) })).filter(h => (type === 'all' || h.type === type) && (country === 'all' || h.countryId === country) && (year === 'all' || String(h.year) === String(year)) && (!filter || h.shown.toLowerCase().includes(filter) || (s.countries[h.countryId]?.name || '').toLowerCase().includes(filter))).slice().reverse().slice(0, 220);
  const rc = viewCountry(ctx); const chron = rc ? (rc.chronicle || []).slice().reverse().slice(0, 40) : [];
  const selP = ctx.ui.selProvince ? s.provinces[ctx.ui.selProvince] : null; const ptime = selP ? (selP.history || []).slice(-30).reverse() : [];
  const snaps = s.mapHistory || []; const activeYear = s.settings.historyYear; const snap = activeYear != null ? mapSnapshotAt(s, activeYear) : null;
  return `<div class="panel-pad">
    <h3>${t('World history')}</h3>
    ${snaps.length ? `<div class="gs-card"><div class="gs-row"><b>${t('Historical map')}</b>${snap ? `<span class="chip gold">${t('Showing')}: ${snap.year}</span>` : `<span class="chip">${t('Live map')}</span>`}</div><div class="small muted">${t('Choose a recorded year to show its borders and control on the political map. The simulation keeps running from the live state; orders always use live data.')}</div><div class="gs-row" style="margin-top:5px"><select id="gsHistMapYear" class="gs-select">${snaps.map(x => `<option value="${x.year}" ${snap && snap.year === x.year ? 'selected' : ''}>${x.year}</option>`).join('')}</select>${actBtn(t('Show on map'), 'history-map', {}, 'tiny primary')}${snap ? actBtn(t('Return to live map'), 'history-live', {}, 'tiny') : ''}</div></div>` : ''}
    <div class="gs-row wrap">
      <input id="gsHistSearch" class="gs-input" placeholder="${esc(t('Search history'))}" value="${esc(ctx.ui.histFilter || '')}">
      <select id="gsHistYear" class="gs-select">${['all', ...years].map(x => `<option value="${x}" ${String(x) === String(year) ? 'selected' : ''}>${x === 'all' ? t('All years') : x}</option>`).join('')}</select>
      <select id="gsHistType" class="gs-select">${['all', ...types].map(x => `<option value="${x}" ${x === type ? 'selected' : ''}>${esc(x === 'all' ? t('All types') : t(x))}</option>`).join('')}</select>
      <select id="gsHistCountry" class="gs-select">${['all', ...Object.keys(s.countries)].map(x => `<option value="${x}" ${x === country ? 'selected' : ''}>${esc(x === 'all' ? t('All realms') : nameOf(ctx, x))}</option>`).join('')}</select>
    </div>
    <div class="hist-list">${list.map(h => `<div class="hist-row"><span class="hist-date">${esc(h.date)}</span><span class="chip tiny-chip">${esc(t(h.type))}</span><span>${esc(h.shown)}</span></div>`).join('') || `<div class="muted small">${t('No entries match the filter.')}</div>`}</div>
    ${rc ? `<div class="gs-sec-title">${t('Realm chronicle')}: ${esc(t(rc.name))}</div>${chron.length ? `<div class="hist-list">${chron.map(h => `<div class="hist-row"><span class="hist-date">${esc(h.date)}</span><span class="chip tiny-chip">${esc(t(h.type))}</span><span>${esc(entryText(h))}</span></div>`).join('')}</div>` : `<div class="muted small">${t('No entries match the filter.')}</div>`}` : ''}
    ${selP ? `<div class="gs-sec-title">${t('Province timeline')}: ${esc(t(selP.name))}</div>${ptime.length ? `<div class="hist-list">${ptime.map(h => `<div class="hist-row"><span class="hist-date">${esc(h.date)}</span><span class="chip tiny-chip">${esc(t(h.type))}</span><span>${esc(entryText(h))}</span></div>`).join('')}</div>` : `<div class="muted small">${t('No local history recorded yet.')}</div>`}` : ''}
  </div>`;
}

function renderDecisions(ctx) {
  const s = ctx.state; const c = meOf(ctx); if (!c) return '';
  return `<div class="panel-pad">
    <h3>${t('Decisions')}</h3>
    <div class="gs-note small">${t('Decisions are one-off political acts with costs, conditions and lasting consequences. Many can be repeated after a cooldown.')}</div>
    ${GS_DECISIONS.map(def => {
      const cd = c.decisions[def.id] || -1; const onCd = cd > s.dayCount;
      const av = decisionAvailable(s, c, def);
      const foreign = !!(def.country && def.country !== c.id);
      const owner = !!(def.country && def.country === c.id);
      const reason = onCd ? '' : (foreign ? t('Only {country}', { country: t(s.countries[def.country]?.name || def.country) }) : (av.ok ? '' : av.reason));
      return `<div class="gs-card"><div class="gs-row"><b>${esc(t(def.name))}</b><span class="small muted">${esc(t(def.category || ''))}${owner ? ` · <span class="chip tiny gold">${t('National decision')}</span>` : ''}${foreign ? ` · <span class="chip tiny">${esc(t('Only {country}', { country: t(s.countries[def.country]?.name || def.country) }))}</span>` : ''}</span></div>
        <div class="small muted">${esc(t(def.desc))}</div>
        <div class="small">${t('Cost')}: ${esc(costText(def.cost))} · ${esc(effectText(def.effects))}</div>
        <div class="small muted">${t('Requirements')}: ${def.req && Object.keys(def.req).length ? Object.entries(def.req).map(([k, v]) => `${esc(t({ admin: 'Administration', stability: 'Stability', prestige: 'Prestige', goldLt: 'Treasury below', stabilityLt: 'Stability below', atWar: 'At war' }[k] || k))} ${v}`).join(', ') : t('None')}</div>
        <div class="gs-row" style="margin-top:4px"><span class="small muted">${onCd ? `${t('Cooldown')}: ${cd - s.dayCount} ${t('days')}` : (reason ? esc(reason) : '')}</span>${cmdBtn(t('Enact decision'), { type: 'enactDecision', decisionId: def.id }, av.ok ? 'primary' : 'off', av.ok ? '' : (reason || av.reason))}</div>
      </div>`;
    }).join('')}
  </div>`;
}

export function renderPanel(ctx, panelId) {
  if (panelId === 'province') return renderProvincePanel(ctx);
  switch (panelId) {
    case 'overview': return renderOverview(ctx);
    case 'politics': return renderPolitics(ctx);
    case 'factions': return renderFactions(ctx);
    case 'government': return renderGovernment(ctx);
    case 'court': return renderCourt(ctx);
    case 'focus': return renderFocus(ctx);
    case 'economy': return renderEconomy(ctx);
    case 'construction': return renderConstruction(ctx);
    case 'trade': return renderTrade(ctx);
    case 'research': return renderResearch(ctx);
    case 'diplomacy': return renderDiplomacy(ctx);
    case 'military': return renderMilitary(ctx);
    case 'navy': return renderNavy(ctx);
    case 'logistics': return renderLogistics(ctx);
    case 'population': return renderPopulation(ctx);
    case 'culture': return renderCulture(ctx);
    case 'religion': return renderReligion(ctx);
    case 'intelligence': return renderIntelligence(ctx);
    case 'statistics': return renderStatistics(ctx);
    case 'history': return renderHistory(ctx);
    case 'achievements': return renderAchievements(ctx);
    case 'legacy': return renderLegacy(ctx);
    case 'decisions': return renderDecisions(ctx);
    case 'civilization': case 'reforms': case 'industry': return renderEmpirePanel(ctx, panelId);
    default: return renderOverview(ctx);
  }
}

// ------------------------------------------------------------------ helpers for modals and start screen
export const UI_KEYS = {
  statusLabels: { war: 'At war', federation: 'Federation', alliance: 'Alliance', defensive_pact: 'Defensive pact', vassal: 'Vassal', overlord: 'Overlord', access: 'Military access', marriage: 'Royal marriage', guarantee: 'Guarantee', trade: 'Trade agreement', truce: 'Non-aggression pact', rival: 'Rival', peace: 'Peace', self: 'Self' },
  effectLabels: EFFECT_LABELS, costLabels: COST_LABELS,
  extra: ['Economy', 'Politics', 'Military', 'Diplomacy', 'Culture', 'Administration', 'Observer Mode', 'Standard', 'At peace', 'None', 'Autosave', 'Quick save', 'Slot {n}', 'Empty slot', 'Unreadable save', 'Active modifiers', 'National ideas and modifiers', 'Ranks', 'Population', 'Economic output', 'Army strength', 'Trade volume', 'Development', 'Diplomatic influence', 'Technologies', 'Prestige', 'Stability', 'Controlled provinces', 'Largest population', 'Strongest economy', 'Largest armies', 'Highest trade volume', 'Most developed provinces', 'Greatest diplomatic influence', 'Technological leadership', 'Highest prestige', 'Highest stability', 'Most controlled provinces',
    'Splendour', 'Prestige × 0.5', 'Culture × 0.7', 'Stability × 0.25', 'Civilisation stage', 'Wonders × 12', 'level', 'coastal province', 'Province economy', 'Infrastructure', 'Agriculture', 'Fortification', 'National effects', 'Province effects', 'Completed', 'Under construction', 'Under construction in {province}', 'Under construction by {realm} in {province}', 'Completed by {realm} in {province}', 'Available', 'Begin wonder', 'Cancel wonder', 'Start golden age', 'No Golden Age is active.', 'Golden Ages', 'Wonders of the World', 'Your realm’s standing in the world and the monuments that keep its name alive.', 'A realm may build only one wonder at a time, and each wonder can be built only once in the world.', 'Splendour is earned from prestige, cultural influence, stability, civilisation stage and completed Wonders. At {threshold} splendour a realm may proclaim a Golden Age for five years; after it ends, five years must pass before the next.',
    ...Object.values(GOAL_LABELS), ...Object.values(THREAT_LEVELS), ...Object.values(THREAT_FACTORS), ...Object.values(ECONOMY_INTENTS), ...Object.values(MILITARY_INTENTS), ...Object.values(DIPLOMACY_INTENTS), ...Object.values(SOCIETY_INTENTS), ...Object.values(INTENT_REASON_LABELS), 'Objectives', 'Economic priority', 'Military intention', 'Diplomatic intention', 'Social conditions', 'National decision', 'Only {country}', 'World demography by year', 'Year', 'Yearly records of the whole world, kept as the campaign runs. They show how births, deaths, migration and urbanisation changed the population.', 'founding', 'ownership', 'occupation', 'liberation', 'building', 'development', 'peace', 'collapse',
    GS_SHORTCUT_HELP_TITLE, ...GS_SHORTCUT_GROUPS, ...GS_SHORTCUTS.map(s => s.label)],
};

export function renderHelp(ctx, query = '') {
  const q = query.toLowerCase();
  const topics = GS_HELP_TOPICS.filter(h => !q || (h.title + ' ' + (h.text || h.body || '')).toLowerCase().includes(q));
  return `<div class="gs-modal-body"><div class="gs-row"><h3 id="gsModalTitle">${t('Encyclopedia')}</h3><input id="gsHelpSearch" class="gs-input" aria-label="${esc(t('Search topics'))}" placeholder="${esc(t('Search topics'))}" value="${esc(query)}"></div>
    <div class="help-list">${topics.map(h => `<div class="gs-card"><b>${esc(t(h.title))}</b><p class="small">${esc(t(h.text || h.body || ''))}</p></div>`).join('') || `<div class="muted">${t('No topics found.')}</div>`}</div>
    <div class="gs-card a11y-shortcuts" id="gsShortcuts"><b>${esc(t(GS_SHORTCUT_HELP_TITLE))}</b><p class="small">${esc(t('Press Tab and Shift+Tab to move focus. Enter or Space activates a focused button. Escape closes a dialog and returns focus to the button that opened it.'))}</p>
      ${GS_SHORTCUT_GROUPS.map(g => { const rows = GS_SHORTCUTS.filter(sc => sc.group === g); if (!rows.length) return ''; return `<div class="a11y-shortcut-group"><div class="gs-sec-title">${esc(t(g))}</div><div class="a11y-shortcut-list">${rows.map(sc => `<div class="a11y-shortcut-row"><kbd>${esc(sc.keys)}</kbd><span>${esc(t(sc.label))}</span></div>`).join('')}</div></div>`; }).join('')}
    </div></div>`;
}

export function renderEventModal(ctx, entry) {
  const def = getEventDef(entry.eventId) || GS_EVENT_BY_ID[entry.eventId]; if (!def) return '';
  const cat = String(def.category || '');
  const vars = getEventVars(ctx.state, entry);
  const art = /Agricultural/.test(cat) ? 'harvest' : /Economic|Cultural|Technological/.test(cat) ? 'market' : /Military|Disaster/.test(cat) ? 'camp' : 'council';
  const extraText = (ch) => {
    const parts = [];
    if (ch.tempMods) parts.push(effectText({ mods: ch.tempMods.mods || {} }, true));
    if (ch.provinceBoost) { const pb = ch.provinceBoost; parts.push(`${vars.province ? t('Province') + ' ' + vars.province + ': ' : ''}${pb.economy ? '+' + Math.round(pb.economy * 100) + '% ' + t(EFFECT_LABELS.economy || 'economy') : ''}${pb.infrastructure ? '+' + pb.infrastructure + ' ' + t('infrastructure') : ''}${pb.development ? '+' + pb.development + ' ' + t('development') : ''}${pb.unemployment ? t('lower unemployment') : ''}`); }
    if (ch.vassalEffect) parts.push(`${vars.vassal ? vars.vassal + ': ' : ''}${ch.vassalEffect.liberty > 0 ? '+' : ''}${ch.vassalEffect.liberty} ${t('liberty desire')}, ${ch.vassalEffect.relation > 0 ? '+' : ''}${ch.vassalEffect.relation} ${t('relations')}`);
    if (ch.crisisRelief) parts.push(`${t('Crisis pressure')} −${ch.crisisRelief}`);
    if (ch.inflationRelief) parts.push(`${t('Inflation')} −${ch.inflationRelief}`);
    if (ch.provinceEffect) parts.push(t('Province effect'));
    return parts.filter(Boolean).join(' · ');
  };
  return `<div class="gs-modal-body event-modal" data-event-id="${esc(entry.id)}">
    <div class="event-art"><img src="assets/art/events/${art}.jpg" alt=""><div class="event-art-shade"></div><div class="event-category">${gsi('seal')} ${esc(t(cat))}</div></div>
    <div class="event-body">
      <div class="event-seal"><img src="assets/heraldry/_crown.svg" alt=""></div>
      <h3 id="gsModalTitle">${esc(t(def.title, vars))}</h3><p>${esc(t(def.text || def.desc || '', vars))}</p>
      <div class="event-choices" role="group" aria-labelledby="gsModalTitle">${(def.choices || []).map((ch, i) => { const extra = extraText(ch); return `<button type="button" class="gs-choice" data-gs-act="event-choice" data-id="${entry.id}" data-choice="${i}"><span class="choice-mark">${i === 0 ? 'I' : i === 1 ? 'II' : i === 2 ? 'III' : 'IV'}</span><span class="choice-copy"><b>${esc(t(ch.text))}</b><span class="small">${esc([effectText(ch.effects || {}, true), extra].filter(Boolean).join(' · '))}</span></span><span class="choice-go">${gsi('chevronRight')}</span></button>`; }).join('')}</div>
    </div>
  </div>`;
}

export function renderStartScreen(state, ui, scenarios = GS_SCENARIOS) {
  const sel = scenarios.find(x => x.id === ui.startScenario) || scenarios[0];
  const chosen = GS_COUNTRIES.find(c => c.id === ui.startCountry) || GS_COUNTRIES[0];
  const difficulty = GS_AI_DIFFICULTY_IDS.includes(ui.startDifficulty) ? ui.startDifficulty : 'standard';
  const diffDef = GS_AI_DIFFICULTIES[difficulty] || GS_AI_DIFFICULTIES.standard;
  const seed = Number(ui.startSeed ?? 1066) || 1066;
  let dossier = null;
  try { dossier = countryDossier(sel.id, chosen.id, seed, difficulty, ui.startWorldDetail || 'expanded'); } catch (err) { dossier = null; }
  const d = dossier || {
    capitalName: chosen.capitalName || chosen.capital, governmentInfo: GS_GOVERNMENTS[chosen.government], ruler: chosen.ruler, heir: null,
    difficulty: GS_COUNTRY_DIFFICULTY[chosen.difficulty] || GS_COUNTRY_DIFFICULTY.moderate, difficultyId: chosen.difficulty,
    traits: [], advantage: chosen.advantage || '', drawback: chosen.drawback || '', interest: chosen.interest || '', region: chosen.region || '',
    population: 0, urbanShare: 0, economy: { strength: 0, monthlyIncome: 0, foodBalance: 0, topOutputs: [] },
    military: { regiments: 0, armies: 0, fleets: 0, manpower: 0, maxManpower: 0 },
    resources: { treasury: 0, ...Object.fromEntries(GS_RESOURCE_IDS.map(id => [id, 0])) },
    neighbours: [], geography: { provinces: 0, coastal: 0, terrains: {}, climates: [], avgDevelopment: 0 },
    conditions: { stability: 0, legitimacy: 0, prestige: 0, influence: 0, laws: 0, buildings: 0, provinces: 0 },
    objectives: [],
  };
  const diffId = d.difficulty?.id || chosen.difficulty || 'moderate';
  const diffName = t((d.difficulty && d.difficulty.name) || 'Moderate');
  const diffDesc = t((d.difficulty && d.difficulty.desc) || '');
  const fmtN = (n, digits = 0) => Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const topTrait = d.traits && d.traits[0];
  return `<div class="start-shell">
    <header class="start-top">
      <div class="start-brand"><img src="assets/brand/caldrith-mark.svg" alt="" width="64" height="64"><div><div class="start-logo">CALDRITH</div><div class="start-sub">${t('Grand Strategy')} <span>·</span> ${t('One living world')}</div></div></div>
      <nav class="start-top-actions" aria-label="Chronicle controls">
        <button class="gs-btn ghost" data-gs-act="load-modal">${gsi('save')} ${t('Load Game')}</button>
        <button class="gs-btn ghost" data-gs-act="settings-modal">${gsi('settings')} ${t('Settings')}</button>
        <a class="gs-btn ghost" href="game.html">${gsi('chevronLeft')} ${t('Main Menu')}</a>
      </nav>
    </header>
    <div class="start-layout">
      <section class="start-box start-scenarios">
        <div class="start-panel-head"><span class="step">I</span><div><h3>${t('Choose a scenario')}</h3><span>${esc(t(sel.startDate))} — ${esc(t(sel.endDate))}</span></div></div>
        <div class="scenario-list">${scenarios.map(sc => `<button class="scenario-btn ${ui.startScenario === sc.id ? 'on' : ''}" data-gs-act="start-scenario" data-id="${sc.id}"><b>${esc(t(sc.name))}</b><span>${esc(t(sc.startDate))} — ${esc(t(sc.endDate))}</span></button>`).join('')}</div>
        <div class="scenario-detail"><div class="sd-label">${gsi('scroll')} ${t('Scenario')}</div><p>${esc(t(sel.desc))}</p><div class="sd-objective"><span>${t('Objectives')}</span>${esc(t(sel.objective))}</div></div>
        <div class="start-diff">
          <div class="sd-label">${gsi('laurel')} ${t('AI difficulty')}</div>
          <div class="diff-picker">${GS_AI_DIFFICULTY_IDS.map(id => { const df = GS_AI_DIFFICULTIES[id]; return `<button class="diff-btn ${difficulty === id ? 'on' : ''}" data-gs-act="start-difficulty" data-id="${id}" title="${esc(t(df.desc))}"><b>${esc(t(df.name))}</b><span>${esc(t(df.desc))}</span></button>`; }).join('')}</div>
          <div class="gs-note small">${gsi('compass')} <span>${t('Difficulty changes how well AI realms plan and how often they make mistakes. It never gives them extra gold, troops or combat strength.')}</span></div>
        </div>
      </section>
      <section class="start-box start-kingdoms">
        <div class="start-panel-head"><span class="step">II</span><div><h3>${t('Choose a kingdom')}</h3><span>${t('Eight playable realms')} · ★ ${esc(t(d.capitalName))}</span></div></div>
        <div class="country-cards">${GS_COUNTRIES.map(c => { const info = countryCardInfo(c); const dd = info.difficulty || {}; return `<button class="country-card ${ui.startCountry === c.id ? 'on' : ''} ${ui.startObserver ? 'dim' : ''}" data-gs-act="start-country" data-id="${c.id}" style="--c:${c.color};--c2:${c.color2}"><span class="cc-portrait">${portrait(c)}</span><span class="cc-body"><span class="cc-head"><b>${esc(t(c.name))}</b><span class="cc-arms">${flag(c, 28)}</span></span><em>${esc(t(GS_GOVERNMENTS[c.government]?.name || c.government))} · ${esc(t(c.personality))}</em><small>${esc(t(c.desc))}</small><small class="cc-meta">★ ${esc(t(info.capitalName || c.capital))} · ${esc(t(GS_CULTURES[c.culture]?.name || c.culture))}</small><span class="cc-tags"><span class="diff-badge diff-${c.difficulty || 'moderate'}">${esc(t(dd.name || 'Moderate'))}</span><span class="chip tiny">${esc(t(info.identityTrait || ''))}</span></span></span></button>`; }).join('')}</div>
      </section>
      <aside class="start-box start-side">
        <div class="start-panel-head"><span class="step">III</span><div><h3>${t('Begin the chronicle')}</h3><span>${esc(t(chosen.name))} · ${esc(t(GS_GOVERNMENTS[chosen.government]?.name || chosen.government))}</span></div></div>
        <div class="start-dossier">
          <div class="dossier-top">
            <span class="dossier-arms">${flag(chosen, 44)}</span>
            <div class="dossier-title"><b>${esc(t(chosen.name))}</b><span>${esc(t(d.region || 'Unknown lands'))} · ${esc(t(chosen.interest || ''))}</span></div>
            <span class="diff-badge diff-${diffId}" title="${esc(diffDesc)}">${t('Country difficulty')}: ${esc(diffName)}</span>
          </div>
          <p class="dossier-desc">${esc(t(chosen.desc))}</p>
          <div class="start-ruler"><div class="start-ruler-portrait">${portrait(chosen)}</div><div><div class="ov-kicker">${gsi('crown')} ${t('Ruler')}</div><b>${esc((d.ruler && d.ruler.name) || chosen.ruler.name)}</b><span>${esc(chosen.dynasty)} · ${t('Age')} ${(d.ruler && d.ruler.age) || chosen.ruler.age}</span><div class="court-abilities"><span>${t('Administration')} <b>${(d.ruler && d.ruler.adm) ?? chosen.ruler.adm}</b></span><span>${t('Diplomacy')} <b>${(d.ruler && d.ruler.dip) ?? chosen.ruler.dip}</b></span><span>${t('Military')} <b>${(d.ruler && d.ruler.mil) ?? chosen.ruler.mil}</b></span></div></div></div>
          <div class="dossier-stats">
            <div><span>${t('Population')}</span><b>${fmtN(d.population)}</b><small>${fmtN((d.urbanShare || 0) * 100)}% ${t('urban')}</small></div>
            <div><span>${t('Economic strength')}</span><b>${fmtN(d.economy.strength, 1)}</b><small>+${fmtN(d.economy.monthlyIncome, 1)} ${t('Gold')} / ${t('month')}</small></div>
            <div><span>${t('Military')}</span><b>${fmtN(d.military.regiments, 1)}</b><small>${d.military.armies} ${t('armies')} · ${d.military.fleets} ${t('fleets')}</small></div>
            <div><span>${t('Treasury')}</span><b>${fmtN(d.resources.treasury)}</b><small>${t('Gold')}</small></div>
            <div><span>${t('Manpower')}</span><b>${fmtN(d.military.manpower)}</b><small>/ ${fmtN(d.military.maxManpower)}</small></div>
            <div><span>${t('Stability')}</span><b>${fmtN(d.conditions.stability)}%</b><small>${t('Legitimacy')} ${fmtN(d.conditions.legitimacy)}%</small></div>
          </div>
          <div class="gs-sec-title">${t('National identity')}</div>
          <div class="trait-list">${(d.traits || []).map(tr => `<span class="trait-chip" title="${esc(t(tr.desc))}">${gsi('laurel')} ${esc(t(tr.name))}</span>`).join('')}</div>
          ${topTrait ? `<p class="small muted dossier-trait-desc">${esc(t(topTrait.desc))}</p>` : ''}
          <div class="dossier-procon">
            <div class="pro"><span>${gsi('chevronRight')} ${t('Advantage')}</span><p>${esc(t(d.advantage || ''))}</p></div>
            <div class="con"><span>${gsi('close')} ${t('Drawback')}</span><p>${esc(t(d.drawback || ''))}</p></div>
          </div>
          <div class="dossier-line"><b>${t('Diplomatic interest')}</b> ${esc(t(d.interest || ''))}</div>
          <div class="gs-sec-title">${t('Available resources')}</div>
          <div class="dossier-res">${GS_RESOURCE_IDS.map(id => `<span class="res-chip" title="${esc(t(GS_RESOURCE_BY_ID[id]?.name || id))}">${resourceIcon(id)}<b>${fmtN(d.resources[id] || 0)}</b></span>`).join('')}</div>
          <div class="gs-sec-title">${t('Neighbours')}</div>
          <div class="chips">${d.neighbours.length ? d.neighbours.map(n => `<button class="chip neighbour ${n.land ? 'land' : 'sea'}" data-gs-act="start-country" data-id="${n.id}" title="${n.land ? t('Shared land border') : t('Reachable by sea')}">${flag(GS_COUNTRIES.find(c => c.id === n.id), 18)}${esc(t(n.name))} <em>${n.relation > 0 ? '+' : ''}${n.relation}</em>${n.land ? '' : ' ⚓'}</button>`).join('') : `<span class="muted small">${t('No land neighbours')}</span>`}</div>
          <div class="gs-sec-title">${t('Geography')}</div>
          <div class="dossier-line"><b>${esc(t(d.geography.region || 'Unknown lands'))}</b> · ${d.geography.provinces} ${t('provinces')} · ${d.geography.coastal} ${t('coastal')} · ${t(d.geography.climates[0] || 'Temperate')}</div>
          <div class="chips">${Object.entries(d.geography.terrains || {}).map(([k, v]) => `<span class="chip tiny">${esc(t(GS_TERRAINS[k]?.name || k))} ${v}</span>`).join('')}</div>
          <div class="dossier-line"><b>${t('Starting conditions')}</b> ${d.conditions.buildings} ${t('buildings')} · ${d.conditions.laws} ${t('laws')} · ${t('Development')} ${fmtN(d.geography.avgDevelopment, 1)} · ${t('Prestige')} ${fmtN(d.conditions.prestige)}</div>
          <div class="gs-sec-title">${t('National objectives')}</div>
          <div class="chips">${d.objectives.map(o => `<span class="chip goal-chip" title="${esc(t(o.desc || ''))}">${gsi('laurel')} ${esc(t(o.title || o.kind || ''))}</span>`).join('')}</div>
          <div class="dossier-line"><b>${t('Top production')}</b> ${(d.economy.topOutputs || []).map(o => `${esc(t(o.name))} ${fmtN(o.value, 1)}`).join(' · ') || '—'}</div>
        </div>
        <div class="start-controls">
          <label class="gs-field"><span>${t('World seed')}</span><input id="gsStartSeed" class="gs-input" type="number" value="${esc(ui.startSeed ?? 1066)}"></label>
          <div class="gs-sec-title">${t('World setting')}</div>
          <div class="chips">${Object.entries(GS_WORLD_DETAILS).map(([id, wd]) => `<button class="chip ${(ui.startWorldDetail || 'expanded') === id ? 'gold' : ''}" data-gs-act="start-world" data-id="${id}" title="${esc(t(wd.desc))}">${esc(t(wd.name))}</button>`).join('')}</div>
          <div class="small muted">${esc(t(GS_WORLD_DETAILS[ui.startWorldDetail || 'expanded']?.desc || ''))}</div>
          <label class="gs-check"><input type="checkbox" id="gsStartObserver" ${ui.startObserver ? 'checked' : ''}><span><b>${t('Observer Mode')}</b><small>${t('watch the world without controlling a country')}</small></span></label>
        </div>
        <button class="gs-btn primary big start-go" data-gs-act="start-game">${gsi('play')} ${t('Begin the chronicle')}</button>
        <button class="gs-btn start-load" data-gs-act="load-modal">${gsi('save')} ${t('Load game')}</button>
        <div class="gs-note start-note">${gsi('compass')} <span>${t('AI difficulty')}: <b>${esc(t(diffDef.name))}</b> — ${esc(t(diffDef.desc))}</span></div>
        <div class="gs-note start-note">${gsi('compass')} <span>${t('Zoom in and tilt the camera to move smoothly from the 2D political map into the 3D world. Both are one map and one simulation.')}</span></div>
        <div class="start-alt"><span>${t('Classic RTS remains available in the main menu.')}</span></div>
      </aside>
    </div>
    <footer class="start-foot"><span>CALDRITH · ${t('The Ages of Civilization')}</span><span>${t('One map, one simulation. Three languages.')}</span></footer>
  </div>`;
}

export function renderSavesModal(ctx) {
  const slots = ctx.ui.saves || [];
  return `<div class="gs-modal-body"><div class="gs-row"><h3 id="gsModalTitle">${t('Save and load')}</h3><button type="button" class="gs-btn tiny" data-gs-act="modal-close">${t('Close')}</button></div>
    <div class="small muted">${t('Grand Strategy saves use their own slots. Classic RTS saves are never changed.')}</div>
    <div class="gs-card"><div class="gs-row"><b>${t('Export and import')}</b><span class="small muted">${t('Grand Strategy saves only')}</span></div><div class="small muted">${t('Export the current game as a JSON file, or import a Grand Strategy save file. Old saves are migrated on load and a backup of the original is kept in the browser.')}</div><div class="gs-actions wrap" style="margin-top:5px"><button class="gs-btn tiny primary" data-gs-act="export-save">${t('Export current game')}</button><input type="file" id="gsImportFile" accept=".json,application/json" class="gs-input tiny"><button class="gs-btn tiny" data-gs-act="import-save">${t('Import save')}</button></div></div>
    ${slots.map(sl => {
      const title = sl.slot === 'auto' ? t('Autosave') : sl.slot === 'quick' ? t('Quick save') : t('Slot {n}', { n: sl.slot });
      if (sl.empty) return `<div class="gs-row-card"><span><b>${title}</b> — <span class="muted">${t('Empty slot')}</span></span><span class="nowrap"><button class="gs-btn tiny" data-gs-act="save-slot" data-slot="${sl.slot}">${t('Save')}</button></span></div>`;
      if (sl.corrupt) return `<div class="gs-row-card"><span><b>${title}</b> — <span class="bad">${t('Unreadable save')}</span></span><button class="gs-btn tiny danger" data-gs-act="delete-slot" data-slot="${sl.slot}">${t('Delete')}</button></div>`;
      return `    <div class="gs-row-card"><div><b>${title}</b> — ${esc(sl.country || '')} · ${esc(sl.date || '')} · ${esc(t(sl.scenarioName || sl.scenarioId || ''))}${sl.needsMigration ? ` <span class="chip">${t('Older version (migrates on load)')}</span>` : ''}${sl.backupAvailable ? ` <span class="chip">${t('Backup kept')}</span>` : ''}<div class="small muted">${sl.savedAt ? new Date(sl.savedAt).toLocaleString() : ''} · ${t('Provinces')}: ${sl.provinces ?? '—'} · ${t('Treasury')}: ${sl.treasury ?? 0} · ${t('AI difficulty')}: ${esc(t(GS_AI_DIFFICULTIES[sl.difficulty]?.name || sl.difficulty || 'Standard'))}${sl.schema != null ? ` · ${t('Schema')} ${sl.schema}` : ''}</div></div>
        <span class="nowrap"><button class="gs-btn tiny" data-gs-act="save-slot" data-slot="${sl.slot}">${t('Save')}</button><button class="gs-btn tiny" data-gs-act="load-slot" data-slot="${sl.slot}">${t('Load')}</button><button class="gs-btn tiny danger" data-gs-act="delete-slot" data-slot="${sl.slot}">${t('Delete')}</button></span></div>`;
    }).join('')}
  </div>`;
}

export function renderSettingsModal(ctx) {
  const ui = ctx.ui; const set = ui.settings || {};
  return `<div class="gs-modal-body"><div class="gs-row"><h3 id="gsModalTitle">${t('Settings')}</h3><button type="button" class="gs-btn tiny" data-gs-act="modal-close">${t('Close')}</button></div>
    <div class="gs-grid2">
      <label class="gs-field"><span>${t('Interface scale')}</span><input type="range" min="80" max="140" step="5" value="${Math.round((set.uiScale || 1) * 100)}" data-gs-change="setting" data-key="uiScale" data-div="100"></label>
      <label class="gs-field"><span>${t('Text size')}</span><input type="range" min="90" max="140" step="5" value="${Math.round((set.textScale || 1) * 100)}" data-gs-change="setting" data-key="textScale" data-div="100"></label>
      <label class="gs-inline"><input type="checkbox" data-gs-change="setting" data-key="colorblind" ${set.colorblind ? 'checked' : ''}> ${t('Colourblind-friendly political map')}</label>
      <label class="gs-inline"><input type="checkbox" data-gs-change="setting" data-key="showBorders" ${set.showBorders !== false ? 'checked' : ''}> ${t('Show province borders')}</label>
      <label class="gs-inline"><input type="checkbox" data-gs-change="setting" data-key="showLabels" ${set.showLabels !== false ? 'checked' : ''}> ${t('Show map labels')}</label>
      <label class="gs-inline"><input type="checkbox" data-gs-change="setting" data-key="autosave" ${set.autosave !== false ? 'checked' : ''}> ${t('Yearly autosave')}</label>
      <label class="gs-inline"><input type="checkbox" data-gs-change="setting" data-key="tutorials" ${set.tutorials !== false ? 'checked' : ''}> ${t('Show tutorials for new games')}</label>
    </div>
    <div class="gs-sec-title">${t('Tutorial')}</div>
    <div class="gs-actions"><button class="gs-btn tiny" data-gs-act="tutorial-modal">${gsi('book')} ${t('Open tutorial')}</button><span class="small muted">${t('Eight short topics explain the economy, diplomacy, army logistics, provinces, politics, industry and advanced strategy.')}</span></div>
    <div class="gs-sec-title">${t('Language')}</div>
    <div class="chips">${ctx.langs.map(l => `<button class="chip ${ctx.lang === l.id ? 'gold' : ''}" data-gs-act="lang" data-id="${l.id}">${esc(l.name)}</button>`).join('')}</div>
    <div class="gs-sec-title">${t('Controls')}</div>
    <div class="small muted">${t('Space: pause · 1–5: speed · M: next map mode · B: borders · L: labels · F: focus capital · T: tutorial · H: help · S: saves · arrows or WASD: pan · +/−: zoom · Esc: close')}</div>
    <div class="small muted">${t('Press H or ? for the full list of keyboard shortcuts.')}</div>
    <div class="gs-sec-title">${t('Mods')}</div>
    <div class="small muted">${t('Validated JSON mod packs can add technologies, focuses, events, decisions, buildings, army templates and map modes. A bad pack is rejected as a whole.')}</div>
    <div class="gs-actions"><input type="file" id="gsModFile" accept=".json,application/json" class="gs-input tiny"><button class="gs-btn tiny primary" data-gs-act="apply-mod">${t('Load mod pack')}</button><button class="gs-btn tiny" data-gs-act="remove-mods">${t('Remove mods')}</button></div>
    <div class="small muted">${listLoadedMods().length ? listLoadedMods().map(m => `${esc(m.name || m.id)} (${esc(m.version || '')}) — ${m.sections.concat(m.storedSections || []).join(', ')}`).join(' · ') : t('No mods loaded.')}</div>
    ${set.raw3d ? `<pre class="gs-pre">${esc(set.raw3d)}</pre>` : ''}
  </div>`;
}

export function renderNotifications(ctx) {
  const s = ctx.state;
  const filter = ctx.ui.notifFilter || 'all';
  const myId = ctx.game?.playerId ?? s.playerId;
  const all = s.notifications.filter(n => myId == null || n.countryId === myId || n.countryId === undefined);
  const counts = { all: all.length, info: all.filter(n => n.type !== 'good' && n.type !== 'warn' && n.type !== 'bad').length, good: all.filter(n => n.type === 'good').length, warn: all.filter(n => n.type === 'warn').length };
  const list = all.filter(n => filter === 'all' || (filter === 'info' ? n.type !== 'good' && n.type !== 'warn' && n.type !== 'bad' : n.type === filter)).slice(-60).reverse();
  return `<div class="panel-pad"><div class="gs-row"><h3 id="gsModalTitle">${t('Notifications')}</h3><button type="button" class="gs-btn tiny" data-gs-act="clear-notifications">${t('Mark all read')}</button></div>
    <div class="chips">${[['all', 'All'], ['good', 'Good news'], ['info', 'Information'], ['warn', 'Warnings']].map(([id, label]) => `<button type="button" class="chip ${filter === id ? 'gold' : ''}" data-gs-act="notif-filter" data-id="${id}">${t(label)} (${counts[id] ?? 0})</button>`).join('')}</div>
    ${list.length ? list.map(n => `<div class="gs-row-card notif-${n.type}"><div><span class="small muted">${esc(n.date)}</span> · <span>${esc(entryText(n))}</span></div></div>`).join('') : `<div class="muted">${t('No notifications.')}</div>`}</div>`;
}

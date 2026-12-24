// Grand Strategy diplomacy: relations, treaties, war declarations, war score, vassals and peace conferences.
import { GS_COUNTRIES } from './data_countries.js';
import { GS_RESOURCE_IDS, GS_RESOURCE_BY_ID, GS_RESOURCE_IDS as RES_IDS } from './data_world.js';
import {
  getCountry, getProvince, countryProvinces, areAtWar, warBetween, getRelation, pairKey, getTreaty, hasTreaty, addHistory, notify,
  clampNum, formatDate, dateKey, hashStr, addProvinceHistory, isHumanSeat, humanSeatIds,
} from './state.js';
import { canPayCost, payCost, marketPrice } from './economy.js';
import { GS_AI_RISK, GS_AI_DIFFICULTIES } from './data_politics.js';
import { aiNote } from './ai_log.js';
import { GS_AI_REASONS, GS_AI_PLANNING } from './data_living.js';

export const TREATY_TYPES = ['non_aggression', 'trade_agreement', 'alliance', 'defensive_pact', 'federation', 'military_access', 'royal_marriage', 'guarantee', 'infrastructure_pact', 'trade_company', 'strategic_partnership'];
export const TREATY_NAMES = {
  non_aggression: 'Non-Aggression Pact', trade_agreement: 'Trade Agreement', alliance: 'Alliance', defensive_pact: 'Defensive Pact', federation: 'Federation',
  military_access: 'Military Access', royal_marriage: 'Royal Marriage', guarantee: 'Guarantee', vassalage: 'Vassalage',
  infrastructure_pact: 'Joint Infrastructure Pact', trade_company: 'Joint Trading Company', strategic_partnership: 'Strategic Partnership',
};
export const TREATY_COSTS = { infrastructure_pact: { gold: 70 }, trade_company: { gold: 90 } };
export const TREATY_UPKEEP = { infrastructure_pact: 1.2, trade_company: 1.6, strategic_partnership: 0.6 };
export function areRivals(state, a, b) { return (state.diplomacy.rivals || []).includes(pairKey(a, b)); }
export function getRivals(state, cid) { return (state.diplomacy.rivals || []).filter(k => k.split('|').includes(cid)).map(k => k.split('|').find(x => x !== cid)); }
export function setRival(state, a, b, on = true) {
  state.diplomacy.rivals = state.diplomacy.rivals || [];
  const key = pairKey(a, b);
  const i = state.diplomacy.rivals.indexOf(key);
  if (on && i < 0) {
    const ca = getCountry(state, a), cb = getCountry(state, b);
    if (!ca || !cb) return { ok: false, reason: 'Unknown realm.' };
    if (getRivals(state, a).length >= 3) return { ok: false, reason: 'A realm can hold at most three rivalries.' };
    state.diplomacy.rivals.push(key);
    addHistory(state, { type: 'diplomacy', countryId: a, text: `${ca.name} named ${cb.name} as its rival.`, importance: 2, key: 'history.rivalNamed', vars: { a: ca.name, b: cb.name } });
    notify(state, b, 'diplomacy', `${ca.name} regards your realm as a rival.`, { key: 'notify.rivalAgainst', vars: { a: ca.name } });
    return { ok: true, rival: true };
  }
  if (!on && i >= 0) { state.diplomacy.rivals.splice(i, 1); return { ok: true, rival: false }; }
  return { ok: true, rival: on };
}
export function getMemories(state, a, b) {
  const key = pairKey(a, b);
  return (state.diplomacy.memories || []).filter(m => m.pair === key && (m.expiresDay == null || m.expiresDay > state.dayCount));
}
export function memoryPenalty(state, a, b) {
  return getMemories(state, a, b).reduce((n, m) => n + (m.weight || 8), 0);
}
export function addMemory(state, a, b, type, text, weight = 10, years = 10) {
  state.diplomacy.memories = state.diplomacy.memories || [];
  state.diplomacy.memories.push({ id: 'M' + (state.nextId.memory ? state.nextId.memory++ : (state.nextId.memory = 2) - 1), pair: pairKey(a, b), type, text, day: state.dayCount, date: formatDate(state.date), weight, expiresDay: state.dayCount + Math.round(years * 365) });
  if (state.diplomacy.memories.length > 200) state.diplomacy.memories.splice(0, state.diplomacy.memories.length - 200);
}
// 1.9.0 diplomatic history: every court keeps a dated record of treaty, war, peace and negotiation events with each partner.
export function addDiplomaticHistory(state, a, b, type, text, extra = {}) {
  state.diplomacy.history = state.diplomacy.history || [];
  const { key, vars, importance, ...rest } = extra || {};
  const entry = { id: state.nextId.diploHistory = (state.nextId.diploHistory || 0) + 1, pair: pairKey(a, b), a, b, day: state.dayCount, date: formatDate(state.date), year: state.date.year, type, text, importance: importance || 1, ...rest };
  if (key) { entry.key = key; entry.vars = vars || {}; }
  state.diplomacy.history.push(entry);
  if (state.diplomacy.history.length > 800) state.diplomacy.history.splice(0, state.diplomacy.history.length - 800);
  return entry;
}
export function getDiplomaticHistory(state, a, b, limit = 30) {
  const key = pairKey(a, b);
  return (state.diplomacy.history || []).filter(h => h.pair === key).slice(-limit).reverse();
}
// International tension is a public measure of wars, battles, rivalries and broken treaties. It shapes AI caution.
export function worldTension(state) {
  const wars = state.wars.filter(w => !w.ended).length;
  const battles = (state.battles || []).filter(b => b.status === 'active').length;
  const rivals = ((state.diplomacy && state.diplomacy.rivals) || []).length;
  const memories = ((state.diplomacy && state.diplomacy.memories) || []).filter(m => m.type === 'broken_treaty' && (m.expiresDay == null || m.expiresDay > state.dayCount)).length;
  const exhaustion = Object.values(state.countries || {}).reduce((n, c) => n + (c.warExhaustion || 0), 0) / Math.max(1, Object.keys(state.countries || {}).length);
  const conferenceRelief = state.diplomacy?.conferenceUntil && state.diplomacy.conferenceUntil > state.dayCount ? 5 : 0;
  return Math.round(clampNum(wars * 8 + battles * 2 + rivals * 1.5 + memories * 2.5 + exhaustion * 0.15 - conferenceRelief, 0, 100) * 10) / 10;
}
export function updateLiberty(state) {
  for (const [vassalId, overlordId] of Object.entries(state.diplomacy.vassals || {})) {
    const v = getCountry(state, vassalId), o = getCountry(state, overlordId);
    if (!v || !o) continue;
    const sameCulture = v.culture === o.culture;
    const target = clampNum(18 + (sameCulture ? 0 : 16) + Math.max(0, 55 - o.stability) * 0.35 + Math.max(0, o.warExhaustion - 20) * 0.25 + Math.max(0, 40 - o.legitimacy) * 0.2 + Math.min(15, v.prestige * 0.15), 0, 100);
    v.libertyDesire = clampNum((v.libertyDesire ?? 20) + (target - (v.libertyDesire ?? 20)) * 0.04, 0, 100);
  }
  for (const c of Object.values(state.countries)) if (!overlordOf(state, c.id)) c.libertyDesire = clampNum((c.libertyDesire || 0) * 0.9, 0, 100);
}
export function declareIndependence(state, cid, silent = false) {
  const v = getCountry(state, cid); if (!v) return { ok: false, reason: 'Unknown realm.' };
  const ov = overlordOf(state, cid); if (!ov) return { ok: false, reason: 'Your realm is not a vassal.' };
  const o = getCountry(state, ov);
  if (areAtWar(state, cid, ov)) { delete state.diplomacy.vassals[cid]; return { ok: true, war: warBetween(state, cid, ov) }; }
  delete state.diplomacy.vassals[cid];
  setRelation(state, cid, ov, -45); setTrust(state, cid, ov, -25);
  v.prestige += 3; v.libertyDesire = 0;
  addMemory(state, cid, ov, 'broken_treaty', `${v.name} broke its oath of vassalage to ${o.name}.`, 14, 12);
  const war = declareWar(state, cid, ov, { reason: 'Independence', objective: v.capital });
  addHistory(state, { type: 'diplomacy', countryId: cid, text: `${v.name} declared independence from ${o.name}.`, importance: 3, key: 'history.independence', vars: { vassal: v.name, overlord: o.name } });
  if (!silent) notify(state, ov, 'warn', `${v.name} declared independence and war!`, { key: 'notify.independence', vars: { vassal: v.name } });
  return { ok: true, war: war.war || null };
}

export function setRelation(state, a, b, delta) {
  const key = pairKey(a, b);
  state.diplomacy.relations[key] = clampNum((state.diplomacy.relations[key] || 0) + delta, -100, 100);
}
export function setTrust(state, a, b, delta) {
  const key = pairKey(a, b);
  state.diplomacy.trust[key] = clampNum((state.diplomacy.trust[key] || 50) + delta, 0, 100);
}
// Diplomatic reputation: how trustworthy other courts consider a realm. It shapes treaty and purchase decisions.
export function getReputation(c) { return clampNum(c && Number.isFinite(c.diplomaticReputation) ? c.diplomaticReputation : 50, 0, 100); }
export function changeReputation(state, c, delta, reason = '') {
  if (!c) return getReputation(c);
  const before = getReputation(c);
  c.diplomaticReputation = clampNum(before + delta, 0, 100);
  if (reason && Math.abs(delta) >= 4) {
    addHistory(state, { type: 'diplomacy', countryId: c.id, text: `${c.name}: diplomatic reputation ${delta > 0 ? 'rose' : 'fell'} (${reason}).`, importance: 2, key: delta > 0 ? 'history.reputationUp' : 'history.reputationDown', vars: { country: c.name, reason } });
  }
  return c.diplomaticReputation;
}
// Favors: from has done a favor for to, so to owes from. Favors improve treaty and negotiation outcomes.
export function favorKey(from, to) { return from + '>' + to; }
export function getFavor(state, from, to) {
  if (from === to) return 0;
  return Math.max(0, (state.diplomacy.favors || {})[favorKey(from, to)] || 0);
}
export function addFavor(state, from, to, delta = 1) {
  if (!from || !to || from === to) return 0;
  state.diplomacy.favors = state.diplomacy.favors || {};
  const k = favorKey(from, to);
  state.diplomacy.favors[k] = clampNum((state.diplomacy.favors[k] || 0) + delta, 0, 60);
  return state.diplomacy.favors[k];
}
export function favorBonus(state, from, to) { return Math.min(18, getFavor(state, from, to) * 1.5); }
export function favorsOf(state, cid) {
  const out = [];
  for (const [k, amount] of Object.entries(state.diplomacy.favors || {})) {
    if (!amount) continue;
    const [from, to] = k.split('>');
    if (from === cid) out.push({ direction: 'owed_to_us', other: to, amount });
    else if (to === cid) out.push({ direction: 'we_owe', other: from, amount });
  }
  return out.sort((a, b) => b.amount - a.amount);
}
export function militaryStrength(state, cid) {
  const armies = state.armies.filter(a => a.country === cid).reduce((n, a) => n + a.strength * (0.6 + a.org / 200), 0);
  const provs = countryProvinces(state, cid).length;
  return armies + provs * 2;
}
export function isVassalOf(state, vassal, overlord) { return state.diplomacy.vassals && state.diplomacy.vassals[vassal] === overlord; }
export function overlordOf(state, cid) { return state.diplomacy.vassals ? state.diplomacy.vassals[cid] || null : null; }
export function vassalsOf(state, cid) { return Object.keys(state.diplomacy.vassals || {}).filter(v => state.diplomacy.vassals[v] === cid); }
export function alliancePartners(state, cid) {
  return state.diplomacy.treaties.filter(t => (t.type === 'alliance' || t.type === 'federation') && (t.a === cid || t.b === cid)).map(t => t.a === cid ? t.b : t.a);
}
export function diplomaticStatus(state, a, b) {
  if (a === b) return 'self';
  if (areAtWar(state, a, b)) return 'war';
  if (isVassalOf(state, a, b)) return 'vassal';
  if (isVassalOf(state, b, a)) return 'overlord';
  if (hasTreaty(state, 'federation', a, b)) return 'federation';
  if (hasTreaty(state, 'alliance', a, b)) return 'alliance';
  if (hasTreaty(state, 'defensive_pact', a, b)) return 'defensive_pact';
  if (hasTreaty(state, 'military_access', a, b)) return 'access';
  if (hasTreaty(state, 'royal_marriage', a, b)) return 'marriage';
  if (hasTreaty(state, 'guarantee', a, b)) return 'guarantee';
  if (hasTreaty(state, 'strategic_partnership', a, b)) return 'partnership';
  if (hasTreaty(state, 'trade_company', a, b)) return 'company';
  if (hasTreaty(state, 'infrastructure_pact', a, b)) return 'infrastructure_pact';
  if (hasTreaty(state, 'trade_agreement', a, b)) return 'trade';
  if (hasTreaty(state, 'non_aggression', a, b)) return 'truce';
  if (areRivals(state, a, b)) return 'rival';
  return 'peace';
}

// ------------------------------------------------------------------ treaties
function evaluateTreatyCore(state, from, to, type, opts = {}) {
  const a = getCountry(state, from), b = getCountry(state, to);
  if (!a || !b || from === to) return { accept: false, reason: 'Invalid realm.' };
  if (haveWar(state, from, to)) return { accept: false, reason: 'We are at war.' };
  if (state.diplomacy.treaties.some(t => t.type === type && ((t.a === from && t.b === to) || (t.a === to && t.b === from)))) return { accept: false, reason: 'Already signed.' };
  const rel = getRelation(state, from, to), trust = state.diplomacy.trust[pairKey(from, to)] || 50;
  const pers = b.personality || 'balanced';
  const strA = militaryStrength(state, from), strB = militaryStrength(state, to);
  const threatened = state.wars.some(w => !w.ended && w.defenders.includes(to));
  let accept = false, score = 0;
  if (type === 'non_aggression') { score = rel + 20 + (pers === 'defensive' ? 10 : 0); accept = rel >= -8; }
  else if (type === 'trade_agreement') { score = rel + 30 + (pers === 'economic' || pers === 'naval' ? 12 : 0); accept = rel >= 2 && trust >= 35; }
  else if (type === 'alliance') { score = rel + (trust - 50) + (threatened ? 25 : 0) + (pers === 'diplomatic' ? 12 : 0) - (pers === 'isolationist' ? 25 : 0); accept = rel >= 30 && trust >= 52 && pers !== 'isolationist' && !areRivals(state, from, to); }
  else if (type === 'defensive_pact') { score = rel + (trust - 50) + (threatened ? 20 : 0) + (pers === 'diplomatic' || pers === 'defensive' ? 12 : 0) - (pers === 'isolationist' ? 25 : 0); accept = rel >= 24 && trust >= 48 && pers !== 'isolationist' && !areRivals(state, from, to); }
  else if (type === 'federation') {
    const allied = hasTreaty(state, 'alliance', from, to) || hasTreaty(state, 'defensive_pact', from, to);
    score = rel + (trust - 50) * 1.5 + (pers === 'diplomatic' ? 15 : 0) - (pers === 'isolationist' ? 40 : 0) - (areRivals(state, from, to) ? 60 : 0);
    accept = allied && rel >= 55 && trust >= 62 && pers !== 'isolationist' && !areRivals(state, from, to);
  }
  else if (type === 'military_access') { score = rel + (trust - 50) + (strA > strB ? 8 : 0); accept = rel >= 25 && trust >= 48 && pers !== 'isolationist' && !areRivals(state, from, to) && !hasTreaty(state, 'federation', from, to); }
  else if (type === 'royal_marriage') { score = rel + 25 + (a.prestige - b.prestige) * 0.3 - (areAtWarAny(state, from) || areAtWarAny(state, to) ? 8 : 0); accept = rel >= 5 && trust >= 35; }
  else if (type === 'guarantee') { score = rel + (threatened ? 15 : 0) + (strA > strB * 1.3 ? 12 : 0); accept = rel >= 28 && strA >= strB * 0.8 && (threatened || favorBonus(state, from, to) >= 6 || rel >= 45) && pers !== 'isolationist'; }
  else if (type === 'infrastructure_pact') {
    // Joint works: both sides pay a share and gain roads, bridges and trade links. Economic and naval courts value it most.
    const costOk = canPayCost(a, TREATY_COSTS.infrastructure_pact) && canPayCost(b, TREATY_COSTS.infrastructure_pact);
    score = rel + (trust - 50) + (['economic', 'naval', 'diplomatic', 'industrial', 'balanced'].includes(pers) ? 12 : 0) + (shareBorder(state, from, to) ? 8 : -4);
    accept = costOk && rel >= 14 && trust >= 40 && pers !== 'isolationist' && !areRivals(state, from, to) && !threatened;
  }
  else if (type === 'trade_company') {
    const costOk = canPayCost(a, TREATY_COSTS.trade_company) && canPayCost(b, TREATY_COSTS.trade_company);
    score = rel + (trust - 50) * 1.1 + (['economic', 'naval', 'diplomatic', 'opportunistic'].includes(pers) ? 16 : 0) - (pers === 'militaristic' || pers === 'isolationist' ? 12 : 0);
    accept = costOk && rel >= 20 && trust >= 45 && pers !== 'isolationist' && !areRivals(state, from, to) && (['economic', 'naval', 'diplomatic', 'balanced', 'opportunistic'].includes(pers) || rel >= 40);
  }
  else if (type === 'strategic_partnership') {
    const ties = hasTreaty(state, 'non_aggression', from, to) || hasTreaty(state, 'trade_agreement', from, to) || hasTreaty(state, 'alliance', from, to) || hasTreaty(state, 'infrastructure_pact', from, to) || hasTreaty(state, 'trade_company', from, to);
    score = rel + (trust - 50) * 1.3 + (pers === 'diplomatic' ? 12 : 0) - (pers === 'isolationist' ? 30 : 0);
    accept = ties && rel >= 38 && trust >= 52 && pers !== 'isolationist' && !areRivals(state, from, to) && issuerRepCheck(a) >= 35;
  }
  else if (type === 'vassalize') {
    const pressure = strA > strB * 2.1 ? 25 : 0;
    score = rel + pressure + (areAtWarAny(state, to) ? 20 : 0) - 45;
    accept = (strA > strB * 2.1 && rel >= 15) || (strA > strB * 3 && areAtWarAny(state, to) && rel > -10);
  } else return { accept: false, reason: 'Unknown treaty.' };
  // Reputation, favors and remembered deeds move the evaluation beyond raw numbers.
  const favor = favorBonus(state, from, to);
  const issuerRep = getReputation(a);
  score += favor + (issuerRep - 50) * 0.25;
  const bigTreaty = type === 'alliance' || type === 'defensive_pact' || type === 'federation';
  if (bigTreaty && issuerRep < 30) accept = false;
  if (favor >= 6 && !bigTreaty && rel >= 18 && trust >= 40 && pers !== 'isolationist' && !areRivals(state, from, to)) accept = true;
  if (bigTreaty && favor >= 9 && rel >= 20 && trust >= 42 && pers !== 'isolationist' && !areRivals(state, from, to) && issuerRep >= 35) accept = true;
  // Persistent memory of broken treaties lowers willingness even after relations recover a little.
  const memory = memoryPenalty(state, from, to);
  score -= memory;
  if (memory > 0 && type !== 'non_aggression' && type !== 'trade_agreement') {
    if (type === 'alliance' || type === 'defensive_pact' || type === 'federation') accept = accept && trust >= 58 && score >= 0;
  }
  // 1.9.0 negotiation sweetener: gold offered by the proposer can bridge a close refusal, but not a deep hostility.
  // A treaty that already passes on its own merits never charges a sweetener.
  const baseAccept = accept;
  const sweetenerRaw = baseAccept ? 0 : Math.max(0, Math.min(300, Math.round(Number(opts.sweetener) || 0)));
  const sweetener = sweetenerRaw > 0 && canPayCost(a, { gold: sweetenerRaw }) ? sweetenerRaw : 0;
  const sweetenerBonus = Math.min(40, Math.round(sweetener * 0.18 * 10) / 10);
  if (sweetenerBonus > 0) score += sweetenerBonus;
  if (!accept && sweetenerBonus > 0 && type !== 'vassalize' && pers !== 'isolationist' && !areRivals(state, from, to) && !(bigTreaty && issuerRep < 30)) {
    const allied = hasTreaty(state, 'alliance', from, to) || hasTreaty(state, 'defensive_pact', from, to);
    const ties = hasTreaty(state, 'non_aggression', from, to) || hasTreaty(state, 'trade_agreement', from, to) || hasTreaty(state, 'alliance', from, to) || hasTreaty(state, 'infrastructure_pact', from, to) || hasTreaty(state, 'trade_company', from, to);
    const closeEnough = {
      non_aggression: rel >= -18, trade_agreement: rel >= -6 && trust >= 28, alliance: rel >= 16 && trust >= 44 && !(memory > 0 && trust < 56),
      defensive_pact: rel >= 12 && trust >= 40 && !(memory > 0 && trust < 54), federation: allied && rel >= 40 && trust >= 54 && memory === 0,
      military_access: rel >= 12 && trust >= 38 && pers !== 'isolationist', royal_marriage: rel >= -4 && trust >= 28,
      guarantee: rel >= 14 && strA >= strB * 0.6 && pers !== 'isolationist',
      infrastructure_pact: rel >= 2 && trust >= 32 && canPayCost(a, TREATY_COSTS.infrastructure_pact) && canPayCost(b, TREATY_COSTS.infrastructure_pact),
      trade_company: rel >= 6 && trust >= 35 && canPayCost(a, TREATY_COSTS.trade_company) && canPayCost(b, TREATY_COSTS.trade_company),
      strategic_partnership: ties && rel >= 22 && trust >= 42 && issuerRep >= 35,
    }[type];
    if (closeEnough && score >= 18) accept = true;
  }
  return { accept, score, reason: accept ? 'Accepted.' : (memory > 0 ? 'They remember a broken treaty.' : 'Declined the offer.'), relation: rel, trust, memory, favor, reputation: issuerRep, sweetener, sweetenerBonus };
}
// Evaluate a treaty and, when refused, work out the smallest sweetener that would win acceptance (a concrete counteroffer).
export function evaluateTreaty(state, from, to, type, opts = {}) {
  const core = evaluateTreatyCore(state, from, to, type, opts);
  if (core.accept || opts.noCounter || type === 'vassalize' || opts.sweetener) return core;
  let requiredSweetener = null;
  for (let amt = 10; amt <= 300; amt += 10) {
    if (evaluateTreatyCore(state, from, to, type, { sweetener: amt }).accept) { requiredSweetener = amt; break; }
  }
  return { ...core, requiredSweetener, counteroffer: requiredSweetener != null ? { sweetener: requiredSweetener } : null };
}
function issuerRepCheck(c) { return getReputation(c); }
export function haveWar(state, a, b) { return areAtWar(state, a, b); }
export function areAtWarAny(state, cid) { return state.wars.some(w => !w.ended && (w.attackers.includes(cid) || w.defenders.includes(cid))); }
export function signTreaty(state, from, to, type, silent = false, opts = {}) {
  const ev = evaluateTreaty(state, from, to, type, { ...(opts || {}), noCounter: true });
  if (!ev.accept) return { ok: false, reason: ev.reason, evaluation: ev };
  const ca = getCountry(state, from), cb = getCountry(state, to);
  const sweetener = Math.max(0, Math.min(300, Math.round(Number(opts?.sweetener) || 0)));
  // A sweetener is paid only when it helped win the agreement; a refused bribe is never taken.
  const sweetToPay = sweetener > 0 && ev.sweetener > 0 ? sweetener : 0;
  const treatyCost = TREATY_COSTS[type] || null;
  const costA = { ...(treatyCost || {}) };
  if (sweetToPay > 0) costA.gold = (costA.gold || 0) + sweetToPay;
  // Check every payment before anything changes, so a failed treaty never moves gold or relations.
  if (!canPayCost(ca, costA) || (treatyCost && !canPayCost(cb, treatyCost))) {
    return { ok: false, reason: sweetToPay > 0 ? 'Not enough gold for the offered sweetener.' : 'Both realms need enough gold to fund the agreement.' };
  }
  if (treatyCost) { payCost(state, ca, treatyCost); payCost(state, cb, treatyCost); }
  let paidSweetener = 0;
  if (sweetToPay > 0) {
    payCost(state, ca, { gold: sweetToPay });
    cb.treasury += sweetToPay;
    paidSweetener = sweetToPay;
    setRelation(state, from, to, 2);
    addFavor(state, from, to, 1);
  }
  if (type === 'vassalize') {
    state.diplomacy.vassals[to] = from;
    const c = ca, v = cb;
    c.prestige += 4;
    v.libertyDesire = 20;
    addHistory(state, { type: 'diplomacy', countryId: from, text: `${v.name} became a vassal of ${c.name}.`, importance: 3, key: 'history.vassalBecame', vars: { vassal: v.name, overlord: c.name } });
    addDiplomaticHistory(state, from, to, 'vassalage', `${v.name} became a vassal of ${c.name}.`, { key: 'history.vassalBecame', vars: { vassal: v.name, overlord: c.name }, importance: 3 });
    if (paidSweetener > 0) addDiplomaticHistory(state, from, to, 'sweetener', `${c.name} paid ${paidSweetener} gold to ${v.name} to seal the agreement.`, { key: 'history.sweetenerPaid', vars: { a: c.name, b: v.name, amount: paidSweetener, treaty: TREATY_NAMES.vassalage }, importance: 2 });
    notify(state, to, 'warn', `${c.name} made your realm its vassal.`, { key: 'notify.vassalMade', vars: { overlord: c.name } });
    return { ok: true, type, sweetener: paidSweetener };
  }
  const treaty = { id: 'T' + state.nextId.treaty++, type, a: from, b: to, since: dateKey(state.date), sinceDay: state.dayCount };
  if (paidSweetener > 0) treaty.sweetener = paidSweetener;
  state.diplomacy.treaties.push(treaty);
  const bigTreaty = type === 'alliance' || type === 'federation' || type === 'defensive_pact';
  setRelation(state, from, to, type === 'federation' ? 20 : bigTreaty ? 15 : type === 'royal_marriage' ? 12 : 6);
  setTrust(state, from, to, type === 'federation' ? 16 : bigTreaty ? 12 : 6);
  const a = getCountry(state, from), b = getCountry(state, to);
  if (paidSweetener > 0) addDiplomaticHistory(state, from, to, 'sweetener', `${a.name} paid ${paidSweetener} gold to ${b.name} to seal the ${TREATY_NAMES[type]}.`, { key: 'history.sweetenerPaid', vars: { a: a.name, b: b.name, amount: paidSweetener, treaty: TREATY_NAMES[type] }, importance: 2 });
  addDiplomaticHistory(state, from, to, 'treaty', `${a.name} and ${b.name} signed a ${TREATY_NAMES[type]}.`, { key: 'history.treatySigned', vars: { a: a.name, b: b.name, treaty: TREATY_NAMES[type] }, importance: type === 'federation' || type === 'strategic_partnership' ? 3 : 2, treaty: type });
  changeReputation(state, a, bigTreaty ? 2 : 1);
  if (type === 'federation') { a.prestige += 4; b.prestige += 4; }
  if (type === 'royal_marriage') {
    a.prestige += 2; b.prestige += 2;
    state.diplomacy.marriages = state.diplomacy.marriages || [];
    state.diplomacy.marriages.push({ a: from, b: to, day: state.dayCount });
    // A royal marriage can bind the houses closer in a later succession.
    if (!a.family) a.family = [];
    if (!b.family) b.family = [];
  }
  if (type === 'trade_agreement' || type === 'federation' || type === 'trade_company') ensureTradeAgreement(state, from, to);
  if (type === 'infrastructure_pact') { a.prestige += 2; b.prestige += 2; }
  if (type === 'trade_company') { a.prestige += 2; b.prestige += 2; setRelation(state, from, to, 6); setTrust(state, from, to, 5); addFavor(state, from, to, 2); addFavor(state, to, from, 2); }
  if (type === 'strategic_partnership') { a.prestige += 4; b.prestige += 4; setRelation(state, from, to, 12); setTrust(state, from, to, 10); addFavor(state, from, to, 3); addFavor(state, to, from, 3); }
  if (type === 'guarantee') { setRelation(state, from, to, 8); setTrust(state, from, to, 6); addFavor(state, to, from, 3); }
  if (isHumanSeat(state, to) && (type === 'infrastructure_pact' || type === 'trade_company')) notify(state, to, 'good', `${a.name} and your realm began joint works and trade.`, { key: 'notify.treatySigned', vars: { country: a.name, treaty: TREATY_NAMES[type] } });
  addHistory(state, { type: 'diplomacy', countryId: from, text: `${a.name} and ${b.name} signed a ${TREATY_NAMES[type]}.`, importance: type === 'federation' || type === 'strategic_partnership' ? 3 : 2, key: 'history.treatySigned', vars: { a: a.name, b: b.name, treaty: TREATY_NAMES[type] } });
  if (!silent) notify(state, to, 'info', `${a.name} signed a ${TREATY_NAMES[type]} with you.`, { key: 'notify.treatySigned', vars: { country: a.name, treaty: TREATY_NAMES[type] } });
  return { ok: true, treaty, sweetener: paidSweetener };
}
export function ensureTradeAgreement(state, a, b) {
  if (state.trade.agreements.some(ag => (ag.a === a && ag.b === b) || (ag.a === b && ag.b === a))) return;
  const seller = getCountry(state, a), buyer = getCountry(state, b);
  // Export the resource the seller has in greatest surplus relative to price.
  let best = 'cloth', bestScore = -1e9;
  for (const r of GS_RESOURCE_IDS) {
    const stock = (seller.resources[r] || 0) * marketPrice(state, r) + (r === 'food' ? 30 : 0);
    const need = (buyer.resources[r] === undefined) ? 0 : (r === 'food' ? 1.3 : 1);
    const score = stock / Math.max(20, (buyer.resources[r] || 0)) * need;
    if (score > bestScore) { bestScore = score; best = r; }
  }
  state.trade.agreements.push({ id: 'TR' + (state.nextId.trade++), a, b, resource: best, amount: 2, since: dateKey(state.date), treaty: true });
}
export function cancelTreaty(state, a, b, type) {
  const idx = state.diplomacy.treaties.findIndex(t => t.type === type && ((t.a === a && t.b === b) || (t.a === b && t.b === a)));
  if (idx < 0) return { ok: false, reason: 'Treaty not found.' };
  const tr = state.diplomacy.treaties[idx];
  state.diplomacy.treaties.splice(idx, 1);
  if (type === 'trade_agreement') {
    state.trade.agreements = state.trade.agreements.filter(ag => !((ag.a === tr.a && ag.b === tr.b) || (ag.a === tr.b && ag.b === tr.a)));
  }
  const severe = type === 'federation' || type === 'alliance' || type === 'defensive_pact' || type === 'strategic_partnership';
  if (TREATY_UPKEEP[type]) addHistory(state, { type: 'diplomacy', countryId: a, text: `${getCountry(state, a)?.name || a} ended its ${TREATY_NAMES[type]} with ${getCountry(state, b)?.name || b}.`, importance: 2, key: 'history.treatyEnded', vars: { a: getCountry(state, a)?.name || a, b: getCountry(state, b)?.name || b, treaty: TREATY_NAMES[type] } });
  setRelation(state, a, b, severe ? -20 : -12); setTrust(state, a, b, severe ? -22 : -15);
  changeReputation(state, getCountry(state, a), severe ? -6 : -3, 'broke a treaty');
  addMemory(state, a, b, 'broken_treaty', `${getCountry(state, a)?.name || a} broke its ${TREATY_NAMES[type]} with ${getCountry(state, b)?.name || b}.`, severe ? 16 : 10, severe ? 12 : 8);
  addDiplomaticHistory(state, a, b, 'broken_treaty', `${getCountry(state, a)?.name || a} broke its ${TREATY_NAMES[type]} with ${getCountry(state, b)?.name || b}.`, { key: 'history.treatyEnded', vars: { a: getCountry(state, a)?.name || a, b: getCountry(state, b)?.name || b, treaty: TREATY_NAMES[type] }, importance: 3, treaty: type });
  if (!TREATY_UPKEEP[type]) addHistory(state, { type: 'diplomacy', countryId: a, text: `${getCountry(state, a)?.name || a} cancelled its ${TREATY_NAMES[type]} with ${getCountry(state, b)?.name || b}.`, importance: 2, key: 'history.treatyEnded', vars: { a: getCountry(state, a)?.name || a, b: getCountry(state, b)?.name || b, treaty: TREATY_NAMES[type] } });
  return { ok: true };
}
export function improveRelations(state, from, to) {
  const a = getCountry(state, from), b = getCountry(state, to);
  if (!a || !b || from === to) return { ok: false, reason: 'Invalid realm.' };
  const cost = { gold: 25 };
  if (!canPayCost(a, cost)) return { ok: false, reason: 'Not enough gold.' };
  const rel = getRelation(state, from, to);
  if (rel >= 100) return { ok: false, reason: 'Relations are already at their best.' };
  payCost(state, a, cost);
  setRelation(state, from, to, 7 + Math.round((a.ruler?.dip || 4) / 2));
  setTrust(state, from, to, 2);
  changeReputation(state, a, 0.5);
  return { ok: true, relation: getRelation(state, from, to) };
}
export function sendGift(state, from, to) {
  const a = getCountry(state, from), b = getCountry(state, to);
  if (!a || !b || from === to) return { ok: false, reason: 'Invalid realm.' };
  if (a.treasury < 80) return { ok: false, reason: 'Not enough gold.' };
  a.treasury -= 80; b.treasury += 80;
  setRelation(state, from, to, 10); setTrust(state, from, to, 4);
  addFavor(state, from, to, 5);
  changeReputation(state, a, 1.5);
  addDiplomaticHistory(state, from, to, 'gift', `${a.name} sent a gift of 80 gold to ${b.name}.`, { key: 'history.giftSent', vars: { a: a.name, b: b.name }, importance: 1 });
  return { ok: true, favor: getFavor(state, from, to) };
}

// ------------------------------------------------------------------ 1.9.0 vassals and negotiated independence
export function demandVassalTribute(state, overlordId, vassalId, silent = false) {
  const o = getCountry(state, overlordId), v = getCountry(state, vassalId);
  if (!o || !v) return { ok: false, reason: 'Unknown realm.' };
  if (!isVassalOf(state, vassalId, overlordId)) return { ok: false, reason: 'That realm is not your vassal.' };
  if (state.dayCount - (o.lastTributeDemandDay || -999) < 180) return { ok: false, reason: 'Tribute was demanded too recently.' };
  const amount = Math.max(10, Math.min(140, Math.round(Math.max(20, (v.treasury || 0) * 0.2))));
  if ((v.treasury || 0) < amount) return { ok: false, reason: 'The vassal cannot pay tribute.' };
  v.treasury -= amount; o.treasury += amount;
  o.lastTributeDemandDay = state.dayCount;
  v.libertyDesire = clampNum((v.libertyDesire || 0) + 12, 0, 100);
  setRelation(state, overlordId, vassalId, -8); setTrust(state, overlordId, vassalId, -6);
  o.prestige += 1;
  addHistory(state, { type: 'diplomacy', countryId: overlordId, text: `${v.name} paid ${amount} gold in tribute to ${o.name}.`, importance: 2, key: 'history.vassalTribute', vars: { overlord: o.name, vassal: v.name, amount } });
  addDiplomaticHistory(state, overlordId, vassalId, 'tribute', `${v.name} paid ${amount} gold in tribute to ${o.name}.`, { key: 'history.vassalTribute', vars: { overlord: o.name, vassal: v.name, amount }, importance: 2 });
  if (isHumanSeat(state, overlordId) && !silent) notify(state, overlordId, 'info', `${v.name} paid ${amount} gold in tribute.`, { key: 'notify.tributeReceived', vars: { vassal: v.name, amount } });
  if (isHumanSeat(state, vassalId) && !silent) notify(state, vassalId, 'warn', `${o.name} demanded ${amount} gold in tribute.`, { key: 'notify.tributePaid', vars: { overlord: o.name, amount } });
  return { ok: true, amount, libertyDesire: v.libertyDesire };
}
export function grantVassalPrivileges(state, overlordId, vassalId, silent = false) {
  const o = getCountry(state, overlordId), v = getCountry(state, vassalId);
  if (!o || !v) return { ok: false, reason: 'Unknown realm.' };
  if (!isVassalOf(state, vassalId, overlordId)) return { ok: false, reason: 'That realm is not your vassal.' };
  if (state.dayCount - (o.lastPrivilegeGrantDay || -999) < 240) return { ok: false, reason: 'Privileges were granted too recently.' };
  const cost = { influence: 12 };
  if (!canPayCost(o, cost)) return { ok: false, reason: 'Not enough influence.' };
  payCost(state, o, cost);
  o.lastPrivilegeGrantDay = state.dayCount;
  v.libertyDesire = clampNum((v.libertyDesire || 0) - 16, 0, 100);
  v.stability = clampNum((v.stability || 55) + 2, 0, 100);
  setRelation(state, overlordId, vassalId, 10); setTrust(state, overlordId, vassalId, 8);
  addFavor(state, overlordId, vassalId, 2); changeReputation(state, o, 1);
  addHistory(state, { type: 'diplomacy', countryId: overlordId, text: `${o.name} confirmed the privileges of ${v.name}, easing its desire for liberty.`, importance: 2, key: 'history.vassalPrivileges', vars: { overlord: o.name, vassal: v.name } });
  addDiplomaticHistory(state, overlordId, vassalId, 'privileges', `${o.name} confirmed the privileges of ${v.name}.`, { key: 'history.vassalPrivileges', vars: { overlord: o.name, vassal: v.name }, importance: 2 });
  if (isHumanSeat(state, overlordId) && !silent) notify(state, overlordId, 'good', `${v.name} received privileges; its desire for liberty fell.`, { key: 'notify.vassalPrivileges', vars: { vassal: v.name } });
  if (isHumanSeat(state, vassalId) && !silent) notify(state, vassalId, 'good', `${o.name} confirmed your privileges.`, { key: 'notify.vassalPrivilegesWon', vars: { overlord: o.name } });
  return { ok: true, libertyDesire: v.libertyDesire, cost };
}
function finishIndependence(state, vassal, overlord, paid) {
  delete state.diplomacy.vassals[vassal.id];
  vassal.libertyDesire = 0; vassal.prestige += 3; overlord.prestige += 1;
  setRelation(state, vassal.id, overlord.id, 18); setTrust(state, vassal.id, overlord.id, 12);
  changeReputation(state, overlord, 2); changeReputation(state, vassal, 1);
  if (!state.diplomacy.treaties.some(t => t.type === 'non_aggression' && ((t.a === vassal.id && t.b === overlord.id) || (t.a === overlord.id && t.b === vassal.id)))) {
    state.diplomacy.treaties.push({ id: 'T' + state.nextId.treaty++, type: 'non_aggression', a: vassal.id, b: overlord.id, since: dateKey(state.date), sinceDay: state.dayCount });
  }
  addHistory(state, { type: 'diplomacy', countryId: vassal.id, text: `${vassal.name} became independent from ${overlord.name} by negotiation.`, importance: 3, key: 'history.independenceNegotiated', vars: { vassal: vassal.name, overlord: overlord.name, amount: paid } });
  addDiplomaticHistory(state, vassal.id, overlord.id, 'independence', `${vassal.name} became independent from ${overlord.name} by negotiation for ${paid} gold.`, { key: 'history.independenceNegotiated', vars: { vassal: vassal.name, overlord: overlord.name, amount: paid }, importance: 3 });
  if (isHumanSeat(state, overlord.id)) notify(state, overlord.id, 'info', `${vassal.name} is now independent after negotiation.`, { key: 'notify.independenceNegotiated', vars: { vassal: vassal.name, amount: paid } });
  if (isHumanSeat(state, vassal.id)) notify(state, vassal.id, 'good', `${overlord.name} recognised your independence.`, { key: 'notify.independenceWon', vars: { overlord: overlord.name } });
}
// Independence negotiation: a vassal buys its freedom, or an overlord offers it, without war.
export function negotiateIndependence(state, initiatorId, otherId, opts = {}) {
  const ini = getCountry(state, initiatorId), other = getCountry(state, otherId);
  if (!ini || !other || initiatorId === otherId) return { ok: false, reason: 'Invalid realm.' };
  const iniIsVassal = isVassalOf(state, initiatorId, otherId);
  const otherIsVassal = isVassalOf(state, otherId, initiatorId);
  if (!iniIsVassal && !otherIsVassal) return { ok: false, reason: 'One realm must be the vassal of the other.' };
  const vassal = iniIsVassal ? ini : other;
  const overlord = iniIsVassal ? other : ini;
  const vassalAsks = iniIsVassal;
  const offerGold = Math.max(0, Math.min(400, Math.round(Number(opts.gold) || 0)));
  const price = clampNum(Math.round((vassal.treasury || 0) * 0.3), 60, 220);
  const ovWilling = (overlord.warExhaustion || 0) >= 25 || (overlord.stability || 55) < 46 || areAtWarAny(state, overlord.id) || (vassal.libertyDesire || 0) >= 55 || militaryStrength(state, vassal.id) > militaryStrength(state, overlord.id) * 0.55;
  if (vassalAsks) {
    const pay = offerGold > 0 ? offerGold : price;
    const canPay = (vassal.treasury || 0) >= pay;
    const accept = canPay && (ovWilling || pay >= price * 1.35) && getRelation(state, vassal.id, overlord.id) > -35;
    if (accept) {
      vassal.treasury -= pay; overlord.treasury += pay;
      finishIndependence(state, vassal, overlord, pay);
    } else {
      vassal.libertyDesire = clampNum((vassal.libertyDesire || 0) + 6, 0, 100);
      setRelation(state, vassal.id, overlord.id, -4);
    }
    return { ok: true, accepted: accept, vassalAsks, price: pay, libertyDesire: vassal.libertyDesire, reason: accept ? 'Independence granted.' : (vassal.treasury < pay ? 'The vassal cannot pay the price.' : 'The overlord refuses to release the realm.') };
  }
  // Overlord offers freedom: the vassal accepts if it desires liberty or the terms are generous.
  const pay = offerGold > 0 ? Math.min(offerGold, price) : price;
  const canPay = (vassal.treasury || 0) >= pay;
  const accept = (vassal.libertyDesire || 0) >= 25 || getRelation(state, vassal.id, overlord.id) >= 35 || offerGold >= price * 1.2;
  if (accept) {
    if (canPay && pay > 0) { vassal.treasury -= pay; overlord.treasury += pay; }
    finishIndependence(state, vassal, overlord, canPay ? pay : 0);
  } else setRelation(state, vassal.id, overlord.id, -2);
  return { ok: true, accepted: accept, vassalAsks, price: pay, libertyDesire: vassal.libertyDesire, reason: accept ? 'The vassal accepted independence.' : 'The vassal prefers to remain under your protection.' };
}

// ------------------------------------------------------------------ territorial negotiations and diplomatic pressure
export function provinceSalePrice(state, sellerId, buyerId, pid) {
  const p = state.provinces[pid]; const seller = getCountry(state, sellerId);
  if (!p || !seller) return 0;
  const rel = getRelation(state, sellerId, buyerId), trust = state.diplomacy.trust[pairKey(sellerId, buyerId)] || 50;
  let price = 140 + p.population / 2500 + (p.economy || 0) * 110 + (p.industry || 0) * 25 + (p.strategicValue || 0) * 28 + (p.infrastructure || 1) * 25 + (p.development || 1) * 35;
  for (const lv of Object.values(p.buildings || {})) price += (lv || 0) * 18;
  if (['iron', 'luxury', 'horses', 'salt'].includes(p.resource)) price *= 1.1;
  price *= 1.15 - rel * 0.003 - (trust - 50) * 0.001;
  if (hasTreaty(state, 'alliance', sellerId, buyerId) || hasTreaty(state, 'federation', sellerId, buyerId)) price *= 0.88;
  if (seller.treasury < 0) price *= 0.85;
  return Math.max(60, Math.round(price));
}
export function canSellProvince(state, sellerId, buyerId, pid) {
  const p = state.provinces[pid], seller = getCountry(state, sellerId), buyer = getCountry(state, buyerId);
  if (!p || !seller || !buyer) return { ok: false, reason: 'Unknown realm or province.' };
  if (sellerId === buyerId) return { ok: false, reason: 'Choose another realm.' };
  if (p.owner !== sellerId || p.controller !== sellerId) return { ok: false, reason: 'That province is not held by the other realm.' };
  if (p.capital || seller.capital === pid) return { ok: false, reason: 'A capital province is never sold.' };
  if (countryProvinces(state, sellerId).length <= 1) return { ok: false, reason: 'A realm will not sell its last province.' };
  if (areAtWar(state, sellerId, buyerId)) return { ok: false, reason: 'You cannot buy land from a realm at war with you.' };
  return { ok: true };
}
export function evaluateProvincePurchase(state, buyerId, sellerId, pid) {
  const valid = canSellProvince(state, sellerId, buyerId, pid);
  if (!valid.ok) return { accept: false, reason: valid.reason, price: 0 };
  const buyer = getCountry(state, buyerId), seller = getCountry(state, sellerId);
  const price = provinceSalePrice(state, sellerId, buyerId, pid);
  const rel = getRelation(state, sellerId, buyerId), trust = state.diplomacy.trust[pairKey(sellerId, buyerId)] || 50;
  const sellerAtWar = areAtWarAny(state, sellerId);
  let score = rel * 0.9 + (trust - 50) * 0.8 + (getReputation(buyer) - 50) * 0.6 + favorBonus(state, buyer, sellerId) * 2;
  if (sellerAtWar) score += 14;
  if (seller.treasury < 50) score += 16; else if (seller.treasury < 0) score += 10;
  const phase = seller.cycle?.phase;
  if (phase === 'Recession') score += 8; else if (phase === 'Depression') score += 16;
  if (buyer.treasury < price) return { accept: false, reason: 'Your treasury cannot pay the asking price.', price, score };
  if (areRivals(state, buyerId, sellerId)) { score -= 35; if (rel < 40) return { accept: false, reason: 'They will not sell land to a rival.', price, score }; }
  if (memoryPenalty(state, buyerId, sellerId) > 0) score -= 12;
  const accept = score >= 30 && rel >= 10;
  return { accept, price, score: Math.round(score * 10) / 10, reason: accept ? 'Accepted.' : 'They refuse to part with the province.' };
}
export function applyProvinceSale(state, buyerId, sellerId, pid, price) {
  const valid = canSellProvince(state, sellerId, buyerId, pid);
  if (!valid.ok) return { ok: false, reason: valid.reason };
  const buyer = getCountry(state, buyerId), seller = getCountry(state, sellerId), p = state.provinces[pid];
  const ask = Math.max(1, Math.round(price || provinceSalePrice(state, sellerId, buyerId, pid)));
  if (buyer.treasury < ask) return { ok: false, reason: 'Not enough gold.' };
  buyer.treasury -= ask; seller.treasury += ask;
  p.owner = buyerId; p.controller = buyerId; p.occupiedSince = null; p.controlSince = state.dayCount;
  addProvinceHistory(state, p, 'ownership', `${p.name} was sold by ${seller.name} to ${buyer.name} for ${ask} gold.`, { key: 'province.sold', vars: { province: p.name, seller: seller.name, buyer: buyer.name, price: ask } });
  setRelation(state, sellerId, buyerId, 8); setTrust(state, sellerId, buyerId, 5);
  changeReputation(state, seller, 1); changeReputation(state, buyer, 0.5);
  addFavor(state, buyerId, sellerId, 2);
  addHistory(state, { type: 'diplomacy', countryId: buyerId, text: `${buyer.name} bought ${p.name} from ${seller.name} for ${ask} gold.`, importance: 3, key: 'history.bought', vars: { buyer: buyer.name, province: p.name, seller: seller.name, price: ask } });
  addHistory(state, { type: 'diplomacy', countryId: sellerId, text: `${seller.name} sold ${p.name} to ${buyer.name} for ${ask} gold.`, importance: 2, key: 'history.sold', vars: { seller: seller.name, province: p.name, buyer: buyer.name, price: ask } });
  if (isHumanSeat(state, buyerId)) notify(state, buyerId, 'good', `${p.name} joined your realm for ${ask} gold.`, { key: 'notify.bought', vars: { province: p.name, price: ask } });
  if (isHumanSeat(state, sellerId)) notify(state, sellerId, 'info', `${p.name} was sold to ${buyer.name} for ${ask} gold.`, { key: 'notify.sold', vars: { province: p.name, buyer: buyer.name, price: ask } });
  return { ok: true, accepted: true, price: ask, provinceId: pid, provinceName: p.name };
}
export function offerProvincePurchase(state, buyerId, sellerId, pid) {
  const ev = evaluateProvincePurchase(state, buyerId, sellerId, pid);
  if (!ev.accept) return { ok: true, accepted: false, reason: ev.reason, price: ev.price, evaluation: ev };
  const res = applyProvinceSale(state, buyerId, sellerId, pid, ev.price);
  return { ...res, evaluation: ev };
}
// ------------------------------------------------------------------ province swaps
export function provinceSwapValue(state, pid) {
  const p = state.provinces[pid];
  if (!p) return 0;
  let v = 180 + p.population / 2500 + (p.economy || 0) * 110 + (p.industry || 0) * 25 + (p.strategicValue || 0) * 28 + (p.infrastructure || 1) * 25 + (p.development || 1) * 35;
  for (const lv of Object.values(p.buildings || {})) v += (lv || 0) * 18;
  if (['iron', 'luxury', 'horses', 'salt'].includes(p.resource)) v *= 1.1;
  return Math.round(v);
}
function canGiveProvince(state, cid, pid) {
  const p = state.provinces[pid], c = getCountry(state, cid);
  if (!p || !c) return { ok: false, reason: 'Unknown realm or province.' };
  if (p.owner !== cid || p.controller !== cid) return { ok: false, reason: 'That province is not held by your realm.' };
  if (p.capital || c.capital === pid) return { ok: false, reason: 'A capital province is never exchanged.' };
  if (countryProvinces(state, cid).length <= 1) return { ok: false, reason: 'A realm will not give away its last province.' };
  return { ok: true };
}
function adjacentToRealm(state, pid, cid) {
  const p = state.provinces[pid];
  const geo = state.world?.provinces?.find(g => g.id === pid);
  if (!p || !geo) return false;
  for (const ni of geo.neighbors || []) {
    const g2 = state.world.provinces[ni];
    const q = g2 ? state.provinces[g2.id] : null;
    if (q && q.owner === cid && q.controller === cid) return true;
  }
  return false;
}
export function evaluateProvinceSwap(state, aId, bId, pidA, pidB) {
  const a = getCountry(state, aId), b = getCountry(state, bId);
  if (!a || !b || aId === bId) return { accept: false, reason: 'Choose another realm.' };
  if (areAtWar(state, aId, bId)) return { accept: false, reason: 'You cannot exchange land with a realm at war with you.' };
  if (!pidA || !pidB || pidA === pidB) return { accept: false, reason: 'Choose one province on each side.' };
  const va = canGiveProvince(state, aId, pidA); if (!va.ok) return { accept: false, reason: va.reason };
  const vb = canGiveProvince(state, bId, pidB); if (!vb.ok) return { accept: false, reason: vb.reason };
  if (!adjacentToRealm(state, pidA, bId) || !adjacentToRealm(state, pidB, aId)) return { accept: false, reason: 'Both exchanged provinces must lie on the common border.' };
  const valueA = provinceSwapValue(state, pidA), valueB = provinceSwapValue(state, pidB);
  const diff = valueA - valueB, total = Math.max(1, valueA + valueB);
  if (Math.abs(diff) / total > 0.4) return { accept: false, reason: 'The two provinces are too unequal in value to exchange.', valueA, valueB };
  const compensation = Math.round(Math.abs(diff) * 0.55 / 10) * 10;
  const payerId = diff > 0 ? bId : aId;
  const receiverId = diff > 0 ? aId : bId;
  const payer = getCountry(state, payerId);
  if (compensation > 0 && payer.treasury < compensation) return { accept: false, reason: 'The realm that would pay the balance lacks the gold.', valueA, valueB, compensation };
  const rel = getRelation(state, aId, bId), trust = state.diplomacy.trust[pairKey(aId, bId)] || 50;
  let score = rel * 0.8 + (trust - 50) * 0.8 + (getReputation(a) - 50) * 0.4 + favorBonus(state, aId, bId) * 2 - memoryPenalty(state, aId, bId);
  if (['expansionist', 'opportunistic'].includes(b.personality) && diff < 0) score += 8;
  if (['economic', 'naval', 'diplomatic'].includes(b.personality) && compensation > 0 && payerId === aId) score += 4;
  if (areRivals(state, aId, bId)) score -= 50;
  const accept = rel >= 18 && trust >= 42 && score >= 10 && !areRivals(state, aId, bId);
  return { accept, score: Math.round(score * 10) / 10, valueA, valueB, compensation, payerId, receiverId, reason: accept ? 'Accepted.' : 'They decline the exchange.' };
}
export function proposeProvinceSwap(state, aId, bId, pidA, pidB) {
  const ev = evaluateProvinceSwap(state, aId, bId, pidA, pidB);
  if (!ev.accept) return { ok: true, accepted: false, reason: ev.reason, evaluation: ev };
  const a = getCountry(state, aId), b = getCountry(state, bId), pA = state.provinces[pidA], pB = state.provinces[pidB];
  pA.owner = bId; pA.controller = bId; pA.occupiedSince = null; pA.controlSince = state.dayCount;
  pB.owner = aId; pB.controller = aId; pB.occupiedSince = null; pB.controlSince = state.dayCount;
  if (ev.compensation > 0) {
    const payer = getCountry(state, ev.payerId), receiver = getCountry(state, ev.receiverId);
    payer.treasury -= ev.compensation; receiver.treasury += ev.compensation;
  }
  setRelation(state, aId, bId, 8); setTrust(state, aId, bId, 5);
  changeReputation(state, a, 1); changeReputation(state, b, 1);
  addFavor(state, aId, bId, 1); addFavor(state, bId, aId, 1);
  addProvinceHistory(state, pA, 'ownership', `${pA.name} was exchanged with ${b.name} for ${pB.name}.`, { key: 'province.swapGiven', vars: { province: pA.name, other: b.name, otherProvince: pB.name } });
  addProvinceHistory(state, pB, 'ownership', `${pB.name} was exchanged with ${a.name} for ${pA.name}.`, { key: 'province.swapGiven', vars: { province: pB.name, other: a.name, otherProvince: pA.name } });
  addHistory(state, { type: 'diplomacy', countryId: aId, text: `${a.name} and ${b.name} exchanged ${pA.name} and ${pB.name}.`, importance: 3, key: 'history.provinceSwap', vars: { a: a.name, b: b.name, aProvince: pA.name, bProvince: pB.name } });
  for (const seatId of [aId, bId]) if (isHumanSeat(state, seatId)) notify(state, seatId, 'good', `Province exchange agreed: ${pA.name} for ${pB.name}.`, { key: 'notify.provinceSwap', vars: { aProvince: pA.name, bProvince: pB.name } });
  return { ok: true, accepted: true, evaluation: ev, compensation: ev.compensation };
}

// ------------------------------------------------------------------ economic aid
export function sendAid(state, fromId, toId, amount = 60, silent = false) {
  const from = getCountry(state, fromId), to = getCountry(state, toId);
  if (!from || !to || fromId === toId) return { ok: false, reason: 'Invalid realm.' };
  if (areAtWar(state, fromId, toId)) return { ok: false, reason: 'You cannot send aid to a realm at war with you.' };
  amount = Math.max(20, Math.min(300, Math.round(Number(amount) || 60)));
  if (!canPayCost(from, { gold: amount })) return { ok: false, reason: 'Not enough gold.' };
  const inNeed = to.treasury < 0 || (to.warExhaustion || 0) > 30 || ['Recession', 'Depression'].includes(to.cycle?.phase) || areAtWarAny(state, to.id);
  payCost(state, from, { gold: amount });
  to.treasury += amount;
  const relGain = Math.min(14, 5 + amount / 14) * (inNeed ? 1.2 : 1);
  setRelation(state, fromId, toId, relGain);
  setTrust(state, fromId, toId, Math.min(8, 2 + amount / 40));
  addFavor(state, fromId, toId, Math.max(1, Math.round(amount / 45)));
  changeReputation(state, from, inNeed ? 2.5 : 1.2);
  if (inNeed) { to.stability = clampNum(to.stability + 1, 0, 100); to.warExhaustion = clampNum((to.warExhaustion || 0) - 1.5, 0, 100); }
  addHistory(state, { type: 'diplomacy', countryId: fromId, text: `${from.name} sent ${amount} gold in aid to ${to.name}.`, importance: 2, key: 'history.aidSent', vars: { from: from.name, to: to.name, amount } });
  addDiplomaticHistory(state, fromId, toId, 'aid', `${from.name} sent ${amount} gold in aid to ${to.name}.`, { key: 'history.aidSent', vars: { from: from.name, to: to.name, amount }, importance: 2 });
  if (!silent) {
    if (isHumanSeat(state, fromId)) notify(state, fromId, 'good', `You sent ${amount} gold to ${to.name}.`, { key: 'notify.aidSent', vars: { country: to.name, amount } });
    if (isHumanSeat(state, toId)) notify(state, toId, 'good', `${from.name} sent ${amount} gold in aid.`, { key: 'notify.aidReceived', vars: { country: from.name, amount } });
  }
  return { ok: true, accepted: true, amount, relation: getRelation(state, fromId, toId) };
}

// ------------------------------------------------------------------ loans and credit
export function loanRate(state, borrowerId) {
  const b = getCountry(state, borrowerId);
  if (!b) return 0.05;
  let rate = 0.05;
  if (b.treasury < 0) rate += 0.03;
  if (areAtWarAny(state, borrowerId)) rate += 0.02;
  if (['Recession', 'Depression'].includes(b.cycle?.phase)) rate += 0.015;
  if (getReputation(b) < 40) rate += 0.02;
  return Math.round(Math.min(0.14, Math.max(0.04, rate)) * 200) / 200;
}
export function maxLoanAmount(state, borrowerId) {
  const b = getCountry(state, borrowerId);
  if (!b) return 50;
  const income = Math.max(25, (b.economy?.lastMonth?.totalIncome || b.income || 40));
  const cap = Math.max(80, Math.min(500, Math.round(income * 10 / 10) * 10));
  return Math.min(500, cap);
}
export function activeLoansFor(state, cid) {
  return (state.diplomacy.loans || []).filter(l => l.status === 'active' && (l.lender === cid || l.borrower === cid));
}
export function evaluateLoan(state, lenderId, borrowerId, amount = 100, months = 60) {
  const lender = getCountry(state, lenderId), borrower = getCountry(state, borrowerId);
  if (!lender || !borrower || lenderId === borrowerId) return { accept: false, reason: 'Invalid realm.' };
  if (areAtWar(state, lenderId, borrowerId)) return { accept: false, reason: 'No loans between enemies.' };
  amount = Math.max(20, Math.min(500, Math.round(Number(amount) || 100)));
  months = Math.max(12, Math.min(180, Math.round(Number(months) || 60)));
  const rate = loanRate(state, borrowerId);
  const income = Math.max(25, (borrower.economy?.lastMonth?.totalIncome || borrower.income || 40));
  const activeDebt = activeLoansFor(state, borrowerId).filter(l => l.borrower === borrowerId).reduce((n, l) => n + l.balance, 0) + Math.max(0, -borrower.treasury);
  const debtCap = Math.max(200, income * 10);
  const rel = getRelation(state, lenderId, borrowerId), trust = state.diplomacy.trust[pairKey(lenderId, borrowerId)] || 50;
  const allied = hasTreaty(state, 'alliance', lenderId, borrowerId) || hasTreaty(state, 'defensive_pact', lenderId, borrowerId) || hasTreaty(state, 'strategic_partnership', lenderId, borrowerId);
  const inNeed = borrower.treasury < 0 || borrower.treasury < 60 || areAtWarAny(state, borrowerId) || ['Recession', 'Depression'].includes(borrower.cycle?.phase);
  const scoreB = rel * 0.5 + (trust - 50) * 0.5 + (borrower.treasury < 0 ? 28 : borrower.treasury < 80 ? 16 : (borrower.economy?.lastMonth?.balance || 0) < 0 ? 10 : 0) + (areAtWarAny(state, borrowerId) ? 8 : 0) + (['opportunistic', 'economic', 'expansionist', 'militaristic'].includes(borrower.personality) ? 6 : 0) - (borrower.personality === 'isolationist' ? 10 : 0) - Math.max(0, activeDebt + amount - debtCap) * 0.08 + (allied ? 10 : 0) + (favorBonus(state, lenderId, borrowerId) >= 6 ? 5 : 0);
  const acceptB = (scoreB >= 12 && rel >= 0 && (activeDebt + amount <= debtCap * 1.8 || rel >= 35 || allied)) || (scoreB >= 24 && rel >= -5 && activeDebt + amount <= debtCap * 2.2);
  const reserve = lender.treasury - amount;
  const risky = borrower.treasury < 0 || (borrower.economy?.lastMonth?.balance || 0) < -10 || areAtWarAny(state, borrowerId);
  const scoreL = rel * 0.4 + (trust - 50) * 0.5 + (rate >= 0.07 ? 12 : rate >= 0.06 ? 6 : 2) + (['economic', 'naval', 'diplomatic', 'opportunistic'].includes(lender.personality) ? 10 : 0) - (lender.personality === 'isolationist' ? 15 : 0) - Math.min(25, Math.max(0, activeDebt + amount - debtCap) * 0.08) - (risky ? 10 : 0) + (allied ? 8 : 0) + (reserve > 120 ? 8 : 0) + favorBonus(state, lenderId, borrowerId) * 0.5;
  const acceptL = reserve >= 30 && scoreL >= 8 && rel >= 0 && trust >= 35 && (!risky || rel >= 28 || allied || trust >= 58);
  const accept = acceptB && acceptL;
  const monthlyPayment = Math.round((amount / months + amount * rate / 12) * 100) / 100;
  return { accept, acceptB, acceptL, scoreB: Math.round(scoreB * 10) / 10, scoreL: Math.round(scoreL * 10) / 10, rate, monthlyPayment, activeDebt: Math.round(activeDebt), debtCap: Math.round(debtCap), amount, months, reason: accept ? 'Accepted.' : (!acceptB ? 'The borrower refuses the loan terms.' : 'The lender refuses to risk its gold.') };
}
export function proposeLoan(state, lenderId, borrowerId, amount = 100, months = 60, silent = false) {
  const lender = getCountry(state, lenderId), borrower = getCountry(state, borrowerId);
  if (!lender || !borrower || lenderId === borrowerId) return { ok: false, reason: 'Invalid realm.' };
  const ev = evaluateLoan(state, lenderId, borrowerId, amount, months);
  if (!ev.accept) return { ok: true, accepted: false, reason: ev.reason, evaluation: ev };
  const lenderIsPlayer = isHumanSeat(state, lenderId), borrowerIsPlayer = isHumanSeat(state, borrowerId);
  if (!lenderIsPlayer && !ev.acceptL) return { ok: true, accepted: false, reason: 'The lender refuses to risk its gold.', evaluation: ev };
  if (!borrowerIsPlayer && !ev.acceptB) return { ok: true, accepted: false, reason: 'The borrower refuses the loan terms.', evaluation: ev };
  if (!canPayCost(lender, { gold: ev.amount })) return { ok: false, reason: 'Not enough gold.' };
  lender.treasury -= ev.amount; borrower.treasury += ev.amount;
  const loan = { id: 'L' + (state.nextId.loan = (state.nextId.loan || 0) + 1), lender: lenderId, borrower: borrowerId, principal: ev.amount, balance: ev.amount, rate: ev.rate, monthsLeft: ev.months, monthsTotal: ev.months, monthlyPayment: ev.monthlyPayment, startedDay: state.dayCount, status: 'active', missed: 0, totalPaid: 0 };
  state.diplomacy.loans = state.diplomacy.loans || [];
  state.diplomacy.loans.push(loan);
  if (state.diplomacy.loans.length > 60) state.diplomacy.loans.splice(0, state.diplomacy.loans.length - 60);
  setRelation(state, lenderId, borrowerId, 6); setTrust(state, lenderId, borrowerId, 4);
  addFavor(state, lenderId, borrowerId, 3);
  changeReputation(state, lender, 1.5);
  addHistory(state, { type: 'diplomacy', countryId: lenderId, text: `${lender.name} lent ${ev.amount} gold to ${borrower.name}.`, importance: 2, key: 'history.loanGiven', vars: { lender: lender.name, borrower: borrower.name, amount: ev.amount } });
  if (!silent) {
    if (lenderIsPlayer) notify(state, lenderId, 'good', `Loan agreed: ${ev.amount} gold to ${borrower.name}.`, { key: 'notify.loanGiven', vars: { country: borrower.name, amount: ev.amount } });
    if (borrowerIsPlayer) notify(state, borrowerId, 'good', `Loan received: ${ev.amount} gold from ${lender.name}.`, { key: 'notify.loanReceived', vars: { country: lender.name, amount: ev.amount } });
  }
  return { ok: true, accepted: true, loan, evaluation: ev };
}
export function repayLoan(state, borrowerId, loanId) {
  const loan = (state.diplomacy.loans || []).find(l => l.id === loanId && l.borrower === borrowerId && l.status === 'active');
  if (!loan) return { ok: false, reason: 'Loan not found.' };
  const borrower = getCountry(state, borrowerId), lender = getCountry(state, loan.lender);
  if (!borrower || !lender) return { ok: false, reason: 'Unknown realm.' };
  const due = Math.round(loan.balance * 100) / 100;
  if (borrower.treasury < due) return { ok: false, reason: 'Not enough gold to repay the loan.' };
  borrower.treasury -= due; lender.treasury += due;
  loan.totalPaid = (loan.totalPaid || 0) + due; loan.balance = 0; loan.monthsLeft = 0; loan.status = 'repaid'; loan.repaidDay = state.dayCount;
  setRelation(state, borrowerId, loan.lender, 3); setTrust(state, borrowerId, loan.lender, 3);
  addHistory(state, { type: 'diplomacy', countryId: borrowerId, text: `${borrower.name} repaid its loan to ${lender.name}.`, importance: 1, key: 'history.loanRepaid', vars: { borrower: borrower.name, lender: lender.name } });
  if (isHumanSeat(state, borrowerId)) notify(state, borrowerId, 'good', `Loan repaid to ${lender.name}.`, { key: 'notify.loanRepaid', vars: { country: lender.name } });
  if (isHumanSeat(state, loan.lender)) notify(state, loan.lender, 'good', `${borrower.name} repaid its loan ahead of time.`, { key: 'notify.loanRepaidBy', vars: { country: borrower.name } });
  return { ok: true, loan };
}
export function processLoans(state) {
  for (const loan of state.diplomacy.loans || []) {
    if (loan.status !== 'active') continue;
    const lender = state.countries[loan.lender], borrower = state.countries[loan.borrower];
    if (!lender || !borrower || borrower.defeated) {
      loan.status = 'defaulted'; loan.defaultedDay = state.dayCount; loan.balance = 0;
      if (lender) { changeReputation(state, borrower, -4, 'defaulted on a loan'); addHistory(state, { type: 'economy', countryId: loan.lender, text: `${borrower?.name || loan.borrower} defaulted on a loan from ${lender.name}.`, importance: 3, key: 'history.loanDefault', vars: { borrower: borrower?.name || loan.borrower, lender: lender.name } }); if (isHumanSeat(state, loan.lender)) notify(state, loan.lender, 'warn', `${borrower?.name || loan.borrower} defaulted on its loan.`, { key: 'notify.loanDefault', vars: { country: borrower?.name || loan.borrower } }); }
      continue;
    }
    const interest = loan.balance * (loan.rate || 0.05) / 12;
    const due = loan.monthsLeft <= 1 ? loan.balance + interest : loan.balance / loan.monthsLeft + interest;
    if (borrower.treasury >= due) {
      borrower.treasury -= due; lender.treasury += due;
      loan.totalPaid = (loan.totalPaid || 0) + due;
      loan.balance = Math.max(0, loan.balance + interest - due);
      loan.monthsLeft = Math.max(0, loan.monthsLeft - 1);
      if (loan.balance <= 0.01 || loan.monthsLeft <= 0) { loan.balance = 0; loan.status = 'repaid'; loan.repaidDay = state.dayCount; setRelation(state, loan.borrower, loan.lender, 2); setTrust(state, loan.borrower, loan.lender, 2); addHistory(state, { type: 'economy', countryId: loan.borrower, text: `${borrower.name} repaid its loan from ${lender.name}.`, importance: 1, key: 'history.loanFinished', vars: { borrower: borrower.name, lender: lender.name } }); for (const seatId of [loan.lender, loan.borrower]) if (isHumanSeat(state, seatId)) notify(state, seatId, 'good', `A loan between ${lender.name} and ${borrower.name} was repaid in full.`, { key: 'notify.loanFinished', vars: { lender: lender.name, borrower: borrower.name } }); }
    } else {
      // Missed payment: partial payment is handed over, interest is added to the balance and trust falls.
      const partial = Math.max(0, borrower.treasury);
      borrower.treasury -= partial; lender.treasury += partial; loan.totalPaid = (loan.totalPaid || 0) + partial;
      loan.balance = loan.balance + interest - partial;
      loan.missed = (loan.missed || 0) + 1;
      setRelation(state, loan.borrower, loan.lender, -4); setTrust(state, loan.borrower, loan.lender, -5);
      changeReputation(state, borrower, -2, 'missed a loan payment');
      if (loan.missed >= 2 || loan.balance > loan.principal * 2.5) {
        loan.status = 'defaulted'; loan.defaultedDay = state.dayCount; loan.balance = 0;
        setRelation(state, loan.borrower, loan.lender, -15); setTrust(state, loan.borrower, loan.lender, -15);
        changeReputation(state, borrower, -5, 'defaulted on a loan');
        addMemory(state, loan.borrower, loan.lender, 'broken_treaty', `${borrower.name} defaulted on a loan from ${lender.name}.`, 10, 8);
        addHistory(state, { type: 'economy', countryId: loan.borrower, text: `${borrower.name} defaulted on its loan from ${lender.name}.`, importance: 3, key: 'history.loanDefault', vars: { borrower: borrower.name, lender: lender.name } });
        if (isHumanSeat(state, loan.lender)) notify(state, loan.lender, 'warn', `${borrower.name} defaulted on its loan.`, { key: 'notify.loanDefault', vars: { country: borrower.name } });
        if (isHumanSeat(state, loan.borrower)) notify(state, loan.borrower, 'warn', `Your realm defaulted on a loan from ${lender.name}; credit is damaged.`, { key: 'notify.loanDefaultedSelf', vars: { country: lender.name } });
      } else {
        addHistory(state, { type: 'economy', countryId: loan.borrower, text: `${borrower.name} missed a loan payment to ${lender.name}.`, importance: 2, key: 'history.loanMissed', vars: { borrower: borrower.name, lender: lender.name } });
        if (isHumanSeat(state, loan.borrower)) notify(state, loan.borrower, 'warn', `Missed loan payment to ${lender.name}.`, { key: 'notify.loanMissed', vars: { country: lender.name } });
      }
    }
  }
}

// ------------------------------------------------------------------ international conferences and mediation
export function hostConference(state, hostId, topic = 'peace', silent = false) {
  const host = getCountry(state, hostId);
  if (!host) return { ok: false, reason: 'Unknown realm.' };
  if (!['peace', 'trade'].includes(topic)) return { ok: false, reason: 'Unknown conference topic.' };
  if (areAtWarAny(state, hostId)) return { ok: false, reason: 'A realm at war cannot host a conference.' };
  const cost = { gold: 130, influence: 15 };
  if (!canPayCost(host, cost)) return { ok: false, reason: 'Not enough gold or influence.' };
  const others = Object.values(state.countries).filter(o => o.id !== hostId && !o.defeated && !areAtWar(state, hostId, o.id));
  const participants = others.filter(o => o.personality !== 'isolationist' || getRelation(state, hostId, o.id) >= 35 || favorBonus(state, hostId, o.id) >= 6);
  if (participants.length < 2) return { ok: false, reason: 'At least two other courts must be willing to attend.' };
  payCost(state, host, cost);
  const mods = topic === 'peace' ? { diploMult: 0.06, prestigePerTurn: 0.1, stability: 0.5 } : { tradeMult: 0.04, buildSpeed: 0.02, taxMult: 0.01 };
  host.modifiers = host.modifiers || [];
  host.modifiers.push({ label: 'conference_' + topic, mods, expiresDay: state.dayCount + 730 });
  const warSidePairs = new Set();
  for (const o of participants) {
    setRelation(state, hostId, o.id, 7); setTrust(state, hostId, o.id, 4);
    changeReputation(state, host, 0.8);
    if (topic === 'peace') o.warExhaustion = clampNum((o.warExhaustion || 0) - 3, 0, 100);
    if (topic === 'trade') { o.modifiers = o.modifiers || []; o.modifiers.push({ label: 'conference_trade', mods: { tradeMult: 0.02 }, expiresDay: state.dayCount + 730 }); }
  }
  for (let i = 0; i < participants.length; i++) for (let j = i + 1; j < participants.length; j++) {
    setRelation(state, participants[i].id, participants[j].id, 2);
  }
  if (topic === 'peace') {
    for (const war of state.wars.filter(w => !w.ended)) {
      if (war.attackers.includes(hostId) || war.defenders.includes(hostId)) continue;
      const sideA = war.attackers.filter(id => participants.some(o => o.id === id));
      const sideD = war.defenders.filter(id => participants.some(o => o.id === id));
      if (!sideA.length || !sideD.length) continue;
      for (const aId of sideA) for (const dId of sideD) { setRelation(state, aId, dId, 5); setTrust(state, aId, dId, 4); warSidePairs.add(war.id); }
      for (const cid of [...war.attackers, ...war.defenders]) { const c = getCountry(state, cid); if (c) c.warExhaustion = clampNum((c.warExhaustion || 0) - 4, 0, 100); }
    }
    state.diplomacy.conferenceUntil = state.dayCount + 365;
  } else {
    state.diplomacy.conferenceUntil = Math.max(state.diplomacy.conferenceUntil || 0, state.dayCount + 180);
  }
  const conf = { id: 'CF' + (state.nextId.conference = (state.nextId.conference || 0) + 1), host: hostId, topic, day: state.dayCount, participants: participants.map(o => o.id) };
  state.diplomacy.conferences = state.diplomacy.conferences || [];
  state.diplomacy.conferences.push(conf);
  if (state.diplomacy.conferences.length > 25) state.diplomacy.conferences.splice(0, state.diplomacy.conferences.length - 25);
  host.prestige += topic === 'peace' ? 4 : 3; host.legitimacy = clampNum(host.legitimacy + 2, 0, 100);
  changeReputation(state, host, 2, 'hosted a conference');
  addHistory(state, { type: 'diplomacy', countryId: hostId, text: `${host.name} hosted an international conference on ${topic === 'peace' ? 'peace' : 'trade'}.`, importance: 3, key: topic === 'peace' ? 'history.conferencePeace' : 'history.conferenceTrade', vars: { host: host.name, n: participants.length } });
  if (!silent && isHumanSeat(state, hostId)) notify(state, hostId, 'good', participants.length >= 3 ? 'The conference was well attended.' : 'The conference brought the courts to the table.', { key: 'notify.conferenceHeld', vars: { topic: topic === 'peace' ? 'peace' : 'trade', n: participants.length } });
  return { ok: true, accepted: true, conference: conf, participants: conf.participants.length, cost };
}
function mediationSideWilling(state, war, cid, mediatorId) {
  const c = getCountry(state, cid); if (!c) return { accept: false, score: 0 };
  const exh = c.warExhaustion || 0;
  const margin = accSideMargin(state, war, cid);
  const days = state.dayCount - war.startDay;
  let score = exh * 0.9 + Math.min(35, days / 30) - Math.max(0, margin - 3) * 3.5 + favorBonus(state, mediatorId, cid) * 1.2 + (getReputation(getCountry(state, mediatorId)) - 50) * 0.25 + (c.stability < 45 ? 8 : 0) + (['Recession', 'Depression'].includes(c.cycle?.phase) ? 6 : 0) + (['defensive', 'traditionalist', 'diplomatic', 'economic', 'balanced'].includes(c.personality) ? 6 : 0) - (['expansionist', 'opportunistic', 'militaristic'].includes(c.personality) ? 6 : 0);
  return { accept: score >= 26, score: Math.round(score * 10) / 10, exhausted: Math.round(exh), margin: Math.round(margin * 10) / 10, days };
}
export function canMediate(state, mediatorId, aId, bId) {
  const mediator = getCountry(state, mediatorId);
  if (!mediator) return { ok: false, reason: 'Unknown realm.' };
  if (!aId || !bId || aId === bId) return { ok: false, reason: 'Choose two warring realms.' };
  if (mediatorId === aId || mediatorId === bId) return { ok: false, reason: 'A mediator must not be one of the warring sides.' };
  const war = warBetween(state, aId, bId);
  if (!war) return { ok: false, reason: 'Those realms are not at war.' };
  if (areAtWar(state, mediatorId, aId) || areAtWar(state, mediatorId, bId)) return { ok: false, reason: 'A mediator must be at peace with both sides.' };
  const cost = { gold: 40, influence: 12 };
  if (!canPayCost(mediator, cost)) return { ok: false, reason: 'Not enough gold or influence.' };
  return { ok: true, war, cost };
}
export function mediatePeace(state, mediatorId, aId, bId, silent = false) {
  const chk = canMediate(state, mediatorId, aId, bId);
  if (!chk.ok) return { ok: false, reason: chk.reason };
  const mediator = getCountry(state, mediatorId), a = getCountry(state, aId), b = getCountry(state, bId);
  payCost(state, mediator, chk.cost);
  const wa = mediationSideWilling(state, chk.war, aId, mediatorId), wb = mediationSideWilling(state, chk.war, bId, mediatorId);
  if (wa.accept && wb.accept) {
    const humanParties = [aId, bId].filter(id => isHumanSeat(state, id));
    if (humanParties.length) {
      state.diplomacy.offers = state.diplomacy.offers || [];
      for (const party of humanParties) {
        const enemy = party === aId ? bId : aId, enemyC = getCountry(state, enemy);
        state.diplomacy.offers.push({ id: 'O' + (state.nextId.notification++), kind: 'peace', from: enemy, to: party, warId: chk.war.id, proposer: enemy, accepter: party, terms: { transfer: [], reparations: 0 }, day: state.dayCount, mediatedBy: mediatorId });
        notify(state, party, 'diplomacy', `${mediator.name} mediated a white peace offer from ${enemyC.name}. Open Diplomacy to answer.`, { key: 'notify.mediatedOffer', vars: { mediator: mediator.name, country: enemyC.name } });
      }
      addHistory(state, { type: 'diplomacy', countryId: mediatorId, text: `${mediator.name} mediated between ${a.name} and ${b.name}.`, importance: 2, key: 'history.mediation', vars: { mediator: mediator.name, a: a.name, b: b.name } });
      return { ok: true, accepted: true, offered: true, mediation: { a: wa, b: wb } };
    }
    const res = applyPeace(state, chk.war, aId, bId, { transfer: [], reparations: 0 });
    if (res.ok !== false) {
      mediator.prestige += 3; changeReputation(state, mediator, 3, 'mediated a peace');
      setRelation(state, mediatorId, aId, 6); setTrust(state, mediatorId, aId, 5);
      setRelation(state, mediatorId, bId, 6); setTrust(state, mediatorId, bId, 5);
      addFavor(state, aId, mediatorId, 2); addFavor(state, bId, mediatorId, 2);
      addHistory(state, { type: 'diplomacy', countryId: mediatorId, text: `${mediator.name} mediated a white peace between ${a.name} and ${b.name}.`, importance: 3, key: 'history.mediationSuccess', vars: { mediator: mediator.name, a: a.name, b: b.name } });
      if (!silent && isHumanSeat(state, mediatorId)) notify(state, mediatorId, 'good', `Your mediation brought peace between ${a.name} and ${b.name}.`, { key: 'notify.mediationSuccess', vars: { a: a.name, b: b.name } });
      return { ok: true, accepted: true, peace: res, mediation: { a: wa, b: wb } };
    }
  }
  for (const cid of [aId, bId]) { const c = getCountry(state, cid); if (c) c.warExhaustion = clampNum((c.warExhaustion || 0) - 3, 0, 100); }
  addHistory(state, { type: 'diplomacy', countryId: mediatorId, text: `${mediator.name} tried to mediate between ${a.name} and ${b.name}, but the talks failed.`, importance: 2, key: 'history.mediationFailed', vars: { mediator: mediator.name, a: a.name, b: b.name } });
  if (!silent && isHumanSeat(state, mediatorId)) notify(state, mediatorId, 'warn', `The mediation failed: ${wa.accept ? b.name : a.name} refused a white peace.`, { key: 'notify.mediationFailed', vars: { country: wa.accept ? b.name : a.name } });
  return { ok: true, accepted: false, mediation: { a: wa, b: wb }, reason: 'One side refused a mediated peace.' };
}

// ------------------------------------------------------------------ coalitions against aggressive great powers
export function aggressionScore(state, targetId) {
  const t = getCountry(state, targetId);
  if (!t || t.defeated) return { score: 0, eligible: false, provinces: 0, reputation: 0, activeWars: 0 };
  const provs = Object.values(state.provinces || {}).filter(p => p.controller === targetId).length;
  const activeWars = state.wars.filter(w => !w.ended && w.attackers.includes(targetId)).length;
  const rep = getReputation(t);
  const score = Math.round(Math.max(0, provs - 12) * 3 + Math.max(0, 55 - rep) * 1.2 + activeWars * 14);
  const eligible = activeWars >= 2 || rep < 30 || (provs >= 15 && (rep < 50 || activeWars >= 1));
  return { score, eligible, provinces: provs, reputation: Math.round(rep), activeWars };
}
function coalitionMemberWilling(state, leaderId, targetId, oId) {
  const o = getCountry(state, oId), t = getCountry(state, targetId);
  if (!o || !t || o.defeated || o.id === targetId || o.id === leaderId) return null;
  if (hasTreaty(state, 'alliance', oId, targetId) || hasTreaty(state, 'federation', oId, targetId) || isVassalOf(state, oId, targetId) || isVassalOf(state, leaderId, oId)) return { accept: false, score: 0, reason: 'bound to the target' };
  if (o.personality === 'isolationist') return { accept: false, score: 0, reason: 'isolationist' };
  if (areAtWar(state, leaderId, oId)) return { accept: false, score: 0, reason: 'at war with the leader' };
  const threat = aiThreatAssessment(state, oId).threats.find(x => x.id === targetId);
  const threatScore = threat?.score || 0;
  const relT = getRelation(state, oId, targetId), relL = getRelation(state, oId, leaderId), trust = state.diplomacy.trust[pairKey(oId, leaderId)] || 50;
  const rival = areRivals(state, oId, targetId);
  const score = threatScore * 0.5 + Math.max(0, -relT) * 0.4 + (rival ? 15 : 0) + relL * 0.3 + (trust - 50) * 0.4 + (getReputation(getCountry(state, leaderId)) - 50) * 0.3 + (['defensive', 'diplomatic', 'balanced', 'traditionalist', 'stability'].includes(o.personality) ? 8 : 0) - (['opportunistic', 'expansionist'].includes(o.personality) ? 4 : 0) - (hasTreaty(state, 'non_aggression', oId, targetId) ? 6 : 0) + (hasTreaty(state, 'guarantee', oId, targetId) ? -12 : 0);
  const accept = score >= 26 && relT < 8 && (threatScore >= 24 || relT <= -12 || rival || areAtWar(state, oId, targetId));
  return { accept, score: Math.round(score * 10) / 10, threat: threatScore, relation: Math.round(relT), reason: accept ? 'Accepted.' : 'They see no reason to join.' };
}
export function formCoalition(state, leaderId, targetId, silent = false) {
  const leader = getCountry(state, leaderId), target = getCountry(state, targetId);
  if (!leader || !target || leaderId === targetId) return { ok: false, reason: 'Choose another realm.' };
  if (leader.defeated || target.defeated) return { ok: false, reason: 'That realm no longer exists.' };
  state.diplomacy.coalitions = state.diplomacy.coalitions || [];
  if (state.diplomacy.coalitions.some(k => k.active && k.leader === leaderId && k.target === targetId)) return { ok: false, reason: 'A coalition against this realm already exists.' };
  if (areAtWar(state, leaderId, targetId)) return { ok: false, reason: 'Make peace with the realm before forming a coalition against it.' };
  const agg = aggressionScore(state, targetId);
  if (!agg.eligible) return { ok: false, reason: 'The realm is not seen as a threat great enough for a coalition.', aggression: agg };
  const cost = { influence: 15 };
  if (!canPayCost(leader, cost)) return { ok: false, reason: 'Not enough influence.' };
  const invited = [];
  for (const o of Object.values(state.countries)) {
    if (o.id === leaderId || o.id === targetId || o.defeated) continue;
    const w = coalitionMemberWilling(state, leaderId, targetId, o.id);
    if (w) invited.push({ id: o.id, ...w });
  }
  const accepted = invited.filter(x => x.accept).map(x => x.id);
  if (!accepted.length) return { ok: false, reason: 'No realm is willing to join the coalition.', invited, aggression: agg };
  payCost(state, leader, cost);
  const coalition = { id: 'C' + (state.nextId.coalition = (state.nextId.coalition || 0) + 1), leader: leaderId, target: targetId, members: [leaderId, ...accepted], formedDay: state.dayCount, expiresDay: state.dayCount + 5 * 365, active: true };
  state.diplomacy.coalitions.push(coalition);
  if (state.diplomacy.coalitions.length > 20) state.diplomacy.coalitions.splice(0, state.diplomacy.coalitions.length - 20);
  for (const mid of accepted) {
    const m = getCountry(state, mid);
    setRelation(state, mid, targetId, -15); setTrust(state, mid, targetId, -8);
    setRelation(state, mid, leaderId, 6); setTrust(state, mid, leaderId, 5);
    addFavor(state, mid, leaderId, 2);
    if (m) m.prestige += 1;
  }
  setRelation(state, leaderId, targetId, -20); setTrust(state, leaderId, targetId, -8);
  leader.prestige += 3; changeReputation(state, leader, 2, 'formed a defensive coalition');
  const memberNames = accepted.map(id => getCountry(state, id)?.name || id);
  addHistory(state, { type: 'diplomacy', countryId: leaderId, text: `${leader.name} formed a coalition with ${memberNames.join(', ')} against ${target.name}.`, importance: 3, key: 'history.coalitionFormed', vars: { leader: leader.name, members: memberNames.join(', '), target: target.name } });
  if (isHumanSeat(state, leaderId)) notify(state, leaderId, 'good', `${memberNames.join(', ')} joined your coalition against ${target.name}.`, { key: 'notify.coalitionFormed', vars: { members: memberNames.join(', '), target: target.name } });
  if (isHumanSeat(state, targetId)) notify(state, targetId, 'warn', `${leader.name}, ${memberNames.join(', ')} formed a coalition against you!`, { key: 'notify.coalitionAgainst', vars: { leader: leader.name, members: memberNames.join(', ') } });
  return { ok: true, coalition, members: coalition.members, invited, cost, aggression: agg };
}
export function leaveCoalition(state, cid, coalitionId) {
  const co = (state.diplomacy.coalitions || []).find(k => k.id === coalitionId && k.active && k.members.includes(cid));
  if (!co) return { ok: false, reason: 'Coalition not found.' };
  const c = getCountry(state, cid), leader = getCountry(state, co.leader), target = getCountry(state, co.target);
  if (cid === co.leader) {
    co.active = false; co.endedDay = state.dayCount;
    changeReputation(state, c, -2, 'dissolved a coalition');
    addHistory(state, { type: 'diplomacy', countryId: cid, text: `${c?.name || cid} dissolved its coalition against ${target?.name || co.target}.`, importance: 2, key: 'history.coalitionDissolved', vars: { leader: c?.name || cid, target: target?.name || co.target } });
  } else {
    co.members = co.members.filter(id => id !== cid);
    setRelation(state, cid, co.leader, -8); setTrust(state, cid, co.leader, -5);
    changeReputation(state, c, -3, 'left a coalition');
    addHistory(state, { type: 'diplomacy', countryId: cid, text: `${c?.name || cid} left the coalition against ${target?.name || co.target}.`, importance: 2, key: 'history.coalitionLeft', vars: { country: c?.name || cid, target: target?.name || co.target } });
    if (co.members.length <= 1) { co.active = false; co.endedDay = state.dayCount; }
  }
  return { ok: true };
}
export function processCoalitions(state) {
  for (const co of state.diplomacy.coalitions || []) {
    if (!co.active) continue;
    const target = getCountry(state, co.target);
    if (!target || target.defeated || co.expiresDay <= state.dayCount) {
      co.active = false; co.endedDay = state.dayCount;
      addHistory(state, { type: 'diplomacy', countryId: co.leader, text: `The coalition against ${target?.name || co.target} came to an end.`, importance: 1, key: 'history.coalitionEnded', vars: { target: target?.name || co.target } });
    }
  }
}

export const PRESSURE_KINDS = ['end_rivalry', 'open_market'];
export function pressureCost(kind) { return kind === 'open_market' ? { influence: 20 } : { influence: 15 }; }
export function evaluatePressure(state, fromId, targetId, kind, extra = {}) {
  const from = getCountry(state, fromId), target = getCountry(state, targetId);
  if (!from || !target || fromId === targetId) return { accept: false, reason: 'Choose another realm.' };
  if (!PRESSURE_KINDS.includes(kind)) return { accept: false, reason: 'Unknown diplomatic pressure.' };
  const my = militaryStrength(state, fromId) + alliancePartners(state, fromId).reduce((n, id) => n + militaryStrength(state, id) * 0.5, 0);
  const theirs = militaryStrength(state, targetId) + alliancePartners(state, targetId).reduce((n, id) => n + militaryStrength(state, id) * 0.6, 0);
  const favor = favorBonus(state, fromId, targetId);
  const rel = getRelation(state, fromId, targetId);
  if (kind === 'end_rivalry') {
    const rivalId = extra.rival;
    if (!rivalId || rivalId === targetId) return { accept: false, reason: 'Name a third realm whose rivalry should end.' };
    if (!areRivals(state, targetId, rivalId)) return { accept: false, reason: 'Those realms are not rivals.' };
    const accept = my >= theirs * 0.9 || favor >= 6 || getReputation(from) >= 65 || rel >= 10;
    return { accept, kind, rivalId, reason: accept ? 'Accepted.' : 'They reject foreign meddling in their rivalries.' };
  }
  if (areAtWar(state, fromId, targetId)) return { accept: false, reason: 'You cannot pressure a realm you are at war with.' };
  if (hasTreaty(state, 'trade_agreement', fromId, targetId)) return { accept: false, reason: 'A trade agreement is already in force.' };
  const weak = target.treasury < 0 || target.cycle?.phase === 'Recession' || target.cycle?.phase === 'Depression';
  const accept = (my >= theirs * 1.2 && getReputation(from) >= 40) || favor >= 9 || (weak && my >= theirs * 0.9) || (target.personality === 'isolationist' && my >= theirs * 1.8);
  return { accept, kind, reason: accept ? 'Accepted.' : 'They refuse to open their markets under pressure.' };
}
export function applyDiplomaticPressure(state, fromId, targetId, kind, extra = {}, silent = false) {
  const from = getCountry(state, fromId), target = getCountry(state, targetId);
  const ev = evaluatePressure(state, fromId, targetId, kind, extra);
  if (!from || !target || !PRESSURE_KINDS.includes(kind)) return { ok: false, reason: ev.reason };
  if (kind === 'end_rivalry') {
    if (!extra.rival || extra.rival === targetId || !state.countries[extra.rival]) return { ok: false, reason: 'Name a third realm whose rivalry should end.' };
    if (!areRivals(state, targetId, extra.rival)) return { ok: false, reason: 'Those realms are not rivals.' };
  } else if (kind === 'open_market' && (areAtWar(state, fromId, targetId) || hasTreaty(state, 'trade_agreement', fromId, targetId))) {
    return { ok: false, reason: ev.reason };
  }
  const cost = pressureCost(kind);
  if (!canPayCost(from, cost)) return { ok: false, reason: 'Not enough influence.' };
  payCost(state, from, cost);
  if (!ev.accept) {
    setRelation(state, fromId, targetId, -4);
    addHistory(state, { type: 'diplomacy', countryId: fromId, text: `${from.name} pressured ${target.name} (${kind.replace('_', ' ')}), but was refused.`, importance: 1, key: 'history.pressureRefused', vars: { from: from.name, target: target.name, kind: kind.replace('_', ' ') } });
    if (!silent && isHumanSeat(state, fromId)) notify(state, fromId, 'warn', `${target.name} rejected your pressure.`, { key: 'notify.pressureRejected', vars: { target: target.name } });
    return { ok: true, accepted: false, reason: ev.reason, cost };
  }
  if (kind === 'end_rivalry') {
    setRival(state, targetId, extra.rival, false);
    setRelation(state, fromId, targetId, 4);
    changeReputation(state, from, 1);
    addHistory(state, { type: 'diplomacy', countryId: fromId, text: `${target.name} ended its rivalry with ${getCountry(state, extra.rival)?.name || extra.rival} after pressure from ${from.name}.`, importance: 2, key: 'history.rivalryEnded', vars: { target: target.name, rival: getCountry(state, extra.rival)?.name || extra.rival, from: from.name } });
  } else {
    const treaty = { id: 'T' + state.nextId.treaty++, type: 'trade_agreement', a: fromId, b: targetId, since: dateKey(state.date), sinceDay: state.dayCount, coerced: true };
    state.diplomacy.treaties.push(treaty);
    ensureTradeAgreement(state, fromId, targetId);
    setRelation(state, fromId, targetId, -6); setTrust(state, fromId, targetId, -5);
    addMemory(state, fromId, targetId, 'coerced', `${from.name} forced ${target.name} to open its markets.`, 5, 8);
    changeReputation(state, from, -3, 'coerced a weaker realm');
    addHistory(state, { type: 'diplomacy', countryId: fromId, text: `${target.name} opened its markets to ${from.name} under diplomatic pressure.`, importance: 2, key: 'history.marketOpened', vars: { target: target.name, from: from.name } });
  }
  if (!silent && isHumanSeat(state, fromId)) notify(state, fromId, 'good', `${target.name} accepted your demand.`, { key: 'notify.demandAccepted', vars: { target: target.name } });
  return { ok: true, accepted: true, kind, cost };
}

// ------------------------------------------------------------------ war
export function declareWar(state, aggressor, target, opts = {}) {
  const a = getCountry(state, aggressor), b = getCountry(state, target);
  if (!a || !b) return { ok: false, reason: 'Unknown realm.' };
  if (aggressor === target) return { ok: false, reason: 'A realm cannot declare war on itself.' };
  if (areAtWar(state, aggressor, target)) return { ok: false, reason: 'You are already at war with this realm.' };
  if (isVassalOf(state, target, aggressor)) return { ok: false, reason: 'A vassal cannot be attacked directly.' };
  if (hasTreaty(state, 'alliance', aggressor, target)) return { ok: false, reason: 'Break the alliance first.' };
  if (hasTreaty(state, 'federation', aggressor, target)) return { ok: false, reason: 'Leave the federation first.' };
  if (isVassalOf(state, aggressor, target)) return { ok: false, reason: 'A vassal must declare independence instead of war on its overlord.' };
  // War breaks peace-time treaties and trade between the two sides; the broken treaties stay in memory.
  let brokeTreaty = false;
  state.diplomacy.treaties = state.diplomacy.treaties.filter(t => {
    const pair = (t.a === aggressor && t.b === target) || (t.a === target && t.b === aggressor);
    if (pair) {
      brokeTreaty = true;
      addMemory(state, aggressor, target, 'broken_treaty', `${a.name} broke its ${TREATY_NAMES[t.type]} with ${b.name} by declaring war.`, 12, 10);
      return false;
    }
    return true;
  });
  changeReputation(state, a, brokeTreaty ? -10 : -6, 'declared war');
  changeReputation(state, b, 1);
  state.trade.agreements = state.trade.agreements.filter(ag => !((ag.a === aggressor && ag.b === target) || (ag.a === target && ag.b === aggressor)));
  if ((state.diplomacy.vassals || {})[target] === aggressor) delete state.diplomacy.vassals[target];
  setRelation(state, aggressor, target, -55); setTrust(state, aggressor, target, -35);
  a.stability = clampNum(a.stability - 1.5, 0, 100); a.prestige += 2;
  const attackers = [aggressor], defenders = [target];
  // Defensive alliances, defensive pacts, federations and guarantees bring partners into the war.
  for (const c of Object.values(state.countries)) {
    if (c.id === aggressor || c.id === target) continue;
    const coalitionDef = (state.diplomacy.coalitions || []).find(k => k.active && k.target === aggressor && k.members.includes(target) && k.members.includes(c.id));
    if (coalitionDef) { defenders.push(c.id); addFavor(state, target, c.id, 3); continue; }
    const allianceDef = hasTreaty(state, 'alliance', target, c.id) || hasTreaty(state, 'defensive_pact', target, c.id) || hasTreaty(state, 'federation', target, c.id);
    const guaranteeDef = hasTreaty(state, 'guarantee', target, c.id);
    let defTreaty = allianceDef;
    // 1.9.0 believable guarantees: a guarantor enters the war unless isolationist or utterly exhausted; a refusal breaks the treaty.
    if (guaranteeDef && !allianceDef) {
      const honor = c.personality !== 'isolationist' && (c.warExhaustion || 0) < 70;
      if (honor) defTreaty = true;
      else {
        state.diplomacy.treaties = state.diplomacy.treaties.filter(t => !(t.type === 'guarantee' && ((t.a === target && t.b === c.id) || (t.a === c.id && t.b === target))));
        addMemory(state, target, c.id, 'broken_treaty', `${c.name} failed to honour its guarantee of ${b.name}.`, 12, 10);
        addDiplomaticHistory(state, target, c.id, 'broken_treaty', `${c.name} failed to honour its guarantee of ${b.name}.`, { key: 'history.guaranteeBroken', vars: { guarantor: c.name, target: b.name }, importance: 3 });
        changeReputation(state, c, -5, 'broke a guarantee');
        continue;
      }
    }
    const atkTreaty = (hasTreaty(state, 'alliance', aggressor, c.id) || hasTreaty(state, 'federation', aggressor, c.id)) && c.personality !== 'isolationist' && getRelation(state, aggressor, c.id) >= 10;
    if (defTreaty) {
      defenders.push(c.id);
      addFavor(state, target, c.id, hasTreaty(state, 'guarantee', target, c.id) && !hasTreaty(state, 'alliance', target, c.id) ? 3 : 5);
      changeReputation(state, c, 1);
    } else if (atkTreaty) {
      attackers.push(c.id);
      addFavor(state, aggressor, c.id, 3);
    }
    const ov = overlordOf(state, target);
    if (ov && ov === c.id && !defenders.includes(c.id)) { defenders.push(c.id); addFavor(state, target, c.id, 3); changeReputation(state, c, 1); }
  }
  // Remove duplicate participants and conflicting side membership (defender side wins ties).
  const atk = [...new Set(attackers)].filter(id => !defenders.includes(id) || id === aggressor);
  const def = [...new Set(defenders)];
  const war = {
    id: 'W' + (state.nextId.war++), attackers: atk, defenders: def, startDay: state.dayCount, startDate: formatDate(state.date),
    reason: opts.reason || 'Territorial claims', objective: opts.objective || b.capital || '', warGoal: opts.warGoal || 'conquest', scoreA: 0, scoreD: 0, battleA: 0, battleD: 0,
    occupiedA: [], occupiedD: [], ended: false, endDate: null, peaceTerms: null, history: [],
  };
  state.wars.push(war);
  revealSecretTreaties(state, aggressor, target);
  a.lastWarStartDay = state.dayCount; b.lastWarStartDay = state.dayCount;
  addHistory(state, { type: 'war', countryId: aggressor, text: `${a.name} declared war on ${b.name}: ${war.reason}.`, importance: 3, key: 'history.warDeclared', vars: { a: a.name, b: b.name, reason: war.reason } });
  addDiplomaticHistory(state, aggressor, target, 'war', `${a.name} declared war on ${b.name}: ${war.reason}.`, { key: 'history.warDeclared', vars: { a: a.name, b: b.name, reason: war.reason }, importance: 3, breakTreaty: brokeTreaty });
  notify(state, target, 'warn', `${a.name} declared war on you!`, { key: 'notify.warOnYou', vars: { a: a.name } });
  for (const seatId of humanSeatIds(state)) if (def.includes(seatId) && seatId !== target) notify(state, seatId, 'warn', `${a.name} declared war on your ally ${b.name}.`, { key: 'notify.warOnAlly', vars: { a: a.name, ally: b.name } });
  // Clear stale movement orders into now hostile territory is handled by military checks each day.
  return { ok: true, war };
}
export function recomputeWarScore(state, war) {
  if (!war || war.ended) return;
  let sa = 0, sd = 0;
  const occA = [], occD = [];
  for (const p of Object.values(state.provinces)) {
    if (war.defenders.includes(p.owner) && war.attackers.includes(p.controller) && !war.attackers.includes(p.owner)) {
      const v = (p.capital ? 4 : 2) + (war.objective === p.id ? 3 : 0);
      sa += v; occA.push(p.id);
    }
    if (war.attackers.includes(p.owner) && war.defenders.includes(p.controller) && !war.defenders.includes(p.owner)) {
      const v = p.capital ? 4 : 2;
      sd += v; occD.push(p.id);
    }
  }
  war.occupiedA = occA; war.occupiedD = occD;
  war.objectiveHeld = !!(war.objective && occA.includes(war.objective));
  war.scoreA = sa + (war.battleA || 0); war.scoreD = sd + (war.battleD || 0);
}
export function updateWarScores(state) {
  for (const war of state.wars) if (!war.ended) recomputeWarScore(state, war);
}
export function warScoreMarginFor(state, war, cid) {
  recomputeWarScore(state, war);
  return war.attackers.includes(cid) ? war.scoreA - war.scoreD : war.scoreD - war.scoreA;
}

// ------------------------------------------------------------------ peace negotiations
export function validatePeaceTerms(state, war, proposer, accepter, terms = {}) {
  if (!war || war.ended) return { ok: false, reason: 'No active war.' };
  const propSide = war.attackers.includes(proposer) ? war.attackers : war.defenders.includes(proposer) ? war.defenders : null;
  const accSide = war.attackers.includes(accepter) ? war.attackers : war.defenders.includes(accepter) ? war.defenders : null;
  if (!propSide || !accSide || propSide === accSide) return { ok: false, reason: 'Both realms must be on opposite sides of this war.' };
  const transfer = Array.isArray(terms.transfer) ? [...new Set(terms.transfer)] : [];
  for (const pid of transfer) {
    const p = state.provinces[pid];
    if (!p) return { ok: false, reason: 'Province not found.' };
    if (!accSide.includes(p.owner)) return { ok: false, reason: `You cannot demand ${p.name}: it is not owned by the other side.` };
    if (!propSide.includes(p.controller)) return { ok: false, reason: `You cannot demand ${p.name}: your side does not control it.` };
  }
  const rep = Math.max(0, Math.round(terms.reparations || 0));
  if (rep > 0) {
    const payer = getCountry(state, accepter);
    if (!payer || payer.treasury < rep * 0.5) return { ok: false, reason: 'The other realm cannot pay such reparations.' };
  }
  return { ok: true, transfer, reparations: rep };
}
export function evaluatePeace(state, war, proposer, accepter, terms = {}) {
  const valid = validatePeaceTerms(state, war, proposer, accepter, terms);
  if (!valid.ok) return { accept: false, reason: valid.reason };
  const acc = getCountry(state, accepter);
  if (!acc) return { accept: false, reason: 'Unknown realm.' };
  recomputeWarScore(state, war);
  const margin = accSideMargin(state, war, accepter); // positive = accepter is winning
  const demandValue = valid.transfer.reduce((n, pid) => n + (state.provinces[pid]?.capital ? 5 : 2.5), 0) + valid.reparations / 80;
  const exhausted = acc.warExhaustion || 0;
  const years = (state.dayCount - war.startDay) / 365;
  let accept = false;
  const rivalAllies = alliancePartners(state, accepter).filter(id => id !== proposer && !war.attackers.includes(id) && !war.defenders.includes(id)).length;
  if (demandValue <= 0) {
    // White peace: accepted when the war is not going well, both sides are tired, or it has lasted long.
    accept = margin <= -3 || exhausted >= 35 || (years >= 3 && margin < 4) || (margin <= 1 && years >= 1.5);
  } else {
    // Losing side cedes land only when clearly beaten or exhausted.
    accept = margin <= -demandValue - 1 || (exhausted >= 62 && margin <= -demandValue + 2) || (margin <= -demandValue - 5);
    if (valid.transfer.some(pid => state.provinces[pid]?.capital)) accept = accept && (margin <= -4 || exhausted >= 70);
  }
  if (acc.personality === 'defensive' || acc.personality === 'traditionalist') accept = accept || (exhausted >= 50 && margin <= -1.5 && demandValue <= 2.5);
  if (acc.personality === 'expansionist' || acc.personality === 'opportunistic') accept = accept && (margin <= -4 || exhausted >= 55);
  if (rivalAllies > 0 && margin > -2) accept = false; // allies on the way give hope
  return { accept, reason: accept ? 'Accepted.' : 'Declined the peace terms.', margin, exhausted, demandValue };
}
function accSideMargin(state, war, cid) {
  return war.attackers.includes(cid) ? war.scoreA - war.scoreD : war.scoreD - war.scoreA;
}
export function applyPeace(state, war, proposer, accepter, terms = {}) {
  const valid = validatePeaceTerms(state, war, proposer, accepter, terms);
  if (!valid.ok) return { ok: false, reason: valid.reason };
  const prop = getCountry(state, proposer), acc = getCountry(state, accepter);
  const propSide = war.attackers.includes(proposer) ? war.attackers : war.defenders;
  const accSide = war.attackers.includes(accepter) ? war.attackers : war.defenders;
  for (const pid of valid.transfer) {
    const p = state.provinces[pid];
    const oldOwner = p.owner;
    p.owner = proposer;
    p.controller = proposer;
    p.occupiedSince = null;
    if (state.countries[oldOwner] && state.countries[oldOwner].capital === pid) {
      const remaining = Object.values(state.provinces).filter(q => q.owner === oldOwner);
      if (remaining.length) state.countries[oldOwner].capital = remaining.sort((a, b) => b.population - a.population)[0].id;
    }
    addHistory(state, { type: 'peace', countryId: proposer, text: `${p.name} was transferred from ${state.countries[oldOwner]?.name || oldOwner} to ${prop.name}.`, importance: 3, key: 'history.provinceTransferred', vars: { province: p.name, from: state.countries[oldOwner]?.name || oldOwner, to: prop.name } });
    addProvinceHistory(state, p, 'peace', `${p.name} passed from ${state.countries[oldOwner]?.name || oldOwner} to ${prop.name} in a peace treaty.`, { key: 'province.transferred', vars: { province: p.name, from: state.countries[oldOwner]?.name || oldOwner, to: prop.name } });
  }
  if (valid.reparations > 0) {
    const paid = Math.min(acc.treasury, valid.reparations);
    acc.treasury -= paid; prop.treasury += paid;
  }
  war.ended = true; war.endDate = formatDate(state.date); war.peaceTerms = { proposer, accepter, transfer: valid.transfer, reparations: valid.reparations };
  war.history.push({ day: state.dayCount, text: `Peace signed at ${formatDate(state.date)}.` });
  setRelation(state, proposer, accepter, 15);
  setTrust(state, proposer, accepter, 10);
  const noAgg = { id: 'T' + state.nextId.treaty++, type: 'non_aggression', a: proposer, b: accepter, since: dateKey(state.date), sinceDay: state.dayCount, truce: true };
  state.diplomacy.treaties.push(noAgg);
  for (const cid of [...propSide, ...accSide]) {
    const c = getCountry(state, cid); if (!c) continue;
    c.warExhaustion = clampNum(c.warExhaustion - 15, 0, 100);
    c.stability = clampNum(c.stability + 2, 0, 100);
    c.lastWarEndDay = state.dayCount;
  }
  for (const cid of [...new Set(accSide)]) {
    const c = getCountry(state, cid); if (!c) continue;
    if (valid.transfer.length > 0 || valid.reparations > 0) c.lastWarLostDay = state.dayCount;
  }
  prop.prestige += valid.transfer.length ? 5 : 1;
  changeReputation(state, prop, 2); changeReputation(state, acc, 2);
  addFavor(state, acc.id, prop.id, 1);
  addHistory(state, { type: 'peace', countryId: proposer, text: `Peace signed between ${prop.name} and ${acc.name}.`, importance: 3, key: 'history.peaceSigned', vars: { a: prop.name, b: acc.name } });
  addDiplomaticHistory(state, proposer, accepter, 'peace', `Peace signed between ${prop.name} and ${acc.name}.`, { key: 'history.peaceSigned', vars: { a: prop.name, b: acc.name }, importance: 3, transfer: valid.transfer, reparations: valid.reparations });
  notify(state, accepter, 'info', `Peace signed with ${prop.name}.`, { key: 'notify.peaceSigned', vars: { country: prop.name } });
  notify(state, proposer, 'info', `Peace signed with ${acc.name}.`, { key: 'notify.peaceSigned', vars: { country: acc.name } });
  // A realm that lost its last province is defeated.
  for (const cid of [...new Set([...propSide, ...accSide])]) {
    const c = state.countries[cid];
    if (c && Object.values(state.provinces).every(p => p.owner !== cid)) {
      c.defeated = true;
      addHistory(state, { type: 'defeat', countryId: cid, text: `${c.name} has lost all its provinces and is defeated.`, importance: 3, key: 'history.defeated', vars: { country: c.name } });
    }
  }
  updateWarScores(state);
  return { ok: true, transfer: valid.transfer, reparations: valid.reparations };
}
// Multi-stage peace: when the other side will not accept the full terms, it makes a concrete counter-offer.
function counterOfferTerms(state, war, proposer, accepter, terms) {
  const transfer = Array.isArray(terms.transfer) ? terms.transfer : [];
  const reparations = Math.max(0, Math.round(terms.reparations || 0));
  // 1. Offer a smaller package of the demanded provinces: least valuable first.
  if (transfer.length > 0) {
    const sorted = transfer.slice().sort((a, b) => provinceSwapValue(state, a) - provinceSwapValue(state, b));
    for (let n = sorted.length - 1; n >= 0; n--) {
      const pick = sorted.slice(0, n);
      const cand = { transfer: pick, reparations: 0 };
      if (evaluatePeace(state, war, proposer, accepter, cand).accept) return cand;
    }
  }
  if (reparations > 0) {
    const cand = { transfer, reparations: Math.round(reparations * 0.4) };
    if (cand.reparations < reparations && evaluatePeace(state, war, proposer, accepter, cand).accept) return cand;
  }
  // 2. White peace if the other side would accept it.
  if (transfer.length > 0 || reparations > 0) {
    const cand = { transfer: [], reparations: 0 };
    if (evaluatePeace(state, war, proposer, accepter, cand).accept) return cand;
  }
  return null;
}
export function proposePeace(state, from, to, terms = {}, silent = false) {
  const war = warBetween(state, from, to);
  if (!war) return { ok: false, reason: 'You are not at war with this realm.' };
  const ev = evaluatePeace(state, war, from, to, terms);
  const toCountry = getCountry(state, to);
  state.diplomacy.offers = state.diplomacy.offers || [];
  if (toCountry && isHumanSeat(state, toCountry.id) && !silent) {
    // AI offers peace to the human player: store it for the player to accept or decline in the Diplomacy panel.
    state.diplomacy.offers.push({ id: 'O' + (state.nextId.notification++), kind: 'peace', from, to, warId: war.id, proposer: from, accepter: to, terms: { transfer: terms.transfer || [], reparations: Math.max(0, Math.round(terms.reparations || 0)) }, day: state.dayCount, counter: !!terms.counter });
    notify(state, to, 'diplomacy', `${getCountry(state, from)?.name} offers peace. Open Diplomacy to answer.`, { key: 'notify.peaceOffer', vars: { from: getCountry(state, from)?.name } });
    return { ok: true, offered: true };
  }
  if (!ev.accept) {
    // When the human player's offer is refused, the AI answers with a realistic counter-offer instead of a bare no.
    if (isHumanSeat(state, from) && toCountry && !silent) {
      const counter = counterOfferTerms(state, war, from, to, terms);
      if (counter) {
        state.diplomacy.offers.push({ id: 'O' + (state.nextId.notification++), kind: 'peace', from: to, to: from, warId: war.id, proposer: from, accepter: to, terms: counter, day: state.dayCount, counter: true, originalTerms: { transfer: terms.transfer || [], reparations: Math.max(0, Math.round(terms.reparations || 0)) } });
        notify(state, from, 'diplomacy', `${toCountry.name} made a counter-offer. Open Diplomacy to answer.`, { key: 'notify.counterOffer', vars: { to: toCountry.name } });
        return { ok: true, offered: true, counter: true, terms: counter, evaluation: ev };
      }
    }
    // A winning AI counter-demands one occupied province from the player instead of simply refusing.
    if (isHumanSeat(state, from) && toCountry && !silent) {
      const myMargin = accSideMargin(state, war, to);
      const occupiedByThem = war.attackers.includes(to) ? war.occupiedA : war.occupiedD;
      const demand = occupiedByThem.find(pid => state.provinces[pid] && state.provinces[pid].owner === from && !state.provinces[pid].capital) || occupiedByThem.find(pid => state.provinces[pid] && state.provinces[pid].owner === from);
      if (myMargin > 4 && demand) {
        const counter = { transfer: [demand], reparations: 0 };
        state.diplomacy.offers.push({ id: 'O' + (state.nextId.notification++), kind: 'peace', from: to, to: from, warId: war.id, proposer: to, accepter: from, terms: counter, day: state.dayCount, counter: true });
        notify(state, from, 'warn', `${toCountry.name} demands ${state.provinces[demand].name} as the price of peace. Open Diplomacy to answer.`, { key: 'notify.peaceDemand', vars: { to: toCountry.name, province: state.provinces[demand].name } });
        return { ok: true, offered: true, counter: true, terms: counter, evaluation: ev };
      }
    }
    return { ok: false, reason: ev.reason, evaluation: ev };
  }
  const res = applyPeace(state, war, from, to, terms);
  return { ...res, accepted: true, evaluation: ev };
}
export function respondPeaceOffer(state, offerId, accept) {
  state.diplomacy.offers = state.diplomacy.offers || [];
  const offer = state.diplomacy.offers.find(o => o.id === offerId && o.kind === 'peace');
  if (!offer) return { ok: false, reason: 'Offer not found.' };
  state.diplomacy.offers = state.diplomacy.offers.filter(o => o.id !== offerId);
  if (!accept) {
    setRelation(state, offer.from, offer.to, -3);
    return { ok: true, accepted: false };
  }
  const war = state.wars.find(w => w.id === offer.warId);
  if (!war) return { ok: false, reason: 'War is already over.' };
  const res = applyPeace(state, war, offer.proposer || offer.from, offer.accepter || offer.to, offer.terms);
  return { ...res, accepted: res.ok !== false };
}
export function respondTreatyOffer(state, offerId, accept) {
  state.diplomacy.offers = state.diplomacy.offers || [];
  const offer = state.diplomacy.offers.find(o => o.id === offerId && o.kind === 'treaty');
  if (!offer) return { ok: false, reason: 'Offer not found.' };
  state.diplomacy.offers = state.diplomacy.offers.filter(o => o.id !== offerId);
  if (!accept) {
    setRelation(state, offer.from, offer.to, -2);
    return { ok: true, accepted: false };
  }
  const res = signTreaty(state, offer.from, offer.to, offer.type, false, { sweetener: offer.sweetener || 0 });
  return { ...res, accepted: res.ok !== false };
}

// Threat assessment from the point of view of one realm: shared borders, sea routes, military balance, relations,
// rivalries, wars and treaties. It powers AI war decisions and the Intelligence panel so both use the same logic.
export function aiThreatAssessment(state, cid) {
  const me = state.countries[cid];
  if (!me) return { score: 0, level: 'low', threats: [], neighbours: 0 };
  const ownStrength = militaryStrength(state, cid);
  const allyPower = alliancePartners(state, cid).reduce((n, id) => n + militaryStrength(state, id), 0);
  const total = ownStrength + allyPower * 0.5;
  const threats = [];
  for (const o of Object.values(state.countries)) {
    if (o.id === cid || o.defeated) continue;
    const land = shareBorder(state, cid, o.id);
    const sea = !land && hasSeaRoute(state, cid, o.id);
    if (!land && !sea) continue;
    const rel = getRelation(state, cid, o.id);
    const rival = areRivals(state, cid, o.id);
    const war = areAtWar(state, cid, o.id);
    const factors = [];
    let score = 0;
    if (land) { score += 18; factors.push('shared_border'); } else if (sea) { score += 6; factors.push('sea_route'); }
    if (war) { score += 45; factors.push('at_war'); }
    if (rival) { score += 14; factors.push('rival'); }
    if (rel <= -25) { score += 12; factors.push('hostile'); } else if (rel >= 30) { score -= 10; factors.push('friendly'); }
    if (hasTreaty(state, 'non_aggression', cid, o.id) || hasTreaty(state, 'alliance', cid, o.id) || hasTreaty(state, 'defensive_pact', cid, o.id) || hasTreaty(state, 'federation', cid, o.id) || hasTreaty(state, 'guarantee', cid, o.id)) { score -= 16; factors.push('treaty'); }
    const otherStrength = militaryStrength(state, o.id);
    const ratio = otherStrength / Math.max(1, total);
    if (ratio > 1.4) { score += 22; factors.push('stronger_army'); } else if (ratio > 1) { score += 10; factors.push('larger_army'); } else if (ratio < 0.5) { score -= 8; factors.push('weaker_army'); }
    if (['expansionist', 'opportunistic', 'militaristic', 'ambitious'].includes(o.personality)) { score += 6; factors.push('aggressive_ai'); }
    if ((o.warExhaustion || 0) > 35) { score -= 8; factors.push('war_weary'); }
    // 1.9.0: detect troops massed in provinces on our common border (border buildup).
    let borderTroops = 0, totalTroops = 0;
    const nearOurBorder = new Set();
    for (const p of countryProvinces(state, cid)) {
      const g = state.world?.provinces?.find(x => x.id === p.id);
      for (const ni of g?.neighbors || []) { const ng = state.world.provinces[ni]; if (ng) nearOurBorder.add(ng.id); }
      nearOurBorder.add(p.id);
    }
    for (const a of state.armies) {
      if (a.country !== o.id || a.strength <= 0.1) continue;
      totalTroops += a.strength;
      const pOwn = state.provinces[a.province];
      const adjacent = nearOurBorder.has(a.province) || (pOwn && (pOwn.owner === cid || pOwn.controller === cid));
      if (adjacent) borderTroops += a.strength * (0.6 + clampNum(a.readiness ?? 60, 0, 100) / 250);
    }
    if (borderTroops >= 10 && (borderTroops > ownStrength * 0.55 || (totalTroops > 0 && borderTroops / totalTroops >= 0.5))) { score += 14; factors.push('border_buildup'); }
    score = Math.round(clampNum(score, 0, 100));
    const level = score >= 65 ? 'high' : score >= 38 ? 'elevated' : score >= 16 ? 'guarded' : 'low';
    threats.push({ id: o.id, name: o.name, score, level, factors, landBorder: land, seaRoute: sea, relation: Math.round(rel), ratio: Math.round(ratio * 100) / 100, borderTroops: Math.round(borderTroops * 10) / 10 });
  }
  threats.sort((a, b) => b.score - a.score);
  const top = threats[0] || null;
  const score = top ? Math.round(Math.max(top.score, Math.min(100, threats.reduce((n, x) => n + x.score, 0) / 2))) : 0;
  const level = score >= 65 ? 'high' : score >= 38 ? 'elevated' : score >= 16 ? 'guarded' : 'low';
  return { score, level, threats: threats.slice(0, 4), neighbours: threats.length };
}
function hasSeaRoute(state, a, b) {
  const w = state.world;
  if (!w) return false;
  const coastalIdx = (cid) => countryProvinces(state, cid).map(p => p.index).filter(i => w.provinces[i]?.coastal);
  const seaIdx = new Set(coastalIdx(b));
  for (const i of coastalIdx(a)) {
    for (const ni of w.provinces[i]?.seaNeighbors || []) {
      if (seaIdx.has(ni)) return true;
      for (const nj of w.provinces[ni]?.seaNeighbors || []) if (seaIdx.has(nj)) return true;
    }
  }
  return false;
}

// ------------------------------------------------------------------ AI diplomatic turn
export function aiDiplomacy(state, c) {
  const others = Object.values(state.countries).filter(o => o.id !== c.id && !o.defeated);
  aiDiplomacyAdvanced(state, c);
  const goalIds = new Set(((c.ai && c.ai.goals) || []).map(g => g.id));
  const diff = GS_AI_DIFFICULTIES[state.settings?.difficulty] || GS_AI_DIFFICULTIES.standard;
  const ovId = overlordOf(state, c.id);
  // 1.9.0: a vassal that wants liberty first tries to buy it by negotiation instead of immediate war.
  if (ovId && (c.libertyDesire || 0) >= 50 && (c.treasury || 0) >= 60 && state.dayCount - (c.lastIndependenceAsk || -999) > 720) {
    const ov = getCountry(state, ovId);
    if (ov && !ov.defeated && !areAtWar(state, c.id, ovId)) {
      const offer = Math.round(Math.min((c.treasury || 0) * 0.3, 200));
      const res = negotiateIndependence(state, c.id, ovId, { gold: offer });
      if (res.ok && res.accepted) return;
      if (res.ok) c.lastIndependenceAsk = state.dayCount - 540; // a failed bid does not freeze diplomacy for two years
    }
  }
  // A vassal with strong liberty desire may break free when its overlord is weak or busy at war.
  if (ovId && (c.libertyDesire || 0) >= 72) {
    const ov = getCountry(state, ovId);
    if (ov && !ov.defeated && state.dayCount - (c.lastIndependenceAsk || -999) > 720) {
      const my = militaryStrength(state, c.id), theirs = militaryStrength(state, ovId);
      if (my > theirs * 0.7 || areAtWarAny(state, ovId) || ov.stability < 40) {
        c.lastIndependenceAsk = state.dayCount;
        if (declareIndependence(state, c.id, true).ok) return;
      }
    }
  }
  const cInWar = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  // Wealthy realms sometimes buy a border province from a needy neighbour through peaceful negotiation.
  const buyerTypes = ['economic', 'expansionist', 'opportunistic', 'ambitious', 'balanced', 'militaristic'];
  const skipBuy = diff.sloppiness > 0.2 && (hashStr(c.id + '|' + state.dayCount + '|buy', 29) % 100) < diff.sloppiness * 60;
  if (!cInWar && !skipBuy && buyerTypes.includes(c.personality) && c.treasury > 520 && state.dayCount - (c.lastBuyDay || -999) > 720 && state.dayCount > 400) {
    const targets = others.filter(o => !areAtWar(state, c.id, o.id) && shareBorder(state, c.id, o.id) && getRelation(state, c.id, o.id) >= 15)
      .sort((a, b) => getRelation(state, c.id, b.id) - getRelation(state, c.id, a.id));
    for (const o of targets.slice(0, 2)) {
      const provs = countryProvinces(state, o.id).filter(p => !p.capital && p.controller === o.id).sort((a, b) => provinceSalePrice(state, o.id, c.id, a.id) - provinceSalePrice(state, o.id, c.id, b.id));
      if (!provs.length) continue;
      const price = provinceSalePrice(state, o.id, c.id, provs[0].id);
      if (price > c.treasury - 160) continue;
      const ev = evaluateProvincePurchase(state, c.id, o.id, provs[0].id);
      if (ev.accept) { applyProvinceSale(state, c.id, o.id, provs[0].id, ev.price); c.lastBuyDay = state.dayCount; break; }
    }
  }
  // Improve relations with neighbours and potential allies when gold allows.
  if (c.treasury > 140 + Math.round((1 - diff.diplomacySkill) * 80) && state.dayCount - (c.lastDiplomacyDay || -999) > 45) {
    const sorted = others.filter(o => !areAtWar(state, c.id, o.id)).sort((a, b) => getRelation(state, c.id, b.id) - getRelation(state, c.id, a.id));
    const target = sorted[0];
    if (target && getRelation(state, c.id, target.id) < 70) {
      const res = improveRelations(state, c.id, target.id);
      if (res.ok) c.lastDiplomacyDay = state.dayCount;
    }
  }
  // 1.9.0: balance against a dangerous neighbour by seeking partners before the storm breaks.
  if (!cInWar && state.dayCount - (c.lastThreatDiplomacyDay || -999) > 240 && c.personality !== 'isolationist') {
    const assess = aiThreatAssessment(state, c.id);
    const danger = assess.threats.find(t => t.score >= 38 && t.ratio >= 1.0);
    if (danger) {
      const partners = others.filter(o => o.id !== danger.id && !areAtWar(state, c.id, o.id) && !areRivals(state, c.id, o.id) && o.personality !== 'isolationist')
        .filter(o => !hasTreaty(state, 'alliance', c.id, o.id) && !hasTreaty(state, 'defensive_pact', c.id, o.id) && !hasTreaty(state, 'federation', c.id, o.id))
        .filter(o => shareBorder(state, o.id, danger.id) || shareBorder(state, c.id, o.id) || militaryStrength(state, o.id) >= militaryStrength(state, c.id) * 0.75)
        .sort((a, b) => (militaryStrength(state, b.id) + getRelation(state, c.id, b.id)) - (militaryStrength(state, a.id) + getRelation(state, c.id, a.id)));
      const p = partners[0];
      if (p) {
        c.lastThreatDiplomacyDay = state.dayCount;
        const type = getRelation(state, c.id, p.id) >= 20 ? 'defensive_pact' : 'non_aggression';
        const sweet = c.treasury > 260 ? 30 : 0;
        aiNote(state, c, 'ally_sought', { target: p.name, aggressor: danger.name });
        const ev = evaluateTreaty(state, c.id, p.id, type, { sweetener: sweet });
        if (ev.accept) {
          if (isHumanSeat(state, p.id)) {
            state.diplomacy.offers = state.diplomacy.offers || [];
            if (!state.diplomacy.offers.some(of => of.kind === 'treaty' && of.from === c.id && of.type === type)) {
              state.diplomacy.offers.push({ id: 'O' + (state.nextId.notification++), kind: 'treaty', from: c.id, to: p.id, type, sweetener: sweet, day: state.dayCount });
              notify(state, p.id, 'diplomacy', `${c.name} offers a ${TREATY_NAMES[type]}. Open Diplomacy to answer.`, { key: 'notify.treatyOffer', vars: { country: c.name, treaty: TREATY_NAMES[type] } });
            }
          } else {
            const res = signTreaty(state, c.id, p.id, type, true, { sweetener: sweet });
            if (res.ok) aiNote(state, c, 'ally_signed', { treaty: TREATY_NAMES[type], target: p.name, aggressor: danger.name });
          }
        }
      }
    }
  }
  // Propose treaties that fit the AI's position. Sloppy AI realms skip some openings.
  const skipTreaties = diff.sloppiness > 0.2 && (hashStr(c.id + '|' + state.dayCount + '|treaty', 23) % 100) < diff.sloppiness * 50;
  if (!skipTreaties && state.dayCount - (c.lastTreatyDay || -999) > 60) {
    c.lastTreatyDay = state.dayCount;
    const inWar = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
    const sorted = others.filter(o => !areAtWar(state, c.id, o.id)).sort((a, b) => getRelation(state, c.id, b.id) - getRelation(state, c.id, a.id));
    for (const o of sorted.slice(0, 3)) {
      const rel = getRelation(state, c.id, o.id);
      const candidates = [];
      if (rel >= 5 && !hasTreaty(state, 'trade_agreement', c.id, o.id) && (c.personality === 'economic' || c.personality === 'naval' || rel > 30)) candidates.push('trade_agreement');
      if (rel >= 18 && !areRivals(state, c.id, o.id) && !hasTreaty(state, 'non_aggression', c.id, o.id) && (c.personality === 'defensive' || c.personality === 'traditionalist')) candidates.push('non_aggression');
      if (rel >= 32 && !hasTreaty(state, 'royal_marriage', c.id, o.id) && c.personality !== 'isolationist') candidates.push('royal_marriage');
      const trust = state.diplomacy.trust[pairKey(c.id, o.id)] || 50;
      const friendly = !areRivals(state, c.id, o.id) && c.personality !== 'isolationist' && o.personality !== 'isolationist';
      if (friendly && rel >= 55 && trust >= 62 && !hasTreaty(state, 'federation', c.id, o.id) && (hasTreaty(state, 'alliance', c.id, o.id) || hasTreaty(state, 'defensive_pact', c.id, o.id)) && goalIds.has('diplomatic_network')) candidates.unshift('federation');
      if (friendly && (rel >= 42 || (rel >= 28 && favorBonus(state, c.id, o.id) >= 6)) && !hasTreaty(state, 'alliance', c.id, o.id) && c.personality !== 'expansionist' && goalIds.has('diplomatic_network')) candidates.push('alliance');
      if (friendly && rel >= 28 && !hasTreaty(state, 'defensive_pact', c.id, o.id) && c.personality !== 'expansionist') candidates.push('defensive_pact');
      if (friendly && rel >= 42 && !hasTreaty(state, 'alliance', c.id, o.id) && c.personality !== 'expansionist' && c.personality !== 'opportunistic') candidates.push('alliance');
      if (inWar && rel >= 35 && !hasTreaty(state, 'military_access', c.id, o.id) && friendly) candidates.push('military_access');
      if (friendly && rel >= 34 && !hasTreaty(state, 'guarantee', c.id, o.id) && !hasTreaty(state, 'alliance', c.id, o.id) && !hasTreaty(state, 'federation', c.id, o.id) && !hasTreaty(state, 'defensive_pact', c.id, o.id) && c.personality !== 'expansionist' && (areAtWarAny(state, o.id) || (aiThreatAssessment(state, o.id).score >= 42 && militaryStrength(state, c.id) >= militaryStrength(state, o.id) * 0.9))) candidates.push('guarantee');
      const econFriendly = friendly && rel >= 16 && trust >= 42 && c.treasury > 160 && o.treasury > 100;
      if (econFriendly && !hasTreaty(state, 'infrastructure_pact', c.id, o.id) && shareBorder(state, c.id, o.id) && ['economic', 'naval', 'diplomatic', 'industrial', 'balanced'].includes(c.personality) && !areAtWar(state, c.id, o.id)) candidates.push('infrastructure_pact');
      if (econFriendly && rel >= 22 && trust >= 46 && !hasTreaty(state, 'trade_company', c.id, o.id) && ['economic', 'naval', 'diplomatic', 'opportunistic', 'balanced'].includes(c.personality) && c.treasury > 200) candidates.push('trade_company');
      if (friendly && rel >= 42 && trust >= 55 && !hasTreaty(state, 'strategic_partnership', c.id, o.id) && (hasTreaty(state, 'trade_agreement', c.id, o.id) || hasTreaty(state, 'non_aggression', c.id, o.id) || hasTreaty(state, 'alliance', c.id, o.id) || hasTreaty(state, 'infrastructure_pact', c.id, o.id) || hasTreaty(state, 'trade_company', c.id, o.id)) && ['diplomatic', 'economic', 'naval', 'balanced', 'traditionalist'].includes(c.personality)) candidates.push('strategic_partnership');
      if (!candidates.length) continue;
      const type = candidates[0];
      if (isHumanSeat(state, o.id)) {
        // Offer to the human player.
        const ev = evaluateTreaty(state, c.id, o.id, type);
        if (ev.accept) {
          state.diplomacy.offers = state.diplomacy.offers || [];
          if (!state.diplomacy.offers.some(of => of.kind === 'treaty' && of.from === c.id && of.type === type)) {
            state.diplomacy.offers.push({ id: 'O' + (state.nextId.notification++), kind: 'treaty', from: c.id, to: o.id, type, day: state.dayCount });
            notify(state, o.id, 'diplomacy', `${c.name} offers a ${TREATY_NAMES[type]}. Open Diplomacy to answer.`, { key: 'notify.treatyOffer', vars: { country: c.name, treaty: TREATY_NAMES[type] } });
          }
        }
      } else {
        const res = signTreaty(state, c.id, o.id, type, true);
        if (res.ok) break;
      }
    }
  }
  // Economic statecraft: rich courts lend to friends in need, hard-pressed courts seek credit, and respected courts host conferences.
  if (state.dayCount - (c.lastLoanDay || -999) > 300 && c.personality !== 'isolationist') {
    if (c.treasury > 420 && ['economic', 'diplomatic', 'naval', 'balanced'].includes(c.personality)) {
      const needy = others.filter(o => !areAtWar(state, c.id, o.id) && getRelation(state, c.id, o.id) >= 8 && ((state.diplomacy.trust[pairKey(c.id, o.id)] || 50) >= 38) && (o.treasury < 30 || (areAtWarAny(state, o.id) && o.treasury < 140)))
        .sort((a, b) => getRelation(state, c.id, b.id) - getRelation(state, c.id, a.id));
      for (const o of needy.slice(0, 2)) {
        const res = proposeLoan(state, c.id, o.id, 100, 60, true);
        if (res.accepted) { c.lastLoanDay = state.dayCount; break; }
      }
    } else if (c.treasury < 25 && !areAtWarAny(state, c.id)) {
      const lenders = others.filter(o => !areAtWar(state, c.id, o.id) && o.treasury > 320 && getRelation(state, c.id, o.id) >= 4 && (state.diplomacy.trust[pairKey(c.id, o.id)] || 50) >= 34)
        .sort((a, b) => b.treasury - a.treasury);
      for (const o of lenders.slice(0, 2)) {
        const res = proposeLoan(state, o.id, c.id, 100, 60, true);
        if (res.accepted) { c.lastLoanDay = state.dayCount; break; }
      }
    }
  }
  if (state.dayCount - (c.lastConferenceDay || -999) > 900 && c.treasury > 430 && c.influence >= 20 && !cInWar && ['diplomatic', 'economic', 'naval', 'balanced', 'traditionalist'].includes(c.personality) && worldTension(state) >= 28) {
    c.lastConferenceDay = state.dayCount;
    hostConference(state, c.id, worldTension(state) > 45 ? 'peace' : 'trade', true);
  }
  // Defensive coalitions: respected courts organise neighbours against a realm that has grown too aggressive.
  if (state.dayCount - (c.lastCoalitionDay || -999) > 420 && c.influence >= 15 && ['defensive', 'diplomatic', 'balanced', 'traditionalist', 'stability'].includes(c.personality)) {
    const targets = others.filter(o => aggressionScore(state, o.id).eligible && !hasTreaty(state, 'alliance', c.id, o.id) && !hasTreaty(state, 'federation', c.id, o.id) && !isVassalOf(state, c.id, o.id) && getRelation(state, c.id, o.id) < 12)
      .sort((a, b) => aggressionScore(state, b.id).score - aggressionScore(state, a.id).score);
    if (targets.length) {
      const t = targets[0];
      const res = formCoalition(state, c.id, t.id, true);
      c.lastCoalitionDay = state.dayCount;
    }
  }
  // Mediation: diplomatic courts occasionally try to end wars between other realms.
  if (state.dayCount - (c.lastMediateDay || -999) > 600 && c.treasury > 150 && c.influence >= 15 && ['diplomatic', 'balanced', 'traditionalist', 'defensive'].includes(c.personality)) {
    for (const war of state.wars.filter(w => !w.ended && !w.attackers.includes(c.id) && !w.defenders.includes(c.id))) {
      const aId = war.attackers[0], bId = war.defenders[0];
      if (!aId || !bId) continue;
      if (!canMediate(state, c.id, aId, bId).ok) continue;
      mediatePeace(state, c.id, aId, bId, true);
      c.lastMediateDay = state.dayCount;
      break;
    }
  }
  // War declaration: threat assessment, not one raw strength number. The AI weighs its own side, the defender's
  // known allies, guarantees and overlord, borders, its treasury and cycle, war exhaustion, favors and reputation.
  const inWar = cInWar;
  const tension = worldTension(state);
  const risk = GS_AI_RISK[c.personality] ?? 0.45;
  const wantsWar = ['expansionist', 'opportunistic', 'militaristic', 'ambitious', 'naval'].includes(c.personality) || goalIds.has('expand') || goalIds.has('exploit_weakness');
  const cautious = c.personality === 'stability' || goalIds.has('stability') || c.personality === 'defensive' || c.personality === 'isolationist';
  const phase = c.cycle?.phase || 'Stable';
  const weakEconomy = phase === 'Recession' || phase === 'Depression' || c.treasury < 60 || !!(c.economy.lastMonth && c.economy.lastMonth.balance < -8 && c.treasury < 220);
  // 1.9.0: aggressive realms that are still preparing their economy and army wait before striking.
  const prepReady = !c.ai?.prep || c.ai.prep.ready || state.dayCount - (c.ai.prep.sinceDay ?? -999) > GS_AI_PLANNING.prepMaxDays;
  if (!inWar && !cautious && wantsWar && !weakEconomy && prepReady && tension < 82 && c.warExhaustion < 20 && c.stability > 45 && c.treasury > 60 && state.dayCount - (c.lastWarDay || -999) > 480 && state.dayCount > 120) {
    const alliedStrength = (cid) => {
      let n = 0;
      for (const o of others) {
        if (o.id === cid) continue;
        if (hasTreaty(state, 'alliance', cid, o.id) || hasTreaty(state, 'federation', cid, o.id)) n += militaryStrength(state, o.id) * (hasTreaty(state, 'federation', cid, o.id) ? 0.8 : 0.6);
      }
      return n;
    };
    const defenderSide = (cid) => {
      let n = militaryStrength(state, cid);
      for (const o of others) {
        if (o.id === cid) continue;
        if (hasTreaty(state, 'alliance', cid, o.id) || hasTreaty(state, 'defensive_pact', cid, o.id) || hasTreaty(state, 'federation', cid, o.id) || hasTreaty(state, 'guarantee', cid, o.id)) n += militaryStrength(state, o.id) * 0.75;
        if (overlordOf(state, cid) === o.id) n += militaryStrength(state, o.id) * 0.8;
      }
      return n;
    };
    const mySide = militaryStrength(state, c.id) + alliedStrength(c.id);
    const candidates = others.filter(o => shareBorder(state, c.id, o.id) && !hasTreaty(state, 'non_aggression', c.id, o.id) && !hasTreaty(state, 'alliance', c.id, o.id) && !hasTreaty(state, 'defensive_pact', c.id, o.id) && !hasTreaty(state, 'federation', c.id, o.id) && !isVassalOf(state, o.id, c.id) && !isVassalOf(state, c.id, o.id))
      .map(o => ({ o, defSide: defenderSide(o.id), rel: getRelation(state, c.id, o.id), rep: getReputation(o), favorsOwed: favorBonus(state, o.id, c.id) }))
      .filter(x => x.rel < 15 && x.defSide > 0)
      .map(x => {
        const baseRatio = (c.personality === 'opportunistic' || goalIds.has('exploit_weakness')) ? 1.25 : goalIds.has('expand') ? 1.3 : 1.45;
        // A neighbour in crisis, under a regent or worn down by war is a tempting target; weakness lowers the bar.
        const weakness = ((x.o.stability ?? 55) < 50 || (x.o.warExhaustion || 0) > 25 || !!x.o.regency || (x.o.crisis?.pressure || 0) >= 40) ? 0.14 : 0;
        const revenge = (c.lastWarLostDay != null && state.dayCount - c.lastWarLostDay < 3650 && x.rel < -30) ? 0.08 : 0;
        const required = baseRatio - risk * 0.35 + (x.rep > 62 ? 0.12 : 0) - (x.rep < 38 ? 0.1 : 0) + Math.min(0.2, x.favorsOwed * 0.025) + diff.warCaution - Math.max(0, diff.foresight - 0.5) * 0.08 - weakness - revenge;
        return { ...x, required, margin: mySide / Math.max(1, x.defSide) - required };
      })
      .filter(x => mySide > x.defSide * x.required)
      .sort((a, b) => (b.margin - a.margin) || (a.defSide - b.defSide));
    if (candidates.length && (c.personality !== 'balanced' || goalIds.has('expand') || state.dayCount > 240)) {
      const t = candidates[0].o;
      aiNote(state, c, 'war_declared', { target: t.name, ratio: (mySide / Math.max(1, candidates[0].defSide)).toFixed(2) });
      declareWar(state, c.id, t.id, { reason: 'Border claims', objective: t.capital });
      c.lastWarDay = state.dayCount;
      return;
    }
  }
  // Peace: the winning side demands one occupied province, the losing side offers one, and tired sides accept white peace.
  for (const war of state.wars.filter(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)))) {
    if (state.dayCount - (c.lastPeaceAsk || -999) < 45) continue;
    const enemySide = war.attackers.includes(c.id) ? war.defenders : war.attackers;
    const enemy = enemySide.map(id => getCountry(state, id)).find(x => x && !x.defeated);
    if (!enemy) continue;
    const margin = accSideMargin(state, war, c.id);
    const occupiedByMe = war.attackers.includes(c.id) ? war.occupiedA : war.occupiedD;
    const occupiedByEnemy = war.attackers.includes(c.id) ? war.occupiedD : war.occupiedA;
    const warDays = state.dayCount - war.startDay;
    let terms = null, proposer = null, accepter = null;
    const capitalLost = occupiedByEnemy.includes(c.capital);
    if ((margin < -5 || (capitalLost && margin < -2)) && occupiedByEnemy.length) {
      // I am losing: the enemy proposes and I accept ceding occupied provinces (never the capital).
      // When the capital has fallen or defeat is overwhelming, offer more land at once to end the war sooner.
      const nonCap = occupiedByEnemy.filter(pid => state.provinces[pid] && !state.provinces[pid].capital && state.provinces[pid].owner === c.id);
      const offeredList = ((capitalLost && margin < -4) || margin < -10) && nonCap.length > 1 ? nonCap.slice(0, 2) : [nonCap[0] || occupiedByEnemy.find(pid => state.provinces[pid] && !state.provinces[pid].capital) || occupiedByEnemy[0]];
      terms = { transfer: offeredList, reparations: 0 }; proposer = enemy.id; accepter = c.id;
    } else if (margin > 5 && occupiedByMe.length) {
      // I am winning: demand several occupied provinces when the victory is clear, plus reparations from a rich enemy.
      const sorted = occupiedByMe.filter(pid => state.provinces[pid]).sort((a, b) => (Number(state.provinces[a].capital) - Number(state.provinces[b].capital)) || provinceSwapValue(state, b) - provinceSwapValue(state, a));
      const want = margin > 14 ? 3 : margin > 9 ? 2 : 1;
      let demand = sorted.filter(pid => !state.provinces[pid].capital).slice(0, want);
      if (!demand.length) demand = [sorted[0]];
      const rep = margin > 8 && enemy.treasury > 90 ? Math.min(150, Math.round(enemy.treasury * 0.2 / 10) * 10) : 0;
      terms = { transfer: demand, reparations: rep }; proposer = c.id; accepter = enemy.id;
      // A rival that is still strong refuses harsh terms; step the demand down to what it will sign.
      if (!evaluatePeace(state, war, proposer, accepter, terms).accept) {
        const adjusted = aiPeaceTerms(state, war, proposer, accepter, terms);
        if (!adjusted) continue;
        terms = adjusted;
      }
    } else if (margin < -3 || c.warExhaustion > 45 || (warDays > 720 && margin < 4) || (warDays > 1080)) {
      terms = { transfer: [], reparations: 0 }; proposer = enemy.id, accepter = c.id;
      if (margin > 2) { proposer = c.id; accepter = enemy.id; }
    }
    if (!terms) continue;
    const ev = evaluatePeace(state, war, proposer, accepter, terms);
    if (!ev.accept) continue;
    c.lastPeaceAsk = state.dayCount;
    if (accepter === c.id) aiNote(state, c, 'peace_seek', { target: enemy.name, reason: capitalLost ? GS_AI_REASONS.capital_threat.text : (margin < -4 ? GS_AI_REASONS.losing_war.text : GS_AI_REASONS.war_exhaustion.text) });
    if (isHumanSeat(state, enemy.id)) {
      state.diplomacy.offers = state.diplomacy.offers || [];
      const key = [war.id, proposer, accepter, (terms.transfer || []).join(',')].join('|');
      if (!state.diplomacy.offers.some(o => o.kind === 'peace' && o.warId === war.id && o.proposer === proposer && o.accepter === accepter && ((o.terms?.transfer || []).join(',') === (terms.transfer || []).join(',')))) {
        state.diplomacy.offers.push({ id: 'O' + (state.nextId.notification++), kind: 'peace', from: proposer, to: enemy.id, warId: war.id, terms, proposer, accepter, day: state.dayCount });
        const text = terms.transfer.length ? `${getCountry(state, proposer)?.name} offers peace and demands ${terms.transfer.map(pid => state.provinces[pid]?.name || pid).join(', ')}.` : `${getCountry(state, proposer)?.name} offers a white peace.`;
        notify(state, enemy.id, 'diplomacy', `${text} Open Diplomacy to answer.`, terms.transfer.length ? { key: 'notify.peaceDemandOffer', vars: { country: getCountry(state, proposer)?.name, provinces: terms.transfer.map(pid => state.provinces[pid]?.name || pid).join(', ') } } : { key: 'notify.whitePeaceOffer', vars: { country: getCountry(state, proposer)?.name } });
        void key;
      }
    } else {
      applyPeace(state, war, proposer, accepter, terms);
    }
    return;
  }
}

// 1.8.0 AI diplomacy: strategic alliance reviews, secret pacts, war calls, sanctions, ultimatums and peace congresses.
export function aiDiplomacyAdvanced(state, c) {
  if (!c || c.defeated) return;
  const others = Object.values(state.countries).filter(o => o.id !== c.id && !o.defeated);
  const isWar = areAtWarAny(state, c.id);
  // Treaty review: pacts with hostile or rival courts are cancelled once they no longer serve the realm.
  if (state.dayCount - (c.lastPactReviewDay || -999) > 240) {
    c.lastPactReviewDay = state.dayCount;
    for (const tr of (state.diplomacy.treaties || []).slice()) {
      if (tr.a !== c.id && tr.b !== c.id) continue;
      if (tr.secret || tr.harness) continue;
      const otherId = tr.a === c.id ? tr.b : tr.a;
      if (!state.countries[otherId] || state.countries[otherId].defeated) continue;
      const rel = getRelation(state, c.id, otherId);
      const rival = areRivals(state, c.id, otherId);
      const hostile = rel <= -30 || rival;
      if (!hostile) continue;
      const light = ['non_aggression', 'trade_agreement', 'military_access', 'strategic_partnership', 'trade_company', 'infrastructure_pact'].includes(tr.type);
      const heavy = ['alliance', 'defensive_pact', 'federation'].includes(tr.type) && rel <= -50;
      if (!light && !heavy) continue;
      if (c.personality === 'defensive' || c.personality === 'isolationist') continue;
      cancelTreaty(state, c.id, otherId, tr.type);
    }
  }
  // Dissolve a strategic alliance that has gone cold or hostile.
  if (state.dayCount - (c.lastAllianceReviewDay || -999) > 540) {
    for (const t of (state.diplomacy.treaties || []).slice()) {
      if (!['alliance', 'defensive_pact', 'federation'].includes(t.type)) continue;
      if (t.a !== c.id && t.b !== c.id) continue;
      const otherId = t.a === c.id ? t.b : t.a;
      const other = state.countries[otherId];
      if (!other || other.defeated || other.isRebel || areAtWar(state, c.id, otherId)) continue;
      const rel = getRelation(state, c.id, otherId), trust = state.diplomacy.trust[pairKey(c.id, otherId)] || 50;
      if ((rel < -5 && trust < 42) || (t.secret && isWar && rel < 10)) {
        c.lastAllianceReviewDay = state.dayCount;
        cancelTreaty(state, c.id, otherId, t.type);
        break;
      }
    }
  }
  if (c.civilWar) return;
  // 1.9.0 vassal management: privileges calm a restless vassal; loyal wealthy vassals pay tribute.
  if (state.dayCount - (c.lastVassalActionDay || -999) > 180) {
    for (const vid of vassalsOf(state, c.id)) {
      const v = state.countries[vid]; if (!v || v.defeated) continue;
      if ((v.libertyDesire || 0) >= 55) {
        const r = grantVassalPrivileges(state, c.id, vid, true);
        if (r.ok) { c.lastVassalActionDay = state.dayCount; aiNote(state, c, 'vassal_privileges', { vassal: v.name }); break; }
      } else if ((v.libertyDesire || 0) < 35 && (v.treasury || 0) > 130 && c.treasury > 80 && c.personality !== 'diplomatic') {
        const r = demandVassalTribute(state, c.id, vid, true);
        if (r.ok) { c.lastVassalActionDay = state.dayCount; aiNote(state, c, 'vassal_tribute', { vassal: v.name, amount: r.amount }); break; }
      }
    }
  }
  // 1.9.0: protect important trade routes by aiding a trade partner under attack.
  if (state.dayCount - (c.lastTradeProtectDay || -999) > 180 && c.treasury > 140) {
    const partners = others.filter(o => !areAtWar(state, c.id, o.id) && getRelation(state, c.id, o.id) >= 10 && areAtWarAny(state, o.id) && state.diplomacy.treaties.some(t => t.type === 'trade_agreement' && ((t.a === c.id && t.b === o.id) || (t.b === c.id && t.a === o.id))));
    for (const o of partners.slice(0, 2)) {
      const res = sendAid(state, c.id, o.id, 40, true);
      if (res.ok) { c.lastTradeProtectDay = state.dayCount; aiNote(state, c, 'trade_aid', { target: o.name }); break; }
    }
  }
  // Secret treaties with a friendly court that is not yet an open ally.
  if (state.dayCount - (c.lastSecretTreatyDay || -999) > 500 && !isWar && c.treasury > 90 && ['diplomatic', 'opportunistic', 'economic', 'traditionalist', 'defensive'].includes(c.personality)) {
    const cands = others.filter(o => o.personality !== 'isolationist' && !areAtWar(state, c.id, o.id) && !areRivals(state, c.id, o.id))
      .filter(o => !(state.diplomacy.treaties || []).some(t => !t.secret && t.type === 'alliance' && ((t.a === c.id && t.b === o.id) || (t.b === c.id && t.a === o.id))))
      .filter(o => (state.diplomacy.trust[pairKey(c.id, o.id)] || 50) >= 46 && getRelation(state, c.id, o.id) >= 20)
      .sort((a, b) => militaryStrength(state, b.id) - militaryStrength(state, a.id));
    for (const o of cands.slice(0, 2)) {
      let signed = false;
      for (const type of ['defensive_pact', 'military_access', 'non_aggression']) {
        if ((state.diplomacy.treaties || []).some(t => t.type === type && ((t.a === c.id && t.b === o.id) || (t.b === c.id && t.a === o.id)))) continue;
        const res = signSecretTreaty(state, c.id, o.id, type, true);
        if (res.ok) { c.lastSecretTreatyDay = state.dayCount; signed = true; break; }
      }
      if (signed) break;
    }
  }
  // Call allies, defensive partners and vassals into an ongoing war.
  if (isWar && state.dayCount - (c.lastWarCallDay || -999) > 90 && c.influence >= 5) {
    for (const war of state.wars.filter(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)))) {
      const foeId = (war.attackers.includes(c.id) ? war.defenders : war.attackers)[0];
      if (!foeId) continue;
      const partners = [...new Set([...alliancePartners(state, c.id), ...vassalsOf(state, c.id)])].filter(id => !isHumanSeat(state, id) && !war.attackers.includes(id) && !war.defenders.includes(id));
      let called = false;
      for (const pid of partners.slice(0, 3)) {
        if (!evaluateWarCall(state, c.id, pid, foeId).accept) continue;
        const res = inviteToWar(state, c.id, pid, foeId, true);
        if (res.ok) { called = true; break; }
      }
      if (called) { c.lastWarCallDay = state.dayCount; break; }
    }
  }
  // Sanctions against rivals and hostile realms.
  if (state.dayCount - (c.lastSanctionDay || -999) > 420 && c.influence >= 16 && c.personality !== 'isolationist' && state.dayCount > 180) {
    const targets = others.filter(o => !areAtWar(state, c.id, o.id) && !hasSanctionBetween(state, c.id, o.id) && (areRivals(state, c.id, o.id) || getRelation(state, c.id, o.id) <= -18))
      .sort((a, b) => getRelation(state, c.id, a.id) - getRelation(state, c.id, b.id));
    if (targets.length) { imposeSanctions(state, c.id, targets[0].id, true); c.lastSanctionDay = state.dayCount; }
  }
  // Ultimatums from stronger aggressive courts. They may be sent while another war is being fought,
  // as long as the court can pay the 10 influence cost and the home front is steady.
  if (state.dayCount - (c.lastUltimatumSentDay || -999) > 300 && state.dayCount > 240 && c.influence >= 10 && ['expansionist', 'militaristic', 'opportunistic', 'ambitious'].includes(c.personality) && c.stability > 35 && (c.warExhaustion || 0) < 35) {
    const neigh = others.filter(o => !areAtWar(state, c.id, o.id) && getRelation(state, c.id, o.id) < 12)
      .filter(o => !['alliance', 'federation', 'defensive_pact', 'guarantee', 'non_aggression'].some(t => hasTreaty(state, t, c.id, o.id)))
      .filter(o => shareBorder(state, c.id, o.id));
    for (const o of neigh.slice(0, 4)) {
      const provs = countryProvinces(state, o.id).filter(p => !p.capital && p.controller === o.id).filter(p => {
        const pg = state.world?.provinces?.find(x => x.id === p.id); if (!pg) return false;
        return countryProvinces(state, c.id).some(q => { const g = state.world?.provinces?.find(x => x.id === q.id); return g && (g.neighbors || []).some(ni => state.world.provinces[ni]?.id === p.id); });
      });
      if (provs.length && evaluateUltimatum(state, c.id, o.id, { type: 'province', provinceId: provs[0].id }).accept) {
        const res = sendUltimatum(state, c.id, o.id, { type: 'province', provinceId: provs[0].id }, true);
        if (res.ok) { c.lastUltimatumSentDay = state.dayCount; aiNote(state, c, (res.pending || res.accepted) ? 'ultimatum_sent' : 'ultimatum_defied', { target: o.name }); break; }
      }
      if (o.treasury >= 40 && evaluateUltimatum(state, c.id, o.id, { type: 'gold', gold: 60 }).accept) {
        const res = sendUltimatum(state, c.id, o.id, { type: 'gold', gold: Math.min(120, Math.round(o.treasury * 0.3)) }, true);
        if (res.ok) { c.lastUltimatumSentDay = state.dayCount; aiNote(state, c, (res.pending || res.accepted) ? 'ultimatum_sent' : 'ultimatum_defied', { target: o.name }); break; }
      }
    }
  }
  // Respected courts convene multi-party peace congresses when foreign wars rage.
  // The congress costs 100 gold and 14 influence, can meet only once a year and never settles the host's own wars.
  if (state.dayCount - (c.lastCongressHostDay || -999) > 400 && c.treasury > 200 && c.influence >= 14 && ['diplomatic', 'balanced', 'traditionalist', 'economic', 'stability', 'technological'].includes(c.personality)) {
    const foreignWars = state.wars.filter(w => !w.ended && !w.civil && !w.attackers.includes(c.id) && !w.defenders.includes(c.id));
    if (foreignWars.length >= 1 && state.dayCount - (state.diplomacy.lastCongressDay ?? -999) >= 365) {
      const res = openPeaceCongress(state, c.id, true);
      if (res && res.ok) {
        c.lastCongressHostDay = state.dayCount;
        aiNote(state, c, 'congress_hosted', { participants: Math.max(0, (res.congress?.participants?.length || 1) - 1), settled: res.settled || 0 });
      }
    }
  }
}

// True when two realms share a land border (used for AI war and purchase decisions).
export function shareBorder(state, a, b) {
  for (const p of countryProvinces(state, a)) {
    const geo = state.world?.provinces?.find(g => g.id === p.id);
    if (!geo) continue;
    for (const ni of geo.neighbors) {
      const g2 = state.world.provinces[ni];
      const q = g2 ? state.provinces[g2.id] : null;
      if (q && (q.owner === b || q.controller === b)) return true;
    }
  }
  return false;
}

// ------------------------------------------------------------------ 1.8.0: secret treaties, war calls, ultimatums, sanctions and peace congresses
// Secret treaties are stored like normal treaties but stay hidden from third realms until exposed by spies or revealed by war.
export const SECRET_TREATY_TYPES = ['non_aggression', 'military_access', 'defensive_pact', 'alliance']; 
export function isTreatyVisible(state, treaty, viewerId) {
  if (!treaty) return false;
  if (!treaty.secret) return true;
  if (!viewerId) return false;
  return treaty.a === viewerId || treaty.b === viewerId || (treaty.revealedTo || []).includes(viewerId);
}
export function getSecretTreaties(state, cid) {
  return (state.diplomacy.treaties || []).filter(t => t.secret && (t.a === cid || t.b === cid));
}
export function signSecretTreaty(state, from, to, type, silent = false) {
  const a = getCountry(state, from), b = getCountry(state, to);
  if (!a || !b || from === to) return { ok: false, reason: 'Invalid realm.' };
  if (!SECRET_TREATY_TYPES.includes(type)) return { ok: false, reason: 'That treaty cannot be signed in secret.' };
  if (haveWar(state, from, to)) return { ok: false, reason: 'We are at war.' };
  if (state.diplomacy.treaties.some(t => (t.type === type || (type === 'alliance' && t.type === 'defensive_pact' && false)) && ((t.a === from && t.b === to) || (t.a === to && t.b === from)))) return { ok: false, reason: 'Already signed.' };
  if (areRivals(state, from, to) || b.personality === 'isolationist') return { ok: false, reason: 'They will not treat in secret.' };
  const rel = getRelation(state, from, to), trust = state.diplomacy.trust[pairKey(from, to)] || 50;
  const needRel = type === 'alliance' ? 26 : type === 'defensive_pact' ? 22 : type === 'military_access' ? 18 : 8;
  const needTrust = type === 'alliance' ? 50 : type === 'defensive_pact' ? 46 : type === 'military_access' ? 44 : 36;
  const threatened = state.wars.some(w => !w.ended && w.defenders.includes(to));
  const score = rel + (trust - 50) + favorBonus(state, from, to) + (threatened ? 14 : 0) + (getReputation(a) - 50) * 0.2 - memoryPenalty(state, from, to);
  const accept = rel >= needRel && trust >= needTrust && score >= (type === 'alliance' ? 12 : 4) && (type !== 'alliance' || b.personality !== 'expansionist' || threatened || rel >= 40);
  if (!accept) return { ok: false, reason: 'They decline a secret pact.' };
  const cost = { gold: 30, influence: 8 };
  if (!canPayCost(a, cost)) return { ok: false, reason: 'Not enough gold or influence.' };
  payCost(state, a, cost);
  const treaty = { id: 'T' + state.nextId.treaty++, type, a: from, b: to, since: dateKey(state.date), sinceDay: state.dayCount, secret: true, revealedTo: [from, to] };
  state.diplomacy.treaties.push(treaty);
  setRelation(state, from, to, 6); setTrust(state, from, to, 8);
  if (!silent) {
    if (isHumanSeat(state, to)) notify(state, to, 'diplomacy', `${a.name} signed a secret ${TREATY_NAMES[type]} with your realm.`, { key: 'notify.secretTreatySigned', vars: { country: a.name, treaty: TREATY_NAMES[type] } });
    if (isHumanSeat(state, from)) notify(state, from, 'good', `A secret ${TREATY_NAMES[type]} with ${b.name} was signed.`, { key: 'notify.secretTreatyOwn', vars: { country: b.name, treaty: TREATY_NAMES[type] } });
  }
  return { ok: true, treaty, cost, secret: true };
}
// When war breaks out, secret treaties between the warring sides and their partners come to light.
export function revealSecretTreaties(state, aId, bId) {
  for (const t of state.diplomacy.treaties || []) {
    if (!t.secret) continue;
    if ((t.a === aId || t.b === aId) && (t.a === bId || t.b === bId)) { t.secret = false; addHistory(state, { type: 'diplomacy', countryId: aId, text: `A secret ${TREATY_NAMES[t.type]} between ${getCountry(state, t.a)?.name} and ${getCountry(state, t.b)?.name} was revealed.`, importance: 2, key: 'history.secretTreatyRevealed', vars: { a: getCountry(state, t.a)?.name, b: getCountry(state, t.b)?.name, treaty: TREATY_NAMES[t.type] } }); }
  }
}

// Call an ally, defensive partner or federation member into an existing war.
export function evaluateWarCall(state, inviterId, allyId, targetId) {
  const inviter = getCountry(state, inviterId), ally = getCountry(state, allyId), target = getCountry(state, targetId);
  if (!inviter || !ally || !target) return { accept: false, reason: 'Unknown realm.' };
  if (allyId === targetId || allyId === inviterId) return { accept: false, reason: 'Invalid realm.' };
  if (!areAtWar(state, inviterId, targetId)) return { accept: false, reason: 'You are not at war with that realm.' };
  if (areAtWar(state, allyId, targetId)) return { accept: false, reason: 'They are already at war with that realm.' };
  const tied = hasTreaty(state, 'alliance', inviterId, allyId) || hasTreaty(state, 'defensive_pact', inviterId, allyId) || hasTreaty(state, 'federation', inviterId, allyId);
  if (!tied) return { accept: false, reason: 'Only an ally, defensive partner or federation member can be called to war.' };
  if (['alliance', 'federation', 'defensive_pact', 'guarantee', 'non_aggression'].some(t => hasTreaty(state, t, allyId, targetId))) return { accept: false, reason: 'They are bound by a treaty to that realm.' };
  if (isVassalOf(state, allyId, targetId) || isVassalOf(state, inviterId, allyId)) return { accept: false, reason: 'Oaths of vassalage forbid it.' };
  const rel = getRelation(state, inviterId, allyId);
  const favors = favorBonus(state, inviterId, allyId);
  let score = 18 + rel * 0.4 + favors * 1.2 + (tied ? 10 : 0) + (areRivals(state, allyId, targetId) ? 12 : 0) - (ally.warExhaustion || 0) * 0.5 - (ally.personality === 'isolationist' ? 35 : 0) - (['defensive', 'traditionalist'].includes(ally.personality) ? 4 : 0);
  if (['expansionist', 'militaristic', 'opportunistic'].includes(ally.personality)) score += 8;
  if (areAtWarAny(state, allyId)) score -= 10;
  if (getReputation(inviter) < 30) score -= 8;
  if (memoryPenalty(state, inviterId, allyId) > 0) score -= 12;
  const accept = score >= 16;
  return { accept, score: Math.round(score * 10) / 10, reason: accept ? 'Accepted.' : 'They decline the call to arms.' };
}
export function joinWar(state, cid, warId, inviterId = null, silent = false) {
  const war = state.wars.find(w => w.id === warId && !w.ended);
  const c = getCountry(state, cid);
  if (!war || !c) return { ok: false, reason: 'War not found.' };
  if (war.attackers.includes(cid) || war.defenders.includes(cid)) return { ok: false, reason: 'Already in this war.' };
  const useSide = inviterId && war.defenders.includes(inviterId) ? 'defenders' : inviterId && war.attackers.includes(inviterId) ? 'attackers' : (areRivals(state, cid, war.defenders[0]) ? 'attackers' : 'defenders');
  war[useSide].push(cid);
  c.lastWarStartDay = state.dayCount;
  addHistory(state, { type: 'war', countryId: cid, text: `${c.name} entered the war on the side of the ${useSide === 'attackers' ? 'attackers' : 'defenders'}.`, importance: 3, key: 'history.joinedWar', vars: { country: c.name, side: useSide === 'attackers' ? 'attackers' : 'defenders' } });
  const foe = useSide === 'attackers' ? war.defenders[0] : war.attackers[0];
  const foeC = getCountry(state, foe);
  if (foeC) notify(state, foeC.id, 'warn', `${c.name} joined the war against you.`, { key: 'notify.enemyJoinedWar', vars: { country: c.name } });
  if (inviterId && !isHumanSeat(state, inviterId) && !silent) notify(state, inviterId, 'good', `${c.name} answered your call to arms.`, { key: 'notify.allyJoinedWar', vars: { country: c.name } });
  if (isHumanSeat(state, cid) && !silent) notify(state, cid, 'info', `Your realm entered the war on the side of the ${useSide === 'attackers' ? 'attackers' : 'defenders'}.`, { key: 'notify.joinedWar', vars: { side: useSide === 'attackers' ? 'attackers' : 'defenders' } });
  return { ok: true, war, side: useSide };
}
export function inviteToWar(state, inviterId, allyId, targetId, silent = false) {
  const inviter = getCountry(state, inviterId), ally = getCountry(state, allyId), target = getCountry(state, targetId);
  const war = warBetween(state, inviterId, targetId);
  if (!war) return { ok: false, reason: 'You are not at war with that realm.' };
  const ev = evaluateWarCall(state, inviterId, allyId, targetId);
  if (!ev.accept) {
    if (inviter && ally) { setRelation(state, inviterId, allyId, -3); if (isHumanSeat(state, inviterId) && !silent) notify(state, inviterId, 'warn', `${ally.name} declined the call to arms.`, { key: 'notify.warCallDeclined', vars: { country: ally.name } }); }
    return { ok: false, accepted: false, reason: ev.reason, score: ev.score };
  }
  if (isHumanSeat(state, allyId) && !silent) {
    state.diplomacy.offers = state.diplomacy.offers || [];
    if (!state.diplomacy.offers.some(o => o.kind === 'war_call' && o.warId === war.id && o.from === inviterId)) {
      state.diplomacy.offers.push({ id: 'O' + (state.nextId.notification++), kind: 'war_call', from: inviterId, to: allyId, warId: war.id, targetId, day: state.dayCount });
      notify(state, allyId, 'diplomacy', `${inviter.name} calls you to war against ${target.name}. Open Diplomacy to answer.`, { key: 'notify.warCallOffer', vars: { country: inviter.name, target: target.name } });
    }
    return { ok: true, offered: true, warId: war.id };
  }
  return joinWar(state, allyId, war.id, inviterId, silent);
}
export function respondWarCall(state, offerId, accept) {
  state.diplomacy.offers = state.diplomacy.offers || [];
  const offer = state.diplomacy.offers.find(o => o.id === offerId && o.kind === 'war_call');
  if (!offer) return { ok: false, reason: 'Offer not found.' };
  state.diplomacy.offers = state.diplomacy.offers.filter(o => o.id !== offerId);
  if (!accept) { setRelation(state, offer.from, offer.to, -6); setTrust(state, offer.from, offer.to, -8); return { ok: true, accepted: false }; }
  return joinWar(state, offer.to, offer.warId, offer.from);
}

// Ultimatums combine a real demand with a deadline. A defied ultimatum damages relations and can lead to war.
export const ULTIMATUM_DEADLINE_DAYS = 60;
export function validateUltimatumTerms(state, fromId, targetId, terms = {}) {
  const target = getCountry(state, targetId);
  if (!target || fromId === targetId) return { ok: false, reason: 'Choose another realm.' };
  if (areAtWar(state, fromId, targetId)) return { ok: false, reason: 'You are already at war with this realm.' };
  if (terms.type === 'province') {
    const p = state.provinces[terms.provinceId];
    if (!p) return { ok: false, reason: 'Choose a province to demand.' };
    if (p.owner !== targetId || p.controller !== targetId) return { ok: false, reason: 'That province is not held by the other realm.' };
    if (p.capital || target.capital === p.id) return { ok: false, reason: 'A capital province is never surrendered by ultimatum.' };
    if (countryProvinces(state, targetId).length <= 1) return { ok: false, reason: 'A realm will not give away its last province.' };
    return { ok: true, terms: { type: 'province', provinceId: p.id } };
  }
  if (terms.type === 'gold') {
    const gold = Math.max(20, Math.min(300, Math.round(Number(terms.gold) || 0)));
    if (gold < 20) return { ok: false, reason: 'Demand at least 20 gold.' };
    return { ok: true, terms: { type: 'gold', gold } };
  }
  return { ok: false, reason: 'Unknown ultimatum demand.' };
}
export function evaluateUltimatum(state, fromId, targetId, terms = {}) {
  const from = getCountry(state, fromId), target = getCountry(state, targetId);
  if (!from || !target || fromId === targetId) return { accept: false, reason: 'Invalid realm.' };
  const mine = militaryStrength(state, fromId) + alliancePartners(state, fromId).reduce((n, id) => n + militaryStrength(state, id) * 0.55, 0);
  const theirs = militaryStrength(state, targetId) + alliancePartners(state, targetId).reduce((n, id) => n + militaryStrength(state, id) * 0.6, 0);
  const guaranteed = Object.values(state.countries).some(o => o.id !== targetId && o.id !== fromId && !o.defeated && hasTreaty(state, 'guarantee', targetId, o.id));
  const exhausted = (target.warExhaustion || 0) > 30 || areAtWarAny(state, targetId) || target.stability < 42 || ['Recession', 'Depression'].includes(target.cycle?.phase);
  let ratioNeeded = terms.type === 'province' ? 1.75 : 1.35;
  if (guaranteed) ratioNeeded += 0.35;
  if (exhausted) ratioNeeded -= 0.4;
  if (areRivals(state, fromId, targetId)) ratioNeeded += 0.3;
  if (['defensive', 'traditionalist'].includes(target.personality)) ratioNeeded -= 0.05;
  if (['expansionist', 'militaristic', 'opportunistic', 'ambitious'].includes(target.personality)) ratioNeeded += 0.25;
  if (favorBonus(state, fromId, targetId) >= 6) ratioNeeded -= 0.2;
  if (getReputation(from) < 35) ratioNeeded += 0.15;
  ratioNeeded = Math.max(0.8, ratioNeeded);
  const ratio = mine / Math.max(1, theirs);
  const accept = ratio >= ratioNeeded;
  return { accept, ratio: Math.round(ratio * 100) / 100, ratioNeeded: Math.round(ratioNeeded * 100) / 100, reason: accept ? 'Accepted.' : 'They defy the ultimatum.' };
}
function resolveUltimatum(state, ult, accept, silent = false) {
  if (!ult || ult.status !== 'pending') return { ok: false, reason: 'Ultimatum not found.' };
  const from = getCountry(state, ult.from), to = getCountry(state, ult.to);
  if (!from || !to) return { ok: false, reason: 'Unknown realm.' };
  ult.resolvedDay = state.dayCount;
  from.lastUltimatumDay = state.dayCount; to.lastUltimatumDay = state.dayCount;
  if (accept) {
    ult.status = 'accepted';
    const terms = ult.terms || {};
    addDiplomaticHistory(state, from.id, to.id, 'ultimatum', `${to.name} accepted the ultimatum of ${from.name}.`, { key: 'history.ultimatumAccepted', vars: { a: from.name, b: to.name, demand: terms.type === 'province' ? (state.provinces[terms.provinceId]?.name || '') : `${terms.gold || 0} gold` }, importance: 3 });
    if (terms.type === 'province') {
      const p = state.provinces[terms.provinceId];
      if (!p || p.owner !== to.id || p.controller !== to.id) { ult.status = 'void'; setRelation(state, from.id, to.id, -15); return { ok: false, accepted: false, reason: 'The province is no longer held by the target.' }; }
      p.owner = from.id; p.controller = from.id; p.occupiedSince = null; p.controlSince = state.dayCount; p.siege = null; p.resistance = 0;
      addProvinceHistory(state, p, 'ownership', `${p.name} was ceded to ${from.name} under an ultimatum.`, { key: 'province.ultimatumCeded', vars: { province: p.name, from: to.name, to: from.name } });
      addHistory(state, { type: 'diplomacy', countryId: from.id, text: `${to.name} yielded ${p.name} to ${from.name} under an ultimatum.`, importance: 3, key: 'history.ultimatumAccepted', vars: { a: from.name, b: to.name, demand: p.name } });
      addHistory(state, { type: 'diplomacy', countryId: to.id, text: `${to.name} yielded ${p.name} to ${from.name} under an ultimatum.`, importance: 2, key: 'history.ultimatumAcceptedTarget', vars: { a: from.name, b: to.name, demand: p.name } });
    } else {
      const pay = Math.min(Math.max(0, to.treasury), Math.round(terms.gold || 0));
      to.treasury -= pay; from.treasury += pay;
      addHistory(state, { type: 'diplomacy', countryId: from.id, text: `${to.name} paid ${pay} gold to ${from.name} under an ultimatum.`, importance: 2, key: 'history.ultimatumGold', vars: { a: from.name, b: to.name, gold: pay } });
    }
    to.stability = clampNum((to.stability || 50) - 3, 0, 100); to.prestige = Math.max(0, (to.prestige || 0) - 4);
    from.prestige = (from.prestige || 0) + 4; from.legitimacy = clampNum((from.legitimacy || 55) + 1, 0, 100);
    setRelation(state, from.id, to.id, -22); setTrust(state, from.id, to.id, -12);
    changeReputation(state, from, -2, 'issued an ultimatum');
    if (isHumanSeat(state, from.id) && !silent) notify(state, from.id, 'good', `${to.name} accepted your ultimatum.`, { key: 'notify.ultimatumAccepted', vars: { country: to.name } });
    if (isHumanSeat(state, to.id) && !silent) notify(state, to.id, 'warn', `${from.name} forced your realm to yield to an ultimatum.`, { key: 'notify.ultimatumForced', vars: { country: from.name } });
    return { ok: true, accepted: true };
  }
  ult.status = 'rejected';
  setRelation(state, from.id, to.id, -30); setTrust(state, from.id, to.id, -15);
  from.prestige = Math.max(0, (from.prestige || 0) - 2);
  addMemory(state, from.id, to.id, 'ultimatum', `${to.name} defied an ultimatum from ${from.name}.`, 10, 8);
  addHistory(state, { type: 'diplomacy', countryId: from.id, text: `${to.name} defied the ultimatum of ${from.name}.`, importance: 3, key: 'history.ultimatumRejected', vars: { a: from.name, b: to.name } });
  addHistory(state, { type: 'diplomacy', countryId: to.id, text: `${to.name} defied the ultimatum of ${from.name}.`, importance: 2, key: 'history.ultimatumRejectedTarget', vars: { a: from.name, b: to.name } });
  addDiplomaticHistory(state, from.id, to.id, 'ultimatum', `${to.name} defied the ultimatum of ${from.name}.`, { key: 'history.ultimatumRejected', vars: { a: from.name, b: to.name }, importance: 3 });
  if (isHumanSeat(state, from.id) && !silent) notify(state, from.id, 'warn', `${to.name} defied your ultimatum.`, { key: 'notify.ultimatumRejected', vars: { country: to.name } });
  if (isHumanSeat(state, to.id) && !silent) notify(state, to.id, 'warn', `You defied the ultimatum of ${from.name}.`, { key: 'notify.ultimatumDefied', vars: { country: from.name } });
  // An AI ruler answers defiance with war when it is stronger and not bound by a treaty.
  const isAISender = !isHumanSeat(state, from.id) && !from.isRebel;
  if (isAISender && !from.defeated && !to.defeated && !areAtWar(state, from.id, to.id) && !hasTreaty(state, 'non_aggression', from.id, to.id)) {
    const ratio = militaryStrength(state, from.id) / Math.max(1, militaryStrength(state, to.id));
    if (ratio >= 1.15) declareWar(state, from.id, to.id, { reason: 'Rejected ultimatum', warGoal: 'conquest', objective: to.capital });
  }
  return { ok: true, accepted: false };
}
export function sendUltimatum(state, fromId, targetId, terms = {}, silent = false) {
  const from = getCountry(state, fromId), target = getCountry(state, targetId);
  if (!from || !target || fromId === targetId) return { ok: false, reason: 'Invalid realm.' };
  if (from.civilWar) return { ok: false, reason: 'A realm in civil war cannot issue ultimatums.' };
  if (state.dayCount - (from.lastUltimatumDay ?? -999) < 180) return { ok: false, reason: 'Your court needs 180 days before another ultimatum.' };
  const valid = validateUltimatumTerms(state, fromId, targetId, terms);
  if (!valid.ok) return { ok: false, reason: valid.reason };
  const cost = { influence: 10 };
  if (!canPayCost(from, cost)) return { ok: false, reason: 'Not enough influence.' };
  payCost(state, from, cost);
  state.diplomacy.ultimatums = state.diplomacy.ultimatums || [];
  const ult = { id: 'U' + (state.nextId.ultimatum = (state.nextId.ultimatum || 0) + 1), from: fromId, to: targetId, terms: valid.terms, day: state.dayCount, deadlineDay: state.dayCount + ULTIMATUM_DEADLINE_DAYS, status: 'pending' };
  state.diplomacy.ultimatums.push(ult);
  if (state.diplomacy.ultimatums.length > 40) state.diplomacy.ultimatums.shift();
  if (isHumanSeat(state, targetId) && !silent) {
    notify(state, targetId, 'warn', `${from.name} delivered an ultimatum with a deadline of 60 days. Open Diplomacy to answer.`, { key: 'notify.ultimatumReceived', vars: { country: from.name } });
    return { ok: true, pending: true, ultimatum: ult, evaluation: evaluateUltimatum(state, fromId, targetId, valid.terms), cost };
  }
  const ev = evaluateUltimatum(state, fromId, targetId, valid.terms);
  const res = resolveUltimatum(state, ult, ev.accept, silent);
  return { ok: true, accepted: !!res.accepted, ultimatum: ult, evaluation: ev, cost };
}
export function respondUltimatum(state, ultimatumId, accept, silent = false) {
  const ult = (state.diplomacy.ultimatums || []).find(u => u.id === ultimatumId && u.status === 'pending');
  if (!ult) return { ok: false, reason: 'Ultimatum not found.' };
  return resolveUltimatum(state, ult, !!accept, silent);
}
export function processUltimatumsMonth(state) {
  for (const ult of state.diplomacy.ultimatums || []) {
    if (ult.status === 'pending' && state.dayCount >= ult.deadlineDay) resolveUltimatum(state, ult, false, true);
  }
  state.diplomacy.ultimatums = (state.diplomacy.ultimatums || []).filter(u => u.status === 'pending' || (state.dayCount - (u.resolvedDay ?? u.day) < 400));
}

// Diplomatic sanctions: real trade costs for both sides, no free damage.
export const SANCTION_TRADE_HIT = 0.06;
export function sanctionsOn(state, cid) { return (state.diplomacy.sanctions || []).filter(s => s.target === cid); }
export function sanctionsBy(state, cid) { return (state.diplomacy.sanctions || []).filter(s => s.from === cid); }
export function hasSanctionBetween(state, a, b) { return (state.diplomacy.sanctions || []).some(s => (s.from === a && s.target === b) || (s.from === b && s.target === a)); }
export function imposeSanctions(state, fromId, targetId, silent = false) {
  const from = getCountry(state, fromId), target = getCountry(state, targetId);
  if (!from || !target || fromId === targetId) return { ok: false, reason: 'Invalid realm.' };
  if (from.civilWar) return { ok: false, reason: 'A realm in civil war cannot impose sanctions.' };
  if (areAtWar(state, fromId, targetId)) return { ok: false, reason: 'You are already at war with this realm.' };
  if (hasSanctionBetween(state, fromId, targetId)) return { ok: false, reason: 'Sanctions are already in force between these realms.' };
  const cost = { influence: 10 };
  if (!canPayCost(from, cost)) return { ok: false, reason: 'Not enough influence.' };
  payCost(state, from, cost);
  state.diplomacy.sanctions = state.diplomacy.sanctions || [];
  const s = { id: 'S' + (state.nextId.sanction = (state.nextId.sanction || 0) + 1), from: fromId, target: targetId, day: state.dayCount };
  state.diplomacy.sanctions.push(s);
  setRelation(state, fromId, targetId, -8); setTrust(state, fromId, targetId, -5);
  changeReputation(state, from, -1);
  addHistory(state, { type: 'diplomacy', countryId: targetId, text: `${from.name} imposed diplomatic sanctions on ${target.name}.`, importance: 2, key: 'history.sanctionsImposed', vars: { from: from.name, target: target.name } });
  addDiplomaticHistory(state, fromId, targetId, 'sanction', `${from.name} imposed diplomatic sanctions on ${target.name}.`, { key: 'history.sanctionsImposed', vars: { from: from.name, target: target.name }, importance: 2 });
  if (isHumanSeat(state, targetId) && !silent) notify(state, targetId, 'warn', `${from.name} imposed sanctions on your realm. Trade suffers.`, { key: 'notify.sanctionsImposed', vars: { country: from.name } });
  if (isHumanSeat(state, fromId) && !silent) notify(state, fromId, 'info', `Sanctions imposed on ${target.name}.`, { key: 'notify.sanctionsOwn', vars: { country: target.name } });
  return { ok: true, sanction: s, cost };
}
export function liftSanctions(state, fromId, targetId, silent = false) {
  const arr = state.diplomacy.sanctions || [];
  const idx = arr.findIndex(s => s.from === fromId && s.target === targetId);
  if (idx < 0) return { ok: false, reason: 'No sanctions are in force.' };
  arr.splice(idx, 1);
  setRelation(state, fromId, targetId, 4);
  const from = getCountry(state, fromId), target = getCountry(state, targetId);
  if (from && target) {
    addHistory(state, { type: 'diplomacy', countryId: targetId, text: `${from.name} lifted its sanctions on ${target.name}.`, importance: 1, key: 'history.sanctionsLifted', vars: { from: from.name, target: target.name } });
    addDiplomaticHistory(state, fromId, targetId, 'sanction', `${from.name} lifted its sanctions on ${target.name}.`, { key: 'history.sanctionsLifted', vars: { from: from.name, target: target.name }, importance: 1 });
    if (!silent && isHumanSeat(state, targetId)) notify(state, targetId, 'good', `${from.name} lifted its sanctions.`, { key: 'notify.sanctionsLifted', vars: { country: from.name } });
  }
  return { ok: true };
}

// Multi-party peace congress: a neutral host invites every realm of the foreign wars and proposes a settlement.
export function congressSideWilling(state, war, cid, hostId) {
  const c = getCountry(state, cid); if (!c) return { accept: false, score: 0 };
  const exh = c.warExhaustion || 0;
  const margin = accSideMargin(state, war, cid);
  const days = state.dayCount - war.startDay;
  let score = exh * 0.8 + Math.min(30, days / 30) - Math.max(0, margin - 4) * 2.6 + favorBonus(state, hostId, cid) * 1.1 + (getReputation(getCountry(state, hostId)) - 50) * 0.25 + (c.stability < 45 ? 6 : 0) + (['defensive', 'traditionalist', 'diplomatic', 'economic', 'balanced'].includes(c.personality) ? 7 : 0) - (['expansionist', 'opportunistic', 'militaristic'].includes(c.personality) ? 6 : 0);
  return { accept: score >= 21, score: Math.round(score * 10) / 10, exhausted: Math.round(exh), margin: Math.round(margin * 10) / 10, days };
}
export function congressTermsFor(state, war) {
  recomputeWarScore(state, war);
  const ma = war.scoreA - war.scoreD;
  if (ma >= 6) {
    const occ = (war.occupiedA || []).map(pid => state.provinces[pid]).filter(p => p && !p.capital).sort((a, b) => provinceSwapValue(state, b.id) - provinceSwapValue(state, a.id)).slice(0, ma >= 12 ? 2 : 1);
    const loser = getCountry(state, war.defenders[0]);
    const rep = ma >= 9 && loser && loser.treasury > 90 ? Math.min(140, Math.round(loser.treasury * 0.18 / 10) * 10) : 0;
    if (occ.length || rep) return { winnerSide: 'attackers', terms: { transfer: occ.map(p => p.id), reparations: rep } };
  } else if (ma <= -6) {
    const occ = (war.occupiedD || []).map(pid => state.provinces[pid]).filter(p => p && !p.capital).sort((a, b) => provinceSwapValue(state, b.id) - provinceSwapValue(state, a.id)).slice(0, ma <= -12 ? 2 : 1);
    const loser = getCountry(state, war.attackers[0]);
    const rep = ma <= -9 && loser && loser.treasury > 90 ? Math.min(140, Math.round(loser.treasury * 0.18 / 10) * 10) : 0;
    if (occ.length || rep) return { winnerSide: 'defenders', terms: { transfer: occ.map(p => p.id), reparations: rep } };
  }
  return { winnerSide: null, terms: { transfer: [], reparations: 0 } };
}
export function openPeaceCongress(state, hostId, silent = false) {
  const host = getCountry(state, hostId);
  if (!host) return { ok: false, reason: 'Unknown realm.' };
  if (host.civilWar) return { ok: false, reason: 'A realm in civil war cannot host a peace congress.' };
  const cost = { gold: 100, influence: 14 };
  if (!canPayCost(host, cost)) return { ok: false, reason: 'Not enough gold or influence.' };
  const wars = state.wars.filter(w => !w.ended && !w.civil && !w.attackers.includes(hostId) && !w.defenders.includes(hostId));
  if (!wars.length) return { ok: false, reason: 'No foreign war is being fought that this congress could settle.' };
  if (state.dayCount - (state.diplomacy.lastCongressDay ?? -999) < 365) return { ok: false, reason: 'Another peace congress met within the last year.' };
  payCost(state, host, cost);
  const invited = new Set([hostId]);
  for (const w of wars) for (const id of [...w.attackers, ...w.defenders]) invited.add(id);
  const results = []; let settled = 0, offered = 0;
  for (const war of wars) {
    const aId = war.attackers.find(id => state.countries[id] && !state.countries[id].defeated);
    const dId = war.defenders.find(id => state.countries[id] && !state.countries[id].defeated);
    if (!aId || !dId) continue;
    const wa = congressSideWilling(state, war, aId, hostId), wd = congressSideWilling(state, war, dId, hostId);
    if (wa.accept && wd.accept) {
      const { winnerSide, terms } = congressTermsFor(state, war);
      const proposer = winnerSide === 'defenders' ? dId : aId;
      const accepter = proposer === aId ? dId : aId;
      const valid = validatePeaceTerms(state, war, proposer, accepter, terms);
      const finalTerms = valid.ok ? { transfer: valid.transfer, reparations: valid.reparations } : { transfer: [], reparations: 0 };
      // The human player is never bound without consent: they receive a peace offer instead.
      const humanParties = [proposer, accepter].filter(id => isHumanSeat(state, id));
      if (humanParties.length) {
        state.diplomacy.offers = state.diplomacy.offers || [];
        if (!state.diplomacy.offers.some(o => o.kind === 'peace' && o.warId === war.id && o.congress)) {
          state.diplomacy.offers.push({ id: 'O' + (state.nextId.notification++), kind: 'peace', from: proposer, to: accepter, warId: war.id, proposer, accepter, terms: finalTerms, day: state.dayCount, congress: true });
          for (const seatId of humanParties) notify(state, seatId, 'diplomacy', `${host.name} convened a peace congress and proposed terms. Open Diplomacy to answer.`, { key: 'notify.congressOffer', vars: { host: host.name } });
          offered++;
        }
        results.push({ warId: war.id, outcome: 'offered' });
        continue;
      }
      const res = applyPeace(state, war, proposer, accepter, finalTerms);
      if (res.ok !== false) { settled++; results.push({ warId: war.id, outcome: 'settled', terms: finalTerms, winnerSide }); }
    } else {
      for (const cid of [...war.attackers, ...war.defenders]) { const c = getCountry(state, cid); if (c) c.warExhaustion = clampNum((c.warExhaustion || 0) - 4, 0, 100); }
      setRelation(state, aId, dId, 4); setTrust(state, aId, dId, 3);
      results.push({ warId: war.id, outcome: 'failed', a: wa, d: wd });
    }
  }
  const congress = { id: 'CG' + (state.nextId.congress = (state.nextId.congress || 0) + 1), host: hostId, day: state.dayCount, date: formatDate(state.date), participants: [...invited], wars: results, settled, offered };
  state.diplomacy.congresses = state.diplomacy.congresses || [];
  state.diplomacy.congresses.push(congress);
  if (state.diplomacy.congresses.length > 20) state.diplomacy.congresses.shift();
  state.diplomacy.lastCongressDay = state.dayCount;
  state.diplomacy.conferenceUntil = Math.max(state.diplomacy.conferenceUntil || 0, state.dayCount + 365);
  host.prestige += 2 + settled * 3; host.legitimacy = clampNum((host.legitimacy || 55) + 1, 0, 100);
  changeReputation(state, host, 1 + settled, 'hosted a peace congress');
  addHistory(state, { type: 'diplomacy', countryId: hostId, text: `${host.name} convened a peace congress with ${invited.size - 1} participating realms; ${settled} war(s) were settled.`, importance: 4, key: 'history.congressHeld', vars: { host: host.name, n: invited.size - 1, settled } });
  if (!silent && isHumanSeat(state, hostId)) notify(state, hostId, settled ? 'good' : 'info', settled ? `Peace congress: ${settled} war(s) settled.` : 'The peace congress ended without a settlement.', { key: settled ? 'notify.congressSettled' : 'notify.congressFailed', vars: { settled } });
  return { ok: true, congress, settled, offered, results, cost };
}

// AI helper: reduce a peace demand step by step until the other side accepts it. Returns null when nothing works.
export function aiPeaceTerms(state, war, proposer, accepter, terms = {}) {
  let cur = { transfer: Array.isArray(terms.transfer) ? [...terms.transfer] : [], reparations: Math.max(0, Math.round(terms.reparations || 0)) };
  if (evaluatePeace(state, war, proposer, accepter, cur).accept) return cur;
  while (cur.transfer.length) {
    cur = { transfer: cur.transfer.slice(0, -1), reparations: cur.reparations };
    if (evaluatePeace(state, war, proposer, accepter, cur).accept) return cur;
  }
  if (cur.reparations > 0) {
    cur = { transfer: [], reparations: 0 };
    if (evaluatePeace(state, war, proposer, accepter, cur).accept) return cur;
  }
  return null;
}

// Monthly diplomacy upkeep: trust slowly recovers, broken treaties expire, rivalries form or fade, vassals grow restless.
export function processDiplomacyMonth(state) {
  processUltimatumsMonth(state);
  // Sanctions end when relations recover, war breaks out or a sanctioning realm falls.
  for (const s of [...(state.diplomacy.sanctions || [])]) {
    const a = state.countries[s.from], b = state.countries[s.target];
    if (!a || !b || a.defeated || b.defeated || areAtWar(state, s.from, s.target)) {
      const idx = state.diplomacy.sanctions.indexOf(s); if (idx >= 0) state.diplomacy.sanctions.splice(idx, 1);
      continue;
    }
    if ((state.dayCount - s.day > 365 && getRelation(state, s.from, s.target) >= 22) || state.dayCount - s.day > 3650) liftSanctions(state, s.from, s.target, true);
  }
  const dipl = state.diplomacy;
  dipl.rivals = dipl.rivals || [];
  dipl.memories = (dipl.memories || []).filter(m => m.expiresDay == null || m.expiresDay > state.dayCount);
  // Trust drifts back toward neutral slowly, so a broken treaty costs trust for years rather than forever.
  for (const key of Object.keys(dipl.trust)) {
    const cur = dipl.trust[key] ?? 50;
    dipl.trust[key] = clampNum(cur + (50 - cur) * 0.004, 0, 100);
  }
  // Reputation slowly returns toward the neutral mark of 50, and unneeded favors fade over the years.
  for (const c of Object.values(state.countries || {})) {
    const rep = getReputation(c);
    if (Math.abs(rep - 50) > 0.01) c.diplomaticReputation = clampNum(rep + (50 - rep) * 0.01, 0, 100);
  }
  for (const k of Object.keys(dipl.favors || {})) {
    const v = dipl.favors[k];
    dipl.favors[k] = v > 0.2 ? v - 0.01 : 0;
  }
  const ids = Object.keys(state.countries).filter(id => !state.countries[id].defeated);
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const a = ids[i], b = ids[j], key = pairKey(a, b);
    let rel = dipl.relations[key] || 0;
    const idx = dipl.rivals.indexOf(key);
    const allied = hasTreaty(state, 'alliance', a, b) || hasTreaty(state, 'federation', a, b);
    const friendly = allied || hasTreaty(state, 'non_aggression', a, b) || hasTreaty(state, 'defensive_pact', a, b) || isVassalOf(state, a, b) || isVassalOf(state, b, a);
    // 2.3.0: relations drift toward what the actual treaties and quarrels support. Friendships deepen,
    // rivalries harden and old hostility fades when nothing keeps it alive.
    const natural = allied ? 26 : hasTreaty(state, 'defensive_pact', a, b) ? 15 : hasTreaty(state, 'trade_agreement', a, b) ? 8 : hasTreaty(state, 'royal_marriage', a, b) ? 6 : 0;
    let target = natural;
    if (idx >= 0) target -= 38;
    if (areAtWar(state, a, b)) target -= 70;
    rel = clampNum(rel + clampNum((target - rel) * 0.008, -0.4, 0.4), -100, 100);
    dipl.relations[key] = rel;
    if (idx >= 0 && (rel > 12 || friendly)) { dipl.rivals.splice(idx, 1); continue; }
    if (idx < 0 && rel <= -30 && !friendly && !areAtWar(state, a, b) && state.dayCount > 30) {
      if (getRivals(state, a).length < 3 && getRivals(state, b).length < 3) {
        dipl.rivals.push(key);
        addHistory(state, { type: 'diplomacy', countryId: a, text: `${getCountry(state, a)?.name} and ${getCountry(state, b)?.name} became rivals.`, importance: 2, key: 'history.rivalsBecame', vars: { a: getCountry(state, a)?.name, b: getCountry(state, b)?.name } });
      }
    }
  }
  processLoans(state);
  processCoalitions(state);
  if (Array.isArray(dipl.offers) && dipl.offers.length) {
    dipl.offers = dipl.offers.filter(o => !o.day || state.dayCount - o.day < 730);
  }
  updateLiberty(state);
  state.worldTension = worldTension(state);
}

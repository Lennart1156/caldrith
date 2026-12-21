// Grand Strategy diplomacy: relations, treaties, war declarations, war score, vassals and peace conferences.
import { GS_COUNTRIES } from './data_countries.js';
import { GS_RESOURCE_IDS, GS_RESOURCE_BY_ID, GS_RESOURCE_IDS as RES_IDS } from './data_world.js';
import {
  getCountry, getProvince, countryProvinces, areAtWar, warBetween, getRelation, pairKey, getTreaty, hasTreaty, addHistory, notify,
  clampNum, formatDate, dateKey, hashStr, addProvinceHistory,
} from './state.js';
import { canPayCost, payCost, marketPrice } from './economy.js';
import { GS_AI_RISK, GS_AI_DIFFICULTIES } from './data_politics.js';

export const TREATY_TYPES = ['non_aggression', 'trade_agreement', 'alliance', 'defensive_pact', 'federation', 'military_access', 'royal_marriage', 'guarantee'];
export const TREATY_NAMES = {
  non_aggression: 'Non-Aggression Pact', trade_agreement: 'Trade Agreement', alliance: 'Alliance', defensive_pact: 'Defensive Pact', federation: 'Federation',
  military_access: 'Military Access', royal_marriage: 'Royal Marriage', guarantee: 'Guarantee', vassalage: 'Vassalage',
};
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
    addHistory(state, { type: 'diplomacy', countryId: a, text: `${ca.name} named ${cb.name} as its rival.`, importance: 2 });
    notify(state, b, 'diplomacy', `${ca.name} regards your realm as a rival.`);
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
// International tension is a public measure of wars, battles, rivalries and broken treaties. It shapes AI caution.
export function worldTension(state) {
  const wars = state.wars.filter(w => !w.ended).length;
  const battles = (state.battles || []).filter(b => b.status === 'active').length;
  const rivals = ((state.diplomacy && state.diplomacy.rivals) || []).length;
  const memories = ((state.diplomacy && state.diplomacy.memories) || []).filter(m => m.type === 'broken_treaty' && (m.expiresDay == null || m.expiresDay > state.dayCount)).length;
  const exhaustion = Object.values(state.countries || {}).reduce((n, c) => n + (c.warExhaustion || 0), 0) / Math.max(1, Object.keys(state.countries || {}).length);
  return Math.round(clampNum(wars * 8 + battles * 2 + rivals * 1.5 + memories * 2.5 + exhaustion * 0.15, 0, 100) * 10) / 10;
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
  addHistory(state, { type: 'diplomacy', countryId: cid, text: `${v.name} declared independence from ${o.name}.`, importance: 3 });
  if (!silent) notify(state, ov, 'warn', `${v.name} declared independence and war!`);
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
    addHistory(state, { type: 'diplomacy', countryId: c.id, text: `${c.name}: diplomatic reputation ${delta > 0 ? 'rose' : 'fell'} (${reason}).`, importance: 2 });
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
  if (hasTreaty(state, 'trade_agreement', a, b)) return 'trade';
  if (hasTreaty(state, 'non_aggression', a, b)) return 'truce';
  if (areRivals(state, a, b)) return 'rival';
  return 'peace';
}

// ------------------------------------------------------------------ treaties
export function evaluateTreaty(state, from, to, type) {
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
  else if (type === 'guarantee') { score = rel + (threatened ? 15 : 0) + (strA > strB * 1.3 ? 12 : 0); accept = rel >= 30 && strA >= strB * 0.8; }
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
  return { accept, score, reason: accept ? 'Accepted.' : (memory > 0 ? 'They remember a broken treaty.' : 'Declined the offer.'), relation: rel, trust, memory, favor, reputation: issuerRep };
}
export function haveWar(state, a, b) { return areAtWar(state, a, b); }
export function areAtWarAny(state, cid) { return state.wars.some(w => !w.ended && (w.attackers.includes(cid) || w.defenders.includes(cid))); }
export function signTreaty(state, from, to, type, silent = false) {
  const ev = evaluateTreaty(state, from, to, type);
  if (!ev.accept) return { ok: false, reason: ev.reason, evaluation: ev };
  if (type === 'vassalize') {
    state.diplomacy.vassals[to] = from;
    const c = getCountry(state, from), v = getCountry(state, to);
    c.prestige += 4;
    v.libertyDesire = 20;
    addHistory(state, { type: 'diplomacy', countryId: from, text: `${v.name} became a vassal of ${c.name}.`, importance: 3 });
    notify(state, to, 'warn', `${c.name} made your realm its vassal.`);
    return { ok: true, type };
  }
  const treaty = { id: 'T' + state.nextId.treaty++, type, a: from, b: to, since: dateKey(state.date), sinceDay: state.dayCount };
  state.diplomacy.treaties.push(treaty);
  const bigTreaty = type === 'alliance' || type === 'federation' || type === 'defensive_pact';
  setRelation(state, from, to, type === 'federation' ? 20 : bigTreaty ? 15 : type === 'royal_marriage' ? 12 : 6);
  setTrust(state, from, to, type === 'federation' ? 16 : bigTreaty ? 12 : 6);
  const a = getCountry(state, from), b = getCountry(state, to);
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
  if (type === 'trade_agreement' || type === 'federation') ensureTradeAgreement(state, from, to);
  addHistory(state, { type: 'diplomacy', countryId: from, text: `${a.name} and ${b.name} signed a ${TREATY_NAMES[type]}.`, importance: type === 'federation' ? 3 : 2 });
  if (!silent) notify(state, to, 'info', `${a.name} signed a ${TREATY_NAMES[type]} with you.`);
  return { ok: true, treaty };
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
  const severe = type === 'federation' || type === 'alliance' || type === 'defensive_pact';
  setRelation(state, a, b, severe ? -20 : -12); setTrust(state, a, b, severe ? -22 : -15);
  changeReputation(state, getCountry(state, a), severe ? -6 : -3, 'broke a treaty');
  addMemory(state, a, b, 'broken_treaty', `${getCountry(state, a)?.name || a} broke its ${TREATY_NAMES[type]} with ${getCountry(state, b)?.name || b}.`, severe ? 16 : 10, severe ? 12 : 8);
  addHistory(state, { type: 'diplomacy', countryId: a, text: `${getCountry(state, a)?.name || a} cancelled its ${TREATY_NAMES[type]} with ${getCountry(state, b)?.name || b}.`, importance: 2 });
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
  return { ok: true, favor: getFavor(state, from, to) };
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
  addProvinceHistory(state, p, 'ownership', `${p.name} was sold by ${seller.name} to ${buyer.name} for ${ask} gold.`);
  setRelation(state, sellerId, buyerId, 8); setTrust(state, sellerId, buyerId, 5);
  changeReputation(state, seller, 1); changeReputation(state, buyer, 0.5);
  addFavor(state, buyerId, sellerId, 2);
  addHistory(state, { type: 'diplomacy', countryId: buyerId, text: `${buyer.name} bought ${p.name} from ${seller.name} for ${ask} gold.`, importance: 3 });
  addHistory(state, { type: 'diplomacy', countryId: sellerId, text: `${seller.name} sold ${p.name} to ${buyer.name} for ${ask} gold.`, importance: 2 });
  if (state.playerId === buyerId) notify(state, buyerId, 'good', `${p.name} joined your realm for ${ask} gold.`);
  if (state.playerId === sellerId) notify(state, sellerId, 'info', `${p.name} was sold to ${buyer.name} for ${ask} gold.`);
  return { ok: true, accepted: true, price: ask, provinceId: pid, provinceName: p.name };
}
export function offerProvincePurchase(state, buyerId, sellerId, pid) {
  const ev = evaluateProvincePurchase(state, buyerId, sellerId, pid);
  if (!ev.accept) return { ok: true, accepted: false, reason: ev.reason, price: ev.price, evaluation: ev };
  const res = applyProvinceSale(state, buyerId, sellerId, pid, ev.price);
  return { ...res, evaluation: ev };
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
    addHistory(state, { type: 'diplomacy', countryId: fromId, text: `${from.name} pressured ${target.name} (${kind.replace('_', ' ')}), but was refused.`, importance: 1 });
    if (!silent && state.playerId === fromId) notify(state, fromId, 'warn', `${target.name} rejected your pressure.`);
    return { ok: true, accepted: false, reason: ev.reason, cost };
  }
  if (kind === 'end_rivalry') {
    setRival(state, targetId, extra.rival, false);
    setRelation(state, fromId, targetId, 4);
    changeReputation(state, from, 1);
    addHistory(state, { type: 'diplomacy', countryId: fromId, text: `${target.name} ended its rivalry with ${getCountry(state, extra.rival)?.name || extra.rival} after pressure from ${from.name}.`, importance: 2 });
  } else {
    const treaty = { id: 'T' + state.nextId.treaty++, type: 'trade_agreement', a: fromId, b: targetId, since: dateKey(state.date), sinceDay: state.dayCount, coerced: true };
    state.diplomacy.treaties.push(treaty);
    ensureTradeAgreement(state, fromId, targetId);
    setRelation(state, fromId, targetId, -6); setTrust(state, fromId, targetId, -5);
    addMemory(state, fromId, targetId, 'coerced', `${from.name} forced ${target.name} to open its markets.`, 5, 8);
    changeReputation(state, from, -3, 'coerced a weaker realm');
    addHistory(state, { type: 'diplomacy', countryId: fromId, text: `${target.name} opened its markets to ${from.name} under diplomatic pressure.`, importance: 2 });
  }
  if (!silent && state.playerId === fromId) notify(state, fromId, 'good', `${target.name} accepted your demand.`);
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
    const defTreaty = hasTreaty(state, 'alliance', target, c.id) || hasTreaty(state, 'defensive_pact', target, c.id) || hasTreaty(state, 'federation', target, c.id) || hasTreaty(state, 'guarantee', target, c.id);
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
  addHistory(state, { type: 'war', countryId: aggressor, text: `${a.name} declared war on ${b.name}: ${war.reason}.`, importance: 3 });
  notify(state, target, 'warn', `${a.name} declared war on you!`);
  if (state.playerId && def.includes(state.playerId) && state.playerId !== target) notify(state, state.playerId, 'warn', `${a.name} declared war on your ally ${b.name}.`);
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
    addHistory(state, { type: 'peace', countryId: proposer, text: `${p.name} was transferred from ${state.countries[oldOwner]?.name || oldOwner} to ${prop.name}.`, importance: 3 });
    addProvinceHistory(state, p, 'peace', `${p.name} passed from ${state.countries[oldOwner]?.name || oldOwner} to ${prop.name} in a peace treaty.`);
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
  }
  prop.prestige += valid.transfer.length ? 5 : 1;
  changeReputation(state, prop, 2); changeReputation(state, acc, 2);
  addFavor(state, acc.id, prop.id, 1);
  addHistory(state, { type: 'peace', countryId: proposer, text: `Peace signed between ${prop.name} and ${acc.name}.`, importance: 3 });
  notify(state, accepter, 'info', `Peace signed with ${prop.name}.`);
  // A realm that lost its last province is defeated.
  for (const cid of [...new Set([...propSide, ...accSide])]) {
    const c = state.countries[cid];
    if (c && Object.values(state.provinces).every(p => p.owner !== cid)) {
      c.defeated = true;
      addHistory(state, { type: 'defeat', countryId: cid, text: `${c.name} has lost all its provinces and is defeated.`, importance: 3 });
    }
  }
  updateWarScores(state);
  return { ok: true, transfer: valid.transfer, reparations: valid.reparations };
}
export function proposePeace(state, from, to, terms = {}, silent = false) {
  const war = warBetween(state, from, to);
  if (!war) return { ok: false, reason: 'You are not at war with this realm.' };
  const ev = evaluatePeace(state, war, from, to, terms);
  const toCountry = getCountry(state, to);
  if (toCountry && toCountry.id === state.playerId && !silent) {
    // AI offers peace to the human player: store it for the player to accept or decline in the Diplomacy panel.
    state.diplomacy.offers = state.diplomacy.offers || [];
    state.diplomacy.offers.push({ id: 'O' + (state.nextId.notification++), kind: 'peace', from, to, warId: war.id, proposer: from, accepter: to, terms: { transfer: terms.transfer || [], reparations: Math.max(0, Math.round(terms.reparations || 0)) }, day: state.dayCount });
    notify(state, to, 'diplomacy', `${getCountry(state, from)?.name} offers peace. Open Diplomacy to answer.`);
    return { ok: true, offered: true };
  }
  if (!ev.accept) return { ok: false, reason: ev.reason, evaluation: ev };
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
  const res = signTreaty(state, offer.from, offer.to, offer.type);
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
    score = Math.round(clampNum(score, 0, 100));
    const level = score >= 65 ? 'high' : score >= 38 ? 'elevated' : score >= 16 ? 'guarded' : 'low';
    threats.push({ id: o.id, name: o.name, score, level, factors, landBorder: land, seaRoute: sea, relation: Math.round(rel), ratio: Math.round(ratio * 100) / 100 });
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
  const goalIds = new Set(((c.ai && c.ai.goals) || []).map(g => g.id));
  const diff = GS_AI_DIFFICULTIES[state.settings?.difficulty] || GS_AI_DIFFICULTIES.standard;
  // A vassal with strong liberty desire may break free when its overlord is weak or busy at war.
  const ovId = overlordOf(state, c.id);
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
      if (rel >= 15 && !hasTreaty(state, 'non_aggression', c.id, o.id) && (inWar || c.personality === 'defensive' || c.personality === 'traditionalist')) candidates.push('non_aggression');
      if (rel >= 32 && !hasTreaty(state, 'royal_marriage', c.id, o.id) && c.personality !== 'isolationist') candidates.push('royal_marriage');
      const trust = state.diplomacy.trust[pairKey(c.id, o.id)] || 50;
      const friendly = !areRivals(state, c.id, o.id) && c.personality !== 'isolationist' && o.personality !== 'isolationist';
      if (friendly && rel >= 55 && trust >= 62 && !hasTreaty(state, 'federation', c.id, o.id) && (hasTreaty(state, 'alliance', c.id, o.id) || hasTreaty(state, 'defensive_pact', c.id, o.id)) && goalIds.has('diplomatic_network')) candidates.unshift('federation');
      if (friendly && (rel >= 42 || (rel >= 28 && favorBonus(state, c.id, o.id) >= 6)) && !hasTreaty(state, 'alliance', c.id, o.id) && c.personality !== 'expansionist' && goalIds.has('diplomatic_network')) candidates.push('alliance');
      if (friendly && rel >= 28 && !hasTreaty(state, 'defensive_pact', c.id, o.id) && c.personality !== 'expansionist') candidates.push('defensive_pact');
      if (friendly && rel >= 42 && !hasTreaty(state, 'alliance', c.id, o.id) && c.personality !== 'expansionist' && c.personality !== 'opportunistic') candidates.push('alliance');
      if (inWar && rel >= 35 && !hasTreaty(state, 'military_access', c.id, o.id) && friendly) candidates.push('military_access');
      if (!candidates.length) continue;
      const type = candidates[0];
      if (o.id === state.playerId) {
        // Offer to the human player.
        const ev = evaluateTreaty(state, c.id, o.id, type);
        if (ev.accept) {
          state.diplomacy.offers = state.diplomacy.offers || [];
          if (!state.diplomacy.offers.some(of => of.kind === 'treaty' && of.from === c.id && of.type === type)) {
            state.diplomacy.offers.push({ id: 'O' + (state.nextId.notification++), kind: 'treaty', from: c.id, to: o.id, type, day: state.dayCount });
            notify(state, o.id, 'diplomacy', `${c.name} offers a ${TREATY_NAMES[type]}. Open Diplomacy to answer.`);
          }
        }
      } else {
        const res = signTreaty(state, c.id, o.id, type, true);
        if (res.ok) break;
      }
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
  if (!inWar && !cautious && wantsWar && !weakEconomy && tension < 82 && c.warExhaustion < 20 && c.stability > 45 && c.treasury > 60 && state.dayCount - (c.lastWarDay || -999) > 480 && state.dayCount > 120) {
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
        const required = baseRatio - risk * 0.35 + (x.rep > 62 ? 0.12 : 0) - (x.rep < 38 ? 0.1 : 0) + Math.min(0.2, x.favorsOwed * 0.025) + diff.warCaution - Math.max(0, diff.foresight - 0.5) * 0.08;
        return { ...x, required, margin: mySide / Math.max(1, x.defSide) - required };
      })
      .filter(x => mySide > x.defSide * x.required)
      .sort((a, b) => (b.margin - a.margin) || (a.defSide - b.defSide));
    if (candidates.length && (c.personality !== 'balanced' || goalIds.has('expand') || state.dayCount > 240)) {
      const t = candidates[0].o;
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
    if (margin < -5 && occupiedByEnemy.length) {
      // I am losing: the enemy proposes and I accept ceding one occupied province (never the capital unless it is the only one held).
      const offered = occupiedByEnemy.find(pid => state.provinces[pid] && !state.provinces[pid].capital) || occupiedByEnemy[0];
      terms = { transfer: [offered], reparations: 0 }; proposer = enemy.id; accepter = c.id;
    } else if (margin > 5 && occupiedByMe.length) {
      // I am winning: demand one occupied province from the enemy.
      const demand = occupiedByMe.find(pid => state.provinces[pid] && !state.provinces[pid].capital) || occupiedByMe[0];
      terms = { transfer: [demand], reparations: 0 }; proposer = c.id; accepter = enemy.id;
    } else if (margin < -3 || c.warExhaustion > 45 || (warDays > 720 && margin < 4) || (warDays > 1080)) {
      terms = { transfer: [], reparations: 0 }; proposer = enemy.id, accepter = c.id;
      if (margin > 2) { proposer = c.id; accepter = enemy.id; }
    }
    if (!terms) continue;
    const ev = evaluatePeace(state, war, proposer, accepter, terms);
    if (!ev.accept) continue;
    c.lastPeaceAsk = state.dayCount;
    if (enemy.id === state.playerId) {
      state.diplomacy.offers = state.diplomacy.offers || [];
      const key = [war.id, proposer, accepter, (terms.transfer || []).join(',')].join('|');
      if (!state.diplomacy.offers.some(o => o.kind === 'peace' && o.warId === war.id && o.proposer === proposer && o.accepter === accepter && ((o.terms?.transfer || []).join(',') === (terms.transfer || []).join(',')))) {
        state.diplomacy.offers.push({ id: 'O' + (state.nextId.notification++), kind: 'peace', from: proposer, to: enemy.id, warId: war.id, terms, proposer, accepter, day: state.dayCount });
        const text = terms.transfer.length ? `${getCountry(state, proposer)?.name} offers peace and demands ${terms.transfer.map(pid => state.provinces[pid]?.name || pid).join(', ')}.` : `${getCountry(state, proposer)?.name} offers a white peace.`;
        notify(state, enemy.id, 'diplomacy', `${text} Open Diplomacy to answer.`);
        void key;
      }
    } else {
      applyPeace(state, war, proposer, accepter, terms);
    }
    return;
  }
}

// True when two realms share a land border (used for AI war and purchase decisions).
function shareBorder(state, a, b) {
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

// Monthly diplomacy upkeep: trust slowly recovers, broken treaties expire, rivalries form or fade, vassals grow restless.
export function processDiplomacyMonth(state) {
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
    const a = ids[i], b = ids[j], key = pairKey(a, b), rel = dipl.relations[key] || 0;
    const idx = dipl.rivals.indexOf(key);
    const friendly = hasTreaty(state, 'alliance', a, b) || hasTreaty(state, 'federation', a, b) || hasTreaty(state, 'non_aggression', a, b) || hasTreaty(state, 'defensive_pact', a, b) || isVassalOf(state, a, b) || isVassalOf(state, b, a);
    if (idx >= 0 && (rel > 12 || friendly)) { dipl.rivals.splice(idx, 1); continue; }
    if (idx < 0 && rel <= -30 && !friendly && !areAtWar(state, a, b) && state.dayCount > 30) {
      if (getRivals(state, a).length < 2 && getRivals(state, b).length < 2) {
        dipl.rivals.push(key);
        addHistory(state, { type: 'diplomacy', countryId: a, text: `${getCountry(state, a)?.name} and ${getCountry(state, b)?.name} became rivals.`, importance: 2 });
      }
    }
  }
  updateLiberty(state);
  state.worldTension = worldTension(state);
}

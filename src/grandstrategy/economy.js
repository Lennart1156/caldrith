// Grand Strategy economy: monthly budget, resources, trade, construction, prices and population changes.
import {
  GS_RESOURCE_IDS, GS_RESOURCE_BY_ID, GS_BUILDING_BY_ID, GS_TEMPLATE_BY_ID, GS_SCENARIOS, GS_TERRAINS,
  GS_PROJECTS, GS_PROJECT_BY_ID, GS_LANDMARKS,
} from './data_world.js';
import { GS_TECH_BY_ID, GS_ESTATES, GS_ESTATE_KEYS, GS_LAWS, GS_GOVERNMENTS } from './data_politics.js';
import {
  getCountry, getProvince, countryProvinces, countryProvinceIds, effectiveModifiers, provinceOutput, addHistory, notify,
  clampNum, dateKey, formatDate, provinceWeather, hashStr, seasonIndex, addProvinceHistory,
  provinceSpecialization, provinceTradeHubLevel, provinceLandmarks, priceLevel, provinceCarryingCapacity, isHumanSeat,
} from './state.js';
import { GS_CREDIT, GS_INVESTMENT, GS_TRADE, GS_RECONSTRUCTION } from './data_living.js';

export const BUDGET_AREAS = ['army', 'works', 'court'];
export const BUDGET_LEVEL_NAMES = ['Low', 'Standard', 'High'];
export function getBudget(c) {
  const b = (c && c.budget) || {};
  const lvl = (v) => Math.max(0, Math.min(2, Number.isFinite(Number(v)) ? Math.round(Number(v)) : 1));
  return { army: lvl(b.army), works: lvl(b.works), court: lvl(b.court) };
}
export function setBudgetPriority(state, c, area, level, silent = false) {
  if (!BUDGET_AREAS.includes(area)) return { ok: false, reason: 'Unknown budget area.' };
  const lv = Number(level);
  if (![0, 1, 2].includes(lv)) return { ok: false, reason: 'Budget level must be 0, 1 or 2.' };
  c.budget = getBudget(c);
  if (c.budget[area] === lv) return { ok: false, reason: 'That budget priority is already set.' };
  c.budget[area] = lv;
  if (!silent) {
    addHistory(state, { type: 'economy', countryId: c.id, text: `${c.name} set its ${area} budget to ${BUDGET_LEVEL_NAMES[lv]}.`, importance: 1, key: 'history.budget', vars: { country: c.name, area, level: BUDGET_LEVEL_NAMES[lv] } });
    if (isHumanSeat(state, c.id)) notify(state, c.id, 'info', `Budget priority set: ${area} ${BUDGET_LEVEL_NAMES[lv]}.`, { key: 'notify.budget', vars: { area, level: BUDGET_LEVEL_NAMES[lv] } });
  }
  return { ok: true, budget: c.budget, area, level: lv };
}
// Economic cycle settings: income multipliers follow the phase, and unrest reacts in politics.js.
export const CYCLE_MULT = {
  Boom: { tax: 1.1, trade: 1.12 },
  Stable: { tax: 1, trade: 1 },
  Recession: { tax: 0.9, trade: 0.88 },
  Depression: { tax: 0.78, trade: 0.72 },
};
export function cycleIncomeMultiplier(c) {
  const phase = c && c.cycle ? c.cycle.phase : 'Stable';
  return CYCLE_MULT[phase] || CYCLE_MULT.Stable;
}
export function updateEconomicCycle(state, c, output) {
  if (!c.cycle) c.cycle = { phase: 'Stable', momentum: 0, outputIndex: 100, sinceYear: state.date.year, badMonths: 0, goodMonths: 0, ema: null, history: [] };
  const cyc = c.cycle;
  cyc.history = cyc.history || [];
  if (!Number.isFinite(output) || output <= 0) return cyc;
  if (cyc.ema == null || !Number.isFinite(cyc.ema) || cyc.ema <= 0) { cyc.ema = output; cyc.baseline = cyc.baseline || output; cyc.outputIndex = 100; return cyc; }
  if (!cyc.baseline) cyc.baseline = cyc.ema;
  const momentum = clampNum((output - cyc.ema) / Math.max(1, cyc.ema) * 100, -30, 30);
  cyc.ema = cyc.ema + (output - cyc.ema) * 0.25;
  cyc.momentum = Math.round(momentum * 10) / 10;
  cyc.outputIndex = Math.round(clampNum(100 * output / Math.max(1, cyc.baseline), 40, 250) * 10) / 10;
  const oldPhase = cyc.phase || 'Stable';
  const atWar = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  const provs = countryProvinces(state, c.id).filter(p => p.controller === c.id);
  const avgDev = provs.length ? provs.reduce((n, p) => n + (p.devastation || 0), 0) / provs.length : 0;
  const balance = c.economy?.lastMonth?.balance ?? 0;
  const bad = momentum <= -2.2 || (c.warExhaustion > 50 && momentum <= 0) || (c.treasury < -250 && balance < 0) || avgDev > 12;
  const good = momentum >= 2.2 && balance > -8 && c.warExhaustion < 55;
  if (bad) { cyc.badMonths = (cyc.badMonths || 0) + 1; cyc.goodMonths = 0; }
  else if (good) { cyc.goodMonths = (cyc.goodMonths || 0) + 1; cyc.badMonths = 0; }
  else { cyc.badMonths = Math.max(0, (cyc.badMonths || 0) - 1); cyc.goodMonths = Math.max(0, (cyc.goodMonths || 0) - 1); }
  let phase = oldPhase;
  if (cyc.badMonths >= 2) {
    phase = (momentum <= -7 || c.warExhaustion > 65 || avgDev > 20 || (c.treasury < -400 && momentum <= -2)) ? 'Depression' : 'Recession';
  } else if (oldPhase === 'Recession' || oldPhase === 'Depression') {
    if (cyc.goodMonths >= 2 && momentum >= 3) phase = 'Boom';
    else if (cyc.goodMonths >= 1 || momentum > 0.5) phase = 'Stable';
  } else if (oldPhase === 'Boom') {
    if (cyc.badMonths >= 1 && momentum <= -0.5) phase = 'Stable';
  } else if (cyc.goodMonths >= 2) {
    phase = momentum >= 4 && (c.treasury > 60 || balance > 4) ? 'Boom' : 'Stable';
  }
  if (phase !== oldPhase) {
    cyc.phase = phase; cyc.sinceYear = state.date.year; cyc.sinceDay = state.dayCount;
    cyc.history.push({ day: state.dayCount, date: formatDate(state.date), phase });
    if (cyc.history.length > 12) cyc.history.shift();
    const label = { Boom: 'an economic boom', Stable: 'stable conditions', Recession: 'a recession', Depression: 'a deep depression' }[phase];
    addHistory(state, { type: 'economy', countryId: c.id, text: `${c.name} entered ${label}.`, importance: phase === 'Boom' || phase === 'Depression' ? 3 : 2, key: 'history.economyPhase', vars: { country: c.name, phase: label } });
    if (isHumanSeat(state, c.id)) notify(state, c.id, phase === 'Boom' ? 'good' : (phase === 'Stable' ? 'info' : 'warn'), `The economy entered ${label}.`, { key: 'notify.economyPhase', vars: { phase: label } });
  } else cyc.phase = phase;
  void atWar;
  return cyc;
}

export function marketPrice(state, resource) {
  return state.trade.prices[resource] || GS_RESOURCE_BY_ID[resource]?.basePrice || 1;
}
// 1.9.0 regional prices: each realm's market factors real local supply, demand and season into the world price.
export function regionalPrice(state, cid, resource) {
  return state.trade?.regional?.[cid]?.[resource] || 1;
}
export function localMarketPrice(state, cid, resource) {
  return marketPrice(state, resource) * regionalPrice(state, cid, resource);
}
export function updateRegionalPrices(state) {
  const season = seasonIndex(state.date);
  const seasonal = { food: [0.08, 0.05, -0.03, -0.08][season], cloth: [0.05, 0, -0.02, -0.03][season], timber: [0.03, 0, -0.02, -0.03][season] };
  const regional = state.trade.regional = state.trade.regional || {};
  const pressures = state.trade.pressures = state.trade.pressures || {};
  for (const c of Object.values(state.countries)) {
    if (c.defeated) { regional[c.id] = {}; pressures[c.id] = {}; continue; }
    const prod = {}, need = {};
    for (const r of GS_RESOURCE_IDS) { prod[r] = 0; need[r] = 0; }
    let pop = 0, army = 0;
    for (const p of countryProvinces(state, c.id)) {
      if (p.controller !== c.id) continue;
      const out = provinceOutput(state, p);
      for (const r of GS_RESOURCE_IDS) prod[r] += out[r] || 0;
      pop += p.population;
    }
    for (const p of Object.values(state.provinces)) {
      if (p.controller !== c.id || p.owner === c.id) continue;
      const out = provinceOutput(state, p);
      for (const r of GS_RESOURCE_IDS) prod[r] += (out[r] || 0) * 0.6;
      pop += p.population * 0.6;
    }
    army = state.armies.filter(a => a.country === c.id).reduce((n, a) => n + a.strength, 0);
    need.food = (pop / 1000) * 0.42;
    need.timber = 1 + pop / 900000;
    need.stone = 1 + pop / 1100000;
    need.iron = army * 0.05 + pop / 1200000;
    need.horses = army * 0.04 + 0.4;
    need.tools = army * 0.07 + pop / 600000;
    need.cloth = army * 0.03 + pop / 130000;
    need.salt = pop / 110000;
    need.luxury = pop / 240000 + 0.5;
    const row = {}, prow = {};
    for (const r of GS_RESOURCE_IDS) {
      const denom = Math.max(need[r], prod[r], 0.8);
      const balance = clampNum((need[r] - prod[r]) / denom, -1, 1);
      // Imported goods ease a local shortage; the world price is the anchor.
      const factor = clampNum(1 + balance * 0.34 + (seasonal[r] || 0), GS_TRADE.regionalMin, GS_TRADE.regionalMax);
      row[r] = Math.round(factor * 100) / 100;
      prow[r] = Math.round(balance * 100) / 100;
    }
    regional[c.id] = row; pressures[c.id] = prow;
  }
  // Price history for the economy panel: bounded monthly snapshots.
  state.trade.priceHistory = state.trade.priceHistory || [];
  state.trade.priceHistory.push({ year: state.date.year, month: state.date.month, prices: { ...state.trade.prices } });
  if (state.trade.priceHistory.length > GS_TRADE.priceHistoryMax) state.trade.priceHistory.splice(0, state.trade.priceHistory.length - GS_TRADE.priceHistoryMax);
}
// Trade-route risk and profitability: a route earns the buyer's local price, minus the merchant share, while war,
// sanctions and hostile relations raise the risk of loss.
export function routeRisk(state, ag) {
  let risk = GS_TRADE.routeRiskBase;
  const rel = state.diplomacy.relations?.[ag.a < ag.b ? ag.a + '|' + ag.b : ag.b + '|' + ag.a] ?? 0;
  risk += clampNum(-rel * 0.0015, -0.02, 0.06);
  const sanctioned = (state.diplomacy.sanctions || []).some(s => (s.from === ag.a && s.target === ag.b) || (s.from === ag.b && s.target === ag.a));
  if (sanctioned) risk += GS_TRADE.sanctionRouteRisk;
  for (const w of state.wars) {
    if (w.ended) continue;
    if (w.attackers.includes(ag.a) || w.defenders.includes(ag.a) || w.attackers.includes(ag.b) || w.defenders.includes(ag.b)) { risk += 0.05; break; }
  }
  return clampNum(Math.round(risk * 100) / 100, 0.02, 0.9);
}
export function tradeRouteProfit(state, ag) {
  const seller = state.countries[ag.a], buyer = state.countries[ag.b];
  const base = { revenue: 0, domestic: 0, profit: 0, risk: 0.06, buyPrice: 0, verdict: 'weak' };
  if (!seller || !buyer) return base;
  const buyPrice = localMarketPrice(state, buyer.id, ag.resource);
  const domestic = localMarketPrice(state, seller.id, ag.resource);
  const risk = routeRisk(state, ag);
  const revenue = ag.amount * buyPrice * 0.85;
  const expected = revenue * (1 - risk);
  const domesticValue = ag.amount * domestic;
  const profit = Math.round((expected - domesticValue) * 100) / 100;
  const verdict = profit > 0.5 ? 'good' : profit > -0.5 ? 'fair' : 'weak';
  return { revenue: Math.round(revenue * 100) / 100, domestic: Math.round(domesticValue * 100) / 100, profit, risk, buyPrice: Math.round(buyPrice * 100) / 100, verdict, sanctioned: (state.diplomacy.sanctions || []).some(s => (s.from === ag.a && s.target === ag.b) || (s.from === ag.b && s.target === ag.a)) };
}
export function canPayCost(country, cost = {}) {
  for (const [k, v] of Object.entries(cost || {})) {
    if (k === 'gold') { if (country.treasury < v) return false; }
    else if (k === 'influence') { if (country.influence < v) return false; }
    else if (k === 'prestige') { if (country.prestige < v) return false; }
    else if (k === 'manpower') { if (country.manpower < v) return false; }
    else if (k === 'food') { if ((country.resources.food || 0) < v) return false; }
    else if (k in country.resources) { if ((country.resources[k] || 0) < v) return false; }
  }
  return true;
}
export function payCost(state, country, cost = {}) {
  for (const [k, v] of Object.entries(cost || {})) {
    if (k === 'gold') country.treasury -= v;
    else if (k === 'influence') country.influence = Math.max(0, country.influence - v);
    else if (k === 'prestige') country.prestige = Math.max(0, country.prestige - v);
    else if (k === 'manpower') country.manpower = Math.max(0, country.manpower - v);
    else if (k in country.resources) country.resources[k] = Math.max(0, (country.resources[k] || 0) - v);
  }
}
export function addResource(state, country, res, amount) {
  if (res === 'gold') { country.treasury += amount; return; }
  if (res in country.resources) {
    country.resources[res] = Math.max(0, (country.resources[res] || 0) + amount);
  } else if (res === 'stability') country.stability = clampNum(country.stability + amount, 0, 100);
  else if (res === 'legitimacy') country.legitimacy = clampNum(country.legitimacy + amount, 0, 100);
  else if (res === 'warExhaustion') country.warExhaustion = clampNum((country.warExhaustion || 0) + amount, 0, 100);
  else if (res === 'unrest') country.unrest = clampNum((country.unrest || 0) + amount, 0, 100);
  else if (res === 'approval') country.approval = clampNum((country.approval || 0) + amount, 0, 100);
  else if (res === 'prestige') country.prestige = Math.max(0, country.prestige + amount);
  else if (res === 'influence') country.influence = Math.max(0, country.influence + amount);
  else if (res === 'population') {
    // Spread a population change over the capital province.
    const cap = getProvince(state, country.capital);
    if (cap) cap.population = Math.max(1000, cap.population + amount);
  }
}

export function computeTradePriceTargets(state) {
  const totals = {};
  for (const r of GS_RESOURCE_IDS) totals[r] = 0;
  for (const c of Object.values(state.countries)) {
    for (const r of GS_RESOURCE_IDS) totals[r] += (c.resources[r] || 0) + c.treasury * 0;
  }
  const popTotal = Object.values(state.provinces).reduce((n, p) => n + p.population, 0);
  const armyTotal = state.armies.reduce((n, a) => n + a.strength, 0);
  const targets = {};
  for (const r of GS_RESOURCE_IDS) {
    const base = GS_RESOURCE_BY_ID[r].basePrice;
    let demand = 1;
    if (r === 'food') demand += popTotal / 5e6 + armyTotal * 0.008;
    else if (r === 'timber' || r === 'stone') demand += 0.25 + Object.keys(state.provinces).length * 0.003;
    else if (r === 'iron' || r === 'horses' || r === 'tools') demand += 0.3 + armyTotal * 0.012;
    else if (r === 'cloth' || r === 'salt' || r === 'luxury') demand += 0.35 + popTotal / 1.2e7;
    else if (r === 'coal') { const industrial = Object.values(state.provinces).reduce((n, p) => n + (p.buildings?.factory || 0) + (p.buildings?.steelworks || 0) * 2, 0); demand += 0.25 + industrial * 0.05 + armyTotal * 0.002; }
    else if (r === 'steel') { const rails = Object.values(state.provinces).reduce((n, p) => n + (p.buildings?.railroad || 0), 0); demand += 0.2 + rails * 0.04 + armyTotal * 0.004; }
    const supply = 240 + totals[r] * 0.5 + Object.keys(state.countries).length * 30;
    const scarcity = clampNum((supply < 300 ? (300 - supply) / 500 : 0) - (supply > 900 ? (supply - 900) / 3000 : 0), -0.35, 0.65);
    targets[r] = Math.max(0.35, base * (1 + scarcity) * (0.9 + demand * 0.12));
  }
  return targets;
}

export function updatePrices(state) {
  const targets = computeTradePriceTargets(state);
  const pl = priceLevel(state);
  const season = seasonIndex(state.date);
  for (const r of GS_RESOURCE_IDS) {
    const cur = state.trade.prices[r] || GS_RESOURCE_BY_ID[r].basePrice;
    // Market prices follow supply and demand around the base price, raised by the general price level.
    let target = (targets[r] ?? GS_RESOURCE_BY_ID[r].basePrice) * pl;
    // Seasonal pressure: food and fuel rise in winter and fall after harvest; other goods follow real scarcity.
    if (r === 'food') target *= [1.18, 1.07, 0.95, 0.88][season];
    else if (r === 'timber') target *= [1.08, 1.0, 0.97, 0.95][season];
    state.trade.prices[r] = Math.round((cur + (target - cur) * 0.25) * 100) / 100;
  }
}

// Inflation: the money supply grows when realms hoard gold reserves faster than the real economy grows.
// More coin chasing the same goods raises the price level; rising costs then eat into idle reserves.
export function updateInflation(state) {
  const inf = state.inflation || (state.inflation = { index: 100, rate: 0, moneySupply: 0, output: 0, history: [] });
  inf.history = inf.history || [];
  let money = 0, output = 0, deficits = 0;
  for (const c of Object.values(state.countries)) {
    if (c.defeated) continue;
    money += Math.max(0, c.treasury || 0);
    const lm = c.economy?.lastMonth;
    output += Math.max(0, lm?.totalIncome || 0) + Math.max(0, (lm?.agreements || 0));
    if ((c.treasury || 0) < 0) deficits += Math.abs(c.treasury || 0);
  }
  const prevM = inf.moneySupply > 0 ? inf.moneySupply : Math.max(1, money);
  const prevY = inf.output > 0 ? inf.output : Math.max(1, output);
  if (!inf.initialized) { inf.moneySupply = money; inf.output = output; inf.initialized = true; }
  const moneyGrowth = clampNum(money / Math.max(1, prevM) - 1, -0.2, 0.2);
  const outputGrowth = clampNum(output / Math.max(1, prevY) - 1, -0.2, 0.2);
  const annualOutput = Math.max(1, output * 12);
  const reserveYears = money / annualOutput;
  // Monthly inflation rate: excess money growth, idle reserves beyond about half a year of state income, and deficit coinage.
  // Moderate price rises; the main burden on pure hoards is the inflation tax on idle reserves in processMonth.
  let targetRate = 0.35 * Math.max(0, moneyGrowth - outputGrowth) + 0.0015 * Math.max(0, reserveYears - 0.5) + Math.min(0.002, deficits / Math.max(1, annualOutput) * 0.03);
  if (moneyGrowth < outputGrowth && reserveYears < 0.6) targetRate -= 0.0004;
  targetRate = clampNum(targetRate, -0.0005, 0.006);
  inf.rate = (inf.rate || 0) * 0.85 + targetRate * 0.15;
  // Prices are sticky downwards: the index never falls faster than 0.03% a month.
  const change = Math.max(-0.0003, inf.rate);
  inf.index = clampNum((inf.index || 100) * (1 + change), 60, 1200);
  inf.moneySupply = money;
  inf.output = output;
  inf.moneyGrowth = Math.round(moneyGrowth * 10000) / 100;
  inf.outputGrowth = Math.round(outputGrowth * 10000) / 100;
  inf.reserveYears = Math.round(reserveYears * 100) / 100;
  inf.year = state.date.year; inf.month = state.date.month;
  inf.history.push({ year: state.date.year, month: state.date.month, index: Math.round(inf.index * 10) / 10, rate: Math.round(inf.rate * 100000) / 100 });
  if (inf.history.length > 600) inf.history.splice(0, inf.history.length - 600);
  for (const c of Object.values(state.countries)) c.inflationIndex = Math.round(inf.index * 10) / 10;
  return inf;
}

// Monthly province production, national budget, upkeep, trade agreements, food and manpower.
export function processMonth(state) {
  updatePrices(state);
  updateRegionalPrices(state);
  const pl = priceLevel(state);
  // Fixed dues, rents and customary taxes adjust only slowly; costs, purchases and upkeep rise fully with the price level.
  const indexedIncome = 1 + 0.08 * (pl - 1);
  const outputs = {};
  // Settle international trade agreements once per month.
  const agGold = {};
  for (const cid of Object.keys(state.countries)) agGold[cid] = 0;
  for (const ag of state.trade.agreements) {
    const seller = state.countries[ag.a], buyer = state.countries[ag.b];
    if (!seller || !buyer) continue;
    if (state.wars.some(w => !w.ended && ((w.attackers.includes(ag.a) && w.defenders.includes(ag.b)) || (w.attackers.includes(ag.b) && w.defenders.includes(ag.a))))) continue;
    // Sanctions block trade between the sender and the target: the route stops until the sanctions are lifted.
    if ((state.diplomacy.sanctions || []).some(s => (s.from === ag.a && s.target === ag.b) || (s.from === ag.b && s.target === ag.a))) { ag.blocked = state.dayCount; continue; }
    if ((state.trade.embargoes || []).some(e => (e.from === ag.a && e.target === ag.b) || (e.from === ag.b && e.target === ag.a))) { ag.blocked = state.dayCount; continue; }
    // The buyer pays its own local market price; scarcity abroad makes a route more valuable to the seller.
    const price = marketPrice(state, ag.resource) * regionalPrice(state, ag.b, ag.resource);
    const avail = Math.min(ag.amount, Math.floor(seller.resources[ag.resource] || 0));
    ag.lastVolume = avail;
    ag.lastSettled = state.dayCount;
    if (!avail) continue;
    const value = avail * price;
    const paid = Math.min(value, Math.max(0, buyer.treasury));
    if (paid <= 0) continue;
    seller.resources[ag.resource] -= avail;
    buyer.resources[ag.resource] = (buyer.resources[ag.resource] || 0) + avail;
    agGold[seller.id] = (agGold[seller.id] || 0) + paid * 0.85;
    agGold[buyer.id] = (agGold[buyer.id] || 0) - paid;
    ag.lastValue = Math.round(paid * 100) / 100;
    ag.lastRisk = routeRisk(state, ag);
  }
  for (const c of Object.values(state.countries)) {
    const mods = effectiveModifiers(state, c.id);
    const provs = countryProvinces(state, c.id);
    outputs[c.id] = {};
    let totalFoodNeed = 0;
    let cycleOutput = 0;
    for (const p of provs) {
      if (p.controller !== c.id) continue; // occupied provinces send their surplus to the controller instead
      const out = provinceOutput(state, p);
      outputs[c.id][p.id] = out;
      cycleOutput += (out.economy * 0.7 + out.tax + out.trade) * (p.population / 1000) * 0.05;
      for (const r of GS_RESOURCE_IDS) {
        if (r === 'food') continue;
        const gain = out[r] || 0;
        const priceBonus = r === 'iron' ? 1 + (mods.ironUp || 0) : 1;
        c.resources[r] = (c.resources[r] || 0) + gain * priceBonus;
      }
      c.resources.food = (c.resources.food || 0) + out.food;
      totalFoodNeed += (p.population / 1000) * 0.42;
      // Taxes and trade income go to the controller country.
      c.taxIncome = (c.taxIncome || 0) + out.tax;
      c.tradeIncome = (c.tradeIncome || 0) + out.trade;
    }
    // Occupied provinces produce for their controller, not their legal owner. Occupation policy and resistance shape the yield.
    for (const p of Object.values(state.provinces)) {
      if (p.controller !== c.id || p.owner === c.id) continue;
      const out = provinceOutput(state, p);
      const policyMult = c.occupationPolicy === 'harsh' ? 1.16 : c.occupationPolicy === 'lenient' ? 0.86 : 1;
      const resistMult = 1 - Math.min(0.45, (p.resistance || 0) / 220);
      const occMult = policyMult * resistMult;
      for (const r of GS_RESOURCE_IDS) if (r !== 'food') c.resources[r] = (c.resources[r] || 0) + (out[r] || 0) * 0.6 * occMult;
      c.resources.food += out.food * 0.8 * occMult;
      totalFoodNeed += (p.population / 1000) * 0.42;
      c.taxIncome += out.tax * 0.5 * 0.25 * occMult;
    }
    c.foodNeed = totalFoodNeed;
    c.resources.food -= totalFoodNeed;
    if (c.resources.food < 0) {
      c.foodShortage = true;
      const short = -c.resources.food;
      c.resources.food = 0;
      c.stability = clampNum(c.stability - Math.min(4, 1 + short / 80), 0, 100);
      c.approval = clampNum(c.approval - 3, 0, 100);
      c.unrest = clampNum(c.unrest + 2.5, 0, 100);
      if (c.estates && c.estates.peasantry) c.estates.peasantry.loyalty = clampNum(c.estates.peasantry.loyalty - 3, 0, 100);
      if (isHumanSeat(state, c.id)) notify(state, c.id, 'warn', `Food shortage in ${c.name}: the granaries are empty.`, { key: 'notify.foodShortage', vars: { country: c.name } });
    } else c.foodShortage = false;

    const controlled = Object.values(state.provinces).filter(p => p.controller === c.id);
    const ownedControlled = controlled.filter(p => p.owner === c.id);
    const occupiedByMe = controlled.filter(p => p.owner !== c.id);
    const over = Math.max(0, controlled.length - 12);
    const overextension = clampNum(over * 7 + occupiedByMe.length * 4, 0, 100);
    c.overextension = overextension;

    // Strategic resources: armies and towns consume tools, iron, horses, cloth, salt and luxuries every month.
    // Real production covers this demand; missing goods must come from trade agreements, market purchases or shortages hurt.
    const armyStrength = state.armies.filter(a => a.country === c.id).reduce((n, a) => n + a.strength, 0);
    const ownedProvs = ownedControlled;
    const workshops = ownedProvs.reduce((n, p) => n + (p.buildings?.workshop || 0), 0);
    const ownedPop = ownedProvs.reduce((n, p) => n + p.population, 0);
    const factoryCount = ownedProvs.reduce((n, p) => n + (p.buildings?.factory || 0), 0);
    const steelCount = ownedProvs.reduce((n, p) => n + (p.buildings?.steelworks || 0), 0);
    const railCount = ownedProvs.reduce((n, p) => n + (p.buildings?.railroad || 0), 0);
    const demand = {
      tools: armyStrength * 0.05 + workshops * 0.12 + controlled.length * 0.025,
      iron: armyStrength * 0.035 + ownedProvs.reduce((n, p) => n + (p.buildings?.mine || 0), 0) * 0.08 + workshops * 0.05 + steelCount * 0.12,
      horses: armyStrength * 0.03,
      cloth: armyStrength * 0.022 + ownedPop / 140000,
      salt: ownedPop / 110000,
      luxury: ownedPop / 240000 + controlled.length * 0.01,
      coal: factoryCount * 0.09 + steelCount * 0.28 + railCount * 0.015 + ownedPop / 2200000,
      steel: railCount * 0.02 + factoryCount * 0.008 + armyStrength * 0.002,
    };
    const prevShort = new Set(c.shortages || []);
    const shortageList = [];
    const balance = {};
    for (const r of ['tools', 'iron', 'horses', 'cloth', 'salt', 'luxury', 'coal', 'steel']) {
      const need = Math.max(0, demand[r] || 0);
      const stock = c.resources[r] || 0;
      let shortage = 0;
      if (stock < need) { shortage = need - stock; c.resources[r] = 0; shortageList.push(r); }
      else c.resources[r] = stock - need;
      const produced = outputs[c.id] ? Object.values(outputs[c.id]).reduce((n, o) => n + (o[r] || 0), 0) : 0;
      balance[r] = {
        produced: Math.round(produced * 10) / 10, consumed: Math.round(need * 10) / 10, shortage: Math.round(shortage * 10) / 10, stock: Math.round((c.resources[r] || 0) * 10) / 10,
        importDependence: need > 0.005 ? Math.round(clampNum((need - produced) / need, 0, 1) * 100) : 0,
      };
    }
    c.resourceBalance = balance;
    c.shortages = shortageList;
    c.equipmentShortage = shortageList.includes('tools') || shortageList.includes('iron');
    c.cavalryShortage = shortageList.includes('horses');
    c.buildSpeedShortage = shortageList.includes('tools') || shortageList.includes('iron');
    c.industrialShortage = shortageList.includes('coal') || shortageList.includes('steel');
    c.researchPenalty = c.buildSpeedShortage ? 1 - GS_TRADE.shortageTaxSlowdown : 1;
    if (shortageList.length) {
      // Shortages now carry real consequences: tools and iron slow building and research, missing horses weaken cavalry,
      // and missing cloth, salt or luxuries turn subjects against the crown.
      c.stability = clampNum(c.stability - 0.14 * shortageList.length, 0, 100);
      c.unrest = clampNum(c.unrest + 0.18 * shortageList.length, 0, 100);
      const consumerHits = ['cloth', 'salt', 'luxury'].filter(r => shortageList.includes(r)).length;
      const militaryHits = ['tools', 'iron', 'horses'].filter(r => shortageList.includes(r)).length;
      c.approval = clampNum(c.approval - consumerHits * GS_TRADE.shortageApprovalDrop - militaryHits * 0.2, 0, 100);
      c.supplyCrisis = shortageList.length >= 3 || (consumerHits + militaryHits) >= 2;
      if (c.supplyCrisis) c.stability = clampNum(c.stability - 0.3, 0, 100);
      if (isHumanSeat(state, c.id)) {
        for (const r of shortageList) if (!prevShort.has(r)) notify(state, c.id, 'warn', `Strategic shortage: ${GS_RESOURCE_BY_ID[r]?.name || r} is scarce. Armies and towns feel the lack.`, { key: 'notify.strategicShortage', vars: { resource: GS_RESOURCE_BY_ID[r]?.name || r } });
      }
    } else c.supplyCrisis = false;

    // War recovery: a realm at peace after a hard war earns a temporary reconstruction dividend.
    const atWar = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
    const sinceWarEnd = c.lastWarEndDay != null ? state.dayCount - c.lastWarEndDay : 1e9;
    const recovering = !atWar && sinceWarEnd < 1095 && ((c.warExhaustion || 0) > 3 || ownedProvs.some(p => (p.devastation || 0) > 1));
    const recoveryTax = recovering ? 1.05 : 1;
    const recoveryTrade = recovering ? 1.04 : 1;

    // National treasury: taxes and province trade income, shaped by the economic cycle, war exhaustion and overextension.
    const cycMult = cycleIncomeMultiplier(c);
    const warIncomeMult = 1 - Math.min(0.3, Math.max(0, c.warExhaustion || 0) * 0.003);
    const overTaxMult = 1 - Math.min(0.2, over * 0.005 + occupiedByMe.length * 0.01);
    const taxBase = c.taxIncome * cycMult.tax * warIncomeMult * overTaxMult * recoveryTax;
    const provTax = taxBase * indexedIncome;
    // Diplomatic sanctions cut trade for both sides: the target suffers more than the sender.
    let sanctionTargetHits = 0, sanctionSenderHits = 0;
    for (const s of state.diplomacy?.sanctions || []) { if (s.target === c.id) sanctionTargetHits++; else if (s.from === c.id) sanctionSenderHits++; }
    const sanctionTrade = (1 - Math.min(0.3, sanctionTargetHits * 0.06)) * (1 - Math.min(0.15, sanctionSenderHits * 0.03));
    const provTrade = c.tradeIncome * cycMult.trade * warIncomeMult * recoveryTrade * indexedIncome * sanctionTrade;

    // Trade agreements are settled above; this country's net share is added here.
    const agreementGold = agGold[c.id] || 0;
    if (agreementGold > 0) { c.resources.food = (c.resources.food || 0); }
    c.agreementGold = agreementGold;
    const totalIncome = provTax + provTrade + agreementGold;
    c.treasury += totalIncome;

    // Expenses: army, fleet, administration, court, buildings upkeep, research and interest. Budget priorities shift each share.
    // Large field armies and fleets carry real logistics and equipment costs; overextension raises the cost of government.
    const armyUpkeep = state.armies.filter(a => a.country === c.id).reduce((n, a) => {
      const base = a.strength * 4 * ((GS_TEMPLATE_BY_ID[a.template] || {}).upkeepMult || 1);
      const logistics = Math.max(0, a.strength - 18) * 0.9;
      const equipment = a.strength * 0.03 * ((a.equipment ?? 70) / 100);
      return n + base + logistics + equipment;
    }, 0) * Math.max(0.5, 1 - (mods.goldUpkeepDown || 0)) * (mods.armyUpkeepMult ?? 1);
    const fleetUpkeep = state.fleets.filter(f => f.country === c.id).reduce((n, f) => {
      const fl = f.ships + f.transports * 0.6;
      return n + f.ships * 3.2 + f.transports * 2 + Math.max(0, fl - 6) * 1.3;
    }, 0);
    // Government, courts, records, garrisons and poor relief are paid from the tax base: as revenue and development grow,
    // so does the cost of governing. Weak administration, corruption and overextension raise the burden.
    const adminShare = 0.16 * (1 + Math.min(0.35, over * 0.008) + Math.min(0.3, (c.corruption || 0) / 280));
    const adminUpkeep = (taxBase * adminShare * (1 - Math.min(0.2, (c.adminEfficiency || 50) / 250)) + controlled.length * 1.2 + over * 1.2 + Math.max(0, over - 6) * 0.8 + occupiedByMe.length * 1.4) * Math.max(0.6, 1 + (mods.goldUpkeep || 0) * 0.6);
    const courtUpkeep = controlled.length ? ((taxBase * 0.05 + controlled.length * 0.8 + Math.max(0, c.prestige || 0) * 0.015) * Math.max(0.6, 1 + (mods.goldUpkeep || 0) * 0.4)) * (mods.courtUpkeepMult ?? 1) : 0;
    let buildingUpkeep = 0;
    for (const p of controlled) for (const lv of Object.values(p.buildings || {})) buildingUpkeep += (lv || 0) * 0.65;
    buildingUpkeep *= Math.max(0.5, 1 + (mods.goldUpkeep || 0) * 0.5) * (mods.worksUpkeepMult ?? 1);
    const researchCost = c.research ? (GS_TECH_BY_ID[c.research.id]?.cost || 100) * 0.012 : 0;
    const interest = c.treasury < 0 ? Math.min(80, Math.abs(c.treasury) * 0.012 * Math.max(0.25, 1 - Math.min(0.6, mods.interestDown || 0))) : 0;
    let treatyUpkeep = 0;
    for (const tr of state.diplomacy?.treaties || []) {
      if (tr.a !== c.id && tr.b !== c.id) continue;
      if (tr.type === 'infrastructure_pact') treatyUpkeep += 1.2;
      else if (tr.type === 'trade_company') treatyUpkeep += 1.6;
      else if (tr.type === 'strategic_partnership') treatyUpkeep += 0.6;
    }
    // Post-war reconstruction: at peace, a share of the tax base pays for tools, seed and hire in war-torn provinces.
    const reconProvs = !atWar ? ownedProvs.filter(p => (p.devastation || 0) > 0.5) : [];
    const reconNeed = reconProvs.reduce((n, p) => n + (p.devastation || 0), 0);
    let reconSpend = 0;
    if (!atWar && reconNeed > 0.5) {
      reconSpend = Math.min(taxBase * GS_RECONSTRUCTION.shareOfTaxBase * pl, reconNeed * 6 * pl, Math.max(0, c.treasury + totalIncome - 10));
      reconSpend = Math.round(reconSpend * 100) / 100;
    }
    c.reconstructionSpend = reconSpend;
    c.reconstruction = { active: reconProvs.length > 0, spend: reconSpend, need: Math.round(reconNeed * 10) / 10, provinces: reconProvs.length };
    const expenses = { army: armyUpkeep, fleet: fleetUpkeep, admin: adminUpkeep, court: courtUpkeep, buildings: buildingUpkeep, research: researchCost, interest, treaties: treatyUpkeep };
    let totalExpenses = 0;
    for (const k of Object.keys(expenses)) { expenses[k] = expenses[k] * pl; totalExpenses += expenses[k]; }
    expenses.reconstruction = reconSpend;
    totalExpenses += reconSpend;
    // Domestic bonds: monthly coupons are paid here, principal is repaid at maturity. A missed maturity extends the bond at a higher rate.
    const bondLine = settleBonds(state, c, c.treasury + totalIncome - totalExpenses);
    expenses.bonds = Math.round((bondLine.interest + bondLine.principal) * 100) / 100;
    totalExpenses += expenses.bonds;
    // Inflation tax on idle hoards: coin held beyond about a third of a year's income in real terms loses purchasing power
    // each month while money grows faster than real output. This is a real cost, so it is part of the monthly budget.
    const annualIncome = Math.max(1, totalIncome * 12);
    // Reserves are measured in real purchasing power: about a third of a year's income, not a share of a growing nominal sum.
    const priceFactor = Math.max(1, (state.inflation?.index ?? 100) / 100);
    const reserveNeed = (annualIncome / priceFactor) * 0.3;
    let coinageLoss = 0;
    const afterExpenses = c.treasury - totalExpenses;
    if (afterExpenses > reserveNeed) {
      const infNow = state.inflation || {};
      const excessGrowth = Math.max(0, (infNow.moneyGrowth || 0) - (infNow.outputGrowth || 0));
      const pace = Math.min(0.18, 0.012 + excessGrowth * 0.025 + Math.max(0, (infNow.index || 100) - 110) * 0.0005);
      coinageLoss = (afterExpenses - reserveNeed) * pace;
    }
    expenses.coinage = Math.round(coinageLoss * 100) / 100;
    totalExpenses += expenses.coinage;
    c.treasury -= totalExpenses;
    // Sovereign default: debt beyond 800 gold triggers a bankruptcy that writes off the debt and hurts the realm.
    if (c.treasury < -800) {
      c.treasury = 0;
      c.stability = clampNum(c.stability - 12, 0, 100);
      c.prestige = Math.max(0, c.prestige - 8);
      c.corruption = clampNum(c.corruption + 5, 0, 100);
      c.unrest = clampNum(c.unrest + 5, 0, 100);
      c.construction = [];
      c.research = null;
      c.focus = null;
      if (c.estates) { for (const k of ['nobility', 'merchants', 'guilds']) if (c.estates[k]) c.estates[k].loyalty = clampNum(c.estates[k].loyalty - 8, 0, 100); }
      addHistory(state, { type: 'economy', countryId: c.id, text: `${c.name} defaulted on its debts; the crown's credit is ruined.`, importance: 3, key: 'history.debtDefault', vars: { country: c.name } });
      if (isHumanSeat(state, c.id)) notify(state, c.id, 'warn', 'The treasury defaulted: debts were written off at a heavy cost.', { key: 'notify.debtDefault' });
      c.debt = 0; c.debtWarned = false;
    } else if (c.treasury < 0) {
      c.debt = Math.max(0, -c.treasury);
      if (c.debt > 400) { c.stability = clampNum(c.stability - 0.4, 0, 100); if (isHumanSeat(state, c.id) && !c.debtWarned) { notify(state, c.id, 'warn', 'The treasury is in debt. Reduce spending or raise income.', { key: 'notify.debtWarn' }); c.debtWarned = true; } }
    } else { c.debt = 0; c.debtWarned = false; }
    updateCreditRating(state, c);
    c.bondLine = { interest: Math.round(bondLine.interest * 100) / 100, principal: Math.round(bondLine.principal * 100) / 100, defaulted: bondLine.defaulted };

    // Monthly manpower: war exhaustion slows recovery.
    const pop = provs.reduce((n, p) => n + p.population, 0);
    const maxManpower = Math.max(4000, pop * 0.06);
    const manpowerWar = 1 - Math.min(0.5, Math.max(0, c.warExhaustion || 0) * 0.004);
    c.manpower = Math.min(maxManpower, c.manpower + pop * 0.0007 * (1 + (mods.recruitment || 0)) * manpowerWar);
    c.income = totalIncome;
    c.expense = totalExpenses;
    c.taxIncome = 0; c.tradeIncome = 0; c.agreementGold = 0;
    c.economy.lastMonth = { month: dateKey(state.date), tax: provTax, trade: provTrade, agreements: agreementGold, totalIncome, expenses, totalExpenses, balance: totalIncome - totalExpenses, cycle: c.cycle?.phase || 'Stable', cycleTaxMult: cycMult.tax * warIncomeMult, cycleTradeMult: cycMult.trade * warIncomeMult, warIncomeMult, overextension, recovery: recovering, shortages: shortageList.slice(), overTaxMult, creditRating: c.creditRating, debt: realmDebtSummary(state, c), inflationIndex: c.inflationIndex };
    c.economy.history.push(c.economy.lastMonth);
    if (c.economy.history.length > 120) c.economy.history.shift();
    updateEconomicCycle(state, c, cycleOutput);
  }
  // Inflation reacts to the whole world's money stock and output after all budgets are settled.
  updateInflation(state);
  // Population and province drift are monthly too (slow rates).
  processPopulationMonth(state);
  return outputs;
}

export function processPopulationMonth(state) {
  for (const p of Object.values(state.provinces)) {
    const owner = state.countries[p.owner];
    const mods = owner ? effectiveModifiers(state, p.owner) : {};
    const out = provinceOutput(state, p);
    // Society values drift toward what the local economy and institutions can support.
    const hub = provinceTradeHubLevel(p);
    const bld = p.buildings || {};
    const lsTarget = clampNum(30 + out.economy * 8 + p.urbanShare * 18 + (bld.market || 0) * 4 + (bld.exchange || 0) * 5 + (bld.school || 0) * 3 + (bld.granary || 0) * 3 + (bld.factory || 0) * 2.2 + (bld.railroad || 0) * 2 + (bld.hospital || 0) * 4 + hub * 2.5 + ((owner?.stability || 55) - 50) * 0.25 - (p.devastation || 0) * 0.15 - (p.pollution || 0) * 0.07 - Math.max(0, (p.unemployment ?? 0.06) - 0.06) * 18 + (p.climate === 'Mediterranean' ? 3 : p.climate === 'Subarctic' ? -4 : 0), 10, 95);
    p.livingStandard = clampNum((p.livingStandard ?? 45) + (lsTarget - (p.livingStandard ?? 45)) * 0.04, 10, 95);
    const unTarget = clampNum(0.05 + p.urbanShare * 0.12 - out.economy * 0.028 - (bld.workshop || 0) * 0.025 - (bld.market || 0) * 0.012 - hub * 0.008 - (bld.exchange || 0) * 0.02 - (bld.factory || 0) * 0.045 - (bld.coal_mine || 0) * 0.012 - (bld.hospital || 0) * 0.005 + (owner?.warExhaustion || 0) * 0.0006 + (owner?.industrialShortage ? 0.012 : 0), 0.01, 0.4);
    p.unemployment = clampNum((p.unemployment ?? 0.06) + (unTarget - (p.unemployment ?? 0.06)) * 0.05, 0.01, 0.4);
    const litTarget = clampNum(0.06 + (bld.school || 0) * 0.11 + (bld.university || 0) * 0.22 + (bld.hospital || 0) * 0.04 + p.urbanShare * 0.22 + (p.livingStandard - 40) * 0.002 + (bld.church || 0) * 0.02, 0.02, 0.85);
    p.literacy = clampNum((p.literacy ?? 0.12) + (litTarget - (p.literacy ?? 0.12)) * 0.02, 0.02, 0.85);
    // 1.9.0: births, deaths and migration live in livingworld.js. Here society values and urbanisation drift.
    // Urbanisation responds to prosperity, markets, trade hubs, schools and industrial jobs; unemployment, pollution and hardship slow it.
    const urbanTarget = clampNum(0.12 + (bld.market || 0) * 0.035 + (bld.exchange || 0) * 0.035 + (bld.school || 0) * 0.015 + (bld.port || 0) * 0.02 + (bld.workshop || 0) * 0.012 + (bld.factory || 0) * 0.035 + (bld.railroad || 0) * 0.01 + hub * 0.01 + (p.terrain === 'coast' ? 0.04 : 0) + ((p.livingStandard || 45) - 45) * 0.0025 - ((p.unemployment || 0.06) - 0.06) * 0.9 - (p.pollution || 0) * 0.0008 + (p.investment || 0) * 0.012, 0.08, 0.62);
    p.urbanShare += (urbanTarget - p.urbanShare) * 0.02;
    p.ruralShare = 1 - p.urbanShare;
  }
}

// Daily construction queue advancement.
export function processConstruction(state) {
  for (const c of Object.values(state.countries)) {
    if (!c.construction || !c.construction.length) continue;
    const mods = effectiveModifiers(state, c.id);
    const capacity = 1 + ((c.adminEfficiency || 50) >= 65 ? 1 : 0) + (c.techs.guild_masons ? 1 : 0);
    const queue = c.construction.slice().sort((a, b) => (b.priority || 1) - (a.priority || 1) || a.id - b.id);
    // Missing tools or iron and a war-weary realm slow public works.
    const shortageSlow = c.buildSpeedShortage ? 1 - GS_TRADE.shortageTaxSlowdown : 1;
    const exhaustSlow = 1 - Math.min(GS_TRADE.warExhaustionBuildSlowdown, Math.max(0, (c.warExhaustion || 0) - 50) / 200);
    const workMult = shortageSlow * exhaustSlow;
    let active = 0;
    for (const proj of queue) {
      if (active >= capacity) break;
      active++;
      proj.progress += (1 + (mods.buildSpeed || 0) * 0.7) * workMult;
      if (proj.progress >= proj.days) {
        finishBuilding(state, c, proj);
        c.construction = c.construction.filter(x => x !== proj);
      }
    }
  }
  processProjects(state);
}

// ------------------------------------------------------------------ national projects
export function projectCost(state, c, def) {
  const lv = Math.min(def.maxLevel || 5, Math.floor(Number(c.projects?.[def.id]) || 0));
  const overProvs = Math.max(0, countryProvinces(state, c.id).length - 12);
  const factor = Math.pow(def.costGrowth || 1.65, lv) * (1 + overProvs * 0.025);
  const cost = {};
  for (const [k, v] of Object.entries(def.cost || {})) {
    const raw = v * factor;
    cost[k] = k === 'gold' ? Math.round(raw * priceLevel(state) / 10) * 10 : Math.max(1, Math.round(raw));
  }
  return cost;
}
export function projectDays(c, def) {
  const lv = Math.min(def.maxLevel || 5, Math.floor(Number(c.projects?.[def.id]) || 0));
  return Math.round((def.days || 160) * (1 + lv * 0.12));
}
export function projectLevel(c, projectId) { return Math.max(0, Math.floor(Number(c.projects?.[projectId]) || 0)); }
export function applyProjectBoost(p, boost = {}) {
  if (!p || !boost) return;
  if (boost.infrastructure) p.infrastructure = Math.min(6, p.infrastructure + boost.infrastructure);
  if (boost.agriculture) p.agriculture = Math.min(3.5, p.agriculture + boost.agriculture);
  if (boost.economy) p.economy = Math.min(2.8, p.economy + boost.economy);
  if (boost.development) p.development = Math.min(10, p.development + boost.development);
  if (boost.fortification) p.fortification = (p.fortification || 0) + boost.fortification;
  for (const k of ['navalCap', 'tradeMult', 'foodMult', 'researchMult', 'adminMult', 'taxMult']) {
    if (typeof boost.localMods?.[k] === 'number') { p.localMods = p.localMods || {}; p.localMods[k] = (p.localMods[k] || 0) + boost.localMods[k]; }
  }
}
export function startNationalProject(state, country, projectId, silent = false) {
  const c = country;
  const def = GS_PROJECT_BY_ID[projectId];
  if (!c || !def) return { ok: false, reason: 'Unknown national project.' };
  if (def.country && def.country !== c.id) return { ok: false, reason: 'This national project belongs to another realm.' };
  if (c.activeProject) return { ok: false, reason: 'Another national project is already under construction.' };
  const lv = projectLevel(c, projectId);
  if (lv >= (def.maxLevel || 5)) return { ok: false, reason: 'This project is already complete.' };
  const cost = projectCost(state, c, def);
  if (!canPayCost(c, cost)) return { ok: false, reason: 'Not enough gold or materials for this project.' };
  payCost(state, c, cost);
  const days = projectDays(c, def);
  c.projects = c.projects || {};
  c.activeProject = { id: def.id, level: lv + 1, progress: 0, days, cost, startedDay: state.dayCount };
  addHistory(state, { type: 'construction', countryId: c.id, text: `${c.name} began the ${def.name} (level ${lv + 1}).`, importance: 2, key: 'history.projectStart', vars: { country: c.name, project: def.name, level: lv + 1 } });
  if (!silent && isHumanSeat(state, c.id)) notify(state, c.id, 'info', `National project started: ${def.name}.`, { key: 'notify.projectStart', vars: { project: def.name } });
  return { ok: true, project: c.activeProject, cost, days };
}
export function processProjects(state) {
  for (const c of Object.values(state.countries)) {
    const ap = c.activeProject;
    if (!ap) continue;
    const def = GS_PROJECT_BY_ID[ap.id];
    if (!def || (def.country && def.country !== c.id)) { c.activeProject = null; continue; }
    const owned = countryProvinces(state, c.id).filter(p => p.controller === c.id);
    if (!owned.length) { c.activeProject = null; continue; }
    const mods = effectiveModifiers(state, c.id);
    const shortageSlow = c.buildSpeedShortage ? 1 - GS_TRADE.shortageTaxSlowdown : 1;
    const exhaustSlow = 1 - Math.min(GS_TRADE.warExhaustionBuildSlowdown, Math.max(0, (c.warExhaustion || 0) - 50) / 200);
    ap.progress += (1 + Math.max(0, mods.buildSpeed || 0) * 0.6) * shortageSlow * exhaustSlow;
    if (ap.progress < ap.days) continue;
    c.projects = c.projects || {};
    const lv = Math.min(def.maxLevel || 5, (c.projects[ap.id] || 0) + 1);
    c.projects[ap.id] = lv;
    for (const p of owned) applyProjectBoost(p, def.provinceBoost);
    const home = owned.find(p => p.id === c.capital) || owned[0];
    c.lastGreatWorkDay = state.dayCount;
    c.lastGreatWorkProvince = home ? home.id : null;
    c.lastGreatWorkProject = def.id;
    c.activeProject = null;
    addHistory(state, { type: 'construction', countryId: c.id, text: `${def.name} (level ${lv}) was completed in ${c.name}.`, importance: 3, key: 'history.projectDone', vars: { country: c.name, project: def.name, level: lv } });
    if (home) addProvinceHistory(state, home, 'project', `${def.name} was completed and the region around ${home.name} prospered.`, { key: 'province.projectDone', vars: { project: def.name, province: home.name } });
    if (isHumanSeat(state, c.id)) notify(state, c.id, 'good', `National project completed: ${def.name}.`, { key: 'notify.projectDone', vars: { project: def.name } });
    for (const p of owned) syncProvinceLandmarks(state, p);
  }
}
export function syncProvinceLandmarks(state, p) {
  const old = new Set(Array.isArray(p.landmarks) ? p.landmarks : []);
  const now = provinceLandmarks(p);
  for (const lm of now) {
    if (old.has(lm)) continue;
    const name = GS_LANDMARKS[lm]?.name || lm;
    addProvinceHistory(state, p, 'landmark', `${name} was established in ${p.name}.`, { key: 'province.landmark', vars: { landmark: name, province: p.name } });
  }
  p.landmarks = now;
  return now;
}

export function finishBuilding(state, country, proj) {
  const p = getProvince(state, proj.provinceId);
  const def = GS_BUILDING_BY_ID[proj.type];
  if (!p || !def) return;
  p.buildings = p.buildings || {};
  p.buildings[proj.type] = (p.buildings[proj.type] || 0) + 1;
  applyBuildingEffects(state, p, def);
  if (proj.type === 'port') p.port = true;
  addHistory(state, { type: 'construction', countryId: country.id, text: `${def.name} completed in ${p.name}.`, importance: 1, key: 'history.buildingDone', vars: { building: def.name, province: p.name } });
  addProvinceHistory(state, p, 'building', `${def.name} completed in ${p.name}.`, { key: 'province.buildingDone', vars: { building: def.name, province: p.name } });
  syncProvinceLandmarks(state, p);
  if (isHumanSeat(state, country.id)) notify(state, country.id, 'good', `${def.name} completed in ${p.name}.`, { key: 'notify.buildingDone', vars: { building: def.name, province: p.name } });
}
export function applyBuildingEffects(state, p, def) {
  const e = def.effects || {};
  // Building effects are applied exactly as listed in the building data (values are deliberately small and bounded).
  if (e.agriculture) p.agriculture = Math.min(3.5, p.agriculture + e.agriculture);
  if (e.economy) p.economy = Math.min(2.8, p.economy + e.economy);
  if (e.infrastructure) p.infrastructure = Math.min(6, p.infrastructure + e.infrastructure);
  if (e.fortification) p.fortification += e.fortification;
  if (e.education) p.education = (p.education || 0) + e.education;
  if (def.id === 'workshop') p.industry = Math.min(6, (p.industry || 0) + 0.25);
  else if (def.id === 'mine') p.industry = Math.min(6, (p.industry || 0) + 0.15);
  else if (def.id === 'market' || def.id === 'port') p.industry = Math.min(6, (p.industry || 0) + 0.08);
  else if (def.id === 'factory') p.industry = Math.min(6, (p.industry || 0) + 0.35);
  else if (def.id === 'coal_mine') p.industry = Math.min(6, (p.industry || 0) + 0.15);
  else if (def.id === 'steelworks') p.industry = Math.min(6, (p.industry || 0) + 0.3);
  else if (def.id === 'railroad') p.industry = Math.min(6, (p.industry || 0) + 0.12);
  if (e.supplyCapacity) p.supplyCapacity += e.supplyCapacity;
  if (e.stability) p.stability = clampNum(p.stability + e.stability, 0, 100);
  if (e.defense) p.defenseBonus = (p.defenseBonus || 0) + e.defense;
  for (const k of ['researchMult', 'tradeMult', 'taxMult', 'adminMult', 'navalCap', 'foodMult', 'production']) {
    if (typeof e[k] === 'number') { p.localMods = p.localMods || {}; p.localMods[k] = (p.localMods[k] || 0) + e[k]; }
  }
  p.strategicValue += def.id === 'fort' || def.id === 'port' || def.id === 'market' ? 0.5 : 0.1;
}

// Develop one of your own, unoccupied provinces with gold and stone.
export function developProvince(state, country, province) {
  const p = province;
  if (!p || p.owner !== country.id || p.controller !== country.id) return { ok: false, reason: 'You can only develop your own, unoccupied provinces.' };
  if (p.development >= 10) return { ok: false, reason: 'The province is already fully developed.' };
  const mods = effectiveModifiers(state, country.id);
  const terrainBuild = GS_TERRAINS[p.terrain]?.build ?? 1;
  const cost = {
    gold: Math.round((70 + p.development * 45) * (1 - Math.min(0.35, mods.devDiscount || 0)) * terrainBuild * priceLevel(state)),
    stone: Math.round((12 + p.development * 4) * terrainBuild),
  };
  if (!canPayCost(country, cost)) return { ok: false, reason: 'Not enough gold or stone.' };
  payCost(state, country, cost);
  p.development = Math.min(10, p.development + 1);
  p.economy = Math.min(2.8, p.economy + 0.08); p.agriculture = Math.min(3.5, p.agriculture + 0.05); p.infrastructure = Math.min(6, p.infrastructure + 0.04); p.strategicValue += 0.2;
  syncProvinceLandmarks(state, p);
  addHistory(state, { type: 'development', countryId: country.id, text: `Development expanded in ${p.name}.`, importance: 1, key: 'history.developed', vars: { province: p.name } });
  addProvinceHistory(state, p, 'development', `Development expanded to level ${p.development} in ${p.name}.`, { key: 'province.developed', vars: { province: p.name, level: p.development } });
  return { ok: true, development: p.development, cost };
}

export function buildingCostFor(state, country, def, province = null) {
  const mods = effectiveModifiers(state, country.id);
  // Mountains and forests make every public work more expensive; plains and coasts are cheaper.
  const terrainBuild = province ? (GS_TERRAINS[province.terrain]?.build ?? 1) : 1;
  const cost = {};
  for (const [k, v] of Object.entries(def.cost || {})) {
    let mult = 1;
    if (k === 'gold') mult = (1 - Math.min(0.25, (mods.devDiscount || 0) * 0.5)) * priceLevel(state);
    if (k === 'gold' || k === 'timber' || k === 'stone') mult *= terrainBuild;
    cost[k] = Math.round(v * mult);
  }
  return cost;
}

// One-off market trade by a country (buy or sell a resource with gold).
export function doMarketTrade(state, country, resource, dir, amount = 100) {
  if (!GS_RESOURCE_BY_ID[resource] || resource === 'gold') return { ok: false, reason: 'Unknown resource.' };
  amount = Math.max(10, Math.min(500, Math.round(amount)));
  // One-off purchases use the country's local market price, which reflects regional scarcity.
  // The world price itself moves only a little: the regional factor must never be folded into it.
  const world = marketPrice(state, resource);
  const price = world * regionalPrice(state, country.id, resource);
  if (dir === 'buy') {
    const cost = Math.round(amount * price * 1.08);
    if (country.treasury < cost) return { ok: false, reason: 'Not enough gold.' };
    country.treasury -= cost;
    country.resources[resource] = (country.resources[resource] || 0) + amount;
    // Buying raises the price a little; selling lowers it.
    state.trade.prices[resource] = Math.round(world * 1.015 * 100) / 100;
    return { ok: true, cost, amount, price, world };
  }
  if (dir === 'sell') {
    if ((country.resources[resource] || 0) < amount) return { ok: false, reason: 'Not enough goods.' };
    const gain = Math.round(amount * price * 0.92);
    country.resources[resource] -= amount;
    country.treasury += gain;
    state.trade.prices[resource] = Math.round(world * 0.985 * 100) / 100;
    return { ok: true, gain, amount, price, world };
  }
  return { ok: false, reason: 'Bad trade direction.' };
}

// ------------------------------------------------------------------ 1.9.0 credit, bonds and crown investment
// Credit rating comes from real finances: reserves, debt burden, stability, war exhaustion, balance and defaults.
export function creditScore(state, c) {
  if (!c) return 40;
  let score = 50;
  score += clampNum((c.treasury || 0) / 30, -25, 20);
  score += clampNum(((c.stability ?? 55) - 50) * 0.6, -18, 18);
  score -= clampNum((c.warExhaustion || 0) * 0.25, 0, 20);
  const lastBalance = c.economy?.lastMonth?.balance ?? 0;
  score += clampNum(lastBalance * 0.4, -8, 8);
  if ((c.treasury || 0) < -50) score -= 15;
  const sinceDefault = Number.isFinite(c.lastDefaultDay) ? state.dayCount - c.lastDefaultDay : 1e9;
  if (sinceDefault < 1825) score -= 12;
  if (c.warToll?.active) score -= 5;
  return clampNum(score, 0, 100);
}
export function creditRatingOf(state, c) {
  const score = creditScore(state, c);
  for (const r of GS_CREDIT.ratings) if (score >= r.min) return r;
  return GS_CREDIT.ratings[GS_CREDIT.ratings.length - 1];
}
export function updateCreditRating(state, c) {
  const rating = creditRatingOf(state, c);
  const prev = c.creditRating;
  c.creditRating = rating.id;
  c.creditScore = Math.round(creditScore(state, c));
  if (prev && prev !== rating.id) {
    // A downgrade is public news for the player; upgrades are silent unless it crosses into investment grade.
    const order = GS_CREDIT.ratings.map(r => r.id);
    if (isHumanSeat(state, c.id) && order.indexOf(rating.id) > order.indexOf(prev)) {
      notify(state, c.id, 'warn', `Credit rating changed: ${rating.id}.`, { key: 'notify.creditRating', vars: { rating: rating.id } });
    }
  }
  return rating;
}
export function realmDebtSummary(state, c) {
  const bonds = Array.isArray(c.bonds) ? c.bonds : [];
  const principal = bonds.reduce((n, b) => n + (b.principal || 0), 0);
  const monthlyInterest = bonds.reduce((n, b) => n + (b.principal || 0) * (b.rate || 0), 0);
  const rating = creditRatingOf(state, c);
  return { principal: Math.round(principal), monthlyInterest: Math.round(monthlyInterest * 100) / 100, bonds: bonds.length, rating: rating.id, rate: rating.rate, score: Math.round(creditScore(state, c)) };
}
// Issue domestic crown bonds: gold now, a monthly coupon, and principal repayment at maturity.
export function issueBond(state, c, amount) {
  if (!c) return { ok: false, reason: 'Unknown realm.' };
  const raw = Number(amount);
  if (!Number.isFinite(raw)) return { ok: false, reason: 'Choose a valid bond amount.' };
  const amt = Math.round(raw);
  if (amt < GS_CREDIT.minAmount || amt > GS_CREDIT.maxAmount) return { ok: false, reason: `Bond amount must be between ${GS_CREDIT.minAmount} and ${GS_CREDIT.maxAmount} gold.` };
  c.bonds = Array.isArray(c.bonds) ? c.bonds : [];
  if (c.bonds.length >= GS_CREDIT.maxActive) return { ok: false, reason: 'Too many bonds are already outstanding.' };
  const rating = creditRatingOf(state, c);
  const bond = { id: 'bond_' + (c.id || 'x') + '_' + (state.nextId?.bond || 1), principal: amt, rate: rating.rate, monthsLeft: GS_CREDIT.maturityMonths, issuedDay: state.dayCount, date: formatDate(state.date), rating: rating.id };
  state.nextId.bond = (state.nextId?.bond || 1) + 1;
  c.bonds.push(bond);
  c.treasury += amt;
  addHistory(state, { type: 'economy', countryId: c.id, text: `${c.name} issued crown bonds for ${amt} gold at ${(rating.rate * 100).toFixed(2)}% monthly interest.`, importance: 2, key: 'history.bondIssued', vars: { country: c.name, amount: amt, rate: (rating.rate * 100).toFixed(2) } });
  if (isHumanSeat(state, c.id)) notify(state, c.id, 'info', `Crown bonds issued: ${amt} gold at ${(rating.rate * 100).toFixed(2)}% monthly interest.`, { key: 'notify.bondIssued', vars: { amount: amt, rate: (rating.rate * 100).toFixed(2) } });
  return { ok: true, bond, rating: rating.id };
}
export function repayBond(state, c, bondId) {
  if (!c) return { ok: false, reason: 'Unknown realm.' };
  const bonds = Array.isArray(c.bonds) ? c.bonds : [];
  const bond = bonds.find(b => b.id === bondId) || (bondId == null ? bonds[0] : null);
  if (!bond) return { ok: false, reason: 'No such bond is outstanding.' };
  if (c.treasury < bond.principal) return { ok: false, reason: 'Not enough gold to repay the bond principal.' };
  c.treasury -= bond.principal;
  c.bonds = bonds.filter(b => b !== bond);
  c.lastBondRepayDay = state.dayCount;
  addHistory(state, { type: 'economy', countryId: c.id, text: `${c.name} repaid crown bonds of ${bond.principal} gold.`, importance: 1, key: 'history.bondRepaid', vars: { country: c.name, amount: bond.principal } });
  if (isHumanSeat(state, c.id)) notify(state, c.id, 'good', `Repaid crown bonds of ${bond.principal} gold.`, { key: 'notify.bondRepaid', vars: { amount: bond.principal } });
  return { ok: true, amount: bond.principal };
}
// Monthly bond settlement: coupons always fall due; maturities are paid from available funds or extended at a higher rate.
function settleBonds(state, c, available) {
  let interest = 0, principal = 0, defaulted = false;
  const bonds = Array.isArray(c.bonds) ? c.bonds.slice() : [];
  for (const b of bonds) {
    interest += (b.principal || 0) * (b.rate || 0);
    b.monthsLeft = (b.monthsLeft ?? GS_CREDIT.maturityMonths) - 1;
    if (b.monthsLeft <= 0) {
      if (available - interest - principal >= b.principal) {
        principal += b.principal;
        c.bonds = c.bonds.filter(x => x !== b);
        c.lastBondRepayDay = state.dayCount;
      } else {
        // Missed maturity: the bond is extended by six months at a penalty rate and the credit rating suffers.
        b.monthsLeft = 6; b.rate = Math.min(0.035, (b.rate || GS_CREDIT.baseRate) + 0.004);
        defaulted = true;
        c.lastDefaultDay = state.dayCount;
        c.stability = clampNum((c.stability || 55) - 1.2, 0, 100);
        addHistory(state, { type: 'economy', countryId: c.id, text: `${c.name} could not repay its maturing bonds; creditors extended the loan at a higher rate.`, importance: 2, key: 'history.bondExtended', vars: { country: c.name } });
        if (isHumanSeat(state, c.id)) notify(state, c.id, 'warn', 'Maturing bonds could not be repaid and were extended at a higher rate.', { key: 'notify.bondExtended' });
      }
    }
  }
  return { interest, principal, defaulted };
}
// Crown Investment: a lasting sink for late-game gold that raises the province's real economy, not just a hoard.
export function crownInvestmentCost(state, c, p) {
  const lvl = Math.max(0, Math.min(GS_INVESTMENT.maxLevel, Math.floor(p?.investment || 0)));
  return Math.round(GS_INVESTMENT.baseCost * Math.pow(GS_INVESTMENT.costGrowth, lvl) * priceLevel(state));
}
export function investProvince(state, c, provinceId) {
  const p = typeof provinceId === 'string' ? state.provinces[provinceId] : provinceId;
  if (!c) return { ok: false, reason: 'Unknown realm.' };
  if (!p) return { ok: false, reason: 'Province not found.' };
  if (p.owner !== c.id || p.controller !== c.id) return { ok: false, reason: 'You can only invest in your own, unoccupied provinces.' };
  const level = Math.max(0, Math.floor(p.investment || 0));
  if (level >= GS_INVESTMENT.maxLevel) return { ok: false, reason: 'This province is already fully invested.' };
  const cost = crownInvestmentCost(state, c, p);
  if (c.treasury < cost) return { ok: false, reason: 'Not enough gold for crown investment.' };
  c.treasury -= cost;
  p.investment = level + 1;
  const e = GS_INVESTMENT.effects;
  p.economy = Math.min(3.2, (p.economy || 1) + (e.economy || 0));
  p.infrastructure = Math.min(6, (p.infrastructure || 1) + (e.infrastructure || 0));
  p.localMods = p.localMods || {};
  p.localMods.tradeMult = (p.localMods.tradeMult || 0) + (e.tradeMult || 0);
  p.localMods.taxMult = (p.localMods.taxMult || 0) + (e.taxMult || 0);
  p.livingStandard = clampNum((p.livingStandard || 45) + 1, 10, 95);
  addProvinceHistory(state, p, 'development', `Crown investment reached level ${p.investment} in ${p.name}.`, { key: 'province.crownInvestment', vars: { province: p.name, level: p.investment } });
  addHistory(state, { type: 'economy', countryId: c.id, text: `${c.name} invested ${cost} gold in ${p.name} (level ${p.investment}).`, importance: 1, key: 'history.crownInvestment', vars: { country: c.name, province: p.name, amount: cost, level: p.investment } });
  if (isHumanSeat(state, c.id)) notify(state, c.id, 'good', `Crown investment completed in ${p.name} (level ${p.investment}).`, { key: 'notify.crownInvestment', vars: { province: p.name, level: p.investment } });
  return { ok: true, level: p.investment, cost };
}

// Grand Strategy economy: monthly budget, resources, trade, construction, prices and population changes.
import {
  GS_RESOURCE_IDS, GS_RESOURCE_BY_ID, GS_BUILDING_BY_ID, GS_TEMPLATE_BY_ID, GS_SCENARIOS,
} from './data_world.js';
import { GS_TECH_BY_ID, GS_ESTATES, GS_ESTATE_KEYS, GS_LAWS, GS_GOVERNMENTS } from './data_politics.js';
import {
  getCountry, getProvince, countryProvinces, countryProvinceIds, effectiveModifiers, provinceOutput, addHistory, notify,
  clampNum, dateKey, formatDate, provinceWeather, hashStr, seasonIndex,
} from './state.js';

export function marketPrice(state, resource) {
  return state.trade.prices[resource] || GS_RESOURCE_BY_ID[resource]?.basePrice || 1;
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
    const supply = 240 + totals[r] * 0.5 + Object.keys(state.countries).length * 30;
    const scarcity = clampNum((supply < 300 ? (300 - supply) / 500 : 0) - (supply > 900 ? (supply - 900) / 3000 : 0), -0.35, 0.65);
    targets[r] = Math.max(0.35, base * (1 + scarcity) * (0.9 + demand * 0.12));
  }
  return targets;
}

export function updatePrices(state) {
  const targets = computeTradePriceTargets(state);
  for (const r of GS_RESOURCE_IDS) {
    const cur = state.trade.prices[r] || GS_RESOURCE_BY_ID[r].basePrice;
    state.trade.prices[r] = Math.round((cur + (targets[r] - cur) * 0.25) * 100) / 100;
  }
}

// Monthly province production, national budget, upkeep, trade agreements, food and manpower.
export function processMonth(state) {
  updatePrices(state);
  const outputs = {};
  // Settle international trade agreements once per month.
  const agGold = {};
  for (const cid of Object.keys(state.countries)) agGold[cid] = 0;
  for (const ag of state.trade.agreements) {
    const seller = state.countries[ag.a], buyer = state.countries[ag.b];
    if (!seller || !buyer) continue;
    if (state.wars.some(w => !w.ended && ((w.attackers.includes(ag.a) && w.defenders.includes(ag.b)) || (w.attackers.includes(ag.b) && w.defenders.includes(ag.a))))) continue;
    const price = marketPrice(state, ag.resource);
    const avail = Math.min(ag.amount, Math.floor(seller.resources[ag.resource] || 0));
    if (!avail) continue;
    const value = avail * price;
    const paid = Math.min(value, Math.max(0, buyer.treasury));
    if (paid <= 0) continue;
    seller.resources[ag.resource] -= avail;
    buyer.resources[ag.resource] = (buyer.resources[ag.resource] || 0) + avail;
    agGold[seller.id] = (agGold[seller.id] || 0) + paid * 0.85;
    agGold[buyer.id] = (agGold[buyer.id] || 0) - paid;
  }
  for (const c of Object.values(state.countries)) {
    const mods = effectiveModifiers(state, c.id);
    const provs = countryProvinces(state, c.id);
    outputs[c.id] = {};
    let totalFoodNeed = 0;
    for (const p of provs) {
      if (p.controller !== c.id) continue; // occupied provinces send their surplus to the controller instead
      const out = provinceOutput(state, p);
      outputs[c.id][p.id] = out;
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
    // Occupied provinces produce for their controller, not their legal owner.
    for (const p of Object.values(state.provinces)) {
      if (p.controller !== c.id || p.owner === c.id) continue;
      const out = provinceOutput(state, p);
      for (const r of GS_RESOURCE_IDS) if (r !== 'food') c.resources[r] = (c.resources[r] || 0) + (out[r] || 0) * 0.6;
      c.resources.food += out.food * 0.8;
      totalFoodNeed += (p.population / 1000) * 0.42;
      c.taxIncome += out.tax * 0.5 * 0.25;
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
      if (state.playerId === c.id) notify(state, c.id, 'warn', `Food shortage in ${c.name}: the granaries are empty.`);
    } else c.foodShortage = false;

    // National treasury: taxes and province trade income.
    const provTax = c.taxIncome;
    const provTrade = c.tradeIncome;

    // Trade agreements are settled above; this country's net share is added here.
    const agreementGold = agGold[c.id] || 0;
    if (agreementGold > 0) { c.resources.food = (c.resources.food || 0); }
    c.agreementGold = agreementGold;
    const totalIncome = provTax + provTrade + agreementGold;
    c.treasury += totalIncome;

    // Expenses: army, fleet, administration, court, buildings upkeep, research and interest.
    const controlled = Object.values(state.provinces).filter(p => p.controller === c.id);
    const armyUpkeep = state.armies.filter(a => a.country === c.id).reduce((n, a) => n + a.strength * 4 * ((GS_TEMPLATE_BY_ID[a.template] || {}).upkeepMult || 1), 0) * Math.max(0.5, 1 - (mods.goldUpkeepDown || 0));
    const fleetUpkeep = state.fleets.filter(f => f.country === c.id).reduce((n, f) => n + f.ships * 3 + f.transports * 2, 0);
    const adminUpkeep = controlled.length * 1.8 * (1 + (mods.goldUpkeep || 0)) * (0.9 + (c.adminEfficiency || 50) / 500 + 0.1);
    const courtUpkeep = controlled.length ? 6 + (1 + (mods.goldUpkeep || 0)) : 0;
    let buildingUpkeep = 0;
    for (const p of controlled) for (const lv of Object.values(p.buildings || {})) buildingUpkeep += (lv || 0) * 0.35;
    buildingUpkeep *= Math.max(0.5, 1 + (mods.goldUpkeep || 0) * 0.5);
    const researchCost = c.research ? (GS_TECH_BY_ID[c.research.id]?.cost || 100) * 0.012 : 0;
    const interest = c.treasury < 0 ? Math.min(80, Math.abs(c.treasury) * 0.012) : 0;
    const expenses = { army: armyUpkeep, fleet: fleetUpkeep, admin: adminUpkeep, court: courtUpkeep, buildings: buildingUpkeep, research: researchCost, interest };
    let totalExpenses = 0;
    for (const v of Object.values(expenses)) totalExpenses += v;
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
      addHistory(state, { type: 'economy', countryId: c.id, text: `${c.name} defaulted on its debts; the crown's credit is ruined.`, importance: 3 });
      if (state.playerId === c.id) notify(state, c.id, 'warn', 'The treasury defaulted: debts were written off at a heavy cost.');
      c.debt = 0; c.debtWarned = false;
    } else if (c.treasury < 0) {
      c.debt = Math.max(0, -c.treasury);
      if (c.debt > 400) { c.stability = clampNum(c.stability - 0.4, 0, 100); if (state.playerId === c.id && !c.debtWarned) { notify(state, c.id, 'warn', 'The treasury is in debt. Reduce spending or raise income.'); c.debtWarned = true; } }
    } else { c.debt = 0; c.debtWarned = false; }

    // Monthly manpower.
    const pop = provs.reduce((n, p) => n + p.population, 0);
    const maxManpower = Math.max(4000, pop * 0.06);
    c.manpower = Math.min(maxManpower, c.manpower + pop * 0.0007 * (1 + (mods.recruitment || 0)));
    c.income = totalIncome;
    c.expense = totalExpenses;
    c.taxIncome = 0; c.tradeIncome = 0; c.agreementGold = 0;
    c.economy.lastMonth = { month: dateKey(state.date), tax: provTax, trade: provTrade, agreements: agreementGold, totalIncome, expenses, totalExpenses, balance: totalIncome - totalExpenses };
    c.economy.history.push(c.economy.lastMonth);
    if (c.economy.history.length > 120) c.economy.history.shift();
  }
  // Population and province drift are monthly too (slow rates).
  processPopulationMonth(state);
  return outputs;
}

export function processPopulationMonth(state) {
  const season = seasonIndex(state.date);
  for (const p of Object.values(state.provinces)) {
    const owner = state.countries[p.owner];
    const mods = owner ? effectiveModifiers(state, p.owner) : {};
    const out = provinceOutput(state, p);
    // Society values drift toward what the local economy and institutions can support.
    const lsTarget = clampNum(30 + out.economy * 8 + p.urbanShare * 18 + (p.buildings.market || 0) * 4 + (p.buildings.school || 0) * 3 + (p.buildings.granary || 0) * 3 + ((owner?.stability || 55) - 50) * 0.25 - (p.devastation || 0) * 0.15 + (p.climate === 'Mediterranean' ? 3 : p.climate === 'Subarctic' ? -4 : 0), 10, 95);
    p.livingStandard = clampNum((p.livingStandard ?? 45) + (lsTarget - (p.livingStandard ?? 45)) * 0.04, 10, 95);
    const unTarget = clampNum(0.05 + p.urbanShare * 0.12 - out.economy * 0.028 - (p.buildings.workshop || 0) * 0.025 - (p.buildings.market || 0) * 0.012 + (owner?.warExhaustion || 0) * 0.0006, 0.01, 0.4);
    p.unemployment = clampNum((p.unemployment ?? 0.06) + (unTarget - (p.unemployment ?? 0.06)) * 0.05, 0.01, 0.4);
    const litTarget = clampNum(0.06 + (p.buildings.school || 0) * 0.11 + (p.buildings.university || 0) * 0.22 + p.urbanShare * 0.22 + (p.livingStandard - 40) * 0.002 + (p.buildings.church || 0) * 0.02, 0.02, 0.85);
    p.literacy = clampNum((p.literacy ?? 0.12) + (litTarget - (p.literacy ?? 0.12)) * 0.02, 0.02, 0.85);
    const foodGood = (owner && owner.foodShortage) ? -0.0015 : (season === 0 ? 0.00004 : 0.00012);
    const climateBirth = p.climate === 'Subarctic' ? -0.00002 : p.climate === 'Mediterranean' ? 0.00003 : 0;
    let rate = (p.controller !== p.owner ? -0.0012 : 0) + foodGood + climateBirth + (mods.popGrowth || 0) / 10 + (p.stability - 55) / 300000 + (p.livingStandard - 50) / 400000 + (out.weather === 'Drought' ? -0.0002 : 0) - Math.max(0, (p.unemployment || 0) - 0.12) * 0.002;
    rate = clampNum(rate, -0.003, 0.0018);
    p.population = Math.max(800, Math.round(p.population * (1 + rate)));
    // Urbanisation grows with trade, markets and schools.
    const urbanTarget = clampNum(0.12 + (p.buildings.market || 0) * 0.035 + (p.buildings.school || 0) * 0.015 + (p.buildings.port || 0) * 0.02 + (p.buildings.workshop || 0) * 0.012 + (p.terrain === 'coast' ? 0.04 : 0), 0.08, 0.48);
    p.urbanShare += (urbanTarget - p.urbanShare) * 0.02;
    p.ruralShare = 1 - p.urbanShare;
    // Migration: people move to neighbouring provinces of the same realm with a better living standard and work.
    if (state.dayCount % 30 === 0 && p.controller === p.owner) {
      const geo = state.world.provinces[p.index];
      if (!geo) continue;
      let dest = null;
      for (const nb of geo.neighbors) {
        const q = state.world.provinces[nb];
        const cand = state.provinces[q.id];
        if (!cand || cand.owner !== p.owner || cand.controller !== p.owner) continue;
        const betterLife = cand.livingStandard > p.livingStandard + 6 && cand.unemployment < p.unemployment;
        const olderMigration = cand.stability > p.stability + 12 && cand.economy > p.economy + 0.35 && cand.population < p.population * 2;
        if ((betterLife || olderMigration) && cand.population < p.population * 2.2) { dest = cand; break; }
      }
      if (dest) {
        const move = Math.round(p.population * 0.0008 + 12);
        p.population -= move; dest.population += move;
      }
    }
  }
}

// Daily construction queue advancement.
export function processConstruction(state) {
  for (const c of Object.values(state.countries)) {
    if (!c.construction || !c.construction.length) continue;
    const mods = effectiveModifiers(state, c.id);
    const capacity = 1 + ((c.adminEfficiency || 50) >= 65 ? 1 : 0) + (c.techs.guild_masons ? 1 : 0);
    const queue = c.construction.slice().sort((a, b) => (b.priority || 1) - (a.priority || 1) || a.id - b.id);
    let active = 0;
    for (const proj of queue) {
      if (active >= capacity) break;
      active++;
      proj.progress += 1 + (mods.buildSpeed || 0) * 0.7;
      if (proj.progress >= proj.days) {
        finishBuilding(state, c, proj);
        c.construction = c.construction.filter(x => x !== proj);
      }
    }
  }
}

export function finishBuilding(state, country, proj) {
  const p = getProvince(state, proj.provinceId);
  const def = GS_BUILDING_BY_ID[proj.type];
  if (!p || !def) return;
  p.buildings = p.buildings || {};
  p.buildings[proj.type] = (p.buildings[proj.type] || 0) + 1;
  applyBuildingEffects(state, p, def);
  if (proj.type === 'port') p.port = true;
  addHistory(state, { type: 'construction', countryId: country.id, text: `${def.name} completed in ${p.name}.`, importance: 1 });
  if (state.playerId === country.id) notify(state, country.id, 'good', `${def.name} completed in ${p.name}.`);
}
export function applyBuildingEffects(state, p, def) {
  const e = def.effects || {};
  // Building effects are applied exactly as listed in the building data (values are deliberately small and bounded).
  if (e.agriculture) p.agriculture = Math.min(3.5, p.agriculture + e.agriculture);
  if (e.economy) p.economy = Math.min(2.8, p.economy + e.economy);
  if (e.infrastructure) p.infrastructure = Math.min(6, p.infrastructure + e.infrastructure);
  if (e.fortification) p.fortification += e.fortification;
  if (e.education) p.education = (p.education || 0) + e.education;
  if (def.id === 'workshop') p.industry = Math.min(4, (p.industry || 0) + 0.25);
  else if (def.id === 'mine') p.industry = Math.min(4, (p.industry || 0) + 0.15);
  else if (def.id === 'market' || def.id === 'port') p.industry = Math.min(4, (p.industry || 0) + 0.08);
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
  const cost = {
    gold: Math.round((70 + p.development * 45) * (1 - Math.min(0.35, mods.devDiscount || 0))),
    stone: Math.round(12 + p.development * 4),
  };
  if (!canPayCost(country, cost)) return { ok: false, reason: 'Not enough gold or stone.' };
  payCost(state, country, cost);
  p.development = Math.min(10, p.development + 1);
  p.economy = Math.min(2.8, p.economy + 0.08); p.agriculture = Math.min(3.5, p.agriculture + 0.05); p.infrastructure = Math.min(6, p.infrastructure + 0.04); p.strategicValue += 0.2;
  addHistory(state, { type: 'development', countryId: country.id, text: `Development expanded in ${p.name}.`, importance: 1 });
  return { ok: true, development: p.development, cost };
}

export function buildingCostFor(state, country, def) {
  const mods = effectiveModifiers(state, country.id);
  const cost = {};
  for (const [k, v] of Object.entries(def.cost || {})) cost[k] = Math.round(v * (k === 'gold' ? 1 - Math.min(0.25, (mods.devDiscount || 0) * 0.5) : 1));
  return cost;
}

// One-off market trade by a country (buy or sell a resource with gold).
export function doMarketTrade(state, country, resource, dir, amount = 100) {
  if (!GS_RESOURCE_BY_ID[resource] || resource === 'gold') return { ok: false, reason: 'Unknown resource.' };
  amount = Math.max(10, Math.min(500, Math.round(amount)));
  const price = marketPrice(state, resource);
  if (dir === 'buy') {
    const cost = Math.round(amount * price * 1.08);
    if (country.treasury < cost) return { ok: false, reason: 'Not enough gold.' };
    country.treasury -= cost;
    country.resources[resource] = (country.resources[resource] || 0) + amount;
    // Buying raises the price a little; selling lowers it.
    state.trade.prices[resource] = Math.round(price * 1.015 * 100) / 100;
    return { ok: true, cost, amount, price };
  }
  if (dir === 'sell') {
    if ((country.resources[resource] || 0) < amount) return { ok: false, reason: 'Not enough goods.' };
    const gain = Math.round(amount * price * 0.92);
    country.resources[resource] -= amount;
    country.treasury += gain;
    state.trade.prices[resource] = Math.round(price * 0.985 * 100) / 100;
    return { ok: true, gain, amount, price };
  }
  return { ok: false, reason: 'Bad trade direction.' };
}

// Grand Strategy internal politics: research, focus, laws, estates, stability, events, succession and court.
import { GS_TECH_BY_ID, GS_LAW_BY_ID, GS_LAWS, GS_GOVERNMENTS, GS_FOCUS_BY_ID, GS_FOCUSES, GS_DECISION_BY_ID, GS_DECISIONS, GS_EVENTS, GS_EVENT_BY_ID, GS_CHAIN_EVENTS, GS_CHAIN_EVENT_BY_ID, GS_ESTATE_KEYS, GS_TRAITS } from './data_politics.js';
import { GS_POLICIES, GS_PROJECT_BY_ID, GS_PROJECTS } from './data_world.js';
import { GS_CRISIS_EVENTS, GS_CRISIS_EVENT_BY_ID } from './data_history.js';
import { GS_NAMES } from './data_countries.js';
import {
  getCountry, getProvince, countryProvinces, effectiveModifiers, addEstateLoyalty, addHistory, notify, nextRandom, randInt, pick, chance,
  clampNum, dateKey, seasonOf, pairKey, rulerAlignment, lineageEntry, addProvinceHistory, provinceTradeHubLevel, provinceSpecialization,
  isHumanSeat,
} from './state.js';
import { addResource, canPayCost, payCost, applyProjectBoost } from './economy.js';

export function applyEffects(state, country, effects = {}, id = 'effect') {
  for (const [k, v] of Object.entries(effects || {})) {
    if (k === 'provinceEffect') {
      // Provincial effects need a target province; resolveEventChoice applies them with the right province.
      continue;
    } else if (k === 'crisisRelief') {
      country.crisis = country.crisis || { pressure: 0, stage: 'calm', sinceDay: state.dayCount, peak: 0 };
      country.crisis.pressure = Math.round(clampNum((country.crisis.pressure || 0) - v, 0, 100) * 10) / 10;
      country.crisis.stage = country.civilWar ? 'civil_war' : (country.crisis.pressure >= 50 ? 'crisis' : country.crisis.pressure >= 25 ? 'tension' : 'calm');
      country.crisis.sinceDay = state.dayCount;
    } else if (k === 'inflationRelief') {
      if (state.inflation && v > 0) {
        // A single realm's coin reform eases its own burden a little; it cannot undo world prices on its own.
        state.inflation.index = clampNum((state.inflation.index || 100) * (1 - Math.min(0.02, v * 0.0008)), 60, 1200);
        state.inflation.rate = clampNum((state.inflation.rate || 0) - v * 0.00005, -0.001, 0.01);
      }
    } else if (k === 'mods') {
      country.modifiers = country.modifiers || [];
      country.modifiers.push({ id, mods: v, label: id });
    } else if (k === 'tempMods' && v && typeof v === 'object') {
      // Temporary modifiers nested inside event effects, e.g. { days: 1825, mods: { tradeMult: 0.04 } }.
      // 2.4.0: chain events already used this shape; it now really applies and expires.
      country.modifiers = country.modifiers || [];
      country.modifiers.push({ id: id + '_temp', label: id + '_temp', mods: v.mods || {}, expiresDay: state.dayCount + (v.days || 730), startedDay: state.dayCount });
    } else if (k === 'estate') {
      addEstateLoyalty(country, v);
    } else if (k === 'relationAll') {
      for (const other of Object.values(state.countries)) {
        if (other.id === country.id) continue;
        const key = pairKey(country.id, other.id);
        state.diplomacy.relations[key] = clampNum((state.diplomacy.relations[key] || 0) + v, -100, 100);
      }
    } else if (typeof v === 'number') {
      addResource(state, country, k, v);
    }
  }
}

// ------------------------------------------------------------------ daily research and national focus
export function processResearchFocus(state) {
  const maxTech = Object.values(state.countries).reduce((n, c) => Math.max(n, Object.keys(c.techs || {}).length), 0);
  for (const c of Object.values(state.countries)) {
    const mods = effectiveModifiers(state, c.id);
    // Realms behind the leading power learn faster: a bounded catch-up bonus from the technology gap.
    c.techLag = Math.max(0, maxTech - Object.keys(c.techs || {}).length);
    const lagBonus = Math.min(0.15, c.techLag * 0.015);
    if (c.research) {
      const tech = GS_TECH_BY_ID[c.research.id];
      if (!tech) c.research = null;
      else {
        // 1.9.0: missing tools or iron and a war-weary realm slow research just as they slow public works.
        const exhaustSlow = 1 - Math.min(0.2, Math.max(0, (c.warExhaustion || 0) - 50) / 250);
        c.research.progress += 1 * (1 + (mods.researchMult || 0) + lagBonus) * (c.researchPenalty ?? 1) * exhaustSlow;
        if (c.research.progress >= tech.days) {
          c.techs[tech.id] = true;
          c.research = null;
          addHistory(state, { type: 'technology', countryId: c.id, text: `${c.name} discovered ${tech.name}.`, importance: 2, key: 'history.tech', vars: { country: c.name, tech: tech.name } });
          notify(state, c.id, 'good', `Research complete: ${tech.name}.`, { key: 'notify.tech', vars: { tech: tech.name } });
        }
      }
    }
    if (c.focus) {
      const def = GS_FOCUS_BY_ID[c.focus.id];
      if (!def) c.focus = null;
      else {
        c.focus.progress += 1;
        if (c.focus.progress >= def.days) {
          c.focusDone = c.focusDone || [];
          if (!c.focusDone.includes(def.id)) c.focusDone.push(def.id);
          if (def.effects && def.effects.one) applyEffects(state, c, def.effects.one, 'focus_' + def.id);
          c.focus = null;
          addHistory(state, { type: 'focus', countryId: c.id, text: `${c.name} completed the national focus ${def.name}.`, importance: 2, key: 'history.focus', vars: { country: c.name, focus: def.name } });
          notify(state, c.id, 'good', `National focus complete: ${def.name}.`, { key: 'notify.focus', vars: { focus: def.name } });
        }
      }
    }
  }
}

// ------------------------------------------------------------------ monthly politics and society
export function processPoliticsMonth(state) {
  for (const c of Object.values(state.countries)) {
    const mods = effectiveModifiers(state, c.id);
    const gov = GS_GOVERNMENTS[c.government] || { mods: {} };
    const provs = countryProvinces(state, c.id);
    const wars = state.wars.filter(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
    const atWar = wars.length > 0;
    const pop = provs.reduce((n, p) => n + p.population, 0);
    // 2.3.0: living standards and unemployment are not only statistics. They shape stability, approval and unrest.
    const socialPop = Math.max(1, pop);
    const avgUnemployment = provs.reduce((n, p) => n + p.population * (p.unemployment ?? 0.06), 0) / socialPop;
    const avgLiving = provs.reduce((n, p) => n + p.population * (p.livingStandard ?? 45), 0) / socialPop;
    const unemploymentSting = Math.max(0, avgUnemployment - 0.08);
    const livingSting = Math.max(0, 42 - avgLiving);
    const armies = state.armies.filter(a => a.country === c.id);
    const armyStrength = armies.reduce((n, a) => n + a.strength, 0);
    const occupiedCount = Object.values(state.provinces).filter(p => p.owner === c.id && p.controller !== c.id).length;

    // Estates drift from laws, stability, war and government.
    let avgLoyalty = 0;
    for (const k of GS_ESTATE_KEYS) {
      const e = c.estates[k]; if (!e) continue;
      let target = 50;
      if (k === 'nobility') target += (c.laws.land_ownership === 'noble_estates' ? 12 : -6) + (c.laws.regional_autonomy === 'autonomous_duchies' ? 8 : -4) + (c.laws.administration === 'royal_officials' ? -5 : 4);
      if (k === 'clergy') target += (c.laws.religious_tolerance === 'strict_faith' ? 10 : c.laws.religious_tolerance === 'secular_court' ? -14 : -4) + (c.laws.education === 'church_schools' ? 6 : 0);
      if (k === 'merchants') target += (c.laws.trade_regulation === 'free_trade' ? 12 : c.laws.trade_regulation === 'royal_monopolies' ? -10 : 0) + (c.laws.religious_tolerance === 'pluralist' ? 5 : 0);
      if (k === 'guilds') target += (c.laws.trade_regulation === 'guild_charters' ? 12 : c.laws.trade_regulation === 'free_trade' ? -6 : 0) + (c.laws.education === 'town_schools' ? 6 : 0);
      if (k === 'peasantry') target += (c.laws.taxation === 'high_tax' ? -14 : c.laws.taxation === 'low_tax' ? 8 : 0) + (c.laws.land_ownership === 'free_peasantry' ? 12 : c.laws.land_ownership === 'noble_estates' ? -6 : 0) + (atWar ? -5 : 5);
      if (k === 'military') target += (atWar ? 8 : -2) + (c.laws.military_obligations === 'professional_army' ? 12 : 0) + (c.laws.court_policy === 'splendid_court' ? 4 : 0);
      if (k === 'burghers') target += (c.laws.trade_regulation === 'free_trade' ? 8 : c.laws.trade_regulation === 'royal_monopolies' ? -8 : 3) + (c.laws.education === 'town_schools' ? 8 : 0) + (c.laws.regional_autonomy === 'federal_compact' ? 6 : 0) + (c.laws.taxation === 'high_tax' ? -6 : 0) + (c.economy.lastMonth && c.economy.lastMonth.trade > 10 ? 4 : 0);
      if (k === 'officials') target += (c.laws.administration === 'central_chancery' ? 12 : c.laws.administration === 'royal_officials' ? 8 : -4) + (c.laws.taxation === 'high_tax' ? -3 : 0) + (c.laws.regional_autonomy === 'unitary' ? 6 : 0) + ((c.adminEfficiency || 50) - 50) * 0.1;
      target += (c.stability - 55) * 0.25 + (c.legitimacy - 55) * 0.1 - c.corruption * 0.12;
      e.loyalty = clampNum(e.loyalty + (target - e.loyalty) * 0.08, 0, 100);
      let infTarget = 20;
      if (k === 'nobility') infTarget += (c.laws.land_ownership === 'noble_estates' ? 10 : -5) + (c.laws.regional_autonomy === 'autonomous_duchies' ? 8 : 0);
      if (k === 'clergy') infTarget += (c.laws.religious_tolerance === 'strict_faith' ? 8 : -4);
      if (k === 'merchants') infTarget += (c.laws.trade_regulation === 'free_trade' ? 8 : 0) + (c.economy.lastMonth ? Math.max(0, c.economy.lastMonth.trade) * 0.15 : 0);
      if (k === 'guilds') infTarget += (c.laws.trade_regulation === 'guild_charters' ? 8 : 0);
      if (k === 'peasantry') infTarget += (c.laws.land_ownership === 'free_peasantry' ? 8 : 0) + (c.laws.military_obligations === 'militia_service' ? 4 : 0);
      if (k === 'military') infTarget += Math.min(15, armyStrength * 0.6) + (atWar ? 8 : 0);
      if (k === 'burghers') infTarget += (c.laws.trade_regulation === 'free_trade' ? 8 : 0) + (c.laws.education === 'town_schools' ? 5 : 0) + Math.min(8, (c.economy.lastMonth?.trade || 0) * 0.1);
      if (k === 'officials') infTarget += (c.laws.administration === 'central_chancery' ? 12 : c.laws.administration === 'royal_officials' ? 7 : 0) + ((c.adminEfficiency || 50) - 50) * 0.08;
      e.influence = clampNum(e.influence + (infTarget - e.influence) * 0.05, 5, 65);
      avgLoyalty += e.loyalty;
    }
    avgLoyalty /= GS_ESTATE_KEYS.length;

    // War exhaustion grows in long wars and fades in peace. Calm years are counted for peace chains; war recovery speeds healing.
    const recovering = !atWar && c.lastWarEndDay != null && state.dayCount - c.lastWarEndDay < 1095;
    if (atWar) {
      const longest = Math.max(...wars.map(w => state.dayCount - w.startDay));
      c.warExhaustion = clampNum(c.warExhaustion + 0.5 + (longest > 365 ? 0.4 : 0) + (wars.length > 1 ? 0.2 : 0), 0, 100);
      c.peaceDays = 0;
    } else {
      c.warExhaustion = clampNum(c.warExhaustion - (recovering ? 2.0 : 1.4), 0, 100);
      c.peaceDays = (c.peaceDays || 0) + 30;
    }

    // Stability target from institutions, estates, war, unrest, food, overextension and government.
    // Large, diverse and expensive realms carry more friction: inflation, cultural tension and sheer size weigh on order.
    const overPenalty = Math.min(10, (c.overextension || 0) * 0.06);
    const controlledCount = provs.filter(p => p.controller === c.id).length;
    const avgCultTension = provs.length ? provs.reduce((n, p) => n + (p.culturalTension || 0), 0) / provs.length : 0;
    const inflationPenalty = Math.min(9, Math.max(0, (state.inflation?.index ?? 100) - 112) * 0.07);
    const scalePenalty = Math.min(8, Math.max(0, controlledCount - 10) * 0.5);
    const tensionPenalty = Math.min(8, avgCultTension * 0.09);
    const baseStab = 55 + (gov.mods.stability || 0) * 1.5 + (c.legitimacy - 55) * 0.18 + (c.approval - 55) * 0.10 + (avgLoyalty - 55) * 0.25
      - c.corruption * 0.18 - c.warExhaustion * 0.22 - c.unrest * 0.15 + (mods.stability || 0) * 0.5 + (c.foodShortage ? -8 : 3)
      - occupiedCount * 2 + (c.tolerance - 50) * 0.04 + (c.ruler ? (c.ruler.adm - 4) * 1.2 : 0)
      - (c.regency ? 3 : 0) - (c.successionCrisis ? 2.5 : 0) - overPenalty + (recovering ? 1.5 : 0)
      - inflationPenalty - scalePenalty - tensionPenalty - unemploymentSting * 45 - livingSting * 0.12;
    c.stability = clampNum(c.stability + (baseStab - c.stability) * 0.12, 0, 100);
    // Legitimacy and approval settle around a normal level: no ruler is beyond doubt forever.
    c.legitimacy = clampNum(c.legitimacy + (0.35 + (mods.legitimacy || 0) * 0.4 + (c.ruler ? (c.ruler.dip - 4) * 0.25 : 0) + (c.stability - 50) * 0.025 - Math.max(0, c.legitimacy - 58) * 0.14) * 0.5, 0, 100);
    c.approval = clampNum(c.approval + ((c.stability - 50) * 0.06 + (c.foodShortage ? -4 : 1.3) + (avgLoyalty - 50) * 0.12 + (c.taxRate < 0.5 ? 1.2 : 0)
      - Math.min(5, unemploymentSting * 35) - livingSting * 0.1
      - Math.max(0, c.approval - 55) * 0.24 - Math.min(2, Math.max(0, (state.inflation?.index ?? 100) - 110) * 0.03)) * 0.5, 0, 100);
    c.unity = clampNum(c.unity + (((c.policies.culture === 'integration' ? 0.4 : 0) + (c.stability - 55) * 0.03 - c.unrest * 0.04) + (mods.unity || 0)) * 0.6, 0, 100);
    c.authority = clampNum(c.authority + ((c.laws.administration === 'central_chancery' ? 0.5 : 0) + (c.laws.regional_autonomy === 'unitary' ? 0.3 : 0) - (c.laws.regional_autonomy === 'autonomous_duchies' ? 0.2 : 0) + (c.legitimacy - 50) * 0.02) * 0.5, 0, 100);
    c.corruption = clampNum(c.corruption + ((16 - (mods.adminMult || 0) * 25 - (c.adminEfficiency - 50) * 0.25 - (mods.corruptionDown || 0) * 25 - c.stability * 0.06) - c.corruption) * 0.08, 0, 100);
    c.adminEfficiency = clampNum(50 + (mods.adminMult || 0) * 100 + (c.laws.administration === 'central_chancery' ? 6 : 0) + (c.stability - 50) * 0.2 - c.corruption * 0.35 - (c.regency ? 6 : 0), 0, 100);
    const cyclePhase = c.cycle?.phase || 'Stable';
    const cycleUnrest = cyclePhase === 'Depression' ? 0.9 : cyclePhase === 'Recession' ? 0.45 : cyclePhase === 'Boom' ? -0.2 : 0;
    // Unrest follows real grievances: inflation, taxes, cultural tension, occupation, war, hunger and estates.
    const inflSting = Math.min(10, Math.max(0, (state.inflation?.index ?? 100) - 110) * 0.12);
    const taxSting = c.laws.taxation === 'high_tax' ? 16 : c.laws.taxation === 'low_tax' ? -3 : 3;
    const cultSting = Math.min(12, avgCultTension * 0.28);
    const estateSting = avgLoyalty < 52 ? (52 - avgLoyalty) * 0.6 : 0;
    const unrestTarget = clampNum(6 + inflSting + taxSting + cultSting + occupiedCount * 9 + Math.max(0, c.warExhaustion - 20) * 0.35
      + (c.foodShortage ? 22 : 0) + (c.stability < 45 ? 12 : 0) + cycleUnrest * 12 + estateSting + Math.min(8, (c.overextension || 0) * 0.25)
      + unemploymentSting * 60 + livingSting * 0.25
      + (c.successionCrisis ? 8 : 0) - (c.regency ? 0 : 0), 0, 100);
    c.unrest = clampNum(c.unrest + (unrestTarget - c.unrest) * 0.06, 0, 100);
    c.approval = clampNum(c.approval + ((cyclePhase === 'Depression' ? -1.2 : cyclePhase === 'Recession' ? -0.5 : cyclePhase === 'Boom' ? 0.4 : 0)) * 0.5, 0, 100);
    c.tolerance = clampNum(c.tolerance + ((c.laws.religious_tolerance === 'pluralist' || c.laws.religious_tolerance === 'secular_court' || c.policies.religion === 'tolerance' ? 58 : 45) - c.tolerance) * 0.05, 0, 100);
    c.prestige = Math.max(0, c.prestige + (mods.prestigePerTurn || 0) * 2 + (c.stability > 65 ? 0.15 : 0) + (atWar && c.warExhaustion < 30 ? 0.05 : 0));
    c.influence = Math.min(100, c.influence + 0.6 + (mods.diploMult || 0) * 2);
    const provsCult = provs.filter(p => p.culture === c.culture).length;
    const provsRel = provs.filter(p => p.religion === c.religion).length;
    c.cultureInfluence = Math.round((c.prestige * 0.25 + (provsCult / Math.max(1, provs.length)) * 30 + (c.focusDone || []).filter(f => ['cultural_institutions', 'religious_institutions', 'scientific_advancement'].includes(f)).length * 6 + (mods.cultureInfluence || 0) * 80 + c.unity * 0.15 + (c.cultureInfluenceBonus || 0) * 18) * 10) / 10;
    c.religiousInfluence = Math.round(((c.laws.religious_tolerance === 'strict_faith' ? 18 : 8) + (provsRel / Math.max(1, provs.length)) * 30 + (c.tolerance * 0.15) + (c.policies.religion === 'established_faith' ? 10 : 0) + (mods.cultureInfluence || 0) * 20 + (c.religiousInfluenceBonus || 0) * 18) * 10) / 10;
    c.treasurySummary = c.economy.lastMonth || null;

    // Local province stability drifts toward national stability, modified by occupation and local buildings.
    for (const p of provs) {
      const target = clampNum(c.stability + (p.controller !== p.owner ? -25 : 0) + (p.buildings.church || 0) * 3 - p.devastation * 0.2, 0, 100);
      p.stability = clampNum(p.stability + (target - p.stability) * 0.12, 0, 100);
      if (p.devastation > 0) p.devastation = Math.max(0, p.devastation - (recovering ? 0.75 : 0.4));
    }
    checkCountryEvents(state, c);
  }
  // Religion and culture spread slowly under strong policies (not instant).
  for (const p of Object.values(state.provinces)) {
    const owner = state.countries[p.owner]; if (!owner) continue;
    if (p.controller !== p.owner) continue;
    if (p.religion !== owner.religion && owner.laws.religious_tolerance === 'strict_faith' && state.dayCount % 60 === 0 && p.stability > 45) {
      if (chance(state, 0.12)) { p.religion = owner.religion; }
    }
  }
}

// ------------------------------------------------------------------ events
export function eventCanTrigger(state, c, def) {
  const m = def.trigger || 'none';
  if (m === 'food_low') return !!c.foodShortage || (c.resources.food || 0) < 40;
  if (m === 'food_surplus') return !c.foodShortage && (c.resources.food || 0) > 260;
  if (m === 'stability_low') return c.stability < 42;
  if (m === 'stability_mid') return c.stability >= 35 && c.stability < 72;
  if (m === 'prestige_high') return c.prestige >= 35;
  if (m === 'always') return true;
  if (m === 'war_exhaustion') return c.warExhaustion > 28 && state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  if (m === 'trade_boom') return (c.economy.lastMonth && c.economy.lastMonth.trade > 18) || state.trade.agreements.some(a => a.a === c.id || a.b === c.id);
  if (m === 'urban_disease') return Object.values(state.provinces).some(p => p.owner === c.id && p.controller === c.id && ((p.urbanShare > 0.26 && p.population > 42000) || (p.livingStandard ?? 50) < 38));
  if (m === 'migration_pressure') return Object.values(state.provinces).some(p => p.owner === c.id && p.controller === c.id && p.urbanShare > 0.24 && p.population > 52000) || Object.values(state.provinces).some(p => p.owner !== c.id && p.controller !== p.owner && (p.livingStandard ?? 50) < 38);
  if (m === 'dynasty_age') return !!(c.ruler && state.date.year - (c.ruler.reignStart || state.date.year) >= 5);
  if (m === 'military_unrest') return (c.estates.military && c.estates.military.loyalty < 42) || (c.warExhaustion > 40 && state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id))));
  if (m === 'stability_high') return c.stability > 68;
  if (m === 'low_legitimacy') return c.legitimacy < 40;
  if (m === 'high_corruption') return c.corruption > 30;
  if (m === 'unrest') return c.unrest > 35;
  if (m === 'at_war') return state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  if (m === 'peace') return state.dayCount > 60 && !state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  if (m === 'urban_crowding' || m === 'plague_risk') return Object.values(state.provinces).some(p => p.owner === c.id && p.controller === c.id && p.urbanShare > 0.27 && p.population > 42000);
  if (m === 'dynasty') return !!c.ruler;
  if (m === 'low_military_loyalty') return !!(c.estates.military && c.estates.military.loyalty < 42);
  if (m === 'low_approval') return c.approval < 40;
  if (m === 'economic_crisis') return c.treasury < 0 || !!(c.economy.lastMonth && c.economy.lastMonth.balance < -8);
  if (m === 'famine') return !!c.foodShortage;
  if (m === 'recession') return c.cycle && (c.cycle.phase === 'Recession' || c.cycle.phase === 'Depression');
  if (m === 'economic_boom') return c.cycle && c.cycle.phase === 'Boom' && Object.values(state.provinces || {}).some(p => p.owner === c.id && p.controller === c.id && ((p.buildings.workshop || 0) > 0 || (p.buildings.mine || 0) > 0));
  if (m === 'infrastructure_strain') return Object.values(state.provinces || {}).some(p => p.owner === c.id && p.controller === c.id && p.population > 42000 && (p.infrastructure || 1) < 1.25 && (p.buildings.road || 0) < 2);
  if (m === 'border_tension') { const rivals = (state.diplomacy.rivals || []).filter(k => k.split('|').includes(c.id)); if (!rivals.length) return false; return Object.values(state.provinces || {}).some(p => { if (p.owner !== c.id) return false; const geo = state.world?.provinces?.find(g => g.id === p.id); return !!(geo && geo.neighbors.some(ni => { const q = state.provinces[state.world.provinces[ni].id]; return q && rivals.some(k => k.split('|').some(id => id !== c.id && (id === q.owner || id === q.controller))); })); }); }
  if (m === 'high_tension') return (state.worldTension || 0) >= 45 && !state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  // 1.8.0 crisis, culture, inflation, espionage, siege and ultimatum triggers use real state.
  const pressure = c.crisis?.pressure ?? 0;
  if (m === 'crisis_noble') return pressure >= 30 && !!(c.estates?.nobility && c.estates.nobility.loyalty < 50);
  if (m === 'crisis_tension') return pressure >= 28 && !c.civilWar;
  if (m === 'crisis_army') return pressure >= 32 && ((c.estates?.military && c.estates.military.loyalty < 48) || (c.warExhaustion || 0) > 30);
  if (m === 'crisis_high') return pressure >= 58 || (c.stability < 38 && (c.unrest || 0) > 38);
  if (m === 'civil_war_active') return !!c.civilWar;
  if (m === 'revolution_recent') return c.lastRevolutionDay != null && state.dayCount - c.lastRevolutionDay <= 1460;
  if (m === 'cultural_tension_high') return countryProvinces(state, c.id).some(p => p.controller === c.id && (p.culturalTension || 0) >= 46);
  if (m === 'inflation_high') return (state.inflation?.index ?? 100) >= 126;
  if (m === 'spy_scandal') return c.lastSpyScandalDay != null && state.dayCount - c.lastSpyScandalDay <= 365;
  if (m === 'siege_active') return Object.values(state.provinces).some(p => p.owner === c.id && p.siege && p.siege.attacker !== c.id);
  if (m === 'ultimatum_recent') return c.lastUltimatumDay != null && state.dayCount - c.lastUltimatumDay <= 200;
  return false;
}
export function getEventDef(id) { return GS_EVENT_BY_ID[id] || GS_CHAIN_EVENT_BY_ID[id] || GS_CRISIS_EVENT_BY_ID[id] || null; }
// Apply a provincial event effect to the province it concerns: the queued province, or the most strained province of the realm.
function applyProvinceEffect(state, c, pe) {
  const provs = countryProvinces(state, c.id).filter(p => p.controller === c.id);
  if (!provs.length) return null;
  const p = provs.slice().sort((a, b) => (b.culturalTension || 0) - (a.culturalTension || 0))[0];
  if (typeof pe.autonomy === 'number') p.culturalAutonomy = clampNum((p.culturalAutonomy || 0) + pe.autonomy, 0, 100);
  if (typeof pe.tension === 'number') p.culturalTension = clampNum((p.culturalTension || 0) + pe.tension, 0, 100);
  if (typeof pe.assimilation === 'number') p.assimilation = clampNum((p.assimilation || 0) + pe.assimilation, 0, 1);
  if (typeof pe.stability === 'number') p.stability = clampNum((p.stability || 55) + pe.stability, 0, 100);
  addProvinceHistory(state, p, 'event', `The realm's decision changed life in ${p.name}.`, { key: 'province.culturalChange', vars: { province: p.name } });
  return p;
}
export function getEventVars(state, entry) {
  const vars = {};
  if (entry?.provinceId) vars.province = state.provinces[entry.provinceId]?.name || '';
  if (entry?.vassalId) vars.vassal = state.countries[entry.vassalId]?.name || '';
  if (entry?.projectId) vars.project = GS_PROJECT_BY_ID[entry.projectId]?.name || '';
  return vars;
}
// Find the concrete province or vassal that a chain event is about, based on real state.
export function chainContext(state, c, def) {
  if (!def || !def.chain) return null;
  const ch = c.chains?.[def.chain] || {};
  const ctx = {};
  if (def.vassalContext) {
    const vassals = Object.keys(state.diplomacy.vassals || {}).filter(v => state.diplomacy.vassals[v] === c.id && state.countries[v] && !state.countries[v].defeated);
    let vid = def.stage > 0 && ch.vassalId && vassals.includes(ch.vassalId) ? ch.vassalId : null;
    if (!vid) { vassals.sort((a, b) => (state.countries[b].libertyDesire || 0) - (state.countries[a].libertyDesire || 0)); vid = vassals[0] || null; }
    if (!vid) return null;
    ctx.vassalId = vid; ctx.vassal = state.countries[vid];
  }
  if (def.provinceContext) {
    const owned = countryProvinces(state, c.id).filter(p => p.controller === c.id);
    let prov = ch.provinceId ? state.provinces[ch.provinceId] : null;
    if (def.stage > 0) {
      if (!prov || prov.owner !== c.id || prov.controller !== c.id) prov = null;
      if (!prov && def.provinceContext === 'great_work' && c.lastGreatWorkProvince) {
        const p = state.provinces[c.lastGreatWorkProvince];
        if (p && p.owner === c.id && p.controller === c.id) prov = p;
      }
      if (!prov) return null;
    } else if (def.provinceContext === 'trade_hub' || def.provinceContext === 'trade_hub_high' || def.provinceContext === 'crowded_hub' || def.provinceContext === 'city_reform') {
      prov = null;
      const scored = owned.map(p => {
        const hub = provinceTradeHubLevel(p);
        const b = p.buildings || {};
        let score = -1;
        if (def.provinceContext === 'trade_hub') { if (hub >= 3 && ((b.market || 0) >= 2 || (b.exchange || 0) >= 1 || (b.port || 0) >= 2)) score = hub * 10 + p.population / 5000; }
        else if (def.provinceContext === 'trade_hub_high') { if (hub >= 3 && ((b.exchange || 0) >= 1 || (b.market || 0) >= 3)) score = hub * 10 + p.population / 5000; }
        else if (def.provinceContext === 'crowded_hub' || def.provinceContext === 'city_reform') {
          const crowded = p.population >= 48000 && p.urbanShare >= 0.23 && ((p.infrastructure || 1) < 2.8 || (p.unemployment ?? 0) > 0.06 || (b.market || 0) >= 2 || hub >= 2);
          if (crowded) score = p.population / 1000 + p.urbanShare * 30 - (p.infrastructure || 1) * 4;
        }
        return score >= 0 ? { p, score } : null;
      }).filter(Boolean).sort((a, b) => b.score - a.score);
      prov = scored.length ? scored[0].p : null;
    } else if (def.provinceContext === 'great_work') {
      prov = null;
      if (c.lastGreatWorkProvince) {
        const p = state.provinces[c.lastGreatWorkProvince];
        if (p && p.owner === c.id && p.controller === c.id) prov = p;
      }
      if (!prov) prov = owned.slice().sort((a, b) => b.development - a.development)[0] || null;
    }
    if (!prov) return null;
    ctx.provinceId = prov.id; ctx.province = prov;
  }
  if (def.trigger === 'project_done' || def.trigger === 'project_followup') {
    let pid = (def.stage > 0 && ch.projectId) || c.lastGreatWorkProject || null;
    if (!pid) { const done = Object.entries(c.projects || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]); if (done.length) pid = done[0][0]; }
    if (!pid) return null;
    ctx.projectId = pid;
  }
  return ctx;
}
// True when a chain stage may happen right now. All triggers depend on real state, never on pure chance alone.
export function chainTriggerMet(state, c, def, ctx) {
  if (!def || !def.chain) return false;
  if (def.country && def.country !== c.id) return false;
  const m = def.trigger;
  const ch = c.chains?.[def.chain] || {};
  const atWar = state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)));
  if (ch.lastDay != null && state.dayCount - ch.lastDay < 60) return false;
  if (m === 'reform_crisis') return (c.treasury < 0 || ['Recession', 'Depression'].includes(c.cycle?.phase) || (c.warExhaustion || 0) > 35 || (c.economy?.lastMonth?.balance ?? 0) < -6) && (c.stability < 58 || (c.unrest || 0) > 28);
  if (m === 'reform_movement') return (c.unrest || 0) > 28 || c.stability < 52 || (c.economy?.lastMonth?.balance ?? 0) < -4;
  if (m === 'long_peace') return !atWar && (c.peaceDays || 0) >= 1825 && c.stability >= 55 && c.treasury > 120;
  if (m === 'peace_high') return !atWar && (c.peaceDays || 0) >= 3650 && c.stability >= 60 && c.treasury > 100 && ((c.economy?.lastMonth?.trade ?? 0) > 10 || (c.tradeIncome || 0) > 12);
  if (m === 'recent_succession') return c.lastSuccessionDay != null && state.dayCount - c.lastSuccessionDay <= 365;
  if (m === 'succession_feud') return c.lastSuccessionDay != null && (c.legitimacy < 50 || !!c.successionCrisis || c.stability < 48);
  if (m === 'trade_hub') return !!(ctx?.province && (ctx.province.buildings?.market || 0) + (ctx.province.buildings?.exchange || 0) + (ctx.province.buildings?.port || 0) > 0);
  if (m === 'trade_hub_high') return !!(ctx?.province && provinceTradeHubLevel(ctx.province) >= 3 && ((ctx.province.buildings?.exchange || 0) >= 1 || (ctx.province.buildings?.market || 0) >= 3));
  if (m === 'recent_defeat') return c.lastWarLostDay != null && state.dayCount - c.lastWarLostDay <= 730;
  if (m === 'defeat_unrest') return c.stability < 52 || (c.warExhaustion || 0) > 25 || (c.unrest || 0) > 30;
  if (m === 'project_done') return c.lastGreatWorkDay != null && state.dayCount - c.lastGreatWorkDay <= 730 && !!ctx?.province;
  if (m === 'project_followup') {
    const last = Math.max(c.lastGreatWorkDay ?? -99999, ch.lastDay ?? -99999);
    const p = ctx?.province;
    return !!p && state.dayCount - last >= 365 && (p.development >= 5 || provinceTradeHubLevel(p) >= 2 || state.dayCount - last >= 730);
  }
  if (m === 'vassal_demand') return !!(ctx?.vassal && (ctx.vassal.libertyDesire || 0) >= 55);
  if (m === 'vassal_ultimatum') return !!(ctx?.vassal && (ctx.vassal.libertyDesire || 0) >= 70);
  if (m === 'crowded_hub') return !!(ctx?.province && ctx.province.population >= 48000 && ctx.province.urbanShare >= 0.23);
  if (m === 'city_reform') return !!(ctx?.province && ctx.province.population >= 48000 && ctx.province.urbanShare >= 0.23);
  return false;
}
export function checkCountryEvents(state, c) {
  if (state.events.queue.some(e => e.countryId === c.id)) return;
  c.chains = c.chains || {};
  const candidates = [];
  for (const def of [...GS_EVENTS, ...GS_CRISIS_EVENTS]) {
    const key = c.id + '|' + def.id;
    if ((state.events.cooldowns[key] || 0) > state.dayCount) continue;
    if (!eventCanTrigger(state, c, def)) continue;
    candidates.push({ def, ctx: null });
  }
  // Chained events unlock from real state: each stage runs at most once, in order, only while its cause is present.
  for (const def of GS_CHAIN_EVENTS) {
    const ch = c.chains[def.chain] || {};
    const stage = ch.stage || 0;
    if (def.stage !== stage) continue;
    const key = c.id + '|' + def.id;
    if ((state.events.cooldowns[key] || 0) > state.dayCount) continue;
    const ctx = chainContext(state, c, def);
    if (!ctx) continue;
    if (!chainTriggerMet(state, c, def, ctx)) continue;
    candidates.push({ def, ctx });
  }
  if (!candidates.length) return;
  // A random candidate is chosen with its weight; chain events linked to a present crisis are a little more likely.
  const hasChain = candidates.some(x => x.ctx);
  if (!chance(state, hasChain ? 0.3 : 0.2)) return;
  let total = 0; for (const x of candidates) total += x.def.weight || 5;
  let roll = nextRandom(state) * total;
  let chosen = candidates[0];
  for (const x of candidates) { roll -= x.def.weight || 5; if (roll <= 0) { chosen = x; break; } }
  const def = chosen.def;
  state.events.cooldowns[c.id + '|' + def.id] = state.dayCount + (def.cooldownDays || 180);
  const entry = { id: state.nextId.event++, eventId: def.id, countryId: c.id, day: state.dayCount };
  if (chosen.ctx) {
    if (chosen.ctx.provinceId) entry.provinceId = chosen.ctx.provinceId;
    if (chosen.ctx.vassalId) entry.vassalId = chosen.ctx.vassalId;
    if (chosen.ctx.projectId) entry.projectId = chosen.ctx.projectId;
    if (def.stage === 0) c.chains[def.chain] = { stage: 0, lastDay: ch0(c, def.chain)?.lastDay ?? null, provinceId: entry.provinceId || null, vassalId: entry.vassalId || null, projectId: entry.projectId || null, queued: true };
  }
  state.events.queue.push(entry);
  if (isHumanSeat(state, c.id)) notify(state, c.id, 'event', `Event: ${def.title}`, { key: 'notify.event', vars: { title: def.title } });
}
function ch0(c, chain) { return c.chains ? c.chains[chain] : null; }
export function resolveEventChoice(state, eventId, choiceIndex) {
  const entry = state.events.queue.find(e => e.id === eventId);
  if (!entry) return { ok: false, reason: 'Event not found.' };
  const def = getEventDef(entry.eventId);
  const c = getCountry(state, entry.countryId);
  state.events.queue = state.events.queue.filter(e => e.id !== eventId);
  if (!def || !c) return { ok: false, reason: 'Event invalid.' };
  const idx = Math.max(0, Math.min((def.choices || []).length - 1, choiceIndex | 0));
  const choice = def.choices[idx];
  if (!choice) return { ok: false, reason: 'Choice not found.' };
  applyEffects(state, c, choice.effects || {}, 'event_' + def.id);
  if (choice.effects?.provinceEffect) applyProvinceEffect(state, c, choice.effects.provinceEffect);
  if (choice.tempMods) {
    c.modifiers = c.modifiers || [];
    c.modifiers.push({ id: 'event_' + def.id + '_temp', label: 'event_' + def.id + '_temp', mods: choice.tempMods.mods || {}, expiresDay: state.dayCount + (choice.tempMods.days || 730), startedDay: state.dayCount });
  }
  const vars = getEventVars(state, entry);
  if (choice.provinceBoost && entry.provinceId) {
    const p = state.provinces[entry.provinceId];
    if (p) {
      applyProjectBoost(p, choice.provinceBoost);
      if (typeof choice.provinceBoost.unemployment === 'number') p.unemployment = clampNum((p.unemployment ?? 0.06) + choice.provinceBoost.unemployment, 0.01, 0.5);
      if (choice.provinceBoost.urbanShare) p.urbanShare = clampNum(p.urbanShare + choice.provinceBoost.urbanShare, 0.05, 0.6);
      addProvinceHistory(state, p, 'event', `${def.title}: ${choice.text}`, { key: 'province.eventChoice', vars: { event: def.title, choice: choice.text } });
    }
  }
  if (choice.vassalEffect && entry.vassalId) {
    const v = state.countries[entry.vassalId];
    if (v && state.diplomacy.vassals?.[v.id] === c.id) {
      v.libertyDesire = clampNum((v.libertyDesire || 0) + (choice.vassalEffect.liberty || 0), 0, 100);
      const key = pairKey(c.id, v.id);
      state.diplomacy.relations[key] = clampNum((state.diplomacy.relations[key] || 0) + (choice.vassalEffect.relation || 0), -100, 100);
      state.diplomacy.trust[key] = clampNum((state.diplomacy.trust[key] || 50) + (choice.vassalEffect.relation || 0) * 0.5, 0, 100);
    }
  }
  // Advance the chain. Context ids carry over so the next stage remembers the same province or vassal.
  if (def.chain) {
    const prev = c.chains?.[def.chain] || {};
    c.chains = c.chains || {};
    c.chains[def.chain] = { stage: choice.chainEnd ? 99 : def.stage + 1, lastDay: state.dayCount, provinceId: entry.provinceId || prev.provinceId || null, vassalId: entry.vassalId || prev.vassalId || null, projectId: entry.projectId || prev.projectId || null };
  }
  addHistory(state, { type: 'event', countryId: c.id, text: `${def.title}: ${choice.text}`, importance: 2, key: 'history.eventChoice', vars: { title: def.title, choice: choice.text, ...vars } });
  if (isHumanSeat(state, c.id)) notify(state, c.id, 'info', `${def.title}: ${choice.text}`, { key: 'notify.eventChoice', vars: { title: def.title, choice: choice.text, ...vars } });
  return { ok: true, event: def, choice, vars };
}
export function chooseAIEvent(state, c, def) {
  let best = 0, bestScore = -1e9;
  def.choices.forEach((ch, i) => {
    const e = ch.effects || {}; let score = 0;
    for (const [k, v] of Object.entries(e)) {
      if (k === 'mods') continue;
      if (k === 'estate') { for (const ev of Object.values(v)) score += ev * 0.4; continue; }
      if (k === 'relationAll') { score += v * 0.5; continue; }
      if (typeof v !== 'number') continue;
      const w = { gold: 0.4, food: c.foodShortage ? 2 : 0.5, stability: 6, legitimacy: 4, prestige: 3, influence: 2, population: 0.005, crisisRelief: (c.crisis?.pressure || 0) >= 40 ? 7 : 3, inflationRelief: 3, unrest: -3 }[k] ?? 1;
      score += v * w;
    }
    // AI personalities prefer different outcomes.
    if (c.personality === 'economic' && e.gold > 0) score += 20;
    if (c.personality === 'defensive' && e.stability > 0) score += 15;
    if (c.personality === 'traditionalist' && (e.estate?.clergy || 0) > 0) score += 10;
    if (c.personality === 'expansionist' && e.prestige > 0) score += 8;
    if (c.personality === 'technological' && (e.mods?.researchMult || 0) > 0) score += 15;
    if (c.personality === 'stability' && (e.stability || 0) > 0) score += 12;
    const tm = (ch.tempMods || e.tempMods)?.mods;
    if (tm) { score += (tm.tradeMult || 0) * 200 + (tm.buildSpeed || 0) * 150 + (tm.armyDef || 0) * 150 + (tm.researchMult || 0) * 150 + (tm.adminMult || 0) * 120 + (tm.taxMult || 0) * 120 + (tm.navalCap || 0) * 80 + (tm.foodMult || 0) * 100 + (tm.popGrowth || 0) * 500 + (tm.marchSpeed || 0) * 80; }
    if (ch.provinceBoost) { const pb = ch.provinceBoost; score += ((pb.economy || 0) + (pb.infrastructure || 0) + (pb.development || 0) * 0.1 + (pb.localMods?.tradeMult || 0)) * 25; }
    if (ch.vassalEffect && typeof ch.vassalEffect.liberty === 'number') score += (['diplomatic', 'balanced', 'traditionalist'].includes(c.personality) ? -0.4 : 0.2) * ch.vassalEffect.liberty;
    if (score > bestScore) { bestScore = score; best = i; }
  });
  return best;
}

// ------------------------------------------------------------------ succession and ruler lifecycle
export function succeedRuler(state, c) {
  const old = c.ruler;
  const law = c.laws.succession_law || 'primogeniture';
  c.rulerLineage = c.rulerLineage || [];
  const prevEntry = c.rulerLineage.length ? c.rulerLineage[c.rulerLineage.length - 1] : null;
  if (prevEntry && old && prevEntry.name === old.name) { prevEntry.reignEnd = state.date.year; prevEntry.ageAtDeath = old.age; }
  else if (old) c.rulerLineage.push(lineageEntry(old, state.date.year));
  let newRuler = null;
  if (law === 'elective') {
    // The estates choose the most capable candidate among the dynasty and the great officers.
    const pool = [];
    if (c.heir) pool.push({ ...c.heir, adm: c.heir.adm || 4, dip: c.heir.dip || 4, mil: c.heir.mil || 4 });
    for (const f of c.family || []) pool.push({ name: f.name, age: f.age, adm: f.ability?.adm || 4, dip: f.ability?.dip || 4, mil: f.ability?.mil || 4, traits: [], dynasty: f.dynasty || c.dynasty });
    if (c.generals && c.generals[0]) pool.push({ name: c.generals[0].name, age: 35, adm: 3, dip: 3, mil: c.generals[0].skill + 2, traits: ['Bold'], dynasty: c.dynasty });
    if (pool.length) pool.sort((a, b) => (b.adm + b.dip + b.mil) - (a.adm + a.dip + a.mil) || (b.age - a.age));
    newRuler = pool[0] ? { ...pool[0] } : null;
  } else if (law === 'seniority') {
    const pool = (c.family || []).slice().sort((a, b) => b.age - a.age);
    if (c.heir) { const h = { name: c.heir.name, age: c.heir.age + 4, adm: c.heir.adm, dip: c.heir.dip, mil: c.heir.mil, traits: c.heir.traits || [], dynasty: c.dynasty }; if (pool.length) pool.push(h); else newRuler = h; }
    if (!newRuler && pool.length) { const f = pool[0]; newRuler = { name: f.name, age: f.age, adm: f.ability?.adm || 4, dip: f.ability?.dip || 4, mil: f.ability?.mil || 4, traits: [], dynasty: f.dynasty || c.dynasty }; }
  } else {
    if (c.heir) newRuler = { name: c.heir.name, age: Math.max(1, c.heir.age || 18), adm: c.heir.adm || 4, dip: c.heir.dip || 4, mil: c.heir.mil || 4, traits: c.heir.traits || [], dynasty: c.dynasty };
  }
  if (!newRuler) {
    const pool = GS_NAMES[c.id] || GS_NAMES.francia;
    newRuler = { name: pick(state, pool.male), age: randInt(state, 20, 38), adm: randInt(state, 3, 6), dip: randInt(state, 3, 6), mil: randInt(state, 3, 6), traits: [], dynasty: c.dynasty };
  }
  newRuler.dynasty = newRuler.dynasty || c.dynasty;
  newRuler.age = Math.max(1, newRuler.age || 20);
  newRuler.traits = newRuler.traits || [];
  newRuler.birthYear = state.date.year - newRuler.age;
  newRuler.reignStart = state.date.year;
  newRuler.alignment = rulerAlignment(newRuler, { personality: c.personality, government: c.government });
  newRuler.history = [];
  c.regency = null; c.successionCrisis = null;
  // Legitimacy and stability depend on the succession law and the old ruler's standing.
  let legit = 52 + (c.laws.administration === 'central_chancery' ? 4 : 0) + (c.laws.court_policy === 'splendid_court' ? 3 : 0) + (newRuler.dip - 4) * 2;
  let stab = -5;
  if (law === 'primogeniture') { legit += 12; stab = -2; }
  else if (law === 'elective') { legit += 4; stab = -6; if (avgEstateLoyalty(c) > 58) stab += 4; }
  else if (law === 'seniority') { legit += 6; stab = -4; }
  if (c.ruler && c.ruler.adm >= 5) stab -= 2;
  c.stability = clampNum(c.stability + stab, 0, 100);
  c.legitimacy = clampNum(clampNum(legit, 0, 100) * 0.55 + c.legitimacy * 0.45, 0, 100);
  c.ruler = newRuler;
  c.dynasty = newRuler.dynasty;
  c.lastSuccessionDay = state.dayCount;
  c.rulerLineage.push(lineageEntry(newRuler));
  if (newRuler.age < 16) {
    // A child ruler needs a regent until coming of age. The regency weakens royal authority.
    const regentName = c.generals && c.generals[0] ? c.generals[0].name : pick(state, (GS_NAMES[c.id] || GS_NAMES.francia).male);
    c.regency = { regent: regentName, sinceYear: state.date.year, untilYear: state.date.year + Math.max(1, 16 - newRuler.age) };
    c.legitimacy = clampNum(c.legitimacy - 8, 0, 100);
    c.stability = clampNum(c.stability - 3, 0, 100);
    addHistory(state, { type: 'succession', countryId: c.id, text: `${regentName} rules ${c.name} as regent for the young ${newRuler.name} until ${c.regency.untilYear}.`, importance: 2, key: 'history.regency', vars: { regent: regentName, country: c.name, heir: newRuler.name, until: c.regency.untilYear } });
  }
  // Promote a family member to heir, or generate a new child of the new ruling house.
  const family = (c.family || []).filter(f => f.name !== newRuler.name);
  family.sort((a, b) => (b.age - a.age) || (b.ability?.adm || 0) - (a.ability?.adm || 0));
  const oldHeirName = c.heir && c.heir.name;
  const next = family.find(f => f.name !== oldHeirName) || family[0];
  if (next) { c.heir = { name: next.name, age: Math.max(1, next.age), adm: next.ability?.adm || randInt(state, 3, 6), dip: next.ability?.dip || randInt(state, 3, 6), mil: next.ability?.mil || randInt(state, 3, 6), traits: next.traits || [], dynasty: c.dynasty }; c.family = family.filter(f => f !== next); }
  else {
    const pool = GS_NAMES[c.id] || GS_NAMES.francia;
    const female = chance(state, 0.4);
    c.heir = { name: pick(state, female ? pool.female : pool.male), age: randInt(state, 1, 12), adm: randInt(state, 3, 6), dip: randInt(state, 3, 6), mil: randInt(state, 3, 6), traits: [], dynasty: c.dynasty };
  }
  c.heir.birthYear = state.date.year - c.heir.age;
  // A rival branch may contest an elective or weak succession, starting a two-year succession dispute.
  if (law === 'elective' || c.legitimacy < 45) {
    if (chance(state, 0.35)) {
      c.stability = clampNum(c.stability - 4, 0, 100);
      c.legitimacy = clampNum(c.legitimacy - 5, 0, 100);
      c.successionCrisis = { sinceYear: state.date.year, untilYear: state.date.year + 2, rival: pick(state, (GS_NAMES[c.id] || GS_NAMES.francia).male) };
      addHistory(state, { type: 'succession', countryId: c.id, text: `A rival branch under ${c.successionCrisis.rival} disputed the succession of ${c.name}.`, importance: 2, key: 'history.successionRival', vars: { rival: c.successionCrisis.rival, country: c.name } });
    }
  }
  addHistory(state, { type: 'succession', countryId: c.id, text: `${newRuler.name} of the ${c.dynasty} dynasty succeeded ${old.name} as ruler of ${c.name}.`, importance: 3, key: 'history.succession', vars: { ruler: newRuler.name, dynasty: c.dynasty, old: old.name, country: c.name } });
  notify(state, c.id, 'info', `A new ruler: ${newRuler.name} of ${c.name}.`, { key: 'notify.newRuler', vars: { ruler: newRuler.name, country: c.name } });
  c.modifiers = c.modifiers || [];
  c.modifiers.push({ id: 'succession_' + state.dayCount, label: 'Recent Succession', mods: { stability: -1, legitimacy: -1 }, expiresDay: state.dayCount + 180 });
}
function avgEstateLoyalty(c) {
  let n = 0; for (const k of GS_ESTATE_KEYS) n += c.estates[k]?.loyalty || 50;
  return n / GS_ESTATE_KEYS.length;
}
export function processRulerLifecycle(state) {
  for (const c of Object.values(state.countries)) {
    const r = c.ruler;
    if (!r) continue;
    const age = state.date.year - (r.birthYear || state.date.year - (r.age || 35));
    r.age = Math.max(r.age || 1, age);
    if (c.successionCrisis && state.date.year >= c.successionCrisis.untilYear) {
      addHistory(state, { type: 'succession', countryId: c.id, text: `The succession dispute in ${c.name} ended with the victory of ${r.name}.`, importance: 2, key: 'history.successionVictory', vars: { country: c.name, ruler: r.name } });
      c.successionCrisis = null;
      c.legitimacy = clampNum(c.legitimacy + 4, 0, 100);
    }
    if (c.regency && state.date.year >= c.regency.untilYear) {
      addHistory(state, { type: 'succession', countryId: c.id, text: `${r.name} of ${c.name} came of age and ended the regency of ${c.regency.regent}.`, importance: 2, key: 'history.regencyEnd', vars: { ruler: r.name, country: c.name, regent: c.regency.regent } });
      notify(state, c.id, 'info', `${r.name} has come of age; the regency ends.`, { key: 'notify.regencyEnd', vars: { ruler: r.name } });
      c.regency = null;
      c.legitimacy = clampNum(c.legitimacy + 4, 0, 100);
    } else if (r.age < 16 && !c.regency) {
      const regentName = pick(state, (GS_NAMES[c.id] || GS_NAMES.francia).male);
      c.regency = { regent: regentName, sinceYear: state.date.year, untilYear: state.date.year + Math.max(1, 16 - r.age) };
    }
    // Death chance rises after 50; deterministic per month. Old rulers rarely live past 75.
    if (r.age >= 50) {
      const p = r.age < 58 ? 0.0025 : r.age < 66 ? 0.007 : r.age < 74 ? 0.016 : 0.04;
      if (chance(state, p)) {
        addHistory(state, { type: 'death', countryId: c.id, text: `${r.name} of ${c.name} died at the age of ${r.age}.`, importance: 2, key: 'history.death', vars: { ruler: r.name, country: c.name, age: r.age } });
        succeedRuler(state, c);
        continue;
      }
    }
    // Heir grows older with the years.
    if (c.heir) { c.heir.age = Math.max(c.heir.age, state.date.year - (c.heir.birthYear || state.date.year - (c.heir.age || 10))); }
    for (const f of c.family || []) f.age = Math.max(f.age, state.date.year - (f.birthYear || state.date.year - (f.age || 10)));
    // Expire temporary modifiers.
    if (c.modifiers && c.modifiers.length) c.modifiers = c.modifiers.filter(m => !m.expiresDay || m.expiresDay > state.dayCount);
  }
}

// ------------------------------------------------------------------ laws and policies
export function changeLaw(state, c, category, optionId, silent = false) {
  const cat = GS_LAW_BY_ID[category];
  if (!cat) return { ok: false, reason: 'Unknown law category.' };
  const opt = cat.options.find(o => o.id === optionId);
  if (!opt) return { ok: false, reason: 'Unknown law option.' };
  if (c.laws[category] === optionId) return { ok: false, reason: 'That law is already in force.' };
  const cost = { influence: 12 };
  if (!canPayCost(c, cost)) return { ok: false, reason: 'Not enough influence.' };
  payCost(state, c, cost);
  c.laws[category] = optionId;
  addEstateLoyalty(c, opt.estates || {});
  c.stability = clampNum(c.stability - 1.5, 0, 100);
  addHistory(state, { type: 'law', countryId: c.id, text: `${c.name} changed its ${cat.name} law to ${opt.name}.`, importance: 2, key: 'history.law', vars: { country: c.name, category: cat.name, option: opt.name } });
  if (!silent) notify(state, c.id, 'info', `Law changed: ${opt.name}.`, { key: 'notify.law', vars: { option: opt.name } });
  return { ok: true, cost };
}
// Shared government reform helper used by both player commands and AI. It applies the same cost, cooldown and effects.
export function reformGovernment(state, c, target, opts = {}) {
  const gov = GS_GOVERNMENTS[target];
  if (!gov) return { ok: false, reason: 'Unknown form of government.' };
  if (!c) return { ok: false, reason: 'Unknown realm.' };
  if (c.government === target) return { ok: false, reason: 'That is already the form of government.' };
  if (c.lastGovChange != null && state.dayCount - c.lastGovChange < 365) return { ok: false, reason: 'A reform of government needs at least a year to settle.' };
  const cost = { influence: 35, prestige: 10 };
  if (!canPayCost(c, cost)) return { ok: false, reason: 'Not enough influence or prestige.' };
  payCost(state, c, cost);
  c.government = target; c.lastGovChange = state.dayCount;
  c.stability = clampNum(c.stability - 6, 0, 100);
  c.legitimacy = clampNum(c.legitimacy - 4, 0, 100);
  if (['republic', 'constitutional_monarchy', 'oligarchy'].includes(target)) { if (c.estates?.merchants) c.estates.merchants.loyalty = clampNum(c.estates.merchants.loyalty + 8, 0, 100); if (c.estates?.nobility) c.estates.nobility.loyalty = clampNum(c.estates.nobility.loyalty - 6, 0, 100); }
  if (target === 'theocracy' && c.estates?.clergy) c.estates.clergy.loyalty = clampNum(c.estates.clergy.loyalty + 12, 0, 100);
  if (target === 'military_government' && c.estates?.military) c.estates.military.loyalty = clampNum(c.estates.military.loyalty + 12, 0, 100);
  if (target === 'absolute_monarchy') { if (c.estates?.nobility) c.estates.nobility.loyalty = clampNum(c.estates.nobility.loyalty - 4, 0, 100); if (c.estates?.peasantry) c.estates.peasantry.loyalty = clampNum(c.estates.peasantry.loyalty - 4, 0, 100); }
  if (['republic', 'constitutional_monarchy'].includes(target)) { if (c.estates?.burghers) c.estates.burghers.loyalty = clampNum(c.estates.burghers.loyalty + 8, 0, 100); if (c.estates?.officials) c.estates.officials.loyalty = clampNum(c.estates.officials.loyalty + 4, 0, 100); }
  addHistory(state, { type: 'government', countryId: c.id, text: `${c.name} reformed its government into a ${gov.name}.`, importance: 3, key: 'history.government', vars: { country: c.name, government: gov.name } });
  if (!opts.silent) notify(state, c.id, 'info', `Government reformed: ${gov.name}.`, { key: 'notify.government', vars: { government: gov.name } });
  return { ok: true, government: target, cost };
}

export function changePolicy(state, c, category, optionId) {
  const list = GS_POLICIES[category];
  if (!list) return { ok: false, reason: 'Unknown policy area.' };
  const opt = list.find(o => o.id === optionId);
  if (!opt) return { ok: false, reason: 'Unknown policy.' };
  if (c.policies[category] === optionId) return { ok: false, reason: 'That policy is already in force.' };
  const cost = { influence: 10 };
  if (!canPayCost(c, cost)) return { ok: false, reason: 'Not enough influence.' };
  payCost(state, c, cost);
  c.policies[category] = optionId;
  addEstateLoyalty(c, opt.effects?.estate || {});
  addHistory(state, { type: 'policy', countryId: c.id, text: `${c.name} adopted the policy ${opt.name}.`, importance: 2, key: 'history.policy', vars: { country: c.name, policy: opt.name } });
  return { ok: true, cost };
}

// ------------------------------------------------------------------ decisions
export function decisionAvailable(state, c, def) {
  if (!def) return { ok: false, reason: 'Unknown decision.' };
  if (def.country && def.country !== c.id) return { ok: false, reason: 'This is a national decision of another realm.' };
  if ((c.decisions[def.id] || -1) > state.dayCount) return { ok: false, reason: 'On cooldown.' };
  if (!canPayCost(c, def.cost || {})) return { ok: false, reason: 'Cannot pay the cost.' };
  const req = def.req || {};
  if (req.admin != null && c.adminEfficiency < req.admin) return { ok: false, reason: 'Administration too low.' };
  if (req.stability != null && c.stability < req.stability) return { ok: false, reason: 'Stability too low.' };
  if (req.prestige != null && c.prestige < req.prestige) return { ok: false, reason: 'Prestige too low.' };
  if (req.goldLt != null && c.treasury >= req.goldLt) return { ok: false, reason: 'Only available when the treasury is nearly empty.' };
  if (req.stabilityLt != null && c.stability >= req.stabilityLt) return { ok: false, reason: 'Only available during unrest.' };
  if (req.atWar && !state.wars.some(w => !w.ended && (w.attackers.includes(c.id) || w.defenders.includes(c.id)))) return { ok: false, reason: 'Only available during war.' };
  return { ok: true };
}
export function enactDecision(state, c, decisionId, silent = false) {
  const def = GS_DECISION_BY_ID[decisionId];
  if (!def) return { ok: false, reason: 'Unknown decision.' };
  const av = decisionAvailable(state, c, def);
  if (!av.ok) return av;
  payCost(state, c, def.cost || {});
  applyEffects(state, c, def.effects || {}, 'decision_' + def.id);
  c.decisions[def.id] = state.dayCount + (def.cooldownDays || 180);
  addHistory(state, { type: 'decision', countryId: c.id, text: `${c.name}: ${def.name}.`, importance: 1, key: 'history.decision', vars: { country: c.name, decision: def.name } });
  if (!silent) notify(state, c.id, 'info', `Decision: ${def.name}.`, { key: 'notify.decision', vars: { decision: def.name } });
  return { ok: true };
}

// ------------------------------------------------------------------ advisor appointment
export function appointAdvisor(state, c, roleId, candidateId) {
  if (!roleId) return { ok: false, reason: 'Unknown advisor role.' };
  const pool = c.court && c.court.candidates ? c.court.candidates[roleId] : null;
  if (!pool) return { ok: false, reason: 'Unknown advisor role.' };
  const cand = pool.find(x => x.id === candidateId);
  if (!cand) return { ok: false, reason: 'Advisor candidate not found.' };
  const cost = { gold: 40 };
  if (!canPayCost(c, cost)) return { ok: false, reason: 'Not enough gold.' };
  payCost(state, c, cost);
  if (c.court.active[roleId]) c.court.candidates[roleId].push(c.court.active[roleId]);
  c.court.candidates[roleId] = pool.filter(x => x.id !== candidateId);
  c.court.active[roleId] = cand;
  addHistory(state, { type: 'court', countryId: c.id, text: `${cand.name} was appointed ${roleId.replace('_', ' ')} of ${c.name}.`, importance: 1, key: 'history.court', vars: { person: cand.name, role: roleId, country: c.name } });
  return { ok: true, advisor: cand, cost };
}
export function dismissAdvisor(state, c, roleId) {
  if (!c.court || !c.court.active[roleId]) return { ok: false, reason: 'No advisor in that office.' };
  const adv = c.court.active[roleId];
  delete c.court.active[roleId];
  if (!c.court.candidates[roleId]) c.court.candidates[roleId] = [];
  c.court.candidates[roleId].push(adv);
  return { ok: true };
}

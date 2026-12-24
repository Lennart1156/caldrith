// National objectives: three long-term goals per realm, shaped by personality and real state values.
import { getCountry, countryProvinces, clampNum, addHistory, notify, isHumanSeat } from './state.js';
import { GS_COUNTRY_BY_ID } from './data_countries.js';
import { addResource } from './economy.js';

function controlledProvs(state, cid) {
  return Object.values(state.provinces).filter(p => p.controller === cid);
}
export function economyStrengthOf(state, cid) {
  return controlledProvs(state, cid).reduce((n, p) => n + (p.economy * (p.population / 1000) * 0.045 + (p.buildings.market || 0) * 2.2), 0);
}
function developmentTotal(state, cid) {
  return controlledProvs(state, cid).reduce((n, p) => n + (p.development || 1), 0);
}
function allianceCount(state, cid) {
  return state.diplomacy.treaties.filter(t => (t.type === 'alliance' || t.type === 'federation') && (t.a === cid || t.b === cid)).length;
}

const PERSONALITY_OBJECTIVE = {
  expansionist: 'growth', militaristic: 'growth', opportunistic: 'growth', ambitious: 'growth', naval: 'growth',
  economic: 'prosperity', industrial: 'prosperity', balanced: 'prosperity',
  technological: 'research',
  diplomatic: 'diplomacy', traditionalist: 'diplomacy',
  defensive: 'stability', isolationist: 'stability', stability: 'stability',
};

function buildObjective(state, c, kind) {
  const controlled = controlledProvs(state, c.id).length;
  if (kind === 'growth') {
    return {
      id: 'obj_' + c.id + '_growth', kind, title: 'Expand the Realm', desc: 'Control two more provinces than at the start of this plan.',
      target: controlled + 2, baseline: controlled, progress: controlled, done: false, reward: { prestige: 7, influence: 8, gold: 70 },
    };
  }
  if (kind === 'prosperity') {
    const base = Math.round(economyStrengthOf(state, c.id) * 10) / 10;
    return {
      id: 'obj_' + c.id + '_prosperity', kind, title: 'Grow the Economy', desc: 'Raise the realm’s total economic output by one fifth above its level when the plan began.',
      target: Math.round(base * 1.2 * 10) / 10, baseline: base, progress: base, done: false, reward: { prestige: 5, influence: 8, gold: 90 },
    };
  }
  if (kind === 'development') {
    const base = developmentTotal(state, c.id);
    return {
      id: 'obj_' + c.id + '_development', kind, title: 'Develop the Provinces', desc: 'Increase the combined development of your provinces by six levels.',
      target: base + 6, baseline: base, progress: base, done: false, reward: { prestige: 5, influence: 7, gold: 60 },
    };
  }
  if (kind === 'research') {
    const base = Object.keys(c.techs || {}).length;
    return {
      id: 'obj_' + c.id + '_research', kind, title: 'Advance Knowledge', desc: 'Discover four more technologies.',
      target: base + 4, baseline: base, progress: base, done: false, reward: { prestige: 6, influence: 8, gold: 50 },
    };
  }
  if (kind === 'diplomacy') {
    const base = allianceCount(state, c.id);
    return {
      id: 'obj_' + c.id + '_diplomacy', kind, title: 'Build Alliances', desc: 'Hold two alliances or federations at the same time.',
      target: 2, baseline: base, progress: base, done: false, reward: { prestige: 8, influence: 10, gold: 40 },
    };
  }
  if (kind === 'military') {
    const base = Math.round(state.armies.filter(a => a.country === c.id).reduce((n, a) => n + a.strength, 0));
    return {
      id: 'obj_' + c.id + '_military', kind, title: 'Forge a Field Army', desc: 'Raise the strength of your armies by eight regiments.',
      target: base + 8, baseline: base, progress: base, done: false, reward: { prestige: 7, influence: 6, gold: 40 },
    };
  }
  if (kind === 'stability') {
    return {
      id: 'obj_' + c.id + '_stability', kind, title: 'Secure the Realm', desc: 'Reach 70 stability and 65 legitimacy.',
      target: 70, baseline: Math.round(c.stability || 55), progress: Math.round(c.stability || 55), done: false, reward: { prestige: 5, influence: 8, gold: 60 },
    };
  }
  // dynasty (default third objective)
  const basePrestige = Math.round(c.prestige || 0);
  const targetPrestige = Math.max(75, basePrestige + 50);
  return {
    id: 'obj_' + c.id + '_dynasty', kind: 'dynasty', title: 'Secure the Dynasty', desc: 'Reach 75 prestige (or 50 more than now), keep legitimacy at 70 and leave a secure succession.',
    target: targetPrestige, baseline: basePrestige, progress: basePrestige, done: false, reward: { prestige: 6, influence: 10, gold: 80 },
  };
}

export function initializeObjectives(state, c) {
  if (!c) return [];
  if (Array.isArray(c.objectives) && c.objectives.length >= 3 && c.objectives.every(o => o && o.kind && o.id && o.title)) return c.objectives;
  const def = GS_COUNTRY_BY_ID[c.id];
  const preferred = def?.start?.objectives;
  let kinds;
  if (Array.isArray(preferred) && preferred.length >= 3) {
    kinds = preferred.slice(0, 3);
  } else {
    const primary = PERSONALITY_OBJECTIVE[c.personality] || 'prosperity';
    kinds = [primary, primary === 'prosperity' ? 'development' : 'prosperity', 'dynasty'];
  }
  c.objectives = kinds.map(k => buildObjective(state, c, k));
  return c.objectives;
}

function extraCondition(state, c, o) {
  if (o.kind === 'dynasty') return c.legitimacy >= 70 && !c.regency && !c.successionCrisis && !!c.heir;
  if (o.kind === 'stability') return (c.legitimacy || 0) >= 65;
  return true;
}

export function objectiveValue(state, c, o) {
  switch (o.kind) {
    case 'growth': return controlledProvs(state, c.id).length;
    case 'prosperity': return Math.round(economyStrengthOf(state, c.id) * 10) / 10;
    case 'development': return developmentTotal(state, c.id);
    case 'research': return Object.keys(c.techs || {}).length;
    case 'diplomacy': return allianceCount(state, c.id);
    case 'military': return Math.round(state.armies.filter(a => a.country === c.id).reduce((n, a) => n + a.strength, 0));
    case 'stability': return Math.round(c.stability || 0);
    case 'dynasty': return Math.round(c.prestige || 0);
    default: return 0;
  }
}
export function objectiveProgress(state, c, o) {
  const val = objectiveValue(state, c, o);
  const span = Math.max(1, o.target - o.baseline);
  const p = Math.max(0, Math.min(1, (val - o.baseline) / span));
  return { value: val, pct: Math.round(p * 100), complete: val >= o.target && extraCondition(state, c, o) };
}
export function objectivesSummary(c) {
  const list = c.objectives || [];
  return { done: list.filter(o => o.done).length, total: list.length || 3 };
}

export function processObjectives(state) {
  for (const c of Object.values(state.countries || {})) {
    if (c.defeated) continue;
    initializeObjectives(state, c);
    for (const o of c.objectives) {
      const prog = objectiveProgress(state, c, o);
      o.progress = prog.value;
      o.pct = prog.pct;
      if (!o.done && prog.complete) {
        o.done = true; o.doneDay = state.dayCount; o.doneYear = state.date.year;
        const r = o.reward || {};
        if (r.gold) addResource(state, c, 'gold', r.gold);
        if (r.prestige) addResource(state, c, 'prestige', r.prestige);
        if (r.influence) addResource(state, c, 'influence', r.influence);
        addHistory(state, { type: 'objective', countryId: c.id, text: `${c.name} completed its national objective: ${o.title}.`, importance: 3, key: 'history.objective', vars: { country: c.name, objective: o.title } });
        if (isHumanSeat(state, c.id)) notify(state, c.id, 'good', `National objective complete: ${o.title}.`, { key: 'notify.objective', vars: { objective: o.title } });
      }
    }
    const allDone = c.objectives.length > 0 && c.objectives.every(o => o.done);
    if (allDone && !c.objectivesAllDone) {
      c.objectivesAllDone = true;
      addHistory(state, { type: 'objective', countryId: c.id, text: `${c.name} fulfilled all of its national objectives.`, importance: 3, key: 'history.objectivesAll', vars: { country: c.name } });
      if (isHumanSeat(state, c.id)) notify(state, c.id, 'good', 'All national objectives fulfilled.', { key: 'notify.objectivesAll' });
    }
  }
  return state;
}

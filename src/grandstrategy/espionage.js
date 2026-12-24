// Grand Strategy 1.8.0 espionage: lasting spy networks in foreign realms, timed missions with real costs and discovery risk,
// army and economy reports, exposed secret treaties, incitement and sabotage. Every effect changes real state values.
import {
  getCountry, getProvince, countryProvinces, areAtWar, addHistory, notify, clampNum, nextRandom, randInt, pairKey, formatDate, isHumanSeat,
} from './state.js';
import { GS_SPY_MISSIONS, GS_SPY_MISSION_BY_ID } from './data_history.js';

export const SECRET_TTL_DAYS = 900;

export function networkOf(c, targetId) {
  const n = c?.intel?.networks?.[targetId];
  return n ? (Number(n.strength) || 0) : 0;
}
export function setNetwork(c, targetId, strength) {
  if (!c.intel) c.intel = { network: 20, counter: 20, networks: {}, secrets: {}, missions: [] };
  c.intel.networks = c.intel.networks || {};
  const cur = c.intel.networks[targetId] || { strength: 0, sinceDay: null, lastMissionDay: null };
  cur.strength = Math.round(clampNum(strength, 0, 100) * 10) / 10;
  c.intel.networks[targetId] = cur;
  return cur;
}
export function missionChance(c, target, def) {
  const net = networkOf(c, target.id);
  const base = def.effect === 'network' ? 0.55 : 0.42;
  const ch = base + net / 190 + ((c.intel?.network ?? 20) - (target.intel?.counter ?? 20)) / 260;
  return clampNum(ch, 0.12, 0.94);
}
export function discoveryRisk(c, target, def) {
  const net = networkOf(c, target.id);
  const r = def.risk + ((target.intel?.counter ?? 20) - (c.intel?.network ?? 20)) / 420 - net / 900;
  return clampNum(r, 0.02, 0.62);
}
export function missionAvailable(c, targetId, missionId) {
  const def = GS_SPY_MISSION_BY_ID[missionId];
  if (!def) return { ok: false, reason: 'Unknown mission.' };
  if ((c.intel?.missions || []).some(m => m.status === 'active' && m.targetId === targetId)) return { ok: false, reason: 'Your agents already run a mission in this realm.' };
  if (networkOf(c, targetId) < (def.minNetwork || 0)) return { ok: false, reason: 'This mission needs a spy network of at least {n}.', vars: { n: def.minNetwork || 0 } };
  for (const [k, v] of Object.entries(def.cost || {})) {
    if (k === 'gold' && (c.treasury || 0) < v) return { ok: false, reason: 'Not enough gold.' };
    if (k === 'influence' && (c.influence || 0) < v) return { ok: false, reason: 'Not enough influence.' };
  }
  return { ok: true, def, chance: null };
}
export function startMission(state, cid, targetId, missionId) {
  const c = getCountry(state, cid); const target = getCountry(state, targetId);
  if (!c || c.defeated) return { ok: false, reason: 'Unknown realm.' };
  if (!target || target.defeated || targetId === cid) return { ok: false, reason: 'Choose another realm as the target.' };
  if (c.civilWar) return { ok: false, reason: 'A realm in civil war cannot run foreign missions.' };
  const avail = missionAvailable(c, targetId, missionId);
  if (!avail.ok) return { ok: false, reason: avail.reason };
  const def = avail.def;
  if ((def.cost?.gold || 0) > 0) c.treasury -= def.cost.gold;
  if ((def.cost?.influence || 0) > 0) c.influence = Math.max(0, c.influence - def.cost.influence);
  c.intel.missions = c.intel.missions || [];
  const chance = missionChance(c, target, def);
  const mission = {
    id: 'M' + (state.nextId.mission = (state.nextId.mission || 0) + 1), type: missionId, targetId, startDay: state.dayCount, startDate: formatDate(state.date),
    endDay: state.dayCount + def.days, status: 'active', chance: Math.round(chance * 100) / 100, risk: Math.round(discoveryRisk(c, target, def) * 100) / 100, result: null,
  };
  c.intel.missions.push(mission);
  if (c.intel.missions.length > 40) c.intel.missions.splice(0, c.intel.missions.length - 40);
  return { ok: true, mission, chance: mission.chance, cost: def.cost };
}

function snapshotArmy(state, target) {
  const armies = state.armies.filter(a => a.country === target.id).map(a => ({ id: a.id, name: a.name, strength: a.strength, province: a.province, stance: a.stance, org: a.org, supply: a.supply }));
  return { atDay: state.dayCount, total: Math.round(armies.reduce((n, a) => n + a.strength, 0)), armies, generals: (target.generals || []).filter(g => g.alive !== false).length, atWar: state.wars.filter(w => !w.ended && (w.attackers.includes(target.id) || w.defenders.includes(target.id))).map(w => w.reason || 'war') };
}
function snapshotEconomy(state, target) {
  const lm = target.economy?.lastMonth;
  return { atDay: state.dayCount, treasury: Math.round(target.treasury || 0), income: Math.round(lm?.totalIncome || 0), expense: Math.round(lm?.totalExpenses || 0), balance: Math.round(lm?.balance || 0), stability: Math.round(target.stability || 0), cycle: target.cycle?.phase || 'Stable', inflation: Math.round(target.inflationIndex || state.inflation?.index || 100), debt: Math.round((lm?.debt || 0) * 10) / 10 };
}
function secretTreatiesOf(state, target) {
  return (state.diplomacy.treaties || []).filter(t => t.secret && (t.a === target.id || t.b === target.id)).map(t => ({ a: t.a, b: t.b, type: t.type, sinceDay: t.sinceDay ?? null }));
}

export function resolveMission(state, c, m) {
  const target = getCountry(state, m.targetId);
  if (!target || target.defeated) { m.status = 'cancelled'; m.result = 'cancelled'; return; }
  const def = GS_SPY_MISSION_BY_ID[m.type];
  if (!def) { m.status = 'failed'; m.result = 'failed'; return; }
  const success = nextRandom(state) < (m.chance ?? 0.4);
  const discovered = nextRandom(state) < (m.risk ?? 0.1) * (success ? 1 : 1.7);
  const secrets = (c.intel.secrets = c.intel.secrets || {});
  const rec = (secrets[target.id] = secrets[target.id] || {});
  m.status = success ? 'success' : 'failed';
  m.resolvedDay = state.dayCount;
  if (success) {
    switch (def.effect) {
      case 'network': {
        const gain = 16 + Math.round(nextRandom(state) * 10);
        const cur = networkOf(c, target.id);
        const net = setNetwork(c, target.id, cur + gain + 4);
        net.sinceDay = net.sinceDay ?? state.dayCount;
        net.lastMissionDay = state.dayCount;
        m.result = 'network';
        break;
      }
      case 'army': {
        rec.army = snapshotArmy(state, target);
        m.result = 'army';
        break;
      }
      case 'economy': {
        rec.economy = snapshotEconomy(state, target);
        m.result = 'economy';
        break;
      }
      case 'treaties': {
        const list = secretTreatiesOf(state, target);
        rec.treaties = { atDay: state.dayCount, list };
        m.result = list.length ? 'treaties' : 'no_treaties';
        if (list.length) {
          for (const t of list) t.revealedTo = [...new Set([...(t.revealedTo || []), c.id])];
          addHistory(state, { type: 'espionage', countryId: c.id, text: `Agents of ${c.name} uncovered ${list.length} secret agreement(s) of ${target.name}.`, importance: 2, key: 'history.secretsExposed', vars: { country: c.name, target: target.name, count: list.length } });
        }
        break;
      }
      case 'unrest': {
        target.unrest = clampNum((target.unrest || 20) + 10, 0, 100);
        target.stability = clampNum((target.stability || 50) - 3.5, 0, 100);
        target.crisis = target.crisis || { pressure: 0, stage: 'calm', sinceDay: state.dayCount, peak: 0 };
        target.crisis.pressure = clampNum((target.crisis.pressure || 0) + 9, 0, 100);
        if (target.estates?.peasantry) target.estates.peasantry.loyalty = clampNum(target.estates.peasantry.loyalty - 4, 0, 100);
        if (target.estates?.burghers) target.estates.burghers.loyalty = clampNum(target.estates.burghers.loyalty - 3, 0, 100);
        m.result = 'unrest';
        addHistory(state, { type: 'espionage', countryId: c.id, text: `Agents of ${c.name} spread unrest in ${target.name}.`, importance: 2, key: 'history.unrestIncited', vars: { country: c.name, target: target.name } });
        if (isHumanSeat(state, target.id)) notify(state, target.id, 'warn', 'Foreign agents are stirring unrest among the people.', { key: 'notify.unrestIncited' });
        break;
      }
      case 'sabotage': {
        for (const a of state.armies.filter(x => x.country === target.id)) {
          a.org = clampNum(a.org - 13, 5, 100); a.equipment = clampNum(a.equipment - 16, 5, 100); a.strength = Math.max(0.5, a.strength * 0.95); a.morale = clampNum(a.morale - 6, 5, 100);
        }
        target.treasury = Math.max(0, target.treasury - Math.min(target.treasury, 25));
        target.resources.tools = Math.max(0, (target.resources.tools || 0) - 8);
        target.resources.iron = Math.max(0, (target.resources.iron || 0) - 8);
        m.result = 'sabotage';
        addHistory(state, { type: 'espionage', countryId: c.id, text: `Agents of ${c.name} sabotaged the arsenals of ${target.name}.`, importance: 2, key: 'history.sabotage', vars: { country: c.name, target: target.name } });
        if (isHumanSeat(state, target.id)) notify(state, target.id, 'warn', 'Saboteurs have burned army stores and arsenals!', { key: 'notify.sabotage' });
        break;
      }
      default: m.result = 'done';
    }
  } else {
    m.result = 'failed';
    setNetwork(c, target.id, Math.max(0, networkOf(c, target.id) - 4));
    if (nextRandom(state) < 0.5) m.risk = Math.min(0.8, (m.risk || 0.1) + 0.12);
  }
  if (discovered) {
    m.discovered = true;
    const atk = c;
    const relKey = pairKey(atk.id, target.id);
    state.diplomacy.relations[relKey] = clampNum((state.diplomacy.relations[relKey] || 0) - 14, -100, 100);
    state.diplomacy.trust[relKey] = clampNum((state.diplomacy.trust[relKey] ?? 50) - 9, 0, 100);
    atk.prestige = Math.max(0, (atk.prestige || 0) - 1.5);
    target.lastSpyScandalDay = state.dayCount;
    target.intel.counter = clampNum((target.intel.counter ?? 20) + 2, 0, 100);
    addHistory(state, { type: 'espionage', countryId: atk.id, text: `Agents of ${atk.name} were caught in ${target.name}.`, importance: 2, key: 'history.spyScandal', vars: { country: atk.name, target: target.name } });
    addHistory(state, { type: 'espionage', countryId: target.id, text: `${target.name} arrested foreign agents working for ${atk.name}.`, importance: 2, key: 'history.spyScandalCaught', vars: { country: target.name, attacker: atk.name } });
    notify(state, atk.id, 'warn', `Your agents were caught in ${target.name}.`, { key: 'notify.spyCaught', vars: { target: target.name } });
    notify(state, target.id, 'warn', `Foreign agents of ${atk.name} were arrested in your realm.`, { key: 'notify.spyCaughtTarget', vars: { attacker: atk.name } });
  }
}

export function processEspionageDay(state) {
  for (const c of Object.values(state.countries)) {
    if (c.defeated || !c.intel?.missions?.length) continue;
    for (const m of c.intel.missions) {
      if (m.status !== 'active') continue;
      if (m.endDay <= state.dayCount) resolveMission(state, c, m);
    }
  }
}

export function processEspionageMonth(state) {
  for (const c of Object.values(state.countries)) {
    if (c.defeated) continue;
    c.intel = c.intel || { network: 20, counter: 20, networks: {}, secrets: {}, missions: [] };
    // Networks settle and grow a little while nobody hunts them; missions keep them active.
    for (const [tid, net] of Object.entries(c.intel.networks || {})) {
      if (net.sinceDay == null) net.sinceDay = state.dayCount;
      const active = (c.intel.missions || []).some(m => m.status === 'active' && m.targetId === tid);
      net.strength = clampNum((net.strength || 0) + (active ? 0.6 : 0.25), 0, 100);
      const target = state.countries[tid];
      const targetMods = target?.intel?.counter ?? 20;
      if ((c.intel.network ?? 20) + 10 < targetMods) net.strength = clampNum(net.strength - 1, 0, 100);
    }
  }
}

// Recently collected intelligence is only valid for a while; older reports stay readable but are marked stale.
export function isIntelFresh(state, snapshot, days = SECRET_TTL_DAYS) {
  return !!snapshot && state.dayCount - (snapshot.atDay ?? -999) <= days;
}

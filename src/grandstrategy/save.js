// Grand Strategy save system. Uses separate localStorage keys (gs_save_*) and never changes Classic RTS saves (ec_save_*).
import { GS_SCHEMA, GS_GAME_VERSION, formatDate, dateKey, countryProvinces, clampNum, hashStr } from './state.js';
import { GS_SCENARIO_BY_ID, GS_SCENARIOS } from './data_world.js';
import { initializeState, rebuildDerived } from './simulation.js';

export const GS_SAVE_PREFIX = 'gs_save_';
export const GS_AUTOSAVE_SLOT = 'auto';
export const GS_SAVE_SLOTS = [1, 2, 3, 4, 5, 6, 'auto', 'quick'];
export const GS_SAVE_FORMAT = 'caldrith-grand-strategy';

export function saveMeta(state) {
  const player = state.playerId ? state.countries[state.playerId] : null;
  const provs = player ? countryProvinces(state, player.id) : Object.values(state.provinces);
  return {
    format: GS_SAVE_FORMAT, schema: GS_SCHEMA, gameVersion: GS_GAME_VERSION, scenarioId: state.scenarioId,
    scenarioName: GS_SCENARIO_BY_ID[state.scenarioId]?.name || state.scenarioId,
    playerId: state.playerId, observer: !!state.observer, country: player ? player.name : 'Observer',
    date: formatDate(state.date), dateKey: dateKey(state.date), year: state.date.year, dayCount: state.dayCount,
    seed: state.seed, savedAt: new Date().toISOString(), provinces: provs.length, treasury: player ? Math.round(player.treasury) : 0,
    difficulty: state.settings?.difficulty || 'standard', camera: state.settings?.camera || null, mapMode: state.settings?.mapMode || 'political',
    worldDetail: state.settings?.worldDetail || 'expanded', multiplayerSeats: (state.multiplayer?.enabled && state.multiplayer.seats) ? Object.keys(state.multiplayer.seats).length : 0,
  };
}

export function serializeState(state) {
  const meta = saveMeta(state);
  return JSON.stringify({ meta, state });
}

export function migrateSave(raw) {
  let data = raw;
  if (typeof raw === 'string') data = JSON.parse(raw);
  if (!data || typeof data !== 'object') throw new Error('Save data is not an object.');
  if (!data.state) throw new Error('Save file does not contain Grand Strategy state.');
  const state = data.state;
  // Version migrations: schema 0 / unversioned early prototypes are upgraded field by field.
  let schema = Number(data.meta?.schema ?? state.schema ?? 0);
  if (schema > GS_SCHEMA) throw new Error('This save was made by a newer version of the game.');
  if (schema < 1) {
    state.construction = state.construction || [];
    state.frontlines = state.frontlines || [];
    state.battleReports = state.battleReports || [];
    state.victory = state.victory || { achieved: false, winner: null, condition: null, continued: false };
    for (const c of Object.values(state.countries || {})) {
      c.construction = c.construction || [];
      c.modifiers = c.modifiers || [];
      c.focusDone = c.focusDone || [];
      c.achievements = c.achievements || [];
    }
    schema = 1;
  }
  if (schema < 2) {
    // Schema 2: ports, estates, doctrines, society values, ruler lineage and historical maps (the latter are filled in by initializeState).
    for (const p of Object.values(state.provinces || {})) {
      if (p.port === undefined) p.port = (p.buildings?.port || 0) > 0;
    }
    state.diplomacy = state.diplomacy || {};
    state.diplomacy.rivals = state.diplomacy.rivals || [];
    state.diplomacy.memories = state.diplomacy.memories || [];
    state.mapHistory = state.mapHistory || [];
    state.settings = state.settings || {};
    if (state.settings.historyYear === undefined) state.settings.historyYear = null;
    schema = 2;
  }
  if (schema < 3) {
    // Schema 3 (1.7.0): projects, province profiles, event chains, loans, coalitions, conferences and strategic balances.
    state.diplomacy = state.diplomacy || {};
    state.diplomacy.loans = state.diplomacy.loans || [];
    state.diplomacy.coalitions = state.diplomacy.coalitions || [];
    state.diplomacy.conferences = state.diplomacy.conferences || [];
    for (const c of Object.values(state.countries || {})) {
      c.projects = c.projects || {};
      if (c.activeProject === undefined) c.activeProject = null;
      c.chains = c.chains || {};
      c.resourceBalance = c.resourceBalance || {};
      c.shortages = c.shortages || [];
      c.overextension = c.overextension || 0;
    }
    for (const p of Object.values(state.provinces || {})) {
      if (!Array.isArray(p.landmarks)) p.landmarks = [];
      if (p.migrationNet === undefined) p.migrationNet = 0;
    }
    schema = 3;
  }
  if (schema < 4) {
    // Schema 4 (1.8.0): dynamic history chronicles, crisis and civil war, culture, spy networks, inflation and invasion plans.
    state.diplomacy = state.diplomacy || {};
    state.diplomacy.ultimatums = state.diplomacy.ultimatums || [];
    state.diplomacy.sanctions = state.diplomacy.sanctions || [];
    state.diplomacy.congresses = state.diplomacy.congresses || [];
    if (!state.inflation || typeof state.inflation !== 'object') state.inflation = { index: 100, rate: 0, moneySupply: 0, output: 0, history: [] };
    state.inflation.history = state.inflation.history || [];
    if (!Number.isFinite(state.inflation.index)) state.inflation.index = 100;
    state.nextId = state.nextId || {};
    for (const k of ['mission', 'sanction', 'ultimatum', 'rebel', 'congress']) if (!state.nextId[k]) state.nextId[k] = 1;
    for (const c of Object.values(state.countries || {})) {
      c.crisis = c.crisis || { pressure: 0, stage: 'calm', sinceDay: state.dayCount || 0, peak: 0 };
      if (c.civilWar === undefined) c.civilWar = null;
      if (c.occupationPolicy === undefined) c.occupationPolicy = 'measured';
      for (const k of ['lastRevolutionDay', 'lastCrisisDay', 'lastSpyScandalDay', 'lastUltimatumDay']) if (c[k] === undefined) c[k] = null;
      if (!Array.isArray(c.chronicle)) c.chronicle = [];
      if (!c.chronicle.length && Array.isArray(state.history)) {
        for (const h of state.history) if (h.countryId === c.id) {
          const ce = { day: h.day, date: h.date, year: h.year, type: h.type, text: h.text, importance: h.importance || 1 };
          if (h.key) { ce.key = h.key; ce.vars = h.vars; }
          c.chronicle.push(ce);
        }
        if (c.chronicle.length > 260) c.chronicle.splice(0, c.chronicle.length - 260);
      }
      c.intel = c.intel || { network: 20, counter: 20, networks: {}, secrets: {}, missions: [] };
      c.intel.networks = c.intel.networks || {};
      c.intel.secrets = c.intel.secrets || {};
      c.intel.missions = c.intel.missions || [];
      c.ai = c.ai || { personality: c.personality || 'balanced', lastThink: -999 };
      if (c.ai.grandStrategy === undefined) c.ai.grandStrategy = null;
      if (c.ai.invasionPlan === undefined) c.ai.invasionPlan = null;
    }
    for (const p of Object.values(state.provinces || {})) {
      if (!Array.isArray(p.minorities)) p.minorities = [];
      if (p.culturalAutonomy === undefined) p.culturalAutonomy = 0;
      if (p.culturalTension === undefined) p.culturalTension = 0;
      if (p.resistance === undefined) p.resistance = 0;
      if (p.assimilation === undefined) p.assimilation = 0;
      if (p.siege === undefined) p.siege = null;
      // identity, identitySinceYear and settlementTier are derived and filled by initializeState.
    }
    schema = 4;
  }
  if (schema < 5) {
    // Schema 5 (1.9.0): living world demography, regional markets, bonds and crown investment, entrenchment and AI memory.
    state.diplomacy = state.diplomacy || {};
    state.diplomacy.history = state.diplomacy.history || [];
    state.diplomacy.guarantees = state.diplomacy.guarantees || [];
    state.trade = state.trade || {};
    state.trade.regional = state.trade.regional || {};
    state.trade.priceHistory = state.trade.priceHistory || [];
    state.trade.pressures = state.trade.pressures || {};
    state.demographics = state.demographics || { history: [], last: null, yearAcc: null };
    state.nextId = state.nextId || {};
    if (!state.nextId.bond) state.nextId.bond = 1;
    for (const c of Object.values(state.countries || {})) {
      c.bonds = Array.isArray(c.bonds) ? c.bonds : [];
      if (!c.creditRating) c.creditRating = 'BBB';
      if (!c.reconstruction) c.reconstruction = { active: false, spend: 0, need: 0, provinces: 0 };
      if (!Number.isFinite(c.reconstructionSpend)) c.reconstructionSpend = 0;
      if (!c.warToll) c.warToll = { active: false, years: 0 };
      c.ai = c.ai || {};
      if (!Array.isArray(c.ai.decisions)) c.ai.decisions = [];
    }
    for (const p of Object.values(state.provinces || {})) {
      if (!Number.isFinite(p.independence)) p.independence = 0;
      if (!Number.isFinite(p.entrenchment)) p.entrenchment = 0;
      if (!Number.isFinite(p.investment)) p.investment = 0;
      if (!Number.isFinite(p.rebuildProgress)) p.rebuildProgress = Math.max(0, 100 - (p.devastation || 0) * 4);
      if (p.demography === undefined) p.demography = null;
      if (p.specialization === undefined) p.specialization = null;
    }
    schema = 5;
  }
  if (schema < 6) {
    // Schema 6 (2.0.0): civilizations, professions, reforms, councils, movements, industry, tariffs and organizations.
    // Older saves keep their 96-province Classic World; initializeState/initializeEmpires fill the new simulation fields.
    state.trade = state.trade || {};
    state.trade.embargoes = Array.isArray(state.trade.embargoes) ? state.trade.embargoes : [];
    state.organizations = Array.isArray(state.organizations) ? state.organizations : [];
    state.nextId = state.nextId || {};
    if (!state.nextId.organization) state.nextId.organization = 1;
    state.settings = state.settings || {};
    const provCountOld = Object.keys(state.provinces || {}).length;
    if (!state.settings.worldDetail) state.settings.worldDetail = provCountOld > 96 ? 'expanded' : 'classic';
    for (const c of Object.values(state.countries || {})) {
      c.tradePolicy = c.tradePolicy || { tariff: 1 };
      if (!Number.isFinite(c.tradePolicy.tariff)) c.tradePolicy.tariff = 1;
      c.reforms = c.reforms || { active: {}, history: [], lastEnactedDay: {} };
      c.reforms.active = c.reforms.active || {};
      c.reforms.history = c.reforms.history || [];
      c.reforms.lastEnactedDay = c.reforms.lastEnactedDay || {};
      c.organizations = Array.isArray(c.organizations) ? c.organizations : [];
      c.embargoes = Array.isArray(c.embargoes) ? c.embargoes : [];
      c.dynastyRelations = c.dynastyRelations || {};
      c.royalMarriages = Array.isArray(c.royalMarriages) ? c.royalMarriages : [];
      c.personalRelations = c.personalRelations || {};
    }
    for (const p of Object.values(state.provinces || {})) {
      if (!Number.isFinite(p.industrialization)) p.industrialization = 0;
      if (!Number.isFinite(p.pollution)) p.pollution = 0;
      if (!p.professions) p.professions = null;
      if (!p.religionShares) p.religionShares = null;
    }
    schema = 6;
  }
  if (schema < 7) {
    // Schema 7 (3.0.0): shared-campaign seats live in state.multiplayer; single-player saves keep null.
    if (state.multiplayer === undefined) state.multiplayer = null;
    schema = 7;
  }
  if (schema < 8) {
    // Schema 8 (4.0.0): Wonders, Golden Ages and Splendour live on the state, realms and provinces.
    state.wonders = state.wonders && typeof state.wonders === 'object' ? state.wonders : {};
    for (const c of Object.values(state.countries || {})) {
      c.wondersBuilt = Array.isArray(c.wondersBuilt) ? c.wondersBuilt : [];
      if (c.activeWonder === undefined) c.activeWonder = null;
      if (c.goldenAge === undefined) c.goldenAge = null;
      c.goldenAges = Array.isArray(c.goldenAges) ? c.goldenAges : [];
      if (c.lastGoldenAgeEndDay === undefined) c.lastGoldenAgeEndDay = null;
    }
    for (const p of Object.values(state.provinces || {})) {
      if (p.wonder === undefined) p.wonder = null;
      if (p.wonderBuiltDay === undefined) p.wonderBuiltDay = null;
    }
    schema = 8;
  }
  if (!state.countries || typeof state.countries !== 'object' || !Object.keys(state.countries).length) throw new Error('Save data has no realms.');
  if (!state.provinces || typeof state.provinces !== 'object' || !Object.keys(state.provinces).length) throw new Error('Save data has no provinces.');
  state.schema = GS_SCHEMA;
  state.gameVersion = GS_GAME_VERSION;
  return { meta: { ...(data.meta || {}), schema: GS_SCHEMA }, state, fromSchema: Number(data.meta?.schema ?? data.state?.schema ?? 0) };
}

export function deserializeState(rawOrString) {
  const migrated = migrateSave(rawOrString);
  const state = initializeState(migrated.state);
  // Recompute derived caches without trusting stored derived values.
  state.schema = GS_SCHEMA;
  rebuildDerived(state);
  return state;
}

function storageOr(storage) {
  if (storage) return storage;
  if (typeof localStorage !== 'undefined') return localStorage;
  return null;
}
export function saveToSlot(storage, slot, state) {
  const st = storageOr(storage);
  if (!st) return { ok: false, reason: 'No storage available.' };
  try {
    const key = GS_SAVE_PREFIX + slot;
    const text = serializeState(initializeState(state));
    st.setItem(key, text);
    return { ok: true, slot, key, meta: saveMeta(state), bytes: text.length };
  } catch (err) {
    return { ok: false, reason: 'Could not save: ' + (err?.message || 'storage error') };
  }
}
export function loadFromSlot(storage, slot) {
  const st = storageOr(storage);
  if (!st) return { ok: false, reason: 'No storage available.' };
  try {
    const text = st.getItem(GS_SAVE_PREFIX + slot);
    if (!text) return { ok: false, reason: 'Save slot is empty.' };
    let parsed;
    try { parsed = JSON.parse(text); } catch { return { ok: false, reason: 'Could not load save: the save file is damaged (invalid JSON).' }; }
    const obj = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    const hasStateShape = !!obj && !!obj.state && typeof obj.state === 'object' && !Array.isArray(obj.state) && !!obj.state.countries && typeof obj.state.countries === 'object' && !!obj.state.provinces && typeof obj.state.provinces === 'object';
    const oldSchema = Number(obj?.meta?.schema ?? obj?.state?.schema ?? 0);
    let backupKey = null;
    // Before a migration changes the save format, keep the untouched original data as a safety copy.
    // Only backup files that actually look like saves; corrupt files stay exactly as they are.
    if (hasStateShape && oldSchema < GS_SCHEMA) {
      try { backupKey = 'gs_save_backup_' + slot; st.setItem(backupKey, text); } catch { backupKey = null; }
    }
    const state = deserializeState(text);
    return { ok: true, state, meta: saveMeta(state), backupKey, migratedFrom: oldSchema < GS_SCHEMA ? oldSchema : null };
  } catch (err) {
    return { ok: false, reason: 'Could not load save: ' + (err?.message || 'invalid data') };
  }
}
export function deleteSlot(storage, slot) {
  const st = storageOr(storage);
  if (!st) return { ok: false, reason: 'No storage available.' };
  st.removeItem(GS_SAVE_PREFIX + slot);
  return { ok: true };
}
export function hasSave(storage, slot) {
  const st = storageOr(storage);
  return !!(st && st.getItem(GS_SAVE_PREFIX + slot));
}
export function listSaves(storage) {
  const st = storageOr(storage);
  const out = [];
  if (!st) return out;
  for (const slot of GS_SAVE_SLOTS) {
    const text = st.getItem(GS_SAVE_PREFIX + slot);
    if (!text) { out.push({ slot, empty: true }); continue; }
    try {
      const data = JSON.parse(text);
      const validObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
      if (!validObject(data) || !validObject(data.state) || !validObject(data.state.countries) || !validObject(data.state.provinces) || (data.meta != null && !validObject(data.meta))) {
        out.push({ slot, empty: false, corrupt: true });
        continue;
      }
      const meta = data.meta || {};
      const oldSchema = Number(meta.schema ?? data.state.schema ?? 0);
      out.push({ slot, empty: false, ...meta, needsMigration: oldSchema < GS_SCHEMA, backupAvailable: !!st.getItem('gs_save_backup_' + slot), bytes: text.length });
    } catch {
      out.push({ slot, empty: false, corrupt: true });
    }
  }
  return out;
}
export function exportSave(state) {
  const text = serializeState(initializeState(state));
  const player = state.playerId ? state.countries[state.playerId] : null;
  const filename = `caldrith-gs-${player?.id || 'observer'}-${dateKey(state.date)}.json`;
  return { ok: true, text, filename };
}
export function importSave(text) {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, reason: 'The imported file is empty.' };
  try {
    const state = deserializeState(text);
    return { ok: true, state, meta: saveMeta(state) };
  } catch (err) {
    return { ok: false, reason: 'Import failed: ' + (err?.message || 'the file is not a valid Grand Strategy save.') };
  }
}
export function rebuildWorldCache(state) { return initializeState(state); }

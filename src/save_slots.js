// Classic RTS save slots. Uses only localStorage keys beginning with ec_save_.
// Grand Strategy uses gs_save_* and never reads or writes these keys.
import { t } from './i18n.js';
import { fmtTime } from './util.js';
import { AGES, CIV_BY_ID } from './config.js';

export const EC_SAVE_PREFIX = 'ec_save_';
export const EC_SAVE_FORMAT = 1;
export const EC_SAVE_SLOTS = ['auto', 0, 1, 2, 3, 4];

export function classicSlotKey(slot) { return EC_SAVE_PREFIX + slot; }

function validClassicSave(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  if (!data.meta || typeof data.meta !== 'object') return false;
  const s = data.save;
  if (!s || typeof s !== 'object' || Array.isArray(s)) return false;
  if (!s.cfg || typeof s.cfg !== 'object' || !Array.isArray(s.cfg.players) || !s.cfg.players.length) return false;
  if (!Array.isArray(s.players) || !s.players.length) return false;
  if (!Array.isArray(s.units) || !Array.isArray(s.buildings)) return false;
  if (typeof s.terrain !== 'string' || !Number.isFinite(s.w) || !Number.isFinite(s.h) || s.w <= 0 || s.h <= 0) return false;
  if (!Number.isFinite(s.time) || !Number.isFinite(s.seed)) return false;
  const pid = Number(data.meta.pid);
  if (!Number.isInteger(pid) || pid < 0 || pid >= s.players.length) return false;
  return true;
}

// Returns {status:'ok', data, raw} | {status:'empty'} | {status:'corrupt', reason, raw?} | {status:'error', reason}
export function readClassicSave(storage, slot) {
  if (!storage) return { status: 'error', reason: 'No storage available.' };
  let text;
  try { text = storage.getItem(classicSlotKey(slot)); } catch (e) { return { status: 'error', reason: 'Browser storage is blocked.' }; }
  if (text == null || text === '') return { status: 'empty' };
  let data;
  try { data = JSON.parse(text); } catch (e) { return { status: 'corrupt', reason: 'The save is damaged (invalid JSON).', raw: text }; }
  if (!validClassicSave(data)) return { status: 'corrupt', reason: 'The save is missing required game data.', raw: text };
  return { status: 'ok', data, raw: text };
}

export function writeClassicSave(storage, slot, game, pid, mode = 'game') {
  if (!storage) return { ok: false, reason: 'No storage available.' };
  if (!game || !Array.isArray(game.players)) return { ok: false, reason: 'No active match.' };
  const p = game.players[pid];
  if (!p) return { ok: false, reason: 'No active player.' };
  const ageDef = AGES[p.age];
  const civDef = CIV_BY_ID[p.civ];
  let data;
  try {
    data = {
      v: EC_SAVE_FORMAT, ts: Date.now(),
      meta: {
        pid, mapName: game.mapName, mapType: game.mapType, time: game.time,
        age: (ageDef && (ageDef.short || ageDef.name)) || '', civ: (civDef && civDef.name) || p.civ,
        players: game.players.map(x => x.name).join(' vs '), campaign: (game.cfg && game.cfg.campaignId) || null, mode,
      },
      save: game.serialize(),
    };
  } catch (e) { return { ok: false, reason: 'Could not prepare the save.' }; }
  let text;
  try { text = JSON.stringify(data); } catch (e) { return { ok: false, reason: 'Could not prepare the save.' }; }
  try { storage.setItem(classicSlotKey(slot), text); return { ok: true, slot, bytes: text.length, data }; }
  catch (e) { return { ok: false, reason: 'Could not save: browser storage is full or blocked.' }; }
}

export function listClassicSaves(storage) {
  const out = [];
  for (const slot of EC_SAVE_SLOTS) {
    const title = slot === 'auto' ? t('Autosave') : t('Slot {n}', { n: slot + 1 });
    const r = readClassicSave(storage, slot);
    if (r.status === 'empty') { out.push({ slot, title, meta: t('Empty slot'), empty: true, corrupt: false, ts: 0 }); continue; }
    if (r.status !== 'ok') { out.push({ slot, title, meta: t('Damaged save'), empty: false, corrupt: true, ts: 0, reason: r.reason || '' }); continue; }
    const d = r.data;
    const m = d.meta, dt = new Date(d.ts || Date.now());
    const when = `${dt.toLocaleDateString()} ${dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    out.push({
      slot, title, empty: false, corrupt: false, ts: Number(d.ts) || 0,
      meta: `${m.mapName || m.mapType} · ${fmtTime(m.time || 0)} · ${m.age || ''} · ${m.civ || ''} · ${m.players || ''} · ${when}${m.campaign ? ' · ' + t('Campaign') : ''}`,
    });
  }
  return out;
}

export function deleteClassicSave(storage, slot) {
  if (!storage) return false;
  try { storage.removeItem(classicSlotKey(slot)); return true; } catch (e) { return false; }
}

// Grand Strategy game facade: owns the authoritative state and exposes dispatchCommand(playerId, command) and real-time clock.
import { createState, GS_SCHEMA, GS_GAME_VERSION } from './state.js';
import { initializeState, rebuildDerived, advanceDay, SPEED_MS_PER_DAY, simulateDays, checkVictory, worldSummary } from './simulation.js';
import { dispatchCommand as runCommand } from './commands.js';
import { saveToSlot, loadFromSlot, listSaves, deleteSlot, serializeState, deserializeState, GS_SAVE_PREFIX, GS_AUTOSAVE_SLOT, saveMeta } from './save.js';

export class GrandStrategyGame {
  constructor(opts = {}) {
    this.state = opts.trustedState && opts.state ? opts.state : (opts.state ? initializeState(opts.state, opts.state.world || null) : initializeState(createState(opts)));
    if (opts.state && !opts.trustedState) rebuildDerived(this.state);
    this.localPlayerId = opts.localPlayerId || null;
    this.accumulator = 0;
    this.lastTick = 0;
    this.listeners = new Set();
    this.autosaveDays = 365;
    this.lastAutosaveDay = this.state.dayCount;
    this.autoSave = opts.autoSave !== false;
    this.storage = opts.storage || null;
  }
  get world() { return this.state.world; }
  get date() { return this.state.date; }
  get playerId() { return this.localPlayerId || this.state.playerId; }
  setSpeed(speed) { return this.dispatchCommand(this.state.playerId, { type: 'setSpeed', speed }); }
  togglePause() { return this.dispatchCommand(this.state.playerId, { type: 'togglePause' }); }
  dispatchCommand(playerId, command) {
    return runCommand(this.state, playerId, command);
  }
  advanceDay() { advanceDay(this.state); this.afterAdvance(); }
  // Shared campaigns: apply days broadcast by the host through the same deterministic tick.
  advanceRemoteDays(days) {
    let n = 0;
    for (let i = 0; i < days; i++) { advanceDay(this.state); n++; }
    if (n > 0) this.afterAdvance();
    return n;
  }
  // Advance the clock from real elapsed time. Returns number of simulated days.
  advanceRealTime(dtMs) {
    const s = this.state;
    if (s.paused || !s.speed) return 0;
    const msPerDay = SPEED_MS_PER_DAY[s.speed] || 260;
    this.accumulator += Math.min(500, Math.max(0, dtMs));
    let days = 0;
    while (this.accumulator >= msPerDay && days < 12) {
      this.accumulator -= msPerDay;
      advanceDay(s);
      days++;
    }
    if (days > 0) this.afterAdvance();
    return days;
  }
  afterAdvance() {
    const s = this.state;
    if (this.autoSave && this.storage && s.dayCount - this.lastAutosaveDay >= this.autosaveDays) {
      this.lastAutosaveDay = s.dayCount;
      s.autoSaveAt = new Date().toISOString();
      saveToSlot(this.storage, GS_AUTOSAVE_SLOT, s);
    }
    for (const fn of this.listeners) { try { fn(s); } catch { /* UI listener errors must not stop simulation */ } }
  }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  simulateDays(days, opts) { return simulateDays(this.state, days, opts); }
  save(slot, storage = this.storage) { return saveToSlot(storage, slot, this.state); }
  static load(slot, storage, opts = {}) {
    const res = loadFromSlot(storage, slot);
    if (!res.ok) return res;
    return { ok: true, game: new GrandStrategyGame({ state: res.state, storage, ...opts }), meta: res.meta };
  }
  static loadFromState(state, opts = {}) { return new GrandStrategyGame({ state, ...opts }); }
  summary() { return worldSummary(this.state); }
  exportSave() { return serializeState(this.state); }
  meta() { return saveMeta(this.state); }
}

export function createGrandStrategy(opts = {}) { return new GrandStrategyGame(opts); }
export { GS_SCHEMA, GS_GAME_VERSION, GS_SAVE_PREFIX, GS_AUTOSAVE_SLOT };

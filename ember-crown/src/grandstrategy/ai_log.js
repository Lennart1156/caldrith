// Explainable AI decision log for the Intelligence panel. Decisions are records of judgement, never bonuses.
import { formatDate } from './state.js';
import { GS_AI_DECISIONS } from './data_living.js';

function fill(template, vars) {
  return String(template).replace(/\{(\w+)\}/g, (_, k) => (vars && vars[k] != null ? String(vars[k]) : '?'));
}
export function aiDecisionLabel(id) {
  return GS_AI_DECISIONS[id]?.label || id;
}
// Record a decision on the realm. Repeated identical decisions within 45 days refresh the last entry instead of flooding the log.
export function aiNote(state, c, id, vars = {}, extra = {}) {
  const def = GS_AI_DECISIONS[id];
  if (!c || !def) return null;
  c.ai = c.ai || {};
  c.ai.decisions = Array.isArray(c.ai.decisions) ? c.ai.decisions : [];
  const day = state?.dayCount || 0;
  const list = c.ai.decisions;
  const last = list[list.length - 1];
  const sig = JSON.stringify(vars || {});
  if (last && last.id === id && (last.day ?? -9999) >= day - 45 && JSON.stringify(last.vars || {}) === sig) {
    last.day = day; last.date = state?.date ? formatDate(state.date) : last.date;
    return last;
  }
  const entry = {
    id, day, date: state?.date ? formatDate(state.date) : '', type: extra.type || id, importance: extra.importance || 1,
    key: def.text, text: fill(def.text, vars), vars: { ...(vars || {}) },
  };
  list.push(entry);
  if (list.length > 40) list.splice(0, list.length - 40);
  return entry;
}
export function aiRecentDecisions(c, limit = 8) {
  const list = c?.ai?.decisions || [];
  return list.slice(-limit).reverse();
}

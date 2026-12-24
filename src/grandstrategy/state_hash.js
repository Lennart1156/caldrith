// Deterministic canonical checksum for Grand Strategy states (shared campaigns, tests).
// Full JSON is canonicalised with sorted keys; view-only settings, timestamps, gameId and
// notification read flags (local UI state) are excluded so all peers hash equal states equally.
const VIEW_SETTINGS = new Set(['camera', 'mapMode', 'showBorders', 'showLabels', 'colorblind', 'historyYear', 'textScale']);
const VOLATILE_TOP = new Set(['gameId', 'autoSaveAt']);

function canonical(value) {
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'number') return Number.isFinite(value) ? String(value) : 'null';
  if (t === 'boolean' || t === 'string') return JSON.stringify(value);
  if (t === 'undefined' || t === 'function' || t === 'symbol') return 'null';
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  const keys = Object.keys(value).sort();
  const parts = [];
  for (const key of keys) {
    const v = value[key];
    if (v === undefined || typeof v === 'function') continue;
    parts.push(JSON.stringify(key) + ':' + canonical(v));
  }
  return '{' + parts.join(',') + '}';
}

export function gsStateHash(state) {
  if (!state || typeof state !== 'object') return '0'.repeat(16);
  const settings = {};
  for (const key of Object.keys(state.settings || {}).sort()) {
    if (!VIEW_SETTINGS.has(key)) settings[key] = state.settings[key];
  }
  const copy = {};
  for (const key of Object.keys(state).sort()) {
    if (key === 'settings' || VOLATILE_TOP.has(key)) continue;
    const v = state[key];
    if (v === undefined || typeof v === 'function') continue;
    if (key === 'notifications' && Array.isArray(v)) {
      copy.notifications = v.map(n => (n && typeof n === 'object') ? { ...n, read: false } : n);
    } else copy[key] = v;
  }
  copy.settings = settings;
  const text = canonical(copy);
  let h1 = 0x811c9dc5, h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x85ebca6b);
    h2 = (h2 << 13) | (h2 >>> 19);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

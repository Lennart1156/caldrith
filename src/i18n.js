// Language support for Caldrith. English is the source language; German and Polish use dictionaries.
// This module has no DOM dependency at load time, so sim, AI and tools can use it.
import EN_DEFAULTS from './lang/en.js';
const DICTS = { en: EN_DEFAULTS };
let current = 'en';
const translaters = [];

export const LANGS = [
  { id: 'en', name: 'English' },
  { id: 'de', name: 'Deutsch' },
  { id: 'pl', name: 'Polski' },
];

export function registerDict(code, dict) { DICTS[code] = dict || {}; }
export function registerTranslatable(fn) { translaters.push(fn); }
export function getLang() { return current; }
export function langName(code) { const l = LANGS.find(x => x.id === code); return l ? l.name : code; }
export function dictFor(code) { return DICTS[code] || null; }

// t(key, vars): look up the English text `key` in the active dictionary and fill {placeholders}.
export function t(key, vars) {
  if (typeof key !== 'string') return key;
  const d = DICTS[current];
  let s = d && typeof d[key] === 'string' && d[key] ? d[key] : key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
  return s;
}

// Change the active language, re-translate every registered registry (units, buildings, campaigns...) and <html lang>.
export function setLang(code) {
  current = DICTS[code] ? code : 'en';
  for (const fn of translaters) { try { fn(); } catch (e) { console.error('i18n', e); } }
  if (typeof document !== 'undefined') { try { document.documentElement.lang = current; } catch (e) { /* ignore */ } }
  return current;
}

// Pick the first supported language of the browser, used when the player has no saved setting yet.
export function detectLang() {
  try {
    const list = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || 'en'];
    for (const raw of list) {
      const l = String(raw || '').toLowerCase();
      if (l.startsWith('de')) return 'de';
      if (l.startsWith('pl')) return 'pl';
      if (l.startsWith('en')) return 'en';
    }
  } catch (e) { /* ignore */ }
  return 'en';
}

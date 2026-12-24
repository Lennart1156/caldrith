// Grand Strategy keyboard navigation and accessibility helpers (3.0.0, issue #7).
// Pure helpers with no dependencies: shortcut registry, focus trap, modal dialog setup,
// focus restore, background inertness, hidden-content tab-stop pruning and static control labels.
// The UI (src/grandstrategy/ui.js) wires these helpers into its event handlers and modal calls.

export const GS_FOCUSABLE_SELECTOR = [
  'a[href]', 'area[href]', 'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])', 'select:not([disabled])', 'textarea:not([disabled])',
  'iframe', 'summary', '[contenteditable="true"]',
].join(', ');
export const GS_TABBABLE_SELECTOR = GS_FOCUSABLE_SELECTOR + ', [tabindex]:not([tabindex="-1"])';

// Camera keys owned by the unified world renderer while it is active (see renderer3d.js).
export const GS_CAMERA_CODES = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyV',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Equal', 'NumpadAdd', 'Minus', 'NumpadSubtract',
]);

// Single source of truth for the documented Grand Strategy shortcuts.
// bindings are normalised "modifier+code" signatures. A signature appears once, except where the
// binding is contextual (camera keys only while the unified map renderer owns keyboard input).
export const GS_SHORTCUTS = [
  { id: 'pause', group: 'Time', keys: 'Space', label: 'Pause or resume', action: 'pause', bindings: ['Space'] },
  { id: 'speed', group: 'Time', keys: '1–5', label: 'Speed', action: 'speed', bindings: ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad4', 'Numpad5'] },
  { id: 'nextMapMode', group: 'Map', keys: 'M', label: 'Next map mode', action: 'nextMapMode', bindings: ['KeyM'] },
  { id: 'borders', group: 'Map', keys: 'B', label: 'Borders', action: 'borders', bindings: ['KeyB'] },
  { id: 'labels', group: 'Map', keys: 'L', label: 'Labels', action: 'labels', bindings: ['KeyL'] },
  { id: 'focusCapital', group: 'Map', keys: 'F', label: 'Focus capital', action: 'focusCapital', bindings: ['KeyF'] },
  { id: 'focusMapControls', group: 'Map', keys: 'C', label: 'Focus map controls', action: 'focusMapControls', bindings: ['KeyC'] },
  { id: 'pan', group: 'Camera', keys: 'W A S D / ↑ ↓ ← →', label: 'Pan camera', action: 'pan', contextual: true, bindings: ['KeyW (map view)', 'KeyA (map view)', 'KeyS (map view in 3D)', 'KeyD (map view)', 'ArrowUp (map view)', 'ArrowDown (map view)', 'ArrowLeft (map view)', 'ArrowRight (map view)'] },
  { id: 'rotate', group: 'Camera', keys: 'Q / E', label: 'Rotate camera', action: 'rotate', contextual: true, bindings: ['KeyQ (3D view)', 'KeyE (3D view)'] },
  { id: 'zoom', group: 'Camera', keys: '+ / −', label: 'Zoom', action: 'zoom', contextual: true, bindings: ['Equal (map view)', 'NumpadAdd (map view)', 'Minus (map view)', 'NumpadSubtract (map view)'] },
  { id: 'topDown', group: 'Camera', keys: 'R', label: 'Return to top-down map', action: 'topDown', contextual: true, bindings: ['KeyR (3D view)'] },
  { id: 'toggleView', group: 'Camera', keys: 'V', label: 'Switch 2D/3D view', action: 'toggleView', contextual: true, bindings: ['KeyV (3D view)'] },
  { id: 'prevPanel', group: 'Panels', keys: '[', label: 'Previous panel', action: 'prevPanel', bindings: ['BracketLeft'] },
  { id: 'nextPanel', group: 'Panels', keys: ']', label: 'Next panel', action: 'nextPanel', bindings: ['BracketRight'] },
  { id: 'notifications', group: 'Panels', keys: 'N', label: 'Open notifications', action: 'notifications', bindings: ['KeyN'] },
  { id: 'help', group: 'Windows', keys: 'H / ?', label: 'Help', action: 'help', bindings: ['KeyH', 'Shift+Slash'] },
  { id: 'tutorial', group: 'Windows', keys: 'T', label: 'Tutorial', action: 'tutorial', bindings: ['KeyT'] },
  { id: 'saves', group: 'Windows', keys: 'Shift + S', label: 'Saves', action: 'saves', bindings: ['Shift+KeyS', 'KeyS (2D fallback only)'] },
  { id: 'closeDialog', group: 'Windows', keys: 'Esc', label: 'Close dialog', action: 'closeDialog', bindings: ['Escape'] },
  { id: 'moveFocus', group: 'Focus', keys: 'Tab / Shift+Tab', label: 'Move focus', action: 'trapFocus', bindings: ['Tab', 'Shift+Tab'] },
  { id: 'activate', group: 'Focus', keys: 'Enter / Space', label: 'Select or activate', action: 'activate', contextual: true, bindings: ['Enter (focused control)', 'Space (focused control)'] },
];

export const GS_SHORTCUT_GROUPS = ['Time', 'Map', 'Camera', 'Panels', 'Windows', 'Focus'];
export const GS_SHORTCUT_HELP_TITLE = 'Keyboard shortcuts';

// ------------------------------------------------------------------ target detection
export function isTypingTarget(el) {
  if (!el) return false;
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return true;
  if (el.isContentEditable === true) return true;
  if (typeof el.closest === 'function') {
    try { if (el.closest('[contenteditable="true"]')) return true; } catch { /* ignore */ }
  }
  return false;
}

export function isInteractiveTarget(el) {
  if (!el || !el.tagName) return false;
  const tag = String(el.tagName).toUpperCase();
  if (['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY'].includes(tag)) return true;
  if (typeof el.closest === 'function') {
    try { if (el.closest('button, a[href], [role="button"], [contenteditable="true"]')) return true; } catch { /* ignore */ }
  }
  return el.getAttribute?.('role') === 'button';
}

// ------------------------------------------------------------------ shortcut resolution
// Returns the shortcut action id for a keydown event, or null when the event must be left alone.
// Escape and modal handling are separate (see escapePolicy and trapTabKey).
export function shortcutForEvent(e, opts = {}) {
  if (!e || opts.disabled) return null;
  const key = e.key || '';
  const code = e.code || '';
  const typing = opts.typing != null ? !!opts.typing : isTypingTarget(e.target);
  if (typing) return null;
  if (opts.modalOpen) return null;
  // Ctrl, Alt and Meta combinations belong to the browser or the operating system.
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const interactive = opts.interactiveTarget != null ? !!opts.interactiveTarget : isInteractiveTarget(e.target);
  if (interactive && (code === 'Space' || code === 'Enter' || key === 'Enter' || key === ' ')) return null;
  if (code === 'Space') return e.shiftKey ? null : 'pause';
  if (!e.shiftKey && /^(Digit|Numpad)[1-5]$/.test(code)) return 'speed';
  if (!e.shiftKey) {
    if (code === 'KeyM') return 'nextMapMode';
    if (code === 'KeyB') return 'borders';
    if (code === 'KeyL') return 'labels';
    if (code === 'KeyF') return 'focusCapital';
    if (code === 'KeyC') return 'focusMapControls';
    if (code === 'BracketLeft') return 'prevPanel';
    if (code === 'BracketRight') return 'nextPanel';
    if (code === 'KeyN') return 'notifications';
    if (code === 'KeyT') return 'tutorial';
    if (code === 'KeyH') return 'help';
    // Plain S saves in the 2D fallback. In the unified map S pans the camera, so saves use Shift + S.
    if (code === 'KeyS' && !opts.unified) return 'saves';
  }
  if (e.shiftKey && code === 'KeyS') return 'saves';
  if (key === '?') return 'help';
  if (opts.unified) {
    // The unified world renderer owns its camera keys (W A S D, Q / E, R, V, arrows, + / −).
    if (GS_CAMERA_CODES.has(code)) return null;
  }
  if (!opts.unified) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(code)) return 'pan';
    if (code === 'Equal' || code === 'NumpadAdd') return 'zoomIn';
    if (code === 'Minus' || code === 'NumpadSubtract') return 'zoomOut';
  }
  return null;
}

export function nextPanelId(panelIds, current, step = 1) {
  const ids = Array.isArray(panelIds) ? panelIds : [];
  if (!ids.length) return null;
  const i = ids.indexOf(current);
  if (i < 0) return ids[0];
  return ids[((i + step) % ids.length + ids.length) % ids.length];
}

export function focusMapControls(doc = globalThis.document) {
  const el = doc?.getElementById?.('gsMapMode') || null;
  if (el && typeof el.focus === 'function') { el.focus(); return el; }
  return null;
}

// ------------------------------------------------------------------ focus trap and visibility
export function isElementVisible(el) {
  if (!el) return false;
  if (el.disabled === true) return false;
  if (el.hidden === true) return false;
  if (el.classList?.contains?.('hidden')) return false;
  if (el.getAttribute?.('aria-hidden') === 'true') return false;
  if (el.getAttribute?.('inert') !== null && el.getAttribute?.('inert') !== undefined) return false;
  if (el.hasAttribute?.('inert')) return false;
  const style = el.style || {};
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  let p = el.parentElement || el.parentNode || null;
  while (p && p.nodeType !== 9) {
    if (p.hidden === true) return false;
    if (p.classList?.contains?.('hidden')) return false;
    if (p.getAttribute?.('aria-hidden') === 'true') return false;
    if (p.hasAttribute?.('inert') || (p.getAttribute?.('inert') !== null && p.getAttribute?.('inert') !== undefined)) return false;
    p = p.parentElement || p.parentNode || null;
  }
  return true;
}

function parseTabIndex(el) {
  if (!el?.getAttribute) return null;
  const raw = el.getAttribute('tabindex');
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function tabbableElements(root) {
  if (!root) return [];
  const found = [];
  if (typeof root.matches === 'function') {
    try { if (root.matches(GS_TABBABLE_SELECTOR)) found.push(root); } catch { /* ignore */ }
  }
  let nodes = [];
  if (typeof root.querySelectorAll === 'function') {
    try { nodes = Array.from(root.querySelectorAll(GS_TABBABLE_SELECTOR)); } catch { nodes = []; }
  }
  for (const el of nodes) if (!found.includes(el)) found.push(el);
  return found.filter((el) => {
    if (!isElementVisible(el)) return false;
    const tag = String(el.tagName || '').toUpperCase();
    if (tag === 'INPUT' && String(el.getAttribute?.('type') || el.type || '').toLowerCase() === 'hidden') return false;
    const ti = parseTabIndex(el);
    if (ti !== null && ti < 0) return false;
    return true;
  });
}

export function activeElementOf(doc) {
  return doc?.activeElement || null;
}

// Tab / Shift+Tab stays inside root. Prevents the default only when focus wraps or is pulled back in.
export function trapTabKey(event, root, doc = null) {
  if (!event || event.key !== 'Tab' || !root) return false;
  const items = tabbableElements(root);
  const ownerDoc = doc || root.ownerDocument || null;
  const active = activeElementOf(ownerDoc) || root;
  if (!items.length) {
    event.preventDefault?.();
    if (typeof root.focus === 'function') root.focus();
    return true;
  }
  const idx = items.indexOf(active);
  if (idx === -1) {
    event.preventDefault?.();
    const target = event.shiftKey ? items[items.length - 1] : items[0];
    target.focus?.();
    return true;
  }
  if (!event.shiftKey && idx === items.length - 1) {
    event.preventDefault?.();
    items[0].focus?.();
    return true;
  }
  if (event.shiftKey && idx === 0) {
    event.preventDefault?.();
    items[items.length - 1].focus?.();
    return true;
  }
  return false;
}

// ------------------------------------------------------------------ modal dialog helpers
const modalOpeners = new WeakMap();

export function rememberFocus(dialog, opener) {
  if (dialog && opener) modalOpeners.set(dialog, opener);
  return opener || null;
}

export function restoreFocus(dialog, fallback = null) {
  const opener = dialog ? modalOpeners.get(dialog) : null;
  const candidates = [opener, fallback];
  for (const el of candidates) {
    if (!el || el.isConnected === false) continue;
    if (!isElementVisible(el)) continue;
    if (typeof el.focus === 'function') {
      el.focus();
      if (dialog) modalOpeners.delete(dialog);
      return true;
    }
  }
  if (dialog) modalOpeners.delete(dialog);
  return false;
}

export function setInert(el, on) {
  if (!el || typeof el.setAttribute !== 'function') return false;
  const PREV = 'data-a11y-prev-aria-hidden';
  if (on) {
    if (el.getAttribute(PREV) == null) el.setAttribute(PREV, el.getAttribute('aria-hidden') ?? '');
    el.setAttribute('inert', '');
    if ('inert' in el) { try { el.inert = true; } catch { /* read-only */ } }
    el.setAttribute('aria-hidden', 'true');
  } else {
    el.removeAttribute?.('inert');
    if ('inert' in el) { try { el.inert = false; } catch { /* read-only */ } }
    const prev = el.getAttribute(PREV);
    if (prev !== null && prev !== undefined) {
      if (prev === '') el.removeAttribute?.('aria-hidden'); else el.setAttribute('aria-hidden', prev);
      el.removeAttribute?.(PREV);
    }
  }
  return true;
}

export function setBackgroundInert(backgroundEls, on) {
  const list = Array.isArray(backgroundEls) ? backgroundEls : [backgroundEls];
  let n = 0;
  for (const el of list) if (el && setInert(el, on)) n++;
  return n;
}

export function modalBackground(doc = globalThis.document) {
  const out = [];
  for (const id of ['gsStart', 'gsGame']) {
    const el = doc?.getElementById?.(id) || null;
    if (el) out.push(el);
  }
  return out;
}

function insideHidden(el) {
  let p = el;
  while (p) {
    if (p.hidden === true || p.classList?.contains?.('hidden')) return true;
    if (p.getAttribute?.('aria-hidden') === 'true') return true;
    if (p.hasAttribute?.('inert') || (p.getAttribute?.('inert') !== null && p.getAttribute?.('inert') !== undefined)) return true;
    p = p.parentElement || p.parentNode || null;
    if (p && p.nodeType === 9) break;
  }
  return false;
}

// Hidden containers must not keep focusable tab stops. Elements that become visible again get
// their original tabindex back (saved in data-a11y-tabindex).
export function syncHiddenFocus(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return { hidden: 0, pruned: 0, restored: 0 };
  let pruned = 0, restored = 0, hidden = 0;
  let stored = [];
  try { stored = Array.from(root.querySelectorAll('[data-a11y-tabindex]')); } catch { stored = []; }
  for (const el of stored) {
    if (!insideHidden(el)) {
      const prev = el.getAttribute('data-a11y-tabindex');
      if (prev === '' || prev === null || prev === undefined) el.removeAttribute?.('tabindex');
      else el.setAttribute('tabindex', prev);
      el.removeAttribute?.('data-a11y-tabindex');
      restored++;
    }
  }
  let boxes = [];
  try { boxes = Array.from(root.querySelectorAll('.hidden, [hidden], [aria-hidden="true"]')); } catch { boxes = []; }
  for (const box of boxes) {
    if (!insideHidden(box)) continue;
    hidden++;
    const targets = [];
    if (typeof box.matches === 'function') {
      try { if (box.matches(GS_TABBABLE_SELECTOR)) targets.push(box); } catch { /* ignore */ }
    }
    if (typeof box.querySelectorAll === 'function') {
      let inner = [];
      try { inner = Array.from(box.querySelectorAll(GS_TABBABLE_SELECTOR)); } catch { inner = []; }
      for (const el of inner) if (!targets.includes(el)) targets.push(el);
    }
    for (const el of targets) {
      if (el.getAttribute?.('data-a11y-tabindex') != null) continue;
      el.setAttribute('data-a11y-tabindex', el.getAttribute('tabindex') ?? '');
      el.setAttribute('tabindex', '-1');
      pruned++;
    }
  }
  return { hidden, pruned, restored };
}

// Escape closes the topmost dialog and returns focus to its opener. The event modal is not
// dismissible: the player must choose an option. Returns 'close', 'ignore' or null.
export function escapePolicy(event, state = {}) {
  if (!event || (event.key !== 'Escape' && event.code !== 'Escape')) return null;
  if (!state.modalOpen) return null;
  if (state.dismissible === false || state.kind === 'event') return 'ignore';
  return 'close';
}

// Adds dialog semantics to the modal body, makes the background inert, remembers the opener
// and moves focus inside the dialog. Call after the modal container is visible.
export function setupDialog(dialog, opts = {}) {
  if (!dialog || typeof dialog.setAttribute !== 'function') return null;
  const doc = dialog.ownerDocument || opts.document || null;
  const opener = opts.opener !== undefined ? opts.opener : activeElementOf(doc);
  rememberFocus(dialog, opener);
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('data-a11y-dialog', 'true');
  if (typeof dialog.setAttribute === 'function' && !dialog.hasAttribute?.('tabindex')) dialog.setAttribute('tabindex', '-1');
  if (opts.kind) dialog.setAttribute('data-modal-kind', String(opts.kind));
  if (opts.label) dialog.setAttribute('aria-label', String(opts.label));
  else if (opts.labelledBy) dialog.setAttribute('aria-labelledby', String(opts.labelledBy));
  else if (!dialog.getAttribute?.('aria-label') && !dialog.getAttribute?.('aria-labelledby')) {
    let heading = null;
    try { heading = typeof dialog.querySelector === 'function' ? dialog.querySelector('h3, h2, h1') : null; } catch { heading = null; }
    if (heading) {
      if (!heading.id) heading.id = 'gsModalTitle';
      dialog.setAttribute('aria-labelledby', heading.id);
    }
  }
  if (Array.isArray(opts.background)) setBackgroundInert(opts.background, true);
  if (doc) syncHiddenFocus(doc.body || doc.documentElement || doc);
  let preferred = null;
  if (typeof opts.initialFocus === 'string') {
    try { preferred = typeof dialog.querySelector === 'function' ? dialog.querySelector(opts.initialFocus) : null; } catch { preferred = null; }
  } else if (opts.initialFocus) preferred = opts.initialFocus;
  if (preferred && !isElementVisible(preferred)) preferred = null;
  const focusables = tabbableElements(dialog);
  const target = preferred || focusables[0] || dialog;
  if (typeof target.focus === 'function') target.focus();
  return opener || null;
}

// Restores background inertness, removes dialog attributes and returns focus to the opener.
// Call before the modal markup is removed, or with the same dialog element.
export function teardownDialog(dialog, opts = {}) {
  if (!dialog) return false;
  const doc = dialog.ownerDocument || opts.document || null;
  if (Array.isArray(opts.background)) setBackgroundInert(opts.background, false);
  if (dialog.getAttribute?.('data-a11y-dialog') === 'true') {
    dialog.removeAttribute?.('role');
    dialog.removeAttribute?.('aria-modal');
    dialog.removeAttribute?.('tabindex');
    dialog.removeAttribute?.('data-a11y-dialog');
  }
  if (doc) syncHiddenFocus(doc.body || doc.documentElement || doc);
  const fallback = opts.fallback || null;
  const opener = modalOpeners.get(dialog) || null;
  // Make sure the opener is visible after the background was made non-inert.
  if (opener && opener.isConnected !== false) {
    let el = opener;
    let hidden = false;
    while (el && el.nodeType !== 9) {
      if (el.hidden === true || el.classList?.contains?.('hidden')) { hidden = true; break; }
      el = el.parentElement || el.parentNode || null;
    }
    if (!hidden && typeof opener.focus === 'function') {
      opener.focus();
      modalOpeners.delete(dialog);
      return true;
    }
  }
  return restoreFocus(dialog, fallback);
}

// ------------------------------------------------------------------ static markup helpers
// Adds accessible names to icon-only buttons (from their existing title) and optional explicit
// labels for static controls in strategy.html. Does not change visible text or layout.
export function decorateStaticControls(doc = globalThis.document, labels = {}) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return 0;
  let changed = 0;
  let buttons = [];
  try { buttons = Array.from(doc.querySelectorAll('button')); } catch { buttons = []; }
  for (const b of buttons) {
    if (b.getAttribute?.('aria-label')) continue;
    const text = String(b.textContent || '').trim();
    const title = b.getAttribute?.('title') || '';
    if (!text && title && b.setAttribute) { b.setAttribute('aria-label', title); changed++; }
  }
  // Inputs outside a <label> (for example the map search box) use their placeholder as accessible name.
  let fields = [];
  try { fields = Array.from(doc.querySelectorAll('input, select, textarea')); } catch { fields = []; }
  for (const f of fields) {
    if (f.getAttribute?.('aria-label') || f.getAttribute?.('aria-labelledby')) continue;
    let inLabel = false;
    try { inLabel = typeof f.closest === 'function' && !!f.closest('label'); } catch { inLabel = false; }
    if (inLabel) continue;
    const ph = f.getAttribute?.('placeholder') || '';
    if (ph && typeof f.setAttribute === 'function') { f.setAttribute('aria-label', ph); changed++; }
  }
  for (const [id, label] of Object.entries(labels || {})) {
    const el = doc.getElementById?.(id);
    if (el && label && el.setAttribute && el.getAttribute?.('aria-label') !== label) {
      el.setAttribute('aria-label', String(label));
      changed++;
    }
  }
  return changed;
}

export function decoratePanelRegion(container, panelName) {
  if (!container || typeof container.setAttribute !== 'function') return false;
  container.setAttribute('role', 'region');
  if (panelName) container.setAttribute('aria-label', String(panelName));
  if (container.getAttribute?.('tabindex') == null) container.setAttribute('tabindex', '-1');
  return true;
}

export function syncNavAria(navRoot) {
  if (!navRoot || typeof navRoot.querySelectorAll !== 'function') return 0;
  let active = 0;
  let buttons = [];
  try { buttons = Array.from(navRoot.querySelectorAll('[data-gs-act="panel"]')); } catch { buttons = []; }
  for (const b of buttons) {
    const on = !!b.classList?.contains?.('on');
    if (on) { b.setAttribute('aria-current', 'page'); active++; }
    else b.removeAttribute?.('aria-current');
  }
  return active;
}

// Injects a keyboard skip link before the application (no strategy.html change needed).
export function ensureSkipLink(doc = globalThis.document, label = 'Skip to the realm panel', targetId = 'gsContent') {
  if (!doc?.createElement || !doc.body) return null;
  let link = doc.getElementById?.('gsSkipLink');
  if (!link) {
    link = doc.createElement('a');
    link.id = 'gsSkipLink';
    link.className = 'skip-link';
    link.setAttribute('href', '#' + targetId);
    const first = doc.body.firstChild || null;
    if (typeof doc.body.insertBefore === 'function') doc.body.insertBefore(link, first); else doc.body.appendChild?.(link);
    if (typeof link.addEventListener === 'function') {
      link.addEventListener('click', (e) => {
        const target = doc.getElementById?.(targetId);
        if (target) {
          e.preventDefault?.();
          if (target.getAttribute?.('tabindex') == null) target.setAttribute('tabindex', '-1');
          target.focus?.();
        }
      });
    }
  }
  if (label && link.textContent !== label) link.textContent = label;
  return link;
}

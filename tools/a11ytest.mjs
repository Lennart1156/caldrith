// Caldrith 3.0.0 Grand Strategy keyboard navigation and accessibility tests (issue #7).
// Uses Node only and a small fake DOM that implements the handful of element methods the
// a11y helpers call. Run: node tools/a11ytest.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0, failed = 0;
const failures = [];
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`PASS  ${name}${detail ? ' — ' + detail : ''}`); }
  else { failed++; failures.push(name + (detail ? ': ' + detail : '')); console.log(`FAIL  ${name}${detail ? ' — ' + detail : ''}`); }
}

const a11y = await import('../src/grandstrategy/a11y.js');
const {
  GS_SHORTCUTS, GS_SHORTCUT_GROUPS, GS_SHORTCUT_HELP_TITLE, GS_TABBABLE_SELECTOR, GS_FOCUSABLE_SELECTOR,
  shortcutForEvent, nextPanelId, focusMapControls, escapePolicy, isTypingTarget, isInteractiveTarget,
  isElementVisible, tabbableElements, trapTabKey, setupDialog, teardownDialog, setInert, setBackgroundInert,
  syncHiddenFocus, decorateStaticControls, decoratePanelRegion, syncNavAria, ensureSkipLink,
} = a11y;

// ------------------------------------------------------------------ fake DOM
class FakeClassList {
  constructor() { this.set = new Set(); }
  add(...c) { for (const x of c) this.set.add(x); }
  remove(...c) { for (const x of c) this.set.delete(x); }
  contains(c) { return this.set.has(c); }
}
class FakeEl {
  constructor(tag = 'div', attrs = {}) {
    this.tagName = tag.toUpperCase(); this.nodeType = 1; this.attrs = new Map(Object.entries(attrs));
    this.classList = new FakeClassList(); this.children = []; this.parentNode = null; this.parentElement = null;
    this.style = {}; this.disabled = false; this.hidden = false; this.isConnected = true; this.ownerDocument = null;
    this._tabbables = []; this._heading = null; this._boxes = []; this._stored = []; this._buttons = [];
    this.textContent = ''; this.focused = 0;
    for (const [k, v] of Object.entries(attrs)) if (k === 'class') this.setAttribute('class', v);
  }
  setAttribute(k, v) { if (k === 'class') String(v).split(/\s+/).filter(Boolean).forEach(c => this.classList.add(c)); this.attrs.set(k, String(v)); if (k === 'disabled') this.disabled = true; if (k === 'hidden') this.hidden = true; }
  getAttribute(k) { if (k === 'class') return [...this.classList.set].join(' '); return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { if (k === 'class') return this.classList.set.size > 0; return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); if (k === 'disabled') this.disabled = false; if (k === 'hidden') this.hidden = false; }
  focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; this.focused++; }
  appendChild(c) { c.parentNode = this; c.parentElement = this; c.ownerDocument = this.ownerDocument || c.ownerDocument; this.children.push(c); return c; }
  insertBefore(c, ref) { const i = this.children.indexOf(ref); if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); c.parentNode = this; c.parentElement = this; c.ownerDocument = this.ownerDocument || c.ownerDocument; return c; }
  get firstChild() { return this.children[0] || null; }
  addEventListener() { /* click handler is not needed for these checks */ }
  querySelector(sel) {
    if (sel.includes('h3') || sel.includes('h2') || sel.includes('h1')) return this._heading || null;
    if (sel === '#gsHelpSearch') return this._helpSearch || null;
    return this._query?.[sel] || null;
  }
  querySelectorAll(sel) {
    if (sel === GS_TABBABLE_SELECTOR || sel.includes('a[href]')) return this._tabbables.slice();
    if (sel === '[data-a11y-tabindex]') return this._stored.slice();
    if (sel.includes('.hidden') || sel.includes('[hidden]')) return this._boxes.slice();
    if (sel === 'button') return this._buttons.slice();
    if (sel === '[data-gs-act="panel"]') return this._buttons.slice();
    return [];
  }
  matches(sel) { if (sel === GS_TABBABLE_SELECTOR || sel === GS_FOCUSABLE_SELECTOR) return this._matchesTabbable === true; return false; }
  closest() { return null; }
}
class FakeDoc {
  constructor() {
    this.activeElement = null; this.body = new FakeEl('body'); this.body.ownerDocument = this; this.created = []; this.byId = new Map();
  }
  getElementById(id) { if (this.byId.has(id)) return this.byId.get(id); return this.created.find(e => e.id === id) || null; }
  createElement(tag) { const el = new FakeEl(tag); el.ownerDocument = this; this.created.push(el); return el; }
}
function button(doc, attrs = {}, parent = null) { const b = new FakeEl('button', attrs); b.ownerDocument = doc; if (parent) parent.appendChild(b); return b; }

// ================================================================== 1. shortcut registry
console.log('\n== 1. shortcut registry and documentation ==');
check('shortcut registry has entries, groups and the help title', GS_SHORTCUTS.length >= 18 && GS_SHORTCUT_GROUPS.length >= 5 && GS_SHORTCUT_HELP_TITLE === 'Keyboard shortcuts');
check('every shortcut has id, group, keys, label, action and bindings', GS_SHORTCUTS.every(s => s.id && s.group && s.keys && s.label && s.action && Array.isArray(s.bindings) && s.bindings.length > 0));
check('every documented group is used and every shortcut group is listed', GS_SHORTCUT_GROUPS.every(g => GS_SHORTCUTS.some(s => s.group === g)) && GS_SHORTCUTS.every(s => GS_SHORTCUT_GROUPS.includes(s.group)));
const allBindings = GS_SHORTCUTS.flatMap(s => s.bindings);
const dupBindings = allBindings.filter((b, i) => allBindings.indexOf(b) !== i);
check('shortcut bindings do not conflict (direct camera keys are contextual)', dupBindings.length === 0, dupBindings.join(', '));
const actions = new Set(GS_SHORTCUTS.map(s => s.action));
check('registry documents panel switching, map-mode cycling, pause/speed, help, saves and dialog close', ['prevPanel', 'nextPanel', 'nextMapMode', 'pause', 'speed', 'help', 'saves', 'closeDialog', 'focusMapControls'].every(a => actions.has(a)));
check('new panel and map-control keys avoid all unified-renderer camera codes', GS_SHORTCUTS.filter(s => ['prevPanel', 'nextPanel', 'nextMapMode', 'focusMapControls', 'notifications', 'help', 'tutorial', 'saves'].includes(s.action)).every(s => s.bindings.every(b => !a11y.GS_CAMERA_CODES.has(b))));
check('plain S save binding is marked 2D-only and Shift+S works everywhere', GS_SHORTCUTS.find(s => s.action === 'saves').bindings.includes('Shift+KeyS') && GS_SHORTCUTS.find(s => s.action === 'saves').bindings.includes('KeyS (2D fallback only)'));

// ================================================================== 2. shortcut resolution
console.log('\n== 2. shortcut resolution ==');
const ev = (code, key = '', extra = {}) => ({ code, key, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, target: null, ...extra });
check('Space pauses or resumes and digits 1–5 set the speed', shortcutForEvent(ev('Space', ' ')) === 'pause' && [1, 2, 3, 4, 5].every(n => shortcutForEvent(ev('Digit' + n, String(n))) === 'speed') && shortcutForEvent(ev('Digit6', '6')) === null && shortcutForEvent(ev('Numpad3', '3')) === 'speed');
check('letter shortcuts map to their actions', shortcutForEvent(ev('KeyM')) === 'nextMapMode' && shortcutForEvent(ev('KeyB')) === 'borders' && shortcutForEvent(ev('KeyL')) === 'labels' && shortcutForEvent(ev('KeyF')) === 'focusCapital' && shortcutForEvent(ev('KeyC')) === 'focusMapControls' && shortcutForEvent(ev('KeyN')) === 'notifications' && shortcutForEvent(ev('KeyT')) === 'tutorial' && shortcutForEvent(ev('KeyH')) === 'help');
check('brackets switch to the previous and next panel', shortcutForEvent(ev('BracketLeft')) === 'prevPanel' && shortcutForEvent(ev('BracketRight')) === 'nextPanel' && nextPanelId(['a', 'b', 'c'], 'c', 1) === 'a' && nextPanelId(['a', 'b', 'c'], 'a', -1) === 'c' && nextPanelId(['a', 'b'], 'missing', 1) === 'a');
check('? opens help on layouts where Shift+/ is not a slash', shortcutForEvent(ev('Slash', '?', { shiftKey: true })) === 'help' && shortcutForEvent(ev('Minus', '?', { shiftKey: true })) === 'help');
check('Shift+S opens saves in both views; plain S saves only in the 2D fallback', shortcutForEvent(ev('KeyS', 'S', { shiftKey: true }), { unified: true }) === 'saves' && shortcutForEvent(ev('KeyS', 'S', { shiftKey: true }), { unified: false }) === 'saves' && shortcutForEvent(ev('KeyS', 's'), { unified: false }) === 'saves' && shortcutForEvent(ev('KeyS', 's'), { unified: true }) === null);
check('unified renderer keeps its camera keys', ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyV', 'ArrowUp', 'Equal', 'Minus'].every(code => shortcutForEvent(ev(code), { unified: true }) === null));
check('2D fallback maps pan and zoom keys', shortcutForEvent(ev('KeyW'), { unified: false }) === 'pan' && shortcutForEvent(ev('ArrowLeft'), { unified: false }) === 'pan' && shortcutForEvent(ev('Equal', '+'), { unified: false }) === 'zoomIn' && shortcutForEvent(ev('Minus', '-'), { unified: false }) === 'zoomOut');
check('typing in inputs, selects and textareas never triggers shortcuts', shortcutForEvent(ev('KeyM'), { typing: true }) === null && shortcutForEvent(ev('Digit2'), { typing: true }) === null && isTypingTarget({ tagName: 'INPUT' }) && isTypingTarget({ tagName: 'SELECT' }) && isTypingTarget({ tagName: 'TEXTAREA' }) && !isTypingTarget({ tagName: 'BUTTON' }) && !isTypingTarget({ tagName: 'DIV' }));
check('Space and Enter on a focused control are left to native activation', shortcutForEvent(ev('Space', ' '), { interactiveTarget: true }) === null && shortcutForEvent(ev('Enter', 'Enter'), { interactiveTarget: true }) === null && isInteractiveTarget({ tagName: 'BUTTON' }) && isInteractiveTarget({ tagName: 'A' }) && !isInteractiveTarget({ tagName: 'DIV' }));
check('open modals block shortcuts and Ctrl/Alt/Meta combinations are ignored', shortcutForEvent(ev('KeyM'), { modalOpen: true }) === null && shortcutForEvent(ev('KeyS', 's', { ctrlKey: true })) === null && shortcutForEvent(ev('KeyM', 'm', { altKey: true })) === null && shortcutForEvent(ev('KeyM', 'm', { metaKey: true })) === null);
{
  const doc = new FakeDoc(); const sel = new FakeEl('select'); doc.byId.set('gsMapMode', sel); sel.focus = () => { doc.activeElement = sel; sel.focused++; };
  const got = focusMapControls(doc);
  check('C focuses the map-mode select', got === sel && doc.activeElement === sel && sel.focused === 1);
}

// ================================================================== 3. focus trap
console.log('\n== 3. focus trap, visibility and hidden content ==');
{
  const doc = new FakeDoc(); const dialog = new FakeEl('div'); dialog.ownerDocument = doc;
  const b1 = button(doc, { id: 'b1' }), b2 = button(doc, { id: 'b2' }), b3 = button(doc, { id: 'b3' }), hidden = button(doc, { id: 'bh' });
  hidden.classList.add('hidden');
  dialog._tabbables = [b1, b2, b3, hidden];
  const tabbables = tabbableElements(dialog);
  const disabled = button(doc); disabled.disabled = true;
  const probe = new FakeEl('div'); probe._tabbables = [disabled, b1];
  check('hidden and disabled controls are not tabbable', tabbables.length === 3 && !tabbables.includes(hidden) && !tabbableElements(probe).includes(disabled) && tabbableElements(probe).includes(b1));
  doc.activeElement = b3;
  const t1 = { key: 'Tab', shiftKey: false, prevented: false, preventDefault() { this.prevented = true; } };
  const wrapped = trapTabKey(t1, dialog, doc);
  check('Tab on the last control wraps to the first control', wrapped === true && t1.prevented && doc.activeElement === b1);
  doc.activeElement = b1;
  const t2 = { key: 'Tab', shiftKey: true, prevented: false, preventDefault() { this.prevented = true; } };
  const wrappedBack = trapTabKey(t2, dialog, doc);
  check('Shift+Tab on the first control wraps to the last control', wrappedBack === true && t2.prevented && doc.activeElement === b3);
  doc.activeElement = b2;
  const t3 = { key: 'Tab', shiftKey: false, prevented: false, preventDefault() { this.prevented = true; } };
  const mid = trapTabKey(t3, dialog, doc);
  check('Tab in the middle keeps the browser default order', mid === false && !t3.prevented && doc.activeElement === b2);
  const outside = button(doc); doc.activeElement = outside;
  const t4 = { key: 'Tab', shiftKey: false, prevented: false, preventDefault() { this.prevented = true; } };
  check('focus outside the dialog is pulled back to the first control', trapTabKey(t4, dialog, doc) === true && t4.prevented && doc.activeElement === b1);
  const empty = new FakeEl('div'); empty.ownerDocument = doc; empty._tabbables = []; empty.focus = () => { doc.activeElement = empty; };
  const t5 = { key: 'Tab', shiftKey: false, prevented: false, preventDefault() { this.prevented = true; } };
  check('a dialog without controls keeps focus on the dialog itself', trapTabKey(t5, empty, doc) === true && t5.prevented && doc.activeElement === empty);
  check('non-Tab keys are not handled by the trap', trapTabKey({ key: 'Enter' }, dialog, doc) === false);
  const visWrap = new FakeEl('div'); const visChild = button(doc); visWrap.appendChild(visChild);
  const visNormal = isElementVisible(visChild);
  visWrap.setAttribute('aria-hidden', 'true'); const visAriaHidden = isElementVisible(visChild);
  visWrap.removeAttribute('aria-hidden'); visWrap.setAttribute('inert', ''); const visInert = isElementVisible(visChild);
  visWrap.removeAttribute('inert'); const visRestored = isElementVisible(visChild);
  check('visibility check rejects aria-hidden and inert ancestors and accepts visible controls', visNormal && !visAriaHidden && !visInert && visRestored);
  check('tabbable selector includes links, buttons, fields and custom tabindex', GS_TABBABLE_SELECTOR.includes('button:not([disabled])') && GS_TABBABLE_SELECTOR.includes('select:not([disabled])') && GS_TABBABLE_SELECTOR.includes('[tabindex]:not([tabindex="-1"])'));
}
{
  // Hidden container tab-stop pruning and restore
  const root = new FakeEl('div');
  const box = new FakeEl('div'); box.classList.add('hidden'); box.appendChild(new FakeEl('button'));
  const btn = box.children[0];
  root._boxes = [box]; root._stored = [btn];
  box.querySelectorAll = (sel) => (sel === GS_TABBABLE_SELECTOR ? [btn] : []);
  const r1 = syncHiddenFocus(root);
  check('syncHiddenFocus removes tab stops inside hidden containers', r1.hidden === 1 && r1.pruned === 1 && btn.getAttribute('tabindex') === '-1' && btn.getAttribute('data-a11y-tabindex') === '');
  root.querySelectorAll = (sel) => (sel === '[data-a11y-tabindex]' ? [btn] : sel.includes('.hidden') ? [] : []);
  box.classList.remove('hidden'); root._boxes = [];
  const r2 = syncHiddenFocus(root);
  check('syncHiddenFocus restores the original tabindex when content becomes visible again', r2.restored === 1 && btn.getAttribute('tabindex') === null && btn.getAttribute('data-a11y-tabindex') === null);
}

// ================================================================== 4. Escape and modal policy
console.log('\n== 4. Escape policy and modal dialog setup ==');
check('Escape closes ordinary dialogs including confirmation dialogs', escapePolicy({ key: 'Escape' }, { modalOpen: true, kind: 'saves' }) === 'close' && escapePolicy({ key: 'Escape', code: 'Escape' }, { modalOpen: true, kind: 'confirm' }) === 'close' && escapePolicy({ key: 'Escape' }, { modalOpen: true, kind: 'help' }) === 'close');
check('Escape is ignored for the event modal and non-dismissible dialogs', escapePolicy({ key: 'Escape' }, { modalOpen: true, kind: 'event' }) === 'ignore' && escapePolicy({ key: 'Escape' }, { modalOpen: true, kind: 'saves', dismissible: false }) === 'ignore');
check('Escape with no open modal and other keys return null', escapePolicy({ key: 'Escape' }, { modalOpen: false }) === null && escapePolicy({ key: 'a' }, { modalOpen: true, kind: 'saves' }) === null);
{
  const doc = new FakeDoc();
  const opener = button(doc, { id: 'opener' }); doc.activeElement = opener;
  const bg1 = new FakeEl('div'); bg1.ownerDocument = doc; bg1.setAttribute('aria-hidden', 'false');
  const bg2 = new FakeEl('div'); bg2.ownerDocument = doc;
  const dialog = new FakeEl('div'); dialog.ownerDocument = doc;
  const heading = new FakeEl('h3'); heading.ownerDocument = doc; dialog._heading = heading;
  const b1 = button(doc), b2 = button(doc); dialog._tabbables = [b1, b2];
  const ret = setupDialog(dialog, { kind: 'saves', background: [bg1, bg2] });
  check('setupDialog sets dialog role, aria-modal, labelled heading and tabindex', dialog.getAttribute('role') === 'dialog' && dialog.getAttribute('aria-modal') === 'true' && dialog.getAttribute('aria-labelledby') === 'gsModalTitle' && heading.id === 'gsModalTitle' && dialog.getAttribute('tabindex') === '-1');
  check('setupDialog remembers the opener and moves focus to the first control', ret === opener && doc.activeElement === b1);
  check('setupDialog makes the background inert and hides it from assistive technology', bg1.hasAttribute('inert') && bg1.getAttribute('aria-hidden') === 'true' && bg2.hasAttribute('inert') && bg2.getAttribute('aria-hidden') === 'true');
  const torn = teardownDialog(dialog, { background: [bg1, bg2] });
  check('teardownDialog restores focus to the opener and removes dialog semantics', torn === true && doc.activeElement === opener && dialog.getAttribute('role') === null && dialog.getAttribute('aria-modal') === null && dialog.getAttribute('data-a11y-dialog') === null);
  check('teardownDialog restores the original background aria-hidden values and removes inert', !bg1.hasAttribute('inert') && bg1.getAttribute('aria-hidden') === 'false' && !bg2.hasAttribute('inert') && bg2.getAttribute('aria-hidden') === null);
  // Initial focus override
  const dialog2 = new FakeEl('div'); dialog2.ownerDocument = doc; dialog2._heading = new FakeEl('h3'); dialog2._heading.ownerDocument = doc;
  const c1 = button(doc), c2 = button(doc); dialog2._tabbables = [c1, c2];
  doc.activeElement = opener;
  setupDialog(dialog2, { kind: 'help', initialFocus: c2 });
  check('setupDialog honours an explicit initial focus target', doc.activeElement === c2);
  // Disconnected opener falls back
  opener.isConnected = false; const fallback = button(doc); doc.activeElement = c1;
  const torn2 = teardownDialog(dialog2, { fallback });
  check('teardownDialog falls back when the original opener is gone', torn2 === true && doc.activeElement === fallback);
  opener.isConnected = true; doc.activeElement = fallback;
}
{
  const el = new FakeEl('div'); el.setAttribute('aria-hidden', 'false');
  setInert(el, true);
  const inertOn = el.hasAttribute('inert') && el.getAttribute('aria-hidden') === 'true';
  setInert(el, false);
  check('setInert saves and restores the previous aria-hidden value', inertOn && !el.hasAttribute('inert') && el.getAttribute('aria-hidden') === 'false');
  const bgs = [new FakeEl('div'), new FakeEl('div')];
  check('setBackgroundInert applies to every background container', setBackgroundInert(bgs, true) === 2 && bgs.every(b => b.hasAttribute('inert')) && setBackgroundInert(bgs, false) === 2 && bgs.every(b => !b.hasAttribute('inert')));
}

// ================================================================== 5. rendered markup and help
console.log('\n== 5. rendered panels, labels and help ==');
const { renderHelp, renderNav, renderSavesModal, renderSettingsModal, renderPanel, UI_KEYS, PANELS } = await import('../src/grandstrategy/ui_panels.js');
const { setLang, t } = await import('../src/i18n.js');
setLang('en');
const helpHtml = renderHelp({}, '');
check('help modal has a labelled heading, labelled search box and shortcut reference block', helpHtml.includes('id="gsModalTitle"') && helpHtml.includes('aria-label="Search topics"') && helpHtml.includes('id="gsShortcuts"') && helpHtml.includes('Keyboard shortcuts'));
const missingKeys = GS_SHORTCUTS.filter(s => !helpHtml.includes(`<kbd>${s.keys.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</kbd>`));
const missingLabels = GS_SHORTCUTS.filter(s => !helpHtml.includes(t(s.label)));
const rowCount = (helpHtml.match(/class="a11y-shortcut-row"/g) || []).length;
check('help modal lists every documented shortcut with its keys and label', missingKeys.length === 0 && missingLabels.length === 0 && rowCount === GS_SHORTCUTS.length && GS_SHORTCUT_GROUPS.every(g => helpHtml.includes(t(g))), `rows=${rowCount}/${GS_SHORTCUTS.length} missingKeys=${missingKeys.map(s => s.id).join(',')} missingLabels=${missingLabels.map(s => s.id).join(',')}`);
check('help modal still renders every encyclopedia topic and keeps the search filter', renderHelp({}, 'zzzz-no-topic').includes('No topics found.') && helpHtml.includes('One Living World Map') && helpHtml.includes('Time Controls'));
check('UI_KEYS exposes every new shortcut label and group for translation checks', [GS_SHORTCUT_HELP_TITLE, ...GS_SHORTCUT_GROUPS, ...GS_SHORTCUTS.map(s => s.label)].every(k => UI_KEYS.extra.includes(k)));
{
  const nav = renderNav({ ui: { panel: 'economy' } });
  const current = nav.match(/aria-current="page"/g) || [];
  const ecoIndex = nav.indexOf('data-panel="economy"');
  const curIndex = nav.indexOf('aria-current="page"');
  check('navigation buttons are keyboard buttons and only the active panel has aria-current', (nav.match(/<button type="button"/g) || []).length === PANELS.length && current.length === 1 && nav.indexOf('aria-current="page"') > ecoIndex && nav.indexOf('class="nav-btn on"') > -1);
  const navAfter = nav.slice(0, ecoIndex);
  check('inactive navigation buttons do not carry aria-current', !navAfter.includes('aria-current'));
}
{
  const saves = renderSavesModal({ ui: { saves: [] } });
  const settings = renderSettingsModal({ ui: { settings: {} }, langs: [{ id: 'en', name: 'English' }] });
  check('save and settings modals have the shared dialog heading id', saves.includes('id="gsModalTitle"') && settings.includes('id="gsModalTitle"'));
  check('settings modal points to the complete shortcut list', settings.includes('full list of keyboard shortcuts') && settings.includes('Shift') === false);
  check('ui_panels still exports renderPanel and PANELS for the UI wiring', typeof renderPanel === 'function' && Array.isArray(PANELS) && PANELS.length >= 25);
}
{
  const src = fs.readFileSync(path.join(ROOT, 'src/grandstrategy/ui_panels.js'), 'utf8');
  const eventBlock = src.slice(src.indexOf('export function renderEventModal'), src.indexOf('export function renderStartScreen'));
  const notifBlock = src.slice(src.indexOf('export function renderNotifications'));
  const topbarBlock = src.slice(src.indexOf('export function renderTopbar'), src.indexOf('export function renderNav'));
  check('event modal uses the shared heading id and a labelled choice group', eventBlock.includes('id="gsModalTitle"') && eventBlock.includes('role="group" aria-labelledby="gsModalTitle"') && eventBlock.includes('type="button" class="gs-choice"'));
  check('topbar buttons have aria-pressed/aria-label state and notifications modal has a heading id', topbarBlock.includes('aria-pressed=') && topbarBlock.includes('aria-label=') && notifBlock.includes('id="gsModalTitle"'));
  check('navigation renderer never renders tabindex -1 on panel buttons', !src.slice(src.indexOf('export function renderNav'), src.indexOf('export function renderLegend')).includes('tabindex="-1"'));
}

// ================================================================== 6. static controls and skip link
console.log('\n== 6. static control decoration and skip link ==');
{
  const doc = new FakeDoc();
  const iconBtn = new FakeEl('button', { title: 'Zoom in (+)' }); iconBtn.ownerDocument = doc;
  const textBtn = new FakeEl('button', { title: 'Save' }); textBtn.textContent = 'Save'; textBtn.ownerDocument = doc;
  const container = new FakeEl('div'); container._buttons = [iconBtn, textBtn];
  const zoom = new FakeEl('button'); doc.byId.set('gsZoomIn', zoom);
  const searchBox = new FakeEl('input', { placeholder: 'Search province or kingdom…' }); searchBox.ownerDocument = doc;
  doc.querySelectorAll = (sel) => (sel === 'button' ? container._buttons : sel === 'input, select, textarea' ? [searchBox] : []);
  const changed = decorateStaticControls(doc, { gsZoomIn: 'Zoom in (+)' });
  check('decorateStaticControls gives icon-only buttons and unlabelled search boxes an accessible name', changed === 3 && iconBtn.getAttribute('aria-label') === 'Zoom in (+)' && textBtn.getAttribute('aria-label') === null && zoom.getAttribute('aria-label') === 'Zoom in (+)' && searchBox.getAttribute('aria-label') === 'Search province or kingdom…');
  const region = new FakeEl('div'); decoratePanelRegion(region, 'Economy');
  check('decoratePanelRegion marks the panel area as a labelled, skip-focusable region', region.getAttribute('role') === 'region' && region.getAttribute('aria-label') === 'Economy' && region.getAttribute('tabindex') === '-1');
  const nav = new FakeEl('div'); const n1 = button(doc, { class: 'nav-btn on', 'data-gs-act': 'panel' }); const n2 = button(doc, { class: 'nav-btn', 'data-gs-act': 'panel' }); nav._buttons = [n1, n2];
  const active = syncNavAria(nav);
  check('syncNavAria mirrors the active panel into aria-current', active === 1 && n1.getAttribute('aria-current') === 'page' && n2.getAttribute('aria-current') === null);
  const link = ensureSkipLink(doc, 'Skip to the realm panel', 'gsContent');
  const content = new FakeEl('div'); content.id = 'gsContent'; doc.byId.set('gsContent', content);
  check('ensureSkipLink inserts a .skip-link anchor pointing to the panel region', !!link && link.className === 'skip-link' && link.getAttribute('href') === '#gsContent' && link.textContent === 'Skip to the realm panel' && doc.body.children.includes(link) && ensureSkipLink(doc, 'Skip to the realm panel') === link);
}

// ================================================================== 7. CSS focus system
console.log('\n== 7. stylesheet focus-visible system ==');
{
  const css = fs.readFileSync(path.join(ROOT, 'strategy.css'), 'utf8');
  check('stylesheet defines :focus-visible rules and keeps focus visible', css.includes(':focus-visible') && !/:focus-visible[^{}]*\{[^{}]*outline\s*:\s*(none|0)\b/.test(css));
  check('interactive controls get a strong focus ring with the brass highlight', css.includes('.gs-btn:focus-visible') && css.includes('.nav-btn:focus-visible') && css.includes('.chip:focus-visible') && css.includes('outline: 2px solid var(--brass-hi) !important'));
  check('modal controls get a dark-on-parchment focus ring', css.includes('.gs-modal-body button:focus-visible') && css.includes('outline: 2px solid #4a3616 !important'));
  check('inputs, selects and the map region have visible focus styles', css.includes('.gs-select:focus-visible') && css.includes('.gs-input:focus-visible') && css.includes('#gsContent:focus-visible'));
  check('skip link, sr-only helper, inert styles and shortcut layout are present', css.includes('.skip-link') && css.includes('.sr-only') && css.includes('[inert]') && css.includes('.a11y-shortcut-list') && css.includes('.a11y-shortcut-row kbd'));
  check('dialog role and tabindex focus do not draw a double ring on the container', css.includes('.gs-modal-body[role="dialog"]:focus'));
}

// ================================================================== summary
console.log('\n========================================');
console.log(`Accessibility tests: ${passed} passed, ${failed} failed`);
if (failures.length) { console.log('Failures:'); for (const f of failures) console.log(' - ' + f); }
console.log('A11Y_TEST_RESULT', failed ? 'FAIL' : 'PASS');
process.exit(failed ? 1 : 0);

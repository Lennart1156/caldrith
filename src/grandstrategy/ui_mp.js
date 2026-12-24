// Grand Strategy 3.0.0 shared campaigns: lobby, re-host, status bar and start-screen entry.
// Pure HTML builders; src/grandstrategy/ui.js owns the session lifecycle and event handlers.
import { t } from '../i18n.js';
import { esc } from './ui_panels.js';
import { GS_COUNTRIES } from './data_countries.js';
import { GS_SCENARIOS } from './data_world.js';

const ERROR_KEYS = {
  host_exists: 'A room with this code already exists. Choose another code.',
  room_started: 'This shared campaign has already started.',
  match_started: 'This shared campaign has already started.',
  no_host: 'No shared room with this code was found.',
  lobby_full: 'This room is full.',
  room_full: 'This room is full.',
  duplicate_identity: 'That name is already in use in this room. Choose another name.',
  already_joined: 'You are already in this room.',
  is_host: 'You are the host of this room.',
  not_host: 'Only the host can do that.',
  not_in_lobby: 'The host has already started this campaign.',
  not_in_match: 'The shared campaign is not running.',
  not_member: 'You are not part of this shared campaign.',
  no_target: 'That guest is no longer connected.',
  bad_command: 'Invalid command.',
  bad_snapshot: 'The shared snapshot was not valid.',
  bad_day: 'The shared day update was not valid.',
  bad_check: 'The shared checksum was not valid.',
  bad_identity: 'The connection identity was not valid.',
  bad_pick: 'That realm cannot be chosen.',
  bad_result: 'The answer from the host was not valid.',
  bad_start: 'The host could not start this campaign.',
  bad_lobby: 'The lobby update was not valid.',
  not_in_room: 'You are not in a shared room.',
  room_full_or_started: 'This room is not available.',
};

export function mpErrorKey(code) {
  const raw = String(code || '');
  if (ERROR_KEYS[raw]) return ERROR_KEYS[raw];
  if (/^Unable to reach/i.test(raw) || /^Cannot open/i.test(raw)) return 'Shared campaigns need the Caldrith server (node tools/server.mjs). Start it, then open this page from the same address.';
  if (/room code/i.test(raw)) return 'Invalid room code.';
  return 'The shared campaign connection failed.';
}

export function randomRoomCode() {
  const part = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 5).padEnd(5, 'x');
  return 'crown-' + part;
}

function countryName(id) {
  const c = GS_COUNTRIES.find(x => x.id === id);
  return c ? t(c.name) : (id || '—');
}

function scenarioName(id) {
  const s = GS_SCENARIOS.find(x => x.id === id);
  return s ? t(s.name) : (id || '—');
}

function entryFields(mp, opts = {}) {
  const countries = GS_COUNTRIES.map(c => `<option value="${esc(c.id)}"${mp.hostCountry === c.id ? ' selected' : ''}>${esc(t(c.name))}</option>`).join('');
  return `
    <div class="mp-fields">
      <label class="gs-field"><span>${esc(t('Your name'))}</span><input id="mpName" class="gs-input" type="text" maxlength="24" autocomplete="off" value="${esc(mp.name || '')}"></label>
      <label class="gs-field"><span>${esc(t('Room code'))}</span><input id="mpRoom" class="gs-input" type="text" maxlength="24" autocomplete="off" value="${esc(mp.room || '')}"></label>
      ${opts.hideRealm ? '' : `<label class="gs-field"><span>${esc(t('Your realm'))}</span><select id="mpRealm" class="gs-select">${countries}</select></label>`}
    </div>`;
}

function errorHtml(mp) {
  return mp.error ? `<div class="gs-note warn mp-error" role="alert">${esc(t(mp.error))}</div>` : '';
}

function entryView(mp) {
  const sc = scenarioName(mp.config?.scenarioId || 'fractured_kingdoms');
  const seed = mp.config?.seed ?? 1066;
  return `<div class="gs-modal-body mp-modal">
    <div class="gs-row"><h3 id="gsModalTitle">${esc(t('Shared campaign'))}</h3><button type="button" class="gs-btn tiny" data-gs-act="modal-close">${esc(t('Close'))}</button></div>
    <p class="small">${esc(t('Host a shared campaign or join friends in the same living world. The host runs the simulation; every guest rules their own realm.'))}</p>
    ${errorHtml(mp)}
    ${entryFields(mp)}
    <div class="gs-actions wrap mp-actions">
      <button type="button" class="gs-btn primary" data-gs-act="mp-create">${esc(t('Host campaign'))}</button>
      <button type="button" class="gs-btn" data-gs-act="mp-join">${esc(t('Join campaign'))}</button>
    </div>
    <div class="gs-note small">${esc(t('Campaign: {scenario} · seed {seed}', { scenario: sc, seed }))}</div>
    <div class="gs-note small">${esc(t('Only the host advances time. Guests control their own realm.'))}</div>
    <div class="gs-note small">${esc(t('Sharing works through the local Caldrith server. Start it with: node tools/server.mjs'))}</div>
  </div>`;
}

function rehostView(mp) {
  const st = mp.savedState;
  const sc = scenarioName(st?.scenarioId);
  const seats = st?.multiplayer?.seats || {};
  const count = Object.keys(seats).length;
  const hostC = mp.hostCountry || st?.playerId;
  return `<div class="gs-modal-body mp-modal">
    <div class="gs-row"><h3 id="gsModalTitle">${esc(t('Re-host this shared campaign'))}</h3><button type="button" class="gs-btn tiny" data-gs-act="modal-close">${esc(t('Close'))}</button></div>
    <p class="small">${esc(t('Host saved campaign'))}: ${esc(sc)} · ${esc(t('Saved seats'))}: ${count}</p>
    ${errorHtml(mp)}
    ${entryFields(mp, { hideRealm: true })}
    <div class="mp-seat-list">
      <div class="mp-seat-row"><span class="mp-seat-name">${esc(t('Host'))} · ${esc(t('You'))}</span><span class="mp-seat-realm">${esc(countryName(hostC))}</span></div>
      ${Object.entries(seats).filter(([cid]) => cid !== hostC).map(([cid, seat]) => `<div class="mp-seat-row"><span class="mp-seat-name">${esc(seat?.name || 'Guest')}</span><span class="mp-seat-realm">${esc(countryName(cid))}</span><em class="mp-seat-tag">${esc(t('Reserved seat'))}</em></div>`).join('')}
    </div>
    <div class="gs-note small">${esc(t('Rejoin with your old name to reclaim your seat.'))}</div>
    <div class="gs-note small">${esc(t('Everyone joins with the same room code and their own name.'))}</div>
    <div class="gs-actions wrap mp-actions">
      <button type="button" class="gs-btn primary" data-gs-act="mp-rehost-start">${esc(t('Host shared campaign'))}</button>
    </div>
  </div>`;
}

function lobbyView(mp) {
  const sess = mp.session;
  const role = sess?.role === 'client' ? 'client' : 'host';
  const room = sess?.room || mp.room;
  const hostName = sess?.name || mp.name;
  const seats = sess?.seats || {};
  const members = Array.isArray(sess?.members) ? sess.members : [];
  const myId = sess?.net?.id;
  const mySeat = sess?.localSeat;
  const connected = sess?.net?.connected !== false;
  const savedSeats = [];
  if (role === 'host') {
    for (const [cid, seat] of Object.entries(seats)) {
      if (seat.host) continue;
      const member = members.find(m => m.id === seat.peerId);
      if (!member || member.connected === false) savedSeats.push({ cid, seat });
    }
  }
  const freeRealms = role === 'client'
    ? GS_COUNTRIES.filter(c => !seats[c.id] || seats[c.id].peerId === myId)
    : [];
  const row = (name, cid, tags, cls = '') => `<div class="mp-seat-row ${cls}"><span class="mp-seat-name">${esc(name)}</span><span class="mp-seat-realm">${cid ? esc(countryName(cid)) : esc(t('Open seat'))}</span><span class="mp-seat-tags">${tags}</span></div>`;
  return `<div class="gs-modal-body mp-modal">
    <div class="gs-row"><h3 id="gsModalTitle">${esc(t('Shared campaign'))}</h3><button type="button" class="gs-btn tiny" data-gs-act="modal-close">${esc(t('Close'))}</button></div>
    <div class="mp-room-line"><span class="mp-k">${esc(t('Room'))}</span><b class="mp-room-code">${esc(room)}</b><span class="mp-role">${esc(t(role === 'host' ? 'Host' : 'Guest'))}</span><span class="mp-conn ${connected ? 'on' : 'off'}">${esc(connected ? t('Connected') : t('Connecting…'))}</span></div>
    ${!connected ? `<div class="gs-note warn">${esc(t('Connecting…'))}</div>` : ''}
    ${errorHtml(mp)}
    <div class="mp-section-title">${esc(t('Realms'))}</div>
    <div class="mp-seat-list">
      ${role === 'host' ? row(`${hostName} (${t('You')})`, mp.hostCountry || sess.hostCountry, `<em class="mp-tag host">${esc(t('Host'))}</em>`, 'me') : ''}
      ${role === 'host' ? members.filter(m => m.id !== myId && m.connected !== false).map(m => row(m.name || 'Guest', m.seat, `<em class="mp-tag">${esc(t('Guest'))}</em>`)).join('') : ''}
      ${role === 'host' ? savedSeats.map(({ cid, seat }) => row(seat.name || 'Guest', cid, `<em class="mp-tag reserved">${esc(t('Reserved seat'))}</em>`, 'reserved')).join('') : ''}
      ${role === 'client' ? members.map(m => row(m.name || (m.id === myId ? mp.name : 'Guest'), m.seat, `${m.id === myId ? `<em class="mp-tag me">${esc(t('You'))}</em>` : ''}${m.seat === mp.hostCountry ? `<em class="mp-tag host">${esc(t('Host'))}</em>` : ''}${m.connected === false ? `<em class="mp-tag reserved">${esc(t('Reserved seat'))}</em>` : ''}`, m.id === myId ? 'me' : '')).join('') : ''}
    </div>
    ${role === 'host' && !savedSeats.length && members.length <= 1 ? `<div class="gs-note small">${esc(t('No guests yet. Share the room code so friends can join.'))}</div>` : ''}
    ${role === 'host' && savedSeats.length ? `<div class="gs-note small">${esc(t('Rejoin with your old name to reclaim your seat.'))}</div>` : ''}
    ${role === 'client' ? `
      <div class="mp-section-title">${esc(t('Claim a realm'))}</div>
      <div class="mp-realm-grid">${freeRealms.map(c => `<button type="button" class="mp-realm-btn ${mySeat === c.id ? 'on' : ''}" data-gs-act="mp-claim" data-id="${esc(c.id)}">${esc(t(c.name))}${mySeat === c.id ? ' ✓' : ''}</button>`).join('') || `<span class="muted small">${esc(t('No free realm.'))}</span>`}</div>
      <div class="gs-note small">${esc(t('Waiting for the host to start the shared campaign…'))}</div>` : ''}
    <div class="gs-actions wrap mp-actions">
      ${role === 'host' ? `<button type="button" class="gs-btn primary" data-gs-act="mp-start"${connected ? '' : ' disabled'}>${esc(t('Start shared campaign'))}</button>` : ''}
      <button type="button" class="gs-btn" data-gs-act="mp-leave">${esc(t('Leave room'))}</button>
    </div>
    ${role === 'host' ? `<div class="gs-note small">${esc(t('Everyone ready. Start the shared campaign when all guests have claimed a realm.'))}</div>` : ''}
    <div class="gs-note small">${esc(t('Everyone joins with the same room code and their own name.'))}</div>
  </div>`;
}

function connectingView(mp) {
  return `<div class="gs-modal-body mp-modal">
    <div class="gs-row"><h3 id="gsModalTitle">${esc(t('Shared campaign'))}</h3><button type="button" class="gs-btn tiny" data-gs-act="modal-close">${esc(t('Close'))}</button></div>
    <p class="small">${esc(mp.role === 'host' ? t('Hosting') : t('Joining'))}: <b>${esc(mp.room || '')}</b></p>
    <div class="gs-note">${esc(t('Connecting…'))}</div>
    ${errorHtml(mp)}
    <div class="gs-actions wrap mp-actions"><button type="button" class="gs-btn" data-gs-act="mp-leave">${esc(t('Leave room'))}</button></div>
  </div>`;
}

function endedView(mp) {
  const hostLeft = mp.endReason === 'host_left' || /host left/i.test(String(mp.endReason || ''));
  return `<div class="gs-modal-body mp-modal">
    <h3 id="gsModalTitle">${esc(t('Shared campaign ended.'))}</h3>
    <p>${esc(hostLeft ? t('Host left the shared campaign. Save your copy to re-host it later.') : t('Connection to the host was lost.'))}</p>
    <div class="gs-actions wrap mp-actions">
      <button type="button" class="gs-btn primary" data-gs-act="save-modal">${esc(t('Saves'))}</button>
      <button type="button" class="gs-btn" data-gs-act="mp-menu">${esc(t('Back to main menu'))}</button>
    </div>
  </div>`;
}

function waitingView() {
  return `<div class="gs-modal-body mp-modal">
    <h3 id="gsModalTitle">${esc(t('Shared campaign'))}</h3>
    <div class="gs-note">${esc(t('Starting shared campaign…'))}</div>
  </div>`;
}

export function renderMPModal(mp, ui) {
  if (!mp) return entryView({ name: ui?.mpForm?.name || 'Host', room: ui?.mpForm?.room || randomRoomCode(), hostCountry: ui?.startCountry || 'iberia', config: { scenarioId: ui?.startScenario, seed: ui?.startSeed } });
  if (mp.phase === 'rehost') return rehostView(mp);
  if (mp.phase === 'connecting') return connectingView(mp);
  if (mp.phase === 'starting') return waitingView();
  if (mp.phase === 'ended') return endedView(mp);
  if (mp.phase === 'lobby' && mp.session) return lobbyView(mp);
  return entryView(mp);
}

export function renderMPStartCard() {
  return `<div class="mp-start-card">
    <div class="mp-start-head"><b>${esc(t('Play with friends'))}</b><span>${esc(t('Shared campaign'))}</span></div>
    <p class="small muted">${esc(t('Host a shared campaign or join friends in the same living world. The host runs the simulation; every guest rules their own realm.'))}</p>
    <button type="button" class="gs-btn start-mp-btn" data-gs-act="mp-open">${esc(t('Open shared campaign'))}</button>
  </div>`;
}

export function renderMPBar(mp, game) {
  if (!mp || !mp.session || mp.phase !== 'in_game' || !game) return '';
  const sess = mp.session;
  const s = game.state;
  const isHost = sess.role === 'host';
  const seat = game.playerId || s.playerId;
  const country = s.countries?.[seat];
  const myName = mp.name || sess.name || 'Player';
  const players = Array.isArray(sess.members) ? sess.members.filter(m => m.connected !== false).length : 1;
  const seatCount = s.multiplayer?.seats ? Object.keys(s.multiplayer.seats).length : 1;
  let syncText;
  if (sess.ended || mp.phase === 'ended') syncText = t('Shared campaign ended.');
  else if (sess.reconnecting) syncText = t('Reconnecting…');
  else if (isHost) syncText = `${players}/${seatCount} · ${t('Synced')} · ${t('day')} ${s.dayCount}`;
  else if (sess.pending && sess.pending.size) syncText = t('Waiting for host…');
  else syncText = `${t('Synced')} · ${t('day')} ${s.dayCount}`;
  return `<div class="mp-bar-inner">
    <span class="mp-bar-pill">${esc(t('Shared campaign'))}</span>
    <span class="mp-bar-item">${esc(t('Room'))}: <b>${esc(sess.room || mp.room || '')}</b></span>
    <span class="mp-bar-item">${esc(t('You'))}: <b>${esc(myName)}${country ? ' — ' + esc(t(country.name)) : ''}</b></span>
    <span class="mp-bar-item mp-bar-role">${esc(t(isHost ? 'Host' : 'Guest'))}</span>
    <span class="mp-bar-item mp-bar-sync" aria-live="polite">${esc(syncText)}</span>
    <span class="mp-bar-hint">${esc(t(isHost ? 'The host controls time.' : 'Only the host controls time.'))}</span>
    <span class="mp-bar-actions">
      <button type="button" class="mp-bar-btn" data-gs-act="mp-copy-room">${esc(t('Copy room code'))}</button>
      <button type="button" class="mp-bar-btn danger" data-gs-act="mp-leave">${esc(t('Leave room'))}</button>
    </span>
  </div>`;
}

export function renderMPSeatSummary(state) {
  const seats = state?.multiplayer?.seats || {};
  return Object.entries(seats).map(([cid, seat]) => `${esc(seat.name || 'Player')} (${esc(countryName(cid))})`).join(' · ');
}

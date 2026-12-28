// Authoritative Grand Strategy command interface. Every player action is validated here before it can change state.
import { GS_COUNTRIES } from './data_countries.js';
import { GS_TECH_BY_ID, GS_FOCUS_BY_ID, GS_GOVERNMENTS, GS_ESTATE_KEYS, GS_DOCTRINES } from './data_politics.js';
import { GS_BUILDINGS, GS_BUILDING_BY_ID, GS_RESOURCE_IDS, GS_TEMPLATE_BY_ID, GS_BUILDING_BY_ID as BLD, GS_MAP_MODES } from './data_world.js';
import {
  getCountry, getProvince, countryProvinces, addHistory, notify, clampNum, dateKey, addEstateLoyalty, haveMilitaryAccess,
  isMultiplayer, isHostSeat,
} from './state.js';
import { canPayCost, payCost, buildingCostFor, doMarketTrade, addResource, developProvince, setBudgetPriority, startNationalProject } from './economy.js';
import { changeLaw, changePolicy, reformGovernment, enactDecision, decisionAvailable, appointAdvisor, dismissAdvisor, resolveEventChoice } from './politics.js';
import {
  signTreaty, cancelTreaty, improveRelations, sendGift, declareWar as diploDeclareWar, proposePeace, respondPeaceOffer, respondTreatyOffer,
  evaluateTreaty, validatePeaceTerms, haveWar, TREATY_TYPES, TREATY_NAMES, setRival as diploSetRival, declareIndependence as diploDeclareIndependence,
  offerProvincePurchase, applyDiplomaticPressure, provinceSalePrice, evaluateProvincePurchase, canSellProvince,
  proposeProvinceSwap, sendAid, proposeLoan, repayLoan, hostConference, mediatePeace, formCoalition, leaveCoalition,
  signSecretTreaty, inviteToWar, sendUltimatum, respondUltimatum, imposeSanctions, liftSanctions, openPeaceCongress, respondWarCall,
  demandVassalTribute, grantVassalPrivileges, negotiateIndependence,
} from './diplomacy.js';
import {
  recruitArmy as milRecruitArmy, disbandArmy as milDisbandArmy, assignGeneral as milAssignGeneral, orderArmyMove, stopArmy,
  buildFleet as milBuildFleet, moveFleet as milMoveFleet, assignAdmiral as milAssignAdmiral, canNavalInvade, createFrontline as milCreateFrontline,
  deleteFrontline as milDeleteFrontline, assignArmyToFrontline, setDoctrine as milSetDoctrine,
  planNavalInvasion as milPlanNavalInvasion, cancelInvasionPlan as milCancelInvasionPlan, setOccupationPolicy as milSetOccupationPolicy, invasionTargetsFor,
  entrenchArmy as milEntrenchArmy, reinforceArmy as milReinforceArmy,
} from './military.js';
import { startCivilWar as crisisStartCivilWar, endCivilWar as crisisEndCivilWar, negotiateRebellion, suppressRebellion } from './crisis.js';
import { grantCulturalAutonomy } from './society.js';
import { grantHomeRule, suppressMovement } from './livingworld.js';
import { issueBond, repayBond, investProvince } from './economy.js';
import { startMission as espStartMission } from './espionage.js';
import { enactReform, foundOrganization, joinOrganization, leaveOrganization, setEmpireTariff, setEmbargo, addressMovement } from './empires.js';
import { beginWonder, cancelWonder, startGoldenAge } from './legacy.js';

export const GS_SPEEDS = [0, 1, 2, 3, 4, 5];

function fail(reason) { return { ok: false, reason }; }

function validateBuild(state, c, p, def) {
  if (!def) return 'Unknown building.';
  if (!p || p.owner !== c.id || p.controller !== c.id) return 'You can only build in your own, unoccupied provinces.';
  const geo = state.world.provinces.find(g => g.id === p.id);
  if (def.requiresCoast && !geo?.coastal) return 'This building requires a coastal province.';
  if (def.requires) {
    for (const [req, lvl] of Object.entries(def.requires)) {
      if ((p.buildings[req] || 0) < lvl) return `Requires ${GS_BUILDING_BY_ID[req]?.name || req} level ${lvl}.`;
    }
  }
  const existing = (p.buildings[def.id] || 0) + (c.construction || []).filter(x => x.provinceId === p.id && x.type === def.id).length;
  if (existing >= (def.maxLevel || 1)) return 'This building is already at its maximum level here.';
  if ((c.construction || []).filter(x => x.provinceId === p.id).length >= 5) return 'The provincial construction queue is full.';
  return null;
}

export function dispatchCommand(state, playerId, command) {
  if (!state || !command || typeof command !== 'object' || typeof command.type !== 'string') return fail('Invalid command.');
  const type = command.type;
  const seated = isMultiplayer(state) && !!(state.multiplayer.seats && state.multiplayer.seats[playerId]);
  const isPlayer = seated || (playerId === state.playerId && !state.observer);
  // Time controls: single-player player or observer; in a shared campaign only the host seat.
  const mayControlTime = seated ? isHostSeat(state, playerId) : (isPlayer || state.playerId === null);
  const timeDenied = isMultiplayer(state) && seated ? 'Only the host controls time.' : 'You do not control the timeline.';
  if (type === 'setSpeed') {
    if (!mayControlTime) return fail(timeDenied);
    const s = Number(command.speed);
    if (!Number.isFinite(s) || s < 0 || s > 5) return fail('Speed must be between 0 and 5.');
    state.speed = Math.floor(s); state.paused = state.speed === 0;
    return { ok: true, speed: state.speed };
  }
  if (type === 'pause') { if (!mayControlTime) return fail(timeDenied); state.paused = true; return { ok: true, paused: true }; }
  if (type === 'resume') { if (!mayControlTime) return fail(timeDenied); state.paused = false; if (!state.speed) state.speed = 1; return { ok: true, paused: false, speed: state.speed }; }
  if (type === 'togglePause') { if (!mayControlTime) return fail(timeDenied); state.paused = !state.paused; return { ok: true, paused: state.paused }; }
  if (state.observer || state.playerId === null) return fail('Observers cannot issue realm commands.');
  if (!isPlayer) return fail('You do not control this realm.');
  const c = state.countries[playerId];
  if (!c) return fail('Unknown realm.');
  if (c.defeated) return fail('Your realm has been defeated.');

  switch (type) {
    case 'continueAfterVictory': {
      if (!state.victory.achieved) return fail('No victory has been achieved yet.');
      state.victory.continued = true;
      return { ok: true };
    }
    case 'resolveEvent': {
      const entry = state.events.queue.find(e => e.id === command.eventId);
      if (!entry) return fail('Event not found.');
      if (entry.countryId !== playerId) return fail('That event belongs to another realm.');
      const res = resolveEventChoice(state, command.eventId, command.choiceIndex);
      return res.ok ? { ok: true, ...res } : fail(res.reason);
    }
    case 'build': {
      const p = getProvince(state, command.provinceId);
      const def = GS_BUILDING_BY_ID[command.buildingId];
      const err = validateBuild(state, c, p, def); if (err) return fail(err);
      const cost = buildingCostFor(state, c, def, p);
      if (!canPayCost(c, cost)) return fail('Not enough resources for this construction.');
      payCost(state, c, cost);
      c.construction = c.construction || [];
      const id = state.nextId.construct ? state.nextId.construct++ : (state.nextId.construct = 2) - 1;
      const proj = { id, provinceId: p.id, type: def.id, progress: 0, days: def.days, priority: 1, cost, started: dateKey(state.date) };
      c.construction.push(proj);
      return { ok: true, project: proj, cost };
    }
    case 'cancelConstruction': {
      c.construction = c.construction || [];
      const proj = c.construction.find(x => x.id === command.projectId);
      if (!proj) return fail('Construction project not found.');
      c.construction = c.construction.filter(x => x !== proj);
      const refund = {};
      for (const [k, v] of Object.entries(proj.cost || {})) refund[k] = Math.round(v * 0.5);
      for (const [k, v] of Object.entries(refund)) addResource(state, c, k, v);
      return { ok: true, refund };
    }
    case 'prioritizeConstruction': {
      c.construction = c.construction || [];
      const proj = c.construction.find(x => x.id === command.projectId);
      if (!proj) return fail('Construction project not found.');
      const pr = Number(command.priority);
      if (![1, 2, 3].includes(pr)) return fail('Priority must be 1, 2 or 3.');
      proj.priority = pr;
      return { ok: true, priority: pr };
    }
    case 'developProvince': {
      const p = getProvince(state, command.provinceId);
      const res = developProvince(state, c, p);
      return res.ok ? res : fail(res.reason);
    }
    case 'startProject': {
      const res = startNationalProject(state, c, command.projectId);
      return res.ok ? res : fail(res.reason);
    }
    case 'beginWonder': {
      const res = beginWonder(state, c, command.wonderId, command.provinceId);
      return res.ok ? res : fail(res.reason);
    }
    case 'cancelWonder': {
      const res = cancelWonder(state, c);
      return res.ok ? res : fail(res.reason);
    }
    case 'startGoldenAge': {
      const res = startGoldenAge(state, c, command.ageType);
      return res.ok ? res : fail(res.reason);
    }
    case 'changeLaw': {
      const res = changeLaw(state, c, command.category, command.option);
      return res.ok ? res : fail(res.reason);
    }
    case 'setPolicy': {
      const res = changePolicy(state, c, command.category, command.option);
      return res.ok ? res : fail(res.reason);
    }
    case 'setBudgetPriority': {
      const res = setBudgetPriority(state, c, command.area, command.level);
      return res.ok ? res : fail(res.reason);
    }
    case 'changeGovernment': {
      const res = reformGovernment(state, c, command.government);
      return res.ok ? res : fail(res.reason);
    }
    case 'startResearch': {
      const tech = GS_TECH_BY_ID[command.techId];
      if (!tech) return fail('Unknown technology.');
      if (c.techs[command.techId]) return fail('That technology is already known.');
      if (c.research) return fail('Another research project is already in progress.');
      for (const pre of tech.prereq || []) if (!c.techs[pre]) return fail('Prerequisites are not met.');
      const cost = { gold: Math.round(tech.cost * 0.4) };
      if (!canPayCost(c, cost)) return fail('Not enough gold to begin this research.');
      payCost(state, c, cost);
      c.research = { id: tech.id, progress: 0, started: dateKey(state.date) };
      return { ok: true, research: c.research, cost };
    }
    case 'startFocus': {
      const def = GS_FOCUS_BY_ID[command.focusId];
      if (!def) return fail('Unknown national focus.');
      if (c.focus) return fail('Another national focus is already in progress.');
      if ((c.focusDone || []).includes(def.id)) return fail('That focus is already complete.');
      for (const pre of def.prereq || []) if (!(c.focusDone || []).includes(pre)) return fail('Prerequisites are not met.');
      for (const ex of def.exclusive || []) if ((c.focusDone || []).includes(ex)) return fail('A mutually exclusive focus was already completed.');
      const cost = def.cost || {};
      if (!canPayCost(c, cost)) return fail('Not enough influence or gold.');
      payCost(state, c, cost);
      c.focus = { id: def.id, progress: 0, started: dateKey(state.date) };
      return { ok: true, focus: c.focus, cost };
    }
    case 'enactDecision': {
      const res = enactDecision(state, c, command.decisionId);
      return res.ok ? res : fail(res.reason);
    }
    case 'appointAdvisor': {
      const res = appointAdvisor(state, c, command.role, command.candidateId);
      return res.ok ? res : fail(res.reason);
    }
    case 'dismissAdvisor': {
      const res = dismissAdvisor(state, c, command.role);
      return res.ok ? res : fail(res.reason);
    }
    case 'recruitArmy': {
      const res = milRecruitArmy(state, c.id, command.provinceId, command.templateId || 'balanced', command.generalId || null);
      return res.ok ? res : fail(res.reason);
    }
    case 'disbandArmy': {
      const res = milDisbandArmy(state, c.id, command.armyId); return res.ok ? res : fail(res.reason);
    }
    case 'assignGeneral': {
      const res = milAssignGeneral(state, c.id, command.armyId, command.generalId || null); return res.ok ? res : fail(res.reason);
    }
    case 'moveArmy': {
      const res = orderArmyMove(state, c.id, command.armyId, command.provinceId); return res.ok ? res : fail(res.reason);
    }
    case 'stopArmy': {
      const res = stopArmy(state, c.id, command.armyId); return res.ok ? res : fail(res.reason);
    }
    case 'navalInvade': {
      const check = canNavalInvade(state, c.id, command.armyId, command.provinceId);
      if (!check.ok) return fail(check.reason);
      const res = orderArmyMove(state, c.id, command.armyId, command.provinceId); return res.ok ? res : fail(res.reason);
    }
    case 'createFrontline': {
      const res = milCreateFrontline(state, c.id, command.targetCountry, command.armyIds || [], command.stance || 'defend'); return res.ok ? res : fail(res.reason);
    }
    case 'deleteFrontline': {
      const res = milDeleteFrontline(state, c.id, command.frontlineId); return res.ok ? res : fail(res.reason);
    }
    case 'setFrontlineStance': {
      const front = (state.frontlines || []).find(f => f.id === command.frontlineId && f.country === c.id);
      if (!front) return fail('Frontline not found.');
      if (!['defend', 'advance'].includes(command.stance)) return fail('Unknown frontline stance.');
      front.stance = command.stance; return { ok: true };
    }
    case 'assignFrontlineArmy': {
      const res = assignArmyToFrontline(state, c.id, command.armyId, command.frontlineId);
      return res.ok ? res : fail(res.reason);
    }
    case 'setDoctrine': {
      const res = milSetDoctrine(state, c.id, command.doctrineId);
      return res.ok ? res : fail(res.reason);
    }
    case 'planInvasion': {
      const res = milPlanNavalInvasion(state, c.id, command.armyId, command.provinceId);
      return res.ok ? res : fail(res.reason);
    }
    case 'cancelInvasion': {
      const res = milCancelInvasionPlan(state, c.id);
      return res.ok ? res : fail(res.reason);
    }
    case 'invasionTargets': {
      return { ok: true, targets: invasionTargetsFor(state, c.id, command.armyId) };
    }
    case 'setOccupationPolicy': {
      const res = milSetOccupationPolicy(state, c.id, command.policy);
      return res.ok ? res : fail(res.reason);
    }
    case 'entrenchArmy': {
      const res = milEntrenchArmy(state, c.id, command.armyId);
      return res.ok ? res : fail(res.reason);
    }
    case 'reinforceArmy': {
      const res = milReinforceArmy(state, c.id, command.armyId);
      return res.ok ? res : fail(res.reason);
    }
    case 'grantCulturalAutonomy': {
      const res = grantCulturalAutonomy(state, c, command.provinceId);
      return res.ok ? res : fail(res.reason);
    }
    case 'grantHomeRule': {
      const res = grantHomeRule(state, c, command.provinceId);
      return res.ok ? res : fail(res.reason);
    }
    case 'suppressMovement': {
      const res = suppressMovement(state, c, command.provinceId);
      return res.ok ? res : fail(res.reason);
    }
    case 'investProvince': {
      const res = investProvince(state, c, command.provinceId);
      return res.ok ? res : fail(res.reason);
    }
    case 'enactReform': {
      const res = enactReform(state, c, command.reformId);
      return res.ok ? res : fail(res.reason);
    }
    case 'addressMovement': {
      const res = addressMovement(state, c, command.movementId, command.approach);
      return res.ok ? res : fail(res.reason);
    }
    case 'setTariff': {
      const res = setEmpireTariff(state, c, command.level);
      return res.ok ? res : fail(res.reason);
    }
    case 'setEmbargo': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const res = setEmbargo(state, c, command.target, command.enabled !== false);
      return res.ok ? res : fail(res.reason);
    }
    case 'foundOrganization': {
      const res = foundOrganization(state, c, command.orgType);
      return res.ok ? res : fail(res.reason);
    }
    case 'joinOrganization': {
      const res = joinOrganization(state, c, command.orgId);
      return res.ok ? res : fail(res.reason);
    }
    case 'leaveOrganization': {
      const res = leaveOrganization(state, c, command.orgId);
      return res.ok ? res : fail(res.reason);
    }
    case 'issueBond': {
      const res = issueBond(state, c, command.amount);
      return res.ok ? res : fail(res.reason);
    }
    case 'repayBond': {
      const res = repayBond(state, c, command.bondId);
      return res.ok ? res : fail(res.reason);
    }
    case 'startCivilWar': {
      const res = crisisStartCivilWar(state, c.id, command.faction || null, { cause: 'debug' });
      return res.ok ? res : fail(res.reason);
    }
    case 'civilWarOutcome': {
      if (!c.civilWar) return fail('This realm is not in a civil war.');
      const outcome = ['compromise', 'victory', 'revolution', 'secession'].includes(command.outcome) ? command.outcome : 'compromise';
      const res = crisisEndCivilWar(state, c.id, outcome);
      return res.ok ? res : fail(res.reason);
    }
    case 'negotiateRebellion': {
      const res = negotiateRebellion(state, c.id);
      return res.ok ? res : fail(res.reason);
    }
    case 'suppressRebellion': {
      const res = suppressRebellion(state, c.id);
      return res.ok ? res : fail(res.reason);
    }
    case 'buildFleet': {
      const res = milBuildFleet(state, c.id, command.provinceId, command.ships, command.transports); return res.ok ? res : fail(res.reason);
    }
    case 'moveFleet': {
      const res = milMoveFleet(state, c.id, command.fleetId, command.provinceId); return res.ok ? res : fail(res.reason);
    }
    case 'assignAdmiral': {
      const res = milAssignAdmiral(state, c.id, command.fleetId, command.admiralId); return res.ok ? res : fail(res.reason);
    }
    case 'improveRelations': {
      const res = improveRelations(state, c.id, command.target); return res.ok ? res : fail(res.reason);
    }
    case 'offerProvincePurchase': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      if (!state.provinces[command.provinceId]) return fail('Province not found.');
      const valid = canSellProvince(state, command.target, c.id, command.provinceId);
      if (!valid.ok) return fail(valid.reason);
      const res = offerProvincePurchase(state, c.id, command.target, command.provinceId);
      if (res.ok === false) return fail(res.reason || 'The purchase failed.');
      return res.accepted ? { ok: true, accepted: true, ...res } : { ok: true, accepted: false, reason: res.reason || 'Offer declined.', price: res.price };
    }
    case 'sellProvince': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      if (!state.provinces[command.provinceId]) return fail('Province not found.');
      const valid = canSellProvince(state, c.id, command.target, command.provinceId);
      if (!valid.ok) return fail(valid.reason);
      const res = offerProvincePurchase(state, command.target, c.id, command.provinceId);
      if (res.ok === false) return fail(res.reason || 'The sale failed.');
      return res.accepted ? { ok: true, accepted: true, ...res } : { ok: true, accepted: false, reason: res.reason || 'Offer declined.', price: res.price };
    }
    case 'proposeProvinceSwap': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      if (!state.provinces[command.provinceId] || !state.provinces[command.targetProvinceId]) return fail('Province not found.');
      const res = proposeProvinceSwap(state, c.id, command.target, command.provinceId, command.targetProvinceId);
      if (res.ok === false) return fail(res.reason || 'The exchange failed.');
      return res;
    }
    case 'sendAid': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const res = sendAid(state, c.id, command.target, command.amount);
      return res.ok ? res : fail(res.reason);
    }
    case 'proposeLoan': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const direction = command.direction === 'borrow' ? 'borrow' : 'lend';
      const lenderId = direction === 'borrow' ? command.target : c.id;
      const borrowerId = direction === 'borrow' ? c.id : command.target;
      const res = proposeLoan(state, lenderId, borrowerId, command.amount, command.months);
      if (res.ok === false) return fail(res.reason || 'The loan failed.');
      return res;
    }
    case 'repayLoan': {
      const res = repayLoan(state, c.id, command.loanId);
      return res.ok ? res : fail(res.reason);
    }
    case 'hostConference': {
      const res = hostConference(state, c.id, command.topic || 'peace');
      return res.ok ? res : fail(res.reason);
    }
    case 'peaceCongress': {
      const res = openPeaceCongress(state, c.id);
      return res.ok ? res : fail(res.reason);
    }
    case 'signSecretTreaty': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const res = signSecretTreaty(state, c.id, command.target, command.treaty);
      return res.ok ? res : fail(res.reason);
    }
    case 'inviteToWar': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const res = inviteToWar(state, c.id, command.target, command.enemy || command.enemyId);
      if (res.ok === false) return fail(res.reason || 'The call to arms was declined.');
      return res.offered ? { ok: true, offered: true } : res;
    }
    case 'sendUltimatum': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const terms = command.terms || { type: command.demand || command.kind || 'gold', provinceId: command.provinceId, gold: command.gold };
      const res = sendUltimatum(state, c.id, command.target, terms);
      if (res.ok === false) return fail(res.reason);
      return res.pending ? { ok: true, pending: true, ultimatum: res.ultimatum } : res;
    }
    case 'respondUltimatum': {
      const res = respondUltimatum(state, command.ultimatumId, !!command.accept);
      return res.ok ? res : fail(res.reason);
    }
    case 'imposeSanctions': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const res = imposeSanctions(state, c.id, command.target);
      return res.ok ? res : fail(res.reason);
    }
    case 'liftSanctions': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const res = liftSanctions(state, c.id, command.target);
      return res.ok ? res : fail(res.reason);
    }
    case 'startEspionageMission': {
      const res = espStartMission(state, c.id, command.target, command.missionId);
      return res.ok ? res : fail(res.reason);
    }
    case 'mediatePeace': {
      const a = command.a || command.target, b = command.b || command.other;
      const res = mediatePeace(state, c.id, a, b);
      if (res.ok === false) return fail(res.reason || 'Mediation failed.');
      return res;
    }
    case 'formCoalition': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const res = formCoalition(state, c.id, command.target);
      if (res.ok === false) return fail(res.reason || 'No coalition could be formed.');
      return res;
    }
    case 'leaveCoalition': {
      const res = leaveCoalition(state, c.id, command.coalitionId);
      return res.ok ? res : fail(res.reason);
    }
    case 'applyDiplomaticPressure': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const res = applyDiplomaticPressure(state, c.id, command.target, command.kind, { rival: command.rival });
      if (res.ok === false) return fail(res.reason || 'Pressure failed.');
      return res.accepted ? { ok: true, accepted: true, ...res } : { ok: true, accepted: false, reason: res.reason || 'Pressure rejected.' };
    }
    case 'sendGift': {
      const res = sendGift(state, c.id, command.target); return res.ok ? res : fail(res.reason);
    }
    case 'requestGuarantee': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const sweetener = Math.max(0, Math.min(300, Math.round(Number(command.sweetener) || 0)));
      const ev = evaluateTreaty(state, command.target, c.id, 'guarantee', { sweetener });
      if (!ev.accept) return { ok: true, accepted: false, reason: ev.reason, counteroffer: ev.counteroffer || null, evaluation: ev };
      const res = signTreaty(state, command.target, c.id, 'guarantee', false, { sweetener });
      return res.ok ? { ok: true, accepted: true, sweetener: res.sweetener || 0 } : fail(res.reason);
    }
    case 'proposeTreaty': {
      if (!TREATY_TYPES.includes(command.treaty) && command.treaty !== 'vassalize') return fail('Unknown treaty type.');
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const sweetener = Math.max(0, Math.min(300, Math.round(Number(command.sweetener) || 0)));
      const ev = evaluateTreaty(state, c.id, command.target, command.treaty, { sweetener });
      if (!ev.accept) return { ok: true, accepted: false, reason: ev.reason, counteroffer: ev.counteroffer || null, evaluation: ev };
      const res = signTreaty(state, c.id, command.target, command.treaty, false, { sweetener });
      return res.ok ? { ok: true, accepted: true, treaty: res.treaty, sweetener: res.sweetener || 0 } : fail(res.reason);
    }
    case 'cancelTreaty': {
      const res = cancelTreaty(state, c.id, command.target, command.treaty); return res.ok ? res : fail(res.reason);
    }
    case 'declareWar': {
      const targetCountry = getCountry(state, command.target);
      if (!targetCountry || command.target === c.id) return fail('Choose another realm.');
      const res = diploDeclareWar(state, c.id, command.target, { reason: command.reason || command.warReason || 'Territorial claims', objective: command.objective || targetCountry.capital || '' });
      return res.ok ? res : fail(res.reason);
    }
    case 'setRival': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const res = diploSetRival(state, c.id, command.target, command.value !== false);
      return res.ok ? res : fail(res.reason);
    }
    case 'declareIndependence': {
      const res = diploDeclareIndependence(state, c.id);
      return res.ok ? res : fail(res.reason);
    }
    case 'proposePeace': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const war = haveWar(state, c.id, command.target) ? state.wars.find(w => !w.ended && ((w.attackers.includes(c.id) && w.defenders.includes(command.target)) || (w.defenders.includes(c.id) && w.attackers.includes(command.target)))) : null;
      if (!war) return fail('You are not at war with this realm.');
      const terms = command.terms || {};
      const valid = validatePeaceTerms(state, war, c.id, command.target, terms);
      if (!valid.ok) return fail(valid.reason);
      const res = proposePeace(state, c.id, command.target, terms);
      if (res.ok === false) return fail(res.reason || 'Peace rejected.');
      return res.accepted ? { ok: true, accepted: true, ...res } : { ok: true, accepted: false, reason: res.reason || 'Peace declined.' };
    }
    case 'respondOffer': {
      state.diplomacy.offers = state.diplomacy.offers || [];
      const offer = state.diplomacy.offers.find(o => o.id === command.offerId);
      if (!offer) return fail('Offer not found.');
      if (offer.to !== playerId) return fail('That offer is addressed to another realm.');
      const res = offer.kind === 'treaty' ? respondTreatyOffer(state, offer.id, !!command.accept)
        : offer.kind === 'war_call' ? respondWarCall(state, offer.id, !!command.accept)
        : respondPeaceOffer(state, offer.id, !!command.accept);
      return res.ok === false ? fail(res.reason || 'Could not answer the offer.') : { ok: true, accepted: !!res.accepted };
    }
    case 'grantIndependence': {
      const vassal = getCountry(state, command.vassal);
      if (!vassal || state.diplomacy.vassals[vassal.id] !== c.id) return fail('That realm is not your vassal.');
      delete state.diplomacy.vassals[vassal.id];
      state.diplomacy.relations[playerId < vassal.id ? playerId + '|' + vassal.id : vassal.id + '|' + playerId] = clampNum((state.diplomacy.relations[playerId + '|' + vassal.id] || 0) + 15, -100, 100);
      c.prestige += 2;
      addHistory(state, { type: 'diplomacy', countryId: c.id, text: `${c.name} released ${vassal.name} as an independent realm.`, importance: 2, key: 'history.vassalReleased', vars: { country: c.name, vassal: vassal.name } });
      return { ok: true };
    }
    case 'demandVassalTribute': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const res = demandVassalTribute(state, c.id, command.target);
      return res.ok ? res : fail(res.reason);
    }
    case 'grantVassalPrivileges': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const res = grantVassalPrivileges(state, c.id, command.target);
      return res.ok ? res : fail(res.reason);
    }
    case 'negotiateIndependence': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      const res = negotiateIndependence(state, c.id, command.target, { gold: command.gold });
      if (!res.ok) return fail(res.reason);
      return res.accepted ? { ok: true, accepted: true, ...res } : { ok: true, accepted: false, reason: res.reason, price: res.price };
    }
    case 'createTradeRoute': {
      if (!getCountry(state, command.target) || command.target === c.id) return fail('Choose another realm.');
      if (haveWar(state, c.id, command.target)) return fail('You cannot trade with a realm at war with you.');
      if (!state.diplomacy.treaties.some(t => t.type === 'trade_agreement' && ((t.a === c.id && t.b === command.target) || (t.a === command.target && t.b === c.id)))) return fail('Sign a trade agreement first.');
      if (!GS_RESOURCE_IDS.includes(command.resource)) return fail('Unknown resource.');
      const role = command.role === 'export' ? 'export' : 'import';
      const amount = Math.max(1, Math.min(8, Math.round(Number(command.amount) || 2)));
      const seller = role === 'export' ? c.id : command.target, buyer = role === 'export' ? command.target : c.id;
      const existing = state.trade.agreements.find(ag => ag.a === seller && ag.b === buyer && ag.resource === command.resource);
      if (existing) { existing.amount = amount; return { ok: true, agreement: existing }; }
      const ag = { id: 'TR' + state.nextId.trade++, a: seller, b: buyer, resource: command.resource, amount, since: dateKey(state.date) };
      state.trade.agreements.push(ag);
      return { ok: true, agreement: ag };
    }
    case 'cancelTradeRoute': {
      const ag = state.trade.agreements.find(a => a.id === command.routeId);
      if (!ag) return fail('Trade route not found.');
      if (ag.a !== c.id && ag.b !== c.id) return fail('That route does not belong to your realm.');
      state.trade.agreements = state.trade.agreements.filter(a => a !== ag);
      return { ok: true };
    }
    case 'marketTrade': {
      const res = doMarketTrade(state, c, command.resource, command.dir, command.amount);
      return res.ok ? res : fail(res.reason);
    }
    case 'investIntelligence': {
      c.intel = c.intel || { network: 20, counter: 20 };
      const kind = command.kind === 'counter' ? 'counter' : 'network';
      const gold = Math.max(20, Math.min(200, Math.round(Number(command.gold) || 60)));
      if (c.treasury < gold) return fail('Not enough gold.');
      c.treasury -= gold;
      const gain = Math.max(2, Math.min(20, Math.round(gold / 7)));
      c.intel[kind] = clampNum((c.intel[kind] || 0) + gain, 0, 100);
      return { ok: true, kind, gain, intel: c.intel };
    }
    default:
      return fail('Unknown command type.');
  }
}

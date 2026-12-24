// Grand Strategy 2.0.0 — The Age of Empires panels: civilization, reforms, movements, industry, trade policy, organisations and tutorial.
import { t } from '../i18n.js';
import { countryProvinces, provinceOutput, effectiveModifiers, getRelation, pairKey } from './state.js';
import { GS_COUNTRIES } from './data_countries.js';
import {
  GS_CIV_STAGES, GS_CIV_STAGE_BY_ID, GS_PROFESSIONS, GS_PROFESSION_IDS, GS_REFORM_CATEGORIES, GS_REFORMS,
  GS_FACTIONS, GS_FACTION_IDS, GS_COUNCILS, GS_POLITICAL_MOVEMENTS, GS_ORGANIZATION_TYPES, GS_TARIFFS,
  GS_AMBITIONS, GS_TUTORIALS, GS_WORLD_DETAILS, GS_REGIONS, GS_LANGUAGES, GS_TRADITIONS, GS_INDUSTRY,
} from './data_empires.js';
import { GS_ESTATE_KEYS } from './data_politics.js';
import { realmEmpireSummary, reformAvailable, civStageIndex, civStageOf, rulerAmbition, organizationDef } from './empires.js';
import { listLoadedMods } from './modding.js';

export function esc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
export function fmt(n, d = 0) { const v = Number(n) || 0; return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }
function pct(v) { return Math.round((Number(v) || 0) * 100) + '%'; }
function bar(v, max = 100, cls = '') { const p = Math.max(0, Math.min(100, (Number(v) || 0) / max * 100)); return `<div class="gs-bar ${cls}"><span style="width:${p}%"></span></div>`; }
function cmdBtn(label, cmd, cls = '', title = '') { return `<button class="gs-btn ${cls}" data-gs-cmd='${esc(JSON.stringify(cmd))}' ${title ? `title="${esc(title)}"` : ''}>${label}</button>`; }
function actBtn(label, act, data = {}, cls = '', title = '') { const attrs = Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' '); return `<button class="gs-btn ${cls}" data-gs-act="${act}" ${attrs} ${title ? `title="${esc(title)}"` : ''}>${label}</button>`; }
function meOf(ctx) { const id = ctx.game?.playerId ?? ctx.state.playerId; return id ? ctx.state.countries[id] : null; }
function viewCountry(ctx) { return ctx.ui.viewCountry && ctx.state.countries[ctx.ui.viewCountry] ? ctx.state.countries[ctx.ui.viewCountry] : meOf(ctx) || Object.values(ctx.state.countries)[0]; }
function nameOf(ctx, cid) { return t(ctx.state.countries[cid]?.name || cid); }
const MOD_LABELS = {
  foodMult: 'Food output', taxMult: 'Tax income', tradeMult: 'Trade income', buildSpeed: 'Construction speed', researchMult: 'Research speed',
  diploMult: 'Diplomacy', adminMult: 'Administration', armyAtk: 'Army attack', armyDef: 'Army defence', orgMult: 'Organisation', supplyMult: 'Supply capacity',
  navalCap: 'Naval capacity', popGrowth: 'Population growth', recruitment: 'Recruitment', marchSpeed: 'March speed', goldUpkeep: 'Gold upkeep',
  goldUpkeepDown: 'Upkeep reduction', prestigePerTurn: 'Prestige per month', legitimacyPerTurn: 'Legitimacy per month', production: 'Production',
  armyRecovery: 'Army recovery', armyEquip: 'Army equipment', corruptionDown: 'Corruption reduction', stability: 'Stability', legitimacy: 'Legitimacy',
  unity: 'National unity', cultureInfluence: 'Cultural influence', research: 'Research speed', tolerance: 'Tolerance',
};
function modsText(mods) {
  if (!mods) return '';
  return Object.entries(mods).map(([k, v]) => {
    const label = t(MOD_LABELS[k] || k);
    if (typeof v !== 'number') return '';
    if (k === 'stability' || k === 'legitimacy') return `${label} ${v > 0 ? '+' : ''}${v}`;
    return `${label} ${v > 0 ? '+' : ''}${Math.round(v * 100)}%`;
  }).filter(Boolean).join(' · ');
}
function costText(cost) {
  if (!cost) return t('None');
  return Object.entries(cost).map(([k, v]) => `${fmt(v)} ${t(k === 'gold' ? 'Gold' : k === 'influence' ? 'Influence' : k === 'prestige' ? 'Prestige' : k)}`).join(', ');
}
function estateText(est) {
  if (!est) return '';
  return Object.entries(est).map(([k, v]) => `${t(k)} ${v > 0 ? '+' : ''}${v}`).join(' · ');
}

function renderCivilization(ctx) {
  const s = ctx.state; const c = viewCountry(ctx); if (!c) return '';
  const sum = realmEmpireSummary(s, c);
  const stage = civStageOf(c); const index = civStageIndex(c);
  const next = GS_CIV_STAGES[index + 1] || null;
  const provs = countryProvinces(s, c.id);
  const pop = provs.reduce((n, p) => n + (p.population || 0), 0) || 1;
  const inst = c.institutions || {};
  const reg = c.regency ? `${c.regency.regent} · ${t('until')} ${c.regency.untilYear}` : t('None');
  const claimNames = (c.claims || []).map(cl => `${nameOf(ctx, cl.target)} (${t(cl.type === 'marriage' ? 'Marriage claim' : 'Claim')})`);
  const rel = c.ruler?.personalRelations || {};
  const ambition = rulerAmbition(c);
  const selP = ctx.ui.selProvince ? s.provinces[ctx.ui.selProvince] : null;
  const hardcodedStageColor = (id) => ({ tribal_organisation: '#7c6a56', early_kingdom: '#9a7a52', feudal_kingdom: '#8b8a5a', centralised_monarchy: '#5f8a86', administrative_state: '#5d7ba3', industrialising_state: '#9a6c8f', modernising_civilisation: '#c7a050' }[id] || '#8b8a5a');
  return `<div class="panel-pad">
    <h3>${t('Civilization and development')}</h3>
    <div class="gs-card">
      <div class="gs-row"><b style="color:${hardcodedStageColor(stage.id)}">${esc(t(stage.name))}</b><span class="chip">${t('Stage')} ${index + 1} / ${GS_CIV_STAGES.length}</span></div>
      <div class="small muted">${esc(t(stage.desc))}</div>
      <div class="small">${esc(modsText(stage.mods))}</div>
      ${next ? `<div class="small muted" style="margin-top:4px">${t('Next stage')}: <b>${esc(t(next.name))}</b> — ${esc(t(next.desc))}</div>` : `<div class="small muted" style="margin-top:4px">${t('This realm has reached the highest civilisation stage.')}</div>`}
      <div class="gs-actions" style="margin-top:6px">${actBtn(t('Open tutorial'), 'tutorial-modal', {}, 'tiny')}</div>
    </div>
    <div class="gs-sec-title">${t('Institutions')}</div>
    <div class="gs-grid2">
      ${Object.entries(inst).map(([k, v]) => `<div><div class="gs-row"><span class="small muted">${esc(t(k))}</span><b class="small">${fmt(v, 0)}</b></div>${bar(v)}</div>`).join('')}
    </div>
    <div class="gs-sec-title">${t('Professions and society')}</div>
    <div class="gs-card">
      ${GS_PROFESSIONS.map(p => `<div class="gs-row"><span>${esc(t(p.name))}</span><span>${fmt(sum.professions[p.id] || 0)} <span class="muted small">${pct((sum.professions[p.id] || 0) / pop)}</span></span></div>`).join('')}
    </div>
    <div class="gs-sec-title">${t('Culture and faith')}</div>
    <div class="gs-card">
      <div class="gs-row"><span class="muted">${t('Cultural influence')}</span><b>${fmt(c.cultureInfluence || 0, 1)}</b></div>
      <div class="gs-row"><span class="muted">${t('Religious influence')}</span><b>${fmt(c.religiousInfluence || 0, 1)}</b></div>
      <div class="small muted">${t('Culture and faith spread gradually through trade, courts, schools and churches. Use the Culture and Religion panels to shape them.')}</div>
    </div>
    <div class="gs-sec-title">${t('Dynasty and ruler')}</div>
    <div class="gs-card">
      <div class="gs-row"><b>${esc(c.ruler?.name || c.name)}</b><span class="chip tiny">${esc(c.dynasty || '')}</span></div>
      <div class="small">${t('Ruler ambition')}: <b>${esc(t(ambition.name))}</b> — ${esc(t(ambition.desc))}</div>
      <div class="small muted">${t('Age')} ${c.ruler?.age ?? '—'} · ${t('Reign since')} ${c.ruler?.reignStart ?? s.startDate.year} · ${t('Regency')}: ${esc(reg)} · ${t('Succession law')}: ${esc(t(c.laws?.succession_law || 'primogeniture'))}</div>
      <div class="small" style="margin-top:4px">${t('Heir')}: <b>${esc(c.heir?.name || '—')}</b> (${t('Age')} ${c.heir?.age ?? '—'}) · ${t('Legitimacy')} ${fmt(c.legitimacy || 0, 0)}</div>
      ${(c.family || []).length ? `<div class="gs-sec-title">${t('Family')}</div>${(c.family || []).map(f => `<div class="gs-row small"><span>${esc(f.name)} · ${esc(f.dynasty || c.dynasty)}${f.married ? ' · ' + t('married') : ''}</span><span class="muted">${t('Age')} ${f.age ?? '—'} · ${esc(t(f.ambition || 'Serve the dynasty'))}</span></div>`).join('')}` : ''}
      ${claimNames.length ? `<div class="gs-sec-title">${t('Dynastic claims')}</div><div class="chips">${claimNames.map(n => `<span class="chip tiny">${esc(n)}</span>`).join('')}</div>` : ''}
      ${Object.keys(rel).length ? `<div class="gs-sec-title">${t('Personal relations')}</div>${Object.entries(rel).filter(([, v]) => Math.abs(v) >= 12).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 6).map(([id, v]) => `<div class="gs-row small"><span>${esc(nameOf(ctx, id))}</span><b>${v > 0 ? '+' : ''}${fmt(v, 0)}</b></div>`).join('')}` : ''}
    </div>
    ${selP ? (() => {
      const b = selP.buildings || {};
      const geo = s.world?.provinces?.[selP.index];
      return `<div class="gs-sec-title">${t('Selected province')}: ${esc(t(selP.name))}</div>
      <div class="gs-card">
        <div class="gs-row"><b>${esc(t(GS_REGIONS[selP.regionId]?.name || selP.regionId || ''))}</b><span class="small muted">${esc(t(GS_LANGUAGES[selP.language]?.name || selP.language || ''))}</span></div>
        <div class="small muted">${esc(t(GS_REGIONS[selP.regionId]?.desc || ''))}</div>
        <div class="gs-grid2" style="margin-top:4px">
          <div><span class="muted small">${t('Tradition')}</span><br><b class="small">${esc(t(GS_TRADITIONS[selP.tradition]?.name || selP.tradition || ''))}</b></div>
          <div><span class="muted small">${t('Population density')}</span><br><b class="small">${fmt(selP.populationDensity || 0)}</b></div>
          <div><span class="muted small">${t('Agricultural potential')}</span><br><b class="small">${fmt((selP.agPotential || 0) * 100, 0)}%</b></div>
          <div><span class="muted small">${t('Industrial potential')}</span><br><b class="small">${fmt((selP.indPotential || 0) * 100, 0)}%</b></div>
          <div><span class="muted small">${t('Coal potential')}</span><br><b class="small">${fmt((selP.coalPotential || 0) * 100, 0)}%</b></div>
          <div><span class="muted small">${t('Strategic importance')}</span><br><b class="small">${fmt(selP.strategicImportance || selP.strategicValue || 0, 1)}</b></div>
        </div>
        <div class="small" style="margin-top:4px">${t('Religion')}: ${esc(t(selP.religion || ''))}${selP.religiousMinorityShare ? ` · ${t('Minority share')} ${pct(selP.religiousMinorityShare)}` : ''} · ${t('Pollution')} ${fmt(selP.pollution || 0, 1)} · ${t('Industry')} ${fmt(selP.industrialization || 0, 1)}</div>
      </div>`;
    })() : ''}
  </div>`;
}

function renderReforms(ctx) {
  const s = ctx.state; const c = meOf(ctx) || viewCountry(ctx); if (!c) return '';
  const councilDef = GS_COUNCILS[c.government] || GS_COUNCILS.feudal_monarchy;
  const supports = GS_FACTION_IDS.map(id => ({ id, def: GS_FACTIONS[id], support: c.factions?.[id]?.support ?? 0 }));
  const active = c.reforms?.active || {};
  const movements = Object.keys(GS_POLITICAL_MOVEMENTS).map(id => ({ id, def: GS_POLITICAL_MOVEMENTS[id], mv: c.movements?.[id] })).filter(x => x.mv && x.mv.strength >= 4).sort((a, b) => b.mv.strength - a.mv.strength);
  return `<div class="panel-pad">
    <h3>${t('Reforms and movements')}</h3>
    <div class="gs-card">
      <div class="gs-row"><b>${esc(t(councilDef.name))}</b><span class="small muted">${t('Council support')} ${fmt(c.council?.supportAvg ?? 0, 0)}</span></div>
      <div class="small muted">${esc(t(councilDef.desc))}</div>
      <div class="small">${t('Legitimacy source')}: ${esc(t(councilDef.legitimacySource))} · ${t('Deadlock')}: ${fmt(c.council?.deadlock ?? 0, 0)}</div>
      ${bar(c.council?.supportAvg ?? 0)}
      <div class="small" style="margin-top:4px">${esc(modsText(councilDef.effects))}</div>
      <div class="chips" style="margin-top:4px">${Object.entries(councilDef.seats || {}).filter(([, n]) => n > 0).map(([id, n]) => `<span class="chip tiny">${esc(t(GS_FACTIONS[id]?.name || id))} ${n}</span>`).join('')}</div>
    </div>
    <div class="gs-sec-title">${t('Council factions')}</div>
    ${supports.map(x => `<div class="gs-card"><div class="gs-row"><b>${esc(t(x.def.name))}</b><span class="small muted">${t('Support')} ${fmt(x.support, 0)}</span></div>${bar(x.support)}<div class="small muted">${esc(t(x.def.desc))}</div></div>`).join('')}
    <div class="gs-sec-title">${t('Political movements')}</div>
    ${movements.length ? movements.map(x => `<div class="gs-card"><div class="gs-row"><b>${esc(t(x.def.name))}</b><span class="chip tiny">${fmt(x.mv.strength, 0)}</span></div>${bar(x.mv.strength)}<div class="small muted">${esc(t(x.def.desc))}</div><div class="gs-actions" style="margin-top:4px">${cmdBtn(t('Concede reform') + ' (70 ' + t('Gold') + ', 10 ' + t('Influence') + ')', { type: 'addressMovement', movementId: x.id, approach: 'concede' }, 'tiny primary')}${cmdBtn(t('Repress movement') + ' (85 ' + t('Gold') + ', 8 ' + t('Influence') + ')', { type: 'addressMovement', movementId: x.id, approach: 'repress' }, 'tiny')}</div></div>`).join('') : `<div class="gs-note small">${t('No political movement is strong enough to demand an answer.')}</div>`}
    <div class="gs-note small">${t('Concessions cost gold and influence and calm the grievance; repression is dearer, angers the realm and does not remove the cause.')}</div>
    <div class="gs-sec-title">${t('National reforms')}</div>
    <div class="gs-note small">${t('Only one reform of each category can be in force. Reforms cost gold and influence, need real conditions and please some estates while angering others.')}</div>
    ${GS_REFORM_CATEGORIES.map(cat => {
      const options = GS_REFORMS.filter(r => r.category === cat.id);
      const cur = active[cat.id] ? GS_REFORMS.find(r => r.id === active[cat.id]) : null;
      return `<div class="gs-card">
        <div class="gs-row"><b>${esc(t(cat.name))}</b><span class="small muted">${cur ? `${t('In force')}: ${esc(t(cur.name))}` : t('No reform in force')}</span></div>
        ${options.map(r => {
          const inForce = cur && cur.id === r.id;
          const av = inForce ? { ok: false, reason: 'This reform is already in force.' } : reformAvailable(s, c, r);
          const req = [];
          if (r.needs?.stageTier != null) req.push(`${t('Civilisation stage')} ${r.needs.stageTier + 1}+`);
          if (r.needs?.admin != null) req.push(`${t('Administration')} ${r.needs.admin}+`);
          if (r.needs?.legitimacy != null) req.push(`${t('Legitimacy')} ${r.needs.legitimacy}+`);
          if (r.needs?.tech) req.push(`${t('Technology')}: ${t(r.needs.tech)}`);
          return `<div class="gs-row-card" style="align-items:flex-start">
            <div><b>${esc(t(r.name))}</b>${inForce ? ` <span class="chip tiny">${t('In force')}</span>` : ''}<div class="small muted">${esc(t(r.desc))}</div><div class="small">${esc(modsText(r.effects))}</div><div class="small muted">${t('Cost')}: ${esc(costText(r.cost))} · ${esc(estateText(r.estates))}</div>${req.length ? `<div class="small muted">${t('Needs')}: ${req.map(esc).join(', ')}</div>` : ''}${!inForce && !av.ok ? `<div class="small bad">${esc(t(av.reason || ''))}</div>` : ''}</div>
            <div class="nowrap">${inForce ? '' : cmdBtn(t('Enact'), { type: 'enactReform', reformId: r.id }, av.ok ? 'tiny primary' : 'tiny off', av.ok ? '' : t(av.reason || ''))}</div>
          </div>`;
        }).join('')}
      </div>`;
    }).join('')}
  </div>`;
}

function renderIndustry(ctx) {
  const s = ctx.state; const c = meOf(ctx) || viewCountry(ctx); if (!c) return '';
  const ind = c.industrialization || {};
  const provs = countryProvinces(s, c.id).filter(p => p.controller === c.id);
  const outputs = provs.map(p => provinceOutput(s, p));
  const sum = (k) => outputs.reduce((n, o) => n + (o[k] || 0), 0);
  const orgs = s.organizations || [];
  const mods = effectiveModifiers(s, c.id);
  const orgsByType = GS_COUNTRIES ? Object.keys(GS_ORGANIZATION_TYPES) : [];
  return `<div class="panel-pad">
    <h3>${t('Industry and economic policy')}</h3>
    <div class="gs-card">
      <div class="gs-row"><b>${t('Industrialisation')}</b><span class="chip">${fmt(ind.level || 0, 1)} / 100</span></div>
      ${bar(ind.level || 0)}
      <div class="gs-grid2" style="margin-top:6px">
        <div><span class="muted small">${t('Factories')}</span><br><b>${fmt(ind.factories || 0)}</b></div>
        <div><span class="muted small">${t('Coal mines')}</span><br><b>${fmt(ind.coalMines || 0)}</b></div>
        <div><span class="muted small">${t('Steelworks')}</span><br><b>${fmt(ind.steelworks || 0)}</b></div>
        <div><span class="muted small">${t('Railways')}</span><br><b>${fmt(ind.railroads || 0)}</b></div>
        <div><span class="muted small">${t('Coal output')}</span><br><b>${fmt(sum('coal'), 1)}</b></div>
        <div><span class="muted small">${t('Steel output')}</span><br><b>${fmt(sum('steel'), 1)}</b></div>
        <div><span class="muted small">${t('Skilled workforce')}</span><br><b>${pct(ind.workforceShare || 0)}</b></div>
        <div><span class="muted small">${t('Pollution')}</span><br><b>${fmt(ind.pollution || 0, 1)}</b></div>
        <div><span class="muted small">${t('Inequality')}</span><br><b>${fmt(ind.inequality || 0, 1)}</b></div>
        <div><span class="muted small">${t('Industrial unrest')}</span><br><b>${fmt(ind.unrest || 0, 1)}</b></div>
      </div>
      <div class="small muted" style="margin-top:4px">${t('Industry grows only with coal, factories, railways, skilled workers, technology and infrastructure. It brings wealth, but also pollution, inequality and workers’ movements.')}</div>
      <div class="small" style="margin-top:4px">${t('Stockpile')}: ${fmt(c.resources?.coal || 0, 1)} ${t('Coal')} · ${fmt(c.resources?.steel || 0, 1)} ${t('Steel')} ${c.industrialShortage ? ` · <span class="bad">${t('Industrial shortage')}</span>` : ''}</div>
    </div>
    <div class="gs-sec-title">${t('Trade policy')}</div>
    <div class="gs-card">
      ${GS_TARIFFS.map(tf => `<div class="gs-row-card" style="align-items:flex-start"><div><b>${esc(t(tf.name))}</b>${(c.tradePolicy?.tariff ?? 1) === tf.id ? ` <span class="chip tiny">${t('In force')}</span>` : ''}<div class="small muted">${esc(t(tf.desc))}</div><div class="small">${esc(modsText(tf.effects))}</div></div><div class="nowrap">${(c.tradePolicy?.tariff ?? 1) === tf.id ? '' : cmdBtn(t('Adopt'), { type: 'setTariff', level: tf.id }, 'tiny')}</div></div>`).join('')}
    </div>
    <div class="gs-sec-title">${t('Embargoes')}</div>
    <div class="gs-card">
      ${Object.values(s.countries).filter(o => o.id !== c.id).map(o => {
        const on = (s.trade.embargoes || []).some(e => (e.from === c.id && e.target === o.id) || (e.from === o.id && e.target === c.id));
        return `<div class="gs-row-card"><span><b>${esc(t(o.name))}</b>${on ? ` <span class="chip tiny">${t('Embargoed')}</span>` : ''} <span class="small muted">${t('Relations')} ${fmt(getRelation(s, c.id, o.id), 0)}</span></span>${cmdBtn(on ? t('Lift embargo') : t('Embargo'), { type: 'setEmbargo', target: o.id, enabled: !on }, on ? 'tiny' : 'tiny danger')}</div>`;
      }).join('')}
      <div class="small muted">${t('An embargo stops trade agreements with the target and costs both realms trade income.')}</div>
    </div>
    <div class="gs-sec-title">${t('International organisations')}</div>
    ${orgs.length ? orgs.map(org => {
      const def = organizationDef(org.type);
      const isMember = org.members.includes(c.id);
      return `<div class="gs-card">
        <div class="gs-row"><b>${esc(t(def?.name || org.type))}</b><span class="chip tiny">${org.active ? t('Active') : t('Inactive')} · ${t('Leader')}: ${esc(nameOf(ctx, org.leader))}</span></div>
        <div class="small muted">${esc(t(def?.desc || ''))}</div>
        <div class="small">${esc(modsText(def?.effects))} · ${t('Annual dues')}: ${fmt((def?.upkeep?.gold || 0) * 12, 1)} ${t('Gold')} · ${t('Cohesion')} ${fmt(org.cohesion || 0, 0)}</div>
        <div class="chips" style="margin-top:3px">${org.members.map(id => `<span class="chip tiny">${esc(nameOf(ctx, id))}</span>`).join('')}</div>
        <div class="gs-actions" style="margin-top:4px">${isMember ? cmdBtn(t('Leave organisation'), { type: 'leaveOrganization', orgId: org.id }, 'tiny danger') : cmdBtn(t('Join organisation') + ' (' + costText(def?.joinCost || {}) + ')', { type: 'joinOrganization', orgId: org.id }, org.active ? 'tiny' : 'tiny off')}</div>
      </div>`;
    }).join('') : `<div class="gs-note small">${t('No international organisation exists yet. Found one to gain shared benefits; members pay real dues and must keep the peace.')}</div>`}
    <div class="gs-sec-title">${t('Found an organisation')}</div>
    ${orgsByType.map(typeId => {
      const def = GS_ORGANIZATION_TYPES[typeId];
      return `<div class="gs-row-card" style="align-items:flex-start"><div><b>${esc(t(def.name))}</b><div class="small muted">${esc(t(def.desc))}</div><div class="small">${esc(modsText(def.effects))} · ${t('Entry fee')}: ${esc(costText(def.joinCost))} · ${t('Minimum members')}: ${def.minMembers}</div></div><div class="nowrap">${cmdBtn(t('Found') + ' (' + costText(def.joinCost) + ')', { type: 'foundOrganization', orgType: typeId }, 'tiny')}</div></div>`;
    }).join('')}
    <div class="gs-note small">${t('Organisations have real rules: active members must not war on each other, pay dues each month and gain their shared effects. A defensive alliance calls its members to defend an attacked member.')}</div>
  </div>`;
}

export function renderEmpirePanel(ctx, panelId) {
  if (panelId === 'civilization') return renderCivilization(ctx);
  if (panelId === 'reforms') return renderReforms(ctx);
  if (panelId === 'industry') return renderIndustry(ctx);
  return '';
}

export function renderTutorial(ctx) {
  const ui = ctx.ui || {};
  const idx = Math.max(0, Math.min(GS_TUTORIALS.length - 1, Number(ui.tutorialStep) || 0));
  const step = GS_TUTORIALS[idx];
  const tutorialsOn = ui.settings?.tutorials !== false;
  return `<div class="gs-modal-body tutorial-modal">
    <div class="gs-row"><h3>${t('Tutorial')}: ${esc(t(step.title))}</h3><button class="gs-btn tiny" data-gs-act="modal-close">${t('Close')}</button></div>
    <div class="chips">${GS_TUTORIALS.map((x, i) => `<button class="chip ${i === idx ? 'gold' : ''}" data-gs-act="tutorial-step" data-step="${i}">${esc(t(x.title))}</button>`).join('')}</div>
    <div class="gs-card"><b>${esc(t(step.title))}</b><p class="small">${esc(t(step.text))}</p></div>
    <div class="gs-actions">
      <button class="gs-btn tiny" data-gs-act="tutorial-step" data-step="${(idx + GS_TUTORIALS.length - 1) % GS_TUTORIALS.length}">${t('Previous')}</button>
      <button class="gs-btn tiny primary" data-gs-act="tutorial-step" data-step="${(idx + 1) % GS_TUTORIALS.length}">${t('Next')}</button>
      <label class="gs-inline"><input type="checkbox" data-gs-change="tutorial-setting" ${tutorialsOn ? 'checked' : ''}> ${t('Show tutorials for new games')}</label>
    </div>
    <div class="small muted">${t('The same topics are always available in the encyclopedia (H) and in the Civilization panel.')}</div>
  </div>`;
}

export { GS_AMBITIONS, GS_TUTORIALS, GS_WORLD_DETAILS, GS_INDUSTRY };

// Unit art: hand-painted-style procedural sprites for every unit class.
// The renderer calls drawUnitArt with the canvas origin on the unit centre (world pixels).
// It draws the ground shadow and the unit only; rings, HP bars and icons stay in the renderer.
const INK = 'rgba(20,13,7,0.92)';
const SKIN = '#e9c89f', SKIN_D = '#c4956a';
const STEEL_L = '#f2f5f8', STEEL = '#c5cdd5', STEEL_D = '#7e8994', IRON = '#525c66';
const WOOD_L = '#b08048', WOOD = '#8a5f33', WOOD_D = '#593b1e';
const TEAM_FALLBACK = { main: '#3a6db0', dark: '#244a7e', light: '#8cb4ec' };

function lg(ctx, x0, y0, x1, y1, c0, c1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, c0); g.addColorStop(1, c1);
  return g;
}
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function ink(ctx, lw) { ctx.strokeStyle = INK; ctx.lineWidth = lw || 1.25; ctx.stroke(); }
function hash01(id, salt) {
  let n = (Math.imul((id | 0) + 17, 374761393) + Math.imul((salt | 0) + 5, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function shadeHex(hex, f) {
  const h = (hex && hex[0] === '#' && hex.length === 7) ? hex : '#888888';
  let r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16);
  if (f >= 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
  else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}
function teamOf(p) {
  const c = p && p.color;
  return {
    main: (c && /^#[0-9a-fA-F]{6}$/.test(c.main || '')) ? c.main : TEAM_FALLBACK.main,
    dark: (c && /^#[0-9a-fA-F]{6}$/.test(c.dark || '')) ? c.dark : TEAM_FALLBACK.dark,
    light: (c && /^#[0-9a-fA-F]{6}$/.test(c.light || '')) ? c.light : TEAM_FALLBACK.light,
  };
}
function shadow(ctx, x, y, rx, ry, a) {
  ctx.fillStyle = `rgba(0,0,0,${a == null ? 0.30 : a})`;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 6.283); ctx.fill();
}
function wheel(ctx, x, y, r, ang) {
  ctx.fillStyle = '#2b2117'; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill(); ink(ctx, 1.3);
  ctx.fillStyle = '#8b6438'; ctx.beginPath(); ctx.arc(x, y, r * 0.68, 0, 6.283); ctx.fill();
  ctx.strokeStyle = 'rgba(40,26,12,0.75)'; ctx.lineWidth = 1; ctx.beginPath();
  // spokes turn with the rolled distance, so wheels visibly spin while the cart or engine moves
  const a = ang || 0, ca = Math.cos(a), sa = Math.sin(a), q = r * 0.6;
  ctx.moveTo(x - q * ca, y - q * sa); ctx.lineTo(x + q * ca, y + q * sa);
  ctx.moveTo(x + q * sa, y - q * ca); ctx.lineTo(x - q * sa, y + q * ca); ctx.stroke();
  ctx.fillStyle = '#e3c37a'; ctx.beginPath(); ctx.arc(x, y, r * 0.2, 0, 6.283); ctx.fill();
}
function drawHead(ctx, x, y, r) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283);
  ctx.fillStyle = lg(ctx, x - r * 0.6, y - r, x + r * 0.6, y + r, SKIN, SKIN_D); ctx.fill(); ink(ctx, 1.1);
}

// ---------------------------------------------------------------- VILLAGER
function drawVillager(ctx, u, def, team, t, facing, mv) {
  const fx = Math.cos(facing), fy = Math.sin(facing);
  ctx.save(); ctx.scale(0.95, 0.95);
  shadow(ctx, 1.4, 8.6, 8.2, 3.1);
  // walk cycle only while the villager really moves; idle villagers stand still and breathe
  const w = u.working ? 0 : (mv || 0);
  const stride = Math.sin(t * 9.5) * w;
  const step = stride * 1.15;
  const bob = -Math.abs(stride) * 0.55 + Math.sin(t * 2.1) * 0.25;
  // legs / boots
  ctx.fillStyle = '#5a4229';
  rr(ctx, -3.7, 2.2 + step * 0.7 + bob, 3.3, 6.3, 1.4); ctx.fill(); ink(ctx, 1);
  rr(ctx, 0.8, 2.2 - step * 0.7 + bob, 3.3, 6.3, 1.4); ctx.fill(); ink(ctx, 1);
  // cream tunic
  rr(ctx, -5.8, -7.2 + bob, 11.6, 11.4, 4.2);
  ctx.fillStyle = lg(ctx, -5, -7, 5, 4, '#eedbb2', '#b08f5f'); ctx.fill(); ink(ctx, 1.25);
  ctx.fillStyle = 'rgba(92,64,32,0.5)'; ctx.fillRect(-5.2, -0.3 + bob, 10.4, 1.6);
  ctx.fillStyle = '#7a5a32'; rr(ctx, -1.3, -1.1 + bob, 2.6, 3, 0.8); ctx.fill();
  // sleeves
  ctx.fillStyle = '#d6bd8e';
  ctx.beginPath(); ctx.arc(-6.2, -4.1 + bob, 2.3, 0, 6.283); ctx.fill(); ink(ctx, 1);
  ctx.beginPath(); ctx.arc(6.2, -4.1 + bob, 2.3, 0, 6.283); ctx.fill(); ink(ctx, 1);
  // head
  drawHead(ctx, 0, -10.6 + bob, 3.8);
  // straw hat
  ctx.fillStyle = lg(ctx, -6, -14, 6, -11, '#e8c672', '#b68c3c');
  ctx.beginPath(); ctx.ellipse(0, -12.5 + bob, 6.5, 2.4, 0, 0, 6.283); ctx.fill(); ink(ctx, 1.1);
  ctx.beginPath(); ctx.ellipse(0, -13.4 + bob, 3.6, 2.7, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ink(ctx, 1);
  // tool (axe or pick), swings while working
  const swing = u.working ? Math.sin(t * 9) * 0.95 : 0.45 + stride * 0.22;
  const resType = u.resType || (u.carry && u.carry.type) || 'wood';
  ctx.save(); ctx.translate(2.4, -2 + bob); ctx.rotate(facing + swing - 0.3);
  ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(12, 0); ctx.stroke();
  if (resType === 'gold' || resType === 'stone') {
    ctx.fillStyle = '#aeb8c2';
    ctx.beginPath(); ctx.moveTo(10, -1); ctx.quadraticCurveTo(14.6, 0.4, 10, 5.4); ctx.lineTo(8.8, 4.5);
    ctx.quadraticCurveTo(11.8, 0.5, 8.8, -0.2); ctx.closePath(); ctx.fill(); ink(ctx, 0.9);
  } else {
    ctx.fillStyle = '#d0d7dd';
    ctx.beginPath(); ctx.moveTo(10.2, -3.8); ctx.lineTo(14.4, -1.6); ctx.lineTo(14.4, 2.2); ctx.lineTo(10.2, 3.6);
    ctx.lineTo(11.2, 0); ctx.closePath(); ctx.fill(); ink(ctx, 0.9);
  }
  ctx.restore();
  // carried resource lump on the back
  if (u.carry && u.carry.amount > 2 && u.carry.type) {
    const cc = { food: '#d98a3a', wood: '#a2703c', gold: '#e8c23a', stone: '#9aa3ab' }[u.carry.type] || '#b08a4c';
    const bx = -fx * 7.6, by = -5.4 - fy * 3.4 + bob;
    ctx.fillStyle = cc; ctx.beginPath(); ctx.arc(bx, by, 3.9, 0, 6.283); ctx.fill(); ink(ctx, 1.1);
    ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.beginPath(); ctx.arc(bx - 1.2, by - 1.3, 1.4, 0, 6.283); ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- INFANTRY
function drawInfantry(ctx, u, def, team, t, facing, type, mv, atk) {
  const fx = Math.cos(facing), fy = Math.sin(facing);
  // strike curve 0 -> 1 -> 0 during the attack pulse
  const sw = atk ? Math.sin(Math.min(1, atk * 1.1) * Math.PI) : 0;
  let shield = 'round', helm = 'cap', blade = 'sword', crest = null, heavy = false, gold = false;
  if (type === 'spearman') { shield = 'round'; helm = 'cap'; blade = 'spear'; }
  else if (type === 'swordsman') { shield = 'kite'; helm = 'nasal'; }
  else if (type === 'heavy_infantry') { shield = 'heater'; helm = 'great'; heavy = true; crest = team.light; }
  else if (type === 'elite_infantry') { shield = 'round_elite'; helm = 'great'; heavy = true; crest = '#f3d488'; gold = true; }
  else if (type === 'valdoria_warden') { shield = 'chevron'; helm = 'winged'; heavy = true; gold = true; crest = team.light; }
  else if (type === 'kaldmark_ironbreaker') { shield = 'tower_round'; helm = 'horned'; heavy = true; crest = '#eae3d3'; }
  else if (type === 'grimhold_sentinel') { shield = 'tower'; helm = 'great'; heavy = true; crest = team.light; }
  else if (type === 'edenmoor_champion') { shield = 'leaf'; helm = 'antler'; heavy = true; gold = true; crest = '#9ad06a'; }
  else if (type === 'sovereign') { shield = 'heater'; helm = 'great'; heavy = true; gold = true; blade = 'sword'; crest = '#f3d488'; }
  const sc = heavy ? 1.08 : 1.0;
  ctx.save(); ctx.scale(sc, sc);
  shadow(ctx, 1.5, 8.8, 8.8, 3.3);
  const stride = u.working ? 0 : Math.sin(t * 9.0) * (mv || 0);
  const step = stride * 1.1;
  const bob = -Math.abs(stride) * 0.5 + Math.sin(t * 2.0 + (u.id || 0)) * 0.22;
  // legs (dark greaves / boots)
  ctx.fillStyle = heavy ? '#4a4f56' : '#53402b';
  rr(ctx, -3.9, 2.2 + step * 0.7 + bob, 3.4, 6.5, 1.4); ctx.fill(); ink(ctx, 1);
  rr(ctx, 0.9, 2.2 - step * 0.7 + bob, 3.4, 6.5, 1.4); ctx.fill(); ink(ctx, 1);
  // tabard torso
  rr(ctx, -6, -7.4 + bob, 12, 11.6, 4.4);
  ctx.fillStyle = lg(ctx, -5, -7, 5, 4, team.main, team.dark); ctx.fill(); ink(ctx, 1.3);
  // chest plate for heavy troops
  if (heavy) {
    rr(ctx, -3.6, -6.2 + bob, 7.2, 7, 2.6);
    ctx.fillStyle = lg(ctx, -3, -6, 3, 1, STEEL_L, STEEL_D); ctx.fill(); ink(ctx, 0.9);
  } else {
    // team flash stripe + steel gorget
    ctx.fillStyle = team.light; ctx.fillRect(-1.3, -6.6 + bob, 2.6, 9.4);
    ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(-5.4, -0.4 + bob, 10.8, 1.6);
  }
  if (gold) { ctx.strokeStyle = 'rgba(243,212,136,0.95)'; ctx.lineWidth = 1.2; rr(ctx, -5.4, -6.8 + bob, 10.8, 10.4, 3.6); ctx.stroke(); }
  // pauldrons
  ctx.fillStyle = lg(ctx, -9, -7, -4, -2, STEEL_L, STEEL_D);
  ctx.beginPath(); ctx.arc(-6.3, -4.4 + bob, 2.6, 0, 6.283); ctx.fill(); ink(ctx, 1);
  ctx.beginPath(); ctx.arc(6.3, -4.4 + bob, 2.6, 0, 6.283); ctx.fill(); ink(ctx, 1);
  // head + helmet
  const hy = -10.9 + bob;
  drawHead(ctx, 0, hy, 3.7);
  const steel = () => lg(ctx, -4, hy - 4, 4, hy + 1, STEEL_L, STEEL_D);
  if (helm === 'cap') {
    ctx.beginPath(); ctx.arc(0, hy - 0.6, 4.1, Math.PI * 1.02, Math.PI * 1.98); ctx.closePath(); ctx.fillStyle = steel(); ctx.fill(); ink(ctx, 1.1);
    ctx.fillStyle = '#9aa5af'; ctx.fillRect(-4.4, hy - 1.2, 8.8, 1.4);
  } else if (helm === 'nasal') {
    ctx.beginPath(); ctx.arc(0, hy - 0.6, 4.2, Math.PI * 1.0, Math.PI * 2.0); ctx.closePath(); ctx.fillStyle = steel(); ctx.fill(); ink(ctx, 1.1);
    ctx.fillStyle = '#a9b3bc'; ctx.fillRect(-4.6, hy - 1.4, 9.2, 1.5); ctx.fillRect(-0.8, hy - 0.6, 1.6, 3.4);
  } else {
    // great helm with crest
    rr(ctx, -4.1, hy - 4.6, 8.2, 7.6, 3.1); ctx.fillStyle = steel(); ctx.fill(); ink(ctx, 1.15);
    ctx.fillStyle = '#2c333a'; ctx.fillRect(-2.6, hy - 1.2, 5.2, 1.3);
    if (crest) {
      ctx.strokeStyle = crest; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-1.5, hy - 5.2); ctx.quadraticCurveTo(-4.6, hy - 6.4, -6.6, hy - 3.6); ctx.stroke();
      ctx.strokeStyle = INK; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(-1.5, hy - 6.6); ctx.quadraticCurveTo(-4.8, hy - 7.8, -7, hy - 5); ctx.stroke();
    }
    if (helm === 'winged') {
      ctx.fillStyle = '#f2ead6';
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(s * 3.6, hy - 2.8); ctx.quadraticCurveTo(s * 8.4, hy - 6.2, s * 7.4, hy - 0.6);
        ctx.quadraticCurveTo(s * 5.6, hy - 1.8, s * 3.6, hy - 0.8); ctx.closePath(); ctx.fill(); ink(ctx, 0.9);
      }
    } else if (helm === 'horned') {
      ctx.fillStyle = '#efe6cf';
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(s * 3.2, hy - 3.6); ctx.quadraticCurveTo(s * 7.6, hy - 6.2, s * 6.4, hy - 8.6);
        ctx.quadraticCurveTo(s * 5.4, hy - 6.2, s * 3.4, hy - 1.8); ctx.closePath(); ctx.fill(); ink(ctx, 0.9);
      }
    } else if (helm === 'antler') {
      ctx.fillStyle = '#7a5a33'; rr(ctx, -4.2, hy - 5, 8.4, 4.2, 2.4); ctx.fill(); ink(ctx, 1);
      ctx.strokeStyle = '#c9a45c'; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-1.6, hy - 4.6); ctx.lineTo(-2.6, hy - 8.4); ctx.moveTo(-2.2, hy - 6.8); ctx.lineTo(-4.2, hy - 7.8);
      ctx.moveTo(1.6, hy - 4.6); ctx.lineTo(2.6, hy - 8.4); ctx.moveTo(2.2, hy - 6.8); ctx.lineTo(4.2, hy - 7.8); ctx.stroke();
      ctx.fillStyle = '#7fb356'; ctx.beginPath(); ctx.ellipse(0, hy - 5, 2.1, 1.1, 0, 0, 6.283); ctx.fill();
    }
  }
  // weapon: spears thrust straight forward, swords hack down in an arc during the attack pulse
  ctx.save();
  ctx.translate(1.2 + fx * sw * 2.2, -3.4 + bob + fy * sw * 1.8);
  if (blade === 'spear') { ctx.rotate(facing); ctx.translate(sw * 9, 0); }
  else { ctx.rotate(facing + 0.35 - sw * 1.15); ctx.translate(sw * 3.5, 0); }
  if (blade === 'spear') {
    ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(21, 0); ctx.stroke();
    ctx.fillStyle = lg(ctx, 20, -2, 28, 2, STEEL_L, STEEL_D);
    ctx.beginPath(); ctx.moveTo(21, -2.2); ctx.quadraticCurveTo(25, -3, 29, 0); ctx.quadraticCurveTo(25, 3, 21, 2.2); ctx.closePath(); ctx.fill(); ink(ctx, 0.9);
    if (gold) { ctx.fillStyle = '#f3d488'; ctx.fillRect(19.6, -2, 1.6, 4); }
  } else {
    const bl = heavy ? 13.5 : 12;
    ctx.strokeStyle = '#4a3118'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(1, 0); ctx.lineTo(5, 0); ctx.stroke();
    ctx.fillStyle = lg(ctx, 5, -2, 5 + bl, 2, STEEL_L, STEEL);
    ctx.beginPath(); ctx.moveTo(5, -2); ctx.lineTo(5 + bl - 3, -2); ctx.lineTo(5 + bl, 0); ctx.lineTo(5 + bl - 3, 2); ctx.lineTo(5, 2); ctx.closePath(); ctx.fill(); ink(ctx, 0.95);
    ctx.strokeStyle = gold ? '#f3d488' : '#8a6a3a'; ctx.lineWidth = 2.3;
    ctx.beginPath(); ctx.moveTo(5, -3.4); ctx.lineTo(5, 3.4); ctx.stroke();
  }
  ctx.restore();
  // shield, shifted toward the facing direction
  const sx = fx * (6.2 + sw * 2.4), sy = 2.2 + fy * (3.2 + sw * 1.4);
  const shieldFill = () => { ctx.beginPath(); ctx.arc(sx, sy, 5.3, 0, 6.283); ctx.fillStyle = lg(ctx, sx - 4, sy - 4, sx + 4, sy + 4, team.light, team.dark); ctx.fill(); ink(ctx, 1.25); };
  if (shield === 'round' || shield === 'round_elite') {
    const r = shield === 'round_elite' ? 5.8 : 5.3;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, 6.283); ctx.fillStyle = lg(ctx, sx - 4, sy - 4, sx + 4, sy + 4, team.light, team.dark); ctx.fill();
    ctx.strokeStyle = shield === 'round_elite' ? '#f3d488' : '#d9c193'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(sx, sy, r, 0, 6.283); ctx.stroke();
    ink(ctx, 1.2);
    ctx.fillStyle = lg(ctx, sx - 2, sy - 2, sx + 2, sy + 2, STEEL_L, STEEL_D); ctx.beginPath(); ctx.arc(sx, sy, 1.9, 0, 6.283); ctx.fill(); ink(ctx, 0.8);
  } else if (shield === 'tower_round') {
    ctx.beginPath(); ctx.arc(sx, sy, 6.5, 0, 6.283); ctx.fillStyle = lg(ctx, sx - 5, sy - 5, sx + 5, sy + 5, STEEL_L, '#6e7883'); ctx.fill(); ink(ctx, 1.3);
    ctx.strokeStyle = team.light; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(sx, sy, 4.4, 0, 6.283); ctx.stroke();
    ctx.fillStyle = team.main; ctx.beginPath(); ctx.arc(sx, sy, 2.4, 0, 6.283); ctx.fill(); ink(ctx, 0.8);
  } else if (shield === 'tower') {
    rr(ctx, sx - 4.6, sy - 6.8, 9.2, 13.6, 2.2); ctx.fillStyle = lg(ctx, sx - 4, sy - 6, sx + 4, sy + 6, '#e4e9ee', '#77828d'); ctx.fill(); ink(ctx, 1.3);
    ctx.fillStyle = team.main; rr(ctx, sx - 4, sy - 1.4, 8, 4.4, 1); ctx.fill(); ink(ctx, 0.8);
    ctx.fillStyle = team.light; ctx.fillRect(sx - 1.1, sy - 1, 2.2, 3.6);
  } else {
    // heater / kite shield shapes
    ctx.beginPath();
    ctx.moveTo(sx - 4.6, sy - 5.6);
    ctx.quadraticCurveTo(sx, sy - 7.2, sx + 4.6, sy - 5.6);
    ctx.lineTo(sx + 4.2, sy + 1.2);
    ctx.quadraticCurveTo(sx + 2.6, sy + 5.2, sx, sy + 7.4);
    ctx.quadraticCurveTo(sx - 2.6, sy + 5.2, sx - 4.2, sy + 1.2);
    ctx.closePath();
    ctx.fillStyle = lg(ctx, sx - 4, sy - 6, sx + 4, sy + 6, team.light, team.dark); ctx.fill(); ink(ctx, 1.3);
    if (shield === 'heater') {
      ctx.fillStyle = team.light; ctx.fillRect(sx - 1, sy - 5.6, 2, 11.4);
      ctx.strokeStyle = '#f3d488'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(sx - 4, sy - 4.8); ctx.lineTo(sx, sy - 6); ctx.lineTo(sx + 4, sy - 4.8); ctx.stroke();
    } else if (shield === 'chevron') {
      ctx.strokeStyle = '#f6efdd'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx - 3.6, sy - 1.6); ctx.lineTo(sx, sy + 1.6); ctx.lineTo(sx + 3.6, sy - 1.6); ctx.stroke();
    } else if (shield === 'leaf') {
      ctx.fillStyle = '#bfe08a'; ctx.beginPath(); ctx.ellipse(sx, sy - 0.4, 2.2, 3.6, 0.3, 0, 6.283); ctx.fill(); ink(ctx, 0.8);
    } else {
      ctx.fillStyle = steel(); ctx.beginPath(); ctx.arc(sx, sy - 0.6, 1.8, 0, 6.283); ctx.fill(); ink(ctx, 0.8);
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- ARCHERS
function drawArcher(ctx, u, def, team, t, facing, type, mv, atk) {
  ctx.save(); ctx.scale(0.98, 0.98);
  shadow(ctx, 1.4, 8.6, 8.2, 3.1);
  const stride = u.working ? 0 : Math.sin(t * 9.0) * (mv || 0);
  const step = stride * 1.05;
  const bob = -Math.abs(stride) * 0.45 + Math.sin(t * 2.0 + (u.id || 0)) * 0.22;
  const elite = type === 'elite_archer' || type === 'luminar_marksman' || type === 'sylvanor_stalker';
  const stalker = type === 'sylvanor_stalker';
  // legs
  ctx.fillStyle = '#3f3222';
  rr(ctx, -3.7, 2.2 + step * 0.6 + bob, 3.2, 6.2, 1.4); ctx.fill(); ink(ctx, 1);
  rr(ctx, 0.8, 2.2 - step * 0.6 + bob, 3.2, 6.2, 1.4); ctx.fill(); ink(ctx, 1);
  // quiver behind the shoulder
  ctx.save(); ctx.translate(-5.6, -4.2 + bob); ctx.rotate(-0.5);
  ctx.fillStyle = '#6d4a28'; rr(ctx, -1.7, -5.2, 3.4, 9, 1.2); ctx.fill(); ink(ctx, 1);
  ctx.strokeStyle = '#efe4c4'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(-1, -5.4); ctx.lineTo(-1.6, -8); ctx.moveTo(0.4, -5.4); ctx.lineTo(0.4, -8.2); ctx.moveTo(1.6, -5.4); ctx.lineTo(2.4, -7.8); ctx.stroke();
  ctx.restore();
  // green cloak body
  rr(ctx, -6.2, -7.4 + bob, 12.4, 11.8, 4.6);
  ctx.fillStyle = lg(ctx, -5, -7, 5, 4, stalker ? '#3f7350' : elite ? '#5a8f44' : '#4f7d3b', stalker ? '#1d3a28' : '#294620'); ctx.fill(); ink(ctx, 1.3);
  ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(-5.6, -0.2 + bob, 11.2, 1.6);
  ctx.fillStyle = '#6b4a2a'; rr(ctx, -1.3, -0.9 + bob, 2.6, 2.8, 0.8); ctx.fill();
  // team badge on the chest
  ctx.fillStyle = team.main; ctx.beginPath(); ctx.arc(0, -3.6 + bob, 2.3, 0, 6.283); ctx.fill();
  ctx.strokeStyle = elite ? '#f3d488' : team.light; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.arc(0, -3.6 + bob, 2.3, 0, 6.283); ctx.stroke();
  // head + hood
  drawHead(ctx, 0, -10.6 + bob, 3.6);
  ctx.beginPath(); ctx.arc(0, -11 + bob, 4.8, Math.PI * 0.86, Math.PI * 2.14); ctx.quadraticCurveTo(3.4, -8.4 + bob, 0, -8.2 + bob); ctx.quadraticCurveTo(-3.4, -8.4 + bob, -4.3, -9.9 + bob); ctx.closePath();
  ctx.fillStyle = lg(ctx, -4, -15, 4, -8, elite ? '#639a4a' : '#578b41', '#2c4b23'); ctx.fill(); ink(ctx, 1.2);
  if (elite) { ctx.strokeStyle = '#f3d488'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, -11 + bob, 4.3, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke(); }
  // bow aimed along facing: an arrow is nocked shortly before the shot, the release pulse kicks the bow
  const rel = atk ? Math.sin(atk * Math.PI) : 0;
  const nocked = rel <= 0 && u.cd != null && u.cd > 0 && u.cd < 0.5;
  ctx.save(); ctx.translate(5.2 - rel * 1.8, -3 + bob); ctx.rotate(facing);
  if (type === 'crossbowman') {
    ctx.strokeStyle = '#5a3d22'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-2, 0); ctx.lineTo(11, 0); ctx.stroke();
    ctx.strokeStyle = '#aab4be'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(8, 0, 5.4, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,236,220,0.85)'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(8 + Math.cos(-1.25) * 5.4, Math.sin(-1.25) * 5.4); ctx.lineTo(2, 0); ctx.lineTo(8 + Math.cos(1.25) * 5.4, Math.sin(1.25) * 5.4); ctx.stroke();
    if (nocked) { ctx.strokeStyle = '#f4eeda'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(15, 0); ctx.stroke(); }
  } else {
    const R = type === 'longbowman' ? 9.4 : elite ? 9.0 : 7.4;
    ctx.lineCap = 'round';
    ctx.strokeStyle = type === 'longbowman' ? '#c9a45c' : '#d9bd88'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, R, -1.08, 1.08); ctx.stroke();
    if (elite) { ctx.strokeStyle = '#f3d488'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.arc(0.5, 0, R, -0.95, 0.95); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(245,240,224,0.85)'; ctx.lineWidth = 0.9; ctx.beginPath();
    const tx = Math.cos(1.08) * R, ty = Math.sin(1.08) * R;
    ctx.moveTo(tx, -ty); ctx.lineTo(nocked ? -3 : 0, 0); ctx.lineTo(tx, ty); ctx.stroke();
    if (nocked) { ctx.strokeStyle = '#efe6cc'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R + 7, 0); ctx.stroke(); }
  }
  ctx.restore();
  // team arm patch
  ctx.fillStyle = team.main; ctx.beginPath(); ctx.arc(6.1, -4.2 + bob, 2.1, 0, 6.283); ctx.fill(); ink(ctx, 0.9);
  ctx.restore();
}

// ---------------------------------------------------------------- CAVALRY
function drawCavalry(ctx, u, def, team, t, facing, type, mv, atk) {
  const mv0 = mv || 0;
  const sw = atk ? Math.sin(Math.min(1, atk * 1.1) * Math.PI) : 0;
  let coat = ['#94734e', '#6f5236'], mane = '#3d2c1c', heavy = false, cloth = false;
  if (type === 'scout') { coat = ['#d6b47e', '#a8875a']; mane = '#6a4c2a'; }
  else if (type === 'light_cavalry') { coat = ['#a07d54', '#775a3b']; mane = '#45301d'; }
  else if (type === 'heavy_cavalry') { coat = ['#4c3f35', '#2e2620']; mane = '#15100c'; heavy = true; cloth = true; }
  else if (type === 'mounted_archer') { coat = ['#7f6347', '#5a442f']; mane = '#3a2a1a'; }
  else if (type === 'aurelia_lancer') { coat = ['#caa874', '#9a7a4e']; mane = '#efe4c8'; heavy = true; cloth = true; }
  else if (type === 'ravengard_rider') { coat = ['#51483f', '#332c26']; mane = '#15100c'; cloth = true; }
  const fx = Math.cos(facing), fy = Math.sin(facing);
  ctx.save();
  shadow(ctx, 1.8, 9.2, 15.5, 5.2);
  // ---- horse, rotated to heading
  ctx.save(); ctx.translate(0, 1.2); ctx.rotate(facing);
  // hooves only gallop while the rider moves; a standing horse stays calm
  const gait = Math.sin(t * 11) * mv0;
  ctx.translate(0, -Math.abs(Math.sin(t * 11)) * 0.8 * mv0);
  // far-side legs
  ctx.fillStyle = shadeHex(coat[1], -0.28);
  rr(ctx, -9.6, 2.6 + gait * 1.2, 2.7, 6.4, 1.2); ctx.fill(); ink(ctx, 0.9);
  rr(ctx, 5.2, 2.6 - gait * 1.2, 2.7, 6.4, 1.2); ctx.fill(); ink(ctx, 0.9);
  // tail
  ctx.strokeStyle = mane; ctx.lineWidth = 2.9; ctx.lineCap = 'round';
  const tail = gait * 0.7 + Math.sin(t * 1.9) * (1.6 - mv0 * 1.0);
  ctx.beginPath(); ctx.moveTo(-11, -0.8); ctx.quadraticCurveTo(-17.4, 0.4 + tail, -16.6, 5.2); ctx.stroke();
  // barrel
  ctx.beginPath(); ctx.ellipse(0, 0, 11.8, 6.4, 0, 0, 6.283);
  ctx.fillStyle = lg(ctx, -8, -6, 8, 6, coat[0], coat[1]); ctx.fill(); ink(ctx, 1.35);
  // saddle cloth / barding
  if (cloth) {
    rr(ctx, -8.8, -6, 13.4, 11.6, 2.6); ctx.fillStyle = lg(ctx, -8, -5, 4, 5, team.main, team.dark); ctx.fill();
    ctx.strokeStyle = team.light; ctx.lineWidth = 1.2; rr(ctx, -8.8, -6, 13.4, 11.6, 2.6); ctx.stroke(); ink(ctx, 1.1);
    if (type === 'aurelia_lancer') {
      ctx.strokeStyle = 'rgba(243,212,136,0.95)'; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(-7.4, 2.4); ctx.lineTo(-2, -2.6); ctx.lineTo(3.4, 2.4); ctx.stroke();
    } else if (type === 'ravengard_rider') {
      ctx.fillStyle = team.light; ctx.beginPath(); ctx.moveTo(-2, -3.6); ctx.lineTo(1.6, 0); ctx.lineTo(-2, 3.6); ctx.lineTo(-5.4, 0); ctx.closePath(); ctx.fill();
    }
  } else {
    rr(ctx, -4.8, -5.8, 9.6, 10.8, 2.2); ctx.fillStyle = lg(ctx, -4, -5, 4, 5, team.main, team.dark); ctx.fill(); ink(ctx, 1.1);
    ctx.fillStyle = 'rgba(243,212,136,0.85)'; ctx.fillRect(-4.2, -0.7, 8.4, 1.4);
  }
  // near-side legs
  ctx.fillStyle = coat[1];
  rr(ctx, -6.8, 2.8 - gait * 1.3, 2.8, 6.6, 1.2); ctx.fill(); ink(ctx, 0.95);
  rr(ctx, 7.8, 2.8 + gait * 1.3, 2.8, 6.6, 1.2); ctx.fill(); ink(ctx, 0.95);
  // neck + head
  ctx.beginPath(); ctx.moveTo(6.2, -3.6); ctx.quadraticCurveTo(9.4, -8.6, 12.8, -9); ctx.lineTo(14.8, -5.2);
  ctx.quadraticCurveTo(10.8, -3, 8.6, 1); ctx.closePath();
  ctx.fillStyle = lg(ctx, 7, -9, 13, 0, coat[0], coat[1]); ctx.fill(); ink(ctx, 1.3);
  ctx.save(); ctx.translate(14.4, -6.8); ctx.rotate(0.32);
  ctx.beginPath(); ctx.ellipse(0, 0, 5.2, 3.5, 0, 0, 6.283); ctx.fillStyle = lg(ctx, -3, -3, 3, 3, coat[0], coat[1]); ctx.fill(); ink(ctx, 1.25);
  ctx.beginPath(); ctx.moveTo(-1.8, -3); ctx.lineTo(-0.6, -5.4); ctx.lineTo(0.6, -3); ctx.closePath(); ctx.fill(); ink(ctx, 0.9);
  ctx.fillStyle = '#140d08'; ctx.beginPath(); ctx.arc(1.6, -0.8, 0.85, 0, 6.283); ctx.fill();
  if (heavy) { ctx.fillStyle = lg(ctx, -3, -4, 3, 1, STEEL_L, STEEL_D); ctx.beginPath(); ctx.moveTo(-2.6, -3.6); ctx.lineTo(3.6, -3.2); ctx.lineTo(4.2, 0.2); ctx.lineTo(-2.2, -0.4); ctx.closePath(); ctx.fill(); ink(ctx, 0.9); }
  ctx.restore();
  // mane
  ctx.strokeStyle = mane; ctx.lineWidth = 2.3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(7, -5.4); ctx.quadraticCurveTo(10, -9.8, 13.6, -9.8); ctx.stroke();
  ctx.restore();
  // ---- rider, upright above the saddle
  const rb = mv0 > 0.02 ? -Math.abs(Math.sin(t * 11 + 0.8)) * 1.0 * mv0 : Math.sin(t * 2.1) * 0.25;
  // torso
  rr(ctx, -4.8, -15.8 + rb, 9.6, 10.4, 3.4);
  ctx.fillStyle = lg(ctx, -4, -15, 4, -6, team.main, team.dark); ctx.fill(); ink(ctx, 1.3);
  if (heavy) {
    rr(ctx, -3.2, -14.6 + rb, 6.4, 6.6, 2.2);
    ctx.fillStyle = lg(ctx, -3, -14, 3, -8, STEEL_L, STEEL_D); ctx.fill(); ink(ctx, 0.9);
  }
  // arms
  ctx.fillStyle = heavy ? STEEL : '#c9a97f';
  ctx.beginPath(); ctx.arc(-5.4, -11.6 + rb, 2.2, 0, 6.283); ctx.fill(); ink(ctx, 0.9);
  ctx.fillStyle = team.main; ctx.beginPath(); ctx.arc(5.4, -11.2 + rb, 2.3, 0, 6.283); ctx.fill(); ink(ctx, 0.9);
  // head
  const hy = -18.6 + rb;
  drawHead(ctx, 0, hy, 3.5);
  if (type === 'scout') {
    ctx.fillStyle = lg(ctx, -6, hy - 4, 6, hy - 1, '#8a6538', '#5f4322');
    ctx.beginPath(); ctx.ellipse(0, hy - 1.6, 6.6, 2.2, 0, 0, 6.283); ctx.fill(); ink(ctx, 1.1);
    ctx.beginPath(); ctx.ellipse(0, hy - 2.4, 3.2, 2.4, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ink(ctx, 1);
  } else if (type === 'mounted_archer') {
    ctx.beginPath(); ctx.arc(0, hy - 0.4, 4.6, Math.PI * 0.86, Math.PI * 2.14); ctx.quadraticCurveTo(3.2, hy + 1.8, 0, hy + 2); ctx.quadraticCurveTo(-3.2, hy + 1.8, -4.1, hy + 0.2); ctx.closePath();
    ctx.fillStyle = lg(ctx, -4, hy - 4, 4, hy + 2, '#5a8f44', '#2c4b23'); ctx.fill(); ink(ctx, 1.15);
  } else {
    // steel helmet
    ctx.beginPath(); ctx.arc(0, hy - 0.2, 4.3, Math.PI, 0); ctx.lineTo(4.3, hy + 1.6); ctx.lineTo(2, hy + 1.6); ctx.lineTo(1.3, hy - 0.2); ctx.lineTo(-1.3, hy - 0.2); ctx.lineTo(-2, hy + 1.6); ctx.lineTo(-4.3, hy + 1.6); ctx.closePath();
    ctx.fillStyle = lg(ctx, -4, hy - 4, 4, hy + 1, STEEL_L, STEEL_D); ctx.fill(); ink(ctx, 1.1);
    if (type === 'heavy_cavalry' || type === 'aurelia_lancer' || type === 'light_cavalry') {
      ctx.strokeStyle = type === 'heavy_cavalry' ? team.light : team.light; ctx.lineWidth = 2.1; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, hy - 4.6); ctx.quadraticCurveTo(-3.4, hy - 7.4, -6, hy - 4.6); ctx.stroke();
    }
    if (type === 'aurelia_lancer' || type === 'ravengard_rider') {
      ctx.strokeStyle = '#f3d488'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-4.2, hy - 0.6); ctx.lineTo(4.2, hy - 0.6); ctx.stroke();
    }
  }
  // weapon along the facing direction
  ctx.save(); ctx.translate(0, -12 + rb); ctx.rotate(facing); ctx.translate(sw * 8, 0);
  if (type === 'mounted_archer') {
    ctx.strokeStyle = '#d9bd88'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(9, 0, 7.6, -1.05, 1.05); ctx.stroke();
    ctx.strokeStyle = 'rgba(245,240,224,0.85)'; ctx.lineWidth = 0.9; ctx.beginPath();
    ctx.moveTo(9 + Math.cos(1.05) * 7.6, -Math.sin(1.05) * 7.6); ctx.lineTo(4, 0); ctx.lineTo(9 + Math.cos(1.05) * 7.6, Math.sin(1.05) * 7.6); ctx.stroke();
  } else if (type === 'scout') {
    ctx.strokeStyle = '#5a3d22'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(11, -2); ctx.stroke();
  } else {
    ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 2.3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(21, 0); ctx.stroke();
    ctx.fillStyle = lg(ctx, 20, -2, 28, 2, STEEL_L, STEEL_D);
    ctx.beginPath(); ctx.moveTo(21, -2.3); ctx.quadraticCurveTo(25, -3.2, 29, 0); ctx.quadraticCurveTo(25, 3.2, 21, 2.3); ctx.closePath(); ctx.fill(); ink(ctx, 0.9);
    const fw = Math.sin(t * 5 + (u.id || 0)) * 1.4;
    ctx.fillStyle = team.light; ctx.beginPath(); ctx.moveTo(15, -0.6); ctx.quadraticCurveTo(11, -4.4 + fw, 7.5, -3.4); ctx.lineTo(9.2, -0.4); ctx.closePath(); ctx.fill(); ink(ctx, 0.85);
  }
  ctx.restore();
  void fx; void fy;
  ctx.restore();
}

// ---------------------------------------------------------------- SIEGE
function drawSiege(ctx, u, def, team, t, facing, type, mv, atk, roll) {
  const mv0 = mv || 0, rl = roll || 0;
  const sw = atk ? Math.sin(atk * Math.PI) : 0;
  ctx.save();
  shadow(ctx, 1.4, 7.6, 19.5, 6.6);
  ctx.save(); ctx.rotate(facing);
  if (mv0 > 0.02) ctx.translate(0, Math.sin(t * 12) * 0.5 * mv0);
  // base beam
  rr(ctx, -15.5, -5, 31, 9.4, 2.2); ctx.fillStyle = lg(ctx, 0, -5, 0, 4, WOOD_L, WOOD_D); ctx.fill(); ink(ctx, 1.4);
  ctx.strokeStyle = 'rgba(48,28,10,0.4)'; ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.moveTo(-10, -4.4); ctx.lineTo(-10, 3.8); ctx.moveTo(-4, -4.4); ctx.lineTo(-4, 3.8); ctx.moveTo(2, -4.4); ctx.lineTo(2, 3.8); ctx.moveTo(8, -4.4); ctx.lineTo(8, 3.8); ctx.stroke();
  if (type === 'catapult' || type === 'trebuchet' || type === 'brammoor_colossus') {
    const tall = type === 'trebuchet' || type === 'brammoor_colossus';
    const colossus = type === 'brammoor_colossus';
    // uprights + braces
    if (colossus) {
      // iron plating and a team-coloured tower shield mark the Brammoor Colossus
      rr(ctx, -8.6, -5.6, 17.2, 4.8, 1.6); ctx.fillStyle = lg(ctx, -8, -5, 8, 0, '#aeb8c2', '#5f6a74'); ctx.fill(); ink(ctx, 1.1);
      ctx.fillStyle = team.main; rr(ctx, -11.6, -12.6, 4.2, 8.2, 1.2); ctx.fill(); ink(ctx, 0.9);
      ctx.fillStyle = team.light; rr(ctx, 10.4, -11.4, 3.4, 6.6, 1); ctx.fill(); ink(ctx, 0.8);
    }
    ctx.strokeStyle = WOOD_D; ctx.lineWidth = 2.8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-1, -4); ctx.lineTo(-1, tall ? -16 : -13); ctx.stroke();
    ctx.lineWidth = 2.1;
    ctx.beginPath(); ctx.moveTo(-7, -4); ctx.lineTo(-1, tall ? -12 : -11); ctx.moveTo(5, -4); ctx.lineTo(-1, tall ? -12 : -11); ctx.stroke();
    ctx.strokeStyle = 'rgba(226,186,120,0.5)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-2.2, -4.4); ctx.lineTo(-2.2, tall ? -15.4 : -12.4); ctx.stroke();
    // throwing arm: loaded at rest, snaps forward with the attack pulse
    const px = -1.5, py = tall ? -15 : -12;
    const restX = tall ? -13 : -12, restY = tall ? -26 : -22;
    const fireX = tall ? 15 : 13, fireY = tall ? -21 : -18;
    const lx = restX + (fireX - restX) * sw, ly = restY + (fireY - restY) * sw;
    ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 2.9; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(lx, ly); ctx.stroke();
    ctx.strokeStyle = 'rgba(226,186,120,0.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(px, py - 0.9); ctx.lineTo(lx, ly - 0.9); ctx.stroke();
    ctx.fillStyle = '#e3c37a'; ctx.beginPath(); ctx.arc(px, py, 1.7, 0, 6.283); ctx.fill();
    if (tall) {
      // counterweight on the short end
      const cxw = px - (lx - px) * 0.34, cyw = py - (ly - py) * 0.34;
      rr(ctx, cxw - 3, cyw - 2.6, 6, 6, 1); ctx.fillStyle = '#4a3420'; ctx.fill(); ink(ctx, 1.1);
      ctx.fillStyle = '#8b8178'; ctx.beginPath(); ctx.arc(cxw, cyw + 0.4, 1.3, 0, 6.283); ctx.fill();
    }
    if (!atk) {
      ctx.fillStyle = '#8b8178'; ctx.beginPath(); ctx.arc(lx, ly, tall ? 3 : 3.2, 0, 6.283); ctx.fill(); ink(ctx, 1.1);
      ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.arc(lx - 1, ly - 1, 1.1, 0, 6.283); ctx.fill();
    } else {
      ctx.fillStyle = '#c9a45c'; ctx.beginPath(); ctx.arc(lx, ly, 2, 0, 6.283); ctx.fill(); ink(ctx, 0.9);
    }
  } else if (type === 'battering_ram') {
    // support posts
    ctx.strokeStyle = WOOD_D; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-12.5, -4); ctx.lineTo(-12.5, -16); ctx.moveTo(12.5, -4); ctx.lineTo(12.5, -16); ctx.stroke();
    // pitched roof
    ctx.beginPath(); ctx.moveTo(-16, -14); ctx.lineTo(16, -14); ctx.lineTo(12.5, -26); ctx.lineTo(-12.5, -26); ctx.closePath();
    ctx.fillStyle = lg(ctx, 0, -26, 0, -14, '#a97c4a', '#6d4a28'); ctx.fill(); ink(ctx, 1.45);
    ctx.strokeStyle = 'rgba(48,28,10,0.42)'; ctx.lineWidth = 0.9;
    ctx.beginPath(); for (let x = -10; x <= 10; x += 4) { ctx.moveTo(x, -25.4); ctx.lineTo(x, -14.6); } ctx.stroke();
    ctx.fillStyle = team.main; rr(ctx, -14, -22, 28, 3.4, 1.2); ctx.fill(); ink(ctx, 0.9);
    ctx.fillStyle = team.light; rr(ctx, -14, -21.3, 28, 1.2, 0.6); ctx.fill();
    // ram log + iron head: sways on the guides while rolling and pounds forward on each attack pulse
    ctx.save();
    ctx.translate(sw * 6 + (mv0 > 0.02 ? Math.sin(t * 9) * 1.0 * mv0 : 0), 0);
    rr(ctx, -7, 0.8, 25, 4.4, 2); ctx.fillStyle = lg(ctx, 0, 0.8, 0, 5.2, '#8a5f33', '#4a3118'); ctx.fill(); ink(ctx, 1.15);
    rr(ctx, 17.4, -0.6, 6.4, 7.2, 1.7); ctx.fillStyle = lg(ctx, 17, -1, 22, 6, '#e0e6eb', '#7e8994'); ctx.fill(); ink(ctx, 1.2);
    ctx.restore();
    ctx.strokeStyle = '#d9c193'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(-4, 0.8); ctx.lineTo(-2, -14); ctx.moveTo(8, 0.8); ctx.lineTo(6, -14); ctx.stroke();
  } else {
    // siege tower
    ctx.beginPath(); ctx.moveTo(-11, 3.4); ctx.lineTo(11, 3.4); ctx.lineTo(9, -25); ctx.lineTo(-9, -25); ctx.closePath();
    ctx.fillStyle = lg(ctx, 0, -25, 0, 3, '#ab7e4b', '#6a4826'); ctx.fill(); ink(ctx, 1.5);
    ctx.strokeStyle = 'rgba(48,28,10,0.42)'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(-5.6, -24.4); ctx.lineTo(-6.8, 2.8); ctx.moveTo(0, -24.4); ctx.lineTo(0, 2.8); ctx.moveTo(5.6, -24.4); ctx.lineTo(6.8, 2.8); ctx.stroke();
    ctx.strokeStyle = WOOD_D; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-9.4, -16); ctx.lineTo(9.4, -16); ctx.moveTo(-10.2, -8); ctx.lineTo(10.2, -8); ctx.stroke();
    ctx.fillStyle = '#261a0f'; rr(ctx, -2.6, -20.6, 5.2, 8, 1); ctx.fill(); rr(ctx, -7.6, -12.6, 4, 5.6, 1); ctx.fill(); rr(ctx, 3.6, -12.6, 4, 5.6, 1); ctx.fill();
    // crenels
    ctx.fillStyle = '#8a5f33';
    for (const x of [-10, -3.6, 2.8]) { rr(ctx, x, -29.6, 5.8, 5.2, 0.8); ctx.fill(); ink(ctx, 1.1); }
    // banner
    const fw = Math.sin(t * 5 + (u.id || 0)) * 1.5;
    ctx.strokeStyle = '#4a321c'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-1, -25); ctx.lineTo(-1, -35); ctx.stroke();
    ctx.fillStyle = team.main; ctx.beginPath(); ctx.moveTo(-1, -35); ctx.quadraticCurveTo(5, -34 + fw, 10, -32); ctx.lineTo(10, -28); ctx.quadraticCurveTo(5, -29 + fw, -1, -28.4); ctx.closePath(); ctx.fill(); ink(ctx, 1);
    ctx.fillStyle = team.light; ctx.beginPath(); ctx.arc(5, -31.2, 1.6, 0, 6.283); ctx.fill();
  }
  // wheels roll with the distance travelled
  const wa = rl / 5.4;
  wheel(ctx, -9.5, 5.4, 5.4, wa); wheel(ctx, 9.5, 5.4, 5.4, wa);
  if (type === 'brammoor_colossus') { wheel(ctx, -16.2, 5, 3.6, rl / 3.4); wheel(ctx, 16.2, 5, 3.6, rl / 3.4); }
  if (type === 'siege_tower') { const wi = rl / 3.2; wheel(ctx, -3.6, 0.6, 3.2, wi); wheel(ctx, 3.6, 0.6, 3.2, wi); }
  ctx.restore();
  ctx.restore();
}

// ---------------------------------------------------------------- TRADE CART
function drawCart(ctx, u, def, team, t, facing, mv, roll) {
  ctx.save();
  shadow(ctx, 1.4, 8.4, 14.5, 5);
  ctx.save(); ctx.rotate(facing);
  if (mv > 0.02) ctx.translate(0, Math.sin(t * 11) * 0.45 * mv);
  // drawbar
  ctx.strokeStyle = WOOD_D; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(21, 0); ctx.stroke();
  // cart bed
  rr(ctx, -13, -6.4, 23, 12, 2); ctx.fillStyle = lg(ctx, 0, -6, 0, 6, WOOD_L, WOOD_D); ctx.fill(); ink(ctx, 1.35);
  ctx.strokeStyle = 'rgba(48,28,10,0.42)'; ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.moveTo(-8.6, -5.6); ctx.lineTo(-8.6, 4.6); ctx.moveTo(-4, -5.6); ctx.lineTo(-4, 4.6); ctx.moveTo(0.6, -5.6); ctx.lineTo(0.6, 4.6); ctx.moveTo(5.2, -5.6); ctx.lineTo(5.2, 4.6); ctx.stroke();
  // cargo: crates and a sack
  rr(ctx, -11, -5, 6.6, 7, 1); ctx.fillStyle = lg(ctx, -11, -5, -4, 2, '#d0a566', '#93693a'); ctx.fill(); ink(ctx, 1);
  ctx.strokeStyle = 'rgba(60,38,16,0.6)'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(-11, -1.6); ctx.lineTo(-4.4, -1.6); ctx.moveTo(-7.7, -5); ctx.lineTo(-7.7, 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(1.4, -2, 4.8, 3.6, 0.15, 0, 6.283); ctx.fillStyle = lg(ctx, -2, -5, 4, 1, '#f0dcb0', '#c4a878'); ctx.fill(); ink(ctx, 1);
  ctx.fillStyle = '#e8c23a'; ctx.beginPath(); ctx.arc(7.6, -2.6, 2.1, 0, 6.283); ctx.fill(); ink(ctx, 0.85);
  ctx.fillStyle = '#f3d488'; ctx.beginPath(); ctx.arc(8.6, -1.4, 1.8, 0, 6.283); ctx.fill(); ink(ctx, 0.85);
  // team pennant at the back
  ctx.strokeStyle = '#4a321c'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(-10.4, -6); ctx.lineTo(-10.4, -17); ctx.stroke();
  const fw = Math.sin(t * 5 + (u.id || 0)) * 1.3;
  ctx.fillStyle = team.main; ctx.beginPath(); ctx.moveTo(-10.4, -17); ctx.quadraticCurveTo(-5, -16 + fw, -1.4, -14); ctx.lineTo(-1.4, -10.4); ctx.quadraticCurveTo(-5, -11.4 + fw, -10.4, -11.6); ctx.closePath(); ctx.fill(); ink(ctx, 1);
  ctx.fillStyle = team.light; ctx.beginPath(); ctx.arc(-6.2, -13.8, 1.4, 0, 6.283); ctx.fill();
  // wheels
  const wa = (roll || 0) / 4.6;
  wheel(ctx, -7.4, 6.2, 4.6, wa); wheel(ctx, 7.4, 6.2, 4.6, wa);
  ctx.restore();
  ctx.restore();
}

// ---------------------------------------------------------------- SHIPS
function drawShip(ctx, u, def, team, time, type, mv) {
  const mv0 = mv || 0;
  let sc = 1;
  if (type === 'advanced_warship' || type === 'thalassara_reaver') sc = 1.2;
  else if (type === 'transport_ship' || type === 'trade_ship') sc = 1.12;
  else if (type === 'warship') sc = 1.06;
  const facing = u.facing || 0;
  const rock = Math.sin(time * 1.5) * (0.028 + 0.032 * mv0);
  const war = type === 'warship' || type === 'advanced_warship' || type === 'thalassara_reaver';
  ctx.save(); ctx.scale(sc, sc);
  // water shadow
  ctx.fillStyle = 'rgba(5,22,38,0.38)'; ctx.beginPath(); ctx.ellipse(1, 6.4, 21, 7, 0, 0, 6.283); ctx.fill();
  // wake behind the stern: only while the ship is under way
  const wv = Math.sin(time * 3.2);
  if (mv0 > 0.04) {
    ctx.save(); ctx.globalAlpha = Math.min(1, mv0 * 1.6);
    ctx.strokeStyle = 'rgba(236,248,255,0.55)'; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-14, 6); ctx.quadraticCurveTo(-20, 6 + wv, -26, 4.2);
    ctx.moveTo(-13, 8.8); ctx.quadraticCurveTo(-19, 9.8 - wv, -23.5, 9.2);
    ctx.stroke(); ctx.restore();
  }
  // hull follows the heading
  ctx.save(); ctx.rotate(facing + rock);
  ctx.beginPath();
  ctx.moveTo(-19, -1);
  ctx.quadraticCurveTo(-12, -6.6, 3, -6.2);
  ctx.lineTo(13, -5.8);
  ctx.quadraticCurveTo(20, -2.6, 22.5, 0.6);
  ctx.quadraticCurveTo(14, 6.4, 2, 6.6);
  ctx.quadraticCurveTo(-12, 6.6, -19, -1);
  ctx.closePath();
  ctx.fillStyle = lg(ctx, 0, -6, 0, 7, '#9a6c3c', '#4a3018'); ctx.fill(); ink(ctx, 1.5);
  // planks
  ctx.strokeStyle = 'rgba(48,28,10,0.45)'; ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-14, -1.6); ctx.quadraticCurveTo(0, 0.4, 17, -1.2);
  ctx.moveTo(-12, 2.2); ctx.quadraticCurveTo(0, 4.4, 15, 2.8);
  ctx.stroke();
  // gunwale highlight
  ctx.strokeStyle = 'rgba(232,196,132,0.65)'; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(-17, -1.2); ctx.quadraticCurveTo(-8, -5.4, 4, -5); ctx.lineTo(13, -4.6); ctx.stroke();
  // oars row while the ship moves and rest when it lies at anchor
  if (war || type === 'transport_ship' || type === 'trade_ship') {
    const stroke = mv0 > 0.04 ? Math.sin(time * 4.4) * 0.22 : 0;
    ctx.save();
    ctx.strokeStyle = '#5a3d22'; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
    ctx.beginPath();
    for (const ox of [-6, 0, 6]) { ctx.moveTo(ox, 6); ctx.lineTo(ox - 2 + stroke * 13, 11.4 - Math.abs(stroke) * 2.2); }
    ctx.stroke(); ctx.restore();
  }
  // deck load
  if (type === 'fishing_boat') {
    ctx.strokeStyle = 'rgba(232,226,204,0.75)'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(-12, -2); ctx.quadraticCurveTo(-6, 2.6, 2, 1.6); ctx.stroke();
    const bx = -11 + wv * 0.6, by = 1.2;
    if (u.carry && u.carry.amount > 0) { ctx.fillStyle = '#a9d6ea'; ctx.beginPath(); ctx.arc(bx, by, 2.8, 0, 6.283); ctx.fill(); ink(ctx, 0.9); }
  } else if (type === 'transport_ship') {
    rr(ctx, -8, -3.4, 6, 5.4, 1); ctx.fillStyle = '#c49a5c'; ctx.fill(); ink(ctx, 0.9);
    rr(ctx, 0, -3, 6, 5.4, 1); ctx.fillStyle = '#b0854a'; ctx.fill(); ink(ctx, 0.9);
    if (u.cargo && u.cargo.length) {
      ctx.fillStyle = team.light;
      for (let k = 0; k < Math.min(4, u.cargo.length); k++) { ctx.beginPath(); ctx.arc(-9 + k * 5, 4.6, 1.6, 0, 6.283); ctx.fill(); }
    }
  } else if (type === 'trade_ship') {
    rr(ctx, -8, -3.4, 6, 5.4, 1); ctx.fillStyle = '#c49a5c'; ctx.fill(); ink(ctx, 0.9);
    ctx.beginPath(); ctx.ellipse(3, -1.4, 4.2, 3.2, 0.1, 0, 6.283); ctx.fillStyle = '#ecd8ac'; ctx.fill(); ink(ctx, 0.9);
  }
  ctx.restore();
  // mast, yard and sail stay upright while the hull rocks
  const mx = -2;
  ctx.strokeStyle = '#4a321c'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(mx, 2.4); ctx.lineTo(mx, -27); ctx.stroke();
  const sTop = -24, sBot = -7, hw = war ? 12.5 : 10.5;
  ctx.strokeStyle = '#4a321c'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(mx - hw - 1, sTop + 1); ctx.lineTo(mx + hw + 1, sTop + 1); ctx.stroke();
  const bill = Math.sin(time * 1.6) * (0.6 + 0.9 * mv0);
  ctx.beginPath();
  ctx.moveTo(mx - hw, sTop);
  ctx.quadraticCurveTo(mx - hw - 3 + bill, sTop + 8, mx - hw + 1.5, sBot);
  ctx.quadraticCurveTo(mx + 1, sBot + 2.2, mx + hw - 1.5, sBot);
  ctx.quadraticCurveTo(mx + hw + 3 + bill, sTop + 8, mx + hw, sTop);
  ctx.closePath();
  ctx.fillStyle = war ? lg(ctx, mx - hw, sTop, mx + hw, sBot, team.light, team.main) : lg(ctx, mx - hw, sTop, mx + hw, sBot, '#f6eedb', '#c9b68a');
  ctx.fill(); ink(ctx, 1.4);
  // cloth folds
  ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(mx - 4, sTop + 2); ctx.quadraticCurveTo(mx - 6 + bill, sTop + 9, mx - 4, sBot - 1);
  ctx.moveTo(mx + 4, sTop + 2); ctx.quadraticCurveTo(mx + 6 + bill, sTop + 9, mx + 4, sBot - 1);
  ctx.stroke();
  if (war) {
    ctx.fillStyle = 'rgba(243,212,136,0.92)'; rr(ctx, mx - hw + 2.5, sTop + 5.6, hw * 2 - 5, 2, 1); ctx.fill();
    ctx.fillStyle = team.dark; ctx.beginPath(); ctx.arc(mx, sTop + 12.2, 3.1, 0, 6.283); ctx.fill(); ink(ctx, 0.95);
    ctx.fillStyle = team.light; ctx.beginPath(); ctx.arc(mx, sTop + 12.2, 1.3, 0, 6.283); ctx.fill();
    const fw = Math.sin(time * 4.4) * 1.4;
    ctx.fillStyle = team.light; ctx.beginPath(); ctx.moveTo(mx, -31); ctx.quadraticCurveTo(mx + 5, -30 + fw, mx + 10.5, -28.4); ctx.lineTo(mx, -26.2); ctx.closePath(); ctx.fill(); ink(ctx, 1);
  } else {
    // small team band on the plain sails
    ctx.fillStyle = team.main; rr(ctx, mx - hw + 2.5, sTop + 7, hw * 2 - 5, 2.6, 1); ctx.fill();
    ctx.fillStyle = team.light; ctx.fillRect(mx - 1.2, sTop + 7, 2.4, 2.6);
  }
  ctx.restore();
}

// ---------------------------------------------------------------- ENTRY
export function drawUnitArt(ctx, u, def, p, time, anim) {
  if (!u) return;
  const team = teamOf(p);
  const cls = (def && def.cls) || 'infantry';
  const type = u.type || '';
  const facing = (typeof u.facing === 'number' && isFinite(u.facing)) ? u.facing : 0;
  // Every animation phase runs on the real frame clock plus a fixed per-unit offset: units never move
  // in lockstep, idle units stay calm, and animations keep their speed when the game speed changes.
  const t = (time || 0) + hash01(u.id || 0, 3) * 6.283;
  // anim comes from the renderer: move = smoothed walking speed 0..1, atk = progress 0..1 of an attack
  // blow, roll = distance travelled (turns the wheels of carts and siege engines).
  const mv = anim ? Math.max(0, Math.min(1, anim.move || 0)) : 0;
  const atk = anim ? Math.max(0, Math.min(1, anim.atk || 0)) : 0;
  const roll = anim ? (anim.roll || 0) : 0;
  ctx.save();
  ctx.lineJoin = 'round';
  try {
    if (cls === 'naval') drawShip(ctx, u, def, team, t, type, mv);
    else if (cls === 'trade') drawCart(ctx, u, def, team, t, facing, mv, roll);
    else if (cls === 'siege') drawSiege(ctx, u, def, team, t, facing, type, mv, atk, roll);
    else if (cls === 'cavalry') drawCavalry(ctx, u, def, team, t, facing, type, mv, atk);
    else if (cls === 'archer' || cls === 'archerr') drawArcher(ctx, u, def, team, t, facing, type, mv, atk);
    else if (cls === 'villager' || cls === 'worker' || (def && def.villager)) drawVillager(ctx, u, def, team, t, facing, mv);
    else drawInfantry(ctx, u, def, team, t, facing, type, mv, atk);
  } catch (e) {
    // never break the frame loop because of one sprite
    if (typeof console !== 'undefined') console.error('unitart', u.type, e);
  }
  ctx.restore();
}

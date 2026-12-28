// Generates the interface icons of Caldrith (assets/icons/*.svg).
// Every icon is drawn here from simple geometric shapes made for this project.
// They are plain white masks on a 512x512 canvas; the interface colours them with CSS.
// Run: node tools/makeicons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets/icons');

// ---------- drawing helpers ----------
const line = (x1, y1, x2, y2, w = 32) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#fff" stroke-width="${w}" stroke-linecap="round"/>`;
const pl = (d, w = 32) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const sf = (d) => `<path d="${d}" fill="#fff"/>`;
const ci = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff"/>`;
const rg = (cx, cy, r, w = 32) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#fff" stroke-width="${w}"/>`;
const rc = (x, y, w, h, rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="#fff"/>`;
const ro = (x, y, w, h, rx = 0, sw = 30) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="none" stroke="#fff" stroke-width="${sw}" stroke-linejoin="round"/>`;
const pg = (pts) => `<polygon points="${pts}" fill="#fff"/>`;
const el = (cx, cy, rx, ry, rot = 0) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${rot} ${cx} ${cy})" fill="#fff"/>`;
const g = (t, b) => `<g transform="${t}">${b}</g>`;
const wrap = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="#ffffff">${body}</svg>\n`;

function star(cx, cy, R, n = 5, inner = 0.42) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    const r = i % 2 ? R * inner : R;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return pg(pts.join(' '));
}

// ---------- shared original glyphs ----------
const sword = (cx, cy, L, rot) => g(`rotate(${rot} ${cx} ${cy})`,
  sf(`M${cx - 13} ${cy + L * 0.62} H${cx + 13} V${cy - L * 0.72} L${cx} ${cy - L} L${cx - 13} ${cy - L * 0.72} Z`) +
  rc(cx - L * 0.34, cy + L * 0.62, L * 0.68, 26, 12) +
  rc(cx - 11, cy + L * 0.62 + 30, 22, L * 0.36, 10) +
  ci(cx, cy + L * 0.62 + 30 + L * 0.36 + 6, 22));
const crossedSwords = () => sword(256, 256, 172, 42) + sword(256, 256, 172, -42);
const shieldPath = 'M256 64 L420 112 V268 C420 356 342 428 256 454 C170 428 92 356 92 268 V112 Z';
const shieldS = () => sf(shieldPath);
const shieldO = () => pl(shieldPath, 34);
const crownGlyph = () => sf('M88 388 L64 150 L176 246 L256 96 L336 246 L448 150 L424 388 Z') +
  ci(64, 140, 26) + ci(256, 86, 30) + ci(448, 140, 26) + rc(92, 398, 328, 46, 12);
const scalesGlyph = () => line(256, 112, 256, 444, 30) + line(116, 172, 396, 172, 28) + ci(256, 108, 30) +
  line(188, 448, 324, 448, 32) + line(150, 184, 150, 296, 14) + line(362, 184, 362, 296, 14) +
  sf('M84 300 a66 66 0 0 0 132 0 Z') + sf('M296 300 a66 66 0 0 0 132 0 Z');
const wheatGlyph = () => line(256, 456, 256, 216, 26) +
  el(256, 92, 18, 42, 0) + el(222, 142, 18, 40, -32) + el(290, 142, 18, 40, 32) +
  el(222, 196, 18, 40, -32) + el(290, 196, 18, 40, 32) +
  el(222, 250, 18, 40, -32) + el(290, 250, 18, 40, 32) +
  pl('M236 400 C200 380 170 380 140 396', 18) + pl('M276 400 C312 380 342 380 372 396', 18);
const treeGlyph = () => rc(228, 310, 56, 140, 12) +
  ci(256, 184, 100) + ci(168, 250, 74) + ci(344, 250, 74) + ci(256, 292, 78);
const personGlyph = () => ci(256, 140, 70) + sf('M116 450 C116 332 176 262 256 262 C336 262 396 332 396 450 Z');
const flagGlyph = () => line(158, 76, 158, 452, 26) + sf('M174 104 H410 L364 178 L410 252 H174 Z') + ci(158, 454, 24);
const flameGlyph = () => sf('M256 56 C304 150 392 200 392 310 C392 396 330 456 256 456 C182 456 120 396 120 310 C120 250 160 210 190 168 C196 220 220 238 238 238 C232 172 240 110 256 56 Z');
const anvilGlyph = (cx = 256, cy = 256, sc = 1) => g(`translate(${cx - 256 * sc} ${cy - 256 * sc}) scale(${sc})`,
  sf('M92 150 H420 C412 196 380 212 330 216 L316 222 L302 328 H372 V380 H140 V328 H210 L196 222 L182 216 C132 212 100 196 92 150 Z'));
const axeGlyph = (rot = 0) => g(`rotate(${rot} 256 256)`,
  line(188, 456, 330, 76, 28) +
  sf('M292 92 C366 96 426 140 446 214 C382 240 306 232 268 198 Z') +
  sf('M322 110 C300 130 282 140 260 146 L280 190 C310 176 330 150 334 122 Z'));
const gem = (cx, cy, r) => sf(`M${cx} ${cy - r} L${cx + r * 0.82} ${cy - r * 0.12} L${cx} ${cy + r} L${cx - r * 0.82} ${cy - r * 0.12} Z`);
const wheel = (cx, cy, r, sw = 36) => rg(cx, cy, r, sw) + ci(cx, cy, r * 0.32);
const shieldSplit = () => sf(shieldPath) + g('translate(0 -14)', '');
const horseHead = () => sf('M168 456 H402 V406 C402 332 372 288 320 262 L346 158 L290 104 L284 150 C236 158 190 198 164 260 L108 302 L156 326 C150 342 134 358 122 372 L170 398 Z');
const shipHull = () => sf('M52 286 H460 C434 372 354 422 256 422 C158 422 78 372 52 286 Z');
const sail = (x, top, w, h) => sf(`M${x - w / 2} ${top} Q${x} ${top - 14} ${x + w / 2} ${top} V${top + h} Q${x} ${top + h + 14} ${x - w / 2} ${top + h} Z`) + line(x - w / 2 - 16, top, x + w / 2 + 16, top, 18);
const bowGlyph = (cx, cy, R, flip = 1) => pl(`M${cx} ${cy - R} C${cx + R * 1.15 * flip} ${cy - R * 0.5} ${cx + R * 1.15 * flip} ${cy + R * 0.5} ${cx} ${cy + R}`, 34) +
  line(cx, cy - R, cx, cy + R, 14);
const arrowGlyph = (x1, y1, x2, y2, w = 20) => {
  const a = Math.atan2(y2 - y1, x2 - x1), h = 64;
  const hx = x2 - Math.cos(a) * h, hy = y2 - Math.sin(a) * h;
  const hw = Math.max(48, w * 1.15);
  const px = Math.cos(a + Math.PI / 2) * hw, py = Math.sin(a + Math.PI / 2) * hw;
  return line(x1, y1, hx + Math.cos(a) * 6, hy + Math.sin(a) * 6, w) + pg(`${x2.toFixed(1)},${y2.toFixed(1)} ${(hx + px).toFixed(1)},${(hy + py).toFixed(1)} ${(hx - px).toFixed(1)},${(hy - py).toFixed(1)}`);
};
const halfDisc = (cx, cy, r) => sf(`M${cx - r} ${cy} a${r} ${r} 0 0 0 ${r * 2} 0 Z`);
const towerWithFlag = () => rc(146, 212, 220, 232, 8) + rc(122, 170, 46, 62, 8) + rc(233, 170, 46, 62, 8) + rc(344, 170, 46, 62, 8) +
  ro(196, 308, 64, 136, 28, 26) + line(256, 212, 256, 70, 18) + sf('M266 74 H392 L356 112 L392 150 H266 Z');
const houseGlyph = (sc = 1, dx = 0, dy = 0) => g(`translate(${dx} ${dy}) scale(${sc})`,
  sf('M60 250 L256 82 L452 250 Z') + rc(112, 244, 288, 200, 10));
const towerOutline = (x, y, w, h) => ro(x, y, w, h, 6, 32);
const fortTower = () => rc(136, 226, 240, 214, 8) + rc(112, 170, 52, 68, 8) + rc(230, 170, 52, 68, 8) + rc(348, 170, 52, 68, 8) +
  pl('M256 300 V370 M204 440 V392 a52 52 0 0 1 104 0 V440', 22);
const helmDome = () => pl('M130 356 V300 a126 126 0 0 1 252 0 V356', 38) + pl('M120 150 C140 62 372 62 392 150', 36) +
  line(256, 238, 256, 450, 30);
const sunGlyph = () => ci(256, 256, 86) + [0, 45, 90, 135, 180, 225, 270, 315].map(a => {
  const r = a * Math.PI / 180;
  return line(256 + Math.cos(r) * 130, 256 + Math.sin(r) * 130, 256 + Math.cos(r) * 190, 256 + Math.sin(r) * 190, 32);
}).join('');
const gear = (cx = 256, cy = 256, R = 148, teeth = 8) => {
  let s = rg(cx, cy, R * 0.66, 42);
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * 360;
    s += g(`rotate(${a} ${cx} ${cy})`, rc(cx - 30, cy - R - 8, 60, 62, 8));
  }
  return s;
};
const openBook = () => pl('M256 156 C210 112 128 112 84 134 V404 C128 382 210 382 256 426 C302 382 384 382 428 404 V134 C384 112 302 112 256 156 Z', 32) +
  line(256, 156, 256, 426, 22);
const temple = () => sf('M256 70 L458 424 H54 Z') + rg(392, 120, 42, 22);
const hammerGlyph = (rot = 0) => g(`rotate(${rot} 256 256)`,
  line(256, 200, 256, 464, 34) + rc(118, 96, 276, 124, 22));

// ---------- the 162 icons ----------
const I = {};

// resources, animals, nature
I.food = () => wheatGlyph();
I.wood = () => g('rotate(-12 256 256)', rc(70, 168, 330, 84, 42) + rg(104, 210, 44, 22)) +
  g('rotate(10 256 256)', rc(110, 276, 330, 84, 42) + rg(404, 318, 44, 22));
I.gold = () => rg(176, 332, 76, 30) + rg(336, 300, 76, 30) + rg(248, 190, 76, 30) + line(248, 116, 248, 264, 20);
I.stone = () => ro(84, 300, 164, 124, 16, 30) + ro(264, 300, 164, 124, 16, 30) + ro(174, 162, 164, 124, 16, 30);
I.pop = () => personGlyph();
I.tree = () => treeGlyph();
I.berries = () => rg(150, 330, 70, 26) + rg(256, 370, 70, 26) + rg(362, 330, 70, 26) + pl('M150 260 C150 170 256 120 256 120 C256 120 362 170 362 260', 28) + line(256, 120, 256, 250, 20);
I.fish = () => sf('M92 256 C150 170 290 160 372 256 C290 352 150 342 92 256 Z') + pg('84,256 30,186 30,326') + sf('M236 176 L280 118 L300 196 Z') + ci(310, 232, 16);
I.boar = () => sf('M256 88 C346 88 416 158 416 262 C416 350 372 430 256 430 C140 430 96 350 96 262 C96 158 166 88 256 88 Z') +
  pg('120,150 96,60 190,112') + pg('392,150 416,60 322,112') + line(150, 372, 190, 320, 22) + line(362, 372, 322, 320, 22);
I.deer = () => sf('M196 200 L256 84 L316 200 L256 440 Z') + line(214, 150, 120, 70, 26) + line(120, 70, 70, 84, 22) + line(122, 70, 134, 26, 22) +
  line(298, 150, 392, 70, 26) + line(392, 70, 442, 84, 22) + line(390, 70, 378, 26, 22);
I.wolf = () => sf('M256 120 L340 180 L390 70 L420 190 L440 280 L340 420 L256 456 L172 420 L72 280 L92 190 L122 70 L172 180 Z') + line(190, 400, 206, 350, 22) + line(322, 400, 306, 350, 22);
I.carcass = () => ci(190, 190, 108) + line(250, 250, 420, 420, 44) + ci(452, 442, 36) + ci(406, 466, 34);

// interface
I.check = () => pl('M96 270 L208 382 L420 140', 58);
I.cancel = () => line(120, 120, 392, 392, 54) + line(392, 120, 120, 392, 54);
I.plus = () => line(256, 100, 256, 412, 52) + line(100, 256, 412, 256, 52);
I.back = () => arrowGlyph(440, 256, 76, 256, 44);
I.cog = () => gear();
I.info = () => rg(256, 256, 172, 36) + ci(256, 168, 24) + line(256, 236, 256, 356, 38);
I.lock = () => rc(140, 226, 232, 206, 28) + pl('M184 232 V176 a72 72 0 0 1 144 0 V232', 36);
I.save = () => ro(88, 88, 336, 336, 30, 34) + rc(160, 88, 140, 92, 0) + ro(146, 288, 220, 110, 16, 28);
I.load = () => pl('M72 420 V150 H212 L252 196 H440 V420 Z', 34);
I.delete = () => line(92, 156, 420, 156, 34) + pl('M196 156 V104 H316 V156', 28) + pl('M134 172 L162 448 H350 L378 172', 32) + line(216, 230, 222, 392, 24) + line(296, 230, 290, 392, 24);
I.fullscreen = () => pl('M72 180 V72 H180 M332 72 H440 V180 M440 332 V440 H332 M180 440 H72 V332', 40);
I.rotate = () => pl('M400 256 A144 144 0 1 1 344 148', 44) + pg('434,300 372,214 316,300') ;
I.dice = () => ro(92, 92, 328, 328, 46, 34) + ci(180, 180, 28) + ci(332, 180, 28) + ci(256, 256, 28) + ci(180, 332, 28) + ci(332, 332, 28);
I.language = () => ro(72, 104, 368, 228, 52, 34) + pl('M158 330 L140 438 L262 332', 30) + line(156, 182, 356, 182, 26) + line(156, 248, 300, 248, 26);
I.play = () => pg('146,90 430,256 146,422');
I.pause = () => rc(140, 104, 76, 304, 16) + rc(296, 104, 76, 304, 16);
I.stop = () => rc(108, 108, 296, 296, 26);
// 2.2.0: town bell and map ping
I.bell = () => pl('M256 58 C318 58 352 106 352 190 C352 282 382 328 430 356 L430 392 L82 392 L82 356 C130 328 160 282 160 190 C160 106 194 58 256 58 Z', 30) + rc(58, 388, 396, 40, 20) + ci(256, 462, 32) + line(256, 150, 256, 320, 22);
I.ping = () => rg(256, 256, 176, 30) + rg(256, 256, 92, 30) + ci(256, 256, 34) + line(256, 44, 256, 92, 28) + line(256, 420, 256, 468, 28) + line(44, 256, 92, 256, 28) + line(420, 256, 468, 256, 28);
I.quit = () => ro(96, 76, 214, 360, 18, 34) + line(238, 256, 440, 256, 38) + pl('M374 188 L446 256 L374 324', 38);
I.menu_single = () => sword(256, 250, 196, 0);
I.menu_multi = () => crossedSwords();
I.menu_skirmish = () => shieldO() + sword(256, 250, 190, 0);
I.menu_campaign = () => flagGlyph();
I.menu_editor = () => g('rotate(38 256 256)', ro(206, 70, 100, 292, 14, 28) + pg('206,362 306,362 256,452') + line(206, 136, 306, 136, 24));
I.menu_techtree = () => openBook();
I.menu_settings = () => gear();
I.menu_civs = () => crownGlyph();
I.menu_stats = () => line(76, 436, 436, 436, 32) + rc(112, 280, 76, 150, 16) + rc(218, 200, 76, 230, 16) + rc(324, 108, 76, 322, 16);
I.menu_exit = () => I.quit();
I.editor_select = () => pg('170,70 386,262 290,282 340,410 272,438 222,308 170,380');
I.editor_unit = () => personGlyph();
I.editor_building = () => houseGlyph();
I.editor_resource = () => gem(256, 256, 190);
I.editor_erase = () => g('rotate(-32 256 256)', ro(112, 176, 288, 160, 28, 34) + line(112, 256, 400, 256, 26)) + line(96, 446, 260, 446, 30);
I.editor_start = () => flagGlyph();
I.ally = () => rg(196, 256, 100, 36) + rg(316, 256, 100, 36);
I.peace = () => rg(256, 256, 180, 36) + line(256, 104, 256, 440, 32) + line(256, 262, 152, 402, 32) + line(256, 262, 360, 402, 32);
I.guard = () => shieldO() + ci(256, 240, 34);
I.stance = () => rg(256, 256, 130, 34) + line(256, 60, 256, 150, 32) + line(256, 362, 256, 452, 32) + line(60, 256, 150, 256, 32) + line(362, 256, 452, 256, 32) + ci(256, 256, 28);
I.formation = () => rc(92, 92, 136, 136, 20) + rc(284, 92, 136, 136, 20) + rc(92, 284, 136, 136, 20) + rc(284, 284, 136, 136, 20);
I.war = () => crossedSwords();
I.crown = () => crownGlyph();
I.ageup = () => line(256, 432, 256, 176, 46) + pl('M140 276 L256 156 L372 276', 46) + line(112, 448, 400, 448, 34);
I.research = () => pl('M196 84 H316 M216 84 V206 L122 392 a42 42 0 0 0 38 60 H352 a42 42 0 0 0 38 -60 L296 206 V84', 34);
I.build = () => g('rotate(38 256 256)', rc(222, 56, 68, 420, 12) + rc(110, 76, 292, 120, 22));
I.wonder = () => temple();
I.research = I.research;

// buildings
I.town_center = () => towerWithFlag();
I.house = () => houseGlyph();
I.storehouse = () => ro(84, 128, 344, 268, 22, 34) + line(116, 160, 396, 364, 26) + line(396, 160, 116, 364, 26);
I.farm = () => line(256, 300, 256, 458, 26) + el(204, 240, 34, 72, -38) + el(308, 240, 34, 72, 38) + el(256, 172, 30, 62, 0) +
  pl('M96 320 C140 292 180 292 202 310', 22) + pl('M416 320 C372 292 332 292 310 310', 22);
I.mill = () => pl('M196 448 L216 236 H296 L316 448 Z', 34) + line(256, 236, 256, 108, 24) +
  [[45, 0], [-45, 0], [135, 0], [-135, 0]].map(([a]) => g(`rotate(${a} 256 236)`, line(256, 236, 256, 84, 22) + rc(226, 56, 60, 76, 8))).join('') + ci(256, 236, 30);
I.lumber_camp = () => axeGlyph(-8) + rg(150, 420, 56, 26);
I.mining_camp = () => pl('M92 246 C170 132 342 132 420 246', 46) + line(256, 190, 256, 458, 34);
I.blacksmith = () => anvilGlyph(256, 256, 1) ;
I.market = () => sf('M64 164 H448 L424 260 H88 Z') + rc(88, 140, 336, 26, 8) + line(112, 268, 112, 448, 34) + line(400, 268, 400, 448, 34) + line(88, 366, 424, 366, 30) + ci(180, 316, 22) + ci(256, 316, 22) + ci(332, 316, 22);
I.dock = () => rg(256, 112, 46, 30) + line(256, 146, 256, 438, 34) + line(148, 216, 364, 216, 32) + pl('M104 318 C104 438 408 438 408 318', 36) + pg('104,318 70,270 138,270');
I.stable = () => pl('M132 448 V246 a124 124 0 0 1 248 0 V448', 48) + line(132, 404, 180, 404, 48) + line(332, 404, 380, 404, 48);
I.barracks = () => fortTower();
I.archery_range = () => rg(256, 256, 162, 38) + rg(256, 256, 78, 34) + ci(256, 256, 20) + arrowGlyph(60, 452, 300, 222, 22);
I.siege_workshop = () => wheel(256, 320, 130, 40) + line(256, 320, 256, 190, 26) + line(256, 320, 348, 256, 26) + line(256, 320, 164, 256, 26) + line(256, 320, 140, 396, 26);
I.watchtower = () => pl('M166 448 L184 240 H328 L346 448 Z', 34) + sf('M138 246 L256 106 L374 246 Z') + line(256, 300, 256, 364, 28);
I.fortified_tower = () => fortTower();
I.castle = () => rc(76, 300, 112, 152, 6) + rc(324, 300, 112, 152, 6) + rc(196, 232, 120, 220, 6) +
  rc(60, 262, 40, 50, 6) + rc(164, 262, 40, 50, 6) + rc(224, 190, 64, 52, 6) + rc(308, 262, 40, 50, 6) + rc(412, 262, 40, 50, 6) + sf('M236 150 L256 82 L276 150 Z');
I.palisade = () => [66, 196, 326].map(x => pg([`${x},448`, `${x},196`, `${x + 30},122`, `${x + 60},196`, `${x + 60},448`].join(' '))).join('');
I.stone_wall = () => ro(72, 140, 180, 92, 8, 26) + ro(264, 140, 180, 92, 8, 26) + ro(72, 258, 118, 92, 8, 26) + ro(204, 258, 180, 92, 8, 26) + ro(398, 258, 46, 92, 8, 26) + ro(72, 376, 44, 72, 8, 26) + ro(130, 376, 180, 72, 8, 26) + ro(324, 376, 118, 72, 8, 26);
I.gate = () => rc(84, 216, 84, 248, 6) + rc(344, 216, 84, 248, 6) + pl('M84 240 a172 172 0 0 1 344 0', 62) + line(168, 300, 344, 300, 42);
I.siege_tower = () => ro(140, 116, 232, 270, 8, 34) + rc(124, 76, 56, 56, 6) + rc(228, 76, 56, 56, 6) + rc(332, 76, 56, 56, 6) +
  line(170, 380, 342, 200, 24) + line(342, 380, 170, 200, 24) + rg(160, 430, 46, 30) + rg(352, 430, 46, 30);

// units
I.villager = () => ci(256, 168, 62) + sf('M148 154 L256 44 L364 154 Z') + sf('M176 464 C170 342 198 252 256 252 C314 252 342 342 336 464 Z') + line(408, 448, 408, 122, 22) + line(378, 122, 438, 122, 20) + line(390, 96, 408, 122, 16) + line(426, 96, 408, 122, 16);
I.spearman = () => line(122, 448, 372, 122, 26) + pg('408,72 418,156 332,142') + pl('M300 260 C360 270 396 320 396 372', 34);
I.swordsman = () => sword(256, 246, 198, 0);
I.heavy_infantry = () => g('translate(-28 22) scale(0.74)', shieldO()) + sword(380, 256, 150, 0);
I.elite_infantry = () => helmDome();
I.valdoria_warden = () => line(140, 456, 356, 70, 28) + sf('M274 132 C336 128 380 160 398 222 C342 246 282 236 256 200 Z') + pg('342,56 376,38 366,112');
I.kaldmark_ironbreaker = () => g('rotate(-10 256 256)', line(150, 456, 342, 70, 30)) +
  sf('M300 96 C368 96 422 132 446 190 C388 224 322 220 286 192 Z') + sf('M330 116 C310 134 292 142 268 148 L286 190 C318 178 338 154 342 124 Z') +
  sf('M262 100 C214 96 168 124 146 172 C200 200 252 196 286 170 Z');
I.grimhold_sentinel = () => shieldO() + rg(256, 240, 78, 30) + ci(256, 240, 26);
I.edenmoor_champion = () => pl('M132 404 C60 300 96 150 236 96', 34) + pl('M380 404 C452 300 416 150 276 96', 34) + star(256, 272, 96, 5, 0.45) +
  line(120, 300, 168, 264, 22) + line(112, 220, 170, 200, 22) + line(392, 300, 344, 264, 22) + line(400, 220, 342, 200, 22);
I.brammoor_colossus = () => ro(86, 196, 340, 232, 18, 30) + sf('M256 46 L446 196 H66 Z') + rg(148, 430, 46, 26) + rg(364, 430, 46, 26) +
  ci(256, 300, 48) + line(256, 212, 256, 420, 24) + rc(108, 208, 38, 92, 10) + rc(366, 208, 38, 92, 10);
I.sylvanor_stalker = () => bowGlyph(150, 256, 172, 1) + arrowGlyph(140, 256, 460, 256, 20) +
  sf('M336 344 C396 352 436 400 430 456 C366 448 326 404 336 344 Z') + line(342, 352, 420, 444, 12);
I.sovereign = () => crownGlyph() + ci(256, 250, 26) + gem(256, 344, 34);
I.archer = () => bowGlyph(150, 256, 172, 1) + arrowGlyph(140, 256, 460, 256, 20);
I.crossbowman = () => line(256, 112, 256, 452, 34) + pl('M104 214 C176 300 336 300 408 214', 34) + line(104, 214, 256, 302, 16) + line(408, 214, 256, 302, 16) + arrowGlyph(256, 330, 256, 66, 20);
I.longbowman = () => bowGlyph(126, 256, 190, 1) + arrowGlyph(118, 256, 468, 256, 20) + arrowGlyph(118, 190, 420, 128, 16);
I.elite_archer = () => rg(236, 276, 150, 38) + rg(236, 276, 70, 32) + ci(236, 276, 20) + arrowGlyph(474, 46, 264, 252, 24);
I.luminar_marksman = () => I.stance();
I.scout = () => horseHead();
I.light_cavalry = () => g('translate(-36 16) scale(0.8)', horseHead()) + line(430, 440, 430, 96, 22) + pg('430,44 462,112 398,112');
I.heavy_cavalry = () => g('translate(-56 26) scale(0.66)', horseHead()) + g('translate(370 310) scale(0.5) translate(-256 -256)', shieldO() + ci(256, 240, 44));
I.mounted_archer = () => g('translate(-46 18) scale(0.76)', horseHead()) + pl('M352 110 C456 180 456 300 352 366', 26) + line(352, 110, 352, 366, 12) + line(330, 236, 444, 236, 16);
I.aurelia_lancer = () => g('translate(-56 18) scale(0.72)', horseHead()) + line(430, 448, 404, 70, 22) + pg('404,36 436,96 372,96') + sf('M410 108 L470 130 L410 152 Z');
I.ravengard_rider = () => g('translate(-56 18) scale(0.72)', horseHead()) + line(398, 440, 430, 150, 22) + sf('M396 116 C436 122 466 150 474 196 C440 208 410 200 392 176 Z');
I.catapult = () => rg(148, 420, 52, 34) + rg(364, 420, 52, 34) + sf('M110 388 L250 214 L390 388 Z') + line(330, 386, 160, 120, 30) + ci(140, 104, 44);
I.battering_ram = () => sf('M64 226 L256 78 L448 226 Z') + rc(84, 250, 344, 66, 32) + ci(432, 283, 46) + rg(160, 392, 54, 34) + rg(352, 392, 54, 34);
I.trebuchet = () => line(256, 210, 126, 446, 30) + line(256, 210, 386, 446, 30) + line(102, 446, 410, 446, 30) + line(132, 116, 392, 260, 30) + rc(86, 76, 92, 86, 12) + ci(420, 332, 40) + line(392, 260, 420, 300, 14);
I.trade_cart = () => ro(108, 160, 290, 136, 18, 32) + line(400, 300, 462, 246, 26) + rg(160, 386, 60, 34) + rg(350, 386, 60, 34) + line(160, 386, 200, 178, 16);
I.fishing_boat = () => g('translate(0 30)', shipHull()) + line(250, 300, 250, 92, 20) + sf('M262 110 L392 286 H262 Z') + pl('M150 430 C110 452 84 452 56 436', 16);
I.transport_ship = () => g('translate(0 30)', shipHull()) + line(256, 300, 256, 66, 22) + sail(256, 92, 208, 140);
I.warship = () => g('translate(0 26)', shipHull()) + sf('M400 330 L500 372 L400 414 Z') + line(250, 300, 250, 66, 22) + sail(250, 90, 176, 120) +
  line(140, 330, 116, 420, 16) + line(190, 336, 166, 426, 16) + line(240, 338, 216, 430, 16);
I.advanced_warship = () => g('translate(0 26)', shipHull()) + sf('M400 330 L500 372 L400 414 Z') + line(190, 300, 190, 80, 20) + sail(190, 100, 132, 110) +
  line(340, 300, 340, 54, 20) + sail(340, 74, 150, 130) + line(118, 340, 98, 424, 16) + line(268, 340, 248, 424, 16);
I.trade_ship = () => g('translate(0 26)', shipHull()) + line(256, 300, 256, 62, 22) + sail(256, 86, 190, 110) + sail(256, 210, 140, 76);
I.thalassara_reaver = () => g('translate(0 26)', shipHull()) + line(256, 300, 256, 66, 22) + sf('M270 92 H408 L372 136 L408 180 H270 Z') + ci(330, 136, 24) +
  line(140, 330, 116, 420, 16) + line(372, 330, 396, 420, 16);

// civilizations
I.civ_aurelia = () => scalesGlyph();
I.civ_brammoor = () => anvilGlyph() + line(256, 60, 256, 112, 30) + star(256, 60, 34, 4, 0.38);
I.civ_edenmoor = () => treeGlyph();
I.civ_grimhold = () => shieldO() + ci(256, 236, 40);
I.civ_kaldmark = () => I.kaldmark_ironbreaker();
I.civ_luminar = () => sunGlyph();
I.civ_ravengard = () => sf('M256 120 C330 90 420 96 476 150 C440 170 412 190 396 218 C420 220 438 232 452 252 C404 262 364 252 334 228 C300 262 250 276 196 270 L100 334 L136 250 C104 228 84 190 84 140 C140 168 196 168 236 150 Z');
I.civ_sylvanor = () => g('translate(-34 22) scale(0.78) translate(54 36)', treeGlyph()) + bowGlyph(384, 300, 130, 1) + arrowGlyph(300, 300, 488, 240, 18);
I.civ_thalassara = () => line(256, 150, 256, 452, 32) + pl('M116 150 V220 a140 140 0 0 0 280 0 V150', 34) + line(256, 150, 256, 60, 34) + line(176, 236, 336, 236, 28);
I.civ_valdoria = () => wheatGlyph();

// technologies
I.t_abacus = () => ro(56, 128, 400, 256, 24, 30) + line(88, 192, 424, 192, 16) + line(88, 256, 424, 256, 16) + line(88, 320, 424, 320, 16) +
  ci(150, 192, 22) + ci(214, 192, 22) + ci(330, 192, 22) + ci(180, 256, 22) + ci(310, 256, 22) + ci(374, 256, 22) + ci(150, 320, 22) + ci(278, 320, 22) + ci(342, 320, 22);
I.t_anvil = () => anvilGlyph(256, 246, 0.98);
I.t_anvil_impact = () => anvilGlyph(170, 350, 0.68) + line(340, 96, 440, 46, 26) + line(356, 168, 468, 152, 26) + line(378, 240, 464, 272, 26);
I.t_arrow_flights = () => arrowGlyph(70, 448, 440, 96, 20) + arrowGlyph(70, 448, 430, 222, 20) + arrowGlyph(70, 448, 356, 342, 20);
I.t_arrowhead = () => pg('256,52 404,392 256,314 108,392') + line(256, 320, 256, 458, 32);
I.t_book_cover = () => ro(108, 68, 296, 376, 18, 34) + line(158, 72, 158, 440, 24) + rg(282, 256, 52, 26);
I.t_bracer = () => ro(88, 176, 336, 160, 52, 34) + ci(176, 256, 22) + ci(256, 256, 22) + ci(336, 256, 22) + line(124, 420, 388, 420, 22);
I.t_breastplate = () => sf('M150 96 C192 148 320 148 362 96 L424 150 C402 224 394 302 422 430 H90 C118 302 110 224 88 150 Z') + line(256, 176, 256, 300, 24);
I.t_brick_wall = () => ro(66, 118, 180, 92, 10, 26) + ro(270, 118, 176, 92, 10, 26) + ro(66, 232, 92, 92, 10, 26) + ro(184, 232, 180, 92, 10, 26) + ro(390, 232, 56, 92, 10, 26) + ro(66, 346, 180, 92, 10, 26) + ro(270, 346, 176, 92, 10, 26);
I.t_chain_mail = () => rg(168, 168, 68, 34) + rg(344, 168, 68, 34) + rg(168, 344, 68, 34) + rg(344, 344, 68, 34);
I.t_coins = () => rg(160, 340, 78, 30) + rg(336, 312, 78, 30) + rg(242, 184, 78, 30);
I.t_crosshair_arrow = () => rg(236, 276, 130, 34) + line(236, 66, 236, 146, 28) + line(60, 276, 140, 276, 28) + line(236, 406, 236, 486, 28) + arrowGlyph(236, 276, 430, 82, 24);
I.t_fire = () => flameGlyph();
I.t_gear_hammer = () => g('translate(-92 78) scale(0.62)', gear()) + g('rotate(38 360 190)', rc(330, 56, 60, 300, 14) + rc(252, 74, 216, 100, 20));
I.t_gold_mine = () => gem(256, 172, 120) + gem(134, 330, 92) + gem(380, 330, 92);
I.t_imperial_crown = () => crownGlyph();
I.t_knapsack = () => ro(136, 182, 240, 270, 76, 34) + pl('M164 282 C200 344 312 344 348 282', 28) + ro(230, 300, 52, 56, 10, 24) + pl('M196 182 C196 128 316 128 316 182', 26);
I.t_leather_armor = () => pl('M180 104 L112 158 L146 256 L184 236 V436 H328 V236 L366 256 L400 158 L332 104 C308 138 204 138 180 104 Z', 34) + line(256, 220, 256, 396, 20) + line(224, 262, 288, 262, 16) + line(224, 316, 288, 316, 16) + line(224, 370, 288, 370, 16);
I.t_locked_fortress = () => towerOutline(80, 180, 210, 270) + rc(52, 128, 54, 64, 6) + rc(158, 128, 54, 64, 6) + rc(264, 128, 54, 64, 6) + rc(306, 300, 150, 146, 22) + pl('M338 304 V252 a43 43 0 0 1 86 0 V304', 28);
I.t_metal_plate = () => rg(256, 256, 152, 44) + ci(256, 160, 20) + ci(256, 352, 20) + ci(160, 256, 20) + ci(352, 256, 20) + ci(256, 256, 30);
I.t_metal_scales = () => scalesGlyph();
I.t_mine_wagon = () => sf('M92 196 H420 L384 334 H128 Z') + rg(166, 408, 52, 34) + rg(346, 408, 52, 34) + ci(176, 148, 34) + ci(256, 124, 40) + ci(338, 148, 34);
I.t_plow = () => line(94, 132, 428, 216, 30) + rg(386, 322, 58, 30) + sf('M176 232 C272 252 330 330 314 446 H188 C216 350 204 300 138 276 Z');
I.t_saw = () => rg(124, 246, 74, 34) + sf('M196 178 L446 254 L196 330 Z') + line(420, 250, 462, 262, 20);
I.t_scroll_quill = () => ro(70, 152, 258, 250, 22, 32) + line(118, 220, 280, 220, 22) + line(118, 284, 244, 284, 22) +
  pl('M292 438 C376 384 420 280 420 84', 30).replace('stroke="#fff"', 'stroke="#fff"') + pl('M310 392 C280 360 250 350 214 360', 26) + pl('M336 336 C300 300 262 290 222 300', 26);
I.t_shaking_hands = () => line(76, 152, 236, 264, 58) + line(436, 152, 276, 264, 58) + rc(200, 244, 112, 96, 34) + line(206, 210, 206, 330, 0);
I.t_sharp_axe = () => axeGlyph(-6);
I.t_ship_wheel = () => rg(256, 256, 116, 34) + ci(256, 256, 40) +
  [0, 45, 90, 135, 180, 225, 270, 315].map(a => {
    const r = a * Math.PI / 180;
    return line(256 + Math.cos(r) * 130, 256 + Math.sin(r) * 130, 256 + Math.cos(r) * 190, 256 + Math.sin(r) * 190, 26) + ci(256 + Math.cos(r) * 208, 256 + Math.sin(r) * 208, 24);
  }).join('');
I.t_spell_book = () => openBook() + star(400, 84, 64, 4, 0.34) + line(92, 182, 214, 222, 22) + line(92, 250, 170, 276, 22) + line(298, 222, 420, 182, 22) + line(342, 276, 420, 250, 22);
I.t_stone_tower = () => towerOutline(176, 226, 160, 224) + sf('M130 236 L256 96 L382 236 Z') + line(256, 304, 256, 372, 28);
I.t_swordman = () => ci(220, 150, 62) + sf('M118 440 C118 330 164 256 220 256 C276 256 322 330 322 440 Z') + line(404, 436, 404, 96, 24) + pg('404,44 436,112 372,112') + line(354, 346, 454, 346, 22);
I.t_tattered_banner = () => line(150, 76, 150, 454, 28) + sf('M170 108 H406 L362 168 L414 228 L356 288 L404 348 H170 Z');
I.t_village = () => g('translate(-14 6)', sf('M60 250 L256 82 L452 250 Z') + rc(112, 244, 288, 200, 10)) +
  g('translate(-176 156) scale(0.52)', sf('M60 250 L256 82 L452 250 Z') + rc(112, 244, 288, 200, 10)) +
  g('translate(150 156) scale(0.52)', sf('M60 250 L256 82 L452 250 Z') + rc(112, 244, 288, 200, 10));
I.t_watchtower = () => I.watchtower();
I.t_war_pick = () => pl('M100 232 C160 124 340 112 436 196', 46) + line(246, 176, 300, 458, 36);
I.t_wheat = () => wheatGlyph();
I.t_wheelbarrow = () => rg(146, 384, 62, 36) + sf('M168 196 H456 L414 326 H192 Z') + line(200, 326, 86, 448, 30) + line(414, 326, 464, 260, 28);
I.t_wood_axe = () => axeGlyph(180);
I.t_wooden_fence = () => line(64, 222, 448, 222, 26) + line(64, 334, 448, 334, 26) +
  [66, 196, 326].map(x => pg([`${x},440`, `${x},196`, `${x + 28},128`, `${x + 56},196`, `${x + 56},440`].join(' '))).join('');

// check that the list matches the files in assets/icons
const files = fs.readdirSync(OUT).filter(f => f.endsWith('.svg')).map(f => f.slice(0, -4)).sort();
const keys = Object.keys(I).sort();
const missing = files.filter(f => !keys.includes(f));
const extra = keys.filter(k => !files.includes(k));
if (missing.length || extra.length) {
  console.error('icon name mismatch. missing:', missing, 'extra:', extra);
  process.exit(1);
}
for (const k of keys) {
  const fn = I[k];
  if (typeof fn !== 'function') { console.error('not a function:', k); process.exit(1); }
  const body = fn();
  if (/NaN|undefined/.test(body)) { console.error('bad shape in', k); process.exit(1); }
  fs.writeFileSync(path.join(OUT, k + '.svg'), wrap(body));
}
console.log(`wrote ${keys.length} icons to assets/icons`);

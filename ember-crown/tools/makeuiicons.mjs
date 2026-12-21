// Generates the Grand Strategy interface icon set (assets/ui/*.svg).
// One coherent engraving-style line family on a 24x24 grid, 1.7 stroke, round caps.
// Icons are white alpha masks; the interface colours them through currentColor.
// Run: node tools/makeuiicons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets', 'ui');
fs.mkdirSync(OUT, { recursive: true });

const P = (d, extra = '') => `<path d="${d}" ${extra}/>`;
const C = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;
const L = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
const R = (x, y, w, h, rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;

const icons = {
  crown: P('M3 18h18M4.5 16.5 3.5 7.5l5 4L12 4l3.5 7.5 5-4-1 9z') + C(12, 3.4, 0.9),
  scales: P('M12 3v18M6 21h12M4 7h16M5 7l-3 7h6zM19 7l-3 7h6z') + P('M8.5 5.5h7'),
  throne: P('M7 21v-9M17 21v-9M6 12V7a6 6 0 0 1 12 0v5M5 12h14M9 21h6M9 8h6M12 5v5'),
  knight: P('M7 21h11l-1-4-5-2 2-4c1.6-3.3.2-6-2.7-6-2.8 0-4.7 1.8-4.3 5.2L4 13l3 2 1.5 2z') + P('M10.5 5.8h2.3'),
  star: P('M12 2.8l2.8 5.8 6.4.9-4.6 4.5 1.1 6.4L12 17.4l-5.7 3 1.1-6.4L2.8 9.5l6.4-.9z'),
  focus: C(12, 12, 7.5) + C(12, 12, 3) + P('M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4'),
  coins: `<ellipse cx="9" cy="8" rx="6.5" ry="3"/>` + P('M2.5 8v4c0 1.7 2.9 3 6.5 3s6.5-1.3 6.5-3V8M2.5 12v4c0 1.7 2.9 3 6.5 3 1 0 2-.1 2.9-.3') + C(15.5, 15.5, 5.5) + P('M15.5 12.8v5.4M13.6 14.2h3.8'),
  coin: C(12, 12, 8.5) + P('M12 6.5l4.6 5.5-4.6 5.5L7.4 12z') + C(12, 12, 1.4),
  hammer: P('M14.5 3.5l6 6-3 3-6-6zM11.8 8.2 3.5 16.5l4 4 8.3-8.3M3 21l2 2'),
  trade: P('M3 8h16M15 4l4 4-4 4M21 16H5M9 12l-4 4 4 4'),
  book: P('M12 6.5C10 4.8 6.8 4.5 3 5.5v13c3.8-1 7-.7 9 1 2-1.7 5.2-2 9-1v-13c-3.8-1-7-.7-9 1zM12 6.5v13') + P('M6 9h3M6 12h3M15 9h3'),
  envelope: R(2.5, 5, 19, 14, 1.5) + P('M3 6.5l9 7 9-7M3 18l6.5-6.5M21 18l-6.5-6.5'),
  swords: P('M4 4l11.5 11.5M3 8l4.5-4.5 2 2L5 10zM4 4l1-1M20 4L8.5 15.5M21 8l-4.5-4.5-2 2L19 10zM20 4l-1-1M7 14l3 3M17 14l-3 3M4.5 19.5 7 17M19.5 19.5 17 17'),
  anchor: C(12, 4.5, 2) + P('M12 6.5V21M8 10h8M4 14c1.5 4.2 4.5 6.5 8 6.5s6.5-2.3 8-6.5M2.5 13.5 4 16l2-2M21.5 13.5 20 16l-2-2'),
  wagon: P('M2.5 6h15l3 5v5H2.5zM2.5 11h18M7 16l-2 4M14 16l2 4') + C(7, 17.5, 2.3) + C(16, 17.5, 2.3),
  people: C(8.5, 7.5, 3) + P('M2.5 20c0-4 2.5-6.5 6-6.5s6 2.5 6 6.5') + C(16.5, 8.5, 2.5) + P('M15.5 13.7c3.5-.4 6 1.8 6 5.3'),
  lyre: P('M6 20c-3-4-3-10 0-14M18 20c3-4 3-10 0-14M6 6c2 1 4 1 6 0 2 1 4 1 6 0M8 7.5v11M12 7v12M16 7.5v11M6 20h12M7 17h10'),
  temple: P('M2.5 9 12 3.5 21.5 9zM4 9v9M8.5 9v9M15.5 9v9M20 9v9M2.5 21h19M4 18h16M9.5 9v9M14.5 9v9'),
  eye: P('M2 12c3.5-5 6.8-7.2 10-7.2S18.5 7 22 12c-3.5 5-6.8 7.2-10 7.2S5.5 17 2 12z') + C(12, 12, 3.1),
  chart: P('M3 3v18h18M7 17v-5M11.5 17V7M16 17v-8M20 17v-3'),
  hourglass: P('M5.5 3h13M5.5 21h13M7 3c0 4.2 2.5 6.5 5 8 2.5-1.5 5-3.8 5-8M7 21c0-4.2 2.5-6.5 5-8 2.5 1.5 5 3.8 5 8M10.5 18.5h3'),
  seal: P('M12 2.5l2.3 1.7 2.8-.2.9 2.7 2.5 1.4-.8 2.7.8 2.7-2.5 1.4-.9 2.7-2.8-.2L12 18.3l-2.3-1.7-2.8.2-.9-2.7-2.5-1.4.8-2.7-.8-2.7 2.5-1.4.9-2.7 2.8.2z') + C(12, 10.5, 2.7) + P('M9 19l-1.5 3 4.5-1.5 4.5 1.5L15 19'),
  wheat: P('M12 21V7M12 7c-2.5 0-3.5-1.5-3.5-3.5C10.5 3.5 12 5 12 7zM12 7c2.5 0 3.5-1.5 3.5-3.5C13.5 3.5 12 5 12 7zM12 11c-2.5 0-3.5-1.5-3.5-3.5M12 11c2.5 0 3.5-1.5 3.5-3.5M12 15c-2.5 0-3.5-1.5-3.5-3.5M12 15c2.5 0 3.5-1.5 3.5-3.5M12 18c1.8 0 2.8-1 3-2.5M12 18c-1.8 0-2.8-1-3-2.5M12 13c1.5 1.5 2.8 2.2 4.5 2.2'),
  timber: P('M4 17 16 5l4 4L8 21z') + `<ellipse cx="18.5" cy="6.5" rx="2.4" ry="2.4"/>` + P('M10 12l3 3M13 9l3 3'),
  stone: P('M3 9l6-4 6 2 6-3v12l-6 5-6-3-6 4zM9 5v11M15 7v13M3 9l6 4 6-2 6-3M9 16l6-2'),
  iron: P('M3 9h7l2-3h5l4 5v5H8zM7 16v3M16 16v3M5 11h12'),
  shield: P('M12 2.5 20 5.5v6.8c0 4.8-3.2 7.8-8 9.2-4.8-1.4-8-4.4-8-9.2V5.5z') + P('M12 6v12'),
  sword: P('M5 19 18.5 5.5M15.5 4.5 19.5 4l-.5 4M4 15l5 5M3 21l3-3'),
  flag: P('M6 21V3M6 4h12l-2.5 4L18 12H6'),
  scroll: P('M6 4h12v15a2 2 0 0 0 2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 8h7M8 12h7M8 16h5M6 4a2 2 0 1 0 0 4M18 19a2 2 0 1 1 0 4'),
  play: P('M7 4.5 19 12 7 19.5z'),
  pause: P('M7 4v16M17 4v16'),
  speed: P('M4 6l6 6-6 6M12 6l6 6-6 6'),
  map2d: P('M2.5 6 8.5 4l7 2 6-2v14l-6 2-7-2-6 2zM8.5 4v14M15.5 6v14'),
  map3d: P('M2 19 8 8l4 5 3-4 7 10zM8 8l-1-3 4 1M15 9l1-3 4 1M6 21h12'),
  bell: P('M6 16V10a6 6 0 0 1 12 0v6l2 2H4zM10 20a2.2 2.2 0 0 0 4 0M12 3v1.5'),
  save: P('M4 3h12l4 4v14H4zM8 3v6h8V3M8 21v-7h8v7'),
  help: C(12, 12, 9) + P('M9.3 9.2A2.8 2.8 0 0 1 14.8 10c0 2-2.8 2.1-2.8 4M12 17.4v.2'),
  settings: C(12, 12, 3.2) + P('M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8') + C(12, 12, 6.2),
  close: P('M5 5l14 14M19 5 5 19'),
  search: C(10.5, 10.5, 6.5) + P('M15.5 15.5 21 21'),
  plus: P('M12 4v16M4 12h16'),
  minus: P('M4 12h16'),
  home: P('M3 11.5 12 3l9 8.5M5.5 10v10h13V10M10 20v-6h4v6'),
  borders: P('M4 4h16v16H4zM4 9.5h16M4 14.5h16M9.5 4v16M14.5 4v16', 'stroke-dasharray="2.2 2.8"'),
  tag: P('M3 3h8l10 10-8 8L3 11z') + C(7.5, 7.5, 1.4),
  chevronDown: P('M5 8.5 12 15.5 19 8.5'),
  chevronRight: P('M8.5 5 15.5 12 8.5 19'),
  chevronLeft: P('M15.5 5 8.5 12 15.5 19'),
  clock: C(12, 12, 9) + P('M12 7v5.5l3.8 2.2'),
  check: P('M4 12.5 9.5 18 20 6'),
  lock: R(5, 10.5, 14, 10, 1.5) + P('M8 10.5V7a4 4 0 0 1 8 0v3.5M12 14.5v2.5'),
  alert: P('M12 3 22 20H2zM12 9v5M12 16.8v.2'),
  flame: P('M12 2.8c1 3.7 5.2 5.5 5.2 11a5.2 5.2 0 0 1-10.4 0c0-2.8 1.4-4 2.1-4.8.3 2 1.3 2.8 2 2.8-.6-3.6.2-6.4 1.1-9z'),
  arrowUp: P('M12 20V4M6 10l6-6 6 6'),
  arrowDown: P('M12 4v16M6 14l6 6 6-6'),
  arrowRight: P('M4 12h16M14 6l6 6-6 6'),
  compass: C(12, 12, 9) + P('M15.8 8.2l-2.2 5.4-5.4 2.2 2.2-5.4z'),
  crownSmall: P('M5 16h14M5 16l-1-7 4.5 3.5L12 6l3.5 6.5L20 9l-1 7'),
  scrollSmall: P('M6 4h12v13H6zM8.5 8h7M8.5 12h7'),
  laurel: P('M12 21c-6-3-8.5-8-7.5-14 4 .5 6.5 2.7 7.5 6 1-3.3 3.5-5.5 7.5-6 1 6-1.5 11-7.5 14zM12 21V9'),
};

for (const [name, body] of Object.entries(icons)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</svg>\n`;
  fs.writeFileSync(path.join(OUT, name + '.svg'), svg);
}
console.log(`Wrote ${Object.keys(icons).length} interface icons to ${OUT}`);

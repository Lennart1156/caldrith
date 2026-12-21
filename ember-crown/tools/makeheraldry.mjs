// Generates original heraldic coats of arms for the eight Grand Strategy realms (assets/heraldry/*.svg).
// Flat, hand-built vector armory: shield, metal border, field and historical-style charges.
// Run: node tools/makeheraldry.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets', 'heraldry');
fs.mkdirSync(OUT, { recursive: true });

const SHIELD = 'M10 8 H110 V76 C110 106 86 126 60 136 C34 126 10 106 10 76 Z';
const SHIELD_D = 'M9 7 H112 V76 C112 107 87 128 60 138 C33 128 8 107 8 76 Z';

const castle = (fill, x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})" fill="${fill}">
  <path d="M-18 22 V-12 H-12 V-5 H-6 V-12 H0 V-5 H6 V-12 H12 V-5 H18 V-12 H24 V22 Z"/>
  <rect x="-4" y="8" width="8" height="14" rx="4" fill="#1b1510"/>
  <rect x="-15" y="-2" width="5" height="8" rx="2" fill="#1b1510"/><rect x="10" y="-2" width="5" height="8" rx="2" fill="#1b1510"/>
</g>`;
const lion = (fill, x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})" fill="${fill}">
  <path d="M-8-22 C0-28 10-24 12-15 C20-19 27-11 25-2 C31 0 35 6 33 12 C39 14 42 20 38 26 L30 22 C28 30 19 30 14 25 L14 34 L6 34 L4 25 C-2 27-8 25-11 20 L-20 25 L-25 18 L-13 9 C-17 2-15-8-8-10 Z"/>
  <circle cx="17" cy="-8" r="2.4" fill="#1b1510"/>
  <path d="M20-13 C27-20 34-20 38-14 L31-13 L35-8 L26-10 Z" fill="${fill}"/>
  <path d="M-22 27 L-12 20 L-6 28 L-16 34 Z" fill="${fill}"/>
</g>`;
const fleur = (fill, x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})" fill="${fill}">
  <path d="M0-26 C11-16 10-5 4 0 L13-7 C16 2 10 10 3 10 L3 19 H10 V25 H-10 V19 H-3 V10 C-10 10-16 2-13-7 L-4 0 C-10-5-11-16 0-26 Z"/>
  <path d="M-17 17 C-24 10-24 0-19-6 C-14 2-14 10-9 15 Z M17 17 C24 10 24 0 19-6 C14 2 14 10 9 15 Z"/>
</g>`;
const eagle = (fill, x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})" fill="${fill}">
  <path d="M0-28 L7-20 7-12 18-19 24-3 16 3 30 10 22 19 10 15 7 24 0 20-7 24-10 15-22 19-30 10-16 3-24-3-18-19-7-12-7-20 Z"/>
  <path d="M-8-30 L-14-38-5-36-8-43 0-38 8-43 5-36 14-38 8-30 Z"/>
  <circle cx="0" cy="-23" r="2" fill="#1b1510"/>
</g>`;
const keys = (x1, y1, x2, y2, s = 1) => `<g transform="translate(${x1} ${y1}) scale(${s})" fill="none" stroke-linecap="round" stroke-linejoin="round">
  <g transform="rotate(38)"><circle cx="0" cy="-26" r="8" stroke="#d8c08a" stroke-width="5"/><path d="M0-18 V28 M0 16 H8 M0 23 H6" stroke="#d8c08a" stroke-width="5"/></g>
  <g transform="translate(${x2-x1} ${y2-y1}) rotate(-38)"><circle cx="0" cy="-26" r="8" stroke="#c8cfd4" stroke-width="5"/><path d="M0-18 V28 M0 16 H-8 M0 23 H-6" stroke="#c8cfd4" stroke-width="5"/></g>
</g>`;
const raven = (fill, x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})" fill="${fill}">
  <path d="M-38 8 C-28-6-14-8-4-2 C2-16 16-22 28-16 L22-8 L32-4 L21 1 C23 12 15 24 4 30 L4 22 C-8 24-20 20-28 12 L-14 8 L-38 8 Z"/>
  <path d="M4-18 C14-28 26-27 36-22 L24-18 L34-13 L18-12 Z"/>
  <circle cx="20" cy="-13" r="2.2" fill="#e9dfc8"/>
</g>`;
const trident = (fill) => `<g fill="${fill}">
  <path d="M60 34 C55 48 54 60 55 74 L50 82 V98 H70 V82 L65 74 C66 60 65 48 60 34 Z"/>
  <path d="M40 42 C42 58 44 71 52 77 L46 91 H60 V82 C51 76 49 60 48 44 Z"/>
  <path d="M80 42 C78 58 76 71 68 77 L74 91 H60 V82 C69 76 71 60 72 44 Z"/>
  <path d="M34 66 C40 72 46 76 54 78 L50 88 H58 V77 C48 74 42 70 38 62 Z"/>
  <path d="M86 66 C80 72 74 76 66 78 L70 88 H62 V77 C72 74 78 70 82 62 Z"/>
</g>`;
const crossByz = () => `<g fill="#d8b76a">
  <path d="M57 26 H63 V60 H97 V66 H63 V108 H57 V66 H23 V60 H57 Z"/>
  <path d="M30 36 L36 42 L30 48 L24 42 Z M90 36 L96 42 L90 48 L84 42 Z M30 82 L36 88 L30 94 L24 88 Z M90 82 L96 88 L90 94 L84 88 Z"/>
</g>`;

const arms = {
  iberia: { c1: '#9f3c2d', c2: '#7a2c22', field: `
    <rect x="8" y="7" width="52" height="66" fill="#a8382b"/><rect x="60" y="7" width="52" height="66" fill="#e4d5b2"/>
    <rect x="8" y="73" width="52" height="64" fill="#e4d5b2"/><rect x="60" y="73" width="52" height="64" fill="#a8382b"/>
    ${castle('#d8b76a', 34, 39, 0.82)}${castle('#d8b76a', 86, 106, 0.82)}
    ${lion('#8f2e23', 86, 39, 0.66)}${lion('#8f2e23', 34, 106, 0.66)}` },
  francia: { c1: '#355d99', c2: '#243f6b', field: `<rect x="8" y="7" width="104" height="130" fill="#2f568f"/>
    ${fleur('#d8b76a', 38, 40, 0.82)}${fleur('#d8b76a', 82, 40, 0.82)}${fleur('#d8b76a', 60, 86, 1.05)}
    <path d="M14 13 H106 V126 H14 Z" fill="none" stroke="#d8b76a" stroke-width="4" stroke-dasharray="1 0"/>` },
  britannia: { c1: '#a57b32', c2: '#6d5320', field: `<rect x="8" y="7" width="104" height="130" fill="#b48a3e"/>
    ${lion('#2a1f13', 60, 38, 0.9)}${lion('#2a1f13', 60, 73, 0.9)}${lion('#2a1f13', 60, 107, 0.9)}
    <path d="M18 17 H102 V122 H18 Z" fill="none" stroke="#e0c78d" stroke-width="3"/>` },
  germania: { c1: '#6f8053', c2: '#465136', field: `<rect x="8" y="7" width="104" height="130" fill="#c6a85c"/>
    ${eagle('#221c13', 60, 68, 1.16)}` },
  italia: { c1: '#84508c', c2: '#4e2c56', field: `<rect x="8" y="7" width="104" height="130" fill="#6f3c78"/>
    <path d="M60 7 H112 V137 C88 129 72 119 60 108 Z" fill="#e4d5b2"/>
    ${keys(36, 84, 84, 84, 0.9)}
    <path d="M44 38 L60 26 L76 38 L72 48 H48 Z" fill="#d8b76a"/><rect x="47" y="48" width="26" height="7" fill="#d8b76a"/>
    <circle cx="52" cy="37" r="2.5" fill="#3a2412"/><circle cx="60" cy="34" r="2.5" fill="#3a2412"/><circle cx="68" cy="37" r="2.5" fill="#3a2412"/>` },
  byzantium: { c1: '#8f344c', c2: '#5b2235', field: `<rect x="8" y="7" width="104" height="130" fill="#7e2b41"/>
    ${crossByz()}<path d="M18 17 H102 V125 H18 Z" fill="none" stroke="#d8b76a" stroke-width="2.5" stroke-dasharray="3 3"/>` },
  scandinavia: { c1: '#397b78', c2: '#1f4b49', field: `<rect x="8" y="7" width="104" height="130" fill="#2f6f6c"/>
    ${raven('#1a1c1d', 58, 68, 1.12)}
    <path d="M14 121 C34 111 86 111 106 121" fill="none" stroke="#d8c08a" stroke-width="3"/>` },
  rus: { c1: '#a86530', c2: '#6b3e1a', field: `<rect x="8" y="7" width="104" height="130" fill="#8e3e28"/>
    ${trident('#d8b76a')}
    <path d="M18 17 H102 V125 H18 Z" fill="none" stroke="#d8b76a" stroke-width="2.5"/>` },
};

for (const [id, a] of Object.entries(arms)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 146" role="img">
  <defs>
    <clipPath id="sh"><path d="${SHIELD}"/></clipPath>
    <linearGradient id="rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9c08a"/><stop offset=".5" stop-color="#9c7b42"/><stop offset="1" stop-color="#6f5529"/></linearGradient>
    <linearGradient id="shade" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".14"/><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".34"/></linearGradient>
  </defs>
  <path d="${SHIELD_D}" fill="#17120d" stroke="#0c0906" stroke-width="2"/>
  <g clip-path="url(#sh)">${a.field}<rect x="0" y="0" width="120" height="146" fill="url(#shade)"/></g>
  <path d="M10 8 H110 V76 C110 106 86 126 60 136 C34 126 10 106 10 76 Z" fill="none" stroke="url(#rim)" stroke-width="5"/>
  <path d="M15 14 H105 V76 C105 101 84 119 60 128 C36 119 15 101 15 76 Z" fill="none" stroke="#f1dca4" stroke-opacity=".32" stroke-width="1"/>
</svg>
`;
  fs.writeFileSync(path.join(OUT, id + '.svg'), svg);
}
// A plain royal crown mark for the title screen (not tied to a realm).
fs.writeFileSync(path.join(OUT, '_crown.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 48"><path d="M6 38h52M8 34 5 12l13 10L32 4l14 18 13-10-3 22z" fill="none" stroke="#d8b76a" stroke-width="3" stroke-linejoin="round"/><circle cx="32" cy="4" r="2.6" fill="#f1dca4"/><circle cx="5" cy="12" r="2" fill="#d8b76a"/><circle cx="59" cy="12" r="2" fill="#d8b76a"/></svg>\n`);
console.log(`Wrote ${Object.keys(arms).length} coats of arms to ${OUT}`);

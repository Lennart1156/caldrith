// Procedural map generation: terrain, balanced starts, resources, animals and relics.
import { RNG, clamp, Heap } from './util.js';
import { T, TS, RESOURCE_INFO, ANIMALS } from './config.js';

function valueNoise(rng, w, h, cells) {
  const gw = cells + 2, gh = cells + 2;
  const lat = new Float32Array(gw * gh);
  for (let i = 0; i < lat.length; i++) lat[i] = rng.next();
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = (y / h) * cells, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < w; x++) {
      const fx = (x / w) * cells, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
      const a = lat[y0 * gw + x0], b = lat[y0 * gw + x0 + 1], c = lat[(y0 + 1) * gw + x0], d = lat[(y0 + 1) * gw + x0 + 1];
      const top = a + (b - a) * sx, bot = c + (d - c) * sx;
      out[y * w + x] = top + (bot - top) * sy;
    }
  }
  return out;
}

function fbm(rng, w, h, baseCells, oct = 3) {
  const out = new Float32Array(w * h);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const n = valueNoise(rng, w, h, baseCells * (1 << o));
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

function normalize(a) {
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < a.length; i++) { if (a[i] < mn) mn = a[i]; if (a[i] > mx) mx = a[i]; }
  const r = mx - mn || 1;
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - mn) / r;
  return a;
}

export function startPositions(w, h, players, rng) {
  const pts = [];
  const cx = w / 2, cy = h / 2;
  const rot = rng.range(0, Math.PI * 2);
  for (let i = 0; i < players; i++) {
    const a = rot + (i / players) * Math.PI * 2 + rng.range(-0.10, 0.10);
    const r = 0.35 * Math.min(w, h) * (i % 2 ? 0.93 : 1) + rng.range(-1.5, 1.5);
    let x = clamp(Math.round(cx + Math.cos(a) * r), 9, w - 10);
    let y = clamp(Math.round(cy + Math.sin(a) * r), 9, h - 10);
    if (players === 2 && i === 1) { x = w - 1 - pts[0].x; y = h - 1 - pts[0].y; }
    pts.push({ x, y });
  }
  return pts;
}

const NAME_PARTS = {
  continental: ['Verdant', 'Golden', 'Old', 'Broad', 'Royal', 'Green'],
  islands: ['Sapphire', 'Twin', 'Storm', 'Sunlit', 'Far', 'Coral'],
  archipelago: ['Hundred', 'Scattered', 'Wild', 'Pearl', 'Drifting', 'Broken'],
  desert: ['Amber', 'Scorched', 'Silent', 'Sunstruck', 'Red', 'Dry'],
  forest: ['Whispering', 'Dark', 'Elder', 'Mossy', 'Deep', 'Shadow'],
  plains: ['Windy', 'Open', 'Amber', 'Wide', 'Gentle', 'Bright'],
  mountains: ['Iron', 'High', 'Stone', 'Cloud', 'Grey', 'Frost'],
  rivers: ['Twin', 'Winding', 'River', 'Silver', 'Green', 'Rushing'],
  lakes: ['Mirror', 'Seven', 'Still', 'Blue', 'Clear', 'Misty'],
  highlands: ['Grey', 'Cairn', 'Mist', 'Heather', 'Stone', 'Wind'],
  steppe: ['Golden', 'Wide', 'Far', 'Rider', 'Amber', 'Open'],
  mixed: ['Border', 'Crossroads', 'Distant', 'Hidden', 'Untamed', 'Thousand'],
  europe: ['Old', 'Grand', 'Crowned', 'Golden', 'Ancient', 'Royal'],
  europe_nations: ['Old', 'Grand', 'Crowned', 'Golden', 'Ancient', 'Royal'],
};
const NAME_NOUNS = { continental: 'Basin', islands: 'Isles', archipelago: 'Reefs', desert: 'Wastes', forest: 'Woods', plains: 'Steppe', mountains: 'Ridge', rivers: 'Vale', lakes: 'Lakelands', highlands: 'Hills', steppe: 'Grasslands', mixed: 'Marches', europe: 'Europe', europe_nations: 'Kingdoms' };

// ------------------------------------------------------------------ Europe (hand-drawn map)
// The map is drawn from polygons in longitude and latitude, so the shape of Europe stays the same at every
// map size. Starts sit in well-known regions. The British Isles are joined to the mainland by a sand ford
// (the old land bridge), so every army can march on foot: the AI does not use ships yet.
export const EUROPE_BOUNDS = { lonMin: -22, lonMax: 44, latMin: 34, latMax: 72 };
const EUROPE_POLYGONS = [
  // Mainland: Iberia, France, Italy, the Balkans, Greece, Thrace, the Black Sea coast, Crimea, the eastern
  // plains, Kola, Karelia, the Baltic coast, Denmark, the North Sea coast and the Atlantic coast.
  [
    [-5.6, 36.0], [-2.0, 36.7], [-0.5, 38.3], [0.9, 40.7], [3.2, 42.3],
    [3.0, 43.0], [4.8, 43.4], [7.3, 43.7], [9.0, 44.4],
    [10.3, 43.4], [11.2, 42.4], [12.3, 41.7], [14.0, 40.8], [15.4, 40.0], [15.9, 38.9], [15.6, 38.0],
    [16.6, 38.9], [17.2, 40.4], [18.5, 40.1], [17.0, 41.1], [16.0, 41.9], [14.5, 42.3], [13.6, 43.6], [13.7, 45.6],
    [14.5, 45.2], [15.2, 44.2], [16.5, 43.5], [18.5, 42.5], [19.5, 41.8], [20.2, 40.2], [20.8, 39.2],
    [21.3, 38.3], [22.2, 36.6], [23.0, 36.5], [23.2, 37.6], [23.9, 38.0], [23.2, 39.2], [22.8, 40.5], [24.0, 40.8],
    [25.5, 40.9], [26.3, 40.7], [26.2, 40.0], [27.5, 40.4], [28.9, 41.0],
    [28.0, 41.6], [27.8, 42.5], [28.6, 43.6], [29.7, 45.2], [30.8, 46.5], [32.0, 46.4], [33.5, 46.1],
    [32.6, 45.4], [33.5, 44.4], [35.0, 44.8], [36.6, 45.2], [37.5, 45.8], [38.3, 46.5], [39.3, 47.2],
    [38.5, 48.0], [40.0, 49.3], [42.0, 49.0], [44.0, 48.8],
    [44.0, 52.0], [44.0, 56.0], [44.0, 60.0], [44.0, 64.0], [44.0, 68.0],
    [40.0, 68.2], [36.0, 69.0], [33.0, 69.6], [30.0, 70.0], [28.5, 69.6],
    [29.5, 68.0], [30.5, 66.0], [31.0, 64.0], [31.5, 62.0], [30.5, 60.5],
    [28.0, 59.6], [26.0, 59.5], [24.5, 59.6], [23.5, 58.6], [24.0, 57.4], [23.0, 57.0], [21.5, 57.4],
    [21.0, 56.2], [21.0, 55.3], [20.0, 54.9], [19.0, 54.5], [18.5, 54.9], [16.5, 54.6], [14.5, 54.0], [13.5, 54.4], [12.0, 54.2], [11.0, 54.0],
    [10.4, 55.0], [10.2, 56.0], [10.6, 57.2], [10.6, 57.7], [9.5, 57.5], [8.6, 57.0], [8.2, 56.0], [8.5, 55.3], [8.6, 54.9],
    [8.6, 54.4], [8.0, 53.7], [7.0, 53.6], [5.5, 53.4], [4.8, 53.0], [4.0, 52.0], [3.0, 51.3], [1.6, 50.9], [0.2, 49.5],
    [-1.5, 49.5], [-1.2, 48.7], [-4.0, 48.7], [-4.7, 48.4], [-2.2, 47.2], [-1.0, 46.0], [-1.2, 44.5], [-1.8, 43.4],
    [-4.0, 43.5], [-7.0, 43.6], [-9.3, 43.0], [-8.8, 41.0], [-9.5, 39.5], [-8.9, 38.5], [-7.4, 37.2],
  ],
  // Scandinavia: Norway, Sweden and Finland (the Gulf of Bothnia stays open water)
  [
    [5.5, 58.3], [5.0, 60.0], [5.0, 62.0], [7.0, 63.5], [10.0, 64.5], [12.5, 66.5], [14.5, 68.0], [16.0, 69.0], [19.0, 70.0], [23.0, 71.0], [28.0, 71.0], [31.0, 70.0],
    [31.5, 68.0], [30.5, 66.0], [31.0, 64.0], [31.5, 62.0], [30.5, 60.5], [28.0, 60.3], [25.0, 60.2], [23.0, 59.8],
    [21.5, 60.5], [21.0, 62.0], [21.5, 63.5], [24.0, 65.0], [25.0, 65.5],
    [22.0, 65.0], [21.0, 63.5], [18.5, 62.5], [17.5, 61.0], [18.5, 59.5], [16.5, 58.0], [16.0, 56.5], [14.5, 56.0], [13.0, 55.4],
    [12.5, 56.3], [11.5, 58.0], [11.0, 59.0], [10.0, 59.0], [8.0, 58.0], [6.5, 58.0],
  ],
  // Great Britain
  [
    [-5.0, 50.1], [-3.0, 50.6], [-1.0, 50.7], [1.4, 51.1], [1.7, 52.6], [0.3, 53.0], [-0.2, 53.6], [-1.5, 55.0], [-2.0, 55.8],
    [-3.0, 56.0], [-2.0, 57.5], [-3.5, 58.6], [-5.0, 58.5], [-5.8, 57.0], [-5.0, 55.5], [-3.5, 54.8], [-3.0, 53.4], [-4.5, 53.2],
    [-4.2, 52.2], [-5.2, 51.7], [-3.5, 51.4], [-4.5, 50.9],
  ],
  // Ireland
  [[-10.0, 51.6], [-8.0, 51.5], [-6.2, 52.2], [-6.0, 53.4], [-6.2, 54.2], [-7.5, 55.2], [-8.5, 55.2], [-10.0, 54.2], [-10.2, 53.0], [-9.5, 52.0]],
  // Iceland
  [[-21.5, 63.6], [-17.5, 63.5], [-14.0, 64.6], [-14.5, 66.0], [-17.0, 66.3], [-20.5, 65.8]],
  // Anatolia (joined to Thrace at the Bosphorus)
  [
    [26.2, 40.0], [26.3, 40.7], [28.9, 41.0], [31.0, 41.2], [35.0, 42.0], [38.0, 41.0], [41.5, 41.5], [43.5, 41.0], [44.0, 40.0], [44.0, 37.5],
    [42.0, 37.2], [38.0, 36.8], [36.0, 36.5], [34.0, 36.2], [32.0, 36.2], [30.0, 36.3], [28.0, 36.6], [27.0, 37.5], [26.5, 38.5], [26.8, 39.5],
  ],
  // Caucasus: the land bridge between the Black Sea and the eastern plains (joined to Anatolia and the steppe)
  [
    [39.5, 41.2], [41.5, 41.6], [43.5, 41.0], [44.0, 40.0], [44.0, 48.8], [42.0, 49.0], [40.0, 49.3], [38.5, 48.0], [39.3, 47.2],
    [38.3, 46.5], [37.5, 45.8], [38.5, 44.5], [40.0, 43.0], [41.0, 42.0],
  ],
  // North Africa (the southern shore of the Mediterranean)
  [[-6.5, 35.8], [-2.0, 35.2], [3.0, 36.7], [8.0, 36.9], [11.0, 36.8], [11.0, 34.0], [-6.5, 34.0]],
  // Islands: Sicily, Sardinia, Corsica, Crete, Cyprus, the Balearic Islands
  [[12.5, 37.8], [15.6, 38.2], [15.2, 37.0], [13.5, 36.7], [12.4, 37.5]],
  [[8.2, 41.2], [9.8, 41.2], [9.7, 39.2], [8.6, 38.9], [8.2, 40.0]],
  [[8.6, 43.0], [9.5, 43.0], [9.4, 41.4], [8.7, 41.4]],
  [[23.5, 35.6], [26.3, 35.6], [26.2, 35.0], [23.6, 35.0]],
  [[32.3, 35.2], [34.6, 35.7], [34.0, 34.6], [32.5, 34.6]],
  [[1.2, 39.8], [3.2, 40.0], [4.2, 39.6], [3.0, 39.2], [1.5, 39.3]],
];
// Mountain ranges as line segments in longitude / latitude with a half-width in degrees.
const EUROPE_RIDGES = [
  { r: 0.8, pts: [[-1.8, 43.0], [2.8, 42.5]] },                                             // Pyrenees
  { r: 1.0, pts: [[6.0, 44.5], [7.5, 46.0], [10.0, 46.6], [13.0, 47.0], [15.0, 46.7]] },     // Alps
  { r: 0.7, pts: [[9.5, 44.3], [11.5, 43.0], [13.5, 42.0], [15.5, 40.5]] },                  // Apennines
  { r: 0.9, pts: [[18.5, 49.3], [22.0, 49.0], [25.0, 47.5], [25.5, 45.8], [23.0, 45.3], [22.5, 44.5]] }, // Carpathians
  { r: 0.8, pts: [[14.5, 45.3], [17.0, 43.5], [19.5, 42.0], [21.0, 40.5]] },                 // Dinaric Alps
  { r: 1.0, pts: [[7.0, 59.5], [8.0, 62.0], [12.0, 64.5], [15.0, 67.0], [18.0, 68.5]] },     // Scandinavian range
  { r: 1.0, pts: [[37.5, 44.5], [41.0, 43.2], [44.0, 42.5]] },                               // Caucasus
  { r: 0.6, pts: [[-3.5, 37.0], [-1.5, 38.0]] },                                             // Sierra Nevada
  { r: 0.7, pts: [[-4.5, 57.0], [-3.5, 58.0]] },                                             // Scottish Highlands
  { r: 0.7, pts: [[29.5, 37.3], [33.0, 37.3], [37.0, 38.0], [41.0, 38.5]] },                 // Taurus
];
// Start sites: name, longitude, latitude. All lie well inside the land so a Town Center always fits.
const EUROPE_SITES = [
  { name: 'Iberia', lon: -3.6, lat: 40.0 },
  { name: 'France', lon: 2.4, lat: 47.0 },
  { name: 'Britain', lon: -1.2, lat: 52.2 },
  { name: 'Germany', lon: 10.2, lat: 51.0 },
  { name: 'Italy', lon: 10.6, lat: 45.1 },
  { name: 'Balkans', lon: 21.5, lat: 43.0 },
  { name: 'Scandinavia', lon: 15.2, lat: 60.2 },
  { name: 'East', lon: 32.0, lat: 55.0 },
];
// Which sites are used for 2 to 8 players: far apart first, the crowded centre last.
const EUROPE_ORDER = { 2: [0, 7], 3: [0, 7, 6], 4: [0, 7, 6, 4], 5: [0, 7, 6, 4, 2], 6: [0, 7, 6, 4, 2, 3], 7: [0, 7, 6, 4, 2, 3, 5], 8: [0, 7, 6, 4, 2, 3, 5, 1] };

// ================================================================== Europe — Nations
// The country map uses the same coastlines and ridges as the Europe map, but the land is divided into
// eight kingdoms with drawn borders. Country index = player slot: with 8 players every kingdom is ruled
// by a player or an AI; with fewer players the unused kingdoms stay neutral land. North Africa and
// Iceland lie outside every polygon and stay neutral too. Polygons are in longitude / latitude.
export const EUROPE_COUNTRIES = [
  // 0 — Iberia: Spain, Portugal and the Balearic Islands, north of the African coast.
  { id: 'iberia', name: 'Iberia', site: 0, label: [-4.0, 40.8],
    poly: [[-12, 35.4], [-6.0, 36.05], [-2.2, 36.2], [-0.5, 37.0], [0.5, 38.5], [1.0, 39.0], [4.6, 39.0], [4.6, 40.2], [3.3, 41.2], [2.3, 42.5], [-1.7, 43.5], [-12, 44.3]] },
  // 1 — Francia: France up to the Rhine, the Alps and the Pyrenees.
  { id: 'francia', name: 'Francia', site: 1, label: [1.2, 46.2],
    poly: [[-6.2, 43.4], [-1.7, 43.5], [2.3, 42.5], [3.3, 41.2], [4.5, 42.6], [6.9, 43.3], [7.7, 43.9], [7.2, 45.2], [6.9, 46.3], [7.7, 47.5], [7.0, 49.0], [6.0, 50.6], [5.0, 51.4], [-1.0, 51.4], [-6.2, 49.6]] },
  // 2 — Britannia: Great Britain and Ireland.
  { id: 'britannia', name: 'Britannia', site: 2, label: [-2.4, 54.4],
    poly: [[-12, 49.4], [3.5, 49.4], [3.5, 61.5], [-12, 61.5]] },
  // 3 — Germania: the lands from the Rhine to Poland, the Alps and Denmark.
  { id: 'germania', name: 'Germania', site: 3, label: [11.5, 52.6],
    poly: [[5.0, 51.4], [6.0, 50.6], [7.0, 49.0], [7.7, 47.5], [6.9, 46.3], [9.5, 46.6], [11.5, 46.6], [13.7, 46.6], [16.5, 47.6], [19.0, 48.3], [22.0, 49.5], [24.0, 50.5], [23.0, 52.5], [21.5, 54.4], [21.8, 55.2], [13.4, 55.2], [11.3, 54.5], [11.3, 57.9], [8.0, 57.9], [8.0, 54.0], [5.7, 53.6], [4.6, 53.3], [3.4, 52.4], [2.8, 51.2]] },
  // 4 — Italia: the Italian peninsula, the Alps south of the ridge, Sicily, Sardinia and Corsica.
  { id: 'italia', name: 'Italia', site: 4, label: [12.0, 43.0],
    poly: [[6.6, 43.8], [7.7, 43.9], [7.2, 45.2], [6.9, 46.3], [9.5, 46.6], [11.5, 46.6], [13.7, 46.6], [13.6, 45.5], [14.0, 44.5], [15.0, 43.3], [16.3, 42.4], [17.5, 41.6], [18.8, 40.6], [19.0, 39.8], [17.5, 38.2], [16.0, 37.0], [15.2, 36.4], [12.3, 36.4], [12.3, 37.3], [8.2, 37.2], [7.4, 38.5], [7.4, 43.5], [8.0, 44.6], [7.0, 44.6], [6.6, 43.8]] },
  // 5 — Byzantium: the Balkans, Greece, Thrace, Anatolia, Crete and Cyprus.
  { id: 'byzantium', name: 'Byzantium', site: 5, label: [31.0, 39.2],
    poly: [[13.7, 46.6], [16.5, 47.6], [19.0, 48.3], [22.5, 47.8], [26.0, 47.0], [29.5, 45.2], [31.0, 45.2], [33.0, 43.5], [36.0, 43.0], [40.0, 43.0], [42.0, 43.0], [44.5, 42.5], [44.5, 34.0], [22.0, 34.0], [13.3, 34.0], [13.3, 46.4]] },
  // 6 — Scandinavia: Norway, Sweden and Denmark.
  { id: 'scandinavia', name: 'Scandinavia', site: 6, label: [15.5, 63.2],
    poly: [[5.0, 57.4], [11.3, 57.4], [11.3, 54.6], [13.6, 54.6], [13.6, 55.1], [20.6, 55.1], [20.6, 59.8], [20.9, 62.0], [21.1, 63.5], [23.0, 65.5], [23.0, 68.5], [24.0, 72.5], [5.0, 72.5]] },
  // 7 — Rus: the eastern plains, Finland, the Baltic coast, Ukraine, Crimea and the northern Caucasus.
  { id: 'rus', name: 'Rus', site: 7, label: [34.0, 57.5],
    poly: [[19.0, 48.3], [22.0, 49.5], [24.0, 50.5], [23.0, 52.5], [21.5, 54.4], [20.5, 55.4], [20.5, 59.8], [20.9, 62.0], [21.1, 63.5], [23.0, 65.5], [23.0, 68.5], [24.0, 72.5], [44.5, 72.5], [44.5, 42.5], [42.0, 43.0], [40.0, 43.0], [36.0, 43.0], [33.0, 43.5], [31.0, 45.2], [29.5, 45.2], [26.0, 47.0], [22.5, 47.8]] },
];
// Bounding boxes speed up the point-in-polygon test (used per terrain pixel when the map is painted).
for (const c of EUROPE_COUNTRIES) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const p of c.poly) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  c.bbox = [x0, y0, x1, y1];
}
// Land mask of the hand-drawn Europe map (mainland, islands and North Africa), used by the Grand Strategy map.
export function europeLandAt(lon, lat) {
  for (const poly of EUROPE_POLYGONS) if (pointInPoly(lon, lat, poly)) return true;
  return false;
}
// Country index at a longitude / latitude, or -1 for neutral land.
export function europeCountryAt(lon, lat) {
  for (let i = 0; i < EUROPE_COUNTRIES.length; i++) {
    const c = EUROPE_COUNTRIES[i], b = c.bbox;
    if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
    if (pointInPoly(lon, lat, c.poly)) return i;
  }
  return -1;
}

function pointInPoly(lon, lat, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

// Rasterise the Europe polygons and mountain ranges onto a w x h tile grid.
function buildEurope(w, h, players, nations = false) {
  const { lonMin, lonMax, latMin, latMax } = EUROPE_BOUNDS;
  const n = w * h;
  const land = new Uint8Array(n), mtn = new Uint8Array(n), hill = new Uint8Array(n);
  const lonAt = (x) => lonMin + ((x + 0.5) / w) * (lonMax - lonMin);
  const latAt = (y) => latMax - ((y + 0.5) / h) * (latMax - latMin);
  for (let y = 0; y < h; y++) {
    const lat = latAt(y);
    for (let x = 0; x < w; x++) {
      const lon = lonAt(x);
      for (const poly of EUROPE_POLYGONS) if (pointInPoly(lon, lat, poly)) { land[y * w + x] = 1; break; }
    }
  }
  // Mountain ridges. Longitude degrees are scaled by cos(latitude) so ridges keep their real width.
  for (let y = 0; y < h; y++) {
    const lat = latAt(y);
    const kx = Math.cos((lat * Math.PI) / 180) || 1;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!land[i]) continue;
      const lon = lonAt(x);
      for (const ridge of EUROPE_RIDGES) {
        let d = 1e9;
        for (let k = 0; k + 1 < ridge.pts.length; k++) {
          const a = ridge.pts[k], b = ridge.pts[k + 1];
          const dd = segDist(lon * kx, lat, a[0] * kx, a[1], b[0] * kx, b[1]);
          if (dd < d) d = dd;
        }
        if (d <= ridge.r) { mtn[i] = 1; break; }
      }
    }
  }
  // Hills: land right next to a mountain tile
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (!land[i] || mtn[i]) continue;
    if (mtn[i - 1] || mtn[i + 1] || mtn[i - w] || mtn[i + w] || mtn[i - w - 1] || mtn[i - w + 1] || mtn[i + w - 1] || mtn[i + w + 1]) hill[i] = 1;
  }
  // On the Nations map every player gets the kingdom of the same number, so with 8 players every
  // country on the map is a player or an AI. The open Europe map spreads the players out instead.
  const order = nations ? EUROPE_COUNTRIES.map(c => c.site) : (EUROPE_ORDER[Math.min(8, Math.max(2, players))] || EUROPE_ORDER[2]);
  const starts = order.slice(0, players).map((si) => {
    const s = EUROPE_SITES[si];
    return {
      x: clamp(Math.round(((s.lon - lonMin) / (lonMax - lonMin)) * w - 0.5), 4, w - 5),
      y: clamp(Math.round(((latMax - s.lat) / (latMax - latMin)) * h - 0.5), 4, h - 5),
    };
  });
  return { land, mtn, hill, starts };
}

export function generateMap({ seed = 1, size = 88, type = 'continental', players = 2 } = {}) {
  size = Math.max(40, Math.min(160, Math.round(Number(size)) || 88));
  const rng = new RNG((seed >>> 0) || 1);
  const origType = type;
  if (type === 'mixed') type = rng.pick(['continental', 'forest', 'plains', 'lakes', 'rivers', 'desert']);
  type = type || 'continental';
  const w = size, h = size, n = w * h;
  const terrain = new Uint8Array(n).fill(T.GRASS);
  const starts = startPositions(w, h, players, rng);

  const elev = normalize(fbm(rng, w, h, 3, 4));
  const elev2 = normalize(fbm(rng, w, h, 7, 3));
  const forestN = normalize(fbm(rng, w, h, 5, 3));
  const land = new Uint8Array(n);
  const cx = w / 2, cy = h / 2;
  const islandMap = type === 'islands' || type === 'archipelago';
  const euro = (type === 'europe' || type === 'europe_nations') ? buildEurope(w, h, players, type === 'europe_nations') : null;

  // Land share per map type. The height field is calibrated with a quantile, so every map
  // keeps its character: a broad continent for land maps, islands ringed by sea for island maps.
  const LAND_SHARE = {
    continental: 0.54, plains: 0.56, desert: 0.52, forest: 0.52, mountains: 0.52, rivers: 0.52, lakes: 0.47,
    highlands: 0.55, steppe: 0.58,
    islands: 0.30, archipelago: 0.25,
  };
  const share = LAND_SHARE[type] || 0.52;
  const field = new Float32Array(n);
  if (islandMap) {
    const centers = [];
    if (type === 'islands') {
      for (const s of starts) centers.push({ x: s.x, y: s.y, r: w * 0.16 });
      for (let k = 0; k < 2; k++) centers.push({ x: rng.range(8, w - 9), y: rng.range(8, h - 9), r: rng.range(5, 8) });
    } else {
      for (const s of starts) centers.push({ x: s.x, y: s.y, r: 8 });
      for (let k = 0; k < 8; k++) centers.push({ x: rng.range(7, w - 8), y: rng.range(7, h - 8), r: rng.range(3, 5.5) });
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let best = -9;
      for (const c of centers) {
        const d = Math.hypot(x - c.x, y - c.y) / c.r;
        const val = 1 - d + (elev[i] - 0.5) * 0.95 + (elev2[i] - 0.5) * 0.4;
        if (val > best) best = val;
      }
      // keep the outer border as sea
      if (x < 2 || y < 2 || x > w - 3 || y > h - 3) best -= 1.2;
      field[i] = best;
    }
  } else {
    const baseBias = type === 'plains' || type === 'desert' ? 0.08 : type === 'mountains' ? 0.08 : type === 'forest' ? 0.05 : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const edge = Math.max(Math.abs(x - cx) / cx, Math.abs(y - cy) / cy);
      field[i] = elev[i] + baseBias - 0.42 * Math.pow(edge, 2.6);
    }
  }
  if (euro) {
    // The Europe map uses its own drawn land and its own start sites.
    land.set(euro.land);
    starts.length = 0;
    for (const s of euro.starts) starts.push(s);
  } else {
    const sorted = Float32Array.from(field).sort();
    const cut = sorted[Math.min(n - 1, Math.max(0, Math.floor((1 - share) * n)))];
    for (let i = 0; i < n; i++) land[i] = field[i] >= cut ? 1 : 0;
  }

  // Move starts that fell into water back onto land so the start clearing is never an island in a lake.
  for (const s of starts) {
    if (land[s.y * w + s.x]) continue;
    let best = null, bd = 1e9;
    for (let r = 1; r <= 14 && !best; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = s.x + dx, y = s.y + dy;
        if (x < 4 || y < 4 || x >= w - 4 || y >= h - 4) continue;
        if (!land[y * w + x]) continue;
        if (starts.some(o => o !== s && Math.hypot(o.x - x, o.y - y) < 14)) continue;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = { x, y }; }
      }
    }
    if (best) { s.x = best.x; s.y = best.y; }
  }

  // Carve lakes / oases
  const nearStart = (x, y, r) => starts.some(s => Math.hypot(s.x - x, s.y - y) < r);
  const carveBlob = (bx, by, r, waterFlag) => {
    const R = Math.ceil(r + 1.5);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const x = bx + dx, y = by + dy;
      if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
      const i = y * w + x;
      const d = Math.hypot(dx, dy) + (elev2[i] - 0.5) * 1.6;
      if (d < r) land[i] = waterFlag ? 0 : 1;
    }
  };
  const lakeCount = type === 'lakes' ? 7 : type === 'continental' ? 2 : type === 'desert' ? 3 : type === 'plains' ? 1 : type === 'highlands' ? 1 : 0;
  for (let k = 0; k < lakeCount; k++) {
    for (let a = 0; a < 40; a++) {
      const bx = rng.int(7, w - 8), by = rng.int(7, h - 8);
      if (nearStart(bx, by, 8)) continue;
      carveBlob(bx, by, type === 'desert' ? rng.range(0.8, 1.5) : rng.range(1.6, 3.6), true);
      break;
    }
  }

  // Carve rivers
  const riverCount = type === 'rivers' ? 3 : type === 'continental' ? rng.int(1, 2) : type === 'highlands' ? 1 : type === 'steppe' ? rng.int(1, 2) : 0;
  for (let r = 0; r < riverCount; r++) {
    let sx = rng.int(Math.floor(w * 0.25), Math.floor(w * 0.75));
    let sy = rng.int(Math.floor(h * 0.25), Math.floor(h * 0.75));
    for (let a = 0; a < 30 && nearStart(sx, sy, 7); a++) { sx = rng.int(Math.floor(w * 0.2), Math.floor(w * 0.8)); sy = rng.int(Math.floor(h * 0.2), Math.floor(h * 0.8)); }
    const side = rng.int(0, 3);
    const ex = side === 0 ? w - 1 : side === 1 ? 0 : sx;
    const ey = side === 2 ? h - 1 : side === 3 ? 0 : sy;
    const dx = ex - sx, dy = ey - sy, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len, px = -uy, py = ux;
    let off = 0, drift = 0;
    const cells = Math.ceil(len * 1.6);
    for (let s = 0; s <= cells; s++) {
      const t = s / cells;
      drift += rng.range(-0.35, 0.35); drift *= 0.92; off += drift;
      const xx = Math.round(sx + ux * len * t + px * off * Math.sin(Math.PI * t));
      const yy = Math.round(sy + uy * len * t + py * off * Math.sin(Math.PI * t));
      for (let wy = -1; wy <= 1; wy++) for (let wx = -1; wx <= 1; wx++) {
        const x = xx + wx, y = yy + wy;
        if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
        if (Math.abs(wx) + Math.abs(wy) <= 1 || rng.chance(0.4)) {
          const i = y * w + x;
          if (!nearStart(x, y, 4.5)) land[i] = 0;
        }
      }
    }
  }

  // Classification: terrain types
  const hill = new Uint8Array(n), mtn = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!land[i]) { terrain[i] = T.WATER; continue; }
    const e = elev[i], e2 = elev2[i];
    if (type === 'mountains') {
      const ridge = 1 - Math.abs(e * 2 - 1);
      if (ridge > 0.8 || e2 > 0.9) mtn[i] = 1;
      else if (ridge > 0.64 || e2 > 0.78) hill[i] = 1;
    } else if (type === 'plains') {
      if (e2 > 0.86) hill[i] = 1;
    } else if (type === 'desert') {
      if (e2 > 0.87 && e > 0.55) mtn[i] = 1;
      else if (e2 > 0.72) hill[i] = 1;
    } else if (type === 'highlands') {
      // Rolling ridges and broken hills with only occasional peaks; passes matter more than mountains.
      if (e2 > 0.9 || (e > 0.78 && e2 > 0.72)) mtn[i] = 1;
      else if (e2 > 0.56 || e > 0.62) hill[i] = 1;
    } else if (type === 'steppe') {
      // Open grassland with a few low ridges.
      if (e2 > 0.92) mtn[i] = 1;
      else if (e2 > 0.82) hill[i] = 1;
    } else if (islandMap) {
      if (e2 > 0.86 && e > 0.6) mtn[i] = 1;
      else if (e2 > 0.7) hill[i] = 1;
    } else if (euro) {
      if (euro.mtn[i]) mtn[i] = 1;
      else if (euro.hill[i] || e2 > 0.84) hill[i] = 1;
    } else {
      if (e2 > 0.86 && e > 0.55 && (type === 'continental' || type === 'rivers' || type === 'lakes' || forestN[i] < 0.5)) mtn[i] = 1;
      else if (e2 > 0.68) hill[i] = 1;
    }
    if (mtn[i]) terrain[i] = T.MOUNTAIN;
    else if (hill[i]) terrain[i] = T.HILL;
    else if (type === 'desert') terrain[i] = e < 0.56 ? T.SAND : e < 0.66 ? T.DIRT : T.PLAINS;
    else if (type === 'plains') terrain[i] = e > 0.5 ? T.PLAINS : T.GRASS;
    else if (type === 'highlands') terrain[i] = e > 0.58 ? T.PLAINS : T.GRASS;
    else if (type === 'steppe') terrain[i] = forestN[i] > 0.72 ? T.FOREST : e > 0.46 ? T.PLAINS : T.GRASS;
    else if (type === 'forest') terrain[i] = forestN[i] > 0.4 ? T.FOREST : e > 0.56 ? T.PLAINS : T.GRASS;
    else if (euro) {
      // More woodland in the north (Scandinavia, Finland) and in the east (Russia), open fields elsewhere.
      const lat = EUROPE_BOUNDS.latMax - ((y + 0.5) / h) * (EUROPE_BOUNDS.latMax - EUROPE_BOUNDS.latMin);
      const lon = EUROPE_BOUNDS.lonMin + ((x + 0.5) / w) * (EUROPE_BOUNDS.lonMax - EUROPE_BOUNDS.lonMin);
      const forestBias = lat > 57 || lon > 30 ? 0.12 : 0;
      terrain[i] = forestN[i] > 0.62 - forestBias ? T.FOREST : e > 0.54 ? T.PLAINS : T.GRASS;
    }
    else terrain[i] = forestN[i] > 0.6 ? T.FOREST : e > 0.56 ? T.PLAINS : T.GRASS;
  }

  // Sand banks next to water
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const t = terrain[i];
    if (t === T.WATER || t === T.MOUNTAIN) continue;
    let nearWater = false;
    for (let d = 0; d < 8 && !nearWater; d++) {
      const nx = x + [1, -1, 0, 0, 1, -1, 1, -1][d], ny = y + [0, 0, 1, -1, 1, 1, -1, -1][d];
      if (terrain[ny * w + nx] === T.WATER) nearWater = true;
    }
    if (nearWater && t !== T.HILL) terrain[i] = T.SAND;
  }

  // Guarantee a clear, buildable start area for every player
  if (euro) {
    // On the Europe map a start gets a solid patch of land (radius about 3.6 tiles) so the Town Center always
    // fits and can never block a narrow island or peninsula. Mountains and hills nearby are cleared too.
    for (const s of starts) {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const d2 = dx * dx + dy * dy;
        if (d2 > 16) continue;
        const x = s.x + dx, y = s.y + dy;
        if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
        const i = y * w + x;
        if (d2 <= 13) terrain[i] = (dx + dy + 100) % 3 === 0 ? T.PLAINS : T.GRASS;
        else if (terrain[i] === T.MOUNTAIN || terrain[i] === T.HILL) terrain[i] = T.GRASS;
      }
    }
  } else {
    for (const s of starts) {
      for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
        if (dx * dx + dy * dy > 40) continue;
        const x = s.x + dx, y = s.y + dy;
        if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
        const i = y * w + x;
        const r = Math.hypot(dx, dy);
        if (r > 5.4) { if (terrain[i] === T.WATER || terrain[i] === T.MOUNTAIN) terrain[i] = T.GRASS; }
        else terrain[i] = (type === 'desert') ? T.SAND : (dx + dy + 100) % 3 === 0 ? T.PLAINS : T.GRASS;
      }
      if (type === 'desert') {
        // small fertile patch so a settlement can grow
        for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
          if (dx * dx + dy * dy > 12) continue;
          const x = s.x + dx, y = s.y + dy, i = y * w + x;
          terrain[i] = (dx + dy + 100) % 2 === 0 ? T.PLAINS : T.GRASS;
        }
      }
    }
  }

  // Terrain connectivity: on land maps every start must be reachable on foot from start 0.
  // Carve fords across rivers and passes through mountains where needed (4-connected routes).
  if (!islandMap) connectLandStarts(terrain, w, h, starts);

  // ------------------------- Resource placement -------------------------
  const occ = new Set();
  const resources = [];
  const animals = [];
  const relics = [];
  const idx = (x, y) => y * w + x;
  const inMap = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  const startDist = (x, y) => { let m = 1e9; for (const s of starts) { const d = Math.hypot(s.x - x, s.y - y); if (d < m) m = d; } return m; };
  const reserved = (x, y) => { for (const s of starts) { if ((s.x - x) ** 2 + (s.y - y) ** 2 <= 13) return true; } return false; };

  const condTile = (type, x, y) => {
    if (!inMap(x, y)) return false;
    const i = idx(x, y), t = terrain[i];
    if (type === 'fish') return t === T.WATER;
    if (t === T.WATER || t === T.MOUNTAIN) return false;
    if (type === 'berries') return t === T.GRASS || t === T.PLAINS || t === T.FOREST;
    if (type === 'tree') return t !== T.HILL;
    return true; // gold / stone
  };

  const placeAt = (type, x, y) => {
    if (!inMap(x, y) || occ.has(idx(x, y))) return false;
    if (!condTile(type, x, y)) return false;
    occ.add(idx(x, y));
    resources.push({ type, tx: x, ty: y, amount: RESOURCE_INFO[type].amount });
    return true;
  };

  // opts.mask (optional Uint8Array): only tiles inside this land component may receive resources.
  const placeCluster = (cx0, cy0, rMin, rMax, count, type, clusterR, opts = {}) => {
    const mask = opts.mask || null;
    const inMask = (x, y) => !mask || !!mask[idx(x, y)];
    let placed = 0;
    for (let attempt = 0; attempt < (mask ? 220 : 120) && placed < count; attempt++) {
      const ang = rng.next() * Math.PI * 2, rr = rng.range(rMin, rMax);
      const bx = Math.round(cx0 + Math.cos(ang) * rr), by = Math.round(cy0 + Math.sin(ang) * rr);
      if (!inMap(bx, by) || occ.has(idx(bx, by)) || !condTile(type, bx, by) || !inMask(bx, by)) continue;
      if (!opts.ignoreStart && reserved(bx, by)) continue;
      if (opts.minStartDist && startDist(bx, by) < opts.minStartDist) continue;
      // scatter around center
      for (let k = 0; k < count * 6 && placed < count; k++) {
        const ox = Math.round(rng.range(-clusterR, clusterR)), oy = Math.round(rng.range(-clusterR, clusterR));
        if (ox * ox + oy * oy > clusterR * clusterR + 0.5) continue;
        const x = bx + ox, y = by + oy;
        if (!inMap(x, y) || occ.has(idx(x, y)) || !condTile(type, x, y) || !inMask(x, y)) continue;
        if (!opts.ignoreStart && reserved(x, y)) continue;
        if (type === 'fish' && startDist(x, y) > (opts.maxStartDist || 14)) continue;
        placeAt(type, x, y); placed++;
      }
    }
    return placed;
  };

  // Reserve space around every start and inside each planned Town Center footprint
  for (const s of starts) {
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      if (dx * dx + dy * dy <= 9) occ.add(idx(clamp(s.x + dx, 0, w - 1), clamp(s.y + dy, 0, h - 1)));
    }
  }

  // Per-start fair package
  for (const s of starts) {
    // On island maps the resources must sit on the player's own island, so every cluster is restricted
    // to the land component of that start.
    const isl = islandMap ? floodLand(terrain, w, h, s.x, s.y) : null;
    const islandOpts = isl ? { mask: isl } : {};
    if (isl) {
      placeCluster(s.x, s.y, 4, 16, 5, 'berries', 1.8, islandOpts);
      placeCluster(s.x, s.y, 5, 20, 4, 'gold', 1.6, islandOpts);
      placeCluster(s.x, s.y, 5, 20, 3, 'stone', 1.5, islandOpts);
      placeCluster(s.x, s.y, 5, 22, 13, 'tree', 2.2, islandOpts);
      placeCluster(s.x, s.y, 5, 24, 12, 'tree', 2.4, islandOpts);
    } else {
      placeCluster(s.x, s.y, 4.5, 7, 5, 'berries', 1.8);
      placeCluster(s.x, s.y, 6, 10, 4, 'gold', 1.6);
      placeCluster(s.x, s.y, 7, 12, 3, 'stone', 1.5);
      placeCluster(s.x, s.y, 5, 9, 13, 'tree', 2.2);
      placeCluster(s.x, s.y, 10, 15, 9, 'tree', 2.2);
      if (type === 'forest') placeCluster(s.x, s.y, 8, 14, 10, 'tree', 2.6);
      if (type === 'steppe') placeCluster(s.x, s.y, 8, 14, 2, 'gold', 1.6);
      if (type === 'highlands') placeCluster(s.x, s.y, 8, 14, 2, 'stone', 1.5);
    }
    // Fish near the start if water exists close by
    let fishPlaced = 0;
    for (let a = 0; a < (isl ? 420 : 200) && fishPlaced < 3; a++) {
      const ang = rng.next() * Math.PI * 2, rr = rng.range(isl ? 4 : 5, isl ? 24 : 14);
      const x = Math.round(s.x + Math.cos(ang) * rr), y = Math.round(s.y + Math.sin(ang) * rr);
      if (!inMap(x, y) || terrain[idx(x, y)] !== T.WATER || occ.has(idx(x, y))) continue;
      if (isl) {
        // the shoal must touch the player's own island
        let touches = false;
        for (let dy = -1; dy <= 1 && !touches; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (inMap(nx, ny) && isl[idx(nx, ny)]) { touches = true; break; }
        }
        if (!touches) continue;
      }
      placeAt('fish', x, y); fishPlaced++;
      for (let k = 0; k < 2; k++) {
        const fx = x + rng.int(-1, 1), fy = y + rng.int(-1, 1);
        if (!inMap(fx, fy) || terrain[idx(fx, fy)] !== T.WATER || occ.has(idx(fx, fy))) continue;
        if (isl) {
          let touches = false;
          for (let dy = -1; dy <= 1 && !touches; dy++) for (let dx = -1; dx <= 1; dx++) {
            const nx = fx + dx, ny = fy + dy;
            if (inMap(nx, ny) && isl[idx(nx, ny)]) { touches = true; break; }
          }
          if (!touches) continue;
        }
        placeAt('fish', fx, fy); fishPlaced++;
      }
    }
    // Deer near start
    for (let k = 0; k < 4; k++) {
      for (let a = 0; a < 40; a++) {
        const ang = rng.next() * Math.PI * 2, rr = rng.range(8, 14);
        const x = Math.round(s.x + Math.cos(ang) * rr), y = Math.round(s.y + Math.sin(ang) * rr);
        if (inMap(x, y) && condTile('tree', x, y) && !occ.has(idx(x, y))) {
          animals.push({ type: 'deer', x: (x + 0.5) * TS + rng.range(-8, 8), y: (y + 0.5) * TS + rng.range(-8, 8) });
          break;
        }
      }
    }
  }

  // Neutral expansion sites
  const expandSites = [];
  const siteCount = players + 3;
  for (let k = 0; k < siteCount; k++) {
    for (let a = 0; a < 120; a++) {
      const x = rng.int(7, w - 8), y = rng.int(7, h - 8);
      const t = terrain[idx(x, y)];
      if (!(t === T.GRASS || t === T.PLAINS || t === T.SAND || t === T.DIRT)) continue;
      if (occ.has(idx(x, y)) || startDist(x, y) < 12) continue;
      if (!islandMap && !landConnected(terrain, w, h, starts[0].x, starts[0].y, x, y)) continue;
      if (starts.some(s => Math.hypot(s.x - x, s.y - y) < 10)) continue;
      if (expandSites.some(p => Math.hypot(p.x - x, p.y - y) < 9)) continue;
      expandSites.push({ x, y });
      placeCluster(x, y, 2.5, 4.5, 4, 'gold', 1.5, { ignoreStart: true, minStartDist: 10 });
      placeCluster(x, y, 2.5, 4.5, 3, 'stone', 1.5, { ignoreStart: true, minStartDist: 10 });
      placeCluster(x, y, 3, 5.5, 9, 'tree', 2.0, { ignoreStart: true, minStartDist: 10 });
      placeCluster(x, y, 3, 5, 3, 'berries', 1.5, { ignoreStart: true, minStartDist: 10 });
      break;
    }
  }

  // Center prizes and relics
  const centerSites = [{ x: Math.round(w / 2), y: Math.round(h / 2) }];
  if (islandMap) {
    for (let a = 0; a < 80; a++) {
      const x = rng.int(6, w - 7), y = rng.int(6, h - 7);
      if (condTile('tree', x, y) && startDist(x, y) > 10) { centerSites.push({ x, y }); break; }
    }
  }
  for (const c of centerSites) {
    placeCluster(c.x, c.y, 0, 4, 5, 'gold', 1.8, { ignoreStart: true, minStartDist: 9 });
    placeCluster(c.x, c.y, 0, 4, 3, 'stone', 1.8, { ignoreStart: true, minStartDist: 9 });
    placeCluster(c.x, c.y, 0, 6, 6, 'tree', 2.2, { ignoreStart: true, minStartDist: 9 });
  }

  const relicTarget = players >= 4 ? 5 : 3;
  for (let k = 0; k < relicTarget; k++) {
    let placed = false;
    for (let a = 0; a < 300 && !placed; a++) {
      const x = rng.int(6, w - 7), y = rng.int(6, h - 7);
      if (!condTile('tree', x, y) || occ.has(idx(x, y))) continue;
      if (startDist(x, y) < 11) continue;
      if (relics.some(r => Math.hypot(r.tx - x, r.ty - y) < 7)) continue;
      if (islandMap) {
        // A relic on water is unreachable; only choose land already true. For islands, allow any land.
      }
      relics.push({ tx: x, ty: y });
      placed = true;
    }
  }
  // Relics need land access: on island maps if none placed near land, skip gracefully (still works with fewer).

  // Wilderness animals
  const scatterAnimals = (kind, count, minDist) => {
    let made = 0;
    for (let a = 0; a < 500 && made < count; a++) {
      const x = rng.int(5, w - 6), y = rng.int(5, h - 6);
      if (!condTile('tree', x, y) || occ.has(idx(x, y))) continue;
      if (startDist(x, y) < minDist) continue;
      if (animals.some(an => Math.hypot(an.x / TS - x, an.y / TS - y) < 2.5)) continue;
      animals.push({ type: kind, x: (x + 0.5) * TS + rng.range(-8, 8), y: (y + 0.5) * TS + rng.range(-8, 8) });
      made++;
    }
  };
  scatterAnimals('deer', 2 + players, 12);
  scatterAnimals('boar', 2, 12);
  scatterAnimals('wolf', 2 + players, 14);

  // Absolute safety net: every start must have at least a little wood and gold nearby
  for (const s of starts) {
    const isl = islandMap ? floodLand(terrain, w, h, s.x, s.y) : null;
    const mask = isl ? { ignoreStart: true, mask: isl } : { ignoreStart: true };
    const countNear = (ty, rad) => resources.filter(r => r.type === ty && Math.hypot(r.tx - s.x, r.ty - s.y) <= rad && (!isl || isl[r.ty * w + r.tx])).length;
    if (countNear('tree', 16) < 15) placeCluster(s.x, s.y, 5, isl ? 22 : 13, 10, 'tree', 2.4, mask);
    if (countNear('gold', 14) < 3) placeCluster(s.x, s.y, 6, isl ? 20 : 12, 3, 'gold', 1.6, mask);
    if (countNear('stone', 14) < 2) placeCluster(s.x, s.y, 7, isl ? 20 : 13, 2, 'stone', 1.5, mask);
    if (countNear('berries', 12) < 3) placeCluster(s.x, s.y, 4, isl ? 20 : 11, 4, 'berries', 1.8, mask);
    if (countNear('fish', 24) < 1 && isl) {
      // no shoal touches this island yet: add one next to any shore tile of the island
      const spots = [];
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        if (terrain[idx(x, y)] !== T.WATER || occ.has(idx(x, y))) continue;
        let touches = false;
        for (let dy = -1; dy <= 1 && !touches; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (inMap(nx, ny) && isl[idx(nx, ny)]) { touches = true; break; } }
        if (touches) spots.push({ x, y, d: Math.hypot(x - s.x, y - s.y) });
      }
      spots.sort((a, b) => a.d - b.d);
      for (const p of spots.slice(0, 3)) if (placeAt('fish', p.x, p.y)) break;

    }
  }

  // Final guarantee on land maps: no resource cluster may cut the land route between starts.
  // Only the few resources that actually seal a route are removed; the rest of the forest stays.
  if (!islandMap) {
    const blockArr = new Array(n).fill(null);
    for (const r of resources) {
      if (RESOURCE_INFO[r.type].blocked) blockArr[r.ty * w + r.tx] = r;
    }
    connectLandStarts(terrain, w, h, starts, blockArr);
    for (let i = resources.length - 1; i >= 0; i--) if (resources[i].removed) resources.splice(i, 1);
  }

  const mapName = `${rng.pick(NAME_PARTS[origType] || NAME_PARTS.continental)} ${NAME_NOUNS[origType] || 'Marches'}`;

  return { w, h, terrain, starts, resources, animals, relics, seed, type: origType, effectiveType: type, name: mapName, size };
}

// Cheap flood fill check that a land tile is reachable from the main start (land units only).
function landConnected(terrain, w, h, sx, sy, gx, gy) {
  if (terrain[sy * w + sx] === T.WATER || terrain[sy * w + sx] === T.MOUNTAIN) return true;
  if (terrain[gy * w + gx] === T.WATER || terrain[gy * w + gx] === T.MOUNTAIN) return false;
  const seen = floodLand(terrain, w, h, sx, sy);
  return !!seen[gy * w + gx];
}

const passableLand = (t) => t !== T.WATER && t !== T.MOUNTAIN;

// 4-connected land component that contains (sx, sy). Tiles with a truthy entry in `blocking` are impassable.
function floodLand(terrain, w, h, sx, sy, blocking = null) {
  const n = w * h;
  const seen = new Uint8Array(n);
  const ok = (i) => passableLand(terrain[i]) && !(blocking && blocking[i]);
  if (!ok(sy * w + sx)) return seen;
  const q = new Int32Array(n);
  let qh = 0, qt = 0;
  seen[sy * w + sx] = 1; q[qt++] = sy * w + sx;
  while (qh < qt) {
    const c = q[qh++], x = c % w;
    if (x > 0) { const ni = c - 1; if (!seen[ni] && ok(ni)) { seen[ni] = 1; q[qt++] = ni; } }
    if (x < w - 1) { const ni = c + 1; if (!seen[ni] && ok(ni)) { seen[ni] = 1; q[qt++] = ni; } }
    if (c >= w) { const ni = c - w; if (!seen[ni] && ok(ni)) { seen[ni] = 1; q[qt++] = ni; } }
    if (c < n - w) { const ni = c + w; if (!seen[ni] && ok(ni)) { seen[ni] = 1; q[qt++] = ni; } }
  }
  return seen;
}

// Connect every start to start 0 with a 4-connected route (no diagonal-only links).
// Dijkstra grows from the whole main component and crosses water only where it is cheapest, turning
// those tiles into fords, mountains into passes, and clearing blocking resources on the way.
function connectLandStarts(terrain, w, h, starts, blocking = null) {
  const n = w * h;
  const heap = new Heap();
  for (let pass = 0; pass <= starts.length; pass++) {
    const main = floodLand(terrain, w, h, starts[0].x, starts[0].y, blocking);
    const sTarget = starts.find(s => !main[s.y * w + s.x]);
    if (!sTarget) break;
    const dist = new Float32Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    heap.clear();
    for (let i = 0; i < n; i++) if (main[i]) { dist[i] = 0; heap.push(0, i); }
    const goal = sTarget.y * w + sTarget.x;
    const gx = sTarget.x, gy = sTarget.y;
    let found = false;
    while (heap.size > 0) {
      const top = heap.pop();
      const v = top.v;
      if (top.f > dist[v]) continue;
      if (v === goal) { found = true; break; }
      const x = v % w, y = (v / w) | 0;
      for (let k = 0; k < 4; k++) {
        const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0), ny = y + (k === 2 ? 1 : k === 3 ? -1 : 0);
        // keep the one-tile sea border of the map intact
        if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
        const ni = ny * w + nx;
        if (main[ni]) continue;
        const t = terrain[ni];
        let c = 1;
        if (t === T.WATER) c = 9;
        else if (t === T.MOUNTAIN) c = 5;
        // prefer a straight final approach into the target clearing
        if (blocking && blocking[ni]) c += 14;
        const nd = top.f + c;
        if (nd < dist[ni]) { dist[ni] = nd; prev[ni] = v; heap.push(nd, ni); }
      }
    }
    if (!found) break;
    let c = goal, guard = 0;
    while (c !== -1 && guard++ < n) {
      const t = terrain[c];
      if (t === T.WATER) terrain[c] = T.SAND;
      else if (t === T.MOUNTAIN || t === T.HILL) terrain[c] = T.GRASS;
      if (blocking && blocking[c]) { blocking[c].removed = true; blocking[c] = null; }
      c = prev[c];
    }
    void gx; void gy;
  }
}

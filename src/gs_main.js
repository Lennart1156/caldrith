// Entry point for Caldrith Grand Strategy and its unified dynamic 2D/3D world map (strategy.html).
import { GrandStrategyUI } from './grandstrategy/ui.js';
import { loadBootMods } from './grandstrategy/modding.js';

// Load validated data mods before any campaign state is created. Bad packs are rejected as a whole.
const modBoot = loadBootMods();
window.__gsMods = modBoot;

const app = new GrandStrategyUI();
window.__gs = app;
app.boot();

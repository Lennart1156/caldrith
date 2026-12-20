// Entry point for Caldrith Grand Strategy 2D and 3D Beta (strategy.html).
import { GrandStrategyUI } from './grandstrategy/ui.js';

const app = new GrandStrategyUI();
window.__gs = app;
app.boot();

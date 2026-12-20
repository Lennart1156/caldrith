// Small graphics effects helpers: quality presets, custom settings and frame-rate accounting.
import { QUALITY_PRESETS } from './materials.js';

export const CUSTOM_DEFAULTS = { quality: 'custom', waterQuality: 0.8, wave: 0.9, effects: true, renderDistance: 1, labelDensity: 0.9, resolutionScale: 0.95, terrainQuality: 1, showRoutes: true, showLabels: true };

export function resolveGraphics(graphics = {}) {
  const q = graphics.quality || 'medium';
  const base = QUALITY_PRESETS[q] || QUALITY_PRESETS.medium;
  return { ...CUSTOM_DEFAULTS, ...base, ...graphics, quality: q };
}

export class FrameCounter {
  constructor() { this.frames = 0; this.acc = 0; this.fps = 0; this.lastFrameMs = 0; this.last = 0; }
  tick(now) {
    if (this.last) this.lastFrameMs = now - this.last;
    this.last = now;
    this.frames++; this.acc += this.lastFrameMs;
    if (this.acc >= 500) { this.fps = Math.round((this.frames * 1000) / this.acc); this.frames = 0; this.acc = 0; }
  }
}

# GRAND STRATEGY – 2D / 3D BETA — Status

Version 1.3.0 · menu entry **Grand Strategy – 3D BETA** · query `strategy.html?mode=3d`

## 1. Summary

The 3D Beta is a **real WebGL2 renderer** over the same authoritative Grand Strategy state as the 2D political map. It is not a flat image or a screenshot: it builds an indexed terrain mesh from the 160×100 province raster, draws it with GLSL ES 3.00 shaders, adds animated water, borders, markers, trade routes, a projected label overlay, an orbit camera and GPU picking. It is clearly labelled **BETA** everywhere it is offered.

What is solid:

- Real WebGL2 rendering pipeline with shader compilation checks, quality presets and frame statistics.
- Shared state and shared saves with 2D; toggling 2D ↔ 3D keeps date, treasury, selection and simulation running.
- Province picking in 3D goes through the same selection path as 2D; clicking a province opened the Sevilla province inspector in a browser test.
- Graceful fallback when WebGL2 is unavailable, with no data loss and a working **Return to 2D** button.

What is still Beta:

- No shadow maps (the HUD "Shadows" checkbox is disabled and labelled as planned).
- Terrain is a stylised low-detail heightfield (5 smoothing passes over the province raster); coastlines have stair-stepped relief edges rather than sculpted cliffs or beaches.
- Labels are projected 2D canvas text without collision avoidance; they can overlap and are partly covered by the graphics HUD in the default view.
- The controls HUD ("3D Beta controls") is always open in 3D mode and covers part of central Europe at 1400×900 unless the user orbits/pans or uses 2D.
- Only headless Chromium (desktop viewport 1400×900) has been exercised for 3D; touch pinch/orbit and real-device GPU performance were not tested.
- No visual regression tests; tests cover geometry, labels, camera and picking helpers in Node plus one browser acceptance pass.

## 2. How to open

- Classic RTS main menu (`game.html`) → **Grand Strategy – 3D BETA** (third entry in the mode row) opens `strategy.html?mode=3d`.
- From the 2D map, click the **3D** button in the topbar; it changes to **2D** while 3D is active.
- Start screen shows the Beta notice when opened with `mode=3d`.
- Test shortcut: `strategy.html?auto=1&mode=3d&scenario=fractured_kingdoms&country=iberia&seed=1066`.
- No WebGL2? The game shows the fallback panel: "The 3D Beta could not start on this device. WebGL2 is not supported by this browser or device. The 2D political map uses the same save and simulation. Nothing was lost." with a **Return to 2D** button.

## 3. Controls

| Input | Action |
|---|---|
| Left-drag on map | Orbit camera |
| Right-drag or Shift-drag | Pan camera |
| Wheel | Zoom |
| W A S D / arrow keys | Pan camera |
| Q / E | Rotate |
| R or **Reset camera** | Reset orbit camera |
| F | Focus selected province |
| Click province | Select province (picked against terrain height; opens inspector) |
| Touch | One-finger orbit, two-finger pinch zoom and pan handlers exist; not browser-verified |

Graphics HUD: quality preset Low / Medium / High; water quality slider; effects toggle; render distance; label density; resolution scale; trade/movement lines; Shadows (disabled, planned); Reset camera; Debug panel. **Debug panel** shows FPS, frame time, triangles, draw calls, label count, resolution, quality, WebGL2 status, error, camera distance/yaw/pitch, selection, map mode and simulated date.

## 4. Rendering pipeline

- `terrain3d.js`: samples `heightAtNorm` at 161×101 grid corners; 5 weighted 3×3 smoothing passes turn single-cell steps into rolling slopes; normals from finite differences with a 0.45 slope factor; indexed triangles (2 per land cell, 4 vertices per cell). Province colours come from the 2D `buildProvinceStyles` output, parsed by `hexRgb` for both `#rrggbb` and CSS `rgb(r,g,b)` strings, with deterministic per-cell tint and elevation shading.
- `materials.js`: terrain fragment shader uses sun direction (0.45, 0.78, 0.38), ambient (0.48 + 0.18·n.y), diffuse light, warm rim and selection highlight; water shader animates gentle waves and ripple sparkle with a centre-to-edge colour gradient and a smooth alpha edge fade; line and marker shaders draw borders, highlight, routes and markers.
- `renderer3d.js`: frame order — resize (CSS size × DPR × resolution scale), terrain rebuild check (map mode/colourblind/selection/ownership signature), keyboard camera, clear, terrain, blended water (depth-masked), border/highlight/route lines, markers, label overlay.
- `camera.js`: orbit camera with distance 0.45–3.4, pitch 0.26–1.42, perspective fov 0.82, near 0.03, far `8 + renderDistance × 12` (plus setGraphics updates), target clamped to map bounds.
- `picking.js`: builds a ray from the click pixel, intersects the terrain height field (using `heightAtNorm`) and maps the hit to a province via the world grid.
- `province3d.js`: border segments along raster edges (coast/land), selected province outline, capital/army/fleet/battle markers, trade/army routes and label candidates projected with `projectPoint`.
- `ui.js` only starts/stops the renderer and forwards selection; renderer code has no access to command dispatch and does not write state.

## 5. Verified in a browser (this development pass)

Environment: Cloud preview Chromium, 1400×900 viewport, server `node tools/server.mjs 3000`, game started with `?auto=1&mode=3d&scenario=fractured_kingdoms&country=iberia&seed=1066`.

- After the colour-parsing fix and terrain smoothing, the 3D stage displayed a coloured relief map of Europe with shaded provinces for all eight realms, water gradients, country labels (Iberia 6/8, Francia 11/10, Britannia 10, Germania, Italia, Byzantium, Rus, Scandinavia) and capital markers. Screenshot: `shots/gs_3d_beta.png` (workspace, not committed).
- Mode state: `#gsApp` had `gs-mode-3d`; canvas backing store 700×734 at 778×816 CSS; `canvas.getContext('webgl2')` returned a context; fallback element had class `gs-fallback hidden`; no page errors.
- Debug stats observed: **FPS ~30** (frame ~33.3 ms) in headless Chromium, **15,040 triangles**, **6 draw calls**, **76 labels** at medium quality; after reset, camera dist 1.55, yaw 0, pitch 0.82.
- Picking: a click at the map centre selected **Sevilla**; province inspector showed Sevilla, Iberia, Plains, Rain · Spring, population 47,942, culture Iberian. Orbit drag and wheel zoom changed camera stats (later debug showed dist 0.83, yaw −0.7, pitch 0.62).
- Switching back to 2D restored `gs-mode-2d`, 2D canvas visible, date unchanged (17 May 1067), no errors.
- Shared save: loading save slot 1 (saved from 2D at 17 May 1067) while in 3D kept `gs-mode-3d`, WebGL2 active, fallback hidden, date 17 May 1067 and no errors.
- Fallback: a separate page with `HTMLCanvasElement.prototype.getContext` returning `null` for `webgl*` showed the fallback panel text and reason, returned to `gs-mode-2d`, hid the fallback after clicking **Return to 2D**, drew the 2D map (778×816) and kept the simulation running (20 January 1066), with no page errors.
- Debug visuals confirmed after the terrain fixes (screenshots `shots/gs_3d_beta.png`, `shots/gs_3d_loaded.png`, `shots/gs_3d_fallback.png` — workspace only).

Not verified in a browser: touch pinch/orbit, low/high preset visuals, long 3D sessions, memory behaviour, FPS on real GPUs or phones, shadow maps (not implemented), label decluttering.

## 6. Known issues and next steps

1. **HUD coverage**: the controls HUD sits over the map; consider a collapsible header or starting collapsed.
2. **Label clutter/overlap**: add collision avoidance and priority for selection/capital labels.
3. **Terrain art**: add sharper coastal transitions, lowland/forest colour variation and optional shadow maps.
4. **Mobile 3D**: test touch gestures on real devices and reduce default quality automatically on small screens.
5. **Camera preset**: initial focus on the player's capital is useful, but a "fit Europe" reset button would help.
6. **Performance measurement on real hardware**: current ~30 FPS is headless Chromium at 1400×900 with a 700×734 buffer at medium quality; do not treat it as a hardware benchmark.

## 7. Test coverage

- `tools/gstest.mjs` (Node): `webgl2Supported()` safe without DOM; `Renderer3D` class exists; terrain mesh triangle/vertex counts and heights; water plane; `hexRgb` CSS rgb and hex inputs; camera matrices/eye/zoom/focus; `buildLabels` country and province labels respect label toggle; markers/borders/routes generated; picking helper round-trip; save/load keeps shared state for 2D and 3D.
- Browser: one acceptance pass on desktop Chromium covering startup in 3D, rendering, picking, camera input, 2D↔3D toggle, shared save load and WebGL2-disabled fallback (details above).

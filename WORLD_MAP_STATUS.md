# GRAND STRATEGY — Unified Dynamic 2D / 3D World Map

Version 2.0.0 · one world map for both views (192 provinces or Classic 96) · shared state · no separate mode label

## 1. Summary

The Grand Strategy map is **one shared world** with **one camera**. There is no separate 3D mode and no test label: the far, top-down view is a clear 2D political map, and tilting and zooming the camera moves it smoothly into a 3D landscape of hills, rivers, towns and marching armies. Both presentations read the same `GrandStrategyGame.state`, the same provinces, armies, countries, resources and saves; only the pixels change.

- **Primary renderer:** WebGL2 (`src/renderer3d/*`), with relief, water, sun shadow maps, atmosphere/day-season-time lighting, clouds, dynamic rivers and lakes, roads, borders, markers, animated army movement, label collision and level of detail.
- **2D base map:** Canvas 2D `Map2D` (`src/grandstrategy/ui_map2d.js`) remains the fallback and also shares the same data. It is used automatically when WebGL2 is unavailable, initialisation fails or the context is lost.
- **Fallback UX:** a clear panel offers **Continue with 2D map** and **Retry 3D view**; the simulation keeps running and saves are untouched.
- **Camera persistence:** camera state is stored in `settings.camera` (and in save metadata) and restored on load.
- **1.9.0 renderer refinements:** WebGL context-loss recovery rebuilds every GL resource (shaders, buffers, textures, terrain, borders, markers) on the same canvas after `webglcontextrestored` and the UI restores the unified map with a toast; adaptive quality drops the graphics preset high → medium → low when measured fps stays below 24; changing the selected province no longer rebuilds terrain (terrain signature excludes selection, selection only invalidates borders and labels); label repaint deadband skips small camera changes; markers show entrenchment blocks, a shaken notch and fleet size scale.
- **1.7.0 renderer refinements:** terrain and border change detection use compact 32-bit hashes instead of rebuilding long strings every check; borders are rebuilt only when ownership, selection, map mode or border visibility changes; static roads/rivers are not rebuilt on every simulation day; marker geometry is rebuilt less often while the player drags or pinches the camera; label canvases are skipped while camera, selection and day are unchanged; dynamic map modes refresh at a slower cadence; touch pan and pinch keep working through pointer events; WebGL context loss still falls back to the Canvas 2D map with the same state and saves and offers a retry.
- **Picking:** `pickProvince3D` works for both the flat orthographic 2D map and the tilted perspective relief map; clicks go through the normal UI selection path.

## 2. How the camera transition works

`src/renderer3d/camera.js` (`OrbitCamera`) owns the whole transition:

- **Projection blend:** orthographic projection (2D) and perspective projection (3D) matrices are blended continuously with `smoothstep01(viewBlend)`. Relief height scale and fog/atmosphere follow the same blend. There is no hard scene switch.
- **View mode:** `viewMode()` returns `2d` (blend < 0.15), `transition` (between) or `3d` (blend > 0.85); `projectionMode()` returns `ortho`, `blended` or `perspective`.
- **Hysteresis against flapping:**
  - entering 3D requires `dist <= 2.05` **and** `pitch <= 1.24`;
  - leaving 3D needs `dist >= 2.75` **or** `pitch >= 1.40`.
  - The gap between enter and exit thresholds prevents rapid 2D ↔ 3D toggling during fast camera moves.
- **Smooth preset moves:** pressing **2D**, **3D**, **R** or **F** sets an interpolated camera goal; `update(dt)` eases target, yaw, pitch and distance with exponential smoothing and clamps the per-step time.
- **Configurable limits:** `CAMERA_LIMITS` (`minDist`, `maxDist`, `minPitch`, `maxPitch`), `setLimits()` and `getLimits()` allow custom ranges; zooming and tilting are clamped after every change. `VIEW_PRESETS` holds the 2D and 3D framing.
- **Live blend:** the goal does not jump to 3D until the camera actually enters the hysteresis zone, so fast scroll/zoom gestures settle smoothly.

## 3. Controls

| Input | Action |
|---|---|
| Left-drag on the map | Pan in 2D; tilt/orbit in 3D |
| Right-drag or Shift-drag | Pan the map |
| Ctrl-drag | Tilt in 2D |
| Wheel or pinch | Zoom (blends projection/relief as you move) |
| W A S D / arrow keys | Pan |
| Q / E | Rotate |
| R | Reset to the top-down 2D map |
| V or **2D** / **3D** buttons | Glide between 2D and 3D presets |
| F | Focus the selected province or capital |
| Tilt slider | Continuous camera tilt |
| Click province | Select province (orthographic ray in 2D, relief ray march in 3D) |
| M / B / L | Next map mode / borders / labels |

The HUD can be collapsed and resized. View settings include quality preset, water quality, effects, render distance, label density, resolution scale, shadows, clouds/daylight, trade and movement lines, and a debug panel with FPS, frame time, triangles, draw calls and camera values.

## 4. Rendering pipeline

- **`camera.js`:** unified orbit camera with blended orthographic/perspective projection, `smoothstep01`, hysteresis, limits, presets, `setState`/`getState` for save persistence. Exports `CAMERA_LIMITS`, `VIEW_HYSTERESIS`, `VIEW_PRESETS`.
- **`terrain3d.js`:** `heightAtNorm(state, nx, ny, detail)` samples the world province raster with terrain elevation and relief detail; `buildTerrainMesh(state, styles)` builds an indexed triangulated mesh with normals and province colours from the same 2D style map; `buildWaterPlane`, `buildCloudPlane`, `hexRgb`.
- **`province3d.js`:**
  - `getRiverNetwork(state)` deterministically traces downhill rivers from mountain/hill sources to the coast and places lowland lakes; results are cached per world.
  - `buildRiversAndLakes(state, heightScale, detail)` builds river and lake geometry with detail-dependent lake geometry; `buildRoads(state, heightScale, detail)` builds roads between built roads and capital highways with LOD filtering.
  - `buildBorders`, `buildProvinceHighlight`, `buildMarkers` (capitals, armies, fleets, battles with army positions interpolated along movement), `buildRoutes` (trade routes and army orders), `buildLabels` (colliding labels with priority and density).
- **`materials.js`:** GLSL ES 3.00 shaders for terrain (relief lighting, selection highlight, map-mode colours), water, lines, markers and sky/clouds; quality presets Low/Medium/High and custom resolution.
- **`renderer3d.js`:** owns the GL context, VAOs/buffers, shadow map pass (sun shadow map with PCF), main pass, label overlay, terrain rebuild checks (`computeTerrainSig()` includes map mode, colourblind setting, ownership/control, weather, historical year and selection where needed), periodic static/marker rebuilds and debug stats. Day/season/time-of-day lighting and atmosphere/clouds are derived from the simulated date and season.
- **`picking.js`:** `rayFromScreen`, `mat4Invert`, `projectPoint` and `pickProvince3D(state, cam, sx, sy, width, height, heightAtNorm)`; flat rays intersect the ground plane directly (exact 2D picking), tilted rays march the relief height field with a ground-plane fallback.

## 5. Shared data and historical map views

- 2D and 3D both call `buildProvinceStyles(state, mode, viewerId, colorblind)` and read authoritative owner/controller data through `effectiveMapOwner(state, p)`.
- Yearly `state.mapHistory` snapshots store owner and controller per province (kept for up to 240 years). Setting `state.settings.historyYear` (in the **World history** panel: choose a year, then **Show on map**) displays that year's borders and control on both the 2D political map and 3D terrain while the simulation keeps running from live data. **Return to live map** clears the selection.
- `computeTerrainSig()` in the 3D renderer and `getDispatchSignature()` in the 2D map include `historyYear`, so toggling the historical view triggers a terrain/map rebuild.

## 6. Verified in a browser (version 1.4.0 pass)

Environment: Cloud preview Chromium through the chat preview hostname, `strategy.html?auto=1&scenario=fractured_kingdoms&country=iberia&seed=1066`. The preview viewport in this last pass was narrow (about 386 px), so this was not a wide-desktop or real-device pass.

- Page booted with `#gsApp`, four canvases, no console errors and globals `__gs`, `__gsMods`.
- Live state: **96 provinces**, 8 countries, 1 historical snapshot at start, map mode political.
- 2D → 3D: clicking **3D** produced `camera.viewMode() === '3d'`, `viewBlend === 1`, `projectionMode() === 'perspective'`, `#gsApp` classes `gs-webgl gs-mode-3d`; the 3D world rendered with relief, water, realm labels, markers, top-left map controls and the 2D/3D + tilt controls. A screenshot was reviewed (`shots/gs-140-3d.png`, local only).
- 3D → 2D → 3D: clicking **2D** returned `viewMode() === '2d'` with `viewBlend` shrinking toward 0 (0.0086 shortly after); clicking **3D** again returned blend 1.
- Historical map in the **World history** panel: after simulating past a year boundary, the year selector offered 1066 and 1067; **Show on map** set `settings.historyYear = 1066`, the legend showed **Historical map: 1066**, the panel showed **Showing: 1066**; **Return to live map** reset it to `null`.
- All 20 panels rendered; new UI content was present in Military (doctrine selector, equipment, frontline assignment), Court (alignment, ruler chronicle), Diplomacy (international tension, defensive pact, federation, declare rivalry buttons), Population (real living standard, literacy, unemployment from state), History (historical map controls), Decisions (Convene the Estates, Levy War Taxes).
- German and Polish switches rendered the new panel text from the dictionaries (for example `Militärdoktrin` / `Ausrüstung`, `Doktryna wojskowa` / `Wyposażenie`).
- Mod loader in Settings: a test JSON tech pack loaded, appeared in the settings list, added the technology to the Research panel, survived a page reload via `localStorage.gs_mods` and `loadBootMods()`, and was removed cleanly.

## 7. Test coverage (Node / headless)

`tools/gstest.mjs` (311 passed, 0 failed) covers:

- 2D preset is flat orthographic (`heightScale = 0`, blend 0); 3D preset is tilted perspective with full relief.
- Mid-blend produces a projection matrix different from both pure ortho and pure perspective.
- Hysteresis: enters at close/tilted settings, holds inside the dead band, exits only past the far/top-down thresholds.
- Smooth preset change: no per-step jump over 0.2, monotonic blend, reaches 1, goal cleared.
- Configurable limits clamp zoom and tilt to custom ranges.
- Picking on the flat 2D orthographic map returns the capital at screen centre; picking on the tilted 3D relief map returns the capital or an adjacent province.
- Deterministic river/lake network with river geometry LOD and built-road geometry.
- Historical map view changes 2D styles and 3D terrain colours while live state stays unchanged.
- Save schema 3 keeps camera, map mode and historical year; schema 1/2 saves migrate with restored fields and an untouched pre-migration backup.

## 8. Known limits and next steps

- The last UI pass used a narrow preview viewport (about 386 px); wide-desktop layouts (1400×900) and real touch devices were not re-tested for this version. Touch gestures exist in code but are not verified on hardware.
- Performance was not benchmarked on low-end GPUs or phones. The last preview reported no console errors, but no frame-rate measurement was taken in this pass.
- Terrain is still a stylised heightfield; coastlines are smoothed from the province raster rather than sculpted cliffs or beaches.
- Label collision reduces overlap but cannot prevent it at every zoom level.
- Shadow map quality depends on the selected graphics preset and GPU.
- Map history has a 240-year cap; older years are dropped from the selector.

## 2.0.0 map notes

- **Two world sizes, one renderer:** new games build the 192-province expanded world; the original 96-province world remains as Classic World. Both use the same 2D/3D renderer, picking, camera and saves; geography, capitals and historical starting locations of the original provinces are unchanged.
- **New map modes:** industrialisation, language, regional wealth and civilisation stage (28 modes total) read real simulation fields (province industrialisation, language, regional wealth, country stage) in both 2D and 3D. Legends show real ranges.
- **No renderer regression:** the unified camera, context-loss recovery, adaptive quality and 2D fallback from 1.9.0 are unchanged. The 2D/3D map still derives coastlines from the 160×100 raster.

## 3.0.0 map readability notes (#3)

- **Shared style tokens** live in `src/renderer3d/map_style.js` and feed both the 2D canvas (`ui_map2d.js`) and the WebGL2 borders/routes (`province3d.js`, `renderer3d.js`): realm border, province border, selected realm, selected province, trade route, own army movement and foreign army movement each have a distinct colour, width and dash pattern with halo contrast.
- **Labels:** capital and realm labels avoid collisions at default zoom and handle long German and Polish names (measured in `tools/maptest.mjs`).
- **Legend:** `routeLegendHtml(ctx)` in `ui_map2d.js` is appended to the Grand Strategy legend (`#gsLegend`) in `renderAll()` and `renderTopOnly()`, labelled **Map key** with translated entries.
- **Colour-blind check:** measured palette separation ΔE 14.5 in normal mode and 17.4 with colour-blind mode.
- **Headless timings:** borders 1.76 ms, 3D borders 6.84 ms, routes 0.12 ms, labels 0.29 ms, 2D preparation 1.10–5.43 ms. New suite `tools/maptest.mjs`: 41 passed / 0 failed.
- **Not viewed in a browser:** no Chromium was available, so the final 2D/3D look was verified only by headless geometry, colour and markup tests. Real browser and GPU frame time was not measured.

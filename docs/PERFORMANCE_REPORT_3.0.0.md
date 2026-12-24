# Caldrith 3.0.0 — Grand Strategy Performance Report (#11)

Date: 2026-12-24.
Environment: Linux cloud sandbox (shared VM), Node.js v24.22.1, `linux x64`,
AMD Ryzen 7 3800X (8-core host, 2 logical CPUs exposed to the VM). Other workstreams were
running on the same VM during the measurement, so the numbers include shared-CPU noise.
These are measurements from this VM, not a benchmark of a typical player desktop, phone or
GPU. No browser rendering or WebGL frame time was measured.

Measured code baseline: version `2.4.0`, save schema `6` (the 3.0.0 version/schema bump and
the parallel seat/multiplayer work were not in the loaded process yet). The simulation logic
measured here is the 2.4.0 simulation plus any 3.0.0 workstream changes already on disk when
the process started. Fixed-seed checksums below belong to this baseline; a version-string
bump changes `state.gameVersion` and therefore the checksum, but not the simulation.

Release note: this report is kept as the measured 3.0.0 baseline. The profiler was **not**
re-run after the final 3.0.0 freeze (version/schema 7 and the seat-aware `isHumanSeat` guards).
The 3.0.0 release changes no single-player simulation rule: `simtest` keeps the fixed-seed
digest `aa017c82`, and the QA report records that a 40-day solo campaign equals a shared
campaign with only the host seat once `gameId`/`multiplayer` are ignored. A post-freeze
re-run of `node tools/profstest.mjs` remains the first step for performance work in 3.1.

No performance optimisation was applied in this workstream. File ownership for this task was
limited to `tools/profstest.mjs` and this report, and another workstream was concurrently
editing Grand Strategy simulation files. Recommendations are listed at the end and are not
claimed as speedups.

## 1. Reproduce

```
node tools/profstest.mjs
```

The tool uses only Node built-ins and the real game modules (`GrandStrategyGame`,
`simulateDays`, `save.js`, `dispatchCommand`). It exits non-zero when a budget is exceeded or
determinism fails. Final captured run: **PASS, exit 0, 347.7 s total** (0 budget failures).
An earlier run of the same tool on the same VM under heavier concurrent load took 466 s and
293 s; timings vary with shared-CPU load, checksums do not.

## 2. Method

- **Observer campaign:** one fresh observer game, scenario `fractured_kingdoms`, seed `1066`,
  expanded world (`192` provinces), `autoSave: false`, no storage. One campaign is advanced
  with `simulateDays(state, 365)` per year for 50 years. Checkpoints at years 1, 10, 30 and
  50 are cumulative wall-clock times from the fresh state (so the 30-year value is the wall
  time a fresh 30-year run needs to reach day 10,950). `days/s = simulated days / wall time`.
  One seed is used to keep runtime reasonable; this is stated as a limit.
- **Sampling profile:** in-process V8 CPU profiler through `node:inspector`
  (`Profiler.start`, sampling interval 1000 µs, `Profiler.stop`), aggregated as self time
  per function and source file from samples and time deltas. Sampling covers the whole
  50-year observer loop. Wall times include the small profiling overhead. Percentages are
  shares of sampled time.
- **Checksum:** SHA-256 over the JSON state with `gameId` (a `Date.now()` identity string set
  in `createState`) and `autoSaveAt` (wall clock) excluded. The non-enumerable `world` link
  is not serialised. Key order is deterministic because the state is built by the simulation.
- **Determinism:** a fresh observer state is advanced 365 days and its checksum is compared
  with the year-1 checkpoint of the 50-year run.
- **Save/load:** 5 calls to `serializeState` and 5 calls to `deserializeState` on the 50-year
  state; median, average, p95 and max are reported. `deserializeState` includes JSON parsing,
  migration and `initializeState`/`initializeEmpires`.
- **Campaign year:** fresh player campaign (Iberia, same scenario/seed/world), 365 calls to
  `game.advanceDay()`; average, median, p95 and max per-day tick.
- **Commands:** 220 valid commands through `game.dispatchCommand('iberia', cmd)`: alternating
  `setBudgetPriority` (army/works) and `marketTrade` (buy/sell 1 iron). All 220 succeeded.

## 3. Observer results (192 provinces, seed 1066)

| Checkpoint | Day | Wall time (cumulative) | Days/s | RSS | Max RSS | State checksum (SHA-256) |
|---|---|---|---|---|---|---|
| start | 0 | — | — | — | — | `5e92af0d828c2ed8cd8f66a6ffdf4044f8f51f654c02aaf5209edade9efce484` |
| 1 year | 365 | 3,476 ms | 105.0 | 149.9 MB | 151.5 MB | `5856abde1a1e9d1dbd6dabb3a4d301025309c856a93bcf0dc34c771c6972d39d` |
| 10 years | 3,650 | 38,866 ms | 93.9 | 306.5 MB | 312.2 MB | `bae96f2516102077f65fc70cac72c360bfc0b48ee83838b6361740ca0b3b1620` |
| 30 years | 10,950 | 156,791 ms | 69.8 | 378.4 MB | 388.0 MB | `9fcd2d24b24c236f2afdbb3448c1afb497bbee743b6b183d1f84c5b7aeab8bb2` |
| 50 years | 18,250 | 339,115 ms | 53.8 | 396.5 MB | 424.3 MB | `cd29cdd4599e0e075eb4449cd6d2092a3916fe5a2a565edf2b79bb92d7b16ab9` |

Per simulated year (50 samples): average 6,779 ms, median 6,399 ms, p95 11,026 ms, max
14,856 ms. Throughput falls from 105 days/s in year 1 to 53.8 days/s over 50 years; memory
grows from about 150 MB to about 425 MB max RSS, so long campaigns get slower and heavier.

**Determinism:** the fresh 1-year rerun took 3,585 ms and produced checksum
`5856abde1a1e9d1dbd6dabb3a4d301025309c856a93bcf0dc34c771c6972d39d`, exactly matching the
year-1 checkpoint of the 50-year run (day 365).

### Top functions by self time (50-year observer run, 339,225 ms sampled)

| # | Function | File | Self time | Share | What it is |
|---|---|---|---|---|---|
| 1 | `modifierSignature` | `state.js` | 142,498.7 ms | 42.0 % | Builds a long signature string for the modifier cache and loops all 192 provinces on every call. |
| 2 | `effectiveModifiers` | `state.js` | 47,325.8 ms | 14.0 % | Recomputes country modifiers when the signature changes; called very often. |
| 3 | `(anonymous)` | `state.js` | 27,153.5 ms | 8.0 % | Module-level helper loops in `state.js` (province/country scans such as `provinceListOf`/`countryProvinceIds` callbacks). |
| 4 | `aiThreatAssessment` | `diplomacy.js` | 17,320.8 ms | 5.1 % | AI threat scoring across neighbours, armies and treaties. |
| 5 | `processArmyUpkeepAndSupply` | `military.js` | 10,788.3 ms | 3.2 % | Daily army upkeep and supply pass. |
| 6 | `updateMilitaryDay` | `military.js` | 10,121.9 ms | 3.0 % | Daily military movement/battle/siege pass. |
| 7 | `shareBorder` | `diplomacy.js` | 5,295.8 ms | 1.6 % | Border adjacency check. |
| 8 | `findArmyPath` | `military.js` | 4,995.5 ms | 1.5 % | Army pathfinding. |
| 9 | `aiConstruction` | `ai.js` | 4,024.8 ms | 1.2 % | AI construction planning. |
| 10 | `countryProvinceIds` | `state.js` | 2,681.0 ms | 0.8 % | Province id list scan. |

**Top 3 systems:** the country modifier cache (`modifierSignature` + `effectiveModifiers` +
`state.js` anonymous helpers) accounts for about **64 %** of sampled self time; military daily
processing (`processArmyUpkeepAndSupply` + `updateMilitaryDay` + `findArmyPath`) about 7.7 %;
AI threat assessment (`aiThreatAssessment`) about 5.1 %. The same order appears in the
normal campaign year (modifierSignature 26.7 %, effectiveModifiers 16.2 %, state.js
anonymous 9.6 %, aiThreatAssessment 5.7 %).

## 4. Save, load, campaign year and commands

| Measurement | Result |
|---|---|
| 50-year save size | 6,318,670 bytes (JSON string from `serializeState`) |
| Serialize (5 runs) | median 53.349 ms, average 52.318 ms, p95 53.493 ms, max 56.482 ms |
| Deserialize (5 runs) | median 37.481 ms, average 49.332 ms, p95 56.157 ms, max 83.820 ms |
| Load preserves day, RNG, gameId, owner/controller map | yes |
| Load raw JSON checksum equal | no (see note below) |
| Campaign year (365 ticks) | 2,973 ms wall, 122.8 days/s; tick average 8.143 ms, median 4.699 ms, p95 23.932 ms, max 148.982 ms; checksum `bbdf2f6960cd69b041d4076ba719c25f0e098de92fdd15ae70ef0834c890642a` |
| Command dispatch (220 commands) | 187 ms wall total; average 0.012 ms, median 0.003 ms, p95 0.006 ms, max 1.605 ms; 220/220 ok; checksum `67ff11db33b197fbf70ee91cc8088df0fedfe05ed2283cdd2dcd0bcff9fdf460` |

**Save/load normalisation finding:** a load does not reproduce the exact JSON hash. On the
50-year state, 372 leaf values differ after `deserializeState` (259 in derived/ruler fields
such as `institutions`, `civProgress`, `council`, `factions`, ruler ambition/relations; 113
other normalised fields). Day, RNG state, game identity and every province owner/controller
are identical. This is existing 2.4.0 behaviour: `initializeState`/`initializeEmpires`
recompute derived caches and defaults on load. It matters for the new multiplayer snapshots:
a receiver that loads a host snapshot will get a slightly different raw JSON hash unless the
host hashes the state after the same initialisation pass, or the multiplayer checksum
excludes/normalises derived caches. This report does not change `save.js` or `state.js`.

## 5. Budgets (generous VM/CI thresholds)

| Budget | Limit | Measured | Result |
|---|---|---|---|
| 10-year observer wall time | ≤ 150,000 ms | 38,866 ms | PASS |
| 30-year observer wall time (cumulative) | ≤ 360,000 ms | 156,791 ms | PASS |
| 50-year observer wall time | ≤ 600,000 ms | 339,115 ms | PASS |
| 50-year observer throughput | ≥ 15 days/s | 53.8 days/s | PASS |
| Determinism (fresh 1-year rerun) | exact checksum match | match | PASS |
| Save serialize median | ≤ 2,000 ms | 53.349 ms | PASS |
| Save deserialize median | ≤ 4,000 ms | 37.481 ms | PASS |
| Save/load keeps day, RNG, identity, territory | true | true | PASS |
| Campaign year (365 ticks) | ≤ 45,000 ms | 2,973 ms | PASS |
| Command dispatch average | ≤ 50 ms | 0.012 ms | PASS |
| Command dispatch max | ≤ 500 ms | 1.605 ms | PASS |

Raw save/load checksum equality is printed as information only; it is not a budget because of
the derived-cache normalisation described above.

## 6. Recommendations (not applied)

1. **Cache the province part of `modifierSignature` per country** (`state.js`). Today every
   `effectiveModifiers()` call scans all 192 provinces for `controller === cid`, sums
   `localMods` and concatenates identities, then builds a long string. A province-side
   aggregate cache invalidated by a cheap stamp (or a short hash instead of a full string)
   would remove most of the 42 % self time. Must be checked with the fixed-seed checksums
   above before/after; only identical checksums are acceptable.
2. **Cache `aiThreatAssessment` per AI think tick or by a threat stamp** (`diplomacy.js`);
   it is called repeatedly inside the same think pass (5.1 % self time).
3. **Precompute border adjacency sets for `shareBorder`** (`diplomacy.js`, 1.6 %) and keep
   `countryProvinceIds` results in a small cache invalidated on ownership change (0.8 %).

These are hypotheses from the profile, not measured speedups. Apply one at a time and rerun
`tools/profstest.mjs`; the determinism budget must stay PASS with identical checkpoints.

## 7. Limits

- Shared 2-vCPU cloud VM with other workstreams running; wall times varied from 285 s to
  446 s for the same 50-year work across runs (this report uses the final PASS run, 339 s).
- Only one fixed seed/scenario and one world size are measured for the observer runs.
- 10- and 30-year values are cumulative prefix timings from one 50-year run, not three
  separately started processes.
- Sampling profiler self time is approximate and includes its own small overhead; native
  functions appear as `(native)` and V8 inlining can hide small helpers.
- No typical-desktop baseline exists; no browser, 2D/3D map or UI rendering was measured.
- The run measured version 2.4.0 / schema 6 code before the 3.0.0 version bump. Re-run the
  tool after the final 3.0.0 code is frozen to refresh checksums and timings; this was not
  done before publishing 3.0.0.

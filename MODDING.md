# Caldrith — Grand Strategy Modding

This document describes the data-only mod layer in `src/grandstrategy/modding.js`. It is written in plain JavaScript (no build step, no dependencies) and runs in the browser and in Node.

## 1. What a mod is

A mod is one JSON bundle. It is validated in full before anything is changed. A bad bundle is rejected without touching any registry.

```json
{
  "schema": "caldrith-gs-mod/1",
  "id": "my_mod",
  "name": "My Mod",
  "version": "1.0.0",
  "author": "Optional Author",
  "description": "Optional text.",
  "content": {
    "techs": {
      "add": [
        {
          "id": "my_clockwork",
          "name": "Clockwork Mills",
          "branch": "Science",
          "era": 2,
          "cost": 220,
          "days": 420,
          "prereq": ["three_field"],
          "effects": { "buildSpeed": 0.08, "prestige": 2 },
          "desc": "Water-driven workshops speed up construction."
        }
      ]
    },
    "events": {
      "add": [
        {
          "id": "my_event",
          "category": "Economic",
          "title": "A New Fair",
          "desc": "Merchants ask for a charter.",
          "trigger": "always",
          "weight": 5,
          "cooldownDays": 300,
          "choices": [
            { "text": "Grant the charter.", "effects": { "gold": 40, "estate": { "merchants": 6 }, "mods": { "tradeMult": 0.03 } } },
            { "text": "Refuse.", "effects": { "gold": 20, "estate": { "merchants": -4 } } }
          ]
        }
      ]
    }
  }
}
```

Top-level fields: `schema` (required, must be `"caldrith-gs-mod/1"`), `id` (required, lowercase letters, digits, `_` or `-`, 2–64 chars), `name` (required), `version` (required), `author` and `description` (optional), `content` (required). Custom metadata fields must start with `x_`.

A content section is an object with optional `add` and `replace` arrays. `add` inserts new entries; `replace` replaces an existing entry with the same `id` in the same position (order is preserved) and updates the derived `*_BY_ID` map. Adding an id that already exists, replacing an id that does not exist, or listing an id twice is an error.

Content ids must match `^[a-z][a-z0-9_]{1,63}$`. User-visible names and descriptions must be non-empty strings.

## 2. Content sections

### Runtime sections (patched immediately)

| Section | Entry shape | Notes |
|---|---|---|
| `techs` | `id, name, branch, era (1–3), cost (1–100000), days (4–7300), prereq[], effects{}, desc` | `effects` uses known modifier keys only; `prereq` ids must exist after the bundle is applied; cycles are rejected. |
| `focuses` | `id, name, category, days (1–3650), cost{}, prereq[], exclusive[], effects{ mods, one }, desc`, optional `country` | `prereq` and `exclusive` reference focuses that exist after the bundle is applied; self-references and cycles are rejected. `one` keys must be resources or `gold`. |
| `events` | `id, title, desc, category?, trigger, weight (1–100), cooldownDays?, choices[1–6]` | Each choice is `{ text, effects }`. See the trigger list below. |
| `decisions` | `id, name, desc, cost{}, req?, effects{}, cooldownDays (0–36500)` | Supported `req` keys: `admin`, `stability`, `prestige`, `goldLt`, `stabilityLt`. |
| `buildings` | `id, name, desc, cost{}, days (1–3650), maxLevel (1–20), requires{}, requiresCoast?, requiresTech?, effects{}, icon?` | `requires` maps existing building ids to level 1–20. `effects` keys are limited to supported building effects. |
| `templates` (units) | `id, name, desc, units{ infantry, cavalry, artillery }, speed/attack/defense (0.1–5), costPerReg (1–1000), requiresTech?, upkeepMult?` | Army unit category: unit counts are integers 0–200 and total 1–300; unit type keys must exist in the base templates. |
| `mapModes` | `id, name, desc, legend?[]` | `legend` entries are `{ color, label }` (hex colour or CSS `rgb()`). A new mode appears in the map-mode selector; the current renderer falls back to default province colours for modes it does not know. |
| `doctrines` | `id, name, desc, effects{ modifier keys }, cost{ gold?/influence?/prestige? }` | Military doctrines patched into `GS_DOCTRINES` and `GS_DOCTRINE_KEYS`. `effects` accepts known simulation modifier keys only (including `armyEquip`), at least one modifier; `cost` is required. Replacements keep key order. |
| `countryIdentities` | `id, name, desc, mods{ modifier keys }` | National identity traits patched into `GS_TRAITS`. `mods` accepts 1–20 known modifier keys. A country content pack in the same bundle can use a new identity in its `traits` list. |

### Boot content packs (patched, affect new campaigns)

| Section | Entry shape | Behaviour |
|---|---|---|
| `terrains` | `id, name, food/build/defense/supply (0.1–3), elevation (0–1), color` | Added to `GS_TERRAINS`; replace keeps the key. |
| `governments` | `id, name, desc, mods{ tax, stability, admin, recruit, research, diplo, legitimacy }` | Added to `GS_GOVERNMENTS`. |
| `estates` | `id, name, desc, influence, loyalty, wealth (0–100)` | Added to `GS_ESTATES` and `GS_ESTATE_KEYS`. |
| `laws` | `id, name, options[2–8]{ id, name, desc, effects{}, estates{} }` | Added to `GS_LAWS`/`GS_LAW_BY_ID`; `estates` keys must exist after the bundle is applied. |
| `victories` | `id, name, desc` | Added to `GS_VICTORIES`. |

Boot packs are applied by the module, but a running campaign has already created its state. Boot mods should be loaded before a new campaign starts (`loadBootMods()`), so new campaigns use the new content. Loading them through the manual API mid-game returns a warning.

### Stored content packs (validated and stored only)

| Section | Entry shape | Reason |
|---|---|---|
| `countries` | Full realm definition (`id, name, short, color, color2, capital, government, culture, religion, personality, traits, ruler, heir, desc`) | World generation and the country index need a generation step; validated and stored, not hot-patched. |
| `provinces` | `id, country, name, lon, lat, terrain, resource?, capital?` | World map geometry is built and cached per seed; validated and stored. |
| `scenarios` | `id, name, desc, startDate, endDate, bonus, playerTreasury, objective` | Dates must be valid `YYYY-MM-DD` (years 500–2500) and `endDate` must be after `startDate`. Validated and stored. |
| `resources` | `id, name, color, basePrice (0.01–1000)` | Economy output tables use fixed channels; validated and stored. |
| `policies` | `{ area, id, name, desc, effects }` | Validated and stored; each entry is one policy option. |
| `nationalObjectives` | `id, name, desc, kind (growth/prosperity/development/research/diplomacy/military/stability/dynasty), target (0–1,000,000), reward{ gold?, prestige?, influence? }` | Validated and stored as a content pack. At least one reward key is required; each reward is 0–100,000. The base objectives engine currently creates objectives from its built-in kinds, so stored objectives are forward-compatible data until a campaign consumes them. |

Cross-references in stored packs are checked as one combined final world: a new country must have a capital province that exists and belongs to it, every province's `country` must exist, and province terrain/resource ids must exist (resources may be added in the same bundle). Stored packs appear in `listLoadedMods().storedSections`; they are re-validated on each boot, but this layer does not mutate the live world/economy registries for them.

## 3. Validation rules and semantics

`validateModBundle(bundle)` returns `{ ok, errors, warnings, plan }` and never mutates anything.

Checks include:

- Structure: object, schema, required strings, known sections and section keys, entry shapes.
- Safe ids: lower-case id pattern, no `__proto__`, `constructor` or `prototype` keys in effect objects.
- Duplicates: duplicate ids inside a section, collisions with existing registries, `add`/`replace` overlap, missing replace targets.
- Numeric bounds: costs, days, cooldown, weights, eras, levels, unit counts, prices, terrain stats, effect bounds (multiplier-like modifiers must stay between −5 and 5; other modifiers between −100 and 100; resource/gold/population effects up to ±1,000,000; law/policy estates −100 to 100).
- Cross-references: tech/focus prerequisites and exclusives (with cycle detection), `requires` buildings, `requiresTech`, `one` resources, cost resource ids, event estate keys, law/policy estate keys, stored country/province/terrain/resource references.
- Events: trigger must be one of the supported names, 1–6 choices, each choice has non-empty text and a supported effect object.
- Dates: valid calendar dates and start before end.

Supported event triggers in this build:

`always`, `none`, `food_low`, `food_surplus`, `stability_low`, `stability_mid`, `prestige_high`, `war_exhaustion`, `trade_boom`, `stability_high`, `low_legitimacy`, `high_corruption`, `unrest`, `at_war`, `peace`, `urban_crowding`, `migration_pressure`, `dynasty`, `low_military_loyalty`, `plague_risk`, `low_approval`, `economic_crisis`, `famine`, `urban_disease`, `dynasty_age`, `military_unrest`

Unknown triggers are rejected.

Effect keys accepted in event/decision choices: `gold`, `stability`, `legitimacy`, `prestige`, `influence`, `population`, existing resource ids, `mods` (known modifiers), `estate` (known estates), and `relationAll` (event choices only). Modifier keys are the ones used by `effectiveModifiers` in `state.js`, for example `foodMult`, `taxMult`, `tradeMult`, `buildSpeed`, `researchMult`, `adminMult`, `armyAtk`, `armyDef`, `armyEquip`, `orgMult`, `supplyMult`, `navalCap`, `popGrowth`, `stability`, `prestigePerTurn`, `corruptionDown`.

### Category coverage

All requested 2.0.0 data categories have a validated section: **countries** (`countries`), **country identities** (`countryIdentities`), **scenarios** (`scenarios`), **buildings** (`buildings`), **units** (`templates`), **technologies** (`techs`), **governments** (`governments`), **events** (`events`), **decisions** (`decisions`), **laws** (`laws`), **national objectives** (`nationalObjectives`), **victory conditions** (`victories`), **map modes** (`mapModes`), **military doctrines** (`doctrines`). Existing sections `focuses`, `provinces`, `terrain`, `estates`, `resources` and `policies` remain supported.

## 4. Applying, listing and removing mods

```js
import { applyModBundle, listLoadedMods, removeMods, validateModBundle } from './src/grandstrategy/modding.js';

const check = validateModBundle(bundle);
if (check.ok) {
  const result = applyModBundle(bundle); // { ok, errors, warnings, applied, stored, mod? }
  console.log(result.applied);           // e.g. ['techs', 'events']
  console.log(listLoadedMods());
}
removeMods();                            // restores every patched registry to its pre-mod contents
```

- `applyModBundle(bundle, opts)` validates first. If anything fails, it returns `{ ok: false, errors }` and changes nothing. `opts.dryRun` validates and reports the sections without mutating or registering the mod.
- A mod id can only be loaded once at a time. A new mod may reference content added by an already loaded mod because validation runs against the live registries plus the new bundle.
- `removeMods()` restores all registries in place (arrays, maps, `GS_ESTATE_KEYS`, `GS_DOCTRINE_KEYS`, and `*_BY_ID` maps) to the state before the first loaded mod, clears the loaded-mod list and stored packs, and returns `{ ok: true, removed }`.
- `listLoadedMods()` returns defensive copies with metadata, applied sections, stored sections and warnings.

## 5. Safe boot hook

```js
import { loadBootMods } from './src/grandstrategy/modding.js';

// Call before creating the game state (before new GrandStrategyGame / createState).
const boot = loadBootMods();
// boot = { ok, loaded, errors, warnings, mods }
```

`loadBootMods()` reads, in this order:

1. `window.CALDRITH_MODS` — a bundle object, an array of bundles, or a JSON string containing either.
2. `localStorage.getItem('gs_mods')` — JSON containing a bundle object or an array of bundles.

Both sources are optional and are read inside `try/catch`. Missing browser globals return `{ ok: true, loaded: 0, errors: [], warnings: [], mods: [] }`. Invalid JSON or wrong value types produce an error entry and are ignored; no exception escapes. Each bundle is validated and applied transactionally, so a bad bundle cannot be half-applied. Valid bundles from the other source still load, while `ok` is `false` if any source or bundle failed.

Example `gs_mods` value in DevTools:

```js
localStorage.setItem('gs_mods', JSON.stringify([
  { schema: 'caldrith-gs-mod/1', id: 'my_mod', name: 'My Mod', version: '1.0.0', content: { /* ... */ } }
]));
location.reload();
```

For tests or non-browser hosts, pass explicit sources: `loadBootMods({ window: fakeWindow, storage: fakeStorage })`.

## 6. Hard limits and safety

- Mods are data only. No executable code, HTML or scripts are accepted.
- `validateModBundle` runs every check before `applyModBundle` mutates anything; `applyModBundle` additionally snapshots all mutable registries and restores them if a mutation throws.
- Mods cannot remove base content; only `add` and `replace` are supported.
- A replaced entry is validated as a complete entry; it does not inherit missing fields from the original.
- Stored content packs (countries, provinces, scenarios, resources, policies, nationalObjectives) are validated and stored for future boot integration, not patched into the live world generator or fixed economy channels. Treat them as forward-compatible data packs, not complete new-world support. Runtime doctrine and country-identity entries are patched immediately and rolled back with `removeMods()`.
- Boot content packs (terrains, governments, estates, laws, victories) mutate registries immediately; use `loadBootMods()` before starting a campaign so state creation sees them. Loading them into an existing campaign requires a new campaign for full effect.
- Added map modes are selectable but render with the default political colour scheme until a renderer understands the mode; legend data is preserved for future UI support.
- The mod API lives in `src/grandstrategy/modding.js`. Existing save keys (`gs_save_*`, `gs_settings`) and Classic RTS files are never touched by this layer.

## 7. Tests

```bash
node tools/modtest.mjs
```

`tools/modtest.mjs` is a dependency-free Node test suite covering valid runtime additions, `*_BY_ID` updates, order-preserving replacements, rollback on rejection, `removeMods` restoration, stacked mods, duplicate mod ids, malformed JSON handling, boot-source loading, stored content packs, boot content packs, cross-reference validation, doctrine/country-identity/national-objective validation, transactional rejection of partly valid bundles, and id safety. Current result: **299 passed, 0 failed**.

## 8. 2.0.0 expanded categories

Version 2.0.0 adds validated categories while keeping the `caldrith-gs-mod/1` schema and transactional apply/rollback:

- **`doctrines`**: add or replace military doctrines (`id`, `name`, `desc`, `effects`, branch/requirements as supported by the runtime list), with `GS_DOCTRINES` / `GS_DOCTRINE_KEYS` updated and rollback restored on failure.
- **`countryIdentities`**: add or replace realm identity blocks in the country-identity registry (`data_countries.js` refs), so mod realms can carry traits, advantages, drawbacks, laws, starting resources and objectives.
- **`nationalObjectives`**: validated and stored proposals for national objectives (id, name, desc, goal type, target, rewards). They are kept for future boot/objectives integration and are not yet consumed by `objectives.js`; existing built-in objectives are unchanged.

Cross-reference validation covers new categories (for example doctrines referenced by country identities and objective goal types), duplicate IDs are rejected, and any failure leaves every registry byte-identical to before the pack was applied. Boot content packs for terrains, governments, estates, laws and victories retain their earlier behaviour. `tools/modtest.mjs`: 299 passed, 0 failed.

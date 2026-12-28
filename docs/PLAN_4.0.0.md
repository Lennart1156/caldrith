# Caldrith 4.0.0 — The Golden Crown Update: plan

Date: 2026-12-27. Based on 3.5.0 (local commit `7da1354`). This is a major version: two new
Classic RTS civilizations, a new Classic RTS game mode with its own hero unit and campaign
chapter, and a new Grand Strategy layer of Wonders, Golden Ages and legacy scoring (save schema 8).

## Why this update is big

4.0.0 adds more playable content and a new strategic layer to both games:

- **Classic RTS** gets a new way to play (**Regicide**), three new campaign chapters and **two new
  civilizations** (ten in total), each with a unique unit, two unique technologies, original
  vector art and icons, and full English, German and Polish text.
- **Grand Strategy** gets **Wonders** (one-of-a-kind realm monuments built in real provinces),
  **Golden Ages** (earned three ways) and legacy achievements, integrated with the economy,
  modifiers, AI, chronicle, save schema and UI.
- The release is verified with a new dedicated test suite, the existing suites, a full Classic
  balance matrix with all ten civilizations, and live GitHub Pages verification.

Working title: **Caldrith 4.0.0 — The Golden Crown Update**.

## Pillar A — Classic RTS: Regicide

- **New game mode:** `mode: 'standard' | 'regicide'` in the match configuration, selected on the
  setup screen, preserved in saves and multiplayer config, and listed in `DEFAULT_MATCH`.
  Standard matches keep the fixed-seed digest `aa017c82`; all existing rules stay unchanged.
- **Sovereign unit:** every player starts a Regicide match with one Sovereign near the Town
  Center. It is a strong but replaceable hero (class `hero`): not trainable, not garrisonable,
  not boardable on ships. If the Sovereign dies, that realm is defeated at once, regardless of
  villagers or Town Centers. The last realm with a Sovereign wins a **Regicide victory**; normal
  objective victories (Wonder, Relics, Economic) remain possible.
- **AI protection:** in Regicide the AI never sends its Sovereign with its armies and keeps it near
  its Town Center, while its normal armies still attack. Enemy AI can win by killing the player's
  Sovereign.
- **Interface and text:** a Game mode selector and hint on the setup screen, a Regicide badge in
  the match HUD, a selection hint for the Sovereign, Regicide victory and Sovereign-fallen defeat
  messages, and translated names/descriptions in EN, DE and PL.
- **Campaign Chapter IX — The Crown in the Storm:** a Kaldmark Regicide scenario with Valdoria as
  the rival crown. Objectives: protect the crown, muster an army and take the enemy Sovereign.

## Pillar B — Classic RTS: two new civilizations

New playable realms join the eight existing ones (ten total):

- **Brammoor — Siege.** A mountain realm of quarries and siege yards. Cheaper, tougher siege
  engines and a cheaper Siege Workshop. Unique unit: **Brammoor Colossus** (armoured siege engine
  trained at the Castle). Unique technologies: **Quarry Engineering** (cheaper, tougher siege) and
  **Siege Masters** (stronger, faster siege).
- **Sylvanor — Woodland.** A forest confederation of archers and trackers. Faster, cheaper archers
  and better wood gathering. Unique unit: **Thornwood Stalker** (long-range Castle archer).
  Unique technologies: **Deepwood Lore** (wood gathering and archer range) and **Silent Hunters**
  (faster, stronger archers).

Each civilization gets its own banner icon, unit icon, hand-drawn vector sprite in `unitart.js`,
leader and city names, English/German/Polish text, and two campaign chapters:

- **Chapter X — The Anvil of Brammoor:** build siege workshops, field Brammoor siege engines and
  break the Grimhold mountain gate.
- **Chapter XI — The Whispering Wood:** muster Sylvanor archers, research the woodland arts and
  drive the Kaldmark host from the forest.

`tools/makeicons.mjs` regenerates the new SVG icons; all ten civilizations enter the round-robin
balance matrix (the Europe — Nations scenario stays eight-player and rotates through the ten
civilizations).

## Pillar C — Grand Strategy: Wonders, Golden Ages and legacy

- **Wonders (one per realm at a time, unique in the world):** eight new monuments built in a real
  province: Grand Cathedral, Royal Library, Grand Exchange, Colossal Lighthouse, Citadel of Kings,
  Hall of Champions, Imperial Observatory and Great Hospital. Each has requirements (coastal,
  building level, population), a real gold and goods cost, 360–420 days of construction, a
  permanent national modifier applied through `effectiveModifiers`, a province boost, a landmark,
  prestige, history entries and notifications. A wonder under construction is claimed; only one
  realm can build a given wonder. Losing the province cancels the work with a half refund.
- **Golden Ages:** each realm has a **Splendour** score from prestige, culture, stability,
  civilisation stage and completed Wonders. At 65 Splendour, outside an active Golden Age and its
  cooldown, the realm may begin a five-year **Golden Age of Letters**, **Golden Age of Trade** or
  **Golden Age of Arms**, each with real modifiers. A Golden Age ends after 1,825 days and has a
  five-year cooldown. Splendour and Golden Ages appear in a new **Legacy** panel with the Wonder
  list, requirements, costs, build buttons, progress and the full breakdown.
- **AI:** AI realms start Golden Ages when eligible, choose a type that fits their needs, and
  save for and build Wonders that suit their strategy. They pay the same costs and follow the same
  claim rules. New AI decision entries record Wonder starts/completions and Golden Ages.
- **Legacy:** two new achievements — **Master Builder** (three Wonders) and **Golden Age** (one
  completed Golden Age with a Wonder standing) — and one new Legacy panel in the navigation.
- **Save schema 8:** migration 7 → 8 adds Wonder and Golden Age fields to every realm; older saves
  load unchanged in play. Shared campaigns and state hashes include the new deterministic fields.

## Tests and verification

- New `tools/crownstest.mjs` covering Regicide rules, AI protection, save/load, multiplayer config,
  new civilizations (data, icons, art calls, techs, AI training), campaign chapters, Wonders
  (requirements, claim race, cost, progress, cancellation/refund, modifiers, landmarks, save/load),
  Golden Ages (Splendour, thresholds, start/end/cooldown, modifiers, AI, UI markup), schema 8
  migration, achievements and DE/PL translations.
- Existing suites: `simtest` (standard digest `aa017c82` unchanged), `battletest`, `gstest`,
  `modtest`, `savetest`, `multiplayer-test`, `gsmp-test`, `maptest`, `a11ytest`, `stresstest`,
  `langcheck`, `node --check`.
- Full Classic balance matrix re-run with ten civilizations and determinism check; report and QA
  document the actual result, runtime and any flags. No balance value is changed without evidence.
- Honest limits: no browser or Chromium is available, so all UI is checked headlessly at the
  markup and simulation level; new sprites and the 3D/2D map are not viewed by eye.

## Release steps

1. Implement Pillar A, B and C.
2. Add the new suite plus regression checks; run `node --check`, all suites, `langcheck`, and the
   Classic balance matrix.
3. Bump version to 4.0.0 (`package.json`, `GS_GAME_VERSION`, `index.html`, test assertions),
   schema to 8, update `tools/balance.mjs` and docs (`RELEASE_NOTES_4.0.0.md`, `QA_REPORT_4.0.0.md`,
   `BALANCE_REPORT.md`, README, HANDOFF, ARCHITECTURE, DESIGN docs, DEVELOPMENT_CHECKLIST).
4. Commit locally on the chat branch; publish to GitHub `main`, tag `v4.0.0`, create the release
   **Caldrith 4.0.0 — The Golden Crown Update**, and verify live Pages with a cache-buster.

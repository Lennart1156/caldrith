# Caldrith — Grand Strategy Balance Notes

Version 1.6.0 (refinement pass) · save schema 2 · seed 1066 unless stated · scenario *The Fractured Kingdoms*

## 1. Goals

- A player realm should be able to pay its starting bills with a small surplus or a manageable deficit, never an instant death spiral.
- Buildings, technologies, doctrines and society values should matter without multiplying output without limit over 50+ year campaigns.
- AI realms should develop research and economies at a believable pace and not collapse into permanent war or bankruptcy.
- Wars should end: occupations transfer through peace treaties, long fully occupied dead states collapse, and AI realms observe a post-war cooldown.
- These notes describe design intent and observed checks, not a mathematically solved equilibrium. A broad multi-seed Grand Strategy balance matrix for the 96-province world is still future work.

## 2. Starting position (seed 1066, 1.4.0)

Each realm in *The Fractured Kingdoms* starts with **12 provinces** (96 in total, up from 8 / 64 in 1.3.0), one army and one fleet, but the realms are no longer symmetric. Country identity data now gives each realm its own government, three traits (first unique), starting laws, resource stockpiles, treasury, development extras, army template/scale, fleet and three objectives; terrain, climate and the three new provinces per realm add further differences. The earlier opening-budget tables (64 provinces, 8 per realm, symmetric starts) are obsolete and no fresh measured per-realm opening-budget table is reproduced here yet.

Player and AI realms can influence their economy with the new systems:

- **Provincial society:** `livingStandard`, `unemployment`, `literacy` and `industry` start at generated values, drift each month toward targets supported by local economy, urbanisation, markets, workshops, schools, granaries and stability, and feed population growth. Poor living standards and high unemployment reduce growth and push small migration flows toward neighbouring same-realm provinces with better conditions.
- **Climate and weather:** every province has a climate zone derived from latitude/longitude, with season- and weather-adjusted temperature. Weather and season affect food output and army movement; climate affects living-standard targets and birth rates.
- **Industry:** workshops, mines, markets and ports raise provincial `industry`, which feeds tools and cloth output in `provinceOutput`.
- **Buildings:** **Bridges and Culverts** require a road level and add infrastructure, supply capacity and trade; **Public Granaries** add supply capacity, food multiplier and agriculture and raise living-standard targets slightly; **Sawmills** turn forest/timber provinces into real timber output. Build and development costs now depend on terrain (plains cheaper, mountains and dense forests more expensive), and terrain also changes defence, supply and trade output.
- **Technologies:** the six 1.4.0 era-2 technologies (Land Reclamation, Chartered Companies, Military Academy, Road Engineering, State Archive, Shipbuilding Yards) cost 230–250 gold and take 540 days; the refinement pass adds four more (Watermills, Royal Post, Printing Workshops, Banking Houses), for 34 technologies in total. Technologies behind the leader gain a bounded catch-up bonus (`techLag`, at most +15% research speed).

Existing balance levers kept from 1.3.0:

- Province tax factor 0.94 of economic output in `provinceOutput` (`state.js`).
- Administration upkeep 1.8 gold per controlled province; building upkeep 0.35 gold per building level (`economy.js`).
- Building effect values use percentage/local-modifier scale; `effectiveModifiers` aggregates local building modifiers and `provinceOutput` caps them (production +35%, trade +30%, local tax +25%).
- Research durations: era 1 technologies 320 days, era 2 technologies 540 days (costs roughly 120–270 gold).
- Bankruptcy: treasury below −800 triggers default (debt cleared, −12 stability, −8 prestige) instead of an unrecoverable debt spiral.
- AI development: realms above their difficulty-dependent treasury threshold invest surplus gold and stone in provincial development (up to development 10). Rich realms also buy missing construction goods and keep a difficulty-scaled reserve.

## 3. Military, war and peace balance

- Army upkeep is 4 gold per regiment strength × template upkeep multiplier (Mercenary Company ×1.5); fleets cost 3 gold per warship + 2 per transport. Longer campaigns and larger realms mean army and fleet upkeep remains the largest discretionary expense.
- **Doctrines:** Feudal Host lowers recruitment cost, adds defence and a little organisation; Standing Army adds organisation and attack but raises gold upkeep by 3%; Cavalry Shock adds attack and march speed but lowers defence; Defensive Warfare adds defence and fortification but slightly lowers attack. Switching costs 10–15 influence and has a 180-day cooldown.
- **Equipment and experience:** armies start around 70–76 equipment; battles wear equipment and supply shortages hurt organisation and morale. Generals gain experience in battle (25 experience per skill level, trait at the second battle), so experienced command is a real long-term advantage.
- **Frontlines:** fronts hold assigned armies at defensive postures, recover organisation before attacks and switch stance based on strength, personality/goals and war exhaustion. AI creates and maintains fronts automatically.
- **War goals and occupation:** a war defaults to the target capital as its objective, giving bonus war score when held. Occupation is separate from ownership; provinces change owner only via a peace treaty or collapse.
- **Peace logic (`diplomacy.js`):**
  - winning side demands at most **one occupied province**;
  - losing side surrenders **one occupied province** when the war is clearly lost;
  - tired sides (low stability, high exhaustion) and long stalemates accept **white peace**;
  - an AI realm that has no controlled provinces and no field army for **365 days** collapses and its land passes to its controllers;
  - AI war cooldown after a war: **480 days**.
- **Tension and memory:** wars, battles, rivalries, broken-treaty memories and war exhaustion raise world tension; AI war decisions become more cautious when tension is high. Cancelling an alliance, defensive pact, federation or guarantee or declaring war on a treaty partner records a memory that lowers future treaty acceptance for 8–12 years.
- **Vassals and independence:** vassals build liberty desire from cultural difference, overlord instability, war exhaustion and low legitimacy. High liberty desire (threshold 72 in AI diplomacy) can lead to a declaration of independence and an independence war, which also removes the vassal's tribute relationship and adds a broken-oath memory.

## 4. Society, research and dynasty balance

- **Estates:** eight estates now exist (burghers and administration added). Each law, decision and event shifts several estates; `convene_estates` improves burghers, officials, nobility, clergy and peasantry at a gold cost with a 240-day cooldown, while `war_taxes` funds a war with gold but hurts peasants and burghers and pleases the military.
- **Ruler alignment and succession:** every ruler has one of five alignments that adds modest modifiers (for example Militarist +4% attack/+2% defence, Reformer +5% research/+4% administration, Trader +6% trade/+2% tax). Child rulers start a regency (−4% administration, slower legitimacy) until age 16; elective or weak successions can start a two-year dispute (−stability/legitimacy). These are periodic costs, not permanent penalties, and are cleared by `processRulerLifecycle`.
- **Research catch-up:** `techLag` grants `min(0.15, techLag × 0.015)` extra research speed daily. With 34 technologies the maximum bonus is reached around a 10-technology gap.
- **Events:** 17 event families exist, including disease outbreaks in crowded or poor provinces, migration waves, dynastic marriages, military discontent and toll disputes. Triggers read real state (urbanisation, living standards, war exhaustion, estate loyalty, trade agreements, ruler tenure), so events do not fire purely at random.

## 5. Observed long simulations (`tools/gstest.mjs`)

The current headless suite (311 passed, 0 failed) runs these long simulations on the 96-province world:

| Simulation | Simulated span | Checks |
|---|---:|---|
| Two-country, idle player (seed 2002 scenario setup) | 25 years | valid date, every province has valid owner/controller, treasury/economy within bounds, no runaway population |
| Observer, four-country scenario (seed 2003) | 12 years | advances, all realms AI-governed, realms remain recoverable, AI wars do not run forever |
| Observer, all eight realms (seed 2004) | 15 years from 1066 | no crash, most realms develop research/economies, population changes gradually, no realm loses all provinces without defeat record |
| Observer, eight realms short run (history/snapshot test seed 3110) | 370 days | yearly map snapshots and statistics recorded |

The suite prints a 15-year AI report when run. A separate manual 15-year observer run on seed 1066, Standard difficulty, after the refinement-pass AI tuning (24 concurrent works, market buying, larger armies) ended with: Iberia 187 gold / 12 provinces; Francia 9,455 / 15; Britannia 20,508 / 5; Germania 529 / 5; Italia 116,588 / 20; Byzantium 16,313 / 12; Scandinavia 387 / 11; Rus 8,013 / 16. All eight realms were still alive, and Italia held 20 of 96 provinces, so no realm was close to unstoppable. However, this is one seed: Germania and Britannia had lost provinces while Italia and Francia grew, and Italia's treasury shows that late-game gold accumulation is still not solved.

Reading the checks:

- Long simulations on 96 provinces complete without crashes, invalid owners or runaway population; AI realms keep valid armies and province links.
- AI realms choose doctrines, maintain long-term goals and act on them (research, construction, army size, frontlines).
- Because each realm now has 12 provinces instead of 8, army sizes and frontier distances are larger; opening-bill and war-duration numbers from 1.3.0 should not be reused without re-measuring.

## 6. Diplomacy and AI acceptance observations (tested)

- Diplomatic offers are accepted in tests at high relations/trust (non-aggression pact, trade agreement, alliance, defensive pact, federation), and trade agreements/federations create visible trade agreements.
- Peace tests confirm invalid demands (provinces not controlled by the proposer) are rejected, a valid deal transfers exactly the occupied province, creates a truce and restores relations, and history records the peace.
- `collapseCountry` and `processCollapse` are covered through the fully-occupied/no-army rule.
- Defensive pacts call partners into war; a vassal can declare independence and start a war; breaking vassalage leaves a memory; rivalries can be declared/ended and raise world tension; broken-treaty memories lower acceptance.

## 7. Refinement-pass checks (2026-12-21)

- **Difficulty is competence-only:** a unit test starts Easy and Expert states with the same seed/scenario and asserts identical starting treasury and resource stockpiles; difficulty only changes think interval, sloppiness, foresight, extra-project threshold, war caution, reserve buffer and development threshold.
- **Long simulations still pass:** `gstest` includes the 25-year two-country, 12-year four-country observer, 15-year eight-realm observer (seed 2004) and short history runs; AI plan/threat checks pass for every AI realm.
- **Country starts differ by identity:** test verifies all 8 realms have 3 traits with unique first traits, 8 distinct personalities, at least 5 governments and at least 6 distinct start treasuries/populations; dossier statistics match a real preview state.
- **Victory thresholds** now match `GS_VICTORIES` text and are tested for all eight victory paths; the old mismatch (24 provinces instead of half the map, 1600 instead of 2000 gold) is fixed.
- **Late-game gold:** still the weakest observed area; see the 15-year observer table above. Extra sinks remain future work.

## 8. Known balance limits and next steps

1. No full multi-seed, all-country balance matrix for Grand Strategy (96 provinces, 34 technologies, 22 events) yet; current evidence is unit scenarios, one manual 15-year seed and the long simulations in the suite.
2. Compile a fresh measured opening budget and multi-seed 15-year observer table per realm, now that starts are asymmetric.
3. Provide stronger late-game gold sinks / diminishing returns for rich AI economies and check whether Germania/Britannia's early province losses on seed 1066 are typical or a tight-opening problem.
4. Test whether Easy/Standard/Hard/Expert produce visibly different outcomes without income bonuses, across several countries and seeds.
5. Classic RTS balance is separate and unchanged; its 57-match study lives in `BALANCE_REPORT.md` (written for 1.4.0, determinism PASS).

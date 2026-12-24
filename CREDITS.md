# Credits and license

Caldrith: The Ages of Civilization was made by **Lennart1156** and **Freebuff** 🤞.

**Game tester:** Luis.

The game code, design, civilization and place names, maps, world balance,
sound and interface artwork were made for this project and released under the
MIT License (see `LICENSE`).

## Art and interface

- **Classic world art:** drawn in code on canvas (`src/renderer.js`,
  `src/terrain.js`, `src/buildingart.js`, `src/unitart.js`).
- **Classic icons:** the 155 interface icons in `assets/icons/` are drawn by
  `tools/makeicons.mjs`. Run `node tools/makeicons.mjs` to rebuild them.
- **Grand Strategy icon set:** the 61 line icons in `assets/ui/` are drawn by
  `tools/makeuiicons.mjs` and coloured by the interface.
- **Heraldry:** the eight realm coats of arms in `assets/heraldry/` are
  original vector drawings built by `tools/makeheraldry.mjs`.
- **Atmospheric artwork:** the title backdrops, eight ruler portraits and four
  event illustrations in `assets/art/` were generated for Caldrith with
  Freebuff image tools and are original project assets.
- **Sound:** synthesized in code with Web Audio (`src/audio.js`).
- **Brand mark:** the Caldrith emblem and favicon live in `assets/brand/`.

## Typefaces

The game bundles these open-source typefaces as self-hosted woff2 character
subsets in `assets/fonts/`, under the SIL Open Font License 1.1 (full text and
copyright notices in `assets/fonts/OFL.txt`):

- **Cormorant Garamond** — titles and narrative headings.
- **Cinzel** — the Caldrith display wordmark and map labels.
- **Barlow Semi Condensed** — interface text, menus and numeric tables.

## No other third-party assets

Apart from those three typefaces, the game bundles no icons, images, sounds,
code or libraries from other projects.

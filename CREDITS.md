# Credits and license

Caldrith: The Ages of Civilization was made by **Lennart1156** and **Freebuff** 🤞.

Everything in the game was made for this project. The code, design, civilization
and place names, maps, the Caldrith emblem and favicon (`assets/brand/`), world art (drawn in code on canvas), interface icons,
interface fonts (system serif stacks, no font files) and sound (synthesized in
code with Web Audio) are original work released under the MIT License (see
`LICENSE`).

## No third-party assets

The game bundles no icons, fonts, images, sounds, code or libraries from other
projects:

- **Icons:** all 155 interface icons in `assets/icons/` are drawn by
  `tools/makeicons.mjs`, a script in this repository that builds every icon from
  simple geometric shapes. Run `node tools/makeicons.mjs` to rebuild them.
- **Fonts:** the interface uses system fonts only (a Palatino / Georgia serif
  stack for headings, Georgia / Times for text). There are no font files in the
  repository.
- **World art:** drawn in code (`src/renderer.js`, `src/terrain.js`,
  `src/buildingart.js`, `src/unitart.js`).
- **Sound:** synthesized in code with Web Audio (`src/audio.js`).
- **Landing page and README images:** screenshots of the game itself, captured
  from the running project.

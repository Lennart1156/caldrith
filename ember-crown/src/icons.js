// Icon helper. Every icon is a local SVG picture in assets/icons, drawn for this project by tools/makeicons.mjs.
// In the interface an icon is an inline element that takes the current text colour through a CSS mask.
export function ic(name, cls = '') {
  return `<i class="ic ic-${name}${cls ? ' ' + cls : ''}" aria-hidden="true"></i>`;
}

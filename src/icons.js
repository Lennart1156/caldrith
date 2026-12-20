// Icon helper. Every icon is a local SVG picture in assets/icons (from game-icons.net, CC BY 3.0).
// In the interface an icon is an inline element that takes the current text colour through a CSS mask.
export function ic(name, cls = '') {
  return `<i class="ic ic-${name}${cls ? ' ' + cls : ''}" aria-hidden="true"></i>`;
}

/**
 * The SVG pieces the extras draw their icons with: an element with its
 * attributes set, and the line icons on the 24-unit icon grid.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/** An SVG element with its attributes set. */
export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  return node;
}

/**
 * A line icon on the 24-unit icon grid: one stroked path, for the eye only.
 * `turn` turns it about its middle, in degrees.
 */
export function strokeIcon(className: string, d: string, turn?: number): SVGSVGElement {
  const icon = svg('svg', {
    viewBox: '0 0 24 24',
    'aria-hidden': 'true',
    focusable: 'false',
    class: className,
  });
  const path = svg('path', {
    d,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.75,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  if (turn !== undefined) path.setAttribute('transform', `rotate(${turn} 12 12)`);
  icon.append(path);
  return icon;
}

/** An arrow on the 24-unit icon grid, pointing up, turned for the other ways. */
export function arrowIcon(way: 'up' | 'down' | 'left' | 'right', className: string): SVGSVGElement {
  const turn = { up: 0, right: 90, down: 180, left: 270 }[way];
  return strokeIcon(className, 'M12 19V5.5M6 11.5l6-6 6 6', turn);
}

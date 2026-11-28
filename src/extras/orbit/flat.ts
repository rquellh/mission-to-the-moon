/**
 * "Fly to orbit" without the 3D view: the same scene as an inline SVG,
 * drawn as the approved pictures draw it. The screen (index.ts) uses it
 * when the browser cannot draw 3D pictures.
 */
import { el } from '../../ui/dom.ts';
import { svg } from '../shared/svg.ts';
import { RULES, burning, tiltDegrees, type Ahead, type Flight, type Point } from './game.ts';

/** A number for an SVG attribute, to a thousandth. */
const num = (value: number): number => Math.round(value * 1000) / 1000;

/**
 * The flat picture's own sizes, in units of the rules: one unit of the rules
 * is one unit of its viewBox, and a unit is about ten CSS px on a phone.
 */
const FLAT = {
  ringRadius: 0.55,
  /** The path ahead leaves this gap after the rocket's nose and before the ring, as the 3D view's does. */
  aheadGap: 0.35,
  /** The path flown gets a new point once the rocket has moved this far. */
  trailStep: 0.25,
  /** The launch pad: half its slab's width and its thickness, and its tower beside the rocket. */
  padHalf: 0.8,
  padThick: 0.3,
  towerOffset: 1.6,
  towerHeight: 1.8,
  /** The parachutes: each canopy's radii, how far apart they are, and how high they hang above the spacecraft. */
  chute: { rx: 0.65, ry: 0.7, apart: 1.1, above: 2 },
  /** The spacecraft comes down at least this far in from the right edge. */
  restInset: 2.5,
} as const;

/** One stage of the flat rocket: its length and its width. */
interface FlatStage {
  length: number;
  width: number;
}

/**
 * The flat picture's rocket, in shares of RULES.rocketLength (the whole
 * rocket): the spacecraft's cone, then each stage from the first up. After
 * the approved pictures.
 */
const FLAT_ROCKET: Readonly<Record<2 | 3, { nose: number; stages: readonly FlatStage[] }>> = {
  2: {
    nose: 0.15,
    stages: [
      { length: 0.47, width: 0.15 },
      { length: 0.38, width: 0.13 },
    ],
  },
  3: {
    nose: 0.13,
    stages: [
      { length: 0.37, width: 0.158 },
      { length: 0.3, width: 0.137 },
      { length: 0.2, width: 0.095 },
    ],
  },
};

/** The smaller shapes, in the same shares: the bells under the bottom stage, its flame, a stripe on each stage, the first stage's fins. */
const FLAT_SHAPES = {
  bell: 0.05,
  flame: 0.22,
  stripe: 0.02,
  /** How far down a stage its stripe is, as a share of the stage. */
  stripeAt: 0.15,
  fin: 0.1,
  finOut: 0.04,
} as const;

/** The spacecraft's cone, its tip at (x, y), `length` long and `width` across its base. */
function cone(x: number, y: number, length: number, width: number): SVGPolygonElement {
  return svg('polygon', {
    points: `${num(x - width / 2)},${num(y + length)} ${num(x)},${num(y)} ${num(x + width / 2)},${num(y + length)}`,
    class: 'orbit__flat-body',
  });
}

/** Points for an SVG polyline, with height up. */
const pointsOf = (points: readonly Point[]): string =>
  points.map((point) => `${num(point.x)},${num(-point.height)}`).join(' ');

/** The flat rocket's shapes, and half its length (counting the spacecraft's cone, on or not). */
interface DrawnRocket {
  shapes: SVGElement[];
  half: number;
}

/**
 * The flat rocket about the middle of what is left of it, nose up (+y is
 * down): the stages from `bottom` up, the spacecraft's cone on top while it is
 * on, and the flame while an engine burns.
 */
function flatRocket(stages: 2 | 3, bottom: number, craft: boolean, flame: boolean): DrawnRocket {
  const length = RULES.rocketLength;
  const { nose, stages: shapes } = FLAT_ROCKET[stages];
  const left = shapes.slice(bottom);
  const half = (length * (nose + left.reduce((sum, shape) => sum + shape.length, 0))) / 2;
  const drawn: SVGElement[] = [];
  if (craft)
    drawn.push(cone(0, -half, length * nose, length * (left[left.length - 1]?.width ?? 0)));
  let y = -half + length * nose;
  for (let index = left.length - 1; index >= 0; index -= 1) {
    const shape = left[index]!;
    const width = length * shape.width;
    const tall = length * shape.length;
    const onBottom = index === 0;
    const bells = onBottom ? length * FLAT_SHAPES.bell : 0;
    const body =
      bottom + index === 0 ? 'orbit__flat-body orbit__flat-body--first' : 'orbit__flat-body';
    const end = y + tall - bells;
    drawn.push(
      svg('rect', {
        x: num(-width / 2),
        y: num(y),
        width: num(width),
        height: num(end - y),
        class: body,
      }),
      svg('rect', {
        x: num(-width / 2),
        y: num(y + tall * FLAT_SHAPES.stripeAt),
        width: num(width),
        height: num(length * FLAT_SHAPES.stripe),
        class: 'orbit__flat-stripe',
      }),
    );
    if (bottom + index === 0) {
      const fin = length * FLAT_SHAPES.fin;
      const out = length * FLAT_SHAPES.finOut;
      for (const side of [-1, 1])
        drawn.push(
          svg('path', {
            d: `M${num((side * width) / 2)} ${num(end - fin)}L${num(side * (width / 2 + out))} ${num(end)}L${num((side * width) / 2)} ${num(end)}Z`,
            class: body,
          }),
        );
    }
    if (onBottom)
      for (const place of [-1, 0, 1]) {
        const middle = (place * width) / 3;
        const top = width * 0.1;
        const foot = width * 0.14;
        drawn.push(
          svg('path', {
            d: `M${num(middle - top)} ${num(end)}L${num(middle + top)} ${num(end)}L${num(middle + foot)} ${num(end + bells)}L${num(middle - foot)} ${num(end + bells)}Z`,
            class: 'orbit__flat-bell',
          }),
        );
      }
    y += tall;
  }
  if (flame) {
    const wide = length * (left[0]?.width ?? 0) * 0.22;
    const long = length * FLAT_SHAPES.flame;
    drawn.push(
      svg('path', {
        d: `M${num(-wide)} ${num(y)}C${num(-wide * 1.6)} ${num(y + long * 0.2)} ${num(-wide * 1.3)} ${num(y + long * 0.55)} 0 ${num(y + long)}C${num(wide * 1.3)} ${num(y + long * 0.55)} ${num(wide * 1.6)} ${num(y + long * 0.2)} ${num(wide)} ${num(y)}Z`,
        class: 'orbit__flat-flame',
      }),
    );
  }
  return { shapes: drawn, half };
}

/** Out of fuel: the spacecraft's track from the top of the rocket, and the spacecraft under three parachutes on its way down to the sea. */
function underParachutes(flight: Flight, from: Point): SVGElement[] {
  const length = RULES.rocketLength;
  const { nose, stages } = FLAT_ROCKET[flight.stages];
  const tall = length * nose;
  const width = length * (stages[stages.length - 1]?.width ?? 0);
  const x = Math.min((flight.x + RULES.width) / 2, RULES.width - FLAT.restInset);
  const tipY = -flight.height / 2 - tall;
  const { rx, ry, apart, above } = FLAT.chute;
  const chord = tipY - above;
  const shapes: SVGElement[] = [
    svg('path', {
      d: `M${num(from.x)} ${num(-from.height)}Q${num(x)} ${num(-from.height)} ${num(x)} ${num(tipY)}`,
      class: 'orbit__flat-fall',
    }),
  ];
  // The middle canopy last, in front of the other two.
  const middles = [x - apart, x + apart, x];
  for (const middle of middles)
    shapes.push(
      svg('path', {
        d: `M${num(middle - rx)} ${num(chord)}L${num(x)} ${num(tipY)}M${num(middle + rx)} ${num(chord)}L${num(x)} ${num(tipY)}`,
        class: 'orbit__flat-riser',
      }),
    );
  for (const middle of middles)
    shapes.push(
      svg('path', {
        d: `M${num(middle - rx)} ${num(chord)}A${rx} ${ry} 0 0 1 ${num(middle + rx)} ${num(chord)}Z`,
        class: 'orbit__flat-canopy',
      }),
    );
  shapes.push(cone(x, tipY, tall, width));
  return shapes;
}

/** The part of a path from `start` along it to `end` short of its last point, in units; empty when nothing is left. */
function trimPath(points: readonly Point[], start: number, end: number): Point[] {
  const along = [0];
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!;
    const b = points[index]!;
    along.push(along[index - 1]! + Math.hypot(b.x - a.x, b.height - a.height));
  }
  const to = along[along.length - 1]! - end;
  if (to <= start) return [];
  /** The point `distance` along the path. */
  const at = (distance: number): Point => {
    const index = Math.max(
      1,
      along.findIndex((length) => length >= distance),
    );
    const a = points[index - 1]!;
    const b = points[index]!;
    const span = along[index]! - along[index - 1]!;
    const share = span > 0 ? (distance - along[index - 1]!) / span : 0;
    return { x: a.x + (b.x - a.x) * share, height: a.height + (b.height - a.height) * share };
  };
  const inside = points.filter((_, index) => along[index]! > start && along[index]! < to);
  return [at(start), ...inside, at(to)];
}

/** The picture without the 3D view, and how to show a moment of the flight on it. */
export interface FlatPicture {
  /** The picture's box, under the fuel strip: the SVG fills it, and the edge labels go in it. */
  element: HTMLDivElement;
  svg: SVGSVGElement;
  /** The rocket with the stages it has left, turned to its tilt, its flame while a run is on (`running`) and it burns, the path flown, and the path ahead (none when `look` is null). */
  show(flight: Flight, look: Ahead | null, running: boolean): void;
  /** Out of fuel: the empty last stage stays, and the spacecraft comes down under its parachutes. */
  comeHome(flight: Flight): void;
  /** Back to the start: no paths, and nothing coming down. */
  reset(): void;
}

/**
 * Without the 3D view, the same scene as an inline SVG, drawn as the approved
 * pictures draw it: the thick air's band and its edge, the ground and the
 * pad, the orbit line, the path flown, the rocket, and the path ahead with
 * its ring. The play area always fits, standing on the bottom edge; the
 * band, the ground, and the orbit line run on past its sides, so a wider
 * picture still shows them edge to edge. The labels are the same HTML ones
 * the 3D view has; the styles place them from the picture's size and the
 * play area's (--orbit-wide and --orbit-tall, in units).
 */
export function flatPicture(): FlatPicture {
  const { width, top, groundDepth, thickAirTop, orbitHeight, padX } = RULES;
  const element = el('div', 'orbit__flat');
  element.style.setProperty('--orbit-wide', String(width));
  element.style.setProperty('--orbit-tall', String(top + groundDepth));
  const picture = svg('svg', {
    viewBox: `0 ${-top} ${width} ${top + groundDepth}`,
    preserveAspectRatio: 'xMidYMax meet',
    role: 'img',
    class: 'orbit__picture',
  });
  element.append(picture);
  const across = (height: number, className: string): SVGLineElement =>
    svg('line', { x1: -width, x2: 2 * width, y1: -height, y2: -height, class: className });
  const trailLine = svg('polyline', { class: 'orbit__flat-trail' });
  const rocket = svg('g');
  const aheadLine = svg('polyline', { class: 'orbit__flat-ahead' });
  const ring = svg('circle', { r: FLAT.ringRadius, class: 'orbit__flat-ring' });
  const home = svg('g');
  picture.append(
    svg('rect', {
      x: -width,
      y: -thickAirTop,
      width: 3 * width,
      height: thickAirTop,
      class: 'orbit__flat-band',
    }),
    across(thickAirTop, 'orbit__flat-edge'),
    svg('rect', {
      x: -width,
      y: 0,
      width: 3 * width,
      height: groundDepth,
      class: 'orbit__flat-ground',
    }),
    across(0, 'orbit__flat-ground-edge'),
    svg('line', {
      x1: padX - FLAT.towerOffset,
      x2: padX - FLAT.towerOffset,
      y1: 0,
      y2: -FLAT.towerHeight,
      class: 'orbit__flat-tower',
    }),
    svg('rect', {
      x: padX - FLAT.padHalf,
      y: -FLAT.padThick / 2,
      width: 2 * FLAT.padHalf,
      height: FLAT.padThick,
      class: 'orbit__flat-pad',
    }),
    across(orbitHeight, 'orbit__flat-orbit'),
    trailLine,
    rocket,
    aheadLine,
    ring,
    home,
  );

  let trail: Point[] = [];
  let drawn = '';
  let half = 0;
  /**
   * The rocket at the flight's place and tilt, drawn again only when its
   * stages, spacecraft, or flame change. The flame shows only while a run is
   * on: a fresh flight on the pad, before Start or while a rocket is picked,
   * has fuel but is not lit.
   */
  const placeRocket = (flight: Flight, craft: boolean, running: boolean): void => {
    const flame = craft && running && burning(flight);
    const key = `${flight.stages}:${flight.stage}:${craft}:${flame}`;
    if (key !== drawn) {
      drawn = key;
      const made = flatRocket(flight.stages, flight.stage, craft, flame);
      half = made.half;
      rocket.replaceChildren(...made.shapes);
    }
    rocket.setAttribute(
      'transform',
      `translate(${num(flight.x)} ${num(-flight.height)}) rotate(${num(tiltDegrees(flight))})`,
    );
  };
  /** The path ahead from just past the rocket's nose (half the rocket from its middle) to just short of the ring, as the 3D view draws it. */
  const showAhead = (look: Ahead | null): void => {
    for (const part of [aheadLine, ring]) part.toggleAttribute('hidden', look === null);
    if (!look) return;
    const { end } = look;
    const shown = trimPath(look.points, half + FLAT.aheadGap, FLAT.ringRadius + FLAT.aheadGap);
    aheadLine.setAttribute('points', pointsOf(shown));
    ring.setAttribute('cx', String(num(end.x)));
    ring.setAttribute('cy', String(num(-end.height)));
  };

  const flat: FlatPicture = {
    element,
    svg: picture,
    show(flight, look, running) {
      const last = trail[trail.length - 1];
      if (!last || Math.hypot(flight.x - last.x, flight.height - last.height) >= FLAT.trailStep) {
        trail.push({ x: flight.x, height: flight.height });
        trailLine.setAttribute('points', pointsOf(trail));
      }
      placeRocket(flight, true, running);
      showAhead(look);
    },
    comeHome(flight) {
      placeRocket(flight, false, false);
      showAhead(null);
      // The spacecraft let go from the top of what is left of the rocket.
      const turn = (tiltDegrees(flight) * Math.PI) / 180;
      const from = {
        x: flight.x + Math.sin(turn) * half,
        height: flight.height + Math.cos(turn) * half,
      };
      home.replaceChildren(...underParachutes(flight, from));
      home.removeAttribute('hidden');
    },
    reset() {
      // The path flown starts at the pad.
      trail = [{ x: padX, height: 0 }];
      trailLine.setAttribute('points', pointsOf(trail));
      drawn = '';
      showAhead(null);
      home.replaceChildren();
      home.setAttribute('hidden', '');
    },
  };
  flat.reset();
  return flat;
}

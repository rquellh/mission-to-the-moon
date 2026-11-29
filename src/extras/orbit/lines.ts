/**
 * The flat shapes of the orbit toy's 3D view (scene.ts): unlit colors and
 * meshes drawn by their order, straight lines as one shape, the measuring of
 * a path along its points, and lines, solid or dashed, written anew each
 * time they are drawn.
 */
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  Vector2,
} from 'three';
import type { Point } from './game.ts';

/** A dashed line's dashes: how long each is, and one every `period`, in units. */
export interface Dash {
  length: number;
  period: number;
}
/** A line's corner never reaches out more than twice its half width. */
const MITER_LEAST = 0.5;

/** An unlit color for the flat picture: drawn by its order without writing depth, so it never hides the rocket and the rocket hides it. */
export function flatMaterial(color: number, opacity = 1): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color,
    opacity,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
}

/** A flat mesh of the picture, drawn in `order`. */
export function flatMesh(
  geometry: BufferGeometry,
  material: MeshBasicMaterial,
  order: number,
): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = order;
  return mesh;
}

/** A shape of flat triangles: its corners, three numbers each, and the corners of each triangle. */
export function geometryOf(positions: number[], index: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

/** Straight lines `width` wide, each from one point to another, as one shape. */
export function segmentsShape(
  segments: ReadonlyArray<readonly [x0: number, y0: number, x1: number, y1: number]>,
  width: number,
): BufferGeometry {
  const positions: number[] = [];
  segments.forEach(([x0, y0, x1, y1]) => {
    const length = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = (-(y1 - y0) / length) * (width / 2);
    const ny = ((x1 - x0) / length) * (width / 2);
    positions.push(
      x0 + nx,
      y0 + ny,
      0,
      x0 - nx,
      y0 - ny,
      0,
      x1 - nx,
      y1 - ny,
      0,
      x1 + nx,
      y1 + ny,
      0,
    );
  });
  // One quad for each line, in the order the lines come.
  return geometryOf(positions, lineIndex(segments.length, true));
}

/** The running length along a polyline at each of its points, into `lengths`; the whole length comes back. */
export function measure(points: readonly Point[], lengths: Float64Array): number {
  let total = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i]!;
    if (a) total += Math.hypot(b.x - a.x, b.height - a.height);
    lengths[i] = total;
  }
  return total;
}

/**
 * The point `along` units down a polyline measured by `measure`, into
 * `out`. The search starts at piece `from` (the pieces only go forward);
 * the piece it ends in comes back, to start the next search there.
 */
export function pointAlong(
  points: readonly Point[],
  lengths: Float64Array,
  along: number,
  out: Point,
  from = 0,
): number {
  const last = points.length - 1;
  let i = Math.max(0, Math.min(from, last - 1));
  while (i < last - 1 && lengths[i + 1]! < along) i += 1;
  const a = points[i];
  if (!a) return 0;
  const b = points[i + 1] ?? a;
  const span = lengths[i + 1]! - lengths[i]!;
  const k = span > 0 ? MathUtils.clamp((along - lengths[i]!) / span, 0, 1) : 0;
  out.x = a.x + (b.x - a.x) * k;
  out.height = a.height + (b.height - a.height) * k;
  return i;
}

/** A point on the curve from `a` to `d` that leaves toward `b` and arrives from `c`, `u` of the way along (0 to 1). */
export function curvePoint(a: Point, b: Point, c: Point, d: Point, u: number): Point {
  const v = 1 - u;
  const wa = v * v * v;
  const wb = 3 * v * v * u;
  const wc = 3 * v * u * u;
  const wd = u * u * u;
  return {
    x: wa * a.x + wb * b.x + wc * c.x + wd * d.x,
    height: wa * a.height + wb * b.height + wc * c.height + wd * d.height,
  };
}

/** The triangles of a line of `capacity` points (one strip) or `capacity` dashes (one quad each). */
export function lineIndex(capacity: number, dashed: boolean): number[] {
  const index: number[] = [];
  if (dashed) {
    for (let k = 0; k < capacity; k += 1) {
      const a = k * 4;
      index.push(a, a + 1, a + 2, a, a + 2, a + 3);
    }
  } else {
    for (let k = 0; k < capacity - 1; k += 1) {
      const a = k * 2;
      index.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  return index;
}

/** A line in the plane z = 0, drawn again whenever it changes. */
export interface Line {
  readonly mesh: Mesh;
  /** Draw it along `points`, `width` units wide, leaving off `start` units at its start and `end` at its end. */
  draw(points: readonly Point[], width: number, start?: number, end?: number): void;
  hide(): void;
}

/**
 * A line of flat quads that is written anew each time it is drawn, into
 * buffers made once: solid (a strip whose corners are mitered, so a
 * see-through line never doubles over itself at a bend) when `dash` is
 * left out, else dashed, only whole dashes, each a straight piece from one
 * point of the line to another. `capacity` is how many points (solid) or
 * dashes it can hold.
 */
export function createLine(
  material: MeshBasicMaterial,
  order: number,
  capacity: number,
  dash?: Dash,
): Line {
  const corners = dash ? 4 : 2;
  const positions = new Float32Array(capacity * corners * 3);
  const attribute = new BufferAttribute(positions, 3);
  attribute.setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', attribute);
  geometry.setIndex(lineIndex(capacity, dash !== undefined));
  const mesh = flatMesh(geometry, material, order);
  // Its buffers change every frame; it is always somewhere in view when shown.
  mesh.frustumCulled = false;
  mesh.visible = false;
  let lengths = new Float64Array(capacity);
  // A solid line's points after trimming.
  const xs = new Float64Array(capacity);
  const ys = new Float64Array(capacity);
  let count = 0;
  const a: Point = { x: 0, height: 0 };
  const b: Point = { x: 0, height: 0 };

  const put = (vertex: number, x: number, y: number): void => {
    positions[vertex * 3] = x;
    positions[vertex * 3 + 1] = y;
    positions[vertex * 3 + 2] = 0;
  };
  const finish = (pieces: number): void => {
    geometry.setDrawRange(0, pieces * 6);
    attribute.needsUpdate = true;
    mesh.visible = pieces > 0;
  };
  /** Measure `points` and say where the line stops, `end` before the last. */
  const stopAt = (points: readonly Point[], end: number): number => {
    if (lengths.length < points.length) lengths = new Float64Array(points.length * 2);
    return measure(points, lengths) - end;
  };

  /** Keep a point of a solid line, skipping one that would sit on the point before. */
  const keep = (x: number, y: number): void => {
    const last = count - 1;
    if (last >= 0 && Math.abs(x - xs[last]!) < 1e-6 && Math.abs(y - ys[last]!) < 1e-6) return;
    if (count >= capacity) return;
    xs[count] = x;
    ys[count] = y;
    count += 1;
  };
  /** The unit direction of the piece of a solid line from point j - 1 to point j, into `out`. */
  const directionInto = (j: number, out: Vector2): Vector2 => {
    const dx = xs[j]! - xs[j - 1]!;
    const dy = ys[j]! - ys[j - 1]!;
    return out.set(dx, dy).divideScalar(Math.hypot(dx, dy));
  };
  const before = new Vector2();
  const after = new Vector2();
  const along = new Vector2();
  /** The two corners at point j: out from the line on both sides, mitered at a bend, square at the ends and at a full turn back. */
  const writeCorners = (j: number, half: number): void => {
    const inside = j > 0 && j < count - 1;
    if (j > 0) directionInto(j, before);
    if (j < count - 1) directionInto(j + 1, after);
    let reach = half;
    if (!inside) along.copy(j > 0 ? before : after);
    else if (along.copy(before).add(after).lengthSq() < 1e-12) along.copy(before);
    else {
      along.normalize();
      reach = half / Math.max(MITER_LEAST, along.dot(before));
    }
    const nx = -along.y * reach;
    const ny = along.x * reach;
    put(j * 2, xs[j]! + nx, ys[j]! + ny);
    put(j * 2 + 1, xs[j]! - nx, ys[j]! - ny);
  };
  const drawSolid = (points: readonly Point[], width: number, start: number, end: number): void => {
    const to = stopAt(points, end);
    count = 0;
    if (points.length < 2 || to - start < 1e-6) {
      finish(0);
      return;
    }
    const first = pointAlong(points, lengths, start, a);
    keep(a.x, a.height);
    for (let i = first + 1; i < points.length && lengths[i]! < to; i += 1)
      keep(points[i]!.x, points[i]!.height);
    pointAlong(points, lengths, to, b, first);
    keep(b.x, b.height);
    for (let j = 0; j < count; j += 1) writeCorners(j, width / 2);
    finish(Math.max(0, count - 1));
  };

  /** One dash, a straight quad from `a` to `b`, as dash number k. */
  const writeDash = (k: number, half: number): void => {
    const dx = b.x - a.x;
    const dy = b.height - a.height;
    const length = Math.hypot(dx, dy) || 1;
    const nx = (-dy / length) * half;
    const ny = (dx / length) * half;
    put(k * 4, a.x + nx, a.height + ny);
    put(k * 4 + 1, a.x - nx, a.height - ny);
    put(k * 4 + 2, b.x - nx, b.height - ny);
    put(k * 4 + 3, b.x + nx, b.height + ny);
  };
  const drawDashed = (
    points: readonly Point[],
    width: number,
    start: number,
    end: number,
    shape: Dash,
  ): void => {
    const to = stopAt(points, end);
    let pieces = 0;
    let piece = 0;
    for (let s = start; s + shape.length <= to && pieces < capacity; s += shape.period) {
      piece = pointAlong(points, lengths, s, a, piece);
      piece = pointAlong(points, lengths, s + shape.length, b, piece);
      writeDash(pieces, width / 2);
      pieces += 1;
    }
    finish(pieces);
  };

  return {
    mesh,
    draw(points, width, start = 0, end = 0) {
      if (dash) drawDashed(points, width, start, end, dash);
      else drawSolid(points, width, start, end);
    },
    hide() {
      mesh.visible = false;
    },
  };
}

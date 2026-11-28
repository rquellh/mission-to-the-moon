/**
 * A ship's path sampled for drawing (FlightPath.polyline): a starting
 * subdivision of every phase, refined where the path curves.
 */
import { EARTH_MOON_DISTANCE } from '../content/physical-constants.ts';
import {
  phaseIndexAt,
  shipPositionKm,
  type BuildContext,
  type ShipState,
} from './build-context.ts';
import { AnchoredOrbit, Converge, type Segment } from './segments.ts';
import type { Polyline, Vec3Out } from './types.ts';
import type { Vec3 } from './vec.ts';
import { moonDistanceAtMix } from './warp.ts';

/* ------------------------------------------------------------------ */
/* Modeling choices (not published values).                            */
/* ------------------------------------------------------------------ */

/** Polylines: at most this many samples per ship (adaptive refinement stops there). */
const MAX_SAMPLES = 60_000;

/**
 * At most this many starting samples per ship. A long Earth orbit asks
 * for 48 per revolution (10,000 for Gemini 7's 206); past this budget the
 * orbits get proportionally fewer, and refinement adds what curves need.
 */
const INITIAL_SAMPLE_BUDGET = 20_000;

/**
 * Each phase may refine up to its share of MAX_SAMPLES, in proportion to
 * its starting samples but at least this many, spent evenly along it, so a
 * long phase is smooth from start to end instead of fine at the start and
 * coarse once the budget runs out.
 */
const MIN_PHASE_SHARE = 4_000;

/**
 * The ship's path sampled for drawing. `applyMix` writes a position in km
 * out in Earth radii at a scale mix (as FlightPath.position does);
 * `scratchKm` is storage for the position in km.
 */
export function samplePolyline(
  ctx: BuildContext,
  ship: ShipState,
  applyMix: (pKm: Readonly<Vec3>, mix: number, out: Vec3Out) => void,
  scratchKm: Vec3,
): Polyline {
  const times: number[] = [];
  const truePos: number[] = [];
  const readPos: number[] = [];
  const pTrue = [0, 0, 0];
  const pRead = [0, 0, 0];

  function sample(t: number): [number[], number[]] {
    const pKm = shipPositionKm(ctx, ship, t, scratchKm);
    applyMix(pKm, 1, pTrue);
    applyMix(pKm, 0, pRead);
    return [pTrue.slice(), pRead.slice()];
  }

  function nearestBodyDistance(p: number[], moonX: number): number {
    const dE = Math.hypot(p[0]!, p[1]!, p[2]!);
    const dM = Math.hypot(p[0]! - moonX, p[1]!, p[2]!);
    return Math.min(dE, dM);
  }

  function needsSplit(a: number[], b: number[], mid: number[], moonX: number): boolean {
    const dx = mid[0]! - (a[0]! + b[0]!) / 2;
    const dy = mid[1]! - (a[1]! + b[1]!) / 2;
    const dz = mid[2]! - (a[2]! + b[2]!) / 2;
    const deviation = Math.hypot(dx, dy, dz);
    const tolerance = 0.0012 * Math.max(nearestBodyDistance(mid, moonX), 0.05);
    return deviation > tolerance;
  }

  function push(t: number, s: [number[], number[]]): void {
    times.push(t);
    truePos.push(s[0][0]!, s[0][1]!, s[0][2]!);
    readPos.push(s[1][0]!, s[1][1]!, s[1][2]!);
  }

  function refine(
    ta: number,
    a: [number[], number[]],
    tb: number,
    b: [number[], number[]],
    depth: number,
    limit: number,
  ): void {
    const tm = (ta + tb) / 2;
    const m = sample(tm);
    const split =
      depth < 16 &&
      times.length < limit &&
      tb - ta > 0.05 &&
      (needsSplit(a[0], b[0], m[0], EARTH_MOON_DISTANCE) ||
        needsSplit(a[1], b[1], m[1], moonDistanceAtMix(0)));
    if (split) {
      refine(ta, a, tm, m, depth + 1, limit);
      refine(tm, m, tb, b, depth + 1, limit);
    } else {
      push(tb, b);
    }
  }

  const phases = ship.plan.phases;
  const allSteps = budgetedSteps(ctx, ship);
  const totalSteps = allSteps.reduce((sum, n) => sum + n, 0);
  let prevT = ship.starts[0]!;
  let prev = sample(prevT);
  push(prevT, prev);
  for (let k = 0; k < phases.length; k++) {
    const t0 = ship.starts[k]!;
    const t1 = ship.ends[k]!;
    const steps = allSteps[k]!;
    // This phase refines within its share of the samples, spent evenly
    // along it (see MIN_PHASE_SHARE).
    const first = times.length;
    const share = Math.max(MIN_PHASE_SHARE, (MAX_SAMPLES * steps) / totalSteps);
    for (let s = 1; s <= steps; s++) {
      const t = s === steps ? t1 : t0 + ((t1 - t0) * s) / steps;
      const next = sample(t);
      refine(prevT, prev, t, next, 0, Math.min(MAX_SAMPLES, first + (share * s) / steps));
      prevT = t;
      prev = next;
    }
  }
  return {
    times: Float64Array.from(times),
    truePositions: Float32Array.from(truePos),
    readablePositions: Float32Array.from(readPos),
  };
}

/**
 * Starting subdivisions of every phase of a ship, within
 * INITIAL_SAMPLE_BUDGET: past it, the orbit-like phases (the ones that ask
 * for many) get proportionally fewer, at least 4 each.
 */
function budgetedSteps(ctx: BuildContext, ship: ShipState): number[] {
  const steps = ship.plan.phases.map((_, k) => initialSteps(ctx, ship, k));
  const total = steps.reduce((sum, n) => sum + n, 0);
  if (total <= INITIAL_SAMPLE_BUDGET) return steps;
  const fixed = steps.reduce((sum, n, k) => (orbitLike(ship, k) ? sum : sum + n), 0);
  const scaled = steps.reduce((sum, n, k) => (orbitLike(ship, k) ? sum + n : sum), 0);
  const factor = Math.max(0, INITIAL_SAMPLE_BUDGET - fixed) / scaled;
  return steps.map((n, k) => (orbitLike(ship, k) ? Math.max(4, Math.floor(n * factor)) : n));
}

function orbitLike(ship: ShipState, k: number): boolean {
  const kind = ship.plan.phases[k]!.kind;
  return kind === 'orbit' || kind === 'rendezvous' || kind === 'docked' || kind === 'station';
}

/** Starting subdivision of a phase before adaptive refinement. */
function initialSteps(ctx: BuildContext, ship: ShipState, k: number): number {
  const phase = ship.plan.phases[k]!;
  const duration = ship.ends[k]! - ship.starts[k]!;
  switch (phase.kind) {
    case 'surface':
      return 1;
    case 'orbit':
    case 'rendezvous':
    case 'docked':
    case 'station': {
      const period = orbitPeriodNear(ctx, ship, k) ?? 7200;
      return Math.max(4, Math.ceil((duration / period) * 48));
    }
    case 'transfer':
      return 160;
    default:
      return 12;
  }
}

/**
 * The period of the orbit a phase moves on: its own orbit, the orbit it
 * converges from, or (docked) the orbit of the ship it is attached to.
 */
function orbitPeriodNear(ctx: BuildContext, ship: ShipState, k: number): number | undefined {
  const phase = ship.plan.phases[k]!;
  let seg: Segment = ctx.segment(ship, k);
  if (phase.kind === 'docked' || phase.kind === 'station') {
    const target = ctx.shipById(phase.target);
    const j = phaseIndexAt(target, (ship.starts[k]! + ship.ends[k]!) / 2);
    if (j < 0) return undefined;
    seg = ctx.segment(target, j);
  }
  if (seg instanceof Converge) seg = seg.own;
  return seg instanceof AnchoredOrbit ? seg.conic.period : undefined;
}

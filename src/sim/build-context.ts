/**
 * What the flight-path builders share while one flight plan is built:
 * build.ts makes it, and the builders in build-*.ts take it first. It holds
 * the sky and the plan, values worked out from the plan, each ship's phases
 * and the segments built so far (built on first use, see `segment`), and
 * the falls and entry interfaces planned so far.
 */
import type { Sky } from './frames.ts';
import type { Conic } from './kepler.ts';
import type { Oblateness, Segment } from './segments.ts';
import type { FlightPlan, ShipPlan } from './types.ts';
import type { Vec3 } from './vec.ts';

export interface ShipState {
  plan: ShipPlan;
  starts: number[];
  ends: number[];
  segments: (Segment | undefined)[];
  building: boolean[];
}

/** The fall from retrofire to the entry interface: a Kepler conic, and when it gets there. */
export interface Fall {
  conic: Conic;
  entryTime: number;
}

/**
 * The state the builders share while one plan is built. The segments
 * (inside `ships`), `falls`, and `entryInterfaces` fill in as the build goes
 * and are shared by every builder.
 */
export interface BuildContext {
  readonly sky: Sky;
  readonly plan: FlightPlan;
  readonly ships: readonly ShipState[];
  /** Index into `ships` by ship id. */
  readonly shipIndex: ReadonlyMap<string, number>;
  /** Radius the plan's lunar altitudes are measured from, km. */
  readonly moonRefRadius: number;
  /** Earth's bulge turns Earth orbits (the Moon's is far weaker and left out). */
  readonly earthBulge: Oblateness;
  /** Set when the plan draws its lunar orbits over the landing site; unset for the Moon's equator. */
  readonly lunarPlaneUp: Vec3 | undefined;
  /** The planned fall after each retrofire, by ship id and the burn's phase index (see planFall). */
  readonly falls: Map<string, Fall>;
  /** When each entry phase reaches the atmosphere (later than its start when it begins at retrofire). */
  readonly entryInterfaces: Map<string, number>;
  /** The segment of phase i, built the first time it is asked for. */
  segment(ship: ShipState, i: number): Segment;
  /** The ship with this id (throws for an unknown one). */
  shipById(id: string): ShipState;
}

export function phaseIndexAt(ship: ShipState, t: number): number {
  const { starts, ends } = ship;
  if (t < starts[0]! || t > ends[ends.length - 1]!) return -1;
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function shipPositionKm(ctx: BuildContext, ship: ShipState, t: number, out: Vec3): Vec3 {
  let i = phaseIndexAt(ship, t);
  if (i < 0) i = t < ship.starts[0]! ? 0 : ship.starts.length - 1;
  return ctx.segment(ship, i).evaluate(t, out);
}

export function follower(ctx: BuildContext, id: string): (t: number, out: Vec3) => Vec3 {
  const target = ctx.shipById(id);
  return (t, out) => shipPositionKm(ctx, target, t, out);
}

/** A phase's name for error messages. */
export function where(ship: ShipState, i: number): string {
  return `${ship.plan.id} phase ${i} (${ship.plan.phases[i]!.label})`;
}

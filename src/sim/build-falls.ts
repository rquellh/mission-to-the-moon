/**
 * Retrofire, the fall to the entry interface, and the entry to splashdown
 * (see EntryPhase in types.ts): the fall is planned back from the
 * splashdown while the orbit before the burn is built.
 */
import {
  EARTH_GM_KM3_PER_S2,
  EARTH_MEAN_RADIUS_KM,
  FOOT_KM,
} from '../content/physical-constants.ts';
import { elapsedToSeconds } from '../content/types.ts';
import { where, type BuildContext, type Fall, type ShipState } from './build-context.ts';
import {
  anchoredOrbit,
  earthFixDirection,
  earthFixLatitude,
  fallTime,
  limitDirectionRate,
  NM,
  siteDirection,
  type OrbitSpec,
} from './build-fixes.ts';
import { ellipsoidRadius } from './frames.ts';
import { Conic } from './kepler.ts';
import {
  bodyFixedState,
  ConicSegment,
  directionRate,
  radiusRate,
  SurfaceRelativePath,
  type AnchoredOrbit,
  type OrbitReference,
  type PathKnot,
  type Segment,
} from './segments.ts';
import type { EntryPhase } from './types.ts';
import {
  addScaled,
  clamp,
  cross,
  DEG,
  dot,
  length,
  normalize,
  rotateAxis,
  scale,
  smoothstep,
  vec3,
  type Vec3,
} from './vec.ts';

/* ------------------------------------------------------------------ */
/* Modeling choices (not published values).                            */
/* ------------------------------------------------------------------ */

/**
 * Height at which the drogue parachute opens, km, when the plan does not
 * give one (EntryPhase.drogueAltitude). Not in the cited tables; an
 * illustrative value. After it, the capsule drops straight down.
 */
const DROGUE_HEIGHT_KM = 7;

/**
 * Entry interface, the conventional top of the atmosphere for entry:
 * 400,000 feet above the ellipsoid. Used only when the plan gives no entry
 * state (an assumption, though the usual one in the sources).
 */
const ENTRY_INTERFACE_HEIGHT_KM = 400_000 * FOOT_KM;

/**
 * When no entry interface time is published: entry interface comes this
 * long before landing, or before the drogue parachute when its time is
 * published. Illustrations, from Gemini VIII (14 min 33 s before landing,
 * 9 min 54 s before the drogue) and Apollo 11 (15 min 29 s and 9 min 1 s).
 */
const ENTRY_BEFORE_LANDING_S = 15 * 60;
const ENTRY_BEFORE_DROGUE_S = 9.5 * 60;

/**
 * When the entry interface place is not published: the angle around Earth
 * from it to the point over which the capsule has slowed (halfway from
 * entry interface to the drogue), in the orbit plane. An illustration:
 * about 30 degrees for Gemini VIII and 26 for Apollo 11.
 */
const ENTRY_ARC_RAD = 27 * DEG;

/**
 * True when phase i is an Earth orbit followed by a burn and then the
 * entry, either directly or through a coast with no end fix: the fall to
 * entry is then planned from the splashdown (see EntryPhase in types.ts).
 */
export function deorbitAfter(ship: ShipState, i: number): boolean {
  const phases = ship.plan.phases;
  const orbit = phases[i];
  const next = phases[i + 2];
  if (orbit?.kind !== 'orbit' || orbit.body !== 'earth' || phases[i + 1]?.kind !== 'burn')
    return false;
  if (next?.kind === 'entry') return true;
  return (
    next?.kind === 'coast' &&
    next.body === 'earth' &&
    !next.endFix &&
    phases[i + 3]?.kind === 'entry'
  );
}

/** The planned fall after the burn at index iBurn (it is planned while the orbit before it is built). */
export function fallFor(ctx: BuildContext, ship: ShipState, iBurn: number): Fall {
  const before = ship.plan.phases[iBurn - 1];
  if (
    iBurn < 1 ||
    before?.kind !== 'orbit' ||
    before.body !== 'earth' ||
    !deorbitAfter(ship, iBurn - 1)
  ) {
    throw new Error(
      `${where(ship, iBurn)}: retrofire into the entry needs an Earth orbit before the burn`,
    );
  }
  ctx.segment(ship, iBurn - 1);
  const fall = ctx.falls.get(`${ship.plan.id}:${iBurn}`);
  if (!fall) throw new Error(`${where(ship, iBurn)}: the fall from retrofire was not planned`);
  return fall;
}

interface FallTarget {
  /** When the fall reaches the entry interface, and whether that time is published. */
  entryTime: number;
  published: boolean;
  /** Inertial direction of the splashdown point when the capsule has slowed over it. */
  splash: Vec3;
  /** Distance from Earth's center of the entry interface, km. */
  radius: number;
}

/** What the fall after orbit phase i must reach, worked back from the splashdown. */
function fallTarget(ctx: BuildContext, ship: ShipState, i: number): FallTarget {
  const phases = ship.plan.phases;
  const coast = phases[i + 2]!.kind === 'coast';
  const je = coast ? i + 3 : i + 2;
  const entry = phases[je] as EntryPhase;
  const landing = ship.ends[je]!;
  const burnEnd = ship.ends[i + 1]!;
  const drogue = entry.drogue ? elapsedToSeconds(entry.drogue.value) : undefined;
  let entryTime: number;
  if (coast) entryTime = ship.ends[i + 2]!;
  else {
    entryTime =
      drogue !== undefined
        ? Math.min(landing - ENTRY_BEFORE_LANDING_S, drogue - ENTRY_BEFORE_DROGUE_S)
        : landing - ENTRY_BEFORE_LANDING_S;
    // Keep at least a minute of fall after retrofire, and of entry before
    // the drogue (or the landing).
    entryTime = Math.min(Math.max(entryTime, burnEnd + 60), (drogue ?? landing) - 60);
  }
  // Where the capsule has slowed over the landing area: halfway from
  // entry interface to the drogue (or to buildEntry's default drogue time).
  const slowed =
    entryTime + 0.5 * ((drogue ?? entryTime + 0.6 * (landing - entryTime)) - entryTime);
  return {
    entryTime,
    published: coast,
    splash: earthFixDirection(ctx, entry.splashdown, slowed),
    radius: ellipsoidRadius(earthFixLatitude(entry.splashdown)) + ENTRY_INTERFACE_HEIGHT_KM,
  };
}

/** Where a fall from retrofire begins (see planFall). */
interface FallStart {
  /** The radius of its high point, km. */
  ra: number;
  plane: Readonly<Vec3>;
  toward: { entry: Readonly<Vec3> } | { apoapsis: Readonly<Vec3> };
}

/**
 * The fall from retrofire: an ellipse in `plane` whose high point is at
 * the middle of the burn (radius ra) and which reaches the entry
 * interface at its time, or a kilometer below the high point when that
 * is under the entry interface. The entry interface is placed in the
 * direction `entry`, or, when `apoapsis` is given (a published retrofire
 * position), the high point is placed there.
 */
function planFall(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  target: FallTarget,
  { ra, plane, toward }: FallStart,
): Fall {
  const tMid = (ship.starts[i + 1]! + ship.ends[i + 1]!) / 2;
  // A craft can be below the entry interface already at retrofire
  // (Gemini 3's perigee was lowered to 84 km, under 400,000 feet). No
  // fall from there reaches the entry interface: the search below would
  // close on a circle at the craft's own height, and whether rounding
  // left e at zero or a hair below it put the fall's high point at the
  // entry point or on the far side of Earth. That hung on the last bit of
  // the craft's height, which browsers and Node work out differently. So
  // such a fall ends a kilometer below where it begins instead: e stays
  // above zero, and the craft does not climb during retrofire.
  const r = Math.min(target.radius, ra - 1);
  const steepest = 0.3 * r;
  const shallowest = r * (1 - 1e-7);
  let dt = target.entryTime - tMid;
  const longest = fallTime(ra, shallowest, r);
  const shortest = fallTime(ra, steepest, r);
  if (!(dt <= longest && dt >= shortest)) {
    if (target.published) {
      throw new Error(
        `${where(ship, i + 1)}: no fall from retrofire reaches the entry interface ${(dt / 60).toFixed(1)} minutes later (between ${(shortest / 60).toFixed(1)} and ${(longest / 60).toFixed(1)} minutes can)`,
      );
    }
    dt = clamp(dt, shortest, longest);
  }
  // The longer the fall, the shallower the ellipse: find its low point.
  let lo = steepest;
  let hi = shallowest;
  for (let k = 0; k < 80; k++) {
    const mid = (lo + hi) / 2;
    if (fallTime(ra, mid, r) > dt) hi = mid;
    else lo = mid;
  }
  const rp = (lo + hi) / 2;
  const e = (ra - rp) / (ra + rp);
  const p = (2 * ra * rp) / (ra + rp);
  const sweep = Math.PI - Math.acos(clamp((p / r - 1) / e, -1, 1));
  const high =
    'entry' in toward
      ? rotateAxis(vec3(), toward.entry, plane, -sweep)
      : normalize(vec3(), toward.apoapsis);
  const conic = new Conic({
    mu: EARTH_GM_KM3_PER_S2,
    p,
    e,
    pHat: scale(vec3(), high, -1),
    normal: vec3(plane[0], plane[1], plane[2]),
    t0: tMid,
    M0: Math.PI,
  });
  const fall = { conic, entryTime: tMid + dt };
  ctx.falls.set(`${ship.plan.id}:${i + 1}`, fall);
  return fall;
}

/**
 * An Earth orbit that ends at retrofire with no published retrofire
 * position: it ends where the fall to the splashdown begins. The fall is
 * planned in the plane through the splashdown point nearest the orbit's
 * own, with the entry interface ENTRY_ARC_RAD before the splashdown; the
 * orbit is then pinned to end where the fall starts (a few passes, since
 * the fall's high point is the orbit's height there).
 */
export function orbitIntoFall(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  spec: OrbitSpec,
  reference: OrbitReference,
): AnchoredOrbit {
  const t1 = ship.ends[i]!;
  const tMid = (ship.starts[i + 1]! + ship.ends[i + 1]!) / 2;
  const target = fallTarget(ctx, ship, i);
  let orbit = anchoredOrbit(ctx, spec, reference);
  for (let pass = 0; pass < 3; pass++) {
    const r = orbit.inertialPosition(tMid, vec3());
    const normal = orbit.normalAt(tMid, vec3());
    const plane = normalize(
      vec3(),
      addScaled(vec3(), normal, target.splash, -dot(normal, target.splash)),
    );
    const entry = rotateAxis(vec3(), target.splash, plane, -ENTRY_ARC_RAD);
    const fall = planFall(ctx, ship, i, target, { ra: length(r), plane, toward: { entry } });
    const start = fall.conic.position(t1, vec3());
    orbit = anchoredOrbit(ctx, spec, reference, normalize(start, start));
  }
  return orbit;
}

/** A published retrofire position: the fall's high point is where the orbit is then, in the plane through the splashdown point. */
export function planFallFrom(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  orbit: AnchoredOrbit,
): void {
  const tMid = (ship.starts[i + 1]! + ship.ends[i + 1]!) / 2;
  const target = fallTarget(ctx, ship, i);
  const r = orbit.inertialPosition(tMid, vec3());
  const plane = normalize(vec3(), cross(vec3(), r, target.splash));
  if (dot(plane, orbit.normalAt(tMid, vec3())) < 0) scale(plane, plane, -1);
  planFall(ctx, ship, i, target, { ra: length(r), plane, toward: { apoapsis: r } });
}

export function buildEntry(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  phase: EntryPhase,
  t0: number,
  t1: number,
): Segment {
  // Straight after retrofire, the entry begins with the planned fall to
  // the entry interface (see planFall); otherwise it begins there.
  const fall =
    ship.plan.phases[i - 1]?.kind === 'burn'
      ? new ConicSegment(ctx.sky, 'earth', fallFor(ctx, ship, i - 1).conic, t0, t1)
      : undefined;
  const tE = fall ? fallFor(ctx, ship, i - 1).entryTime : t0;
  if (!(tE < t1)) throw new Error(`${where(ship, i)}: the entry interface comes after the landing`);
  ctx.entryInterfaces.set(`${ship.plan.id}:${i}`, tE);
  const start = bodyFixedState(ctx.sky, 'earth', fall ?? ctx.segment(ship, i - 1), tE);
  const tDrogue = phase.drogue ? elapsedToSeconds(phase.drogue.value) : tE + 0.6 * (t1 - tE);
  if (!(tDrogue > tE && tDrogue < t1))
    throw new Error(
      `${where(ship, i)}: the drogue must open after the entry interface and before landing`,
    );
  const knots: PathKnot[] = [
    { t: tE, direction: normalize(vec3(), start.r), radius: length(start.r) },
    {
      t: tDrogue,
      direction: siteDirection('earth', phase.splashdown),
      radius: EARTH_MEAN_RADIUS_KM,
    },
  ];
  // Height: falls from the entry interface toward the drogue height with
  // the arrival descent rate, levels off there, then drops under the
  // parachutes to the sea at splashdown.
  const h0 = length(start.r) - EARTH_MEAN_RADIUS_KM;
  const drogueHeight = phase.drogueAltitude ? phase.drogueAltitude.value * NM : DROGUE_HEIGHT_KM;
  const hd = Math.min(drogueHeight, h0 / 2);
  const rate0 = radiusRate(start.r, start.v);
  const k = Math.max(1, (-rate0 * (tDrogue - tE)) / (h0 - hd));
  const height = (t: number): number => {
    if (t <= tDrogue) {
      const u = Math.min(1, Math.max(0, (t - tE) / (tDrogue - tE)));
      return hd + (h0 - hd) * Math.pow(1 - u, k);
    }
    const u = Math.min(1, (t - tDrogue) / (t1 - tDrogue));
    return hd * (1 - smoothstep(u));
  };
  const path = new SurfaceRelativePath(
    ctx.sky,
    'earth',
    knots,
    {
      startDirectionRate: limitDirectionRate(
        knots[0]!,
        knots[1]!,
        directionRate(start.r, start.v, vec3()),
      ),
      endDirectionRate: vec3(0, 0, 0),
    },
    (t) => EARTH_MEAN_RADIUS_KM + height(t),
  );
  return {
    t0,
    t1,
    body: 'earth',
    // With the fall in front, the burn before can blend into it.
    extendable: fall !== undefined,
    evaluate: (t, out) => (fall && t < tE ? fall.evaluate(t, out) : path.evaluate(t, out)),
  };
}

/**
 * The legs between orbits: transfers between Earth and the Moon, Kepler
 * coasts, ascents from and descents to a surface, and rendezvous (see
 * build.ts for what each becomes).
 */
import {
  EARTH_GM_KM3_PER_S2,
  EARTH_MEAN_RADIUS_KM,
  MOON_GM_KM3_PER_S2,
  MOON_MEAN_RADIUS_KM,
} from '../content/physical-constants.ts';
import { elapsedToSeconds } from '../content/types.ts';
import { follower, where, type BuildContext, type ShipState } from './build-context.ts';
import { fallFor } from './build-falls.ts';
import {
  anchoredOrbit,
  apsides,
  earthFixDrawnLatitude,
  earthFixInertial,
  earthFixLatitude,
  earthFixVelocity,
  earthShortWay,
  FPS,
  isFullState,
  limitDirectionRate,
  lunarNormal,
  MOON_NORTH,
  moonFixDirection,
  moonFixRadius,
  mu,
  NM,
  referenceFromState,
  siteDirection,
} from './build-fixes.ts';
import { referenceAcrossBurn } from './build-orbits.ts';
import { bodyFixedDirection, ellipsoidRadius, moonFixedDirection } from './frames.ts';
import { Conic, solveLambert } from './kepler.ts';
import {
  bodyFixedState,
  bodyInertialState,
  ConicSegment,
  Converge,
  directionRate,
  radiusRate,
  SurfaceRelativePath,
  TransferBlend,
  type OrbitReference,
  type PathKnot,
  type PositionAndVelocity,
  type Segment,
} from './segments.ts';
import type {
  AscentPhase,
  CoastPhase,
  DescentPhase,
  LunarStateFix,
  RendezvousPhase,
  Sense,
  StateFix,
  TransferPhase,
} from './types.ts';
import { add, cross, DEG, dot, length, normalize, scale, sub, vec3, type Vec3 } from './vec.ts';

/* ------------------------------------------------------------------ */
/* Modeling choices (not published values).                            */
/* ------------------------------------------------------------------ */

/**
 * Where the Earth conic and the lunar conic of a transfer are joined,
 * measured from the Moon's center: the conics meet exactly at PATCH, and
 * the path cross-fades from one to the other between FAR and NEAR. About
 * the distance where the Moon's pull starts to dominate (its "sphere of
 * influence", roughly 66,000 km).
 */
const PATCH_RADIUS_KM = 10 * EARTH_MEAN_RADIUS_KM;
const FAR_RADIUS_KM = 18 * EARTH_MEAN_RADIUS_KM;
const NEAR_RADIUS_KM = 3 * EARTH_MEAN_RADIUS_KM;

/**
 * Published ascent points this close to orbit insertion are left out; the
 * orbit's own position and velocity take over there.
 */
const TRACK_END_MARGIN_S = 30;

/** The lunar conic through a published lunar state, in the Moon's inertial frame. */
function lunarConic(ctx: BuildContext, moonFix: LunarStateFix, tM: number, sense: Sense): Conic {
  const rM = scale(vec3(), moonFixDirection(ctx, moonFix, tM), moonFixRadius(ctx, moonFix)!);
  const up = normalize(vec3(), rM);
  const horizontal = normalize(vec3(), cross(vec3(), lunarNormal(ctx, sense), up));
  const gamma = moonFix.flightPathAngle!.value * DEG;
  const speed = moonFix.speed!.value * FPS;
  const vM = vec3();
  for (let k = 0; k < 3; k++)
    vM[k] = speed * (Math.cos(gamma) * horizontal[k]! + Math.sin(gamma) * up[k]!);
  return Conic.fromState(rM, vM, MOON_GM_KM3_PER_S2, tM);
}

/** The Moon's velocity in Earth's inertial frame at t, km/s. */
function moonVelocity(ctx: BuildContext, t: number): Vec3 {
  const h = 1;
  const a = ctx.sky.moonCenterInertial(t - h, vec3());
  const b = ctx.sky.moonCenterInertial(t + h, vec3());
  return scale(vec3(), sub(vec3(), b, a), 1 / (2 * h));
}

/** Where the phase before leaves a craft (position and velocity in Earth's inertial frame), and when (mission clock seconds). */
interface Departure extends PositionAndVelocity {
  t: number;
}

/**
 * Where the previous phase leaves off, in Earth's inertial frame: after a
 * burn, the position before the burn at its middle (as coasts do).
 */
function departure(ctx: BuildContext, ship: ShipState, i: number): Departure {
  const phases = ship.plan.phases;
  if (i >= 2 && phases[i - 1]!.kind === 'burn') {
    const t = (ship.starts[i - 1]! + ship.ends[i - 1]!) / 2;
    return { ...bodyInertialState(ctx.sky, 'earth', ctx.segment(ship, i - 2), t), t };
  }
  if (i === 0)
    throw new Error(`${where(ship, i)}: a transfer without an Earth fix needs a phase before it`);
  const t = ship.starts[i]!;
  return { ...bodyInertialState(ctx.sky, 'earth', ctx.segment(ship, i - 1), t), t };
}

/**
 * The time in (t0, end) at which to join a leg that leaves a burn at
 * `start` (with the velocity it had before the burn) to the lunar conic
 * (`pointAt`), so that its Lambert arc needs the least change of velocity.
 * A coarse scan, then a golden-section search around the best.
 */
function leastChangeJoin(
  start: Departure,
  t0: number,
  end: number,
  pointAt: (t: number) => Vec3,
  sense: Sense,
): number {
  const change = (tj: number): number => {
    const r2 = pointAt(tj);
    const { v1 } = solveLambert(
      start.r,
      r2,
      tj - start.t,
      EARTH_GM_KM3_PER_S2,
      earthShortWay(start.r, r2, sense),
    );
    const d = length(sub(vec3(), v1, start.v));
    return Number.isFinite(d) ? d : Infinity;
  };
  const lo = t0 + 0.02 * (end - t0);
  const hi = end - 0.02 * (end - t0);
  const n = 24;
  let best = 0;
  let bestValue = Infinity;
  for (let k = 0; k <= n; k++) {
    const value = change(lo + ((hi - lo) * k) / n);
    if (value < bestValue) {
      bestValue = value;
      best = k;
    }
  }
  let a = lo + ((hi - lo) * Math.max(0, best - 1)) / n;
  let b = lo + ((hi - lo) * Math.min(n, best + 1)) / n;
  const g = (Math.sqrt(5) - 1) / 2;
  for (let k = 0; k < 30; k++) {
    const c = b - g * (b - a);
    const d = a + g * (b - a);
    if (change(c) < change(d)) b = d;
    else a = c;
  }
  return (a + b) / 2;
}

export function buildTransfer(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  phase: TransferPhase,
  t0: number,
  t1: number,
): Segment {
  const outbound = phase.to === 'moon';
  const { earthFix, moonFix } = phase;
  if (!earthFix && !moonFix)
    throw new Error(`${where(ship, i)}: a transfer needs an Earth fix, a lunar fix, or both`);
  if (earthFix && !earthFix.altitude)
    throw new Error(`${where(ship, i)}: the Earth fix needs an altitude`);
  if (moonFix && (!moonFix.altitude || !moonFix.speed || !moonFix.flightPathAngle)) {
    throw new Error(
      `${where(ship, i)}: the lunar fix needs altitude, speed, and flight-path angle`,
    );
  }
  const tE = earthFix?.time ? elapsedToSeconds(earthFix.time.value) : outbound ? t0 : t1;

  const leg: TransferLeg = { ship, i, phase, t0, t1, outbound, earthFix, tE };

  if (!moonFix) return earthOnlyLeg(ctx, leg);

  const tM = moonFix.time ? elapsedToSeconds(moonFix.time.value) : outbound ? t1 : t0;
  const moonConic = lunarConic(ctx, moonFix, tM, phase.lunarSense.value);
  const branch = outbound ? -1 : 1;
  const patchTime = moonConic.timeAtRadius(PATCH_RADIUS_KM, branch);
  const farTime = moonConic.timeAtRadius(FAR_RADIUS_KM, branch);
  const nearTime = moonConic.timeAtRadius(NEAR_RADIUS_KM, branch);
  if (!Number.isFinite(patchTime) || !Number.isFinite(farTime) || !Number.isFinite(nearTime)) {
    throw new Error(`${where(ship, i)}: the lunar conic does not reach the patch distance`);
  }

  const { fadeFar, fadeNear, joinTime, join } = conicJoin(
    ctx,
    leg,
    moonConic,
    patchTime,
    farTime,
    nearTime,
  );

  const earthConic = earthConicFor(ctx, leg, moonConic, joinTime, join);
  return new TransferBlend(ctx.sky, earthConic, moonConic, t0, t1, fadeFar, fadeNear);
}

/** A transfer being built: its phase and times, which way it goes, and its Earth fix and when the craft is there. */
interface TransferLeg {
  ship: ShipState;
  i: number;
  phase: TransferPhase;
  t0: number;
  t1: number;
  /** True bound for the Moon, false bound home. */
  outbound: boolean;
  earthFix: StateFix | undefined;
  /** The Earth fix's time, or, when it has none, the phase's end at Earth. */
  tE: number;
}

/** A transfer with no lunar fix, about Earth alone: before a midcourse burn, or home after one (see buildTransfer). */
function earthOnlyLeg(ctx: BuildContext, leg: TransferLeg): Segment {
  const { ship, i, phase, t0, t1, outbound, earthFix, tE } = leg;
  const fix = earthFix!;
  if (outbound) {
    // Before a midcourse burn: the conic about Earth through the
    // published state, which must not reach the Moon.
    if (!isFullState(fix))
      throw new Error(
        `${where(ship, i)}: without a lunar fix, the Earth fix must be a full state (speed, flight-path angle, heading)`,
      );
    const r = earthFixInertial(ctx, fix, tE);
    const conic = Conic.fromState(r, earthFixVelocity(ctx, fix, r)!, EARTH_GM_KM3_PER_S2, tE);
    const p = vec3();
    const m = vec3();
    for (let k = 0; k <= 200; k++) {
      const t = t0 + ((t1 - t0) * k) / 200;
      const d = length(sub(p, conic.position(t, p), ctx.sky.moonCenterInertial(t, m)));
      if (d < NEAR_RADIUS_KM)
        throw new Error(`${where(ship, i)}: this leg reaches the Moon, so it needs a lunar fix`);
    }
    return new ConicSegment(ctx.sky, 'earth', conic, t0, t1);
  }
  // Home after a midcourse burn: from where the burn was to the entry
  // interface, about Earth alone.
  const { r: r1, t: ta } = departure(ctx, ship, i);
  const r2 = earthFixInertial(ctx, fix, tE);
  const { v1 } = solveLambert(
    r1,
    r2,
    tE - ta,
    EARTH_GM_KM3_PER_S2,
    earthShortWay(r1, r2, phase.earthSense.value),
  );
  return new ConicSegment(
    ctx.sky,
    'earth',
    Conic.fromState(r1, v1, EARTH_GM_KM3_PER_S2, ta),
    t0,
    t1,
  );
}

/** Where a transfer's Earth and lunar conics are joined, and when its cross-fade from one to the other begins and ends. */
interface ConicJoin {
  fadeFar: number;
  fadeNear: number;
  joinTime: number;
  join: Vec3;
}

/** Where and when a transfer's Earth conic joins its lunar conic, `moonConic` (see buildTransfer). */
function conicJoin(
  ctx: BuildContext,
  leg: TransferLeg,
  moonConic: Conic,
  patchTime: number,
  farTime: number,
  nearTime: number,
): ConicJoin {
  const { ship, i, phase, t0, outbound, earthFix } = leg;
  // A transfer that starts at a burn inside the cross-fade (a midcourse
  // burn between FAR and NEAR) starts wholly on the conic that leaves
  // from the burn, its Earth conic outbound or its lunar conic home, and
  // fades from there into the other. Otherwise it would start part way
  // toward the other conic, away from where the burn was, and the burn
  // would bridge the gap with a sideways jog. The patch point may then be
  // just ahead of the burn or behind it, so the conics are joined
  // elsewhere in the shorter fade: outbound, where the Earth conic leaves
  // the burn with the least change of velocity (the burn then looks no
  // bigger than the two published paths need); home, at the patch point
  // when it is still ahead, otherwise halfway through the fade.
  const afterBurn = ship.plan.phases[i - 1]?.kind === 'burn';
  const inFade =
    afterBurn && (outbound ? t0 > farTime && t0 < nearTime : t0 > nearTime && t0 < farTime);
  const fadeFar = inFade && outbound ? t0 : farTime;
  const fadeNear = inFade && !outbound ? t0 : nearTime;
  const pointAt = (t: number) =>
    add(vec3(), ctx.sky.moonCenterInertial(t, vec3()), moonConic.position(t, vec3()));
  let joinTime = patchTime;
  if (inFade && outbound && !earthFix)
    joinTime = leastChangeJoin(
      departure(ctx, ship, i),
      t0,
      nearTime,
      pointAt,
      phase.earthSense.value,
    );
  else if (inFade && !outbound && patchTime <= t0) joinTime = (t0 + farTime) / 2;
  const join = pointAt(joinTime);
  return { fadeFar, fadeNear, joinTime, join };
}

/** The Earth conic of a transfer with a lunar fix, joined to `moonConic` at `join` (see buildTransfer). */
function earthConicFor(
  ctx: BuildContext,
  leg: TransferLeg,
  moonConic: Conic,
  joinTime: number,
  join: Vec3,
): Conic {
  const { ship, i, phase, outbound, earthFix, tE } = leg;
  let earthConic: Conic;
  if (earthFix || outbound) {
    // The Earth conic: Lambert arc between the Earth fix (or, after a
    // midcourse burn, where the burn was) and the patch point.
    const start = earthFix
      ? { r: earthFixInertial(ctx, earthFix, tE), t: tE }
      : departure(ctx, ship, i);
    const [r1, r2, ta, tb] = outbound
      ? [start.r, join, start.t, joinTime]
      : [join, start.r, joinTime, start.t];
    const { v1 } = solveLambert(
      r1,
      r2,
      tb - ta,
      EARTH_GM_KM3_PER_S2,
      earthShortWay(r1, r2, phase.earthSense.value),
    );
    earthConic = Conic.fromState(r1, v1, EARTH_GM_KM3_PER_S2, ta);
  } else {
    // Leaving the Moon before a midcourse burn: carried on about Earth
    // from the patch point with the lunar conic's velocity there.
    const v = add(vec3(), moonVelocity(ctx, joinTime), moonConic.velocity(joinTime, vec3()));
    earthConic = Conic.fromState(join, v, EARTH_GM_KM3_PER_S2, joinTime);
  }
  return earthConic;
}

export function buildCoast(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  phase: CoastPhase,
  t0: number,
  t1: number,
): ConicSegment {
  const body = phase.body;
  const endFix = phase.endFix;
  const previous = i > 0 ? ship.plan.phases[i - 1]! : undefined;
  if (!endFix) {
    if (previous?.kind === 'burn') {
      if (body !== 'earth' || ship.plan.phases[i + 1]?.kind !== 'entry') {
        throw new Error(
          `${where(ship, i)}: a coast after a burn needs an end fix, unless it falls into the entry`,
        );
      }
      // The fall from retrofire to the entry interface (see planFall).
      return new ConicSegment(ctx.sky, body, fallFor(ctx, ship, i - 1).conic, t0, t1);
    }
    if (!previous) throw new Error(`${where(ship, i)}: a coast needs a previous phase`);
    // A free coast on the conic the craft was on (for example a lunar
    // module set loose; the push that separated it is not drawn).
    const { r, v } = bodyInertialState(ctx.sky, body, ctx.segment(ship, i - 1), t0);
    return new ConicSegment(ctx.sky, body, Conic.fromState(r, v, mu(body), t0), t0, t1);
  }
  if (body === 'earth' && isFullState(endFix)) {
    // A full published state at the end: the coast is the Kepler conic
    // through it, run back to the start of the phase.
    const tFix = endFix.time ? elapsedToSeconds(endFix.time.value) : t1;
    const r = earthFixInertial(ctx, endFix, tFix);
    const v = earthFixVelocity(ctx, endFix, r)!;
    return new ConicSegment(ctx.sky, body, Conic.fromState(r, v, mu(body), tFix), t0, t1);
  }
  let r1: Vec3;
  let ta: number;
  if (i >= 2 && ship.plan.phases[i - 1]!.kind === 'burn') {
    ta = (ship.starts[i - 1]! + ship.ends[i - 1]!) / 2;
    r1 = bodyInertialState(ctx.sky, body, ctx.segment(ship, i - 2), ta).r;
  } else if (i > 0) {
    ta = t0;
    r1 = bodyInertialState(ctx.sky, body, ctx.segment(ship, i - 1), ta).r;
  } else throw new Error(`${ship.plan.id} phase ${i}: a coast needs a previous phase`);
  const r2 =
    body === 'earth'
      ? earthFixInertial(ctx, endFix, t1)
      : scale(
          vec3(),
          moonFixDirection(ctx, endFix, t1),
          moonFixRadius(ctx, endFix) ?? MOON_MEAN_RADIUS_KM,
        );
  const north = body === 'earth' ? vec3(0, 1, 0) : vec3(...(ctx.lunarPlaneUp ?? MOON_NORTH));
  const shortWay = dot(cross(vec3(), r1, r2), north) >= 0 === (phase.sense.value === 'prograde');
  const { v1 } = solveLambert(r1, r2, t1 - ta, mu(body), shortWay);
  return new ConicSegment(ctx.sky, body, Conic.fromState(r1, v1, mu(body), ta), t0, t1);
}

export function buildAscent(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  phase: AscentPhase,
  t0: number,
  t1: number,
): SurfaceRelativePath {
  const body = phase.body;
  const next = ctx.segment(ship, i + 1);
  const end = bodyFixedState(ctx.sky, body, next, t1);
  const surfaceRadius = body === 'earth' ? EARTH_MEAN_RADIUS_KM : MOON_MEAN_RADIUS_KM;
  const knots: PathKnot[] = [
    { t: t0, direction: siteDirection(body, phase.site), radius: surfaceRadius },
  ];
  for (const point of phase.track ?? []) {
    if (!point.time || !point.altitude)
      throw new Error(`${ship.plan.id} phase ${i}: track points need a time and altitude`);
    const t = elapsedToSeconds(point.time.value);
    // Points just before insertion are left to the orbit itself, so the
    // climb joins the orbit without a kink.
    if (t <= t0 || t >= t1 - TRACK_END_MARGIN_S) continue;
    let direction: Vec3;
    let radius: number;
    if (body === 'earth') {
      radius = ellipsoidRadius(earthFixLatitude(point)) + point.altitude.value * NM;
      direction = bodyFixedDirection(
        earthFixDrawnLatitude(point),
        point.longitude.value * DEG,
        vec3(),
      );
    } else {
      radius = ctx.moonRefRadius + point.altitude.value * NM;
      direction = moonFixedDirection(
        point.latitude.value * DEG,
        point.longitude.value * DEG,
        vec3(),
      );
    }
    knots.push({ t, direction, radius });
  }
  knots.push({ t: t1, direction: normalize(vec3(), end.r), radius: length(end.r) });
  const firstSecant = (knots[1]!.radius - knots[0]!.radius) / (knots[1]!.t - knots[0]!.t);
  return new SurfaceRelativePath(ctx.sky, body, knots, {
    startDirectionRate: vec3(0, 0, 0),
    endDirectionRate: directionRate(end.r, end.v, vec3()),
    // A lunar ascent starts with a vertical rise; an Earth ascent starts at rest.
    startRadiusRate: body === 'moon' ? 2 * firstSecant : 0,
    endRadiusRate: radiusRate(end.r, end.v),
  });
}

export function buildDescent(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  phase: DescentPhase,
  t0: number,
  t1: number,
): SurfaceRelativePath {
  const body = phase.body;
  const start = bodyFixedState(ctx.sky, body, ctx.segment(ship, i - 1), t0);
  const surfaceRadius = body === 'earth' ? EARTH_MEAN_RADIUS_KM : MOON_MEAN_RADIUS_KM;
  const knots: PathKnot[] = [
    { t: t0, direction: normalize(vec3(), start.r), radius: length(start.r) },
    { t: t1, direction: siteDirection(body, phase.site), radius: surfaceRadius },
  ];
  return new SurfaceRelativePath(ctx.sky, body, knots, {
    startDirectionRate: limitDirectionRate(
      knots[0]!,
      knots[1]!,
      directionRate(start.r, start.v, vec3()),
    ),
    endDirectionRate: vec3(0, 0, 0),
    startRadiusRate: radiusRate(start.r, start.v),
    endRadiusRate: 0,
  });
}

export function buildRendezvous(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  phase: RendezvousPhase,
  t0: number,
  t1: number,
): Converge {
  const body = phase.body;
  const [rp, ra] = apsides(ctx, body, phase);
  let reference: OrbitReference;
  if (i >= 2 && ship.plan.phases[i - 1]!.kind === 'burn')
    reference = referenceAcrossBurn(ctx, ship, i, body, rp, ra);
  else {
    const { r, v } = bodyInertialState(ctx.sky, body, ctx.segment(ship, i - 1), t0);
    reference = referenceFromState(r, v, t0, rp, ra);
  }
  const meet = phase.alongside ? elapsedToSeconds(phase.alongside.value) : t1;
  if (!(meet > t0 && meet <= t1)) {
    throw new Error(
      `${ship.plan.id} phase ${i} (${phase.label}): "alongside" must fall inside the phase`,
    );
  }
  const own = anchoredOrbit(
    ctx,
    { body, rp, ra, t0, t1, schedule: undefined, gm: mu(body) },
    reference,
  );
  return new Converge(body, own, follower(ctx, phase.target), t0, t1, meet);
}

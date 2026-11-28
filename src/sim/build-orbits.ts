/**
 * Orbit phases: where each starts (its reference: a published fix, another
 * ship, the launch site, or the phase before) and the published end it is
 * pinned to (see OrbitPhase in types.ts and build.ts).
 */
import { EARTH_GM_KM3_PER_S2, MOON_GM_KM3_PER_S2 } from '../content/physical-constants.ts';
import { elapsedToSeconds } from '../content/types.ts';
import { phaseIndexAt, where, type BuildContext, type ShipState } from './build-context.ts';
import { deorbitAfter, orbitIntoFall, planFallFrom } from './build-falls.ts';
import {
  anchoredOrbit,
  continuation,
  earthFixDirection,
  earthFixInertial,
  earthFixVelocity,
  hasLatitude,
  headingNormal,
  headingsForInclination,
  isFullState,
  lunarNormal,
  moonFixDirection,
  moonFixRadius,
  NM,
  orbitSpec,
  referenceFromState,
  shapeMatches,
  siteDirection,
  sizeSchedule,
  spaceFixedHeading,
  trueAnomalyAtRadius,
  type OrbitSpec,
} from './build-fixes.ts';
import { AnchoredOrbit, bodyInertialState, type OrbitReference } from './segments.ts';
import type { AscentPhase, BodyId, Fix, LunarStateFix, OrbitPhase, StateFix } from './types.ts';
import {
  addScaled,
  cross,
  DEG,
  dot,
  length,
  normalize,
  rotateAxis,
  rotateY,
  vec3,
  type Vec3,
} from './vec.ts';

/* ------------------------------------------------------------------ */
/* Modeling choices (not published values).                            */
/* ------------------------------------------------------------------ */

/**
 * How far downrange orbit insertion is when no insertion fix is published,
 * as a fraction of the distance the craft would cover at orbital speed over
 * the whole ascent. An illustration, fit to three published ascents:
 * Gemini VIII 0.44, its Atlas-Agena 0.56, Apollo 11 0.56.
 */
const DOWNRANGE_FRACTION = 0.5;

/**
 * The same for a lunar module's ascent from the Moon. An illustration, fit
 * to the one published lunar insertion point in our sources: Apollo 11's
 * ascent stage reached orbit 10.48 degrees west of Tranquility Base
 * (Mission Report Table 7-II), 0.44 of the way an orbit-speed craft would
 * have gone in its 7 minutes 15 seconds.
 */
const LUNAR_DOWNRANGE_FRACTION = 0.44;

/**
 * A lunar orbit after liftoff with a published end fix but no start fix is
 * started where its published size carries it to that end fix on time,
 * unless that is more than this far (radians) from the illustrative
 * insertion point: then the fix is reached with a correction instead.
 */
const LIFTOFF_SHIFT_LIMIT = 30 * DEG;

/** The orbit reference used when a phase starts right after a burn and has no published start. */
export function referenceAcrossBurn(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  body: BodyId,
  rp: number,
  ra: number,
): OrbitReference {
  const burnStart = ship.starts[i - 1]!;
  const burnEnd = ship.ends[i - 1]!;
  const before = ctx.segment(ship, i - 2);
  const tMid = (burnStart + burnEnd) / 2;
  const { r, v } = bodyInertialState(ctx.sky, body, before, tMid);
  return referenceFromState(r, v, tMid, rp, ra);
}

/** Where and how an orbit phase starts (see OrbitPhase in types.ts for the order of preference). */
function orbitReference(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  phase: OrbitPhase,
  spec: OrbitSpec,
): OrbitReference {
  const { rp, ra } = spec;
  const body = phase.body;
  const t0 = ship.starts[i]!;
  const previous = i > 0 ? ship.plan.phases[i - 1]! : undefined;
  const afterTarget =
    previous?.kind === 'docked' || previous?.kind === 'station' ? previous.target : undefined;
  const fromId = phase.from ?? (phase.startFix ? undefined : afterTarget);

  if (fromId) {
    // Undocking or leaving station: start exactly where the other ship
    // is, on its orbit if this one has the same size.
    const target = ctx.shipById(fromId);
    let k = phaseIndexAt(target, t0);
    if (k < 0) throw new Error(`${where(ship, i)}: "${fromId}" does not exist at the phase start`);
    // When the other ship starts flying beside this one at this very
    // moment (a spent stage set loose and kept on station), take its state
    // from just before, so the two do not wait on each other.
    const there = target.plan.phases[k]!;
    if (
      k > 0 &&
      target.starts[k] === t0 &&
      (there.kind === 'docked' || there.kind === 'station') &&
      there.target === ship.plan.id
    )
      k--;
    const targetSeg = ctx.segment(target, k);
    if (
      targetSeg instanceof AnchoredOrbit &&
      targetSeg.body === body &&
      shapeMatches(targetSeg, rp, ra, t0)
    ) {
      return continuation(targetSeg, t0);
    }
    const { r, v } = bodyInertialState(ctx.sky, body, targetSeg, t0);
    return referenceFromState(r, v, t0, rp, ra);
  }
  if (phase.startFix) return fixReference(ctx, ship, i, phase, phase.startFix, spec);
  if (phase.startRelative) return relativeReference(ctx, ship, i, phase, rp);
  if (previous?.kind === 'burn') return referenceAcrossBurn(ctx, ship, i, body, rp, ra);
  if (previous?.kind === 'ascent' && body === 'earth')
    return launchReference(ctx, ship, i, phase, rp);
  if (previous?.kind === 'ascent' && body === 'moon')
    return lunarLiftoffReference(ctx, ship, i, phase, spec);
  if (previous) {
    const prevSeg = ctx.segment(ship, i - 1);
    if (prevSeg instanceof AnchoredOrbit) {
      if (prevSeg.body !== body || !shapeMatches(prevSeg, rp, ra, t0)) {
        throw new Error(`${where(ship, i)}: the orbit changes without a burn`);
      }
      return continuation(prevSeg, t0);
    }
    const { r, v } = bodyInertialState(ctx.sky, body, prevSeg, t0);
    return referenceFromState(r, v, t0, rp, ra);
  }
  throw new Error(
    `${where(ship, i)}: an orbit needs a start fix, a previous phase, "from", or "startRelative"`,
  );
}

export function buildOrbit(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  phase: OrbitPhase,
): AnchoredOrbit {
  const spec = orbitSpec(ctx, ship, i, phase);
  const { body, t1 } = spec;
  const reference = orbitReference(ctx, ship, i, phase, spec);

  let endDirection: Vec3 | undefined;
  if (phase.endFix && phase.endRange) {
    throw new Error(`${where(ship, i)}: give an end fix or an end range, not both`);
  }
  if (phase.endFix) {
    endDirection =
      body === 'earth'
        ? earthFixDirection(ctx, phase.endFix as Fix, t1)
        : moonFixDirection(ctx, phase.endFix, t1);
  } else if (phase.endRange) {
    endDirection = trailingDirection(ctx, ship, i, phase, spec, reference);
  } else if (stateCoastAfterBurn(ship, i)) {
    // The coast after the next burn runs back from a published state, so
    // this orbit is pinned to end where that coast begins.
    const { r } = bodyInertialState(ctx.sky, body, ctx.segment(ship, i + 2), t1);
    endDirection = normalize(r, r);
  } else if (deorbitAfter(ship, i)) {
    return orbitIntoFall(ctx, ship, i, spec, reference);
  }
  const orbit = anchoredOrbit(ctx, spec, reference, endDirection);
  // A published retrofire position: the fall starts there.
  if (phase.endFix && deorbitAfter(ship, i)) planFallFrom(ctx, ship, i, orbit);
  return orbit;
}

/**
 * An orbit phase as it would fly with no end corrections, used to place
 * another ship relative to it (so the two do not depend on each other).
 */
function naturalOrbit(ctx: BuildContext, ship: ShipState, k: number): AnchoredOrbit | undefined {
  const phase = ship.plan.phases[k]!;
  if (phase.kind !== 'orbit') return undefined;
  const spec = orbitSpec(ctx, ship, k, phase);
  const reference = orbitReference(ctx, ship, k, phase, spec);
  return anchoredOrbit(ctx, spec, reference);
}

/**
 * A ship already in orbit when the plan begins: at the published moment
 * it is the published straight-line distance ahead of (or behind) the
 * other ship, in that ship's orbit plane.
 */
function relativeReference(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  phase: OrbitPhase,
  rp: number,
): OrbitReference {
  const place = phase.startRelative!;
  const t = elapsedToSeconds(place.time.value);
  const other = ctx.shipById(place.ship);
  const k = phaseIndexAt(other, t);
  if (k < 0)
    throw new Error(`${where(ship, i)}: "${place.ship}" does not exist at ${place.time.value}`);
  const body = phase.body;
  const otherOrbit = naturalOrbit(ctx, other, k);
  let rOther: Vec3;
  let normal: Vec3;
  if (otherOrbit && otherOrbit.body === body) {
    rOther = otherOrbit.inertialPosition(t, vec3());
    normal = otherOrbit.normalAt(t, vec3());
  } else {
    const state = bodyInertialState(ctx.sky, body, ctx.segment(other, k), t);
    rOther = state.r;
    normal = normalize(vec3(), cross(vec3(), state.r, state.v));
  }
  // The craft is drawn at its orbit's low point at that moment: an
  // illustration (where it was in its orbit is not published, and for the
  // near-circular orbits of targets it hardly shows).
  const schedule = sizeSchedule(ctx, ship, i, phase);
  const radius = schedule ? schedule.aAt(t) * (1 - schedule.eAt(t)) : rp;
  const ahead = 'ahead' in place;
  const d = (ahead ? place.ahead.value : place.behind.value) * NM;
  const r0 = length(rOther);
  const c = (radius * radius + r0 * r0 - d * d) / (2 * radius * r0);
  if (!(c <= 1 && c >= -1)) {
    throw new Error(
      `${where(ship, i)}: an orbit of this size cannot be ${d / NM} nautical miles from "${place.ship}"`,
    );
  }
  const direction = rotateAxis(
    vec3(),
    normalize(vec3(), rOther),
    normal,
    (ahead ? 1 : -1) * Math.acos(c),
  );
  return { t, direction, normal, trueAnomaly: 0 };
}

/**
 * A lunar orbit after liftoff with no published insertion fix: in the
 * lunar orbit plane, at the orbit's low point, an illustrative distance
 * downrange of the site (LUNAR_DOWNRANGE_FRACTION). When the phase has a
 * published end fix, the start is then moved along the orbit so that an
 * orbit of the published size reaches that fix on time (as far as
 * LIFTOFF_SHIFT_LIMIT), which keeps the orbit's own speed: where it
 * starts is still our illustration, not a published place.
 */
function lunarLiftoffReference(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  phase: OrbitPhase,
  spec: OrbitSpec,
): OrbitReference {
  const { rp } = spec;
  const ascent = ship.plan.phases[i - 1] as AscentPhase;
  const liftoff = ship.starts[i - 1]!;
  const t0 = ship.starts[i]!;
  const t1 = ship.ends[i]!;
  const normal = lunarNormal(ctx, phase.sense.value);
  const site = siteDirection('moon', ascent.site);
  rotateY(site, site, ctx.sky.moonLongitude(liftoff));
  const onPlane = normalize(vec3(), addScaled(vec3(), site, normal, -dot(site, normal)));
  const speed = Math.sqrt(MOON_GM_KM3_PER_S2 / rp);
  const downrange = (LUNAR_DOWNRANGE_FRACTION * speed * (t0 - liftoff)) / rp;
  const reference: OrbitReference = {
    t: t0,
    direction: rotateAxis(vec3(), onPlane, normal, downrange),
    normal,
    trueAnomaly: 0,
  };
  if (!phase.endFix) return reference;
  const natural = anchoredOrbit(ctx, spec, reference).inertialPosition(t1, vec3());
  const wanted = moonFixDirection(ctx, phase.endFix, t1);
  const shift = Math.atan2(dot(cross(vec3(), natural, wanted), normal), dot(natural, wanted));
  if (Math.abs(shift) > LIFTOFF_SHIFT_LIMIT) return reference;
  return { ...reference, direction: rotateAxis(vec3(), reference.direction, normal, shift) };
}

/**
 * An Earth orbit after an ascent with no published insertion fix: the
 * plane through the launch site (at liftoff) from the published
 * inclination, launch azimuth, or both, and insertion at the orbit's low
 * point, an illustrative distance downrange (DOWNRANGE_FRACTION). Which
 * way it leaves the site (northeast or southeast) follows the azimuth,
 * northeast when none is published.
 */
function launchReference(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  phase: OrbitPhase,
  rp: number,
): OrbitReference {
  const ascent = ship.plan.phases[i - 1] as AscentPhase;
  const tLaunch = ship.starts[i - 1]!;
  const t0 = ship.starts[i]!;
  const site = earthFixDirection(ctx, ascent.site, tLaunch);
  const speed = Math.sqrt(EARTH_GM_KM3_PER_S2 / rp);
  const azimuth = ascent.azimuth
    ? spaceFixedHeading(ctx, site, ascent.azimuth.value * DEG, speed)
    : undefined;
  let heading: number;
  if (phase.inclination) {
    const [northeast, southeast] = headingsForInclination(
      ctx,
      site,
      phase.inclination.value * DEG,
      where(ship, i),
    );
    const off = (h: number) => Math.abs(Math.atan2(Math.sin(h - azimuth!), Math.cos(h - azimuth!)));
    heading = azimuth !== undefined && off(southeast) < off(northeast) ? southeast : northeast;
  } else if (azimuth !== undefined) {
    heading = azimuth;
  } else {
    throw new Error(
      `${where(ship, i)}: an orbit after a launch needs a start fix with a heading, an inclination, or the ascent's azimuth`,
    );
  }
  const normal = headingNormal(ctx, site, heading);
  const downrange = (DOWNRANGE_FRACTION * speed * (t0 - tLaunch)) / rp;
  return {
    t: t0,
    direction: rotateAxis(vec3(), site, normal, downrange),
    normal,
    trueAnomaly: 0,
  };
}

/**
 * The direction (body inertial) at which an orbit should end so that the
 * craft trails the target by the published range, in the target's orbit
 * plane. The craft's distance from the body there comes from its own
 * orbit, so the angle behind the target is refined a few times.
 */
function trailingDirection(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  phase: OrbitPhase,
  spec: OrbitSpec,
  reference: OrbitReference,
): Vec3 {
  const { t1 } = spec;
  const { target: targetId, range } = phase.endRange!;
  const ahead = phase.endRange!.side === 'ahead';
  const body = phase.body;
  const target = ctx.shipById(targetId);
  const k = phaseIndexAt(target, t1);
  if (k < 0)
    throw new Error(
      `${ship.plan.id} phase ${i} (${phase.label}): "${targetId}" does not exist at the phase end`,
    );
  const { r: rt, v: vt } = bodyInertialState(ctx.sky, body, ctx.segment(target, k), t1);
  const targetRadius = length(rt);
  const up = normalize(vec3(), rt);
  const normal = normalize(vec3(), cross(vec3(), rt, vt));
  const d = range.value * NM;
  let radius = length(anchoredOrbit(ctx, spec, reference).inertialPosition(t1, vec3()));
  const direction = vec3();
  for (let pass = 0; pass < 4; pass++) {
    const c = (radius * radius + targetRadius * targetRadius - d * d) / (2 * radius * targetRadius);
    if (!(c <= 1 && c >= -1)) {
      throw new Error(
        `${ship.plan.id} phase ${i} (${phase.label}): the end range cannot be reached`,
      );
    }
    rotateAxis(direction, up, normal, (ahead ? 1 : -1) * Math.acos(c));
    const aimed = anchoredOrbit(ctx, spec, reference, direction);
    radius = length(aimed.inertialPosition(t1, vec3()));
  }
  return direction;
}

function fixReference(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  phase: OrbitPhase,
  fix: StateFix | LunarStateFix,
  spec: OrbitSpec,
): OrbitReference {
  const { t0, rp, ra } = spec;
  const body = phase.body;
  if (body === 'earth') {
    if (!hasLatitude(fix))
      throw new Error(`${ship.plan.id} phase ${i}: Earth fixes need a latitude`);
    const r = earthFixInertial(ctx, fix, t0);
    const v = earthFixVelocity(ctx, fix, r);
    let normal: Vec3;
    if (v) normal = normalize(vec3(), cross(vec3(), r, v));
    else if (i >= 2 && ship.plan.phases[i - 1]!.kind === 'burn') {
      normal = referenceAcrossBurn(ctx, ship, i, body, rp, ra).normal;
    } else if (phase.inclination) {
      // The plane through the fix at the published inclination; of the
      // two, the one that passes nearer the launch site, if there is one.
      const up = normalize(vec3(), r);
      const normals = headingsForInclination(
        ctx,
        up,
        phase.inclination.value * DEG,
        where(ship, i),
      ).map((h) => headingNormal(ctx, up, h));
      const ascent = ship.plan.phases[i - 1];
      normal = normals[0]!;
      if (ascent?.kind === 'ascent') {
        const site = earthFixDirection(ctx, ascent.site, ship.starts[i - 1]!);
        if (Math.abs(dot(normals[1]!, site)) < Math.abs(dot(normal, site))) normal = normals[1]!;
      }
    } else
      throw new Error(
        `${where(ship, i)}: an Earth orbit start fix needs a heading or an inclination`,
      );
    const rising = (fix.flightPathAngle?.value ?? 0) >= 0;
    return {
      t: t0,
      direction: normalize(vec3(), r),
      normal,
      trueAnomaly: trueAnomalyAtRadius(rp, ra, length(r), rising),
    };
  }
  const direction = moonFixDirection(ctx, fix, t0);
  const radius = moonFixRadius(ctx, fix) ?? (rp + ra) / 2;
  const rising = (fix.flightPathAngle?.value ?? 0) >= 0;
  return {
    t: t0,
    direction,
    normal: lunarNormal(ctx, phase.sense.value),
    trueAnomaly: trueAnomalyAtRadius(rp, ra, radius, rising),
  };
}

/** True when phase i is followed by a burn and then a coast that ends at a full published Earth state. */
function stateCoastAfterBurn(ship: ShipState, i: number): boolean {
  const phases = ship.plan.phases;
  const burn = phases[i + 1];
  const coast = phases[i + 2];
  return (
    burn?.kind === 'burn' &&
    coast?.kind === 'coast' &&
    coast.body === 'earth' &&
    phases[i]!.kind === 'orbit' &&
    (phases[i] as OrbitPhase).body === 'earth' &&
    coast.endFix !== undefined &&
    isFullState(coast.endFix)
  );
}

/**
 * Flight-path building blocks: published fixes (places, states, and sites)
 * turned into directions and positions, orbit sizes and references, the
 * planes of orbits through a launch site, and an orbit pinned to its
 * references (anchoredOrbit). See build.ts for what each phase becomes.
 */
import {
  EARTH_EQUATORIAL_RADIUS_KM,
  EARTH_GM_KM3_PER_S2,
  EARTH_MEAN_RADIUS_KM,
  FOOT_KM,
  MOON_GM_KM3_PER_S2,
  NAUTICAL_MILE_KM,
} from '../content/physical-constants.ts';
import { elapsedToSeconds } from '../content/types.ts';
import { where, type BuildContext, type ShipState } from './build-context.ts';
import {
  bodyFixedDirection,
  EARTH_SPIN_RATE,
  ellipsoidRadius,
  geocentricToGeodetic,
  geodeticToGeocentric,
  moonFixedDirection,
} from './frames.ts';
import { ellipticMeanFromTrue } from './kepler.ts';
import {
  AnchoredOrbit,
  SizeSchedule,
  type OrbitReference,
  type PathKnot,
  type SizeKnot,
} from './segments.ts';
import type { BodyId, Fix, LunarFix, OrbitPhase, Sense, StateFix } from './types.ts';
import {
  add,
  addScaled,
  clamp,
  cross,
  DEG,
  dot,
  length,
  normalize,
  rotateY,
  scale,
  sub,
  vec3,
  type Vec3,
} from './vec.ts';

/* ------------------------------------------------------------------ */
/* Modeling choices (not published values).                            */
/* ------------------------------------------------------------------ */

/** Altitude over which Earth latitudes ease from map (geodetic) to geocentric, km. */
const LATITUDE_EASE_KM = 40;

/** Lunar orbits are drawn in the Moon's equatorial plane unless the plan sets one over its landing site. */
export const MOON_NORTH: Readonly<Vec3> = [0, 1, 0];

export const NM = NAUTICAL_MILE_KM;
export const FPS = FOOT_KM;

/* ---------------- fixes ---------------- */

export function mu(body: BodyId): number {
  return body === 'earth' ? EARTH_GM_KM3_PER_S2 : MOON_GM_KM3_PER_S2;
}

export function hasLatitude(fix: Fix | LunarFix): fix is Fix {
  return (fix as Fix).latitude !== undefined;
}

/** Geodetic (map) latitude of an Earth fix, radians. */
export function earthFixLatitude(fix: Fix): number {
  const lat = fix.latitude.value * DEG;
  return fix.latitudeKind === 'geocentric' ? geocentricToGeodetic(lat) : lat;
}

/**
 * The latitude to draw an Earth fix at, radians. Earth is drawn as a
 * sphere with a map texture, so a point on the ground goes at its map
 * (geodetic) latitude; a point in space goes along its true direction from
 * Earth's center (geocentric latitude), which keeps orbit inclinations
 * right. In between, the latitude eases from one to the other with
 * altitude. The two differ by at most 0.19 degrees.
 */
export function earthFixDrawnLatitude(fix: Fix): number {
  const lat = fix.latitude.value * DEG;
  const geodetic = fix.latitudeKind === 'geocentric' ? geocentricToGeodetic(lat) : lat;
  const geocentric = fix.latitudeKind === 'geocentric' ? lat : geodeticToGeocentric(lat);
  const altitudeKm = (fix.altitude?.value ?? 0) * NM;
  return geocentric + (geodetic - geocentric) * Math.exp(-altitudeKm / LATITUDE_EASE_KM);
}

/**
 * Inertial position of an Earth fix at t, km: at the ellipsoid radius plus
 * its altitude, or on the drawn sphere when it is on the surface.
 */
export function earthFixInertial(ctx: BuildContext, fix: Fix, t: number): Vec3 {
  const r = fix.altitude
    ? ellipsoidRadius(earthFixLatitude(fix)) + fix.altitude.value * NM
    : EARTH_MEAN_RADIUS_KM;
  return ctx.sky.earthPointInertial(
    earthFixDrawnLatitude(fix),
    fix.longitude.value * DEG,
    r,
    t,
    vec3(),
  );
}

/** Inertial unit direction of an Earth fix at t. */
export function earthFixDirection(ctx: BuildContext, fix: Fix, t: number): Vec3 {
  return ctx.sky.earthPointInertial(
    earthFixDrawnLatitude(fix),
    fix.longitude.value * DEG,
    1,
    t,
    vec3(),
  );
}

/**
 * Space-fixed (inertial) velocity of an Earth fix from speed, heading, and
 * flight-path angle. Values measured relative to the turning Earth
 * (`velocityFrame: "earth-fixed"`) have Earth's rotation added back.
 */
export function earthFixVelocity(
  ctx: BuildContext,
  fix: StateFix,
  r: Readonly<Vec3>,
): Vec3 | undefined {
  if (!fix.heading) return undefined;
  const up = normalize(vec3(), r);
  const pole = ctx.sky.earthPoleInertial(vec3());
  const north = normalize(vec3(), sub(vec3(), pole, scale(vec3(), up, dot(pole, up))));
  const east = cross(vec3(), north, up);
  const psi = fix.heading.value * DEG;
  const gamma = (fix.flightPathAngle?.value ?? 0) * DEG;
  const speed = (fix.speed?.value ?? 1) * FPS;
  const v = vec3();
  for (let k = 0; k < 3; k++) {
    v[k] =
      speed *
      (Math.cos(gamma) * (Math.cos(psi) * north[k]! + Math.sin(psi) * east[k]!) +
        Math.sin(gamma) * up[k]!);
  }
  if (fix.velocityFrame === 'earth-fixed') {
    const spin = cross(vec3(), scale(vec3(), pole, EARTH_SPIN_RATE), r);
    add(v, v, spin);
  }
  return v;
}

/** True when a fix gives a full published state: position, speed, and direction of travel. */
export function isFullState(fix: StateFix): boolean {
  return (
    fix.altitude !== undefined &&
    fix.speed !== undefined &&
    fix.flightPathAngle !== undefined &&
    fix.heading !== undefined
  );
}

/** Moon-centered inertial direction of a lunar fix at t (equatorial plane). */
export function moonFixDirection(ctx: BuildContext, fix: LunarFix | Fix, t: number): Vec3 {
  if (!ctx.lunarPlaneUp) {
    const d = moonFixedDirection(0, fix.longitude.value * DEG, vec3());
    return rotateY(d, d, ctx.sky.moonLongitude(t));
  }
  // Where the lunar orbit plane crosses the fix's longitude at t: the
  // plane, fixed among the stars, in Moon-fixed axes then.
  const n = rotateY(vec3(), ctx.lunarPlaneUp, -ctx.sky.moonLongitude(t));
  const lon = fix.longitude.value * DEG;
  const lat = Math.atan((n[0] * Math.cos(lon) - n[2] * Math.sin(lon)) / n[1]);
  const d = moonFixedDirection(lat, lon, vec3());
  return rotateY(d, d, ctx.sky.moonLongitude(t));
}

export function moonFixRadius(ctx: BuildContext, fix: LunarFix): number | undefined {
  return fix.altitude ? ctx.moonRefRadius + fix.altitude.value * NM : undefined;
}

export function lunarNormal(ctx: BuildContext, sense: Sense): Vec3 {
  if (ctx.lunarPlaneUp)
    return sense === 'prograde' ? vec3(...ctx.lunarPlaneUp) : scale(vec3(), ctx.lunarPlaneUp, -1);
  return sense === 'prograde' ? vec3(...MOON_NORTH) : vec3(0, -1, 0);
}

/** The prograde normal of the plan's lunar orbit plane (see LunarOrbitPlane), if it sets one. */
export function lunarOrbitPlaneUp(ctx: Pick<BuildContext, 'plan' | 'sky'>): Vec3 | undefined {
  const plane = ctx.plan.lunarOrbitPlane;
  if (!plane) return undefined;
  let t: number | undefined = plane.time ? elapsedToSeconds(plane.time.value) : undefined;
  if (t === undefined) {
    for (const ship of ctx.plan.ships) {
      const stay = ship.phases.find((p) => p.kind === 'surface' && p.body === 'moon');
      if (stay) {
        t = (elapsedToSeconds(stay.start.value) + elapsedToSeconds(stay.end.value)) / 2;
        break;
      }
    }
  }
  if (t === undefined)
    throw new Error('lunarOrbitPlane needs a time when there is no stay on the lunar surface');
  const site = moonFixedDirection(
    plane.site.latitude.value * DEG,
    plane.site.longitude.value * DEG,
    vec3(),
  );
  const north = sub(vec3(), [0, 1, 0], scale(vec3(), site, site[1]));
  if (length(north) < 1e-6) throw new Error('lunarOrbitPlane: the site cannot be at a pole');
  normalize(north, north);
  const east = cross(vec3(), north, site);
  const heading = (plane.heading?.value ?? 270) * DEG;
  const travel = addScaled(
    vec3(),
    scale(vec3(), north, Math.cos(heading)),
    east,
    Math.sin(heading),
  );
  const up = normalize(vec3(), cross(vec3(), site, travel));
  if (up[1] < 0) scale(up, up, -1);
  if (Math.abs(up[1]) < 1e-6)
    throw new Error('lunarOrbitPlane: an orbit over the poles is not supported');
  return rotateY(up, up, ctx.sky.moonLongitude(t));
}

/** True anomaly where an orbit of (rp, ra) has radius r, on the side given by `rising`. */
export function trueAnomalyAtRadius(rp: number, ra: number, r: number, rising: boolean): number {
  const e = (ra - rp) / (ra + rp);
  if (e < 1e-12) return 0;
  const p = (2 * ra * rp) / (ra + rp);
  const c = Math.min(1, Math.max(-1, (p / r - 1) / e));
  const nu = Math.acos(c);
  return rising ? nu : -nu;
}

export function referenceFromState(
  rState: Readonly<Vec3>,
  vState: Readonly<Vec3>,
  t: number,
  rp: number,
  ra: number,
): OrbitReference {
  const direction = normalize(vec3(), rState);
  const normal = normalize(vec3(), cross(vec3(), rState, vState));
  const rising = dot(rState, vState) >= 0;
  return {
    t,
    direction,
    normal,
    trueAnomaly: trueAnomalyAtRadius(rp, ra, length(rState), rising),
  };
}

/** Body-fixed unit direction of a surface site. */
export function siteDirection(body: BodyId, site: Fix): Vec3 {
  if (body === 'earth') {
    return bodyFixedDirection(earthFixLatitude(site), site.longitude.value * DEG, vec3());
  }
  return moonFixedDirection(site.latitude.value * DEG, site.longitude.value * DEG, vec3());
}

export function apsides(
  ctx: BuildContext,
  body: BodyId,
  phase: { apoapsis: { value: number }; periapsis: { value: number } },
): [number, number] {
  const ref = body === 'earth' ? EARTH_EQUATORIAL_RADIUS_KM : ctx.moonRefRadius;
  return [ref + phase.periapsis.value * NM, ref + phase.apoapsis.value * NM];
}

/**
 * The gravitational parameter an orbit phase is drawn with: the body's,
 * or, with a published period (OrbitPhase.period), the one that gives an
 * orbit of the published size that period. The size keeps its shape; only
 * the timing follows the period.
 */
export function phaseMu(phase: OrbitPhase, rp: number, ra: number): number {
  if (!phase.period) return mu(phase.body);
  const n = (2 * Math.PI) / (phase.period.value * 60);
  return n * n * ((rp + ra) / 2) ** 3;
}

/** The published sizes of an orbit phase as a schedule, or undefined when its size does not change. */
export function sizeSchedule(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  phase: OrbitPhase,
): SizeSchedule | undefined {
  if (!phase.sizes || phase.sizes.length === 0) return undefined;
  const [rp, ra] = apsides(ctx, phase.body, phase);
  const knots: SizeKnot[] = [{ t: ship.starts[i]!, rp, ra }];
  for (const size of phase.sizes) {
    const t = elapsedToSeconds(size.time.value);
    if (!(t > knots[knots.length - 1]!.t && t <= ship.ends[i]!)) {
      throw new Error(
        `${where(ship, i)}: orbit sizes must be in time order and inside the phase (${size.time.value})`,
      );
    }
    const [p, a] = apsides(ctx, phase.body, size);
    knots.push({ t, rp: p, ra: a });
  }
  return new SizeSchedule(phaseMu(phase, rp, ra), knots);
}

/**
 * The size and timing of an orbit, worked out once per phase: about `body`
 * from `t0` to `t1`, with periapsis and apoapsis radii `rp` and `ra` (km),
 * the published sizes it passes through (`schedule`), and the gravitational
 * parameter it is timed with (`gm`, see phaseMu).
 */
export interface OrbitSpec {
  body: BodyId;
  rp: number;
  ra: number;
  t0: number;
  t1: number;
  schedule: SizeSchedule | undefined;
  gm: number;
}

/** The size and timing of orbit phase i (see OrbitSpec). */
export function orbitSpec(
  ctx: BuildContext,
  ship: ShipState,
  i: number,
  phase: OrbitPhase,
): OrbitSpec {
  const [rp, ra] = apsides(ctx, phase.body, phase);
  const schedule = sizeSchedule(ctx, ship, i, phase);
  return {
    body: phase.body,
    rp,
    ra,
    t0: ship.starts[i]!,
    t1: ship.ends[i]!,
    schedule,
    gm: phaseMu(phase, rp, ra),
  };
}

/** An orbit of the spec's size, pinned to `reference` and, when given, to `endDirection` at its end. */
export function anchoredOrbit(
  ctx: BuildContext,
  spec: OrbitSpec,
  reference: OrbitReference,
  endDirection?: Readonly<Vec3>,
): AnchoredOrbit {
  const { body, rp, ra, t0, t1, schedule, gm } = spec;
  return new AnchoredOrbit(ctx.sky, {
    body,
    mu: gm,
    periapsisRadius: rp,
    apoapsisRadius: ra,
    t0,
    t1,
    reference,
    endDirection,
    oblateness: body === 'earth' ? ctx.earthBulge : undefined,
    schedule,
  });
}

/** True when an orbit has, at time t, the size given by periapsis and apoapsis radii. */
export function shapeMatches(orbit: AnchoredOrbit, rp: number, ra: number, t: number): boolean {
  const e = (ra - rp) / (ra + rp);
  const p = (2 * ra * rp) / (ra + rp);
  const shape = orbit.shapeAt(t);
  return Math.abs(shape.p - p) < 1e-6 * p && Math.abs(shape.e - e) < 1e-9;
}

/** Continue an orbit of the same size exactly where it is at t. */
export function continuation(prev: AnchoredOrbit, t: number): OrbitReference {
  const p = prev.inertialPosition(t, vec3());
  return {
    t,
    direction: normalize(p, p),
    trueAnomaly: prev.trueAnomalyAt(t),
    normal: prev.normalAt(t, vec3()),
  };
}

/** Lambert's short or long way for a coast about Earth in the given direction of travel. */
export function earthShortWay(r1: Readonly<Vec3>, r2: Readonly<Vec3>, sense: Sense): boolean {
  const turn = dot(cross(vec3(), r1, r2), MOON_NORTH);
  return turn >= 0 === (sense === 'prograde');
}

/** Time to fall from apoapsis ra to radius r on the ellipse with periapsis rp, seconds. */
export function fallTime(ra: number, rp: number, r: number): number {
  const e = (ra - rp) / (ra + rp);
  const p = (2 * ra * rp) / (ra + rp);
  const n = Math.sqrt(EARTH_GM_KM3_PER_S2 / ((ra + rp) / 2) ** 3);
  const nu = 2 * Math.PI - Math.acos(clamp((p / r - 1) / e, -1, 1));
  return (ellipticMeanFromTrue(nu, e) - Math.PI) / n;
}

/** Keeps a Hermite direction tangent from overshooting the chord (at most 3x). */
export function limitDirectionRate(a: PathKnot, b: PathKnot, rate: Vec3): Vec3 {
  const angle = Math.acos(Math.min(1, Math.max(-1, dot(a.direction, b.direction))));
  const dt = b.t - a.t;
  const max = (3 * angle) / dt;
  const len = length(rate);
  if (len > max && len > 0) scale(rate, rate, max / len);
  return rate;
}

/* ---------------- orbit planes from the launch site ---------------- */

/** The directions north and east along the ground under a point on Earth, and the cosine of its latitude. */
interface LocalAxes {
  north: Vec3;
  east: Vec3;
  cosLatitude: number;
}

/** North, east, and the cosine of the latitude at an inertial unit direction (Earth). */
function localAxes(ctx: BuildContext, up: Readonly<Vec3>): LocalAxes {
  const pole = ctx.sky.earthPoleInertial(vec3());
  const horizontal = sub(vec3(), pole, scale(vec3(), up, dot(pole, up)));
  const cosLatitude = length(horizontal);
  const north = scale(vec3(), horizontal, 1 / cosLatitude);
  return { north, east: cross(vec3(), north, up), cosLatitude };
}

/** The orbit normal for travel from `up` at a space-fixed heading (radians east of north). */
export function headingNormal(ctx: BuildContext, up: Readonly<Vec3>, heading: number): Vec3 {
  const { north, east } = localAxes(ctx, up);
  const travel = addScaled(
    vec3(),
    scale(vec3(), north, Math.cos(heading)),
    east,
    Math.sin(heading),
  );
  return normalize(vec3(), cross(vec3(), up, travel));
}

/**
 * The two space-fixed headings at `up` for an orbit of the given
 * inclination (radians): northeast-bound first, then southeast-bound.
 */
export function headingsForInclination(
  ctx: BuildContext,
  up: Readonly<Vec3>,
  inclination: number,
  context: string,
): [number, number] {
  const { cosLatitude } = localAxes(ctx, up);
  const latitude = Math.acos(Math.min(1, cosLatitude));
  if (inclination < latitude - 1 * DEG) {
    throw new Error(
      `${context}: an orbit inclined ${(inclination / DEG).toFixed(2)} degrees cannot pass over latitude ${(latitude / DEG).toFixed(2)}`,
    );
  }
  // Within a degree of the latitude (the latitude conventions differ by up
  // to 0.2 degree), the orbit is drawn at the lowest inclination that
  // passes over the point: heading due east.
  const heading = Math.asin(clamp(Math.cos(inclination) / cosLatitude, -1, 1));
  return [heading, Math.PI - heading];
}

/**
 * The space-fixed heading for a launch azimuth measured on the ground
 * (radians), at the given space-fixed speed: Earth's turning adds its
 * eastward speed under the site.
 */
export function spaceFixedHeading(
  ctx: BuildContext,
  up: Readonly<Vec3>,
  azimuth: number,
  speed: number,
): number {
  const { cosLatitude } = localAxes(ctx, up);
  const spin = EARTH_SPIN_RATE * EARTH_MEAN_RADIUS_KM * cosLatitude;
  const s = Math.sin(azimuth);
  const ground =
    -spin * s + Math.sqrt(Math.max(0, spin * spin * s * s - spin * spin + speed * speed));
  return Math.atan2(ground * s + spin, ground * Math.cos(azimuth));
}

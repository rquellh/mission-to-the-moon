/**
 * Builds a flight path from a flight plan (types.ts describes the plan;
 * index.ts lists the public API). What each phase kind becomes:
 *
 * - orbit: a Kepler orbit of the published size (period from size), pinned
 *   to the published position at its start and, with a small smooth phase
 *   and plane correction, at its end (AnchoredOrbit): at a published fix,
 *   at a published range behind another ship, where a coast from a
 *   published state begins after the next burn, or where the fall from
 *   retrofire to the published splashdown begins (planFall). Its start may
 *   instead be placed from the launch site and inclination
 *   (launchReference) or relative to another ship (relativeReference). Its
 *   size may change slowly through published sizes (SizeSchedule). Earth
 *   orbits also turn steadily with Earth's bulge (J2: the plane swings
 *   west, and the craft runs slightly fast in its orbit).
 * - burn: a smooth blend from the phase before into the one after.
 * - transfer: a Lambert arc about Earth from the published Earth fix (or
 *   from a midcourse burn) to a patch point on a conic about the Moon
 *   through the published lunar fix, cross-faded near the Moon; or, split
 *   by a midcourse burn, a conic through a single published state. Kepler
 *   timing throughout, so it is fast near Earth, slow far out, and arrives
 *   exactly on time.
 * - coast: the Kepler conic from the previous phase to the published end
 *   point (a Lambert arc); when the end is a full published state, the
 *   conic through that state; with no end, the planned fall to the entry
 *   interface after retrofire, or a free coast on the previous path.
 * - ascent, descent, entry: smooth curves in body-fixed coordinates between
 *   the surface site (or splashdown) and the neighboring orbit or coast.
 *   An entry right after retrofire starts with the planned fall.
 * - surface (on the Moon or Earth, turning with the ground), docked,
 *   station, rendezvous: a fixed site, another ship's position, or the
 *   craft's own orbit blended into the other ship's (complete when it comes
 *   alongside).
 * - Lunar orbits lie in the Moon's equatorial plane, or in the plane over
 *   the landing site that the plan sets (FlightPlan.lunarOrbitPlane).
 *
 * Mission times may be negative (a target launched before the crew).
 *
 * Between published anchors the path is an illustration, not a
 * reconstruction of the flown trajectory.
 */
import {
  EARTH_EQUATORIAL_RADIUS_KM,
  EARTH_J2,
  EARTH_MEAN_RADIUS_KM,
  MOON_MEAN_RADIUS_KM,
} from '../content/physical-constants.ts';
import { elapsedToSeconds } from '../content/types.ts';
import {
  follower,
  phaseIndexAt,
  shipPositionKm,
  where,
  type BuildContext,
  type Fall,
  type ShipState,
} from './build-context.ts';
import { buildEntry } from './build-falls.ts';
import { lunarOrbitPlaneUp, NM, siteDirection } from './build-fixes.ts';
import {
  buildAscent,
  buildCoast,
  buildDescent,
  buildRendezvous,
  buildTransfer,
} from './build-legs.ts';
import { buildOrbit } from './build-orbits.ts';
import { samplePolyline } from './build-polyline.ts';
import { Sky } from './frames.ts';
import { BurnBlend, Follow, SurfacePoint, type Oblateness, type Segment } from './segments.ts';
import type { FlightPath, FlightPlan, Polyline, ShipTrack, Vec3Out } from './types.ts';
import { smoothstep, vec3, wrapPi, wrapTwoPi, type Vec3 } from './vec.ts';
import { moonDistanceAtMix, toReadable } from './warp.ts';

/** Diagnostics for tests and the sanity table. */
export interface BuildReport {
  sky: Sky;
  /** Per ship and phase: the built segment. */
  segment(shipId: string, phaseIndex: number): Segment;
}

export function buildFlightPath(plan: FlightPlan): FlightPath & { report: BuildReport } {
  const sky = new Sky(plan.sky);
  const sunScratch = vec3();
  const moonRefRadius = plan.moonReferenceRadius
    ? plan.moonReferenceRadius.value * NM
    : MOON_MEAN_RADIUS_KM;
  /** Earth's bulge turns Earth orbits (the Moon's is far weaker and left out). */
  const earthBulge: Oblateness = {
    pole: sky.earthPoleInertial(vec3()),
    j2: EARTH_J2,
    radius: EARTH_EQUATORIAL_RADIUS_KM,
  };
  /** Set when the plan draws its lunar orbits over the landing site; unset for the Moon's equator. */
  const lunarPlaneUp: Vec3 | undefined = lunarOrbitPlaneUp({ plan, sky });

  const ships: ShipState[] = plan.ships.map((shipPlan) => {
    const starts = shipPlan.phases.map((p) => elapsedToSeconds(p.start.value));
    const ends = shipPlan.phases.map((p) => elapsedToSeconds(p.end.value));
    for (let i = 0; i < starts.length; i++) {
      if (!(ends[i]! > starts[i]!)) {
        throw new Error(
          `${shipPlan.id} phase ${i} (${shipPlan.phases[i]!.label}) ends before it starts`,
        );
      }
      if (i > 0 && Math.abs(starts[i]! - ends[i - 1]!) > 1e-6) {
        throw new Error(
          `${shipPlan.id} phase ${i} (${shipPlan.phases[i]!.label}) does not start where the previous phase ends`,
        );
      }
    }
    return {
      plan: shipPlan,
      starts,
      ends,
      segments: shipPlan.phases.map(() => undefined),
      building: shipPlan.phases.map(() => false),
    };
  });
  const shipIndex = new Map(plan.ships.map((s, i) => [s.id, i]));

  /** When each entry phase reaches the atmosphere (later than its start when it begins at retrofire). */
  const entryInterfaces = new Map<string, number>();
  const ctx: BuildContext = {
    sky,
    plan,
    ships,
    shipIndex,
    moonRefRadius,
    earthBulge,
    lunarPlaneUp,
    falls: new Map<string, Fall>(),
    entryInterfaces,
    segment,
    shipById,
  };

  function shipById(id: string): ShipState {
    const i = shipIndex.get(id);
    if (i === undefined) throw new Error(`Unknown ship "${id}"`);
    return ships[i]!;
  }

  /* ---------------- segment builders ---------------- */

  function segment(ship: ShipState, i: number): Segment {
    const existing = ship.segments[i];
    if (existing) return existing;
    if (ship.building[i]) throw new Error(`${ship.plan.id} phase ${i}: circular dependency`);
    ship.building[i] = true;
    const built = buildSegment(ctx, ship, i);
    ship.segments[i] = built;
    ship.building[i] = false;
    return built;
  }

  /* ---------------- public API ---------------- */

  const R = EARTH_MEAN_RADIUS_KM;
  // Scratch storage, so position() and direction() allocate nothing.
  const scratchKm = vec3();
  const scratchFixed = vec3();
  const scratchRead = [0, 0, 0];
  const dirP = [0, 0, 0];
  const dirA = [0, 0, 0];
  const dirB = [0, 0, 0];
  const dirGA = [0, 0, 0];
  const dirGB = [0, 0, 0];
  const dirKm = vec3();

  /** A scene position in km, written out in Earth radii at scale mix `mix` (clamped to 0..1). */
  function applyMix(pKm: Readonly<Vec3>, mix: number, out: Vec3Out): void {
    const x = pKm[0] / R;
    const y = pKm[1] / R;
    const z = pKm[2] / R;
    if (mix >= 1) {
      out[0] = x;
      out[1] = y;
      out[2] = z;
      return;
    }
    toReadable(x, y, z, scratchRead);
    const m = Math.max(0, mix);
    out[0] = scratchRead[0]! + (x - scratchRead[0]!) * m;
    out[1] = scratchRead[1]! + (y - scratchRead[1]!) * m;
    out[2] = scratchRead[2]! + (z - scratchRead[2]!) * m;
  }

  function positionAt(ship: ShipState, t: number, mix: number, out: Vec3Out): void {
    applyMix(shipPositionKm(ctx, ship, t, scratchKm), mix, out);
  }

  /** Where the Earth-fixed point under scene position pKm (at time t) is at time t2. */
  function groundPointAt(
    pKm: Readonly<Vec3>,
    t: number,
    t2: number,
    mix: number,
    out: Vec3Out,
  ): void {
    sky.sceneToEarthFixed(pKm, t, scratchFixed);
    applyMix(sky.earthFixedToScene(scratchFixed, t2, scratchFixed), mix, out);
  }

  /** Writes the unit vector from the nearer body's center (at that mix) to p. */
  function localUp(p: Vec3Out, mix: number, out: Vec3Out): void {
    const moonX = moonDistanceAtMix(mix);
    const dE = Math.hypot(p[0]!, p[1]!, p[2]!);
    const dM = Math.hypot(p[0]! - moonX, p[1]!, p[2]!);
    const cx = dM < dE ? moonX : 0;
    const len = Math.min(dE, dM);
    out[0] = (p[0]! - cx) / len;
    out[1] = p[1]! / len;
    out[2] = p[2]! / len;
  }

  const tracks: ShipTrack[] = ships.map((s) => ({
    id: s.plan.id,
    name: s.plan.name,
    role: s.plan.role,
    start: s.starts[0]!,
    end: s.ends[s.ends.length - 1]!,
    phases: s.plan.phases,
  }));

  const polylines = new Map<string, Polyline>();

  const api: FlightPath & { report: BuildReport } = {
    start: Math.min(...tracks.map((t) => t.start)),
    end: Math.max(...tracks.map((t) => t.end)),
    ships: tracks,

    position(shipId, t, mix, out) {
      const i = shipIndex.get(shipId);
      if (i === undefined || !Number.isFinite(t)) return false;
      const ship = ships[i]!;
      if (t < ship.starts[0]! || t > ship.ends[ship.ends.length - 1]!) return false;
      positionAt(ship, t, Math.min(1, mix), out);
      return true;
    },

    direction(shipId, t, mix, out) {
      const i = shipIndex.get(shipId);
      if (i === undefined || !Number.isFinite(t)) return false;
      const ship = ships[i]!;
      const start = ship.starts[0]!;
      const end = ship.ends[ship.ends.length - 1]!;
      if (t < start || t > end) return false;
      const m = Math.max(0, Math.min(1, mix));
      const k = phaseIndexAt(ship, t);
      const phase = ship.plan.phases[k]!;
      positionAt(ship, t, m, dirP);
      if (phase.kind === 'surface') {
        localUp(dirP, m, out);
        return true;
      }
      const h = 1;
      const ta = Math.max(start, t - h);
      const tb = Math.min(end, t + h);
      positionAt(ship, ta, m, dirA);
      positionAt(ship, tb, m, dirB);
      let vx = (dirB[0]! - dirA[0]!) / (tb - ta);
      let vy = (dirB[1]! - dirA[1]!) / (tb - ta);
      let vz = (dirB[2]! - dirA[2]!) / (tb - ta);
      // Near Earth's surface, show travel relative to the ground, easing
      // into travel in the scene frame by the end of the ascent (and out of
      // it over the entry).
      const groundRelative =
        phase.kind === 'entry' || (phase.kind === 'ascent' && phase.body === 'earth');
      if (groundRelative) {
        // An entry that begins at retrofire counts its progress from the
        // entry interface: before it, the craft is still falling in space.
        const from =
          phase.kind === 'entry'
            ? (entryInterfaces.get(`${ship.plan.id}:${k}`) ?? ship.starts[k]!)
            : ship.starts[k]!;
        const progress = (t - from) / (ship.ends[k]! - from);
        const groundWeight =
          phase.kind === 'ascent' ? 1 - smoothstep(progress) : smoothstep(progress);
        shipPositionKm(ctx, ship, t, dirKm);
        groundPointAt(dirKm, t, ta, m, dirGA);
        groundPointAt(dirKm, t, tb, m, dirGB);
        vx -= (groundWeight * (dirGB[0]! - dirGA[0]!)) / (tb - ta);
        vy -= (groundWeight * (dirGB[1]! - dirGA[1]!)) / (tb - ta);
        vz -= (groundWeight * (dirGB[2]! - dirGA[2]!)) / (tb - ta);
      }
      const len = Math.hypot(vx, vy, vz);
      if (!(len > 1e-12)) {
        localUp(dirP, m, out);
        return true;
      }
      out[0] = vx / len;
      out[1] = vy / len;
      out[2] = vz / len;
      return true;
    },

    phaseAt(shipId, t) {
      const i = shipIndex.get(shipId);
      if (i === undefined) return undefined;
      const ship = ships[i]!;
      const k = phaseIndexAt(ship, t);
      return k < 0 ? undefined : ship.plan.phases[k];
    },

    earthSpinAngle(t) {
      return wrapTwoPi(sky.spin(t));
    },

    earthAxisAngle(t) {
      return wrapPi(-sky.moonLongitude(t));
    },

    sunDirection(t, out) {
      // Called every frame while playing, so it reuses one scratch vector.
      const d = sky.sunDirection(t, sunScratch);
      out[0] = d[0];
      out[1] = d[1];
      out[2] = d[2];
    },

    moonPosition(mix, out) {
      out[0] = moonDistanceAtMix(Math.max(0, Math.min(1, mix)));
      out[1] = 0;
      out[2] = 0;
    },

    polyline(shipId) {
      const i = shipIndex.get(shipId);
      if (i === undefined) return undefined;
      let line = polylines.get(shipId);
      if (!line) {
        line = samplePolyline(ctx, ships[i]!, applyMix, scratchKm);
        polylines.set(shipId, line);
      }
      return line;
    },

    report: {
      sky,
      segment(shipId, phaseIndex) {
        return segment(shipById(shipId), phaseIndex);
      },
    },
  };

  // Build every segment now so errors surface at build time.
  for (const ship of ships) ship.segments.forEach((_, i) => segment(ship, i));

  return api;
}

/** The segment phase i of a ship becomes (see the list at the top of this file). */
function buildSegment(ctx: BuildContext, ship: ShipState, i: number): Segment {
  const phase = ship.plan.phases[i]!;
  const t0 = ship.starts[i]!;
  const t1 = ship.ends[i]!;
  switch (phase.kind) {
    case 'orbit':
      return buildOrbit(ctx, ship, i, phase);
    case 'burn': {
      if (i === 0 || i === ship.plan.phases.length - 1) {
        throw new Error(`${ship.plan.id} phase ${i}: a burn needs a phase before and after it`);
      }
      const before = ctx.segment(ship, i - 1);
      const after = ctx.segment(ship, i + 1);
      if (!before.extendable || !after.extendable) {
        throw new Error(
          `${where(ship, i)}: a burn must sit between orbits, coasts, transfers, or station keeping (or lead from an orbit into the entry)`,
        );
      }
      return new BurnBlend(phase.body, before, after, t0, t1);
    }
    case 'transfer':
      return buildTransfer(ctx, ship, i, phase, t0, t1);
    case 'coast':
      return buildCoast(ctx, ship, i, phase, t0, t1);
    case 'ascent':
      return buildAscent(ctx, ship, i, phase, t0, t1);
    case 'descent':
      return buildDescent(ctx, ship, i, phase, t0, t1);
    case 'surface': {
      const dir = siteDirection(phase.body, phase.site);
      const radius = phase.body === 'earth' ? EARTH_MEAN_RADIUS_KM : MOON_MEAN_RADIUS_KM;
      return new SurfacePoint(ctx.sky, phase.body, dir, radius, t0, t1);
    }
    case 'entry':
      return buildEntry(ctx, ship, i, phase, t0, t1);
    case 'rendezvous':
      return buildRendezvous(ctx, ship, i, phase, t0, t1);
    case 'docked':
    case 'station':
      // Station keeping holds the target's place, like docking; the scene
      // draws the pair a little apart.
      return new Follow(follower(ctx, phase.target), t0, t1);
  }
}

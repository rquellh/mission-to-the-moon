/**
 * Joining the way to a stay in orbit round the Moon, and the way from it, to
 * the lap drawn now, apart from the scene so the rules can be tested.
 *
 * The scene's frame turns with the Moon (src/sim/frames.ts: it turns about
 * ecliptic north, +Y, at the Moon's rate round Earth), and a lunar orbit
 * keeps its place among the stars, so each lap of a stay at the Moon is
 * drawn a little turned from the last: by the end of Apollo 11's stay its
 * orbit is drawn turned about 33 degrees about the Moon's axis from where it
 * was on arrival, and Apollo 15's and 17's about 80. The way in arrived at
 * the stay's first lap and the way out leaves from its last, while up close
 * only the lap through the craft is drawn (see path-fade.ts). So the way in
 * and the way out each ended on a lap that is not drawn, and hung in space.
 *
 * So each leg is drawn turned near the Moon (legTurn): the way in by the turn
 * of the frame since it met the orbit, the way out by the turn still to come
 * before it leaves it, so each meets the orbit where the lap drawn now runs.
 * The turn is whole where the leg meets the orbit and eases out along the leg
 * as it gets farther from the Moon (legWeight), so far out the leg is drawn
 * where it was flown, and the craft, never on a turned part, is drawn where it
 * is. Which samples are laps and which are legs: lapsAndLegs.
 *
 * A leg comes down to the orbit, and leaves it, at a shallow slant: for its
 * last ten degrees or so round the Moon it runs a few pixels beside the lap,
 * where its shape and the lap's differ a little. Up close, where that met the
 * lap near the craft, it was a second line running beside the craft, as the
 * old laps were. So a leg the craft is not on fades out over that stretch
 * (legMerge, legMergeShown) and is seen to branch off the lap, not to run
 * beside it.
 *
 * A parking orbit round Earth that a flight leaves for the Moon has the same
 * rule for its laps (see stayOrbits): they end where the burn that leaves the
 * orbit starts, and the path from there, the burn and the rise out past
 * ORBIT_STAY_RADII (path-fade.ts), is the way out, drawn as the rest of the
 * path is, dim while still to come. Counted in the stay, that stretch was
 * faded with its laps, more than half a lap ahead until the craft came round
 * to it, and the line still to come began in empty space, 1.6 Earth radii out
 * (the owner: "the path that seems disconnected to the other paths"). The
 * way out is drawn where it was flown, not turned: the parking orbit's laps
 * lie on one ring (the frame turns with the Moon, under a degree in a lap of
 * Earth), so where the way out leaves its last lap lies within a few
 * hundredths of Earth's radius of each lap before it, a pixel or a few in the
 * Earth view. Up close the lap drawn now reaches more than a lap round once
 * the craft is a lap in, and the stay's first lap is held whole before that,
 * as at the Moon, so the way out always leaves from a line drawn. The way in
 * is the climb from the pad, drawn as before.
 *
 * On the sea it is the other way round. A capsule down on the sea floats there
 * for hours, carried round by Earth's turning, while the scene's frame does
 * not turn with Earth: drawn as flown, its path ran on from where the entry
 * ended across the sea to the capsule, a line it never flew, and growing.
 * So the line ends where the capsule came down (the time on the sea is not
 * drawn), and the end of its way down, the entry, is turned with Earth since
 * then (earthTurn), whole along the entry and easing out over the path
 * before it (splashWeights): the line ends at the capsule.
 */

import { Euler, Matrix4, Quaternion } from 'three';
import { EARTH_AXIAL_TILT_RAD } from '../content/physical-constants';
import { MOON_RATE } from '../sim/frames';
import type { BodyId } from '../sim/types';
import { smoothstepBetween } from '../sim/vec';

/**
 * Over how many of the body's radii (readable) beyond where a leg meets the
 * orbit its turn eases out, to none: on Apollo 11 about the last hour and a
 * half before the burn into orbit.
 */
export const LEG_TURN_SPAN_RADII = 1.5;

/**
 * A leg fades in from nothing to whole as it rises from where it meets the
 * orbit between these many of the body's radii (readable) above it: on
 * Apollo 11 over about 10 to 20 degrees round the Moon.
 */
export const LEG_MERGE_RADII = [0.02, 0.12] as const;

/**
 * The way in fades where it meets the orbit as the craft goes the first this
 * much of a lap round from it, and the way out comes back whole as the craft
 * comes the last this much of a lap to it: the leg the craft is on, or has
 * just left, is drawn whole.
 */
export const LEG_MERGE_SHOWN_REVOLUTIONS = 0.25;

/**
 * Over this much mission time before a capsule's entry its way down eases
 * out of Earth's turn (see splashWeights): whole along the entry, none this
 * long before it.
 */
export const SPLASH_EASE_SECONDS = 1200;

/** Most legs one line turns (path-lines.ts has a slot for each). */
export const MAX_LEGS = 4;

/** A way in to a stay in orbit (`in`) or out of it (`out`). */
export interface OrbitLeg {
  readonly side: 'in' | 'out';
  /** The stay it leads to or from (an index into the stays). */
  readonly stay: number;
  /** Mission time where it meets the stay's laps: their start (in) or their end (out). */
  readonly meets: number;
  /** How long the stay's laps last, from their start to their end, in seconds. */
  readonly length: number;
}

/**
 * The angle a leg is turned by with the clock at `t`, in radians about +Y
 * (as rotateY in src/sim/vec.ts turns): the frame's turn from where the leg
 * meets the orbit to now, held to the stay. The way in takes none before
 * the stay begins and the stay's whole turn after it ends; the way out the
 * stay's whole turn back before it begins and none once it leaves. So the
 * leg the craft is on is never turned.
 */
export function legTurn(leg: OrbitLeg, t: number): number {
  const since = t - leg.meets;
  const held =
    leg.side === 'in'
      ? Math.min(Math.max(since, 0), leg.length)
      : Math.min(Math.max(since, -leg.length), 0);
  return -MOON_RATE * held;
}

/** How much of its leg's turn a sample takes, `beyond` the body's radii farther out than where the leg meets the orbit: all of it there, easing out to none LEG_TURN_SPAN_RADII on. */
export function legWeight(beyond: number): number {
  return 1 - smoothstepBetween(0, LEG_TURN_SPAN_RADII, beyond);
}

/** How much of a leg shows `beyond` the body's radii above where it meets the orbit, where it merges (see LEG_MERGE_RADII). */
export function legMerge(beyond: number): number {
  return smoothstepBetween(LEG_MERGE_RADII[0], LEG_MERGE_RADII[1], beyond);
}

/**
 * How far a leg's merge (see legMerge) is in, 0 to 1, with the craft at
 * `revolutions` and the laps it meets from `first` to `last` revolutions:
 * the way in by how far round the craft has gone from where the leg met it,
 * the way out by how far it still has to go to where it leaves (see
 * LEG_MERGE_SHOWN_REVOLUTIONS).
 */
export function legMergeShown(
  side: OrbitLeg['side'],
  revolutions: number,
  first: number,
  last: number,
): number {
  const room = side === 'in' ? revolutions - first : last - revolutions;
  return smoothstepBetween(0, LEG_MERGE_SHOWN_REVOLUTIONS, room);
}

/**
 * Where a stay in orbit has its laps, by mission time: from the start of its
 * first orbit to the end of its last (on Apollo the burn into lunar orbit
 * ends at the first, and the burn for home starts at the end of the last),
 * and whether a leg comes in to it (`arrives`) and goes out of it (`leaves`).
 */
export interface StayOrbit {
  readonly from: number;
  readonly to: number;
  readonly arrives: boolean;
  readonly leaves: boolean;
  /**
   * Whether its legs are drawn turned to meet the lap drawn now (round the
   * Moon, unless false) or where they were flown (round Earth, where a
   * parking orbit's laps lie on one ring). Either way its laps end where a
   * leg meets them, and the lap a leg may meet anywhere round is held whole.
   */
  readonly turned?: boolean;
}

/** An orbit phase of a flight: the body it goes round, and its start and end in mission seconds. */
export interface OrbitSpan {
  readonly body: BodyId;
  readonly start: number;
  readonly end: number;
}

/**
 * Where each stay in orbit has its laps (see StayOrbit), or null for a stay
 * drawn as one stretch: `times` are the samples' mission times, `stays` the
 * stays as orbitStays gives them, `bodies` the body each goes round,
 * `orbits` the flight's orbit phases, and `transferAt` whether the path is
 * on a coast between Earth and the Moon at a mission time.
 *
 * A stay has its laps from the first of its orbit phases to the last, with a
 * way in where a coast brings the path to it and a way out where a coast
 * takes it away. Round the Moon its legs are turned to meet the lap drawn
 * now. Round Earth only a stay the path leaves for the Moon (the parking
 * orbit of every flight to the Moon) has its laps so: its way out, from the
 * burn that leaves the orbit, is drawn where it was flown (see the head of
 * this file), and its way in is the climb from the pad, drawn as before.
 * Every other stay round Earth (a flight that never leaves Earth orbit) is
 * drawn as one stretch, as before.
 */
export function stayOrbits(
  times: ArrayLike<number>,
  stays: ReadonlyArray<readonly [number, number]>,
  bodies: ReadonlyArray<BodyId>,
  orbits: ReadonlyArray<OrbitSpan>,
  transferAt: (t: number) => boolean,
): Array<StayOrbit | null> {
  return stays.map(([first, last], k) => {
    const body = bodies[k];
    const start = times[first] as number;
    const end = times[last] as number;
    const inStay = orbits.filter(
      (orbit) => orbit.body === body && orbit.start >= start && orbit.end <= end,
    );
    if (inStay.length === 0) return null;
    const from = Math.min(...inStay.map((orbit) => orbit.start));
    const to = Math.max(...inStay.map((orbit) => orbit.end));
    if (body === 'moon') return { from, to, arrives: transferAt(start), leaves: transferAt(end) };
    return transferAt(end) ? { from, to, arrives: false, leaves: true, turned: false } : null;
  });
}

/** Which samples of a path are a stay's laps and which its legs (see lapsAndLegs). */
export interface LapsAndLegs {
  /**
   * Each stay's samples drawn lap by lap, [first, last] as a stay's (see
   * orbitStays in path-fade.ts): from where the way in meets it, up to the
   * sample before the one where the way out leaves it. A stay with no legs
   * keeps its own range.
   */
  readonly laps: Array<readonly [number, number]>;
  /**
   * Whether each stay's first lap and last lap are drawn whole while the
   * craft is in or before the first, or in or after the last: a leg meets
   * the orbit anywhere round it, so the way out, turned back to the first
   * lap, and the way in, turned on to the last, need all of it (see the
   * line's shader in path-lines.ts). Round Earth the way out, not turned,
   * leaves where each lap runs, and the first lap is the one the fade cuts
   * short there.
   */
  readonly holds: Array<readonly [boolean, boolean]>;
  /** The legs drawn turned (none for a stay whose legs are drawn where flown, see StayOrbit). */
  readonly legs: OrbitLeg[];
  /** For each sample, the leg it is on (an index into `legs`), or -1. A segment turns with the leg its first sample is on. */
  readonly legOf: Float32Array;
  /** For each sample, how much of its leg's turn it takes, 0 to 1 (1 where the leg meets the orbit). */
  readonly weights: Float32Array;
  /** For each sample, how much of its leg shows where the leg merges into the orbit, 0 to 1 (see legMerge; 1 off a leg). */
  readonly merges: Float32Array;
}

/**
 * Split a path's stays into laps and legs. `times` are the samples' mission
 * times, `stays` the stays as orbitStays gives them, `orbits` for each stay
 * where its laps are (null for a stay drawn as before, with no legs), and
 * `distances` each sample's distance from the stay's body's center, in its
 * radii (readable), which the turn eases out by.
 *
 * The way in is the path before the stay's laps, back to the stay before
 * (the stretch of the stay before its laps, as the craft comes down to the
 * orbit and fires into it, is part of it); the way out the path after them.
 * Each is turned only where its weight is above none: near the body. A stay
 * whose legs are drawn where flown (`turned` false) has its laps and holds
 * so, and no legs.
 */
export function lapsAndLegs(
  times: ArrayLike<number>,
  stays: ReadonlyArray<readonly [number, number]>,
  orbits: ReadonlyArray<StayOrbit | null>,
  distances: ArrayLike<number>,
): LapsAndLegs {
  const n = times.length;
  const legOf = new Float32Array(n).fill(-1);
  const weights = new Float32Array(n);
  const merges = new Float32Array(n).fill(1);
  const laps: Array<readonly [number, number]> = [];
  const holds: Array<readonly [boolean, boolean]> = [];
  const legs: OrbitLeg[] = [];
  stays.forEach(([first, last], k) => {
    const orbit = orbits[k];
    let start = first;
    let end = last + 1;
    if (orbit) {
      if (orbit.arrives) start = firstAtOrAfter(times, orbit.from, first, last);
      if (orbit.leaves) end = lastAtOrBefore(times, orbit.to, first, last);
    }
    const lapsOf = orbit && end - start >= 2;
    if (!orbit || !lapsOf) {
      laps.push([first, last]);
      holds.push([false, false]);
      return;
    }
    laps.push([start, orbit.leaves ? end - 1 : last]);
    holds.push([orbit.leaves, orbit.arrives]);
    // A leg drawn where it was flown is drawn as the rest of the path is.
    if (orbit.turned === false) return;
    // From where the way in meets the laps to where the way out leaves them.
    const length = (times[orbit.leaves ? end : last] as number) - (times[start] as number);
    if (orbit.arrives && legs.length < MAX_LEGS) {
      const leg = legs.length;
      legs.push({ side: 'in', stay: k, meets: times[start] as number, length });
      const lower = k > 0 ? ((stays[k - 1] as readonly [number, number])[1] as number) + 1 : 0;
      ease(start, -1, lower, leg);
    }
    if (orbit.leaves && legs.length < MAX_LEGS) {
      const leg = legs.length;
      legs.push({ side: 'out', stay: k, meets: times[end] as number, length });
      const upper =
        k + 1 < stays.length ? (stays[k + 1] as readonly [number, number])[0] - 1 : n - 1;
      ease(end, 1, upper, leg);
    }
  });
  return { laps, holds, legs, legOf, weights, merges };

  /**
   * Weigh a leg from where it meets the orbit (`at`, weight 1) outward in
   * `step` (-1 back along the path, 1 on), no farther than `bound`, until
   * its weight is none. A segment turns with the leg of its first sample:
   * going back, the sample where the weight reaches none starts the leg's
   * first turned segment; going on, the one where it does ends its last.
   */
  function ease(at: number, step: -1 | 1, bound: number, leg: number): void {
    const meet = distances[at] as number;
    let farthest = meet;
    // Where it meets the orbit: none shows. The lap starting or ending there reads this too, but
    // only a leg's segments take their turn and their merge.
    weights[at] = 1;
    merges[at] = 0;
    if (step > 0) legOf[at] = leg;
    for (let i = at + step; step < 0 ? i >= bound : i <= bound; i += step) {
      farthest = Math.max(farthest, distances[i] as number);
      const weight = legWeight(farthest - meet);
      weights[i] = weight;
      merges[i] = legMerge(farthest - meet);
      if (step < 0 || weight > 0) legOf[i] = leg;
      if (weight <= 0) break;
    }
  }
}

/** The first sample from `from` to `to` at or after mission time t (`to` + 1 for none). */
function firstAtOrAfter(times: ArrayLike<number>, t: number, from: number, to: number): number {
  for (let i = from; i <= to; i += 1) if ((times[i] as number) >= t) return i;
  return to + 1;
}

/** The last sample from `from` to `to` at or before mission time t (`from` - 1 for none). */
function lastAtOrBefore(times: ArrayLike<number>, t: number, from: number, to: number): number {
  for (let i = to; i >= from; i -= 1) if ((times[i] as number) <= t) return i;
  return from - 1;
}

/** The vertical, ecliptic north: the axis the scene's frame turns about, with the Moon. */
export const VERTICAL: readonly [number, number, number] = [0, 1, 0];

/**
 * A place turned about the unit `axis` through `center` by `angle` radians,
 * as the line's vertex shader turns (about the vertical, as rotateY in
 * src/sim/vec.ts turns): where an event marker on a leg is drawn, turned with
 * the line (see legTurn and earthTurn).
 */
export function turnedPlace(
  place: ArrayLike<number>,
  center: ArrayLike<number>,
  angle: number,
  out: number[],
  axis: ArrayLike<number> = VERTICAL,
): number[] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const [kx, ky, kz] = [axis[0] as number, axis[1] as number, axis[2] as number];
  const x = (place[0] as number) - (center[0] as number);
  const y = (place[1] as number) - (center[1] as number);
  const z = (place[2] as number) - (center[2] as number);
  // Rodrigues: d cos + (k x d) sin + k (k . d)(1 - cos).
  const along = (kx * x + ky * y + kz * z) * (1 - c);
  out[0] = (center[0] as number) + x * c + (ky * z - kz * y) * s + kx * along;
  out[1] = (center[1] as number) + y * c + (kz * x - kx * z) * s + ky * along;
  out[2] = (center[2] as number) + z * c + (kx * y - ky * x) * s + kz * along;
  return out;
}

/** How Earth is turned at a mission time: its tilted axis's turn and its spin, as the globe takes them (see FlightPath). */
export interface EarthAngles {
  axisAngle(t: number): number;
  spinAngle(t: number): number;
}

const earthAt = new Matrix4();
const earthThen = new Matrix4();
const spun = new Matrix4();
const tilt = new Euler();
const turn = new Quaternion();

/**
 * Earth's turn, in the scene's frame, from mission time `from` to `to`: the
 * angle in radians, about the unit axis written to `axis`, that carries a
 * place on Earth's surface from where it was at `from` to where it is at
 * `to`. Earth's globe is turned by Euler(-tilt, axisAngle, 0, 'YXZ') and
 * then spun about its own axis (src/sim/frames.ts), so this is that turn at
 * `to` undoing that at `from`.
 */
export function earthTurn(earth: EarthAngles, from: number, to: number, axis: number[]): number {
  const at = (t: number, out: Matrix4): Matrix4 =>
    out
      .makeRotationFromEuler(tilt.set(-EARTH_AXIAL_TILT_RAD, earth.axisAngle(t), 0, 'YXZ'))
      .multiply(spun.makeRotationY(earth.spinAngle(t)));
  at(to, earthAt).multiply(at(from, earthThen).invert());
  turn.setFromRotationMatrix(earthAt);
  if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
  const half = Math.sqrt(turn.x * turn.x + turn.y * turn.y + turn.z * turn.z);
  if (half < 1e-12) {
    [axis[0], axis[1], axis[2]] = VERTICAL;
    return 0;
  }
  axis[0] = turn.x / half;
  axis[1] = turn.y / half;
  axis[2] = turn.z / half;
  return 2 * Math.atan2(half, turn.w);
}

/**
 * How much of Earth's turn since splashdown each sample of a capsule's way
 * down takes (see earthTurn): all of it from the entry's start (`entry`) to
 * splashdown (`splash`), easing out to none SPLASH_EASE_SECONDS before the
 * entry, and none before that or on the sea after. Writes into `weights`, and
 * `leg` into `legOf` for each sample a turned segment starts at; returns the
 * sample at splashdown, where the line ends (-1 for none).
 */
export function splashWeights(
  times: ArrayLike<number>,
  entry: number,
  splash: number,
  leg: number,
  legOf: Float32Array,
  weights: Float32Array,
): number {
  let end = -1;
  for (let i = times.length - 1; i >= 0; i -= 1)
    if ((times[i] as number) <= splash) {
      end = i;
      break;
    }
  if (end < 0) return -1;
  for (let i = end; i >= 0; i -= 1) {
    const weight = smoothstepBetween(entry - SPLASH_EASE_SECONDS, entry, times[i] as number);
    weights[i] = weight;
    if (i < end) legOf[i] = leg;
    if (weight <= 0) break;
  }
  return end;
}

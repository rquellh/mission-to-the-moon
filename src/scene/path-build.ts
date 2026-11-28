/**
 * Working out how each ship's path is drawn, once, as the stage builds a
 * mission: its stays' laps and the legs to and from them (and which of those
 * are drawn turned), where it comes back near a body it left, the
 * revolutions it flies round the nearer body, and a capsule's splashdown.
 * Pure helpers of the flight path; the stage (stage.ts) draws what they give.
 */
import { Vector3 } from 'three';
import { EARTH_RADIUS, MOON_RADIUS } from '../content/physical-constants.ts';
import { elapsedToSeconds } from '../content/types.ts';
import type { BodyId, FlightPath, Phase, ShipTrack } from '../sim/index.ts';
import { lapsRound, type LapCount } from './fast-forward.ts';
import {
  lowOver,
  orbitStays,
  returnFade,
  returnStarts,
  returnZone,
  sampleIndexAt,
  valueAtIndex,
} from './path-fade.ts';
import {
  earthTurn,
  lapsAndLegs,
  legTurn,
  MAX_LEGS,
  splashWeights,
  stayOrbits,
  VERTICAL,
  type EarthAngles,
  type LapsAndLegs,
} from './path-legs.ts';
import type { PathFade, PathLeg, PathLegs, PathReturns } from './path-lines.ts';

/**
 * Back near a body it left earlier, what a craft drew near it before goes
 * from the picture within RETURN_GONE_RADII[0] of the body's radii of its
 * center and shows whole beyond RETURN_GONE_RADII[1] (see returnStarts in
 * path-fade.ts), so the way out does not cross the way in up close, and no
 * line stops with a hard end. Not in the journey view, whose whole-flight
 * figure keeps every line; the change between views takes RETURN_VIEW_SECONDS
 * (see stage.ts).
 */
const RETURN_GONE_RADII = [3, 8] as const;

/** When a phase starts, in mission clock seconds. */
export const phaseStart = (phase: Phase): number => elapsedToSeconds(phase.start.value);
/** When a phase ends, in mission clock seconds. */
export const phaseEnd = (phase: Phase): number => elapsedToSeconds(phase.end.value);

/** The Moon's center at scale mix `mix`, as a new vector. */
function moonAt(path: FlightPath, mix: number): Vector3 {
  const at = [0, 0, 0];
  path.moonPosition(mix, at);
  return new Vector3().fromArray(at);
}

/** A capsule's splashdown: when its entry began, and when it came down on the sea (see splashOf). */
export interface Splash {
  readonly entry: number;
  readonly time: number;
}

/**
 * Where a ship's path ends on the sea after its entry, as every Gemini's and
 * Apollo 8's and 10's does (the other Apollo paths end at the splashdown):
 * the capsule floats there, turning with Earth, until the path ends. Not a
 * launch pad: a path begins with its liftoff.
 */
export function splashOf(track: ShipTrack): Splash | null {
  const last = track.phases[track.phases.length - 1];
  const before = track.phases[track.phases.length - 2];
  if (last?.kind !== 'surface' || last.body !== 'earth' || !before) return null;
  if (before.kind !== 'entry' && !(before.kind === 'descent' && before.body === 'earth'))
    return null;
  return { entry: phaseStart(before), time: phaseStart(last) };
}

/**
 * Which samples of a ship's path are its stays' laps and which the legs
 * to and from them (see stayOrbits and lapsAndLegs in path-legs.ts). A
 * stay at the Moon has its laps from the start of its first orbit there to
 * the end of its last (on Apollo, the burn into orbit ends at the first and
 * the burn for home starts at the end of the last), with a leg in where the
 * path comes to it from Earth and a leg out where it leaves for home, both
 * turned near the Moon. A lander's stay begins and ends on its mother
 * ship's orbit (undocking, docking): it has no legs. A parking orbit round
 * Earth left for the Moon has its laps up to the burn that leaves it, and
 * the way out from there drawn where it was flown; its way in is the climb
 * from the pad. Other stays round Earth are drawn as one stretch.
 */
export function legsOf(
  path: FlightPath,
  track: ShipTrack,
  polyline: {
    readonly times: Float64Array;
    readonly truePositions: Float32Array;
    readonly readablePositions: Float32Array;
  },
  runs: ReadonlyArray<readonly [number, number]>,
  bodies: ReadonlyArray<BodyId>,
): LapsAndLegs {
  const times = polyline.times;
  const n = times.length;
  const moonReadable = moonAt(path, 0);
  const p = new Vector3();
  const distances = new Float32Array(n);
  for (let i = 0; i < n; i += 1)
    distances[i] =
      p.fromArray(polyline.readablePositions, 3 * i).distanceTo(moonReadable) / MOON_RADIUS;
  const orbits = track.phases.flatMap((phase) =>
    phase.kind === 'orbit'
      ? [{ body: phase.body, start: phaseStart(phase), end: phaseEnd(phase) }]
      : [],
  );
  const transferAt = (t: number): boolean => path.phaseAt(track.id, t)?.kind === 'transfer';
  return lapsAndLegs(times, runs, stayOrbits(times, runs, bodies, orbits, transferAt), distances);
}

/**
 * A ship's legs drawn turned (see path-legs.ts): those to and from its
 * stays at the Moon (`split`, turned about the vertical through the Moon's
 * center), and, for a capsule that comes down on the sea (`splash`), its
 * way down, turned with Earth (as `earthAngles` has it) since splashdown
 * about Earth's center.
 */
export function turnsOf(
  path: FlightPath,
  earthAngles: EarthAngles,
  split: LapsAndLegs,
  times: Float64Array,
  splash: Splash | null,
): PathLegs {
  const moon = { readable: moonAt(path, 0), true: moonAt(path, 1) };
  const legs: PathLeg[] = split.legs.map((leg) => ({
    center: moon,
    turnAt: (t, axis) => {
      [axis[0], axis[1], axis[2]] = VERTICAL;
      return legTurn(leg, t);
    },
    orbit: { side: leg.side, stay: leg.stay },
  }));
  const turns = { legs, legOf: split.legOf, weights: split.weights, merges: split.merges };
  if (!splash || legs.length >= MAX_LEGS) return turns;
  const down = splashWeights(
    times,
    splash.entry,
    splash.time,
    legs.length,
    split.legOf,
    split.weights,
  );
  if (down < 0) return turns;
  legs.push({
    center: { readable: new Vector3(), true: new Vector3() },
    turnAt: (t, axis) => earthTurn(earthAngles, splash.time, Math.max(t, splash.time), axis),
  });
  return turns;
}

/**
 * How an event marker at mission time t on a ship's path turns with its
 * line (see turnMarkers in stage.ts), or null when it does not: on a turned
 * leg, with that leg, by its share; on the sea after splashdown, with Earth
 * (as `earthAngles` has it) since t, so it rides with the capsule.
 */
export function markerTurn(
  earthAngles: EarthAngles,
  of: { turns: PathLegs; splash: Splash | null } | undefined,
  times: Float64Array | null,
  t: number,
): { leg: PathLeg; weight: number } | null {
  if (!of || !times) return null;
  const { turns, splash } = of;
  if (splash && t > splash.time) {
    const center = { readable: new Vector3(), true: new Vector3() };
    const turnAt = (now: number, axis: number[]): number =>
      earthTurn(earthAngles, t, Math.max(now, splash.time), axis);
    return { leg: { center, turnAt }, weight: 1 };
  }
  const index = sampleIndexAt(times, t);
  const i = Math.max(0, Math.floor(index));
  // On a leg's segment; or where the way in meets the laps, the end of the leg's last segment.
  const onSegment = turns.legOf[i] ?? -1;
  const onLeg = onSegment >= 0 ? onSegment : index === i && i > 0 ? (turns.legOf[i - 1] ?? -1) : -1;
  const leg = turns.legs[onLeg];
  const weight = valueAtIndex(turns.weights, index);
  return leg && weight > 0 ? { leg, weight } : null;
}

/** Where a path comes back near a body it left earlier, and what fades then (see PathReturns); null when it never does. */
export function returnsOf(
  path: FlightPath,
  polyline: {
    readonly times: Float64Array;
    readonly truePositions: Float32Array;
  },
): PathReturns | null {
  const n = polyline.times.length;
  const moonTrue = moonAt(path, 1);
  const moonReadable = moonAt(path, 0);
  const bodies = new Uint8Array(n);
  const fades = new Float32Array(n);
  const p = new Vector3();
  for (let i = 0; i < n; i += 1) {
    p.fromArray(polyline.truePositions, 3 * i);
    const moon = p.distanceTo(moonTrue) / MOON_RADIUS;
    const zone = returnZone(moon);
    bodies[i] = zone;
    fades[i] = returnFade(zone, moon);
  }
  const starts = returnStarts(bodies);
  if (!starts.some((start) => start >= 0)) return null;
  const earth = { readable: new Vector3(), true: new Vector3(), radius: EARTH_RADIUS };
  const moon = { readable: moonReadable, true: moonTrue, radius: MOON_RADIUS };
  return { starts, bodies, fades, centers: [earth, earth, moon], fade: RETURN_GONE_RADII };
}

/**
 * Revolutions flown around the nearer body at each sample of a path (the
 * angle swept about Earth's or the Moon's center, at true scale), which
 * body that is (see lapsRound), and the stretches of it that fade loop by
 * loop (see ORBIT_FADE): the whole path of a flight that stays in Earth
 * orbit (`orbitMission`); for a Moon flight, each stay in orbit, low over
 * Earth or the Moon (see orbitStays).
 */
export function revolutionsOf(
  path: FlightPath,
  orbitMission: boolean,
  polyline: {
    readonly times: Float64Array;
    readonly truePositions: Float32Array;
  },
): Pick<PathFade, 'revolutions' | 'runs'> & LapCount & { bodies: BodyId[] } {
  const n = polyline.times.length;
  const moon = [0, 0, 0];
  path.moonPosition(1, moon);
  const p2 = polyline.truePositions;
  const { revolutions, around } = lapsRound(p2, moon);
  if (n < 2) return { revolutions, around, runs: [], bodies: [] };
  if (orbitMission) return { revolutions, around, runs: [[0, n - 1]], bodies: ['earth'] };
  const over = lowOver(p2, moon);
  const runs = orbitStays(
    revolutions,
    over.map((body) => body !== null),
  );
  // Each stay's body, by its first sample.
  const bodies = runs.map(([first]): BodyId => (over[first] === 'moon' ? 'moon' : 'earth'));
  return { revolutions, around, runs, bodies };
}

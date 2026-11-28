/**
 * The way out of Earth orbit on every flight to the Moon, as the scene draws
 * the crew's craft's line (see stayOrbits in path-legs.ts): from orbit
 * insertion to the burn for the Moon, the path from where that burn starts
 * out past 1.6 Earth radii is among what the line draws (segmentsDrawn), as
 * the rest of the path still to come is, and where it leaves the parking
 * orbit a lap is drawn for it to meet, at the readable scale and at true
 * scale, up close and in the journey view. The line is built as
 * Stage.buildMission builds it: lapsRound, lowOver, orbitStays, stayOrbits,
 * lapsAndLegs, ORBIT_FADE and JOURNEY_ORBIT_FADE. How strongly a lap is
 * drawn is worked out as the line's fragment shader works it (path-lines.ts;
 * the tripwire test in path-lines.test.ts pins those statements). Flights
 * that never leave Earth orbit are drawn as before.
 *
 * Run: npx vitest run src/scene/earth-departure.test.ts
 */
import { describe, expect, it } from 'vitest';
import { loadBundle } from '../content/missions/index.ts';
import { EARTH_RADIUS } from '../content/physical-constants.ts';
import { elapsedToSeconds } from '../content/types.ts';
import { buildFlightPath } from '../sim/index.ts';
import type { BodyId, ShipTrack } from '../sim/types.ts';
import { lapsRound } from './fast-forward.ts';
import {
  HIDDEN_ALPHA,
  JOURNEY_ORBIT_FADE,
  lowOver,
  ORBIT_FADE,
  ORBIT_STAY_RADII,
  orbitStays,
  sampleIndexAt,
  segmentsDrawn,
  stayAt,
  valueAtIndex,
  WHOLE_EDGE_REVOLUTIONS,
} from './path-fade.ts';
import { lapsAndLegs, stayOrbits, type LapsAndLegs, type OrbitSpan } from './path-legs.ts';

const TO_THE_MOON = [
  'apollo-8',
  'apollo-10',
  'apollo-11',
  'apollo-12',
  'apollo-13',
  'apollo-14',
  'apollo-15',
  'apollo-16',
  'apollo-17',
];
const IN_EARTH_ORBIT = [
  'gemini-3',
  'gemini-4',
  'gemini-5',
  'gemini-6a',
  'gemini-7',
  'gemini-8',
  'gemini-9a',
  'gemini-10',
  'gemini-11',
  'gemini-12',
  'apollo-7',
  'apollo-9',
];

/** How far apart, in Earth radii, the way out's first place and the lap it meets may be: a pixel or a few in the Earth view. */
const MEETS_RADII = 0.025;
/** The least share of its own strength the lap the way out meets is drawn with (see strength). */
const MEETS_STRENGTH = 0.45;
/** From orbit insertion to the burn for the Moon, a moment this often (mission seconds). */
const STEP_SECONDS = 120;

/** A flight's crew craft's line, as the scene builds it. */
interface Line {
  ship: ShipTrack;
  times: Float64Array;
  readable: Float32Array;
  real: Float32Array;
  revolutions: Float64Array;
  stays: Array<readonly [number, number]>;
  bodies: BodyId[];
  orbits: OrbitSpan[];
  transferAt: (t: number) => boolean;
  split: LapsAndLegs;
  /** Stretches of fractional sample index another ship's line draws. */
  hidden: Array<{ x: number; y: number }>;
}

async function lineOf(id: string, inEarthOrbit = false): Promise<Line> {
  const bundle = await loadBundle(id);
  const path = buildFlightPath(bundle.flight);
  const ship = path.ships.find((track) => track.role === 'main') ?? (path.ships[0] as ShipTrack);
  const polyline = path.polyline(ship.id);
  if (!polyline) throw new Error(`${id} has no path for ${ship.id}`);
  const { times, readablePositions: readable, truePositions: real } = polyline;
  const moon = [0, 0, 0];
  path.moonPosition(1, moon);
  const { revolutions } = lapsRound(real, moon);
  const over = lowOver(real, moon);
  // A flight that stays in Earth orbit is one stay from end to end (see revolutionsOf in stage.ts).
  const stays = inEarthOrbit
    ? [[0, times.length - 1] as const]
    : orbitStays(
        revolutions,
        over.map((body) => body !== null),
      );
  const bodies = stays.map(([first]): BodyId => (over[first] === 'moon' ? 'moon' : 'earth'));
  const orbits = ship.phases.flatMap((phase) =>
    phase.kind === 'orbit'
      ? [
          {
            body: phase.body,
            start: elapsedToSeconds(phase.start.value),
            end: elapsedToSeconds(phase.end.value),
          },
        ]
      : [],
  );
  const transferAt = (t: number) => path.phaseAt(ship.id, t)?.kind === 'transfer';
  // The distances only weigh the turned legs at the Moon; none at Earth reads them.
  const distances = new Float32Array(times.length).fill(100);
  const split = lapsAndLegs(
    times,
    stays,
    stayOrbits(times, stays, bodies, orbits, transferAt),
    distances,
  );
  const hidden = ship.phases
    .filter((phase) => phase.kind === 'docked')
    .map((phase) => ({
      x: sampleIndexAt(times, elapsedToSeconds(phase.start.value)),
      y: sampleIndexAt(times, elapsedToSeconds(phase.end.value)),
    }));
  return {
    ship,
    times,
    readable,
    real,
    revolutions,
    stays,
    bodies,
    orbits,
    transferAt,
    split,
    hidden,
  };
}

function smoothstep(from: number, to: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/**
 * The share of its own strength (flown, or still to come) the line's shader
 * draws a stay's lap with `rev` revolutions along it, with the craft at
 * `now`, for a stay from `bounds` revolutions that holds its first and last
 * laps as `hold` says: up close (whole 0) or in the journey view (whole 1).
 * As `loops`, `wholeLoops` and `held` in the shader in path-lines.ts.
 */
function strength(
  rev: number,
  now: number,
  bounds: readonly [number, number],
  hold: readonly [boolean, boolean],
  whole: number,
): number {
  const { future, past, gone } = ORBIT_FADE;
  const clamped = Math.min(Math.max(now, bounds[0]), bounds[1]);
  const ahead = rev - clamped;
  const behind = past[2] < HIDDEN_ALPHA ? Math.min(past[1], gone[1]) : gone[1];
  const [first, last] = [hold[0] ? 1 : 0, hold[1] ? 1 : 0];
  const held =
    ahead > 0
      ? Math.max(0, ahead - first * Math.max(0, bounds[0] + 1 - clamped - future[1]))
      : Math.min(0, ahead + last * Math.max(0, clamped + 1 - bounds[1] - behind));
  const upClose =
    held > 0
      ? 1 - smoothstep(future[0], future[1], held)
      : (1 + (past[2] - 1) * smoothstep(past[0], past[1], -held)) *
        (1 - smoothstep(gone[0], gone[1], -held));
  const { laps, future: wholeFuture } = JOURNEY_ORBIT_FADE;
  const journey =
    held > 0
      ? 1 - smoothstep(wholeFuture[0], wholeFuture[1], held)
      : rev - bounds[0] < 1 - last
        ? 1
        : 1 - smoothstep(laps, laps + WHOLE_EDGE_REVOLUTIONS, -held);
  return upClose + (journey - upClose) * whole;
}

/** How far place `q` is from segment i to i + 1 of `places` (x, y, z each), and how far along it the nearest point lies, 0 to 1. */
interface Nearest {
  distance: number;
  along: number;
}

function fromSegment(places: ArrayLike<number>, i: number, q: readonly number[]): Nearest {
  const a = [0, 1, 2].map((k) => places[3 * i + k] as number);
  const d = [0, 1, 2].map((k) => (places[3 * i + 3 + k] as number) - (a[k] as number));
  const length2 = d.reduce((sum, v) => sum + v * v, 0);
  const along =
    length2 > 0
      ? Math.min(
          1,
          Math.max(
            0,
            d.reduce((sum, v, k) => sum + v * ((q[k] as number) - (a[k] as number)), 0) / length2,
          ),
        )
      : 0;
  const distance = Math.hypot(
    ...[0, 1, 2].map((k) => (a[k] as number) + along * (d[k] as number) - (q[k] as number)),
  );
  return { distance, along };
}

/** The place of sample i of `places`. */
function placeOf(places: ArrayLike<number>, i: number): number[] {
  return [0, 1, 2].map((k) => places[3 * i + k] as number);
}

describe.each(TO_THE_MOON)('the way out of Earth orbit on %s', (id) => {
  const line = lineOf(id);

  it('ends the parking orbit’s laps where the burn for the Moon starts, and holds its first lap whole', async () => {
    const { times, stays, bodies, orbits, split } = await line;
    const parking = orbits.filter((orbit) => orbit.body === 'earth');
    const burn = Math.max(...parking.map((orbit) => orbit.end));
    const [first] = stays[0] as readonly [number, number];
    const [lapsFirst, lapsLast] = split.laps[0] as readonly [number, number];

    expect(bodies[0]).toBe('earth');
    // The climb from the pad stays in the laps, as it was; the laps' last segment ends at the burn.
    expect(lapsFirst).toBe(first);
    expect(times[lapsLast + 1]).toBeLessThanOrEqual(burn);
    expect(times[lapsLast + 2]).toBeGreaterThan(burn);
    expect(split.holds[0]).toEqual([true, false]);
  });

  it('draws the way out, and a lap where it leaves the orbit, from orbit insertion to the burn', async () => {
    const { times, readable, real, revolutions, stays, orbits, split, hidden } = await line;
    const parking = orbits.filter((orbit) => orbit.body === 'earth');
    const insertion = Math.min(...parking.map((orbit) => orbit.start));
    const burn = Math.max(...parking.map((orbit) => orbit.end));
    const [lapsFirst, lapsLast] = split.laps[0] as readonly [number, number];
    const bounds = [revolutions[lapsFirst], revolutions[lapsLast]] as [number, number];
    const hold = split.holds[0] as readonly [boolean, boolean];
    // The way out, from where it leaves the laps to the first sample past 1.6 Earth radii.
    const leaves = lapsLast + 1;
    const out = (stays[0] as readonly [number, number])[1] + 1;
    expect(Math.hypot(...placeOf(real, out))).toBeGreaterThan(EARTH_RADIUS * ORBIT_STAY_RADII);
    const moments = [];
    for (let t = insertion; t < burn; t += STEP_SECONDS) moments.push(t);
    moments.push(burn - 1);

    for (const t of moments) {
      const index = sampleIndexAt(times, t);
      const now = valueAtIndex(revolutions, index);
      for (const whole of [0, 0.5, 1]) {
        const drawn = segmentsDrawn({
          segments: times.length - 1,
          revolutions: Float32Array.from(revolutions),
          stays: split.laps,
          bounds: split.laps.map(([a, b]) => ({ x: revolutions[a] ?? 0, y: revolutions[b] ?? 0 })),
          holds: split.holds.map(([a, b]) => ({ x: a ? 1 : 0, y: b ? 1 : 0 })),
          revolutionsNow: now,
          stayNow: stayAt(stays, index),
          future: { x: ORBIT_FADE.future[0], y: ORBIT_FADE.future[1] },
          past: { x: ORBIT_FADE.past[0], y: ORBIT_FADE.past[1], z: ORBIT_FADE.past[2] },
          gone: { x: ORBIT_FADE.gone[0], y: ORBIT_FADE.gone[1] },
          lapShown: 1,
          whole,
          wholeFuture: { x: JOURNEY_ORBIT_FADE.future[0], y: JOURNEY_ORBIT_FADE.future[1] },
          wholeLaps: JOURNEY_ORBIT_FADE.laps,
          opacity: 1,
          hidden,
        });
        const isDrawn = (segment: number) =>
          drawn.some(([from, to]) => segment >= from && segment <= to);
        // The way out is drawn all the way, and outside the laps nothing fades it.
        for (let segment = leaves; segment <= out; segment += 1) {
          expect(isDrawn(segment), `${id} at ${t} s, segment ${segment}`).toBe(true);
        }
        expect(split.laps.some(([a, b]) => leaves >= a && leaves <= b)).toBe(false);
        if (whole === 0.5) continue;

        // Where it leaves the orbit, at either scale, a lap drawn now runs.
        for (const places of [readable, real]) {
          const meets = placeOf(places, leaves);
          let best = 0;
          for (let i = lapsFirst; i <= lapsLast; i += 1) {
            const { distance, along } = fromSegment(places, i, meets);
            if (distance > MEETS_RADII || !isDrawn(i)) continue;
            const rev =
              (revolutions[i] as number) * (1 - along) + (revolutions[i + 1] as number) * along;
            best = Math.max(best, strength(rev, now, bounds, hold, whole));
          }
          expect(best, `${id} at ${t} s, whole ${whole}`).toBeGreaterThanOrEqual(MEETS_STRENGTH);
        }
      }
    }
  });

  it('leaves the stays, and the Moon’s laps, holds, legs and turns, as they were', async () => {
    const { times, stays, bodies, orbits, transferAt, split } = await line;
    const distances = new Float32Array(times.length).fill(100);
    const orbitsNow = stayOrbits(times, stays, bodies, orbits, transferAt);

    const asBefore = lapsAndLegs(
      times,
      stays,
      orbitsNow.map((orbit, k) => (bodies[k] === 'earth' ? null : orbit)),
      distances,
    );

    expect(split.laps.slice(1)).toEqual(asBefore.laps.slice(1));
    expect(split.holds.slice(1)).toEqual(asBefore.holds.slice(1));
    expect(split.legs).toEqual(asBefore.legs);
    expect(split.legOf).toEqual(asBefore.legOf);
    expect(split.weights).toEqual(asBefore.weights);
    expect(split.merges).toEqual(asBefore.merges);
    // The parking orbit differs only where its laps end, and in holding its first lap.
    expect((split.laps[0] as readonly [number, number])[0]).toBe(
      (asBefore.laps[0] as readonly [number, number])[0],
    );
    expect(asBefore.laps[0]).toEqual(stays[0]);
  });
});

describe.each(IN_EARTH_ORBIT)('%s, which never leaves Earth orbit', (id) => {
  it('is drawn as one stay, as before', async () => {
    const { split, stays } = await lineOf(id, true);

    expect(split.laps).toEqual(stays);
    expect(split.holds).toEqual([[false, false]]);
    expect(split.legs).toEqual([]);
  });
});

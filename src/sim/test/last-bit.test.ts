/**
 * A flight's path must not hang on the last bit of Math's functions.
 * Engines differ there: Chrome rounds sin, cos, atan2, exp and the rest
 * correctly, Node (where these tests run) is one unit in the last place
 * off on some inputs, and Safari differs from both. A path that flips on
 * such a difference shows visitors a flight the tests never checked:
 * Gemini 3's fall from retrofire once began half way round Earth in Chrome
 * only, and the capsule swung round the planet in seconds.
 *
 * So each flight is built again with Math's functions nudged one unit in
 * the last place, up or down by a fixed pattern, as another engine might
 * round them, and must come out where it did.
 */
import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { elapsedToSeconds } from '../../content/types.ts';
import { buildFlightPath } from '../build.ts';
import type { FlightPath, FlightPlan } from '../types.ts';

const MISSIONS = new URL('../../content/missions/', import.meta.url);

/** The functions engines may round differently (Math.sqrt and arithmetic round the same everywhere). */
const NUDGED = [
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'atan2',
  'exp',
  'log',
  'cbrt',
] as const;
type Nudged = (typeof NUDGED)[number];

/**
 * How far a nudged path may move, in Earth radii: about 640 m. Rounding
 * moves most paths about 1e-12; Apollo 13's swing round the Moon, the most
 * sensitive, about 1e-5.
 */
const TOLERANCE = 1e-4;
const SAMPLES_PER_SHIP = 50;

const bits = new Float64Array(1);
const word = new BigInt64Array(bits.buffer);

/** The double one unit in the last place away from x, up or down. */
function neighbor(x: number, up: boolean): number {
  bits[0] = x;
  word[0] = word[0]! + (x > 0 === up ? 1n : -1n);
  return bits[0]!;
}

/** What another faithful engine could return: exact results (0, 1) kept, and sin and cos kept within 1. */
function nudge(y: number, up: boolean): number {
  if (!Number.isFinite(y) || y === 0 || Math.abs(y) === 1) return y;
  const z = neighbor(y, up);
  return Math.abs(y) <= 1 && Math.abs(z) > 1 ? y : z;
}

/** Runs `build` with each call of a NUDGED function rounded up or down, as `up` says for that call. */
function withNudgedMath<T>(up: (call: number) => boolean, build: () => T): T {
  const math: Record<Nudged, (...args: number[]) => number> = Math;
  const saved = NUDGED.map((name) => math[name]);
  let calls = 0;
  NUDGED.forEach((name, k) => {
    const exact = saved[k]!;
    math[name] = (...args) => nudge(exact(...args), up(calls++));
  });
  try {
    return build();
  } finally {
    NUDGED.forEach((name, k) => {
      math[name] = saved[k]!;
    });
  }
}

/** Up or down for each call, scattered by a seed: different engines are off in different places. */
function scattered(seed: number): (call: number) => boolean {
  return (call) => {
    let h = Math.imul(call + 1, 0x9e3779b1) ^ Math.imul(seed, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
    return ((h ^ (h >>> 16)) & 1) === 0;
  };
}

const PATTERNS: readonly (readonly [string, (call: number) => boolean])[] = [
  ['every result rounded up', () => true],
  ['every result rounded down', () => false],
  ...[1, 2, 3, 4].map(
    (seed) => [`results rounded up and down, pattern ${seed}`, scattered(seed)] as const,
  ),
];

interface Sample {
  ship: string;
  t: number;
  at: number[];
}

/** Where each ship is at evenly spaced moments of its flight. */
function samples(plan: FlightPlan, path: FlightPath): Sample[] {
  return plan.ships.flatMap((ship) => {
    const start = elapsedToSeconds(ship.phases[0].start.value);
    const end = elapsedToSeconds(ship.phases[ship.phases.length - 1]!.end.value);
    return Array.from({ length: SAMPLES_PER_SHIP }, (_, k) => {
      const t = start + ((end - start) * k) / (SAMPLES_PER_SHIP - 1);
      const at = [0, 0, 0];
      path.position(ship.id, t, 1, at);
      return { ship: ship.id, t, at };
    });
  });
}

/** The sample of `exact` that `nudged` moved farthest, and how far, in Earth radii. */
function farthest(exact: Sample[], nudged: Sample[]): Sample & { by: number } {
  let worst = { ...exact[0]!, by: 0 };
  exact.forEach((sample, k) => {
    const by = Math.hypot(...sample.at.map((x, j) => x - nudged[k]!.at[j]!));
    if (by > worst.by) worst = { ...sample, by };
  });
  return worst;
}

/** Each pattern that moves the flight farther than TOLERANCE: which ship, how far, and when. */
function movesBeyondTolerance(flight: FlightPlan): string[] {
  const exact = samples(flight, buildFlightPath(flight));
  return PATTERNS.flatMap(([pattern, up]) => {
    const move = farthest(
      exact,
      withNudgedMath(up, () => samples(flight, buildFlightPath(flight))),
    );
    return move.by < TOLERANCE
      ? []
      : [
          `${pattern}: ${move.ship} moves ${move.by.toExponential(2)} Earth radii at ${move.t.toFixed(0)} s`,
        ];
  });
}

const flights = readdirSync(MISSIONS, { withFileTypes: true })
  .filter(
    (entry) => entry.isDirectory() && existsSync(new URL(`${entry.name}/flight.ts`, MISSIONS)),
  )
  .map((entry) => entry.name)
  .sort();

describe('a flight path built where Math rounds its last bit differently', () => {
  it.each(flights)('%s comes out where it did', async (id) => {
    const { flight } = (await import(new URL(`${id}/flight.ts`, MISSIONS).href)) as {
      flight: FlightPlan;
    };

    expect(movesBeyondTolerance(flight)).toEqual([]);
  });
});

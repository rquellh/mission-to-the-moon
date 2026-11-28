/**
 * Fast forward's two rules: a craft is replaced by its ring when it laps
 * its body faster than once in 20 seconds, and drawn again below once in 24
 * (with nothing in between); and the ring is drawn only through a lap of
 * the path that closes on itself, with no chord where its ends meet. Then
 * its stand-in: its model glides round the ring at a calm pace of its own,
 * sitting on the ring as drawn, and hands back to its true place with a dip
 * that never shows it in two places. The paths here are drawn around a body
 * at the origin, in the plane y = 0, starting along +x. Last, which craft
 * are judged by their own laps, and on every flight that docks two craft,
 * that the docked pair goes round as one with one ring.
 */
import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { elapsedToSeconds, type Mission } from '../content/types.ts';
import type { VehicleChange } from '../content/vehicle-types.ts';
import { buildFlightPath } from '../sim/build.ts';
import {
  CALM_LAP_STORY_SECONDS,
  createStoryTime,
  EASE_GENTLE_PACE,
  PLAIN_ORBIT_SECONDS,
  storyKeyTimes,
  SWING_LAP_STORY_SECONDS,
  turnsOf,
  type StoryTime,
} from '../sim/story-time.ts';
import type { FlightPath, FlightPlan } from '../sim/types.ts';
import {
  AROUND_EARTH,
  AROUND_MOON,
  closedLapStart,
  FAST_FORWARD_GLIDE_EASE_SECONDS,
  FAST_FORWARD_GLIDE_LAP_SECONDS,
  FAST_FORWARD_HANDBACK_SECONDS,
  FAST_FORWARD_OFF_LAP_SECONDS,
  FAST_FORWARD_ON_LAP_SECONDS,
  glideRate,
  glideRevolutions,
  handBackEases,
  handBackOpacity,
  HANDBACK_SWITCH,
  heldLap,
  inFastForward,
  lapsOnItsOwn,
  lapsRound,
  lastPassage,
  ringHeadingAt,
  ringPointAt,
  seedShare,
  stepHandBack,
  writeLap,
  type LapPath,
} from './fast-forward.ts';

const ORIGIN = [0, 0, 0];
const SAMPLES_PER_LAP = 200;

/**
 * A path going around the origin for `laps` revolutions, its distance from
 * the center given at each revolution flown. The same at both scales.
 */
function pathAround(laps: number, radiusAt: (revolution: number) => number): LapPath {
  const n = Math.round(laps * SAMPLES_PER_LAP) + 1;
  const revolutions = new Float64Array(n);
  const positions = new Float32Array(3 * n);
  for (let i = 0; i < n; i += 1) {
    const revolution = i / SAMPLES_PER_LAP;
    const angle = revolution * Math.PI * 2;
    const radius = radiusAt(revolution);
    revolutions[i] = revolution;
    positions[3 * i] = radius * Math.cos(angle);
    positions[3 * i + 2] = radius * Math.sin(angle);
  }
  return {
    revolutions,
    around: new Uint8Array(n).fill(AROUND_EARTH),
    truePositions: positions,
    readablePositions: positions,
  };
}

/** Each ring point's distance from the next one, the last one's from the first. */
function steps(points: Float32Array, count: number): number[] {
  return Array.from({ length: count }, (_, j) => {
    const k = (j + 1) % count;
    return Math.hypot(
      (points[3 * k] as number) - (points[3 * j] as number),
      (points[3 * k + 1] as number) - (points[3 * j + 1] as number),
      (points[3 * k + 2] as number) - (points[3 * j + 2] as number),
    );
  });
}

/** Seconds of real time a lap takes, as laps per second. */
const lapIn = (seconds: number): number => 1 / seconds;

describe('inFastForward', () => {
  it.each([
    ['a lap in 30 seconds (low Earth orbit either side of an event, at normal speed)', 30, false],
    ['a lap in 21 seconds', 21, false],
    ['a lap in 19 seconds', 19, true],
    ['a lap in 8.8 seconds (once called "better" than 4.4, since still too fast)', 8.8, true],
    ['a lap in 5.2 seconds (Eagle and Columbia before docking)', 5.2, true],
    ['a lap in 4.4 seconds', 4.4, true],
  ])('draws the craft or its ring for %s, starting from the craft', (_name, seconds, ring) => {
    expect(inFastForward(lapIn(seconds), false)).toBe(ring);
  });

  it.each([
    ['a lap in 21 seconds', 21, true],
    ['a lap in 19 seconds', 19, true],
    ['a lap in 23.5 seconds', 23.5, true],
    ['a lap in 24.5 seconds', 24.5, false],
    ['a stopped clock', Infinity, false],
  ])(
    'keeps the ring or goes back to the craft for %s, starting from the ring',
    (_name, seconds, ring) => {
      expect(inFastForward(lapIn(seconds), true)).toBe(ring);
    },
  );

  it("matches the story clock's own figures for a calm craft", () => {
    // The clock plays a stretch evenly, and a parting or docking approach at no more than a pace,
    // at which a craft laps once in the scene's slower threshold: drawn, and never between the two.
    expect(CALM_LAP_STORY_SECONDS).toBe(FAST_FORWARD_OFF_LAP_SECONDS);
    // On no closed lap, where no ring can stand in, it keeps a craft slower than the faster one.
    expect(SWING_LAP_STORY_SECONDS).toBeGreaterThan(FAST_FORWARD_ON_LAP_SECONDS);
    // Either side of an event, a low Earth orbit is drawn, slower than either threshold.
    const lapAtTheEvents = PLAIN_ORBIT_SECONDS / EASE_GENTLE_PACE;
    expect(inFastForward(lapIn(lapAtTheEvents), true)).toBe(false);
    expect(lapAtTheEvents).toBeGreaterThan(FAST_FORWARD_OFF_LAP_SECONDS);
  });
});

describe('lapsOnItsOwn', () => {
  it.each([
    ['in orbit, drawn with parts of its own', true, 'orbit', 3],
    ['in orbit before its model is made', true, 'orbit', undefined],
    ['keeping station beside another craft', true, 'station', 4],
    ['docked, carrying the pair as drawn (a Gemini docked to its Agena)', true, 'docked', 4],
    ['docked, drawn as part of the craft it is docked to (a lander)', false, 'docked', 0],
    ['docked, with no model', false, 'docked', undefined],
    ['in orbit, drawn as part of a craft docked to it (an Agena)', false, 'orbit', 0],
    ['standing on a surface', false, 'surface', 3],
    ['not flying', false, undefined, 3],
  ] as const)('judges a craft %s by its own laps: %s', (_name, laps, phase, parts) => {
    expect(lapsOnItsOwn(phase, parts)).toBe(laps);
  });
});

describe('closedLapStart', () => {
  it('centers the lap on now in a steady orbit', () => {
    const orbit = pathAround(6, () => 1.1);

    expect(closedLapStart(orbit, 3.2, ORIGIN)).toBeCloseTo(2.7, 9);
  });

  it('takes the lap behind just before the craft leaves orbit, and none once it has left', () => {
    // Three laps in orbit, then the path swings out quickly, as at a burn toward the Moon or home.
    const leaving = pathAround(5, (r) => (r < 3 ? 1.1 : 1.1 + 6 * (r - 3) ** 2));

    const before = closedLapStart(leaving, 2.95, ORIGIN);
    const after = closedLapStart(leaving, 3.4, ORIGIN);

    // Mostly behind now, ending about where the path swings out.
    expect(before).toBeLessThan(2.95 - 0.5);
    expect(before + 1).toBeLessThan(3.1);
    expect(after).toBeNaN();
  });

  it('takes the lap ahead just after the craft arrives in orbit, and none on the way in', () => {
    // Coming in from far away over one lap, then three laps in orbit.
    const arriving = pathAround(4, (r) => (r < 1 ? 1.1 + 6 * (1 - r) ** 2 : 1.1));

    const onTheWay = closedLapStart(arriving, 0.6, ORIGIN);
    const justAfter = closedLapStart(arriving, 1.05, ORIGIN);

    // Mostly ahead of now, starting about where the path settles into orbit.
    expect(onTheWay).toBeNaN();
    expect(justAfter).toBeGreaterThan(1.05 - 0.5);
    expect(justAfter).toBeGreaterThan(0.9);
  });

  it('takes a lap across a small burn, as in a rendezvous', () => {
    const rendezvous = pathAround(6, (r) => (r < 3 ? 1.1 : 1.13));

    expect(closedLapStart(rendezvous, 3, ORIGIN)).toBeCloseTo(2.5, 9);
  });

  it('finds no lap when the orbit changes by a lot both before and after now within a lap', () => {
    const twoBigBurns = pathAround(6, (r) => (r < 3 ? 1.1 : r < 3.5 ? 1.4 : 1.8));

    expect(closedLapStart(twoBigBurns, 3.25, ORIGIN)).toBeNaN();
  });

  it('finds no lap at the ends of a path that is shorter than one', () => {
    const short = pathAround(0.8, () => 1.1);

    expect(closedLapStart(short, 0.4, ORIGIN)).toBeNaN();
  });

  it('finds no lap counted round two bodies, however near its ends come', () => {
    // Its ends meet, but a fifth of a lap of it is counted round the other body, as on a coast
    // between Earth and the Moon whose count of revolutions comes back near where it began.
    const orbit = pathAround(6, () => 1.1);
    const around = new Uint8Array(orbit.revolutions.length).map((_, i) =>
      i >= 2.9 * SAMPLES_PER_LAP && i <= 3.1 * SAMPLES_PER_LAP ? AROUND_MOON : AROUND_EARTH,
    );
    const twoBodies: LapPath = { ...orbit, around };

    expect(closedLapStart(twoBodies, 3, ORIGIN)).toBeNaN();
    // A lap round the one body, past that stretch, still closes.
    expect(closedLapStart(twoBodies, 4.2, ORIGIN)).toBeCloseTo(3.7, 9);
  });
});

describe('lapsRound', () => {
  /** A path going round a center three times in the plane y = 0, at a distance, the same at both scales. */
  const circle = (center: readonly number[], radius: number): Float32Array => {
    const n = 3 * SAMPLES_PER_LAP + 1;
    const positions = new Float32Array(3 * n);
    for (let i = 0; i < n; i += 1) {
      const angle = (i / SAMPLES_PER_LAP) * Math.PI * 2;
      positions[3 * i] = (center[0] as number) + radius * Math.cos(angle);
      positions[3 * i + 1] = center[1] as number;
      positions[3 * i + 2] = (center[2] as number) + radius * Math.sin(angle);
    }
    return positions;
  };
  const moon = [60, 0, 0];

  it.each([
    ['Earth', ORIGIN, 1.1, AROUND_EARTH],
    ['the Moon', moon, 0.3, AROUND_MOON],
  ] as const)(
    'counts the laps round %s, the body nearer, and says which',
    (_name, center, radius, body) => {
      const { revolutions, around } = lapsRound(circle(center, radius), moon);

      expect(revolutions[0]).toBe(0);
      expect(revolutions[revolutions.length - 1]).toBeCloseTo(3, 6);
      expect(new Set(around)).toEqual(new Set([body]));
    },
  );
});

describe('heldLap', () => {
  it.each([
    ['as fast forward begins', 2.3, 2.3],
    ['most of a lap on', 3.29, 2.3],
    ['three laps on', 5.4, 5.3],
  ])('finds the latest passage of where fast forward began, %s', (_name, now, passage) => {
    expect(lastPassage(2.3, now)).toBeCloseTo(passage, 9);
  });

  it('holds one lap while the craft races round it, and moves on a whole lap at a time', () => {
    const orbit = pathAround(8, () => 1.1);
    const heldAt = (now: number): number => heldLap(orbit, 2.3, now, ORIGIN);

    expect(heldAt(2.3)).toBeCloseTo(1.8, 9);
    expect(heldAt(2.9)).toBeCloseTo(1.8, 9);
    expect(heldAt(3.29)).toBeCloseTo(1.8, 9);
    expect(heldAt(3.31)).toBeCloseTo(2.8, 9);
  });

  it('holds no lap once the craft has left orbit', () => {
    const leaving = pathAround(5, (r) => (r < 3 ? 1.1 : 1.1 + 6 * (r - 3) ** 2));

    expect(heldLap(leaving, 1.2, 3.7, ORIGIN)).toBeNaN();
  });
});

describe('writeLap', () => {
  const COUNT = 64;

  it('puts each point at its own place around the body, whatever lap it draws', () => {
    const orbit = pathAround(6, () => 1.1);
    const one = new Float32Array(3 * COUNT);
    const another = new Float32Array(3 * COUNT);

    writeLap(orbit, 1.3, 0, one, COUNT);
    writeLap(orbit, 2.85, 0, another, COUNT);

    // Point 0 is along +x, a quarter of the way round is along +z.
    expect([one[0], one[2]]).toEqual([expect.closeTo(1.1, 4), expect.closeTo(0, 4)]);
    expect([one[3 * 16], one[3 * 16 + 2]]).toEqual([expect.closeTo(0, 4), expect.closeTo(1.1, 4)]);
    for (let k = 0; k < 3 * COUNT; k += 1) expect(another[k]).toBeCloseTo(one[k] as number, 4);
  });

  it('closes a lap that spirals a little without a chord across it', () => {
    // The orbit grows by 6% each lap, as two orbits a small burn apart.
    const spiral = pathAround(6, (r) => 1.1 * (1 + 0.06 * r));
    const points = new Float32Array(3 * COUNT);

    writeLap(spiral, 2.4, 0, points, COUNT);

    const between = steps(points, COUNT).sort((a, b) => a - b);
    const typical = between[COUNT / 2] as number;
    expect(between[COUNT - 1]).toBeLessThan(1.05 * typical);
  });

  it('runs through the path itself where it is anchored, and still closes', () => {
    // The orbit grows by 6% each lap; the craft is half way round the lap drawn.
    const spiral = pathAround(6, (r) => 1.1 * (1 + 0.06 * r));
    const points = new Float32Array(3 * COUNT);

    writeLap(spiral, 2, 0, points, COUNT, 2.5);

    // Half way round is along -x, at the radius the path has there.
    const half = 3 * (COUNT / 2);
    expect([points[half], points[half + 2]]).toEqual([
      expect.closeTo(-1.1 * (1 + 0.06 * 2.5), 4),
      expect.closeTo(0, 4),
    ]);
    const between = steps(points, COUNT).sort((a, b) => a - b);
    expect(between[COUNT - 1]).toBeLessThan(1.05 * (between[COUNT / 2] as number));
  });

  it('draws at the scale asked for, between readable and true', () => {
    const orbit = pathAround(3, () => 1.1);
    const lifted = pathAround(3, () => 1.5);
    const both: LapPath = { ...orbit, readablePositions: lifted.readablePositions };
    const points = new Float32Array(3 * COUNT);

    writeLap(both, 0.5, 0.5, points, COUNT);

    expect(Math.hypot(points[0] as number, points[2] as number)).toBeCloseTo(1.3, 4);
  });
});

describe("the stand-in's glide", () => {
  const enteredAt = 1 / FAST_FORWARD_ON_LAP_SECONDS;
  const calm = 1 / FAST_FORWARD_GLIDE_LAP_SECONDS;

  it('sets off at the pace the craft went into fast forward at, and eases to its own', () => {
    expect(glideRate(0, enteredAt)).toBeCloseTo(enteredAt, 9);
    expect(glideRate(FAST_FORWARD_GLIDE_EASE_SECONDS / 2, enteredAt)).toBeCloseTo(
      (enteredAt + calm) / 2,
      9,
    );
    expect(glideRate(FAST_FORWARD_GLIDE_EASE_SECONDS, enteredAt)).toBeCloseTo(calm, 9);
    expect(glideRate(30, enteredAt)).toBeCloseTo(calm, 9);
  });

  it('goes round once in 40 seconds of real time once it has eased, whatever it set off at', () => {
    for (const start of [enteredAt, calm, 0]) {
      const later = glideRevolutions(12, start);
      expect(glideRevolutions(12 + 40, start) - later).toBeCloseTo(1, 9);
    }
  });

  it('starts from where the craft is and moves on at its pace, never back', () => {
    const steps = Array.from({ length: 301 }, (_, k) => k / 100);
    const glided = steps.map((s) => glideRevolutions(s, enteredAt));

    expect(glided[0]).toBe(0);
    for (let k = 1; k < steps.length; k += 1) {
      const step = (glided[k] as number) - (glided[k - 1] as number);
      expect(step).toBeGreaterThan(0);
      // The laps glided over each hundredth of a second are its pace then.
      const middle = ((steps[k] as number) + (steps[k - 1] as number)) / 2;
      expect(step / 0.01).toBeCloseTo(glideRate(middle, enteredAt), 4);
    }
  });

  it('is at the true place as it sets off, and on the ring once it has eased', () => {
    expect(seedShare(0)).toBe(1);
    expect(seedShare(FAST_FORWARD_GLIDE_EASE_SECONDS / 2)).toBeCloseTo(0.5, 9);
    expect(seedShare(FAST_FORWARD_GLIDE_EASE_SECONDS)).toBe(0);
    expect(seedShare(10)).toBe(0);
  });
});

describe('a place on a ring', () => {
  const COUNT = 64;

  it('is where the craft is round the lap, at the share of a lap it has flown', () => {
    const orbit = pathAround(6, () => 1.1);
    const ring = new Float32Array(3 * COUNT);
    writeLap(orbit, 2.3, 0, ring, COUNT);
    const point = [0, 0, 0];
    const angle = 0.125 * Math.PI * 2;

    // A craft that has flown 3.125 laps is an eighth of the way round, as on any other lap.
    for (const phase of [0.125, 3.125, -0.875]) {
      ringPointAt(ring, COUNT, phase, point);
      expect(point[0]).toBeCloseTo(1.1 * Math.cos(angle), 3);
      expect(point[2]).toBeCloseTo(1.1 * Math.sin(angle), 3);
    }
  });

  it('is on the ring as drawn, straight between its points, the last leading to the first', () => {
    const square = new Float32Array([1, 0, 0, 0, 0, 1, -1, 0, 0, 0, 0, -1]);
    const point = [0, 0, 0];

    ringPointAt(square, 4, 0.125, point);
    expect(point).toEqual([0.5, 0, 0.5]);
    ringPointAt(square, 4, 0.875, point);
    expect(point).toEqual([0.5, 0, -0.5]);
    ringPointAt(square, 4, 1, point);
    expect(point).toEqual([1, 0, 0]);
  });

  it('heads the way the craft flies, turning smoothly from one point to the next', () => {
    const orbit = pathAround(6, () => 1.1);
    const ring = new Float32Array(3 * COUNT);
    writeLap(orbit, 2.3, 0, ring, COUNT);
    const heading = [0, 0, 0];
    let last: number[] | null = null;
    // Across two stretches between points, in small steps.
    for (let k = 0; k <= 40; k += 1) {
      const phase = 0.25 + (k / 40) * (2 / COUNT);
      ringHeadingAt(ring, COUNT, phase, heading);
      const angle = phase * Math.PI * 2;
      // Along the orbit, the way it is flown (from +x toward +z).
      expect(heading[0]).toBeCloseTo(-Math.sin(angle), 2);
      expect(heading[2]).toBeCloseTo(Math.cos(angle), 2);
      if (last) {
        const dot =
          (heading[0] as number) * (last[0] as number) +
          (heading[2] as number) * (last[2] as number);
        expect(Math.acos(Math.min(1, dot))).toBeLessThan(0.01);
      }
      last = [...heading];
    }
  });
});

describe('the hand-back', () => {
  it('fades the model out where it stands in, then in at its true place, with nothing at the switch', () => {
    expect(handBackOpacity(0)).toBe(1);
    expect(handBackOpacity(HANDBACK_SWITCH / 2)).toBeCloseTo(0.5, 9);
    expect(handBackOpacity(HANDBACK_SWITCH)).toBe(0);
    expect(handBackOpacity((HANDBACK_SWITCH + 1) / 2)).toBeCloseTo(0.5, 9);
    expect(handBackOpacity(1)).toBe(1);
  });

  it('takes about half a second', () => {
    let progress = 0;
    let frames = 0;
    while (progress < 1) {
      progress = stepHandBack(progress, 1 / 60);
      frames += 1;
    }
    expect(FAST_FORWARD_HANDBACK_SECONDS).toBe(0.5);
    expect(frames / 60).toBeCloseTo(0.5, 1);
  });

  it.each([
    ['at 60 frames a second', 1 / 60],
    ['at 10 frames a second', 0.1],
    ['after a slow frame', 0.3],
  ])('draws one frame with the model hidden as it moves, %s', (_name, dt) => {
    const drawn: number[] = [];
    let progress = 0;
    while (progress < 1) {
      progress = stepHandBack(progress, dt);
      drawn.push(progress);
    }
    expect(drawn).toContain(HANDBACK_SWITCH);
  });

  it('goes back toward the stand-in when fast forward comes back before the model has moved', () => {
    expect(stepHandBack(0.3, -0.05)).toBeCloseTo(0.2, 9);
    expect(stepHandBack(0.05, -0.1)).toBe(0);
    expect(stepHandBack(0.6, -0.1)).toBe(HANDBACK_SWITCH);
  });

  it('eases across, without the dip, only when the stand-in is within a few degrees of the true place', () => {
    const at = (degrees: number, radius = 1.1): number[] => {
      const angle = (degrees * Math.PI) / 180;
      return [radius * Math.cos(angle), 0, radius * Math.sin(angle)];
    };

    expect(handBackEases(at(2), at(0), ORIGIN)).toBe(true);
    expect(handBackEases(at(358), at(1), ORIGIN)).toBe(true);
    expect(handBackEases(at(10), at(0), ORIGIN)).toBe(false);
    expect(handBackEases(at(180), at(0), ORIGIN)).toBe(false);
    // Right above it but well off its orbit (a ring left from before a burn) is not close.
    expect(handBackEases(at(0, 1.4), at(0), ORIGIN)).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* Docked craft on every flight.                                       */
/* ------------------------------------------------------------------ */

const MISSIONS = new URL('../content/missions/', import.meta.url);

/** A flight that docks one craft to another, with what the scene draws it from. */
interface DockedFlight {
  id: string;
  path: FlightPath;
  story: StoryTime;
  vehicle: readonly VehicleChange[];
}

/** Every flight whose plan docks one craft to another, read from its own files. */
const dockedFlights: DockedFlight[] = [];
for (const entry of readdirSync(MISSIONS, { withFileTypes: true })) {
  const file = new URL(`${entry.name}/flight.ts`, MISSIONS);
  if (!entry.isDirectory() || !existsSync(file)) continue;
  const { flight } = (await import(file.href)) as { flight: FlightPlan };
  if (!flight.ships.some((ship) => ship.phases.some((phase) => phase.kind === 'docked'))) continue;
  const { story } = (await import(new URL(`${entry.name}/story.ts`, MISSIONS).href)) as {
    story: Mission;
  };
  const { vehicle } = (await import(new URL(`${entry.name}/vehicle.ts`, MISSIONS).href)) as {
    vehicle: readonly VehicleChange[];
  };
  const path = buildFlightPath(flight);
  const events = story.events.map((event) => elapsedToSeconds(event.elapsed));
  const clock = createStoryTime(storyKeyTimes(path, events));
  dockedFlights.push({ id: entry.name, path, story: clock, vehicle });
}
dockedFlights.sort((a, b) => a.id.localeCompare(b.id));

/** How many parts a ship's model is drawn with at mission time t: its vehicle change then, as the scene's model takes it, and none before the first. */
function partsAt(vehicle: readonly VehicleChange[], shipId: string, t: number): number {
  let parts = 0;
  for (const change of vehicle) {
    if (change.ship === shipId && elapsedToSeconds(change.at.value) <= t + 1e-6)
      parts = change.parts.length;
  }
  return parts;
}

/** How fast a ship goes round its body, laps a mission second, from its own path whatever its phases say. */
function ownTurns(path: FlightPath, shipId: string): (t: number) => number {
  const ships = path.ships
    .filter((ship) => ship.id === shipId)
    .map((ship) => ({ ...ship, phases: [] }));
  const turns = turnsOf({
    ships,
    polyline: (id) => path.polyline(id),
    moonPosition: (mix, out) => path.moonPosition(mix, out),
  });
  return (t) => turns.rate(t);
}

/** Mission seconds a real second at mission time t, as Explore plays the clock at 1x. */
function paceAt(story: StoryTime, t: number): number {
  const s = story.toStory(t);
  return (story.toMission(s + 0.02) - story.toMission(s - 0.02)) / 0.04;
}

/** A moment inside a docked phase, and how each of the two craft is judged then. */
interface DockedMoment {
  flight: string;
  docked: string;
  host: string;
  /** Mission seconds. */
  t: number;
  /** Whether each is judged by its own laps (see lapsOnItsOwn). */
  dockedLaps: boolean;
  hostLaps: boolean;
  /** Whether the docked craft carries the pair's model (has parts of its own). */
  carries: boolean;
  /** How fast the pair goes round its body on screen at 1x, laps a second. */
  lapsPerSecond: number;
}

/** Moments through each docked phase of a flight, its ends left out (a change of model may fall on them). */
function dockedMoments(flight: DockedFlight, samples = 200): DockedMoment[] {
  const moments: DockedMoment[] = [];
  for (const ship of flight.path.ships) {
    for (const phase of ship.phases) {
      if (phase.kind !== 'docked') continue;
      const from = elapsedToSeconds(phase.start.value);
      const to = elapsedToSeconds(phase.end.value);
      const turns = ownTurns(flight.path, ship.id);
      for (let i = 1; i < samples; i += 1) {
        const t = from + ((to - from) * i) / samples;
        const parts = partsAt(flight.vehicle, ship.id, t);
        const hostParts = partsAt(flight.vehicle, phase.target, t);
        moments.push({
          flight: flight.id,
          docked: ship.id,
          host: phase.target,
          t,
          dockedLaps: lapsOnItsOwn(flight.path.phaseAt(ship.id, t)?.kind, parts),
          hostLaps: lapsOnItsOwn(flight.path.phaseAt(phase.target, t)?.kind, hostParts),
          carries: parts > 0,
          lapsPerSecond: turns(t) * paceAt(flight.story, t),
        });
      }
    }
  }
  return moments;
}

describe('docked craft on every flight', () => {
  const moments = new Map(dockedFlights.map((flight) => [flight.id, dockedMoments(flight)]));
  const all = [...moments.values()].flat();

  it.each(dockedFlights.map((flight) => flight.id))(
    '%s: a docked pair is judged by the laps of the craft that carries its model, and only that one',
    (id) => {
      const docked = moments.get(id) ?? [];

      expect(docked.length).toBeGreaterThan(0);
      // Exactly one of the two, so the pair gets one ring and one stand-in, never none or two.
      expect(docked.filter((moment) => moment.dockedLaps === moment.hostLaps)).toEqual([]);
      // The docked craft when it carries the model, the craft it is docked to when not.
      expect(docked.filter((moment) => moment.dockedLaps !== moment.carries)).toEqual([]);
    },
  );

  it('puts a docked craft that carries the model into fast forward wherever the clock races it round', () => {
    const racing = all.filter((moment) => inFastForward(moment.lapsPerSecond, false));
    const carried = racing.filter((moment) => moment.carries);

    // Each Gemini docked to its Agena is raced round Earth for a while (for hours on Gemini 10,
    // 11 and 12); a lander docked to the command ship is drawn as part of it.
    expect([...new Set(carried.map((moment) => moment.flight))]).toEqual([
      'gemini-10',
      'gemini-11',
      'gemini-12',
      'gemini-8',
    ]);
    expect(carried.filter((moment) => !moment.dockedLaps)).toEqual([]);
    expect(racing.filter((moment) => !moment.carries && !moment.hostLaps)).toEqual([]);
  });
});

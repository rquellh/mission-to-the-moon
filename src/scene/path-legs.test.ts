/**
 * The way to a stay in orbit round the Moon and the way from it, drawn
 * turned near the Moon so each meets the lap drawn now (see path-legs.ts).
 * The path here is sampled once a minute: the way in comes down to the
 * Moon a tenth of its radius a sample to sample 15, where the orbit begins,
 * the orbit runs at 1.4 radii to sample 50, where the way out leaves, and
 * the way out climbs a tenth of a radius a sample. The stay, as orbitStays
 * finds it by height, is samples 10 to 60. The same stay drawn as a parking
 * orbit round Earth left for the Moon, its way out drawn where it was flown;
 * and which stays have their laps so (stayOrbits). Last, a capsule's way
 * down to the sea, turned with Earth after splashdown, on Gemini 8 as the
 * site builds it.
 */
import { describe, expect, it } from 'vitest';
import { flight as gemini8 } from '../content/missions/gemini-8/flight.ts';
import { elapsedToSeconds } from '../content/types.ts';
import { buildFlightPath } from '../sim/build.ts';
import { MOON_RATE } from '../sim/frames.ts';
import { rotateY, type Vec3 } from '../sim/vec.ts';
import {
  earthTurn,
  SPLASH_EASE_SECONDS,
  splashWeights,
  LEG_MERGE_RADII,
  LEG_MERGE_SHOWN_REVOLUTIONS,
  LEG_TURN_SPAN_RADII,
  lapsAndLegs,
  legMerge,
  legMergeShown,
  legTurn,
  legWeight,
  MAX_LEGS,
  stayOrbits,
  turnedPlace,
  type OrbitLeg,
  type OrbitSpan,
  type StayOrbit,
} from './path-legs.ts';

const SAMPLES = 81;
const times = Float64Array.from({ length: SAMPLES }, (_, i) => i * 60);
const distances = Float64Array.from({ length: SAMPLES }, (_, i) =>
  i < 15 ? 1.4 + 0.1 * (15 - i) : i <= 50 ? 1.4 : 1.4 + 0.1 * (i - 50),
);
const STAY: readonly [number, number] = [10, 60];
const ORBIT: StayOrbit = { from: 15 * 60, to: 50 * 60, arrives: true, leaves: true };

describe('lapsAndLegs', () => {
  const split = lapsAndLegs(times, [STAY], [ORBIT], distances);

  it('draws lap by lap from where the way in meets the orbit to where the way out leaves it', () => {
    // Segment 49 (sample 49 to 50) is the last lap's last; the way out starts at sample 50.
    expect(split.laps).toEqual([[15, 49]]);
  });

  it('finds the way in and the way out, each meeting the orbit at its end', () => {
    expect(split.legs).toEqual([
      { side: 'in', stay: 0, meets: 900, length: 2100 },
      { side: 'out', stay: 0, meets: 3000, length: 2100 },
    ]);
  });

  it('holds the first lap whole for the way out, and the last for the way in', () => {
    expect(split.holds).toEqual([[true, true]]);
  });

  it('turns the segments of each leg near the Moon, and none of the laps', () => {
    const onLeg = (leg: number) =>
      Array.from(split.legOf).flatMap((of, i) => (of === leg ? [i] : []));
    // A tenth of a radius a sample: the turn is gone 15 samples out, at sample 0 and sample 65.
    expect(onLeg(0)).toEqual(Array.from({ length: 15 }, (_, i) => i));
    expect(onLeg(1)).toEqual(Array.from({ length: 15 }, (_, i) => 50 + i));
    expect(split.legOf[15]).toBe(-1);
    expect(split.legOf[49]).toBe(-1);
  });

  it('turns each leg whole where it meets the orbit, and not at all where its turn ends', () => {
    expect(split.weights[15]).toBe(1);
    expect(split.weights[50]).toBe(1);
    expect(split.weights[0]).toBe(0);
    expect(split.weights[65]).toBe(0);
  });

  it('eases the turn out along each leg, never stepping', () => {
    const back = Array.from(split.weights.subarray(0, 16));
    const on = Array.from(split.weights.subarray(50, 66));

    for (const weights of [back.reverse(), on]) {
      for (let i = 1; i < weights.length; i += 1) {
        expect(weights[i]).toBeLessThanOrEqual(weights[i - 1] as number);
        expect((weights[i - 1] as number) - (weights[i] as number)).toBeLessThan(0.15);
      }
    }
  });

  it('fades each leg in from nothing where it meets the orbit, over its first rise from it', () => {
    // A tenth of a radius a sample: in at 0.02, whole by 0.12, one and two samples out.
    expect(split.merges[15]).toBe(0);
    expect(split.merges[50]).toBe(0);
    expect(split.merges[14]).toBeCloseTo(legMerge(0.1), 6);
    expect(split.merges[51]).toBeCloseTo(legMerge(0.1), 6);
    expect(split.merges[13]).toBe(1);
    expect(split.merges[52]).toBe(1);
    // The laps, and the path far out, show whole.
    expect(split.merges[30]).toBe(1);
    expect(split.merges[75]).toBe(1);
  });

  it('keeps the turn out once a leg has climbed away, though it comes nearer again', () => {
    // The way out climbs to 2.4 radii by sample 60, then falls back toward the Moon.
    const dipping = distances.map((d, i) => (i > 60 ? 1.4 + 0.1 * (70 - i) : d));
    const after = lapsAndLegs(times, [STAY], [ORBIT], dipping);

    // A radius out at its highest: the turn stays at that much of the way out.
    for (const weight of after.weights.subarray(61, 71))
      expect(weight).toBeCloseTo(legWeight(1), 6);
  });

  it('keeps a leg off the stay before it', () => {
    const stays: Array<readonly [number, number]> = [
      [0, 8],
      [10, 60],
    ];
    const after = lapsAndLegs(times, stays, [null, ORBIT], distances);

    expect(after.legOf[8]).toBe(-1);
    expect(after.legOf[9]).toBe(0);
    expect(after.laps).toEqual([
      [0, 8],
      [15, 49],
    ]);
  });

  it('leaves a stay as it was when it has no orbit to meet', () => {
    const plain = lapsAndLegs(times, [STAY], [null], distances);

    expect(plain.laps).toEqual([STAY]);
    expect(plain.holds).toEqual([[false, false]]);
    expect(plain.legs).toEqual([]);
    expect(Array.from(plain.legOf).every((of) => of === -1)).toBe(true);
  });

  it('turns no leg into a stay that begins where the path begins, as a lander undocks in orbit', () => {
    const lander = lapsAndLegs(
      times,
      [[0, 80]],
      [{ ...ORBIT, arrives: false, leaves: false }],
      distances,
    );

    expect(lander.laps).toEqual([[0, 80]]);
    expect(lander.legs).toEqual([]);
  });

  it('turns only the way in to a stay the path does not leave', () => {
    const staying = lapsAndLegs(times, [[10, 80]], [{ ...ORBIT, leaves: false }], distances);

    expect(staying.laps).toEqual([[15, 80]]);
    expect(staying.holds).toEqual([[false, true]]);
    expect(staying.legs).toEqual([{ side: 'in', stay: 0, meets: 900, length: 3900 }]);
  });

  describe('a stay whose way out is drawn where flown, as a parking orbit left for the Moon', () => {
    // Its laps from where the stay begins (the climb from the pad) to the burn at sample 50.
    const PARKING: StayOrbit = { ...ORBIT, arrives: false, turned: false };
    const parking = lapsAndLegs(times, [STAY], [PARKING], distances);

    it('draws lap by lap from where the stay begins up to where the burn that leaves the orbit starts', () => {
      expect(parking.laps).toEqual([[10, 49]]);
    });

    it('holds the first lap whole, as a stay at the Moon does for its way out', () => {
      expect(parking.holds).toEqual([[true, false]]);
    });

    it('turns and merges nothing: the way out is drawn as the rest of the path', () => {
      expect(parking.legs).toEqual([]);
      expect(Array.from(parking.legOf).every((of) => of === -1)).toBe(true);
      expect(Array.from(parking.weights).every((weight) => weight === 0)).toBe(true);
      expect(Array.from(parking.merges).every((merge) => merge === 1)).toBe(true);
    });

    it('leaves the stay at the Moon after it as it was', () => {
      const stays: Array<readonly [number, number]> = [
        [0, 8],
        [10, 60],
      ];
      const earth: StayOrbit = {
        from: 60,
        to: 6 * 60,
        arrives: false,
        leaves: true,
        turned: false,
      };

      const both = lapsAndLegs(times, stays, [earth, ORBIT], distances);
      const moonOnly = lapsAndLegs(times, stays, [null, ORBIT], distances);

      expect(both.laps).toEqual([[0, 5], moonOnly.laps[1]]);
      expect(both.holds).toEqual([[true, false], moonOnly.holds[1]]);
      expect(both.legs).toEqual(moonOnly.legs);
      expect(both.legOf).toEqual(moonOnly.legOf);
      expect(both.weights).toEqual(moonOnly.weights);
      expect(both.merges).toEqual(moonOnly.merges);
    });
  });

  it(`turns at most ${MAX_LEGS} legs`, () => {
    const stays = Array.from({ length: 3 }, (_, k): readonly [number, number] => [
      k * 25 + 2,
      k * 25 + 20,
    ]);
    const orbits = stays.map(([first, last]) => ({
      from: (first + 3) * 60,
      to: (last - 3) * 60,
      arrives: true,
      leaves: true,
    }));

    expect(lapsAndLegs(times, stays, orbits, distances).legs).toHaveLength(MAX_LEGS);
  });
});

/*
 * A flight to the Moon sampled once a minute, as the scene finds its stays:
 * low over Earth from liftoff to sample 36 (its parking orbit from sample 10
 * to the burn for the Moon at 30, which ends at 35), coasting to the Moon,
 * low over it from sample 50 to 70 (in orbit from 55 to 65, the burns into
 * orbit and for home before and after), and coasting home.
 */
describe('stayOrbits', () => {
  const stays: Array<readonly [number, number]> = [
    [0, 36],
    [50, 70],
  ];
  const orbits: OrbitSpan[] = [
    { body: 'earth', start: 10 * 60, end: 30 * 60 },
    { body: 'moon', start: 55 * 60, end: 65 * 60 },
  ];
  const coasting = (t: number) => (t >= 35 * 60 && t < 54 * 60) || t >= 66 * 60;

  it('turns the legs of a stay at the Moon, from its first orbit to its last', () => {
    const [, moon] = stayOrbits(times, stays, ['earth', 'moon'], orbits, coasting);

    expect(moon).toEqual({ from: 55 * 60, to: 65 * 60, arrives: true, leaves: true });
  });

  it('draws the way out of a parking orbit left for the Moon where it was flown, and not the climb as a way in', () => {
    const [earth] = stayOrbits(times, stays, ['earth', 'moon'], orbits, coasting);

    expect(earth).toEqual({
      from: 10 * 60,
      to: 30 * 60,
      arrives: false,
      leaves: true,
      turned: false,
    });
  });

  it('draws a stay round Earth the path never leaves for the Moon as one stretch, as before', () => {
    const inOrbit = stayOrbits(times, [[0, 80]], ['earth'], [orbits[0] as OrbitSpan], () => false);

    expect(inOrbit).toEqual([null]);
  });

  it('draws a stay with no orbit round its body within it as one stretch', () => {
    const none = stayOrbits(times, stays, ['earth', 'moon'], [], coasting);

    expect(none).toEqual([null, null]);
  });
});

describe('legTurn', () => {
  const into: OrbitLeg = { side: 'in', stay: 0, meets: 1000, length: 5000 };
  const away: OrbitLeg = { side: 'out', stay: 0, meets: 6000, length: 5000 };

  it('never turns the leg the craft is on', () => {
    expect(legTurn(into, 500)).toBe(-0);
    expect(legTurn(away, 6500)).toBe(-0);
  });

  it('turns the way in by the turn since it met the orbit, held to the stay', () => {
    expect(legTurn(into, 3000)).toBeCloseTo(-MOON_RATE * 2000, 12);
    expect(legTurn(into, 9000)).toBeCloseTo(-MOON_RATE * 5000, 12);
  });

  it('turns the way out back by the turn still to come before it leaves, held to the stay', () => {
    expect(legTurn(away, 3000)).toBeCloseTo(MOON_RATE * 3000, 12);
    expect(legTurn(away, 0)).toBeCloseTo(MOON_RATE * 5000, 12);
  });

  it('follows the frame: a place on the orbit, turned, is where the frame draws it now', () => {
    // The scene's frame is the stars' turned by -moonLongitude(t) about +Y (src/sim/frames.ts),
    // so a place fixed among the stars, relative to the Moon, is drawn there at each moment.
    const amongStars: Vec3 = [0.3, 0.05, -0.2];
    const drawnAt = (t: number) => rotateY([0, 0, 0], amongStars, -(0.7 + MOON_RATE * t));
    const center = [0, 0, 0];

    for (const t of [1000, 2500, 6000]) {
      const turned = turnedPlace(drawnAt(into.meets), center, legTurn(into, t), [0, 0, 0]);
      const now = drawnAt(t);
      for (let k = 0; k < 3; k += 1) expect(turned[k]).toBeCloseTo(now[k] as number, 12);
    }
  });
});

describe('legMerge', () => {
  it('shows none of a leg where it meets the orbit and all of it once it has risen from it', () => {
    expect(legMerge(0)).toBe(0);
    expect(legMerge(LEG_MERGE_RADII[0])).toBe(0);
    expect(legMerge((LEG_MERGE_RADII[0] + LEG_MERGE_RADII[1]) / 2)).toBeCloseTo(0.5, 12);
    expect(legMerge(LEG_MERGE_RADII[1])).toBe(1);
  });
});

describe('legMergeShown', () => {
  // Laps from 10 to 40 revolutions.
  it.each([
    ['the way in, the craft just past where it met the orbit', 'in', 10, 0],
    ['the way in, the craft before it', 'in', 9, 0],
    ['the way in, the craft a lap on', 'in', 11, 1],
    ['the way out, the craft a lap before it leaves', 'out', 39, 1],
    ['the way out, the craft where it leaves', 'out', 40, 0],
    ['the way out, the craft gone', 'out', 41, 0],
  ] as Array<[string, OrbitLeg['side'], number, number]>)('%s', (_name, side, now, shown) => {
    expect(legMergeShown(side, now, 10, 40)).toBe(shown);
  });

  it('comes in and goes out over a quarter of a lap, never stepping', () => {
    let last = legMergeShown('in', 10, 10, 40);
    for (let now = 10; now <= 10 + LEG_MERGE_SHOWN_REVOLUTIONS; now += 0.005) {
      const shown = legMergeShown('in', now, 10, 40);
      expect(Math.abs(shown - last)).toBeLessThan(0.05);
      last = shown;
    }
    expect(last).toBeCloseTo(1, 2);
  });
});

describe('legWeight', () => {
  it('is whole where the leg meets the orbit and gone a span out', () => {
    expect(legWeight(0)).toBe(1);
    expect(legWeight(LEG_TURN_SPAN_RADII / 2)).toBeCloseTo(0.5, 12);
    expect(legWeight(LEG_TURN_SPAN_RADII)).toBe(0);
  });
});

describe('turnedPlace', () => {
  it('turns about any axis through the center as the axis-angle turn does', () => {
    // A third of a turn about (1, 1, 1) carries x to y, y to z and z to x.
    const third = (2 * Math.PI) / 3;
    const axis = [1, 1, 1].map((v) => v / Math.sqrt(3));

    const turned = turnedPlace([3, 2, 2], [2, 2, 2], third, [0, 0, 0], axis);

    expect(turned[0]).toBeCloseTo(2, 12);
    expect(turned[1]).toBeCloseTo(3, 12);
    expect(turned[2]).toBeCloseTo(2, 12);
  });

  it('turns about the vertical through the center, keeping height and distance from the axis', () => {
    const center = [60, 0, 0];
    const place = [61, 0.2, 0];

    const turned = turnedPlace(place, center, Math.PI / 2, [0, 0, 0]);

    // As rotateY turns +x: toward -z.
    expect(turned[0]).toBeCloseTo(60, 12);
    expect(turned[1]).toBeCloseTo(0.2, 12);
    expect(turned[2]).toBeCloseTo(-1, 12);
  });
});

describe('a capsule on the sea after splashdown', () => {
  const path = buildFlightPath(gemini8);
  const ship = path.ships[0];
  const phases = ship?.phases ?? [];
  const surface = phases[phases.length - 1];
  const entry = phases[phases.length - 2];
  const splash = surface ? elapsedToSeconds(surface.start.value) : 0;
  const entryStart = entry ? elapsedToSeconds(entry.start.value) : 0;
  const earth = {
    axisAngle: (t: number) => path.earthAxisAngle(t),
    spinAngle: (t: number) => path.earthSpinAngle(t),
  };
  const place = (t: number) => {
    const out = [0, 0, 0];
    path.position(ship?.id ?? '', t, 1, out);
    return out;
  };

  it('is Gemini 8 coming down from its entry and floating for three hours', () => {
    expect(surface).toMatchObject({ kind: 'surface', body: 'earth' });
    expect(entry?.kind).toBe('entry');
    expect((ship?.end ?? 0) - splash).toBeGreaterThan(3 * 3600);
  });

  it.each([1, 3])(
    'turns where it came down to where it floats %i hours on, with Earth',
    (hours) => {
      const axis = [0, 0, 0];
      const later = splash + hours * 3600;

      const angle = earthTurn(earth, splash, later, axis);
      const turned = turnedPlace(place(splash), [0, 0, 0], angle, [0, 0, 0], axis);

      // About 15 degrees an hour.
      expect((angle * 180) / Math.PI).toBeCloseTo(14.5 * hours, -1);
      const now = place(later);
      for (let k = 0; k < 3; k += 1) expect(turned[k]).toBeCloseTo(now[k] as number, 9);
    },
  );

  it('does not turn at all from a moment to itself', () => {
    expect(earthTurn(earth, splash, splash, [0, 0, 0])).toBe(0);
  });

  it('turns the whole entry, easing out before it, and nothing earlier or on the sea', () => {
    const times = path.polyline(ship?.id ?? '')?.times ?? new Float64Array();
    const legOf = new Float32Array(times.length).fill(-1);
    const weights = new Float32Array(times.length);

    const end = splashWeights(times, entryStart, splash, 2, legOf, weights);

    expect(times[end]).toBe(splash);
    times.forEach((t, i) => {
      if (i > end) expect(weights[i]).toBe(0);
      else if (t >= entryStart) expect(weights[i]).toBe(1);
      else if (t <= entryStart - SPLASH_EASE_SECONDS) expect(weights[i]).toBe(0);
    });
    // Each segment that turns, from the one where the turn begins up to splashdown, is the leg's.
    const turned = Array.from(legOf).flatMap((of, i) => (of === 2 ? [i] : []));
    expect(turned.at(-1)).toBe(end - 1);
    expect(weights[(turned[0] as number) + 1]).toBeGreaterThan(0);
    expect(turned).toEqual(
      Array.from({ length: turned.length }, (_, k) => (turned[0] as number) + k),
    );
  });
});

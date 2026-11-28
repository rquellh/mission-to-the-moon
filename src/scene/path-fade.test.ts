/**
 * Which stretches of a craft's path are stays in orbit, faded lap by lap so
 * only the lap through the craft is drawn: each run of samples low over a
 * body that goes round it more than once. A swing past a body, a climb, or
 * a fall is drawn whole. The paths here are made of revolutions flown at
 * each sample, a tenth of a lap apart, and which samples are low.
 */
import { describe, expect, it } from 'vitest';
import {
  DRAWN_MARGIN_SEGMENTS,
  type FadeInForce,
  HIDDEN_ALPHA,
  LAP_AHEAD_IN_REVOLUTIONS,
  lapAheadShown,
  MAX_ORBIT_STAYS,
  ORBIT_STAY_REVOLUTIONS,
  orbitStays,
  partsDrawn,
  RETURN_AWAY_MOON_RADII,
  RETURN_MOON_ZONE_RADII,
  returnFade,
  returnStarts,
  returnZone,
  sampleIndexAt,
  segmentsDrawn,
  stayAt,
  valueAtIndex,
  WAY_BACK_REVOLUTIONS,
  WAY_DIM_REVOLUTIONS,
  wayDimming,
} from './path-fade.ts';

/** A path of `stretches`, each `laps` long, low over a body or not. */
function path(...stretches: Array<[laps: number, low: boolean]>) {
  const revolutions: number[] = [];
  const low: boolean[] = [];
  let flown = 0;
  for (const [laps, isLow] of stretches) {
    const samples = Math.round(laps * 10);
    for (let i = 0; i < samples; i += 1) {
      revolutions.push(flown);
      low.push(isLow);
      flown += 0.1;
    }
  }
  return { revolutions, low };
}

describe('orbitStays', () => {
  it("finds a Moon flight's parking orbit round Earth and its stay at the Moon", () => {
    const flight = path([1.5, true], [0.4, false], [30, true], [0.4, false]);

    expect(orbitStays(flight.revolutions, flight.low)).toEqual([
      [0, 14],
      [19, 318],
    ]);
  });

  it('leaves a swing past a body, under a lap, drawn whole', () => {
    const flyby = path([0.5, false], [0.6, true], [0.5, false]);

    expect(orbitStays(flyby.revolutions, flyby.low)).toEqual([]);
  });

  it('counts a stay once it goes round more than once', () => {
    const justOver = path([ORBIT_STAY_REVOLUTIONS + 0.2, true], [0.5, false]);
    const justUnder = path([ORBIT_STAY_REVOLUTIONS - 0.1, true], [0.5, false]);

    expect(orbitStays(justOver.revolutions, justOver.low)).toHaveLength(1);
    expect(orbitStays(justUnder.revolutions, justUnder.low)).toEqual([]);
  });

  it('finds a stay that runs to the end of the path', () => {
    const lastStay = path([0.5, false], [3, true]);

    expect(orbitStays(lastStay.revolutions, lastStay.low)).toEqual([[5, 34]]);
  });

  it(`keeps at most ${MAX_ORBIT_STAYS} stays, the first ones`, () => {
    const many = path(
      ...Array.from({ length: MAX_ORBIT_STAYS + 2 }, (): Array<[number, boolean]> => [
        [2, true],
        [0.5, false],
      ]).flat(),
    );

    const stays = orbitStays(many.revolutions, many.low);

    expect(stays).toHaveLength(MAX_ORBIT_STAYS);
    expect(stays[0]).toEqual([0, 19]);
  });
});

describe('stayAt', () => {
  const stays = [
    [0, 14],
    [19, 318],
  ] as const;

  it.each([
    ['in the parking orbit', 7.5, 0],
    ['on the last sample of a stay', 14, 0],
    ['between two stays', 16.5, -1],
    ['at the Moon', 200, 1],
    ['after the last stay', 320, -1],
  ])('finds the stay a craft is in %s', (_name, index, stay) => {
    expect(stayAt(stays, index)).toBe(stay);
  });
});

describe('wayDimming', () => {
  // A parking orbit round Earth (samples 0 to 14), the coast, and a stay at the Moon (19 to 318).
  const flight = path([1.5, true], [0.4, false], [30, true], [0.4, false]);
  const stays = orbitStays(flight.revolutions, flight.low);

  it('dims nothing while the craft is in the stay its path begins with', () => {
    expect(wayDimming(stays, flight.revolutions, 7).before).toBe(0);
  });

  it('leaves the way in bright as the craft arrives in orbit', () => {
    expect(wayDimming(stays, flight.revolutions, 20)).toEqual({ before: 19, dim: 0 });
  });

  it(`dims all of the way in once the craft is ${WAY_DIM_REVOLUTIONS[1]} of a lap into the stay`, () => {
    const index = 19 + WAY_DIM_REVOLUTIONS[1] * 10;

    expect(wayDimming(stays, flight.revolutions, index)).toEqual({
      before: 19,
      dim: expect.closeTo(1, 6),
    });
    expect(wayDimming(stays, flight.revolutions, 200)).toEqual({ before: 19, dim: 1 });
  });

  it('brings it back as the craft leaves, a little at a time', () => {
    const leaving = wayDimming(stays, flight.revolutions, 320);
    const gone = wayDimming(stays, flight.revolutions, 318 + WAY_BACK_REVOLUTIONS * 10);

    expect(leaving.dim).toBeGreaterThan(0.1);
    expect(leaving.dim).toBeLessThan(0.9);
    expect(gone.dim).toBe(0);
  });
});

describe('lapAheadShown', () => {
  // A parking orbit round Earth (samples 0 to 14), the coast, and a stay at the Moon (19 to 318).
  const flight = path([1.5, true], [0.4, false], [30, true], [0.4, false]);
  const stays = orbitStays(flight.revolutions, flight.low);

  it('leaves the line ahead dim on the coast between two stays, and after the last', () => {
    expect(lapAheadShown(stays, flight.revolutions, 16.5)).toBe(0);
    expect(lapAheadShown(stays, flight.revolutions, 321)).toBe(0);
  });

  it('brightens the lap ahead as the craft arrives in orbit, not at once', () => {
    expect(lapAheadShown(stays, flight.revolutions, 19)).toBe(0);
    const partway = lapAheadShown(stays, flight.revolutions, 19 + LAP_AHEAD_IN_REVOLUTIONS * 5);
    expect(partway).toBeGreaterThan(0.2);
    expect(partway).toBeLessThan(0.8);
    expect(lapAheadShown(stays, flight.revolutions, 19 + LAP_AHEAD_IN_REVOLUTIONS * 10)).toBe(1);
  });

  it('keeps the lap ahead bright all through a stay, the first one too', () => {
    expect(lapAheadShown(stays, flight.revolutions, 200)).toBe(1);
    expect(lapAheadShown(stays, flight.revolutions, 318)).toBe(1);
    expect(lapAheadShown(stays, flight.revolutions, 12)).toBe(1);
  });

  it('changes little from one step to the next as the craft arrives', () => {
    // Steps of a thousandth of a lap.
    let last = lapAheadShown(stays, flight.revolutions, 18);
    for (let index = 18; index <= 21; index += 0.01) {
      const now = lapAheadShown(stays, flight.revolutions, index);
      expect(Math.abs(now - last)).toBeLessThan(0.05);
      last = now;
    }
  });
});

describe('reading a path between its samples', () => {
  const times = [0, 10, 30];

  it.each([
    ['before the first sample', -1, -1],
    ['at the first', 0, 0],
    ['between two', 20, 1.5],
    ['after the last', 40, 2],
  ])('finds the sample index %s', (_name, t, index) => {
    expect(sampleIndexAt(times, t)).toBe(index);
  });

  it.each([
    ['before the first sample', -1, 0],
    ['between two', 1.5, 1.5],
    ['after the last', 5, 3],
  ])('reads a value %s, held to the ends', (_name, index, value) => {
    expect(valueAtIndex([0, 1, 2, 3], index)).toBe(value);
  });
});

describe('returnStarts', () => {
  // 0 near neither body, 1 Earth, 2 the Moon.
  it('marks a return to Earth from the first sample back near it', () => {
    expect(Array.from(returnStarts([1, 1, 0, 2, 2, 0, 1, 1]))).toEqual([
      -1, -1, -1, -1, -1, -1, 6, 6,
    ]);
  });

  it('leaves a flight that never leaves Earth alone', () => {
    expect(Array.from(returnStarts([1, 1, 1, 1]))).toEqual([-1, -1, -1, -1]);
  });

  it('leaves a single swing round the Moon alone', () => {
    expect(Array.from(returnStarts([1, 0, 2, 2, 0, 1]))).toEqual([-1, -1, -1, -1, -1, 5]);
  });

  it('counts a body left for the other and come straight back to', () => {
    expect(Array.from(returnStarts([1, 2, 1]))).toEqual([-1, -1, 2]);
  });
});

describe('returnZone', () => {
  it("is the Moon's within its zone and Earth's anywhere else", () => {
    expect(returnZone(1.06)).toBe(2);
    expect(returnZone(1.18)).toBe(2);
    expect(returnZone(RETURN_MOON_ZONE_RADII)).toBe(1);
    expect(returnZone(60)).toBe(1);
  });

  it('starts the return to Earth where a flight leaves lunar orbit, faded none there', () => {
    // Out from Earth (far from the Moon), round the Moon in a low orbit, and home again.
    const moonRadii = [220, 120, 30, 3, 1.25, 1.06, 1.18, 1.1, 1.5, 3, 9, 200];
    const zones = moonRadii.map(returnZone);
    expect(zones).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 1, 1, 1, 1]);
    expect(Array.from(returnStarts(zones))).toEqual([-1, -1, -1, -1, -1, -1, -1, -1, 8, 8, 8, 8]);
    expect(returnFade(1, RETURN_MOON_ZONE_RADII)).toBe(0);
  });
});

describe('returnFade', () => {
  it('fades the way out from Earth in as the craft climbs away from the Moon, and holds', () => {
    expect(returnFade(1, RETURN_MOON_ZONE_RADII)).toBe(0);
    const near = returnFade(1, 2);
    expect(near).toBeGreaterThan(0.4);
    expect(near).toBeLessThan(0.6);
    expect(returnFade(1, 4)).toBeGreaterThan(returnFade(1, 3));
    expect(returnFade(1, RETURN_AWAY_MOON_RADII)).toBe(1);
    expect(returnFade(1, 220)).toBe(1);
  });

  it('changes little from one step to the next across the zone edge', () => {
    let last = returnFade(1, RETURN_MOON_ZONE_RADII);
    for (let r = RETURN_MOON_ZONE_RADII; r <= RETURN_AWAY_MOON_RADII; r += 0.01) {
      const now = returnFade(1, r);
      expect(Math.abs(now - last)).toBeLessThan(0.02);
      last = now;
    }
  });

  it('fades a return to the Moon in across its zone, none at its edge', () => {
    expect(returnFade(2, RETURN_MOON_ZONE_RADII)).toBe(0);
    expect(returnFade(2, 1.06)).toBe(1);
  });
});

/*
 * Which segments of a line can show anything (segment i runs from sample i
 * to i + 1). The paths here fly a sixteenth of a lap from one sample to the
 * next (numbers a 32-bit float holds exactly, as the shader does), and the
 * fade, like the one up close in round numbers, takes out laps half a lap
 * ahead of now, and laps three quarters of a lap behind (dimmed to nothing
 * there, and gone by a whole lap). So with the craft 5 laps along, at sample
 * 80, segment 68 (4.25 to 4.3125 laps) is the first that shows and segment
 * 87 (5.4375 to 5.5) the last.
 */
describe('segmentsDrawn', () => {
  const FADE = {
    future: { x: 0.25, y: 0.5 },
    past: { x: 0.25, y: 0.75, z: 0 },
    gone: { x: 0.5, y: 1 },
  };
  /** The journey view's figure of the whole flight: a lap ahead, and the last 3 laps behind (see JourneyFade). */
  const JOURNEY = { wholeFuture: { x: 0.4, y: 1 }, wholeLaps: 3 };
  /** No hidden stretch: an unused slot lies before the path, as in the line's shader. */
  const UNUSED = { x: -2, y: -2 };

  /** Revolutions at each of `samples` samples, a sixteenth of a lap apart. */
  function flown(samples: number): Float32Array {
    return Float32Array.from({ length: samples }, (_, i) => i / 16);
  }

  /** The fade in force with the line lit up to fractional sample `index`, as the line sets it (see lightTo in path-lines.ts). */
  function litTo(
    revolutions: Float32Array,
    stays: Array<readonly [number, number]>,
    index: number,
    changes: Partial<FadeInForce> = {},
  ): FadeInForce {
    return {
      segments: revolutions.length - 1,
      revolutions,
      stays,
      bounds: stays.map(([first, last]) => ({
        x: valueAtIndex(revolutions, first),
        y: valueAtIndex(revolutions, last),
      })),
      holds: stays.map(() => ({ x: 0, y: 0 })),
      revolutionsNow: valueAtIndex(revolutions, index),
      stayNow: stayAt(stays, index),
      ...FADE,
      lapShown: 1,
      whole: 0,
      ...JOURNEY,
      opacity: 1,
      hidden: [UNUSED],
      ...changes,
    };
  }

  /** An Earth-orbit flight: 10 laps, all one stay in orbit (161 samples, 160 segments). */
  const orbit = flown(161);
  const ORBIT_STAYS = [[0, 160]] as const satisfies Array<readonly [number, number]>;
  /**
   * A Moon flight: 2 laps of a parking orbit (samples 0 to 32), the way out
   * (33 to 80), 10 laps of the Moon (81 to 240), and the way home (241 to
   * 300).
   */
  const moonFlight = flown(301);
  const MOON_STAYS: Array<readonly [number, number]> = [
    [0, 32],
    [81, 240],
  ];

  it('draws the lap through the craft in a stay in orbit, and leaves out the rest', () => {
    expect(segmentsDrawn(litTo(orbit, [...ORBIT_STAYS], 80), 0)).toEqual([[68, 87]]);
  });

  it.each([
    // Segment 67 ends at 4.25 laps, just where the laps behind are gone; 88 starts at 5.5, where those ahead are.
    ['at sample 80, leaving out segments that only touch the ends of the fade', 80, [[68, 87]]],
    // 5.015625 laps: 88 now starts inside the fade, and 67 still ends outside it.
    ['a quarter of a sample on', 80.25, [[68, 88]]],
    // 4.984375 laps: 67 now ends inside the fade, and 88 still starts outside it.
    ['a quarter of a sample back', 79.75, [[67, 87]]],
  ] as Array<[string, number, Array<[number, number]>]>)(
    'moves what it draws with the craft, to the segment: %s',
    (_name, index, drawn) => {
      expect(segmentsDrawn(litTo(orbit, [...ORBIT_STAYS], index), 0)).toEqual(drawn);
    },
  );

  it(`keeps ${DRAWN_MARGIN_SEGMENTS} segments drawn at each end of what it leaves out`, () => {
    expect(segmentsDrawn(litTo(orbit, [...ORBIT_STAYS], 80))).toEqual([
      [68 - DRAWN_MARGIN_SEGMENTS, 87 + DRAWN_MARGIN_SEGMENTS],
    ]);
  });

  it('keeps laps behind that dim but not to nothing, until they are gone', () => {
    const fade = litTo(orbit, [...ORBIT_STAYS], 80, { past: { x: 0.25, y: 0.75, z: 0.3 } });

    // Gone a whole lap back, at 4 laps: segment 64 is the first that shows.
    expect(segmentsDrawn(fade, 0)).toEqual([[64, 87]]);
  });

  it('draws the first half lap of a stay with the clock before the path starts', () => {
    expect(segmentsDrawn(litTo(orbit, [...ORBIT_STAYS], -1), 0)).toEqual([[0, 7]]);
  });

  it('draws the last three quarters of a lap of a stay with the clock after the path ends', () => {
    expect(segmentsDrawn(litTo(orbit, [...ORBIT_STAYS], 160), 0)).toEqual([[148, 159]]);
  });

  it('draws the whole of a line with no stay in orbit', () => {
    expect(segmentsDrawn(litTo(orbit, [], 80))).toEqual([[0, 159]]);
  });

  it.each([
    ['faded out', 0, []],
    ['just under the opacity a pixel shows at', HIDDEN_ALPHA * 0.99, []],
    ['just over it', HIDDEN_ALPHA * 1.01, [[68, 87]]],
  ])('draws nothing of a line %s', (_name, opacity, drawn) => {
    expect(segmentsDrawn(litTo(orbit, [...ORBIT_STAYS], 80, { opacity }), 0)).toEqual(drawn);
  });

  it('on a Moon flight, draws the parking lap kept, the way out, the lap through the craft and the way home', () => {
    // At the Moon, 10 laps along: the parking orbit shows its last three quarters of a lap (from 1.25 laps).
    expect(segmentsDrawn(litTo(moonFlight, MOON_STAYS, 160), 0)).toEqual([
      [20, 80],
      [148, 167],
      [241, 299],
    ]);
  });

  it('on the way out, draws the first half lap of the stay at the Moon still to come', () => {
    // Sample 81 is 5.0625 laps along: half a lap on is sample 89.
    expect(segmentsDrawn(litTo(moonFlight, MOON_STAYS, 50), 0)).toEqual([
      [20, 88],
      [241, 299],
    ]);
  });

  it('on the way home, draws the way out, which the return fade takes out by distance from Earth', () => {
    // The shader decides that pixel by pixel; only the laps the stays fade are left out.
    expect(segmentsDrawn(litTo(moonFlight, MOON_STAYS, 290), 0)).toEqual([
      [20, 80],
      [228, 299],
    ]);
  });

  it('leaves out the stay the line is lit up to while its fast-forward ring stands for it', () => {
    expect(segmentsDrawn(litTo(moonFlight, MOON_STAYS, 160, { lapShown: 0 }), 0)).toEqual([
      [20, 80],
      [241, 299],
    ]);
  });

  it.each([
    ['half shown, as the ring comes in', 0.5, 1, [[148, 167]]],
    ['all but gone', HIDDEN_ALPHA * 1.01, 1, [[148, 167]]],
    ['gone with the line half faded', HIDDEN_ALPHA * 1.5, 0.5, []],
  ])(
    'draws the stay under the ring by how much of it shows: %s',
    (_name, lapShown, opacity, at) => {
      const drawn = segmentsDrawn(litTo(moonFlight, MOON_STAYS, 160, { lapShown, opacity }), 0);

      expect(drawn.filter(([first]) => first >= 81 && first <= 240)).toEqual(at);
    },
  );

  it('in the journey view, draws the first lap of each stay and the laps flown lately', () => {
    // At the Moon, 10 laps along: the whole parking orbit (its first lap, and its 2 laps all
    // within the last 3.03 of its end), the way out, and at the Moon its first lap (5.0625 to
    // 6.0625 laps, segments 81 to 96) and from 6.97 laps (segment 111) to a lap ahead (11 laps,
    // segment 175), then the way home.
    expect(segmentsDrawn(litTo(moonFlight, MOON_STAYS, 160, { whole: 1 }), 0)).toEqual([
      [0, 96],
      [111, 175],
      [241, 299],
    ]);
  });

  describe('with a stay at the Moon that holds its first lap and its last whole, for the legs', () => {
    const HOLDS = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ];
    const held = (index: number, changes: Partial<FadeInForce> = {}) =>
      segmentsDrawn(litTo(moonFlight, MOON_STAYS, index, { holds: HOLDS, ...changes }), 0);

    it('draws all of the first lap with the craft on the way to it', () => {
      // The first lap is 5.0625 to 6.0625 laps: segments 81 to 96.
      expect(held(50)).toEqual([
        [20, 96],
        [241, 299],
      ]);
    });

    it.each([
      ['a quarter of a lap in', 85],
      ['half a lap in, as the reach ahead passes its end', 89],
    ])('keeps all of the first lap %s', (_name, index) => {
      expect(held(index)).toEqual([
        [20, 96],
        [241, 299],
      ]);
    });

    it('reaches on as usual once the craft is further in', () => {
      // 6.25 laps along: from 5.5 back to 6.75 ahead, segments 88 to 107.
      expect(held(100)).toEqual([
        [20, 80],
        [88, 107],
        [241, 299],
      ]);
    });

    it('draws all of the last lap as the craft leaves it, and after', () => {
      // The last lap is 14 to 15 laps: from segment 224.
      expect(held(240)).toEqual([
        [20, 80],
        [224, 299],
      ]);
      expect(held(290)).toEqual([
        [20, 80],
        [224, 299],
      ]);
    });

    it('in the journey view, does not keep the first lap, which the way in no longer meets', () => {
      expect(held(160, { whole: 1 })).toEqual([
        [0, 80],
        [111, 175],
        [241, 299],
      ]);
    });

    it('holds the same laps in the journey view', () => {
      // On the way to the stay: its first lap held whole moves the journey view's lap ahead
      // (fading out by a lap) half a lap on, to 6.5625 laps, segment 104.
      expect(held(50, { whole: 1 })).toEqual([
        [0, 104],
        [241, 299],
      ]);
    });
  });

  it('in the journey view, keeps the stay under its fast-forward ring', () => {
    const underRing = litTo(moonFlight, MOON_STAYS, 160, { whole: 1, lapShown: 0 });

    expect(segmentsDrawn(underRing, 0)).toEqual(segmentsDrawn({ ...underRing, lapShown: 1 }, 0));
  });

  /** What each view draws of the Moon flight 10 laps along (see the tests above). */
  const UP_CLOSE = [
    [20, 80],
    [148, 167],
    [241, 299],
  ];
  const JOURNEY_VIEW = [
    [0, 96],
    [111, 175],
    [241, 299],
  ];
  it.each([
    ['all of the way up close', 0, UP_CLOSE],
    ['all but a little of the way up close', HIDDEN_ALPHA * 0.99, UP_CLOSE],
    // The journey view's laps hold those up close.
    ['a little of the way to the journey view', HIDDEN_ALPHA * 1.01, JOURNEY_VIEW],
    ['half of the way', 0.5, JOURNEY_VIEW],
    ['all but a little of the way', 1 - HIDDEN_ALPHA * 1.01, JOURNEY_VIEW],
    ['all of the way to the journey view', 1, JOURNEY_VIEW],
  ] as Array<[string, number, Array<[number, number]>]>)(
    'between the views, draws what either can show: %s',
    (_name, whole, drawn) => {
      expect(segmentsDrawn(litTo(moonFlight, MOON_STAYS, 160, { whole }), 0)).toEqual(drawn);
    },
  );

  it('between the views, leaves out the stay under its ring once neither can show it', () => {
    // Half way, the stay under its ring shows at half strength, either way.
    const half = litTo(moonFlight, MOON_STAYS, 160, { whole: 0.5, lapShown: 0 });
    // Nearly all the way up close, the journey view's share is too faint to show.
    const nearly = litTo(moonFlight, MOON_STAYS, 160, { whole: HIDDEN_ALPHA * 0.99, lapShown: 0 });

    expect(segmentsDrawn(half, 0)).toEqual(JOURNEY_VIEW);
    expect(segmentsDrawn(nearly, 0)).toEqual([
      [20, 80],
      [241, 299],
    ]);
  });

  it('leaves out a stretch another ship draws, but for the segments partly outside it', () => {
    // Segment 100 runs from sample 100, before the stretch starts at 100.5; segment 140 ends past 140.25.
    const docked = litTo(orbit, [], 80, { hidden: [{ x: 100.5, y: 140.25 }, UNUSED] });

    expect(segmentsDrawn(docked, 0)).toEqual([
      [0, 100],
      [140, 159],
    ]);
    expect(segmentsDrawn(docked)).toEqual([
      [0, 100 + DRAWN_MARGIN_SEGMENTS],
      [140 - DRAWN_MARGIN_SEGMENTS, 159],
    ]);
  });

  it('draws the segments that only touch a hidden stretch at a sample', () => {
    // The shader throws away a pixel strictly inside the stretch: segment 100 starts at it, 139 ends at it.
    const docked = litTo(orbit, [], 80, { hidden: [{ x: 100, y: 140 }] });

    expect(segmentsDrawn(docked, 0)).toEqual([
      [0, 100],
      [139, 159],
    ]);
  });

  it('stops at the last segment of a line a hidden stretch ends early', () => {
    const cut = litTo(orbit, [...ORBIT_STAYS], 99, { segments: 100 });

    expect(segmentsDrawn(cut, 0)).toEqual([[87, 99]]);
  });

  it('draws nothing of a line with no segments', () => {
    expect(segmentsDrawn(litTo(flown(1), [], 0))).toEqual([]);
  });
});

describe('partsDrawn', () => {
  /** Five parts of 64 segments. */
  function parts(ranges: Array<[number, number]>): boolean[] {
    const shown = Array.from({ length: 5 }, () => true);
    partsDrawn(ranges, 64, shown);
    return shown;
  }

  it.each([
    ['nothing', [], [false, false, false, false, false]],
    ['a range in the first part', [[0, 10]], [true, false, false, false, false]],
    ['a range that is a whole part', [[64, 127]], [false, true, false, false, false]],
    ['a range across a boundary', [[63, 64]], [true, true, false, false, false]],
    [
      'two ranges',
      [
        [10, 20],
        [200, 300],
      ],
      [true, false, false, true, true],
    ],
    ['a range past the last part', [[300, 400]], [false, false, false, false, true]],
  ] as Array<[string, Array<[number, number]>, boolean[]]>)(
    'draws the parts holding %s',
    (_name, ranges, shown) => {
      expect(parts(ranges)).toEqual(shown);
    },
  );
});

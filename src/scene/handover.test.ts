/**
 * Handing the ship view to a craft far off. On Gemini 8, 10, 11 and 12 the
 * Agena flies first, and the ship view changes to the crew's Gemini, on its
 * pad hundreds of kilometers away, at their liftoff. On the guided tour that
 * change is made on the way to the "Liftoff" stop, through a dissolve, and
 * finished before the clock stops there; two craft side by side (a lander
 * parting from its mother ship, or docking with it again) change as before.
 */
import { describe, expect, it } from 'vitest';
import { flight as apollo9 } from '../content/missions/apollo-9/flight.ts';
import { flight as apollo11 } from '../content/missions/apollo-11/flight.ts';
import { flight as apollo16 } from '../content/missions/apollo-16/flight.ts';
import { flight as gemini8 } from '../content/missions/gemini-8/flight.ts';
import { flight as gemini10 } from '../content/missions/gemini-10/flight.ts';
import { flight as gemini11 } from '../content/missions/gemini-11/flight.ts';
import { flight as gemini12 } from '../content/missions/gemini-12/flight.ts';
import { elapsedToSeconds } from '../content/types.ts';
import { buildFlightPath } from '../sim/build.ts';
import type { FlightPath, FlightPlan } from '../sim/types.ts';
import {
  farApart,
  HANDOVER_SETTLED_MS,
  handOverStep,
  waitsOnPad,
  type PadMoment,
} from './handover.ts';

/** The scene's dissolve: 350 ms out to the cut, 650 ms back in (DISSOLVE_OUT_MS and DISSOLVE_IN_MS in stage.ts). */
const DISSOLVE_MS = 1000;
/** Readable scale, as the site opens, and true scale. */
const SCALES = [0, 1];

/** How far apart two craft are at mission time `t`, in Earth radii, at scale mix `mix`. */
function apart(path: FlightPath, a: string, b: string, t: number, mix: number): number {
  const here = [0, 0, 0];
  const there = [0, 0, 0];
  expect(path.position(a, t, mix, here)).toBe(true);
  expect(path.position(b, t, mix, there)).toBe(true);
  return Math.hypot(here[0]! - there[0]!, here[1]! - there[1]!, here[2]! - there[2]!);
}

describe('farApart', () => {
  it.each([
    ['Gemini 8', gemini8],
    ['Gemini 10', gemini10],
    ['Gemini 11', gemini11],
    ['Gemini 12', gemini12],
  ])(
    "calls %s's Agena far from the crew's Gemini at their liftoff",
    (_name, flight: FlightPlan) => {
      const path = buildFlightPath(flight);
      const gemini = path.ships.find((ship) => ship.role === 'main')!;
      const agena = path.ships.find((ship) => ship.start < gemini.start)!;
      for (const mix of SCALES)
        expect(farApart(apart(path, agena.id, gemini.id, gemini.start, mix))).toBe(true);
    },
  );

  it.each([
    ['Apollo 9', apollo9],
    ['Apollo 11', apollo11],
    ['Apollo 16', apollo16],
  ])(
    "keeps %s's lander near its mother ship as it undocks and docks again",
    (_name, flight: FlightPlan) => {
      const path = buildFlightPath(flight);
      const main = path.ships.find((ship) => ship.role === 'main')!;
      const lander = path.ships.find((ship) => ship.role === 'lander')!;
      // As its path begins, undocked, and each time it docks again.
      const dockings = lander.phases
        .filter((phase) => phase.kind === 'docked')
        .map((phase) => elapsedToSeconds(phase.start.value));
      const moments = [lander.start, ...dockings.filter((time) => time > lander.start)];
      expect(moments.length).toBeGreaterThanOrEqual(2);
      for (const t of moments)
        for (const mix of SCALES)
          expect(farApart(apart(path, lander.id, main.id, t, mix))).toBe(false);
    },
  );
});

describe('handOverStep', () => {
  describe('on a trip with no time-lapse', () => {
    it('follows the craft as usual while the stop is still a while off', () => {
      const step = handOverStep({
        leftMs: 6000,
        dissolveMs: DISSOLVE_MS,
        timeLapse: false,
        racing: false,
      });
      expect(step).toBe('wait');
    });

    it('dissolves in time for the dissolve to end before the clock stops', () => {
      const lead = DISSOLVE_MS + HANDOVER_SETTLED_MS;
      const at = (leftMs: number): string =>
        handOverStep({ leftMs, dissolveMs: DISSOLVE_MS, timeLapse: false, racing: false });
      expect(at(lead + 50)).toBe('wait');
      expect(at(lead)).toBe('dissolve');
      // Begun then, it has ended this long before the stop.
      expect(lead - DISSOLVE_MS).toBeGreaterThanOrEqual(500);
    });

    it('dissolves at once on a trip too short to wait', () => {
      const step = handOverStep({
        leftMs: 800,
        dissolveMs: DISSOLVE_MS,
        timeLapse: false,
        racing: false,
      });
      expect(step).toBe('dissolve');
    });
  });

  describe('on a trip through a time-lapse', () => {
    it('holds the steady view, moving nowhere, while the craft followed now races round', () => {
      const step = handOverStep({
        leftMs: 5000,
        dissolveMs: DISSOLVE_MS,
        timeLapse: true,
        racing: true,
      });
      expect(step).toBe('hold');
    });

    it('dissolves to the craft the stop is about as the craft followed now stops racing', () => {
      const step = handOverStep({
        leftMs: 2900,
        dissolveMs: DISSOLVE_MS,
        timeLapse: true,
        racing: false,
      });
      expect(step).toBe('dissolve');
    });

    it('dissolves anyway in time for the stop when the time-lapse runs late', () => {
      const step = handOverStep({
        leftMs: DISSOLVE_MS + HANDOVER_SETTLED_MS,
        dissolveMs: DISSOLVE_MS,
        timeLapse: true,
        racing: true,
      });
      expect(step).toBe('dissolve');
    });
  });
});

/**
 * On Gemini 8's trip into "Liftoff" the ship view is handed to the crew's
 * Gemini, on its pad, before the clock reaches the liftoff. The craft has no
 * place before its path begins, so the picture showed an empty pad.
 */
describe('waitsOnPad', () => {
  /** After the dissolve to Gemini 8's pad, two seconds before liftoff. */
  function onPad(change: Partial<PadMoment> = {}): PadMoment {
    return { shipView: true, handedOver: true, flying: false, beforeLiftoff: true, ...change };
  }

  it("has no place for the crew's Gemini before its liftoff, and one from it (Gemini 8)", () => {
    const path = buildFlightPath(gemini8);
    const gemini = path.ships.find((ship) => ship.role === 'main')!;
    const out = [0, 0, 0];

    expect(path.position(gemini.id, gemini.start - 1, 0, out)).toBe(false);
    expect(path.position(gemini.id, gemini.start, 0, out)).toBe(true);
  });

  it('stands the craft the ship view was handed to on its pad until it lifts off', () => {
    expect(waitsOnPad(onPad())).toBe(true);
  });

  it('draws it from its path once that begins', () => {
    expect(waitsOnPad(onPad({ flying: true, beforeLiftoff: false }))).toBe(false);
  });

  it('draws no other craft not yet launched, as beside the target at its own launch', () => {
    expect(waitsOnPad(onPad({ handedOver: false }))).toBe(false);
  });

  it('draws nothing on the pad in the Earth and journey views', () => {
    expect(waitsOnPad(onPad({ shipView: false }))).toBe(false);
  });
});

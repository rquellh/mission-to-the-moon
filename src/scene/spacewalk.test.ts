/**
 * The ship view's spacewalk close-up. A spacewalk runs from the hatch
 * opening to its closing. As the clock plays the close-up eases in and out
 * with the open hatch; on a guided tour it is all there as the clock stops at
 * a stop on a spacewalk, and stays at a stop where the astronaut is back in,
 * or the hatch shut, until the stop is left.
 */
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bundle as apollo11 } from '../content/missions/apollo-11/index.ts';
import { bundle as apollo15 } from '../content/missions/apollo-15/index.ts';
import type { MissionBundle } from '../content/missions/bundle.ts';
import { bundle as gemini4 } from '../content/missions/gemini-4/index.ts';
import { elapsedToSeconds } from '../content/types.ts';
import { modelOf, shapeLabelled } from '../test/fleet.ts';
import {
  closeUpAtCut,
  closeUpAtRest,
  SPACEWALK_LEAVE_SECONDS,
  SPACEWALK_SECONDS,
  stepCloseUp,
  turnForWalk,
  walkAtStop,
  type CloseUpFrame,
} from './spacewalk.ts';
import { hatchOpenIn, type ShipModel } from './vehicles.ts';

/** Frames 1/60 s apart, as a screen draws them. */
const FRAME_MS = 1000 / 60;
/** How long before a tour's stop the close-up comes in (the scene's CHASE_STOP_SECONDS). */
const LEAD_SECONDS = 3;

/** A close-up driven frame by frame on a clock of its own. */
function closeUpDriver() {
  const closeUp = closeUpAtRest();
  let nowMs = 0;
  const frame = (over: Partial<CloseUpFrame>): number =>
    stepCloseUp(
      closeUp,
      {
        nowMs,
        dt: FRAME_MS / 1000,
        time: 0,
        playing: false,
        leapt: false,
        reducedMotion: false,
        shown: true,
        walking: false,
        stop: null,
        ...over,
      },
      LEAD_SECONDS,
    );
  return {
    closeUp,
    /** Draw frames for `seconds` with what each frame knows; returns the level after each. */
    run(seconds: number, over: (ms: number) => Partial<CloseUpFrame>): number[] {
      const levels: number[] = [];
      const end = nowMs + seconds * 1000;
      while (nowMs < end - 1e-6) {
        nowMs += FRAME_MS;
        levels.push(frame(over(nowMs)));
      }
      return levels;
    },
    get nowMs(): number {
      return nowMs;
    },
  };
}

/** The largest change of level from one frame to the next. */
function largestStep(levels: readonly number[]): number {
  let most = 0;
  for (let i = 1; i < levels.length; i += 1)
    most = Math.max(most, Math.abs((levels[i] as number) - (levels[i - 1] as number)));
  return most;
}

/** The mission time of one of a flight's events. */
function eventTime(bundle: MissionBundle, id: string): number {
  const event = bundle.mission.events.find((one) => one.id === id);
  if (!event) throw new Error(`${bundle.mission.id} has no event "${id}"`);
  return elapsedToSeconds(event.elapsed);
}

/**
 * A guided tour over a real craft's shapes, frame by frame, as the scene
 * steps its close-up (Stage.stepWalk): on a trip the clock runs evenly from
 * the stop it rests at to the next, which the tour has told the scene of,
 * and the craft is on a spacewalk while its model has a hatch open.
 */
function tourOver(drive: ReturnType<typeof closeUpDriver>, model: ShipModel, from: number) {
  let restsAt = from;
  const frameAt = (time: number): Partial<CloseUpFrame> => ({
    time,
    walking: model.hatchOpen(model.shapeAt(time)),
  });
  // At rest at the first stop: as a link to it opens, the close-up is as the stop has it.
  drive.run(FRAME_MS / 1000, () => frameAt(from));
  return {
    /** Next: the trip to a stop at mission time `to`, then a rest there; the level each frame of each. */
    next(to: number, tripSeconds: number, restSeconds: number) {
      const startMs = drive.nowMs;
      const endMs = startMs + tripSeconds * 1000;
      const start = restsAt;
      const stop = { at: to, readyMs: endMs, walks: walkAtStop(model, to) >= 0 };
      const trip = drive.run(tripSeconds, (ms) => {
        if (ms >= endMs) return { ...frameAt(to), playing: false };
        const time = Math.min(to - 1, start + ((to - start) * (ms - startMs)) / (endMs - startMs));
        return { ...frameAt(time), playing: true, stop };
      });
      const rest = drive.run(restSeconds, () => frameAt(to));
      restsAt = to;
      return { trip, rest };
    },
  };
}

describe('the spacewalk close-up as the clock plays (Explore)', () => {
  it('eases in as the astronaut comes out and out as they go back in, over a few seconds', () => {
    const drive = closeUpDriver();
    drive.run(0.5, () => ({ playing: true }));
    const coming = drive.run(5, () => ({ playing: true, walking: true }));
    expect(coming[0]).toBeLessThan(0.05);
    // About a time constant in, most of the way; a few, all of it.
    expect(coming[Math.round((SPACEWALK_SECONDS * 1000) / FRAME_MS)]).toBeGreaterThan(0.5);
    expect(coming.at(-1)).toBe(1);
    const going = drive.run(5, () => ({ playing: true, walking: false }));
    expect(going[0]).toBeGreaterThan(0.95);
    expect(going.at(-1)).toBe(0);
  });

  it('is there at once after a leap of the clock, and from the first frame drawn', () => {
    const drive = closeUpDriver();
    expect(drive.run(FRAME_MS / 1000, () => ({ walking: true }))).toEqual([1]);
    drive.run(0.1, () => ({ walking: false, leapt: true }));
    expect(drive.closeUp.level).toBe(0);
  });

  it('comes and goes at once under reduced motion', () => {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({ reducedMotion: true }));
    expect(drive.run(0.1, () => ({ reducedMotion: true, playing: true, walking: true }))[0]).toBe(
      1,
    );
    expect(drive.run(0.1, () => ({ reducedMotion: true, playing: true }))[0]).toBe(0);
  });
});

describe('the spacewalk close-up on a guided tour', () => {
  it('is all there as the clock stops at a stop where an astronaut comes out, eased over the trip’s last seconds', () => {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({}));
    // A ten-second trip to a stop at mission time 1000 where an astronaut comes out.
    const endMs = drive.nowMs + 10_000;
    const stop = { at: 1000, readyMs: endMs, walks: true };
    const early = drive.run(10 - LEAD_SECONDS - 0.1, () => ({ playing: true, time: 900, stop }));
    expect(Math.max(...early)).toBe(0);
    const late = drive.run(LEAD_SECONDS + 0.1, (ms) => ({
      playing: ms < endMs,
      time: ms < endMs ? 999 : 1000,
      walking: ms >= endMs,
      stop: ms < endMs ? stop : null,
    }));
    // Coming in a little each frame, never in a jump.
    expect(largestStep(late)).toBeLessThan((2 * FRAME_MS) / (LEAD_SECONDS * 1000));
    expect(late.at(-1)).toBe(1);
    // At rest with the clock stopped: nothing more moves.
    const after = drive.run(3, () => ({ time: 1000, walking: true }));
    expect(new Set(after)).toEqual(new Set([1]));
  });

  it('comes in from when an astronaut comes out on the way, calmly, all there by the stop', () => {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({}));
    const endMs = drive.nowMs + 10_000;
    const stop = { at: 1000, readyMs: endMs, walks: true };
    drive.run(6, () => ({ playing: true, time: 990, stop }));
    expect(drive.closeUp.level).toBe(0);
    // Out (standing in the hatch) four seconds before the stop: more than the lead.
    const coming = drive.run(4, () => ({ playing: true, time: 995, walking: true, stop }));
    expect(largestStep(coming)).toBeLessThan((2 * FRAME_MS) / (LEAD_SECONDS * 1000));
    expect(coming.at(-1)).toBe(1);
  });

  it('comes in over the lead for an astronaut who comes out a long way before the stop', () => {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({}));
    const stop = { at: 1000, readyMs: drive.nowMs + 30_000, walks: true };
    const coming = drive.run(LEAD_SECONDS + 0.1, () => ({
      playing: true,
      time: 900,
      walking: true,
      stop,
    }));
    expect(largestStep(coming)).toBeLessThan((2 * FRAME_MS) / (LEAD_SECONDS * 1000));
    expect(coming.at(-1)).toBe(1);
  });

  it('comes in over what is left of a trip shorter than its lead', () => {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({}));
    const endMs = drive.nowMs + 1000;
    const stop = { at: 1000, readyMs: endMs, walks: true };
    const levels = drive.run(1, () => ({ playing: true, time: 999, stop }));
    expect(levels.at(-1)).toBeGreaterThan(0.99);
  });

  it('stays close up at a stop where the astronaut goes back in, until Next', () => {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({ walking: true }));
    const endMs = drive.nowMs + 5000;
    // Out all the way to the stop; the clock comes to rest on the moment they are back in.
    const stop = { at: 2000, readyMs: endMs, walks: true };
    drive.run(5, (ms) => ({
      playing: ms < endMs,
      time: ms < endMs ? 1999 : 2000,
      walking: ms < endMs,
      stop: ms < endMs ? stop : null,
    }));
    expect(drive.closeUp.level).toBe(1);
    // Ten seconds at the stop, the astronaut back inside: still close up, so they are seen going in.
    const resting = drive.run(10, () => ({ time: 2000 }));
    expect(new Set(resting)).toEqual(new Set([1]));
    // Next: the clock plays on, and the close-up goes out more calmly than it came in.
    const leaving = drive.run(SPACEWALK_LEAVE_SECONDS + 0.5, () => ({
      playing: true,
      time: 2100,
    }));
    expect(leaving[0]).toBeGreaterThan(0.99);
    expect(largestStep(leaving)).toBeLessThan((1.5 * FRAME_MS) / (SPACEWALK_LEAVE_SECONDS * 1000));
    expect(leaving.at(-1)).toBe(0);
  });

  it('goes out as calmly where the spacewalk ends on the way of the trip from such a stop (Gemini 10, Apollo 9)', () => {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({ walking: true }));
    const stop = { at: 2000, readyMs: drive.nowMs + 1000, walks: true };
    drive.run(1, () => ({ playing: true, time: 1999, walking: true, stop }));
    drive.run(1, () => ({ time: 2000, walking: true }));
    // Next: the hatch is still open for a second of the trip, then shut, long before the next stop.
    const startMs = drive.nowMs;
    const next = { at: 3000, readyMs: startMs + 12_000, walks: false };
    const trip = drive.run(8, (ms) => ({
      playing: true,
      time: 2500,
      walking: ms < startMs + 1000,
      stop: next,
    }));

    expect(Math.min(...trip.slice(0, Math.floor(1000 / FRAME_MS)))).toBe(1);
    expect(largestStep(trip)).toBeLessThan((1.5 * FRAME_MS) / (SPACEWALK_LEAVE_SECONDS * 1000));
    expect(trip.at(-1)).toBe(0);
  });

  it('goes out as calmly on the way to a stop where the ship view follows another craft (Apollo 9’s Spider)', () => {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({ walking: true }));
    const stop = { at: 2000, readyMs: drive.nowMs + 1000, walks: true };
    drive.run(1, () => ({ playing: true, time: 1999, walking: true, stop }));
    drive.run(1, () => ({ time: 2000, walking: true }));
    const startMs = drive.nowMs;
    const trip = drive.run(8, (ms) => ({
      playing: true,
      time: 2500,
      walking: ms < startMs + 1000,
      tripReadyMs: startMs + 12_000,
    }));

    expect(largestStep(trip)).toBeLessThan((1.5 * FRAME_MS) / (SPACEWALK_LEAVE_SECONDS * 1000));
    expect(trip.at(-1)).toBe(0);
  });

  it('is out by the time the clock is due at the next stop, when that comes sooner, though no faster than it came in', () => {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({ walking: true }));
    const stop = { at: 2000, readyMs: drive.nowMs + 1000, walks: true };
    drive.run(1, () => ({ playing: true, time: 1999, walking: true, stop }));
    drive.run(1, () => ({ time: 2000 }));
    // Next: a trip of four seconds to a stop with no spacewalk.
    const next = { at: 2100, readyMs: drive.nowMs + 4000, walks: false };
    const trip = drive.run(4, () => ({ playing: true, time: 2050, stop: next }));

    expect(trip.at(-1)).toBe(0);
    expect(largestStep(trip)).toBeLessThan((1.5 * FRAME_MS) / (4 * 1000));
  });

  it('is all there as the clock stops at a stop where the astronaut goes back in, though they came out only just before', () => {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({}));
    const endMs = drive.nowMs + 6000;
    // A stand-up spacewalk that begins half a second before the stop and ends at it.
    const stop = { at: 2000, readyMs: endMs, walks: true };
    drive.run(6, (ms) => ({
      playing: true,
      time: 1999,
      walking: ms > endMs - 500,
      stop,
    }));
    drive.run(FRAME_MS / 1000, () => ({ time: 2000 }));
    const resting = drive.run(5, () => ({ time: 2000 }));
    expect(new Set(resting)).toEqual(new Set([1]));
  });

  it('also stays close up through the frame the clock reaches the stop still running', () => {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({ walking: true }));
    const stop = { at: 2000, readyMs: drive.nowMs + 1000, walks: true };
    drive.run(1, () => ({ playing: true, time: 1999, walking: true, stop }));
    drive.run(FRAME_MS / 1000, () => ({ playing: true, time: 2000 }));
    drive.run(1, () => ({ time: 2000 }));
    expect(drive.closeUp.level).toBe(1);
  });

  it('eases out, not at once, when Back leaves such a stop', () => {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({ walking: true }));
    const stop = { at: 2000, readyMs: drive.nowMs + 1000, walks: true };
    drive.run(1, () => ({ playing: true, time: 1999, walking: true, stop }));
    drive.run(1, () => ({ time: 2000 }));
    // Back: the clock leaps to a run-up before the spacewalk, and plays.
    const leapMs = drive.nowMs + FRAME_MS;
    const back = drive.run(SPACEWALK_LEAVE_SECONDS + 0.5, (ms) => ({
      playing: true,
      time: 1000,
      leapt: ms <= leapMs,
    }));
    expect(back[0]).toBeGreaterThan(0.99);
    expect(largestStep(back)).toBeLessThan((1.5 * FRAME_MS) / (SPACEWALK_LEAVE_SECONDS * 1000));
    expect(back.at(-1)).toBe(0);
  });

  it('stays close up on a run-up back to a stop where the astronaut is still outside', () => {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({ walking: true }));
    const stop = { at: 2000, readyMs: drive.nowMs + 1000, walks: true };
    drive.run(1, () => ({ playing: true, time: 1999, walking: true, stop }));
    drive.run(1, () => ({ time: 2000 }));
    // Back to the stop where they came out: a run-up from before it, to it.
    const leapMs = drive.nowMs + FRAME_MS;
    const endMs = drive.nowMs + 4000;
    const earlier = { at: 1900, readyMs: endMs, walks: true };
    const levels = drive.run(4, (ms) => ({
      playing: true,
      time: 1890,
      leapt: ms <= leapMs,
      stop: ms <= leapMs ? null : earlier,
    }));
    expect(Math.min(...levels)).toBeGreaterThan(0.99);
  });

  it('does not move at a stop in the middle of a spacewalk', () => {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({ walking: true }));
    const endMs = drive.nowMs + 8000;
    const stop = { at: 3000, readyMs: endMs, walks: true };
    const levels = drive.run(12, (ms) => ({
      playing: ms < endMs,
      time: ms < endMs ? 2999 : 3000,
      walking: true,
      stop: ms < endMs ? stop : null,
    }));
    expect(new Set(levels)).toEqual(new Set([1]));
  });

  it('does not hold at a stop reached by a skip: the close-up is then as the stop has it, at once', () => {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({ walking: true }));
    const stop = { at: 2000, readyMs: drive.nowMs + 9000, walks: true };
    drive.run(1, () => ({ playing: true, time: 1500, walking: true, stop }));
    drive.run(FRAME_MS / 1000, () => ({ time: 2000, leapt: true }));
    expect(drive.closeUp.level).toBe(0);
  });

  it('stays out of it on a trip to a stop with no one outside', () => {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({}));
    const endMs = drive.nowMs + 6000;
    const stop = { at: 1000, readyMs: endMs, walks: false };
    const levels = drive.run(10, (ms) => ({
      playing: ms < endMs,
      time: ms < endMs ? 999 : 1000,
      stop: ms < endMs ? stop : null,
    }));
    expect(new Set(levels)).toEqual(new Set([0]));
  });
});

describe('the spacewalk close-up at a cut out of a time-lapse', () => {
  /**
   * A trip whose last stretch is a time-lapse: the steady view has the camera (the close-up not
   * shown) until a dissolve cuts to the chase `cutSeconds` before the stop, at mission time 1000.
   * Returns the level at each frame from the cut to ten seconds after the clock stops. The hatch
   * opens at the stop (`opens`), is open all the way (`open`), or stays shut (`shut`).
   */
  function tripWithCut(stopWalks: boolean, cutSeconds: number, hatch: 'opens' | 'open' | 'shut') {
    const drive = closeUpDriver();
    drive.run(0.1, () => ({}));
    const endMs = drive.nowMs + 12_000;
    const stop = { at: 1000, readyMs: endMs, walks: stopWalks };
    // Under the steady view: the stand-in races, nothing is shown close up.
    drive.run(12 - cutSeconds, () => ({ playing: true, time: 900, shown: false, stop }));
    const cut = closeUpAtCut(drive.closeUp, drive.nowMs, stopWalks);
    const levels = drive.run(cutSeconds + 10, (ms) => ({
      playing: ms < endMs,
      time: ms < endMs ? 999 : 1000,
      walking: hatch === 'open' || (hatch === 'opens' && ms >= endMs),
      stop: ms < endMs ? stop : null,
    }));
    return { cut, levels, closeUp: drive.closeUp };
  }

  it('is all there at the cut to a stop where the hatch opens, and nothing moves after it (Gemini 4’s “The hatch opens”)', () => {
    const { cut, levels } = tripWithCut(true, 1, 'opens');

    expect(cut).toBe(true);
    // From the first frame the picture fades in on, through the clock stopping, to the rest at the stop.
    expect(new Set(levels)).toEqual(new Set([1]));
  });

  it('is all there at the cut to a stop where the astronaut is back inside, held there until Next', () => {
    const { levels } = tripWithCut(true, 1.5, 'open');

    expect(new Set(levels)).toEqual(new Set([1]));
  });

  it('does nothing at a cut to a stop with no spacewalk', () => {
    const { cut, levels, closeUp } = tripWithCut(false, 1, 'shut');

    expect(cut).toBe(false);
    expect(closeUp.level).toBe(0);
    expect(new Set(levels)).toEqual(new Set([0]));
  });
});

describe('the spacewalk close-up from the hatch opening to its closing (Gemini 4’s tour)', () => {
  const gemini = modelOf(gemini4, 'gemini');
  const at = (id: string): number => eventTime(gemini4, id);

  it('is all there as the clock stops at “The hatch opens”, with no one out yet, and stays there', () => {
    const drive = closeUpDriver();
    const tour = tourOver(drive, gemini, at('getting-ready'));
    expect(drive.closeUp.level).toBe(0);

    const { trip, rest } = tour.next(at('hatch-opens'), 10, 10);

    expect(Math.max(...trip.slice(0, trip.length - (LEAD_SECONDS * 1000 + 100) / FRAME_MS))).toBe(
      0,
    );
    expect(largestStep(trip)).toBeLessThan((2 * FRAME_MS) / (LEAD_SECONDS * 1000));
    expect(trip.at(-1)).toBe(1);
    expect(new Set(rest)).toEqual(new Set([1]));
  });

  it('stays close up at “The stubborn hatch”, where the hatch is shut again, until Next, then eases out', () => {
    const drive = closeUpDriver();
    // At rest at "Time to come back in", the pilot standing in the hatch: close up.
    const tour = tourOver(drive, gemini, at('coming-back-in'));
    expect(drive.closeUp.level).toBe(1);

    const { trip, rest } = tour.next(at('hatch-locked'), 8, 10);
    expect(new Set([...trip, ...rest])).toEqual(new Set([1]));

    // Next: a trip to a stop with the hatch shut, out more calmly than it came in.
    const leaving = tour.next(at('sleep'), 10, 1).trip;
    expect(leaving[0]).toBeGreaterThan(0.99);
    expect(largestStep(leaving)).toBeLessThan((1.5 * FRAME_MS) / (SPACEWALK_LEAVE_SECONDS * 1000));
    expect(leaving[Math.ceil(((SPACEWALK_LEAVE_SECONDS + 0.1) * 1000) / FRAME_MS)]).toBe(0);
  });

  it('stays in through the open hatch, the pilot standing, floating, standing, and the open hatch again, until the hatch is shut', () => {
    const drive = closeUpDriver();
    const tour = tourOver(drive, gemini, at('getting-ready'));
    tour.next(at('hatch-opens'), 10, 5);
    const levels: number[] = [];
    for (const id of ['floating-out', 'on-the-tether', 'coming-back-in', 'hatch-locked']) {
      const { trip, rest } = tour.next(at(id), 8, 5);
      levels.push(...trip, ...rest);
    }

    // The trips pass every shape of the spacewalk, the hatch open in each, and end with it shut.
    const shapes = [
      'White opens the hatch',
      'White stands in the open hatch',
      'White floats outside',
      'White climbs back in through the hatch',
      'White inside; the hatch is still open',
    ].map((label) => shapeLabelled(gemini4, gemini, label));
    expect(shapes.every((shape) => gemini.hatchOpen(shape))).toBe(true);
    expect(gemini.hatchOpen(shapeLabelled(gemini4, gemini, 'The hatch is closed'))).toBe(false);
    expect(new Set(shapes).size).toBe(5);
    expect(shapes.every((shape) => shape > gemini.shapeAt(at('hatch-opens') - 1))).toBe(true);
    expect(shapes.every((shape) => shape < gemini.shapeAt(at('hatch-locked')))).toBe(true);
    // Close up all the way, every frame, from the hatch opening to the stop where it is shut.
    expect(new Set(levels)).toEqual(new Set([1]));
  });

  it('as the clock plays (Explore), comes in as the hatch opens and goes as it shuts, never out between', () => {
    const drive = closeUpDriver();
    // A minute of mission time a second, from four minutes before the hatch opens to six after it shuts.
    const from = at('hatch-opens') - 240;
    const to = at('hatch-locked') + 360;
    const timeAt = (ms: number): number => from + (ms / 1000) * 60;
    drive.run(FRAME_MS / 1000, () => ({ time: from }));
    const levels = drive.run((to - from) / 60, (ms) => ({
      playing: true,
      time: timeAt(ms),
      walking: gemini.hatchOpen(gemini.shapeAt(timeAt(ms))),
    }));
    const between = (start: number, end: number): number[] =>
      levels.filter((_, i) => {
        const time = timeAt((i + 2) * FRAME_MS);
        return time >= start && time < end;
      });

    expect(Math.max(...between(from, at('hatch-opens')))).toBe(0);
    // In within a few seconds of the hatch opening, and in from then until it is shut.
    expect(Math.min(...between(at('hatch-opens') + 300, at('hatch-locked')))).toBe(1);
    expect(levels.at(-1)).toBe(0);
  });
});

describe('which stop a spacewalk’s close-up is for', () => {
  it('is the opening of the hatch at “The hatch opens”, and the open hatch at “The stubborn hatch”, where it shuts (Gemini 4)', () => {
    const gemini = modelOf(gemini4, 'gemini');

    expect(walkAtStop(gemini, eventTime(gemini4, 'hatch-opens'))).toBe(
      shapeLabelled(gemini4, gemini, 'White opens the hatch'),
    );
    expect(walkAtStop(gemini, eventTime(gemini4, 'hatch-locked'))).toBe(
      shapeLabelled(gemini4, gemini, 'White inside; the hatch is still open'),
    );
    expect(walkAtStop(gemini, eventTime(gemini4, 'getting-ready'))).toBe(-1);
    expect(walkAtStop(gemini, eventTime(gemini4, 'sleep'))).toBe(-1);
  });

  it('is Apollo 15’s spacewalk at its stop and at the next, where Worden is back inside, as before', () => {
    const csm = modelOf(apollo15, 'csm');
    const events = apollo15.mission.events;
    const k = events.findIndex((event) => event.id === 'spacewalk');
    const timeOf = (index: number): number => elapsedToSeconds(events[index]!.elapsed);
    const walk = walkAtStop(csm, timeOf(k));

    expect(walk).toBeGreaterThanOrEqual(0);
    expect(walkAtStop(csm, timeOf(k + 1))).toBe(walk);
    expect(walkAtStop(csm, timeOf(k - 1))).toBe(-1);
  });
});

describe('the camera’s turn to a spacewalk’s view', () => {
  // The scene's chase direction and spacewalk view (CHASE_OFFSET and SPACEWALK_VIEW in stage.ts).
  const chase = new Vector3(-0.72, 0.34, 0.6).normalize();
  const spacewalk = new Vector3(-0.3, 0.32, 0.9).normalize();
  const full = new Quaternion().setFromUnitVectors(chase, spacewalk);
  const scratch = new Quaternion();
  const degrees = (a: Vector3, b: Vector3): number => (a.angleTo(b) * 180) / Math.PI;

  it('turns the chase’s direction all the way to the spacewalk’s view, eased, and back', () => {
    expect(degrees(turnForWalk(chase.clone(), full, 0, scratch), chase)).toBeLessThan(1e-6);
    expect(degrees(turnForWalk(chase.clone(), full, 1, scratch), spacewalk)).toBeLessThan(1e-4);
    const half = turnForWalk(chase.clone(), full, 0.5, scratch);
    expect(degrees(half, chase)).toBeCloseTo(degrees(half, spacewalk), 3);
    const back = turnForWalk(half.clone(), full, 0.5, scratch, true);
    expect(degrees(back, chase)).toBeLessThan(1e-4);
  });

  it('comes back to the chase’s own view after a spacewalk, though the camera is read back every frame', () => {
    // As the scene does each frame: place the camera turned by the close-up, then read the chase's
    // direction back from where the camera is, without the turn.
    const own = chase.clone();
    const placed = new Vector3();
    const turns: number[] = [];
    const levels = [
      ...Array.from({ length: 60 }, (_, i) => (i + 1) / 60),
      ...Array.from({ length: 60 }, (_, i) => 1 - (i + 1) / 60),
    ];
    let last = chase.clone();
    for (const level of levels) {
      turnForWalk(placed.copy(own), full, level, scratch);
      turns.push(degrees(placed, last));
      last = placed.clone();
      turnForWalk(own.copy(placed), full, level, scratch, true);
    }
    expect(degrees(own, chase)).toBeLessThan(1e-3);
    expect(degrees(placed, chase)).toBeLessThan(1e-3);
    // One even turn out and back, never a burst: about 30 degrees over 60 frames, eased.
    expect(Math.max(...turns)).toBeLessThan((3 * degrees(chase, spacewalk)) / 60 + 1e-3);
  });
});

describe('which flights reach the close-up', () => {
  const outside = (parts: readonly string[]): boolean =>
    parts.includes('spacewalker') || parts.includes('standup-spacewalker');

  it('never reaches Apollo 11, whose moonwalks are on the surface: no craft of it has a hatch open in flight', () => {
    expect(apollo11.vehicle.filter((change) => hatchOpenIn(change.parts))).toEqual([]);
  });

  it('reaches Apollo 15’s spacewalk far from Earth, out at its stop and back in at the next', () => {
    const at = (id: string): number =>
      elapsedToSeconds(
        apollo15.mission.events.find((event) => event.id === id)?.elapsed ?? '-999:00:00',
      );
    const changes = apollo15.vehicle.filter((change) => change.ship === 'csm');
    const partsAt = (time: number): readonly string[] =>
      changes.filter((change) => elapsedToSeconds(change.at.value) <= time).at(-1)?.parts ?? [];
    const out = at('spacewalk');
    expect(outside(partsAt(out - 1))).toBe(false);
    expect(outside(partsAt(out))).toBe(true);
    const back =
      apollo15.mission.events[apollo15.mission.events.findIndex((e) => e.id === 'spacewalk') + 1];
    const inside = elapsedToSeconds(back?.elapsed ?? '-999:00:00');
    expect(outside(partsAt(inside - 1))).toBe(true);
    expect(outside(partsAt(inside))).toBe(false);
  });
});

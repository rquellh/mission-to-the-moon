/**
 * The ship view's spacewalk close-up. As the clock plays it eases in and out
 * with the astronaut; on a guided tour it is all there as the clock stops at
 * a stop where an astronaut comes out, and stays at a stop where one goes
 * back in until the stop is left.
 */
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bundle as apollo11 } from '../content/missions/apollo-11/index.ts';
import { bundle as apollo15 } from '../content/missions/apollo-15/index.ts';
import { elapsedToSeconds } from '../content/types.ts';
import {
  closeUpAtRest,
  SPACEWALK_SECONDS,
  stepCloseUp,
  turnForWalk,
  type CloseUpFrame,
} from './spacewalk.ts';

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
    // Next: the clock plays on, and the close-up goes out as calmly as it came in.
    const leaving = drive.run(LEAD_SECONDS + 0.5, () => ({ playing: true, time: 2100 }));
    expect(leaving[0]).toBeGreaterThan(0.99);
    expect(largestStep(leaving)).toBeLessThan((2 * FRAME_MS) / (LEAD_SECONDS * 1000));
    expect(leaving.at(-1)).toBe(0);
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
    const back = drive.run(LEAD_SECONDS + 0.5, (ms) => ({
      playing: true,
      time: 1000,
      leapt: ms <= leapMs,
    }));
    expect(back[0]).toBeGreaterThan(0.99);
    expect(largestStep(back)).toBeLessThan((2 * FRAME_MS) / (LEAD_SECONDS * 1000));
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

  it('never reaches Apollo 11, whose moonwalks are on the surface: no craft of it has an astronaut outside in flight', () => {
    expect(apollo11.vehicle.filter((change) => outside(change.parts))).toEqual([]);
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

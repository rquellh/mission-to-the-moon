/**
 * Leaving the ship view's steady view of a time-lapse for a tour's stop. The
 * move out to the chase is flown only where its turn and roll fit, at the
 * calm limits, in the time it would be flown: the time left before the stop
 * once it sets off, or the longest calm move. Where they do not, the picture
 * dissolves to the chase as the craft stops racing; and a craft that has
 * stopped racing where the steady view cannot see it is dissolved to rather
 * than waited for. The figures are those the scene worked out on the tours
 * this rule was made for.
 */
import { describe, expect, it } from 'vitest';
import { CAMERA_MOVE_MS } from './config.ts';
import { calmFits, LEAVE_SLACK, leaveForStop, type LeaveMoment } from './leave-time-lapse.ts';

/** The longest a calm move takes (CALM_MOVE_MAX_MS in stage.ts). */
const LONGEST_CALM_MS = 6000;
const [SHORTEST_MS] = CAMERA_MOVE_MS;

/** A moment in the steady view with the craft racing round its ring, and the stop well off. */
function moment(change: Partial<LeaveMoment> = {}): LeaveMoment {
  return {
    leftMs: 11_000,
    needMs: LONGEST_CALM_MS,
    rollMs: 2000,
    shortestMs: SHORTEST_MS,
    racing: true,
    hidden: false,
    ...change,
  };
}

describe('leaveForStop', () => {
  describe('a move whose turn and roll fit', () => {
    it('holds the steady view while the stop is further off than the move takes', () => {
      expect(leaveForStop(moment({ leftMs: 8000 }))).toEqual({ way: 'wait' });
    });

    it('sets off once the stop is within the move, to come to rest as the clock stops', () => {
      // Apollo 11's trip into "Eagle undocks": a move planned at 6 s, its roll needing 1.5 s.
      const step = leaveForStop(moment({ leftMs: 5919, rollMs: 1509 }));
      expect(step).toEqual({ way: 'fly', ms: 5919 });
    });

    it('still flies a move a slow frame sets off late, while its roll fits in the time left', () => {
      expect(leaveForStop(moment({ leftMs: 4000, needMs: 4200, rollMs: 4200 }))).toEqual({
        way: 'fly',
        ms: 4000,
      });
    });

    it('never flies a move in less than the shortest camera move', () => {
      const step = leaveForStop(moment({ leftMs: 1200, needMs: SHORTEST_MS, rollMs: 600 }));
      expect(step).toEqual({ way: 'fly', ms: SHORTEST_MS });
    });

    it('leaves a craft it can see to the move out as fast forward ends, when the stop is still well off', () => {
      // Apollo 11's trip into "Back together": 8.7 s left as fast forward ends, a 6 s move.
      const step = leaveForStop(moment({ leftMs: 8714, rollMs: 3040, racing: false }));
      expect(step).toEqual({ way: 'wait' });
    });
  });

  describe('a move whose turn and roll do not fit', () => {
    it('dissolves where the time-lapse leaves less time than the roll needs', () => {
      // Gemini 10's trip from "Over to the Agena": 3.2 s left, a roll needing 8.4 s.
      const step = leaveForStop(moment({ leftMs: 3156, rollMs: 8430 }));
      expect(step).toEqual({ way: 'dissolve' });
    });

    it('dissolves a roll longer than the longest calm move, however far off the stop is', () => {
      // Apollo 15's trip into "Back together": 10.2 s left, a roll of 135 degrees needing 11.8 s.
      const step = leaveForStop(moment({ leftMs: 10_248, rollMs: 11_760 }));
      expect(step).toEqual({ way: 'dissolve' });
    });

    it('flies a roll that fits to within LEAVE_SLACK, and dissolves one just past it', () => {
      const fits = LONGEST_CALM_MS / LEAVE_SLACK;
      expect(leaveForStop(moment({ leftMs: 5990, rollMs: fits - 100 }))).toEqual({
        way: 'fly',
        ms: 5990,
      });
      expect(leaveForStop(moment({ leftMs: 5990, rollMs: fits }))).toEqual({ way: 'dissolve' });
    });

    it('dissolves a move whose need could not be worked out', () => {
      expect(leaveForStop(moment({ rollMs: Number.NaN }))).toEqual({ way: 'dissolve' });
    });
  });

  describe('once the craft stops racing', () => {
    it('dissolves to a craft the steady view cannot see, rather than show a ring with no craft', () => {
      // Gemini 12's trip into "Docked": 9 s left, Gemini behind Earth as fast forward ends.
      const step = leaveForStop(
        moment({ leftMs: 9072, rollMs: 5900, racing: false, hidden: true }),
      );
      expect(step).toEqual({ way: 'dissolve' });
    });

    it('does not mind where the true place is while the stand-in still glides on the ring', () => {
      expect(leaveForStop(moment({ hidden: true }))).toEqual({ way: 'wait' });
    });
  });
});

describe('calmFits', () => {
  it('lets the move back to the chase as it follows its craft fly where its roll fits in it', () => {
    // Apollo 11's trip into "Back together": a 6 s move, its turn and roll needing 3.8 s.
    expect(calmFits(3770, LONGEST_CALM_MS)).toBe(true);
  });

  it('turns down a move back whose roll needs more than the longest calm move', () => {
    // Gemini 12's trip into "Docked": a 6 s move rolling 99 degrees, needing 8.6 s.
    expect(calmFits(8600, LONGEST_CALM_MS)).toBe(false);
  });
});

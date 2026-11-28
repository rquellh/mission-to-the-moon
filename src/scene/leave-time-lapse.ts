/**
 * Leaving the ship view's steady view of a time-lapse for a tour's stop.
 *
 * On a tour's trip the ship view leaves its steady view of the ring for the
 * chase, in one calm move (Stage.leavesForStop, Stage.setFastView). A calm
 * move swings round the body with its up carried along its line of sight,
 * and rolls only to make up what that leaves short of the chase's up; it
 * needs time for that roll and for its turn, at no more than Stage's
 * CALM_ROLL_DEG_PER_S and CALM_TURN_DEG_PER_S. It was given whatever time was
 * left before the stop instead, and never more than CALM_MOVE_MAX_MS. In low
 * Earth orbit a craft goes a quarter of the way round or more in a short
 * time-lapse, and the chase's horizon then stands far from the steady view's:
 * the roll left to make was 70 to 165 degrees, which needs 6 to 14 seconds at
 * the calm limits. Where the time-lapse ended late in a short trip (Gemini 6A,
 * Gemini 10) the move had 3 to 4 seconds, and where it ended early (Gemini
 * 12, Apollo 15's rendezvous) the longest calm move, 6: the picture rolled at
 * 30 to 65 degrees a second while the horizon swung through 90 degrees and
 * more. And where the time-lapse ended with the craft behind the body from
 * the steady view, the picture showed a ring and a body with no craft for
 * about three seconds before the move out swung round to it.
 *
 * So the way out is chosen here: a calm flight where its turn and roll fit in
 * the time it would be flown, and a dissolve where they do not. The dissolve
 * (Stage.cutsForStop) cuts to the chase as the craft stops racing, its
 * stand-in fading out on the ring, so the picture never shows a ring or a
 * body with no craft while it is up.
 */

/**
 * A move flown in this share of the time its turn and roll need at the calm
 * limits, or more, still keeps to them closely enough: at most about 20
 * degrees a second of roll and 61 of turn, where the eye picks out a roll and
 * check.py marks a turn. Apollo 11's moves out of a time-lapse that fly are
 * flown in 1.6 to 4 times the time they need.
 */
export const LEAVE_SLACK = 0.9;

/** True when a calm move whose turn and roll need `rollMs` at the calm limits keeps to them flown in `ms` (see LEAVE_SLACK). */
export function calmFits(rollMs: number, ms: number): boolean {
  return rollMs * LEAVE_SLACK <= ms;
}

/** Where a tour's trip is, for leaving the ship view's steady view (see leaveForStop). */
export interface LeaveMoment {
  /** Milliseconds until the clock stops at the stop. */
  readonly leftMs: number;
  /**
   * How long the calm move from the camera now to the chase as it will be at
   * the stop takes, as planned (Stage.calmMs): from the shortest camera move
   * to the longest calm move, in milliseconds.
   */
  readonly needMs: number;
  /** How long that move's turn and roll alone need at the calm limits, with no bound, in milliseconds. */
  readonly rollMs: number;
  /** The shortest a camera move takes, in milliseconds (CAMERA_MOVE_MS). */
  readonly shortestMs: number;
  /** True while the craft followed still races round its body (in fast forward, drawn as a stand-in). */
  readonly racing: boolean;
  /** True when the craft followed, at its true place, cannot be seen from the camera now: behind a body, or out of the clear area. */
  readonly hidden: boolean;
}

/** What the ship view does about leaving its steady view for the stop ahead (see leaveForStop). */
export type LeaveStep =
  | { readonly way: 'wait' }
  | { readonly way: 'fly'; readonly ms: number }
  | { readonly way: 'dissolve' };

/**
 * What the ship view does now about leaving its steady view for the stop:
 * `wait` (hold it, and set off later), `fly` (set off now on a calm move of
 * `ms` milliseconds, which comes to rest as the clock stops) or `dissolve`
 * (hold it until the craft stops racing, then dissolve to the chase). The
 * move sets off once the stop is within its planned length, and is flown in
 * the time left then, never in less than the shortest move. It is flown only
 * if its turn and roll fit in that time (see calmFits); one that cannot fit
 * is known as soon as the steady view is reached, and dissolves. A craft that
 * has stopped racing where the steady view cannot see it is not waited for.
 */
export function leaveForStop(moment: LeaveMoment): LeaveStep {
  if (!moment.racing && moment.hidden) return { way: 'dissolve' };
  const ms = Math.max(Math.min(moment.leftMs, moment.needMs), moment.shortestMs);
  if (!calmFits(moment.rollMs, ms)) return { way: 'dissolve' };
  if (moment.leftMs > moment.needMs) return { way: 'wait' };
  return { way: 'fly', ms };
}

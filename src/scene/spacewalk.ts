/**
 * The ship view's spacewalk close-up: while the craft it follows is on a
 * spacewalk, from its hatch opening to its closing (an astronaut outside or
 * standing in the hatch, or the hatch open with no one out yet or any more;
 * see hatchOpenIn in vehicles.ts), it is drawn larger, from more to the side,
 * centered on the spacewalk (see Stage.updateFleet). How far it is drawn so,
 * from 0 to 1, is worked out here, frame by frame.
 *
 * As the clock plays (Explore) it comes in when the hatch opens and goes when
 * it is shut, easing in real time. A guided tour's stop rests on its event,
 * and its event can be the hatch opening, the astronaut coming out or going
 * back in, or the hatch shutting. Eased from there, the close-up came after
 * the clock had stopped: at a stop where an astronaut goes outside the
 * picture swung for a second or two (the camera turning at up to 137 degrees
 * a second, the craft growing from about 40 to 560 pixels), and at the stop
 * where they are back inside the craft shrank to a dot with them still
 * outside, never seen going in. So on a tour's trip to a stop on a spacewalk,
 * the close-up comes in over the trip's last seconds and is all there as the
 * clock stops; the hatch then opens, or the astronaut comes out, under the
 * stop's own card. And at a stop the clock came to rest on, the close-up
 * stays until the stop is left, so the astronaut is seen going back in and
 * the hatch shutting; it then eases out. Counted from the first astronaut
 * out, as it was, the stops where the hatch opens or is shut again (Gemini
 * 4's "The hatch opens" and "The stubborn hatch") showed the craft 35 to 80
 * pixels long, its hatch too small to see.
 */

import type { Quaternion, Vector3 } from 'three';
import { easeInOutCubic } from './tween';

/** How quickly the close-up comes and goes as the clock plays, in seconds of real time (at once on a leap of the clock or under reduced motion). */
export const SPACEWALK_SECONDS = 0.7;

/**
 * On a guided tour the close-up goes out over this many seconds of real time
 * (leaving a stop it was held at, or on a trip where the spacewalk ends on
 * the way), or by the time the clock is due at the stop ahead if that is
 * sooner, but never faster than it came in. Out over the 2.5 seconds it comes
 * in by, the camera turned at up to 32 degrees a second and rolled at up to
 * 22 leaving Gemini 4's "The stubborn hatch" (Gemini 9A, 11 and 12 alike);
 * and a spacewalk that ended on the way went out over SPACEWALK_SECONDS,
 * rolling at up to 23 (Gemini 10 after "Throwing out the spacewalk gear",
 * Apollo 9 after "Spacewalk ends").
 */
export const SPACEWALK_LEAVE_SECONDS = 5;

/**
 * A clock at rest within this many mission seconds of a tour's stop ahead has
 * come to rest on it (a stop rests on its event, which a trip reaches by a
 * small seek at most).
 */
const ARRIVED_SECONDS = 1;

/** A spacewalk under way this many mission seconds before a tour's stop, and over at it, ends there (see walkAtStop). */
const ENDS_BEFORE_SECONDS = 1e-3;

/** The shapes of a craft, as its model (ShipModel) has them, for what a stop's close-up is for. */
export interface WalkShapes {
  /** Index of the shape in force at a mission time, or -1 before the first. */
  shapeAt(time: number): number;
  /** True when that shape has a hatch open (see hatchOpenIn in vehicles.ts). */
  hatchOpen(index: number): boolean;
}

/**
 * The shape whose spacewalk a tour's stop at mission time `at` is seen close
 * up for: the one there, when its hatch is open; else the one just before,
 * when the hatch shuts at the stop (so the astronaut is seen back inside, and
 * the hatch shutting, under the stop's card); else -1, for none.
 */
export function walkAtStop(shapes: WalkShapes, at: number): number {
  const there = shapes.shapeAt(at);
  if (shapes.hatchOpen(there)) return there;
  const before = shapes.shapeAt(at - ENDS_BEFORE_SECONDS);
  return shapes.hatchOpen(before) ? before : -1;
}

/** The close-up as it is drawn, kept from frame to frame. */
export interface CloseUp {
  /** How far it is drawn close up, 0 to 1. */
  level: number;
  /** Where it is heading now: 1 or 0, or held where it is. */
  wanted: number;
  /** On a trip to a stop on a spacewalk: when its ease in began and is to end (frame time, ms), and from what level; NaN when none. */
  rampMs: number;
  rampEndMs: number;
  rampFrom: number;
  /** The mission time of the tour's stop ahead, as last seen; NaN when none. */
  stopAt: number;
  /** Held at a tour's stop the clock came to rest on, until the stop is left. */
  held: boolean;
  /** Going out on a tour (see SPACEWALK_LEAVE_SECONDS): when its ease out began and is to end (frame time, ms), and from what level; NaN when not. */
  leaveMs: number;
  leaveEndMs: number;
  leaveFrom: number;
  /** False until the first frame (a link that opens during a spacewalk shows it at once). */
  primed: boolean;
}

/** A close-up not drawn. */
export function closeUpAtRest(): CloseUp {
  return {
    level: 0,
    wanted: 0,
    rampMs: Number.NaN,
    rampEndMs: Number.NaN,
    rampFrom: 0,
    stopAt: Number.NaN,
    held: false,
    leaveMs: Number.NaN,
    leaveEndMs: Number.NaN,
    leaveFrom: 0,
    primed: false,
  };
}

/** What the close-up needs to know about one frame. */
export interface CloseUpFrame {
  /** Frame time, ms (performance.now's clock, as Stage.expectStop's). */
  nowMs: number;
  /** Real seconds since the last frame. */
  dt: number;
  /** The mission time now. */
  time: number;
  /** True while the clock runs. */
  playing: boolean;
  /** True when the clock leapt this frame (a seek: a skip, Back, a step to an event). */
  leapt: boolean;
  reducedMotion: boolean;
  /** True while the ship view shows its craft at its true place (not another view, not its time-lapse). */
  shown: boolean;
  /** True when that craft is on a spacewalk now: its hatch open (see hatchOpenIn in vehicles.ts). */
  walking: boolean;
  /**
   * The tour's stop ahead (see Stage.expectStop), while the clock runs toward
   * it in the ship view: its mission time, when the close-up is to be all
   * there (frame time, ms: by the time the clock is due there, less what the
   * model's own easing to its size needs), and whether the craft followed
   * then is on a spacewalk there, or until it gets there (the hatch shuts at
   * the stop; see walkAtStop); false when the ship view will follow another
   * craft there. Null when there is none.
   */
  stop: { at: number; readyMs: number; walks: boolean } | null;
  /**
   * On a tour's trip whose stop ahead the ship view follows another craft at
   * (so `stop` is null): when the clock is due there, as `stop.readyMs`. A
   * close-up going out is gone by then. NaN, or left out, when none.
   */
  tripReadyMs?: number;
}

/**
 * Step the close-up to this frame, and return its level. On a trip to a stop
 * on a spacewalk it comes in over the `leadSeconds` before it is to be all
 * there (or from when the stop is told, if that is later, or from when the
 * spacewalk begins on the way, if that is sooner), linear in level, which
 * the close-up eases again, so it starts and ends at rest; leaving a stop it
 * was held at, or where the spacewalk ends on the way, it goes out the same
 * way over SPACEWALK_LEAVE_SECONDS.
 */
export function stepCloseUp(closeUp: CloseUp, frame: CloseUpFrame, leadSeconds: number): number {
  const wasHeld = closeUp.held;
  const arriving = settleHold(closeUp, frame);

  const target = frame.walking ? 1 : 0;
  // A leap of the clock shows the close-up as it is then, at once; one that leaves a stop held
  // close up eases out of it, as Next does.
  const atOnce = !closeUp.primed || frame.reducedMotion || (frame.leapt && !wasHeld);
  closeUp.primed = true;
  const eased = atOnce
    ? target
    : closeUp.level + (target - closeUp.level) * (1 - Math.exp(-frame.dt / SPACEWALK_SECONDS));

  const ramp = rampIn(closeUp, frame, leadSeconds, atOnce, eased);
  let level = goOut(closeUp, frame, leadSeconds, atOnce, target, ramp.level);
  // Held at a stop, or on the way to one on a spacewalk: never less close up than it is (an
  // astronaut going back in, or the hatch shutting, is seen from it, and a spacewalk still under
  // way has no move at all).
  const holds = closeUp.held || arriving || (frame.stop?.walks === true && !atOnce && frame.shown);
  if (holds) level = Math.max(level, closeUp.level);

  closeUp.wanted = ramp.ramping ? 1 : holds ? Math.max(target, closeUp.level) : target;
  if (Math.abs(level - closeUp.wanted) < 0.002) level = closeUp.wanted;
  closeUp.level = Math.min(1, Math.max(0, level));
  return closeUp.level;
}

/**
 * Let go of a stop the close-up was held at, once the stop is left, and hold
 * it at the stop a trip was heading for as the clock comes to rest there.
 * Returns true while the clock is arriving at that stop, still close up.
 */
function settleHold(closeUp: CloseUp, frame: CloseUpFrame): boolean {
  // Left: the clock plays again (Next), leaps (Back, a seek), or the view changes.
  if (closeUp.held && (frame.playing || frame.leapt || !frame.shown)) {
    closeUp.held = false;
    if (frame.shown) startLeave(closeUp, frame);
  }
  // Coming to rest on the stop a trip was heading for, still close up: held there.
  let arriving = false;
  if (frame.stop) closeUp.stopAt = frame.stop.at;
  else if (!Number.isNaN(closeUp.stopAt)) {
    const near = Math.abs(frame.time - closeUp.stopAt) < ARRIVED_SECONDS;
    arriving = near && !frame.leapt && frame.shown && closeUp.level > 0;
    if (!frame.playing && arriving) closeUp.held = true;
    // Kept for a frame the clock reaches the stop still running, as it pauses there.
    if (!arriving || !frame.playing) closeUp.stopAt = Number.NaN;
  }
  return arriving;
}

/** The close-up's level this frame after its ramp in, and whether that ramp is still under way. */
interface Ramp {
  level: number;
  ramping: boolean;
}

/**
 * On a trip to a stop on a spacewalk: all of the close-up there as the clock
 * stops. It comes in over the lead, or from when the spacewalk begins on the
 * way if that is sooner (Gemini 4's did, with its pilot standing in the
 * hatch, before its open hatch counted), done by the stop; one that begins a
 * long way off brings it in over the lead from then. `level` is the level
 * eased so far this frame; with no such trip it is kept and the ramp cleared.
 */
function rampIn(
  closeUp: CloseUp,
  frame: CloseUpFrame,
  leadSeconds: number,
  atOnce: boolean,
  level: number,
): Ramp {
  const stop = frame.stop;
  let ramped = level;
  let ramping = false;
  if (stop && stop.walks && !atOnce && frame.shown) {
    const left = stop.readyMs - frame.nowMs;
    const due = left <= leadSeconds * 1000 || frame.walking;
    if (Number.isNaN(closeUp.rampMs) && closeUp.level < 1 && due) {
      closeUp.rampMs = frame.nowMs;
      closeUp.rampEndMs =
        left <= 2 * leadSeconds * 1000 ? stop.readyMs : frame.nowMs + leadSeconds * 1000;
      closeUp.rampFrom = closeUp.level;
    }
    if (!Number.isNaN(closeUp.rampMs)) {
      const span = closeUp.rampEndMs - closeUp.rampMs;
      const share = span > 0 ? Math.min(1, Math.max(0, (frame.nowMs - closeUp.rampMs) / span)) : 1;
      ramped = closeUp.rampFrom + (1 - closeUp.rampFrom) * share;
      ramping = share < 1;
    }
  } else {
    closeUp.rampMs = Number.NaN;
  }
  return { level: ramped, ramping };
}

/**
 * On a tour's trip (to a stop of this craft's or another's), a spacewalk that
 * ends on the way goes out as calmly as one left at a stop; going out, it is
 * done by the time the clock is due at the stop ahead if that is sooner, but
 * no faster than it came in. Returns the level this frame, from `level` so far.
 */
function goOut(
  closeUp: CloseUp,
  frame: CloseUpFrame,
  leadSeconds: number,
  atOnce: boolean,
  target: number,
  level: number,
): number {
  const stop = frame.stop;
  const tripReadyMs = stop ? stop.readyMs : (frame.tripReadyMs ?? Number.NaN);
  const ends =
    !Number.isNaN(tripReadyMs) &&
    stop?.walks !== true &&
    target < 1 &&
    closeUp.wanted >= 1 &&
    closeUp.level > 0 &&
    Number.isNaN(closeUp.leaveMs) &&
    !atOnce &&
    frame.shown;
  if (ends) startLeave(closeUp, frame);
  if (Number.isNaN(closeUp.leaveMs)) return level;
  if (!Number.isNaN(tripReadyMs)) {
    const soonest = closeUp.leaveMs + leadSeconds * 1000;
    closeUp.leaveEndMs = Math.min(closeUp.leaveEndMs, Math.max(soonest, tripReadyMs));
  }
  const share = (frame.nowMs - closeUp.leaveMs) / (closeUp.leaveEndMs - closeUp.leaveMs);
  if (share >= 1 || target >= 1 || frame.reducedMotion || !frame.shown) {
    closeUp.leaveMs = Number.NaN;
    return share >= 1 && target < 1 ? target : level;
  }
  return closeUp.leaveFrom * (1 - Math.max(0, share));
}

/**
 * The cut of a dissolve out of a tour's time-lapse to the chase, with the
 * picture dark (see Stage.stepDissolve): when the stop ahead is on a spacewalk
 * (`stopWalks`), the close-up is all there at once, as one that has come in
 * for that stop, so the picture fades in on it at rest. Coming in after the
 * fade, it was squeezed into the second or so left before the stop: the view
 * swung at about 43 degrees a second into Gemini 4's "The hatch opens", and
 * the craft went on growing by 7 to 14 percent after the clock stopped at
 * stops of Gemini 10, 11 and 12. Returns true when it came in; with no
 * spacewalk at the stop it does nothing.
 */
export function closeUpAtCut(closeUp: CloseUp, nowMs: number, stopWalks: boolean): boolean {
  if (!stopWalks) return false;
  closeUp.level = 1;
  closeUp.wanted = 1;
  // A ramp in for the stop, done: it keeps the close-up framed for the stop's spacewalk (see stepWalk).
  closeUp.rampMs = nowMs;
  closeUp.rampEndMs = nowMs;
  closeUp.rampFrom = 0;
  closeUp.leaveMs = Number.NaN;
  closeUp.held = false;
  closeUp.primed = true;
  return true;
}

/** Begin going out from where the close-up is now, over SPACEWALK_LEAVE_SECONDS at most. */
function startLeave(closeUp: CloseUp, frame: CloseUpFrame): void {
  closeUp.leaveMs = frame.nowMs;
  closeUp.leaveEndMs = frame.nowMs + SPACEWALK_LEAVE_SECONDS * 1000;
  closeUp.leaveFrom = closeUp.level;
}

/**
 * Turn a direction in the chase's frame toward a spacewalk's view by a
 * close-up drawn `walk` of the way: by none of `full` (the turn from the
 * chase's usual direction to the spacewalk's) at 0 and all of it at 1, eased
 * as the close-up is; or back again (`undo`). The chase's own direction is
 * kept without it, so the turn is made once and undone as the close-up goes,
 * and a visitor's turn of the camera is kept through a spacewalk. `scratch`
 * is room to work the turn out in.
 */
export function turnForWalk(
  direction: Vector3,
  full: Quaternion,
  walk: number,
  scratch: Quaternion,
  undo = false,
): Vector3 {
  if (walk <= 0) return direction;
  scratch.identity().slerp(full, easeInOutCubic(Math.min(1, walk)));
  if (undo) scratch.invert();
  return direction.applyQuaternion(scratch);
}

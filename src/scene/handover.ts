/**
 * Handing the ship view from one craft to another far off.
 *
 * The ship view follows one craft, and which one changes with the story (see
 * Stage.followedAt): on Gemini 8, 10, 11 and 12 a target flies first and the
 * crew's Gemini lifts off later, from a pad hundreds of kilometers from the
 * target. Made as the clock reached the crew's liftoff, that change came as
 * the guided tour stopped there: with the clock stopped and the card already
 * on "Liftoff", the camera flew a second and a half across Earth from the
 * target to the pad, Earth swelling from a fifth of the picture to most of it.
 * So a change to a craft far off is made where the picture is already cut:
 * on a tour's trip, on the way to the stop, at the end of the time-lapse or
 * in time before the stop; anywhere else (Explore, a skip), through a
 * dissolve rather than a flight. Two craft side by side (a lander and its
 * mother ship as they part or dock) are not far: the chase changes craft as
 * it always has. A craft handed over before it lifts off is drawn waiting
 * on its pad (see waitsOnPad).
 */

/**
 * Two craft at least this far apart (in Earth radii, at the scale drawn) are
 * far for a change of the craft the ship view follows. Well above the
 * distance at which the change moves the camera at all (Stage's
 * HANDOVER_DISTANCE, 0.02), and below the nearest far change there is: Gemini
 * 10's Agena is 0.07 from the crew's pad at their liftoff at true scale (0.31
 * at readable scale; Gemini 8, 11 and 12 are 0.08 to 0.34). A lander and its
 * mother ship are side by side whenever the ship view changes between them.
 */
export const HANDOVER_FAR_RADII = 0.05;

/**
 * On a tour's trip with no time-lapse to hide it, the dissolve to the craft
 * the stop is about ends at least this long before the clock stops there, so
 * the stop arrives on a picture already at rest.
 */
export const HANDOVER_SETTLED_MS = 1000;

/** True when two craft this far apart, in Earth radii, are far for a change of the craft followed. */
export function farApart(distance: number): boolean {
  return distance >= HANDOVER_FAR_RADII;
}

/** Where a tour's trip is, for a change of craft at its stop (see handOverStep). */
export interface HandOverMoment {
  /** Milliseconds until the clock stops at the stop. */
  readonly leftMs: number;
  /** How long the dissolve takes, out and back in, in milliseconds. */
  readonly dissolveMs: number;
  /** True while the ship view shows its steady view of a time-lapse, or is on its way there. */
  readonly timeLapse: boolean;
  /** True while the craft followed now races round its body too fast to draw (in fast forward). */
  readonly racing: boolean;
}

/**
 * What the ship view does now about a far change of craft at a tour's stop
 * ahead: `wait` (follow the craft as usual for now), `hold` (keep the
 * time-lapse's steady view, and move it nowhere, until its craft stops
 * racing) or `dissolve` (dissolve to the craft the stop is about now). Under
 * a time-lapse the dissolve comes as the craft stops racing, as the picture
 * leaves the steady view anyway; with none, in time for it to end
 * HANDOVER_SETTLED_MS before the stop. Either way, no later than that.
 */
export function handOverStep(moment: HandOverMoment): 'wait' | 'hold' | 'dissolve' {
  const due = moment.leftMs <= moment.dissolveMs + HANDOVER_SETTLED_MS;
  if (moment.timeLapse) return moment.racing && !due ? 'hold' : 'dissolve';
  return due ? 'dissolve' : 'wait';
}

/** A craft the ship view may look at on its pad (see waitsOnPad). */
export interface PadMoment {
  /** True while the ship view is shown. */
  readonly shipView: boolean;
  /** True when the ship view chases this craft because it was handed to it before the clock got there (Stage.handOverEarly). */
  readonly handedOver: boolean;
  /** True once its path has begun (a craft exists only from its path's first moment). */
  readonly flying: boolean;
  /** True while the clock is before its liftoff from a pad. */
  readonly beforeLiftoff: boolean;
}

/**
 * Whether a craft is drawn standing on its pad before its path begins: only
 * the one the ship view was handed to early, and only in the ship view. A
 * craft exists only from its liftoff, so after the dissolve to Gemini 8's
 * pad on the trip into "Liftoff" the picture showed an empty pad for about
 * two seconds, the rocket appearing with the card. Drawing every craft not
 * yet launched would put a second rocket, or a dot, beside the target's own
 * launch, and markers in the Earth and journey views.
 */
export function waitsOnPad(moment: PadMoment): boolean {
  return moment.shipView && moment.handedOver && !moment.flying && moment.beforeLiftoff;
}

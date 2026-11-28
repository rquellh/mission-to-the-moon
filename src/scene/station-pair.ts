/**
 * Two craft drawn side by side in the ship view (see Stage.pairNow and
 * Stage.updateFleet): which side of a craft the other one sits on, how a
 * craft that arrives to keep station beside the one the ship view follows
 * comes into the picture, and when one of two is drawn from the other's
 * place (see ridesPartner).
 *
 * The side. Keeping station without docking, the other craft is drawn off the end of
 * the followed one that its shape says meets a partner (its nose, see
 * ShipModel.faceOf), facing it. On Gemini 6A's tour, at "Apart for the
 * night", Gemini VI-A turned blunt end forward while Gemini VII was beside
 * it: the end that "meets a partner" changed ends with the turn, so Gemini
 * VII jumped from ahead of the craft to behind it in one frame, while the
 * craft itself turned slowly. In the real flight Gemini VII stayed put and
 * Gemini VI-A turned in place. So a shape that differs from the one before
 * only by having turned end for end, taken while the pair is together, does
 * not move the other craft: it stays on the side it was on, and only the
 * turning craft's model turns (see pairFace).
 *
 * An arrival. A craft that closes in on the followed one with no pair to
 * draw it (Gemini VI-A's terminal phase is a `burn` straight into `station`)
 * is a companion at its true place until the pair forms, and that place is
 * a few pixels from the followed craft: its small model was drawn on top of
 * the followed one, then leapt a couple of hundred pixels out as the pair
 * began to form, along a direction that means nothing at that distance. Now
 * it is not drawn while its place on screen lies within the followed craft's
 * outline (see hiddenByOutline), and as the pair forms it fades in at the
 * place it will rest, easing a short way in (see arrivalStep), rather than
 * being carried out from under the other craft. A craft already seen coming
 * in from farther out than where it will rest keeps its way in (see
 * appearsBeside).
 */
import { smoothstep } from '../sim/vec.ts';
import type { ShipFace } from './vehicles';

/** What pairFace and outlineMeters read of a craft's shapes (ShipModel has them all). */
export interface ShapeHistory {
  /** Mission time a shape begins. */
  shapeTime(index: number): number;
  shapeParts(index: number): readonly string[];
  shapeLayout(index: number): string | undefined;
  /** The middle of a shape's body and its length along the long axis, in meters from its point on the path. */
  shapeMiddle(index: number): number;
  shapeLength(index: number): number;
  faceOf(index: number): ShipFace;
}

/** True when shape `index` differs from the one before it only by having turned end for end. */
export function turnedOnly(model: ShapeHistory, index: number): boolean {
  if (index < 1) return false;
  const face = model.faceOf(index);
  const before = model.faceOf(index - 1);
  if (face.axis !== 'forward' || before.axis !== 'forward' || face.sign === before.sign)
    return false;
  if (model.shapeLayout(index) !== model.shapeLayout(index - 1)) return false;
  const parts = model.shapeParts(index);
  const was = model.shapeParts(index - 1);
  return parts.length === was.length && parts.every((part, i) => part === was[i]);
}

/**
 * The end of a craft that meets its partner in a pair, in shape `index`: the
 * shape's own (faceOf), unless the craft came to that shape after `since`
 * (mission time, when the pair began to form) by turning end for end and
 * nothing else. Then it is the side the shape before those turns faced, as
 * far out as the turned shape reaches on that side, so the partner stays
 * where it was while the model turns.
 */
export function pairFace(model: ShapeHistory, index: number, since: number): ShipFace {
  const face = model.faceOf(index);
  let k = index;
  while (k > 0 && model.shapeTime(k) > since && turnedOnly(model, k)) k -= 1;
  const sign = model.faceOf(k).sign;
  if (k === index || sign === face.sign) return face;
  const middle = model.shapeMiddle(index);
  const half = model.shapeLength(index) / 2;
  return { axis: 'forward', sign, distance: Math.max(0, sign > 0 ? middle + half : half - middle) };
}

/** How far a craft's body reaches from its point on the path along its long axis, in meters: the radius of its outline. */
export function outlineMeters(model: ShapeHistory, index: number): number {
  return Math.abs(model.shapeMiddle(index)) + model.shapeLength(index) / 2;
}

/**
 * Pixels beyond the followed craft's outline over which a companion comes
 * into sight: about the size of a small companion model, so one whose place
 * is just outside the outline does not overlap it at full strength.
 */
export const OUTLINE_CLEAR_PX = 18;

/**
 * How much of a companion is hidden because its place on screen lies within
 * the followed craft's outline, 0 to 1: all of it within `outlinePixels` of
 * the followed craft's place (`apartPixels` is how far it is), none beyond
 * OUTLINE_CLEAR_PX more, eased between, so one that crosses the edge fades
 * rather than pops.
 */
export function hiddenByOutline(apartPixels: number, outlinePixels: number): number {
  const s = Math.min(1, Math.max(0, (apartPixels - outlinePixels) / OUTLINE_CLEAR_PX));
  return 1 - smoothstep(s);
}

/**
 * Whether a craft arriving to keep station appears at its place beside the
 * followed one, fading in there as the pair forms, rather than being seen
 * coming in: true when, as the pair began to form, it was nearer the
 * followed craft on screen (`realPixels`) than the place it will rest
 * (`restPixels`). Carried out from its true place, it would leap out from
 * under the followed craft.
 */
export function appearsBeside(realPixels: number, restPixels: number): boolean {
  return realPixels < restPixels;
}

/** How much farther out than its resting place an appearing craft begins, as a share of that distance. */
export const ARRIVAL_EASE_SHARE = 0.2;

/**
 * The share of the pair's forming by which an appearing craft is fully in
 * sight. A stop can rest while a pair forms: Gemini 9A's "The jaws are
 * open", about the target it arrives at, rests halfway through, and a fade
 * over the whole forming left the target at half strength there.
 */
export const ARRIVAL_SEEN_SHARE = 0.5;

/** Where and how an appearing craft is drawn as its pair forms (see arrivalStep). */
export interface ArrivalStep {
  /** Its distance from the followed craft, as a share of the resting distance. */
  readonly reach: number;
  /** How opaque its model is, 0 to 1. */
  readonly opacity: number;
}

/**
 * Where and how an appearing craft is drawn as its pair forms (`arranged`, 0
 * to 1, already eased): its reach eases in from 1 + ARRIVAL_EASE_SHARE over
 * the whole forming, and it fades in from nothing over the first
 * ARRIVAL_SEEN_SHARE of it. At 1 it is where and as the pair then keeps it.
 */
export function arrivalStep(arranged: number): ArrivalStep {
  const a = Math.min(1, Math.max(0, arranged));
  const seen = Math.min(1, a / ARRIVAL_SEEN_SHARE);
  return { reach: 1 + ARRIVAL_EASE_SHARE * (1 - a), opacity: smoothstep(seen) };
}

/**
 * The share of the pair's forming over which an appearing craft that can
 * be seen at its own place as the forming begins fades out there, before
 * it fades in beside the followed craft (see clearingStep).
 */
export const ARRIVAL_CLEAR_SHARE = 0.25;

/** How visible an appearing craft must be at its own place as its pair begins to form to fade out there first (see clearingStep). */
export const ARRIVAL_SEEN_LEVEL = 0.02;

/** How an appearing craft is drawn as its pair forms (see clearingStep). */
export interface ClearingStep extends ArrivalStep {
  /** How much of what showed at its own place still shows there, 1 to 0; while above 0 it is drawn there, not beside. */
  readonly left: number;
}

/**
 * How an appearing craft is drawn as its pair forms (`arranged`, 0 to 1),
 * given whether it `clears` its own place first: whether it could be seen
 * there as the forming began. A craft one model can show in only one place,
 * so one seen at its own place fades out there over ARRIVAL_CLEAR_SHARE of
 * the forming (`left` 1 to 0), and only then appears beside the followed
 * craft (see arrivalStep, over the rest of the forming). Leaving Gemini 11's
 * stop 18 the Agena, a speck below the capsule, was cut off as the second
 * rendezvous's pair began to form and faded in beside it: two appearances,
 * the first cut. One unseen at its own place (inside the followed craft's
 * outline: Gemini 6A, 7, 9A) appears beside it from the start, as before.
 */
export function clearingStep(arranged: number, clears: boolean): ClearingStep {
  const a = Math.min(1, Math.max(0, arranged));
  if (!clears) return { left: 0, ...arrivalStep(a) };
  const out = Math.min(1, a / ARRIVAL_CLEAR_SHARE);
  const left = 1 - smoothstep(out);
  return { left, ...arrivalStep((a - ARRIVAL_CLEAR_SHARE) / (1 - ARRIVAL_CLEAR_SHARE)) };
}

/**
 * Whether one of a pair is drawn from its partner's place (see
 * Stage.pairPose): only while the two are drawn together at all (`arranged`
 * above 0, which includes the moments around a docking or an undocking), and
 * only one with no stand-in of its own whose partner has one. The two are in
 * one orbit then, and the one without a ring would be drawn racing round the
 * body at its true place. A target and the crew's craft are a pair whenever
 * the target has its own shape next to a docking or undocking, however far
 * apart they are: after Gemini 8's undocking the capsule, floating on the
 * sea, was drawn riding the Agena's stand-in round Earth, off the picture,
 * while the camera stayed on the sea. Each is now drawn from its own place.
 */
export function ridesPartner(arranged: number, standIn: boolean, partnerStandIn: boolean): boolean {
  return arranged > 0 && !standIn && partnerStandIn;
}

/**
 * Whether one of a pair fades with its partner as the partner's stand-in
 * hands back to its true place (see Stage.opacityOf): only while the two are
 * drawn together at all, as one is drawn from the other's place only then.
 */
export function dipsWithPartner(arranged: number): boolean {
  return arranged > 0;
}

/**
 * Whether a target and the crew's craft are drawn as a pair round their
 * dockings and undockings (see Stage.pairNow), given whether every one of
 * those moments is `over` and how far the target has gone over to its own
 * place since the two let go after the last one (`release`, 0 to 1, see
 * releaseAfter). While a docking or undocking lies ahead they are, as they
 * always were: the target is drawn as a model however far it is, and comes
 * in from its own place (an Apollo lander from its undocking to its
 * redocking, through its time on the Moon). Once the two have let go after
 * their last moment and the target has gone over to its own place, they
 * are not: the target was still drawn as a model and pushed out to its
 * place beside the craft, along the line between the two as drawn. In a
 * time-lapse both are stand-ins on rings drawn nearly on top of each other,
 * so that line pointed anywhere: after Gemini 11 let its Agena go ahead,
 * the Agena was thrown to one side of the capsule and the other, about 450
 * pixels apart, twice a second for five seconds. Let go, the target is
 * drawn from its own place, as any craft not in a pair is: a model near the
 * craft, a dot far off, unseen within the craft's outline.
 */
export function pairedRoundMoment(over: boolean, release: number): boolean {
  return !over || release < 1;
}

/**
 * Story seconds over which a target let go after its last docking or
 * undocking goes over to its own place (see releaseAfter): long enough to
 * be seen fading and drawing in, not a cut.
 */
export const RELEASE_STORY_SECONDS = 0.75;

/**
 * How far a target has gone over to its own place `story` story seconds
 * after the two finished letting go after their last moment, 0 to 1: none
 * until then, so a stop resting while they let go (Gemini 10's "Letting
 * go") shows it as before. Drawn over at once as the pair ended, the Agena
 * leaving that stop, at full strength 115 pixels from the capsule, was
 * gone the next frame, hidden within the capsule's outline.
 */
export function releaseAfter(story: number): number {
  const s = Math.min(1, Math.max(0, story / RELEASE_STORY_SECONDS));
  return smoothstep(s);
}

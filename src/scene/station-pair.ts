/**
 * Two craft drawn side by side in the ship view (see Stage.pairNow and
 * Stage.updateFleet): which side of a craft the other one sits on.
 *
 * Keeping station without docking, the other craft is drawn off the end of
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
 */
import type { ShipFace } from './vehicles';

/** What pairFace reads of a craft's shapes (ShipModel has them all). */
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

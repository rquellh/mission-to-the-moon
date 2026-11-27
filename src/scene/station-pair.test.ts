/**
 * Two craft side by side in the ship view: which side of a craft the other
 * sits on. On Gemini 6A's tour, at "Apart for the night", Gemini VI-A turns
 * blunt end forward with Gemini VII beside it; the side Gemini VII sits on
 * used to be read afresh from VI-A's turned shape, so it jumped from ahead
 * of the craft to behind it in one frame. Read from the real vehicle files
 * of Gemini 6A and Gemini 7.
 */
import { describe, expect, it } from 'vitest';
import { vehicle as gemini6aVehicle } from '../content/missions/gemini-6a/vehicle.ts';
import { vehicle as gemini7Vehicle } from '../content/missions/gemini-7/vehicle.ts';
import { elapsedToSeconds } from '../content/types.ts';
import type { VehicleChange } from '../content/vehicle-types.ts';
import { pairFace, turnedOnly, type ShapeHistory } from './station-pair.ts';

/** A Gemini's body length in the model, meters (any length does: the side is what is tested). */
const GEMINI_LENGTH = 5.8;

/**
 * One ship's shapes from its vehicle changes, with the faces the scene's
 * model gives them: a Gemini in orbit meets a partner with its nose, ahead
 * along its travel (+1), or behind it (-1) when it flies blunt end first.
 * Each shape's body is centered on its point on the path unless `middle` says.
 */
function shapesOf(
  changes: readonly VehicleChange[],
  ship: string,
  middle = 0,
): ShapeHistory & { timeOf(label: string): number } {
  const own = changes.filter((change) => change.ship === ship);
  const time = (index: number): number => elapsedToSeconds(own[index]!.at.value);
  return {
    shapeTime: time,
    shapeParts: (index) => own[index]?.parts ?? [],
    shapeLayout: (index) => own[index]?.layout,
    shapeMiddle: () => middle,
    shapeLength: () => GEMINI_LENGTH,
    faceOf: (index) => {
      const sign = own[index]?.facing === 'backward' ? -1 : 1;
      return {
        axis: 'forward',
        sign,
        distance: sign > 0 ? middle + GEMINI_LENGTH / 2 : GEMINI_LENGTH / 2 - middle,
      };
    },
    timeOf: (label) => time(own.findIndex((change) => change.label === label)),
  };
}

const gemini6a = shapesOf(gemini6aVehicle, 'gemini');
/** Gemini VI-A's turn at the end of station keeping, 11:13:29 after its liftoff. */
const TURN = 'Blunt end forward, moving apart';
const turnIndex = gemini6aVehicle
  .filter((change) => change.ship === 'gemini')
  .findIndex((change) => change.label === TURN);
/** When the pair with Gemini VII began to form: just before station keeping began, at 5:56:00. */
const FORMED = elapsedToSeconds('005:55:00');

describe('turnedOnly', () => {
  it("finds Gemini VI-A's turn blunt end forward, which changes nothing else", () => {
    expect(turnedOnly(gemini6a, turnIndex)).toBe(true);
  });

  it('does not count a change that lets a part go as it turns', () => {
    const gemini7 = shapesOf(gemini7Vehicle, 'gemini');
    const index = gemini7Vehicle
      .filter((change) => change.ship === 'gemini')
      .findIndex((change) => change.facing === 'backward');

    expect(turnedOnly(gemini7, index)).toBe(false);
  });
});

describe('pairFace', () => {
  it('keeps Gemini VII on the side it was on as Gemini VI-A turns beside it (Gemini 6A)', () => {
    const face = pairFace(gemini6a, turnIndex, FORMED);

    expect(gemini6a.faceOf(turnIndex).sign).toBe(-1);
    expect(face).toEqual({ axis: 'forward', sign: 1, distance: GEMINI_LENGTH / 2 });
  });

  it('keeps the side of the visitor that turns, when the ship followed is the other one (Gemini 7)', () => {
    const visitor = shapesOf(gemini7Vehicle, 'gemini-6a');
    const index = gemini7Vehicle
      .filter((change) => change.ship === 'gemini-6a')
      .findIndex((change) => change.facing === 'backward');
    const formed = visitor.shapeTime(index) - 5 * 3600;

    expect(turnedOnly(visitor, index)).toBe(true);
    expect(pairFace(visitor, index, formed).sign).toBe(1);
  });

  it('takes the turned side for a pair that forms after the turn', () => {
    const later = gemini6a.timeOf(TURN) + 60;

    expect(pairFace(gemini6a, turnIndex, later).sign).toBe(-1);
  });

  it("gives a shape its own face when it did not come from a turn (Gemini VI-A's station keeping)", () => {
    const before = turnIndex - 1;

    expect(pairFace(gemini6a, before, FORMED)).toEqual(gemini6a.faceOf(before));
  });

  it('sets the partner as far out as the turned body reaches on the side it keeps', () => {
    // A body whose middle is 1 meter ahead of its point on the path, turned blunt end first:
    // its nose now 1.9 meters behind, its other end 3.9 meters ahead, where the partner stays.
    const offCenter = shapesOf(gemini6aVehicle, 'gemini', 1);
    const face = pairFace(offCenter, turnIndex, FORMED);

    expect(face.sign).toBe(1);
    expect(face.distance).toBeCloseTo(1 + GEMINI_LENGTH / 2, 9);
  });
});

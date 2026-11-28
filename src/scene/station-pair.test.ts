/**
 * Two craft side by side in the ship view. Which side of a craft the other
 * sits on: on Gemini 6A's tour, at "Apart for the night", Gemini VI-A turns
 * blunt end forward with Gemini VII beside it; the side Gemini VII sits on
 * used to be read afresh from VI-A's turned shape, so it jumped from ahead
 * of the craft to behind it in one frame. Read from the real vehicle files
 * of Gemini 6A and Gemini 7. And how a craft arriving to keep station comes
 * into the picture: on the trip into Gemini 6A's "Rendezvous", Gemini VII
 * was drawn on top of VI-A, about 9 pixels from it, then leapt some 200
 * pixels out as the pair began to form.
 */
import { describe, expect, it } from 'vitest';
import { vehicle as gemini6aVehicle } from '../content/missions/gemini-6a/vehicle.ts';
import { vehicle as gemini7Vehicle } from '../content/missions/gemini-7/vehicle.ts';
import { elapsedToSeconds } from '../content/types.ts';
import type { VehicleChange } from '../content/vehicle-types.ts';
import {
  appearsBeside,
  ARRIVAL_CLEAR_SHARE,
  ARRIVAL_EASE_SHARE,
  ARRIVAL_SEEN_SHARE,
  arrivalStep,
  clearingStep,
  dipsWithPartner,
  hiddenByOutline,
  OUTLINE_CLEAR_PX,
  outlineMeters,
  pairedRoundMoment,
  pairFace,
  RELEASE_STORY_SECONDS,
  releaseAfter,
  ridesPartner,
  turnedOnly,
  type ShapeHistory,
} from './station-pair.ts';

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

/**
 * What the desktop recording of Gemini 6A's trip into "Rendezvous" measured:
 * Gemini VI-A drawn about 120 pixels across, Gemini VII's true place about
 * 9 pixels from it as the pair began to form, and its place beside VI-A
 * about 150 pixels out.
 */
const FOLLOWED_OUTLINE_PX = 60;
const ARRIVING_APART_PX = 9;
const RESTING_PX = 150;

describe('outlineMeters', () => {
  it('reaches to the far end of a body whose middle is off its point on the path', () => {
    const offCenter = shapesOf(gemini6aVehicle, 'gemini', -1);

    expect(outlineMeters(offCenter, turnIndex)).toBeCloseTo(1 + GEMINI_LENGTH / 2, 9);
  });
});

describe('hiddenByOutline', () => {
  it('hides a companion whose place lies within the followed craft on screen (Gemini VII closing in)', () => {
    expect(hiddenByOutline(ARRIVING_APART_PX, FOLLOWED_OUTLINE_PX)).toBe(1);
  });

  it('shows a companion clear of the outline in full', () => {
    expect(hiddenByOutline(FOLLOWED_OUTLINE_PX + OUTLINE_CLEAR_PX, FOLLOWED_OUTLINE_PX)).toBe(0);
  });

  it('fades it across the edge rather than at once', () => {
    const steps = [0, 0.25, 0.5, 0.75, 1].map((share) =>
      hiddenByOutline(FOLLOWED_OUTLINE_PX + share * OUTLINE_CLEAR_PX, FOLLOWED_OUTLINE_PX),
    );

    expect(steps[2]).toBeCloseTo(0.5, 9);
    for (let i = 1; i < steps.length; i += 1) {
      expect(steps[i]!).toBeLessThan(steps[i - 1]!);
      expect(steps[i - 1]! - steps[i]!).toBeLessThan(0.4);
    }
  });
});

describe('appearsBeside', () => {
  it('has a craft arriving from nearer than its resting place appear there (Gemini VII beside VI-A)', () => {
    expect(appearsBeside(ARRIVING_APART_PX, RESTING_PX)).toBe(true);
  });

  it('keeps the way in of a craft already seen coming in from farther out', () => {
    expect(appearsBeside(RESTING_PX + 40, RESTING_PX)).toBe(false);
  });
});

describe('arrivalStep', () => {
  it('starts unseen a short way beyond its resting place', () => {
    expect(arrivalStep(0)).toEqual({ reach: 1 + ARRIVAL_EASE_SHARE, opacity: 0 });
  });

  it('ends where and as the pair keeps it', () => {
    expect(arrivalStep(1)).toEqual({ reach: 1, opacity: 1 });
  });

  it('moves no more than its short way in, a little each step, as it fades in', () => {
    const steps = Array.from({ length: 21 }, (_, i) => arrivalStep(i / 20));
    for (let i = 1; i < steps.length; i += 1) {
      const travel = (steps[i - 1]!.reach - steps[i]!.reach) * RESTING_PX;
      expect(travel).toBeGreaterThan(0);
      expect(travel).toBeLessThan(3);
      expect(steps[i]!.opacity).toBeGreaterThanOrEqual(steps[i - 1]!.opacity);
      expect(steps[i]!.opacity - steps[i - 1]!.opacity).toBeLessThan(0.2);
    }
  });

  it('is in full sight by the middle of the forming, where a stop can rest (Gemini 9A, "The jaws are open")', () => {
    expect(arrivalStep(ARRIVAL_SEEN_SHARE).opacity).toBe(1);
    expect(arrivalStep(ARRIVAL_SEEN_SHARE).reach).toBeGreaterThan(1);
  });
});

/**
 * A pair drawn round a stand-in. After Gemini 8's undocking the Agena stays
 * in orbit and the capsule comes down; the two remained a pair, not arranged
 * at all, and the capsule floating on the sea was drawn riding the Agena's
 * stand-in round Earth while the camera stayed on the sea.
 */
describe('ridesPartner', () => {
  it("draws the capsule on the sea from its own place while the Agena's stand-in glides (Gemini 8)", () => {
    expect(ridesPartner(0, false, true)).toBe(false);
  });

  it("draws one of a pair being arranged round its partner's stand-in, as at an undocking", () => {
    expect(ridesPartner(0.4, false, true)).toBe(true);
    expect(ridesPartner(1, false, true)).toBe(true);
  });

  it('draws each from its own place when both have a stand-in, or neither does', () => {
    expect(ridesPartner(1, true, true)).toBe(false);
    expect(ridesPartner(1, false, false)).toBe(false);
  });
});

describe('dipsWithPartner', () => {
  it("leaves a craft at full strength through a far partner's hand-back", () => {
    expect(dipsWithPartner(0)).toBe(false);
  });

  it('dips the two together while they are drawn as a pair', () => {
    expect(dipsWithPartner(0.01)).toBe(true);
  });
});

describe('pairedRoundMoment', () => {
  it('keeps a target a pair while a docking lies ahead, before the pair forms, as it comes in', () => {
    expect(pairedRoundMoment(false, 0)).toBe(true);
  });

  it('keeps the two a pair while they let go after their last undocking, and while the target goes over to its own place', () => {
    expect(pairedRoundMoment(true, 0)).toBe(true);
    expect(pairedRoundMoment(true, 0.99)).toBe(true);
  });

  it('draws a target let go after its last moment from its own place (Gemini 11 letting the Agena go ahead)', () => {
    expect(pairedRoundMoment(true, 1)).toBe(false);
  });
});

describe('releaseAfter', () => {
  it('leaves the target as it was until the two have let go (a stop resting meanwhile, Gemini 10 "Letting go")', () => {
    expect(releaseAfter(-0.5)).toBe(0);
    expect(releaseAfter(0)).toBe(0);
  });

  it('goes over in small steps, and is done by RELEASE_STORY_SECONDS', () => {
    const steps = Array.from({ length: 21 }, (_, i) =>
      releaseAfter((i / 20) * RELEASE_STORY_SECONDS),
    );
    for (let i = 1; i < steps.length; i += 1) {
      expect(steps[i]!).toBeGreaterThan(steps[i - 1]!);
      expect(steps[i]! - steps[i - 1]!).toBeLessThan(0.1);
    }
    expect(releaseAfter(RELEASE_STORY_SECONDS)).toBe(1);
  });
});

describe('clearingStep', () => {
  it('appears beside from the start, as before, when nothing showed at its own place', () => {
    for (const a of [0, 0.1, 0.3, 0.5, 1]) {
      expect(clearingStep(a, false)).toEqual({ left: 0, ...arrivalStep(a) });
    }
  });

  it('fades out at its own place first, unseen beside it meanwhile (Gemini 11, leaving stop 18)', () => {
    expect(clearingStep(0, true).left).toBe(1);
    const steps = Array.from({ length: 11 }, (_, i) =>
      clearingStep((i / 10) * ARRIVAL_CLEAR_SHARE, true),
    );
    for (let i = 1; i < steps.length; i += 1) {
      expect(steps[i]!.left).toBeLessThan(steps[i - 1]!.left);
      expect(steps[i - 1]!.left - steps[i]!.left).toBeLessThan(0.2);
      expect(steps[i]!.opacity).toBe(0);
    }
    expect(clearingStep(ARRIVAL_CLEAR_SHARE, true).left).toBe(0);
  });

  it('then fades in beside it, never seen in both places, and rests as the pair keeps it', () => {
    for (let i = 0; i <= 100; i += 1) {
      const step = clearingStep(i / 100, true);
      expect(step.left === 0 || step.opacity === 0).toBe(true);
    }
    const steps = Array.from({ length: 21 }, (_, i) => clearingStep(i / 20, true));
    for (let i = 1; i < steps.length; i += 1) {
      expect(steps[i]!.opacity).toBeGreaterThanOrEqual(steps[i - 1]!.opacity);
      expect(steps[i]!.opacity - steps[i - 1]!.opacity).toBeLessThan(0.3);
    }
    expect(clearingStep(1, true)).toEqual({ left: 0, reach: 1, opacity: 1 });
  });
});

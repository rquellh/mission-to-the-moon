/**
 * What the scene's ship models read from a flight's vehicle file:
 *
 * - which parts the scene draws falling away when a ship changes shape
 *   (partsDropped, what ShipModel's drops read): a part gone from the ship's
 *   part list falls away, but a part swapped for a variant of itself is drawn
 *   in place, with nothing drifting off. Read from Apollo 13's real vehicle
 *   file, at the events where its service module changes.
 * - which shapes have a hatch open, so the ship view draws them close up
 *   (ShipModel.hatchOpen), and how a spacewalk's close-up is framed: alike
 *   from the hatch opening to its closing. Read from the real models of
 *   flights with spacewalks.
 * - how parachutes come and go (chuteLook, what ShipModel.openChutes
 *   draws): let go at splashdown, they fade out where they are and never
 *   fly away. Drawn frame by frame on the real models of flights whose
 *   vehicle file lets them go there.
 */
import { Mesh, type Material, type Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bundle as apollo9 } from '../content/missions/apollo-9/index.ts';
import { bundle as apollo11 } from '../content/missions/apollo-11/index.ts';
import { bundle as apollo13 } from '../content/missions/apollo-13/index.ts';
import { bundle as apollo14 } from '../content/missions/apollo-14/index.ts';
import { bundle as apollo16 } from '../content/missions/apollo-16/index.ts';
import type { MissionBundle } from '../content/missions/bundle.ts';
import { bundle as gemini4 } from '../content/missions/gemini-4/index.ts';
import { bundle as gemini6a } from '../content/missions/gemini-6a/index.ts';
import { bundle as gemini12 } from '../content/missions/gemini-12/index.ts';
import { elapsedToSeconds } from '../content/types.ts';
import type { VehiclePart } from '../content/vehicle-types.ts';
import { changeTime, modelOf, shapeLabelled } from '../test/fleet.ts';
import {
  chuteLook,
  chutesLetGo,
  partsDropped,
  type PoseContext,
  type ShipModel,
} from './vehicles.ts';

/** At these changes no part goes to another ship or stays on a surface. */
const NOTHING_KEPT_ELSEWHERE: ReadonlySet<VehiclePart> = new Set<VehiclePart>();

/** The command and service module's part lists just before and from its change at an event. */
function partsAround(eventId: string): [readonly VehiclePart[], readonly VehiclePart[]] {
  const elapsed = apollo13.mission.events.find((event) => event.id === eventId)!.elapsed;
  const changes = apollo13.vehicle.filter((change) => change.ship === 'csm');
  const k = changes.findIndex((change) => change.at.value === elapsed);
  return [changes[k - 1]!.parts, changes[k]!.parts];
}

describe('partsDropped', () => {
  it('drops nothing when the service module is drawn damaged in its place (Apollo 13, "A loud bang")', () => {
    const [before, after] = partsAround('oxygen-tank');

    expect(partsDropped(before, after, NOTHING_KEPT_ELSEWHERE)).toEqual([]);
  });

  it('drops the damaged service module when it is cast off (Apollo 13, "Seeing the damage")', () => {
    const [before, after] = partsAround('service-module-separation');

    expect(partsDropped(before, after, NOTHING_KEPT_ELSEWHERE)).toEqual(['service-module-damaged']);
  });
});

/** How a shape is framed close up: its scale for a reach of 300 pixels, and the side turned to the camera. */
function framingOf(model: ShipModel, shape: number) {
  return { scale: model.closeUpMetersPerPixel(shape, 300), side: model.walkerSide(shape) };
}

describe('which shapes have a hatch open, so the ship view draws them close up', () => {
  const flights = {
    'gemini-4': gemini4,
    'gemini-12': gemini12,
    'apollo-9': apollo9,
    'apollo-16': apollo16,
  } satisfies Record<string, MissionBundle>;

  it.each<[keyof typeof flights, string, string, boolean]>([
    ['gemini-4', 'gemini', 'The chase is over: nose forward again', false],
    ['gemini-4', 'gemini', 'White opens the hatch', true],
    ['gemini-4', 'gemini', 'White stands in the open hatch', true],
    ['gemini-4', 'gemini', 'White floats outside', true],
    ['gemini-4', 'gemini', 'White climbs back in through the hatch', true],
    ['gemini-4', 'gemini', 'White inside; the hatch is still open', true],
    ['gemini-4', 'gemini', 'The hatch is closed', false],
    // Docked to the Agena.
    ['gemini-12', 'gemini', 'Aldrin opens his hatch', true],
    ['gemini-12', 'gemini', 'Aldrin goes outside on his umbilical', true],
    // An astronaut outside and a crewmate standing in the hatch, then the hatch open with both inside.
    [
      'apollo-16',
      'csm',
      'Mattingly goes outside to bring in the camera film; Duke is in the open hatch',
      true,
    ],
    ['apollo-16', 'csm', 'Mattingly comes back in; the hatch is still open', true],
    ['apollo-16', 'csm', 'The spacewalk is over', false],
    // On the lunar module's porch, the two craft docked.
    ['apollo-9', 'csm', "Schweickart climbs out onto Spider's porch", true],
    ['apollo-9', 'csm', "Gumdrop's hatch is closed", false],
  ])('%s, %s: "%s" has its hatch open: %s', (flight, ship, label, open) => {
    const bundle = flights[flight];
    const model = modelOf(bundle, ship);

    expect(model.hatchOpen(shapeLabelled(bundle, model, label))).toBe(open);
  });
});

describe('how a spacewalk is framed close up', () => {
  it('is framed alike from the hatch opening to its closing, as with the astronaut floating outside (Gemini 4)', () => {
    const model = modelOf(gemini4, 'gemini');
    const floating = framingOf(model, shapeLabelled(gemini4, model, 'White floats outside'));

    for (const label of [
      'White opens the hatch',
      'White stands in the open hatch',
      'White climbs back in through the hatch',
      'White inside; the hatch is still open',
    ]) {
      expect(framingOf(model, shapeLabelled(gemini4, model, label)), label).toEqual(floating);
    }
  });

  it('is framed as with the astronaut standing in the hatch when no one floats outside (Gemini 12’s third)', () => {
    const model = modelOf(gemini12, 'gemini');
    const standing = shapeLabelled(gemini12, model, 'Aldrin stands up in the open hatch again');
    const opened = shapeLabelled(gemini12, model, 'The hatch opens a third time');

    expect(framingOf(model, opened)).toEqual(framingOf(model, standing));
  });

  it('keeps the spacewalk’s framing while the hatch stays open after it (Apollo 16)', () => {
    const model = modelOf(apollo16, 'csm');
    const outside = shapeLabelled(
      apollo16,
      model,
      'Mattingly goes outside to bring in the camera film; Duke is in the open hatch',
    );
    const after = shapeLabelled(
      apollo16,
      model,
      'Mattingly comes back in; the hatch is still open',
    );

    expect(framingOf(model, after)).toEqual(framingOf(model, outside));
  });

  it('keeps a framing for each hatch when astronauts are out of two at once (Apollo 9)', () => {
    const model = modelOf(apollo9, 'csm');
    const porch = shapeLabelled(apollo9, model, "Schweickart climbs out onto Spider's porch");
    const both = shapeLabelled(apollo9, model, "Scott opens Gumdrop's side hatch and leans out");
    const hatch = shapeLabelled(
      apollo9,
      model,
      "Schweickart is back inside Spider; Scott is still in Gumdrop's hatch",
    );

    // Scott in Gumdrop's hatch is framed alike throughout; Schweickart on Spider's porch, on the far side of the stack, his own way.
    expect(framingOf(model, both)).toEqual(framingOf(model, hatch));
    expect(Math.abs(model.walkerSide(porch) - model.walkerSide(hatch))).toBeGreaterThan(1);
  });
});

describe('how parachutes come and go', () => {
  const levels = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];

  it('lets go of a parachute at splashdown where it is: it fades out, and nothing rises or shrinks', () => {
    const looks = levels.map((level) => chuteLook(level, 'let-go'));
    const opacities = looks.map(({ opacity }) => opacity);

    expect(looks.map(({ size }) => size)).toEqual(levels.map(() => 1));
    expect(looks.map(({ rise }) => rise)).toEqual(levels.map(() => 0));
    // Clear at the end of its fade, whole at its start, and less of it at each step on the way.
    expect(opacities[0]).toBe(0);
    expect(opacities[opacities.length - 1]).toBe(1);
    expect(opacities).toEqual([...opacities].sort((a, b) => a - b));
  });

  it('counts parachutes as let go only where none replace them (splashdown, not the mains opening)', () => {
    expect(chutesLetGo(['command-module', 'main-parachutes'], ['command-module'])).toEqual([
      'main-parachutes',
    ]);
    expect(
      chutesLetGo(['gemini-reentry-module', 'gemini-main-parachute'], ['gemini-reentry-module']),
    ).toEqual(['gemini-main-parachute']);
    expect(
      chutesLetGo(['command-module', 'drogue-parachutes'], ['command-module', 'main-parachutes']),
    ).toEqual([]);
    expect(chutesLetGo(undefined, ['command-module'])).toEqual([]);
  });

  it('still grows a parachute out of the capsule as it opens, and floats a drogue up and away as the mains replace it', () => {
    expect(chuteLook(0, 'opening')).toEqual({ size: 0.15, rise: 0, opacity: 1 });
    expect(chuteLook(1, 'opening')).toEqual({ size: 1, rise: 0, opacity: 1 });
    expect(chuteLook(0, 'replaced').rise).toBeGreaterThan(0);
    expect(chuteLook(0, 'replaced').size).toBeLessThan(1);
    expect(chuteLook(1, 'replaced')).toEqual({ size: 1, rise: 0, opacity: 1 });
  });
});

/** The screen's frames: 30 a second. */
const FRAME_SECONDS = 1 / 30;

/** How a parachute part of a model is drawn on one frame: shown or not, its size and height against its own, and how opaque. */
interface ChuteFrame {
  /** Real seconds since the clock stopped. */
  at: number;
  shown: boolean;
  size: number;
  rise: number;
  opacity: number;
  /** Meters per pixel the whole model, capsule and canopy, is drawn at. */
  scale?: number;
}

/** Whether an object is drawn: it and everything it hangs from are shown. */
function drawn(object: Object3D): boolean {
  for (let node: Object3D | null = object; node; node = node.parent)
    if (!node.visible) return false;
  return true;
}

/**
 * How a model's part by this name is drawn now (each of its shapes has its
 * own, and only the shape drawn now shows), or undefined when none is drawn.
 */
function partDrawn(model: ShipModel, name: VehiclePart): Omit<ChuteFrame, 'at'> | undefined {
  const found: Object3D[] = [];
  model.root.traverse((child) => {
    if (child.name === name && drawn(child)) found.push(child);
  });
  if (found.length > 1)
    throw new Error(`${model.shipId} draws ${found.length} parts named ${name}`);
  const node = found[0];
  if (!node) return undefined;
  const canopy = node.children.find((child): child is Mesh => child instanceof Mesh);
  return {
    shown: true,
    size: node.scale.x / (node.userData['restScale'] as number),
    rise: node.position.y - (node.userData['restY'] as number),
    opacity: (canopy?.material as Material | undefined)?.opacity ?? Number.NaN,
  };
}

/**
 * Draw a craft's model frame by frame as a tour's trip arrives at a moment:
 * the clock runs up to it over a few seconds and stops there, and the model
 * goes on being drawn for two seconds with the clock still. It is drawn as
 * the ship view draws the craft it follows in Earth orbit on a laptop: five
 * times the usual size, as far as the clear area lets it reach (see
 * ORBIT_SUBJECT_SCALE and maxReachPixels in stage.ts). What its parachute
 * part `chute` looks like on each frame from the stop on.
 */
function chuteAtStop(
  bundle: MissionBundle,
  ship: string,
  chute: VehiclePart,
  stopAt: number,
): ChuteFrame[] {
  const model = modelOf(bundle, ship);
  const pose = {
    exists: true,
    position: new Vector3(),
    forward: new Vector3(0, -1, 0),
    up: new Vector3(1, 0, 0),
  };
  const context = (time: number): PoseContext => ({
    time,
    storyTime: time / 60,
    toStory: (seconds) => seconds / 60,
    unitsPerPixel: 0.05,
    sizeScale: 5,
    maxPixels: Infinity,
    maxReachPixels: 242,
    dt: FRAME_SECONDS,
    snap: false,
    reducedMotion: false,
    metersPerPixel: 0,
    opacity: 1,
    glow: 1,
    focus: 0,
  });
  // Up to the stop, 20 mission seconds a second: time for the model to settle at its size after
  // the change before, the mains opening, at least a minute of mission time earlier.
  for (let t = stopAt - 180; t < stopAt; t += 20 * FRAME_SECONDS) model.update(pose, context(t));
  const frames: ChuteFrame[] = [];
  for (let k = 0; k * FRAME_SECONDS <= 2; k += 1) {
    model.update(pose, context(stopAt));
    const at = k * FRAME_SECONDS;
    frames.push({
      at,
      ...(partDrawn(model, chute) ?? { shown: false, size: 0, rise: 0, opacity: 0 }),
      scale: model.drawnMetersPerPixel,
    });
  }
  return frames;
}

describe('parachutes at splashdown', () => {
  /** Flights whose vehicle file lets the parachutes go as the craft comes down, by the change that does it. */
  const lettingGo = [
    [
      'Apollo 14',
      apollo14,
      'csm',
      'main-parachutes',
      'Splashdown; the parachutes are jettisoned (one tangled and was cut loose later)',
    ],
    ['Gemini 6A', gemini6a, 'gemini', 'gemini-main-parachute', 'Floating, parachute let go'],
  ] as const;

  it.each(lettingGo)(
    '%s: the canopy fades out where it is over about a second once the clock has stopped, and never flies away',
    (_name, bundle, ship, chute, label) => {
      const frames = chuteAtStop(bundle, ship, chute, changeTime(bundle, label));
      const shown = frames.filter((frame) => frame.shown);
      const half = frames.find((frame) => frame.at >= 0.5);

      // As the clock stops, the canopy is still there, whole.
      expect(frames[0]).toMatchObject({ shown: true, size: 1, rise: 0 });
      expect(frames[0]?.opacity).toBeGreaterThan(0.95);
      // While it shows, it keeps its size and its place over the capsule, and the capsule keeps
      // the size it is drawn at, then and after.
      expect(shown.map(({ size, rise }) => ({ size, rise }))).toEqual(
        shown.map(() => ({ size: 1, rise: 0 })),
      );
      const scales = frames.map(({ scale }) => scale ?? Number.NaN);
      expect(Math.max(...scales) / Math.min(...scales)).toBeLessThan(1.001);
      // It fades: about half gone half a second in, gone after about a second, and gone it stays.
      expect(half).toMatchObject({ shown: true });
      expect(half?.opacity).toBeGreaterThan(0.25);
      expect(half?.opacity).toBeLessThan(0.75);
      expect(shown.at(-1)?.at).toBeGreaterThan(0.8);
      expect(shown.at(-1)?.at).toBeLessThan(1.1);
      expect(frames.filter((frame) => frame.at > 1.1 && frame.shown)).toEqual([]);
    },
  );

  it("keeps Apollo 11's canopy over the capsule at its splashdown, where its vehicle file lets go of nothing", () => {
    const splashdown = apollo11.mission.events.find((event) => event.id === 'splashdown');
    const frames = chuteAtStop(
      apollo11,
      'csm',
      'main-parachutes',
      elapsedToSeconds(splashdown!.elapsed),
    );

    expect(frames.filter((frame) => !frame.shown || frame.size !== 1 || frame.rise !== 0)).toEqual(
      [],
    );
  });
});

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
 */
import { describe, expect, it } from 'vitest';
import { bundle as apollo9 } from '../content/missions/apollo-9/index.ts';
import { bundle as apollo13 } from '../content/missions/apollo-13/index.ts';
import { bundle as apollo16 } from '../content/missions/apollo-16/index.ts';
import type { MissionBundle } from '../content/missions/bundle.ts';
import { bundle as gemini4 } from '../content/missions/gemini-4/index.ts';
import { bundle as gemini12 } from '../content/missions/gemini-12/index.ts';
import type { VehiclePart } from '../content/vehicle-types.ts';
import { modelOf, shapeLabelled } from '../test/fleet.ts';
import { partsDropped, type ShipModel } from './vehicles.ts';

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

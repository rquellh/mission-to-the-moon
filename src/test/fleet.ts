/**
 * The scene's models of a real flight's craft (buildFleet in
 * src/scene/vehicles.ts), built in Node for the scene's own tests: which
 * shape each craft has when, and how the ship view draws it close up.
 *
 *   const models = modelsOf(gemini4);
 *   const gemini = models.get('gemini');
 *   gemini.hatchOpen(shapeLabelled(gemini4, gemini, 'White opens the hatch'));
 *
 * Each model's glow is drawn on a canvas, which Node has none of: a blank
 * one stands in while the models are built. Nothing here is drawn.
 */
import { vi } from 'vitest';
import type { MissionBundle } from '../content/missions/bundle.ts';
import { elapsedToSeconds } from '../content/types.ts';
import { buildFleet, type ShipModel } from '../scene/vehicles.ts';

/** One model for each craft the flight's vehicle file names, by its id. */
export function modelsOf(bundle: MissionBundle): ReadonlyMap<string, ShipModel> {
  const ids = [...new Set(bundle.vehicle.map((change) => change.ship))];
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
  });
  try {
    const fleet = buildFleet(
      ids.map((id) => ({ id, color: 0xffffff })),
      bundle.vehicle,
      bundle.leftBehind,
      (moment) => elapsedToSeconds(moment.at.value),
    );
    return new Map(ids.map((id, i) => [id, fleet.ships[i] as ShipModel]));
  } finally {
    vi.unstubAllGlobals();
  }
}

/** The model of one craft of the flight; the test fails if the flight has none by that id. */
export function modelOf(bundle: MissionBundle, ship: string): ShipModel {
  const model = modelsOf(bundle).get(ship);
  if (!model) throw new Error(`${bundle.mission.id} has no craft "${ship}"`);
  return model;
}

/** The mission time of the vehicle change with this label (the first, if several share it). */
export function changeTime(bundle: MissionBundle, label: string): number {
  const change = bundle.vehicle.find((one) => one.label === label);
  if (!change) throw new Error(`${bundle.mission.id} has no vehicle change "${label}"`);
  return elapsedToSeconds(change.at.value);
}

/** The shape a model takes at the vehicle change with this label. */
export function shapeLabelled(bundle: MissionBundle, model: ShipModel, label: string): number {
  return model.shapeAt(changeTime(bundle, label));
}

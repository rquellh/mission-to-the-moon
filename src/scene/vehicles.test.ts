/**
 * Which parts the scene draws falling away when a ship changes shape
 * (partsDropped, what ShipModel's drops read): a part gone from the ship's
 * part list falls away, but a part swapped for a variant of itself is drawn
 * in place, with nothing drifting off. Read from Apollo 13's real vehicle
 * file, at the events where its service module changes.
 */
import { describe, expect, it } from 'vitest';
import { bundle as apollo13 } from '../content/missions/apollo-13/index.ts';
import type { VehiclePart } from '../content/vehicle-types.ts';
import { partsDropped } from './vehicles.ts';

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

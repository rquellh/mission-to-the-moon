/**
 * Where a craft lets go of a part at one of the flight's events: a spent
 * stage, the empty ascent stage, the service module. It comes from the
 * vehicle file, which says what each ship is made of from each moment on.
 * The scene draws the part falling away over the moments just after (see
 * the drops in src/scene/vehicles.ts), so an every-event tour that stops
 * there rests a little after the event, as it does at a parting (see
 * DROP_REST_STORY_SECONDS in tour.ts). The same goes for a craft turning
 * end for end, or leaving the craft it was docked to (see turnsAtEvents).
 */
import type { MissionBundle } from '../content/missions/bundle.ts';
import { elapsedToSeconds, type ElapsedTime } from '../content/types.ts';
import {
  FALLING_PARTS,
  swappedInPlace,
  type VehicleChange,
  type VehiclePart,
} from '../content/vehicle-types.ts';
import type { Parting } from '../sim/story-time.ts';

/**
 * Two moments this close, in seconds, are one, as the scene matches a part
 * another ship takes on, or one left behind, to the change that lets it go.
 */
const SAME_MOMENT_SECONDS = 1;

/** An event and a change of shape this close, in seconds, are at one time. */
const SAME_TIME_SECONDS = 1e-6;

/** Mission seconds of a cited moment. */
function timeOf(at: { readonly value: ElapsedTime }): number {
  return elapsedToSeconds(at.value);
}

/** The change of shape of `ship` last before the `k`th change, if it has one. */
function changeBefore(
  vehicle: readonly VehicleChange[],
  k: number,
  ship: string,
): VehicleChange | undefined {
  for (let i = k - 1; i >= 0; i -= 1) {
    const earlier = vehicle[i];
    if (earlier?.ship === ship) return earlier;
  }
  return undefined;
}

/** True when a ship other than `ship` is made of `part` within SAME_MOMENT_SECONDS of `time`. */
function takenByAnother(
  vehicle: readonly VehicleChange[],
  ship: string,
  part: VehiclePart,
  time: number,
): boolean {
  return vehicle.some(
    (other) =>
      other.ship !== ship &&
      other.parts.includes(part) &&
      Math.abs(timeOf(other.at) - time) <= SAME_MOMENT_SECONDS,
  );
}

/**
 * The mission seconds of each event at which a ship lets go of a part that
 * falls away (see FALLING_PARTS): one it was made of before its change of
 * shape there and not after, which no other ship takes on at that moment
 * (Eagle undocking takes its own parts with it), which is not left behind
 * on a surface (Eagle's descent stage, at its liftoff from the Moon), and
 * which is not swapped for a variant of itself (see VARIANT_OF).
 */
export function dropsAtEvents(
  bundle: Pick<MissionBundle, 'vehicle' | 'leftBehind'>,
  eventTimes: readonly number[],
): number[] {
  const { vehicle, leftBehind } = bundle;
  const drops: number[] = [];
  vehicle.forEach((change, k) => {
    const time = timeOf(change.at);
    if (!eventTimes.some((event) => Math.abs(event - time) < SAME_TIME_SECONDS)) return;
    const before = changeBefore(vehicle, k, change.ship);
    if (!before) return;
    const letGo = before.parts.filter(
      (part) =>
        FALLING_PARTS.has(part) &&
        !change.parts.includes(part) &&
        !swappedInPlace(part, change.parts) &&
        !takenByAnother(vehicle, change.ship, part, time) &&
        !leftBehind.some(
          (item) =>
            item.ship === change.ship &&
            item.part === part &&
            Math.abs(timeOf(item.at) - time) <= SAME_MOMENT_SECONDS,
        ),
    );
    if (letGo.length > 0 && !drops.includes(time)) drops.push(time);
  });
  return drops.sort((a, b) => a - b);
}

/** A capsule: the crew's cabin, which falls heat shield first on its own. */
const CAPSULE_PARTS: readonly VehiclePart[] = ['command-module', 'gemini-reentry-module'];
/** The sections a capsule flies with until it is on its own. */
const SERVICE_PARTS: readonly VehiclePart[] = [
  'service-module',
  'service-module-damaged',
  'gemini-equipment-section',
  'gemini-retro-section',
];
const LUNAR_MODULE_PARTS: readonly VehiclePart[] = ['lm-descent-stage', 'lm-ascent-stage'];

/**
 * Which way a change says its ship points (see VehicleChange.facing), or
 * undefined where the ship keeps its usual way whatever it says: a ship
 * drawn as part of another, a launch stack (and Apollo's spacecraft turning
 * round on its third stage, the stack's own turn), a lunar module, and a
 * capsule on its own, heat shield first.
 */
function facingOf(change: VehicleChange): 'forward' | 'backward' | undefined {
  const { layout, parts } = change;
  const has = (list: readonly VehiclePart[]): boolean => list.some((part) => parts.includes(part));
  const usualWay =
    parts.length === 0 ||
    (layout !== 'alone' && layout !== 'docked') ||
    (has(LUNAR_MODULE_PARTS) && !has(CAPSULE_PARTS)) ||
    (layout === 'alone' && has(CAPSULE_PARTS) && !has(SERVICE_PARTS));
  return usualWay ? undefined : (change.facing ?? 'forward');
}

/**
 * The mission seconds of each event at which a ship turns end for end, or
 * leaves the craft it was docked to, where no parting is found (see
 * partingsAtEvents in src/sim/story-time.ts: a stop there already plays
 * the two craft parting). The scene plays both over the moments just
 * after the event: the turn over TURN_AROUND_STORY_SECONDS, the two craft
 * drawing apart along their paths. So an every-event tour that stops there
 * rests a little after the event, as it does after a part let go (see
 * TourOptions.turns in tour.ts).
 *
 * - A turn: the way the ship points changes (see facingOf), as Gemini 3
 *   turns to fly blunt end first. A shape that keeps its usual way on
 *   either side has no turn of `facing` there.
 * - Leaving: a ship goes from docked to alone, and another ship takes on at
 *   that moment a part the ship was made of: the craft it was docked to
 *   goes on as its own ship (Gemini 8 leaving its Agena in orbit). A part
 *   no other ship takes on falls away instead (see dropsAtEvents).
 */
export function turnsAtEvents(
  bundle: Pick<MissionBundle, 'vehicle'>,
  eventTimes: readonly number[],
  partings: readonly Pick<Parting, 'start'>[],
): number[] {
  const { vehicle } = bundle;
  const near = (times: readonly number[], time: number): boolean =>
    times.some((other) => Math.abs(other - time) < SAME_TIME_SECONDS);
  const partingTimes = partings.map(({ start }) => start);
  const turns: number[] = [];
  vehicle.forEach((change, k) => {
    const time = timeOf(change.at);
    if (!near(eventTimes, time) || near(partingTimes, time)) return;
    const before = changeBefore(vehicle, k, change.ship);
    if (!before) return;
    const was = facingOf(before);
    const now = facingOf(change);
    const turnsRound = was !== undefined && now !== undefined && was !== now;
    const leaves =
      before.layout === 'docked' &&
      change.layout === 'alone' &&
      before.parts.some(
        (part) => !change.parts.includes(part) && takenByAnother(vehicle, change.ship, part, time),
      );
    if ((turnsRound || leaves) && !turns.includes(time)) turns.push(time);
  });
  return turns.sort((a, b) => a - b);
}

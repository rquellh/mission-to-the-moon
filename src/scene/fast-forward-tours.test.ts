/**
 * Fast forward on every flight's tour, as the scene decides it. The real
 * tour and story clock run without a browser, a frame at a time, and at each
 * frame every craft is judged by the scene's own rules (Stage.turnRate,
 * Stage.closedLap and Stage.updateFastForward, built from fast-forward.ts) at
 * the pace the clock runs then (Stage.missionPace). A craft in fast forward
 * is drawn as a stand-in on its ring, and the ring must be a closed lap of
 * its body: never a coast between Earth and the Moon, a swing past the Moon,
 * an arrival or a departure, however fast the clock runs there.
 *
 * Run: npx vitest run src/scene/fast-forward-tours.test.ts
 */
import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Director, StoryMap } from '../app/contract.ts';
import { dropsAtEvents, turnsAtEvents } from '../app/drops.ts';
import { MissionPlayer } from '../app/player.ts';
import { Tour } from '../app/tour.ts';
import type { MissionBundle } from '../content/missions/bundle.ts';
import { loadBundle } from '../content/missions/index.ts';
import { EARTH_RADIUS, MOON_RADIUS } from '../content/physical-constants.ts';
import { elapsedToSeconds, type EventView } from '../content/types.ts';
import {
  buildFlightPath,
  createStoryTime,
  onNoClosedLap,
  partingsAtEvents,
  staysOnSurface,
  storyKeyTimes,
} from '../sim/index.ts';
import type { FlightPath } from '../sim/types.ts';
import {
  closedLapStart,
  indexAtValue,
  inFastForward,
  lapsOnItsOwn,
  lapsRound,
  type LapPath,
} from './fast-forward.ts';

/** The screen's frames: 30 a second. */
const FRAME_MS = 1000 / 30;

/** One frame at which a craft is in fast forward on a tour's trip. */
interface TimeLapse {
  flight: string;
  craft: string;
  /** The tour's stop the trip leaves, counted from 1 as the tour's counter does. */
  leaving: number;
  /** Mission seconds. */
  t: number;
  /** The mission seconds its ring's lap runs from and to. */
  lapFrom: number;
  lapTo: number;
}

/** A craft as the scene keeps it for fast forward: its path's laps, and whether it is in fast forward now. */
interface Craft {
  id: string;
  times: Float64Array;
  lap: LapPath;
  fast: boolean;
}

/** A value of a series sampled at `times`, at time t (linearly between samples, held at the ends). */
function valueAt(times: ArrayLike<number>, values: ArrayLike<number>, t: number): number {
  const k = indexAtValue(times, t);
  const i = Math.floor(k);
  const a = values[i] as number;
  const b = (values[Math.min(values.length - 1, i + 1)] ?? a) as number;
  return a + (b - a) * (k - i);
}

/** How many parts a craft's model is drawn with at mission time t (its vehicle change then; none before the first), as ShipModel.shapeAt takes it. */
function partsAt(bundle: MissionBundle, craft: string, t: number): number {
  let parts = 0;
  for (const change of bundle.vehicle) {
    if (change.ship === craft && elapsedToSeconds(change.at.value) <= t + 1e-6)
      parts = change.parts.length;
  }
  return parts;
}

/**
 * Play a flight's whole every-event tour, built as main.ts builds it, on a
 * screen with no 3D view, and say each frame at which a craft is in fast
 * forward, by the scene's rules; with the flight's path.
 */
async function tourTimeLapses(id: string): Promise<{ path: FlightPath; lapses: TimeLapse[] }> {
  const bundle = await loadBundle(id);
  const path = buildFlightPath(bundle.flight);
  const eventTimes = bundle.mission.events.map((event) => elapsedToSeconds(event.elapsed));
  const clock = createStoryTime(storyKeyTimes(path, eventTimes));
  const partings = partingsAtEvents(path, eventTimes);
  const story: StoryMap = {
    duration: clock.length,
    toStory: (seconds) => clock.toStory(seconds),
    toElapsed: (seconds) => clock.toMission(seconds),
    hurryLimit: (seconds) => clock.hurryLimit(seconds),
  };

  // The screen: frames only when the test draws them.
  let queue: FrameRequestCallback[] = [];
  let nowMs = 0;
  globalThis.requestAnimationFrame = (callback) => {
    queue.push(callback);
    return queue.length;
  };
  globalThis.cancelAnimationFrame = () => {
    queue = [];
  };
  const now = (): number => nowMs;
  const keys = clock.keyTimes;
  const player = new MissionPlayer(
    keys[0] ?? path.start,
    keys[keys.length - 1] ?? path.end,
    story,
    now,
  );
  let view: EventView = 'spacecraft';
  const director: Director = {
    scaleMode: 'readable',
    get view() {
      return view;
    },
    setScaleMode() {},
    setView(next) {
      view = next;
    },
    setViewInsets() {},
    subscribe: () => () => {},
  };
  const tour = new Tour(bundle.mission, player, director, {
    now,
    partings,
    drops: dropsAtEvents(bundle, eventTimes),
    turns: turnsAtEvents(bundle, eventTimes, partings),
    stays: staysOnSurface(path),
  });

  // Each craft's laps, as the scene counts them (Stage.revolutionsOf).
  const moonTrue = [0, 0, 0];
  path.moonPosition(1, moonTrue);
  const moonReadable = [0, 0, 0];
  path.moonPosition(0, moonReadable);
  const crafts: Craft[] = path.ships.flatMap((ship) => {
    const line = path.polyline(ship.id);
    if (!line) return [];
    const { revolutions, around } = lapsRound(line.truePositions, moonTrue);
    const lap = {
      revolutions,
      around,
      truePositions: line.truePositions,
      readablePositions: line.readablePositions,
    };
    return [{ id: ship.id, times: line.times, lap, fast: false }];
  });

  const found: TimeLapse[] = [];
  const where = [0, 0, 0];
  let leaving = 0;
  /** The scene's fast forward at this frame, for every craft. */
  const judge = (): void => {
    // Mission seconds a real second just ahead (Stage.missionPace).
    let pace = 0;
    if (player.playing) {
      const s = player.storyTime;
      const b = Math.min(story.duration, s + 0.04);
      const a = b - s < 0.01 ? Math.max(0, b - 0.04) : s;
      pace = b > a ? ((story.toElapsed(b) - story.toElapsed(a)) / (b - a)) * player.speed : 0;
    }
    const t = player.time;
    for (const craft of crafts) {
      const exists = path.position(craft.id, t, 0, where);
      const judged = lapsOnItsOwn(path.phaseAt(craft.id, t)?.kind, partsAt(bundle, craft.id, t));
      const revolutions = craft.lap.revolutions;
      const turns =
        exists && judged
          ? Math.max(
              0,
              (valueAt(craft.times, revolutions, t + 30) -
                valueAt(craft.times, revolutions, t - 30)) /
                60,
            )
          : 0;
      let start = Number.NaN;
      if (pace > 0 && inFastForward(turns * pace, craft.fast)) {
        // The body nearer the craft as drawn (Stage.nearMoon), its center at true scale.
        const earthHeight =
          (Math.hypot(where[0]!, where[1]!, where[2]!) - EARTH_RADIUS) / EARTH_RADIUS;
        const moonHeight =
          (Math.hypot(
            where[0]! - moonReadable[0]!,
            where[1]! - moonReadable[1]!,
            where[2]! - moonReadable[2]!,
          ) -
            MOON_RADIUS) /
          MOON_RADIUS;
        const center = moonHeight < earthHeight ? moonTrue : [0, 0, 0];
        start = closedLapStart(craft.lap, valueAt(craft.times, revolutions, t), center);
      }
      craft.fast = !Number.isNaN(start);
      if (craft.fast)
        found.push({
          flight: id,
          craft: craft.id,
          leaving,
          t,
          lapFrom: valueAt(revolutions, craft.times, start),
          lapTo: valueAt(revolutions, craft.times, start + 1),
        });
    }
  };
  const frame = (): void => {
    nowMs += FRAME_MS;
    const due = queue;
    queue = [];
    for (const callback of due) callback(nowMs);
    judge();
  };
  /** Frames until the tour stops. */
  const travel = (): void => {
    while (tour.phase === 'traveling') frame();
  };

  tour.start(0);
  travel();
  for (let stop = 1; stop < tour.total; stop += 1) {
    leaving = stop;
    tour.next();
    travel();
  }
  return { path, lapses: found };
}

/**
 * The spans of mission time in which a craft is on no closed lap of its
 * body, by its flight plan (see onNoClosedLap): its own transfers between
 * Earth and the Moon and the entries they lead into, and, while it is
 * docked, those of the craft it is docked to.
 */
function openSpans(path: FlightPath, craft: string): Array<readonly [number, number]> {
  const spansOf = (id: string): Array<readonly [number, number]> => {
    const phases = path.ships.find((ship) => ship.id === id)?.phases ?? [];
    return phases
      .filter((_phase, k) => onNoClosedLap(phases, k))
      .map((phase) => [elapsedToSeconds(phase.start.value), elapsedToSeconds(phase.end.value)]);
  };
  const own = spansOf(craft);
  const phases = path.ships.find((ship) => ship.id === craft)?.phases ?? [];
  const carried = phases.flatMap((phase) => {
    if (phase.kind !== 'docked') return [];
    const from = elapsedToSeconds(phase.start.value);
    const to = elapsedToSeconds(phase.end.value);
    return spansOf(phase.target)
      .map(([a, b]) => [Math.max(a, from), Math.min(b, to)] as const)
      .filter(([a, b]) => b > a);
  });
  return [...own, ...carried];
}

/** The share of the time from `from` to `to` that falls in the spans. */
function shareIn(
  spans: ReadonlyArray<readonly [number, number]>,
  from: number,
  to: number,
): number {
  let inside = 0;
  for (const [a, b] of spans) inside += Math.max(0, Math.min(b, to) - Math.max(a, from));
  return to > from ? inside / (to - from) : 0;
}

/**
 * The most of a ring's lap that may fall on a stretch on no closed lap. The
 * lap behind a craft about to leave orbit closes within LAP_CLOSED_SHARE, so
 * it can run on a little past the burn into the coast: up to about 5 percent
 * of it on the trips into the burns toward the Moon and home.
 */
const RING_OFF_LAP_MOST = 0.1;

const MISSIONS = new URL('../content/missions/', import.meta.url);
/** Every flight, by the folders that hold a flight plan. */
const FLIGHTS = readdirSync(MISSIONS, { withFileTypes: true })
  .filter(
    (entry) => entry.isDirectory() && existsSync(new URL(`${entry.name}/flight.ts`, MISSIONS)),
  )
  .map((entry) => entry.name)
  .sort();

const lapses = new Map<string, TimeLapse[]>();
const paths = new Map<string, FlightPath>();
for (const id of FLIGHTS) {
  const played = await tourTimeLapses(id);
  lapses.set(id, played.lapses);
  paths.set(id, played.path);
}

/** Readable hours, for a failure message. */
const hours = (seconds: number): string => `${(seconds / 3600).toFixed(2)} h`;

describe("fast forward on every flight's tour", () => {
  it('reaches every flight', () => {
    expect(FLIGHTS).toHaveLength(21);
  });

  it("never puts Apollo 13's command ship into fast forward outside its Earth parking orbit", () => {
    const path = paths.get('apollo-13')!;
    const parking = path.ships
      .find((ship) => ship.id === 'csm')!
      .phases.find((phase) => phase.kind === 'orbit')!;
    const from = elapsedToSeconds(parking.start.value);
    const to = elapsedToSeconds(parking.end.value);
    const csm = (lapses.get('apollo-13') ?? []).filter((lapse) => lapse.craft === 'csm');

    // It does go round Earth too fast to draw before it leaves for the Moon.
    expect(csm.length).toBeGreaterThan(0);
    // Never after: not on the coast home, where the clock runs at about 29,000 mission seconds a
    // second, 84 hours in, tens of thousands of kilometers past the Moon.
    expect(
      csm
        .filter((lapse) => lapse.t < from || lapse.t > to)
        .map((lapse) => `${hours(lapse.t)} leaving stop ${lapse.leaving}`),
    ).toEqual([]);
  });

  it.each(FLIGHTS)(
    '%s: a craft in fast forward is on a closed lap of its body, and so is its ring',
    (id) => {
      const path = paths.get(id)!;
      const open = new Map(path.ships.map((ship) => [ship.id, openSpans(path, ship.id)]));
      const offLap = (lapses.get(id) ?? []).filter((lapse) => {
        const spans = open.get(lapse.craft) ?? [];
        const onTheWay = spans.some(([a, b]) => lapse.t >= a && lapse.t <= b);
        return onTheWay || shareIn(spans, lapse.lapFrom, lapse.lapTo) > RING_OFF_LAP_MOST;
      });

      expect(
        offLap.map(
          (lapse) =>
            `${lapse.craft} at ${hours(lapse.t)} leaving stop ${lapse.leaving}, its ring from ${hours(lapse.lapFrom)} to ${hours(lapse.lapTo)}`,
        ),
      ).toEqual([]);
    },
  );

  it.each(['gemini-8', 'gemini-10', 'gemini-11', 'gemini-12'])(
    '%s: the Gemini docked to its Agena still goes to fast forward in orbit',
    (id) => {
      const path = paths.get(id)!;
      const docked = (lapses.get(id) ?? []).filter(
        (lapse) => lapse.craft === 'gemini' && path.phaseAt('gemini', lapse.t)?.kind === 'docked',
      );

      expect(docked.length).toBeGreaterThan(0);
    },
  );
});

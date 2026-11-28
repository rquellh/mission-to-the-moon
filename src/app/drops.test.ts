/**
 * Where a craft lets go of a part at one of the flight's events
 * (dropsAtEvents), and where one turns end for end or leaves the craft it
 * was docked to (turnsAtEvents), read from the vehicle file: the stops an
 * every-event tour rests just after, so the part is seen falling away, or
 * the turn or the undocking is seen playing.
 */
import { describe, expect, it } from 'vitest';
import { bundle as apollo8 } from '../content/missions/apollo-8/index.ts';
import { bundle as apollo9 } from '../content/missions/apollo-9/index.ts';
import { bundle as apollo11 } from '../content/missions/apollo-11/index.ts';
import { bundle as apollo13 } from '../content/missions/apollo-13/index.ts';
import type { MissionBundle } from '../content/missions/bundle.ts';
import { bundle as gemini3 } from '../content/missions/gemini-3/index.ts';
import { bundle as gemini7 } from '../content/missions/gemini-7/index.ts';
import { bundle as gemini8 } from '../content/missions/gemini-8/index.ts';
import { bundle as gemini10 } from '../content/missions/gemini-10/index.ts';
import { bundle as gemini11 } from '../content/missions/gemini-11/index.ts';
import { elapsedToSeconds } from '../content/types.ts';
import { buildFlightPath, partingsAtEvents } from '../sim/index.ts';
import { dropsAtEvents, turnsAtEvents } from './drops.ts';

/** The ids of the events at which the flight lets go of a part. */
function dropsOf(bundle: MissionBundle): string[] {
  const times = bundle.mission.events.map((event) => elapsedToSeconds(event.elapsed));
  return dropsAtEvents(bundle, times).map((time) => bundle.mission.events[times.indexOf(time)]!.id);
}

describe('dropsAtEvents', () => {
  it('finds each stage and module let go at an event (Apollo 11)', () => {
    expect(dropsOf(apollo11)).toEqual([
      'first-stage-separation',
      'lm-extraction',
      'ascent-stage-jettison',
      'cm-sm-separation',
    ]);
  });

  it('leaves out parts another ship takes on (Eagle undocking), parts left on the Moon (its liftoff), and parachutes opening', () => {
    const ids = dropsOf(apollo11);

    for (const id of ['undocking', 'lunar-liftoff', 'docking', 'parachutes'])
      expect(ids).not.toContain(id);
  });

  it('leaves out parachutes let go at splashdown: the clock stops on the event, and they fade out there with it stopped (Apollo 8, Gemini 10 and 11)', () => {
    for (const bundle of [apollo8, gemini10, gemini11])
      expect(dropsOf(bundle)).not.toContain('splashdown');
  });

  it("finds a lander's two stages let go in Earth orbit (Apollo 9)", () => {
    const ids = dropsOf(apollo9);

    expect(ids).toContain('descent-stage-jettison');
    expect(ids).toContain('ascent-stage-jettison');
  });

  it('does not count a module drawn damaged in its place as let go, but finds it cast off later (Apollo 13)', () => {
    const ids = dropsOf(apollo13);

    expect(ids).not.toContain('oxygen-tank');
    expect(ids).toContain('service-module-separation');
  });

  it('counts a part only where an event is at its change (Gemini 3: the first stage has a stop, the second stage and the sections let go before entry do not)', () => {
    expect(dropsOf(gemini3)).toEqual(['first-stage-falls-away']);
  });

  it('finds none when no event is at the change', () => {
    expect(dropsAtEvents(apollo11, [])).toEqual([]);
  });
});

/** The ids of the events at which a craft turns end for end or leaves the craft it was docked to, as main.ts finds them. */
function turnsOf(bundle: MissionBundle): string[] {
  const times = bundle.mission.events.map((event) => elapsedToSeconds(event.elapsed));
  const partings = partingsAtEvents(buildFlightPath(bundle.flight), times);
  return turnsAtEvents(bundle, times, partings).map(
    (time) => bundle.mission.events[times.indexOf(time)]!.id,
  );
}

describe('turnsAtEvents', () => {
  it('finds a craft turning to fly blunt end first (Gemini 3)', () => {
    expect(turnsOf(gemini3)).toEqual(['blunt-end-forward']);
  });

  it('finds a craft leaving the craft it was docked to, which goes on as its own ship (Gemini 8: the Agena, left in orbit), and its turn at station keeping', () => {
    expect(turnsOf(gemini8)).toEqual(['station-keeping', 'undocking']);
  });

  it('finds the turn as two craft dock, and the turn and the leaving as they undock (Gemini 10)', () => {
    expect(turnsOf(gemini10)).toEqual(['docking', 'undocking']);
  });

  it('finds a turn of the other craft too, and one where a part also falls away (Gemini 7: Gemini VI-A apart for the night, and retrofire)', () => {
    const ids = turnsOf(gemini7);

    expect(ids).toEqual(['apart-for-the-night', 'retrofire']);
    expect(dropsOf(gemini7)).toContain('retrofire');
  });

  it('finds none on Apollo 11: Eagle undocking is a parting, and every other change there lets go of a part or is a shape that keeps its own way', () => {
    expect(turnsOf(apollo11)).toEqual([]);
  });

  it('leaves out a capsule on its own, which still falls heat shield first (Gemini 11, uncovering the heat shield)', () => {
    expect(turnsOf(gemini11)).toEqual(['back-down', 'tether']);
  });

  it("leaves out a change from a launch stack, whose turn is the stack's own (Apollo 8, moving away from the third stage), and finds the turn back after (one more push away)", () => {
    expect(turnsOf(apollo8)).toEqual(['second-push-away']);
  });

  it('leaves out a parting, which a stop already shows, and finds the undocking without it (Apollo 11, Columbia leaving Eagle)', () => {
    const times = apollo11.mission.events.map((event) => elapsedToSeconds(event.elapsed));
    const undocking = times[apollo11.mission.events.findIndex(({ id }) => id === 'undocking')]!;

    expect(turnsAtEvents(apollo11, times, [])).toEqual([undocking]);
  });

  it('does not count a part let go, which no other ship takes on, as leaving a craft (Apollo 13, Aquarius cast off)', () => {
    expect(turnsOf(apollo13)).not.toContain('farewell-aquarius');
    expect(dropsOf(apollo13)).toContain('farewell-aquarius');
  });

  it('finds none when no event is at the change', () => {
    expect(turnsAtEvents(gemini8, [], [])).toEqual([]);
  });
});

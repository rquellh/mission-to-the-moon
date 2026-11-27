/**
 * Where a craft lets go of a part at one of the flight's events
 * (dropsAtEvents), read from the vehicle file: the stops an every-event tour
 * rests just after, so the part is seen falling away.
 */
import { describe, expect, it } from 'vitest';
import { bundle as apollo9 } from '../content/missions/apollo-9/index.ts';
import { bundle as apollo11 } from '../content/missions/apollo-11/index.ts';
import { bundle as apollo13 } from '../content/missions/apollo-13/index.ts';
import type { MissionBundle } from '../content/missions/bundle.ts';
import { bundle as gemini3 } from '../content/missions/gemini-3/index.ts';
import { elapsedToSeconds } from '../content/types.ts';
import { dropsAtEvents } from './drops.ts';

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

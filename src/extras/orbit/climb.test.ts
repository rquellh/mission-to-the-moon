/**
 * The climb "Fly to orbit" reads from a flight's own files, and the words
 * it says the real times with. How the game turns a climb into stages to
 * drop, and the event its end tells, are in rocket.test.ts; every flight
 * is checked in src/sim/test/all-missions.test.ts.
 *
 * Run: npx vitest run src/extras/orbit/climb.test.ts
 */
import { describe, expect, it } from 'vitest';
import { bundle as apollo11 } from '../../content/missions/apollo-11/index.ts';
import { bundle as apollo17 } from '../../content/missions/apollo-17/index.ts';
import type { MissionBundle } from '../../content/missions/bundle.ts';
import { bundle as gemini8 } from '../../content/missions/gemini-8/index.ts';
import type { ElapsedTime } from '../../content/types.ts';
import { capitalize, climbFor, sayElapsed } from './climb.ts';

/** Each part let go on the way up: its name in words, its cited time, and whether that time is only planned. */
function dropsOf(bundle: MissionBundle) {
  return climbFor(bundle)?.drops.map(({ name, at, planned }) => [name, at.value, planned]);
}

/** Where a climb starts and ends, and the story's events there. */
function endsOf(bundle: MissionBundle) {
  const climb = climbFor(bundle);
  return (
    climb && {
      rocket: climb.rocket,
      liftoff: climb.liftoff,
      end: climb.end,
      liftoffEvent: climb.liftoffEvent?.id,
      orbit: climb.orbit?.id,
    }
  );
}

describe('climbFor', () => {
  it.each([
    [
      "Apollo 11's Saturn V: every part it let go of, in order, up to its second stage",
      apollo11,
      [
        ['the first stage', '000:02:42.30', false],
        ['the ring between the first and second stages', '000:03:12.3', false],
        ['the launch escape tower', '000:03:17.9', false],
        ['the second stage', '000:09:09.00', false],
      ],
    ],
    [
      "Gemini 8's Titan II: its second stage let go as the spacecraft reached orbit",
      gemini8,
      [
        ['the first stage', '000:02:35.29', false],
        ['the second stage', '000:06:05.66', false],
      ],
    ],
    [
      "Apollo 17's Saturn V: its escape tower has only a planned time",
      apollo17,
      [
        ['the first stage', '000:02:42.9', false],
        ['the ring between the first and second stages', '000:03:12.9', false],
        ['the launch escape tower', '000:03:19', true],
        ['the second stage', '000:09:20.6', false],
      ],
    ],
  ])('reads %s', (_name, bundle, expected) => {
    expect(dropsOf(bundle)).toEqual(expected);
  });

  it.each([
    [
      'at orbit insertion, after the last part let go',
      apollo11,
      {
        rocket: 'Saturn V (SA-506)',
        liftoff: 0.63,
        end: 709.33,
        liftoffEvent: 'liftoff',
        orbit: 'earth-orbit-insertion',
      },
    ],
    [
      'with the last part let go, when that was orbit insertion',
      gemini8,
      {
        rocket: 'Titan II Gemini Launch Vehicle (GLV-8)',
        liftoff: 0,
        end: 365.66,
        liftoffEvent: 'liftoff',
        orbit: 'in-orbit',
      },
    ],
  ])('ends the climb %s', (_name, bundle, expected) => {
    expect(endsOf(bundle)).toEqual(expected);
  });
});

describe('sayElapsed', () => {
  it.each<[ElapsedTime, string]>([
    ['000:02:42.30', '2 minutes 42.30 seconds'],
    ['000:06:05.66', '6 minutes 5.66 seconds'],
    ['000:00:00.63', '0.63 seconds'],
    ['000:00:01', '1 second'],
    ['003:15:23.0', '3 hours 15 minutes 23.0 seconds'],
    ['001:00:09', '1 hour 0 minutes 9 seconds'],
  ])('says %s as "%s"', (elapsed, words) => {
    expect(sayElapsed(elapsed)).toBe(words);
  });
});

describe('capitalize', () => {
  it.each([
    ['the first stage', 'The first stage'],
    ['2 minutes 42.30 seconds', '2 minutes 42.30 seconds'],
    ['', ''],
  ])('makes "%s" "%s"', (text, expected) => {
    expect(capitalize(text)).toBe(expected);
  });
});

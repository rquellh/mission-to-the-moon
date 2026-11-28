/**
 * Where and when each lunar module landed, read from a flight's own files,
 * and the words the landings' cards write them in. The cards themselves are
 * tested in landing-sites.test.ts, with two or three real flights; here are
 * the rules that hold for all six, and the edges no card shows.
 */
import { describe, expect, it } from 'vitest';
import { loadBundle } from '../../content/missions/index.ts';
import { elapsedToSeconds } from '../../content/types.ts';
import {
  LANDING_MISSIONS,
  elapsedInWords,
  eventAtOrBefore,
  formatLatitude,
  formatLongitude,
  landingOf,
  utcInWords,
} from './landings.ts';

describe('landingOf', () => {
  // The card says "When it landed" with this event's time, so it must be the touchdown itself.
  it.each(LANDING_MISSIONS)(
    "finds the touchdown in %s's story, not an earlier event",
    async (id) => {
      const landing = landingOf(await loadBundle(id));

      expect(landing?.event?.id).toBe('landing');
    },
  );

  it.each([
    ['apollo-13', 'its lunar module never reached the Moon'],
    ['apollo-8', 'it carried no lunar module'],
  ])('finds no landing for %s: %s', async (id) => {
    expect(landingOf(await loadBundle(id))).toBeNull();
  });
});

describe('eventAtOrBefore', () => {
  it.each([
    ['at the moment of an event', '102:45:39.9', 'landing'],
    ['less than half a second before an event', '102:45:39.5', 'landing'],
    ['between two events', '102:40:00', 'program-alarm'],
  ] as const)('finds the event %s', async (_when, elapsed, id) => {
    const { mission } = await loadBundle('apollo-11');

    expect(eventAtOrBefore(mission.events, elapsedToSeconds(elapsed))?.id).toBe(id);
  });

  it('finds none before the first event', async () => {
    const { mission } = await loadBundle('apollo-11');

    // Apollo 11's first event, liftoff, is at 0.63 seconds.
    expect(eventAtOrBefore(mission.events, 0)).toBeUndefined();
  });
});

describe('formatLatitude and formatLongitude', () => {
  it('write zero degrees with no direction', () => {
    expect(formatLatitude(0)).toBe('0°');
    expect(formatLongitude(0)).toBe('0°');
  });
});

describe('elapsedInWords', () => {
  it.each([
    [
      'drops leading zeros and keeps a fraction as printed',
      '108:15:09.30',
      '108 hours 15 minutes 9.30 seconds',
    ],
    ['leaves out the hours under an hour', '0:12:05', '12 minutes 5 seconds'],
    ['keeps the minutes after the hours, even none', '104:00:35', '104 hours 0 minutes 35 seconds'],
    ['says seconds alone under a minute', '0:00:09.5', '9.5 seconds'],
    ['says one of each in the singular', '1:01:01', '1 hour 1 minute 1 second'],
  ] as const)('%s', (_rule, elapsed, words) => {
    expect(elapsedInWords(elapsed)).toBe(words);
  });
});

describe('utcInWords', () => {
  it.each([
    [
      'with a fraction of a second',
      '1971-02-05T09:18:11.3Z',
      'February 5, 1971, at 09:18:11.3 universal time',
    ],
    ['to the minute', '1969-07-20T20:17Z', 'July 20, 1969, at 20:17 universal time'],
    [
      'on the day in universal time, whatever the computer’s own',
      '1972-04-21T02:23:35Z',
      'April 21, 1972, at 02:23:35 universal time',
    ],
    ['with a date and no time', '1969-07-20', 'July 20, 1969'],
    ['as nothing when it is not a date', 'the day of the landing', ''],
  ])('writes a time %s', (_precision, iso, words) => {
    expect(utcInWords(iso)).toBe(words);
  });
});

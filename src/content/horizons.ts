/**
 * The JPL Horizons citations behind a flight plan's `sky` samples: where the
 * Moon and the Sun were, and which point on Earth was under the Moon. Each
 * flight keeps only its own sample times (printed by tools/sky.mjs); the
 * address of each table and the citation's wording are the same for all.
 */
import type { Citation } from './types.ts';

/** The address of one Horizons observer table at a flight's sample times, which returns the cited values. */
function query(command: string, center: string, quantities: string, times: string): string {
  return `https://ssd.jpl.nasa.gov/api/horizons.api?format=text&COMMAND=%27${command}%27&CENTER=%27${center}%27&QUANTITIES=%27${quantities}%27&OBJ_DATA=%27NO%27&CSV_FORMAT=%27YES%27&MAKE_EPHEM=%27YES%27&EPHEM_TYPE=%27OBSERVER%27&ANG_FORMAT=%27DEG%27&TIME_TYPE=%27UT%27${times}`;
}

/** The table of the Moon (301) seen from Earth's center, for its ecliptic longitude. */
export function moonFromEarth(times: string): string {
  return query('301', '500@399', '31', times);
}

/** The table of Earth (399) seen from the Moon's center, for the longitude under the Moon. */
export function earthFromMoon(times: string): string {
  return query('399', '500@301', '14', times);
}

/** The table of the Sun (10) seen from Earth's center, for its ecliptic longitude. */
export function sunFromEarth(times: string): string {
  return query('10', '500@399', '31', times);
}

/** One value in a Horizons table: what it is of, its column, its time, and the table's address. */
export function horizons(target: string, quantity: string, time: string, url: string): Citation {
  return {
    source: 'jpl-horizons',
    locator: `Observer table, ${target}, ${quantity}, ${time} UT`,
    url,
  };
}

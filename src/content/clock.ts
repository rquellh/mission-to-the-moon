/**
 * Number helpers for the flight files whose reports print times in seconds
 * and positions in degrees and minutes: a time on the mission clock, and an
 * angle in decimal degrees.
 */
import type { ElapsedTime } from './types.ts';

/** Seconds on the mission clock as "hhh:mm:ss.sss" (negative before lift-off). */
export function clockTime(seconds: number): ElapsedTime {
  const sign = seconds < 0 ? '-' : '';
  const total = Math.round(Math.abs(seconds) * 1000) / 1000;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total - hours * 3600) / 60);
  const rest = (total - hours * 3600 - minutes * 60).toFixed(3).replace(/\.?0+$/, '');
  const [whole = '0', fraction] = rest.split('.');
  const secondsText = whole.padStart(2, '0') + (fraction ? `.${fraction}` : '');
  return `${sign}${String(hours).padStart(3, '0')}:${String(minutes).padStart(2, '0')}:${secondsText}` as ElapsedTime;
}

/** Degrees, minutes and seconds as printed, in decimal degrees. */
export function degrees(whole: number, minutes: number, seconds = 0): number {
  return whole + minutes / 60 + seconds / 3600;
}

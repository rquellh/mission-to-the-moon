/**
 * The two citing helpers every flight plan and vehicle file uses: a value,
 * or a time on the mission clock, together with the sources that give it.
 */
import type { Citation, Cited, ElapsedTime } from './types.ts';

/** A value together with where it comes from: one citation or more. */
export function cite<T>(value: T, citation: Citation, ...more: Citation[]): Cited<T> {
  return { value, citations: [citation, ...more] };
}

/** A time on the mission clock together with where it comes from: one citation or more. */
export function at(
  elapsed: ElapsedTime,
  citation: Citation,
  ...more: Citation[]
): Cited<ElapsedTime> {
  return { value: elapsed, citations: [citation, ...more] };
}

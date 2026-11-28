/**
 * How long after liftoff a story's moment came, in words, as "Land on the
 * Moon" and "Dock two spacecraft" say it under the real landing or docking.
 */
import type { ElapsedTime, Mission, MissionEvent } from '../../content/types.ts';
import { formatDate } from '../../ui/format.ts';

/**
 * "6 hours 33 minutes 16 seconds", keeping the precision the story prints
 * ("37.1 seconds"); no part that is zero. With `days`, whole days come out
 * of the hours, for a flight to the Moon, which takes days: "4 days 6 hours
 * 45 minutes 39.9 seconds" (our arithmetic).
 */
export function elapsedInWords(elapsed: ElapsedTime, { days }: { days: boolean }): string {
  const [h = '0', m = '0', s = '0'] = elapsed.replace('-', '').split(':');
  const unit = (count: string, one: string): string =>
    `${count} ${Number(count) === 1 ? one : `${one}s`}`;
  const wholeDays = days ? Math.floor(Number(h) / 24) : 0;
  const hours = days ? Number(h) % 24 : Number(h);
  const parts: string[] = [];
  if (wholeDays) parts.push(unit(String(wholeDays), 'day'));
  if (hours) parts.push(unit(String(hours), 'hour'));
  if (Number(m)) parts.push(unit(String(Number(m)), 'minute'));
  if (Number(s)) parts.push(unit(s.replace(/^0(?=\d)/, ''), 'second'));
  return parts.join(' ');
}

/** When a story's moment came: the day its flight lifted off and how long after, or just how long after liftoff. */
export function whenLine(
  mission: Mission,
  event: MissionEvent,
  options: { days: boolean },
): string {
  return mission.launch
    ? `${mission.name} lifted off on ${formatDate(new Date(mission.launch.value.utc))}. This came ${elapsedInWords(event.elapsed, options)} later.`
    : `This came ${elapsedInWords(event.elapsed, options)} after liftoff.`;
}

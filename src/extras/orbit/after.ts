/**
 * After a run that reached orbit: the real climb, from the flight's own
 * story and with its sources, and what's next.
 */
import {
  elapsedToSeconds,
  type Citation,
  type Mission,
  type MissionEvent,
} from '../../content/types.ts';
import { sourcesBlock } from '../../ui/citations.ts';
import { el } from '../../ui/dom.ts';
import { formatDate, monthOf } from '../../ui/format.ts';
import type { ExtraContext, UpNextOptions } from '../types.ts';
import type { Climb } from './climb.ts';
import { realEnd, type Rocket } from './rocket.ts';
import { TEXT } from './words.ts';

/** The day of a story's event: its own time when the story gives one, else the launch's plus the event's time on the mission clock (our arithmetic). */
function dayOf(mission: Mission, event: MissionEvent): string {
  if (event.utc) return formatDate(new Date(event.utc));
  const launch = Date.parse(mission.launch?.value.utc ?? '');
  if (Number.isNaN(launch)) return '';
  return formatDate(new Date(launch + elapsedToSeconds(event.elapsed) * 1000));
}

/** The rocket's name as its flight's story gives it, without its serial number: "Saturn V". */
export const rocketName = (mission: Mission): string | undefined =>
  mission.launch?.value.vehicle.replace(/\s*\([^)]*\)\s*$/, '');

/**
 * The real climb: the event at orbit insertion with its day and time (or,
 * when the story has none, its liftoff with the day alone), the real drop
 * times, and all their sources. Null when the story has neither event.
 */
export function realStory(rocket: Rocket): HTMLDivElement | null {
  const { mission, drops } = rocket;
  const end = realEnd(rocket);
  if (!end) return null;
  const { event } = end;
  const day = dayOf(mission, event);
  const story = el('div', 'orbit__real');
  const title = el('h3', 'extra-heading', TEXT.realHeading(mission.name, event.title));
  title.setAttribute('data-testid', 'orbit-real-title');
  story.append(
    el('p', 'orbit__label', TEXT.realLabel),
    title,
    el('p', 'extra-text', event.text.short),
  );
  if (end.atOrbit) story.append(el('p', 'extra-note', TEXT.realWhen(day, event.elapsed)));
  else if (day) story.append(el('p', 'extra-note', TEXT.realDay(day)));
  const citations: Citation[] = [...event.citations];
  const discrepancies: Array<string | undefined> = [event.discrepancy];
  if (!event.utc && mission.launch) {
    citations.push(...mission.launch.citations);
    discrepancies.push(mission.launch.discrepancy);
  }
  const times = el('div', 'orbit__drops');
  // A time the files give only as planned is not a real one, so it is left out.
  for (const { drop: real } of drops.filter(({ drop: shown }) => !shown.planned)) {
    times.append(el('p', undefined, TEXT.realDrop(real.name.replace(/^the /, ''), real.at.value)));
    citations.push(...real.at.citations);
    discrepancies.push(real.at.discrepancy);
  }
  if (times.childElementCount > 0) story.append(times);
  if (citations.length > 0) story.append(sourcesBlock(citations, ...discrepancies));
  return story;
}

/** What's next: back to the flight behind the sheet, or the flight where this liftoff really happened. */
export function nextStep(
  context: ExtraContext,
  params: URLSearchParams,
  climb: Climb,
): Omit<UpNextOptions, 'actions'> {
  const summary = (id: string) => context.summaries.find((each) => each.id === id);
  if (context.origin === 'flight') {
    const flight = summary(context.missionId)?.name ?? context.missionId;
    // "After liftoff" only when the flight was left at this rocket's liftoff.
    const atLiftoff =
      params.get('mission') === climb.missionId && params.get('event') === climb.liftoffEvent?.id;
    return {
      title: TEXT.pickUp(flight, atLiftoff),
      line: TEXT.waiting,
      primary: { label: TEXT.back(flight), run: () => context.close() },
    };
  }
  const month = monthOf(summary(climb.missionId)?.date ?? '');
  return {
    title: TEXT.seeReal,
    line: TEXT.flightAndMonth(climb.missionName, month),
    sentence: TEXT.opensAt,
    mission: climb.missionId,
    primary: {
      label: TEXT.fly(climb.missionName),
      run: () =>
        context.openMission(
          climb.missionId,
          climb.liftoffEvent ? { event: climb.liftoffEvent.id } : { t: climb.liftoffAt },
        ),
    },
  };
}

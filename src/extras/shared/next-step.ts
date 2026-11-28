/**
 * What's next at the end of a run, as "Land on the Moon" and "Dock two
 * spacecraft" both offer it: back to the flight waiting behind the sheet,
 * or the flight where the game's moment (the landing, the docking) really
 * happened. Each game gives the words that are its own.
 */
import type { Mission, MissionEvent } from '../../content/types.ts';
import { monthOf } from '../../ui/format.ts';
import type { ExtraContext, UpNextOptions } from '../types.ts';

/** The real moment a run ends on: its flight's story, and the event in it. */
export interface RealMoment {
  mission: Mission;
  event: MissionEvent;
}

/** The words of what's next that differ from game to game. */
export interface NextStepWords {
  /** The title back to a flight, "after the landing" when it was left at the moment shown. */
  pickUp: (flight: string, atTheMoment: boolean) => string;
  /** The title from the list: "See the real landing". */
  seeReal: string;
  /** Where the real moment's flight opens. */
  opensAt: (event: MissionEvent) => string;
}

const TEXT = {
  waiting: 'Your flight is waiting where you left it.',
  back: (flight: string): string => `Back to ${flight}`,
  flightAndMonth: (name: string, month: string): string => (month ? `${name}, ${month}` : name),
  fly: (name: string): string => `Fly ${name}`,
} as const;

/**
 * What's next: back to the flight waiting behind the sheet, or the flight
 * where the moment really happened; when that story did not load, the
 * first flight to do it (`firstId`), which can still be flown.
 */
export function nextStep(
  context: ExtraContext,
  params: URLSearchParams,
  real: RealMoment | null,
  firstId: string,
  words: NextStepWords,
): UpNextOptions {
  if (context.origin === 'flight') {
    const flight =
      context.summaries.find((summary) => summary.id === context.missionId)?.name ??
      context.missionId;
    // "After the landing" only when the flight was left at the moment shown here.
    const atTheMoment =
      real !== null &&
      real.mission.id === context.missionId &&
      params.get('event') === real.event.id;
    return {
      title: words.pickUp(flight, atTheMoment),
      line: TEXT.waiting,
      primary: { label: TEXT.back(flight), run: () => context.close() },
    };
  }
  if (real) {
    const { mission, event } = real;
    return {
      title: words.seeReal,
      line: TEXT.flightAndMonth(mission.name, monthOf(mission.launch?.value.utc ?? '')),
      sentence: words.opensAt(event),
      mission: mission.id,
      primary: {
        label: TEXT.fly(mission.name),
        run: () => context.openMission(mission.id, { event: event.id }),
      },
    };
  }
  // The story of the first flight did not load: that flight can still be flown.
  const first = context.summaries.find((summary) => summary.id === firstId);
  const name = first?.name ?? firstId;
  return {
    title: words.seeReal,
    line: TEXT.flightAndMonth(name, monthOf(first?.date ?? '')),
    mission: firstId,
    primary: {
      label: TEXT.fly(name),
      run: () => context.openMission(firstId, { start: 'explore' }),
    },
  };
}

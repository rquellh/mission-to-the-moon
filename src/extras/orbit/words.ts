/**
 * The words "Fly to orbit" puts on screen and says aloud, and how each is
 * picked for the flight as it is now: the read-outs' words, the coach line,
 * the goals of a run, and what the picture shows.
 */
import type { ElapsedTime } from '../../content/types.ts';
import type { Level } from '../shared/levels.ts';
import type { Goal } from '../shared/run-end.ts';
import { capitalize, sayElapsed, type Climb } from './climb.ts';
import {
  RULES,
  canDrop,
  fuelShare,
  heightBand,
  speedShare,
  type Ahead,
  type Flight,
  type RunGoals,
  type Tip,
} from './game.ts';

/** The height bands from the ground up, one pip each on the height read-out. */
export const BANDS = ['thick', 'thin', 'space'] as const;

/** Where a run is: before it, picking a rocket, flying, in orbit, or out of fuel (coming down, then at rest). */
export type Phase = 'intro' | 'choosing' | 'flying' | 'orbit' | 'coming-home' | 'home';
/** Out of fuel: the spacecraft coming down under its parachutes, or at rest. */
export const isOut = (phase: Phase): boolean => phase === 'coming-home' || phase === 'home';

export const TEXT = {
  loading: 'Getting the rocket ready.',
  // Cited in facts.ts (WHAT_AN_ORBIT_IS).
  lead: 'Going up gets a rocket to space. Going sideways very fast is what keeps it there. That is an orbit.',
  // Cited in facts.ts (THE_CLIMB); the steps are the game's.
  how: 'Climb straight up through the thick air first. Then tip the rocket over, one step at a time, to build sideways speed.',
  goal: 'Drop each stage when it is empty. Reach orbit speed before the fuel runs out.',
  // "Apollo 11's rocket: the Saturn V", the rocket as the flight's story names it.
  rocketLine: (flight: string, rocket: string | undefined): string =>
    rocket ? `${flight}'s rocket: the ${rocket}` : `${flight}'s rocket`,
  rule: 'Each press tips the rocket one step. It stays there until you tip it back.',
  // Under the level picker, for the level chosen.
  levels: {
    easy: 'Plenty of fuel, and an empty stage soon drops by itself.',
    hard: 'Less fuel, and an empty stage hangs on longer.',
  } satisfies Record<Level, string>,
  start: 'Start',
  // Over the folded sources under Start: the game's sentences about the real flights that they back.
  sourcesFor:
    'Where the sentences on what an orbit is, the climb through the thick air, the computers that steered, and the spacecraft coming down in the ocean come from:',
  another: 'Try another rocket',
  startOver: 'Start over',
  tip: { back: 'Tip back', over: 'Tip over' } satisfies Record<Tip, string>,
  drop: 'Drop it',
  dropWhen: 'when a stage is empty',
  dropWhich: (stage: string): string => `the ${stage} stage`,
  controls: 'Rocket controls',
  choose: 'Pick a rocket',
  choice: (flight: string): string => `${flight}'s rocket`,
  stageNames: ['first', 'second', 'third'],
  fuel: (stage: string): string => `${capitalize(stage)} stage fuel`,
  fuelWord: { plenty: 'Plenty', low: 'Getting low', almost: 'Almost out', empty: 'Empty' },
  height: 'Height',
  heightWord: { thick: 'Thick air', thin: 'Thin air', space: 'Space' } satisfies Record<
    (typeof BANDS)[number],
    string
  >,
  speed: 'Sideways speed',
  speedWord: { slow: 'Slow', picking: 'Picking up', fast: 'Fast', orbit: 'Orbit speed' },
  tilt: 'Tilt',
  tiltWord: {
    straight: 'Straight up',
    leaning: 'Leaning over',
    halfway: 'Halfway over',
    nearly: 'Nearly flat',
    flat: 'Flat',
  },
  coach: {
    thickAir: 'Go straight up first. The air down here is thick.',
    startTipping: 'The air is thin now. Start tipping over.',
    stageEmpty: (stage: string, next: string): string =>
      `The ${stage} stage is empty. Drop it, and the ${next} stage will light.`,
    heldBack: 'The air here still holds you back. Climb to the orbit line to go faster.',
    // By where the path ahead ends.
    path: {
      orbit: 'That will do it. Hold this tilt until you reach orbit speed.',
      slow: 'Keep tipping over. You need more sideways speed to stay up.',
      low: 'Too flat too soon. Tip back and climb up to the orbit line.',
    } satisfies Record<Ahead['outcome'], string>,
  },
  // The short messages, each in the coach line's place for a few seconds.
  tooThick: 'The air is too thick to tip that far. Climb higher first.',
  notYet: (stage: string): string => `Not yet. The ${stage} stage still has fuel.`,
  lastStage: 'This is the last stage. It stays on all the way to orbit.',
  droppedItself: (stage: string): string => `The ${stage} stage dropped by itself.`,
  // Said to screen readers.
  liftoff: 'Liftoff. Go straight up first.',
  backOnPad: 'You are back on the launch pad.',
  fuelLow: (stage: string): string => `${capitalize(stage)} stage fuel is getting low.`,
  fuelAlmost: (stage: string): string => `${capitalize(stage)} stage fuel is almost out.`,
  dropped: (stage: string, next: string): string =>
    `${capitalize(stage)} stage dropped. The ${next} stage is burning.`,
  // The endings.
  inOrbit: 'You are in orbit.',
  // The spacecraft letting go and coming down in the ocean is cited in facts.ts (COMING_DOWN).
  outOfFuel:
    'Out of fuel, and not fast enough to stay up. The spacecraft lets go of the rocket and comes down in the ocean under its parachutes. No orbit this time.',
  // The three stars of a run: what each is for when it was earned and when not, and a tip when not.
  goals: {
    orbit: {
      met: 'Reached orbit',
      missed: 'Reach orbit',
      tip: 'Tip over a step at a time once the air thins, and save the fuel for speed.',
    },
    droppedAll: {
      met: 'Dropped every stage yourself',
      missed: 'Drop every stage yourself',
      tip: 'Press Drop it as soon as a stage is empty.',
    },
    spareFuel: {
      met: 'Fuel to spare',
      missed: 'Fuel to spare',
      tip: 'Tip over as soon as the air lets you, and drop each stage at once.',
    },
  } satisfies Record<keyof RunGoals, { met: string; missed: string; tip: string }>,
  realLabel: 'What really happened',
  realHeading: (flight: string, title: string): string => `${flight}: ${title}`,
  realWhen: (day: string, elapsed: ElapsedTime): string =>
    day
      ? `${day}. ${sayElapsed(elapsed)} after liftoff.`
      : `${capitalize(sayElapsed(elapsed))} after liftoff.`,
  // Under the liftoff, told when the story has no event at orbit insertion: the date alone.
  realDay: (day: string): string => `${day}.`,
  realDrop: (part: string, at: ElapsedTime): string =>
    `The real ${part} dropped away at ${sayElapsed(at)}.`,
  // What's next. From a flight: back to it.
  pickUp: (flight: string, atLiftoff: boolean): string =>
    atLiftoff ? `Pick up ${flight} after liftoff` : `Pick up ${flight}`,
  waiting: 'Your flight is waiting where you left it.',
  back: (flight: string): string => `Back to ${flight}`,
  // From the list: the flight where this liftoff really happened.
  seeReal: 'See the real liftoff',
  flightAndMonth: (name: string, month: string): string => (month ? `${name}, ${month}` : name),
  opensAt: 'Opens at liftoff.',
  fly: (name: string): string => `Fly ${name}`,
  // The simplification, said once in plain words, with the flight's own climb time.
  // The computers steering the real rockets are cited in facts.ts (COMPUTERS_STEERED).
  toy: (minutes: string): string =>
    `A practice toy, not a simulator. Computers steered the real rocket, not the crew, and its climb took about ${minutes} minutes. The heights and speeds here are not the real ones.`,
  noWebgl: 'This browser cannot draw 3D pictures, so the climb is drawn as a simple picture.',
  keyHint: { back: 'Left arrow', drop: 'Space', over: 'Right arrow' },
  // The labels over the picture.
  thickAirLabel: 'Thick air',
  orbitLabel: 'Orbit',
  aheadLabel: 'when the fuel runs out',
  // What the picture shows, for screen readers, after the approved pictures' own descriptions.
  picture: {
    pad: 'The rocket standing on the launch pad. High above it, a dashed line marks orbit.',
    flying:
      'The rocket climbing toward the dashed orbit line. Its path ahead ends in a ring where the fuel runs out.',
    orbit:
      'The spacecraft and its last stage flying along the orbit line, high above the thick air.',
    home: 'Out of fuel. The spacecraft has let go of the rocket and is coming down toward the sea under three parachutes.',
  },
} as const;

/** Whole minutes in words, for the toy note: "twelve". */
const NUMBER_WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
  'twenty',
] as const;

/** "first", "second", "third": a stage by its place, counting from the bottom. */
export const stageName = (stage: number): string => TEXT.stageNames[stage] ?? '';

/** What the height read-out says. */
export const heightWord = (flight: Flight): string => TEXT.heightWord[heightBand(flight)];

/** What the sideways speed read-out says. */
export function speedWord(flight: Flight): string {
  const share = speedShare(flight);
  if (share >= 1) return TEXT.speedWord.orbit;
  if (share >= 0.6) return TEXT.speedWord.fast;
  return share >= 0.15 ? TEXT.speedWord.picking : TEXT.speedWord.slow;
}

/** What the tilt read-out says: halfway is half of the most tilt, flat is all of it. */
export function tiltWord({ tilt }: Flight): string {
  if (tilt <= 0) return TEXT.tiltWord.straight;
  if (tilt >= RULES.maxTilt) return TEXT.tiltWord.flat;
  if (tilt * 2 === RULES.maxTilt) return TEXT.tiltWord.halfway;
  return tilt * 2 < RULES.maxTilt ? TEXT.tiltWord.leaning : TEXT.tiltWord.nearly;
}

/** What the fuel strip says of the bottom stage's tank. */
export function fuelWord(flight: Flight): string {
  const share = fuelShare(flight);
  if (share > 0.5) return TEXT.fuelWord.plenty;
  if (share > 0.2) return TEXT.fuelWord.low;
  return share > 0 ? TEXT.fuelWord.almost : TEXT.fuelWord.empty;
}

/**
 * The three goals of a run that ended, for the stars: worded for how it
 * went, with a tip under each one missed. A run that ran out of fuel missed
 * them all, and only the first, orbit, gets its tip.
 */
export function goalsOf(goals: RunGoals): readonly [Goal, Goal, Goal] {
  const goal = (key: keyof RunGoals, tip: boolean): Goal => {
    const words = TEXT.goals[key];
    if (goals[key]) return { label: words.met, met: true };
    return tip
      ? { label: words.missed, met: false, tip: words.tip }
      : { label: words.missed, met: false };
  };
  return [goal('orbit', true), goal('droppedAll', goals.orbit), goal('spareFuel', goals.orbit)];
}

/**
 * What the coach line says, the first that applies: a stage is empty; in the
 * thick air; held back by the thin air's speed; just clear of the thick air
 * and still nearly upright; then by where the path ahead ends.
 */
export function guidance(flight: Flight, look: Ahead | null): string {
  if (canDrop(flight))
    return TEXT.coach.stageEmpty(stageName(flight.stage), stageName(flight.stage + 1));
  const band = heightBand(flight);
  if (band === 'thick') return TEXT.coach.thickAir;
  if (band === 'thin' && flight.sideways >= RULES.thinAirSpeed) return TEXT.coach.heldBack;
  if (band === 'thin' && flight.tilt <= RULES.thickAirTilt) return TEXT.coach.startTipping;
  return TEXT.coach.path[look?.outcome ?? 'slow'];
}

/** The climb's length in whole minutes, as a word. */
export function climbMinutes(climb: Climb): string {
  const minutes = Math.round((climb.end - climb.liftoff) / 60);
  return NUMBER_WORDS[minutes] ?? String(minutes);
}

/** What the picture shows in each phase, for screen readers. */
export function pictureWords(phase: Phase): string {
  if (phase === 'flying') return TEXT.picture.flying;
  if (phase === 'orbit') return TEXT.picture.orbit;
  return isOut(phase) ? TEXT.picture.home : TEXT.picture.pad;
}

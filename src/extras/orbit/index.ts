/**
 * "Fly to orbit": seen from the side, a rocket climbs from its launch pad
 * toward the orbit line. Going up gets it to space; going sideways very fast
 * is what keeps it there. The visitor tips it over a step at a time, drops
 * each stage when it is empty, and reaches orbit speed at the orbit line
 * before the last stage runs dry. A practice toy, not a simulator: its rules
 * and made-up numbers are in game.ts, and the screen says what is simplified.
 *
 * The rocket is the one the flight behind the sheet flew (Apollo 11's when
 * that flight's files cannot show a climb), read from the flight's own files
 * by rocketFrom (rocket.ts). The facts shown come from those files, with
 * their citations: the rocket's name, the event at orbit insertion (or, when
 * the story has none, its liftoff), and the real times its stages dropped
 * away. The game's own few
 * sentences about the real flights (what an orbit is, the climb through the
 * thick air, the computers that steered, the spacecraft coming down in the
 * ocean) are cited in facts.ts, and their sources are folded under the Start
 * button, as "Land on the Moon" does.
 *
 * It has two levels (game.ts says what differs), chosen above Start with
 * the games' shared level picker; each run ends with the shared stars, its
 * three goals, and Play again (src/extras/shared/), as "Land on the Moon"
 * does. The level last chosen and the most stars on each level are
 * remembered on this device, one record whichever rocket is flown.
 */
import './orbit.css';
import { sourcesBlock } from '../../ui/citations.ts';
import { button, el, setText } from '../../ui/dom.ts';
import { fireLights } from '../shared/fire-light.ts';
import { createFrameLoop } from '../shared/frame-loop.ts';
import { onGameKeys } from '../shared/keys.ts';
import { createLevelPicker, type LevelPicker } from '../shared/level-picker.ts';
import type { Level } from '../shared/levels.ts';
import { gameRecord } from '../shared/record.ts';
import { createRunEnd } from '../shared/run-end.ts';
import { strokeIcon } from '../shared/svg.ts';
import type { Extra, ExtraContext, ExtraMount } from '../types.ts';
import { nextStep, realStory, rocketName } from './after.ts';
import { COMING_DOWN, COMPUTERS_STEERED, THE_CLIMB, WHAT_AN_ORBIT_IS } from './facts.ts';
import { flatPicture, type FlatPicture } from './flat.ts';
import {
  RULES,
  advance,
  ahead,
  burning,
  canDrop,
  drop,
  fuelShare,
  heightBand,
  runGoals,
  speedShare,
  startFlight,
  tip,
  type Ahead,
  type Flight,
  type Happening,
  type RunGoals,
  type Tip,
} from './game.ts';
import { meta } from './meta.ts';
import { rocketFrom, type Rocket } from './rocket.ts';
import { LINE_PX, RING_PX, createOrbitScene, type OrbitScene } from './scene.ts';
import {
  BANDS,
  TEXT,
  climbMinutes,
  fuelWord,
  goalsOf,
  guidance,
  heightWord,
  isOut,
  pictureWords,
  speedWord,
  stageName,
  tiltWord,
  type Phase,
} from './words.ts';

/** The rockets "Try another rocket" offers: the Titan II, the Saturn IB, and the Saturn V. */
const CHOICES = ['gemini-8', 'apollo-7', 'apollo-11'] as const;
/** The flight whose rocket flies when the flight behind the sheet cannot show its climb. */
const FALLBACK = 'apollo-11';
/** How long a short message takes the coach line's place, in seconds. */
const MESSAGE_SECONDS = 4;
/** How many pips the sideways speed read-out has. */
const SPEED_PIPS = 6;

/** Each control's key: the name `aria-keyshortcuts` gives it, and the `KeyboardEvent.key` it answers to. */
const KEYS = {
  back: { shortcut: 'ArrowLeft', key: 'ArrowLeft' },
  drop: { shortcut: 'Space', key: ' ' },
  over: { shortcut: 'ArrowRight', key: 'ArrowRight' },
} as const;

/** How many of the sideways speed pips are lit: any speed at all lights one. */
const speedPips = (flight: Flight): number =>
  Math.min(SPEED_PIPS, Math.ceil(speedShare(flight) * SPEED_PIPS));

/* ------------------------------------------------------------------ */
/* The rocket, from a flight's own files.                              */
/* ------------------------------------------------------------------ */

/** One flight's rocket; null when it does not load or cannot be flown. */
async function loadRocket(context: ExtraContext, id: string): Promise<Rocket | null> {
  try {
    return rocketFrom(await context.loadBundle(id));
  } catch (error) {
    console.warn(error);
    return null;
  }
}

/** The rocket of the flight the sheet was opened over, or else Apollo 11's. */
async function firstRocket(context: ExtraContext, params: URLSearchParams): Promise<Rocket> {
  const asked = params.get('mission')?.trim().toLowerCase() || context.missionId;
  const theirs = asked && asked !== FALLBACK ? await loadRocket(context, asked) : null;
  const rocket = theirs ?? (await loadRocket(context, FALLBACK));
  if (!rocket) throw new Error(`Fly to orbit: no rocket could be loaded for "${asked}".`);
  return rocket;
}

/* ------------------------------------------------------------------ */
/* Pieces of the screen.                                               */
/* ------------------------------------------------------------------ */

/** The curved arrows of the two tilt buttons on the 24-unit icon grid: back turns toward straight up, over toward flat. */
const TILT_ICON: Readonly<Record<Tip, string>> = {
  back: 'M21 16A7.5 7.5 0 0 0 6 16M9.5 12.5L6 16l-3.5-3.5',
  over: 'M3 16A7.5 7.5 0 0 1 18 16M14.5 12.5L18 16l3.5-3.5',
};

/** A tilt button's curved arrow, for the eye only. */
function tiltIcon(way: Tip): SVGSVGElement {
  return strokeIcon('orbit__tilt-icon', TILT_ICON[way]);
}

/** A read-out card: its label, a row of pips, and its word. */
interface Readout {
  card: HTMLDivElement;
  pips: HTMLSpanElement[];
  value: HTMLParagraphElement;
}

/** A read-out card with `count` pips; `mark` ends the row with a line (orbit speed, on the sideways speed). */
function readout(label: string, count: number, testId: string, mark = false): Readout {
  const card = el('div', 'orbit__readout');
  const row = el('div', 'orbit__pips');
  row.setAttribute('aria-hidden', 'true');
  const pips = Array.from({ length: count }, () => {
    const pip = el('span', 'orbit__pip');
    row.append(pip);
    return pip;
  });
  if (mark) row.append(el('span', 'orbit__pips-mark'));
  const value = el('p', 'orbit__value');
  value.setAttribute('data-testid', testId);
  card.append(el('p', 'orbit__label', label), row, value);
  return { card, pips, value };
}

/** Lights the pips `lit` picks out, and writes the word. */
function showReadout(
  { pips, value }: Readout,
  lit: (index: number) => boolean,
  word: string,
): void {
  pips.forEach((pip, index) => pip.classList.toggle('is-on', lit(index)));
  setText(value, word);
}

/** The three read-outs while flying: height, sideways speed, and tilt. */
function flightReadouts() {
  const row = el('div', 'orbit__readouts');
  const height = readout(TEXT.height, BANDS.length, 'orbit-height');
  const speed = readout(TEXT.speed, SPEED_PIPS, 'orbit-speed', true);
  const tilt = readout(TEXT.tilt, RULES.maxTilt + 1, 'orbit-tilt');
  row.append(height.card, speed.card, tilt.card);
  return {
    row,
    show(flight: Flight): void {
      const band = BANDS.indexOf(heightBand(flight));
      const fast = speedPips(flight);
      showReadout(height, (index) => index === band, heightWord(flight));
      showReadout(speed, (index) => index < fast, speedWord(flight));
      showReadout(tilt, (index) => index <= flight.tilt, tiltWord(flight));
    },
  };
}

/** The fuel strip across the top of the picture: which stage, how full its tank is, and a word. */
function fuelStrip() {
  const strip = el('div', 'orbit__fuel');
  const label = el('span', 'orbit__label');
  const bar = el('div', 'orbit__bar');
  bar.setAttribute('aria-hidden', 'true');
  const fill = el('span', 'orbit__bar-fill');
  fill.setAttribute('data-testid', 'orbit-fuel-fill');
  bar.append(fill);
  const word = el('span', 'orbit__fuel-word');
  word.setAttribute('data-testid', 'orbit-fuel');
  strip.append(label, bar, word);
  return {
    strip,
    show(flight: Flight): void {
      const share = fuelShare(flight);
      const full = `${(share * 100).toFixed(1)}%`;
      setText(label, TEXT.fuel(stageName(flight.stage)));
      if (fill.style.width !== full) fill.style.width = full;
      bar.classList.toggle('is-empty', share <= 0);
      setText(word, fuelWord(flight));
    },
  };
}

/**
 * Before a run: the rocket, what an orbit is, how to fly, the rule, the
 * level picker, Start, and Try another rocket, then the folded sources of
 * the sentences about the real flights, labeled as theirs, as "Land on the
 * Moon" does.
 */
function introSection(picker: LevelPicker) {
  const section = el('section', 'orbit__intro');
  const rocketLine = el('p', 'orbit__label');
  rocketLine.setAttribute('data-testid', 'orbit-rocket');
  const start = button('button button--primary button--large', TEXT.start);
  start.setAttribute('data-testid', 'orbit-start');
  const another = button('button', TEXT.another);
  const sources = sourcesBlock([
    ...WHAT_AN_ORBIT_IS,
    ...THE_CLIMB,
    ...COMPUTERS_STEERED,
    ...COMING_DOWN,
  ]);
  sources.setAttribute('aria-describedby', 'orbit-sources-for');
  const sourcesFor = el('p', 'orbit__source-for', TEXT.sourcesFor);
  sourcesFor.id = 'orbit-sources-for';
  // Together in one box, so on a phone held upright they can sit below the
  // screen without moving the picture or Start (see orbit.css).
  const sourcesBox = el('div', 'orbit__sources');
  sourcesBox.append(sourcesFor, sources);
  section.append(
    rocketLine,
    el('p', 'extra-text', TEXT.lead),
    el('p', 'extra-text', TEXT.how),
    el('p', 'extra-text', TEXT.goal),
    el('p', 'extra-note orbit__intro-rule', TEXT.rule),
    picker.element,
    start,
    another,
    sourcesBox,
  );
  return { section, rocketLine, start, another };
}

/** The choice of rockets: one button for each, by the flight that flew it. */
function chooseSection(context: ExtraContext, pick: (id: string) => void) {
  const section = el('section', 'orbit__choose');
  const list = el('ul', 'orbit__choices');
  const choices = CHOICES.map((id) => {
    const flight = context.summaries.find((summary) => summary.id === id)?.name ?? id;
    const choice = button('button', TEXT.choice(flight));
    choice.addEventListener('click', () => pick(id), { signal: context.signal });
    const item = el('li');
    item.append(choice);
    list.append(item);
    return choice;
  });
  section.append(el('h3', 'extra-heading', TEXT.choose), list);
  return { section, choices };
}

/** Gives each "Drop it" note its own id, for the button's description. */
let dropNotes = 0;

/**
 * The three controls in a row, each with its key hint under it: Tip back,
 * Drop it, and Tip over. A mouse press on a tilt button does not take the
 * focus, so after a click the space bar still drops a stage; Tab still
 * reaches it, and Space or Enter there presses it as usual. "Drop it" keeps
 * its name; its second line ("when a stage is empty", "the first stage") is
 * its description.
 */
function rocketControls(press: { tip(way: Tip): void; drop(): void }, signal: AbortSignal) {
  const group = el('div', 'orbit__controls');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', TEXT.controls);
  const slot = (control: HTMLButtonElement, hint: string): HTMLDivElement => {
    const holder = el('div', 'orbit__control');
    const key = el('span', 'orbit__key', hint);
    key.setAttribute('aria-hidden', 'true');
    holder.append(control, key);
    return holder;
  };
  const tiltButton = (way: Tip): HTMLButtonElement => {
    const control = button('button orbit__tilt');
    control.setAttribute('aria-keyshortcuts', KEYS[way].shortcut);
    control.append(tiltIcon(way), el('span', undefined, TEXT.tip[way]));
    control.addEventListener('mousedown', (event) => event.preventDefault(), { signal });
    control.addEventListener('click', () => press.tip(way), { signal });
    return control;
  };
  const tilt = { back: tiltButton('back'), over: tiltButton('over') } satisfies Record<
    Tip,
    HTMLButtonElement
  >;
  const dropButton = button('button orbit__drop');
  dropButton.setAttribute('aria-keyshortcuts', KEYS.drop.shortcut);
  dropButton.setAttribute('aria-label', TEXT.drop);
  const note = el('span', 'orbit__drop-note', TEXT.dropWhen);
  dropNotes += 1;
  note.id = `orbit-drop-note-${dropNotes}`;
  dropButton.setAttribute('aria-describedby', note.id);
  dropButton.append(el('span', undefined, TEXT.drop), note);
  dropButton.addEventListener('click', () => press.drop(), { signal });
  group.append(
    slot(tilt.back, TEXT.keyHint.back),
    slot(dropButton, TEXT.keyHint.drop),
    slot(tilt.over, TEXT.keyHint.over),
  );
  // The tilt buttons' lights still to go out; the sheet closing puts them all out.
  const fire = fireLights(signal);
  let shownReady: boolean | null = null;
  return {
    group,
    drop: dropButton,
    /** A tilt that worked lights its button for a moment. */
    light(way: Tip): void {
      fire(tilt[way]);
    },
    /** "Drop it" as it is now: the one amber button when a stage is empty, dimmed but still focusable when not. */
    show(flight: Flight): void {
      const ready = canDrop(flight);
      setText(note, ready ? TEXT.dropWhich(stageName(flight.stage)) : TEXT.dropWhen);
      if (ready === shownReady) return;
      shownReady = ready;
      dropButton.classList.toggle('button--primary', ready);
      if (ready) dropButton.removeAttribute('aria-disabled');
      else dropButton.setAttribute('aria-disabled', 'true');
    },
  };
}

/**
 * What the read-outs say aloud: only what changed since it was last said (a
 * read-out's new word, or a fuel warning the first time the fuel word gets
 * there). `hush` takes the words as they are now as said, for when other
 * words have just said it.
 */
function readoutNews(context: ExtraContext, flightNow: () => Flight) {
  const wordsOf = (flight: Flight) =>
    [heightWord(flight), speedWord(flight), tiltWord(flight), fuelWord(flight)] as const;
  let said = wordsOf(flightNow());
  return {
    hush(): void {
      said = wordsOf(flightNow());
    },
    tell(): void {
      const flight = flightNow();
      const [saidHeight, saidSpeed, saidTilt, saidFuel] = said;
      said = wordsOf(flight);
      const [height, speed, tilted, fuel] = said;
      const messages: string[] = [];
      if (height !== saidHeight) messages.push(`${height}.`);
      if (speed !== saidSpeed) messages.push(`${speed}.`);
      if (tilted !== saidTilt) messages.push(`${tilted}.`);
      if (fuel !== saidFuel && fuel === TEXT.fuelWord.low)
        messages.push(TEXT.fuelLow(stageName(flight.stage)));
      if (fuel !== saidFuel && fuel === TEXT.fuelWord.almost)
        messages.push(TEXT.fuelAlmost(stageName(flight.stage)));
      if (messages.length > 0) context.announce(messages.join(' '));
    },
  };
}

/** The rule under the controls, a sentence to a line. */
function ruleLine(): HTMLParagraphElement {
  const rule = el('p', 'extra-note orbit__rule');
  const [first = '', ...rest] = TEXT.rule.split(/(?<=\.) /);
  rule.append(el('span', undefined, first), ' ', el('span', undefined, rest.join(' ')));
  return rule;
}

/** In orbit: the result line, then the real climb and "Up next"; the stars go under the line. */
function afterOrbit() {
  const section = el('section', 'orbit__after');
  section.hidden = true;
  const result = el('p', 'orbit__result', TEXT.inOrbit);
  result.setAttribute('data-testid', 'orbit-result');
  // Focus goes here at orbit, so a screen reader reads on from it.
  result.tabIndex = -1;
  return {
    section,
    result,
    show(story: HTMLElement | null, upNext: HTMLElement): void {
      section.replaceChildren(...[result, story, upNext].filter((part) => part !== null));
    },
  };
}

/** A label at the left edge of the picture, for the eye only, just above the line at `height`. */
interface EdgeLabel {
  element: HTMLSpanElement;
  /** With the 3D view: its height, from where the scene draws its line. Hidden while the line is out of view. */
  place(scene: OrbitScene): void;
}

/**
 * A label pinned to the picture's left edge, so it never lands on the
 * rocket's column, taking only its height from the line it names. With the
 * 3D view the scene says where the line is; in the flat picture the styles
 * work it out from the line's height in units (--orbit-tag-units).
 */
function edgeLabel(className: string, text: string, height: number): EdgeLabel {
  const element = el('span', className, text);
  element.setAttribute('aria-hidden', 'true');
  element.style.setProperty('--orbit-tag-units', String(height + RULES.groundDepth));
  let at = '';
  return {
    element,
    place(scene) {
      // The camera is level and straight in front, so the line is level: any point of it gives its height.
      const spot = scene.spot(RULES.width / 2, height);
      if (element.hidden !== (spot === null)) element.hidden = spot === null;
      const top = spot ? `${(spot.top * 100).toFixed(2)}%` : at;
      if (top === at) return;
      at = top;
      element.style.setProperty('--orbit-tag-at', top);
    },
  };
}

/**
 * The labels over the picture, the same with the 3D view and the flat
 * picture: "Thick air" and "Orbit" at the left edge, and at the bottom right
 * a legend for the ring at the end of the path ahead (a ring like it, sized
 * from the scene's own, and its words), shown exactly while the path ahead is.
 */
function pictureLabels(view: HTMLElement) {
  const thickAir = edgeLabel('orbit__tag', TEXT.thickAirLabel, RULES.thickAirTop);
  const orbit = edgeLabel('orbit__tag orbit__tag--orbit', TEXT.orbitLabel, RULES.orbitHeight);
  const legend = el('span', 'orbit__legend');
  legend.setAttribute('aria-hidden', 'true');
  legend.append(el('span', 'orbit__legend-ring'), TEXT.aheadLabel);
  legend.hidden = true;
  view.style.setProperty('--orbit-line', `${LINE_PX}px`);
  view.style.setProperty('--orbit-ring', `${RING_PX}px`);
  view.append(legend);
  return {
    edges: [thickAir.element, orbit.element],
    showLegend(look: Ahead | null): void {
      if (legend.hidden !== (look === null)) legend.hidden = look === null;
    },
    place(scene: OrbitScene): void {
      thickAir.place(scene);
      orbit.place(scene);
    },
  };
}

/* ------------------------------------------------------------------ */
/* The extra.                                                          */
/* ------------------------------------------------------------------ */

async function mount(
  host: HTMLElement,
  context: ExtraContext,
  params: URLSearchParams,
): Promise<ExtraMount> {
  const { signal } = context;
  const loading = el('p', 'extra-note', TEXT.loading);
  host.append(loading);
  let rocket = await firstRocket(context, params);
  if (signal.aborted) return { dispose() {} };
  loading.remove();

  let still = context.reducedMotion();
  context.onReducedMotionChange((reduced) => {
    still = reduced;
  });
  // The level last chosen on this device, and the most stars on each: one record whichever rocket is flown.
  const record = gameRecord(context.store);

  /* ----------------------------- Layout ----------------------------- */

  const root = el('div', 'orbit');
  const view = el('div', 'orbit__view');
  const canvas = el('canvas', 'orbit__canvas');
  canvas.setAttribute('role', 'img');
  const fuel = fuelStrip();
  view.append(canvas, fuel.strip);

  // A picked rocket loading, in the place of the start.
  const picking = el('p', 'extra-note', TEXT.loading);
  picking.setAttribute('role', 'status');
  // Choosing a level stands a rocket of that level on the pad at once.
  const picker = createLevelPicker({
    record,
    describe: TEXT.levels,
    onChange: (level) => showLevel(level),
    signal,
  });
  const intro = introSection(picker);
  const choose = chooseSection(context, (id) => pick(id));

  const flying = el('section', 'orbit__fly');
  const readouts = flightReadouts();
  const coach = el('p', 'orbit__coach');
  coach.setAttribute('data-testid', 'orbit-coach');
  // Focus goes here when the fuel runs out, so a screen reader reads on from it.
  coach.tabIndex = -1;
  const controls = rocketControls({ tip: pressTip, drop: pressDrop }, signal);
  const rule = ruleLine();
  const startOver = button('button orbit__again', TEXT.startOver);
  flying.append(readouts.row, coach, controls.group, rule, startOver);

  const after = afterOrbit();
  // The stars of a run that ended, its goals, and Play again: under the result line, or under the coach line when the fuel ran out.
  const runEnd = createRunEnd({
    record,
    onPlay: (level) => {
      picker.refresh();
      begin(level, TEXT.liftoff);
    },
    signal,
  });
  const toyNote = el('p', 'extra-note orbit__note orbit__note--toy');
  const side = el('div', 'orbit__side');
  side.append(picking, intro.section, choose.section, flying, after.section, toyNote);
  root.append(view, side);
  host.append(root);

  /* --------------------- 3D view, or the flat picture --------------------- */

  let scene: OrbitScene | null = null;
  let flat: FlatPicture | null = null;
  const labels = pictureLabels(view);
  try {
    scene = createOrbitScene(canvas);
    // Over the canvas, under the fuel strip, hidden until the scene first says where their lines are.
    for (const edge of labels.edges) edge.hidden = true;
    fuel.strip.before(...labels.edges);
  } catch (error) {
    console.warn(error);
    canvas.remove();
    flat = flatPicture();
    // Under the fuel strip, filling the rest of the view, with the edge labels over it.
    flat.element.append(...labels.edges);
    fuel.strip.after(flat.element);
    view.classList.add('orbit__view--flat');
    side.append(el('p', 'extra-note orbit__note', TEXT.noWebgl));
  }
  const picture: Element = flat?.svg ?? canvas;

  /* ------------------------------ Playing ----------------------------- */

  let phase: Phase = 'intro';
  // Started on the level chosen; a new run starts a new flight on its level.
  let flight = startFlight(picker.level, rocket.stages);
  /** Counts the rockets asked for, so a slow load cannot replace a newer choice. */
  let turn = 0;
  let loadingRocket = false;
  let message = '';
  let messageLeft = 0;

  /** The path ahead, worked out once a frame: shown only while an engine burns. */
  const lookNow = (): Ahead | null =>
    phase === 'flying' && burning(flight) ? ahead(flight) : null;

  const coachLine = (look: Ahead | null): string => {
    if (isOut(phase)) return TEXT.outOfFuel;
    return messageLeft > 0 ? message : guidance(flight, look);
  };

  /** The read-outs, the fuel strip, "Drop it", and the coach line, from the flight as it is now. */
  const showPanel = (look: Ahead | null): void => {
    readouts.show(flight);
    fuel.show(flight);
    controls.show(flight);
    setText(coach, coachLine(look));
  };

  /** The picture and the panel together; `seconds` is the time since the last frame. */
  const render = (look: Ahead | null, seconds: number): void => {
    scene?.fly(flight, look, seconds, still);
    flat?.show(flight, look, phase === 'flying');
    showPanel(look);
  };

  /** The legend shows while the path ahead does; with the 3D view, the edge labels follow the camera. */
  const placeLabels = (look: Ahead | null): void => {
    labels.showLegend(look);
    if (scene) labels.place(scene);
  };

  /** Shows the flight at once, outside a frame (after a press, or a new start). */
  const refresh = (): void => {
    const look = lookNow();
    render(look, 0);
    placeLabels(look);
  };

  const showPhase = (): void => {
    const out = isOut(phase);
    const flyingLayout = phase === 'flying' || out;
    picking.hidden = !loadingRocket;
    intro.section.hidden = phase !== 'intro' || loadingRocket;
    choose.section.hidden = phase !== 'choosing' || loadingRocket;
    flying.hidden = !flyingLayout;
    after.section.hidden = phase !== 'orbit';
    fuel.strip.hidden = !flyingLayout;
    root.dataset['phase'] = phase;
    root.classList.toggle('orbit--flying', flyingLayout);
    // Out of fuel the coach line is the result, with the stars under it: the read-outs, the controls, the rule, and Start over step aside.
    for (const part of [readouts.row, controls.group, rule, startOver]) part.hidden = out;
    picture.setAttribute('aria-label', pictureWords(phase));
  };

  const news = readoutNews(context, () => flight);

  /** A short message in the coach line's place for a few seconds, and said aloud. */
  const showMessage = (text: string): void => {
    message = text;
    messageLeft = MESSAGE_SECONDS;
    context.announce(text);
  };

  /* One loop runs while anything moves: the flight, then whatever the scene still moves after an ending. */
  function onFrame(seconds: number): void {
    let look: Ahead | null = null;
    if (phase === 'flying') {
      messageLeft = Math.max(0, messageLeft - seconds);
      for (const happening of advance(flight, seconds)) if (phase === 'flying') happen(happening);
      if (phase === 'flying') {
        look = lookNow();
        render(look, seconds);
        news.tell();
      }
    }
    const moving = scene?.tick(seconds, still) ?? false;
    if (phase === 'coming-home' && !moving) {
      phase = 'home';
      showPhase();
    }
    placeLabels(look);
    // Before a run a frame comes only to draw a change or a new size; after an ending the loop runs until the picture is still.
    const over = phase === 'orbit' || phase === 'home';
    if (phase === 'intro' || phase === 'choosing' || (over && !moving)) loop.stop();
  }
  const loop = createFrameLoop(onFrame, scene?.view ?? null);

  function happen(happening: Happening): void {
    switch (happening.kind) {
      case 'stage-empty':
        // The coach line says it at once, over any short message, and nothing else is said over it.
        messageLeft = 0;
        news.hush();
        context.announce(
          TEXT.coach.stageEmpty(stageName(happening.stage), stageName(happening.stage + 1)),
        );
        break;
      case 'dropped':
        stageDropped(happening.stage, happening.byItself);
        break;
      case 'stood-up':
        break;
      case 'orbit':
        reachOrbit(happening);
        break;
      case 'out-of-fuel':
        runOut();
        break;
    }
  }

  /** A stage drops, with any ring or tower that goes with it, and the next one lights. */
  function stageDropped(stage: number, byItself: boolean): void {
    scene?.drop(rocket.drops[stage]?.parts ?? [], still);
    // The drop's own words say it; the read-outs' new words are not said over them.
    news.hush();
    if (byItself) showMessage(TEXT.droppedItself(stageName(stage)));
    else {
      messageLeft = 0;
      context.announce(TEXT.dropped(stageName(stage), stageName(stage + 1)));
    }
  }

  function pressTip(way: Tip): void {
    if (phase !== 'flying') return;
    const result = tip(flight, way);
    if (result === 'tipped') controls.light(way);
    if (result === 'thick-air') showMessage(TEXT.tooThick);
    refresh();
    news.tell();
  }

  /** "Drop it", by button or space bar: a stage drops only when it is empty and not the last. */
  function pressDrop(): void {
    if (phase !== 'flying') return;
    const stage = flight.stage;
    const result = drop(flight);
    if (result === 'dropped') stageDropped(stage, false);
    else showMessage(result === 'not-yet' ? TEXT.notYet(stageName(stage)) : TEXT.lastStage);
    refresh();
  }

  /** Shows how a run ended, under its result line: the stars, the goals, and Play again. What to tell a screen reader of the stars. */
  const showStars = (goals: RunGoals, under: HTMLElement): string => {
    const { spoken } = runEnd.show({ level: flight.level, goals: goalsOf(goals) });
    under.after(runEnd.element);
    picker.refresh();
    return spoken;
  };

  /** In orbit: the result and its stars, the real climb, and what's next. */
  function reachOrbit(end: Extract<Happening, { kind: 'orbit' }>): void {
    phase = 'orbit';
    scene?.orbit(flight, still);
    flat?.show(flight, null, false);
    // Its button is plain, as Play again is the amber one, and Play again is not repeated in it.
    const upNext = context.upNext({
      ...nextStep(context, params, rocket.climb),
      plainPrimary: true,
      actions: [{ label: TEXT.another, run: toChoosing }],
    });
    after.show(realStory(rocket), upNext);
    const stars = showStars(runGoals(flight, end), after.result);
    showPhase();
    context.announce(`${TEXT.inOrbit} ${stars}`);
    after.result.focus();
  }

  /** Out of fuel: the spacecraft lets go and comes home under its parachutes, and the coach line says so over no stars. */
  function runOut(): void {
    scene?.comeHome(flight, still);
    flat?.comeHome(flight);
    phase = still || !scene ? 'home' : 'coming-home';
    const stars = showStars(runGoals(flight, { kind: 'out-of-fuel' }), coach);
    showPhase();
    showPanel(null);
    context.announce(`${TEXT.outOfFuel} ${stars}`);
    coach.focus();
  }

  /** The whole rocket back on the pad, on a level, with no paths. */
  function toPad(level: Level): void {
    scene?.reset();
    flat?.reset();
    flight = startFlight(level, rocket.stages);
    messageLeft = 0;
  }

  /** Before a run: the rocket on the pad, on the level chosen, drawn by one frame. */
  function standOnPad(): void {
    toPad(picker.level);
    refresh();
    loop.start();
  }

  /** The start screen, after choosing a level: a rocket of that level on the pad, which looks the same on either. */
  function showLevel(level: Level): void {
    if (phase !== 'intro') return;
    flight = startFlight(level, rocket.stages);
    refresh();
  }

  /** A new run on a level from the pad, with focus on "Drop it" so the space bar is ready: from Start, Start over, Play again, or the other level's button. */
  function begin(level: Level, saying: string): void {
    toPad(level);
    runEnd.hide();
    news.hush();
    phase = 'flying';
    showPhase();
    refresh();
    controls.drop.focus();
    context.announce(saying);
    loop.start();
  }

  /** The start, for this rocket. */
  function showRocket(next: Rocket): void {
    rocket = next;
    scene?.setRocket(next.climb.liftoffParts);
    setText(intro.rocketLine, TEXT.rocketLine(next.mission.name, rocketName(next.mission)));
    setText(toyNote, TEXT.toy(climbMinutes(next.climb)));
    phase = 'intro';
    showPhase();
    standOnPad();
  }

  function toChoosing(): void {
    turn += 1;
    loadingRocket = false;
    phase = 'choosing';
    showPhase();
    standOnPad();
    choose.choices[0]?.focus();
  }

  /** Loads a picked rocket (Apollo 11's if it cannot be flown) and shows its start. */
  function pick(id: string): void {
    turn += 1;
    const mine = turn;
    loadingRocket = true;
    showPhase();
    loadRocket(context, id)
      .then((next) => next ?? loadRocket(context, FALLBACK))
      .then((next) => {
        if (signal.aborted || mine !== turn) return;
        loadingRocket = false;
        if (next) showRocket(next);
        else showPhase();
        (next ? intro.start : choose.choices[0])?.focus();
      })
      .catch((error: unknown) => console.warn(error));
  }

  intro.start.addEventListener('click', () => begin(picker.level, TEXT.liftoff), { signal });
  intro.another.addEventListener('click', toChoosing, { signal });
  startOver.addEventListener('click', () => begin(flight.level, TEXT.backOnPad), { signal });

  onGameKeys(
    [
      { key: KEYS.back.key, press: () => pressTip('back') },
      { key: KEYS.over.key, press: () => pressTip('over') },
      // On a focused button the space bar presses that button instead.
      { key: KEYS.drop.key, press: pressDrop, yieldsToControls: true },
    ],
    { signal, active: () => phase === 'flying' },
  );

  // The labels follow the camera, which the scene works out again for each
  // shape of canvas, so one frame runs whenever the canvas changes size (and
  // once when it is first laid out), even while nothing else moves.
  let resizing: ResizeObserver | null = null;
  if (scene) {
    resizing = new ResizeObserver(() => loop.start());
    resizing.observe(canvas);
  }

  showRocket(rocket);

  return {
    dispose() {
      loop.stop();
      resizing?.disconnect();
      resizing = null;
      scene?.dispose();
      scene = null;
    },
  };
}

export const extra: Extra = { meta, mount };

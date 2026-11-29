import type { Player } from '../app/contract';
import { copy } from '../content/copy';
import { button, byId, el, setAttr, setStyle, setText, setValue } from './dom';
import { flightDay, formatElapsed, isBeforeLiftoff, speakMissionTime } from './format';
import { icon } from './icons';
import type { MissionIndex } from './mission-index';

const SPEEDS: ReadonlyArray<{ rate: number; label: string }> = [
  { rate: 0.5, label: '½×' },
  { rate: 1, label: '1×' },
  { rate: 2, label: '2×' },
  { rate: 4, label: '4×' },
];

/** Arrow keys move the scrubber by this share of the whole story. */
const ARROW_STEP = 1 / 100;

export interface Timeline {
  /** Lock Play and the tools while the guided tour drives the clock. */
  setLocked(locked: boolean): void;
}

/**
 * Play and pause on the moment card, with its progress strip (one segment
 * per chapter) and its status (the chapter and the day, shown while "Tell
 * me more" is open); and the tools behind Controls: the mission clock, the scrubber (in story
 * time, with a tick for every event and labeled chapters), the chapter
 * menu, and the speed.
 */
export function setUpTimeline(player: Player, index: MissionIndex): Timeline {
  const play = byId('play', HTMLButtonElement);
  const met = byId('clock-met', HTMLSpanElement);
  const since = byId('clock-since', HTMLSpanElement);
  const day = byId('clock-day', HTMLSpanElement);
  const progressStrip = byId('dock-progress', HTMLDivElement);
  const chapterName = byId('dock-chapter', HTMLSpanElement);
  const dayLine = byId('dock-day', HTMLSpanElement);
  const scrubber = byId('scrubber', HTMLDivElement);
  const ticks = byId('scrubber-ticks', HTMLDivElement);
  const input = byId('scrubber-input', HTMLInputElement);
  const chapterSelect = byId('chapter-select', HTMLSelectElement);
  const chapterRow = byId('chapters', HTMLDivElement);
  const speedSelect = byId('speed-select', HTMLSelectElement);

  const story = player.story;
  const fraction = (seconds: number): number =>
    story.duration > 0 ? Math.min(1, Math.max(0, story.toStory(seconds) / story.duration)) : 0;

  /* Play and pause ------------------------------------------------- */
  const playIcon = icon('play', 'icon icon--play');
  const pauseIcon = icon('pause', 'icon icon--pause');
  play.append(playIcon, pauseIcon);
  play.addEventListener('click', () => (player.playing ? player.pause() : player.play()));

  /* Scrubber: ticks for events (taller for key moments), and for chapter starts */
  input.max = String(story.duration);
  const eventTicks = index.events.map((event, i) => {
    const tick = el('span', event.keyMoment ? 'tick tick--key' : 'tick');
    tick.style.setProperty('--at', String(fraction(index.seconds[i] ?? 0)));
    return tick;
  });
  const chapterTicks = index.chapters.map((start) => {
    const tick = el('span', 'tick tick--chapter');
    tick.style.setProperty('--at', String(fraction(start.seconds)));
    return tick;
  });
  ticks.replaceChildren(...chapterTicks, ...eventTicks);

  let dragging = false;
  let resumeAfterDrag = false;
  input.addEventListener('pointerdown', () => {
    dragging = true;
    resumeAfterDrag = player.playing;
    player.pause();
  });
  const endDrag = (): void => {
    if (!dragging) return;
    dragging = false;
    if (resumeAfterDrag) player.play();
  };
  input.addEventListener('pointerup', endDrag);
  input.addEventListener('pointercancel', endDrag);
  input.addEventListener('change', endDrag);
  input.addEventListener('input', () => player.seekStory(Number(input.value)));

  const seekEvent = (step: 1 | -1): void => {
    const current = index.eventAt(player.time);
    const target = Math.min(index.events.length - 1, Math.max(0, current + step));
    const seconds = index.seconds[target];
    if (seconds !== undefined) player.seek(seconds);
  };
  input.addEventListener('keydown', (event) => {
    const step = story.duration * ARROW_STEP;
    const actions = new Map<string, () => void>([
      ['ArrowRight', () => player.seekStory(player.storyTime + step)],
      ['ArrowUp', () => player.seekStory(player.storyTime + step)],
      ['ArrowLeft', () => player.seekStory(player.storyTime - step)],
      ['ArrowDown', () => player.seekStory(player.storyTime - step)],
      ['PageUp', () => seekEvent(1)],
      ['PageDown', () => seekEvent(-1)],
      ['Home', () => player.seekStory(0)],
      ['End', () => player.seekStory(story.duration)],
    ]);
    const action = actions.get(event.key);
    if (!action || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    action();
  });

  /* Chapters: buttons along the ruler (wide), a menu (narrow) ------ */
  const chapterButtons = index.chapters.map((start, i) => {
    const next = index.chapters[i + 1];
    const from = fraction(start.seconds);
    const to = next ? fraction(next.seconds) : 1;
    // The label cuts itself off, not the button, so the button's taller tap area is not clipped.
    const chapterButton = button('chapters__item');
    chapterButton.setAttribute('data-testid', `chapter-${start.chapter.id}`);
    chapterButton.append(el('span', 'chapters__label', start.chapter.title));
    // The full name, for when a short chapter cuts its label off.
    chapterButton.title = start.chapter.title;
    chapterButton.style.setProperty('--at', String(from));
    chapterButton.style.setProperty('--span', String(Math.max(0, to - from)));
    chapterButton.addEventListener('click', () => player.seek(start.seconds));
    return chapterButton;
  });
  chapterRow.replaceChildren(...chapterButtons);

  chapterSelect.replaceChildren(
    ...index.chapters.map((start, i) => {
      const option = el('option', undefined, start.chapter.title);
      option.value = String(i);
      return option;
    }),
  );
  chapterSelect.addEventListener('change', () => {
    const start = index.chapters[Number(chapterSelect.value)];
    if (start) player.seek(start.seconds);
  });

  /* Speed ---------------------------------------------------------- */
  speedSelect.replaceChildren(
    ...SPEEDS.map((speed) => {
      const option = el('option', undefined, speed.label);
      option.value = String(speed.rate);
      return option;
    }),
  );
  speedSelect.addEventListener('change', () => player.setRate(Number(speedSelect.value)));

  /* The card's progress strip: a segment per chapter, as long as the chapter is in story time */
  const segments = index.chapters.map((start, i) => {
    const next = index.chapters[i + 1];
    // The first segment also holds any story before the first chapter, so the strip covers it all.
    const from = i === 0 ? 0 : fraction(start.seconds);
    const to = next ? fraction(next.seconds) : 1;
    const segment = el('span', 'dock__segment');
    segment.style.setProperty('--span', String(Math.max(0, to - from)));
    return { segment, from, to, fill: -1 };
  });
  progressStrip.replaceChildren(...segments.map(({ segment }) => segment));
  const fillStrip = (progress: number): void => {
    for (const part of segments) {
      const length = part.to - part.from;
      const fill =
        length > 0
          ? Math.min(1, Math.max(0, (progress - part.from) / length))
          : progress >= part.to
            ? 1
            : 0;
      // A thousandth is finer than a pixel on any screen; skip changes smaller than that.
      const rounded = Math.round(fill * 1000) / 1000;
      if (rounded === part.fill) continue;
      part.fill = rounded;
      part.segment.style.setProperty('--fill', String(rounded));
    }
  };

  // How long the flight lasts in days, for "Day 5 of 9" beside Play.
  const totalDays = flightDay(index.end);

  /* Keep everything in step with the clock -------------------------- */
  let shownEvent = -2;
  let shownChapter = -1;

  // A short chapter has no room for its name. A name that does not fit is
  // hidden (the button stays, and its tick still marks the spot), and the
  // current chapter grows over its neighbors so it can always be read,
  // without running past the row's end. A chapter with keyboard focus does
  // the same while it has focus, so a focused button is never a blank box.
  let focusedChapter = -1;
  const fitCurrentChapter = (): void => {
    const featured = focusedChapter >= 0 ? focusedChapter : shownChapter;
    for (const chapterButton of chapterButtons) {
      chapterButton.style.removeProperty('--grow');
      chapterButton.style.removeProperty('--shift');
      chapterButton.classList.remove('chapters__item--hidden', 'chapters__item--featured');
    }
    const current = chapterButtons[featured];
    if (!current || current.offsetParent === null) return;
    current.classList.add('chapters__item--featured');

    // Measure every name before changing anything, so nothing is laid out twice.
    // The natural width is the label's full text plus the padding on both sides,
    // so a name short of room by a single pixel counts as cut off (it would end in "…").
    const rowWidth = chapterRow.clientWidth;
    const boxes = chapterButtons.map((chapterButton) => {
      const style = getComputedStyle(chapterButton);
      return {
        left: chapterButton.offsetLeft,
        width: chapterButton.clientWidth,
        natural:
          (chapterButton.firstElementChild?.scrollWidth ?? 0) +
          Number.parseFloat(style.paddingLeft) +
          Number.parseFloat(style.paddingRight),
      };
    });
    const box = boxes[featured]!;
    const grows = box.natural > box.width;
    const grown = Math.ceil(box.natural) + 1;
    const shift = grows ? Math.min(0, rowWidth - (box.left + grown)) : 0;
    const currentLeft = box.left + shift;
    const currentRight = currentLeft + (grows ? grown : box.width);

    chapterButtons.forEach((chapterButton, i) => {
      if (i === featured) return;
      const other = boxes[i]!;
      const cutOff = other.natural > other.width;
      const covered = grows && other.left < currentRight && other.left + other.width > currentLeft;
      chapterButton.classList.toggle('chapters__item--hidden', cutOff || covered);
    });
    if (grows) {
      current.style.setProperty('--grow', `${grown}px`);
      current.style.setProperty('--shift', `${shift}px`);
    }
  };
  new ResizeObserver(fitCurrentChapter).observe(chapterRow);
  chapterRow.addEventListener('focusin', (event) => {
    focusedChapter = chapterButtons.indexOf(event.target as HTMLButtonElement);
    fitCurrentChapter();
  });
  chapterRow.addEventListener('focusout', () => {
    focusedChapter = -1;
    fitCurrentChapter();
  });
  let lastValueText = '';
  let lastValueTextAt = 0;

  const update = (): void => {
    const time = player.time;
    const progress = story.duration > 0 ? player.storyTime / story.duration : 0;
    setStyle(scrubber, '--progress', String(progress));
    if (!dragging) setValue(input, String(player.storyTime));
    fillStrip(progress);

    setAttr(play, 'aria-label', player.playing ? copy.timeline.pause : copy.timeline.play);
    play.classList.toggle('play--playing', player.playing);

    setText(met, formatElapsed(time));
    setText(
      since,
      isBeforeLiftoff(time) ? copy.timeline.beforeLiftoff : copy.timeline.sinceLiftoff,
    );
    // On a long flight, which day it is means more than the hours alone.
    const dayNumber = index.countsDays ? flightDay(time) : null;
    day.hidden = dayNumber === null;
    setText(day, dayNumber === null ? '' : copy.timeline.day(dayNumber));
    // A phone's card says which chapter and day it is, or the time on a flight too short to count days.
    const chapterNow = index.chapters[index.chapterAt(time)];
    setText(chapterName, chapterNow?.chapter.title ?? '');
    setText(
      dayLine,
      dayNumber !== null && totalDays !== null
        ? copy.timeline.dayOf(dayNumber, totalDays)
        : formatElapsed(time),
    );

    const current = index.eventAt(time);
    if (current !== shownEvent) {
      eventTicks[shownEvent]?.classList.remove('tick--current');
      eventTicks[current]?.classList.add('tick--current');
      shownEvent = current;
    }

    const chapter = index.chapterAt(time);
    if (chapter !== shownChapter) {
      chapterButtons[shownChapter]?.removeAttribute('aria-current');
      chapterButtons[chapter]?.setAttribute('aria-current', 'step');
      if (document.activeElement !== chapterSelect) chapterSelect.value = String(chapter);
      shownChapter = chapter;
      fitCurrentChapter();
    }

    // Describe the position for screen readers, but not every frame while playing.
    const now = performance.now();
    if (!player.playing || now - lastValueTextAt > 1000) {
      const event = index.events[current];
      const spoken = speakMissionTime(time, index.countsDays);
      const text = event ? `${spoken}. ${event.title}` : spoken;
      if (text !== lastValueText) {
        input.setAttribute('aria-valuetext', text);
        lastValueText = text;
      }
      lastValueTextAt = now;
    }

    setValue(speedSelect, String(player.rate));
  };
  player.subscribe(update);
  update();

  const controls: Array<HTMLButtonElement | HTMLInputElement | HTMLSelectElement> = [
    play,
    input,
    chapterSelect,
    speedSelect,
    ...chapterButtons,
  ];
  return {
    setLocked(locked) {
      // The tools are out of reach on the tour; Play stays on the card, resting, and says why.
      play.title = locked ? copy.timeline.lockedDuringTour : '';
      for (const control of controls) control.disabled = locked;
      if (locked) endDrag();
    },
  };
}

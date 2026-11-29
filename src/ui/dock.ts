import { copy } from '../content/copy';
import { byId, wideLayoutQuery } from './dom';
import { icon } from './icons';

/** Whether the guided tour runs the clock (at a stop, on the way, or at its end), as the card sees it. */
export type DockTour = 'off' | 'touring';

export interface DockOptions {
  /** False without a 3D view: then "Look at" and True scale are never shown. */
  has3D: boolean;
  /** Something the 3D view frames itself around opened, closed, or moved. */
  onLayout(): void;
}

export interface Dock {
  /** Open "Tell me more", as its door does, with keyboard focus on its heading. */
  openRecords(): void;
  /** Follow the guided tour. While it runs, Controls are closed and out of reach. */
  setTour(tour: DockTour): void;
  /**
   * Make room for the end of the flight, which takes the moment's place:
   * both doors close, and Play, where the flight is, and Controls step
   * aside (the progress strip stays, full).
   */
  setEnding(ending: boolean): void;
}

/**
 * The moment card's two doors, each a toggle that opens and closes on its
 * own. "Tell me more" opens the records of the moment: a panel at the side
 * on a wide screen, one sheet with the card on a phone. While they are open
 * they tell the moment, and the card steps back to Play, where the flight
 * is (the chapter and the day), and Controls. The door steps aside with the story, so
 * opening moves focus to the records' heading, and Close or Escape gives it
 * back to the door. "Controls" opens the tools for moving through the flight
 * inside the card, and "Look at" with True scale at the top left. Neither is
 * needed to follow the flight, and neither is remembered from one visit to
 * the next.
 */
export function setUpDock({ has3D, onLayout }: DockOptions): Dock {
  const panel = byId('records', HTMLElement);
  const panelTitle = byId('records-title', HTMLHeadingElement);
  const closeButton = byId('records-close', HTMLButtonElement);
  const recordsDoor = byId('records-toggle', HTMLButtonElement);
  const controlsDoor = byId('controls-toggle', HTMLButtonElement);
  const tools = byId('timeline', HTMLElement);
  const views = byId('views', HTMLDivElement);
  const play = byId('play', HTMLButtonElement);
  const status = byId('dock-status', HTMLDivElement);
  const where = byId('dock-where', HTMLParagraphElement);
  const clock = byId('clock', HTMLParagraphElement);
  const chapterPick = byId('chapter-select', HTMLSelectElement).closest('label');
  const wide = wideLayoutQuery();

  // A door points right while closed and down while open; Controls point up, as the tools open
  // above them (below, on a wide screen with "Tell me more" open).
  recordsDoor.append(
    icon('next', 'icon dock__door-closed'),
    icon('chevron-down', 'icon dock__door-open'),
  );
  byId('controls-toggle-label', HTMLSpanElement).textContent = copy.card.controls;
  status.setAttribute('aria-label', copy.card.where);
  controlsDoor.prepend(
    icon('chevron-up', 'icon dock__door-closed'),
    icon('chevron-down', 'icon dock__door-open'),
  );
  controlsDoor.setAttribute('aria-controls', has3D ? 'timeline views' : 'timeline');
  // "Close" at the side of a wide screen; "Show less" on a phone, where the panel folds back into the card.
  closeButton.append(
    icon('close', 'icon records__close-wide'),
    icon('chevron-down', 'icon records__close-phone'),
  );

  let recordsOpen = false;
  let toolsOpen = false;
  let tour: DockTour = 'off';
  let ending = false;

  const render = (): void => {
    panel.hidden = !recordsOpen;
    recordsDoor.setAttribute('aria-expanded', String(recordsOpen));
    controlsDoor.hidden = tour !== 'off' || ending;
    controlsDoor.setAttribute('aria-expanded', String(toolsOpen));
    tools.hidden = !toolsOpen;
    views.hidden = !toolsOpen || !has3D;
    // The end of the flight takes the moment's place, with its own button where Play was.
    play.hidden = ending;
    // Beside Play, the chapter and the day show only while "Tell me more" has taken the
    // story's place: otherwise the story's eyebrow says them, and the progress line has the
    // room. While the tools are open the clock takes their place, except on a wide screen
    // with "Tell me more" open: the card is then one short row, and the clock is among the tools.
    const clockByPlay = !wide.matches || !recordsOpen;
    if (clockByPlay && clock.parentElement !== status) status.append(clock);
    if (!clockByPlay && clock.parentElement === status) chapterPick?.before(clock);
    const clockBesidePlay = toolsOpen && clockByPlay;
    where.hidden = !recordsOpen || clockBesidePlay;
    clock.hidden = !toolsOpen;
    status.hidden = ending || (where.hidden && !clockBesidePlay);
  };

  // The layout changes the records' Close button, and the clock's place (see render).
  const fitLayout = (): void => {
    closeButton.setAttribute('aria-label', wide.matches ? copy.close : copy.card.tellLess);
    render();
  };
  wide.addEventListener('change', fitLayout);
  fitLayout();

  const openRecords = (): void => {
    if (!recordsOpen) {
      recordsOpen = true;
      render();
      onLayout();
    }
    panelTitle.focus({ preventScroll: true });
  };
  const closeRecords = (): void => {
    if (!recordsOpen) return;
    recordsOpen = false;
    render();
    onLayout();
    recordsDoor.focus({ preventScroll: true });
  };

  recordsDoor.addEventListener('click', () => (recordsOpen ? closeRecords() : openRecords()));
  closeButton.addEventListener('click', closeRecords);
  // The panel is not a dialog, so it handles Escape itself, while focus is inside it.
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    closeRecords();
  });

  controlsDoor.addEventListener('click', () => {
    toolsOpen = !toolsOpen;
    render();
    onLayout();
  });

  return {
    openRecords,
    setTour(next) {
      if (next === tour) return;
      tour = next;
      if (tour !== 'off') toolsOpen = false;
      render();
      onLayout();
    },
    setEnding(next) {
      if (next === ending) return;
      ending = next;
      // The ending's title takes keyboard focus (see ending.ts), so nothing is handed back here.
      if (ending) {
        toolsOpen = false;
        recordsOpen = false;
      }
      render();
      onLayout();
    },
  };
}

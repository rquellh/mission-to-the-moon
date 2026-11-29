/**
 * The layout the explore pages share ("Six landings on the Moon" and "Three
 * rockets"): a stage with a 3D picture and the labels drawn over it, and
 * beside it a column with a line of help, a row of choices, a loading line,
 * the chosen thing's card, and a note on what the picture simplifies. Each
 * page names its own classes with its prefix and gives all of its words.
 *
 * The classes are built here from that prefix, so a search of the code for
 * a whole class name such as "ls__stage" or "rk__card" finds only the
 * stylesheet. The ones made here are the prefix alone and, after "__":
 * stage, stage--none, canvas, labels, side, intro, choices, status, card
 * and note. They are all in use; do not take their rules for dead ones.
 */
import { el } from '../../ui/dom.ts';

export interface ExplorePageOptions {
  /** The page's class prefix: "ls" gives "ls", "ls__stage", and so on. */
  prefix: string;
  /** The line of help at the top of the column. */
  intro: string;
  /** The row of choices' name, for screen readers. */
  choicesLabel: string;
  /** The loading line, shown until the page has loaded. */
  loadingText: string;
  /** What the picture simplifies, said on screen. */
  note: string;
}

export interface ExplorePage {
  root: HTMLDivElement;
  stage: HTMLDivElement;
  /** The 3D picture, an image to screen readers (each page describes it). */
  canvas: HTMLCanvasElement;
  /** The labels over the picture, hidden from screen readers. */
  labels: HTMLDivElement;
  side: HTMLDivElement;
  choices: HTMLDivElement;
  status: HTMLParagraphElement;
  /** The chosen thing's card, hidden until something is chosen. */
  card: HTMLElement;
}

/** Build an explore page's elements; the page adds its own pieces, then puts `root` in place. */
export function explorePage(options: ExplorePageOptions): ExplorePage {
  const { prefix } = options;
  const root = el('div', prefix);
  const stage = el('div', `${prefix}__stage`);
  const canvas = el('canvas', `${prefix}__canvas`);
  canvas.setAttribute('role', 'img');
  const labels = el('div', `${prefix}__labels`);
  labels.setAttribute('aria-hidden', 'true');
  stage.append(canvas, labels);

  const side = el('div', `${prefix}__side`);
  const intro = el('p', `extra-note ${prefix}__intro`, options.intro);
  const choices = el('div', `segmented ${prefix}__choices`);
  choices.setAttribute('role', 'group');
  choices.setAttribute('aria-label', options.choicesLabel);
  const status = el('p', `extra-note ${prefix}__status`, options.loadingText);
  const card = el('section', `extra-panel ${prefix}__card`);
  card.hidden = true;
  const note = el('p', `extra-note ${prefix}__note`, options.note);
  side.append(intro, choices, status, card, note);
  root.append(stage, side);
  return { root, stage, canvas, labels, side, choices, status, card };
}

/** Without WebGL: the stage gives up its picture and labels for one note that says why. */
export function noPicture(stage: HTMLElement, prefix: string, text: string): void {
  stage.classList.add(`${prefix}__stage--none`);
  stage.replaceChildren(el('p', 'extra-note', text));
}

/** Press the chosen item's button and mark its label, and release every other. */
export function markChosen<T extends { choice: HTMLElement; label: HTMLElement }>(
  items: readonly T[],
  chosen: T,
): void {
  for (const item of items) {
    item.choice.setAttribute('aria-pressed', String(item === chosen));
    item.label.classList.toggle('is-chosen', item === chosen);
  }
}

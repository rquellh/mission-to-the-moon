import { emblemFor } from '../content/emblems.ts';
import type { ExtraMeta } from '../extras/types.ts';
import { button, el } from './dom.ts';
import { icon } from './icons.ts';
import { mediaUrl } from './photo.ts';

/** The words on an extra's tile, from the copy of the place it shows in (the ending, or "Up next"). */
export interface TileWords {
  /** A game's button. */
  readonly play: string;
  playExtra(title: string): string;
  /** The button of an extra to look through. */
  readonly open: string;
  openExtra(title: string): string;
}

/**
 * A mission's patch as a small round picture: in color with a thin amber
 * ring once collected, grey and dimmed before. None for a flight whose crew
 * had no patch. Its words are beside it, so the picture says nothing unless
 * it is given words of its own. The end of a flight shows it, and so does
 * "Up next", at the end of a run in an extra.
 */
export function patch(
  missionId: string,
  collected: boolean,
  className: string,
  alt = '',
): HTMLSpanElement | null {
  const emblem = emblemFor(missionId);
  if (!emblem) return null;
  const frame = el('span', `patch ${collected ? 'patch--collected' : 'patch--faded'} ${className}`);
  const image = el('img', 'patch__image');
  image.src = mediaUrl(emblem.src);
  image.alt = alt;
  image.width = emblem.width;
  image.height = emblem.height;
  image.decoding = 'async';
  // A picture that does not load leaves the words on their own.
  image.addEventListener('error', () => frame.remove());
  frame.append(image);
  return frame;
}

/** A shelf's tile: its name (with the id `labelId`) over what it suggests, grouped under that name. */
export function shelfTile(
  name: string,
  labelId: string,
  testId: string,
  className: string,
): HTMLDivElement {
  const box = el('div', `tile ${className}`);
  box.setAttribute('role', 'group');
  box.setAttribute('aria-labelledby', labelId);
  box.setAttribute('data-testid', testId);
  const label = el('p', 'tile__shelf', name);
  label.id = labelId;
  box.append(label);
  return box;
}

/**
 * The button on an extra's tile, named with the extra's title: a game says
 * Play; an extra to look through says Open. `opensDialog` is true when it
 * opens the extra's sheet over the page.
 */
export function extraTileButton(
  meta: ExtraMeta,
  words: TileWords,
  testId: string,
  opensDialog: boolean,
): HTMLButtonElement {
  const game = meta.kind === 'hands-on';
  const open = button('button tile__open');
  open.setAttribute('aria-label', game ? words.playExtra(meta.title) : words.openExtra(meta.title));
  if (opensDialog) open.setAttribute('aria-haspopup', 'dialog');
  open.setAttribute('data-testid', testId);
  open.append(
    el('span', 'tile__open-label', game ? words.play : words.open),
    icon('next', 'icon tile__chevron'),
  );
  return open;
}

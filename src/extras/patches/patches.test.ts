/**
 * "Mission patches": a book with a page for every flight, by program and in
 * date order, plus Apollo 1. A flight's patch is in color once its tour or
 * exploring has started on this device; the others wait with "Fly it", and
 * Apollo 1's page is always filled in. A filled page turns to show the patch
 * larger, with what it shows, its credit, and its sources; "All patches" or
 * Escape turns back. The real extra runs in the real sheet, opened from the
 * mission list. Which pages the book has, and how it reads what the device
 * stored, are in pages.test.ts; how flights are counted as collected is
 * src/app/related.test.ts's business.
 */
import { describe, expect, it } from 'vitest';
import type { MissionSummary } from '../../content/types.ts';
import {
  mountMission,
  navigation,
  rememberVisits,
  screen,
  within,
  type User,
} from '../../test/test-utils.ts';
import { loadExtra } from '../index.ts';

/** The real list, with Gemini 7 as a flight that has no tour (every real flight has one). */
const gemini7WithoutATour = (summaries: readonly MissionSummary[]): MissionSummary[] =>
  summaries.map((summary) =>
    summary.id === 'gemini-7' ? { ...summary, hasTour: false } : summary,
  );

/** The Gemini flights, in date order: Gemini 7 flew before Gemini 6A. */
const GEMINI = [
  'Gemini 3',
  'Gemini 4',
  'Gemini 5',
  'Gemini 7',
  'Gemini 6A',
  'Gemini 8',
  'Gemini 9A',
  'Gemini 10',
  'Gemini 11',
  'Gemini 12',
];

/** The Apollo flights, in date order (Apollo 1, which never flew, comes before them). */
const APOLLO = [
  'Apollo 7',
  'Apollo 8',
  'Apollo 9',
  'Apollo 10',
  'Apollo 11',
  'Apollo 12',
  'Apollo 13',
  'Apollo 14',
  'Apollo 15',
  'Apollo 16',
  'Apollo 17',
];

/** The sheet, open on the patch book. */
const theBook = (): HTMLElement => screen.getByRole('dialog', { name: 'Mission patches' });

/** One program's pages in the book, named by its heading. */
const theProgram = (name: 'Gemini' | 'Apollo'): HTMLElement =>
  within(theBook()).getByRole('region', { name });

/** The buttons with these names on one program's pages, in this order. */
const buttonsNamed = (program: HTMLElement, names: readonly string[]): HTMLElement[] =>
  names.map((name) => within(program).getByRole('button', { name }));

/**
 * Open the mission list, then the patch book from it, and wait for its pages.
 * The list opens from the welcome's "All missions", or, during a flight,
 * from the mission's name.
 */
async function openFromTheList(user: User, list: string | RegExp = 'All missions'): Promise<void> {
  await user.click(screen.getByRole('button', { name: list }));
  await user.click(screen.getByRole('button', { name: 'Open Mission patches' }));
  await within(theBook()).findByRole('region', { name: 'Gemini' });
}

describe('the patch book', () => {
  describe('the pages', () => {
    it('on a device that has opened no flight, has a page waiting for each, by program and in date order, and Apollo 1 filled in', async () => {
      const { user } = await mountMission('apollo-11', { loadExtra });

      await openFromTheList(user);

      expect(
        within(theBook()).getByText(
          'Every flight has a page in this book. Open a mission, and its patch appears here in color.',
        ),
      ).toBeVisible();
      expect(within(theBook()).getByText('0 of 21 flights collected')).toBeVisible();
      expect(within(theProgram('Gemini')).getAllByRole('button')).toEqual(
        buttonsNamed(
          theProgram('Gemini'),
          GEMINI.map((flight) => `Fly it: ${flight}`),
        ),
      );
      expect(within(theProgram('Apollo')).getAllByRole('button')).toEqual(
        buttonsNamed(theProgram('Apollo'), [
          'Apollo 1 patch, in memory of the crew',
          ...APOLLO.map((flight) => `Fly it: ${flight}`),
        ]),
      );
      expect(within(theProgram('Apollo')).getByText('In memory of the crew')).toBeVisible();
    });

    it('says what flying a waiting page does: collect its patch, or fill in a page for a crew with no patch', async () => {
      const { user } = await mountMission('apollo-11', { loadExtra });

      await openFromTheList(user);

      const [gemini3, gemini4, gemini5] = within(theProgram('Gemini')).getAllByRole('listitem');
      expect(gemini3).toHaveTextContent('Fly this mission to fill in its page.');
      expect(gemini4).toHaveTextContent('Fly this mission to fill in its page.');
      expect(gemini5).toHaveTextContent('Fly this mission to collect its patch.');
    });

    it('shows the flights opened on this device in color, and counts them', async () => {
      rememberVisits(['gemini-3', 'gemini-8', 'apollo-11']);
      const { user } = await mountMission('apollo-11', { loadExtra });

      await openFromTheList(user);

      expect(within(theBook()).getByText('3 of 21 flights collected')).toBeVisible();
      const gemini = theProgram('Gemini');
      expect(within(gemini).getByRole('button', { name: 'Gemini 8 patch' })).toBeVisible();
      expect(
        within(gemini).queryByRole('button', { name: 'Fly it: Gemini 8' }),
      ).not.toBeInTheDocument();
      expect(
        within(gemini).getByRole('button', { name: 'Gemini 3, no crew patch' }),
      ).toHaveTextContent('No crew patch');
      expect(
        within(theProgram('Apollo')).getByRole('button', { name: 'Apollo 11 patch' }),
      ).toBeVisible();
      expect(
        within(theProgram('Apollo')).getByRole('button', { name: 'Fly it: Apollo 12' }),
      ).toBeVisible();
    });

    it('collects the flight being explored, once the book is opened from the list over it', async () => {
      const { user } = await mountMission('gemini-8', { start: 'explore', loadExtra });

      await openFromTheList(user, /all missions$/);

      expect(within(theBook()).getByText('1 of 21 flights collected')).toBeVisible();
      expect(
        within(theProgram('Gemini')).getByRole('button', { name: 'Gemini 8 patch' }),
      ).toBeVisible();
    });
  });

  describe('turning to a patch', () => {
    it('shows the patch larger in place of the grid, with what it shows, its credit, and its sources', async () => {
      rememberVisits(['apollo-11']);
      const { user } = await mountMission('apollo-11', { loadExtra });
      await openFromTheList(user);

      await user.click(
        within(theProgram('Apollo')).getByRole('button', { name: 'Apollo 11 patch' }),
      );

      const book = theBook();
      expect(within(book).getByRole('heading', { level: 3, name: 'Apollo 11' })).toHaveFocus();
      expect(within(book).queryByRole('region', { name: 'Apollo' })).not.toBeInTheDocument();
      expect(within(book).getByText('1 of 21 flights collected')).not.toBeVisible();
      expect(
        within(book).getByRole('img', {
          name: "A round patch with a bald eagle landing on the Moon's cratered surface, holding an olive branch, with Earth in the black sky and Apollo 11 across the top.",
        }),
      ).toBeVisible();
      expect(within(book).getByRole('figure')).toHaveTextContent('Image: NASA.');
      expect(within(book).getByRole('link', { name: /^Original/ })).toHaveAttribute(
        'href',
        'https://images.nasa.gov/details/S69-34875',
      );
      expect(
        within(book).getByText(
          "Michael Collins designed this patch: an eagle landing on the Moon, carrying an olive branch for peace. It leaves out the crew's names, to share the credit with the thousands of people who helped the mission.",
        ),
      ).toBeVisible();
      expect(within(book).getByText('Sources (2)')).toBeVisible();
      expect(within(book).queryByRole('button', { name: /^Read about/ })).not.toBeInTheDocument();
    });

    it('says so on the page of a collected flight whose crew had no patch, with why, and no picture', async () => {
      rememberVisits(['gemini-3']);
      const { user } = await mountMission('apollo-11', { loadExtra });
      await openFromTheList(user);

      await user.click(
        within(theProgram('Gemini')).getByRole('button', { name: 'Gemini 3, no crew patch' }),
      );

      const book = theBook();
      expect(within(book).getByRole('heading', { level: 3, name: 'Gemini 3' })).toHaveFocus();
      // The grid's small page is still there under the page turned to, hidden.
      const [onTheGrid, onThePage] = within(book).getAllByText('No crew patch');
      expect(onTheGrid).not.toBeVisible();
      expect(onThePage).toBeVisible();
      expect(within(book).queryByRole('img')).not.toBeInTheDocument();
      expect(within(book).queryByRole('link', { name: /^Original/ })).not.toBeInTheDocument();
      expect(
        within(book).getByText(
          "NASA's first mission patches came later in 1965, with Gemini 5. The design for this flight was made afterward, so that collectors and the public could remember every flight.",
        ),
      ).toBeVisible();
      expect(within(book).getByText('Sources (2)')).toBeVisible();
    });

    it("opens Apollo 1's page of remembrance, and the crew's own page from there", async () => {
      const { user } = await mountMission('apollo-11', { loadExtra });
      await openFromTheList(user);

      await user.click(
        within(theProgram('Apollo')).getByRole('button', {
          name: 'Apollo 1 patch, in memory of the crew',
        }),
      );

      const book = theBook();
      expect(within(book).getByRole('heading', { level: 3, name: 'Apollo 1' })).toHaveFocus();
      expect(
        within(book).getByRole('img', {
          name: 'A round patch with an Apollo spacecraft over Earth, the stars and stripes behind it, the Moon at the right, and the names Grissom, White, and Chaffee around the edge, with Apollo 1 at the bottom.',
        }),
      ).toBeVisible();
      expect(
        within(book).getByText(
          'Gus Grissom, Ed White, and Roger Chaffee died in a fire on the launch pad before they could fly. Their patch shows an Apollo spacecraft circling Earth, with the stars and stripes of the U.S. flag behind it and the Moon to the right, a reminder of the goal.',
        ),
      ).toBeVisible();

      await user.click(within(book).getByRole('button', { name: 'Read about the Apollo 1 crew' }));

      expect(navigation.address).toBe('http://localhost:3000/?mission=apollo-1');
    });
  });

  describe('turning back', () => {
    it('turns back to the grid with "All patches", with focus on the patch it came from', async () => {
      rememberVisits(['apollo-11']);
      const { user } = await mountMission('apollo-11', { loadExtra });
      await openFromTheList(user);
      const patch = within(theProgram('Apollo')).getByRole('button', { name: 'Apollo 11 patch' });
      await user.click(patch);

      await user.click(within(theBook()).getByRole('button', { name: 'All patches' }));

      expect(patch).toHaveFocus();
      expect(theProgram('Apollo')).toBeVisible();
      expect(within(theBook()).getByText('1 of 21 flights collected')).toBeVisible();
      expect(
        within(theBook()).queryByRole('heading', { level: 3, name: 'Apollo 11' }),
      ).not.toBeInTheDocument();
    });

    it('turns back with Escape first, and only on the grid does Escape close the book', async () => {
      rememberVisits(['gemini-8']);
      const { user } = await mountMission('apollo-11', { loadExtra });
      await openFromTheList(user);
      const patch = within(theProgram('Gemini')).getByRole('button', { name: 'Gemini 8 patch' });
      await user.click(patch);

      await user.keyboard('{Escape}');

      expect(theBook()).toBeVisible();
      expect(theProgram('Gemini')).toBeVisible();
      expect(patch).toHaveFocus();

      await user.keyboard('{Escape}');

      expect(screen.queryByRole('dialog', { name: 'Mission patches' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Open Mission patches' })).toHaveFocus();
    });
  });

  describe('flying a mission from the book', () => {
    it('starts the tour of a flight still to collect, so flying it fills in its page', async () => {
      const { user } = await mountMission('apollo-11', { loadExtra });
      await openFromTheList(user);

      await user.click(
        within(theProgram('Apollo')).getByRole('button', { name: 'Fly it: Apollo 8' }),
      );

      expect(navigation.address).toBe('http://localhost:3000/?mission=apollo-8&start=tour');
    });

    it('starts exploring a flight that has no tour', async () => {
      const { user } = await mountMission('apollo-11', {
        missionList: gemini7WithoutATour,
        loadExtra,
      });
      await openFromTheList(user);

      await user.click(
        within(theProgram('Gemini')).getByRole('button', { name: 'Fly it: Gemini 7' }),
      );

      expect(navigation.address).toBe('http://localhost:3000/?mission=gemini-7&start=explore');
    });
  });
});

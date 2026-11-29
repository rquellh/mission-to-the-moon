/**
 * "Six landings on the Moon": a button for each Apollo flight that landed,
 * and a card that says where and when the chosen one touched down, with its
 * sources, then a note on Apollo 13, the flight that was meant to land. The
 * real extra runs in the real sheet. jsdom cannot draw 3D pictures, so the
 * extra shows its flat version: the line that says the Moon is not shown, in
 * place of the Moon. The Moon itself, its rings and their labels, dragging
 * it, tapping a ring, and turning a place into view need WebGL: they are the
 * browser tests' to check. The rules for reading a landing from a flight's
 * files, and for writing its place and time in words, are in landings.test.ts.
 *
 * The extra loads each flight's files as it goes. Where a test needs those
 * files slow or missing (the network is an edge), it hands the real extra a
 * loader of its own through `loadExtra`; nothing else is changed.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { MissionBundle } from '../../content/missions/bundle.ts';
import { loadBundle } from '../../content/missions/index.ts';
import {
  later,
  mountMission,
  navigation,
  screen,
  waitFor,
  within,
  type Frames,
  type Later,
  type User,
} from '../../test/test-utils.ts';
import { loadExtra } from '../index.ts';
import type { Extra } from '../types.ts';

/** The real extra, loading its flights' files with `files` instead of the site's own loader. */
const withFiles =
  (files: (missionId: string) => Promise<MissionBundle>) =>
  async (id: string): Promise<Extra> => {
    const extra = await loadExtra(id);
    return {
      meta: extra.meta,
      mount: (host, context, params) =>
        extra.mount(host, { ...context, loadBundle: files }, params),
    };
  };

/** The real extra, where these flights' files do not load (the network went away) and the rest do. */
function withoutTheFilesOf(...missing: string[]): (id: string) => Promise<Extra> {
  const gone = new Set(missing);
  return withFiles((missionId) =>
    gone.has(missionId)
      ? Promise.reject(new Error(`${missionId}: the network went away`))
      : loadBundle(missionId),
  );
}

/** Each flight's files held until the test answers, as on a slow connection. */
interface SlowFiles {
  /** The real extra, whose flights' files arrive only when the test says. */
  loadExtra: (id: string) => Promise<Extra>;
  /** The answer for one flight's files, for the test to settle. */
  answer: (missionId: string) => Later<MissionBundle>;
  /** The flights whose files the extra has asked for, in order. */
  asked: string[];
  /** Resolves once the extra has asked for this flight's files. */
  askedFor: (missionId: string) => Promise<void>;
}

function slowFiles(): SlowFiles {
  const answers = new Map<string, Later<MissionBundle>>();
  const asks = new Map<string, Later<void>>();
  const asked: string[] = [];
  const answer = (missionId: string): Later<MissionBundle> => {
    const held = answers.get(missionId) ?? later<MissionBundle>();
    answers.set(missionId, held);
    return held;
  };
  const ask = (missionId: string): Later<void> => {
    const held = asks.get(missionId) ?? later<void>();
    asks.set(missionId, held);
    return held;
  };
  return {
    loadExtra: withFiles((missionId) => {
      asked.push(missionId);
      ask(missionId).resolve();
      return answer(missionId).promise;
    }),
    answer,
    asked,
    askedFor: (missionId) => ask(missionId).promise,
  };
}

/** Let these flights' real files arrive. */
async function arrive(files: SlowFiles, ...missionIds: string[]): Promise<void> {
  const bundles = await Promise.all(
    missionIds.map(async (missionId) => ({ missionId, bundle: await loadBundle(missionId) })),
  );
  for (const { missionId, bundle } of bundles) files.answer(missionId).resolve(bundle);
}

/** One flight's files do not load, once the extra has asked for them. */
async function fail(files: SlowFiles, missionId: string): Promise<void> {
  const answer = files.answer(missionId);
  answer.reject(new Error(`${missionId}: the network went away`));
  await answer.promise.catch(() => undefined);
}

/** The sheet, open on "Six landings on the Moon". */
const theSheet = (): HTMLElement =>
  screen.getByRole('dialog', { name: 'Six landings on the Moon' });

/** The six flights' buttons. */
const theChoices = (): HTMLElement =>
  within(theSheet()).getByRole('group', { name: 'Choose a landing' });

/**
 * A flight's button, by its Apollo number. It shows the number, with the
 * word Apollo hidden for screen readers before it. jsdom names it without
 * the space ("Apollo12"; see the report on index.ts), so the space is
 * optional here.
 */
const theChoice = (flight: number): HTMLElement =>
  within(theChoices()).getByRole('button', { name: new RegExp(`^Apollo ?${flight}$`) });

/** What each button says, in order, with its hidden word: "Apollo 12". */
const choicesIn = (buttons: HTMLElement[]): string[] =>
  buttons.map((choice) => choice.textContent ?? '');

/** The flights that can be chosen now. */
const enabledChoices = (): string[] =>
  choicesIn(
    within(theChoices())
      .getAllByRole('button')
      .filter((choice) => choice.matches(':enabled')),
  );

/** The flight chosen now (one at most). */
const pressedChoices = (): string[] =>
  choicesIn(within(theChoices()).queryAllByRole('button', { pressed: true }));

/** The card of the flight chosen, named by its heading. */
const theCard = (flight: string): HTMLElement =>
  within(theSheet()).getByRole('region', { name: flight });

/** What the card says under "Where it landed", then under "When it landed". */
const theFacts = (card: HTMLElement): HTMLElement[] => within(card).getAllByRole('definition');

/** Wait for every flight to arrive: the note about Apollo 13 comes last. */
async function untilEveryFlightArrives(): Promise<void> {
  await within(theSheet()).findByRole('button', { name: 'Open Apollo 13' });
}

/** Open the mission list from the welcome, and "Six landings on the Moon" from it. */
async function openFromTheList(user: User): Promise<void> {
  await user.click(screen.getByRole('button', { name: 'All missions' }));
  await user.click(screen.getByRole('button', { name: 'Open Six landings on the Moon' }));
}

/** Explore Apollo 12 to the end of its clock, Finish, and open the landings from "More to explore" on the ending. */
async function openFromTheEndOfApollo12(user: User): Promise<void> {
  const card = screen.getByRole('region', { name: 'What is happening' });
  await user.click(within(card).getByRole('button', { name: 'Controls' }));
  await user.click(screen.getByRole('slider', { name: 'Mission time' }));
  await user.keyboard('{End}');
  await user.click(within(card).getByRole('button', { name: 'Finish' }));
  const ending = screen.getByRole('region', { name: 'That’s the flight!' });
  await user.click(within(ending).getByRole('button', { name: 'More to explore' }));
  await user.click(within(ending).getByRole('button', { name: 'Open Six landings on the Moon' }));
}

// The extra's code and its seven flights' files load once for the file, as a browser keeps them
// after the first visit. Otherwise the first test's wait for them is slow on a busy machine.
beforeAll(async () => {
  const flights = [
    'apollo-11',
    'apollo-12',
    'apollo-13',
    'apollo-14',
    'apollo-15',
    'apollo-16',
    'apollo-17',
  ];
  await Promise.all([
    loadExtra('landing-sites'),
    ...flights.map((missionId) => loadBundle(missionId)),
  ]);
});

describe('six landings on the Moon', () => {
  describe('opening', () => {
    it('opened from the list, offers the six flights that landed in flight order, with the first one chosen', async () => {
      const { user } = await mountMission('apollo-11', { loadExtra });

      await openFromTheList(user);
      await untilEveryFlightArrives();

      expect(
        within(theSheet()).getByText(
          'This browser cannot draw 3D pictures, so the Moon is not shown. Choose a flight to read where it landed.',
        ),
      ).toBeVisible();
      expect(enabledChoices()).toEqual([
        'Apollo 11',
        'Apollo 12',
        'Apollo 14',
        'Apollo 15',
        'Apollo 16',
        'Apollo 17',
      ]);
      expect(pressedChoices()).toEqual(['Apollo 11']);
      expect(theCard('Apollo 11')).toBeVisible();
      expect(within(theSheet()).getByText(/^Loading the landings/)).not.toBeVisible();
    });

    it('tells where and when the chosen flight landed, with its dates and its story', async () => {
      const { user } = await mountMission('apollo-11', { loadExtra });
      await openFromTheList(user);
      await untilEveryFlightArrives();

      const card = theCard('Apollo 11');

      expect(within(card).getByRole('heading', { level: 3, name: 'Apollo 11' })).toBeVisible();
      expect(within(card).getByText('July 16–24, 1969')).toBeVisible();
      expect(
        within(card).getByText(/^Apollo 11 was the first mission to land people on the Moon\./),
      ).toBeVisible();
      expect(
        within(card)
          .getAllByRole('term')
          .map((term) => term.textContent),
      ).toEqual(['Where it landed', 'When it landed']);
      const [where, when] = theFacts(card);
      expect(where).toHaveTextContent('0.67416° north, 23.47314° east');
      expect(when).toHaveTextContent(
        '102 hours 45 minutes 39.9 seconds after liftoff, on the mission clock',
      );
      expect(when).toHaveTextContent('July 20, 1969, at 20:17:39 universal time');
    });

    it("opened from the end of Apollo 12, shows Apollo 12's landing", async () => {
      const { user } = await mountMission('apollo-12', { start: 'explore', loadExtra });

      await openFromTheEndOfApollo12(user);
      await untilEveryFlightArrives();

      expect(pressedChoices()).toEqual(['Apollo 12']);
      expect(theCard('Apollo 12')).toBeVisible();
      expect(
        within(theSheet()).queryByRole('region', { name: 'Apollo 11' }),
      ).not.toBeInTheDocument();
    });

    it('opened over a flight that did not land, shows the first landing', async () => {
      await mountMission('apollo-13', { start: 'explore', extra: 'landing-sites', loadExtra });

      await untilEveryFlightArrives();

      expect(pressedChoices()).toEqual(['Apollo 11']);
      expect(theCard('Apollo 11')).toBeVisible();
    });
  });

  describe('loading', () => {
    it('says how many landings are ready, and offers each flight once its files have arrived', async () => {
      const files = slowFiles();
      const { user } = await mountMission('apollo-11', { loadExtra: files.loadExtra });
      await openFromTheList(user);

      expect(
        await within(theSheet()).findByText('Loading the landings: 0 of 6 ready…'),
      ).toBeVisible();
      expect(enabledChoices()).toEqual([]);
      expect(
        within(theSheet()).queryByRole('region', { name: 'Apollo 11' }),
      ).not.toBeInTheDocument();

      await arrive(files, 'apollo-11');

      expect(within(theSheet()).getByText('Loading the landings: 1 of 6 ready…')).toBeVisible();
      expect(enabledChoices()).toEqual(['Apollo 11']);
      expect(pressedChoices()).toEqual(['Apollo 11']);
      expect(theCard('Apollo 11')).toBeVisible();
    });
  });

  describe('choosing', () => {
    it('shows the landing of the flight pressed, and only that one pressed', async () => {
      const { user } = await mountMission('apollo-11', { loadExtra });
      await openFromTheList(user);
      await untilEveryFlightArrives();

      await user.click(theChoice(12));

      expect(pressedChoices()).toEqual(['Apollo 12']);
      expect(
        within(theSheet()).queryByRole('region', { name: 'Apollo 11' }),
      ).not.toBeInTheDocument();
      const card = theCard('Apollo 12');
      expect(within(card).getByText('November 14–24, 1969')).toBeVisible();
      const [where, when] = theFacts(card);
      expect(where).toHaveTextContent('3.0128° south, 23.4219° west');
      expect(when).toHaveTextContent(
        '110 hours 32 minutes 36.2 seconds after liftoff, on the mission clock',
      );
      expect(when).toHaveTextContent('November 19, 1969, at 06:54:36 universal time');
    });

    it('keeps the seconds as the source prints them', async () => {
      const { user } = await mountMission('apollo-11', { loadExtra });
      await openFromTheList(user);
      await untilEveryFlightArrives();

      await user.click(theChoice(14));

      const [where, when] = theFacts(theCard('Apollo 14'));
      expect(where).toHaveTextContent('3.64589° south, 17.47194° west');
      expect(when).toHaveTextContent(
        '108 hours 15 minutes 9.30 seconds after liftoff, on the mission clock',
      );
    });

    it('opens the flight paused at its landing, looking at the Moon', async () => {
      const { user } = await mountMission('apollo-11', { loadExtra });
      await openFromTheList(user);
      await untilEveryFlightArrives();
      await user.click(theChoice(17));

      await user.click(
        within(theCard('Apollo 17')).getByRole('button', {
          name: 'Open Apollo 17 at the landing',
        }),
      );

      expect(navigation.address).toBe(
        'http://localhost:3000/?mission=apollo-17&event=landing&view=moon',
      );
    });

    it('names the sources of the place and the moment, and says once where they differ', async () => {
      const { user } = await mountMission('apollo-11', { loadExtra });
      await openFromTheList(user);
      await untilEveryFlightArrives();
      const sources = within(theCard('Apollo 11')).getByRole('group');

      await user.click(within(sources).getByText(/^Sources \(\d+\)$/));

      expect(
        within(sources).getByRole('link', { name: /^Apollo 11, "Lunar Module" row/ }),
      ).toBeVisible();
      expect(
        within(sources).getByRole('link', {
          name: /^"LM Lunar Landing" table, Apollo 11 column: Landing Site, GET, KSC Time, GMT Time/,
        }),
      ).toBeVisible();
      // The latitude and the longitude carry the same note.
      expect(
        within(sources).getAllByText(
          /^Apollo by the Numbers' LM Lunar Landing table gives 0\.67408 degrees N, 23\.47297 degrees E/,
        ),
      ).toHaveLength(1);
    });
  });

  describe('the flight that was meant to land', () => {
    it('tells of Apollo 13 under the landings, and opens it', async () => {
      const { user } = await mountMission('apollo-11', { loadExtra });
      await openFromTheList(user);
      await untilEveryFlightArrives();

      expect(
        within(theSheet()).getByText(
          'Apollo 13 was meant to be the third Moon landing. On the way, an oxygen tank burst, so the crew used their lunar module as a lifeboat, swung around the Moon, and came home safely.',
        ),
      ).toBeVisible();

      await user.click(within(theSheet()).getByRole('button', { name: 'Open Apollo 13' }));

      expect(navigation.address).toBe('http://localhost:3000/?mission=apollo-13');
    });
  });

  describe('failing to load', () => {
    it('says which flights did not load, leaves them off, and shows the others', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { user } = await mountMission('apollo-11', {
        loadExtra: withoutTheFilesOf('apollo-14', 'apollo-16'),
      });

      await openFromTheList(user);
      await untilEveryFlightArrives();

      expect(
        within(theSheet()).getByText(
          'Apollo 14 and Apollo 16 could not be loaded. The other landings are shown.',
        ),
      ).toBeVisible();
      expect(enabledChoices()).toEqual(['Apollo 11', 'Apollo 12', 'Apollo 15', 'Apollo 17']);
      expect(theChoice(14)).toBeDisabled();
      expect(pressedChoices()).toEqual(['Apollo 11']);
      expect(warn).toHaveBeenCalledWith(new Error('apollo-14: the network went away'));
    });

    it('leaves out the note on Apollo 13 when its files do not load, and keeps the six landings', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { user } = await mountMission('apollo-11', {
        loadExtra: withoutTheFilesOf('apollo-13'),
      });

      await openFromTheList(user);
      await waitFor(() => {
        expect(warn).toHaveBeenCalledWith(new Error('apollo-13: the network went away'));
      });

      expect(enabledChoices()).toHaveLength(6);
      expect(within(theSheet()).getByText(/^Loading the landings/)).not.toBeVisible();
      expect(within(theSheet()).queryByText(/could not be loaded/)).not.toBeInTheDocument();
      expect(
        within(theSheet()).queryByRole('button', { name: 'Open Apollo 13' }),
      ).not.toBeInTheDocument();
    });
  });

  describe('closing', () => {
    /** Open the landings, let Apollo 11 arrive, and close the sheet while Apollo 12 is on its way. */
    async function closeWhileApollo12IsOnItsWay(): Promise<SlowFiles> {
      const files = slowFiles();
      const { user } = await mountMission('apollo-11', { loadExtra: files.loadExtra });
      await openFromTheList(user);
      await arrive(files, 'apollo-11');
      await files.askedFor('apollo-12');
      await user.click(within(theSheet()).getByRole('button', { name: 'Close' }));
      return files;
    }

    it('asks for no more flights once closed, when the one on its way arrives', async () => {
      const files = await closeWhileApollo12IsOnItsWay();

      await arrive(files, 'apollo-12');

      expect(files.asked).toEqual(['apollo-11', 'apollo-12']);
    });

    it('asks for no more flights once closed, and reports nothing, when the one on its way fails', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const files = await closeWhileApollo12IsOnItsWay();

      await fail(files, 'apollo-12');

      expect(files.asked).toEqual(['apollo-11', 'apollo-12']);
      expect(warn).not.toHaveBeenCalled();
    });
  });

  // The announcer waits half a second for things to settle, then speaks on the next frame.
  describe('announcements', () => {
    const settle = (frames: Frames): void => {
      vi.advanceTimersByTime(500);
      frames.frame();
    };

    it('says the flight chosen and where it landed', async () => {
      const { user, frames } = await mountMission('apollo-11', { loadExtra });
      await openFromTheList(user);
      await untilEveryFlightArrives();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

      await user.click(theChoice(12));
      settle(frames);

      expect(
        screen.getByText('Apollo 12. It landed at 3.0128° south, 23.4219° west.'),
      ).toHaveAttribute('aria-live', 'polite');
    });

    it('says which flights did not load', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const files = slowFiles();
      const { user, frames } = await mountMission('apollo-11', { loadExtra: files.loadExtra });
      await openFromTheList(user);
      await arrive(files, 'apollo-11', 'apollo-12', 'apollo-15', 'apollo-16', 'apollo-17');
      await files.askedFor('apollo-14');
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

      await fail(files, 'apollo-14');
      // The last landing has arrived and the extra has moved on to Apollo 13.
      await files.askedFor('apollo-13');
      settle(frames);

      expect(
        screen.getByText('Apollo 14 could not be loaded. The other landings are shown.', {
          selector: '[aria-live]',
        }),
      ).toHaveAttribute('aria-live', 'polite');
    });
  });
});

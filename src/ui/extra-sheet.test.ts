/**
 * The extras sheet, opened from "Play: Fly to orbit" on Apollo 11's liftoff, from the
 * mission list, and by an address. The extra inside is a tiny stand-in
 * passed through `loadExtra` (the interface's edge): each real extra's own
 * code is tested on its own (src/extras/<id>/*.test.ts). What is tested
 * here is the sheet: what it pauses and starts again, the ways it closes, a
 * sheet whose extra did not load, and "Up next", which it builds at the end
 * of a run from what the extra says. Which extras "Up next" picks is
 * src/app/related.test.ts's business.
 */
import { describe, expect, it, vi } from 'vitest';
import type { Mission } from '../content/types.ts';
import { extras } from '../extras/index.ts';
import { meta as orbit } from '../extras/orbit/meta.ts';
import type { Extra, ExtraMeta } from '../extras/types.ts';
import { setScreen } from '../test/browser.ts';
import {
  later,
  mountMission,
  navigation,
  rememberVisits,
  screen,
  sound,
  waitFor,
  within,
  type Later,
  type User,
} from '../test/test-utils.ts';

/** A tiny extra: it says where it was opened, and can close itself or open another mission. */
const tinyOrbit: Extra = {
  meta: orbit,
  mount(host, context, params) {
    const where = document.createElement('p');
    where.textContent = `Opened over ${context.missionId}, at ${params.get('event') ?? 'no event'}`;
    const done = document.createElement('button');
    done.type = 'button';
    done.textContent = 'Done';
    done.addEventListener('click', () => context.close());
    const fly = document.createElement('button');
    fly.type = 'button';
    fly.textContent = 'Fly Gemini 8';
    fly.addEventListener('click', () => context.openMission('gemini-8', { event: 'docking' }));
    host.append(where, done, fly);
    return { dispose() {} };
  },
};

const loadTinyOrbit = (): Promise<Extra> => Promise.resolve(tinyOrbit);

/** A tiny extra with a way to each place a real one sends the visitor: a view, or the tour. */
const tinyGuide: Extra = {
  meta: orbit,
  mount(host, context) {
    const fromTheMoon = document.createElement('button');
    fromTheMoon.type = 'button';
    fromTheMoon.textContent = 'See Apollo 15 land, from the Moon';
    fromTheMoon.addEventListener('click', () =>
      context.openMission('apollo-15', { event: 'landing', view: 'moon' }),
    );
    const tour = document.createElement('button');
    tour.type = 'button';
    tour.textContent = 'Take the tour of Gemini 8';
    tour.addEventListener('click', () => context.openMission('gemini-8', { start: 'tour' }));
    host.append(fromTheMoon, tour);
    return { dispose() {} };
  },
};

/** A slow extra, the moment the test makes it ready, and what it noted each time it was taken down. */
interface SlowExtra {
  extra: Extra;
  ready: Later<undefined>;
  takenDown: string[];
}

/**
 * A tiny extra that is slow to get ready: it says so at once, and is ready
 * only when the test lets it. It notes each time it is taken down.
 */
function slowToGetReady(): SlowExtra {
  const ready = later<undefined>();
  const takenDown: string[] = [];
  const extra: Extra = {
    meta: orbit,
    async mount(host) {
      const line = document.createElement('p');
      line.textContent = 'Fly to orbit is getting ready';
      host.append(line);
      await ready.promise;
      return {
        dispose() {
          takenDown.push('Fly to orbit');
        },
      };
    },
  };
  return { extra, ready, takenDown };
}

/** A tiny extra with a bug: it cannot take itself down. */
const brokenOrbit: Extra = {
  meta: orbit,
  mount(host) {
    const line = document.createElement('p');
    line.textContent = 'Fly to orbit is running';
    host.append(line);
    return {
      dispose() {
        throw new Error('The engines would not stop');
      },
    };
  },
};

/** A tiny extra that keeps its pictures still when the visitor asks for less motion, as the games do. */
const calmOrbit: Extra = {
  meta: orbit,
  mount(host, context) {
    const pictures = document.createElement('p');
    const show = (reduced: boolean): void => {
      pictures.textContent = reduced ? 'Still pictures' : 'Moving pictures';
    };
    show(context.reducedMotion());
    context.onReducedMotionChange(show);
    host.append(pictures);
    return { dispose() {} };
  },
};

/**
 * A tiny extra whose run is over as soon as it opens. It says how it was
 * opened, and ends with "Up next" the way a real one does: back to the
 * flight behind the sheet, or, from the list, the flight of the real docking.
 * With `ownPlayAgain`, it is a game with its own amber Play again under its
 * result, so it asks for the next step's button plain.
 */
const tinyWithAnEnd = (meta: ExtraMeta, ownPlayAgain = false): Extra => ({
  meta,
  mount(host, context, params) {
    const where = document.createElement('p');
    const from = context.origin === 'flight' ? 'a flight' : 'the list';
    where.textContent = `${meta.title} for ${params.get('mission') ?? 'no mission'}, opened from ${from}`;
    const runs = document.createElement('p');
    runs.textContent = 'Run 1';
    let run = 1;
    const flight =
      context.summaries.find((summary) => summary.id === context.missionId)?.name ??
      context.missionId;
    const next =
      context.origin === 'flight'
        ? {
            title: `Pick up ${flight}`,
            line: 'Your flight is waiting where you left it.',
            primary: { label: `Back to ${flight}`, run: () => context.close() },
          }
        : {
            title: 'See the real docking',
            line: 'Gemini 8, March 1966',
            sentence: 'Opens at the first docking.',
            mission: 'gemini-8',
            primary: {
              label: 'Fly Gemini 8',
              run: () => context.openMission('gemini-8', { event: 'docking' }),
            },
          };
    const playAgain = (): void => {
      run += 1;
      runs.textContent = `Run ${run}`;
    };
    const other = { label: 'Pick another', run: () => {} };
    if (ownPlayAgain) {
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'button button--primary';
      again.textContent = 'Play again';
      again.addEventListener('click', playAgain);
      host.append(
        where,
        runs,
        again,
        context.upNext({ ...next, plainPrimary: true, actions: [other] }),
      );
    } else {
      const again = { label: 'Play again', again: true, run: playAgain };
      host.append(where, runs, context.upNext({ ...next, actions: [again, other] }));
    }
    return { dispose() {} };
  },
});

/** Every extra opened as a tiny one that ends at once. */
const loadTinyEnds = (id: string): Promise<Extra> => {
  const meta = extras.find((listed) => listed.id === id);
  return meta
    ? Promise.resolve(tinyWithAnEnd(meta))
    : Promise.reject(new Error(`There is no extra "${id}"`));
};

/** Every extra opened as a tiny game that ends at once with its own amber Play again. */
const loadTinyGameEnds = (id: string): Promise<Extra> => {
  const meta = extras.find((listed) => listed.id === id);
  return meta
    ? Promise.resolve(tinyWithAnEnd(meta, true))
    : Promise.reject(new Error(`There is no extra "${id}"`));
};

/** Apollo 11 with a game on the landing too, which has a recording (no real event has both). */
const tryItOnTheLanding = (mission: Mission): Mission => ({
  ...mission,
  events: mission.events.map((event) =>
    event.id === 'landing' ? { ...event, handsOn: 'docking' } : event,
  ),
});

/** "Play: Fly to orbit" on Apollo 11's liftoff, and the end of its run: "Up next". */
async function endFromLiftoff(user: User): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: 'Play: Fly to orbit' }));
  return within(screen.getByRole('dialog', { name: 'Fly to orbit' })).findByRole('region', {
    name: 'Up next',
  });
}

/** The mission list from the welcome, then a game from it, and the end of its run. */
async function endFromTheList(user: User, title: string): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: 'All missions' }));
  await user.click(screen.getByRole('button', { name: `Play ${title}` }));
  return within(screen.getByRole('dialog', { name: title })).findByRole('region', {
    name: 'Up next',
  });
}

describe('the extras sheet', () => {
  describe('opening', () => {
    it('opens the extra for the moment it was opened from', async () => {
      const { user } = await mountMission('apollo-11', {
        start: 'explore',
        loadExtra: loadTinyOrbit,
      });

      await user.click(screen.getByRole('button', { name: 'Play: Fly to orbit' }));

      const sheet = screen.getByRole('dialog', { name: 'Fly to orbit' });
      expect(
        await within(sheet).findByText('Opened over apollo-11, at liftoff'),
      ).toBeInTheDocument();
      expect(within(sheet).getByRole('button', { name: 'Close' })).toHaveFocus();
      expect(document.title).toBe('Fly to orbit · Mission to the Moon');
    });

    it('rests the clock and the 3D view while open, and starts them again when it closes', async () => {
      const { user, director } = await mountMission('apollo-11', {
        start: 'explore',
        loadExtra: loadTinyOrbit,
      });
      await user.click(screen.getByRole('button', { name: 'Play' }));

      await user.click(screen.getByRole('button', { name: 'Play: Fly to orbit' }));

      expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
      expect(director.drawing).toBe(false);

      await user.keyboard('{Escape}');

      expect(screen.queryByRole('dialog', { name: 'Fly to orbit' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
      expect(director.drawing).toBe(true);
    });

    it('pauses a recording that is playing', async () => {
      const { user } = await mountMission('apollo-11', {
        story: tryItOnTheLanding,
        event: 'landing',
        loadExtra: loadTinyOrbit,
      });
      const card = screen.getByRole('region', { name: 'What is happening' });
      await user.click(
        within(card).getByRole('button', { name: 'Listen to the recording, 15 seconds' }),
      );
      sound.starts();

      await user.click(within(card).getByRole('button', { name: 'Play: Dock two spacecraft' }));

      expect(within(card).getByRole('status')).toHaveTextContent('Recording paused.');
    });
  });

  describe('closing', () => {
    it('closes when the extra asks, putting the page back as it was', async () => {
      const { user } = await mountMission('apollo-11', {
        start: 'explore',
        loadExtra: loadTinyOrbit,
      });
      const tryIt = screen.getByRole('button', { name: 'Play: Fly to orbit' });
      await user.click(tryIt);
      const sheet = screen.getByRole('dialog', { name: 'Fly to orbit' });

      await user.click(await within(sheet).findByRole('button', { name: 'Done' }));

      expect(screen.queryByRole('dialog', { name: 'Fly to orbit' })).not.toBeInTheDocument();
      expect(screen.queryByText('Opened over apollo-11, at liftoff')).not.toBeInTheDocument();
      expect(document.title).toBe('Apollo 11 · Mission to the Moon');
      expect(tryIt).toHaveFocus();
    });

    it('lets the extra open another mission', async () => {
      const { user } = await mountMission('apollo-11', {
        start: 'explore',
        loadExtra: loadTinyOrbit,
      });
      await user.click(screen.getByRole('button', { name: 'Play: Fly to orbit' }));

      await user.click(await screen.findByRole('button', { name: 'Fly Gemini 8' }));

      expect(navigation.address).toBe('http://localhost:3000/?mission=gemini-8&event=docking');
    });

    it('opens another mission in the view the extra asks for, or on its tour', async () => {
      const { user } = await mountMission('apollo-11', {
        start: 'explore',
        loadExtra: () => Promise.resolve(tinyGuide),
      });
      await user.click(screen.getByRole('button', { name: 'Play: Fly to orbit' }));

      await user.click(
        await screen.findByRole('button', { name: 'See Apollo 15 land, from the Moon' }),
      );
      expect(navigation.address).toBe(
        'http://localhost:3000/?mission=apollo-15&event=landing&view=moon',
      );

      await user.click(screen.getByRole('button', { name: 'Take the tour of Gemini 8' }));
      expect(navigation.address).toBe('http://localhost:3000/?mission=gemini-8&start=tour');
    });

    it('closes and puts the page back even when the extra fails to take itself down', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { user } = await mountMission('apollo-11', {
        start: 'explore',
        loadExtra: () => Promise.resolve(brokenOrbit),
      });
      const tryIt = screen.getByRole('button', { name: 'Play: Fly to orbit' });
      await user.click(tryIt);
      const sheet = screen.getByRole('dialog', { name: 'Fly to orbit' });
      await within(sheet).findByText('Fly to orbit is running');

      await user.click(within(sheet).getByRole('button', { name: 'Close' }));

      expect(screen.queryByRole('dialog', { name: 'Fly to orbit' })).not.toBeInTheDocument();
      expect(screen.queryByText('Fly to orbit is running')).not.toBeInTheDocument();
      expect(document.title).toBe('Apollo 11 · Mission to the Moon');
      expect(tryIt).toHaveFocus();
      expect(error).toHaveBeenCalledWith(new Error('The engines would not stop'));
    });
  });

  describe('closed before it is ready', () => {
    it('never shows an extra whose code arrives after the sheet was closed', async () => {
      const answer = later<Extra>();
      const { user } = await mountMission('apollo-11', {
        start: 'explore',
        loadExtra: () => answer.promise,
      });
      await user.click(screen.getByRole('button', { name: 'Play: Fly to orbit' }));
      const sheet = screen.getByRole('dialog', { name: 'Fly to orbit' });
      expect(within(sheet).getByRole('status')).toHaveTextContent('Loading Fly to orbit…');
      await user.click(within(sheet).getByRole('button', { name: 'Close' }));

      answer.resolve(tinyOrbit);
      await answer.promise;

      expect(screen.queryByRole('dialog', { name: 'Fly to orbit' })).not.toBeInTheDocument();
      expect(screen.queryByText('Opened over apollo-11, at liftoff')).not.toBeInTheDocument();
      expect(document.title).toBe('Apollo 11 · Mission to the Moon');
    });

    it('takes down an extra that was still getting ready when the sheet closed', async () => {
      const slow = slowToGetReady();
      const { user } = await mountMission('apollo-11', {
        start: 'explore',
        loadExtra: () => Promise.resolve(slow.extra),
      });
      await user.click(screen.getByRole('button', { name: 'Play: Fly to orbit' }));
      const sheet = screen.getByRole('dialog', { name: 'Fly to orbit' });
      await within(sheet).findByText('Fly to orbit is getting ready');
      await user.click(within(sheet).getByRole('button', { name: 'Close' }));
      expect(slow.takenDown).toEqual([]);

      slow.ready.resolve(undefined);

      await waitFor(() => {
        expect(slow.takenDown).toEqual(['Fly to orbit']);
      });
      expect(screen.queryByRole('dialog', { name: 'Fly to orbit' })).not.toBeInTheDocument();
      expect(screen.queryByText('Fly to orbit is getting ready')).not.toBeInTheDocument();
    });
  });

  describe('reduced motion', () => {
    it('tells the extra when the visitor asks for less motion while it is open', async () => {
      const { user } = await mountMission('apollo-11', {
        start: 'explore',
        loadExtra: () => Promise.resolve(calmOrbit),
      });
      await user.click(screen.getByRole('button', { name: 'Play: Fly to orbit' }));
      const sheet = screen.getByRole('dialog', { name: 'Fly to orbit' });
      expect(await within(sheet).findByText('Moving pictures')).toBeInTheDocument();

      setScreen({ reducedMotion: true });

      expect(within(sheet).getByText('Still pictures')).toBeInTheDocument();
    });
  });

  describe('failing to load', () => {
    it('says the extra did not load and offers to reload it here', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { user } = await mountMission('apollo-11', {
        start: 'explore',
        loadExtra: () => Promise.reject(new Error('The network went away')),
      });
      await user.click(screen.getByRole('button', { name: 'Play: Fly to orbit' }));
      const sheet = screen.getByRole('dialog', { name: 'Fly to orbit' });

      expect(await within(sheet).findByRole('status')).toHaveTextContent(
        'Fly to orbit did not load. Check your connection and reload the page, or go back to the mission.',
      );
      expect(within(sheet).getByRole('button', { name: 'Back to the mission' })).toHaveFocus();

      await user.click(within(sheet).getByRole('button', { name: 'Reload' }));

      expect(navigation.address).toBe(
        'http://localhost:3000/?mission=apollo-11&event=liftoff&extra=orbit',
      );
    });

    it('goes back to the mission', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { user } = await mountMission('apollo-11', {
        start: 'explore',
        loadExtra: () => Promise.reject(new Error('The network went away')),
      });
      await user.click(screen.getByRole('button', { name: 'Play: Fly to orbit' }));

      await user.click(await screen.findByRole('button', { name: 'Back to the mission' }));

      expect(screen.queryByRole('dialog', { name: 'Fly to orbit' })).not.toBeInTheDocument();
      expect(document.title).toBe('Apollo 11 · Mission to the Moon');
    });
  });
  describe('up next', () => {
    it('ends a run opened from a moment with the way back to the flight, one pick from each shelf, and no All missions', async () => {
      const { user } = await mountMission('apollo-11', {
        event: 'liftoff',
        wide: true,
        loadExtra: loadTinyEnds,
      });

      const next = await endFromLiftoff(user);

      expect(
        screen.getByText('Fly to orbit for apollo-11, opened from a flight'),
      ).toBeInTheDocument();
      expect(
        within(next).getByRole('heading', { level: 3, name: 'Pick up Apollo 11' }),
      ).toBeVisible();
      expect(next).toHaveTextContent('Your flight is waiting where you left it.');
      expect(within(next).getByRole('button', { name: 'Back to Apollo 11' })).toHaveClass(
        'button--primary',
      );
      const toTry = within(next).getByRole('group', { name: 'Play a game' });
      expect(within(toTry).getByRole('heading', { level: 4 })).toHaveTextContent(
        'Dock two spacecraft',
      );
      const toExplore = within(next).getByRole('group', { name: 'More to explore' });
      expect(within(toExplore).getByRole('heading', { level: 4 })).toHaveTextContent(
        'Six landings on the Moon',
      );
      expect(within(next).getAllByRole('button')).toEqual([
        within(next).getByRole('button', { name: 'Back to Apollo 11' }),
        within(toTry).getByRole('button', { name: 'Play Dock two spacecraft' }),
        within(toExplore).getByRole('button', { name: 'Open Six landings on the Moon' }),
        within(next).getByRole('button', { name: 'Play again' }),
        within(next).getByRole('button', { name: 'Pick another' }),
      ]);
    });

    it("draws the next step plain when the game's own Play again is the amber one", async () => {
      const { user } = await mountMission('apollo-11', {
        event: 'liftoff',
        wide: true,
        loadExtra: loadTinyGameEnds,
      });
      const tryIt = screen.getByRole('button', { name: 'Play: Fly to orbit' });
      const next = await endFromLiftoff(user);
      const sheet = screen.getByRole('dialog', { name: 'Fly to orbit' });
      const back = within(next).getByRole('button', { name: 'Back to Apollo 11' });

      expect(back).not.toHaveClass('button--primary');
      expect(within(sheet).getByRole('button', { name: 'Play again' })).toHaveClass(
        'button--primary',
      );

      await user.click(back);

      expect(screen.queryByRole('dialog', { name: 'Fly to orbit' })).not.toBeInTheDocument();
      expect(tryIt).toHaveFocus();
    });

    it("runs the extra's own next step and quiet actions", async () => {
      const { user } = await mountMission('apollo-11', {
        event: 'liftoff',
        wide: true,
        loadExtra: loadTinyEnds,
      });
      const tryIt = screen.getByRole('button', { name: 'Play: Fly to orbit' });
      const next = await endFromLiftoff(user);

      await user.click(within(next).getByRole('button', { name: 'Play again' }));
      expect(screen.getByText('Run 2')).toBeInTheDocument();

      await user.click(within(next).getByRole('button', { name: 'Back to Apollo 11' }));
      expect(screen.queryByRole('dialog', { name: 'Fly to orbit' })).not.toBeInTheDocument();
      expect(tryIt).toHaveFocus();
    });

    it('opens a pick in place of this extra, over the same flight, and gives focus back where it was when the sheet closes', async () => {
      const { user } = await mountMission('apollo-11', {
        event: 'liftoff',
        wide: true,
        loadExtra: loadTinyEnds,
      });
      const tryIt = screen.getByRole('button', { name: 'Play: Fly to orbit' });
      const next = await endFromLiftoff(user);

      await user.click(within(next).getByRole('button', { name: 'Play Dock two spacecraft' }));

      const docking = screen.getByRole('dialog', { name: 'Dock two spacecraft' });
      expect(
        await within(docking).findByText('Dock two spacecraft for apollo-11, opened from a flight'),
      ).toBeInTheDocument();
      expect(
        within(docking).queryByText('Fly to orbit for apollo-11, opened from a flight'),
      ).not.toBeInTheDocument();
      expect(document.title).toBe('Dock two spacecraft · Mission to the Moon');

      await user.click(within(docking).getByRole('button', { name: 'Close' }));

      expect(tryIt).toHaveFocus();
      expect(document.title).toBe('Apollo 11 · Mission to the Moon');
    });

    it('ends a run opened from the list with the flight to fly, its patch to collect, and All missions back to the list', async () => {
      const { user } = await mountMission('apollo-11', { wide: true, loadExtra: loadTinyEnds });

      const next = await endFromTheList(user, 'Dock two spacecraft');

      expect(
        screen.getByText('Dock two spacecraft for no mission, opened from the list'),
      ).toBeInTheDocument();
      expect(
        within(next).getByRole('heading', { level: 3, name: 'See the real docking' }),
      ).toBeVisible();
      expect(within(next).getByText('Gemini 8, March 1966')).toBeVisible();
      expect(
        within(next).getByText('Opens at the first docking. Fly it to collect its patch.'),
      ).toBeVisible();
      const toTry = within(next).getByRole('group', { name: 'Play a game' });
      expect(within(toTry).getByRole('heading', { level: 4 })).toHaveTextContent('Fly to orbit');
      const toExplore = within(next).getByRole('group', { name: 'More to explore' });
      expect(within(toExplore).getByRole('heading', { level: 4 })).toHaveTextContent(
        'Three rockets',
      );

      await user.click(within(next).getByRole('button', { name: 'All missions' }));

      expect(screen.queryByRole('dialog', { name: 'Dock two spacecraft' })).not.toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'All missions' })).toBeVisible();
      expect(screen.getByRole('button', { name: 'Play Dock two spacecraft' })).toHaveFocus();
    });

    it('opens the picks for the flight the next step flies', async () => {
      const { user } = await mountMission('apollo-11', { wide: true, loadExtra: loadTinyEnds });
      const next = await endFromTheList(user, 'Dock two spacecraft');

      await user.click(within(next).getByRole('button', { name: 'Open Three rockets' }));

      const rockets = screen.getByRole('dialog', { name: 'Three rockets' });
      expect(
        await within(rockets).findByText('Three rockets for gemini-8, opened from the list'),
      ).toBeInTheDocument();
    });

    it('says nothing of collecting a patch that is collected already', async () => {
      rememberVisits(['gemini-8']);
      const { user } = await mountMission('apollo-11', { wide: true, loadExtra: loadTinyEnds });

      const next = await endFromTheList(user, 'Dock two spacecraft');

      expect(within(next).getByText('Opens at the first docking.')).toBeVisible();
      expect(next).not.toHaveTextContent('collect');
    });

    it('opened by an address over the welcome, comes from the list, and All missions opens the list', async () => {
      const { user } = await mountMission('apollo-11', {
        extra: 'docking',
        wide: true,
        loadExtra: loadTinyEnds,
      });
      const sheet = screen.getByRole('dialog', { name: 'Dock two spacecraft' });
      const next = await within(sheet).findByRole('region', { name: 'Up next' });
      expect(
        within(sheet).getByText('Dock two spacecraft for no mission, opened from the list'),
      ).toBeInTheDocument();

      await user.click(within(next).getByRole('button', { name: 'All missions' }));

      expect(screen.getByRole('dialog', { name: 'All missions' })).toBeVisible();
      await user.keyboard('{Escape}');
      expect(screen.getByRole('button', { name: 'All missions' })).toHaveFocus();
    });

    it('opened by an address that names a moment, or from the end of a flight, comes from the flight', async () => {
      const { user } = await mountMission('gemini-8', {
        event: 'docking',
        extra: 'docking',
        wide: true,
        loadExtra: loadTinyEnds,
      });
      const sheet = screen.getByRole('dialog', { name: 'Dock two spacecraft' });
      const next = await within(sheet).findByRole('region', { name: 'Up next' });
      expect(
        within(sheet).getByText('Dock two spacecraft for gemini-8, opened from a flight'),
      ).toBeInTheDocument();
      expect(within(next).queryByRole('button', { name: 'All missions' })).not.toBeInTheDocument();
      await user.click(within(sheet).getByRole('button', { name: 'Close' }));

      await user.click(
        within(screen.getByRole('region', { name: 'What is happening' })).getByRole('button', {
          name: 'Controls',
        }),
      );
      await user.click(screen.getByRole('slider', { name: 'Mission time' }));
      await user.keyboard('{End}');
      await user.click(screen.getByRole('button', { name: 'Finish' }));
      await user.click(screen.getByRole('button', { name: 'More to explore' }));
      await user.click(screen.getByRole('button', { name: 'Open Three rockets' }));

      expect(
        await screen.findByText('Three rockets for gemini-8, opened from a flight'),
      ).toBeInTheDocument();
    });

    describe('on a phone', () => {
      it('pins the next step, with the run again and More to explore in reach', async () => {
        const { user } = await mountMission('apollo-11', {
          event: 'liftoff',
          loadExtra: loadTinyEnds,
        });

        const next = await endFromLiftoff(user);

        const back = within(next).getByRole('button', { name: 'Back to Apollo 11' });
        const again = within(next).getByRole('button', { name: 'Play again' });
        const more = within(next).getByRole('button', { name: 'More to explore' });
        expect(within(next).getAllByRole('button')).toEqual([back, again, more]);
        expect(more).toHaveAttribute('aria-expanded', 'false');
        expect(within(next).queryByRole('group')).not.toBeInTheDocument();
      });

      it('pulls up the picks and the other ways on with More to explore, and Show less puts them back', async () => {
        const { user } = await mountMission('apollo-11', {
          event: 'liftoff',
          loadExtra: loadTinyEnds,
        });
        const next = await endFromLiftoff(user);
        const more = within(next).getByRole('button', { name: 'More to explore' });

        await user.click(more);

        expect(
          within(next).getByRole('heading', { level: 3, name: 'Pick up Apollo 11' }),
        ).toHaveFocus();
        expect(more).toHaveAttribute('aria-expanded', 'true');
        expect(within(next).getAllByRole('group')).toEqual([
          within(next).getByRole('group', { name: 'Play a game' }),
          within(next).getByRole('group', { name: 'More to explore' }),
        ]);
        expect(within(next).getByRole('button', { name: 'Pick another' })).toBeVisible();
        expect(
          within(next).queryByRole('button', { name: 'More to explore' }),
        ).not.toBeInTheDocument();

        await user.click(within(next).getByRole('button', { name: 'Show less' }));

        expect(more).toHaveFocus();
        expect(more).toHaveAttribute('aria-expanded', 'false');
        expect(within(next).queryByRole('group')).not.toBeInTheDocument();
        expect(
          within(next).queryByRole('button', { name: 'Pick another' }),
        ).not.toBeInTheDocument();
      });

      it('puts them back with Escape, and the sheet stays open', async () => {
        const { user } = await mountMission('apollo-11', {
          event: 'liftoff',
          loadExtra: loadTinyEnds,
        });
        const next = await endFromLiftoff(user);
        await user.click(within(next).getByRole('button', { name: 'More to explore' }));

        await user.keyboard('{Escape}');

        expect(within(next).getByRole('button', { name: 'More to explore' })).toHaveFocus();
        expect(screen.getByRole('dialog', { name: 'Fly to orbit' })).toBeVisible();
      });
    });
  });
});

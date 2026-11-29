/**
 * "Three rockets" shows the Titan II, the Saturn IB, and the Saturn V, with
 * a button for each. Choosing one shows its card: its height as launched,
 * in feet and in meters, the flights on this site it launched (read from
 * their stories), a little about it, and its sources. It opens on the
 * rocket that launched the flight behind the sheet. The real extra runs in
 * the real sheet. jsdom cannot draw 3D, so it runs as it does in a browser
 * without WebGL: the picture is replaced by a line that says why, and the
 * buttons still work. Tapping a rocket in the picture is tested with a
 * stand-in 3D view in picture.test.ts.
 */
import { describe, expect, it, vi } from 'vitest';
import type { Mission } from '../../content/types.ts';
import { mountMission, screen, within, type Frames, type User } from '../../test/test-utils.ts';
import { loadExtra } from '../index.ts';

/** Gemini 8 as if a rocket other than the three had launched it, as a later flight's might be. */
const gemini8OnAnotherRocket = (mission: Mission): Mission => {
  const { launch } = mission;
  if (!launch) throw new Error('Gemini 8 has no launch in its story');
  return {
    ...mission,
    launch: { ...launch, value: { ...launch.value, vehicle: 'Space Launch System (Block 1)' } },
  };
};

/** The sheet, open on "Three rockets". */
const theSheet = (): HTMLElement => screen.getByRole('dialog', { name: 'Three rockets' });

/** The three buttons, one for each rocket. */
const theChoices = (): HTMLElement =>
  within(theSheet()).getByRole('group', { name: 'Choose a rocket' });

/** The card of a rocket, named by its heading, once the rockets have loaded. */
const cardOf = (rocket: string): Promise<HTMLElement> =>
  within(theSheet()).findByRole('region', { name: rocket });

/** Open the mission list from the welcome, and "Three rockets" from it. */
async function openFromTheList(user: User): Promise<void> {
  await user.click(screen.getByRole('button', { name: 'All missions' }));
  await user.click(screen.getByRole('button', { name: 'Open Three rockets' }));
}

/** The card a rocket opened on, once it has found the flights the rocket launched. */
async function openedOn(rocket: string): Promise<HTMLElement> {
  const card = await cardOf(rocket);
  await within(card).findByText(/^On this site it launched/);
  return card;
}

/** Choose a rocket with its button, and wait for its card to find the flights it launched. */
async function choose(user: User, rocket: string): Promise<HTMLElement> {
  await user.click(within(theChoices()).getByRole('button', { name: rocket }));
  return openedOn(rocket);
}

/** Whether each rocket's button is pressed, in the order they stand. */
const pressed = (): (string | null)[] =>
  ['Titan II', 'Saturn IB', 'Saturn V'].map((rocket) =>
    within(theChoices()).getByRole('button', { name: rocket }).getAttribute('aria-pressed'),
  );

describe('three rockets', () => {
  describe('opening', () => {
    it('offers the three rockets smallest first, and says why the picture is missing in a browser that cannot draw 3D', async () => {
      const { user } = await mountMission('apollo-11', { loadExtra });

      await openFromTheList(user);
      await openedOn('Saturn V');

      expect(within(theChoices()).getAllByRole('button')).toEqual([
        within(theChoices()).getByRole('button', { name: 'Titan II' }),
        within(theChoices()).getByRole('button', { name: 'Saturn IB' }),
        within(theChoices()).getByRole('button', { name: 'Saturn V' }),
      ]);
      expect(
        within(theSheet()).getByText(
          'This browser cannot draw 3D pictures, so the rockets are not shown. Choose a rocket to read about it.',
        ),
      ).toBeVisible();
      expect(
        within(theSheet()).queryByRole('img', { name: /^Three rockets side by side/ }),
      ).not.toBeInTheDocument();
      expect(within(theSheet()).getByText('Loading the rockets…')).not.toBeVisible();
    });

    it('opened from the list over Gemini 8, opens on the Titan II that launched it', async () => {
      const { user } = await mountMission('gemini-8', { loadExtra });

      await openFromTheList(user);

      expect(await cardOf('Titan II')).toBeVisible();
      expect(pressed()).toEqual(['true', 'false', 'false']);
    });

    it('opened over Apollo 7 by its address, opens on the Saturn IB that launched it', async () => {
      await mountMission('apollo-7', { start: 'explore', extra: 'rockets', loadExtra });

      expect(await cardOf('Saturn IB')).toBeVisible();
      expect(pressed()).toEqual(['false', 'true', 'false']);
    });

    it('opens on the Saturn V over a flight that none of the three launched', async () => {
      await mountMission('gemini-8', {
        story: gemini8OnAnotherRocket,
        start: 'explore',
        extra: 'rockets',
        loadExtra,
      });

      expect(await cardOf('Saturn V')).toBeVisible();
      expect(pressed()).toEqual(['false', 'false', 'true']);
    });
  });

  describe('a rocket’s card', () => {
    it('gives its height as launched, our conversion to meters, and a little about it', async () => {
      const { user } = await mountMission('apollo-11', { loadExtra });

      await openFromTheList(user);
      const card = await openedOn('Saturn V');

      expect(within(card).getByRole('heading', { level: 3, name: 'Saturn V' })).toBeVisible();
      expect(card).toHaveTextContent('363.013 feet tall with its spacecraft on top, as launched.');
      expect(
        within(card).getByText('That is about 110.6 meters (our conversion from feet).'),
      ).toBeVisible();
      expect(
        within(card).getByText(
          'The Saturn V had three stages, one on top of the next. Its first stage had five F-1 engines.',
        ),
      ).toBeVisible();
    });

    it('lists the flights on this site it launched, in the order they flew', async () => {
      const { user } = await mountMission('apollo-11', { loadExtra });
      await openFromTheList(user);
      await openedOn('Saturn V');

      const card = await choose(user, 'Titan II');

      expect(card).toHaveTextContent('109 feet tall with its spacecraft on top, as launched.');
      expect(
        within(card).getByText('That is about 33.2 meters (our conversion from feet).'),
      ).toBeVisible();
      expect(
        within(card).getByText(
          'On this site it launched Gemini 3, Gemini 4, Gemini 5, Gemini 7, Gemini 6A, Gemini 8, Gemini 9A, Gemini 10, Gemini 11, and Gemini 12.',
        ),
      ).toBeVisible();
    });

    it('tells the one flight the Saturn IB launched from the ten of the Saturn V, though all are Apollo flights', async () => {
      const { user } = await mountMission('apollo-7', {
        start: 'explore',
        extra: 'rockets',
        loadExtra,
      });

      const saturnIB = await openedOn('Saturn IB');

      expect(within(saturnIB).getByText('On this site it launched Apollo 7.')).toBeVisible();

      const saturnV = await choose(user, 'Saturn V');

      expect(
        within(saturnV).getByText(
          'On this site it launched Apollo 8, Apollo 9, Apollo 10, Apollo 11, Apollo 12, Apollo 13, Apollo 14, Apollo 15, Apollo 16, and Apollo 17.',
        ),
      ).toBeVisible();
    });

    it('folds under Sources the places that give its height and its facts, and the launch of each flight it lists', async () => {
      const { user } = await mountMission('apollo-7', {
        start: 'explore',
        extra: 'rockets',
        loadExtra,
      });
      const card = await openedOn('Saturn IB');
      const height = within(card).getByRole('link', {
        name: /^Launch Vehicle\/Spacecraft Key Facts \(third page\), "Total Vehicle Height \(ft\)" row, Apollo 7 column/,
      });
      expect(height).not.toBeVisible();

      await user.click(within(card).getByText('Sources (8)'));

      expect(height).toBeVisible();
      expect(
        within(card).getByRole('link', {
          name: /^"Apollo 7" \(1968-089A\), Facts in Brief: Launch Vehicle, Saturn 1B/,
        }),
      ).toBeVisible();
      expect(within(card).queryByText('Sources differ.')).not.toBeInTheDocument();
    });

    it('says where the sources differ on the height of the Titan II, and which one it follows', async () => {
      const { user } = await mountMission('gemini-8', { loadExtra });
      await openFromTheList(user);
      const card = await openedOn('Titan II');

      await user.click(within(card).getByText(/^Sources \(\d+\)$/));

      expect(within(card).getByText('Sources differ.')).toBeVisible();
      expect(
        within(card).getByText(
          /"The combined Gemini-Titan stood 32\.9 meters \(108 feet\) high".* We follow the earlier NASA document, Project Gemini \(1966\), from during the Gemini program\.$/,
        ),
      ).toBeVisible();
    });
  });

  describe('choosing', () => {
    it('shows the rocket chosen, pressed, in place of the one before', async () => {
      const { user } = await mountMission('apollo-11', { loadExtra });
      await openFromTheList(user);
      await openedOn('Saturn V');

      const card = await choose(user, 'Saturn IB');

      expect(pressed()).toEqual(['false', 'true', 'false']);
      expect(card).toHaveTextContent('223.488 feet tall with its spacecraft on top, as launched.');
      expect(
        within(card).getByText('That is about 68.1 meters (our conversion from feet).'),
      ).toBeVisible();
      expect(
        within(theSheet()).queryByRole('region', { name: 'Saturn V' }),
      ).not.toBeInTheDocument();
    });
  });

  // The announcer waits half a second for things to settle, then speaks on the next frame.
  describe('announcements', () => {
    const settle = (frames: Frames): void => {
      vi.advanceTimersByTime(500);
      frames.frame();
    };

    it('says the rocket chosen and its height', async () => {
      const { user, frames } = await mountMission('apollo-11', { loadExtra });
      await openFromTheList(user);
      await openedOn('Saturn V');
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

      await user.click(within(theChoices()).getByRole('button', { name: 'Saturn IB' }));
      settle(frames);

      expect(screen.getByText('Saturn IB: 223.488 feet tall.')).toHaveAttribute(
        'aria-live',
        'polite',
      );
    });
  });
});

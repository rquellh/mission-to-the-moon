/**
 * The "Land on the Moon" view, checked without drawing: the kit's view is
 * replaced at its edge by a plain three.js scene and camera the size of a
 * phone's or a computer's canvas (src/test/kit-fake.ts), and the lunar
 * module is the kit's real model. What is guarded is what the screen relies
 * on and cannot see in a test: where the view says a point of the game is
 * (the screen places its two labels by it), when it says something is
 * still moving (the screen keeps its frames going until nothing is, and the
 * end of a run out of fuel waits for the two halves to come to rest), and
 * what must hold in the picture: the whole play area in frame under the
 * fuel strip, the footpads at the flight's height and never in the ground,
 * the flame swelling, shrinking and going out, the two halves at rest in
 * view when the fuel runs out (the same picture without motion), and the
 * ground of the level chosen.
 *
 * The boulders are placed by hand around the patch of clear ground, where
 * the rules say the ground is flat: a boulder drawn there would look like
 * rock the lander could not land on. Only pebbles may lie on the patch, on
 * either level. Hard's patch starts farther right, and the strip of ground
 * it gives up is rough, so the view covers that strip with boulders of its
 * own on Hard. Those tests read the view's tables of boulders. The rules
 * themselves are tested in game.test.ts.
 *
 * Run: npx vitest run src/extras/landing/scene.test.ts
 */
import { Raycaster, Vector3, type Object3D, type Sprite } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { drawnBox, drawnPart, layOutCanvas, resizeCanvas } from '../../test/kit-fake.ts';
import type { Level } from '../shared/levels.ts';
import { LEVEL_RULES, RULES, groundUnder, startFlight, type Flight, type Thrust } from './game.ts';
import {
  BOULDERS,
  HARD_ONLY_BOULDERS,
  createLandingScene,
  type Boulder,
  type LandingScene,
} from './scene.ts';

vi.mock('../../scene/kit.ts', async (importOriginal) => {
  const { withFakeView } = await import('../../test/kit-fake.ts');
  return withFakeView(await importOriginal<typeof import('../../scene/kit.ts')>());
});

/** Narrower than this, a rock is a pebble, too small to look like a boulder. */
const PEBBLE_WIDTH = 0.5;
/** Nearer the lander's path than this, a boulder is one the footpads would meet. */
const ON_THE_PATH = 1.2;
/** The fuel strip's height over the top of the view, CSS pixels. */
const STRIP_PX = 56;
const FRAME = 1 / 60;

/** Canvases the view is drawn on, CSS pixels: narrow ones are fitted by their width, wide ones by their height. */
const CANVASES: [name: string, width: number, height: number][] = [
  ['a phone, while flying', 358, 300],
  ['a phone, at the start', 358, 440],
  ['a phone on its side', 520, 300],
  ['a computer', 850, 630],
];

/**
 * How far a boulder reaches to each side of its middle as the view draws
 * it: its width and its depth, turned about the vertical by its turn.
 */
function reach([, , width, , depth, turn]: Boulder): number {
  return (width / 2) * Math.abs(Math.cos(turn)) + (depth / 2) * Math.abs(Math.sin(turn));
}

/** The boulders a level's ground shows. */
const bouldersOn = (level: Level): readonly Boulder[] =>
  level === 'hard' ? [...BOULDERS, ...HARD_ONLY_BOULDERS] : BOULDERS;

/** Whether any part of a boulder is over a level's clear patch. */
function overThePatch(boulder: Boulder, level: Level): boolean {
  const [x] = boulder;
  return x + reach(boulder) > LEVEL_RULES[level].clearFrom && x - reach(boulder) < RULES.clearTo;
}

function sceneOn(width: number, height: number, level: Level = 'easy'): LandingScene {
  layOutCanvas(width, height);
  return createLandingScene(document.createElement('canvas'), level);
}

/** A run on Easy as the rules start it, with its place or its speeds changed. */
const flightAt = (changes: Partial<Flight>): Flight => ({ ...startFlight('easy'), ...changes });

/** The lander's two halves as drawn: the bottom one with the footpads, and the top one with the crew. */
const halves = (scene: LandingScene) => ({
  bottom: drawnBox(drawnPart(scene.view.scene, 'lm-descent-stage')),
  top: drawnBox(drawnPart(scene.view.scene, 'lm-ascent-stage')),
});

const middleX = (scene: LandingScene, half: 'bottom' | 'top'): number =>
  halves(scene)[half].getCenter(new Vector3()).x;

/** Where the view says a point is; the test fails when the view says it is out of view. */
function inView(scene: LandingScene, x: number, height: number): { left: number; top: number } {
  const spot = scene.spot(x, height);
  if (!spot) throw new Error(`The point (${x}, ${height}) is out of view.`);
  return spot;
}

/** The engine's glows that are drawn: the flame under the lander, or after a split, the top half's. */
function glowsDrawn(scene: LandingScene): Sprite[] {
  const glows: Sprite[] = [];
  scene.view.scene.traverseVisible((child) => {
    if ((child as Sprite).isSprite) glows.push(child as Sprite);
  });
  return glows;
}

/** How long the flame is drawn: its tallest glow's height in the world. */
const flameLength = (scene: LandingScene): number =>
  Math.max(...glowsDrawn(scene).map((glow) => glow.getWorldScale(new Vector3()).y));

/** Tick until nothing moves (at most a minute of frames); how long that took, in seconds. */
function settle(scene: LandingScene, still: boolean): number {
  let frames = 0;
  while (frames < 3600 && scene.tick(FRAME, still)) frames += 1;
  return frames * FRAME;
}

/** Drawn, with nothing it is in hidden. */
const isDrawn = (object: Object3D | null): boolean =>
  object === null || (object.visible && isDrawn(object.parent));

/** How high the first thing drawn stands at a point of the ground, as a ray straight down from high above meets it. */
function drawnHeightAt(scene: LandingScene, x: number, z: number): number {
  const ray = new Raycaster(new Vector3(x, 50, z), new Vector3(0, -1, 0));
  // The flame's glows always face the camera, so a ray needs it to meet them.
  ray.camera = scene.view.camera;
  scene.view.scene.updateMatrixWorld(true);
  const hit = ray.intersectObject(scene.view.scene, true).find(({ object }) => isDrawn(object));
  if (!hit) throw new Error(`Nothing is drawn at (${x}, ${z}).`);
  return hit.point.y;
}

/** The lander running out of fuel at a place, in a view on a phone, and left until the two halves have come to rest. */
function outOfFuelAt(x: number, height: number, still: boolean): LandingScene {
  const scene = sceneOn(358, 300);
  const flight = flightAt({ x, height });
  scene.fly(flight, FRAME, still);
  scene.abort(flight, still);
  settle(scene, still);
  return scene;
}

describe('the landing view', () => {
  describe('the boulders', () => {
    it.each<Level>(['easy', 'hard'])(
      'keeps every boulder off the clear patch on %s, leaving it to pebbles',
      (level) => {
        const onThePatch = bouldersOn(level).filter(
          (boulder) => boulder[2] >= PEBBLE_WIDTH && overThePatch(boulder, level),
        );

        expect(onThePatch).toEqual([]);
      },
    );

    it('shows the boulders of both levels on each, and the ones only Hard has on Hard alone', () => {
      expect(bouldersOn('easy')).toEqual(BOULDERS);
      expect(bouldersOn('hard')).toEqual([...BOULDERS, ...HARD_ONLY_BOULDERS]);
    });

    it("covers the lander's path across the strip Hard gives up, which is clear ground on Easy", () => {
      const from = LEVEL_RULES.easy.clearFrom;
      const to = LEVEL_RULES.hard.clearFrom;

      const onThePath = HARD_ONLY_BOULDERS.filter(([, z]) => Math.abs(z) < ON_THE_PATH);

      expect(onThePath.length).toBeGreaterThan(0);
      for (const [x] of onThePath) {
        expect(x).toBeGreaterThan(from);
        expect(x).toBeLessThan(to);
      }
      // The strip is rough on Hard all the way to its patch: the nearest boulder on the path ends within half a meter of it.
      const nearest = Math.max(...onThePath.map((boulder) => boulder[0] + reach(boulder)));
      expect(to - nearest).toBeLessThan(0.5);
    });

    it("stands rock on the lander's path across that strip only while Hard's ground is shown", () => {
      const scene = sceneOn(358, 440, 'hard');
      const onThePath = HARD_ONLY_BOULDERS.filter(([, z]) => Math.abs(z) < ON_THE_PATH);
      for (const [x, z, , top] of onThePath)
        expect(drawnHeightAt(scene, x, z)).toBeGreaterThan(top / 2);

      scene.setLevel('easy');

      for (const [x, z] of onThePath) expect(drawnHeightAt(scene, x, z)).toBeCloseTo(0, 3);

      scene.setLevel('hard');

      for (const [x, z, , top] of onThePath)
        expect(drawnHeightAt(scene, x, z)).toBeGreaterThan(top / 2);
      scene.dispose();
    });
  });

  describe('the camera', () => {
    it.each(CANVASES)(
      'keeps the whole play area in frame on %s, the top of a lander at the highest under the fuel strip',
      (_, width, height) => {
        const scene = sceneOn(width, height);
        const edge = RULES.maxSide + RULES.footHalfSpan;
        // The clear ground's line, out to a footpad's edge with the lander at either side, a fifth of the way up.
        expect(inView(scene, -edge, 0).top).toBeCloseTo(0.8, 5);
        expect(inView(scene, edge, 0).top).toBeCloseTo(0.8, 5);

        scene.fly(flightAt({ x: -RULES.maxSide, height: RULES.maxHeight }), 0, false);
        const left = halves(scene);
        expect(scene.spot(left.bottom.min.x, left.bottom.min.y)).not.toBeNull();
        expect(inView(scene, left.top.min.x, left.top.max.y).top * height).toBeGreaterThan(
          STRIP_PX - 0.01,
        );

        scene.fly(flightAt({ x: RULES.maxSide, height: RULES.maxHeight }), 0, false);
        const right = halves(scene);
        expect(scene.spot(right.bottom.max.x, right.bottom.min.y)).not.toBeNull();
        expect(inView(scene, right.top.max.x, right.top.max.y).top * height).toBeGreaterThan(
          STRIP_PX - 0.01,
        );
        scene.dispose();
      },
    );

    it('says a point outside the view is not in it, so the screen can hide its label', () => {
      const scene = sceneOn(358, 300);

      expect(scene.spot(RULES.maxSide + 40, 0)).toBeNull();
      expect(scene.spot(-RULES.maxSide - 40, 0)).toBeNull();
      expect(scene.spot(0, RULES.maxHeight + 40)).toBeNull();
      expect(scene.spot(0, -40)).toBeNull();
      scene.dispose();
    });

    it('fits itself again when the canvas changes shape, as if the view had been made at the new size', () => {
      const resized = sceneOn(358, 440);
      const made = sceneOn(850, 630);

      resizeCanvas(resized.view, 850, 630);

      for (const [x, height] of [
        [0, 0],
        [-RULES.maxSide, RULES.maxHeight],
        [RULES.clearTo, -2],
      ] as const) {
        expect(resized.spot(x, height)).toEqual(made.spot(x, height));
      }
      resized.dispose();
      made.dispose();
    });
  });

  describe('flying', () => {
    it("stands the footpads at the flight's height over its place, the top half on the bottom one", () => {
      const scene = sceneOn(358, 300);

      for (const place of [
        { x: RULES.startX, height: RULES.startHeight },
        { x: 9.8, height: 6.45 },
      ]) {
        scene.fly(flightAt(place), FRAME, false);
        const { bottom, top } = halves(scene);

        expect(bottom.min.y).toBeCloseTo(place.height, 3);
        expect(bottom.getCenter(new Vector3()).x).toBeCloseTo(place.x, 3);
        expect(top.min.y).toBeCloseTo(bottom.max.y, 3);
        expect(top.getCenter(new Vector3()).x).toBeCloseTo(place.x, 3);
      }
      scene.dispose();
    });

    it.each<[Thrust, number]>([
      ['left', -1],
      ['right', 1],
    ])(
      'leans %s for a sideways push, keeping the footpads out of the ground just above it',
      (thrust, side) => {
        const scene = sceneOn(358, 300);
        const flight = flightAt({ x: 10, height: 0.05, pushesDown: 1 });
        scene.fly(flight, FRAME, false);

        scene.puff(thrust, false);

        let leanedMost = 0;
        let lowest = Infinity;
        for (let frame = 0; frame < 60; frame += 1) {
          scene.fly(flight, FRAME, false);
          scene.tick(FRAME, false);
          leanedMost = Math.max(leanedMost, side * (middleX(scene, 'top') - flight.x));
          lowest = Math.min(lowest, halves(scene).bottom.min.y);
        }
        // The top half swings toward the push, and back upright.
        expect(leanedMost).toBeGreaterThan(0.1);
        expect(middleX(scene, 'top')).toBeCloseTo(flight.x, 2);
        expect(lowest).toBeGreaterThan(-1e-6);
        scene.dispose();
      },
    );

    it('stays upright for a sideways push under reduced motion', () => {
      const scene = sceneOn(358, 300);
      const flight = flightAt({ x: 10, height: 6 });
      scene.fly(flight, FRAME, true);

      scene.puff('left', true);

      expect(scene.tick(FRAME, true)).toBe(false);
      expect(middleX(scene, 'top')).toBeCloseTo(flight.x, 6);
      scene.dispose();
    });

    it('makes the flame half as long again for Slower and a little over half as long for Faster', () => {
      // Under reduced motion it changes at once, with no flicker.
      const scene = sceneOn(358, 300);
      const flight = flightAt({});
      scene.fly(flight, FRAME, true);
      const steady = flameLength(scene);

      scene.puff('up', true);
      const swollen = flameLength(scene);
      settle(scene, true);
      const back = flameLength(scene);
      scene.puff('down', true);
      const shrunk = flameLength(scene);

      expect(swollen / steady).toBeCloseTo(1.5, 5);
      expect(back).toBeCloseTo(steady, 5);
      expect(shrunk / steady).toBeCloseTo(0.55, 5);
      scene.dispose();
    });
  });

  describe('what still moves', () => {
    it('says nothing moves while the lander only flies', () => {
      const scene = sceneOn(358, 300);
      scene.fly(startFlight('easy'), FRAME, false);

      expect(scene.tick(FRAME, false)).toBe(false);
      scene.dispose();
    });

    it.each<[string, Thrust]>([
      ['a sideways push', 'right'],
      ['an engine push', 'up'],
    ])('says something moves after %s until it has eased back, within a second', (_, thrust) => {
      const scene = sceneOn(358, 300);
      scene.fly(startFlight('easy'), FRAME, false);

      scene.puff(thrust, false);

      expect(scene.tick(FRAME, false)).toBe(true);
      expect(settle(scene, false)).toBeLessThan(1);
      expect(scene.tick(FRAME, false)).toBe(false);
      scene.dispose();
    });
  });

  describe('landing', () => {
    it.each([
      ['with motion, over a moment', false, 0.4],
      ['under reduced motion, at once', true, 0],
    ])(
      'stands the lander on the ground where it touched down, its flame going out %s',
      (_, still, seconds) => {
        const scene = sceneOn(358, 300);
        const touchdown = flightAt({ x: 10, height: 0, pushesX: 0, pushesDown: 0 });
        scene.fly(flightAt({ x: 10, height: 0.2, pushesX: 0, pushesDown: 2 }), FRAME, still);

        scene.land(touchdown, still);

        expect(settle(scene, still)).toBeCloseTo(seconds, 1);
        expect(glowsDrawn(scene)).toEqual([]);
        expect(halves(scene).bottom.min.y).toBeCloseTo(0, 6);
        expect(middleX(scene, 'bottom')).toBeCloseTo(10, 6);
        scene.dispose();
      },
    );
  });

  describe('out of fuel', () => {
    it.each([
      ['over the boulders on the left, and goes to the right', -10, 10, 1],
      ['near the right edge, and goes to the left to stay in view', 15, 6, -1],
    ])(
      'lifts the top half up into view from %s, and drops the bottom half onto the ground under it',
      (_, x, height, side) => {
        const scene = outOfFuelAt(x, height, false);
        const { bottom, top } = halves(scene);

        // Tipped, the bottom half rests on its lowest footpad, on the boulders there.
        expect(bottom.min.y).toBeCloseTo(groundUnder('easy', x), 2);
        expect(Math.sign(middleX(scene, 'top') - middleX(scene, 'bottom'))).toBe(side);
        expect(top.min.y).toBeGreaterThan(bottom.max.y);
        expect(inView(scene, top.min.x, top.max.y).top * 300).toBeGreaterThan(STRIP_PX);
        expect(inView(scene, top.max.x, top.max.y).top * 300).toBeGreaterThan(STRIP_PX);
        // It hovers there on its own engine.
        expect(glowsDrawn(scene).length).toBeGreaterThan(0);
        scene.dispose();
      },
    );

    // The end of a run out of fuel shows once the view says nothing moves.
    it.each([
      ['for about two and a half seconds', false, 2.5],
      ['not at all without motion', true, 0],
    ])('says the halves are still parting %s, and then that nothing moves', (_, still, seconds) => {
      const scene = sceneOn(358, 300);
      const flight = flightAt({ x: -10, height: 10 });
      scene.fly(flight, FRAME, still);

      scene.abort(flight, still);

      expect(settle(scene, still)).toBeCloseTo(seconds, 1);
      expect(scene.tick(FRAME, still)).toBe(false);
      scene.dispose();
    });

    it('ends on the same picture without motion', () => {
      const moving = outOfFuelAt(15, 6, false);
      const still = outOfFuelAt(15, 6, true);

      for (const half of ['bottom', 'top'] as const) {
        const a = halves(moving)[half];
        const b = halves(still)[half];
        expect(a.min.distanceTo(b.min)).toBeLessThan(1e-6);
        expect(a.max.distanceTo(b.max)).toBeLessThan(1e-6);
      }
      moving.dispose();
      still.dispose();
    });

    it('puts the two halves back together as one lander, its flame lit, for a new run', () => {
      const used = outOfFuelAt(-10, 10, false);
      const fresh = sceneOn(358, 300);

      used.reset();
      // Without motion, so neither flame flickers.
      used.fly(startFlight('easy'), 0, true);
      fresh.fly(startFlight('easy'), 0, true);

      for (const half of ['bottom', 'top'] as const) {
        const a = halves(used)[half];
        const b = halves(fresh)[half];
        expect(a.min.distanceTo(b.min)).toBeLessThan(1e-6);
        expect(a.max.distanceTo(b.max)).toBeLessThan(1e-6);
      }
      // The flame under the lander, and not the top half's own.
      expect(glowsDrawn(used)).toHaveLength(glowsDrawn(fresh).length);
      expect(flameLength(used)).toBeCloseTo(flameLength(fresh), 6);
      used.dispose();
      fresh.dispose();
    });
  });
});

/**
 * The "Dock two spacecraft" view, checked without drawing: the kit's view
 * is replaced at its edge by a plain three.js scene and camera the size of
 * a phone's or a computer's canvas (src/test/kit-fake.ts), and the Gemini,
 * the Agena and the docked pair are the kit's real models. What is guarded
 * is what the screen relies on and cannot see in a test: when the view says
 * something is still moving (the screen keeps its frames going until
 * nothing is), and what must hold in the picture: the Gemini's nose where
 * the flight puts it, the Agena's docking cone in view from anywhere in the
 * play area, a puff on the side opposite each push, and once the two join,
 * the pair seen whole from the side, the same picture without motion, and
 * the start picture again for a new run. The rules are tested in
 * game.test.ts, and the game in the sheet in docking.test.ts.
 *
 * Run: npx vitest run src/extras/docking/scene.test.ts
 */
import { Raycaster, Vector3, type Object3D, type Sprite } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { VehiclePart } from '../../scene/kit.ts';
import { drawnBox, drawnPart, layOutCanvas } from '../../test/kit-fake.ts';
import type { Level } from '../shared/levels.ts';
import { RULES, startFlight, type Flight, type Thrust } from './game.ts';
import { createDockingScene, type DockingParts, type DockingScene } from './scene.ts';

vi.mock('../../scene/kit.ts', async (importOriginal) => {
  const { withFakeView } = await import('../../test/kit-fake.ts');
  return withFakeView(await importOriginal<typeof import('../../scene/kit.ts')>());
});

/** The Gemini's parts as Gemini 8's vehicle file lists them, alone and docked with the Agena. */
const GEMINI: readonly VehiclePart[] = [
  'gemini-equipment-section',
  'gemini-retro-section',
  'gemini-reentry-module',
];
const PARTS: DockingParts = { gemini: GEMINI, agena: ['agena'], docked: [...GEMINI, 'agena'] };
const FRAME = 1 / 60;

/** Canvases the view is drawn on, CSS pixels. */
const CANVASES: [name: string, width: number, height: number][] = [
  ['a phone', 358, 300],
  ['a phone on its side', 520, 300],
  ['a computer', 850, 630],
];

function sceneOn(width: number, height: number): DockingScene {
  layOutCanvas(width, height);
  return createDockingScene(document.createElement('canvas'), PARTS);
}

/** A run on Easy as the rules start it, with the nose's place changed. */
const flightAt = (changes: Partial<Flight>): Flight => ({ ...startFlight('easy'), ...changes });

/** The Gemini as drawn: alone, or inside the docked pair. */
const theGemini = (scene: DockingScene) =>
  GEMINI.map((part) => drawnBox(drawnPart(scene.view.scene, part))).reduce((all, box) =>
    all.union(box),
  );

/** The Agena as drawn: alone, or inside the docked pair. */
const theAgena = (scene: DockingScene) => drawnBox(drawnPart(scene.view.scene, 'agena'));

/** Where a point is on the canvas, as fractions of its width and height from its top left corner; in view when both are from 0 to 1 and the point is in front of the camera. */
function onCanvas(scene: DockingScene, point: Vector3) {
  const { camera } = scene.view;
  camera.updateMatrixWorld();
  const ahead = point.clone().applyMatrix4(camera.matrixWorldInverse).z < 0;
  const projected = point.clone().project(camera);
  return { ahead, left: (projected.x + 1) / 2, top: (1 - projected.y) / 2 };
}

function expectInView(scene: DockingScene, point: Vector3): void {
  const { ahead, left, top } = onCanvas(scene, point);
  expect(ahead).toBe(true);
  expect(left).toBeGreaterThan(0);
  expect(left).toBeLessThan(1);
  expect(top).toBeGreaterThan(0);
  expect(top).toBeLessThan(1);
}

/** Drawn, with nothing it is in hidden. */
const isDrawn = (object: Object3D | null): boolean =>
  object === null || (object.visible && isDrawn(object.parent));

/** The name of the model part a drawn object belongs to ("agena", "gemini-reentry-module"). */
const partOf = (object: Object3D | null): string =>
  object === null ? '' : object.name || partOf(object.parent);

/** The part of a model the camera sees first, looking straight at a point. */
function firstSeen(scene: DockingScene, point: Vector3): string {
  const { camera } = scene.view;
  camera.updateMatrixWorld();
  scene.view.scene.updateMatrixWorld(true);
  const ray = new Raycaster(camera.position, point.clone().sub(camera.position).normalize());
  ray.camera = camera;
  const hit = ray
    .intersectObject(scene.view.scene, true)
    .find(({ object }) => isDrawn(object) && !(object as Sprite).isSprite);
  return partOf(hit?.object ?? null);
}

/** The glows drawn: the aqua beacon behind the Agena, and a thruster's puff while it lasts. */
function glowsDrawn(scene: DockingScene): Sprite[] {
  const glows: Sprite[] = [];
  scene.view.scene.traverseVisible((child) => {
    if ((child as Sprite).isSprite) glows.push(child as Sprite);
  });
  return glows;
}

/** Tick until nothing moves (at most a minute of frames); how long that took, in seconds. */
function settle(scene: DockingScene, still: boolean): number {
  let frames = 0;
  while (frames < 3600 && scene.tick(FRAME, still)) frames += 1;
  return frames * FRAME;
}

/** The nose slid into the cone, as the screen leaves it when the latches catch, and the two joined. */
function docked(scene: DockingScene, still: boolean): void {
  scene.fly(flightAt({ x: 0, y: 0, gap: -RULES.latchDepth }), 0, true);
  scene.join(still);
}

describe('the docking view', () => {
  describe('the camera', () => {
    it.each(CANVASES)(
      "keeps the Agena's docking cone in view on %s from every corner of the play area",
      (_, width, height) => {
        const scene = sceneOn(width, height);
        const corners: [number, number, number][] = [
          [-RULES.maxSide, -RULES.maxSide, RULES.maxGap],
          [RULES.maxSide, -RULES.maxSide, RULES.maxGap],
          [-RULES.maxSide, RULES.maxSide, RULES.maxGap],
          [RULES.maxSide, RULES.maxSide, RULES.maxGap],
          [-RULES.maxSide, -RULES.maxSide, 0.5],
          [RULES.maxSide, RULES.maxSide, 0.5],
        ];

        for (const [x, y, gap] of corners) {
          scene.fly(flightAt({ x, y, gap }), 0, true);

          expectInView(scene, new Vector3(0, 0, 0));
        }
        scene.dispose();
      },
    );

    it.each<Level>(['easy', 'hard'])(
      'looks past the Gemini at the Agena from where a run on %s starts',
      (level) => {
        const scene = sceneOn(358, 300);

        scene.fly(startFlight(level), 0, true);

        const agena = theAgena(scene).getCenter(new Vector3());
        expect(firstSeen(scene, agena)).toBe('agena');
        expectInView(scene, agena);
        expectInView(scene, theGemini(scene).getCenter(new Vector3()));
        scene.dispose();
      },
    );

    it('sways a little as time passes, and holds still under reduced motion', () => {
      const moving = sceneOn(358, 300);
      const still = sceneOn(358, 300);
      const flight = startFlight('easy');
      moving.fly(flight, 1, false);
      still.fly(flight, 1, true);
      const movingFrom = moving.view.camera.position.clone();
      const stillFrom = still.view.camera.position.clone();

      moving.fly(flight, 2, false);
      still.fly(flight, 2, true);

      const swayed = moving.view.camera.position.distanceTo(movingFrom);
      expect(swayed).toBeGreaterThan(0.01);
      expect(swayed).toBeLessThan(0.3);
      expect(still.view.camera.position.distanceTo(stillFrom)).toBe(0);
      moving.dispose();
      still.dispose();
    });
  });

  describe('flying', () => {
    it("puts the Gemini's nose where the flight is, and meets the cone's mouth at a gap of nothing", () => {
      const scene = sceneOn(358, 300);

      for (const place of [
        { x: -1.2, y: 0.5, gap: 9 },
        { x: 0.4, y: -0.3, gap: 2.5 },
        { x: 0, y: 0, gap: 0 },
      ]) {
        scene.fly(flightAt(place), 0, true);
        const gemini = theGemini(scene);
        const middle = gemini.getCenter(new Vector3());

        // The nose points at the Agena, along -z.
        expect(gemini.min.z).toBeCloseTo(place.gap, 3);
        expect(middle.x).toBeCloseTo(place.x, 3);
        expect(middle.y).toBeCloseTo(place.y, 3);
      }
      expect(theAgena(scene).max.z).toBeCloseTo(0, 3);
      scene.dispose();
    });
  });

  describe('a push', () => {
    it.each<[Thrust, 'x' | 'y' | 'z', number]>([
      ['left', 'x', 1],
      ['right', 'x', -1],
      ['up', 'y', -1],
      ['down', 'y', 1],
      // Behind the aft end, and ahead of the nose.
      ['forward', 'z', 1],
      ['back', 'z', -1],
    ])('lights a puff on the side opposite a push %s', (thrust, axis, side) => {
      const scene = sceneOn(358, 300);
      scene.fly(startFlight('easy'), 0, true);
      const before = glowsDrawn(scene);
      const gemini = theGemini(scene);

      scene.puff(thrust, false);

      // One new glow, on that side of the Gemini's middle.
      const middle = gemini.getCenter(new Vector3());
      const puffs = glowsDrawn(scene).filter((glow) => !before.includes(glow));
      expect(puffs.map((puff) => Math.sign(puff.position[axis] - middle[axis]))).toEqual([side]);
      scene.dispose();
    });

    it.each([
      ['fading', false],
      ['under reduced motion, without fading', true],
    ])('lets the puff go after about a third of a second, %s', (_, still) => {
      const scene = sceneOn(358, 300);
      scene.fly(startFlight('easy'), 0, still);
      const before = glowsDrawn(scene).length;

      scene.puff('left', still);

      expect(scene.tick(FRAME, still)).toBe(true);
      expect(settle(scene, still)).toBeCloseTo(0.35, 1);
      expect(glowsDrawn(scene)).toHaveLength(before);
      scene.dispose();
    });
  });

  describe('docking', () => {
    it('joins the two into one docked pair, with the Agena where it was and the Gemini where it latched', () => {
      const scene = sceneOn(358, 300);
      scene.fly(flightAt({ x: 0, y: 0, gap: -RULES.latchDepth }), 0, true);
      const agena = theAgena(scene);
      const gemini = theGemini(scene);

      scene.join(false);

      // drawnPart fails if the lone craft were still drawn beside the pair.
      const pairAgena = theAgena(scene);
      const pairGemini = theGemini(scene);
      expect(pairAgena.min.distanceTo(agena.min)).toBeLessThan(1e-6);
      expect(pairAgena.max.distanceTo(agena.max)).toBeLessThan(1e-6);
      // The kit's docked model sits the nose 4 cm deeper in the cone than the rules' latchDepth.
      expect(pairGemini.min.distanceTo(gemini.min)).toBeLessThan(0.05);
      expect(pairGemini.max.distanceTo(gemini.max)).toBeLessThan(0.05);
      // No puff and no beacon over the pair.
      expect(glowsDrawn(scene)).toEqual([]);
      scene.dispose();
    });

    it.each(CANVASES)(
      'takes the camera out to the side over a moment to show the whole pair on %s',
      (_, width, height) => {
        const scene = sceneOn(width, height);
        docked(scene, false);

        expect(scene.tick(FRAME, false)).toBe(true);
        expect(settle(scene, false)).toBeCloseTo(1.8, 1);

        const pair = theAgena(scene).union(theGemini(scene));
        // Its two ends on its axis, and its middle.
        expectInView(scene, new Vector3(0, 0, pair.min.z));
        expectInView(scene, new Vector3(0, 0, pair.max.z));
        expectInView(scene, pair.getCenter(new Vector3()));
        // From the side: the pair's length runs across the picture.
        const across = Math.abs(
          onCanvas(scene, new Vector3(0, 0, pair.min.z)).left -
            onCanvas(scene, new Vector3(0, 0, pair.max.z)).left,
        );
        expect(across).toBeGreaterThan(0.5);
        scene.dispose();
      },
    );

    it('ends on the same picture without motion, at once', () => {
      const moving = sceneOn(358, 300);
      const still = sceneOn(358, 300);
      docked(moving, false);
      docked(still, true);

      settle(moving, false);

      expect(still.tick(FRAME, true)).toBe(false);
      expect(still.view.camera.position.distanceTo(moving.view.camera.position)).toBeLessThan(1e-6);
      const middle = theAgena(still).union(theGemini(still)).getCenter(new Vector3());
      const a = onCanvas(moving, middle);
      const b = onCanvas(still, middle);
      expect(a.left).toBeCloseTo(b.left, 6);
      expect(a.top).toBeCloseTo(b.top, 6);
      moving.dispose();
      still.dispose();
    });

    it('parts the two again for a new run, with the start picture back', () => {
      const used = sceneOn(358, 300);
      const fresh = sceneOn(358, 300);
      docked(used, false);
      settle(used, false);

      used.separate();
      used.fly(startFlight('easy'), 0, true);
      fresh.fly(startFlight('easy'), 0, true);

      for (const measure of [theAgena, theGemini]) {
        expect(measure(used).min.distanceTo(measure(fresh).min)).toBeLessThan(1e-6);
        expect(measure(used).max.distanceTo(measure(fresh).max)).toBeLessThan(1e-6);
      }
      expect(used.view.camera.position.distanceTo(fresh.view.camera.position)).toBeLessThan(1e-6);
      const agena = theAgena(fresh).getCenter(new Vector3());
      expect(onCanvas(used, agena).left).toBeCloseTo(onCanvas(fresh, agena).left, 6);
      expect(onCanvas(used, agena).top).toBeCloseTo(onCanvas(fresh, agena).top, 6);
      // The aqua beacon is back behind the Agena.
      expect(glowsDrawn(used)).toHaveLength(glowsDrawn(fresh).length);
      used.dispose();
      fresh.dispose();
    });
  });
});

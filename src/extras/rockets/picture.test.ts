/**
 * The picture in "Three rockets": the rockets standing side by side, with a
 * person for scale, where a tap on a rocket chooses it. jsdom cannot draw,
 * so the kit's 3D view (createMiniView in src/scene/kit.ts) is replaced at
 * its edge by a plain three.js scene and camera on a phone-sized canvas,
 * which draws on the next frame, as the kit's view does. The rockets in it
 * are the kit's real models, and a test taps where one of them is on the
 * canvas, found by its height in meters as its card gives it. The real
 * extra runs in the real sheet. How the picture looks is the browser tests'
 * business; the cards, and the extra without a 3D view, are tested in
 * rockets.test.ts.
 */
import {
  Box3,
  Vector3,
  type Mesh,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import { mountMission, screen, within, type Frames, type User } from '../../test/test-utils.ts';
import { loadExtra } from '../index.ts';

/** The canvas the stand-in view draws on, CSS pixels: a phone's. */
const canvasSize = vi.hoisted(() => ({ width: 358, height: 440 }));

/** The stand-in view the extra made, once it has made one. */
const made = vi.hoisted(() => ({
  view: null as { scene: Scene; camera: PerspectiveCamera } | null,
}));

vi.mock('../../scene/kit.ts', async (importOriginal) => {
  const kit = await importOriginal<typeof import('../../scene/kit.ts')>();
  const three = await import('three');
  return {
    ...kit,
    createMiniView(canvas: HTMLCanvasElement) {
      const { width, height } = canvasSize;
      // jsdom lays nothing out: the canvas gets the size a phone's screen would give it.
      Object.defineProperty(canvas, 'clientWidth', { configurable: true, value: width });
      Object.defineProperty(canvas, 'clientHeight', { configurable: true, value: height });
      const aspect = width / height;
      // The kit widens the field on a tall canvas so at least 36 degrees show across, up to 66 degrees.
      const across = three.MathUtils.degToRad(36);
      const vertical = three.MathUtils.radToDeg(2 * Math.atan(Math.tan(across / 2) / aspect));
      const camera = new three.PerspectiveCamera(
        three.MathUtils.clamp(vertical, 40, 66),
        aspect,
        0.01,
        2000,
      );
      const scene = new three.Scene();
      const controls = {
        target: new three.Vector3(),
        minDistance: 0,
        maxDistance: Infinity,
        minPolarAngle: 0,
        maxPolarAngle: Math.PI,
        minAzimuthAngle: -Infinity,
        maxAzimuthAngle: Infinity,
        update: () => false,
      };
      // Nothing is drawn; once the frame comes, the scene hears it was, as it does from the renderer.
      const renderer = {} as WebGLRenderer;
      let frame: number | null = null;
      const draw = (): void => {
        frame = null;
        scene.updateMatrixWorld();
        camera.updateMatrixWorld();
        scene.onAfterRender(
          renderer,
          scene,
          camera,
          new three.BufferGeometry(),
          new three.MeshBasicMaterial(),
          new three.Group(),
        );
      };
      const requestRender = (): void => {
        frame ??= requestAnimationFrame(draw);
      };
      made.view = { scene, camera };
      return {
        renderer,
        scene,
        camera,
        controls,
        reducedMotion: false,
        setControls() {},
        setSunDirection() {},
        frame(
          center: InstanceType<typeof three.Vector3>,
          radius: number,
          direction: InstanceType<typeof three.Vector3>,
        ) {
          camera.position.copy(center).addScaledVector(direction, radius * 3);
          camera.lookAt(center);
          controls.target.copy(center);
          requestRender();
        },
        requestRender,
        addFrameCallback: () => () => {},
        dispose() {
          if (frame !== null) cancelAnimationFrame(frame);
        },
      };
    },
  };
});

/** The sheet, open on "Three rockets". */
const theSheet = (): HTMLElement => screen.getByRole('dialog', { name: 'Three rockets' });

/** The picture: a canvas, described for screen readers. */
const thePicture = (): HTMLElement =>
  within(theSheet()).getByRole('img', { name: /^Three rockets side by side/ });

/** Whether each rocket's button is pressed, in the order they stand. */
const pressed = (): (string | null)[] =>
  ['Titan II', 'Saturn IB', 'Saturn V'].map((rocket) =>
    within(theSheet()).getByRole('button', { name: rocket }).getAttribute('aria-pressed'),
  );

/** A place on the picture, CSS pixels from its top left corner. */
interface Spot {
  offsetX: number;
  offsetY: number;
}

/** Where a point in the 3D view is drawn on the canvas. */
function spotOf(point: Vector3): Spot {
  const view = made.view;
  if (!view) throw new Error('The extra made no 3D view');
  const at = point.clone().project(view.camera);
  return {
    offsetX: ((at.x + 1) / 2) * canvasSize.width,
    offsetY: ((1 - at.y) / 2) * canvasSize.height,
  };
}

/** The box around the meshes drawn in `object`, in the view (hidden ones left out). */
function drawnBox(object: Object3D): Box3 {
  const box = new Box3();
  const piece = new Box3();
  object.updateMatrixWorld(true);
  object.traverseVisible((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    if (mesh.geometry.boundingBox)
      box.union(piece.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld));
  });
  return box;
}

/** The box around the model drawn in the picture that stands this many meters tall. */
function standing(meters: number): Box3 {
  const boxes = (made.view?.scene.children ?? []).map((child) => drawnBox(child));
  const box = boxes.find((one) => Math.abs(one.max.y - one.min.y - meters) < 0.05);
  if (!box) throw new Error(`Nothing in the picture stands ${meters} meters tall`);
  return box;
}

/** The middle of a model on the canvas. */
const middleOf = (box: Box3): Spot => spotOf(box.getCenter(new Vector3()));

/** A spot just above the top of a model, where its name is. */
function justAbove(box: Box3): Spot {
  const top = spotOf(new Vector3((box.min.x + box.max.x) / 2, box.max.y, 0));
  return { offsetX: top.offsetX, offsetY: top.offsetY - 30 };
}

/**
 * Open the rockets over Gemini 8 by its address, so the Titan II is chosen
 * first, and draw the picture once they stand.
 */
async function openOverGemini8(): Promise<{ user: User; frames: Frames }> {
  const { user, frames } = await mountMission('gemini-8', {
    start: 'explore',
    extra: 'rockets',
    loadExtra,
  });
  await within(theSheet()).findByRole('region', { name: 'Titan II' });
  frames.frame();
  return { user, frames };
}

/** Press on the picture at `from`, move to `to`, and let go there. */
async function press(user: User, from: Spot, to: Spot = from): Promise<void> {
  await user.pointer([
    { keys: '[MouseLeft>]', target: thePicture(), coords: from },
    { target: thePicture(), coords: to },
    { keys: '[/MouseLeft]', target: thePicture(), coords: to },
  ]);
}

describe('the picture of three rockets', () => {
  it('describes the three rockets and their heights for screen readers, and asks for a tap', async () => {
    await openOverGemini8();

    expect(
      within(theSheet()).getByRole('img', {
        name: 'Three rockets side by side at their true heights: Titan II, 109 feet; Saturn IB, 223.488 feet; Saturn V, 363.013 feet; and a person, for scale.',
      }),
    ).toBeVisible();
    expect(
      within(theSheet()).getByText(
        'These three rockets launched the crews on this site. They stand side by side at their true heights. The small figure at the far left is a person, for scale. Tap a rocket to learn about it.',
      ),
    ).toBeVisible();
    expect(within(theSheet()).queryByText(/cannot draw 3D pictures/)).not.toBeInTheDocument();
  });

  describe('tapping', () => {
    it('chooses the rocket tapped', async () => {
      const { user } = await openOverGemini8();

      await press(user, middleOf(standing(68.1)));

      expect(pressed()).toEqual(['false', 'true', 'false']);
      expect(within(theSheet()).getByRole('region', { name: 'Saturn IB' })).toBeVisible();
    });

    it('chooses a rocket tapped just above its top, where its name is', async () => {
      const { user } = await openOverGemini8();

      await press(user, justAbove(standing(110.6)));

      expect(pressed()).toEqual(['false', 'false', 'true']);
      expect(within(theSheet()).getByRole('region', { name: 'Saturn V' })).toBeVisible();
    });

    it('chooses nothing when the tap lands between two rockets', async () => {
      const { user } = await openOverGemini8();
      const titanII = standing(33.2);
      const saturnIB = standing(68.1);
      const between = spotOf(new Vector3((titanII.max.x + saturnIB.min.x) / 2, titanII.max.y, 0));

      await press(user, between);

      expect(pressed()).toEqual(['true', 'false', 'false']);
      expect(within(theSheet()).getByRole('region', { name: 'Titan II' })).toBeVisible();
    });

    it('chooses nothing when the picture is dragged to turn it', async () => {
      const { user } = await openOverGemini8();
      const from = middleOf(standing(68.1));

      await press(user, from, { offsetX: from.offsetX + 20, offsetY: from.offsetY });

      expect(pressed()).toEqual(['true', 'false', 'false']);
    });

    it('chooses nothing when a rocket is held down rather than tapped', async () => {
      const { user, frames } = await openOverGemini8();
      const on = middleOf(standing(68.1));

      await user.pointer({ keys: '[MouseLeft>]', target: thePicture(), coords: on });
      frames.advance(1);
      await user.pointer({ keys: '[/MouseLeft]', target: thePicture(), coords: on });

      expect(pressed()).toEqual(['true', 'false', 'false']);
    });
  });
});

/**
 * The scene kit's view without WebGL, for the tests of a game's own 3D view
 * (src/extras/<id>/scene.test.ts). jsdom cannot draw, so the kit's
 * createMiniView would throw; this stands in for it at the kit's edge with a
 * plain three.js scene and camera on a canvas of the size the test lays
 * out. It keeps the kit's promises about the camera: the field of view
 * widens on a tall canvas by the kit's own rule, a change of the canvas's
 * size reaches the camera as the kit's resize does, and frame() puts the
 * camera where the kit's own frame() does. Everything else from the kit
 * (the spacecraft, the glows) is the real thing.
 *
 *   vi.mock('../../scene/kit.ts', async (importOriginal) => {
 *     const { withFakeView } = await import('../../test/kit-fake.ts');
 *     return withFakeView(await importOriginal<typeof import('../../scene/kit.ts')>());
 *   });
 *
 * Lay out the canvas before the view is made (`layOutCanvas(358, 440)`).
 * Nothing is drawn, so asking for a picture and adding a frame callback do
 * nothing: a test moves time on with the game's own `tick`.
 */
import {
  Box3,
  MathUtils,
  PerspectiveCamera,
  Scene,
  Vector2,
  Vector3,
  type Mesh,
  type Object3D,
} from 'three';
import { CAMERA_FOV, PORTRAIT_MAX_FOV, PORTRAIT_MIN_HORIZONTAL_FOV } from '../scene/config.ts';
import { fitDistance } from '../scene/framing.ts';
import type { MiniView, MiniViewOptions } from '../scene/kit.ts';

/** A canvas's size on the page, CSS pixels. */
interface CanvasSize {
  width: number;
  height: number;
}

/** The size the next view's canvas is laid out at: a phone's, until a test lays out another. */
let laidOut: CanvasSize = { width: 358, height: 440 };

/** Each view made here, and how to change its canvas's size. */
const resizers = new WeakMap<object, (size: CanvasSize) => void>();

/** Lay out the canvas of the next view to be made at this size, CSS pixels. */
export function layOutCanvas(width: number, height: number): void {
  laidOut = { width, height };
}

/** The canvas of a view made here changes size; the camera follows at once, as the kit's resize makes it. */
export function resizeCanvas(view: MiniView, width: number, height: number): void {
  const resize = resizers.get(view);
  if (!resize) throw new Error('This view was not made by the kit stand-in.');
  resize({ width, height });
}

/** The kit's rule for the camera on a canvas: its shape, and on a tall one a field wide enough to show PORTRAIT_MIN_HORIZONTAL_FOV across. */
function fitCamera(
  camera: PerspectiveCamera,
  baseFov: number,
  { width, height }: CanvasSize,
): void {
  camera.aspect = width / height;
  const across = MathUtils.degToRad(PORTRAIT_MIN_HORIZONTAL_FOV);
  const vertical = MathUtils.radToDeg(2 * Math.atan(Math.tan(across / 2) / camera.aspect));
  camera.fov = MathUtils.clamp(vertical, baseFov, Math.max(baseFov, PORTRAIT_MAX_FOV));
  camera.updateProjectionMatrix();
}

/** The stand-in for the kit's createMiniView: the parts of a view a game's scene uses, with nothing drawn. */
function fakeMiniView(_canvas: HTMLCanvasElement, options: MiniViewOptions = {}) {
  const baseFov = options.fov ?? CAMERA_FOV;
  const size: CanvasSize = { ...laidOut };
  const camera = new PerspectiveCamera(baseFov, 1, options.near ?? 0.01, options.far ?? 2000);
  camera.position.set(0, 0, 10);
  fitCamera(camera, baseFov, size);
  const controls = { target: new Vector3(), minDistance: 0, maxDistance: Infinity };
  const view = {
    renderer: {
      getSize: (out: Vector2): Vector2 => out.set(size.width, size.height),
    },
    scene: new Scene(),
    camera,
    controls,
    reducedMotion: false,
    setControls() {},
    setSunDirection() {},
    // As the kit's own frame() does: the sphere fitted with the same margin, seen from `direction`.
    frame(center: Vector3, radius: number, direction = new Vector3(0.35, 0.25, 1).normalize()) {
      const up = new Vector3(0, 1, 0);
      const distance = fitDistance(
        camera,
        center,
        direction,
        [{ center, radius }],
        1.08,
        { width: 1, height: 1 },
        up,
      );
      camera.position.copy(center).addScaledVector(direction, Math.max(distance, radius * 1.2));
      camera.up.copy(up);
      camera.lookAt(center);
      controls.target.copy(center);
      controls.minDistance = radius * 1.05;
      controls.maxDistance = Math.max(distance * 4, radius * 4);
      camera.near = Math.max(1e-4, distance * 0.002);
      camera.updateProjectionMatrix();
    },
    requestRender() {},
    addFrameCallback: () => () => {},
    dispose() {},
  };
  resizers.set(view, (next) => {
    size.width = next.width;
    size.height = next.height;
    fitCamera(camera, baseFov, size);
  });
  return view;
}

/** The kit with its view replaced by the stand-in, for vi.mock (see the top of this file). */
export function withFakeView<Kit extends object>(kit: Kit) {
  return { ...kit, createMiniView: fakeMiniView };
}

/**
 * The one part named `name` that is drawn in `root` (a kit model names each
 * of its parts, as "lm-ascent-stage"): one inside something hidden is not
 * drawn. It fails the test when none is drawn, or more than one.
 */
export function drawnPart(root: Object3D, name: string): Object3D {
  const found: Object3D[] = [];
  root.traverseVisible((child) => {
    if (child.name === name) found.push(child);
  });
  const [part, ...others] = found;
  if (!part) throw new Error(`Nothing named "${name}" is drawn.`);
  if (others.length > 0) throw new Error(`${found.length} parts named "${name}" are drawn.`);
  return part;
}

/** The box around the meshes drawn in `object`, in the world (hidden ones left out). */
export function drawnBox(object: Object3D): Box3 {
  const box = new Box3();
  const piece = new Box3();
  // Its parents too: nothing has drawn a frame, so nothing else brings their places up to date.
  object.updateWorldMatrix(true, true);
  object.traverseVisible((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    if (mesh.geometry.boundingBox)
      box.union(piece.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld));
  });
  return box;
}

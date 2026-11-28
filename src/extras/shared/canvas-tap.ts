/**
 * A tap on an explore page's canvas, told apart from the drag that turns
 * its 3D view: the pointer comes up near where it went down, and soon.
 */

/** A tap moves at most this far between down and up, CSS pixels. */
const TAP_DISTANCE = 8;
/** A tap lasts at most this long, milliseconds. */
const TAP_TIME = 600;

/**
 * Call `onTap` with where a tap (not a drag or a long hold) came up on the
 * canvas, in CSS pixels from its top left corner, until `signal` aborts.
 */
export function onCanvasTap(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  onTap: (x: number, y: number) => void,
): void {
  let down: { x: number; y: number; time: number } | null = null;
  canvas.addEventListener(
    'pointerdown',
    (e) => (down = { x: e.offsetX, y: e.offsetY, time: performance.now() }),
    { signal },
  );
  canvas.addEventListener(
    'pointerup',
    (e) => {
      const start = down;
      down = null;
      if (
        !start ||
        Math.hypot(e.offsetX - start.x, e.offsetY - start.y) > TAP_DISTANCE ||
        performance.now() - start.time > TAP_TIME
      )
        return;
      onTap(e.offsetX, e.offsetY);
    },
    { signal },
  );
  canvas.addEventListener('pointercancel', () => (down = null), { signal });
}

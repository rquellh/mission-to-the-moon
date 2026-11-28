/**
 * Where each ring's label goes in "Six landings on the Moon": beside its
 * ring, in the first of eight places around it that overlaps no ring and no
 * label already placed.
 */

/** A rectangle on the canvas, CSS pixels from its top left corner. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Whether two boxes overlap. */
const overlaps = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * The box for a label of this size beside the ring at `at`: the first place
 * around the ring that overlaps none of the boxes already taken, or else the
 * first place, to the ring's right.
 */
export function labelSpot(
  taken: readonly Box[],
  at: { x: number; y: number },
  size: { width: number; height: number },
): Box {
  const { x, y } = at;
  const { width: w, height: h } = size;
  const gap = 9;
  const tries: [number, number][] = [
    [x + gap, y - h / 2],
    [x - gap - w, y - h / 2],
    [x - w / 2, y - gap - h],
    [x - w / 2, y + gap],
    [x + gap * 0.7, y - gap * 0.7 - h],
    [x - gap * 0.7 - w, y - gap * 0.7 - h],
    [x + gap * 0.7, y + gap * 0.7],
    [x - gap * 0.7 - w, y + gap * 0.7],
  ];
  const boxOf = ([left, top]: [number, number]): Box => ({
    left,
    top,
    right: left + w,
    bottom: top + h,
  });
  const spot = tries.find((t) => !taken.some((box) => overlaps(box, boxOf(t)))) ??
    tries[0] ?? [x, y];
  return boxOf(spot);
}

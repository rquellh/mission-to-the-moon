/**
 * Shapes and motion the games' 3D pictures share: the dashes of a guide line
 * and the flicker of a flame.
 */
import { BufferGeometry, Float32BufferAttribute } from 'three';

/** A flame's flicker at a moment: its length, as a share of its steady length, wavering a little. */
export function flickerAt(seconds: number): number {
  return 1 + 0.07 * Math.sin(seconds * 31) + 0.04 * Math.sin(seconds * 19 + 1.3);
}

/** Dashes along +X in the XY plane, each `length` long and 1 tall (scale Y for the width), one every `period` from `from`. */
export function dashShape(count: number, length: number, period: number, from = 0): BufferGeometry {
  const positions: number[] = [];
  const index: number[] = [];
  for (let k = 0; k < count; k += 1) {
    const x0 = from + k * period;
    const x1 = x0 + length;
    const a = k * 4;
    positions.push(x0, -0.5, 0, x1, -0.5, 0, x1, 0.5, 0, x0, 0.5, 0);
    index.push(a, a + 1, a + 2, a, a + 2, a + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

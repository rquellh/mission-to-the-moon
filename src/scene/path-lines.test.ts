/**
 * A ship's line is drawn in parts, one after another along the path, and a
 * part the fade leaves with nothing to show is not drawn (see segmentsDrawn
 * in path-fade.ts). The line here is an Earth-orbit flight of 40 laps, a
 * sixteenth of a lap from one sample to the next (641 samples, 640
 * segments, 10 parts), faded up close as in path-fade.test.ts: laps half a
 * lap ahead and three quarters of a lap behind are gone.
 */
import type {
  InstancedBufferGeometry,
  InterleavedBufferAttribute,
  Mesh,
  ShaderMaterial,
} from 'three';
import { describe, expect, it } from 'vitest';
import { WHOLE_EDGE_REVOLUTIONS } from './path-fade.ts';
import { createPathLine, PART_SEGMENTS, type PathFade } from './path-lines.ts';

const SAMPLES = 641;
const SECONDS_APART = 10;

/** A path round and round a circle, its readable and true places apart, so a part reading the wrong array would show. */
function orbitFlight() {
  const times = Float64Array.from({ length: SAMPLES }, (_, i) => i * SECONDS_APART);
  const truePositions = new Float32Array(3 * SAMPLES);
  const readablePositions = new Float32Array(3 * SAMPLES);
  for (let i = 0; i < SAMPLES; i += 1) {
    const angle = (i / 16) * Math.PI * 2;
    truePositions.set([Math.cos(angle), 0, -Math.sin(angle)], 3 * i);
    readablePositions.set([2 * Math.cos(angle), 0, -2 * Math.sin(angle)], 3 * i);
  }
  return { times, truePositions, readablePositions };
}

const FADE: PathFade = {
  future: [0.25, 0.5],
  past: [0.25, 0.75, 0],
  gone: [0.5, 1],
  whole: { future: [0.4, 1], laps: 10 },
  revolutions: Float64Array.from({ length: SAMPLES }, (_, i) => i / 16),
  runs: [[0, SAMPLES - 1]],
};

function lineOf(hidden: Array<readonly [number, number]> = [], fade: PathFade | null = FADE) {
  const polyline = orbitFlight();
  const line = createPathLine(polyline, 0xf4b942, 1, hidden, fade);
  const parts = line.mesh.children as Mesh[];
  /** Which parts are drawn, by number along the path. */
  const drawn = () => parts.flatMap((part, k) => (part.visible ? [k] : []));
  return { polyline, line, parts, drawn };
}

/** The first value a part's attribute reads, for its first segment. */
function firstOf(part: Mesh, name: string): number {
  return (part.geometry.getAttribute(name) as InterleavedBufferAttribute).getX(0);
}

describe('a line drawn in parts', () => {
  it('draws every segment once, in order, each part reading its own samples', () => {
    const { polyline, parts } = lineOf();

    expect(parts).toHaveLength(Math.ceil((SAMPLES - 1) / PART_SEGMENTS));
    parts.forEach((part, k) => {
      const first = k * PART_SEGMENTS;
      expect(firstOf(part, 'sampleStart')).toBe(first);
      expect(firstOf(part, 'instanceStart')).toBe(polyline.readablePositions[3 * first]);
      expect(firstOf(part, 'instanceEnd')).toBe(polyline.readablePositions[3 * first + 3]);
      expect(firstOf(part, 'trueStart')).toBe(polyline.truePositions[3 * first]);
      expect(firstOf(part, 'trueEnd')).toBe(polyline.truePositions[3 * first + 3]);
      expect(firstOf(part, 'revStart')).toBe(first / 16);
      expect(firstOf(part, 'revEnd')).toBe((first + 1) / 16);
    });
    const segments = parts.reduce(
      (sum, part) => sum + (part.geometry as InstancedBufferGeometry).instanceCount,
      0,
    );
    expect(segments).toBe(SAMPLES - 1);
  });

  it('draws its parts in order along the path, each at the order set on the line', () => {
    const { line, parts } = lineOf();

    line.setRenderOrder(3);

    expect(parts.map((part) => part.renderOrder)).toEqual(parts.map(() => 3));
    // The renderer breaks a tie in order by the order the parts were made in.
    const ids = parts.map((part) => part.id);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
  });

  it('draws only the parts holding the lap through the craft', () => {
    const { line, drawn } = lineOf();

    // 20 laps along, at sample 320: segments 308 to 327 show, in parts 4 and 5.
    line.setTime(320 * SECONDS_APART);

    expect(drawn()).toEqual([4, 5]);
  });

  it('draws the first half lap with the clock before the path starts', () => {
    const { line, drawn } = lineOf();

    line.setTime(-60);

    expect(drawn()).toEqual([0]);
  });

  it('follows the place the line is lit up to, as a fast-forward stand-in sets it', () => {
    const { line, drawn } = lineOf();
    line.setTime(320 * SECONDS_APART);

    line.setIndex(100);

    expect(drawn()).toEqual([1]);
  });

  it('leaves the stay out while its fast-forward ring stands for it, and brings it back', () => {
    const { line, drawn } = lineOf();
    line.setTime(320 * SECONDS_APART);

    line.setLapShown(0);
    const underRing = drawn();
    line.setLapShown(1);

    expect(underRing).toEqual([]);
    expect(drawn()).toEqual([4, 5]);
  });

  it("draws the parts holding the journey view's laps: the first, and the last 10", () => {
    const { line, drawn } = lineOf();
    line.setTime(320 * SECONDS_APART);

    line.setWhole(1);
    const journey = drawn();
    line.setWhole(0);

    // The first lap is segments 0 to 15; from 9.97 laps back (segment 159) to a lap ahead (335).
    expect(journey).toEqual([0, 2, 3, 4, 5]);
    expect(drawn()).toEqual([4, 5]);
  });

  it("keeps the journey view's laps under the fast-forward ring", () => {
    const { line, drawn } = lineOf();
    line.setTime(320 * SECONDS_APART);
    line.setWhole(1);

    line.setLapShown(0);

    expect(drawn()).toEqual([0, 2, 3, 4, 5]);
  });

  it('hides the whole line once it fades out, and shows it again', () => {
    const { line } = lineOf();

    line.setOpacity(0);
    const faded = line.mesh.visible;
    line.setOpacity(1);

    expect(faded).toBe(false);
    expect(line.mesh.visible).toBe(true);
  });

  it('leaves out the parts wholly inside a stretch another ship draws', () => {
    // Docked from sample 70 to sample 270: parts 2 and 3 (segments 128 to 255) lie inside.
    const { drawn } = lineOf([[70 * SECONDS_APART, 270 * SECONDS_APART]], null);

    expect(drawn()).toEqual([0, 1, 4, 5, 6, 7, 8, 9]);
  });

  it('ends early where a hidden stretch runs to the end of the path', () => {
    const { parts } = lineOf([[300 * SECONDS_APART, SAMPLES * SECONDS_APART]], null);

    const segments = parts.reduce(
      (sum, part) => sum + (part.geometry as InstancedBufferGeometry).instanceCount,
      0,
    );
    expect(segments).toBe(300);
  });
});

/*
 * segmentsDrawn leaves out what the line's fragment shader is certain to
 * throw away, so it must change whenever that shader's fade does. This
 * fails when the shader reads a value it did not, or no longer fades as
 * segmentsDrawn reads it: teach segmentsDrawn the change (a new value may
 * show what it now leaves out), then bring this up to date.
 */
describe("the line's shader, as segmentsDrawn reads it", () => {
  const { parts } = lineOf();
  const material = (parts[0] as Mesh).material as ShaderMaterial;
  const shader = material.fragmentShader.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ');

  it('reads only the values segmentsDrawn follows, or knows only dim or place the line', () => {
    const followed = [
      'uOpacity',
      'uHidden',
      'uRevNow',
      'uRunBounds',
      'uFutureFade',
      'uPastFade',
      'uGoneFade',
      'uRunNow',
      'uLapShown',
      'uWhole',
      'uWholeFutureFade',
      'uWholeLaps',
    ];
    const dimOrPlace = [
      'diffuse',
      'linewidth',
      'resolution',
      'uMix',
      'uNow',
      'uFutureOpacity',
      'uLapAhead',
      'uLapAheadOpacity',
      'uWay',
      'uWayOpacity',
      'uReturn',
      'uReturnReadable',
      'uReturnTrue',
      'uReturnRadius',
      'uReturnFade',
    ];

    expect(Object.keys(material.uniforms).sort()).toEqual([...followed, ...dimOrPlace].sort());
  });

  it.each([
    'if (vSample > uHidden[i].x && vSample < uHidden[i].y) discard;',
    // Never more than 1, so it only dims.
    'float shown = vSample <= uNow ? 1.0 : uFutureOpacity;',
    'shown = mix(shown, uLapAheadOpacity, uLapAhead * (1.0 - uWhole) * taper);',
    'float alpha = uOpacity;',
    'float ahead = vRev - clamp(uRevNow, bounds.x, bounds.y);',
    'alpha *= mix(loops(ahead), wholeLoops(ahead, vRev - bounds.x), uWhole);',
    // Up close.
    'if (ahead > 0.0) return 1.0 - smoothstep(uFutureFade.x, uFutureFade.y, ahead);',
    'return mix(1.0, uPastFade.z, smoothstep(uPastFade.x, uPastFade.y, -ahead)) * (1.0 - smoothstep(uGoneFade.x, uGoneFade.y, -ahead));',
    // The journey view.
    'if (ahead > 0.0) return 1.0 - smoothstep(uWholeFutureFade.x, uWholeFutureFade.y, ahead);',
    'if (into < 1.0) return 1.0;',
    'return 1.0 - smoothstep(uWholeLaps, uWholeLaps + WHOLE_EDGE, -ahead);',
    // The stay the line is lit up to, under its ring.
    'if (abs(vRun - uRunNow) < 0.5) {',
    'alpha *= mix(uLapShown, 1.0, uWhole);',
    'alpha *= shown;',
    'if (alpha < 0.01) discard;',
  ])('still fades with %s', (statement) => {
    expect(shader).toContain(statement);
  });

  it('ends the journey view’s laps behind where segmentsDrawn takes them to end', () => {
    expect(Number(material.defines.WHOLE_EDGE)).toBe(WHOLE_EDGE_REVOLUTIONS);
  });
});

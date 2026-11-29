/**
 * A ship's line is drawn in parts, one after another along the path, and a
 * part the fade leaves with nothing to show is not drawn (see segmentsDrawn
 * in path-fade.ts). The line here is an Earth-orbit flight of 40 laps, a
 * sixteenth of a lap from one sample to the next (641 samples, 640
 * segments, 10 parts), faded up close as in path-fade.test.ts: laps half a
 * lap ahead and three quarters of a lap behind are gone.
 */
import {
  Vector3,
  type InstancedBufferGeometry,
  type InterleavedBufferAttribute,
  type Mesh,
  type ShaderMaterial,
} from 'three';
import { describe, expect, it } from 'vitest';
import { HIDDEN_ALPHA, WHOLE_EDGE_REVOLUTIONS } from './path-fade.ts';
import { legTurn, type OrbitLeg } from './path-legs.ts';
import {
  createPathLine,
  PART_SEGMENTS,
  type PathFade,
  type PathLeg,
  type PathLegs,
} from './path-lines.ts';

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

function lineOf(
  hidden: Array<readonly [number, number]> = [],
  fade: PathFade | null = FADE,
  turns: PathLegs | null = null,
) {
  const polyline = orbitFlight();
  const line = createPathLine(polyline, 0xf4b942, 1, hidden, fade, null, turns);
  const parts = line.mesh.children as Mesh[];
  /** Which parts are drawn, by number along the path. */
  const drawn = () => parts.flatMap((part, k) => (part.visible ? [k] : []));
  return { polyline, line, parts, drawn };
}

/** The first value a part's attribute reads, for its first segment. */
function firstOf(part: Mesh, name: string): number {
  return (part.geometry.getAttribute(name) as InterleavedBufferAttribute).getX(0);
}

/** A uniform's array, one value for each leg, or undefined when the material holds no such array. */
function legValues(material: ShaderMaterial, name: string): unknown[] | undefined {
  const value: unknown = material.uniforms[name]?.value;
  return Array.isArray(value) ? value : undefined;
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

    // The first lap is segments 0 to 15; from 10.03 laps back (segment 159) to a lap ahead (335).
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

  it("draws a stay's laps by its fade, and the legs to and from them whole", () => {
    // The stay is all of the path, its laps samples 100 to 540: the legs are parts 0 and 1, and 8 and 9.
    const { line, drawn } = lineOf([], { ...FADE, laps: [[100, 540]], holds: [[true, true]] });

    line.setTime(320 * SECONDS_APART);

    expect(drawn()).toEqual([0, 1, 4, 5, 8, 9]);
  });

  it("holds a stay's first lap whole for the way out, and its last for the way in", () => {
    const { line, parts } = lineOf([], { ...FADE, laps: [[100, 540]], holds: [[false, true]] });
    const material = (parts[0] as Mesh).material as ShaderMaterial;

    line.setTime(0);

    expect(material.uniforms.uRunHold?.value[0]).toMatchObject({ x: 0, y: 1 });
    expect(material.uniforms.uRunBounds?.value[0]).toMatchObject({ x: 100 / 16, y: 540 / 16 });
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
  const shader = material.fragmentShader.replaceAll(/\/\/[^\n]*/g, '').replaceAll(/\s+/g, ' ');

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
      'uRunHold',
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
      // The legs' turn near the Moon moves them, and fades nothing.
      'uLegTurn',
      'uLegAxis',
      'uLegReadable',
      'uLegTrue',
      // A leg's merge into the orbit only dims it.
      'uLegMerge',
    ];

    expect(Object.keys(material.uniforms).sort()).toEqual([...followed, ...dimOrPlace].sort());
  });

  it.each([
    'if (vSample > uHidden[i].x && vSample < uHidden[i].y) discard;',
    // Never more than 1, so it only dims.
    'float shown = vSample <= uNow ? 1.0 : uFutureOpacity;',
    'shown = mix(shown, uLapAheadOpacity, uLapAhead * (1.0 - uWhole) * taper);',
    'float alpha = uOpacity;',
    'vec2 hold = uRunHold[int(vRun + 0.5)];',
    'float now = clamp(uRevNow, bounds.x, bounds.y);',
    'float ahead = vRev - now;',
    // The first and last laps held whole reach farther (see lapsAndLegs in path-legs.ts).
    'float behind = uPastFade.z < HIDDEN_ALPHA ? min(uPastFade.y, uGoneFade.y) : uGoneFade.y;',
    'float held = ahead > 0.0 ? max(0.0, ahead - hold.x * max(0.0, bounds.x + 1.0 - now - uFutureFade.y)) : min(0.0, ahead + hold.y * max(0.0, now + 1.0 - bounds.y - behind));',
    'alpha *= mix(loops(held), wholeLoops(held, vRev - bounds.x, 1.0 - hold.y), uWhole);',
    // Up close.
    'if (ahead > 0.0) return 1.0 - smoothstep(uFutureFade.x, uFutureFade.y, ahead);',
    'return mix(1.0, uPastFade.z, smoothstep(uPastFade.x, uPastFade.y, -ahead)) * (1.0 - smoothstep(uGoneFade.x, uGoneFade.y, -ahead));',
    // The journey view.
    'if (ahead > 0.0) return 1.0 - smoothstep(uWholeFutureFade.x, uWholeFutureFade.y, ahead);',
    'if (into < keepFirst) return 1.0;',
    'return 1.0 - smoothstep(uWholeLaps, uWholeLaps + WHOLE_EDGE, -ahead);',
    // The stay the line is lit up to, under its ring.
    'if (abs(vRun - uRunNow) < 0.5) {',
    'alpha *= mix(uLapShown, 1.0, uWhole);',
    'alpha *= shown;',
    // Never more than 1, so it only dims.
    'alpha *= vMerge;',
    'if (alpha < 0.01) discard;',
  ])('still fades with %s', (statement) => {
    expect(shader).toContain(statement);
  });

  it('ends the journey view’s laps behind where segmentsDrawn takes them to end', () => {
    expect(Number(material.defines.WHOLE_EDGE)).toBe(WHOLE_EDGE_REVOLUTIONS);
  });

  it('takes laps behind to dim to nothing below the opacity segmentsDrawn does', () => {
    expect(Number(material.defines.HIDDEN_ALPHA)).toBe(HIDDEN_ALPHA);
  });
});

/*
 * The way to a stay in orbit round the Moon and the way from it are drawn
 * turned near the Moon (see path-legs.ts): here the first 100 samples are a
 * way in, turned whole at sample 100 and easing out to none at sample 90,
 * and samples 540 on a way out, the other way round.
 */
describe('legs turned', () => {
  const into: OrbitLeg = { side: 'in', stay: 0, meets: 1000, length: 4400 };
  const away: OrbitLeg = { side: 'out', stay: 0, meets: 5400, length: 4400 };
  const moon = { readable: new Vector3(2, 0, 0), true: new Vector3(1, 0, 0) };
  /** A leg to or from the stay, turned about the vertical through the Moon (see legTurn). */
  const aboutTheMoon = (leg: OrbitLeg): PathLeg => ({
    center: moon,
    turnAt: (t, axis) => {
      [axis[0], axis[1], axis[2]] = [0, 1, 0];
      return legTurn(leg, t);
    },
    orbit: { side: leg.side, stay: leg.stay },
  });
  const legOf = Float32Array.from({ length: SAMPLES }, (_, i) =>
    i >= 89 && i < 100 ? 0 : i >= 540 && i < 550 ? 1 : -1,
  );
  const weights = Float32Array.from({ length: SAMPLES }, (_, i) =>
    i >= 90 && i <= 100 ? (i - 90) / 10 : i >= 540 && i <= 550 ? (550 - i) / 10 : 0,
  );
  const merges = Float32Array.from({ length: SAMPLES }, (_, i) =>
    i >= 97 && i <= 100 ? (100 - i) / 4 : i >= 540 && i <= 543 ? (i - 540) / 4 : 1,
  );
  const turns: PathLegs = {
    legs: [aboutTheMoon(into), aboutTheMoon(away)],
    legOf,
    weights,
    merges,
  };
  const fade: PathFade = { ...FADE, laps: [[100, 539]], holds: [[true, true]] };

  it("reads, for each segment, the leg its start is on and both ends' share of the turn and the merge", () => {
    const { parts } = lineOf([], fade, turns);

    // Part 1 holds segments 64 to 127; part 8, 512 to 575.
    for (const k of [1, 8]) {
      const geometry = (parts[k] as Mesh).geometry;
      const first = k * PART_SEGMENTS;
      const attribute = (name: string) => geometry.getAttribute(name) as InterleavedBufferAttribute;
      for (const i of [89, 95, 99, 100, 539, 540, 545, 549, 550]) {
        if (i < first || i >= first + PART_SEGMENTS) continue;
        expect(attribute('legStart').getX(i - first)).toBe(legOf[i]);
        expect(attribute('turnStart').getX(i - first)).toBeCloseTo(weights[i] as number, 6);
        expect(attribute('turnEnd').getX(i - first)).toBeCloseTo(weights[i + 1] as number, 6);
        expect(attribute('turnStart').getY(i - first)).toBeCloseTo(merges[i] as number, 6);
        expect(attribute('turnEnd').getY(i - first)).toBeCloseTo(merges[i + 1] as number, 6);
      }
    }
  });

  it('turns each leg by its turn for the time set', () => {
    const { line, parts } = lineOf([], fade, turns);
    const material = (parts[0] as Mesh).material as ShaderMaterial;

    line.setTime(3000);

    expect(legValues(material, 'uLegTurn')?.slice(0, 2)).toEqual([
      legTurn(into, 3000),
      legTurn(away, 3000),
    ]);
  });

  it.each([
    // Sample 100, where the way in meets the laps: the craft has just left it, and it shows whole.
    ['the craft where the way in meets the orbit', 1000, [0, 1]],
    ['a lap round', 1160, [1, 1]],
    ['the craft where the way out leaves it', 5390, [1, 0]],
  ])('merges the legs the craft is not on into the orbit: %s', (_name, t, shown) => {
    const { line, parts } = lineOf([], fade, turns);
    const material = (parts[0] as Mesh).material as ShaderMaterial;

    line.setTime(t);

    expect(legValues(material, 'uLegMerge')?.slice(0, 2)).toEqual(shown);
  });

  it("keeps the legs turned for the time set while the line is lit to a stand-in's place", () => {
    const { line, parts } = lineOf([], fade, turns);
    const material = (parts[0] as Mesh).material as ShaderMaterial;
    line.setTime(3000);
    const turned = Array.from(material.uniforms.uLegTurn?.value as number[]);

    line.setIndex(250);

    expect(material.uniforms.uLegTurn?.value).toEqual(turned);
  });

  it("turns each leg about its body's center at the scale drawn", () => {
    const { parts } = lineOf([], fade, turns);
    const material = (parts[0] as Mesh).material as ShaderMaterial;

    expect(material.uniforms.uLegReadable?.value[1]).toMatchObject({ x: 2, y: 0, z: 0 });
    expect(material.uniforms.uLegTrue?.value[1]).toMatchObject({ x: 1, y: 0, z: 0 });
  });

  it('turns a leg about the axis it gives for the time set, and does not merge one with no orbit', () => {
    const tilted: PathLeg = {
      center: { readable: new Vector3(), true: new Vector3() },
      turnAt: (t, axis) => {
        [axis[0], axis[1], axis[2]] = [0.6, 0.8, 0];
        return t / 1000;
      },
    };
    const { line, parts } = lineOf([], fade, { ...turns, legs: [...turns.legs, tilted] });
    const material = (parts[0] as Mesh).material as ShaderMaterial;

    line.setTime(3000);

    expect(material.uniforms.uLegTurn?.value[2]).toBe(3);
    expect(material.uniforms.uLegAxis?.value[2]).toMatchObject({ x: 0.6, y: 0.8, z: 0 });
    expect(material.uniforms.uLegMerge?.value[2]).toBe(0);
  });

  it('turns nothing of a line with no legs', () => {
    const { line, parts } = lineOf();
    const material = (parts[0] as Mesh).material as ShaderMaterial;

    line.setTime(3000);

    expect((parts[0] as Mesh).geometry.getAttribute('legStart')?.getX(0)).toBe(-1);
    expect(legValues(material, 'uLegTurn')?.every((angle) => angle === 0)).toBe(true);
  });
});

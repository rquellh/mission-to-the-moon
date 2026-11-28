import {
  Color,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  NotEqualStencilFunc,
  Object3D,
  ReplaceStencilOp,
  ShaderMaterial,
  Uint16BufferAttribute,
  Vector2,
  Vector3,
} from 'three';
import type { Polyline } from '../sim';
import {
  PATH_FUTURE_OPACITY,
  PATH_LAP_AHEAD_OPACITY,
  PATH_WAY_OPACITY,
  PATH_WIDTH_PX,
} from './config';
import {
  HIDDEN_ALPHA,
  LAP_AHEAD_TAPER_REVOLUTIONS,
  lapAheadShown,
  MAX_ORBIT_STAYS,
  partsDrawn,
  sampleIndexAt,
  segmentsDrawn,
  stayAt,
  valueAtIndex,
  wayDimming,
  WHOLE_EDGE_REVOLUTIONS,
} from './path-fade';
import { legMergeShown, MAX_LEGS } from './path-legs';

/**
 * A ship's path as a line of steady on-screen width. The vertex shader
 * blends the readable and true samples by the scale mix, so the line moves
 * with the Moon without rebuilding any buffer, and the fragment shader
 * splits it exactly at "now": bright where the ship has been, dim ahead.
 *
 * The screen-space line technique follows three.js's LineMaterial (round
 * caps, segments trimmed at the camera plane). A stencil test draws each
 * pixel of a path once, so overlapping orbits do not pile up, and the part
 * already flown, drawn first, wins where the two overlap.
 *
 * The line is drawn in parts of PART_SEGMENTS segments, one after another
 * in order along the path, and a part the fade leaves with nothing to show
 * is not drawn at all (see segmentsDrawn in path-fade.ts).
 *
 * The way to a stay in orbit round the Moon and the way from it are drawn
 * turned near the Moon, so each meets the lap drawn now, and a capsule's way
 * down to the sea turned with Earth since, so it ends at the capsule (see
 * path-legs.ts): the vertex shader turns each segment of a leg about its
 * axis through its body's center, by the leg's turn now (uLegTurn, uLegAxis)
 * times how much of it each end takes, and a leg to or from an orbit that
 * the craft is not on fades where it merges into it (uLegMerge).
 */

const vertexShader = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>

  uniform float linewidth;
  uniform vec2 resolution;
  uniform float uMix;
  uniform float uLegTurn[MAX_LEGS];
  uniform vec3 uLegAxis[MAX_LEGS];
  uniform vec3 uLegReadable[MAX_LEGS];
  uniform vec3 uLegTrue[MAX_LEGS];
  uniform float uLegMerge[MAX_LEGS];

  attribute vec3 instanceStart;
  attribute vec3 instanceEnd;
  attribute vec3 trueStart;
  attribute vec3 trueEnd;
  attribute float revStart;
  attribute float revEnd;
  attribute float runStart;
  attribute float sampleStart;
  attribute float legStart;
  // At each end: how much of its leg's turn it takes, and how much of the leg shows where it merges.
  attribute vec2 turnStart;
  attribute vec2 turnEnd;

  varying vec2 vUv;
  varying float vSample;
  varying float vRev;
  varying float vRun;
  varying vec3 vPlace;
  varying float vMerge;

  // A place turned about the unit axis through center (see turnedPlace in path-legs.ts).
  vec3 turned(vec3 place, vec3 center, vec3 axis, float angle) {
    vec3 d = place - center;
    float c = cos(angle);
    return center + d * c + cross(axis, d) * sin(angle) + axis * dot(axis, d) * (1.0 - c);
  }

  float trimSegmentAlpha(const in vec4 start, const in vec4 end) {
    float a = projectionMatrix[2][2];
    float b = projectionMatrix[3][2];
    float nearEstimate = -0.5 * b / a;
    return (nearEstimate - start.z) / (end.z - start.z);
  }

  void main() {
    float aspect = resolution.x / resolution.y;
    vec3 placeStart = mix(instanceStart, trueStart, uMix);
    vec3 placeEnd = mix(instanceEnd, trueEnd, uMix);
    // A segment of a leg turns with the leg its start is on, each end by its share of the turn
    // (see path-legs.ts). Turning about the body's center at either scale and blending is turning
    // the blend about the blended center.
    vMerge = 1.0;
    if (legStart > -0.5) {
      int leg = int(legStart + 0.5);
      vec3 center = mix(uLegReadable[leg], uLegTrue[leg], uMix);
      placeStart = turned(placeStart, center, uLegAxis[leg], uLegTurn[leg] * turnStart.x);
      placeEnd = turned(placeEnd, center, uLegAxis[leg], uLegTurn[leg] * turnEnd.x);
      vMerge = mix(1.0, position.y < 0.5 ? turnStart.y : turnEnd.y, uLegMerge[leg]);
    }
    vPlace = position.y < 0.5 ? placeStart : placeEnd;
    vec4 start = modelViewMatrix * vec4(placeStart, 1.0);
    vec4 end = modelViewMatrix * vec4(placeEnd, 1.0);

    // Sample index along the path: this segment runs from sample i to i + 1.
    // Read from the segment, as each part of the line counts its instances from 0.
    vSample = sampleStart + (position.y < 0.5 ? 0.0 : 1.0);
    vRev = position.y < 0.5 ? revStart : revEnd;
    // The whole segment fades with the stretch its first sample is in.
    vRun = runStart;
    vUv = uv;

    // Pull the line a hair toward the camera along each sight line, so it
    // is not swallowed by the ground it starts from. Its screen position does
    // not change.
    start.xyz *= 0.9975;
    end.xyz *= 0.9975;

    if (start.z < 0.0 && end.z >= 0.0) {
      end.xyz = mix(start.xyz, end.xyz, trimSegmentAlpha(start, end));
    } else if (end.z < 0.0 && start.z >= 0.0) {
      start.xyz = mix(end.xyz, start.xyz, trimSegmentAlpha(end, start));
    }

    vec4 clipStart = projectionMatrix * start;
    vec4 clipEnd = projectionMatrix * end;
    vec2 ndcStart = clipStart.xy / clipStart.w;
    vec2 ndcEnd = clipEnd.xy / clipEnd.w;

    vec2 dir = ndcEnd - ndcStart;
    dir.x *= aspect;
    dir = length(dir) > 1e-9 ? normalize(dir) : vec2(1.0, 0.0);

    vec2 offset = vec2(dir.y, -dir.x);
    dir.x /= aspect;
    offset.x /= aspect;
    if (position.x < 0.0) offset *= -1.0;
    if (position.y < 0.0) offset += -dir;
    else if (position.y > 1.0) offset += dir;
    offset *= linewidth;
    offset /= resolution.y;

    vec4 clip = position.y < 0.5 ? clipStart : clipEnd;
    offset *= clip.w;
    clip.xy += offset;
    gl_Position = clip;

    #include <logdepthbuf_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>

  uniform vec3 diffuse;
  uniform float uNow;
  uniform float uFutureOpacity;
  uniform float uOpacity;
  uniform vec2 uHidden[MAX_HIDDEN];
  uniform float uRevNow;
  uniform vec2 uRunBounds[MAX_RUNS];
  uniform vec2 uRunHold[MAX_RUNS];
  uniform vec2 uFutureFade;
  uniform vec3 uPastFade;
  uniform vec2 uGoneFade;
  uniform vec2 uWholeFutureFade;
  uniform float uWholeLaps;
  uniform float uWhole;
  uniform float uRunNow;
  uniform float uLapShown;
  uniform float uLapAhead;
  uniform float uLapAheadOpacity;
  uniform vec2 uWay;
  uniform float uWayOpacity;
  uniform float uMix;
  uniform vec2 uReturn;
  uniform vec3 uReturnReadable;
  uniform vec3 uReturnTrue;
  uniform float uReturnRadius;
  uniform vec2 uReturnFade;

  varying vec2 vUv;
  varying float vSample;
  varying float vRev;
  varying float vRun;
  varying vec3 vPlace;
  varying float vMerge;

  // How much of a stretch that goes around and around is drawn this many
  // revolutions ahead of now (negative behind), up close: see PathFade.
  float loops(float ahead) {
    if (ahead > 0.0) return 1.0 - smoothstep(uFutureFade.x, uFutureFade.y, ahead);
    return mix(1.0, uPastFade.z, smoothstep(uPastFade.x, uPastFade.y, -ahead)) *
      (1.0 - smoothstep(uGoneFade.x, uGoneFade.y, -ahead));
  }

  // The same in the journey view (see JourneyFade), with the craft this many revolutions into the
  // stretch: every lap flown lately at full strength, and the stretch's first lap where the way in
  // joins it, unless that way is drawn turned to meet the lap drawn now (keepFirst 0).
  float wholeLoops(float ahead, float into, float keepFirst) {
    if (ahead > 0.0) return 1.0 - smoothstep(uWholeFutureFade.x, uWholeFutureFade.y, ahead);
    if (into < keepFirst) return 1.0;
    return 1.0 - smoothstep(uWholeLaps, uWholeLaps + WHOLE_EDGE, -ahead);
  }

  // Which parts of the line can show anything at all is worked out from the
  // same values by segmentsDrawn (path-fade.ts), and the rest are not drawn:
  // a change to what this throws away must be made there too.
  void main() {
    #include <logdepthbuf_fragment>

    // Stretches drawn by another ship's line (while docked to it).
    for (int i = 0; i < MAX_HIDDEN; i++) {
      if (vSample > uHidden[i].x && vSample < uHidden[i].y) discard;
    }

    // Round caps.
    if (abs(vUv.y) > 1.0) {
      float a = vUv.x;
      float b = vUv.y > 0.0 ? vUv.y - 1.0 : vUv.y + 1.0;
      if (a * a + b * b > 1.0) discard;
    }

    // Flown at full strength, still to come dim.
    float shown = vSample <= uNow ? 1.0 : uFutureOpacity;
    float alpha = uOpacity;
    // The way in to the stay in orbit now is in, dim while the craft goes round (see wayDimming);
    // the journey view's figure of the whole flight keeps it (see setWhole).
    if (vSample < uWay.x) alpha *= mix(1.0, uWayOpacity, uWay.y * (1.0 - uWhole));
    // Back near a body it left earlier, what the craft drew near it before goes, by its distance
    // from the body, so no line ends with a hard end (see returnStarts in path-fade.ts).
    if (vSample < uReturn.x) {
      float radii = length(vPlace - mix(uReturnReadable, uReturnTrue, uMix)) / uReturnRadius;
      alpha *= mix(1.0, smoothstep(uReturnFade.x, uReturnFade.y, radii), uReturn.y);
    }
    // In a stretch that goes around and around, loops still to come fade
    // out, and older ones dim and then go (see PathFade): up close only the
    // lap through the craft, in the journey view the laps flown lately.
    // Counted in revolutions from now, held to the stretch's ends.
    if (vRun > -0.5) {
      vec2 bounds = uRunBounds[int(vRun + 0.5)];
      vec2 hold = uRunHold[int(vRun + 0.5)];
      float now = clamp(uRevNow, bounds.x, bounds.y);
      float ahead = vRev - now;
      // A stretch a leg meets holds its first lap whole while now is less than the fade's reach
      // ahead into it, and its last lap once now is less than the reach behind from its end: the
      // leg meets the orbit anywhere round it (see lapsAndLegs in path-legs.ts).
      float behind = uPastFade.z < HIDDEN_ALPHA ? min(uPastFade.y, uGoneFade.y) : uGoneFade.y;
      float held = ahead > 0.0
        ? max(0.0, ahead - hold.x * max(0.0, bounds.x + 1.0 - now - uFutureFade.y))
        : min(0.0, ahead + hold.y * max(0.0, now + 1.0 - bounds.y - behind));
      alpha *= mix(loops(held), wholeLoops(held, vRev - bounds.x, 1.0 - hold.y), uWhole);
      if (abs(vRun - uRunNow) < 0.5) {
        // Up close, the lap ahead is brighter than the rest still to come, tapering into the way
        // out near the stretch's end (see lapAheadShown in path-fade.ts).
        if (vSample > uNow) {
          float taper = 1.0 - smoothstep(bounds.y - LAP_AHEAD_TAPER, bounds.y, vRev);
          shown = mix(shown, uLapAheadOpacity, uLapAhead * (1.0 - uWhole) * taper);
        }
        // Up close, the stretch now is in gives way to its fast-forward ring (see setLapShown).
        alpha *= mix(uLapShown, 1.0, uWhole);
      }
    }
    alpha *= shown;
    // A leg fades where it merges into the orbit (see legMerge in path-legs.ts).
    alpha *= vMerge;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(diffuse, alpha);
    #include <colorspace_fragment>
  }
`;

/**
 * The ring drawn for an orbit while many revolutions pass in a moment: even,
 * solid across RING_CORE of its width, about a path line's width at the
 * width stage.ts gives it, with soft edges.
 */
const ringFragmentShader = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>

  uniform vec3 diffuse;
  uniform float uOpacity;

  varying vec2 vUv;

  void main() {
    #include <logdepthbuf_fragment>
    if (abs(vUv.y) > 1.0) {
      float a = vUv.x;
      float b = vUv.y > 0.0 ? vUv.y - 1.0 : vUv.y + 1.0;
      if (a * a + b * b > 1.0) discard;
    }
    float alpha = uOpacity * (1.0 - smoothstep(RING_CORE, 1.0, abs(vUv.x)));
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(diffuse, alpha);
    #include <colorspace_fragment>
  }
`;

/** Most stretches one line can leave out, and most stretches that fade loop by loop. */
const MAX_HIDDEN = 4;
const MAX_RUNS = MAX_ORBIT_STAYS;
/** The share of a ring's width drawn solid; it softens from there to its edges. */
const RING_CORE = 0.6;

/**
 * Segments in each part of a line (see segmentsDrawn in path-fade.ts). A lap
 * of a low orbit is drawn with 48 to about 100 segments (see src/sim/build.ts;
 * Gemini 7 has about 100), so the lap or so a stay in orbit shows takes a few
 * parts, and every part drawn costs a draw of its own.
 */
export const PART_SEGMENTS = 64;

/** Corner layout of one segment: a quad with a cap at each end (as in three's LineSegmentsGeometry). */
const QUAD_POSITIONS = [
  -1, 2, 0, 1, 2, 0, -1, 1, 0, 1, 1, 0, -1, 0, 0, 1, 0, 0, -1, -1, 0, 1, -1, 0,
];
const QUAD_UVS = [-1, 2, 1, 2, -1, 1, 1, 1, -1, -1, 1, -1, -1, -2, 1, -2];
const QUAD_INDEX = [0, 2, 1, 2, 3, 1, 2, 4, 3, 4, 5, 3, 4, 6, 5, 6, 7, 5];

/**
 * How the journey view draws a stay in orbit (see setWhole), in
 * revolutions from now as PathFade counts them: the part still to come
 * fades out between `future[0]` and `future[1]` revolutions ahead; every lap
 * flown in the last `laps` revolutions is drawn at full strength and older
 * ones are not, except the stay's first lap, where the way in joins it.
 * Nothing flown dims with age: the line draws each pixel once, oldest first
 * (see the stencil test above), so a dimmed old lap lying a pixel from a
 * newer one wins over it, and the band of laps round a body goes dark.
 */
export interface JourneyFade {
  future: readonly [number, number];
  laps: number;
}

/**
 * How a path is kept readable where it goes around and around (each stay
 * in orbit, see orbitStays in path-fade.ts). Distances are in revolutions of the
 * orbit being flown, counted from now: in each faded stretch the part still
 * to come fades out between `future[0]` and `future[1]` revolutions ahead,
 * the flown part dims from full brightness to `past[2]` between `past[0]`
 * and `past[1]` revolutions ago, and is gone between `gone[0]` and
 * `gone[1]` revolutions ago, so old loops never pile up. Outside the
 * stretches, nothing fades. When now is outside a stretch, it counts from
 * the stretch's nearer end. That is up close; `whole` is the journey
 * view's (see JourneyFade).
 */
export interface PathFade {
  future: readonly [number, number];
  past: readonly [number, number, number];
  gone: readonly [number, number];
  whole: JourneyFade;
  /** Revolutions flown at each sample, from the path's start (never decreasing). */
  revolutions: Float64Array;
  /** The faded stretches, as sample index ranges [first, last] (at most MAX_ORBIT_STAYS). */
  runs: readonly (readonly [number, number])[];
  /**
   * Of each stretch, the samples faded lap by lap, where a leg to or from
   * it is drawn as a leg (see lapsAndLegs in path-legs.ts), and whether it
   * holds its first lap and its last whole. Without them, all of each
   * stretch, holding neither.
   */
  laps?: readonly (readonly [number, number])[];
  holds?: readonly (readonly [boolean, boolean])[];
}

/** One leg of a path drawn turned (see PathLegs). */
export interface PathLeg {
  /** The body's center it turns about, at readable and true scale. */
  center: { readable: Vector3; true: Vector3 };
  /** Its turn with the clock at t: the angle in radians, about the unit axis it writes to `axis`. */
  turnAt(t: number, axis: number[]): number;
  /** A leg to or from a stay in orbit (see legMergeShown in path-legs.ts): it fades where it merges into the stay's laps. */
  orbit?: { side: 'in' | 'out'; stay: number };
}

/**
 * The legs of a path drawn turned (see path-legs.ts): each leg, and for each
 * sample the leg it is on (-1 for none), how much of its turn it takes, and
 * how much of it shows where it merges into an orbit.
 */
export interface PathLegs {
  legs: readonly PathLeg[];
  legOf: Float32Array;
  weights: Float32Array;
  merges: Float32Array;
}

/**
 * Where a path comes back near a body it left earlier (see returnStarts in
 * path-fade.ts): for each sample, the first sample of the return it is in
 * (-1 for none), which body that is, and how far in the return fade is with
 * the craft there, 0 to 1 (see returnFade). Each body's center at readable
 * and at true scale, and its radius. The lines drawn before the return fade
 * out between `fade[0]` and `fade[1]` of the body's radii from its center.
 */
export interface PathReturns {
  starts: Int32Array;
  bodies: Uint8Array;
  fades: Float32Array;
  centers: readonly { readable: Vector3; true: Vector3; radius: number }[];
  fade: readonly [number, number];
}

export interface PathLine {
  /**
   * The line, as its parts (see PART_SEGMENTS) under one object, to add to
   * the scene. Its own renderOrder means nothing to the renderer, which
   * orders each part by the part's: set it with setRenderOrder.
   */
  readonly mesh: Object3D;
  /**
   * Where the line comes in the drawing order (see Object3D.renderOrder):
   * every part takes it. Parts that tie are drawn in the order they were
   * made, one after another along the path, as one mesh drew its segments:
   * the part already flown first, so the stencil test lets it win where the
   * line overlaps itself.
   */
  setRenderOrder(order: number): void;
  setMix(mix: number): void;
  /** Light the line up to mission time t, and turn its legs for t (see PathLegs). */
  setTime(t: number): void;
  /**
   * Light the line up to a fractional sample index instead (a fast-forward
   * stand-in's place, see stage.ts). Its legs stay turned for the time set
   * last, so they meet the ring, which is the lap through the true place.
   */
  setIndex(index: number): void;
  /** Fade the whole line (0 hidden, 1 shown): a ship's line goes once its path has ended. */
  setOpacity(opacity: number): void;
  /**
   * Fade the stay in orbit the line is lit up to (0 hidden, 1 shown): while
   * a fast-forward ring stands for the orbit, it is the one ring drawn there
   * (see the fast-forward block in stage.ts). Not in the journey view (see
   * setWhole), where the laps of a stay lie under the ring within a pixel or
   * two, as one band: there the trace stays as it was, the ring on it.
   */
  setLapShown(shown: number): void;
  /** How much the return fade shows (0 none, 1 all; see PathReturns): none in a view of the whole flight. */
  setReturnShown(shown: number): void;
  /**
   * How much the line is drawn as the journey view's figure of the whole
   * flight (1) rather than as the views up close draw it (0): the path
   * flown at full strength all along, the way in to an orbit not dimmed,
   * and the laps of each stay in orbit flown lately (see JourneyFade) where
   * up close only the lap through the craft shows, with the lap ahead
   * brighter (see lapAheadShown in path-fade.ts). The return fade has its
   * own setting.
   */
  setWhole(whole: number): void;
  setResolution(width: number, height: number): void;
  dispose(): void;
}

/** The faded stretches of a path (see PathFade), as a line's buffers and uniforms hold them. */
interface RunBuffers {
  /** Revolutions flown at each sample, from the path's start. */
  revolutions: Float64Array;
  /** The same as the shader reads them, in 32-bit numbers. */
  revolutionsDrawn: Float32Array;
  /** For each segment: the revolutions at its ends, and the faded stretch its first sample is in (-1 for none). */
  revs: InstancedInterleavedBuffer;
  runsOf: InstancedInterleavedBuffer;
  /** Each stretch's ends in revolutions, and whether it holds its first and last laps whole (1 or 0), to MAX_RUNS. */
  bounds: Vector2[];
  holds: Vector2[];
  /** The stays, for which one the craft is in; of each, the samples faded lap by lap. */
  runs: (readonly [number, number])[];
  laps: (readonly [number, number])[];
}

/** The faded stretches of a path of `n` samples, as the line's buffers and uniforms hold them. */
function runBuffers(fade: PathFade | null, n: number): RunBuffers {
  // Revolutions flown at each sample, and the faded stretch each sample is in (-1 for none).
  const revolutions = fade?.revolutions ?? new Float64Array(n);
  const runOf = new Float32Array(n).fill(-1);
  const bounds: Vector2[] = [];
  const holds: Vector2[] = [];
  // The stays, for which one the craft is in; of each, the samples faded lap by lap.
  const runs = (fade?.runs ?? []).slice(0, MAX_RUNS);
  const laps = (fade?.laps ?? runs).slice(0, runs.length);
  laps.forEach(([first, last], k) => {
    for (let i = Math.max(0, first); i <= Math.min(n - 1, last); i += 1) runOf[i] = bounds.length;
    bounds.push(new Vector2(valueAtIndex(revolutions, first), valueAtIndex(revolutions, last)));
    const [start, end] = fade?.holds?.[k] ?? [false, false];
    holds.push(new Vector2(start ? 1 : 0, end ? 1 : 0));
  });
  while (bounds.length < MAX_RUNS) bounds.push(new Vector2(0, 0));
  while (holds.length < MAX_RUNS) holds.push(new Vector2(0, 0));
  // As the shader reads them, in 32-bit numbers.
  const revolutionsDrawn = Float32Array.from(revolutions);
  return {
    revolutions,
    revolutionsDrawn,
    revs: new InstancedInterleavedBuffer(revolutionsDrawn, 1, 1),
    runsOf: new InstancedInterleavedBuffer(runOf, 1, 1),
    bounds,
    holds,
    runs,
    laps,
  };
}

/** The legs of a path drawn turned (see PathLegs), as a line's buffers hold them. */
interface LegBuffers {
  /** The legs turned, at most MAX_LEGS. */
  legs: PathLeg[];
  /** The leg each sample is on (-1 for none). */
  legsOf: InstancedInterleavedBuffer;
  /** How much of its leg's turn each sample takes, and how much of the leg shows where it merges. */
  legShares: InstancedInterleavedBuffer;
}

/** The legs of a path of `n` samples drawn turned, as the line's buffers hold them. */
function legBuffers(turns: PathLegs | null, n: number): LegBuffers {
  // The legs turned, and how much of its leg's turn each sample takes.
  const legs = (turns?.legs ?? []).slice(0, MAX_LEGS);
  const legOf = turns?.legOf ?? new Float32Array(n).fill(-1);
  const legsOf = new InstancedInterleavedBuffer(
    legOf.map((leg) => (leg < legs.length ? leg : -1)),
    1,
    1,
  );
  const shares = new Float32Array(2 * n);
  for (let i = 0; i < n; i += 1) {
    shares[2 * i] = turns?.weights[i] ?? 0;
    shares[2 * i + 1] = turns?.merges[i] ?? 1;
  }
  return { legs, legsOf, legShares: new InstancedInterleavedBuffer(shares, 2, 1) };
}

/** How many samples of a path a line draws, and the stretches it leaves out on the way (see hiddenGaps). */
interface HiddenGaps {
  samples: number;
  /** Each stretch left out, as fractional sample indices [from, to], to MAX_HIDDEN ([-2, -2] for none). */
  gaps: Vector2[];
}

/**
 * Of a path sampled at `times`, how many samples the line draws (a stretch
 * left out that runs to the end of the path stops the line early) and the
 * stretches it leaves out on the way (see createPathLine's `hidden`).
 */
function hiddenGaps(
  times: Float64Array,
  hidden: readonly (readonly [number, number])[],
): HiddenGaps {
  let samples = times.length;
  const lastTime = times[times.length - 1] ?? 0;
  const gaps: Vector2[] = [];
  for (const [from, to] of hidden) {
    if (to >= lastTime) {
      const last = Math.floor(sampleIndexAt(times, from));
      if (last >= 1) samples = Math.min(samples, last + 1);
    } else if (gaps.length < MAX_HIDDEN) {
      gaps.push(new Vector2(sampleIndexAt(times, from), sampleIndexAt(times, to)));
    }
  }
  while (gaps.length < MAX_HIDDEN) gaps.push(new Vector2(-2, -2));
  return { samples, gaps };
}

/** How the line fades where it goes around and around, up close and in the journey view (see PathFade): its uniforms. */
function fadeUniforms(fade: PathFade | null) {
  return {
    uFutureFade: { value: new Vector2(fade?.future[0] ?? 0, fade?.future[1] ?? 1) },
    uPastFade: { value: new Vector3(fade?.past[0] ?? 0, fade?.past[1] ?? 1, fade?.past[2] ?? 1) },
    uGoneFade: { value: new Vector2(fade?.gone[0] ?? 1e6, fade?.gone[1] ?? 2e6) },
    uWholeFutureFade: {
      value: new Vector2(fade?.whole.future[0] ?? 0, fade?.whole.future[1] ?? 1),
    },
    uWholeLaps: { value: fade?.whole.laps ?? 1e6 },
  };
}

/** The uniforms of a ship's line as it starts, before it is lit up to any time. */
function lineUniforms(
  color: number,
  fade: PathFade | null,
  returns: PathReturns | null,
  legs: readonly PathLeg[],
  gaps: Vector2[],
  run: RunBuffers,
) {
  return {
    diffuse: { value: new Color(color) },
    linewidth: { value: PATH_WIDTH_PX },
    resolution: { value: new Vector2(1, 1) },
    uMix: { value: 0 },
    uNow: { value: -1 },
    uFutureOpacity: { value: PATH_FUTURE_OPACITY },
    uOpacity: { value: 1 },
    uHidden: { value: gaps },
    uRevNow: { value: 0 },
    uRunBounds: { value: run.bounds },
    uRunHold: { value: run.holds },
    ...fadeUniforms(fade),
    uWhole: { value: 0 },
    uRunNow: { value: -1 },
    uLapShown: { value: 1 },
    uLapAhead: { value: 0 },
    uLapAheadOpacity: { value: PATH_LAP_AHEAD_OPACITY },
    uWay: { value: new Vector2(0, 0) },
    uWayOpacity: { value: PATH_WAY_OPACITY },
    uReturn: { value: new Vector2(-1, 0) },
    uReturnReadable: { value: new Vector3() },
    uReturnTrue: { value: new Vector3() },
    uReturnRadius: { value: 1 },
    uReturnFade: { value: new Vector2(returns?.fade[0] ?? 0, returns?.fade[1] ?? 1) },
    uLegTurn: { value: new Array<number>(MAX_LEGS).fill(0) },
    uLegAxis: { value: Array.from({ length: MAX_LEGS }, () => new Vector3(0, 1, 0)) },
    uLegReadable: {
      value: Array.from(
        { length: MAX_LEGS },
        (_, k) => legs[k]?.center.readable.clone() ?? new Vector3(),
      ),
    },
    uLegTrue: {
      value: Array.from(
        { length: MAX_LEGS },
        (_, k) => legs[k]?.center.true.clone() ?? new Vector3(),
      ),
    },
    uLegMerge: { value: new Array<number>(MAX_LEGS).fill(0) },
  };
}

/** The uniforms of a ship's line, as its shaders read them (see lineUniforms). */
type LineUniforms = ReturnType<typeof lineUniforms>;

/** The material of a ship's line: its shaders, with a stencil test that draws each pixel of the line once. */
function lineMaterial(uniforms: LineUniforms, stencilRef: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms,
    defines: {
      MAX_HIDDEN,
      MAX_RUNS,
      MAX_LEGS,
      LAP_AHEAD_TAPER: LAP_AHEAD_TAPER_REVOLUTIONS.toFixed(3),
      WHOLE_EDGE: WHOLE_EDGE_REVOLUTIONS.toFixed(3),
      HIDDEN_ALPHA: HIDDEN_ALPHA.toFixed(3),
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    stencilWrite: true,
    stencilRef,
    stencilFunc: NotEqualStencilFunc,
    stencilZPass: ReplaceStencilOp,
  });
}

/**
 * The parts of a ship's line, in order along the path, `segments` segments
 * in all: each reads its own segments of the shared arrays (its attributes
 * start at its first segment) and shares the corners of a segment and the
 * material.
 */
function lineParts(
  polyline: Polyline,
  run: RunBuffers,
  leg: LegBuffers,
  material: ShaderMaterial,
  segments: number,
): Mesh[] {
  // Each instance is one segment; its start and end read consecutive samples
  // straight from the model's arrays.
  const readable = new InstancedInterleavedBuffer(polyline.readablePositions, 3, 1);
  const real = new InstancedInterleavedBuffer(polyline.truePositions, 3, 1);
  // Each sample's index along the path, for the segment it starts.
  const sampleIndices = new InstancedInterleavedBuffer(
    Float32Array.from({ length: polyline.times.length }, (_, i) => i),
    1,
    1,
  );
  const { revs, runsOf } = run;
  const { legsOf, legShares } = leg;
  const quadIndex = new Uint16BufferAttribute(QUAD_INDEX, 1);
  const quadPositions = new Float32BufferAttribute(QUAD_POSITIONS, 3);
  const quadUvs = new Float32BufferAttribute(QUAD_UVS, 2);
  const parts: Mesh[] = [];
  for (let first = 0; first < segments; first += PART_SEGMENTS) {
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(quadIndex);
    geometry.setAttribute('position', quadPositions);
    geometry.setAttribute('uv', quadUvs);
    geometry.setAttribute('instanceStart', new InterleavedBufferAttribute(readable, 3, 3 * first));
    geometry.setAttribute(
      'instanceEnd',
      new InterleavedBufferAttribute(readable, 3, 3 * first + 3),
    );
    geometry.setAttribute('trueStart', new InterleavedBufferAttribute(real, 3, 3 * first));
    geometry.setAttribute('trueEnd', new InterleavedBufferAttribute(real, 3, 3 * first + 3));
    geometry.setAttribute('revStart', new InterleavedBufferAttribute(revs, 1, first));
    geometry.setAttribute('revEnd', new InterleavedBufferAttribute(revs, 1, first + 1));
    geometry.setAttribute('runStart', new InterleavedBufferAttribute(runsOf, 1, first));
    geometry.setAttribute('sampleStart', new InterleavedBufferAttribute(sampleIndices, 1, first));
    geometry.setAttribute('legStart', new InterleavedBufferAttribute(legsOf, 1, first));
    geometry.setAttribute('turnStart', new InterleavedBufferAttribute(legShares, 2, 2 * first));
    geometry.setAttribute('turnEnd', new InterleavedBufferAttribute(legShares, 2, 2 * first + 2));
    geometry.instanceCount = Math.min(PART_SEGMENTS, segments - first);
    const part = new Mesh(geometry, material);
    part.frustumCulled = false;
    part.name = 'Path part';
    parts.push(part);
  }
  return parts;
}

/**
 * Build the line for one ship. `hidden` lists stretches of mission time
 * [start, end] the line leaves out, because the ship rides with another one
 * then and that ship's line shows the way (a stretch running to the end of
 * the path just stops the line early). `stencilRef` must differ between
 * lines.
 */
export function createPathLine(
  polyline: Polyline,
  color: number,
  stencilRef: number,
  hidden: readonly (readonly [number, number])[] = [],
  fade: PathFade | null = null,
  returns: PathReturns | null = null,
  turns: PathLegs | null = null,
): PathLine {
  const times = polyline.times;
  const n = times.length;
  const run = runBuffers(fade, n);
  const { revolutions, bounds, runs, laps } = run;
  const leg = legBuffers(turns, n);
  const { legs } = leg;
  const axis = [0, 1, 0];
  const { samples, gaps } = hiddenGaps(times, hidden);
  const segments = Math.max(0, samples - 1);

  const uniforms = lineUniforms(color, fade, returns, legs, gaps, run);
  const material = lineMaterial(uniforms, stencilRef);
  const parts = lineParts(polyline, run, leg, material, segments);
  const mesh = new Object3D();
  mesh.name = 'Path';
  if (parts.length > 0) mesh.add(...parts);

  let returnShown = 1;
  let lastIndex = -1;
  const returnTo = (index: number): void => {
    const i = Math.min(Math.max(0, Math.floor(index)), n - 1);
    const start = returns ? (returns.starts[i] ?? -1) : -1;
    const center = returns?.centers[returns.bodies[i] ?? 0];
    if (!returns || start < 0 || !center) {
      uniforms.uReturn.value.set(-1, 0);
      return;
    }
    const weight = valueAtIndex(returns.fades, index) * returnShown;
    uniforms.uReturn.value.set(start, weight);
    uniforms.uReturnReadable.value.copy(center.readable);
    uniforms.uReturnTrue.value.copy(center.true);
    uniforms.uReturnRadius.value = center.radius;
  };

  // Draw only the parts holding a segment that can show anything, worked out
  // from the values the shader reads now (see segmentsDrawn): after every
  // change to one of them.
  const shown = parts.map(() => true);
  const showParts = (): void => {
    const drawn = segmentsDrawn({
      segments,
      revolutions: run.revolutionsDrawn,
      stays: laps,
      bounds: uniforms.uRunBounds.value,
      holds: uniforms.uRunHold.value,
      revolutionsNow: uniforms.uRevNow.value,
      stayNow: uniforms.uRunNow.value,
      future: uniforms.uFutureFade.value,
      past: uniforms.uPastFade.value,
      gone: uniforms.uGoneFade.value,
      lapShown: uniforms.uLapShown.value,
      whole: uniforms.uWhole.value,
      wholeFuture: uniforms.uWholeFutureFade.value,
      wholeLaps: uniforms.uWholeLaps.value,
      opacity: uniforms.uOpacity.value,
      hidden: uniforms.uHidden.value,
    });
    partsDrawn(drawn, PART_SEGMENTS, shown);
    for (let k = 0; k < parts.length; k += 1) (parts[k] as Mesh).visible = shown[k] === true;
  };

  const lightTo = (index: number): void => {
    lastIndex = index;
    uniforms.uNow.value = index;
    uniforms.uRevNow.value = valueAtIndex(revolutions, index);
    uniforms.uRunNow.value = stayAt(runs, index);
    const way = wayDimming(laps, revolutions, index);
    uniforms.uWay.value.set(way.before, way.dim);
    uniforms.uLapAhead.value = lapAheadShown(runs, revolutions, index);
    // A leg the craft is on, or has just left, shows whole where it meets the orbit.
    const revolutionsNow = uniforms.uRevNow.value;
    for (let k = 0; k < legs.length; k += 1) {
      const orbit = (legs[k] as PathLeg).orbit;
      const bound = orbit ? bounds[orbit.stay] : undefined;
      uniforms.uLegMerge.value[k] =
        orbit && bound ? legMergeShown(orbit.side, revolutionsNow, bound.x, bound.y) : 0;
    }
    returnTo(index);
    showParts();
  };
  showParts();

  return {
    mesh,
    setRenderOrder(order) {
      for (const part of parts) part.renderOrder = order;
    },
    setOpacity(opacity) {
      if (opacity === uniforms.uOpacity.value) return;
      uniforms.uOpacity.value = opacity;
      mesh.visible = opacity > 0.005;
      showParts();
    },
    setLapShown(lapShown) {
      if (lapShown === uniforms.uLapShown.value) return;
      uniforms.uLapShown.value = lapShown;
      showParts();
    },
    setReturnShown(shown) {
      if (shown === returnShown) return;
      returnShown = shown;
      returnTo(lastIndex);
    },
    setWhole(whole) {
      if (whole === uniforms.uWhole.value) return;
      uniforms.uWhole.value = whole;
      showParts();
    },
    setMix(mix) {
      uniforms.uMix.value = mix;
    },
    setTime(t) {
      for (let k = 0; k < legs.length; k += 1) {
        uniforms.uLegTurn.value[k] = (legs[k] as PathLeg).turnAt(t, axis);
        (uniforms.uLegAxis.value[k] as Vector3).fromArray(axis);
      }
      lightTo(sampleIndexAt(times, t));
    },
    setIndex: lightTo,
    setResolution(width, height) {
      uniforms.resolution.value.set(width, height);
    },
    dispose() {
      for (const part of parts) part.geometry.dispose();
      material.dispose();
    },
  };
}

/** The bright ring that stands for an orbit while many revolutions pass in a moment (see stage.ts). */
export interface OrbitRing {
  readonly mesh: Mesh;
  /** Draw it through these points (scene units, x, y, z each; at most `capacity` points) as a closed loop. */
  setPoints(points: Float32Array, count: number): void;
  setOpacity(opacity: number): void;
  setResolution(width: number, height: number): void;
  dispose(): void;
}

/** A closed line of steady on-screen width with soft edges, its points set each frame. */
export function createOrbitRing(color: number, widthPx: number, capacity = 256): OrbitRing {
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(QUAD_INDEX);
  geometry.setAttribute('position', new Float32BufferAttribute(QUAD_POSITIONS, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(QUAD_UVS, 2));
  const positions = new Float32Array((capacity + 1) * 3);
  const buffer = new InstancedInterleavedBuffer(positions, 3, 1);
  buffer.setUsage(DynamicDrawUsage); // rewritten every frame it shows
  geometry.setAttribute('instanceStart', new InterleavedBufferAttribute(buffer, 3, 0));
  geometry.setAttribute('instanceEnd', new InterleavedBufferAttribute(buffer, 3, 3));
  geometry.setAttribute('trueStart', new InterleavedBufferAttribute(buffer, 3, 0));
  geometry.setAttribute('trueEnd', new InterleavedBufferAttribute(buffer, 3, 3));
  const zeros = new InstancedInterleavedBuffer(new Float32Array(capacity + 1), 1, 1);
  geometry.setAttribute('revStart', new InterleavedBufferAttribute(zeros, 1, 0));
  geometry.setAttribute('revEnd', new InterleavedBufferAttribute(zeros, 1, 0));
  geometry.setAttribute('runStart', new InterleavedBufferAttribute(zeros, 1, 0));
  geometry.setAttribute('sampleStart', new InterleavedBufferAttribute(zeros, 1, 0));
  // On no leg: never turned.
  const noLeg = new InstancedInterleavedBuffer(new Float32Array(capacity + 1).fill(-1), 1, 1);
  geometry.setAttribute('legStart', new InterleavedBufferAttribute(noLeg, 1, 0));
  const noShares = new InstancedInterleavedBuffer(new Float32Array(2 * (capacity + 1)), 2, 1);
  geometry.setAttribute('turnStart', new InterleavedBufferAttribute(noShares, 2, 0));
  geometry.setAttribute('turnEnd', new InterleavedBufferAttribute(noShares, 2, 2));
  geometry.instanceCount = 0;

  const material = new ShaderMaterial({
    uniforms: {
      diffuse: { value: new Color(color) },
      linewidth: { value: widthPx },
      resolution: { value: new Vector2(1, 1) },
      uMix: { value: 0 },
      uOpacity: { value: 0 },
      uLegTurn: { value: new Array<number>(MAX_LEGS).fill(0) },
      uLegAxis: { value: Array.from({ length: MAX_LEGS }, () => new Vector3(0, 1, 0)) },
      uLegReadable: { value: Array.from({ length: MAX_LEGS }, () => new Vector3()) },
      uLegTrue: { value: Array.from({ length: MAX_LEGS }, () => new Vector3()) },
      uLegMerge: { value: new Array<number>(MAX_LEGS).fill(0) },
    },
    defines: { RING_CORE: RING_CORE.toFixed(2), MAX_LEGS },
    vertexShader,
    fragmentShader: ringFragmentShader,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.name = 'Orbit ring';
  mesh.visible = false;
  const uniforms = material.uniforms as {
    uOpacity: { value: number };
    resolution: { value: Vector2 };
  };

  return {
    mesh,
    setPoints(points, count) {
      const used = Math.min(count, capacity);
      positions.set(points.subarray(0, used * 3));
      // Close the loop.
      positions[used * 3] = points[0] ?? 0;
      positions[used * 3 + 1] = points[1] ?? 0;
      positions[used * 3 + 2] = points[2] ?? 0;
      buffer.needsUpdate = true;
      geometry.instanceCount = used;
    },
    setOpacity(opacity) {
      uniforms.uOpacity.value = opacity;
      mesh.visible = opacity > 0.01;
    },
    setResolution(width, height) {
      uniforms.resolution.value.set(width, height);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * Keeping a craft's path readable where it goes round and round a body,
 * apart from the scene so the rules can be tested: which stretches of a path
 * are stays in orbit, faded lap by lap (orbitStays; the fading itself is
 * PathFade in path-lines.ts, its distances ORBIT_FADE), which
 * one the craft is in (stayAt), how dim the way in to it is drawn
 * (wayDimming), how bright the lap ahead of the craft (lapAheadShown), how
 * to read a value of the path at a point between two samples
 * (sampleIndexAt, valueAtIndex), and which parts of a line the fade leaves
 * with nothing to show, so they are not drawn at all (segmentsDrawn).
 *
 * Why every stay in orbit fades. The scene's frame turns with the Moon (see
 * src/sim/frames.ts), so each lap of an orbit is drawn a little turned from
 * the one before it, about a degree a lap, and the first laps of a stay can
 * be another shape altogether (Apollo's first two lunar orbits, before the
 * burn that made them round). Drawn all at once, the laps lay side by side
 * as near-copies of the ring the craft was on, and up close, in the ship
 * view, they ran beside the craft and into it: the owner saw "odd yellow
 * lines that connect to the ship". So a stay in orbit shows only the lap
 * through the craft. The way in arrived at the first lap and the way out
 * leaves from the last, which that leaves undrawn, so at the Moon the two
 * are drawn turned to meet the lap drawn now, and the way out of a parking
 * orbit round Earth leaves from where the lap drawn now runs (see
 * path-legs.ts).
 */

import { EARTH_RADIUS, MOON_RADIUS } from '../content/physical-constants';
import type { BodyId } from '../sim/types';
import { smoothstepBetween } from '../sim/vec';

/** A path is low over a body, for its stays in orbit, within this many of the body's radii of its center (see orbitStays). */
export const ORBIT_STAY_RADII = 1.6;

/**
 * The body each sample of a path is low over (see ORBIT_STAY_RADII), or null
 * for neither, from its places at true scale (x, y, z each, in Earth radii
 * about Earth's center) and the Moon's center at true scale.
 */
export function lowOver(
  truePositions: ArrayLike<number>,
  moon: ArrayLike<number>,
): Array<BodyId | null> {
  const n = Math.floor(truePositions.length / 3);
  const [mx, my, mz] = [moon[0] as number, moon[1] as number, moon[2] as number];
  return Array.from({ length: n }, (_, i) => {
    const x = truePositions[3 * i] as number;
    const y = truePositions[3 * i + 1] as number;
    const z = truePositions[3 * i + 2] as number;
    const [dx, dy, dz] = [x - mx, y - my, z - mz];
    if (Math.sqrt(dx * dx + dy * dy + dz * dz) < MOON_RADIUS * ORBIT_STAY_RADII) return 'moon';
    return Math.sqrt(x * x + y * y + z * z) < EARTH_RADIUS * ORBIT_STAY_RADII ? 'earth' : null;
  });
}

/**
 * A stretch of a path that stays low over one body (see orbitStays) is a
 * stay in orbit once it goes round more than this many times. Less is a
 * swing past (Apollo 13 round the Moon), a climb, or a fall to the ground,
 * which are drawn whole.
 */
export const ORBIT_STAY_REVOLUTIONS = 1;

/** Most stays one line fades (path-lines.ts has a slot for each). */
export const MAX_ORBIT_STAYS = 4;

/**
 * A path that goes around a body many times would pile its laps up into a
 * band, each a little turned from the one before (see the head of this
 * file), and up close they run beside the craft as near-copies of the lap it
 * is on. So in each stay in orbit (the whole path of a flight that stays in
 * Earth orbit; a Moon flight's parking orbit and its stay at the Moon) only
 * the lap through the craft is drawn: bright behind it and a little less
 * ahead (see lapAheadShown), both fading out a little under half a lap away,
 * so the two halves meet softly across the orbit from it and
 * read as one loop with the craft on it. Laps older than that, and laps
 * still to come (a first, longer orbit before the burn that rounds it out,
 * too), are not drawn. Revolutions are counted along the path itself, so
 * the fading follows the real period of the orbit flown, and as the clock
 * moves it moves with it: nothing appears or goes at once. Before a stay
 * its first lap shows; after it, its last. At the Moon, where the way in
 * and the way out are drawn turned to meet the lap drawn now (see legsOf in
 * stage.ts and path-legs.ts), the stay's laps run from the burn into orbit to
 * the burn for home, and its first lap and its last show whole there, since a
 * leg may meet them anywhere round. A parking orbit round Earth left for the
 * Moon has its laps up to the burn that leaves it, the way out from there
 * drawn as the rest of the path is, and its first lap whole, as the Moon's is
 * for its way out.
 */
export const ORBIT_FADE = {
  future: [0.35, 0.6],
  past: [0.4, 0.65, 0],
  gone: [0.6, 0.65],
} as const;
/**
 * The journey view draws the whole flight as a small figure, where the laps
 * of a stay lie a pixel or two apart and nothing comes close to the craft,
 * so there the trace stays as bright as it was before the one-lap rule (see
 * JourneyFade in path-lines.ts): every lap flown in the last `laps` at full
 * strength, and a stay's first lap, where the way in joins it; ahead, one
 * lap, dim. Apollo 11's thirty lunar laps lie in one band, but the seventy
 * of Apollo 15 to 17, all drawn, fill the Moon's disc. With it the way in to
 * an orbit is not dimmed, the lines near a body left earlier do not fade on
 * the way home (see showReturns in stage.ts), and a stay's laps stay drawn
 * under its fast-forward ring, so the path flown is bright all along.
 */
export const JOURNEY_ORBIT_FADE = {
  future: [0.4, 1.0],
  laps: 10,
} as const;

/**
 * The stays in orbit along a path, as sample index ranges [first, last]:
 * each run of samples that are `low` over a body (the caller says which)
 * and go round it more than ORBIT_STAY_REVOLUTIONS times, by `revolutions`
 * (flown at each sample, never decreasing). At most MAX_ORBIT_STAYS, the
 * first ones.
 */
export function orbitStays(
  revolutions: ArrayLike<number>,
  low: ArrayLike<boolean>,
): Array<readonly [number, number]> {
  const n = Math.min(revolutions.length, low.length);
  const stays: Array<readonly [number, number]> = [];
  let first = -1;
  for (let i = 0; i <= n && stays.length < MAX_ORBIT_STAYS; i += 1) {
    const inside = i < n && low[i] === true;
    if (inside && first < 0) first = i;
    if (!inside && first >= 0) {
      const last = i - 1;
      const laps = (revolutions[last] as number) - (revolutions[first] as number);
      if (laps > ORBIT_STAY_REVOLUTIONS) stays.push([first, last]);
      first = -1;
    }
  }
  return stays;
}

/**
 * The way in to a stay in orbit (the path from Earth to the Moon, and all
 * before it) is drawn dimmer once the craft has gone round a while, so it
 * does not hang off the lap it is on as a bright tail where it joins it: it
 * dims as the craft goes from WAY_DIM_REVOLUTIONS[0] to [1] revolutions into
 * the stay (as the laps behind it fade), and comes back as it leaves, over
 * WAY_BACK_REVOLUTIONS past the stay's end. How dim is PATH_WAY_OPACITY in
 * config.ts. The way out, still to come, is dim already.
 */
export const WAY_DIM_REVOLUTIONS = [0.4, 0.65] as const;
export const WAY_BACK_REVOLUTIONS = 0.3;

/** How far the way in is dimmed (0 not, 1 fully), and the first sample after it (see wayDimming). */
export interface WayDimming {
  readonly before: number;
  readonly dim: number;
}

/**
 * How the way in is drawn with the craft at a fractional sample index: the
 * samples before the start of the stay it is in, or last left, are dimmed
 * by `dim` (see WAY_DIM_REVOLUTIONS). Nothing is dimmed before the first
 * stay. `revolutions` are those flown at each sample.
 */
export function wayDimming(
  stays: ReadonlyArray<readonly [number, number]>,
  revolutions: ArrayLike<number>,
  index: number,
): WayDimming {
  let k = -1;
  for (let i = 0; i < stays.length; i += 1)
    if ((stays[i] as readonly [number, number])[0] <= index) k = i;
  if (k < 0) return { before: 0, dim: 0 };
  const [first, last] = stays[k] as readonly [number, number];
  const now = valueAtIndex(revolutions, index);
  const start = valueAtIndex(revolutions, first);
  const end = valueAtIndex(revolutions, last);
  const into = smoothstepBetween(
    WAY_DIM_REVOLUTIONS[0],
    WAY_DIM_REVOLUTIONS[1],
    Math.min(now, end) - start,
  );
  const back = smoothstepBetween(0, WAY_BACK_REVOLUTIONS, now - end);
  return { before: first, dim: into * (1 - back) };
}

/**
 * Up close, the lap through the craft is bright behind it and dim ahead, as
 * the rest of the path is, and the dim half read as no orbit at all: a
 * bright tail behind the craft and a faint line ahead. So in the views up
 * close the lap ahead, in the stay in orbit the craft is in, is drawn
 * brighter than the rest of the path still to come (PATH_LAP_AHEAD_OPACITY in
 * config.ts), and the two halves make one loop round the body with the craft
 * on it. It comes in over the first LAP_AHEAD_IN_REVOLUTIONS of a lap into
 * the stay, so it does not brighten in a frame as the craft arrives, and is
 * in by the time the craft is in orbit: on Apollo 11 the stay round Earth
 * begins at liftoff and the craft is 0.07 of a lap into it as it reaches
 * orbit, and 0.13 into the stay at the Moon as it fires into orbit. Along
 * the path it tapers into the way out, dim, over the last
 * LAP_AHEAD_TAPER_REVOLUTIONS of a lap before the stay's end (in the line's
 * shader), so no line steps from bright to dim at a point.
 */
export const LAP_AHEAD_IN_REVOLUTIONS = 0.06;
export const LAP_AHEAD_TAPER_REVOLUTIONS = 0.15;

/**
 * How far the brighter lap ahead is in (0 to 1) with the craft at a
 * fractional sample index (see LAP_AHEAD_IN_REVOLUTIONS): none outside a
 * stay in orbit. `revolutions` are those flown at each sample.
 */
export function lapAheadShown(
  stays: ReadonlyArray<readonly [number, number]>,
  revolutions: ArrayLike<number>,
  index: number,
): number {
  const k = stayAt(stays, index);
  if (k < 0) return 0;
  const first = (stays[k] as readonly [number, number])[0];
  const into = valueAtIndex(revolutions, index) - valueAtIndex(revolutions, first);
  return smoothstepBetween(0, LAP_AHEAD_IN_REVOLUTIONS, into);
}

/**
 * A craft that comes back near a body it left earlier (every flight's return
 * to Earth) flies in past what it drew there on the way out: the climb, the
 * lap kept of its parking orbit, and the leg out, which on Apollo starts over
 * the same ocean the craft comes home to. Up close those lines cross the
 * whole picture, run through the craft and cut across the body. So once the
 * craft is back, the lines of its earlier time near that body are not drawn
 * near it (see returnFade and PathLine's return fade).
 *
 * A sample is near the Moon within RETURN_MOON_ZONE_RADII of the Moon's radii
 * of its center at true scale, and near Earth anywhere else (see returnZone).
 * The zone holds every orbit flown round the Moon (the highest, the first
 * orbit after arrival, reach about 1.18 of its radii), so a craft in lunar
 * orbit never leaves it; leaving it, the craft is on its way home. So a
 * flight's return to Earth begins as it leaves lunar orbit, and the old lines
 * near Earth fade out as it climbs away from the Moon: none at the zone's
 * edge, all of them by RETURN_AWAY_MOON_RADII, and they stay gone all the way
 * in (see returnFade). On the way home into "Letting go of the service
 * module", the Ship view's turn toward its frame at the stop brings Earth
 * into the picture with the craft only about 2 Moon radii out. On the way
 * out, and in lunar orbit, nothing fades.
 */
export const RETURN_MOON_ZONE_RADII = 1.3;
export const RETURN_AWAY_MOON_RADII = 6;

/** Which body's neighbourhood a place `moonRadii` of the Moon's radii from its center is in: 2 the Moon's, 1 Earth's (see RETURN_MOON_ZONE_RADII). */
export function returnZone(moonRadii: number): number {
  return moonRadii < RETURN_MOON_ZONE_RADII ? 2 : 1;
}

/**
 * For each sample, the first sample of the stretch near one body that it is
 * in, when the path was near that body before that stretch began (a return);
 * otherwise -1 (a first visit, or near neither). `near` says which body each
 * sample is near: 0 neither, any other number a body.
 */
export function returnStarts(near: ArrayLike<number>): Int32Array {
  const n = near.length;
  const out = new Int32Array(n).fill(-1);
  const left = new Set<number>();
  let body = 0;
  let start = 0;
  for (let i = 0; i < n; i += 1) {
    const here = near[i] as number;
    if (here !== body) {
      if (body !== 0) left.add(body);
      body = here;
      start = i;
    }
    if (here !== 0 && left.has(here)) out[i] = start;
  }
  return out;
}

/**
 * How far the return fade is in, 0 to 1, for a craft `moonRadii` of the
 * Moon's radii from its center on a return to the body whose `zone` it is in
 * (see returnZone). To Earth, by its climb away from the Moon: from none at
 * the Moon's zone edge to all of it at RETURN_AWAY_MOON_RADII and beyond,
 * eased out over the distance's logarithm, so most of it goes while the craft
 * is still near the Moon (half of it by about 2 Moon radii). To the Moon (no
 * flight comes back to it), across its way in from the zone's edge to just
 * over its surface.
 */
export function returnFade(zone: number, moonRadii: number): number {
  if (zone === 2) return 1 - smoothstepBetween(1.1, RETURN_MOON_ZONE_RADII, moonRadii);
  const span = Math.log(RETURN_AWAY_MOON_RADII / RETURN_MOON_ZONE_RADII);
  const t = Math.min(1, Math.max(0, Math.log(moonRadii / RETURN_MOON_ZONE_RADII) / span));
  return 1 - (1 - t) * (1 - t);
}

/** Which of `stays` (sample index ranges, as orbitStays gives them) a fractional sample index is in, or -1 for none. */
export function stayAt(stays: ReadonlyArray<readonly [number, number]>, index: number): number {
  return stays.findIndex(([first, last]) => index >= first && index <= last);
}

/**
 * Index position of mission time t along the samples: i + fraction when t
 * lies between sample i and i + 1; -1 before the first; the last index after.
 */
export function sampleIndexAt(times: ArrayLike<number>, t: number): number {
  const n = times.length;
  if (n === 0 || t < (times[0] as number)) return -1;
  if (t >= (times[n - 1] as number)) return n - 1;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((times[mid] as number) <= t) lo = mid;
    else hi = mid;
  }
  const a = times[lo] as number;
  const b = times[hi] as number;
  return lo + (b > a ? (t - a) / (b - a) : 0);
}

/** The value of a per-sample array at a fractional sample index (clamped to the ends). */
export function valueAtIndex(values: ArrayLike<number>, index: number): number {
  const n = values.length;
  if (n === 0) return 0;
  if (index <= 0) return values[0] as number;
  if (index >= n - 1) return values[n - 1] as number;
  const i = Math.floor(index);
  const a = values[i] as number;
  const b = values[i + 1] as number;
  return a + (b - a) * (index - i);
}

/*
 * Which parts of a line can show anything. A ship's line is drawn one
 * segment (sample i to sample i + 1) at a time, and a segment costs about
 * the same to draw whether its pixels show or the shader throws them all
 * away; in a stay in orbit nearly every lap is thrown away (only the lap
 * through the craft shows), so a long flight paid for its whole path every
 * frame: Gemini 7's line is about 21,000 segments, for the one lap it shows.
 * So a line is drawn in parts (see PathLine in path-lines.ts), and a part
 * none of whose segments can show is not drawn at all (segmentsDrawn).
 */

/**
 * A line, or a stretch of it, less opaque than this is taken to show nothing:
 * half the opacity under which the line's shader throws a pixel away (0.01),
 * to be sure.
 */
export const HIDDEN_ALPHA = 0.005;

/**
 * Segments kept drawn at each end of a stretch that segmentsDrawn leaves
 * out, so rounding never cuts a pixel that shows: the shader holds
 * revolutions and now in 32-bit numbers, and blends them across each
 * segment.
 */
export const DRAWN_MARGIN_SEGMENTS = 4;

/**
 * In the journey view, the laps flown before JourneyFade's `laps` go over
 * this much of a lap (see path-lines.ts), so the oldest lap drawn ends
 * softly. Not over much more: the line draws each pixel once, oldest
 * first, so where the fading lap lies on newer ones it dims them too.
 */
export const WHOLE_EDGE_REVOLUTIONS = 0.03;

/** A pair of values, as a shader's vec2 (three's Vector2 is one). */
interface Pair {
  readonly x: number;
  readonly y: number;
}

/**
 * The fade in force on a line, as its fragment shader reads it (see
 * path-lines.ts): each field is the value of the uniform or attribute named,
 * so what is left out follows the fade the shader draws, whatever the view.
 */
export interface FadeInForce {
  /** The line's segments, its instances (fewer than its samples less one when a hidden stretch ends it). */
  readonly segments: number;
  /** Revolutions flown at each sample (revStart and revEnd). */
  readonly revolutions: ArrayLike<number>;
  /** The stays in orbit, in order along the path, as the sample ranges drawn lap by lap, [first, last] (runStart; see lapsAndLegs in path-legs.ts). */
  readonly stays: ReadonlyArray<readonly [number, number]>;
  /** Each stay's revolutions at its first and last sample (uRunBounds). */
  readonly bounds: ArrayLike<Pair>;
  /** Whether each stay holds its first lap whole (x) and its last (y), 1 or 0 (uRunHold; see lapsAndLegs in path-legs.ts). */
  readonly holds: ArrayLike<Pair>;
  /** Revolutions flown where the line is lit up to (uRevNow). */
  readonly revolutionsNow: number;
  /** The stay the line is lit up to, or -1 (uRunNow). */
  readonly stayNow: number;
  /** uFutureFade, uPastFade and uGoneFade (see PathFade in path-lines.ts). */
  readonly future: Pair;
  readonly past: Pair & { readonly z: number };
  readonly gone: Pair;
  /** How much the stay the line is lit up to shows under its fast-forward ring (uLapShown). */
  readonly lapShown: number;
  /** How far the line is drawn as the journey view's figure of the whole flight, 0 to 1 (uWhole). */
  readonly whole: number;
  /** The journey view's fade ahead (uWholeFutureFade) and the laps it keeps behind (uWholeLaps; see JourneyFade in path-lines.ts). */
  readonly wholeFuture: Pair;
  readonly wholeLaps: number;
  /** The whole line's opacity (uOpacity). */
  readonly opacity: number;
  /** Stretches of fractional sample index another ship's line draws, (x, y) each; unused ones lie before the path (uHidden). */
  readonly hidden: ArrayLike<Pair>;
}

/**
 * The segments of a line that can show anything, as ranges [first, last]
 * in order along it; every other segment is certain to have every pixel
 * thrown away by the line's fragment shader. This mirrors that shader's fade
 * (path-lines.ts) and must be changed with it: what it leaves out is
 *
 * - the whole line, faded below HIDDEN_ALPHA;
 * - in a stay in orbit, up close, laps more than `future.y` revolutions
 *   ahead of now, and more than `gone.y` behind (or `past.y`, when the laps
 *   behind dim to nothing), now held to the stay's ends, as the shader
 *   counts;
 * - in the journey view's figure of the whole flight (`whole`), laps more
 *   than `wholeFuture.y` ahead and more than `wholeLaps` and
 *   WHOLE_EDGE_REVOLUTIONS behind, but for the stay's first lap where no
 *   way in is turned to meet the lap drawn now (a stay holding its last lap
 *   whole has one); while the line is between the two, what either can show
 *   is drawn;
 * - either way, a stay that holds its first lap whole reaches ahead at
 *   least to that lap's end while now is less than `future.y` from it, and
 *   one that holds its last lap reaches back at least to that lap's start
 *   once now is less than the laps behind reach from it;
 * - the stay the line is lit up to while its fast-forward ring stands for
 *   it, faded below HIDDEN_ALPHA (see setLapShown), up close: the journey
 *   view keeps it under the ring;
 * - a stretch another ship's line draws.
 *
 * The rest of what the shader does only dims, or (the return fade) hides by
 * distance from a body, which a check per part cannot know cheaply: those
 * segments are drawn, and the shader throws away what it should, as before.
 * Each stretch left out keeps `margin` segments drawn at each end.
 */
export function segmentsDrawn(
  fade: FadeInForce,
  margin = DRAWN_MARGIN_SEGMENTS,
): Array<[number, number]> {
  const last = fade.segments - 1;
  if (last < 0 || fade.opacity < HIDDEN_ALPHA) return [];
  let drawn: Array<[number, number]> = [];
  // Outside the stays nothing fades; in each, the laps either side of now.
  let next = 0;
  fade.stays.forEach(([stayFirst, stayLast], k) => {
    const start = Math.max(0, stayFirst);
    const end = Math.min(last, stayLast);
    if (start > end) return;
    if (next < start) drawn.push([next, start - 1]);
    next = Math.max(next, end + 1);
    drawn.push(...lapsDrawn(fade, k, start, end, margin));
  });
  if (next <= last) drawn.push([next, last]);
  // The shader throws away a pixel strictly inside a hidden stretch, so a
  // segment from i to i + 1 goes when i is past the stretch's start and
  // i + 1 short of its end.
  for (let h = 0; h < fade.hidden.length; h += 1) {
    const { x, y } = fade.hidden[h] as Pair;
    drawn = without(drawn, Math.floor(x) + 1 + margin, Math.ceil(y) - 2 - margin);
  }
  return joined(drawn);
}

/**
 * The segments of stay `k` (segments `start` to `end`) that can show
 * anything, as ranges in order (none for none): a segment runs from
 * revolutions[i] to revolutions[i + 1], and shows only where some of that
 * lies within the reach of now of a fade that can show (see segmentsDrawn).
 * The shader draws the stay at
 *
 *   opacity * mix(lapShown, 1, whole) * mix(upClose, journey, whole)
 *
 * at most (lapShown only in the stay the line is lit up to), each of
 * upClose and journey at most 1: so where each of its two terms is under
 * HIDDEN_ALPHA, the pixel is under twice that, and thrown away.
 */
function lapsDrawn(
  fade: FadeInForce,
  k: number,
  start: number,
  end: number,
  margin: number,
): Array<[number, number]> {
  const underRing = k === fade.stayNow ? fade.lapShown + (1 - fade.lapShown) * fade.whole : 1;
  const most = fade.opacity * underRing;
  if (most < HIDDEN_ALPHA) return [];
  const bound = fade.bounds[k];
  if (!bound) return [[start, end]];
  const now = Math.min(Math.max(fade.revolutionsNow, bound.x), bound.y);
  // Up close, laps behind go by `behind` back: dimmed to nothing, or gone.
  const behind = fade.past.z < HIDDEN_ALPHA ? Math.min(fade.past.y, fade.gone.y) : fade.gone.y;
  // How much farther ahead and back the stay's first and last laps, held whole, reach.
  const hold = fade.holds[k];
  const ahead = (hold?.x ?? 0) * Math.max(0, bound.x + 1 - now - fade.future.y);
  const back = (hold?.y ?? 0) * Math.max(0, now + 1 - bound.y - behind);
  const out: Array<[number, number]> = [];
  /** The segments from the first whose end is more than `from` to the last whose start is less than `to`, in revolutions. */
  const reach = (from: number, to: number): void => {
    const first = firstAbove(fade.revolutions, from, start + 1, end + 1) - 1 - margin;
    const lastShown = firstAtLeast(fade.revolutions, to, start, end) - 1 + margin;
    const range: [number, number] = [Math.max(start, first), Math.min(end, lastShown)];
    if (range[0] <= range[1]) out.push(range);
  };
  if (most * (1 - fade.whole) >= HIDDEN_ALPHA)
    reach(now - behind - back, now + fade.future.y + ahead);
  if (most * fade.whole >= HIDDEN_ALPHA) {
    // The stay's first lap, where the way in joins it, unless that way is turned to meet the lap
    // drawn now; then the laps flown lately.
    reach(-Infinity, bound.x + 1 - (hold?.y ?? 0));
    reach(now - fade.wholeLaps - WHOLE_EDGE_REVOLUTIONS - back, now + fade.wholeFuture.y + ahead);
  }
  return joined(out.sort((a, b) => a[0] - b[0]));
}

/** The first index from `from` to `to` whose value is above `value` (to + 1 for none), in a never-decreasing array. */
function firstAbove(values: ArrayLike<number>, value: number, from: number, to: number): number {
  let lo = from;
  let hi = to + 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((values[mid] as number) > value) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** The first index from `from` to `to` whose value is `value` or more (to + 1 for none), in a never-decreasing array. */
function firstAtLeast(values: ArrayLike<number>, value: number, from: number, to: number): number {
  let lo = from;
  let hi = to + 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((values[mid] as number) >= value) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** Ranges [first, last] with `from` to `to` taken out of them (nothing when from > to). */
function without(
  ranges: Array<[number, number]>,
  from: number,
  to: number,
): Array<[number, number]> {
  if (from > to) return ranges;
  const out: Array<[number, number]> = [];
  for (const [first, last] of ranges) {
    if (last < from || first > to) {
      out.push([first, last]);
      continue;
    }
    if (first < from) out.push([first, from - 1]);
    if (last > to) out.push([to + 1, last]);
  }
  return out;
}

/** Ranges in order, with those that touch or overlap made one. */
function joined(ranges: Array<[number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const [first, last] of ranges) {
    const previous = out[out.length - 1];
    if (previous && first <= previous[1] + 1) previous[1] = Math.max(previous[1], last);
    else out.push([first, last]);
  }
  return out;
}

/**
 * Which parts of a line to draw, into `shown` (one entry per part, each
 * part `partSegments` segments, the last perhaps fewer): those holding any
 * segment of `ranges` (see segmentsDrawn).
 */
export function partsDrawn(
  ranges: ReadonlyArray<readonly [number, number]>,
  partSegments: number,
  shown: boolean[],
): void {
  shown.fill(false);
  for (const [first, last] of ranges) {
    const to = Math.min(shown.length - 1, Math.floor(last / partSegments));
    for (let k = Math.max(0, Math.floor(first / partSegments)); k <= to; k += 1) shown[k] = true;
  }
}

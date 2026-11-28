import {
  AmbientLight,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  MathUtils,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Sprite,
  SpriteMaterial,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Director, Player, ViewInsets } from '../app/contract';
import { homeView, nearestView } from '../app/views';
import { EARTH_MEAN_RADIUS_KM, EARTH_RADIUS, MOON_RADIUS } from '../content/physical-constants';
import { elapsedToSeconds, type ElapsedTime, type EventView, type Mission } from '../content/types';
import type { LeftBehind, VehicleChange } from '../content/vehicle-types';
import {
  approachesAtEvents,
  closesToDocked,
  partsFromDocked,
  type FlightPath,
  type Phase,
  type ShipTrack,
} from '../sim';
import { smoothstepBetween } from '../sim/vec';
import {
  AMBIENT_INTENSITY,
  BODY_VIEW_ANGLE_DEG,
  CAMERA_FOV,
  CAMERA_MOVE_MS,
  CAMERA_TURN_DEG_PER_S,
  JOURNEY_ELEVATION_DEG,
  MAX_DISTANCE,
  MIN_DISTANCE_FACTOR,
  MOON_DISTANCE,
  PORTRAIT_MAX_FOV,
  PORTRAIT_MIN_HORIZONTAL_FOV,
  REFRAME_MS,
  SHIP_AMBIENT_INTENSITY,
  SHIP_COLORS,
  SHIP_SUN_INTENSITY,
  SUN_INTENSITY,
  TRANSITION_MS,
  type ScaleMode,
} from './config';
import { createEarth, type Earth } from './earth';
import {
  closedLapStart,
  FAST_FORWARD_GLIDE_LAP_SECONDS,
  FAST_FORWARD_HANDBACK_SECONDS,
  FAST_FORWARD_ON_LAP_SECONDS,
  glideRevolutions,
  handBackEases,
  handBackOpacity,
  HANDBACK_SWITCH,
  heldLap,
  indexAtValue,
  inFastForward,
  lapsOnItsOwn,
  lapsRound,
  lastPassage,
  ringHeadingAt,
  ringPointAt,
  seedShare,
  stepHandBack,
  writeLap,
  type LapCount,
  type LapPath,
} from './fast-forward';
import {
  aimAt,
  bodyTop,
  calmestWay,
  carriedUp,
  carriedUpAt,
  carryPose,
  carryUp,
  clockJumped,
  easeMove,
  fitAcross,
  fitDistance,
  interpolatePose,
  keepBodyUp,
  moveDuration,
  moveShare,
  partTurn,
  seenAt,
  swingAround,
  swingBodyOf,
  type CameraPose,
  type ClearArea,
  type ClockReading,
  type OrientedPose,
  type SphereLike,
  type Spot,
  type SwingWay,
} from './framing';
import { farApart, handOverStep, waitsOnPad } from './handover';
import { calmFits, leaveForStop } from './leave-time-lapse';
import { createMarkers, type MarkerPoint, type MarkerSet } from './markers';
import { createMoon, type Moon } from './moon';
import {
  orbitStays,
  returnFade,
  returnStarts,
  returnZone,
  sampleIndexAt,
  valueAtIndex,
} from './path-fade';
import {
  earthTurn,
  lapsAndLegs,
  legTurn,
  MAX_LEGS,
  splashWeights,
  turnedPlace,
  VERTICAL,
  type LapsAndLegs,
  type StayOrbit,
} from './path-legs';
import {
  createOrbitRing,
  createPathLine,
  type PathLeg,
  type PathLegs,
  type PathReturns,
  type OrbitRing,
  type PathFade,
  type PathLine,
} from './path-lines';
import type { SceneBox, SceneReport } from './report';
import { closeUpAtCut, closeUpAtRest, stepCloseUp, turnForWalk, walkAtStop } from './spacewalk';
import { createStarfield, type Starfield } from './stars';
import {
  appearsBeside,
  ARRIVAL_SEEN_LEVEL,
  clearingStep,
  dipsWithPartner,
  hiddenByOutline,
  outlineMeters,
  pairedRoundMoment,
  pairFace,
  releaseAfter,
  ridesPartner,
} from './station-pair';
import { chooseTextureTier, loadStageTextures, type TextureTier } from './textures';
import { easeInOutCubic, Tween } from './tween';
import {
  buildFleet,
  type Fleet,
  type LeftBehindModel,
  type PoseContext,
  type ShipFace,
  type ShipModel,
  type ShipPose,
} from './vehicles';
import { webGL2Available } from './webgl';

export interface StageOptions {
  /** The flight path, from buildFlightPath. */
  path: FlightPath;
  /** The mission clock; the scene draws the mission at `player.time`. */
  player: Player;
  /** The mission, for its events. */
  mission: Mission;
  /** Cited moments at which each ship changes shape. */
  vehicle: readonly VehicleChange[];
  /** Cited parts that stay behind (for Apollo 11, Eagle's descent stage at Tranquility Base). */
  leftBehind: readonly LeftBehind[];
  onContextLost(): void;
  onContextRestored(): void;
}

/** Thrown when the browser cannot create a WebGL 2 context. */
export class WebGLUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('WebGL 2 is not available', { cause });
    this.name = 'WebGLUnavailableError';
  }
}

/** What a ship is to the story. */
type ShipRole = 'main' | 'lander' | 'target';

/**
 * A ship's role: main is the crew's spacecraft for the whole flight; a
 * lander carries crew away and back (Apollo's lunar module); a target is
 * a vehicle the main ship meets (an Agena, or another Gemini). Read from
 * the flight plan; a plan that leaves it out makes the first ship the main
 * one and any other a target.
 */
function roleOf(track: ShipTrack, index: number): ShipRole {
  const role = (track as { readonly role?: unknown }).role;
  if (role === 'main' || role === 'lander' || role === 'target') return role;
  return index === 0 ? 'main' : 'target';
}

/** A camera pose to fill in, with up along +Y. */
const orientedPose = (): OrientedPose => ({
  position: new Vector3(),
  target: new Vector3(),
  up: new Vector3(0, 1, 0),
});

/** A ship pose to fill in, heading along +X with up along +Y. */
const shipPose = (): ShipPose => ({
  exists: false,
  position: new Vector3(),
  forward: new Vector3(1, 0, 0),
  up: new Vector3(0, 1, 0),
});

const phaseStart = (phase: Phase): number => elapsedToSeconds(phase.start.value);
const phaseEnd = (phase: Phase): number => elapsedToSeconds(phase.end.value);

/** A capsule's splashdown: when its entry began, and when it came down on the sea (see splashOf). */
interface Splash {
  readonly entry: number;
  readonly time: number;
}

/**
 * Where a ship's path ends on the sea after its entry, as every Gemini's and
 * Apollo 8's and 10's does (the other Apollo paths end at the splashdown):
 * the capsule floats there, turning with Earth, until the path ends. Not a
 * launch pad: a path begins with its liftoff.
 */
function splashOf(track: ShipTrack): Splash | null {
  const last = track.phases[track.phases.length - 1];
  const before = track.phases[track.phases.length - 2];
  if (last?.kind !== 'surface' || last.body !== 'earth' || !before) return null;
  if (before.kind !== 'entry' && !(before.kind === 'descent' && before.body === 'earth'))
    return null;
  return { entry: phaseStart(before), time: phaseStart(last) };
}

const MAX_PIXEL_RATIO = 2;
const CAMERA_FAR = 2000;
const STAR_SPHERE_RADIUS = 900;
/** The atmosphere shell is slightly larger than the globe. */
const EARTH_FRAME_RADIUS = EARTH_RADIUS * 1.02;
/** Keep the camera at least this far outside a body's surface, as a radius multiple. */
const SURFACE_CLEARANCE = 1.03;
/** Arrow-key turn per press, in radians, and zoom factor per +/- press. */
const KEY_ROTATE_STEP = Math.PI / 36;
const KEY_ZOOM_STEP = 1.15;
/**
 * How quickly the ship view turns with the ship, and eases its distance, in
 * seconds; and the fastest it turns to do so, in degrees a second. The chase
 * is carried around a body with the ship (see followChase), so these apply
 * only to the rest of its turning: the ship's up changing between a body's
 * vertical and ecliptic north, a change of heading, a new ship followed.
 */
const CHASE_TURN_SECONDS = 0.7;
const CHASE_TURN_MAX_DEG_PER_S = 30;
/**
 * The fastest the chase is carried around a body with its ship, in degrees a
 * second: a lap in eight seconds. At normal speed a ship drawn at its true
 * place now goes round no faster than once in 20 seconds (18 degrees a
 * second; see FAST_FORWARD_ON_LAP_SECONDS in fast-forward.ts), so this only
 * binds when something plays an open swing faster than the story clock does
 * (the tour's hurry as a ship arrives at the Moon, or at Earth before
 * entry): the chase then lets the ship fall behind rather than whirling
 * with it.
 */
const CHASE_CARRY_MAX_DEG_PER_S = 45;
const CHASE_DISTANCE_SECONDS = 0.8;
/**
 * A craft whose direction from its body's center turns less than this, in
 * radians, across a jump of the clock rests where it was (see followChase).
 */
const CHASE_SAME_SPOT_RAD = 1e-5;
/**
 * With a tour's stop ahead (see expectStop), over the trip's last
 * CHASE_STOP_SECONDS the chase heads for its frame and distance at the stop,
 * easing in and out over that time, so it is there as the clock stops:
 * trailing its craft's heading, it went on turning after the clock had
 * stopped (up to 2.8 s at 25 degrees a second on the way into "Parachutes
 * open").
 */
const CHASE_STOP_SECONDS = 3;
/**
 * A turn the chase still has to make to its frame at the stop that would
 * take longer than CHASE_STOP_SECONDS at this many degrees a second, on
 * average, starts that much sooner (at the trip's start at the soonest): on
 * the way home into "Letting go of the service module" the frame had to turn
 * 171 degrees after 10 s, 164 of them in 7 s as the craft came in to Earth
 * (its up from ecliptic north to Earth's vertical, its heading from toward
 * Earth to along its orbit), and the picture rolled at up to 30 degrees a
 * second. Such a long turn is planned one way round from the frame the chase
 * had as it began (see headForStop): eased in and out, its peak is about half
 * as fast again as this. Not while the craft circles its body, where it may
 * go into fast forward and the steady view comes first.
 */
const CHASE_STOP_DEG_PER_S = 12;

/** The ship view's chase as it will be at a later moment (see Stage.chaseAtTime). */
interface ChaseLater {
  /** The camera's pose then. */
  pose: OrientedPose;
  /** The chase's frame then (see Stage.chaseFrameFor). */
  frame: Quaternion;
  /** How far it stands off then, before the chase's zoom (see Stage.chaseAutoDistance). */
  distance: number;
}

/**
 * A stop a tour's trip will bring the clock to, told by the tour (see
 * Stage.expectStop): its mission time, when it will be there (in frame time,
 * performance.now's clock), and how long the calm move from the steady view
 * to the chase there takes (NaN until worked out).
 */
interface StopAhead {
  at: number;
  endMs: number;
  needMs: number;
  /** How long that move's turn and roll alone need at the calm limits, with no bound (see Stage.calmRollMs). */
  rollMs?: number;
  /** When the chase began to head for the stop, in frame time (see Stage.headForStop). */
  fromMs?: number;
  /**
   * For a long turn to the stop (see CHASE_STOP_DEG_PER_S), the chase's frame
   * as it began, and the turn from it to the frame at the stop, kept one way
   * round from frame to frame.
   */
  startFrame?: Quaternion;
  turn?: Quaternion;
}
/**
 * The ship view's up is a body's vertical within the first of these heights
 * above it (in its radii) and ecliptic north beyond the second, so the
 * horizon is level near a body (see chaseUpWeights). The change between the
 * two is spread over the story clock: each moment takes the most a ship's
 * height gives within CHASE_UP_STORY_SECONDS either side of it, averaged over
 * as long again either side, so a ship that comes in to a body and goes
 * around it at once (Apollo's arrival at the Moon takes two and a half story
 * seconds) rolls the picture over about ten, all before it is in orbit,
 * and one that leaves rolls it after, never while it circles the body.
 * CHASE_UP_SAMPLES heights a side, each way, are taken.
 */
const CHASE_UP_RADII = [1.5, 5] as const;
const CHASE_UP_STORY_SECONDS = 4;
const CHASE_UP_SAMPLES = 4;
/**
 * A ship going nearly straight up (a rocket rising from the pad) has hardly
 * any heading across its up: while less than this share of its travel is
 * across it, the ship view heads where the path turns to over the next
 * CHASE_AHEAD_SECONDS of mission time instead, so the camera does not swing
 * round the rocket as it pitches over.
 */
const CHASE_HEADING_SHARE = 0.5;
const CHASE_AHEAD_SECONDS = [60, 120, 240, 480] as const;
/** How quickly the picture slides when the interface changes size, in seconds. */
const OFFSET_SECONDS = 0.12;
/** Where the ship view's camera sits, in the ship's frame: behind (-x), above (+y), to the side (+z). */
const CHASE_OFFSET = new Vector3(-0.72, 0.34, 0.6).normalize();
/** The ship being followed in the ship view is drawn this much larger (more for a flight that stays in Earth orbit, where the ships meet up close). */
const SUBJECT_SCALE = 1.35;
const ORBIT_SUBJECT_SCALE = 5;
/**
 * Back near a body it left earlier, what a craft drew near it before goes
 * from the picture within RETURN_GONE_RADII[0] of the body's radii of its
 * center and shows whole beyond RETURN_GONE_RADII[1] (see returnStarts in
 * path-fade.ts), so the way out does not cross the way in up close, and no
 * line stops with a hard end. Not in the journey view, whose whole-flight
 * figure keeps every line; the change between views takes RETURN_VIEW_SECONDS.
 */
const RETURN_GONE_RADII = [3, 8] as const;
const RETURN_VIEW_SECONDS = 0.6;
/**
 * A path that goes around a body many times would pile its laps up into a
 * band, each a little turned from the one before (see path-fade.ts), and up
 * close they run beside the craft as near-copies of the lap it is on. So
 * in each stay in orbit (the whole path of a flight that stays in Earth
 * orbit; a Moon flight's parking orbit and its stay at the Moon) only the
 * lap through the craft is drawn: bright behind it and a little less ahead
 * (see lapAheadShown in path-fade.ts), both fading out a little under half
 * a lap away, so the two halves meet softly across the orbit from it and
 * read as one loop with the craft on it. Laps older than that, and laps
 * still to come (a first, longer orbit before the burn that rounds it out,
 * too), are not drawn. Revolutions are counted along the path itself, so
 * the fading follows the real period of the orbit flown, and as the clock
 * moves it moves with it: nothing appears or goes at once. Before a stay
 * its first lap shows; after it, its last. At the Moon, where the way in
 * and the way out are drawn turned to meet the lap drawn now (see legsOf and
 * path-legs.ts), the stay's laps run from the burn into orbit to the burn
 * for home, and its first lap and its last show whole there, since a leg
 * may meet them anywhere round.
 */
const ORBIT_FADE = {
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
 * the way home (see showReturns), and a stay's laps stay drawn under its
 * fast-forward ring, so the path flown is bright all along.
 */
const JOURNEY_ORBIT_FADE = {
  future: [0.4, 1.0],
  laps: 10,
} as const;
/** A path is low over a body, for its stays in orbit, within this many of the body's radii of its center (see orbitStays). */
const ORBIT_STAY_RADII = 1.6;
/*
 * In the ship view, another ship that is not paired with the followed one
 * (not docked, not keeping station, not about to dock) would be drawn as a
 * tiny model beside it when far off: a toy at its feet. Beyond
 * COMPANION_MODEL_M meters its model fades out, and by COMPANION_MARKER_M it
 * is a small dot of its color instead, COMPANION_MARKER_PX across. Closer
 * (just after undocking), both models show.
 */
const COMPANION_MODEL_M = 300;
/** The pointer toward a followed ship out of the Earth or Moon view: its size, and how far in from the clear area's edge, in CSS pixels. */
const POINTER_PX = 16;
const POINTER_INSET_PX = 22;
/** A part left behind is labeled when the camera is closer than the first, fading out by the second, in Moon radii. */
const LABEL_NEAR_MOON_RADII = [1.4, 2.2] as const;
/** The room between the parts at a site and the first label under them, in CSS pixels, and how long a label takes to fade in or out, in seconds. */
const LABEL_GAP_PX = 8;
const LABEL_FADE_SECONDS = 0.5;
/** How near its opacity a label's fade ends (see updateLabels). */
const LABEL_FADE_DONE = 0.004;
/**
 * A lander lifting off a body leaves part of itself at its site: its descent
 * stage, and on the later flights a rover. A smaller craft is drawn larger for
 * its size (see SIZE_EXPONENT in vehicles.ts), so at its own scale the ascent
 * stage, and the parts left with it, which share that scale, are drawn about
 * twice as large as the whole lander was: on the page turn from "Moonwalk
 * ends" to "Liftoff from the Moon" the lander doubled in size at once. So for
 * LIFTOFF_GROW_STORY_SECONDS of story time from liftoff the ascent stage grows,
 * eased, from the scale the whole lander was drawn at to its own, by the story
 * clock (so a page turn to the liftoff finds it at the whole lander's scale,
 * and it grows only as the clock runs), and for LIFTOFF_SIZE_STORY_SECONDS
 * everything at the site is drawn at the ascent stage's scale as drawn; after
 * that each takes its own, which is the ascent stage's (see updateFleet).
 */
const LIFTOFF_GROW_STORY_SECONDS = 1.2;
const LIFTOFF_SIZE_STORY_SECONDS = 1.5;
const COMPANION_MARKER_M = 1500;
const COMPANION_MARKER_PX = 9;
/** Story seconds over which a ship's line fades out once its path has ended (see fadeEndedPaths). */
const PATH_END_FADE_STORY_SECONDS = 1.5;
/*
 * Fast forward: on a long flight the story clock can carry a craft around
 * its body several times a second. Drawn at its true place, the model would
 * whirl around the orbit, and the ship view with it. So such a craft is
 * shown by a bright ring in its color, its orbit, with its model standing in
 * for it on the ring (below), never left half faded:
 *
 * - It is replaced once it goes around its body (on screen, at the pace the
 *   clock runs now) faster than once in FAST_FORWARD_ON_LAP_SECONDS (20), and
 *   drawn again once it slows to less than once in
 *   FAST_FORWARD_OFF_LAP_SECONDS (24); see fast-forward.ts. A slower lap
 *   stays a model the camera follows: either side of an event the story
 *   clock plays a low orbit at about one lap in 30 to 40 seconds.
 * - Only while its path around now is a closed lap of its body, flown round
 *   that body all the way (see closedLapStart): a craft leaving orbit,
 *   arriving, climbing from the surface, or coasting between Earth and the
 *   Moon is drawn however fast it goes, so a ring never has a chord or a
 *   spoke across it.
 * - Never while it is docked to another craft (drawn as part of it) or
 *   standing on a surface, and never with the clock stopped: then the model
 *   is at its true place.
 * - The ring fades in and out over FAST_FORWARD_CROSSFADE_SECONDS, and the
 *   craft's own line gives way to it in the stay in orbit it is in, so the
 *   ring is the one curve drawn round the body for that craft (see
 *   updateTrail).
 *
 * The stand-in. The owner found craft going round the Moon or Earth "still
 * too fast", and proposed "cheating a bit ... similar to how we do when the
 * spacecraft travels to the moon". The scene already cheats on size and
 * distance so things can be seen (craft are drawn far larger than life; see
 * the True scale switch); this cheats on pace the same way. While a craft is
 * in fast forward its model stays drawn, but not at its true place, which
 * races round the body: it glides round the ring at one steady, calm pace in
 * real time (see FAST_FORWARD_GLIDE_LAP_SECONDS in fast-forward.ts) while the
 * clock races. It sets off from the craft's true place as fast forward
 * begins, at about the pace the craft was going round then, so nothing
 * jumps; it sits on the ring as drawn, at either scale, heading the way the
 * craft flies and upright over the body, as a craft in orbit is drawn.
 * Everything that places or shows the model (hidden behind a body or not,
 * its glow, its dot, a pair drawn round it, the pointer to it, how far its
 * line is lit) goes by where it is drawn (see drawnOf and updateTrail); the
 * camera and the framing go by the true place.
 *
 * The hand-back. When fast forward ends, the ring fades out and the model
 * goes back to its true place with a short dissolve (see
 * FAST_FORWARD_HANDBACK_SECONDS): it fades out where it stood in and fades
 * in at its true place, moving while nothing is drawn, so it is never seen
 * to jump; one already close to its true place eases across instead. After
 * a seek of more than a moment the stand-in begins again at once at the true
 * place for the new time; a smaller one (a tour settling onto its stop)
 * leaves it gliding. Under reduced motion there is no stand-in: the model
 * gives way to the ring, which stands alone, and nothing glides.
 *
 * Each craft in fast forward has its own ring and its own stand-in. The
 * followed craft's turns on the "Fast forward" mark (with the laps it has
 * really flown, see Stage.fastForwardLaps) and the ship view's steady view
 * of the body with the orbit in frame, which come and go more slowly
 * (FAST_FORWARD_SECONDS).
 */
const FAST_FORWARD_CROSSFADE_SECONDS = 0.3;
/**
 * The followed craft's fast-forward level (0 to 1, easing toward 1 or 0 over
 * FAST_FORWARD_SECONDS of real time, at once on a jump or under reduced
 * motion) at which the interface is told fast forward is on, and off again
 * (see Stage.fastForward). The ship view moves to its steady view as the
 * interface is told it is on, and back to the chase as it is told it is off,
 * one camera move each way (see updateCamera).
 */
const FAST_FORWARD_ON = 0.6;
const FAST_FORWARD_OFF = 0.3;
const FAST_FORWARD_SECONDS = 0.45;
/** Subscribers hear of the followed craft's laps in fast forward at most this often, in milliseconds (see Stage.fastForwardLaps). */
const LAPS_NOTIFY_MS = 250;
/**
 * The steady view looks at the ring from the direction the chase looks at its
 * craft from, raised or lowered to between these many degrees above the plane
 * of the orbit (see updateFastView). The chase looks from about 37 degrees;
 * lowered to 28, its ring is still open, and the move back to a craft that
 * has gone far round its ring rolls a fifth less (the roll a move round the
 * body's axis needs grows with the height it looks from).
 */
const FAST_VIEW_ELEVATION_DEG = [20, 28] as const;
/**
 * A calm move, into or out of the ship view's steady view (see calmMs): it
 * swings round the body as any move between two views of it does, but its
 * up is carried along with its line of sight, so the picture rolls only as
 * one even roll that makes up what that leaves, no faster than
 * CALM_ROLL_DEG_PER_S (a working figure: the eye picks out a roll from about
 * 20 degrees a second). It turns no faster than CALM_TURN_DEG_PER_S (check.py
 * marks 60), lets the body's share of the picture change by no more than
 * CALM_SHARE_PER_S a second (it marks a rise of 30 points within a second as
 * a swell) and never lets it cover more than CALM_SHARE_MOST, unless an end
 * does; and it takes up to CALM_MOVE_MAX_MS for that. Of the ways round the
 * body (see SwingWay), the one that can take least time is taken: for a craft
 * that has gone half way round its ring or more, the long way round, which
 * turns further but hardly rolls.
 */
const CALM_ROLL_DEG_PER_S = 18;
const CALM_TURN_DEG_PER_S = 55;
const CALM_SHARE_PER_S = 0.25;
const CALM_SHARE_MOST = 0.68;
const CALM_MOVE_MAX_MS = 6000;
/** Eased steps at which calmMs measures a way. */
const CALM_SAMPLES = 48;
/** The steady view: this many degrees off the orbit's axis, toward the ship, when the camera gives no direction to look from. */
const FAST_FORWARD_TILT_DEG = 52;
/**
 * A ring's width in CSS pixels (solid across about a path line's width, see
 * createOrbitRing) and its opacity. It is drawn in its craft's own color and
 * as boldly as the lap of the line it stands in for, so the trace carries on
 * through a time-lapse: drawn lighter and thinner, nearly white, it read as
 * a different, faint thing, and over the Moon was barely seen.
 */
const FAST_FORWARD_RING_PX = 4;
const RING_OPACITY = 1;
/** Points along a ring. */
const RING_POINTS = 192;
/**
 * How quickly a ring eases to its craft's new orbit, in seconds of real time:
 * after a burn, and as the lap it is held to drifts from one lap to the next
 * (see heldLap). The owner asked for a ring that holds still; one that must
 * change takes a second or two to, never a frame or two.
 */
const RING_SETTLE_SECONDS = 0.6;
/**
 * A craft that goes behind Earth or the Moon fades out over this many
 * seconds of real time, and fades in as it comes out, rather than vanishing
 * or appearing at the limb in one frame.
 */
const HIDDEN_FADE_SECONDS = 0.25;
/**
 * A seek of more than this many story seconds puts every craft straight
 * into its new look (size, parachutes, fast forward). A smaller one, such as
 * the tour's last settle onto a stop, eases as playing does.
 */
const LEAP_STORY_SECONDS = 0.3;
/*
 * A spacewalk: the ship view draws the followed craft close up from its
 * hatch opening to its closing (ShipModel.hatchOpen: an astronaut outside
 * or standing in the hatch, or the hatch open with no one out), so the open
 * hatch, the figure and its tether can be seen, and eases back when the
 * hatch is shut. The craft and the figure then reach this share of the clear
 * area's smaller side from the middle of the view, framed alike through the
 * whole spacewalk (ShipModel.frameSpacewalks). The camera stays where it is,
 * so near Earth the horizon stays in frame. How far it is drawn so, and
 * when, is in spacewalk.ts (stepCloseUp; SPACEWALK_SECONDS there).
 */
const SPACEWALK_REACH_SHARE = 0.4;
/** The ship view's camera during a spacewalk, in the ship's frame (as CHASE_OFFSET): a little behind and above, mostly to the side. */
const SPACEWALK_VIEW = new Vector3(-0.3, 0.32, 0.9).normalize();
/**
 * The turn from the chase's usual direction to SPACEWALK_VIEW. A spacewalk
 * turns the chase's direction by it, as far as the close-up is drawn (see
 * destinationOffset), and the chase's own direction is read back without it
 * (see readChase). Eased toward SPACEWALK_VIEW as a fixed direction, the
 * camera's place was read back into the chase's direction every frame, so
 * the turn compounded into a burst (up to 137 degrees a second) and the ship
 * view kept the spacewalk's view for the rest of the flight.
 */
const SPACEWALK_TURN = new Quaternion().setFromUnitVectors(CHASE_OFFSET, SPACEWALK_VIEW);
/**
 * On a tour's trip to a stop where the craft followed is on a spacewalk
 * (its hatch open), the close-up comes in from this many seconds before
 * the clock stops, as the chase turns to its frame at the stop
 * (CHASE_STOP_SECONDS), so the two are one move and both at rest as the
 * clock stops. Begun once the clock had stopped, it swung the picture at up
 * to 137 degrees a second.
 */
const SPACEWALK_STOP_SECONDS = CHASE_STOP_SECONDS;
/**
 * ... and is all there this many seconds before the clock stops, so the
 * model's own easing to its size (vehicles.ts, SIZE_SMOOTHING_SECONDS) is
 * done by then too: ending as the clock stopped, the craft went on growing
 * by about an eighth for a second after.
 */
const SPACEWALK_SETTLE_SECONDS = 0.5;
/** The Earth view of an Earth-orbit flight looks at the orbit from this many degrees off its axis, toward the ship. */
const ORBIT_VIEW_TILT_DEG = 70;
/** A ship this many body radii up (or less) counts as near that body for the Earth and Moon views. */
const NEAR_BODY_RADII = 4;
/**
 * A tall, narrow picture is narrower than the low orbits around Earth or the
 * Moon, and a craft on one would spend seconds off its sides. There, the
 * Earth and Moon views stand back far enough that the orbits fit across it
 * (see orbitReach): those of every craft near the body, within
 * LOW_ORBIT_RADII body radii of its center, over LOW_ORBIT_WINDOW_SECONDS of
 * mission time either side of the moment framed (about an orbit), with
 * LOW_ORBIT_EDGE_PX clear at each side: room for a craft at the edge of the
 * orbit and another drawn beside it (two craft parting are drawn at least
 * PAIR_GAP_MIN_PX apart). Only a picture whose clear area is taller than it
 * is wide stands back so; a wide one (any desktop window) fits them anyway
 * and keeps its framing.
 */
const LOW_ORBIT_RADII = 1.7;
const LOW_ORBIT_WINDOW_SECONDS = 5400;
const LOW_ORBIT_EDGE_PX = 80;
/**
 * A camera move whose ends are closer than this share of the distance it
 * looks from (and whose ups turn less than as many radians) is no move: about
 * a pixel at most, so it is made at once and `moving` never says otherwise.
 */
const SAME_POSE_SHARE = 1e-3;
/**
 * A change of view that would fly a long way is made as a dissolve instead:
 * the picture fades out over DISSOLVE_OUT_MS, the camera is put in the new
 * view, and the picture fades back in over DISSOLVE_IN_MS, starting from the
 * first frame drawn there (so a slow first frame of a new close view does not
 * eat the fade). Flown, the tour's opening from the welcome's overview down to
 * the rocket on its pad swept the picture round at 200 degrees a second, and
 * Earth swelled from a few hundredths of the screen to most of it within a
 * second. A move is that long when the camera's distance to what it looks at
 * changes by more than FAR_ZOOM times (the journey view's diagram to a craft
 * close up, or back), or what it looks at moves more than FAR_TRAVEL times the
 * farther of the two distances (to a craft on the far side of a body). Moves
 * between the Earth, Moon and ship views, which change distance less, still
 * fly.
 */
const DISSOLVE_OUT_MS = 350;
const DISSOLVE_IN_MS = 650;
const FAR_ZOOM = 20;
const FAR_TRAVEL = 4;
/**
 * Leaving the ship view's steady view for a tour's stop ahead, the calm move
 * sets off while the craft still races round its ring, and so cannot keep it
 * in sight (see setOffForStop). On Apollo 11's way into "Burn toward the
 * Moon" and "Heading home" it lost the craft for about three seconds: its
 * model came back at its true place behind the body, then off the bottom of
 * the screen, then under the card, while the picture rolled 21 to 25 degrees
 * a second. So the move is planned and tried first: with the clock taken to
 * run evenly to the stop, the craft's place at each of CUT_SAMPLES moments of
 * the move, from when its model would be drawn there again (no longer in fast
 * forward), is seen from the move's camera there. Off the screen, under the
 * card or behind a body (see seenFrom) for more than CUT_LOST_MS in all, the
 * move is not flown: the steady view holds, and as the craft stops racing
 * (its stand-in fading out, see the hand-back), the picture dissolves to the
 * chase of the craft at its true place, which then travels with it to the
 * stop (see headForStop).
 */
const CUT_SAMPLES = 40;
const CUT_LOST_MS = 500;
/**
 * A camera move swings around Earth or the Moon (see swingAround) when the
 * points it looks at, at both ends, are within this many of the body's
 * radii of its center; or when flying straight would take it past a body
 * closer than either end (see divesPast); or when only one end looks there
 * and the other is a wider view from farther off with the body in sight
 * (the journey view, to or from the Earth or Moon view or a craft near
 * either). Otherwise (between Earth and the Moon, or in open space) the
 * camera flies straight across. See swingBodyOf.
 */
const SWING_REACH_RADII = 3;
/** Room kept at the edges of the journey view for a spacecraft model, in CSS pixels. */
const JOURNEY_EDGE_PX = 38;
/** Longest a spacecraft model may look in the journey view, and how far it may reach from its point on the path, in CSS pixels. */
const JOURNEY_SHIP_MAX_PX = 48;
const JOURNEY_SHIP_REACH_PX = JOURNEY_EDGE_PX - 2;
/** In the journey view a part left behind is drawn smaller than the spacecraft. */
const JOURNEY_LEFT_BEHIND_MAX_PX = 30;
/** Room kept between a spacecraft model and the edge of the clear area in the other views, in CSS pixels. */
const SHIP_EDGE_PX = 28;
/** In the Earth view, keep the camera at least this many degrees off the line behind Earth from the Moon. */
const EARTH_VIEW_MOON_CLEARANCE_DEG = 50;
/**
 * The ship view moves the camera when the ship it follows changes to one at
 * least this far away, in Earth radii. To one far off (see
 * HANDOVER_FAR_RADII in handover.ts) it dissolves rather than flies, and on
 * a tour's trip it changes on the way to the stop (see handsOverForStop).
 */
const HANDOVER_DISTANCE = 0.02;
/** Meters per scene unit (one Earth mean radius). */
const METERS_PER_UNIT = EARTH_MEAN_RADIUS_KM * 1000;
/*
 * Two ships that dock (the main ship and a target): at these scales the
 * real distances between them are far too small to see, so the models
 * would sit on top of each other. In the ship view the target is drawn at
 * least a model's length from the main ship, along the line between them.
 * From the moment the main ship is alongside (station keeping) until
 * docking, and just after undocking, in every view, the target is drawn
 * where it would be docked plus a little room (swinging there over the top
 * just before station keeping), and both share the docked pair's scale, so
 * at docking they meet as they are drawn docked.
 *
 * Two ships keeping station without docking (a `station` phase, or a
 * rendezvous past its `alongside` time with no docking after it): one stays
 * where it is (the ship the story follows), and the other is drawn a little
 * off its nose, turned to face it nose to nose (for the lunar module, its
 * top), at one scale. All of this is illustration.
 */
/** Room drawn between the two, in CSS pixels: from the first when side by side, up to the second; PAIR_GAP_DISTANCE_M sets how fast it grows with their real distance. */
const PAIR_GAP_MIN_PX = 34;
const PAIR_GAP_MAX_PX = 84;
const PAIR_GAP_DISTANCE_M = 2000;
/** Story seconds over which the target swings to its docking side before station keeping. */
const PAIR_ARRANGE_STORY_SECONDS = 1.5;
/**
 * Keeping station without docking, the two are drawn this many lengths of
 * the shorter craft apart (at least PAIR_GAP_MIN_PX), so they read as two
 * spacecraft, not one about to dock; and the pair is drawn small enough to
 * reach no farther than this share of the clear area's smaller side from
 * the ship that stays put. Both are illustration (the real gaps were tens
 * of feet).
 */
const STATION_GAP_LENGTHS = 0.9;
/**
 * Keeping station, the two share the larger one's scale, but are drawn
 * larger where that would show the smaller one at less than this share of
 * its own size. Eagle's ascent stage is under a quarter of Columbia's length:
 * at Columbia's scale it would be a speck beside it, closing in to dock and
 * docked. A whole lunar module, or a Gemini beside an Agena, is not affected.
 */
const PAIR_SMALL_SHARE = 0.5;
/**
 * Parting from docked, that gap opens over this many story seconds, so the
 * two are seen to part at any pace of the clock (in lunar orbit it can run
 * many mission minutes a second). It is open
 * sooner when the first event after the parting, or the end of the station
 * keeping, comes first, so a stop there shows the two apart.
 */
const STATION_OPEN_STORY_SECONDS = 1.5;
/** Mission seconds over which that gap closes before docking, when the station keeping plays for less than PAIR_CLOSE_STORY_SECONDS (see pairNow). */
const STATION_CLOSE_MISSION_SECONDS = 120;
const STATION_FIT_SHARE = 0.45;
const PAIR_CLOSE_STORY_SECONDS = 1.5;

/** Vertical field of view for a screen shape; wider on tall screens. */
function fieldOfViewFor(aspect: number): number {
  const minHorizontal = MathUtils.degToRad(PORTRAIT_MIN_HORIZONTAL_FOV);
  const vertical = MathUtils.radToDeg(2 * Math.atan(Math.tan(minHorizontal / 2) / aspect));
  return MathUtils.clamp(vertical, CAMERA_FOV, PORTRAIT_MAX_FOV);
}

/** Whether a mesh with this material shows at all: not hidden, and not faded (almost) out. */
function isDrawn(material: Material | Material[]): boolean {
  const list = Array.isArray(material) ? material : [material];
  return list.some((one) => one.visible && (!one.transparent || one.opacity > 0.05));
}

/** `value` moved toward `target` by at most `step`, without passing it. */
function stepToward(value: number, target: number, step: number): number {
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step);
}

/**
 * Turn the chase's frame `frame` toward `target` as the chase eases over
 * `seconds`: over about CHASE_TURN_SECONDS, never faster than
 * CHASE_TURN_MAX_DEG_PER_S (see followChase).
 */
function easeChaseTurn(frame: Quaternion, target: Quaternion, seconds: number): void {
  const rest = frame.angleTo(target);
  if (rest > 1e-9) {
    const eased = rest * (1 - Math.exp(-seconds / CHASE_TURN_SECONDS));
    const step = Math.min(eased, MathUtils.degToRad(CHASE_TURN_MAX_DEG_PER_S) * seconds);
    frame.slerp(target, step / rest);
  }
}

/** The two turns OrbitControls keeps between the camera's up and the world's up (its own `_quat` and `_quatInverse`). */
interface OrbitUpTurns {
  /** From the camera's up to the world's up. */
  toWorldUp: Quaternion;
  /** The way back. */
  fromWorldUp: Quaternion;
}

/** The orbit controls' two turns (see setCameraUp), or null when this three.js version does not have them. */
function orbitUpTurns(controls: OrbitControls): OrbitUpTurns | null {
  if (!('_quat' in controls) || !('_quatInverse' in controls)) return null;
  const { _quat: toWorldUp, _quatInverse: fromWorldUp } = controls;
  if (!(toWorldUp instanceof Quaternion) || !(fromWorldUp instanceof Quaternion)) return null;
  return { toWorldUp, fromWorldUp };
}

/** Per-ship state for the current frame. */
interface ShipState extends ShipPose {
  readonly id: string;
  readonly role: ShipRole;
  readonly color: number;
  readonly track: ShipTrack;
  /** Its liftoff from Earth, if it has one: the time and the pad on the globe (globe-local). */
  launch: { time: number; local: Vector3 } | null;
  /** Revolutions flown around the nearer body at each sample of its path (see revolutionsOf), and the sample times. */
  revolutions: Float64Array | null;
  times: Float64Array | null;
  /** Its path and those revolutions, for finding a closed lap (see closedLapStart). */
  lap: LapPath | null;
  /** For a lander: the times it docks with another ship; it is followed only while apart on its way to one. */
  dockings: readonly number[];
  /** True while it is in fast forward: its ring drawn, its model a stand-in on it (see FAST_FORWARD_CROSSFADE_SECONDS). */
  fast: boolean;
  /** How far its ring has come in, 0 (none) to 1 (the ring); under reduced motion, how far its model has given way to it. */
  crossFade: number;
  /**
   * True while its model is a stand-in on its ring, not at its true place
   * (see the fast-forward block): from the moment it goes into fast forward
   * until the hand-back moves the model to its true place.
   */
  standIn: boolean;
  /** Laps the stand-in has glided since it began (never decreasing while it stands in); NaN while there is none. */
  glide: number;
  /** Where the stand-in is drawn this frame. */
  readonly standInPose: ShipPose;
  /** Where on its ring the stand-in began (a share of a lap), its pace then (laps a second), and the real seconds since. */
  glideFrom: number;
  glideStartRate: number;
  glideSeconds: number;
  /** From the ring's point where the stand-in began to the craft's true place then (see seedShare). */
  readonly glideSeed: Vector3;
  /** The hand-back under way, 0 to 1 (NaN when none is), and whether it eases across rather than dipping (see HANDBACK_EASE_DEG). */
  handBack: number;
  handBackEases: boolean;
  /** True while its line is lit up to its stand-in rather than to now (see updateTrail). */
  trailLagged: boolean;
  /** Its fast-forward level for the camera and the interface, 0 to 1 (see FAST_FORWARD_ON). */
  fastForward: number;
  /** Its ring, the points it is drawn through now and those it eases toward, and its body's center. */
  ring: OrbitRing | null;
  readonly ringNow: Float32Array;
  readonly ringWanted: Float32Array;
  readonly ringCenter: Vector3;
  /** Where round its body (in revolutions flown) the craft was as its ring came in, which the ring is held to (see heldLap); NaN before. */
  ringAnchor: number;
  /** How far it is in sight, 0 (behind Earth or the Moon) to 1 (see HIDDEN_FADE_SECONDS); NaN while it does not exist. */
  seen: number;
}

/** Where a ship is and which way it goes at a mission time a view is framed for (see Stage.posesAt). */
interface FramePose {
  exists: boolean;
  readonly position: Vector3;
  readonly forward: Vector3;
}

/**
 * Two ships keeping station without docking, from `from` to `to` (mission
 * time). `anchor` stays where it is; `mover` is drawn beside it.
 */
interface StationSpan {
  readonly anchor: ShipState;
  readonly mover: ShipState;
  readonly from: number;
  readonly to: number;
  /** True when the two were docked just before (they part from docked) or dock just after (they close in). */
  readonly opens: boolean;
  readonly closes: boolean;
  /** Parting from docked: the mission time by which the gap is open at the latest (the first event after `from`, or `to`). */
  readonly openBy: number;
  /**
   * The mover arrives on its own: the two were not docked before, do not dock
   * after, are both drawn as craft of their own as it begins, and are not
   * already side by side in another span. As the pair forms, a mover still
   * nearer than its resting place appears there (see appearsBeside).
   */
  readonly arrives: boolean;
}

/** One key for two ships, whichever order they come in. */
function pairKey(a: { readonly id: string }, b: { readonly id: string }): string {
  return a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
}

/** The pair of ships drawn apart this frame, if any. */
interface PairNow {
  readonly anchor: ShipState;
  readonly mover: ShipState;
  /** How far the mover is set out in its place, 0 to 1, and the room between the two in CSS pixels. */
  readonly arranged: number;
  readonly gapPixels: number;
  /** A docking or undocking with the main ship (drawn as before docking), or station keeping (face to face). */
  readonly moment: PairMoment | null;
  /** Station keeping: how much of the full gap is drawn, 0 to 1 (less just after undocking and just before docking). */
  readonly opening: number;
  /**
   * The mission time whose shapes set the pair's faces and scale: now, or,
   * for two that have just docked, the moment before they did, so the
   * docked pair stays where and as large as the two were drawn meeting.
   */
  readonly shapesAt: number;
  /**
   * Station keeping: the mission time the pair began to form. A craft that
   * turns end for end after it keeps the side its partner sits on (see
   * pairFace). Infinity for a docking or undocking, whose side is the dock.
   */
  readonly since: number;
  /** Station keeping that the mover arrives at on its own (see StationSpan.arrives), still forming. */
  readonly arriving: boolean;
  /**
   * A docking or undocking with every moment of the two past, once they have
   * let go after the last one: how far the target has gone over to being
   * drawn as a craft in no pair, 0 to 1 (see releaseAfter), so it is not cut
   * off as the pair ends. 0 for any other pair.
   */
  readonly release: number;
}

/** A docking or an undocking of a target ship with the main ship. */
interface PairMoment {
  /** Mission time. */
  readonly time: number;
  /** The main ship's docked shape (index in its model), and the target's own shape next to the moment. */
  readonly docked: number;
  readonly alone: number;
  /** Along the main ship's travel, from its point on the path to the target's when docked, in meters. */
  readonly contact: number;
}

interface Pairing {
  readonly target: ShipState;
  readonly targetModel: ShipModel;
  readonly moments: readonly PairMoment[];
  /** When the main ship was alongside the target before docking (its rendezvous phase's `alongside`), if published. */
  readonly alongside: number | undefined;
}

/** A cited landing site, relative to the Moon's center, and the lander's facing there. */
interface LandingSite {
  readonly offset: Vector3;
  readonly front: Vector3;
}

/**
 * The 3D scene: Earth, the Moon, the stars, and a mission's flight drawn at
 * the mission clock's time, with the camera views the interface asks for
 * (only those the mission offers, see app/views.ts).
 * Create it with `Stage.create`, then `await stage.load(...)`, then `start()`.
 */
export class Stage implements Director {
  readonly textureTier: TextureTier;

  private readonly path: FlightPath;
  private readonly player: Player;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  /** Spacecraft are drawn in a second pass on top, so they are never buried in a body they are drawn larger than. */
  private readonly shipScene = new Scene();
  private readonly camera: PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly sun = new DirectionalLight(0xffffff, SUN_INTENSITY);
  private readonly shipSun = new DirectionalLight(0xffffff, SHIP_SUN_INTENSITY);

  private earth: Earth | null = null;
  private moon: Moon | null = null;
  private stars: Starfield | null = null;
  private lines: PathLine[] = [];
  /** Each ship's dot for the ship view when it is far from the followed ship (see COMPANION_MODEL_M). */
  private companionMarkers: Sprite[] = [];
  private dotMap: CanvasTexture | null = null;
  /** Each ship's line. */
  private readonly lineOf = new Map<ShipState, PathLine>();
  private eventMarkers: MarkerSet | null = null;
  /** Earth's turn at a mission time, as the globe takes it (see earthTurn in path-legs.ts). */
  private readonly earthAngles = {
    axisAngle: (t: number) => this.path.earthAxisAngle(t),
    spinAngle: (t: number) => this.path.earthSpinAngle(t),
  };
  /**
   * The event markers on a leg drawn turned (see path-legs.ts), which turn
   * with it: each one's index, its turn (an event on the sea after
   * splashdown, Earth's own since the event), how much of it the marker
   * takes, and its place on the path as flown, readable and true.
   */
  private turnedMarkers: Array<{
    index: number;
    leg: PathLeg;
    weight: number;
    readable: number[];
    true: number[];
  }> = [];
  private earthSites: MarkerSet | null = null;
  private moonSites: MarkerSet | null = null;
  private readonly moonAnchor = new Group();
  /** Each lander's landing site on the Moon (it does not change with the scale), by ship id. */
  private readonly landings = new Map<string, LandingSite>();
  private readonly sitePosition = new Vector3();
  private readonly siteUp = new Vector3();
  private fleet: Fleet | null = null;

  /* Clock and scale. */
  private mode: ScaleMode = 'readable';
  private mix = 0;
  private mixTween: Tween | null = null;
  private shownTime = Number.NaN;
  private shownMix = Number.NaN;
  /** The clock as last heard from (see noteClock), and whether it has jumped since the last frame. */
  private clockSeen: ClockReading;
  private clockJump = false;
  /** How far the clock jumped, in story seconds, since the last frame (the largest jump, if several). */
  private clockLeap = 0;
  private readonly eventSeconds: number[];
  private currentEvent = -2;

  /* Ships, in flight plan order. */
  private readonly ships: ShipState[];
  private readonly main: ShipState;
  private followed: ShipState;
  /** Target ships that dock with the main ship, and when. */
  private pairings: Pairing[] = [];
  /** Ships keeping station with each other without docking, and when. */
  private stations: StationSpan[] = [];
  /**
   * The two ships of each span one arrives at on its own (see
   * StationSpan.arrives, pairKey). Away from their pair, neither is drawn
   * while its place on screen lies within the other's outline when that
   * other is the one followed (see hiddenByOutline).
   */
  private readonly arrivalPairs = new Set<string>();
  /** For each pair forming now about a mover appearing beside the other, whether it fades out at its own place first (see clearingStep). */
  private readonly arrivalClears = new Map<string, boolean>();
  /**
   * The ship view's steady view while the followed craft is in fast forward
   * (see FAST_FORWARD_ON): `on` while the camera rests there or is on its way
   * there; where it looks from (a direction from the body's center, and a
   * distance), and its up, chosen as it starts (see updateFastView) and
   * turned only by the visitor.
   */
  private readonly fastView = {
    on: false,
    center: new Vector3(),
    radius: 1,
    direction: new Vector3(0, 0, 1),
    up: new Vector3(0, 1, 0),
    distance: 1,
    /** How far the camera is into the steady view, 0 (the chase) to 1, for the scene's checks (the animation-review probe reads it). */
    level: 0,
  };
  /** True while cameraTween is a move into or out of the steady view, which the visitor cannot cut short. */
  private fastMove = false;
  /** How far the camera move under way has got, 0 to 1, eased. */
  private tweenProgress = 0;
  /** Where a ship's model is drawn this frame (a target may be moved apart from the main ship). */
  private readonly drawnPose: ShipPose = {
    exists: false,
    position: new Vector3(),
    forward: new Vector3(1, 0, 0),
    up: new Vector3(0, 1, 0),
  };
  /** Where each ship's model was drawn this frame, for its dot (see updateFleet). */
  private readonly modelPlaces: Vector3[];
  /** A pair's anchor and mover riding along with the other's stand-in (see pairPose). */
  private readonly pairPoses: readonly [ShipPose, ShipPose] = [shipPose(), shipPose()];
  /** A craft standing on its pad before its path begins (see drawOnPad), and scratch for its turn. */
  private readonly padPose: ShipPose = shipPose();
  private readonly padUp = new Vector3();

  /* Views and camera. */
  private viewNow: EventView;
  /** True for a flight that stays in Earth orbit: its Earth view frames Earth and every orbit. */
  private readonly orbitMission: boolean;
  /** Set by setView; the framing waits a frame so any seek made with it is in place. */
  private pendingView: 'tween' | 'instant' | null = 'instant';
  /** The mission time setView asked the pending view to be framed for, if not now. */
  private pendingAt: number | null = null;
  /** The mission time the Earth or Moon view was last framed for, which a change of layout keeps (see refitOffset). */
  private framedAt = 0;
  /**
   * A move into the ship view framed for a later moment (setView's `at`):
   * that time while the clock is on its way there, and the ship followed
   * then, when it is not the one followed now. The camera heads for that
   * ship as it will be with the clock stopped there, so it chases it without
   * the steady fast-forward view (see updateCamera) until the clock stops or
   * gets there.
   */
  private chaseAt: number | null = null;
  private chaseOverride: ShipState | null = null;
  /** The chased ship as it will be at chaseAt (see chaseSubject). */
  private readonly chaseAtPose: ShipPose = {
    exists: true,
    position: new Vector3(),
    forward: new Vector3(1, 0, 0),
    up: new Vector3(0, 1, 0),
  };
  /** Every ship at a mission time a view is framed for (see posesAt), and the Sun's direction then. */
  private readonly framePoses: FramePose[];
  private readonly frameSun = new Vector3(1, 0, 0);
  private readonly frameDirection = new Vector3();
  private cameraTween: Tween | null = null;
  /** True while cameraTween is a move the `moving` getter reports (not a refit after a change of layout). */
  private cameraMove = false;
  /**
   * While a camera move keeps the chased ship in sight (see startTween):
   * where it was seen as the move set off, and where it is seen at the
   * move's end and on the way, as Spots.
   */
  private keepSight = false;
  /** Which way round the swing under way goes, chosen as it sets off (see calmestWay), and the ways it can. */
  private swingWay: SwingWay = { longArc: false, longTwist: false, twist: Number.NaN };
  private readonly swingWays: readonly SwingWay[] = [
    this.swingWay,
    { longArc: false, longTwist: true, twist: Number.NaN },
    { longArc: true, longTwist: false, twist: Number.NaN },
    { longArc: true, longTwist: true, twist: Number.NaN },
  ];
  private readonly sightFrom: Spot = { x: 0, y: 0 };
  private readonly sightTo: Spot = { x: 0, y: 0 };
  private readonly sightNow: Spot = { x: 0, y: 0 };
  /**
   * While a move into or out of the steady fast-forward view keeps its body
   * up in the picture (see keepBodyUp): how high the body's top edge was as
   * the move set off.
   */
  private keepBody = false;
  private bodyTopFrom = Number.NaN;
  /** True while the move under way is a calm one (see calmMs), its up carried along as calmUp has it. */
  private calmMove = false;
  private readonly calmUp = carriedUp();
  /** True once the calm move under way has carried its up (see carryCalmUp). */
  private calmCarried = false;
  /** True while movePose is asked for a calm move's pose with the swing's own up, to carry the up along it. */
  private rawPose = false;
  private readonly calmPose = orientedPose();
  private readonly calmLook = new Vector3();
  private readonly calmNext = new Vector3();
  /**
   * How long the way round the last calm move planned (see calmMs) needs for
   * its turn and roll alone at the calm limits, in milliseconds, with no
   * bound: NaN when no way keeps the body small enough in the picture. A move
   * between the steady view and the chase on a tour's trip is flown only where
   * that fits (see leaveForStop).
   */
  private calmRollMs = Number.NaN;
  /** The chase as it will be at a tour's stop (see expectStop and leavesForStop). */
  private readonly stopLater: ChaseLater = {
    pose: orientedPose(),
    frame: new Quaternion(),
    distance: 0,
  };
  private readonly nowPose = orientedPose();
  /** The stop a tour's trip will bring the clock to, if the tour said (see expectStop). */
  private stopAhead: StopAhead | null = null;
  /** The chase's own frame and distance under the last frame's turn toward a stop (see headForStop). */
  private readonly chaseOwnFrame = new Quaternion();
  private chaseOwnDistance = 0;
  private chaseHeading = false;
  /** True while the move under way heads for a fixed end, the chase as it will be at chaseAt (see setOffForStop). */
  private fixedEnd = false;
  /** True from a move with a fixed end until the clock reaches chaseAt: the camera holds at that end. */
  private holdRest = false;
  /**
   * The move under way's destination as it set off, with its chased ship,
   * and whether that destination moves on as the move goes (the chase of a
   * ship the clock is carrying along; see destinationAhead). planTo and
   * planEndShip are where the plan puts the destination and its ship at the
   * move's end, and planShip the ship on the way (see planMove).
   */
  private readonly destinationStart = orientedPose();
  private readonly shipStart = new Vector3();
  private destinationMoves = false;
  private readonly planTo = orientedPose();
  private readonly planShip = new Vector3();
  private readonly planEndShip = new Vector3();
  /** Where a move whose end moves on the way heads for, frame by frame (see endAhead). */
  private readonly endPose = orientedPose();
  private readonly endShip = new Vector3();
  /** What `moving` said when subscribers last heard. */
  private movingShown = false;
  private readonly tweenFrom = orientedPose();
  private readonly tweenTo = orientedPose();
  private readonly tweenPose = orientedPose();
  /** Where the current view's camera rests this frame (see settledPose). */
  private readonly restPose = orientedPose();
  private readonly upTurn = new Quaternion();
  private readonly upStep = new Quaternion();
  private readonly worldUp = new Vector3(0, 1, 0);
  /** Camera offset from the anchor once settled (world space), for the Earth, Moon, and journey views. */
  private readonly settledOffset = new Vector3(0, 0, 10);
  /** The scale mix the camera move under way is heading for. */
  private tweenMix = 0;
  /** True once the person moves the camera themselves after a framing. */
  private userMovedCamera = false;
  /** True while the stage itself runs the controls (see handleControlChange). */
  private updatingControls = false;
  /** Ship view: the smoothed ship frame, the camera's direction in it, and its distance. */
  private readonly chaseFrame = new Quaternion();
  private readonly chaseDirection = CHASE_OFFSET.clone();
  private chaseZoom = 1;
  private chaseDistance = 1;
  private chaseReady = false;
  private readonly chaseForward = new Vector3(1, 0, 0);
  /** How far the chase's up is each body's vertical (see chaseUpWeights), and the ship's height weights it averages. */
  private readonly upWeights = { earth: 0, moon: 0 };
  private readonly upEarth = new Float64Array(4 * CHASE_UP_SAMPLES + 1);
  private readonly upMoon = new Float64Array(4 * CHASE_UP_SAMPLES + 1);
  /**
   * True from a jump of the clock that left the chased craft resting where it
   * was (a tour's page turn on the Moon) until it moves: the chase holds the
   * frame it had, so the picture stays as it was (see followChase).
   */
  private chaseHeld = false;
  /** True while a label fades in or out, which takes frames of its own (see updateLabels). */
  private labelsFading = false;
  /** How much of the return fade the lines show, 0 to 1 (see showReturns). */
  private returnShown = 1;
  /** Where the chased ship was around its body last frame, to carry the chase around with it (see followChase). */
  private readonly chaseRadial = {
    ship: null as ShipState | null,
    body: 'earth' as 'earth' | 'moon',
    direction: new Vector3(),
  };
  /** Where the ship view's camera was last drawn from, to draw only when it moves. */
  private readonly lastChasePosition = new Vector3(Infinity, 0, 0);
  private readonly lastChaseTarget = new Vector3();
  private readonly lastChaseUp = new Vector3();

  /* Interface insets and the picture's offset. */
  private insets: ViewInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  private readonly clear: ClearArea = { width: 1, height: 1 };
  private offsetTarget = { x: 0, y: 0 };
  private offsetNow = { x: 0, y: 0 };
  private cssWidth = 1;
  private cssHeight = 1;

  /* Journey framing: path samples at readable and true scale. */
  private readonly journeyPoints: { readable: Float32Array; true: Float32Array };
  private readonly journeyCenter = { readable: new Vector3(), true: new Vector3() };

  /* Loop. */
  private reducedMotion = false;
  private running = false;
  /** Frames drawn since start(): a view asked for before the first is put there at once, unseen, as the canvas fades in. */
  private framesSinceStart = 0;
  /**
   * A dissolve to a new view (see DISSOLVE_OUT_MS): fading out to the cut, or
   * in after it; when its phase began, in frame time (NaN until the first
   * frame of the new view is drawn); and the mission time the view is framed for.
   * `handOver`: the mission time of a tour's stop whose craft the cut hands the
   * chase to (see handsOverForStop), or null.
   */
  private dissolve: {
    phase: 'out' | 'in';
    fromMs: number;
    at: number;
    chase: boolean;
    handOver: number | null;
  } | null = null;
  /** True when the followed ship has just changed to one far from the one chased: the move there dissolves (see noteHandOver). */
  private farHandOver = false;
  /**
   * The craft the ship view was handed to early (see handOverEarly): while it
   * is still the one chased, it is the ship view's subject, drawn larger, and
   * the one it was handed from is drawn as any other craft is.
   */
  private earlySubject: ShipState | null = null;
  private readonly handOverHere = new Vector3();
  private readonly handOverThere = new Vector3();
  /** True while the steady view holds for a dissolve to the chase as its craft stops racing (see CUT_LOST_MS). */
  private cutPending = false;
  /** True from that dissolve's cut until the clock stops: the ship view travels with its craft, not in the steady view. */
  private cutToChase = false;
  /** Where the camera was, kept while it is put somewhere else for a moment (see seenFrom). */
  private readonly keptPosition = new Vector3();
  private readonly keptQuaternion = new Quaternion();
  private readonly keptUp = new Vector3();
  private readonly cutPose = orientedPose();
  private readonly cutShip = new Vector3();
  /** What the fastForward getter says now. */
  private fastForwardShown = false;
  /**
   * The laps the followed craft has flown in the fast forward showing now
   * (see fastForwardLaps): its revolutions as that fast forward began (NaN
   * while there is none) and the craft then, the count now, and the whole
   * laps subscribers last heard of, and when (performance time, ms).
   */
  private lapsFrom = Number.NaN;
  private lapsShip: ShipState | null = null;
  private lapsNow = 0;
  private lapsAnnounced = 0;
  private lapsAnnouncedMs = -Infinity;
  /** The pointer toward the followed ship when it is out of the Earth or Moon view (see updatePointer), and each part left behind's label. */
  private pointer: Sprite | null = null;
  private labels: Sprite[] = [];
  /** Whether each part left behind is labeled now: only once its lander has gone (see updateLabels). */
  private labelWanted: boolean[] = [];
  private readonly screenDown = new Vector3();
  /** The insets the clear area keeps, in CSS pixels (as clamped by updateClearArea). */
  private readonly clearInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  /** False while something covers the whole view (see setDrawing). */
  private drawing = true;
  private needsRender = true;
  private lastFrameMs: number | null = null;
  private readonly listeners = new Set<(director: Director) => void>();
  private readonly resizeObserver: ResizeObserver;
  private readonly cleanups: Array<() => void> = [];

  /* Scratch, so the frame loop allocates nothing. */
  private readonly scratch = [0, 0, 0];
  private readonly handBackTrue = [0, 0, 0];
  private readonly handBackCenter = [0, 0, 0];
  private readonly sunDirection = new Vector3(1, 0, 0);
  private readonly moonCenter = new Vector3(MOON_DISTANCE.readable, 0, 0);
  private readonly anchor = new Vector3();
  private readonly v1 = new Vector3();
  private readonly v2 = new Vector3();
  private readonly v3 = new Vector3();
  private readonly f1 = new Vector3();
  private readonly f2 = new Vector3();
  private readonly f3 = new Vector3();
  private readonly f4 = new Vector3();
  private readonly f5 = new Vector3();
  private readonly f6 = new Vector3();
  private readonly f7 = new Vector3();
  private readonly dockDirection = new Vector3();
  /** Scratch for apartAt and outlineHides. */
  private readonly apartHere = new Vector3();
  private readonly apartThere = new Vector3();
  /** The farthest the followed craft's ring reaches from its body's center (scene units). */
  private ringRadius = 0;
  /** The Moon's and Earth's centers at true scale, for telling a closed lap (see closedLap). */
  private readonly moonAtTrueScale = [0, 0, 0];
  private readonly atOrigin = [0, 0, 0] as const;
  /** The scale mix the rings were last drawn at, and the view the craft were last drawn in. */
  private ringMix = Number.NaN;
  private fleetView: EventView | null = null;
  /** True from a move out of the journey view until the camera arrives (see updateFleet). */
  private leavingJourney = false;
  /** How far the ship view is drawn close up for a spacewalk, and where it is heading (see stepWalk). */
  private readonly walk = closeUpAtRest();
  /** The model the close-up is of, and the shape of it whose spacewalk it frames (-1 for none). */
  private walkModel: ShipModel | null = null;
  private walkShape = -1;
  /** The tour's stop the close-up comes in for: its mission time (NaN for none) and when the clock is due there (see stepWalk). */
  private walkStopAt = Number.NaN;
  private walkStopMs = Number.NaN;
  /** The later moment the view was last asked for as it will be then (a tour's run-up), while the clock plays to it; NaN for none. */
  private walkLaterAt = Number.NaN;
  /** How far toward the spacewalk's view the camera was last turned (see turnForWalk in spacewalk.ts), and room to work a turn out. */
  private walkApplied = 0;
  private readonly walkTurn = new Quaternion();
  private readonly walkPose: ShipPose = {
    exists: false,
    position: new Vector3(),
    forward: new Vector3(1, 0, 0),
    up: new Vector3(0, 1, 0),
  };
  private readonly q1 = new Quaternion();
  private readonly q2 = new Quaternion();
  private readonly q3 = new Quaternion();
  private readonly q4 = new Quaternion();
  private readonly q5 = new Quaternion();
  private readonly q6 = new Quaternion();
  private readonly q7 = new Quaternion();
  private readonly dryForward = new Vector3();
  /** The chase's heading as it had it, across a new up (see chaseFrameFor). */
  private readonly heldHeading = new Vector3();
  /** A ship as it will be at a later moment, for chaseAtTime. */
  private readonly dryPose: ShipPose = {
    exists: true,
    position: new Vector3(),
    forward: new Vector3(1, 0, 0),
    up: new Vector3(0, 1, 0),
  };
  /** The chased ship as it will be when a move ends (see destinationAhead). */
  private readonly futurePose: ShipPose = {
    exists: true,
    position: new Vector3(),
    forward: new Vector3(1, 0, 0),
    up: new Vector3(0, 1, 0),
  };
  private readonly m1 = new Matrix4();
  private readonly cameraForward = new Vector3();
  private readonly origin = new Vector3();
  private readonly poseContext: PoseContext = {
    time: 0,
    storyTime: 0,
    toStory: (time) => this.player.story.toStory(time),
    unitsPerPixel: 0,
    sizeScale: 1,
    maxPixels: Infinity,
    maxReachPixels: Infinity,
    dt: 0,
    snap: true,
    reducedMotion: false,
    metersPerPixel: 0,
    opacity: 1,
    glow: 1,
    focus: 0,
    focusShape: -1,
  };

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: StageOptions,
  ) {
    // Checked quietly first: three.js logs errors when it cannot make a context.
    if (!webGL2Available()) {
      throw new WebGLUnavailableError();
    }
    try {
      this.renderer = new WebGLRenderer({
        canvas,
        antialias: true,
        stencil: true,
        powerPreference: 'default',
      });
    } catch (error) {
      throw new WebGLUnavailableError(error);
    }
    this.path = options.path;
    this.path.moonPosition(1, this.moonAtTrueScale);
    this.player = options.player;
    this.eventSeconds = options.mission.events.map((event) => elapsedToSeconds(event.elapsed));
    this.ships = this.path.ships.map((track, index): ShipState => {
      const role = roleOf(track, index);
      return {
        id: track.id,
        role,
        color: role === 'main' ? SHIP_COLORS.main : SHIP_COLORS.other,
        track,
        launch: null,
        revolutions: null,
        times: null,
        lap: null,
        dockings: track.phases.filter((phase) => phase.kind === 'docked').map(phaseStart),
        fast: false,
        crossFade: 0,
        standIn: false,
        glide: Number.NaN,
        standInPose: shipPose(),
        glideFrom: 0,
        glideStartRate: 0,
        glideSeconds: 0,
        glideSeed: new Vector3(),
        handBack: Number.NaN,
        handBackEases: false,
        trailLagged: false,
        fastForward: 0,
        ring: null,
        ringNow: new Float32Array(RING_POINTS * 3),
        ringWanted: new Float32Array(RING_POINTS * 3),
        ringCenter: new Vector3(),
        ringAnchor: Number.NaN,
        seen: Number.NaN,
        exists: false,
        position: new Vector3(),
        forward: new Vector3(1, 0, 0),
        up: new Vector3(0, 1, 0),
      };
    });
    const main = this.ships.find((ship) => ship.role === 'main') ?? this.ships[0];
    if (!main) throw new Error('The flight path has no ships');
    this.main = main;
    this.followed = main;
    this.modelPlaces = this.ships.map(() => new Vector3());
    this.framePoses = this.ships.map(() => ({
      exists: false,
      position: new Vector3(),
      forward: new Vector3(1, 0, 0),
    }));
    this.clockSeen = this.readClock();
    this.viewNow = homeView(options.mission);
    this.orbitMission = options.mission.destination === 'earth-orbit';
    this.journeyPoints = this.sampleJourney();
    this.journeyCenter.readable.copy(
      this.boundsCenter(this.journeyPoints.readable, MOON_DISTANCE.readable),
    );
    this.journeyCenter.true.copy(this.boundsCenter(this.journeyPoints.true, MOON_DISTANCE.true));

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.renderer.setClearColor(0x000000, 1);
    this.textureTier = chooseTextureTier(this.renderer.capabilities.maxTextureSize);

    this.camera = new PerspectiveCamera(CAMERA_FOV, 1, 0.01, CAMERA_FAR);
    this.scene.background = new Color(0x000000);
    this.scene.add(
      this.sun,
      this.sun.target,
      new AmbientLight(0xffffff, AMBIENT_INTENSITY),
      this.moonAnchor,
    );
    this.shipScene.add(
      this.shipSun,
      this.shipSun.target,
      new AmbientLight(0xffffff, SHIP_AMBIENT_INTENSITY),
    );

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.rotateSpeed = 0.6;
    this.controls.zoomSpeed = 0.9;
    this.controls.addEventListener('start', this.handleControlStart);
    this.controls.addEventListener('change', this.handleControlChange);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(canvas);
    this.listen(window, 'orientationchange', () => this.handleResize());
    this.listen(document, 'visibilitychange', () => this.syncLoop());
    this.listen(canvas, 'webglcontextlost', (event) => {
      event.preventDefault();
      this.renderer.setAnimationLoop(null);
      this.options.onContextLost();
    });
    this.listen(canvas, 'webglcontextrestored', () => {
      this.options.onContextRestored();
      this.needsRender = true;
      this.syncLoop();
    });
    this.listen(canvas, 'keydown', (event) => this.handleKey(event as KeyboardEvent));
    this.cleanups.push(
      this.player.subscribe(() => {
        this.needsRender = true;
        this.noteClock();
      }),
    );

    this.handleResize();
    // While developing, the stage can be looked at from the browser console (for checking the scene).
    if (import.meta.env.DEV) window.stage = this;
  }

  /** Create the stage. Throws WebGLUnavailableError if WebGL 2 is missing. */
  static create(canvas: HTMLCanvasElement, options: StageOptions): Stage {
    return new Stage(canvas, options);
  }

  /** Load textures, build the scene, upload everything to the GPU, and draw once. */
  async load(onProgress: (loaded: number, total: number) => void): Promise<void> {
    const textures = await loadStageTextures(
      this.textureTier,
      this.renderer.capabilities.getMaxAnisotropy(),
      onProgress,
    );
    const detail = this.textureTier === '4k' ? 'high' : 'low';

    this.stars = createStarfield(textures.stars, STAR_SPHERE_RADIUS);
    this.earth = createEarth(textures.earth, detail);
    this.moon = createMoon(textures.moon, detail);
    this.scene.add(this.stars.mesh, this.earth.root, this.moon.root);
    this.buildMission();

    this.updateWorld(true);
    this.updateShips();
    this.applyFraming(true);
    this.applyLimits();

    // Upload textures and compile shaders now so the first frames are smooth.
    for (const texture of [textures.earth, textures.moon, textures.stars]) {
      this.renderer.initTexture(texture);
    }
    if (this.renderer.extensions.has('KHR_parallel_shader_compile')) {
      await this.renderer.compileAsync(this.scene, this.camera);
      await this.renderer.compileAsync(this.shipScene, this.camera);
    } else {
      this.renderer.compile(this.scene, this.camera);
      this.renderer.compile(this.shipScene, this.camera);
    }
    this.renderFrame(0);
  }

  start(): void {
    this.running = true;
    this.framesSinceStart = 0;
    this.syncLoop();
  }

  /* ---------------------------------------------------------------- */
  /* Director                                                          */
  /* ---------------------------------------------------------------- */

  get scaleMode(): ScaleMode {
    return this.mode;
  }

  /**
   * Switch between "readable" (Moon at 10 Earth radii, orbits lifted) and
   * "true" (real distances). The Moon and the paths move together; the view
   * stays the same and follows them.
   */
  setScaleMode(mode: ScaleMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    const from = this.mix;
    const to = mode === 'true' ? 1 : 0;
    this.mixTween?.cancel();
    this.mixTween = new Tween(this.transitionMs, (t) => {
      this.mix = from + (to - from) * t;
    });
    if (this.viewNow === 'journey' && this.earth) {
      // Frame for where everything will end up.
      this.startTween(to, { move: false, ms: this.transitionMs });
    }
    this.needsRender = true;
    this.notify();
  }

  /**
   * True while the followed ship circles too fast to follow and the scene
   * shows its calm fast-forward view (its orbit a ring, its model a stand-in
   * gliding round it, or under reduced motion faded). It turns on once that
   * look is mostly in, and off once the model is mostly back (a little
   * apart, so it does not flicker), and is always false with the clock
   * stopped. Subscribers hear when it changes.
   */
  get fastForward(): boolean {
    return this.fastForwardShown;
  }

  /**
   * The laps, whole and part, the followed craft has really flown (by its
   * path, not as its stand-in shows) since the fast forward now showing
   * began, as it went into fast forward; 0 while `fastForward` is false.
   * Counted afresh after a seek of more than a moment. Subscribers hear when
   * fast forward begins or ends, and when the whole laps change, at most
   * every LAPS_NOTIFY_MS.
   */
  get fastForwardLaps(): number {
    return this.fastForwardShown ? this.lapsNow : 0;
  }

  get view(): EventView {
    return this.viewNow;
  }

  /**
   * True while the camera is on its way: a move to a view (asked for, or to
   * a followed ship handed over far off), a swing that brings the followed
   * ship back into view after a jump of the clock, or the ship view's move
   * into its steady fast-forward view or back out of it. Not while it refits
   * to a change of layout or of scale. Subscribers hear when it changes.
   */
  get moving(): boolean {
    const tweening = this.cameraMove && this.cameraTween !== null && !this.cameraTween.done;
    return this.pendingView === 'tween' || tweening || this.dissolve !== null;
  }

  /**
   * Move the camera to a view. With `instant`, jump there (also the case
   * with reduced motion). A view the mission does not offer becomes the
   * nearest one it does. With `at`, the view is framed for the spacecraft as
   * it will be at that mission time (a tour on its way to a stop asks for
   * the stop's), so arriving there needs no second move: the Earth and Moon
   * views look from where the ship followed then will be, and the ship view
   * heads for the ship followed then.
   */
  setView(view: EventView, options: { at?: number; instant?: boolean } = {}): void {
    const at = options.at;
    this.viewNow = nearestView(this.options.mission, view);
    this.userMovedCamera = false;
    // Before the first frame is drawn nothing has been seen yet (the canvas fades in as the scene starts).
    const unseen = !this.running || this.framesSinceStart === 0;
    this.pendingView = options.instant || unseen || this.reducedMotion ? 'instant' : 'tween';
    this.pendingAt = at !== undefined && Number.isFinite(at) ? at : null;
    this.endChaseAt(false);
    this.stopAhead = null;
    if (this.viewNow === 'spacecraft') {
      this.chaseReady = false;
      this.chaseDirection.copy(CHASE_OFFSET);
      this.chaseZoom = 1;
      if (this.pendingAt !== null && this.pendingAt > this.player.time) {
        this.chaseAt = this.pendingAt;
        const ship = this.followedAt(this.pendingAt);
        if (ship !== this.followed && ship.exists) this.chaseOverride = ship;
      }
    }
    // The ship view asked for during a time-lapse goes straight to its steady view.
    const fast = this.wantsFastView();
    if (fast && !this.fastView.on) this.updateFastView();
    this.fastView.on = fast;
    // Say now, not from the next frame, whether this starts a move: none when the
    // camera is already where the view puts it (the view asked for again, as framed).
    if (this.pendingView === 'tween' && this.earth && this.alreadyFramed()) {
      this.pendingView = 'instant';
    }
    this.needsRender = true;
    this.movingShown = this.moving;
    this.notify();
  }

  /** True when the camera already rests where the pending view's framing puts it (see setView). */
  private alreadyFramed(): boolean {
    this.framingOffset(this.settledOffset, this.mix, this.pendingAt ?? this.player.time);
    this.settledPose(this.tweenTo);
    this.cameraPose(this.tweenFrom);
    return this.samePose(this.tweenFrom, this.tweenTo);
  }

  setViewInsets(insets: ViewInsets): void {
    const same =
      insets.top === this.insets.top &&
      insets.right === this.insets.right &&
      insets.bottom === this.insets.bottom &&
      insets.left === this.insets.left;
    if (same) return;
    this.insets = { ...insets };
    this.updateClearArea();
    this.reframeAfterLayout();
  }

  subscribe(listener: (director: Director) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    this.controls.enableDamping = !reduced;
    this.needsRender = true;
  }

  /**
   * What the scene is drawing now, as last drawn (see SceneReport): for the
   * browser tests, which cannot look inside a canvas. Nothing here changes
   * the picture.
   */
  report(): SceneReport {
    const t = this.player.time;
    const models = this.fleet?.ships ?? [];
    const insets = this.clearInsets;
    return {
      view: this.viewNow,
      scaleMode: this.scaleMode,
      time: t,
      fastForward: this.fastForward,
      canvas: { width: this.cssWidth, height: this.cssHeight },
      clear: {
        x: insets.left,
        y: insets.top,
        width: this.cssWidth - insets.left - insets.right,
        height: this.cssHeight - insets.top - insets.bottom,
      },
      followed: this.followed.id,
      ships: this.ships.map((ship, i) => {
        const model = models[i];
        const names = model ? model.shapeParts(model.shapeAt(t)) : [];
        return {
          id: ship.id,
          fastForward: ship.fast,
          standIn: ship.standIn,
          box: model ? this.boxOnCanvas(model.root) : null,
          parts: names.map((name) => ({
            name,
            box: model ? this.boxOnCanvas(model.root, name) : null,
          })),
        };
      }),
      leftBehind: (this.fleet?.leftBehind ?? []).map((part) => ({
        part: part.part,
        ship: part.shipId,
        box: this.boxOnCanvas(part.root),
      })),
      labels: this.labels.map((label, i) => {
        const opacity = label.visible ? (label.material as SpriteMaterial).opacity : 0;
        return {
          text: this.options.leftBehind[i]?.label ?? '',
          opacity,
          box: opacity > 0 ? this.labelBox(label) : null,
        };
      }),
    };
  }

  /**
   * The box on the canvas around the drawn meshes under `root`, or only
   * those of its part `name`: null when none are drawn (hidden, faded out)
   * or any of it is behind the camera.
   */
  private boxOnCanvas(root: Object3D, name?: string): SceneBox | null {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let behind = false;
    const corner = this.v1;
    const walk = (node: Object3D, inside: boolean): void => {
      if (!node.visible) return;
      const within = inside || node.name === name;
      if (within && node instanceof Mesh && isDrawn(node.material as Material | Material[])) {
        const geometry = node.geometry as BufferGeometry;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        const box = geometry.boundingBox;
        if (box) {
          for (let k = 0; k < 8; k += 1) {
            corner
              .set(
                k & 1 ? box.max.x : box.min.x,
                k & 2 ? box.max.y : box.min.y,
                k & 4 ? box.max.z : box.min.z,
              )
              .applyMatrix4(node.matrixWorld);
            if (
              this.v2.subVectors(corner, this.camera.position).dot(this.cameraForward) <=
              this.camera.near
            ) {
              behind = true;
              continue;
            }
            corner.project(this.camera);
            const x = ((corner.x + 1) / 2) * this.cssWidth;
            const y = ((1 - corner.y) / 2) * this.cssHeight;
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
          }
        }
      }
      for (const child of node.children) walk(child, within);
    };
    walk(root, name === undefined);
    if (behind || !Number.isFinite(minX)) return null;
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }

  /** The box on the canvas a label (see updateLabels) covers. */
  private labelBox(label: Sprite): SceneBox {
    const anchor = this.v1.copy(label.position).project(this.camera);
    const height = label.userData['pixels'] as number;
    const width = height * (label.userData['aspect'] as number);
    const x = ((anchor.x + 1) / 2) * this.cssWidth;
    const y = ((1 - anchor.y) / 2) * this.cssHeight;
    return { x: x - label.center.x * width, y: y + (label.center.y - 1) * height, width, height };
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    for (const cleanup of this.cleanups) cleanup();
    this.controls.removeEventListener('start', this.handleControlStart);
    this.controls.removeEventListener('change', this.handleControlChange);
    this.controls.dispose();
    this.earth?.dispose();
    this.moon?.dispose();
    this.stars?.dispose();
    for (const line of this.lines) line.dispose();
    for (const ship of this.ships) ship.ring?.dispose();
    this.eventMarkers?.dispose();
    this.earthSites?.dispose();
    this.moonSites?.dispose();
    this.fleet?.dispose();
    for (const marker of this.companionMarkers) (marker.material as SpriteMaterial).dispose();
    for (const sprite of [this.pointer, ...this.labels]) {
      const material = sprite?.material as SpriteMaterial | undefined;
      material?.map?.dispose();
      material?.dispose();
    }
    this.dotMap?.dispose();
    this.renderer.dispose();
  }

  /* ---------------------------------------------------------------- */
  /* Building the mission                                              */
  /* ---------------------------------------------------------------- */

  private buildMission(): void {
    const earth = this.earth;
    if (!earth) return;

    // Paths. A ship docked to another rides on that ship's line meanwhile.
    const turnsOf = new Map<ShipState, { turns: PathLegs; splash: Splash | null }>();
    this.ships.forEach((ship, i) => {
      const polyline = this.path.polyline(ship.id);
      if (!polyline) return;
      const hidden = ship.track.phases
        .filter((phase) => phase.kind === 'docked')
        .map((phase) => [phaseStart(phase), phaseEnd(phase)] as const);
      // A capsule on the sea is drawn where it floats, and its line ends where it came down.
      const splash = splashOf(ship.track);
      if (splash) hidden.push([splash.time, ship.track.end]);
      const { revolutions, around, runs } = this.revolutionsOf(polyline);
      ship.revolutions = revolutions;
      ship.times = polyline.times;
      ship.lap = {
        revolutions,
        around,
        truePositions: polyline.truePositions,
        readablePositions: polyline.readablePositions,
      };
      const split = this.legsOf(ship, polyline, runs);
      const turns = this.turnsOf(split, polyline.times, splash);
      turnsOf.set(ship, { turns, splash });
      const fade: PathFade | null =
        runs.length > 0
          ? {
              ...ORBIT_FADE,
              whole: JOURNEY_ORBIT_FADE,
              revolutions,
              runs,
              laps: split.laps,
              holds: split.holds,
            }
          : null;
      const line = createPathLine(
        polyline,
        ship.color,
        i + 1,
        hidden,
        fade,
        this.returnsOf(polyline),
        turns.legs.length > 0 ? turns : null,
      );
      this.lineOf.set(ship, line);
      line.setRenderOrder(1 + i);
      line.setResolution(this.cssWidth, this.cssHeight);
      this.lines.push(line);
      this.scene.add(line.mesh);
    });
    // Each ship's fast-forward ring, in its line's color.
    this.ships.forEach((ship, i) => {
      const ring = createOrbitRing(ship.color, FAST_FORWARD_RING_PX, RING_POINTS);
      ring.mesh.renderOrder = 2 + this.ships.length + i;
      ring.setResolution(this.cssWidth, this.cssHeight);
      this.scene.add(ring.mesh);
      ship.ring = ring;
    });

    // Event markers, on the path of the ship the story follows at each event
    // (or, before that ship flies, of a ship that already does). One on a leg
    // drawn turned turns with it, and one on the sea after splashdown with
    // Earth (see turnMarkers).
    const points: MarkerPoint[] = [];
    this.turnedMarkers = [];
    this.eventSeconds.forEach((t, index) => {
      const followed = this.followedAt(t);
      for (const ship of [followed, ...this.ships.filter((other) => other !== followed)]) {
        const readable = [0, 0, 0];
        const real = [0, 0, 0];
        if (
          !this.path.position(ship.id, t, 0, readable) ||
          !this.path.position(ship.id, t, 1, real)
        )
          continue;
        const turned = this.markerTurn(turnsOf.get(ship), ship.times, t);
        if (turned)
          this.turnedMarkers.push({ index: points.length, ...turned, readable, true: real });
        points.push({
          readable,
          true: real,
          color: ship.color,
          eventIndex: index,
          group: this.ships.indexOf(ship),
        });
        break;
      }
    });
    this.eventMarkers = createMarkers(points, false);
    this.scene.add(this.eventMarkers.points);

    // Sites: where each ship lifted off from Earth, landed, and splashed down.
    const earthPoints: MarkerPoint[] = [];
    const moonPoints: MarkerPoint[] = [];
    for (const ship of this.ships) {
      for (const phase of ship.track.phases) {
        if (phase.kind === 'ascent' && phase.body === 'earth') {
          const local = this.earthSite(ship.id, phaseStart(phase), 1);
          if (!local) continue;
          earthPoints.push({
            readable: local.toArray(),
            true: local.toArray(),
            color: 0xffffff,
            eventIndex: -1,
          });
          ship.launch ??= { time: phaseStart(phase), local };
        } else if (phase.kind === 'entry' || (phase.kind === 'descent' && phase.body === 'earth')) {
          const local = this.earthSite(ship.id, phaseEnd(phase), -1);
          if (local)
            earthPoints.push({
              readable: local.toArray(),
              true: local.toArray(),
              color: 0xffffff,
              eventIndex: -1,
            });
        } else if (phase.kind === 'descent') {
          const site = this.moonSite(ship.id, phaseEnd(phase));
          if (!site) continue;
          moonPoints.push({
            readable: site.offset.toArray(),
            true: site.offset.toArray(),
            color: 0xffffff,
            eventIndex: -1,
          });
          if (!this.landings.has(ship.id)) this.landings.set(ship.id, site);
        }
      }
    }
    // Earth's sites turn with the globe; the Moon's ride with the Moon (which does not turn in this frame).
    this.earthSites = createMarkers(earthPoints, true);
    earth.globe.add(this.earthSites.points);
    if (moonPoints.length > 0) {
      this.moonSites = createMarkers(moonPoints, true);
      this.moonAnchor.add(this.moonSites.points);
    }

    // The spacecraft.
    this.fleet = buildFleet(this.ships, this.options.vehicle, this.options.leftBehind, (moment) =>
      elapsedToSeconds(moment.at.value),
    );
    for (const ship of this.fleet.ships) this.shipScene.add(ship.halo, ship.root);
    this.companionMarkers = this.ships.map((ship) => {
      const marker = new Sprite(
        new SpriteMaterial({
          map: this.dotTexture(),
          color: ship.color,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          sizeAttenuation: false,
        }),
      );
      marker.visible = false;
      marker.renderOrder = 10;
      this.shipScene.add(marker);
      return marker;
    });
    for (const part of this.fleet.leftBehind) this.shipScene.add(part.root);
    this.pointer = new Sprite(
      new SpriteMaterial({
        map: this.arrowTexture(),
        transparent: true,
        depthTest: false,
        depthWrite: false,
        sizeAttenuation: false,
      }),
    );
    this.pointer.visible = false;
    this.pointer.renderOrder = 12;
    this.shipScene.add(this.pointer);
    this.labels = this.options.leftBehind.map((item) => this.labelSprite(item.label));
    this.labelWanted = this.labels.map(() => false);
    for (const label of this.labels) this.shipScene.add(label);
    this.pairings = this.findPairings(this.fleet);
    this.stations = this.findStations();

    const ratio = this.renderer.getPixelRatio();
    for (const set of [this.eventMarkers, this.earthSites, this.moonSites])
      set?.setPixelRatio(ratio);
  }

  /**
   * Which samples of a ship's path are its stays' laps and which the legs
   * to and from them turned near the Moon (see path-legs.ts). A stay at the
   * Moon has its laps from the start of its first orbit there to the end of
   * its last (on Apollo, the burn into orbit ends at the first and the burn
   * for home starts at the end of the last), with a leg in where the path
   * comes to it from Earth and a leg out where it leaves for home. A lander's
   * stay begins and ends on its mother ship's orbit (undocking, docking): it
   * has no legs. Stays round Earth have none either: their ways in and out
   * are climbs from the pad and falls to the sea.
   */
  private legsOf(
    ship: ShipState,
    polyline: {
      readonly times: Float64Array;
      readonly truePositions: Float32Array;
      readonly readablePositions: Float32Array;
    },
    runs: ReadonlyArray<readonly [number, number]>,
  ): LapsAndLegs {
    const times = polyline.times;
    const n = times.length;
    const at = [0, 0, 0];
    this.path.moonPosition(0, at);
    const moonReadable = new Vector3().fromArray(at);
    this.path.moonPosition(1, at);
    const moonTrue = new Vector3().fromArray(at);
    const p = new Vector3();
    const distances = new Float32Array(n);
    for (let i = 0; i < n; i += 1)
      distances[i] =
        p.fromArray(polyline.readablePositions, 3 * i).distanceTo(moonReadable) / MOON_RADIUS;
    const lunarOrbits = ship.track.phases.filter(
      (phase) => phase.kind === 'orbit' && phase.body === 'moon',
    );
    const orbits = runs.map(([first, last]): StayOrbit | null => {
      const atMoon =
        p.fromArray(polyline.truePositions, 3 * first).distanceTo(moonTrue) <
        MOON_RADIUS * ORBIT_STAY_RADII;
      if (!atMoon) return null;
      const start = times[first] as number;
      const end = times[last] as number;
      const inStay = lunarOrbits.filter(
        (phase) => phaseStart(phase) >= start && phaseEnd(phase) <= end,
      );
      if (inStay.length === 0) return null;
      return {
        from: Math.min(...inStay.map(phaseStart)),
        to: Math.max(...inStay.map(phaseEnd)),
        arrives: this.path.phaseAt(ship.id, start)?.kind === 'transfer',
        leaves: this.path.phaseAt(ship.id, end)?.kind === 'transfer',
      };
    });
    return lapsAndLegs(times, runs, orbits, distances);
  }

  /**
   * A ship's legs drawn turned (see path-legs.ts): those to and from its
   * stays at the Moon (`split`, turned about the vertical through the Moon's
   * center), and, for a capsule that comes down on the sea (`splash`), its
   * way down, turned with Earth since splashdown about Earth's center.
   */
  private turnsOf(split: LapsAndLegs, times: Float64Array, splash: Splash | null): PathLegs {
    const at = [0, 0, 0];
    this.path.moonPosition(0, at);
    const moon = { readable: new Vector3().fromArray(at), true: new Vector3() };
    this.path.moonPosition(1, at);
    moon.true.fromArray(at);
    const legs: PathLeg[] = split.legs.map((leg) => ({
      center: moon,
      turnAt: (t, axis) => {
        [axis[0], axis[1], axis[2]] = VERTICAL;
        return legTurn(leg, t);
      },
      orbit: { side: leg.side, stay: leg.stay },
    }));
    const turns = { legs, legOf: split.legOf, weights: split.weights, merges: split.merges };
    if (!splash || legs.length >= MAX_LEGS) return turns;
    const down = splashWeights(
      times,
      splash.entry,
      splash.time,
      legs.length,
      split.legOf,
      split.weights,
    );
    if (down < 0) return turns;
    legs.push({
      center: { readable: new Vector3(), true: new Vector3() },
      turnAt: (t, axis) => earthTurn(this.earthAngles, splash.time, Math.max(t, splash.time), axis),
    });
    return turns;
  }

  /**
   * How an event marker at mission time t on a ship's path turns with its
   * line (see turnMarkers), or null when it does not: on a turned leg, with
   * that leg, by its share; on the sea after splashdown, with Earth since t,
   * so it rides with the capsule.
   */
  private markerTurn(
    of: { turns: PathLegs; splash: Splash | null } | undefined,
    times: Float64Array | null,
    t: number,
  ): { leg: PathLeg; weight: number } | null {
    if (!of || !times) return null;
    const { turns, splash } = of;
    if (splash && t > splash.time) {
      const center = { readable: new Vector3(), true: new Vector3() };
      const turnAt = (now: number, axis: number[]): number =>
        earthTurn(this.earthAngles, t, Math.max(now, splash.time), axis);
      return { leg: { center, turnAt }, weight: 1 };
    }
    const index = sampleIndexAt(times, t);
    const i = Math.max(0, Math.floor(index));
    // On a leg's segment; or where the way in meets the laps, the end of the leg's last segment.
    const onSegment = turns.legOf[i] ?? -1;
    const onLeg =
      onSegment >= 0 ? onSegment : index === i && i > 0 ? (turns.legOf[i - 1] ?? -1) : -1;
    const leg = turns.legs[onLeg];
    const weight = valueAtIndex(turns.weights, index);
    return leg && weight > 0 ? { leg, weight } : null;
  }

  /** Where a path comes back near a body it left earlier, and what fades then (see PathReturns); null when it never does. */
  private returnsOf(polyline: {
    readonly times: Float64Array;
    readonly truePositions: Float32Array;
  }): PathReturns | null {
    const n = polyline.times.length;
    const at = [0, 0, 0];
    this.path.moonPosition(1, at);
    const moonTrue = new Vector3().fromArray(at);
    this.path.moonPosition(0, at);
    const moonReadable = new Vector3().fromArray(at);
    const bodies = new Uint8Array(n);
    const fades = new Float32Array(n);
    const p = new Vector3();
    for (let i = 0; i < n; i += 1) {
      p.fromArray(polyline.truePositions, 3 * i);
      const moon = p.distanceTo(moonTrue) / MOON_RADIUS;
      const zone = returnZone(moon);
      bodies[i] = zone;
      fades[i] = returnFade(zone, moon);
    }
    const starts = returnStarts(bodies);
    if (!starts.some((start) => start >= 0)) return null;
    const earth = { readable: new Vector3(), true: new Vector3(), radius: EARTH_RADIUS };
    const moon = { readable: moonReadable, true: moonTrue, radius: MOON_RADIUS };
    return { starts, bodies, fades, centers: [earth, earth, moon], fade: RETURN_GONE_RADII };
  }

  /**
   * Revolutions flown around the nearer body at each sample of a path (the
   * angle swept about Earth's or the Moon's center, at true scale), which
   * body that is (see lapsRound), and the stretches of it that fade loop by
   * loop (see ORBIT_FADE): the whole path of a flight that stays in Earth
   * orbit; for a Moon flight, each stay in orbit, low over Earth or the Moon
   * (see orbitStays).
   */
  private revolutionsOf(polyline: {
    readonly times: Float64Array;
    readonly truePositions: Float32Array;
  }): Pick<PathFade, 'revolutions' | 'runs'> & LapCount {
    const n = polyline.times.length;
    const moon = [0, 0, 0];
    this.path.moonPosition(1, moon);
    const moonCenter = new Vector3().fromArray(moon);
    const p = new Vector3();
    const p2 = polyline.truePositions;
    const { revolutions, around } = lapsRound(p2, moon);
    if (n < 2) return { revolutions, around, runs: [] };
    if (this.orbitMission) return { revolutions, around, runs: [[0, n - 1]] };
    const low = Array.from({ length: n }, (_, i) => {
      p.fromArray(p2, 3 * i);
      return (
        p.distanceTo(moonCenter) < MOON_RADIUS * ORBIT_STAY_RADII ||
        p.length() < EARTH_RADIUS * ORBIT_STAY_RADII
      );
    });
    return { revolutions, around, runs: orbitStays(revolutions, low) };
  }

  /**
   * Ships keeping station without docking: each `station` phase, each
   * rendezvous past its `alongside` time, and each final approach to a
   * docking at an event (see approachesAtEvents), unless the main ship
   * docks with a target there (Gemini 8's is drawn as an approach to
   * docking, see findPairings). The ship that stays put is the one the story
   * follows then (or the main ship); the other is drawn beside it.
   */
  private findStations(): StationSpan[] {
    const spans: StationSpan[] = [];
    this.arrivalPairs.clear();
    const approaches = approachesAtEvents(this.path, this.eventSeconds);
    for (const chaser of this.ships) {
      const phases = chaser.track.phases;
      phases.forEach((phase, k) => {
        let from: number;
        let target: string;
        if (phase.kind === 'station') {
          from = phaseStart(phase);
          target = phase.target;
        } else if (phase.kind === 'rendezvous') {
          const docks = closesToDocked(phases, k);
          const paired = this.pairings.some(
            (pairing) => pairing.target.id === phase.target && chaser === this.main,
          );
          if (docks && paired) return;
          // Its final approach to a docking at an event, from when it came alongside.
          const approach = docks
            ? approaches.find((one) => Math.abs(one.end - phaseEnd(phase)) < 1e-6)
            : undefined;
          if (phase.alongside) from = elapsedToSeconds(phase.alongside.value);
          else if (approach) from = approach.start;
          else return;
          target = phase.target;
        } else {
          return;
        }
        const other = this.ships.find((ship) => ship.id === target);
        if (!other || other === chaser) return;
        const to = phaseEnd(phase);
        const middle = (from + to) / 2;
        const followed = this.followedAt(middle);
        const anchor =
          followed === chaser || followed === other
            ? followed
            : chaser === this.main || other !== this.main
              ? chaser
              : other;
        spans.push({
          anchor,
          mover: anchor === chaser ? other : chaser,
          from,
          to,
          // A lander's first phase parts it from the ship that carried it.
          opens: partsFromDocked(phases, k),
          closes: closesToDocked(phases, k),
          openBy: Math.min(to, ...this.eventSeconds.filter((time) => time > from + 1e-6)),
          arrives: false,
        });
      });
    }
    // Arriving on its own: not from or to a docking, both drawn as craft of their own just before
    // (Apollo 7's spent stage was part of the stack until it parted), and not already side by side
    // (Gemini 11's second span beside the Agena on its tether follows the first).
    const own = (ship: ShipState, time: number): boolean => {
      const model = this.fleet?.ships[this.ships.indexOf(ship)];
      return model !== undefined && model.shapeParts(model.shapeAt(time)).length > 0;
    };
    const together = (a: StationSpan, b: StationSpan): boolean =>
      (a.anchor === b.anchor && a.mover === b.mover) ||
      (a.anchor === b.mover && a.mover === b.anchor);
    return spans.map((span) => {
      const arrives =
        !span.opens &&
        !span.closes &&
        own(span.anchor, span.from - 1e-3) &&
        own(span.mover, span.from - 1e-3) &&
        !spans.some(
          (other) =>
            other !== span &&
            together(other, span) &&
            other.from < span.from &&
            other.to >= span.from - 1,
        );
      if (arrives) this.arrivalPairs.add(pairKey(span.anchor, span.mover));
      return { ...span, arrives };
    });
  }

  /**
   * Where a ship is at mission time t (true scale), on the globe as it was
   * turned then (globe-local), or null. At a phase boundary, `nudge` (+1
   * or -1) says which side of it to try if the ship is not there exactly.
   */
  private earthSite(shipId: string, t: number, nudge: number): Vector3 | null {
    const earth = this.earth;
    if (!earth) return null;
    let time = t;
    if (!this.path.position(shipId, time, 1, this.scratch)) {
      time = t + nudge * 0.001;
      if (!this.path.position(shipId, time, 1, this.scratch)) return null;
    }
    earth.setOrientation(this.path.earthAxisAngle(time), this.path.earthSpinAngle(time));
    earth.root.updateMatrixWorld(true);
    return earth.globe.worldToLocal(new Vector3().fromArray(this.scratch));
  }

  /** A landing site on the Moon at mission time t, relative to the Moon's center, and the lander's facing there. */
  private moonSite(shipId: string, t: number): LandingSite | null {
    let time = t;
    if (!this.path.position(shipId, time, 0, this.scratch)) {
      time = t - 0.001;
      if (!this.path.position(shipId, time, 0, this.scratch)) return null;
    }
    const center = [0, 0, 0];
    this.path.moonPosition(0, center);
    const offset = new Vector3().fromArray(this.scratch).sub(this.v2.fromArray(center));
    // Which way it faced as it set down: its travel just before landing, along the ground.
    const front = new Vector3(0, 0, 1);
    if (this.path.direction(shipId, time - 20, 0, this.scratch)) front.fromArray(this.scratch);
    return { offset, front };
  }

  /**
   * Each target ship's dockings with the main ship and undockings from it,
   * read from the vehicle changes: the target is drawn as part of the main
   * ship (no parts of its own) while docked.
   */
  private findPairings(fleet: Fleet): Pairing[] {
    const mainModel = fleet.ships[this.ships.indexOf(this.main)];
    if (!mainModel) return [];
    const pairings: Pairing[] = [];
    this.ships.forEach((target, i) => {
      const model = fleet.ships[i];
      if (target.role !== 'target' || !model) return;
      const moments: PairMoment[] = [];
      for (let k = 1; k < model.shapeCount; k += 1) {
        const before = model.shapeParts(k - 1).length > 0;
        const after = model.shapeParts(k).length > 0;
        if (before === after) continue;
        const time = model.shapeTime(k);
        // Docking: the main ship's shape from then on; undocking: its shape until then.
        const docked = mainModel.shapeAt(after ? time - 1e-3 : time);
        const alone = after ? k : k - 1;
        if (docked < 0 || mainModel.shapeLayout(docked) !== 'docked') continue;
        const middle = mainModel.partsMiddle(docked, model.shapeParts(alone));
        if (middle === undefined) continue;
        moments.push({ time, docked, alone, contact: middle - model.shapeMiddle(alone) });
      }
      // Station keeping: the main ship's rendezvous with this target says when it was alongside.
      let alongside: number | undefined;
      for (const phase of this.main.track.phases) {
        if (phase.kind !== 'rendezvous' || phase.target !== target.id) continue;
        const at = (phase as { readonly alongside?: { readonly value: ElapsedTime } }).alongside;
        if (at) alongside = elapsedToSeconds(at.value);
      }
      if (moments.length > 0) pairings.push({ target, targetModel: model, moments, alongside });
    });
    return pairings;
  }

  /**
   * The ship the story follows: a lander while it flies apart from the main
   * ship with its crew (on its way to docking again; Apollo 13's, cast off
   * empty before entry, is not followed), otherwise the main ship. A target
   * is followed only before the main ship lifts off (Gemini 8's Agena, or
   * Gemini 7 for Gemini 6A, flew first), as the only ship there is.
   */
  private followedAt(t: number): ShipState {
    for (const ship of this.ships) {
      if (ship.role !== 'lander') continue;
      const phase = this.path.phaseAt(ship.id, t);
      if (phase && phase.kind !== 'docked' && ship.dockings.some((time) => time >= t)) return ship;
    }
    if (t < this.main.track.start) {
      const flying = this.ships.find((ship) => t >= ship.track.start && t <= ship.track.end);
      if (flying) return flying;
    }
    return this.main;
  }

  /** The ship the Earth and Moon views frame: the followed ship, or before it flies, the first one that does. */
  private subject(): ShipState {
    if (this.followed.exists) return this.followed;
    return this.ships.find((ship) => ship.exists) ?? this.followed;
  }

  /** The ship the ship view's camera follows: the followed ship, or while a move heads for a later moment, the one followed then (see chaseAt). */
  private chased(): ShipState {
    return this.chaseOverride ?? this.followed;
  }

  /**
   * End a move's hold on a later moment (see chaseAt). If the camera was
   * following a ship other than the followed one, and `handOver` is true, it
   * moves to the followed one when that is far off, as at any handover.
   */
  private endChaseAt(handOver: boolean): void {
    const before = this.chased();
    this.holdRest = false;
    this.chaseAt = null;
    this.chaseOverride = null;
    if (!handOver || this.viewNow !== 'spacecraft' || this.pendingView) return;
    if (before.position.distanceTo(this.followed.position) > HANDOVER_DISTANCE) {
      this.pendingView = this.running && !this.reducedMotion ? 'tween' : 'instant';
      this.noteHandOver(before, this.followed);
    }
  }

  /**
   * Every ship at mission time `at` (scale mix `mix`), into framePoses, and
   * the Sun's direction then, into frameSun. Returns the one the Earth and
   * Moon views frame then: the ship followed then, or before it flies, the
   * first one that does (as subject() does for now); null when none does.
   */
  private posesAt(at: number, mix: number): FramePose | null {
    this.ships.forEach((ship, i) => {
      const pose = this.framePoses[i] as FramePose;
      pose.exists = this.path.position(ship.id, at, mix, this.scratch);
      if (!pose.exists) return;
      pose.position.fromArray(this.scratch);
      if (this.path.direction(ship.id, at, mix, this.scratch)) pose.forward.fromArray(this.scratch);
    });
    this.path.sunDirection(at, this.scratch);
    this.frameSun.fromArray(this.scratch);
    const followed = this.framePoses[this.ships.indexOf(this.followedAt(at))];
    if (followed?.exists) return followed;
    return this.framePoses.find((pose) => pose.exists) ?? null;
  }

  /**
   * How far from a body's center the low orbits of the craft near it at
   * mission time `at` reach (see LOW_ORBIT_RADII), in scene units at scale
   * mix `mix`: the farthest any of them gets within LOW_ORBIT_WINDOW_SECONDS
   * either side, counting only its path within LOW_ORBIT_RADII of the center,
   * so a craft arriving from far off, or leaving, counts only once it is
   * close. Reads framePoses, so call posesAt(at, mix) first.
   */
  private orbitReach(center: Vector3, radius: number, at: number, mix: number): number {
    let reach = 0;
    const limit = radius * LOW_ORBIT_RADII;
    this.ships.forEach((ship, i) => {
      const pose = this.framePoses[i];
      if (!pose?.exists || pose.position.distanceTo(center) > radius * (1 + NEAR_BODY_RADII))
        return;
      const line = this.path.polyline(ship.id);
      if (!line) return;
      const { times, readablePositions: readable, truePositions: real } = line;
      const from = Math.floor(indexAtValue(times, at - LOW_ORBIT_WINDOW_SECONDS));
      for (let k = from; k < times.length; k += 1) {
        if ((times[k] as number) > at + LOW_ORBIT_WINDOW_SECONDS) break;
        const x = MathUtils.lerp(readable[3 * k] ?? 0, real[3 * k] ?? 0, mix) - center.x;
        const y = MathUtils.lerp(readable[3 * k + 1] ?? 0, real[3 * k + 1] ?? 0, mix) - center.y;
        const z = MathUtils.lerp(readable[3 * k + 2] ?? 0, real[3 * k + 2] ?? 0, mix) - center.z;
        const distance = Math.hypot(x, y, z);
        if (distance <= limit) reach = Math.max(reach, distance);
      }
    });
    return reach;
  }

  /** The mission clock now, as clockJumped reads it. */
  private readClock(): ClockReading {
    return {
      story: this.player.storyTime,
      playing: this.player.playing,
      speed: this.player.speed,
    };
  }

  /**
   * Hear the clock: it tells of each step it runs and of every seek alike.
   * Note a jump (a seek, not a slow frame; see clockJumped) for the next
   * frame, which is all that moves the camera in the Earth and Moon views
   * besides the visitor and a change of view.
   */
  private noteClock(): void {
    const now = this.readClock();
    if (clockJumped(this.clockSeen, now)) {
      this.clockJump = true;
      this.clockLeap = Math.max(this.clockLeap, Math.abs(now.story - this.clockSeen.story));
    }
    this.clockSeen = now;
  }

  /** A few hundred points along every path, for framing the journey view (and an Earth-orbit flight's Earth view). */
  private sampleJourney(): Record<ScaleMode, Float32Array> {
    const readable: number[] = [];
    const real: number[] = [];
    for (const ship of this.path.ships) {
      const line = this.path.polyline(ship.id);
      if (!line) continue;
      const n = line.times.length;
      const step = Math.max(1, Math.floor(n / 300));
      for (let i = 0; i < n; i += step) {
        for (let k = 0; k < 3; k += 1) {
          readable.push(line.readablePositions[3 * i + k] ?? 0);
          real.push(line.truePositions[3 * i + k] ?? 0);
        }
      }
    }
    return { readable: Float32Array.from(readable), true: Float32Array.from(real) };
  }

  /** Middle of the box around the path, Earth, and the Moon. */
  private boundsCenter(points: Float32Array, moonDistance: number): Vector3 {
    const min = new Vector3(-EARTH_FRAME_RADIUS, -EARTH_FRAME_RADIUS, -EARTH_FRAME_RADIUS);
    const max = new Vector3(moonDistance + MOON_RADIUS, EARTH_FRAME_RADIUS, EARTH_FRAME_RADIUS);
    const p = new Vector3();
    for (let i = 0; i < points.length; i += 3) {
      p.fromArray(points, i);
      min.min(p);
      max.max(p);
    }
    return min.add(max).multiplyScalar(0.5);
  }

  /* ---------------------------------------------------------------- */
  /* Each frame: the world at the mission clock's time                 */
  /* ---------------------------------------------------------------- */

  /** Turn Earth, aim the Sun, place the Moon, and light the paths for the current time and scale. */
  private updateWorld(force = false): boolean {
    const t = this.player.time;
    const timeChanged = force || t !== this.shownTime;
    const mixChanged = force || this.mix !== this.shownMix;
    if (!timeChanged && !mixChanged) return false;

    if (timeChanged) {
      const axis = this.path.earthAxisAngle(t);
      this.earth?.setOrientation(axis, this.path.earthSpinAngle(t));
      this.stars?.setAxisAngle(axis);
      this.path.sunDirection(t, this.scratch);
      this.sunDirection.fromArray(this.scratch);
      this.sun.position.copy(this.sunDirection).multiplyScalar(100);
      this.shipSun.position.copy(this.sunDirection).multiplyScalar(100);
      this.earth?.setSunDirection(this.sunDirection);
      this.moon?.setSunDirection(this.sunDirection);
      for (let i = 0; i < this.lines.length; i += 1) (this.lines[i] as PathLine).setTime(t);
      this.turnMarkers(t);
      this.fadeEndedPaths();
      const current = this.eventIndexAt(t);
      if (current !== this.currentEvent) {
        this.currentEvent = current;
        this.eventMarkers?.setCurrent(current);
      }
      this.shownTime = t;
    }
    if (mixChanged) {
      this.path.moonPosition(this.mix, this.scratch);
      this.moonCenter.fromArray(this.scratch);
      this.moon?.setPosition(this.moonCenter, this.origin);
      this.moonAnchor.position.copy(this.moonCenter);
      for (let i = 0; i < this.lines.length; i += 1) (this.lines[i] as PathLine).setMix(this.mix);
      this.eventMarkers?.setMix(this.mix);
      this.shownMix = this.mix;
    }
    return true;
  }

  /** Turn the event markers on a leg turned near the Moon with it, for mission time t (see path-legs.ts). */
  private turnMarkers(t: number): void {
    const markers = this.eventMarkers;
    if (!markers) return;
    const axis = this.scratch;
    const placeReadable = [0, 0, 0];
    const placeTrue = [0, 0, 0];
    for (const marker of this.turnedMarkers) {
      const angle = marker.leg.turnAt(t, axis) * marker.weight;
      const { readable, true: real } = marker.leg.center;
      turnedPlace(marker.readable, readable.toArray(), angle, placeReadable, axis);
      turnedPlace(marker.true, real.toArray(), angle, placeTrue, axis);
      markers.setPlace(marker.index, placeReadable, placeTrue);
    }
  }

  /**
   * A ship whose path ends before the flight does (Apollo 7's spent stage,
   * a lunar module cast off) does not leave its line behind: the line and
   * the event markers on it fade out just after the path ends. The main
   * ship's line stays.
   */
  private fadeEndedPaths(): void {
    const story = this.player.storyTime;
    this.ships.forEach((ship, i) => {
      let opacity = 1;
      if (ship !== this.main && ship.track.end < this.path.end - 1) {
        const end = this.player.story.toStory(ship.track.end);
        opacity = 1 - smoothstepBetween(end, end + PATH_END_FADE_STORY_SECONDS, story);
      }
      this.lineOf.get(ship)?.setOpacity(opacity);
      this.eventMarkers?.setGroupOpacity(i, opacity);
    });
  }

  /** The last event at or before t (a little tolerance so a seek to an event lands on it), or -1. */
  private eventIndexAt(t: number): number {
    const seconds = this.eventSeconds;
    let lo = 0;
    let hi = seconds.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if ((seconds[mid] ?? Infinity) <= t + 0.01) {
        found = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return found;
  }

  /**
   * Where each ship is and which way it is going. A ship that has not
   * lifted off yet waits at its pad on the turning Earth (not drawn), so
   * the ship view can look there before liftoff.
   */
  private updateShips(): void {
    const t = this.player.time;
    for (let i = 0; i < this.ships.length; i += 1) {
      const ship = this.ships[i] as ShipState;
      ship.exists = this.path.position(ship.id, t, this.mix, this.scratch);
      if (!ship.exists) {
        if (ship.launch && t < ship.launch.time && this.earth) {
          this.earth.root.updateMatrixWorld(true);
          this.earth.globe.localToWorld(ship.position.copy(ship.launch.local));
          ship.up.copy(ship.position).normalize();
          ship.forward.copy(ship.up);
        }
        continue;
      }
      ship.position.fromArray(this.scratch);
      if (this.path.direction(ship.id, t, this.mix, this.scratch))
        ship.forward.fromArray(this.scratch);
      this.radialUp(ship.position, ship.up);
      // Down on Earth (a capsule floating after splashdown): it came down, so it stays heat shield down.
      const phase = this.path.phaseAt(ship.id, t);
      if (phase?.kind === 'surface' && phase.body === 'earth') ship.forward.copy(ship.up).negate();
    }
    const followed = this.followedAt(t);
    if (followed !== this.followed) {
      // Handing the ship view to a ship somewhere else (the main ship at its liftoff): move the camera there.
      // (Not when the camera already follows it, on a move to the moment it is followed: see chaseAt.)
      const chased = this.chased();
      const far = followed.position.distanceTo(chased.position) > HANDOVER_DISTANCE;
      this.followed = followed;
      if (this.chaseOverride === followed) this.chaseOverride = null;
      if (far && followed !== chased && this.viewNow === 'spacecraft' && !this.pendingView) {
        this.pendingView = this.running && !this.reducedMotion ? 'tween' : 'instant';
      }
      this.noteHandOver(chased, followed);
    }
  }

  /**
   * The ship view's camera changes from `from` to `to`: when the two are far
   * apart (see HANDOVER_FAR_RADII), the move there dissolves rather than
   * flies (see applyFraming). Both must be where the scene puts them now: a
   * lander before it undocks has no place yet.
   */
  private noteHandOver(from: ShipState, to: ShipState): void {
    if (from === to || this.viewNow !== 'spacecraft') return;
    if (!this.canChase(from) || !this.canChase(to)) return;
    if (farApart(from.position.distanceTo(to.position))) this.farHandOver = true;
  }

  /** True when the ship view can look at `ship` now: it flies, or waits on its pad to lift off. */
  private canChase(ship: ShipState): boolean {
    return ship.exists || (ship.launch !== null && this.player.time < ship.launch.time);
  }

  /**
   * The ship followed at mission time `at`, when that is a change from the
   * one chased now to one far off (see HANDOVER_FAR_RADII), judged where the
   * two will be then, and one the ship view can look at now (see canChase);
   * otherwise null.
   */
  private farHandOverAt(at: number): ShipState | null {
    const ship = this.followedAt(at);
    const chased = this.chased();
    if (ship === chased || !this.canChase(ship) || !this.canChase(chased)) return null;
    const there = this.path.position(ship.id, at, this.mix, this.scratch)
      ? this.handOverThere.fromArray(this.scratch)
      : this.handOverThere.copy(ship.position);
    const here = this.path.position(chased.id, at, this.mix, this.scratch)
      ? this.handOverHere.fromArray(this.scratch)
      : this.handOverHere.copy(chased.position);
    return farApart(here.distanceTo(there)) ? ship : null;
  }

  /** Unit vector away from the nearer body (by height in body radii). */
  private radialUp(position: Vector3, out: Vector3): Vector3 {
    if (this.nearMoon(position)) out.subVectors(position, this.moonCenter);
    else out.copy(position);
    if (out.lengthSq() < 1e-12) out.set(0, 1, 0);
    return out.normalize();
  }

  /* ---------------------------------------------------------------- */
  /* Camera views                                                      */
  /* ---------------------------------------------------------------- */

  private get transitionMs(): number {
    return this.reducedMotion ? 0 : TRANSITION_MS;
  }

  /** The point the current view looks at, at the current scale (or at mix `mix`). */
  private viewAnchor(out: Vector3, mix = this.mix): Vector3 {
    switch (this.viewNow) {
      case 'earth':
        return out.set(0, 0, 0);
      case 'moon':
        return out.set(
          MOON_DISTANCE.readable + (MOON_DISTANCE.true - MOON_DISTANCE.readable) * mix,
          0,
          0,
        );
      case 'spacecraft':
        return out.copy(this.chased().position);
      case 'journey':
        return out.lerpVectors(this.journeyCenter.readable, this.journeyCenter.true, mix);
    }
  }

  /** Bodies for framing and occlusion. */
  private moonSphere(mix: number): SphereLike {
    return {
      center: new Vector3(
        MOON_DISTANCE.readable + (MOON_DISTANCE.true - MOON_DISTANCE.readable) * mix,
        0,
        0,
      ),
      radius: MOON_RADIUS,
    };
  }

  /**
   * The settled camera offset (from the anchor) for the current view, framed
   * for mission time `at` (now unless a view was asked for a later moment),
   * written to `out`. For the ship view this also resets the chase so it
   * starts behind and above the ship.
   */
  private framingOffset(out: Vector3, mix = this.mix, at = this.player.time): Vector3 {
    switch (this.viewNow) {
      case 'journey':
        return this.journeyOffset(out, mix);
      case 'earth':
      case 'moon': {
        const isEarth = this.viewNow === 'earth';
        const center = isEarth ? this.origin : this.moonSphere(mix).center;
        const radius = isEarth ? EARTH_FRAME_RADIUS : MOON_RADIUS;
        const subject = this.posesAt(at, mix);
        const direction = this.bodyDirection(center, radius, subject, this.frameDirection);
        this.framedAt = at;
        return out
          .copy(direction)
          .multiplyScalar(this.bodyDistance(center, radius, direction, subject, at, mix));
      }
      case 'spacecraft': {
        const ship = this.chaseSubject();
        this.chaseFrameFor(ship, this.chaseFrame);
        this.chaseRadial.ship = null;
        this.chaseReady = true;
        this.chaseDistance = this.chaseAutoDistance(ship);
        return out
          .copy(this.chaseDirection)
          .applyQuaternion(this.chaseFrame)
          .multiplyScalar(this.chaseDistance * this.chaseZoom);
      }
    }
  }

  /** Small spheres along every path at scale mix `mix`, for framing. */
  private pathSpheres(mix: number): SphereLike[] {
    const spheres: SphereLike[] = [];
    const points = this.journeyPoints;
    for (let i = 0; i < points.readable.length; i += 3) {
      spheres.push({
        center: new Vector3(
          MathUtils.lerp(points.readable[i] ?? 0, points.true[i] ?? 0, mix),
          MathUtils.lerp(points.readable[i + 1] ?? 0, points.true[i + 1] ?? 0, mix),
          MathUtils.lerp(points.readable[i + 2] ?? 0, points.true[i + 2] ?? 0, mix),
        ),
        radius: 0.05 + 0.02 * mix,
      });
    }
    return spheres;
  }

  /**
   * The journey view is a diagram with one fixed orientation for the whole
   * mission: seen from the north (above the plane of the path), Earth on the
   * left, the Moon on the right. It never turns to follow the ship; a ship
   * behind Earth or the Moon is drawn anyway (see updateFleet).
   */
  private journeyOffset(out: Vector3, mix: number): Vector3 {
    const center = this.viewAnchor(new Vector3(), mix);
    const spheres: SphereLike[] = [
      { center: this.origin, radius: EARTH_FRAME_RADIUS },
      this.moonSphere(mix),
      ...this.pathSpheres(mix),
    ];
    // Leave room at the edges for a spacecraft model drawn at the end of the path.
    const clear: ClearArea = {
      width: Math.max(0.2, this.clear.width - (2 * JOURNEY_EDGE_PX) / this.cssWidth),
      height: Math.max(0.2, this.clear.height - (2 * JOURNEY_EDGE_PX) / this.cssHeight),
    };
    // From the +Z side, raised toward ecliptic north: +X (the Moon) is to the right.
    const elevation = MathUtils.degToRad(JOURNEY_ELEVATION_DEG);
    const direction = new Vector3(0, Math.sin(elevation), Math.cos(elevation));
    const distance = fitDistance(
      this.camera,
      center,
      direction,
      spheres,
      1.05,
      clear,
      this.worldUp,
    );
    return out.copy(direction).multiplyScalar(distance);
  }

  /**
   * How far the Earth or Moon view stands from the body's center, looking
   * along `direction`, for the clear area now: the body and the framed ship
   * `subject` (at mission time `at`) in the clear area, and in a tall, narrow
   * picture the low orbits around the body across it (see LOW_ORBIT_RADII).
   * A flight that stays in Earth orbit has Earth and every orbit in its
   * Earth view. Reads framePoses, so call posesAt(at, mix) first.
   */
  private bodyDistance(
    center: Vector3,
    radius: number,
    direction: Vector3,
    subject: FramePose | null,
    at: number,
    mix: number,
  ): number {
    const spheres: SphereLike[] = [{ center, radius }];
    if (center === this.origin && this.orbitMission) {
      // A flight that stays in Earth orbit: Earth and every orbit, with room at the edges for a model.
      spheres.push(...this.pathSpheres(mix));
      const clear: ClearArea = {
        width: Math.max(0.2, this.clear.width - (2 * SHIP_EDGE_PX) / this.cssWidth),
        height: Math.max(0.2, this.clear.height - (2 * SHIP_EDGE_PX) / this.cssHeight),
      };
      return fitDistance(this.camera, center, direction, spheres, 1.06, clear, this.worldUp);
    }
    if (subject && subject.position.distanceTo(center) < radius * (1 + NEAR_BODY_RADII)) {
      spheres.push({ center: subject.position.clone(), radius: radius * 0.12 });
    }
    const distance = fitDistance(
      this.camera,
      center,
      direction,
      spheres,
      1.2,
      this.clear,
      this.worldUp,
    );
    // Only a picture taller than it is wide; a wide one (any desktop window) keeps its framing.
    const tall = this.cssWidth * this.clear.width < this.cssHeight * this.clear.height;
    if (!tall) return distance;
    const reach = this.orbitReach(center, radius, at, mix);
    if (reach <= radius) return distance;
    const across: ClearArea = {
      width: Math.max(0.2, this.clear.width - (2 * LOW_ORBIT_EDGE_PX) / this.cssWidth),
      height: this.clear.height,
    };
    return Math.max(distance, fitAcross(this.camera, reach, 1, across));
  }

  /**
   * The Earth and Moon views look at the body from the side the ship
   * (`subject`, where it is at the moment framed) is on, turned away from
   * straight overhead toward the Sun (and north), so the ship stands out
   * against the lit side and its shape reads. Without a ship nearby, they
   * show the body's day side. Reads frameSun, so call posesAt first.
   */
  private bodyDirection(
    center: Vector3,
    radius: number,
    subject: FramePose | null,
    out: Vector3,
  ): Vector3 {
    const ship = subject;
    if (center === this.origin && this.orbitMission && ship && this.orbitDirection(ship, out))
      return out;
    const lean = this.v1.copy(this.frameSun).addScaledVector(this.v2.set(0, 1, 0), 0.6);
    if (ship && ship.position.distanceTo(center) < radius * (1 + NEAR_BODY_RADII)) {
      const toShip = out.subVectors(ship.position, center).normalize();
      lean.addScaledVector(toShip, -lean.dot(toShip));
      if (lean.lengthSq() < 1e-6) lean.set(0, 1, 0).addScaledVector(toShip, -toShip.y);
      lean.normalize();
      const angle = MathUtils.degToRad(BODY_VIEW_ANGLE_DEG);
      out.multiplyScalar(Math.cos(angle)).addScaledVector(lean, Math.sin(angle)).normalize();
      if (center === this.origin) this.keepMoonOutOfEarthView(out);
      return out;
    }
    if (center === this.origin) return out.copy(lean).normalize();
    // The Moon: from the Earth side (its near side), leaning sunward.
    return out.set(-1, 0.3, 0).addScaledVector(this.frameSun, 0.7).normalize();
  }

  /**
   * The Earth view of a flight that stays in Earth orbit: from above the
   * ship's orbit (its north or sunlit side), tilted ORBIT_VIEW_TILT_DEG
   * toward the ship, so the orbits show as rings around Earth rather than
   * edge on. False when the ship's travel gives no orbit plane. Reads
   * framePoses and frameSun, so call posesAt first.
   */
  private orbitDirection(ship: FramePose, out: Vector3): boolean {
    if (!ship.exists) return false;
    // The orbit plane: the ship's own, or while it has none (climbing, falling under a
    // parachute, or afloat), that of another ship still in orbit.
    const normal = this.v2;
    let found = false;
    for (const candidate of [ship, ...this.framePoses]) {
      if (!candidate.exists) continue;
      normal.crossVectors(this.v1.copy(candidate.position).normalize(), candidate.forward);
      if (normal.lengthSq() > 0.05) {
        found = true;
        break;
      }
    }
    if (!found) return false;
    normal.normalize();
    const radial = this.v1.copy(ship.position).normalize();
    const preferred = this.v3.copy(this.frameSun).multiplyScalar(0.6).add(this.worldUp);
    if (normal.dot(preferred) < 0) normal.negate();
    const tilt = MathUtils.degToRad(ORBIT_VIEW_TILT_DEG);
    // (No turning away from the Moon here: that could turn the view edge on to the orbits.)
    out
      .copy(normal)
      .multiplyScalar(Math.cos(tilt))
      .addScaledVector(radial, Math.sin(tilt))
      .normalize();
    return true;
  }

  /**
   * In the Earth view, a camera on the far side of Earth from the Moon would
   * see the Moon and its orbits right behind (or just above) Earth, where
   * they read as a ring around it. Turn such a direction away from the
   * Earth-Moon line until it is at least this far from it.
   */
  private keepMoonOutOfEarthView(direction: Vector3): void {
    const minAngle = MathUtils.degToRad(EARTH_VIEW_MOON_CLEARANCE_DEG);
    const away = this.v2.set(-1, 0, 0); // from Earth, directly away from the Moon
    const cos = direction.dot(away);
    if (cos <= Math.cos(minAngle)) return;
    const side = this.v1.copy(direction).addScaledVector(away, -cos);
    if (side.lengthSq() < 1e-8) side.set(0, 0, 1);
    side.normalize();
    direction
      .copy(away)
      .multiplyScalar(Math.cos(minAngle))
      .addScaledVector(side, Math.sin(minAngle))
      .normalize();
  }

  /**
   * The ship view's frame for the chased ship as `ship` has it (see
   * chaseSubject): x along its heading across its up, y up (a nearby body's
   * vertical, or ecliptic north far from both, see chaseUpWeights), z to the
   * side. A ship going nearly straight up heads where its path turns to (see
   * CHASE_HEADING_SHARE).
   */
  private chaseFrameFor(ship: ShipPose, out: Quaternion): Quaternion {
    const weights = this.chaseUpWeights(ship);
    const up = this.v1.set(0, Math.max(0, 1 - weights.earth - weights.moon), 0);
    up.addScaledVector(this.v2.copy(ship.position).normalize(), weights.earth);
    up.addScaledVector(
      this.v2.subVectors(ship.position, this.moonCenter).normalize(),
      weights.moon,
    );
    if (up.lengthSq() < 1e-8) up.copy(ship.up);
    up.normalize();

    const forward = this.v2.copy(ship.forward).addScaledVector(up, -ship.forward.dot(up));
    const across = forward.length() / Math.max(ship.forward.length(), 1e-9);
    if (across < CHASE_HEADING_SHARE) {
      // Where it heads next, as far as that is across its up too; for the rest, the heading the
      // chase had. A path ahead as near straight up or down as the craft (a capsule coming down
      // under its parachutes onto the water) has a heading only in its slight drift sideways,
      // which can point either way from one frame to the next: taken as it was, it turned the
      // chase's heading round and back (and headForStop the camera a share of half a turn at
      // once, for two frames, on the way into Splashdown).
      const lead = this.heldHeading
        .copy(this.chaseForward)
        .addScaledVector(up, -this.chaseForward.dot(up));
      if (lead.lengthSq() > 1e-12) lead.normalize();
      const ahead = this.headingAhead(up, this.v3);
      if (ahead > 0) {
        const sure = Math.min(1, ahead / CHASE_HEADING_SHARE);
        lead.multiplyScalar(1 - sure).addScaledVector(this.v3, sure);
      }
      if (lead.lengthSq() > 1e-6) {
        const share = across / CHASE_HEADING_SHARE;
        if (forward.lengthSq() > 1e-12) forward.normalize().multiplyScalar(share);
        forward.addScaledVector(lead.normalize(), 1 - share);
      }
    }
    if (forward.lengthSq() < 1e-6) {
      forward.copy(this.chaseForward).addScaledVector(up, -this.chaseForward.dot(up));
      if (forward.lengthSq() < 1e-6) forward.set(0, 1, 0).cross(up);
      if (forward.lengthSq() < 1e-6) forward.set(1, 0, 0);
    }
    forward.normalize();
    this.chaseForward.copy(forward);
    const side = this.v3.crossVectors(forward, up).normalize();
    this.m1.makeBasis(forward, up, side);
    return out.setFromRotationMatrix(this.m1);
  }

  /** The mission time the ship view's chase is framed for: now, or while a move heads for a later moment, then (see chaseAt). */
  private chaseTime(): number {
    return this.chaseAt ?? this.player.time;
  }

  /**
   * How far the ship view's up is Earth's vertical and the Moon's (each 0 to
   * 1; the rest is ecliptic north) for the chased ship at the chase's time
   * (see chaseTime), into upWeights. Each is 1 within CHASE_UP_RADII[0] of
   * the body's surface (in its radii) and 0 beyond CHASE_UP_RADII[1], taken
   * over the story clock around that time (see CHASE_UP_STORY_SECONDS) so the
   * picture rolls slowly, and never while the ship circles the body.
   * `ship` stands in where the chased ship has no path (before liftoff).
   */
  private chaseUpWeights(ship: ShipPose): { earth: number; moon: number } {
    const track = this.chased();
    const story = this.player.story;
    const now = story.toStory(this.chaseTime());
    const n = CHASE_UP_SAMPLES;
    const step = CHASE_UP_STORY_SECONDS / n;
    const [near, far] = CHASE_UP_RADII;
    const point = this.f1;
    for (let k = 0; k <= 4 * n; k += 1) {
      const s = MathUtils.clamp(now + (k - 2 * n) * step, 0, story.duration);
      if (this.path.position(track.id, story.toElapsed(s), this.mix, this.scratch))
        point.fromArray(this.scratch);
      else point.copy(ship.position);
      const earthHeight = (point.length() - EARTH_RADIUS) / EARTH_RADIUS;
      const moonHeight = (point.distanceTo(this.moonCenter) - MOON_RADIUS) / MOON_RADIUS;
      this.upEarth[k] = 1 - smoothstepBetween(near, far, earthHeight);
      this.upMoon[k] = 1 - smoothstepBetween(near, far, moonHeight);
    }
    let earth = 0;
    let moon = 0;
    for (let j = n; j <= 3 * n; j += 1) {
      let earthMost = 0;
      let moonMost = 0;
      for (let k = j - n; k <= j + n; k += 1) {
        earthMost = Math.max(earthMost, this.upEarth[k] as number);
        moonMost = Math.max(moonMost, this.upMoon[k] as number);
      }
      earth += earthMost;
      moon += moonMost;
    }
    const weights = this.upWeights;
    weights.earth = earth / (2 * n + 1);
    weights.moon = moon / (2 * n + 1);
    const total = weights.earth + weights.moon;
    if (total > 1) {
      weights.earth /= total;
      weights.moon /= total;
    }
    return weights;
  }

  /**
   * Where the chased ship's path heads across `up` over the next
   * CHASE_AHEAD_SECONDS of mission time (from its liftoff, before it), as a
   * unit vector into `out`. Returns how much of that way is across `up`, 0
   * to 1 (0, with `out` zero, when none is).
   */
  private headingAhead(up: Vector3, out: Vector3): number {
    const track = this.chased();
    const from = Math.max(this.chaseTime(), track.track.start);
    out.set(0, 0, 0);
    for (const seconds of CHASE_AHEAD_SECONDS) {
      if (!this.path.direction(track.id, from + seconds, this.mix, this.scratch)) continue;
      const direction = this.f2.fromArray(this.scratch);
      out.addScaledVector(direction, 1 / Math.max(direction.length(), 1e-9));
    }
    const length = out.length();
    out.addScaledVector(up, -out.dot(up));
    const across = out.length();
    if (across < 1e-6 || length < 1e-9) {
      out.set(0, 0, 0);
      return 0;
    }
    out.divideScalar(across);
    return across / length;
  }

  /**
   * What the ship view's chase turns with and stands off from (see
   * chaseFrameFor): the chased ship as it is now, or while a move heads for a
   * later moment (see chaseAt), as it will be then. Holding that frame on the
   * way, the camera arrives exactly where the chase rests once the clock
   * stops there, with nothing left to catch up.
   */
  private chaseSubject(): ShipPose {
    const ship = this.chased();
    if (this.chaseAt === null) return ship;
    const pose = this.chaseAtPose;
    if (!this.path.position(ship.id, this.chaseAt, this.mix, this.scratch)) return ship;
    pose.position.fromArray(this.scratch);
    if (this.path.direction(ship.id, this.chaseAt, this.mix, this.scratch))
      pose.forward.fromArray(this.scratch);
    this.radialUp(pose.position, pose.up);
    return pose;
  }

  /** How far the ship view stands off: enough to see the nearby body, farther out in open space. */
  private chaseAutoDistance(ship: ShipPose): number {
    const toEarth = ship.position.length() - EARTH_RADIUS;
    const toMoon = ship.position.distanceTo(this.moonCenter) - MOON_RADIUS;
    const nearMoon = toMoon / MOON_RADIUS < toEarth / EARTH_RADIUS;
    const radius = nearMoon ? MOON_RADIUS : EARTH_RADIUS;
    const height = Math.max(0, nearMoon ? toMoon : toEarth);
    return MathUtils.clamp(0.75 * radius + 0.5 * height, 0.15, 3.5);
  }

  /**
   * Start a camera move from where the camera is to the current view's
   * framing (for mission time `how.at`, or now), or with `how.keepOffset`,
   * to settledOffset as it is (a refit, see reframeAfterLayout). A move
   * between two views of one body, one that flying straight would take close
   * past a body, or one into or out of a close view of a body from a wide
   * view, swings around that body (see swingBodyOf and swingAround).
   * Otherwise the camera flies straight across. A move to or from a view of
   * the chased ship keeps it in sight (see keepsSight) unless `how.sight` is
   * false; with `how.body`, a move into or out of the steady fast-forward
   * view keeps that view's body up in the picture (see setFastView). A move
   * between views (`how.move`, true unless given, which also
   * says whether `moving` reports it) takes as long as its turn of the
   * picture needs (see CAMERA_MOVE_MS); a refit or a change of scale takes
   * `how.ms`. A move to where the camera already is is made at once.
   */
  private startTween(
    mix = this.mix,
    how: {
      at?: number;
      keepOffset?: boolean;
      move?: boolean;
      ms?: number;
      sight?: boolean;
      body?: boolean;
      /** A calm move (see calmMs). */
      calm?: boolean;
      /** Head for the chase as it will be at chaseAt, held still, not one carried along with its ship. */
      fixedEnd?: boolean;
    } = {},
  ): void {
    this.settleDamping();
    this.cameraPose(this.tweenFrom);
    if (!how.keepOffset) this.framingOffset(this.settledOffset, mix, how.at);
    this.tweenMix = mix;
    const toMix = mix;
    // The destination moves with its anchor (a ship, or the Moon as the scale changes).
    this.fixedEnd = how.fixedEnd === true && this.chaseAt !== null;
    const destination = (): OrientedPose =>
      this.fixedEnd
        ? this.tweenTo
        : this.settledPose(this.tweenTo, this.viewNow === 'journey' ? toMix : this.mix);
    if (this.fixedEnd) this.chaseRestPose(this.tweenTo);
    else destination();
    this.cameraTween?.cancel();
    this.cameraTween = null;
    this.cameraMove = false;
    this.fastMove = false;
    this.keepSight = false;
    this.calmMove = false;
    if (this.samePose(this.tweenFrom, this.tweenTo)) {
      this.setCameraUp(this.tweenTo.up);
      this.applyPose(this.tweenTo);
      this.applyLimits();
      return;
    }
    const body = this.swingBody(this.tweenFrom, this.tweenTo);
    const move = how.move ?? true;
    this.keepSight = move && (how.sight ?? true) && this.keepsSight();
    this.keepBody = how.body ?? false;
    if (this.keepBody)
      this.bodyTopFrom = bodyTop(this.tweenFrom, this.fastView.center, this.fastView.radius);
    this.copyPose(this.tweenTo, this.destinationStart);
    this.shipStart.copy(this.chased().position);
    // A move that ends on the chase while the clock runs ends on a chase that has moved on with its
    // craft; one to a later moment ends on the chase as it will be then, which holds still (see chaseAt).
    this.destinationMoves =
      move &&
      this.viewNow === 'spacecraft' &&
      !this.fastView.on &&
      this.chaseAt === null &&
      this.player.playing &&
      this.player.speed > 0 &&
      this.chased().exists;
    this.swingWay = this.swingWays[0] as SwingWay;
    this.calmMove = how.calm === true && body !== null;
    this.calmCarried = false;
    let duration = how.ms ?? (this.reducedMotion ? 0 : this.planMove(body, move));
    if (this.calmMove && body) {
      const planned = this.planCalm(body);
      if (how.ms === undefined && !this.reducedMotion) duration = planned;
    }
    this.swingWay.twist = Number.NaN;
    this.controls.minDistance = 0;
    this.controls.maxDistance = Infinity;
    this.cameraMove = move;
    this.tweenProgress = 0;
    this.cameraTween = new Tween(
      duration,
      (t) => {
        this.tweenProgress = t;
        const end = this.endAhead(t, duration, destination());
        const ship = this.chased().position;
        this.movePose(body, t, end, this.tweenPose, ship, this.swingWay, this.endShip);
        this.setCameraUp(this.tweenPose.up);
        this.applyPose(this.tweenPose);
      },
      easeMove,
    );
    this.needsRender = true;
  }

  /**
   * Plan the move just set up (tweenFrom to destinationStart): which way
   * round `body` it goes (when `choose`, see calmestWay; otherwise the short
   * way), into swingWay, and how long it takes, in milliseconds (see
   * CAMERA_MOVE_MS). A move that ends on the chase while the clock runs heads
   * for where the chase will be when the move ends (see endAhead), and is
   * planned so, with its ship moving on meanwhile: the chase turns on round
   * the body with its craft, and planned against where it is as the move sets
   * off, the move would roll on after a receding end. That end depends on the
   * move's length, and the length on the way the move goes, so the plan is
   * made a few times over, each time for the length the last one gave.
   */
  private planMove(body: 'earth' | 'moon' | null, choose: boolean): number {
    const [shortest, longest] = CAMERA_MOVE_MS;
    const ways = this.swingWays;
    let seconds = 0;
    let ms: number = shortest;
    const rounds = this.destinationMoves ? 3 : 1;
    for (let round = 0; round < rounds; round += 1) {
      const ahead = seconds;
      // The move heads for where its end will be when it ends (see endAhead), with the ship moving on meanwhile.
      const start = this.destinationStart;
      this.destinationAhead(ahead, start, this.shipStart, this.planTo, this.planEndShip);
      const at = (way: SwingWay, t: number, out: OrientedPose, share: number): void => {
        this.shipAhead(share * ahead, this.shipStart, this.planShip);
        this.movePose(body, t, this.planTo, out, this.planShip, way, this.planEndShip);
      };
      const way =
        body && choose ? calmestWay(ways, at, MathUtils.degToRad(3)) : (ways[0] as SwingWay);
      way.twist = Number.NaN;
      ms = moveDuration(
        (t, out, share) => at(way, t, out, share),
        CAMERA_TURN_DEG_PER_S,
        shortest,
        longest,
      );
      way.twist = Number.NaN;
      this.swingWay = way;
      seconds = ms / 1000;
    }
    return ms;
  }

  /**
   * Plan the calm move just set up round `body` (tweenFrom to
   * destinationStart, see calmMs): its way round into swingWay, and its up
   * carried along that way into calmUp, against where its end will be when it
   * ends for an end that moves on the way, as planMove does. Returns how long
   * it takes, in milliseconds.
   */
  private planCalm(body: 'earth' | 'moon'): number {
    let ms = this.calmMs(this.tweenFrom, this.destinationStart, body);
    let end: OrientedPose = this.destinationStart;
    if (this.destinationMoves) {
      for (let round = 0; round < 2; round += 1) {
        this.destinationAhead(
          ms / 1000,
          this.destinationStart,
          this.shipStart,
          this.planTo,
          this.planEndShip,
        );
        end = this.planTo;
        ms = this.calmMs(this.tweenFrom, end, body);
      }
    }
    this.carryCalmUp(body, end);
    return ms;
  }

  /** Carry the calm move's up along its way to `to` round `body`, with the move's own pose (see carryUp). */
  private carryCalmUp(body: 'earth' | 'moon', to: OrientedPose): void {
    this.rawPose = true;
    this.swingWay.twist = Number.NaN;
    const before = this.calmUp.left;
    carryUp((t, out) => this.movePose(body, t, to, out), to.up, this.calmUp);
    // Planned anew each frame for an end carried along, it keeps rolling the way it set off: a roll
    // near half a turn would otherwise flip from one way round to the other.
    if (this.calmCarried) {
      while (this.calmUp.left - before > Math.PI) this.calmUp.left -= 2 * Math.PI;
      while (this.calmUp.left - before < -Math.PI) this.calmUp.left += 2 * Math.PI;
    }
    this.calmCarried = true;
    this.swingWay.twist = Number.NaN;
    this.rawPose = false;
  }

  /**
   * How long a calm move from `from` to `to` round `body` takes, in
   * milliseconds, the way round it goes taking least (see
   * CALM_ROLL_DEG_PER_S), which it leaves in swingWay: no less than the
   * shortest move, and no more than CALM_MOVE_MAX_MS. Measured on the swing
   * alone, without the turns that keep a craft in sight or the body up. What
   * its turn and roll need, unbounded, it leaves in calmRollMs.
   */
  private calmMs(from: OrientedPose, to: OrientedPose, body: 'earth' | 'moon'): number {
    const center = this.bodyCenter(body);
    const radius = body === 'moon' ? MOON_RADIUS : EARTH_RADIUS;
    const [shortest] = CAMERA_MOVE_MS;
    const ends = Math.max(
      this.bodyShare(from.position, center, radius),
      this.bodyShare(to.position, center, radius),
    );
    const most = Math.max(CALM_SHARE_MOST, ends + 0.02);
    const pose = this.calmPose;
    const look = this.calmLook;
    let best = Number.POSITIVE_INFINITY;
    let bestWay = this.swingWays[0] as SwingWay;
    this.calmRollMs = Number.NaN;
    for (const way of this.swingWays) {
      way.twist = Number.NaN;
      carryUp((t, out) => swingAround(from, to, center, t, out, way), to.up, this.calmUp);
      way.twist = Number.NaN;
      // Peaks per unit of the move's time, eased: turn and roll in radians, the body's share.
      let turn = 0;
      let rise = 0;
      let largest = 0;
      let shareBefore = this.bodyShare(from.position, center, radius);
      look.subVectors(from.target, from.position).normalize();
      for (let i = 1; i <= CALM_SAMPLES; i += 1) {
        const t = easeMove(i / CALM_SAMPLES);
        swingAround(from, to, center, t, pose, way);
        const next = this.calmNext.subVectors(pose.target, pose.position).normalize();
        turn = Math.max(turn, look.angleTo(next) * CALM_SAMPLES);
        look.copy(next);
        const share = this.bodyShare(pose.position, center, radius);
        rise = Math.max(rise, (share - shareBefore) * CALM_SAMPLES);
        largest = Math.max(largest, share);
        shareBefore = share;
      }
      way.twist = Number.NaN;
      if (largest > most) continue;
      const roll = (Math.abs(this.calmUp.left) * Math.PI) / 2;
      const turning = Math.max(
        turn / MathUtils.degToRad(CALM_TURN_DEG_PER_S),
        roll / MathUtils.degToRad(CALM_ROLL_DEG_PER_S),
      );
      const seconds = Math.max(turning, rise / CALM_SHARE_PER_S);
      if (seconds < best - 0.01) {
        best = seconds;
        bestWay = way;
        this.calmRollMs = turning * 1000;
      }
    }
    this.swingWay = bestWay;
    return MathUtils.clamp(
      Number.isFinite(best) ? best * 1000 : CALM_MOVE_MAX_MS,
      shortest,
      CALM_MOVE_MAX_MS,
    );
  }

  /** About how much of the picture a body of `radius` at `center` covers, seen from `position` (0 to 1). */
  private bodyShare(position: Vector3, center: Vector3, radius: number): number {
    const distance = position.distanceTo(center);
    if (distance <= radius) return 1;
    const half = Math.tan(MathUtils.degToRad(this.camera.fov) / 2);
    const across = Math.tan(Math.asin(radius / distance)) / half;
    return Math.min(1, (Math.PI * across * across) / (4 * this.camera.aspect));
  }

  /**
   * Where the chased ship, at `ship` now, will be `seconds` from now, into
   * `out`: for a move whose end moves on the way (destinationMoves), where
   * the clock will have carried it at its pace now; otherwise where it is.
   * Returns the mission time then, or NaN where it stays put.
   */
  private shipAhead(seconds: number, ship: Vector3, out: Vector3): number {
    out.copy(ship);
    if (!this.destinationMoves || !(seconds > 0) || !this.player.playing) return Number.NaN;
    const story = this.player.story;
    const storyThen = Math.min(story.duration, this.player.storyTime + this.player.speed * seconds);
    const then = story.toElapsed(storyThen);
    if (!this.path.position(this.chased().id, then, this.mix, this.scratch)) return Number.NaN;
    out.fromArray(this.scratch);
    return then;
  }

  /**
   * Where a chase pose `pose` (the chase as it is now, on its ship at `ship`)
   * will be `seconds` from now, into `out`, with the ship into `shipOut` (see
   * shipAhead): moved on with its ship, and turned as followChase will have
   * turned it, round the body with its ship and on toward the frame the ship
   * will want then (at a change of heading, say), as far as the chase eases
   * in that time.
   */
  private destinationAhead(
    seconds: number,
    pose: OrientedPose,
    ship: Vector3,
    out: OrientedPose,
    shipOut: Vector3,
  ): OrientedPose {
    this.copyPose(pose, out);
    const then = this.shipAhead(seconds, ship, shipOut);
    if (Number.isNaN(then)) return out;
    // Carried round the body with its ship (see followChase).
    const moon = this.nearMoon(ship);
    const center = moon ? this.moonCenter : this.origin;
    const weight = moon ? this.upWeights.moon : this.upWeights.earth;
    const from = this.f5.subVectors(ship, center).normalize();
    const to = this.f6.subVectors(shipOut, center).normalize();
    const angle = from.angleTo(to) * weight;
    const most = MathUtils.degToRad(CHASE_CARRY_MAX_DEG_PER_S) * seconds;
    this.q5.setFromUnitVectors(from, to);
    const turn = this.q4.identity().slerp(this.q5, angle > most ? (weight * most) / angle : weight);
    // And on toward the frame its ship will want then, as far as the chase eases in the time.
    const future = this.futurePose;
    future.position.copy(shipOut);
    if (this.path.direction(this.chased().id, then, this.mix, this.scratch))
      future.forward.fromArray(this.scratch);
    this.radialUp(future.position, future.up);
    const wanted = this.chaseFrameFor(future, this.q6);
    const carried = this.q7.copy(turn).multiply(this.chaseFrame);
    easeChaseTurn(carried, wanted, seconds);
    turn.copy(carried).multiply(this.q5.copy(this.chaseFrame).invert());
    return carryPose(pose, ship, shipOut, turn, out);
  }

  /**
   * The end a move whose end moves on the way (see destinationMoves) heads
   * for at `t` (eased) through a move of `ms`: its live end, `live`, carried
   * on to where it will be when the move ends (see destinationAhead). The
   * move then swings toward a place that hardly moves, the chase's place at
   * the end, rather than chasing the chase round the body, and lands on the
   * live chase itself, as the time left runs out. Otherwise `live` itself.
   */
  private endAhead(t: number, ms: number, live: OrientedPose): OrientedPose {
    const ship = this.chased().position;
    this.endShip.copy(ship);
    if (!this.destinationMoves) return live;
    const left = ((1 - moveShare(t)) * ms) / 1000;
    return this.destinationAhead(left, live, ship, this.endPose, this.endShip);
  }

  /** Copy a camera pose, with its up. */
  private copyPose(from: OrientedPose, to: OrientedPose): void {
    to.position.copy(from.position);
    to.target.copy(from.target);
    to.up.copy(from.up);
  }

  /**
   * Where the camera move under way puts the camera at `t` (0 to 1, eased),
   * from tweenFrom to `to`, written to `out`: around `body` (the way `way`
   * goes), or straight across with the picture rolling from one up to the
   * other; and turned to keep the chased ship (at `ship`) on a straight line
   * across the picture from where it was seen at the start to where `to`
   * sees it at the end, when it is at `endShip` (see keepsSight).
   */
  private movePose(
    body: 'earth' | 'moon' | null,
    t: number,
    to: OrientedPose,
    out: OrientedPose,
    ship: Vector3 = this.chased().position,
    way: SwingWay = this.swingWay,
    endShip: Vector3 = ship,
  ): void {
    const from = this.tweenFrom;
    if (body) {
      swingAround(from, to, this.bodyCenter(body), t, out, way);
    } else {
      interpolatePose(from, to, t, out);
      this.upTurn.setFromUnitVectors(from.up, to.up);
      this.upStep.identity().slerp(this.upTurn, t);
      out.up.copy(from.up).applyQuaternion(this.upStep);
    }
    if (t <= 0 || t >= 1) return;
    if (endShip !== ship) {
      // Toward an end ahead of the ship, the camera takes on the ship's way as it goes, to move with it at the end.
      const lag = this.f7.subVectors(ship, endShip).multiplyScalar(t);
      out.position.add(lag);
      out.target.add(lag);
    }
    if (this.keepSight && seenAt(to, endShip, this.sightTo)) {
      this.sightNow.x = MathUtils.lerp(this.sightFrom.x, this.sightTo.x, t);
      this.sightNow.y = MathUtils.lerp(this.sightFrom.y, this.sightTo.y, t);
      aimAt(out, ship, this.sightNow);
    }
    if (this.keepBody) {
      // The body's top edge never sinks lower in the picture than it is at either end.
      const view = this.fastView;
      const atEnd = bodyTop(to, view.center, view.radius);
      const atStart = this.bodyTopFrom;
      const floor = Number.isNaN(atStart)
        ? atEnd
        : Number.isNaN(atEnd)
          ? atStart
          : Math.min(atStart, atEnd);
      keepBodyUp(out, view.center, view.radius, floor);
    }
    if (this.calmMove && !this.rawPose && body) {
      // Its up carried along its way (see calmMs), for an end carried along with its ship each frame anew.
      if (this.destinationMoves) this.carryCalmUp(body, to);
      carriedUpAt(this.calmUp, t, out);
    }
  }

  /**
   * Whether the move just set up (tweenFrom to tweenTo) keeps the chased
   * ship in sight: a move into or out of a view of it (the ship view), with
   * the ship in front of the camera at both ends. It is then on screen all
   * the way if it is at both ends, and never under the card if it is clear of
   * it at both. Writes where it is seen at the start into sightFrom.
   */
  private keepsSight(): boolean {
    const ship = this.chased();
    if (!ship.exists) return false;
    const looksAt = (pose: CameraPose): boolean =>
      pose.target.distanceTo(ship.position) < 0.02 * pose.position.distanceTo(pose.target);
    if (!looksAt(this.tweenFrom) && !looksAt(this.tweenTo)) return false;
    return (
      seenAt(this.tweenFrom, ship.position, this.sightFrom) &&
      seenAt(this.tweenTo, ship.position, this.sightTo)
    );
  }

  /** The body a camera move between two poses swings around, if any (see swingBodyOf and SWING_REACH_RADII). */
  private swingBody(from: CameraPose, to: CameraPose): 'earth' | 'moon' | null {
    const bodies = [
      { name: 'moon', center: this.moonCenter, radius: MOON_RADIUS },
      { name: 'earth', center: this.origin, radius: EARTH_FRAME_RADIUS },
    ] as const;
    return swingBodyOf(from, to, bodies, SWING_REACH_RADII)?.name ?? null;
  }

  /** The ship view's chase as it will be at chaseAt, looking at the chased ship as it will be then, into `out` (see fixedEnd). */
  private chaseRestPose(out: OrientedPose): OrientedPose {
    out.target.copy(this.chaseSubject().position);
    // A stop on a spacewalk (its hatch open) is reached in its close-up's view (see stepWalk).
    const walk = this.chaseAt === null ? this.walk.level : this.walkViewAt(this.chaseAt);
    out.position.copy(out.target).add(this.destinationOffset(this.v1, walk));
    this.desiredUp(out.up);
    return out;
  }

  /**
   * The ship view's chase as it will be at mission time `at`, for the ship
   * followed then, from the chase's direction and zoom now: its camera pose,
   * frame and distance, into `out`; null when that ship does not fly then.
   * It changes nothing the camera uses now.
   */
  private chaseAtTime(at: number, out: ChaseLater): ChaseLater | null {
    const ship = this.followedAt(at);
    const pose = this.dryPose;
    if (!this.path.position(ship.id, at, this.mix, this.scratch)) return null;
    pose.position.fromArray(this.scratch);
    if (this.path.direction(ship.id, at, this.mix, this.scratch))
      pose.forward.fromArray(this.scratch);
    this.radialUp(pose.position, pose.up);
    // chaseFrameFor keeps the heading it found, for the chase now: put back the chase's own. It
    // reads the craft and the moment it frames for from chased and chaseTime: that craft, then.
    this.dryForward.copy(this.chaseForward);
    const [savedAt, savedOverride] = [this.chaseAt, this.chaseOverride];
    this.chaseAt = at;
    this.chaseOverride = ship;
    const frame = this.chaseFrameFor(pose, out.frame);
    this.chaseAt = savedAt;
    this.chaseOverride = savedOverride;
    this.chaseForward.copy(this.dryForward);
    out.distance = this.chaseAutoDistance(pose);
    out.pose.target.copy(pose.position);
    // A stop on a spacewalk (its hatch open) is seen in its close-up's view (see stepWalk).
    const walk = this.walkViewAt(at);
    turnForWalk(out.pose.position.copy(this.chaseDirection), SPACEWALK_TURN, walk, this.walkTurn)
      .applyQuaternion(frame)
      .multiplyScalar(out.distance * this.chaseZoom)
      .add(pose.position);
    out.pose.up.set(0, 1, 0).applyQuaternion(frame);
    return out;
  }

  /** True when two camera poses are the same, near enough that a move between them would not show. */
  private samePose(a: OrientedPose, b: OrientedPose): boolean {
    const scale = Math.max(a.position.distanceTo(a.target), 1e-9) * SAME_POSE_SHARE;
    return (
      a.position.distanceTo(b.position) < scale &&
      a.target.distanceTo(b.target) < scale &&
      a.up.distanceToSquared(b.up) < SAME_POSE_SHARE * SAME_POSE_SHARE
    );
  }

  /** Where Earth's or the Moon's center is now. */
  private bodyCenter(body: 'earth' | 'moon'): Vector3 {
    return body === 'moon' ? this.moonCenter : this.origin;
  }

  /**
   * Where the current view's camera comes to rest now (at scale mix `mix`),
   * with its up, written to `out`. In the ship view during a time-lapse, its
   * steady view (see fastView).
   */
  private settledPose(out: OrientedPose, mix = this.mix): OrientedPose {
    if (this.inFastView()) {
      const view = this.fastView;
      out.target.copy(view.center);
      out.position.copy(view.center).addScaledVector(view.direction, view.distance);
      out.up.copy(view.up);
      return out;
    }
    this.viewAnchor(out.target, mix);
    out.position.copy(out.target).add(this.destinationOffset(this.v1));
    this.desiredUp(out.up);
    return out;
  }

  /** True while the ship view rests in its steady fast-forward view, or is on its way there. */
  private inFastView(): boolean {
    return this.viewNow === 'spacecraft' && this.fastView.on;
  }

  /**
   * Screen "up": the ship's own up in the ship view (so a rocket on the pad
   * stands upright with the ground below), or its steady view's during a
   * time-lapse; otherwise ecliptic north.
   */
  private desiredUp(out: Vector3): Vector3 {
    if (this.inFastView()) return out.copy(this.fastView.up);
    if (this.viewNow === 'spacecraft' && this.chaseReady)
      return out.set(0, 1, 0).applyQuaternion(this.chaseFrame);
    return out.set(0, 1, 0);
  }

  /**
   * Set the camera's up, and have the orbit controls turn about it too.
   * OrbitControls reads its up only when created, so its two internal
   * rotations are updated here (if this three.js version has them).
   */
  private setCameraUp(up: Vector3): void {
    if (this.camera.up.distanceToSquared(up) < 1e-14) return;
    this.camera.up.copy(up);
    const turns = orbitUpTurns(this.controls);
    if (turns) {
      turns.toWorldUp.setFromUnitVectors(up, this.worldUp);
      turns.fromWorldUp.copy(turns.toWorldUp).invert();
    }
  }

  /**
   * The settled offset for the view now (the ship view's follows the ship),
   * in the ship view turned toward a spacewalk's view by `walk` (the
   * close-up's level now unless given; see stepWalk).
   */
  private destinationOffset(out: Vector3, walk = this.walk.level): Vector3 {
    if (this.viewNow === 'spacecraft' && this.chaseReady) {
      // During a spacewalk, from more to the side, so a figure standing along the craft is seen whole.
      this.walkApplied = walk;
      return turnForWalk(out.copy(this.chaseDirection), SPACEWALK_TURN, walk, this.walkTurn)
        .applyQuaternion(this.chaseFrame)
        .multiplyScalar(this.chaseDistance * this.chaseZoom);
    }
    return out.copy(this.settledOffset);
  }

  /** Frame the current view for mission time `at` (now unless given): instantly, or with a camera move. */
  private applyFraming(instant: boolean, at = this.player.time): void {
    // A change to a craft far off is a cut, whatever the move would be (see noteHandOver).
    const handOver = this.farHandOver;
    this.farHandOver = false;
    if (instant) {
      this.endDissolve();
      this.framingOffset(this.settledOffset, this.mix, at);
      this.jumpToSettled();
    } else if (this.dissolve?.phase === 'out' || handOver || this.farMove(at)) {
      this.startDissolve(at);
    } else {
      this.endDissolve();
      this.startTween(this.mix, { at });
    }
  }

  /** True when a move from where the camera is to the view framed for `at` would fly a long way (see DISSOLVE_OUT_MS). */
  private farMove(at: number): boolean {
    this.framingOffset(this.settledOffset, this.mix, at);
    const to = this.settledPose(this.tweenTo);
    const fromLook = this.camera.position.distanceTo(this.controls.target);
    const toLook = to.position.distanceTo(to.target);
    const near = Math.max(Math.min(fromLook, toLook), 1e-9);
    const far = Math.max(fromLook, toLook);
    return far / near > FAR_ZOOM || this.controls.target.distanceTo(to.target) > FAR_TRAVEL * far;
  }

  /**
   * Fade the picture out to a cut to the view framed for `at` (see
   * DISSOLVE_OUT_MS), or carry on with one fading out already. One fading in
   * fades out again from where it is.
   */
  private startDissolve(at: number, chase = false, handOver: number | null = null): void {
    this.cameraTween?.cancel();
    this.cameraTween = null;
    this.cameraMove = false;
    const shown = this.dissolveLevel();
    if (this.dissolve?.phase === 'out') {
      this.dissolve.at = at;
      this.dissolve.chase = chase;
      this.dissolve.handOver = handOver;
    } else {
      // From the picture as faded as it is now, so it never brightens on the way out.
      const fromMs = this.nowMs - (1 - shown) * DISSOLVE_OUT_MS;
      this.dissolve = { phase: 'out', fromMs, at, chase, handOver };
    }
    this.needsRender = true;
  }

  /** How much of the picture shows through a dissolve now, 0 to 1 (1 with none under way). */
  private dissolveLevel(): number {
    const d = this.dissolve;
    if (!d) return 1;
    if (Number.isNaN(d.fromMs)) return 0;
    const ms = d.phase === 'out' ? DISSOLVE_OUT_MS : DISSOLVE_IN_MS;
    const p = MathUtils.clamp((this.nowMs - d.fromMs) / ms, 0, 1);
    return d.phase === 'out' ? 1 - p : p;
  }

  /**
   * Each frame of a dissolve: at the bottom of the fade, cut to the new view;
   * once it has faded in again, end it. Returns true while it holds the
   * camera where it is (fading out), when nothing else should move it.
   */
  private stepDissolve(): boolean {
    const d = this.dissolve;
    if (!d) return false;
    if (d.phase === 'out') {
      if (this.nowMs - d.fromMs < DISSOLVE_OUT_MS) {
        this.showDissolve();
        return true;
      }
      d.phase = 'in';
      d.fromMs = Number.NaN;
      if (d.chase) {
        // Out of the steady view, onto the chase of the craft where it is now (see CUT_LOST_MS).
        this.fastView.on = false;
        this.fastMove = false;
        // Or of the craft a tour's stop ahead is about, far off, as it will be there (see handsOverForStop).
        if (d.handOver !== null) this.handOverEarly(d.handOver);
        this.snapChase();
        this.cutToChase = true;
        // With the close-up for a stop on a spacewalk all there, so the camera is cut to its view.
        this.walkAtCut();
      } else if (this.viewNow === 'spacecraft' && this.fastView.on && !this.wantsFastView()) {
        // A cut made once the clock has stopped (a change of craft at a stop, or a skip to it,
        // while the dissolve away from the steady view was under way) lands on the chase.
        this.fastView.on = false;
        this.fastMove = false;
      }
      this.offsetNow = { ...this.offsetTarget };
      this.applyViewOffset();
      this.framingOffset(this.settledOffset, this.mix, d.at);
      this.jumpToSettled();
      this.showDissolve();
      return false;
    }
    if (Number.isNaN(d.fromMs)) d.fromMs = this.nowMs;
    if (this.nowMs - d.fromMs >= DISSOLVE_IN_MS) this.endDissolve();
    else this.showDissolve();
    return false;
  }

  /** Show the picture as far as the dissolve under way has it (see dissolveLevel). */
  private showDissolve(): void {
    this.canvas.style.transition = 'none';
    this.canvas.style.opacity = String(this.dissolveLevel());
    this.needsRender = true;
  }

  /** End any dissolve: the picture shows in full again. */
  private endDissolve(): void {
    if (!this.dissolve) return;
    this.dissolve = null;
    this.canvas.style.removeProperty('opacity');
    this.canvas.style.removeProperty('transition');
  }

  /** Put the camera where the current view rests now, with no move. */
  private jumpToSettled(): void {
    this.cameraTween?.cancel();
    this.cameraTween = null;
    this.cameraMove = false;
    this.settledPose(this.tweenPose);
    this.setCameraUp(this.tweenPose.up);
    this.applyPose(this.tweenPose);
    this.applyLimits();
  }

  /**
   * After the interface or window changes size: refit unless the person has
   * taken the camera. The camera keeps the direction it looks from (a card
   * changing height never swings it around the body); only its distance
   * changes, as the new clear area needs, and the picture slides so the
   * subject sits in the middle of it (see updateClearArea). A move under way
   * lands on the refitted framing instead.
   */
  private reframeAfterLayout(): void {
    this.needsRender = true;
    if (!this.earth || this.userMovedCamera || this.pendingView) return;
    if (this.viewNow === 'spacecraft') return;
    if (this.cameraTween && !this.cameraTween.done) {
      // A move is under way (a tour starting as its card opens, say): have it land on the framing for the new clear area.
      this.refitOffset(this.settledOffset, this.tweenMix);
      return;
    }
    this.settleDamping();
    this.settledOffset.subVectors(this.camera.position, this.controls.target);
    this.refitOffset(this.settledOffset, this.mix);
    if (this.reducedMotion) this.jumpToSettled();
    else this.startTween(this.mix, { keepOffset: true, move: false, ms: REFRAME_MS });
  }

  /**
   * Fit `offset`, the camera's offset from the view's anchor, to the clear
   * area now, keeping its direction: only its length changes. The Earth and
   * Moon views fit what they were framed for (see framedAt); the journey
   * view has one direction anyway.
   */
  private refitOffset(offset: Vector3, mix: number): void {
    if (this.viewNow === 'journey') {
      this.journeyOffset(offset, mix);
      return;
    }
    if (this.viewNow !== 'earth' && this.viewNow !== 'moon') return;
    if (offset.lengthSq() < 1e-18) return;
    const isEarth = this.viewNow === 'earth';
    const center = isEarth ? this.origin : this.moonSphere(mix).center;
    const radius = isEarth ? EARTH_FRAME_RADIUS : MOON_RADIUS;
    const direction = this.frameDirection.copy(offset).normalize();
    const subject = this.posesAt(this.framedAt, mix);
    offset
      .copy(direction)
      .multiplyScalar(this.bodyDistance(center, radius, direction, subject, this.framedAt, mix));
  }

  private applyPose(pose: CameraPose): void {
    this.controls.target.copy(pose.target);
    this.camera.position.copy(pose.position);
    this.camera.lookAt(pose.target);
    this.needsRender = true;
  }

  /** Settle any leftover drag momentum so it does not resume after a move. */
  private settleDamping(): void {
    const damping = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.updateControls();
    this.controls.enableDamping = damping;
  }

  /** Run the controls from the stage's own code. Returns true if they moved the camera. */
  private updateControls(dt: number | null = null): boolean {
    this.updatingControls = true;
    const changed = this.controls.update(dt);
    this.updatingControls = false;
    return changed;
  }

  /** Keep where the controls put the camera: as the ship view's steady view or chase offset, or the settled offset. */
  private keepCameraOffset(): void {
    if (this.inFastView()) this.readFastView();
    else if (this.viewNow === 'spacecraft' && this.chaseReady) this.readChase();
    else this.settledOffset.subVectors(this.camera.position, this.controls.target);
  }

  /** In the ship view's steady view, take where the camera is as where that view looks from (the visitor turned it). */
  private readFastView(): void {
    const view = this.fastView;
    const offset = this.v1.subVectors(this.camera.position, view.center);
    const distance = offset.length();
    if (distance < 1e-9) return;
    view.direction.copy(offset).divideScalar(distance);
    view.distance = distance;
    view.up.copy(this.camera.up);
  }

  private applyLimits(): void {
    if (this.viewNow === 'spacecraft') return;
    if (this.viewNow === 'journey') {
      this.controls.minDistance = EARTH_RADIUS * 1.5;
    } else {
      const radius = this.viewNow === 'moon' ? MOON_RADIUS : EARTH_FRAME_RADIUS;
      this.controls.minDistance = radius * MIN_DISTANCE_FACTOR;
    }
    this.controls.maxDistance = Math.max(
      MAX_DISTANCE[this.mode],
      this.settledOffset.length() * 1.5,
    );
  }

  private readonly handleControlStart = (): void => {
    // The person took over: stop any camera flight where it is.
    if (this.cameraTween && !this.cameraTween.done) {
      this.cameraTween.cancel();
      this.cameraTween = null;
      this.cameraMove = false;
      this.keepSight = false;
      if (this.inFastView()) this.readFastView();
      else if (this.viewNow === 'spacecraft') this.readChase();
      else this.settledOffset.subVectors(this.camera.position, this.controls.target);
      this.applyLimits();
    }
    this.userMovedCamera = true;
  };

  /**
   * OrbitControls applies some input by itself as it arrives, between
   * frames: each scroll or pinch step, each key press, and (without damping)
   * a drag. The frame's own update then finds nothing new, so keep the move
   * and draw it from here. Otherwise it is not drawn until something else
   * changes, and the ship view puts the camera back where it was.
   */
  private readonly handleControlChange = (): void => {
    if (this.updatingControls) return;
    this.keepCameraOffset();
    this.needsRender = true;
  };

  /** Arrow keys turn the view and +/- zoom while the canvas has focus. */
  private handleKey(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const actions = new Map<string, () => void>([
      ['ArrowLeft', () => this.controls.rotateLeft(KEY_ROTATE_STEP)],
      ['ArrowRight', () => this.controls.rotateLeft(-KEY_ROTATE_STEP)],
      ['ArrowUp', () => this.controls.rotateUp(KEY_ROTATE_STEP)],
      ['ArrowDown', () => this.controls.rotateUp(-KEY_ROTATE_STEP)],
      ['+', () => this.controls.dollyIn(KEY_ZOOM_STEP)],
      ['=', () => this.controls.dollyIn(KEY_ZOOM_STEP)],
      ['-', () => this.controls.dollyOut(KEY_ZOOM_STEP)],
      ['_', () => this.controls.dollyOut(KEY_ZOOM_STEP)],
    ]);
    const action = actions.get(event.key);
    if (!action || !this.controls.enabled) return;
    event.preventDefault();
    this.handleControlStart();
    action();
  }

  /** In the ship view, take the camera's place relative to the ship as the new chase offset. */
  private readChase(): void {
    const offset = this.v1.subVectors(this.camera.position, this.controls.target);
    const distance = offset.length();
    if (distance < 1e-9 || this.chaseDistance <= 0) return;
    this.q1.copy(this.chaseFrame).invert();
    this.chaseDirection.copy(offset).divideScalar(distance).applyQuaternion(this.q1);
    // Without the turn a spacewalk gave the camera (see SPACEWALK_TURN).
    turnForWalk(this.chaseDirection, SPACEWALK_TURN, this.walkApplied, this.walkTurn, true);
    this.chaseZoom = distance / this.chaseDistance;
  }

  /** True when the ship is hidden behind Earth or the Moon from the camera, or out of the clear area. */
  private shipHidden(ship: ShipState): boolean {
    if (!ship.exists) return false;
    if (this.occluded(ship.position)) return true;
    return !this.inClearArea(ship.position, SHIP_EDGE_PX);
  }

  /** True when a point is drawn inside the clear area the interface leaves (in front of the camera), at least `margin` CSS pixels in. */
  private inClearArea(point: Vector3, margin: number): boolean {
    const p = this.v1.copy(point).project(this.camera);
    if (p.z > 1) return false;
    const x = ((p.x + 1) / 2) * this.cssWidth;
    const y = ((1 - p.y) / 2) * this.cssHeight;
    const i = this.clearInsets;
    return (
      x >= i.left + margin &&
      x <= this.cssWidth - i.right - margin &&
      y >= i.top + margin &&
      y <= this.cssHeight - i.bottom - margin
    );
  }

  /**
   * In the Earth and Moon views, a followed ship out of the clear area that
   * a reframing cannot bring in (it is far from the body, on its way between
   * Earth and the Moon) gets a small arrow of its color at the clear area's
   * edge, pointing toward it. Not when it is behind the body.
   */
  private updatePointer(tanHalf: number): void {
    const pointer = this.pointer;
    if (!pointer) return;
    pointer.visible = false;
    const ship = this.subject();
    // Toward where its model is drawn (a stand-in's, in fast forward).
    const at = this.drawnOf(ship).position;
    if ((this.viewNow !== 'earth' && this.viewNow !== 'moon') || !ship.exists || this.occluded(at))
      return;
    if (this.inClearArea(at, SHIP_EDGE_PX)) return;
    const p = this.v1.copy(at).project(this.camera);
    // Behind the camera, the projection is mirrored.
    if (p.z > 1) p.multiplyScalar(-1);
    const i = this.clearInsets;
    const cx = (i.left + this.cssWidth - i.right) / 2;
    const cy = (i.top + this.cssHeight - i.bottom) / 2;
    const dx = ((p.x + 1) / 2) * this.cssWidth - cx;
    const dy = ((1 - p.y) / 2) * this.cssHeight - cy;
    const halfW = (this.cssWidth - i.left - i.right) / 2 - POINTER_INSET_PX;
    const halfH = (this.cssHeight - i.top - i.bottom) / 2 - POINTER_INSET_PX;
    if (halfW <= 0 || halfH <= 0 || (dx === 0 && dy === 0)) return;
    const t = Math.min(
      dx !== 0 ? halfW / Math.abs(dx) : Infinity,
      dy !== 0 ? halfH / Math.abs(dy) : Infinity,
    );
    const x = cx + dx * t;
    const y = cy + dy * t;
    pointer.position
      .set((x / this.cssWidth) * 2 - 1, 1 - (y / this.cssHeight) * 2, 0.5)
      .unproject(this.camera);
    pointer.scale.setScalar((2 * POINTER_PX * tanHalf) / this.cssHeight);
    const material = pointer.material as SpriteMaterial;
    // The arrow is drawn pointing up; turn it toward the ship (screen y runs down).
    material.rotation = Math.atan2(-dy, dx) - Math.PI / 2;
    material.color.setHex(ship.color);
    pointer.visible = true;
  }

  /** An arrow pointing up, drawn once (tinted by the pointer's color). */
  private arrowTexture(): CanvasTexture {
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const g = canvas.getContext('2d');
    if (g) {
      g.lineJoin = 'round';
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(5, 8, 13, 0.95)';
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(size / 2, 3);
      g.lineTo(size - 5, size - 6);
      g.lineTo(size / 2, size - 12);
      g.lineTo(5, size - 6);
      g.closePath();
      g.stroke();
      g.fill();
    }
    return new CanvasTexture(canvas);
  }

  /** A small label in plain words (a part left behind's), drawn once; it hangs from its top (see updateLabels). */
  private labelSprite(text: string): Sprite {
    const ratio = 2;
    const font = `${12 * ratio}px system-ui, -apple-system, sans-serif`;
    const canvas = document.createElement('canvas');
    const g = canvas.getContext('2d');
    // Up to two lines of at most about 190 CSS pixels.
    const lines: string[] = [];
    if (g) {
      g.font = font;
      let line = '';
      for (const word of text.split(/\s+/)) {
        const next = line ? `${line} ${word}` : word;
        if (g.measureText(next).width > 190 * ratio && line) {
          lines.push(line);
          line = word;
        } else line = next;
      }
      if (line) lines.push(line);
      if (lines.length > 2) lines.splice(2, lines.length - 2, `${lines[1]}…`);
      const width = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + 8 * ratio;
      canvas.width = width;
      canvas.height = lines.length * 16 * ratio + 4 * ratio;
      g.font = font;
      g.textAlign = 'center';
      g.textBaseline = 'top';
      g.shadowColor = 'rgba(0, 0, 0, 0.9)';
      g.shadowBlur = 3 * ratio;
      g.fillStyle = '#e8ecf1';
      lines.forEach((l, k) => g.fillText(l, width / 2, 2 * ratio + k * 16 * ratio));
    }
    const sprite = new Sprite(
      new SpriteMaterial({
        map: new CanvasTexture(canvas),
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
        sizeAttenuation: false,
      }),
    );
    sprite.center.set(0.5, 1);
    sprite.userData['aspect'] = canvas.width / Math.max(1, canvas.height);
    sprite.userData['pixels'] = canvas.height / ratio;
    sprite.visible = false;
    // It is drawn away from the point it hangs from, so that point's being off screen says nothing.
    sprite.frustumCulled = false;
    sprite.renderOrder = 11;
    return sprite;
  }

  /** True when the line from the camera to `point` passes through Earth or the Moon. */
  private occluded(point: Vector3): boolean {
    return (
      this.segmentHitsSphere(this.camera.position, point, this.origin, EARTH_RADIUS * 0.995) ||
      this.segmentHitsSphere(this.camera.position, point, this.moonCenter, MOON_RADIUS * 0.995)
    );
  }

  private segmentHitsSphere(from: Vector3, to: Vector3, center: Vector3, radius: number): boolean {
    const d = this.v2.subVectors(to, from);
    const f = this.v3.subVectors(from, center);
    const a = d.dot(d);
    const b = 2 * f.dot(d);
    const c = f.dot(f) - radius * radius;
    const disc = b * b - 4 * a * c;
    if (a < 1e-12 || disc < 0) return false;
    const root = Math.sqrt(disc);
    const t1 = (-b - root) / (2 * a);
    const t2 = (-b + root) / (2 * a);
    return (t1 > 0 && t1 < 1) || (t2 > 0 && t2 < 1) || (t1 < 0 && t2 > 1);
  }

  /**
   * Per frame: keep the camera on its anchor, follow the ship, and run any
   * move. In the Earth and Moon views the camera holds still unless the
   * visitor moves it, a view is asked for, the layout changes (a refit, see
   * reframeAfterLayout), or the clock jumps (`jumped`: a seek, never a pause
   * or a slow frame) and leaves the followed ship hidden.
   */
  private updateCamera(dt: number, jumped: boolean): boolean {
    let moved = false;

    // A move into the ship view framed for a later moment holds until the clock gets there or stops.
    if (
      this.chaseAt !== null &&
      (!this.player.playing || this.player.time >= this.chaseAt || this.viewNow !== 'spacecraft')
    ) {
      this.endChaseAt(true);
    }

    const shipView = this.viewNow === 'spacecraft';
    // A jump of the clock leaves behind any stop a tour's trip was heading for.
    if (jumped) this.stopAhead = null;
    if (this.pendingView) {
      const instant = this.pendingView === 'instant' || this.reducedMotion;
      const at = this.pendingAt ?? this.player.time;
      this.pendingView = null;
      this.pendingAt = null;
      // A ship view framed for a later moment, once the seek made with it is in place (a tour's
      // run-up): when the craft followed then is far from the one followed now, it is the one
      // chased from the start, so the clock does not stop on a change of craft (see setView).
      if (
        shipView &&
        at > this.player.time &&
        this.chaseOverride === null &&
        this.farHandOverAt(at)
      )
        this.handOverEarly(at);
      this.applyFraming(instant, at);
      moved = true;
    }
    // A jump of the clock, a stopped clock or another view ends the trip to the stop that a cut
    // to the chase was for: the picture shows again at once, and the camera goes as a jump puts it.
    if (jumped || !this.player.playing || !shipView) {
      this.cutPending = false;
      this.cutToChase = false;
      if (jumped && this.dissolve?.chase) this.endDissolve();
    }
    // A dissolve fading out holds the picture where it is until the cut (see DISSOLVE_OUT_MS).
    if (this.stepDissolve()) return true;
    if (moved) {
      // The view asked for is framed: nothing below starts another move this frame.
    } else if (shipView && this.chaseReady && this.handsOverForStop()) {
      // The tour's stop ahead is about a craft far off: the picture dissolves to it on the way.
    } else if (shipView && this.chaseReady && this.fastView.on && this.cutsForStop()) {
      // The craft stops racing: the picture dissolves from the steady view to its chase (see CUT_LOST_MS).
    } else if (shipView && this.chaseReady && this.fastView.on && this.leavesForStop()) {
      // Off for the tour's stop ahead in time to rest there as the clock stops (see leavesForStop).
    } else if (shipView && this.chaseReady && this.wantsFastView() !== this.fastView.on) {
      // The followed craft went into fast forward, or came out of it (or the clock
      // stopped, which shows it at its true place): the ship view moves to its
      // steady view of the body, or back to the chase, in one move around the
      // body, as a change of view does. A tour trip waiting to move the camera to
      // its stop's view moves it as fast forward ends (see src/app/tour.ts), which
      // replaces the move back with one from the steady view to the stop's.
      this.setFastView(!this.fastView.on, jumped);
      moved = true;
    } else if (
      jumped &&
      !this.userMovedCamera &&
      (this.viewNow === 'earth' || this.viewNow === 'moon')
    ) {
      // After a jump of the clock, bring the ship back into view if it is hidden, in
      // one swing around the body. (The journey view keeps its one orientation; the
      // ship view follows anyway.)
      const tweening = this.cameraTween !== null && !this.cameraTween.done;
      if (!tweening && this.shipHidden(this.subject())) {
        this.applyFraming(this.reducedMotion);
        moved = true;
      }
    }
    // The visitor can turn the steady view, but not cut short a move into it or out of it.
    const fastMoving = this.fastMove && this.cameraTween !== null;
    this.controls.enabled = !fastMoving;
    const into = this.fastView.on ? 1 : 0;
    this.fastView.level = fastMoving ? Math.abs(1 - into - this.tweenProgress) : into;

    if (shipView && this.chaseReady) this.followChase(dt, jumped);

    if (this.cameraTween) {
      this.cameraTween.step(this.nowMs);
      moved = true;
      if (this.cameraTween.done) {
        this.cameraTween = null;
        this.endMove();
        this.controls.enabled = true;
        this.applyLimits();
        this.updateControls();
      }
      return moved;
    }

    // Settled: carry the camera with its anchor, keeping the view's up.
    this.setCameraUp(this.desiredUp(this.v1));
    this.viewAnchor(this.anchor);
    const delta = this.v1.subVectors(this.anchor, this.controls.target);
    if (delta.lengthSq() > 0) {
      this.controls.target.copy(this.anchor);
      this.camera.position.add(delta);
      // The controls nudge the target by rounding errors each frame; only a real move needs drawing, so a still scene stops drawing.
      if (delta.lengthSq() > 1e-24) moved = true;
    }
    if (this.viewNow === 'spacecraft' && this.chaseReady) {
      // After a move to the chase as it will be at a stop, the camera waits there for the clock.
      const held = this.holdRest && this.chaseAt !== null;
      const pose = held ? this.chaseRestPose(this.restPose) : this.settledPose(this.restPose);
      this.controls.target.copy(pose.target);
      this.camera.position.copy(pose.position);
      const steady = this.fastView.on;
      if (steady) {
        this.setCameraUp(pose.up);
        this.camera.lookAt(pose.target);
        this.controls.minDistance = this.fastView.radius * MIN_DISTANCE_FACTOR;
        this.controls.maxDistance = Math.max(this.fastView.distance * 4, MAX_DISTANCE[this.mode]);
      } else {
        this.controls.minDistance = this.chaseDistance * 0.08;
        this.controls.maxDistance = this.chaseDistance * 40;
      }
      // Draw only when the camera has moved by more than a fraction of a pixel (the chase eases to rest): a stopped clock then draws nothing.
      const scale = steady ? this.fastView.distance : this.chaseDistance;
      const tolerance = 2e-5 * Math.max(scale, 1e-6);
      if (
        this.camera.position.distanceToSquared(this.lastChasePosition) > tolerance * tolerance ||
        this.controls.target.distanceToSquared(this.lastChaseTarget) > tolerance * tolerance ||
        this.camera.up.distanceToSquared(this.lastChaseUp) > 4e-10
      ) {
        moved = true;
        this.lastChasePosition.copy(this.camera.position);
        this.lastChaseTarget.copy(this.controls.target);
        this.lastChaseUp.copy(this.camera.up);
      }
    }
    const changed = this.updateControls(dt);
    // A turn of the ship view's steady view is kept as that view, and of the chase as the chase's offset.
    if (changed) this.keepCameraOffset();
    return moved || changed;
  }

  /** Clear what the camera move just ended or dropped had set (the caller clears cameraTween). */
  private endMove(): void {
    this.cameraMove = false;
    this.fastMove = false;
    this.keepSight = false;
    this.calmMove = false;
    this.fixedEnd = false;
  }

  /**
   * True when the ship view should show its steady view: from the moment the
   * followed craft goes into fast forward (before the interface is told, so
   * the camera does not first whirl round the body after a craft lapping too
   * fast to watch) until the interface is told it has ended; never with the
   * clock stopped, nor on a move to a later moment (see chaseAt).
   */
  private wantsFastView(): boolean {
    if (this.viewNow !== 'spacecraft' || this.chaseAt !== null || !this.player.playing)
      return false;
    // Cut to the chase as its craft stopped racing, it stays there while the mark fades.
    return this.followed.fast || (this.fastForwardShown && !this.cutToChase);
  }

  /**
   * Move the ship view into its steady view (`on`) or back out to the chase:
   * one calm move round the body (see planCalm and calmMs), as long as its
   * turn, roll and change of the body's share need (see CALM_ROLL_DEG_PER_S
   * and the limits beside it), up to CALM_MOVE_MAX_MS, which `moving`
   * reports. With a tour's stop ahead too soon for that move back to the
   * chase as it follows its craft, it heads for the chase as it will be at
   * the stop, in the time left (see setOffForStop). On a tour's trip a move
   * back whose turn and roll would not keep to the calm limits in its time,
   * or that would set off with the craft hidden from the steady view, is not
   * flown: the picture dissolves to the chase instead (see leaveForStop).
   * Going in, it sets off from where the camera is, not from the chase, which
   * then follows a craft lapping its body too fast to watch; coming out it
   * keeps the craft, drawn again, in sight. Either way the body's top edge
   * never sinks lower in the picture than it is at either end (see
   * keepBodyUp), so the body does not drop out of the bottom of the picture,
   * behind the card, as the camera backs away from it. After a jump of the
   * clock, or under reduced motion, it is there at once.
   */
  private setFastView(on: boolean, jumped: boolean): void {
    if (on) this.updateFastView();
    else if (this.chaseReady) this.snapChase();
    if (this.stopAhead) this.stopAhead.needMs = Number.NaN;
    const stop = !on && !jumped && !this.reducedMotion ? this.usableStop() : null;
    const end = stop ? this.chaseAtTime(stop.at, this.stopLater)?.pose : null;
    if (stop && end) {
      // A tour's stop ahead too soon for the move back to the chase as it follows its craft: to the
      // chase as it will be at the stop, in the time left, where a calm move fits; where none does,
      // or the craft is hidden from the steady view, a dissolve (see leavesForStop).
      const step = leaveForStop({
        leftMs: stop.endMs - this.nowMs,
        needMs: this.calmMs(this.cameraPose(this.nowPose), end, this.fastBody()),
        rollMs: this.calmRollMs,
        shortestMs: CAMERA_MOVE_MS[0],
        racing: false,
        hidden: this.shipHidden(this.followed),
      });
      if (step.way === 'fly') {
        this.setOffForStop(stop, step.ms);
        return;
      }
      if (step.way === 'dissolve') {
        this.startDissolve(this.player.time, true);
        return;
      }
    }
    this.fastView.on = on;
    if (jumped || this.reducedMotion) {
      this.jumpToSettled();
      return;
    }
    this.startTween(this.mix, { keepOffset: true, sight: !on, body: true, calm: true });
    this.fastMove = this.cameraTween !== null;
    if (stop && this.calmMove && !calmFits(this.calmRollMs, CALM_MOVE_MAX_MS)) {
      // On a tour's trip, back to the chase as it follows its craft only where that keeps to the
      // calm limits too: else the picture dissolves there.
      this.startDissolve(this.player.time, true);
      this.endMove();
    }
  }

  /**
   * A tour's trip will stop the clock at mission time `at`, `inSeconds` real
   * seconds from now, and leaves the camera in its view on the way. A move
   * out of the ship view's steady view then sets off soon enough to come to
   * rest as the clock stops, and goes as calmly as that time allows (see
   * leavesForStop). Anything else that moves the clock or the camera
   * forgets it.
   */
  expectStop(at: number, inSeconds: number): void {
    if (!Number.isFinite(at) || !(inSeconds > 0)) return;
    this.stopAhead = { at, endMs: performance.now() + inSeconds * 1000, needMs: Number.NaN };
  }

  /** The tour's stop ahead (see expectStop), while it is still ahead and the clock runs toward it. */
  private usableStop(): StopAhead | null {
    const stop = this.stopAhead;
    if (!stop) return null;
    if (!this.player.playing || this.player.time >= stop.at || this.viewNow !== 'spacecraft') {
      this.stopAhead = null;
      return null;
    }
    return stop;
  }

  /**
   * In the ship view's steady view, with a tour's stop ahead: set off for the
   * chase as it will be at the stop once the calm move there would only just
   * get there in time, so the camera comes to rest as the clock stops however
   * far round its ring the craft will be by then. Fast forward may still be
   * on: the move heads for where the craft will be, held still, never for
   * where it races round now. Where the move's turn and roll would not keep
   * to the calm limits in the time it would have (the time-lapse ended late
   * in a short trip, or the chase's horizon stands far from the steady
   * view's), or the craft has stopped racing where the steady view cannot see
   * it, the steady view holds for a dissolve to the chase instead (see
   * leaveForStop and cutsForStop). Returns true when it sets off, or the
   * dissolve starts.
   */
  private leavesForStop(): boolean {
    if (this.cameraTween || this.reducedMotion || this.cutPending) return false;
    const stop = this.usableStop();
    if (!stop) return false;
    if (Number.isNaN(stop.needMs)) {
      const end = this.chaseAtTime(stop.at, this.stopLater)?.pose;
      if (!end) {
        this.stopAhead = null;
        return false;
      }
      stop.needMs = this.calmMs(this.cameraPose(this.nowPose), end, this.fastBody());
      stop.rollMs = this.calmRollMs;
    }
    const racing = this.followed.fast;
    const step = leaveForStop({
      leftMs: stop.endMs - this.nowMs,
      needMs: stop.needMs,
      rollMs: stop.rollMs ?? Number.NaN,
      shortestMs: CAMERA_MOVE_MS[0],
      racing,
      hidden: !racing && this.shipHidden(this.followed),
    });
    if (step.way === 'wait') return false;
    if (step.way === 'dissolve') {
      // No calm move fits: the steady view holds for a dissolve to the chase as its craft stops racing.
      this.cutPending = true;
      return this.cutsForStop();
    }
    const [chaseAt, chaseOverride, holdRest] = [this.chaseAt, this.chaseOverride, this.holdRest];
    const ms = step.ms;
    this.setOffForStop(stop, ms);
    if (!this.losesCraft(stop, ms)) return true;
    // Not flown: the steady view holds for a dissolve to the chase (see CUT_LOST_MS).
    (this.cameraTween as Tween | null)?.cancel();
    this.cameraTween = null;
    this.endMove();
    this.chaseAt = chaseAt;
    this.chaseOverride = chaseOverride;
    this.holdRest = holdRest;
    this.fastView.on = true;
    this.stopAhead = stop;
    this.cutPending = true;
    return false;
  }

  /**
   * The steady view holding for a dissolve to the chase (see CUT_LOST_MS and leaveForStop):
   * start it as the followed craft stops racing, its stand-in fading out.
   * Returns true when it starts.
   */
  private cutsForStop(): boolean {
    if (!this.cutPending || this.followed.fast) return false;
    this.cutPending = false;
    this.startDissolve(this.player.time, true);
    return true;
  }

  /**
   * On a tour's trip whose stop is about a craft far from the one chased now
   * (see HANDOVER_FAR_RADII; Gemini 8's trip from the Agena in orbit to the
   * crew's liftoff): change craft on the way, through a dissolve, so the stop
   * arrives with the camera at rest on the craft its card is about. Made at
   * the stop, the change flew the camera across Earth with the clock stopped.
   * Under the time-lapse the steady view holds, moving nowhere, and the
   * dissolve out of it goes to that craft as the one followed now stops
   * racing; with none, it comes in time to end before the clock stops (see
   * handOverStep). Returns true when the dissolve starts.
   */
  private handsOverForStop(): boolean {
    if (this.reducedMotion || this.dissolve || this.chaseAt !== null) return false;
    const stop = this.usableStop();
    if (!stop || !this.farHandOverAt(stop.at)) return false;
    const step = handOverStep({
      leftMs: stop.endMs - this.nowMs,
      dissolveMs: DISSOLVE_OUT_MS + DISSOLVE_IN_MS,
      timeLapse: this.fastView.on,
      racing: this.followed.fast,
    });
    if (step === 'wait') return false;
    if (step === 'hold') {
      // No move out of the steady view toward the craft followed now (see leavesForStop).
      this.cutPending = true;
      return false;
    }
    this.cutPending = false;
    this.startDissolve(this.player.time, true, stop.at);
    return true;
  }

  /**
   * Chase the ship followed at mission time `at` as it will be then, from
   * now until the clock stops or gets there (see chaseAt): a change of craft
   * made before the clock gets to it.
   */
  private handOverEarly(at: number): void {
    this.chaseAt = at;
    this.chaseOverride = this.followedAt(at);
    this.earlySubject = this.chaseOverride;
    this.holdRest = false;
  }

  /**
   * True when the calm move just set off for `stop` (see setOffForStop), `ms`
   * long, would lose its craft for more than CUT_LOST_MS: with the clock taken
   * to run evenly to the stop, from when the craft would no longer be in fast
   * forward (its model drawn at its true place again), its place out of the
   * clear area or behind a body, seen from the move's camera then.
   */
  private losesCraft(stop: { at: number }, ms: number): boolean {
    const body = this.swingBody(this.tweenFrom, this.tweenTo);
    const ship = this.chased();
    const index = this.ships.indexOf(ship);
    if (!body || index < 0 || !this.cameraTween) return false;
    const story = this.player.story;
    const from = this.player.storyTime;
    const to = story.toStory(stop.at);
    const storyPerSecond = (to - from) / Math.max(ms / 1000, 1e-3);
    let fast = ship.fast;
    let lost = 0;
    for (let i = 1; i <= CUT_SAMPLES; i += 1) {
      const u = i / CUT_SAMPLES;
      const s = from + (to - from) * u;
      const t = story.toElapsed(s);
      const a = Math.max(0, s - 0.02);
      const b = Math.min(story.duration, s + 0.02);
      const pace =
        b > a ? ((story.toElapsed(b) - story.toElapsed(a)) / (b - a)) * storyPerSecond : 0;
      fast = inFastForward(this.turnRate(ship, index, t) * pace, fast);
      if (fast) continue;
      if (!this.path.position(ship.id, t, this.mix, this.scratch)) continue;
      const place = this.cutShip.fromArray(this.scratch);
      this.movePose(body, easeMove(u), this.tweenTo, this.cutPose, place, this.swingWay, place);
      if (!this.seenFrom(this.cutPose, place)) lost += ms / CUT_SAMPLES;
    }
    return lost > CUT_LOST_MS;
  }

  /**
   * True when `point`, seen from `pose`, is not behind Earth or the Moon,
   * nor farther out of the clear area than a craft drawn there reaches
   * (SHIP_EDGE_PX): a craft passing close by the card's edge is still seen.
   */
  private seenFrom(pose: OrientedPose, point: Vector3): boolean {
    const camera = this.camera;
    this.keptPosition.copy(camera.position);
    this.keptQuaternion.copy(camera.quaternion);
    this.keptUp.copy(camera.up);
    camera.position.copy(pose.position);
    camera.up.copy(pose.up);
    camera.lookAt(pose.target);
    camera.updateMatrixWorld();
    const seen = !this.occluded(point) && this.inClearArea(point, -SHIP_EDGE_PX);
    camera.position.copy(this.keptPosition);
    camera.quaternion.copy(this.keptQuaternion);
    camera.up.copy(this.keptUp);
    camera.updateMatrixWorld();
    return seen;
  }

  /** Leave the steady view for the chase as it will be at `stop`, in a calm move of `ms` milliseconds. */
  private setOffForStop(stop: { at: number }, ms: number): void {
    this.stopAhead = null;
    this.fastView.on = false;
    this.chaseAt = stop.at;
    const ship = this.followedAt(stop.at);
    if (ship !== this.followed && ship.exists) this.chaseOverride = ship;
    // Setting off while the craft still races round, unseen at its true place, the move keeps no
    // sight of it: it would whirl after the true place.
    const racing = this.followed.fast || this.fastForwardShown;
    this.holdRest = true;
    this.startTween(this.mix, {
      at: stop.at,
      sight: !racing,
      body: true,
      calm: true,
      fixedEnd: true,
      ms,
    });
    this.fastMove = this.cameraTween !== null;
  }

  /** The body the steady view looks at. */
  private fastBody(): 'earth' | 'moon' {
    return this.fastView.radius === MOON_RADIUS ? 'moon' : 'earth';
  }

  /** Where the camera is now, with its up, into `out`. */
  private cameraPose(out: OrientedPose): OrientedPose {
    out.position.copy(this.camera.position);
    out.target.copy(this.controls.target);
    out.up.copy(this.camera.up);
    return out;
  }

  /**
   * Put the chase on its ship as it is now, at once. Under the steady view it
   * is put there each frame (see followChase), but only after the frame's
   * camera move has set off: the move out of that view would otherwise set
   * off for where the chase was a frame before, which in a time-lapse is a
   * long way round the orbit, and then chase it round.
   */
  private snapChase(): void {
    const ship = this.chaseSubject();
    this.chaseFrameFor(ship, this.chaseFrame);
    this.chaseDistance = this.chaseAutoDistance(ship);
    const body = this.nearerBody(ship.position);
    const last = this.chaseRadial;
    last.ship = this.chased();
    last.body = body;
    last.direction.subVectors(ship.position, this.bodyCenter(body)).normalize();
  }

  /**
   * The ship view's chase, each frame: its frame turns with the chased ship
   * (see chaseFrameFor), and its distance eases to the ship's. The frame is
   * carried around the body the ship circles as the ship goes around it, so
   * in orbit the horizon stays level however fast the clock runs (a frame
   * that only eased after the ship would trail it, tilted the more the faster
   * it went). Whatever else turns the frame it eases to, over about
   * CHASE_TURN_SECONDS but never faster than CHASE_TURN_MAX_DEG_PER_S. After a
   * jump of the clock, under reduced motion, and while the steady
   * fast-forward view hides the chase, the frame is where the ship is at once.
   */
  private followChase(dt: number, jumped: boolean): void {
    // Back to the chase's own frame under last frame's turn toward a stop, while that goes on.
    if (this.chaseHeading) {
      this.chaseHeading = false;
      if (!jumped && this.usableStop()) {
        this.chaseFrame.copy(this.chaseOwnFrame);
        this.chaseDistance = this.chaseOwnDistance;
      }
    }
    this.followChaseOwn(dt, jumped);
    if (!jumped && !this.reducedMotion && !this.chaseHeld) {
      // Under the steady view nothing heads for the stop; out of it, heading begins afresh from there.
      if (this.fastView.on) this.forgetHeading();
      else this.headForStop();
    }
  }

  /**
   * On a tour trip, turn the chase toward its frame at the stop, by a share
   * that eases in and out (a smoothstep in frame time) from none where it
   * begins to all of it when the clock is due at the stop, and its distance
   * likewise. It begins CHASE_STOP_SECONDS before the stop, or sooner for a
   * turn still to make that a calm rate needs longer for (see
   * CHASE_STOP_DEG_PER_S). A turn begun in time is made from the chase's own
   * frame as it follows its craft (kept, so the share is of the way from it
   * each frame, not compounded); a longer one from the frame the chase had as
   * it began, one way round: from a frame that keeps moving, the turn near
   * half a turn it can be would go one way round on one frame and the other
   * on the next, and the craft's own turning would show through it.
   */
  private headForStop(): void {
    const stop = this.usableStop();
    if (!stop) return;
    const left = (stop.endMs - this.nowMs) / 1000;
    // Worked out each frame: a craft that comes to rest (a landing) keeps the heading the chase
    // had last, so its frame there is known only as the chase gets there.
    const end = this.chaseAtTime(stop.at, this.stopLater);
    if (!end) return;
    if (stop.fromMs === undefined) {
      const toGo = MathUtils.radToDeg(this.chaseFrame.angleTo(end.frame));
      const soonest = Math.max(CHASE_STOP_SECONDS, toGo / CHASE_STOP_DEG_PER_S);
      // Before the soonest it can begin it is too soon whether or not the craft circles its
      // body, so that is looked for only from then on.
      if (left > soonest) return;
      // Not sooner while the craft circles its body: it may yet go into fast forward, and the
      // steady view then comes first (the turn begins afresh after it, see forgetHeading).
      const circling = !Number.isNaN(this.closedLap(this.chased(), this.player.time));
      const need = circling ? CHASE_STOP_SECONDS : soonest;
      if (left > need) return;
      stop.fromMs = this.nowMs;
      if (left > CHASE_STOP_SECONDS) {
        // The way round it takes from here: the shorter, as it begins.
        stop.startFrame = this.chaseFrame.clone();
        stop.turn = new Quaternion()
          .copy(end.frame)
          .multiply(this.q2.copy(this.chaseFrame).invert());
        if (stop.turn.w < 0) stop.turn.set(-stop.turn.x, -stop.turn.y, -stop.turn.z, -stop.turn.w);
      }
    }
    // From nothing when it begins to all of it when the clock is due at the stop, eased in frame
    // time (the mission clock slows into the stop, so by it the turn would end early and quickly).
    const share =
      stop.endMs > stop.fromMs ? smoothstepBetween(stop.fromMs, stop.endMs, this.nowMs) : 0;
    this.chaseOwnFrame.copy(this.chaseFrame);
    this.chaseOwnDistance = this.chaseDistance;
    this.chaseHeading = true;
    if (stop.startFrame && stop.turn) {
      // The turn from where it began to the stop's frame now, the same way round as last frame.
      const turn = this.q3.copy(end.frame).multiply(this.q2.copy(stop.startFrame).invert());
      if (turn.dot(stop.turn) < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
      stop.turn.copy(turn);
      partTurn(turn, share, turn.w < 0, this.q2);
      this.chaseFrame.copy(this.q2).multiply(stop.startFrame);
    } else {
      this.chaseFrame.slerp(end.frame, share);
    }
    this.chaseDistance += (end.distance - this.chaseDistance) * share;
  }

  /** Forget any turn toward the stop ahead begun before the steady view came on (see headForStop). */
  private forgetHeading(): void {
    const stop = this.stopAhead;
    if (!stop) return;
    delete stop.fromMs;
    delete stop.startFrame;
    delete stop.turn;
  }

  /** The chase as it follows its craft (see followChase). */
  private followChaseOwn(dt: number, jumped: boolean): void {
    const ship = this.chaseSubject();
    const target = this.chaseFrameFor(ship, this.q1);
    const auto = this.chaseAutoDistance(ship);
    const body = this.nearerBody(ship.position);
    const radial = this.f3.subVectors(ship.position, this.bodyCenter(body)).normalize();
    const last = this.chaseRadial;
    const carried =
      last.ship === this.chased() && last.body === body && last.direction.dot(radial) > 0;
    const stayed = carried && last.direction.angleTo(radial) < CHASE_SAME_SPOT_RAD;
    if (carried) {
      // Weighted by how far the up is that body's vertical: far off, the frame holds to ecliptic north.
      const weight = body === 'moon' ? this.upWeights.moon : this.upWeights.earth;
      const angle = last.direction.angleTo(radial) * weight;
      const most = MathUtils.degToRad(CHASE_CARRY_MAX_DEG_PER_S) * dt;
      this.q2.setFromUnitVectors(last.direction, radial);
      this.q3.identity().slerp(this.q2, angle > most ? (weight * most) / angle : weight);
      this.chaseFrame.premultiply(this.q3);
    }
    last.ship = this.chased();
    last.body = body;
    last.direction.copy(radial);
    // A jump of the clock between two moments the craft rests on one spot leaves the picture
    // where it was, until the craft moves: the frame its heading would want then may differ.
    if (jumped && stayed) this.chaseHeld = true;
    else if (!stayed) this.chaseHeld = false;
    if (this.chaseHeld && !this.fastView.on) return;
    if (jumped || this.reducedMotion || this.fastView.on) {
      this.chaseFrame.copy(target);
      this.chaseDistance = auto;
      return;
    }
    easeChaseTurn(this.chaseFrame, target, dt);
    this.chaseDistance +=
      (auto - this.chaseDistance) * (1 - Math.exp(-dt / CHASE_DISTANCE_SECONDS));
  }

  /* ---------------------------------------------------------------- */
  /* Layout                                                            */
  /* ---------------------------------------------------------------- */

  private listen(target: EventTarget, type: string, handler: (event: Event) => void): void {
    target.addEventListener(type, handler);
    this.cleanups.push(() => target.removeEventListener(type, handler));
  }

  private updateClearArea(): void {
    const width = this.cssWidth;
    const height = this.cssHeight;
    const top = Math.min(Math.max(0, this.insets.top), height * 0.4);
    const bottom = Math.min(Math.max(0, this.insets.bottom), height * 0.7);
    const left = Math.min(Math.max(0, this.insets.left), width * 0.4);
    const right = Math.min(Math.max(0, this.insets.right), width * 0.6);
    Object.assign(this.clearInsets, { top, right, bottom, left });
    this.clear.width = Math.max(0.25, (width - left - right) / width);
    this.clear.height = Math.max(0.25, (height - top - bottom) / height);
    // Shift the picture so the view's axis passes through the middle of the clear area.
    this.offsetTarget = { x: (right - left) / 2, y: (bottom - top) / 2 };
    if (this.reducedMotion || !this.running) this.offsetNow = { ...this.offsetTarget };
    this.applyViewOffset();
  }

  private applyViewOffset(): void {
    const { x, y } = this.offsetNow;
    if (Math.abs(x) < 0.25 && Math.abs(y) < 0.25) {
      this.camera.clearViewOffset();
    } else {
      this.camera.setViewOffset(this.cssWidth, this.cssHeight, x, y, this.cssWidth, this.cssHeight);
    }
    this.camera.updateProjectionMatrix();
  }

  /** Ease the picture's shift toward its target. Returns true while it moves. */
  private updateViewOffset(dt: number): boolean {
    // A dissolve fading out holds the picture as it is; the cut puts the shift where it belongs.
    if (this.dissolve?.phase === 'out') return false;
    const dx = this.offsetTarget.x - this.offsetNow.x;
    const dy = this.offsetTarget.y - this.offsetNow.y;
    if (Math.abs(dx) < 0.25 && Math.abs(dy) < 0.25) {
      if (dx !== 0 || dy !== 0) {
        this.offsetNow.x = this.offsetTarget.x;
        this.offsetNow.y = this.offsetTarget.y;
        this.applyViewOffset();
        return true;
      }
      return false;
    }
    const k = this.reducedMotion ? 1 : 1 - Math.exp(-dt / OFFSET_SECONDS);
    this.offsetNow.x += dx * k;
    this.offsetNow.y += dy * k;
    this.applyViewOffset();
    return true;
  }

  private handleResize(): void {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.cssWidth = width;
    this.cssHeight = height;
    const ratio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.fov = fieldOfViewFor(this.camera.aspect);
    this.updateClearArea();
    for (const line of this.lines) line.setResolution(width, height);
    for (const ship of this.ships) ship.ring?.setResolution(width, height);
    for (const set of [this.eventMarkers, this.earthSites, this.moonSites])
      set?.setPixelRatio(ratio);
    this.reframeAfterLayout();
    // Draw right away so the canvas never shows a stretched frame.
    if (this.earth && this.drawing) this.renderFrame(0);
  }

  /* ---------------------------------------------------------------- */
  /* The loop                                                          */
  /* ---------------------------------------------------------------- */

  private nowMs = 0;

  /**
   * Stop drawing while something covers the whole view (an extra's sheet
   * with a 3D view of its own), and start again: the frame loop stops, and
   * on resuming one fresh frame is drawn with the camera and the clock
   * where they are.
   */
  setDrawing(drawing: boolean): void {
    if (drawing === this.drawing) return;
    this.drawing = drawing;
    if (drawing) {
      this.needsRender = true;
      if (this.earth) {
        this.updateWorld(true);
        this.updateShips();
        this.renderFrame(0, true);
      }
    }
    this.syncLoop();
  }

  private syncLoop(): void {
    const shouldRun = this.running && this.drawing && document.visibilityState === 'visible';
    if (shouldRun) {
      this.lastFrameMs = null;
      this.renderer.setAnimationLoop(this.tick);
    } else {
      this.renderer.setAnimationLoop(null);
    }
  }

  /**
   * Ease how much of the return fade the lines show toward the view's (none
   * in the journey view, see RETURN_GONE_RADII), and with it how far they
   * are drawn as the journey view's figure of the whole flight (see
   * JOURNEY_ORBIT_FADE and PathLine.setWhole). Returns true while it moves.
   */
  private showReturns(dt: number): boolean {
    const wanted = this.viewNow === 'journey' ? 0 : 1;
    if (this.returnShown === wanted) return false;
    const step = this.reducedMotion || dt <= 0 ? 1 : dt / RETURN_VIEW_SECONDS;
    this.returnShown =
      wanted > this.returnShown
        ? Math.min(wanted, this.returnShown + step)
        : Math.max(wanted, this.returnShown - step);
    const shown = smoothstepBetween(0, 1, this.returnShown);
    for (let i = 0; i < this.lines.length; i += 1) {
      const line = this.lines[i] as PathLine;
      line.setReturnShown(shown);
      line.setWhole(1 - shown);
    }
    return true;
  }

  private readonly tick = (time: number): void => {
    this.nowMs = time;
    const dt = this.lastFrameMs === null ? 0 : Math.min((time - this.lastFrameMs) / 1000, 0.1);
    this.lastFrameMs = time;

    // A jump of the clock since the last frame: a seek (the visitor scrubbing or
    // stepping to an event, the tour setting off or skipping), as the clock
    // reported it (see noteClock). A slow frame, or a trip landing on its stop,
    // is not one.
    const jumped = this.clockJump;
    // The craft are put straight into their new look only by a real leap (see LEAP_STORY_SECONDS).
    const leapt = jumped && this.clockLeap > LEAP_STORY_SECONDS;
    this.clockJump = false;
    this.clockLeap = 0;

    let animating = false;
    if (this.mixTween) {
      this.mixTween.step(time);
      animating = true;
      if (this.mixTween.done) this.mixTween = null;
    }

    const worldChanged = this.updateWorld();
    if (worldChanged) this.updateShips();
    const fastForward = this.updateFastForward(dt, jumped, leapt);
    const level = this.followed.fastForward;
    const shown =
      this.player.playing &&
      (this.fastForwardShown ? level > FAST_FORWARD_OFF : level > FAST_FORWARD_ON);
    const newLap = this.countLaps(shown, leapt);
    if (shown !== this.fastForwardShown || newLap) {
      this.fastForwardShown = shown;
      this.notify();
    }
    const offsetMoving = this.updateViewOffset(dt);
    const returnsMoving = this.showReturns(dt);
    this.stepWalk(dt, jumped, leapt);
    const cameraMoved = this.updateCamera(dt, jumped);
    if (this.moving !== this.movingShown) {
      this.movingShown = this.moving;
      this.notify();
    }

    if (
      animating ||
      worldChanged ||
      fastForward ||
      offsetMoving ||
      returnsMoving ||
      this.labelsFading ||
      cameraMoved ||
      this.needsRender ||
      this.shipsTurning()
    ) {
      this.renderFrame(dt, leapt);
    }
    this.framesSinceStart += 1;
  };

  /** True while a spacecraft keeps turning or fading with the clock stopped (see ShipModel.idleTurning). */
  private shipsTurning(): boolean {
    if (this.walk.level !== this.walk.wanted) return true;
    for (const ship of this.ships) {
      if (ship.seen > 0 && ship.seen < 1) return true;
    }
    const ships = this.fleet?.ships ?? [];
    for (let i = 0; i < ships.length; i += 1) {
      if ((ships[i] as ShipModel).idleTurning) return true;
    }
    return false;
  }

  /** Scene units per CSS pixel at a point, for a model drawn there; 0 when it is hidden behind Earth or the Moon or behind the camera. */
  private unitsPerPixelAt(point: Vector3, exists: boolean, tanHalf: number): number {
    if (!exists || this.behindBody(point)) return 0;
    return this.depthUnitsPerPixel(point, tanHalf);
  }

  /** Scene units per CSS pixel at a point in front of the camera, whatever is in the way; 0 behind the camera. */
  private depthUnitsPerPixel(point: Vector3, tanHalf: number): number {
    const depth = this.v1.subVectors(point, this.camera.position).dot(this.cameraForward);
    return depth > this.camera.near ? (2 * depth * tanHalf) / this.cssHeight : 0;
  }

  /**
   * True when Earth or the Moon hides a point. The journey view is a
   * diagram: a craft behind Earth or the Moon is drawn anyway, and still is
   * while the camera moves from it to another view (see updateFleet).
   */
  private behindBody(point: Vector3): boolean {
    return this.viewNow !== 'journey' && !this.leavingJourney && this.occluded(point);
  }

  /**
   * Scene units per CSS pixel for a craft drawn at `point`, as
   * unitsPerPixelAt, while it fades out behind Earth or the Moon and in as
   * it comes out (see HIDDEN_FADE_SECONDS): this eases `ship.seen`, and is 0
   * once it has faded out. A craft that has just come to exist is in sight
   * or not at once.
   */
  private shipUnitsPerPixel(
    ship: ShipState,
    point: Vector3,
    tanHalf: number,
    dt: number,
    snap: boolean,
  ): number {
    if (!ship.exists) {
      ship.seen = Number.NaN;
      return 0;
    }
    const units = this.depthUnitsPerPixel(point, tanHalf);
    const wanted = units > 0 && !this.behindBody(point) ? 1 : 0;
    if (Number.isNaN(ship.seen) || snap || this.reducedMotion) ship.seen = wanted;
    else ship.seen = stepToward(ship.seen, wanted, dt / HIDDEN_FADE_SECONDS);
    return ship.seen > 0 ? units : 0;
  }

  /** Their real distance apart at mission time t, in meters, or NaN when one does not exist. */
  private metersApart(a: ShipState, b: ShipState, t: number): number {
    if (!this.path.position(a.id, t, 1, this.scratch)) return Number.NaN;
    this.v3.fromArray(this.scratch);
    if (!this.path.position(b.id, t, 1, this.scratch)) return Number.NaN;
    return this.v3.distanceTo(this.v2.fromArray(this.scratch)) * METERS_PER_UNIT;
  }

  /** How far apart two ships were at mission time `time`, in scene units at the scale drawn now; NaN when one did not exist. */
  private apartAt(a: ShipState, b: ShipState, time: number): number {
    if (!this.path.position(a.id, time, this.mix, this.scratch)) return Number.NaN;
    this.apartHere.fromArray(this.scratch);
    if (!this.path.position(b.id, time, this.mix, this.scratch)) return Number.NaN;
    return this.apartHere.distanceTo(this.apartThere.fromArray(this.scratch));
  }

  /**
   * How much of `ship`, drawn at its own place in the ship view, lies within
   * the followed craft's outline on screen, 0 to 1 (see hiddenByOutline): a
   * craft that arrives to keep station beside the followed one is a few
   * pixels from it until their pair forms, and was drawn on top of it. Only
   * for two craft that keep station together at some time (arrivalPairs),
   * and for a target let go after its last docking (see pairedRoundMoment)
   * while it is in no pair (`paired` false): in a time-lapse its stand-in
   * glides nearly on top of the crew's craft, and its dot was drawn on the
   * capsule (Gemini 10's Agena). 0 for any other.
   */
  private outlineHides(ship: ShipState, tanHalf: number, paired: boolean): number {
    const followed = this.followed;
    const key = pairKey(ship, followed);
    const letGo =
      !paired && this.pairings.some((pairing) => pairKey(pairing.target, this.main) === key);
    if (!this.arrivalPairs.has(key) && !letGo) return 0;
    const index = this.ships.indexOf(followed);
    const model = this.fleet?.ships[index];
    const at = this.modelPlaces[index];
    const metersPerPixel = model?.drawnMetersPerPixel ?? 0;
    if (!model || !at || !(metersPerPixel > 0)) return 0;
    const units = this.depthUnitsPerPixel(at, tanHalf);
    if (!(units > 0)) return 0;
    // Across the screen: the part of the offset along the line of sight does not show.
    const offset = this.apartHere.subVectors(this.drawnOf(ship).position, at);
    offset.addScaledVector(this.cameraForward, -offset.dot(this.cameraForward));
    const outline = outlineMeters(model, model.shapeAt(this.player.time)) / metersPerPixel;
    return hiddenByOutline(offset.length() / units, outline);
  }

  /** Room drawn between two ships this many meters apart, in CSS pixels (see PAIR_GAP_MIN_PX). */
  private roomFor(meters: number): number {
    return (
      PAIR_GAP_MIN_PX +
      (PAIR_GAP_MAX_PX - PAIR_GAP_MIN_PX) * (1 - Math.exp(-meters / PAIR_GAP_DISTANCE_M))
    );
  }

  /**
   * The two ships drawn apart now, if any: a target near the main ship,
   * docking with it or undocking from it (the docking or undocking it is
   * nearest), or two ships keeping station. Of several, the pair most set
   * out in its place wins, then the nearest one: the ship the main ship is
   * with at that moment.
   */
  private pairNow(): PairNow | null {
    const t = this.player.time;
    const story = this.player.storyTime;
    const toStory = (time: number): number => this.player.story.toStory(time);
    let best: PairNow | null = null;
    let bestMeters = Infinity;
    // Station keeping wins a tie with a docking, so two ships tied together after undocking are drawn apart.
    const consider = (pair: PairNow, meters: number): void => {
      const tie = best !== null && Math.abs(pair.arranged - best.arranged) <= 1e-6;
      const better =
        best === null ||
        pair.arranged > best.arranged + 1e-6 ||
        (tie && pair.moment === null && best?.moment !== null) ||
        (tie && meters < bestMeters);
      if (!better) return;
      best = pair;
      bestMeters = meters;
    };
    if (this.main.exists) {
      for (const pairing of this.pairings) {
        const target = pairing.target;
        if (!target.exists) continue;
        const index = pairing.targetModel.shapeAt(t);
        let moment: PairMoment | null = null;
        for (const candidate of pairing.moments) {
          if (candidate.alone !== index) continue;
          if (!moment || Math.abs(candidate.time - t) < Math.abs(moment.time - t))
            moment = candidate;
        }
        if (!moment) continue;
        const meters = this.metersApart(target, this.main, t);
        if (!Number.isFinite(meters)) continue;
        // Before docking: set out from station keeping on (swinging there just before it).
        // After undocking: at first, then letting go as the two drift apart.
        const storyApart = Math.abs(toStory(moment.time) - story);
        let arranged: number;
        if (moment.time > t) {
          const from = toStory(pairing.alongside ?? moment.time);
          arranged = smoothstepBetween(from - PAIR_ARRANGE_STORY_SECONDS, from, story);
        } else {
          arranged =
            1 -
            smoothstepBetween(
              PAIR_CLOSE_STORY_SECONDS,
              PAIR_CLOSE_STORY_SECONDS + PAIR_ARRANGE_STORY_SECONDS,
              storyApart,
            );
        }
        // Let go after their last moment, the target goes over to its own place, and then the two
        // are no longer a pair (see releaseAfter, pairedRoundMoment).
        const over = pairing.moments.every((m) => m.time <= t);
        const release = over
          ? releaseAfter(storyApart - PAIR_CLOSE_STORY_SECONDS - PAIR_ARRANGE_STORY_SECONDS)
          : 0;
        if (!pairedRoundMoment(over, release)) continue;
        const closing = smoothstepBetween(0, PAIR_CLOSE_STORY_SECONDS, storyApart);
        consider(
          {
            anchor: this.main,
            mover: target,
            arranged,
            gapPixels: closing * this.roomFor(meters),
            moment,
            opening: 1,
            shapesAt: t,
            since: Infinity,
            arriving: false,
            release,
          },
          meters,
        );
      }
    }
    for (const span of this.stations) {
      if (!span.anchor.exists || !span.mover.exists) continue;
      const from = toStory(span.from);
      const to = toStory(span.to);
      // The two let go of their places after the station keeping (or docking), sooner when
      // one of them is gone soon after, so the pair is not cut off half let go (Apollo 15's
      // ascent stage was cast off hours after docking, under two story seconds later).
      const gone = toStory(Math.min(span.anchor.track.end, span.mover.track.end));
      const letGo = Math.max(
        to,
        Math.min(to + PAIR_CLOSE_STORY_SECONDS, gone - PAIR_ARRANGE_STORY_SECONDS),
      );
      let arranged: number;
      if (story < from)
        arranged = smoothstepBetween(from - PAIR_ARRANGE_STORY_SECONDS, from, story);
      else if (story <= to) arranged = 1;
      else arranged = 1 - smoothstepBetween(letGo, letGo + PAIR_ARRANGE_STORY_SECONDS, story);
      if (arranged <= 0) continue;
      const meters = this.metersApart(span.anchor, span.mover, t);
      if (!Number.isFinite(meters)) continue;
      // Parting from docked, the gap opens over a stretch of story time, so the
      // parting is seen at any pace of the clock (see STATION_OPEN_STORY_SECONDS).
      const openStory = Math.min(STATION_OPEN_STORY_SECONDS, toStory(span.openBy) - from);
      const since = openStory > 1e-9 ? (story - from) / openStory : 1;
      // Closing in to dock, it closes: at a steady pace over the whole station
      // keeping when that plays for PAIR_CLOSE_STORY_SECONDS or more (a final
      // approach with a stretch of its own, see approachesAtEvents), so the two
      // are seen closing in until they touch. A shorter one closes by story time
      // or by mission time, whichever is less far along, so it still shows the
      // gap before it closes.
      let left = 1;
      if (span.closes && to - from >= PAIR_CLOSE_STORY_SECONDS)
        left = MathUtils.clamp((to - story) / (to - from), 0, 1);
      else if (span.closes)
        left = smoothstepBetween(
          0,
          1,
          Math.max(
            (to - story) / PAIR_CLOSE_STORY_SECONDS,
            (span.to - t) / STATION_CLOSE_MISSION_SECONDS,
          ),
        );
      const opening = (span.opens ? smoothstepBetween(0, 1, since) : 1) * left;
      // Once the station keeping is over, the room grows with their real distance over a
      // stretch of story time, not at once: the path can move one of them kilometers away
      // in a burn of a few mission seconds (Apollo 10's and 11's separation burns).
      const room =
        story > to
          ? MathUtils.lerp(
              this.roomFor(0),
              this.roomFor(meters),
              smoothstepBetween(to, to + PAIR_CLOSE_STORY_SECONDS, story),
            )
          : this.roomFor(meters);
      consider(
        {
          anchor: span.anchor,
          mover: span.mover,
          arranged,
          gapPixels: room,
          moment: null,
          opening,
          // Once docked, the one that docked into the other's model has no parts of its own.
          shapesAt: span.closes ? Math.min(t, span.to - 1e-3) : t,
          since: this.player.story.toElapsed(from - PAIR_ARRANGE_STORY_SECONDS),
          arriving: span.arrives && story < from,
          release: 0,
        },
        meters,
      );
    }
    return best;
  }

  /**
   * Where to draw `mover` near `anchor` (into `out`): at least `minPixels`
   * from it, along the line between them, turning (over the top) toward the
   * unit direction `dock` as `arranged` goes to 1.
   */
  private besideAnchor(
    anchor: ShipPose,
    mover: ShipPose,
    dock: Vector3,
    minPixels: number,
    arranged: number,
    units: number,
    out: Vector3,
  ): void {
    const offset = this.v1.subVectors(mover.position, anchor.position);
    const realPixels = offset.length() / units;
    const real = realPixels > 1e-6 ? offset.normalize() : this.v1.copy(dock);
    // After undocking, the real geometry takes over as they drift apart.
    let a = arranged;
    if (a >= 1 && realPixels > minPixels)
      a = 1 - smoothstepBetween(minPixels, 3 * minPixels, realPixels);
    const cos = MathUtils.clamp(real.dot(dock), -1, 1);
    const angle = Math.acos(cos) * a;
    const across = this.v3.copy(dock).addScaledVector(real, -cos);
    if (across.lengthSq() < 1e-8)
      across.copy(anchor.up).addScaledVector(real, -anchor.up.dot(real));
    if (across.lengthSq() < 1e-8) across.set(0, 1, 0).addScaledVector(real, -real.y);
    across.normalize();
    const direction = real.multiplyScalar(Math.cos(angle)).addScaledVector(across, Math.sin(angle));
    const pixels = MathUtils.lerp(Math.max(realPixels, minPixels), minPixels, a);
    out.copy(anchor.position).addScaledVector(direction, pixels * units);
  }

  /** The world direction a ship's face looks (see ShipFace), into `out`. */
  private faceDirection(ship: ShipPose, face: ShipFace, out: Vector3): Vector3 {
    return out
      .copy(face.axis === 'up' ? ship.up : ship.forward)
      .multiplyScalar(face.sign)
      .normalize();
  }

  /** A turn standing for a ship pose: +Y along `forward`, +Z toward `up` (made square to it). */
  private poseTurn(forward: Vector3, up: Vector3, out: Quaternion): Quaternion {
    const y = this.f1.copy(forward).normalize();
    const z = this.f2.copy(up).addScaledVector(y, -up.dot(y));
    if (z.lengthSq() < 1e-8) z.set(0, 0, 1).addScaledVector(y, -y.z);
    if (z.lengthSq() < 1e-8) z.set(1, 0, 0).addScaledVector(y, -y.x);
    z.normalize();
    const x = this.f3.crossVectors(y, z).normalize();
    this.m1.makeBasis(x, y, z);
    return out.setFromRotationMatrix(this.m1);
  }

  /**
   * Turn `mover` (from its own pose, as `arranged` goes to 1) to face
   * `anchor`: its face toward the anchor, against `toMover` (the anchor's
   * face direction), with its top on the anchor's side.
   */
  private facingPose(
    anchor: ShipPose,
    mover: ShipPose,
    toMover: Vector3,
    face: ShipFace,
    arranged: number,
    out: ShipPose,
  ): void {
    const back = this.f4.copy(toMover).negate();
    const forward = this.f5;
    const up = this.f6;
    if (face.axis === 'up') {
      // The lunar module: its top toward the anchor, its front along the anchor's travel.
      up.copy(back);
      forward.copy(anchor.forward).addScaledVector(up, -anchor.forward.dot(up));
      if (forward.lengthSq() < 1e-6)
        forward.copy(anchor.up).addScaledVector(up, -anchor.up.dot(up));
    } else {
      // Nose (or docking end) toward the anchor, the top toward the anchor's top.
      forward.copy(back).multiplyScalar(face.sign);
      up.copy(anchor.up).addScaledVector(forward, -anchor.up.dot(forward));
      if (up.lengthSq() < 1e-6)
        up.copy(anchor.forward).addScaledVector(forward, -anchor.forward.dot(forward));
    }
    this.poseTurn(mover.forward, mover.up, this.q2);
    this.poseTurn(forward, up, this.q3);
    this.q2.slerp(this.q3, arranged);
    out.forward.set(0, 1, 0).applyQuaternion(this.q2);
    out.up.set(0, 0, 1).applyQuaternion(this.q2);
  }

  /** A round dot with a dark rim, drawn once (tinted by each marker's color). */
  private dotTexture(): CanvasTexture {
    if (this.dotMap) return this.dotMap;
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const g = canvas.getContext('2d');
    if (g) {
      g.fillStyle = 'rgba(5, 8, 13, 0.95)';
      g.beginPath();
      g.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(size / 2, size / 2, size * 0.32, 0, Math.PI * 2);
      g.fill();
    }
    this.dotMap = new CanvasTexture(canvas);
    return this.dotMap;
  }

  /**
   * How visible a ship's model is now: it dips out and back in as a stand-in
   * hands back to its true place (see handBackOpacity), under reduced motion
   * it gives way to its ring in fast forward, and it fades out behind Earth
   * or the Moon wherever it is drawn (see drawnOf).
   */
  private opacityOf(ship: ShipState, partner?: ShipState): number {
    const seen = Number.isNaN(ship.seen) ? 0 : ship.seen;
    const shown = this.reducedMotion
      ? 1 - smoothstepBetween(0, 1, ship.crossFade)
      : Math.min(this.dipOf(ship), partner ? this.dipOf(partner) : 1);
    return shown * smoothstepBetween(0, 1, seen);
  }

  /** How far a ship's model is in sight through its hand-back's dip: 1 when none is under way (see handBackOpacity). */
  private dipOf(ship: ShipState): number {
    return Number.isNaN(ship.handBack) || ship.handBackEases ? 1 : handBackOpacity(ship.handBack);
  }

  /**
   * Where one of a pair (see pairNow) is drawn from, into `out` if it is
   * not simply drawnOf: one without a stand-in whose partner has one rides
   * along with it, at its real offset from it and turned as it is. The two
   * are in one orbit, and one without a ring of its own (one docked into
   * the other's model) would otherwise be drawn from its true place, which
   * races round the body with its partner's. Each of the two dips with the
   * other as it hands back (see opacityOf's `partner`), since each is drawn
   * from where the other is. Only while the pair is drawn together at all
   * (see ridesPartner): a pairing not arranged at all draws each from its
   * own place.
   */
  private pairPose(pair: PairNow, ship: ShipState, partner: ShipState, out: ShipPose): ShipPose {
    if (!ridesPartner(pair.arranged, ship.standIn, partner.standIn)) return this.drawnOf(ship);
    const lead = partner.standInPose;
    out.exists = ship.exists;
    out.position.subVectors(ship.position, partner.position).add(lead.position);
    out.forward.copy(lead.forward);
    out.up.copy(lead.up);
    return out;
  }

  /**
   * Where a ship's model is drawn from: its stand-in on its ring while it
   * has one (see updateStandIn), otherwise its true place. Everything that
   * places or shows the model, its glow, its dot, or a pair it is in reads
   * this, not the true place, which races round the body in fast forward.
   */
  private drawnOf(ship: ShipState): ShipPose {
    return ship.standIn ? ship.standInPose : ship;
  }

  /** Size, place, and show or hide each spacecraft for this frame. */
  /** Story seconds since `shipId` lifted off a body other than Earth, on its climb from there at t; NaN on none. */
  private sinceLiftoff(shipId: string, t: number): number {
    const phase = this.path.phaseAt(shipId, t);
    if (phase?.kind !== 'ascent' || phase.body === 'earth') return Number.NaN;
    return this.player.storyTime - this.player.story.toStory(phaseStart(phase));
  }

  /**
   * The scale a lander's ascent stage is drawn at just after liftoff,
   * meters per CSS pixel, growing from the whole lander's to its own (see
   * LIFTOFF_GROW_STORY_SECONDS), in the fleet's context as it is now; 0 when
   * it is not lifting off.
   */
  private liftoffScale(ship: ShipState, model: ShipModel, t: number): number {
    const since = this.sinceLiftoff(ship.id, t);
    if (!(since < LIFTOFF_GROW_STORY_SECONDS)) return 0;
    const phase = this.path.phaseAt(ship.id, t);
    if (!phase) return 0;
    const context = this.poseContext;
    const own = model.metersPerPixelOf(model.shapeAt(t), context);
    const whole = model.metersPerPixelOf(model.shapeAt(phaseStart(phase) - 1), context);
    if (!(own > 0) || !(whole > 0)) return 0;
    return MathUtils.lerp(
      whole,
      own,
      smoothstepBetween(0, LIFTOFF_GROW_STORY_SECONDS, Math.max(0, since)),
    );
  }

  /**
   * Draw a craft waiting on its pad for the ship view handed to it (see
   * waitsOnPad): standing where updateShips keeps it, on the turning Earth,
   * in the shape its path begins with, turned as its path will have it at
   * liftoff, and posed by the model's clock held at its liftoff, so nothing
   * the model plays by time (a part falling away, a turn) starts early, and
   * nothing moves, turns or changes size when its path begins. The rest of
   * the context (its size on screen) is as updateFleet set it for that craft;
   * its time is put back after.
   */
  private drawOnPad(ship: ShipState, model: ShipModel, tanHalf: number): void {
    if (!ship.launch) return;
    const context = this.poseContext;
    const pose = this.padPose;
    pose.exists = true;
    pose.position.copy(ship.position);
    pose.forward.copy(ship.forward);
    pose.up.copy(ship.up);
    // Its travel and up as updateShips will give them at liftoff. Its path's first step leans 8 to
    // 20 degrees downrange at readable scale (Gemini 8 to 12), and the model takes its turn about
    // its long axis from that lean (see ShipModel.update). Stood straight up, the rocket rolled
    // about half a turn as its path took over on Gemini 8, and tipped over by its lean on Gemini 11,
    // after the clock had stopped at the stop.
    const launch = ship.launch.time;
    if (this.path.direction(ship.id, launch, this.mix, this.scratch))
      pose.forward.fromArray(this.scratch);
    if (this.path.position(ship.id, launch, this.mix, this.scratch))
      this.radialUp(this.padUp.fromArray(this.scratch), pose.up);
    const [time, storyTime] = [context.time, context.storyTime];
    context.time = ship.launch.time;
    context.storyTime = this.player.story.toStory(ship.launch.time);
    context.unitsPerPixel = this.unitsPerPixelAt(pose.position, true, tanHalf);
    context.metersPerPixel = 0;
    context.opacity = 1;
    model.update(pose, context);
    context.time = time;
    context.storyTime = storyTime;
  }

  /**
   * Step the ship view's spacewalk close-up (see stepCloseUp in spacewalk.ts),
   * each frame before the camera is placed, so the camera's turn to the
   * spacewalk's view (see destinationOffset) and the model's size agree on
   * every frame. A spacewalk runs from the hatch opening to its closing
   * (ShipModel.hatchOpen). In Explore it comes and goes with the open hatch.
   * On a tour's trip to a stop on a spacewalk (see walkAtStop), it comes in
   * over the trip's last SPACEWALK_STOP_SECONDS (or what is left of them once
   * a move has brought the camera back on the chase from a time-lapse; a
   * dissolve out of one cuts to it all there, see walkAtCut), framed for that
   * spacewalk; at a stop the clock came to rest on close up, it stays until
   * the stop is left. It does not come in while the steady fast-forward view
   * has the camera; a move out of that view to the stop heads for the
   * close-up's view at the stop (see walkViewAt).
   */
  private stepWalk(dt: number, jumped: boolean, leapt: boolean): void {
    const t = this.player.time;
    const model = this.fleet?.ships[this.ships.indexOf(this.followed)];
    const view = this.viewNow === 'spacecraft' && model !== undefined && this.followed.exists;
    const now = view ? model.shapeAt(t) : -1;
    // Drawn at its true place: in a time-lapse its stand-in glides round the ring instead.
    const walking = view && this.followed.fastForward < 0.5 && model.hatchOpen(now);
    // The camera on the chase, or on its way there from a time-lapse's steady view (a move out of
    // it heads for the stop's close-up, see chaseRestPose; a dissolve out of it is under a faded
    // picture), not in that view.
    const shown = view && !this.fastView.on;
    // A view asked for as it will be at a later moment: a tour's run-up (Back, starting over),
    // which tells no stop ahead, then plays the clock on to there.
    if (this.pendingView !== null) this.walkLaterAt = this.pendingAt ?? Number.NaN;
    else if (!this.player.playing) this.walkLaterAt = Number.NaN;
    // The tour's stop ahead; kept through a move out of the time-lapse to the chase there, which
    // forgets it as it sets off (see setOffForStop). Else a run-up's, due when the clock's pace
    // now would bring it there.
    const ahead = this.stopAhead;
    const later = this.walkLaterAt;
    if (ahead) {
      this.walkStopAt = ahead.at;
      this.walkStopMs = ahead.endMs;
    } else if (this.holdRest && this.chaseAt === this.walkStopAt) {
      // Kept as it was.
    } else if (this.player.playing && t < later) {
      const left = this.player.story.toStory(later) - this.player.storyTime;
      const speed = this.player.speed;
      this.walkStopAt = later;
      if (speed > 1e-3) this.walkStopMs = this.nowMs + (Math.max(0, left) / speed) * 1000;
      else if (Number.isNaN(this.walkStopMs)) this.walkStopMs = Number.POSITIVE_INFINITY;
    } else {
      this.walkStopAt = Number.NaN;
      this.walkStopMs = Number.NaN;
    }
    const at = this.walkStopAt;
    const onTrip = shown && !Number.isNaN(at) && !jumped && this.player.playing && t < at;
    const usable = onTrip && this.followedAt(at) === this.followed;
    // The spacewalk at the stop: one under way there, or one that ends there (the astronaut is back
    // in, and the hatch shuts, under the stop's card, seen close up).
    const there = usable ? walkAtStop(model, at) : -1;
    const readyMs = this.walkStopMs - SPACEWALK_SETTLE_SECONDS * 1000;
    const stop = usable ? { at, readyMs, walks: there >= 0 } : null;
    const level = stepCloseUp(
      this.walk,
      {
        nowMs: this.nowMs,
        dt,
        time: t,
        playing: this.player.playing,
        leapt,
        reducedMotion: this.reducedMotion,
        shown,
        walking,
        stop,
        // A stop the ship view follows another craft at (Apollo 9's "Spider flies on its own").
        tripReadyMs: onTrip ? readyMs : Number.NaN,
      },
      SPACEWALK_STOP_SECONDS - SPACEWALK_SETTLE_SECONDS,
    );
    // The spacewalk it frames (each frames alike from its hatch opening to its closing, see
    // ShipModel.frameSpacewalks): the stop's ahead while it comes in for it (a spacewalk may begin
    // on the way), else the one under way, else the one it is held at or easing out from.
    const coming =
      stop?.walks === true && !Number.isNaN(this.walk.rampMs) && this.walk.rampFrom < 1;
    if (model && (coming || walking)) {
      this.walkModel = model;
      this.walkShape = coming ? there : now;
    } else if (level <= 0) {
      this.walkModel = null;
      this.walkShape = -1;
    }
  }

  /**
   * At the cut of a dissolve out of a tour's time-lapse to the chase (the
   * picture dark; see stepDissolve), when the craft followed is on a
   * spacewalk at the stop ahead, or until it: bring the close-up in at once
   * (see closeUpAtCut), framed for that stop's spacewalk, and the craft's
   * model straight to its size and turn (ShipModel.settle), so the picture
   * fades in on the close-up at rest. Without a dissolve it comes in over the
   * trip's last seconds (see stepWalk).
   */
  private walkAtCut(): void {
    const at = this.walkStopAt;
    const model = this.fleet?.ships[this.ships.indexOf(this.followed)];
    if (!model || this.reducedMotion || Number.isNaN(at) || !(this.player.time < at)) return;
    if (this.followedAt(at) !== this.followed) return;
    const there = walkAtStop(model, at);
    if (!closeUpAtCut(this.walk, this.nowMs, there >= 0)) return;
    this.walkModel = model;
    this.walkShape = there;
    model.settle();
  }

  /**
   * How far the ship view's camera is turned to the spacewalk's view (see
   * SPACEWALK_VIEW) at a tour's stop at mission time `at`: all the way when
   * the craft followed then is on a spacewalk then, or until then (see
   * walkAtStop, and stepWalk, which brings the close-up in by then); none
   * otherwise.
   */
  private walkViewAt(at: number): number {
    const model = this.fleet?.ships[this.ships.indexOf(this.followedAt(at))];
    if (!model) return 0;
    return walkAtStop(model, at) >= 0 ? 1 : 0;
  }

  private updateFleet(dt: number, snap: boolean): void {
    if (!this.fleet) return;
    // A move out of the journey view draws a craft behind Earth or the Moon
    // until the camera arrives, as the journey view does, so a craft just past
    // a limb from there does not blink out on the way (see behindBody).
    if (this.viewNow !== this.fleetView) {
      this.leavingJourney = this.fleetView === 'journey';
      this.fleetView = this.viewNow;
    }
    if (this.leavingJourney && this.pendingView === null && this.cameraTween === null)
      this.leavingJourney = false;
    const context = this.poseContext;
    const t = this.player.time;
    context.time = t;
    context.storyTime = this.player.storyTime;
    context.dt = dt;
    context.snap = snap;
    context.reducedMotion = this.reducedMotion;
    // Smaller clear areas (phones) get somewhat smaller models.
    const clearPixels = Math.min(
      this.clear.width * this.cssWidth,
      this.clear.height * this.cssHeight,
    );
    const screenScale = MathUtils.clamp(Math.sqrt(clearPixels / 600), 0.75, 1);
    // The journey view is a small diagram: no model longer than JOURNEY_SHIP_MAX_PX.
    // Elsewhere every model stays inside the clear area around the point it is drawn at.
    const journey = this.viewNow === 'journey';
    context.maxPixels = journey ? JOURNEY_SHIP_MAX_PX : Infinity;
    context.maxReachPixels = journey
      ? JOURNEY_SHIP_REACH_PX
      : Math.max(24, clearPixels / 2 - SHIP_EDGE_PX);
    this.camera.getWorldDirection(this.cameraForward);
    const tanHalf = Math.tan(MathUtils.degToRad(this.camera.fov) / 2);
    const subjectScale = this.orbitMission ? ORBIT_SUBJECT_SCALE : SUBJECT_SCALE;
    // Handed over early, the ship view's subject is the craft it chases (see earlySubject).
    const early = this.earlySubject !== null && this.earlySubject === this.chaseOverride;
    const subject = early ? this.earlySubject : this.followed;
    const sizeScaleOf = (ship: ShipState): number =>
      screenScale * (this.viewNow === 'spacecraft' && ship === subject ? subjectScale : 1);
    // Handed over early to a craft that has not lifted off yet, the ship view shows it on its pad.
    const onPad = (ship: ShipState): boolean =>
      ship.launch !== null &&
      waitsOnPad({
        shipView: this.viewNow === 'spacecraft',
        handedOver: early && ship === this.earlySubject,
        flying: ship.exists,
        beforeLiftoff: t < ship.launch.time,
      });

    const models = this.fleet.ships;
    /**
     * The followed craft during a spacewalk (see stepWalk): larger (see
     * SPACEWALK_REACH_SHARE), and rolled about its long axis so its top, where
     * the spacewalker floats, turns toward the camera (an illustration). It
     * frames the spacewalk it is drawn close up for: the one under way, the
     * one a tour's stop ahead begins, or the one just ended.
     */
    const closeUp = (ship: ShipState, model: ShipModel, pose: ShipPose): ShipPose => {
      context.glow = 1;
      context.focus = 0;
      context.focusShape = -1;
      if (ship !== this.followed || this.walk.level <= 0) return pose;
      const index =
        model === this.walkModel && this.walkShape >= 0 ? this.walkShape : model.shapeAt(t);
      context.focusShape = index;
      let near = model.closeUpMetersPerPixel(index, SPACEWALK_REACH_SHARE * clearPixels);
      // Beside another craft (Gemini 10 at the old Agena), keep that one in frame too.
      if (stationReach > 0 && ship === pair?.anchor)
        near = Math.max(near, (stationReach * pair.arranged) / (STATION_FIT_SHARE * clearPixels));
      const base =
        context.metersPerPixel > 0
          ? context.metersPerPixel
          : model.metersPerPixelOf(model.shapeAt(t), context);
      const e = easeInOutCubic(this.walk.level);
      if (near > 0 && base > 0 && near < base)
        context.metersPerPixel = MathUtils.lerp(base, near, e);
      // A close-up model needs no glow to be found; it centers on the spacewalk.
      context.glow = 1 - 0.85 * e;
      context.focus = e;
      const walk = this.walkPose;
      walk.exists = pose.exists;
      walk.position.copy(pose.position);
      walk.forward.copy(pose.forward);
      const top = this.f1.copy(pose.up).addScaledVector(pose.forward, -pose.up.dot(pose.forward));
      const toCamera = this.f2.subVectors(this.camera.position, pose.position);
      toCamera.addScaledVector(pose.forward, -toCamera.dot(pose.forward));
      if (top.lengthSq() < 1e-10 || toCamera.lengthSq() < 1e-10) return pose;
      top.normalize();
      toCamera.normalize();
      // Roll the side the spacewalker is on toward the camera by most of the way, the short way around.
      const axis = this.f3.copy(pose.forward).normalize();
      const side = model.walkerSide(index);
      const walkerDirection = this.f5.copy(top);
      // +X of the model is forward x top (see ShipModel.update); the walker is `side` from the top toward it.
      if (Number.isFinite(side)) walkerDirection.applyAxisAngle(axis, side);
      const angle = Math.atan2(
        this.f4.crossVectors(walkerDirection, toCamera).dot(axis),
        walkerDirection.dot(toCamera),
      );
      walk.up.copy(top).applyAxisAngle(axis, 0.8 * e * angle);
      return walk;
    };
    const pair = this.pairNow();
    // In the ship view, how much of each ship other than the followed one is drawn at its own
    // place rather than in its pair with another. One of a pair is a model. Two keeping station
    // fade between the two as the pair forms or lets go, so the model does not turn into a dot at
    // once, and so does a target going over to its own place after its last undocking (see
    // PairNow.release).
    const ownShare = (ship: ShipState): number => {
      if (
        this.viewNow !== 'spacecraft' ||
        ship === this.followed ||
        !ship.exists ||
        !this.followed.exists
      )
        return 0;
      const inPair = pair !== null && (pair.anchor === ship || pair.mover === ship);
      return 1 - (inPair ? (pair.moment ? 1 - pair.release : pair.arranged) : 0);
    };
    // In the ship view, how far each ship is a dot rather than a model (see COMPANION_MODEL_M).
    const companion = (ship: ShipState): number => {
      const own = ownShare(ship);
      if (own <= 0) return 0;
      const meters = this.metersApart(ship, this.followed, t);
      return Number.isFinite(meters)
        ? own * smoothstepBetween(COMPANION_MODEL_M, COMPANION_MARKER_M, meters)
        : 0;
    };
    // At its own place, how much is hidden within the followed craft's outline (see outlineHides).
    const hidden = (ship: ShipState): number =>
      ownShare(ship) > 0
        ? this.outlineHides(
            ship,
            tanHalf,
            pair !== null && pair.release <= 0 && (pair.anchor === ship || pair.mover === ship),
          )
        : 0;
    // How opaque each model is drawn for all that: its share in a pair, and as a model at its own place.
    const modelShare = (ship: ShipState): number => {
      const own = ownShare(ship);
      if (own <= 0) return 1;
      const dot = companion(ship);
      return 1 - dot - (own - dot) * hidden(ship);
    };
    // At its own place as if in no pair, how far each ship is a dot rather than a model.
    const dotAlone = (ship: ShipState): number => {
      const meters = this.metersApart(ship, this.followed, t);
      return Number.isFinite(meters)
        ? smoothstepBetween(COMPANION_MODEL_M, COMPANION_MARKER_M, meters)
        : 0;
    };
    // A mover appearing at its place beside the followed craft as their pair forms (see
    // appearsBeside): how visible it is there, or -1 when none is. Its dot stays at its own place.
    let appearing = -1;
    // Such a mover still fading out at its own place first (see clearingStep): how much of what
    // showed there still shows, or -1. And whether it cleared its own place before appearing.
    let clearing = -1;
    let appearingCleared = false;
    if (snap || !pair?.arriving) this.arrivalClears.clear();
    // Where each model is drawn this frame (its stand-in's place, or beside its partner), for its dot.
    this.ships.forEach((ship, i) => this.modelPlaces[i]?.copy(this.drawnOf(ship).position));
    // The ship that stays put (the main ship, or one of a pair) first, so the one drawn beside it can share its scale.
    const anchorIndex = this.ships.indexOf(pair ? pair.anchor : this.main);
    const moverIndex = pair ? this.ships.indexOf(pair.mover) : -1;
    const anchorModel = models[anchorIndex];
    const moverModel = moverIndex >= 0 ? models[moverIndex] : undefined;

    // Two ships keeping station: the gap drawn between them (meters at their shared scale), and how far the pair reaches from the anchor.
    // Both from their shapes at pair.shapesAt (see PairNow).
    let stationGap = 0;
    let stationReach = 0;
    // Just docked into the mover's model (Eagle into Columbia's), the anchor has no parts of its own.
    let anchorMerged = false;
    // The end of each that meets the other: a craft that has turned end for end since the pair
    // formed keeps the side it had, so the other stays where it is (see pairFace).
    let anchorFace: ShipFace | null = null;
    if (pair && !pair.moment && anchorModel && moverModel) {
      const a = anchorModel.shapeAt(pair.shapesAt);
      const m = moverModel.shapeAt(pair.shapesAt);
      anchorFace = pairFace(anchorModel, a, pair.since);
      stationGap =
        STATION_GAP_LENGTHS * Math.min(anchorModel.shapeLength(a), moverModel.shapeLength(m));
      stationReach = anchorFace.distance + stationGap + moverModel.shapeLength(m);
      anchorMerged =
        pair.shapesAt < t && anchorModel.shapeParts(anchorModel.shapeAt(t)).length === 0;
    }
    let anchorUnits = 0;
    let anchorSizeScale = 1;
    /** The scale the pair shares, meters per CSS pixel (0 when there is no pair). */
    let pairScale = 0;
    // A pair is drawn round whichever of the two stands in, and dips with it as it hands back (see
    // pairPose), while it is drawn together at all (see dipsWithPartner).
    const anchorShip = this.ships[anchorIndex] as ShipState;
    const anchorPose = pair
      ? this.pairPose(pair, pair.anchor, pair.mover, this.pairPoses[0])
      : this.drawnOf(anchorShip);
    const moverPose = pair ? this.pairPose(pair, pair.mover, pair.anchor, this.pairPoses[1]) : null;
    const partnerOf = (ship: ShipState): ShipState | undefined =>
      !pair || !dipsWithPartner(pair.arranged)
        ? undefined
        : pair.anchor === ship
          ? pair.mover
          : pair.mover === ship
            ? pair.anchor
            : undefined;
    if (anchorModel) {
      const ship = anchorShip;
      const pose = anchorPose;
      // A pair is drawn at the size of the ship the story follows, whichever of the two that is.
      context.sizeScale = anchorSizeScale = pair
        ? Math.max(sizeScaleOf(pair.anchor), sizeScaleOf(pair.mover))
        : sizeScaleOf(ship);
      context.unitsPerPixel = anchorUnits = this.shipUnitsPerPixel(
        ship,
        pose.position,
        tanHalf,
        dt,
        snap,
      );
      context.metersPerPixel = 0;
      context.opacity = this.opacityOf(ship, partnerOf(ship)) * modelShare(ship);
      if (pair && moverModel) {
        // Grow or shrink toward the size the two share: the docked pair's, or the larger of their
        // own, but large enough to show the smaller one (see PAIR_SMALL_SHARE).
        const own = anchorModel.metersPerPixelOf(anchorModel.shapeAt(t), context);
        if (pair.moment) {
          pairScale = anchorModel.metersPerPixelOf(pair.moment.docked, context);
        } else {
          const ownA = anchorModel.metersPerPixelOf(anchorModel.shapeAt(pair.shapesAt), context);
          const ownM = moverModel.metersPerPixelOf(moverModel.shapeAt(pair.shapesAt), context);
          const smaller = Math.min(ownA, ownM);
          const showsSmaller = smaller > 0 ? smaller / PAIR_SMALL_SHARE : Infinity;
          pairScale = Math.max(
            Math.min(Math.max(ownA, ownM), showsSmaller),
            stationReach / (STATION_FIT_SHARE * clearPixels),
          );
        }
        if (own > 0 && pairScale > 0)
          context.metersPerPixel = MathUtils.lerp(own, pairScale, pair.arranged);
      }
      if (context.metersPerPixel <= 0)
        context.metersPerPixel = this.liftoffScale(ship, anchorModel, t);
      if (onPad(ship)) this.drawOnPad(ship, anchorModel, tanHalf);
      else anchorModel.update(closeUp(ship, anchorModel, pose), context);
      this.modelPlaces[anchorIndex]?.copy(pose.position);
    }

    for (let i = 0; i < models.length; i += 1) {
      if (i === anchorIndex) continue;
      const model = models[i] as ShipModel;
      const ship = this.ships[i] as ShipState;
      const itself = i === moverIndex && moverPose ? moverPose : this.drawnOf(ship);
      let pose: ShipPose = itself;
      context.sizeScale = sizeScaleOf(ship);
      context.metersPerPixel = 0;
      // An anchor merged into this ship's model is not drawn: the pair's scale stands in for its own.
      const anchorScale = anchorMerged ? pairScale : (anchorModel?.drawnMetersPerPixel ?? 0);
      const spread = pair !== null && (pair.arranged > 0 || this.viewNow === 'spacecraft');
      if (pair && spread && anchorModel && i === moverIndex && anchorUnits > 0 && anchorScale > 0) {
        // Never on top of the other ship in the ship view; in its place beside it from station keeping on (an illustration).
        // Both as drawn: a stand-in's pair is drawn round its stand-in.
        const w = pair.arranged;
        const anchor = anchorPose;
        const drawn = this.drawnPose;
        if (pair.moment) {
          // Where it will be docked, plus a little room.
          // Going over to its own place after the last moment, less of it as it goes, to none:
          // from its place beside the anchor to its own (see PairNow.release).
          const minPixels =
            (Math.abs(pair.moment.contact) / anchorScale + pair.gapPixels) * (1 - pair.release);
          this.dockDirection.copy(anchor.forward).multiplyScalar(pair.moment.contact >= 0 ? 1 : -1);
          this.besideAnchor(
            anchor,
            itself,
            this.dockDirection,
            minPixels,
            w,
            anchorUnits,
            this.sitePosition,
          );
          drawn.forward.lerpVectors(itself.forward, anchor.forward, w).normalize();
          drawn.up.lerpVectors(itself.up, anchor.up, w).normalize();
        } else {
          // Off the anchor's nose, face to face.
          const anchorSide =
            anchorFace ?? pairFace(anchorModel, anchorModel.shapeAt(pair.shapesAt), pair.since);
          const moverFace = pairFace(model, model.shapeAt(t), pair.since);
          this.faceDirection(anchor, anchorSide, this.dockDirection);
          // Docked into this one's model, the anchor is now its facing end: that end stays where
          // the anchor stood (a lunar module stands on its base) until the two let go.
          const minPixels = anchorMerged
            ? (moverFace.distance / anchorScale) * w
            : (anchorSide.distance + moverFace.distance) / anchorScale +
              Math.max(pair.gapPixels, stationGap / anchorScale) * pair.opening;
          if (
            pair.arriving &&
            !anchorMerged &&
            appearsBeside(
              this.apartAt(pair.anchor, pair.mover, pair.since) / anchorUnits,
              minPixels,
            )
          ) {
            // Arriving from nearer than its place beside the anchor: it fades in there, easing a
            // short way in, already turned and sized as it will rest (see arrivalStep). Seen at
            // its own place as the pair began to form, it fades out there first (see clearingStep).
            const key = pairKey(pair.anchor, pair.mover);
            let clears = this.arrivalClears.get(key);
            if (clears === undefined) {
              // Seen there: in the clear area, clear of the followed craft's outline, in sight.
              const seen = this.inClearArea(this.drawnOf(ship).position, 0)
                ? (1 - this.outlineHides(ship, tanHalf, true)) *
                  this.opacityOf(ship) *
                  this.dissolveLevel()
                : 0;
              clears = seen > ARRIVAL_SEEN_LEVEL;
              this.arrivalClears.set(key, clears);
            }
            const step = clearingStep(w, clears);
            if (step.left > 0) clearing = step.left;
            else {
              this.sitePosition
                .copy(anchor.position)
                .addScaledVector(this.dockDirection, minPixels * step.reach * anchorUnits);
              this.facingPose(anchor, itself, this.dockDirection, moverFace, 1, drawn);
              appearing = step.opacity;
              appearingCleared = clears;
            }
          } else {
            this.besideAnchor(
              anchor,
              itself,
              this.dockDirection,
              minPixels,
              w,
              anchorUnits,
              this.sitePosition,
            );
            this.facingPose(anchor, itself, this.dockDirection, moverFace, w, drawn);
          }
        }
        if (clearing >= 0) {
          // Fading out at its own place, as it was drawn before the pair began to form.
          pose = this.drawnOf(ship);
          context.unitsPerPixel = this.shipUnitsPerPixel(ship, pose.position, tanHalf, dt, snap);
        } else {
          drawn.exists = true;
          drawn.position.copy(this.sitePosition);
          pose = drawn;
          // Appearing, it is drawn at the pair's size and scale from the start.
          const k = appearing >= 0 ? 1 : w;
          const units = this.shipUnitsPerPixel(ship, drawn.position, tanHalf, dt, snap);
          context.unitsPerPixel = units > 0 ? MathUtils.lerp(units, anchorUnits, k) : 0;
          context.sizeScale = MathUtils.lerp(context.sizeScale, anchorSizeScale, k);
          const own = model.metersPerPixelOf(model.shapeAt(t), context);
          if (own > 0) context.metersPerPixel = MathUtils.lerp(own, anchorScale, k);
        }
      } else {
        context.unitsPerPixel = this.shipUnitsPerPixel(ship, itself.position, tanHalf, dt, snap);
      }
      const clearingHere = i === moverIndex && clearing >= 0;
      context.opacity =
        this.opacityOf(ship, partnerOf(ship)) *
        (clearingHere
          ? (1 - dotAlone(ship)) * (1 - hidden(ship)) * clearing
          : i === moverIndex && appearing >= 0
            ? appearing
            : modelShare(ship));
      if (context.metersPerPixel <= 0) context.metersPerPixel = this.liftoffScale(ship, model, t);
      if (onPad(ship)) this.drawOnPad(ship, model, tanHalf);
      else model.update(closeUp(ship, model, pose), context);
      this.modelPlaces[i]?.copy(pose.position);
    }
    context.glow = 1;
    context.focus = 0;
    context.focusShape = -1;
    const dotScale = (2 * COMPANION_MARKER_PX * tanHalf) / this.cssHeight;
    this.ships.forEach((ship, i) => {
      const marker = this.companionMarkers[i];
      // Where its model is drawn; for a mover appearing beside the followed craft, its own place.
      const arriving = i === moverIndex && appearing >= 0;
      const at = arriving ? this.drawnOf(ship).position : this.modelPlaces[i];
      if (!marker || !at) return;
      // Fading behind a body and dipping as it hands back with its partner (see opacityOf), and
      // not within the followed craft's outline. Appearing, what is left at its own place is a dot,
      // unless it faded out there first; fading out there, its dot fades with its model.
      const clearingHere = i === moverIndex && clearing >= 0;
      const share = clearingHere
        ? dotAlone(ship) * clearing
        : arriving
          ? appearingCleared
            ? 0
            : ownShare(ship)
          : companion(ship);
      const level = share * (1 - hidden(ship)) * this.opacityOf(ship, partnerOf(ship));
      const units = level > 0.01 ? this.depthUnitsPerPixel(at, tanHalf) : 0;
      marker.visible = units > 0;
      if (!marker.visible) return;
      marker.position.copy(at);
      marker.scale.setScalar(dotScale);
      (marker.material as SpriteMaterial).opacity = level;
    });

    // Parts left behind stand at their ship's landing site from their cited moment on.
    context.opacity = 1;
    const parts = this.fleet.leftBehind;
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i] as LeftBehindModel;
      const site = this.landings.get(part.shipId);
      this.sitePosition.copy(this.moonCenter).add(site?.offset ?? this.origin);
      this.siteUp.copy(site?.offset ?? this.worldUp).normalize();
      const shown = site !== undefined && t >= part.from - 1e-6;
      context.unitsPerPixel = this.unitsPerPixelAt(this.sitePosition, shown, tanHalf);
      // Sized like the ascent stage that lifted off from it (smaller in the journey view),
      // or, while the lander still stands there, like the lander. Just after liftoff it
      // takes the ascent stage's size as drawn, which grows from the whole lander's (see
      // LIFTOFF_GROW_STORY_SECONDS), so the two grow together.
      if (journey) context.maxPixels = JOURNEY_LEFT_BEHIND_MAX_PX;
      context.sizeScale =
        screenScale *
        (this.viewNow === 'spacecraft' && this.followed.id === part.shipId ? SUBJECT_SCALE : 1);
      const landerIndex = this.ships.findIndex((ship) => ship.id === part.shipId);
      const lander = models[landerIndex];
      const phase = this.path.phaseAt(part.shipId, t)?.kind;
      const drawnLander = lander !== undefined && lander.root.visible;
      const standing = drawnLander && phase === 'surface';
      const rising = drawnLander && this.sinceLiftoff(part.shipId, t) < LIFTOFF_SIZE_STORY_SECONDS;
      context.metersPerPixel = standing || rising ? lander.drawnMetersPerPixel : 0;
      part.update(shown, this.sitePosition, this.siteUp, site?.front ?? this.worldUp, context);
      // While the lander still stands there, the part is not left behind yet: no label.
      this.labelWanted[i] = !standing;
    }
    context.metersPerPixel = 0;
    this.updateLabels(tanHalf, dt, snap);
    this.updatePointer(tanHalf);
  }

  /**
   * The label of each part left behind: shown once its lander has lifted
   * off and the camera is close. It hangs under everything standing at the
   * site, one label below another, so it covers neither the parts, nor a
   * ship above them, nor another label.
   */
  private updateLabels(tanHalf: number, dt: number, snap: boolean): void {
    const parts = this.fleet?.leftBehind ?? [];
    // Toward the bottom of the screen, in world space.
    const down = this.screenDown
      .setFromMatrixColumn(this.camera.matrixWorld, 1)
      .normalize()
      .negate();
    // A leap of the clock (a page turn) fades a label in or out as playing does, so it does not
    // pop in under a picture that stays put; only the fresh frame drawn on resuming (no time
    // between frames) puts it straight where it belongs.
    const ease = snap && dt <= 0 ? 1 : 1 - Math.exp(-dt / LABEL_FADE_SECONDS);
    this.labelsFading = false;
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i] as LeftBehindModel;
      const label = this.labels[i];
      if (!label) continue;
      const material = label.material as SpriteMaterial;
      // Everything parked at one site stands around one point: its root's.
      const site = part.root.position;
      const unitsPerPixel = part.root.visible ? this.unitsPerPixelAt(site, true, tanHalf) : 0;
      if (unitsPerPixel <= 0) {
        label.visible = false;
        material.opacity = 0;
        continue;
      }
      const near =
        1 -
        smoothstepBetween(
          LABEL_NEAR_MOON_RADII[0],
          LABEL_NEAR_MOON_RADII[1],
          this.camera.position.distanceTo(site) / MOON_RADIUS,
        );
      const wanted = this.labelWanted[i] ? near : 0;
      material.opacity += (wanted - material.opacity) * ease;
      if (Math.abs(wanted - material.opacity) < LABEL_FADE_DONE) material.opacity = wanted;
      else this.labelsFading = true;
      label.visible = material.opacity > 0.01;
      if (!label.visible) continue;
      // How far the site's parts reach down the screen, and the labels already hanging there, in CSS pixels.
      let below = 0;
      let stacked = 0;
      for (let k = 0; k < parts.length; k += 1) {
        const other = parts[k] as LeftBehindModel;
        if (other.shipId !== part.shipId || !other.root.visible) continue;
        below = Math.max(below, other.reachToward(down) / unitsPerPixel);
        const above = this.labels[k];
        if (k < i && above?.visible) stacked += above.userData['pixels'] as number;
      }
      const pixels = label.userData['pixels'] as number;
      label.position.copy(site);
      // The sprite's center is where it hangs from, in its own heights: above its top edge by the room it needs.
      label.center.set(0.5, 1 + (below + LABEL_GAP_PX + stacked) / pixels);
      const h = (2 * pixels * tanHalf) / this.cssHeight;
      label.scale.set(h * (label.userData['aspect'] as number), h, 1);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Fast forward                                                      */
  /* ---------------------------------------------------------------- */

  /**
   * Mission seconds that pass per second of real time now (0 when the clock
   * is stopped): the pace just ahead, so playing on from an event takes the
   * pace of the stretch after it, not a blend with the one before.
   */
  private missionPace(): number {
    if (!this.player.playing) return 0;
    const story = this.player.story;
    const s = this.player.storyTime;
    const b = Math.min(story.duration, s + 0.04);
    const a = b - s < 0.01 ? Math.max(0, b - 0.04) : s;
    return b > a ? ((story.toElapsed(b) - story.toElapsed(a)) / (b - a)) * this.player.speed : 0;
  }

  /**
   * Revolutions per mission second a ship makes around its body at mission
   * time t (from its path): 0 while it stands on a surface or is drawn as
   * part of another ship's model (see lapsOnItsOwn).
   */
  private turnRate(ship: ShipState, index: number, t: number): number {
    const revolutions = ship.revolutions;
    const times = ship.times;
    if (!revolutions || !times || !ship.exists) return 0;
    const model = this.fleet?.ships[index];
    const parts = model ? model.shapeParts(model.shapeAt(t)).length : undefined;
    if (!lapsOnItsOwn(this.path.phaseAt(ship.id, t)?.kind, parts)) return 0;
    const step = 30;
    const a = valueAtIndex(revolutions, sampleIndexAt(times, t - step));
    const b = valueAtIndex(revolutions, sampleIndexAt(times, t + step));
    return Math.max(0, (b - a) / (2 * step));
  }

  /**
   * The start (in revolutions flown) of a closed lap of a ship's path through
   * mission time t, or NaN when there is none (see closedLapStart).
   */
  private closedLap(ship: ShipState, t: number): number {
    const lap = ship.lap;
    const times = ship.times;
    if (!lap || !times) return Number.NaN;
    const now = valueAtIndex(lap.revolutions, sampleIndexAt(times, t));
    const center = this.nearMoon(ship.position) ? this.moonAtTrueScale : this.atOrigin;
    return closedLapStart(lap, now, center);
  }

  /**
   * Put each ship in fast forward or take it out (see
   * FAST_FORWARD_CROSSFADE_SECONDS), fade its ring in or out, draw the ring
   * through a closed lap held to where the craft was as the ring came in
   * (see heldLap), easing to a new lap after a burn or as the orbit drifts
   * (see RING_SETTLE_SECONDS), and glide its stand-in round it (see updateStandIn). The
   * ring keeps its last lap while it fades out. The followed ship's
   * fast-forward level, for the camera and the interface, eases over
   * FAST_FORWARD_SECONDS. `jumped` is any seek, `leapt` one of more than a
   * moment (see LEAP_STORY_SECONDS). Returns true when anything changed.
   */
  private updateFastForward(dt: number, jumped: boolean, leapt: boolean): boolean {
    const pace = this.missionPace();
    const t = this.player.time;
    const rescaled = this.mix !== this.ringMix;
    this.ringMix = this.mix;
    const settle = 1 - Math.exp(-dt / RING_SETTLE_SECONDS);
    let changed = false;
    this.ships.forEach((ship, index) => {
      // A clock that does not move laps nothing, whatever the craft's rate.
      const rate = pace === 0 ? 0 : this.turnRate(ship, index, t) * pace;
      const lapping = inFastForward(rate, ship.fast);
      const start = lapping ? this.closedLap(ship, t) : Number.NaN;
      const fast = !Number.isNaN(start);
      const target = fast ? 1 : 0;
      const at = leapt || this.reducedMotion;
      if (fast && ship.lap) {
        // Held to where the craft was as fast forward began (see heldLap), and through it, where
        // the craft's own line meets it then (see writeLap); a new fast forward holds it afresh.
        const now = this.revolutionsAt(ship, t);
        const fresh = ship.crossFade <= 0 || leapt || !(now >= ship.ringAnchor);
        if (fresh) ship.ringAnchor = now;
        const center = this.nearMoon(ship.position) ? this.moonAtTrueScale : this.atOrigin;
        const held = heldLap(ship.lap, ship.ringAnchor, now, center);
        if (Number.isNaN(held))
          writeLap(ship.lap, start, this.mix, ship.ringWanted, RING_POINTS, now);
        else {
          const through = lastPassage(ship.ringAnchor, now);
          writeLap(ship.lap, held, this.mix, ship.ringWanted, RING_POINTS, through);
        }
        ship.ringCenter.copy(this.nearMoon(ship.position) ? this.moonCenter : this.origin);
        // A ring that is not showing yet takes its lap as it is; one showing eases to a new one.
        if (fresh || rescaled) ship.ringNow.set(ship.ringWanted);
        else {
          const now = ship.ringNow;
          const wanted = ship.ringWanted;
          for (let k = 0; k < now.length; k += 1)
            now[k] = (now[k] as number) + ((wanted[k] as number) - (now[k] as number)) * settle;
        }
      }
      const crossFade = ship.crossFade;
      ship.crossFade = at
        ? target
        : stepToward(crossFade, target, dt / FAST_FORWARD_CROSSFADE_SECONDS);
      const level = ship.fastForward;
      if (this.reducedMotion || jumped) ship.fastForward = target;
      else ship.fastForward += (target - level) * (1 - Math.exp(-dt / FAST_FORWARD_SECONDS));
      if (Math.abs(ship.fastForward - target) < 0.003) ship.fastForward = target;
      if (fast !== ship.fast || ship.crossFade !== crossFade || ship.fastForward !== level)
        changed = true;
      ship.fast = fast;
      if (this.updateStandIn(ship, t, dt, leapt)) changed = true;
      const ring = ship.ring;
      if (!ring) return;
      if (ship.crossFade > 0) {
        if (fast) ring.setPoints(ship.ringNow, RING_POINTS);
        ring.setOpacity(RING_OPACITY * smoothstepBetween(0, 1, ship.crossFade));
        changed = true;
      } else if (ring.mesh.visible) {
        ring.setOpacity(0);
        changed = true;
      }
    });
    // The ring and a craft's own lap are not quite one curve (see updateTrail), so the lap gives
    // way to the ring. Two craft docked together are drawn as one, with one ring: that of the one
    // that carries the model (see lapsOnItsOwn), which is the craft the other is docked to (a
    // command ship with its lander) or the one docked (a Gemini with its Agena). The other's line
    // is lit up to its true place, which races round with the pair's: its lap gives way to that
    // ring too, rather than racing round under it.
    const hosts = this.ships.map((ship) => {
      const phase = ship.exists ? this.path.phaseAt(ship.id, t) : undefined;
      return phase?.kind === 'docked'
        ? this.ships.find((other) => other.id === phase.target)
        : undefined;
    });
    this.ships.forEach((ship, i) => {
      let covered = Math.max(ship.crossFade, hosts[i]?.crossFade ?? 0);
      hosts.forEach((host, k) => {
        if (host === ship) covered = Math.max(covered, this.ships[k]?.crossFade ?? 0);
      });
      this.lineOf.get(ship)?.setLapShown(1 - smoothstepBetween(0, 1, covered));
    });
    // The steady view frames the followed ship's ring (see updateFastView).
    const followed = this.followed;
    if (followed.crossFade > 0) {
      let radius = 0;
      for (let k = 0; k < RING_POINTS; k += 1)
        radius = Math.max(
          radius,
          this.v1.fromArray(followed.ringNow, 3 * k).distanceTo(followed.ringCenter),
        );
      this.ringRadius = radius;
    }
    // The event markers would stand still on the ring while the ship goes around many times: they fade as it comes in.
    if (changed) this.eventMarkers?.setOpacity(1 - smoothstepBetween(0, 1, followed.crossFade));
    return changed;
  }

  /**
   * A ship's stand-in, each frame (see the fast-forward block): it begins
   * at the craft's true place as the craft goes into fast forward, glides
   * round the ring in real time (see glideRevolutions), and hands back to
   * the true place when fast forward ends: it dips out and in, moving unseen
   * at the bottom of the dip (see stepHandBack), or, when it is close,
   * eases across (see handBackEases). Fast forward back before the model
   * has moved brings it back in where it is. After a leap of the clock it
   * begins again at once at the true place for the new time, or is gone;
   * under reduced motion there is none (the ring stands alone). Returns true
   * while it moves or dips.
   */
  private updateStandIn(ship: ShipState, t: number, dt: number, leapt: boolean): boolean {
    const wanted = ship.fast && !this.reducedMotion && ship.exists;
    const was = ship.standIn || !Number.isNaN(ship.handBack);
    let began = false;
    if (leapt || this.reducedMotion || !ship.exists) {
      ship.handBack = Number.NaN;
      if (ship.standIn) this.endStandIn(ship, false);
      if (wanted) {
        this.seedStandIn(ship, t, 1 / FAST_FORWARD_GLIDE_LAP_SECONDS);
        began = true;
      }
    } else {
      // Going in, from where the craft is; a dip fading in there carries on.
      if (wanted && !ship.standIn) {
        this.seedStandIn(ship, t, 1 / FAST_FORWARD_ON_LAP_SECONDS);
        began = true;
      }
      if (!wanted && ship.standIn) {
        if (Number.isNaN(ship.handBack)) {
          ship.handBack = 0;
          ship.handBackEases = handBackEases(
            ship.standInPose.position.toArray(this.scratch),
            ship.position.toArray(this.handBackTrue),
            ship.ringCenter.toArray(this.handBackCenter),
          );
        } else if (ship.handBack > HANDBACK_SWITCH) {
          // Fading in as a stand-in begun a moment ago, and ending again: out again from where it is.
          ship.handBack = 1 - ship.handBack;
          ship.handBackEases = false;
        }
      }
      if (!Number.isNaN(ship.handBack)) {
        // Back before the model has moved, it comes back in where it is.
        const back = wanted && ship.handBack < HANDBACK_SWITCH;
        const step = back ? -dt : dt;
        ship.handBack = ship.handBackEases
          ? MathUtils.clamp(ship.handBack + step / FAST_FORWARD_HANDBACK_SECONDS, 0, 1)
          : stepHandBack(ship.handBack, step);
        const moved = ship.handBackEases ? ship.handBack >= 1 : ship.handBack >= HANDBACK_SWITCH;
        if (!wanted && ship.standIn && moved) this.endStandIn(ship, !ship.handBackEases);
        if (back ? ship.handBack <= 0 : ship.handBack >= 1) ship.handBack = Number.NaN;
      }
    }
    // The frame it begins on, the craft's true place has already moved on by this frame's
    // time: gliding on as well would step it twice (seen as a twitch close up, in the ship view).
    if (ship.standIn) this.glideStandIn(ship, began ? 0 : dt);
    this.updateTrail(ship, t);
    return was || ship.standIn || !Number.isNaN(ship.handBack);
  }

  /**
   * A ship's line is lit up to now and dimmer ahead (see updateWorld), and
   * in a stay in orbit only the lap around that point is drawn (see
   * ORBIT_FADE), so that point is the craft's true place, which in fast
   * forward races round the body. While its ring is wanted, the line is lit
   * up to the stand-in instead, on the last lap the craft has flown past it,
   * so what the line shows of the stay goes round with the model, not the
   * race. The lap itself gives way to the ring meanwhile (see
   * updateFastForward): the ring is the lap through the true place, and in
   * a frame that turns with the Moon (see path-fade.ts) a lap flown before
   * it runs a little beside it. As fast forward ends the line goes back to
   * now at once, while the ring still covers the lap, so that is not seen.
   */
  private updateTrail(ship: ShipState, t: number): void {
    const line = this.lineOf.get(ship);
    if (!line) return;
    const revolutions = this.revolutionsAt(ship, t);
    if (!ship.standIn || !ship.fast || !ship.revolutions || !Number.isFinite(revolutions)) {
      if (ship.trailLagged) line.setTime(t);
      ship.trailLagged = false;
      return;
    }
    const ahead = revolutions - (ship.glideFrom + ship.glide);
    line.setIndex(indexAtValue(ship.revolutions, revolutions - (ahead - Math.floor(ahead))));
    ship.trailLagged = true;
  }

  /**
   * Count the laps the followed craft flies in the fast forward showing
   * (see fastForwardLaps), given whether it shows from this frame on. The
   * count begins as the craft goes into fast forward, a moment before that
   * shows, and goes on while it shows; it begins afresh after a leap of the
   * clock, or when another craft is followed. Returns true when subscribers
   * should hear of a new whole lap, at most every LAPS_NOTIFY_MS (they hear
   * of the beginning and the end anyway, as fastForward changes).
   */
  private countLaps(shown: boolean, leapt: boolean): boolean {
    const ship = this.followed;
    if (!ship.fast && !shown) {
      this.lapsFrom = Number.NaN;
      this.lapsNow = 0;
      return false;
    }
    const now = this.revolutionsAt(ship, this.player.time);
    if (Number.isNaN(this.lapsFrom) || leapt || this.lapsShip !== ship) {
      this.lapsFrom = now;
      this.lapsShip = ship;
    }
    const laps = now - this.lapsFrom;
    this.lapsNow = Number.isFinite(laps) ? Math.max(0, laps) : 0;
    const whole = Math.floor(this.lapsNow);
    if (!shown) return false;
    if (!this.fastForwardShown) {
      this.lapsAnnounced = whole;
      this.lapsAnnouncedMs = this.nowMs;
      return false;
    }
    if (whole === this.lapsAnnounced || this.nowMs - this.lapsAnnouncedMs < LAPS_NOTIFY_MS)
      return false;
    this.lapsAnnounced = whole;
    this.lapsAnnouncedMs = this.nowMs;
    return true;
  }

  /** The revolutions a ship has flown at mission time t, by its path (see revolutionsOf). */
  private revolutionsAt(ship: ShipState, t: number): number {
    const revolutions = ship.revolutions;
    const times = ship.times;
    if (!revolutions || !times) return Number.NaN;
    return valueAtIndex(revolutions, sampleIndexAt(times, t));
  }

  /**
   * Begin a ship's stand-in at its true place at mission time t, setting
   * off at `rate` laps a second: on its ring where it has flown to (see
   * writeLap), plus what lies between that point and the true place, which
   * fades over the glide's ease (see seedShare).
   */
  private seedStandIn(ship: ShipState, t: number, rate: number): void {
    const revolutions = this.revolutionsAt(ship, t);
    ship.standIn = true;
    ship.glide = 0;
    ship.glideSeconds = 0;
    ship.glideStartRate = rate;
    ship.glideFrom = Number.isFinite(revolutions) ? revolutions - Math.floor(revolutions) : 0;
    ringPointAt(ship.ringNow, RING_POINTS, ship.glideFrom, this.scratch);
    ship.glideSeed.copy(ship.position).sub(this.v1.fromArray(this.scratch));
    const pose = ship.standInPose;
    pose.exists = ship.exists;
    pose.position.copy(ship.position);
    pose.forward.copy(ship.forward);
    pose.up.copy(ship.up);
  }

  /**
   * Move a ship's stand-in on by `dt` seconds of real time: on its ring as
   * drawn this frame, heading the way it flies, its up away from the body,
   * as a craft in orbit is drawn. Easing across to the true place as it
   * hands back, part way there.
   */
  private glideStandIn(ship: ShipState, dt: number): void {
    ship.glideSeconds += dt;
    ship.glide = glideRevolutions(ship.glideSeconds, ship.glideStartRate);
    const phase = ship.glideFrom + ship.glide;
    const pose = ship.standInPose;
    pose.exists = ship.exists;
    ringPointAt(ship.ringNow, RING_POINTS, phase, this.scratch);
    pose.position
      .fromArray(this.scratch)
      .addScaledVector(ship.glideSeed, seedShare(ship.glideSeconds));
    ringHeadingAt(ship.ringNow, RING_POINTS, phase, this.scratch);
    pose.forward.fromArray(this.scratch);
    pose.up.subVectors(pose.position, ship.ringCenter);
    if (pose.up.lengthSq() < 1e-12) pose.up.copy(ship.up);
    pose.up.normalize();
    if (!Number.isNaN(ship.handBack) && ship.handBackEases) {
      const w = smoothstepBetween(0, 1, ship.handBack);
      pose.position.lerp(ship.position, w);
      pose.forward.lerp(ship.forward, w).normalize();
      pose.up.lerp(ship.up, w).normalize();
    }
  }

  /**
   * End a ship's stand-in: its model is drawn at its true place from now
   * on. `unseen` when it moves there hidden at the bottom of a dip: it is
   * then in sight there or not at once (see shipUnitsPerPixel), rather than
   * fading in or out from where it stood in.
   */
  private endStandIn(ship: ShipState, unseen: boolean): void {
    ship.standIn = false;
    ship.glide = Number.NaN;
    if (unseen) ship.seen = Number.NaN;
  }

  /** True when a point is nearer the Moon than Earth (by height in body radii). */
  private nearMoon(position: Vector3): boolean {
    const earthHeight = (position.length() - EARTH_RADIUS) / EARTH_RADIUS;
    const moonHeight = (position.distanceTo(this.moonCenter) - MOON_RADIUS) / MOON_RADIUS;
    return moonHeight < earthHeight;
  }

  /** The body a point is nearer (see nearMoon). */
  private nearerBody(position: Vector3): 'earth' | 'moon' {
    return this.nearMoon(position) ? 'moon' : 'earth';
  }

  /**
   * Choose the ship view's steady view as fast forward starts: of the
   * followed ship's body, from the direction the camera looks at the ship
   * from (the chase, backed far off), raised or lowered to between
   * FAST_VIEW_ELEVATION_DEG above the orbit's plane, with the whole ring in
   * frame. Its up is the ship's own up, as the chase has it. So the move
   * there backs away along the chase's own line of sight, turning only to
   * bring the body to the middle, and never rolls the picture (tilted off
   * that line toward where the ship is, as it was, the move rolled at 36
   * degrees a second). It then holds still for as long as fast forward lasts
   * (a burn that changes the orbit under it does not refit it), unless the
   * visitor turns it.
   */
  private updateFastView(): void {
    const view = this.fastView;
    const ship = this.followed;
    const moon = this.nearMoon(ship.position);
    view.center.copy(moon ? this.moonCenter : this.origin);
    view.radius = moon ? MOON_RADIUS : EARTH_FRAME_RADIUS;
    const radial = this.f1.subVectors(ship.position, view.center);
    const orbit = radial.length();
    radial.normalize();
    const normal = this.f2.crossVectors(radial, ship.forward);
    if (normal.lengthSq() < 1e-6) normal.copy(this.worldUp).addScaledVector(radial, -radial.y);
    if (normal.lengthSq() < 1e-6) normal.set(1, 0, 0).addScaledVector(radial, -radial.x);
    normal.normalize();
    // From the side of the orbit the camera is on (from the north and sunlit side, if neither).
    const side = this.f3.subVectors(this.camera.position, view.center).dot(normal);
    const preferred = this.f3.copy(this.sunDirection).multiplyScalar(0.6).add(this.worldUp);
    if (Math.abs(side) > 1e-6 ? side < 0 : normal.dot(preferred) < 0) normal.negate();
    // The direction the camera looks at the ship from, its height above the orbit's plane held within bounds.
    const look = this.v3.subVectors(this.camera.position, ship.position);
    const across = this.f3.copy(look).addScaledVector(normal, -look.dot(normal));
    const [lowest, highest] = FAST_VIEW_ELEVATION_DEG;
    if (look.lengthSq() > 1e-12 && across.lengthSq() > 1e-12) {
      look.normalize();
      const height = MathUtils.clamp(
        Math.asin(MathUtils.clamp(look.dot(normal), -1, 1)),
        MathUtils.degToRad(lowest),
        MathUtils.degToRad(highest),
      );
      view.direction
        .copy(across.normalize())
        .multiplyScalar(Math.cos(height))
        .addScaledVector(normal, Math.sin(height));
    } else {
      const tilt = MathUtils.degToRad(FAST_FORWARD_TILT_DEG);
      view.direction
        .copy(normal)
        .multiplyScalar(Math.cos(tilt))
        .addScaledVector(radial, Math.sin(tilt));
    }
    view.direction.normalize();
    // The ship's own up, square to the line of sight.
    view.up.copy(radial).addScaledVector(view.direction, -radial.dot(view.direction));
    if (view.up.lengthSq() < 1e-12) view.up.copy(normal);
    view.up.normalize();
    // The ring, as far as it reaches (but not some leftover ring far bigger than the orbit flown now).
    const reach = Math.max(view.radius, orbit, Math.min(this.ringRadius, 3 * orbit));
    const spheres: SphereLike[] = [
      { center: view.center, radius: view.radius },
      { center: view.center, radius: reach },
    ];
    view.distance = fitDistance(
      this.camera,
      view.center,
      view.direction,
      spheres,
      1.08,
      this.clear,
      view.up,
    );
  }

  private renderFrame(dt: number, snap = false): void {
    this.keepCameraOutsideBodies();
    this.updateNearPlane();
    this.updateFleet(dt, snap);
    if (this.stars) this.stars.mesh.position.copy(this.camera.position);
    this.renderer.autoClear = true;
    this.renderer.render(this.scene, this.camera);
    this.renderer.autoClear = false;
    this.renderer.clearDepth();
    this.renderer.render(this.shipScene, this.camera);
    this.renderer.autoClear = true;
    this.needsRender = false;
  }

  /** Push the camera back out if it ends up inside (or too close to) a body. */
  private keepCameraOutsideBodies(): void {
    this.keepCameraOutside(this.origin, EARTH_FRAME_RADIUS);
    this.keepCameraOutside(this.moonCenter, MOON_RADIUS);
  }

  private keepCameraOutside(center: Vector3, radius: number): void {
    const offset = this.v1.subVectors(this.camera.position, center);
    const min = radius * SURFACE_CLEARANCE;
    if (offset.lengthSq() < min * min) {
      if (offset.lengthSq() < 1e-12) offset.set(0, 0, 1);
      this.camera.position.copy(center).addScaledVector(offset.normalize(), min);
      this.camera.lookAt(this.controls.target);
    }
  }

  /** Keep the near plane close to the nearest surface (and the ship) for good depth precision. */
  private updateNearPlane(): void {
    const toEarth = this.camera.position.length() - EARTH_FRAME_RADIUS;
    const toMoon = this.camera.position.distanceTo(this.moonCenter) - MOON_RADIUS;
    const toTarget = this.camera.position.distanceTo(this.controls.target);
    const near = MathUtils.clamp(Math.min(toEarth, toMoon, toTarget) * 0.4, 0.0005, 1);
    if (Math.abs(near - this.camera.near) / this.camera.near > 0.1) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
  }

  private notify(): void {
    for (const listener of this.listeners) listener(this);
  }
}

declare global {
  interface Window {
    /** The stage, while developing only, to look at the scene from the browser console. */
    stage?: Stage;
  }
}

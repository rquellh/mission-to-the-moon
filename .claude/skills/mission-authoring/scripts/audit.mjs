#!/usr/bin/env node
/**
 * What will the scene show that no card names, and what cards name something
 * the scene does not show? One flight at a time, read as an every-event tour
 * (every event a stop, the camera riding along), whatever tour the flight
 * takes today.
 *
 *   node .claude/skills/mission-authoring/scripts/audit.mjs <mission-id>          # the full audit
 *   node .claude/skills/mission-authoring/scripts/audit.mjs --all                 # one row per flight
 *   node .claude/skills/mission-authoring/scripts/audit.mjs <mission-id> --json   # the same facts as JSON
 *
 * It prints, for one flight: a header (the ships and their phases); one
 * timeline that merges the events (E) with every drawn change (D) the flight
 * data makes the scene show, each marked `told` or `untold`; the events with
 * nothing new drawn (`words only`); the tour as every-event, trip by trip,
 * with each stop's run-up; and a summary.
 *
 * How it loads the app: with Node's own TypeScript support (type stripping,
 * Node 22.18 / 23.6 or later), it imports the app's modules from src/ as they
 * are, with no dev server, browser or bundler. The app keeps the modules this
 * reads to what Node can run that way (see the constructor of Tour in
 * src/app/tour.ts). The registry src/content/missions/index.ts is the one
 * module it cannot import (it uses Vite's import.meta.glob), so the flights
 * are found here by their folders instead (see missionIds).
 *
 * What it reuses rather than re-derives: the path (buildFlightPath), the
 * story clock (storyKeyTimes, createStoryTime), partings (partingsAtEvents),
 * docking approaches (approachesAtEvents), stays on a surface
 * (staysOnSurface), dropped parts (dropsAtEvents, FALLING_PARTS,
 * swappedInPlace), turns and craft leaving another (turnsAtEvents), and the
 * tour itself: the real Tour and MissionPlayer are driven through every stop
 * (see tourAsEveryEvent), so its rest points, trips and page turns are the
 * app's own.
 *
 * Findings never make it exit non-zero: 0 when the audit ran, 2 for an
 * unknown flight or a bad command line, 1 for a real error.
 */
import { existsSync, readdirSync } from 'node:fs';

/** The repository root: this file is .claude/skills/mission-authoring/scripts/audit.mjs. */
const ROOT = new URL('../../../../', import.meta.url);
const MISSIONS = new URL('src/content/missions/', ROOT);

/** The flight every other is measured against (see the closeness rule below). */
const REFERENCE = 'apollo-11';

/**
 * The closeness rule. A drawn change is `told` when an event names it:
 *
 * - it is at the event: within SAME_MOMENT_SECONDS of mission time;
 * - it falls in a parting or a docking approach that the story clock holds
 *   for an event (partingsAtEvents, approachesAtEvents): the two craft
 *   flying side by side after an undocking, and closing in before a docking,
 *   are that event's own action, played as its own calm stretch (a parting's
 *   first 40 minutes at most, an approach's last 40: a change before those,
 *   such as Apollo 17's last burn 81 minutes before its docking, is not in it);
 * - it is one end of a burn that an event falls in, or whose other end is
 *   told: a burn is one happening, named at its ignition ("Burn toward the
 *   Moon"), part way through (Gemini 7's "Visitors", half an hour into
 *   Gemini VI-A's closing-in burn), or by what it leads into (Eagle's last
 *   braking burn, which ends as the approach to "Back together" begins);
 * - or an event is within TOLD_STORY_SECONDS of it, before or after, in story
 *   seconds (what a visitor experiences: the clock gives each stretch between
 *   two key times its own playing time).
 *
 * Otherwise it is `untold`. Three story seconds is the length of the tour's
 * run-up (RUN_UP_STORY_SECONDS: the tour plays the last three story seconds
 * before a stop as the stop's own lead-in), and about the gentle shoulder the
 * clock plays either side of an event (EASE_SHOULDER_STORY_SECONDS, 2.8).
 * Calibrated on Apollo 11, the accepted reference: everything it draws comes
 * out told with three, the farthest being Columbia turning round 2.68 story
 * seconds before "Turning around to dock with Eagle" and Eagle reaching orbit
 * 2.45 after "Liftoff from the Moon". Apollo 12's powered descent, 3.19 story
 * seconds before its landing card, and its entry, 3.91 before splashdown,
 * come out untold, as they should: neither has a card. Closeness is only a
 * stand-in for naming: an event close by is taken to name the change, so
 * Apollo 12's staging counts as told by "Struck by lightning".
 */
const TOLD_STORY_SECONDS = 3;

/**
 * Two moments this close, in mission seconds, are one: changes this close
 * together are one line of the timeline, and a change this close to an event
 * is at it. The same tolerance as SAME_MOMENT_SECONDS in src/app/drops.ts
 * (not exported), where it matches a part let go to a part taken on.
 */
const SAME_MOMENT_SECONDS = 1;

/** A trip whose story, from one stop to the next, is under this many story seconds is `short`. */
const SHORT_TRIP_STORY_SECONDS = 2;

/** Two story times this close are the same (as SAME_STORY_SECONDS in src/app/tour.ts). */
const SAME_STORY_SECONDS = 1e-6;

/* ------------------------------------------------------------------ */
/* Loading the app.                                                    */
/* ------------------------------------------------------------------ */

/** Import one of the app's TypeScript modules by its path from the repository root. */
function appModule(file) {
  return import(new URL(file, ROOT).href);
}

/** The app's modules this audit uses. */
async function loadApp() {
  if (!process.features.typescript) {
    throw new Error(
      `this Node (${process.version}) cannot import TypeScript; use Node 22.18, 23.6 or later`,
    );
  }
  const [sim, tour, player, drops, vehicleTypes, types] = await Promise.all([
    appModule('src/sim/index.ts'),
    appModule('src/app/tour.ts'),
    appModule('src/app/player.ts'),
    appModule('src/app/drops.ts'),
    appModule('src/content/vehicle-types.ts'),
    appModule('src/content/types.ts'),
  ]);
  return { ...sim, ...tour, ...player, ...drops, ...vehicleTypes, ...types };
}

/**
 * Every flight's id: each folder of src/content/missions with an index.ts
 * (its bundle). The same folders as the registry's
 * import.meta.glob('./*\/index.ts') in src/content/missions/index.ts (lines
 * 39-41), which Node cannot run. Apollo 1, a memorial page, has none.
 */
function missionIds() {
  return readdirSync(MISSIONS, { withFileTypes: true })
    .filter(
      (entry) => entry.isDirectory() && existsSync(new URL(`${entry.name}/index.ts`, MISSIONS)),
    )
    .map((entry) => entry.name)
    .sort();
}

async function loadBundle(id) {
  const { bundle } = await import(new URL(`${id}/index.ts`, MISSIONS).href);
  return bundle;
}

/* ------------------------------------------------------------------ */
/* What the scene draws happening.                                     */
/* ------------------------------------------------------------------ */

/** A few words on what a change of phase kind draws, for the timeline. */
function gloss(before, after) {
  if (after.kind === 'docked') return ` (docks with ${after.target})`;
  if (before.kind === 'docked') return ` (undocks from ${before.target})`;
  if (after.kind === 'station') return ` (alongside ${after.target})`;
  if (before.kind === 'station') return ` (leaves ${before.target}'s side)`;
  if (after.kind === 'rendezvous') return ` (closes in on ${after.target})`;
  if (after.kind === 'surface') return before.kind === 'entry' ? ' (splashes down)' : ' (lands)';
  if (before.kind === 'surface') return ' (lifts off)';
  if (after.kind === 'descent') return ' (powered descent)';
  if (after.kind === 'entry') return ' (enters the atmosphere)';
  if (before.kind === 'ascent') return ' (reaches orbit)';
  return '';
}

/** Orders strings as `sort()` with no compare function does: by UTF-16 code units. */
function byCodeUnits(x, y) {
  if (x < y) return -1;
  return x > y ? 1 : 0;
}

/** True when a vehicle change draws the ship just as the one before it did. */
function sameShape(a, b) {
  const motion = (change) =>
    JSON.stringify((change.motion ?? []).map((m) => [m.kind, m.rate.value, m.rateTo?.value]));
  return (
    a.layout === b.layout &&
    a.facing === b.facing &&
    [...a.parts].sort(byCodeUnits).join() === [...b.parts].sort(byCodeUnits).join() &&
    motion(a) === motion(b)
  );
}

/**
 * Everything the flight data makes the scene show happening, as items
 * { at, kind, text, burn? } at a mission second, and the flight data left
 * out as drawing nothing new (`quiet`, as { start, end, text } spans).
 *
 * Drawn:
 * - a ship appearing (launching, or set loose already flying), unless it
 *   starts docked: it is then drawn as part of the other;
 * - each change of phase kind on any ship, a burn's two ends included
 *   ("orbit -> burn" and "burn -> transfer" for translunar injection). The
 *   two ends of one burn carry the same `burn` (its number and its span), so
 *   a burn told at one end is told at both (see auditFlight). Left out, as
 *   quiet: a burn between two phases of one kind (orbit -> burn -> orbit,
 *   transfer -> burn -> transfer), two phases of one kind in a row (an orbit
 *   split where a published fix applies), and an orbit's published sizes
 *   along the way. The scene draws no engine and has drawn the whole path
 *   ahead of time, so there the craft just goes on round the same body, a
 *   little higher or lower (Apollo 11's circularization, descent orbit
 *   insertion, the rendezvous burns before the last; Apollo 13's midcourse
 *   corrections);
 * - a ship's path ending: a splashdown at the end of its entry, or a craft
 *   leaving the scene before the end (a path that ends docked is drawn by the
 *   vehicle file instead, as a part let go or taken on);
 * - a parting, as partingsAtEvents derives it from the phases (asked about
 *   every phase start, not only the events), and a stay on a surface
 *   beginning and ending (staysOnSurface);
 * - each change in the vehicle file: a part falling away (dropsAtEvents
 *   confirms it, asked about that moment), or any other new shape (a turn
 *   round, parachutes, a spacewalker, a spin, a part swapped for a variant
 *   of itself, see swappedInPlace). Left out: a ship's first shape
 *   (it comes with the ship), and a change that draws the ship exactly as
 *   the one before did (same parts, layout, facing and motion).
 *
 * Dockings are the start of a `docked` phase, as the scene finds them
 * (Stage's `dockings` in src/scene/stage.ts), so they come in as changes of
 * phase kind.
 */
function drawnItems(app, bundle, flightPath) {
  const sec = (time) => app.elapsedToSeconds(time.value);
  const items = [];
  const quiet = [];
  let burns = 0;
  for (const ship of flightPath.ships) {
    const { phases } = ship;
    const first = phases[0];
    if (first.kind !== 'docked') {
      const text =
        first.kind === 'ascent'
          ? `${ship.id} launches`
          : `${ship.id} appears (${first.kind}: ${first.label})`;
      items.push({ at: ship.start, kind: 'appears', text });
    }
    for (let k = 0; k + 1 < phases.length; k += 1) {
      const before = phases[k];
      if (phases[k + 1].kind === 'burn') {
        // The burn (or a run of burns) and the phase it leads into.
        let last = k + 1;
        while (phases[last + 1]?.kind === 'burn') last += 1;
        const after = phases[last + 1];
        const names = phases
          .slice(k + 1, last + 1)
          .map((burn) => burn.label)
          .join(', ');
        const start = sec(phases[k + 1].start);
        const end = sec(phases[last].end);
        const to = after?.kind ?? 'end';
        if (after?.kind === before.kind) {
          quiet.push({ start, end, text: `burn "${names}", ${ship.id} ${before.kind} -> ${to}` });
        } else {
          burns += 1;
          items.push({
            at: start,
            kind: 'burn',
            burn: { id: burns, start, end },
            text: `${ship.id}: ${before.kind} -> burn "${names}" (on to ${to})`,
          });
          if (after) {
            items.push({
              at: end,
              kind: 'burn',
              burn: { id: burns, start, end },
              text: `${ship.id}: burn -> ${after.kind}${gloss(before, after)}`,
            });
          }
        }
        // The burn's end is the phase after it starting: done.
        k = last;
        continue;
      }
      const after = phases[k + 1];
      const at = sec(after.start);
      if (after.kind === before.kind) {
        quiet.push({
          start: at,
          end: at,
          text: `${ship.id} ${before.kind} -> ${after.kind} ("${after.label}")`,
        });
        continue;
      }
      items.push({
        at,
        kind: 'phase',
        text: `${ship.id}: ${before.kind} -> ${after.kind}${gloss(before, after)}`,
      });
    }
    // An orbit's published sizes along the way: its path changes shape smoothly there.
    for (const phase of phases) {
      if (phase.kind !== 'orbit') continue;
      for (const size of phase.sizes ?? []) {
        const at = sec(size.time);
        quiet.push({
          start: at,
          end: at,
          text: `${ship.id} orbit size ${size.apoapsis.value} x ${size.periapsis.value} nmi ("${phase.label}")`,
        });
      }
    }
    const last = phases[phases.length - 1];
    if (last.kind === 'entry') {
      items.push({ at: ship.end, kind: 'ends', text: `${ship.id} splashes down` });
    } else if (last.kind !== 'docked' && ship.end < flightPath.end - SAME_MOMENT_SECONDS) {
      items.push({
        at: ship.end,
        kind: 'ends',
        text: `${ship.id} leaves the scene (its path ends in ${last.kind})`,
      });
    }
  }

  // Partings wherever the phases have one, not only at events.
  const phaseStarts = flightPath.ships.flatMap((ship) =>
    ship.phases.map((phase) => sec(phase.start)),
  );
  for (const parting of app.partingsAtEvents(flightPath, phaseStarts)) {
    items.push({
      at: parting.start,
      kind: 'parting',
      text: `parting: held to a calm pace until ${clock(parting.end)}`,
    });
  }
  for (const stay of app.staysOnSurface(flightPath)) {
    items.push({ at: stay.start, kind: 'stay', text: 'stay on the surface begins' });
    items.push({ at: stay.end, kind: 'stay', text: 'stay on the surface ends' });
  }

  bundle.vehicle.forEach((change, k) => {
    // The ship's shape before this change, found as dropsAtEvents finds it.
    const before = bundle.vehicle
      .slice(0, k)
      .reverse()
      .find((earlier) => earlier.ship === change.ship);
    if (!before || sameShape(before, change)) return;
    const at = sec(change.at);
    // A part swapped for a variant of itself is not let go: the change is a new shape.
    const letGo = before.parts.filter(
      (part) =>
        app.FALLING_PARTS.has(part) &&
        !change.parts.includes(part) &&
        !app.swappedInPlace(part, change.parts),
    );
    const drop = letGo.length > 0 && app.dropsAtEvents(bundle, [at]).length > 0;
    items.push({
      at,
      kind: drop ? 'drop' : 'shape',
      text: drop
        ? `${change.ship} drops ${letGo.join(', ')}: ${change.label}`
        : `${change.ship} shape: ${change.label}`,
    });
  });

  items.sort((a, b) => a.at - b.at);
  quiet.sort((a, b) => a.start - b.start);
  return { items, quiet };
}

/** Items within SAME_MOMENT_SECONDS of the one before as one moment, from its first item to its last. */
function moments(items) {
  const out = [];
  for (const item of items) {
    const last = out[out.length - 1];
    if (last && item.at <= last.end + SAME_MOMENT_SECONDS) {
      last.end = item.at;
      if (!last.kinds.includes(item.kind)) last.kinds.push(item.kind);
      if (!last.what.includes(item.text)) last.what.push(item.text);
      if (item.burn) last.burns.push(item.burn);
    } else {
      out.push({
        start: item.at,
        end: item.at,
        kinds: [item.kind],
        what: [item.text],
        burns: item.burn ? [item.burn] : [],
      });
    }
  }
  return out;
}

/** How far a time is from a span [start, end]: 0 inside it, positive after it, negative before it. */
function fromSpan(time, start, end) {
  if (time < start) return time - start;
  if (time > end) return time - end;
  return 0;
}

/* ------------------------------------------------------------------ */
/* The tour as every-event.                                            */
/* ------------------------------------------------------------------ */

/**
 * The real tour, every event a stop, stepped through with the real clock
 * (MissionPlayer) and a stand-in scene that stays in the Ship view. Nothing
 * plays: each trip is asked of the clock, noted, and skipped to where the
 * stop rests, as Next on the way does (Tour.next). So each stop's rest point
 * (after a parting, a part let go, a turn or a craft leaving another), each
 * trip's story seconds and real seconds, and each page turn are the tour's
 * own:
 *
 * - the clock is asked to play the trip in StyleRules.tripSeconds
 *   (everyEventTripSeconds) real seconds (MissionPlayer.playTo);
 * - the tour tells the scene where the clock will stop and how long the trip
 *   really takes, held back by the clock's hurry limit or not
 *   (Director.expectStop, from planTrip);
 * - a page turn jumps the clock without either.
 */
function tourAsEveryEvent(app, mission, story, keys, flightPath, partings, drops, turns, stays) {
  // The player and the tour ask for animation frames only to play the clock, which never plays here.
  globalThis.requestAnimationFrame ??= () => 0;
  globalThis.cancelAnimationFrame ??= () => {};
  let nowMs = 0;
  const now = () => nowMs;
  const player = new app.MissionPlayer(
    keys[0] ?? flightPath.start,
    keys[keys.length - 1] ?? flightPath.end,
    story,
    now,
  );
  // What the tour asks on the way to each stop: of the clock (asked), and of the scene (expected).
  const noted = { asked: null, expected: null };
  const playTo = player.playTo.bind(player);
  player.playTo = (to, seconds) => {
    noted.asked = { to, seconds };
    playTo(to, seconds);
  };
  const director = {
    scaleMode: 'readable',
    view: 'spacecraft',
    setScaleMode() {},
    setView() {},
    setViewInsets() {},
    subscribe: () => () => {},
    expectStop(at, inSeconds) {
      noted.expected = { at, inSeconds };
    },
  };
  const tour = new app.Tour({ ...mission, tour: 'every-event' }, player, director, {
    partings,
    drops,
    turns,
    stays,
    now,
  });
  // A Skip on the way: straight to where the stop rests (past the guard against a double tap).
  const skip = () => {
    if (tour.phase !== 'traveling') return;
    nowMs += 1000;
    tour.next();
  };
  tour.start(0);
  skip();
  const stops = [{ trip: null, rest: player.time, restStory: player.storyTime }];
  for (let i = 1; i < tour.total; i += 1) {
    const from = player.storyTime;
    noted.asked = null;
    noted.expected = null;
    nowMs += 1000;
    tour.next();
    // A trip tells the scene where it will stop (the camera keeps its view); a page turn does not.
    const { asked, expected } = noted;
    const page = expected === null;
    skip();
    if (tour.index !== i || tour.phase !== 'stopped') {
      throw new Error(
        `the tour did not stop at stop ${i + 1} (it is ${tour.phase} at ${tour.index + 1})`,
      );
    }
    const to = asked?.to ?? story.toStory(app.elapsedToSeconds(tour.stops[i].elapsed));
    stops.push({
      trip: {
        story: to - from,
        seconds: page ? 0 : (asked?.seconds ?? 0),
        takes: page ? 0 : (expected?.inSeconds ?? 0),
        page,
      },
      rest: player.time,
      restStory: player.storyTime,
    });
  }
  return stops;
}

/**
 * A stop's run-up in story seconds, as the tour measures it (Tour.runUpFrom
 * in src/app/tour.ts, lines 667-674, which is private): the last
 * RUN_UP_STORY_SECONDS before the stop, or less to cover no more than
 * RUN_UP_MAX_MISSION_SECONDS. Copied from the all-missions test's rule
 * (src/sim/test/all-missions.test.ts, lines 455-470), which reads it the
 * same way and flags one under RUN_UP_MIN_STORY_SECONDS unless the stop is
 * at the very start of the clock.
 */
function runUp(app, clockOf, seconds) {
  const at = clockOf.toStory(seconds);
  const from = Math.max(
    0,
    at - app.RUN_UP_STORY_SECONDS,
    clockOf.toStory(seconds - app.RUN_UP_MAX_MISSION_SECONDS),
  );
  const story = at - from;
  return {
    story,
    short: at >= app.RUN_UP_MIN_STORY_SECONDS && story < app.RUN_UP_MIN_STORY_SECONDS,
  };
}

/* ------------------------------------------------------------------ */
/* One flight's audit.                                                 */
/* ------------------------------------------------------------------ */

async function auditFlight(app, id) {
  const bundle = await loadBundle(id);
  const { mission } = bundle;
  const sec = (time) => app.elapsedToSeconds(time);

  // As src/main.ts builds them (prepareFlight, lines 61-76).
  const flightPath = app.buildFlightPath(bundle.flight);
  const eventTimes = mission.events.map((event) => sec(event.elapsed));
  const storyTime = app.createStoryTime(app.storyKeyTimes(flightPath, eventTimes));
  const partings = app.partingsAtEvents(flightPath, eventTimes);
  const approaches = app.approachesAtEvents(flightPath, eventTimes);
  const drops = app.dropsAtEvents(bundle, eventTimes);
  const turns = app.turnsAtEvents(bundle, eventTimes, partings);
  const stays = app.staysOnSurface(flightPath);
  // As src/main.ts lines 146-151.
  const story = {
    duration: storyTime.length,
    toStory: (seconds) => storyTime.toStory(seconds),
    toElapsed: (seconds) => storyTime.toMission(seconds),
    hurryLimit: (seconds) => storyTime.hurryLimit(seconds),
  };
  const toStory = story.toStory;

  const events = mission.events
    .map((event, index) => {
      const seconds = sec(event.elapsed);
      return {
        index,
        id: event.id,
        title: event.title,
        elapsed: event.elapsed,
        seconds,
        story: toStory(seconds),
        view: event.view,
        keyMoment: event.keyMoment === true,
      };
    })
    .sort((a, b) => a.seconds - b.seconds || a.index - b.index);
  const eventAt = (seconds) => events.find((event) => Math.abs(event.seconds - seconds) < 1e-6);

  // The stretches the clock holds for an event: each parting after its event, each approach before its docking.
  const held = [
    ...partings.map((parting) => ({ ...parting, event: eventAt(parting.start), how: 'parting' })),
    ...approaches.map((approach) => ({
      ...approach,
      event: eventAt(approach.end),
      how: 'approach',
    })),
  ].filter((span) => span.event);

  const { items, quiet } = drawnItems(app, bundle, flightPath);
  const changes = moments(items).map((moment) => {
    const storyStart = toStory(moment.start);
    const storyEnd = toStory(moment.end);
    // The nearest event in story seconds (what a visitor experiences), ties to the earlier one.
    let nearest = null;
    for (const event of events) {
      const gap = fromSpan(event.story, storyStart, storyEnd);
      if (!nearest || Math.abs(gap) < Math.abs(nearest.storyGap) - SAME_STORY_SECONDS)
        nearest = { event, storyGap: gap };
    }
    const at = events.find(
      (event) =>
        event.seconds >= moment.start - SAME_MOMENT_SECONDS &&
        event.seconds <= moment.end + SAME_MOMENT_SECONDS,
    );
    const inHeld = held.find(
      (span) =>
        moment.end >= span.start - SAME_MOMENT_SECONDS &&
        moment.start <= span.end + SAME_MOMENT_SECONDS,
    );
    // An event in the middle of a burn (Gemini 7's "Visitors", half an hour into the closing-in burn) names it.
    const during = events.find((event) =>
      moment.burns.some((burn) => event.seconds > burn.start && event.seconds < burn.end),
    );
    let toldBy = null;
    let how = null;
    if (at) {
      toldBy = at;
      how = 'at';
    } else if (inHeld) {
      toldBy = inHeld.event;
      how = inHeld.how;
    } else if (during) {
      toldBy = during;
      how = 'during';
    } else if (nearest && Math.abs(nearest.storyGap) <= TOLD_STORY_SECONDS + SAME_STORY_SECONDS) {
      toldBy = nearest.event;
      how = 'near';
    }
    const near = nearest?.event;
    return {
      start: moment.start,
      end: moment.end,
      storyStart,
      storyEnd,
      kinds: moment.kinds,
      what: moment.what,
      burns: moment.burns,
      atEvent: at?.id ?? null,
      nearest: near
        ? {
            id: near.id,
            // The change's offset from the event: + after it, - before it.
            mission: -fromSpan(near.seconds, moment.start, moment.end),
            story: -nearest.storyGap,
          }
        : null,
      told: toldBy !== null,
      toldBy: toldBy?.id ?? null,
      how,
    };
  });
  // A burn is one happening: told at one end (translunar injection at its ignition), told at both.
  const sameBurn = (a, b) => a.burns.some((burn) => b.burns.some((other) => other.id === burn.id));
  for (const change of changes) {
    if (change.told) continue;
    const other = changes.find((one) => one.told && sameBurn(one, change));
    if (!other) continue;
    change.told = true;
    change.toldBy = other.toldBy;
    change.how = 'burn';
  }

  // Per event: what it tells, and the quiet flight data at it (nothing new drawn).
  for (const event of events) {
    event.draws = changes
      .filter((change) => change.toldBy === event.id)
      .map((change) => change.what);
    event.wordsOnly = event.draws.length === 0;
    event.quiet = quiet
      .filter(
        (span) =>
          event.seconds >= span.start - SAME_MOMENT_SECONDS &&
          event.seconds <= span.end + SAME_MOMENT_SECONDS,
      )
      .map((span) => span.text);
    // The nearest drawn change, for a words-only event.
    let nearest = null;
    for (const change of changes) {
      const gap = fromSpan(event.story, change.storyStart, change.storyEnd);
      if (!nearest || Math.abs(gap) < Math.abs(nearest.story)) nearest = { story: gap, change };
    }
    event.nearestChange = nearest
      ? {
          story: nearest.story,
          mission: fromSpan(event.seconds, nearest.change.start, nearest.change.end),
          what: nearest.change.what[0],
        }
      : null;
  }

  // The tour, every event a stop, in the order the tour takes them (the story's own order).
  const keys = storyTime.keyTimes;
  const toured = tourAsEveryEvent(
    app,
    mission,
    story,
    keys,
    flightPath,
    partings,
    drops,
    turns,
    stays,
  );
  const cap = app.EVERY_EVENT_TRIP_MAX_SECONDS;
  const stops = mission.events.map((event, index) => {
    const seconds = sec(event.elapsed);
    const eventStory = toStory(seconds);
    const stop = toured[index];
    const trip = stop.trip
      ? {
          ...stop.trip,
          // The trip's story at Explore's pace with its eases, before the cap squeezes it.
          wants: app.playSeconds(Math.abs(stop.trip.story)),
          overCap: !stop.trip.page && app.playSeconds(Math.abs(stop.trip.story)) > cap + 1e-9,
          short: !stop.trip.page && stop.trip.story < SHORT_TRIP_STORY_SECONDS,
          heldBack: !stop.trip.page && stop.trip.takes > stop.trip.seconds + 0.05,
        }
      : null;
    return {
      index,
      id: event.id,
      title: event.title,
      seconds,
      story: eventStory,
      rest: stop.rest,
      restsAfter: stop.restStory - eventStory,
      trip,
      runUp: runUp(app, storyTime, seconds),
    };
  });

  // The longest stretch of mission time with no event, counting the path's two ends.
  const bounds = [
    { seconds: flightPath.start, id: '(path start)' },
    ...events.map((event) => ({ seconds: event.seconds, id: event.id })),
    { seconds: flightPath.end, id: '(path end)' },
  ];
  let longestGap = { seconds: 0, from: null, to: null };
  for (let i = 1; i < bounds.length; i += 1) {
    const gap = bounds[i].seconds - bounds[i - 1].seconds;
    if (gap > longestGap.seconds)
      longestGap = { seconds: gap, from: bounds[i - 1].id, to: bounds[i].id };
  }

  const trips = stops.filter((stop) => stop.trip).map((stop) => stop.trip);
  const summary = {
    events: events.length,
    keyMoments: events.filter((event) => event.keyMoment).length,
    drawn: changes.length,
    told: changes.filter((change) => change.told).length,
    untold: changes.filter((change) => !change.told).length,
    wordsOnly: events.filter((event) => event.wordsOnly).length,
    overCap: trips.filter((trip) => trip.overCap).length,
    shortTrips: trips.filter((trip) => trip.short).length,
    pageTurns: trips.filter((trip) => trip.page).length,
    shortRunUps: stops.filter((stop) => stop.runUp.short).length,
    longestGap,
  };

  return {
    id,
    name: mission.name,
    tourToday: mission.tour ?? 'key-moments',
    reference: id === REFERENCE,
    rule: {
      toldStorySeconds: TOLD_STORY_SECONDS,
      sameMomentSeconds: SAME_MOMENT_SECONDS,
      shortTripStorySeconds: SHORT_TRIP_STORY_SECONDS,
      tripMaxSeconds: cap,
      runUpMinStorySeconds: app.RUN_UP_MIN_STORY_SECONDS,
    },
    duration: mission.duration?.value ?? null,
    path: { start: flightPath.start, end: flightPath.end },
    storyLength: storyTime.length,
    ships: flightPath.ships.map((ship) => ({
      id: ship.id,
      name: ship.name,
      role: ship.role,
      phases: ship.phases.map((phase) => ({
        kind: phase.kind,
        label: phase.label,
        start: sec(phase.start.value),
        end: sec(phase.end.value),
      })),
    })),
    events,
    changes,
    quiet,
    stops,
    summary,
  };
}

/* ------------------------------------------------------------------ */
/* Printing.                                                           */
/* ------------------------------------------------------------------ */

/** Mission time as HHH:MM:SS (whole seconds, as the sources' clocks read), negative before range zero. */
function clock(seconds) {
  const sign = seconds < 0 ? '-' : '';
  const s = Math.floor(Math.abs(seconds) + 1e-6);
  const hh = String(Math.floor(s / 3600)).padStart(3, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${sign}${hh}:${mm}:${ss}`;
}

/** An offset in mission time, signed: + after, - before. */
function offset(seconds) {
  return `${seconds < 0 ? '-' : '+'}${clock(Math.abs(seconds))}`;
}

/** A number with a sign and fixed decimals. */
function signed(value, digits = 2) {
  return `${value < 0 ? '-' : '+'}${Math.abs(value).toFixed(digits)}`;
}

/** Text in exactly `width` columns: cut with "~" or padded. */
function cut(text, width) {
  return text.length > width ? `${text.slice(0, width - 1)}~` : text.padEnd(width);
}

/** What one moment draws, each part cut to a readable length (--json has them whole). */
function whatText(what) {
  return what.map((text) => (text.length > 72 ? `${text.slice(0, 71)}~` : text)).join('; ');
}

function ruleText(facts) {
  const { rule } = facts;
  return [
    `a drawn change is told when an event is at it (within ${rule.sameMomentSeconds} s of mission time),`,
    'when it falls in the parting or the docking approach the story clock holds for an event,',
    'when it is one end of a burn that an event falls in or whose other end is told,',
    `or when an event is within ${rule.toldStorySeconds} story s of it, before or after; otherwise untold.`,
    `Calibrated on ${REFERENCE}, the reference, which comes out with every drawn change told.`,
  ];
}

function printFlight(facts) {
  const { summary } = facts;
  const line = (text = '') => console.log(text);

  // 1. Header.
  line(`${facts.name} (${facts.id})${facts.reference ? '  [the reference]' : ''}`);
  line(`  tour today      ${facts.tourToday} (audited as every-event: every event a stop)`);
  line(
    `  mission length  ${clock(facts.path.end - facts.path.start)} (path ${clock(facts.path.start)} to ${clock(facts.path.end)}; story's duration ${facts.duration ?? '-'}); story clock ${facts.storyLength.toFixed(1)} s`,
  );
  line(`  events          ${summary.events}, of which ${summary.keyMoments} key moments`);
  const rule = ruleText(facts);
  line(`  rule            ${rule[0]}`);
  for (const more of rule.slice(1)) line(`                  ${more}`);
  line('  ships');
  for (const ship of facts.ships) {
    line(`    ${ship.id} (${ship.role}): ${ship.name}`);
    for (const phase of ship.phases) {
      line(
        `      ${phase.kind.padEnd(10)}  ${clock(phase.start).padStart(10)} - ${clock(phase.end).padEnd(10)}  ${phase.label}`,
      );
    }
  }

  // 2. Timeline.
  line();
  line(
    'TIMELINE  E event (key = key moment), D drawn change; "=" drawn at the event, "." flight data there that draws nothing new',
  );
  line(
    '   mission       story  status   nearest event                   mission off  story off  what',
  );
  const rows = [
    ...facts.events.map((event) => ({ seconds: event.seconds, order: 0, event })),
    ...facts.changes
      .filter((change) => !change.atEvent)
      .map((change) => ({ seconds: change.start, order: 1, change })),
  ].sort((a, b) => a.seconds - b.seconds || a.order - b.order);
  const under = ' '.repeat(30);
  for (const row of rows) {
    if (row.event) {
      const event = row.event;
      line(
        `E  ${clock(event.seconds).padStart(10)}  ${event.story.toFixed(2).padStart(7)}  ${(event.keyMoment ? 'key' : '').padEnd(7)}  ${cut(event.id, 30)}  ${' '.repeat(22)}  "${event.title}" [${event.view}]`,
      );
      const at = facts.changes.filter((change) => change.atEvent === event.id);
      for (const change of at) line(`${under}=  ${whatText(change.what)}`);
      // Quiet flight data matters where nothing is drawn: it is why the stop shows no change.
      if (at.length === 0) for (const text of event.quiet) line(`${under}.  ${text}`);
      continue;
    }
    const { change } = row;
    const near = change.nearest;
    const why =
      change.how === 'parting' || change.how === 'approach'
        ? `  [told: the ${change.how} the clock holds for ${change.toldBy}]`
        : change.how === 'burn'
          ? `  [told: the same burn as at ${change.toldBy}]`
          : change.how === 'during'
            ? `  [told: ${change.toldBy} falls during this burn]`
            : '';
    line(
      `D  ${clock(change.start).padStart(10)}  ${change.storyStart.toFixed(2).padStart(7)}  ${change.told ? 'told   ' : 'UNTOLD '}  ${cut(near?.id ?? '-', 30)}  ${(near ? offset(near.mission) : '').padStart(11)}  ${(near ? signed(near.story) : '').padStart(9)}  ${whatText(change.what)}${why}`,
    );
  }

  // 3. Words only.
  line();
  line(
    'WORDS ONLY  events no drawn change is told by: the picture does not change at that stop (information, not an error)',
  );
  const wordsOnly = facts.events.filter((event) => event.wordsOnly);
  if (wordsOnly.length === 0) line('  (none)');
  for (const event of wordsOnly) {
    const near = event.nearestChange;
    const nearText = near
      ? `nearest drawn change ${signed(-near.story)} story s (${offset(-near.mission)}): ${whatText([near.what])}`
      : 'no drawn change at all';
    line(`  ${clock(event.seconds).padStart(10)}  ${event.id}  "${event.title}"`);
    line(`  ${' '.repeat(10)}  ${nearText}`);
    for (const text of event.quiet) line(`  ${' '.repeat(10)}  here, drawing nothing new: ${text}`);
  }

  // 4. The tour as every-event.
  line();
  line(
    `TOUR AS EVERY-EVENT  each trip from the stop before; story s from where that stop rests to this stop's event; trip s as asked of the clock (cap ${facts.rule.tripMaxSeconds} s)`,
  );
  line('   #  stop                            event s  rests  trip story  trip s   run-up  flags');
  for (const stop of facts.stops) {
    const flags = [];
    const trip = stop.trip;
    if (trip?.page) flags.push('page turn');
    if (trip?.overCap) flags.push(`over cap (${trip.wants.toFixed(1)} s at Explore's pace)`);
    if (trip?.short) flags.push('short');
    if (trip?.heldBack)
      flags.push(`held back by the hurry limit: takes ${trip.takes.toFixed(1)} s`);
    if (stop.runUp.short) flags.push('short run-up');
    const rests = stop.restsAfter > SAME_STORY_SECONDS ? signed(stop.restsAfter) : '';
    let tripStory = '';
    let tripSeconds = '';
    if (trip) {
      tripStory = trip.story.toFixed(2);
      tripSeconds = trip.page ? 'turn' : trip.seconds.toFixed(1);
    }
    line(
      `  ${String(stop.index + 1).padStart(2)}  ${cut(stop.id, 30)}  ${stop.story.toFixed(2).padStart(7)}  ${rests.padStart(5)}  ${tripStory.padStart(10)}  ${tripSeconds.padStart(6)}  ${stop.runUp.story.toFixed(2).padStart(7)}  ${flags.join(', ')}`,
    );
  }

  // 5. Summary.
  line();
  line('SUMMARY');
  for (const [label, value] of summaryLines(facts)) line(`  ${label.padEnd(26)}${value}`);
}

function summaryLines(facts) {
  const { summary } = facts;
  const gap = summary.longestGap;
  return [
    ['events', `${summary.events} (${summary.keyMoments} key moments)`],
    ['drawn changes', `${summary.drawn}: ${summary.told} told, ${summary.untold} untold`],
    ['words-only events', String(summary.wordsOnly)],
    ['trips over the cap', String(summary.overCap)],
    ['short trips', String(summary.shortTrips)],
    ['page turns', String(summary.pageTurns)],
    ['short run-ups', String(summary.shortRunUps)],
    ['longest with no event', `${clock(gap.seconds)} (${gap.from} to ${gap.to})`],
  ];
}

function printAll(all) {
  const header =
    'flight          tour today    events  keys  drawn  told  untold  words-only  over-cap  short-trips  short-run-ups  longest with no event';
  console.log(header);
  for (const facts of all) {
    if (facts.error) {
      console.log(`${facts.id.padEnd(14)}  error: ${facts.error}`);
      continue;
    }
    const s = facts.summary;
    const name = facts.reference ? `${facts.id} (ref)` : facts.id;
    console.log(
      `${name.padEnd(16)}${facts.tourToday.padEnd(12)}  ${String(s.events).padStart(6)}  ${String(s.keyMoments).padStart(4)}  ${String(s.drawn).padStart(5)}  ${String(s.told).padStart(4)}  ${String(s.untold).padStart(6)}  ${String(s.wordsOnly).padStart(10)}  ${String(s.overCap).padStart(8)}  ${String(s.shortTrips).padStart(11)}  ${String(s.shortRunUps).padStart(13)}  ${clock(s.longestGap.seconds)} (${s.longestGap.from} to ${s.longestGap.to})`,
    );
  }
  console.log(
    `\n(ref) is ${REFERENCE}, the accepted reference; the rest by untold drawn changes, most first.`,
  );
}

/* ------------------------------------------------------------------ */
/* The command line.                                                   */
/* ------------------------------------------------------------------ */

const USAGE = `usage: node .claude/skills/mission-authoring/scripts/audit.mjs <mission-id> [--json]
       node .claude/skills/mission-authoring/scripts/audit.mjs --all [--json]`;

async function main(argv) {
  const json = argv.includes('--json');
  const all = argv.includes('--all');
  const rest = argv.filter((arg) => arg !== '--json' && arg !== '--all');
  const unknownFlag = rest.find((arg) => arg.startsWith('-'));
  if (unknownFlag || (all ? rest.length > 0 : rest.length !== 1)) {
    console.error(unknownFlag ? `unknown option ${unknownFlag}\n${USAGE}` : USAGE);
    return 2;
  }
  const ids = missionIds();
  if (!all && !ids.includes(rest[0])) {
    console.error(`no flight "${rest[0]}". Known flights:\n  ${ids.join('\n  ')}`);
    return 2;
  }

  const app = await loadApp();
  if (!all) {
    const facts = await auditFlight(app, rest[0]);
    if (json) console.log(JSON.stringify(facts, null, 2));
    else printFlight(facts);
    return 0;
  }

  const audits = [];
  let failed = false;
  for (const id of ids) {
    try {
      audits.push(await auditFlight(app, id));
    } catch (error) {
      failed = true;
      audits.push({ id, error: error instanceof Error ? error.message : String(error) });
    }
  }
  // The reference first, then the rest by untold drawn changes, most first.
  const untold = (facts) => facts.summary?.untold ?? Infinity;
  audits.sort(
    (a, b) =>
      Number(b.id === REFERENCE) - Number(a.id === REFERENCE) ||
      untold(b) - untold(a) ||
      a.id.localeCompare(b.id),
  );
  if (json) {
    console.log(
      JSON.stringify(
        audits.map((facts) =>
          facts.error
            ? facts
            : {
                id: facts.id,
                name: facts.name,
                tourToday: facts.tourToday,
                reference: facts.reference,
                summary: facts.summary,
              },
        ),
        null,
        2,
      ),
    );
  } else printAll(audits);
  return failed ? 1 : 0;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (/** @type {unknown} */ error) => {
    console.error(
      `audit.mjs: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
    );
    process.exitCode = 1;
  },
);

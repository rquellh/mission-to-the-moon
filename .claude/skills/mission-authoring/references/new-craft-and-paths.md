# New craft and new paths

This file covers what a flight needs when it uses something the site has never drawn: a flight path of a new shape, or a rocket or capsule with no model yet (an Artemis flight, for example). Read it after `new-flight-checklist.md` once you know the flight does not fit an existing craft or path. It does not repeat how the site describes accuracy; see [docs/accuracy.md](../../../../docs/accuracy.md).

Contents: phase kinds, linking two craft, surfaces, paths already possible, paths not possible, a new craft, decide with the owner first.

## Phase kinds (`src/sim/types.ts`; what each becomes is in the header of `src/sim/build.ts`)

Every phase has `start`, `end` (cited times) and `label`. Phases of one ship must be contiguous. All numbers are `Cited`.

| Kind         | What it draws                                                                                                                        | Fields it takes                                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `ascent`     | Powered climb from a surface site into the next orbit.                                                                               | `body`, `site`; optional `track` (points with time and altitude), `azimuth`.                                                                    |
| `orbit`      | A Kepler orbit of the published size, pinned to published fixes, with a small correction. Earth orbits also turn with Earth's bulge. | `body`, `apoapsis`, `periapsis`, `sense`; optional `inclination`, `startFix`, `startRelative`, `endFix`, `endRange`, `period`, `from`, `sizes`. |
| `burn`       | A smooth blend from the phase before into the one after. Needs a phase on each side.                                                 | `body`; optional `deltaV` (informational).                                                                                                      |
| `transfer`   | The coast between Earth and the Moon, either way.                                                                                    | `to`, `earthFix`, `moonFix`, `lunarSense`, `earthSense`; optional `freeReturn`.                                                                 |
| `coast`      | A Kepler conic to a published end, or a planned fall to the entry interface after retrofire, or a free coast.                        | `body`, `sense`; optional `endFix`.                                                                                                             |
| `descent`    | Powered descent to a landing site.                                                                                                   | `body`, `site`.                                                                                                                                 |
| `surface`    | A fixed point on the ground that turns with the body.                                                                                | `body`, `site`.                                                                                                                                 |
| `entry`      | Atmospheric entry and parachute descent to splashdown.                                                                               | `splashdown`; optional `drogue`, `drogueAltitude`.                                                                                              |
| `rendezvous` | The craft's own orbit blended into the target's place.                                                                               | `body`, `target`, `apoapsis`, `periapsis`, `sense`; optional `alongside`.                                                                       |
| `docked`     | Drawn at the target's position.                                                                                                      | `target`.                                                                                                                                       |
| `station`    | Holds the target's place, drawn a little apart.                                                                                      | `target`; optional `range`.                                                                                                                     |

The simulator (`buildFlightPath` in `src/sim/build.ts`) turns each phase into a segment class in `src/sim/segments.ts` (`AnchoredOrbit`, `BurnBlend`, `TransferBlend`, `SurfacePoint`, `Follow` and others) and samples positions from them. The plan is an illustration between its published anchors.

## Tying a second craft to the first

- Give it its own ship in `flight.ships` with `role` 'lander' or 'target'. The main ship is 'main'.
- `docked` and `station` phases name a `target` ship and follow it. An `orbit` right after them starts from that ship (undocking). `from: '<ship>'` on an `orbit` starts at another ship's position without a docked phase.
- `startRelative` places a craft that was already in orbit when the plan begins, at a published distance ahead or behind another ship (Gemini 6A's view of Gemini 7).
- `rendezvous` closes in on a target; end it when the craft arrives and follow it with `station` if the station keeping is a story of its own, so the scene draws the two apart.
- A craft launched before the crew (Gemini 8's Agena) has negative times on the mission clock, `-001:40:59.262`. The mission clock still starts at the crew's liftoff; the flight path's `start` is the earliest ship's. Events may be negative too.
- The scene draws two craft apart for a `station` phase, for a rendezvous after its `alongside` time, for the last 40 minutes at most of a rendezvous with no `alongside` time that ends in a docking at an event, and around a target's docking or undocking that the vehicle file draws (a Gemini and its Agena). It draws them as one when a `docked` phase holds. This is decided in `src/scene/stage.ts` from the phases and the vehicle file. A lander that undocks straight into an `orbit` is never drawn beside its ship, so give it a `station` phase after the undocking (Apollo 9, 12, 14, 15 and 17 needed one).

## Surfaces

- On the Moon, a `surface` phase stays put in the Moon's frame. `staysOnSurface` in `src/sim/surface.ts` counts a lander's surface phase as a stay when a `docked` phase follows it. During a stay the every-event tour turns from one stop to the next without playing the clock, and the scene follows the lander while the main ship goes round overhead.
- In the ocean, a `surface` phase with `body: 'earth'` after `entry` is the wait for recovery (Gemini 8, "Waiting for the recovery ship").

## Paths that can already be expressed

- A flyby with no lunar orbit (Apollo 13): write one outbound `transfer` that carries the closest approach as its `moonFix` with that moment's `time`, and let the phase run past it to the next `burn`; the path swings around the Moon on the conic through that fix. Then a `burn`, and a return `transfer` with only `earthFix` (the entry interface), then `entry`. `src/sim/test/apollo-13-pattern.test.ts` is the worked pattern, with invented numbers.
- A flight that never lands but orbits the Moon (Apollo 8, 10): set `lunarOrbitPlane` with a published point the craft passed over and its `time`.
- A craft left behind in orbit (a spent stage, an old Agena): end its plan with an `orbit`.

## Paths that cannot be expressed today

A large distant orbit of the Moon (a retrograde orbit tens of thousands of kilometres out, as Artemis I flew) is not supported. The reasons, from the code:

- A lunar `orbit` is a Kepler conic about the Moon, drawn in a single plane fixed in space (`lunarOrbitPlane`, or the Moon's equator). A distant retrograde orbit is only closed in the Earth-Moon rotating frame, under both bodies' pull; a Moon-only conic does not make it.
- `transfer` joins an Earth conic to a lunar conic at `PATCH_RADIUS_KM`, 10 Earth radii (about 63,700 km) from the Moon, about the Moon's sphere of influence, cross-fading between 18 and 3 radii. It throws "the lunar conic does not reach the patch distance" if the lunar conic never gets that far in or out. An orbit that stays near or beyond that radius sits outside what the join assumes.
- Orbit sizes are given as apoapsis and periapsis in nautical miles above the Moon's reference radius, with a phase and plane correction to meet fixes; the tests limit that to 1.5% and 2 degrees.

A new phase kind would have to provide: a path defined in the Earth-Moon rotating frame (so the orbit follows the Moon); a segment class in `src/sim/segments.ts` that returns position and velocity at any time and joins its neighbours without a jump (`BurnBlend` and `TransferBlend` show the join); entries in `buildSegment` and the other `switch (phase.kind)` sites in `build.ts`; its types in `src/sim/types.ts` (the `Phase` union); and updates to `src/sim/test/path-checks.ts` where it assumes the existing kinds. Not established: how the scene's camera and `src/sim/story-time.ts` (lap-rate pacing) treat a path with no closed lap, and whether a long-period orbit passes the existing continuity tests. Check both before relying on this.

## A new spacecraft or rocket, in order

All models are plain shapes in code, in `src/scene/vehicles.ts` (about 3,700 lines). One craft's builders are roughly 70 to 250 lines: the Agena about 70, the Atlas about 75, the lunar module about 90, the Gemini spacecraft about 220, plus its assemblies. Do these in order:

1. `src/content/vehicle-types.ts`: add each new id to `VehiclePart`, with a comment on which layouts it works in. Add every part that drops away to `FALLING_PARTS` (the scene then draws it falling and an every-event tour rests after the drop, via `src/app/drops.ts`). Add a `VehicleLayout` only if none of 'launch', 'transposition', 'docked-on-stage', 'docked', 'alone' fits.
2. `src/scene/vehicles.ts`: write one builder per part (`firstStage`, `agena` are examples; use the shared helpers `cylinder`, `conePatch`, `disk`, `box`, `sphere`, `part`). Models are built in metres with +Y along travel.
3. Write an assembly for each way the parts combine (`stackAssembly`, `geminiAloneAssembly`, `agenaAloneAssembly`).
4. Add a member to `type Kind`, a case in `buildAssembly`, and the rule in `kindOf` that picks it from the part list.
5. Add the kind to the sets that apply: `TURN_ABOUT_Z`, `TURNABLE` (nose can turn), `STACK_KINDS` (stages fall from one group).
6. Fix the places that switch on `Kind` or on a part id by string. They were found on 2026-11-27 by searching `src/scene/vehicles.ts` for each `Kind` name and each part id, and every file under `src/` and `gallery.html` for `VehiclePart`, `FALLING_PARTS` and part-id strings. Inside `vehicles.ts`: the pose and pivot code in `ShipModel` (`kind === 'stack'`, `'lm'`, `'cm'`, `'gemini-reentry'`, `'gemini-docked'` branches; pivot choice using `axisPoint` for 'command-module', 'agena', 'atda'), the adapter visibility on 'atda' vs 'agena', the lunar-module launch special case (`LUNAR_MODULE_PARTS`), `buildStandaloneVehicle`, and `launchStackHeights`. Check each against the new craft.
7. `src/scene/kit.ts` hands the same models to the extras through `buildStandaloneVehicle` and `launchStackHeights`; add the new stack to `StackHeights` if "Three rockets" (`src/extras/rockets/rockets.ts`, `liftoffParts`) should show it.
8. `src/extras/orbit/climb.ts`: `PART_NAMES` gives the plain name of each part a rocket drops, which Fly to orbit's end screen uses ("The real first stage dropped away at ..."); add the new ones, or the part is named by its id in words.
9. `src/scene/dev/gallery.ts`: add a preset to `PRESETS` and look at the model at `gallery.html?preset=<name>` (dev server) before wiring it into a flight.
10. Use the part ids in the flight's `vehicle.ts`, with cited times.

Not searched: `src/scene/stage.ts` and `src/scene/report.ts` read ships by id and name parts only through the `VehiclePart` type, so they should not need edits; confirm with a build.

Example of the whole surface: commit `dc976ae` ("Add Gemini 8") introduced the Agena and its Atlas. It touched `vehicle-types.ts` (+120 lines), `vehicles.ts` (+878), `stage.ts`, `path-lines.ts`, `build.ts`, `segments.ts`, `types.ts`, `warp.ts`, CSS, the story, plan, tests and UI copy: about forty files. Expect a new craft and path to be a project, not a folder.

## Principle

Spacecraft are simple shapes built in code and drawn far larger than life, so a new craft is modelled to be recognised, not to scale. Do not chase detail; proportions set by eye from photos are fine, and heights from `launchStackHeights` are drawing sizes, not facts.

## Decide with the owner first

- What the craft should look like. Show it in `gallery.html` first, then wire it into a flight.
- What an unflown or partly flown mission's facts can be cited to (plans and press kits are not what flew; the site's rule is that every fact is cited, so one answer is to say "planned" and cite the plan, but how the site presents a flight that has not happened is the owner's decision).
- Whether a new kind of path is worth a new phase kind, or can be drawn with the existing kinds (for example, a flyby `transfer`) with the difference said in words.

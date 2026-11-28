# New flight checklist

This file lists everything a new flight's folder holds, everything outside the folder it touches, and every rule the tests and the project hold content to. Read it when you add a flight or bring a thin one up to Apollo 11's standard, before you write any content. The short account of the folder is in [DEVELOPING.md](../../../../DEVELOPING.md) ("A mission folder"), and how facts are kept honest is in [docs/accuracy.md](../../../../docs/accuracy.md); this file adds what those two leave out.

Contents: the six files, media, draft status, outside the folder, test rules, words and sources, sky samples.

## The six files (in `src/content/missions/<id>/`)

The folder name is the id (`gemini-8`, `apollo-17`) and must equal `id` in every file.

| File         | Export                  | Type (defined in)                                                  | Notes                                                                                                                                                                                                                                                                        |
| ------------ | ----------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `story.ts`   | `story`                 | `Mission` (`src/content/types.ts`)                                 | Required: `id`, `program`, `name`, `kind: 'flight'`, `destination` ('earth-orbit' or 'moon'), `summary` (a `Fact`), `crew` (`Cited`), `accomplishments`, `chapters`, `events`. Optional: `tour` ('every-event'), `crewPhoto`, `launch`, `duration`, `callSigns`, `whereNow`. |
| `flight.ts`  | `flight`                | `FlightPlan` (`src/sim/types.ts`)                                  | `missionId`, `sky`, `ships`; optional `moonReferenceRadius`, `lunarOrbitPlane`. See `new-craft-and-paths.md`.                                                                                                                                                                |
| `vehicle.ts` | `vehicle`, `leftBehind` | `VehicleChange[]`, `LeftBehind[]` (`src/content/vehicle-types.ts`) | A change: `ship`, `at` (cited time), `label`, `layout`, `parts`; optional `motion`, `facing`. A left-behind item: `part`, `ship`, `at`, `label`. Export `leftBehind = []` if none.                                                                                           |
| `sources.ts` | `sources`               | `Record<string, Source>` (`src/content/source-types.ts`)           | Each: `title`, `publisher`, `url`, `checked` (ISO date), `use`.                                                                                                                                                                                                              |
| `summary.ts` | `summary`               | `MissionSummary` (`types.ts`)                                      | `id`, `program`, `name`, `kind`, `destination`, `blurb`, `date`, `duration`, `hasTour`, `status`. Copy values from the story; do not import it, so the mission list loads without the whole story.                                                                           |
| `index.ts`   | `bundle`                | `MissionBundle` (`src/content/missions/bundle.ts`)                 | `{ mission: story, flight, vehicle, leftBehind }`. Copy Apollo 11's.                                                                                                                                                                                                         |

`MissionEvent` fields: `id` and `title` (required), `chapter` (required, a `Chapter.id`), `elapsed` (required, `hhh:mm:ss.s`, minus sign before liftoff), `text` (required, `{ short, more? }`), `citations` (required, at least one), `view` (required: 'earth', 'moon', 'spacecraft' or 'journey'), `utc`, `discrepancy`, `photo`, `audio`, `keyMoment`, `handsOn` (all optional). `handsOn` is an extra's id (`orbit` on a liftoff, `docking` on a docking). `keyMoment` marks stops for a key-moments tour and Explore's timeline marks. `Chapter` is `{ id, title }`.

`Photo`: `src`, `width`, `height`, `alt`, `credit`, `sourceUrl`, all required. `AudioClip`: `src`, `seconds`, `transcript` (`{ speaker, words }[]`, every word spoken), `credit`, `sourceUrl`; optional `note`.

## Media

- Files go in `public/media/<id>/`. A NASA photo is named by its NASA id in lower case, `s66-25779.jpg`, `as11-40-5903.jpg`. A recording is named by its moment, `the-eagle-has-landed.mp3`.
- `src` in the content is the path under `public/` with no leading slash: `media/apollo-11/s69-39961.jpg`.
- Each story makes its photo helper in one line, `const nasaPhoto = photoFrom('<id>');`, with `photoFrom` imported from `src/content/photo.ts`. `nasaPhoto(nasaId, width, height, alt)` fills in `src`, `credit: 'NASA'` and `sourceUrl: https://images.nasa.gov/details/<id>`. Copy the line from `apollo-11/story.ts` or `gemini-8/story.ts`. Give the real pixel size of the file you saved.
- Real NASA or Smithsonian media only. No generated images (README principle).
- `src/content/credits.json` lists a `photo-<id>` entry (title, credit, sourcePageUrl, fileUrl, usage, modifications) for Apollo 11 and Gemini 8 only. Later flights have none and nothing fails, so it is optional; the card, "Tell me more" and the credits dialog already read each `Photo`'s `credit` and `sourceUrl`.

## Draft status

`status: 'draft'` in `summary.ts` keeps the flight off the published list: `src/content/missions/index.ts` shows a summary only on the dev server unless it is `'ready'` and its bundle exists. It still opens at `?mission=<id>` in dev. Start new flights as `'draft'` and flip it when the content is checked. `hasTour` is true when the story has tour stops; a test requires it to match (a flight with events and no `keyMoment` and no `tour: 'every-event'` has no stops).

## Outside the folder

`DEVELOPING.md` says nothing else needs editing. That is true for the hub, the loader and the order (found by `import.meta.glob`, sorted by `summary.date`). It is not true of the rest:

| Place                                                                                             | Needed?                                                                            | How it was checked                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/content/sources.ts`: import the flight's `sources.ts` and add it to `SOURCE_GROUPS.missions` | Required                                                                           | Test "own sources are registered in SOURCE_GROUPS" fails; a citation of an unregistered source fails the type check.                                                                                                                                         |
| `tests/utils/vars.ts` `FLIGHT_IDS` (in mission-list order)                                        | Required for the browser suite only                                                | `tests/e2e/missions.test.ts` compares it with the hub's list and fails; `npm test` does not.                                                                                                                                                                 |
| `src/content/emblems.ts` (`EMBLEMS` map, image in `public/media/extras/patches/`)                 | Optional                                                                           | Verified: `emblemFor()` returns `undefined`, and every caller handles it (`src/ui/ending.ts` shows no patch and the "flight collected" wording; `src/ui/up-next.ts` skips "collect"). Nothing throws and no test fails. Gemini 3 and 4 have none on purpose. |
| `src/extras/patches/pages.ts`: a page for the flight                                              | Optional, but if you add one its `emblem('<id>')` throws at load without an emblem | `index.ts` builds the book from `pageFor(summary.id)` and skips flights with no page.                                                                                                                                                                        |
| `src/extras/landing-sites/meta.ts` `LANDING_MISSIONS`                                             | Only for a Moon landing                                                            | Nothing else reads it; no test checks a flight against it.                                                                                                                                                                                                   |
| `docs/links.md` mission-id line, README flight list                                               | Optional                                                                           | Hand-written prose; no test reads them. Update them so they stay true.                                                                                                                                                                                       |
| `src/content/credits.json`                                                                        | Optional                                                                           | See Media.                                                                                                                                                                                                                                                   |
| `tools/sky.mjs`, `index.html`                                                                     | Not edited                                                                         | Nothing in `index.html` names a flight.                                                                                                                                                                                                                      |

These were checked on 2026-11-27 by reading `emblemFor` and each caller, `pageFor` and the book's loop, `LANDING_MISSIONS` users, and `tests/e2e/missions.test.ts`. Several unit tests name flights by id (`src/ui/hub.test.ts`, `src/app/related.test.ts`); they do not fail when you add one, but a flight placed between two they name by date can change their expected "next flight".

## What the tests enforce (`src/sim/test/all-missions.test.ts`, run by `npm test`)

Sources and citations

- Source ids are unique across shared and mission sources.
- Each mission's `sources.ts` is the group registered for it.
- Every citation in the story, flight plan and vehicle file names a registered source.

Story and events

- `story.id` equals the folder and `kind` is `'flight'`.
- Events are in time order and inside the flight path's span.
- Every event's chapter exists, every chapter has an event, event ids are unique.
- No duration of a minute or more is written in raw seconds in `short` or `more`.
- Every tour stop has a run-up of at least one story second, unless it is at the very start of the clock.

Media

- Every `photo` (and `crewPhoto`) file exists under `public/`; `crewPhoto.alt` is not empty.
- Every recording exists and has a transcript with a speaker and words on every line.

Flight path

- The plan builds, and `flight.missionId` equals the folder.
- Each ship's phases are contiguous and reported at their times.
- No jumps, no kinks where nothing fires, no sideways jog.
- Nothing goes below Earth's or the Moon's surface; the path ends where the plan says.
- No orbit is bent more than 1.5% of its rate or 2 degrees to meet published fixes (the test annotates each one over 0.1%).
- The story clock runs forward and back, no craft laps faster than the pace limits.

Vehicle

- Every change and left-behind part names a ship in the plan, at a time inside that ship's span.

Summary

- `summary.ts` exists and repeats `id`, `kind`, `name`, `program`, `destination`, `blurb` (the story summary's `short`, word for word), `date` (launch `utc`), `duration`, and `hasTour`.

Not checked by any test: `alt` on event photos, `short` length, the `credit` wording. Hold them to the rules below yourself.

## The words, the arithmetic, the sources

- `text.short`: one or two plain sentences a ten-year-old can follow. `text.more`: the fuller version behind "Tell me more".
- Write a duration of a minute or more as minutes and seconds, keeping the source's precision: "5 minutes 57.53 seconds", not "357.53 seconds" and not a rounded "5 minutes 58 seconds".
- Say what is our own arithmetic in the story's header comment. `apollo-12/story.ts` is the model: where each time comes from and its table, which source wins when two disagree (and that the `discrepancy` field gives the other value), the clock's zero ("range zero", the whole second before liftoff), and that unit conversions, Eastern times from GMT, and minutes-and-seconds rewriting are ours.
- A source goes into a `sources.ts` only after its page has been opened and says what you need. Set `checked` to the day you confirmed it, and write `use` as what the site takes from it. A document two flights cite lives in the earlier flight's folder; three or more, in the shared list in `src/content/sources.ts`.
- Cite the exact place (`locator`) and a direct `url` when it is not the source's main address.

## Sky samples: `tools/sky.mjs`

`flight.sky` needs at least two samples (Moon and Sun ecliptic longitude, and the longitude under the Moon). Print them, do not hand-write them:

`node tools/sky.mjs --launch <UTC> --end <UTC> [--zero <UTC>] [--at <UTC>]...`

`--launch` is the earliest liftoff of any ship, `--end` the landing or end of the story, `--at` adds a moment (the crew's liftoff when a target went first), `--zero` is where the mission clock reads zero if not at `--launch`. It queries JPL Horizons and prints `sky` entries with citations, ready to paste into `flight.ts`. It needs the network; run it from the repository root.

---
name: mission-authoring
description: Adds a new flight to Mission to the Moon, or brings a flight that is already there up to the standard of Apollo 11 - a guided tour that stops at every event, travels with the spacecraft, and has a card for everything the scene shows happen. Covers auditing a flight's story against what its flight data draws, researching and registering sources, writing the events, the flight plan and the vehicle file, switching the tour to every-event, and proving the result on screen. Use this whenever the owner wants to add a mission (Gemini, Apollo, Artemis or any other), says "do for this flight what we did for Apollo 11", wants a flight's tour or story converted, improved, optimised or filled in, wants events added to a flight, asks which flights are done, or asks why a tour passes something without telling it - even when they name only one flight or one moment.
allowed-tools: Read, Edit, Write, Glob, Grep, Bash(node .claude/skills/mission-authoring/scripts/*), Bash(node .claude/skills/animation-review/scripts/*), Bash(BASE=* node .claude/skills/animation-review/scripts/*), Bash(python3 .claude/skills/animation-review/scripts/*), Bash(node tools/*), Bash(npx vite --port *), Bash(npm run *), Bash(npx vitest*), TodoWrite
---

# Mission Authoring Skill - Mission to the Moon

You add a flight to the site, or bring a flight that is already there up to the standard of Apollo 11: a guided tour that stops at every event, travels with the spacecraft, and never shows something happen without a card that names it.

**Scope:** a flight's story, flight plan, vehicle file and sources, and switching its tour over. How the flight then plays on screen is `animation-review`'s job; this skill hands over to it at step 6 and does not repeat its standards. For the tests a change needs, use `test-planning`, `vitest-testing` and `e2e-testing`.

## Why this skill exists

The guided tour used to stop at about half of each flight's events, the "key moments", and changed camera view between them. In November 2026 the owner watched Apollo 11's tour beside Explore and said: "I think in an effort to make things simplier we actually made it harder to track the story. I think we should have all of the stops, but the tour stops at each one so the person can read what's going on." And: "I also really like "traveling" with the ship instead of the different views that are along the way."

Apollo 11 was rebuilt that way: 25 stops from Liftoff to Splashdown, the camera in the Ship view throughout. The owner's verdict was "I really like how apollo 11 turned out", followed by a request to do the same for the other flights and for flights not yet on the site. **Apollo 11 is the reference.** When a choice is unclear, look at what Apollo 11 does.

Three things learned in that work shape this skill:

- **The rules are general; the content is not.** No code names Apollo 11. The camera, the drawing and the tour's pacing work from any flight's data, and switching a flight over is one line. So nearly all of the work on another flight is in its content.
- **Most flights tell far less than they show.** Apollo 11 had 25 events when it was switched; most of the others had 9 or 10 until they were filled in on 2026-11-27 (12 to 30 now). A thin flight switched over as it stands shows a docking, a burn for home and an entry with no card for any of them, which is the fault the owner asked to be rid of. The gap is in the story, and the audit tool finds it before anything is recorded.
- **Passing tests are not the picture.** A Gemini flight meeting its target, two hundred laps of Earth, a spacewalk, a loop round the Moon with no orbit: each was new to the camera. When every flight's tour was recorded and reviewed frame by frame on 2026-11-27, the reviews found faults on most flights that no test had, and most of them were rules, fixed for every flight at once. Only Apollo 11 has been watched by the owner; a flight counts as done when the owner has watched it.

## What a finished flight looks like

| #   | Standard                                                                                                                                | How you know                                                                                                              |
| --- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Everything the scene shows happen has a card that names it.** A stage dropping, two craft parting, a burn, a landing: each is a stop. | The audit lists no `untold` drawn change, or each one left is explained in the report.                                    |
| 2   | **Every event is a stop, and the tour travels with the spacecraft.**                                                                    | `tour: 'every-event'` in the flight's `story.ts`.                                                                         |
| 3   | **A stop shows its event.** Where the event is something a visitor could see, the flight data has it at the event's time.               | The audit pairs the event with a drawn change; then the recording shows it under that stop's card.                        |
| 4   | **Every fact is cited, and every source was opened.** Real NASA media only. Nothing is written from memory.                             | Type checks and `npm test`; the `checked` date on each source. See [docs/accuracy.md](../../../docs/accuracy.md).         |
| 5   | **The words are plain.** `short` is one or two sentences a ten-year-old can follow; `more` is the fuller version.                       | Read them aloud. `LeveledText` in `src/content/types.ts` has the rules for durations.                                     |
| 6   | **It plays calmly on a desktop and on a phone.** Every standard in `animation-review` holds on every trip and at every stop.            | A recording of every stop on both screens, read against that skill's table.                                               |
| 7   | **The flights already done still play as they did.**                                                                                    | When a shared rule changed: fresh recordings of Apollo 11 and the other switched flights, compared with the old.          |
| 8   | **The owner has watched it.** "Better" is not acceptance.                                                                               | They said so.                                                                                                             |
| 9   | **Its path line is whole.** No line starts or ends in empty space, in the journey view and in the views of Earth and the Moon.          | The flight's tiles on `animation-review`'s path sweep (`path-sweep.sh`) show every line joined: that skill's standard 25. |

## Which job is this?

- **A flight already on the site.** Start at step 1. The flight plan and vehicle file exist and are cited, so the work is mostly events.
- **A new flight whose craft and kind of path the site already draws** (another Gemini or Apollo flight). Make the folder first, as a draft, then start at step 1: [references/new-flight-checklist.md](references/new-flight-checklist.md) lists every file, every field, what outside the folder a flight touches, and what the tests demand.
- **A new flight that needs something the site has never drawn** (a new rocket or capsule, a new kind of orbit, a mission that has not flown yet). That part is design, not conversion. Read [references/new-craft-and-paths.md](references/new-craft-and-paths.md), then stop and agree the plan with the owner before writing content: what the craft looks like, what the path can be drawn with, and what a flight that has not happened can be cited to. The site's promise is that every fact is cited and every picture is real, so a planned flight needs the owner's decision on how the site says so.

## The procedure

### 1. Audit: what the scene shows against what the cards say

```bash
node .claude/skills/mission-authoring/scripts/audit.mjs <mission-id>
node .claude/skills/mission-authoring/scripts/audit.mjs --all                # one row per flight
node .claude/skills/mission-authoring/scripts/audit.mjs <mission-id> --json  # the same facts, for a script
```

The audit needs no dev server and no browser, and takes under a second. It needs Node 22.18 or later, which runs the app's TypeScript as it is. It reads the flight as an every-event tour, whatever the flight uses today, by driving the app's real tour and clock through every stop. It prints:

- **the craft and their phases**, with times;
- **one timeline** that merges the events (`E`) with every drawn change (`D`): a change of phase on any craft, a part falling away, a craft changing shape (turning round, docking, parachutes opening), a craft appearing or ending, a stay on a surface. A line beginning `=` under an event is what is drawn at that event. A line beginning `.` is flight data there that draws nothing new;
- **`told` or `UNTOLD`** for each drawn change, with the nearest event and how far off it is, in mission time and in story seconds (the time a visitor sits through). The rule is printed in the header. It was set so that Apollo 11, the reference, comes out with every change told;
- **the words-only events**: stops where the picture does not change;
- **the tour as every-event**: each trip's length, the page turns, trips over the cap, and each stop's run-up;
- **a summary**.

Read it as a worklist:

- **`UNTOLD`** is the main list. Most are missing events. Several often belong to one event: a closing burn, an approach and a docking are one "Back together". A few are changes no visitor would notice, which you may leave and explain.
- **`told` means an event is near, not that its card names it.** The audit does not read the words. On Apollo 12 the first stage's separation counts as told because "Struck by lightning" is two minutes before it. Read down the `told` lines too, and ask whether the nearest event is about that change.
- **Words-only events** are information. A stop where the picture does not change is fine when the moment matters (a first step on the Moon), and weak when there are five in a row. Do not add flight data that is not in the sources to give a stop a picture.
- **`over cap`, `short` and short run-ups** are pacing risks to look at in the recording. A `short` trip means two events less than two story seconds apart: ask whether both deserve a stop.
- **The longest stretch with no event** is where the tour will hurry. A coast of two days with nothing to tell is honest; a stretch that hides a docking is not.
- **Flight data that looks wrong shows here first:** a part "dropped" that was only swapped for another, a lander with no phase beside the ship it leaves. Note it for step 4.
- **Every event is a key in the story clock.** Adding one stretches the clock around it, so story seconds shift and a change that was `told` can turn `UNTOLD` (or the reverse) after an edit. Run the audit again after each batch of events.
- **A change just before a stop is seen on the way to it**, under the card of the stop just left. Where it is a step of the stop it leads to (the turn before a docking, the closing burn before a meeting), leave it `UNTOLD` and make sure that stop's card names it. Apollo 11 does this with its own turnaround.
- **A stop at a part falling away rests 1.5 story seconds after it**, and one where a ship turns end for end, or undocks from a craft that goes on as its own ship, rests 2.2 (never more than six tenths of the way to the next stop), taken from the next trip; the `rests` column shows each. So a card for a part let go under a minute before another stop comes out `short`. Name the part in the neighbouring card instead (the two sections a Gemini spacecraft lets go around retrofire).
- **For that rest, the event must sit exactly on the time the flight data drops the part.** The app matches the two to a millionth of a second; the audit's `=` allows a second. A stop two-thirds of a second early shows the part still attached.
- **A burn between two orbits draws nothing new**, so an event at one is words-only however real the firing.
- **Read what is drawn at the event's own time.** The `=` line under an event is what the scene draws at its time, where the stop comes to rest. Where the card names something a `D` line just after it draws (an astronaut standing in the hatch a minute after it opens, a visitor alongside five minutes after the braking), the stop shows something else under its card and its moment plays after Next: move the event to the time the flight data uses (see Things that have gone wrong before).

Run it on `apollo-11` once to see what the reference looks like.

### 2. Research, and register the sources

Work from primary sources: the mission report, the flight journal, the press kit, NASA's own history pages. [references/new-flight-checklist.md](references/new-flight-checklist.md) says where sources are registered. Three rules, because the site's promise is that its facts are real:

- **Open the page.** A source goes in only after its page has been opened and the fact found on it; the `checked` field records when. A fact recalled from memory, however sure it feels, is not cited.
- **Read the page itself, not a summary of it.** A web fetch tool's summary of a table can be shifted by a row: on Apollo 9 and Apollo 16 it gave each time against the wrong event. Download the page with curl into a scratch directory outside the repository, read the raw text row by row, and quote the row's own words in the locator. In scanned PDFs (the Gemini mission reports, the transcripts) the text layer misreads digits, so read the page image for every number. Pages on web.archive.org need curl; the Apollo Flight Journal now lives at apollojournals.org.
- **A citation already in the flight's `flight.ts` or `vehicle.ts` may be reused** for the same moment. It gives the time and the plain name of what happened, and nothing more.
- **Keep the source's precision** and say when a number is our own arithmetic (a unit conversion, a difference of two times). Each story's header comment records these.
- **When sources disagree, say so** (`discrepancy` on the event) and do not pick one silently.

### 3. Write the event list first, and show it

Draft the list before any prose: for each event its title, mission time, one line on what happens, what the scene will show there, and its source. Put it in front of the owner before writing the full text, unless they have said to go straight through. The list is cheap to change and it is the part they care most about; forty paragraphs written for a list they would have cut are not.

What earns a stop is in [references/event-model.md](references/event-model.md), which sets Apollo 11's 25 events against what its flight data holds for each. In short:

- one event for each thing a visitor can watch happen, taken from the audit's `untold` list;
- plus the human moments worth stopping for although the picture does not change;
- and no event invented to fill a quiet stretch.

Keep `keyMoment: true` on the handful of events that mark the flight's turning points. Explore's timeline still shows them, and a flight not yet switched over still tours by them.

Then write each event: `short`, `more`, `citations`, `view`, a photo or audio clip where a real one exists. Give every event the `view` Explore should open it in; the every-event tour itself stays in the Ship view. `short` is in the present tense and `more` in the past, on every flight.

**Trim the older cards.** A card written when the flight had ten events tells several steps at once ("Leaving the Moon" going on to the docking and the burn for home). Once a step has its own stop, cut it from the older card and move its facts and citations to the new one, so each card describes its own moment and none names a moment the clock has not reached. Keep ids, times and `keyMoment` as they are.

### 4. Give each stop its picture

For each event that names something visible, the flight data must change at that time, from the same sources: a phase beginning in `flight.ts`, a part falling away or a layout changing in `vehicle.ts`. Two craft are drawn apart only while one has a `station` phase beside the other (or a `rendezvous` past `alongside`), and docked while it has a `docked` phase, so an undocking with no `station` phase after it shows nothing. [references/new-craft-and-paths.md](references/new-craft-and-paths.md) has the phase kinds.

A lander's `station` phase beside the ship it left ends where the sources say the two went their own ways: a separation burn, or, on flights where undocking and separation were one step (Apollo 14, 15, 17), the command ship's burn into its own orbit. The clock holds a parting at a calm pace for its first 40 minutes at most (`PARTING_HOLD_MAX_MISSION_SECONDS` in `src/sim/story-time.ts`), so a longer station phase needs an event at its end, or the two part with no card. Likewise it holds a final approach to a docking for its last 40 minutes at most (`APPROACH_HOLD_MAX_MISSION_SECONDS`), and the time before plays like any other stretch, so a longer final chase needs a card at the burn that starts it (Apollo 10, 16 and 17 gained one, as Apollo 9 and 15 had). A very short orbit left after a new station phase can break the tests' limit on bending an orbit to its fixes.

Run the audit again. Stop when nothing is `untold` that should be told. `npm test` builds every flight's path and will say if a phase list no longer joins up.

### 5. Switch the tour over

Add `tour: 'every-event'` to the mission in `story.ts`. That is the whole switch: `tourRules` in `src/app/tour.ts` reads it.

- Many tests use a real flight as their example, and new events or a new phase change what they see. Search `src/` and `tests/` for the flight's id before you start. A test of the key-moments style, or of one trip's arithmetic, keeps checking the same thing on a copy of the flight: with `tour: 'key-moments'`, or told with only its earlier events (`toldWith` in `src/sim/test/story-time.test.ts`; the events a flight had before 2026-11-27 are in git at commit `2af4cdc`). A test of what a visitor sees (the interface and browser tests, which mount the real flights) follows the real tour: update its counts, and check that the stop or trip it uses still exercises what its name says. Known ones: `src/app/drops.test.ts`, `src/app/related.test.ts`, `src/app/tour.test.ts`, `src/sim/test/story-time.test.ts`, `src/ui/tour-panel.test.ts`, `src/ui/interface.test.ts`, and `TOUR` in `tests/utils/vars.ts`.
- Print the pace table (`animation-review`'s `scripts/pace.mjs <mission-id>`, which needs the dev server). Look for a craft lapping its body faster than that skill allows, and for trips over the cap.

### 6. Prove it on screen

Hand over to `animation-review` and follow its procedure. In outline:

```bash
npx vite --port 5199 --strictPort
node .claude/skills/animation-review/scripts/record.mjs tour <mission-id> all --out <dir>
node .claude/skills/animation-review/scripts/record.mjs tour <mission-id> all --out <dir> --phone
```

Read every stop's report and sheets against that skill's standards, on both screens, before changing code. Then:

- **Fix by rule, not by flight.** If a Gemini rendezvous plays badly, the cause is a rule that reaches every rendezvous. A condition on a mission id is the wrong fix; there are none in the code today.
- **A changed rule reaches the flights already done.** After any change under `src/scene/`, `src/app/` or `src/sim/`, record Apollo 11 and every flight the rule reaches again (every flight's tour is every-event now), all stops, both screens, and compare with the recordings from before; `animation-review` says how to run and compare a sweep. This is slow, and it is the price of a shared rule: it is how a fix for one flight is kept from spoiling another.
- **Look at the path line as well as the motion.** `bash .claude/skills/animation-review/scripts/path-sweep.sh http://localhost:5199 <dir>` photographs every flight at the moments where a line could start or end in empty space; read the new flight's tiles against that skill's standard 25. The joins come from the flight plan's phases, not from a list of flights: a stay's laps run from its first `orbit` phase to its last, and a `transfer` phase next to it makes the way in or the way out. So a flight to the Moon needs its parking orbit written as an `orbit` phase round Earth that ends where the burn for the Moon starts, then the `burn`, then a `transfer`; and at the Moon, `orbit` phases from the end of the burn into orbit to the start of the burn for home. A coast written as anything but a `transfer` gets no join. Add a new flight to the Moon to the list in `src/scene/earth-departure.test.ts`, which checks that its way out of Earth orbit is drawn and meets the orbit.
- **A weak spot you cannot fix goes in the report**, with the stop and the sheet that shows it.

### 7. Tests and checks

`npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, and the browser suite. Content rules are enforced by `src/sim/test/all-missions.test.ts`; plan anything further with `test-planning`.

### 8. Deliver, and write down what was learned

- Deliver a flight as a short stack of pull requests, each one thing a reviewer can read: the sources and events (the words), the flight data that gives them pictures, then the switch with any rule fixes and tests. Title each by the change it makes.
- Report what was watched: which stops, on which screens, and which were not. Keep "all checks pass" apart from "it looks right". List what still looks weak, and every `untold` change you left with the reason.
- Update the table below, and add to "Things that have gone wrong before" whatever would have saved you time.
- The flight is done when the owner has watched it and said so.

## Doing several flights at once

Steps 1 to 4 for one flight touch only that flight's folder, so several flights can be written at the same time, one agent to a flight. On 2026-11-27 all twenty were done this way in an afternoon. What made it work:

- **One brief for every agent**, [references/flight-brief.md](references/flight-brief.md), plus a few lines on what the audit says about that flight. The agent edits only its flight's four files and does not commit.
- **Shared files stay with whoever is running the job:** tests, `src/sim`, `src/app`, the skill. Review each flight's report and its cards, then commit that flight's folder. Commit a flight's data change (`flight.ts`) apart from its words.
- **Start with a few flights of different shapes** and correct the brief from what they show before starting the rest. The first five showed that `short` is in the present tense, that fetch summaries of tables cannot be trusted, and that older cards needed trimming.
- **Tell running agents when a shared rule changes under them** (the 40-minute parting rule changed three flights' audits while they were being written).
- **One file with a syntax error stops every agent's tests and type check**, because the test file imports every flight. It clears when that agent finishes its edit; a check on a scratch copy of the tree works meanwhile.
- **Steps 5 to 8 are not parallel in the same way.** The switch, the tests that pinned the old tour, the recordings and any rule fix reach every flight.

## Where each flight stands

Every flight's tour stops at every event. Every one was recorded on 2026-11-27, all stops on desktop and phone, and reviewed frame by frame against Apollo 11's: Gemini 3 and 5 at build d8151e9, the other nineteen at 56836d7. "On screen" is the reviewer's verdict in a few words; only Apollo 11 has been watched by the owner, so no other flight is done (standard 8). Fixes merged after those recordings were checked on 22 trips at 0617aea, and are marked "since". `animation-review`'s Known weak spots has the numbers behind each entry. "Drawn" is the drawn changes the audit finds and "Untold" those with no event near them; each one left is explained below the table. The counts are from `audit.mjs --all` at 0617aea: run it for today's, and update this table when a flight changes or is watched.

| Flight    | Events | Drawn | Untold | On screen                                                    | Main thing left                                                                                                                                                                         |
| --------- | ------ | ----- | ------ | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apollo 11 | 25     | 30    | 0      | Accepted by the owner; recorded again, unchanged on 25 trips | The reference.                                                                                                                                                                          |
| Apollo 12 | 21     | 30    | 0      | About as calm as Apollo 11                                   | The command ship swings 20 to 38 px per 0.1 s as it fades after the undocking; both craft under the card's top edge for about 1.5 s on the trip into "Back together".                   |
| Apollo 14 | 23     | 32    | 2      | Close to Apollo 11                                           | The lander dips out and comes back 455 px away as the time-lapse before "Back together" ends; "Six tries to dock" and the next stop show no Antares. (Parachutes at splashdown: since.) |
| Apollo 15 | 29     | 33    | 1      | Nearly as calm as Apollo 11                                  | At "Worden's science orbit" the two never draw apart (a fixed 68 px gap); on a phone the spacewalk close-up is wider than the screen; the rover never drives.                           |
| Apollo 16 | 30     | 34    | 1      | As calm as Apollo 11                                         | The command ship hops about 106 px as the time-lapse starts after stop 11; the flakes and the small satellite are not drawn.                                                            |
| Apollo 17 | 27     | 32    | 1      | About as calm as Apollo 11                                   | About 7 s near still on the 17 s trip into "Back together"; dissolves dark for 0.5 to 0.7 s; on a phone the spacewalk close-up is wider than the screen.                                |
| Apollo 8  | 21     | 20    | 0      | Close to Apollo 11                                           | The lunar-orbit stops 11 to 14 look alike (words only); no recovery ship.                                                                                                               |
| Apollo 10 | 18     | 27    | 1      | Nearly as calm as Apollo 11                                  | About 8 s near still on the 16.4 s trip into "Back together", Charlie Brown off screen for its first 5.7 s; no spin at "A wild spin".                                                   |
| Apollo 13 | 21     | 18    | 1      | Not quite as calm, mostly content                            | Stops 9 to 14 look alike; the damage, the venting and the third stage's impact are not drawn. (The half-second time-lapse before "Steering by Earth": since.)                           |
| Apollo 7  | 19     | 19    | 0      | Close to Apollo 11                                           | Stops 6 to 8 look alike; no stage on screen at "Heading for the stage"; on a phone, Earth and ring with no craft for 0.6 to 0.9 s before three dissolves.                               |
| Apollo 9  | 19     | 27    | 0      | Not yet as calm                                              | The lander's stand-in cut off at the top edge by 23 to 55 px; Gumdrop never seen closing before the docking. (The swing into each spacewalk close-up: since, now a roll of about 27.)   |
| Gemini 8  | 23     | 44    | 0      | As calm as Apollo 11 but for one thing                       | After splashdown the capsule's line is a straight chord across Earth's face; no spin at "Spinning faster".                                                                              |
| Gemini 10 | 19     | 30    | 3      | As calm as Apollo 11 outside the spacewalk                   | The craft 96 px wide beside the old Agena at stops 12 to 14; the trip from stop 8 leaves the close-up for the time-lapse and comes back. (The swing into the close-up: since.)          |
| Gemini 11 | 24     | 32    | 2      | Not quite as calm (the Agena blinking: since)                | The Agena not drawn at "The second chase begins", whose card says it is far ahead; the tether not drawn.                                                                                |
| Gemini 12 | 20     | 34    | 0      | Not quite as calm (the close-up's swing: since)              | The Agena leaves 2.6 s after Next at "Leaving the Agena"; a roll of 17 to 29 degrees a second just after the cut to a close-up; the tether not drawn.                                   |
| Gemini 9A | 19     | 27    | 0      | Close to Apollo 11's calm                                    | The five meeting stops look alike; the target not seen closing in; the astronaut moves just after the clock stops at the spacewalk stops.                                               |
| Gemini 6A | 21     | 15    | 0      | As calm as Apollo 11                                         | Gemini 7 rests dim, at 55% opacity, through "Apart for the night"; not seen during the closing-in; words-only stops that show nothing new.                                              |
| Gemini 7  | 15     | 23    | 4      | Pace fine; not quite as calm ("Visitors": since)             | Going into each time-lapse the fading pair slides to the bottom edge and back, 80 to 141 px per 0.1 s; Gemini 6A fades in place as it leaves.                                           |
| Gemini 3  | 12     | 13    | 0      | Almost as calm as Apollo 11                                  | The rocket's nose cut off at the top for about 1.5 s at the first-stage stop; after splashdown a still capsule while 71 and 95 minutes run.                                             |
| Gemini 4  | 19     | 20    | 0      | Nearly as calm                                               | No craft for 0.9 s (1.2 on a phone) before the dissolve on the trip from stop 14; the spent stage never drawn. (The swing into "The hatch opens": since, now a roll of 29.)             |
| Gemini 5  | 12     | 12    | 0      | Calm in motion                                               | Stops 5 to 8 look alike; a dim picture with no craft for about a second on three of five time-lapse exits; no pod, no carrier.                                                          |
| All 21    | 437    | 552   | 16     |                                                              |                                                                                                                                                                                         |

**Path lines, checked 28 November 2026.** Every flight was photographed with `animation-review`'s `path-sweep.sh` (71 pictures), before and after the way out of the parking orbit was joined to it. Before, on all nine flights to the Moon, the trip to the Moon began in empty space while the craft was still in its parking orbit; after, it runs out of the orbit on all nine. (Apollo 8 and Apollo 12 are seen edge-on in the journey view at that moment and were judged in the Earth view.) At the Moon and at splashdown every flight's lines were joined, before and after. The twelve flights that stay in Earth orbit showed no line starting or ending in empty space. These were paused pictures on a desktop screen: the lines were not watched in motion or on a phone. Left: on Apollo 17 the way out runs a few pixels outside the ring for about a quarter of a lap before it pulls away, and Apollo 13's path still to come is drawn pale blue-green, not amber, which nobody has looked into.

### What is left untold, and why

- **The turnaround before the docking with the lander** (Apollo 10, 13, 15, 16, 17): three story seconds or a little more before the docking stop, whose card names it. Apollo 11's is the same step at 2.7 seconds.
- **The closing-in before each of Gemini 10's two meetings** (the first's terminal phase burn and the start of each rendezvous): part of the trip to each meeting's stop, which names it. (Apollo 10, 16 and 17's burns that start the final chase now have a card each.)
- **Apollo 14's small trim just after liftoff from the Moon:** twelve seconds of thrusters that a visitor will not notice.
- **Gemini 11's equipment hatch:** open for a hundredth of a story second.
- **Gemini 7:** Gemini 6A's own entry, parachutes and splashdown happen hundreds of kilometres from Gemini 7, which the tour follows. "Alone again" tells them.

### Known and left for the owner

- **Told and not drawn**, because the models have no part for them or the scene draws no such thing: Gemini 5's pod, the science bay door and the small satellite on Apollo 15 and 16, Apollo 16's flakes; the spin on Gemini 8 and Apollo 10; the tether on Gemini 11 and 12; the recovery ships, carriers and helicopters (Gemini 3 and 5, Apollo 8); Apollo 13's venting and its third stage's impact. The reviews report each as a fault.
- **Stops that look alike**: several stops, mostly in a row, with the same picture (Apollo 7's stops 6 to 8, Apollo 8's lunar-orbit stops 11 to 14, Apollo 13's 9 to 14, Gemini 5's 5 to 8, Gemini 9A's five meetings, Gemini 6A's words-only stops). Whether to cut one is the owner's call each time.
- **Gemini 11's test firing of the docked Agena** would fill a 22-hour gap, and needs new phases for the Agena.
- **Gemini 6A and 7:** no source gives the times that would divide the 37-minute closing-in the way Gemini 8's approach is divided.
- **Gemini 11:** the mission commentary has the Agena's shroud coming off about 15 minutes after its launch; `vehicle.ts` drops it when the Agena reaches orbit.

## Tools

| Tool                                                  | Use                                                                                                            |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `scripts/audit.mjs`                                   | What a flight draws against what it tells, and its tour as every-event. No server, no browser. Start here.     |
| `animation-review` (`scripts/pace.mjs`, `record.mjs`) | The pace table, and recordings of every stop with their reports and sheets. Needs the dev server on port 5199. |
| `tools/sky.mjs`                                       | Prints the Moon, Sun and Earth-turn samples a new flight's `flight.ts` needs.                                  |
| `gallery.html` on the dev server                      | Shows the spacecraft models by themselves, for a new craft.                                                    |

## Things that have gone wrong before

- **Switching a thin flight as it stands.** The switch is one line and every test passes, and the tour then flies past a docking with the card still on the launch. Audit first.
- **Trusting the count of events.** A flight with 19 events can still leave its docking untold. The audit's `untold` list is the measure, not the number.
- **Writing from memory.** A time recalled to the second is still uncited. Open the page.
- **Fixing one flight's motion in that flight.** Every round of Apollo 11's camera work that treated a problem as one moment's had to be done again as a rule.
- **Calling a flight done from its checks.** Every broken round of Apollo 11 had passed lint, types, the unit tests and the browser suite.
- **Trusting a fetch tool's summary of a table.** It gave times against the wrong rows on two flights. Read the page.
- **Leaving the old cards as they were.** New stops beside a card that still tells three steps at once make the tour repeat itself and name moments it has not reached.
- **A rule that fit Apollo 11 and not its neighbours.** Holding the clock through a whole parting suits 28 minutes beside Columbia; Apollo 16's lander waited six hours beside its ship, and the stretch played for 83 seconds. Look at what a shared rule does on the longest and oddest flight, not the reference.
- **Writing down a convention without checking it.** This skill first said `short` was in the past tense. Every flight writes it in the present.
- **Timing an event at the start of what its card names.** Gemini 7's "Visitors" rested at the braking (263:58), five minutes before station keeping began and the scene drew Gemini 6A alongside, so the card said the visitor was flying right beside them over Gemini 7 alone. Six spacewalk cards (Gemini 9A's "Out the hatch", Gemini 10's "Standing in the hatch", Gemini 11's "Riding the spacecraft's nose" and three on Gemini 12) rested at the hatch opening, a minute or more before the vehicle file has the astronaut standing or outside, so each showed an empty open hatch and its astronaut came out after Next. All seven moved to times the flights already cited (mostly the Gemini chronology's tables, as the vehicle files use them), with the earlier moment kept in the card's text and, where sources give two times, a note saying which one the stop uses. Time an event at the moment its card names, and check the shape the vehicle file has in force at that exact time (the audit's `=` line).
- **Several stops in a row that draw the same picture.** They read as one stop told several times: Apollo 7's head cold and the main engine's first two firings, Apollo 8's lunar orbit, Apollo 13's stops 9 to 14, Gemini 5's four plain stops, Gemini 9A's meetings. Cutting a stop is the owner's call each time, not the author's: say it in the report.
- **A card that names what the scene cannot draw.** A spin, a tether, a pod, a recovery ship, venting, an impact: the reviewers reported each one as a fault. Such a card may be right to keep, but say in the report that the scene does not draw it, so nobody takes it for a new fault.
- **An undocking with nothing to show.** Apollo 9, 12, 14, 15 and 17 began the lander's plan with an orbit at the undocking, so the scene had no stretch with the two side by side and the parting was not seen. A lander needs a `station` phase beside its ship after undocking (step 4).
- **A long chase with no card of its own.** Once the clock held a docking approach for its last 40 minutes only, the burn that starts the final chase on Apollo 10 and 17 played inside the time-lapse with no card, as Apollo 16's already did. A chase longer than that needs its own card at the burn (step 4).

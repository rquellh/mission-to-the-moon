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
- **Most flights tell far less than they show.** Apollo 11 had 25 events when it was switched. Most flights have 9 or 10. A thin flight switched over as it stands shows a docking, a burn for home and an entry with no card for any of them, which is the fault the owner asked to be rid of. The gap is in the story, and the audit tool finds it before anything is recorded.
- **The rules have only been watched on the flights in the table below.** A Gemini flight meeting its target, two hundred laps of Earth, a loop round the Moon with no orbit: each is new to the camera. Passing tests say the code does what it was written to do, not that it is pleasant to watch. Every flight is recorded, and the owner watches it before it counts as done.

## What a finished flight looks like

| #   | Standard                                                                                                                                | How you know                                                                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 1   | **Everything the scene shows happen has a card that names it.** A stage dropping, two craft parting, a burn, a landing: each is a stop. | The audit lists no `untold` drawn change, or each one left is explained in the report.                            |
| 2   | **Every event is a stop, and the tour travels with the spacecraft.**                                                                    | `tour: 'every-event'` in the flight's `story.ts`.                                                                 |
| 3   | **A stop shows its event.** Where the event is something a visitor could see, the flight data has it at the event's time.               | The audit pairs the event with a drawn change; then the recording shows it under that stop's card.                |
| 4   | **Every fact is cited, and every source was opened.** Real NASA media only. Nothing is written from memory.                             | Type checks and `npm test`; the `checked` date on each source. See [docs/accuracy.md](../../../docs/accuracy.md). |
| 5   | **The words are plain.** `short` is one or two sentences a ten-year-old can follow; `more` is the fuller version.                       | Read them aloud. `LeveledText` in `src/content/types.ts` has the rules for durations.                             |
| 6   | **It plays calmly on a desktop and on a phone.** Every standard in `animation-review` holds on every trip and at every stop.            | A recording of every stop on both screens, read against that skill's table.                                       |
| 7   | **The flights already done still play as they did.**                                                                                    | When a shared rule changed: fresh recordings of Apollo 11 and the other switched flights, compared with the old.  |
| 8   | **The owner has watched it.** "Better" is not acceptance.                                                                               | They said so.                                                                                                     |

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
- **A stop at a part falling away rests 1.5 story seconds after it**, taken from the next trip. So a card for a part let go under a minute before another stop comes out `short`. Name the part in the neighbouring card instead (the two sections a Gemini spacecraft lets go around retrofire).
- **For that rest, the event must sit exactly on the time the flight data drops the part.** The app matches the two to a millionth of a second; the audit's `=` allows a second. A stop two-thirds of a second early shows the part still attached.
- **A burn between two orbits draws nothing new**, so an event at one is words-only however real the firing.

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

A lander's `station` phase beside the ship it left ends where the sources say the two went their own ways: a separation burn, or, on flights where undocking and separation were one step (Apollo 14, 15, 17), the command ship's burn into its own orbit. The clock holds a parting at a calm pace for its first 40 minutes at most (`PARTING_HOLD_MAX_MISSION_SECONDS` in `src/sim/story-time.ts`), so a longer station phase needs an event at its end, or the two part with no card. A very short orbit left after a new station phase can break the tests' limit on bending an orbit to its fixes.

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
- **A changed rule reaches the flights already done.** After any change under `src/scene/`, `src/app/` or `src/sim/`, record Apollo 11 and every other flight marked switched in the table below again, all stops, both screens, and compare with the recordings from before. This is slow, and it is the price of a shared rule: it is how a fix for one flight is kept from spoiling another.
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

From the audit on 2026-11-27, after every flight's story was brought up to the standard and its tour switched. "Untold" is the number of drawn changes with no event near them; each one left is explained below the table. Run `audit.mjs --all` for today's numbers, and update this table when a flight changes or is watched.

| Flight    | Events | Untold | On screen             | What to look at when it is watched                                                                 |
| --------- | ------ | ------ | --------------------- | -------------------------------------------------------------------------------------------------- |
| Apollo 11 | 25     | 0      | Accepted by the owner | The reference.                                                                                     |
| Apollo 12 | 21     | 0      | Not yet recorded      | Intrepid beside Yankee Clipper at the undocking, which is new.                                     |
| Apollo 14 | 23     | 2      | Not yet recorded      | Antares beside Kitty Hawk for 84 minutes, held for the first 40; the stop where Kitty Hawk leaves. |
| Apollo 15 | 29     | 1      | Not yet recorded      | A three-day stay with seven words-only stops; Falcon beside Endeavour for an hour.                 |
| Apollo 16 | 29     | 3      | Not yet recorded      | Orion's six-hour wait beside Casper (096:53 to 102:30): the pair while the clock hurries.          |
| Apollo 17 | 26     | 1      | Not yet recorded      | Challenger beside America for 90 minutes; "Going separate ways".                                   |
| Apollo 8  | 21     | 0      | Not yet recorded      | Three stops in a row about leaving the third stage.                                                |
| Apollo 10 | 17     | 1      | Not yet recorded      | A lander that goes down toward the Moon and comes back without landing.                            |
| Apollo 13 | 21     | 1      | Not yet recorded      | Round the Moon with no orbit; the service module drawn damaged in place at "A loud bang".          |
| Apollo 7  | 19     | 0      | Not yet recorded      | About 160 laps of Earth; three words-only stops in a row on the second day.                        |
| Apollo 9  | 19     | 0      | Not yet recorded      | About 150 laps of Earth; Spider beside Gumdrop at the undocking.                                   |
| Gemini 8  | 23     | 0      | Not yet recorded      | A target launched before the crew; the spin slowing while the card still says it is growing.       |
| Gemini 10 | 19     | 3      | Not yet recorded      | Two targets; the closing burns before each meeting.                                                |
| Gemini 11 | 24     | 2      | Not yet recorded      | The tether, the high orbit, and a second meeting with the target.                                  |
| Gemini 12 | 20     | 0      | Not yet recorded      | The trip into "In orbit", 2.7 story seconds, is the shortest on any flight.                        |
| Gemini 9A | 19     | 0      | Not yet recorded      | Three stretches beside a target it could not dock with.                                            |
| Gemini 6A | 21     | 0      | Not yet recorded      | The closing-in on Gemini 7, drawn as one 37-minute burn; eleven words-only stops.                  |
| Gemini 7  | 15     | 4      | Not yet recorded      | About 200 laps of Earth; Gemini 6A arriving and leaving.                                           |
| Gemini 3  | 12     | 0      | Not yet recorded      | One craft, three laps of Earth.                                                                    |
| Gemini 4  | 19     | 0      | Not yet recorded      | One craft; a spacewalk.                                                                            |
| Gemini 5  | 12     | 0      | Not yet recorded      | About 120 laps of Earth; the pod it released is told and not drawn.                                |

### What is left untold, and why

- **The turnaround before the docking with the lander** (Apollo 10, 13, 15, 16, 17): three story seconds or a little more before the docking stop, whose card names it. Apollo 11's is the same step at 2.7 seconds.
- **The closing burn before a meeting** (Apollo 16's before "Back together", Gemini 10's before each Agena): part of the trip to the meeting's stop, which names it.
- **Apollo 14's small trim just after liftoff from the Moon:** twelve seconds of thrusters that a visitor will not notice.
- **Gemini 11's equipment hatch:** open for a hundredth of a story second.
- **Gemini 7:** Gemini 6A's own entry, parachutes and splashdown happen hundreds of kilometres from Gemini 7, which the tour follows. "Alone again" tells them.

### Known and left for the owner

- **Told and not drawn**, because the models have no part for them: Gemini 5's pod, the science bay door and the small satellite on Apollo 15 and 16.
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

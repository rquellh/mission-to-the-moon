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

Run it on `apollo-11` once to see what the reference looks like.

### 2. Research, and register the sources

Work from primary sources: the mission report, the flight journal, the press kit, NASA's own history pages. [references/new-flight-checklist.md](references/new-flight-checklist.md) says where sources are registered. Three rules, because the site's promise is that its facts are real:

- **Open the page.** A source goes in only after its page has been opened and the fact found on it; the `checked` field records when. A fact recalled from memory, however sure it feels, is not cited.
- **Keep the source's precision** and say when a number is our own arithmetic (a unit conversion, a difference of two times). Each story's header comment records these.
- **When sources disagree, say so** (`discrepancy` on the event) and do not pick one silently.

### 3. Write the event list first, and show it

Draft the list before any prose: for each event its title, mission time, one line on what happens, what the scene will show there, and its source. Put it in front of the owner before writing the full text, unless they have said to go straight through. The list is cheap to change and it is the part they care most about; forty paragraphs written for a list they would have cut are not.

What earns a stop is in [references/event-model.md](references/event-model.md), which sets Apollo 11's 25 events against what its flight data holds for each. In short:

- one event for each thing a visitor can watch happen, taken from the audit's `untold` list;
- plus the human moments worth stopping for although the picture does not change;
- and no event invented to fill a quiet stretch.

Keep `keyMoment: true` on the handful of events that mark the flight's turning points. Explore's timeline still shows them, and a flight not yet switched over still tours by them.

Then write each event: `short`, `more`, `citations`, `view`, a photo or audio clip where a real one exists. Give every event the `view` Explore should open it in; the every-event tour itself stays in the Ship view.

### 4. Give each stop its picture

For each event that names something visible, the flight data must change at that time, from the same sources: a phase beginning in `flight.ts`, a part falling away or a layout changing in `vehicle.ts`. Two craft are drawn apart only while one has a `station` phase beside the other (or a `rendezvous` past `alongside`), and docked while it has a `docked` phase, so an undocking with no `station` phase after it shows nothing. [references/new-craft-and-paths.md](references/new-craft-and-paths.md) has the phase kinds.

Run the audit again. Stop when nothing is `untold` that should be told. `npm test` builds every flight's path and will say if a phase list no longer joins up.

### 5. Switch the tour over

Add `tour: 'every-event'` to the mission in `story.ts`. That is the whole switch: `tourRules` in `src/app/tour.ts` reads it.

- Some tests use a flight as their example of the key-moments tour and pin its stop count (`src/ui/tour-panel.test.ts` and `src/ui/interface.test.ts` use Gemini 3; the browser tests' `TOUR.mission` in `tests/utils/vars.ts` is Gemini 6A). When you switch one of those flights, give the test a copy of the story with `tour: 'key-moments'`, as `src/app/tour.test.ts` does for Apollo 11, rather than rewriting what it checks.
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

## Where each flight stands

From the audit on 2026-11-27. "Untold" is the number of drawn changes with no event near them, so it measures how much story is missing; one missing event often accounts for two or three. The last column is from each flight's phases, with lap counts estimated from the flight's length, and has not been checked on screen. Run `audit.mjs --all` for today's numbers, and update this table when a flight is switched.

| Flight    | Events | Untold | Tour        | What it has that no switched flight has shown                            |
| --------- | ------ | ------ | ----------- | ------------------------------------------------------------------------ |
| Apollo 11 | 25     | 0      | every-event | The reference. Accepted by the owner on 2026-11-27.                      |
| Apollo 12 | 10     | 13     | key moments | The same shape as Apollo 11; two moonwalks.                              |
| Apollo 14 | 10     | 14     | key moments | The same shape as Apollo 11; two moonwalks.                              |
| Apollo 15 | 20     | 9      | key moments | A three-day stay with a rover; a spacewalk on the way home.              |
| Apollo 16 | 10     | 20     | key moments | The same, and a long wait beside the command ship before the landing.    |
| Apollo 17 | 17     | 6      | key moments | The same as Apollo 15.                                                   |
| Apollo 8  | 19     | 2      | key moments | One craft, no lander. The simplest lunar flight to switch.               |
| Apollo 10 | 10     | 6      | key moments | A lander that goes down toward the Moon and comes back without landing.  |
| Apollo 13 | 17     | 2      | key moments | Round the Moon with no orbit; events aboard a craft that looks the same. |
| Apollo 7  | 10     | 7      | key moments | About 160 laps of Earth; flying beside the spent stage.                  |
| Apollo 9  | 10     | 8      | key moments | About 150 laps of Earth; a lander flown in Earth orbit.                  |
| Gemini 8  | 19     | 2      | key moments | A target launched before the crew; docking in Earth orbit; a spin.       |
| Gemini 10 | 10     | 9      | key moments | Two targets.                                                             |
| Gemini 11 | 10     | 15     | key moments | A target, a tether, and a second meeting with the target.                |
| Gemini 12 | 10     | 9      | key moments | A target and a tether.                                                   |
| Gemini 9A | 10     | 7      | key moments | A target it could not dock with; three stretches flying beside it.       |
| Gemini 6A | 19     | 0      | key moments | Two crewed craft flying beside each other.                               |
| Gemini 7  | 10     | 8      | key moments | The same meeting from the other craft; about 200 laps of Earth.          |
| Gemini 3  | 9      | 1      | key moments | One craft, three laps of Earth.                                          |
| Gemini 4  | 18     | 0      | key moments | One craft; a spacewalk.                                                  |
| Gemini 5  | 9      | 1      | key moments | One craft; about 120 laps of Earth.                                      |

Take the nearest flight to one already done first, so each new flight brings one new thing and not five. A flight with few untold changes needs little writing and still needs every stop recorded and watched.

### Gaps in the flight data found by that audit

None of these has been looked at on screen. Each is a step 4 job for its flight.

- **Apollo 12, 14, 15, 17 (and Apollo 9):** the lander's plan begins with an `orbit` phase at the undocking. Apollo 11's begins with a `station` phase ("Beside Columbia"), which is what makes the app hold on the two craft side by side at "Eagle undocks". Without it the undocking stop shows no parting.
- **Apollo 16:** the lander has a `station` phase beside the command ship, but no event where it ends.
- **Apollo 13:** when the oxygen tank fails, `vehicle.ts` swaps the service module for a damaged one. The app reads that as the service module falling away, so an every-event tour would rest for a dropped part at "A loud bang", and the scene may draw a service module drifting off.
- **Gemini 6A and 7:** the whole closing-in on the other craft is one burn of about 37 minutes (reported by the audit's author from the phases; not looked at further).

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

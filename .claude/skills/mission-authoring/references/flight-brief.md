# Brief for an agent: bring one flight's story up to Apollo 11's standard

This is the brief given to each agent when several flights are done at once, one agent to a flight (see "Doing several flights at once" in SKILL.md). The orchestrator fills in the repository path and a scratch directory, names the flight in the prompt, and adds what the audit says about that flight. It was used on all twenty flights on 2026-11-27.

---

You are bringing one flight of the "Mission to the Moon" site (a static Vite + TypeScript + three.js tour of Gemini and Apollo flights) up to the standard of its reference flight, Apollo 11, by following a project skill. Your prompt names your flight's id; it is written `<id>` below.

Repository: `<repository path>`. Run every command from this directory. Do not cd anywhere else.

## Your files, and the only files you may edit

- src/content/missions/`<id>`/story.ts
- src/content/missions/`<id>`/flight.ts
- src/content/missions/`<id>`/vehicle.ts
- src/content/missions/`<id>`/sources.ts

Other agents are editing other flights' folders in this same working tree right now. Do not edit or format anything outside your folder. Do not run git add, commit, stash, checkout or reset. Do not start a dev server. Do not run `npm install` or `npm ci`.

## Read first

1. .claude/skills/mission-authoring/SKILL.md (the procedure; you do steps 1 to 4 only)
2. .claude/skills/mission-authoring/references/event-model.md
3. .claude/skills/mission-authoring/references/new-flight-checklist.md (sections "What the tests enforce" and "The words, the arithmetic, the sources")
4. .claude/skills/mission-authoring/references/new-craft-and-paths.md (sections "Phase kinds" and "Tying a second craft to the first"), if your flight has more than one craft
5. docs/accuracy.md
6. The events in src/content/missions/apollo-11/story.ts (the model for wording and for which moments earn a stop). For a Gemini flight, also the events in src/content/missions/gemini-8/story.ts. Then your own flight's four files, including the header comment of its story.ts.

## The job

- Step 1. Run `node .claude/skills/mission-authoring/scripts/audit.mjs <id>`, and once on `apollo-11` to see the reference. Keep the "before" summary numbers.
- Steps 2 and 3. Write the events that are missing, so that every drawn change a visitor would notice has an event that names it. The owner has said to go straight through, so do not wait for approval of the event list; put the list in your report instead. Read the `told` lines as well as the `UNTOLD` ones: where the nearest event is not about that change, the change needs its own event. Do not remove existing events and do not change their ids (tests and links use them). Do not rewrite existing events except where a time must be aligned, or to trim them as the next point says.
- Trim existing cards that now repeat a new card. A card written when the flight had fewer events may tell several steps at once (a liftoff card whose text goes on to the docking and the burn for home). A card should describe its own moment and not name moments the clock has not reached. So where an existing event's `short` or `more` tells a step that now has its own stop, cut that part back, moving any fact and its citation to the new card if it is not already there. Keep the event's id, time, view and `keyMoment` as they are, keep every remaining sentence backed by a citation still on the event, and do not change text that is about the event's own moment. List each trimmed card in your report with its `short` before and after.
- Step 4. Where an event names something visible and the flight data does not draw it at that time, fix the flight data, from sources.
- Do NOT do step 5. Do not add `tour: 'every-event'`. The orchestrator does that after review. The audit reads the flight as an every-event tour whatever the file says.
- No new photos or audio in this pass. Do not add `keyMoment` to new events, and do not change which existing events have it.
- Each new event becomes a key in the story clock, so the audit's story seconds shift as you add events. Run the audit again after each batch.
- Several untold changes often belong to one event: a closing burn, an approach and a docking are one stop, not three. Do not split a moment to make more stops (the audit marks two events under two story seconds apart as `short`), and do not fill a quiet stretch.
- Where Apollo 11 has the same moment, follow how it divides it. After the burn for the Moon it has two events, "Turning around to dock with Eagle" and "Pulling Eagle free", because its vehicle file draws two changes.

## Facts

The site's promise is that every fact is cited and every source was opened. This matters more than anything else in this job.

- Every new event's time and facts need citations to sources registered in your flight's sources.ts, or in the shared list in src/content/sources.ts (read only for you).
- You may reuse a citation that already stands in your flight's flight.ts or vehicle.ts for the same moment: copy its source id and locator. It was checked when it was added. That gives you the time and the plain name of what happened.
- Anything beyond that (who did what, a number, a quote, a reason) goes in only if you opened the page in this session and found it there. Use your web tools on primary sources: the mission report, Apollo by the Numbers, the Apollo Flight Journal and Lunar Surface Journal, the Gemini program mission reports, NASA's Gemini history "On the Shoulders of Titans", NASA history pages. Never write a fact from memory, however sure it feels. If you cannot verify something, leave it out and keep the text shorter. `more` is optional; a short honest text beats a fuller uncited one.
- **The web fetch tool's summary of a table can be shifted by a row.** An agent on another flight found the fetch tool's summary of the Apollo by the Numbers timeline gave each time against the wrong row. Before you cite any time or number from a table, check it against the page itself: download the page with curl into its own new directory under `<scratch directory>`/pages/`<id>`/ (not inside the repository) and read the raw text, or read the PDF page itself, and quote the row's own words in the locator. Say in your report how each table value was checked.
- If your web tools are unavailable or refused, do not work around it. Reuse existing citations only, keep the text to what those citations support, and say so in your report.
- A new source goes in your sources.ts with `title`, `publisher`, `url`, `checked` set to today's date and `use`, under an id that starts with your flight's id so it cannot collide with another flight's. Your sources.ts is already registered; you do not need to touch src/content/sources.ts.
- An event's `elapsed` is the flight data's time for the same moment, from the same source, so the stop rests on what the scene shows. If the story's source and the flight data disagree by a few seconds, use one for both and state the other in `discrepancy`.
- Durations of a minute or more are written as minutes and seconds with the source's precision. Record any arithmetic of your own in the story.ts header comment, as it already does.

## Words

- Title: a few plain words, as you would say it to a child ("Pulling Eagle free", not "LM extraction").
- `short`: one or two plain sentences a ten-year-old can follow, in the present tense, as if the visitor is watching it happen ("The rocket's giant first stage shuts down and falls away"). It should make sense to someone who read only the stop before.
- `more`: in the past tense; who did what and the numbers, with the source's precision.
- Sound like the flight's existing events and like Apollo 11's. Where another flight has the same moment, its wording is a fair starting point; the numbers are your flight's own.
- Fields: `id` (kebab-case, unique), `title`, `chapter` (an existing chapter id; add a chapter only if none fits), `elapsed`, `utc` where the flight's other events carry one, `text`, `citations`, `view` ('earth', 'moon', 'spacecraft' or 'journey': the view Explore should open the event in; copy what neighbouring events of the same kind use).

## Checks before you finish

- `node .claude/skills/mission-authoring/scripts/audit.mjs <id>`: nothing UNTOLD that a visitor would notice (explain each one you leave), no trip marked `short`, no short run-up.
- `npx vitest run src/sim/test/all-missions.test.ts -t "<id>:"` passes.
- `npm run typecheck`: no errors in your folder. Errors in other flights' folders are other agents' work in progress; ignore them.
- `npx oxfmt src/content/missions/<id>/*.ts`, then `npx oxlint src/content/missions/<id>`.
- Some tests elsewhere use a real flight as their example and pin its events (for example src/app/drops.test.ts lists the events at which a flight lets go of a part). Search `src/` and `tests/` for test files that name your flight's id, run the unit-test ones with `npx vitest run <files>`, and report any that your new events break, with the failing expectation. Do not edit them: they belong to the orchestrator.

## Report back

Concise; no file dumps; about 400 words plus the table.

1. Audit before and after: events, drawn, told, untold, words-only.
2. A table of the new events: id | title | elapsed | what the scene shows there | source id and locator | "reused citation" or "page opened".
3. Flight-data changes: file:line, what changed, the source.
4. Sources added and pages you opened: the url and what you found on it.
5. Untold changes you left and why; `told` lines whose nearest event still does not name them.
6. Facts you wanted and could not verify, and so left out.
7. Anything that needs a file outside your folder.
8. Where the skill's instructions were unclear, wrong, or cost you time.

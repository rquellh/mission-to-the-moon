# What earns a stop: Apollo 11's events as the model

Read this at step 3 of the procedure, before drafting a flight's event list. It sets Apollo 11's 25 events against what its flight data holds for each, so you can see which kinds of moment the reference stops at, and it says how to choose and word events for another flight.

Apollo 11's story is `src/content/missions/apollo-11/story.ts`. Its flight data is `flight.ts` and `vehicle.ts` beside it. Run the audit on `apollo-11` to see the pairing with today's times.

## The pattern

| Kind of moment                                | Apollo 11's stops                                                                                        | What the flight data holds there                                                |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| The launch                                    | Liftoff                                                                                                  | The first ascent phase begins.                                                  |
| A part falls away                             | First stage separates; Letting Eagle go; Letting go of the service module                                | A change in `vehicle.ts` that drops a part.                                     |
| Arriving in an orbit                          | In orbit around Earth; Into orbit around the Moon                                                        | An orbit phase begins.                                                          |
| A burn that changes where the craft is going  | Burn toward the Moon; A small course correction; Heading home                                            | A burn phase.                                                                   |
| Two craft come together or part               | Turning around to dock with Eagle; Pulling Eagle free; Eagle undocks; Back together                      | A layout change in `vehicle.ts`, or a `docked` phase meeting a `station` phase. |
| Going down, landing, and going up             | Powered descent begins; The Eagle has landed; Liftoff from the Moon                                      | A descent phase begins; a surface phase begins; an ascent phase begins.         |
| Something aboard that the picture cannot show | Computer alarms                                                                                          | Nothing. A words-only stop, kept because the story turns on it.                 |
| Time on the surface                           | First step on the Moon; Aldrin joins Armstrong; Planting the flag; Setting up experiments; Moonwalk ends | One surface phase. Nothing new is drawn; the tour turns the page between them.  |
| Coming home                                   | Entering the atmosphere; Parachutes open; Splashdown                                                     | The entry phase begins; parachute parts appear; the path ends.                  |

Twenty of the 25 stops have something drawn at them. Five are on the surface and one is the alarms.

## Choosing events for another flight

Start from the audit's `untold` list. For each drawn change ask what a visitor watching would want to be told at that moment, and give it an event if the answer is more than nothing.

- **Tell each visible step once.** A docking after the burn for the Moon is two visible steps on Apollo 11 (turning round and docking, then pulling the lander free), because the vehicle file draws two. If a flight's data draws it as one, one event is right.
- **Add the human moments**, as Apollo 11 does on the surface and with the alarms: a spacewalk, a first, something going wrong. They are why people come. They need a source like everything else.
- **Do not fill a quiet stretch.** A three-day coast with one course correction has one event. The tour hurries through the rest, which is honest.
- **Do not split a moment to make more stops.** Two events within seconds of each other give a trip too short to watch (the audit marks it `short`). Apollo 11's descent has two stops a few minutes apart and that is about as close as reads well.
- **Flights differ.** A Gemini flight has no landing and may have three meetings with a target; an Apollo 13 has events aboard a craft that looks the same before and after. Follow the flight, not Apollo 11's list.

Events on the surface are a known weak spot of the reference: the picture is the lander standing still for five stops. More surface events are welcome where the sources have them, but say in the report that they are words-only.

## Wording

- The title names what happens in a few plain words, as the owner would say it to a child: "Pulling Eagle free", not "LM extraction". It is what the card shows and what the tour's counter leads with.
- `short` is one or two plain sentences a ten-year-old can follow. It should make sense to someone who read only the stop before.
- `more` is the fuller version: who did what, the numbers with the source's precision, what was at stake.
- `short` is in the present tense, as if the visitor is watching it happen ("The rocket's giant first stage shuts down and falls away"). `more` is in the past tense. Every flight does this.
- Where another flight has the same moment (a first stage separating, reaching orbit), its wording is a fair starting point; the numbers are the flight's own.
- Write what happened, and leave out what it meant for history unless a source says it.
- Read Apollo 11's events and two or three of the flight's own before writing new ones, so the new ones sound like their neighbours.

## Times

An event's `elapsed` is the mission time of the thing the scene shows, from a source, so that the stop rests on it. Where the story's time and the flight data's time for the same moment come from different sources and differ by a few seconds, use one for both and note the other in `discrepancy`: a stop whose picture changes three seconds before its card's time looks like a fault.

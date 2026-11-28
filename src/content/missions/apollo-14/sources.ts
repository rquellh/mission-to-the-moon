import type { Source } from '../../source-types.ts';

/** Sources cited only by Apollo 14. */
export const sources = {
  'apollo-14-mission-report': {
    title: 'Apollo 14 Mission Report (MSC-04112)',
    publisher:
      "NASA Manned Spacecraft Center (NASA's own copy, as saved by the Internet Archive; NASA's link to it no longer works)",
    url: 'https://web.archive.org/web/20251201235420/https://www.nasa.gov/wp-content/uploads/static/history/alsj/a14/A14MRntrs.pdf',
    checked: '2026-11-27',
    use: "Apollo 14 event times (Table 6-I, Sequence of Events), where the spacecraft was at each burn over the Moon and at entry (Table 6-III, Trajectory Parameters), the clock update during the flight, the hybrid path to the Moon, the landing and splashdown points, and the crew's account of the checks in Earth orbit, the burn toward the Moon, the docking attempts, watching the third stage after the extraction, the landing radar during the descent, and the landing; the abort signal in the lunar module's computer and the work-around (Sections 8.6, 11.0 and 14.2.2); Antares' deorbit and crash (Section 6.2.4); and the command module's separation from the service module before entry and where the service module should have come down (Sections 6.3 and 6.4).",
  },
  'nasa-apollo-14-mission': {
    title: 'Apollo 14',
    publisher: 'NASA',
    url: 'https://www.nasa.gov/mission/apollo-14/',
    checked: '2026-11-19',
    use: 'Apollo 14 overview and crew biographies: Alan Shepard as the first American in space, on May 5, 1961, in Freedom 7.',
  },
  'nasm-apollo-14-command-module': {
    title: 'Command Module, Apollo 14',
    publisher: 'Smithsonian National Air and Space Museum',
    url: 'https://airandspace.si.edu/collection-objects/command-module-apollo-14/nasm_A19750212000',
    checked: '2026-11-19',
    use: 'That the Smithsonian holds the Apollo 14 command module Kitty Hawk (transferred from NASA in 1974) and that it is on loan or in storage, not on display at the museum itself.',
  },
  'apollo-14-cm-onboard-transcription': {
    title:
      'Apollo 14 Onboard Voice Transcription, Recorded on the Command Module Onboard Recorder Data Storage Equipment (March 1971)',
    publisher:
      "NASA Manned Spacecraft Center (listed on NASA's Mission Transcripts page, https://www.nasa.gov/history/mission-transcripts-mercury-gemini-and-apollo/)",
    url: 'https://www.nasa.gov/wp-content/uploads/2026/01/as14-cm.pdf',
    checked: '2026-11-27',
    use: "The crew's words recorded aboard the command module, timed in true mission-elapsed time (days, hours, minutes, seconds). Used for Shepard's call as the drogue parachutes opened, and for when the crew saw the main parachutes open and Roosa's words then.",
  },
  'apollo-14-flight-journal': {
    title: 'Apollo 14 Flight Journal',
    publisher:
      'Apollo Flight Journal (W. David Woods, Ben Feist, Ronald Hansen, and Johannes Kemppanen), apollojournals.org; corrected NASA transcripts with commentary',
    url: 'https://apollojournals.org/afj/ap14fj/index.html',
    checked: '2026-11-27',
    use: "The crew's and Mission Control's words, with commentary: Roosa separating Kitty Hawk from the third stage and the calls as it turned around and slid back in toward Antares; Roosa seeing the third stage move away; the two craft flying close together after undocking until Kitty Hawk's circularization burn; the calls at the docking in lunar orbit; and Mission Control's report of the seismometers after Antares' crash. From 54:53:36 on, its times include the 40-minute 2.90-second clock update.",
  },
} as const satisfies Record<string, Source>;

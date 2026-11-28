import type { Source } from '../../source-types.ts';

/** Sources cited only by Apollo 12. */
export const sources = {
  'apollo-12-mission-report': {
    title: 'Apollo 12 Mission Report (MSC-01855)',
    publisher:
      "NASA Manned Spacecraft Center (NASA's own copy, as saved by the Internet Archive; NASA's link to it no longer works)",
    url: 'https://web.archive.org/web/20251203061616/https://www.nasa.gov/wp-content/uploads/static/history/alsj/a12/A12_MissionReport.pdf',
    checked: '2026-11-19',
    use: "Apollo 12 event times (Table 5-I, Sequence of Events), where the spacecraft was at each burn over Earth or the Moon (Table 5-III, Trajectory Parameters), the orbit after each lunar burn (Table 5-VI), the entry interface (Table 5-IX), the landing point, the lightning strikes and their effects (Section 14.1.3), and the crew's report of the Surveyor 3 visit.",
  },
  'nasa-apollo-12-pinpoint-mission': {
    title: 'Apollo 12: The Pinpoint Mission',
    publisher: 'NASA',
    url: 'https://www.nasa.gov/missions/apollo/apollo-12-the-pinpoint-mission/',
    checked: '2026-11-19',
    use: "The far-side lunar orbit insertion, Conrad's hand-steered last 500 feet of the landing, why parts of Surveyor 3 were brought back, and how long the seismometer felt the ascent stage's impact. Its times are rounded and are not used.",
  },
  'nasm-apollo-12-command-module': {
    title: 'Command Module, Apollo 12',
    publisher: 'Smithsonian National Air and Space Museum',
    url: 'https://airandspace.si.edu/collection-objects/command-module-apollo-12/nasm_A19730364000',
    checked: '2026-11-19',
    use: "The Apollo 12 command module as the Smithsonian's object (transferred from NASA in 1973), on loan or in storage rather than on display at the museum itself.",
  },
  'apollo-12-technical-transcript': {
    title: 'Apollo 12 Technical Air-to-Ground Voice Transcription, November 1969',
    publisher:
      "NASA Manned Spacecraft Center, prepared for the Apollo Spacecraft Program Office (a scan with a text layer, listed on NASA's Mission Transcripts page, https://www.nasa.gov/history/mission-transcripts-mercury-gemini-and-apollo/)",
    url: 'https://www.nasa.gov/wp-content/uploads/2026/01/as12-tec.pdf',
    checked: '2026-11-27',
    use: "The words of Conrad's remark about the lightning and Mission Control's answer, heard in NASA's recording of them; Conrad's call as Yankee Clipper turned toward Intrepid on the way out, and as it came out from behind the Moon after the burn for home; and the crew's calls as the parachutes opened. Its times are days, hours, minutes and seconds from range zero: 00 00 03 17 is 0:03:17.",
  },
  'apollo-12-nasa-return-to-the-moon': {
    title: '50 Years Ago: Return to the Moon',
    publisher: 'NASA Johnson Space Center (John Uri)',
    url: 'https://www.nasa.gov/history/50-years-ago-return-to-the-moon/',
    checked: '2026-11-27',
    use: 'Richard Gordon turning Yankee Clipper around and guiding it to a docking with Intrepid, the crew pressurizing Intrepid, and Gordon backing away from the third stage to pull Intrepid free, which the third stage then moved away from.',
  },
  'apollo-12-nasa-journey-home': {
    title: '50 Years Ago: Apollo 12 – The Journey Home',
    publisher: 'NASA Johnson Space Center (John Uri)',
    url: 'https://www.nasa.gov/history/50-years-ago-apollo-12-the-journey-home/',
    checked: '2026-11-27',
    use: "Gordon's television of the docking in lunar orbit; Conrad and Bean taking off their spacesuits in Intrepid to keep Moon dust out of Yankee Clipper, and Gordon putting unneeded items in Intrepid to be cast off with it; the photography of possible landing sites on the last day in lunar orbit; and the burn for home behind the Moon on the 45th revolution.",
  },
  'apollo-12-nasa-three-more-like-before': {
    title: '50 Years Ago: "Three More Like Before" – The Recovery of Apollo 12',
    publisher: 'NASA Johnson Space Center (John Uri)',
    url: 'https://www.nasa.gov/history/50-years-ago-three-more-like-before-the-recovery-of-apollo-12/',
    checked: '2026-11-27',
    use: "How high the spacecraft was when the command module let go of the service module and turned its heat shield forward, the radio blackout during entry, and the heights at which the drogue and main parachutes opened and the main parachutes' size.",
  },
} as const satisfies Record<string, Source>;

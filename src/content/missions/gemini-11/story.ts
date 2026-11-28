/**
 * Gemini 11 (NASA wrote it "Gemini XI"): rendezvous and docking on the first
 * orbit, a record-high orbit, and a tether between two spacecraft,
 * September 12-15, 1966.
 *
 * NASA's mission report for this flight was not found. Event times come
 * from, in the order we follow them: Appendix 1 of the Gemini chronology
 * (SP-4002; Tables A, B and D) and its September 12, 1966 entry; the
 * Gemini XI voice transcript (air-to-ground and onboard), whose times are
 * ground elapsed time; Summary of Rendezvous Operations in the Gemini
 * Summary Conference (SP-138); and NASA's public affairs mission commentary.
 * NSSDCA, NASA's Gemini XI page, NASA's 55-years article, the Smithsonian,
 * and On the Shoulders of Titans (SP-4203) fill in the story. Where they
 * disagree, the `discrepancy` field says what each gives and which we
 * follow.
 *
 * The voice transcript marks each line with a letter and prints no key for
 * them: CC for the ground's capsule communicator, and C and P for the crew.
 * We read C as the command pilot, Conrad, and P as the pilot, Gordon: the
 * lines Gordon spoke opening his hatch for the spacewalk ("Hatch is open,"
 * 24:02:47) and his remark that riding the Agena's engine was "the biggest
 * thrill we've had all day" (04:38:02), which On the Shoulders of Titans
 * gives to Gordon (page 360), are marked P, and Conrad's "We are docked"
 * (01:34:17), which that book gives to Conrad (page 359), is marked C.
 *
 * Elapsed times are ground elapsed time (g.e.t.), counted from Gemini XI's
 * lift-off at 14:42:26.546 UT (NSSDCA; 9:42:26 a.m. e.s.t. in Appendix 1 of
 * the chronology). Where a source gives a time only to the minute, seconds
 * are written as 00, the citation says so, and the text says "about".
 *
 * The Agena was launched first, at 8:05:01.725 a.m. e.s.t. (Appendix 1,
 * Table B), 13:05:01.725 UT (NSSDCA). Its time on the mission clock,
 * -001:37:24.821, is our subtraction of the two lift-off times.
 *
 * Universal times are given only where a source states them, or states an
 * Eastern Standard Time that we convert (plus 5 hours, our arithmetic).
 * Where a discrepancy sets an Eastern Standard Time from NSSDCA against the
 * mission clock, the mission time is our subtraction of the 9:42:26.546 a.m.
 * lift-off.
 *
 * Each stop rests where the flight path (flight.ts, vehicle.ts) draws its
 * moment, from the same citation. Two of those are our arithmetic or a
 * "by then": the Agena reaching orbit, -001:29:47, is the commentator's call
 * 7 minutes 38 seconds after its lift-off, which we subtract from Gemini
 * XI's lift-off and write to the second; and the farewell to the Agena,
 * 067:07:45, is the first moment the transcript shows the crew's separation
 * burn had been made (its own time was not logged).
 *
 * The crew's "PQI" readings (01:30:06, 66:39) are read as the maneuvering
 * fuel left, because On the Shoulders of Titans gives the 56 percent the
 * pilot read at 01:30:06 as "56 percent of their maneuvering fuel" (our
 * reading).
 *
 * Unit conversions in the text (nautical miles to miles and kilometers,
 * kilometers to miles, feet to meters, feet per second to meters per second,
 * meters to feet) are our arithmetic on the cited values (1 nautical mile =
 * 1.852 km = 1.15078 miles; 1 foot = 0.3048 m).
 *
 * The flight path itself (orbits, burns, splashdown point) is described in
 * flight.ts, not here.
 */
import type { Citation, Mission, Photo } from '../../types.ts';

/* ------------------------------------------------------------------ */
/* Source pages                                                        */
/* ------------------------------------------------------------------ */

const CHRONOLOGY_1966 = 'https://www.nasa.gov/history/SP-4002/p3b.htm';
const CHRONOLOGY_TABLE_A = 'https://www.nasa.gov/history/SP-4002/app1a.htm';
const CHRONOLOGY_TABLE_B = 'https://www.nasa.gov/history/SP-4002/app1b.htm';
const CHRONOLOGY_TABLE_D = 'https://www.nasa.gov/history/SP-4002/app1d.htm';
const NMC_GEMINI = 'https://nssdc.gsfc.nasa.gov/nmc/spacecraft/display.action?id=1966-081A';
const NMC_AGENA = 'https://nssdc.gsfc.nasa.gov/nmc/spacecraft/display.action?id=1966-080A';
const TRANSCRIPT = 'https://www.nasa.gov/wp-content/uploads/2026/01/gt11-tec.pdf';
const COMMENTARY = 'https://www.nasa.gov/wp-content/uploads/2026/01/gt11-pao.pdf';
const RENDEZVOUS_PAPER =
  'https://ntrs.nasa.gov/api/citations/19680005473/downloads/19680005473.pdf';

/** An entry of Project Gemini: A Chronology, Part III (B), 1966. */
function chronology(date: string, quote: string): Citation {
  return {
    source: 'gemini-chronology',
    locator: `Part III (B), ${date}: "${quote}"`,
    url: CHRONOLOGY_1966,
  };
}

/** The chronology's September 12, 1966 entry, on the Gemini XI mission, with an optional note of ours. */
function mission(quote: string, note?: string): Citation {
  const citation = chronology('September 12, 1966', quote);
  return note ? { ...citation, locator: `${citation.locator} (${note})` } : citation;
}

/** Appendix 1 of the chronology: Table A (General), B (Orbital Operations), or D (Extravehicular Activity). */
function chronologyTable(table: 'A' | 'B' | 'D', rows: string): Citation {
  const name = {
    A: 'General',
    B: 'Orbital Operations',
    D: 'Extravehicular Activity on Gemini Missions',
  }[table];
  const url = { A: CHRONOLOGY_TABLE_A, B: CHRONOLOGY_TABLE_B, D: CHRONOLOGY_TABLE_D }[table];
  return {
    source: 'gemini-chronology',
    locator: `Appendix 1, Table ${table} (${name}), Gemini XI: ${rows}`,
    url,
  };
}

/** An NSSDCA Master Catalog page: Gemini 11 or its Agena target. */
function nmc(page: 'gemini' | 'agena', section: string): Citation {
  return page === 'gemini'
    ? {
        source: 'nssdca-master-catalog',
        locator: `"Gemini 11" (1966-081A), ${section}`,
        url: NMC_GEMINI,
      }
    : {
        source: 'nssdca-master-catalog',
        locator: `"Gemini 11 Target" (1966-080A), ${section}`,
        url: NMC_AGENA,
      };
}

/** The transcript's printed page: one less than the PDF page up to PDF page 20, the same from PDF page 21 on. */
function transcriptPage(pdfPage: number): string {
  return pdfPage <= 20
    ? `page ${pdfPage - 1}, PDF page ${pdfPage}`
    : `page ${pdfPage}, PDF page ${pdfPage}`;
}

/** A line of the Gemini XI voice transcript: its time as printed, the speaker, the words, and an optional note of ours. */
function voice(
  time: string,
  speaker: string,
  words: string,
  pdfPage: number,
  note?: string,
): Citation {
  return {
    source: 'gemini-11-voice-transcript',
    locator: `${time} g.e.t. (${transcriptPage(pdfPage)}), ${speaker}: "${words}"${note ? ` (${note})` : ''}`,
    url: TRANSCRIPT,
  };
}

/** A page of the public affairs mission commentary, with an optional note of ours. */
function commentary(
  tape: number,
  page: number,
  pdfPage: number,
  quote: string,
  note?: string,
): Citation {
  return {
    source: 'gemini-11-mission-commentary',
    locator: `Tape ${tape}, page ${page} (PDF page ${pdfPage}): "${quote}"${note ? ` (${note})` : ''}`,
    url: COMMENTARY,
  };
}

/** Summary of Rendezvous Operations (Gemini Summary Conference, SP-138). */
function rendezvousPaper(locator: string): Citation {
  return { source: 'gemini-rendezvous-summary', locator, url: RENDEZVOUS_PAPER };
}

/** On the Shoulders of Titans, chapter XV, "The Final Curtain" (PDF page = printed page + 21). */
function titans(page: number, quote: string): Citation {
  return {
    source: 'on-the-shoulders-of-titans',
    locator: `Chapter XV, "The Final Curtain", page ${page} (PDF page ${page + 21}): ${quote}`,
  };
}

/** NASA's Gemini XI mission page. */
function nasaMission(section: string): Citation {
  return { source: 'nasa-gemini-11-mission', locator: section };
}

/** NASA's article "55 Years Ago: Gemini XI Achieves One-Orbit Rendezvous, Record Altitude". */
function fiftyFive(section: string): Citation {
  return { source: 'nasa-gemini-11-55-years', locator: section };
}

/** The Smithsonian's page for the Gemini XI capsule. */
function nasm(section: string): Citation {
  return { source: 'nasm-gemini-11-capsule', locator: section };
}

/** A photo from the NASA Image and Video Library, saved under public/media/gemini-11/. */
function nasaPhoto(nasaId: string, width: number, height: number, alt: string): Photo {
  return {
    src: `media/gemini-11/${nasaId.toLowerCase()}.jpg`,
    width,
    height,
    alt,
    credit: 'NASA',
    sourceUrl: `https://images.nasa.gov/details/${nasaId}`,
  };
}

/** NSSDCA's description of the Gemini spacecraft and how it came home (the "Spacecraft and Subsystems" and "Reentry" sections). */
function nmcCraft(section: 'Spacecraft and Subsystems' | 'Reentry', quote: string): Citation {
  return nmc('gemini', `${section}: "${quote}"`);
}

/** How the crew's "PQI" figures are read in the text: the transcript's PQI against the book's fuel. */
const PQI_READING = titans(
  359,
  '"they still had 56 percent of their maneuvering fuel" (at the rendezvous, when the voice transcript has the pilot reading "PQI is 56 percent" at 01:30:06; so we read PQI, the propellant quantity indicator, as the maneuvering fuel left: our reading)',
);

const HIGH_POINT_DISCREPANCY =
  "For the orbit's high point, the chronology's September 12 entry gives 741 nautical miles; NSSDCA gives 1,374.1 km and NASA's Gemini XI page 1,374 km (742 nautical miles, our conversion); in the voice transcript the ground gives the orbit as \"156 by 742\" at 41:05:16 (page 129); NASA's 55-years article gives 853 miles. We follow Appendix 1 of the chronology (Tables A and B), 739.2 nautical miles.";

/* ------------------------------------------------------------------ */
/* The mission                                                         */
/* ------------------------------------------------------------------ */

export const story: Mission = {
  id: 'gemini-11',
  program: 'gemini',
  name: 'Gemini 11',
  kind: 'flight',
  destination: 'earth-orbit',
  tour: 'every-event',

  summary: {
    text: {
      short:
        "In September 1966, Gemini 11 caught and docked with its Agena target on its very first trip around Earth. Then Pete Conrad and Dick Gordon used the Agena's engine to fly higher than any crew had gone before.",
      more: "Gemini 11 lifted off from Cape Kennedy, Florida, on September 12, 1966, 1 hour 37 minutes after its target, an uncrewed Agena rocket. Conrad and Gordon docked with it 1 hour 34 minutes after liftoff. On the second day Gordon went outside to tie a tether between the two spacecraft, but the work wore him out, and he came back in after 33 minutes. On the third day the Agena's engine boosted them to 739.2 nautical miles (851 miles) above Earth. Then they flew tied to the Agena by the tether, met it once more, and let the computer steer them home to a splashdown in the Atlantic Ocean, 71 hours 17 minutes 8 seconds after liftoff.",
    },
    citations: [
      mission(
        'The primary objective of the Gemini XI mission was to rendezvous with the Gemini Agena target vehicle (GATV) during the first revolution and dock.',
      ),
      chronologyTable(
        'A',
        '"G.E.T. to touchdown" row (71:17:08) and "At retrofire, Highest apogee (n.m.)" row (739.2)',
      ),
      chronologyTable(
        'B',
        'Gemini XI row, Launch "Time (e.s.t.)" 8:05:01.725 a.m.; "Docking" row, "To begin" 1:34:16',
      ),
      chronologyTable('D', '"Umbilical" row: hatch opening 24:02, hatch closing 24:35'),
      nmc('gemini', 'Mission Profile'),
      nasaMission(
        'Introduction: "performed a spacecraft rendezvous in the first orbit of a spaceflight for the first time, and reached a record-high altitude of 1,374 km"',
      ),
      nasm(
        'Object description: "rendezvoused and docked with their Agena target vehicle on their first orbit around the Earth"',
      ),
      fiftyFive('Photo caption: "depart for Launch Pad 19 at the Cape Kennedy Air Force Station"'),
    ],
    discrepancy: HIGH_POINT_DISCREPANCY,
  },

  crew: {
    value: [
      { name: 'Charles Conrad, Jr.', role: 'Command pilot' },
      { name: 'Richard F. Gordon, Jr.', role: 'Pilot' },
    ],
    citations: [
      mission(
        'carrying command pilot Astronaut Charles Conrad, Jr., and pilot Astronaut Richard F. Gordon, Jr.',
      ),
      chronologyTable('A', '"Flight crew" rows: Command pilot Conrad, Pilot Gordon'),
      nasaMission(
        'Mission Facts: "Crew: Charles “Pete” Conrad Jr. (Command Pilot) and Richard F. Gordon Jr. (Pilot)"',
      ),
      nasm('Object description: "Astronauts Pete Conrad (commander) and Dick Gordon (pilot)"'),
    ],
  },
  crewPhoto: nasaPhoto(
    's65-58504',
    1200,
    950,
    'Richard F. Gordon, Jr., left, and Charles Conrad, Jr., right, smile in light blue flight suits, holding a small model of the Gemini spacecraft between them, an American flag and a NASA flag behind them.',
  ),

  launch: {
    value: {
      utc: '1966-09-12T14:42:26.546Z',
      site: 'Launch Complex 19, Cape Kennedy, Florida',
      vehicle: 'Titan II Gemini Launch Vehicle (GLV-11)',
    },
    citations: [
      nmc(
        'gemini',
        'Mission Profile: "launched on 12 September 1966 at 9:42:26 a.m. EST (14:42:26.546 UT) from Complex 19"',
      ),
      chronologyTable(
        'A',
        '"Launch vehicle" (GLV-11), "Launch date" (Sept. 12, 1966) and "Time (e.s.t.)" (9:42:26 a.m.) rows',
      ),
      mission('was launched from complex 19 at 9:42 a.m.'),
      nasaMission(
        'Mission Facts: "Launch Date: Sept. 12, 1966, 9:42:26 a.m. EST (14:42:26 UT)" and "Launch Vehicle: Titan II"',
      ),
      fiftyFive('Photo caption: "depart for Launch Pad 19 at the Cape Kennedy Air Force Station"'),
    ],
  },

  duration: {
    value: '071:17:08',
    citations: [
      chronologyTable('A', '"G.E.T. to touchdown (hr; min; sec)" row: 71:17:08'),
      nasaMission(
        'Mission Facts: "Duration: 71 hours, 17 minutes, 8 seconds (2 days, 23 hours, 17 minutes, and 8 seconds)"',
      ),
      nmc('gemini', 'Mission Profile: "Total mission elapsed time was 71:17:08"'),
    ],
    discrepancy:
      "The heading of NASA's Gemini XI page gives the mission duration as 2 days, 23 hours, 17 minutes, 9 seconds; its Mission Facts give 71 hours, 17 minutes, 8 seconds. We follow the chronology's Table A.",
  },

  accomplishments: [
    {
      text: {
        short:
          'Gemini 11 caught and docked with its target on the first trip around Earth, the way an Apollo lunar module would later have to catch its command module after lifting off from the Moon.',
        more: "Project Gemini's job was to prove the skills Apollo needed to land on the Moon, and meeting and docking in orbit was one of them. Earlier Gemini crews had taken three or four orbits to reach a target. Conrad and Gordon did it in less than an hour and a half, working out much of the chase on board, and used less fuel than expected.",
      },
      citations: [
        fiftyFive(
          'Opening paragraph: Gemini\'s goals "included proving the techniques required for the Apollo Program"; and on the plan: "This maneuver simulated an Apollo Lunar Module lifting off from the surface and performing a rendezvous with the Command Module in lunar orbit."',
        ),
        nasm(
          'Object description: "pioneering a technique that would later be used in the Apollo lunar landings"',
        ),
        {
          source: 'gemini-chronology',
          locator:
            'Appendix 1, Table B (Orbital Operations), "Revolution" column: the first rendezvous on revolution 4 for Gemini VI-A, VIII and X, revolution 3 for IX-A, and revolution 1 for XI',
          url: CHRONOLOGY_TABLE_B,
        },
        mission(
          'Five maneuvers completed the spacecraft/GATV rendezvous at 1 hour 25 minutes ground elapsed time',
        ),
        nmc(
          'gemini',
          'Mission Profile: "Docking was completed at 11:16 a.m. on the first orbit, consuming less fuel than expected."',
        ),
        titans(
          359,
          '"Conrad and Gordon checked these calculations against their own and found the differences so minor they could have used either set to do the job. They decided to stick with their own solutions."',
        ),
      ],
    },
    {
      text: {
        short:
          "The Agena's engine lifted the docked spacecraft to 739.2 nautical miles (851 miles) above Earth, higher than any crew had ever flown. The record stood until Apollo 8 went to the Moon.",
        more: "It broke the record set by Gemini X. From so high, the crew could see Earth's curve plainly, and Conrad said he could see around about 150 degrees of the horizon.",
      },
      citations: [
        chronologyTable(
          'B',
          '"High-altitude excursion" row (revolution 26), Spacecraft Orbital Parameters, Apogee: 739.2 n.m.',
        ),
        chronologyTable('A', '"At retrofire, Highest apogee (n.m.)" row: 739.2'),
        nmc(
          'gemini',
          'Mission Profile: "(A record altitude for an astronaut mission that would stand until Apollo 8 went to the Moon.)"',
        ),
        fiftyFive(
          '"The 26-second burn raised the apogee, or orbital high point, of the docked spacecraft to 853 miles, breaking Gemini X\'s record"',
        ),
        voice(
          '41:04:47',
          'the command pilot',
          'the end, around the top of the world all the way around about 150 degrees, including the horizon all the way around.',
          129,
        ),
        titans(363, '"The curvature of the earth stands out a lot."'),
      ],
      discrepancy: HIGH_POINT_DISCREPANCY,
    },
    {
      text: {
        short:
          'Tied together by a 100-foot (30-meter) tether, Gemini 11 and the Agena turned slowly around each other. The turning made a tiny pull like gravity, the first made in space, though far too weak for the crew to feel.',
        more: 'The first try, to let the pair hang one below the other with the heavier Agena pointing at Earth, could not be finished, and the spinning puzzled the crew at first. But after three hours tied together, the turning had shown that two craft could keep station this way using less fuel than expected.',
      },
      citations: [
        nmc(
          'gemini',
          'Mission Profile: "The circular motion at the end of the tether imparted a slight artificial “gravitational acceleration” within Gemini 11, the first time such artificial gravity was demonstrated in space."',
        ),
        fiftyFive(
          '"they generated an artificial gravity field of about 0.00015 g, too weak for the astronauts to feel" and the "100-foot tether"',
        ),
        titans(
          368,
          '"There had been some disappointment that the gravity-gradient mode could not be completed, but confidence rose when the spinup proved that stationkeeping could be done economically." and "they were using less fuel than had been expected" and "After they had been roped to the Agena for three hours" and "an interesting and puzzling experience"',
        ),
        fiftyFive(
          '"After a brief but unsuccessful attempt at achieving a gravity-gradient attitude, with the heavier Agena pointing toward the Earth"',
        ),
      ],
    },
    {
      text: {
        short:
          "For the first time in the American space program, a spacecraft's computer steered it down through the atmosphere by firing the thrusters itself. It landed Gemini 11 about 3 miles from its target.",
        more: "It was the first closed-loop automatic reentry in the American space program: the computer's commands went straight to the reentry thrusters, which turned the spacecraft to steer it, while Conrad and Gordon watched the computer closely. It landed 2.65 nautical miles (4.9 kilometers) from the planned point.",
      },
      citations: [
        nmc(
          'gemini',
          'Mission Profile: "This was the first closed-loop, automatic reentry (guided by computer commands directly to the thrusters) in the U.S. space program."',
        ),
        chronologyTable('A', '"Landing accuracy (n.m. from planned landing point)" row: 2.65'),
        titans(
          370,
          '"Conrad and Gordon watched the computer closely." and "The accuracy of automatic reentry was thoroughly demonstrated"',
        ),
      ],
    },
  ],

  chapters: [
    { id: 'launch', title: 'Two launches' },
    { id: 'first-orbit', title: 'Caught on the first orbit' },
    { id: 'docked', title: 'Docked to the Agena' },
    { id: 'tether', title: 'The tether' },
    { id: 'home', title: 'Coming home' },
  ],

  events: [
    /* --------------------------- Two launches -------------------------- */
    {
      id: 'agena-launch',
      title: 'The target launches',
      chapter: 'launch',
      elapsed: '-001:37:24.821',
      utc: '1966-09-12T13:05:01.725Z',
      text: {
        short:
          'An Atlas rocket launches the Agena, an uncrewed target rocket, from Cape Kennedy. Gemini 11 will have to catch it on its very first trip around Earth.',
        more: "The Atlas-Agena lifted off from Launch Complex 14 at 8:05 a.m. Eastern Standard Time on September 12, 1966. Two earlier tries had been called off: on September 9 a pinhole leak turned up in the first stage of Gemini 11's Titan rocket, and on September 10 the Atlas seemed to have an autopilot problem. This time all went well. Conrad and Gordon were already in their seats on Launch Complex 19, about 1,800 meters (a little over a mile) from the Atlas's pad.",
      },
      citations: [
        chronologyTable(
          'B',
          'Gemini XI row: Target vehicle GATV-5006, Target launch vehicle TLV-5306, Launch date Sept. 12, 1966, "Time (e.s.t.)" 8:05:01.725 a.m.',
        ),
        nmc(
          'agena',
          'Description: "launched from Cape Canaveral at 8:05:01 a.m. EST (13:05:01.725 UT) on 12 September 1966 using an Atlas-Agena D rocket"',
        ),
        mission(
          'The Gemini XI mission began with the launch of the Gemini Atlas-Agena target vehicle from complex 14 at 8:05 a.m., e.s.t.',
        ),
        chronology(
          'September 9, 1966',
          'The scheduled launch of Gemini XI was postponed when a pinhole leak was discovered in the stage I oxidizer tank of the launch vehicle',
        ),
        chronology(
          'September 10, 1966',
          'The scheduled Atlas-Agena launch was postponed because of apparent problems with the target launch vehicle autopilot.',
        ),
        titans(
          357,
          '"the Atlas, only 1800 meters away, was having a problem with its autopilot" (on September 10, as the crew headed for pad 19)',
        ),
        titans(
          358,
          '"Conrad and Gordon arrived at the pad and stepped into their seats exactly on time" and "At 8:05 a.m., the Atlas roared into action."',
        ),
      ],
      discrepancy:
        "NASA's 55-years article blames the September 10 delay on a problem with the Agena's guidance system; the chronology and On the Shoulders of Titans say it was the Atlas's autopilot. We follow the chronology.",
      view: 'earth',
    },
    {
      id: 'agena-in-orbit',
      title: 'The Agena reaches orbit',
      chapter: 'launch',
      elapsed: '-001:29:47',
      text: {
        short:
          'The Agena separates from its Atlas rocket and fires its own engine. When the engine shuts down, the Agena is in orbit, circling Earth and waiting for Gemini 11.',
        more: "After the Atlas's engines shut down, the Agena separated from it, coasted for a short while, and started its main engine. NASA's commentator called 7 minutes 38 seconds after the Atlas-Agena's liftoff and, a few seconds later, \"Mark PPS cutoff. Cutoff looked good. We have an orbit.\" His first figures for the Agena's orbit were 164 by 159 nautical miles (304 by 294 kilometers): nearly circular, about 300 kilometers (186 miles) up. Conrad and Gordon, still on the ground in the Gemini 11 spacecraft, were given a running report of the Atlas-Agena's flight as they went on with their checks.",
      },
      citations: [
        commentary(
          31,
          1,
          78,
          'Still looking good, 7 minutes, 38 seconds ... Coming up on the cutoff now... Mark PPS cutoff. Cutoff looked good. We have an orbit',
          'the Agena is drawn in orbit from the 7 minutes 38 seconds call, -1:29:46.821 on the mission clock, written to the second: our arithmetic',
        ),
        commentary(
          30,
          2,
          77,
          "SECO. ... Agena has separated from the Atlas. Agena will enter a short coast period now prior to the main engines start. ... Agena's main engine has started.",
        ),
        commentary(
          31,
          1,
          78,
          'The preliminary figures on this Agena orbit - 164 by 159 nautical miles. These are preliminary, will be refined later',
        ),
        nmc('agena', 'Description: "into a near-circular 300 km orbit"'),
        commentary(
          31,
          1,
          78,
          "Astronauts Pete Conrad and Dick Gordon were given a running report of the Atlas Agena's fine performance as they continue their checks in the Gemini 11 spacecraft.",
        ),
      ],
      view: 'earth',
    },
    {
      id: 'liftoff',
      handsOn: 'orbit',
      title: 'Liftoff',
      chapter: 'launch',
      elapsed: '000:00:00',
      utc: '1966-09-12T14:42:26.546Z',
      text: {
        short:
          'A Titan II rocket lifts Gemini 11 off the pad with Pete Conrad and Dick Gordon aboard. To catch the Agena on the first orbit, it has to leave within a two-second window.',
        more: 'Liftoff came at 9:42:26 a.m. Eastern Standard Time, half a second into the two-second launch window, the shortest of the Gemini program. Conrad was the command pilot and Gordon the pilot.',
      },
      citations: [
        nmc(
          'gemini',
          'Mission Profile: "launched on 12 September 1966 at 9:42:26 a.m. EST (14:42:26.546 UT) from Complex 19"',
        ),
        nasaMission('Mission Facts: "Launch Date: Sept. 12, 1966, 9:42:26 a.m. EST (14:42:26 UT)"'),
        chronologyTable(
          'A',
          '"Flight crew" rows (Command pilot Conrad, Pilot Gordon), "Launch date" and "Time (e.s.t.)" rows',
        ),
        titans(
          358,
          '"It was the shortest launch window in the Gemini program" and "This was at 9:42:26.5, just half a second into the two-second period."',
        ),
        fiftyFive(
          '"To successfully complete this so-called M=1 rendezvous, Gemini XI needed to liftoff within a two-second launch window."',
        ),
      ],
      photo: nasaPhoto(
        'S66-53900',
        1284,
        1600,
        'A white-and-black Titan II rocket rises past its red launch tower on a short bright flame, with clouds of tan and white smoke billowing across the pad under a pale blue sky streaked with high clouds.',
      ),
      view: 'earth',
      keyMoment: true,
    },
    {
      id: 'staging',
      title: 'First stage falls away',
      chapter: 'launch',
      elapsed: '000:02:35',
      text: {
        short:
          "The Titan's first stage drops away, and the second stage lights its engine to keep pushing Gemini 11 toward orbit.",
        more: 'Mission Control gave the go for staging, and 2 minutes 35 seconds after liftoff Conrad called, "It\'s good Staging and engine ignition." The second stage\'s guidance then took over the steering, and the flight dynamics officer reported the rocket "right down the middle" of its planned path.',
      },
      citations: [
        voice('00:02:35', 'the command pilot', "It's good Staging and engine ignition.", 4),
        commentary(
          45,
          3,
          100,
          'HOU: You are go for staging. ... s/c: (garbled) and engine ignition. HOU: Roger, staging engine ignition. ... Looking good, second stage guidance has initiated.',
        ),
        commentary(45, 4, 101, 'We are right down the middle, Flight Dynamics says.'),
      ],
      view: 'earth',
    },
    {
      id: 'in-orbit',
      title: 'In orbit',
      chapter: 'launch',
      elapsed: '000:06:01',
      text: {
        short:
          'About six minutes after liftoff, Gemini 11 separates from its rocket and is in orbit. Mission Control radios that it is GO to catch the Agena on this very first orbit.',
        more: 'The call came at 5 minutes 58 seconds: "Gemini XI, you\'re GO for M equals 1." As the spacecraft separated, debris could be seen out the window; Gordon had told himself not to look, but he did, for an instant. Gemini 11\'s orbit was 86.6 by 150.6 nautical miles (160 by 279 kilometers) up. The crew fired the thrusters to correct their speed and path, and their computer showed that the corrections were very precise, which would help them catch the Agena, about 430 kilometers (267 miles) away. The flight surgeon reported heart rates during the launch of 170 for Conrad and 140 for Gordon.',
      },
      citations: [
        nmc(
          'gemini',
          'Mission Profile: "inserted into a 160.5 x 279.1 km Earth orbit at 9:48:28" (EST; on the mission clock 6 minutes 1.454 seconds, written to the second: our arithmetic)',
        ),
        voice('00:05:58', 'the capsule communicator', "Gemini XI, you're GO for M equals 1.", 6),
        titans(
          358,
          '"At six minutes, the flight control circuit carried the glad tidings, “Gemini XI, you\'re GO for M equals 1.” This welcome word came at booster separation, when debris could be seen out the window. Gordon had warned himself not to look, but temptation got the better of him for a brief instant." and "Immediately upon insertion, Conrad and Gordon performed an insertion-velocity-adjust-routine (IVAR) maneuver, to correct the flight path up or down, right or left, and add to or decrease speed as needed." and "Their computer showed the crew they had made very precise insertion corrections that would help them catch a target 430 kilometers away."',
        ),
        chronologyTable('A', '"At insertion" rows: Apogee 150.6 and Perigee 86.6 (n.m.)'),
        voice('00:06:38', 'the command pilot', "I'm burning them.", 6),
        commentary(
          46,
          1,
          103,
          'Flight Surgeon reports that the heart rates during launch on the command pilot, 170. On the pilot, 140.',
        ),
      ],
      discrepancy:
        'Figure 2-7 of SP-138\'s Summary of Rendezvous Operations marks spacecraft insertion at 00:06:40. In the voice transcript the command pilot reads out the insertion velocity correction "after Separation" at 00:06:29 and starts that burn at 00:06:38, so 00:06:40 fits the correction burn rather than separation. We follow NSSDCA, as the flight path does.',
      view: 'earth',
    },

    /* ----------------------- Caught on the first orbit ---------------------- */
    {
      id: 'final-approach',
      title: 'The final approach',
      chapter: 'first-orbit',
      elapsed: '000:49:43',
      text: {
        short:
          'Near the top of its first orbit, over Australia, Gemini 11 fires its thrusters to head straight for the Agena. The crew has worked out this firing themselves, with their own radar and computer.',
        more: 'This firing, called terminal phase initiation, came at 49 minutes 43 seconds, 1 minute 30 seconds before the spacecraft reached the high point of its orbit, and changed its speed and direction by 141 feet (43 meters) per second. Gemini 11 was then about 10 nautical miles (19 kilometers) below the Agena and 15 (28 kilometers) behind it. Mission Control had read up backup numbers worked out on the ground, but Conrad and Gordon found them so close to their own that they kept their own. As they closed in, the Agena, whose blinking lights they had been watching in the darkness, flashed into the sunlight over the Pacific and almost blinded them, and they scrambled for sunglasses.',
      },
      citations: [
        rendezvousPaper(
          'Figure 2-8, "Relative trajectory, terminal phase. Gemini XI mission" (page 11, PDF page 5): "Terminal-phase initiation 90 seconds before apogee ... g.e.t. = 00:49:43"; and text, page 12 (PDF page 6): "the spacecraft 10 nautical miles below and 15 nautical miles behind the target vehicle"',
        ),
        commentary(
          52,
          1,
          113,
          'The next burn was the terminal phase initiation maneuver at 49 minutes 43 seconds.',
        ),
        commentary(
          51,
          1,
          109,
          'This is Gemini Control 52 minutes into the flight. Gemini 11 has just performed the terminal phase maneuver over Carnarvon',
        ),
        commentary(
          118,
          2,
          274,
          'The next station where we will get biomedical data is Carnarvon, Australia.',
        ),
        commentary(
          51,
          4,
          112,
          'You may have had some difficulty hearing the delta V of that terminal phase maneuver. It was 141 feet per second.',
        ),
        voice(
          '00:34:50',
          'the capsule communicator',
          'Roger. GET B is 49 plus 43; ...',
          15,
          "the ground's backup solution for this firing, read up to the crew",
        ),
        titans(358, '"They turned on the rendezvous radar"'),
        titans(
          359,
          '"Happily, the crew switched the onboard computer to the rendezvous mode", "Conrad and Gordon checked these calculations against their own and found the differences so minor they could have used either set to do the job. They decided to stick with their own solutions.", "Conrad fired the thrusters to produce multidirectional changes-forward, down, and to the right" and "Suddenly the Agena, whose blinking lights they had been watching in the darkness, flashed into the sunlight over the Pacific and almost blinded them. They scrambled for sunglasses"',
        ),
      ],
      view: 'spacecraft',
    },
    {
      id: 'rendezvous',
      title: 'Caught on the first orbit',
      chapter: 'first-orbit',
      elapsed: '001:25:00',
      text: {
        short:
          'Less than an hour and a half after liftoff, Gemini 11 pulls up beside the Agena. No crew had ever caught a target on its first trip around Earth.',
        more: 'Over California, at about 1 hour 25 minutes, Gemini 11 reached the Agena. Gordon radioed, "Tell Mr. Kraft - would he believe M equals 1." (M equals 1 meant a meeting on the first orbit.)',
      },
      citations: [
        mission(
          'Five maneuvers completed the spacecraft/GATV rendezvous at 1 hour 25 minutes ground elapsed time',
          'given to the minute; seconds written as 00',
        ),
        chronologyTable('B', '"Rendezvous at first apogee" row (revolution 1)'),
        rendezvousPaper('Text, page 7 (PDF page 1): "first orbit (M = 1)"'),
        voice('01:30:15', 'the pilot', 'Tell Mr. Kraft - would he believe M equals 1.', 24),
        titans(
          359,
          '"Over the coast of California, only 85 minutes after launch, rendezvous in the first orbit was achieved." and "A gleeful crew called out, “Mr. Kraft-would [you] believe M equals 1?”"',
        ),
        nasaMission(
          'Introduction: "performed a spacecraft rendezvous in the first orbit of a spaceflight for the first time"',
        ),
        fiftyFive(
          '"Just 85 minutes after launch, Conrad radioed to capsule communicator John W. Young, “Would you believe M=1?”"',
        ),
      ],
      discrepancy:
        'NASA\'s 55-years article has Conrad radio "Would you believe M=1?"; the voice transcript gives the call to Gordon, the pilot, at 1:30:15, and On the Shoulders of Titans to "a gleeful crew". We follow the transcript.',
      view: 'spacecraft',
      keyMoment: true,
    },

    /* -------------------------- Docked to the Agena ------------------------- */
    {
      id: 'docking',
      handsOn: 'docking',
      title: 'Docked on the first orbit',
      chapter: 'docked',
      elapsed: '001:34:16',
      text: {
        short:
          "Nine minutes later, Conrad eases Gemini 11's nose into the Agena's docking cone, and latches lock the two spacecraft together.",
        more: 'Mission Control gave the go, and at 1 hour 34 minutes 16 seconds Gemini 11 was docked. "We are docked. Beacon lights on," Conrad reported a second later. The chase had used less fuel than expected: when they reached the Agena, they still had 56 percent of their maneuvering fuel. Then each man practiced backing out and docking again, once in daylight and once in darkness. Conrad said it was much easier than in the docking trainer on the ground. It was the first time a Gemini pilot, not only the command pilot, had docked with a target.',
      },
      citations: [
        chronologyTable(
          'B',
          '"Docking" row (revolution 1), Ground Elapsed Time "To begin": 1:34:16',
        ),
        mission(
          'Five maneuvers completed the spacecraft/GATV rendezvous at 1 hour 25 minutes ground elapsed time, and the two vehicles docked nine minutes later.',
        ),
        voice('01:33:46', 'the capsule communicator', "Roger. You're GO for Docking.", 25),
        voice('01:34:17', 'the command pilot', 'We are docked. Beacon lights on.', 25),
        fiftyFive(
          '"Nine minutes later, he docked the two spacecraft." (he: Conrad, in the sentence before)',
        ),
        nmc(
          'agena',
          'Gemini Agena Target Vehicle: "The GATV had a docking cone at the forward end into which the nose of the Gemini spacecraft could be inserted and held with docking latches."',
        ),
        nmc(
          'gemini',
          'Mission Profile: "Docking was completed at 11:16 a.m. on the first orbit, consuming less fuel than expected."',
        ),
        PQI_READING,
        titans(
          359,
          '"Each man pulled out and drove back once in daylight and once in darkness. It was easy-much easier, Conrad said, than in the translation and docking trainer on the ground. For the first time, also, a copilot was given the chance to dock with a target vehicle."',
        ),
      ],
      discrepancy:
        "NASA's 55-years article says the crew undocked and docked again three more times; On the Shoulders of Titans says each man did it once in daylight and once in darkness. We follow On the Shoulders of Titans.",
      view: 'spacecraft',
    },
    {
      id: 'spacewalk',
      title: "Riding the spacecraft's nose",
      chapter: 'docked',
      // When Table D has Gordon outside, so the stop shows him out of the hatch; the hatch
      // opening at 24:02 is told in the text.
      elapsed: '024:09:00',
      text: {
        short:
          "Dick Gordon opens his hatch and climbs out. Sitting on the spacecraft's nose like a rider on a horse, he hooks a 100-foot (30-meter) line from the Agena to Gemini 11.",
        more: "Gordon opened the hatch at about 24 hours 2 minutes, already worn out from fighting to fit a sun visor onto his helmet in the cramped cabin. Outside, with nothing to brace his feet against, it took him six minutes of struggling to clamp the tether to the spacecraft's docking bar. Then sweat ran into his right eye, and he could hardly see. Gordon's struggle showed that working outside a spacecraft was still much harder than expected.",
      },
      citations: [
        chronologyTable(
          'D',
          '"Umbilical" row: "Cabin pressure to zero" 24:02:16 (T, from telemetry), "Hatch opening" 24:02 (V, from voice transcriptions; given to the minute, seconds written as 00), "Crewman outside" 24:09 (V; given to the minute, seconds written as 00)',
        ),
        mission(
          'Umbilical EVA began at 24 hours 2 minutes ground elapsed time ... Gordon became fatigued while attaching the tether from the GATV to the spacecraft docking bar.',
        ),
        voice('24:02:47', 'the pilot', 'Hatch is open.', 83),
        titans(360, '"Gordon began putting a sun visor on his faceplate, a real chore"'),
        titans(
          361,
          '"attach a 30-meter tether, housed in the Agena target docking adapter, to the spacecraft docking bar" and "pull himself astride the spacecraft nose" and "he had neither saddle nor stirrups to help him" and "He struggled for six minutes, finally securing the line."',
        ),
        titans(362, '"His right eye was still burning"'),
        nmc(
          'gemini',
          'Mission Profile: "the heavy perspiration inside the suit obscured his vision and finally blinded his right eye"',
        ),
        nasm(
          'Object description: "Gordon experienced overheating and exhaustion during his space walk which showed that the problems of extra-vehicular activity (EVA) had not yet been solved"',
        ),
        fiftyFive('"a 100-foot tether"'),
      ],
      photo: nasaPhoto(
        'S66-54455',
        1600,
        1084,
        'Dick Gordon in a white spacesuit sits astride the dark front of the docked spacecraft, with a long antenna pole rising above him. The blue, cloud-covered Earth curves away at left, and the edge of the open hatch frames the right side of the picture.',
      ),
      view: 'spacecraft',
      keyMoment: true,
    },
    {
      id: 'back-inside',
      title: 'Back inside early',
      chapter: 'docked',
      elapsed: '024:35:00',
      text: {
        short:
          'Gordon climbs back in, and the hatch closes after 33 minutes. He is too tired and sweaty to finish his other jobs outside, but the tether is hooked up and ready for later.',
        more: 'At first the crew planned to rest and then go on with a test of a power tool at the back of the spacecraft. But sweat had blinded Gordon\'s right eye, and Conrad called the spacewalk off rather than risk Gordon losing sight in the other eye too. The hatch had been open only 33 minutes, instead of the planned 107. With the cabin filling with air again, Conrad told Houston he had "brought Dick back in ... He got so hot and sweaty, he couldn\'t see." John Young, the capsule communicator, told him, "I know how it is when you get to where you can\'t see. You have to close the lid." About an hour later the crew opened the hatch again for a few minutes to throw out the spacewalk gear they no longer needed, such as Gordon\'s 30-foot (9-meter) umbilical line.',
      },
      citations: [
        chronologyTable(
          'D',
          '"Umbilical" row: "Crewman inside" 24:30 (E, "Estimated from comment on tape that the pilot rested for about five minutes"), "Hatch closing" 24:35 (E, estimated; given to the minute, seconds written as 00), "Cabin pressure off zero" 24:36:10 (T, from telemetry); "Equipment jettison" row: "Hatch opening" 25:37 (E), "Hatch closing" 25:39 (V)',
        ),
        voice(
          '24:26:22',
          'the command pilot',
          "We're just resting. We're getting ready to do D-16 in a minute. We're taking a 5-minute rest here.",
          91,
        ),
        titans(
          362,
          '"One experiment (D-16, power tool evaluation) was a casualty on Gemini XI" and "When Gordon got so exhausted that he never reached the adapter area, the power-tool experiment that David Scott had mourned on Gemini VIII had to wait for Apollo." and "they opened the hatch an hour later and jettisoned all the umbilical extravehicular equipment."',
        ),
        nmc(
          'gemini',
          'Mission Profile: "Conrad ordered him to cancel the power tool evaluation and return to the cabin. Gordon returned to the cabin at about 10:12 a.m. and closed the hatch at 10:17 a.m. so the cabin could be repressurized. At 11:19 a.m. the hatch was opened again to jettison some excess equipment."',
        ),
        mission(
          'Umbilical EVA began at 24 hours 2 minutes ground elapsed time and ended 33 minutes later.',
        ),
        voice(
          '24:40:33',
          'the command pilot',
          "Yes. Listen, I Just brought Dick back in. We are repressing the cabin right now. He got so hot and sweaty, he couldn't see.",
          92,
        ),
        voice(
          '24:46:34',
          'the capsule communicator',
          "Roger. I know how it is when you get to where you can't see. You have to close the lid.",
          92,
          'the command pilot answers "I believe you\'re right, John."',
        ),
        titans(
          362,
          '"The command pilot soon told Young (through the Tananarive remote station) that he had “brought Dick back in, ... He got so hot and sweaty, he couldn\'t see.”" and "It had been open only 33 minutes, instead of the planned 107."',
        ),
        voice(
          '24:56:36',
          'the command pilot',
          "Dick got so much sweat in his right eye that he couldn't see any more out of his right eye. Therefore, I didn't want him to get any hotter doing any more work back there with the possibility of not being able to see out of the other one. So I called him in",
          93,
        ),
        voice(
          '25:25:05',
          'the command pilot',
          'Okay. We have both the ELSS straps; both Y connectors; one 30-foot umbilical; ...',
          95,
          'what the crew would throw out',
        ),
        voice(
          '25:36:35',
          'the command pilot',
          'Houston, the cabin is depressed and the hatch is open.',
          96,
        ),
        voice(
          '25:39:05',
          'the command pilot',
          'we Just closed the hatch, and we are just dogging it down right now.',
          97,
        ),
      ],
      discrepancy:
        "NASA's 55-years article and the Smithsonian give the spacewalk as 38 minutes, and NSSDCA's page for the Agena as 20 minutes. We follow the chronology: 33 minutes, from 24:02 to 24:35 in its Table D. Table D estimates the hatch closing at 24:35, and NSSDCA gives 10:17 a.m. EST (about 24:35 on the mission clock, our arithmetic). The voice transcript has the command pilot saying at 24:16:52, \"I've got him back in the cockpit and he's resting,\" and at 24:26:22 that they were resting before the power tool test; Table D puts Gordon inside at 24:30, estimated. We follow Table D.",
      view: 'spacecraft',
    },
    {
      id: 'high-burn',
      title: 'Up to the high orbit',
      chapter: 'docked',
      elapsed: '040:31:52',
      text: {
        short:
          "With Gemini 11 still docked, the crew fires the Agena's big engine. In less than half a minute it pushes them into a stretched-out orbit that climbs higher than any crew has ever flown.",
        more: "On the 26th trip around Earth, small thrusters on the Agena fired first, to settle its propellants: NASA's commentator said beforehand they would run for some 1 minute 8 seconds. Then the main engine fired for about 25 seconds, shutting down at 40 hours 31 minutes 52 seconds. Facing the Agena, the astronauts were thrown forward against their harnesses. The new orbit's high point was 739.2 nautical miles (1,369 kilometers, or 851 miles) above Earth, while its low point stayed at 156.3 nautical miles (289 kilometers). Mission planners put the high part of the orbit over Australia, where the radiation belts around Earth are weaker.",
      },
      citations: [
        voice('40:31:52', 'the Canary Islands capsule communicator', 'Cut-off.', 126),
        commentary(
          157,
          1,
          369,
          'The Secondary Propulsion System will be used first for some 68 seconds to insure the proper position of fuels in the thrust chambers for the large engine to make it burn properly. ... We have an ullage burn starting - it started at about 40:30:20, 40 hours 30 minutes 20 seconds ... 40 hours 31 minutes 20 seconds - we should be just a few seconds away from the PPS. We have a PPS start. ... We have a cut-off.',
        ),
        nmc(
          'gemini',
          'Mission Profile: "the Agena primary propulsion system was fired for 25 seconds at 2:12:41 a.m. EST on 14 September, raising the docked spacecraft apogee to 1374.1 km"',
        ),
        mission(
          'At 40 hours 30 minutes after liftoff, the GATV primary propulsion system (PPS) was fired to raise the apogee of the docked vehicles to 741 nautical miles for two revolutions.',
        ),
        chronologyTable(
          'B',
          '"High-altitude excursion" row (revolution 26), Spacecraft Orbital Parameters: Apogee 739.2, Perigee 156.3',
        ),
        titans(
          363,
          '"At 40:30 hours into the flight, in the 26th revolution" and "Since they faced the Agena, the acceleration forced the crew forward onto the seat harnesses."',
        ),
        titans(
          365,
          '"High apogee orbits for Gemini XI were therefore planned to take place over Australia, because the level there is comparatively low."',
        ),
      ],
      discrepancy: `On the Shoulders of Titans and NASA's 55-years article give the main engine's firing as 26 seconds. NSSDCA gives 25 seconds starting at 2:12:41 a.m. EST (40:30:14 on the mission clock, our arithmetic), which matches when the commentary says the small thrusters started, about 40:30:20; the chronology gives 40 hours 30 minutes. The text gives the time the voice transcript logs for the cutoff. ${HIGH_POINT_DISCREPANCY}`,
      view: 'earth',
    },
    {
      id: 'top-of-the-world',
      title: 'The world is round',
      chapter: 'docked',
      elapsed: '041:02:40',
      text: {
        short:
          "Climbing toward the top of the orbit over Australia, the crew sees Earth as a giant blue ball. Conrad radios, \"I'll tell you, it's GO up here and the world's round.\"",
        more: 'Talking to the tracking station at Carnarvon, Australia, Conrad said he could see "around the top of the world all the way around about 150 degrees." Gordon photographed the land and clouds far below. On the next trip around, when Gordon read out the radiation meter, astronaut Alan Bean, talking to the crew from the ground, joked, "Sounds like it\'s safer up there than a chest x-ray."',
      },
      citations: [
        voice(
          '41:02:40',
          'the command pilot',
          "I'll tell you, it's GO up here and the world's round.",
          128,
        ),
        voice(
          '41:04:47',
          'the command pilot',
          'the end, around the top of the world all the way around about 150 degrees, including the horizon all the way around.',
          129,
        ),
        voice(
          '43:18:18',
          'the capsule communicator',
          "Sounds like it's safer up there than a chest x-ray.",
          140,
        ),
        voice('43:18:01', 'the pilot', 'Houston, radiation revised is .2 rads per hour', 140),
        titans(
          365,
          `Gordon: "Houston, radiation is revised to .2rads per hour." To which Bean replied, "Sounds like it's safer up there than a chest x-ray."`,
        ),
        titans(360, '"Now Alan Bean, who had taken over from Young as CapCom"'),
        titans(
          363,
          '"From Carnarvon, 1372 kilometers below came, “Hello, up there.”" and "Gordon snapped synoptic terrain and synoptic weather photographs"',
        ),
      ],
      photo: nasaPhoto(
        's66-54706',
        1484,
        1600,
        'Looking down from high above, the western half of Australia spreads across the curved Earth, reddish-brown land dotted with small white clouds and edged by blue sea, under black space. A thin pole with a yellow tip rises into the view from the docked spacecraft at the bottom of the picture.',
      ),
      view: 'earth',
      keyMoment: true,
    },
    {
      id: 'back-down',
      title: 'Back down from the high orbit',
      chapter: 'docked',
      elapsed: '043:53:15',
      text: {
        short:
          "After two trips around Earth up high, the crew fires the Agena's engine again, pointed forward this time to slow down. Gemini 11 drops back to an orbit about as low as before.",
        more: "The firing began at 43 hours 53 minutes 15 seconds, about 3 hours 23 minutes after the first one, over the United States on the 28th trip around Earth. First the Agena's small thrusters fired to settle its propellants, then its main engine fired for 22.5 seconds. This time the two spacecraft flew with the Agena's big engine leading, so that it fired into the direction of flight and slowed them down. The high point of the orbit came down from 739.2 to 164.0 nautical miles (1,369 to 304 kilometers).",
      },
      citations: [
        voice(
          '43:53:15',
          'the capsule communicator',
          'We show your 16 pounders going.',
          142,
          "the Agena's small thrusters, which settle the propellants before its main engine fires",
        ),
        commentary(
          173,
          1,
          407,
          'Burn was initiated, the sequence has been initiated. 16 pounders initiated. ... PPS has been initiated ... We had a good burn, Pete Conrad says.',
        ),
        commentary(
          172,
          1,
          405,
          'the burn to lower us from our high apogee back to a more conventional of 160 mile orbit',
        ),
        commentary(
          172,
          2,
          406,
          'The Agena/Gemini configuration is in an attitude with the big engine leading and it will fire into the direction of flight. In other words, a retrograde type burn',
        ),
        mission(
          'The PPS was fired again, 3 hours 23 minutes later, to reduce apogee to 164 nautical miles.',
        ),
        nmc(
          'gemini',
          'Mission Profile: "After two orbits the Agena was fired again for 22.5 seconds to lower the Gemini-Agena back down to a 287 x 304 km orbit."',
        ),
        titans(
          365,
          '"Over the United States in the 28th revolution, Conrad used the Agena to lower the apogee of the orbit."',
        ),
        chronologyTable(
          'B',
          '"High-altitude excursion" row (revolution 26), Spacecraft Orbital Parameters, Apogee: 739.2 n.m.; "Tethered operations" row (revolution 32), Apogee: 164.0 n.m.',
        ),
      ],
      discrepancy: `On the Shoulders of Titans gives the main engine's firing as 23 seconds; NSSDCA gives 22.5, which we follow. For the new high point, the chronology's September 12 entry gives 164 nautical miles, NSSDCA 304 km, and the mission commentary's first figures 165.2 nautical miles; we follow Appendix 1, Table B, 164.0. ${HIGH_POINT_DISCREPANCY}`,
      view: 'earth',
    },
    {
      id: 'standup',
      title: 'Standing in the open hatch',
      chapter: 'docked',
      elapsed: '046:07:00',
      text: {
        short:
          'Gordon opens his hatch again, but this time he only stands up in it, held by a short tether. His job is to photograph stars with a special camera.',
        more: 'Over Madagascar on the 29th trip around Earth, at about 46 hours 7 minutes, Gordon opened the hatch and watched the sunset. With a short tether holding him down and both hands free, he mounted the cameras without trouble. Through two night passes he photographed star fields with an ultraviolet camera. Conrad\'s window had grease on the inside of its outer pane, so Gordon, with his clear view, coached him as he pointed the docked spacecraft. At one point both men dozed off. "You\'ve got two guys taking catnaps up here," Gordon told the ground, which answered, "That\'s a first. First sleeping in a vacuum." "Most enjoyable," Gordon said of his two hours standing up.',
      },
      citations: [
        chronologyTable(
          'D',
          '"Standup" row: "Cabin pressure to zero" 46:06:11 (T, from telemetry), "Hatch opening" 46:07 (E, estimated; given to the minute, seconds written as 00), "Hatch closing" 48:15 (V)',
        ),
        nmc(
          'gemini',
          'Mission Profile: "At 7:49 a.m. Gordon opened his hatch to begin a 2 hour 8 minute standup EVA during which he conducted photographic experiments."',
        ),
        titans(
          365,
          '"In revolution 29, above Madagascar, Gordon opened the hatch and watched the sunset." and "Gordon stood on the spacecraft floor, held down by a short tether like the one Collins had on Gemini X. It allowed him to forget about maintaining body position and left both hands free for his tasks. He mounted cameras in brackets without any difficulty. “Most enjoyable,” he said of his two-hour standup period." and "Gordon\'s main task during two night passes of open-hatch work was to photograph several star fields, using the S-13 ultraviolet astronomical camera. Because of his dirty window, Conrad had some difficulty in pointing the spacecraft/Agena combination in the right direction; but Gordon, with his unimpaired view into open space, coached his commander into position."',
        ),
        voice(
          '46:33:56',
          'the command pilot',
          "Okay. I'm just bitterly complaining about the grease on my window. ... The grease is on the inside of the outer pane.",
          152,
        ),
        voice(
          '47:34:05',
          'the pilot',
          "Roger. You've got two guys taking catnaps up here, that's all.",
          158,
        ),
        voice(
          '47:34:23',
          'the capsule communicator',
          "Roger. That's a first. First sleeping in a vacuum.",
          158,
        ),
        titans(
          366,
          '"he was asleep hanging out the hatch on his tether and I was asleep sitting inside the spacecraft"',
        ),
      ],
      discrepancy:
        "Table D of the chronology estimates the hatch opening at 46:07, a minute after the cabin pressure reached zero; NSSDCA gives 7:49 a.m. EST (about 46:07 on the mission clock, our arithmetic). The chronology's September 12 entry says the standup spacewalk began at 47 hours 7 minutes. We follow Table D.",
      view: 'spacecraft',
    },
    {
      id: 'standup-ends',
      title: 'The hatch closes again',
      chapter: 'docked',
      elapsed: '048:15:00',
      text: {
        short:
          'After about two hours, Gordon comes back in and the hatch closes. All the star pictures are done, and both men are tired.',
        more: 'Gordon closed the hatch at about 48 hours 15 minutes, 2 hours 8 minutes after he opened it, and the cabin began to fill with air again. Conrad told the tracking station in Hawaii, "We have closed the hatch and we have started to Repress, and we\'ve got all of S-13 complete." (S-13 was the ultraviolet star camera.) "Boy, my legs are tired," Gordon said. "I\'m tired all over. Man, I\'m beat!" Conrad answered. This time they were tired mostly from concentrating on the pictures, not from a hard struggle like Gordon\'s first spacewalk.',
      },
      citations: [
        chronologyTable(
          'D',
          '"Standup" row: "Hatch closing" 48:15 (V, from voice transcriptions; given to the minute, seconds written as 00), "Cabin pressure off zero" 48:16:04 (T, from telemetry)',
        ),
        nmc(
          'gemini',
          'Mission Profile: "At 7:49 a.m. Gordon opened his hatch to begin a 2 hour 8 minute standup EVA" and "The hatch was closed at 9:57 a.m." (EST on September 14; about 48:15 on the mission clock: our arithmetic)',
        ),
        voice(
          '48:15:51',
          'the command pilot',
          "Hello, Hawaii. Gemini XI here. We were in the middle of INGRESS when you called. We have closed the hatch and we have started to Repress, and we've got all of S-13 complete.",
          178,
        ),
        voice('48:16:33', 'the pilot', 'Boy, my legs are tired.', 178),
        voice('48:16:35', 'the command pilot', "Your - I'm tired all over. Man, I'm beat!", 178),
        titans(
          365,
          '"Gordon\'s main task during two night passes of open-hatch work was to photograph several star fields, using the S-13 ultraviolet astronomical camera."',
        ),
        titans(
          366,
          '"“Boy, my legs are tired,” Gordon said after closing the hatch. “I\'m tired all over. Man, I\'m beat!” Conrad answered. This time their fatigue stemmed mainly from concentration on an experiment; it bore little relation to the hard physical struggle Gordon had endured outside with the umbilical."',
        ),
      ],
      view: 'spacecraft',
    },

    /* ------------------------------- The tether ------------------------------ */
    {
      id: 'tether',
      title: 'Two spacecraft on a rope',
      chapter: 'tether',
      elapsed: '049:50:46',
      text: {
        short:
          'Gemini 11 undocks but stays tied to the Agena by the tether. Conrad sets the two spacecraft slowly turning around each other, like two balls on the ends of a string.',
        more: "After undocking, Conrad backed away to the end of the tether, and at about 50 hours 13 minutes he fired the thrusters to start the pair turning. It soon settled into a steady turn of 38 degrees a minute. When they turned faster, at 55 degrees a minute, a camera let go in the cabin drifted toward the back of the spacecraft: a tiny artificial gravity, about 0.00015 of Earth's, too weak to feel.",
      },
      citations: [
        mission(
          'The spacecraft was then undocked to begin the tether evaluation. At 50 hours 13 minutes ground elapsed time, the crew initiated rotation.',
        ),
        chronologyTable(
          'B',
          '"Tethered operations" row (revolution 32): Ground Elapsed Time "To begin" 49:55:00',
        ),
        voice(
          '49:50:46',
          'the command pilot',
          "Roger, Hawaii. This is Gemini XI, and we've undocked from the Agena",
          188,
        ),
        voice('50:15:05', 'the command pilot', 'We are spinning, after a fashion.', 198),
        titans(
          367,
          '"A 38-degree-per-minute rotational rate was obtained and remained steady throughout the nightside pass."',
        ),
        titans(
          368,
          '"The rotation rate checked out at 55 degrees per minute" and "When they put a camera against the instrument panel and then let it go, it moved in a straight line to the rear of the cockpit"',
        ),
        fiftyFive(
          '"they generated an artificial gravity field of about 0.00015 g, too weak for the astronauts to feel"',
        ),
        nmc(
          'gemini',
          'Mission Profile: "Gemini 11 moved to the end of the 30 meter tether attaching the two spacecraft" and "At 11:55 a.m. Conrad initiated a slow rotation"',
        ),
      ],
      discrepancy:
        "NSSDCA puts the start of the turning at 11:55 a.m. EST (about 50:13, our arithmetic); we follow the chronology's 50 hours 13 minutes. Table B has the tethered operations beginning at 49:55:00, but the voice transcript has the crew already undocked at 49:50:46. The stop is set at that undocking, 49:50:46, where the flight path draws the two spacecraft parting; the turning began about 22 minutes later.",
      photo: nasaPhoto(
        's66-54571',
        1466,
        1600,
        'The Agena, a small dark cylinder, floats far out above the blue ocean and scattered white clouds, with a thin tether line stretching toward it from the lower left. The curved edge of Earth and black space are at the top.',
      ),
      view: 'spacecraft',
      keyMoment: true,
    },
    {
      id: 'dropping-back',
      title: 'Letting the Agena go ahead',
      chapter: 'tether',
      elapsed: '053:24:56',
      text: {
        short:
          'The crew cuts the tether loose. Then Conrad fires the thrusters so that the Agena slips ahead, and Gemini 11 settles in to follow it around Earth, far behind.',
        more: "After three hours tied together, the crew cast off the spacecraft's docking bar with the tether on it. Conrad pressed the jettison switch and nothing happened; he pressed it again and it worked. \"It's got a 100-foot tether flying all over the place,\" Gordon reported. Then flight controllers changed the plan. Instead of leaving the Agena behind, Gemini 11 would follow it in the same orbit, a long way back, keeping its distance with very little fuel. At 53 hours 24 minutes 56 seconds the crew made a small firing that the ground had worked out, 8.8 feet (2.7 meters) per second, adding speed and height so that the Agena passed beneath them and out in front. They watched it move swiftly across South America below. About three-quarters of the way around Earth, another firing dropped Gemini 11 into the Agena's own orbit, about 30 kilometers (16 nautical miles) behind it.",
      },
      citations: [
        voice(
          '53:02:52',
          'the capsule communicator',
          'Okay. GET B: 53:24:56; Delta-V, 8.8; ... maneuver is Posigrade up.',
          231,
          'the firing read up to the crew',
        ),
        voice('53:24:54', 'the command pilot', 'Stand by.', 241),
        titans(
          368,
          '"After they had been roped to the Agena for three hours, the pilots ended the exercise by jettisoning the spacecraft docking bar." and "Instead, the flight controllers told him to get ready for what was called a “coincident-orbit” (later renamed “stable-orbit”) rendezvous." and "The spacecraft would follow the Agena by 28 kilometers and in its exact orbital path. If the plan succeeded, the crew would, in essence, be stationkeeping at very long range and with the use of very little fuel." and "Instead of a retrograde firing, so the Agena would trail above and behind them, Conrad and Gordon added speed and height to the spacecraft\'s orbit so the target passed beneath and in front of their vehicle. When the crew saw the Agena below them, moving swiftly across the South American terrain" and "Three-quarters of a turn around the world, Conrad decreased his forward speed and, as expected, the spacecraft dropped into the Agena\'s lane 30 kilometers behind the target and with no relative velocity between the vehicles."',
        ),
        rendezvousPaper(
          'Text, page 12 (PDF page 6): "After the initial separation maneuver, the spacecraft was in a nearly circular orbit at the same altitude as the target vehicle, but with a trailing displacement of approximately 25 nautical miles." and "the rendezvous was referred to as a stable-orbit rendezvous"',
        ),
        voice(
          '53:03:57',
          'the pilot',
          "We Just got loose from the Agena. It's got a 100-foot tether flying all over the place, but we're riding the platform, Stationkeeping.",
          231,
        ),
        voice(
          '53:05:28',
          'the command pilot',
          'I hit the Jettison switch and nothing happened. I hit it again and it blew.',
          232,
        ),
        mission(
          'At about 53 hours into the mission, the crew released the tether, separated from the GATV',
        ),
      ],
      discrepancy:
        'On the Shoulders of Titans says the spacecraft was to trail the Agena by 28 km and dropped into its lane 30 km behind it; SP-138 gives a trailing displacement of about 25 nautical miles after the separation maneuver, which the flight path uses.',
      view: 'spacecraft',
    },
    {
      id: 'second-chase',
      title: 'The second chase begins',
      chapter: 'tether',
      elapsed: '065:27:00',
      text: {
        short:
          "On the last day, the Agena is far ahead. Conrad tips the spacecraft's nose up and fires the thrusters, which drops Gemini 11 into a lower orbit to start the chase.",
        more: 'When the crew woke on their 41st trip around Earth, the Agena was 46 kilometers (25 nautical miles) ahead. With the radar not working, Conrad asked how fast they would be closing in: "there is nothing we can hack out the window without a radar. I don\'t want to run into him." The ground answered, "That would be pretty slow, about 15 feet per second or so." At 65 hours 27 minutes Conrad tilted the nose 53 degrees above level flight and fired the forward thrusters, which slowed the spacecraft and moved it closer to Earth. "We started to drop down on them right away," he reported afterward.',
      },
      citations: [
        titans(
          369,
          '"when the crew broke their sleep period, in revolution 41, the target was 46 kilometers ahead" and "At 65:27 hours of flight time, Conrad tilted the spacecraft nose 53 degrees above level flight and fired the forward thrusters. This slowed the spacecraft speed and moved it closer to Earth. Now the spacecraft was in a lower orbit than the Agena and ready for the catchup maneuver." (given to the minute; seconds written as 00)',
        ),
        voice(
          '65:06:_1',
          'the capsule communicator',
          "At initiation, Gemini XI, you're going to be almost 25 miles behind. 24.9.",
          314,
          'at the start of the final approach; one digit of the time is not legible in our copy, and the line comes between 65:06:13 and 65:06:48',
        ),
        rendezvousPaper(
          'Table 2-IV, "Rendezvous Propellant Usage" (page 18, PDF page 12), XI, stable orbit, conditions at start of terminal phase: "Δh = 0 n. mi., ΔX = 25 n. mi."',
        ),
        voice(
          '65:06:02',
          'the command pilot',
          "Okay. In other words, there is nothing we can hack out the window without a radar. I don't want to run into him.",
          314,
        ),
        voice(
          '65:06:08',
          'the capsule communicator',
          'No. No. That would be pretty slow, about 15 feet per second or so.',
          314,
        ),
        voice('65:32:38', 'the command pilot', 'We started to drop down on them right away.', 315),
        nmc(
          'gemini',
          'Mission Profile: "At 4:22 a.m. on 15 September a final rerendezvous maneuver without use of the rendezvous radar, which had malfunctioned, was accomplished."',
        ),
      ],
      discrepancy:
        'On the Shoulders of Titans gives the Agena as 46 km ahead when the crew woke in revolution 41; the ground told the crew they would be 24.9 miles behind at the start of the final approach (voice transcript, about 65:06), and SP-138 gives 25 nautical miles at the start of the terminal phase, which the flight path uses.',
      view: 'spacecraft',
    },
    {
      id: 'rerendezvous',
      title: 'One more rendezvous',
      chapter: 'tether',
      elapsed: '066:40:43',
      text: {
        short:
          'On the last day, the crew chases the Agena one more time and stops about 50 feet (15 meters) from it.',
        more: 'Ground controllers worked out the steering for this chase, and the crew finished it by eye, without radar. At 66 hours 40 minutes 43 seconds Conrad reported, "Okay. We\'re Stationkeeping."',
      },
      citations: [
        voice(
          '66:39:5_ (last digit unreadable)',
          'the command pilot',
          "I'm still braking a little bit, but we're here, about 50 feet out.",
          323,
        ),
        voice('66:40:43', 'the command pilot', "Okay. We're Stationkeeping.", 323),
        mission('A rerendezvous was accomplished at 66 hours 40 minutes ground elapsed time'),
        rendezvousPaper(
          'Text, page 12 (PDF page 6): "This rendezvous was ground controlled except that the terminal braking and line-of-sight control phases were performed by the crew using visual observations (no radar)."',
        ),
        nmc(
          'gemini',
          'Mission Profile: "At 4:22 a.m. on 15 September a final rerendezvous maneuver without use of the rendezvous radar, which had malfunctioned, was accomplished."',
        ),
        fiftyFive('"coming within 50 feet of the target vehicle"'),
      ],
      discrepancy:
        'NSSDCA gives the rerendezvous as 4:22 a.m. EST (about 66:40 on the mission clock, our arithmetic) and the chronology as 66 hours 40 minutes; we follow the voice transcript, 66:40:43.',
      view: 'spacecraft',
    },
    {
      id: 'farewell',
      title: 'Goodbye, Agena',
      chapter: 'tether',
      elapsed: '067:07:45',
      text: {
        short:
          'With almost all of their fuel for chasing used up, the crew fires a small push backward and leaves the Agena behind for the last time.',
        more: 'Right after the second rendezvous, Conrad offered to do it again "when we come by," then laughed: "Want to try one for 3 percent?" They had about 5 percent of their maneuvering fuel left. Instead, the ground asked for a backward firing of 3 feet (about 1 meter) per second any time before they reached the tracking station at Carnarvon, at about 67 hours 10 minutes. Gordon noticed the tether on the Agena waving slowly, from Gemini 11\'s thruster exhaust, he thought. When Carnarvon asked at 67 hours 7 minutes 45 seconds how the firing had gone, Conrad said, "Just fine," though he had not written down when they made it. Later he said, "We made the 3 foot per second retrograde burn and left the best friend we ever had." Gordon added, "We were sorry to see that Agena go. It was very kind to us."',
      },
      citations: [
        voice(
          '67:07:45',
          'the Carnarvon capsule communicator',
          'Roger. How did your SEP burn go?',
          325,
          "the crew's 3-foot-per-second separation burn had been made by then",
        ),
        voice('67:07:47', 'the command pilot', 'Just fine.', 326),
        voice(
          '67:07:53',
          'the command pilot',
          "Sorry about that. I didn't write that down.",
          326,
          'asked what time they had burned',
        ),
        commentary(
          236,
          1,
          601,
          'Gemini Control - Houston, 67 hours, 07 minutes into the flight ... Pete Conrad has advised he has completed his separation burn from the Agena',
        ),
        voice(
          '66:40:43',
          'the command pilot',
          "Okay. We're Stationkeeping. Do you want us to do this again when we come by?",
          323,
        ),
        voice('66:40:57', 'the command pilot', '(Laughter) Want to try one for 3 percent?', 324),
        voice(
          '66:39:_7',
          'the capsule communicator',
          "Everything's looking real good and we copy your PQI as 5 percent remaining.",
          323,
          'one digit of the time is not legible in our copy; the line comes between 66:39:09 and 66:39:58',
        ),
        PQI_READING,
        voice(
          '66:41:45',
          'the capsule communicator',
          "And then all you have to do is a 3-feet-per-second Retrograde burn any time before Carnarvon, which we're showing coming up at 67:10 about.",
          324,
        ),
        titans(
          369,
          '"Gordon noticed that the tether on the target had started waving slowly and surmised that this was caused by the exhaust from Gemini XI\'s thrusters." and "Conrad later said, “We made the 3 foot [1 meter] per second retrograde burn and left the best friend we ever had.” Gordon added, “We were sorry to see that Agena go. It was very kind to us.”"',
        ),
      ],
      discrepancy:
        'On the Shoulders of Titans (page 369) says the crew broke away twelve minutes after reporting station keeping, which would be about 66:53. Asked at 67:07, the crew said they had not written the time down. The stop is at 67:07:45, by which time the firing had been made, where the flight path draws the spacecraft leaving the Agena.',
      view: 'spacecraft',
    },

    /* ------------------------------ Coming home ----------------------------- */
    {
      id: 'retrofire',
      title: 'Retrofire, and the computer takes over',
      chapter: 'home',
      elapsed: '070:41:36',
      utc: '1966-09-15T13:24:03Z',
      text: {
        short:
          "The equipment section at the back comes off, and then small rockets fire to slow Gemini 11 down so it falls out of orbit. This time the spacecraft's computer, not the pilot, steers it down through the air.",
        more: "Retrofire, the firing of small rockets that starts the trip home, came at 70 hours 41 minutes 36 seconds, at the end of the 44th trip around Earth. Just before, the crew cast off the equipment section at the back of the spacecraft; Mission Control announced it 30 seconds before retrofire. Then Conrad let the onboard computer fly the reentry: its commands went straight to the thrusters, changing the spacecraft's bank to steer it toward the landing point, while Conrad and Gordon watched the computer closely. It was the first closed-loop automatic reentry, guided by the computer's commands to the thrusters, in the American space program.",
      },
      citations: [
        chronologyTable('A', '"G.E.T. to retrofire (hr; min; sec)" row: 70:41:36'),
        nmc(
          'gemini',
          'Mission Profile: "Retrofire occurred at the end of the 44th revolution at 8:24:03 a.m. EST on 15 September. This was the first closed-loop, automatic reentry (guided by computer commands directly to the thrusters) in the U.S. space program." (UTC is our conversion)',
        ),
        commentary(
          254,
          1,
          632,
          'The Gemini 11 crew has separated the equipment adapter. 30 seconds from retrofire.',
        ),
        voice('70:43:18', 'the command pilot', '... Automatic Retrofire.', 342),
        titans(
          370,
          '"Conrad and Gordon watched the computer closely." and "Conrad then disengaged his handcontroller and put the system on automatic. When the first crossrange errors developed, the computer commanded bank angle changes."',
        ),
      ],
      discrepancy:
        "The voice transcript logs the ground's countdown ending in \"Retrofire !\" at 70:41:37. We follow the chronology's Table A, 70:41:36, which NSSDCA's 8:24:03 a.m. EST matches.",
      view: 'spacecraft',
    },
    {
      id: 'heat-shield',
      title: 'Uncovering the heat shield',
      chapter: 'home',
      elapsed: '070:43:01',
      text: {
        short:
          'Now the crew lets go of the section that held the retrorockets. That uncovers the heat shield, which will protect the cabin on the way down through the air.',
        more: 'Conrad radioed, "All right, Houston. Retrojet," at 70 hours 43 minutes 1 second: the section that had held the four solid-fuel retrorockets had been cast off. That left the cabin, with the curved heat shield across its base now bare. Mission Control was pleased with the retrofire, and the flight surgeon reported heart rates during it of 94 for Conrad and 78 for Gordon.',
      },
      citations: [
        voice(
          '70:43:01',
          'the command pilot',
          'All right, Houston. Retrojet.',
          342,
          'read as the retrograde section jettisoned, as the vehicle file draws it: our reading',
        ),
        commentary(254, 1, 632, 's/c: Houston, retro jet. HOU: Roger, retro jet.'),
        nmcCraft(
          'Reentry',
          'The retrorockets consisted of four spherical-case polysulfide ammonium perchlorate solid-propellant motors',
        ),
        nmcCraft(
          'Reentry',
          'The retrorocket module would then be jettisonned, exposing the heat shield at the base of the reentry module.',
        ),
        nmcCraft(
          'Spacecraft and Subsystems',
          'Separating the reentry module from the retrorocket section of the adaptor at its base was a curved silicone elastomer ablative heat shield.',
        ),
        commentary(
          254,
          2,
          633,
          'The retrofire officer and the Flight Director quite pleased with this retrofire.',
        ),
        commentary(
          256,
          1,
          637,
          'Heart rates during this retrofire 94 for Pete Conrad, 78 for Dick Gordon.',
        ),
      ],
      view: 'spacecraft',
    },
    {
      id: 'parachute',
      title: 'Under the parachute',
      chapter: 'home',
      elapsed: '071:13:39',
      text: {
        short:
          'Gemini 11 floats down toward the Atlantic Ocean under its big main parachute. The computer has steered it right on target.',
        more: 'Coming down through the atmosphere, Conrad reported, "We\'re right on the money and we\'re in AUTO," with the computer doing the steering. On a Gemini spacecraft, a small drogue parachute came out first; then the section at the nose was let go, pulling out the main parachute, 25.6 meters (84 feet) across. The recovery ship USS Guam had electronic contact with Gemini 11 as it hung under its main parachute, and at 71 hours 13 minutes 39 seconds the Guam radioed, "Our lookouts have you in sight on my port side."',
      },
      citations: [
        voice(
          '71:13:39',
          'Guam Control',
          'Gemini XI, this is Guam Control. Our lookouts have you in sight on my port side.',
          345,
        ),
        commentary(
          257,
          2,
          640,
          'Gemini Control and the Guam, the recovery ship, Guam has electronic contact with the spacecraft on the main chute.',
        ),
        voice(
          '71:10:03',
          'the command pilot',
          "I'm sorry, Houston. We're right on the money and we're in AUTO.",
          344,
        ),
        commentary(
          256,
          2,
          638,
          'Gemini Control tracking shows that as of now we are very close to hitting the aiming point',
        ),
        nmcCraft(
          'Reentry',
          'At an altitude of roughly 15,000 meters the astronauts would deploy a 2.4 meter drogue chute from the rendezvous and recovery section. At 3230 meters altitude the crew releases the drogue which extracts the 5.5 meter pilot parachute. The rendezvous and recovery section is released 2.5 seconds later, deploying the 25.6 meter main ring-sail parachute which is stored in the bottom of the section.',
        ),
        nmcCraft(
          'Spacecraft and Subsystems',
          'At the narrow top of the module was the cylindrical reentry control system section and above this the rendezvous and recovery section which holds the reentry parachutes.',
        ),
      ],
      view: 'earth',
    },
    {
      id: 'splashdown',
      title: 'Splashdown',
      chapter: 'home',
      elapsed: '071:17:08',
      utc: '1966-09-15T13:59:35Z',
      text: {
        short:
          'Gemini 11 splashes down in the Atlantic Ocean about 3 miles from its target, so close to the recovery ship USS Guam that the sailors can see it. A helicopter carries Conrad and Gordon to the ship.',
        more: 'The computer brought the spacecraft down 2.65 nautical miles (4.9 kilometers) from the planned point, 71 hours 17 minutes 8 seconds after liftoff. Just before the landing, Houston told the crew, "You\'re on TV now." Swimmers fastened a flotation collar around the spacecraft, Conrad and Gordon climbed out into a raft, and a helicopter lifted them to the Guam\'s deck at about 9:23 a.m. Eastern Standard Time. The ship hoisted Gemini 11 aboard at about 9:58 a.m.',
      },
      citations: [
        chronologyTable(
          'A',
          '"G.E.T. to touchdown" row (71:17:08); "Landing accuracy (n.m. from planned landing point)" row (2.65); Recovery: W/Atlantic, area 45-1, Primary, Ship U.S.S. Guam, Sept. 15, 1966, "Time (e.s.t.)" Crew 9:23 a.m. and Spacecraft 9:58 a.m.',
        ),
        nasaMission(
          'Mission Facts: "Landing Date: Sept. 15, 1966, 8:59:35 a.m. EST (13:59:35 UT)", "Landing Site: Western Atlantic Ocean, 24.25° N 70.00° W" and "Recovery Ship: U.S.S. Guam"',
        ),
        nmc(
          'gemini',
          'Mission Profile: "Splashdown in the western Atlantic at 24.25 N, 70.00 W, 4.9 km from the target point, occurred at 8:59:35 a.m. EST. The crew was picked up by helicopter and brought to the U.S.S. Guam at 9:23 a.m. and the spacecraft was recovered at 9:58 a.m."',
        ),
        voice(
          '71:13:39',
          'Guam Control',
          'Gemini XI, this is Guam Control. Our lookouts have you in sight on my port side.',
          345,
        ),
        voice(
          '71:13:45',
          'the capsule communicator',
          "Gemini XI, this is Houston. You're on TV now.",
          345,
        ),
        commentary(
          258,
          1,
          641,
          'At the present time the flotation collar is being placed around the spacecraft',
        ),
        fiftyFive(
          '"Conrad and Gordon elected to exit their spacecraft in the water and onto a life raft. Rescue crews hoisted them aboard a helicopter that flew them to the deck of the carrier"',
        ),
        titans(
          370,
          '"the spacecraft landed within 4.6 kilometers of the U.S.S. Guam, the prime recovery ship"',
        ),
      ],
      discrepancy:
        "The chronology's September 12 entry says the spacecraft landed less than three miles from the planned point, NASA's 55-years article within two miles of the target, and NSSDCA 4.9 km from it. We follow the chronology's Table A, 2.65 nautical miles. The 3 miles in the short text is our conversion of that.",
      view: 'earth',
      keyMoment: true,
    },
  ],

  whereNow: [
    {
      value: {
        object: 'Gemini XI spacecraft',
        museum: 'California Science Center',
        place: 'Los Angeles, California',
      },
      citations: [
        fiftyFive(
          'Last paragraph: "Today, the Gemini XI spacecraft is on display at the California Science Center in Los Angeles."',
        ),
        nasm(
          '"The National Aeronautics and Space Administration transferred Gemini 11 to the Smithsonian in August 1967." Display Status: "This object is not on display at the National Air and Space Museum. It is either on loan or in storage."',
        ),
      ],
    },
  ],
};

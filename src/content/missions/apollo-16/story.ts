/**
 * Apollo 16: the first landing in the Moon's highlands, April 16 to 27,
 * 1972.
 *
 * Every event time is copied from Apollo by the Numbers (NASA SP-2000-4029):
 * elapsed times exactly as its Apollo 16 Timeline prints them, and UTC from
 * that table's GMT columns. The one exception is the command module's
 * separation from the service module, whose time (265:22:33) is the one
 * Apollo by the Numbers' mission summary and the Mission Report give, not
 * its Timeline's. The Apollo 16 Mission Report's sequence of events (Table
 * 3-I) agrees with the Timeline to the second, except for the undocking and
 * that separation (see the discrepancies on the "undocking" and
 * "cm-sm-separation" events). Where another NASA source gives a different
 * value, the `discrepancy` field says what it gives and which we follow.
 *
 * Elapsed times are ground elapsed time (GET), counted from range zero
 * (17:54:00 GMT on April 16, 1972). Liftoff itself came 0.59 seconds later.
 * Mission Control moved its own clock forward twice during the flight to
 * match the flight plan; those updates are not used here, as they are not in
 * the sources' tables (Mission Report section 2.0).
 *
 * Unit conversions in the text (nautical miles to miles and kilometers,
 * miles to kilometers, feet per second to miles and kilometers per hour,
 * feet to meters, pounds to kilograms) are our arithmetic on the cited
 * values.
 *
 * Durations of a minute or more are written in the text as minutes and
 * seconds, with the source's full precision kept: the 341.92 seconds in the
 * source is "5 minutes 41.92 seconds" here. That is our arithmetic too.
 *
 * Some Timeline rows are printed to the minute only (the particles seen
 * coming from Orion at 007:18, for example); their seconds are written as
 * 00 and the text says "about". The UTC of the command module's separation
 * from the service module (19:16:33) is our arithmetic: range zero plus the
 * 265:22:33 we follow, as the Timeline's own GMT (19:16:23) goes with its
 * 265:22:23. Other arithmetic of ours in the text: the times between two
 * cited moments ("about 19 minutes later", "about 54 minutes after
 * liftoff", "about an hour later", "less
 * than a minute later", the 3 minutes 14 seconds of radio blackout from
 * 265:37:47 to 265:41:01), and the subsatellite's "about five weeks" from
 * its release on April 24 to its last signal on May 29, 1972.
 *
 * The flight path itself (orbits, burns, landing and splashdown points) is
 * described in flight.ts, not here.
 */
import type { Citation, Mission, Photo } from '../../types.ts';

/* ------------------------------------------------------------------ */
/* Source pages                                                        */
/* ------------------------------------------------------------------ */

const ABTN = 'https://www.nasa.gov/wp-content/uploads/static/history/SP-4029/';
const ABTN_SUMMARY = `${ABTN}Apollo_16a_Summary.htm`;
const ABTN_TIMELINE = `${ABTN}Apollo_16i_Timeline.htm`;
const ABTN_CREW = `${ABTN}Apollo_18-03_Crew_Information_-_Lunar_Landings.htm`;
const ABTN_CALL_SIGNS = `${ABTN}Apollo_18-17_Call_Signs.htm`;
const ABTN_EVA = `${ABTN}Apollo_18-30_Extravehicular_Activity.htm`;
const ABTN_ENTRY = `${ABTN}Apollo_18-40_Entry_Splashdown_and_Recovery.htm`;

const MISSION_REPORT =
  'https://www.nasa.gov/wp-content/uploads/static/history/alsj/a16/A16_MissionReport.pdf';

const NMC_CSM = 'https://nssdc.gsfc.nasa.gov/nmc/spacecraft/display.action?id=1972-031A';
const NMC_LM = 'https://nssdc.gsfc.nasa.gov/nmc/spacecraft/display.action?id=1972-031C';

/** A section of the Apollo by the Numbers Apollo 16 mission summary. */
function summary(section: string): Citation {
  return {
    source: 'apollo-by-the-numbers',
    locator: `Apollo 16 mission summary, "${section}" section`,
    url: ABTN_SUMMARY,
  };
}

/** A row of the Apollo by the Numbers Apollo 16 Timeline, quoted as printed. */
function timeline(row: string): Citation {
  return {
    source: 'apollo-by-the-numbers',
    locator: `Apollo 16 Timeline, row "${row}"`,
    url: ABTN_TIMELINE,
  };
}

/** One of the statistical tables in Apollo by the Numbers, Apollo 16 column. */
function table(name: string, rows: string, url: string): Citation {
  return {
    source: 'apollo-by-the-numbers',
    locator: `"${name}" table, Apollo 16 column: ${rows}`,
    url,
  };
}

/** A place in the Apollo 16 Mission Report, with its printed and PDF page. */
function report(place: string): Citation {
  return { source: 'apollo-16-mission-report', locator: place, url: MISSION_REPORT };
}

/** An NSSDCA Master Catalog spacecraft page: the command and service module, or the lunar module. */
function nmc(page: 'csm' | 'lm', section: string): Citation {
  if (page === 'csm') {
    return {
      source: 'nssdca-master-catalog',
      locator: `"Apollo 16 Command and Service Module (CSM)" (1972-031A), ${section}`,
      url: NMC_CSM,
    };
  }
  return {
    source: 'nssdca-master-catalog',
    locator: `"Apollo 16 Lunar Module /ALSEP" (1972-031C), ${section}`,
    url: NMC_LM,
  };
}

const details = (section: string): Citation => ({
  source: 'nasa-apollo-16-mission-details',
  locator: section,
});
const landingSite = (place: string): Citation => ({
  source: 'nasa-apollo-16-landing-site',
  locator: place,
});
const onTheMoon = (place: string): Citation => ({
  source: 'nasa-apollo-16-on-the-moon',
  locator: place,
});
const headsHome = (place: string): Citation => ({
  source: 'nasa-apollo-16-heads-home',
  locator: place,
});
const splashesDown = (place: string): Citation => ({
  source: 'nasa-apollo-16-splashes-down',
  locator: place,
});
const launches = (place: string): Citation => ({
  source: 'apollo-16-launches-to-the-moon',
  locator: place,
});

/** The command module's parachutes, as NSSDCA describes them (the same citation as vehicle.ts). */
const PARACHUTES: Citation = nmc(
  'csm',
  'Spacecraft and Subsystems, Command Module: the forward compartment held "the three 25.4 m diameter main parachutes, two 5 m drogue parachutes"',
);

/** The separation from the service module, as vehicle.ts cites it. */
const CM_SM_SEPARATION_TABLE = report(
  'Table 3-I, "Sequence of Events" (printed page 3-2, PDF page 15): "Command module/service module separation" at 265:22:33',
);

/** A photo from the NASA Image and Video Library, saved under public/media/apollo-16/. */
function nasaPhoto(nasaId: string, width: number, height: number, alt: string): Photo {
  return {
    src: `media/apollo-16/${nasaId.toLowerCase()}.jpg`,
    width,
    height,
    alt,
    credit: 'NASA',
    sourceUrl: `https://images.nasa.gov/details/${nasaId}`,
  };
}

/* ------------------------------------------------------------------ */
/* The mission                                                         */
/* ------------------------------------------------------------------ */

export const story: Mission = {
  id: 'apollo-16',
  program: 'apollo',
  name: 'Apollo 16',
  kind: 'flight',
  destination: 'moon',
  tour: 'every-event',

  summary: {
    text: {
      short:
        "Apollo 16 was the first visit to the Moon's rugged highlands. In 1972, John Young and Charles Duke explored the Descartes region for almost three days with a rover, while Ken Mattingly studied the Moon from orbit.",
      more: "Apollo 16 launched from Kennedy Space Center on April 16, 1972. A problem with the main engine of the command module Casper held up the landing by almost six hours, but late on April 20, Eastern time, Young and Duke set the lunar module Orion down in the Descartes highlands. In three moonwalks they drove the Lunar Roving Vehicle 26.9 kilometers (16.7 miles), set up experiments, and collected 211.00 pounds (95.71 kilograms) of rock and soil. Because of the engine problem, the flight was cut one day short. On the way home Mattingly made a spacewalk to bring in film from Casper's cameras, and the crew splashed down in the Pacific Ocean on April 27.",
    },
    citations: [
      summary('Background'),
      summary('Ascent Phase'),
      summary('Lunar Orbit/Lunar Surface Phase'),
      summary('Transearth Phase'),
      summary('Recovery'),
      summary('Conclusions'),
      report(
        'Section 2.0, "Introduction" (printed page 2-1, PDF page 13): the Descartes highlands were chosen because "an area of this type had not been previously visited"',
      ),
      report(
        'Section 1.0, "Summary" (printed page 1-1, PDF page 10): "The powered descent to the lunar surface was delayed approximately 5 3/4 hours"',
      ),
      landingSite(
        'Paragraph on the Descartes site: "the first location in the lunar highlands to be sampled"',
      ),
      details('Mission Highlights'),
    ],
  },

  crew: {
    value: [
      { name: 'John W. Young', role: 'Commander' },
      { name: 'Thomas K. Mattingly II', role: 'Command module pilot' },
      { name: 'Charles M. Duke Jr.', role: 'Lunar module pilot' },
    ],
    citations: [
      summary('Background'),
      table(
        'Crew Information - Lunar Landing Missions',
        'Commander, Command Module Pilot, and Lunar Module Pilot rows',
        ABTN_CREW,
      ),
      report(
        'Section 1.0, "Summary" (printed page 1-1, PDF page 10): "Captain John W. Young, Commander; Lt. Commander Thomas K. Mattingly II, Command Module Pilot; and Lt. Colonel Charles M. Duke, Jr., Lunar Module Pilot"',
      ),
      details('Crew'),
    ],
  },
  crewPhoto: nasaPhoto(
    's72-16660',
    1200,
    1123,
    'From left, Thomas K. Mattingly II, John W. Young, and Charles M. Duke Jr. stand in white spacesuits on a model of the lunar surface, with the Apollo 16 emblem and a picture of Earth on the blue backdrop behind them.',
  ),

  launch: {
    value: {
      utc: '1972-04-16T17:54:00Z',
      site: 'Launch Complex 39, Pad A, Kennedy Space Center, Florida',
      vehicle: 'Saturn V (SA-511)',
    },
    citations: [
      summary('Ascent Phase'),
      summary('Background'),
      timeline('Range zero.'),
      details('Launch'),
      report(
        'Section 1.0, "Summary" (printed page 1-1, PDF page 10): launched from Launch Complex 39A at 17:54:00 G.m.t. on April 16, 1972',
      ),
    ],
  },

  duration: {
    value: '265:51:05',
    citations: [
      summary('Recovery'),
      table('Entry, Splashdown and Recovery', 'Earth Splashdown, GET row', ABTN_ENTRY),
      report(
        'Section 1.0, "Summary" (printed page 1-3, PDF page 12): "Total time for the Apollo 16 mission was 265 hours, 51 minutes, and 5 seconds"',
      ),
    ],
  },

  callSigns: {
    value: [
      { craft: 'Command module', name: 'Casper' },
      { craft: 'Lunar module', name: 'Orion' },
    ],
    citations: [
      table('Call Signs', 'Command Module and Lunar Module', ABTN_CALL_SIGNS),
      summary('Background'),
      details('Payload'),
    ],
  },

  accomplishments: [
    {
      text: {
        short:
          "Apollo 16 was the first mission to explore the Moon's highlands, its hilly, rugged parts. It showed that a crew could land safely in such rough country.",
        more: 'Descartes was the first place in the lunar highlands to be sampled, and no crew had visited this kind of place before. At the time, most geologists believed the highlands had been made by volcanoes. The rocks Young and Duke found told a different story: they were breccias, rocks made of broken pieces stuck together, not the lava flows that had been widely expected. The flight also showed that the rover could drive in such hilly country, on slopes of up to 20 degrees.',
      },
      citations: [
        report(
          'Section 2.0, "Introduction" (printed page 2-1, PDF page 13): "an area of this type had not been previously visited"',
        ),
        report(
          'Section 4.11.2, "Summary of Geology" (printed pages 4-22 and 4-23, PDF pages 38 and 39): "The Cayley formation appears to consist of light- and dark-colored breccias", and "It does not consist, at least in this area, of lava flows, as had been widely supposed"',
        ),
        landingSite(
          'Paragraph on the Descartes site: "At the time, most geologists believed the highlands to be of volcanic origin"',
        ),
        details('Mission Objective'),
        summary('Conclusions'),
      ],
    },
    {
      text: {
        short:
          'On three moonwalks, Young and Duke spent more than 20 hours outside and brought home 211.00 pounds (95.71 kilograms) of Moon rocks and soil.',
        more: 'In all they were outside for 20 hours 14 minutes 14 seconds and drove the rover 26.9 kilometers (16.7 miles). Their farthest point was 15,092 feet (4.6 kilometers) from Orion. They also set up a station of experiments that sent data to Earth until 1977.',
      },
      citations: [
        summary('Lunar Orbit/Lunar Surface Phase'),
        table(
          'Extravehicular Activity',
          'Total Lunar Surface EVA, Total Duration, Total Distance Traveled, Total Samples Collected (lbm), and Maximum Distance Traveled From LM (ft) rows',
          ABTN_EVA,
        ),
        timeline('ALSEP central station turned off by ground command.'),
        nmc(
          'lm',
          'Apollo Lunar Surface Experiments Package: the central station "was turned on at 19:38 UT on 21 April 1972 and shut down along with the other ALSEP stations on 30 September 1977"',
        ),
      ],
      discrepancy:
        "NASA's mission details page and history article give 209 pounds of samples, and the Mission Report 26.7 kilometers driven. Apollo by the Numbers gives 211.00 pounds (95.71 kilograms, the official total from the Lunar Receiving Laboratory) and 26.9 kilometers, which we follow.",
    },
    {
      text: {
        short:
          'Young and Duke set up the first telescope on the Moon, a camera that took pictures of Earth and the stars in ultraviolet light, which cannot be seen from the ground on Earth.',
        more: "The far ultraviolet camera stood in Orion's shade and ran for about 51 hours. Its pictures were the first taken of the geocorona, a glow of hydrogen gas around Earth, from outside Earth's atmosphere. They showed that the glow is nearly round and reaches out more than 10 times Earth's radius, and they revealed two new belts of aurora, glowing light high in Earth's air, one on each side of Earth's magnetic equator.",
      },
      citations: [
        onTheMoon(
          'First paragraph: "set up the first telescope on the Moon"; paragraph on the first Moon walk: the far ultraviolet camera/spectrograph set up "in the LM\'s shadow"',
        ),
        details(
          'Mission Objective: "an ultraviolet stellar camera to return photography of the Earth and celestial regions in spectral bands not seen from Earth"',
        ),
        report(
          'Section 4.8, "Far Ultraviolet Camera/Spectroscope Experiment" (printed page 4-16, PDF page 32): deployed "with the camera in the shade", operated "for a span of approximately 51 hours"; imagery showed "the geocorona is nearly spherical and extends out more than 10 earth radii" and "two auroral belts - one on either side of the magnetic equator"',
        ),
        {
          ...summary('Conclusions'),
          locator:
            'Apollo 16 mission summary, "Conclusions" section: "the first photography obtained of the geocorona in the hydrogen (Lyman alpha) wavelength from outside Earth\'s atmosphere, and the discovery of two new auroral belts around Earth"',
        },
      ],
    },
    {
      text: {
        short:
          "While his crewmates were on the Moon, Ken Mattingly mapped and photographed it from orbit. On the way home he made a spacewalk to bring in the cameras' film.",
        more: "During 37 trips around the Moon on his own, he ran the cameras and instruments in the service module's science bay. He photographed the near and far sides, mapped what the surface is made of, and measured the Moon's very thin atmosphere. His results checked those of Apollo 15 and covered ground it had not.",
      },
      citations: [
        headsHome("Paragraph on Mattingly's work in lunar orbit: his 37 solo revolutions"),
        details(
          'Mission Highlights: "The results verified Apollo 15 data and provided information on lunar terrain not previously covered"',
        ),
        report(
          'Section 1.0, "Summary" (printed pages 1-2 and 1-3, PDF pages 11 and 12): orbital science, and the transearth extravehicular activity to retrieve the film cassettes',
        ),
        summary('Transearth Phase'),
      ],
    },
  ],

  chapters: [
    { id: 'launch', title: 'Launch' },
    { id: 'outbound', title: 'To the Moon' },
    { id: 'lunar-orbit', title: 'At the Moon' },
    { id: 'surface', title: 'On the Moon' },
    { id: 'return', title: 'Coming home' },
  ],

  events: [
    /* ---------------------------- Launch ---------------------------- */
    {
      id: 'liftoff',
      handsOn: 'orbit',
      title: 'Liftoff',
      chapter: 'launch',
      elapsed: '000:00:00.59',
      utc: '1972-04-16T17:54:00Z',
      text: {
        short:
          'A Saturn V rocket lifts Apollo 16 off the launch pad in Florida. Its three astronauts are headed for the highlands of the Moon, a kind of place no one has explored before.',
        more: 'Apollo 16 lifted off from Launch Complex 39, Pad A, at Kennedy Space Center at 12:54 p.m. Eastern Standard Time on April 16, 1972, under a fair sky. John Young, the commander, was making his fourth spaceflight. For Ken Mattingly, the command module pilot, and Charles Duke, the lunar module pilot, it was the first. Mattingly had been taken off the Apollo 13 crew because he might catch German measles.',
      },
      citations: [
        timeline('Liftoff (umbilical disconnected).'),
        summary('Ascent Phase'),
        summary('Launch Preparations'),
        summary('Background'),
        report(
          'Section 2.0, "Introduction" (printed page 2-1, PDF page 13): "an area of this type had not been previously visited"',
        ),
      ],
      photo: nasaPhoto(
        'S72-35345',
        1600,
        814,
        'The white Saturn V climbs on a column of flame beside its orange launch tower, seen past palm trees and scrub, with huge clouds of exhaust rolling out on both sides under a blue sky.',
      ),
      view: 'earth',
      keyMoment: true,
    },
    {
      id: 'first-stage-separation',
      title: 'First stage separates',
      chapter: 'launch',
      elapsed: '000:02:43.5',
      utc: '1972-04-16T17:56:43Z',
      text: {
        short:
          "The rocket's giant first stage shuts down and falls away. The second stage fires its engines to keep climbing.",
        more: 'The first stage, called the S-IC, shut down its engines 2 minutes 41.78 seconds after launch, about 40 miles (64 kilometers) up, and separated a moment later. The second stage, the S-II, ignited at 2 minutes 45.2 seconds. Half a minute later, the ring between the first and second stages fell away, and then the launch escape tower on top of the spacecraft was cast off.',
      },
      citations: [
        timeline('S-IC outboard engine cutoff. Maximum total inertial acceleration (3.82 g).'),
        timeline('S-IC/S-II separation command.'),
        timeline('S-II ignition.'),
        timeline('S-II aft interstage jettisoned.'),
        timeline('Launch escape tower jettisoned.'),
        summary('Ascent Phase'),
        launches(
          'Paragraph on the launch: "After burning for 2 minutes and 42 seconds and lifting the rocket to an altitude of 40 miles, the first stage engines shutoff and the stage jettisoned"',
        ),
      ],
      view: 'earth',
    },
    {
      id: 'earth-orbit-insertion',
      title: 'In orbit around Earth',
      chapter: 'launch',
      elapsed: '000:11:56.21',
      utc: '1972-04-16T18:05:56Z',
      text: {
        short:
          "About 12 minutes after liftoff, the rocket's third stage has put Apollo 16 in orbit around Earth. The crew checks that everything works before heading for the Moon.",
        more: 'The second stage shut down at 9 minutes 19.54 seconds and fell away, and the third stage, the S-IVB, took over. It shut down at 11 minutes 46.21 seconds, and Apollo 16 was in Earth orbit ten seconds later, 91.3 by 90.0 nautical miles (about 105 by 104 miles, or 169 by 167 kilometers) up, going once around Earth every 87.85 minutes. "Boy, it\'s just beautiful up here, looking out the window," Young reported. "It\'s just really fantastic. And the thing worked like a gem."',
      },
      citations: [
        timeline('S-II outboard engine cutoff.'),
        timeline('S-II/S-IVB separation command.'),
        timeline('S-IVB 1st burn cutoff and maximum total inertial acceleration (0.67 g).'),
        timeline('Earth orbit insertion. S-IVB 1st burn maximum Earth-fixed velocity.'),
        summary('Ascent Phase'),
        launches(
          "Paragraph on the launch: the second stage jettisoned at 9 minutes 20 seconds, the third stage took over, and Young's words, \"Boy, it's just beautiful up here, looking out the window. It's just really fantastic. And the thing worked like a gem.\"",
        ),
        launches(
          'Paragraph after the launch: "Together with Mission Control, they determined that all onboard systems were working nominally"',
        ),
      ],
      view: 'earth',
    },
    {
      id: 'translunar-injection',
      title: 'On the way to the Moon',
      chapter: 'launch',
      elapsed: '002:33:36.50',
      utc: '1972-04-16T20:27:36Z',
      text: {
        short:
          "After going around Earth one and a half times, the rocket's third stage fires its engine again for almost 6 minutes. This big push sends Apollo 16 toward the Moon.",
        more: 'This firing, called translunar injection, began 2 hours 33 minutes after launch and lasted 5 minutes 41.92 seconds. Ten seconds after it ended, Apollo 16 was moving at about 24,250 miles per hour (39,030 kilometers per hour). The crew named the command module Casper, after Casper the Friendly Ghost, because their white suits looked shapeless on television, and the lunar module Orion, after the constellation, because they would find their way by sighting stars.',
      },
      citations: [
        timeline('S-IVB 2nd burn ignition.'),
        timeline('Translunar injection.'),
        summary('Translunar Phase'),
        table('Call Signs', 'Command Module and Lunar Module', ABTN_CALL_SIGNS),
      ],
      view: 'journey',
    },

    /* --------------------------- To the Moon -------------------------- */
    {
      id: 'transposition-docking',
      title: 'Turning around to dock with Orion',
      chapter: 'outbound',
      elapsed: '003:21:53.4',
      utc: '1972-04-16T21:15:53Z',
      text: {
        short:
          "Casper separates from the rocket's third stage, turns around, and docks with the lunar module Orion, which is still riding on the stage.",
        more: 'Mattingly separated Casper from the stage 3 hours 4 minutes after launch, already more than 4,200 miles (6,800 kilometers) from Earth. He moved about 60 feet (18 meters) away, turned Casper around, and slowly closed in on Orion. A camera in the window sent color television to Earth, showing Orion and what Duke called "a zillion particles" traveling with them, most likely flakes of paint. Casper docked with Orion at 3 hours 21 minutes.',
      },
      citations: [
        timeline('CSM separated from S-IVB.'),
        timeline('CSM docked with LM/S-IVB.'),
        summary('Translunar Phase'),
        launches(
          'Paragraph on transposition and docking: "already more than 4,200 miles from Earth, Mattingly separated the Command and Service Module Casper from the spent stage that still held the Lunar Module (LM) Orion"; "about 60 feet away"; Duke\'s camera in the window and "a zillion particles", "most likely flakes of paint from the LM"',
        ),
      ],
      view: 'spacecraft',
    },
    {
      id: 'lm-extraction',
      title: 'Pulling Orion free',
      chapter: 'outbound',
      elapsed: '003:59:15.1',
      utc: '1972-04-16T21:53:15Z',
      text: {
        short:
          'With Orion docked to its nose, Casper pulls away from the rocket stage. Now the two spacecraft fly on together.',
        more: 'The docked spacecraft were released from the third stage 3 hours 59 minutes after launch, and the crew watched the stage drift away. Young thanked everyone who had designed and built the Saturn V for the ride. About 19 minutes later, the stage fired its own small engines to move clear. Then controllers on the ground sent it on a path to hit the Moon, so that the seismometers left there by earlier crews would feel the crash and help scientists learn what the inside of the Moon is like.',
      },
      citations: [
        timeline('CSM/LM ejected from S-IVB.'),
        timeline('S-IVB APS evasive maneuver ignition.'),
        timeline('S-IVB lunar impact maneuver - APS ignition.'),
        summary('Translunar Phase'),
        launches(
          'Paragraph after docking: "they separated the combined spacecraft from the now spent third stage and watched as they drifted apart"; the stage commanded "onto a trajectory to impact on the Moon to trigger the seismometers left on the surface by the Apollo 12, 14, and 15 crews"; Young thanked the designers and manufacturers of the Saturn V',
        ),
      ],
      view: 'spacecraft',
    },
    {
      id: 'paint-flakes',
      title: 'Flakes from Orion',
      chapter: 'outbound',
      // The Timeline prints this row to the minute (007:18, 01:12 GMT), so
      // the seconds are 00 and the text says "about".
      elapsed: '007:18:00',
      utc: '1972-04-17T01:12:00Z',
      text: {
        short:
          'The crew sees a stream of tiny flakes coming off Orion. They go into Orion to check it, and everything works.',
        more: "At about 7 hours 18 minutes, the crew reported a stream of particles coming from a panel on the outside of Orion's top half. About an hour later they went into Orion and powered it up to check it; all its systems were normal. Television pictures showed the flakes coming from the base of the panel, and fewer came off once the panel was turned out of the sunlight. Engineers worked out that the flakes were shredded paint, and that losing it would not affect anything Orion had to do.",
      },
      citations: [
        timeline('Crew reported stream of particles coming from LM.'),
        timeline('Unscheduled crew transfer to LM for system checks.'),
        timeline(
          'TV transmission to give Mission Control a view of the particle emissions started.',
        ),
        timeline('LM powered down.'),
        summary('Translunar Phase'),
        launches(
          'Paragraph after docking: "Because the crew continued to observe particles flaking from the LM, Mission Control instructed them to power up Orion"; "They found nothing abnormal during this unscheduled entry into the LM"',
        ),
      ],
      view: 'spacecraft',
    },

    /* --------------------------- At the Moon -------------------------- */
    {
      id: 'lunar-orbit-insertion',
      title: 'Into orbit around the Moon',
      chapter: 'lunar-orbit',
      elapsed: '074:28:27.87',
      utc: '1972-04-19T20:22:27Z',
      text: {
        short:
          'Behind the Moon and out of contact with Earth, Casper fires its main engine for about 6 minutes to slow down and go into orbit around the Moon.',
        more: 'The firing began 74 hours 28 minutes after launch and lasted 6 minutes 14.90 seconds. It put the spacecraft in an oval orbit 170.3 by 58.1 nautical miles (about 196 by 67 miles, or 315 by 108 kilometers) above the Moon. Coming out from behind the Moon, Young radioed, "Hello, Houston. Sweet 16 has arrived!" He was the first person to orbit the Moon on two separate missions. Soon after, Mission Control told the crew that their rocket\'s third stage had hit the Moon, and that the seismometers left by the Apollo 12, 14, and 15 crews had felt it. About four hours after arriving, a second firing lowered the orbit\'s low point to about 12.5 miles (20 kilometers).',
      },
      citations: [
        timeline('Lunar orbit insertion ignition (SPS).'),
        timeline('Lunar orbit insertion cutoff.'),
        timeline('S-IVB impact on lunar surface.'),
        timeline('Descent orbit insertion ignition (SPS).'),
        summary('Translunar Phase'),
        summary('Lunar Orbit/Lunar Surface Phase'),
        onTheMoon(
          'Paragraph on lunar orbit insertion: "Young became the first person to orbit the Moon on two separate missions"; "Hello, Houston. Sweet 16 has arrived!"; the third stage\'s impact "detected by the three seismometers left on the surface by the Apollo 12, 14, and 15 crews"',
        ),
      ],
      view: 'moon',
    },
    {
      id: 'undocking',
      title: 'Orion undocks',
      chapter: 'lunar-orbit',
      elapsed: '096:13:31',
      utc: '1972-04-20T18:07:31Z',
      text: {
        short:
          'Young and Duke, now inside Orion, undock from Casper. Ken Mattingly stays in Casper, circling the Moon.',
        more: "Young and Duke had floated into Orion and started powering it up about 11 minutes early. The two spacecraft undocked behind the Moon on their 12th trip around it, 96 hours 13 minutes after launch, and the astronauts looked each other's spacecraft over. Next, Mattingly was to fire Casper's main engine to move into a higher, rounder orbit, while Young and Duke got ready to land.",
      },
      citations: [
        timeline('CDR and LMP entered LM.'),
        timeline('LM activation and system checks.'),
        timeline('LM undocking and separation.'),
        summary('Lunar Orbit/Lunar Surface Phase'),
        onTheMoon(
          'Paragraph on undocking and the engine problem: Young and Duke "floated into the LM and powered its systems up"; "While behind the Moon on their 12th revolution, the two spacecraft undocked and the astronauts inspected each other\'s spacecraft"',
        ),
      ],
      discrepancy:
        "The Mission Report's Table 3-I gives undocking at 96:14:00, and NSSDCA's Master Catalog at 18:08:00 UT. Apollo by the Numbers and the Mission Report's Table 3-III give 96:13:31 (18:07:31 GMT), which we follow.",
      view: 'spacecraft',
    },
    {
      id: 'engine-problem',
      title: "Trouble with Casper's engine",
      chapter: 'lunar-orbit',
      // The Timeline prints this row to the minute (097:40, 19:34 GMT), so
      // the seconds are 00 and the text says "about".
      elapsed: '097:40:00',
      utc: '1972-04-20T19:34:00Z',
      text: {
        short:
          "Orion has just undocked to go and land when Casper's main engine shows a problem. The landing has to wait while engineers on Earth work out whether the engine is safe.",
        more: 'At about 97 hours 40 minutes, behind the Moon, Mattingly was checking Casper\'s engine before firing it to move into a higher, rounder orbit. A backup system that steers the engine made it swing back and forth and shake the spacecraft. "I be a sorry bird," he radioed. He put off the firing. Without that engine, the crew would have had to use Orion\'s descent engine to leave the Moon.',
      },
      citations: [
        timeline(
          'CSM checkout indicated no rate feedback and SPS engine gimbal Position indicator showed yaw oscillations. Planned circularization maneuver at 097:41:44 not performed.',
        ),
        summary('Lunar Orbit/Lunar Surface Phase'),
        report(
          'Section 1.0, "Summary" (printed page 1-1, PDF page 10): oscillations in "a secondary yaw gimbal actuator on the service propulsion system engine"',
        ),
        onTheMoon(
          'Paragraph on undocking and the engine problem: "I be a sorry bird"; "Mattingly postponed the maneuver"; "Without a working SPS, the astronauts would have to rely on the LM\'s descent engine to fire them out of lunar orbit"',
        ),
      ],
      view: 'spacecraft',
      keyMoment: true,
    },
    {
      id: 'go-for-landing',
      title: 'Cleared to land',
      chapter: 'lunar-orbit',
      elapsed: '102:30:00',
      utc: '1972-04-21T00:24:00Z',
      text: {
        short:
          "Good news from Earth: Casper's engine is safe to use, and the landing is on. Orion moves away from Casper again.",
        more: "While flight controllers studied the problem, Mattingly brought Casper back close to Orion, ready for the two to dock again or to go on. Mission Control had about 10 hours, five trips around the Moon, to find an answer before Orion's path would carry it too far west to land at Descartes. After 5 hours 45 minutes, tests and analyses showed that the engine's backup system was still usable and safe, and on the 15th trip around, Mission Control told the crew they were \"go\" to land on the next one. The two spacecraft separated again at 102 hours 30 minutes. At 103 hours 21 minutes, behind the Moon, Mattingly fired Casper's engine for 4.66 seconds to move into the orbit he would study the Moon from.",
      },
      citations: [
        timeline('Rendezvous (CSM active).'),
        timeline('LM separation from CSM.'),
        timeline('CSM orbit circularization ignition (SPS).'),
        timeline('CSM orbit circularization cutoff.'),
        summary('Lunar Orbit/Lunar Surface Phase'),
        report(
          'Section 1.0, "Summary" (printed page 1-1, PDF page 10): "A command-and-service-module-active rendezvous was performed to place the vehicles in close proximity"; "the redundant system was still usable and safe"',
        ),
        onTheMoon(
          'Paragraph on undocking and the engine problem: "Mission Control had five revolutions, about 10 hours, to develop a solution before Apollo 16\'s orbital track took it too far west to allow a landing at Descartes"; "During the 15th revolution, Mission Control informed the astronauts that they were "go" for the landing on the following orbit"',
        ),
        onTheMoon(
          'Paragraph on the descent: "At the beginning of the 16th revolution on the backside of the Moon, Mattingly completed the delayed circularization burn"',
        ),
      ],
      view: 'spacecraft',
    },
    {
      id: 'powered-descent',
      title: 'Powered descent begins',
      chapter: 'lunar-orbit',
      elapsed: '104:17:25',
      utc: '1972-04-21T02:11:25Z',
      text: {
        short:
          "Orion fires its descent engine to begin the final, 12-minute drop to the Moon's surface.",
        more: 'The descent engine fired 104 hours 17 minutes after launch, almost six hours later than planned, with Orion about 12.7 miles (20.4 kilometers) above the Moon. After about half a minute at low power, the engine throttled up. At 7,200 feet (2,200 meters), Orion pitched over to stand nearly upright, and Young and Duke could see their landing site ahead, with all the landmarks they knew from the training simulators.',
      },
      citations: [
        timeline('LM powered descent engine ignition (LM DPS).'),
        timeline('LM throttle to full-throttle position.'),
        summary('Lunar Orbit/Lunar Surface Phase'),
        report(
          'Section 1.0, "Summary" (printed page 1-1, PDF page 10): the descent "was delayed approximately 5 3/4 hours"',
        ),
        onTheMoon(
          'Paragraph on the descent: "six hours later than planned"; "For the first 26 seconds of the burn, the engine ran at 10% thrust, then increased to 93%"; "At 7,200 feet, the LM pitched over to near vertical, allowing Young and Duke to see their landing site up ahead, with all the familiar landmarks they had seen in the training simulators"',
        ),
      ],
      discrepancy:
        'NASA\'s "Apollo 16 on the Moon at Descartes" says the engine ran at low power for the first 26 seconds; Apollo by the Numbers\' Timeline puts the throttle at full at 104:17:53, 28 seconds after ignition. The text says "about half a minute".',
      view: 'moon',
    },

    /* ---------------------------- On the Moon --------------------------- */
    {
      id: 'landing',
      title: 'Landing at Descartes',
      chapter: 'surface',
      elapsed: '104:29:35',
      utc: '1972-04-21T02:23:35Z',
      text: {
        short:
          "Almost six hours late, Young and Duke land Orion in the Moon's hilly highlands, at a place called Descartes.",
        more: 'Orion touched down 12 minutes 10 seconds after its descent engine fired, at 9:23 p.m. Eastern Standard Time on April 20, 1972. Near the end, Young took over the controls to steer past a small crater the computer was heading for. Looking out the window, he said, "Well, we don\'t have to walk far to pick up rocks, Houston. We\'re among them!" Because the landing was so late, the two astronauts slept before their first moonwalk.',
      },
      citations: [
        timeline('LM powered descent engine ignition (LM DPS).'),
        timeline('LM lunar landing.'),
        summary('Lunar Orbit/Lunar Surface Phase'),
        report(
          'Section 3.3.2, "Descent" (printed page 3-7, PDF page 20): "Landing occurred 12 minutes and 10 seconds after engine ignition"',
        ),
        report(
          'Section 1.0, "Summary" (printed page 1-1, PDF page 10): the descent "was delayed approximately 5 3/4 hours"',
        ),
        onTheMoon(
          'Paragraphs on the descent and landing: Young took manual control at about 300 feet to avoid a crater; his words after touchdown; the sleep period before the first excursion',
        ),
      ],
      view: 'moon',
      keyMoment: true,
    },
    {
      id: 'first-moonwalk',
      title: 'First moonwalk',
      chapter: 'surface',
      elapsed: '118:53:38',
      utc: '1972-04-21T16:47:38Z',
      text: {
        short:
          'Young and Duke climb down to the surface and unload their rover. Young jumps high off the ground as he salutes the flag.',
        more: 'The first moonwalk began when the air was let out of Orion\'s cabin at 118 hours 53 minutes. Stepping off the ladder, Young said, "There you are: Mysterious and Unknown Descartes. Highland plains. Apollo 16 is gonna change your image." The astronauts set up the rover, an ultraviolet camera, the flag, and a station of experiments. Young tripped on a cable and broke it, so the experiment that was to measure heat flowing out of the Moon could not work. Then they drove west to Flag and Plum craters, where they picked up "Big Muley." At nearly 26 pounds (almost 12 kilograms), it was the largest single rock any Apollo crew brought back.',
      },
      citations: [
        timeline('1st EVA started (LM cabin depressurized).'),
        timeline('Lunar roving vehicle (LRV) offloaded.'),
        timeline('United States flag deployed.'),
        summary('Lunar Orbit/Lunar Surface Phase'),
        report(
          'Section 4.11.2, "Summary of Geology" (printed page 4-22, PDF page 38): "station 1 (Flag and Plum Craters)"',
        ),
        onTheMoon(
          "Paragraphs on the first Moon walk: Young's words, the far ultraviolet camera, the flag and Young's leaping salute, the broken Heat Flow Experiment cable, and Big Muley at Plum Crater",
        ),
        nmc(
          'lm',
          'ALSEP instruments: "a heat flow experiment, designed to measure the rate of heat loss from the lunar interior"',
        ),
      ],
      photo: nasaPhoto(
        'as16-113-18339',
        1600,
        1600,
        'Young, in a white spacesuit, hangs in the air a little above the gray ground as he salutes the United States flag. To the left stand the lunar module Orion and the parked rover, with the rounded slope of Stone Mountain behind, under a black sky.',
      ),
      view: 'moon',
      keyMoment: true,
    },
    {
      id: 'grand-prix',
      title: 'Grand Prix on the Moon',
      chapter: 'surface',
      elapsed: '124:54:14',
      utc: '1972-04-21T22:48:14Z',
      text: {
        short:
          'Near the end of the first moonwalk, Duke films Young driving the rover over bumps and in and out of craters, throwing up dust from all four wheels. They call it the Grand Prix.',
        more: 'The drive showed what the rover could do. Afterwards Duke set up an experiment near Orion to collect samples of the solar wind, which he would take down at the end of the last moonwalk and bring back to Earth. The two climbed back into Orion with their samples, and the cabin was filled with air again at 126 hours 4 minutes. The first moonwalk had lasted 7 hours 11 minutes 2 seconds. They had driven 4.2 kilometers (2.6 miles) and collected 65.92 pounds (29.9 kilograms) of rock and soil.',
      },
      citations: [
        timeline(
          'Arrived at station 3/10. Performed grand prix with LRV, retrieved core sample, armed the active seismic experiment mortar package, and departed for LM.',
        ),
        timeline('Solar wind composition experiment deployed.'),
        timeline('1st EVA ended (LM cabin repressurized).'),
        summary('Lunar Orbit/Lunar Surface Phase'),
        table('Extravehicular Activity', 'First Surface EVA, Duration row', ABTN_EVA),
        nmc(
          'lm',
          'Description: "the solar wind composition experiment which collected samples of solar wind for return to Earth"',
        ),
        onTheMoon(
          'Paragraph on the end of the first Moon walk: Duke "filmed Young driving it over the undulating terrain, kicking up rooster tails of dust with all four wheels, bouncing in and out of craters. The astronauts nicknamed this event the Grand Prix"; the Solar Wind Collection experiment, retrieved "at the end of the third Moon walk for return to Earth"; and the caption below it, "a demonstration of the Lunar Roving Vehicle\'s driving capabilities"',
        ),
      ],
      view: 'moon',
    },
    {
      id: 'second-moonwalk',
      title: 'Up the side of Stone Mountain',
      chapter: 'surface',
      elapsed: '142:39:35',
      utc: '1972-04-22T16:33:35Z',
      text: {
        short:
          'On their second drive, Young and Duke steer the rover up the slope of Stone Mountain to collect rocks high above their landing site.',
        more: "They drove 3.2 miles (5.1 kilometers) south to their first stop, near Cinco Craters, and parked on the mountain's slope. From there they could see Orion on the plain 2.5 miles (4.0 kilometers) away and 430 feet (131 meters) below. Gathering samples on the slope was the hardest work of the mission. On the way back they stopped at several more craters. This moonwalk lasted 7 hours 23 minutes 9 seconds, the longest yet, and brought back 63.93 pounds (29.0 kilograms) of rock and soil.",
      },
      citations: [
        timeline('2nd EVA started (LM cabin depressurized).'),
        timeline('2nd EVA ended (LM cabin repressurized).'),
        summary('Lunar Orbit/Lunar Surface Phase'),
        table(
          'Extravehicular Activity',
          'Second Surface EVA, Duration and Samples Collected (lbm) rows',
          ABTN_EVA,
        ),
        details(
          'Mission Highlights: "Second EVA began with drive south to Stone Mountain, where surface and core samples were collected at two stations in the area of Cinco Craters"',
        ),
        onTheMoon(
          'Paragraphs on the second Moon walk: the 3.2-mile drive, the view of the LM 2.5 miles away and 430 feet lower, the most difficult work of the mission, and the longest Moon walk to that time',
        ),
      ],
      view: 'moon',
    },
    {
      id: 'third-moonwalk',
      title: 'North Ray Crater',
      chapter: 'surface',
      elapsed: '165:31:28',
      utc: '1972-04-23T15:25:28Z',
      text: {
        short:
          'On the last drive, Young and Duke go north to North Ray Crater, the biggest crater any Apollo crew explored. On its rim sits a boulder as big as a house.',
        more: 'Because the landing had been late, this moonwalk was cut to about five hours, and four planned stops were dropped. North Ray Crater is about 1,500 feet (460 meters) wide. The astronauts took samples from the giant boulder, which they called House Rock. At another boulder, Shadow Rock, Duke crawled under an overhang to scoop up soil that had probably always been in shadow.',
      },
      citations: [
        timeline('3rd EVA started (LM cabin depressurized).'),
        summary('Lunar Orbit/Lunar Surface Phase'),
        report(
          'Section 4.11.1, "Sample Collection" (printed page 4-22, PDF page 38): the third extravehicular activity was "limited to 5 hours"; at station 13, "a soil sample that had probably been in permanent shadow was obtained from the base of a large overhang"',
        ),
        onTheMoon(
          'Paragraphs on the third Moon walk: North Ray Crater, "the largest crater – 1,500 feet in diameter and two hundred feet deep – explored by any Apollo crew"; House Rock; Shadow Rock',
        ),
      ],
      view: 'moon',
    },
    {
      id: 'last-moonwalk-ends',
      title: 'The last moonwalk ends',
      chapter: 'surface',
      elapsed: '171:11:31',
      utc: '1972-04-23T21:05:31Z',
      text: {
        short:
          'Young parks the rover where its TV camera can watch Orion leave. Then he and Duke climb the ladder for the last time and close the hatch.',
        more: 'Young parked the rover about 300 feet (91 meters) east of Orion. Before going in, Duke left a photo of his family on the Moon. There had been no time for the sports the two had planned for the low gravity, but Young did five high jumps, reaching 2.3 feet (0.7 meters), and Duke jumped 2.7 feet (0.8 meters) and fell over backwards, unhurt. The cabin was filled with air again at 171 hours 11 minutes. This moonwalk had lasted 5 hours 40 minutes 3 seconds, and in all three, Young and Duke had spent 20 hours 14 minutes 14 seconds outside.',
      },
      citations: [
        timeline('Departed for LRV final parking area.'),
        timeline('3rd EVA ended (LM cabin repressurized).'),
        summary('Lunar Orbit/Lunar Surface Phase'),
        table('Extravehicular Activity', 'Third Surface EVA, Duration row', ABTN_EVA),
        onTheMoon(
          'Last paragraph on the third Moon walk: Duke left "a photo of his family"; the Descartes Olympics not performed "Due to lack of time"; Young\'s five high jumps "reaching a height of 2.3 feet"; Duke\'s jump "to a height of 2.7 feet" and fall "without injury or damage to his suit"; "Young parked the Rover 300 feet east of the LM, from where its TV camera later observed the liftoff"; "closed the hatch, and repressurized the LM"',
        ),
      ],
      view: 'moon',
    },

    /* ---------------------------- Coming home --------------------------- */
    {
      id: 'lunar-liftoff',
      title: 'Liftoff from the Moon',
      chapter: 'return',
      elapsed: '175:31:47.9',
      utc: '1972-04-24T01:25:47Z',
      text: {
        short:
          "Orion's top half lifts off, leaving its bottom half and the rover behind, and climbs back to orbit to meet Mattingly in Casper.",
        more: 'The ascent engine fired at 175 hours 31 minutes, after Orion had been on the Moon for 71 hours 2 minutes 13 seconds, and the rover\'s TV camera showed the liftoff on Earth. "What a ride! What a ride!" Duke called out.',
      },
      citations: [
        timeline('LM lunar liftoff ignition (LM APS).'),
        summary('Lunar Orbit/Lunar Surface Phase'),
        headsHome("Paragraph on the liftoff: Duke's words"),
      ],
      view: 'moon',
    },
    {
      id: 'closing-in',
      title: 'Closing in on Casper',
      chapter: 'return',
      elapsed: '176:26:05',
      utc: '1972-04-24T02:20:05Z',
      text: {
        short:
          'Orion fires its engine for a few seconds. The push puts it on a path that climbs up to meet Casper.',
        more: "This firing, called terminal phase initiation, came 176 hours 26 minutes after launch, about 54 minutes after liftoff from the Moon. It lasted 2.5 seconds and changed Orion's orbit to 64.2 by 40.1 nautical miles (about 74 by 46 miles, or 119 by 74 kilometers). Orion had already made one small adjustment, at 175 hours 42 minutes, and it made two small corrections on the way up.",
      },
      citations: [
        {
          source: 'apollo-by-the-numbers',
          locator: 'Apollo 16 Lunar Orbit Phase table, "LM terminal phase initiation ignition" row',
          url: `${ABTN}Apollo_16g_Lunar_Orbit_Phase.htm`,
        },
        timeline('Terminal phase initiation ignition (LM APS).'),
        timeline('Terminal phase initiation cutoff.'),
        timeline('Vernier adjustment.'),
        timeline('LM 1st midcourse correction.'),
        timeline('LM 2nd midcourse correction.'),
        timeline('LM lunar liftoff ignition (LM APS).'),
        {
          ...summary('Lunar Orbit/Lunar Surface Phase'),
          locator:
            'Apollo 16 mission summary, "Lunar Orbit/Lunar Surface Phase" section: "First, a vernier adjustment was made at 175:42:18 at an altitude of 11.2 n mi. Then the terminal phase was initiated with a 2.5 second maneuver at 176:26:05. This maneuver brought the ascent stage to an orbit of 64.2 by 40.1 n mi."',
        },
      ],
      view: 'spacecraft',
    },
    {
      id: 'docking',
      title: 'Back together',
      chapter: 'return',
      elapsed: '177:41:18',
      utc: '1972-04-24T03:35:18Z',
      text: {
        short:
          'Orion catches up with Casper, and the two spacecraft dock. Young and Duke are back with Mattingly.',
        more: 'As the two spacecraft flew side by side, Orion turned all the way around so that Mattingly could look at and photograph damage to its outside panels, seen in the liftoff pictures, and then Mattingly turned Casper around for Young and Duke to look over. Mattingly docked smoothly 177 hours 41 minutes after launch. Orion and Casper had been apart for 81 hours 27 minutes 47 seconds.',
      },
      citations: [
        timeline('Terminal phase finalize.'),
        timeline('CSM/LM docked.'),
        summary('Lunar Orbit/Lunar Surface Phase'),
        headsHome(
          'Paragraph on the liftoff and docking: "As the two spacecraft began station-keeping"; "Orion performed a 360-degree pirouette so Mattingly could examine and photograph damage to the LM\'s external panels that controllers noted from the liftoff footage"; "Mattingly put Casper through a 360-degree rotation"; "Mattingly brought Casper in for a smooth docking"',
        ),
      ],
      view: 'spacecraft',
    },
    {
      id: 'ascent-stage-jettison',
      title: 'Letting Orion go',
      chapter: 'return',
      elapsed: '195:00:12',
      utc: '1972-04-24T20:54:12Z',
      text: {
        short:
          "With the crew and Moon samples safely in Casper, the astronauts let go of Orion's top half. It begins to tumble and is left behind in orbit around the Moon.",
        more: 'That morning, Mission Control had told the crew that because of the earlier engine trouble, they would leave lunar orbit a day early. They moved the samples, film, and equipment into Casper and let Orion go 195 hours after launch. Orion began tumbling at about 3 degrees per second, perhaps because a circuit breaker had been left open, so it could not be steered down onto the Moon as planned. It stayed in orbit around the Moon until it crashed; when that happened is not known for sure.',
      },
      citations: [
        timeline('LM ascent stage jettisoned.'),
        timeline('CSM separation maneuver.'),
        summary('Lunar Orbit/Lunar Surface Phase'),
        {
          source: 'apollo-by-the-numbers',
          locator: 'Apollo 16 mission summary, footnote 1',
          url: ABTN_SUMMARY,
        },
        headsHome(
          'Paragraph on the next morning: "they decided to have Apollo 16 leave lunar orbit one day early"; Orion "began to tumble shortly after undocking", and Mission Control "could not control Orion to deorbit it at a pre-selected site"',
        ),
        report(
          'Section 3.3.4, "Lunar Module Deorbit Maneuver" (printed page 3-7, PDF page 20): attitude control was lost after jettison, and the ascent stage remained in lunar orbit',
        ),
      ],
      discrepancy:
        'Apollo by the Numbers\' mission summary says the ascent stage remained in lunar orbit for about a year, and adds in a footnote that later analysis indicated it struck the Moon before Apollo 17 began, though no data were available to confirm it. NASA\'s "Apollo 16 Heads Home to Earth" says it crashed about one year later. It says a faulty switch setting made Orion tumble; Apollo by the Numbers says it may have been a guidance circuit breaker left open, which we follow.',
      view: 'spacecraft',
    },
    {
      id: 'subsatellite',
      title: 'A small satellite for the Moon',
      chapter: 'return',
      elapsed: '196:02:09',
      utc: '1972-04-24T21:56:09Z',
      text: {
        short:
          "Before heading home, the crew launches a small satellite from Casper's science bay into orbit around the Moon.",
        more: "The Particles and Fields Subsatellite was released behind the Moon about an hour after Orion was let go. It carried instruments to measure charged particles and magnetic fields, and tracking it would show where the Moon's gravity pulls unevenly. It was meant to go into a higher orbit, but because of the engine trouble, the firing that would have raised Casper's orbit first was skipped. In its lower orbit, the satellite crashed onto the Moon's far side on May 29, 1972, after about five weeks instead of the year planned.",
      },
      citations: [
        timeline('Subsatellite deployed.'),
        timeline('Final telemetry from subsatellite (just before lunar surface impact).'),
        summary('Lunar Orbit/Lunar Surface Phase'),
        headsHome(
          'Paragraph on the next morning: "behind the Moon, the astronauts released the Particle and Fields subsatellite. But because they skipped the maneuver to raise their orbit, the subsatellite entered a lower than planned orbit, and instead of operating for one year, crashed onto the Moon\'s farside on May 29, 1972"',
        ),
        nmc(
          'csm',
          'Spacecraft and Subsystems, Service Module: the SIM bay held "a small subsatellite to be put into lunar orbit"',
        ),
      ],
      view: 'spacecraft',
    },
    {
      id: 'transearth-injection',
      title: 'Heading home',
      chapter: 'return',
      elapsed: '200:21:33.07',
      utc: '1972-04-25T02:15:33Z',
      text: {
        short:
          'Behind the Moon, Casper fires its main engine for almost 3 minutes to leave lunar orbit and head back to Earth.',
        more: 'The firing, called transearth injection, began 200 hours 21 minutes after launch, a day earlier than first planned, and lasted 2 minutes 42.29 seconds. Apollo 16 had circled the Moon 64 times over 125 hours 49 minutes 32.59 seconds. Coming around the Moon, the crew took their last pictures of Earth rising, and Young radioed that "morale around here just went up a couple of hundred percent."',
      },
      citations: [
        timeline('Transearth injection ignition (SPS).'),
        timeline('Transearth injection cutoff.'),
        summary('Lunar Orbit/Lunar Surface Phase'),
        headsHome(
          'Paragraphs on transearth injection and after: "they fired Casper\'s SPS engine for the two-minute, 42-second Trans-Earth Injection maneuver"; "they snapped their last Earthrise photos"; Young: "morale around here just went up a couple of hundred percent"',
        ),
      ],
      view: 'journey',
    },
    {
      id: 'spacewalk',
      title: 'A spacewalk on the way home',
      chapter: 'return',
      elapsed: '218:39:46',
      utc: '1972-04-25T20:33:46Z',
      text: {
        short:
          'On the way home, Mattingly climbs out of Casper, far out in space, to bring in the film from the cameras on the side of the service module.',
        more: 'Duke stood in the open hatch and passed the film cassettes to Young inside, while a TV camera Mattingly had set up showed the spacewalk on Earth. Mattingly made two trips to the science bay, looked over the instruments, and held a small experiment out toward the Sun for ten minutes to learn how microbes respond to space.',
      },
      citations: [
        timeline('Transearth EVA started (Mattingly).'),
        summary('Transearth Phase'),
        table('Extravehicular Activity', 'Transearth EVA, Participant row', ABTN_EVA),
        headsHome(
          'Paragraph on the spacewalk: the TV camera, two trips to the SIM bay, Duke in the open hatch, the microbial experiment pointed at the Sun for 10 minutes',
        ),
      ],
      discrepancy:
        "NSSDCA's Master Catalog gives the start as 20:43 UT. Apollo by the Numbers gives 218:39:46 (20:33:46 GMT), which matches the start time in the Mission Report's Table 3-I; we follow it.",
      photo: nasaPhoto(
        'S72-37001',
        1600,
        1115,
        "A film frame taken from the open hatch: Mattingly, in a white spacesuit and a helmet with a red stripe, floats outside the spacecraft against black space. The back of Duke's white helmet fills the lower left corner.",
      ),
      view: 'spacecraft',
      keyMoment: true,
    },
    {
      id: 'spacewalk-ends',
      title: 'Back inside with the film',
      chapter: 'return',
      elapsed: '220:03:28',
      utc: '1972-04-25T21:57:28Z',
      text: {
        short:
          "Mattingly floats back into Casper, and the hatch is closed. The film from the science bay's cameras is safely inside.",
        more: 'Mattingly began to come back in at about 219 hours 50 minutes, and the spacewalk ended at 220 hours 3 minutes. He had been outside for 1 hour 23 minutes 42 seconds. Apollo 16 was then about 197,000 miles (317,000 kilometers) from Earth. With the three moonwalks, the crew had spent 22 hours 17 minutes 36 seconds outside during the flight.',
      },
      citations: [
        timeline('Ingress and hatch closing started.'),
        timeline('Transearth EVA ended.'),
        summary('Transearth Phase'),
        table('Extravehicular Activity', 'Transearth EVA, Duration row', ABTN_EVA),
        headsHome(
          'Paragraph on the spacewalk: "Mattingly then reentered the spacecraft and closed the hatch"; "Apollo 16 had closed the distance to Earth to 197,000 miles"',
        ),
      ],
      discrepancy:
        "NSSDCA's Master Catalog gives the spacewalk's length as 1 hour 24 minutes. Apollo by the Numbers gives 1 hour 23 minutes 42 seconds, which matches the start and end times in the Mission Report's Table 3-I; we follow it.",
      view: 'spacecraft',
    },
    {
      id: 'cm-sm-separation',
      title: 'Letting go of the service module',
      chapter: 'return',
      elapsed: '265:22:33',
      utc: '1972-04-27T19:16:33Z',
      text: {
        short:
          'Shortly before reaching Earth, the crew lets go of the service module. Only the cone-shaped command module will come home.',
        more: "The service module, with Casper's main engine and the science bay, was cast off 265 hours 22 minutes after launch, a little more than 3,000 miles (4,800 kilometers) above Earth. The crew then turned Casper so that its heat shield faced the way it was going.",
      },
      citations: [
        CM_SM_SEPARATION_TABLE,
        summary('Recovery'),
        timeline('CM/SM separation.'),
        nmc(
          'csm',
          'Mission Profile: "The CM separated from the SM on 27 April at 19:16:33 UT"; Spacecraft and Subsystems, Service Module: the main propulsion engine and the SIM bay',
        ),
        splashesDown(
          'Paragraph on the last day: "separated from the Service Module at an altitude of a little more than 3,000 miles. They maneuvered Casper so its heat shield faced in the direction of flight"',
        ),
      ],
      discrepancy:
        "Apollo by the Numbers' Apollo 16 Timeline gives the separation from the service module at 265:22:23 (19:16:23 GMT). Its mission summary and the Mission Report's Table 3-I give 265:22:33, which we follow; NSSDCA's Master Catalog gives 19:16:33 UT.",
      view: 'spacecraft',
    },
    {
      id: 'entry',
      title: 'Entering the atmosphere',
      chapter: 'return',
      elapsed: '265:37:31',
      utc: '1972-04-27T19:31:31Z',
      text: {
        short:
          "Casper reaches the top of Earth's atmosphere moving at about 24,680 miles per hour (39,720 kilometers per hour). The air begins to slow it down.",
        more: 'Entry is counted from 400,000 feet, about 76 miles (122 kilometers) up, which Casper reached 265 hours 37 minutes after launch, after a coast of 65 hours 13 minutes 16 seconds from the Moon. The squeezed air formed a sheath of plasma around the capsule that cut off radio contact for 3 minutes 14 seconds. As the air slowed Casper, the crew felt a peak of 7.19 g, about seven times their normal weight.',
      },
      citations: [
        timeline('Entry.'),
        timeline('Communication blackout started.'),
        timeline('Communication blackout ended.'),
        summary('Recovery'),
        table(
          'Entry, Splashdown and Recovery',
          'Earth Entry GET, Velocity (ft/sec), and Maximum g rows',
          ABTN_ENTRY,
        ),
        splashesDown(
          'Paragraph on the last day: entry interface "at about 400,000 feet"; "The spacecraft\'s motion compressed the molecules of the thin air to create a sheath of plasma around the capsule, blocking out communications"; "a force of about 7 g"',
        ),
      ],
      discrepancy:
        'NASA\'s "Apollo 16 Splashes Down" gives the entry speed as 24,663 miles per hour and says radio contact was lost for about three and a half minutes. Apollo by the Numbers gives the speed as 36,196.1 feet per second (about 24,680 miles per hour, our conversion) and puts the blackout from 265:37:47 to 265:41:01, which we follow.',
      view: 'earth',
    },
    {
      id: 'parachutes',
      title: 'Parachutes open',
      chapter: 'return',
      elapsed: '265:45:26',
      utc: '1972-04-27T19:39:26Z',
      text: {
        short:
          'Two small drogue parachutes open as Casper falls toward the Pacific Ocean. Less than a minute later, three big main parachutes open.',
        more: 'At about 24,000 feet (7,300 meters), Casper cast off the cover over its top so that the drogue parachutes could come out, 265 hours 45 minutes after launch. They slowed it to about 170 miles per hour (270 kilometers per hour). At 10,000 feet (3,000 meters), the three main parachutes, each 83 feet (25.4 meters) across, opened. Television showed Casper coming down on its parachutes, and the recovery ship already had it on radar.',
      },
      citations: [
        timeline('Forward heat shield jettisoned.'),
        timeline('Drogue parachute deployed'),
        timeline('Main parachute deployed.'),
        timeline('Radar contact with CM by recovery ship.'),
        summary('Recovery'),
        PARACHUTES,
        splashesDown(
          'Paragraph on the parachutes: "Casper jettisoned its forward heat shield, also known as the apex cover, at 24,000 feet to enable the two drogue parachutes to deploy to help stabilize and slow the spacecraft to 170 miles per hour. At 10,000 feet, the three 83-foot-wide main parachutes deployed"',
        ),
      ],
      view: 'earth',
    },
    {
      id: 'splashdown',
      title: 'Splashdown',
      chapter: 'return',
      elapsed: '265:51:05',
      utc: '1972-04-27T19:45:05Z',
      text: {
        short:
          'Casper splashes down under three parachutes in the Pacific Ocean, close to the Navy recovery ship USS Ticonderoga.',
        more: 'Splashdown came 265 hours 51 minutes 5 seconds after launch, 2.7 nautical miles (5.0 kilometers) from Ticonderoga. Casper landed upside down, but three balloons inflated and turned it upright in 4 minutes 25 seconds. A helicopter carried the crew to the ship, and they were aboard 37 minutes after splashdown.',
      },
      citations: [
        timeline('Splashdown (went to apex-down).'),
        timeline('CM returned to apex-up position.'),
        summary('Recovery'),
        table(
          'Entry, Splashdown and Recovery',
          'Earth Splashdown GET, Distance To Recovery Ship (n mi), Minutes To Crew Pickup, and Recovery Ship rows',
          ABTN_ENTRY,
        ),
        splashesDown(
          'Paragraph on splashdown and recovery: "Three self-inflating balloons righted the spacecraft"',
        ),
      ],
      photo: nasaPhoto(
        's72-36293',
        1600,
        1531,
        'Seen from above, the command module hits the dark blue Pacific in a burst of white spray, under three red-and-white striped parachutes.',
      ),
      view: 'earth',
      keyMoment: true,
    },
  ],

  whereNow: [
    {
      value: {
        object: 'Command module Casper',
        museum: 'U.S. Space and Rocket Center',
        place: 'Huntsville, Alabama',
      },
      citations: [
        {
          source: 'nssdca-apollo-current-locations',
          locator: 'Apollo 16, Command Module "Casper"',
        },
        nmc('csm', 'Mission Profile'),
        {
          source: 'nasm-apollo-16-command-module',
          locator:
            'Object description ("NASA transferred the Apollo 16 Command Module to the Smithsonian Institution in 1974") and Display Status ("not on display at the National Air and Space Museum. It is either on loan or in storage")',
        },
      ],
      discrepancy:
        'NSSDCA\'s Master Catalog page for the command and service module names the Alabama Space and Rocket Center in Huntsville. NSSDCA\'s "Where are they now?" page names the U.S. Space and Rocket Center in Huntsville, which we follow.',
    },
  ],
};

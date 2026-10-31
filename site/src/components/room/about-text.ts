// The six rooms' About panels ("How this room was made"), as data: the words and pictures the room's panel shows,
// keyed by the island id (the mountain room is `high-places`). Written from the making-of dossier
// (~/Documents/ChatGPT/Portfolio/dossiers/website/, its six *-room.md files and their receipts) on October 21, 2026.
// Every word here is a draft for Jack; nothing on this page is approved yet.
//
// What each part holds (the shape is islands/page/about-types.ts):
//   stood   the place and its record: for a room, what the dossier's About proposal gives it (the observatory's minute
//           record, the dune photograph as the ground, the 68 frames as the lake, the 1912 linen drawing, the nave
//           through the arch, the sun leaving Mount Moran), with one number
//   made    the datasets and sources as credits, in the wording of the room's colophon where it has one (Holy Cities'
//           colophon has no data credits yet and Wyoming's room has no colophon: those two are from the dossier's tables)
//   hard    one wall, before and after
//   notice  one precision fact
//
// Every number has a `// receipt:` line above it: the dossier file and line, and the receipt file where there is one.
// Status words are the dossier's: verified (rechecked, with a receipt), reported (a log or status file says so),
// derived (arithmetic shown). Nothing the dossier marks open is used. The pictures and where each came from are listed
// in site/public/about/<id>-room/SOURCES.md.
import type { RoomAboutPanel } from '../../islands/page/about-types';
import type { IslandId } from '../../islands/page/words';

const OSM = 'https://www.openstreetmap.org/copyright';
const OPEN_METEO = 'https://open-meteo.com/';
const HYG = 'https://codeberg.org/astronexus/hyg';
const COPERNICUS_DEM = 'https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM';
/** The Copernicus DEM's notice, as the rooms' colophons print it. */
const COPERNICUS_DEM_FROM = 'Copernicus DEM GLO-30, © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018';

export const ABOUT: Record<IslandId, RoomAboutPanel> = {
  abisko: {
    id: 'abisko',
    stood: {
      // receipt: one reading a minute across the four nights (20 to 23 March 2025): abisko-room.md:216 (verified),
      //   receipts/abisko-room/magnetometer-and-kp.txt (n 720, missing 0, each night)
      text:
        "The sky above my aurora photographs replays a record: the Abisko observatory's magnetometer, one reading a minute across my four nights there. The record sets how bright and restless the curtains are; their shapes are drawn. The stars stand where they stood for each minute.",
      // receipt: −926 nT at 03:12 CET on 22 March: abisko-room.md:217 (verified + derived);
      //   receipts/abisko-room/magnetometer-and-kp.txt:2 (night from 2025-03-21T16:00Z, min dX −926.2 at minute 612 =
      //   02:12 UTC = 03:12 CET); the room's own readout at that minute says "ΔX −926 nT" (the picture)
      number: 'The field fell 926 nT at 03:12 CET on 22 March, the deepest dip of the trip',
      picture: {
        src: '/about/abisko-room/storm-minute.jpg',
        width: 1600,
        height: 1150,
        alt: 'A drawn aurora overhead above a dark skyline, with the line of the magnetic field across four nights below it and its marker at the storm.',
        caption: 'Held at 03:12 CET on 22 March, over the record of all four nights.',
      },
    },
    made: [
      {
        what: 'Magnetic field, by the minute',
        from: 'Abisko observatory (ABK), Sveriges geologiska undersökning, through INTERMAGNET',
        licence: 'INTERMAGNET conditions of use',
        href: 'https://intermagnet.org/data_conditions.html',
      },
      { what: 'Kp index', from: 'GFZ German Research Centre for Geosciences', licence: 'CC BY 4.0', href: 'https://doi.org/10.5880/Kp.0001' },
      { what: 'Stars', from: 'HYG database v4.4 (astronexus)', licence: 'CC BY-SA 4.0', href: HYG },
      { what: 'Skyline and relief, 30 m', from: COPERNICUS_DEM_FROM, licence: 'Copernicus DEM licence', href: COPERNICUS_DEM },
      { what: 'Weather, modelled', from: 'Open-Meteo Historical Weather API (ECMWF IFS)', licence: 'CC BY 4.0', href: OPEN_METEO },
      { what: 'Outline of Torneträsk', from: 'OpenStreetMap contributors', licence: 'ODbL', href: OSM },
    ],
    // (no "hard part": the one it had, the aurora frames' dates, is not told, by Jack's word of October 28, 2026)
    // receipt: the moon's highest on 20 to 23 March 2025 was −4.2°, −6.5°, −7.4°, −6.7°: abisko-room.md:219 (verified),
    //   receipts/abisko-room/sun-moon.txt:9-12
    notice: 'The moon never rose on any of my four nights; at its highest it stayed 4.2° below the horizon.',
  },

  'sand-to-sea': {
    id: 'sand-to-sea',
    stood: {
      // receipt: the dunes south-east of Zagora by phone GPS on the afternoon of 3 April 2025: sand-to-sea-room.md:148
      //   (reported, status:135), and the room's colophon ("The desert south-east of Zagora"); distances read from the
      //   ripples' spacing: sand-to-sea-room.md:149 and :284 (reported); one night at the camp: sand-to-sea-room.md:150
      text:
        'The dune scene stands on my photograph of the desert south-east of Zagora, taken on the afternoon of 3 April 2025, and the worm\'s distances are read from the spacing of its ripples. I spent one night at the camp, and the sky over it is computed for that night and place.',
      // receipt: 31,564 stars, precessed to the date and turned by sidereal time over the camp: sand-to-sea-room.md:274
      //   (count verified, method reported); receipts/sand-to-sea-room/derived-numbers.txt:3 (189,384 B / 6 = 31,564)
      number: '31,564 stars placed for the night of 3 April 2025 over the camp',
      picture: {
        src: '/about/sand-to-sea-room/worm-on-the-dunes.jpg',
        width: 1600,
        height: 960,
        alt: 'A sandworm risen on a far dune in a photograph of the desert, with a small drawn figure walking across the sand in front.',
        caption: 'The worm on the far dune, drawn into my photograph. The figure is me.',
      },
    },
    made: [
      { what: 'Stars', from: 'HYG database v4.4 (astronexus)', licence: 'CC BY-SA 4.0', href: HYG },
      {
        what: 'Weather and wind, modelled',
        from: 'Open-Meteo (ERA5, ECMWF IFS); contains modified Copernicus Climate Change Service information',
        licence: 'CC BY 4.0',
        href: OPEN_METEO,
      },
      {
        what: 'Greenness from orbit',
        from: 'MODIS MOD13Q1 NDVI, 7 April 2025, through the ORNL DAAC subsets service',
        licence: 'NASA data, free to reuse with credit',
        href: 'https://modis.ornl.gov/rst/api/v1/',
      },
      { what: 'The light at Cap de Formentor', from: 'Autoritat Portuària de Balears' },
    ],
    hard: {
      // receipt: "a computer game from 2008": sand-to-sea-room.md:29 and :312 (his review, reported); his three dune
      //   frames as the bar: sand-to-sea-room.md:217-218 (status:101)
      before:
        'Dunes drawn in code, worm and all, looked like a computer game from 2008 beside my photographs. Three of my own dune frames became the bar any sand had to meet.',
      after:
        "The answer was to stop generating sand. My photograph is the ground and only what the wind lifts is animated; the worm is drawn through the photograph's own lens.",
      pictures: [
        {
          src: '/about/sand-to-sea-room/code-drawn-dunes.jpg',
          width: 1600,
          height: 864,
          alt: 'Smooth orange dunes and a ribbed arch of a worm, all drawn in code, under a pale sky.',
          caption: 'Dunes drawn in code.',
        },
        {
          src: '/about/sand-to-sea-room/worm-in-my-photograph.jpg',
          width: 1600,
          height: 507,
          alt: 'Two desert photographs side by side: on the left a worm rises from a dune in a haze of blown sand; on the right the same dunes without it.',
          caption: 'The first worm drawn into my photograph, beside another of my frames from that afternoon.',
        },
      ],
    },
    // receipt: the worm-walk video filmed at the camp, 21.9 km = 13.6 mi from where DSC_5107 was taken:
    //   sand-to-sea-room.md:151 and :286 (GPS reported, distance derived); receipts/sand-to-sea-room/derived-numbers.txt:14
    notice: 'The figure on the dunes is drawn from my phone video of me doing the worm walk at the camp, 13.6 miles from where I took the dune photograph.',
  },

  'high-places': {
    id: 'high-places',
    // The room without the stack (October 28, 2026: the 68 frames no longer build on the page, ?stack=on brings them
    // back with the panel below). Draft for Jack: the stack's sentence and its number taken out, the rest unchanged.
    // receipt: as the stack's panel below (high-places-room.md:52, 115)
    stood: {
      text: 'I made the lake photograph standing in the Hallstätter See with my tripod in the water, from 7:02 am on 28 April 2025. Below its foot the reflection carries on and becomes the lake under the page.',
      number: '68 frames over 62 seconds, averaged into one',
      picture: {
        src: '/about/high-places-room/sixty-eight-frames.jpg',
        width: 1600,
        height: 960,
        alt: 'Hallstatt across the lake, its church tower and houses sharp, the water below still rippled as the frames average.',
        caption: '40 of the 68 frames averaged, partway to the finished photograph.',
      },
    },
    stoodWhen: { root: "[data-hp-stack='on']", stood: {
      // receipt: 68 frames, 06:02:22 to 06:03:24 on the camera = 07:02:22 to 07:03:24 CEST on 28 April 2025, a 62 s span:
      //   high-places-room.md:52 (verified), receipts/high-places-room/records-recount.txt:29; the tripod sank (frames
      //   drift up to 5.07 px): high-places-room.md:113 (verified); the reflection carried 428 rows past the foot until
      //   complete: high-places-room.md:115 (verified)
      text:
        'I made the lake photograph standing in the Hallstätter See with my tripod in the water: 68 frames over 62 seconds from 7:02 am on 28 April 2025. The room averages them back into my stack. The tripod sank as I shot, so each frame is re-registered onto the finished photograph first. Below its foot the reflection carries on and becomes the lake under the page.',
      // receipt: the mean of all 68 lands on his Lightroom stack within a median 0.1 px (max 0.317 px, 18 land windows):
      //   high-places-room.md:112 (verified); receipts/high-places-room/records-recount.txt:31
      number: 'The 68 frames, averaged, land within a median 0.1 px of my stack',
      picture: {
        src: '/about/high-places-room/sixty-eight-frames.jpg',
        width: 1600,
        height: 960,
        alt: 'Hallstatt across the lake, its church tower and houses sharp, the water below still rippled as the frames average.',
        caption: 'Partway through: 40 of the 68 frames averaged.',
      },
    } },
    made: [
      { what: 'Elevation, 30 m', from: COPERNICUS_DEM_FROM, licence: 'Copernicus DEM licence', href: COPERNICUS_DEM },
      { what: 'Funicular, streets and lake', from: 'OpenStreetMap contributors', licence: 'ODbL 1.0', href: OSM },
      { what: 'Stars', from: 'HYG database v4.4 (astronexus)', licence: 'CC BY-SA 4.0', href: HYG },
      { what: 'Milky Way brightness', from: 'ESA/Gaia/DPAC', licence: 'CC BY-SA 3.0 IGO' },
      { what: 'Plate solve', from: 'astrometry.net, with 2MASS', href: 'https://astrometry.net' },
      { what: 'Weather, modelled', from: 'Open-Meteo Historical Weather API (ECMWF IFS)', licence: 'CC BY 4.0', href: OPEN_METEO },
    ],
    hard: {
      // receipt: the view rendered from 30 m Copernicus cells, seen from the tripod's GPS; at 1:1 each cell 10 to 25
      //   device px: high-places-room.md:85 (reported, decision 38)
      before:
        'The first view across the lake was rendered from 30 m elevation cells. At full size each cell was 10 to 25 pixels wide, and beside my photograph the mountains looked rough.',
      // receipt: the view became his photograph at full window, the record kept as light, the sun clearing the ridge at
      //   07:41: high-places-room.md:18 and :85 (reported, 52be0f7f), and the room's colophon ("The water")
      after:
        "The view became my photograph at full window. The elevation data stays only as light: the sun clears the ridge at 07:41, and the water gives back that morning's sky.",
      pictures: [
        {
          src: '/about/high-places-room/thirty-metre-mountains.jpg',
          width: 1544,
          height: 1100,
          alt: 'Grey-blue rendered mountains above a misty lake, their slopes coarse and smeared.',
          caption: 'The mountains from 30 m cells.',
        },
        {
          src: '/about/high-places-room/photograph-at-full-window.jpg',
          width: 1600,
          height: 840,
          alt: 'The finished photograph of Hallstatt and its reflection filling the window.',
          caption: 'My photograph at full window.',
        },
      ],
    },
    // receipt: the ridge against a 30 km terrain ray-cast dates the night frame to 00:42 CEST from the top station; the
    //   lake shore cannot see that skyline: high-places-room.md:109 (reported, T7.md:159-193); he confirmed it
    //   (high-places-room.md:48, START-HERE.md:35)
    notice: "The night photograph's stars and ridge line date it to 00:42 and place it at the funicular's top station; from the lake shore that ridge can't be seen.",
  },

  australia: {
    id: 'australia',
    stood: {
      // receipt: Bates Peebles & Smart, "Fittings in New Reading Room", contract drawing of 7 June 1912, ink and wash on
      //   linen: australia-room.md:49; eight long double desks with 13 seats a side, the dais and its steps, the lamps from
      //   his photographs: australia-room.md:106 (reported, _library-plan.ts:13-38); 16 March 2026: the room's own rail
      //   ("State Library Victoria · Melbourne · 16 March 2026", the picture)
      text:
        "I photographed the State Library Victoria's reading room on 16 March 2026. The room is drawn from above in code from the architects' 1912 contract drawing of its furniture, ink and wash on linen. Measured at the drawing's own scale, it gives eight long desks of 13 seats a side and the dais with its steps. The lamps come from my photographs.",
      // receipt: inner faces 440 px from the centre at 7.73 px per foot → 113.8 ft across the flats, the dome given as
      //   114 ft (34.75 m): australia-room.md:168 (measurement reported, arithmetic derived);
      //   receipts/australia-room/04-derived.txt:3; the room's colophon gives the same pair
      number: '113.8 ft across the room, against the Library\'s 114 ft for the dome',
      picture: {
        src: '/about/australia-room/reading-room-plan.jpg',
        width: 1600,
        height: 960,
        alt: 'An octagonal reading room drawn in white line on black from above, its eight long desks radiating from a central dais, lamps glowing on them.',
        caption: 'The reading room as the room draws it from the 1912 sheet.',
      },
    },
    made: [
      {
        what: 'The reading room\'s plan',
        from: 'Bates Peebles & Smart, Fittings in New Reading Room, contract drawing of 7 June 1912 (State Library Victoria, H2010.69/64)',
        licence: 'No copyright restrictions',
      },
      { what: 'Swell, air and rain, modelled', from: 'Open-Meteo Marine and Historical Weather APIs', licence: 'CC BY 4.0', href: OPEN_METEO },
      { what: 'The valley and the map\'s relief', from: 'Copernicus DEM, © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018', licence: 'Copernicus DEM licence', href: COPERNICUS_DEM },
      { what: 'Paths and lookouts', from: 'OpenStreetMap contributors', licence: 'ODbL', href: OSM },
    ],
    hard: {
      // receipt: the last version a 3D cliff with 18 solved streams: australia-room.md:142 (verified commit list,
      //   receipts/australia-room/07-waterfall-commits.txt); its silk texture 0.0125 against 0.0118 in his long exposure
      //   (0.0007 apart, derived): australia-room.md:144 (reported); "a game from 2004": australia-room.md:144 (review 4)
      before:
        'Under my photograph at Wentworth Falls sat a drawn waterfall that turned to silk as frames averaged. Its last version, a 3D cliff with 18 solved streams, matched a texture measure of my long exposure to within 0.0007 and still looked like a game from 2004.',
      // receipt: rain only on the five photographs it rained on: australia-room.md:174 (verified, _rain-note.ts:17);
      //   the pointer wipes it: australia-room.md:130 (reported, 770f6b4a)
      after:
        'The waterfall came off the page. Rain falls on the lens instead, only on the five photographs it rained on, and the pointer wipes it.',
      pictures: [
        {
          src: '/about/australia-room/drawn-falls.jpg',
          width: 1600,
          height: 716,
          alt: 'Four panels of the same drawn waterfall over dark rock, from sharp droplets to smooth streaks as the exposure lengthens.',
          caption: 'The drawn falls at four exposures.',
        },
        {
          src: '/about/australia-room/rain-on-the-lens.jpg',
          width: 1000,
          height: 600,
          alt: 'A photograph of a waterfall pouring into a turquoise pool, with drops of rain beaded over it.',
          caption: 'Rain on the lens over one of the five.',
        },
      ],
    },
    // receipt: the crest period is the modelled 8.65 s at 2 pm on 17 March 2026 and steady through the afternoon (the room's colophon, Sea): australia-room.md:169 (verified),
    //   receipts/australia-room/02-records-output.txt
    notice: "The sea's crests come every 8.65 seconds, the modelled swell off Gibson Steps that afternoon.",
  },

  'holy-cities': {
    id: 'holy-cities',
    stood: {
      // receipt: the flames found by their tips; colours, halo and the floor's two tones are medians of DSC_7346; the
      //   column at the frame's left edge repeated: holy-cities-room.md:86-88 (reported, _candles-data.ts:4-11); a taper
      //   lights only on open floor 3 to 19 m off: holy-cities-room.md:90 (reported), _candles.ts:162-166 (CANDLE_CLICK true)
      text:
        "The nave behind the arch is the Church of the Holy Sepulchre, grown from my photograph of its candles. A script found each flame by its tip; the colours, the halo and the floor's tones are medians of that frame, and its left-edge column repeats down the nave. Click the floor and a taper lights only where a real one could stand.",
      // receipt: 27 flames on three stands: holy-cities-room.md:162 (verified count);
      //   receipts/holy-cities-room/07-flames-wind-florence-geometry.txt:1
      number: '27 flames found in my photograph',
      picture: {
        src: '/about/holy-cities-room/nave-through-the-arch.jpg',
        width: 1480,
        height: 1200,
        alt: 'A candlelit nave of columns and vaults seen through a round stone arch, iron stands of tapers on the floor.',
        caption: 'The nave of the Holy Sepulchre through the arch.',
      },
    },
    made: [
      // the Rijksmuseum states the plates "Public domain" (checked October 23, 2026; the room's colophon has the object
      //   numbers and links, and plate XIII, left out here for the panel's 230 words, as is the place of printing)
      {
        what: 'The Duomo and its bell tower',
        from: "Descrizione e studj dell'insigne fabbrica di S. Maria del Fiore (1733), plates VI and XVI (Rijksmuseum)",
        licence: 'Public domain',
      },
      { what: "The colonnade's measures", from: 'Il colonnato di piazza S. Pietro (Gangemi, 2016), and the Vatican' },
      {
        what: "Palm Sunday's wind and cloud, modelled",
        from: 'ERA5 through the Open-Meteo archive; contains modified Copernicus Climate Change Service information',
        licence: 'CC BY 4.0',
        href: OPEN_METEO,
      },
      { what: 'Bearings and footprints', from: 'OpenStreetMap contributors', licence: 'ODbL', href: OSM },
    ],
    hard: {
      // receipt: every depth canvas re-placed by script from scrollY; at 120 Hz exactly one frame behind, median 10.0 px,
      //   max 71.0: holy-cities-room.md:109-115 (reported, raw output); receipts/holy-cities-room/08-shake-lag-raw-output.txt:85
      before:
        'Everything deep in the room was first placed by script from the scroll position. On a 120 Hz screen it ran one frame behind the page, 10 px at the median and up to 71, and the room shook.',
      // receipt: the deep pictures in canvases fixed to the window behind clipped openings in the wall: holy-cities-room.md:116-117
      //   (d2714be8); the far nave within 0.7 px (worst 1.0) of the page at rest at 120 Hz: holy-cities-room.md:126 (reported, status:134)
      after:
        'Now the deep pictures are drawn into canvases fixed to the window, and the stone wall, with arch-shaped openings, slides over them with the page. At 120 Hz the far nave sits within 1 px of where it belongs.',
    },
    // receipt: the rail's Duomo traced from the 1733 plates, 260 vertices; the plates' 50-braccia and 120-palm bars agree
    //   within 1.2%: holy-cities-room.md:140 and :164-165 (reported, _place.ts:18-19)
    notice: 'The Duomo in the rail is traced from engraved plates of 1733; their two scale bars agree to 1.2%.',
  },

  wyoming: {
    id: 'wyoming',
    stood: {
      // receipt: the viewpoint is the GPS of the ranch-gate phone photograph IMG_2360: wyoming-room.md:56;
      //   one ray per 0.02° of bearing over the USGS 10 m model:
      //   wyoming-room.md:57 and :63 (verified, the record's `panorama`); the disc touched the skyline at 7:58:29 pm and
      //   was gone at 8:01:14, 0.9° north of Mount Moran's summit: wyoming-room.md:126 (verified)
      text:
        "My camera recorded no positions, so the rail's range is computed from one phone fix, my photograph of the ranch gate: a ray every 0.02° of bearing across a 10 m elevation model. From that eye the sun's disc touched the skyline at 7:58:29 pm on 10 August, 0.9° north of Mount Moran's summit, and was gone at 8:01:14.",
      // receipt: an independent NOAA sun computation gives the record's azimuths to 0.001° (286.315, 286.779):
      //   wyoming-room.md:126 (verified); receipts/wyoming-room/sun_check.out.txt:1-2
      number: '7:58:29 pm; an independent sun calculation agrees on its bearing to 0.001°',
      picture: {
        src: '/about/wyoming-room/sundown-behind-moran.jpg',
        width: 1600,
        height: 648,
        alt: 'The Teton range drawn in blue against an evening sky, the sun going down behind the broad summit of Mount Moran at the right.',
        caption: 'The range record at 7:59 pm on 10 August 2025, the sun going behind Mount Moran.',
      },
    },
    made: [
      { what: 'The range, 10 m', from: 'USGS 3DEP 1/3 arc-second DEM', licence: 'Public domain' },
      { what: 'The river bend', from: 'USGS 3DEP lidar, flown 23 September 2022', licence: 'Public domain' },
      { what: 'Ground cover', from: 'NAIP 2022, 0.6 m (USDA FSA)', licence: 'Public domain' },
      { what: 'Peaks', from: 'Wikidata', licence: 'CC0', href: 'https://www.wikidata.org' },
      { what: 'Snowfields', from: 'OpenStreetMap contributors', licence: 'ODbL', href: OSM },
      { what: 'Weather, modelled', from: 'ERA5 and ECMWF IFS through Open-Meteo', licence: 'CC BY 4.0', href: OPEN_METEO },
    ],
    hard: {
      // receipt: one ground plane in true perspective under a fixed range; the brush slid about 63 px sideways for every
      //   40 px of scroll; the brow bench measured 40.0 px up and 0.0 sideways per 40 px and looked like "a pig on a spit":
      //   wyoming-room.md:101 (reported, bd385314, wyoming-decisions.md:107; his words, review of 7 Oct)
      before:
        'The ground first rode the page in true perspective under a fixed range. Anything that shrinks toward a horizon converges to a point: the sage slid up to 63 px sideways per 40 px of scroll. Rolled over a brow instead, it measured right and looked to me like a pig on a spit.',
      // receipt: the camera tips down from his photograph of the bend on the first scroll and ends looking down at 45°,
      //   the ground moving with the page: wyoming-room.md:89-90 (reported, lab/_wyoming-room.ts:7-14)
      after:
        'So the horizon went. On the first scroll the camera tips down from my photograph of the river bend to look down on the ground at 45°, and from there everything moves with the page.',
    },
    // receipt: the Grand Teton reads 13,776 ft on the page, not the usual 13,775: Wikidata's metres converted:
    //   wyoming-room.md:145 (reported, wyoming-status.md:290)
    notice: 'The rail gives the Grand Teton as 13,776 ft, a foot over the usual figure: it converts Wikidata\'s metres.',
  },
};

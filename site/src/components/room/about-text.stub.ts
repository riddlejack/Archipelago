// A STAND-IN for components/room/about-text.ts (the rooms' About words, written by another builder from the making-of
// dossier). It exists so RoomAbout.astro can be laid out and measured at the real panels' length (about 200 words,
// three pictures) before those words land. Nothing here is Jack's or checked: the facts are the proposal table's
// (dossiers/website/ABOUT-PROPOSAL.md), the sentences are filler of the right length, and the pictures are the rooms'
// own photographs standing in for the dossier's pictures. RoomAbout renders nothing from this file in a publish build.
import { content } from '../../lib/content';
import type { AboutPanel, AboutPicture } from '../../islands/page/about-types';
import type { IslandId } from '../../islands/page/words';

export const STUB = true;

/** a room photograph as a stand-in picture: its rendition of at most 1600 px wide */
const pic = (id: string, alt: string, caption?: string): AboutPicture => {
  const p = content.photos.find((x) => x.id === id);
  if (!p) throw new Error(`about-text.stub: no photograph ${id}`);
  const r = [...p.renditions.sizes].sort((a, b) => a.w - b.w).filter((s) => s.w <= 1600).pop() ?? p.renditions.sizes[0];
  return { src: r.webp, width: r.w, height: Math.round((r.w * p.height) / p.width), alt, caption };
};

const credits = (...rows: [string, string, string?][]) => rows.map(([what, from, licence]) => ({ what, from, licence }));

export const ABOUT: Record<IslandId, AboutPanel> = {
  abisko: {
    id: 'abisko',
    stood: {
      text: 'Stand-in words. The sky in this room runs on the Abisko observatory’s minute record of my four nights there, 20 to 24 March 2025. How bright the curtains are and how fast they move follow that record, minute by minute.',
      number: 'The field drops 926 nT at 03:12 on 22 March',
      picture: pic('abisko-20250324-012', 'Stand-in picture', 'Stand-in: the observatory’s record of the four nights'),
    },
    made: credits(
      ['Magnetometer, one minute', 'Abisko Scientific Research Station', 'CC BY-NC 4.0'],
      ['Kp index', 'GFZ Potsdam', 'CC BY 4.0'],
      ['Stars', 'Hipparcos and Tycho catalogues, ESA'],
      ['Skyline', 'Copernicus DEM GLO-30', 'Copernicus licence'],
      ['Coast', 'Natural Earth', 'Public domain'],
    ),
    hard: {
      before: 'Stand-in words. My camera’s clock was three months wrong, so every photograph sat on a night it was not taken.',
      after: 'The phone frames from the same nights carry real times; matched to them, each camera frame moved to its own night and minute.',
      pictures: [pic('abisko-20250321-009', 'Stand-in picture', 'Stand-in: before'), pic('abisko-20250321-007', 'Stand-in picture', 'Stand-in: after')],
    },
    notice: 'Stand-in words. The ring over the pole swells south as Kp rises, at the hour the record says it did.',
  },
  'sand-to-sea': {
    id: 'sand-to-sea',
    stood: {
      text: 'Stand-in words. The ground under the dunes is my own photograph of the Erg Chebbi, taken on 3 April 2025, and the worm moves through it. The night after it is the sky over the camp that night.',
      number: '31,564 stars placed for 3 April 2025',
      picture: pic('morocco-20250403-001', 'Stand-in picture', 'Stand-in: the dune photograph as the ground'),
    },
    made: credits(
      ['Stars', 'Hipparcos and Tycho catalogues, ESA'],
      ['Wind off Formentor', 'ERA5, Copernicus Climate Change Service', 'Copernicus licence'],
      ['Greenness from orbit', 'MODIS NDVI, NASA', 'Public domain'],
      ['Coast and roads', 'OpenStreetMap', 'ODbL'],
    ),
    hard: {
      before: 'Stand-in words. The first sand drawn in code looked like a computer game from 2008 beside my photographs.',
      after: 'The ground became my photograph itself, with the code moving only what the wind and the worm would move.',
      pictures: [pic('morocco-20250403-016', 'Stand-in picture', 'Stand-in: before'), pic('morocco-20250403-014', 'Stand-in picture', 'Stand-in: after')],
    },
    notice: 'Stand-in words. The lighthouse’s beam turns at the period on the chart, not a round number.',
  },
  'high-places': {
    id: 'high-places',
    stood: {
      text: 'Stand-in words. I stood in the lake at Hallstatt before sunrise on 28 April 2025 and took 68 frames of the village. The water in this room carries them on, in the order and at the pace the camera took them.',
      number: 'Registered to a tenth of a pixel',
      picture: pic('hallstatt-apr-20250428-001', 'Stand-in picture', 'Stand-in: the 68 frames as the lake'),
    },
    made: credits(
      ['Elevation', 'Copernicus DEM GLO-30', 'Copernicus licence'],
      ['Streets and the lake', 'OpenStreetMap', 'ODbL'],
      ['Wind and humidity', 'ERA5, Copernicus Climate Change Service', 'Copernicus licence'],
      ['Stars and the Milky Way', 'Gaia DR3, ESA', 'CC BY-SA 3.0 IGO'],
    ),
    hard: {
      before: 'Stand-in words. The first mountains stood 30 m tall beside my photograph of them.',
      after: 'Drawn from the elevation model at their true heights, the ridges sit where the photograph has them.',
      pictures: [pic('hallstatt-apr-20250428-002', 'Stand-in picture', 'Stand-in: before'), pic('hallstatt-apr-20250428-003', 'Stand-in picture', 'Stand-in: after')],
    },
    notice: 'Stand-in words. The sun clears the ridge across the lake at 07:41, as computed for that morning.',
  },
  australia: {
    id: 'australia',
    stood: {
      text: 'Stand-in words. The plan of the reading room in the library section is traced from a linen drawing of 1912, the architects’ own. I checked it against the dome I photographed from the gallery above the desks.',
      number: '113.8 ft against the dome’s 114',
      picture: pic('australia-20260316-001', 'Stand-in picture', 'Stand-in: the 1912 linen drawing'),
    },
    made: credits(
      ['Reading room plan', 'State Library Victoria, 1912 drawing', 'Public domain'],
      ['Swell and tide', 'Bureau of Meteorology'],
      ['Relief', 'Geoscience Australia, ELVIS', 'CC BY 4.0'],
      ['Coast', 'OpenStreetMap', 'ODbL'],
    ),
    hard: {
      before: 'Stand-in words. The first waterfall matched the numbers for its flow and its height and still looked wrong.',
      after: 'It went. The valley holds the fog from my photograph instead, and the walk down is drawn from the track itself.',
      pictures: [pic('australia-20260317-003', 'Stand-in picture', 'Stand-in: before'), pic('australia-20260316-005', 'Stand-in picture', 'Stand-in: after')],
    },
    notice: 'Stand-in words. The gull flies at the wind speed recorded at the cape that afternoon.',
  },
  'holy-cities': {
    id: 'holy-cities',
    stood: {
      text: 'Stand-in words. The nave in this room is seen through the arch where I stood on the morning of 13 April 2025, and the light in it follows the sun’s place for that minute in Rome.',
      number: 'One frame late at 120 Hz, then 25 identical frames',
      picture: pic('rome-first-20250414-001', 'Stand-in picture', 'Stand-in: the nave seen through the arch'),
    },
    made: credits(
      ['Sun', 'NOAA Solar Calculator equations, checked against the US Naval Observatory'],
      ['St Peter’s Square', 'OpenStreetMap', 'ODbL'],
      ['Wind in the palms', 'ERA5, Copernicus Climate Change Service', 'Copernicus licence'],
    ),
    hard: {
      before: 'Stand-in words. The room was built three times, and each time the scenes shook as the page moved under them.',
      after: 'Now the scenes ride an elevator: each stands still in the window while the page moves past, and nothing is placed by the scroll.',
      pictures: [pic('jerusalem-20250208-002', 'Stand-in picture', 'Stand-in: before'), pic('jerusalem-20250207-009', 'Stand-in picture', 'Stand-in: after')],
    },
    notice: 'Stand-in words. The obelisk’s shadow lies where the sun threw it at each photograph’s minute.',
  },
  wyoming: {
    id: 'wyoming',
    stood: {
      text: 'Stand-in words. The evening in this room is the evening of 10 August 2025 at the ranch, and the sun leaves Mount Moran when it did that night, behind the real skyline.',
      number: '7:58:29 pm, azimuth agreed to 0.001°',
      picture: pic('wyoming-20250808-001', 'Stand-in picture', 'Stand-in: the sun leaving Mount Moran'),
    },
    made: credits(
      ['Bare earth, 1 m', 'USGS 3DEP lidar', 'Public domain'],
      ['Imagery', 'USDA NAIP', 'Public domain'],
      ['River and roads', 'OpenStreetMap', 'ODbL'],
      ['Weather', 'ERA5, Copernicus Climate Change Service', 'Copernicus licence'],
    ),
    hard: {
      before: 'Stand-in words. The first horse turned on its rider like a pig on a spit.',
      after: 'A rigged model walks at the pace of the trail now, and the rider sits on it.',
      pictures: [pic('wyoming-20250808-001', 'Stand-in picture', 'Stand-in: before'), pic('wyoming-20250808-001', 'Stand-in picture', 'Stand-in: after')],
    },
    notice: 'Stand-in words. The sage’s shadows are as long as the sun’s height makes them at each photograph’s minute.',
  },
};

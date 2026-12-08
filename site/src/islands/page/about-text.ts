// The six islands' About panels (the shape is about-types.ts). Each says where Jack stood and how that was found, what
// the island is made of, and one hard part as a before and an after, in his first person; the making-of as a story
// (agents, rounds, reviews) is told elsewhere and not here.
//
// Every number a visitor reads has a receipt in the comment above the string it sits in: the making-of dossier's
// place file and line (Portfolio/dossiers/website/<island>-island.md, gathered October 15, 2026; private), or the
// dossier's receipt file, with the dossier's status for it (verified, reported or derived; nothing marked open is
// used). scripts/about-text.test.mjs checks that every figure in the words has one.
//
// The credits (`made`) follow colophon.ts, which is written from site/src/islands/SOURCES.md: the same work names,
// holders, licences and addresses, shortened where the colophon carries the full required notice. The colophon stays
// the complete list; a panel names what the island is mostly made of.
//
// The pictures are in site/public/about/<id>-island/, each listed with its origin and flags in the SOURCES.md there.
import type { AboutPanel } from './about-types';
import type { IslandId } from './words';

const CC_BY = 'CC BY 4.0';
const OSM_HREF = 'https://www.openstreetmap.org/copyright';
const OPEN_METEO_HREF = 'https://open-meteo.com';

const abisko: AboutPanel = {
  id: 'abisko',
  stood: {
    // receipt: 3 px = abisko-island.md:61 and :93 (reported; the engine's cut, commit 4913c83d, at 2000x1200)
    text:
      'My photograph of the pine has no GPS and no time on it, so where I stood is not known. The island was built to fit the photograph instead: a camera was chosen, and the pine, the trees behind it and the fell were traced through it off my frame, pixel by pixel. Enter ends in that camera and lands on my photograph within 3 px.',
    // receipt: 3 px = abisko-island.md:93 (reported)
    number: 'Enter lands within 3 px',
    picture: {
      src: '/about/abisko-island/lineup.jpg',
      width: 1600,
      height: 533,
      alt: 'Two pictures side by side: on the left the island’s pine under a drawn aurora, on the right my photograph of the same pine under the aurora. The tree, the fell and the trees behind it sit in the same places.',
      caption: 'Left, the island’s last frame before the cut; right, my photograph. The aurora on the left is drawn from the observatory’s record, so it differs.',
      survey: true,
    },
  },
  made: [
    // receipt: 30 m = abisko-island.md:36 (derived: 30.9 by 22.8 m cells, receipt 08)
    {
      what: 'The ground’s tilt and shoreline, in 30 m cells',
      from: 'Copernicus DEM GLO-30, tiles N68 E018 and N68 E019; DLR e.V. and Airbus Defence and Space GmbH',
      licence: 'Copernicus DEM license',
    },
    {
      what: 'The aurora, minute by minute',
      from: 'INTERMAGNET, Abisko observatory (ABK), one-minute X, March 20 to 24, 2025',
      licence: 'INTERMAGNET data terms',
    },
    {
      what: 'The wind for the drifts, the blowing snow and the sway',
      from: 'Open-Meteo Historical Weather API (ECMWF IFS), Open-Meteo.com',
      licence: CC_BY,
      href: OPEN_METEO_HREF,
    },
    // receipt: 15,597, magnitude 7 = abisko-island.md:39; receipts/abisko-island/05-stars-tree-camera.txt (verified)
    {
      what: 'The 15,597 stars to magnitude 7',
      from: 'HYG star database v4.4, astronexus',
      licence: 'CC BY-SA 4.0',
    },
    {
      what: 'The sled dogs',
      from: '“Grey Wolf Rebuilt” by kenchoo, from “Grey Wolf” by all of life (Sketchfab)',
      licence: CC_BY,
      href: 'https://sketchfab.com/3d-models/grey-wolf-rebuilt-c0fd1738fa31413b906e2914f5a332b9',
    },
    {
      what: 'The musher, and my figure’s trousers, boots and mitts',
      from: '“Arctic Explorer Male Character” by chloerobyn (Sketchfab)',
      licence: CC_BY,
      href: 'https://sketchfab.com/3d-models/arctic-explorer-male-character-edea9d0701044ba3965dfb8cbdd20141',
    },
    {
      what: 'My figure’s down jacket',
      from: '“men s black puffy jacket” by funlab117 (Sketchfab)',
      licence: CC_BY,
      href: 'https://sketchfab.com/3d-models/men-s-black-puffy-jacket-587515ac17ad49db9541ff7c0c06affb',
    },
  ],
  hard: {
    // receipt: five stars = abisko-island.md:57; receipts/abisko-island/12-plate-solve-transcript-excerpt.txt:10 (verified: 5 match, 0 conflict)
    // receipt: 33° = abisko-island.md:57; receipts/abisko-island/12-plate-solve-transcript-excerpt.txt:48, :67 (verified)
    before:
      'The stars should have given the direction I faced. One crop of the sky solved with confidence on five stars, but over Abisko that sky would have put my horizon at least 33° above the real one.',
    // receipt: the blind retry, "did not solve" = abisko-island.md:57; receipts/abisko-island/12-plate-solve-transcript-excerpt.txt:54 (verified)
    after:
      'No camera on the ground sees that, so the match was thrown out, and a blind retry on the original found nothing. The heading stays unknown, and the island fits my photograph instead of a map.',
  },
  // receipt: 03:12 CET, 22 March 2025, Kp 6− = abisko-island.md:95; receipts/abisko-island/09-activity-recompute.txt:2 and 01-magnetometer-kp.txt (verified)
  notice:
    'The island’s brightest minute, worked out from the observatory’s record, is 03:12 CET on March 22, 2025. It falls inside the four nights’ only Kp 6− interval, a global storm index the island never reads.',
};

const sandToSea: AboutPanel = {
  id: 'sand-to-sea',
  stood: {
    // receipt: 12.2 m, 178.76 m = sand-to-sea-island.md:66; receipts/sand-to-sea-island/01-vantage-solve.txt (verified values; method reported)
    // receipt: a metre at a time = sand-to-sea-island.md:62 (reported: 60 x 60 one-metre steps round the fix)
    text:
      'My photograph of the lighthouse is a long exposure at dusk, with car lights drawn up the hairpins. Those trails are a drawing of the road, so the surveyed road was projected through a camera and moved a meter at a time until it lay on them. That put my tripod 12.2 m from my phone’s GPS fix, with my eye 178.76 m above the sea.',
    // receipt: 12.2 m = sand-to-sea-island.md:66 (verified)
    number: '12.2 m from my phone’s GPS',
    picture: {
      src: '/about/sand-to-sea-island/light-trails.jpg',
      width: 1600,
      height: 960,
      alt: 'My dusk photograph of the Formentor lighthouse with car light trails on the hairpin road, beside the island drawn from the solved tripod, where the road lies on the trails.',
      caption: 'Left, my photograph; right, the island from where the light trails put my tripod.',
      survey: true,
    },
  },
  made: [
    // receipt: 50 cm = sand-to-sea-island.md:40 (verified, receipt 03)
    {
      what: 'The cape’s ground, and every height of the lighthouse and its house, at 50 cm',
      from: 'PNOA LiDAR third coverage, MDT50CM and MDS50CM; Instituto Geográfico Nacional / CNIG',
      licence: CC_BY,
      href: 'https://centrodedescargas.cnig.es/CentroDescargas/modelo-digital-terreno-mdt50cm',
    },
    // receipt: 5 m = sand-to-sea-island.md:41 (reported)
    {
      what: 'The ground outside the survey’s window, at 5 m',
      from: 'Modelo Digital del Terreno MDT05; Instituto Geográfico Nacional (Spain)',
      licence: CC_BY,
      href: 'https://servicios.idee.es/wcs-inspire/mdt',
    },
    // receipt: 25 cm = sand-to-sea-island.md:42 (verified tiles)
    {
      what: 'The ground’s color, and where the maquis and pines stand, at 25 cm',
      from: 'PNOA 2024 orthophoto of the Balearic Islands; IGN/CNIG and the Govern de les Illes Balears',
      licence: CC_BY,
    },
    // nothing of it shown; its CC BY 4.0 terms ask that any use of the service name its source (colophon.ts)
    {
      what: 'The tower’s width and position, checked against its shadow',
      from: '2023 orthophoto of the Balearic Islands; Institut Cartogràfic i Geogràfic de les Illes Balears',
      licence: CC_BY,
    },
    {
      what: 'The plan of the keeper’s house, the tower and the annexes',
      from: 'INSPIRE BuildingPart service; Dirección General del Catastro',
      licence: 'Terms of the Dirección General del Catastro',
    },
    {
      what: 'The road, its walls and steps, and the light’s character',
      from: 'OpenStreetMap contributors, through the Overpass API',
      licence: 'ODbL 1.0',
      href: OSM_HREF,
    },
    {
      what: 'The wind and the swell grown from it',
      from: 'Open-Meteo historical weather API (ERA5 reanalysis), Open-Meteo.com',
      licence: CC_BY,
      href: OPEN_METEO_HREF,
    },
  ],
  hard: {
    // receipt: 210 m, 5 m, about 9 m = sand-to-sea-island.md:139 (reported: log:1203, 920)
    before:
      'The light’s published height is 210 m. Built to that figure on Spain’s 5 m model, the keeper’s house stood on about 9 m of invented masonry.',
    // receipt: 2024, 50 cm, 173.0 m, 194.6 m, 194.58 = sand-to-sea-island.md:140-142, :197 (verified / reported)
    after:
      'Spain’s 2024 laser survey at 50 cm reads the ground at the house as 173.0 m and the lamp at about 194.6 m. My photograph, read back through the solved camera, says 194.58, so the house now stands on the surveyed rock.',
    pictures: [
      {
        src: '/about/sand-to-sea-island/ground-5m.jpg',
        width: 960,
        height: 426,
        alt: 'The cape and the lighthouse drawn on the 5 m model: smooth slopes, the hairpin road, and the house on a built-up pad.',
        // receipt: 5 m = sand-to-sea-island.md:41
        caption: 'Before: on the 5 m model.',
      },
      {
        src: '/about/sand-to-sea-island/ground-50cm.jpg',
        width: 960,
        height: 426,
        alt: 'The same view drawn on the 2024 survey: ledges and gullies in the rock, and the house standing on its own ground.',
        // receipt: 2024, 50 cm = sand-to-sea-island.md:40
        caption: 'After: on the 2024 survey at 50 cm.',
      },
    ],
  },
  // receipt: four flashes, 0.2 s, 3.1, 3.1, 3.1, 9.9 s = sand-to-sea-island.md:203 (verified, cb/meta.json; OSM seamark tags, light list E 0296)
  notice:
    'The lamp flashes as the real one does: four flashes of 0.2 s, with gaps of 3.1, 3.1, 3.1 and 9.9 s, from the light’s listed character.',
};

const highPlaces: AboutPanel = {
  id: 'high-places',
  stood: {
    // receipt: ten features, 6.35 px, 2,200 px = high-places-island.md:91, :206 (verified: recomputed from the 16 residuals in fit.out.json)
    // receipt: half a metre = high-places-island.md:91 (derived: 2.19 mrad, about 0.45 m at the tower)
    text:
      'I made this photograph with my tripod in the water at the lake’s edge. Two churches in the frame sit at a fixed angle to each other, which puts the camera on one arc, and ten features in the frame then fix a single camera on it. There the model and my photograph agree to 6.35 px across a frame 2,200 px wide, about half a meter at the church tower.',
    // receipt: 6.35 px, ten features = high-places-island.md:206 (verified)
    number: '6.35 px over ten features',
    picture: {
      src: '/about/high-places-island/blend.jpg',
      width: 1600,
      height: 431,
      alt: 'My photograph of Hallstatt at dawn beside the same view with the island’s frame laid over it at half strength; the tower, the church and the houses stay sharp.',
      // receipt: 50% = high-places-island.md:267 (the fit sheet's 50% blend)
      caption: 'Left, my photograph; right, the island’s frame from the solved tripod blended with it at 50%.',
      survey: true,
    },
  },
  made: [
    // receipt: 1 m, 2 m = high-places-island.md:51 (reported: 1 m round the town, 2 m round the lake)
    {
      what: 'The ground, every tree’s height and every roof’s shape, at 1 m and 2 m',
      from: 'BEV (Bundesamt für Eich- und Vermessungswesen), ALS DTM and ALS DSM Höhenraster 1 m, Stichtag 15.09.2025',
      licence: CC_BY,
      href: 'https://data.bev.gv.at/geonetwork/srv/api/records/ec12896e-1ecd-47ad-8d48-44d236e383cc',
    },
    {
      what: 'The buildings’ footprints, the roads, the funicular and the ferries’ course',
      from: 'OpenStreetMap contributors, through the Overpass API',
      licence: 'ODbL 1.0',
      href: OSM_HREF,
    },
    {
      what: 'The ridges beyond the bowl, for when the sun reaches each place',
      from: 'Copernicus DEM GLO-30; DLR e.V. and Airbus Defence and Space GmbH',
      licence: 'Copernicus DEM license',
    },
    {
      what: 'The rock and the faults on the cut faces',
      from: 'Geologische Einheiten Österreichs 1:50.000, INSPIRE GeologicFault 1:50.000 and Profil 8 of the Geologische Karte der Dachsteinregion (G. W. Mandl et al.); GeoSphere Austria',
      licence: CC_BY,
    },
    {
      what: 'The village’s roof colors, read as numbers and never shown',
      from: 'basemap.at Orthofoto',
      licence: CC_BY,
    },
  ],
  hard: {
    // receipt: 40° and 65° = high-places-island.md:159 (reported; trees.ts:506)
    before:
      'The trees were upright cards, and between about 40° and 65° of downward gaze they folded into a painted canopy, so the forest changed shape as the camera tilted.',
    // receipt: eight trees, five angles = high-places-island.md:159 (reported; commit 0d6541a)
    after:
      'Now eight tree models are drawn from five angles when the island loads, and each tree blends the two angles nearest the camera’s. The forest holds its shape at every tilt.',
    pictures: [
      {
        src: '/about/high-places-island/trees-before.jpg',
        width: 520,
        height: 300,
        alt: 'A close crop of the forest seen from above at a steep angle, the trees drawn as soft rounded blobs with dark rims.',
        // receipt: 55° = high-places-island.md:275 (the forest-angles sheet, 45 and 55 degrees)
        caption: 'Before, looking down at 55°.',
      },
      {
        src: '/about/high-places-island/trees-after.jpg',
        width: 520,
        height: 300,
        alt: 'The same crop after the change: pointed spruces and round crowns standing apart.',
        // receipt: 55° = high-places-island.md:275
        caption: 'After, at the same 55°.',
      },
    ],
  },
  // receipt: 1 m, 44 m, about 48, 47 = high-places-island.md:99, :210 (reported, log:638)
  notice:
    'One height comes from my photograph rather than the survey: the spire. A 1 m laser grid catches little of a thin spire; the survey reads 44 m above the lake, my photograph implies about 48, and the model’s spire stands at 47.',
};

const australia: AboutPanel = {
  id: 'australia',
  stood: {
    // receipt: four stacks, the sea horizon, two skylines = australia-island.md:92-96 (read from solve.json)
    // receipt: +60, 1.23° = australia-island.md:119, :121, :232, :233; receipts/australia-island/solve-and-misc.txt:3-4 (reported, solve.json camera.lightroom)
    // receipt: 2 px = australia-island.md:125, :234 (reported, log:409; the lens applied offline in that check)
    text:
      'I took this from a lookout above the Twelve Apostles, and the camera was solved against the state’s laser survey from four stacks, the sea horizon and two skylines. No plain camera fit until it was allowed a lens distortion, and the distortion it found was my own Lightroom correction, +60, with my crop’s 1.23° rotation in it. With both put back into the camera, the island’s stacks land on my photograph within 2 px.',
    // receipt: +60 = australia-island.md:232 (reported)
    number: 'The solve found my Lightroom +60',
    picture: {
      src: '/about/australia-island/survey-on-photo.jpg',
      width: 1600,
      height: 1051,
      alt: 'My photograph of the Twelve Apostles with the state’s survey drawn over it from the solved camera: stack outlines in red, a shoreline in magenta, contours in cyan across the cliff, the sea horizon in yellow.',
      // receipt: 2008–09 = australia-island.md:70 (bathymetric laser, Nov 2008 to Apr 2009); :287 (the shoreline cutting across his 2026 beach)
      caption: 'The survey drawn through the solved camera onto my photograph. The magenta line is the survey’s shoreline of 2008–09; the beach has moved since.',
      survey: true,
    },
  },
  made: [
    // receipt: 2.5 m = australia-island.md:70 (reported)
    {
      what: 'The clifftop, cliffs, beach, stacks and measured seabed, at 2.5 m',
      from: 'Victorian Coastal Digital Elevation Model 2021 (VCDEM 2021); the State of Victoria, Department of Energy, Environment and Climate Action',
      licence: CC_BY,
      href: 'https://discover.data.vic.gov.au/dataset/victorian-coastal-digital-elevation-model-2021-vcdem-250cm',
    },
    {
      what: 'The swell and the sea level on the day',
      from: 'Open-Meteo Marine, Open-Meteo.com',
      licence: CC_BY,
      href: OPEN_METEO_HREF,
    },
    {
      what: 'The wind for the water’s ripples and the heath',
      from: 'Open-Meteo historical weather (ECMWF), Open-Meteo.com',
      licence: CC_BY,
      href: OPEN_METEO_HREF,
    },
    {
      what: 'The sand’s edge a week before my visit',
      from: 'Sentinel-2 L2A true colour, scene S2B_54HXC_20260310; Copernicus',
      licence: 'Copernicus Sentinel data, free and open',
    },
    {
      what: 'The cliffs’ stone, scanned sea cliffs cut into pieces and recolored to my photograph',
      from: 'Coastal Cliff 01, 02 and 04 by Rob Tuytel and Rico Cilliers (Poly Haven)',
      licence: 'CC0 1.0',
      href: 'https://polyhaven.com/a/coastal_cliff_01',
    },
  ],
  hard: {
    // receipt: 9 to 30 m = australia-island.md:160 (reported, log:330)
    before:
      'The first seabed was drawn, not measured: a shallow disc round each stack, with 9 to 30 m of dark water right beside it.',
    // receipt: 2 to 6 m = australia-island.md:199 (reported); 10.5 m, 600 m = australia-island.md:239; receipts/australia-island/vcdem-transect.txt (verified)
    after:
      'The state’s airborne laser survey of the seabed puts the stacks in 2 to 6 m of surf, shelving to 10.5 m only 600 m out. In my photograph that shallow water is all surf, so the record’s swell now breaks white over the measured bed.',
    pictures: [
      {
        src: '/about/australia-island/sea-drawn.jpg',
        width: 1200,
        height: 600,
        alt: 'The island’s first sea: flat turquoise water round the stacks, the beach and cliff on the right, against a black void.',
        caption: 'Before: the drawn seabed.',
      },
      {
        src: '/about/australia-island/sea-measured.jpg',
        width: 920,
        height: 467,
        alt: 'The island today from the lookout: the stacks stand in white surf, with the beach and the cliff on the right.',
        caption: 'After: the measured bed under the day’s swell.',
      },
    ],
  },
  // receipt: 14:21:33, 17 March 2026, 341.6°, 51.3° = australia-island.md:182, :229; receipts/australia-island/sun-position.txt (verified)
  notice:
    'At my shutter, 14:21:33 on March 17, 2026, the sun stood at azimuth 341.6° and 51.3° up, so the cliff face I photographed was in its own shade, lit by the beach below it.',
};

const holyCities: AboutPanel = {
  id: 'holy-cities',
  stood: {
    // receipt: 32 mm = holy-cities-island.md:50 (his EXIF and review 2)
    // receipt: 110.4 m, 15.3 m = holy-cities/def.ts descent (the November 29 fit; rome-colour-2026-11-29/LOG.md, "version 5")
    // receipt: ten metres = October's 25.2 m against 15.3; a few pixels = that fit's 3.3 px over twelve features (LOG.md, "The camera's numbers")
    text:
      'I shot the façade hand-held at 32 mm and remembered only that I was on the left side of the square. The lines in the photograph give the façade’s two vanishing points, which flatten it into a measured elevation. A camera fit to the façade alone matched it to a few pixels and stood ten meters too far left; the bollards, the bushes and the altar’s canopy corrected it. It stands 110.4 m west of the obelisk and 15.3 m left of its axis.',
    number: '110.4 m from the obelisk, 15.3 m left of its axis',
    picture: {
      src: '/about/holy-cities-island/facade-rectified.jpg',
      width: 1600,
      height: 933,
      alt: 'My photograph of the façade of St. Peter’s on Palm Sunday morning, warped flat so its columns stand upright and parallel; clergy and staff stand on the steps under the canopy.',
      caption: 'My frame, flattened by its two vanishing points into a measured elevation.',
      survey: true,
    },
  },
  made: [
    {
      what: 'The basilica’s footprint, the colonnade, the obelisk, the fountains, lamps and paving',
      from: 'OpenStreetMap contributors, through the Overpass API',
      licence: 'ODbL 1.0',
      href: OSM_HREF,
    },
    {
      what: 'The dome’s measured section',
      from: 'Paul Letarouilly and Alphonse Simil, Le Vatican et la basilique de Saint-Pierre de Rome, vol. 1 (Paris, 1882), plates 7, 22 and 24; ETH-Bibliothek Zürich’s scans (e-rara)',
      licence: 'Public domain',
    },
    {
      what: 'The Apostolic Palace’s front',
      from: 'P.-M. Letarouilly, Le Vatican et la basilique de Saint-Pierre de Rome, vol. 2, Palais pontifical pl. 28',
      licence: 'Public domain',
    },
    // receipt: 1 m = holy-cities-island.md:34 (verified lattice)
    {
      what: 'The ground’s levels and the neighboring roofs, at 1 m',
      from: 'PST-A LiDAR Lazio, flown May 2, 2008; Ministero dell’Ambiente e della Sicurezza Energetica',
      licence: CC_BY,
    },
    {
      what: 'The wind and the cloud over the square that morning',
      from: 'ECMWF ERA5 reanalysis through the Open-Meteo historical weather API, Open-Meteo.com',
      licence: CC_BY,
      href: OPEN_METEO_HREF,
    },
    {
      what: 'The bodies of the Palm Sunday crowd',
      from: 'MakeHuman base mesh, macro targets and default rig; MakeHuman community',
      licence: 'CC0 1.0',
      href: 'https://makehumancommunity.org',
    },
  ],
  hard: {
    before:
      'From that camera the first render was wrong: lawns climbed the basilica’s steps and its floor stood too low, which no view from above had shown.',
    // receipt: 2008 = holy-cities-island.md:34 (flown 2 May 2008); 3.1 m = holy-cities-island.md:81, :134 (verified survey profile, reported model change: floor 7.1 to 10.2 m)
    after:
      'The 2008 laser survey of the ground brought the foot of the steps forward and raised the whole church 3.1 m. Rendered again, the columns, balconies and canopy line up with my frame.',
    pictures: [
      {
        src: '/about/holy-cities-island/lineup-before.jpg',
        width: 1400,
        height: 787,
        alt: 'The island’s façade of St. Peter’s from the solved camera, with striped lawns running up the steps to the colonnade’s feet.',
        caption: 'Before: the first render from the solved camera.',
      },
      {
        src: '/about/holy-cities-island/lineup-after.jpg',
        width: 1600,
        height: 900,
        alt: 'The same view after the ground was rebuilt: the steps rise in front of the façade, the lawns lie below them, and the canopy stands on the steps.',
        caption: 'After: the ground rebuilt from the survey.',
      },
    ],
  },
  // receipt: 890 palmi, 0.3 m = holy-cities-island.md:72, :138 (reported, holy-cities-log.md:481)
  notice:
    'The colonnade is set out from Bernini’s own figure of 890 palmi, and its first rows of columns sit within 0.3 m of the ones in my photographs.',
};

const wyoming: AboutPanel = {
  id: 'wyoming',
  stood: {
    // receipt: 36° (36.4°), 76 m = wyoming-island.md:67, :176; receipts/wyoming-island/poses-summary.txt (verified: poses.json cover ground_constraint)
    // These five spots were never confirmed by Jack (wyoming-island.md:92, open), so the words give them as the method's answer.
    text:
      'My camera records no position, so each photograph was placed by its skyline: the elevation model’s ridges are drawn from a guessed spot, and the spot moves until they sit on the real ones. For “A wrangler above the valley” the skyline alone put the camera on a 36° cliff; asked for ground a horse can stand on, the answer moved 76 m onto a gentle crest. Enter flies to the river bend, where my phone recorded a fix.',
    // receipt: 76 m = wyoming-island.md:176 (verified)
    number: '76 m off a cliff, onto a crest',
    picture: {
      src: '/about/wyoming-island/crest-map.jpg',
      width: 900,
      height: 900,
      alt: 'A slope map of the hill: steep ground in red and yellow, the skyline-only spot on the red cliff, the spot found with the ground on the gentle crest below it, and the gentle spots tried as blue dots.',
      caption: 'The hill from above, the steepest ground in red. The skyline alone put the camera on the cliff; asked for gentle ground, it moved to the crest.',
      survey: true,
    },
  },
  made: [
    // receipt: 1 m = wyoming-island.md:41
    {
      what: 'The bare earth of the river bend and the creek, at 1 m',
      from: 'USGS 3DEP 1 m DEM, project WY_GrandTetonNP_D22, lidar flown 2022-09-23; U.S. Geological Survey',
      licence: 'Public domain',
    },
    // receipt: 0.5 m = wyoming-island.md:42 (a 0.5 m canopy height model)
    {
      what: 'Where each tree stands, its height and crown, at 0.5 m',
      from: 'USGS 3DEP lidar point cloud WY_GrandTetonNP_D22; U.S. Geological Survey',
      licence: 'Public domain',
    },
    {
      what: 'Each tree’s kind, and the sage, bare ground, tracks, gravel and willows',
      from: 'NAIP 2022, via Microsoft Planetary Computer; USDA FSA',
      licence: 'Public domain',
    },
    {
      what: 'The range and the valley beyond the bend',
      from: 'USGS 3D Elevation Program (3DEP) 1/3 arc-second DEM; U.S. Geological Survey',
      licence: 'Public domain',
    },
    {
      what: 'The land cover beyond the bend',
      from: 'ESA WorldCover 10 m 2021 v200; ESA WorldCover consortium',
      licence: CC_BY,
      href: 'https://esa-worldcover.org',
    },
    {
      what: 'The glaciers and snowfields on the range',
      from: 'OpenStreetMap contributors',
      licence: 'ODbL 1.0',
      href: OSM_HREF,
    },
    {
      what: 'The river’s flow at my minute',
      from: 'USGS NWIS gauges: Snake River near Moran, Pacific Creek at Moran, Buffalo Fork above Lava Creek, Snake River at Moose',
      licence: 'Public domain',
      href: 'https://waterservices.usgs.gov/docs/instantaneous-values/',
    },
    {
      what: 'The cloud base',
      // IEM states its materials public domain and asks, as a courtesy, for "the Iowa Environmental Mesonet of Iowa State
      //   University" (mesonet.agron.iastate.edu/disclaimer.php, read October 23, 2026)
      from: 'Iowa Environmental Mesonet of Iowa State University, ASOS archive: Jackson Hole airport (KJAC) METARs',
      licence: 'Public domain',
      href: 'https://mesonet.agron.iastate.edu/request/download.phtml',
    },
    {
      what: 'The wind at the bend',
      from: 'Open-Meteo historical weather API (ECMWF IFS 9 km analysis, with ERA5), Open-Meteo.com',
      licence: CC_BY,
      href: OPEN_METEO_HREF,
    },
    {
      what: 'The horses’ saddles, bridles, manes and tails, and the first horse',
      from: '“Horse” by Henry S (henry_7) (Sketchfab)',
      licence: CC_BY,
      href: 'https://sketchfab.com/3d-models/a6f860e43e364619bccb174a1ac7d0c9',
    },
    {
      what: 'The other horses and their walk',
      from: '“Horse_walking” by majidakbarimoganjogi (Sketchfab)',
      licence: CC_BY,
      href: 'https://sketchfab.com/3d-models/horse-walking-c676020209c44f71bd4b1b83bba5585c',
    },
    {
      what: 'The bull elk',
      from: '“Realistic Animated Elk 3D Model” by WildMesh 3D (Sketchfab)',
      licence: CC_BY,
      href: 'https://sketchfab.com/3d-models/realistic-animated-elk-3d-model-787834f9caa2474d9f1814b807c072d7',
    },
    {
      what: 'The eagle over the river',
      from: '“animated EAGLE” by Asim3d (Sketchfab)',
      licence: CC_BY,
      href: 'https://sketchfab.com/3d-models/animated-eagle-8fb150270adb45aa9653e857f3fa351b',
    },
    {
      what: 'The riders’ bodies and clothes',
      from: 'MakeHuman hm08 base mesh (MakeHuman community) and the MakeHuman system assets pack (Data Collection AB, Joel Palmius and Jonas Hauquier)',
      licence: 'CC0 1.0',
      href: 'https://makehumancommunity.org',
    },
  ],
  hard: {
    // receipt: 250 to 550 m = wyoming-island.md:73 (reported, log:419); 55 to 100 m = wyoming-island.md:77 (reported)
    before:
      'On the valley floor the far peaks fix the direction but leave each spot loose by 250 to 550 m along the view. An island built on one such guess put its spruce 55 to 100 m in front of the camera, where my photograph shows open sage.',
    // receipt: about 360 m (358.6 m) = wyoming-island.md:75; receipts/wyoming-island/derived.txt (derived)
    after:
      'The near tree line is the sharper ruler. Comparing the first row of treetops in my frame with the laser survey’s treetops from each candidate spot narrows the answer to one point, about 360 m west of the skyline’s best guess.',
    pictures: [
      {
        src: '/about/wyoming-island/spruce-wall.jpg',
        width: 1600,
        height: 518,
        alt: 'Two pictures side by side: the island drawn from a guessed spot, with a stand of spruce close in front, and my photograph from the same ride, with riders in open sage below the Tetons.',
        caption: 'Before: the island from the guessed spot, beside my photograph.',
      },
      {
        src: '/about/wyoming-island/tree-line.jpg',
        width: 1100,
        height: 276,
        alt: 'My photograph of two riders crossing the sage toward the Tetons, with a red line along the first row of trees and a cyan line where the laser survey predicts it from the solved spot; the two run together.',
        caption: 'After: from the solved spot, the survey’s row of treetops (cyan) on mine (red).',
      },
    ],
  },
  // receipt: 23 September 2022 = colophon.ts (USGS 3DEP lidar flown 2022-09-23); 2,232, 2,235, 8 August 2025 = wyoming-island.md:3, :182; receipts/wyoming-island/bend-summary.txt (verified: 2,232.3 and 2,234.9 cfs)
  notice:
    'The laser plane flew over the bend on September 23, 2022, when the Snake carried 2,232 cubic feet a second. At my minute on August 8, 2025 the gauges upstream summed to 2,235, so the survey’s water is the water I photographed.',
};

export const ABOUT: Record<IslandId, AboutPanel> = {
  abisko,
  'sand-to-sea': sandToSea,
  'high-places': highPlaces,
  australia,
  'holy-cities': holyCities,
  wyoming,
};

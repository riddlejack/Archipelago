// The islands page's colophon as data: every third-party source the six islands and their engine use, grouped by
// island and then by what the islands share (the ground textures, the sky, the gulls, the engine), each in its
// licence's required attribution form. The colophon page renders these strings as plain text; nothing here is HTML.
//
// Written from site/src/islands/SOURCES.md on October 16, 2026 by round nine's shell builder. The credit strings
// (work, by, licence, notice) follow each licence's required form and are copied from SOURCES.md, not the builder's
// words; each `changes` line is condensed from what SOURCES.md says was done. The four shared groups' titles were the
// builder's drafts, Jack's words since 2026-10-19 (the wording page). A source added to SOURCES.md must be added here too.
//
// Left out on purpose: Jack's own photographs (his own work); @types/three (development only, not shipped); Marco
// Perego, whose island the look follows (no code of his is used; the page's credit to him went on Jack's ruling of
// October 19, 2026); tools that run in the pipeline only and
// ship nothing (OpenCV, MPFB 2, Blender); and the sources SOURCES.md lists as looked at, read, sampled or fetched
// with nothing of them used.

export interface Credit {
  /** the work's name as its publisher gives it (a dataset, a model, a library, a texture set) */
  work: string;
  workUrl?: string;
  /** who made it or holds it, as the licence or publisher names them */
  by: string;
  /** the licence's short name, e.g. 'CC BY 4.0', 'ODbL 1.0', 'MIT', 'Public domain', 'CC0 1.0'; omitted when the copyright notice covers it */
  licence?: string;
  licenceUrl?: string;
  /** the notice the licence or the licensor requires, verbatim from SOURCES.md (e.g. a © line, or a licensor's own required credit string) */
  notice?: string;
  /** what was done with it, for CC BY's "indicate if changes were made" (and ODbL's derived database): short, plain, factual, from SOURCES.md */
  changes?: string;
}
export interface Group {
  id: 'abisko' | 'sand-to-sea' | 'high-places' | 'australia' | 'holy-cities' | 'wyoming' | 'engine' | 'ground' | 'sky' | 'touches';
  title: string;
  credits: Credit[];
  /** published methods and facts the code was written from (papers, formulae, books consulted for facts), as plain citations; no licence attaches */
  refs?: string[];
}

const CC_BY = 'https://creativecommons.org/licenses/by/4.0/';
const CC_BY_SA = 'https://creativecommons.org/licenses/by-sa/4.0/';
const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';
const ODBL = 'https://opendatacommons.org/licenses/odbl/1-0/';
const MIT = 'https://opensource.org/license/mit';
const APACHE = 'https://www.apache.org/licenses/LICENSE-2.0';

/** OpenStreetMap's credit, the same wherever it is used; `changes` says what each island took. */
const osm = (changes?: string): Credit => ({
  work: 'OpenStreetMap',
  workUrl: 'https://www.openstreetmap.org/copyright',
  by: 'OpenStreetMap contributors',
  licence: 'ODbL 1.0',
  licenceUrl: ODBL,
  notice: '© OpenStreetMap contributors',
  ...(changes ? { changes } : {}),
});

/** The Copernicus DEM's notice, as SOURCES.md gives it in full (Abisko, High places). */
const COPERNICUS_DEM_NOTICE =
  '© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA';

/** ERA5's notice, as SOURCES.md gives it (Sand to sea); used wherever ERA5 through Open-Meteo is used. */
const ERA5_NOTICE = 'Contains modified Copernicus Climate Change Service information';

const MAKEHUMAN_BASE: Credit = {
  work: 'MakeHuman base mesh, macro targets and default rig',
  workUrl: 'https://makehumancommunity.org',
  by: 'MakeHuman community',
  licence: 'CC0 1.0',
  licenceUrl: CC0,
};

const HEITZ_NEYRET =
  'E. Heitz and F. Neyret, "High-Performance By-Example Noise using a Histogram-Preserving Blending Operator", HPG 2018';
const COX_MUNK = 'C. Cox and W. Munk, the mean square slope of wind ripples, 1954';

export const COLOPHON: Group[] = [
  {
    id: 'abisko',
    title: 'Abisko',
    credits: [
      {
        work: 'Copernicus DEM GLO-30 Public (tiles N68 E018, N68 E019)',
        by: 'DLR e.V. and Airbus Defence and Space GmbH',
        licence: 'Copernicus DEM license',
        notice: COPERNICUS_DEM_NOTICE,
        changes:
          'The ground\'s tilt and shoreline at true scale, and the shore and the land\'s rise on the grown cuts; the skyline squeezed onto the fells cut\'s rim; drifts, the shore\'s ridge and the snow on the ice drawn over it.',
      },
      {
        work: 'INTERMAGNET, Abisko observatory (ABK), one-minute X, March 20 to 24, 2025',
        by: 'INTERMAGNET',
        licence: 'INTERMAGNET data terms',
        changes: 'The aurora\'s brightness, restlessness and richness, minute by minute, from the room\'s record.',
      },
      {
        work: 'Open-Meteo Historical Weather API (ECMWF IFS)',
        by: 'Open-Meteo.com',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        changes: 'The modeled wind for the record\'s hours sets the drifts\' direction, the spindrift and the sway.',
      },
      {
        work: 'HYG star database v4.4',
        by: 'astronexus',
        licence: 'CC BY-SA 4.0',
        licenceUrl: CC_BY_SA,
        changes: 'Star positions and magnitudes, drawn over the island.',
      },
      {
        work: 'Grey Wolf Rebuilt',
        workUrl: 'https://sketchfab.com/3d-models/grey-wolf-rebuilt-c0fd1738fa31413b906e2914f5a332b9',
        by: 'kenchoo',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: 'This work is based on "Grey Wolf Rebuilt" by kenchoo, licensed under CC-BY-4.0.',
        changes: 'The sled dogs\' base mesh: leaned to an Alaskan husky and given a new coat from Jack\'s dog photographs of March 24, 2025.',
      },
      {
        work: 'Grey Wolf',
        workUrl: 'https://sketchfab.com/3d-models/grey-wolf-6a9f281a9fb344f3a7b8bcab3c6f4c9a',
        by: 'all of life',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        changes: 'Rebuilt by kenchoo as "Grey Wolf Rebuilt", from which the sled dogs are made.',
      },
      {
        work: 'Arctic Explorer Male Character',
        workUrl: 'https://sketchfab.com/3d-models/arctic-explorer-male-character-edea9d0701044ba3965dfb8cbdd20141',
        by: 'chloerobyn',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice:
          'This work is based on "Arctic Explorer Male Character" (https://sketchfab.com/3d-models/arctic-explorer-male-character-edea9d0701044ba3965dfb8cbdd20141) by chloerobyn (https://sketchfab.com/chloerobyn) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)',
        changes:
          'The musher, and Jack\'s trousers, boots, mitts and face: rigged, posed on the sled and baked to vertex colors and normals; the man-hauling harness, the beard\'s cards and the cuffs\' fur cards left out.',
      },
      {
        work: 'men s black puffy jacket',
        workUrl: 'https://sketchfab.com/3d-models/men-s-black-puffy-jacket-587515ac17ad49db9541ff7c0c06affb',
        by: 'funlab117',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice:
          'This work is based on "men s black puffy jacket" (https://sketchfab.com/3d-models/men-s-black-puffy-jacket-587515ac17ad49db9541ff7c0c06affb) by funlab117 (https://sketchfab.com/funlab117) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)',
        changes: 'Jack\'s down jacket: fit to the explorer\'s body, rigged and posed, recolored as his expedition suit (royal blue over black).',
      },
      osm('The birch islet and the shore\'s wood on the grown cuts, through the Overpass API.'),
      {
        work: 'Sentinel-2 L2A, scene S2C_34WDA_20250312, band 4',
        workUrl: 'https://element84.com/earth-search/',
        by: 'Copernicus',
        licence: 'Copernicus Sentinel data, free and open',
        notice: 'Contains modified Copernicus Sentinel data 2025',
        changes:
          'The lake\'s snow cover on Torneträsk on the grown cuts: band 4 converted to snow cover, the vehicle tracks and 25 m along every shore taken out and filled from the ice around them.',
      },
      // The island's sound by where the eye is (site/src/sound/scenes/abisko-zones.ts; November 6, 2026), logged in
      // site/public/_sound/CREDITS.md.
      {
        work: 'Wind in Pine Trees, Soft Rustle, Slaley Forest, ORTF Stereo',
        workUrl: 'https://freesound.org/s/849627/',
        by: 'Hear_it_use_it',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        changes: 'The wind in the pine at the vantage and in the shore\'s scrub pines, louder close to them and heard from where they stand: 64 s cut from it, high-passed and looped.',
      },
      {
        work: 'Wind in the bush, Kitt Peak',
        workUrl: 'https://freesound.org/s/135193/',
        by: 'felix.blume',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The open wind, heard high over the island: 40 s cut from it, high-passed and looped.',
      },
    ],
    refs: [HEITZ_NEYRET],
  },
  {
    id: 'sand-to-sea',
    title: 'Mallorca',
    credits: [
      {
        work: 'Modelo Digital del Terreno MDT05, 5 m',
        workUrl: 'https://servicios.idee.es/wcs-inspire/mdt',
        by: 'Instituto Geográfico Nacional (Spain)',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: 'MDT05 2015 CC-BY 4.0 scne.es',
        changes: 'The ground of Cap de Formentor outside the 50 cm survey\'s window: whole meters, dequantized; the seabed is not in it and is drawn.',
      },
      {
        work: 'PNOA LiDAR third coverage, Modelo Digital del Terreno MDT50CM',
        workUrl: 'https://centrodedescargas.cnig.es/CentroDescargas/modelo-digital-terreno-mdt50cm',
        by: 'Instituto Geográfico Nacional / CNIG',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: 'MDT50cm-cob3 2022-2025 CC-BY 4.0 scne.es',
        changes:
          'The cape\'s ground, its land and the slab\'s sea level (from the survey\'s own open-water returns), and every height of the lighthouse and its house; on the dune cut, the drawn hills\' fine relief read from a mountainside 2.4 km southwest of the cape and turned 90 degrees.',
      },
      {
        work: 'Bathymetric isobaths from the Balearic Islands, 0-40 m (2024)',
        workUrl: 'https://doi.org/10.6084/m9.figshare.27320685',
        by: 'Mar Roca, Chengfa Benjamin Lee, Avi Putri Pertiwi, Alina Blume, Isabel Caballero, Gabriel Navarro and others',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        changes:
          'The seabed round the cape, in the model and past its edge: the lines from 25 m down off its south-east face, made a profile of the distance from the coast, stretched to the 25 m line and carried past the deepest; the north-west face, which has none, takes the same profile, and a steep fall is drawn at the cliff foot.',
      },
      {
        work: 'Bathymetry Balearic Islands, 10 m raster (2024)',
        workUrl: 'https://doi.org/10.6084/m9.figshare.26898310.v1',
        by: 'Mar Roca, Chengfa Benjamin Lee, Avi Putri Pertiwi, Alina Blume, Isabel Caballero, Gabriel Navarro and others',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        changes: 'The depth of each of the isobaths round the cape that carries none: the raster\'s median along it.',
      },
      {
        work: 'Goat',
        workUrl: 'https://sketchfab.com/3d-models/goat-15692d6248564a19bf2514ce2344ce70',
        by: 'Tolibjon',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: '"Goat" by Tolibjon, licensed under CC BY 4.0 (http://creativecommons.org/licenses/by/4.0/).',
        changes:
          'The two goats on the ledge below the lighthouse: set to 0.62 m at the withers, the long horns drawn in, the coat regraded to the Mallorcan feral goat\'s ginger-tan with a dark dorsal stripe (from Jack\'s photograph of April 6, 2025), simplified to half its triangles and bent in the shader to graze and walk.',
      },
      {
        work: 'PNOA LiDAR third coverage, Modelo Digital de Superficies MDS50CM',
        by: 'Instituto Geográfico Nacional / CNIG',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: 'MDS50cm-cob3 2022-2025 CC-BY 4.0 scne.es',
        changes: 'The canopy (the surface less the terrain): where the maquis and pines stand and how tall; the lantern\'s and the vane\'s heights.',
      },
      {
        work: 'PNOA 2024 orthophoto of the Balearic Islands, 25 cm (IDEIB ImageServer PNOA_2024_BAL_22_25cm)',
        by: 'IGN/CNIG and the Govern de les Illes Balears',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: 'Orto 2024 - www.scne.es',
        changes:
          'The cape\'s ground color, with the flight\'s shading divided out and scaled to Jack\'s day frame; its cover for where the maquis and pines stand; the terraces\' outlines compared against it.',
      },
      // Nothing of it is shown, but its terms tie use, not only redistribution, to naming the source: "The use of the map
      // service is free and free of charge under license CC BY 4.0 mentioning the origin of the data: Institut Cartogràfic
      // i Geogràfic de les Illes Balears" (the ImageServer's licence and metadata, read October 23, 2026); its credit line
      // "Mapa de fons: Orto 2023 - www.icgib.org", without "Mapa de fons" (base map), as it is not one here.
      {
        work: '2023 orthophoto of the Balearic Islands, 15 cm (IDEIB ImageServer GOIB_Ortofoto_2023_IB)',
        workUrl: 'https://ideib.caib.es/geoserveis/rest/services/imatges/GOIB_Ortofoto_2023_IB/ImageServer',
        by: 'Institut Cartogràfic i Geogràfic de les Illes Balears',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: 'Orto 2023 - www.icgib.org',
        changes:
          'Looked at only, nothing of it shown or kept: the lighthouse\'s shadow measured on it, a check on the tower\'s width and position.',
      },
      {
        work: 'INSPIRE BuildingPart service, parcel 07042A00900231',
        by: 'Dirección General del Catastro',
        licence: 'Terms of the Dirección General del Catastro',
        changes:
          'The plan of the keeper\'s house, the tower and the annexes, used transformed: registered onto the LiDAR and reduced to rectangles and heights; the raw parts are not redistributed.',
      },
      osm(
        'Through the Overpass API, map as of 2026-10-08T03:11Z: the road Ma-2210, its retaining walls and the steps, the keeper\'s house footprint, the coast and the lighthouse\'s light character; the ways moved 1.5 m onto the survey\'s road bench.',
      ),
      {
        work: 'Open-Meteo historical weather API (ERA5 reanalysis)',
        by: 'Open-Meteo.com',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: ERA5_NOTICE,
        changes:
          'The modeled wind at Formentor, April 6, 2025, 19:00 UTC, and at the dunes, April 3, 2025, 16:00 GMT, from the room\'s records.',
      },
      {
        work: 'Sentinel-2 L2A true colour, scene S2B_30RTU_20250402',
        workUrl:
          'https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/30/R/TU/2025/4/S2B_30RTU_20250402_0_L2A/TCI.tif',
        by: 'Copernicus',
        licence: 'Copernicus Sentinel data, free and open',
        notice: 'Copernicus Sentinel data 2025',
        changes: 'On the dune cut, the Tinfou dune patch\'s outline traced by eye and its ridges\' spacing and trend measured.',
      },
      {
        work: 'Copernicus DEM GLO-30 (tile N30 W006)',
        by: 'DLR e.V. and Airbus Defence and Space GmbH',
        licence: 'Copernicus DEM license',
        notice: COPERNICUS_DEM_NOTICE,
        changes: 'On the dune cut, the bigger dune\'s place and height.',
      },
      {
        work: 'GOIB_Altimetria_IB, layer 21 (10 m isobaths)',
        workUrl: 'https://ideib.caib.es/geoserveis/rest/services/public/GOIB_Altimetria_IB/MapServer/21',
        by: 'SITIBSA',
        licence: 'CC BY-SA',
        notice: 'GOIB-scne.es',
        changes: 'Only six numbers kept, the isobaths\' median distances from the coast, which shaped the modeled seabed off the cape of the older layouts (not the outpost, whose seabed is the 2024 isobaths\'); no geometry kept.',
      },
      // The island's sound by where the eye is (site/src/sound/scenes/mallorca-zones.ts; November 6, 2026), logged in
      // site/public/_sound/CREDITS.md and SOURCES.md.
      {
        work: 'Santa Ponsa Coast, Mallorca',
        workUrl: 'https://freesound.org/s/876663/',
        by: 'pulswelle',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The sea on the cape\'s rocks, heard from the shore round the eye, duller the farther off and behind the brink: cut, high-passed and looped.',
      },
      {
        work: 'strong wind on coastal path.wav',
        workUrl: 'https://freesound.org/s/706471/',
        by: 'bruno.auzet',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The wind in the brush, louder close to the maquis and the pines: cut, high-passed and looped.',
      },
      {
        work: 'Waves Close-Up',
        workUrl: 'https://freesound.org/s/681374/',
        by: 'SKrafft',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The waves on the rocks at the cliff foot, heard only near it: cut and looped.',
      },
      // The gulls' calls (site/src/sound/scenes/mallorca-gulls.ts; November 6, 2026, zones-fixes): herring gulls, the
      // yellow-legged gull's nearest kin, logged in site/public/_sound/CREDITS.md and SOURCES.md.
      {
        work: 'Herring Gull passing over roof',
        workUrl: 'https://freesound.org/s/744592/',
        by: 'genghisattenborough',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'Five flight calls cut, each played from the gull that gives it as it flies, a little lower in pitch.',
      },
      {
        work: 'Herring Gull 1.wav',
        workUrl: 'https://freesound.org/s/538016/',
        by: 'Canardo55',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'A call and a long call cut, each played from the gull that gives it, a little lower in pitch.',
      },
      {
        work: 'Herring Gull 2.wav',
        workUrl: 'https://freesound.org/s/538015/',
        by: 'Canardo55',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'Two calls, three mews and a long call cut, each played from the gull that gives it, a little lower in pitch.',
      },
      {
        work: 'ravenflyby.aif',
        workUrl: 'https://freesound.org/s/86883/',
        by: 'JamesOC',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'Single wingbeats (the Surf room\'s cut), heard from a gull flying close by.',
      },
    ],
    refs: [
      'NOAA\'s solar position formulas, for the records\' instants',
      'The Swift-Hohenberg equation, in an anisotropic form, for the ripple tile',
      HEITZ_NEYRET,
      'R. W. Sumner, J. F. O\'Brien and J. K. Hodgins, "Animating sand, mud, and snow", Computer Graphics Forum 18(1), 1999',
      'W. Wang, B. Juttler, D. Zheng and Y. Liu, the double-reflection rotation-minimising frame, ACM TOG 27(1), 2008',
    ],
  },
  {
    id: 'high-places',
    title: 'Hallstatt',
    credits: [
      {
        work: 'ALS DTM and ALS DSM Höhenraster 1 m, Stichtag 15.09.2025',
        workUrl: 'https://data.bev.gv.at/geonetwork/srv/api/records/ec12896e-1ecd-47ad-8d48-44d236e383cc',
        by: 'BEV (Bundesamt für Eich- und Vermessungswesen)',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: '© BEV 2025',
        changes:
          'Four windows read: round the town at 1 m, round the whole lake at 2 m (terrain) and 4 m (surface). The terrain model is the ground; the surface model less the terrain model is every tree\'s height, every roof\'s shape, and the chimneys and dormers.',
      },
      osm(
        'Through the Overpass API: building footprints, roads, the funicular\'s line and the churches\' rings (map as of 2026-10-08T03:24Z), each roof fit to the surface model inside its footprint; the ferries\' course (fetched 2026-10-10).',
      ),
      {
        work: 'Copernicus DEM GLO-30',
        by: 'DLR e.V. and Airbus Defence and Space GmbH',
        licence: 'Copernicus DEM license',
        notice: COPERNICUS_DEM_NOTICE,
        changes: 'The ridges beyond the bowl, for when the sun first reaches each place.',
      },
      {
        work: 'Geologische Einheiten Österreichs 1:50.000 (for the bowl, Geologische Karte der Republik Österreich 1:50.000 Blatt 96 Bad Ischl, Schäffer, 1982)',
        by: 'GeoSphere Austria',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: '© GeoSphere Austria',
        changes: 'The units the cut faces cut; the lake polygon, labeled "Zerglittene Masse", read as the lake.',
      },
      {
        work: 'INSPIRE GeologicFault 1:50.000',
        by: 'GeoSphere Austria',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        changes: 'The faults on the cut faces.',
      },
      {
        work: 'Profil 8 of the Geologische Karte der Dachsteinregion 1:50.000 (1998), as digitized by GeoSphere Austria',
        by: 'G. W. Mandl et al., Geologische Bundesanstalt; GeoSphere Austria',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: '© GeoSphere Austria',
        changes:
          'The beds\' attitude: the Dachstein limestone\'s base digitized off the section and fit to the BEV survey along its line; its 10 degree east dip drawn within the map\'s class of strike-and-dip symbols.',
      },
      {
        work: 'basemap.at Orthofoto (bmaporthofoto30cm)',
        by: 'basemap.at',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: 'Datenquelle: basemap.at',
        changes:
          'The village\'s roofs, read as numbers only and never shown: each roof face\'s color relit to a flat roof, its covering, and its roof windows.',
      },
      // The crossing boat's sound (site/src/sound/scenes/hallstatt-boat.ts; November 5, 2026), three Freesound
      // recordings, logged in site/public/_sound/CREDITS.md.
      {
        work: 'FerrySt.Lawrence.mp3',
        workUrl: 'https://freesound.org/s/703118/',
        by: 'Petermännchen',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The crossing boat\'s engine heard across the water, quieter and duller the farther off: 24 s cut from it, made mono, high-passed and looped.',
      },
      {
        work: 'boat Amazon ferry 2-deck diesel barge onboard wash2',
        workUrl: 'https://freesound.org/s/450554/',
        by: 'kyles',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The engine through the deck, heard on board: 24 s cut from it, made mono, high-passed and looped.',
      },
      {
        work: 'Sailing boat, bow wave (close perspective)',
        workUrl: 'https://freesound.org/s/360631/',
        by: 'Pfannkuchn',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The water along the hull, heard on board with the boat\'s way: 21 s cut from it, made mono, high-passed and looped.',
      },
      // The island's ground of sound by where the eye is (site/src/sound/scenes/hallstatt-zones.ts; November 6, 2026),
      // logged in site/public/_sound/CREDITS.md and SOURCES.md.
      {
        work: 'Birds_at_Dawn_Central-Europe-Springtime',
        workUrl: 'https://freesound.org/s/740989/',
        by: 'kyuke',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The dawn chorus, all round in the trees and from the nearest shore over the water, fainter the higher and the farther off: 90 s cut from it, high-passed and looped.',
      },
      {
        work: 'Dawn Chorus at a Lakeside Marina Germany',
        workUrl: 'https://freesound.org/s/852696/',
        by: 'Garuda1982',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The town\'s gardens\' birds: 90 s cut from it, high-passed, the toads\' band lowered, looped.',
      },
      {
        work: 'Water lapping on lake Pukaki',
        workUrl: 'https://freesound.org/s/528067/',
        by: 'laughatlantic',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The lapping at the waterline, heard only near it: cut and looped.',
      },
      {
        work: 'civenna bell.wav',
        workUrl: 'https://freesound.org/s/161187/',
        by: 'volivieri',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        changes: 'The hour struck from the lakefront\'s tower and Maria am Berg\'s each time the island\'s morning passes one, fainter and duller the farther off: the seven strokes cut, high-passed and made mono, and laid as many as the hour; the second tower\'s played a little lower and later.',
      },
    ],
    refs: [
      'NOAA\'s solar position formulas, with refraction, for April 28, 2025',
      'G. W. Mandl, D. van Husen and H. Lobitzer, Erläuterungen zu Blatt 96 Bad Ischl, Geologische Bundesanstalt, 2012',
      'M. J. Lighthill, Waves in Fluids, Cambridge, 1978, section 3.10',
      'J. N. Newman, Marine Hydrodynamics, MIT Press, 1977, section 6.21',
      'C. Schlick, "An Inexpensive BRDF Model for Physically-based Rendering", Computer Graphics Forum 13(3), 1994',
    ],
  },
  {
    id: 'australia',
    title: 'Australia',
    credits: [
      {
        work: 'Victorian Coastal Digital Elevation Model 2021 (VCDEM 2021), 2.5 m',
        workUrl: 'https://discover.data.vic.gov.au/dataset/victorian-coastal-digital-elevation-model-2021-vcdem-250cm',
        by: 'The State of Victoria, Department of Energy, Environment and Climate Action',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: '© The State of Victoria, Department of Energy, Environment and Climate Action',
        changes:
          'The heights of the clifftop, cliffs, beach, stacks and the measured seabed, the survey\'s gaps filled from its blended product; the cliffs\' and stacks\' steepness sculpted, and the stacks\' skirts, ledges, scour, ripples and gutters drawn over it.',
      },
      {
        work: 'Open-Meteo Marine',
        by: 'Open-Meteo.com',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        changes: 'The swell and sea level for the sea, March 17, 2026, from the room\'s record.',
      },
      {
        work: 'Open-Meteo historical weather (ECMWF)',
        by: 'Open-Meteo.com',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        changes: 'The wind for the water\'s ripples and the heath, March 17, 2026, from the room\'s record.',
      },
      {
        work: 'Sentinel-2 L2A true colour, scene S2B_54HXC_20260310',
        workUrl: 'https://element84.com/earth-search/',
        by: 'Copernicus',
        licence: 'Copernicus Sentinel data, free and open',
        notice: 'Copernicus Sentinel data 2026',
        changes: 'The sand edge, which with Jack\'s swash edge sets the still line of his day\'s beach.',
      },
      {
        work: 'Coral Fort Wall 01',
        workUrl: 'https://polyhaven.com/a/coral_fort_wall_01',
        by: 'Dimitrios Savva (photography), Rico Cilliers (processing)',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'Its displacement map, leveled and read as height at two scales, for the stacks\' and the rubble\'s close relief; its color not used.',
      },
      {
        work: 'Coastal Cliff 01',
        workUrl: 'https://polyhaven.com/a/coastal_cliff_01',
        by: 'Rob Tuytel, Rico Cilliers',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'Its scanned face, cut into pieces for the cliffs and recolored to Jack\'s photograph.',
      },
      {
        work: 'Coastal Cliff 02',
        workUrl: 'https://polyhaven.com/a/coastal_cliff_02',
        by: 'Rob Tuytel',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'Its scanned face, cut into pieces for the cliffs and recolored to Jack\'s photograph.',
      },
      {
        work: 'Coastal Cliff 04',
        workUrl: 'https://polyhaven.com/a/coastal_cliff_04',
        by: 'Rob Tuytel, Rico Cilliers',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'Its scanned face, cut into pieces for the cliffs and recolored to Jack\'s photograph.',
      },
      osm(
        'Through the Overpass API: the lookout\'s timber boardwalk, its steps and the clifftop\'s paths (ways 633837268, 633837264, 31886945, 31886948, 31886946) and the viewpoint, laid on the survey\'s ground; the walk moved up to 3.5 m off its mapped line where the ground beneath is a bank, and the bay round Jack\'s spot set by his solved camera.',
      ),
      {
        ...MAKEHUMAN_BASE,
        changes: 'The tourists on the lookout: eight of the Vatican crowd\'s bodies, dressed again for a March afternoon on the clifftop.',
      },
      // The island's sound by where the eye is (site/src/sound/scenes/australia-zones.ts; November 6, 2026): the surf
      // and the heath's breeze are synthesized; these two recordings, shared with Mallorca's and Wyoming's islands.
      {
        work: 'Waves Close-Up',
        workUrl: 'https://freesound.org/s/681374/',
        by: 'SKrafft',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The swash running up the beach and back, heard only near the waterline: cut and looped.',
      },
      {
        work: 'Wind in the bush, Kitt Peak',
        workUrl: 'https://freesound.org/s/135193/',
        by: 'felix.blume',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The open wind, heard high over the island and on the intro flight: 40 s cut from it, high-passed and looped.',
      },
    ],
    refs: [
      'DEECA, EVC benchmarks for Coastal Tussock Grassland and Coastal Headland Scrub',
      'The 1998 park plan',
      'VicFlora, Royal Botanic Gardens Victoria: the heath\'s species',
      'Modest, Radiative Heat Transfer, chapter 4 (the configuration factor of an infinite strip)',
    ],
  },
  {
    id: 'holy-cities',
    title: 'Vatican',
    credits: [
      osm(
        'Through the Overpass API (base 2026-10-08): the basilica\'s footprint and the parts on its roof, the colonnade\'s outline, the corridors, the obelisk, the fountains, bollards, lamps and the paving\'s spokes, and the site\'s axis.',
      ),
      {
        work: 'Le Vatican et la basilique de Saint-Pierre de Rome, vol. 1 (Paris, 1882), plates 7, 22 and 24, in ETH-Bibliothek Zürich\'s scans (e-rara)',
        by: 'Paul Letarouilly and Alphonse Simil',
        licence: 'Public domain',
        changes: 'The dome\'s measured section: the drum, both shells, the lantern, the ball and cross, the levels at the crossing.',
      },
      {
        work: 'Le Vatican et la basilique de Saint-Pierre de Rome, vol. 2, Palais pontifical pl. 28 (Internet Archive 00817079.31124.emory.edu)',
        by: 'P.-M. Letarouilly',
        licence: 'Public domain',
        changes: 'The Apostolic Palace\'s front: window stories, surrounds, pediments and string courses, measured by its 10 m scale bar.',
      },
      {
        work: 'PST-A LiDAR Lazio, contract 140, tile D41901245_0101: 1 m DTM and first- and last-return DSM, flown May 2, 2008',
        by: 'Ministero dell\'Ambiente e della Sicurezza Energetica',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        changes: 'The neighboring buildings\' heights and roofs, and the levels of the square before the façade: its ramps and the platform.',
      },
      {
        work: 'ECMWF ERA5 reanalysis through the Open-Meteo historical weather API',
        by: 'Open-Meteo.com',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: ERA5_NOTICE,
        changes: 'The wind and cloud over the square on April 13, 2025, modeled, from the room\'s record.',
      },
      {
        ...MAKEHUMAN_BASE,
        changes:
          'The Palm Sunday crowd\'s bodies, through MPFB 2; their coats, trousers, shoes, hair and sunglasses made from the posed bodies, colored from Jack\'s frames.',
      },
      {
        work: 'Apostolischer Palast vom Petersplatz.jpg (Wikimedia Commons)',
        workUrl: 'https://commons.wikimedia.org/wiki/File:Apostolischer_Palast_vom_Petersplatz.jpg',
        by: 'Rudolfo Kithera',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'Looked at for the Apostolic Palace\'s plaster, windows and shutters; its color carried to the palm morning; no pixels used.',
      },
      // The island's sound (site/src/sound/scenes/holy-cities.ts VATICAN; November 5, 2026), logged in
      // site/public/_sound/CREDITS.md: the broadcast's audio, used at Jack's call (not under a free licence).
      {
        work: '13 April 2025 Celebration of Palm Sunday | Cardinal Leonardo Sandri (Vatican News, YouTube)',
        workUrl: 'https://www.youtube.com/watch?v=WDvWoWUmnX0',
        by: 'Vatican Media',
        notice: '© Dicastero per la Comunicazione, Vatican Media',
        changes: 'The square\'s sound: two minutes of the choir during the procession and 83 s of the crowd before the Mass, from the broadcast\'s audio, high-passed, the chant as the square\'s loudspeakers and colonnade gave it back (above 7.5 kHz gone, an echo), looped.',
      },
    ],
    refs: [
      'The Vatican, "St. Peter\'s Basilica, augmented reality" (vatican.va): published dimensions',
      'Marcello Villani, Il colonnato di piazza S. Pietro, Roma: Gangemi, 2016',
      'Italian and English Wikipedia, "Piazza San Pietro" and "St. Peter\'s Square": the rise toward the façade, the colonnade\'s steps, the obelisk\'s height',
    ],
  },
  {
    id: 'wyoming',
    title: 'Wyoming',
    credits: [
      {
        work: 'USGS 3DEP 1 m DEM, project WY_GrandTetonNP_D22 (published 2025-01-23; lidar flown 2022-09-23)',
        by: 'U.S. Geological Survey',
        licence: 'Public domain',
        changes: 'The bare earth of the river bend and the creek; the riverbed under the water is modeled, since the DEM is flattened over the river.',
      },
      {
        work: 'USGS 3DEP lidar point cloud WY_GrandTetonNP_D22 (published 2025-01-14; flown 2022-09-23)',
        by: 'U.S. Geological Survey',
        licence: 'Public domain',
        changes: 'A 0.5 m height-above-ground model: where each tree stands, its height and crown.',
      },
      {
        work: 'NAIP 2022, 0.6 m, four bands, via Microsoft Planetary Computer',
        by: 'USDA FSA',
        licence: 'Public domain',
        changes: 'Each tree\'s kind, and the ground\'s masks (sage, bare ground, tracks, gravel, wet channel, willows), from July 19, 2022.',
      },
      {
        work: 'ESA WorldCover 10 m 2021 v200, tile N42W111',
        workUrl: 'https://esa-worldcover.org',
        by: 'ESA WorldCover consortium',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: '© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium',
        changes: 'The land cover beyond the bend (trees, bare ground, water, ice), its classes grouped into four covers for the ground.',
      },
      {
        work: 'USGS 3D Elevation Program (3DEP) 1/3 arc-second DEM',
        by: 'U.S. Geological Survey',
        licence: 'Public domain',
        changes: 'The heights of the range and the valley beyond the bend, and the peaks\' summits.',
      },
      osm('The glaciers\' and snowfields\' outlines on the range.'),
      {
        work: 'Wikidata',
        workUrl: 'https://www.wikidata.org',
        by: 'Wikidata contributors',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The peaks\' names and places.',
      },
      {
        work: 'USGS NWIS daily values, discharge: Spread Creek near Moran (13012500) and Pacific Creek at Moran (13011500)',
        workUrl: 'https://waterservices.usgs.gov/docs/dv-service/',
        by: 'U.S. Geological Survey',
        licence: 'Public domain',
        changes: 'Spread Creek\'s flow on August 11, 2025, modeled from its old record and Pacific Creek\'s: 26.0 cfs. The creek has had no gauge since 1993.',
      },
      {
        work: 'USGS NWIS instantaneous values and channel measurements: Snake River near Moran, Pacific Creek at Moran, Buffalo Fork above Lava Creek, Snake River at Moose',
        workUrl: 'https://waterservices.usgs.gov/docs/instantaneous-values/',
        by: 'U.S. Geological Survey',
        licence: 'Public domain',
        changes: 'The river bend\'s discharge at Jack\'s minute, 16:08 MDT on August 8, 2025: 2,235 cfs, summed over the gauges upstream.',
      },
      // IEM's disclaimer (read October 23, 2026): its materials "are in the public domain and may be used freely by anyone
      // for any lawful purpose. Attributing the Iowa Environmental Mesonet of Iowa State University would be appreciated."
      // The observations themselves are the NWS and FAA's ASOS reports, US federal data (public domain). The work's name
      // must keep starting "Iowa Environmental Mesonet": the Wyoming room's colophon finds it so.
      {
        work: 'Iowa Environmental Mesonet, ASOS archive: Jackson Hole airport (KJAC) METARs, August 8, 2025',
        workUrl: 'https://mesonet.agron.iastate.edu/request/download.phtml',
        by: 'Iowa Environmental Mesonet of Iowa State University',
        licence: 'Public domain',
        licenceUrl: 'https://mesonet.agron.iastate.edu/disclaimer.php',
        changes: 'The cumulus base, 9,000 ft over the field; the clouds themselves are modeled.',
      },
      {
        work: 'Open-Meteo historical weather API (ECMWF IFS 9 km analysis, with ERA5)',
        by: 'Open-Meteo.com',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: ERA5_NOTICE,
        changes: 'The wind at the river bend at Jack\'s minute, modeled: 3.06 m/s from 291 degrees, interpolated between the hours.',
      },
      {
        work: 'Horse',
        workUrl: 'https://sketchfab.com/3d-models/a6f860e43e364619bccb174a1ac7d0c9',
        by: 'Henry S (henry_7)',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: 'This work is based on "Horse" by Henry S, licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/).',
        changes:
          'The riders\' horses carry its western saddle, bridle, mane and tail; its own body and walk clip are kept as the first horse: decimated, recolored per horse and set to 1.52 m at the withers.',
      },
      {
        work: 'Horse_walking',
        workUrl: 'https://sketchfab.com/3d-models/horse-walking-c676020209c44f71bd4b1b83bba5585c',
        by: 'majidakbarimoganjogi',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice:
          'This work is based on "Horse_walking" by majidakbarimoganjogi, licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/).',
        changes:
          'The riders\' horses: its body and walk clip, decimated, recolored per horse (a tobiano drawn for the paint), the tail let down to hang, set to 1.52 m at the withers.',
      },
      {
        ...MAKEHUMAN_BASE,
        work: 'MakeHuman hm08 base mesh and macro targets',
        changes: 'The riders\' bodies, made and rigged with MPFB 2.0.17 (Joel Palmius and the MakeHuman team), recolored, decimated and seated in the saddle.',
      },
      {
        work: 'MakeHuman system assets pack (released September 2020)',
        workUrl: 'https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip',
        by: 'Data Collection AB, Joel Palmius and Jonas Hauquier',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The riders\' shirt and jeans, boots, eyebrows, eyes and hair, recolored per rider and decimated.',
      },
      {
        work: 'Realistic Animated Elk 3D Model',
        workUrl: 'https://sketchfab.com/3d-models/realistic-animated-elk-3d-model-787834f9caa2474d9f1814b807c072d7',
        by: 'WildMesh 3D',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: '"Realistic Animated Elk 3D Model" by WildMesh 3D, licensed under CC BY 4.0.',
        changes: 'A rigged bull elk: its body, head, eyes and antlers and four of its clips; its color maps packed into one atlas.',
      },
      {
        work: 'animated EAGLE',
        workUrl: 'https://sketchfab.com/3d-models/animated-eagle-8fb150270adb45aa9653e857f3fa351b',
        by: 'Asim3d',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        notice: '"animated EAGLE" by Asim3d, licensed under CC BY 4.0.',
        changes: 'A rigged bald eagle: its mesh, rig and one cycle of its flapping clip; its color map as WebP.',
      },
      {
        work: 'Bark Willow 02',
        workUrl: 'https://polyhaven.com/a/bark_willow_02',
        by: 'Charlotte Baglioni',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The grove\'s bark, worn by the trunks and limbs, grayed and darkened to the cottonwood trunks in Jack\'s photograph.',
      },
      // The island's sound (site/src/sound/scenes/wyoming.ts), five Freesound recordings, logged in
      // site/public/_sound/CREDITS.md. Each was cut to its steadiest stretch, its rumble high-passed out, and looped.
      {
        work: 'poplar.wind',
        workUrl: 'https://freesound.org/s/17508/',
        by: 'dobroide',
        licence: 'CC BY 4.0',
        licenceUrl: CC_BY,
        changes: 'The wind in the cottonwoods, heard among the trees: 30 s cut from it, high-passed and looped.',
      },
      {
        work: 'Creek - Moderate Flow',
        workUrl: 'https://freesound.org/s/264180/',
        by: 'easy_thunder',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The river, quieter and duller the farther off it is: 30 s cut from it and looped.',
      },
      {
        work: 'water river stream creek close soft good detail',
        workUrl: 'https://freesound.org/s/637960/',
        by: 'kyles',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The water close by, at the bank and in the river: 30 s cut from it and looped.',
      },
      {
        work: 'Morning in Nebraska',
        workUrl: 'https://freesound.org/s/503209/',
        by: 'Danjocross',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The sage, with meadowlarks: 40 s cut from it, high-passed, its insects\' chirping and buzz (3.3 to 7.2 kHz) taken down, and looped.',
      },
      {
        work: 'Wind in the bush, Kitt Peak',
        workUrl: 'https://freesound.org/s/135193/',
        by: 'felix.blume',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The open wind, heard from high over the island: 40 s cut from it, high-passed and looped.',
      },
      // The island by where the eye is (site/src/sound/scenes/wyoming-zones.ts; November 6, 2026), logged in
      // site/public/_sound/CREDITS.md: the grasshoppers in the sage and a raven far off.
      {
        work: 'Grasshopper wing snaps clicks KAMLOOPS 100824.flac and Grasshopper wing clicks snaps hot BADLANDS AB 190818.flac',
        workUrl: 'https://freesound.org/s/573934/',
        by: 'TRP',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'A grasshopper flying up out of the sage now and then, near the eye: nine flights and snaps cut from the two (the second, https://freesound.org/s/573935/), high-passed.',
      },
      {
        work: 'Common Raven - Yellowstone National Park',
        workUrl: 'https://freesound.org/s/519591/',
        by: 'Nivatius',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'A raven\'s croak far off every minute or few: four cut from it, high-passed.',
      },
      // The riders' and the elk's sounds (site/src/sound/scenes/wyoming-emitters.ts; November 5, 2026), logged in
      // site/public/_sound/CREDITS.md: three Freesound recordings and three of Yellowstone's (public domain).
      {
        work: 'sfx-horse-steps-1.wav',
        workUrl: 'https://freesound.org/s/159498/',
        by: 'davilca',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The riders\' hooves: twelve footfalls cut from it, each played as a horse\'s hoof lands.',
      },
      {
        work: 'G38-16-Four Horse Snorts.wav and horse snort.wav',
        workUrl: 'https://freesound.org/s/437111/',
        by: 'craigsmith and bruno.auzet',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'A horse\'s snort now and then: five cut from the two recordings (the second, https://freesound.org/s/538697/).',
      },
      {
        work: 'Horse Eating',
        workUrl: 'https://freesound.org/s/365138/',
        by: 'gibarroule',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'The elk grazing, grass torn and chewed, heard close: 25 s cut from it, high-passed and looped.',
      },
      {
        work: 'Elk Calf; Elk Bugle One; Elk Bugle Two (Yellowstone sound library)',
        workUrl: 'https://www.nps.gov/yell/learn/photosmultimedia/sounds-elk.htm',
        by: 'NPS / Shan Burson; NPS / Neal Herbert',
        licence: 'Public domain (US National Park Service)',
        licenceUrl: 'https://www.nps.gov/aboutus/disclaimer.htm',
        changes: 'The herd\'s soft calls, three cut from the calf\'s; and the bull\'s bugle, rare, three cut from the two bugles.',
      },
    ],
    refs: [
      'Chow, 1959: Manning\'s roughness for the modeled riverbed',
      'Engelund, 1974, and Ikeda, 1984: scour toward the outside of a bend',
      'Espy\'s estimate of the lifting condensation level',
      'Alex Vlachos, "Water Flow in Portal 2", SIGGRAPH 2010 talk',
      COX_MUNK,
      'Michael Toksvig, "Mipmapping Normal Maps", NVIDIA, 2005',
      'Geist, Deer of the World, 1998',
      'Skovlin et al., 2002, in Toweill and Thomas, North American Elk',
    ],
  },
  {
    id: 'ground',
    title: 'Ground textures',
    credits: [
      {
        work: 'Cliff Side',
        workUrl: 'https://polyhaven.com/a/cliff_side',
        by: 'Dario Barresi, James Ray Cock, Jenelle van Heerden',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'Australia: the limestone of the cliffs, the stacks and the cut faces, and the rock\'s grain. Hallstatt: the faces of the steepest rock.',
      },
      {
        work: 'Worn Rock Natural 01',
        workUrl: 'https://polyhaven.com/a/worn_rock_natural_01',
        by: 'Dimitrios Savva, Rob Tuytel',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'Australia: the stacks\' pits, the blocks\' grain and the cliff\'s grain. Mallorca: the stone\'s relief and tone. Hallstatt: the cobble.',
      },
      {
        work: 'Brown Mud Leaves 01',
        workUrl: 'https://polyhaven.com/a/brown_mud_leaves_01',
        by: 'Rob Tuytel',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'Australia: the soil under the heath\'s plants, and the cliff\'s grain.',
      },
      {
        work: 'Leafy Grass',
        workUrl: 'https://polyhaven.com/a/leafy_grass',
        by: 'Charlotte Baglioni',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'Australia: the heath, in the alternative texture set. Hallstatt: the grass.',
      },
      {
        work: 'Sand 03',
        workUrl: 'https://polyhaven.com/a/sand_03',
        by: 'Charlotte Baglioni',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'Australia: the close grains of the seabed, the beach and the wet sand.',
      },
      {
        work: 'Marble Cliff 03',
        workUrl: 'https://polyhaven.com/a/marble_cliff_03',
        by: 'Amal Kumar',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'Mallorca: the cliffs\' and the gentle ground\'s relief and tone. Hallstatt: the cliffs.',
      },
      {
        work: 'Snow 02',
        workUrl: 'https://polyhaven.com/a/snow_02',
        by: 'Rob Tuytel',
        licence: 'CC0 1.0',
        licenceUrl: CC0,
        changes: 'Abisko: the land\'s close snow grain, from its normal map, high-passed and Gaussianized for stochastic tiling. Hallstatt: the snow.',
      },
    ],
  },
  {
    id: 'sky',
    title: 'Sky',
    credits: [],
    refs: [
      'A. J. Preetham, P. Shirley and B. Smits, "A Practical Analytic Model for Daylight", SIGGRAPH 1999',
      'F. Kasten and A. T. Young, "Revised optical air mass tables and approximation formula", Applied Optics 28, 1989',
      'J. E. Hansen and L. D. Travis, "Light scattering in planetary atmospheres", Space Science Reviews 16, 1974',
      'H. Koschmieder, the meteorological range, 1924',
    ],
  },
  {
    id: 'touches',
    title: 'Gulls',
    credits: [],
    refs: [
      'K. M. Olsen and H. Larsson, Gulls of Europe, Asia and North America, Helm, 2004',
      'P. Menkhorst et al., The Australian Bird Guide, CSIRO, 2017',
      'C. J. Pennycuick, Modelling the Flying Bird, Academic Press, 2008, chapter 11',
      'C. J. Pennycuick, "Predicting wingbeat frequency and wavelength of birds", J. Exp. Biol. 150, 1990',
      'C. J. Pennycuick, "Flight of auks (Alcidae) and other northern seabirds compared with southern Procellariiformes: ornithodolite observations", J. Exp. Biol. 128, 1987',
    ],
  },
  {
    id: 'engine',
    title: 'Engine',
    credits: [
      {
        work: 'three.js r186',
        workUrl: 'https://github.com/mrdoob/three.js',
        by: 'three.js authors',
        licence: 'MIT',
        licenceUrl: MIT,
        notice: '© 2010 to 2026 three.js authors',
        changes:
          'The renderer on its WebGPU and WebGL2 backends, node materials and TSL, lights and shadow maps, clipping and the drawn sky\'s filtering; the arithmetic of its ACES filmic and Neutral tone-mapping curves copied into plain numbers; its FXAA pass, behind a switch.',
      },
      {
        work: 'Khronos PBR Neutral tone mapping (glTF Sample Viewer)',
        by: 'The Khronos Group',
        licence: 'Apache 2.0',
        licenceUrl: APACHE,
        changes: 'The curve, drawn by three.js\'s NeutralToneMapping, and its arithmetic copied in plain numbers into the engine.',
      },
      {
        work: 'Hash without Sine (Shadertoy 4djSRW)',
        by: 'Dave Hoskins',
        licence: 'MIT',
        licenceUrl: MIT,
        notice: '© 2014 David Hoskins',
        changes: 'A hash of a 2D cell in the ground, four lines written again in TSL.',
      },
      {
        work: 'Saltreach (iamtechartist/coastal-simulation)',
        by: 'Techartist',
        licence: 'MIT',
        licenceUrl: MIT,
        notice: '© 2026 Techartist',
        changes:
          'The foam\'s transport pass follows its scheme (bore, impact and advancing-edge sources; semi-Lagrangian foam; material coordinates carried and restored; a wetness memory). Two of its ideas carried into the water, no code: the face depth above the higher of two beds, and a foam source at an arriving front.',
      },
      {
        work: 'reality-js (aiimpl/reality-js)',
        by: 'ai_impl',
        licence: 'MIT',
        licenceUrl: MIT,
        notice: '© 2026 ai_impl',
        changes: 'The foam\'s lace, cut from noise contours, follows its laceLayer and lace.',
      },
    ],
    refs: [
      'The Astronomical Almanac\'s low-precision solar position formulae',
      'Isidoro, "Shadow Mapping: GPU-based Tips and Techniques", GDC 2006',
      'Filip Strugar, "Continuous Distance-Dependent Level of Detail for Rendering Heightmaps", Journal of Graphics, GPU, and Game Tools 14(4), 2009',
      'Thatcher Ulrich, "Rendering Massive Terrains using Chunked Level of Detail Control", SIGGRAPH 2002 course notes',
      'Morten Mikkelsen, "Bump Mapping Unparametrized Surfaces on the GPU", 2010',
      'Stephen Hill, the ACES filmic fit (ltc_code), by way of three.js',
      'The PCG hash (pcg-random.org), by way of three.js',
      'G. S. Stelling and S. P. A. Duinmeijer, "A staggered conservative scheme for every Froude number in rapidly varied shallow water flows", Int. J. Numer. Meth. Fluids 43, 2003',
      'Tonelli and Petti, Coastal Engineering 56, 2009, and Tissier et al., Coastal Engineering 67, 2012: the switch between breaking and non-breaking equations',
      'E. Bruneton, F. Neyret and N. Holzschuch, "Real-time realistic ocean lighting using seamless transitions from geometry to BRDF", 2010',
      COX_MUNK,
      'A. Kaplanyan et al., specular antialiasing',
    ],
  },
];

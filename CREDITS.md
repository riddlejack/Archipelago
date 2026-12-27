# Whose work a Photocopy world is made of

Every world carries its own list of the data it used (`credits` in `world.json`, shown in the viewer, copied into HTML and GLB exports). This page is the whole list. If you share a world, a still or a film of one, keep its credits with it.

## Surface textures (`viewer/public/detail/`)

`viewer/tools/detail.py` bakes 25 close-up layers. Eight of them start from five scans by [Poly Haven](https://polyhaven.com), all [CC0](https://polyhaven.com/license): free for any use, credit not required and gladly given. Each has its own colour divided out, because in a world the colour is measured from above and only the grain comes from here.

| scan | by | layers |
| --- | --- | --- |
| [Brown Mud Leaves 01](https://polyhaven.com/a/brown_mud_leaves_01) | Rob Tuytel | forest floor, scrub |
| [Leafy Grass](https://polyhaven.com/a/leafy_grass) | Charlotte Baglioni | grass, scrub |
| [Sand 03](https://polyhaven.com/a/sand_03) | Charlotte Baglioni | sand, lake and sea bed |
| [Cliff Side](https://polyhaven.com/a/cliff_side) | Dario Barresi, James Ray Cock, Jenelle van Heerden | rock |

Soil, asphalt and gravel are thousands of drawn stones dropped on a tile. The other layers (paving, field, cobble, mown grass, roof felt, deck, brick, clapboard, stucco, ashlar, barrel tile, shingle, standing seam, concrete) are drawn by `viewer/tools/detail.py` from noise and arithmetic. So are the window and leaf pictures in GLB exports (`photocopy/gltf.py`). `crag.webp`, the gullies on steep ground, is worn out of noise by simulated rain in `viewer/tools/crag.py`.

To bake them again: `cd islands/site && npm run islands:restore`, which fetches the scans, then `python viewer/tools/detail.py islands/site/public/_islands/_textures`.

## Trees and shrubs (`photocopy/library/`)

Every tree, shrub, twig, leaf and flower in it is ours: drawn by the recipes in `library/make/` and baked with [Blender](https://www.blender.org). No model or photo of anybody else's went into them. They are given to the public domain ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)). Which species to make first was counted from Overture Maps places; none of that data is in the files.

What was right and wrong about each tree was judged beside openly licensed photos from [iNaturalist](https://www.inaturalist.org) and [Open Images](https://storage.googleapis.com/openimages/web/index.html). They were looked at and are not in the files.

The bark on the trunks is scanned: 24 scans by [Poly Haven](https://polyhaven.com), all [CC0](https://polyhaven.com/license), fetched and made ready by `library/make/bark.py`. The barks of coconut palm, aspen and birch, which they have no scan of, are drawn by the same file.

| scan | our name |
| --- | --- |
| [jolcham oak bark 01](https://polyhaven.com/a/jolcham_oak_bark_01) | oak |
| [bark willow](https://polyhaven.com/a/bark_willow) | willow |
| [bark willow 02](https://polyhaven.com/a/bark_willow_02) | willow_old |
| [bark platanus](https://polyhaven.com/a/bark_platanus) | plane |
| [pine bark](https://polyhaven.com/a/pine_bark) | pine |
| [knotted pine bark](https://polyhaven.com/a/knotted_pine_bark) | pine_knotted |
| [metasequoia bark](https://polyhaven.com/a/metasequoia_bark) | redwood |
| [japanese cedar bark](https://polyhaven.com/a/japanese_cedar_bark) | cedar |
| [chinese cedar bark](https://polyhaven.com/a/chinese_cedar_bark) | cypress |
| [eucalyptus bark](https://polyhaven.com/a/eucalyptus_bark) | eucalyptus |
| [bark bluegum](https://polyhaven.com/a/bark_bluegum) | bluegum |
| [palm bark](https://polyhaven.com/a/palm_bark) | palm |
| [palm tree bark](https://polyhaven.com/a/palm_tree_bark) | palm_ringed |
| [fever tree bark](https://polyhaven.com/a/fever_tree_bark) | acacia |
| [japanese camphor bark](https://polyhaven.com/a/japanese_camphor_bark) | camphor |
| [japanese hackberry bark](https://polyhaven.com/a/japanese_hackberry_bark) | hackberry |
| [chinese hackberry bark](https://polyhaven.com/a/chinese_hackberry_bark) | hackberry_warty |
| [japanese zelkova bark](https://polyhaven.com/a/japanese_zelkova_bark) | zelkova |
| [sakura bark](https://polyhaven.com/a/sakura_bark) | cherry |
| [trident maple bark](https://polyhaven.com/a/trident_maple_bark) | maple |
| [japanese sycamore](https://polyhaven.com/a/japanese_sycamore) | sycamore |
| [bark brown 02](https://polyhaven.com/a/bark_brown_02) | rough |
| [bark brown 01](https://polyhaven.com/a/bark_brown_01) | ridged |
| [tree bark 03](https://polyhaven.com/a/tree_bark_03) | furrowed |

## Rock (`photocopy/library/stone/`)

How each kind of rock breaks, some metres of cliff, then a metre or two of it, then a hand's breadth, comes from scans by [Poly Haven](https://polyhaven.com), all
[CC0](https://polyhaven.com/license): free for any use, credit not required and gladly given. Some are flat surfaces, some whole cliffs scanned in the round and laid flat. `library/make/stone_scan.py` fetches them. Each has its own colour divided out. What `library/make/stone.py` lays over them, beds, bands, flint, mica, the sand between pebbles, is ours, grown from numbers.

| scan | by | used for |
| --- | --- | --- |
| [Cliff Side](https://polyhaven.com/a/cliff_side) | James Ray Cock, Jenelle van Heerden and Dario Barresi | sandstone (block) |
| [Coastal Cliff 01](https://polyhaven.com/a/coastal_cliff_01) | Rob Tuytel and Rico Cilliers | tuff (wall) |
| [Coastal Cliff 02](https://polyhaven.com/a/coastal_cliff_02) | Rob Tuytel | limestone (wall) |
| [Dark Rock 02](https://polyhaven.com/a/dark_rock_02) | Amal Kumar | sandstone (block) |
| [Dry Riverbed Rock](https://polyhaven.com/a/dry_riverbed_rock) | Amal Kumar | granite (skin), gneiss (skin) |
| [Ganges River Pebbles](https://polyhaven.com/a/ganges_river_pebbles) | Amal Kumar | conglomerate (wall, block, skin) |
| [Marble Cliff 01](https://polyhaven.com/a/marble_cliff_01) | Amal Kumar | basalt (wall), slate (wall) |
| [Marble Cliff 02](https://polyhaven.com/a/marble_cliff_02) | Amal Kumar | basalt (wall, block) |
| [Marble Cliff 03](https://polyhaven.com/a/marble_cliff_03) | Amal Kumar | sandstone (wall), conglomerate (wall) |
| [Marble Cliff 04](https://polyhaven.com/a/marble_cliff_04) | Amal Kumar | karst (wall), chalk (wall) |
| [Marble Cliff 05](https://polyhaven.com/a/marble_cliff_05) | Amal Kumar | granite (wall), gneiss (wall) |
| [Marble Cliff 06](https://polyhaven.com/a/marble_cliff_06) | Amal Kumar | chalk (block) |
| [Marble Rock 01](https://polyhaven.com/a/marble_rock_01) | Amal Kumar | karst (block) |
| [Marble Rock 02](https://polyhaven.com/a/marble_rock_02) | Amal Kumar | chalk (skin) |
| [Quarry Wall](https://polyhaven.com/a/quarry_wall) | Dimitrios Savva | gneiss (block) |
| [Quarry Wall 02](https://polyhaven.com/a/quarry_wall_02) | Dimitrios Savva | karst (skin), slate (skin) |
| [Rock 01](https://polyhaven.com/a/rock_01) | Rob Tuytel | karst (skin), conglomerate (block, skin) |
| [Rock 04](https://polyhaven.com/a/rock_04) | Rob Tuytel | tuff (block) |
| [Rock 05](https://polyhaven.com/a/rock_05) | Rob Tuytel | tuff (skin) |
| [Rock 2](https://polyhaven.com/a/rock_2) | Rob Tuytel | limestone (skin) |
| [Rock 3](https://polyhaven.com/a/rock_3) | Rob Tuytel | basalt (skin) |
| [Rock Face](https://polyhaven.com/a/rock_face) | Greg Zaal and Dario Barresi | tuff (wall), limestone (block) |
| [Rock Face 01](https://polyhaven.com/a/rock_face_01) | Dario Barresi | slate (wall, block) |
| [Rock Face 03](https://polyhaven.com/a/rock_face_03) | Dario Barresi and Rico Cilliers | granite (block), limestone (block) |
| [Rocks Ground 09](https://polyhaven.com/a/rocks_ground_09) | Rob Tuytel | conglomerate (wall) |
| [Sandstone Cracks](https://polyhaven.com/a/sandstone_cracks) | Rob Tuytel | sandstone (skin), chalk (skin) |
| [Worn Rock Natural 01](https://polyhaven.com/a/worn_rock_natural_01) | Rob Tuytel and Dimitrios Savva | chalk (block) |

## Cut stone (`photocopy/library/masonry/`)

Walls of cut stone, brick, plaster and roofs. The walls of granite, limestone, Portland stone, travertine and brownstone are laid stone by stone by `library/make/masonry.py`; the faces of the rough
ones are cut out of scans by [Poly Haven](https://polyhaven.com), all [CC0](https://polyhaven.com/license): free for any use, credit not required and gladly given. Rubble, dry stone, brick, tiles, slates
and old plaster are whole scans. The shade each was photographed in and its own colour are divided out. Joints, chisel marks, crystals, shells and the holes in travertine are ours, grown from numbers.

| scan | by | used for |
| --- | --- | --- |
| [Brick Wall 006](https://polyhaven.com/a/brick_wall_006) | Jan Burghardt | red brick (courses) |
| [Castle Wall Slates](https://polyhaven.com/a/castle_wall_slates) | Rob Tuytel | rubble (courses) |
| [Clay Roof Tiles 02](https://polyhaven.com/a/clay_roof_tiles_02) | Amal Kumar | clay tiles (courses) |
| [Damaged Plaster](https://polyhaven.com/a/damaged_plaster) | Amal Kumar | old plaster (courses) |
| [Grey Plaster 02](https://polyhaven.com/a/grey_plaster_02) | Rob Tuytel | old plaster (block), Roman stucco, the stains on Portland stone |
| [Grey Roof Tiles 02](https://polyhaven.com/a/grey_roof_tiles_02) | Rob Tuytel | slate roof (courses) |
| [Marble Cliff 05](https://polyhaven.com/a/marble_cliff_05) | Amal Kumar | the breaks of both rough granites (block) |
| [Medieval Blocks 03](https://polyhaven.com/a/medieval_blocks_03) | Rob Tuytel | the stones of the limestone ashlar (courses) |
| [Plastered Wall 03](https://polyhaven.com/a/plastered_wall_03) | Rob Tuytel | Roman stucco (courses) |
| [Quarry Wall 02](https://polyhaven.com/a/quarry_wall_02) | Dimitrios Savva | dry stone and rubble (block) |
| [Rock 01](https://polyhaven.com/a/rock_01) | Rob Tuytel | the fine grain of Portland stone, travertine, brick and tile (block) |
| [Rock 04](https://polyhaven.com/a/rock_04) | Rob Tuytel | limestone ashlar (block) |
| [Rock 06](https://polyhaven.com/a/rock_06) | Rob Tuytel | Cornish granite (courses) |
| [Rock 08](https://polyhaven.com/a/rock_08) | Rob Tuytel | brownstone |
| [Rock Surface](https://polyhaven.com/a/rock_surface) | Amal Kumar | Brooklyn granite (courses), slate roof (block) |
| [Rock Wall 08](https://polyhaven.com/a/rock_wall_08) | Amal Kumar | dry stone (courses) |
| [Rough Block Wall](https://polyhaven.com/a/rough_block_wall) | Rob Tuytel | the stones of both rough granites (courses) |
| [Sandstone Blocks 05](https://polyhaven.com/a/sandstone_blocks_05) | Rob Tuytel | the stones of both rough granites (courses) |
| [Yellow Brick](https://polyhaven.com/a/yellow_brick) | Rob Tuytel | London stock brick (courses) |

## Moss (`photocopy/library/growth/`)

Grown shoot by shoot by `library/make/growth.py`. Our own work, CC0; no picture of anybody's is in it.

## Loose stones and sand (`photocopy/library/loose/`)

Every stone and grain of the scree, gravel, river stones, shingle, sand, cracked earth and black sand is out of scans by [Poly Haven](https://polyhaven.com), all
[CC0](https://polyhaven.com/license): free for any use, credit not required and gladly given. `library/make/loose.py` fetches them, lays them anew at the size that is
wanted, lets larger stones into the ground, and gives each its share of the usual colour. The ripples of the sand are ours, reckoned there.

| scan | by | used for |
| --- | --- | --- |
| [Dry Ground Rocks](https://polyhaven.com/a/dry_ground_rocks) | Rob Tuytel | desert ground |
| [Dry River Pebbles](https://polyhaven.com/a/dry_river_pebbles) | Amal Kumar | river stones |
| [Ganges River Pebbles](https://polyhaven.com/a/ganges_river_pebbles) | Amal Kumar | river stones, pebble beach, lava gravel |
| [Gray Rocks](https://polyhaven.com/a/gray_rocks) | Dimitrios Savva | scree, gravel |
| [Low Tide Rocks](https://polyhaven.com/a/low_tide_rocks) | Dimitrios Savva | pebble beach, lava gravel |
| [Rocks Ground 01](https://polyhaven.com/a/rocks_ground_01) | Rob Tuytel | scree, shell bits in the sand |
| [Rocky Trail](https://polyhaven.com/a/rocky_trail) | Amal Kumar | gravel |
| [Sand 02](https://polyhaven.com/a/sand_02) | Charlotte Baglioni | sand, desert ground, lava gravel |
| [Sand 03](https://polyhaven.com/a/sand_03) | Charlotte Baglioni | wet sand |

## Ground and grass (`photocopy/library/ground/`, `photocopy/library/tuft/`)

Soil, turf, needles, moss and fallen leaves are scans by [Poly Haven](https://polyhaven.com), all [CC0](https://polyhaven.com/license): free for any
use, credit not required and gladly given. `library/make/ground.py` fetches them, makes them repeat and divides their own colour out. The tufts of grass are
grown by `library/make/tufts.py`, blade by blade; the blades and seed heads it hangs on them are cut out of one more scan. The outlines of single leaves on the
ground are ours, reckoned in the shader.

| scan | by | used for |
| --- | --- | --- |
| [Brown Mud Dry](https://polyhaven.com/a/brown_mud_dry) | Rob Tuytel | loam |
| [Brown Mud Rocks 01](https://polyhaven.com/a/brown_mud_rocks_01) | Rob Tuytel | dark grit |
| [Dry Decay Leaves](https://polyhaven.com/a/dry_decay_leaves) | Amal Kumar | leaf litter |
| [Dry Ground Rocks](https://polyhaven.com/a/dry_ground_rocks) | Rob Tuytel | dry earth |
| [Farm Soil](https://polyhaven.com/a/farm_soil) | Amal Kumar | tilth |
| [Forest Leaves 02](https://polyhaven.com/a/forest_leaves_02) | Rob Tuytel | moss and leaves |
| [Forest Leaves 03](https://polyhaven.com/a/forest_leaves_03) | Rob Tuytel, Dimitrios Savva | laurel litter |
| [Forest Leaves 04](https://polyhaven.com/a/forest_leaves_04) | Rob Tuytel | leaf mould |
| [Forest Ground 01](https://polyhaven.com/a/forrest_ground_01) | Rob Tuytel | turf |
| [Forest Ground 03](https://polyhaven.com/a/forrest_ground_03) | Rob Tuytel | needles |
| [Forest Sand 01](https://polyhaven.com/a/forrest_sand_01) | Rob Tuytel | steppe earth |
| [Dirt Floor](https://polyhaven.com/a/dirt_floor) | eye-candy.xyz | dust |
| [Grass Medium 01](https://polyhaven.com/a/grass_medium_01) | Rob Tuytel, Rico Cilliers | all tufts of grass |
| [Leaves Forest Ground](https://polyhaven.com/a/leaves_forest_ground) | Dario Barresi, Dimitrios Savva | pale leaves |
| [Mud Cracked Dry 03](https://polyhaven.com/a/mud_cracked_dry_03) | Dario Barresi, Dimitrios Savva | cracked clay |
| [Mud Forest](https://polyhaven.com/a/mud_forest) | eye-candy.xyz | dark mould |
| [Red Dirt Mud 01](https://polyhaven.com/a/red_dirt_mud_01) | Rob Tuytel | red earth |
| [Sparse Grass](https://polyhaven.com/a/sparse_grass) | Amal Kumar | thin turf |
| [Winter Leaves](https://polyhaven.com/a/winter_leaves) | Dimitrios Savva | winter leaves |
| [Withered Grass](https://polyhaven.com/a/withered_grass) | Charlotte Baglioni | straw |

## Shop windows (`viewer/public/goods/`)

Set up and photographed in [Blender](https://www.blender.org) by `library/make/goods/`. The labels, books, clothes, shoes, bags, jewels, bread, flowers, meat, fish, toys and shelves are ours; about
a hundred things among them (fruit, tools, vases, cameras, radios, potted plants) are models by [Poly Haven](https://polyhaven.com), all [CC0](https://polyhaven.com/license), credit not
required and gladly given; `haven("...")` in the code names each. The clothes hang on the body described under People below. The lettering is set in open fonts from
[Google Fonts](https://fonts.google.com), which are not shipped. Every maker and title is invented. The pictures are CC0.

## Writing on Mughal arches (`viewer/src/writing.ts`)

The outlines of its letters are those of [Amiri](https://github.com/aliftype/amiri), Copyright the Amiri Project Authors, under the
[SIL Open Font License 1.1](https://openfontlicense.org), set and stretched by `library/make/writing.py`. The words are the first verses of the thirty-sixth chapter of the Quran.

## Flags (`viewer/public/flags/`)

The countries' are from [flag-icons](https://github.com/lipis/flag-icons) by Panayiotis Lipiridis and contributors (MIT), drawn at 256 x 160. Those of the United States' states, of San Francisco and of Chicago are public domain files from [Wikimedia Commons](https://commons.wikimedia.org/wiki/Flags_of_the_U.S._states_and_territories) (Mississippi's: free use for anyone).

## Open data (`photocopy/sources/`)

| what | credit it as | terms |
| --- | --- | --- |
| Buildings, roads, water, land use, places | Overture Maps Foundation, © OpenStreetMap contributors and others | [ODbL or CDLA Permissive 2.0, by theme](https://docs.overturemaps.org/attribution/) |
| Names of shops and other places, in rough drafts | Overture Maps Foundation, overturemaps.org. Data from Meta, Microsoft and BrightQuery; data from Foursquare, Copyright 2024 Foursquare Labs, Inc. All rights reserved, transformed to the Overture schema; data from All the Places | [CDLA Permissive 2.0; Apache 2.0; CC0](https://docs.overturemaps.org/attribution/) |
| Which house a shop is in, in rough drafts | © OpenStreetMap contributors, read from the tiles of the OpenStreetMap Foundation or of VersaTiles | [ODbL](https://www.openstreetmap.org/copyright) |
| Year, floors and walls of houses, France, in rough drafts | BD TOPO, © IGN | [Licence Ouverte 2.0](https://geoservices.ign.fr/bdtopo) |
| Year of houses, the Netherlands, in rough drafts | Basisregistratie Adressen en Gebouwen, Kadaster | [public domain](https://www.pdok.nl/introductie/-/article/basisregistratie-adressen-en-gebouwen-ba-1) |
| Year of houses, Chicago, to line a photo up with the town of its day | Building Footprints, City of Chicago | [the city's terms of use](https://data.cityofchicago.org/d/syp8-uezg) |
| Year of houses, New York, to line a photo up with the town of its day | Building Footprints, NYC Office of Technology and Innovation | [NYC Open Data, free to use](https://opendata.cityofnewyork.us/overview/) |
| How old the buildings of a region are, Europe, in rough drafts | Eurostat, census of 2021, tables cens_21dwop_r3 and cens_21dwob_r3; regions © EuroGeographics | [free reuse, source named](https://ec.europa.eu/eurostat/help/copyright-notice) |
| How old the buildings of a county are, United States, in rough drafts | US Census Bureau, American Community Survey 2019 to 2023 | public domain |
| Kind, walls and roof of houses that somebody photographed, in rough drafts | the photographers on Mapillary | [CC BY-SA 4.0](https://www.mapillary.com/terms); what is kept are odds, no picture |
| Ground, some forty countries, 0.25 to 10 m | Mapterhorn terrain tiles, from open national elevation surveys; a world's own list names the survey behind it | [each survey's own open terms](https://mapterhorn.com/attribution) |
| Ground, parts of Italy, 1 m | Piano Straordinario di Telerilevamento Ambientale, Ministero dell'Ambiente e della Sicurezza Energetica (CC BY 4.0) | [CC BY 4.0](https://sim.mase.gov.it/portalediaccesso/) |
| Ground and sea bed, Victoria's coast, 2.5 m | Victorian Coastal Digital Elevation Model 2021, © State of Victoria, Department of Energy, Environment and Climate Action (CC BY 4.0) | [CC BY 4.0](https://discover.data.vic.gov.au/dataset/victorian-coastal-digital-elevation-model-2021-vcdem-250cm) |
| Ground you hand over yourself, with `--ground` | a survey of your own; put its owner's credit beside anything you share | whatever its owner says |
| Ground beyond 60° north, 2 m | ArcticDEM, Polar Geospatial Center, imagery © Vantor | [CC BY 4.0](https://www.pgc.umn.edu/data/arcticdem/) |
| Ground beyond 60° south, 2 m | Reference Elevation Model of Antarctica, Polar Geospatial Center, imagery © Vantor | [CC BY 4.0](https://www.pgc.umn.edu/data/rema/) |
| Height of trees and scrub, whole world, 1 m | Canopy Height Maps v2, Meta and World Resources Institute, imagery © Vantor 2016 | [CC BY 4.0](https://registry.opendata.aws/dataforgood-fb-forestsv2/) |
| Ground, whole world, 30 m | Copernicus DEM GLO-30, © DLR/Airbus, provided under COPERNICUS by the EU and ESA | [free, with the credit](https://registry.opendata.aws/copernicus-dem/) |
| Ground, whole world, where the others have holes | Terrain Tiles (Mapzen / AWS Open Data) | [free, with the credits of its own sources](https://registry.opendata.aws/terrain-tiles/) |
| Ground, United States, 1 m | USGS 3D Elevation Program, 1 metre digital elevation model | [public domain](https://www.usgs.gov/3d-elevation-program) |
| Ground, United States, 10 m | USGS 3DEP 1/3 arc-second DEM | [public domain](https://www.usgs.gov/3d-elevation-program) |
| Roofs, trees and ground, United States | USGS 3D Elevation Program LiDAR point clouds | [public domain](https://registry.opendata.aws/usgs-lidar/) |
| Roofs, trees and ground, Canada | High Resolution Digital Elevation Model Mosaic, Natural Resources Canada | [Open Government Licence - Canada](https://open.canada.ca/data/en/dataset/0fe65119-e96e-4a57-8bfe-9d9245fba06b) |
| Roofs, trees and ground, New Zealand | New Zealand LiDAR 1m DEM and DSM, Toitū Te Whenua Land Information New Zealand | [CC BY 4.0](https://www.linz.govt.nz/products-services/data/types-linz-data/elevation-data) |
| Roofs, trees and ground, Scotland | Scottish Public Sector LiDAR, Scottish Government, SEPA, Fugro and Scottish Water | [Open Government Licence v3.0](https://remotesensingdata.gov.scot/) |
| Roofs, trees and ground, England | LIDAR Composite 1m, © Environment Agency copyright and/or database right | [Open Government Licence v3.0](https://environment.data.gov.uk/survey) |
| Roofs, trees and ground, France | LiDAR HD, © IGN | [Licence Ouverte 2.0](https://geoservices.ign.fr/lidarhd) |
| Roofs, trees and ground, the Netherlands | Actueel Hoogtebestand Nederland, Rijkswaterstaat, provinces and water boards | [CC0](https://www.ahn.nl/) |
| Roofs, trees and ground, Switzerland | swissSURFACE3D Raster and swissALTI3D, © swisstopo | [free, with the credit](https://www.swisstopo.admin.ch/en/height-model-swisssurface3d-raster) |
| Colour of the ground, 10 m | Contains modified Copernicus Sentinel-2 data | [free, with the credit](https://registry.opendata.aws/sentinel-2-l2a-cogs/) |
| Which buildings are great ones, their age, manner and height, in rough drafts | Wikidata | [CC0](https://www.wikidata.org/wiki/Wikidata:Licensing) |
| Facts of a great building (towers, stone, heights), read in the visitor's browser and not kept | Wikipedia's articles and their pictures on Wikimedia Commons; no text or picture is shown | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), pictures each by its own |
| What that eye was shown to learn towers, roofs, fronts and manners from: 706 photographs sorted by hand, 6,000 by their building's style (none is kept, here or in the table) | [Google Landmarks Dataset v2](https://github.com/cvdfoundation/google-landmark), photographs from Wikimedia Commons | annotations CC BY 4.0, photographs each under its own open license |
| The eye that tells towers, roofs, fronts, paint and manners off a great building's picture (not in the repository, but in the site's data: `npm run data` in `site/`) | [TinyCLIP](https://github.com/microsoft/Cream/tree/main/TinyCLIP) ViT-39M/16, Microsoft; the small table on top is ours | MIT |
| How the world builds, counted (`photocopy/almanac`: walls, roofs, floors, colours, road surfaces and widths) | Overture Maps Foundation, © OpenStreetMap contributors | [ODbL](https://opendatacommons.org/licenses/odbl/1-0/): the tables are a derived database and stay under it |
| Kinds of rock (`photocopy/almanac/rock.xz`) | USGS and Esri, Global Ecological Land Units 2015, after GLiM, Hartmann and Moosdorf 2012 | [Public domain](https://www.sciencebase.gov/catalog/item/63c9d475d34e06fef14f3b22) |
| Species met round a place (`photocopy/almanac/nature.xz`) | iNaturalist Open Dataset and its observers; counts only, no pictures | [Open Data on AWS](https://registry.opendata.aws/inaturalist-open-data) |
| People to the square kilometre | Meta and CIESIN, Columbia University, High Resolution Settlement Layer; source imagery © 2016 DigitalGlobe | [CC BY 4.0](https://registry.opendata.aws/dataforgood-fb-hrsl/) |
| Kind of land, 10 m | © ESA WorldCover project 2021, contains modified Copernicus Sentinel data | [CC BY 4.0](https://esa-worldcover.org/) |
| Which plants belong where | RESOLVE Ecoregions 2017, Dinerstein et al., packed small in `photocopy/sources/ecoregions.xz` | [CC BY 4.0](https://ecoregions.appspot.com/) |
| Which stones streets are laid with | OpenStreetMap contributors, the planet file of December 2026, packed small in `photocopy/sources/laid.xz` and `viewer/src/draft/laid-table.ts` | [ODbL](https://www.openstreetmap.org/copyright) |
| Where the world's towns are | GeoNames, places with over 15,000 people, packed small in `photocopy/sources/towns.xz` | [CC BY 4.0](https://www.geonames.org/) |
| Where each plant is native | World Checklist of Vascular Plants, version 16, Govaerts R. (ed.), Royal Botanic Gardens, Kew, by way of [rWCVPdata](https://github.com/matildabrown/rWCVPdata); our species only, packed small in `photocopy/sources/natives.xz` | [CC BY 4.0](https://doi.org/10.34885/nswv-8994) |
| Aerial photographs, United States, 0.6 m | USDA NAIP aerial imagery via the USGS National Map | [public domain](https://www.usgs.gov/centers/eros/science/usgs-eros-archive-aerial-photography-national-agriculture-imagery-program-naip) |
| Aerial pictures, New Zealand | Toitū Te Whenua Land Information New Zealand and the councils that had them flown | [CC BY 4.0](https://www.linz.govt.nz/products-services/data/types-linz-data/aerial-imagery) |
| Aerial pictures, France | BD ORTHO, © IGN | [Licence Ouverte 2.0](https://geoservices.ign.fr/bdortho) |
| Aerial pictures, the Netherlands | Beeldmateriaal Nederland | [CC BY 4.0](https://www.beeldmateriaal.nl/) |
| Aerial pictures, Switzerland | SWISSIMAGE 10 cm, © swisstopo | [free, with the credit](https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10) |
| Weather at the hour of the photo | Weather by Open-Meteo.com, ECMWF reanalysis | [CC BY 4.0](https://open-meteo.com/) |
| What a month is usually like, where nobody has a record of the hour | Climate from the Global Surface Summary of the Day, NOAA National Centers for Environmental Information | [public domain](https://registry.opendata.aws/noaa-gsod/) |
| On how many days of a month it rains or snows | Global Historical Climatology Network daily, NOAA National Centers for Environmental Information | [public domain](https://registry.opendata.aws/noaa-ghcn/) |
| The same where no rain gauge is near | ERA5 reanalysis, Copernicus Climate Change Service (Hersbach et al.), as kept by WeatherBench 2 on Google Cloud | [Copernicus licence](https://cds.climate.copernicus.eu/datasets/reanalysis-era5-single-levels) |
| The same, when Open-Meteo has had its fill of questions | Weather: ERA5 hourly reanalysis, Copernicus Climate Change Service (Hersbach et al.), via Google Cloud public data | [Copernicus licence](https://cds.climate.copernicus.eu/datasets/reanalysis-era5-single-levels) |
| Where aurora could be seen | Kp index by GFZ Potsdam, doi:10.5880/Kp.0001 | [CC BY 4.0](https://kp.gfz.de/) |
| The globe's day and night | NASA Earth Observatory, Blue Marble and Black Marble | [free, with the credit](https://www.nasa.gov/nasa-brand-center/images-and-media/) |
| The globe's coasts, lakes and borders | Made with Natural Earth | [public domain](https://www.naturalearthdata.com/about/terms-of-use/) |

## The night sky (`viewer/public/night/`)

`viewer/tools/night.py` bakes it. The stars are the Yale Bright Star Catalog, 5th edition (D. Hoffleit and W. H. Warren Jr., 1991), as put into JSON by [Bretton Wade](https://github.com/brettonw/YaleBrightStarCatalog) (MIT). The outlines of the Milky Way are from [d3-celestial](https://github.com/ofrohn/d3-celestial), © 2015 Olaf Frohn (BSD 3-Clause); the star clouds and dust inside them are drawn.

## People (`viewer/public/people/`)

`viewer/tools/people.py` bakes the heads, hands and bare feet of the crowd from [MakeHuman](http://www.makehumancommunity.org): its base mesh (© 2020 Data Collection AB), the targets that give it every descent, age, sex and build, and the weights of its rig, all as they come with [MPFB](https://github.com/makehumancommunity/mpfb2), and four skins and two pairs of eyebrows from the MakeHuman system assets. MakeHuman's code is AGPL and MPFB's GPL, and none of it is here; what is used are their assets, which they have released as [CC0](https://creativecommons.org/publicdomain/zero/1.0/). No head is of anybody: each is a mixture of those shapes by chance. The hair is drawn by `people.py` and laid by `viewer/src/person-hair.ts`.

`viewer/tools/bodies.py` measures the bodies on the same base mesh and targets, and takes the creases of jeans, T-shirts and shirts from normal maps of the MakeHuman system assets (CC0, as each file says). The folds of everything else are cloth that `viewer/tools/folds.py` hung on that figure in [Blender](https://www.blender.org); nothing of Blender itself is here.

## Pictures

Ansel Adams, "The Tetons and the Snake River", 1942, in the README and in `docs/photocopy/examples/`: National Archives, Records of the National Park Service, [public domain](https://commons.wikimedia.org/wiki/File:Adams_The_Tetons_and_the_Snake_River.jpg).

## Famous sights (the site's data)

`npm run data` in `site/` fetches files that tell where a photo of one of 454 much photographed sights was taken. They were worked out from 21,565 photographs on Wikimedia Commons, each under its author's own open license. No photograph is in them: a fingerprint, up to 256 points and the place of the camera are kept of each, with its page, its author and its license, and the page names those a find rests on. The cameras are those of [MegaScenes](https://megascenes.github.io) (Tung et al. 2024), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), laid on the map by `locate/sights.py`. What we worked out is given under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

The two networks that look for them are [EigenPlaces](https://github.com/gmberton/EigenPlaces) (Berton et al. 2023), MIT, and [ALIKED](https://github.com/Shiaoming/ALIKED) (Zhao et al. 2023), BSD 3-Clause.

## Code and networks

[three.js](https://threejs.org), MIT, © 2010-2026 three.js authors. Its notice is written into every HTML export.

People in photos are found by [U²-Net](https://github.com/xuebinqin/U-2-Net) (Qin et al. 2020), Apache 2.0, in the ONNX form that [rembg](https://github.com/danielgatis/rembg) publishes. It is downloaded once and runs on your machine.

What a house in a street photo is made of, and whether it is old or new, is read by [SigLIP 2](https://huggingface.co/google/siglip2-base-patch16-384) (Tschannen et al. 2025, Google), Apache 2.0, in the ONNX form that [onnx-community](https://huggingface.co/onnx-community/siglip2-base-patch16-384-ONNX) publishes. It is downloaded when first needed.

How far off things in a photo are is read by [Depth Anything V2](https://github.com/DepthAnything/Depth-Anything-V2), the small model (Yang et al. 2024), Apache 2.0, in the ONNX form that [Depth-Anything-ONNX](https://github.com/fabio-sim/Depth-Anything-ONNX) publishes. It is downloaded once and runs on your machine; the place itself gives it its metres.

The website lines photos up with the same network, packed smaller by [onnx-community](https://huggingface.co/onnx-community/depth-anything-v2-small) and run in the visitor's browser by [ONNX Runtime](https://github.com/microsoft/onnxruntime) (MIT). Pictures iPhones take (HEIC) are read, in browsers that can't, by [libheif](https://github.com/strukturag/libheif) in the form of [libheif-js](https://github.com/catdad-experiments/libheif-js), both LGPL 3. It stands in a file of its own (`site/src/heic-reader.ts`) and can be replaced by another.

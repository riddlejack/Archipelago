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

How each kind of rock breaks, some metres of cliff and then a metre or two of it, comes from scans by [Poly Haven](https://polyhaven.com), all
[CC0](https://polyhaven.com/license): free for any use, credit not required and gladly given. `library/make/stone_scan.py` fetches them. Each has its own colour divided out. The finest size, crystals and
grains and lichen, and all of the conglomerate, is ours, grown from numbers by `library/make/stone.py`.

| scan | by | used for |
| --- | --- | --- |
| [Cliff Side](https://polyhaven.com/a/cliff_side) | James Ray Cock, Jenelle van Heerden and Dario Barresi | sandstone (block) |
| [Dark Rock 02](https://polyhaven.com/a/dark_rock_02) | Amal Kumar | basalt (block) |
| [Marble Cliff 01](https://polyhaven.com/a/marble_cliff_01) | Amal Kumar | basalt (wall) |
| [Marble Cliff 02](https://polyhaven.com/a/marble_cliff_02) | Amal Kumar | karst (wall), gneiss (wall) |
| [Marble Cliff 03](https://polyhaven.com/a/marble_cliff_03) | Amal Kumar | sandstone (wall), tuff (wall) |
| [Marble Cliff 04](https://polyhaven.com/a/marble_cliff_04) | Amal Kumar | slate (wall) |
| [Marble Cliff 05](https://polyhaven.com/a/marble_cliff_05) | Amal Kumar | granite (wall) |
| [Marble Cliff 06](https://polyhaven.com/a/marble_cliff_06) | Amal Kumar | limestone (wall), chalk (wall) |
| [Marble Rock 01](https://polyhaven.com/a/marble_rock_01) | Amal Kumar | limestone (block), karst (block) |
| [Marble Rock 02](https://polyhaven.com/a/marble_rock_02) | Amal Kumar | chalk (block) |
| [Marble Rock 03](https://polyhaven.com/a/marble_rock_03) | Amal Kumar | slate (block) |
| [Rock Face](https://polyhaven.com/a/rock_face) | Greg Zaal and Dario Barresi | tuff (block) |
| [Rock Face 03](https://polyhaven.com/a/rock_face_03) | Dario Barresi and Rico Cilliers | granite (block) |
| [Rock Face 04](https://polyhaven.com/a/rock_face_04) | Dimitrios Savva | gneiss (block) |

## Open data (`photocopy/sources/`)

| what | credit it as | terms |
| --- | --- | --- |
| Buildings, roads, water, land use, places | Overture Maps Foundation, © OpenStreetMap contributors and others | [ODbL or CDLA Permissive 2.0, by theme](https://docs.overturemaps.org/attribution/) |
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
| Colour of the ground, 10 m | Contains modified Copernicus Sentinel-2 data | [free, with the credit](https://registry.opendata.aws/sentinel-2-l2a-cogs/) |
| How the world builds, counted (`photocopy/almanac`: walls, roofs, floors, colours, road surfaces and widths) | Overture Maps Foundation, © OpenStreetMap contributors | [ODbL](https://opendatacommons.org/licenses/odbl/1-0/): the tables are a derived database and stay under it |
| Kinds of rock (`photocopy/almanac/rock.xz`) | USGS and Esri, Global Ecological Land Units 2015, after GLiM, Hartmann and Moosdorf 2012 | [Public domain](https://www.sciencebase.gov/catalog/item/63c9d475d34e06fef14f3b22) |
| Species met round a place (`photocopy/almanac/nature.xz`) | iNaturalist Open Dataset and its observers; counts only, no pictures | [Open Data on AWS](https://registry.opendata.aws/inaturalist-open-data) |
| People to the square kilometre | Meta and CIESIN, Columbia University, High Resolution Settlement Layer; source imagery © 2016 DigitalGlobe | [CC BY 4.0](https://registry.opendata.aws/dataforgood-fb-hrsl/) |
| Kind of land, 10 m | © ESA WorldCover project 2021, contains modified Copernicus Sentinel data | [CC BY 4.0](https://esa-worldcover.org/) |
| Which plants belong where | RESOLVE Ecoregions 2017, Dinerstein et al., packed small in `photocopy/sources/ecoregions.xz` | [CC BY 4.0](https://ecoregions.appspot.com/) |
| Where each plant is native | World Checklist of Vascular Plants, version 16, Govaerts R. (ed.), Royal Botanic Gardens, Kew, by way of [rWCVPdata](https://github.com/matildabrown/rWCVPdata); our species only, packed small in `photocopy/sources/natives.xz` | [CC BY 4.0](https://doi.org/10.34885/nswv-8994) |
| Aerial photographs, United States, 0.6 m | USDA NAIP aerial imagery via the USGS National Map | [public domain](https://www.usgs.gov/centers/eros/science/usgs-eros-archive-aerial-photography-national-agriculture-imagery-program-naip) |
| Weather at the hour of the photo | Weather by Open-Meteo.com, ECMWF reanalysis | [CC BY 4.0](https://open-meteo.com/) |
| What a month is usually like, where nobody has a record of the hour | Climate from the Global Surface Summary of the Day, NOAA National Centers for Environmental Information | [public domain](https://registry.opendata.aws/noaa-gsod/) |
| The same, when Open-Meteo has had its fill of questions | Weather: ERA5 hourly reanalysis, Copernicus Climate Change Service (Hersbach et al.), via Google Cloud public data | [Copernicus licence](https://cds.climate.copernicus.eu/datasets/reanalysis-era5-single-levels) |
| Where aurora could be seen | Kp index by GFZ Potsdam, doi:10.5880/Kp.0001 | [CC BY 4.0](https://kp.gfz.de/) |
| The globe's day and night | NASA Earth Observatory, Blue Marble and Black Marble | [free, with the credit](https://www.nasa.gov/nasa-brand-center/images-and-media/) |
| The globe's coasts, lakes and borders | Made with Natural Earth | [public domain](https://www.naturalearthdata.com/about/terms-of-use/) |

## The night sky (`viewer/public/night/`)

`viewer/tools/night.py` bakes it. The stars are the Yale Bright Star Catalog, 5th edition (D. Hoffleit and W. H. Warren Jr., 1991), as put into JSON by [Bretton Wade](https://github.com/brettonw/YaleBrightStarCatalog) (MIT). The outlines of the Milky Way are from [d3-celestial](https://github.com/ofrohn/d3-celestial), © 2015 Olaf Frohn (BSD 3-Clause); the star clouds and dust inside them are drawn.

## People (`viewer/public/people/`)

`viewer/tools/people.py` bakes the heads, hands and bare feet of the crowd from [MakeHuman](http://www.makehumancommunity.org): its base mesh (© 2020 Data Collection AB), the targets that give it every descent, age, sex and build, and the weights of its rig, all as they come with [MPFB](https://github.com/makehumancommunity/mpfb2), and four skins and two pairs of eyebrows from the MakeHuman system assets. MakeHuman's code is AGPL and MPFB's GPL, and none of it is here; what is used are their assets, which they have released as [CC0](https://creativecommons.org/publicdomain/zero/1.0/). No head is of anybody: each is a mixture of those shapes by chance. The hair is drawn by `people.py` and laid by `viewer/src/person-hair.ts`.

`viewer/tools/bodies.py` measures the bodies on the same base mesh and targets, and takes the creases of jeans, T-shirts and shirts from normal maps of the MakeHuman system assets (CC0, as each file says). The folds of everything else are cloth that `viewer/tools/folds.py` hung on that figure in [Blender](https://www.blender.org); nothing of Blender itself is here.

## Code and networks

[three.js](https://threejs.org), MIT, © 2010-2026 three.js authors. Its notice is written into every HTML export.

People in photos are found by [U²-Net](https://github.com/xuebinqin/U-2-Net) (Qin et al. 2020), Apache 2.0, in the ONNX form that [rembg](https://github.com/danielgatis/rembg) publishes. It is downloaded once and runs on your machine.

How far off things in a photo are is read by [Depth Anything V2](https://github.com/DepthAnything/Depth-Anything-V2), the small model (Yang et al. 2024), Apache 2.0, in the ONNX form that [Depth-Anything-ONNX](https://github.com/fabio-sim/Depth-Anything-ONNX) publishes. It is downloaded once and runs on your machine; the place itself gives it its metres.

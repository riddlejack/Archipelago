# How Photocopy fits together

One command turns a photo, or a bare latitude and longitude, into a folder any static host can serve.

    photo ─ photo.py ─┐
    place ────────────┴─ build.gather ─ build.build ─ bundle.write ─ worlds/<name>/ ─ viewer
                          open data      World object     files          three.js
                                             └────── solve.solve ── shots.embed ──┘

## The builder (`photocopy/`, Python)

| file | what it does |
| --- | --- |
| `__main__.py` | the commands: `make`, `add`, `album`, `plate`, `landmarks`, `folk`, `view`, `export` |
| `store.py` | keeps the built world (`build.pkl`) so more photos can be solved against it |
| `geo.py`, `raster.py` | the world's frame, the sun and moon; square rasters |
| `sources/` | one module per open data source, each with its credit line; `net.Unavailable` means "fall back" |
| `build.py` | `gather` downloads, `build` makes ground, water, classes, buildings and trees; every part leaves a `note` for the receipt |
| `shelf.py` | mountain roads where the survey has a point every 8 m or more: gives each driven road a climb it can have, joins those that cross, and cuts or banks the ground to it. Runs again after `cliffs.sharpen`, which would else draw a cliff across the road |
| `dossier.py` | the sheet of facts, written before anything is built: walls, roofs, floors, colours, roads by kind, rock, climate, people, plants and animals, each with how it is known, how sure it is and the runners-up. Builders ask `w.fact("house.wall")` and fall back on their own tables when it is None. `unsaid` gives streets nobody described the surface usual there. `photocopy dossier --at LAT,LON` prints it for any spot in some ten seconds |
| `almanac/` | what the facts are read from where the map is silent: every described building (47 million) and road (96 million) in Overture Maps, the world's map of rock kinds, and 285 million sightings on iNaturalist, counted by quarter degree. `likely` weighs what is told on the spot, then the quarter degree, 40 km, 120 km, the land and the world. Baked and checked by `viewer/tools/almanac/`: `check.py` hides each quarter degree and guesses it. Numbers below |
| `above.py` | the colour of the roofs from the satellite: roof, street and garden told apart in each half kilometre by how much of each pixel the map says they fill. Every building gets `props["roof_seen"]` |
| `touches.py` | corrections by whoever looked, plain files in `WORLD/touches/` laid over every build: a fact, a road, a house (`houses.py`), a tree |
| `review.py` | where a look pays most: the share of the picture each fact decides from where people stand, times how unsure it is, with openly licensed photos from round there to compare |
| `surface.py`, `trees.py` | the ground's materials, terrace walls, and the shadows cliffs threw on the satellite picture taken out of its colour; trees from the canopy |
| `kerbside.py` | street trees: the map's own, by their botanical names, heights and girths, and what each country plants (`STREETS`) |
| `buildings.py` | every building's mesh and the two tables the shader reads: a row of 16 numbers a wall, a record of 56 a building (the last twelve: the frame of a tall one, its loggias, how it has weathered, what covers its roof). `roofs.py` cuts laser points into clean planes, `facades.py` holds the families of facade and which streets of the world wear them |
| `houses.py` | what somebody who has looked says of a house, in plain words (`WORDS`), before photo, map and region; and the sheet that lays a photo's fronts flat to be looked at |
| `once.py` | old houses in the row's own height on the lot of a tower that an old photo shows was not there yet |
| `facing.py` | which material of the library each wall, roof and column is laid in, by country, age, kind and colour; adds 16 numbers to each building's record (MATERIALS.md) |
| `vernacular.py` | which kinds of house stand where, finer than countries: 75 regions, the houses they are known by, how wide a house in a row is. `Counted` leans every mix toward what the almanac counted there (walls, thatch, floors); nothing counted is written here. To make a region look right, edit this table |
| `carpentry.py` | what a region adds to a plain house, as geometry: posts and decks over the water, corner boards, half-timbering, jetties, porches, front stairs, thatch and ridges |
| `rooftops.py` | what stands on roofs, by place and age: covers, stair heads, plant rooms, tanks, condensers, aerials, washing. Twelve numbers a thing, drawn by the viewer |
| `infill.py` | houses where the satellite map of buildings (`sources/heights.py`) sees roofs and no map has drawn any, packed in the lie of the walls round about |
| `paving.py` | streets as each country lays them (`HABITS`): kerbs and pavements, lanes paved from wall to wall, and the paint, all as lines that `viewer/src/paving.ts` makes solid |
| `quays.py` | the wall a crowded town meets the sea with, the level ground behind it and the deep water in front |
| `embank.py` | walls that hold a town's ground up: a river's quays, a street above a street. Found as steps in the survey, or along the water of a dense town, with the ground carried level up to them |
| `bridges.py` | every bridge on the map: which pieces are one, its deck as the laser saw it or as its ends and what it clears demand, its kind; well-known ones by name (`FAMOUS`) |
| `spans.py` | the deck of a bridge, and what carries one of any of fifteen kinds (`MAKE`), from a boardwalk to a cable-stayed bridge |
| `greats.py` | long suspension bridges part by part (towers of six styles, trusses, cables, stays, piers) and Tower Bridge; `layout` says what runs where on a deck that is known |
| `kit.py` | what bridges are put together from: solid parts, each corner knowing its material, and members (bars, laced girders, ropes, railings) kept as two ends and a size |
| `corners.py` | where a photo among houses was taken: the photo set upright by its plumb lines, then house corners, roof lines, the run of the walls and far-and-near held against the map from every spot round the given one. `solve.py` asks it when no far skyline settles things |
| `seaside.py` | where a photo over the sea was taken: the level horizon gives the tilt, and the outline of the land against the water, held against the survey from every spot round the given one, gives the rest. `solve.py` asks it first wherever such an outline shows |
| `solid.py` | the built houses as a camera sees them: how far off the nearest triangle under each pixel is. `unfold.py` sets the depth network's reading right by it, and lays the photo on the walls themselves |
| `fronts.py` | what a photo says about the buildings it shows: each front laid flat, its wall and trim colours, how its windows are spaced, and (for a guessed height, or with `--old`) that it was lower or was not there; and how wide and tall a church's tower and spire are (`towers`). The table is `w.data["fronts"]`, by photo and building |
| `landmarks.py` | knows a landmark from its tags, name and region and hands it to `churches.py`, `classical.py` or `towers.py`, built from `masses.py` and `ornament.py`; figures and leafy capitals are `library/carved.npz` (made by `library/make/carved.py`) |
| `flora.py` | which real species belong here: the ecoregion (`sources/ecoregions.py`), the height, the month and the ground's classes in, a handful of named plants, grasses and trees out. `flora_where.py` sorts the world's ecoregions into floras, `flora_plants.py` is the catalogue of brush and flowers, `flora_trees.py` the trees; what each column means is at the top of each. Every choice is checked against Kew's World Checklist of Vascular Plants (`sources/natives.py`, baked by `viewer/tools/natives.py`: run that again after adding a species): a species that Kew does not have in the state or country gives way to a native cousin or is left out |
| `plants.py` | dresses that choice for the viewer: swards, brush, flowers, the water's edge; and how well a river feeds each metre (`feed`), with the colours of bars and forest floors. `tended` takes the blue of the air off green grass and gives lawns a lawn's green; `ground` says where bushes stand, by laser, or by the canopy map where no laser flew; `fallen` says where autumn's leaves lie |
| `floor.py` | what lies on the ground at a hand's breadth: for each kind of ground two scanned squares out of `library/ground` and `library/loose`, the share of the second, and how much of the scan's own colour to keep. Chosen by the trees that grow there, the month, the climate and the colour the soil was seen to have |
| `tufts.py` | which four of the library's ten tufts a world's grasses are drawn with |
| `coast.py` | where the land stops: dry sand the satellite saw, stacks the map left out, mapped sand laid at the slope waves leave it |
| `strand.py` | the sea's edge as one photo has it: a beach is another one after every storm, so where the photo's sand ends moves the waterline (`shore`), rocks that stand in the surf are measured off their outlines (`_rocks`), and stacks are held to theirs (`same`). A photo of the shore builds the world once more with this |
| `close.py` | the 256 m square round the photographer in quarter metres, kept as what a dense laser says more than the near ring |
| `sources/national.py` | finer surveys straight from a country (Italy 1 m, Victoria 2.5 m with the sea bed), and GeoTIFFs of your own (`--ground`) |
| `cliffs.py` | rock faces: given back their edge where the survey is coarse, found, then meshed in all three directions with beds, joints and overhangs; a river's cut in its own plain is told apart and stays earth |
| `strata.py` | the rock of a place as photographs show it. A wall that a photo shows is flattened, a row to every height over the sea (`flatten`), or read from a file of a wall matched across many photos (`read`, `--wall`: the arrays are listed at its top). Beds lie level for miles, so it is laid on along every other cliff sideways only (`relay`), and where a wall was seen it is itself (`_stand`). One photo gives pattern and never colour: that stays the satellite's. The viewer reads the picture along eight directions (`cliffs.ts`) |
| `panels.py` | each wall that was photographed keeps its own picture, taken off the wall square on, and wears it where it stands; the rest of the cliffs wear the common stone |
| `verge.py` | what grows on a photographed wall: bushes along the brink, in its hollows and at its foot, found by their green against the wall's own colour at that height, as tall as the photo has them |
| `crag.py`, `cracks.py`, `stereo.py`, `together.py` | `photocopy cliff PLACE --photos FOLDER`: photos of one cliff by many people, matched crack by crack, give every camera and then the rock itself; the survey says where it stands |
| `scan.py` | `photocopy cliff PLACE --scan FILE.las`: a laser scan laid on the survey, also when the file does not say where the scanner stood, and the sun of that hour worked out and taken off its colours |
| `rockface.py` | a cliff laid flat, which both of these fill: how far the rock stands out in every cell, and its colour as all photos agree on it. Also what keeps it from looking like clay: a stack's line that follows its rock (`settle`), photos compared to bring out what the survey missed (`hone`), noise averaged where points disagree and ledges kept (`calm`), detail only from photos that agree (`steady`), and the smallest relief read from its light (`from_light`). `grain_m` in the file says how fine each cell really is; finer than that is for the library |
| `upright.py` | where a wall really stands. A survey from the air draws a slope from brink to foot; walls measured from the side say how far off it is at each height, for themselves and for their neighbours (`shift`). Stacks seen from the side replace the survey's cones (`rounds`) |
| `bigwall.py` | whole mountainsides scanned from the ground (`--wall` with cells of 15 cm and up, El Capitan): the land is cut away behind them, two scans meet where the first one ends, gaps and the foot carry on as the rock round them does, and `pack` writes them as a sheet of heights and colours |
| `drywall.py` | terrace walls stood up from a fine survey's own steps, in dry stone |
| `column.py` | layered land's pile of beds, read off the survey: every slope laid back to the height it formed at (dip and warp are solved for), how hard each 2 m of the pile stands and its colour as cliff and as slope, the satellite's blur undone; then painted back on, sharp, on every wall |
| `relief.py` | light and colour finer than the mesh out to 16 km; whether the rock lies in beds; where the finer sheet lies, so that it takes in the great walls in view. Where the survey knows ridges that the rings are a pixel or more off, those sheets are drawn as ground of their own, between the rings (`settle`): 2 m to 2 km and 8 m to 8 km about the view |
| `life.py` | which animals live here: by what people have written down round the spot at that time of year (`sources/gbif.py`), else by region, height, climate, month and hour. How many and where is made up, and the receipt says so |
| `water.py` | rivers, lakes and the sea: level, flow, depth, colour from the satellite, and what water does to its banks. Stones that lie dry between a river's mapped banks are found by their infrared (`_bars`), and never dam it (`_thread`); a steep river is shallow, with a scour pool under its falls and little water over a brink (`_lip`). The river's map says how much of its bed shows in its waves |
| `falls.py` | waterfalls: where a mapped stream comes down sheer, how broad it is, and the path of the water over the measured rock with its seconds since the brink. `plunge` stands a named fall up again where the survey is too coarse to |
| `bundle.py` | writes the world folder |
| `camera.py`, `sight.py`, `solve.py` | the camera, what it should see, and lining the two up |
| `library.py` | the finished trees and shrubs in `photocopy/library/` (made by `library/make`, see `library/README.md`): which entry each real species is planted as, and `cast`, which gives every tree of a world its species. A world carries only the entries it wears, twelve at the most; column 11 of `w.data["trees"]` is the number of the entry, -1 for none, and a record's kind is that plus 64. A species with no entry and no kin is grown from its outline by `tree-grow.ts` |
| `parts.py`, `match.py` | what each part of a photo shows (water, sand, rock, tree, house, road, person …) by a small segmentation network, fetched once and run here; and the map under the spot held against that all round the compass, for a direction, and from spots near by (`ashore`), for where on a bank the water shows as it does in the photo |
| `unfold.py` | how far off everything in the photo is, scaled to the survey, so that what no map knows can stand up. Also which guessed trees the photo sees past, and how the things in it are cut out: `cut_out` lets the photo's own pixels say where a post ends, since the network's grid is twice as coarse |
| `sticks.py` | posts, poles, rails and braces that a photo shows, as real round logs: `find` takes a mask of what stands apart into straight things of an even width, `wood` lays the photo along each one straight and takes the light off it, `stand` puts them up in the world, down to the ground where the frame or a bush hides the foot |
| `people.py` | who is in the photo, whole, and how far off they stand: together, or in up to four lots by the ground at their shoes and what the depth network says (`apart`) |
| `roads.py` | puts the map's open roads where the picture from the air shows them, a few metres over, before anything is built on them |
| `tread.py` | the ground near the camera as the photo lays it: tracks, bare earth, sand and the grass's edge burnt into the near ring, in their own hue |
| `calm.py` | how still a lake lay, by holding the photo against its own mirror image in the water |
| `folk.py` | who would be about: `describe` writes the object in `viewer/src/folk.ts`. People and dress by country and region, clocks from the sun, the weekday, the prayers and the feasts, how busy it is. `folk_tables.py` is what it looks up; a rate in it is what is worn or done now |
| `folk_spots.py` | where they do what they do, off the map and out of the built ground: every point is on open ground that a street or path leads to. `folk_show.py` prints a place's people and draws them on a plan: `python -m photocopy folk --at LAT,LON --when … --map plan.png` |
| `gatherings.py` | what fills a whole square at some hour of the day: a few that are certain (the Pope's audience, New Year's Eve in Times Square), and any that somebody has looked up and written into `WORLD/touches/` |
| `sources/weather.py`, `sources/air.py` | the hour's weather, with how high its cloud began and how high the warm air was stirred (ERA5, Open-Meteo); and its haze: how much hung near the ground and in all, of what colour, how much of it dust (NOAA's GEFS-Aerosols, kept since autumn 2020; for older days what is usual). `weather.fair` picks a real fair day for a place with no photo and no hour |
| `sources/climate.py` | what a month is like anywhere, from weather stations boiled down to `climate.npz`, and on how many days it rains, from rain gauges and a model where none is near (`viewer/tools/almanac/rain.py`); used when the hour's own weather is not known |
| `dress.py` | what colour the photo saw each kind of ground, leaf and rock in, with the photo's edit worked out from the satellite's measured colours of all that is in view and taken off (`edit`, `left`); one rock colour for every cliff |
| `witness.py` | the same question put to up to 24 openly licensed photos others took near by, none of them lined up: what they agree on is believed as far as they agree (`agree`). `--no-others` leaves it out |
| `sources/commons.py` | openly licensed photos near a place, for `nearby`: tried one by one, kept only if they line up |
| `views.py` | the best places round about to stand, by what can be seen from each; before a waterfall, back far enough to take it in; on a great bridge, looking along it |
| `skies.py` | the photo's sky: which of it is cloud, how bright, what sort, and how hazy the air was. By day cloud is told by its white, at dusk by its darkness; by night only the aurora is read. The depth network's outline of the sky (`unfold.heavens`) is what makes dark photos readable. Where hardly any sky shows, `guess()` tells sun from overcast by the light on things (shade beside sun is darker and bluer), and the weather record settles only what that leaves open. Of a sky with fair-weather heaps only the solid clouds are kept (`_tidy`): specks, and the shine of a windscreen, are not |
| `weave.py` | mends the sky behind trees, posts and lamps out of pieces of the same sky |
| `shots.py` | a clean copy of the photo (no EXIF) and its pose |
| `atlas.py`, `plate.py`, `export.py` | many worlds on one globe; the named drawing to pin a photo against; everything `export --to` can make, with the place rounded and the photo's past removed |
| `take.py`, `viewer/src/take.ts` | takes the finished look out of the viewer: opens the world in a browser nobody sees (`?hold&take`), and has it paint every surface, with all its shaders, onto flat sheets (colour, normal, roughness, metal, glow), the plants' sheet of sprays, the sky as light and the foam. A new thing in the viewer is carried by itself if it is an ordinary mesh; look at `Way` in take.ts for what is not |
| `gltf.py`, `grove.py` | lay those sheets on plain meshes in one GLB: ground, walls, rock, water, plants; `grove.py` the trees: every leaf low down on those in reach, then twigs as pictures from three sides in photographed bark, fewer and larger ones with distance, and crossed pictures of whole trees beyond. Without a browser `gltf.py` makes a plainer place by itself |
| `open_in_blender.py` | goes beside every GLB: cameras, light, the viewer's own film in the compositor, waves, light through leaves, a flight to render |
| `engines/` | `lay_out` writes a project: the GLB, its sky, `place.json` with the numbers, and the files of `engines/godot`, `unity` or `unreal` as they lie there. `plain.py` turns colours at corners into pictures for programs that ignore them, `usd.py` writes USD |

**World frame.** Metres. x east, y up, z south. The origin is the photo's spot (or the place asked for) with y = 0 at the
ground there. Bearings and distances from the origin are exact; heights already include the Earth's curve.

**Rings.** Ground is stored as nested squares: about 1 m, 8 m, 32 m and 256 m a sample. `World.height(x, z)` reads the
finest one that holds a point; `what="top"` includes trees and buildings.

**The receipt.** `World.note(part, how, source, detail)`. `how` is `surveyed` (measured there), `mapped` (somebody drew
it), `inferred` (worked out) or `invented` (made up to fill in). Anything made up must say so.

## The viewer (`viewer/`, TypeScript, three.js)

`WebGPURenderer` with TSL shaders; WebGL 2 is the fallback, so every shader must run on both. `src/nodes.ts` re-exports
three's shader nodes without types: add names there when you need them.

| file | what it does |
| --- | --- |
| `app.ts` | opens a world, owns the renderer and the frame |
| `load.ts` | the bundle's types and file reading |
| `sky.ts`, `atmosphere.ts` | sun, sky, air, exposure. Light is in scene units with the sun above the air at 20. The air between here and things comes from the same sums as the sky, so far land fades into it without a seam. A white card that faces the sun comes out just under white and rock of a quarter grey in the middle; the balance of colours follows the light as a camera's does (`balance`), and `App.meter` opens the eye part of the way in a shaded street. The sky is printed for itself (`printed`): deep blue lifted, the glare round the sun held back, as an eye and any phone do it. How hazy a photo looks may move the haze only so far from that day's record |
| `clouds.ts` | clouds marched into a picture of the whole sky; the photo's own hang where its camera saw them, and made-up ones of the same sort stand past its edges and where little of the sky was seen. The floor they stand on is the recorded one (`record`); middle cloud that starts where the day's warm air ends is heaps on a high floor, as over any desert, and a middle layer that shuts the whole sky is a grey sheet in folds |
| `afterglow.ts` | whether a low sun's light gets in under the cloud: followed back through the cloud the weather record had toward the sun (`toward_sun` in world.json), and at the photo's own hour overruled by how red its clouds are (`sky.blush`) |
| `shade.ts` | what far mountains and clouds keep the sun from. All standard materials have it already; for light worked out by hand, multiply the sun by `sky.shade.at(positionWorld)` |
| `leaf-light.ts` | how light falls on anything thin: the sun and the sky come through leaves as well as off them, so shade and backlight stay green. Trees, bushes, undergrowth and grass all use it |
| `night.ts` | stars, Milky Way, aurora (`tools/night.py` bakes the first two) |
| `tone.ts` | light into colour, keeping its hue. The world takes no colour from a photo. It takes the hour, the cloud, the haze and within limits the shutter, and at the photo's own hour its sky (`photo-*-heaven.webp`, posts and land painted out) is laid over ours with its edit off |
| `palette.ts`, `swatches.ts` | taking the edit off a photo: what lies between it and the world drawn from the same spot in the same light. First the steps from dark to bright, then the least lean and stretch of colour that makes the two spreads alike, then, if the photo is locked, each band of hues on its own. It is kept as a small table (`swatches.ts`), which `photo.ts` reads wherever the photo lies on the place from beside its spot, or on it with `truth` (C) |
| `glare.ts` | the sun in the lens |
| `terrain.ts` | ground rings, the finer square laid into the first of them, and their material |
| `cliffs.ts` | the rock faces and their material: broken alike at every size, beds from a strip a few centimetres fine |
| `bigwall.ts` | scanned walls, in tiles of five sizes of mesh by distance, with the scan's finest shapes as light and shade and the library's stone finer than that |
| `relief.ts` | which way the ground faces, from pictures finer than the rings |
| `afar.ts` | rock and scrub too far off for a mesh of their own, worked out for every pixel: the pile of beds by height (`column.py`), the library's stone drawn as large as fills a few hundred pixels, and bushes as balls that the line of sight and the sun's meet; seen from low down they hide the soil between them, as sagebrush does |
| `floor.ts` | the ground within a few paces: two scanned squares in patches, never laid the same way side by side, with depth and shadow between the leaves once a pixel is finer than they are. All its numbers are in one array of uniforms, because WebGL allows a shader fourteen |
| `facade.ts` | buildings: one mesh, one shader that draws windows set back in their walls, rooms behind them, doors, garages and shopfronts from the wall and building tables |
| `trimmings.ts` | what hangs on near facades, one instanced mesh a part: `openings.ts` finds the windows the shader draws, `trimmings-lay.ts` chooses and places, `trimmings-shapes.ts` has the shapes and cut-out patterns, `signs.ts` letters the shops' names |
| `trees.ts` | grown trees near, pictures of them far (which hold depth, so that they shade themselves), and past a kilometre or so pictures of whole groves. On the nearest trees only the 170 stoutest limbs are round, and past the nearest 400 twigs in reach the single leaves are flat, lit as if folded (`?finetrees=all`: all round, all folded); each record says how far it stands from the next (`c[3]`: metres, plus 128 where snow lies under it) |
| `tree-bank.ts` | library trees: unpacks them into the same texture `tree-grow.ts` writes, so a tree costs the same whichever it came from; lays the world's twigs, each seen from thirteen sides, out on one sheet and its barks on another; and keeps where each leaf of a twig is, for the twigs within some metres of the eye, which `trees.ts` draws leaf by leaf (`pick`) |
| `rooftops.ts` | the things on roofs, one instanced mesh a kind; plainer shapes farther off, nothing where a street below cannot see it |
| `plants.ts` | brush, flowers and reeds near the eye. `plant-grow.ts` grows them (`plant-bush.ts` shrubs, `plant-great.ts` bananas and their like), with twigs and flowers out of the library where it has them (`brush` on a bush of the world; `shelve` in `plant-sheet.ts` lays them on the sheet), `plant-sward.ts` is what follows the eye in tiles: `plant-tuft.ts` the grass, tufts photographed blade by blade whose every blade is green or withered by itself, `plant-leaves.ts` fallen leaves, and stones; `plant-brink.ts` the mat of roots and grass that hangs over a cut bank, found in the shape of the ground; `plant-ground.ts` what the ground says (`freshWater` is the one place that knows where water is) |
| `rocks.ts` | loose rock: rolls it down from the steep ground to find scree, and scatters field and shore boulders by climate. Ten broken shapes, four cuts by size on the screen, a fixed cap for each cut |
| `life.ts` | animals: finds each a place, sixteen numbers apiece. `life-shape.ts` grows the beasts and `life-bird.ts` the birds, `life-skin.ts` moves and colours them in the shader. `life.held` stops their clock |
| `water.ts`, `water-waves.ts`, `water-ice.ts` | water: one copy of the frame, seen through it; swell and surf on the sea; ice where the satellite saw it frozen. What it mirrors comes from `mirror.ts`, and on water at another level from a march along the frame. Rough water sends three rays, high and low, so a tower's image is a long shaken column |
| `slim.ts` | pictures with all their smaller copies, packed on the card itself to a quarter of the room (BC7, by a compute shader) as they arrive; on a phone the largest copy is let go instead. Any `RGBAFormat`, `UnsignedByteType` texture with mipmaps goes through it by itself. `?slim=off`, `half`, `pack` |
| `screen-copy.ts` | the one copy of the frame, colour and depth together, however many lines of a shader read it. Water is cut into parts, and with none in view (or all behind the hills, `Water.behind`) there is no copy. `?copies=all` for one copy each |
| `mirror.ts` | the world as the eye's image below the water sees it, drawn small and only when the eye has moved on, and followed by its depth. `camera.userData.also` tells trees to draw what only the mirror sees. The ground has coarser patches of its own for it (`terrain.ts`, `glass`), without the bed, and grass, single leaves and thin limbs are left out: a fifth of the triangles, the same water. It is not drawn where water fills less than 0.4% of the picture (`water.ts` `inView`). `?mirror=full`: all of the world, whenever there is water, as it was |
| `current.ts` | the waves a river's bed raises, which stand while the water runs through them, with foam carried in patches; baked by `viewer/tools/current.py` |
| `falls.ts`, `falls-weave.ts` | falling water and its spray, moved by the seconds `falls.py` wrote at every point. The weave is how water breaks up as it falls, by age, baked by `viewer/tools/weave.py`; the spray at the foot is a cloud marched through |
| `squares.ts` | several square maps in one texture. A material may hold sixteen under WebGPU, and WebGL never complains: `node tools/limits.mjs --world DIR --gpu` fails when one holds more |
| `people.ts` | the crowd: one row of numbers a person, four levels (the second only where a throng stands close), one draw each. `person-gait.ts` bakes the walks and stances into a texture, `person-body.ts` the shapes, those the place needs first and the rest as they are asked for. `person-dress.ts` makes somebody of a seed, the place's `kin` and its air, and lists the row's numbers. `person-figure.ts` is the body under the clothes, real ones measured by `tools/bodies.py` into `public/people/bodies.bin`, with pictures of how cloth of each kind folds (`tools/folds.py` hangs it in Blender). `person-form.ts` holds what shapes are worked out with, `person-cloth.ts` cuts tops, bottoms and drapes by name round that figure, `person-veil.ts` lays scarves and veils over the head, `person-gear.ts` has hats, shoes and bags. Each point of a hat or scarf knows the point of the head under it and moves with it, so it fits whoever wears it. `person-hair.ts` caps of hair and, near by, 380 locks on them, combed over the plain head. Heads, hands and bare feet come from `public/people/people.bin` (`tools/people.py` bakes it from MakeHuman's shapes): `person-kit.ts` unpacks it and says which shapes somebody's head has, `person-face.ts` puts heads together in the shader and paints faces, hands and hair; the pictures hold half a face, and brows and beards as the rank of each hair, so that the shader says how many show. `person-look.ts` drapes and paints it all, `person-weave.ts` the cloth |
| `paving.ts` | kerbs, pavements and road paint near by; its `lift` says how far a pavement stands over the ground, for whatever stands on it |
| `bridges.ts` | draws those: cut stone (each block faced from a scan in `library/masonry`; `spans.QUARRY` says which country builds of what), riveted plate, lacing and planks up close; ropes blended by the share of a pixel they cover, so that thin lines never break. What throws their shadows is drawn apart: whole beams and lacing with its real holes, cut into squares of 80 m for the sun's near maps. Railings throw theirs too, thin bars as an even veil; a rope's pales with its height, the sun being half a degree wide. Round members that fill some pixels leave their depth after the sky, so that haze does not show through them |
| `decks.ts` | how high the deck of a bridge is at a spot, for the cars, people and lamps on it |
| `street.ts` | life on the street, a function of time alone: `roads.ts` and `walks.ts` make graphs of the streets and pavements, `traffic.ts` and `walkers.ts` step cars and people along them, people round the front steps `stoops.ts` tells of, round whoever strolls about in company, and never across what a photo looks at; `scooters.ts` is what is parked on two wheels |
| `throng.ts` | a crowd of tens of thousands (`gatherings.py`): each has a place worked out once, kept in squares of 9 m; the nearest few hundred are drawn like everybody else, the rest in ever plainer shapes. `person-past.ts` is what was worn in every year since 1900 |
| `doings.ts` | everybody who is doing something in particular, from the `folk` the builder writes (`folk.ts`), each party a function of time alone: `doings-lay.ts` those who stay put, `doings-lines.ts` those who go along a path, over water or down a hill, `doings-games.ts` games, played out once and shown again. `doings-site.ts` says where there is room, `doings-cast.ts` who is in a party, `doings-props.ts` and `doings-gear.ts` make and draw their things. `person-acts.ts` is what bodies do, solved by `person-rig.ts` |
| `furniture.ts` | lamps, signals, signs, wires and the rest, by country; shapes in `props.ts`, drawing in `instances.ts`, the lamps' light on everything else in `lamplight.ts` |
| `finish.ts` | ambient occlusion, bounced light, contact shadow, local exposure |
| `temporal.ts` | the picture built up over frames: each frame draws the world with the camera a part of a pixel aside, at as little as half the window's size, and adds it to what earlier frames saw. That smooths every edge and is where the governor in `app.ts` saves. `App.steady()` draws until a still has settled: use it before taking one. `?temporal=off` draws each frame by itself. The photo on its own spot is laid on afterwards at full sharpness (`PhotoLayer.print`); from beside it, it is built up with the world. Something that goes by fast marks its material (`markMoving`) |
| `horizon.ts` | what the land hides: a fan of looks from the eye outward over the ground. Ground patches, cliff tiles and squares of trees that lie wholly behind it are not drawn. It hides too little rather than too much. `?horizon=off` draws everything |
| `aside.ts`, `aside-jobs.ts`, `aside-worker.ts` | what takes long to work out before a world can be seen, done on the computer's other cores: ground, cliffs, trees, plants, stones, noise, cars, how people stand. A job is a plain function in one of the `*-sums.ts` files (or `cars-paint.ts`, `plant-sheet.ts`, `person-gait.ts`), named in `aside-jobs.ts` and asked for by `aside(name, ask)`; it must not import three.js except through `three-math.ts` and `three-sums.ts`. A texture that is filled later says so with `later(promise)`, and the first picture waits for `settled()`; whatever is drawn before that must wait for its own textures. `?aside=off` does it all on the page's own thread |
| `casters.ts` | what the shadow maps and the photo's depth read of a material: its shape and its holes, never its paint. `onlyDepth(target)` marks a target whose colour nobody looks at, so that it is not carried to memory and back. **A new material without holes must be passed through `solid()`**, one whose colour drops pixels gives its mask along; otherwise its whole paint is read for every shadow pixel. `?casters=full` leaves the materials as three.js has them |
| `side-by-side.ts` | shaders made several at once: before the first picture (`App.whole`), and on the move, where something new comes in a few frames later and the page does not stop for it. `?shaders=wait` makes each where it is first needed |
| `sun-maps.ts` | the sun's four shadow maps and which stretch of the view each holds: on foot to 26, 75, 220 and 700 m, at 2.5, 7, 21 and 70 cm a pixel, further out from higher up. Whoever draws many things at once asks `touches` which of the two close maps a thing can throw a shadow into (trees, ground) and leaves the rest out. Small things that throw none beyond 75 m go on the layer `NEARBY` |
| `hollow.ts` | how much of the sky a spot sees. The place is drawn, depths only, as seen from fifteen directions of the sky and from the sun, at two reaches (36 m and 230 m) into one texture; one of these a frame while somebody looks about, all at once for a still. `finish.ts` asks them at every pixel, takes away the sky's light that is shut out and gives back some that the walls throw. Without it nothing gets dark under a grey sky: arches, eaves and the insides of trees. Not by night. `?hollow=off` |
| `kept-shadow.ts` | draws them into one texture, a layer each: a chip that draws in tiles (Apple's, every phone's) fetches and puts back the whole of what a pass is drawn on, whatever part of it, and four maps side by side cost it 1.8 GB a frame. The two close by are drawn in every frame. The two far ones are kept from one frame to the next: what stands still is drawn into them only when the view leaves them, the sun moves, the eye has gone a fortieth of their reach or has turned (the nearer one also when trees are chosen anew), and cars, people and beasts on the move are drawn over them. Those are on their own layer (`MOVERS`), and `behind` in `app.ts` says when any are so far off. `?farshadow=every`: three's own two maps, all drawn in every frame |
| `pick.ts` | one texture read where a blend would take many: each pixel throws dice every frame for its side, size and kind, and temporal.ts averages. Use it for any new blend of surfaces |
| `shutter.ts` | long exposures: the mean of every frame drawn while it is open, with the brightest moment of passing lamps kept as a line. `App.expose` steps the clock through the seconds |
| `photo.ts` | the photo laid over the world, exact from its own camera and stuck to surfaces from anywhere else; `strike` marches rays through its unfolded depth |
| `sticks.ts` | those logs, with their grain and their sawn ends |
| `still.ts` | pictures to keep: each view drawn many times over, every time part of a pixel aside, and the mean of them (`App.still`; the button in the page uses it too). `photocopy/still.py` opens the page out of sight and saves what it hands back |
| `show.ts`, `controls.ts`, `ui.ts`, `marks.ts` | the opening, flying and walking, the buttons, prints and names in the air |
| `globe.ts`, `atlas.ts` | the page of many worlds |

What decides a surface at each size, and how a scan, a photo and the library share it, is in [MATERIALS.md](MATERIALS.md).

Rules that keep it working: ground and wall colours are linear reflectance; brightness follows `sky.exposure`; anything
lamp-like follows `sky.darkness`; positions are world metres; nothing may depend on one place.

## Checking your work without a graphics card

    python -m photocopy make --at 43.79999,-110.56055 --bearing 267.5 --when 2025-08-08T16:08 --out worlds/bend
    cd viewer && npm ci && npx vite --port 5199 &
    node tools/shoot.mjs --world ../worlds/bend --out /tmp/a.jpg --step "a.pose({position:[0,1.7,0],yaw:269,pitch:-3,roll:0,vfov:50})"

Software rendering takes a few seconds a frame. Its frame rate says nothing; draw calls and triangles do.

## What the almanac knows, and how well

Every quarter degree of the world with enough described things was hidden in turn and guessed from its surroundings
(`python viewer/tools/almanac/check.py SCRATCH`). "Alike" is how much of the guessed mix and the counted one is the same.

| | right, one guess for the world | right, one for each land | right, the almanac | alike |
|---|---|---|---|---|
| walls of houses | 31% | 56% | 65% | 70% |
| walls of flats | 37% | 60% | 63% | 69% |
| roofing of houses | 62% | 74% | 78% | 77% |
| roof shape of houses | 68% | 69% | 70% | 81% |
| floors of houses | 61% | 66% | 69% | 85% |
| wall colour of houses | 38% | 42% | 43% | 62% |
| surface of residential streets | 54% | 71% | 75% | 82% |
| width of residential streets | 38% | 42% | 44% | 68% |

What it does not know: things are described by people who find them worth describing. Turf roofs are written down eleven times more
often than their share, glass walls fourteen; that is measured (`LOUD`) and taken off, and so is the habit of noting only the odd
unpaved street (`unsaid`). The rock map knows sediment from granite, and not one cliff from the next; the finer map it would ask
(Macrostrat) was out of reach when this was written, so that path is untested. Colour from above tells a red roof from a grey one but not
iron from slate.

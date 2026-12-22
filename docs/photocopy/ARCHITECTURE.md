# How Photocopy fits together

One command turns a photo, or a bare latitude and longitude, into a folder any static host can serve.

    photo ─ photo.py ─┐
    place ────────────┴─ build.gather ─ build.build ─ bundle.write ─ worlds/<name>/ ─ viewer
                          open data      World object     files          three.js
                                             └────── solve.solve ── shots.embed ──┘

## The builder (`photocopy/`, Python)

| file | what it does |
| --- | --- |
| `__main__.py` | the commands: `make`, `add`, `album`, `plate`, `landmarks`, `view`, `export` |
| `store.py` | keeps the built world (`build.pkl`) so more photos can be solved against it |
| `geo.py`, `raster.py` | the world's frame, the sun and moon; square rasters |
| `sources/` | one module per open data source, each with its credit line; `net.Unavailable` means "fall back" |
| `build.py` | `gather` downloads, `build` makes ground, water, classes, buildings and trees; every part leaves a `note` for the receipt |
| `surface.py`, `buildings.py`, `roofs.py`, `trees.py` | materials, building meshes, roofs fitted to laser points, trees from the canopy |
| `plants.py` | what could grow here, by climate, month and the ground's class: swards, brush, flowers, the water's edge |
| `life.py` | which animals live here, by region, height, climate, month and hour. Nobody saw them: the receipt says `invented` |
| `water.py` | rivers, lakes and the sea: level, flow, depth, colour from the satellite, and what water does to its banks |
| `bundle.py` | writes the world folder |
| `camera.py`, `sight.py`, `solve.py` | the camera, what it should see, and lining the two up |
| `unfold.py` | how far off everything in the photo is, scaled to the survey, so that what no map knows can stand up. Also which guessed trees the photo sees past |
| `people.py` | who is in the photo, whole, and how far off they stand |
| `dress.py` | what colour the photo saw each kind of ground and leaf in; the world is repainted to match |
| `views.py` | the best places round about to stand, by what can be seen from each |
| `skies.py` | the photo's sky: which of it is cloud, how bright, what sort, and how hazy the air was. By day cloud is told by its white, at dusk by its darkness; by night only the aurora is read. The depth network's outline of the sky (`unfold.heavens`) is what makes dark photos readable |
| `shots.py` | a clean copy of the photo (no EXIF) and its pose |
| `atlas.py`, `plate.py`, `export.py` | many worlds on one globe; the named drawing to pin a photo against; one HTML file, a site or a GLB to give away |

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
| `sky.ts`, `atmosphere.ts` | sun, sky, air, exposure. Light is in scene units with the sun above the air at 20. The air between here and things comes from the same sums as the sky, so far land fades into it without a seam |
| `clouds.ts` | clouds marched into a picture of the whole sky; the photo's own hang where its camera saw them |
| `shade.ts` | what far mountains and clouds keep the sun from. All standard materials have it already; for light worked out by hand, multiply the sun by `sky.shade.at(positionWorld)` |
| `night.ts` | stars, Milky Way, aurora (`tools/night.py` bakes the first two) |
| `tone.ts` | light into colour, keeping its hue. In `photo.ts`, `fit()` learns the photo's colours for sky and far land point for point, and at the photo's own hour its own sky (`photo-*-heaven.webp`, posts and land painted out) is laid over ours |
| `glare.ts` | the sun in the lens |
| `terrain.ts` | ground rings and their material |
| `facade.ts` | buildings: one mesh, one shader, sixteen facts a building |
| `trees.ts` | grown trees near, pictures of them far |
| `plants.ts` | brush, flowers and reeds near the eye. `plant-grow.ts` grows them, `plant-sward.ts` is grass and stones, `plant-turf.ts` the mat under them, `plant-ground.ts` what the ground says (`freshWater` is the one place that knows where water is) |
| `rocks.ts` | loose rock: rolls it down from the steep ground to find scree, and scatters field and shore boulders by climate. Ten broken shapes, four cuts by size on the screen, a fixed cap for each cut |
| `life.ts` | animals: finds each a place, sixteen numbers apiece. `life-shape.ts` grows the beasts and `life-bird.ts` the birds, `life-skin.ts` moves and colours them in the shader. `life.held` stops their clock |
| `water.ts`, `water-waves.ts` | water: one copy of the frame, seen through it and mirrored in it; swell and surf on the sea |
| `finish.ts` | ambient occlusion, bounced light, contact shadow, local exposure |
| `photo.ts` | the photo laid over the world, exact from its own camera and stuck to surfaces from anywhere else; `strike` marches rays through its unfolded depth |
| `show.ts`, `controls.ts`, `ui.ts`, `marks.ts` | the opening, flying and walking, the buttons, prints and names in the air |
| `globe.ts`, `atlas.ts` | the page of many worlds |

Rules that keep it working: ground and wall colours are linear reflectance; brightness follows `sky.exposure`; anything
lamp-like follows `sky.darkness`; positions are world metres; nothing may depend on one place.

## Checking your work without a graphics card

    python -m photocopy make --at 43.79999,-110.56055 --bearing 267.5 --when 2025-08-08T16:08 --out worlds/bend
    cd viewer && npm ci && npx vite --port 5199 &
    node tools/shoot.mjs --world ../worlds/bend --out /tmp/a.jpg --step "a.pose({position:[0,1.7,0],yaw:269,pitch:-3,roll:0,vfov:50})"

Software rendering takes a few seconds a frame. Its frame rate says nothing; draw calls and triangles do.

# How Photocopy fits together

One command turns a photo, or a bare latitude and longitude, into a folder any static host can serve.

    photo ─ photo.py ─┐
    place ────────────┴─ build.gather ─ build.build ─ bundle.write ─ worlds/<name>/ ─ viewer
                          open data      World object     files          three.js
                                             └────── solve.solve ── shots.embed ──┘

## The builder (`photocopy/`, Python)

| file | what it does |
| --- | --- |
| `__main__.py` | the commands: `make`, `add`, `landmarks`, `view` |
| `geo.py`, `raster.py` | the world's frame, the sun and moon; square rasters |
| `sources/` | one module per open data source, each with its credit line; `net.Unavailable` means "fall back" |
| `build.py` | `gather` downloads, `build` makes ground, water, classes, buildings and trees; every part leaves a `note` for the receipt |
| `surface.py`, `buildings.py`, `roofs.py`, `trees.py` | materials, building meshes, roofs fitted to laser points, trees from the canopy |
| `plants.py` | what could grow here, by climate, month and the ground's class: swards, brush, flowers, the water's edge |
| `water.py` | rivers, lakes and the sea: level, flow, depth, colour from the satellite, and what water does to its banks |
| `bundle.py` | writes the world folder |
| `camera.py`, `sight.py`, `solve.py` | the camera, what it should see, and lining the two up |
| `shots.py` | a clean copy of the photo (no EXIF) and its pose |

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
| `sky.ts`, `atmosphere.ts` | sun, sky, cloud, stars, air, exposure. Light is in scene units with the sun above the air at 20 |
| `terrain.ts` | ground rings and their material |
| `facade.ts` | buildings: one mesh, one shader, sixteen facts a building |
| `trimmings.ts` | what hangs on near facades, one instanced mesh a part: `openings.ts` finds the windows the shader draws, `trimmings-lay.ts` chooses and places, `trimmings-shapes.ts` has the shapes and cut-out patterns, `signs.ts` letters the shops' names |
| `trees.ts` | grown trees near, pictures of them far |
| `plants.ts` | brush, flowers and reeds near the eye. `plant-grow.ts` grows them, `plant-sward.ts` is grass and stones, `plant-turf.ts` the mat under them, `plant-ground.ts` what the ground says (`freshWater` is the one place that knows where water is) |
| `water.ts`, `water-waves.ts` | water: one copy of the frame, seen through it and mirrored in it; swell and surf on the sea |
| `people.ts` | the crowd: one row of numbers a person, three levels, one draw each. `person-gait.ts` bakes the walks and stances into a texture, `person-body.ts` the shapes, `person-look.ts` picks and paints what each one wears |
| `street.ts` | life on the street, a function of time alone: `roads.ts` and `walks.ts` make graphs of the streets and pavements, `traffic.ts` and `walkers.ts` step cars and people along them |
| `furniture.ts` | lamps, signals, signs, wires and the rest, by country; shapes in `props.ts`, drawing in `instances.ts`, the lamps' light on everything else in `lamplight.ts` |
| `finish.ts` | ambient occlusion, bounced light, contact shadow, local exposure |
| `photo.ts` | the photo laid over the world, exact from its own camera and stuck to surfaces from anywhere else |

Rules that keep it working: ground and wall colours are linear reflectance; brightness follows `sky.exposure`; anything
lamp-like follows `sky.darkness`; positions are world metres; nothing may depend on one place.

## Checking your work without a graphics card

    python -m photocopy make --at 43.79999,-110.56055 --bearing 267.5 --when 2025-08-08T16:08 --out worlds/bend
    cd viewer && npm ci && npx vite --port 5199 &
    node tools/shoot.mjs --world ../worlds/bend --out /tmp/a.jpg --step "a.pose({position:[0,1.7,0],yaw:269,pitch:-3,roll:0,vfov:50})"

Software rendering takes a few seconds a frame. Its frame rate says nothing; draw calls and triangles do.

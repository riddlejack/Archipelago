// The island engine: one slab of ground floating in the void, lit by one sun, turned by the pointer.
// Six islands stand on it (docs/photography-run/islands/ISLANDS.md, section 3). This comment is its manual.
//
// MOUNTING
//   import { mountIsland } from '../islands';
//   const handle = await mountIsland(host, def, opts?);   // resolves when the first frame is on screen
//   await handle.dispose();                               // frees everything the island allocated
// The island is shown once, whole (ISLANDS.md 12: within 2 s, no chunks, no loader): the mount resolves, and the
// canvas fades in, only when everything for the first frame is in place. Its order: the heights, the renderer,
// the sky's map, the ground's maps (all asked for at once), the ground, the sea, `build(ctx)`; then what the
// island holds the reveal for (`ctx.hold(promise)`) while the scene is compiled (three's compileAsync: shaders
// built with the page yielding, GPU pipelines made asynchronously, objects out of view included); then whatever
// the held parts added is compiled; then the first frame is drawn unseen (it makes the shadow map's and the
// passes' pipelines) and the canvas is shown when the GPU has finished it. Anything an island loads or builds
// after `build` returns must be held (a part that arrives after the reveal pops in on the screen, the "chunks"
// of October 8): `ctx.hold(fetch(...).then(...))`, or return the promise from `build`. A hold waits at most 8 s
// past the scene's compile (then the island shows without it, with a warning); a hold made after the reveal is ignored. Image maps load
// with `loadTexture(url)` (textures.ts: decoded off the main thread; a TextureLoader <img> is decoded inside the
// first frame, 90 to 220 ms for each 2048 px map). A shared map (`/_islands/_textures/<set>/<map>.webp`) is drawn
// first from its level-3 preview and swapped for the full map after the first frame, the same texel for texel
// from level 3 down, so the island changes no line (textures.ts, PREVIEWS; `?maps=full` loads them whole). The mount's phases are performance marks `island:<phase>`
// (tools/page-checks/load.mjs prints them); `info().pipelines` counts what was compiled where.
// What the reveal compiles (P1, October 10): a pipeline three meets for the first time after the reveal is made
// there and then, on the page's thread (about 33 ms a frame on his Mac, 80 to 160 ms on an ordinary laptop for a
// few dozen). The compile's unseen frame draws the whole scene with frustum culling off, the slab's shadow map and
// every near shadow map whatever the view (light.ts, forCompile), and the sea takes one step before the first frame
// (its solver's and foam's passes). What it cannot see is a part that is hidden (`visible = false`) at the reveal
// and shown later, when the eye comes near or the island's clock says so: give the engine the way to show it for
// that frame with `ctx.forCompile(fn)`. fn runs just before each compile's frame (the reveal's two, and an
// antialias change's); it shows or sets what it must and returns a function that puts it back, which runs as soon
// as the frame is drawn (nothing is shown in between):
//   ctx.forCompile(() => { far.visible = true; return () => { far.visible = false; }; });
// A part shown so draws in that frame with whatever it holds then (an instanced mesh with count 0 still makes its
// pipelines); its onBeforeRender and its material's own passes run in that frame, so a part whose hooks bake or
// accumulate something should not be shown this way. The shadow maps are drawn again after. The kit's
// `forCompile()` (kit/plants) is the same idea for its batches and is called by the island at build. The lab's
// ?precompile=hidden shows every hidden part so (not the default: on High places the shore came out differently).
// A mount at the floor (governor.ts, THE FLOOR) draws that frame as off it too: every `ctx.governor.onFloor`
// listener is told off before the hooks run and on again after their undo, so a part an island hides at the floor
// through its listener is made at the reveal and needs no hook of its own.
// tools/page-checks/compiles.mjs names every pipeline made after the reveal, through the audit's low flight and
// fast move: the goal is none.
// One island is alive at a time. The engine keeps ONE renderer and one GPU context for the page's life: dispose
// takes the island's geometry, materials, shadow map and render targets and removes the canvas from the host;
// the next mountIsland draws with the same renderer. (A renderer is rebuilt only if the next island asks for a
// different depth scheme; the old one is destroyed first. releaseRenderer() destroys it for good.)
// The canvas is fixed to the window (position: fixed; the page must not scroll) and its backing store is the
// window's CSS size x min(devicePixelRatio, 2); the governor tier's scale is the scene pass's alone (the picture is
// drawn at that scale and upscaled sharp to the canvas: renderer.ts, the render scale; ?scaler=canvas, the old way,
// scales the canvas). Something that sizes itself to the picture drawn reads sceneSize() (renderer.ts) or
// info().scene, not the canvas's height.
//
// WORLD
//   Metres, y up, the slab centred on the origin. +z is the near edge, -z the far edge (it faces the compass
//   bearing `up_bearing_deg`), +x the right edge. y = 0 is the island's datum (`def.datum`, by default the
//   file's sea level): world y = metres in the file - datum.
//   The camera orbits; the world never turns, so the shadow map is drawn once and holds still.
//
// HEIGHTFIELD (what pipeline/island_heights.py writes; any width x height)
//   heights.bin   width x height uint16 little-endian, row-major; row 0 is the far edge (-z), column 0 the left
//                 edge (-x); sample (i, j) is at x = (i / (width - 1) - 0.5) * W, z = (j / (height - 1) - 0.5) * D;
//                 metres = min_m + value / 65535 * (max_m - min_m)
//   heights.json  only these keys are read: width, height, size_m, min_m, max_m, sea_level_m, up_bearing_deg,
//                 centre { lat, lon }
//   In a def:     import bin from './heights.bin?url'; import meta from './heights.json';
//                 heights: { bin, meta }
//
// THE SLAB
//   The engine's ground is drawn as level-of-detail patches (cdlod.ts; round two): one instanced grid of 16 x 16
//   quads over a quadtree of the slab, re-chosen on each drawn frame the camera has moved. A patch is split while
//   its quads are more than 24 device pixels across (above the file's spacing, or wherever relief or a loaded
//   detail window has more to draw) or the file's samples lie more than a pixel off its grid, so a cliff keeps
//   the file's spacing at the orbit, flat ground takes large quads, and a close view gets fine ones near the
//   camera only. Heights are read in the vertex stage from a float texture; at the file's spacing and finer the
//   ground is the old mesh's surface (each cell two triangles split along the diagonal whose ends are nearer in
//   height). Children unfold from their parent's grid as the camera comes in (no pop); skirts close the
//   sub-pixel joins between patches of other levels. The old mesh (positions only) casts the sun's shadow, and
//   the patches take it on that surface. `?ground=mesh` draws the one mesh of round one instead, for comparing.
//   heightAt (and so picks, the camera's clearance and the pan) stays bilinear between the file's samples, with
//   loaded detail windows laid over it; the two surfaces differ by a quarter of a cell's twist at most.
//   `ctx.groundHeight(xz)` is the drawn surface in TSL (the patches' heights and windows, or the file's in a
//   texture under the one mesh), for anything laid on the ground in a vertex or fragment stage (the kit's shade).
//   From its border the cut faces drop straight down to a flat base (`slab.baseDepth` below the datum, by default
//   8% of the slab's width), so each cut face shows the ground's profile; a thin dark plinth, a little wider than
//   the slab, lies under it. The faces are lean (Abisko's leanFaces, now every island's): one vertex per border
//   sample along the top, a second row a little under it every 16 columns (fewer where the edge is steep) and one
//   quad under that, so a costly face material is shaded about once a pixel. On the patches their top edge
//   follows the ground's edge as drawn (a vertex stage on the faces' material), so the two never part.
//   An island with its own ground (tiles, LOD, a displaced sheet) gives `ground(ctx)` and returns its object;
//   the engine then builds only the skirts and the plinth, following `borderHeight(x, z)` (world y on the
//   border; called after ground() has resolved, so it may read what ground() loaded). Without a heights file
//   such an island also gives `extent`.
//   `ctx.cutPlanes` are the slab's four vertical planes, normals pointing in. On this renderer clipping belongs
//   to a group, not a material: `const g = new ClippingGroup(); g.clippingPlanes = ctx.cutPlanes;` and what is
//   added to g is cut at the slab's faces (three/webgpu's ClippingGroup; its children still cast whole shadows
//   unless `g.clipShadows = true`).
//
// THE GROUND'S MATERIAL (ground.ts; `def.surface`, a GroundSpec; without one the slab is step 1's clay)
//   Layers from the bottom up. Each is one texture set of site/public/_islands/_textures/ (diff, nor, arm),
//   laid at two scales in metres (`tile`, and `tile * coarse`) and, for ground the camera may stand on, a
//   third (`close`), all three with their own low frequencies divided out, so no repeat can be seen at any
//   zoom: what varies across tens of metres is the layer's `tint` under drawn noise (`tone`). A layer lies where
//   its ramps of height, slope and depth below the local top say, pushed by noise at its edge, and where its
//   own `mask` node says. `projection: 'sides'` lays the set on steep ground from the side (triplanar), with
//   `bedding`: horizontal beds a few metres thick that wander, ledges in the normal, vertical joints, a cap and
//   a foot of other colours. `sparkle` scatters small facets that catch the sun and turn with the camera
//   (their size follows the pixel, so they never crawl). `wetness` (a 0..1 node; the water step drives it)
//   darkens and smooths; `direct` multiplies the sun's light (a baked arrival raster, cloud shadow).
//   Normals are per pixel: the heightfield's own from a texture (`GroundInputs.normal`), then the layers'.
//   The same texture carries how much sky each point sees (ambient light falls off at a cliff's foot).
//   The cut faces are the ground cut through: the layer marked `bedrock` with its beds continuing down from
//   the surface and darkening toward the base, under a rind of whatever layer lies on top there (`rind`).
//   An island with its own cut faces gives `slab.cutMaterial(ctx)`: a node material for the skirt, whose
//   vertex attributes are `position`, `normal` (out of the face), `uv` (metres round the border, anticlockwise
//   seen from above, from the near left corner; world y), `along` (metres along this face from its left end as
//   seen from outside), `top` (world y of the ground above) and `depth` (metres below that ground). In TSL:
//   `attribute('top', 'float')`, `attribute('depth', 'float')`, `attribute('along', 'float')`, `uv()`.
//   An island whose material is its own but whose ground is the engine's heightfield gives `groundMaterial(ctx)`
//   (the lighter alternative to `ground(ctx)`). On the patches it can read `positionWorld` (metres; the slab's
//   0..1 is positionWorld.xz / [W, D] + 0.5), the ground's normal (`normalLocal`, `normalWorld`: central
//   differences of the heights at the patch's quad size, never finer than the file's spacing), and nothing
//   per vertex else: `uv()` is the patch's own 0..1, not the slab's. The engine sets its `positionNode` (and its
//   `receivedShadowPositionNode` unless it has one); a material with its own positionNode is drawn on the old mesh.
//   Relief (`surface.relief(g)`, metres): finer than any raster (sand ripples, rock bedding, drifted snow). Its
//   slope bends the shading normal (whole while `reliefScale` spans 8 px, gone by 4) and, near the camera, its
//   metres are laid into the patches along the normal (where a quad is a small share of `reliefScale`; none at
//   the slab's border). Not in heightAt, not in the shadow's caster. Lab: ?relief=test lays 12 cm ripples. An island with its own ground mesh can wear the engine's material:
//   `makeGround(ctx, spec)`. Which wins: `ground`, then `groundMaterial`, then `surface`, then clay.
//   Tiers 2 and up drop the coarse scale, the sparkle and anisotropic filtering.
//
// LIGHT
//   One DirectionalLight, `ctx.sun`, with a PCF shadow map fitted to the whole slab (4096 at tier 0). With
//   `def.sun.utc` its direction is the real sun's for that instant at the file's centre (sun.ts). Without
//   `def.sun` nothing is computed and the light is the island's to drive from its frame hook: write
//   `ctx.sunDirection` (a unit vector from the ground toward the light), `ctx.sun.color`, `ctx.sun.intensity`.
//   The engine places the light and refits its shadow from `ctx.sunDirection` whenever it changes.
//   The shadow map is drawn once and again only when the light moves, the tier changes or the island calls
//   `ctx.shadows.invalidate()`. Moving casters (a dog team, a rider): `ctx.shadows.moving = [object, ...]`. While a
//   near map in force holds them whole (in its square, clear of its fading edge) they are left out of the slab's map,
//   and a frame where they moved (any matrix under them, bones included, or a shown flag) redraws only the near maps
//   they are in or just left (light.ts, Movers); the slab's map, every caster on the slab, is not drawn for them.
//   Where no near map holds them (a far orbit, tiers 3 and 4, ?near=off) they are in the slab's map and a frame they
//   moved redraws every map whole, as `dynamic` does. A frame they hold still costs nothing. A change to the list,
//   or their passing between the two cases, draws the slab's map whole once. A static caster that changes still calls
//   invalidate(). Motion in a shader alone (no matrix) is not seen. Lab: ?moving=off redraws every map whole on a
//   frame they moved (the old way); ?moving=freeze never redraws for them (their shadow left where it was drawn).
//   `ctx.shadows.dynamic = true` still redraws every map whole every frame (the movers then cast as any caster).
//   `ctx.fill` is a HemisphereLight, the low sky light that keeps faces turned from the sun dark, not black
//   (`def.light.fill`). `def.light.exposure` is the tone-mapping exposure. No environment map is forced:
//   `def.light.sky` asks for one, a small drawn sky (zenith, horizon, the ground's bounce, a glow round the
//   sun) that lights every material from all round and is what smooth and wet ground reflects. With a sky
//   the fill is 0 unless the island sets it.
//   THE SKY DOME (sky.ts; `def.sky`, or on any island the lab's ?sky=<name>). In place of the void, a sky drawn
//   as the scene's background from a direction map of his photographs' colours (pipeline/island_sky.py writes
//   site/public/_islands/_sky/<island>.png and a JSON naming its sources; or `sky.stops`, colour bands by
//   bearing), so it turns with the orbit. Each texel is the colour that comes out as the photograph's under the
//   island's own curve and exposure; over it the clear sky's glow round the sun for the island's sun (the Perez
//   circumsolar factor, Preetham 1999, to the power `sky.sunGlow`, default 0.6) and the sun's disc. The horizon
//   is a line: the map's sky and ground are read apart. Under it the map's band: over the bearings the map's
//   JSON names as sea (`sea`, from the coast's line and his frames) his water to the horizon, over land his land
//   through the air; from about 2 degrees down it gives way to air: light, cool and muted, the horizon's haze in
//   that bearing a little toward the band, its bearing's share easing out as cos(elevation)^1.5, so every
//   bearing meets one colour at the nadir (no fan, no pinch), gaining a sixth of depth there. Clouds: where the
//   JSON names a patch (`clouds`, cut from his frame by the pipeline) his cumulus is drawn over the sky at the
//   bearings and elevations his frame saw them, on a plane 1 km up drifting on the record's wind (`water.wind`
//   or `water.look.wind`; still without one), from his frame's arrangement half a 20-minute loop either way and
//   fading out and in at the loop's turn; in the background only (not the light, not the haze). `horizon:
//   'lowered'` (or ?horizon=lowered) tilts the dome about the camera's right axis, so its horizon is a great
//   circle lying straight across the window at 0.62 of the way from the centre to the top edge through the
//   orbit, climbing out of the window past 50 degrees down and easing to the true horizon at eye level (the
//   haze tilts with it, the light does not; the sun and its glow stay where the sun is). With a sky:
//     the environment is the dome itself (its sky, and under the horizon the photographs' own ground, easing to
//     `light.sky.ground` where the island gives one: a far map cannot know the sand at a cliff's foot), filtered
//     at mount and again when the sun moves by half a degree; the
//     fill goes to 0 unless the island sets `light.fill.intensity` (?sky= forces it to 0 every frame);
//     the sun's colour and strength, unless `sun.color` or `sun.intensity` is given, come from its altitude
//     through the air (Kasten and Young's air mass, Rayleigh and aerosol extinction from `air.visibility`) and
//     the ratio of the direct sun to the zenith sky Preetham's model gives, times the dome's own zenith; an
//     island that drives its own light from a hook keeps doing so;
//     the air (`air.visibility`, default 30 km; ?sky= takes the map's JSON's) hazes every material that keeps
//     fog on (scene.fogNode): exp(-3.912 d / V) of the surface comes through and the rest is the dome's colour
//     behind it, glow included, so far ground fades into exactly the sky behind it; `air.mist` adds an
//     exponential layer below its top (in its colour, or the dome's at the horizon). Additive and point-sprite
//     materials should set `fog: false` (the haze would be added once per layer) and take ctx.sky.haze
//     themselves if they want it;
//     the plinth takes the air's colour below the slab, darkened, in place of slate;
//     ctx.sky.at(dir), ctx.sky.haze(pos) and ctx.sky.shown(dir) answer from the dome (ROUND TWO).
//   `sky: 'night'` (Abisko) draws the dome and the haze in `def.night`'s two colours, no glow, no disc, and
//   leaves the light and the environment to the island. tools/page-checks/exposure.mjs renders an island from
//   its descent's vantage and prints the exposure that matches his photograph on `exposureCheck.patch`.
//   Tone mapping is ACES filmic unless the island asks for the neutral curve (`def.light.tone`; why, at the
//   head of renderer.ts), output sRGB; the void is drawn so that it comes out the same whatever the curve and
//   the exposure: a dark slate, or the island's own two colours (`def.void`: the window's centre
//   and its corners, as shown). Both can be driven from a frame hook: `ctx.exposure = 0.7` and
//   `ctx.void.centre.set(0x05070a)` (two three Colors; write to them, the engine redraws the void when they
//   change). A descent from day to dusk does both.
//   Shadows: materials are FrontSide and three draws their back faces into the shadow map, so closed meshes
//   need no bias. A single-sheet mesh (a card, a leaf) needs `material.shadowSide = DoubleSide`.
//   Meshes that stand above the highest ground (a dome, trees) are taken into the map by `slab.headroom`.
//   Layer 1 is the shadow layer: an object with `layers.set(1)` is drawn into the shadow map and never by the
//   camera (the slab's own shadow body lives there; the cut faces themselves do not cast).
//
// DRAWING ORDER (`ctx.order`, for `object.renderOrder`)
//   ground 0        the slab, island meshes, anything opaque
//   water 100       the water surface and walls (step 3)
//   afterWater 200  an island's transparent, additive, depth-read-only meshes and point sprites: mist, curtains,
//                   stars, spindrift (`transparent: true, depthWrite: false`)
//   Materials are TSL node materials from 'three/webgpu' and 'three/tsl' (r186). No GLSL ShaderMaterial: the
//   same nodes run on the WebGPU backend and on the WebGL2 one.
//
// WATER (water/; `def.water`, a WaterSpec; the scheme and its credits are the head of water/reference.ts)
//   A shallow-water sea over the slab's own ground: two fragment passes a step over two float32 textures, a
//   cell about a metre wide (768 x 512 on a 3:2 slab). It steps 1/120 s of island time at a time from the
//   frame loop (one step a frame at 120 Hz, two at 60, never more than four; none while paused, hidden or at
//   tier 4), and its time is island time. The def gives data only: the still level, the swell of the island's
//   record (height, period, the bearing it comes from) and the open edge; the swell comes in there on the
//   incoming characteristic and what the bay sends back leaves.
//   `ctx.water` (null without `def.water`; in place before `build`) is what materials and toys read:
//     surface    T_h now as a texture node: `ctx.water.surface.load(ivec2(i, j))` is (eta, env, brk, spare) of
//                cell (i, j): the free surface in world metres (a dry cell holds eta == its bed exactly), the
//                wave envelope, the breaking measure (a foam source: smoothstep(0.06, 0.25, brk))
//     velocity   T_v now: (u, v, qx, qy), the east and south faces' velocities in m/s and discharges in m2/s
//     bed        BED: r is the bed at the cell's centre, world metres
//     foam       the foam field (water/foam.ts): (foam, wet, ox, oz) of cell (i, j). foam: how much white water
//                lies on it, 0 to 1.3 (a sheet from about 0.8, lace under it, threads under 0.3). wet: the wetness
//                memory, 1 while water covers the cell, then falling away over `look.foaming.drying` seconds.
//                ox, oz: metres from the cell to where its water came from (a pattern drawn at x + ox, z + oz
//                rides the water).
//     foamAt(xz) the same four at a world (x, z) node, between the four cell centres round it (four loads): for
//                a ground's `wetness` (its .y), a toy that wants to know whether it is in white water (its .x)
//     shoreAt(xz, ground)   the same, but .y at the pixel of a ground whose height there is `ground`: 1 as far as the
//                water's own edge as the surface draws it (round six: SHORE in water/surface.ts), and past it a second
//                after the water left where the ground lies under its high-water mark of the last moments, and
//                elsewhere the cells' memory at eight seconds or older (MARK_FALL there); for a beach's wet band and film, whose edges then
//                follow the beach's contour and not the cells (no derivatives: it may be read inside a branch)
//     grid, cell, level     [nx, ny], the cell's side in metres, the still level
//                Cell (i, j) has its centre at x = (i + 0.5) cell - W / 2, z = (j + 0.5) cell - D / 2. The
//                textures are float32 with nearest filtering: read them with `.load`, not `.sample`.
//                The nodes follow the solver's ping-pong; build materials from them, never from a Texture.
//     setForcing(on)        the swell, faded in or out over 20 s
//     disturb(x, z, radius, amplitude)   a Gaussian hump (sigma = radius, metres) added to the water there
//                           (routed: over deep water the ripple layer takes it, below)
//     stone(x, z, radius?, depth?)   a stone dropped there (below); false if none was
//     push(x0, z0, x1, z1, speed)    one piece of a wake's path (below)
//     readback()            both textures and the bed as Float32Arrays, rows in cell order
//     toBackdrop, backdrop  the sea's hand-over to what stands behind the slab (below, the hand-over)
//   The engine draws the surface (water/surface.ts) at `ctx.order.water`: what lies under it seen through a
//   column that takes red first (Beer-Lambert over the solver's own depth), the drawn sky mirrored by Fresnel's
//   rule, the sun's glint, the engine's shadow, and the wind sea carried by the flow (below). Two draws
//   (a multiply, then an add), no copy of the frame, the same on both backends; a vertex every second cell.
//   Foam (water/foam.ts, a third pass a frame beside the solver's two, which it reads and never writes): white
//   water is born where the solver's breaking measure is high, where water runs along a wall or strikes it
//   face-on, and at the swash's moving edge (most at its front); it is carried by the solver's velocity, lasts
//   `look.foaming.life` seconds (longer in the surf than over deep water) and is left on the sand for a few
//   seconds where the swash stops and drains. (With `look.foaming.rise` a front and a wall make it by the metre
//   the water rises there instead, once a wave, however long a standing wave holds the measure high.) The surface draws it a third time over the other two, on the
//   water and on sand the water has just left: a sheet with body where there is much, torn into long holes and
//   streaks where there is less, threads where there is little (a tiling noise at three sizes, `look.lace`,
//   read at the place the water came from and drawn out along the way it came, so the pattern rides the flow,
//   lies along it and is still when the water is); under it the water is milky (`look.milk`). A still sea has
//   none. Wind ripples are patchy: gusts and slicks at two sizes, rougher on crests than in troughs. The wetness memory is for the ground: `foamAt(g.position.xz).y` in a
//   GroundSpec's `wetness` is sand that stays dark after the swash has gone.
//   `def.water.look` (a WaterLook) holds an island's numbers: absorption, the deep colour, the wind, the ripples,
//   the foam's sources and life, the lace's sizes.
//   The wind sea in a lee (round three; water/shelter.ts): each of its tiles is scaled at every place by the share of
//   the open sea's chop that grows there over the fetches upwind (directional, JONSWAP's fetch laws; land within the
//   domain cuts a fetch, the domain's border passes the open fetch in over water), so a cove or a cape's lee is calm
//   and keeps its ripples. Whitecaps (water/windsea.ts WHITECAPS) are events: a crest breaks and runs downwind for
//   about 0.7 of the wind sea's peak period, laying a lane of foam a fifth of its wavelength wide (soft-sided, and laid in
//   lengths as the break waxes and wanes, so only its fresh middle is a sheet) that the lace draws
//   and the wind's drift (3%) carries on as it fades; as many as Monahan's law gives for the wind (0.56% of the sea
//   at 8.45 m/s, none under 3 m/s), none in a lee. Over open water outside the surf the milk under foam is a
//   whitecap's: it starts where the foam is drawn and its cloud lasts 4 s. Lab: ?shelter=off, ?whiteseen=s (the
//   whitecaps' calibration, windsea.ts WHITE_SEEN), ?whitecrest=off, ?whitenan=on (before 13 October 2026: an ended
//   event wiped its slot's foam in one step, so foam lived about a second); checks.windsea().whitecaps, checks.shelter(pts).
//   Tier 1 and up shed the lace's finest (and the wind sea's finest tile; with ?windsea=off the fine ripple scale);
//   a mount at tier 2 or up the anisotropic filtering (kept as mounted: a change would upload the textures again).
//   The foam itself is at every tier.
//   The cut walls (water/walls.ts). Where the slab's cut passes through the water, the water is cut too: on
//   every stretch of the border whose bed is under the water, a translucent wall from the bed's profile (the
//   land skirt's own top edge) up to the surface (the surface mesh's own edge, so its top moves with the waves
//   and tapers out with the waterline on a beach). By default it is the surface's own water seen from the side,
//   from the same absorption and deep colour (two draws, as the surface: one multiplies what stands behind by
//   what the water lets through, one adds the water's light): thin water over a beach is clear, a deep face
//   runs from the surface's colour, with a clear aqua in its top metre, to navy by about 6 m, darker in the
//   last metre over the bed, under a thin bright rim. `water.walls` changes that, as data:
//     walls: false                      no walls
//     walls: { bands: [...] }           in place of the depth gradient, bands from the top down, each
//                                       { thickness (m), color, opacity? (default 0.92), blend? (metres over which
//                                       it runs into the next; default a clean line) }; the last runs on to the
//                                       bed whatever its thickness
//     walls: { flat: true }             the top is the still level, not the moving surface (ice)
//     walls: { rim: false }             no bright line along the top
//   Abisko's ice: `walls: { flat: true, bands: [{ thickness: 0.8, color: ice }, { thickness: 0, color: dark }] }`.
//   The walls draw at `ctx.order.water`, write no depth and cast no shadow; they are the same at every tier.
//   The island's light (round three, the dusk). The surface takes the sun from ctx.sun and ctx.sunDirection every
//   frame, and the sky's strength from what the island does to its sky light after the first frame: with a dome,
//   `scene.environmentIntensity` against its value then (the dome is a day sky and does not darken by itself, so
//   an island that takes its light down at dusk takes the environment down, and the water's mirrored sky and
//   the sky's light in its column go with it); without, the fill's colour times its intensity. Lab:
//   ?skyfollow=off holds it as mounted.
//   The hand-over (round three; water/backdrop.ts): `ctx.water.toBackdrop.value`, 0 to 1, takes the surface, its
//   foam and the cut walls over to what stands behind the slab along each pixel's ray, so the slab's sea and its
//   square edge go into what surrounds them (an island that draws its own dusk sea round the slab hands its sea
//   over first, as Sand to sea's descent does). The backdrop is the engine's (the dome along the ray, or the void
//   at that pixel) unless the island draws its own sky over that: then `ctx.water.backdrop = (behind) =>
//   mix(behind, dusk, domeIn)` in `build`. Water lying on ground over the still level (swash, run-up) goes to
//   nothing instead, so the land stays as it stands. Exact (mix(sea, backdrop, t) per pixel) for the surface and
//   the walls; free at 0.
//   The open sides under a dome (round three, Australia): over the last 60 m before an open side (`openEdges`), the
//   surface and the walls go over to the dome along the ray the lower the eye looks at the water there (all of it
//   under 8 degrees down, none over 16), so from a low eye the slab's sea runs into the dome's with no straight
//   seam, and the orbit keeps its cut edge (backdrop.ts OPEN_FADE, OPEN_GRAZE; lab: ?openfade=off).
//   `water.box: true` (round nine, Sand to sea: the water looked boxed in) leaves that fade out: the surface runs
//   to the slab's edge and the cut walls stand under it from every eye, so a low view sees the water's side and a
//   straight top edge against the sky (lab: ?waterbox=0 the fade as before, ?waterbox=1 the box on any island).
//   `water.far: true` (October 29, Sand to sea) runs the sea on to the horizon: deep water drawn in the surface's own
//   terms (the wind sea under the shelter going over to open water's, the sky's mirror, the sun's glint, the
//   column's colour, the air) on a sheet at the still level laid over the open sides' last 120 m (all of it over the
//   first 60) and out to the far plane, and past it to the horizon along each ray, so it has no rim and nothing under
//   the still level shows past the domain; an open side has no cut wall. It goes over to the backdrop with the slab's
//   sea (`toBackdrop`). Lab: ?farsea=0 as before. It takes the island's shadow as the slab's water takes the engine's
//   map: the heights swept toward the sun into a texture over the region the shadow can reach at the still level,
//   drawn again when the sun moves (Jack's evening review: the cape's 1.6 km evening shadow stopped on the slab's
//   square). Where it stops (his idea of stopping the sea where the rock ends, for his pick): `?seacut=line` no far
//   sea past the line of a side the land is cut on (that side keeps its box, and the far sea shows its own section
//   along the line), `?seacut=fade` the far sea going out over 260 m past it (backdrop.ts, seaCutOf).
//   The domain and its open edges (round three; water/solver.ts, the head). `water.domain: [x0, z0, x1, z1]` (world
//   metres) puts the solver, the foam, the ripple layer, the wind sea's lift and the sheet over that rectangle of
//   the slab alone, `grid` cells over it (square; 768 across by default); `ctx.water.origin` is its -x, -z corner.
//   Outside it there is no water at all, so a side of the domain inside the slab must lie on dry ground; a side on
//   the slab's border gets the cut wall along its own stretch only. `water.openEdges` (any of '+x', '-x', '+z',
//   '-z') are open sea: the swell is one field of plane waves over the domain (the record's height, period and
//   bearing as a spectrum, its wavelengths the shallow water's own in the open edges' mean still depth), and
//   every open face takes it by the characteristic condition with each component's share as it comes in by that
//   side (none from a component that leaves by it, so a lee side only radiates). Inside 30 m of an open side the
//   sea is drawn toward that field (a sponge, at up to 1.5 a second: what the coast sends back, and what leaves
//   at a slant, dies there instead of returning). Still water stays bit-flat with the sides open; with them closed
//   the volume holds (the two invariants). Lab: ?edges=+x,-z (or none), ?sponge=width,rate.
//   The river (round three; water/river.ts, and solver.ts's head). A sea stands at one `level`; a river falls, so
//   `water.surface0` gives it a still surface per cell (a heights raster on the domain's border, or over its own
//   `rect`: the survey's water surface), its first state and what the scheme measures from in place of the level
//   (the gate's still depth, the envelope, the foam's surf, the picture's depth, brightness and wind sea). A river is
//   all bore (the scheme's nonlinear, upwind branch everywhere), never sleeps, has no ripple layer (the solver takes
//   the hand) and starts flowing: its first flow is Manning's velocity down surface0's smoothed slope. Its sides:
//     inflow: { edge, discharge, span? | threads? }   m3/s in through that side, shared among its wet cells inside the
//                       spans (world metres along the side) by conveyance, still depth^(5/3): a fixed flux, exactly
//     outflow: { edge, span?, discharge?, slope? }    out through that side by a rating q = c h^(5/3) from the edge
//                       cell's own depth; c calibrated so that surface0's depths there pass `discharge` (default the
//                       inflow's: the stage held at the survey's), or normal depth sqrt(slope) / manning
//     manning           the bed's n (default 0.025; implicit, so still water has none)
//   Every other side is a wall (`open: null`). `level` is then only the camera's floor over the water, the wind sea's
//   land and the mirror's plane: give the highest still water. The surface is carried as its offset from surface0
//   (float32 at 44 m holds 4 microns, and the last few per cent of a spin-up drift under that). Wyoming's bend at 2 m
//   (63.29 m3/s): out within 2% of in by 4 min and 0.1% by 30, the thread's speed 1.26 m/s median, 1.58 p90; the
//   stage sits within 22 cm of the survey's (p90), higher by the inflow and lower round the bend, which is the
//   modelled bed's (the same at 1 m). `checks.river(map?)`: in, out, volume, speeds, the water over ground surface0
//   has dry (spill), the stage against surface0, the foam's offsets against the flow (carried); `map` a value a
//   cell (cm off surface0; 1000 + depth for spill). Lab: /lab/river-bend/ (?cell=2), ?riverbore=0 the sea's gate.
//   `checks.probe([[x, z], ...], seconds, every)` reads the significant height and the highest crest at points as
//   the sea runs (Sand to sea's cape: 1.2 to 1.5 m on the open side, 0.3 at the tip, under 0.05 in the lee).
//   The pointer on the water (water/index.ts, and two write passes in water/solver.ts, whose head has the
//   arithmetic). Since 9 October 2026 (Jack: no water hover outside Australia, and no ripple ring on a click) a click drops no stone on any island, and the wake runs only where the def names
//   `water.pointer.wake` (Australia). What each does, when it runs:
//     a stone                (`checks.poke(x, z)`; once a click on the water) is a dip `depth` deep (default 0.36 radius) that
//                            comes back to the old level at `radius` (default W / 110: 8 m on a 900 m slab),
//                            its water moved into a rim round it through the cells' faces, so none is made and
//                            no cell is emptied (in thin water the stone is smaller; on dry ground it is
//                            nothing). The splash is three beats in the sea's time: the dip, the water thrown
//                            back up as it closes (0.6 of it, 1.15 radius / sqrt(g h) later), a second dip
//                            (0.4, at 2.3), so two or three rings leave the place one behind another, cross
//                            the bay at sqrt(g h) and lap the beach and the stacks. One stone in 0.12 s of the
//                            sea's time; clicks inside that are dropped.
//     a pointer passing over ('move' with `water`) leaves a wake: each frame the water under the piece of path
//                            from where the pointer was to where it is is pushed along the path (half) and
//                            apart from it on both sides (sigma W / 225: 4 m), up to 1.5 m/s for a pointer
//                            at W / 12 a second or faster and in proportion under that (a still pointer does
//                            nothing). Only velocity is written, so no water is made; the pieces sum to one
//                            smooth path at any pointer speed; no face is pushed past 3 m/s. A furrow opens
//                            under the pointer and its two sides run apart at sqrt(g h): a V behind a
//                            pointer that moves at a few times that speed, two lines behind a fast one. They
//                            leave by the open edge or break on the beach.
//   The push is along the path and apart from it because a push along a straight path alone has no divergence
//   but at its two ends, and would raise no ripple between them. Over water that answers the pointer the
//   canvas shows the plain pointer (the page's own cursor everywhere else, and while pressed). A drag still
//   turns the view and the wheel still moves the camera; a finger makes no wake (it never hovers).
//   At tier 4 (the still, which reduced motion holds) there is no stone and no wake.
//   Still water (a sea with no `swell`: a lake). The solver at rest sleeps: while nothing has reached it since
//   the last reset and no swell comes in, it and the foam take no passes and their textures stay the still state
//   bit for bit (the ripple layer keeps its own sleep, below). A stone, a wake or a disturbance whose footprint
//   has still water shallower than 4 m wakes it (deeper, the ripple layer takes all of the hand and the solver
//   is not touched); from 20 s after the last touch it is read back every 5 s, and once the water deeper than
//   5 cm stands within 3 mm of the level with no current (under 0.2 m/s) and no foam is left, it sleeps: put
//   back to the still state if every wet cell is within a millimetre, else as it stands (a shelf's standing
//   waves after a stone near the shore take minutes to come down that far: the solver's own damping). The
//   water's time runs on through sleep (`ctx.water.time`).
//   `checks.stats()` reports `asleep` and `sleeps`. Under 2 m/s of wind there is no wind sea on still water
//   (its spectrum's saturated tail keeps an rms slope of about 0.055 at any wind, which is no mirror from a
//   tripod a metre up): the look's ripples, `look.ripple.slope` (0.005 to 0.01 for glassy water), under their
//   gusts and slicks, draw the cat's paws. The bed is seen through the column at the heights' full resolution
//   with `look.absorption` by depth, and the sun's glint as everywhere.
//   What the still look reads (surface.ts): look.absorption (per metre, r g b), look.deep (sRGB albedo of a
//   column too deep to show its bed), look.crest (share a metre), look.ripple.slope (rms slope) and
//   look.ripple.tiles (metres), look.wind (m/s and bearing, when `water.wind` is absent: the ripples' drift and
//   gusts), look.refraction (1 as water, the copy route only), look.milk (sRGB; only under foam);
//   walls.bands for the cut walls.
//   The mirror (water/mirror.ts; `water.mirror: true`, or a WaterMirror). The scene drawn again from the camera
//   reflected in the still level, clipped there (a ClippingGroup round the island's world, enabled for that
//   pass only: reversed-z float on both backends, no oblique near plane), into a target the surface reads in
//   place of the sky where the scene stands, along the direction each pixel's own slopes (the swell, the wind
//   sea or ripples, the ripple layer's rings) mirror, with Fresnel as the sky, and drawn out into a vertical
//   streak by the slopes inside the pixel. Drawn only while the shallowest angle down to the water in the
//   window is under `fade[1]` degrees (default 40), all of it under `fade[0]` (28), smoothly between (the water
//   in the window is the still water's rectangle clipped to the camera's frustum, so the angle holds from low
//   off a lake that spans the slab); only the window's band that rectangle covers is drawn, with a margin past
//   the window's edges, at the drawing buffer's pixels times `scale` (default 1). In its pass, within one render
//   order, opaque-list materials that blend (custom blending, as tree cards that lay their alpha over what is
//   there) draw after those that do not, so the reflection's coverage does not hang on draw order; an island
//   may tile its ground. Lab: ?mirrorfade=a,b in place of the island's fade.
//   `leaveOut: [k]` keeps layer k out of it (the engine shows k to the scene's camera). The sky stays the
//   surface's own; the water's draws are never in it; whatever the island hangs in the world over the water
//   (mist) is. Islands without `mirror` pay nothing. ?mirror=off compares; checks.mirror() reports the fade,
//   the shallowest angle and the pixels drawn. Cost (High places' village, 4000 x 2400, WebGPU): +1.4 ms at
//   its default orbit (fade 0.25), +3.9 ms from the tripod.
//
// CAMERA (round four: the free eye; camera.ts's head is the manual of the controls)
//   Perspective; `ctx.rig` is a free eye (a spectator camera as in Minecraft, Jack's review 3): a position, a heading and a
//   pitch, the lens fixed. A drag turns the view about the eye (the scene follows the hand; `?look=mouse` the other
//   way; pitch to 89.9 degrees either way, the only clamp). W A S D fly by the view's heading on the horizontal,
//   Space up, Shift down, at the hold's starting speed from the first frame and stopped within a tenth of a second
//   of the release; the starting speed is set at the key-down from the eye's height over the surface (4 + 1 m/s a
//   metre: 6 m/s at 2 m, 204 at 200 m) or carried from a greater height flown at in the last second or two, and
//   doubles every 0.7 s of the hold up to the greater of 3 times the start and the slab's longer side in 5 s
//   (`?speed=old`: 1.5 + 0.6 m/s a metre, kept for the hold; camera.ts's head has the numbers). The wheel, a trackpad's two-finger scroll and its pinch move the eye
//   toward what is under the pointer (the GPU's depth there at a gesture's start, else the sea's still surface or
//   the ground, over the void a point as far off as the slab's centre), each step closing its share of the distance,
//   a step out undoing a step in, with no near and no far limit (near the point a least step, so the eye goes
//   through). Right-drag and two fingers pan in the view's plane. No collision, no clamp, no spring, nothing held
//   over the slab: `limits`, `close`, `clearance`, `horizon`, `lens` and the elevation and distance limits are
//   accepted and unused; `colliders` only keep the near plane clear. Islands may go on setting them.
//   THE START VIEW. `camera.start` (a line as C copies it), or `?eye=<line>`; without one, the old orbit's opening
//   pose (azimuth, elevation, distance, target) as an eye, so an island's opening frame is as it was. From it the eye
//   turns about the vertical through the surface at the window's centre once in `driftPeriod` (easing in over three
//   seconds) until the first input of any kind, and never again on that mount. No idle drift.
//   THE COPY-VIEW KEY. C copies `<island> x,y,z h<heading> p<pitch> f<fov>` (metres to 2 decimals, degrees to 1) and
//   says "View copied" (the islands page in its own words, page.ts, on the window's `island:view-copied` event; else
//   a quiet line in the host). Heading: 0 looks from the near edge (+z) toward the far one, positive turns the view
//   left (toward -x); pitch up positive.
//   `ctx.rig.centre` is the point looked at: the opening's target (or setView's centre) until the hand moves the eye,
//   then the surface at the window's centre, or a point straight ahead as far off as the slab's centre (ctx.view's
//   centre and distance read it). `ctx.rig.setView({ az, el, dist, centre })` places the eye as the old orbit would
//   have stood (azimuth = heading, elevation = minus the pitch, distance from the centre; parts left out stay).
//   `ctx.rig.setFree(position, target, fov, roll?)` poses the camera anywhere (drawn through lookAt with camera.up
//   as the island set it, and `roll` degrees about the line of sight, positive turning the camera anticlockwise as
//   seen from behind it); the hand takes it from there, the picture turning upright over a quarter of a second, and
//   `ctx.rig.isFree` is true only until then. `ctx.rig.pose()`, `setPose(line | { eye, heading, pitch, fov })`,
//   `line()` and `state()` are the eye as numbers. `ctx.rig.locked = true` keeps every pointer, the wheel and the
//   keys from the camera and the picks, and leaves the wheel to the page (its scroll goes on). `ctx.rig.arrows =
//   false` leaves the arrow keys to the page (the islands page's switch); elsewhere they fly as W A S D.
//   The near plane follows the eye: half the least of its height over the surface, its distance from the colliders,
//   the depth drawn at the window's centre (read on the GPU at most five times a second while the eye moves) and the
//   zoom's point, never under 1 cm, never over `camera.near` (the ceiling). The far plane is `camera.far` (or the
//   default past the old farthest orbit) or, farther out, the eye's distance from the slab plus one and a half
//   times its reach. Depth is reversed-z in a float buffer on both backends (1 m holds at 35 km with a near plane of
//   a few decimetres); where a WebGL2 context lacks EXT_clip_control the engine falls back to a logarithmic buffer if
//   far / near asks for it, else to the ordinary one. `def.depth` forces a scheme.
//
// DESCENT (the door: ISLANDS.md, sections 1 and 9)
//   `def.descent` is where he stood for the room's cover photograph and the cover that closes over the arrival:
//     descent: { position, target, fov, roll?, eye?, seconds?, colour, cover(progress, ctx) }
//   `handle.descend()` plays it by itself and resolves when it is over. From wherever the orbit (or a free
//   vantage) is, the camera flies one path to the vantage in `seconds` (default 3.5): the orbit's own
//   coordinates about its pivot, azimuth the short way round, eased with no speed and no acceleration at
//   either end (the drift's or a throw's speed is carried in and dies away in the first third of a second, so
//   nothing stops dead), with the point looked at, the field of view, the roll and the orbit's lens shift eased
//   alongside; where the path would come within 12 m of the ground it is lifted in an arc (`ctx.heightAt`;
//   an island's own meshes are not known to it), or the island flies its own (THE PATH, below). For its length
//   the idle drift, every pointer, the wheel and the picks are off; the sea, the frame hooks and the governor run
//   as ever.
//   `cover(progress, ctx)` is called before the frame hooks on every frame of it, progress 0 to 1 on the clock
//   (not eased), and once at mount with 0, after `build`, which is where an island makes what its cover is
//   drawn with. `ctx.descent` reads the same number anywhere (0 outside a descent, 1 while it is held at the
//   end). The cover is the island's: its own material (spray, cloud, dust, dark) thickening as the camera
//   arrives until, at progress 1, the whole window is `colour`. Light, exposure and the void are the island's
//   to drive from the same number. At progress 1 the engine lays `colour` over the canvas (a plain layer in the
//   host) and stops drawing, so the last picture is that colour exactly; the page shell hands it to the room
//   (Room.astro's arrival), which opens under the same colour and clears it once its first screen is ready.
//   THE CUT (round three, ISLANDS.md 12, "The arrival": line up, then cut). `descent.arrival: 'cut'`, or a
//   descent with no `cover` or no `colour`, ends on his photograph instead: the camera lands registered to it and
//   the window cuts to the photograph, decoded, in the frame the 3D stops being drawn (no colour between). The
//   photograph is `descent.photo.id`, else the room's cover (the page passes it: `handle.descend({ id, size })`),
//   else the lab's `?photo=<id>`; it is shown covering the window as CSS `object-fit: cover` crops it at this
//   window's aspect (`photo.position`, the object-position, default the middle), from /photos/<id>/<w>.webp at the
//   least width that covers the window's device pixels. The camera's last frame is fitted to that crop: `photo.k`
//   (pixels per unit tangent: his focal length in pixels) and `photo.centre` (the principal point), both in the
//   pixels of a `photo.size` rendition, make an off-axis window about the line from `position` to `target` (the
//   principal ray), so what the camera sees at progress 1 is exactly the crop at any window aspect; without them,
//   `fov` (vertical, over the whole photograph) about its middle. The lens eases to that window along the flight.
//   `photo.k1` is his lens's radial distortion (a pincushion for k1 > 0, a barrel under 0): a ray of tangent (x, y)
//   about the principal point lands at k (x, y)(1 + k1 r^2) from `centre` (y up). It eases in (glide) over the last
//   60% of the flight, as a screen-space warp of the drawn frame (renderer.ts, the lens: the camera draws the pinhole
//   window that holds the crop's rays and the output pass bends it), so the last 3D frame is the photograph's
//   geometry and the cut does not jump. Off on every other frame (the plain output, nothing added); `?lens=off`
//   draws the pinhole last frame, for comparing, and `?k1=<n>` tries a value over the def's. With the same ease the
//   dome's horizon is lowered by the sea horizon's dip for the camera's height over the still sea (1.76 arcminutes
//   times the root of the height in metres, refraction included: 0.21 degrees, about 9 CSS px, at Australia's 50 m),
//   so the last frame's horizon is the true one; a cut's flight only (`?dip=off` leaves it level). A roll turns about the principal point and so commutes with it.
//   No `cover` is called on a cut. If the photograph is not decoded at progress 1 the last 3D frame holds until it
//   is (at most 4 s, then `colour` if there is one). `handle.arrival()` then says what the window shows (the
//   photograph: id, source, crop and its mean tone; or the colour), and the page hands that to the room, which
//   paints the same photograph from its first paint and morphs it into its own first screen when that shows the
//   same photograph (by id), or cross-fades when it does not. `?arrival=cut`, `?arrival=cover` and `?arrival=dissolve`
//   override the def; any other value (Abisko's `?arrival=cloud`) is left to the island's def.
//   THE DISSOLVE (December 7, 2026; Jack, after the photography film's opening: "nothing interrupting the transition is
//   much cooler... just have it, like, transition naturally"). A cut's photograph no longer replaces the last 3D frame
//   in one frame: it comes in over the live island, which goes on drawing under it (the sea moving), over the flight's
//   last 0.6 s and 0.8 s after the landing, eased in and out (the film's v30 clock, 11.1 to 12.5 s, without the dark its join dips through), and only when it is
//   whole does the island stop and the descent resolve, so the page navigates on his photograph as before. No colour
//   and no dark is ever between. `descent.arrival: 'dissolve'` ends a descent that flies its own light and camera
//   (`cover` is still called every frame, and no lens is eased: the island's own last pose is registered to the
//   photograph) the same way, on `descent.photo` (else the room's cover) covering the window at `photo.position`
//   (Sand to sea, whose night no longer closes over the window: arrival.ts). Reduced motion and the still tier: the
//   photograph at once, as before. `?dissolve=off`: the cut in one frame, and Sand to sea's dark, as before.
//   `handle.ascend()` goes back: the layer off, the same path flown backwards in 0.6 of the time with `cover`
//   called on the way down to 0, then the orbit as it was left, at rest, the hand free again.
//   Reduced motion, or the still tier: no flight and no `cover` calls; the layer closes over 400 ms (and opens
//   again the same way), `ctx.descent` going 0 to 1 with it; on a cut the photograph comes in at once when that
//   clock ends (a plain cut).
//   THE PATH (round four). `descent.path(p, ctx, from)` flies the island's own path in place of the engine's (a way
//   in round a model, along a valley): p is the progress, 0 to 1 on the clock (not eased); `from` is the camera
//   when Enter was pressed, { position, target, fov, roll } (target: straight ahead as far off as the camera's
//   centre, at least a metre; a posed vantage's own); it returns { position, target, fov?, roll? }, and fov and roll
//   left out are eased from the camera's to the vantage's. The engine reads p = 0 then p = 1 once, as Enter is
//   pressed (before the camera moves, so the path may read ctx.camera or ctx.rig.centre on its first call), and then
//   every frame of the flight. It moves the path's start onto the camera as it is and its end onto the vantage
//   (`position`, `target`, `fov`, `roll`), each residual eased out along the flight (position in metres, the view as
//   a heading and a pitch, fov and roll in degrees), so a path that starts at `from` and ends at the vantage is
//   flown as given and any other still lands registered. The engine keeps the clock, the lens's ease to the cut's
//   off-axis last frame, the cut, and the flight back (ascend calls the same path from 1 down to 0). No lift over
//   the ground and no carried speed: the path's own. A path that throws or gives a number that is not finite is
//   dropped for the engine's own flight.
//   THE MATCH (October 21, 2026: the islands page's About panel, page/about.ts, "Show the match"). `handle.match`
//   flies the same path to the vantage (`fly({ photo?, lay? })`, the engine's flight or THE PATH, the lens and the
//   dip eased in as on a cut) and holds the camera there, locked, with no `cover` called, no layer and no cut: the 3D
//   goes on drawing (the sea moves). On a cut it then lays the cut's photograph over the canvas, a copy of the cut's
//   own <img> (the same source, the same crop, the camera's last frame fitted to it), fading in to the strength set by
//   `blend(0..1)` (default 0.5, at once when set); on a descent that ends on a colour only with `lay`, the photograph
//   the page offers covering the window about its middle (for an island whose last pose is fitted so: Sand to sea).
//   `fly` resolves when the camera is held, true when a photograph lies over it. `back()` (and `ascend()` during a
//   match) takes the photograph off and flies the path backwards in 0.6 of the time; at rest the camera is where the
//   match found it, the lock as the match found it, and `cover(0)` is called once (the island's rest state).
//   `state()` says 'orbit', 'flying', 'held' or 'back'. Reduced motion, or the still tier: a cut to the end pose and
//   a cut back, the photograph at once. The door (descend, the cut, the arrival) is not touched by any of it.
//   In the lab: on `/lab/island-<name>/` the Enter key, and `__island.descend()`, play the descent, hold two
//   seconds and ascend; `__island.descentAt(p, photo?)` holds the camera and the cover at progress p for a frame
//   to look at (`__island.ascend()` lets go; on a cut the photograph is not laid over it, and `photo`, as
//   descend's, names the one to fit); `?descent=literal` plays it with the cover, the layer and the cut left off.
//
// FRAMES
//   `ctx.onFrame((dt, t) => ...)` runs before every drawn frame: dt seconds since the last drawn frame (capped
//   at 0.1), t seconds of island time (it stops while the page is hidden or paused). Return value: unsubscribe.
//   `ctx.governor` is the tier governor (governor.ts); `ctx.governor.onChange(fn)` tells an island when to
//   shed its own cost. At tier 4 the island is a still: frame hooks run only while the pointer moves the camera
//   (reduced motion and ?tier=4 only: the governor never steps there). `ctx.governor.floor` is true while the
//   island is at the floor (tier 3, FLOOR_TIER), heavy there, with the governor's own sheds spent: the time for an
//   island to shed its own heavy parts; `ctx.governor.onFloor((on) => ...)` tells it (governor.ts, THE FLOOR).
//   The engine's own sheds need no line: the sea steps at 1/60 s where its cells are 0.8 m or more (water/index.ts),
//   the plant kit and the trees draw within half their budget at 0.7 of each plant's size on screen (kit/plants,
//   heard through `ground: ctx`), the gulls stand down (touches/gulls.ts); ?floorshed=water,kit,touches|none (lab).
//   The other way: `ctx.governor.detail` (0, 1 or 2) is the detail rung over tier 0 (governor.ts, THE DETAIL RUNGS),
//   taken only where the GPU's time says the island keeps 60 with room, and `ctx.governor.onDetail((level) => ...)`
//   tells an island when to add its own: what max detail lifts (`ctx.detailMax`, detail.ts) that a visitor's frame
//   can afford and that can change while it runs, a part at 1 and more at 2, given back at 0. ?detailrung=<n> holds one.
//   ?floor=on (lab) holds it true from the mount.
//   `ctx.requestFrame()` asks for one drawn frame (hooks included) whatever the tier, and while paused: for an
//   island whose picture changed by something other than the camera (a record's minute, a toy).
//
// PICKS
//   `handle.onPick(fn)`: 'down' on every primary pointer press, 'up' when it is released without having become
//   a drag (a click), 'cancel' when it became one, and 'move' while a mouse or a pen passes over the island
//   with no button down (never a finger). A press that travels under 5 CSS px is a click and turns nothing;
//   past that it is a drag and orbits. Each pick carries
//     point     the world point under the pointer on the ground or a cut face (the bed, where there is water;
//               null in the void)
//     water     on an island with a sea, the point on its still surface under the pointer (y = the still
//               level): null over land, in the void, on a cut wall of water, and where ground stands in front.
//               It is the ray against the still level, not the moving surface; what the pointer touches is
//               `water ?? point`
//     velocity  'move' only: how fast `water ?? point` is going, world m/s, from the last 'move' to this one;
//               zero on the first after a rest of 150 ms or after the void
//   'move' comes once a drawn frame at most, only when the pointer itself has moved (a still pointer over a
//   drifting island sends none), not while paused, and it is not a hand on the camera: the drift goes on.
//   The engine does nothing with picks but hand them to the island's sea (WATER, the pointer on the water).
//
// CHECKS (window.__island, on every page that mounts an island)
//   ready                        a promise: the first frame is drawn
//   info()                       backend, tier, rate lock, display Hz, canvas and CSS size, draw calls, triangles,
//                                depth scheme, samples, shadow size, view, renderer memory counts, contexts made
//   setView({ az, el, dist, centre })   the eye where the old orbit would stand (degrees, metres, the centre in
//                                world metres), at once, no easing; any part may be left out (the manual, CAMERA)
//   setCamera({ position, target, fov })   a posed vantage (setFree)
//   pose()                       the eye's state (camera.ts, state()): eye [x, y, z], heading, pitch, fov, line,
//                                orbit (the spawn's turn is running), spawnEnded, posed, flying, locked, speed (the
//                                keys' speed while one is held), velocity, near, far; null before the mount
//   setPose(line | { eye, heading, pitch, fov })   the eye at once (the spawn's turn ends); false for a bad line
//   copied                       the last line the C key copied on this page
//   pause() / resume()           stop the loop and the spawn's turn (setView and setCamera still draw a frame)
//   bench(n, { mode, move })     n frames back to back (BenchOptions): { median, p95, perFrame, script, frames }
//   remount()                    dispose and mount the same island again (the leak check); resolves with info()
//   water                        null without a sea, else (each reads the solver's textures back):
//     invariantStill(steps)      swell off, the still level over the real bed: max |eta - level| and max speed
//                                (pass: both exactly 0); with 0 steps, whether the textures are float32
//     invariantVolume(steps)     a closed tank, a 3 m hump dropped in the bay: relative volume drift (pass:
//                                under 1e-5), least depth (pass: >= 0), any NaN. Default 72,000 steps (10 min)
//     stats()                    solver time, max speed, mean level, wet cells, the largest breaking measure
//     run(seconds)               step the sea that long off the frame loop, faster than real time
//     poke(x, z)                 a click's stone at world (x, z) without a pointer; false if none was dropped
//     stroke(x0, z0, x1, z1, seconds)   a pointer's pass along that line in that much island time, on the
//                                frame loop (the island must be running); resolves with the pieces drawn
//     stress(stones, strokes)    a closed tank: 200 stones and 50 strokes at random wet places, the sea stepped
//                                between them: max speed, least depth, any NaN, volume drift against the start
//                                (pass: finite, depth >= 0, drift under 1e-5)
//   Address: ?webgl (WebGL2 backend), ?tier=0..4, ?rate=60, ?governor, ?starttier=0..3|floor, ?adapter=<string>,
//   ?floor=on, ?gputime (governor.ts: THE START, THE FLOOR, THE REPORT), ?orbit=a|b (two drift presets, see
//   camera.ts), ?aa=msaa|fxaa|none (default msaa), ?water=off (the island without its sea),
//   The ripple layer (water/ripples.ts, whose head has the scheme and the numbers). The hand's waves on deep water
//   are not the solver's: its equations have no dispersion, so a stroke there left two ridges that crossed the
//   bay. Beside it runs a linear field of small waves by Tessendorf's iWave (J. Tessendorf, "Interactive Water
//   Surfaces", Game Programming Gems 4, 2004; written from the paper): d2h/dt2 + a dh/dt = -g G(h), G the
//   vertical derivative (|k|, deep water's omega^2 = g k) as a 113-tap kernel of radius 6 fitted to |k| (within
//   10% over waves 3 to 16 cells long), stepped at 60 Hz by the paper's leapfrog in one fragment pass over an RG
//   float32 texture, on cells of about 1.25 m (Australia's solver cells two by two). So every length travels at
//   its own speed: a stone spreads into a ring train, the long waves first. The pointer's wake goes in as a chain of
//   splashes along its path (each a stone's shape, a few metres across and apart, dip and hump in turn, jittered
//   a little), so a stroke throws rings that spread and fade, not a line: a trough along the path is a line
//   source whose long waves keep their crests parallel to it and crossed the bay (?wake=line keeps that trough,
//   for comparing). Damped by a (0.45 a second, `water.ripples.damping`), more for the shortest waves, in water
//   under 2.5 m (the solver owns the swash) and near the cut (the sea goes on past it); land holds it at zero.
//   The routing: the pointer's wake, the click's stone and `disturb` go to the ripples where the still water is
//   deep and to the solver on the swash, by a weight from 1 m to 4 m of still depth (the solver's stone, wake and
//   disturbance passes take 1 - that weight face by face), so the hand still runs the swash up the beach and on
//   open water makes waves. `stone` and `push` on ctx.water route the same way. Foam is born where the ripples
//   are steeper than 0.3. Drawn: the sheet takes their slopes at every pixel (one filtered read) and their
//   height at its vertices where its lattice is 1.25 or 2.5 m, the cut walls' top the same height; a pass a frame
//   writes what is drawn for the frame's instant (moved on by the fraction of a step), so they move at 120 Hz.
//   It sleeps 15 s after the last thing put in (relaxing over the last 6 s, then cleared to exact zero): asleep it
//   costs no pass and the sheet reads nothing. Measured 8 October 2026 on Australia (shared GPU): a step and its
//   drawn pass about 0.5 ms; the default view's bench median 0.2 to 0.8 ms over the same view with ?ripples=off
//   right after a stroke, no difference asleep. `water.ripples: false` (or ?ripples=off) turns it off and gives
//   the solver all of the hand; ?ripcell=fine runs it on the solver's own cells (the same look at about six times
//   the cost). window.__island.water.ripples() reads it; rippleDecay() drops a stone in the deepest water and
//   reads it until it sleeps; stress() checks it for NaN.
//   The swell's spectrum (round two). `water.swell` comes in at the open edge as a spectrum unless `spectrum: false`:
//   JONSWAP in frequency round the record's period (gamma 3.3), a cos^2s spread round its bearing (s 20), 32 components
//   of equal energy (summing to (Hs / 4)^2) at seeded frequencies, directions and phases, so wave groups come and go
//   and every visit is the same sea. Each is a cosine on the edge's cells only. The crests it gives the edge are as a
//   Gaussian sea's: on Australia over five minutes the highest stands 0.85 Hs over the level (a wave about 1.7 Hs).
//   `spectrum: false` (or ?spectrum=off) gives round one's five fixed components.
//   The breaking gate. `water.breaking: [e0, e1]` (default [0.25, 0.45]; ?breaking=e0,e1 in the lab): a face's wave
//   steepens and breaks where its envelope passes e0 of the still depth and is all bore by e1 (water/reference.ts).
//   Lower numbers start the surf farther out over a shelving bed. The breaking memory (`water.hold`, seconds, default 0
//   = off; Australia's measure at 2; ?hold=s in the lab): a bore that comes from breaking water and still lifts the water as a bore does stays breaking (the
//   gate open at its front, the foam born along it), so broken waves keep their rollers across a terrace behind a
//   bar (Kennedy et al. 2000; Tissier et al. 2012); it lives in T_h's spare channel (a river has none). On Australia
//   from his vantage at 60 s, the white share of the nearshore water 0.40 against 0.22 without (his cover 0.57).
//   The wind sea (water/windsea.ts). From `water.wind` (or `look.wind`): a JONSWAP sea for the wind's speed and
//   fetch, spread round its heading, in three repeating tiles (the largest about 3.5 peak wavelengths, at least 40 m;
//   each next a fifth of it; at Australia's 2.96 m/s 40, 8 and 1.6 m, a sea of Hs 0.24 m peaking at 7.7 m) by an
//   inverse FFT of 256 x 256 in five fragment passes a tile (radix 16), updated at most 70 times a second. It takes
//   the tiling ripples' place at every pixel (slopes, carried by the water's flow, under the gusts; what a pixel's
//   footprint cannot show goes to roughness), lifts the sheet's fine blocks and the cut walls' top, and fades out
//   over still water under 0.3 to 2 m, where the solver's waves break and under foam, so the open sea is moving
//   before the surf takes it. Whitecaps feed the foam field only from about 5 m/s (none at 3; full from 7). Tier 1
//   sheds the finest tile, tier 2 the middle one, tier 3 halves the rate. Measured 8 October 2026 (WebGPU, shared GPU):
//   a full update of three tiles 0.45 ms (0.40 at ?wsn=128). ?windsea=off gives the old ripple texture; ?wind=12,199
//   any wind in the lab; ?wsn=128 smaller tiles. window.__island.water.windsea() reads it, windseaCost() times it,
//   edgeSea() measures the swell the edge is given, surf(x0, x1) the foam's cover out from the waterline.
//   ?manning=n (lab) sets the bed's friction (default 0.025), for weighing what damps the swell over a shelf.
//   ?walls=off (the sea without its cut walls), ?walls=bands (the bands option on any sea, for the check: 0.8 m
//   of ice over dark water under a flat top), ?ground=mesh (the one mesh of round one in place of the patches), ?ground=clay
//   (the patches in step 1's clay), ?lod=<edge px>,<error px>,<quads a patch> (cdlod.ts, TUNE), ?closest=<metres>
//   (the camera may come that close anywhere), ?skirt=full (the cut faces before the lean skirt), ?shadow=drawn
//   (the patches take the shadow where they are drawn), ?mesh=full (with ?ground=mesh, two triangles at every
//   sample, for measuring against the one it draws: longer steps over flat ground, slab.ts, groundIndex).

// ROUND TWO (the contract, landed 8 October 2026 with stubs; docs/photography-run/islands/core-log.md, the plan)
//   The names below are fixed now so the islands can build against them; each is marked by what it does today.
//   ACCEPTED means the engine takes the field and does nothing with it yet: an island may set it now and it
//   starts working when its piece lands, with no change on the island's side. Bearings are compass degrees.
//   camera.limits, camera.close, camera.clearance, camera.horizon, camera.lens, camera.maxElevation
//                         ACCEPTED, UNUSED since round four's free eye (the manual, CAMERA): the eye has no limits.
//   camera.colliders      WORKS for the near plane only (it keeps clear of them); the eye passes through.
//   camera.start          WORKS (round four). The start view as a copied line (the manual, CAMERA).
//   detail                WORKS (on the patches). Finer heights rasters over rectangles (engine format, the slab's
//                         datum, laid over `rect`), fetched when the orbit's centre is inside one and the camera
//                         within `near`, freed past 1.25 near or a quarter of near outside it. Read in place of
//                         the file's (bilinear, blended in over 3 m inside the border, the finest winning; up to
//                         four at once) by the patches, the ground's normal and heightAt. Lab: ?detail=<url>.
//   surface.relief(g)     WORKS (on the patches). See THE GROUND'S MATERIAL; `surface.reliefScale` (default 0.1 m).
//   sky, night, air       WORK. The sky dome, its colours by bearing, the light from it, the haze (the manual,
//                         LIGHT, THE SKY DOME). Lab: ?sky=<name> on an island without one, ?horizon=true|lowered.
//   exposureCheck         WORKS. A sunlit patch of the cover photograph (pixels of its 2200-wide rendition):
//                         node tools/page-checks/exposure.mjs <url> <outDir> [name:x,y,w,h[/x,y,w,h] ...].
//   water.ripples         WORKS. The dispersive ripple layer for the hand and toys (WATER, the ripple layer); on by
//                         default, false turns it off, { damping } sets its base damping a (per second).
//   water.wind            WORKS. The wind sea (WATER, the wind sea): { speed, from, fetch? } at the island's minute;
//                         left out, `look.wind` drives it (fetch: open sea where the sea has an open edge and a swell,
//                         else the slab's longer side).
//   water.swell.spectrum, water.breaking
//                         WORK. The swell as a spectrum at the open edge (default on), and the breaking gate (WATER).
//   water.mirror          WORKS. The still water's mirror (WATER, the mirror), and the still regime (WATER, still
//                         water): a lake's solver sleeps at rest.
//   water.domain, water.openEdges
//                         WORK (round three). The solver's rectangle of the slab and its open sides (WATER, the
//                         domain and its open edges). `water.open` stays as it is when `openEdges` is left out.
//   water.surface0, water.inflow, water.outflow, water.manning
//                         WORK (round three). A river (WATER, the river): a sloping still surface, a discharge in, a
//                         rating out, the bed's friction.
//   descent.path(p, ctx, from)
//                         WORKS (round four). A flight through a model in place of the engine's path (DESCENT, THE
//                         PATH).
//   ctx.view, ctx.onView  WORK. Metres per device pixel at the orbit's centre, the camera's distance, the centre,
//                         the azimuth and elevation (degrees); onView(fn) is called on a drawn frame when the
//                         distance or the centre has moved by 2% or more of the distance, or the azimuth or the
//                         elevation by a degree or more (and once at once), for switching an island's own detail.
//   ctx.sky.at(dir)       WORKS with a sky: a TSL vec3, scene-linear, the dome's colour in a world direction (no
//                         disc). Without one: the drawn sky's horizon colour whatever `dir` is.
//   ctx.sky.haze(pos)     WORKS with a sky: a TSL vec4 for a world position: rgb the light the air adds, a the share
//                         of the surface that comes through (shade = colour * a + rgb). Without one vec4(0, 0, 0, 1).
//   ctx.sky.shown(dir)    WORKS with a sky (null without): the dome as the screen shows it, sRGB 0..255, on the CPU.
//   ctx.sceneDepth        STUB. A TSL float, metres from the camera to the opaque scene at the pixel. Today a far
//                         number (1e9), so a soft edge built on it shows no softening until it lands.
//   ctx.frame.top         WORKS. The page's words band, CSS px: 0 on a lab page; the islands page sets it after each
//                         mount (page/frame.ts). ctx.frame.veil: the sky darkened toward the top edge under the
//                         page's light words (?text=veil); the page's default (?text=ink) chooses dark ink instead.
//   tsl-helpers.ts        WORKS. filteredStep(edge, x), filteredPulse(a, b, x) and filteredPulsePeriodic(a, b, u,
//                         period): a step, a band and a repeated band (windows, boards, tiles) box-filtered over the
//                         pixel's footprint, so a pattern finer than a pixel greys to its mean share instead of
//                         flickering. Give the periodic one the continuous coordinate, never its fract. Build them
//                         outside any If() (the black-pixel hazard), as fwidth must be.
//
import type {
  Color,
  ColorRepresentation,
  DirectionalLight,
  Group,
  HemisphereLight,
  Material,
  Object3D,
  PerspectiveCamera,
  Plane,
  Scene,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import type { CameraRig } from './camera';
import type { IslandGovernor, StartDecision } from './governor';
import type { Heightfield } from './heightfield';

/** The keys of heights.json the engine reads (pipeline/island_heights.py writes more; they are ignored). */
export interface HeightsMeta {
  width: number;
  height: number;
  /** [W, D] in metres. */
  size_m: number[];
  min_m: number;
  max_m: number;
  sea_level_m?: number;
  up_bearing_deg?: number;
  centre?: { lat: number; lon: number };
}

export type DepthScheme = 'auto' | 'reversed' | 'logarithmic' | 'standard';

/** A TSL node (three/tsl). Loosely typed: islands and the engine build them, three checks them. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type TslNode = any;

/** What a layer's `mask`, `wetness` and `direct` are given: the ground at the pixel being drawn. */
export interface GroundInputs {
  /** World position, metres. On a cut face: the point of the ground straight above. */
  position: TslNode;
  /** World y of the ground. */
  height: TslNode;
  /** The ground's own unit normal in the world, before any layer's detail. */
  normal: TslNode;
  /** 0 on level ground, 1 on a vertical wall (1 - normal.y), smoothed over a sample or two so that a rule laid
   *  on it has a clean edge. */
  steep: TslNode;
  /** 0..1 across the slab (x) and along it (z; 0 at the far edge). */
  uv: TslNode;
  /** Metres below the highest ground within about 12 m: 0 on a plateau, a wall's height at its foot. */
  below: TslNode;
  /** How much of the sky this ground sees beyond its own slope, 0..1. */
  sky: TslNode;
  /** Four fields (rgba, each 0..1) of smooth noise fixed to the world, at the rung nearest this wavelength in
   *  metres of 2.5, 11, 45 and 170 (one texture read per rung, shared by everything that asks). */
  noise: (wavelength: number) => TslNode;
}

/** A ramp: 0 at the first value, 1 at the second (either order). */
export type Ramp = [number, number];

export interface GroundBedding {
  /** Metres between partings, and the finer set between them (it fades out under a pixel). */
  thickness: number;
  lamination?: number;
  /** How far the beds wander from level, metres. Default 2. */
  warp?: number;
  /** How strongly the ledges show in the normal, 0..1. Default 0.6. */
  relief?: number;
  /** Metres between vertical joints; 0 for none. Default 6. */
  joints?: number;
  /** Each bed takes a tone between these two multipliers of the layer's tint. Default [0.8, 1.15]. */
  tones?: [ColorRepresentation, ColorRepresentation];
  /** The top of a wall: within `depth` metres of the local top the rock takes this colour. */
  cap?: { depth: number; tint: ColorRepresentation };
  /** The foot: below `height` metres above the datum (ground only, not the cut faces). */
  foot?: { height: number; tint: ColorRepresentation };
  /** Dark streaks down the wall, 0..1. Default 0.3. */
  stain?: number;
}

export interface GroundLayer {
  name: string;
  /** A texture set's folder under /_islands/_textures/. */
  texture: string;
  /** Which maps beside the colour are fetched. Default both. Without `arm` the layer's roughness is `roughness`. */
  normal?: boolean;
  arm?: boolean;
  /** Metres one repeat covers; the coarse scale as a multiple of it (default 4.3; 0 for none); and, for ground
   *  the camera may stand on, a third, smaller repeat in metres that comes in only close to the camera. */
  tile: number;
  coarse?: number;
  close?: number;
  /** The colour the layer averages to (albedo, sRGB). */
  tint: ColorRepresentation;
  /** Slow tonal change across the ground, 0..1 (default 0.12), and a second colour it drifts toward. */
  tone?: number;
  drift?: ColorRepresentation;
  /** Default 0.92, or the set's own roughness map times this when `arm` is fetched. */
  roughness?: number;
  /** Strength of the set's normal map. Default 1. */
  relief?: number;
  /** How strongly the set's own light and dark show in the colour: 1 as scanned (default), less to calm it.
   *  And how much of the set's own change of hue is kept, 0..1 (default 0.25). */
  contrast?: number;
  hue?: number;
  /** Where the layer lies (all that are given are multiplied): by world y, by slope in degrees, by metres
   *  below the local top. The first layer is everywhere. */
  height?: Ramp;
  slope?: Ramp;
  below?: Ramp;
  /** A ragged edge: the ramps are pushed by noise of this wavelength by so many metres (height, below) and
   *  degrees (slope). */
  edge?: { wavelength: number; metres?: number; degrees?: number };
  /** Multiplied into the layer's weight: the island's own raster or rule. */
  mask?: (g: GroundInputs) => TslNode;
  /** 'top' (default) lays the set from above; 'sides' from the side on steep ground and from above on the rest. */
  projection?: 'top' | 'sides';
  bedding?: GroundBedding;
  /** Small sun-catching facets, 0..1 (how many). */
  sparkle?: number;
  /** How wet ground of this layer looks at wetness 1: albedo multiplier (default 0.55) and roughness (default 0.3). */
  wet?: { darken?: number; roughness?: number };
  /** On the cut faces: this layer shows as a band so many metres deep under the surface, in this colour
   *  (default: its tint, a little darker). */
  rind?: { depth: number; tint?: ColorRepresentation };
  /** The rock the cut faces are made of under the rinds. One layer. */
  bedrock?: boolean;
}

export interface GroundSpec {
  /** From the bottom up. */
  layers: GroundLayer[];
  /** 0..1: wet ground. The water step will drive it from its simulation. */
  wetness?: (g: GroundInputs) => TslNode;
  /** Multiplies the sun's light on the ground and the cut faces (a float or a colour node). */
  direct?: (g: GroundInputs) => TslNode;
  /** ROUND FIVE (Australia, builder stand): the island's last word on the ground's colour (not the cut faces'), after
   *  the layers and the wetness: the albedo so far in, the albedo out. `pixel`: the screen derivatives of the world
   *  position (`dx`, `dy`) and the footprint the layers fade by (`foot`, footprint.ts), all taken outside any block.
   *  For a paint that depends on the view, as Australia's heath seen low, which hides the soil between its plants as
   *  the sight line grazes (australia/def.ts; Wyoming's creek ground does the same in its own material). Called once,
   *  outside any If() block; it runs once a pixel, so keep it cheap. */
  albedo?: (g: GroundInputs, albedo: TslNode, pixel: { dx: TslNode; dy: TslNode; foot: TslNode }) => TslNode;
  /** How dark the cut faces' rock is at the slab's base, as a multiplier. Default 0.5. */
  depthShade?: number;
  /** ROUND TWO (works): metres of relief finer than any raster (sand ripples, rock bedding, drifted snow), from the
   *  ground at the point (`g.position`, `g.noise`, ...). On the patches it is laid into the geometry along the normal
   *  near the camera, and its slope bends the shading normal; both fade by the pixel's footprint against
   *  `reliefScale`, so far ground is untouched and nothing crawls (the manual, THE GROUND'S MATERIAL). Keep it
   *  continuous and cheap: it runs once a vertex and once a pixel. */
  relief?: (g: GroundInputs) => TslNode;
  /** The shortest wavelength in `relief`, metres. Default 0.1. The geometry takes the relief where a quad is a
   *  small share of it; the normal while it spans eight pixels or more (gone by four). */
  reliefScale?: number;
  /** Where `relief` can be other than zero: a boolean node from what the ground has already read (its height, a
   *  layer's mask), and cheap. The pixel's relief is worked out only there (and only while the pixel is finer than a
   *  quarter of `reliefScale`) and is zero elsewhere; its slope comes from screen derivatives taken outside that
   *  branch, so the relief must reach zero smoothly at the region's edge. Unset: everywhere. (October 9: Australia's
   *  sand relief, five gradient noises a pixel, was 2.4 ms of its closest view's 14.5, nearly all of it on the seabed
   *  and the stacks, where it is zero.) */
  reliefWhere?: (g: GroundInputs) => TslNode;
}

/** The engine's ground material, built from a GroundSpec (ground.ts). */
export interface GroundSurface {
  /** For the ground mesh. */
  material: Material;
  /** For the cut faces (the skirt's attributes are in the manual). */
  faces: Material;
  /** Megabytes of texture files fetched for it. */
  megabytes: number;
}

/** An island's sea (the manual, WATER). Data only. */
export interface WaterSpec {
  /** The still level, world metres (the tide of the island's record). */
  level: number;
  /** Cells across (x) and along (z); they must be square. Default 768 across and the rows that keeps them
   *  square (512 on a 3:2 slab). */
  grid?: [number, number];
  /** The swell of the island's record: significant height in metres, period in seconds, and the compass
   *  bearing it comes from. Left out: a still sea. */
  swell?: { height: number; period: number; from: number; spectrum?: false | WaterSwellSpectrum };
  /** The breaking gate (water/reference.ts THE GATE): a face's wave starts to break where its envelope stands e0
   *  of the still depth over the tide level and is all bore by e1. Default [0.25, 0.45]. The lab's
   *  ?breaking=e0,e1 overrides it. */
  breaking?: [number, number];
  /** The breaking memory (water/reference.ts THE BREAKING MEMORY), the seconds over which it fades: a bore that
   *  arrives from breaking water and still lifts the water as a bore does keeps breaking (the gate open at its front,
   *  the foam born along it), so broken waves keep their rollers across a terrace behind a bar, where their crests
   *  stand only 0.15 of the depth. 2 is gone before the next wave. Default 0 (off: on the reference's full-bay swell test the memory still unsettles the
   *  deep water, reference.ts THE BREAKING MEMORY). ?hold=s in the lab. */
  hold?: number;
  /** The edge that is open sea, or null for a closed tank (round one's; `openEdges` takes any side). Default '+z'. */
  open?: '+z' | null;
  /** Whether the swell is on from the first frame. Default true. */
  forcing?: boolean;
  /** The cut walls where the slab's faces pass through the water (the manual, WATER). Default: walls coloured
   *  by depth below the moving surface. false: none. */
  walls?: WaterWalls | false;
  /** How the water looks (water/surface.ts). Left out: a clear temperate sea under a light breeze. */
  look?: WaterLook;
  /** The pointer on the water (the manual, WATER): a pointer passing over leaves a wake where `wake` is named (on
   *  Australia only, by Jack's ruling of 9 October 2026); left out, no wake. A click drops no stone on any island
   *  (dropped by him the same day); `stone` now shapes only `checks.poke`'s stone. false: neither. */
  pointer?: WaterPointer | false;
  /** ROUND TWO (works): the record's wind at the island's minute (m/s, the compass bearing it blows from, fetch in
   *  metres): the wind sea's spectrum (water/windsea.ts; the manual, WATER). Left out: `look.wind`, and a fetch of
   *  100 km on an open sea with a swell, else the slab's longer side. */
  wind?: { speed: number; from: number; fetch?: number };
  /** ROUND TWO (works): the dispersive ripple layer for the pointer, stones and toys (the manual, WATER). Default on;
   *  false: off (the solver takes all of the hand). `damping`: its base damping a, per second (default 0.45). */
  ripples?: boolean | { damping?: number };
  /** ROUND TWO (works): a true reflection on still water: the scene drawn again as the water gives it back, read
   *  through the surface's own slopes (the manual, WATER, the mirror). true for the defaults. Left out: the sky alone. */
  mirror?: boolean | WaterMirror;
  /** ROUND THREE (works): the solver's rectangle of the slab, world metres x0, z0, x1, z1 (default the whole slab);
   *  `grid` is then over it. A side inside the slab must lie on dry ground (the manual, WATER, the domain). */
  domain?: [number, number, number, number];
  /** ROUND THREE (works): the domain's open sides, each forced with the swell and backed by a sponge (default:
   *  `open`). */
  openEdges?: ('+x' | '-x' | '+z' | '-z')[];
  /** ROUND NINE: the sea as a box (after Jack's image of it, October 15): the surface and the cut walls stand
   *  to the slab's edge from every eye, the open sides' fade under a dome left out (the manual, WATER, the open
   *  sides), so a low view sees the water's side where the slab cuts it. Default false. Lab: ?waterbox=0 the fade
   *  as before on an island that sets it, ?waterbox=1 the box on any island. */
  box?: boolean;
  /** OCTOBER 29: the sea runs on past the slab to the horizon (the manual, WATER, the open sides; surface.ts FAR):
   *  water in the surface's own terms round the domain, over the open sides' last metres and past them out to the
   *  horizon, so nothing shows where the slab's sea ends. Under a dome only. Default false. Lab: ?farsea=0 as
   *  before, ?farsea=1 on any island with a dome. */
  far?: boolean;
  /** DECEMBER 2 (film review #467): the sea past the slab: a seabed carried on from its edge, the solver's domain run
   *  out over it (`domain` may then leave the slab on its sea sides), the far sheet taking the swell and that bed
   *  (water/past.ts; `far` islands only, WebGPU only). Left out: none of it, not a node of it in any shader. */
  past?: import('./water/past').WaterPast;
  /** ROUND THREE (works): a river's first state and still surface (the manual, WATER, the river): a heights raster
   *  (pipeline/island_heights.py's format: `url` its json, the bin named in it beside it) whose samples lie on the
   *  border of `rect` (world x0, z0, x1, z1; default `domain`), column i along x, row j along z. A cell is wet at it
   *  where it stands 2 cm or more over the bed, else dry. With it, `level` is only the camera's floor over the water,
   *  the wind sea's land and the mirror's plane: give the river's highest still water (where it comes in). */
  surface0?: { url: string; rect?: [number, number, number, number] };
  /** ROUND THREE (works): a discharge in through one side of the domain, m3/s, over `span` or `threads` (world metres
   *  along the side: z for '+x' and '-x', x for '+z' and '-z'; default the whole side), shared among the side's wet
   *  cells by conveyance (still depth^(5/3) under `surface0`). */
  inflow?: { edge: '+x' | '-x' | '+z' | '-z'; discharge: number; span?: [number, number]; threads?: [number, number][] };
  /** ROUND THREE (works): the water out through one side, over `span` (as the inflow's; default the whole side): a
   *  rating q = c h^(5/3) a metre of the side from the edge cell's own depth. c is calibrated so that `surface0`'s
   *  depths there pass `discharge` (default the inflow's: the stage held at surface0, no drawdown); with neither,
   *  normal depth, c = sqrt(slope) / manning. */
  outflow?: { edge: '+x' | '-x' | '+z' | '-z'; span?: [number, number]; discharge?: number; slope?: number };
  /** ROUND THREE (works): Manning's n of the bed, s m^-1/3 (the scheme's friction, implicit; still water has none).
   *  Default 0.025 (sand); the lab's ?manning=n overrides it. */
  manning?: number;
}

/** `water.mirror` as data (the manual, WATER, the mirror). */
export interface WaterMirror {
  /** The target's size as a share of the drawing buffer's (which the governor's tiers already scale). Default 1:
   *  the reflection at the window's own pixels. */
  scale?: number;
  /** Degrees: the shallowest angle down to the water in the window under which all of the reflection is drawn, and
   *  over which none is (and it costs nothing). Default [28, 40]. */
  fade?: [number, number];
  /** Layers kept out of the reflection (2 to 31): put a heavy object on one with `object.layers.set(k)`; the
   *  engine shows that layer to the scene's camera. Default none. */
  leaveOut?: number[];
  /** MSAA samples of the reflection's target. Default 4 (0 for none). */
  samples?: number;
}

/** The swell at the open edge as a spectrum (the default; `spectrum: false` keeps round one's five fixed components):
 *  JONSWAP in frequency round the record's period, a cos^2s spread round its bearing (no component more than 70
 *  degrees off straight in), equal energies summing to (Hs / 4)^2, seeded phases (every visit the same sea). */
export interface WaterSwellSpectrum {
  /** Default 32 (each a cosine on the edge's cells only). */
  components?: number;
  /** JONSWAP's peak enhancement. Default 3.3. */
  gamma?: number;
  /** s in cos^2s(theta / 2). Default 20 (about 17 degrees either side). */
  spread?: number;
  seed?: number;
}

/** The sea's two answers to the pointer. Lengths in metres; the defaults are for a slab `W` metres wide. */
export interface WaterPointer {
  /** A click on the water. `radius`: where the dip it makes comes back up to the old level (default W / 110,
   *  8 m on a 900 m slab, and never under three cells). `depth`: the dip at its centre (default 0.36 radius).
   *  `every`: the least time between two stones, seconds of the sea's time (default 0.12; clicks inside it are
   *  dropped). */
  stone?: boolean | { radius?: number; depth?: number; every?: number };
  /** A pointer passing over the water. `radius`: the sigma of the push's footprint across the path (default
   *  W / 225, 4 m on a 900 m slab, and never under two cells). `speed`: the push a full pass gives the water,
   *  m/s (default 1.5). `full`: the pointer speed at which the push reaches that, world m/s (default W / 12
   *  a second); under it the push is in proportion, over it capped. */
  wake?: boolean | { radius?: number; speed?: number; full?: number };
}

/** The look of an island's water: data for water/surface.ts, whose head says what each number does. */
export interface WaterLook {
  /** What the water takes from light passing through it, per metre of path, for red, green and blue
   *  (Beer-Lambert: a path of L metres passes exp(-absorption * L)). Default [0.5, 0.16, 0.09]. */
  absorption?: [number, number, number];
  /** What the water scatters out of the picture of what lies behind it, per metre of path (grey): the bed's picture
   *  and the cut walls' view fade by exp(-(absorption + scattering) L), and the column's own colour (`deep`) takes
   *  their place, so a bed that rises a metre or two under deep water does not show as a pale patch. Default 0
   *  (absorption alone). ?scattering=b in the lab (with ?absorption=r,g,b and ?deep=rrggbb, to fit a photograph). */
  scattering?: number;
  /** The near ripples (2.5 to 45 cm, baked fields) and the caustic net they focus on the bed (round six, the clear
   *  shallows). Default: on where the look scatters (`scattering` > 0: a clear sea whose bed shows), off elsewhere;
   *  ?near=on or ?near=off in the lab. */
  near?: boolean;
  /** What a column too deep to show its bed sends back, as an albedo under the island's light (sRGB). Default 0x2f5b8a. */
  deep?: ColorRepresentation;
  /** How much brighter the column's own light is a metre above the still level (and darker below it). Default 0.3. */
  crest?: number;
  /** The wind the ripples run before: m/s, and the compass bearing it comes from. Default 3 m/s from 0. */
  wind?: { speed: number; from: number };
  /** The wind ripples: their rms slope (Cox and Munk 1954: the mean square slope is 0.003 + 0.00512 U; default
   *  0.13), and the two repeats they are laid at, metres (default [23, 5.3]). */
  ripple?: { slope?: number; tiles?: [number, number] };
  /** How far the bed's picture is bent by the surface, 1 as water does (only where the copy route draws). Default 1. */
  refraction?: number;
  /** Foam's colour, as an albedo (sRGB). Default 0xeef1ee. */
  foam?: ColorRepresentation;
  /** The foam field (water/foam.ts). */
  foaming?: WaterFoaming;
  /** The net foam thins into: the repeats in metres of its three sizes under the broad one (72 m), coarse to
   *  fine (default [32, 11, 3.6]; a hole is a fiftieth to a twelfth of a repeat across, and the first size is
   *  drawn out along the water's way; lower tiers shed the third), and how far a broad noise bends the
   *  pattern, metres (default 0.7; much more folds it like marbled paper). */
  lace?: { tiles?: [number, number, number]; warp?: number };
  /** Water that foam lies on or has just left: what its bubbles send back, as an albedo (sRGB). Default 0xa9d2d0. */
  milk?: ColorRepresentation;
  /** SHORE: the roughness (GGX alpha squared) of water a few millimetres deep, gone by 3 cm (surface.ts THIN_ROUGH,
   *  the default 0.12): a swash's film over sand is a sheen, not a sheet of sky. A still lake that meets a bank, not
   *  a beach, gives 0: there the rough edge drew its mirror's streak and lifted ray off the bank's reflection and
   *  onto the sky, a blue hairline along every waterline (High places, November 6). */
  thinRough?: number;
  /** The island's own slopes on the surface (a boat's wake): given the world (x, z), a node of
   *  vec3(dh/dx, dh/dz, white), white 0 to 1. The island owns its uniforms. Called once per surface pixel, in the
   *  light pass only (outside any If); the slopes join the swell's and the ripples' before the mirror, the sky,
   *  the glint and the specular antialiasing see them. White is kept beside them for the foam. Absent, nothing
   *  is built. */
  slopes?: (xz: TslNode) => TslNode;
  /** The light's draw at a share of the scene pass's pixels along each side (water/surface.ts, HALF): drawn into a
   *  target of its own before the scene's pass and laid over the frame in that pass by a cheap draw of the same sheet,
   *  so the land's edges and the veil stay at full resolution under MSAA. Absent or 0: drawn in the scene's pass as
   *  before. Only with the foam folded into the light (the default) and the `through` route. While the governor draws
   *  the scene pass smaller, the share grows to keep the pixels it has at full scale, up to the pass's own (FLOORED). */
  half?: number;
  /** The wind sea's tiles read at a pixel only where its footprint keeps some of them (water/windsea.ts, pixel's
   *  `lean`): the same picture, fewer reads. Default off. */
  lean?: boolean;
}

/** How an island's water foams (water/foam.ts, whose head says what each does). */
export interface WaterFoaming {
  /** Seconds foam lasts (to 1/e): in the surf and the swash, and over water deeper than 5 m. Default [6, 3]. */
  life?: [number, number];
  /** Foam a second from a breaking front, from water striking a wall, and at the swash's moving edge.
   *  Defaults 3, 2.5, 0.9 (1 fills a cell in a second). */
  breaking?: number;
  impact?: number;
  swash?: number;
  /** Seconds the wetness memory lasts after the water has gone (to 1/e). Default 45. */
  drying?: number;
  /** Foam from the surf's own dissipation (water/foam.ts, DISSIPATION): born on every bore's front where the gate
   *  has the swell breaking, th (r / h) q^2 a second times this (r / h: how fast the front lifts the water over its
   *  depth; q: the bore's height over the depth), so a passing bore of height H in depth h leaves about this times
   *  (H / h)^3 behind it. Default 3. */
  dissipation?: number;
  /** How much of a breaking face's speed the white water on it rides at (water/foam.ts, ROLLER): 0 leaves foam to
   *  the water's own velocity; default 0.9 (a bore carries its foam in across a trough where nothing is born). */
  roller?: number;
  /** RISE (water/foam.ts): foam born a metre the water rises where a front breaks or strikes a wall, in place of the
   *  rates `breaking`, `dissipation` and `impact` (foam a second while the measure stands high), so a wave makes its
   *  white once, by its height, however long the water stands against a cliff or on a ledge. Default none (the
   *  rates). Sand to sea's cliff foot: a standing wave on its ledge held the rates on for most of every wave. */
  rise?: number;
  /** Where the surf's foam sources are read (water/foam.ts, WARP): `metres` off (rms), along a smooth displacement
   *  of waves `size` metres long in the middle (default 25), so a breaking stretch's front and its trail's sides
   *  curve where they would run in ruled lines. Default none (read where they are). */
  warp?: { metres: number; size?: number };
  /** The milky film (water/foam.ts, FILM): water clouded by bubbles and stirred sand between the bores. `life`
   *  seconds (to 1/e, default 25); `fill` how fast foam clouds the water under it, a second (default 0.4); `stir`
   *  how much film the dissipation makes, as `dissipation` makes foam (default 0.4); `sand` how fast the waves'
   *  stirring of the bed clouds the water inside the surf zone, a second (default 0.06); `spread` its mixing, m2/s
   *  (default 3); `cloud` how much of the water's own colour and of the bed a full film hides, its light the deep colour a little paled toward `milk` (default 0.6). */
  film?: { life?: number; fill?: number; stir?: number; sand?: number; spread?: number; cloud?: number };
}

/** One band of a water wall, from the top down. */
export interface WaterBand {
  /** Metres. The last band runs on to the bed whatever this says. */
  thickness: number;
  /** Albedo, sRGB. */
  color: ColorRepresentation;
  /** 0..1. Default 0.92. */
  opacity?: number;
  /** Metres over which this band runs into the next. Default 0: a clean line. */
  blend?: number;
}

/** How an island's water walls differ from the default (water/walls.ts). */
export interface WaterWalls {
  /** Drawn in place of the depth gradient. */
  bands?: WaterBand[];
  /** The wall's top is the still level, not the moving surface (ice over a lake). Default false. */
  flat?: boolean;
  /** The bright line along the top edge. Default true. */
  rim?: boolean;
}

/** What `ctx.water.readback()` resolves with: the solver's textures as they stand, rows in cell order. */
export interface WaterReadback {
  nx: number;
  ny: number;
  /** The cell's side, metres. */
  cell: number;
  /** Solver seconds. */
  time: number;
  /** One float a cell: the bed at its centre, world metres. */
  bed: Float32Array;
  /** Four floats a cell: eta, env, brk, spare. */
  surface: Float32Array;
  /** Four floats a cell: u, v, qx, qy. */
  velocity: Float32Array;
}

/** `ctx.water` (the manual, WATER). */
export interface IslandWater {
  /** T_h, T_v and BED as texture nodes that follow the solver: read a cell with `.load(ivec2(i, j))`. */
  surface: TslNode;
  velocity: TslNode;
  bed: TslNode;
  /** The foam field, a texture node that follows its own ping-pong: (foam, wet, ox, oz) of a cell (the manual). */
  foam: TslNode;
  /** The foam field at a world (x, z) node (a vec2), between the four cell centres round it. */
  foamAt: (xz: TslNode) => TslNode;
  /** As foamAt, but .y, the wetness memory, at the pixel of a ground of height `ground` there: 1 as far as the
   *  water's own edge (the surface's level at the pixel against `ground`), and past it the memory of the cells the
   *  water has left, so a ground's wet band and film follow the water's edge and not the cells (round six). */
  shoreAt: (xz: TslNode, ground: TslNode) => TslNode;
  /** The two edges shoreAt's memory is cut from, at the pixel of a ground of height `ground`: (the water's depth there,
   *  the height of its high-water mark of the last moments over the ground), metres, very negative far from any water;
   *  one read, no derivatives. For a ground that averages them over its pixel itself (water/surface.ts FOOTPRINT). */
  shoreEdgeAt: (xz: TslNode, ground: TslNode) => TslNode;
  /** [nx, ny]. */
  grid: [number, number];
  /** The cell's side, metres. */
  cell: number;
  /** The domain's -x, -z corner, world metres (round three, `water.domain`): cell (i, j) has its centre at
   *  x = origin[0] + (i + 0.5) cell, z = origin[1] + (j + 0.5) cell. Without a domain, -W / 2 and -D / 2. */
  origin: [number, number];
  /** The still level, world metres. */
  level: number;
  /** Solver seconds (island time, in steps of 1/120 s). */
  readonly time: number;
  /** The swell on or off, faded over 20 s. */
  setForcing: (on: boolean) => void;
  /** Raise (or with a negative amplitude, lower) the water in a Gaussian patch: sigma = radius, metres. The
   *  envelope is raised with it. */
  disturb: (x: number, z: number, radius: number, amplitude: number) => void;
  /** Drop a stone at (x, z): a dip of `depth` metres out to `radius` with a raised rim round it, the water
   *  moved and none made (the manual, WATER). Defaults: the island's stone. False if nothing was dropped (dry
   *  ground there, a still tier, or inside the stone's `every`). */
  stone: (x: number, z: number, radius?: number, depth?: number) => boolean;
  /** Push the water along the straight path from (x0, z0) to (x1, z1) as a pointer passing at `speed` world
   *  m/s would (one frame's piece of a wake; pieces laid end to end make one smooth path). */
  push: (x0: number, z0: number, x1: number, z1: number, speed: number) => void;
  readback: () => Promise<WaterReadback>;
  /** The sea's hand-over to what stands behind the slab, 0 to 1 (the manual, WATER, the hand-over; set `.value`
   *  every frame it changes): 0 the sea as it is; 1 the surface, its foam and the cut walls drawn as `backdrop`
   *  along each pixel's ray, so the slab's sea and its square edge go into what surrounds them. */
  readonly toBackdrop: { value: number };
  /** How much of the open sides' fade stands, 0 to 1 (1 by default; set `.value`): under a dome the slab's water
   *  goes to the dome's colour over its last metres before an open side. An island drawing its own water past that
   *  side takes it down while its water stands (backdrop.ts). */
  readonly openFade: { value: number };
  /** How much of the air (ctx.sky.haze) the far sea (`far`) lays over itself, 0 to 1 (1 by default; set `.value`):
   *  it lays the air itself, not through the scene's fogNode, so an island that takes its haze away as its own dusk
   *  comes in (Sand to sea's descent) takes this with it, or the far sea keeps a pale day band at the horizon. */
  readonly farAir: { value: number };
  /** The sea runs on past the slab to the horizon (`water.far`): an island drawing its own sea round the slab (a
   *  dusk's) leaves it under the horizon to this one, which goes over to `backdrop` with the slab's sea. */
  readonly far: boolean;
  /** Where the far sea lies (null without one): 1 at a world (x, z) on the level, or past a land cut's line (Jack's
   *  `?seacut=`, backdrop.ts) none or less of it; for an island drawing its own sea there (a dusk's). */
  readonly farMask: ((xz: TslNode) => TslNode) | null;
  /** What the sea goes over to: null (the default) for what the engine draws behind the slab (the dome along
   *  the ray, ctx.sky.at, or with none the void at that pixel); or, for an island that draws its own sky over
   *  that, a function from the engine's node to what its window shows there (scene-linear rgb, read in the
   *  water's fragment stage), e.g. `(behind) => mix(behind, dusk, domeIn)`. Set in `build`, before the first frame. */
  backdrop: ((behind: TslNode) => TslNode) | null;
  /** The sky the water mirrors: null (the default) for the engine's (the dome along the mirror ray, ctx.sky.at, or
   *  the island's drawn sky), or, for an island that draws its own sky over that, a function from the engine's node
   *  and the mirror ray (world, pointing up) to the sky it shows there (scene-linear rgb), e.g. `(day, dir) =>
   *  mix(day, dusk(dir), domeIn)`, so the sea keeps its waves under that sky instead of being handed over to a flat
   *  colour. Set in `build`, before the first frame. */
  mirrorSky: ((day: TslNode, dir: TslNode) => TslNode) | null;
}

export interface IslandDef {
  /** The island's name, as in its folder. */
  id: string;
  /** The engine's heightfield: the url of heights.bin and heights.json parsed. */
  heights?: { bin: string; meta: HeightsMeta };
  /** For an island with its own ground and no heights file: the slab's size and relief, and where it is. */
  extent?: {
    /** [W, D] in metres. */
    size: [number, number];
    /** Lowest and highest ground in file metres (before the datum is taken off). */
    min: number;
    max: number;
    lat?: number;
    lon?: number;
    upBearingDeg?: number;
  };
  /** Metres subtracted from the file's heights so that world y = 0 is the island's reference level. Default: sea_level_m, else 0. */
  datum?: number;
  /** The real sun for an instant. Left out: the island drives `ctx.sun` itself. */
  sun?: { utc: string; color?: ColorRepresentation; intensity?: number };
  light?: {
    /** Tone-mapping exposure. Default 1. */
    exposure?: number;
    /** The tone curve: 'aces' (default; a film's shoulder, bright colour bleaches toward white) or 'neutral'
     *  (Khronos PBR Neutral: hue and saturation kept until 0.76, then a roll-off; for ground whose colour is
     *  the subject, as bright sand is). The void comes out the same under either. */
    tone?: 'aces' | 'neutral';
    /** The sky fill (a HemisphereLight). Defaults are a clear day's; with `sky`, intensity defaults to 0. */
    fill?: { sky?: ColorRepresentation; ground?: ColorRepresentation; intensity?: number };
    /** A drawn sky as the scene's environment: ambient light and reflections for every material. Colours are
     *  linear-light radiances as sRGB hex times `intensity` (default 1); `glow` is how much brighter the sky is
     *  round the sun (default 0.6); `ground` is what the lower half gives back (the bounce off sand, snow). */
    sky?: { zenith?: ColorRepresentation; horizon?: ColorRepresentation; ground?: ColorRepresentation; intensity?: number; glow?: number };
    /** The near shadow maps (light.ts, the head): false leaves the island on the slab's map alone, as ?near=off does
     *  (round five: Abisko's ground read every near map as shadowed, black in close views; its key is the soft
     *  aurora, which the slab's map holds). Default true. */
    near?: boolean;
  };
  camera?: {
    /** ROUND FOUR (works): the start view as one line, as the C key copies it (`abisko 12.30,4.50,-6.70 h123.4 p-12.0
     *  f32`: the island, the eye in world metres, heading, pitch and the vertical field of view in degrees). Given,
     *  it is where the eye opens and `azimuth`, `elevation`, `distance`, `zoom` and `target` are not read for it;
     *  `?eye=<line>` overrides it. */
    start?: string;
    /** Vertical field of view, degrees (a line's `f` overrides it). Default 32. On a window wider than 12:5 the eye
     *  draws it narrower, so its view across holds at 12:5's (widest.ts, THE WIDEST VIEW). */
    fov?: number;
    /** Without `start`, the opening pose as the old orbit's: degrees, and metres from the target. Default distance:
     *  the slab fills the window. */
    azimuth?: number;
    elevation?: number;
    distance?: number;
    /** The opening distance as a share of the fitted one (0.8 opens nearer). Ignored when `distance` is given. Default 1. */
    zoom?: number;
    /** ACCEPTED, UNUSED since the free eye (round four): the old orbit's limits. `maxDistance` (default 1.7 of the
     *  opening distance) still sets the far plane's floor. */
    minElevation?: number;
    maxElevation?: number;
    minDistance?: number;
    maxDistance?: number;
    /** Seconds for one turn of the spawn's orbit (the eye turning about the point at the window's centre from the
     *  start view until the first input); 0 for none. Default 150. */
    driftPeriod?: number;
    /** The old orbit's centre: with the opening pose, the point the eye looks at (and setView turns about until the
     *  hand moves the eye). Default: the slab's centre, a little under its mean top. */
    target?: [number, number, number];
    /** `far` is the far plane's floor (it follows the eye farther out); `near` is the near plane's ceiling (it follows
     *  the eye's distance from the ground, the colliders and what is drawn ahead). Defaults come from the slab's size. */
    near?: number;
    far?: number;
    /** ACCEPTED, UNUSED since the free eye (round four; Jack: no limit to the zoom, nothing forcing the camera up):
     *  the old orbit's closest distance and lowest elevation by place. Islands may keep setting it. */
    limits?: (x: number, z: number) => { minDistance?: number; minElevation?: number };
    /** ACCEPTED, UNUSED since the free eye: the old orbit's close-range elevation. */
    close?: { distance: number; minElevation: number };
    /** Since the free eye only the near plane reads these (it keeps NEAR_SHARE of the distance to them); the eye
     *  passes through (Jack accepted that). */
    colliders?: CameraCollider[];
    /** ACCEPTED, UNUSED since the free eye: the old orbit's clearance over the ground. */
    clearance?: number;
    /** ACCEPTED, UNUSED since the free eye (its lens is fixed, with no shift): the old orbit's held horizon line. */
    horizon?: { below: number; top: number; angle?: number; band?: number };
    /** ACCEPTED, UNUSED since the free eye (its lens is fixed): the old orbit's field of view by elevation and distance. */
    lens?: (elevation: number, distance: number) => number;
  };
  /** Default 'auto': reversed-z where the backend has it. All islands on a page should agree (one renderer). */
  depth?: DepthScheme;
  /** The antialias at the full look (renderer.ts, the antialias and COVERAGE). Default 'msaa': four samples a
   *  pixel, alpha to coverage live. 'smaa' or 'fxaa': one sample a pixel and the edges smoothed after the tone
   *  curve, the coverage of alpha-to-coverage materials cut at the middle of their ramps. 'none' is for measuring.
   *  Measured October 9 at 4000 x 2400 (tier 0; ms of GPU against none, provisional, other Chromes on the GPU):
   *  MSAA 0.1 to 2.6 (most where alpha-to-coverage foliage fills the window: Wyoming's sage at 30 m 2.6, Abisko's
   *  trees 1.7; least on Holy Cities' square and High places' closest, 0.1 to 0.2), SMAA 0.6 to 1.2 whatever the
   *  view, FXAA 0 to 0.5 but softer texture (it blurs the sage's leaves). So SMAA pays only where MSAA is dear. */
  antialias?: 'msaa' | 'smaa' | 'fxaa' | 'none';
  /** The governor's antialias step (governor.ts): under MSAA, when frames are slow at full pixels, MSAA is given
   *  up for this before any pixel is. Default none (no step): it pays only on views where MSAA is dear, and
   *  changing it makes the scene pass's shaders again on the main thread (0.1 s on Wyoming, 1.3 s on Abisko), so
   *  it is offered only where the reveal built its shaders in under 0.4 s. */
  antialiasStep?: 'smaa' | 'fxaa';
  /** The void behind the island as shown: the window's centre and its corners. Default: slate, 30,34,40 to 9,11,14. */
  void?: { centre?: ColorRepresentation; corner?: ColorRepresentation };
  slab?: {
    /** How far below the datum the flat base lies, metres. Default: 8% of the slab's width. */
    baseDepth?: number;
    /** The plinth: how far it stands out beyond the slab and how thick it is, metres; false for none. Default 2.2%
     *  and 1.2% of the slab's width, so a large slab sets its own in metres (Abisko's 700 m cut). */
    plinth?: { margin?: number; thickness?: number } | false;
    /** Where the island draws its own ground (`ground` with a border height), metres between the cut faces' columns.
     *  Default: the longer side over 1024 (68 cm at 700 m); never finer than the longer side over 16384. */
    faceStep?: number;
    /** How far above the highest ground the island's own meshes reach, metres (a dome, trees), so the shadow map takes them in. Default 0. */
    headroom?: number;
    /** The island's own material for the cut faces (the skirt's attributes are in the manual, THE GROUND'S MATERIAL). */
    cutMaterial?: (ctx: IslandContext) => Material | Promise<Material>;
  };
  /** The island's own material on the engine's heightfield mesh (which then has `normal` and `uv`). */
  groundMaterial?: (ctx: IslandContext) => Material | Promise<Material>;
  /** The ground's material and the cut faces' (ground.ts). Left out: step 1's clay and plain earth. */
  surface?: GroundSpec | ((ctx: IslandContext) => GroundSpec | Promise<GroundSpec>);
  /** The island's own ground in place of the engine's heightfield mesh. */
  ground?: (ctx: IslandContext) => Object3D | Promise<Object3D>;
  /** World y of the ground on the slab's border, for the skirts, when `ground` is given. Default: the heightfield. */
  borderHeight?: (x: number, z: number) => number;
  /** The island's sea: a shallow-water solver over the ground, and its surface (the manual, WATER). */
  water?: WaterSpec;
  /** Where an island adds its own meshes, sky and lights (to `ctx.world`), and its frame hooks. */
  build?: (ctx: IslandContext) => void | Promise<void>;
  /** The door: where he stood for the cover photograph, and the cover that closes over the arrival (the manual, DESCENT). */
  descent?: IslandDescent;
  /** ROUND FIVE: the islands page's words for this island where the def's own choice differs from page/words.ts (an
   *  island whose variant is picked at load, e.g. Sand to sea's `?extent=`): `glance` replaces its glance line,
   *  `prompt` its toy's prompt (null: none). Read by page/page.ts as soon as the def has loaded, before it mounts. */
  words?: { glance?: string; prompt?: string | null };
  /** ROUND TWO (accepted): finer heights rasters over rectangles of the slab, loaded as the camera comes near. */
  detail?: DetailWindow[];
  /** ROUND TWO (accepted): the sky dome (call 33), or 'night' for an island that draws its own sky (Abisko). */
  sky?: IslandSky | 'night';
  /** ROUND TWO (accepted): with `sky: 'night'`, the dome's and the haze's two colours as shown. */
  night?: { zenith: ColorRepresentation; horizon: ColorRepresentation };
  /** ROUND TWO (accepted): the air between the camera and the ground. */
  air?: IslandAir;
  /** ROUND TWO (accepted): for the exposure check, a rectangle of the cover photograph (photo pixels: x, y, w, h)
   *  showing sunlit ground; the check renders from the descent's vantage and compares. `photo` is its id. */
  exposureCheck?: { photo: string; patch: [number, number, number, number] };
}

/** ROUND TWO: a volume the camera never enters (world metres): a box by its min and max corners, a sphere by its
 *  centre and radius, or an object by its world bounding box (read once after `build`). */
export type CameraCollider =
  | { box: [number, number, number, number, number, number] }
  | { sphere: [number, number, number, number] }
  | { object: Object3D };

/** ROUND TWO: a finer heights raster over a rectangle (world metres x0, z0, x1, z1), in the engine's format and datum,
 *  loaded when the camera comes within `near` metres. */
export interface DetailWindow {
  name: string;
  rect: [number, number, number, number];
  bin: string;
  meta: HeightsMeta;
  near: number;
}

/** ROUND TWO: the sky. Hues by direction from pipeline/island_sky.py (`map`, a small equirectangular sRGB image with
 *  north at its centre), or a colour band per compass bearing (`stops`), over a physical sky for the sun's hour. */
export interface IslandSky {
  map?: string;
  stops?: { bearing: number; zenith: ColorRepresentation; horizon: ColorRepresentation; below: ColorRepresentation; nadir: ColorRepresentation }[];
  /** Jack's choice: 'true' (default) or 'lowered' (the photograph's whole gradient behind the island). */
  horizon?: 'true' | 'lowered';
  /** How much of the physical sky's brightness round the sun shows through the hues, 0 to 1. Default 0.6. */
  sunGlow?: number;
}

/** ROUND TWO: the air. `visibility` in metres (the meteorological range); `mist` a low layer: its top (world y),
 *  density per metre and colour. */
export interface IslandAir {
  visibility: number;
  mist?: { top: number; density: number; colour?: ColorRepresentation };
}

/** ROUND TWO: what the camera reaches (ctx.view). */
export interface IslandView {
  /** World metres a device pixel covers at the orbit's centre (or the point looked at, off the orbit). */
  metresPerPixel: number;
  /** The camera's distance from that point, metres. */
  distance: number;
  centre: Vector3;
  /** The orbit's azimuth and elevation, degrees (off the orbit: the line of sight's). */
  azimuth: number;
  elevation: number;
}

export interface IslandDescent {
  /** The camera at the end, world metres. With `eye`, y is ignored. */
  position: [number, number, number];
  /** Metres above the ground at (x, z) for the camera to stand, in place of `position`'s y. */
  eye?: number;
  /** The point it looks at. */
  target: [number, number, number];
  /** Vertical field of view at the end, degrees. Default: the orbit's. */
  fov?: number;
  /** Degrees about the line of sight (the manual, CAMERA). Default 0. */
  roll?: number;
  /** How long the flight takes. Default 3.5. */
  seconds?: number;
  /** What the whole window is at progress 1, as shown: '#rrggbb'. The engine lays it over the canvas there and
   *  the room opens under it. Left out: no layer, and the room opens as it always does. */
  colour?: string;
  /** Called on every frame of a descent with progress 0 to 1, and once at mount with 0 (build the cover there). */
  cover?: (progress: number, ctx: IslandContext) => void;
  /** ROUND THREE (works): how the arrival ends (the manual, DESCENT, THE CUT, THE DISSOLVE). 'cut': registered to his
   *  photograph, then the photograph; 'cover': the cover closes to `colour`; 'dissolve' (December 7): `cover` is
   *  called as on a cover (the island's light and camera) and the arrival ends on his photograph by the dissolve.
   *  Default: 'cover' with both `cover` and `colour`, else 'cut'. ?arrival=cut|cover|dissolve overrides it. */
  arrival?: 'cut' | 'cover' | 'dissolve';
  /** ROUND THREE (works): the photograph a cut lands on and his camera for it. `id`: /photos/<id>/. `size`: [w, h] of
   *  the rendition `k` and `centre` are measured in (default the photograph's own size). `k`: pixels per unit
   *  tangent. `centre`: the principal point [x, y], pixels from the top left. Without `k` and `centre`, `fov`
   *  about the middle. `position`: the crop's object-position as fractions (default [0.5, 0.5]). Left out: the
   *  room's cover, with `fov` about its middle. `k1` (round four, works): his lens's radial distortion, in tangent
   *  units of `k` about `centre` (u = cx + k x (1 + k1 r^2), v = cy - k y (1 + k1 r^2), r^2 = x^2 + y^2): eased in over
   *  the flight's last part, so the last 3D frame is the photograph's geometry (the manual, DESCENT, THE CUT). */
  photo?: { id: string; size?: [number, number]; k?: number; centre?: [number, number]; position?: [number, number]; k1?: number };
  /** ROUND FOUR (works): a flight through a model in place of the engine's path (the manual, DESCENT, THE PATH): the
   *  camera at progress p (0 to 1 on the clock, not eased), given the camera as it was when Enter was pressed. */
  path?: (p: number, ctx: IslandContext, from: DescentFrom) => DescentPose;
}

/** A camera on a descent's path: where it stands, the point it looks at, and (when given) its vertical field of view
 *  and its roll, degrees (the manual, DESCENT, THE PATH). */
export interface DescentPose {
  position: [number, number, number];
  target: [number, number, number];
  fov?: number;
  roll?: number;
}

/** The camera when Enter was pressed, a descent path's start: the eye (or a posed vantage), the point it looks at
 *  (straight ahead, as far off as the camera's centre, at least a metre; a posed vantage's own target), its vertical
 *  field of view as drawn (the eye's, narrower past 12:5: widest.ts) and roll, degrees. `spin` (round six): the start
 *  view's turn when it was running at Enter, its rate in rad/s (the sense the heading grows in) about the vertical
 *  through `pivot`; left out when it was not turning. The engine's own flight carries it in and lets it die away; a
 *  path may do the same. */
export interface DescentFrom {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  roll: number;
  spin?: { rate: number; pivot: [number, number, number] };
}

export interface IslandContext {
  def: IslandDef;
  renderer: WebGPURenderer;
  backend: 'webgpu' | 'webgl2';
  scene: Scene;
  /** Everything of the island hangs here; it is emptied and its geometry and materials are freed on dispose. */
  world: Group;
  camera: PerspectiveCamera;
  rig: CameraRig;
  /** The key light. Its position and shadow are the engine's (from `sunDirection`); colour and intensity are free. */
  sun: DirectionalLight;
  /** Unit vector from the ground toward the light. Write it to move the light. */
  sunDirection: Vector3;
  /** The sky fill. */
  fill: HemisphereLight;
  /** The engine's heightfield, or null for an island without a heights file. */
  heightfield: Heightfield | null;
  /** World y of the ground at (x, z): the heightfield, else `borderHeight`, else 0. */
  heightAt: (x: number, z: number) => number;
  /**
   * The same ground in TSL, for a vertex or fragment stage: world y at a world (x, z) (a vec2 node; returns a float
   * node), as the engine draws it at the file's spacing and finer (cells split along the diagonal whose ends are
   * nearer in height, as the patches and the one mesh split them) with the loaded detail windows laid over it as
   * heightAt lays them, so the two agree to a quarter of a cell's twist. Not the relief, not an island's own meshes.
   * Read from the patches' textures, or (one ground mesh) a float texture of the file made on the first call.
   * Null without a heightfield. The plant kit's ground shade is laid on it (kit/plants/ground-shade.ts).
   */
  groundHeight: ((xz: TslNode) => TslNode) | null;
  /** The slab in world metres: its size, its lowest and highest ground, and its flat base. */
  slab: { width: number; depth: number; minY: number; maxY: number; baseY: number };
  /** The slab's four vertical planes, normals pointing in, for a ClippingGroup (the manual, THE SLAB). */
  cutPlanes: Plane[];
  /** The engine's ground material once it is built (after `ground`, before `build`); null without `def.surface`. */
  surface: GroundSurface | null;
  /** The island's sea once it is mounted (after the ground, before `build`); null without `def.water`. */
  water: IslandWater | null;
  /** The address's query (the debug switches, and an island's own lab switches). */
  query: URLSearchParams;
  governor: IslandGovernor;
  /** Run before every drawn frame: dt and t in seconds. Returns the way to stop. */
  onFrame: (fn: (dt: number, t: number) => void) => () => void;
  /** Run on dispose, for what an island allocated outside `world` (textures, render targets, listeners). */
  onDispose: (fn: () => void) => void;
  /** renderOrder slots. */
  order: { readonly ground: 0; readonly water: 100; readonly afterWater: 200 };
  shadows: {
    /** Redraw the shadow map every frame, every caster. Default false. Moving casters want `moving`. */
    dynamic: boolean;
    /** Casters that move: on a frame where they moved, only the near maps they are in are redrawn while one holds them (LIGHT). Default []. */
    moving: Object3D[];
    /** The moving casters' own map's least depth bias and its normal bias, metres (light.ts, placeOwn). Default a
     *  texel's depth bias and no normal bias (Abisko's team). People seen close (Australia's walkers: their map's texel
     *  about a millimetre) want about 2 cm of each, or their clothes stripe with their own shadow. */
    movingBias?: { depth: number; normal: number };
    /** Redraw the shadow map on the next frame. */
    invalidate: () => void;
    /** Run fn (a draw of the scene from a camera of the island's own) with the slab's map alone read and no map
     *  redrawn; false, fn not run, while the slab's map is owed a redraw (light.ts, slabOnly). */
    slabOnly?: (fn: () => void) => boolean;
  };
  /** Ask for one drawn frame (frame hooks run), whatever the tier and while paused. */
  requestFrame: () => void;
  /** MAX DETAIL (detail.ts, `?detail=max`): every distance, level-of-detail and budget limit kept for a visitor's frame
   *  time is lifted (offline captures only). An island reads it at build and says what it lifted with `lifted`. */
  detailMax: boolean;
  /** Under max detail: one line for each limit the island lifted ('far trees: every tree as itself'), for the
   *  capture's record (handle.detail()). */
  lifted: (note: string) => void;
  /** Detail the island has asked for and not yet drawn (work spread over frames: a queue of plants or trees still to
   *  build, a texture still coming): fn returns how many items are still owed. A capture on a stepped clock draws a
   *  frame again at its own time until every count is 0 (handle.pending). Returns the way to stop. */
  pending: (fn: () => number) => () => void;
  /** What moves with the island's time but is not a function of it (a morning's minute stepped by dt each frame): read
   *  and written with the clock (handle.clockState, setClock), so a recorded flight's last frame and the live island
   *  it hands over to agree (page/intro.ts). Returns the way to stop. */
  keepWithClock: (name: string, get: () => unknown, set: (v: unknown) => void) => () => void;
  /** Hold the reveal until this settles (resolved or failed; at most 8 s): for a part the island loads or builds
   *  after `build` returns (MOUNTING). Ignored after the reveal. */
  hold: (p: Promise<unknown>) => void;
  /** Show (or set) for each compile's unseen frame what the island shows only later, so its first sight makes
   *  nothing (MOUNTING, what the reveal compiles); fn returns the function that puts it back. Return value:
   *  unregister. */
  forCompile: (fn: () => void | (() => void)) => () => void;
  /** The void's two colours as shown. Write to them (`.set`, `.setRGB`, `.lerp`); the engine redraws the void. */
  void: { centre: Color; corner: Color };
  /** The tone-mapping exposure. Writable from a frame hook. */
  exposure: number;
  /** How far the descent has come, 0 to 1 on the clock: 0 outside one, 1 while it is held at its end. */
  readonly descent: number;
  /** ROUND TWO (works): what the camera reaches, updated on every drawn frame. */
  readonly view: IslandView;
  /** ROUND TWO (works): called on a drawn frame when the view has moved by 2% of the distance or more, and once at once. */
  onView: (fn: (v: IslandView) => void) => () => void;
  /** ROUND TWO (works): the sky's colour in a world direction (vec3, scene-linear), and the air at a world position
   *  (vec4: rgb added, a transmitted; shade = colour * a + rgb). Without a sky: the drawn sky's horizon colour,
   *  and no air. `shown`: the dome as the screen shows it in a world direction, sRGB 0..255, its light first
   *  multiplied by `scale` (CPU; for the page's words); null without a sky. See the manual, LIGHT. */
  sky: {
    at: (direction: TslNode) => TslNode;
    haze: (position: TslNode) => TslNode;
    shown: ((direction: readonly number[], scale?: number) => [number, number, number]) | null;
  };
  /** ROUND TWO (stub): metres from the camera to the opaque scene at the pixel, for transparent materials. */
  sceneDepth: TslNode;
  /** ROUND TWO (works): the band the page's words take along the top, CSS px (0 on a lab page), set by the page
   *  after the mount; `veil`, 0 to 1, how much the sky is darkened at the window's top edge, easing to none a
   *  little below that band (the page's light words on a light sky; 0 unless the page asks). */
  frame: { top: number; veil: number };
}

export interface PickEvent {
  /** down: a press; up: released without a drag (a click); cancel: the press became a drag; move: a mouse or
   *  a pen passing over with no button down, once a frame at most. */
  type: 'down' | 'up' | 'cancel' | 'move';
  /** The world point under the pointer on the ground or a cut face, or null in the void. */
  point: Vector3 | null;
  /** The point on the sea's still surface under the pointer, or null (no sea there, or land in front). */
  water: Vector3 | null;
  /** 'move': the world velocity of `water ?? point`, m/s (zero after a rest). Otherwise null. */
  velocity: Vector3 | null;
  /** The pointer in CSS px from the window's top left. */
  client: [number, number];
}

export interface IslandInfo {
  id: string;
  backend: 'webgpu' | 'webgl2';
  tier: number;
  rateLock: string;
  stride: number;
  displayHz: number;
  canvas: [number, number];
  /** The scene pass's picture, pixels: the canvas's times the governor's render scale (renderer.ts, the render scale). */
  scene: [number, number];
  css: [number, number];
  pixelRatio: number;
  drawCalls: number;
  triangles: number;
  depth: Exclude<DepthScheme, 'auto'>;
  /** The antialias in force: 'msaa 4x', 'smaa', 'fxaa' or 'none'. */
  antialias: string;
  /** The governor's antialias step is taken (MSAA given up for `def.antialiasStep` at full pixels, or at the floor). */
  postAA: boolean;
  /** The governor's start (governor.ts, THE START): the tier, the class read from the adapter, why, who chose, and
   *  the inputs (the adapter's string, backend, pixels, cores, memory). */
  start: StartDecision | null;
  /** The floor state an island sheds on, and the floor lock (governor.ts, THE FLOOR). */
  floor: boolean;
  floorLock: boolean;
  shadowMap: number;
  toneMapping: string;
  /** The tone-mapping exposure in force. */
  exposure: number;
  /** The sky dome: where its colours came from, and the sun's colour (linear) and strength it set; null without one. */
  sky: { source: string; sun: [number, number, number, number] } | null;
  near: number;
  far: number;
  view: { az: number; el: number; dist: number; free: boolean; centre: [number, number, number] };
  /** three's own counts of what is alive on the GPU. */
  memory: { geometries: number; textures: number; renderTargets: number; programs: number };
  /** How many renderers (GPU contexts) this page has made. 1 is the mark. */
  contexts: number;
  frames: number;
  /** How the ground is drawn: the CDLOD patches (with how many this frame, the levels, the finest quad in metres and
   *  the detail windows loaded), the one mesh (?ground=mesh), or the island's own. */
  ground?: { kind: 'patches' | 'mesh' | 'own'; patches?: number; levels?: number; quad0?: number; windows?: string[] };
  /** Pipelines made at the mount: compiling the scene, again for what its holds added, in the unseen first frame;
   *  and how many exist now (more than the three together: made on sight since). */
  pipelines?: { scene: number; held: number; first: number; now: number; buildMs?: number; waitMs?: number };
}

export interface BenchResult {
  frames: number;
  /** ms a frame, from its start to its GPU wait (serial: the GPU's completion; pipelined: the frame before's) */
  median: number;
  p95: number;
  min: number;
  max: number;
  mode?: BenchOptions['mode'];
  move?: BenchOptions['move'];
  /** the whole run's ms over its frames: under 'pipelined', the frame's throughput (the slower of script and GPU) */
  perFrame?: number;
  /** ms inside the frame's draw (script, before any GPU wait) */
  script?: { median: number; p95: number; min: number; max: number };
}

/** bench(n, options). mode 'serial' (the default) waits for the GPU after every frame; 'pipelined' keeps two frames
 *  in flight, the GPU never idle, as a fast display asks. move 'auto' (the default) nudges an orbit by 0.05 deg a
 *  frame and leaves a free eye still; 'still'; 'turn' 0.5 deg of heading a frame; 'fly' 0.25 m along the heading a
 *  frame (15 m/s at 60 Hz). The eye is put back afterwards. */
export interface BenchOptions {
  mode?: 'serial' | 'pipelined';
  move?: 'auto' | 'still' | 'turn' | 'fly';
  /** degrees a frame for 'turn' (0.5), metres a frame for 'fly' (0.25) */
  step?: number;
  /** the island's time moves on by 1/60 a frame (default: it stands still), so what moves by it (Abisko's team, and
   *  its shadow under ctx.shadows.moving) is timed moving */
  clock?: boolean;
}

export interface IslandHandle {
  ctx: IslandContext;
  /**
   * The tier governor (governor.ts; the same object as ctx.governor), for a page that chooses on a measurement rather
   * than a user-agent guess (a still or a film in place of the island). `governor.settled()` returns
   * `{ tier, settled, floorMiss, forced, since }`: `settled` once the tier has held SETTLED_MS (4 s) of judged frames
   * without a step (the mount's warm-up and a hidden page do not count), `floorMiss` while the governor is at its
   * floor and the frames there are still over budget (tier 3, the lowest that moves, with heavy windows for five
   * seconds on end; or tier 4, the still, reached by stepping), `forced` when ?tier or reduced motion holds the tier
   * (then nothing is measured: settled at once, never a floor miss), `since` the performance.now() ms of the last
   * change of tier, rate lock or antialias step (or of the mount). `governor.onSettled(fn)` calls fn with that state
   * whenever `settled`, `tier` or `floorMiss` changes, and returns the way to stop listening.
   * The floor (round seven): the governor never steps to tier 4 on frame time; tier 3 (FLOOR_TIER) is the lowest it
   * steps to, with its own sheds there (the antialias step, a rate near 30 Hz) and then `governor.floor` true for the
   * islands' own (`governor.onFloor(fn)`). `floorMiss` is the floor tier heavy for five seconds on end.
   * `governor.report()` is the compact history for a stranger's machine: the start decision and its inputs, each
   * change with its reason and frame stats, per state held the drawn frames' median and p95 ms and the GPU's (under
   * ?diag or ?gputime on WebGPU: submission to completion), and what the floor has shed (governor.ts, THE REPORT).
   */
  governor: IslandGovernor;
  /** Frees the island; the renderer stays for the next one. */
  dispose: () => Promise<void>;
  onPick: (fn: (e: PickEvent) => void) => () => void;
  info: () => IslandInfo;
  setView: (v: { az?: number; el?: number; dist?: number; centre?: [number, number, number] }) => void;
  setCamera: (c: { position: [number, number, number]; target: [number, number, number]; fov?: number; roll?: number }) => void;
  /** The eye as numbers: world metres, degrees (camera.ts, EyePose). */
  pose: () => { eye: [number, number, number]; heading: number; pitch: number; fov: number };
  /** Put the eye at a copied line or at numbers, at once (the spawn's turn ends). False for a line it cannot read. */
  setPose: (p: string | Partial<{ eye: [number, number, number]; heading: number; pitch: number; fov: number }>) => boolean;
  /** Play the descent (the manual, DESCENT); resolves when the window is covered (by the colour, or by his
   *  photograph on a cut). Only on an island with `def.descent`. `photo`: the room's cover, for a cut whose
   *  descent names no photograph of its own. */
  descend?: (photo?: ArrivalPhoto) => Promise<void>;
  /** What the window shows at the end of the descent (null before it ends, or after ascend). */
  arrival?: () => ArrivalShown | null;
  /** Back to the orbit as it was left; resolves when the hand is free again. */
  ascend?: () => Promise<void>;
  /** The About panel's match (the manual, DESCENT, THE MATCH). Only on an island with `def.descent`. */
  match?: IslandMatch;
  pause: () => void;
  resume: () => void;
  /** The island's own time, s (what frame hooks are given as t). */
  clock: () => number;
  /** Set the island's own time, s (a recorded flight handing over to the live island at the film's time: page/
   *  intro.ts), and what it keeps with it (clockState). What moves by t (a ferry, the herds' acts) takes it up on the
   *  next frame; what steps by dt and is not kept runs on (a sea's waves). */
  setClock: (t: number, state?: Record<string, unknown> | null) => void;
  /** What the island keeps with its clock (ctx.keepWithClock), by name: recorded beside clock() at a film's last frame. */
  clockState: () => Record<string, unknown>;
  /** The picture as shown over a part of the window (CSS px from the canvas's top left): 32 x 8 points of it, sRGB
   *  0..1, RGBA row by row (renderer.ts, Frame.readTone), from the frame on the screen; null if replaced or failed.
   *  A frame is drawn for it on a still tier. (The islands page's label, ?labelink=auto: page/label-ink.ts.) */
  readTone: (x: number, y: number, w: number, h: number) => Promise<Float32Array | null>;
  /** Detail asked for and not yet drawn, summed over the island's parts (ctx.pending). */
  pending: () => number;
  /** Max detail's record: whether it is on and what each part lifted (detail.ts). */
  detail: () => { max: boolean; lifted: string[] };
  bench: (n?: number, o?: BenchOptions) => Promise<BenchResult>;
  /** Change the antialias while running (for measuring; the governor's own step does it too): its pipelines are
   *  made unseen first; resolves with the antialias in force. */
  setAntialias: (aa: 'msaa' | 'smaa' | 'fxaa' | 'none', coverage?: 'half' | 'dither' | 'hash') => Promise<string>;
}

/** The descent flown to his vantage and held there with his photograph over the live canvas (the manual, DESCENT,
 *  THE MATCH). */
export interface IslandMatch {
  /** Fly to the vantage and hold; resolves when the camera is held: true when his photograph lies over the canvas. */
  fly: (o?: { photo?: ArrivalPhoto; lay?: boolean }) => Promise<boolean>;
  /** The photograph's strength over the canvas, 0 to 1 (default 0.5). */
  blend: (strength: number) => void;
  /** Back along the same path; resolves at rest, the camera where the match found it. */
  back: () => Promise<void>;
  state: () => 'orbit' | 'flying' | 'held' | 'back';
  /** a photograph lies over the canvas */
  laid: () => boolean;
  /** the descent ends on a cut, so `fly` lays the cut's photograph (else only with `lay`) */
  cuts: boolean;
}

/** A photograph the page offers a cut (the room's cover): its id and its size in pixels (its aspect). */
export interface ArrivalPhoto {
  id: string;
  size?: [number, number];
}

/** What the window shows at the end of a descent: on a cut his photograph (id, the source drawn, the crop's
 *  object-position as fractions, and its mean colour as '#rrggbb'), else the cover's colour. */
export interface ArrivalShown {
  photo?: string;
  src?: string;
  position?: [number, number];
  tone?: string;
  colour?: string;
}

export interface MountOptions {
  /** The address's query, for the debug switches. Default: location.search. */
  search?: string;
  /** The governor's first tier (governor.ts, THE START): a tier 0 to 3, or 'floor' (FLOOR_TIER, the lowest that
   *  moves: a phone's picture going live). It wins over the start rule; ?starttier= and ?tier win over it. The
   *  governor climbs from there on comfortable frames. Default: the start rule (the adapter, pixels, cores). */
  startTier?: number | 'floor';
}

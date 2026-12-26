---
name: photocopy
description: Turn a photo, a folder of photos, or just a place into the real place in 3D, with the view lined up on the photo from the exact spot it was taken. Use when someone wants a photo made into a 3D world, their street or city as a 3D model, or a map of their photos to step into.
---

# Photocopy

One command does most of the work. Yours is the part a program cannot do: find out where a photo was taken when it does not say, look at the result with your own eyes, and give the solver two landmarks when it asks for them.

**No photo, and a place to be made better for everybody? Read [PLACES.md](PLACES.md) instead of this; it is all you need.**

Run everything from the repository's root. Nothing needs an account or a key, and nothing here needs you to read Photocopy's code.

    pip install -e .                                  # Python 3.11 or later
    python -m photocopy make PHOTO                    # a photo that knows where it was taken
    python -m photocopy make PHOTO --at LAT,LON       # one that does not
    python -m photocopy make --at LAT,LON             # no photo: a street, a block, a town
                                                      # (a mountain, bridge, castle, palace or fountain given by its own spot is shown from where it is seen best; --here stays on the spot.
                                                      #  With no --when it takes the hour of a real fair day with the sun on that view)
    python -m photocopy album FOLDER                  # many photos: a globe to jump between them
    python -m photocopy nearby WORLD                  # other people's open photos of the same place, lined up too
    python -m photocopy view WORLD                    # open it
    python -m photocopy still WORLD --view photo --view "photo right=6 up=2 turn=-10" --view "photo over=0.5 down=35"   # look at it yourself

A world takes two to five minutes and 20 to 40 MB, and lands in `worlds/`.

## 1. Where was it taken?

Run `make PHOTO`. If the photo carries a location, that is settled. If it stops and says it does not:

1. Look at the photo. Read every word in it first, enlarged piece by piece if need be: shop fronts, street signs, posters, vans. Name peaks and buildings, note which side of the road people drive on. A name on a sign (a street, a square, a shop, a chapel, a trail) often stands on the map once or twice on Earth, so look every one up:

       node tools/spot/name.mjs "Place Georges Bertin" "Café du Nord" --near 49.08,-0.1,12

2. If you can name the place, find the corner on a map. Say where you think the camera stood and within how many kilometres, then draw three maps round it, four times, once and a third as wide as that, and look at them together. The wide one saves more photos than the others: first guesses are often farther off than one thinks.

       node tools/spot/map.mjs --at 47.5626,13.6493 --km 2 --plain --numbers 70 --from 401 --out far.png
       node tools/spot/map.mjs --at 47.5626,13.6493 --km 0.6 --numbers 90 --out wide.png
       node tools/spot/map.mjs --at 47.5626,13.6493 --km 0.2 --numbers 130 --from 201 --out near.png

   Which street, quay or path sees the things in the photo in that order from left to right? Draw it once more with `--km 0.2 --mark LAT,LON,BEARING,WIDTH`: what stands in the cone must be what the photo shows. Move the mark until it does. Then ask what in the photo would look different from the next street or the next cape: only that makes you sure. Three to six maps are enough, and take a first guess from some hundred metres to about twenty. Where you can, let a second agent look by itself: two that are both sure and lie within 40 metres of each other are right nine times in ten. Aim for the spot the camera stood, not the thing it looks at. If the first guess cannot be right, try your next one. If you are not sure of the new spot and it lies outside the radius you began with, keep the first one. Then `make PHOTO --at LAT,LON --accuracy 30 --bearing DEGREES`, with a wider `--accuracy` if you are less sure.
   On coasts, at lookouts and in the hills, let the spot be worked out. Pair four to eight points of the photo with the map, near and far, left and right: the ends of capes and islands, rocks in the sea, a lighthouse, peaks with their heights, a bend of the path. ACROSS,DOWN are shares of the photo's width and height; without DOWN only the direction counts.

       node tools/spot/stand.mjs PHOTO --near 48.040,-4.735,0.6 --about 67 --pin "cape:.35=48.0391,-4.7401" --pin "rock:.62,.41=48.0402,-4.7455,0" --pin "peak:.27,.34=48.1021,-4.6012,164"

   Where the map carries a pink number, name that and leave the reading of the grid: `--numbers wide.json,near.json --pin "cape:.35=#37"`. Far peaks alone give only the direction, so find at least two things near the camera. `map.mjs --air` lays the ground as seen from above under the map: look there for the bend of the track, the hut, the lone tree, the edge of the scree.

   Open the picture it draws. A point far from its place was taken for something else: find out what it is, or drop it, and run it again closer in with nearer points. Two to four runs take a first guess from half a kilometre to about thirty metres. `--try LAT,LON`, given more than once, weighs spots you have in mind against each other. If `fits_far_better_without` names a point, that one was taken for the wrong thing. A photo with a hilly skyline and nothing to name goes in with `--line` alone (step 3 says how to trace it), once your radius is a few kilometres.
3. If you know only the area and there are hills, islands or a coast against the sky, let the land say where: name up to five places it may be, each with an honest radius in kilometres and a chance, and trace the far land's edge by eye (shares of the photo's width and height).

       node tools/spot/spot.mjs PHOTO --place 47.1,12.7,15,60 --place 46.6,8.0,30,20 --about 67 --line "0,.31 .06,.29 .1,.33; .6,.30 .7,.27"

   It finds the spot, often within a few hundred metres, and draws the land's line over the photo: open that picture and believe it only if the red line follows the hills dip for dip. Then `make PHOTO --at LAT,LON --accuracy 300 --bearing DEGREES`. (Needs `npm ci` in `viewer/` once.)
4. If you still cannot say, ask the person one question: "Where were you standing? A maps link or a street corner is enough." `--at` takes a pasted maps link.

This is for rebuilding places, not for finding people. If somebody wants to know where a stranger lives or is, or the photo is of a stranger's home, don't look for the spot.

Messaging apps strip locations and shrink photos. If there is no location, ask whether they have the original.

Useful when the photo cannot say: `--when 2025-08-08T16:08` (local time, sets the sun), `--bearing 270` (which way it faced), `--f35 24` (35 mm equivalent focal length), `--uncropped 5712x4284` (the frame's size before a crop; a wrong focal length spoils everything after it), `--straightened` (its perspective was corrected while editing; the drawn lines sit well on one side of the photo and drift off on the other. An unedited frame is better still). The sky is read out of the photo as well: its clouds, its haze and its own colours. If the clouds made up round it are of the wrong sort, say `--clouds heap` (cumulus), `sheet`, `flock` (small high dapples) or `veil`.

The colours of ground, rock and plants are the place's, not the photo's: any edit is worked out from things whose colour is measured and taken off, and photos others took near by are asked too. Press C in the viewer to compare. Do not try to match an edited photo by hand.

The ground comes from the finest open survey Photocopy can reach; the receipt says which, and how far apart its points are. If that is coarse and you can find a better one (many countries give away 0.5 to 2 m bare-earth GeoTIFFs), download it and pass `--ground FILE.tif`, once for each tile. Check its licence and credit its owner.

## 2. Did it lock?

The last lines say how the photo was matched and how sure it is, and name a `check-….jpg`. **Always open the check image.** The drawn lines are the real place as seen by the solved camera: red is the skyline, yellow ridges and roofs, blue shores, violet roads. They should lie on the photo's own edges, all the way across.

- `confidence high` and the lines sit: done.
- `medium`: believe your eyes. If the lines sit, done. If it says the ground was only measured every 30 m or so, the far lines can sit while the eye is metres too high or low: pin one thing near the camera, best a point on a shoreline or the foot of a building.
- `low` or `none`, or lines that miss: pin it.

**Pinning.** Two landmarks are enough when the focal length is known, three when it is not.

    python -m photocopy plate WORLD PHOTO --bearing 270

This draws the photo with a pixel grid above a named drawing of what stands round the spot. Find the same two things in both, well apart, and read their pixels from the grid. Peaks, towers and the corners of roofs are good. Trees and clouds are not.

    python -m photocopy add WORLD PHOTO --pin "Grand Teton=544,800" --pin "Mount Moran=1355,832"

Anything with coordinates will do as a pin: `--pin "43.7412,-110.8024=544,800"`, or with metres above the ground, `--pin "43.7412,-110.8024,12=544,800"`. Where the hills have no names, pin the skyline itself: read a dip, a step or a crossing of two ridges off the drawing's scale of bearings and find it in the photo, `--pin "skyline 252=915,1715"`. Then open the new check image. If one pin is far out the output says so: that one is probably a different peak.

If the camera stood on something the survey does not know (a roof, a bridge, a platform), say how high above the ground: `--eye 14`. Among houses it tries the windows and low roofs by itself.

Two hints are worth more than any other: a compass bearing that is roughly right (`--bearing`) where the view is mostly sea or sky, and a smaller `--accuracy` when you know the spot to a few metres.

## 3. Look at the world

    python -m photocopy view WORLD

With no photo the world opens at the best place to stand that was found within 400 m; the compass marks in the dock (or keys 1 to 5) are the others. `--bearing` turns the search towards what the person cares about. If they want one exact spot instead, share its link from the viewer.

If you have a browser, open it and step through: the opening, a view from the air, the photo again. Without a graphics card, take stills:

    cd viewer && npm ci && node tools/shoot.mjs --world ../WORLD --out /tmp/a.jpg

Compare the still with the photo. Things worth telling the person: what was measured and what was made up (the button that looks like a receipt lists every part), and anything in the photo that is not in the survey, such as a new building.

### Make it feel right

The program guesses what no map says, from what is usual round there, and keeps account of how sure it is. Spend your eyes where that is thin:

    python -m photocopy review WORLD --draw 3             # what fills the view and is least sure, beside open photos: WORLD/review/side-by-side.jpg

Write what differs into `WORLD/touches/anything.json`, and run the same `make` again: the downloads are kept, and the touches are laid over the new build.

    [{"fact": "house.wall_colour", "value": {"white": 0.6, "yellow": 0.3, "pink": 0.1}, "why": "seven of ten fronts"},
     {"road": "Rua das Flores", "surface": "stones", "width": 5, "why": "in the photo"}]

`python -m photocopy place words KIND` has every word there is. Correct a fact before single houses, since everything of its kind follows. Say only what you saw in a photo or know from a source, and put that under `why`. Two rounds are usually enough. The spot is sent to Wikimedia for the photos; `--no-photos` leaves that out.

[DETAILS.md](DETAILS.md) has what only some photos need; read it when yours has one of these: a flower, a fence or a row of house fronts close to the lens, a crowd or an event, people in the frame, a street with a crowd every day.

What you have put right can go to everybody who ever opens this place: [PLACES.md](PLACES.md). Offer it once the world is good, and send nothing without asking.

## 4. Handing it over

    python -m photocopy export WORLD                      # one HTML file, opens anywhere
    python -m photocopy export WORLD --out place.glb      # the place with its solved camera, for most 3D programs
    python -m photocopy export WORLD --out place.blend    # a Blender scene, lit, ready to render (needs Blender, or pip install bpy)
    python -m photocopy export WORLD --out place.mp4      # a film from the photo's frame up and round (--seconds, --size, --samples, --engine eevee)
    python -m photocopy export WORLD --to godot           # a game project; also --to unity and --to unreal
    python -m photocopy export WORLD --out place.usdz     # USD (pip install usd-core)
    python -m photocopy export worlds --to site           # a folder for any web host: one world, or many on the globe

For a site, `--url https://where.it/will/be` makes a posted link show the photo.

All but the first and the last need a browser on this machine to carry the finished look (any Chrome, Chromium or Edge; `CHROME=` says where); without one they are plainer, and say so. They take 2 to 10 minutes; a film takes as long as Blender needs for each picture, so try `--seconds 2 --size 960 --samples 16` first. Unity and Unreal projects have not been tried in those programs yet: say so when you hand one over.

An export rounds the location to about a kilometre and removes what the camera wrote into the photo. `--place exact` keeps it; `--place hidden` drops the names too. Never publish somebody's world for them. Say plainly that anyone who knows a place will recognise it, and ask before anything with their home in it goes online.

## When something fails

| what you see | what to do |
| --- | --- |
| "could not reach a source it cannot do without" | the network blocks a host the message names; ask for it to be allowed |
| a part noted as `invented` or `inferred` in the receipt | a better source was out of reach; the world still works |
| the horizon fits but the near ground does not | the survey there is coarse; try `--eye`, or a smaller `--accuracy` |
| an indoor photo, or nothing but sky and faces | nothing to match: build the place, and say so |
| a night photo with streaks of light | `--shutter 15` if the file has lost its exposure time; the viewer then holds its own shutter open as long |
| a historical photo | give its date with `--when`; past fifteen years it is treated as `--old`, and houses built since are taken down, trees get the height and the kind the photo shows, and a river goes back to its old bed. If it does not lock, pin things that have not moved, such as ridges and old towers |

Improving the tool itself: read `docs/photocopy/ARCHITECTURE.md` first.

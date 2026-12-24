---
name: photocopy
description: Turn a photo, a folder of photos, or just a place into the real place in 3D, with the view lined up on the photo from the exact spot it was taken. Use when someone wants a photo made into a 3D world, their street or city as a 3D model, or a map of their photos to step into.
---

# Photocopy

One command does most of the work. Yours is the part a program cannot do: find out where a photo was taken when it does not say, look at the result with your own eyes, and give the solver two landmarks when it asks for them.

Run everything from the repository's root. Nothing needs an account or a key.

    pip install -e .                                  # Python 3.11 or later
    python -m photocopy make PHOTO                    # a photo that knows where it was taken
    python -m photocopy make PHOTO --at LAT,LON       # one that does not
    python -m photocopy make --at LAT,LON             # no photo: a street, a block, a town
    python -m photocopy album FOLDER                  # many photos: a globe to jump between them
    python -m photocopy nearby WORLD                  # other people's open photos of the same place, lined up too
    python -m photocopy view WORLD                    # open it
    python -m photocopy still WORLD --view photo --view "photo right=6 up=2 turn=-10" --view "photo over=0.5 down=35"   # look at it yourself

A world takes two to five minutes and 20 to 40 MB, and lands in `worlds/`.

## 1. Where was it taken?

Run `make PHOTO`. If the photo carries a location, that is settled. If it stops and says it does not:

1. Look at the photo. Read signs, name peaks and buildings, note which side of the road people drive on.
2. If you can name the place, look its coordinates up. Aim for the spot the camera stood, not the thing it looks at. Within 15 metres is good; pass `--accuracy 60` if you are less sure.
3. If you cannot, ask the person one question: "Where were you standing? A maps link or a street corner is enough." `--at` takes a pasted maps link.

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

The program guesses what no map says, from what is usual round there, and it keeps account of how sure it is. Spend your eyes where that is thin:

    python -m photocopy dossier --at 41.143,-8.612       # before building: what is known of any place, in ten seconds
    python -m photocopy review WORLD --draw 3             # after: what fills the view and is least sure, best first

`review` puts openly licensed photos from round the spot beside pictures of the world, in one image (`WORLD/review/side-by-side.jpg`). Look at it, and write what differs into `WORLD/touches/anything.json`:

    [{"fact": "house.wall_colour", "value": {"white": 0.6, "yellow": 0.3, "pink": 0.1}, "why": "seven of ten fronts"},
     {"road": "Rua das Flores", "surface": "stones", "width": 5},
     {"house": "41.14313,-8.61260", "floor": 3.6, "wall": "#c9d2cf", "hoods": "frame"},
     {"plant": "Platanus × hispanica", "at": "41.1433,-8.6128", "height": 16},
     {"plant": "musk thistle", "top": [0.51, 0.69], "away": 1.8},
     {"gathering": "the cup final on the big screen", "at": "41.1486,-8.6109", "toward": "41.1490,-8.6107", "from": "19:30", "to": "22:15", "people": 8000, "why": "the city's paper of that day"}]

People are guessed from the season, the weekday, the weather and the hour. What nobody can guess is what else went on: search the web for the place and the date (a match, a Mass, a concert, a market, a protest) and write it down as a `gathering`; the square fills up for those hours, and the steps up to what all look at stay free. `"seated": 0.3` gives three in ten a chair, `"front": "smart"` puts guests dressed that way at the head of the steps. A few great ones, such as the Pope's Wednesday audience, are known already (photocopy/gatherings.py).

A flower or bush right in front of the lens is told by the photo, not by the map: `top` is where its highest point is, across and down `WORLD/photo-ID.webp` from 0 to 1, and `away` how many metres off it stands. What stands further off is told by its `foot`, where it meets the ground in the photo, and its `height`: `{"plant": "log jam", "foot": [0.26, 0.54], "height": 1.8}`. `log jam` and `driftwood` are what a river leaves on its bars.

Rails and posts in the photo become real round wood where the program finds them. An old fence half lost in the grass it may not find: point at each log and it stands, with the photo's own grain. Ends are across and down `WORLD/photo-ID.webp`, from 0 to 1; `foot` is where the fence meets the ground:

    [{"logs": [[[0.31, 0.62], [0.18, 0.63]], [[0.10, 0.63], [0.09, 0.67], 0.15]], "photo": "ID", "foot": [[0.31, 0.70], [0.06, 0.76]], "wide": 0.12}]

A street or square that is crowded on every ordinary day is a `footfall`: `{"footfall": 6000, "at": "41.1483,-8.6063", "to": "41.1508,-8.6046", "within": 25, "standing": 0.05, "clock": "shops", "why": "the city's counter there"}`, people past a line across one pavement in the busiest hour (`to` is the other end of a street, `standing` people to a square metre, `clock` one of bright, station, shops, sights, nights, market). Cities and trade bodies publish such counts. Some 150 of the world's busiest places are known already (photocopy/crush.py).

Then run the same `make` again: the downloads are kept, and the touches are laid over the new build. Correct a fact before single houses, since everything of its kind follows. Say only what you saw in a photo or know from a source, and put that under `why`. Two rounds are usually enough; stop when the list no longer names anything you can see is wrong. If a guess is wrong the same way in many places, the table behind it is wrong: fix that.

The spot is sent to Wikimedia for the photos; `--no-photos` leaves that out.

A landmark that the program does not know (a tower, a gate, a petrol station) can be told in parts, as a `thing`; and what you have put right can go to everybody who ever opens this place. [PLACES.md](PLACES.md) has both. Offer it once the world is good, and send nothing without asking.

### Houses you can see and the tool cannot

The map knows where a house stands; often only your eyes know that it has a white cornice and every other window bricked up. Say so:

```
python -m photocopy houses WORLD --sheet fronts.jpg     # each front in the photo laid flat, with a line every metre and the key of its house
python -m photocopy houses WORLD what-i-see.json        # stands them again as you say; about a minute and a half
```

The file is a list, one entry a house: `{"house": "1d38e925", "height": 17.4, "floor": 3.55, "bay": 2.05, "window": [0.95, 2.1, 0.9], "wall": "#c79c60",
"laid": "brick-buff-face", "cornice": [0.8, 2.05], "top": "#241d18", "blind": 2}`. Leave out what you cannot tell. The command prints every word it
knows; `docs/photocopy/examples/ludlow-1995-houses.json` is a whole street. Give colours as they are in plain daylight, not as an old print has them.

## 4. People

People in the photo are found, kept out of the matching, and cut out so they go on standing in the place. All of it happens on this machine. `--people-at 3` sets how many metres off they stand, `--people mask.png` takes a better mask, `--no-people` leaves them out.

Once the camera is locked the photo is also unfolded: each thing in it stands up at its own distance when one steps away from the spot, and guessed trees the photo sees past are taken out. The builder says how much of the ground it could measure by. `--flat` turns this off, for a photo that comes out bent (glass, mirrors, a picture of a picture).

`nearby` asks Wikimedia Commons for openly licensed photos taken within a few hundred metres, keeps only those that line up, and credits each. It sends the place's rough position to Wikimedia, so ask first if the place is somebody's home. People in those photos are strangers and are not cut out.

## 5. Handing it over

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

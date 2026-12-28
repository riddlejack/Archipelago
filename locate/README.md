# Where in a town a photo was taken

A search over openly licensed photos whose places are known. Give it an outdoor photo and, if you have them, circles to look in; it gives back the best few spots, usually good to some tens of metres, in seconds. Where the index covers a place well, it also gives the camera: standing point, direction and lens. Elsewhere the exact camera has to be settled afterwards against the measured world.

```
pip install torch torchvision "git+https://github.com/cvg/LightGlue" opencv-python-headless pillow numpy
python -m locate.find INDEX photo.jpg --near 41.885,-87.627,3000
python -m locate.find INDEX --serve 8130        # then: curl --data-binary @photo.jpg "localhost:8130/find?near=41.885,-87.627,3000"
```

The first run fetches three ready-made networks from their makers (1 GB): MegaLoc (MIT), ALIKED (BSD-3), LightGlue (Apache-2.0).

## What comes back

`spots`, best first. Each has `lat`, `lon`, `spread` (metres between the finds it is made of), `points` (how many points of the photo agree with the best find) and the `photos` it rests on, with page, author and license to show beside the answer. `points` under about 50 is a weak answer. Many points prove the right building, **not** the right standing place: people often give a photo the place of what it shows.

`camera`, or null. It is there only where the photo shares at least thirty points with photos whose own cameras were worked out: `lat`, `lon`, `above` (metres over the ground, roughly), `bearing`, `pitch`, `roll`, `vfov` (degrees), `focal` (by the photo's long side), `points`, and `loose`, how far off the place and the lens may be. Against eleven cameras in central Chicago measured by hand it answered for nine; eight were within 9 m and 3 degrees, one was 78 m off along its own line of sight.

## For a web page

`python -m locate.browser OUT FOLDER --index INDEX` writes the same search as plain files (and `--list LIST.json` adds another town to them), and `viewer/src/street` runs it in the visitor's browser, so the photo never leaves it. It uses a smaller fingerprint network (EigenPlaces, ResNet-50, MIT) and squeezed points: 26 MB once, then 1 to 2 MB a photo in a downtown full of photos. Without a graphics card a photo takes 2 to 3 seconds, the first 7 with loading. On the 103 test photos of central Chicago, looking within 1 km, the first spot is within 100 m for 58 of 100 and one of three for 72. It said "no" to all 70 street photos from outside its index, and to 40 of the 103 inside. Where it says "yes" (32 of the 103), 30 were right within 100 m. It gives no camera, but which way the photo looks where the photos it matched have been solved (18 of 20 in Chicago, half within 2 degrees).

`--keep N` keeps the N photos that show what other people's photos of the same spot show, which leaves out meals, faces and wrong places. It needs many to choose from: New York from 6,000 at random was far too thin, from 36,000 it works. On 840 strangers' photos of 28 other towns, compared with the place their own takers gave, it said "yes" to 90 (one of three spots within 200 m for 81), "maybe" to 58 (46), and "no" to 692. So it seldom knows, and is mostly right when it says so.

## The very camera, at sights

`python -m locate.sights` (`lay`, `read`, `write`) makes a second set of files for the page, from MegaScenes: Wikimedia Commons photos that were solved against each other. `findSight` in `viewer/src/street` then gives a photo's whole camera (spot, direction, lens) with no town given, or nothing. With 455 sights of about 50 photos each (the page's pack has 454), on 300 photos by photographers who were left out, at sights in the files, it was sure of 202: 47 of 100 within 1 m of the set's own camera, 79 within 5 m, 94 within 20 m. With the photo's own sight hidden it was sure of none of 200. On 285 street photos of [Panoramax](https://panoramax.fr) that are in no set, cut into 523 pictures, it was sure of 45 of the 349 from near a sight (many of those don't show it), all within 55 m of the photo's own GPS and 43 within 25, and of none of the 174 from elsewhere (2026-12-26). `sure: 'maybe'`, the same tests passed with 14 to 29 points in place of 30, came 10 times: 9 within 30 m, one 68 m off. The page asks before it believes those. The set solved those photos together with the indexed ones, so this is no independent truth, and they are the easy kind. A sight as a whole lies on the map to a few metres, by its photographers' own tags; `write --maps FOLDER` moves those that somebody has laid over the house maps.

## An index

A folder of plain arrays, described at the top of `index.py`. `python -m locate.make LIST.json FOLDER INDEX` makes one from a list of photos (`id, page, author, license, lat, lon`) and a folder of `ID.jpg`. A new source is added with the same command and `--onto OLD`. Indexes are not in this repository.

To let it give cameras, have it work out where its photos were really taken, from each other, with `pip install pycolmap scipy` and

```
python -m locate.solve INDEX FOLDER
```

That took about an hour for eleven thousand photos on four cores, once. A small set may give nothing: 351 photos around one bridge could not be laid on the map, since the places they were given fit no single layout. Photos added later wait for the next time it is run.

Use pictures whose license allows it: Creative Commons BY and BY-SA with credit. Never Google Street View; its terms forbid it.

Nothing about a photo that is asked about is kept or written down.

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

## An index

A folder of plain arrays, described at the top of `index.py`. `python -m locate.make LIST.json FOLDER INDEX` makes one from a list of photos (`id, page, author, license, lat, lon`) and a folder of `ID.jpg`. A new source is added with the same command and `--onto OLD`. Indexes are not in this repository.

To let it give cameras, have it work out where its photos were really taken, from each other, with `pip install pycolmap scipy` and

```
python -m locate.solve INDEX FOLDER
```

That took about an hour for eleven thousand photos on four cores, once. A small set may give nothing: 351 photos around one bridge could not be laid on the map, since the places they were given fit no single layout. Photos added later wait for the next time it is run.

Use pictures whose license allows it: Creative Commons BY and BY-SA with credit. Never Google Street View; its terms forbid it.

Nothing about a photo that is asked about is kept or written down.

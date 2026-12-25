# Where in a town a photo was taken

A search over openly licensed photos whose places are known. Give it an outdoor photo and, if you have them, circles to look in; it gives back the best few spots, usually good to some tens of metres, in seconds. The exact camera is settled afterwards against the measured world.

```
pip install torch torchvision "git+https://github.com/cvg/LightGlue" opencv-python-headless pillow numpy
python -m locate.find INDEX photo.jpg --near 41.885,-87.627,3000
python -m locate.find INDEX --serve 8130        # then: curl --data-binary @photo.jpg "localhost:8130/find?near=41.885,-87.627,3000"
```

The first run fetches three ready-made networks from their makers (1 GB): MegaLoc (MIT), ALIKED (BSD-3), LightGlue (Apache-2.0).

## What comes back

`spots`, best first. Each has `lat`, `lon`, `spread` (metres between the finds it is made of), `points` (how many points of the photo agree with the best find) and the `photos` it rests on, with page, author and license to show beside the answer. `points` under about 50 is a weak answer. Many points prove the right building, **not** the right standing place: people often give a photo the place of what it shows.

## An index

A folder of plain arrays, described at the top of `index.py`. `python -m locate.make LIST.json FOLDER INDEX` makes one from a list of photos (`id, page, author, license, lat, lon`) and a folder of `ID.jpg`. A new source is added with the same command and `--onto OLD`. Indexes are not in this repository.

Use pictures whose license allows it: Creative Commons BY and BY-SA with credit. Never Google Street View; its terms forbid it.

Nothing about a photo that is asked about is kept or written down.

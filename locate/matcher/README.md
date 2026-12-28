# A small network that lays a photo on the map

**State on 2026-12-26: an experiment.** Nothing in Photocopy uses this folder yet. The network has not been trained yet, only started; see "Measured".

## The idea

A photo is read once, column by column: what stands there, how near. The open map (Overture: houses with heights, roads, walls, water, woods, trees, and the height tiles for the land) is drawn as it would be seen all round from every spot that comes into question: a cylinder of kinds and distances, 512 columns by 56 rows, about a millisecond a spot. A second, small network puts each cylinder into the same language, and the two are slid along each other, so every spot and every direction gets a score at once. The photo network never runs twice, and because it learns with the map's own missing houses and wrong heights, it learns to live with them. It stands on the encoder of Depth Anything V2 small (Apache 2.0), which the page downloads already.

## Measured

157 cut-outs (90 degrees wide, tilt known) of panoramas with positions good to half a meter, from Caen, Ireland and round Béziers, none of them near a training picture, the spot unknown within 44 m:

| OrienterNet's public weights (CC BY-NC, for comparison only) | within 1 / 3 / 5 / 10 m | middle |
| --- | --- | --- |
| all 157, direction unknown | 6 / 18 / 23 / 35 % | 20 m |
| all 157, direction known to 10 degrees | 7 / 22 / 31 / 43 % | 15 m |
| Caen (50) | 18 / 50 / 57 / 66 % | 3.1 m |
| Ireland (53) | 0 / 3 / 7 / 24 % | 26 m |
| round Béziers (54) | 1 / 3 / 7 / 16 % | 26 m |

**Our own network has not been trained.** It ran for about 200 of 8,000 steps on four processor cores (4.2 s a step) before it was stopped for other reasons. In that time its loss fell steadily, which shows that the code learns, and nothing about how good it gets.

A guess at random would be 33 m off in the middle, and within 5 m once in 80.

## In what order

Work in an empty folder with `PYTHONPATH` pointing here; everything is written there.

```
pip install torch transformers duckdb pyarrow pandas fsspec aiohttp opencv-python-headless numba pmtiles mapbox-vector-tile requests
mkdir -p rg pano bench osm ck
python list_1_groups.py              # which parts of Panoramax's list hold good positions (GPS to half a meter)
python list_2_rows.py                # those rows
python list_3_thin.py                # panoramas only, one per 25 m
python list_4_choose.py KEEPOUT.json # none from 2026, none near the places of KEEPOUT, whole regions kept for testing
python list_5_wide.py KEEPOUT.json 150   # one or two in every square of 1.9 km on Earth that has any, stated accuracy up to 4 m
python bench.py                      # the 157 test cut-outs' panoramas, and OpenStreetMap for OrienterNet
python prep.py LIST.parquet 12 6     # each picture as a strip all round, and the world round it; goes on where it stopped
python train.py NAME LIST.parquet --steps 9000 --test bench/b.parquet    # goes on from NAME.pt if it is there
python evaluate.py NAME.pt bench/b.parquet          # the spot unknown within 44 m; with --far within 150 m
python look.py LIST.parquet 6 1      # look.jpg: panoramas over the map as seen from there
python colab.py LIST.parquet bench/b.parquet KEEPOUT.json OUT.ipynb      # all of it as one notebook for a rented graphics card (run.py)
```

Don't run `prep.py` and `train.py` side by side on a machine without a graphics card: they slow each other down five times over.

`orienternet.py 0 4 PATH` (four shards, one after another if memory is short: 3 GB each) and `orienternet_sum.py` make the table above; the weights are `orienternet_mgl.ckpt` from cvg-data.inf.ethz.ch, saved as `ck/on.ckpt`.

`town_ask.py`, `town_search.py street`, `town_score.py` try something else: which twenty regions of the Earth a photo may show, by Chipoint 2 (MIT).

## Good to know

- Positions of a list are believed only as far as it states them: a picture good to 4 m may choose its best spot within about 2.5 m and 2 degrees while training (`target` in `train.py`).
- Half of the places tried against the true one lie along roads, up to 200 m off, because the hardest mistake is the same road a little further on.
- A second lesson in training only: each patch of the photo has to say what the map shows there and how near (`see`).
- Gemini reviewed the first version and found nine real faults, among them a hedge that kept one height down a whole slope, and houses that counted although a hill hid them. All are mended.

## Not done

- Far hills are drawn as seen from the middle of the square, not from each spot. That is good enough for a few hundred meters.
- The encoder is frozen. `--tune 4` lets its last blocks learn, but then the page has to load them a second time (about 14 MB at half precision).
- Photos by hand from a pavement differ from panoramas on a car's roof. The test here is made of panoramas too, so it is kinder than real photos.
- Every picture's own license (CC BY-SA 4.0 or the French open license 2.0) and author are in the lists. Panoramax asks that models made from its CC BY-SA pictures are published under an open license as well, and that nobody crawls its search: the lists come from its weekly export.

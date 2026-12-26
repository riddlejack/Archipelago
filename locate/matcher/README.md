# A small network that lays a photo on the map

**State on 2026-12-25: an experiment, not trained.** Nothing in Photocopy uses this folder. Every script ran on a machine with four cores and no graphics card; the network itself has only been run for 33 steps, to see that the code works. The numbers below are of other people's models.

## The idea

A photo is read once, column by column: what stands there, how far, how high. The open map (Overture: houses with heights, roads, walls, water, woods, trees) is drawn as it would be seen all round from every spot that comes into question: a cylinder of kinds and distances, 512 columns by 56 rows, a few tenths of a millisecond a spot. A second, tiny network puts each cylinder into the same language, and the two are slid along each other, so every spot and every direction gets a score at once. The photo network never needs to run twice, and because it learns with the map's own missing houses and wrong heights, it learns to live with them. The photo network stands on the encoder of Depth Anything V2 small (Apache 2.0), which the page downloads already.

## What was measured

157 cut-outs (90 degrees wide, tilt known) of panoramas with positions good to half a meter, from Caen, Ireland and round Béziers, the spot unknown within 44 m:

| OrienterNet's public weights (CC BY-NC, for comparison only) | within 1 / 3 / 5 / 10 m | middle |
| --- | --- | --- |
| all 157, direction unknown | 6 / 18 / 23 / 35 % | 20 m |
| all 157, direction known to 10 degrees | 7 / 22 / 31 / 43 % | 15 m |
| Caen (50) | 18 / 50 / 57 / 66 % | 3.1 m |
| Ireland (53) | 0 / 3 / 7 / 24 % | 26 m |
| round Béziers (54) | 1 / 3 / 7 / 16 % | 26 m |

A guess at random would be 33 m off in the middle, and within 5 m once in 80. `evaluate.py` runs our network on the very same cut-outs.

## In what order

Work in an empty folder with `PYTHONPATH` pointing here; everything is written there.

```
pip install torch torchvision transformers duckdb pyarrow pandas fsspec aiohttp opencv-python-headless numba pmtiles mapbox-vector-tile requests
mkdir -p rg pano ov wd tok bench osm ck
python list_1_groups.py              # which parts of Panoramax's list hold good positions (GPS to half a meter)
python list_2_rows.py                # those rows
python list_3_thin.py                # panoramas only, one per 25 m
python list_4_choose.py KEEPOUT.json # none from 2026, none near the places of KEEPOUT, whole regions kept for testing
python bench.py                      # the 157 test cut-outs' panoramas, and OpenStreetMap for OrienterNet
python prep.py train.parquet pic 8   # pictures, about 2 to 5 a second
python prep.py train.parquet map 3   # map tiles
python worlds.py 0 1 bench/b.parquet; python worlds.py 0 1 train.parquet
python alloc.py bench/b.parquet tok/bench 1; python encode.py 0 1 bench/b.parquet tok/bench 1
python alloc.py train.parquet tok/train 2;   python encode.py 0 1 train.parquet tok/train 2   # 24 GB for 8,596 panoramas
python train.py NAME HOURS           # goes on from NAME.pt if it is there
python evaluate.py NAME
python look.py bench/b.parquet 6 1   # look.jpg: panoramas over the map as seen from there
```

`orienternet.py 0 4 PATH` (four shards, one after another if memory is short: 3 GB each) and `orienternet_sum.py` make the table above; the weights are `orienternet_mgl.ckpt` from cvg-data.inf.ethz.ch, saved as `ck/on.ckpt`.

`town_ask.py`, `town_search.py street`, `town_score.py` try something else: which twenty regions of the Earth a photo may show, by Chipoint 2 (MIT).

## Not done

- The ground is flat here. Hills need the height tiles, both under the feet and as the far skyline.
- The pictures' stated directions are whole degrees, and a walk's camera may sit askew; that was not measured.
- The encoder is frozen and its answers are saved ahead, which suits a machine without a graphics card. With one, cut the views as they are needed and let the encoder's last blocks learn too.
- Every walk's own license (CC BY-SA 4.0 or the French open license 2.0) and author are in the lists. Panoramax asks that models made from its CC BY-SA pictures are published under an open license as well, and that nobody crawls its search: the lists come from its weekly export.

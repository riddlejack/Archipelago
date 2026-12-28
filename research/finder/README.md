# Finding where a photo was taken: the scripts, as they were run

Research scripts, not a library. They hold no photos, positions, answers or keys. They read them from `/tmp/w/...` on the machine they were written on (`f`, `gp`, `j`, `l`, `r`, `ag`, `eg`, `ly`, `sb` are working folders there), so set the paths before running. A processor with 4 cores and 16 GB is enough for all of it but step 2.

1. **Name the area.** Give the photo and `1-search/prompt-ranked-guesses.txt` to a strong model without web. It returns up to eight places with chances.
2. **List street photos.** `1-search/rk.py` (around the guesses), `e1.py` (within 100 m of the phone's GPS). Needs a Mapillary token as a network secret. `pk.py`, `pack.py`, `widepack.py` pack them for a graphics card.
3. **Match.** `2-match/ranked_search.py` or `near_match.py` on a Colab L4. LoMa score of 85 or more, with the sign guard, counts as recognized.
4. **Solve the camera.** `python 3-camera/sc25.py PART OF DIR` on the matches (it uses `ba.py`), then `mono.py` for the depth check. `rule6.py` prints which pass.
5. **Without street photos, from the map's houses.** `4-map-only/maps.py` draws the houses, `cam.py` measures and solves (`plan`, `view`, `crop`, `solve`), `READER.md` is the whole brief for the agent. Pass the solved lens to `view`, or the drawn corners look shifted. This is the best route so far: 13 of 63 photos without GPS, against 3 for steps 2 to 4. `pack2.py` made the second round of jobs.
6. **With a city's 3D model.** `5-model3d/get.py` fetches the tiles round a start, `m3d.py` draws and matches, `run.py` solves near a start. `lyrun.py` and `sbrun.py` are Lyon and Strasbourg. Without a start: `grid.py`, `views.py`, `wide.py`. `rule.py` says when it is sure.
7. **Move whole street photo drives onto the map's outlines:** `../drives/`. **Facing from the skyline:** `../lineup/`.
8. **Score.** `6-scoring/`: `score2.py KEY DIR` for the map-only jobs, `mono63.py` for the 63 street photos with known cameras, `table63.py` for `photos-63.csv`. Answer keys are never in this repository.
9. `unfinished/`: first try at doing the agent's steps in code. The facing comes out within a degree, the position 0.1 to 10 m off on 10 street views. Not a result.
10. **Licenses:** Mapillary pictures CC BY-SA; LoMa's commercial weights can be used in public; RoMa v2 and Metric3D v2 are not cleared for a public product; the Braunschweig data is non-commercial.

Python packages: numpy, scipy, opencv, poselib, pillow, torch, vismatch (LoMa, XFeat, RoMa v2), onnxruntime, embreex, trimesh, shapely. Step 5 also needs this repository's `photocopy` package.

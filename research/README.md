# Research

Scripts and evidence from December 2026. **Nothing here runs in the product, and the product imports nothing from here.** Most scripts are kept as they were run, with paths of the machine they ran on. They are here so that the next person doesn't write them again. Where each idea stands in the whole project: [docs/STATUS.md](../docs/STATUS.md).

| Folder | What it does | How far it got |
|---|---|---|
| [`finder/`](finder/README.md) | From a photo to the spot where the camera stood: name the area, match street photos, solve the camera. Also from the map's houses alone, and from a city's aerial 3D model | See its README for what each part was tested on. **Best so far: an agent with only the map** (`finder/4-map-only/READER.md`), 13 of 63 without GPS |
| [`drives/`](drives/README.md) | Moves whole drives of Mapillary photos to their right place, with nothing but the map's outlines | Works from this folder. Sure of about 1 piece in 5, and then within 2 m for 88% |
| [`lineup/`](lineup/README.md) | The direction a photo looks, from the phone's position, the lens and the skyline | Sure for 41 of 127; 32 of them within 5 degrees, 3 wrong. Good as a first view, not as proof |
| `reading/` | An agent reads a place's facts off one photo, and the draft is drawn from them | Drafts went from 2.8 to 6.6 of 10 for likeness, 12 places, judged blind. About 113,000 tokens a photo. From a rough spot (the phone's GPS or a circle of 300 m) it finds the camera too, and the drafts are as good: 2.6 to 6.4 and 6.3, for 137,000 and 147,000 tokens |
| [`evidence/`](evidence/README.md) | Every tested photo and place, one row each, with the reason it failed | |

## `reading/`

- `given/`: the camera is known. `READER.md` is the whole brief; `get.py` fetches the map, `look.py` lays it over the photo, `make.py` turns the reading into what the draft engine of that day understood, `table.py` lists the houses it could choose from, and `agree.py` compares two readers.
- `rough/`: the camera has to be found first, from the phone's GPS (`READER.md`) or from a circle of 300 m (`READER-circle.md`).
- `to_facts_file.py` turns a reading into the format on main, [docs/photocopy/FACTS.md](../docs/photocopy/FACTS.md). Use that and not `make.py` for anything new.

## Rules

- No photos, no positions of anybody's photo, no answers of a test. A facts file holds the exact spot of somebody's photo, so it doesn't go in either.
- Before anything from here goes into the product, clear its models. LoMa's commercial weights may be used in public. RoMa v2 and Metric3D v2 aren't cleared. Not allowed in public: MASt3R, SuperPoint, OrienterNet, VGGT-1B, Cross3R. The Braunschweig photos are for noncommercial tests only.
- Never Google Street View or Google's 3D tiles: their terms forbid reading them by machine.

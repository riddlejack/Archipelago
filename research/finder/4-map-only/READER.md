# Where was this photo taken, to the meter?

You get one street photo, the map's houses around a starting point, and one tool. Find the spot where the camera stood. Nothing else: no web, no street photos, no guess at the town, no files outside your folder. Work on one ID only.

- `ID/photo.jpg` the photo. `ID/job.json` its size, its focal length in pixels and how far that may be off (`focal_give` 0.02 means 2 percent; 0.4 means it was cropped or unknown), about how high the camera was, and `reach`: how many meters the map goes each way from the start.
- `ID/map.json` houses (outline in meters, x east and y north of the start), streets, and places with names. Heights are missing for most houses. Business names can be out of date and sit up to 20 m from their door.
- `python3 cam.py` prints the tool's commands: `plan`, `names`, `view`, `crop`, `solve`.

The start is only a guess: a few meters off when `reach` is 140, up to several hundred when it is 400. **Some photos can't be placed at all**: they show no houses, or the map is of a wrong part of town and they fit nowhere on it. Then say so. A wrong answer called sure is the worst outcome; "no" is a good answer when it is true.

How to go about it (change it if you find a better way, and write down what you did):
1. Look at the photo. If it shows no house, wall or street you could find on a map, stop and answer "no". Read signs and look for them with `names`. Note street corners, gaps between houses, setbacks, bends, which sides of which houses you see.
2. `plan`, then find a place and a direction from which the map would show the same order of corners, gaps and wall directions. The facing isn't given.
3. `view` from there. Compare the drawn corners with the real ones. Move until the pattern fits.
4. Read pixels of corners, feet and wall lines (use `crop`), and let `solve` find the camera. Give 6 or more facts. Leave out what misses by more than 1.5 degrees only if you see why: chamfered corner, bay window, shop awning, a house the map lacks.
5. `view` with the answer. Do corners you did NOT use also fall in place? That is the real check.

Write `ID/answer.json` and nothing else in that folder but the tool's pictures:
{"x": 1.2, "y": -3.4, "facing": 87.0, "pitch": 2.0, "roll": 0.0, "up": 1.7,
 "fits": "sure" | "not sure" | "no",       sure = you would bet on it being within 3 m; no = the photo is not from this map, or shows nothing the map has
 "within_m": 1.5,                           how far off you think you could be
 "items": ["833,935=H116.13f", ...],        what you gave to solve in the end
 "checked": "which unused corners fell in place, which didn't",
 "steps": ["what you did, one line each, with the numbers", ...]}

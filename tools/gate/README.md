# The gate: what do drafts get wrong, anywhere?

Run this after a change to the draft engine. It draws places nobody chose, puts each drawing beside a real photo from the same spot, hour and weather, has
models from two families judge them blind, and says which causes spoil the most places, and whether the change made it better or worse. No person has to look.

What it is for is the ranking. A single place that looks bad is not a reason to fix that place.

```sh
export MAPILLARY_TOKEN=...                                    # a free one does
python tools/gate/draw.py  my-seed .cache/gate/run            # the lot, the photos, the jobs (some minutes)
python tools/gate/twins.py my-seed .cache/gate/run            # real photos against real photos

cd site && npm start &                                        # today's engine, on 8080
tools/gate/lane.sh .cache/gate/run .cache/gate/old http://127.0.0.1:8080/   # 8 minutes a place without a graphics card; two of these at once
                                                              # then the changed engine, on another port, into .cache/gate/new
python tools/gate/pack.py .cache/gate/run .cache/gate/round1 any-word --drawn old=.cache/gate/old new=.cache/gate/new
```

Give each judge `JUDGE.md` and `round1/pictures/`, never the folder above it or `round1-key.json`. Use at least two judges from each of two families of model,
in fresh sessions, one going through the pictures backwards. They write `FAMILY-1.jsonl` and so on. Then:

```sh
python tools/gate/rank.py .cache/gate/round1-key.json claude-1.jsonl claude-2.jsonl gemini-1.jsonl gemini-2.jsonl
```

## Reading it

- **Judges first.** They have to see most spoiled views and find little between two photos of one spot. If they don't, the rest says nothing.
- **Two judges of one family are nearly one judge.** They agree with each other because they are the same model. The other family is the check.
- **"hurt"** is the mean over all places, 0 to 3, so it holds both how often and how badly. "plain in" is the share of places where the fault is plain to see.
- **Old against new** is told place by place, with the range that luck alone would give. Inside that range nothing has been shown.
- A place that fails to draw counts as 0 in the comparison.

## Rules that keep it honest

- **A new seed for a verdict.** Take it from the finished code, such as its commit hash, so that nobody can tune on the places. Old seeds are for finding faults.
- **Half of each lot is closed** (`split.json`). Only its sums are told, never its pictures or notes. When the open half gets better and the closed half doesn't, the engine has learned the places and not the world.
- **Tell how many places had no photo** (`lot.json`). Photos stand where people take them, so the lot leans to roads and to countries with many contributors.
- **The same weather in every version, and dry.** `shoot.mjs` asks for the photo's date and hour, and for no rain (`&dry`): the weather record is coarse, and drew rain at 7 of 24 places whose
  photos are dry. An engine from before `&dry` was understood draws the rain, so don't compare it with a later one.
- **Look where the photo looked.** Mapillary gives a direction for photos it never solved. `draw.py` keeps only those whose spot was moved by the solving and whose direction agrees with
  the phone's compass. Without that a quarter of the drawings showed another view, and the judges blamed the engine for it.
- **A view of nothing but a wall is a finding.** Look at the spot from above before you drop such a place: where `shoot.mjs` notes `solid`, the draft itself may have put a house where the photo was taken. Drop a place only if its photo's spot is wrong: a photo from a road whose spot lies more than 10 m from any road or path (`draw.py` leaves those out in villages)
- **Nature needs a second look.** The lot asks for spots away from roads, and so it also finds photos taken on a road whose position is off. Drop those where the photo shows its own road
  and the map has none within 8 m (four of nine were such).
- **Hide the judging photo from an engine that reads street photos**, with everything else of the same drive. Otherwise it is tested on what it was shown.
- **Openly licensed photos only.** Mapillary's are CC BY-SA 4.0. No Google Street View, neither scored nor stored.
- Photos and exact spots stay in `.cache/`, which the repository ignores.

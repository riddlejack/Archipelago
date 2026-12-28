# Putting street photos in their right place with the map alone

2026-12-28. Mapillary's recorded photo positions are often 2 to 6 m off, sometimes 13. Code can now correct whole drives from building outlines alone, everywhere on Earth where the map has houses, in about 20 seconds a spot, without opening a picture. It says when it isn't sure, and that is most of the time.

**How.** Mapillary keeps with each piece of a drive (up to 75 photos) the points its photos share. Points standing over each other are walls. The whole piece is shifted and turned until those walls lie on the map's outlines (Overture). No heights, no laser. One command: `python fix.py LAT LON OUT.json`.

**Tested** against each country's laser survey: the skylines of up to 20 photos of a piece against the laser's heights, which uses neither the map nor those points. Towns by lot, rules and mark written before (RULES.md).

| sure drives with firm truth | pieces, towns | typical error before, after | within 2 m | over 4 m off | nearer than recorded |
|---|---|---|---|---|---|
| Strasbourg (tuned on), final rule | 6, 1 | 4.7, 0.5 m | 0% to 100% | 67% to 0% | 100% |
| Round 1, first rule | 51, 12 | 2.1, 1.1 m | 45% to 80% | 27% to 4% (2 pieces) | 69%, mark 75%: **missed** |
| Round 2, one more check | 40, 12 | 1.3, 0.9 m | 72% to 88% | 10% to 2% (1 piece) | 72% |

Round 2 passed all four of its marks (95% range by towns: typical error 0.7 to 1.2 m, within 2 m 74 to 96%, over 4 m 0 to 10%). The fourth, that pieces moved by 2 m or more come nearer, held for 5 of 5, which is few; in round 1 with the same check it was the same, but that round chose the check.

**Checked a second way (2026-12-28).** 28 street photos from the 14 sure drives in central Strasbourg were each placed on the city's aerial 3D model from the picture alone, by a rule fixed beforehand. That shares nothing with the outlines or with Mapillary's points. 25 got a sure answer, from all 14 drives: typically 0.6 m from the corrected spot (worst 2.9 m), against 2.8 m from the recorded one (worst 5.9 m), and nearer to the corrected one for 21 of 25. By drives: 0.5 against 2.8 m. One city center, sure drives only; the drives of photos 20, 21, 22 and 27 were helped little or not at all.

**Sure and wrong:** 1 of 40 is more than 4 m off (4.1 m; Mapillary's own place was 7.8 m off), 5 of 40 more than 2 m. None of the 40 was made worse by more than 1 m.

**What it can't do**
- It is sure of only about 1 drive piece in 5 (126 of 639 in round 2), and in 25 of 42 towns of none. It needs houses close to the street: 150 places of wall. Villages, suburbs with deep gardens and open roads get no answer.
- Unsure pieces should stay where they are: there the fit helps little (1.9 to 1.5 m) and leaves 23% more than 4 m off.
- **Facing: leave it as recorded.** That was within 2 degrees in 92% (round 1) and 98% (round 2) already; the fit's own turn is no better.
- The truth itself is good to about 1 m, so errors under that can't be told apart. Only 40 of 126 sure pieces had firm truth. For the 83 others that could be checked, the same walls laid on the laser's own height steps agree with the map within 2 m in 93%, more than 4 m apart in 5%.
- Both methods trust Mapillary's shape of a piece. A piece bent inside is caught only by the check on its two halves.
- Not covered: Asia, Africa, South America (no open laser there), England (its server asks for fewer requests; its towns dropped out).

## Run it here

    cd viewer && npm ci
    npx esbuild ../research/drives/survey.ts --bundle --format=esm --platform=node --outfile=../research/drives/survey-bundle.mjs
    cd ../research/drives && PYTHONPATH=../.. python fix.py 48.5815 7.7488 out.json

`fix.py` is the tool, with `get.py` (fetches), `lay.py` (fits), `cmp.py` (moves) and `map.mjs` (the outlines). None of these scripts carries a Mapillary token: they were run behind a proxy that signs requests to graph.mapillary.com. Elsewhere, add your own token to the requests in `get.py` as `access_token`.

Run from this folder on 2026-12-28 it took 19 s and was sure of 423 of 1,473 photos in central Strasbourg. The rest is the test: `pick.py`, `las.py`, `sky*.py`, `join.py` and `res*.py` compare with laser surveys, by the rules in RULES.md. `sky.py`, `skyj.py`, `skyj2.py` and `las.py` also need `photocopy/evidence.py` and `photocopy/passersby.py`, which were never merged: they are in commit 3413dec of the branch `claude/project-thread-5vilsi`. The towns drawn by lot and the results for every piece aren't here.

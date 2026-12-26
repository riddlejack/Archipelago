"""The round a visitor makes: spots on streets and squares that show what a place is known for, whoever worked on it."""

import json
import math
from types import SimpleNamespace as NS

import numpy as np
import pytest
import shapely

from photocopy import earth, geo, see, visit
from photocopy.raster import Grid


def town(trees=(), hill=0.0):
    """A square, 60 m each way, among houses 9 m high, a church with a tower at its north side, and streets round it."""
    g = Grid(512.0, 512, 0.0, 0.0)
    X, Z = g.centres()
    ground = np.where(X < -200, hill, 0.0).astype(np.float32)
    boxes = [shapely.box(x, z, x + 26, z + 26) for x in range(-190, 190, 34) for z in range(-190, 190, 34) if not (-60 < x + 13 < 60 and -60 < z + 13 < 60)]
    church = shapely.box(-10, -58, 10, -34)
    prints = [(b, 9.0, True) for b in boxes] + [(church, 30.0, True)]
    ways = [shapely.LineString([(v - 4, -195), (v - 4, 195)]) for v in range(-190, 200, 34)] + [shapely.LineString([(-195, v - 4), (195, v - 4)]) for v in range(-190, 200, 34)]
    f = lambda q, **p: NS(geom=q, props=p, name=None)
    w = NS(frame=geo.Frame(48.8, 14.3), grids=[g], ground=[ground], top=[ground.copy()], data=dict(footprints=prints, trees=np.array(trees, np.float32).reshape(-1, 12) if len(trees) else np.zeros((0, 12), np.float32),
           near=dict(segment=[f(q, subtype="road") for q in ways], infrastructure=[f(shapely.box(-32, -30, 32, 32), **{"class": "plaza"})])))
    w.height = lambda x, z, what="ground": g.sample(getattr(w, what)[0], np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float)))
    corners = [[float(v) for v in w.frame.latlon(*c)] for c in church.exterior.coords]
    known = [dict(name="Church", slug="church", what="church", at=[float(v) for v in w.frame.latlon(0, -46)], tall=30.0, poly=corners),
             dict(name="Market Square", slug="market-square", what="no building", at=[float(v) for v in w.frame.latlon(0, 0)], tall=0, poly=None)]
    return w, known


def tree(x, z, tall=12.0, wide=5.0):
    return [x, 0, z, tall, wide, *[0] * 7]


def test_the_round_shows_the_square_the_church_and_all_of_it_from_the_air():
    w, known = town()
    S = visit.spots(w, known)
    assert {"Market Square", "Church", "all of it, from the air"} <= {s["what"] for s in S} and len(S) <= visit.MOST
    walls = shapely.union_all([p for p, *_ in w.data["footprints"]])
    for s in S[:-1]:
        assert not walls.contains(shapely.Point(s["at"][0], s["at"][2])) and s["at"][1] == pytest.approx(visit.EYE, abs=.1)
    s = next(s for s in S if s["what"] == "Church")
    yaw = math.degrees(math.atan2(0 - s["at"][0], s["at"][2] + 46)) % 360
    assert abs((yaw - s["at"][3] + 180) % 360 - 180) < 2 and math.hypot(s["at"][0], s["at"][2] + 46) > 20  # it looks at it, and has room for its tower
    assert visit.spots(w, known) == S  # the same ones every time


def test_nobody_takes_a_picture_into_a_tree():
    w, known = town()
    a = next(s for s in visit.spots(w, known) if s["what"] == "Church")["at"]
    to = np.array([0 - a[0], -46 - a[2]]) / math.hypot(a[0], a[2] + 46)
    w, known = town([tree(a[0] + 8 * to[0], a[2] + 8 * to[1])])
    s = next(s for s in visit.spots(w, known) if s["what"] == "Church")
    assert s["at"][:3] != a[:3]
    assert visit.hidden(w, dict(s, at=a), known) == 1 and visit.hidden(w, dict(s, of=[]), known) == 0


def test_a_church_is_seen_from_before_its_doors():
    w, known = town()
    for front, side in ((180, 1), (0, -1)):
        a = next(s for s in visit.spots(w, [dict(known[0], front=front)]) if s["what"] == "Church")["at"]
        assert (a[2] + 46) * side > 0


def test_from_a_hill_one_looks_over_the_roofs():
    w, known = town(hill=30.0)
    w.data["near"]["segment"].append(NS(geom=shapely.LineString([(-215, -150), (-215, 150)]), props=dict(subtype="road"), name=None))
    s = visit.spots(w, known)[0]
    assert s["what"] == "the town from above its roofs" and s["at"][1] > 30 and 45 < s["at"][3] < 135


def test_the_round_is_reckoned_once_and_has_its_photos(tmp_path):
    w, known = town()
    (tmp_path / "scout").mkdir()
    (tmp_path / "scout" / "known.json").write_text(json.dumps(dict(known=known, cameras=[])))
    S, K = visit.round_(w, tmp_path)
    assert K == known and visit.round_(None, tmp_path)[0] == S
    church = next(s for s in S if s["what"] == "Church")
    assert visit.photos(tmp_path, church, K) is None
    (tmp_path / "scout" / "town.jpg").write_bytes(b"x")
    assert visit.photos(tmp_path, church, K).name == "town.jpg"
    (tmp_path / "scout" / "church.jpg").write_bytes(b"x")
    assert visit.photos(tmp_path, church, K).name == "church.jpg"
    assert visit.round_(w, tmp_path / "scout")[0][-1]["what"] == "all of it, from the air"  # nothing is known there: the air at least


def test_a_tall_sheet_of_photos_is_laid_side_by_side(tmp_path):
    from PIL import Image
    a = np.zeros((2000, 1000, 3), np.uint8)
    a[900:906] = 255
    Image.fromarray(a).save(tmp_path / "tall.png"), Image.fromarray(a[:700]).save(tmp_path / "wide.png")
    l, r = visit.side_by_side(tmp_path / "tall.png")
    assert abs(l.shape[0] - 903) < 5 and l.shape[0] + r.shape[0] == 1999 and len(visit.side_by_side(tmp_path / "wide.png")) == 1


def test_a_steeple_the_map_says_nothing_of_is_seen_whole():
    w, known = town()
    low = dict(known[0], tall=6.0)
    w.data["footprints"] = [(p, 9.0 if h == 30 else h, k) for p, h, k in w.data["footprints"]]
    near = next(s for s in visit.spots(w, [low]) if s["what"] == "Church")["at"]
    X, Z = w.grids[0].centres()
    w.top[0][(np.abs(X) < 10) & (np.abs(Z + 46) < 12)] = 45
    far = next(s for s in visit.spots(w, [low]) if s["what"] == "Church")["at"]
    assert math.hypot(far[0], far[2] + 46) > math.hypot(near[0], near[2] + 46)


def test_a_place_without_houses_or_streets_has_the_air():
    w, _ = town()
    w.data.update(footprints=[], near={})
    assert [s["what"] for s in visit.spots(w, [])] == ["all of it, from the air"]


# ------------------------------------------------------------------------------------------------ colours that are told outright

def test_a_colour_may_stand_for_a_word():
    say = lambda v, of="house.roof_colour": earth.touch({"fact": of, "value": v, "why": "seen in four photos"})
    say("#b98264"), say({"#b98264": .7, "#ad7258": .2, "grey": .1}), say("red", "house.wall_colour")
    for wrong in ({"#b9826": 1}, "#zzzzzz", {"reddish": 1}, {"#b98264": -1}):
        with pytest.raises(earth.No):
            say(wrong)
    with pytest.raises(earth.No):
        say("#b98264", "house.roof")


def test_the_redder_roofs_get_the_redder_of_the_told_colours():
    from photocopy import facades as fa, vernacular
    from photocopy.dossier import Fact
    mix = {"#b98264": .6, "#8a3a2c": .4}
    known = vernacular.Counted(48.8, 14.3, {"house.roof_colour": Fact("#b98264", "told", "", 1.0, mix)}.get)
    of = lambda seen: [known.painted(fa.FAMILIES["town of the middle"], "house", i, seen).roof[0] for i in range(300)]
    share = lambda roofs: np.mean([r == "#8a3a2c" for r in roofs])
    assert share(of([.7, .3, .3])) > .8 > .3 > share(of([1.3, 1.5, 1.6]))
    assert .3 < share(of(None)) < .5

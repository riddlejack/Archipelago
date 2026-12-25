"""The old temples of Java, by rule: Borobudur from the map's rings, Prambanan's from their outlines."""
from datetime import datetime, timezone
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import chandi, kit, necropolis, things
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def java(*features, lat=-7.6079, lon=110.2038, cc="ID"):
    said = {}
    w = SimpleNamespace(place={"cc": cc}, frame=SimpleNamespace(lat=lat, lon=lon), data={"near": {"building": list(features)}}, touches=[], receipt=[], said=said, when=datetime(2026, 7, 10, 1, tzinfo=timezone.utc),
                        grids=[Grid(256, 256), Grid(1024, 256)], height=lambda x, z, what="ground": np.zeros(np.broadcast(x, z).shape or (1,)))
    w.note = lambda what, how, *a, **k: said.__setitem__(what, how)
    return w


def outline(half, id_="t", at=(0, 0), hole=0.0, **props):
    q = np.concatenate([chandi._plan(half, half, chandi.STEPPED)[0] + at])
    g = shapely.Polygon(q, [chandi._plan(hole, hole, chandi.STEPPED)[0] + at] if hole else [])
    return Feature(g, {"id": id_, "class": "temple", "subtype": "religious", **props})


def borobudur():
    R = chandi.RINGS
    return [outline(63.5, "all", names={"primary": "Borobudur"}), *(outline(a[0], str(i), hole=b[0], min_height=float(a[1]), height=float(a[2])) for i, (a, b) in enumerate(zip(R[1:], R[2:]))),
            outline(8.9, "bell", min_height=26.0, height=34.0), outline(1.1, "small", at=(22, 0)), Feature(shapely.box(150, 0, 170, 12), {"id": "h"})]


def test_borobudur_goes_by_the_rings_of_the_map():
    w = java(*borobudur())
    assert chandi.take(w, "ID", []) == []
    assert [f.props["id"] for f in w.data["near"]["building"]] == ["h"] and w.said == {"old temples of Java": "inferred"}
    q, = w.data["tombs"]
    assert q["kind"] == "mandala" and q["drawn"] and [r[1:] for r in q["rings"]][:3] == [[0.0, 4.0], [4.0, 7.0], [7.0, 11.0]]
    parts, turn, c = chandi.told(w, q)
    assert abs(turn) < 1 and np.allclose(c, 0, atol=.5)
    M = things.make(things.check(parts))
    P, T, N = np.asarray(M.P), np.asarray(M.T), np.asarray(M.N)
    assert 33 < P[:, 1].max() < 38 and 124 < np.ptp(P[P[:, 1] > .1][:, 0]) < 142
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    long = np.linalg.norm(n, axis=1)
    assert np.isfinite(P).all() and np.allclose(np.linalg.norm(N, axis=1), 1, atol=.02)
    assert ((n * N[T[:, 0]]).sum(1) > -.02 * long).mean() > .99  # every stone is seen from outside
    assert necropolis.dug(w) == []  # grass grows round it, as it does not in Egypt


def test_without_the_rings_its_known_measures_stand_in():
    w = java(borobudur()[0])
    chandi.take(w, "ID", [])
    assert w.data["tombs"][0]["rings"] == [list(r) for r in chandi.RINGS] and not w.data["tombs"][0]["drawn"]


def test_one_may_walk_up_a_flight_and_round_a_gallery():
    M = things.make(things.check([{"is": "mandala", "of": "weathered", "colour": chandi.STONE, "rings": [list(r) for r in chandi.RINGS]}]))
    P, T = np.asarray(M.P), np.asarray(M.T)
    A, B, C = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]

    def floors(x, z):
        """What lies under and over a spot"""
        d = (B[:, 0] - A[:, 0]) * (C[:, 2] - A[:, 2]) - (C[:, 0] - A[:, 0]) * (B[:, 2] - A[:, 2])
        with np.errstate(all="ignore"):
            u = ((x - A[:, 0]) * (C[:, 2] - A[:, 2]) - (C[:, 0] - A[:, 0]) * (z - A[:, 2])) / d
            v = ((B[:, 0] - A[:, 0]) * (z - A[:, 2]) - (x - A[:, 0]) * (B[:, 2] - A[:, 2])) / d
            on = (abs(d) > 1e-9) & (u >= 0) & (v >= 0) & (u + v <= 1)
            return np.sort((A[:, 1] + u * (B[:, 1] - A[:, 1]) + v * (C[:, 1] - A[:, 1]))[on])
    for y, r in ((4, 55), (7, 46.6), (11, 42.8), (14, 39)):  # between the parapet and the next wall
        up = floors(9.3, r)
        assert any(abs(h - y) < .02 for h in up) and not any(y + .1 < h < y + 1.9 for h in up), (y, r, up)
    heights = [floors(.4, r) for r in np.arange(68, 55, -.2)]
    walk = 0.0
    for h in heights:
        near = [v for v in h if v < walk + .6]
        walk = max(near) if near else walk
    assert abs(walk - 4) < .1


def test_a_temple_of_prambanan_stands_as_high_as_it_was_measured_and_looks_the_right_way():
    siwa = Feature(shapely.Polygon(chandi._plan(17, 17, chandi.CROSS)[0] + (-35, 0)), {"id": "s", "class": "temple", "names": {"primary": "Candi Siwa"}})
    nandi = Feature(shapely.box(6, -7, 20, 7), {"id": "n", "class": "temple", "names": {"primary": "Candi Nandi"}})
    office = Feature(shapely.box(60, 60, 80, 70), {"id": "o", "names": {"primary": "Kantor Candi Prambanan"}})
    w = java(siwa, nandi, office, lat=-7.752, lon=110.4915)
    chandi.take(w, "ID", [])
    assert [f.props["id"] for f in w.data["near"]["building"]] == ["o"]
    a, b = w.data["tombs"]
    assert a["tall"] == 47 and 20 < b["tall"] < 26
    (one,), turn, c = chandi.told(w, b)
    assert things._turned(*chandi.SIDES[one["stairs"]], turn)[0] < -.9  # its stairs come down to the west, before the great one
    assert set(chandi.told(w, a)[0][0]["stairs"]) == set(chandi.SIDES)
    out = kit.Kit()
    assert necropolis.stand(w, out) == 2 and abs(np.asarray(out.P)[:, 1].max() - 47) < 2.5
    rows = necropolis.views(w, 380)
    assert rows and rows[0][-1] == "Candi Siwa"


@pytest.mark.parametrize("where", [dict(cc="ID", lon=115.2, lat=-8.5), dict(cc="KH", lon=103.9, lat=13.4)])
def test_a_temple_on_bali_or_elsewhere_is_left_alone(where):
    w = java(*borobudur(), **where)
    assert chandi.take(w, where["cc"], []) == [] and "tombs" not in w.data


def test_a_mown_garden_and_a_walk_of_stone_lie_round_it():
    """The first picture of Borobudur was taken from among guava bushes."""
    w = java(*borobudur(), Feature(shapely.box(60, 70, 68, 78), {"id": "hut"}))
    chandi.lay(w)
    assert "grounds" not in w.data
    chandi.take(w, "ID", [])
    w.data["near"]["segment"] = [Feature(shapely.LineString([(-150, 95), (150, 95)]), {"id": "road", "class": "residential", "width": 6.0})]
    told = shapely.box(-90, -10, -75, 10)
    w.data["grounds"] = [dict(geom=told, laid="gravel", colour=None, along=None)]
    chandi.lay(w)
    G = w.data["grounds"]
    lawn, walk = (shapely.union_all([q["geom"] for q in G if q["laid"] == k]) for k in ("grass", "stone"))
    assert lawn.area > 8000 and walk.area > 1500 and lawn.intersection(walk).area < 1 and lawn.union(walk).intersection(told).area < 1
    assert not lawn.intersects(shapely.Point(0, 95)) and walk.contains(shapely.Point(0, 85)) and lawn.contains(shapely.Point(40, 90)), "the road stays, and a path leads to each of its stairs"
    v = necropolis.views(w, 160)[0]
    c = np.array([v[1], v[2]])
    assert min(abs(c)) < 32, "all but square before one of its stairs"
    assert not (c[0] > 0 and c[1] > 80), "and no hut in the picture"

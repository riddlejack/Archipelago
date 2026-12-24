from datetime import datetime, timezone
from types import SimpleNamespace as NS

import numpy as np
import shapely

from photocopy import harbour


class Grid:
    n, cell, half, cx, cz = 256, 1.0, 128.0, 0.0, 0.0

    def centres(self):
        a = np.arange(256) - 127.5
        return np.meshgrid(a, a)

    def rc(self, x, z):
        return np.asarray(z) + 127.5, np.asarray(x) + 127.5

    def sample(self, a, x, z):
        r, c = (np.clip(np.round(v), 0, 255).astype(int) for v in self.rc(x, z))
        return np.asarray(a)[r, c]


def cove(open_sea: bool):
    """A basin 60 m wide with a town round it, or a straight shore."""
    g = Grid()
    x, z = g.centres()
    wet = (np.abs(x) < 30) & (z > -40) & (z < 60) if not open_sea else z > 0
    ground = np.where(wet, -4.0, 1.5).astype(np.float32)
    dry = [shapely.box(a, b, a + 9, b + 9) for a in range(-110, 110, 14) for b in range(-110, 100, 14)]
    houses = [NS(geom=q, props={}) for q in dry if not wet[max(int(q.bounds[1] + 115), 0):int(q.bounds[3] + 140), max(int(q.bounds[0] + 115), 0):int(q.bounds[2] + 140)].any()]
    notes = []
    return NS(data=dict(near=dict(building=houses, segment=[], land_use=[]), wet={0: wet}, water_sea=[wet]), grids=[g], ground=[ground], origin_elevation=0.0, when=datetime(2026, 5, 1, tzinfo=timezone.utc),
              frame=NS(lat=44.1, lon=9.7), place={"country": "IT"}, note=lambda *a: notes.append(a)), wet


def test_boats_lie_in_shelter_and_keep_clear(monkeypatch):
    monkeypatch.setattr(harbour.facades, "region", lambda *a: "italy")
    monkeypatch.setattr(harbour.surface, "rasterize", lambda shapes, g: np.any([shapely.contains_xy(q, *g.centres()) for q, _ in shapes], axis=0).astype(int))
    w, wet = cove(False)
    harbour.moor(w)
    got = [b for b in w.data["boats"] if not b["ashore"]]
    assert len(got) >= 5
    for b in got:
        r, c = w.grids[0].rc(b["at"][0], b["at"][2])
        assert wet[int(round(float(r))), int(round(float(c)))]
    p = np.array([[b["at"][0], b["at"][2]] for b in got])
    d = np.hypot(*(p[:, None] - p[None]).transpose(2, 0, 1)) + np.eye(len(p)) * 99
    assert d.min() > 2.4  # side by side, none inside another
    w, _ = cove(True)
    harbour.moor(w)
    assert not [b for b in w.data["boats"] if not b["ashore"]]


def test_a_boat_floats_at_its_line():
    for look in range(6):
        k = harbour.boat(dict(at=(0.0, -3.0, 0.0), way=(1.0, 0.0), long=5.0, ashore=False, look=look, kind="south"))
        y = np.asarray(k.P)[:, 1]
        assert y.min() < -3.0 < y.max() < -1.0 and len(k.T) < 1500


def test_boats_tie_up_along_the_canals_of_a_canal_town(monkeypatch):
    monkeypatch.setattr(harbour.facades, "region", lambda *a: "low")
    w, _ = cove(True)
    x, z = w.grids[0].centres()
    wet = np.abs(x) < 12
    way = lambda geom, sort: NS(geom=geom, props={"subtype": sort, "class": sort})
    bridge = NS(geom=shapely.LineString([(-40, 0), (40, 0)]), props={"subtype": "road", "class": "residential"})
    houses = [NS(geom=shapely.box(a, b, a + 9, b + 9), props={}) for a in (-32, 22) for b in range(-110, 100, 11)]
    w.data["near"].update(water=[way(shapely.box(-12, -120, 12, 120), "water"), way(shapely.LineString([(0, -120), (0, 120)]), "canal")], segment=[bridge], building=houses)
    w.data.update(water_wet=[wet], water_level=[np.full(wet.shape, -1.5)], water_sea=[None])
    w.grids[0].sample = lambda a, x, z: a[np.clip(np.rint(z + 127.5).astype(int), 0, 255), np.clip(np.rint(x + 127.5).astype(int), 0, 255)]
    harbour.moor(w)
    got = w.data["boats"]
    assert len(got) > 12
    for b in got:
        assert 8 < abs(b["at"][0]) < 11.5 and abs(b["way"][1]) > .99 and abs(b["at"][2]) > 4 and b["bank"][0] * b["at"][0] > 0
    ends = sorted((b["at"][2] - b["long"] / 2, b["at"][2] + b["long"] / 2) for b in got if b["at"][0] > 0)
    assert all(p[1] < q[0] for p, q in zip(ends, ends[1:]))


def test_boats_on_the_hard_stand_side_by_side_with_their_bows_to_the_water(monkeypatch):
    monkeypatch.setattr(harbour.facades, "region", lambda *a: "italy")
    monkeypatch.setattr(harbour.surface, "rasterize", lambda shapes, g: np.any([shapely.contains_xy(q, *g.centres()) for q, _ in shapes], axis=0).astype(int))
    w, _ = cove(False)
    w.data["near"]["land_use"] = [NS(geom=shapely.box(-60, -62, 60, -38), props={"class": "plaza"})]
    w.data["near"]["building"] = [f for f in w.data["near"]["building"] if not f.geom.intersects(shapely.box(-40, -62, 40, -38))]
    harbour.moor(w)
    got = [b for b in w.data["boats"] if b["ashore"]]
    assert len(got) >= 6
    p = np.array([[b["at"][0], b["at"][2]] for b in got])
    d = np.hypot(*(p[:, None] - p[None]).transpose(2, 0, 1)) + np.eye(len(p)) * 99
    assert d.min() > 1.9 and np.median(d.min(1)) < 3.2
    side = [b for b in got if abs(b["at"][0]) < 20 and b["at"][2] < -40]
    assert all(b["way"][1] > .9 for b in side)


def test_a_mapped_pier_is_built_with_boats_on_both_sides(monkeypatch):
    monkeypatch.setattr(harbour.facades, "region", lambda *a: "north")
    monkeypatch.setattr(harbour.surface, "rasterize", lambda shapes, g: np.any([shapely.contains_xy(q, *g.centres()) for q, _ in shapes], axis=0).astype(int))
    w, wet = cove(False)
    line = shapely.LineString([(0, 10), (0, -45)])  # drawn from the water to the shore
    w.data["near"]["infrastructure"] = [NS(geom=line, props={"class": "pier", "source_tags": [("man_made", "pier"), ("floating", "yes")]})]
    harbour.moor(w)
    (p,) = [q for q in w.data["piers"] if "half" not in q]  # (the houses' own jetties are narrower)
    assert p["floats"] and p["line"][0][1] < p["line"][-1][1] and .4 < p["high"] < .8  # told from the shore
    at = [b for b in w.data["boats"] if "berth" in b]
    assert len(at) > 8 and {b["at"][0] > 0 for b in at} == {True, False} and any(b["sort"] == "cutter" for b in at)
    for b in at:
        assert abs(b["at"][0]) - b["long"] / 2 > 1.2 and wet[int(round(b["at"][2] + 127.5)), int(round(b["at"][0] + 127.5))]
        assert len(harbour.boat(b).T) < 2500
    k = harbour.pier(p)
    y = np.asarray(k.P)[:, 1]
    assert y.max() < 1.8 and np.isfinite(np.asarray(k.P)).all()


def test_northern_houses_by_the_water_have_jetties_with_boats(monkeypatch):
    monkeypatch.setattr(harbour.facades, "region", lambda *a: "north")
    monkeypatch.setattr(harbour.surface, "rasterize", lambda shapes, g: np.any([shapely.contains_xy(q, *g.centres()) for q, _ in shapes], axis=0).astype(int))
    w, wet = cove(False)
    harbour.moor(w)
    own = [shapely.LineString(q["line"]) for q in w.data["piers"] if "half" in q]
    houses = [f.geom for f in w.data["near"]["building"]]
    assert own and all(a.distance(b) >= 17 for i, a in enumerate(own) for b in own[:i])
    assert all(q.distance(h) > 1 for q in own for h in houses)
    end = np.array([q.coords[-1] for q in own])
    assert wet[np.round(end[:, 1] + 127.5).astype(int), np.round(end[:, 0] + 127.5).astype(int)].all()  # out over the water


def test_no_jetties_in_the_south(monkeypatch):
    monkeypatch.setattr(harbour.facades, "region", lambda *a: "italy")
    monkeypatch.setattr(harbour.surface, "rasterize", lambda shapes, g: np.any([shapely.contains_xy(q, *g.centres()) for q, _ in shapes], axis=0).astype(int))
    w, _ = cove(False)
    harbour.moor(w)
    assert not [q for q in w.data["piers"] if "half" in q]


def test_boats_ashore_leave_the_way_through_a_yard_free():
    g = Grid()
    way = shapely.LineString([(-60, 0), (60, 0)])
    firm = np.abs(g.centres()[1]) < 6
    had = []
    rows = harbour._by_the_way(g, firm, [way], 20, had, np.random.default_rng(1))
    assert 8 < len(rows) <= 20 and all(2.5 < abs(z) < 5 for _, z, *_ in rows), "beside it, not on it, and no second row where there is no room"
    p = np.array(had)
    d = np.hypot(*(p[:, None] - p[None]).transpose(2, 0, 1)) + np.eye(len(p)) * 99
    assert d.min() > 2.3

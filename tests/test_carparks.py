"""Car parks: bays along the aisles the map has, rows of their own where it has none, and cars where the laser met them."""

from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import carparks, carriage
from photocopy.raster import Grid


def feature(geom, **props):
    return SimpleNamespace(geom=geom, name=None, props=props)


def place(parks, aisles=(), scan=None, land=(), hill=0.0):
    near = {"infrastructure": parks, "segment": list(aisles), "land_use": list(land)}
    w = SimpleNamespace(place={"cc": "US"}, data={"near": near, "scans": [scan]}, grids=[Grid(128, 256)], said=[])
    w.ground = [w.grids[0].centres()[1] * hill]
    w.height = lambda x, z: w.grids[0].sample(w.ground[0], x, z)
    w.note = lambda *a: w.said.append(a)
    plan = SimpleNamespace(roads=list(aisles), houses=[], box=shapely.box(-120, -120, 120, 120))
    return w, plan


def test_bays_stand_along_a_mapped_aisle_and_cars_where_the_laser_met_them():
    park = feature(shapely.box(-40, -10, 40, 10), **{"class": "parking"})
    aisle = feature(shapely.LineString([(-40, 0), (40, 0)]), subtype="road", subclass="parking_aisle", **{"class": "service"})
    high = np.zeros((256, 256))
    high[128 + 4:128 + 9, 128:128 + 20] = 1.5  # cars south of the aisle, over twenty metres
    w, plan = place([park], [aisle], SimpleNamespace(surface=high, ground=np.zeros((256, 256))))
    parks, streets = carparks.lay(w, plan, [])
    b = w.data["bays"]
    assert len(parks) == len(streets) == 1 and 50 < len(b) <= 58
    assert set(np.sign(b[:, 1])) == {-1, 1} and (np.abs(b[:, 1]) > carparks.DRIVE / 2).all()
    full = b[b[:, 3] > 0]
    assert 6 <= len(full) <= 8 and (full[:, 1] > 0).all() and (full[:, 0] > -1).all() and (full[:, 0] < 21).all()
    assert w.data["parks_paint"].shape[1] == 12 and "laser" in w.said[0][3]


def test_a_park_without_aisles_gets_rows_and_keeps_off_its_lawn():
    lawn = feature(shapely.box(-5, -20, 5, 20), **{"class": "grass"})
    w, plan = place([feature(shapely.box(-45, -20, 45, 20), **{"class": "parking"})], land=[lawn])
    parks, _ = carparks.lay(w, plan, [])
    b = w.data["bays"]
    assert len(parks) == 2 and len(b) > 60 and (b[:, 3] == -1).all() and (np.abs(b[:, 0]) > 5).all()
    c = b[:, None, :2] - b[None, :, :2]
    assert (np.hypot(*c.reshape(-1, 2).T).reshape(len(b), -1) + 9 * np.eye(len(b))).min() > 2.4  # none stands on another


def test_no_tar_for_what_lies_under_the_ground_or_on_a_roof():
    w, plan = place([feature(shapely.box(0, 0, 50, 50), source_tags=[("parking", k)], **{"class": "parking"}) for k in ("underground", "multi-storey")] + [feature(shapely.box(-50, -50, 0, 0), source_tags=[("surface", "gravel")], **{"class": "parking"})])
    assert carparks.lay(w, plan, []) == ([], []) and not len(w.data["bays"])


def test_its_tar_is_cut_in_strips_that_follow_the_ground():
    w, plan = place([feature(shapely.box(-30, -20, 30, 20), **{"class": "parking"})])
    _, (q,) = carparks.lay(w, plan, [])
    assert max(b - a for a, b, *_ in q.x) <= carparks.LANE + .5 and abs(q.length - 60) < 1 and q.kind == carriage.TAR


def test_the_rim_of_a_fountain_is_no_hedge():
    from photocopy import plants
    n = 64
    rim = {"thing": "Fountain", "at": "0,0", "parts": [{"is": "round", "of": "stone", "colour": "#cccccc", "line": [[5, 0], [5, .8], [4.6, .8], [4.6, .1]]}]}
    around = np.hypot(*np.meshgrid(np.arange(n) - 31.5, np.arange(n) - 31.5))
    scan = SimpleNamespace(ground=np.zeros((n, n)), surface=np.where(abs(around - 5) < .8, .9, 0.) + np.where(abs(around - 20) < .8, .9, 0.), roof=np.zeros((n, n)))
    g = SimpleNamespace(cx=0, cz=0, half=32, cell=1.0, n=n)
    w = SimpleNamespace(data={"scans": [scan], "classes": [np.ones((n, n), np.uint8)], "touches": [rim]}, grids=[g], frame=SimpleNamespace(xz=lambda la, lo: (lo, la)))
    low, _ = plants.ground(w)
    assert (low[around < 5] == 255).all() and ((low > 60) & (low < 250)).sum() > 60  # the hedge further out stays


def test_on_a_hillside_it_is_dug_in_and_no_car_stands_across_a_bank():
    w, plan = place([feature(shapely.box(-45, -12, 45, 12), **{"class": "parking"})], hill=.15)
    before = w.ground[0].copy()
    carparks.lay(w, plan, [])
    x, z, *_ = w.data["bays"].T.astype(float)
    assert np.abs(w.height(x, z + 1) - w.height(x, z - 1)).max() / 2 < .14
    assert np.abs(w.ground[0] - before).max() < 1.6 and np.allclose(w.ground[0][:100], before[:100])
    y = w.height(np.zeros(9), np.linspace(-6, 6, 9))
    assert (y[-1] - y[0]) / 12 < .1  # it was 15 in the hundred

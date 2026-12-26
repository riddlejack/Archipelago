"""The stone round a pool in a town's garden."""
from datetime import datetime, timezone
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import basins, kit as K, water
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def garden(pool, *houses, ditch=99, **props):
    g = Grid(256, 256)
    x, z = g.centres()
    wet = shapely.contains_xy(pool, x, z)
    w = SimpleNamespace(place={"cc": "FR"}, frame=SimpleNamespace(lat=48.8, lon=2.3), when=datetime(2026, 6, 1, 12, tzinfo=timezone.utc), origin_elevation=30.0, grids=[g], notes=[],
                        data={"near": {"building": [Feature(q, {"id": "h"}) for q in houses], "segment": [], "water": [Feature(pool, {"id": "p", **props})]}, "masoned": [pool], "water_wet": [wet],
                              "water_level": [np.where(wet, 1.5, 0).astype(np.float32)]})
    w.note = lambda *a: w.notes.append(a)
    w.height = lambda x, z: np.where(np.asarray(x) > ditch, -1.0, 1.7)
    return w


def test_a_basin_has_a_low_stone_course_level_all_the_way_round():
    pool = shapely.box(-10, -20, 10, 20)
    w, out = garden(pool), K.Kit({})
    basins.stand(w, out)
    P = np.array(out.P)
    assert P[:, 1].max() == pytest.approx(1.5 + basins.HIGH) and P[:, 1].min() < 1.5  # and it stands in the water
    assert (abs(shapely.distance(pool.exterior, shapely.points(P[:, [0, 2]]))) < .7).all()  # (at its corners a mitre reaches farther than its half breadth)
    (line, *_), = basins.kerbs(w)
    assert shapely.LineString(line).is_ring and w.notes[0][1] == "invented"


def test_the_stone_makes_way_for_a_house_at_the_water_and_a_swimming_pools_lies_low():
    w = garden(shapely.box(-10, -20, 10, 20), shapely.box(5, -5, 20, 5), **{"class": "swimming_pool"})
    (line, _, high), = basins.kerbs(w)
    assert not shapely.LineString(line).intersects(shapely.box(5, -5, 20, 5)) and water.BRIM < high < .3


def test_no_water_no_stone():
    w = garden(shapely.box(-10, -20, 10, 20))
    w.data["water_wet"][0][:] = False
    out = K.Kit({})
    basins.stand(w, out)
    assert not out.P and not w.notes


def test_a_basin_that_stands_over_lower_ground_has_a_wall_down_to_it():
    w, out = garden(shapely.box(-10, -20, 10, 20), ditch=10.5), K.Kit({})
    basins.stand(w, out)
    P = np.array(out.P)
    assert P[P[:, 0] > 9.5, 1].min() < -1 and P[P[:, 0] < -9.5, 1].min() > .9


def test_a_basin_below_its_lawn_has_a_wall_up_to_it():
    w, out = garden(shapely.box(-10, -20, 10, 20)), K.Kit({})
    w.height = lambda x, z: np.where(np.asarray(x) > 10.5, 4.0, 1.7)
    basins.stand(w, out)
    P = np.array(out.P)
    assert P[P[:, 0] > 9.5, 1].max() == pytest.approx(4.1) and P[P[:, 0] < -9.5, 1].max() < 2


def test_the_page_is_told_where_the_stone_lies():
    w = garden(shapely.box(-10, -20, 10, 20))
    basins.stand(w, K.Kit({}))
    (rim,) = w.data["rims"]
    assert max(rim[::2]) == pytest.approx(9.9, abs=.05) and rim[:2] == rim[-2:]


def test_a_path_over_a_channel_lies_on_a_slab_and_not_on_its_floor():
    way = lambda *p: Feature(shapely.LineString(p), {"id": "s", "class": "footway", "subtype": "road"})
    w = garden(shapely.box(-2.5, -20, 2.5, 20))
    w.data["near"]["segment"] = [way((-15, 5), (15, 5)), way((-15, 30), (15, 30)), way((0, -30), (0, 30))]  # across it, past its end, and all along it
    basins.bridged(w)
    (p, wide, top), = w.data["slabs"]
    assert abs(p[:, 0]).max() == pytest.approx(2.75) and 1.7 <= top < 2 and wide >= 1.6
    pool = shapely.box(-2.5, -20, 2.5, 20)
    assert len(w.data["near"]["segment"]) == 5 and not any(s.geom.intersects(pool) for s in w.data["near"]["segment"])
    out = K.Kit({})
    basins.stand(w, out)
    P = np.array(out.P)
    over = P[(abs(P[:, 2] - 5) < 2.5) & (abs(P[:, 0]) < 2)]
    assert len(over) and over[:, 1].min() > 1.3  # the water goes on beneath it
    assert all(shapely.LineString(line).distance(shapely.Point(2.6, 5)) > .5 for line, *_ in basins.kerbs(w))

"""Walls beside the roads that climb to a bridge."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import rampart
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def ramp(cover=50, more=()):
    """A street along x that a bank carries up to a metre and a half toward the east, on level ground."""
    g = Grid(64, 128)
    x, z = np.broadcast_arrays(*g.centres())
    high = np.clip((x + 30) / 40, 0, 1.0) * 1.5 * (x < 40)
    field = np.maximum(high - np.maximum(abs(z) - 5.6, 0) / 2, 0).astype(np.float32)
    street = Feature(shapely.LineString([(-60, 0), (40, 0)]), {"subtype": "road", "class": "residential"})
    w = SimpleNamespace(grids=[g], ground=[field.copy()], notes=[],
                        data={"near": {"segment": [street, *more], "building": []}, "covers": [np.full((128, 128), cover, np.uint8)], "ramps": (field, (abs(z) <= 5.6) & (high > .02)), "embanked": []})
    w.note = lambda *a: w.notes.append(a)
    return w, field


def test_between_houses_the_side_of_a_ramp_is_a_wall():
    w, field = ramp()
    rampart.lay(w)
    g, h = w.grids[0], w.ground[0]
    assert "ramps" not in w.data and len(w.data["embanked"]) > 3
    x, z = np.broadcast_arrays(*g.centres())
    beside = (abs(z) > 7) & (abs(z) < 9) & (x > 0) & (x < 35)
    assert field[beside].max() > .3 and h[beside].max() < .02  # the quay goes on level to its foot
    on = (abs(z) < 4) & (x < 36)
    assert np.allclose(h[on], field[on])  # and the street is as it was
    for p, top, foot, under, way in w.data["embanked"]:
        t = p[-1] - p[0]
        assert abs(p[len(p) // 2, 1] * t[0]) > 0 and (p[len(p) // 2, 1] * t[0] > 0) and not under  # the high ground lies on the same side of each
        assert (top - foot).max() < 1.7 and (top >= foot).all()


def test_in_the_country_it_stays_a_bank():
    w, field = ramp(cover=30)
    rampart.lay(w)
    assert not w.data["embanked"] and np.array_equal(w.ground[0], field)


def test_where_a_way_comes_up_beside_it_there_is_no_wall():
    lane = Feature(shapely.LineString([(20, -40), (20, 0)]), {"subtype": "road", "class": "footway"})
    w, field = ramp(more=[lane])
    rampart.lay(w)
    walls = shapely.union_all([shapely.LineString(q[0]) for q in w.data["embanked"]])
    assert walls.distance(shapely.Point(20, -5.6)) > .8 and walls.distance(shapely.Point(20, 5.6)) < .8


def test_a_path_that_ends_on_the_ramp_leaves_no_gap_in_its_wall():
    walk = Feature(shapely.LineString([(20, 0), (20, 5.2)]), {"subtype": "road", "class": "footway"})
    w, _ = ramp(more=[walk])
    rampart.lay(w)
    assert shapely.union_all([shapely.LineString(q[0]) for q in w.data["embanked"]]).distance(shapely.Point(20, 5.6)) < .8

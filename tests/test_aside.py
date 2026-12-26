"""Walks along the brink of a wall, and walks over it."""

from dataclasses import dataclass, field
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import aside, stairs
from photocopy.raster import Grid


@dataclass
class Way:
    geom: object
    props: dict = field(default_factory=lambda: {"class": "footway"})
    name: str | None = None


def _quay(*lines, houses=()):
    """A street five metres over the walk at the foot of its wall, which wavers by a metre as a survey's walls do."""
    g = Grid(48, 96)
    x, z = g.centres()
    h = np.where(z < np.sin(x / 2), 5.0, 0.0).astype(np.float32)
    near = {"segment": [Way(shapely.LineString(q)) for q in lines], "building": [Way(q) for q in houses]}
    w = SimpleNamespace(grids=[g], ground=[h], data={"near": near}, note=lambda *a: None)
    w.height = lambda x, z: g.sample(w.ground[0], np.asarray(x, float), np.asarray(z, float))
    return w


def _steps(w, line):
    q = shapely.get_coordinates(shapely.line_interpolate_point(line, np.linspace(0, line.length, int(line.length) + 1)))
    return int((np.abs(np.diff(w.height(*q.T))) > aside.WALL).sum())


def test_a_walk_on_the_brink_steps_aside_onto_the_level():
    w = _quay([(-40, -6), (-30, 0), (30, 0), (40, -6)])
    way = w.data["near"]["segment"][0]
    was = way.geom
    assert _steps(w, was) > 6
    assert aside.walks(w) == 1
    assert _steps(w, way.geom) == 0
    assert way.geom.hausdorff_distance(was) < aside.FAR and way.geom.coords[0] == was.coords[0] and way.geom.coords[-1] == was.coords[-1]


def test_a_walk_on_the_level_stays_where_the_map_has_it():
    w = _quay([(-40, -8), (40, -8)], [(-40, 12), (40, 9)])
    was = [f.geom for f in w.data["near"]["segment"]]
    assert aside.walks(w) == 0 and aside.stepped(w) == (0, 0)
    assert [f.geom for f in w.data["near"]["segment"]] == was


def test_a_way_that_came_to_such_a_walk_still_comes_to_it():
    w = _quay([(-40, -6), (-30, 0), (30, 0), (40, -6)], [(5, -20), (5, 0)])
    aside.walks(w)
    walk, other = (f.geom for f in w.data["near"]["segment"])
    assert walk.distance(shapely.Point(other.coords[-1])) < .05


def test_a_stair_is_built_where_a_walk_crosses_a_wall():
    w = _quay([(0, -20), (0, 30)])
    assert aside.stepped(w) == (1, 0)
    kinds = [f.props["class"] for f in w.data["near"]["segment"]]
    assert kinds == ["footway", "steps", "footway"]
    (shape, t), = stairs.things(w)
    at, _, y = t["run"]
    assert abs(y[0]) < .1 and abs(y[-1] - 5) < .1 and at[0, 1] > at[-1, 1]
    assert (y[-1] - y[0]) / shapely.LineString(at).length < .8
    assert all(_steps(w, f.geom) == 0 for f in w.data["near"]["segment"] if f.props["class"] != "steps")


def test_without_room_for_a_stair_the_walk_ends_at_the_brink():
    w = _quay([(0, -20), (0, 30)], houses=[shapely.box(-6, 5, 6, 12)])
    assert aside.stepped(w) == (0, 1)
    left = [f for f in w.data["near"]["segment"]]
    assert {f.props["class"] for f in left} == {"footway"} and len(left) == 2
    assert all(_steps(w, f.geom) == 0 for f in left)

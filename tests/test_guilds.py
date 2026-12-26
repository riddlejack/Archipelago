"""The guild houses round the great squares of Brabant and Flanders (photocopy/guilds.py)."""
from types import SimpleNamespace as NS

import numpy as np
import pytest
import shapely

from photocopy import buildings as B, facades as fa, gevels, guilds


def world(name="Grand-Place - Grote Markt", cc="BE"):
    square = NS(geom=shapely.box(0, 0, 60, 90), props={"names": {"primary": name}, "class": "pedestrian"})
    return NS(place={"cc": cc}, data={"near": {"segment": [], "land_use": [square]}})


def test_a_square_is_known_by_its_name():
    assert guilds.square(world()) is not None and guilds.square(world("Place Royale")) is None and guilds.square(world(cc="US")) is None
    ground = guilds.square(world())
    assert guilds.looks_on(ground, {}, shapely.box(62, 10, 80, 17)) and not guilds.looks_on(ground, {}, shapely.box(75, 10, 90, 17))
    assert not guilds.looks_on(ground, {"class": "townhall"}, shapely.box(62, 10, 80, 17)) and not guilds.looks_on(ground, {"what": "church"}, shapely.box(62, 10, 80, 17))


def test_no_two_side_by_side_end_alike():
    ground = guilds.square(world())
    jobs = [B.Job(shapely.box(62, y, 78, y + 7), 0, 0, 15, 0, None, None, fa.FAMILIES["tenement"], 7, True, {"guild": 1}) for y in range(0, 84, 7)]
    guilds.turns(jobs, ground)
    ends = [guilds.gable(j.tags["guild"], 7) for j in jobs]
    assert sum(a == b for a, b in zip(ends, ends[1:])) <= 1 and len(set(ends)) == 4


@pytest.mark.parametrize("kind", ["tier", "step", "neck", "bell"])
def test_its_gable_is_never_under_its_roof(kind):
    ts, ys = [0, .5, 1], [14.0, 18.5, 14.0]
    line = gevels.outline(kind, 7.0, ts, ys)
    assert all(y >= np.interp(s, [0, 3.5, 7], ys) - 1e-6 for s, y in line)


@pytest.mark.parametrize("wide", [7.0, 60.0])
def test_a_front_has_its_orders_and_gilding(wide):
    f = guilds.family(50.85, 1)
    edges = np.array([[B.FRONT, -1e9, 0, 0, 9]] + [[B.SIDE, -1e9, 0, 0, 9]] * 3, float)
    box = shapely.Polygon([(0, 0), (wide, 0), (wide, 14), (0, 14)])
    ring = np.concatenate(B.rings(box))
    k = next(i for i in range(4) if abs(ring[i][1]) + abs(ring[(i + 1) % 4][1]) < .1)
    edges = np.roll(edges, k, 0)
    j = B.Job(box, 0, 0, guilds.height(f, box, 1, None, 50.85), 0, None, None, f, 1, True, {"guild": 1}, edges=edges)
    got = B.assemble([j], ["a"])
    assert got["position"].shape[0] > 1500
    assert (got["kind"] == B.GILT).any()


def test_a_front_drawn_in_ten_pieces_gets_one_pediment():
    x = np.array([0, 5, 6, 14, 14.8, 20, 28, 33, 40.0])
    R = np.vstack([np.column_stack([x, .1 * x]), [[40, -15], [0, -15]]])
    front = np.ones(len(R), bool)
    line = guilds.broadside(R, front, (20.0, 40.0))
    assert line is not None and np.allclose(line[0], (0, 0)) and np.allclose(line[-1], (40, 4))
    assert guilds.broadside(R, np.arange(len(R)) < 8, (20.0, -400.0)) is None  # its back is to that square
    assert guilds.broadside(R * .4, front, (20.0, 40.0)) is None  # too short for one


def test_a_hall_on_the_square_lies_under_one_roof():
    hall = shapely.unary_union([shapely.box(0, 0, 30, 24), shapely.box(12, 24, 18, 26)])
    (roof,), top = B.roofs.one_hip(hall, 14.0, 1.1, 7.0), lambda x, z: float(roof.top(np.array([x]), np.array([z]))[0])
    assert top(15, 0) == pytest.approx(14) and top(0, 12) == pytest.approx(14) and top(15, 13) == pytest.approx(21, abs=.3)
    assert not B.roofs.one_hip(shapely.unary_union([shapely.box(0, 0, 30, 8), shapely.box(0, 0, 8, 30)]), 14.0, 1.1, 7.0)

"""Which quarters are subdivisions, where their garages are, and what stands on their fronts."""

import math

import numpy as np
import pytest
import shapely

from photocopy import buildings as B, facades as fa, suburb


def grid(step=100, half=400):
    return [shapely.LineString(c) for v in range(-half, half + 1, step) for c in ([(v, -half), (v, half)], [(-half, v), (half, v)])]


def bent(half=400):
    out = []
    for k in range(9):
        t = np.linspace(0, 2 * math.pi, 40)
        out.append(shapely.LineString(np.column_stack([-half + t / (2 * math.pi) * 2 * half, -half + k * 100 + 45 * np.sin(2 * t + k)])))
    return out


def rows(n=14, step=50, area=200.0, spread=0.0, seed=1):
    r = np.random.default_rng(seed)
    at = np.array([(x * step, z * step) for x in range(-n // 2, n // 2) for z in range(-n // 2, n // 2)], float)
    return at, area * np.exp(r.normal(0, spread, len(at)))


NONE = np.zeros((0, 2))


def test_bent_streets_of_like_houses_are_a_subdivision_and_a_grid_is_none():
    at, area = rows(spread=.15)
    here = np.zeros((1, 2))
    assert suburb.quarter(here, bent(), at, area, NONE)[0] >= suburb.ENOUGH
    assert suburb.quarter(here, grid(), at, area, NONE)[0] < suburb.ENOUGH


def test_old_places_on_winding_roads_are_none():
    here = np.zeros((1, 2))
    at, area = rows(spread=.15)
    assert suburb.quarter(here, bent(), at, area * .5, NONE)[0] < suburb.ENOUGH  # small houses
    assert suburb.quarter(here, bent(), at[::2] + 9, area[::2], at + 20)[0] < suburb.ENOUGH  # a shed behind every one
    mixed = rows(spread=.75)[1]
    assert suburb.quarter(here, bent(), at, mixed, NONE)[0] < suburb.ENOUGH  # of every size
    assert suburb.quarter(here, bent(), at[:8], area[:8], NONE)[0] == 0  # a few farms


HOUSE = [(0, 0), (16, 0), (16, 12), (6.4, 12), (6.4, 16), (0, 16)]  # a wing of 6.4 m stands four metres forward, to the street in the south


def garage(key="a", ring=HOUSE, drives=None, have=(1, 1, 1)):
    lines = np.array([shapely.LineString([(-60, 32), (60, 32)])], dtype=object)
    return suburb.garage(np.array(ring, float), key, shapely.STRtree(lines), lines, have, drives)


def test_the_garage_is_the_wing_that_stands_forward():
    g = garage()
    assert g["at"] == pytest.approx([3.2, 16]) and g["wide"] == pytest.approx(6.4) and g["two"]
    d = g["along"]
    assert (-d[1], d[0]) == pytest.approx((0, 1))  # its way out is to the street


def test_a_drive_on_the_map_says_which_end():
    box = [(0, 0), (18, 0), (18, 11), (0, 11)]
    for x in (3.0, 15.0):
        g = garage(ring=box, drives=shapely.LineString([(x, 13), (x, 32)]))
        assert abs(g["at"][0] - x) < 1


def test_a_narrow_house_has_none():
    assert garage(ring=[(0, 0), (7, 0), (7, 14), (0, 14)]) is None


def test_a_drive_joins_its_street():
    s = suburb._joined(shapely.LineString([(0, 0), (50, 0), (90, 30)]), [(20.0, 0.0), (49.95, 0.0)])
    assert list(s.coords) == [(0, 0), (20, 0), (50, 0), (90, 30)]


def house(bricks, only=False):
    f = fa.FAMILIES["suburb house"]
    poly = shapely.Polygon(HOUSE)
    tags = {"id": "a"}
    j = B.Job(poly, 0.0, 0.0, 5.6, 0, None, "gabled", f, 7, True, tags)
    ring = B.rings(poly)[0]
    n = len(ring)
    edges = []
    fronts, door = {}, None
    for k in range(n):
        a, b = ring[k], ring[(k + 1) % n]
        south = abs(a[1] - b[1]) < .01 and a[1] > 11
        edges.append([B.FRONT if south else B.SIDE, -1e9, 0, 0, 9])
        if south:
            L = abs(a[0] - b[0])
            fronts[k] = [(0.0, L, "garage" if a[1] > 15 else "wall")]
            door = (k, L / 2) if a[1] < 15 else door
    j.edges = np.array(edges, float)
    j.tags = {**tags, "suburb": dict(fronts=fronts, door=door, bricks=bricks)}
    if only:
        j.tags["suburb"]["only"] = f
        j.family = fa.FAMILIES["suburb brick"]
    return j


def heads(out):
    return out[6][out[6][:, 1] > 0]  # (the first row says nothing)


def test_one_front_door_and_one_garage():
    rows_ = heads(B.build_one(house(False)))
    low = rows_[:, 7].astype(int) // 4 % 4
    assert (low == fa.GARAGE).sum() == 1
    assert (rows_[:, 8] >= 0).sum() == 1
    assert rows_[low == fa.GARAGE][0][8] == -1  # nobody's front door is in the garage's wall


def test_bricks_stand_before_the_ground_floor_only():
    main, bricks = B.build_one(house(True)), B.build_one(house(True, only=True))
    assert (heads(main)[:, 8] >= 0).sum() == 0 and (heads(bricks)[:, 8] >= 0).sum() == 1  # the door is in the bricks
    assert len(heads(bricks)) == 2
    P = bricks[0]
    assert P[:, 1].max() < 3.4 and P[:, 2].max() == pytest.approx(16 + suburb.PROUD, abs=.06)
    south = main[0][(main[3] == B.WALL) & (main[0][:, 2] > 15.9) & (main[1][:, 2] > .9)]
    assert south[:, 1].min() > 2  # and boards begin where they end


def test_who_builds_with_what():
    assert suburb.habit({"cc": "US", "rc": "US-GA"})[0] > .3 > suburb.habit({"cc": "US", "rc": "US-IL"})[0]
    assert suburb.habit({"cc": "CA", "rc": "CA-ON"})[0] > .5


def test_the_dry_west_keeps_its_stucco():
    class W:
        place = {"cc": "US", "rc": "US-AZ"}
    assert suburb.family(W, "a", fa.FAMILIES["ranch stucco"], 5, 1).name == "ranch stucco"
    assert suburb.family(W, "a", fa.FAMILIES["us house"], 5, 1).name == "suburb house"


def test_a_wing_the_laser_found_keeps_its_garage():
    """The front is one wall on the map, and the laser cuts it where the low wing ends, a little beyond the garage."""
    j = house(False)
    j.poly = shapely.Polygon([(0, 0), (18, 0), (18, 12), (0, 12)])
    ring = B.rings(j.poly)[0]
    k = next(k for k in range(4) if ring[k][1] == ring[(k + 1) % 4][1] == 12)
    j.edges = np.array([[B.FRONT if i == k else B.SIDE, -1e9, 0, 0, 9] for i in range(4)], float)
    j.tags["suburb"] = dict(fronts={k: [(0.0, 6.2, "garage"), (6.2, 18.0, "wall")]}, door=(k, 8.8), bricks=False)
    from photocopy.roofs import FLAT, Block
    cut = [Block(shapely.box(0, 0, 7.4, 12), [(0, 0, 3.0)], FLAT), Block(shapely.box(7.4, 0, 18, 12), [(0, 0, 5.8)], FLAT)]
    M = B.Mesh()
    B.stand(j, M, cut, np.random.default_rng(1))
    rows_ = np.array(M.rows)
    rows_ = rows_[(rows_[:, 1] > 0) & (rows_[:, 7].astype(int) % 4 == B.FRONT)]
    garage_ = rows_[rows_[:, 7].astype(int) // 4 % 4 == fa.GARAGE]
    assert len(garage_) == 1 and garage_[0][1] == pytest.approx(7.4)
    assert (rows_[:, 8] >= 0).sum() == 1


def test_cars_stand_on_the_drives_and_not_on_the_walk():
    class W:
        data = {"near": {"segment": [suburb.Feature(shapely.LineString([(k * 20, 0), (k * 20, 18)]), {"id": f"{k}/drive", "drive": 5.4}) for k in range(60)]
                         + [suburb.Feature(shapely.LineString([(0, 50), (0, 60)]), {"id": "short/drive", "drive": 5.4})]}}
    c = suburb.cars(W)
    assert 25 < len(c) < 70
    assert c[:, 1].min() >= 2.9 and c[:, 1].max() < 6.2  # the road and the walk are twelve metres off
    assert (np.cos(c[:, 2]) < 0).mean() > .6  # noses to the garage

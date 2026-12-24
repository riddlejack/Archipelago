"""Which quarters are subdivisions, where their garages are and the drives to them, and what stands on their fronts."""

import math

import numpy as np
import pytest
import shapely

from photocopy import buildings as B, facades as fa, tract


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
    assert tract.quarter(here, bent(), at, area, NONE)[0] >= tract.ENOUGH
    assert tract.quarter(here, grid(), at, area, NONE)[0] < tract.ENOUGH


def test_old_places_on_winding_roads_are_none():
    here = np.zeros((1, 2))
    at, area = rows(spread=.15)
    assert tract.quarter(here, bent(), at, area * .5, NONE)[0] < tract.ENOUGH  # small houses
    assert tract.quarter(here, bent(), at[::2] + 9, area[::2], at + 20)[0] < tract.ENOUGH  # a shed behind every one
    mixed = rows(spread=.75)[1]
    assert tract.quarter(here, bent(), at, mixed, NONE)[0] < tract.ENOUGH  # of every size
    assert tract.quarter(here, bent(), at[:8], area[:8], NONE)[0] == 0  # a few farms


HOUSE = [(0, 0), (16, 0), (16, 12), (6.4, 12), (6.4, 16), (0, 16)]  # a wing of 6.4 m stands four metres forward, to the street in the south


def garage(key="a", ring=HOUSE, drives=None, have=(1, 1)):
    lines = np.array([shapely.LineString([(-60, 32), (60, 32)])], dtype=object)
    return tract.garage(np.array(ring, float), key, shapely.STRtree(lines), lines, have, drives)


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
    j.tags = {**tags, "tract": dict(fronts=fronts, door=door, bricks=bricks)}
    if only:
        j.tags["tract"]["only"] = f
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
    assert P[:, 1].max() < 3.4 and P[:, 2].max() == pytest.approx(16 + tract.PROUD, abs=.06)
    south = main[0][(main[3] == B.WALL) & (main[0][:, 2] > 15.9) & (main[1][:, 2] > .9)]
    assert south[:, 1].min() > 2  # and boards begin where they end


def test_who_builds_with_what():
    assert tract.habit({"cc": "US", "rc": "US-GA"})[0] > .3 > tract.habit({"cc": "US", "rc": "US-IL"})[0]
    assert tract.habit({"cc": "CA", "rc": "CA-ON"})[0] > .5


def test_the_dry_west_keeps_its_stucco():
    class W:
        place = {"cc": "US", "rc": "US-AZ"}
    assert tract.family(W, "a", fa.FAMILIES["ranch stucco"], 5, 1).name == "ranch stucco"
    assert tract.family(W, "a", fa.FAMILIES["us house"], 5, 1).name == "suburb house"


def test_a_wing_the_laser_found_keeps_its_garage():
    """The front is one wall on the map, and the laser cuts it where the low wing ends, a little beyond the garage."""
    j = house(False)
    j.poly = shapely.Polygon([(0, 0), (18, 0), (18, 12), (0, 12)])
    ring = B.rings(j.poly)[0]
    k = next(k for k in range(4) if ring[k][1] == ring[(k + 1) % 4][1] == 12)
    j.edges = np.array([[B.FRONT if i == k else B.SIDE, -1e9, 0, 0, 9] for i in range(4)], float)
    j.tags["tract"] = dict(fronts={k: [(0.0, 6.2, "garage"), (6.2, 18.0, "wall")]}, door=(k, 8.8), bricks=False)
    from photocopy.roofs import FLAT, Block
    cut = [Block(shapely.box(0, 0, 7.4, 12), [(0, 0, 3.0)], FLAT), Block(shapely.box(7.4, 0, 18, 12), [(0, 0, 5.8)], FLAT)]
    M = B.Mesh()
    B.stand(j, M, cut, np.random.default_rng(1))
    rows_ = np.array(M.rows)
    rows_ = rows_[(rows_[:, 1] > 0) & (rows_[:, 7].astype(int) % 4 == B.FRONT)]
    garage_ = rows_[rows_[:, 7].astype(int) // 4 % 4 == fa.GARAGE]
    assert len(garage_) == 1 and garage_[0][1] == pytest.approx(7.4)
    assert (rows_[:, 8] >= 0).sum() == 1



def test_the_drive_goes_to_the_garage_and_without_one_there_is_no_garage():
    from types import SimpleNamespace as N
    from photocopy import suburb as streets
    f = lambda g, **p: N(geom=g, props=p, name=p.get("name"))
    street = f(shapely.LineString([(-120, 32), (120, 32)]), subtype="road", **{"class": "residential"})
    homes = [f(shapely.Polygon([(x + a, z) for a, z in HOUSE]), id=str(x)) for x in (-60, 0, 60)]
    wall = f(shapely.box(60, 20, 66, 25), id="shed")
    w = N(place={"cc": "US", "rc": "US-IL"}, grids=[N(cx=0, cz=0, half=200)], data={"bulbs": [], "near": {"building": [*homes, wall]}})
    told = lambda x: dict(at=[x + 3.2, 16.0], along=[1.0, 0.0], wide=6.4, two=True, seen=None, tar=True)
    w.data["tract"] = {"-60": {}, "0": told(0), "60": told(60)}
    got = streets._drives(w, [street], [street], *streets._homes(w))
    assert len(got) == 1  # one house has no garage, and before another's stands a shed
    shape, tar, start, way, wide, _ = got[0]
    assert tar and tuple(start) == pytest.approx((3.2, 16)) and tuple(way) == pytest.approx((0, 1)) and 5 < wide < 6
    assert w.data["tract"]["0"] and not w.data["tract"]["60"]


def test_a_hip_roof_with_a_strip_beside_it_is_one_roof():
    """Straight cuts part it into slopes that would each end in a gable of its own."""
    from photocopy import roofs as R
    r = np.random.default_rng(4)
    x, z = r.uniform(0, 18, 260), r.uniform(0, 12, 260)
    hip = [(.45, 0, 5.0), (-.45, 0, 5 + .45 * 18), (0, .45, 5.0), (0, -.45, 5 + .45 * 12)]
    whole = R.Block(shapely.box(0, 0, 18, 12), hip, R.HIP)
    y = whole.top(x, z) + r.normal(0, .05, 260)
    cut = [R.Block(shapely.box(0, 0, 6, 12), hip[:1], R.SHED), R.Block(shapely.box(6, 0, 12, 12), hip[2:], R.GABLE), R.Block(shapely.box(12, 0, 18, 12), hip[1:2], R.SHED)]
    got = R._hipped(cut, x, z, y)
    assert len(got) == 1 and got[0].kind == R.HIP and len(got[0].planes) == 4 and got[0].poly.area == pytest.approx(216, rel=.01)
    lower = [cut[0], R.Block(shapely.box(6, 0, 18, 12), [(0, .45, 2.0), (0, -.45, 2 + .45 * 12)], R.GABLE)]  # a wing three metres lower is one of its own
    assert len(R._hipped(lower, x, z, np.where(x < 6, lower[0].top(x, z), lower[1].top(x, z)))) == 2


def test_a_wall_keeps_its_upper_floor_where_the_roof_slides_down_over_the_garage():
    ring = B.rings(shapely.box(0, 0, 18, 12))[0]
    slide = [(0, .45, 5.4), (0, -.45, 5.4 + .45 * 12), (-.45, 0, 2.6 + .45 * 18)]  # level at 5.4 m, and from x = 11.8 down to 2.6 m
    got = B._slid(ring, slide)
    assert len(got) == 6 and sorted(round(float(x), 1) for x, _ in got) == [0, 0, 11.8, 11.8, 18, 18]
    assert len(B._slid(ring, [(.45, 0, 3), (-.45, 0, 3 + .45 * 18)])) == 4  # a gable is one wall
    assert len(B._slid(ring, [(.45, 0, 5), (-.45, 0, 5 + .45 * 18), (0, .45, 5), (0, -.45, 5 + .45 * 12)])) == 4  # and so are those under a hip roof

from types import SimpleNamespace

import numpy as np
import shapely
from scipy import ndimage

from photocopy import windowrock
from photocopy.raster import Grid


class Named:
    def __init__(self, name, x, z, kind="historic_site"):
        from shapely.geometry import Point
        self.name, self.geom, self.props = name, Point(x, z), {"basic_category": kind}


class World:
    def __init__(self, **near):
        self.data = {"near": near}


def flown(open_=True, seed=3):
    """What a laser that comes in at a slant sees of an arch 24 m long and 4 m thick on a gentle slope: 14 m up, with an opening 12 m wide and 9 m high."""
    rng = np.random.default_rng(seed)
    n = 60000
    x, z = rng.uniform(-40, 40, (2, n))
    ground = lambda x, z: .08 * x
    top = lambda s: 14 - .06 * s**2
    y = np.full(n, np.nan)
    # down each beam from 20 m: it drifts 8 m sideways on its way
    for h in np.arange(20, -5, -.1):
        a, b = x, z + .4 * h
        rock = (np.abs(a) < 12) & (np.abs(b) < 2) & (h < top(a) + ground(a, b))
        if open_:
            rock &= ~((np.abs(a) < 6) & (h < 9 - .08 * a**2 + ground(a, b)))
        hit = np.isnan(y) & (rock | (h <= ground(a, b)))
        y[hit] = h
    return x, y, z + .4 * y


def test_an_arch_is_found_with_its_opening_and_a_wall_is_none():
    g = Grid(40, 160)
    for open_ in (True, False):
        P = flown(open_)
        lab = windowrock.slabs(windowrock._top(*P, g), g.cell)
        assert lab.max() >= 1
        big = np.argmax(np.bincount(lab.ravel())[1:]) + 1
        q = windowrock.through(P, lab == big, g)
        if not open_:
            assert q is None
            continue
        a, b = q["open"]
        assert 9 <= b - a <= 15 and np.hypot(*windowrock._mid(q)) < 2.5
        f, s, y, d = windowrock.body(q, lambda x, z: .08 * x, .3)
        X, Z = windowrock._world(q, s[:, None], d[None])
        mid = np.unravel_index(np.argmin(np.hypot(X, Z)), X.shape)
        at = lambda h: f[mid[0], int((h - y[0]) / .3), mid[1]]
        assert at(4) > 0 and at(12) < 0 and at(16) > 0  # air, stone, air
        assert ndimage.label(f < 0)[1] == 1  # in one piece


def test_which_names_are_arches():
    names = {"Delicate Arch": 1, "Landscape Arch": 1, "Delicate Arch Trail": 0, "Arches National Park": 0, "Marble Arch": 0, "La Porte d'Aval": 1, "Rocher Percé": 1, "Arc de Triomphe": 0, "Durdle Door": 1, "Durdle Door Beach": 0}
    w = World(place=[Named(n, 50 * i, 0) for i, n in enumerate(names)])
    assert {n for n, *_ in windowrock.named(w)} == {n for n, yes in names.items() if yes}


def test_nothing_hangs_in_the_air():
    f = np.ones((20, 20, 6), np.float32)
    f[2:18, 15:18, 1:5] = -1  # a span
    f[2:5, :18, 1:5] = f[15:18, :18, 1:5] = -1  # on two feet
    f[9:11, 6:9, 2:4] = -1  # and a stone in the opening
    out = windowrock._rests(f, np.arange(20) * .5, np.zeros((20, 6)), .5)
    assert (out[9:11, 6:9, 2:4] > 0).all()
    assert ((out < 0) == (f < 0))[:, 10:].all() and (out[2:5, 0, 1:5] < 0).all()


def test_a_firm_called_arch_turns_no_office_into_rock():
    """Arch Global Advisors, on Fifth Avenue."""
    f = lambda name, geom, **p: SimpleNamespace(name=name, geom=geom, props=p)
    town = [f(None, shapely.box(i * 22, 6, i * 22 + 20, 30)) for i in range(-4, 5)]
    near = {"place": [f("Arch Global Advisors", shapely.Point(5, 0))], "land": [f("Sea Arch", shapely.Point(5, 1))]}
    names = lambda houses: [n for n, *_ in windowrock.named(SimpleNamespace(data={"near": {**near, "building": houses}}))]
    assert names([]) == ["Sea Arch"]
    assert names(town) == ["Sea Arch"], "nobody asked for a rock where a firm has its rooms"
    assert names([f(None, shapely.box(0, -5, 20, 5))]) == [], "nor under a roof"


def test_the_line_of_an_arch_runs_through_its_stone():
    P, g = flown(), Grid(40, 160)
    lab = windowrock.slabs(windowrock._top(*P, g), g.cell)
    q = windowrock.through(P, lab == np.argmax(np.bincount(lab.ravel())[1:]) + 1, g)
    q["middle"] = windowrock._mid(q)
    w = World()
    w.data["arches"] = [q]
    at = windowrock.line(w)
    assert len(at) >= 3 and np.abs(at[:, 1]).max() < 2.5 and np.ptp(at[:, 0]) > 14
    w.data["arches"] = []
    assert not len(windowrock.line(w))


def test_a_bridge_somebody_built_and_called_an_arch_is_no_rock():
    f = lambda name, geom, **p: SimpleNamespace(name=name, geom=geom, props=p)
    near = {"building": [], "place": [f("Trefoil Arch", shapely.Point(6, 3), basic_category="historic_site"), f("Druid Arch", shapely.Point(200, 0), basic_category="historic_site")],
            "infrastructure": [f("Trefoil Arch", shapely.box(-5, -5, 2, 5), **{"class": "bridge"})]}
    assert [n for n, *_ in windowrock.named(SimpleNamespace(data={"near": near}))] == ["Druid Arch"]

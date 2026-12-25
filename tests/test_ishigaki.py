"""A castle's hill in Japan is faced with leaning walls, though the open survey has it as a heap with soft sides."""
from types import SimpleNamespace

import numpy as np
import shapely
from scipy import ndimage

from photocopy import ishigaki, surface
from photocopy.raster import Grid


def _castle(native=5.0, own=True):
    g = Grid(128, 256, 0, 0)
    x, z = g.centres()
    hill = (np.abs(x) < 50) & (np.abs(z) < 40)
    y = ndimage.gaussian_filter(np.where(hill, 12.0, 0.0), 4).astype(np.float32)
    ring = shapely.box(-90, 60, 90, 95)  # a moat before it
    wet = surface.rasterize([(ring, 1)], g) > 0
    f = lambda geom, name=None, **p: SimpleNamespace(geom=geom, name=name, props=p)
    near = {"building": [f(shapely.box(-8, -8, 8, 8), "天守")], "segment": [], "water": [f(ring, **{"class": "moat"})]}
    w = SimpleNamespace(grids=[g], ground=[y.copy()], place={"cc": "JP"}, said=[], data={
        "near": near, "native": {0: np.array([native])}, "survey": y, "wet": {0: wet}, "water_level": {0: np.where(wet, -3.0, -3.0).astype(np.float32)},
        "castle_wards": shapely.box(-110, -110, 110, 110) if own else None})
    w.note = lambda *a: w.said.append(a)
    return w


def test_walls_stand_round_the_hill_and_along_the_moat():
    w = _castle()
    ishigaki.lay(w)
    runs = w.data["embanked"]
    dry, moat = [q for q in runs if not q[3]], [q for q in runs if q[3]]
    long = lambda v: sum(shapely.LineString(q[0]).length for q in v)
    assert 300 < long(dry) < 400 and long(moat) > 150  # once round the hill
    q = max(dry, key=lambda q: shapely.LineString(q[0]).length)
    assert np.median(q[1] - q[2]) > 9  # as high as the hill is, though the survey never shows that much at once
    g, y = w.grids[0], w.ground[0]
    assert g.sample(y, np.array([46.0]), np.array([10.0]))[0] > 11 and g.sample(y, np.array([54.0]), np.array([10.0]))[0] < 1.2  # level up to the wall, and before it
    assert w.said


def test_only_where_the_survey_is_coarse_and_the_castle_japanese():
    for w in (_castle(1.0), _castle(own=False)):
        before = w.ground[0].copy()
        ishigaki.lay(w)
        assert not w.data.get("embanked") and (w.ground[0] == before).all()


def test_a_wall_leans_and_grows_steeper_upward():
    faces = []
    M = SimpleNamespace(face=lambda p, n, kind, uv=None, row=0: faces.append((np.array(p), n)))
    ln = np.array([[0.0, 0], [10, 0], [20, 0]])
    ishigaki.raise_wall(M, ln, np.full(3, 12.0), np.zeros(3))
    wall = [(p, n) for p, n in faces if n[1] < .9]
    foot, top = np.vstack([p for p, _ in wall]), wall
    low = foot[foot[:, 1] < .01]
    assert np.allclose(np.abs(low[:, 2]), .1 + ishigaki.LEAN * 12, atol=.02)
    assert all(n[1] > 0 for _, n in wall)  # it leans back, against the earth
    assert wall[0][1][1] < wall[-1][1][1]

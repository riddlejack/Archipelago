"""Walls that hold a street up over a river: found in a survey that smeared them, and the ground on either side made level."""
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import embank
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def quay(slope: float, native: float = .5):
    """A straight river with streets five metres over it, and houses set back on both sides. The survey made each wall `slope` metres broad."""
    g = Grid(256, 512)
    x, z = g.centres()
    ground = np.interp(abs(x), [30 - slope / 2, 30 + slope / 2], [-6, 0]).astype(np.float32)
    wet = abs(x) < 30 - slope / 2
    houses = [Feature(shapely.box(s * a, b, s * (a + 12), b + 14) if s > 0 else shapely.box(-a - 12, b, -a, b + 14), {"id": f"{s}{a}{b}", "class": "apartments"})
              for s in (-1, 1) for a in (42, 62, 82) for b in range(-200, 200, 16)]
    w = SimpleNamespace(place={"cc": "FR"}, frame=SimpleNamespace(lat=48.8, lon=2.3), origin_elevation=30.0, grids=[g], ground=[ground.copy()], notes=[],
                        data={"near": {"segment": [], "building": houses, "infrastructure": [], "water": []}, "scans": [None], "native": [np.full((g.n, g.n), native)], "survey": ground,
                              "wet": {0: wet}, "water_wet": [wet], "water_level": [np.full((g.n, g.n), -5., np.float32)]})
    w.note = lambda *a: w.notes.append(a)
    w.height = lambda x, z: g.sample(w.ground[0], np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float)))
    return w


@pytest.mark.parametrize("slope", (2.0, 4.0))
def test_a_smeared_quay_becomes_a_wall_with_level_ground_behind_it(slope):
    w = quay(slope)
    embank.lay(w)
    walls = w.data["embanked"]
    assert sum(np.hypot(*np.diff(line, axis=0).T).sum() for line, *_ in walls) > 700  # both banks, but for the rim of the ring
    for line, top, foot, under, way in walls:
        assert np.all(abs(abs(line[:, 0]) - 30) < 2) and np.allclose(top, 0, atol=.35) and under and not way
    z = np.linspace(-150, 150, 40)
    for s in (-1, 1):
        assert w.height(np.full(40, s * 33.), z) == pytest.approx(np.zeros(40), abs=.2)
        assert w.height(np.full(40, s * 26.), z).max() < -4.5


def test_open_country_has_no_walls():
    w = quay(3.0)
    w.data["near"]["building"] = w.data["near"]["building"][:2]
    before = w.ground[0].copy()
    embank.lay(w)
    assert not w.data["embanked"] and np.array_equal(before, w.ground[0])

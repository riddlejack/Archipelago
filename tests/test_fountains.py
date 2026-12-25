"""Fountains: what kind a basin gets, and that the water stays in it."""
import math
from types import SimpleNamespace as NS

import numpy as np
import pytest
import shapely

from photocopy import buildings as B
from photocopy import fountains


def job(poly, cc="FR", name="", seed=3, **tags):
    return NS(poly=poly, ground=10.0, base=9.8, near=True, seed=seed, tags=dict(look=NS(what="fountain"), cc=cc, name=name, **tags))


@pytest.mark.parametrize("r", [0.8, 2.0, 5.0, 9.0])
@pytest.mark.parametrize("cc", ["IT", "US", "DE"])
def test_water_lands_in_the_fountain(r, cc):
    for seed in range(6):
        j = job(shapely.Point(4, -7).buffer(r), cc, seed=seed)
        d = fountains.water([j])[0]
        assert d["jets"] and d["pools"]
        for x, y, z, vx, vy, vz, wide, land in d["jets"]:
            t = (vy + math.sqrt(vy * vy + 2 * 9.81 * (y - land))) / 9.81
            assert math.hypot(x + vx * t - 4, z + vz * t + 7) < r and vy > 0 and 0.01 < wide < 0.2
        for a, top, land in d["veils"]:
            assert a < r and top > land
        M = B.Mesh()
        top, _, _ = fountains.raise_fountain(j, M, None, np.random.default_rng(1))
        assert top > 10.3 and len(M.P) > 60 and np.isfinite(np.array(M.P)).all()


def test_kinds():
    assert fountains._of(job(shapely.Point(0, 0).buffer(5), "VA", height=0.8)).style == "roman"
    assert fountains._of(job(shapely.box(0, 0, 14, 3))).style == "long"
    assert len(fountains._of(job(shapely.box(0, 0, 14, 3))).jets) > 3
    assert fountains._of(job(shapely.Point(0, 0).buffer(0.9))).style == "small"


def test_a_point_for_every_jet_is_no_row_of_basins():
    from photocopy import landmarks as L
    at = lambda x, z, **p: L.Thing("fountain", shapely.Point(x, z).buffer(1.6), dict(class_="fountain", **p))
    many, lone, pond = [at(5 * i, 0) for i in range(8)], at(200, 0), at(100, 100)
    w = NS(data={"near": {"water": [NS(geom=shapely.box(80, 80, 120, 120))]}})
    L._spouts(w, [*many, lone, pond])
    assert all(t.props.get("spouts") for t in [*many, pond]) and "spouts" not in lone.props
    j = job(pond.poly, spouts=9)
    d = fountains.water([j])[0]
    assert len(d["jets"]) == 1 and d["pools"] == [] and d["jets"][0][4] > 4
    M = B.Mesh()
    assert fountains.raise_fountain(j, M, None, np.random.default_rng(1))[0] < 10.1 and np.ptp(np.array(M.P)[:, 0]) < .3

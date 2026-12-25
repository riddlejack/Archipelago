from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import infill
from photocopy.raster import Grid


def town(steep=.5, white=True):
    """Houses on the map in the north, and south of them a slope as bright as they are that nobody has drawn."""
    g = Grid(128, 256)
    X, Z = g.centres()
    seen = np.full((256, 256, 3), .1, np.float32)
    seen[(Z < 50) & (np.abs(X) < 90)] = .3
    seen *= np.kron(np.random.default_rng(1).uniform(.97, 1.03, (16, 16, 3)), np.ones((16, 16, 1)))  # (its pixels are ten metres wide)
    if not white:
        seen[Z > 0] = (.05, .12, .04)
    houses = [SimpleNamespace(geom=shapely.box(x, z, x + 8, z + 8), props={}) for x in range(-80, 80, 14) for z in range(-90, -10, 14)]
    return SimpleNamespace(grids=[g], ground=[np.where(Z > 0, -steep * Z, 0).astype(np.float32)], data={
        "sats": [seen], "covers": [np.where((Z < 50) & (np.abs(X) < 90), 50, 30).astype(np.uint8)], "near": {"building": houses, "segment": []}})


def test_white_houses_down_a_slope_that_no_map_has():
    w = town()
    had = len(w.data["near"]["building"])
    n = infill.clinging(w)
    new = w.data["near"]["building"][had:]
    assert n == len(new) > 40 and all(f.props["plot"] and 15 < f.geom.area < 80 for f in new)
    assert all(f.geom.centroid.y > -3 for f in new)  # on the slope, and not in the yards above
    assert shapely.union_all([f.geom for f in new]).area > .97 * sum(f.geom.area for f in new)
    from photocopy import surface
    k = infill.pave(w, np.full((512, 512), surface.GRASS, np.uint8))
    assert .06 < (k == surface.PAVING).mean() < .2  # lanes between them, no meadow
    assert infill.clinging(w) == 0  # once is enough


def test_no_houses_on_a_square_or_in_a_wood():
    assert infill.clinging(town(steep=.05)) == 0 and infill.clinging(town(white=False)) == 0

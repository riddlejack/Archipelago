"""A meadow that climbs to an edge."""
from types import SimpleNamespace

import numpy as np

from photocopy import spine
from photocopy.raster import Grid


def _land(back, drop=1.5):
    """An edge from west to east through the middle; it falls by `drop` to the north, and by `back` to the south."""
    g = Grid(900, 225, 0, 0)
    x, z = (np.broadcast_to(q, (225, 225)) for q in g.centres())
    return g, np.where(z < 0, 500 + z * drop, 500 - z * back).astype(np.float32)


def test_a_meadow_with_an_edge_is_one():
    g, h = _land(.25)
    grass = np.full(h.shape, 30)
    assert spine.breaks(g, h, grass, (0, 0))
    assert not spine.breaks(g, h, np.full(h.shape, 60), (0, 0))  # bare rock
    assert not spine.breaks(g, _land(1.4)[1], grass, (0, 0))  # a ridge that falls to both sides
    assert not spine.breaks(g, _land(.05, 6)[1], grass, (0, 0))  # El Capitan


def test_one_looks_along_it_to_the_peaks_at_its_end():
    g, h = _land(.25)
    x, z = (np.broadcast_to(q, h.shape) for q in g.centres())
    h = h + 260 * np.exp(-((x - 850) ** 2 + z**2) / 90**2)
    w = SimpleNamespace(grids=[Grid(300, 300, 0, 0), g], ground=[None, h], look=None, data={"peaks": [dict(name="Seceda", x=10., z=0.)]})
    w.height = lambda a, b, what="ground": g.sample(h, np.atleast_1d(a), np.atleast_1d(b))
    w.data["peaks"].append(dict(name="Odle", x=850., z=0.))
    w.frame = SimpleNamespace(half=900)
    got = spine.views(w, 380, lambda a, b: np.ones(len(a), bool))
    assert len(got) == 1 and got[0][6] == "Seceda" and abs(got[0][3] - 90) < 12 and got[0][7] == spine.LENS
    w.data["peaks"] = w.data["peaks"][1:]
    assert spine.views(w, 380, lambda a, b: np.ones(len(a), bool)) == []

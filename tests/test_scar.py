"""Where a river has cut its bank the page hangs a face of bare earth: along the edge, all of it, and nowhere else."""
from types import SimpleNamespace

import numpy as np
from photocopy import scar, surface, water
from photocopy.raster import Grid


def _river():
    g = Grid(128, 256, 0, 0)
    x, _ = np.broadcast_arrays(*g.centres())
    wet = np.abs(x) < 30
    # west of the river a mound four metres high, as a laser leaves it; east of it a lawn that rises slowly
    h = np.where(wet, -2, np.where(x < 0, np.clip((-30 - x) * .7, 0, 4), np.clip((x - 30) * .12, 0, 4))).astype(np.float32)
    w = SimpleNamespace(grids=[g], ground=[h], place={"lat": 43.0}, data=dict(
        wet={0: wet}, ice={0: None}, bank={0: ~wet}, water_level=[np.zeros_like(h)], water_flow=[(np.zeros_like(h), wet * 1.0)], covers=[np.full(h.shape, 30)]))
    w.height = lambda px, pz, _: g.sample(w.ground[0], px, pz)
    water.cut_banks(w)
    return w


def test_the_edge_is_found_all_along_the_cut_bank_and_not_on_the_lawn():
    got = scar.lines(_river())
    assert got and all((q[:, 0] < -30).all() and (q[:, 0] > -37).all() for q in got)
    assert sum(len(q) for q in got) * scar.APART > .7 * 256
    assert all((q[:, 2] > .5).all() and (q[:, 2] < 2).all() for q in got)


def test_out_over_the_drop_is_always_on_the_same_hand():
    w = _river()
    for q in scar.lines(w):
        t = np.gradient(q[:, :2], axis=0)
        t /= np.linalg.norm(t, axis=1, keepdims=True)
        a, b = (w.height(q[:, 0] - s * t[:, 1], q[:, 1] + s * t[:, 0], "ground") for s in (1.5, -1.5))
        assert np.median(b - a) > 1 and (a < b).mean() > .95


def test_where_no_river_has_cut_there_is_none():
    w = _river()
    w.data["bank_shape"] = None
    assert scar.lines(w) == [] and scar.doc(w) is None


def test_brush_grows_at_the_foot_in_patches():
    w = _river()
    s = w.data["bank_shape"]
    k = np.full(w.ground[0].shape, surface.SOIL, np.uint8)
    foot = (s["k"] > .3) & (s["now"] > .5) & (s["now"] <= s["T"] - 1.25 * s["step"])
    share = (water.turfed(w, k)[foot] == surface.SCRUB).mean()
    assert .2 < share < .6

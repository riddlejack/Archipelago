"""Cut-outs of far files are kept for the next time the same place is made (sources/dem.py), and where a grid's cells lie on Earth is told at once (geo.py)."""

import numpy as np

from photocopy.geo import Frame
from photocopy.raster import Grid
from photocopy.sources import dem


def test_what_was_cut_out_of_a_survey_is_kept(tmp_path, monkeypatch):
    from photocopy import net
    monkeypatch.setattr(net, "CACHE", tmp_path)
    asked = []

    def read(urls, frame, grid, bands, resampling, nodata, coarse):
        asked.append(urls)
        if urls == ["gone"]:
            return None, False
        a = np.random.default_rng(1).integers(0, 9000, (2, grid.n, grid.n)).astype(np.float32)
        a[0, :3] = np.nan
        return (a * .37 if urls == ["heights"] else a), urls != ["half"]

    monkeypatch.setattr(dem, "_read_cog", read)
    f, g = Frame(47.0, 8.0), Grid(100, 64)
    for urls, times in ((["picture"], 1), (["heights"], 1), (["half"], 2), (["gone"], 2)):
        asked.clear()
        a, b = dem.read_cog(urls, f, g), dem.read_cog(urls, f, g)
        assert len(asked) == times
        assert a is b is None or (np.array_equal(a, b, equal_nan=True) and b.dtype == np.float32)
        if b is not None:
            b += 1  # what is handed out may be written to


def test_a_grid_s_places_on_earth_are_told_at_once():
    for lat, lon, cx in ((48.07, 7.36, 0), (-33.86, 151.2, 1200), (78.2, 15.6, 0), (65.0, 179.9, 0), (-89.9, 0, 0)):
        f = Frame(lat, lon)
        for half in (512, 131072):
            x, z = Grid(half, 256, cx, -cx).centres()
            la, lo = f.latlon(x, z)
            one = f.latlon(x.ravel(), z.ravel())  # (not as a grid: one at a time)
            assert np.abs(la.ravel() - one[0]).max() < 1e-9 and np.abs(lo.ravel() - one[1]).max() < 1e-9
    assert Frame(48.07, 7.36)._of_a_lattice(*Grid(512, 256).centres()) is not None

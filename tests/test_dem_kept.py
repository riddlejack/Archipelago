"""Cut-outs of far files are kept for the next time the same place is made (sources/dem.py)."""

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

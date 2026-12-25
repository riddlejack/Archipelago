"""Two-metre ground beyond the sixtieth parallels, from pairs of satellite photographs: ArcticDEM in the north, REMA in the south.

They show the top of whatever is there, snow and trees too, and stand on the ellipsoid; `elevation` sets them down on a
reference that is right on the large scale.
"""

from __future__ import annotations

import math

import numpy as np
from pyproj import Transformer
from .. import nd as ndimage

from ..geo import Frame
from ..raster import Grid, fill
from .dem import read_cog

BASE = "https://pgc-opendata-dems.s3.us-west-2.amazonaws.com/"
SETS = {
    "arcticdem": ("EPSG:3413", 4_000_000, BASE + "arcticdem/mosaics/v4.1/2m/{t}/{t}_{s}_2m_v4.1_dem.tif"),
    "rema": ("EPSG:3031", 3_000_000, BASE + "rema/mosaics/v2.0/2m/{t}/{t}_{s}_2m_v2.0_dem.tif"),
}
CREDIT = {
    "arcticdem": ("ArcticDEM, Polar Geospatial Center, imagery © Vantor (CC BY 4.0)", "https://www.pgc.umn.edu/data/arcticdem/"),
    "rema": ("Reference Elevation Model of Antarctica, Polar Geospatial Center, imagery © Vantor (CC BY 4.0)", "https://www.pgc.umn.edu/data/rema/"),
}


def which(lat: float) -> str | None:
    return "arcticdem" if lat > 59.5 else "rema" if lat < -60 else None


def elevation(frame: Frame, grid: Grid, under: np.ndarray) -> np.ndarray | None:
    """Heights on a grid, NaN where there are none or where they cannot be true. `under` is the reference they are set on."""
    name = which(frame.lat)
    if name is None or grid.half > 9000:
        return None
    crs, off, url = SETS[name]
    x, z = grid.centres()
    la, lo = frame.latlon(x[::64, ::64], z[::64, ::64])
    X, Y = Transformer.from_crs("EPSG:4326", crs, always_xy=True).transform(lo, la)
    X, Y = np.concatenate([X.ravel(), X.ravel() - 1500, X.ravel() + 1500]), np.concatenate([Y.ravel(), Y.ravel() - 1500, Y.ravel() + 1500])
    want = {}
    for a, b in zip(X, Y):
        i, j = (b + off) / 5e4, (a + off) / 5e4
        r, c = math.floor(i), math.floor(j)
        k = (f"{r // 2 + 1:02d}_{c // 2 + 1:02d}", f"{r % 2 + 1}_{c % 2 + 1}")
        want[k] = want.get(k, 0) + 1
    a = read_cog([url.format(t=t, s=s) for t, s in sorted(want, key=want.get, reverse=True)], frame, grid)
    if a is None or np.isfinite(a[0]).mean() < .05:
        return None
    a = a[0]
    # the geoid, the tide and the snow of the day are all smooth: take them off as one slow difference
    d = a - under
    ok = np.isfinite(d)
    mid = np.median(d[ok])
    good = ok & (np.abs(d - mid) < 60)
    s = 400 / grid.cell
    k = 8 if grid.n >= 512 else 1
    D, G = np.where(good, d, 0)[::k, ::k], good[::k, ::k].astype(float)
    slow = ndimage.gaussian_filter(D, s / k) / np.maximum(ndimage.gaussian_filter(G, s / k), 1e-3)
    slow = np.where(ndimage.gaussian_filter(G, s / k) > .02, slow, mid)
    slow = ndimage.zoom(slow, k, order=1, grid_mode=True, mode="nearest")
    out = np.where(ok & (np.abs(d - slow) < 90), a - slow, np.nan).astype(np.float32)
    # stereo matching leaves pits and spikes one or two samples across
    f = fill(out)
    m = ndimage.median_filter(f, max(3, int(5 / grid.cell) | 1))
    out = np.where(np.isfinite(out) & (np.abs(f - m) > 4), m, out)
    return out

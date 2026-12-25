"""Bare-ground elevation for anywhere, the sharpest open survey first.

National laser surveys come from Mapterhorn, two-metre stereo models from the poles (polar.py), and where neither can be
reached, USGS 3DEP 10 m in the United States and Terrarium and Copernicus everywhere.
"""

from __future__ import annotations

import ast
import io
import math
import os
import sys
import time
import zlib
from dataclasses import dataclass

import numpy as np
from PIL import Image
from .. import nd as ndimage

from .. import net
from ..geo import Frame
from ..raster import Grid, fill

TERRARIUM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
COPERNICUS = ("https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_{ns}{la:02d}_00_{ew}{lo:03d}_00_DEM/"
              "Copernicus_DSM_COG_10_{ns}{la:02d}_00_{ew}{lo:03d}_00_DEM.tif")
USGS13 = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/{t}/USGS_13_{t}.tif"

CREDIT = {
    "terrarium": ("Terrain Tiles (Mapzen / AWS Open Data)", "https://registry.opendata.aws/terrain-tiles/"),
    "copernicus": ("Copernicus DEM GLO-30, © DLR/Airbus, provided under COPERNICUS by the EU and ESA", "https://registry.opendata.aws/copernicus-dem/"),
    "usgs13": ("USGS 3DEP 1/3 arc-second DEM (public domain)", "https://www.usgs.gov/3d-elevation-program"),
}

GDAL_ENV = dict(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif,.tiff", GDAL_HTTP_MULTIRANGE="YES",
                GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES", GDAL_CACHEMAX=256 << 20, GDAL_HTTP_MAX_RETRY="3", GDAL_HTTP_RETRY_DELAY="1", GDAL_HTTP_TIMEOUT="60")


def cog_env():
    import rasterio
    env = dict(GDAL_ENV)
    ca = os.environ.get("CURL_CA_BUNDLE") or os.environ.get("SSL_CERT_FILE") or os.environ.get("REQUESTS_CA_BUNDLE")
    if ca:
        env["CURL_CA_BUNDLE"] = ca
    return rasterio.Env(**env)


def _shelve(p, a: np.ndarray) -> None:
    """A picture's or a survey's numbers are mostly whole and small: two bytes each before packing, 65535 where there is nothing."""
    none = np.isnan(a)
    whole = np.where(none, 65535, a)
    flat = whole.astype(np.uint16) if whole.min() >= 0 and whole.max() <= 65535 and not (a == 65535).any() else None
    if flat is None or not (flat == whole).all():
        flat = a
    net._keep(p, repr((flat.dtype.str, a.shape)).encode() + b"\n" + zlib.compress(flat.tobytes(), 1))


def _shelved(p) -> np.ndarray:
    head, raw = p.read_bytes().split(b"\n", 1)
    kind, shape = ast.literal_eval(head.decode())
    a = np.frombuffer(zlib.decompress(raw), kind).reshape(shape)
    return a.copy() if kind != "<u2" else np.where(a == 65535, np.float32(np.nan), a.astype(np.float32))


def read_cog(urls: list[str], frame: Frame, grid: Grid, bands=(1,), resampling="bilinear", nodata=None, coarse: float = 1.01) -> np.ndarray | None:
    """Warp remote GeoTIFFs onto a world grid. Returns bands x n x n float32 with NaN where nothing covers.

    `coarse` is how many grid cells one sample of the file may span; more is quicker. What was read whole is kept: a place is made many times over
    while somebody works on it."""
    p = net.cache_path(repr((urls, frame.crs, grid, bands, resampling, nodata, coarse)), ".cut")
    if p.is_file():
        return _shelved(p)
    a, whole = _read_cog(urls, frame, grid, bands, resampling, nodata, coarse)
    if a is not None and whole:
        _shelve(p, a)
    return a


def _read_cog(urls, frame, grid, bands, resampling, nodata, coarse) -> tuple[np.ndarray | None, bool]:
    """And whether every file asked for was there."""
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.transform import from_origin
    from rasterio.vrt import WarpedVRT

    out = np.full((len(bands), grid.n, grid.n), np.nan, np.float32)
    tf = from_origin(grid.cx - grid.half, -(grid.cz - grid.half), grid.cell, grid.cell)
    hit, whole = False, True
    with cog_env():
        for u in urls:
            try:
                with rasterio.open("/vsicurl/" + u) as src:  # read from the overview that is just finer than the grid
                    res = src.res[0] * (111320 if src.crs.is_geographic else 1)
                    fit = [i for i, f in enumerate(src.overviews(1)) if res * f <= grid.cell * coarse]
                    fit.sort(key=src.overviews(1).__getitem__)  # some files keep their coarsest first
                with rasterio.open("/vsicurl/" + u, **(dict(overview_level=fit[-1]) if fit else {})) as src:
                    nd = src.nodata if nodata is None else nodata
                    with WarpedVRT(src, crs=frame.crs, transform=tf, width=grid.n, height=grid.n, nodata=nd,
                                   resampling=getattr(Resampling, resampling), dtype="float32" if src.dtypes[0] != "uint8" else None) as v:
                        a = v.read(list(bands), masked=True).astype(np.float32).filled(np.nan)
            except rasterio.errors.RasterioIOError as e:
                if "404" in str(e) or "403" in str(e) or "not recognized" in str(e) or "does not exist" in str(e):
                    whole = False
                    continue
                raise net.Unavailable(str(e)) from e
            out = np.where(np.isfinite(out), out, a)
            hit = True
            if np.isfinite(out).all():
                break
    return out if hit else None, whole


def terrarium(frame: Frame, grid: Grid, max_zoom: int = 15) -> np.ndarray:
    x, z = grid.centres()
    la, lo = frame.latlon(x, z)
    zoom = int(np.clip(math.ceil(math.log2(40075016.7 * math.cos(math.radians(frame.lat)) / 256 / grid.cell)), 5, max_zoom))
    while True:
        n = 2**zoom
        u = (lo + 180) / 360 * n * 256 - 0.5
        lr = np.radians(la)
        v = (1 - np.log(np.tan(lr) + 1 / np.cos(lr)) / math.pi) / 2 * n * 256 - 0.5
        x0, x1 = int(u.min()) // 256, int(u.max() + 1) // 256
        y0, y1 = int(v.min()) // 256, int(v.max() + 1) // 256
        if (x1 - x0 + 1) * (y1 - y0 + 1) <= 100:
            break
        zoom -= 1
    keys = [(i, j) for j in range(y0, y1 + 1) for i in range(x0, x1 + 1)]
    raws = net.many(lambda k: net.get(TERRARIUM.format(z=zoom, x=k[0] % n, y=k[1]), missing_ok=True), keys)
    big = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)
    for (i, j), raw in zip(keys, raws):
        if raw:
            p = np.asarray(Image.open(io.BytesIO(raw)).convert("RGB")).astype(np.float32)
            big[(j - y0) * 256:(j - y0 + 1) * 256, (i - x0) * 256:(i - x0 + 1) * 256] = p[..., 0] * 256 + p[..., 1] + p[..., 2] / 256 - 32768
    return ndimage.map_coordinates(big, [v - y0 * 256, u - x0 * 256], order=1, mode="nearest").astype(np.float32)


def _degree_cells(frame: Frame, grid: Grid):
    w, s, e, n = Frame.bbox(frame, grid.half + max(abs(grid.cx), abs(grid.cz)))
    return [(la, lo) for la in range(math.floor(s), math.floor(n) + 1) for lo in range(math.floor(w), math.floor(e) + 1)]


def copernicus(frame: Frame, grid: Grid) -> np.ndarray | None:
    urls = [COPERNICUS.format(ns="N" if la >= 0 else "S", la=abs(la), ew="E" if lo >= 0 else "W", lo=abs(lo)) for la, lo in _degree_cells(frame, grid)]
    a = read_cog(urls, frame, grid)
    return None if a is None else a[0]


def usgs13(frame: Frame, grid: Grid) -> np.ndarray | None:
    urls = [USGS13.format(t=f"n{la + 1:02d}w{-lo:03d}") for la, lo in _degree_cells(frame, grid) if lo < 0 and la > 0]
    a = read_cog(urls, frame, grid)
    return None if a is None else a[0]


def in_us(lat: float, lon: float) -> bool:
    return (24 < lat < 49.6 and -125.5 < lon < -66.5) or (51 < lat < 72 and -170 < lon < -129) or (18 < lat < 23 and -161 < lon < -154)


# Where the older tiles hold a sharper cut of the same national survey than Mapterhorn does: Australia's 5 m coast.
OLDER = {"AU"}


@dataclass
class Ground:
    height: np.ndarray
    native: np.ndarray  # metres between the survey's own samples
    canopy: np.ndarray  # True where the survey saw treetops, not the ground under them
    used: list[str]


def _despike(t: np.ndarray, c: np.ndarray) -> np.ndarray:
    """Terrarium holds a few wild values, one or two samples wide and along its seams; the Copernicus model says where."""
    wild = np.isfinite(c) & (np.abs(t - c) > 120)
    m = ndimage.median_filter(t, 9)
    wild |= (t < -8) & (t < m - 12)  # only pits: a sea stack stands out from what is round it just as a spike does
    if not wild.any():
        return t
    return np.where(ndimage.binary_dilation(wild, iterations=3), np.where(np.isfinite(c), c, m), t)


def _older(frame: Frame, grid: Grid, m: np.ndarray, native: np.ndarray) -> np.ndarray | None:
    """Mapterhorn melts a coast's survey into the coarse sea round it; the older tiles stop it dead, stacks and all. None where they never had that survey."""
    t = terrarium(frame, grid)
    land = (native <= 6) & (m > 2)
    if land.any() and np.median(np.abs(t - m)[land]) > 1:  # the same survey says the same to a hand's breadth (Victoria). Else it is a radar's, treetops and roofs and all: Noosa's beach had a cliff behind it, and its town stood on that
        return None
    c = copernicus(frame, grid)
    t = _despike(t, m if c is None else c)
    # where they stop is a staircase of the next tile's seabed; keep only what stands on the survey or beside it
    land = ndimage.binary_opening(t > .3, iterations=max(1, int(2 / grid.cell)))
    near = ndimage.binary_dilation(land, iterations=max(1, int(12 / grid.cell)))
    return np.where(native >= 4, np.where(near, np.where(land, t, np.minimum(np.maximum(t, 0), m)), np.where(m < 12, 0, m)), m)


def _slow(d: np.ndarray, m: np.ndarray, s: float) -> np.ndarray:
    """A difference known on `m`, smoothed there and carried on past its edge."""
    k = max(1, int(s / 2))
    n = d.shape[0] // k * k
    box = lambda q: q[:n, :n].reshape(n // k, k, n // k, k).mean((1, 3))
    v, w = box(np.where(m, np.nan_to_num(d), 0)), box(m.astype(np.float32))
    v, w = ndimage.gaussian_filter(v, s / k), ndimage.gaussian_filter(w, s / k)
    a = fill(np.where(w > .15, v / np.maximum(w, 1e-3), np.nan).astype(np.float32))
    a = ndimage.zoom(ndimage.gaussian_filter(a, 1), k, order=1, grid_mode=True, mode="nearest")
    return np.pad(a, ((0, d.shape[0] - n),) * 2, mode="edge")


def ground(frame: Frame, grid: Grid, cc: str | None = None, own: list | None = None) -> Ground:
    """The best bare ground for a ring. `own` are GeoTIFFs of a survey you have yourself, and go before all others."""
    used: list[str] = []
    out = native = None
    seen_top = np.zeros((grid.n, grid.n), bool)
    try:
        out, native = mapterhorn.elevation(frame, grid)
        used.append("mapterhorn")
        seen_top = native > 20
    except net.Unavailable:
        pass
    if out is None and in_us(frame.lat, frame.lon) and grid.cell < 60:
        try:
            a = usgs13(frame, grid)
            if a is not None and np.isfinite(a).mean() > 0.02:
                out, native = a, np.full(a.shape, 10.0, np.float32)
                used.append("usgs13")
        except net.Unavailable:
            pass
    if out is None or not np.isfinite(out).all():
        t = terrarium(frame, grid)
        if grid.cell < 60:
            try:
                c = copernicus(frame, grid)
                if c is not None:
                    d = _despike(t, c)
                    if d is not t:
                        t = d
                        used.append("copernicus")
            except net.Unavailable:
                pass
        if out is None:
            out, native = t, np.full(t.shape, 30.0, np.float32)
        else:
            m = np.isfinite(out)
            out, native = np.where(m, out, t), np.where(m, native, 30.0)
        used.append("terrarium")
    elif cc in OLDER and grid.cell < 16 and (native >= 4).any():
        try:
            if (older := _older(frame, grid, out, native)) is not None:
                out = older
                used.append("terrarium")
        except net.Unavailable:
            pass
    if grid.cell < 16 and polar.which(frame.lat) and np.median(native) >= 5:
        try:
            a = polar.elevation(frame, grid, out)
            if a is not None:
                shore = ndimage.binary_dilation(np.abs(out) > .5, iterations=int(40 / grid.cell))
                m = np.isfinite(a) & (native >= 5) & shore & ((np.abs(out) > .5) | (a > 4))  # the open sea is only noise to it
                f = np.clip(ndimage.distance_transform_edt(m) * grid.cell / 25, 0, 1)
                out = np.where(m, a * f + out * (1 - f), out)
                native = np.where(m, 2.0, native)
                seen_top |= m
                used.append(polar.which(frame.lat))
        except net.Unavailable:
            pass
    for source in ("country", "own"):
        try:
            if source == "own":
                got = national.files(own, frame, grid) if own else None
                got = got and (*got, "own")
            else:
                for wait in (15, 40, None) if grid.cell < 2 else (None,):  # all that stands on this ground is only as good as it: a server that is busy is asked again
                    try:
                        got = national.finer(frame, grid, cc, float(np.median(native)))
                        break
                    except net.Unavailable:
                        if wait is None:
                            raise
                        time.sleep(wait)
        except net.Unavailable as e:
            print(f"    | the country's own survey did not answer, so the ground {2 * grid.half:.0f} m wide is a coarser one: {str(e)[:120]}", file=sys.stderr)
            continue
        if got is not None and np.isfinite(got[0]).any():
            a, step, name = got
            m = np.isfinite(a) & ((native > step * .9) | (name == "own"))
            f = np.clip(ndimage.distance_transform_edt(m) * grid.cell / max(12, 2 * grid.cell), 0, 1)
            if grid.cell < 16 and .02 < m.mean() < .98:  # where it ends, the coarser one is taken up or down to meet it, and let go again over a street or two
                d, away = _slow(a - out, m, 12 / grid.cell), ndimage.distance_transform_edt(~m) * grid.cell
                out = out + d * np.exp(-away / 90)
            out = np.where(m, np.nan_to_num(a) * f + out * (1 - f), out)
            native, seen_top = np.where(m, step, native), seen_top & ~m
            used.append(name)
    return Ground(out.astype(np.float32), _by_land(out, resampled(out, native, grid.cell)).astype(np.float32), seen_top, used)


def resampled(h: np.ndarray, native: np.ndarray, cell: float) -> np.ndarray:
    """A country's fine tiles are filled from its older survey where the laser has not flown (Monument Valley south of the state line), and say one metre all the
    same. Drawn between points far apart, ground bends so evenly that what is finer than two metres is a sixteenth part of what is finer than eight; a laser finds
    a seventh and more. Only where something steep stands does it matter: there its walls have become slopes."""
    fine = native < 2.6
    if cell > 2.5 or fine.sum() * cell**2 < 1e5:
        return native
    f, k = np.nan_to_num(h.astype(np.float32)), int(150 / cell) | 1
    small, wide = (ndimage.uniform_filter((f - ndimage.gaussian_filter(f, q / cell)) ** 2, k) for q in (2, 8))
    told = (wide > .2**2) & fine
    if not told.any():
        return native
    false = told & (small < .097**2 * wide)
    away, near = ndimage.distance_transform_edt(~told, return_indices=True)  # level ground says nothing itself, and is taken for what lies next to it
    false = false[tuple(near)] & (away * cell < 400) & fine
    steep = np.hypot(*np.gradient(f, cell)) > 1
    lab, n = ndimage.label(false)
    much = np.bincount(lab.ravel(), minlength=n + 1) * cell**2 > 1e5
    much &= np.bincount(lab.ravel(), steep.ravel(), n + 1) * cell**2 > 400  # (dunes and snow are as smooth, but nowhere as steep)
    much[0] = False
    if not much.any():
        return native
    # one survey says one thing: a wall was a cliff here and a ramp there, wherever its steepest parts had been taken for a survey from orbit (mapterhorn.honest)
    all_, n = ndimage.label(much[lab] | (native == 30))
    q = all_.ravel()
    orbit = np.bincount(q, (native == 30).ravel(), n + 1) / np.maximum(np.bincount(q, minlength=n + 1), 1)
    mine = np.bincount(q, much[lab].ravel(), n + 1) > 0
    mine[0] = False
    return np.where(mine[all_], np.where(orbit > .5, 30, 10)[all_], native).astype(np.float32)


def _by_land(h: np.ndarray, native: np.ndarray) -> np.ndarray:
    """How far apart the survey's points are, with the open sea counted as the land beside it. A laser's own survey ends at the shore, and the flat water beyond comes from a coarser one: on a coast
    where more than half of what is in sight is sea, a survey with a point every metre was taken for one with a point every ten, and its terraces, steps and ledges for noise."""
    flat = np.abs(h) < .5
    if not .02 < flat.mean() < .98:
        return native
    return np.where(flat, np.minimum(native, np.median(native[~flat])), native)


def bare(g: Ground, grid: Grid, canopy: np.ndarray | None, cover: np.ndarray | None) -> np.ndarray:
    """The ground under a survey that saw the tops of things: less the trees by their measured height, less the houses by
    what the streets between them say."""
    if not g.canopy.any():
        return g.height
    h, coarse = g.height, float(np.median(g.native[g.canopy]))
    if canopy is not None and canopy.max() > 2:
        c = ndimage.gaussian_filter(canopy, max(coarse / 2, 2) / grid.cell)  # as blurred as the survey was
        h = h - np.where(g.canopy, c * (.75 if coarse > 10 else .9), 0)
    if cover is not None and (cover == 50).any():
        k = max(3, int(round(140 / grid.cell)))
        step = max(1, k // 12)  # block by block is close enough, and quick
        n = grid.n // step * step
        low = h[:n, :n].reshape(n // step, step, n // step, step).min((1, 3))
        low = ndimage.grey_opening(low, max(3, k // step))
        low = ndimage.gaussian_filter(ndimage.zoom(low, step, order=1, grid_mode=True, mode="nearest"), 25 / grid.cell)
        low = np.pad(low, ((0, grid.n - n),) * 2, mode="edge")
        gy, gx = np.gradient(low, grid.cell)
        w = ndimage.gaussian_filter(((cover == 50) & g.canopy).astype(np.float32), 20 / grid.cell) * np.clip(1.5 - np.hypot(gx, gy) / .25, 0, 1)
        h = h * (1 - w) + np.minimum(h, low + .5) * w
    return h.astype(np.float32)


def told(near: Ground, grid: Grid) -> np.ndarray:
    """Where a survey is as fine as it says. Shared tiles are filled up from a coarser one where the fine one ends, and still go by its name: but there the ground has none
    of the kerbs, steps and furrows that no metre of a town or a field is without."""
    fine = np.abs(near.height - ndimage.gaussian_filter(near.height, 2 / grid.cell))
    return (near.native < 2.6) & (ndimage.gaussian_filter(fine, 12 / grid.cell) > .016)


def carried(near: Ground, grid: Grid, coarse: np.ndarray, wide: Grid, built: np.ndarray) -> tuple[np.ndarray, np.ndarray] | None:
    """In a town a coarse survey can be ten metres off, for it saw roofs, or was drawn from old maps. Where a finer one covers some of that town, what it is off by at that one's edge holds on
    past the edge for as far as there are houses. Gives those metres on the grid `wide` of the coarse one, and how much of each cell of `grid` the finer one knows (0 to 1);
    None where there is nothing to mend. `built` is how much of the ground about has houses."""
    r = lambda metres, g: max(1, int(round(metres / g.cell)))
    known = ndimage.binary_opening(ndimage.binary_closing(told(near, grid), iterations=r(12, grid)), iterations=r(16, grid))
    sure = ndimage.binary_erosion(known, iterations=r(24, grid))
    if not .05 < sure.mean() < .95 or known.mean() > .97:
        return None
    x, z = wide.centres()
    m = grid.contains(x, z, 2 * wide.cell) & (grid.sample(sure.astype(np.float32), x, z) > .95)
    k = r(wide.cell / 2, grid)
    d = np.where(m, coarse - grid.sample(ndimage.uniform_filter(near.height, 2 * k + 1), x, z), 0)
    town = m & (built > .6)
    if town.sum() * wide.cell**2 < 3e4 or np.sqrt((d[town]**2).mean()) < 3:
        return None
    w = ndimage.gaussian_filter(m.astype(np.float32), 60 / wide.cell)
    off = ndimage.gaussian_filter(d, 60 / wide.cell) / np.maximum(w, 1e-4)
    away, at = ndimage.distance_transform_edt(w < .08, return_indices=True)
    off = ndimage.gaussian_filter(off[tuple(at)], 40 / wide.cell)
    far = away * wide.cell
    return (off * np.exp(-far / (90 + 1100 * np.clip(built * 1.3, 0, 1)))).astype(np.float32), np.clip(ndimage.gaussian_filter(sure.astype(np.float32), 6 / grid.cell) * 2 - .5, 0, 1).astype(np.float32)


from . import mapterhorn, national, polar  # noqa: E402  (they read files with read_cog, above)

CREDIT.update(mapterhorn=mapterhorn.CREDIT, own=("a survey of your own", ""), **polar.CREDIT, **national.CREDIT)

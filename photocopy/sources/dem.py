"""Bare-ground elevation for anywhere: USGS 3DEP 10 m in the United States, Terrarium and Copernicus everywhere."""

from __future__ import annotations

import io
import math
import os

import numpy as np
from PIL import Image
from scipy import ndimage

from .. import net
from ..geo import Frame
from ..raster import Grid

TERRARIUM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
COPERNICUS = ("https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_{ns}{la:02d}_00_{ew}{lo:03d}_00_DEM/"
              "Copernicus_DSM_COG_10_{ns}{la:02d}_00_{ew}{lo:03d}_00_DEM.tif")
USGS13 = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/{t}/USGS_13_{t}.tif"

CREDIT = {
    "terrarium": ("Terrain Tiles (Mapzen / AWS Open Data)", "https://registry.opendata.aws/terrain-tiles/"),
    "copernicus": ("Copernicus DEM GLO-30, © DLR/Airbus, provided under COPERNICUS by the EU and ESA", "https://registry.opendata.aws/copernicus-dem/"),
    "usgs13": ("USGS 3DEP 1/3 arc-second DEM (public domain)", "https://www.usgs.gov/3d-elevation-program"),
}

GDAL_ENV = dict(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_HTTP_MULTIRANGE="YES",
                GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES", GDAL_CACHEMAX=256, GDAL_HTTP_MAX_RETRY="3", GDAL_HTTP_RETRY_DELAY="1", GDAL_HTTP_TIMEOUT="60")


def cog_env():
    import rasterio
    env = dict(GDAL_ENV)
    ca = os.environ.get("CURL_CA_BUNDLE") or os.environ.get("SSL_CERT_FILE") or os.environ.get("REQUESTS_CA_BUNDLE")
    if ca:
        env["CURL_CA_BUNDLE"] = ca
    return rasterio.Env(**env)


def read_cog(urls: list[str], frame: Frame, grid: Grid, bands=(1,), resampling="bilinear", nodata=None, coarse: float = 1.01) -> np.ndarray | None:
    """Warp remote GeoTIFFs onto a world grid. Returns bands x n x n float32 with NaN where nothing covers.

    `coarse` is how many grid cells one sample of the file may span; more is quicker."""
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.transform import from_origin
    from rasterio.vrt import WarpedVRT

    out = np.full((len(bands), grid.n, grid.n), np.nan, np.float32)
    tf = from_origin(grid.cx - grid.half, -(grid.cz - grid.half), grid.cell, grid.cell)
    hit = False
    with cog_env():
        for u in urls:
            try:
                with rasterio.open("/vsicurl/" + u) as src:  # read from the overview that is just finer than the grid
                    res = src.res[0] * (111320 if src.crs.is_geographic else 1)
                    fit = [i for i, f in enumerate(src.overviews(1)) if res * f <= grid.cell * coarse]
                with rasterio.open("/vsicurl/" + u, **(dict(overview_level=fit[-1]) if fit else {})) as src:
                    nd = src.nodata if nodata is None else nodata
                    with WarpedVRT(src, crs=frame.crs, transform=tf, width=grid.n, height=grid.n, nodata=nd,
                                   resampling=getattr(Resampling, resampling), dtype="float32" if src.dtypes[0] != "uint8" else None) as v:
                        a = v.read(list(bands), masked=True).astype(np.float32).filled(np.nan)
            except rasterio.errors.RasterioIOError as e:
                if "404" in str(e) or "403" in str(e) or "not recognized" in str(e) or "does not exist" in str(e):
                    continue
                raise net.Unavailable(str(e)) from e
            out = np.where(np.isfinite(out), out, a)
            hit = True
            if np.isfinite(out).all():
                break
    return out if hit else None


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


def ground(frame: Frame, grid: Grid) -> tuple[np.ndarray, list[str]]:
    """The best bare ground for a ring, and the names of the sources it came from."""
    used, out = [], None
    if in_us(frame.lat, frame.lon) and grid.cell < 60:
        try:
            out = usgs13(frame, grid)
            if out is not None and np.isfinite(out).mean() > 0.02:
                used.append("usgs13")
            else:
                out = None
        except net.Unavailable:
            out = None
    if out is None or not np.isfinite(out).all():
        t = terrarium(frame, grid)
        if grid.cell < 60:  # the tiles hold a few wild values; the Copernicus model says where
            try:
                c = copernicus(frame, grid)
                if c is not None:
                    wild = np.isfinite(c) & (np.abs(t - c) > 120)
                    if wild.any():
                        t = np.where(ndimage.binary_dilation(wild, iterations=3), np.where(np.isfinite(c), c, t), t)
                        used.append("copernicus")
            except net.Unavailable:
                pass
        out = t if out is None else np.where(np.isfinite(out), out, t)
        used.append("terrarium")
    return out.astype(np.float32), used

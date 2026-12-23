"""Surveys that a country gives away itself and that are finer than what the shared tiles hold of them, and any survey you
hand over yourself.

Italy flew its coasts, rivers and many of its towns with a laser (1 m); its archive cuts out a square on request. Victoria's
whole coast lies in one archive, the land and the sea bed off it alike (2.5 m), and a file can be taken out of its middle.
"""

from __future__ import annotations

import hashlib
import io
import json
import threading
import time
import zipfile
from functools import lru_cache
from pathlib import Path

import numpy as np
import requests
from scipy import ndimage

from .. import net
from ..geo import Frame
from ..raster import Grid, fill

ITALY = "https://sim.mase.gov.it/core/api/pst-ms"
VICTORIA = "https://cl-isd-prd-datashare-s3-delivery.s3.amazonaws.com/PrePackages/VicCoastDEM2021_250cm.zip"
TILE = 5000.0  # metres along one of Victoria's

CREDIT = {
    "italy": ("Piano Straordinario di Telerilevamento Ambientale, Ministero dell'Ambiente e della Sicurezza Energetica (CC BY 4.0)", "https://sim.mase.gov.it/portalediaccesso/"),
    "victoria": ("Victorian Coastal Digital Elevation Model 2021, © State of Victoria, Department of Energy, Environment and Climate Action (CC BY 4.0)",
                 "https://discover.data.vic.gov.au/dataset/victorian-coastal-digital-elevation-model-2021-vcdem-250cm"),
}


class _Far(io.RawIOBase):
    """A file on a server, read a piece at a time and each piece kept."""

    def __init__(self, url: str):
        r = net.session().head(url, timeout=30)
        r.raise_for_status()
        self.url, self.size, self.at = url, int(r.headers["Content-Length"]), 0

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.at

    def seek(self, to, whence=0):
        self.at = to + (0, self.at, self.size)[whence]
        return self.at

    def read(self, n=-1):
        n = self.size - self.at if n < 0 else min(n, self.size - self.at)
        if n <= 0:
            return b""
        raw = net.piece(self.url, self.at, n)
        if raw is None:
            raise net.Unavailable(f"{self.url} went away")
        self.at += len(raw)
        return raw


_lock = threading.Lock()


@lru_cache(maxsize=1)
def _drawer() -> dict:
    """Where each tile lies in Victoria's archive: zone, east and north (kilometres of its north-west corner) to its entry."""
    try:
        z = zipfile.ZipFile(_Far(VICTORIA))
    except (requests.RequestException, zipfile.BadZipFile) as e:
        raise net.Unavailable(str(e)) from e
    out = {}
    for i in z.infolist():
        if "/Tiled_NoBlend/" in i.filename and i.filename.endswith(".asc"):
            p = i.filename[:-4].split("/")
            e, n = p[-1].split("_")[-2:]
            out[int(p[-2][1:]), int(e[1:]), int(n[1:])] = i
    return dict(zip=z, tiles=out)


@lru_cache(maxsize=12)
def _slab(key: tuple) -> tuple[np.ndarray, float, float, float]:
    q = _drawer()
    with _lock:  # one archive, one reading head
        raw = q["zip"].read(q["tiles"][key])
    lines = raw.split(b"\n", 6)
    head = {k.lower(): float(v) for k, v in (s.decode().split() for s in lines[:6])}
    a = np.fromstring(lines[6].decode(), np.float32, sep=" ").reshape(int(head["nrows"]), int(head["ncols"]))
    return np.where(a == head["nodata_value"], np.nan, a), head["xllcorner"], head["yllcorner"], head["cellsize"]


def victoria(frame: Frame, grid: Grid) -> np.ndarray | None:
    if not (140.9 < frame.lon < 150.1 and -39.3 < frame.lat < -37.3):
        return None
    from pyproj import Transformer
    zone = 54 if frame.lon < 144 else 55
    x, z = grid.centres()
    E, N = Transformer.from_crs(frame.crs, f"EPSG:{7800 + zone}", always_xy=True).transform(x, -z)
    tiles = _drawer()["tiles"]
    out = np.full(x.shape, np.nan, np.float32)
    for key in tiles:
        if key[0] != zone:
            continue
        west, north = round(key[1] / 50) * TILE, key[2] * 1000.0  # names are cut short, tiles are not
        if west > E.max() + 5 or west + TILE < E.min() - 5 or north < N.min() - 5 or north - TILE > N.max() + 5:
            continue
        a, x0, y0, cell = _slab(key)
        r, c = a.shape[0] - .5 - (N - y0) / cell, (E - x0) / cell - .5
        m = (r > -.5) & (c > -.5) & (r < a.shape[0] - .5) & (c < a.shape[1] - .5)
        if m.any():
            out[m] = ndimage.map_coordinates(a, [r[m], c[m]], order=1, mode="nearest")
    if np.isfinite(out).mean() < .02:
        return None
    # surf hid the bed from the laser here and there: carry on smoothly from the low ground all round, never from a cliff
    gap, low = ~np.isfinite(out), out < 2
    if not low.any():
        return out
    bed = fill(np.where(low, out, np.nan))
    return np.where(gap & (ndimage.distance_transform_edt(gap) * grid.cell < 120), bed, out).astype(np.float32)


def _ask(ring: list[tuple[float, float]], patience: float) -> list[Path]:
    """Italy's archive takes an order, cuts it while you wait, and hands it over."""
    wkt = "POLYGON((" + ",".join(f"{lo:.5f} {la:.5f}" for lo, la in [*ring, ring[0]]) + "))"
    box = net.CACHE / "italy" / hashlib.sha1(wkt.encode()).hexdigest()[:16]
    if (box / "done").is_file():
        return sorted(box.glob("*.tif*"))
    s = net.session()
    try:
        cart = s.post(f"{ITALY}/cart", json=[dict(layer="pst:qu_lidar_1x1", polygon=wkt)], timeout=60)
        if cart.status_code >= 400:
            return []
        cart = cart.json()["cart_id"]
        poly = s.get(f"{ITALY}/cart/{cart}", timeout=60).json()["polygons"][0]["id"]
        end, want, ready = time.time() + patience, None, {}
        while time.time() < end and (want is None or len(ready) < want):
            time.sleep(4)
            for e in s.get(f"{ITALY}/cart/{cart}/polling", timeout=60).json():
                if e.get("layer") != "dtm_1x1":
                    continue
                if e["type"] == "layer-info-update":
                    want = e["files_count"]
                elif e["type"] == "layer-file-ready":
                    ready[e["file_id"]] = 1
                else:
                    want = 0
        if want is None or len(ready) < want:
            raise net.Unavailable("Italy's archive is taking too long")
        box.mkdir(parents=True, exist_ok=True)
        for i in ready:
            r = s.get(f"{ITALY}/download/{poly}/{i}", timeout=120)
            r.raise_for_status()
            with zipfile.ZipFile(io.BytesIO(r.content)) as z:
                for k, name in enumerate(n for n in z.namelist() if n.lower().endswith((".tif", ".tiff"))):
                    (box / f"{int(i)}_{k}.tif").write_bytes(z.read(name))
        (box / "done").write_text(wkt)
    except requests.exceptions.ProxyError as e:
        raise net.Unavailable(f"the network does not allow {ITALY.split('/')[2]}") from e
    except (requests.RequestException, zipfile.BadZipFile, json.JSONDecodeError, KeyError, IndexError) as e:
        raise net.Unavailable(f"Italy's archive: {e}") from e
    return sorted(box.glob("*.tif*"))


def italy(frame: Frame, grid: Grid, patience: float = 150) -> np.ndarray | None:
    if grid.half > 600:
        return None
    h = grid.half + 10
    la, lo = frame.latlon(np.array([-h, h, h, -h]) + grid.cx, np.array([h, h, -h, -h]) + grid.cz)
    a = files(_ask(list(zip(lo, la)), patience), frame, grid)
    if a is None:
        return None
    # its sheets, a hundredth of a degree tall, come a row short: along their edge a slope would have a step in it
    x, z = grid.centres()
    seam = np.abs((frame.latlon(x, z)[0] * 100 + .5) % 1 - .5) * 1112 < 2.5
    return np.where(seam & np.isfinite(a[0]), fill(np.where(seam, np.nan, a[0]).astype(np.float32)), a[0]) if seam.any() else a[0]


def files(paths, frame: Frame, grid: Grid) -> tuple[np.ndarray, float] | None:
    """Heights out of GeoTIFFs on this machine, and how many metres apart their samples are."""
    import rasterio
    from rasterio.enums import Resampling
    from rasterio.transform import from_origin
    from rasterio.vrt import WarpedVRT
    out, native = np.full((grid.n, grid.n), np.nan, np.float32), []
    tf = from_origin(grid.cx - grid.half, -(grid.cz - grid.half), grid.cell, grid.cell)
    for p in paths:
        with rasterio.open(p) as src:
            if src.crs is None:
                raise ValueError(f"{p} does not say where on Earth it lies (it has no coordinate system)")
            step = abs(src.res[1]) * (111320 if src.crs.is_geographic else 1)
            how = Resampling.average if grid.cell > 2 * step else Resampling.bilinear
            with WarpedVRT(src, crs=frame.crs, transform=tf, width=grid.n, height=grid.n, resampling=how, dtype="float32", nodata=-9999, src_nodata=src.nodata) as v:
                a = v.read(1)
        a = np.where((a < -500) | (a > 9000), np.nan, a)
        if np.isfinite(a).any():
            native.append(step)
            out = np.where(np.isfinite(out), out, a)
    return (out, float(np.median(native))) if native else None


def finer(frame: Frame, grid: Grid, cc: str | None, native: float) -> tuple[np.ndarray, float, str] | None:
    """Heights (NaN where it has none), metres between its samples and its name, if a country has better than `native` here."""
    if cc in ("IT", "VA", "SM") and native > 1.5 and grid.cell < 1.5:
        a = italy(frame, grid)
        return None if a is None else (a, 1.0, "italy")
    if cc == "AU" and native > 2.5 and grid.cell < 16:
        a = victoria(frame, grid)
        return None if a is None else (a, 2.5, "victoria")
    return None

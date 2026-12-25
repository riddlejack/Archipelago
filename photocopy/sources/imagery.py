"""The ground's colour: Sentinel-2 surface reflectance from the photo's own month, and ESA WorldCover land cover."""

from __future__ import annotations

import math
import time
from concurrent.futures import ThreadPoolExecutor
import re

import numpy as np

from .. import net
from ..geo import Frame
from ..raster import Grid
from .dem import read_cog

S2 = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/"
WORLDCOVER = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{t}_Map.tif"
NAIP = "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage"

CREDIT = {
    "sentinel2": ("Contains modified Copernicus Sentinel-2 data", "https://registry.opendata.aws/sentinel-2-l2a-cogs/"),
    "worldcover": ("© ESA WorldCover project 2021, contains modified Copernicus Sentinel data (CC BY 4.0)", "https://esa-worldcover.org/"),
    "naip": ("USDA NAIP aerial imagery via the USGS National Map (public domain)", "https://www.usgs.gov/centers/eros/science/usgs-eros-archive-aerial-photography-national-agriculture-imagery-program-naip"),
}


def _tiles(frame: Frame, half: float) -> list[str]:
    """The MGRS squares under a square of ground, nearest first."""
    import mgrs
    m = mgrs.MGRS()
    out = {}
    k = max(2, math.ceil(2 * half / 60000) + 1)
    for z in np.linspace(-half, half, k):
        for x in np.linspace(-half, half, k):
            la, lo = frame.latlon(x, z)
            t = m.toMGRS(float(la), float(lo), MGRSPrecision=0)
            out[t] = min(out.get(t, 1e18), x * x + z * z)
    return sorted(out, key=out.get)


def _next_door(frame: Frame) -> list[str]:
    """The square over a place by the count of the zone beside its own. A square cut thin by the edge of its zone is not in the archive:
    the pictures there are filed under the neighbour's."""
    from pyproj import Transformer
    lat, lon = float(frame.lat), float(frame.lon)
    if abs(lat) > 80:
        return []
    from mgrs import MGRS
    own = MGRS().toMGRS(lat, lon, MGRSPrecision=0)
    zone, band = int(own[:-3]), own[-3]
    left = (lon + 180) % 6
    if 1.3 / math.cos(math.radians(lat)) < min(left, 6 - left):
        return []
    zone = (zone - 1 + (-1 if left < 3 else 1)) % 60 + 1
    e, n = Transformer.from_crs(4326, (32700 if lat < 0 else 32600) + zone, always_xy=True).transform(lon, lat)
    col = "ABCDEFGHJKLMNPQRSTUVWXYZ"[(zone - 1) % 3 * 8:][:8]
    if not 1e5 <= e < 9e5:
        return []
    row = "ABCDEFGHJKLMNPQRSTUV"[(int(n // 1e5) + (0 if zone % 2 else 5)) % 20]
    return [f"{zone}{band}{col[int(e // 1e5) - 1]}{row}"]


FULL = .25  # the most light that these pictures have a number for: so it was in all of seventeen scenes, of six places from 2019 to 2023 (the handbook says .3558)
LINE = .1016, .7  # from a band's number, ten thousand to the whole, to the picture's


def _prefixes(prefix: str) -> list[str]:
    xml = net.get(S2, params={"list-type": "2", "delimiter": "/", "prefix": prefix}, cache=False).decode()
    return re.findall(r"<Prefix>([^<]+)</Prefix>", xml)[1:]


def scenes(tile: str, month: int, year: int, want: int = 3) -> list[tuple[float, str]]:
    """Clear scenes over an MGRS square from the given month (or its neighbours) of recent years: (cloud %, url base)."""
    zone, band, sq = tile[:-3].lstrip("0"), tile[-3], tile[-2:]
    found: list[tuple[float, str]] = []
    years = sorted(range(2018, max(year, 2023) + 1), key=lambda y: abs(y - year))  # a photo older than the satellite gets its first years
    for spread in (0, 1, -1):
        for y in years[:5]:
            m = (month - 1 + spread) % 12 + 1
            names = _prefixes(f"sentinel-s2-l2a-cogs/{zone}/{band}/{sq}/{y}/{m}/")

            def cover(p):
                j = net.get_json(S2 + p + p.rstrip("/").rsplit("/", 1)[1] + ".json", missing_ok=True)
                if not j:
                    return None
                q = j["properties"]
                bad = q.get("eo:cloud_cover", 100) + 0.8 * q.get("s2:nodata_pixel_percentage", q.get("sentinel:data_coverage") and 100 - q["sentinel:data_coverage"] or 0)
                return bad, S2 + p
            found += [c for c in net.many(cover, names, 12) if c]
            found.sort()
            if len([c for c in found if c[0] < 6]) >= want:
                return found[:want]
        if found and found[0][0] < 15:
            break
    return found[:want]


def unclipped(a: np.ndarray, bands) -> np.ndarray:
    """The picture (3 x n x n, 0 to 255) with what is too bright for it from the bands it was made of, which `bands` fetches. A quarter of the light is not much: pale stone, concrete and any
    desert send back more. Red runs into the end of the scale first, and an orange beach came out yellow. Only what has no hue at all and is brighter than any ground may be cloud, and is held."""
    full = np.nan_to_num(a) >= 253
    if full.any(0).mean() < .001:
        return a
    try:
        raw = bands()
    except net.Unavailable:
        return a
    if any(b is None for b in raw):
        return a
    new = np.stack([b[0] for b in raw]) * LINE[0] + LINE[1]
    new = np.clip(new, 0, .8 / FULL * 255)
    pale = new[0] < 1.12 * new[2]
    new = np.where(pale, new * np.minimum(1, .42 / FULL * 255 / np.maximum(new.max(0), 1)), new)
    return np.where(full.any(0) & np.isfinite(new).all(0), new, a).astype(a.dtype)


def reflectance(frame: Frame, grid: Grid, month: int, year: int) -> tuple[np.ndarray, list[str]] | None:
    """Linear surface reflectance (n x n x 3). The picture (TCI) stores reflectance 0 to FULL as 0 to 255; ground that is brighter still is told by the bands themselves."""

    def one(tile):
        """The clearest scene over one MGRS square, patched with the next where it has gaps."""
        out, used = None, []
        for cloud, base in scenes(tile, month, year):
            a = read_cog([base + "TCI.tif"], frame, grid, bands=(1, 2, 3), nodata=0, resampling="cubic" if grid.cell < 40 else "average", coarse=1.01 if grid.cell < 10 else 2.6)
            if a is None or not np.isfinite(a).any():  # the satellite's path ended short of here that day
                continue
            a = unclipped(a, lambda: net.many(lambda b: read_cog([base + b + ".tif"], frame, grid, nodata=0, resampling="cubic" if grid.cell < 40 else "average", coarse=1.01 if grid.cell < 10 else 2.6), ["B04", "B03", "B02"], 3))
            out = a if out is None else np.where(np.isfinite(out), out, a)
            used.append(base.rstrip("/").rsplit("/", 1)[1])
            if cloud < 8 and np.isfinite(out).all(0).mean() > .98:
                break
        return out, used

    out, used, r = None, [], grid.half + max(abs(grid.cx), abs(grid.cz))
    first = _tiles(frame, r)[:16]
    # each picture reaches ten kilometres past its square, and a square that is mostly sea may have none of its own
    for tiles in (first, _next_door(frame), [t for t in _tiles(frame, r + 9000) if t not in first][:8]):
        for a, u in net.many(one, tiles, 8):
            if a is None:
                continue
            if out is None:
                out, used = a, used + u
            elif (np.isfinite(a).all(0) & ~np.isfinite(out).all(0)).any():
                out, used = np.where(np.isfinite(out), out, a), used + u
        if out is not None and np.isfinite(out).mean() > .98:
            break
    if out is None:
        return None
    from ..raster import fill
    rgb = np.stack([fill(b) for b in out], -1)
    return np.clip(rgb / 255 * FULL, 0, 1), used


def green_and_infrared(frame: Frame, grid: Grid, month: int, year: int) -> np.ndarray | None:
    """Reflectance in green and in the near infrared (2 x n x n), from one clear scene of the month: water is dark in the second, stones are not."""
    tiles = _tiles(frame, grid.half + max(abs(grid.cx), abs(grid.cz)))
    for _, base in scenes(tiles[0], month, year)[:2] if tiles else []:
        a = net.many(lambda b: read_cog([base + b + ".tif"], frame, grid, nodata=0, resampling="cubic", coarse=1.01), ["B03", "B08"], 2)
        if all(b is not None and np.isfinite(b).mean() > .98 for b in a):
            from ..raster import fill
            return np.stack([np.clip(fill(b[0]) / 10000, 0, 1) for b in a])
    return None


def frozen(frame: Frame, grid: Grid, used: list[str]) -> np.ndarray | None:
    """Where the scenes that `used` names (as `reflectance` gives them) saw snow or ice, n x n. To the eye white dolomite and its scree are as bright and as gray as snow; but snow swallows the
    short infrared light that every stone sends back."""
    out = None
    for name in used:
        if not (m := re.fullmatch(r"S2\w_(\d+)([A-Z])([A-Z]{2})_(\d{4})(\d{2})\d{2}_\d+_L2A", name)):
            continue
        zone, band, sq, y, month = m.groups()
        base = f"{S2}sentinel-s2-l2a-cogs/{int(zone)}/{band}/{sq}/{y}/{int(month)}/{name}/"
        a = net.many(lambda b: read_cog([base + b + ".tif"], frame, grid, nodata=0, resampling="bilinear" if grid.cell < 40 else "average", coarse=1.01 if grid.cell < 10 else 2.6), ["B03", "B11"], 2)
        if any(b is None for b in a):
            continue
        green, short = (b[0] for b in a)
        q = (green - short) / np.maximum(green + short, 1)
        out = q if out is None else np.where(np.isfinite(out), out, q)
        if np.isfinite(out).mean() > .98:
            break
    return None if out is None else out > .4


def worldcover(frame: Frame, grid: Grid) -> np.ndarray | None:
    """10 tree, 20 shrub, 30 grass, 40 crop, 50 built, 60 bare, 70 snow, 80 water, 90 wetland, 95 mangrove, 100 moss."""
    w, s, e, n = frame.bbox(grid.half + max(abs(grid.cx), abs(grid.cz)))
    urls = []
    for la in range(math.floor(s / 3) * 3, math.floor(n / 3) * 3 + 1, 3):
        for lo in range(math.floor(w / 3) * 3, math.floor(e / 3) * 3 + 1, 3):
            urls.append(WORLDCOVER.format(t=f"{'N' if la >= 0 else 'S'}{abs(la):02d}{'E' if lo >= 0 else 'W'}{abs(lo):03d}"))
    a = read_cog(urls, frame, grid, resampling="nearest", nodata=0)
    return None if a is None else np.nan_to_num(a[0]).astype(np.uint8)


def naip(frame: Frame, grid: Grid, patience: float = 20) -> np.ndarray | None:
    """0.6 m aerial colour in the United States. Display-referred, so callers fit it to Sentinel-2's reflectance. `patience`: the seconds that
    the first piece of a large one may take before the rest is not asked for."""
    import io

    from PIL import Image
    from pyproj import Transformer
    la, lo = frame.latlon(grid.cx, grid.cz)
    to = Transformer.from_crs("EPSG:4326", "EPSG:3857", always_xy=True)
    mx, my = to.transform(float(lo), float(la))
    k = 1 / math.cos(math.radians(float(la)))
    r = grid.half * k * 1.02
    # (the server gives up on a big piece of country at once: it is asked for two kilometres at a time)
    # The square around the spot comes at its full 4000 pixels in sixteen pieces, four at a time: one picture of that size took it 85 seconds, its quarters
    # side by side 25. On a bad day half of what is asked for fails, and a small piece that came is kept for the next try
    wide = grid.half > 1100
    n = math.ceil(grid.half / 1100) if wide else 4

    def question(q, n, px):
        side = 2 * r / n
        x0, y1 = mx - r + q[0] * side, my + r - q[1] * side
        return dict(bbox=f"{x0},{y1 - side},{x0 + side},{y1}", bboxSR=3857, imageSR=3857, size=f"{px},{px}", format="jpgpng", bandIds="0,1,2", f="image")
    if not wide and all(net.kept(NAIP, question((i, j), 2, 2000)) for j in range(2) for i in range(2)):  # quarters, as they were asked for until December 2026
        n = 2
    px = min(4000, round(grid.n * 1.1)) // n if wide else 4000 // n

    def part(q):
        raw = net.get(NAIP, params=question(q, n, px), **(dict(timeout=max(30, patience * 1.5), tries=2) if wide else dict(timeout=60, tries=6)))
        return np.asarray(Image.open(io.BytesIO(raw)).convert("RGB"))
    todo = [(i, j) for j in range(n) for i in range(n)]
    start, parts = time.monotonic(), []
    if wide:
        parts = [part(todo[0])]
        if time.monotonic() - start > patience:  # on a bad day it takes half a minute for each
            raise net.Unavailable("the aerial picture server is too slow just now")
    ex = ThreadPoolExecutor(4)
    try:
        parts += ex.map(part, todo[len(parts):], timeout=90)  # some days it takes the question and never answers
    except TimeoutError:
        raise net.Unavailable("the aerial picture server is too slow just now") from None
    finally:
        ex.shutdown(wait=False, cancel_futures=True)
    im = np.concatenate([np.concatenate(parts[j * n:j * n + n], 1) for j in range(n)]).astype(np.float32) / 255
    if im.std() < 0.01:
        return None
    x, z = grid.centres()
    e, n = frame.to_crs("EPSG:3857").transform(x, -z)
    from .. import nd as ndimage
    r_, c_ = (my + r - n) / (2 * r) * im.shape[0] - 0.5, (e - mx + r) / (2 * r) * im.shape[1] - 0.5
    return np.stack([ndimage.map_coordinates(im[..., b], [r_, c_], order=1, mode="nearest") for b in range(3)], -1)

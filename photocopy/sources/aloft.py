"""Czechia, France, the Netherlands and Switzerland from the air, photographed anew every few years, 10 to 25 cm a pixel, and given away.

The first three cut any box out of one picture of the whole country, the last hands out squares of a kilometre."""

from __future__ import annotations

import io
import json
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image
from .. import nd as ndimage

from .. import net
from ..geo import Frame
from ..raster import Grid
from .dem import read_cog
from .sheets import _ends

BOX = "SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS={crs}&BBOX={w},{s},{e},{n}&WIDTH={across}&HEIGHT={down}&FORMAT=image/jpeg&LAYERS={layer}"
CZECH = "https://ags.cuzk.gov.cz/arcgis1/rest/services/ORTOFOTO/MapServer/export?bbox={w},{s},{e},{n}&bboxSR=32633&imageSR=32633&size={across},{down}&format=jpg&f=image"
SERVED = {  # address, coordinates, layer, metres of its pixels
    "FR": ("https://data.geopf.fr/wms-r?", "EPSG:2154", "HR.ORTHOIMAGERY.ORTHOPHOTOS", .2),
    "NL": ("https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0?", "EPSG:28992", "Actueel_ortho25", .25),  # (the finer one is flown in winter, when the trees are bare)
    "CZ": (CZECH, "EPSG:32633", "", .2),
}
SWISS = "https://data.geo.admin.ch/api/stac/v1/collections/ch.swisstopo.swissimage-dop10/items"
CREDIT = {
    "FR": ("BD ORTHO, © IGN (Licence Ouverte 2.0)", "https://geoservices.ign.fr/bdortho"),
    "NL": ("Luchtfoto Beeldmateriaal Nederland (CC BY 4.0)", "https://www.beeldmateriaal.nl/"),
    "CZ": ("Ortofoto ČR, © ČÚZK (CC BY 4.0)", "https://geoportal.cuzk.cz/"),
    "CH": ("SWISSIMAGE 10 cm, © swisstopo", "https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10"),
}
NAME = {"CZ": "aerial imagery of Czechia", "FR": "BD ORTHO aerial imagery of France", "NL": "aerial imagery of the Netherlands", "CH": "SWISSIMAGE aerial imagery"}
SIDE = 2000  # pixels of a piece: none of them gives more than 2500


def boxes(cc: str, frame: Frame, grid: Grid) -> list[tuple[str, tuple[float, float, float, float]]]:
    """The address of each piece of a ring and the box it shows."""
    home, crs, layer, finest = SERVED[cc]
    E, N = _ends(frame, grid, crs)
    cell = max(finest, .8 * grid.cell)
    w, s = np.floor(E.min() / 10 - 1) * 10, np.floor(N.min() / 10 - 1) * 10
    side = SIDE * cell
    out = []
    for i in range(int(np.ceil((E.max() + 10 - w) / side))):
        for j in range(int(np.ceil((N.max() + 10 - s) / side))):
            b = tuple(round(float(q), 3) for q in (w + i * side, s + j * side, w + (i + 1) * side, s + (j + 1) * side))
            out.append(((home if "{w}" in home else home + BOX).format(crs=crs, layer=layer, w=b[0], s=b[1], e=b[2], n=b[3], across=SIDE, down=SIDE), b))
    return out


def _cut(cc: str, frame: Frame, grid: Grid) -> np.ndarray:
    from rasterio.enums import Resampling
    from rasterio.transform import from_bounds, from_origin
    from rasterio.warp import reproject
    out = np.zeros((3, grid.n, grid.n), np.uint8)
    tf = from_origin(grid.cx - grid.half, -(grid.cz - grid.half), grid.cell, grid.cell)
    some = boxes(cc, frame, grid)
    with ThreadPoolExecutor(4) as pool:
        for (_, b), raw in zip(some, pool.map(lambda q: net.get(q[0], missing_ok=True, timeout=90), some)):
            if not raw or raw[:2] != b"\xff\xd8":  # (what goes wrong is told in words)
                continue
            a = np.maximum(np.moveaxis(np.asarray(Image.open(io.BytesIO(raw)).convert("RGB")), -1, 0), 1)
            new = np.zeros_like(out)
            reproject(a, new, src_transform=from_bounds(*b, a.shape[2], a.shape[1]), src_crs=SERVED[cc][1], dst_transform=tf, dst_crs=frame.crs, resampling=Resampling.average if grid.cell > 1.3 * (b[2] - b[0]) / SIDE else Resampling.bilinear)
            empty = out.max(0) == 0
            out[:, empty] = new[:, empty]
    return out


def _squares(frame: Frame, grid: Grid) -> list[str]:
    """Those of Switzerland, the newest of each."""
    x, z = (np.array([-1, 1]) * grid.half + c for c in (grid.cx, grid.cz))
    la, lo = (q.ravel() for q in frame.latlon(*np.meshgrid(x, z)))
    url, params, found = SWISS, dict(bbox=f"{lo.min():.5f},{la.min():.5f},{lo.max():.5f},{la.max():.5f}", limit="100"), {}
    while url:
        got = json.loads(net.get(url, params=params))
        for f in got["features"]:
            _, year, square = f["id"].rsplit("_", 2)
            files = [a["href"] for a in f["assets"].values() if a["href"].endswith(".tif")]
            pick = next((q for q in files if ("_2_2056" in q) == (grid.cell > 1.6)), files[0])
            found[square] = max(found.get(square, ("", "")), (year, pick))
        url, params = next((q["href"] for q in got.get("links", []) if q["rel"] == "next"), None), None
    return [u for _, u in found.values()]


def picture(cc: str, frame: Frame, grid: Grid) -> np.ndarray | None:
    """A ring's ground in colour, 0 to 1 as a screen shows it, or None where a good part of it lies outside the country."""
    if cc in SERVED:
        out = _cut(cc, frame, grid)
    else:
        out, keys = np.zeros((3, grid.n, grid.n), np.uint8), _squares(frame, grid)
        with ThreadPoolExecutor(6) as pool:
            for i in range(0, len(keys), 6):
                for a in pool.map(lambda u: read_cog([u], frame, grid, bands=(1, 2, 3), coarse=1.5), keys[i:i + 6]):
                    if a is not None:
                        new = (out.max(0) == 0) & np.isfinite(a[0]) & (np.nan_to_num(a).max(0) > 2)
                        out[:, new] = np.nan_to_num(a[:, new]).astype(np.uint8)
    here = out.max(0) > 0
    if cc in SERVED:  # past the border it is white, and so are a few roofs, but none 20 m wide all over
        here &= ~ndimage.binary_dilation(ndimage.minimum_filter(out.min(0), 41) > 253, iterations=21)
    if here.mean() < .8:
        return None
    out = np.moveaxis(out, 0, -1).astype(np.float32) / 255
    out[~here] = np.median(out[here][::97], 0)
    return out

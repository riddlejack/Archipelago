"""Countries that give their laser surveys away not as points but as two sheets of 1 m or finer: the bare ground, and the top of all that stands on it.

Canada and New Zealand have joined every flight they have into one pair of sheets for the whole country, Scotland and Switzerland hand them out square by square,
and Czechia, England, Flanders, France, the Netherlands and Norway cut out of theirs whatever box one asks for. What lies between the two is
every roof and every tree in its true height and shape. The sheets don't say which is which, but a roof lies in planes and a crown
never does. They know nothing of how bright the ground is in the infrared, so `intensity` stays empty.
"""

from __future__ import annotations

import json
import re
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from pyproj import Transformer
from .. import nd as ndimage

from .. import net
from ..geo import Frame
from ..raster import Grid, fill
from .dem import read_cog
from .lidar import Rasters

CANADA = "https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-mosaic-{m}m/{t}-mosaic-{m}m-{what}.tif"
ZEALAND = "https://nz-elevation.s3.ap-southeast-2.amazonaws.com/new-zealand/new-zealand/{what}_1m/2193/{t}.tiff"
SCOTLAND = "https://srsp-open-data.s3.eu-west-2.amazonaws.com/"
FLIGHTS = ("national-lidar-programme", "orkney-islands-council-23", "phase-6", "phase-5", "phase-4", "phase-3", "phase-2", "phase-1")  # the newest first
SWISS = "https://data.geo.admin.ch/api/stac/v1/collections/ch.swisstopo.{what}/items"
# where a box is cut out of a whole country's sheet: its coordinates, the finest cell in metres, the sheets, and the address with what goes into it
FRANCE = "https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=IGNF_LIDAR-HD_{what}_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93&STYLES=&CRS=EPSG:2154&BBOX={w},{s},{e},{n}&WIDTH={across}&HEIGHT={down}&FORMAT=image/geotiff"
HOLLAND = "https://service.pdok.nl/rws/ahn/wcs/v1_0?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID={what}_05m&FORMAT=image/tiff&SUBSET=x({w},{e})&SUBSET=y({s},{n})&SCALESIZE=x({across}),y({down})"
CZECHIA = "https://ags.cuzk.gov.cz/arcgis2/rest/services/{what}/ImageServer/exportImage?bbox={w},{s},{e},{n}&bboxSR=32633&imageSR=32633&size={across},{down}&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image"
FLANDERS = "https://geo.api.vlaanderen.be/DHMV/wcs?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=DHMVII_{what}_1m&FORMAT=image/tiff&SUBSET=x({w},{e})&SUBSET=y({s},{n})&SCALESIZE=x({across}),y({down})"
NORWAY = "https://hoydedata.no/arcgis/rest/services/NHM_{what}_25833/ImageServer/exportImage?bbox={w},{s},{e},{n}&bboxSR=25833&imageSR=25833&size={across},{down}&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image"
ENGLAND = "https://environment.data.gov.uk/spatialdata/{what}/wcs?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID={sheet}&FORMAT=image/tiff&SUBSET=E({w},{e})&SUBSET=N({s},{n})&SCALEFACTOR={share}"
SERVED = {
    "FR": ("EPSG:2154", .5, {"ground": dict(what="MNT"), "top": dict(what="MNS")}, FRANCE),
    "NL": ("EPSG:28992", .5, {"ground": dict(what="dtm"), "top": dict(what="dsm")}, HOLLAND),
    "CZ": ("EPSG:32633", 1.0, {"ground": dict(what="dmr5g"), "top": dict(what="dmp1g")}, CZECHIA),
    "BE": ("EPSG:31370", 1.0, {"ground": dict(what="DTM"), "top": dict(what="DSM")}, FLANDERS),
    "NO": ("EPSG:25833", 1.0, {"ground": dict(what="DTM"), "top": dict(what="DOM")}, NORWAY),
    "EN": ("EPSG:27700", 1.0, {"ground": dict(what="lidar-composite-digital-terrain-model-dtm-1m", sheet="13787b9a-26a4-4775-8523-806d13af58fc__Lidar_Composite_Elevation_DTM_1m"),
                               "top": dict(what="lidar-composite-digital-surface-model-first-return-dsm-1m", sheet="df4e3ec3-315e-48aa-aaaf-b5ae74d7b2bb__Lidar_Composite_Elevation_FZ_DSM_1m")}, ENGLAND),
}
PIECE = {"CZ": 400}  # the most pixels a side that one asks for at once: the Czech server takes half a minute over a square of a thousand, and ten seconds over nine that make it up
THIN = {"CZ"}  # flown with a point every metre or two: a wood comes out as smooth as a roof, and only the map can tell them apart
CREDIT = {
    "FR": ("LiDAR HD, © IGN (Licence Ouverte 2.0)", "https://geoservices.ign.fr/lidarhd"),
    "NL": ("Actueel Hoogtebestand Nederland, Rijkswaterstaat, provinces and water boards (CC0)", "https://www.ahn.nl/"),
    "EN": ("LIDAR Composite 1m, © Environment Agency copyright and/or database right (Open Government Licence v3.0)", "https://environment.data.gov.uk/survey"),
    "CZ": ("DMR 5G and DMP 1G, © ČÚZK (CC BY 4.0)", "https://geoportal.cuzk.cz/"),
    "BE": ("Digitaal Hoogtemodel Vlaanderen II, © Digitaal Vlaanderen", "https://www.vlaanderen.be/digitaal-vlaanderen/onze-oplossingen/earth-observation-data-science-eodas/het-digitaal-hoogtemodel"),
    "NO": ("Nasjonal høydemodell, © Kartverket (CC BY 4.0)", "https://hoydedata.no/"),
    "CH": ("swissSURFACE3D Raster and swissALTI3D, © swisstopo", "https://www.swisstopo.admin.ch/en/height-model-swisssurface3d-raster"),
    "GB": ("Scottish Public Sector LiDAR, © Crown copyright Scottish Government, SEPA, Fugro and Scottish Water (Open Government Licence v3.0)", "https://remotesensingdata.gov.scot/"),
    "CA": ("High Resolution Digital Elevation Model Mosaic, Natural Resources Canada (Open Government Licence - Canada)", "https://open.canada.ca/data/en/dataset/0fe65119-e96e-4a57-8bfe-9d9245fba06b"),
    "NZ": ("New Zealand LiDAR 1m DEM and DSM, Toitū Te Whenua Land Information New Zealand (CC BY 4.0)", "https://www.linz.govt.nz/products-services/data/types-linz-data/elevation-data"),
}
NAME = {"FR": "LiDAR HD of France", "NL": "Actueel Hoogtebestand Nederland", "EN": "Environment Agency LIDAR of England", "CZ": "DMP 1G laser survey of Czechia", "BE": "Digitaal Hoogtemodel Vlaanderen", "NO": "Nasjonal høydemodell of Norway", "CH": "swissSURFACE3D", "GB": "Scottish Public Sector LiDAR", "CA": "High Resolution Digital Elevation Model of Canada", "NZ": "New Zealand LiDAR 1m"}
LEAST = .4  # share of the near square that has to be flown
TALL = 2.0  # metres from which a thing is a roof or a crown


def _ends(frame: Frame, grid: Grid, crs: str) -> tuple[np.ndarray, np.ndarray]:
    a = np.array([-1, 0, 1]) * grid.half
    x, z = (q.ravel() for q in np.meshgrid(a + grid.cx, a + grid.cz))
    return Transformer.from_crs(frame.crs, crs, always_xy=True).transform(x, -z)


def _canada(frame: Frame, grid: Grid, what: str) -> list[str]:
    """Squares of 500 km, counted from the west and the south."""
    E, N = _ends(frame, grid, "EPSG:3979")
    at = sorted(set(zip((np.floor(E / 5e5) + 6).astype(int).tolist(), (np.ceil(N / 5e5) + 2).astype(int).tolist())))
    return [CANADA.format(m=1 if grid.cell < 3 else 2, t=f"{c}_{r}", what={"ground": "dtm", "top": "dsm"}[what]) for c, r in at]


LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"  # (map sheets leave out I and O)


def _zealand(frame: Frame, grid: Grid, what: str) -> list[str]:
    """Sheets of the country's 1:50,000 map: AS21 lies in the north, CJ10 in the south."""
    E, N = _ends(frame, grid, "EPSG:2193")
    at = sorted(set(zip(np.floor((E - 988000) / 24000).astype(int).tolist(), (np.floor((6234000 - N) / 36000) + LETTERS.index("S")).astype(int).tolist())))
    return [ZEALAND.format(t=f"{LETTERS[r // 24]}{LETTERS[r % 24]}{c:02d}", what={"ground": "dem", "top": "dsm"}[what]) for c, r in at if 0 <= r < 24 * 24 and c >= 0]


def corner(name: str) -> tuple[float, float, float] | None:
    """West and south of a square of the British grid and how long its sides are, from its name: NT27, NS16NE or NG2003, as metres."""
    m = re.match(r"([A-HJ-Z])([A-HJ-Z])(\d+)([NS][EW])?(?=_|$)", name)
    if not m or len(m[3]) % 2:
        return None
    a, b = ("ABCDEFGHJKLMNOPQRSTUVWXYZ".index(q) for q in m.group(1, 2))
    E, N = ((a - 2) % 5 * 5 + b % 5) * 1e5, (19 - a // 5 * 5 - b // 5) * 1e5
    k = len(m[3]) // 2
    side = 1e5 / 10**k
    E, N = E + int(m[3][:k]) * side, N + int(m[3][k:]) * side
    if m[4]:
        side /= 2
        E, N = E + side * (m[4][1] == "E"), N + side * (m[4][0] == "N")
    return E, N, side


def _named(E: float, N: float) -> str:
    """The hundred kilometres a spot lies in and its first figure east, with which the name of every square there begins."""
    e, n = int(E // 1e5) + 10, int(N // 1e5) + 5
    L = "ABCDEFGHJKLMNOPQRSTUVWXYZ"
    return L[(4 - n // 5) * 5 + e // 5] + L[(4 - n % 5) * 5 + e % 5] + str(int(E % 1e5 // 1e4))


def _scotland(frame: Frame, grid: Grid, what: str) -> list[str]:
    E, N = _ends(frame, grid, "EPSG:27700")
    if N.max() < 5.3e5 or E.max() < 0:
        return []
    w, s, e, n = E.min(), N.min(), E.max(), N.max()
    begin = sorted({_named(x, y) for x in {w, e, (w + e) / 2} for y in {s, n} if x >= 0})
    out = []
    folders = [f"lidar/{f}/{'dtm' if what == 'ground' else 'dsm'}/27700/gridded/{b}" for f in FLIGHTS for b in begin]
    with ThreadPoolExecutor(8) as pool:
        for got in pool.map(_listed, folders):
            for k in got:
                if (c := corner(k.rsplit("/", 1)[1])) and c[0] < e and c[0] + c[2] > w and c[1] < n and c[1] + c[2] > s:
                    out.append(SCOTLAND + k)
    return out


def _listed(prefix: str) -> list[str]:
    out, more = [], None
    while True:
        raw = net.get(SCOTLAND, params={"list-type": "2", "prefix": prefix, **({"continuation-token": more} if more else {})}).decode()
        out += re.findall(r"<Key>([^<]+\.tif)</Key>", raw)
        m = re.search(r"<NextContinuationToken>([^<]+)</NextContinuationToken>", raw)
        if not m:
            return out
        more = m[1]


def _swiss(frame: Frame, grid: Grid, what: str) -> list[str]:
    """Squares of a kilometre; of one flown twice the newer first."""
    x, z = (np.array([-1, 1]) * grid.half + c for c in (grid.cx, grid.cz))
    la, lo = (q.ravel() for q in frame.latlon(*np.meshgrid(x, z)))
    params = dict(bbox=f"{lo.min():.5f},{la.min():.5f},{lo.max():.5f},{la.max():.5f}", limit="100")
    url, found = SWISS.format(what="swissalti3d" if what == "ground" else "swisssurface3d-raster"), []
    while url:
        got = json.loads(net.get(url, params=params))
        found += got["features"]
        url, params = next((q["href"] for q in got.get("links", []) if q["rel"] == "next"), None), None
    out = {}
    for f in sorted(found, key=lambda f: f["id"]):  # swissalti3d_2019_2616-1091
        files = [a["href"] for a in f["assets"].values() if a["href"].endswith(".tif")]
        out[f["id"].rsplit("_", 1)[1]] = next((q for q in files if "_2_2056" in q and grid.cell > 3), files[0])
    return list(out.values())


def _tiff(raw: bytes) -> np.ndarray | None:
    """The sheet in what a service sent; Flanders wraps it in a letter of several parts. None if it answered in words, as they do outside their country."""
    import rasterio
    at = min((i for i in (raw.find(b"II*\0"), raw.find(b"MM\0*")) if i >= 0), default=-1)
    if at < 0 or b"<html" in raw[:at].lower():
        return None
    with rasterio.MemoryFile(raw[at:]) as f, f.open() as src:
        a = src.read(1).astype(np.float32)
        return np.where((a > -500) & (a < 9000) & (a != (src.nodata if src.nodata is not None else -9999)), a, -9999).astype(np.float32)


def _served(key: str, frame: Frame, grid: Grid, what: str) -> np.ndarray | None:
    """One sheet of a ring from a country that cuts it out of the whole."""
    from rasterio.enums import Resampling
    from rasterio.transform import from_origin
    from rasterio.warp import reproject
    crs, finest, sheets, address = SERVED[key]
    E, N = _ends(frame, grid, crs)
    cell = finest * max(1, int(grid.cell / 2 / finest))
    w, s = (float(np.floor(q.min() / 10 - 1) * 10) for q in (E, N))
    across, down = (int(np.ceil((q.max() + 10 - a) / 10) * 10 / cell) for q, a in ((E, w), (N, s)))
    most = PIECE.get(key, 10**6)
    some = [(i, j, min(most, across - i), min(most, down - j)) for i in range(0, across, most) for j in range(0, down, most)]

    def piece(q):
        i, j, wide, high = q
        a, b = w + i * cell, s + j * cell
        raw = net.get(address.format(w=a, s=b, e=a + wide * cell, n=b + high * cell, across=wide, down=high, share=finest / cell, **sheets[what]), missing_ok=True, timeout=90)
        return _tiff(raw or b"")
    with ThreadPoolExecutor(8) as pool:
        got = list(pool.map(piece, some))
    whole = np.full((down, across), -9999, np.float32)
    for (i, j, wide, high), a in zip(some, got):
        if a is not None:
            a = a[:high, :wide]
            whole[down - j - high:down - j - high + a.shape[0], i:i + a.shape[1]] = a
    if not (whole > -500).any():
        return None
    a = np.full((grid.n, grid.n), -9999, np.float32)
    reproject(whole, a, src_transform=from_origin(w, s + down * cell, cell, cell), src_crs=crs, src_nodata=-9999, dst_transform=from_origin(grid.cx - grid.half, -(grid.cz - grid.half), grid.cell, grid.cell), dst_crs=frame.crs, dst_nodata=-9999, resampling=Resampling.average if cell < grid.cell else Resampling.bilinear)
    return np.where((a > -500) & (a < 9000), a, np.nan).astype(np.float32)


def kinds(h: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """What share of each cell is roof and what share is leaves, from how high things stand over the ground (cells of about a metre)."""
    tall = h > TALL
    # a spot in a plane is as high as the mean of those round it, however steep the roof
    off = np.where(tall, np.minimum(np.abs(h - ndimage.uniform_filter(h, 3)), 1.5), 1.5)
    off = ndimage.minimum_filter(ndimage.uniform_filter(off, 3), 3)  # the smoothest patch that reaches a cell speaks for it, or a house would be leaves along its eaves
    roof = tall & (off < .13)
    roof &= ndimage.binary_dilation(ndimage.binary_opening(roof, np.ones((5, 5))), np.ones((3, 3)))  # (the top of a single crown may be smooth for three metres, not for five)
    veg = np.where(tall & ~roof, np.clip((off - .08) / .25, .3, 1), 0).astype(np.float32)
    return roof.astype(np.float32), np.where((h > .4) & ~tall, .3, veg).astype(np.float32)


def rasters(ground: np.ndarray, top: np.ndarray, cell: float) -> Rasters:
    """The two sheets as a scan. NaN where nobody flew."""
    measured = np.isfinite(ground) | np.isfinite(top)  # (the Dutch leave a hole in the ground under every house)
    ground = fill(ground)
    top = np.fmax(np.where(np.isfinite(top), top, ground), ground)
    h = top - ground
    if cell < 3:  # wires, and a bird
        low = ndimage.grey_opening(h, 3)
        top = np.where((h > 4) & (low < 1), ground + low, top)
        h = top - ground
    # a lake was drawn dead level into the ground
    flat = ndimage.maximum_filter(ground, 5) - ndimage.minimum_filter(ground, 5) < .015
    water = ndimage.binary_opening(flat & measured & (h < TALL), iterations=3 if cell < 3 else 1)
    top = np.where(water, ground, top)
    h = top - ground
    if cell < 3:
        roof, veg = kinds(h)
    else:
        roof, veg = np.zeros_like(h), (h > TALL).astype(np.float32)
    return Rasters(ground.astype(np.float32), top.astype(np.float32), None, roof, veg, water.astype(np.float32), ndimage.binary_dilation(measured, iterations=2))


def afloat(scans: list[Rasters | None], grids: list[Grid], waters: list, bridges: list) -> None:
    """Nothing stands on a river. Water sends little light back, so a sheet of tops is stretched there from quay to quay, high over the ground, and passed for roofs
    in the Seine. Bridges keep their height."""
    from ..surface import rasterize
    for s, g in zip(scans, grids):
        if s is None or not waters:
            continue
        wet = ndimage.binary_erosion(rasterize([(q, 1) for q in waters], g) > 0, border_value=1)
        s.roof[wet] = s.veg[wet] = 0
        if bridges:
            wet &= rasterize([(q.buffer(22), 1) for q in bridges], g) == 0
        s.surface[wet] = s.ground[wet]


def wooded(key: str, scans: list[Rasters | None], grids: list[Grid], houses: list) -> None:
    """Where the survey is thin, what stands high and is no house on the map is a tree."""
    from ..surface import rasterize
    if key not in THIN or not houses:
        return
    for s, g in zip(scans, grids):
        if s is None:
            continue
        built = rasterize([(q.buffer(1), 1) for q in houses], g) > 0
        h = s.surface - s.ground
        s.roof[~built] = 0
        s.veg[built] = 0
        s.veg[~built & (h > TALL)] = 1


def _read(urls: list[str], frame: Frame, grid: Grid) -> np.ndarray | None:
    """One sheet of a ring, the first of `urls` on top."""
    out = np.full((grid.n, grid.n), np.nan, np.float32)
    with ThreadPoolExecutor(8) as pool:
        for i in range(0, len(urls), 16):
            for a in pool.map(lambda u: read_cog([u], frame, grid), urls[i:i + 16]):
                if a is not None:
                    out = np.where(np.isfinite(out) | (a[0] < -500) | (a[0] > 9000), out, a[0])
            if np.isfinite(out).all():
                break
    return out if np.isfinite(out).any() else None


SQUARES = {"CA": _canada, "NZ": _zealand, "GB": _scotland, "CH": _swiss}


def scan(frame: Frame, grids: list[Grid], cc: str | None) -> tuple[str, list[Rasters]] | None:
    """Whose sheets they are (a key of NAME), and the near and the middle ring as a laser saw them. None where the country has no such sheets or nobody flew here."""
    for key in {"GB": ("GB", "EN") if frame.lat < 55.85 else ("GB",)}.get(cc, (cc,) if cc in NAME else ()):
        def sheet(g, what):
            a = _served(key, frame, g, what) if key in SERVED else _read(SQUARES[key](frame, g, what), frame, g)
            return a if a is not None and np.isfinite(a).any() else None

        def sheets(g):
            with ThreadPoolExecutor(2) as two:
                ground, top = two.map(lambda what: sheet(g, what), ("ground", "top"))
            return ground, top
        near = sheets(grids[0])
        if near[0] is None or near[1] is None or np.isfinite(near[1]).mean() < LEAST:
            continue
        return key, [rasters(*got, g.cell) if got[0] is not None and got[1] is not None else None for g, got in zip(grids, [near, *map(sheets, grids[1:])])]
    return None

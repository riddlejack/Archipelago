"""Basin relief, funicular line and climb profile (T8). Enrich stage and CLI.

    python -m pipeline.terrain fetch [--region ID] [--refresh]    network: DEM tile, OSM line, Wikidata reference
    python -m pipeline.terrain build [--region ID] [--out DIR]    offline: renders from the cache only
    python -m pipeline.terrain verify [--region ID] [--out DIR]   offline: recomputes, compares, writes nothing
    (pipeline/run.sh runs `build` for every region through enrich(doc, ctx); the site's `npm run build`
    runs `verify` on site/src/atmosphere/relief/generated before astro builds a page)

Data, all open and fetched without an account or key:

* Elevation: Copernicus DEM GLO-30 Public, the 1 x 1 degree Cloud Optimized
  GeoTIFF from the AWS Open Data bucket `copernicus-dem-30m`. It is a surface
  model (buildings and trees included), heights above the EGM2008 geoid. The
  whole tile is kept under terrain_cache/source/ (gitignored, 42 MB); the
  region's crop, a small GeoTIFF, is committed as terrain_cache/<region>/dem.tif
  so a clean checkout builds offline.
* The line: OpenStreetMap through the public Overpass API, queried as the map
  stood on a stated date (an attic query), raw response kept as osm.json.
* A reference: the Wikidata item named by the OSM way's `wikidata` tag, whose
  published station elevations (P2044) check the DEM, raw entity kept as
  wikidata.json.

terrain_cache/<region>/manifest.json records every URL, hash, fetch time,
licence and required notice. `build` verifies those hashes and never touches
the network. It refuses, loudly, to render:

* a region whose bbox has no cached DEM crop, or a bbox the crop does not cover
  (no flat or invented stand-in is ever drawn);
* a DEM with no relief in the bbox;
* a line whose profile endpoints differ from the DEM sampled at the end nodes
  by more than 20 m, or whose DEM station elevations differ from the published
  ones by more than 20 m.

Outputs, written to site/src/atmosphere/relief/generated/ (or PHOTO_TERRAIN_OUT),
only when every check passes, and only when they differ from what is there.
Generated outputs are never hand-edited: every build recomputes them in memory
(under a second) and, when the recorded inputs_key says the inputs are the same,
fails on any output file whose bytes differ from what the generator produces,
naming the file (and, for the JSON, the first differing field). A missing output
is written; changed inputs rewrite the outputs:

* <region>.hillshade-<w>.webp: monochrome Horn hillshade (azimuth 315, altitude
  45, no vertical exaggeration) of the DEM resampled bicubically to square
  metre cells over the bbox, at 1600 and 800 px wide.
* <region>.json: projection, line (lon/lat and image pixels), profile, checks,
  sources and notices, and `ledger`: entries in the content schema's
  ledger_entry shape. The Hallstatt night story (T6) reads "Metres climbed",
  source `dem`, from `ledger` in hallstatt.json (entry id `climb-metres`).

The line is the funicular's track as mapped in OpenStreetMap. It is not a GPS
track of anyone's climb.
"""

import argparse
import hashlib
import json
import math
import os
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from array import array
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, features
from PIL.TiffImagePlugin import ImageFileDirectory_v2

from . import paths

CACHE_ENV = "PHOTO_TERRAIN_CACHE"
OUT_ENV = "PHOTO_TERRAIN_OUT"
REGIONS_ENV = "PHOTO_TERRAIN_REGIONS"
DEFAULT_CACHE = paths.PIPELINE_DIR / "terrain_cache"
DEFAULT_OUT = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "relief" / "generated"

PARAMS_VERSION = "t1"  # bump when rendering or profile parameters change
USER_AGENT = "photography-site-build/0.1 (terrain stage; build-time fetch of open data)"
HTTP_TIMEOUT_S = 120

AZIMUTH_DEG = 315.0
ALTITUDE_DEG = 45.0
Z_FACTOR = 1.0
IMAGE_WIDTHS = (1600, 800)
# A sharper hillshade of the ground around the line, for the room map's zoom onto it: a window
# DETAIL_FACTOR times the line's extent (4:5, like the map), rendered DETAIL_WIDTH pixels wide.
DETAIL_FACTOR = 4.4
DETAIL_ASPECT = 0.8
DETAIL_WIDTH = 900
WEBP_QUALITY = 82
CROP_MARGIN_PX = 3
PROFILE_STEP_M = 5.0
TOLERANCE_M = 20.0
MIN_RELIEF_M = 1.0
LEDGER_ROUNDING_M = 5

COP30 = {
    "dataset": "Copernicus DEM GLO-30 Public (COP-DEM_GLO-30-DGED), AWS Open Data Cloud Optimized GeoTIFF",
    "url_template": "https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif",
    "licence": "Copernicus DEM licence: GLO-30 is available worldwide free of charge to the general public",
    "licence_url": "https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM",
    "notice": "© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved",
    "derived_notice": "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved",
    "surface": "surface model (DSM): buildings and vegetation included",
    "vertical_datum": "EGM2008 geoid",
}
OSM = {
    "endpoint": "https://overpass-api.de/api/interpreter",
    "licence": "Open Database License 1.0 (ODbL)",
    "licence_url": "https://www.openstreetmap.org/copyright",
    "notice": "© OpenStreetMap contributors",
}
WIKIDATA = {
    "url_template": "https://www.wikidata.org/wiki/Special:EntityData/{qid}.json",
    "licence": "CC0 1.0 (Wikidata structured data)",
    "licence_url": "https://www.wikidata.org/wiki/Wikidata:Licensing",
}
METRE = "http://www.wikidata.org/entity/Q11573"
STATION_KEYS = ("railway", "aerialway", "public_transport")  # any of these = "station" marks a stop


class TerrainError(Exception):
    pass


@dataclass(frozen=True)
class LineSpec:
    osm_way: int  # the way whose profile is computed
    osm_date: str  # the map as it stood at this instant (Overpass attic query)
    kind: str  # expected railway=<kind>
    name: str
    extra_ways: tuple = ()  # drawn, not profiled (e.g. a passing loop)


@dataclass(frozen=True)
class Region:
    id: str
    name: str
    bbox: tuple  # (south, west, north, east), degrees WGS84
    trips: tuple = ()
    line: LineSpec | None = None
    note: str = ""


# The Hallstatt basin: the southern lake, the village, the Salzberg high valley
# and the walls around them. The line is the Salzbergbahn as mapped on
# 2025-04-27, the day of the April visit (way 3012119 was last edited
# 2024-10-30; 81178718 is its passing loop).
REGIONS = {
    "hallstatt": Region(
        id="hallstatt",
        name="Hallstatt basin",
        bbox=(47.531, 13.595, 47.589, 13.725),
        trips=("hallstatt-feb", "hallstatt-apr"),
        line=LineSpec(
            osm_way=3012119,
            osm_date="2025-04-27T00:00:00Z",
            kind="funicular",
            name="Salzbergbahn",
            extra_ways=(81178718,),
        ),
    ),
    # The Torneträsk shore around Abisko: the night-one site east of the village, the fishing hole,
    # the afternoon lake and the dog yard (Abisko brief, approved 2026-09-30). No line.
    "abisko": Region(
        id="abisko",
        name="Torneträsk shore at Abisko",
        bbox=(68.30, 18.70, 68.42, 18.99),  # east edge kept inside tile N68 E018
        trips=("abisko",),
    ),
}


# --- regions -------------------------------------------------------------------------------


def _region_from_dict(d: dict) -> Region:
    try:
        bbox = tuple(float(v) for v in d["bbox"])
        line = None
        if d.get("line"):
            l = d["line"]
            line = LineSpec(
                osm_way=int(l["osm_way"]),
                osm_date=str(l["osm_date"]),
                kind=str(l["kind"]),
                name=str(l["name"]),
                extra_ways=tuple(int(w) for w in l.get("extra_ways", ())),
            )
        r = Region(id=str(d["id"]), name=str(d.get("name", d["id"])), bbox=bbox,
                   trips=tuple(d.get("trips", ())), line=line)
    except (KeyError, TypeError, ValueError) as e:
        raise TerrainError(f"bad region entry {d!r}: {e}") from None
    check_bbox(r.bbox)
    return r


def load_regions(path=None) -> dict:
    """Built-in regions, or the regions in a JSON file ({"regions": [...]}) when one is given."""
    if not path:
        return dict(REGIONS)
    p = Path(path)
    try:
        doc = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        raise TerrainError(f"cannot read regions file {p}: {e}") from None
    regions = {}
    for d in doc.get("regions", []):
        r = _region_from_dict(d)
        if r.id in regions:
            raise TerrainError(f"region {r.id} declared twice in {p}")
        regions[r.id] = r
    if not regions:
        raise TerrainError(f"regions file {p} declares no region")
    return regions


def check_bbox(bbox):
    if len(bbox) != 4:
        raise TerrainError(f"bbox must be south, west, north, east; got {bbox!r}")
    s, w, n, e = bbox
    if not (-90 <= s < n <= 90 and -180 <= w < e <= 180):
        raise TerrainError(f"bbox {bbox!r} is not south < north and west < east")


# --- geometry ------------------------------------------------------------------------------


def metres_per_degree(lat_deg: float):
    """(metres per degree of longitude, of latitude) on the WGS84 ellipsoid at this latitude."""
    a = 6378137.0
    f = 1 / 298.257223563
    e2 = f * (2 - f)
    phi = math.radians(lat_deg)
    s2 = math.sin(phi) ** 2
    meridional = a * (1 - e2) / (1 - e2 * s2) ** 1.5
    normal = a / math.sqrt(1 - e2 * s2)
    return normal * math.cos(phi) * math.pi / 180, meridional * math.pi / 180


@dataclass
class Projection:
    """Local equirectangular projection of a bbox onto square-metre pixels (north up)."""

    west: float
    north: float
    mx: float  # metres per degree of longitude at the bbox centre
    my: float  # metres per degree of latitude at the bbox centre
    cell_m: float  # metres per image pixel
    width: int
    height: int

    @classmethod
    def for_bbox(cls, bbox, width):
        s, w, n, e = bbox
        mx, my = metres_per_degree((s + n) / 2)
        width_m = (e - w) * mx
        cell = width_m / width
        height = max(1, round((n - s) * my / cell))
        return cls(west=w, north=n, mx=mx, my=my, cell_m=cell, width=width, height=height)

    @property
    def south(self):
        return self.north - self.height * self.cell_m / self.my

    @property
    def east(self):
        return self.west + self.width * self.cell_m / self.mx

    def to_px(self, lon, lat):
        return ((lon - self.west) * self.mx / self.cell_m, (self.north - lat) * self.my / self.cell_m)

    def to_m(self, lon, lat):
        return ((lon - self.west) * self.mx, (self.north - lat) * self.my)


# --- DEM grid ------------------------------------------------------------------------------


@dataclass
class Grid:
    """A north-up lat/lon raster whose pixel (col, row) centre is (lon0 + col*dlon, lat0 - row*dlat)."""

    values: array  # float32, row-major
    width: int
    height: int
    lon0: float
    lat0: float
    dlon: float
    dlat: float

    def at(self, col, row):
        return self.values[row * self.width + col]

    def covers(self):
        """(south, west, north, east) spanned by pixel centres: where bilinear sampling is defined."""
        return (self.lat0 - (self.height - 1) * self.dlat, self.lon0,
                self.lat0, self.lon0 + (self.width - 1) * self.dlon)

    def sample_bilinear(self, lon, lat):
        c = (lon - self.lon0) / self.dlon
        r = (self.lat0 - lat) / self.dlat
        if not (0 <= c <= self.width - 1 and 0 <= r <= self.height - 1):
            raise TerrainError(f"point {lat:.6f}, {lon:.6f} is outside the cached DEM")
        c0 = min(int(math.floor(c)), self.width - 2)
        r0 = min(int(math.floor(r)), self.height - 2)
        fc, fr = c - c0, r - r0
        z00, z10 = self.at(c0, r0), self.at(c0 + 1, r0)
        z01, z11 = self.at(c0, r0 + 1), self.at(c0 + 1, r0 + 1)
        return (z00 * (1 - fc) * (1 - fr) + z10 * fc * (1 - fr) + z01 * (1 - fc) * fr + z11 * fc * fr)

    def sample_nearest(self, lon, lat):
        c = round((lon - self.lon0) / self.dlon)
        r = round((self.lat0 - lat) / self.dlat)
        if not (0 <= c < self.width and 0 <= r < self.height):
            raise TerrainError(f"point {lat:.6f}, {lon:.6f} is outside the cached DEM")
        return self.at(c, r)

    def image(self):
        return Image.frombytes("F", (self.width, self.height), self.values.tobytes())


def _geotiff_grid(im):
    """Read pixel-centre georeferencing from GeoTIFF tags (tiepoint and pixel scale)."""
    tags = im.tag_v2
    try:
        scale = tags[33550]
        tie = tags[33922]
        keys = tags[34735]
    except KeyError:
        raise TerrainError("DEM file has no GeoTIFF georeferencing tags") from None
    geokeys = {keys[i]: keys[i + 3] for i in range(4, len(keys), 4)}
    if geokeys.get(2048) != 4326:
        raise TerrainError(f"DEM is not in EPSG:4326 (GeographicTypeGeoKey {geokeys.get(2048)})")
    i, j, _, x, y, _ = tie[:6]
    dlon, dlat = float(scale[0]), float(scale[1])
    point = geokeys.get(1025) == 2  # RasterPixelIsPoint: the tiepoint is a pixel centre
    lon0 = x - i * dlon + (0 if point else dlon / 2)
    lat0 = y + j * dlat - (0 if point else dlat / 2)
    return lon0, lat0, dlon, dlat


def read_dem(path: Path) -> Grid:
    try:
        with Image.open(path) as im:
            if im.mode != "F":
                raise TerrainError(f"{path}: expected a float32 DEM, got mode {im.mode}")
            lon0, lat0, dlon, dlat = _geotiff_grid(im)
            im.load()
            values = array("f")
            values.frombytes(im.tobytes())
            w, h = im.size
    except OSError as e:
        raise TerrainError(f"cannot read DEM {path}: {e}") from None
    return Grid(values=values, width=w, height=h, lon0=lon0, lat0=lat0, dlon=dlon, dlat=dlat)


def crop_grid(grid: Grid, bbox, margin=CROP_MARGIN_PX) -> tuple:
    s, w, n, e = bbox
    c0 = math.floor((w - grid.lon0) / grid.dlon) - margin
    c1 = math.ceil((e - grid.lon0) / grid.dlon) + margin
    r0 = math.floor((grid.lat0 - n) / grid.dlat) - margin
    r1 = math.ceil((grid.lat0 - s) / grid.dlat) + margin
    if c0 < 0 or r0 < 0 or c1 >= grid.width or r1 >= grid.height:
        raise TerrainError(
            f"bbox {bbox} (with a {margin}-pixel margin) crosses the edge of the source tile; "
            "regions spanning several Copernicus tiles are not supported"
        )
    width, height = c1 - c0 + 1, r1 - r0 + 1
    vals = array("f")
    for r in range(r0, r1 + 1):
        start = r * grid.width + c0
        vals.extend(grid.values[start:start + width])
    sub = Grid(values=vals, width=width, height=height,
               lon0=grid.lon0 + c0 * grid.dlon, lat0=grid.lat0 - r0 * grid.dlat,
               dlon=grid.dlon, dlat=grid.dlat)
    return sub, {"col0": c0, "row0": r0, "width": width, "height": height}


def write_dem(grid: Grid, path: Path):
    """Float32 GeoTIFF, deflate, pixel-is-point georeferencing that GDAL reads. Deterministic bytes."""
    ifd = ImageFileDirectory_v2()
    ifd[33550] = (grid.dlon, grid.dlat, 0.0)
    ifd.tagtype[33550] = 12
    ifd[33922] = (0.0, 0.0, 0.0, grid.lon0, grid.lat0, 0.0)
    ifd.tagtype[33922] = 12
    # GeoKeyDirectory: model geographic, raster pixel-is-point, EPSG:4326, degrees.
    ifd[34735] = (1, 1, 0, 4, 1024, 0, 1, 2, 1025, 0, 1, 2, 2048, 0, 1, 4326, 2054, 0, 1, 9102)
    ifd.tagtype[34735] = 3
    _atomic_save(path, lambda p: grid.image().save(p, format="TIFF", compression="tiff_adobe_deflate", tiffinfo=ifd))


# --- hillshade -----------------------------------------------------------------------------


def hillshade(values, width, height, dx, dy, azimuth=AZIMUTH_DEG, altitude=ALTITUDE_DEG, z_factor=Z_FACTOR):
    """Horn's method. Returns float32 shade in [0, 1] (0 = facing away from the light).

    values: row-major heights, north at row 0, west at column 0; dx, dy: cell size in
    metres east-west and north-south. Edges repeat the border cell.
    """
    az = math.radians(azimuth)
    alt = math.radians(altitude)
    lx = math.sin(az) * math.cos(alt)
    ly = math.cos(az) * math.cos(alt)
    lz = math.sin(alt)
    kx = z_factor / (8 * dx)
    ky = z_factor / (8 * dy)
    out = array("f", bytes(4 * width * height))
    last = width - 1
    sqrt = math.sqrt
    for r in range(height):
        up = values[max(r - 1, 0) * width:max(r - 1, 0) * width + width]
        mid = values[r * width:r * width + width]
        dn = values[min(r + 1, height - 1) * width:min(r + 1, height - 1) * width + width]
        base = r * width
        for c in range(width):
            cw = c - 1 if c > 0 else 0
            ce = c + 1 if c < last else last
            a, b, cc = up[cw], up[c], up[ce]
            d, f = mid[cw], mid[ce]
            g, h, i = dn[cw], dn[c], dn[ce]
            p = ((cc + 2 * f + i) - (a + 2 * d + g)) * kx  # dz/dx, east positive
            q = ((a + 2 * b + cc) - (g + 2 * h + i)) * ky  # dz/dy, north positive
            v = (lz - p * lx - q * ly) / sqrt(1 + p * p + q * q)
            out[base + c] = v if v > 0 else 0.0
    return out


def resample_to_projection(grid: Grid, proj: Projection, pad=1) -> array:
    """Bicubic resample of the lat/lon grid onto proj's metre cells, padded by `pad` cells per side."""
    # Pillow's continuous coordinates put pixel k's centre at k + 0.5.
    def u(lon):
        return (lon - grid.lon0) / grid.dlon + 0.5

    def v(lat):
        return (grid.lat0 - lat) / grid.dlat + 0.5

    dlon_px = proj.cell_m / proj.mx
    dlat_px = proj.cell_m / proj.my
    west, east = proj.west - pad * dlon_px, proj.east + pad * dlon_px
    north, south = proj.north + pad * dlat_px, proj.south - pad * dlat_px
    box = (u(west), v(north), u(east), v(south))
    if box[0] < 1.5 or box[1] < 1.5 or box[2] > grid.width - 1.5 or box[3] > grid.height - 1.5:
        raise TerrainError("cached DEM crop is too small for bicubic resampling of the bbox")
    size = (proj.width + 2 * pad, proj.height + 2 * pad)
    out = grid.image().resize(size, Image.Resampling.BICUBIC, box=box)
    vals = array("f")
    vals.frombytes(out.tobytes())
    return vals


def render_hillshade(grid: Grid, proj: Projection):
    pad = 1
    w, h = proj.width + 2 * pad, proj.height + 2 * pad
    z = resample_to_projection(grid, proj, pad=pad)
    shade = hillshade(z, w, h, proj.cell_m, proj.cell_m)
    img = Image.frombytes("F", (w, h), shade.tobytes()).crop((pad, pad, pad + proj.width, pad + proj.height))
    return img.point(lambda s: s * 255 + 0.5).convert("L")


# --- line and profile ----------------------------------------------------------------------


def _parse_osm(raw: dict, spec: LineSpec):
    ways = {e["id"]: e for e in raw.get("elements", []) if e.get("type") == "way"}
    nodes = {e["id"]: e for e in raw.get("elements", []) if e.get("type") == "node"}
    w = ways.get(spec.osm_way)
    if w is None:
        raise TerrainError(f"OSM way {spec.osm_way} is not in the cached Overpass response")
    tags = w.get("tags", {})
    if tags.get("railway") != spec.kind:
        raise TerrainError(f"OSM way {spec.osm_way} is railway={tags.get('railway')!r}, expected {spec.kind!r}")
    geom = w.get("geometry") or []
    if len(geom) < 2 or len(geom) != len(w.get("nodes", [])):
        raise TerrainError(f"OSM way {spec.osm_way} has no usable geometry")
    extra = []
    for wid in spec.extra_ways:
        x = ways.get(wid)
        if x is None or len(x.get("geometry") or []) < 2:
            raise TerrainError(f"OSM way {wid} (declared extra) is not in the cached Overpass response")
        extra.append(x)
    return w, extra, nodes


def resample_line(lonlat, proj: Projection, step_m=PROFILE_STEP_M):
    """Points every step_m of horizontal distance along the polyline, ending exactly on its last vertex."""
    xy = [proj.to_m(lon, lat) for lon, lat in lonlat]
    out = [(0.0, lonlat[0][0], lonlat[0][1])]
    travelled = 0.0
    next_at = step_m
    for (lon_a, lat_a), (lon_b, lat_b), (xa, ya), (xb, yb) in zip(lonlat, lonlat[1:], xy, xy[1:]):
        seg = math.hypot(xb - xa, yb - ya)
        while seg > 0 and next_at < travelled + seg - 1e-9:
            t = (next_at - travelled) / seg
            out.append((next_at, lon_a + t * (lon_b - lon_a), lat_a + t * (lat_b - lat_a)))
            next_at += step_m
        travelled += seg
    if travelled - out[-1][0] > 1e-6:
        out.append((travelled, lonlat[-1][0], lonlat[-1][1]))
    return out, travelled


def build_profile(grid: Grid, lonlat, proj: Projection):
    samples, horizontal = resample_line(lonlat, proj)
    points = [(d, grid.sample_bilinear(lon, lat)) for d, lon, lat in samples]
    gain = sum(max(0.0, b[1] - a[1]) for a, b in zip(points, points[1:]))
    rise = points[-1][1] - points[0][1]
    return {
        "step_m": PROFILE_STEP_M,
        "sampling": "bilinear, DEM pixel centres",
        "points": [[round(d, 1), round(z, 1)] for d, z in points],
        "horizontal_m": round(horizontal, 1),
        "rise_m": round(rise, 1),
        "slope_length_m": round(math.hypot(horizontal, rise), 1),
        "cumulative_gain_m": round(gain, 1),
        "mean_grade_pct": round(100 * rise / horizontal, 1) if horizontal else None,
    }


def reference_elevations(wd: dict, qid: str):
    ent = (wd.get("entities") or {}).get(qid)
    if not ent:
        raise TerrainError(f"Wikidata {qid} is not in the cached entity file")
    vals = []
    for c in ent.get("claims", {}).get("P2044", []):
        dv = c.get("mainsnak", {}).get("datavalue", {}).get("value") or {}
        if dv.get("unit") == METRE:
            vals.append(float(dv["amount"]))
    coords = []
    for c in ent.get("claims", {}).get("P625", []):
        dv = c.get("mainsnak", {}).get("datavalue", {}).get("value") or {}
        if "latitude" in dv:
            coords.append((dv["longitude"], dv["latitude"]))
    return sorted(vals), coords, ent.get("lastrevid")


# --- cache ---------------------------------------------------------------------------------


def sha256_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _atomic_write_bytes(path: Path, data: bytes):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        os.chmod(tmp, 0o644)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def _atomic_save(path: Path, save):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=path.suffix)
    os.close(fd)
    try:
        save(tmp)
        os.chmod(tmp, 0o644)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def _json_bytes(doc) -> bytes:
    return (json.dumps(doc, indent=2, ensure_ascii=False) + "\n").encode("utf-8")


def load_cached(region: Region, cache_dir: Path):
    """The region's cached inputs, hash-checked. Raises TerrainError when the bbox has no cached DEM."""
    rdir = cache_dir / region.id
    manifest_path = rdir / "manifest.json"
    dem_path = rdir / "dem.tif"
    how = f"run: python -m pipeline.terrain fetch --region {region.id}"
    if not manifest_path.is_file() or not dem_path.is_file():
        raise TerrainError(
            f"no cached DEM tiles for region {region.id!r}, bbox {region.bbox} "
            f"(looked for {dem_path} and {manifest_path}); refusing to render a flat placeholder; {how}"
        )
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise TerrainError(f"{manifest_path}: {e}") from None
    files = {"dem": dem_path}
    if region.line:
        files["osm"] = rdir / "osm.json"
        files["wikidata"] = rdir / "wikidata.json"
    for key, p in files.items():
        rec = manifest.get(key)
        if not rec or not p.is_file():
            raise TerrainError(f"cache for region {region.id!r} lacks {p.name}; {how}")
        got = sha256_file(p)
        if got != rec.get("sha256"):
            raise TerrainError(f"{p} does not match its manifest hash ({got[:12]} vs {str(rec.get('sha256'))[:12]}); {how} --refresh")
    grid = read_dem(dem_path)
    s, w, n, e = region.bbox
    cs, cw, cn, ce = grid.covers()
    if not (cs <= s and cw <= w and cn >= n and ce >= e):
        raise TerrainError(
            f"cached DEM for region {region.id!r} covers S{cs:.5f} W{cw:.5f} N{cn:.5f} E{ce:.5f}, "
            f"which does not contain the bbox {region.bbox}; refusing to render a partial or flat relief; {how} --refresh"
        )
    osm = wd = None
    if region.line:
        if manifest["osm"].get("query") != overpass_query(region.line):
            raise TerrainError(f"cached OSM response for region {region.id!r} answers a different query "
                               f"than the region now declares; {how} --refresh")
        osm = json.loads(files["osm"].read_text(encoding="utf-8"))
        wd = json.loads(files["wikidata"].read_text(encoding="utf-8"))
    return manifest, grid, osm, wd


# --- network (fetch only) ------------------------------------------------------------------


def _http(url, data=None, attempts=3):
    last = None
    for i in range(attempts):
        req = urllib.request.Request(url, data=data, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT_S) as r:
                return r.read(), dict(r.headers)
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code} from {url}"
            if e.code not in (429, 502, 503, 504):
                break
        except (urllib.error.URLError, TimeoutError) as e:
            last = f"{url}: {e}"
        if i + 1 < attempts:
            time.sleep(10 * (i + 1))
    raise TerrainError(f"download failed: {last}")


def cop30_tile_name(lat, lon):
    la, lo = math.floor(lat), math.floor(lon)
    return f"Copernicus_DSM_COG_10_{'N' if la >= 0 else 'S'}{abs(la):02d}_00_{'E' if lo >= 0 else 'W'}{abs(lo):03d}_00_DEM"


def fetch_dem_tile(region: Region, cache_dir: Path, refresh: bool, log):
    s, w, n, e = region.bbox
    name = cop30_tile_name(s, w)
    if cop30_tile_name(n, e) != name:
        raise TerrainError(f"bbox {region.bbox} spans several Copernicus tiles; not supported")
    url = COP30["url_template"].format(name=name)
    path = cache_dir / "source" / f"{name}.tif"
    meta_path = cache_dir / "source" / f"{name}.json"
    if path.is_file() and meta_path.is_file() and not refresh:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        if sha256_file(path) == meta.get("sha256"):
            log(f"terrain fetch: {name}.tif already cached ({meta['bytes']} bytes, fetched {meta['fetched_at']})")
            return path, meta
    log(f"terrain fetch: downloading {url}")
    body, headers = _http(url)
    etag = (headers.get("ETag") or headers.get("Etag") or "").strip('"')
    md5 = hashlib.md5(body).hexdigest()
    if etag and "-" not in etag and etag != md5:
        raise TerrainError(f"{url}: downloaded bytes have MD5 {md5}, server ETag {etag}")
    if headers.get("Content-Length") and int(headers["Content-Length"]) != len(body):
        raise TerrainError(f"{url}: short download ({len(body)} of {headers['Content-Length']} bytes)")
    _atomic_write_bytes(path, body)
    meta = {
        "tile": name,
        "url": url,
        "bytes": len(body),
        "md5": md5,
        "etag": etag,
        "last_modified": headers.get("Last-Modified"),
        "sha256": sha256_bytes(body),
        "fetched_at": _now(),
    }
    _atomic_write_bytes(meta_path, _json_bytes(meta))
    return path, meta


def overpass_query(spec: LineSpec) -> str:
    ids = ",".join(str(i) for i in (spec.osm_way, *spec.extra_ways))
    return (
        f'[out:json][timeout:60][date:"{spec.osm_date}"];'
        f"way(id:{ids})->.w;.w out meta geom;"
        "node(w.w);out meta;"
    )


def fetch_region(region: Region, cache_dir: Path, refresh=False, log=print):
    rdir = cache_dir / region.id
    manifest_path = rdir / "manifest.json"
    if manifest_path.is_file() and not refresh:
        try:
            load_cached(region, cache_dir)
            log(f"terrain fetch: region {region.id} is cached and intact; nothing downloaded (--refresh to re-fetch)")
            return json.loads(manifest_path.read_text(encoding="utf-8"))
        except TerrainError as e:
            log(f"terrain fetch: cache for {region.id} unusable ({e}); fetching")

    src_path, src_meta = fetch_dem_tile(region, cache_dir, refresh, log)
    tile = read_dem(src_path)
    crop, window = crop_grid(tile, region.bbox)
    dem_path = rdir / "dem.tif"
    write_dem(crop, dem_path)
    zs = crop.values
    manifest = {
        "region": region.id,
        "bbox": list(region.bbox),
        "dem": {
            "file": "dem.tif",
            "sha256": sha256_file(dem_path),
            "grid": {"lon0": crop.lon0, "lat0": crop.lat0, "dlon": crop.dlon, "dlat": crop.dlat,
                     "width": crop.width, "height": crop.height, "pixel_is": "point"},
            "window_in_source": window,
            "min_m": round(min(zs), 2),
            "max_m": round(max(zs), 2),
            "source": {**{k: COP30[k] for k in ("dataset", "licence", "licence_url", "notice", "derived_notice",
                                                  "surface", "vertical_datum")}, **src_meta},
        },
    }
    if region.line:
        q = overpass_query(region.line)
        log(f"terrain fetch: Overpass, OSM as of {region.line.osm_date}")
        body, _ = _http(OSM["endpoint"], data=urllib.parse.urlencode({"data": q}).encode())
        try:
            raw = json.loads(body)
        except json.JSONDecodeError:
            raise TerrainError(f"Overpass returned non-JSON: {body[:200]!r}") from None
        way, _, _ = _parse_osm(raw, region.line)
        _atomic_write_bytes(rdir / "osm.json", body)
        manifest["osm"] = {
            "file": "osm.json",
            "sha256": sha256_bytes(body),
            "endpoint": OSM["endpoint"],
            "query": q,
            "as_of": region.line.osm_date,
            "timestamp_osm_base": raw.get("osm3s", {}).get("timestamp_osm_base"),
            "fetched_at": _now(),
            "way": {"id": way["id"], "version": way.get("version"), "timestamp": way.get("timestamp")},
            "licence": OSM["licence"],
            "licence_url": OSM["licence_url"],
            "notice": OSM["notice"],
        }
        qid = way.get("tags", {}).get("wikidata")
        if not qid:
            raise TerrainError(f"OSM way {way['id']} has no wikidata tag; no published reference to check the DEM against")
        url = WIKIDATA["url_template"].format(qid=qid)
        log(f"terrain fetch: {url}")
        wbody, _ = _http(url)
        wd = json.loads(wbody)
        _atomic_write_bytes(rdir / "wikidata.json", wbody)
        manifest["wikidata"] = {
            "file": "wikidata.json",
            "sha256": sha256_bytes(wbody),
            "qid": qid,
            "url": url,
            "lastrevid": (wd.get("entities", {}).get(qid) or {}).get("lastrevid"),
            "fetched_at": _now(),
            "licence": WIKIDATA["licence"],
            "licence_url": WIKIDATA["licence_url"],
        }
    _atomic_write_bytes(manifest_path, _json_bytes(manifest))
    load_cached(region, cache_dir)  # re-read what was written, with every check
    log(f"terrain fetch: region {region.id} cached in {rdir}")
    return manifest


def _now():
    return datetime.now(timezone.utc).replace(microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")


# --- build (offline) -----------------------------------------------------------------------


def _ledger_schema():
    schema = json.loads(paths.DEFAULT_SCHEMA.read_text(encoding="utf-8"))
    return {"$schema": schema.get("$schema"), "$defs": schema["$defs"], "$ref": "#/$defs/ledger_entry"}


def _validate_ledger(entries):
    from jsonschema import Draft202012Validator

    v = Draft202012Validator(_ledger_schema())
    errs = []
    for e in entries:
        errs += [f"ledger entry {e.get('id')}: {x.message}" for x in v.iter_errors(e)]
    if errs:
        raise TerrainError("; ".join(errs))


def inputs_key(manifest) -> str:
    parts = {
        "code": sha256_file(Path(__file__)),
        "params": [PARAMS_VERSION, AZIMUTH_DEG, ALTITUDE_DEG, Z_FACTOR, IMAGE_WIDTHS, WEBP_QUALITY,
                   DETAIL_FACTOR, DETAIL_ASPECT, DETAIL_WIDTH,
                   PROFILE_STEP_M, TOLERANCE_M, LEDGER_ROUNDING_M, Image.__version__],
        # A different WebP encoder may encode the same pixels to other bytes: that is new
        # outputs from new inputs, not a hand edit.
        "encoder": f"libwebp {features.version('webp')}",
        "dem": manifest["dem"]["sha256"],
        "osm": (manifest.get("osm") or {}).get("sha256"),
        "wikidata": (manifest.get("wikidata") or {}).get("sha256"),
    }
    return sha256_bytes(json.dumps(parts, sort_keys=True).encode())


def compute_region(region: Region, cache_dir: Path):
    """Everything build_region writes, computed in memory. Raises TerrainError on any failed check."""
    manifest, grid, osm, wd = load_cached(region, cache_dir)
    proj = Projection.for_bbox(region.bbox, IMAGE_WIDTHS[0])
    # Relief inside the bbox, over every DEM pixel centre in it.
    s, w, n, e = region.bbox
    inside = []
    for r in range(grid.height):
        lat = grid.lat0 - r * grid.dlat
        if s <= lat <= n:
            row = grid.values[r * grid.width:(r + 1) * grid.width]
            for c in range(grid.width):
                if w <= grid.lon0 + c * grid.dlon <= e:
                    inside.append(row[c])
    if not inside:
        raise TerrainError(f"region {region.id!r}: no DEM pixel centre inside bbox {region.bbox}")
    zmin, zmax = min(inside), max(inside)
    if not all(math.isfinite(z) for z in inside) or zmin < -500 or zmax > 9000:
        raise TerrainError(f"region {region.id!r}: DEM holds voids or impossible heights ({zmin} to {zmax} m)")
    if zmax - zmin < MIN_RELIEF_M:
        raise TerrainError(
            f"region {region.id!r}: the cached DEM is flat over the bbox ({zmin:.2f} to {zmax:.2f} m); "
            "refusing to render a flat relief"
        )

    shade = render_hillshade(grid, proj)
    images = []
    for width in IMAGE_WIDTHS:
        im = shade if width == proj.width else shade.resize(
            (width, max(1, round(proj.height * width / proj.width))), Image.Resampling.LANCZOS)
        images.append((f"{region.id}.hillshade-{width}.webp", im))

    doc = {
        "region": region.id,
        "name": region.name,
        "trips": list(region.trips),
        "generator": f"pipeline/terrain.py {PARAMS_VERSION}",
        "inputs_key": inputs_key(manifest),
        "bbox": {"south": region.bbox[0], "west": region.bbox[1], "north": region.bbox[2], "east": region.bbox[3]},
        "projection": {
            "kind": "local equirectangular, north up, square pixels",
            "west": proj.west, "north": proj.north,
            "south": round(proj.south, 7), "east": round(proj.east, 7),
            "m_per_deg_lon": round(proj.mx, 3), "m_per_deg_lat": round(proj.my, 3),
            "cell_m": round(proj.cell_m, 4), "width_px": proj.width, "height_px": proj.height,
            "width_m": round(proj.width * proj.cell_m, 1), "height_m": round(proj.height * proj.cell_m, 1),
        },
        "dem": {
            "min_m": round(zmin, 1), "max_m": round(zmax, 1),
            "surface": COP30["surface"], "vertical_datum": COP30["vertical_datum"],
            "resolution": "1 arcsecond",
        },
        "hillshade": {
            "algorithm": "Horn", "azimuth_deg": AZIMUTH_DEG, "altitude_deg": ALTITUDE_DEG, "z_factor": Z_FACTOR,
            "resample": "bicubic to square metre cells", "monochrome": True,
            "images": [],  # filled below
        },
        "line": None,
        "profile": None,
        "checks": {},
        "ledger": [],
        "sources": [],
        "attribution": [f"Relief and elevations {COP30['derived_notice']}"],
    }
    src = manifest["dem"]["source"]
    doc["sources"].append({
        "name": "Copernicus DEM GLO-30", "use": "hillshade and elevation profile",
        "url": src["url"], "sha256": src["sha256"], "fetched_at": src["fetched_at"],
        "licence": COP30["licence"], "licence_url": COP30["licence_url"], "notice": COP30["derived_notice"],
    })

    if region.line:
        spec = region.line
        way, extra, nodes = _parse_osm(osm, spec)
        lonlat = [(g["lon"], g["lat"]) for g in way["geometry"]]
        node_ids = list(way["nodes"])
        for lon, lat in lonlat:
            if not (s <= lat <= n and w <= lon <= e):
                raise TerrainError(f"OSM way {spec.osm_way} leaves the bbox at {lat}, {lon}")
        z_first, z_last = grid.sample_bilinear(*lonlat[0]), grid.sample_bilinear(*lonlat[-1])
        if z_last < z_first:  # profile runs uphill
            lonlat.reverse()
            node_ids.reverse()
        profile = build_profile(grid, lonlat, proj)
        if profile["rise_m"] <= 0:
            raise TerrainError(f"OSM way {spec.osm_way}: no rise along the line ({profile['rise_m']} m)")

        stations = []
        endpoint_checks = []
        for role, idx, pidx in (("valley", 0, 0), ("top", -1, -1)):
            lon, lat = lonlat[idx]
            nid = node_ids[idx]
            node = nodes.get(nid, {})
            z_near = grid.sample_nearest(lon, lat)
            z_prof = profile["points"][pidx][1]
            diff = z_prof - z_near
            endpoint_checks.append({"role": role, "osm_node": nid, "profile_m": z_prof,
                                    "dem_nearest_pixel_m": round(z_near, 1), "diff_m": round(diff, 1),
                                    "tolerance_m": TOLERANCE_M, "pass": abs(diff) <= TOLERANCE_M})
            ntags = node.get("tags", {})
            if not any(ntags.get(k) == "station" for k in STATION_KEYS):
                raise TerrainError(f"OSM way {spec.osm_way}: end node {nid} is not tagged as a station on {spec.osm_date}")
            stations.append({"role": role, "osm_node": nid, "name": ntags.get("name"),
                             "tags": {k: ntags[k] for k in STATION_KEYS if k in ntags},
                             "lon": lon, "lat": lat, "ele_dem_m": round(z_prof, 1)})
        doc["checks"]["endpoints"] = endpoint_checks

        qid = way.get("tags", {}).get("wikidata")
        refs, ref_coords, lastrevid = reference_elevations(wd, qid)
        ref_checks = []
        if len(refs) == 2:
            for st, published in zip(stations, refs):
                diff = st["ele_dem_m"] - published
                ref_checks.append({"role": st["role"], "published_m": published, "dem_m": st["ele_dem_m"],
                                   "diff_m": round(diff, 1), "tolerance_m": TOLERANCE_M,
                                   "pass": abs(diff) <= TOLERANCE_M,
                                   "source": f"Wikidata {qid} P2044 (revision {lastrevid})"})
            coord_gap = []
            for st in stations:
                sx, sy = proj.to_m(st["lon"], st["lat"])
                coord_gap.append(round(min(math.hypot(cx - sx, cy - sy) for cx, cy in (proj.to_m(*c) for c in ref_coords)), 1)
                                 if ref_coords else None)
            doc["checks"]["reference"] = ref_checks
            doc["checks"]["reference_coordinate_gap_m"] = coord_gap
        else:
            raise TerrainError(
                f"Wikidata {qid} has {len(refs)} station elevation(s) in metres; need 2 to check the DEM"
            )
        failed = [c for c in endpoint_checks + ref_checks if not c["pass"]]
        if failed:
            raise TerrainError("elevation checks failed: " + "; ".join(
                f"{c['role']} differs by {c['diff_m']} m (tolerance {c['tolerance_m']} m)" for c in failed))

        doc["line"] = {
            "name": spec.name,
            "kind": spec.kind,
            "osm_way": spec.osm_way,
            "osm_version": way.get("version"),
            "osm_timestamp": way.get("timestamp"),
            "osm_as_of": spec.osm_date,
            "direction": "valley to top",
            "lonlat": [[round(lon, 7), round(lat, 7)] for lon, lat in lonlat],
            "xy": [[round(x, 2), round(y, 2)] for x, y in (proj.to_px(lon, lat) for lon, lat in lonlat)],
            "extra": [
                {"osm_way": x["id"], "osm_version": x.get("version"),
                 "lonlat": [[round(g["lon"], 7), round(g["lat"], 7)] for g in x["geometry"]],
                 "xy": [[round(px, 2), round(py, 2)] for px, py in (proj.to_px(g["lon"], g["lat"]) for g in x["geometry"])]}
                for x in extra
            ],
            "stations": stations,
            "claim": "the funicular's track as mapped in OpenStreetMap; not a GPS track of anyone's climb",
        }
        doc["profile"] = profile
        exact = stations[1]["ele_dem_m"] - stations[0]["ele_dem_m"]
        entry = {
            "id": "climb-metres",
            "label": "Metres climbed",
            "value": int(LEDGER_ROUNDING_M * round(exact / LEDGER_ROUNDING_M)),
            "unit": "m",
            "source": "dem",
            "estimated": False,
            "exact_m": round(exact, 1),
            "rounding_m": LEDGER_ROUNDING_M,
            "basis": (f"height of the {spec.name} {spec.kind} top station above its valley station, sampled from the "
                      "Copernicus GLO-30 surface model at the ends of the OpenStreetMap line"),
            "reference": f"published station elevations {refs[0]:g} and {refs[1]:g} m (Wikidata {qid}) give {refs[1] - refs[0]:g} m",
        }
        # The track itself, from the same profile: its length along the slope and its mean grade.
        track = {
            "id": "track-metres",
            "label": "Track length",
            "value": int(LEDGER_ROUNDING_M * round(profile["slope_length_m"] / LEDGER_ROUNDING_M)),
            "unit": "m",
            "source": "dem",
            "estimated": False,
            "exact_m": profile["slope_length_m"],
            "rounding_m": LEDGER_ROUNDING_M,
            "basis": (f"length along the slope of the {spec.name} {spec.kind} line as mapped in OpenStreetMap, "
                      "with heights sampled from the Copernicus GLO-30 surface model"),
        }
        grade = {
            "id": "mean-grade",
            "label": "Mean grade",
            "value": int(round(profile["mean_grade_pct"])),
            "unit": "%",
            "source": "dem",
            "estimated": False,
            "exact_pct": profile["mean_grade_pct"],
            "basis": f"rise over horizontal distance along the {spec.name} {spec.kind} line, same profile",
        }
        _validate_ledger([entry, track, grade])
        doc["ledger"] = [entry, track, grade]
        doc["attribution"].append(f"{spec.name} line {OSM['notice']}, {OSM['licence']}")
        om, wm = manifest["osm"], manifest["wikidata"]
        doc["sources"].append({
            "name": "OpenStreetMap", "use": f"{spec.name} line (way {spec.osm_way}, version {way.get('version')})",
            "url": f"https://www.openstreetmap.org/way/{spec.osm_way}", "as_of": om["as_of"],
            "sha256": om["sha256"], "fetched_at": om["fetched_at"],
            "licence": OSM["licence"], "licence_url": OSM["licence_url"], "notice": OSM["notice"],
        })
        doc["sources"].append({
            "name": "Wikidata", "use": "published station elevations, used only to check the DEM",
            "url": wm["url"], "revision": wm["lastrevid"], "sha256": wm["sha256"], "fetched_at": wm["fetched_at"],
            "licence": WIKIDATA["licence"], "licence_url": WIKIDATA["licence_url"],
        })
    if doc["line"]:
        images.append(_line_detail(region, grid, proj, doc["line"]["xy"]))
    return doc, images


def _line_detail(region: Region, grid, proj: Projection, xy):
    """(file name, image, window) of a sharper hillshade around the line: the window is in the main
    image's pixels, DETAIL_FACTOR times the line's extent at DETAIL_ASPECT, inside the image."""
    xs = [q[0] for q in xy]
    ys = [q[1] for q in xy]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    h = max(max(ys) - min(ys), (max(xs) - min(xs)) / DETAIL_ASPECT) * DETAIL_FACTOR
    w = h * DETAIL_ASPECT
    x0 = min(max(0, cx - w / 2), proj.width - w)
    y0 = min(max(0, cy - h / 2), proj.height - h)
    win = {"x": round(x0, 2), "y": round(y0, 2), "w": round(w, 2), "h": round(h, 2)}
    cell = w * proj.cell_m / DETAIL_WIDTH
    detail = Projection(
        west=proj.west + x0 * proj.cell_m / proj.mx,
        north=proj.north - y0 * proj.cell_m / proj.my,
        mx=proj.mx, my=proj.my, cell_m=cell,
        width=DETAIL_WIDTH, height=max(1, round(h * proj.cell_m / cell)),
    )
    return (f"{region.id}.detail-line.webp", render_hillshade(grid, detail), win)


def _encode_webp(im) -> bytes:
    import io

    buf = io.BytesIO()
    im.save(buf, format="WEBP", quality=WEBP_QUALITY, method=6)
    return buf.getvalue()


def _first_difference(a, b, path="$"):
    """The first JSON path where a and b differ, with both values (short), or None."""
    if type(a) is not type(b):
        return f"{path}: {json.dumps(a)[:60]} here, generator makes {json.dumps(b)[:60]}"
    if isinstance(a, dict):
        for k in sorted(set(a) | set(b)):
            if k not in a or k not in b:
                return f"{path}.{k}: {'missing here' if k not in a else 'not made by the generator'}"
            d = _first_difference(a[k], b[k], f"{path}.{k}")
            if d:
                return d
        return None
    if isinstance(a, list):
        for i, (x, y) in enumerate(zip(a, b)):
            d = _first_difference(x, y, f"{path}[{i}]")
            if d:
                return d
        return None if len(a) == len(b) else f"{path}: {len(a)} items here, generator makes {len(b)}"
    return None if a == b else f"{path}: {json.dumps(a)[:60]} here, generator makes {json.dumps(b)[:60]}"


def _render(region: Region, cache_dir: Path, out_dir: Path):
    """Every output of one region, in memory, plus what the JSON on disk says (None when absent).

    Returns (key, doc, outputs, current): outputs is [(file name, bytes)], the JSON last.
    """
    manifest, _, _, _ = load_cached(region, cache_dir)
    json_path = out_dir / f"{region.id}.json"
    key = inputs_key(manifest)

    doc, images = compute_region(region, cache_dir)
    outputs = []
    for name, im, *window in images:
        data = _encode_webp(im)
        outputs.append((name, data))
        entry = {"file": name, "width": im.width, "height": im.height, "sha256": sha256_bytes(data)}
        if window:
            # A detail: a sharper crop of the relief, placed by its window in the main image's pixels.
            doc["hillshade"].setdefault("details", []).append({"name": "line", "window": window[0], **entry})
        else:
            doc["hillshade"]["images"].append(entry)
    outputs.append((json_path.name, _json_bytes(doc)))

    current = None
    if json_path.is_file():
        try:
            current = json.loads(json_path.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError, json.JSONDecodeError) as e:
            raise TerrainError(
                f"{json_path} exists but cannot be read ({e}); generated outputs are never hand-edited. "
                f"Restore it (git checkout -- {json_path}) or delete it and re-run to regenerate")
    return key, doc, outputs, current


def _edited(region: Region, out_dir: Path, key, doc, outputs, current):
    """Raise TerrainError naming every output on disk whose bytes differ from the recomputation."""
    edited = []
    for name, data in outputs:
        p = out_dir / name
        if p.is_file() and p.read_bytes() != data:
            where = _first_difference(current, doc) if name == f"{region.id}.json" else None
            edited.append(f"{name}" + (f" ({where})" if where else f" (sha256 {sha256_file(p)[:12]}, "
                                                                 f"generator makes {sha256_bytes(data)[:12]})"))
    if edited:
        raise TerrainError(
            f"{region.id}: generated output(s) in {out_dir} differ from what the generator makes from the same "
            f"inputs (inputs {key[:12]}): {'; '.join(edited)}. Generated outputs are never hand-edited; "
            "restore them (git checkout) or delete them and re-run to regenerate")


def verify_region(region: Region, cache_dir: Path, out_dir: Path, log=print):
    """Recompute one region and require the outputs in out_dir to be exactly what the generator makes.

    Writes nothing, ever. Fails on a hand-edited, corrupt or missing output, and on outputs made from
    other inputs (a stale inputs_key: the generator or the cache changed and nobody re-ran the build).
    """
    key, doc, outputs, current = _render(region, cache_dir, out_dir)
    if not isinstance(current, dict):
        raise TerrainError(f"{region.id}: no generated {region.id}.json in {out_dir}; run pipeline/run.sh "
                           "(or python -m pipeline.terrain build) and commit its outputs")
    if current.get("inputs_key") != key:
        raise TerrainError(
            f"{region.id}: the outputs in {out_dir} were made from other inputs (recorded "
            f"{str(current.get('inputs_key'))[:12]}, the generator and cache now give {key[:12]}); run "
            "pipeline/run.sh (or python -m pipeline.terrain build) and commit its outputs")
    _edited(region, out_dir, key, doc, outputs, current)
    missing = [name for name, _ in outputs if not (out_dir / name).is_file()]
    if missing:
        raise TerrainError(f"{region.id}: generated output(s) missing from {out_dir}: {', '.join(missing)}; run "
                           "pipeline/run.sh (or python -m pipeline.terrain build) and commit its outputs")
    log(f"terrain: {region.id}: outputs verified (inputs {key[:12]}, {len(outputs)} files); nothing written")
    return doc


def build_region(region: Region, cache_dir: Path, out_dir: Path, log=print):
    """Render one region from the cache. Writes only after every check passes; returns the document.

    The outputs are recomputed on every build (every check runs every time). When the JSON on disk
    records the same inputs_key, the outputs on disk must be byte-identical to that recomputation:
    a hand-edited or corrupted output fails the build rather than being trusted or silently replaced.
    """
    key, doc, outputs, current = _render(region, cache_dir, out_dir)
    if isinstance(current, dict) and current.get("inputs_key") == key:
        _edited(region, out_dir, key, doc, outputs, current)
        missing = [name for name, _ in outputs if not (out_dir / name).is_file()]
        if not missing:
            log(f"terrain: {region.id}: outputs current (inputs {key[:12]}); nothing written")
            return doc

    for name, data in outputs:
        p = out_dir / name
        if not p.is_file() or p.read_bytes() != data:
            _atomic_write_bytes(p, data)
    msg = f"terrain: {region.id}: hillshade {', '.join(f'{i['width']}x{i['height']}' for i in doc['hillshade']['images'])}"
    if doc["profile"]:
        msg += (f"; {doc['line']['name']} {doc['profile']['horizontal_m']} m horizontal, "
                f"{doc['line']['stations'][0]['ele_dem_m']} to {doc['line']['stations'][1]['ele_dem_m']} m; "
                f"ledger climb-metres {doc['ledger'][0]['value']} m (source dem)")
    log(msg + f"; wrote {out_dir}")
    return doc


def enrich(doc: dict, ctx: dict) -> list:
    """Enrich stage: build every region from the cache. Adds nothing to content.json."""
    cache = Path(os.environ.get(CACHE_ENV) or DEFAULT_CACHE)
    out = Path(os.environ.get(OUT_ENV) or DEFAULT_OUT)
    try:
        regions = load_regions(os.environ.get(REGIONS_ENV))
    except TerrainError as e:
        return [str(e)]
    errors = []
    for r in regions.values():
        try:
            build_region(r, cache, out)
        except TerrainError as e:
            errors.append(f"{r.id}: {e}")
    return errors


# --- CLI -----------------------------------------------------------------------------------


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.terrain", description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("fetch", "build", "verify"):
        sp = sub.add_parser(name)
        sp.add_argument("--region", action="append", help="region id (default: every region)")
        sp.add_argument("--regions", default=os.environ.get(REGIONS_ENV),
                        help=f"JSON file of regions replacing the built-in ones (env {REGIONS_ENV})")
        sp.add_argument("--cache-dir", default=os.environ.get(CACHE_ENV) or str(DEFAULT_CACHE))
        if name == "fetch":
            sp.add_argument("--refresh", action="store_true", help="download again even when the cache is intact")
        else:
            sp.add_argument("--out", default=os.environ.get(OUT_ENV) or str(DEFAULT_OUT))
    args = ap.parse_args(argv)
    try:
        regions = load_regions(args.regions)
        chosen = args.region or list(regions)
        unknown = [r for r in chosen if r not in regions]
        if unknown:
            raise TerrainError(f"unknown region(s) {unknown}; known: {sorted(regions)}")
        for rid in chosen:
            if args.cmd == "fetch":
                fetch_region(regions[rid], Path(args.cache_dir), refresh=args.refresh)
            elif args.cmd == "verify":
                verify_region(regions[rid], Path(args.cache_dir), Path(args.out))
            else:
                build_region(regions[rid], Path(args.cache_dir), Path(args.out))
    except TerrainError as e:
        print(f"error: terrain: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

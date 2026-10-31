"""The Wyoming island's ground: the valley below the Tetons in one metric frame, as sheets a browser loads.

CLI, not an enrich stage (the tiles are large and gitignored; the sheets are gitignored too, the record is not):

    PIPELINE_MODULE=pipeline.wyoming_island pipeline/run.sh fetch    network: the ESA WorldCover tile (106 MB)
    PIPELINE_MODULE=pipeline.wyoming_island pipeline/run.sh build    offline: writes the sheets and the record
    PIPELINE_MODULE=pipeline.wyoming_island pipeline/run.sh check [--previews DIR]
        offline: reads the written sheets back from disk, repeats the checks, and (with --previews) writes
        hillshades, the snow over a hillshade and the land cover in colour, to look at
    Both take --sheets DIR and --record PATH, so a bake can be staged beside the live one and checked there.

Needs numpy, Pillow and astronomy-engine (pipeline/.venv has them). It also needs what wyoming_range.py's `fetch`
caches: the USGS 3DEP tile and OpenStreetMap's glaciers. It reads site/src/pages/lab/_wyoming-range.json (the
peaks, and the skyline its checks compare against), site/src/pages/photography/wyoming/_weather.json, and
site/src/islands/wyoming/data/poses.json (wyoming_island_poses.py: where five photographs were taken, and the
named summits round the valley; Mount Leidy, the cover photograph's landmark, is taken from it).

The frame. East, north, up at the ranch gate (GATE below: the phone's GPS in IMG_2360, as _wyoming-range.json
holds it to five places), metres, the origin on the ground there (its height is the DEM's). Every position goes
through Earth-centred coordinates on the WGS84 ellipsoid, so the Earth's curvature is already in `up`: ground
20 km off stands about 31 m lower than its height above the gate, and a lake is not a plane (see `level_surface`
in the record). No curvature term is to be added by a reader; refraction is not in it. NAVD88 heights are taken
as ellipsoidal (the geoid's constant offset moves nothing; its tilt across the slab, of the order of a metre at
the range and so a few thousandths of a degree from the gate, is not modelled) and NAD83 as WGS84 (about a metre).

The sheets are regular grids in (east, north), row 0 at the north edge, column 0 at the west edge. A texel holds
the ground whose east and north are the texel's centre: for each centre the latitude and longitude are solved
(five Newton steps, to under a millimetre) so that the ground there, at its own height, lands on the centre. At
20 km a mountain's height moves its east and north by about 7 m, so this is not a map projection of the DEM.

The slab runs from 30,000 m west of the gate to 13,500 m east of it, and from 18,000 m north to 19,000 m south:
the Teton crest in the west, and in the east the hill the cover photograph was taken from (2.3 km south-east of
the gate) with what that photograph looks at, out to Mount Leidy (12.9 km from the gate, 10.6 km from the hill).
All of it is one 10 m grid of texel centres; every sheet is a block of that grid or a mean of it.

    site/public/_islands/wyoming/
    range-h.png     10 m, the Teton front and crest (east -26,000 to -13,000, the slab's whole height). `up` in
                    16 bits: R high byte, G low byte, B 0; up = U_MIN + (R * 256 + G) * U_STEP. The DEM sampled
                    bicubically (Catmull-Rom).
    near-h.png      10 m, the ground the five solved photographs were taken on (east -6,000 to +7,000, north
                    -9,000 to +3,000): the hill, the drainage the cover photograph looks into, the ranch flat,
                    the river. The same grid, sampling and packing as range-h.
    slab-h.png      30 m, the whole slab, the same packing: the mean of the nine 10 m texels each cell covers.
                    The slab is 37,000 m north to south, which 30 does not divide: the sheet runs 20 m past
                    the south edge (to north = -19,020), and slab-cover with it, so the two share one extent.
    range-snow.png  10 m, range-h's grid, 8 bits: the mapped glaciers and the modelled late snow, exactly as
                    wyoming_range._fields combines them (its b.B), sampled bilinearly.
    slab-cover.png  10 m, slab-h's extent, 8 bits: the ESA WorldCover 2021 class of each texel, the class code
                    itself as the grey value (10 tree ... 90 wetland), nearest neighbour.
    site/src/islands/wyoming/data/record.json
                    the frame, every sheet, the sources, the gate, the peaks in the frame and Mount Leidy beside
                    them, the sun at the rays photograph's minute, that afternoon's modelled wind and cloud,
                    and the checks' numbers.

The ground at a point is read from the first height sheet that covers it: near-h, then range-h, then slab-h
(`_ground_up`; the record says so under `ground`). near-h and range-h do not meet; each meets slab-h at its
edges, where the checks give the step between the 10 m ground and the 30 m mean (`overlap`, `overlap_near`).

The slab first ended at east +6,000. The 10 m grid is solved in two blocks split there, each on its own crop of
the DEM, and the west block is solved exactly as the whole slab once was: so widening the slab left range-h.png
and range-snow.png as they were byte for byte, and left the values of slab-h and slab-cover west of the split.

The older record (_wyoming-range.json) is not in this frame. Its bearings are great-circle bearings on a sphere
with geodetic latitudes; the true azimuth on the ellipsoid differs from them by +0.08 degree at Static Peak to
-0.10 at Ranger Peak (zero due west), and its elevation angles stand up to 0.018 degree higher (spherical
distance; the tangent plane's is 0.3% longer). The checks therefore compare three ways: against that record as
it stands, against the same summits recomputed on WGS84 by Vincenty's formula (independent of this module's
frame), and with this module's skyline carried into the record's convention. Where range-h lies is tested apart
from all three: against some 60,000 of the DEM's own posts, read 5 m to each side as well (`registration`), and
near-h the same way (`registration_near`). The five photographs' spots in poses.json are read from the sheets
and set against the ground heights that solve found on the DEM (`frames`).

The land cover fallback the brief allows (canopy height from the Copernicus surface model less 3DEP's bare
earth) was not needed and is not written: `build` stops if the WorldCover tile is not cached.
"""

import argparse
import io
import json
import math
import sys
import zlib
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
from PIL import Image

from . import height_sheet_pack, paths, terrain
from . import skyline as sk
from . import wyoming_range as wr

CACHE = paths.PIPELINE_DIR / "terrain_cache"
SHEETS_DIR = paths.REPO_ROOT / "site" / "public" / "_islands" / "wyoming"
RECORD = paths.REPO_ROOT / "site" / "src" / "islands" / "wyoming" / "data" / "record.json"
OLD_RECORD = wr.OUT_DIR / wr.OUT_JSON
WEATHER = paths.REPO_ROOT / "site" / "src" / "pages" / "photography" / "wyoming" / "_weather.json"
POSES = paths.REPO_ROOT / "site" / "src" / "islands" / "wyoming" / "data" / "poses.json"

# The ranch gate: the phone's GPS in IMG_2360, to the seven places Jack's brief gives. _wyoming-range.json
# holds the same point rounded to five (0.4 m away); `build` refuses a gate that does not round to it.
GATE = {"lat": 43.7875722222, "lon": -110.5403361111,
        "label": "the ranch gate, Moosehead Ranch: the phone's GPS in IMG_2360"}

WGS84_A = 6378137.0
WGS84_F = 1 / 298.257223563
WGS84_E2 = WGS84_F * (2 - WGS84_F)

# The slab, and the two blocks of it kept at 10 m: edges, metres east and north of the gate.
SLAB = {"west": -30000.0, "east": 13500.0, "north": 18000.0, "south": -19000.0}
RANGE = {"west": -26000.0, "east": -13000.0, "north": 18000.0, "south": -19000.0}
NEAR = {"west": -6000.0, "east": 7000.0, "north": 3000.0, "south": -9000.0}
# Where the slab first ended. The 10 m grid is solved west of this exactly as it was then (its own crop of the
# DEM, its own arrays) and east of it apart, so the sheets of the range do not change by a byte when the slab
# grows eastward. Move the slab's east edge, not this.
SLAB_SPLIT_EAST = 6000.0
CELL = 10.0
SLAB_K = 3  # slab-h's texel is SLAB_K x SLAB_K texels of the 10 m grid
U_MIN = -300.0
U_STEP = 0.04  # metres a step of the 16-bit value
U_MAX = round(U_MIN + 65535 * U_STEP, 4)

EYE_M = wr.EYE_M
K_REFRACTION = wr.K_REFRACTION
R_EARTH = wr.R_EARTH

FILES = {"range_h": "range-h.png", "slab_h": "slab-h.png", "near_h": "near-h.png", "range_snow": "range-snow.png",
         "slab_cover": "slab-cover.png"}
URL_BASE = "/_islands/wyoming/"
# The height sheets in the order the ground is read from them: the first that covers a point is its ground.
GROUND_ORDER = ("near_h", "range_h", "slab_h")

# The cover photograph's landmark: the cone on its skyline. Its name and coordinate come from poses.json's
# `summits` (Wikidata) by this id; its top is the DEM's highest post within top_within_m of that coordinate,
# as wyoming_island_poses.summit_table finds it.
COVER_LANDMARK = {"qid": "Q20714882", "frame": "cover", "top_within_m": 300.0}

WORLDCOVER = {
    "dataset": "ESA WorldCover 10 m 2021 v200 (land cover map)",
    "tile": "ESA_WorldCover_10m_2021_v200_N42W111_Map",
    "url": "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N42W111_Map.tif",
    "licence": "Creative Commons Attribution 4.0 International (CC BY 4.0)",
    "licence_url": "https://creativecommons.org/licenses/by/4.0/",
    "notice": "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium",
    "doi": "https://doi.org/10.5281/zenodo.7254221",
    "max_bytes": 400_000_000,
}
COVER_CLASSES = {0: "no data", 10: "tree cover", 20: "shrubland", 30: "grassland", 40: "cropland", 50: "built-up",
                 60: "bare or sparse vegetation", 70: "snow and ice", 80: "permanent water", 90: "herbaceous wetland",
                 95: "mangroves", 100: "moss and lichen"}
COVER_COLOURS = {0: (0, 0, 0), 10: (0, 100, 0), 20: (255, 187, 34), 30: (255, 255, 76), 40: (240, 150, 255),
                 50: (250, 0, 0), 60: (180, 180, 180), 70: (240, 240, 240), 80: (0, 100, 200), 90: (0, 150, 160),
                 95: (0, 207, 117), 100: (250, 230, 160)}

# The rays photograph ("Rays over the Grand Teton"): its corrected clock, and the hour one brief names instead.
SUN_INSTANTS = {"rays_photograph": "2025-08-11T15:44:47-06:00", "one_hour_earlier": "2025-08-11T14:44:47-06:00"}
SUN_TABLE = ("2025-08-11T14:30:00-06:00", "2025-08-11T16:30:00-06:00", 5)  # from, to, minutes
WIND_ROWS = ("2025-08-11T15:00-06:00", "2025-08-11T16:00-06:00")
WIND_BLEND = ("2025-08-11T15:45-06:00", 0.75)  # the instant, and how far it lies from the first row to the second

# Check b: the bearings the skyline is compared on, and the pass marks the brief sets (degrees).
SKY_FROM, SKY_TO, SKY_STEP = 246.0, 291.0, 0.1
PASS = {"peak_deg": 0.03, "skyline_median_deg": 0.01, "skyline_max_deg": 0.05, "frame_ground_m": 1.5}


class IslandError(Exception):
    pass


# --- fetch ---------------------------------------------------------------------------------


def _worldcover_paths():
    name = WORLDCOVER["tile"]
    return CACHE / "source" / f"{name}.tif", CACHE / "source" / f"{name}.json"


def fetch(log=print):
    """The WorldCover tile into terrain_cache/source/, with its manifest beside it. Two attempts, no more."""
    import urllib.request

    tif, meta_path = _worldcover_paths()
    if tif.is_file() and meta_path.is_file():
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        if terrain.sha256_file(tif) == meta.get("sha256"):
            log(f"island fetch: {tif.name} already cached ({meta['bytes']} bytes, fetched {meta['fetched_at']})")
            return meta
    url = WORLDCOVER["url"]
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": terrain.USER_AGENT})
    with urllib.request.urlopen(req, timeout=60) as r:
        size = int(r.headers.get("Content-Length", -1))
    if size < 0 or size > WORLDCOVER["max_bytes"]:
        raise IslandError(f"{url} is {size} bytes; the brief's limit is {WORLDCOVER['max_bytes']}")
    log(f"island fetch: downloading {url} ({size} bytes)")
    body, headers = terrain._http(url, attempts=2)
    if len(body) != size:
        raise IslandError(f"{url}: {len(body)} bytes came, {size} were promised")
    terrain._atomic_write_bytes(tif, body)
    meta = {"tile": WORLDCOVER["tile"], "url": url, "bytes": len(body),
            "etag": (headers.get("ETag") or "").strip('"'), "last_modified": headers.get("Last-Modified"),
            "sha256": terrain.sha256_bytes(body),
            "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "licence": WORLDCOVER["licence"], "licence_url": WORLDCOVER["licence_url"],
            "notice": WORLDCOVER["notice"], "doi": WORLDCOVER["doi"]}
    terrain._atomic_write_bytes(meta_path, terrain._json_bytes(meta))
    log(f"island fetch: {tif.name} cached ({meta['bytes']} bytes, sha256 {meta['sha256'][:12]})")
    return meta


# --- the frame -------------------------------------------------------------------------------


def _radii(lat_deg):
    """(meridional, prime vertical) radii of curvature of WGS84 at a latitude, metres; arrays allowed."""
    s2 = np.sin(np.radians(lat_deg)) ** 2
    return WGS84_A * (1 - WGS84_E2) / (1 - WGS84_E2 * s2) ** 1.5, WGS84_A / np.sqrt(1 - WGS84_E2 * s2)


def _ecef(lat, lon, h):
    p, l = np.radians(lat), np.radians(lon)
    nv = WGS84_A / np.sqrt(1 - WGS84_E2 * np.sin(p) ** 2)
    return (nv + h) * np.cos(p) * np.cos(l), (nv + h) * np.cos(p) * np.sin(l), (nv * (1 - WGS84_E2) + h) * np.sin(p)


class Frame:
    """East, north, up at a point of the WGS84 ellipsoid raised to the ground there; metres; through ECEF."""

    def __init__(self, lat0, lon0, h0):
        self.lat0, self.lon0, self.h0 = float(lat0), float(lon0), float(h0)
        self.o = tuple(float(v) for v in _ecef(self.lat0, self.lon0, self.h0))
        p, l = math.radians(self.lat0), math.radians(self.lon0)
        self.e = (-math.sin(l), math.cos(l), 0.0)
        self.n = (-math.sin(p) * math.cos(l), -math.sin(p) * math.sin(l), math.cos(p))
        self.u = (math.cos(p) * math.cos(l), math.cos(p) * math.sin(l), math.sin(p))

    def enu(self, lat, lon, h):
        x, y, z = _ecef(lat, lon, h)
        dx, dy, dz = x - self.o[0], y - self.o[1], z - self.o[2]
        return (self.e[0] * dx + self.e[1] * dy,
                self.n[0] * dx + self.n[1] * dy + self.n[2] * dz,
                self.u[0] * dx + self.u[1] * dy + self.u[2] * dz)

    def geodetic(self, east, north, up):
        """Latitude, longitude, height of a point of the frame (the inverse of `enu`, to well under a millimetre)."""
        x = self.o[0] + self.e[0] * east + self.n[0] * north + self.u[0] * up
        y = self.o[1] + self.e[1] * east + self.n[1] * north + self.u[1] * up
        z = self.o[2] + self.n[2] * north + self.u[2] * up
        lon = np.arctan2(y, x)
        p = np.hypot(x, y)
        lat = np.arctan2(z, p * (1 - WGS84_E2))
        for _ in range(6):
            nv = WGS84_A / np.sqrt(1 - WGS84_E2 * np.sin(lat) ** 2)
            h = p / np.cos(lat) - nv
            lat = np.arctan2(z, p * (1 - WGS84_E2 * nv / (nv + h)))
        nv = WGS84_A / np.sqrt(1 - WGS84_E2 * np.sin(lat) ** 2)
        return np.degrees(lat), np.degrees(lon), p / np.cos(lat) - nv


def _vincenty(lat1, lon1, lat2, lon2):
    """Geodesic distance (m) and forward azimuth (degrees) on WGS84 by Vincenty's inverse formula. Used only
    by the checks, as a computation that shares nothing with Frame."""
    b = WGS84_A * (1 - WGS84_F)
    u1 = math.atan((1 - WGS84_F) * math.tan(math.radians(lat1)))
    u2 = math.atan((1 - WGS84_F) * math.tan(math.radians(lat2)))
    big_l = math.radians(lon2 - lon1)
    lam = big_l
    for _ in range(200):
        sl, cl = math.sin(lam), math.cos(lam)
        ss = math.hypot(math.cos(u2) * sl, math.cos(u1) * math.sin(u2) - math.sin(u1) * math.cos(u2) * cl)
        cs = math.sin(u1) * math.sin(u2) + math.cos(u1) * math.cos(u2) * cl
        sig = math.atan2(ss, cs)
        sa = math.cos(u1) * math.cos(u2) * sl / ss
        c2a = 1 - sa * sa
        c2sm = cs - 2 * math.sin(u1) * math.sin(u2) / c2a
        c = WGS84_F / 16 * c2a * (4 + WGS84_F * (4 - 3 * c2a))
        new = big_l + (1 - c) * WGS84_F * sa * (sig + c * ss * (c2sm + c * cs * (-1 + 2 * c2sm * c2sm)))
        done = abs(new - lam) < 1e-14
        lam = new
        if done:
            break
    k2 = c2a * (WGS84_A * WGS84_A - b * b) / (b * b)
    aa = 1 + k2 / 16384 * (4096 + k2 * (-768 + k2 * (320 - 175 * k2)))
    bb = k2 / 1024 * (256 + k2 * (-128 + k2 * (74 - 47 * k2)))
    ds = bb * ss * (c2sm + bb / 4 * (cs * (-1 + 2 * c2sm * c2sm) - bb / 6 * c2sm * (-3 + 4 * ss * ss) * (-3 + 4 * c2sm * c2sm)))
    az = math.atan2(math.cos(u2) * math.sin(lam), math.cos(u1) * math.sin(u2) - math.sin(u1) * math.cos(u2) * math.cos(lam))
    return b * aa * (sig - ds), math.degrees(az) % 360


def _independent_view(frame: Frame, lat, lon, h):
    """Azimuth and apparent elevation angle of a point from the eye over the gate, without Frame's arithmetic:
    Vincenty for the azimuth and the distance, then the sphere that fits the ellipsoid along that azimuth."""
    s, az = _vincenty(frame.lat0, frame.lon0, lat, lon)
    mer, nv = _radii(frame.lat0)
    a = math.radians(az)
    r = 1.0 / (math.cos(a) ** 2 / mer + math.sin(a) ** 2 / nv)
    psi = s / r
    d = (r + h) * math.sin(psi)
    up = (r + h) * math.cos(psi) - (r + frame.h0)
    return az, math.degrees(math.atan2(up - EYE_M + K_REFRACTION * d * d / (2 * R_EARTH), d)), d


# --- sampling the DEM ------------------------------------------------------------------------


def _cubic_w(t):
    """Catmull-Rom weights of the four posts round a fraction t."""
    t2 = t * t
    t3 = t2 * t
    return (-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1.0, -1.5 * t3 + 2.0 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2)


def sample_cubic(g: wr.NGrid, lat, lon):
    """The grid at arrays lat, lon, bicubically (Catmull-Rom: it passes through every post); float64."""
    r, c = g.rc(np.asarray(lat, dtype=np.float64), np.asarray(lon, dtype=np.float64))
    r0 = np.floor(r).astype(np.int64)
    c0 = np.floor(c).astype(np.int64)
    if r0.min() < 1 or c0.min() < 1 or r0.max() > g.h - 3 or c0.max() > g.w - 3:
        raise IslandError("a sample falls outside the DEM crop")
    wr_, wc_ = _cubic_w(r - r0), _cubic_w(c - c0)
    flat = g.z.reshape(-1)
    base = (r0 - 1) * g.w + (c0 - 1)
    out = np.zeros(r.shape, dtype=np.float64)
    for i in range(4):
        row = np.zeros(r.shape, dtype=np.float64)
        for j in range(4):
            row += wc_[j] * np.take(flat, base + (i * g.w + j))
        out += wr_[i] * row
    return out


def solve_ground(g: wr.NGrid, frame: Frame, east, north, steps=5):
    """For points (east, north) of the frame: the latitude, longitude and height of the ground that lands on
    them, its `up`, and how far it still misses (metres). Newton steps on the local scale of the ellipsoid."""
    mlon0, mlat0 = terrain.metres_per_degree(frame.lat0)
    lat = frame.lat0 + north / mlat0
    lon = frame.lon0 + east / mlon0
    for _ in range(steps):
        h = sample_cubic(g, lat, lon)
        e, n, _ = frame.enu(lat, lon, h)
        mer, nv = _radii(lat)
        lat = lat + np.degrees((north - n) / (mer + h))
        lon = lon + np.degrees((east - e) / ((nv + h) * np.cos(np.radians(lat))))
    h = sample_cubic(g, lat, lon)
    e, n, u = frame.enu(lat, lon, h)
    return lat, lon, h, u, np.hypot(east - e, north - n)


# --- WorldCover ------------------------------------------------------------------------------


class Cover:
    """A window of the WorldCover tile: class codes, pixel (col, row) covering lon0 + col*d .. , lat0 - row*d .. """

    def __init__(self, a, lon_edge, lat_edge, d):
        self.a, self.lon_edge, self.lat_edge, self.d = a, lon_edge, lat_edge, d

    def nearest(self, lat, lon):
        c = np.floor((lon - self.lon_edge) / self.d).astype(np.int64)
        r = np.floor((self.lat_edge - lat) / self.d).astype(np.int64)
        if c.min() < 0 or r.min() < 0 or c.max() >= self.a.shape[1] or r.max() >= self.a.shape[0]:
            raise IslandError("a texel falls outside the WorldCover window")
        return self.a[r, c]


def read_worldcover(path: Path, south, west, north, east) -> Cover:
    """The tile's own 1,024-pixel deflate tiles that cover the box, inflated here (Pillow would inflate all
    1.3 gigapixels); the class codes untouched."""
    Image.MAX_IMAGE_PIXELS = None
    with Image.open(path) as im:
        tags = im.tag_v2
        w, h = im.size
        tw, th = tags[322], tags[323]
        if tags[259] != 8 or tags.get(317, 1) != 1 or tags[258] != (8,) or tags[277] != 1:
            raise IslandError(f"{path.name}: not the 8-bit deflate tiling this reader knows")
        scale, tie, keys = tags[33550], tags[33922], tags[34735]
        geokeys = {keys[i]: keys[i + 3] for i in range(4, len(keys), 4)}
        if geokeys.get(2048) != 4326 or geokeys.get(1025) != 1:
            raise IslandError(f"{path.name}: not a WGS84 pixel-is-area grid")
        offsets, counts = tags[324], tags[325]
    d = float(scale[0])
    lon_edge, lat_edge = tie[3] - tie[0] * d, tie[4] + tie[1] * float(scale[1])
    c0, c1 = int(math.floor((west - lon_edge) / d)), int(math.floor((east - lon_edge) / d))
    r0, r1 = int(math.floor((lat_edge - north) / d)), int(math.floor((lat_edge - south) / d))
    if c0 < 0 or r0 < 0 or c1 >= w or r1 >= h:
        raise IslandError(f"the slab leaves {path.name}")
    tc0, tc1, tr0, tr1 = c0 // tw, c1 // tw, r0 // th, r1 // th
    across = -(-w // tw)
    a = np.zeros(((tr1 - tr0 + 1) * th, (tc1 - tc0 + 1) * tw), dtype=np.uint8)
    with open(path, "rb") as f:
        for tr in range(tr0, tr1 + 1):
            for tc in range(tc0, tc1 + 1):
                k = tr * across + tc
                f.seek(offsets[k])
                raw = zlib.decompress(f.read(counts[k]))
                a[(tr - tr0) * th:(tr - tr0 + 1) * th, (tc - tc0) * tw:(tc - tc0 + 1) * tw] = (
                    np.frombuffer(raw, dtype=np.uint8).reshape(th, tw))
    return Cover(a, lon_edge + tc0 * tw * d, lat_edge - tr0 * th * d, d)


# --- sheets ----------------------------------------------------------------------------------


class Sheet:
    """A baked sheet: texel (col, row) centre at east = west + (col + 0.5) * cell, north = north - (row + 0.5) * cell."""

    def __init__(self, a, west, north, cell):
        self.a, self.west, self.north, self.cell = a, float(west), float(north), float(cell)
        self.h, self.w = a.shape[:2]

    @property
    def east(self):
        return self.west + self.w * self.cell

    @property
    def south(self):
        return self.north - self.h * self.cell

    def centres(self):
        return {"west": self.west + self.cell / 2, "east": self.east - self.cell / 2,
                "north": self.north - self.cell / 2, "south": self.south + self.cell / 2}

    def cr(self, e, n):
        return (np.asarray(e) - self.west) / self.cell - 0.5, (self.north - np.asarray(n)) / self.cell - 0.5

    def covers(self, e, n):
        """Where bilinear sampling stands on four of the sheet's own texels."""
        c, r = self.cr(e, n)
        return (c >= 0) & (c <= self.w - 1) & (r >= 0) & (r <= self.h - 1)

    def sample(self, e, n):
        """Bilinear, clamped to the texel centres (as a clamped, linearly filtered texture reads)."""
        c, r = self.cr(e, n)
        c = np.clip(c, 0, self.w - 1)
        r = np.clip(r, 0, self.h - 1)
        c0 = np.minimum(c.astype(np.int64), self.w - 2)
        r0 = np.minimum(r.astype(np.int64), self.h - 2)
        fc, fr = c - c0, r - r0
        a = self.a
        return (a[r0, c0] * (1 - fc) * (1 - fr) + a[r0, c0 + 1] * fc * (1 - fr)
                + a[r0 + 1, c0] * (1 - fc) * fr + a[r0 + 1, c0 + 1] * fc * fr)


def pack16(u):
    v = np.rint((u - U_MIN) / U_STEP)
    if v.min() < 0 or v.max() > 65535:
        raise IslandError(f"up runs {float(u.min()):.1f} to {float(u.max()):.1f} m, outside {U_MIN} to {U_MAX}")
    v = v.astype(np.uint16)
    rgb = np.zeros(u.shape + (3,), dtype=np.uint8)
    rgb[..., 0] = v >> 8
    rgb[..., 1] = v & 255
    return rgb


def unpack16(rgb):
    return U_MIN + (rgb[..., 0].astype(np.float64) * 256.0 + rgb[..., 1]) * U_STEP


def _png(arr) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="PNG", optimize=True, compress_level=9)
    return buf.getvalue()


def _unpng(data: bytes):
    with Image.open(io.BytesIO(data)) as im:
        if im.info.get("gamma") or im.info.get("icc_profile") or im.info.get("srgb") is not None:
            raise IslandError("a sheet carries a colour chunk; a browser would convert its values")
        return np.asarray(im).copy()


def load_sheets(rec, sheets_dir=SHEETS_DIR):
    """Every sheet the record describes, from disk, each hashed against it; the height sheets (range_h, near_h,
    slab_h: the keys ending _h) as `up` in metres. A record written before near-h has none, and none is loaded."""
    out = {}
    for key, s in rec["sheets"].items():
        data = (Path(sheets_dir) / s["file"]).read_bytes()
        if terrain.sha256_bytes(data) != s["sha256"]:
            raise IslandError(f"{s['file']} does not hash to the record; run `build`")
        a = _unpng(data)
        if a.shape[:2] != (s["height"], s["width"]):
            raise IslandError(f"{s['file']} is {a.shape[1]} x {a.shape[0]}, the record says {s['width']} x {s['height']}")
        a = unpack16(a) if key.endswith("_h") else a
        out[key] = Sheet(a, s["edges"]["west"], s["edges"]["north"], s["metres_per_texel"])
    return out


# --- the bake --------------------------------------------------------------------------------


def _usgs(cfg):
    tif, meta_path = wr._usgs_paths(cfg)
    if not tif.is_file() or not meta_path.is_file():
        raise IslandError(f"{tif.name} is not cached; run `PIPELINE_MODULE=pipeline.wyoming_range pipeline/run.sh fetch`")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    if terrain.sha256_file(tif) != meta["sha256"]:
        raise IslandError(f"{tif.name} does not hash to its manifest")
    return wr.read_usgs(tif), meta


def _block(edges):
    """The columns and rows of the slab's 10 m grid a rectangle covers: (first row, past the last, first column,
    past the last)."""
    return (int(round((SLAB["north"] - edges["north"]) / CELL)), int(round((SLAB["north"] - edges["south"]) / CELL)),
            int(round((edges["west"] - SLAB["west"]) / CELL)), int(round((edges["east"] - SLAB["west"]) / CELL)))


def _dem_top(g: wr.NGrid, lat, lon, within_m):
    """The DEM's highest post within `within_m` of a coordinate, as wyoming_island_poses.summit_table moves a
    Wikidata summit: its latitude, longitude and height, and how far it was moved (metres)."""
    mx, my = terrain.metres_per_degree(lat)
    r, c = g.rc(lat, lon)
    rr, cc = int(round(float(r))), int(round(float(c)))
    k = int(math.ceil(within_m / min(g.dlon * mx, g.dlat * my))) + 1
    if rr - k < 0 or cc - k < 0 or rr + k >= g.h or cc + k >= g.w:
        raise IslandError("the landmark's summit is too near the DEM's edge")
    win = g.z[rr - k:rr + k + 1, cc - k:cc + k + 1]
    yy, xx = np.mgrid[-k:k + 1, -k:k + 1]
    dm = np.hypot(xx * g.dlon * mx, yy * g.dlat * my)
    iy, ix = np.unravel_index(int(np.argmax(np.where(dm <= within_m, win, -1e9))), win.shape)
    tlat, tlon = float(g.lat0 - (rr - k + iy) * g.dlat), float(g.lon0 + (cc - k + ix) * g.dlon)
    return tlat, tlon, float(win[iy, ix]), float(math.hypot((tlon - lon) * mx, (tlat - lat) * my))


def _landmark(full: wr.NGrid, poses):
    """The cover photograph's landmark from poses.json's summits, and its top in the DEM."""
    s = next((q for q in poses["summits"]["items"] if q["qid"] == COVER_LANDMARK["qid"]), None)
    if s is None:
        raise IslandError(f"{POSES.name} holds no summit {COVER_LANDMARK['qid']}")
    tlat, tlon, tz, moved = _dem_top(full, s["lat"], s["lon"], COVER_LANDMARK["top_within_m"])
    return {"summit": s, "source": poses["summits"]["source"], "fetched_at": poses["summits"].get("fetched_at"),
            "top": {"lat": tlat, "lon": tlon, "dem_m": tz, "moved_m": moved}}


def _solve_block(full: wr.NGrid, frame: Frame, east, north, west_edge, east_edge, log):
    """The slab's 10 m grid between two east edges (texel centres `east`, every row `north`), on its own crop of
    the DEM: the crop, then latitude, longitude, height and `up` of each texel's ground, and the worst miss."""
    nx, ny = len(east), len(north)
    corners_e = np.array([west_edge, east_edge, west_edge, east_edge])
    corners_n = np.array([SLAB["north"], SLAB["north"], SLAB["north"] - ny * CELL, SLAB["north"] - ny * CELL])
    cla, clo = [], []
    for up in (-400.0, 2400.0):
        la, lo, _ = frame.geodetic(corners_e, corners_n, np.full(4, up))
        cla += list(la)
        clo += list(lo)
    g = full.crop(min(cla), min(clo), max(cla), max(clo), margin=60)
    log(f"island: east {west_edge:.0f} to {east_edge:.0f}: 3DEP crop {g.w} x {g.h} cells, "
        f"{float(g.z.min()):.0f} to {float(g.z.max()):.0f} m")

    lat = np.zeros((ny, nx))
    lon = np.zeros((ny, nx))
    hgt = np.zeros((ny, nx))
    up = np.zeros((ny, nx))
    miss = 0.0
    rows = 128
    for r0 in range(0, ny, rows):
        ee, nn = np.meshgrid(east, north[r0:r0 + rows])
        la, lo, h, u, m = solve_ground(g, frame, ee, nn)
        lat[r0:r0 + rows], lon[r0:r0 + rows], hgt[r0:r0 + rows], up[r0:r0 + rows] = la, lo, h, u
        miss = max(miss, float(m.max()))
    log(f"island: {nx} x {ny} texels of the 10 m grid solved; the worst misses its centre by {miss * 1000:.4f} mm; "
        f"up {float(up.min()):.1f} to {float(up.max()):.1f} m")
    return g, lat, lon, hgt, up, miss


def bake(cfg, log=print):
    """The five sheets as arrays, the frame, and what was measured on the way."""
    if not POSES.is_file():
        raise IslandError(f"{POSES.name} is not there; pipeline/wyoming_island_poses.py writes it")
    poses = json.loads(POSES.read_text(encoding="utf-8"))
    full, dem_meta = _usgs(cfg)
    gate_h = float(sample_cubic(full, np.array([GATE["lat"]]), np.array([GATE["lon"]]))[0])
    frame = Frame(GATE["lat"], GATE["lon"], gate_h)
    log(f"island: the gate stands at {gate_h:.2f} m in 3DEP")
    landmark = _landmark(full, poses)

    # the slab's 10 m grid: SLAB_K divides its rows, so it runs past the south edge by up to 20 m
    nx = int(round((SLAB["east"] - SLAB["west"]) / CELL))
    ny = int(math.ceil((SLAB["north"] - SLAB["south"]) / (CELL * SLAB_K))) * SLAB_K
    split = int(round((SLAB_SPLIT_EAST - SLAB["west"]) / CELL))
    if nx % SLAB_K or split % SLAB_K or not 0 < split < nx:
        raise IslandError("the slab's width, or its split, is not a whole number of slab-h texels")
    east = SLAB["west"] + (np.arange(nx) + 0.5) * CELL
    north = SLAB["north"] - (np.arange(ny) + 0.5) * CELL
    # two blocks, the west one as the slab was first solved (see SLAB_SPLIT_EAST); `g` is that block's crop
    g, lat, lon, hgt, up, miss = _solve_block(full, frame, east[:split], north, SLAB["west"], SLAB_SPLIT_EAST, log)
    _, la, lo, h, u, m = _solve_block(full, frame, east[split:], north, SLAB_SPLIT_EAST, SLAB["east"], log)
    lat, lon, hgt, up = (np.concatenate(p, axis=1) for p in ((lat, la), (lon, lo), (hgt, h), (up, u)))
    miss = max(miss, m)
    del la, lo, h, u

    # range-h, near-h: blocks of the 10 m grid; slab-h: the mean of each SLAB_K x SLAB_K block
    j0, j1, c0, c1 = _block(RANGE)
    range_u = up[j0:j1, c0:c1]
    nj0, nj1, nc0, nc1 = _block(NEAR)
    if not (0 <= nj0 < nj1 <= ny and 0 <= nc0 < nc1 <= nx):
        raise IslandError("near-h leaves the slab")
    near_u = up[nj0:nj1, nc0:nc1]
    slab_u = up.reshape(ny // SLAB_K, SLAB_K, nx // SLAB_K, SLAB_K).mean(axis=(1, 3))
    nla, nlo = lat[nj0:nj1, nc0:nc1], lon[nj0:nj1, nc0:nc1]
    g_near = full.crop(float(nla.min()), float(nlo.min()), float(nla.max()), float(nlo.max()), margin=60)

    # the snow, on the DEM's own cells as wyoming_range computes it, then read at the range's texels
    rla, rlo = lat[j0:j1, c0:c1], lon[j0:j1, c0:c1]
    gr = full.crop(float(rla.min()), float(rlo.min()), float(rla.max()), float(rlo.max()), margin=60)
    del full
    opath = wr._osm_path(cfg)
    if not opath.is_file():
        raise IslandError("OpenStreetMap's glaciers are not cached; run `PIPELINE_MODULE=pipeline.wyoming_range pipeline/run.sh fetch`")
    osm = json.loads(opath.read_text(encoding="utf-8"))
    gl, gl_names, gl_n = wr.glacier_mask(gr, osm)
    snow = wr._fields(gr, gl)[4]
    range_snow = np.clip(np.rint(255.0 * np.clip(gr.sample(snow, rla, rlo), 0.0, 1.0)), 0, 255).astype(np.uint8)
    log(f"island: snow from {gl_n} mapped outlines ({', '.join(gl_names)}) and the model; "
        f"{float((range_snow > 0).mean()) * 100:.1f}% of the range's texels hold some")

    # the land cover
    wtif, wmeta_path = _worldcover_paths()
    if not wtif.is_file() or not wmeta_path.is_file():
        raise IslandError(f"{wtif.name} is not cached; run `PIPELINE_MODULE=pipeline.wyoming_island pipeline/run.sh fetch`")
    wmeta = json.loads(wmeta_path.read_text(encoding="utf-8"))
    if terrain.sha256_file(wtif) != wmeta["sha256"]:
        raise IslandError(f"{wtif.name} does not hash to its manifest")
    cover = read_worldcover(wtif, float(lat.min()), float(lon.min()), float(lat.max()), float(lon.max()))
    slab_cover = cover.nearest(lat, lon)
    codes, counts = np.unique(slab_cover, return_counts=True)
    shares = {int(c): float(n) / slab_cover.size for c, n in zip(codes, counts)}
    unknown = [c for c in shares if c not in COVER_CLASSES]
    if unknown:
        raise IslandError(f"WorldCover holds classes this module does not name: {unknown}")
    log("island: land cover " + ", ".join(f"{COVER_CLASSES[c]} {s * 100:.1f}%" for c, s in shares.items()))

    # still water: the DEM's height under WorldCover's water, by how many texels stand at each decimetre
    wh = hgt[slab_cover == 80]
    lakes = []
    if wh.size:
        bins = np.rint(wh * 10).astype(np.int64)
        vals, cnt = np.unique(bins, return_counts=True)
        for k in np.argsort(-cnt)[:4]:
            lakes.append({"height_m": float(vals[k]) / 10, "texels": int(cnt[k]),
                          "share_of_water": round(float(cnt[k]) / wh.size, 4)})

    # how well a level surface is written by the record's short formula (see `level_surface`)
    mer, nv = _radii(frame.lat0)
    r_north, r_east = float(mer + frame.h0), float(nv + frame.h0)
    approx = (hgt - frame.h0) - north[:, None] ** 2 / (2 * r_north) - east[None, :] ** 2 / (2 * r_east)
    level_err = float(np.abs(approx - up).max())

    return {
        "dem": g, "dem_near": g_near, "poses": poses, "landmark": landmark,
        "frame": frame, "dem_meta": dem_meta, "osm": osm, "glaciers": {"names": gl_names, "outlines": gl_n},
        "worldcover_meta": wmeta, "miss_m": miss, "cover_shares": shares, "lakes": lakes,
        "level": {"r_north_m": r_north, "r_east_m": r_east, "max_error_m": level_err},
        "floats": {"range_h": range_u, "slab_h": slab_u, "near_h": near_u},
        "arrays": {"range_h": pack16(range_u), "slab_h": pack16(slab_u), "near_h": pack16(near_u),
                   "range_snow": range_snow, "slab_cover": slab_cover},
        "grids": {"range_h": (RANGE["west"], RANGE["north"], CELL), "slab_h": (SLAB["west"], SLAB["north"], CELL * SLAB_K),
                  "near_h": (NEAR["west"], NEAR["north"], CELL),
                  "range_snow": (RANGE["west"], RANGE["north"], CELL), "slab_cover": (SLAB["west"], SLAB["north"], CELL)},
    }


# --- the checks ------------------------------------------------------------------------------


def registration(g: wr.NGrid, frame: Frame, rh: Sheet, posts=200000, seed=3, shift=5.0, name="range-h"):
    """Where a 10 m height sheet lies, from the DEM's own posts: each post carried into the frame at its own
    height and the sheet read there (bilinear), and again `shift` metres to each side. The mean square against
    the shift is a bowl; its lowest point is how far the sheet's ground is displaced (east, north positive)."""
    rng = np.random.default_rng(seed)
    r = rng.integers(2, g.h - 2, posts)
    c = rng.integers(2, g.w - 2, posts)
    e, n, u = frame.enu(g.lat0 - r * g.dlat, g.lon0 + c * g.dlon, g.z[r, c].astype(np.float64))
    m = rh.covers(e - 4 * shift, n - 4 * shift) & rh.covers(e + 4 * shift, n + 4 * shift)
    e, n, u = e[m], n[m], u[m]
    ms = lambda dx, dy: float(((rh.sample(e + dx, n + dy) - u) ** 2).mean())
    z, east, west, north, south = ms(0, 0), ms(shift, 0), ms(-shift, 0), ms(0, shift), ms(0, -shift)
    low = lambda a, b, c_: 0.5 * (a - c_) / (a - 2 * b + c_) * shift
    d = rh.sample(e, n) - u
    return {"_readme": (f"{name} against the DEM's own posts (each carried into the frame at its height, the sheet read "
                        "there bilinearly): the root mean square in metres as it lies and read 5 m to each side, and the "
                        "shift at which it would be least."),
            "posts": int(m.sum()), "rms_m": round(math.sqrt(z), 3), "mean_m": round(float(d.mean()), 4),
            "rms_read_5m_east": round(math.sqrt(east), 3), "rms_read_5m_west": round(math.sqrt(west), 3),
            "rms_read_5m_north": round(math.sqrt(north), 3), "rms_read_5m_south": round(math.sqrt(south), 3),
            "best_shift_east_m": round(low(west, z, east), 3), "best_shift_north_m": round(low(south, z, north), 3)}


def named_glaciers(g: wr.NGrid, frame: Frame, osm, snow: Sheet):
    """range-snow inside each named outline OpenStreetMap holds, the outline drawn afresh on the sheet's own
    texels (its vertices carried into the frame at the DEM's height): the texels inside and their mean snow.
    wyoming_range draws the same outlines on the DEM's cells; this is the sheet's own grid, so the two agree
    only if the sheet lies where the frame says."""
    from PIL import ImageDraw

    masks = {}
    for el in osm["elements"]:
        name = el.get("tags", {}).get("name")
        if not name:
            continue
        rings = []
        if el["type"] == "way" and el.get("geometry"):
            rings.append((el["geometry"], 1))
        for mem in el.get("members", []):
            if mem.get("geometry"):
                rings.append((mem["geometry"], 0 if mem.get("role") == "inner" else 1))
        im = masks.setdefault(name, Image.new("L", (snow.w, snow.h), 0))
        draw = ImageDraw.Draw(im)
        for geom, fill in sorted(rings, key=lambda r: -r[1]):
            if len(geom) < 3:
                continue
            la = np.array([q["lat"] for q in geom])
            lo = np.array([q["lon"] for q in geom])
            e, n, _ = frame.enu(la, lo, g.sample(g.z, la, lo).astype(np.float64))
            c, r = snow.cr(e, n)
            draw.polygon(list(zip(c.tolist(), r.tolist())), fill=fill)
    out = {}
    for name in sorted(masks):
        m = np.asarray(masks[name]) > 0
        if not m.any():
            continue
        rr, cc = np.nonzero(m)
        out[name] = {"texels": int(m.sum()), "mean_snow": round(float(snow.a[m].mean()) / 255, 3),
                     "east_m": int(round(snow.west + (cc.mean() + 0.5) * snow.cell)),
                     "north_m": int(round(snow.north - (rr.mean() + 0.5) * snow.cell))}
    return out


def _view(e, n, u):
    """Azimuth and apparent elevation angle (degrees) of a point of the frame from the eye over the gate, and
    its horizontal distance: refraction as K d^2 / 2R of apparent height, as the brief sets it."""
    d = np.hypot(e, n)
    return np.degrees(np.arctan2(e, n)) % 360, np.degrees(np.arctan2(u - EYE_M + K_REFRACTION * d * d / (2 * R_EARTH), d)), d


def _ground_up(sheets, e, n):
    """`up` of the ground from the sheets: near-h where it covers, then range-h where it covers, slab-h
    elsewhere (GROUND_ORDER). Sheets written before near-h have none, and are read as they were."""
    u = sheets[GROUND_ORDER[-1]].sample(e, n)
    for key in reversed(GROUND_ORDER[:-1]):
        if key in sheets:
            u = np.where(sheets[key].covers(e, n), sheets[key].sample(e, n), u)
    return u


def _ground_from(sheets, e, n):
    """Which sheet `_ground_up` reads a point's ground from."""
    return next(k for k in GROUND_ORDER if k in sheets and (k == GROUND_ORDER[-1] or bool(sheets[k].covers(e, n))))


def _sheet_top(s: Sheet, e, n, reach=3):
    """A sheet's highest texel within `reach` texels of a point: its east, north, up, and how far it is."""
    c, r = s.cr(e, n)
    ci, ri = int(round(float(c))), int(round(float(r)))
    win = s.a[ri - reach:ri + reach + 1, ci - reach:ci + reach + 1]
    wy, wx = np.unravel_index(int(np.argmax(win)), win.shape)
    te = float(s.west + (ci - reach + wx + 0.5) * s.cell)
    tn = float(s.north - (ri - reach + wy + 0.5) * s.cell)
    return {"east_m": round(te, 1), "north_m": round(tn, 1), "up_m": round(float(win[wy, wx]), 2),
            "from_summit_m": round(math.hypot(te - e, tn - n), 1)}


def landmark_in_frame(frame: Frame, sheets, lm):
    """The cover photograph's landmark as the record holds it: poses.json's summit, its top in the DEM carried
    into the frame, and the sheets read there."""
    s, top = lm["summit"], lm["top"]
    e, n, u_dem = (float(v) for v in frame.enu(top["lat"], top["lon"], top["dem_m"]))
    if not bool(sheets["slab_h"].covers(e, n)):
        raise IslandError(f"{s['name']} is not on the slab")
    key = _ground_from(sheets, e, n)
    u = float(_ground_up(sheets, np.array(e), np.array(n)))
    az, el, d = (float(v) for v in _view(e, n, u))
    return {
        "_readme": ("The cone on the skyline of the cover photograph (poses.json, frame `cover`), east of the gate and not "
                    "one of the range's peaks. name, qid, gnis_id, lat, lon, source: poses.json's `summits` (Wikidata's "
                    "coordinate; that table carries no height). top: the highest 3DEP post within top_within_m of that "
                    "coordinate, as the poses solve places the summit; height_m is that post. east_m, north_m: the top in "
                    "the frame; up_of_dem_post_m: the post itself; up_m: the sheets read there (bilinear) and read_from "
                    "the sheet that gave it; sheet_top: that sheet's highest texel within three texels. azimuth_deg, "
                    "elevation_deg, distance_m: from the eye 1.7 m over the gate, with the checks' refraction."),
        "name": s["name"], "qid": s["qid"], "gnis_id": s.get("gnis_id"), "landmark_of": COVER_LANDMARK["frame"],
        "lat": s["lat"], "lon": s["lon"], "source": lm["source"], "fetched_at": lm["fetched_at"],
        "height_m": round(top["dem_m"], 1), "height_from": "USGS 3DEP 1/3 arc-second, the highest post at the summit",
        "top": {"lat": round(top["lat"], 6), "lon": round(top["lon"], 6), "dem_m": round(top["dem_m"], 1),
                "from_coordinate_m": round(top["moved_m"], 1), "top_within_m": COVER_LANDMARK["top_within_m"]},
        "east_m": round(e, 2), "north_m": round(n, 2), "up_m": round(u, 2), "read_from": key,
        "up_of_dem_post_m": round(u_dem, 2), "sheet_top": _sheet_top(sheets[key], e, n),
        "azimuth_deg": round(az, 4), "elevation_deg": round(el, 4), "distance_m": round(d, 1),
    }


def frames_on_ground(frame: Frame, sheets, poses, lm_doc):
    """Each solved photograph's spot (poses.json: lat, lon, and the ground height its solve read from the DEM) read
    from the sheets; and the cover photograph's landmark from the cover's spot."""
    rows = []
    for f in poses["frames"]:
        h = float(f["ground_m"])
        for _ in range(3):  # the ground the sheets hold at this latitude and longitude, at its own height
            e, n, _u = (float(v) for v in frame.enu(f["lat"], f["lon"], h))
            u = float(_ground_up(sheets, np.array(e), np.array(n)))
            h = float(frame.geodetic(e, n, u)[2])
        r_ = lambda v, places: round(v, places) + 0.0  # no minus zero in the record
        row = {"slug": f["slug"], "east_m": r_(e, 1), "north_m": r_(n, 1), "up_m": r_(u, 2),
               "read_from": _ground_from(sheets, e, n), "ground_m": round(h, 2), "poses_ground_m": f["ground_m"],
               "difference_m": r_(h - f["ground_m"], 2)}
        if "enu" in f:
            q = f["enu"]
            row["minus_poses_enu_m"] = [r_(e - q["east_m"], 1), r_(n - q["north_m"], 1), r_(u - q["ground_up_m"], 2)]
        rows.append(row)
    worst = max(rows, key=lambda r: abs(r["difference_m"]))
    out = {"_readme": ("Where each photograph was taken as poses.json solves it (lat, lon), carried into the frame and the "
                       "ground read there from the sheets (the first of ground.precedence that covers it, bilinear), as a "
                       "height above sea level, against the ground height that solve read from 3DEP (to 0.1 m). "
                       "minus_poses_enu_m: this east, north, up less poses.json's own `enu`."),
           "pass_m": PASS["frame_ground_m"], "max_abs_m": abs(worst["difference_m"]), "worst": worst["slug"],
           "passes": bool(abs(worst["difference_m"]) <= PASS["frame_ground_m"]), "spots": rows}
    cover = next((f for f in poses["frames"] if f["slug"] == COVER_LANDMARK["frame"]), None)
    if cover is not None and lm_doc is not None:
        c = next(r for r in rows if r["slug"] == cover["slug"])
        de, dn = lm_doc["east_m"] - c["east_m"], lm_doc["north_m"] - c["north_m"]
        s, az = _vincenty(cover["lat"], cover["lon"], lm_doc["top"]["lat"], lm_doc["top"]["lon"])
        seen = next((q for q in cover.get("peaks", []) if q.get("qid") == lm_doc["qid"]), None)
        out["cover_to_landmark"] = {
            "_readme": ("From the cover photograph's spot to the landmark's top: in the frame (horizontal distance, azimuth "
                        "from the frame's north), on WGS84 by Vincenty's formula (geodesic distance, azimuth at the spot), "
                        "and as poses.json's solve states it."),
            "landmark": lm_doc["name"], "frame_distance_m": round(math.hypot(de, dn), 1),
            "frame_azimuth_deg": round(math.degrees(math.atan2(de, dn)) % 360, 3),
            "wgs84_distance_m": round(s, 1), "wgs84_azimuth_deg": round(az, 3),
            "poses": None if seen is None else {"bearing_deg": seen["bearing_deg"], "distance_km": seen["distance_km"],
                                                "lat": seen["lat"], "lon": seen["lon"], "dem_m": seen["dem_m"]},
            "same_top_as_poses": None if seen is None else bool(
                abs(seen["lat"] - lm_doc["top"]["lat"]) < 2e-6 and abs(seen["lon"] - lm_doc["top"]["lon"]) < 2e-6
                and abs(seen["dem_m"] - lm_doc["top"]["dem_m"]) < 0.06)}
    return out


def peaks_in_frame(frame: Frame, sheets, old):
    """Each peak of the older record in the frame, from range-h, and the three comparisons of check a."""
    rh = sheets["range_h"]
    vlat, vlon = old["viewpoint"]["lat"], old["viewpoint"]["lon"]
    out = []
    for q in old["peaks"]:
        e, n, u_dem = (float(v) for v in frame.enu(q["lat"], q["lon"], q["dem_m"]))
        if not bool(rh.covers(e, n)):
            raise IslandError(f"{q['name']} is not on range-h")
        u = float(rh.sample(np.array(e), np.array(n)))
        az, el, d = (float(v) for v in _view(e, n, u))
        # the sheet's own top near the summit: the highest texel within three texels
        c, r = rh.cr(e, n)
        ci, ri = int(round(float(c))), int(round(float(r)))
        win = rh.a[ri - 3:ri + 4, ci - 3:ci + 4]
        wy, wx = np.unravel_index(int(np.argmax(win)), win.shape)
        te = rh.west + (ci - 3 + wx + 0.5) * rh.cell
        tn = rh.north - (ri - 3 + wy + 0.5) * rh.cell
        tu = float(win[wy, wx])
        iaz, iel, idist = _independent_view(frame, q["lat"], q["lon"], q["dem_m"])
        # the same reading in the older record's convention: its sphere, its distance, its angle
        la, lo, h = (float(v) for v in frame.geodetic(e, n, u))
        s_brg = sk._bearing(vlat, vlon, la, lo)
        s_ang = float(wr.angle_deg(h, old["viewpoint"]["eye_m"], sk._distance(vlat, vlon, la, lo)))
        out.append({
            "name": q["name"], "qid": q["qid"], "height_m": q["height_m"], "height_ft": q["height_ft"],
            "lat": q["lat"], "lon": q["lon"], "dem_m": q["dem_m"],
            "east_m": round(e, 2), "north_m": round(n, 2), "up_m": round(u, 2),
            "up_of_dem_post_m": round(u_dem, 2),
            "sheet_top": {"east_m": round(te, 1), "north_m": round(tn, 1), "up_m": round(tu, 2),
                          "from_summit_m": round(math.hypot(te - e, tn - n), 1)},
            "azimuth_deg": round(az, 4), "elevation_deg": round(el, 4), "distance_m": round(d, 1),
            "old_record": {"bearing_deg": q["bearing_deg"], "angle_deg": q["angle_deg"]},
            "_d": {"literal": (az - q["bearing_deg"], el - q["angle_deg"]),
                   "wgs84": (az - iaz, el - iel), "wgs84_distance_m": d - idist,
                   "old_convention": (s_brg - q["bearing_deg"], s_ang - q["angle_deg"])},
        })
    return out


def skyline(sheets, az_deg, r_from=400.0, r_to=36000.0, step=5.0):
    """The highest apparent elevation angle of the sheets' ground along each azimuth from the eye, and where."""
    sh = sheets["slab_h"]
    az = np.radians(np.asarray(az_deg, dtype=np.float64))
    r = np.arange(r_from, r_to + step, step)
    e = r[:, None] * np.sin(az)[None, :]
    n = r[:, None] * np.cos(az)[None, :]
    u = _ground_up(sheets, e, n)
    ang = np.degrees(np.arctan2(u - EYE_M + K_REFRACTION * r[:, None] ** 2 / (2 * R_EARTH), r[:, None]))
    ang = np.where(sh.covers(e, n), ang, -90.0)
    top = np.argmax(ang, axis=0)
    cols = np.arange(len(az))
    return ang[top, cols], e[top, cols], n[top, cols], u[top, cols]


def run_checks(frame: Frame, sheets, old, pk):
    """Checks a and b, the overlap of each 10 m height sheet with slab-h, and which way round the sheets are."""
    rh_cell = sheets["range_h"].cell

    def worst(key, i):
        return round(max(abs(q["_d"][key][i]) for q in pk), 4)

    def worst_name(key, i):
        return max(pk, key=lambda q: abs(q["_d"][key][i]))["name"]

    a = {
        "_readme": ("Each peak of the older record from an eye 1.7 m over the gate, read from range-h at the summit's "
                    "east and north (bilinear), refraction as 0.13 d^2 / (2 * 6371000) m; differences in degrees, the "
                    "largest of the peaks. `literal` is against the older record's bearing and angle as they stand; "
                    "`wgs84` against the same summits (lat, lon, dem_m) recomputed on the ellipsoid by Vincenty's formula; "
                    "`old_convention` carries the sheet's reading into the older record's sphere."),
        "peaks": len(pk), "pass_deg": PASS["peak_deg"],
        "literal": {"bearing_max_abs": worst("literal", 0), "bearing_worst": worst_name("literal", 0),
                    "angle_max_abs": worst("literal", 1), "angle_worst": worst_name("literal", 1)},
        "wgs84": {"azimuth_max_abs": worst("wgs84", 0), "elevation_max_abs": worst("wgs84", 1),
                  "elevation_worst": worst_name("wgs84", 1),
                  "distance_max_abs_m": round(max(abs(q["_d"]["wgs84_distance_m"]) for q in pk), 5)},
        "old_convention": {"bearing_max_abs": worst("old_convention", 0), "angle_max_abs": worst("old_convention", 1),
                           "angle_worst": worst_name("old_convention", 1)},
        "sheet_top_from_summit_max_m": max(q["sheet_top"]["from_summit_m"] for q in pk),
        "sheet_top_from_summit_median_m": float(np.median([q["sheet_top"]["from_summit_m"] for q in pk])),
        "sheet_top_over_one_texel": {q["name"]: q["sheet_top"]["from_summit_m"] for q in pk
                                     if q["sheet_top"]["from_summit_m"] > 1.5 * rh_cell},
        "summit_lowered_max_m": round(max(q["up_of_dem_post_m"] - q["up_m"] for q in pk), 2),
    }
    a["literal"]["passes"] = bool(a["literal"]["bearing_max_abs"] <= PASS["peak_deg"] and a["literal"]["angle_max_abs"] <= PASS["peak_deg"])
    a["wgs84"]["passes"] = bool(a["wgs84"]["azimuth_max_abs"] <= PASS["peak_deg"] and a["wgs84"]["elevation_max_abs"] <= PASS["peak_deg"])
    a["old_convention"]["passes"] = bool(a["old_convention"]["bearing_max_abs"] <= PASS["peak_deg"]
                                         and a["old_convention"]["angle_max_abs"] <= PASS["peak_deg"])

    # b: the skyline
    az = SKY_FROM + np.arange(int(round((SKY_TO - SKY_FROM) / SKY_STEP)) + 1) * SKY_STEP
    ang, se, sn, su = skyline(sheets, az)
    pc = old["panorama"]
    old_alt = np.array(old["skyline"]["alt"]) / 1000.0
    old_at = lambda b: np.interp((b - pc["bearing_from"]) / pc["step_deg"] - 0.5, np.arange(len(old_alt)), old_alt)
    lit = ang - old_at(az)
    vlat, vlon = old["viewpoint"]["lat"], old["viewpoint"]["lon"]
    la, lo, h = frame.geodetic(se, sn, su)
    brg = np.array([sk._bearing(vlat, vlon, float(x), float(y)) for x, y in zip(la, lo)])
    dist = np.array([sk._distance(vlat, vlon, float(x), float(y)) for x, y in zip(la, lo)])
    conv = wr.angle_deg(h, old["viewpoint"]["eye_m"], dist) - old_at(brg)
    on_slab = ~sheets["range_h"].covers(se, sn)

    def stats(d):
        k = int(np.argmax(np.abs(d)))
        return {"median_abs": round(float(np.median(np.abs(d))), 4), "mean": round(float(d.mean()), 4),
                "max_abs": round(float(np.abs(d).max()), 4), "max_at_azimuth": round(float(az[k]), 1),
                "over_0.05": int((np.abs(d) > PASS["skyline_max_deg"]).sum()),
                "passes": bool(np.median(np.abs(d)) <= PASS["skyline_median_deg"] and np.abs(d).max() <= PASS["skyline_max_deg"])}

    through = ("near-h where it covers, then range-h where it covers, and slab-h" if "near_h" in sheets
               else "range-h where it covers and slab-h")
    b = {
        "_readme": (f"The skyline from the same eye, rays marched 5 m a step through {through} "
                    "elsewhere, azimuths 246 to 291 every 0.1, against the older record's skyline; degrees. `literal`: "
                    "this frame's azimuth read as that record's bearing. `old_convention`: each skyline point carried to "
                    "latitude, longitude and height and seen as that record sees it (its spherical bearing and distance, "
                    "its angle), against that record at that bearing."),
        "azimuths": len(az), "pass_median_deg": PASS["skyline_median_deg"], "pass_max_deg": PASS["skyline_max_deg"],
        "literal": stats(lit), "old_convention": stats(conv),
        "skyline_ground_west_of_range_h": {
            "_readme": "Azimuths whose skyline is ground beyond range-h's west edge, read from slab-h's 30 m texels.",
            "count": int(on_slab.sum()), "azimuths": [round(float(v), 1) for v in az[on_slab]],
            "east_m_from_to": [round(float(se[on_slab].min())), round(float(se[on_slab].max()))] if on_slab.any() else None,
            "old_convention_max_abs": round(float(np.abs(conv[on_slab]).max()), 4) if on_slab.any() else None,
            "old_convention_max_abs_elsewhere": round(float(np.abs(conv[~on_slab]).max()), 4)},
        "worst_old_convention": {
            "columns": ["azimuth_deg", "difference_deg", "skyline_distance_m", "ground_read_from_slab_h"],
            "rows": [[round(float(az[k]), 1), round(float(conv[k]), 4), int(round(float(np.hypot(se[k], sn[k])))), bool(on_slab[k])]
                     for k in np.argsort(-np.abs(conv))[:12]]},
    }

    # the overlap of the height sheets: each 10 m sheet averaged down to slab-h's texels, and the step at its edges
    # (range-h runs the slab's whole height, so only its east and west edges are met inside the slab)
    rh, sh = sheets["range_h"], sheets["slab_h"]
    overlap = _overlap(rh, sh, "range-h", ("east_edge", "west_edge"))

    # which way round: the Grand Teton south of Mount Moran, both west of the gate, in the sheet's own rows and columns
    byname = {q["name"]: q for q in pk}
    gt, mm = byname["Grand Teton"], byname["Mount Moran"]
    row = lambda q: (rh.north - q["sheet_top"]["north_m"]) / rh.cell - 0.5
    col = lambda q: (q["sheet_top"]["east_m"] - rh.west) / rh.cell - 0.5
    orient = {"grand_teton_col_row": [int(round(col(gt))), int(round(row(gt)))],
              "mount_moran_col_row": [int(round(col(mm))), int(round(row(mm)))],
              "grand_south_of_moran": bool(row(gt) > row(mm) and gt["north_m"] < mm["north_m"]),
              "both_west_of_gate": bool(gt["east_m"] < 0 and mm["east_m"] < 0),
              "highest_texel_of_range_h_is_the_grand": bool(abs(float(rh.a.max()) - gt["sheet_top"]["up_m"]) < 0.05)}
    out = {"a_peaks": a, "b_skyline": b, "overlap": overlap, "orientation": orient}
    if "near_h" in sheets:
        out["overlap_near"] = _overlap(sheets["near_h"], sh, "near-h", ("east_edge", "west_edge", "north_edge", "south_edge"))
    return out, (az, ang, se, sn)


def _overlap(fine: Sheet, sh: Sheet, name, edge_names):
    """A 10 m height sheet against slab-h: the sheet averaged down to the slab-h texels it wholly covers, and the
    step a reader meets where the sheet ends (its edge texels against slab-h read bilinearly at the same points)."""
    k = int(round(sh.cell / fine.cell))
    c_first = int(math.ceil((fine.west - sh.west) / sh.cell - 1e-9))
    c_last = int(math.floor((fine.east - sh.west) / sh.cell + 1e-9))
    r_first = int(math.ceil((sh.north - fine.north) / sh.cell - 1e-9))
    r_last = min(int(math.floor((sh.north - fine.south) / sh.cell + 1e-9)), sh.h)
    j = int(round((sh.west + c_first * sh.cell - fine.west) / fine.cell))
    i = int(round((fine.north - (sh.north - r_first * sh.cell)) / fine.cell))
    block = fine.a[i:i + (r_last - r_first) * k, j:j + (c_last - c_first) * k]
    mean = block.reshape(r_last - r_first, k, c_last - c_first, k).mean(axis=(1, 3))
    diff = mean - sh.a[r_first:r_last, c_first:c_last]
    nn = fine.north - (np.arange(fine.h) + 0.5) * fine.cell
    ee = fine.west + (np.arange(fine.w) + 0.5) * fine.cell
    edges = {}
    for edge in edge_names:
        if edge in ("east_edge", "west_edge"):
            col = fine.w - 1 if edge == "east_edge" else 0
            at = np.full(fine.h, fine.west + (col + 0.5) * fine.cell)
            dd = fine.a[:, col] - sh.sample(at, nn)
            where = {"east_m": float(at[0])}
        else:
            row = 0 if edge == "north_edge" else fine.h - 1
            at = np.full(fine.w, fine.north - (row + 0.5) * fine.cell)
            dd = fine.a[row, :] - sh.sample(ee, at)
            where = {"north_m": float(at[0])}
        edges[edge] = {**where, "rms_m": round(float(np.sqrt((dd * dd).mean())), 2),
                       "max_abs_m": round(float(np.abs(dd).max()), 2)}
    return {"_readme": (f"{name} averaged down to slab-h's texels against slab-h, metres; then, where {name} ends, its "
                        "edge texels against slab-h read bilinearly at the same points (the step a reader must blend)."),
            "texels": int(diff.size), "rms_m": round(float(np.sqrt((diff * diff).mean())), 4),
            "max_abs_m": round(float(np.abs(diff).max()), 4), **edges}


# --- the sun, the wind -----------------------------------------------------------------------


def _sun(frame: Frame, local_iso):
    t = datetime.fromisoformat(local_iso)
    az, alt, alt_true, rad = wr.sun_at(frame.lat0, frame.lon0, frame.h0, t.astimezone(timezone.utc))
    a, b = math.radians(az), math.radians(alt)
    return {"local": local_iso, "utc": t.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "azimuth_deg": round(az, 4), "altitude_apparent_deg": round(alt, 4), "altitude_true_deg": round(alt_true, 4),
            "radius_deg": round(rad, 4),
            "toward_sun_enu": [round(math.sin(a) * math.cos(b), 6), round(math.cos(a) * math.cos(b), 6), round(math.sin(b), 6)]}


def sun_block(frame: Frame):
    t0, t1, step = datetime.fromisoformat(SUN_TABLE[0]), datetime.fromisoformat(SUN_TABLE[1]), SUN_TABLE[2]
    rows = []
    t = t0
    while t <= t1:
        s = _sun(frame, t.isoformat())
        rows.append([t.strftime("%H:%M"), s["azimuth_deg"], s["altitude_apparent_deg"], *s["toward_sun_enu"]])
        t += timedelta(minutes=step)
    return {
        "_readme": ("The sun's centre from the gate: azimuth from true north through east, altitude raised by refraction "
                    f"for air at {wr.SITE_KPA} kPa and {wr.SITE_TEMP_C:g} C (wyoming_range.sun_at, astronomy-engine); "
                    "toward_sun_enu is the unit vector from the gate to the sun at the apparent altitude."),
        **{k: _sun(frame, v) for k, v in SUN_INSTANTS.items()},
        "table": {"date": t0.strftime("%Y-%m-%d"), "utc_offset": "-06:00",
                  "columns": ["local", "azimuth_deg", "altitude_apparent_deg", "east", "north", "up"], "rows": rows},
    }


def wind_block():
    w = json.loads(WEATHER.read_text(encoding="utf-8"))
    by_t = {h["t"]: h for h in w["hours"]}

    def vec(h):  # the velocity it blows toward, km/h, east and north
        d = math.radians(h["windDir"])
        return -math.sin(d) * h["windKph"], -math.cos(d) * h["windKph"]

    def row(t, ve, vn, cloud, temp):
        kph = math.hypot(ve, vn)
        return {"local": t, "speed_kph": round(kph, 2), "speed_ms": round(kph / 3.6, 3),
                "from_deg": round(math.degrees(math.atan2(-ve, -vn)) % 360, 1),
                "toward_enu": [round(ve / kph, 6), round(vn / kph, 6), 0.0],
                "cloud": {k: round(v, 4) for k, v in cloud.items()}, "temp_c": round(temp, 1)}

    def cloud(h):
        return {"total": h["cloud"] / 100, "low": h["cloudLow"] / 100, "mid": h["cloudMid"] / 100, "high": h["cloudHigh"] / 100}

    try:
        a, b = by_t[WIND_ROWS[0]], by_t[WIND_ROWS[1]]
    except KeyError as e:
        raise IslandError(f"{WEATHER.name} holds no row {e}") from None
    f = WIND_BLEND[1]
    (ae, an), (be, bn) = vec(a), vec(b)
    ca, cb = cloud(a), cloud(b)
    return {
        "_readme": ("Modelled, not measured: ERA5 through Open-Meteo at the gate's grid cell, wind at 10 m. from_deg is the "
                    "direction it comes from; toward_enu the unit vector it blows toward. The blend is linear in the wind's "
                    "east and north components and in each cloud fraction (0 to 1)."),
        "kind": w.get("kind"), "model": w.get("model"),
        "at_1500": row(WIND_ROWS[0], ae, an, ca, a["tempC"]),
        "at_1600": row(WIND_ROWS[1], be, bn, cb, b["tempC"]),
        "at_1545": row(WIND_BLEND[0], ae + (be - ae) * f, an + (bn - an) * f,
                       {k: ca[k] + (cb[k] - ca[k]) * f for k in ca}, a["tempC"] + (b["tempC"] - a["tempC"]) * f),
    }, w["source"]


# --- the record ------------------------------------------------------------------------------


def _dumps(o, ind=0):
    """JSON with one-space indents; a list of scalars on one line, a list of such lists a row a line, and a
    short dict of scalars on one line."""
    pad = " " * ind
    scalar = lambda v: not isinstance(v, (dict, list))
    if isinstance(o, dict):
        if not o:
            return "{}"
        if all(scalar(v) for v in o.values()):
            line = json.dumps(o, ensure_ascii=False)
            if len(line) <= 110:
                return line
        return "{\n" + ",\n".join(f"{pad} {json.dumps(k, ensure_ascii=False)}: {_dumps(v, ind + 1)}" for k, v in o.items()) + "\n" + pad + "}"
    if isinstance(o, list):
        if all(scalar(v) for v in o):
            return json.dumps(o, ensure_ascii=False)
        if all(isinstance(v, list) and all(scalar(x) for x in v) for v in o):
            return "[\n" + ",\n".join(f"{pad} {json.dumps(v, ensure_ascii=False)}" for v in o) + "\n" + pad + "]"
        return "[\n" + ",\n".join(f"{pad} {_dumps(v, ind + 1)}" for v in o) + "\n" + pad + "]"
    return json.dumps(o, ensure_ascii=False)


def _sheet_doc(key, sheet: Sheet, data: bytes, extra):
    c = sheet.centres()
    return {
        "file": FILES[key], "url": URL_BASE + FILES[key], "bytes": len(data), "sha256": terrain.sha256_bytes(data),
        "width": sheet.w, "height": sheet.h, "metres_per_texel": sheet.cell,
        "edges": {"west": sheet.west, "east": sheet.east, "north": sheet.north, "south": sheet.south},
        "centres": c,
        **extra,
    }


def build(cfg, sheets_dir=SHEETS_DIR, record_path=RECORD, log=print):
    old = json.loads(OLD_RECORD.read_text(encoding="utf-8"))
    if round(GATE["lat"], 5) != old["viewpoint"]["lat"] or round(GATE["lon"], 5) != old["viewpoint"]["lon"]:
        raise IslandError("the gate here is not the viewpoint of _wyoming-range.json")
    b = bake(cfg, log)
    frame = b["frame"]

    # the files, and each one decoded again against what was packed (check c)
    pngs, sheets, decode = {}, {}, {}
    for key, arr in b["arrays"].items():
        pngs[key] = _png(arr)
        back = _unpng(pngs[key])
        if not np.array_equal(back, arr):
            raise IslandError(f"{FILES[key]} did not come back exact")
        west, north, cell = b["grids"][key]
        if key in b["floats"]:
            u = unpack16(back)
            err = float(np.abs(u - b["floats"][key]).max())
            if err > U_STEP:
                raise IslandError(f"{FILES[key]}: decoded heights are {err} m from the floats, over one step")
            decode[key] = {"max_abs_m": round(err, 5), "step_m": U_STEP, "within_one_step": True}
            sheets[key] = Sheet(u, west, north, cell)
        else:
            decode[key] = {"exact": True}
            sheets[key] = Sheet(back, west, north, cell)
        log(f"island: {FILES[key]} {arr.shape[1]} x {arr.shape[0]}, {len(pngs[key])} bytes")
    decode["_readme"] = ("Each PNG decoded again: the height sheets against the float array that was packed (metres; half a "
                         "step is the most rounding can leave), the 8-bit sheets byte for byte.")

    pk = peaks_in_frame(frame, sheets, old)
    landmark = landmark_in_frame(frame, sheets, b["landmark"])
    checks, _ = run_checks(frame, sheets, old, pk)
    checks = {"a_peaks": checks["a_peaks"], "b_skyline": checks["b_skyline"], "c_decode": decode,
              "overlap": checks["overlap"], "overlap_near": checks["overlap_near"], "orientation": checks["orientation"],
              "registration": registration(b["dem"], frame, sheets["range_h"]),
              "registration_near": registration(b["dem_near"], frame, sheets["near_h"], name="near-h"),
              # through the frame as the record states it (the origin's height to the millimetre), as `check` repeats it
              "frames": frames_on_ground(Frame(frame.lat0, frame.lon0, round(frame.h0, 3)), sheets, b["poses"], landmark),
              "snow_at_named_glaciers": named_glaciers(b["dem"], frame, b["osm"], sheets["range_snow"]),
              "solve_worst_miss_mm": round(b["miss_m"] * 1000, 5),
              "still_water": {"_readme": ("The DEM's height under WorldCover's permanent water, the four decimetres that hold "
                                          "the most texels: a lake is one height."), "levels": b["lakes"]}}
    peaks_doc = [{k: v for k, v in q.items() if k != "_d"} for q in pk]

    packing = (f"16 bits in an 8-bit RGB PNG: v = R * 256 + G (B is 0); up = u_min + v * step_m = u_min + v / 65535 * "
               f"(u_max - u_min). In a shader with r, g in 0..1: up = u_min + (r * 65280.0 + g * 255.0) * step_m. Load "
               f"without colour conversion or premultiplied alpha; linear filtering of R and G separately is exact.")
    h_extra = {"holds": "up, metres", "packing": packing, "u_min": U_MIN, "u_max": U_MAX, "step_m": U_STEP}
    legend = {str(c): COVER_CLASSES[c] for c in sorted(b["cover_shares"])}
    sheet_docs = {
        "range_h": _sheet_doc("range_h", sheets["range_h"], pngs["range_h"], {
            **h_extra, "sampling": "3DEP sampled bicubically (Catmull-Rom) at each texel centre's own ground"}),
        "slab_h": _sheet_doc("slab_h", sheets["slab_h"], pngs["slab_h"], {
            **h_extra, "sampling": "the mean of the 3 x 3 texels of the 10 m grid each texel covers (range-h's own values where they overlap)",
            "_readme": "37,000 m is not a multiple of 30: the last row runs 20 m past the slab's south edge (to north -19,020)."}),
        "near_h": _sheet_doc("near_h", sheets["near_h"], pngs["near_h"], {
            **h_extra, "sampling": "3DEP sampled bicubically (Catmull-Rom) at each texel centre's own ground"}),
        "range_snow": _sheet_doc("range_snow", sheets["range_snow"], pngs["range_snow"], {
            "holds": "snow, 0..1 as v / 255: the mapped glaciers and snowfields and the modelled late snow",
            "packing": "8-bit grey", "grid": "range_h's",
            "_readme": ("wyoming_range._fields on the DEM's cells (mapped ice at 0.55 to 1 by height, modelled late snow times "
                        f"{wr.MODEL_SNOW}), read bilinearly at each texel's ground. Outlines as mapped, not their extent in August 2025.")}),
        "slab_cover": _sheet_doc("slab_cover", sheets["slab_cover"], pngs["slab_cover"], {
            "holds": "land cover class: the grey value is the WorldCover code itself", "packing": "8-bit grey; read with nearest filtering",
            "grid": "slab_h's extent at 10 m (three texels to each of slab_h's)", "classes": legend,
            "share": {str(c): round(s, 4) for c, s in sorted(b["cover_shares"].items())},
            "_readme": ("ESA WorldCover 2021 at 10 m, nearest neighbour at each texel's ground. The year is 2021, the season its own. "
                        "It calls the sage flat grassland (30); shrubland (20) is almost absent from the slab.")}),
    }

    older_err = 0.0
    for q in pk:
        t = math.radians(q["old_record"]["bearing_deg"])
        carried = math.degrees(math.atan2(math.sin(t) * b["level"]["r_east_m"], math.cos(t) * b["level"]["r_north_m"])) % 360
        older_err = max(older_err, abs(q["azimuth_deg"] - carried))
    older_err = round(older_err, 4)
    sun = sun_block(frame)
    wind, wsource = wind_block()
    u = cfg["usgs"]
    dm, wm, osm = b["dem_meta"], b["worldcover_meta"], b["osm"]
    doc = {
        "$comment": "Written by pipeline/wyoming_island.py build; do not edit by hand.",
        "island": "wyoming",
        "frame": {
            "_readme": ("East, north, up at the ranch gate, metres, right-handed; the origin is the ground at the gate. Every "
                        "position went through Earth-centred coordinates on WGS84, so the Earth's curvature is already in up: "
                        "add no curvature term. Refraction is not in it. For three.js (y up): x = east, y = up, z = -north."),
            "axes": ["east", "north", "up"], "units": "metres", "handedness": "right",
            "origin": {"lat": frame.lat0, "lon": frame.lon0, "height_m": round(frame.h0, 3),
                       "height_from": "USGS 3DEP at the gate (bicubic), NAVD88, taken as ellipsoidal"},
            "ellipsoid": {"name": "WGS84", "a_m": WGS84_A, "inverse_flattening": 298.257223563},
            "curvature": "included", "refraction": "not included",
            "refraction_used_by_checks": {"k": K_REFRACTION, "r_earth_m": R_EARTH, "apparent_lift_m": "k * d^2 / (2 * r_earth_m)"},
            "texel": ("col i, row j of a sheet: east = edges.west + (i + 0.5) * metres_per_texel, north = edges.north - "
                      "(j + 0.5) * metres_per_texel; uv = ((east - edges.west) / (edges.east - edges.west), (edges.north - north) "
                      "/ (edges.north - edges.south)) with v down from the north edge. A texel holds the ground whose east and "
                      "north are its centre (straight down the gate's up axis, not a map projection)."),
            "level_surface": {
                "_readme": ("A level surface (a lake, a cloud base, a snow line) is not a plane here. Height above sea level h "
                            "and up are tied by: up = (h - origin.height_m) - north^2 / (2 * r_north_m) - east^2 / (2 * r_east_m), "
                            "to within max_error_m over the slab's ground. Draw still water from this (the lakes' heights are in "
                            "checks.still_water): where the DEM is flat the sheets' 0.04 m steps are the only relief."),
                "r_north_m": round(b["level"]["r_north_m"], 1), "r_east_m": round(b["level"]["r_east_m"], 1),
                "max_error_m": round(b["level"]["max_error_m"], 3)},
            "older_record": {
                "_readme": ("site/src/pages/lab/_wyoming-range.json is not in this frame: its bearings are great-circle bearings "
                            "on a sphere. This frame's azimuth minus that bearing runs +0.08 degree (Static Peak) to -0.10 "
                            "(Ranger Peak), zero due west; its angles stand up to 0.018 degree higher. Each peak below carries "
                            "both. A bearing b of that record is carried here by bearing_to_azimuth, to within max_error_deg "
                            "over the peaks."),
                "bearing_to_azimuth": "atan2(sin(b) * level_surface.r_east_m, cos(b) * level_surface.r_north_m)",
                "max_error_deg": older_err},
        },
        "sheets": sheet_docs,
        "ground": {
            "_readme": ("The ground at a point is read from the first sheet of `precedence` that covers it (covers: bilinear "
                        "sampling stands on four of that sheet's own texels, that is, the point lies within its `centres`); "
                        "slab_h covers the whole slab. near_h and range_h do not overlap. Where a 10 m sheet ends, the 30 m "
                        "mean beside it stands off by the steps in checks.overlap (range_h) and checks.overlap_near (near_h)."),
            "precedence": list(GROUND_ORDER)},
        "gate": {"label": GATE["label"], "lat": frame.lat0, "lon": frame.lon0, "height_m": round(frame.h0, 3),
                 "east_m": 0.0, "north_m": 0.0, "up_m": 0.0, "eye_above_ground_m": EYE_M,
                 "slab_h_reads_m": round(float(sheets["slab_h"].sample(np.array(0.0), np.array(0.0))), 2),
                 "near_h_reads_m": round(float(sheets["near_h"].sample(np.array(0.0), np.array(0.0))), 2)},
        "peaks": {
            "_readme": ("The older record's peaks (Wikidata's names and heights; lat, lon: the highest 3DEP post at the summit). "
                        "east_m, north_m: that post in the frame; up_m: range-h read there (bilinear); up_of_dem_post_m: the "
                        "post itself; sheet_top: range-h's highest texel within three texels. azimuth_deg, elevation_deg: from "
                        "the eye 1.7 m over the gate, with the checks' refraction. cover_landmark is not on the range "
                        "and not in the list: see its own note."),
            "list": peaks_doc,
            "cover_landmark": landmark},
        "sun": sun,
        "wind": wind,
        "sources": {
            "dem": {"name": u["dataset"], "use": "range-h, near-h, slab-h, the gate's height, the snow model",
                    "tile": dm["tile"], "url": dm["url"], "sha256": dm["sha256"], "bytes": dm["bytes"],
                    "last_modified": dm.get("last_modified"), "fetched_at": dm["fetched_at"], "licence": u["licence"],
                    "licence_url": u["licence_url"], "surface": u["surface"], "vertical_datum": u["vertical_datum"],
                    "horizontal_datum": u["horizontal_datum"], "resolution": "1/3 arc-second, about 10 m"},
            "glaciers": {"name": "OpenStreetMap", "use": "glacier and snowfield outlines in range-snow", "url": osm["url"],
                         "query": osm["query"], "sha256": osm["sha256"], "fetched_at": osm["fetched_at"],
                         "timestamp_osm_base": osm.get("osm3s", {}).get("timestamp_osm_base"), "outlines": b["glaciers"]["outlines"],
                         "named": b["glaciers"]["names"], "licence": osm["licence"], "licence_url": osm["licence_url"],
                         "notice": osm["notice"]},
            "land_cover": {"name": WORLDCOVER["dataset"], "use": "slab-cover", "tile": wm["tile"], "url": wm["url"],
                           "sha256": wm["sha256"], "bytes": wm["bytes"], "last_modified": wm.get("last_modified"),
                           "fetched_at": wm["fetched_at"], "licence": wm["licence"], "licence_url": wm["licence_url"],
                           "notice": wm["notice"], "doi": wm["doi"]},
            "peaks": {"name": "Wikidata", "use": ("peak names, coordinates and heights, by way of _wyoming-range.json; the "
                                                  "cover landmark's name and coordinate, by way of poses.json's summits"),
                      "licence": terrain.WIKIDATA["licence"], "licence_url": terrain.WIKIDATA["licence_url"]},
            "weather": {"name": wsource["name"], "use": "wind and cloud", "url": wsource["url"], "sha256": wsource["sha256"],
                        "fetched_at": wsource["fetched"], "licence": wsource["licence"], "licence_url": wsource["licenceUrl"],
                        "notice": wsource["notice"]},
            "sun": {"name": "astronomy-engine 2.1.19 (Don Cross), MIT licence", "use": "the sun's place"},
        },
        "checks": checks,
    }
    text = _dumps(doc) + "\n"
    json.loads(text)
    for key, data in pngs.items():
        _write(Path(sheets_dir) / FILES[key], data, log)
    _write(Path(record_path), text.encode("utf-8"), log)
    total = sum(len(d) for d in pngs.values())
    log(f"island: the {len(pngs)} sheets are {total} bytes together")
    _report(doc, log)
    return doc


def _write(path: Path, data: bytes, log):
    if path.is_file() and path.read_bytes() == data:
        log(f"island: {path.name} unchanged")
        return
    terrain._atomic_write_bytes(path, data)
    log(f"island: {path.name} written ({len(data)} bytes)")


def _report(doc, log):
    c = doc["checks"]
    a, b = c["a_peaks"], c["b_skyline"]
    log(f"check a ({a['peaks']} peaks, pass {a['pass_deg']} deg): literal bearing {a['literal']['bearing_max_abs']} "
        f"({a['literal']['bearing_worst']}), angle {a['literal']['angle_max_abs']} ({a['literal']['angle_worst']}): "
        f"{'pass' if a['literal']['passes'] else 'FAIL'}")
    log(f"check a against WGS84 by Vincenty: azimuth {a['wgs84']['azimuth_max_abs']}, elevation {a['wgs84']['elevation_max_abs']} "
        f"({a['wgs84']['elevation_worst']}), distance {a['wgs84']['distance_max_abs_m']} m: {'pass' if a['wgs84']['passes'] else 'FAIL'}")
    log(f"check a in the older record's convention: bearing {a['old_convention']['bearing_max_abs']}, angle "
        f"{a['old_convention']['angle_max_abs']} ({a['old_convention']['angle_worst']}): {'pass' if a['old_convention']['passes'] else 'FAIL'}")
    log(f"check a: sheet top within {a['sheet_top_from_summit_max_m']} m of every summit; summits lowered by up to {a['summit_lowered_max_m']} m")
    for k in ("literal", "old_convention"):
        s = b[k]
        log(f"check b {k}: median abs {s['median_abs']}, mean {s['mean']}, max {s['max_abs']} at {s['max_at_azimuth']}, "
            f"{s['over_0.05']} of {b['azimuths']} over 0.05: {'pass' if s['passes'] else 'FAIL'}")
    log(f"check b worst (azimuth, deg, distance m, on slab-h): {b['worst_old_convention']['rows']}")
    log(f"check c: {json.dumps({k: v for k, v in c['c_decode'].items() if k != '_readme'})}")
    o = c["overlap"]
    log(f"overlap: rms {o['rms_m']} m, max {o['max_abs_m']} m over {o['texels']} texels; east edge {o['east_edge']}; west edge {o['west_edge']}")
    if "overlap_near" in c:
        o = c["overlap_near"]
        log(f"overlap, near-h: rms {o['rms_m']} m, max {o['max_abs_m']} m over {o['texels']} texels; "
            + "; ".join(f"{k.replace('_', ' ')} {o[k]}" for k in ("east_edge", "west_edge", "north_edge", "south_edge")))
    log(f"orientation: {json.dumps(c['orientation'])}")
    if "registration" in c:
        log(f"registration: {json.dumps({k: v for k, v in c['registration'].items() if k != '_readme'})}")
        log(f"snow at named glaciers: {json.dumps(c['snow_at_named_glaciers'])}")
    if "registration_near" in c:
        log(f"registration, near-h: {json.dumps({k: v for k, v in c['registration_near'].items() if k != '_readme'})}")
    if "frames" in c:
        f = c["frames"]
        log(f"frames (pass {f['pass_m']} m): the sheets' ground less the poses' at each spot: "
            + ", ".join(f"{r['slug']} {r['difference_m']:+.2f} ({r['read_from']})" for r in f["spots"])
            + f": {'pass' if f['passes'] else 'FAIL'}")
        if "cover_to_landmark" in f:
            t = f["cover_to_landmark"]
            log(f"frames: cover to {t['landmark']}: {t['frame_distance_m']} m at {t['frame_azimuth_deg']} in the frame, "
                f"{t['wgs84_distance_m']} m at {t['wgs84_azimuth_deg']} on WGS84; poses.json: {json.dumps(t['poses'])}; "
                f"the same top as poses: {t['same_top_as_poses']}")
    lm = doc.get("peaks", {}).get("cover_landmark")
    if lm:
        log(f"landmark: {lm['name']} east {lm['east_m']}, north {lm['north_m']}, up {lm['up_m']} from {lm['read_from']} "
            f"(the DEM's post {lm['up_of_dem_post_m']}; sheet top {lm['sheet_top']}); {lm['height_m']} m; from the gate "
            f"{lm['distance_m']} m at {lm['azimuth_deg']}, elevation {lm['elevation_deg']}")
    log(f"check a: sheet top over one texel from the summit: {a['sheet_top_over_one_texel']}")
    log(f"check b: azimuths whose skyline ground is west of range-h: {b['skyline_ground_west_of_range_h']}")
    log(f"solve: worst miss {c['solve_worst_miss_mm']} mm; still water: {json.dumps(c['still_water']['levels'])}")
    for k in SUN_INSTANTS:
        s = doc["sun"][k]
        log(f"sun {s['local']}: azimuth {s['azimuth_deg']}, apparent altitude {s['altitude_apparent_deg']}")
    w = doc["wind"]["at_1545"]
    log(f"wind 15:45: {w['speed_ms']} m/s ({w['speed_kph']} km/h) from {w['from_deg']}, toward {w['toward_enu']}; cloud {w['cloud']}")


# --- check, previews -------------------------------------------------------------------------


def hillshade(u, cell, az_deg=225.0, alt_deg=46.0):
    """Lambert shade of a sheet of `up` (row 0 north), lit from az_deg at alt_deg; 0..1."""
    gy, gx = np.gradient(u, cell)
    dzdx, dzdy = gx, -gy  # east positive, north positive
    norm = np.sqrt(1 + dzdx * dzdx + dzdy * dzdy)
    a, b = math.radians(az_deg), math.radians(alt_deg)
    return np.clip((-dzdx * math.sin(a) * math.cos(b) - dzdy * math.cos(a) * math.cos(b) + math.sin(b)) / norm, 0.0, 1.0)


def previews(rec, sheets, out: Path, log=print):
    from PIL import ImageDraw

    out.mkdir(parents=True, exist_ok=True)
    rh, sh, sn, cv = sheets["range_h"], sheets["slab_h"], sheets["range_snow"], sheets["slab_cover"]
    peaks = {q["name"]: q for q in rec["peaks"]["list"]}
    grey = lambda s: np.clip(np.rint(255 * s ** (1 / 1.6)), 0, 255).astype(np.uint8)

    def save(arr, name):
        Image.fromarray(arr).save(out / name)
        log(f"island: preview {out / name} ({arr.shape[1]} x {arr.shape[0]})")

    shade_r = hillshade(rh.a, rh.cell)
    gt = peaks["Grand Teton"]
    row = int(round((rh.north - gt["north_m"]) / rh.cell))
    r0 = max(0, min(rh.h - 1200, row - 600))
    save(grey(shade_r[r0:r0 + 1200]), "range-h-hillshade-grand.png")
    save(grey(shade_r), "range-h-hillshade-whole.png")

    # the slab and near-h under the rays photograph's sun: from the south-west, 49 degrees up
    nh, lm = sheets.get("near_h"), rec["peaks"].get("cover_landmark")
    shade_s = hillshade(sh.a, sh.cell, alt_deg=49.0)
    im = Image.fromarray(grey(shade_s)).convert("RGB")
    d = ImageDraw.Draw(im)
    marks = [("gate", 0.0, 0.0)] + [(n, peaks[n]["east_m"], peaks[n]["north_m"]) for n in ("Grand Teton", "Mount Moran")]
    if lm:
        marks.append((lm["name"], lm["east_m"], lm["north_m"]))
    for name, e, n in marks:
        x, y = (e - sh.west) / sh.cell, (sh.north - n) / sh.cell
        d.ellipse([x - 5, y - 5, x + 5, y + 5], outline=(255, 60, 40), width=2)
        d.text((x + 9, y - 6) if x + 100 < im.width else (x - 9 - d.textlength(name), y - 6), name, fill=(255, 60, 40))
    for s in (rh, nh):
        if s is not None:
            d.rectangle([(s.west - sh.west) / sh.cell, (sh.north - s.north) / sh.cell,
                         (s.east - sh.west) / sh.cell, (sh.north - s.south) / sh.cell], outline=(60, 160, 255))
    im.save(out / "slab-h-hillshade.png")
    log(f"island: preview {out / 'slab-h-hillshade.png'} ({im.width} x {im.height}; red: the gate, two peaks"
        f"{' and ' + lm['name'] if lm else ''}; blue: the 10 m sheets)")
    save(grey(shade_s), "slab-h-hillshade-plain.png")

    if nh is not None:
        shade_n = grey(hillshade(nh.a, nh.cell, alt_deg=49.0))
        save(shade_n, "near-h-hillshade-plain.png")
        im = Image.fromarray(shade_n).convert("RGB")
        d = ImageDraw.Draw(im)
        spots = [("gate", 0.0, 0.0)] if not POSES.is_file() else [
            (f["slug"], *(float(v) for v in Frame(rec["frame"]["origin"]["lat"], rec["frame"]["origin"]["lon"],
                                                  rec["frame"]["origin"]["height_m"]).enu(f["lat"], f["lon"], f["ground_m"])[:2]))
            for f in json.loads(POSES.read_text(encoding="utf-8"))["frames"]]
        pts = [(name, (e - nh.west) / nh.cell, (nh.north - n) / nh.cell) for name, e, n in spots]
        for i, (name, x, y) in enumerate(pts):
            d.ellipse([x - 5, y - 5, x + 5, y + 5], outline=(255, 60, 40), width=2)
            # a label to the right; of spots that stand together, the westernmost's goes to its left
            close = [px for j, (_, px, py) in enumerate(pts) if j != i and abs(x - px) < 60 and abs(y - py) < 20]
            d.text((x - 9 - d.textlength(name), y - 6) if close and x < min(close) else (x + 9, y - 6), name, fill=(255, 60, 40))
        im.save(out / "near-h-hillshade.png")
        log(f"island: preview {out / 'near-h-hillshade.png'} ({im.width} x {im.height}; red: where the photographs were taken)")

    s = sn.a.astype(np.float64) / 255.0
    base = grey(shade_r).astype(np.float64)
    over = np.stack([base * (1 - s) + 60 * s, base * (1 - s) + 200 * s, base * (1 - s) + 255 * s], axis=-1)
    over = np.clip(over, 0, 255).astype(np.uint8)
    save(over, "range-snow-over-hillshade.png")
    for name, half in (("Grand Teton", 300), ("Mount Moran", 300)):
        q = peaks[name]
        c = int(round((q["east_m"] - rh.west) / rh.cell))
        r = int(round((rh.north - q["north_m"]) / rh.cell))
        cc0, rr0 = max(0, min(rh.w - 2 * half, c - half)), max(0, min(rh.h - 2 * half, r - half))
        crop = Image.fromarray(over[rr0:rr0 + 2 * half, cc0:cc0 + 2 * half]).resize((4 * half, 4 * half), Image.NEAREST)
        dd = ImageDraw.Draw(crop)
        x, y = (c - cc0) * 2, (r - rr0) * 2
        dd.line([x - 8, y, x + 8, y], fill=(255, 60, 40), width=2)
        dd.line([x, y - 8, x, y + 8], fill=(255, 60, 40), width=2)
        dd.text((x + 10, y - 6), name, fill=(255, 60, 40))
        fn = f"range-snow-{name.split()[-1].lower()}.png"
        crop.save(out / fn)
        log(f"island: preview {out / fn} (6 km square at 5 m a pixel, the summit crossed)")

    lut = np.zeros((256, 3), dtype=np.uint8)
    for code, rgb in COVER_COLOURS.items():
        lut[code] = rgb
    save(lut[cv.a], "slab-cover-colour.png")
    k = int(round(sh.cell / cv.cell))
    save(lut[cv.a[k // 2::k, k // 2::k]], "slab-cover-colour-third.png")


def check(sheets_dir=SHEETS_DIR, record_path=RECORD, previews_dir=None, log=print):
    rec = json.loads(Path(record_path).read_text(encoding="utf-8"))
    old = json.loads(OLD_RECORD.read_text(encoding="utf-8"))
    sheets = load_sheets(rec, sheets_dir)
    o = rec["frame"]["origin"]
    frame = Frame(o["lat"], o["lon"], o["height_m"])
    pk = peaks_in_frame(frame, sheets, old)
    checks, _ = run_checks(frame, sheets, old, pk)
    # a record written before near-h has no landmark and no frames check, and none is made for it
    lm = rec["peaks"].get("cover_landmark")
    if lm is not None and POSES.is_file():
        checks["frames"] = frames_on_ground(frame, sheets, json.loads(POSES.read_text(encoding="utf-8")), lm)
    doc = {**rec, "checks": {**rec["checks"], **checks}}
    for key in checks:
        if json.loads(json.dumps(checks[key])) != rec["checks"].get(key):
            log(f"island: check {key} from the files on disk differs from the record's")
    _report(doc, log)
    if previews_dir:
        previews(rec, sheets, Path(previews_dir), log)
    return doc


def main(argv=None):
    ap = argparse.ArgumentParser(prog="pipeline.wyoming_island", description=__doc__.split("\n\n")[0])
    ap.add_argument("command", choices=["fetch", "build", "check"])
    ap.add_argument("--config", default=str(wr.CONFIG))
    ap.add_argument("--sheets", default=str(SHEETS_DIR), help="where the sheets are written (default: site/public/_islands/wyoming)")
    ap.add_argument("--record", default=str(RECORD), help="where the record is written")
    ap.add_argument("--previews", default=None, help="for `check`: a folder for pictures of the sheets to look at")
    a = ap.parse_args(argv)
    try:
        if a.command == "fetch":
            fetch()
        elif a.command == "build":
            build(json.loads(Path(a.config).read_text(encoding="utf-8")), Path(a.sheets), Path(a.record))
            # the height sheets as the site fetches them (height_sheet_pack.py: the same values, smaller on the wire)
            height_sheet_pack.pack_dir(Path(a.sheets), [FILES[k][:-4] for k in ("range_h", "slab_h", "near_h")])
        else:
            check(Path(a.sheets), Path(a.record), a.previews)
    except (IslandError, wr.RangeError, terrain.TerrainError) as e:
        print(f"island: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

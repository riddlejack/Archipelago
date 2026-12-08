"""The Wyoming room's range: the Tetons as they stand from the ranch gate, as a panoramic relief record.

CLI, not an enrich stage (the tiles are large and gitignored; the outputs are committed):

    PIPELINE_MODULE=pipeline.skyline pipeline/run.sh fetch --config pipeline/config/skyline-wyoming.json
        network: the Copernicus tiles round the viewpoint and each landmark's Wikidata entity
    PIPELINE_MODULE=pipeline.wyoming_range pipeline/run.sh fetch    network: the USGS 3DEP tile, OpenStreetMap's glaciers
    PIPELINE_MODULE=pipeline.wyoming_range pipeline/run.sh build    offline: writes the record
    PIPELINE_MODULE=pipeline.wyoming_range pipeline/run.sh sun 2025-08-10T19:45 ...   the sun at local instants
    PIPELINE_MODULE=pipeline.wyoming_range pipeline/run.sh stretch  offline: the land's colour rows and the tree line,
        from the room's own renditions (site/public/photos/); needs nothing fetched. See STRETCH below.
    PIPELINE_MODULE=pipeline.wyoming_range pipeline/run.sh fine     offline: the same record at the screen's own
        pixels, for the range as the room's fixed host (see FINE below); reads the record `build` wrote
    PIPELINE_MODULE=pipeline.wyoming_range pipeline/run.sh trees    offline: the fine tree line, in colour (see TREES)

Needs numpy (pipeline/requirements-register.txt pins it; requirements.txt does not).

Config: config/skyline-wyoming.json. The viewpoint is the phone's own GPS in the archive file it names (read
with exiftool, as skyline.py and records.py read theirs); no coordinate is typed.

What it writes, beside the lab page that draws it (site/src/pages/lab/):

* _wyoming-range-a.png and _wyoming-range-b.png: one texel per (bearing, elevation angle) of the western
  horizon, column 0 at `bearing_from`, row 0 at `angle_to` (the top). For each texel, the first ground a
  ray from the eye meets:
    a.R  distance, log-coded: 255 * ln(d / d_min) / ln(d_max / d_min)
    a.G  height above sea level: 255 * (z - z_min) / (z_max - z_min)
    a.B  openness: 128 + how far the ground stands above (or lies below) the mean of the ground round it
    b.R  the surface normal's east component, 255 * (e * 0.5 + 0.5)
    b.G  its north component (up is what is left: a height field's normal always points up)
    b.B  snow: 0..255, the mapped glaciers and snowfields (OpenStreetMap) and modelled late snow (see _snow)
  Texels above the skyline repeat the skyline's own texel for a few rows (so a filtered lookup at the edge
  reads ground, not sky) and are then 255, 0, 128 / 128, 128, 0. The edge itself is drawn from `skyline`.
* _wyoming-range.json: the method, the tiles with their hashes and dates, the licences, the view, the
  skyline (elevation angle and distance per column), the peaks, the minute the sun's disc meets and leaves
  the skyline on the configured date, and the eastern horizon as the range's faces see it (when first
  light reaches each height).

Method. Per bearing, a ray is marched outward from d_min to d_max in 5 m steps along the great circle; the
3DEP grid (1/3 arc-second, about 10 m) is sampled bilinearly; the elevation angle of the ground above an
eye 1.7 m over the DEM is atan((z - eye - d^2 (1 - k) / 2R) / d), curvature with standard refraction
k = 0.13, as skyline.py. The running maximum of that angle is the horizon so far; a texel's ground is where
the running maximum first reaches the texel's angle, placed between the two samples that bracket it.

3DEP and not Copernicus GLO-30 for the picture: the range stands 20 to 27 km off, where a 30 m cell is 0.07
degrees wide, three and a half pixels of a 2,000-pixel view 40 degrees across; a 10 m cell is one. The same
Pillow reader opens it (float32 GeoTIFF); the tile is NAD83 and pixel-is-area, both handled here, and
NAD83 is taken as WGS84 (they differ by about a metre). GLO-30 is still read: for a check of the skyline
(`checks`), and for the long rays east that find when the sun first reaches the range.

Heights in 3DEP are bare earth, NAVD88. Peak names, coordinates, heights and GNIS ids are Wikidata's
(P625, P2044, P590), each with the source recorded; `dem_m` is the highest 3DEP cell at the summit.
"""

import argparse
import hashlib
import json
import math
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
from PIL import Image

from . import paths, terrain
from . import skyline as sk

CONFIG = paths.PIPELINE_DIR / "config" / "skyline-wyoming.json"
CACHE = paths.PIPELINE_DIR / "terrain_cache"
OUT_DIR = paths.REPO_ROOT / "site" / "src" / "pages" / "lab"
OUT_JSON = "_wyoming-range.json"
OUT_A = "_wyoming-range-a.png"
OUT_B = "_wyoming-range-b.png"

R_EARTH = sk.R_EARTH
K_REFRACTION = sk.K_REFRACTION
EYE_M = sk.EYE_M
STEP_M = 5.0
Z_MIN, Z_MAX = 1900.0, 4250.0
OPEN_SCALE_M = 60.0  # a.B: 128 + 127 * clamp(tpi / OPEN_SCALE_M)
DILATE_ROWS = 4
MODEL_SNOW = 0.55  # the modelled late snow is drawn fainter than the mapped ice
FOOT = "http://www.wikidata.org/entity/Q3710"
METRE = terrain.METRE
M_PER_FT = 0.3048
M_PER_MILE = 1609.344


class RangeError(Exception):
    pass


# --- the 3DEP tile -------------------------------------------------------------------------


def _usgs_paths(cfg):
    name = cfg["usgs"]["tile"]
    return CACHE / "source" / f"{name}.tif", CACHE / "source" / f"{name}.json"


def fetch(cfg, log=print):
    fetch_glaciers(cfg, log)
    tif, meta_path = _usgs_paths(cfg)
    url = cfg["usgs"]["url"]
    if tif.is_file() and meta_path.is_file():
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        if terrain.sha256_file(tif) == meta.get("sha256"):
            log(f"range fetch: {tif.name} already cached ({meta['bytes']} bytes, fetched {meta['fetched_at']})")
            return
    import urllib.request

    last_modified = etag = None
    if not tif.is_file():
        log(f"range fetch: downloading {url}")
        body, headers = terrain._http(url)
        terrain._atomic_write_bytes(tif, body)
        last_modified, etag = headers.get("Last-Modified"), (headers.get("ETag") or "").strip('"')
    else:
        req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": terrain.USER_AGENT})
        with urllib.request.urlopen(req, timeout=60) as r:
            if int(r.headers.get("Content-Length", -1)) != tif.stat().st_size:
                raise RangeError(f"{tif} is {tif.stat().st_size} bytes; the server's is {r.headers.get('Content-Length')}")
            last_modified, etag = r.headers.get("Last-Modified"), (r.headers.get("ETag") or "").strip('"')
    meta = {"tile": cfg["usgs"]["tile"], "url": url, "bytes": tif.stat().st_size, "etag": etag,
            "last_modified": last_modified, "sha256": terrain.sha256_file(tif),
            "fetched_at": datetime.fromtimestamp(tif.stat().st_mtime, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
    terrain._atomic_write_bytes(meta_path, terrain._json_bytes(meta))
    log(f"range fetch: {tif.name} cached ({meta['bytes']} bytes)")


def _osm_query(cfg):
    s_, w_, n_, e_ = cfg["glaciers"]["bbox"]
    box = f"({s_},{w_},{n_},{e_})"
    return f'[out:json][timeout:60];(way["natural"="glacier"]{box};relation["natural"="glacier"]{box};);out body geom;'


def _osm_path(cfg):
    return CACHE / cfg["glaciers"]["cache"].removeprefix("terrain_cache/")


def fetch_glaciers(cfg, log=print):
    import urllib.parse

    path, q = _osm_path(cfg), _osm_query(cfg)
    if path.is_file() and json.loads(path.read_text(encoding="utf-8")).get("query") == q:
        log(f"range fetch: {path.name} cached")
        return
    body, _ = terrain._http(terrain.OSM["endpoint"], data=urllib.parse.urlencode({"data": q}).encode())
    resp = json.loads(body)
    doc = {"url": terrain.OSM["endpoint"], "query": q, "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           "licence": terrain.OSM["licence"], "licence_url": terrain.OSM["licence_url"], "notice": terrain.OSM["notice"],
           "sha256": hashlib.sha256(body).hexdigest(), "osm3s": resp.get("osm3s", {}), "elements": resp["elements"]}
    path.parent.mkdir(parents=True, exist_ok=True)
    terrain._atomic_write_bytes(path, (json.dumps(doc, separators=(",", ":")) + "\n").encode())
    log(f"range fetch: {len(resp['elements'])} glacier outlines cached in {path.relative_to(paths.REPO_ROOT)}")


def glacier_mask(g, osm):
    """The mapped glaciers and snowfields (natural=glacier) on the DEM's cells: 0..1, edges softened by a cell."""
    from PIL import ImageDraw

    im = Image.new("L", (g.w, g.h), 0)
    draw = ImageDraw.Draw(im)
    names, n = [], 0
    for e in osm["elements"]:
        rings = []
        if e["type"] == "way" and e.get("geometry"):
            rings.append((e["geometry"], 255))
        elif e["type"] == "relation":
            for m in e.get("members", []):
                if m.get("geometry"):
                    rings.append((m["geometry"], 0 if m.get("role") == "inner" else 255))
        for geom, fill in sorted(rings, key=lambda r: -r[1]):
            pts = [((q["lon"] - g.lon0) / g.dlon, (g.lat0 - q["lat"]) / g.dlat) for q in geom]
            if len(pts) >= 3:
                draw.polygon(pts, fill=fill)
                n += 1
        if e.get("tags", {}).get("name"):
            names.append(e["tags"]["name"])
    m = np.asarray(im, dtype=np.float32) / 255.0
    return _box(m, 1), sorted(set(names)), n


class NGrid:
    """A north-up lat/lon raster as a numpy array; pixel (col, row) centre is (lon0 + col*dlon, lat0 - row*dlat)."""

    def __init__(self, z, lon0, lat0, dlon, dlat):
        self.z, self.lon0, self.lat0, self.dlon, self.dlat = z, lon0, lat0, dlon, dlat
        self.h, self.w = z.shape

    def rc(self, lat, lon):
        return (self.lat0 - lat) / self.dlat, (lon - self.lon0) / self.dlon

    def sample(self, a, lat, lon):
        """Bilinear sample of array a (this grid's shape) at arrays lat, lon (clamped to the grid)."""
        r, c = self.rc(lat, lon)
        r = np.clip(r, 0, self.h - 1.001)
        c = np.clip(c, 0, self.w - 1.001)
        r0 = r.astype(np.int32)
        c0 = c.astype(np.int32)
        fr = (r - r0).astype(np.float32)
        fc = (c - c0).astype(np.float32)
        return (a[r0, c0] * (1 - fc) * (1 - fr) + a[r0, c0 + 1] * fc * (1 - fr)
                + a[r0 + 1, c0] * (1 - fc) * fr + a[r0 + 1, c0 + 1] * fc * fr)

    def crop(self, south, west, north, east, margin=40):
        r0 = max(0, int(math.floor((self.lat0 - north) / self.dlat)) - margin)
        r1 = min(self.h, int(math.ceil((self.lat0 - south) / self.dlat)) + margin)
        c0 = max(0, int(math.floor((west - self.lon0) / self.dlon)) - margin)
        c1 = min(self.w, int(math.ceil((east - self.lon0) / self.dlon)) + margin)
        return NGrid(np.ascontiguousarray(self.z[r0:r1, c0:c1]), self.lon0 + c0 * self.dlon, self.lat0 - r0 * self.dlat,
                     self.dlon, self.dlat)


def read_usgs(path: Path) -> NGrid:
    """The 3DEP GeoTIFF through Pillow, as terrain.read_dem reads Copernicus, but NAD83 (taken as WGS84)."""
    Image.MAX_IMAGE_PIXELS = None
    with Image.open(path) as im:
        if im.mode != "F":
            raise RangeError(f"{path}: expected a float32 DEM, got mode {im.mode}")
        tags = im.tag_v2
        scale, tie, keys = tags[33550], tags[33922], tags[34735]
        geokeys = {keys[i]: keys[i + 3] for i in range(4, len(keys), 4)}
        if geokeys.get(2048) not in (4269, 4326):
            raise RangeError(f"{path}: not a geographic NAD83 or WGS84 grid (GeographicTypeGeoKey {geokeys.get(2048)})")
        i, j, _, x, y, _ = tie[:6]
        dlon, dlat = float(scale[0]), float(scale[1])
        point = geokeys.get(1025) == 2
        lon0 = x - i * dlon + (0 if point else dlon / 2)
        lat0 = y + j * dlat - (0 if point else dlat / 2)
        z = np.asarray(im, dtype=np.float32)
    if not np.isfinite(z).all() or float(z.min()) < -500:
        raise RangeError(f"{path}: the tile holds voids")
    return NGrid(z, lon0, lat0, dlon, dlat)


# --- geometry ------------------------------------------------------------------------------


def dest(lat, lon, brg_deg, d):
    """Great-circle destination; brg and d may be numpy arrays."""
    p1, l1 = math.radians(lat), math.radians(lon)
    t = np.radians(brg_deg)
    dr = np.asarray(d, dtype=np.float64) / R_EARTH
    p2 = np.arcsin(math.sin(p1) * np.cos(dr) + math.cos(p1) * np.sin(dr) * np.cos(t))
    l2 = l1 + np.arctan2(np.sin(t) * np.sin(dr) * math.cos(p1), np.cos(dr) - math.sin(p1) * np.sin(p2))
    return np.degrees(p2), np.degrees(l2)


def angle_deg(z, eye, d):
    return np.degrees(np.arctan2(z - eye - d * d * (1 - K_REFRACTION) / (2 * R_EARTH), d))


def _box(a, r):
    """Mean over a (2r+1) square, edges repeated (two cumulative sums)."""
    if r <= 0:
        return a
    p = np.pad(a, r, mode="edge").astype(np.float64)
    c = np.cumsum(p, axis=0)
    c = np.vstack([np.zeros((1, c.shape[1])), c])
    v = c[2 * r + 1:, :] - c[:-(2 * r + 1), :]
    c = np.cumsum(v, axis=1)
    c = np.hstack([np.zeros((c.shape[0], 1)), c])
    h = c[:, 2 * r + 1:] - c[:, :-(2 * r + 1)]
    return (h / float((2 * r + 1) ** 2)).astype(np.float32)


def _blur(a, r):
    """Three box means: close to a Gaussian of sigma about r."""
    return _box(_box(_box(a, r), r), r)


def _sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def _fields(g: NGrid, glaciers=None):
    """Per DEM cell: the surface normal's east and north components (Horn), openness, snow."""
    z = g.z
    mx, my = terrain.metres_per_degree(g.lat0 - g.dlat * g.h / 2)
    dx, dy = g.dlon * mx, g.dlat * my
    p = np.pad(z, 1, mode="edge")
    a, b, c = p[:-2, :-2], p[:-2, 1:-1], p[:-2, 2:]
    d, f = p[1:-1, :-2], p[1:-1, 2:]
    gg, h, i = p[2:, :-2], p[2:, 1:-1], p[2:, 2:]
    dzdx = ((c + 2 * f + i) - (a + 2 * d + gg)) / (8 * dx)  # east positive
    dzdy = ((a + 2 * b + c) - (gg + 2 * h + i)) / (8 * dy)  # north positive
    n = np.sqrt(1 + dzdx * dzdx + dzdy * dzdy)
    ne, nn, nu = (-dzdx / n).astype(np.float32), (-dzdy / n).astype(np.float32), (1 / n).astype(np.float32)
    # openness: the ground against the mean of the ground round it, at two scales (about 70 m and 300 m)
    tpi_s = z - _blur(z, 3)
    tpi_l = z - _blur(z, 12)
    openness = (0.6 * tpi_s + 0.4 * tpi_l * 0.35).astype(np.float32)
    snow = _snow(z, ne, nn, nu, tpi_s, tpi_l) * MODEL_SNOW
    if glaciers is not None:
        snow = np.maximum(snow, glaciers * (0.55 + 0.45 * _sstep(2750.0, 3050.0, z)))
    return ne, nn, nu, openness, snow.astype(np.float32)


def _snow(z, ne, nn, nu, tpi_s, tpi_l):
    """Late-summer snow, modelled, not mapped: 0..1 per DEM cell.

    Snow that lasts into August lies high, in hollows (couloirs and cirque floors: ground below the mean of
    the ground round it), where the midday sun strikes least (north and east faces, under walls), and on
    slopes that can hold it (not on walls steeper than about 55 degrees). The four factors are multiplied.
    """
    high = _sstep(2880.0, 3350.0, z)
    hollow = np.clip(_sstep(1.5, 9.0, -tpi_s) * 0.85 + _sstep(8.0, 45.0, -tpi_l) * 0.75, 0.0, 1.0)
    # midday summer sun from the south at 58 degrees: its cosine on the slope
    az, alt = math.radians(180.0), math.radians(58.0)
    le, ln, lu = math.sin(az) * math.cos(alt), math.cos(az) * math.cos(alt), math.sin(alt)
    sun = ne * le + nn * ln + nu * lu
    shaded = 1.0 - _sstep(0.35, 0.80, sun)
    slope = np.degrees(np.arccos(np.clip(nu, 0.0, 1.0)))
    holds = 1.0 - _sstep(50.0, 63.0, slope)
    return (high * hollow * (0.25 + 0.75 * shaded) * holds).astype(np.float32)


# --- the panorama --------------------------------------------------------------------------


def panorama(g: NGrid, lat, lon, pc, log=print, glaciers=None):
    b0, b1, bs = pc["bearing_from"], pc["bearing_to"], pc["step_deg"]
    a0, a1, as_ = pc["angle_from"], pc["angle_to"], pc["angle_step_deg"]
    nb = int(round((b1 - b0) / bs))
    na = int(round((a1 - a0) / as_))
    bearings = b0 + (np.arange(nb) + 0.5) * bs
    thetas = a0 + (np.arange(na) + 0.5) * as_  # ascending; row = na - 1 - index
    d = np.arange(pc["d_min_m"], pc["d_max_m"] + STEP_M, STEP_M)
    nd = len(d)
    ground = float(g.sample(g.z, np.array([lat]), np.array([lon]))[0])
    eye = ground + EYE_M
    log(f"range: eye {eye:.1f} m at {lat}, {lon}; {nb} bearings x {na} angles, {nd} steps a ray")

    ne, nn, nu, openness, snow = _fields(g, glaciers)
    log("range: normals, openness and snow computed on the DEM")

    dist = np.full((na, nb), np.nan, dtype=np.float32)
    hit_lat = np.zeros((na, nb), dtype=np.float64)
    hit_lon = np.zeros((na, nb), dtype=np.float64)
    sky_ang = np.zeros(nb, dtype=np.float32)
    sky_d = np.zeros(nb, dtype=np.float32)
    CH = 100
    for s in range(0, nb, CH):
        bb = bearings[s:s + CH]
        la, lo = dest(lat, lon, bb[None, :], d[:, None])  # (nd, ch)
        zz = g.sample(g.z, la, lo)
        A = angle_deg(zz.astype(np.float64), eye, d[:, None])
        M = np.maximum.accumulate(A, axis=0)
        for j in range(len(bb)):
            m = M[:, j]
            k = np.searchsorted(m, thetas, side="left")  # first step whose running max reaches the angle
            ok = k < nd
            kk = np.clip(k, 1, nd - 1)
            a_prev, a_here = A[kk - 1, j], A[kk, j]
            f = np.where(k == 0, 1.0, np.clip((thetas - a_prev) / np.maximum(a_here - a_prev, 1e-9), 0.0, 1.0))
            dd = d[kk - 1] + f * (d[kk] - d[kk - 1])
            dd = np.where(k == 0, d[0], dd)
            col = s + j
            dist[::-1, col] = np.where(ok, dd, np.nan)
            hl, ho = dest(lat, lon, bb[j], dd)
            hit_lat[::-1, col], hit_lon[::-1, col] = hl, ho
            top = int(np.argmax(m))
            sky_ang[col], sky_d[col] = m[top], d[top]
        if s % 500 == 0:
            log(f"range: bearing {bb[0]:.1f}")
    ground_mask = np.isfinite(dist)
    out = {"dist": dist, "mask": ground_mask}
    for key, arr in (("z", g.z), ("ne", ne), ("nn", nn), ("open", openness), ("snow", snow)):
        out[key] = np.where(ground_mask, g.sample(arr, hit_lat, hit_lon), 0.0).astype(np.float32)
    return {"nb": nb, "na": na, "bearings": bearings, "thetas": thetas, "eye": eye, "ground": ground,
            "sky_ang": sky_ang, "sky_d": sky_d, **out}


def encode(p, pc):
    """The two RGB textures (see the module docstring), the sky dilated from the skyline for DILATE_ROWS rows."""
    na, nb = p["na"], p["nb"]
    mask = p["mask"]
    lr = math.log(pc["d_max_m"] / pc["d_min_m"])
    with np.errstate(invalid="ignore", divide="ignore"):
        r = 255.0 * np.log(np.where(mask, p["dist"], pc["d_max_m"]) / pc["d_min_m"]) / lr
    a = np.zeros((na, nb, 3), dtype=np.float32)
    b = np.zeros((na, nb, 3), dtype=np.float32)
    a[..., 0] = r
    a[..., 1] = 255.0 * (p["z"] - Z_MIN) / (Z_MAX - Z_MIN)
    a[..., 2] = 128.0 + 127.0 * np.clip(p["open"] / OPEN_SCALE_M, -1.0, 1.0)
    b[..., 0] = 255.0 * (p["ne"] * 0.5 + 0.5)
    b[..., 1] = 255.0 * (p["nn"] * 0.5 + 0.5)
    b[..., 2] = 255.0 * np.clip(p["snow"], 0.0, 1.0)
    # sky: the skyline's own texel repeated upward a few rows, then the empty value
    first = np.argmax(mask, axis=0)  # the top ground row of each column (row 0 is the top)
    has = mask.any(axis=0)
    rows = np.arange(na)[:, None]
    sky = ~mask
    near = sky & (rows >= first[None, :] - DILATE_ROWS) & has[None, :]
    cols = np.broadcast_to(np.arange(nb)[None, :], (na, nb))
    src_rows = np.broadcast_to(first[None, :], (na, nb))
    for t in (a, b):
        t[near] = t[src_rows[near], cols[near]]
    far = sky & ~near
    a[far] = (255.0, 0.0, 128.0)
    b[far] = (128.0, 128.0, 0.0)
    return (np.clip(np.rint(a), 0, 255).astype(np.uint8), np.clip(np.rint(b), 0, 255).astype(np.uint8))


def _png_bytes(arr) -> bytes:
    import io

    buf = io.BytesIO()
    Image.fromarray(arr, "RGB").save(buf, format="PNG", optimize=True, compress_level=9)
    return buf.getvalue()


# --- peaks ---------------------------------------------------------------------------------


def _wikidata_height(ent):
    """(metres, how it is given, reference properties) from the entity's P2044; a statement in feet (the
    survey's own unit, and what the page prints) is taken before one in metres."""
    best = None
    for c in ent.get("claims", {}).get("P2044", []):
        dv = c.get("mainsnak", {}).get("datavalue", {}).get("value") or {}
        unit = dv.get("unit")
        if unit not in (METRE, FOOT):
            continue
        amount = float(dv["amount"])
        m = amount if unit == METRE else amount * M_PER_FT
        refs = sorted({k for r in c.get("references", []) for k in r.get("snaks", {})})
        given = f"{amount:g} {'m' if unit == METRE else 'ft'}"
        if best is None or (unit == FOOT and best[1].endswith(" m")):
            best = (m, given, refs)
    return best


REF_NAMES = {"P143": "imported from Wikipedia", "P248": "stated in a named source", "P854": "reference URL",
             "P3514": "U.S. National Geodetic Survey mark", "P813": "retrieved", "P590": "GNIS",
             "P4656": "Wikimedia import URL"}


def peaks(cfg_view, g: NGrid, p, lat, lon, pc, log=print):
    out = []
    mx, my = terrain.metres_per_degree(lat)
    for qid in cfg_view.get("landmarks", []):
        m = sk._landmark(qid)
        ent = json.loads((CACHE / "skyline" / f"{qid}.json").read_text(encoding="utf-8"))["entities"][qid]
        if not (43.4 < m["lat"] < 44.2 and -111.1 < m["lon"] < -110.5):
            log(f"range: {qid} {m['name']} at {m['lat']}, {m['lon']} is not in the Teton Range; skipped")
            continue
        # the summit in the DEM: the highest cell within 150 m of Wikidata's coordinate
        r, c = g.rc(m["lat"], m["lon"])
        rr, cc = int(round(r)), int(round(c))
        k = 16
        win = g.z[rr - k:rr + k + 1, cc - k:cc + k + 1]
        yy, xx = np.mgrid[-k:k + 1, -k:k + 1]
        dm = np.hypot(xx * g.dlon * mx, yy * g.dlat * my)
        cand = np.where(dm <= 150.0, win, -1e9)
        iy, ix = np.unravel_index(int(np.argmax(cand)), cand.shape)
        s_lat = g.lat0 - (rr - k + iy) * g.dlat
        s_lon = g.lon0 + (cc - k + ix) * g.dlon
        dem_m = float(win[iy, ix])
        moved = float(dm[iy, ix])
        brg = sk._bearing(lat, lon, s_lat, s_lon)
        dist = sk._distance(lat, lon, s_lat, s_lon)
        ang = float(angle_deg(dem_m, p["eye"], dist))
        col = (brg - pc["bearing_from"]) / pc["step_deg"] - 0.5
        inside = 0 <= col <= p["nb"] - 1
        sky = float(np.interp(col, np.arange(p["nb"]), p["sky_ang"])) if inside else None
        sky_d = float(np.interp(col, np.arange(p["nb"]), p["sky_d"])) if inside else None
        h = _wikidata_height(ent)
        gnis = [c["mainsnak"]["datavalue"]["value"] for c in ent.get("claims", {}).get("P590", [])
                if c.get("mainsnak", {}).get("datavalue")]
        if h:
            height_m, given, refs = h
            source = f"Wikidata {qid} P2044, given as {given}" + (
                f" ({', '.join(REF_NAMES.get(x, x) for x in refs)})" if refs else " (no reference on the statement)")
        else:
            height_m, source = dem_m, "USGS 3DEP 1/3 arc-second, the highest cell at the summit (Wikidata gives no elevation)"
        out.append({
            "qid": qid, "name": m["name"], "gnis_id": gnis[0] if gnis else None,
            "lat": round(s_lat, 6), "lon": round(s_lon, 6),
            "wikidata_lat": m["lat"], "wikidata_lon": m["lon"], "summit_moved_m": round(moved),
            "height_m": round(height_m, 1), "height_ft": int(round(height_m / M_PER_FT)), "height_source": source,
            "dem_m": round(dem_m, 1), "dem_minus_published_m": round(dem_m - height_m, 1) if h else None,
            "bearing_deg": round(brg, 3), "distance_km": round(dist / 1000, 2),
            "distance_mi": round(dist / M_PER_MILE, 1), "angle_deg": round(ang, 3),
            "skyline_deg": round(sky, 3) if sky is not None else None,
            # on the skyline: the summit is what the eye sees highest at its bearing
            "on_skyline": bool(inside and ang >= sky - 0.05 and abs(sky_d - dist) < 900),
            "visible": bool(inside and ang >= sky - 0.05),
            "name_source": m["source"], "entity_sha256": m["sha256"],
        })
    out.sort(key=lambda q: q["bearing_deg"])
    return out


# --- the sun (astronomy-engine: an independent computation for the page's own algorithm) -----


SITE_KPA, SITE_TEMP_C = 78.6, 15.0  # the standard atmosphere at the gate's height; an August evening


def refraction_deg(true_alt_deg, kpa=SITE_KPA, temp_c=SITE_TEMP_C):
    """Saemundsson's refraction for a true altitude, scaled for the air at the place (as the page's own)."""
    if true_alt_deg < -1.5:
        return 0.0
    r = 1.02 / math.tan(math.radians(true_alt_deg + 10.3 / (true_alt_deg + 5.11))) / 60.0
    return r * (kpa / 101.0) * (283.0 / (273.0 + temp_c))


def sun_at(lat, lon, height_m, when_utc: datetime):
    """Azimuth, apparent altitude (refracted for the air at the place), true altitude and angular radius, degrees."""
    import astronomy as ae

    t = ae.Time.Make(when_utc.year, when_utc.month, when_utc.day, when_utc.hour, when_utc.minute,
                     when_utc.second + when_utc.microsecond / 1e6)
    obs = ae.Observer(lat, lon, height_m)
    eq = ae.Equator(ae.Body.Sun, t, obs, True, True)
    hz0 = ae.Horizon(t, obs, eq.ra, eq.dec, ae.Refraction.Airless)
    radius = math.degrees(math.atan2(695700.0, eq.dist * 149597870.7))
    return hz0.azimuth, hz0.altitude + refraction_deg(hz0.altitude), hz0.altitude, radius


def sundown(cfg, p, pk, lat, lon, pc, log=print):
    """The seconds the sun's disc first touches and finally leaves the computed skyline, and what it goes behind."""
    sd = cfg["sundown"]
    off = timedelta(hours=sd["utc_offset_hours"])
    day = datetime.fromisoformat(sd["date"]).replace(tzinfo=timezone(off))
    cols = np.arange(p["nb"])
    brg_of = lambda b: (b - pc["bearing_from"]) / pc["step_deg"] - 0.5
    ring = np.radians(np.arange(0, 360, 3))
    t = day.replace(hour=18, minute=30)
    end = day.replace(hour=21, minute=0)
    first = last = None
    track = []
    prev_clear = None
    while t <= end:
        az, alt, alt_true, rad = sun_at(lat, lon, p["eye"], t.astimezone(timezone.utc))
        # the limb, and the centre: each point's height over the skyline at its own bearing
        pa = alt + rad * np.sin(ring)
        pb = az + rad * np.cos(ring) / math.cos(math.radians(alt))
        over = pa - np.interp(brg_of(pb), cols, p["sky_ang"])
        lowest, highest = float(over.min()), float(over.max())
        if first is None and lowest <= 0:
            first = (t, az, alt)
        if highest > 0:
            last = None
        elif last is None:
            last = (t, az, alt)
        if t.second == 0:
            track.append([t.strftime("%H:%M"), round(az, 3), round(alt, 3)])
        t += timedelta(seconds=1)
    if first is None or last is None:
        raise RangeError("the sun does not meet the skyline in the panorama on the configured date")
    mid_az = (first[1] + last[1]) / 2
    sky_d = float(np.interp(brg_of(mid_az), cols, p["sky_d"]))
    behind = min((q for q in pk if q["visible"]), key=lambda q: abs(q["bearing_deg"] - mid_az))
    fmt = lambda x: x.strftime("%Y-%m-%dT%H:%M:%S%z")
    doc = {
        "date": sd["date"], "zone": sd["zone"], "utc_offset_hours": sd["utc_offset_hours"],
        "touches": {"local": fmt(first[0]), "sun_azimuth_deg": round(first[1], 3), "sun_altitude_deg": round(first[2], 3),
                    "skyline_deg": round(float(np.interp(brg_of(first[1]), cols, p["sky_ang"])), 3)},
        "gone": {"local": fmt(last[0]), "sun_azimuth_deg": round(last[1], 3), "sun_altitude_deg": round(last[2], 3),
                 "skyline_deg": round(float(np.interp(brg_of(last[1]), cols, p["sky_ang"])), 3)},
        "seconds": int((last[0] - first[0]).total_seconds()),
        "behind": {"name": behind["name"], "qid": behind["qid"], "peak_bearing_deg": behind["bearing_deg"],
                   "sun_bearing_deg": round(mid_az, 3), "off_summit_deg": round(mid_az - behind["bearing_deg"], 3),
                   "skyline_distance_km": round(sky_d / 1000, 2), "peak_distance_km": behind["distance_km"]},
        "method": ("astronomy-engine: the sun's topocentric azimuth and true altitude each second at the eye, raised by "
                   f"Saemundsson's refraction for air at {SITE_KPA} kPa and {SITE_TEMP_C:g} C (the standard atmosphere at the "
                   "gate's height); the disc (its true angular radius) against the computed skyline at each limb point's own "
                   "bearing. `touches` is the first second any point of the limb is at or below the skyline, `gone` the "
                   "first second after which none of the disc stands above it."),
        "track_minutes": track,
    }
    log(f"range: sundown {sd['date']}: disc touches {first[0].strftime('%H:%M:%S')} at az {first[1]:.2f}, gone "
        f"{last[0].strftime('%H:%M:%S')} at az {last[1]:.2f}; behind {behind['name']} ({behind['bearing_deg']})")
    return doc


def first_light(cfg, p, lat, lon, log=print):
    """When the sun first reaches each height of the range: the eastern horizon as the faces see it.

    From points of the panorama's own ground at each height (faces the gate sees, so faces that look east),
    a ray is marched east through the Copernicus tiles to 150 km along the bearings the August sun rises on;
    the horizon there is the largest elevation angle of the ground, less curvature with refraction. A face at
    that height is first lit when the sun's upper limb, as refracted, stands above it.
    """
    need = sorted({t for t in sk._tiles_around(lat, lon)})
    tiles, sources = {}, []
    for la, lo in need:
        name = terrain.cop30_tile_name(la + 0.5, lo + 0.5)
        tif, meta_path = CACHE / "source" / f"{name}.tif", CACHE / "source" / f"{name}.json"
        if not tif.is_file() or not meta_path.is_file():
            raise RangeError(f"{name} is not cached; run `PIPELINE_MODULE=pipeline.skyline pipeline/run.sh fetch --config {CONFIG}`")
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        tiles[(la, lo)] = terrain.read_dem(tif)
        sources.append({k: meta[k] for k in ("tile", "url", "sha256", "last_modified", "fetched_at")})
    M = sk.Mosaic(tiles)
    heights = [2100, 2400, 2700, 3000, 3300, 3600, 3900, 4150]
    azimuths = [66.0, 70.0, 74.0, 78.0]
    table = []
    rng = np.random.default_rng(7)
    for hz in heights:
        ys, xs = np.nonzero(p["mask"] & (np.abs(p["z"] - hz) < 25) & (p["dist"] > 12000))
        if len(ys) == 0:
            continue
        pick = rng.choice(len(ys), size=min(14, len(ys)), replace=False)
        angs = []
        for i in pick:
            d0 = float(p["dist"][ys[i], xs[i]])
            b = float(p["bearings"][xs[i]])
            pla, plo = dest(lat, lon, b, d0)
            pla, plo = float(pla), float(plo)
            z0 = M.elev(pla, plo)
            if z0 is None:
                continue
            eye = z0 + 2.0
            best = -90.0
            for az in azimuths:
                top = -90.0
                d = 400.0
                while d <= 150000.0:
                    la, lo = sk._dest(pla, plo, az, d)
                    z = M.elev(la, lo)
                    if z is None:
                        break
                    a = math.degrees(math.atan2(z - eye - d * d * (1 - K_REFRACTION) / (2 * R_EARTH), d))
                    top = max(top, a)
                    d += 120 if d < 20000 else 300
                best = max(best, top) if best > -90 else top
                angs.append(top)
        table.append({"height_m": hz, "horizon_deg": round(float(np.median(angs)), 3),
                      "low_deg": round(float(np.percentile(angs, 15)), 3), "high_deg": round(float(np.percentile(angs, 85)), 3),
                      "points": int(len(pick))})
        log(f"range: eastern horizon from {hz} m: {table[-1]['horizon_deg']} deg (15th to 85th: {table[-1]['low_deg']} to {table[-1]['high_deg']})")
    return table, M, sources


def _cop_check(M, p, lat, lon, pc):
    """The skyline again from Copernicus GLO-30 (30 m, surface model), every degree: 3DEP minus GLO-30."""
    ground = M.elev(lat, lon)
    eye = ground + EYE_M
    diffs = []
    b = math.ceil(pc["bearing_from"]) + 1
    while b < pc["bearing_to"] - 1:
        best = -90.0
        d = float(pc["d_min_m"])
        while d <= pc["d_max_m"]:
            la, lo = sk._dest(lat, lon, b, d)
            z = M.elev(la, lo)
            a = math.degrees(math.atan2(z - eye - d * d * (1 - K_REFRACTION) / (2 * R_EARTH), d))
            best = max(best, a)
            d += 30
        col = (b - pc["bearing_from"]) / pc["step_deg"] - 0.5
        diffs.append(float(np.interp(col, np.arange(p["nb"]), p["sky_ang"])) - best)
        b += 1
    d = np.array(diffs)
    return {"what": "skyline elevation angle, 3DEP minus Copernicus GLO-30, one bearing a degree",
            "bearings": len(diffs), "mean_deg": round(float(d.mean()), 3), "mean_abs_deg": round(float(np.abs(d).mean()), 3),
            "max_abs_deg": round(float(np.abs(d).max()), 3), "glo30_ground_at_eye_m": round(ground, 1)}


# --- the fine record: the same horizon at the screen's own pixels ----------------------------------
#
# The room's world stands the range in the window full width, 46 degrees across 4,000 device pixels: 0.0115
# degree a pixel. The first record (0.02 degree a column, distance in 8 bits) is 0.58 texel a pixel there,
# and its distance steps by 1.8% (380 m at the Grand), too coarse to place anything on a face. `fine` writes
# a second record beside the first, read only by the range's fine path (_wyoming-range.ts, `fine`):
#
# * _wyoming-range-fine-a.webp, -b.webp (lossless): as the first record's, at FINE's steps, with
#     a.R, a.G  distance, log-coded in 16 bits: (R * 256 + G) / 65535 = ln(d / d_min) / ln(d_max / d_min)
#               (0.007% a step: 1.5 m at the Grand). Sky is 65535.
#     a.B       openness, as the first record's
#     b         as the first record's (normal east, normal north, snow)
#   Height is not stored: it follows from the texel's own angle and its distance (the same curvature and
#   refraction the rays were marched with), to about a metre.
# * _wyoming-range-fine.json: the grid and the skyline at the fine step.
#
# What the elevation model holds. 3DEP's posts are 1/3 arc-second, about 10 m: at the Grand Teton (21.7 km)
# 0.026 degree apart, 2.3 device pixels of the room's view; at the nearest front of the range (18 km) 2.8.
# The first record already had more columns than the model has posts. The fine record does not find more
# ground (between posts the model is interpolated, as before); what it holds that the first did not is where
# a near ridge ends against a far face to about a device pixel, and distance fine enough to stand a point of
# a face in space. Everything finer than a post on the page is drawing (see the range's shader).
FINE = {"step_deg": 0.0125, "angle_step_deg": 0.0125}
FINE_JSON = "_wyoming-range-fine.json"
FINE_A = "_wyoming-range-fine-a.webp"
FINE_B = "_wyoming-range-fine-b.webp"


def _webp_bytes(arr) -> bytes:
    """Lossless WebP (every value exact; about a quarter smaller than the PNG)."""
    import io

    buf = io.BytesIO()
    Image.fromarray(arr, "RGB").save(buf, format="WEBP", lossless=True, quality=100, method=6)
    if not np.array_equal(np.asarray(Image.open(io.BytesIO(buf.getvalue())).convert("RGB")), arr):
        raise RangeError("the WebP did not come back exact")
    return buf.getvalue()


def encode_fine(p, pc):
    """The fine record's two RGB textures: 16-bit log distance and openness; normal and snow."""
    na, nb = p["na"], p["nb"]
    mask = p["mask"]
    lr = math.log(pc["d_max_m"] / pc["d_min_m"])
    with np.errstate(invalid="ignore", divide="ignore"):
        v = 65535.0 * np.log(np.where(mask, p["dist"], pc["d_max_m"]).astype(np.float64) / pc["d_min_m"]) / lr
    v = np.clip(np.rint(v), 0, 65534).astype(np.int64)
    a = np.zeros((na, nb, 3), dtype=np.float32)
    b = np.zeros((na, nb, 3), dtype=np.float32)
    a[..., 0] = v >> 8
    a[..., 1] = v & 255
    a[..., 2] = 128.0 + 127.0 * np.clip(p["open"] / OPEN_SCALE_M, -1.0, 1.0)
    b[..., 0] = 255.0 * (p["ne"] * 0.5 + 0.5)
    b[..., 1] = 255.0 * (p["nn"] * 0.5 + 0.5)
    b[..., 2] = 255.0 * np.clip(p["snow"], 0.0, 1.0)
    # the sky: 65535 and a level normal (the page draws the edge itself, from `skyline`, and reads ground only)
    sky = ~mask
    a[sky] = (255.0, 255.0, 128.0)
    b[sky] = (128.0, 128.0, 0.0)
    return (np.clip(np.rint(a), 0, 255).astype(np.uint8), np.clip(np.rint(b), 0, 255).astype(np.uint8))


def build_fine(cfg, out_dir=OUT_DIR, log=print):
    """The fine record, from the viewpoint the first record names (so the archive is not needed again)."""
    first = OUT_DIR / OUT_JSON
    if not first.is_file():
        raise RangeError(f"{first.name} is not written; run `build` first")
    rec = json.loads(first.read_text(encoding="utf-8"))
    lat, lon = rec["viewpoint"]["lat"], rec["viewpoint"]["lon"]
    pc = {**cfg["panorama"], **FINE}
    g, gl, _, _, meta = _ground(cfg, lat, lon, pc, log)
    p = panorama(g, lat, lon, pc, log, gl)
    if abs(round(p["eye"], 1) - rec["viewpoint"]["eye_m"]) > 0.05:
        raise RangeError(f"the eye stands at {p['eye']:.1f} m, the first record's at {rec['viewpoint']['eye_m']} m")
    # the two records must draw one skyline: the fine one against the first, at the first's columns
    cols = (np.arange(rec["panorama"]["width"]) + 0.5) * rec["panorama"]["step_deg"] / pc["step_deg"] - 0.5
    again = np.interp(cols, np.arange(p["nb"]), p["sky_ang"]) - np.array(rec["skyline"]["alt"]) / 1000.0
    log(f"range: fine skyline against the first record's: mean {float(again.mean()):+.4f} deg, mean abs "
        f"{float(np.abs(again).mean()):.4f}, max {float(np.abs(again).max()):.4f}")
    a, b = encode_fine(p, pc)
    a_png, b_png = _webp_bytes(a), _webp_bytes(b)
    post = math.degrees(10.0 / (next(q for q in rec["peaks"] if q["name"] == "Grand Teton")["distance_km"] * 1000))
    doc = {
        "$comment": "Written by pipeline/wyoming_range.py fine from the cached USGS 3DEP tile; do not edit by hand.",
        "what": ("The record of _wyoming-range.json again at the screen's own pixels, for the range drawn as the room's "
                 "fixed host: one texel per step_deg of bearing and angle_step_deg of elevation angle, the same rays, the "
                 "same viewpoint, the same elevation model. It holds no ground the first does not (3DEP's posts are about "
                 f"10 m, {post:.4f} degree apart at the Grand Teton); it holds where a near ridge ends against a far face "
                 "to about a device pixel, and distance in 16 bits."),
        "viewpoint": rec["viewpoint"],
        "panorama": {**pc, "width": p["nb"], "height": p["na"], "step_m": STEP_M,
                     "a": {"file": FINE_A, "sha256": terrain.sha256_bytes(a_png), "bytes": len(a_png)},
                     "b": {"file": FINE_B, "sha256": terrain.sha256_bytes(b_png), "bytes": len(b_png)},
                     "encoding": {
                         "a.rg": "distance: d = d_min * (d_max / d_min) ^ ((r * 256 + g) / 65535); 65535 is sky",
                         "a.b": f"openness: (v - 128) / 127 * {OPEN_SCALE_M:g} m above the mean of the ground round it",
                         "b.r": "normal, east: v / 255 * 2 - 1", "b.g": "normal, north: v / 255 * 2 - 1 (up is the rest)",
                         "b.b": "snow: v / 255 (the mapped glaciers and the modelled late snow, as the first record's)",
                         "height": ("not stored: z = eye_m + d * tan(angle) + d^2 * (1 - k) / (2 R) at the texel's own "
                                    f"angle, k = {K_REFRACTION}, R = {R_EARTH:g} m"),
                         "open_scale_m": OPEN_SCALE_M, "k_refraction": K_REFRACTION, "r_earth_m": R_EARTH}},
        "resolves": {"dem_post_m": 10, "post_deg_at_grand_teton": round(post, 4),
                     "texel_m_at_grand_teton": round(math.radians(pc["step_deg"]) * 21660, 1)},
        "units": {"skyline.alt": "degrees x 1000, column i at bearing_from + (i + 0.5) * step_deg, true north"},
        "skyline": {"alt": [int(round(float(v) * 1000)) for v in p["sky_ang"]]},
        "checks": {"skyline_against_first_record_deg": {"mean": round(float(again.mean()), 4),
                                                         "mean_abs": round(float(np.abs(again).mean()), 4),
                                                         "max_abs": round(float(np.abs(again).max()), 4)}},
        "dataset": {"dem": rec["dataset"]["dem"], "osm": rec["dataset"]["osm"]},
    }
    if meta["sha256"] != rec["dataset"]["dem"]["sha256"]:
        raise RangeError("the cached 3DEP tile is not the one the first record was built from")
    text = json.dumps(doc, indent=1, ensure_ascii=False)
    text = text.replace(json.dumps(doc["skyline"]["alt"], indent=1).replace("\n", "\n  "),
                        json.dumps(doc["skyline"]["alt"], separators=(",", ":")), 1)
    json.loads(text)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, data in ((FINE_A, a_png), (FINE_B, b_png), (FINE_JSON, (text + "\n").encode("utf-8"))):
        path = out_dir / name
        if not path.is_file() or path.read_bytes() != data:
            terrain._atomic_write_bytes(path, data)
            log(f"range: {name} written ({len(data)} bytes)")
        else:
            log(f"range: {name} unchanged")
    return doc, p, a, b


def _ground(cfg, lat, lon, pc, log=print):
    """The 3DEP cells the rays can reach, the mapped glaciers on them, their names and count, the tile's manifest."""
    tif, meta_path = _usgs_paths(cfg)
    if not tif.is_file() or not meta_path.is_file():
        raise RangeError(f"{tif.name} is not cached; run `PIPELINE_MODULE=pipeline.wyoming_range pipeline/run.sh fetch`")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    if terrain.sha256_file(tif) != meta["sha256"]:
        raise RangeError(f"{tif.name} does not hash to its manifest")
    full = read_usgs(tif)
    la, lo = dest(lat, lon, np.linspace(pc["bearing_from"], pc["bearing_to"], 200)[None, :],
                  np.array([pc["d_min_m"], pc["d_max_m"]])[:, None])
    south, north = float(min(la.min(), lat)), float(max(la.max(), lat))
    west, east = float(min(lo.min(), lon)), float(max(lo.max(), lon))
    cs, cw = full.lat0 - (full.h - 1) * full.dlat, full.lon0
    if south < cs or west < cw or north > full.lat0 or east > full.lon0 + (full.w - 1) * full.dlon:
        raise RangeError(f"the rays leave the 3DEP tile (S{south:.3f} W{west:.3f} N{north:.3f} E{east:.3f})")
    g = full.crop(south, west, north, east)
    del full
    log(f"range: 3DEP crop {g.w} x {g.h} cells, {float(g.z.min()):.0f} to {float(g.z.max()):.0f} m")
    opath = _osm_path(cfg)
    if not opath.is_file():
        raise RangeError("OpenStreetMap's glaciers are not cached; run `PIPELINE_MODULE=pipeline.wyoming_range pipeline/run.sh fetch`")
    osm = json.loads(opath.read_text(encoding="utf-8"))
    gl, gl_names, gl_n = glacier_mask(g, osm)
    log(f"range: {gl_n} mapped glacier and snowfield outlines ({', '.join(gl_names)})")
    return g, gl, gl_names, gl_n, meta



# --- build ---------------------------------------------------------------------------------


def build(cfg, photos, archive, out_dir=OUT_DIR, log=print):
    view = sk._points(cfg, photos, archive)[0]
    lat, lon = view["lat"], view["lon"]
    pc = cfg["panorama"]
    tif, meta_path = _usgs_paths(cfg)
    if not tif.is_file() or not meta_path.is_file():
        raise RangeError(f"{tif.name} is not cached; run `PIPELINE_MODULE=pipeline.wyoming_range pipeline/run.sh fetch`")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    if terrain.sha256_file(tif) != meta["sha256"]:
        raise RangeError(f"{tif.name} does not hash to its manifest")
    full = read_usgs(tif)
    # the ground the rays can reach
    la, lo = dest(lat, lon, np.linspace(pc["bearing_from"], pc["bearing_to"], 200)[None, :],
                  np.array([pc["d_min_m"], pc["d_max_m"]])[:, None])
    south, north = float(min(la.min(), lat)), float(max(la.max(), lat))
    west, east = float(min(lo.min(), lon)), float(max(lo.max(), lon))
    cs, cw = full.lat0 - (full.h - 1) * full.dlat, full.lon0
    if south < cs or west < cw or north > full.lat0 or east > full.lon0 + (full.w - 1) * full.dlon:
        raise RangeError(f"the rays leave the 3DEP tile (S{south:.3f} W{west:.3f} N{north:.3f} E{east:.3f})")
    g = full.crop(south, west, north, east)
    del full
    log(f"range: 3DEP crop {g.w} x {g.h} cells, {float(g.z.min()):.0f} to {float(g.z.max()):.0f} m")
    opath = _osm_path(cfg)
    if not opath.is_file():
        raise RangeError("OpenStreetMap's glaciers are not cached; run `PIPELINE_MODULE=pipeline.wyoming_range pipeline/run.sh fetch`")
    osm = json.loads(opath.read_text(encoding="utf-8"))
    gl, gl_names, gl_n = glacier_mask(g, osm)
    log(f"range: {gl_n} mapped glacier and snowfield outlines ({', '.join(gl_names)})")
    p = panorama(g, lat, lon, pc, log, gl)
    a, b = encode(p, pc)
    pk = peaks(view, g, p, lat, lon, pc, log)
    for q in pk:
        log(f"range: {q['name']:<26} {q['bearing_deg']:7.2f} deg {q['distance_mi']:5.1f} mi {q['height_ft']:6d} ft "
            f"(dem {q['dem_m']:.0f} m, moved {q['summit_moved_m']} m) angle {q['angle_deg']:.2f} skyline {q['skyline_deg']} "
            f"{'on skyline' if q['on_skyline'] else ('visible' if q['visible'] else 'hidden')}")
    sd = sundown(cfg, p, pk, lat, lon, pc, log)
    east_table, M, cop_sources = first_light(cfg, p, lat, lon, log)
    check = _cop_check(M, p, lat, lon, pc)
    log(f"range: skyline against GLO-30: mean {check['mean_deg']} deg, mean abs {check['mean_abs_deg']}, max {check['max_abs_deg']}")

    a_png, b_png = _png_bytes(a), _png_bytes(b)
    u = cfg["usgs"]
    doc = {
        "$comment": "Written by pipeline/wyoming_range.py from the cached USGS 3DEP and Copernicus tiles; do not edit by hand.",
        "room": cfg["room"],
        "method": (f"The western horizon from the ranch gate, one texel per {pc['step_deg']} degree of bearing and "
                   f"{pc['angle_step_deg']} degree of elevation angle: a ray marched from {pc['d_min_m'] / 1000:g} to "
                   f"{pc['d_max_m'] / 1000:g} km in {STEP_M:g} m steps over the 3DEP grid (bilinear), the ground's elevation "
                   f"angle above an eye {EYE_M} m over the DEM less curvature with refraction k = {K_REFRACTION}; each texel "
                   "holds the first ground its ray meets: distance, height, surface normal (Horn), openness, and modelled snow."),
        "viewpoint": {"id": view["id"], "label": view["label"], "lat": lat, "lon": lon, "from": view["from"],
                      "ground_m": round(p["ground"], 1), "eye_m": round(p["eye"], 1)},
        "panorama": {**pc, "width": p["nb"], "height": p["na"], "step_m": STEP_M,
                     "a": {"file": OUT_A, "sha256": terrain.sha256_bytes(a_png), "bytes": len(a_png)},
                     "b": {"file": OUT_B, "sha256": terrain.sha256_bytes(b_png), "bytes": len(b_png)},
                     "encoding": {
                         "a.r": "distance: d = d_min * (d_max / d_min) ^ (v / 255)",
                         "a.g": f"height: z = {Z_MIN:g} + v / 255 * {Z_MAX - Z_MIN:g} m",
                         "a.b": f"openness: (v - 128) / 127 * {OPEN_SCALE_M:g} m above the mean of the ground round it",
                         "b.r": "normal, east: v / 255 * 2 - 1", "b.g": "normal, north: v / 255 * 2 - 1 (up is the rest)",
                         "b.b": "snow, modelled: v / 255",
                         "sky": f"above the skyline the skyline's texel is repeated for {DILATE_ROWS} rows, then 255,0,128 / 128,128,0",
                         "z_min": Z_MIN, "z_max": Z_MAX, "open_scale_m": OPEN_SCALE_M, "dilate_rows": DILATE_ROWS}},
        "snow": {
            "mapped": (f"{gl_n} glacier and snowfield outlines (natural=glacier) from OpenStreetMap as it stood at "
                       f"{osm.get('osm3s', {}).get('timestamp_osm_base')}: {', '.join(gl_names)} and unnamed snowfields. Outlines "
                       "as mapped, not their extent in August 2025."),
            "modelled": ("Late snow outside the mapped outlines is modelled, not mapped, and drawn fainter: high ground (from about "
                         "2,900 m, full by 3,350 m), in hollows (ground below the mean of the ground within about 70 m and 300 m), "
                         "where the midday summer sun strikes least, on slopes under about 55 degrees; the four multiplied, times "
                         f"{MODEL_SNOW}."),
        },
        "units": {"skyline.alt": "degrees x 1000, column i at bearing_from + (i + 0.5) * step_deg, true north",
                  "skyline.dist": "metres / 10, the distance of the skyline's ground"},
        "skyline": {"alt": [int(round(float(v) * 1000)) for v in p["sky_ang"]],
                    "dist": [int(round(float(v) / 10)) for v in p["sky_d"]]},
        "peaks": pk,
        "sundown": sd,
        "first_light": {
            "what": ("the eastern horizon as the range's east faces see it, by height: a face is first lit when the sun's "
                     "upper limb, refracted, stands above this angle"),
            "method": ("from the panorama's own ground at each height, rays east on bearings 66 to 78 degrees to 150 km over "
                       "Copernicus GLO-30, the largest elevation angle less curvature with refraction; the median of the points"),
            "table": east_table},
        "checks": {"skyline_against_glo30": check},
        "dataset": {
            "dem": {"name": u["dataset"], "tile": meta["tile"], "url": meta["url"], "sha256": meta["sha256"],
                    "bytes": meta["bytes"], "last_modified": meta.get("last_modified"), "fetched_at": meta["fetched_at"],
                    "licence": u["licence"], "licence_url": u["licence_url"], "surface": u["surface"],
                    "vertical_datum": u["vertical_datum"], "horizontal_datum": u["horizontal_datum"],
                    "resolution": "1/3 arc-second, about 10 m"},
            "glo30": {"name": terrain.COP30["dataset"], "use": "the eastern horizon for first light; a check of the skyline",
                      "licence": terrain.COP30["licence"], "licence_url": terrain.COP30["licence_url"],
                      "notice": terrain.COP30["derived_notice"], "tiles": cop_sources},
            "osm": {"name": "OpenStreetMap", "use": "glacier and snowfield outlines", "url": osm["url"], "query": osm["query"],
                    "fetched_at": osm["fetched_at"], "sha256": osm["sha256"],
                    "timestamp_osm_base": osm.get("osm3s", {}).get("timestamp_osm_base"),
                    "notice": terrain.OSM["notice"], "licence": terrain.OSM["licence"], "licence_url": terrain.OSM["licence_url"]},
            "names": {"name": "Wikidata", "use": "peak names, coordinates, elevations and GNIS ids",
                      "licence": terrain.WIKIDATA["licence"], "licence_url": terrain.WIKIDATA["licence_url"]},
            "sun": {"name": "astronomy-engine 2.1.19 (Don Cross), MIT licence", "use": "the sundown seconds"},
        },
    }
    text = json.dumps(doc, indent=1, ensure_ascii=False)
    for key in ("alt", "dist"):
        text = text.replace(json.dumps(doc["skyline"][key], indent=1).replace("\n", "\n  "),
                            json.dumps(doc["skyline"][key], separators=(",", ":")), 1)
    text = text.replace(json.dumps(sd["track_minutes"], indent=1).replace("\n", "\n  "),
                        json.dumps(sd["track_minutes"], separators=(",", ":")), 1)
    json.loads(text)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, data in ((OUT_A, a_png), (OUT_B, b_png), (OUT_JSON, (text + "\n").encode("utf-8"))):
        path = out_dir / name
        if not path.is_file() or path.read_bytes() != data:
            terrain._atomic_write_bytes(path, data)
            log(f"range: {name} written ({len(data)} bytes)")
        else:
            log(f"range: {name} unchanged")
    return doc, p, a, b


def sun_cli(cfg, photos, archive, instants, log=print):
    view = sk._points(cfg, photos, archive)[0]
    off = timezone(timedelta(hours=cfg["sundown"]["utc_offset_hours"]))
    out = []
    for s in instants:
        t = datetime.fromisoformat(s).replace(tzinfo=off)
        az, alt, alt_true, rad = sun_at(view["lat"], view["lon"], 2082.0, t.astimezone(timezone.utc))
        out.append({"local": s, "azimuth_deg": round(az, 4), "altitude_apparent_deg": round(alt, 4),
                    "altitude_true_deg": round(alt_true, 4), "radius_deg": round(rad, 4)})
    log(json.dumps(out, indent=1))


# --- the stretched land: colour rows and the tree line, from the room's photographs -----------------
#
# The valley floor under the range is drawn as Jack's own pixel stretch (IMG_3307): one row of a photograph
# pulled down the page in columns. This writes, beside the lab page:
#
# * _wyoming-stretch.json: for each part of the room a row of STRETCH_WIDTH colours, each texel one real pixel
#   of a photograph of that part (nearest pixel, no averaging), with the photograph, the rendition, the pixel
#   row and the span of columns it came from. `hold`: a texel keeps the colour of the pixel before it while
#   the two differ by no more than that many levels in every channel (so sharp detail stays single columns
#   and a patch of one colour is one bar; every colour is still a pixel of the photograph). Rows are taken
#   only from parts of a frame that are in focus: out-of-focus ground makes broad soft bars, not columns.
#   `evening` is the flat's own row (`same_as`), with no pixels of its own: the page lights it with that
#   evening's sun. `sky` is the row Jack himself pulled up IMG_3307.
# * _wyoming-stretch-trees.png: the tree line, cut from the photographs' own cottonwoods and spruce: strips
#   of the tree bands laid side by side (overlapping a little), one height; grey = the photograph's luminance, alpha = tree (not
#   sky, not the range behind, not the sage: by colour). No colour is kept: the page lights it.
STRETCH_JSON = "_wyoming-stretch.json"
STRETCH_TREES = "_wyoming-stretch-trees.png"
STRETCH_WIDTH = 2048
TREES_HEIGHT = 128
PHOTOS_DIR = paths.REPO_ROOT / "site" / "public" / "photos"

# The rendition each photograph is read from, by its width in pixels. The pixel rows and columns below are that
# rendition's own (a larger one made later must not move them), so it is named, never "the largest".
STRETCH_RENDITION = {
    "wyoming-20250809-003": 3200,  # IMG_3241
    "wyoming-20250808-001": 3200,  # IMG_2375
    "wyoming-20250811-001": 3200,  # DSC_8574
    "wyoming-20250811-003": 2160,  # IMG_3236
    "wyoming-20250811-004": 2200,  # IMG_3276
    "wyoming-20250811-005": 3200,  # IMG_3307
    "wyoming-20250811-006": 3200,  # DSC_8659
    "wyoming-20250811-007": 2200,  # DSC_8667
    "wyoming-20250811-009": 2200,  # IMG_3263
}
# part -> spans, left to right: (photo id, frame, pixel row, first column, last column (exclusive), share of the row)
STRETCH_ROWS = {
    "opener": {
        "what": "sage and thistle beside the trail, left of the riders",
        "hold": 9,
        "spans": [("wyoming-20250809-003", "IMG_3241", 1260, 0, 1880, 1.0)],
    },
    "river": {
        "what": "thistle and sage; then the river bend: the river, its gravel bar, the green bank, the spruce",
        "hold": 9,
        "spans": [
            ("wyoming-20250809-003", "IMG_3241", 1140, 0, 960, 0.34),
            ("wyoming-20250808-001", "IMG_2375", 1243, 160, 2760, 0.66),  # 1182 of the old 16:9 frame (3:2 since Nov 27)
        ],
    },
    "ridge": {
        "what": "the dry grass of the ridge's crest; the sage hillside and its pines; rabbitbrush at the horse's "
                "feet; dry grass and sage; rabbitbrush again",
        # Only ground that is in focus (judged at full size): the sharp hillside of IMG_3236 and the rabbitbrush in
        # the foreground of IMG_3276, left of the rider's boot. Nothing of DSC_8574's ground is: the hillside behind
        # the horse and the dust at the wrangler's feet are soft at its wide aperture, as is the hillside behind the
        # rider in IMG_3276; as rows they were broad soft bars.
        # The first two spans (the pale, sunlit crest: half the row) lie under the rail's foot line and under the
        # words of the column, and a little beyond them: one clear ground for one ink, with nothing lifted or
        # darkened under them (the hillside's own middle tones, a pine beside pale grass, give no ink 4.5:1).
        # `anchor`: that half is drawn over the first 1,040 px of the page whatever the window's width (the rail
        # and the column's words end there at every width), a pixel of the photograph to a pixel of the page, and
        # the other half over the rest.
        "anchor": (0.5, 1040),
        "hold": 9,
        "spans": [
            ("wyoming-20250811-003", "IMG_3236", 932, 1100, 1530, 0.16),
            ("wyoming-20250811-003", "IMG_3236", 908, 800, 1490, 0.34),
            ("wyoming-20250811-003", "IMG_3236", 1004, 0, 900, 0.24),
            ("wyoming-20250811-004", "IMG_3276", 1264, 30, 340, 0.11),
            ("wyoming-20250811-003", "IMG_3236", 1164, 900, 1500, 0.15),
        ],
    },
    "flat": {
        "what": "the sage flat at the foot of the cottonwoods, their trunks and their lowest leaves",
        "hold": 9,
        "spans": [("wyoming-20250811-005", "IMG_3307", 930, 0, 3200, 1.0)],
    },
    "sky": {
        "what": "the row Jack pulled up the frame himself (the photograph's own stretched columns)",
        "hold": 0,
        "spans": [("wyoming-20250811-005", "IMG_3307", 40, 0, 2500, 1.0)],
    },
}
# parts that have no row of their own: the same pixels as another part's, lit by their own hour on the page
STRETCH_SAME = {
    "evening": {
        "same_as": "flat",
        "what": "the flat's own row: the page lights it with the evening's sun, minute by minute (warm while the "
                "sun is up, cooler once it is behind the range, then the dusk's blue and the dark)",
    },
}
# the tree line, left to right: (photo id, frame, x0, x1, y0, y1 as shares of the frame, solid below the canopy)
STRETCH_TREES_STRIPS = [
    ("wyoming-20250811-009", "IMG_3263", 0.00, 0.45, 0.02, 0.415, True),
    ("wyoming-20250811-007", "DSC_8667", 0.40, 1.00, 0.36, 0.545, False),
    ("wyoming-20250811-006", "DSC_8659", 0.00, 1.00, 0.25, 0.485, False),
    ("wyoming-20250808-001", "IMG_2375", 0.52, 1.00, 0.366146, 0.480052, True),  # the 16:9 frame's 0.40 to 0.535
    ("wyoming-20250811-009", "IMG_3263", 0.55, 0.86, 0.02, 0.415, True),
]
TREES_OVERLAP = 44  # neighbouring strips overlap by this many texels: where they do, the one with more tree shows
TREES_SHOULDER = 64  # a strip's canopy comes down to the ground over this many texels at each end


def _rendition(photo_id):
    f = PHOTOS_DIR / photo_id / f"{STRETCH_RENDITION[photo_id]}.webp"
    if not f.exists():
        raise RangeError(f"no rendition {f} (run the pipeline's renditions first)")
    return f


def _hold(row, levels):
    """A texel keeps the colour before it while they differ by at most `levels` in every channel."""
    if levels <= 0:
        return row
    out = row.copy()
    cur = row[0].astype(int)
    for i in range(1, len(row)):
        if np.abs(row[i].astype(int) - cur).max() > levels:
            cur = row[i].astype(int)
        out[i] = cur
    return out


def stretch_rows(log=print):
    rows, record = {}, {}
    cache = {}

    def pixels(photo_id):
        if photo_id not in cache:
            f = _rendition(photo_id)
            cache[photo_id] = (np.asarray(Image.open(f).convert("RGB")), f.name)
        return cache[photo_id]

    for part, spec in STRETCH_ROWS.items():
        row = np.zeros((STRETCH_WIDTH, 3), np.uint8)
        at = 0
        sources = []
        for k, (pid, frame, r, x0, x1, share) in enumerate(spec["spans"]):
            a, name = pixels(pid)
            n = STRETCH_WIDTH - at if k == len(spec["spans"]) - 1 else int(round(STRETCH_WIDTH * share))
            idx = x0 + ((np.arange(n) + 0.5) / n * (x1 - x0)).astype(int)
            row[at:at + n] = a[r, idx]
            sources.append({"photo": pid, "frame": frame, "rendition": name, "rendition_px": [int(a.shape[1]), int(a.shape[0])],
                            "row": r, "columns": [x0, x1], "texels": [at, at + n]})
            at += n
        rows[part] = _hold(row, spec["hold"])
        record[part] = {"what": spec["what"], "hold": spec["hold"], "sources": sources}
        if "anchor" in spec:
            share, px = spec["anchor"]
            record[part]["anchor"] = {"texels": int(round(STRETCH_WIDTH * share)), "px": px,
                                      "what": "the row's first `texels` are drawn over the first `px` CSS px of the canvas, "
                                              "whatever its width; the rest over the rest"}
        log(f"range: stretch row {part}: {', '.join(s['frame'] + ' row ' + str(s['row']) for s in sources)}")
    for part, spec in STRETCH_SAME.items():
        if spec["same_as"] not in rows:
            raise RangeError(f"stretch row {part}: no row {spec['same_as']} to be the same as")
        record[part] = {"what": spec["what"], "same_as": spec["same_as"]}
        log(f"range: stretch row {part}: the same pixels as {spec['same_as']}")
    return rows, record


def stretch_trees(log=print):
    def sstep(a, b, x):
        t = np.clip((x - a) / (b - a), 0, 1)
        return t * t * (3 - 2 * t)

    tiles, record = [], []
    for pid, frame, x0, x1, y0, y1, solid in STRETCH_TREES_STRIPS:
        f = _rendition(pid)
        a = np.asarray(Image.open(f).convert("RGB")).astype(np.float32) / 255
        h, w = a.shape[:2]
        box = [int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)]
        c = a[box[1]:box[3], box[0]:box[2]]
        r, g, b = c[..., 0], c[..., 1], c[..., 2]
        lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
        # not a tree: bluer than it is red and green (sky, the range behind), or very bright (cloud), or the
        # tan of the sage
        back = sstep(0.0, 0.07, b - (r + g) / 2 + np.maximum(lum - 0.55, 0))
        tan = sstep(-0.02, 0.02, r - g) * sstep(0.36, 0.46, lum)
        alpha = (1 - back) * (1 - tan)
        if solid:
            # a closed band: everything below the canopy's edge is tree
            alpha = np.maximum.accumulate(alpha, axis=0)
        wd = int(round(c.shape[1] * TREES_HEIGHT / c.shape[0]))
        la = np.stack([lum, alpha], axis=-1)
        im = Image.fromarray((np.clip(la, 0, 1) * 255).astype(np.uint8), "LA").resize((wd, TREES_HEIGHT), Image.LANCZOS)
        t = np.asarray(im).copy()
        # a strip's ends are rounded down to the ground like the side of a crown, never cut straight
        d = np.minimum(np.arange(wd), wd - 1 - np.arange(wd)) / TREES_SHOULDER
        keep = 0.22 + 0.78 * np.clip(d, 0, 1) ** 0.6
        up = (TREES_HEIGHT - 0.5 - np.arange(TREES_HEIGHT))[:, None] / TREES_HEIGHT
        t[..., 1] = (t[..., 1] * np.clip((keep[None, :] - up) * TREES_HEIGHT / 4 + 0.5, 0, 1)).astype(np.uint8)
        tiles.append(t)
        record.append({"photo": pid, "frame": frame, "rendition": f.name, "box_px": box, "solid_below_canopy": solid})
    width = sum(t.shape[1] for t in tiles) - TREES_OVERLAP * (len(tiles) - 1)
    atlas = np.zeros((TREES_HEIGHT, width, 2), np.uint8)
    at = 0
    for t, rec in zip(tiles, record):
        dst = atlas[:, at:at + t.shape[1]]
        more = t[..., 1:2] > dst[..., 1:2]
        dst[...] = np.where(more, t, dst)
        rec["texels"] = [at, at + t.shape[1]]
        at += t.shape[1] - TREES_OVERLAP
    log(f"range: stretch trees: {len(tiles)} strips, {width} x {TREES_HEIGHT}")
    return atlas, record


def stretch(out_dir=OUT_DIR, log=print):
    import base64

    rows, row_record = stretch_rows(log)
    atlas, tree_record = stretch_trees(log)
    out_dir.mkdir(parents=True, exist_ok=True)
    Image.fromarray(atlas, "LA").save(out_dir / STRETCH_TREES, optimize=True)
    doc = {
        "$comment": "Written by pipeline/wyoming_range.py stretch from the room's renditions; do not edit by hand.",
        "room": "wyoming",
        "method": "Each row is STRETCH_WIDTH texels; each texel is one pixel of the named photograph's rendition "
                  "(nearest pixel along the named pixel row, between the named columns), held across neighbours that "
                  "differ by no more than `hold` levels. rgb is base64 of width x 3 bytes, display values. A row "
                  "with `same_as` has no pixels of its own: it is that other row, lit by its own hour on the page. "
                  "A row with `anchor` is laid along the page in two parts (see its `what`); the others evenly.",
        "width": STRETCH_WIDTH,
        "rows": {k: ({**row_record[k], "rgb": base64.b64encode(rows[k].tobytes()).decode("ascii")} if k in rows else row_record[k])
                 for k in row_record},
        "trees": {
            "file": STRETCH_TREES,
            "width": int(atlas.shape[1]),
            "height": int(atlas.shape[0]),
            "channels": "grey: the photograph's luminance (display values); alpha: tree",
            "method": "strips of the photographs' tree bands, side by side at one height; a pixel is tree unless it "
                      "is bluer than it is red and green (sky, the range behind), very bright, or the tan of the sage",
            "strips": tree_record,
        },
    }
    (out_dir / STRETCH_JSON).write_text(json.dumps(doc, indent=1) + "\n")
    log(f"range: wrote {out_dir / STRETCH_JSON} and {STRETCH_TREES}")


# --- the fine tree line ---------------------------------------------------------------------------
#
# TREES: the tree line of the range's fine path (_wyoming-range.ts, `fine`), in the photographs' own colour.
# `trees` writes, beside the lab page:
#
# * _wyoming-range-trees.webp: 5024 x 256, RGBA, straight alpha (lossy colour, quality 92; exact alpha; the
#   trees' edge colour is kept under alpha 0, so filtering pulls no sky in). The stretch's tree line
#   (STRETCH_TREES_STRIPS, above) at twice its scale: the same five boxes of the same four frames, the same
#   overlaps and shoulders, so every tree stands where it stood; but cut at the size of each photograph's
#   full-size file and reduced, never enlarged, and keyed with a matte that keeps trunks, bare branches and
#   shadowed leaves (pipeline/wyoming_range_trees.py, which needs OpenCV: it is in pipeline/.venv).
# * _wyoming-range-trees.json: the strips, their source files and boxes, the gain and cast given to each.
#
# It reads the photographs' full-size files (the photo archive and the Lightroom exports), read only, and
# the site's renditions; it is not where trees stand from the gate.
FINE_TREES = "_wyoming-range-trees.webp"
FINE_TREES_JSON = "_wyoming-range-trees.json"


def fine_trees(out_dir=OUT_DIR, log=print):
    import io

    try:
        from . import wyoming_range_trees as ft
    except ImportError as e:
        raise RangeError(f"the fine tree line needs OpenCV and its module ({e})")
    atlas, record = ft.build_atlas(log)
    buf = io.BytesIO()
    Image.fromarray(atlas, "RGBA").save(buf, "WEBP", quality=92, method=6, exact=True, alpha_quality=100)
    data = buf.getvalue()
    doc = {
        "$comment": "Written by pipeline/wyoming_range.py trees from Jack's photographs; do not edit by hand.",
        "room": "wyoming",
        "what": ("The fine tree line: strips of the photographs' own tree bands, side by side at one height, in "
                 "their own colour (display sRGB), straight alpha. The same strips and places as "
                 "_wyoming-stretch-trees.png at twice its scale."),
        "file": FINE_TREES, "sha256": terrain.sha256_bytes(data), "bytes": len(data),
        "width": int(atlas.shape[1]), "height": int(atlas.shape[0]),
        "overlap": ft.OVERLAP, "shoulder": ft.SHOULDER, "strips": record,
    }
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, body in ((FINE_TREES, data), (FINE_TREES_JSON, (json.dumps(doc, indent=1, ensure_ascii=False) + "\n").encode("utf-8"))):
        path = out_dir / name
        if not path.is_file() or path.read_bytes() != body:
            terrain._atomic_write_bytes(path, body)
            log(f"range: {name} written ({len(body)} bytes)")
        else:
            log(f"range: {name} unchanged")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="pipeline.wyoming_range", description=__doc__.split("\n\n")[0])
    ap.add_argument("command", choices=["fetch", "build", "sun", "stretch", "fine", "trees"])
    ap.add_argument("instants", nargs="*", help="for `sun`: local instants, e.g. 2025-08-10T19:45")
    ap.add_argument("--archive", default=str(paths.DEFAULT_ARCHIVE))
    ap.add_argument("--config", default=str(CONFIG))
    ap.add_argument("--out", default=str(OUT_DIR), help="where the record is written (default: the lab page's folder)")
    a = ap.parse_args(argv)
    if a.command == "stretch":
        try:
            stretch(Path(a.out))
        except RangeError as e:
            print(f"range: {e}", file=sys.stderr)
            return 1
        return 0
    if a.command == "trees":
        try:
            fine_trees(Path(a.out))
        except RangeError as e:
            print(f"range: {e}", file=sys.stderr)
            return 1
        return 0
    cfg, photos = sk._load_config(a.config)
    try:
        if a.command == "fine":
            build_fine(cfg, Path(a.out))
        elif a.command == "fetch":
            fetch(cfg)
        elif a.command == "sun":
            sun_cli(cfg, photos, Path(a.archive), a.instants)
        else:
            build(cfg, photos, Path(a.archive), Path(a.out))
    except (RangeError, sk.SkylineError, terrain.TerrainError) as e:
        print(f"range: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

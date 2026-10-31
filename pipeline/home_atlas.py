"""The photography homepage's atlas (October 4, 2026): Europe, North Africa and the Levant as dark shaded relief
with the sea floor, centred on Vienna; and the land for the rail's small globe.

CLI (run by hand; the outputs are committed):
    pipeline/.venv/bin/python pipeline/home_atlas.py            # fetch what is not cached, then build
    pipeline/.venv/bin/python pipeline/home_atlas.py --refetch  # fetch everything again
    pipeline/.venv/bin/python pipeline/home_atlas.py --rewarp   # reproject the cached elevation again

Data, open and fetched without an account or key:
* The coast: Natural Earth 1:10m land polygons (ne_10m_land, v5.1.1) and, for the large lakes, 1:10m lakes
  (ne_10m_lakes, v5.0.0); the globe's land from the 1:110m land polygons (ne_110m_land, v4.1.0). Public domain
  (https://www.naturalearthdata.com/about/terms-of-use/). The versions are read from the downloads themselves.
* The relief, land and sea floor in one grid: NOAA NCEI ETOPO 2022 at 60 arc-seconds, the ice-surface version
  (heights above the EGM2008 geoid, depths below it), read by bounding box from NCEI's THREDDS server through
  OPeNDAP: only the frame's extent, never the global file. Not subject to copyright in the United States, and NOAA
  waives any rights elsewhere under CC0 1.0 (https://doi.org/10.25921/fd45-gt74, "Constraints"); it asks for the
  citation in `attribution` below and says the data are not for navigation. A 60 arc-second cell is 1.85 km north to
  south and 1.85 km x cos(latitude) east to west (1.24 km at Vienna, 0.68 km at Abisko): finer everywhere than the
  larger image's 2.4 km pixel, so the image, not the source, sets what can be seen.

The map is drawn on a sphere (radius 6,371,008.8 m) in an azimuthal equidistant projection centred on Vienna
(48.2082 N, 16.3738 E), north up there: every straight line from Vienna on the map is the shortest path over the
Earth and is at true scale, so straight-line distances from Vienna can be drawn as plain lines.

Writes, next to the homepage (site/src/pages/photography/_home/):
* _atlas.json: the projection, frame and layout rule, the coast and the large lakes as SVG paths in the map's own
  units (W = 2000 wide, 4.8 km to a unit), the relief images' description with the lightness cap, and the sources
  and notices.
* _atlas-relief-4000.webp, _atlas-relief-2000.webp: the whole frame as one opaque image. Land: shaded from a light in
  the north-west (Horn's slopes at four scales of smoothing, so that both the single valleys and the whole ranges
  read), on a ground that lightens with height, never lighter than LUMINANCE_CAP so that cream labels hold over it.
  Sea: darker than the land beside it, lighter over the shelf than over the abyss, the sea floor shaded faintly.
  Dithered before it is cut to 8 bits.
* _globe.json: the 1:110m land as rings of longitude and latitude, for an orthographic globe about 280 px across.

Raw downloads are cached under pipeline/terrain_cache/source/atlas/ (gitignored). Nothing is invented: a missing
input stops the build.
"""

import hashlib
import json
import math
import shutil
import subprocess
import sys
import time
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

Image.MAX_IMAGE_PIXELS = None

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "site" / "src" / "pages" / "photography" / "_home"
OUT_JSON = OUT_DIR / "_atlas.json"
OUT_GLOBE = OUT_DIR / "_globe.json"
CACHE = ROOT / "pipeline" / "terrain_cache" / "source" / "atlas"
TRIPMAP_CACHE = ROOT / "pipeline" / "terrain_cache" / "source" / "tripmap"

# --- the projection and the frame ---------------------------------------------------------------------------------

LAT0, LON0 = 48.2082, 16.3738  # Vienna
R = 6371008.8  # the IUGG mean radius, m
PROJ = f"+proj=aeqd +lat_0={LAT0} +lon_0={LON0} +R={R} +units=m +no_defs"
# The frame, in km east and north of Vienna. Asked for: about 5,200 west, 3,600 east, 2,750 north, 2,450 south. That
# is too small for the layout rule below at 1280 x 720 (it needs 5,686 west, 3,791 east, 2,839 south) and at
# 1440 x 900 (2,634 south), so it is widened to the smallest round frame that holds all three windows, at 5 : 3.
FRAME_KM = {"west": -5760.0, "south": -2960.0, "east": 3840.0, "north": 2800.0}
W = 2000  # the map's width in its own units (the SVG viewBox); 4.8 km to a unit
# The layout rule (atlasLayout in _atlas-proj.ts reads it from _atlas.json): Vienna at 60 % across, and the span from
# 250 km north of Abisko to 250 km south of the Draa valley between a top band and a bottom band given in px.
LAYOUT = {
    "vienna_at": 0.6,
    "north": {"name": "Abisko", "lon": 18.85, "lat": 68.35, "pad_km": 250.0},
    "south": {"name": "Draa valley", "lon": -5.77, "lat": 30.37, "pad_km": 250.0},
    "top_px": 0,
    "bottom_px": 120,
}
WINDOWS = ((2000, 1200), (1440, 900), (1280, 720))
CHECK_LL = (35.23, 31.78)  # Jerusalem: the point _atlas-proj.ts checks its own projection against

# --- the coast ----------------------------------------------------------------------------------------------------

CLIP_GEO = (-100.0, -10.0, 120.0, 89.9)  # what is kept of the world before projecting (far outside the frame)
SIMPLIFY_UNITS = 0.22  # Douglas-Peucker tolerance for the coast, in map units (about 1.1 km, half a pixel at 4000)
SIMPLIFY_LAKE_UNITS = 0.35  # and for the lakes, whose line is drawn fainter
MIN_ISLAND_UNITS2 = 2.4  # islands smaller than this (square units; about 55 square km) are left out: grit at this scale
MIN_LAKE_UNITS2 = 21.0  # lakes smaller than about 480 square km are left out
PAD = 6.0  # the clip window is this much larger than the frame, in units, so the edges it adds are never drawn

# --- the relief ---------------------------------------------------------------------------------------------------

RELIEF_W = 4000
RELIEF_SMALL_W = 2000
SS = 2  # the elevation is resampled at twice the larger image, shaded there, and brought down
MASK_SS = 2  # the land is rasterized at this many times that again, for a smooth edge
AZIMUTH = 315.0  # the light, from the north-west

NE = {
    "land": "https://naciscdn.org/naturalearth/10m/physical/ne_10m_land.zip",
    "lakes": "https://naciscdn.org/naturalearth/10m/physical/ne_10m_lakes.zip",
    "land_110m": "https://naciscdn.org/naturalearth/110m/physical/ne_110m_land.zip",
}
ETOPO_DAP = (
    "https://www.ngdc.noaa.gov/thredds/dodsC/global/ETOPO2022/60s/60s_surface_elev_netcdf/"
    "ETOPO_2022_v1_60s_N90W180_surface.nc"
)
ETOPO_CELLS_PER_DEG = 60
ETOPO_CITATION = (
    "NOAA National Centers for Environmental Information. 2022: ETOPO 2022 15 Arc-Second Global Relief Model. "
    "NOAA National Centers for Environmental Information. https://doi.org/10.25921/fd45-gt74"
)  # NOAA's own wording; the build adds the date of access
UA = {"User-Agent": "jackriddle-photography-site-build/0.1"}

FRAME_M = {k: v * 1000 for k, v in FRAME_KM.items()}
FW = FRAME_M["east"] - FRAME_M["west"]
FH = FRAME_M["north"] - FRAME_M["south"]
H = round(W * FH / FW, 3)
H = int(H) if H == int(H) else H
UNITS_PER_M = W / FW
KM_PER_UNIT = FW / W / 1000


def fwd(lon, lat):
    """Spherical azimuthal equidistant, metres east and north of Vienna (arrays or numbers; _atlas-proj.ts does the same)."""
    p0 = math.radians(LAT0)
    p = np.radians(np.asarray(lat, dtype=np.float64))
    dl = np.radians(np.asarray(lon, dtype=np.float64) - LON0)
    cc = math.sin(p0) * np.sin(p) + math.cos(p0) * np.cos(p) * np.cos(dl)
    c = np.arccos(np.clip(cc, -1.0, 1.0))
    with np.errstate(invalid="ignore", divide="ignore"):
        k = np.where(c < 1e-12, 1.0, c / np.sin(c))
    return R * k * np.cos(p) * np.sin(dl), R * k * (math.cos(p0) * np.sin(p) - math.sin(p0) * np.cos(p) * np.cos(dl))


def inv(x, y):
    x = np.asarray(x, dtype=np.float64)
    y = np.asarray(y, dtype=np.float64)
    rho = np.hypot(x, y)
    c = rho / R
    p0 = math.radians(LAT0)
    with np.errstate(invalid="ignore", divide="ignore"):
        yr = np.where(rho < 1e-9, 0.0, y / rho)
    lat = np.arcsin(np.clip(np.cos(c) * math.sin(p0) + yr * np.sin(c) * math.cos(p0), -1.0, 1.0))
    lon = math.radians(LON0) + np.arctan2(x * np.sin(c), rho * math.cos(p0) * np.cos(c) - y * math.sin(p0) * np.sin(c))
    lon = np.where(rho < 1e-9, math.radians(LON0), lon)
    return np.degrees(lon), np.degrees(lat)


def to_units(lon, lat):
    x, y = fwd(lon, lat)
    return (x - FRAME_M["west"]) * UNITS_PER_M, (FRAME_M["north"] - y) * UNITS_PER_M


def geo_bbox(margin=1.0):
    """The frame's extent in longitude and latitude (its edges are curves; sampled), out to whole degrees."""
    t = np.linspace(0, 1, 401)
    xs = np.concatenate([FRAME_M["west"] + t * FW, FRAME_M["west"] + t * FW, np.full_like(t, FRAME_M["west"]), np.full_like(t, FRAME_M["east"])])
    ys = np.concatenate([np.full_like(t, FRAME_M["south"]), np.full_like(t, FRAME_M["north"]), FRAME_M["south"] + t * FH, FRAME_M["south"] + t * FH])
    lon, lat = inv(xs, ys)
    return (math.floor(lon.min() - margin), math.floor(lat.min() - margin), math.ceil(lon.max() + margin), math.ceil(lat.max() + margin))


def run(cmd):
    print("$", " ".join(c if len(c) < 120 else c[:60] + " ..." for c in cmd[:14]), file=sys.stderr)
    subprocess.run(cmd, check=True)


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 22), b""):
            h.update(block)
    return h.hexdigest()


def now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def say(*a):
    print(*a, file=sys.stderr, flush=True)


# --- fetch --------------------------------------------------------------------------------------------------------

def get(url, timeout=180, tries=4):
    for attempt in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout).read()
        except Exception as err:  # a dropped connection: wait and ask again
            if attempt == tries - 1:
                raise
            say(f"  retry {attempt + 1}: {err}")
            time.sleep(4 * (attempt + 1))


def etopo_window():
    west, south, east, north = geo_bbox()
    n = ETOPO_CELLS_PER_DEG
    return {
        "west": west, "south": south, "east": east, "north": north,
        "i0": (south + 90) * n, "i1": (north + 90) * n - 1,  # rows, south first as the file has them
        "j0": (west + 180) * n, "j1": (east + 180) * n - 1,
    }


def etopo_path():
    w = etopo_window()
    return CACHE / f"etopo2022_60s_surface_{w['west']}_{w['south']}_{w['east']}_{w['north']}.f32"


def fetch(refetch=False):
    CACHE.mkdir(parents=True, exist_ok=True)
    log_path = CACHE / "fetched.json"
    log = json.loads(log_path.read_text()) if log_path.exists() and not refetch else {}
    for key, url in NE.items():
        dest = CACHE / Path(url).name
        if dest.exists() and not refetch and key in log:
            continue
        cached = TRIPMAP_CACHE / dest.name
        trip_log = TRIPMAP_CACHE / "fetched.json"
        if cached.exists() and not refetch:  # the Australia map already fetched this one
            shutil.copyfile(cached, dest)
            was = json.loads(trip_log.read_text()).get(key, {}) if trip_log.exists() else {}
            log[key] = {"url": url, "fetched_at": was.get("fetched_at"), "sha256": sha256(dest), "copied_from": str(cached.relative_to(ROOT))}
        else:
            dest.write_bytes(get(url))
            log[key] = {"url": url, "fetched_at": now(), "sha256": sha256(dest)}
        log_path.write_text(json.dumps(log, indent=1) + "\n")
    dem = etopo_path()
    if not dem.exists() or refetch or log.get("etopo", {}).get("file") != dem.name:
        w = etopo_window()
        rows, cols = w["i1"] - w["i0"] + 1, w["j1"] - w["j0"] + 1
        out = np.lib.format.open_memmap(dem.with_suffix(".part.npy"), mode="w+", dtype="<f4", shape=(rows, cols))
        step = 480
        for a in range(w["i0"], w["i1"] + 1, step):
            b = min(a + step - 1, w["i1"])
            url = f"{ETOPO_DAP}.dods?z.z%5B{a}:{b}%5D%5B{w['j0']}:{w['j1']}%5D"
            raw = get(url, timeout=600)
            at = raw.index(b"\nData:\n") + 7
            n = int.from_bytes(raw[at : at + 4], "big")
            if n != (b - a + 1) * cols or int.from_bytes(raw[at + 4 : at + 8], "big") != n:
                raise SystemExit(f"ETOPO: unexpected answer for rows {a} to {b}")
            block = np.frombuffer(raw, dtype=">f4", count=n, offset=at + 8).reshape(b - a + 1, cols)
            out[a - w["i0"] : b - w["i0"] + 1] = block
            say(f"  ETOPO rows {a} to {b} of {w['i0']} to {w['i1']}: {len(raw) / 1e6:.1f} MB")
        out.flush()
        np.asarray(out)[::-1].astype("<f4").tofile(dem)  # north first
        del out
        dem.with_suffix(".part.npy").unlink()
        log["etopo"] = {
            "source": "NOAA NCEI ETOPO 2022, 60 arc-second, ice surface",
            "url": ETOPO_DAP,
            "read": f"OPeNDAP, z[{w['i0']}:{w['i1']}][{w['j0']}:{w['j1']}] (rows from the south, columns from the west), in blocks of {step} rows",
            "window": {k: w[k] for k in ("west", "south", "east", "north")},
            "rows": rows,
            "cols": cols,
            "file": dem.name,
            "fetched_at": now(),
            "sha256": sha256(dem),
        }
        log_path.write_text(json.dumps(log, indent=1) + "\n")
    return log


# --- geometry -----------------------------------------------------------------------------------------------------

def ogr_geojson(zip_name, clip=CLIP_GEO):
    out = CACHE / (Path(zip_name).stem + ".clip.geojson")
    out.unlink(missing_ok=True)
    cmd = ["ogr2ogr", "-f", "GeoJSON", str(out), f"/vsizip/{CACHE / zip_name}"]
    if clip:
        cmd += ["-spat", *map(str, clip), "-clipsrc", *map(str, clip)]
    run(cmd)
    return json.loads(out.read_text())


def ne_version(key):
    """A Natural Earth download's own version, from the VERSION file inside it."""
    name = Path(NE[key]).name
    with zipfile.ZipFile(CACHE / name) as z:
        return z.read(Path(name).stem + ".VERSION.txt").decode().strip()


def polys_of(geom):
    if geom is None:
        return []
    if geom["type"] == "Polygon":
        return [geom["coordinates"]]
    if geom["type"] == "MultiPolygon":
        return geom["coordinates"]
    return []


def densify(ring, step=0.5):
    """Points along any edge longer than `step` degrees: the edges the clip added run along a parallel or a meridian,
    which is a curve on the map."""
    a = np.asarray(ring, dtype=np.float64)[:, :2]
    out = [a[:1]]
    for p, q in zip(a[:-1], a[1:]):
        n = int(max(abs(q[0] - p[0]), abs(q[1] - p[1])) // step)
        if n:
            t = np.arange(1, n + 1)[:, None] / (n + 1)
            out.append(p + t * (q - p))
        out.append(q[None])
    return np.concatenate(out)


def clip_ring(pts, x0, y0, x1, y1):
    """Sutherland-Hodgman against a rectangle (map units). The clip window is larger than the frame, so the edges it
    adds lie outside the drawn map."""
    def clip(points, inside, cross):
        out = []
        for i, cur in enumerate(points):
            prev = points[i - 1]
            if inside(cur):
                if not inside(prev):
                    out.append(cross(prev, cur))
                out.append(cur)
            elif inside(prev):
                out.append(cross(prev, cur))
        return out

    def at_x(xc):
        return lambda a, b: (xc, a[1] + (b[1] - a[1]) * (xc - a[0]) / (b[0] - a[0]))

    def at_y(yc):
        return lambda a, b: (a[0] + (b[0] - a[0]) * (yc - a[1]) / (b[1] - a[1]), yc)

    for inside, cross in (
        (lambda p: p[0] >= x0, at_x(x0)),
        (lambda p: p[0] <= x1, at_x(x1)),
        (lambda p: p[1] >= y0, at_y(y0)),
        (lambda p: p[1] <= y1, at_y(y1)),
    ):
        if not pts:
            break
        pts = clip(pts, inside, cross)
    return pts


def simplify(points, tol):
    """Douglas-Peucker in map units; keeps both ends."""
    n = len(points)
    if n <= 3:
        return points
    a = np.asarray(points, dtype=np.float64)
    keep = np.zeros(n, dtype=bool)
    keep[0] = keep[-1] = True
    stack = [(0, n - 1)]
    while stack:
        i, j = stack.pop()
        if j - i < 2:
            continue
        seg = a[j] - a[i]
        length = math.hypot(seg[0], seg[1])
        rel = a[i + 1 : j] - a[i]
        d = np.hypot(rel[:, 0], rel[:, 1]) if length == 0 else np.abs(seg[1] * rel[:, 0] - seg[0] * rel[:, 1]) / length
        k = int(d.argmax())
        if d[k] > tol:
            keep[i + 1 + k] = True
            stack += [(i, i + 1 + k), (i + 1 + k, j)]
    return [points[i] for i in np.flatnonzero(keep)]


def area(pts):
    a = np.asarray(pts, dtype=np.float64)
    return 0.5 * float(np.sum(np.roll(a[:, 0], 1) * a[:, 1] - a[:, 0] * np.roll(a[:, 1], 1)))


def path(polys):
    def f(v):
        return f"{v:.1f}".rstrip("0").rstrip(".")

    out = []
    for poly in polys:
        for ring in poly:
            # relative moves after the first point: shorter than absolute ones over a 2000-unit map
            parts = [f"M{f(ring[0][0])} {f(ring[0][1])}"]
            px, py = round(ring[0][0], 1), round(ring[0][1], 1)
            seg = []
            for x, y in ring[1:]:
                rx, ry = round(x, 1), round(y, 1)
                if rx == px and ry == py:
                    continue
                seg.append(f"{f(rx - px)} {f(ry - py)}")
                px, py = rx, ry
            parts.append("l" + " ".join(seg) + "z" if seg else "z")
            out.append("".join(parts))
    return "".join(out)


def polygons(zip_name, min_area, tol, where=None):
    """A layer's polygons inside the frame, in map units: each a list of rings (the outer one first), clipped to the
    frame and simplified, the small ones left out; largest first."""
    gj = ogr_geojson(zip_name)
    x0, y0, x1, y1 = -PAD, -PAD, W + PAD, H + PAD
    out = []
    for feat in gj["features"]:
        if where and not where(feat.get("properties") or {}):
            continue
        for poly in polys_of(feat["geometry"]):
            rings = []
            for k, ring in enumerate(poly):
                s = ring_in_frame(ring, x0, y0, x1, y1, tol)
                # a small island is left out with its holes; a small hole (a lagoon in the land layer) is filled in
                if s is None or abs(area(s)) < (min_area if k == 0 else MIN_LAKE_UNITS2):
                    if k == 0:
                        break
                    continue
                rings.append(s)
            if rings:
                out.append(rings)
    out.sort(key=lambda rings: -abs(area(rings[0])))
    return out


def ring_in_frame(ring, x0, y0, x1, y1, tol):
    """One ring of longitude and latitude as map units, clipped to the window and simplified; None if nothing is left."""
    ll = densify(ring)
    ux, uy = to_units(ll[:, 0], ll[:, 1])
    if ux.max() < x0 or ux.min() > x1 or uy.max() < y0 or uy.min() > y1:
        return None
    pts = list(zip(ux.tolist(), uy.tolist()))
    if pts[0] == pts[-1]:
        pts = pts[:-1]
    c = clip_ring(pts, x0, y0, x1, y1)
    if len(c) < 3:
        return None
    s = simplify(c + [c[0]], tol)[:-1]
    return s if len(s) >= 3 else None


def land_and_lakes():
    land = polygons(Path(NE["land"]).name, MIN_ISLAND_UNITS2, SIMPLIFY_UNITS)
    lakes = polygons(Path(NE["lakes"]).name, MIN_LAKE_UNITS2, SIMPLIFY_LAKE_UNITS)
    # only lakes whose centre is inside the frame
    lakes = [p for p in lakes if 0 < np.mean([q[0] for q in p[0]]) < W and 0 < np.mean([q[1] for q in p[0]]) < H]
    return land, lakes


# --- relief -------------------------------------------------------------------------------------------------------

def load_etopo(log):
    e = log["etopo"]
    z = np.fromfile(CACHE / e["file"], dtype="<f4").reshape(e["rows"], e["cols"])
    return z, e["window"]


def warp(log, rewarp=False):
    """The elevation on the map's own grid at SS times the larger image, float32 rows north first (cached)."""
    cols, rows = RELIEF_W * SS, round(RELIEF_W * SS * FH / FW)
    cache = CACHE / f"warp_{cols}x{rows}.npy"
    meta = cache.with_suffix(".json")
    key = {"proj": PROJ, "frame_m": FRAME_M, "etopo": log["etopo"]["sha256"], "cols": cols, "rows": rows}
    if cache.exists() and meta.exists() and json.loads(meta.read_text()) == key and not rewarp:
        return np.load(cache)
    src, win = load_etopo(log)
    n = ETOPO_CELLS_PER_DEG
    cell_m = FW / cols
    # Where a source cell is narrower east to west than a target cell (north of about 50 N), average along the row
    # first, so the resampling does not alias: a Gaussian of the missing width, row band by row band.
    src = src.copy()
    band = 2 * n
    for a in range(0, src.shape[0], band):
        lat = win["north"] - (a + band / 2) / n
        ew = math.radians(1 / n) * R * math.cos(math.radians(lat))
        ratio = cell_m / ew
        if ratio > 1.05:
            sigma = 0.5 * math.sqrt(ratio * ratio - 1)
            k = cv2.getGaussianKernel(2 * int(math.ceil(3 * sigma)) + 1, sigma)
            src[a : a + band] = cv2.sepFilter2D(src[a : a + band], -1, k.T, np.ones((1, 1)), borderType=cv2.BORDER_REPLICATE)
    out = np.empty((rows, cols), dtype=np.float32)
    xs = FRAME_M["west"] + (np.arange(cols) + 0.5) * cell_m
    strip = 400
    for r0 in range(0, rows, strip):
        r1 = min(rows, r0 + strip)
        ys = FRAME_M["north"] - (np.arange(r0, r1) + 0.5) * cell_m
        lon, lat = inv(*np.meshgrid(xs, ys))
        mx = ((lon - win["west"]) * n - 0.5).astype(np.float32)
        my = ((win["north"] - lat) * n - 0.5).astype(np.float32)
        if mx.min() < 0 or my.min() < 0 or mx.max() > src.shape[1] - 1 or my.max() > src.shape[0] - 1:
            raise SystemExit("the elevation window does not cover the frame")
        out[r0:r1] = cv2.remap(src, mx, my, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    np.save(cache, out)
    meta.write_text(json.dumps(key))
    return out


def raster(polys, cols, rows):
    """Polygons (map units) as coverage 0 to 1 on a cols x rows grid: drawn MASK_SS times larger and averaged down.
    Largest first, each outer ring then its holes, so an island in a lake in the land survives."""
    k = MASK_SS
    img = Image.new("L", (cols * k, rows * k), 0)
    draw = ImageDraw.Draw(img)
    s = cols * k / W
    for rings in polys:
        for i, ring in enumerate(rings):
            draw.polygon([(x * s, y * s) for x, y in ring], fill=0 if i else 255)
    a = np.asarray(img, dtype=np.uint8).reshape(rows, k, cols, k).astype(np.float32).mean(axis=(1, 3)) / 255
    return a


def blur(a, sigma):
    return cv2.GaussianBlur(a, (0, 0), sigmaX=sigma, sigmaY=sigma, borderType=cv2.BORDER_REPLICATE) if sigma > 0 else a


def gradient(z, cell):
    """Horn's slopes: east and north, as rise over run."""
    zz = np.pad(z, 1, mode="edge")
    a, b, c = zz[:-2, :-2], zz[:-2, 1:-1], zz[:-2, 2:]
    d, f = zz[1:-1, :-2], zz[1:-1, 2:]
    g, h, i = zz[2:, :-2], zz[2:, 1:-1], zz[2:, 2:]
    dzdx = ((c + 2 * f + i) - (a + 2 * d + g)) / (8 * cell)
    dzdn = ((a + 2 * b + c) - (g + 2 * h + i)) / (8 * cell)
    return dzdx, dzdn


def toward_light(z, cell, azimuth=AZIMUTH):
    """The slope toward the light, as rise over run: above zero where the ground faces it, below where it faces away."""
    dzdx, dzdn = gradient(z, cell)
    az = math.radians(azimuth)
    return (-dzdx * math.sin(az) - dzdn * math.cos(az)).astype(np.float32)


# The tones, sRGB 0 to 255. The page round the map is about #0b0d0d; the abyss sits just above it.
TONE = {
    "abyss": (7, 10, 12),
    "shelf": (20, 28, 33),
    "land_low": (33, 37, 36),
    "land_high": (72, 70, 64),
    "light": (97, 95, 87),
    "shadow": (8, 10, 11),
}
# The land's shading: the slope toward the light at four scales of smoothing (sigma in km), each through tanh(slope /
# full), then added and cut at full light and full shadow. Measured on this grid, the 90th percentile of slope is 0.30
# in the Alps, 0.15 round Abisko, 0.05 in the German uplands and 0.008 on the Polish plain: the unsmoothed scale is
# set so the Alps do not all reach full tone (their ridges stay separate), the smoothed ones so that a whole range has
# a lit side and a shaded side, and a plain stays flat.
SCALES = (
    {"sigma_km": 0.0, "full": 0.24, "weight": 0.75},
    {"sigma_km": 1.5, "full": 0.12, "weight": 0.35},
    {"sigma_km": 4.0, "full": 0.045, "weight": 0.36},
    {"sigma_km": 10.0, "full": 0.018, "weight": 0.32},
)
SECOND_LIGHT = {"azimuth": (AZIMUTH + 60) % 360, "sigma_km": 1.2, "full": 0.18, "weight": 0.12}  # weak, from the north-north-east
LIT_GAMMA = 0.75  # lifts the half-lit slopes a little
TINT_TOP_M = 2600.0  # the ground is at its lightest from here up
TINT_GAMMA = 0.7  # below one: the uplands lift off the plains early
SEA = {
    "smooth_km": 2.6,  # the sea floor is smoothed by this before anything else (ship-track noise)
    # tone by depth: the shelf falls off as exp(-depth / shelf_m); under it a slow ramp from deep_from_m to deep_to_m,
    # so a mid-ocean ridge at 2,500 m stands a little lighter than an abyssal plain at 5,000 m
    "shelf_m": 700.0, "shelf_weight": 0.62, "deep_from_m": 1500.0, "deep_to_m": 5500.0,
    "scales": ({"sigma_km": 0.0, "full": 0.06, "weight": 0.6}, {"sigma_km": 7.2, "full": 0.02, "weight": 0.4}),
    "lit": 0.46, "dark": 0.28,  # how far the floor's shading moves the tone, as a share of abyss-to-shelf
}

# The lightness cap: no land pixel is drawn lighter than this relative luminance (WCAG), so the cream label ink #ebe7e0
# (relative luminance 0.802) holds at least (0.802 + 0.05) / (cap + 0.05) = 5.3 over it before the image is compressed;
# what the compressed files hold is measured and written to _atlas.json.
LUMINANCE_CAP = 0.112
UNSHARP = {"amount": 0.35, "sigma_px": 1.0}
INK = (0xEB, 0xE7, 0xE0)


def rel_luminance(rgb):
    c = np.asarray(rgb, dtype=np.float64) / 255
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return lin[..., 0] * 0.2126 + lin[..., 1] * 0.7152 + lin[..., 2] * 0.0722


def relief_tone(z, cell, scales, second=None):
    """Minus one (full shadow) to one (full light)."""
    tone = np.zeros(z.shape, dtype=np.float32)
    for s in scales:
        tone += np.float32(s["weight"]) * np.tanh(toward_light(blur(z, s["sigma_km"] * 1000 / cell), cell) / np.float32(s["full"]))
    if second:
        tone += np.float32(second["weight"]) * np.tanh(
            toward_light(blur(z, second["sigma_km"] * 1000 / cell), cell, second["azimuth"]) / np.float32(second["full"])
        )
    return tone


def shade(z, land, cell):
    """The frame (or a window of it) as float RGB (sRGB 0 to 255) at the elevation's grid; `cell` is a cell's side in m."""

    def c(name):
        return np.asarray(TONE[name], dtype=np.float32)

    # --- land
    zl = np.where(land > 0.5, z, 0).astype(np.float32)
    tone = relief_tone(zl, cell, SCALES, SECOND_LIGHT)
    base = c("land_low") + (np.clip(zl / TINT_TOP_M, 0, 1) ** TINT_GAMMA)[..., None] * (c("land_high") - c("land_low"))
    del zl
    lit, dark = (np.clip(tone, 0, 1) ** LIT_GAMMA)[..., None], np.clip(-tone, 0, 1)[..., None]
    del tone
    rgb_land = base + lit * (c("light") - base) - dark * (base - c("shadow"))
    del base, lit, dark

    # --- sea: lighter over the shelf, darker over the abyss, the floor shaded faintly
    zs = blur(np.minimum(z, 0).astype(np.float32), SEA["smooth_km"] * 1000 / cell)
    ramp = np.clip((-zs - SEA["deep_from_m"]) / (SEA["deep_to_m"] - SEA["deep_from_m"]), 0, 1)
    g = SEA["shelf_weight"] * np.exp(zs / SEA["shelf_m"]) + (1 - SEA["shelf_weight"]) * (1 - ramp * ramp * (3 - 2 * ramp))
    del ramp
    floor = relief_tone(zs, cell, SEA["scales"])
    del zs
    g = g + SEA["lit"] * np.clip(floor, 0, 1) - SEA["dark"] * np.clip(-floor, 0, 1)
    del floor
    rgb_sea = c("abyss") + np.clip(g, 0, 1.25)[..., None] * (c("shelf") - c("abyss"))
    del g

    return rgb_sea + land[..., None] * (rgb_land - rgb_sea)


def cap_luminance(rgb):
    """A shoulder under the cap: luminance above 0.8 of the cap is eased toward the cap and never reaches it (sRGB
    values in and out; the scaling is done in linear light, so the hue holds)."""
    lum = rel_luminance(rgb)
    knee = LUMINANCE_CAP * 0.8
    over = lum > knee
    if over.any():
        c = rgb[over] / 255
        lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
        l = lum[over]
        room = LUMINANCE_CAP - knee
        lin = lin * ((knee + room * (1 - np.exp(-(l - knee) / room))) / l)[..., None]
        rgb[over] = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055) * 255
    return rgb


def down(a, k):
    rows, cols = a.shape[:2]
    return a.reshape(rows // k, k, cols // k, k, -1).mean(axis=(1, 3))


def down_sharp(rgb, k):
    """Down by k with a Lanczos kernel (sharper than the mean of k x k), then a light unsharp mask."""
    size = (rgb.shape[1] // k, rgb.shape[0] // k)
    a = np.stack([np.asarray(Image.fromarray(np.ascontiguousarray(rgb[..., i], dtype=np.float32), "F").resize(size, Image.LANCZOS)) for i in range(3)], -1)
    a = a + UNSHARP["amount"] * (a - blur(a, UNSHARP["sigma_px"]))
    return np.clip(a, 0, 255).astype(np.float32)


def dither(rgb, seed):
    """To 8 bits with triangular noise of one step, so the sea's slow gradients do not band."""
    rng = np.random.default_rng(seed)
    noise = rng.random(rgb.shape[:2], dtype=np.float32) - rng.random(rgb.shape[:2], dtype=np.float32)
    return np.clip(np.round(rgb + noise[..., None]), 0, 255).astype(np.uint8)


def relief(log, land_polys, lake_polys, rewarp=False, preview=None):
    z = warp(log, rewarp)
    rows, cols = z.shape
    if float(z.max()) < 2000 or float(z.min()) > -3000:
        raise SystemExit("the elevation has no relief in the frame: refusing to draw a flat map")
    land = raster(land_polys, cols, rows)
    if lake_polys:
        land = land * (1 - raster(lake_polys, cols, rows))
    rgb = shade(z, land, FW / cols)
    big = cap_luminance(down_sharp(rgb, SS))
    small = cap_luminance(down_sharp(rgb, SS * RELIEF_W // RELIEF_SMALL_W))
    del rgb
    land_big = down(land[..., None], SS)[..., 0]
    out = []
    for width, arr, quality, seed in ((RELIEF_W, big, QUALITY[RELIEF_W], 7), (RELIEF_SMALL_W, small, QUALITY[RELIEF_SMALL_W], 11)):
        dest = (Path(preview) if preview else OUT_DIR) / f"_atlas-relief-{width}.webp"
        img = Image.fromarray(dither(arr, seed), "RGB")
        img.save(dest, "WEBP", quality=quality, method=6)
        if preview:
            img.save(dest.with_suffix(".png"))
        back = np.asarray(Image.open(dest).convert("RGB"), dtype=np.float64)
        lum = rel_luminance(back)
        mask = land_big > 0.5 if width == RELIEF_W else down(land_big[..., None], 2)[..., 0] > 0.5
        out.append({
            "file": dest.name,
            "width": img.size[0],
            "height": img.size[1],
            "bytes": dest.stat().st_size,
            "sha256": sha256(dest),
            "quality": quality,
            "km_per_px": round(FW / 1000 / img.size[0], 3),
            "land_luminance_max": round(float(lum[mask].max()), 4),
            "land_luminance_p999": round(float(np.quantile(lum[mask], 0.999)), 4),
            "land_luminance_median": round(float(np.median(lum[mask])), 4),
            "sea_luminance_median": round(float(np.median(lum[~mask])), 4),
        })
    return out, float(z.max()), float(z.min())


QUALITY = {RELIEF_W: 95, RELIEF_SMALL_W: 96}


# --- the globe ----------------------------------------------------------------------------------------------------

GLOBE_TOL_DEG = 0.2
GLOBE_MIN_AREA_DEG2 = 0.8


def globe(log):
    gj = ogr_geojson(Path(NE["land_110m"]).name, clip=None)
    rings = []
    for feat in gj["features"]:
        for poly in polys_of(feat["geometry"]):
            for k, ring in enumerate(poly):  # the outer ring, then any holes (at this scale, the Caspian Sea)
                r = [(float(p[0]), float(p[1])) for p in ring]
                s = simplify(r, GLOBE_TOL_DEG)
                if len(s) < 4 or abs(area(s[:-1])) < GLOBE_MIN_AREA_DEG2:  # in square degrees: a rough measure, to drop specks
                    continue
                rings.append({"hole": k > 0, "pts": s})
    rings.sort(key=lambda r: -len(r["pts"]))
    doc = {
        "$comment": "Written by pipeline/home_atlas.py; do not edit. Land for the rail's globe: rings of [longitude, latitude] in degrees, closed (the first point is not repeated); holes (the Caspian Sea) listed in `holes`. Antarctica's ring runs down the antimeridian to the pole and back, which is a closed ring on a sphere.",
        "source": {
            "name": f"Natural Earth 1:110m land, v{ne_version('land_110m')}",
            "url": NE["land_110m"],
            "licence": "public domain",
            "licence_url": "https://www.naturalearthdata.com/about/terms-of-use/",
            **{k: v for k, v in log.get("land_110m", {}).items() if k in ("fetched_at", "sha256")},
        },
        "simplified_deg": GLOBE_TOL_DEG,
        "rings": [[[round(x, 1), round(y, 1)] for x, y in r["pts"][:-1]] for r in rings if not r["hole"]],
        "holes": [[[round(x, 1), round(y, 1)] for x, y in r["pts"][:-1]] for r in rings if r["hole"]],
    }
    OUT_GLOBE.write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False) + "\n")
    return len(doc["rings"]), sum(len(r) for r in doc["rings"]) + sum(len(r) for r in doc["holes"])


# --- build --------------------------------------------------------------------------------------------------------

def layout_check():
    """The layout rule at the three windows: km per px, and whether the frame holds it without showing an edge."""
    n, s = LAYOUT["north"], LAYOUT["south"]
    y_top = float(fwd(n["lon"], n["lat"])[1]) / 1000 + n["pad_km"]
    y_bot = float(fwd(s["lon"], s["lat"])[1]) / 1000 - s["pad_km"]
    out = []
    for w, h in WINDOWS:
        kpp = (y_top - y_bot) / (h - LAYOUT["top_px"] - LAYOUT["bottom_px"])
        need = {
            "west": LAYOUT["vienna_at"] * w * kpp,
            "east": (1 - LAYOUT["vienna_at"]) * w * kpp,
            "north": y_top + LAYOUT["top_px"] * kpp,
            "south": (h - LAYOUT["top_px"]) * kpp - y_top,
        }
        have = {"west": -FRAME_KM["west"], "east": FRAME_KM["east"], "north": FRAME_KM["north"], "south": -FRAME_KM["south"]}
        fits = all(need[k] <= have[k] for k in need)
        out.append({"window": [w, h], "km_per_px": round(kpp, 4), "needs_km": {k: round(v) for k, v in need.items()}, "fits": fits})
        if not fits:
            raise SystemExit(f"the frame is too small for {w} x {h}: needs {need}")
    return out


def build(log, rewarp=False, preview=None):
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    windows = layout_check()
    land_polys, lake_polys = land_and_lakes()
    images, zmax, zmin = relief(log, land_polys, lake_polys, rewarp, preview)
    if preview:
        say(json.dumps(images, indent=1))
        return
    globe_rings, globe_points = globe(log)
    vx, vy = (float(v) for v in to_units(LON0, LAT0))
    ax, ay = (float(v) for v in to_units(LAYOUT["north"]["lon"], LAYOUT["north"]["lat"]))
    cap_contrast = (rel_luminance(INK) + 0.05) / (max(i["land_luminance_max"] for i in images) + 0.05)
    if cap_contrast < 4.5:
        raise SystemExit(f"the brightest land in the compressed images leaves the label ink only {cap_contrast:.2f}: lower LUMINANCE_CAP")
    doc = {
        "$comment": "Written by pipeline/home_atlas.py; do not edit. Read by _atlas-proj.ts (the projection block) and by whatever draws the atlas.",
        "projection": {
            "kind": "azimuthal equidistant on a sphere, centred on Vienna, north up at the centre",
            "proj": PROJ,
            "lat0": LAT0,
            "lon0": LON0,
            "radius_m": R,
            "frame_km": FRAME_KM,
            "width": W,
            "height": H,
            "km_per_unit": KM_PER_UNIT,
            "vienna_xy": [round(vx, 4), round(vy, 4)],
            "check": {"name": "Jerusalem", "lon": CHECK_LL[0], "lat": CHECK_LL[1], "xy": [round(float(v), 4) for v in to_units(*CHECK_LL)]},
            "check_distance": {
                "name": "Vienna to Abisko, straight line on the sphere",
                "lon": LAYOUT["north"]["lon"],
                "lat": LAYOUT["north"]["lat"],
                "km": round(math.hypot(ax - vx, ay - vy) * KM_PER_UNIT, 2),
            },
            "layout": {**LAYOUT, "windows": windows},
        },
        "land": path(land_polys),
        "lakes": path(lake_polys),
        "coast": {
            "simplified_units": SIMPLIFY_UNITS,
            "lakes_simplified_units": SIMPLIFY_LAKE_UNITS,
            "min_island_units2": MIN_ISLAND_UNITS2,
            "min_lake_units2": MIN_LAKE_UNITS2,
            "land_polygons": len(land_polys),
            "land_points": sum(len(r) for p in land_polys for r in p),
            "lakes": len(lake_polys),
        },
        "relief": {
            "images": images,
            "method": "Horn's slopes on the elevation resampled (bicubic) to the map's grid at twice the larger image; the slope toward the light at four scales of smoothing and a weak second light, each through tanh, added; brought down with a Lanczos kernel and a light unsharp mask; the ground lightens with height; the sea's tone by depth with the floor shaded faintly; triangular dither before 8 bits",
            "azimuth_deg": AZIMUTH,
            "scales": SCALES,
            "second_light": SECOND_LIGHT,
            "tint_top_m": TINT_TOP_M,
            "tint_gamma": TINT_GAMMA,
            "unsharp": UNSHARP,
            "lit_gamma": LIT_GAMMA,
            "sea": SEA,
            "source_cell": "60 arc-seconds: 1.85 km north to south, 1.85 km x cos(latitude) east to west",
            "highest_m": round(zmax),
            "deepest_m": round(zmin),
            "tones_srgb": TONE,
            "luminance_cap": LUMINANCE_CAP,
            "ink": "#ebe7e0",
            "ink_contrast_over_brightest_land": round(float(cap_contrast), 2),
        },
        "sources": [
            {
                "name": f"Natural Earth 1:10m land, v{ne_version('land')}",
                "use": "the coast and islands",
                "url": NE["land"],
                "licence": "public domain",
                "licence_url": "https://www.naturalearthdata.com/about/terms-of-use/",
                **{k: v for k, v in log.get("land", {}).items() if k in ("fetched_at", "sha256")},
            },
            {
                "name": f"Natural Earth 1:10m lakes, v{ne_version('lakes')}",
                "use": "the large lakes",
                "url": NE["lakes"],
                "licence": "public domain",
                "licence_url": "https://www.naturalearthdata.com/about/terms-of-use/",
                **{k: v for k, v in log.get("lakes", {}).items() if k in ("fetched_at", "sha256")},
            },
            {
                "name": "NOAA NCEI ETOPO 2022 Global Relief Model, 60 arc-second, ice surface",
                "use": "the relief: land heights and sea-floor depths",
                "url": ETOPO_DAP,
                "read": log["etopo"]["read"],
                "window": log["etopo"]["window"],
                "licence": "CC0 1.0: not subject to copyright in the United States, and NOAA waives any copyright and related rights worldwide; NOAA asks for the citation in `notice`",
                "licence_url": "https://doi.org/10.25921/fd45-gt74",
                "notice": f"{ETOPO_CITATION}. Accessed {log['etopo']['fetched_at'][:10]}.",
                "caution": "not to be used for navigation",
                **{k: v for k, v in log.get("etopo", {}).items() if k in ("fetched_at", "sha256")},
            },
        ],
        "attribution": [
            "Coast and lakes from Natural Earth (public domain)",
            f"Relief and sea floor: {ETOPO_CITATION}. Accessed {log['etopo']['fetched_at'][:10]}.",
        ],
    }
    OUT_JSON.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    say(
        f"atlas: {W} x {H} units, {KM_PER_UNIT} km to a unit; land {doc['coast']['land_polygons']} polygons, "
        f"{doc['coast']['land_points']} points, {len(doc['land']) // 1024} KB; lakes {len(lake_polys)}, {len(doc['lakes']) // 1024} KB; "
        + "; ".join(f"{i['file']} {i['width']} x {i['height']} {i['bytes'] // 1024} KB" for i in images)
        + f"; highest {zmax:.0f} m, deepest {zmin:.0f} m; brightest land {max(i['land_luminance_max'] for i in images)} "
        f"(ink contrast {cap_contrast:.2f}); globe {globe_rings} rings, {globe_points} points, {OUT_GLOBE.stat().st_size // 1024} KB"
    )


if __name__ == "__main__":
    preview = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--preview=")), None)
    build(fetch(refetch="--refetch" in sys.argv), rewarp="--rewarp" in sys.argv, preview=preview)

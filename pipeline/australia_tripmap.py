"""The Australia room's trip map (October 2, 2026): south-east Australia, small, for the rail at the opener.

CLI (run by hand, once; the outputs are committed):
    python3 pipeline/australia_tripmap.py            # fetch what is not cached, then build
    python3 pipeline/australia_tripmap.py --refetch  # fetch everything again

Data, open and fetched without an account or key:
* The coast: Natural Earth 1:10m land polygons (ne_10m_land, v5.1.1), public domain
  (https://www.naturalearthdata.com/about/terms-of-use/). The Victoria-New South Wales border from Natural Earth's
  1:10m admin-1 lines, same terms.
* The relief: Copernicus DEM GLO-90 (the 3 arc-second Cloud Optimized GeoTIFFs in the AWS Open Data bucket
  `copernicus-dem-90m`), read through GDAL at its internal overview of about 300 m and resampled. It is a surface
  model, heights above the EGM2008 geoid. Licence: the Copernicus DEM licence (GLO-90 free of charge to the public),
  with its required notice in `attribution` below.

The map is drawn on a sphere (radius 6,371,008.8 m) in an azimuthal equidistant projection centred on the library
photographs' place in Melbourne (content.json, australia-20260316-001), north up there: every straight line from
Melbourne on the map is the shortest path over the Earth and is at true scale, so the rail's straight-line distances
from Melbourne can be drawn as plain lines. Elsewhere the scale is true to within 0.3 % across the frame.

Writes, next to the room (site/src/pages/photography/australia/):
* _tripmap.json: the projection and frame, the land and the border as SVG paths in the map's own units
  (W = 280 wide, as the rail's other instruments), the relief image's description, and the sources and notices.
* _tripmap-relief.webp: the relief as one transparent overlay for the land (a warm dark where slopes face away from a
  light in the north-west at 45 degrees, a warm white where they face it, nothing on flat ground or the sea), Horn's
  method with the heights exaggerated (RELIEF_EXAGGERATION) so the ranges read at this size.

Raw downloads are cached under pipeline/terrain_cache/source/tripmap/ (gitignored). Nothing is invented: a missing
input stops the build.
"""

import hashlib
import json
import math
import subprocess
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content" / "photography" / "content.json"
OUT_DIR = ROOT / "site" / "src" / "pages" / "photography" / "australia"
OUT_JSON = OUT_DIR / "_tripmap.json"
OUT_IMG = OUT_DIR / "_tripmap-relief.webp"
CACHE = ROOT / "pipeline" / "terrain_cache" / "source" / "tripmap"

CENTRE_PHOTO = "australia-20260316-001"  # the library's photographs: State Library Victoria, Melbourne
R = 6371008.8  # the IUGG mean radius, m
# The frame, in km east and north of the centre: from west of Port Campbell (the Twelve Apostles at -162, -97) to
# the Tasman Sea east of Sydney, and from Bass Strait (King Island whole, Flinders Island cut by the lower edge; room
# under the coast for the Twelve Apostles' label) to north of the Blue Mountains (500, 440).
FRAME_KM = {"west": -240.0, "south": -265.0, "east": 650.0, "north": 525.0}
W = 280  # the map's width in its own units (the SVG viewBox)
RELIEF_W = 600  # the relief image's width in pixels (about two device pixels per unit)
RELIEF_SUPERSAMPLE = 3  # the DEM is resampled at three times that and the shading averaged down
RELIEF_SMOOTH = 1.0  # a Gaussian on the DEM before shading (sigma, in DEM cells): drops the surface model's trees and fields
RELIEF_EXAGGERATION = 4.0
RELIEF_AZIMUTH = 315.0
RELIEF_ALTITUDE = 45.0
SHADOW_RGB = (58, 42, 26)
LIGHT_RGB = (255, 251, 242)
SIMPLIFY_UNITS = 0.12  # Douglas-Peucker tolerance for the coast, in map units (about 0.4 km)
MIN_ISLAND_UNITS2 = 0.6  # islands smaller than this (in square map units) are left out

NE = {
    "land": "https://naciscdn.org/naturalearth/10m/physical/ne_10m_land.zip",
    "admin1_lines": "https://naciscdn.org/naturalearth/10m/cultural/ne_10m_admin_1_states_provinces_lines.zip",
}
DEM_BUCKET = "https://copernicus-dem-90m.s3.amazonaws.com"
DEM_NOTICE = (
    "produced using Copernicus WorldDEM-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH "
    "2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved"
)


def centre():
    doc = json.loads(CONTENT.read_text())
    p = next(p for p in doc["photos"] if p["id"] == CENTRE_PHOTO)
    return float(p["location"]["lat"]), float(p["location"]["lon"])


LAT0, LON0 = centre()
PROJ = f"+proj=aeqd +lat_0={LAT0} +lon_0={LON0} +R={R} +units=m +no_defs"


def fwd(lon, lat):
    """Spherical azimuthal equidistant, metres east and north of the centre (the site's _trip-map.ts does the same)."""
    p0, p, dl = math.radians(LAT0), math.radians(lat), math.radians(lon - LON0)
    cc = math.sin(p0) * math.sin(p) + math.cos(p0) * math.cos(p) * math.cos(dl)
    c = math.acos(max(-1.0, min(1.0, cc)))
    k = 1.0 if c < 1e-12 else c / math.sin(c)
    return R * k * math.cos(p) * math.sin(dl), R * k * (math.cos(p0) * math.sin(p) - math.sin(p0) * math.cos(p) * math.cos(dl))


def inv(x, y):
    rho = math.hypot(x, y)
    if rho < 1e-9:
        return LON0, LAT0
    c = rho / R
    p0 = math.radians(LAT0)
    lat = math.asin(math.cos(c) * math.sin(p0) + y * math.sin(c) * math.cos(p0) / rho)
    lon = math.radians(LON0) + math.atan2(x * math.sin(c), rho * math.cos(p0) * math.cos(c) - y * math.sin(p0) * math.sin(c))
    return math.degrees(lon), math.degrees(lat)


FRAME_M = {k: v * 1000 for k, v in FRAME_KM.items()}
FW = FRAME_M["east"] - FRAME_M["west"]
FH = FRAME_M["north"] - FRAME_M["south"]
H = round(W * FH / FW, 1)
UNITS_PER_M = W / FW
RELIEF_H = round(RELIEF_W * FH / FW)
DEM_COLS, DEM_ROWS = RELIEF_W * RELIEF_SUPERSAMPLE, RELIEF_H * RELIEF_SUPERSAMPLE


def to_units(lon, lat):
    x, y = fwd(lon, lat)
    return (x - FRAME_M["west"]) * UNITS_PER_M, (FRAME_M["north"] - y) * UNITS_PER_M


def geo_bbox(margin=0.3):
    """The frame's extent in longitude and latitude (its edges are curves; sampled), with a margin in degrees."""
    pts = []
    for t in np.linspace(0, 1, 41):
        for x, y in (
            (FRAME_M["west"] + t * FW, FRAME_M["south"]),
            (FRAME_M["west"] + t * FW, FRAME_M["north"]),
            (FRAME_M["west"], FRAME_M["south"] + t * FH),
            (FRAME_M["east"], FRAME_M["south"] + t * FH),
        ):
            pts.append(inv(x, y))
    lons = [p[0] for p in pts]
    lats = [p[1] for p in pts]
    return min(lons) - margin, min(lats) - margin, max(lons) + margin, max(lats) + margin


def run(cmd):
    print("$", " ".join(c if len(c) < 120 else c[:60] + " ..." for c in cmd[:14]), file=sys.stderr)
    subprocess.run(cmd, check=True)


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


# --- fetch -----------------------------------------------------------------------------------------------------------

def fetch(refetch=False):
    CACHE.mkdir(parents=True, exist_ok=True)
    log_path = CACHE / "fetched.json"
    log = json.loads(log_path.read_text()) if log_path.exists() and not refetch else {}
    for key, url in NE.items():
        dest = CACHE / Path(url).name
        if dest.exists() and not refetch:
            continue
        req = urllib.request.Request(url, headers={"User-Agent": "jackriddle-photography-site-build/0.1"})
        dest.write_bytes(urllib.request.urlopen(req, timeout=120).read())
        log[key] = {"url": url, "fetched_at": now(), "sha256": sha256(dest)}
    dem = CACHE / "dem.tif"
    if not dem.exists() or refetch:
        west, south, east, north = geo_bbox()
        listing = urllib.request.urlopen(f"{DEM_BUCKET}/tileList.txt", timeout=60).read().decode().split()
        have = set(listing)
        tiles = []
        for lat in range(math.floor(south), math.ceil(north)):
            for lon in range(math.floor(west), math.ceil(east)):
                name = f"Copernicus_DSM_COG_30_{'S' if lat < 0 else 'N'}{abs(lat):02d}_00_{'W' if lon < 0 else 'E'}{abs(lon):03d}_00_DEM"
                if name in have:  # no tile is published for open sea
                    tiles.append(f"/vsicurl/{DEM_BUCKET}/{name}/{name}.tif")
        if not tiles:
            raise SystemExit("no DEM tiles for the frame")
        vrt = CACHE / "dem.vrt"
        run(["gdalbuildvrt", "-q", str(vrt), *tiles])
        run([
            "gdalwarp", "-q", "-overwrite", "-t_srs", PROJ,
            "-te", str(FRAME_M["west"]), str(FRAME_M["south"]), str(FRAME_M["east"]), str(FRAME_M["north"]),
            "-ts", str(DEM_COLS), str(DEM_ROWS), "-r", "average", "-ot", "Float32", "-dstnodata", "-32768",
            "--config", "GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR", "--config", "CPL_VSIL_CURL_ALLOWED_EXTENSIONS", ".tif",
            "-co", "COMPRESS=DEFLATE", "-co", "PREDICTOR=3", str(vrt), str(dem),
        ])
        log["dem"] = {
            "source": "Copernicus DEM GLO-90",
            "bucket": DEM_BUCKET,
            "tiles": [Path(t).name for t in tiles],
            "read": "through GDAL /vsicurl/, gdalwarp -r average (GDAL reads the tiles' internal overview nearest the target resolution)",
            "fetched_at": now(),
            "sha256": sha256(dem),
        }
    log_path.write_text(json.dumps(log, indent=1) + "\n")
    return log


def now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# --- geometry --------------------------------------------------------------------------------------------------------

def ogr_geojson(zip_name, where=None):
    west, south, east, north = geo_bbox()
    out = CACHE / (Path(zip_name).stem + ".clip.geojson")
    out.unlink(missing_ok=True)
    cmd = ["ogr2ogr", "-f", "GeoJSON", str(out), f"/vsizip/{CACHE / zip_name}",
           "-spat", str(west), str(south), str(east), str(north),
           "-clipsrc", str(west), str(south), str(east), str(north)]
    if where:
        cmd += ["-where", where]
    run(cmd)
    return json.loads(out.read_text())


def rings_of(geom):
    if geom["type"] == "Polygon":
        return [geom["coordinates"]]
    if geom["type"] == "MultiPolygon":
        return geom["coordinates"]
    return []


def lines_of(geom):
    if geom["type"] == "LineString":
        return [geom["coordinates"]]
    if geom["type"] == "MultiLineString":
        return geom["coordinates"]
    return []


def clip_ring(pts, x0, y0, x1, y1):
    """Sutherland-Hodgman against a rectangle (map units). The clip window is a little larger than the frame, so the
    edges it adds lie outside the drawn map."""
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
    if len(points) <= 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = points[a]
        bx, by = points[b]
        dx, dy = bx - ax, by - ay
        n = math.hypot(dx, dy)
        best, at = -1.0, -1
        for i in range(a + 1, b):
            px, py = points[i]
            d = math.hypot(px - ax, py - ay) if n == 0 else abs(dy * px - dx * py + bx * ay - by * ax) / n
            if d > best:
                best, at = d, i
        if best > tol:
            keep[at] = True
            stack += [(a, at), (at, b)]
    return [p for p, k in zip(points, keep) if k]


def area(pts):
    return 0.5 * sum(pts[i - 1][0] * p[1] - p[0] * pts[i - 1][1] for i, p in enumerate(pts))


def path(rings, close=True):
    f = lambda v: f"{v:.1f}".rstrip("0").rstrip(".") if abs(v) < 1e5 else str(round(v))
    out = []
    for r in rings:
        out.append("M" + "L".join(f"{f(x)} {f(y)}" for x, y in r) + ("Z" if close else ""))
    return "".join(out)


def land():
    gj = ogr_geojson(Path(NE["land"]).name)
    pad = 2.0
    drawn, raster = [], []
    for feat in gj["features"]:
        for poly in rings_of(feat["geometry"]):
            for k, ring in enumerate(poly):
                pts = [to_units(lon, lat) for lon, lat in ring]
                raster.append((k == 0, pts))
                c = clip_ring(pts[:-1] if pts[0] == pts[-1] else pts, -pad, -pad, W + pad, H + pad)
                if len(c) < 3:
                    continue
                s = simplify(c + [c[0]], SIMPLIFY_UNITS)[:-1]
                if k == 0 and abs(area(s)) < MIN_ISLAND_UNITS2:
                    continue
                drawn.append(s)
    return drawn, raster


def border():
    gj = ogr_geojson(Path(NE["admin1_lines"]).name, where="NAME = 'Victoria - New South Wales'")
    out = []
    for feat in gj["features"]:
        for line in lines_of(feat["geometry"]):
            pts = [to_units(lon, lat) for lon, lat in line]
            pts = [p for p in pts if -2 <= p[0] <= W + 2 and -2 <= p[1] <= H + 2]
            if len(pts) > 1:
                out.append(simplify(pts, SIMPLIFY_UNITS))
    return out


# --- relief ----------------------------------------------------------------------------------------------------------

def read_dem():
    """The warped DEM as float32 rows (north first), through gdal_translate to raw ENVI (no GDAL Python bindings)."""
    raw = CACHE / "dem.f32"
    run(["gdal_translate", "-q", "-of", "ENVI", "-ot", "Float32", str(CACHE / "dem.tif"), str(raw)])
    z = np.fromfile(raw, dtype="<f4").reshape(DEM_ROWS, DEM_COLS)
    z = np.where(z < -1000, 0.0, z)  # no tile (open sea) or a void: sea level
    return z


def smooth(z, sigma):
    if sigma <= 0:
        return z
    r = int(math.ceil(3 * sigma))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    zp = np.pad(z, r, mode="edge")
    zp = sum(k[j] * zp[:, j : j + z.shape[1]] for j in range(2 * r + 1))
    return sum(k[j] * zp[j : j + z.shape[0], :] for j in range(2 * r + 1))


def relief(rings):
    z = smooth(read_dem().astype(np.float64), RELIEF_SMOOTH)
    rows, cols = z.shape
    if float(z.max()) < 500:
        raise SystemExit("the DEM has no relief in the frame: refusing to draw a flat map")
    cx, cy = FW / cols, FH / rows
    zz = np.pad(z * RELIEF_EXAGGERATION, 1, mode="edge")
    a, b, c = zz[:-2, :-2], zz[:-2, 1:-1], zz[:-2, 2:]
    d, f = zz[1:-1, :-2], zz[1:-1, 2:]
    g, h, i = zz[2:, :-2], zz[2:, 1:-1], zz[2:, 2:]
    dzdx = ((c + 2 * f + i) - (a + 2 * d + g)) / (8 * cx)  # east
    dzdn = ((a + 2 * b + c) - (g + 2 * h + i)) / (8 * cy)  # north (rows run south)
    az, alt = math.radians(RELIEF_AZIMUTH), math.radians(RELIEF_ALTITUDE)
    lx, ly, lz = math.sin(az) * math.cos(alt), math.cos(az) * math.cos(alt), math.sin(alt)
    shade = (-dzdx * lx - dzdn * ly + lz) / np.sqrt(dzdx**2 + dzdn**2 + 1)
    flat = lz
    dark = np.clip((flat - shade) / flat, 0, 1)
    light = np.clip((shade - flat) / (1 - flat), 0, 1)

    # the land, from the same coast the map draws
    mask_img = Image.new("L", (cols, rows), 0)
    draw = ImageDraw.Draw(mask_img)
    sx, sy = cols / W, rows / (FH * UNITS_PER_M)
    for outer, pts in rings:
        draw.polygon([(x * sx, y * sy) for x, y in pts], fill=255 if outer else 0)
    mask = np.asarray(mask_img, dtype=np.float64) / 255

    def down(arr):
        k = RELIEF_SUPERSAMPLE
        return arr.reshape(rows // k, k, cols // k, k).mean(axis=(1, 3))

    aD = down(dark * mask)
    aL = down(light * mask)
    alpha = 1 - (1 - aD) * (1 - aL)
    with np.errstate(invalid="ignore", divide="ignore"):
        rgb = np.stack([(aD * SHADOW_RGB[k] + aL * LIGHT_RGB[k]) / np.where(alpha > 0, alpha, 1) for k in range(3)], -1)
    rgba = np.dstack([np.clip(rgb, 0, 255), np.clip(alpha * 255, 0, 255)]).round().astype(np.uint8)
    img = Image.fromarray(rgba, "RGBA")
    img.save(OUT_IMG, "WEBP", quality=70, alpha_quality=70, method=6)
    return img.size, float(z.max())


# --- build -----------------------------------------------------------------------------------------------------------

def build(log):
    rings_drawn, rings_raster = land()
    lines = border()
    size, zmax = relief(rings_raster)
    check_ll = (150.37501, -33.72735)
    doc = {
        "$comment": "Written by pipeline/australia_tripmap.py; do not edit. Drawn by _TripMap.astro.",
        "projection": {
            "kind": "azimuthal equidistant on a sphere, centred on Melbourne, north up at the centre",
            "proj": PROJ,
            "lat0": LAT0,
            "lon0": LON0,
            "radius_m": R,
            "centre_from": f"content.json, {CENTRE_PHOTO} (State Library Victoria)",
            "frame_m": FRAME_M,
            "width": W,
            "height": H,
            "check": {"lon": check_ll[0], "lat": check_ll[1], "xy": [round(v, 4) for v in to_units(*check_ll)]},
        },
        "land": path(rings_drawn),
        "border": path(lines, close=False),
        "relief": {
            "file": OUT_IMG.name,
            "width": size[0],
            "height": size[1],
            "sha256": sha256(OUT_IMG),
            "method": "Horn",
            "azimuth_deg": RELIEF_AZIMUTH,
            "altitude_deg": RELIEF_ALTITUDE,
            "exaggeration": RELIEF_EXAGGERATION,
            "smoothing_sigma_cells": RELIEF_SMOOTH,
            "cell_m": round(FW / DEM_COLS, 1),
            "highest_m": round(zmax),
        },
        "sources": [
            {
                "name": "Natural Earth 1:10m land, v5.1.1",
                "use": "the coast and islands",
                "url": NE["land"],
                "licence": "public domain",
                "licence_url": "https://www.naturalearthdata.com/about/terms-of-use/",
                **{k: v for k, v in log.get("land", {}).items() if k in ("fetched_at", "sha256")},
            },
            {
                "name": "Natural Earth 1:10m admin-1 lines",
                "use": "the Victoria-New South Wales border",
                "url": NE["admin1_lines"],
                "licence": "public domain",
                "licence_url": "https://www.naturalearthdata.com/about/terms-of-use/",
                **{k: v for k, v in log.get("admin1_lines", {}).items() if k in ("fetched_at", "sha256")},
            },
            {
                "name": "Copernicus DEM GLO-90",
                "use": "the relief",
                "url": DEM_BUCKET,
                "tiles": len(log.get("dem", {}).get("tiles", [])),
                "licence": "Copernicus DEM licence: GLO-90 is available worldwide free of charge to the general public",
                "licence_url": "https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM",
                "notice": DEM_NOTICE,
                **{k: v for k, v in log.get("dem", {}).items() if k in ("fetched_at", "sha256")},
            },
        ],
        "attribution": [
            "Coast and border from Natural Earth (public domain)",
            f"Relief {DEM_NOTICE}",
        ],
    }
    OUT_JSON.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    print(f"tripmap: {W} x {H} units; land {len(rings_drawn)} rings, {sum(len(r) for r in rings_drawn)} points; "
          f"relief {size[0]} x {size[1]} px, {OUT_IMG.stat().st_size // 1024} KB; highest {zmax:.0f} m")


if __name__ == "__main__":
    build(fetch(refetch="--refetch" in sys.argv))

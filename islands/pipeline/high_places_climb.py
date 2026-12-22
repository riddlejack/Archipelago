"""The climb (High places room, the drawn night): the records the scene is drawn from.

CLI, not an enrich stage (it reads the 42 MB elevation tile and the raw star catalogue, both gitignored; its
outputs are committed):

    PIPELINE_MODULE=pipeline.high_places_climb pipeline/run.sh fetch   network: OpenStreetMap (streets, buildings, the lake)
    PIPELINE_MODULE=pipeline.high_places_climb pipeline/run.sh build   offline: writes the records

Needs numpy (pipeline/requirements-register.txt pins it; requirements.txt does not). Config:
config/high-places-climb.json. It types no coordinate: the camera's place and instant are the Milky Way
photograph's (content.json), its pointing is that photograph's plate solve (sky_cache/solves), the track is the
relief record's Salzbergbahn line and profile, and the climb starts at the instant the story's "Going up" clip
was recorded.

What it writes, under site/src/atmosphere/records/generated/high-places/:

* climb.json: the frame (metres east, north and up from the top station), the two instants, the camera at
  the top (azimuth, altitude, roll and focal length from the plate solve at the capture instant), the track
  as 97 points evenly spaced in height, the terrain grid's geometry, the lake's level and raster, the lamps,
  the lit streets' own lines (the main road's and the village streets'), the dusk (the sun's altitude and
  bearing a row a minute from the alpenglow photograph to the climb's first instant, the evening's events,
  that photograph's colours), the swan's stars, the sky's colours measured in the photograph and in the
  camera's own unedited frame, and every source with its licence, hash and date.
* climb-terrain.png: the Copernicus GLO-30 cells round the lake, as they are (one texel per cell, north up).
  R and G are the height (high and low byte of a 16-bit ramp between `z_min` and `z_max`), less the Earth's
  curvature with standard refraction (k = 0.13) seen from the top station, so the page can draw straight
  rays; B is how far a cell stands above the mean of the ground round it (128 = level), for shading.
* climb-lake.png: the Hallstätter See (OpenStreetMap relation) rasterised at 1 m, blurred by 3 m and reduced
  to 3 m texels, one channel: 255 inside, 0 outside, a ramp across the shore (the page reads the shoreline at 128).
* climb-light.png: on the terrain grid, how high the ground to the west stands against the setting sun. R is the
  altitude of the skyline along the sun's bearing at the first instant of the dusk (the alpenglow photograph's),
  G the same along its bearing at sunset; the whole elevation tile is searched, 32 km out, with the Earth's
  curvature. A cell is in sunlight while the sun stands higher than that.
* climb-stars.json: every HYG v4.4 star to V 9.5 that stands in the part of the sky the climb looks at
  between the two instants (J2000 RA and Dec, V, B-V), brightest first. HYG is complete to about V 7.3
  everywhere and to about V 9 in most of this field; fainter stars than that are missing, not invented.
* climb-milkyway.webp: ESA's Gaia DR2 sky map for the same part of the sky, in its own colours, resampled to
  a plate carree centred on the middle of the field (10 px per degree; the map's own resolution is about 12).
* climb-spruce.webp: the spruce at the right edge of the photograph, traced from the camera's own unedited
  frame of the same exposure (the JPEG inside DSC_7406.NEF): alpha is the tree, the grey channel is how
  brightly its needles were lit. It is a tracing, not the photograph.

Real: star positions and brightness, the Milky Way's brightness, the ridge and every height, the streets, the
lake's outline, the track and its heights, the pointing. Not real: where the lamps stand along the streets
(set along ways tagged lit=yes, and along village streets with no tag where buildings stand close, at uneven
gaps; OpenStreetMap maps no street lamps at Hallstatt), which houses show a light, and the lamps' colours and
powers. The dusk: the sun's altitude and bearing each minute from the alpenglow photograph (DSC_7365) to the
first instant of the climb, from Astronomy Engine, and that photograph's own colours.
"""

import argparse
import csv
import gzip
import io
import json
import math
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from datetime import datetime, timedelta, timezone
from pathlib import Path

import astronomy
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, features

from . import paths, sky, terrain

CONFIG = paths.PIPELINE_DIR / "config" / "high-places-climb.json"
R_EARTH = 6371000.0
USER_AGENT = "photography-site-build/0.1 (high places climb; build-time fetch of open data)"
PATH_POINTS = 97
# The swan: the traditional figure, by Hipparcos number (checked against HYG's Bayer letters at build).
SWAN = {
    "deneb": (102098, "Alp", "Deneb"), "sadr": (100453, "Gam", "Sadr"), "eta": (98110, "Eta", None),
    "albireo": (95947, "Bet-1", "Albireo"), "delta": (97165, "Del", None), "iota": (95853, "Iot-2", None),
    "kappa": (94779, "Kap", None), "gienah": (102488, "Eps", "Gienah"), "zeta": (104732, "Zet", None),
}
SWAN_STROKES = [["deneb", "sadr", "eta", "albireo"], ["sadr", "delta", "iota", "kappa"], ["sadr", "gienah", "zeta"]]
SWAN_NAMED = ["deneb", "sadr", "gienah"]


class ClimbError(Exception):
    pass


def _hash01(*parts) -> float:
    return zlib.crc32(":".join(str(p) for p in parts).encode()) / 4294967296.0


# --- fetch ---------------------------------------------------------------------------------


def _queries(cfg):
    s, w, n, e = cfg["osm"]["bbox_deg"]
    box = f"({s},{w},{n},{e})"
    return {
        "highways": f'[out:json][timeout:90];way["highway"]{box};out body;>;out skel qt;',
        "buildings": f'[out:json][timeout:90];way["building"]{box};out center tags;',
        "lake": f'[out:json][timeout:90];relation({cfg["osm"]["lake_relation"]});out body;>;out skel qt;',
    }


def _overpass(query, log, attempts=8):
    last = None
    for i in range(attempts):
        req = urllib.request.Request(terrain.OSM["endpoint"], data=urllib.parse.urlencode({"data": query}).encode(),
                                     headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=150) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code}"
            if e.code not in (429, 502, 503, 504):
                break
        except (urllib.error.URLError, TimeoutError) as e:
            last = str(e)
        wait = 12 * (i + 1)
        log(f"climb fetch: Overpass {last}; again in {wait} s")
        time.sleep(wait)
    raise ClimbError(f"Overpass: {last}")


def fetch(cfg, log=print, refresh=False):
    cache = paths.PIPELINE_DIR / cfg["osm"]["cache"]
    cache.mkdir(parents=True, exist_ok=True)
    man_path = cache / "manifest.json"
    man = json.loads(man_path.read_text(encoding="utf-8")) if man_path.is_file() else {"files": {}}
    for name, q in _queries(cfg).items():
        path = cache / f"{name}.json"
        have = man["files"].get(name)
        if path.is_file() and have and have["query"] == q and terrain.sha256_file(path) == have["sha256"] and not refresh:
            log(f"climb fetch: {name} cached ({have['bytes']} bytes, map as of {have['osm_base']})")
            continue
        body = _overpass(q, log)
        doc = json.loads(body)
        if not doc.get("elements"):
            raise ClimbError(f"{name}: Overpass returned nothing")
        terrain._atomic_write_bytes(path, body)
        man["files"][name] = {"query": q, "bytes": len(body), "sha256": terrain.sha256_bytes(body),
                              "osm_base": doc.get("osm3s", {}).get("timestamp_osm_base"), "fetched_at": terrain._now()}
        terrain._atomic_write_bytes(man_path, terrain._json_bytes(man))
        log(f"climb fetch: {name} {len(body)} bytes, map as of {man['files'][name]['osm_base']}")
        time.sleep(4)


# --- geometry ------------------------------------------------------------------------------


class Frame:
    """Metres east (x) and north (y) of the top station; heights are the DEM's (EGM2008)."""

    def __init__(self, lat0, lon0):
        self.lat0, self.lon0 = lat0, lon0
        self.mx, self.my = terrain.metres_per_degree(lat0)

    def xy(self, lon, lat):
        return (np.asarray(lon) - self.lon0) * self.mx, (np.asarray(lat) - self.lat0) * self.my

    def lonlat(self, x, y):
        return self.lon0 + np.asarray(x) / self.mx, self.lat0 + np.asarray(y) / self.my


class Dem:
    def __init__(self, grid, frame: Frame):
        self.g = grid
        self.z = np.frombuffer(grid.values, dtype=np.float32).reshape(grid.height, grid.width)
        self.f = frame

    def elev(self, x, y):
        lon, lat = self.f.lonlat(x, y)
        g = self.g
        c = (lon - g.lon0) / g.dlon
        r = (g.lat0 - lat) / g.dlat
        if np.any(c < 0) or np.any(r < 0) or np.any(c > g.width - 1) or np.any(r > g.height - 1):
            raise ClimbError("a point is outside the elevation tile")
        c0 = np.minimum(np.floor(c).astype(int), g.width - 2)
        r0 = np.minimum(np.floor(r).astype(int), g.height - 2)
        fc, fr = c - c0, r - r0
        z = self.z
        return (z[r0, c0] * (1 - fc) * (1 - fr) + z[r0, c0 + 1] * fc * (1 - fr)
                + z[r0 + 1, c0] * (1 - fc) * fr + z[r0 + 1, c0 + 1] * fc * fr)


def _blur(a, r):
    """Three box passes of radius r (about a Gaussian of sigma r), edges repeated."""
    out = a.astype(np.float64)
    for axis in (0, 1):
        for _ in range(3):
            pad = [(0, 0), (0, 0)]
            pad[axis] = (r + 1, r)
            c = np.cumsum(np.pad(out, pad, mode="edge"), axis=axis)
            n = out.shape[axis]
            hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
            lo = np.take(c, np.arange(0, n), axis=axis)
            out = (hi - lo) / (2 * r + 1)
    return out


# --- the camera at the top: the plate solve at the capture instant --------------------------


def pointing(solve, jd, lat, lon):
    w = solve["wcs"]
    H = np.array(sky.horizon_matrix(jd, lat, lon))
    a0, d0 = math.radians(w["crval"][0]), math.radians(w["crval"][1])
    b = np.array([math.cos(d0) * math.cos(a0), math.cos(d0) * math.sin(a0), math.sin(d0)])
    e = np.array([-math.sin(a0), math.cos(a0), 0.0])
    n = np.array([-math.sin(d0) * math.cos(a0), -math.sin(d0) * math.sin(a0), math.cos(d0)])
    cd = np.array(w["cd"])

    def ray(x, y):
        xi, eta = np.radians(cd @ np.array([x - w["crpix"][0], y - w["crpix"][1]]))
        v = b + xi * e + eta * n
        return H @ (v / np.linalg.norm(v))

    cx, cy = w["crpix"]
    fwd = ray(cx, cy)
    px = ray(cx + 1, cy) - fwd
    py = ray(cx, cy + 1) - fwd
    right = px / np.linalg.norm(px)
    down = py / np.linalg.norm(py)
    if abs(float(right @ down)) > 0.01:
        raise ClimbError("the solve's pixel axes are not square")
    level_right = np.cross(fwd, [0.0, 0.0, 1.0])
    level_right /= np.linalg.norm(level_right)
    level_up = np.cross(level_right, fwd)
    alt, az = sky.enu_to_altaz(tuple(fwd))
    f_px = 1.0 / np.linalg.norm(px)

    def alt_of(x, y):
        return sky.enu_to_altaz(tuple(ray(x, y)))[0]

    return {
        "az_deg": round(az, 3), "alt_deg": round(alt, 3),
        "roll_deg": round(math.degrees(math.atan2(-float(right @ level_up), float(right @ level_right))), 3),
        "roll_meaning": "positive: the picture's right-hand side dips below level",
        "f_over_width": round(f_px / w["width"], 5), "f_over_height": round(f_px / w["height"], 5),
        "hfov_deg": round(2 * math.degrees(math.atan(w["width"] / 2 / f_px)), 2),
        "vfov_deg": round(2 * math.degrees(math.atan(w["height"] / 2 / f_px)), 2),
        "aspect": round(w["width"] / w["height"], 4),
        "distortion": "the solve's SIP terms (up to about 4 px at the corners) are left out: a plain gnomonic camera",
    }, ray, alt_of


# --- the track ------------------------------------------------------------------------------


def track(relief, frame: Frame, eye):
    lon, lat = np.array(relief["line"]["lonlat"]).T
    x, y = frame.xy(lon, lat)
    cum = np.concatenate([[0.0], np.cumsum(np.hypot(np.diff(x), np.diff(y)))])
    prof = np.array(relief["profile"]["points"])
    dist, ele = prof[:, 0], prof[:, 1]
    cum *= dist[-1] / cum[-1]
    mono = np.maximum.accumulate(ele)
    mono = mono + np.arange(len(mono)) * 1e-6
    h0, h1 = float(ele[0]), float(ele[-1])
    pts = []
    for p in np.linspace(0, 1, PATH_POINTS):
        h = h0 + p * (h1 - h0)
        s = float(np.interp(h, mono, dist))
        pts.append([round(float(np.interp(s, cum, x)), 2), round(float(np.interp(s, cum, y)), 2), round(h + eye, 2)])
    bearing = math.degrees(math.atan2(x[-1] - x[0], y[-1] - y[0])) % 360
    return pts, h0, h1, bearing, float(dist[-1])


# --- terrain --------------------------------------------------------------------------------


def terrain_grid(dem: Dem, cfg, path, k_refr):
    g, f = dem.g, dem.f
    w, s, e, n = cfg["terrain"]["box_m"]
    c0 = int(math.floor((f.lon0 + w / f.mx - g.lon0) / g.dlon))
    c1 = int(math.ceil((f.lon0 + e / f.mx - g.lon0) / g.dlon))
    r0 = int(math.floor((g.lat0 - (f.lat0 + n / f.my)) / g.dlat))
    r1 = int(math.ceil((g.lat0 - (f.lat0 + s / f.my)) / g.dlat))
    if c0 < 0 or r0 < 0 or c1 >= g.width or r1 >= g.height:
        raise ClimbError("the terrain box leaves the elevation tile")
    z = dem.z[r0:r1 + 1, c0:c1 + 1].astype(np.float64)
    x = (g.lon0 + np.arange(c0, c1 + 1) * g.dlon - f.lon0) * f.mx
    y = (g.lat0 - np.arange(r0, r1 + 1) * g.dlat - f.lat0) * f.my
    X, Y = np.meshgrid(x, y)
    drop = (X * X + Y * Y) * (1 - k_refr) / (2 * R_EARTH)
    zc = z - drop
    z_min, z_max = math.floor(zc.min()) - 2.0, math.ceil(zc.max()) + 2.0
    q = np.clip(np.round((zc - z_min) / (z_max - z_min) * 65535), 0, 65535).astype(np.uint16)
    open_ = np.clip(np.round(128 + (z - _blur(z, 4)) * 1.6), 0, 255).astype(np.uint8)
    rgb = np.dstack([(q >> 8).astype(np.uint8), (q & 255).astype(np.uint8), open_])
    # per row, the first and last column the climb can see: inside the wedge of bearings from either end of
    # the track, or close to the track itself
    lo, hi = cfg["terrain"]["wedge_deg"]
    seen = np.zeros(z.shape, dtype=bool)
    for px, py, _ in (path[0], path[-1]):
        b = np.degrees(np.arctan2(X - px, Y - py)) % 360
        seen |= (b >= lo) & (b <= hi)
    mx_, my_ = (path[0][0] + path[-1][0]) / 2, (path[0][1] + path[-1][1]) / 2
    seen |= np.hypot(X - mx_, Y - my_) < 700
    spans = []
    for i in range(z.shape[0]):
        cols = np.nonzero(seen[i])[0]
        spans += [int(cols[0]), int(cols[-1])] if len(cols) else [0, -1]
    meta = {
        "file": "climb-terrain.png", "width": int(z.shape[1]), "height": int(z.shape[0]),
        "x0_m": round(float(x[0]), 2), "dx_m": round(float(x[1] - x[0]), 4),
        "y0_m": round(float(y[0]), 2), "dy_m": round(float(y[0] - y[1]), 4),
        "layout": "texel (column j, row i) is the cell centred x0 + j dx metres east and y0 - i dy metres north of the top station; row 0 is the north edge",
        "z_min_m": z_min, "z_max_m": z_max,
        "height_encoding": "R * 256 + G, 0..65535, between z_min and z_max; the Earth's curvature seen from the top station is already taken off",
        "refraction_k": k_refr,
        "openness": "B: 128 + 1.6 x (the cell's height less the mean of the ground within about 4 cells), clipped",
        "row_spans": spans,
        "row_spans_meaning": "per row, the first and last column inside the bearings the climb looks along (config wedge_deg, from either end of the track) or within 700 m of the track; [0, -1] for none",
    }
    return Image.fromarray(rgb, "RGB"), meta, (X, Y, z)


# --- the dusk: the sun, and what stands between it and each cell --------------------------------


def _atime(dt: datetime):
    d = dt.astimezone(timezone.utc)
    return astronomy.Time.Make(d.year, d.month, d.day, d.hour, d.minute, d.second + d.microsecond / 1e6)


def _from_atime(t) -> datetime:
    return datetime.fromisoformat(str(t).replace("Z", "+00:00"))


def sun_at(dt: datetime, obs):
    """(geometric altitude of the sun's centre, apparent altitude with standard refraction, azimuth), degrees."""
    t = _atime(dt)
    eq = astronomy.Equator(astronomy.Body.Sun, t, obs, True, True)
    geo = astronomy.Horizon(t, obs, eq.ra, eq.dec, astronomy.Refraction.Airless)
    app = astronomy.Horizon(t, obs, eq.ra, eq.dec, astronomy.Refraction.Normal)
    return geo.altitude, app.altitude, geo.azimuth


def dusk(cfg, photo, lat, lon, height_m, t_end: datetime):
    """The sun from the alpenglow photograph to the first instant of the climb, a row a minute."""
    path = Path(cfg["dusk"]["photo"]).expanduser()
    if not path.is_file():
        raise ClimbError(f"{path} is not on this machine")
    raw = subprocess.run(["exiftool", "-s3", "-DateTimeOriginal", "-Model", str(path)], capture_output=True, check=True, text=True).stdout.split("\n")
    cam = datetime.strptime(raw[0].strip(), "%Y:%m:%d %H:%M:%S")
    # the camera's clock against UTC: the night photograph's own (same body, same day, Jack's confirmed time)
    night_cam = datetime.strptime(photo["time"]["camera_local"], "%Y:%m:%d %H:%M:%S")
    shift = sky.parse_utc(photo["time"]["corrected_utc"]).replace(tzinfo=None) - night_cam
    t0 = (cam + shift).replace(tzinfo=timezone.utc)
    if not (timedelta(hours=1) < t_end - t0 < timedelta(hours=8)):
        raise ClimbError("the alpenglow photograph is not from the evening of the climb")
    obs = astronomy.Observer(lat, lon, height_m)
    step = cfg["dusk"]["step_s"]
    rows, t = [], t0
    while True:
        geo, app, az = sun_at(t, obs)
        rows += [int(round((t - t0).total_seconds())), int(round(geo * 100)), int(round(app * 100)), int(round(az * 100))]
        if t >= t_end:
            break
        t = min(t + timedelta(seconds=step), t_end)
    ev = {}
    sets = astronomy.SearchRiseSet(astronomy.Body.Sun, obs, astronomy.Direction.Set, _atime(t0), 1)
    if sets is None:
        raise ClimbError("no sunset that evening")
    ev["sunset"] = _from_atime(sets)
    for name, alt in (("civil_dusk", -6.0), ("nautical_dusk", -12.0), ("astronomical_dusk", -18.0)):
        hit = astronomy.SearchAltitude(astronomy.Body.Sun, obs, astronomy.Direction.Set, _atime(t0), 1, alt)
        if hit is None:
            raise ClimbError(f"the sun does not reach {alt} degrees that night")
        ev[name] = _from_atime(hit)
    g0, a0, z0 = sun_at(t0, obs)
    gs, as_, zs = sun_at(ev["sunset"], obs)
    g1, a1, z1 = sun_at(t_end, obs)
    local = lambda d: (d + timedelta(hours=2)).strftime("%H:%M:%S")
    meta = {
        "start_utc": t0.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "start_from": f"{path.name}: its own clock ({raw[0].strip()}, {raw[1].strip()}) on the same offset from UTC as photo {photo['id']}, whose time Jack confirmed",
        "end_utc": t_end.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "place": {"lat": lat, "lon": lon, "height_m": height_m, "meaning": "the valley station, at the foot of the stairs"},
        "engine": f"Astronomy Engine {getattr(astronomy, '__version__', '')}".strip(),
        "sun_start": {"local": local(t0), "geometric_alt_deg": round(g0, 2), "apparent_alt_deg": round(a0, 2), "az_deg": round(z0, 1)},
        "sun_sunset": {"local": local(ev["sunset"]), "geometric_alt_deg": round(gs, 2), "az_deg": round(zs, 1),
                       "meaning": "the upper limb on a flat horizon, with refraction"},
        "sun_end": {"local": local(t_end), "geometric_alt_deg": round(g1, 2), "az_deg": round(z1, 1)},
        "events_local": {k: local(v) for k, v in ev.items()},
        "events_utc": {k: v.strftime("%Y-%m-%dT%H:%M:%SZ") for k, v in ev.items()},
        "encoding": "flat integers, four per row: seconds after start_utc, the geometric altitude of the sun's centre x 100, its apparent altitude (standard refraction) x 100, its azimuth x 100; degrees",
        "rows": len(rows) // 4,
        "data": rows,
    }
    return meta, t0, (z0, zs)


def light_grid(dem: Dem, cells, az_pair, k_refr, reach_m=32000.0):
    """Per terrain cell, the altitude of the skyline along two bearings (degrees), as bytes: (h + 4) x 8."""
    X, Y, z = cells
    g, f = dem.g, dem.f

    def elev(x, y):
        lon, lat = f.lonlat(x, y)
        c = np.clip((lon - g.lon0) / g.dlon, 0, g.width - 1.001)
        r = np.clip((g.lat0 - lat) / g.dlat, 0, g.height - 1.001)
        c0, r0 = c.astype(int), r.astype(int)
        fc, fr = c - c0, r - r0
        zz = dem.z
        return (zz[r0, c0] * (1 - fc) * (1 - fr) + zz[r0, c0 + 1] * fc * (1 - fr)
                + zz[r0 + 1, c0] * (1 - fc) * fr + zz[r0 + 1, c0 + 1] * fc * fr)

    out = []
    for az in az_pair:
        a = math.radians(az)
        h = np.full(z.shape, -90.0)
        d = 30.0
        while d < reach_m:
            zs = elev(X + d * math.sin(a), Y + d * math.cos(a)) - d * d * (1 - k_refr) / (2 * R_EARTH)
            h = np.maximum(h, np.degrees(np.arctan2(zs - z, d)))
            d *= 1.035
        out.append(np.clip(np.round((h + 4.0) * 8.0), 0, 255).astype(np.uint8))
    meta = {
        "file": "climb-light.png", "grid": "the terrain grid's",
        "az_deg": [round(a, 2) for a in az_pair],
        "values": "R, G: (h + 4) x 8, where h is the altitude in degrees of the ground's skyline seen from the cell along the first and the second bearing; B: nothing",
        "reach_m": reach_m,
        "meaning": "a cell is in the sun while the sun's apparent altitude is above h along its bearing (between the two bearings, in proportion)",
    }
    return Image.merge("RGB", (Image.fromarray(out[0], "L"), Image.fromarray(out[1], "L"), Image.new("L", (z.shape[1], z.shape[0]), 0))), meta


def dusk_colours(cfg):
    """The alpenglow photograph's own colours: the median of each box (fractions of the frame), and the
    brightest sixth of the lit rock."""
    path = Path(cfg["dusk"]["photo"]).expanduser()
    with Image.open(path) as im:
        w, h = im.size
        a = np.asarray(im.convert("RGB").resize((w // 4, h // 4), Image.BOX), dtype=np.float32)
    H, W = a.shape[:2]
    out = {}
    for name, (x0, y0, x1, y1) in cfg["dusk"]["colour_boxes"].items():
        b = a[int(y0 * H):int(y1 * H), int(x0 * W):int(x1 * W)].reshape(-1, 3)
        out[name] = {"box": [x0, y0, x1, y1], "median": [int(round(v)) for v in np.percentile(b, 50, axis=0)],
                     "p85": [int(round(v)) for v in np.percentile(b, 85, axis=0)]}
    return {"from": f"{path.name} (the camera's own JPEG, unedited), sha256 {terrain.sha256_file(path)[:16]}",
            "method": "sRGB, per channel, over each box (left, top, right, bottom as fractions of the frame) on a quarter-size copy",
            "boxes": out}


# --- OpenStreetMap ---------------------------------------------------------------------------


def _load_osm(cfg):
    cache = paths.PIPELINE_DIR / cfg["osm"]["cache"]
    man_path = cache / "manifest.json"
    if not man_path.is_file():
        raise ClimbError("OpenStreetMap is not cached; run `PIPELINE_MODULE=pipeline.high_places_climb pipeline/run.sh fetch`")
    man = json.loads(man_path.read_text(encoding="utf-8"))
    out = {}
    for name in ("highways", "buildings", "lake"):
        path = cache / f"{name}.json"
        have = man["files"].get(name)
        if not path.is_file() or not have:
            raise ClimbError(f"OpenStreetMap {name} is not cached; run fetch")
        if terrain.sha256_file(path) != have["sha256"]:
            raise ClimbError(f"{path} does not hash to its manifest")
        out[name] = json.loads(path.read_text(encoding="utf-8"))
    return out, man


def _rings(ways):
    """Join member ways into closed rings by shared end nodes (as site/src/components/room/fetch-basemap.mjs)."""
    pending = [list(w) for w in ways]
    done = []
    while pending:
        ring = pending.pop(0)
        grown = True
        while ring[0] != ring[-1] and grown:
            grown = False
            for i, w in enumerate(pending):
                if w[0] == ring[-1]:
                    ring = ring + w[1:]
                elif w[-1] == ring[-1]:
                    ring = ring + w[::-1][1:]
                else:
                    continue
                pending.pop(i)
                grown = True
                break
        if ring[0] != ring[-1]:
            raise ClimbError("a lake ring does not close")
        done.append(ring)
    return done


def lake(raw, cfg, frame: Frame, dem: Dem):
    rel_id = cfg["osm"]["lake_relation"]
    els = raw["elements"]
    rel = next((e for e in els if e["type"] == "relation" and e["id"] == rel_id), None)
    if rel is None:
        raise ClimbError(f"relation {rel_id} missing from the lake response")
    nodes = {e["id"]: (e["lon"], e["lat"]) for e in els if e["type"] == "node"}
    ways = {e["id"]: e["nodes"] for e in els if e["type"] == "way"}
    outer = _rings([ways[m["ref"]] for m in rel["members"] if m["type"] == "way" and m["role"] != "inner"])
    inner = [ways[m["ref"]] for m in rel["members"] if m["type"] == "way" and m["role"] == "inner"]
    inner = _rings(inner) if inner else []

    def ring_xy(ring):
        lon, lat = np.array([nodes[i] for i in ring]).T
        return np.column_stack(frame.xy(lon, lat))

    outer_xy = [ring_xy(r) for r in outer]
    inner_xy = [ring_xy(r) for r in inner]
    allp = np.vstack(outer_xy)
    m = cfg["lake"]["margin_m"]
    x0, x1 = math.floor(allp[:, 0].min() - m), math.ceil(allp[:, 0].max() + m)
    y0, y1 = math.floor(allp[:, 1].min() - m), math.ceil(allp[:, 1].max() + m)
    t = cfg["lake"]["texel_m"]
    W, Hh = int(math.ceil((x1 - x0) / t) * t), int(math.ceil((y1 - y0) / t) * t)
    im = Image.new("L", (W, Hh), 0)
    d = ImageDraw.Draw(im)
    to_px = lambda r: [(float(px - x0), float(y0 + Hh - py)) for px, py in r]
    for r in outer_xy:
        d.polygon(to_px(r), fill=255)
    for r in inner_xy:
        d.polygon(to_px(r), fill=0)
    hard = np.asarray(im) > 127
    soft = im.filter(ImageFilter.GaussianBlur(cfg["lake"]["blur_m"])).resize((int(W / t), int(Hh / t)), Image.BOX)

    def inside(x, y):
        c = np.clip(np.floor(np.asarray(x) - x0).astype(int), 0, W - 1)
        r = np.clip(np.floor(y0 + Hh - np.asarray(y)).astype(int), 0, Hh - 1)
        ok = (np.asarray(x) >= x0) & (np.asarray(x) < x0 + W) & (np.asarray(y) > y0) & (np.asarray(y) <= y0 + Hh)
        return hard[r, c] & ok

    # the lake's level in the elevation model: the median of the cells well inside the outline
    gx, gy = np.meshgrid(np.arange(x0 + 100, x0 + W - 100, 60.0), np.arange(y0 + 100, y0 + Hh - 100, 60.0))
    deep = inside(gx, gy) & inside(gx + 60, gy) & inside(gx - 60, gy) & inside(gx, gy + 60) & inside(gx, gy - 60)
    level = float(np.median(dem.elev(gx[deep], gy[deep])))
    meta = {
        "file": "climb-lake.png", "name": rel.get("tags", {}).get("name"), "osm": f"relation/{rel_id}",
        "width": soft.size[0], "height": soft.size[1], "texel_m": t,
        "x0_m": float(x0), "y1_m": float(y0 + Hh),
        "layout": "texel (column j, row i) covers x0 + j t .. x0 + (j + 1) t metres east and y1 - (i + 1) t .. y1 - i t metres north of the top station",
        "values": f"255 inside the outline, 0 outside, rasterised at 1 m, Gaussian blur radius {cfg['lake']['blur_m']} m, box-reduced; the shore is at 128",
        "level_m": round(level, 2),
        "level_meaning": "the elevation model's own height for the lake's surface (the median of its cells well inside the outline)",
        "rings": {"outer": [len(r) for r in outer_xy], "inner": [len(r) for r in inner_xy]},
    }
    return soft, meta, inside


LIT_STREET = {"residential", "living_street", "pedestrian", "unclassified"}
LIT_MAIN = {"primary", "secondary", "tertiary"}
LIT_PATH = {"service", "footway", "path", "steps", "cycleway", "platform", "track"}


def lamps(raw, cfg, frame: Frame, dem: Dem, in_lake, lake_level):
    els = raw["highways"]["elements"]
    nodes = {e["id"]: (e["lon"], e["lat"]) for e in els if e["type"] == "node"}
    b = raw["buildings"]["elements"]
    blon = np.array([e["center"]["lon"] for e in b if "center" in e])
    blat = np.array([e["center"]["lat"] for e in b if "center" in e])
    bids = [e["id"] for e in b if "center" in e]
    bx, by = frame.xy(blon, blat)
    # built-up: at least four buildings within about 150 m (a 100 m grid, 3 x 3 cells)
    cell = 100.0
    gx0, gy0 = bx.min() - 300, by.min() - 300
    nx, ny = int((bx.max() - gx0 + 300) / cell) + 1, int((by.max() - gy0 + 300) / cell) + 1
    dens = np.zeros((ny, nx))
    np.add.at(dens, (((by - gy0) / cell).astype(int), ((bx - gx0) / cell).astype(int)), 1)
    near = sum(np.roll(np.roll(dens, i, 0), j, 1) for i in (-1, 0, 1) for j in (-1, 0, 1))

    def built_up(x, y):
        c = ((np.asarray(x) - gx0) / cell).astype(int)
        r = ((np.asarray(y) - gy0) / cell).astype(int)
        ok = (c >= 0) & (c < nx) & (r >= 0) & (r < ny)
        return ok & (near[np.clip(r, 0, ny - 1), np.clip(c, 0, nx - 1)] >= 4)

    sp, mast = cfg["lamps"]["spacing_m"], cfg["lamps"]["mast_m"]
    out, counts, lit_m = [], {"main": 0, "street": 0, "path": 0, "house": 0}, {"tagged": 0.0, "assumed": 0.0}
    lit_ways = []
    for w in (e for e in els if e["type"] == "way"):
        t = w.get("tags", {})
        hw, lit = t.get("highway"), t.get("lit")
        if lit == "no" or t.get("tunnel") in ("yes", "avalanche_protector") or t.get("covered") == "yes":
            continue
        kind = "main" if hw in LIT_MAIN else "street" if hw in LIT_STREET else "path" if hw in LIT_PATH else None
        if kind is None or (kind == "path" and lit != "yes"):
            continue
        lon, lat = np.array([nodes[i] for i in w["nodes"]]).T
        x, y = frame.xy(lon, lat)
        cum = np.concatenate([[0.0], np.cumsum(np.hypot(np.diff(x), np.diff(y)))])
        if cum[-1] < 4:
            continue
        jit = cfg["lamps"].get("gap_jitter", 0.0)
        s, at, k = [], sp[kind] * (0.15 + 0.7 * _hash01(w["id"], "phase")), 0
        while at < cum[-1]:
            s.append(at)
            # no two gaps alike: a lamp stands where a pole could, not on a ruler
            at += sp[kind] * (1.0 - jit + 2.0 * jit * _hash01(w["id"], k, "gap"))
            k += 1
        s = np.array(s)
        if not len(s):
            s = np.array([cum[-1] / 2])
        px, py = np.interp(s, cum, x), np.interp(s, cum, y)
        keep = ~in_lake(px, py)
        if lit != "yes":
            keep &= built_up(px, py)
        lit_m["tagged" if lit == "yes" else "assumed"] += float(keep.sum() * sp[kind])
        # the stretch of the way that is lit, for the light map: its own points where a lamp is kept nearby
        dense = np.arange(0, cum[-1], 6.0)
        dx, dy = np.interp(dense, cum, x), np.interp(dense, cum, y)
        ok = ~in_lake(dx, dy) & (built_up(dx, dy) if lit != "yes" else True)
        run_x, run_y = [], []
        for xx, yy, o in zip(dx, dy, np.broadcast_to(ok, dx.shape)):
            if o:
                run_x.append(xx)
                run_y.append(yy)
            elif len(run_x) > 1:
                lit_ways.append((run_x, run_y, kind))
                run_x, run_y = [], []
            else:
                run_x, run_y = [], []
        if len(run_x) > 1:
            lit_ways.append((run_x, run_y, kind))
        for k in np.nonzero(keep)[0]:
            # a lamp stands a pace or two off the way's centre line
            j = 2 * math.pi * _hash01(w["id"], k, "side")
            r = 1.0 + 2.0 * _hash01(w["id"], k, "off")
            out.append((px[k] + r * math.cos(j), py[k] + r * math.sin(j), kind, w["id"] * 1000 + int(k)))
    # one lamp where several ways meet: drop any lamp within 11 m of one already kept
    kept, grid = [], {}
    for x, y, kind, key in sorted(out, key=lambda q: ("main", "street", "path").index(q[2])):
        gi, gj = int(x // 11), int(y // 11)
        if any((x - ox) ** 2 + (y - oy) ** 2 < 121 for a in (-1, 0, 1) for c in (-1, 0, 1) for ox, oy in grid.get((gi + a, gj + c), [])):
            continue
        grid.setdefault((gi, gj), []).append((x, y))
        kept.append((x, y, kind, key))
    # some houses show a light
    for x, y, bid in zip(bx, by, bids):
        if _hash01(bid, "lit") < cfg["lamps"]["house_share"] and not in_lake(x, y):
            a = 2 * math.pi * _hash01(bid, "a")
            kept.append((x + 4 * math.cos(a), y + 4 * math.sin(a), "house", bid))
    flat = []
    for x, y, kind, key in kept:
        z = max(float(dem.elev(x, y)), lake_level + 0.5) + mast[kind]
        h = _hash01(key, "colour")
        u = _hash01(key, "power")
        # 0 sodium amber, 1 warm white, 2 cool white, 3 a window
        if kind == "house":
            colour = 2 if h < 0.1 else 3
            power = 0.14 + 0.5 * u ** 3
        elif kind == "main":
            colour = 1 if h < 0.8 else 0
            power = 0.85 + 0.42 * u
        else:
            colour = 0 if h < 0.62 else 1 if h < 0.9 else 2
            power = (0.3 if kind == "path" else 0.38) + 0.62 * u * u
        flat += [int(round(x * 10)), int(round(y * 10)), int(round(z * 10)), int(round(min(255, power * 200))), colour]
        counts[kind] += 1
    meta = {
        "count": len(kept), "by_kind": counts,
        "encoding": "flat integers, five per lamp: metres x 10 east, north and up (the frame above), power x 200, colour (0 sodium amber, 1 warm white, 2 cool white, 3 a window)",
        "real": "the streets and paths (OpenStreetMap ways), which of them are tagged lit=yes or lit=no, the tunnels (left dark), the buildings' places, the ground's height",
        "drawn": ("where each lamp stands: OpenStreetMap maps no street lamps at Hallstatt, so one is set every "
                  f"{sp['main']} m along main roads, {sp['street']} m along village streets and {sp['path']} m along lit paths; "
                  f"each gap stretched or shortened by up to {round(cfg['lamps'].get('gap_jitter', 0) * 100)} percent; "
                  "streets without a lit tag are taken as lit where at least four buildings stand within about 150 m; "
                  f"a light at {round(cfg['lamps']['house_share'] * 100)} percent of buildings; every colour and power"),
        "lit_metres": {k: round(v) for k, v in lit_m.items()},
    }
    # the lit streets' own lines, for the light on their surface: a point every 6 m, half a metre up
    roads = {"main": [], "street": []}
    for xs, ys, kind in lit_ways:
        if kind not in roads:
            continue
        line = []
        for x, y in zip(xs, ys):
            line += [int(round(x * 10)), int(round(y * 10)), int(round((max(float(dem.elev(x, y)), lake_level + 0.5) + 0.5) * 10))]
        roads[kind].append(line)
    road_meta = {
        "count": len(roads["main"]), "points": sum(len(r) // 3 for r in roads["main"]),
        "street_count": len(roads["street"]), "street_points": sum(len(r) // 3 for r in roads["street"]),
        "what": "the lit stretches of the main roads (OpenStreetMap primary, secondary and tertiary ways outside tunnels) and of the village streets (residential, living_street, pedestrian, unclassified), a point every 6 m",
        "encoding": "per stretch, flat integers, three per point: metres x 10 east, north and up",
        "lines": roads["main"],
        "streets": roads["street"],
    }
    return flat, meta, lit_ways, road_meta


# --- stars and the Milky Way -----------------------------------------------------------------


def _window(H_list, vecs, az_rng, alt_rng):
    keep = np.zeros(len(vecs), dtype=bool)
    for H in H_list:
        v = vecs @ H.T
        alt = np.degrees(np.arcsin(np.clip(v[:, 2], -1, 1)))
        az = np.degrees(np.arctan2(v[:, 0], v[:, 1])) % 360
        keep |= (alt >= alt_rng[0]) & (alt <= alt_rng[1]) & (az >= az_rng[0]) & (az <= az_rng[1])
    return keep


def stars(cfg, H_list, H_dusk=()):
    src = sky.cache_dir() / "source" / sky.HYG["file"]
    if not src.is_file() or sky.sha256_file(src) != sky.HYG["sha256"]:
        raise ClimbError("the HYG catalogue is not cached; run `python -m pipeline.sky fetch`")
    rows = list(csv.DictReader(io.StringIO(gzip.decompress(src.read_bytes()).decode("utf-8"))))
    lim = cfg["stars"]["mag_limit"]
    sel = []
    for r in rows:
        if r["id"] == "0":
            continue
        try:
            mag = float(r["mag"])
        except ValueError:
            continue
        if mag <= lim:
            sel.append((mag, int(r["id"]), float(r["ra"]) * 15.0, float(r["dec"]), float(r["ci"]) if r["ci"].strip() else None))
    ra = np.radians([s[2] for s in sel])
    dec = np.radians([s[3] for s in sel])
    vecs = np.column_stack([np.cos(dec) * np.cos(ra), np.cos(dec) * np.sin(ra), np.sin(dec)])
    keep = _window(H_list, vecs, cfg["stars"]["az_deg"], cfg["stars"]["alt_deg"])
    if len(H_dusk):
        # through the dusk the sky turns three and a half hours more; only the bright stars show in it
        bright = np.array([s_[0] <= cfg["stars"]["dusk_mag_limit"] for s_ in sel])
        keep |= bright & _window(H_dusk, vecs, cfg["stars"]["az_deg"], cfg["stars"]["alt_deg"])
    sel = sorted((s for s, k in zip(sel, keep) if k), key=lambda s: (s[0], s[1]))
    data = []
    for mag, _, ra_, dec_, bv in sel:
        data += [int(round(ra_ * 1e4)), int(round(dec_ * 1e4)), int(round(mag * 100)), 9999 if bv is None else int(round(bv * 100))]
    by_hip = {r["hip"]: r for r in rows if r["hip"]}
    swan = {}
    for key, (hip, bayer, name) in SWAN.items():
        r = by_hip.get(str(hip))
        if r is None or r["con"] != "Cyg" or r["bayer"] != bayer:
            raise ClimbError(f"swan star HIP {hip} is not {bayer} Cyg in HYG")
        swan[key] = {"hip": hip, "bayer": f"{bayer} Cyg", "name": name, "hyg_name": r["proper"] or None,
                     "ra_deg": round(float(r["ra"]) * 15, 4), "dec_deg": round(float(r["dec"]), 4), "v": float(r["mag"])}
    counts = {f"to_v{m}": sum(1 for s in sel if s[0] <= m) for m in (5, 6, 7, 8, 9, lim)}
    return {"catalogue": sky.HYG["name"], "licence": sky.HYG["licence"], "notice": sky.HYG["notice"],
            "epoch": "J2000.0 positions as published; proper motion not applied",
            "mag_limit": lim, "count": len(sel), "counts": counts,
            "window": {"az_deg": cfg["stars"]["az_deg"], "alt_deg": cfg["stars"]["alt_deg"],
                       "meaning": "a star is kept if it stands inside this window at the top station at any of five instants spread across the climb; "
                                  f"a star of V {cfg['stars'].get('dusk_mag_limit')} or brighter also if it stands inside it at any of six instants spread across the dusk"},
            "completeness": "HYG holds the whole Hipparcos catalogue: complete to about V 7.3 everywhere and to about V 9 near the galactic plane; fainter than that stars are missing here, not invented",
            "encoding": "flat integer array, four per star, brightest first: RA in 1e-4 degree, Dec in 1e-4 degree, V magnitude x 100, B-V x 100 (9999 when unknown)",
            "data": data}, swan


def milkyway(cfg, H_list):
    src = sky.cache_dir() / "source" / sky.GAIA["file"]
    if not src.is_file() or sky.sha256_file(src) != sky.GAIA["sha256"]:
        raise ClimbError("the Gaia map is not cached; run `python -m pipeline.sky fetch`")
    with Image.open(src) as im:
        ellipse = sky.gaia_ellipse(im.convert("L"))
        gaia = np.asarray(im.convert("RGB").filter(ImageFilter.GaussianBlur(cfg["milkyway"]["blur_px"])), dtype=np.float32)
    # the part of the sky the window sweeps: its outline at each instant, in J2000
    az0, az1 = cfg["stars"]["az_deg"]
    al0, al1 = cfg["stars"]["alt_deg"]
    edge = [(a, al0) for a in np.linspace(az0, az1, 40)] + [(a, al1) for a in np.linspace(az0, az1, 40)] \
        + [(az0, a) for a in np.linspace(al0, al1, 30)] + [(az1, a) for a in np.linspace(al0, al1, 30)]
    pts = []
    for H in H_list:
        for az, alt in edge:
            a, h = math.radians(az), math.radians(alt)
            pts.append(H.T @ np.array([math.cos(h) * math.sin(a), math.cos(h) * math.cos(a), math.sin(h)]))
    pts = np.array(pts)
    c = pts.mean(axis=0)
    c /= np.linalg.norm(c)
    ra_c, dec_c = sky.vec_to_radec(tuple(c))
    # a frame whose x axis is the field's centre and whose z axis is as near north as it can be
    north = np.array([0.0, 0.0, 1.0])
    yv = np.cross(north, c)
    yv /= np.linalg.norm(yv)
    zv = np.cross(c, yv)
    M = np.array([c, yv, zv])
    q = pts @ M.T
    lon = np.degrees(np.arctan2(q[:, 1], q[:, 0]))
    lat = np.degrees(np.arcsin(np.clip(q[:, 2], -1, 1)))
    m = cfg["milkyway"]["margin_deg"]
    half_w = math.ceil(max(abs(lon.min()), abs(lon.max())) + m)
    half_h = math.ceil(max(abs(lat.min()), abs(lat.max())) + m)
    ppd = cfg["milkyway"]["px_per_deg"]
    W, Hh = int(2 * half_w * ppd), int(2 * half_h * ppd)
    lo = np.radians(half_w - (np.arange(W) + 0.5) / ppd)       # column 0 is the east (larger RA) edge
    la = np.radians(half_h - (np.arange(Hh) + 0.5) / ppd)      # row 0 is the north edge
    LO, LA = np.meshgrid(lo, la)
    v = np.stack([np.cos(LA) * np.cos(LO), np.cos(LA) * np.sin(LO), np.sin(LA)], axis=-1) @ M
    gal = v @ np.array(sky.ICRS_TO_GAL).T
    l = np.arctan2(gal[..., 1], gal[..., 0])
    b_ = np.arcsin(np.clip(gal[..., 2], -1, 1))
    lam = (l + np.pi) % (2 * np.pi) - np.pi
    den = np.sqrt(1 + np.cos(b_) * np.cos(lam / 2))
    hx = 2 * math.sqrt(2) * np.cos(b_) * np.sin(lam / 2) / den
    hy = math.sqrt(2) * np.sin(b_) / den
    cx, cy, ea, eb = ellipse
    gxp = np.clip(cx - hx / (2 * math.sqrt(2)) * ea - 0.5, 0, gaia.shape[1] - 1.001)
    gyp = np.clip(cy - hy / math.sqrt(2) * eb - 0.5, 0, gaia.shape[0] - 1.001)
    x0, y0 = gxp.astype(int), gyp.astype(int)
    fx, fy = (gxp - x0)[..., None], (gyp - y0)[..., None]
    out = (gaia[y0, x0] * (1 - fx) * (1 - fy) + gaia[y0, x0 + 1] * fx * (1 - fy)
           + gaia[y0 + 1, x0] * (1 - fx) * fy + gaia[y0 + 1, x0 + 1] * fx * fy)
    im = Image.fromarray(np.clip(np.round(out), 0, 255).astype(np.uint8), "RGB")
    meta = {
        "file": "climb-milkyway.webp", "width": W, "height": Hh, "px_per_deg": ppd,
        "centre": {"ra_deg": round(ra_c, 4), "dec_deg": round(dec_c, 4)},
        "half_width_deg": half_w, "half_height_deg": half_h,
        "matrix": [[round(float(x), 8) for x in row] for row in M],
        "layout": ("a plate carree in a frame turned so the field's centre is at longitude 0, latitude 0 with north up: "
                   "a J2000 unit vector v goes to q = matrix v, longitude atan2(q.y, q.x), latitude asin(q.z); "
                   "column 0 is longitude +half_width (east), row 0 is latitude +half_height (north)"),
        "values": f"the Gaia map's own sRGB values, Gaussian blur radius {cfg['milkyway']['blur_px']} px on the {gaia.shape[1]} x {gaia.shape[0]} map, bilinear",
        "what": "integrated starlight from Gaia DR2 (1.7 billion stars) with its dust lanes, in the map's own colours; a map of star density and colour, not a photograph of the sky",
        "source": sky.GAIA["page"], "licence": sky.GAIA["licence"], "licence_url": sky.GAIA["licence_url"],
        "notice": sky.GAIA["notice"], "sha256_source": sky.GAIA["sha256"],
    }
    return im, meta


# --- the photograph: the sky's colours and the spruce ----------------------------------------


def _camera_jpeg(cfg):
    path = Path(cfg["camera_frame"]["file"]).expanduser()
    if not path.is_file():
        raise ClimbError(f"{path} is not on this machine")
    jpg = subprocess.run(["exiftool", "-b", "-JpgFromRaw", str(path)], capture_output=True, check=True).stdout
    if len(jpg) < 100000:
        raise ClimbError(f"{path} holds no full-size JPEG")
    return Image.open(io.BytesIO(jpg)).convert("RGB"), path, terrain.sha256_file(path)


def sky_colours(im: Image.Image, alt_of, tree_from=0.6):
    """The sky's colour by altitude: the 35th percentile of each channel (under the stars, over the noise) in
    bands eight pixels deep across the tree-free part of a 1/8-scale copy."""
    W, Hh = im.size
    small = np.asarray(im.resize((W // 8, Hh // 8), Image.BOX), dtype=np.float32)
    out = []
    for row in range(4, small.shape[0] - 4, 8):
        band = small[row - 4:row + 4, 4:int(small.shape[1] * tree_from)].reshape(-1, 3)
        lum = band @ np.array([0.2126, 0.7152, 0.0722])
        alt = alt_of(W * 0.3, (row + 0.5) * 8)
        rgb = np.percentile(band, 35, axis=0)
        out.append((round(alt, 2), [int(round(v)) for v in rgb], float(np.percentile(lum, 35))))
    # rows under the ridge are land: stop where the brightness falls to half of the brightest sky band
    top = max(o[2] for o in out)
    cut = [o for o in out if o[0] > 0]
    keep = []
    for o in cut:
        if keep and o[2] < 0.5 * top and o[0] < 14:
            break
        keep.append(o)
    return [{"alt_deg": a, "srgb": c} for a, c, _ in keep]


def spruce(im: Image.Image, alt_of, ridge_alt, out_h=1400, left=0.655):
    """The tree at the right edge, traced: darker than the sky beside it, or green; joined to the right edge.
    Worked at twice the size it is written at, so the outline's edge is soft, not stepped."""
    W, Hh = im.size
    work = out_h * 2
    sc = work / Hh
    crop = im.crop((int(W * left), 0, W, Hh)).resize((int(round(W * (1 - left) * sc)), work), Image.LANCZOS)
    a = np.asarray(crop.filter(ImageFilter.GaussianBlur(2.2)), dtype=np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    # the sky's brightness per row, from the tree-free part of the frame
    strip = np.asarray(im.crop((int(W * 0.25), 0, int(W * 0.6), Hh)).resize((60, work), Image.BOX), dtype=np.float32)
    sky_l = np.percentile(strip @ np.array([0.2126, 0.7152, 0.0722]), 40, axis=1)
    sky_l = np.maximum.accumulate(sky_l[::-1])[::-1]  # under the ridge, keep the last sky row's value
    green = (g - (r + b) / 2) > 10
    dark = lum < 0.6 * sky_l[:, None]
    rows_alt = np.array([alt_of(W * 0.8, (i + 0.5) / sc) for i in range(work)])
    under = (rows_alt < ridge_alt + 0.6)[:, None]
    # under the ridge the slope behind is darker than the sky but not as dark as the tree's own shadows
    deep = lum < 0.28 * sky_l[:, None]
    tree = green | np.where(under, deep, dark)
    tree_im = Image.fromarray((tree * 255).astype(np.uint8), "L").filter(ImageFilter.MedianFilter(5))
    tree = np.asarray(tree_im) > 127
    # keep what is joined to the right edge (the trunk side): grow from there inside the mask
    seed = np.zeros_like(tree)
    seed[:, int(tree.shape[1] * 0.86):] = tree[:, int(tree.shape[1] * 0.86):]
    cur = Image.fromarray((seed * 255).astype(np.uint8), "L")
    mask_im = Image.fromarray((tree * 255).astype(np.uint8), "L")
    grow = Image.fromarray((np.asarray(mask_im.filter(ImageFilter.MaxFilter(7))) > 0).astype(np.uint8) * 255, "L")
    for _ in range(3000):
        nxt = Image.fromarray(np.minimum(np.asarray(cur.filter(ImageFilter.MaxFilter(5))), np.asarray(grow)), "L")
        if nxt.tobytes() == cur.tobytes():
            break
        cur = nxt
    joined = (np.asarray(cur) > 127) & tree
    small = (crop.size[0] // 2, out_h)
    alpha = Image.fromarray((joined * 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(1.0)).resize(small, Image.LANCZOS)
    lit = np.clip((np.maximum(g, lum) - 18) / 150.0, 0, 1) ** 0.8
    lit_im = Image.fromarray(np.round(lit * 255).astype(np.uint8), "L").resize(small, Image.LANCZOS)
    la = Image.merge("RGBA", (lit_im, lit_im, lit_im, alpha))
    cover = float(joined.mean())
    cols = np.nonzero(joined.any(axis=0))[0]
    meta = {
        "file": "climb-spruce.webp", "width": la.size[0], "height": la.size[1],
        "left": left, "left_meaning": "the tracing covers the photograph from this share of its width to its right edge, top to bottom",
        "leftmost": round(left + (1 - left) * float(cols[0]) / la.size[0], 4),
        "channels": "alpha: the tree; grey: how brightly it was lit in the camera's own frame (0 to 1), for the lower branches",
        "method": "darker than 0.6 of the sky beside it (0.28 under the ridge, where the slope behind is dark too), or greener than red and blue by 10 of 255, on the camera's JPEG at twice this size; a 5 x 5 median; only what is joined to the right edge; halved",
        "cover": round(cover, 4),
        "what": "a tracing of the spruce's outline, not the photograph",
    }
    return la, meta


# --- build ----------------------------------------------------------------------------------


def _write(path: Path, data: bytes, log):
    if path.is_file() and path.read_bytes() == data:
        log(f"climb: {path.name} unchanged ({len(data)} bytes)")
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    terrain._atomic_write_bytes(path, data)
    log(f"climb: {path.name} written ({len(data)} bytes)")


def _png(im: Image.Image) -> bytes:
    buf = io.BytesIO()
    im.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def _compact(doc, keys) -> bytes:
    """indent 2, but the long arrays named by `keys` (paths of dict keys) on one line each."""
    marks = {}

    def swap(node, trail=()):
        if isinstance(node, dict):
            return {k: swap(v, trail + (k,)) for k, v in node.items()}
        if isinstance(node, list) and trail and trail[-1] in keys:
            tag = f"@@{len(marks)}@@"
            marks[tag] = json.dumps(node, separators=(",", ":"), ensure_ascii=False)
            return tag
        if isinstance(node, list):
            return [swap(v, trail) for v in node]
        return node

    text = json.dumps(swap(doc), indent=2, ensure_ascii=False)
    for tag, val in marks.items():
        text = text.replace(f'"{tag}"', val, 1)
    json.loads(text)
    return (text + "\n").encode("utf-8")


def build(cfg, log=print):
    out_dir = paths.REPO_ROOT / cfg["out_dir"]
    content = json.loads(paths.DEFAULT_CONTENT_OUT.read_text(encoding="utf-8"))
    photo = next((p for p in content["photos"] if p["id"] == cfg["photo"]), None)
    if photo is None:
        raise ClimbError(f"{cfg['photo']} is not in the content set")
    if photo["time"]["correction_source"] not in sky.CORRECTED_SOURCES or photo["location"]["confidence"] != "verified":
        raise ClimbError("the photograph's clock or place is not confirmed; no sky is drawn from it")
    lat0, lon0 = photo["location"]["lat"], photo["location"]["lon"]
    t1 = sky.parse_utc(photo["time"]["corrected_utc"])
    story = json.loads((paths.REPO_ROOT / cfg["story"]).read_text(encoding="utf-8"))
    clip = next((m for m in story["media"] if m.get("caption") == cfg["start_clip_caption"]), None)
    if clip is None:
        raise ClimbError("the story has no 'Going up' clip")
    t0 = datetime.fromisoformat(clip["recorded_local"]).astimezone(timezone.utc)
    solve = json.loads((paths.REPO_ROOT / cfg["solve"]).read_text(encoding="utf-8"))
    if not solve.get("solved") or solve["image_sha256"] != photo.get("sha256"):
        raise ClimbError("the plate solve is not of this photograph")
    relief = json.loads((paths.REPO_ROOT / cfg["relief"]).read_text(encoding="utf-8"))

    frame = Frame(lat0, lon0)
    jd0, jd1 = sky.julian_date(t0), sky.julian_date(t1)
    top, ray, alt_of = pointing(solve, jd1, lat0, lon0)
    log(f"climb: the camera at the top: azimuth {top['az_deg']}, altitude {top['alt_deg']}, roll {top['roll_deg']}, "
        f"{top['hfov_deg']} x {top['vfov_deg']} degrees")

    # the elevation tile
    name = terrain.cop30_tile_name(lat0, lon0)
    tif = terrain.DEFAULT_CACHE / "source" / f"{name}.tif"
    tile_meta = json.loads((terrain.DEFAULT_CACHE / "source" / f"{name}.json").read_text(encoding="utf-8"))
    if terrain.sha256_file(tif) != tile_meta["sha256"]:
        raise ClimbError(f"{name}.tif does not hash to its manifest")
    dem = Dem(terrain.read_dem(tif), frame)

    eye = cfg["eye_m"]
    path, h0, h1, bearing, horiz = track(relief, frame, eye)
    k_refr = cfg["terrain"]["refraction_k"]
    terr_im, terr_meta, cells = terrain_grid(dem, cfg, path, k_refr)
    log(f"climb: terrain {terr_meta['width']} x {terr_meta['height']} cells, {terr_meta['z_min_m']} to {terr_meta['z_max_m']} m")

    raw, osm_man = _load_osm(cfg)
    lake_im, lake_meta, in_lake = lake(raw["lake"], cfg, frame, dem)
    log(f"climb: lake raster {lake_meta['width']} x {lake_meta['height']}, level {lake_meta['level_m']} m")
    lamp_data, lamp_meta, lit_ways, road_meta = lamps(raw, cfg, frame, dem, in_lake, lake_meta["level_m"])
    log(f"climb: {lamp_meta['count']} lamps {lamp_meta['by_kind']}, lit metres {lamp_meta['lit_metres']}; main road {road_meta['count']} stretches, {road_meta['points']} points")

    # the dusk: the sun from the alpenglow photograph to the climb's first instant, at the foot of the stairs
    foot_lon, foot_lat = frame.lonlat(path[0][0], path[0][1])
    dusk_meta, td0, sun_az = dusk(cfg, photo, round(float(foot_lat), 6), round(float(foot_lon), 6), round(h0, 1), t0)
    log(f"climb: dusk {dusk_meta['sun_start']} to {dusk_meta['sun_end']}; {dusk_meta['events_local']}")
    light_im, light_meta = light_grid(dem, cells, sun_az, k_refr)
    dusk_meta["light"] = light_meta
    dusk_meta["colours"] = dusk_colours(cfg)
    medians = {k: v["median"] for k, v in dusk_meta["colours"]["boxes"].items()}
    log(f"climb: the sun's skyline along {light_meta['az_deg']}; the photograph's colours {medians}")

    H_list = [np.array(sky.horizon_matrix(jd0 + (jd1 - jd0) * k / 4, lat0, lon0)) for k in range(5)]
    jdd = sky.julian_date(td0)
    H_dusk = [np.array(sky.horizon_matrix(jdd + (jd0 - jdd) * k / 5, lat0, lon0)) for k in range(6)]
    star_doc, swan = stars(cfg, H_list, H_dusk)
    log(f"climb: {star_doc['count']} stars {star_doc['counts']}")
    mw_im, mw_meta = milkyway(cfg, H_list)
    log(f"climb: Milky Way patch {mw_meta['width']} x {mw_meta['height']} round RA {mw_meta['centre']['ra_deg']}, Dec {mw_meta['centre']['dec_deg']}")

    # the photograph and the camera's own frame
    arch = paths.source_path(paths.DEFAULT_ARCHIVE, photo["file"]) if "file" in photo else None
    if arch is None or not arch.is_file():
        raise ClimbError("the photograph is not in the archive on this machine")
    if terrain.sha256_file(arch) != photo["sha256"]:
        raise ClimbError("the archive file is not the photograph the content set names")
    with Image.open(arch) as im:
        edited = sky_colours(im.convert("RGB"), alt_of)
    cam_im, cam_path, cam_sha = _camera_jpeg(cfg)
    if cam_im.size != (solve["width"], solve["height"]):
        raise ClimbError("the camera's JPEG is not the solve's pixel size")
    unedited = sky_colours(cam_im, alt_of)
    # the ridge under the tree, for the tracing: the terrain's own skyline at the tree's bearing
    ridge_alt = max(a["alt_deg"] for a in edited[-1:])
    spruce_im, spruce_meta = spruce(cam_im, alt_of, ridge_alt)
    log(f"climb: spruce {spruce_meta['width']} x {spruce_meta['height']}, {round(spruce_meta['cover'] * 100)} percent tree, from {spruce_meta['leftmost']} of the width")

    buf = io.BytesIO()
    if not features.check("webp"):
        raise ClimbError("this Pillow has no WebP")
    mw_im.save(buf, format="WEBP", quality=90, method=6)
    _write(out_dir / "climb-milkyway.webp", buf.getvalue(), log)
    _write(out_dir / "climb-terrain.png", _png(terr_im), log)
    lake_meta["channels"] = "one channel: the lake (255 inside, shore at 128)"
    _write(out_dir / "climb-lake.png", _png(lake_im), log)
    _write(out_dir / "climb-light.png", _png(light_im), log)
    buf = io.BytesIO()
    spruce_im.save(buf, format="WEBP", quality=84, alpha_quality=92, method=6)
    _write(out_dir / "climb-spruce.webp", buf.getvalue(), log)
    _write(out_dir / "climb-stars.json", _compact(star_doc, {"data"}), log)

    ft = lambda m: m / 0.3048
    doc = {
        "$comment": "Written by pipeline/high_places_climb.py; do not edit by hand.",
        "room": cfg["room"],
        "frame": {
            "origin": {"lat": lat0, "lon": lon0, "from": f"photo {photo['id']}: {photo['location'].get('basis', '')}"},
            "axes": "x metres east, y metres north of the origin (local equirectangular); z metres above the EGM2008 geoid",
            "m_per_deg_lon": round(frame.mx, 3), "m_per_deg_lat": round(frame.my, 3),
        },
        "time": {
            "start_utc": t0.strftime("%Y-%m-%dT%H:%M:%SZ"), "start_from": f"the story's '{clip['caption']}' clip: {clip['recorded_source']}",
            "end_utc": t1.strftime("%Y-%m-%dT%H:%M:%SZ"), "end_from": f"photo {photo['id']}: {photo['time'].get('manual_basis', photo['time']['correction_source'])}",
            "zone": "CEST (UTC+2)", "utc_offset_hours": 2,
        },
        "camera_top": {**top, "from": f"{cfg['solve']} at the capture instant, at the origin"},
        "track": {
            "name": relief["line"]["name"], "osm_way": relief["line"]["osm_way"], "claim": relief["line"]["claim"],
            "from": cfg["relief"], "bearing_deg": round(bearing, 1), "horizontal_m": round(horiz, 1),
            "valley_m": h0, "top_m": h1, "valley_ft": round(ft(h0)), "top_ft": round(ft(h1)),
            "eye_m": eye,
            "points": path,
            "points_meaning": f"{PATH_POINTS} camera positions [x, y, z], evenly spaced in height from the valley station to the top station (z includes the eye's {eye} m)",
            "pace": "drawn: the height runs evenly across the time between the two instants; nobody logged the climb",
        },
        "terrain": terr_meta,
        "lake": lake_meta,
        "lamps": {**lamp_meta, "data": lamp_data},
        "roads": road_meta,
        "dusk": dusk_meta,
        "stars": {"file": "climb-stars.json", "count": star_doc["count"], "mag_limit": star_doc["mag_limit"]},
        "swan": {"stars": swan, "strokes": SWAN_STROKES, "named": SWAN_NAMED,
                 "note": "the figure is the traditional one; Eps Cyg is named Gienah here as on the page (HYG and the IAU list it as Aljanah)"},
        "milkyway": mw_meta,
        "spruce": spruce_meta,
        "sky_colours": {
            "method": "per band of altitude, the 35th percentile of each sRGB channel across the tree-free part of the frame (under the stars, over the noise), on a 1/8-scale copy; altitude from the plate solve",
            "photograph": edited,
            "camera_frame": unedited,
            "camera_frame_from": f"the JPEG inside {cam_path.name} (sha256 {cam_sha[:16]}), the same exposure, unedited",
        },
        "sources": {
            "elevation": {"name": terrain.COP30["dataset"], "tile": tile_meta["tile"], "url": tile_meta["url"],
                          "sha256": tile_meta["sha256"], "last_modified": tile_meta["last_modified"], "fetched_at": tile_meta["fetched_at"],
                          "licence": terrain.COP30["licence"], "licence_url": terrain.COP30["licence_url"],
                          "notice": terrain.COP30["derived_notice"], "surface": terrain.COP30["surface"]},
            "osm": {"provider": "OpenStreetMap", "attribution": terrain.OSM["notice"], "licence": terrain.OSM["licence"],
                    "licence_url": terrain.OSM["licence_url"], "via": terrain.OSM["endpoint"],
                    "queries": {k: {kk: v[kk] for kk in ("query", "osm_base", "fetched_at", "sha256")} for k, v in osm_man["files"].items()}},
            "stars": {"name": sky.HYG["name"], "licence": sky.HYG["licence"], "licence_url": sky.HYG["licence_url"],
                      "notice": sky.HYG["notice"], "sha256": sky.HYG["sha256"]},
            "milkyway": {"name": sky.GAIA["name"], "licence": sky.GAIA["licence"], "licence_url": sky.GAIA["licence_url"],
                         "notice": sky.GAIA["notice"], "sha256": sky.GAIA["sha256"]},
            "solve": {"file": cfg["solve"], "attribution": solve.get("attribution", [])},
        },
        "attribution": [
            "Heights and the ridge " + terrain.COP30["derived_notice"],
            "Streets, buildings and the lake's outline " + terrain.OSM["notice"] + ", ODbL 1.0",
            sky.HYG["notice"],
            sky.GAIA["notice"],
        ],
    }
    _write(out_dir / "climb.json", _compact(doc, {"points", "row_spans", "data", "matrix", "photograph", "camera_frame", "lines", "streets", "box", "median", "p85", "az_deg"}), log)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="pipeline.high_places_climb", description=__doc__.split("\n\n")[0])
    ap.add_argument("command", choices=["fetch", "build"])
    ap.add_argument("--config", default=str(CONFIG))
    ap.add_argument("--refresh", action="store_true")
    a = ap.parse_args(argv)
    cfg = json.loads(Path(a.config).read_text(encoding="utf-8"))
    try:
        if a.command == "fetch":
            fetch(cfg, refresh=a.refresh)
        else:
            build(cfg)
    except (ClimbError, terrain.TerrainError, sky.SkyError) as e:
        print(f"climb: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

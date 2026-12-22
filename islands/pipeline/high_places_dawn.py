"""The dawn over the lake (High places room): what the ground under the lake part is drawn from.

CLI, not an enrich stage (the elevation tile is large and gitignored; the outputs are committed):

    PIPELINE_MODULE=pipeline.high_places_dawn pipeline/run.sh build      offline but for one cached weather fetch

Writes, in site/src/atmosphere/records/generated/high-places/:

* dawn.json: the view (where Jack stood in the lake on 28 April 2025, the tripod photograph's GPS; the bearings
  and heights the panorama covers), the sun minute by minute from 06:00 to 08:30 CEST (NOAA's equations, with
  refraction), the minute it first clears the skyline where he stood, and the weather of those hours (Open-Meteo's
  archive of the ECMWF IFS model for that cell: air temperature, dew point, humidity, cloud, wind; modelled, not
  measured). Nothing in it is drawn.
* dawn-terrain.png: the ground seen from where he stood, one texel per PX_PER_DEG of a degree, bearings
  BEARINGS[0] to BEARINGS[1] across, heights ELEV[0] to ELEV[1] up (rows from the top), from Copernicus GLO-30 (a
  surface model: treetops and roofs; heights above the geoid). Per texel:
    R  the distance to the ground the line of sight first meets, log-encoded: d = DIST0 * exp(R / 255 * ln(DIST1/DIST0))
    G  the minute after 06:00 CEST at which the sun first reaches that ground (255: not before 10:15): the sun's
       height against the skyline seen from that spot toward the sun's bearing (computed at five bearings and
       interpolated); worked out at a quarter of the texels and filtered up, so the edge of the light is soft
    B  steepness: 0 flat, 255 at 60 degrees or more (rock rather than forest, to the eye)
    A  how much of the texel is ground (the skyline is antialiased: each column is marched exactly)
* dawn-normal.png: the ground's surface normal at the same texel: R east, G north (x 127.5 + 127.5; up is what is
  left of a unit vector); B the ground's height, ALT0 + B * ALT_STEP metres (snow lies by it).

The tile's lake is flat at 504.0 m (the published level is 508 m); the eye is EYE_M above it.
"""

import argparse
import hashlib
import json
import math
import sys
import urllib.request
from datetime import datetime, timedelta, timezone

import numpy as np
from PIL import Image

from . import paths, terrain

OUT_DIR = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "records" / "generated" / "high-places"
CACHE = paths.REPO_ROOT / "pipeline" / "conditions_cache"
CONTENT = paths.REPO_ROOT / "content" / "photography" / "content.json"
VIEW_PHOTO = "hallstatt-apr-20250428-001"  # the stack: its place is the tripod photograph's GPS (Jack)
EYE_M = 1.6
ALT0, ALT_STEP = 500.0, 10.0
WATER_TOL_M = 0.8
NEAR_SHORE_M, NEAR_SHORE_DEG = 900.0, 2.0  # ground this close to the lake's level is the lake
BEARINGS = (70.0, 175.0)  # degrees, clockwise from north: across the lake toward the sunrise and down it to the south-east
ELEV = (-1.0, 32.0)
PX_PER_DEG = 24
DIST0, DIST1 = 20.0, 30000.0
LIT_BLUR = 5.0  # texels: the light's edge is soft (a minute or two of the sun's climb), and a lone texel never flickers
LIT_SCALE = 4  # the light's edge is worked out at a quarter of the texels each way
SUN_BEARINGS = (70.0, 76.0, 82.0, 88.0, 94.0)
DAY_UTC = datetime(2025, 4, 28, tzinfo=timezone.utc)
CEST = timedelta(hours=2)
R_EARTH = 6371000.0
REFRACTION_K = 0.13  # the usual terrestrial refraction coefficient

WEATHER_URL = ("https://archive-api.open-meteo.com/v1/archive?latitude=47.56420&longitude=13.65000"
               "&start_date=2025-04-27&end_date=2025-04-28&hourly=temperature_2m,dew_point_2m,relative_humidity_2m,"
               "cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m,"
               "wind_gusts_10m,shortwave_radiation,direct_radiation,diffuse_radiation"
               "&wind_speed_unit=ms&timezone=UTC&models=ecmwf_ifs")
RAD = math.pi / 180


def log(*a):
    print("dawn:", *a, file=sys.stderr)


def sun_at(t: datetime, lat: float, lon: float):
    """NOAA's solar position: (altitude with refraction, azimuth from north clockwise, geometric altitude), degrees."""
    jd = t.timestamp() / 86400 + 2440587.5
    T = (jd - 2451545) / 36525
    L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360
    M = 357.52911 + T * (35999.05029 - 0.0001537 * T)
    e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T)
    C = (math.sin(M * RAD) * (1.914602 - T * (0.004817 + 0.000014 * T)) + math.sin(2 * M * RAD) * (0.019993 - 0.000101 * T)
         + math.sin(3 * M * RAD) * 0.000289)
    om = 125.04 - 1934.136 * T
    lam = L0 + C - 0.00569 - 0.00478 * math.sin(om * RAD)
    eps = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 + 0.00256 * math.cos(om * RAD)
    dec = math.asin(math.sin(eps * RAD) * math.sin(lam * RAD)) / RAD
    y = math.tan(eps / 2 * RAD) ** 2
    eot = 4 * (y * math.sin(2 * L0 * RAD) - 2 * e * math.sin(M * RAD) + 4 * e * y * math.sin(M * RAD) * math.cos(2 * L0 * RAD)
               - 0.5 * y * y * math.sin(4 * L0 * RAD) - 1.25 * e * e * math.sin(2 * M * RAD)) / RAD
    mins = (t.timestamp() / 60) % 1440
    ha = ((mins + eot + 4 * lon) % 1440) / 4 - 180
    cz = math.sin(lat * RAD) * math.sin(dec * RAD) + math.cos(lat * RAD) * math.cos(dec * RAD) * math.cos(ha * RAD)
    zen = math.acos(max(-1, min(1, cz))) / RAD
    az = math.acos(max(-1, min(1, (math.sin(lat * RAD) * cz - math.sin(dec * RAD)) / (math.cos(lat * RAD) * math.sin(zen * RAD))))) / RAD
    az = (az + 180) % 360 if ha > 0 else (540 - az) % 360
    el = 90 - zen
    if el > 85:
        refr = 0.0
    elif el > 5:
        tn = math.tan(el * RAD)
        refr = (58.1 / tn - 0.07 / tn ** 3 + 0.000086 / tn ** 5) / 3600
    elif el > -0.575:
        refr = (1735 + el * (-518.2 + el * (103.4 + el * (-12.79 + el * 0.711)))) / 3600
    else:
        refr = -20.774 / math.tan(el * RAD) / 3600
    return el + refr, az, el


class Dem:
    """The tile as a numpy array with vectorised bilinear sampling on a local flat map (metres east, north)."""

    def __init__(self, grid, lat0, lon0):
        self.z = np.frombuffer(grid.values, dtype=np.float32).reshape(grid.height, grid.width).astype(np.float64)
        self.g = grid
        self.lat0, self.lon0 = lat0, lon0
        self.my = 111132.92 - 559.82 * math.cos(2 * lat0 * RAD) + 1.175 * math.cos(4 * lat0 * RAD)
        self.mx = 111412.84 * math.cos(lat0 * RAD) - 93.5 * math.cos(3 * lat0 * RAD)

    def at(self, x, y):
        lon = self.lon0 + x / self.mx
        lat = self.lat0 + y / self.my
        c = (lon - self.g.lon0) / self.g.dlon
        r = (self.g.lat0 - lat) / self.g.dlat
        inside = (c >= 0) & (c <= self.g.width - 2) & (r >= 0) & (r <= self.g.height - 2)
        c = np.clip(c, 0, self.g.width - 2.0001)
        r = np.clip(r, 0, self.g.height - 2.0001)
        c0 = np.floor(c).astype(np.int64)
        r0 = np.floor(r).astype(np.int64)
        fc, fr = c - c0, r - r0
        z = self.z
        v = (z[r0, c0] * (1 - fc) * (1 - fr) + z[r0, c0 + 1] * fc * (1 - fr) + z[r0 + 1, c0] * (1 - fc) * fr + z[r0 + 1, c0 + 1] * fc * fr)
        return np.where(inside, v, np.nan)


def drop(d):
    """How far the ground at distance d sits below the eye's level line: the earth's curve less refraction."""
    return d * d / (2 * R_EARTH) * (1 - REFRACTION_K)


def steps():
    out, d = [], DIST0
    while d < DIST1:
        out.append(d)
        d += 4.0 + d * 0.006
    return np.array(out)


def panorama(dem, eye, level):
    cols = int(round((BEARINGS[1] - BEARINGS[0]) % 360 * PX_PER_DEG))
    rows = int(round((ELEV[1] - ELEV[0]) * PX_PER_DEG))
    ds = steps()
    # bearing at each column's centre, elevation at each row's centre (row 0 at the top)
    b = (BEARINGS[0] + (np.arange(cols) + 0.5) / PX_PER_DEG) % 360
    e_top = ELEV[1] - np.arange(rows) / PX_PER_DEG  # each row's top edge
    e_mid = e_top - 0.5 / PX_PER_DEG
    dist = np.full((rows, cols), np.nan)
    cover = np.zeros((rows, cols))
    hx = np.full((rows, cols), np.nan)
    hy = np.full((rows, cols), np.nan)
    skyline = np.zeros(cols)
    for j in range(cols):
        br = b[j] * RAD
        x, y = ds * math.sin(br), ds * math.cos(br)
        h = dem.at(x, y)
        valid = ~np.isnan(h)
        if not valid.any():
            continue
        last = np.argmax(~valid) if not valid.all() else len(ds)
        a = np.degrees(np.arctan2(h[:last] - eye - drop(ds[:last]), ds[:last]))
        cm = np.maximum.accumulate(a)
        skyline[j] = cm[-1]
        # the first step at which the running maximum reaches each row's middle: where its line of sight meets ground
        k = np.searchsorted(cm, e_mid)
        # (the near shore low in the view is the village's roofs and gardens, which 30 m cells turn to lumps: low
        # rows look past it, as if it were not there, to the far shore over the water)
        low = e_mid < NEAR_SHORE_DEG
        a_far = np.where(ds[:last] >= NEAR_SHORE_M, a, -90.0)
        k[low] = np.searchsorted(np.maximum.accumulate(a_far), e_mid[low])
        hit = k < last
        land = hit.copy()
        land[hit] = h[k[hit]] > level + WATER_TOL_M
        dist[land, j] = ds[k[land]]
        hx[land, j] = x[k[land]]
        hy[land, j] = y[k[land]]
        # coverage: the share of the row under the skyline (only the row the skyline crosses is partial); no water
        cover[:, j] = np.clip((cm[-1] - (e_top - 1.0 / PX_PER_DEG)) * PX_PER_DEG, 0, 1) * land
    return b, e_mid, dist, cover, hx, hy, skyline


def normals(dem, hx, hy):
    s = 15.0
    zx = (dem.at(hx + s, hy) - dem.at(hx - s, hy)) / (2 * s)
    zy = (dem.at(hx, hy + s) - dem.at(hx, hy - s)) / (2 * s)
    n = np.stack([-zx, -zy, np.ones_like(zx)])
    n /= np.linalg.norm(n, axis=0)
    return n


def horizon_toward(dem, px, py, pz, az):
    """The skyline's height (degrees) seen from each point toward bearing az."""
    br = az * RAD
    best = np.full(px.shape, -90.0)
    d = 30.0
    while d < 16000:
        z = dem.at(px + d * math.sin(br), py + d * math.cos(br))
        ang = np.degrees(np.arctan2(z - pz - drop(d), d))
        best = np.where(np.isnan(ang), best, np.maximum(best, ang))
        d += 15.0 + d * 0.01
    return best


def lit_minutes(dem, hx, hy, sun):
    """For each point, the first minute after 06:00 CEST at which the sun stands over its skyline toward the sun."""
    ok = ~np.isnan(hx)
    px, py = np.where(ok, hx, 0.0), np.where(ok, hy, 0.0)
    pz = dem.at(px, py) + 2.0
    hz = np.stack([horizon_toward(dem, px, py, pz, a) for a in SUN_BEARINGS])
    out = np.full(px.shape, 255.0)
    for m, (alt, az, _) in enumerate(sun):
        if m >= 255:
            break
        # the skyline at the sun's bearing, between the two computed bearings either side
        f = np.interp(az, SUN_BEARINGS, np.arange(len(SUN_BEARINGS)))
        i0 = int(min(len(SUN_BEARINGS) - 2, math.floor(f)))
        t = f - i0
        sky = hz[i0] * (1 - t) + hz[i0 + 1] * t
        newly = (out == 255.0) & (alt > sky) & ok
        out[newly] = m
    return out


def blur(z, sigma):
    """A separable Gaussian blur, edges held."""
    r = int(math.ceil(3 * sigma))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    zp = np.pad(z, r, mode="edge")
    zp = sum(k[j] * zp[:, j : j + z.shape[1]] for j in range(2 * r + 1))
    return sum(k[j] * zp[j : j + z.shape[0], :] for j in range(2 * r + 1))


def weather():
    key = hashlib.sha256(WEATHER_URL.encode()).hexdigest()[:16]
    path = CACHE / f"open-meteo-dawn-{key}.json"
    if path.is_file():
        raw = path.read_bytes()
    else:
        log("fetching", WEATHER_URL)
        with urllib.request.urlopen(WEATHER_URL, timeout=30) as r:
            raw = r.read()
        doc = {"url": WEATHER_URL, "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "body": json.loads(raw)}
        path.write_text(json.dumps(doc, indent=1), encoding="utf-8")
        raw = path.read_bytes()
    doc = json.loads(raw)
    h = doc["body"]["hourly"]
    hours = []
    for i, t in enumerate(h["time"]):
        utc = datetime.fromisoformat(t).replace(tzinfo=timezone.utc)
        local = utc + CEST
        if not (local.day == 28 and 4 <= local.hour <= 10):
            continue
        hours.append({
            "local": local.strftime("%H:%M"),
            "temp_c": h["temperature_2m"][i], "dew_point_c": h["dew_point_2m"][i], "humidity_pct": h["relative_humidity_2m"][i],
            "cloud_pct": h["cloud_cover"][i], "cloud_low_pct": h["cloud_cover_low"][i], "cloud_mid_pct": h["cloud_cover_mid"][i],
            "cloud_high_pct": h["cloud_cover_high"][i], "wind_ms": h["wind_speed_10m"][i], "wind_from_deg": h["wind_direction_10m"][i],
            "gust_ms": h["wind_gusts_10m"][i], "shortwave_wm2": h["shortwave_radiation"][i], "direct_wm2": h["direct_radiation"][i],
        })
    return {
        "what": "modelled, not measured: hourly values of the ECMWF IFS model for the grid cell over the lake, as archived by Open-Meteo",
        "source": {"name": "Open-Meteo Historical Weather API, ECMWF IFS model", "url": WEATHER_URL, "licence": "CC BY 4.0",
                   "notice": "Weather data by Open-Meteo.com (ECMWF IFS, CC BY 4.0)", "cache": path.name, "fetched_at": doc["fetched_at"],
                   "sha256": hashlib.sha256(json.dumps(doc["body"], sort_keys=True).encode()).hexdigest()},
        "hours": hours,
    }


def build():
    content = json.loads(CONTENT.read_text(encoding="utf-8"))
    loc = next(p for p in content["photos"] if p["id"] == VIEW_PHOTO)["location"]
    lat, lon = loc["lat"], loc["lon"]
    grid = terrain.read_dem(terrain.DEFAULT_CACHE / "source" / f"{terrain.cop30_tile_name(lat, lon)}.tif")
    dem = Dem(grid, lat, lon)
    level = float(dem.at(np.array([0.0]), np.array([0.0]))[0])
    eye = level + EYE_M
    log(f"view {lat}, {lon}; the tile's lake at {level:.2f} m; eye {eye:.2f} m")

    sun = []
    for m in range(0, 151):
        t = DAY_UTC + timedelta(hours=6) - CEST + timedelta(minutes=m)
        sun.append(sun_at(t, lat, lon))
    sun_lit = [sun_at(DAY_UTC + timedelta(hours=6) - CEST + timedelta(minutes=m), lat, lon) for m in range(0, 256)]

    b, e, dist, cover, hx, hy, skyline = panorama(dem, eye, level)
    rows, cols = dist.shape
    log(f"panorama {cols} x {rows}; skyline {skyline.min():.1f} to {skyline.max():.1f} degrees")
    n = normals(dem, np.nan_to_num(hx), np.nan_to_num(hy))

    # the light, at a quarter of the texels (the middle texel of each block that is ground)
    q = LIT_SCALE
    sx, sy = hx[q // 2::q, q // 2::q], hy[q // 2::q, q // 2::q]
    lit_q = lit_minutes(dem, sx, sy, sun_lit)
    # filled into the texels with no ground in the small grid from their neighbours, then filtered up
    lit_img = Image.fromarray(lit_q.astype(np.float32), mode="F").resize((cols, rows), Image.BILINEAR)
    lit = blur(np.asarray(lit_img).astype(np.float64), LIT_BLUR)

    # where the sun clears the skyline at the eye itself
    def sky_at(az):
        j = int(((az - BEARINGS[0]) % 360) * PX_PER_DEG)
        return float(skyline[min(cols - 1, max(0, j))])
    first = next((m for m, (alt, az, _) in enumerate(sun_lit) if alt > sky_at(az)), None)

    enc = np.where(np.isnan(dist), 255, np.clip(np.log(np.nan_to_num(dist, nan=DIST1) / DIST0) / math.log(DIST1 / DIST0) * 255, 0, 255))
    slope = np.degrees(np.arccos(np.clip(n[2], -1, 1)))
    steep = np.clip(slope / 60 * 255, 0, 255)
    # (each sky texel takes the values of the ground under it in its column, so filtering across the skyline never
    # mixes the ground with nothing: the edge is the coverage alone)
    enc = np.asarray(enc, dtype=np.float64)
    lit = np.asarray(lit, dtype=np.float64).copy()
    steep = np.where(np.isnan(dist), 0, steep)
    nx, ny = n[0].copy(), n[1].copy()
    altm = dem.at(np.nan_to_num(hx), np.nan_to_num(hy))
    ground = ~np.isnan(dist)
    for j in range(cols):
        rows_g = np.nonzero(ground[:, j])[0]
        if not len(rows_g):
            continue
        r0 = rows_g[0]
        for arr in (enc, lit, steep, nx, ny, altm):
            arr[:r0, j] = arr[r0, j]
    rgba = np.stack([enc, np.clip(lit, 0, 255), steep, cover * 255]).transpose(1, 2, 0)
    Image.fromarray(np.round(rgba).astype(np.uint8), "RGBA").save(OUT_DIR / "dawn-terrain.png", optimize=True)
    nrm = np.stack([np.nan_to_num(nx, nan=0.0) * 127.5 + 127.5, np.nan_to_num(ny, nan=0.0) * 127.5 + 127.5,
                    np.clip((np.nan_to_num(altm, nan=ALT0) - ALT0) / ALT_STEP, 0, 255)]).transpose(1, 2, 0)
    Image.fromarray(np.round(nrm).astype(np.uint8), "RGB").save(OUT_DIR / "dawn-normal.png", optimize=True)

    doc = {
        "$comment": "Written by pipeline/high_places_dawn.py from the cached Copernicus tile, the content set and one cached Open-Meteo fetch; do not edit by hand.",
        "room": "high-places",
        "view": {"photo": VIEW_PHOTO, "lat": lat, "lon": lon, "basis": loc.get("basis", loc.get("source")), "eye_m": EYE_M,
                 "lake_m": round(level, 2)},
        "panorama": {"bearings": list(BEARINGS), "elev": list(ELEV), "px_per_deg": PX_PER_DEG, "cols": cols, "rows": rows,
                     "dist": [DIST0, DIST1], "alt": [ALT0, ALT_STEP], "lit_from": "06:00", "lit_never": 255,
                     "skyline": [round(float(v), 2) for v in skyline[::PX_PER_DEG // 2]], "skyline_step_deg": (PX_PER_DEG // 2) / PX_PER_DEG},
        "sun": {"from": "06:00", "step_min": 1, "zone": "CEST", "alt": [round(s[0], 3) for s in sun], "az": [round(s[1], 3) for s in sun],
                "clears_skyline": None if first is None else f"{6 + first // 60:02d}:{first % 60:02d}",
                "engine": "NOAA solar position equations, refraction near the horizon"},
        "weather": weather(),
        "sources": [
            {"name": "Copernicus DEM GLO-30", "notice": "Copernicus DEM, (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA"},
        ],
    }
    (OUT_DIR / "dawn.json").write_text(json.dumps(doc, indent=1) + "\n", encoding="utf-8")
    log(f"sun clears the skyline at the eye at {doc['sun']['clears_skyline']}; wrote dawn.json, dawn-terrain.png, dawn-normal.png")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="pipeline.high_places_dawn", description=__doc__.split("\n\n")[0])
    ap.add_argument("command", choices=["build"])
    ap.parse_args(argv)
    build()
    return 0


if __name__ == "__main__":
    sys.exit(main())

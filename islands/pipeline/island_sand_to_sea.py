"""Sand to sea island: the composed ground of the slab, as data, in two layouts.

    pipeline/.venv/bin/python -m pipeline.island_sand_to_sea fetch [--refresh]
        network: the cape's 5 m DEM (IGN/CNIG MDT05, WCS) and its OpenStreetMap ways (Overpass), kept raw in
        terrain_cache/island-sand-to-sea/ with a manifest (URL, hash, licence, fetch time)
    pipeline/.venv/bin/python -m pipeline.island_sand_to_sea records
        offline: prints the sun and the wind the slab is lit and blown by
    pipeline/.venv/bin/python -m pipeline.island_sand_to_sea bake [--layout a|b|all] [--out DIR] [--preview DIR]
        offline: composes the ground on a 0.5 m grid and writes, per layout, a folder
        site/public/_islands/sand-to-sea/<layout>/ (or DIR/<layout>/):

        heights.bin, heights.json   the island engine's heightfield (pipeline/island_heights.py's layout): uint16
                                    little-endian at a 2 m cell, row 0 the far edge, column 0 the left edge, samples
                                    on the border; the 0.5 m ground low-passed, not decimated
        normal.png    RGB object-space normal of the 0.5 m ground, in slab axes (x, y up, z); the fine relief
        masks.png     RGB at 1 m: R loose sand (dunes, sheets, tongues, ramps, the cove's beach), G vegetation
                      density, B wetness (the wadi's threads, the wet beach, the sea)
        extra.png     RGB at 1 m: R road, G building footprints, B the cape's rock (the measured ground's weight)
        meta.json     sizes, axes, sun, wind, lighthouse, vantage, the cape's ways as polylines, the coast, sources

        The three PNGs keep the slab's own order (image row 0 is z = 0, column 0 is x = 0) in both layouts; only
        the engine's pair is turned to the engine's edges. meta.json gives the mapping (`engine`).
        --preview writes look-at images (a plan, an oblique view with crops, sections); the site reads none of them.

A composed slab, not a map (as Jack ruled, lake, tree, dunes and cape keep their places). Along x, the arc:
a dune field (composed, placed from the modelled wind of 3 April 2025, 4 pm), a wadi and eroded foothills
(composed), and the last 880 m of Cap de Formentor (measured: resampled, rotated, true to scale, never warped). One
north for the whole slab: +x is true bearing 45 degrees, the cape's own axis; +z is bearing 315; y is up from the sea.
As written the axes are left-handed; the engine's world is right-handed (meta.json, `engine.worldFromSlab`).

What is measured and what is drawn is stated in every meta.json under `standIns`.
"""

import argparse
import heapq
import json
import math
import re
import sys
import time
import urllib.parse
from datetime import datetime, timedelta, timezone
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

from . import paths
from .terrain import OSM as OSM_META
from .terrain import TerrainError, _atomic_write_bytes, _http, _json_bytes, _now, metres_per_degree, sha256_bytes, sha256_file

CACHE = paths.PIPELINE_DIR / "terrain_cache" / "island-sand-to-sea"
OUT = paths.REPO_ROOT / "site" / "public" / "_islands" / "sand-to-sea"
ROOM = paths.REPO_ROOT / "site" / "src" / "pages" / "photography" / "sand-to-sea"

BBOX = (39.946, 3.186, 39.972, 3.226)  # south, west, north, east
DEM = {
    "file": "formentor-mdt05.tif",
    "dataset": "Modelo Digital del Terreno MDT05 (IGN/CNIG, PNOA LiDAR), INSPIRE elevation WCS, coverage Elevacion4258_5",
    "url": "https://servicios.idee.es/wcs-inspire/mdt?service=WCS&version=2.0.1&request=GetCoverage"
           "&coverageId=Elevacion4258_5&subset=Lat({s},{n})&subset=Long({w},{e})&format=image/tiff",
    "licence": "Creative Commons Attribution 4.0 International",
    "licence_url": "https://creativecommons.org/licenses/by/4.0/",
    "notice": "MDT05 2015 CC-BY 4.0 scne.es",
    "surface": "bare earth, whole metres above mean sea level; the sea is coded zero",
}
OSM_FILE = "formentor-osm.json"
OVERPASS = (
    "[out:json][timeout:90];("
    'way["highway"]({b});way["building"]({b});way["man_made"]({b});way["natural"]({b});way["barrier"]({b});'
    'node["man_made"="lighthouse"]({b});node["natural"="peak"]({b});node["tourism"="viewpoint"]({b});'
    ");out body geom;"
)
LIGHTHOUSE_NODE = 274070169
VIEWPOINT_NODE = 10278005332
# Where Jack stood: the GPS in the EXIF of his tripod frame (IMG_1658), 6 April 2025.
VANTAGE = {"lat": 39.9592222, "lon": 3.2093472, "source": "EXIF GPS of Jack's tripod frame IMG_1658, 6 April 2025"}
# `minute` is the dune photograph's own (DSC_5106, 16:43 GMT): the island's sun and wind are that minute's (the
# director's ruling, October 8). `hour` is the record's hour before it, which the wind is read from and carried on.
DUNES = {"lat": 30.24, "lon": -5.60, "hour": "2025-04-03T16:00", "minute": "2025-04-03T16:43"}
FORMENTOR_FRAME_UTC = "2025-04-06T18:52"  # the lighthouse photograph

X_BEARING = 45.0          # true bearing of +x; +z is 90 degrees anticlockwise of it (315)
TRUE_BEHIND_VANTAGE = 200.0  # metres of measured ground kept south-west of the vantage: his hill, and the road's
                             # lower hairpin, which runs along the line 150 m behind him
SEA_MARGIN = 150.0
CELL = 1.0                # the height grid
FINE = 0.5                # the grid everything is composed on, and the normal map's
REPOSE_DEG = 33.0
SEED = 20250403

# The two compositions, in slab metres. `vantage` places the measured cape; everything else is drawn against it.
LAYOUTS = {
    "a": {
        "name": "the arc left to right", "L": 2000.0, "W": 960.0, "vantage": (1320.0, 686.0),
        "wash": [(655, 1040), (640, 930), (700, 850), (722, 760), (652, 680), (622, 590), (682, 510), (736, 440),
                 (702, 360), (690, 300), (715, 250)],
        "cove": [(610, -80), (620, 0), (640, 70), (662, 140), (686, 200), (712, 243), (750, 262), (795, 252),
                 (835, 226), (868, 194), (895, 165), (900, -80)],
        "cove_sea_from": 880.0,
        "back_bay": [(930, 1040), (930, 960), (950, 900), (985, 850), (1035, 815), (1100, 800), (1100, 1040)],
        "back_sea_from": 1060.0,
        "dune_scale": 1.0,
        # the engine's slab: far edge z = W (it faces bearing 315), left edge x = 0
        "engine": {"up_bearing_deg": 315.0, "far": "z = W", "left": "x = 0"},
        "view_az": 55.0,
    },
    "b": {
        "name": "the arc front to back", "L": 1700.0, "W": 1150.0, "vantage": (1020.0, 780.0),
        "wash": [(420, 1230), (400, 1100), (455, 1010), (470, 900), (405, 810), (380, 700), (440, 610), (490, 530),
                 (455, 440), (445, 380), (470, 345)],
        "cove": [(365, -80), (375, 0), (392, 90), (412, 180), (436, 262), (462, 322), (500, 352), (545, 352),
                 (588, 330), (622, 300), (650, 270), (660, -80)],
        "cove_sea_from": 640.0,
        "back_bay": [(630, 1230), (630, 1150), (650, 1040), (685, 965), (735, 915), (800, 892), (800, 1230)],
        "back_sea_from": 760.0,
        "dune_scale": 0.84,
        # the engine's slab: near edge the dune end; far edge x = L (bearing 45), left edge z = W
        "engine": {"up_bearing_deg": 45.0, "far": "x = L", "left": "z = W"},
        "view_az": 40.0,
    },
    # The Tinfou-sized cut (pipeline/island_sand_to_sea_tinfou.py): the real dune patch at its true size, his Atlas
    # valley in terraces down to a cove, and the cape from the 50 cm survey from 150 m behind his hill to the tip.
    "t": {
        "name": "the Tinfou-sized cut", "L": 1440.0, "W": 720.0, "vantage": (820.0, 526.0), "behind": 205.0,
        "compose": "tinfou",
        # his phone's fix on the dune frames, in slab metres (the patch is laid round it at its true size and bearing)
        "fix": (90.0, 250.0),
        "judge_downwind": 85.0,
        # the valley's line from the cove's head (front) to beyond the back edge
        "valley": [(389, 152), (377, 225), (403, 320), (387, 420), (367, 520), (385, 630), (397, 780)],
        "cove": [(140, -80), (148, 0), (162, 48), (190, 92), (232, 124), (285, 142), (335, 150), (389, 152), (434, 144),
                 (470, 126), (500, 102), (522, 76), (538, 48), (548, 18), (552, -80)],
        "back_bay": [(533, 800), (537, 720), (551, 684), (573, 656), (603, 632), (645, 614), (685, 800)],
        "dune_scale": 1.0,
        "engine": {"up_bearing_deg": 315.0, "far": "z = W", "left": "x = 0"},
        "view_az": 55.0,
    },
}


def _cut_of_t(key, name, shift, behind, **cut):
    """A cut of layout t (Jack's third review, October 9, asked to drop the centre third): the dunes, the valley and its
    green where t has them, the measured cape moved `shift` metres toward them (the slab shorter by as much), kept from
    `behind` metres behind his tripod. `cut` carries the join's own parts, read by compose_t (all x in t's slab metres,
    so they name the survey's ground as t's map shows it)."""
    t = LAYOUTS["t"]
    return dict(t, name=name, L=t["L"] - shift, vantage=(t["vantage"][0] - shift, t["vantage"][1]), behind=behind,
                cut={"key": key, "shift": shift, **cut})


# The three joins (served by ?cut=a|b|c; folders ta, tb, tc): (a) the short cape, the hill's west side a slope from
# the cut to the valley, the front lobe kept; (b) the green saddle, the same slope with the valley's green carried up it
# in terraces; (c) the outpost on a neck, the hill's front lobe gone to sea behind a new front coast of headlands and
# calas (a sea cliff of 2 to 26 m under the slope), the cove carried east along it.
# Second pass (s2s-cut-2): every join is a slope that hangs off the kept survey 25 m behind his tripod (his knoll's
# top kept, so the camera has ground behind him) at `slope` degrees and nowhere steeper at the 3 m scale (`capDeg`),
# down to the valley's east bank, carrying drawn ravines and the survey's relief, under garrigue and maquis. The slope
# needs about 1.5 m across for every metre it falls, so the shift is what the knoll's 200 m leaves room for.
LAYOUTS["ta"] = _cut_of_t("a", "the short cape", 65.0, 25.0, slope=34.0, maquis=0.4)
LAYOUTS["tb"] = _cut_of_t("b", "the green saddle", 65.0, 25.0, slope=34.0, maquis=0.8,
                          green={"z": (300.0, 640.0), "edge": 70.0, "step": 4.5, "cover": 0.95})
LAYOUTS["tc"] = _cut_of_t("c", "the outpost on a neck", 65.0, 25.0, slope=34.0,
                          coast=[(580, 126), (610, 250), (650, 320), (700, 350), (760, 365), (830, 375), (890, 395), (940, 405),
                                 (985, 395), (1030, 352), (1058, 318)], calas=(18.0, 165.0, 8.0, 61.0),
                          cliff=(26.0, 34.0), neck=24.0)

# The cape alone (Jack's fifth review, October 9: the Formentor cape alone, in the sea): the measured cape from a
# straight cut through the hill to the tip, nothing drawn on land, the sea CAPE_SEA metres round its other three sides
# (pipeline/island_sand_to_sea_alone.py composes it). Served by ?extent=c|cb (folders c, cb). Each slab is t's frame
# moved: `inT` is its origin in t's slab metres (so a point's slab x is t's x less inT[0]), the same bearings, the same
# engine edges, so the site's Layout id stays `t`. The cuts and the land's reach are read off the survey in t's frame
# (the survey's overview, docs/photography-run/islands/frames/2026-10-09-sand-to-sea-r5-survey-overview.jpg); the bake
# checks the margins it gets.
CAPE_SEA = 100.0


def _cape_alone(name, cut, land_z, land_x1):
    """A cape-alone layout: the cut at t's x = `cut`, the land reaching from t's z = land_z[0] to land_z[1] and out to
    t's x = land_x1 (the tip), the slab CAPE_SEA beyond each, rounded up to 10 m (the 2 m grid's step and the sea's
    5/3 m cells, which must be square, both go into it)."""
    t = LAYOUTS["t"]
    x0, z0 = cut, land_z[0] - CAPE_SEA
    L = 10.0 * math.ceil((land_x1 + CAPE_SEA - x0) / 10)
    W = 10.0 * math.ceil((land_z[1] + CAPE_SEA - z0) / 10)
    return {"name": name, "L": L, "W": W, "vantage": (t["vantage"][0] - x0, t["vantage"][1] - z0),
            "behind": t["vantage"][0] - cut, "compose": "cape", "inT": (x0, z0), "sea": CAPE_SEA,
            "landInT": {"z": list(land_z), "tipX": land_x1}, "engine": dict(t["engine"]), "view_az": t["view_az"]}


# (c) the outpost: from 30 m behind his knoll's top (t's x 796) to the tip; (cb) the outpost with the big hill: from
# where t's measured ground began (x 615), the older size of the mountain.
LAYOUTS["c"] = _cape_alone("the outpost", 765.0, (24.0, 640.0), 1334.0)
LAYOUTS["cb"] = _cape_alone("the outpost with the big hill", 615.0, (6.0, 640.0), 1334.0)
DEFAULT_LAYOUTS = ("t", "a", "b")
PLATEAU = (42.0, 56.0)    # the dune base above the sea: at the front edge, at the back
WASH_HALF = 14.0          # half the wash bed's width, about
BEACH = (34.0, 0.065)     # the cove's beach: metres from the water to the berm, and its slope
BANK_TAN = math.tan(math.radians(24.0))
REAL_FROM = 0.72          # where, on the way from the wadi (0) to the cape (1), the measured ground starts to show through
FLANK_POWER = 1.5         # the hillside's section between the wash and the cape: 1 - (1 - t)^p


class IslandError(Exception):
    pass


# --- fetch ---------------------------------------------------------------------------------


def dem_url():
    s, w, n, e = BBOX
    return DEM["url"].format(s=s, w=w, n=n, e=e)


def overpass_query():
    s, w, n, e = BBOX
    return OVERPASS.format(b=f"{s},{w},{n},{e}")


def load_manifest():
    p = CACHE / "manifest.json"
    if not p.is_file():
        raise IslandError(f"no cache at {CACHE}; run: python -m pipeline.island_sand_to_sea fetch")
    manifest = json.loads(p.read_text(encoding="utf-8"))
    for key in ("dem", "osm"):
        f = CACHE / manifest[key]["file"]
        if not f.is_file() or sha256_file(f) != manifest[key]["sha256"]:
            raise IslandError(f"{f} is missing or does not match its manifest hash; run fetch --refresh")
    return manifest


def fetch(refresh=False, log=print):
    if not refresh:
        try:
            manifest = load_manifest()
            log(f"fetch: cached and intact in {CACHE}; nothing downloaded (--refresh to fetch again)")
            return manifest
        except IslandError:
            pass
    url = dem_url()
    log(f"fetch: {url}")
    body, _ = _http(url)
    if body[:2] not in (b"II", b"MM"):
        raise IslandError(f"the WCS did not return a GeoTIFF: {body[:200]!r}")
    _atomic_write_bytes(CACHE / DEM["file"], body)
    z, *_ = read_dem(CACHE / DEM["file"])
    manifest = {
        "island": "sand-to-sea",
        "bbox_swne": list(BBOX),
        "dem": {
            "file": DEM["file"], "sha256": sha256_bytes(body), "bytes": len(body), "url": url, "fetched_at": _now(),
            "grid": {"width": int(z.shape[1]), "height": int(z.shape[0])},
            "min_m": int(z.min()), "max_m": int(z.max()),
            **{k: DEM[k] for k in ("dataset", "licence", "licence_url", "notice", "surface")},
        },
    }
    q = overpass_query()
    log(f"fetch: Overpass {OSM_META['endpoint']}")
    obody, _ = _http(OSM_META["endpoint"], data=urllib.parse.urlencode({"data": q}).encode())
    try:
        raw = json.loads(obody)
    except json.JSONDecodeError:
        raise IslandError(f"Overpass returned non-JSON: {obody[:200]!r}") from None
    if not any(e.get("id") == LIGHTHOUSE_NODE for e in raw.get("elements", [])):
        raise IslandError("the Overpass answer has no Far de Formentor node; refusing to cache it")
    _atomic_write_bytes(CACHE / OSM_FILE, obody)
    manifest["osm"] = {
        "file": OSM_FILE, "sha256": sha256_bytes(obody), "bytes": len(obody), "endpoint": OSM_META["endpoint"],
        "query": q, "timestamp_osm_base": raw.get("osm3s", {}).get("timestamp_osm_base"), "fetched_at": _now(),
        "elements": len(raw["elements"]),
        "licence": OSM_META["licence"], "licence_url": OSM_META["licence_url"], "notice": OSM_META["notice"],
    }
    _atomic_write_bytes(CACHE / "manifest.json", _json_bytes(manifest))
    log(f"fetch: cached in {CACHE} (DEM {len(body)} bytes, OSM {len(raw['elements'])} elements)")
    return load_manifest()


# --- the sun and the wind -------------------------------------------------------------------


def solar_position(when, lat, lon, refraction=True):
    """NOAA's solar calculator (Meeus's short series): (azimuth clockwise from north, elevation), degrees."""
    jd = when.timestamp() / 86400.0 + 2440587.5
    t = (jd - 2451545.0) / 36525.0
    l0 = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360.0
    m = math.radians(357.52911 + t * (35999.05029 - 0.0001537 * t))
    e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t)
    c = (math.sin(m) * (1.914602 - t * (0.004817 + 0.000014 * t)) + math.sin(2 * m) * (0.019993 - 0.000101 * t)
         + math.sin(3 * m) * 0.000289)
    omega = math.radians(125.04 - 1934.136 * t)
    lam = math.radians(l0 + c - 0.00569 - 0.00478 * math.sin(omega))
    eps = math.radians(23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60
                       + 0.00256 * math.cos(omega))
    decl = math.asin(math.sin(eps) * math.sin(lam))
    y = math.tan(eps / 2) ** 2
    l0r = math.radians(l0)
    eot = 4 * math.degrees(y * math.sin(2 * l0r) - 2 * e * math.sin(m) + 4 * e * y * math.sin(m) * math.cos(2 * l0r)
                           - 0.5 * y * y * math.sin(4 * l0r) - 1.25 * e * e * math.sin(2 * m))
    u = when.astimezone(timezone.utc)
    minutes = u.hour * 60 + u.minute + u.second / 60
    ha = math.radians(((minutes + eot + 4 * lon) % 1440) / 4 - 180)
    la = math.radians(lat)
    cosz = max(-1.0, min(1.0, math.sin(la) * math.sin(decl) + math.cos(la) * math.cos(decl) * math.cos(ha)))
    el = 90 - math.degrees(math.acos(cosz))
    az = (math.degrees(math.atan2(math.sin(ha), math.cos(ha) * math.sin(la) - math.tan(decl) * math.cos(la))) + 180) % 360
    if refraction:
        te = math.tan(math.radians(el))
        if el > 85:
            r = 0.0
        elif el > 5:
            r = 58.1 / te - 0.07 / te ** 3 + 0.000086 / te ** 5
        elif el > -0.575:
            r = 1735 + el * (-518.2 + el * (103.4 + el * (-12.79 + el * 0.711)))
        else:
            r = -20.772 / te
        el += r / 3600
    return az, el


def sunset_utc(day, lat, lon):
    """The evening instant the sun's centre stands 0.833 degrees under the horizon (the usual sunset)."""
    lo = datetime(day.year, day.month, day.day, 12, tzinfo=timezone.utc) - timedelta(minutes=4 * lon)
    hi = lo + timedelta(hours=11)
    for _ in range(40):
        mid = lo + (hi - lo) / 2
        if solar_position(mid, lat, lon, refraction=False)[1] > -0.833:
            lo = mid
        else:
            hi = mid
    return lo


def _utc(text):
    return datetime.strptime(text, "%Y-%m-%dT%H:%M").replace(tzinfo=timezone.utc)


def slab_vector(bearing_deg, elevation_deg=0.0):
    """A unit vector in slab axes (x, y up, z) pointing along a true bearing, raised by an elevation."""
    b, e = math.radians(bearing_deg - X_BEARING), math.radians(elevation_deg)
    return [math.cos(b) * math.cos(e), math.sin(e), -math.sin(b) * math.cos(e)]


def records():
    """The sun and wind of the slab's two hours, from the room's records and the solar position above."""
    doc = json.loads((ROOM / "_sand-wind.json").read_text(encoding="utf-8"))
    try:
        i = doc["hourly"]["time"].index(DUNES["hour"])
    except ValueError:
        raise IslandError(f"{ROOM / '_sand-wind.json'} has no hour {DUNES['hour']}") from None
    # The record is hourly: the frame's minute lies between two of its hours and takes its share of each (the
    # direction the short way round).
    hr = doc["hourly"]
    k = (_utc(DUNES["minute"]) - _utc(DUNES["hour"])).total_seconds() / 3600.0
    frm0, frm1 = float(hr["wind_direction_10m"][i]), float(hr["wind_direction_10m"][i + 1])
    frm = round((frm0 + k * ((frm1 - frm0 + 180) % 360 - 180)) % 360, 1)

    def between(key):
        return round(float(hr[key][i]) * (1 - k) + float(hr[key][i + 1]) * k, 1)

    wind = {
        "utc": DUNES["minute"] + "Z", "fromDeg": frm, "towardDeg": (frm + 180) % 360,
        "mph": between("wind_speed_10m"), "gustMph": between("wind_gusts_10m"),
        "toward": [round(v, 5) for v in slab_vector((frm + 180) % 360)],
        "between": {"hours": [DUNES["hour"] + "Z", hr["time"][i + 1] + "Z"], "share": round(k, 3),
                    "fromDeg": [frm0, frm1], "mph": [float(hr["wind_speed_10m"][i]), float(hr["wind_speed_10m"][i + 1])]},
        # (the dunes were thrown along the hour's wind; the throw is kept, and turned to the minute's: dune_field)
        "hourToward": [round(v, 5) for v in slab_vector((frm0 + 180) % 360)],
        "at": {"lat": DUNES["lat"], "lon": DUNES["lon"]}, "gridCell": doc.get("gridCell"),
        "modelled": True, "source": doc["source"], "url": doc["url"], "licence": doc["licence"], "fetched": doc["fetched"],
    }
    text = (ROOM / "_records.ts").read_text(encoding="utf-8")
    m = re.search(r"export const FORMENTOR_HOUR = \{(.*?)\n\};", text, re.S)
    if not m:
        raise IslandError(f"{ROOM / '_records.ts'} has no FORMENTOR_HOUR")
    body = m.group(1)

    def s(key):
        return re.search(rf"\b{key}:\s*'([^']*)'", body).group(1)

    def n(key):
        return float(re.search(rf"\b{key}:\s*(-?[\d.]+)", body).group(1))

    ffrm = n("windFromDeg")
    formentor = {
        "utc": s("utc"), "fromDeg": ffrm, "towardDeg": (ffrm + 180) % 360, "mph": n("windMph"), "gustMph": n("gustMph"),
        "toward": [round(v, 5) for v in slab_vector((ffrm + 180) % 360)],
        "temperatureF": n("temperatureF"), "humidity": n("humidity"),
        "modelled": True, "source": s("source"), "url": s("url"), "licence": s("licence"), "fetched": s("fetched"),
    }
    when = _utc(DUNES["minute"])
    az, el = solar_position(when, DUNES["lat"], DUNES["lon"])
    sun = {"utc": DUNES["minute"] + "Z", "lat": DUNES["lat"], "lon": DUNES["lon"], "azimuth": round(az, 2),
           "elevation": round(el, 2), "toSun": [round(v, 5) for v in slab_vector(az, el)],
           "method": "NOAA solar calculator (Meeus), with refraction"}
    fw = _utc(FORMENTOR_FRAME_UTC)
    faz, fel = solar_position(fw, VANTAGE["lat"], VANTAGE["lon"])
    ss = sunset_utc(fw, VANTAGE["lat"], VANTAGE["lon"])
    saz, _ = solar_position(ss, VANTAGE["lat"], VANTAGE["lon"])
    dusk = {"utc": FORMENTOR_FRAME_UTC + "Z", "lat": VANTAGE["lat"], "lon": VANTAGE["lon"], "azimuth": round(faz, 2),
            "elevation": round(fel, 2), "toSun": [round(v, 5) for v in slab_vector(faz, fel)],
            "sunsetUtc": ss.strftime("%Y-%m-%dT%H:%M:%SZ"), "sunsetAzimuth": round(saz, 2),
            "minutesAfterSunset": round((fw - ss).total_seconds() / 60, 1),
            "note": "the lighthouse photograph's minute; the sun is under the horizon",
            "method": "NOAA solar calculator (Meeus); sunset is the centre 0.833 degrees under the horizon"}
    return {"sun": {"dunes": sun, "formentorDusk": dusk}, "wind": {"dunes": wind, "formentor": formentor}}


def print_records(rec, log=print):
    s, d, w, f = rec["sun"]["dunes"], rec["sun"]["formentorDusk"], rec["wind"]["dunes"], rec["wind"]["formentor"]
    log(f"sun, dunes {s['utc']} at {s['lat']} N {abs(s['lon'])} W: azimuth {s['azimuth']}, elevation {s['elevation']}; "
        f"to the sun in slab (x, y, z) {s['toSun']}")
    log(f"sun, Formentor {d['utc']}: azimuth {d['azimuth']}, elevation {d['elevation']}; sunset {d['sunsetUtc']} "
        f"(azimuth {d['sunsetAzimuth']}), the frame {d['minutesAfterSunset']} min after")
    log(f"wind, dunes {w['utc']}: from {w['fromDeg']:.0f} (toward {w['towardDeg']:.0f}), {w['mph']} mph, gusts "
        f"{w['gustMph']} mph, modelled; toward in slab (x, y, z) {w['toward']}")
    log(f"wind, Formentor {f['utc']}: from {f['fromDeg']:.0f}, {f['mph']} mph, gusts {f['gustMph']} mph, modelled; "
        f"toward in slab {f['toward']}")


# --- the measured ground --------------------------------------------------------------------


def read_dem(path):
    """The cape's GeoTIFF: (whole metres [row, col], lon and lat of pixel (0, 0)'s centre, dlon, dlat)."""
    with Image.open(path) as im:
        tags = im.tag_v2
        if 33550 not in tags or 33922 not in tags:
            raise IslandError(f"{path}: no GeoTIFF pixel scale and tiepoint")
        scale, tie = tags[33550], tags[33922]
        keys = tags.get(34735, ())
        geokeys = {keys[i]: keys[i + 3] for i in range(4, len(keys), 4)}
        z = np.asarray(im).astype(np.int32)
    dlon, dlat = float(scale[0]), float(scale[1])
    point = geokeys.get(1025) == 2
    lon0 = tie[3] - tie[0] * dlon + (0 if point else dlon / 2)
    lat0 = tie[4] + tie[1] * dlat - (0 if point else dlat / 2)
    return z, lon0, lat0, dlon, dlat


def dequantise(z, px_m, passes=((10.0, 40), (5.0, 60))):
    """Whole metres to a smooth surface: blur, then pull every cell back inside half a metre of its integer.

    Gentle slopes lose their one-metre terraces; a cliff moves many metres a cell, so the clamp holds it sharp.
    The sea stays the sea, and is left out of the blur so it cannot drag the shore down."""
    land = z > 0
    w = land.astype(np.float32)
    lo, hi = z.astype(np.float32) - 0.5, z.astype(np.float32) + 0.5
    f = z.astype(np.float32)
    for sigma_m, rounds in passes:
        sx, sy = sigma_m / px_m[0], sigma_m / px_m[1]
        wb = np.maximum(cv2.GaussianBlur(w, (0, 0), sigmaX=sx, sigmaY=sy), 1e-6)
        for _ in range(rounds):
            g = cv2.GaussianBlur(f * w, (0, 0), sigmaX=sx, sigmaY=sy) / wb
            f = np.where(land, np.clip(g, lo, hi), 0).astype(np.float32)
    return f


def extend_land(f, land, rings=12):
    """Carry the shore's heights a few cells out to sea, so interpolation near a cliff is not pulled to zero."""
    v = np.where(land, f, 0).astype(np.float32)
    w = land.astype(np.float32)
    for _ in range(rings):
        bv, bw = cv2.blur(v, (3, 3)), cv2.blur(w, (3, 3))
        new = (w == 0) & (bw > 0)
        v[new] = bv[new] / bw[new]
        w[new] = 1
    return v


def bspline_coefficients(a):
    """Cubic B-spline coefficients that interpolate `a` (Unser's recursive filter, mirrored ends)."""
    pole = math.sqrt(3.0) - 2.0

    def along0(c):
        c = c * 6.0
        n = c.shape[0]
        zk = pole ** np.arange(min(n, 40))
        c[0] = np.tensordot(zk, c[: len(zk)], axes=(0, 0))
        for i in range(1, n):
            c[i] += pole * c[i - 1]
        c[n - 1] = (pole / (pole * pole - 1.0)) * (c[n - 1] + pole * c[n - 2])
        for i in range(n - 2, -1, -1):
            c[i] = pole * (c[i + 1] - c[i])
        return c

    c = along0(a.astype(np.float64).copy())
    return np.ascontiguousarray(along0(c.T.copy()).T).astype(np.float32)


def bspline_eval(c, col, row):
    """The spline through the samples, at fractional (col, row); C2, so its normals carry no grid."""
    h, w = c.shape
    out = np.zeros(col.shape, np.float32)
    step = 400
    for r0 in range(0, col.shape[0], step):
        cc, rr = col[r0:r0 + step], row[r0:r0 + step]
        x0, y0 = np.floor(cc).astype(np.int32), np.floor(rr).astype(np.int32)
        fx, fy = (cc - x0).astype(np.float32), (rr - y0).astype(np.float32)
        wx = [(1 - fx) ** 3 / 6, (3 * fx ** 3 - 6 * fx ** 2 + 4) / 6, (-3 * fx ** 3 + 3 * fx ** 2 + 3 * fx + 1) / 6, fx ** 3 / 6]
        wy = [(1 - fy) ** 3 / 6, (3 * fy ** 3 - 6 * fy ** 2 + 4) / 6, (-3 * fy ** 3 + 3 * fy ** 2 + 3 * fy + 1) / 6, fy ** 3 / 6]
        acc = np.zeros(cc.shape, np.float32)
        for j in range(4):
            yy = np.clip(y0 - 1 + j, 0, h - 1)
            for i in range(4):
                acc += wy[j] * wx[i] * c[yy, np.clip(x0 - 1 + i, 0, w - 1)]
        out[r0:r0 + step] = acc
    return out


class Frame:
    """The slab on the ground: metres along x (bearing 45) and z (bearing 315), the vantage at a stated place."""

    def __init__(self, lay):
        self.L, self.W = lay["L"], lay["W"]
        self.xv, self.zv = lay["vantage"]
        self.mlon, self.mlat = metres_per_degree(VANTAGE["lat"])
        b = math.radians(X_BEARING)
        self.xe, self.xn = math.sin(b), math.cos(b)     # x's east and north parts
        self.ze, self.zn = -math.cos(b), math.sin(b)    # z's

    def to_slab(self, lat, lon):
        e, n = (lon - VANTAGE["lon"]) * self.mlon, (lat - VANTAGE["lat"]) * self.mlat
        return self.xv + e * self.xe + n * self.xn, self.zv + e * self.ze + n * self.zn

    def to_lonlat(self, x, z):
        xr, zr = x - self.xv, z - self.zv
        e, n = xr * self.xe + zr * self.ze, xr * self.xn + zr * self.zn
        return VANTAGE["lon"] + e / self.mlon, VANTAGE["lat"] + n / self.mlat


class Cape:
    """The DEM, dequantised once, sampled on any slab grid."""

    def __init__(self, path, log=print):
        z, self.lon0, self.lat0, self.dlon, self.dlat = read_dem(path)
        mlon, mlat = metres_per_degree(VANTAGE["lat"])
        self.px_m = (self.dlon * mlon, self.dlat * mlat)
        self.land = z > 0
        smooth = dequantise(z, self.px_m)
        self.worst = float(np.abs(smooth - z)[self.land].max())
        log(f"cape: DEM {z.shape[1]} x {z.shape[0]}, cells {self.px_m[0]:.2f} x {self.px_m[1]:.2f} m, 0 to {z.max()} m; "
            f"dequantised, every cell within {self.worst:.2f} m of its whole metre")
        ext = extend_land(smooth, self.land)
        self.coef = bspline_coefficients(ext)     # passes through every cell
        self.coef_soft = ext                      # the same cells as a B-spline's own weights: a little smoother
        n, labels, stats, _ = cv2.connectedComponentsWithStats(self.land.astype(np.uint8), connectivity=8)
        small = np.isin(labels, [k for k in range(1, n) if stats[k, cv2.CC_STAT_AREA] <= 8])
        self.main = (self.land & ~small).astype(np.float32)
        self.rocks = small.astype(np.float32)
        self.n_rocks = int(sum(1 for k in range(1, n) if stats[k, cv2.CC_STAT_AREA] <= 8))

    def sample(self, frame, xs, zs):
        """(height, land) on the grid xs x zs of slab metres. The shore is the DEM's, its 5 m steps rounded."""
        X, Z = np.meshgrid(xs.astype(np.float64), zs.astype(np.float64))
        lon, lat = frame.to_lonlat(X, Z)
        col = ((lon - self.lon0) / self.dlon).astype(np.float32)
        row = ((self.lat0 - lat) / self.dlat).astype(np.float32)
        step = float(xs[1] - xs[0])
        # Whole-metre rounding leaves a faint lattice at the DEM's own pitch on steep ground. The smoothing spline
        # has none; the exact one is kept wherever the two part by more than noise (cliffs, edges, the knoll).
        exact, soft = bspline_eval(self.coef, col, row), bspline_eval(self.coef_soft, col, row)
        apart = cv2.GaussianBlur(np.abs(exact - soft), (0, 0), 3.0 / step)
        h = soft + (exact - soft) * smoothstep(0.35, 1.4, apart)
        ind = cv2.remap(self.main, col, row, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        land = cv2.GaussianBlur(ind, (0, 0), 2.6 / step) > 0.5
        rocks = cv2.remap(self.rocks, col, row, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
        land |= cv2.GaussianBlur(rocks, (0, 0), 1.3 / step) > 0.3
        return h, land


# --- small tools ----------------------------------------------------------------------------


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def smin(a, b, k):
    """A soft minimum: the lower of two surfaces, their meeting rounded over about k metres."""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def catmull(points, per=24):
    """A smooth line through control points."""
    p = np.array([points[0]] + list(points) + [points[-1]], np.float64)
    out = []
    for i in range(1, len(p) - 2):
        t = np.linspace(0, 1, per, endpoint=False)[:, None]
        a, b, c, d = p[i - 1], p[i], p[i + 1], p[i + 2]
        out.append(0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (-a + 3 * b - 3 * c + d) * t ** 3))
    out.append(p[-2][None])
    return np.concatenate(out)


def signed_distance(mask, cell, soften=1.5):
    """Metres to the edge of `mask`: positive outside, negative inside, the raster's steps blurred out."""
    m = mask.astype(np.uint8)
    d = cv2.distanceTransform(1 - m, cv2.DIST_L2, 5) - cv2.distanceTransform(m, cv2.DIST_L2, 5)
    d = np.where(d > 0, d - 0.5, d + 0.5) * cell
    return cv2.GaussianBlur(d.astype(np.float32), (0, 0), soften / cell)


def resample(a, src_cell, xs, zs, interp=cv2.INTER_LINEAR):
    """A field on a vertex grid of `src_cell` metres, read at slab metres xs x zs."""
    mx = np.repeat((xs / src_cell).astype(np.float32)[None, :], len(zs), 0)
    mz = np.repeat((zs / src_cell).astype(np.float32)[:, None], len(xs), 1)
    return cv2.remap(a.astype(np.float32), mx, mz, interp, borderMode=cv2.BORDER_REPLICATE)


def value_noise(rng, u, v, su, sv):
    """Smooth noise in 0..1 on stretched coordinates (su metres a cell along u, sv along v)."""
    mu, mv = (u / su).astype(np.float32), (v / sv).astype(np.float32)
    mu, mv = mu - mu.min() + 2, mv - mv.min() + 2
    g = rng.random((int(mv.max()) + 4, int(mu.max()) + 4)).astype(np.float32)
    return np.clip(cv2.remap(g, mu, mv, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT), 0, 1)


def polygon_mask(points, xs, zs):
    cell = float(xs[1] - xs[0])
    m = np.zeros((len(zs), len(xs)), np.uint8)
    pts = np.round(np.array(points, np.float64) / cell * 16).astype(np.int32)
    cv2.fillPoly(m, [pts], 1, lineType=cv2.LINE_8, shift=4)
    return m.astype(bool)


# --- the hillside's gullies ------------------------------------------------------------------


def drainage(h, fixed):
    """Where every cell drains: a priority flood up from the `fixed` cells (the sea, the wash bed).

    Returns (order, receiver, step): cells from the lowest outlet upward, the cell each one drains to (-1 at an
    outlet), and the distance to it in cells. Hollows are crossed, so every cell reaches an outlet."""
    nz, nx = h.shape
    n = nz * nx
    hl = h.ravel().tolist()
    seen = bytearray(n)
    rcv, dist, order = [-1] * n, [1.0] * n, []
    heap = []
    for i in np.flatnonzero(fixed.ravel()).tolist():
        seen[i] = 1
        heap.append((hl[i], i))
    heapq.heapify(heap)
    push, pop = heapq.heappush, heapq.heappop
    nbrs = ((-1, 0, 1.0), (1, 0, 1.0), (0, -1, 1.0), (0, 1, 1.0), (-1, -1, 1.4142), (-1, 1, 1.4142), (1, -1, 1.4142), (1, 1, 1.4142))
    while heap:
        e, i = pop(heap)
        order.append(i)
        j0, i0 = divmod(i, nx)
        for dj, di, dd in nbrs:
            jj, ii = j0 + dj, i0 + di
            if 0 <= jj < nz and 0 <= ii < nx:
                q = jj * nx + ii
                if not seen[q]:
                    seen[q] = 1
                    rcv[q] = i
                    dist[q] = dd
                    hq = hl[q]
                    push(heap, (hq if hq > e else e, q))
    return order, rcv, dist


def gully(h0, fixed, cap, cell, rounds=5, head_m2=400.0, ks=9.8, theta=0.45, wall_deg=36.0):
    """Cut a drainage into the drawn hills, so they read as eroded ground and not as a smooth apron.

    Each round: route the water (above), then lower every channel cell (more than `head_m2` draining through it)
    to the graded profile slope = ks * area^-theta above the cell it drains to, steep at a gully's head and easing
    downstream, but never more than `cap` metres under the drawn surface; then let the ravine sides fail back to
    `wall_deg`, which leaves V-shaped ravines with sharp spurs between neighbours. Where `cap` is 0 nothing moves.
    Returns (the cut surface, the area draining through each cell)."""
    nz, nx = h0.shape
    h = h0.astype(np.float64).copy()
    floor_c = (h0 - cap).ravel().tolist()                # a channel's lowest
    floor_w = h0 - 1.7 * cap                             # a ravine side's lowest
    live = (cap > 0.05).ravel().tolist()
    tan_w = math.tan(math.radians(wall_deg))
    soft = (cap > 0.05) | fixed
    for _ in range(rounds):
        order, rcv, dist = drainage(h, fixed)
        area = [cell * cell] * (nz * nx)
        for i in reversed(order):
            r = rcv[i]
            if r >= 0:
                area[r] += area[i]
        rise = (ks * np.power(np.array(area), -theta) * np.array(dist) * cell).tolist()
        hl = h.ravel().tolist()
        for i in order:
            r = rcv[i]
            if r >= 0 and live[i] and area[i] > head_m2:
                target = hl[r] + rise[i]
                if target < floor_c[i]:
                    target = floor_c[i]
                if target < hl[i]:
                    hl[i] = target
        h = np.array(hl).reshape(nz, nx)
        walls = -repose_envelope((-h).astype(np.float32), soft, tan_w, cell).astype(np.float64)
        h = np.where(soft & ~fixed, np.maximum(np.minimum(h, walls), floor_w), h)
    return h, np.array(area).reshape(nz, nx)


# --- the dunes ------------------------------------------------------------------------------


def repose_envelope(y, active, tan_r, cell, rounds=3, log=print):
    """The avalanche's rest state: the lowest surface over `y` whose slope nowhere passes the angle of repose.

    A fast-sweeping (Godunov upwind) solve of |grad| = tan_r below every brink, so a slip face is a true plane at
    the angle of repose and meets the windward side in a crease one cell wide. Sand only comes to rest inside
    `active`. Not volume-conserving: the brink stays where it was drawn and the face is laid down from it."""
    neg = np.float32(-1e6)
    jj, ii = np.nonzero(active)
    j0, j1, i0, i1 = jj.min(), jj.max() + 1, ii.min(), ii.max() + 1
    act = active[j0:j1, i0:i1]
    u = np.where(act, y[j0:j1, i0:i1], neg).astype(np.float32)
    sd = np.float32(tan_r * cell)
    two = np.float32(2 * sd * sd)

    def godunov(a, b):
        hi, lo = np.maximum(a, b), np.minimum(a, b)
        d = hi - lo
        return np.where(d >= sd, hi - sd, 0.5 * (hi + lo - np.sqrt(np.maximum(two - d * d, 0))))

    def sweep(w, wact, order):
        n = w.shape[1]
        for i in order:
            col = w[:, i]
            a = w[:, i - 1] if i > 0 else None
            if i < n - 1:
                a = w[:, i + 1] if a is None else np.maximum(a, w[:, i + 1])
            for _ in range(2):
                b = np.empty_like(col)
                b[1:-1] = np.maximum(col[:-2], col[2:])
                b[0], b[-1] = col[1], col[-2]
                np.maximum(col, np.where(wact[:, i], godunov(a, b), neg), out=col)

    for r in range(rounds):
        before = u.copy()
        sweep(u, act, range(u.shape[1]))
        sweep(u, act, range(u.shape[1] - 1, -1, -1))
        ut, at = u.T, act.T
        sweep(ut, at, range(ut.shape[1]))
        sweep(ut, at, range(ut.shape[1] - 1, -1, -1))
        change = float(np.abs(u - before)[act].max())
        if change < 2e-3:
            break
    out = y.copy()
    out[j0:j1, i0:i1] = np.where(act, u, y[j0:j1, i0:i1])
    return out


def windward_table(n=512):
    """A dune's windward section, toe (0) to brink (1): a hollow toe, a straight back, a rounding crest.

    Returns (t, height 0..1, steepest slope as a multiple of height / length)."""
    t = np.linspace(0, 1, n)
    slope = smoothstep(0.0, 0.3, t) * (1 - 0.62 * smoothstep(0.66, 1.0, t))
    s = np.concatenate([[0], np.cumsum((slope[1:] + slope[:-1]) / 2)]) / (n - 1)
    return t, s / s[-1], float(slope.max() / s[-1])


def _blur1(a, sigma):
    return cv2.GaussianBlur(a[None, :].astype(np.float32), (0, 0), sigmaX=sigma, sigmaY=0.01)[0]


# The dunes' forms, after his photographs (DSC_5104, DSC_5106): low and rounded. A dune stands at about half the
# height it was thrown with (a twentieth of its width, not a tenth), its lee is a soft shoulder that never reaches the
# angle of repose, and neighbours run into one another without a crease.
# A dune's height from the height it was thrown with, H: LOW[0] * H / (1 + H / LOW[1]). The small ones keep most of
# theirs and the tallest lose most: thrown 6, 16, 30 and 50 m high they stand 4, 8, 11 and 14 m, which is the scale
# of his frames (a far dune some 150 m across standing a few degrees over the hollow before it).
LOW = (0.9, 22.0)
BACK = 0.78               # its windward back's length as a share of the length it was thrown with
BASE = 0.75               # the biggest dunes are the ground the others ride on: their share of the height under them
BASE_LEE = 0.5            # and their lees are that much gentler than the others'
LEE_DEG = (8.5, 14.0)     # the lee's mean slope, dune by dune; a cosine shoulder is steepest at pi / 2 times that (13 to 22
                          # degrees): under the 25 degrees of his frame's sun, so a lee is dim and warm, and only its hollows are shaded
JOIN_P = 4.0              # how softly neighbours join (a p-norm: the higher, the nearer a plain maximum)
ROUND_M = 2.5             # the wind's last rounding of everything, metres (a Gaussian's sigma)
ROLLS = (0.9, 1.4)        # the rolls on a dune's back: the range in metres of the short ones and of the long ones


def dune_field(lay, xs, zs, din, wind, rng, thrown_wind=None):
    """A field of low, rounded barchanoid dunes.

    Where each dune stands is thrown as it was on night one (three sizes: a few big, some middling, many small, the
    big ones only deep inside the field, with a spacing rule loose enough that neighbours merge into wandering
    ridges), along `thrown_wind`, so the same draws are made and the slab downwind of the dunes is what it was. Its
    form is then laid along `wind`: a crescent in plan, tallest at the middle and dying away at the arms; a hollow
    toe, a straight back and a rounding crest to windward (the table above, steepest about seven degrees); a cosine
    shoulder in the lee, steepest 13 to 22 degrees, so no face stands at repose and none is a plane. Neighbours are
    joined softly; the few biggest are long low swells that the rest ride on (a compound field: relief at every
    size, as a real erg has); and the whole is rounded once more. Returns (the sand's height over the dune base in metres, the
    dunes thrown, with the heights they stand at)."""
    turn = 0.0
    if thrown_wind is not None:
        turn = math.atan2(wind[1], wind[0]) - math.atan2(thrown_wind[1], thrown_wind[0])
        wind = thrown_wind
    wx, wz = wind
    tt, ss, steep = windward_table()
    tan_max, tan_r = math.tan(math.radians(13.0)), math.tan(math.radians(REPOSE_DEG))
    step = float(xs[1] - xs[0])
    out = np.zeros((len(zs), len(xs)), np.float32)
    k = lay["dune_scale"]
    classes = [  # count, width across the wind, height / width, least depth inside the field, crescent depth / width, chance of a linked neighbour
        # a dune is about ten times as wide as it is high, which keeps its flanks as gentle as its back
        (3, (400 * k, 470 * k), (0.098, 0.11), 185 * k, (0.1, 0.16), 0.25),
        (8, (190 * k, 300 * k), (0.09, 0.112), 98 * k, (0.13, 0.22), 0.45),
        (24, (60, 140), (0.085, 0.115), 34, (0.18, 0.3), 0.22),
    ]
    ang0 = math.atan2(wz, wx)
    thrown = []

    def inside(x, z):
        j = int(np.clip(z / step, 0, len(zs) - 1))
        i = int(np.clip(x / step, 0, len(xs) - 1))
        return float(din[j, i])

    for cls, (count, wr, ratio, need, dr, link) in enumerate(classes):
        placed, tries = 0, 0
        while placed < count and tries < 900:
            tries += 1
            w = rng.uniform(*wr)
            H = w * rng.uniform(*ratio)
            x0, z0 = rng.uniform(-50, xs[-1]), rng.uniform(-30, zs[-1] + 30)
            if inside(x0, z0) < need or inside(x0 + 0.5 * H / tan_r, z0) < need * 0.6:
                continue
            length = H * steep / tan_max + H / tan_r
            a0, b0 = x0 * wx + z0 * wz, -x0 * wz + z0 * wx
            ok = True
            for d in thrown:
                da = (a0 - d["a"]) / (0.5 * (length + d["len"]) * 0.82)
                db = (b0 - d["b"]) / (0.5 * (w + d["w"]) * 0.6)
                if da * da + db * db < 1:
                    ok = False
                    break
            if not ok:
                continue
            thrown.append({"x": x0, "z": z0, "a": a0, "b": b0, "w": w, "H": H, "len": length,
                           "depth": rng.uniform(*dr) * w, "skew": rng.uniform(-0.5, 0.5), "ang": ang0 + rng.uniform(-0.16, 0.16),
                           "wob": rng.uniform(0, 6.28), "cls": cls})
            placed += 1
            # now and then a neighbour joins it side on: two crescents sharing an arm make a wandering ridge
            side = 1 if rng.random() < 0.5 else -1
            while rng.random() < link:
                w2 = w * rng.uniform(0.55, 1.05)
                b2, a2 = thrown[-1]["b"] + side * 0.4 * (thrown[-1]["w"] + w2), thrown[-1]["a"] + rng.uniform(-0.22, 0.22) * w
                x2, z2 = a2 * wx - b2 * wz, a2 * wz + b2 * wx
                H2 = w2 * rng.uniform(*ratio)
                if inside(x2, z2) < need * 0.75:
                    break
                thrown.append({"x": x2, "z": z2, "a": a2, "b": b2, "w": w2, "H": H2, "len": H2 * steep / tan_max + H2 / tan_r,
                               "depth": rng.uniform(*dr) * w2, "skew": rng.uniform(-0.5, 0.5), "ang": ang0 + rng.uniform(-0.12, 0.12),
                               "wob": rng.uniform(0, 6.28), "cls": cls})
    base = np.zeros_like(out)
    for d in thrown:
        big = d["cls"] == 0
        # (which lee a dune has is read off a number it was thrown with: no new draw)
        tan_lee = math.tan(math.radians(LEE_DEG[0] + (LEE_DEG[1] - LEE_DEG[0]) * ((d["wob"] * 7.13) % 1.0))) * (BASE_LEE if big else 1)
        ca, sa = math.cos(d["ang"] + turn), math.sin(d["ang"] + turn)
        H = LOW[0] * d["H"] / (1 + d["H"] / LOW[1])
        lw = BACK * d["H"] * steep / tan_max
        ll = H / tan_lee
        r = max(lw + 10, d["depth"] * 1.6 + ll + 10, d["w"] / 2 + 10)
        i0, i1 = max(0, int((d["x"] - r) / step)), min(len(xs), int((d["x"] + r) / step) + 1)
        j0, j1 = max(0, int((d["z"] - r) / step)), min(len(zs), int((d["z"] + r) / step) + 1)
        d["stands"] = H
        if i1 <= i0 or j1 <= j0:
            continue
        Xw, Zw = np.meshgrid(xs[i0:i1] - d["x"], zs[j0:j1] - d["z"])
        a, b = Xw * ca + Zw * sa, -Xw * sa + Zw * ca
        q = np.clip(b / (d["w"] / 2), -1, 1)
        aq = np.abs(q)
        crest = d["depth"] * (aq ** 1.6 + 0.3 * d["skew"] * q) + 0.035 * d["w"] * np.sin(4.4 * q + d["wob"])
        hc = H * (1 - aq ** 2.2) ** 1.3                      # tallest at the middle; the arms thin away to nothing, level
        length = np.maximum(lw * (1 - aq ** 2.6) ** 0.6, 4.0)  # a rounded nose upwind, not a point
        t = 1 + (a - crest) / length
        prof = np.interp(np.clip(t, 0, 1).ravel(), tt, ss).reshape(t.shape)
        # the lee: a shoulder that leaves the crest level, is steepest half way down and comes to the floor level
        u = np.clip((a - crest) / np.maximum(hc / tan_lee, 3.0), 0, 1)
        prof = np.where(t <= 1, prof, 0.5 + 0.5 * np.cos(np.pi * u))
        hgt = np.where(aq < 1, hc * prof, 0).astype(np.float32)
        into = base if big else out
        cur = into[j0:j1, i0:i1]
        into[j0:j1, i0:i1] = (cur ** JOIN_P + hgt ** JOIN_P) ** (1 / JOIN_P)
    out = cv2.GaussianBlur(out + BASE * base, (0, 0), ROUND_M / step)
    return out * smoothstep(0, 55, din), thrown


def sand_tongues(xs, zs, edge_x, wind, rng):
    """Sand leaving the field downwind: fingers a few tens of metres wide, rooted in the last dunes and thinning
    to nothing over one to three hundred metres. Returns their thickness, metres."""
    out = np.zeros((len(zs), len(xs)), np.float32)
    step = float(xs[1] - xs[0])
    ang0 = math.atan2(wind[1], wind[0])
    zr = float(zs[0]) + rng.uniform(5, 40)
    while zr < zs[-1] - 5:
        length, w0, thick = rng.uniform(90, 270), rng.uniform(8, 21), rng.uniform(0.9, 2.4)
        ang = ang0 + rng.uniform(-0.13, 0.13)
        x0 = float(np.interp(zr, zs, edge_x)) - rng.uniform(15, 55)
        ca, sa = math.cos(ang), math.sin(ang)
        i0, i1 = max(0, int((x0 - 15) / step)), min(len(xs), int((x0 + length + 30) / step))
        j0, j1 = max(0, int((zr - 70 - length * abs(sa)) / step)), min(len(zs), int((zr + 70 + length * abs(sa)) / step))
        if i1 > i0 and j1 > j0 and x0 > 0:
            Xw, Zw = np.meshgrid(xs[i0:i1], zs[j0:j1])
            a = (Xw - x0) * ca + (Zw - zr) * sa
            b = -(Xw - x0) * sa + (Zw - zr) * ca
            tt = np.clip(a / length, 0, 1)
            b = b + (5 + 0.3 * w0) * np.sin(a / rng.uniform(22, 38) + rng.uniform(0, 6.28)) * tt
            half = w0 * np.sqrt(np.clip(1 - tt ** 1.8, 0, 1)) * (0.75 + 0.25 * np.cos(a / rng.uniform(30, 60)))
            body = np.clip(1 - (b / np.maximum(half, 0.5)) ** 2, 0, 1) ** 0.85
            th = thick * body * smoothstep(0, 0.1, tt) * (1 - 0.55 * tt) * (a > 0) * (a < length)
            out[j0:j1, i0:i1] = np.maximum(out[j0:j1, i0:i1], th.astype(np.float32))
        zr += rng.uniform(20, 75)
    return out


# --- compose --------------------------------------------------------------------------------


def wadi(lay, z1, rng):
    """The wash's plan along z: where it runs, how hard it bends and to which side, how wide its bed is.

    It meanders through the control points; the bed is 8 to 40 m wide (narrow in the straights, wide on the
    bends, widest where it braids round one bar and where it opens onto the beach)."""
    W = lay["W"]
    wl = catmull(lay["wash"], per=30)
    order = np.argsort(wl[:, 1])
    zmouth = float(lay["wash"][-1][1])
    xw = _blur1(np.interp(z1, wl[order, 1], wl[order, 0]), 7.0)
    d1 = np.gradient(xw, CELL)
    curv = _blur1(np.gradient(d1, CELL), 9.0) / (1 + d1 ** 2) ** 1.5
    turn = _blur1(np.clip(curv / 0.0055, -1, 1), 5.0)       # signed: + where the wadi's centre of curvature is toward +x
    bend = np.abs(turn)
    nk = int(W / 115) + 3
    n = np.interp(z1, np.linspace(z1[0], z1[-1], nk), rng.random(nk))
    half = 4.0 + 12.0 * smoothstep(0.2, 0.9, n) + 3.0 * bend
    zb = zmouth + 0.47 * (W - zmouth)
    braid = np.exp(-((z1 - zb) / 52.0) ** 2)
    half = half + (20.0 - half) * smoothstep(0.25, 0.8, braid)
    half = half + (21.0 - half) * smoothstep(zmouth + 75, zmouth + 5, z1)
    return {"x": xw.astype(np.float32), "d1": d1, "bend": bend, "turn": turn, "half": _blur1(half, 7.0),
            "braid": braid, "zmouth": zmouth, "braid_z": float(zb)}


def compose(lid, cape, osm, rec, bench=True, shift=(0.0, 0.0), log=print):
    """Everything about one layout's ground, on the fine grid, as a dict of arrays and facts. On the 50 cm survey
    the road's bench and the buildings' pads are the survey's own: nothing is cut, the ways only mark the masks."""
    lay = LAYOUTS[lid]
    survey = hasattr(cape, "canopy")
    fr = Frame(lay)
    L, W = lay["L"], lay["W"]
    rng = np.random.default_rng(SEED + ord(lid))
    xc = fr.xv - TRUE_BEHIND_VANTAGE              # the measured ground begins here
    x1, z1 = np.arange(0, L + CELL / 2, CELL), np.arange(0, W + CELL / 2, CELL)
    xf, zf = np.arange(0, L + FINE / 2, FINE), np.arange(0, W + FINE / 2, FINE)
    X1, Z1 = np.meshgrid(x1.astype(np.float32), z1.astype(np.float32))
    t0 = time.time()

    # The measured ground, and whether the cape's cut is whole and dry-shod inside the slab.
    real, real_land = cape.sample(fr, xf, zf)
    true_cols = xf >= xc
    land_true = real_land[:, true_cols]
    lz, lx = zf[land_true.any(axis=1)], xf[true_cols][land_true.any(axis=0)]
    margins = {"front": float(lz.min()), "back": float(W - lz.max()), "tip": float(L - lx.max())}
    log(f"{lid}: cape from x = {xc:.0f}; sea beyond the tip {margins['tip']:.0f} m, in front {margins['front']:.0f} m, "
        f"behind {margins['back']:.0f} m")
    if min(margins.values()) < SEA_MARGIN - 0.5:
        raise IslandError(f"layout {lid}: the cape has less than {SEA_MARGIN:.0f} m of sea on a side: {margins}")
    real_land1 = real_land[::2, ::2]

    # The wadi: its bed graded to the sea, a cut bank outside each bend and a bar inside, one braid.
    wd = wadi(lay, z1, rng)
    xw, zmouth = wd["x"], wd["zmouth"]
    half = np.repeat(wd["half"][:, None], len(x1), 1).astype(np.float32)
    dw = ((X1 - xw[:, None]) / np.sqrt(1 + wd["d1"][:, None] ** 2)).astype(np.float32)   # signed metres right of it
    plateau = (PLATEAU[0] + (PLATEAU[1] - PLATEAU[0]) * Z1 / W).astype(np.float32)
    yw = (1.6 + (PLATEAU[1] - 6.0 - 1.6) * np.clip((Z1 - zmouth) / (W - zmouth), 0, None) ** 1.1).astype(np.float32)
    off = np.abs(dw) - half
    turn, bend = wd["turn"][:, None], wd["bend"][:, None]
    near = 1 - smoothstep(10, 46, off)                               # the bank's own shape, lost a little way up the side
    on_outer, on_inner = np.clip(-np.sign(dw) * turn, 0, 1) * near, np.clip(np.sign(dw) * turn, 0, 1) * near
    plain = off * BANK_TAN
    cut_bank = np.minimum(off * 1.9, 5.0 + np.maximum(off - 2.6, 0) * BANK_TAN)
    point_bar = np.where(off < 18, off * 0.06, 1.08 + (off - 18) * BANK_TAN)
    rise = np.where(off > 0, plain + (cut_bank - plain) * on_outer + (point_bar - plain) * on_inner, 0)
    lean = np.clip(-dw / np.maximum(half, 1) * np.sign(turn), -1, 1)   # +1 against the outer bank
    thalweg = -(0.3 + 0.6 * bend * (0.5 + 0.5 * lean)) * smoothstep(0, -3.5, off)
    bar = np.clip(1 - (dw / 6.5) ** 2, 0, 1) * smoothstep(0.5, 0.95, wd["braid"])[:, None]
    valley = yw + rise + thalweg + 2.3 * bar

    # The sea the composition draws: the cove on the front, a bay at the back, each run into the measured sea.
    real_sea_in = cv2.erode((~real_land1).astype(np.uint8), np.ones((31, 31), np.uint8)).astype(bool)
    cove = polygon_mask(lay["cove"], x1, z1) | (real_sea_in & (X1 > lay["cove_sea_from"]) & (Z1 < fr.zv - 250))
    bay = polygon_mask(lay["back_bay"], x1, z1) | (real_sea_in & (X1 > lay["back_sea_from"]) & (Z1 > fr.zv))
    sea = cv2.GaussianBlur((cove | bay).astype(np.float32), (0, 0), 7.0) > 0.5
    ds = signed_distance(sea, CELL, soften=2.5)                     # metres inland of the drawn shore
    ds_cove = signed_distance(cv2.GaussianBlur(cove.astype(np.float32), (0, 0), 7.0) > 0.5, CELL, soften=2.5)
    beach = np.where(ds < BEACH[0], BEACH[1] * ds, BEACH[0] * BEACH[1] + (ds - BEACH[0]) * 0.49)
    shore = np.where(ds > 0, beach, -0.25 - 0.05 * np.abs(ds))
    base = smin(smin(plateau, valley, 7.0), shore, 4.0).astype(np.float32)
    base = np.where(ds <= 0, shore, base).astype(np.float32)
    # where the wadi meets the beach it has left a low fan, pushing the shore out a little
    za = zmouth + 38.0
    xa = float(np.interp(za, z1, xw))
    fan_r = np.hypot(X1 - xa, Z1 - za)
    fan = np.where(Z1 < za + 8, 2.9 - 0.05 * fan_r, -1e3).astype(np.float32)
    spokes = (0.5 + 0.5 * np.cos(np.arctan2(X1 - xa, za - Z1) * 7.0 + rng.uniform(0, 6.28))) ** 6 * (fan > 0.1) * (fan_r > 6)
    base = np.maximum(base, fan).astype(np.float32)

    # The hillside: t runs 0 at its foot (the wadi, the drawn shores) to 1 where the measured ground begins.
    foot = (dw < half + 4) | (ds < 8)
    d_foot = cv2.distanceTransform((~foot).astype(np.uint8), cv2.DIST_L2, 5) * CELL
    d_foot = cv2.GaussianBlur(d_foot, (0, 0), 3.0)
    d_true = np.maximum(xc - X1, 0)
    t = np.where(X1 >= xc, 1.0, d_foot / (d_foot + d_true + 1e-6)).astype(np.float32)
    g = (1 - (1 - t) ** FLANK_POWER).astype(np.float32)

    # The foothills, drawn: an apron rising from the wadi to the cape's shoulder (the measured ground's own
    # section along the cut, carried inland), with ravines every 125 to 200 m set into it for the erosion to grade.
    real_sharp = np.where(real_land, np.maximum(real, 0.3), -6.0).astype(np.float32)
    strip = real_sharp[:, (xf >= xc) & (xf <= xc + 30)].mean(axis=1)
    dry = np.flatnonzero(strip > 1.0)
    j0, j1 = int(dry[0]), int(dry[-1])
    k0, k1 = int(60 / FINE), int(40 / FINE)
    # off both ends of the cape's section the hills carry on as land (its clifftop height, easing down toward
    # the slab's edge); the sea in front and behind is the drawn cove's and bay's
    strip[:j0] = strip[j0:j0 + k0].max() * (0.55 + 0.45 * np.arange(j0) / max(j0, 1))
    strip[j1 + 1:] = strip[j1 - k1:j1 + 1].max() * (1 - 0.5 * np.arange(1, len(strip) - j1) / max(len(strip) - j1 - 1, 1))
    shoulder = _blur1(strip, 22 / FINE)[::2][:, None]
    hills = base + g * (shoulder - base)
    on_hill = (dw > half) & (t > 0) & (t < 1) & (ds > 0)
    away = smoothstep(40, 200, d_true)                             # the drawn relief dies out before the cut, wherever the foot is
    bell = away * np.clip(np.sin(np.pi * np.clip(t, 0, 1) ** 0.7), 0, 1) ** 1.5         # deepest low on the hills, gone at the shoulder
    zk = zmouth + rng.uniform(30, 80)
    while zk < W + 60:
        x0 = float(np.interp(min(zk, W), z1, xw))
        line = zk + rng.uniform(-0.3, 0.3) * (X1 - x0) + 11 * np.sin(X1 / rng.uniform(33, 48) + rng.uniform(0, 6.28))
        hills -= rng.uniform(20, 36) * bell * np.clip(1 - np.abs(Z1 - line) / rng.uniform(52, 82), 0, 1) ** 1.4 * on_hill
        zk += rng.uniform(125, 200)
    hills = np.where(X1 >= xc, real_sharp[::2, ::2], hills)       # so the half-metre samples beside the cut join the two

    # The dune field's ground: the plateau left of the wadi, clear of the bluffs.
    bluff_top = half + np.maximum(plateau - yw, 0) / BANK_TAN + 25
    field = (-dw > bluff_top) & (ds_cove > plateau / 0.49 + BEACH[0] + 30)
    field = cv2.GaussianBlur(field.astype(np.float32), (0, 0), 12.0) > 0.5
    d_in = cv2.GaussianBlur(cv2.distanceTransform(field.astype(np.uint8), cv2.DIST_L2, 5) * CELL, (0, 0), 4.0)
    d_out = cv2.GaussianBlur(cv2.distanceTransform((~field).astype(np.uint8), cv2.DIST_L2, 5) * CELL, (0, 0), 4.0)

    def up(a, interp=cv2.INTER_LINEAR):
        return resample(a, CELL, xf, zf, interp)

    hills_f, t_f = up(hills), up(t)
    dw_f, half_f, ds_f, dcove_f, zz_f, xx_f = up(dw), up(half), up(ds), up(ds_cove), up(Z1), up(X1)
    # The measured ground is faded in under the drawn hills over the last quarter of t (about 100 m). Its shore is eased there (a
    # cliff foot that fades over 60 m of sea), so the cape's sea cliffs die out inland as a slope and not as a
    # crack, and sharpens back to the DEM's as t reaches 1.
    d_sea = cv2.distanceTransform((~real_land).astype(np.uint8), cv2.DIST_L2, 5) * FINE
    real_soft = np.where(real_land, real_sharp, real + (-6.0 - real) * smoothstep(0, 60, d_sea)).astype(np.float32)
    real_c = real_soft + (real_sharp - real_soft) * smoothstep(0.85, 1.0, t_f)
    s0 = (hills_f + smoothstep(REAL_FROM, 1.0, t_f) * (real_c - hills_f)).astype(np.float32)
    s0[:, true_cols] = real_sharp[:, true_cols]
    del real_soft, real_c, d_sea, hills_f
    log(f"{lid}: design {time.time() - t0:.1f} s")

    # Gullies, on a 2.5 m grid, added back as a difference so the measured ground's own detail is kept.
    ec = 2.5
    xe, ze = np.arange(0, xc + 5 + ec / 2, ec), np.arange(0, W + ec / 2, ec)
    he = resample(cv2.GaussianBlur(s0, (0, 0), ec / FINE / 2.5), FINE, xe, ze)
    Xe, Ze = np.meshgrid(xe.astype(np.float32), ze.astype(np.float32))
    te, fe = resample(t, CELL, xe, ze), resample(field.astype(np.float32), CELL, xe, ze)
    dwe, halfe = resample(dw, CELL, xe, ze), resample(half, CELL, xe, ze)
    fixed = (he <= 0.2) | ((np.abs(dwe) < halfe - 2.5) & (Ze > zmouth + 20))
    kmap = (1 - smoothstep(0.42, 0.96, te)) * (1 - smoothstep(0.3, 0.7, fe)) * resample(away, CELL, xe, ze)   # the ravines head out before the shoulder
    kmap[Xe >= xc - 2] = 0
    cap = (15 + 22 * value_noise(rng, Xe, Ze, 150, 150)) * kmap * (~fixed)      # how deep a ravine may go, metres
    seed = (cv2.GaussianBlur(rng.random(he.shape).astype(np.float32), (0, 0), 2.0) - 0.5) * 16.0
    carved, area = gully(he + seed * np.minimum(kmap, 1) * (~fixed), fixed, cap, ec, head_m2=280.0)
    carved = carved + 0.5 * (cv2.GaussianBlur(carved, (0, 0), 1.0) - carved) * (~fixed)    # take the knife edge off the spurs
    cut = np.clip((carved - he).astype(np.float32), -80, 3)
    fade = 1 - smoothstep(0.93, 1.0, t_f)
    cols = xf <= xc + 2
    Xc, Zc = np.meshgrid((xf[cols] / ec).astype(np.float32), (zf / ec).astype(np.float32))
    cut_f = np.zeros_like(s0)
    cut_f[:, cols] = bspline_eval(bspline_coefficients(cut), Xc, Zc)             # a spline: no ripple on the ravine walls
    cut_f *= fade
    cut_f[:, xf > xc - 1] = 0
    chan = resample(smoothstep(math.log(400.0), math.log(5000.0), np.log(area)).astype(np.float32), ec, xf, zf) * fade
    chan[:, xf > xc - 1] = 0
    ground = np.where(s0 > 0.3, np.maximum(s0 + cut_f, 0.3), s0)
    del Xc, Zc
    log(f"{lid}: gullies {time.time() - t0:.1f} s (deepest {-float(cut.min()):.1f} m)")

    # A few rock ribs: hard beds in strata dipping steeply across the hills. Where the ground crosses one it
    # stands a few metres proud, so each rib runs obliquely over the spurs the way an outcrop does and is
    # breached where a ravine has cut through it.
    on_hills = smoothstep(0.08, 0.25, t_f) * (1 - smoothstep(0.75, 0.97, t_f)) * (dw_f > half_f)
    strat = ground - (0.34 * xx_f - 0.3 * zz_f) + (value_noise(rng, xx_f, zz_f, 190, 190) - 0.5) * 22
    there = on_hills > 0.6
    ribs = np.zeros_like(ground)
    if there.any():
        patchy = smoothstep(0.38, 0.6, value_noise(rng, xx_f, zz_f, 120, 120))
        for sk in np.percentile(strat[there][::41], [22, 50, 78]):
            ribs += rng.uniform(3.5, 6.0) * np.exp(-((strat - sk) / rng.uniform(2.0, 3.2)) ** 2)
        ribs *= on_hills * patchy * (1 - 0.85 * chan)
        ground = ground + ribs
    del strat

    # Sand. The dunes, then the avalanche; then what the wind carries on: tongues out of the last dunes, thin
    # sheets, and ramps banked against the windward feet of the first hills, all thinning downwind.
    wind = (rec["wind"]["dunes"]["toward"][0], rec["wind"]["dunes"]["toward"][2])
    n_d = int(min(len(xf), (float(xw.max()) + 400) / FINE))
    xd = xf[:n_d]
    din_f, dout_f = up(d_in)[:, :n_d], up(d_out)[:, :n_d]
    Xd, Zd = xx_f[:, :n_d], zz_f[:, :n_d]
    ud, vd = Xd * wind[0] + Zd * wind[1], -Xd * wind[1] + Zd * wind[0]
    hour = rec["wind"]["dunes"].get("hourToward")
    dunes, thrown = dune_field(lay, xd, zf, din_f, wind, rng, (hour[0], hour[2]) if hour else None)
    # A dune's back is never one clean curve: low rolls ride on it, some ten and some thirty metres long, a few
    # tenths of a metre high (slopes of two to five degrees). They are what a low sun pools on (the near back of
    # DSC_5106: light on each rise, soft shade behind it) and what bends the ripples' lines as the ground under them
    # tilts to the lens and away. From their own generator, so the slab's other draws are what they were.
    rr = np.random.default_rng(SEED + 7001 + ord(lid))
    rolls = (value_noise(rr, ud, vd, 9, 14) - 0.5) * ROLLS[0] + (value_noise(rr, ud, vd, 26, 34) - 0.5) * ROLLS[1]
    dunes = (dunes + rolls * smoothstep(0, 55, din_f) * smoothstep(0.2, 2.0, dunes)).astype(np.float32)
    lumpy = value_noise(rng, Xd, Zd, 210, 210)
    floor = 0.25 + 3.2 * lumpy ** 2 + (value_noise(rng, ud, vd, 55, 150) - 0.5) * 1.2 * smoothstep(0.25, 0.6, lumpy)
    floor = np.clip(floor, 0, None) * smoothstep(0, 50, din_f - 80 * value_noise(rng, ud, vd, 150, 60))
    rock = ground[:, :n_d]
    active = din_f > 0.5
    surf = repose_envelope(rock + dunes + floor, active, math.tan(math.radians(REPOSE_DEG)), FINE, log=log)
    sand = np.maximum(surf - rock, 0)
    last = active.shape[1] - 1 - np.argmax(active[:, ::-1], axis=1)
    edge_x = np.where(active.any(axis=1), xd[last], -1e3)
    patch = value_noise(rng, ud, vd, 110, 26) * 0.6 + value_noise(rng, ud, vd, 36, 11) * 0.4
    sheet = 0.4 * smoothstep(0.0, 0.3, patch - 0.22 - dout_f / 130.0)
    dw_d, half_d, t_d = dw_f[:, :n_d], half_f[:, :n_d], t_f[:, :n_d]
    gb = cv2.GaussianBlur(rock, (0, 0), 6 / FINE)
    gz_, gx_ = np.gradient(gb, FINE)
    climb = gx_ * wind[0] + gz_ * wind[1]                       # the ground's rise per metre, going downwind
    low = cv2.erode(np.ascontiguousarray(gb[::8, ::8]), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31)))
    low = cv2.GaussianBlur(low, (0, 0), 4.0)
    rel = gb - cv2.resize(low, (gb.shape[1], gb.shape[0]), interpolation=cv2.INTER_LINEAR)   # height over the nearest low ground
    streak = smoothstep(0.3, 0.62, value_noise(rng, ud, vd, 170, 30))
    ramp = (2.8 * smoothstep(0.08, 0.34, climb) * (1 - smoothstep(0.55, 0.8, np.hypot(gx_, gz_))) * np.exp(-dout_f / 150.0)
            * smoothstep(0.1, 0.75, streak) * (1 - 0.9 * smoothstep(3, 24, rel)) * (dw_d > half_d + 3) * (1 - smoothstep(0.4, 0.7, t_d)))
    ramp = cv2.GaussianBlur(ramp.astype(np.float32), (0, 0), 2 / FINE)
    clear = smoothstep(-2, 10, np.abs(dw_d) - half_d) * smoothstep(20, 44, ds_f[:, :n_d])   # not the bed, not the wet beach
    loose = (sand_tongues(xd, zf, edge_x, wind, rng) + sheet + ramp) * clear
    sand = np.maximum(sand, loose).astype(np.float32)
    sand_f = np.zeros_like(ground)
    sand_f[:, :n_d] = sand
    h = ground + sand_f
    del gb, gz_, gx_, climb, rel, streak, ramp, loose, patch, sheet, lumpy, floor, surf, dunes
    bar_f = up(bar)
    in_bed = smoothstep(1, -3, np.abs(dw_f) - half_f) * (zz_f > zmouth + 14)
    # the bed is braided: two or three low threads wander between gravel bars; the water, when it comes, is theirs
    across = dw_f / np.maximum(half_f, 1)
    ph = rng.uniform(0, 6.28, 6)
    threads = np.zeros_like(h)
    for a_, wl_, b_ in ((0.62, 23.0, 0), (0.55, 37.0, 2), (0.7, 61.0, 4)):
        mid = a_ * np.sin(zz_f / wl_ + ph[b_]) * (0.6 + 0.4 * np.sin(zz_f / (wl_ * 3.1) + ph[b_ + 1]))
        threads = np.maximum(threads, np.exp(-(((across - mid) * half_f) / 2.4) ** 2))
    threads *= in_bed * (1 - bar_f)
    h = h + in_bed * (1 - bar_f) * ((value_noise(rng, zz_f, dw_f, 46, 5.5) - 0.5) * 0.5 - 0.45 * threads)
    log(f"{lid}: sand {time.time() - t0:.1f} s ({len(thrown)} dunes, the thickest sand {float(sand.max()):.1f} m)")

    # The cape's road as the bench it is, and the buildings' pads (stated in standIns).
    ways = osm_ways(osm, fr, shift)
    road_px = np.zeros(h.shape, np.float32)
    built_px = np.zeros(h.shape, np.uint8)
    bench = bench and not survey
    for wy in ways["roads"]:
        h, road_px = lay_road(h, road_px, wy, xc, L, W, bench)
    for b in ways["buildings"]:
        pts = np.array(b["xz"])
        if pts[:, 0].min() < xc or pts[:, 0].max() > L or pts[:, 1].min() < 0 or pts[:, 1].max() > W:
            continue
        m = np.zeros(h.shape, np.uint8)
        cv2.fillPoly(m, [np.round(pts / FINE * 16).astype(np.int32)], 1, shift=4)
        built_px |= m
        if bench and b["tags"].get("building") != "ruins":
            pad = cv2.dilate(m, np.ones((5, 5), np.uint8)).astype(bool)
            wgt = cv2.GaussianBlur(pad.astype(np.float32), (0, 0), 2.0)
            h = (h + wgt * (float(np.percentile(h[m.astype(bool)], 95)) - h)).astype(np.float32)

    # The shore and the bed.
    h, bed_info = shore_and_bed(h, xx_f, xc, true_cols, log=log)
    log(f"{lid}: shore and bed {time.time() - t0:.1f} s")

    # Masks.
    slope = slope_deg(h, FINE)
    land = h > 0
    dout_all = np.full(h.shape, 1e4, np.float32)
    dout_all[:, :n_d] = dout_f
    fan_f, spokes_f = up(fan), up(spokes.astype(np.float32))
    m_sand = smoothstep(0.05, 0.7, sand_f)
    from_mouth = np.hypot(xx_f - xa, zz_f - zmouth)
    beach_m = (smoothstep(BEACH[0] + 22, BEACH[0] + 4, dcove_f) * smoothstep(5.5, 3.0, h) * (1 - smoothstep(0.1, 0.4, t_f))
               * smoothstep(300, 150, from_mouth) * land)
    wash_m = in_bed * land * (1 - smoothstep(0.05, 0.3, t_f) * (dw_f > half_f))
    m_sand = np.clip(np.maximum(m_sand, np.maximum(beach_m, 0.35 * wash_m * (1 - threads))), 0, 1) * land
    wet = np.maximum(0.6 * threads * wash_m, beach_m * smoothstep(1.5, 0.15, h))
    wet = np.clip(np.maximum(wet, 0.5 * spokes_f * (fan_f > 0.1) * beach_m), 0, 1)
    wet = np.where(land, wet, 1.0)
    hollow = np.clip(cv2.GaussianBlur(h, (0, 0), 14 / FINE) - cv2.GaussianBlur(h, (0, 0), 5 / FINE), -3, 3) / 3
    riparian = np.exp(-((np.abs(dw_f) - half_f - 9) / 9.0) ** 2) * (zz_f > zmouth + 30)
    veg = (0.1 + 0.14 * smoothstep(0, 160, dout_all)) + 0.5 * t_f + 0.38 * riparian + 0.16 * hollow + 0.3 * chan + 0.3 * bar_f * in_bed
    veg *= (1 - smoothstep(34, 54, slope)) * (1 - m_sand) * (1 - wash_m) * (1 - smoothstep(0, 1, road_px)) * (built_px == 0)
    # on the measured cape the cover is the survey's: anything standing 6 cm over the bare earth counts in part, from
    # 0.6 m in full (low garrigue barely parts the surface model from the terrain: a third of the land stands over
    # 0.1 m, about the orthophoto's cover)
    canopy = np.zeros_like(h)
    if survey:
        canopy = cape.canopy(fr, xf, zf) * smoothstep(xc - 2, xc + 20, xx_f)
        cover = smoothstep(0.06, 0.6, cv2.GaussianBlur(canopy, (0, 0), 0.7 / FINE))
        veg = veg + smoothstep(xc - 2, xc + 20, xx_f) * ((0.24 + 0.76 * cover) * (1 - smoothstep(0, 1, road_px)) - veg)
    veg *= smoothstep(1.5, 5.0, h)
    veg = np.clip(veg, 0, 1) * land
    rockw = np.where(true_cols[None, :], 1.0, smoothstep(REAL_FROM, 1.0, t_f))
    log(f"{lid}: masks {time.time() - t0:.1f} s; height {float(h.min()):.1f} to {float(h.max()):.1f} m")
    return {
        "id": lid, "lay": lay, "frame": fr, "xc": xc, "margins": margins, "h": h, "sand": sand_f, "land": land,
        "m_sand": m_sand.astype(np.float32), "veg": veg.astype(np.float32), "wet": wet.astype(np.float32),
        "rock": rockw.astype(np.float32), "road": np.clip(road_px, 0, 1), "built": built_px, "slope": slope,
        "ways": ways, "wadi": wd, "bed": wash_m.astype(np.float32), "z1": z1, "xf": xf, "zf": zf, "bench": bench, "t": t_f, "bed_reach": dw_f - half_f,
        "dunes": thrown, "ribs": float(np.abs(ribs).max()),
        "field_edge": float(np.percentile(X1[field], 99.5)) if field.any() else 0.0,
        "canopy": canopy, "bedInfo": bed_info,
    }


# The layout being composed (bake sets it): shore_and_bed reads the measured bed's fields through its frame.
BED_FRAME = None


def shore_and_bed(h, xx_f, xc, true_cols, log=print, frame=None):
    """The shore's last few metres and the bed under the sea, on the fine grid (h > 0 is land).

    Off the measured cape the bed is island_sand_to_sea_cape.cape_bed (the 2024 isobaths, island_sand_to_sea_seabed,
    read through the layout's frame, with a fall at the cliff foot); off the drawn shores (the cove, the bays) it is
    drawn from the distance to the coast, steep under high ground and shallow off a beach; the two are blended over
    the 120 m before the cut. `frame` (else BED_FRAME) places the slab on the ground; without one, the measured
    profile alone."""
    from .island_sand_to_sea_cape import cape_bed
    frame = frame or BED_FRAME
    land = h > 0
    sd = signed_distance(~land, FINE, soften=1.0)                 # positive on land
    lh = cv2.GaussianBlur(np.where(land, h, 0), (0, 0), 20 / FINE) / np.maximum(cv2.GaussianBlur(land.astype(np.float32), (0, 0), 20 / FINE), 1e-3)
    _, lab = cv2.distanceTransformWithLabels(land.astype(np.uint8) ^ 1, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    lut = np.zeros(int(lab.max()) + 1, np.float32)
    lut[lab[land]] = lh[land]
    near = lut[lab]
    steep = cv2.GaussianBlur(near, (0, 0), 30 / FINE)
    k = smoothstep(2.0, 28.0, steep)
    d = np.maximum(-sd, 0)
    drawn = (9 + 25 * k) * (1 - np.exp(-d / (110 - 62 * k))) + 0.02 * d
    survey = None
    if frame is not None:
        from .island_sand_to_sea_seabed import slab_fields
        zz_f = np.repeat((np.arange(h.shape[0]) * FINE).astype(np.float32)[:, None], h.shape[1], 1)
        survey = slab_fields(frame, xx_f, zz_f)
        del zz_f
    # (the cliff over the measured bed's foot: the land's highest within 20 m of the coast, not its mean, which the
    # shore's ramp and the face itself pull down to a third of a 180 m cliff)
    top = cv2.dilate(np.where(land, h, 0).astype(np.float32), cv2.getStructuringElement(cv2.MORPH_RECT, (int(40 / FINE) + 1,) * 2))
    lut[lab[land]] = top[land]
    brink = lut[lab]
    del top
    from .island_sand_to_sea_seabed import soften
    measured = soften(cape_bed(d, cv2.GaussianBlur(brink, (0, 0), 10 / FINE), survey), d, FINE)
    del brink
    wc = smoothstep(xc - 160.0, xc - 40.0, xx_f)
    depth = drawn + wc * (measured - drawn)
    bed = -cv2.GaussianBlur(depth.astype(np.float32), (0, 0), 1.5 / FINE)
    h = np.where(land, h * smoothstep(0.0, 3.0, sd + 0.25) ** 0.5, np.minimum(bed, -0.02)).astype(np.float32)
    h[:, true_cols] = np.where(land[:, true_cols], np.maximum(h[:, true_cols], 0.05), h[:, true_cols])
    sea_c = (~land) & (wc > 0.99)
    info = {"capeBed": ("measured: the 2024 Balearic isobaths from 25 m down (island_sand_to_sea_seabed.Bed), with a fall at the cliff foot"
                        if survey is not None else "the isobaths' measured profile from the coast alone (no frame), with a fall at the cliff foot"),
            "deepestOffCape": round(float(-h[sea_c].min()), 1) if sea_c.any() else None,
            "atTheCut": {}}
    for name, cut in (("front", (slice(0, 2), slice(None))), ("back", (slice(-2, None), slice(None))), ("tip", (slice(None), slice(-2, None)))):
        e = h[cut][(~land[cut]) & (wc[cut] > 0.99)]
        if e.size:
            info["atTheCut"][name] = {"medianDepth": round(float(-np.median(e)), 1), "deepest": round(float(-e.min()), 1)}
    log(f"bed: off the cape to {info['deepestOffCape']} m; on the cut faces {info['atTheCut']}")
    del lab, lut, steep, depth, bed, lh, near, survey
    return h, info


def slope_deg(h, cell):
    gz, gx = np.gradient(h, cell)
    return np.degrees(np.arctan(np.hypot(gx, gz))).astype(np.float32)


def sample_h(h, x, z):
    """The fine grid's height at slab metres, bilinear."""
    u, v = np.clip(np.asarray(x, np.float64) / FINE, 0, h.shape[1] - 1.001), np.clip(np.asarray(z, np.float64) / FINE, 0, h.shape[0] - 1.001)
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = u - i, v - j
    return (h[j, i] * (1 - fu) * (1 - fv) + h[j, i + 1] * fu * (1 - fv) + h[j + 1, i] * (1 - fu) * fv + h[j + 1, i + 1] * fu * fv)


# --- the cape's ways ------------------------------------------------------------------------


ROAD_KINDS = ("tertiary", "unclassified", "secondary", "service")
PATH_KINDS = ("path", "footway", "steps", "pedestrian", "track")


def osm_ways(osm, fr, shift=(0.0, 0.0)):
    """OpenStreetMap's ways in slab metres. `shift` (metres east, north) registers the ways on the 50 cm survey
    (island_sand_to_sea_cape.osm_shift); the nodes (the lighthouse, the viewpoints) are left where they are mapped."""
    out = {"roads": [], "paths": [], "buildings": [], "walls": [], "cliffs": [], "coast": [], "nodes": []}
    dlat, dlon = shift[1] / fr.mlat, shift[0] / fr.mlon
    for e in osm["elements"]:
        t = e.get("tags", {})
        if e["type"] == "node":
            x, z = fr.to_slab(e["lat"], e["lon"])
            out["nodes"].append({"id": e["id"], "tags": t, "x": x, "z": z, "lat": e["lat"], "lon": e["lon"]})
            continue
        xz = [fr.to_slab(p["lat"] + dlat, p["lon"] + dlon) for p in e.get("geometry", [])]
        item = {"id": e["id"], "tags": t, "xz": xz}
        hw = t.get("highway")
        if hw in ROAD_KINDS:
            out["roads"].append(item)
        elif hw in PATH_KINDS:
            out["paths"].append(item)
        elif "building" in t:
            out["buildings"].append(item)
        elif t.get("barrier") in ("retaining_wall", "wall", "fence"):
            out["walls"].append(item)
        elif t.get("natural") == "cliff":
            out["cliffs"].append(item)
        elif t.get("natural") == "coastline":
            out["coast"].append(item)
    return out


def runs_inside(xz, xc, L, W, pad=0.0):
    """The stretches of a way that lie on the measured ground inside the slab, cut at the border."""
    p = np.array(xz, np.float64)
    if len(p) < 2:
        return []
    seg = np.hypot(*np.diff(p, axis=0).T)
    s = np.concatenate([[0], np.cumsum(seg)])
    n = max(2, int(s[-1] / 0.5) + 1)
    si = np.linspace(0, s[-1], n)
    q = np.stack([np.interp(si, s, p[:, 0]), np.interp(si, s, p[:, 1])], 1)
    ok = (q[:, 0] >= xc + pad) & (q[:, 0] <= L - pad) & (q[:, 1] >= pad) & (q[:, 1] <= W - pad)
    out, start = [], None
    for i, o in enumerate(ok):
        if o and start is None:
            start = i
        if start is not None and (not o or i == len(ok) - 1):
            end = i + 1 if o else i
            if end - start >= 4:
                out.append(q[start:end])
            start = None
    return out


def lay_road(h, road_px, way, xc, L, W, bench):
    """Mark a road on the fine grid and, if asked, cut its bench: the centreline's own heights, smoothed along
    the road, held level across its width, with a short batter back to the hillside."""
    width = 4.0 if way["tags"].get("highway") == "service" else 6.0
    for q in runs_inside(way["xz"], xc, L, W, pad=1.0):
        pts = np.round(q / FINE * 16).astype(np.int32)
        m = np.zeros(h.shape, np.uint8)
        cv2.polylines(m, [pts], False, 255, thickness=max(1, int(round(width / FINE))), lineType=cv2.LINE_AA, shift=4)
        road_px = np.maximum(road_px, m.astype(np.float32) / 255)
        if not bench:
            continue
        yq = sample_h(h, q[:, 0], q[:, 1])
        kk = max(3, int(24 / 0.5) | 1)
        pad = np.pad(yq, kk // 2, mode="edge")
        ys = np.convolve(pad, np.hanning(kk) / np.hanning(kk).sum(), mode="valid")
        fade = np.minimum(1.0, np.minimum(np.arange(len(q)), np.arange(len(q))[::-1]) / 30.0)   # ease in at a cut end
        j0, j1 = max(0, int(q[:, 1].min() / FINE) - 30), min(h.shape[0], int(q[:, 1].max() / FINE) + 31)
        i0, i1 = max(0, int(q[:, 0].min() / FINE) - 30), min(h.shape[1], int(q[:, 0].max() / FINE) + 31)
        line = np.full((j1 - j0, i1 - i0), 255, np.uint8)
        jj, ii = np.round(q[:, 1] / FINE).astype(int) - j0, np.round(q[:, 0] / FINE).astype(int) - i0
        line[jj, ii] = 0
        val = np.zeros(line.shape, np.float32)
        fad = np.zeros(line.shape, np.float32)
        val[jj, ii], fad[jj, ii] = ys, fade
        dist, lab = cv2.distanceTransformWithLabels(line, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
        lut_v, lut_f = np.zeros(int(lab.max()) + 1, np.float32), np.zeros(int(lab.max()) + 1, np.float32)
        lut_v[lab[line == 0]], lut_f[lab[line == 0]] = val[line == 0], fad[line == 0]
        wgt = (1 - smoothstep(width / 2, width / 2 + 4.5, dist * FINE)) * lut_f[lab]
        sub = h[j0:j1, i0:i1]
        h[j0:j1, i0:i1] = sub + wgt * (lut_v[lab] - sub)
    return h, road_px


# --- write ----------------------------------------------------------------------------------


def halve(a):
    """The fine vertex grid to the 1 m grid: every other sample, after a small tent so thin marks survive."""
    k = np.array([1, 2, 1], np.float32) / 4
    return cv2.sepFilter2D(a.astype(np.float32), -1, k, k, borderType=cv2.BORDER_REPLICATE)[::2, ::2]


def quarter(a):
    """The fine vertex grid to the engine's 2 m grid: a tent four fine cells wide (the area a 2 m facet covers),
    then every fourth sample, so nothing is aliased in; the fine relief travels in the normal sheet."""
    k = np.array([1, 2, 3, 4, 3, 2, 1], np.float32) / 16
    return cv2.sepFilter2D(a.astype(np.float32), -1, k, k, borderType=cv2.BORDER_REPLICATE)[::4, ::4]


def normal_map(h, cell):
    gz, gx = np.gradient(h.astype(np.float32), cell)
    inv = 1 / np.sqrt(gx * gx + gz * gz + 1)
    return np.stack([-gx * inv, inv, -gz * inv], -1)


def to_world(lay, x, z):
    """Slab metres to the engine's world (X right, Z toward the near edge, the slab centred on the origin)."""
    if lay["engine"]["far"] == "z = W":
        return x - lay["L"] / 2, lay["W"] / 2 - z
    return lay["W"] / 2 - z, lay["L"] / 2 - x


def vec_world(lay, v):
    return [v[0], v[1], -v[2]] if lay["engine"]["far"] == "z = W" else [-v[2], v[1], -v[0]]


def coast_lines(land, cell):
    """The shore as polylines in slab metres (the slab's own edges left out)."""
    cs, _ = cv2.findContours(land.astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    nz, nx = land.shape
    out = []

    def pts(a):
        return [[round(float(x) * cell, 1), round(float(z) * cell, 1)] for x, z in a]

    for c in cs:
        p = c[:, 0, :]
        if len(p) < 12:
            continue
        inner = (p[:, 0] > 0) & (p[:, 0] < nx - 1) & (p[:, 1] > 0) & (p[:, 1] < nz - 1)
        if inner.all():
            out.append({"closed": True, "points": pts(cv2.approxPolyDP(c, 0.6, True)[:, 0, :])})
            continue
        if not inner.any():
            continue
        first = int(np.flatnonzero(~inner)[0])
        p, inner = np.roll(p, -first, axis=0), np.roll(inner, -first)
        start = None
        for i, o in enumerate(list(inner) + [False]):
            if o and start is None:
                start = i
            elif not o and start is not None:
                if i - start >= 12:
                    out.append({"closed": False, "points": pts(cv2.approxPolyDP(p[start:i].reshape(-1, 1, 2), 0.6, False)[:, 0, :])})
                start = None
    return out


def road_onward(c):
    """The Ma-2210's real course past the edge of the measured ground, as far as the wadi: a line on drawn ground."""
    lay, xc = c["lay"], c["xc"]
    way = max(c["ways"]["roads"], key=lambda w: len(w["xz"]))
    p = np.array(way["xz"], np.float64)
    lh = {n["id"]: n for n in c["ways"]["nodes"]}[LIGHTHOUSE_NODE]
    if np.hypot(*(p[0] - (lh["x"], lh["z"]))) > np.hypot(*(p[-1] - (lh["x"], lh["z"]))):
        p = p[::-1]
    seg = np.hypot(*np.diff(p, axis=0).T)
    sl = np.concatenate([[0], np.cumsum(seg)])
    si = np.arange(0, sl[-1], 0.5)
    q = np.stack([np.interp(si, sl, p[:, 0]), np.interp(si, sl, p[:, 1])], 1)
    inside = np.flatnonzero((q[:, 0] >= xc) & (q[:, 1] > 0) & (q[:, 1] < lay["W"]))
    if not len(inside) or inside[-1] >= len(q) - 2:
        return None
    k0 = int(inside[-1])
    k = k0
    while k < len(q) - 1:
        x, z = q[k + 1]
        if not (1 < x < lay["L"] - 1 and 1 < z < lay["W"] - 1):
            break
        j, i = int(round(z / FINE)), int(round(x / FINE))
        if c["t"][j, i] < 0.03 or c["bed_reach"][j, i] < 3:
            break
        k += 1
    return q[k0:k + 1] if k - k0 > 20 else None


def describe(c, rec, manifest, files, eng):
    lay, fr, h, xc = c["lay"], c["frame"], c["h"], c["xc"]
    L, W = lay["L"], lay["W"]
    ways = c["ways"]

    def line(q):
        y = sample_h(h, q[:, 0], q[:, 1])
        keep = cv2.approxPolyDP(q.astype(np.float32).reshape(-1, 1, 2), 0.25, False)[:, 0, :]
        idx = [int(np.argmin(np.hypot(q[:, 0] - a, q[:, 1] - b))) for a, b in keep]
        return [[round(float(q[i, 0]), 2), round(float(q[i, 1]), 2), round(float(y[i]), 2)] for i in idx]

    def group(items, kind_key):
        out = []
        for wy in items:
            for q in runs_inside(wy["xz"], xc, L, W):
                t = wy["tags"]
                out.append({"osmWay": wy["id"], "kind": t.get(kind_key), **({"ref": t["ref"]} if "ref" in t else {}),
                            **({"name": t["name"]} if "name" in t else {}), "measured": True, "points": line(q)})
        return out

    buildings = []
    for b in ways["buildings"]:
        p = np.array(b["xz"])
        if p[:, 0].min() < xc or p[:, 0].max() > L or p[:, 1].min() < 0 or p[:, 1].max() > W:
            continue
        y = sample_h(h, p[:, 0], p[:, 1])
        buildings.append({"osmWay": b["id"], "tags": b["tags"], "groundY": round(float(np.median(y)), 2),
                          "footprint": [[round(float(a), 2), round(float(bb), 2), round(float(yy), 2)] for (a, bb), yy in zip(p, y)]})
    nodes = {n["id"]: n for n in ways["nodes"]}
    lh, vp = nodes[LIGHTHOUSE_NODE], nodes.get(VIEWPOINT_NODE)
    lhy = float(sample_h(h, lh["x"], lh["z"]))
    vy = float(sample_h(h, fr.xv, fr.zv))
    dx, dz = lh["x"] - fr.xv, lh["z"] - fr.zv
    bearing = (X_BEARING - math.degrees(math.atan2(dz, dx))) % 360
    # the top of his hill: the highest ground within 25 m of the GPS fix
    r = int(25 / FINE)
    jv, iv = int(round(fr.zv / FINE)), int(round(fr.xv / FINE))
    win = h[jv - r:jv + r + 1, iv - r:iv + r + 1]
    jj, ii = np.mgrid[-r:r + 1, -r:r + 1]
    win = np.where(jj * jj + ii * ii <= r * r, win, -1e9)
    js, is_ = np.unravel_index(int(np.argmax(win)), win.shape)
    sx, sz, sy = (iv - r + is_) * FINE, (jv - r + js) * FINE, float(win[js, is_])
    r2 = int(140 / FINE)
    win2 = h[max(0, jv - r2):jv + r2 + 1, max(0, iv - r2):iv + r2 + 1]
    j2, i2 = np.unravel_index(int(np.argmax(win2)), win2.shape)
    tx, tz = (max(0, iv - r2) + i2) * FINE, (max(0, jv - r2) + j2) * FINE
    top = {"x": round(tx, 2), "z": round(tz, 2), "groundY": round(float(win2[j2, i2]), 2),
           "metresFromFix": round(math.hypot(tx - fr.xv, tz - fr.zv), 1), "note": "the highest ground within 140 m of the GPS fix"}
    seamark = {k: v for k, v in lh["tags"].items() if k.startswith("seamark:") or k in ("start_date", "wikidata")}
    viewpoints = [{"osmNode": n["id"], **({"name": n["tags"]["name"]} if "name" in n["tags"] else {}),
                   "x": round(n["x"], 2), "z": round(n["z"], 2), "groundY": round(float(sample_h(h, n["x"], n["z"])), 2)}
                  for n in ways["nodes"] if n["tags"].get("tourism") == "viewpoint" and n["id"] != LIGHTHOUSE_NODE
                  and xc <= n["x"] <= L and 0 <= n["z"] <= W]
    tinfou = lay.get("compose") == "tinfou"
    alone = lay.get("compose") == "cape"           # (the cape alone, layouts c and cb: no dunes, no valley)
    if not alone:
        wd = c["wadi"]
        zs = c["z1"][(c["z1"] >= wd["zmouth"]) & (c["z1"] <= W)][::6]
        wx = np.interp(zs, c["z1"], wd["x"])
    sv = c.get("survey")
    sandy = c["sand"] > 0.3
    onward = None if lay.get("compose") in ("tinfou", "cape") else road_onward(c)
    roads = group(ways["roads"], "highway")
    if onward is not None:
        roads.append({"osmWay": max(ways["roads"], key=lambda w: len(w["xz"]))["id"], "kind": "tertiary", "ref": "Ma-2210", "measured": False,
                      "note": "The road's real course carried on past the measured ground, over drawn hills, to the wadi. A line "
                              "only: no bench is cut and extra.png does not mark it. Keep it or drop it.", "points": line(onward)})

    def world(x, z, y):
        X, Z = to_world(lay, x, z)
        return [round(X, 2), round(y, 2), round(Z, 2)]

    if alone:
        x0t, z0t = lay["inT"]
        alone_what = (f"Cap de Formentor alone, in the sea: the measured cape from a straight cut through the hill (t's slab x {x0t:.0f}) "
                      f"to the tip, {L - xc:.0f} m, the sea about {lay['sea']:.0f} m round its other three sides. Nothing is drawn on land. "
                      "See standIns.")
        alone_comp = {
            "kind": "cape", "capeMeasuredFromX": xc,
            "seaBeyondCape": {k: round(v, 1) for k, v in c["margins"].items() if k in ("front", "back", "tip")},
            "slabInT": {"x0": x0t, "z0": z0t, "says": "this slab's origin in layout t's slab metres: t's x = x + x0, t's z = z + z0 "
                                                      "(the same bearings and engine edges; the world origin is this slab's centre)"},
            "cut": c["cut"], "bed": c["bedInfo"],
        }
    doc = {
        "island": "sand-to-sea", "layout": c["id"], "name": lay["name"],
        "what": alone_what if alone else (f"A composed slab, not a map: the real Tinfou dune patch at its true size, his Atlas valley in terraces down to a cove, and "
                 f"eroded hills, drawn against the last {L - xc:.0f} m of Cap de Formentor, which is measured and unwarped. See standIns."
                 if lay.get("compose") == "tinfou" else
                 f"A composed slab, not a map: a dune field, a wadi and eroded foothills drawn against the last "
                 f"{L - xc:.0f} m of Cap de Formentor, which is measured and unwarped. See standIns."),
        "size": {"L": L, "W": W, "unit": "metres"},
        "axes": {"x": "along the arc from the dune end (0) to the sea end (L); true bearing 45",
                 "y": "up; metres above the sea (the seabed is negative)",
                 "z": "from the front edge (0) to the back (W); true bearing 315",
                 "handedness": "left-handed as written; every position and vector in this file is in these slab axes unless it sits under `engine`"},
        "northBearingOfX": X_BEARING,
        "north": [round(v, 5) for v in slab_vector(0.0)],
        "grid": files,
        "engine": {
            **eng,
            "sunDunesToSun": [round(v, 5) for v in vec_world(lay, rec["sun"]["dunes"]["toSun"])],
            "windDunesToward": [round(v, 5) for v in vec_world(lay, rec["wind"]["dunes"]["toward"])],
            "windFormentorToward": [round(v, 5) for v in vec_world(lay, rec["wind"]["formentor"]["toward"])],
            "lighthouse": world(lh["x"], lh["z"], lhy), "vantage": world(fr.xv, fr.zv, vy), "summit": world(sx, sz, sy),
        },
        "heightRange": {"min": round(float(h.min()), 2), "max": round(float(h.max()), 2)},
        "seaLevel": 0,
        **({"surveySea": {"m": sv["sea"], "says": "the survey's own open water (the median of its returns over the sea more than 40 m "
                                                 "from land), in the survey's heights: the measured ground is the survey less this, so y = 0 "
                                                 "is that water. Heights under lighthouse.survey, and lighthouse-plan.json's, are the survey's "
                                                 "own: take this off them for y. (Before October 8, 16:30 the survey was read as metres above "
                                                 "the sea: 0.)"}}
           if sv and "sea" in sv else {}),
        "sun": rec["sun"], "wind": rec["wind"],
        "lighthouse": {"x": round(lh["x"], 2), "z": round(lh["z"], 2), "groundY": round(lhy, 2), "lat": lh["lat"], "lon": lh["lon"],
                       **({"seatedOnHeightfield": c["seat"]} if c.get("seat") else {}),
                       "name": lh["tags"].get("name"), "osmNode": lh["id"], "osmTags": seamark,
                       "note": "x, z are OpenStreetMap's node, as mapped (not moved by the ways' registration). No tower "
                               "dimensions are given there. seamark:light:1:height is the light's height above the sea, as charted.",
                       **({"survey": {**sv["lighthouse"], **survey_tower(sv["lighthouse"], fr, lay)}} if sv else {})},
        "vantage": {"x": round(fr.xv, 2), "z": round(fr.zv, 2), "groundY": round(vy, 2), "lat": VANTAGE["lat"], "lon": VANTAGE["lon"],
                    "source": VANTAGE["source"],
                    "summit": {"x": round(sx, 2), "z": round(sz, 2), "groundY": round(sy, 2),
                               "metresFromFix": round(math.hypot(sx - fr.xv, sz - fr.zv), 1),
                               "note": "the highest ground within 25 m of the GPS fix" + (
                                   "; it lies on the rim of that circle: the ground is still rising there, toward hilltop" if math.hypot(sx - fr.xv, sz - fr.zv) > 23.5 else "")},
                    "hilltop": top,
                    "toLighthouse": {"trueBearing": round(bearing, 1), "distance": round(math.hypot(dx, dz), 1),
                                     "direction": [round(dx / math.hypot(dx, dz), 5), 0, round(dz / math.hypot(dx, dz), 5)],
                                     "lighthouseGroundBelowVantage": round(vy - lhy, 2)},
                    **({"osmViewpoint": {"osmNode": vp["id"], "metresAway": round(math.hypot(vp["x"] - fr.xv, vp["z"] - fr.zv), 1)}} if vp else {})},
        "composition": alone_comp if alone else {
            "capeMeasuredFromX": xc, "seaBeyondCape": {k: (round(v, 1) if v is not None else None) for k, v in c["margins"].items()},
            **({"erg": c["erg"], "hillsRelief": c["relief"], "judging": {"x": c["erg"]["judging"][0], "z": c["erg"]["judging"][1],
                                             "note": "the lab's ?view=dunes default: down the wind of the big dune's brink, on the low domes"}}
               if tinfou else {}),
            "duneField": {"toX": round(c["field_edge"], 1), "baseY": (c["erg"]["hamadaY"] if tinfou else list(PLATEAU)), "reposeDeg": REPOSE_DEG,
                          "thickestSand": round(float(c["sand"].max()), 1),
                          "highestCrestY": round(float(h[sandy].max()), 1) if sandy.any() else None,
                          "dunes": [{"x": round(d["x"], 1), "z": round(d["z"], 1), "width": round(d["w"], 1), "height": round(d.get("stands", d["H"]), 1)}
                                    for d in sorted(c["dunes"], key=lambda d: -d["H"])]},
            "wadi": {"bedWidthRange": [round(2 * float(wd["half"].min()), 1), round(2 * float(wd["half"].max()), 1)],
                     "braidAtZ": (None if tinfou else round(wd["braid_z"], 1)),
                     **({"says": "the valley's floor in terraces (bedWidth is the floor's width) and its stream"} if tinfou else {}),
                     "centreline": [[round(float(a), 1), round(float(b), 1), round(float(sample_h(h, a, b)), 2), round(2 * float(np.interp(b, c["z1"], wd["half"])), 1)]
                                    for a, b in zip(wx, zs)],
                     "centrelineColumns": ["x", "z", "bedY", "bedWidth"]},
            "coveHead": list(lay["valley"][0]) if tinfou else [lay["wash"][-1][0], lay["wash"][-1][1]],
            **({"bed": c["bedInfo"]} if c.get("bedInfo") else {}),
        },
        "roads": roads, "paths": group(ways["paths"], "highway"),
        "walls": group(ways["walls"], "barrier"), "cliffs": group(ways["cliffs"], "natural"),
        "buildings": buildings, "viewpoints": viewpoints,
        "coastline": coast_lines(halve(c["land"].astype(np.float32)) > 0.5, CELL),
        "standIns": stand_ins(c, manifest, xc, sv, tinfou),
        "sources": sources(manifest, rec, sv, tinfou),
    }
    return doc


def survey_tower(f, fr, lay):
    """The surveyed tower's place in slab metres and in the engine's world."""
    x, z = fr.to_slab(f["towerLatLon"][0], f["towerLatLon"][1])
    X, Z = to_world(lay, x, z)
    return {"towerX": round(x, 2), "towerZ": round(z, 2), "towerWorld": [round(X, 2), f["towerTopY"], round(Z, 2)]}


def stand_ins(c, manifest, xc, sv, tinfou):
    if sv:
        sh = sv["shift"]
        measured = (f"Measured: the ground at x >= {xc:.0f}: PNOA-LiDAR's 2024 bare-earth model at 0.5 m (MDT50CM, float metres, no "
                    "dequantising), read through the slab's frame by a cubic B-spline, true to scale, rotated, no vertical exaggeration. "
                    f"Land is the survey's ground over {2.4} m or rough; the water's own returns (0.9 to 2.1 m) are sea. Every road, path, "
                    f"wall, cliff line and building on it is OpenStreetMap's, moved {sh[0]:+.1f} m east and {sh[1]:+.1f} m north onto the "
                    "survey's road bench (the lighthouse's node is not moved). canopy.png is the surface model less the bare earth.")
        from .island_sand_to_sea_seabed import standin
        shore = standin()
        roads = "The road and buildings are marked in extra.png only; the ground under them is the survey's (its road bench and the bare earth under the buildings)."
        missing = "Not in this data: wind ripples (a tiling material detail), the lighthouse's tower (lighthouse.ts), the plants as objects (canopy.png has their heights)."
    else:
        measured = (f"Measured: the ground at x >= {xc:.0f} (IGN MDT05, 5 m, whole metres dequantised to within {manifest['dem'].get('dequantised_within_m', 0.5)} m, "
                    "resampled by a cubic spline, rotated, no vertical exaggeration), and every road, path, wall, cliff line and building on it, from OpenStreetMap.")
        shore = ("Drawn: the whole seabed (a function of the distance to the shore, steep under cliffs, shallow off the beach), the shore's last 3 m "
                 "and the rounding of the DEM's 5 m coast steps.")
        roads = (("Drawn from measured lines: the road's bench (6 m wide, level across, the DEM's heights along the OpenStreetMap centreline smoothed "
                  "over 24 m) and level pads under the buildings.") if c["bench"] else "The road and buildings are marked in extra.png only; the ground under them is the DEM's.")
        missing = "Not in this data: wind ripples (a tiling material detail), rock relief finer than the DEM's 5 m, the lighthouse tower."
    if c["lay"].get("compose") == "cape":
        drawn = ("Drawn: nothing on land. The cape is cut straight across at x = 0, through the hill; the island's skirt shows "
                 "the section there. The sea stands about " f"{c['lay']['sea']:.0f} m round the cape's other three sides "
                 "(the slab's edges are open sea).")
    elif tinfou:
        e = c["erg"]
        drawn = ("Drawn: everything at smaller x. The erg: the real Tinfou patch's outline (traced from Sentinel-2 of 2 April 2025) at its true "
                 f"size and bearing about his fix; ridges at the spacing and trend measured inside it ({e['ridges']['wavelength']} m, crests "
                 f"{e['ridges']['crestTrend']} degrees), their positions drawn, as linked crescents whose lees face down the recorded wind "
                 f"({e['ridgeField']['obliqueDeg']} degrees oblique to the measured ridges' normal), their forms after his frames: rounded backs "
                 "with swells and hollows, rounded brinks over broad lee aprons (steepest " f"{e['ridgeField']['leeDeg'][0]:.0f} to "
                 f"{e['ridgeField']['leeDeg'][1]:.0f} degrees); the bigger dune of the Copernicus 30 m model where it stands, 15 m, at repose on "
                 "its upper slip face only; low domes round the judging vantage. The hamada, flat; the valley of his Atlas frame with "
                 f"{e['terraces']} terraces and a stream down to a cove and its beach; the east hills, an apron to the cape's shoulder cut by a "
                 "graded drainage, crossed by rock ribs; the measured ground faded in under them over the last 100 m or so.")
    else:
        drawn = ("Drawn: everything at smaller x. The dunes (low rounded barchanoid ridges thrown across the modelled wind, their lees soft shoulders under the angle of repose), "
                 "the wadi and its fan, the cove and its beach, the back bay, and the foothills: an apron from the wadi to the cape's shoulder, cut by a "
                 "graded drainage with 36 degree ravine walls, crossed by three dipping rock ribs; the measured ground is faded in under them over the "
                 "last 100 m or so before the cape.")
    return [measured, drawn, shore, roads, missing]


def sources(manifest, rec, sv, tinfou):
    from . import island_sand_to_sea_cape as C
    out = []
    if sv:
        out.append({"name": C.SURVEY["dataset"] + ", flown " + C.SURVEY["flown"], "url": C.SURVEY["source"], "licence": C.SURVEY["licence"],
                    "licenceUrl": C.SURVEY["licence_url"], "notice": C.SURVEY["notice"], "grid": C.SURVEY["grid"],
                    "files": ["pipeline/terrain_cache/island-sand-to-sea/" + C.MDT.format(k) for k in C.SHEETS]
                    + ["pipeline/terrain_cache/island-sand-to-sea/" + C.MDS.format(k) for k in C.SHEETS],
                    "osmShiftM": list(sv["shift"]), "osmShiftCheck": sv["shiftInfo"]})
        from .island_sand_to_sea_seabed import sources as bed_sources
        out.extend(bed_sources())
        out.append({"name": C.EMODNET["dataset"] + " (sampled, not used: see standIns)", "url": C.EMODNET["url"],
                    "licence": C.EMODNET["licence"], "file": "pipeline/terrain_cache/island-sand-to-sea/" + C.EMODNET["file"]})
    out.append({"name": manifest["dem"]["dataset"] + (" (outside the 50 cm window only)" if sv else ""), "url": manifest["dem"]["url"],
                "licence": manifest["dem"]["licence"], "licenceUrl": manifest["dem"]["licence_url"], "notice": manifest["dem"]["notice"],
                "fetched": manifest["dem"]["fetched_at"], "sha256": manifest["dem"]["sha256"],
                "file": "pipeline/terrain_cache/island-sand-to-sea/" + manifest["dem"]["file"]})
    out.append({"name": "OpenStreetMap, through the Overpass API", "url": manifest["osm"]["endpoint"], "query": manifest["osm"]["query"],
                "licence": manifest["osm"]["licence"], "licenceUrl": manifest["osm"]["licence_url"], "notice": manifest["osm"]["notice"],
                "fetched": manifest["osm"]["fetched_at"], "osmBase": manifest["osm"]["timestamp_osm_base"], "sha256": manifest["osm"]["sha256"],
                "file": "pipeline/terrain_cache/island-sand-to-sea/" + manifest["osm"]["file"]})
    if tinfou:
        from . import island_sand_to_sea_tinfou as T
        out.append({"name": T.S2["dataset"], "url": T.S2["url"], "licence": T.S2["licence"],
                    "file": "pipeline/terrain_cache/island-sand-to-sea/" + T.S2_FILE})
        out.append({"name": T.GLO30["dataset"] + " (the bigger dune's place and height, read once)", "url": T.GLO30["url"],
                    "licence": T.GLO30["licence"], "file": "pipeline/terrain_cache/island-sand-to-sea/" + T.GLO30_FILE})
    out.append({"name": "Wind at the dunes: " + rec["wind"]["dunes"]["source"], "url": rec["wind"]["dunes"]["url"],
                "licence": rec["wind"]["dunes"]["licence"], "fetched": rec["wind"]["dunes"]["fetched"],
                "sha256": sha256_file(ROOM / "_sand-wind.json"), "file": "site/src/pages/photography/sand-to-sea/_sand-wind.json"})
    out.append({"name": "Wind at Formentor: " + rec["wind"]["formentor"]["source"], "url": rec["wind"]["formentor"]["url"],
                "licence": rec["wind"]["formentor"]["licence"], "fetched": rec["wind"]["formentor"]["fetched"],
                "sha256": sha256_file(ROOM / "_records.ts"), "file": "site/src/pages/photography/sand-to-sea/_records.ts (FORMENTOR_HOUR)"})
    out.append({"name": "The vantage: " + VANTAGE["source"], "licence": "Jack Riddle's own photograph"})
    return out


CAPE_WINDOW_MARGIN = 30.0  # metres of sea kept round the cape's land in its detail window (the surf's foot)
CAPE_WINDOW_NEAR = 900.0   # the camera within this of the orbit's centre, on the cape, and the window is fetched


def despike(h, tol=1.5, passes=4):
    """The fine ground with its combs taken out: on the sheer faces the survey, read through its cubic B-spline at the
    slab's turned grid, rings between the cliff's top and its foot from one 0.5 m sample to the next (0, 71, 15, 24,
    66 m down a diagonal on the north face), which the 2 m low-pass averaged into a slope and a 0.5 m mesh draws as
    needles. A sample more than `tol` metres off the median of its 5 x 5 takes that median, `passes` times (a cliff's
    lip and foot, a wall's step and a planar slope are their own median and stay). About 3% of the cape's land moves."""
    g = h.astype(np.float32)
    for _ in range(passes):
        med = cv2.medianBlur(g, 5)
        g = np.where(np.abs(g - med) > tol, med, g)
    return g


NEEDLE_AREA = 9            # samples (0.25 m2 each): a peak narrower than this goes


def deneedle(h, area=NEEDLE_AREA):
    """The fine ground with its needles taken out: every peak whose top is fewer than `area` samples (8-connected)
    above the level where it meets ground of that extent is cut to that level (an area opening: a max-tree over the
    heights, skimage.morphology.area_opening). The despike leaves anything within 1.5 m of its 5 x 5 median, and at
    the top of the sheer faces the survey stands one or two samples 0.3 to 1.5 m over the lip (its combs: the raw
    sheet reads the top and the foot of a face in alternate columns, 135 and 104 m a sample apart above the hairpins),
    which the engine draws as a cone a metre wide: against the sky, a row of needles along every brink (the skyline
    above the hairpins at 100 to 300 m, s2s-rock-2). A crag or a stack wider than about 1.5 m keeps its height down
    to where it is that wide, a cliff's lip is its plateau's edge and stays, a slope or a ledge has higher ground
    beside it and is not a peak; about 0.5% of the cape's land moves by more than 0.1 m."""
    from skimage.morphology import area_opening
    if area <= 1:
        return h.astype(np.float32)
    return area_opening(h.astype(np.float32), area_threshold=area, connectivity=2).astype(np.float32)


def write_cape_heights(c, h, lay, out, log=print):
    """The measured cape's own relief at the survey's 0.5 m, as the engine's detail window (types.ts `detail`,
    cdlod.ts): cape-heights.bin (uint16 little-endian, the engine's order: row 0 the window's -z edge in the world,
    column 0 its -x edge) and cape-heights.json (name, rect in world metres, near, and the heights' meta, as the lab's
    ?detail=<url> reads it). The fine composed ground, not low-passed but despiked, over the cape script's rectangle
    (island_sand_to_sea_cape.cape_rect) cut to its land and CAPE_WINDOW_MARGIN, with the lighthouse's terraces
    seated on it as on the 2 m ground. The window's metres are the heights file's (the engine takes the same datum off)."""
    from .island_sand_to_sea_cape import cape_rect, seat_complex, PLAN
    x0, x1, z0, z1 = cape_rect(lay)
    fine = deneedle(despike(h.astype(np.float32)))
    if c.get("seat") is not None and PLAN.is_file():
        node = next(n for n in c["ways"]["nodes"] if n["id"] == LIGHTHOUSE_NODE)
        seat_complex(fine, FINE, node["x"], node["z"], sea=c["survey"].get("sea", 0.0), log=lambda *_: None)
    if c.get("roadChains"):
        # (the terraces' seat lifts the ground toward their walls' feet: none of it over the road; and keeps it down to
        # their feet, where on the way into the car park the road's fill is laid again)
        from .island_sand_to_sea_road import envelope
        envelope(fine, FINE, 0.0, 0.0, c["roadChains"], fill="refill", log=log)
    i0, i1 = int(round(x0 / FINE)), int(round(x1 / FINE))
    land = fine[:, i0:i1 + 1] > -1.0
    rows, cols = np.flatnonzero(land.any(1)), np.flatnonzero(land.any(0))
    if rows.size == 0:
        return None
    # cut to the land and its margin, on a 2 m step so the window's samples lie on the heights file's
    za = max(z0, math.floor((rows[0] * FINE - CAPE_WINDOW_MARGIN) / 2) * 2)
    zb = min(z1, math.ceil((rows[-1] * FINE + CAPE_WINDOW_MARGIN) / 2) * 2)
    x1 = min(x1, math.ceil((x0 + cols[-1] * FINE + CAPE_WINDOW_MARGIN) / 2) * 2)
    i1 = int(round(x1 / FINE))
    sub = fine[int(round(za / FINE)):int(round(zb / FINE)) + 1, i0:i1 + 1]
    L, W = lay["L"], lay["W"]
    if lay["engine"]["far"] == "z = W":
        e = sub[::-1, :]
        rect = [x0 - L / 2, W / 2 - zb, x1 - L / 2, W / 2 - za]
    else:
        e = sub[::-1, ::-1].T
        rect = [W / 2 - zb, L / 2 - x1, W / 2 - za, L / 2 - x0]
    lo, hi = float(e.min()), float(e.max())
    q = np.ascontiguousarray(np.round((e - lo) / (hi - lo) * 65535)).astype("<u2")
    _atomic_write_bytes(out / "cape-heights.bin", q.tobytes())
    doc = {
        "$comment": "Written by pipeline/island_sand_to_sea.py (write_cape_heights); do not edit by hand.",
        "name": f"sand-to-sea/{c['id']}/cape", "rect": [round(float(v), 3) for v in rect], "near": CAPE_WINDOW_NEAR,
        "meta": {"width": int(e.shape[1]), "height": int(e.shape[0]), "size_m": [round(float(rect[2] - rect[0]), 3), round(float(rect[3] - rect[1]), 3)],
                 "min_m": round(lo, 3), "max_m": round(hi, 3), "sea_level_m": 0},
        "slabRect": {"x0": x0, "x1": x1, "z0": za, "z1": zb, "cell": FINE},
        "says": "the measured cape at the survey's 0.5 m (the composed ground before its 2 m low-pass), the lighthouse's terraces "
                "seated; the engine's detail window over the heights file (def.ts lays it; ?relief=0 leaves it out)",
        "encoding": "uint16-le; metres = min_m + value / 65535 * (max_m - min_m), the heights file's metres",
        "order": "the engine's: row 0 is the window's -z edge in the world, column 0 its -x edge; samples on the rect's edges",
        "bin_sha256": sha256_bytes(q.tobytes()),
    }
    _atomic_write_bytes(out / "cape-heights.json", _json_bytes(doc))
    log(f"{c['id']}: the cape's detail window {e.shape[1]} x {e.shape[0]} at {FINE} m over slab x {x0:.0f} to {x1:.0f}, z {za:.0f} to {zb:.0f}")
    return doc


def write_layout(c, rec, manifest, out, log=print):
    """One layout's folder: the engine's heights.bin and heights.json, meta.json, masks.png, extra.png, normal.png."""
    lid, h, lay = c["id"], c["h"], c["lay"]
    out = out / lid
    out.mkdir(parents=True, exist_ok=True)
    # the engine's heightfield: 2 m, uint16, row 0 the far edge, column 0 the left edge
    h2 = quarter(h)
    # the lighthouse's terraces seated on it (their walls meet the ground: island_sand_to_sea_cape.seat_complex)
    from .island_sand_to_sea_cape import PLAN, seat_complex
    c["seat"] = None
    if c.get("survey") and PLAN.is_file():
        node = next(n for n in c["ways"]["nodes"] if n["id"] == LIGHTHOUSE_NODE)
        c["seat"] = seat_complex(h2, 4 * FINE, node["x"], node["z"], sea=c["survey"].get("sea", 0.0), log=log)
    if c.get("roadChains"):
        # nothing of the 2 m ground over the road (its low-pass rounds a cut's foot into the asphalt; the engine draws
        # it past the window and its shadow map from it): held under the surface to a metre past the shoulder
        from .island_sand_to_sea_road import envelope
        envelope(h2, 4 * FINE, 0.0, 0.0, c["roadChains"], fill="refill", extra=1.0, depth=0.1, log=log)
    e = h2[::-1, :] if lay["engine"]["far"] == "z = W" else h2[::-1, ::-1].T
    lo, hi = float(e.min()), float(e.max())
    q = np.ascontiguousarray(np.round((e - lo) / (hi - lo) * 65535)).astype("<u2")
    _atomic_write_bytes(out / "heights.bin", q.tobytes())
    size = [lay["L"], lay["W"]] if lay["engine"]["far"] == "z = W" else [lay["W"], lay["L"]]
    cx, cz = to_world(lay, 0, 0)
    eng = {
        "upBearingDeg": lay["engine"]["up_bearing_deg"], "farEdge": lay["engine"]["far"], "leftEdge": lay["engine"]["left"],
        "sizeM": size,
        "worldFromSlab": ("X = x - L / 2, Y = y, Z = W / 2 - z" if lay["engine"]["far"] == "z = W" else "X = W / 2 - z, Y = y, Z = L / 2 - x"),
        "vectorFromSlab": ("(vx, vy, -vz)" if lay["engine"]["far"] == "z = W" else "(-vz, vy, -vx)"),
        "slabOriginInWorld": [round(cx, 2), 0, round(cz, 2)],
    }
    heights = {
        "$comment": "Written by pipeline/island_sand_to_sea.py; do not edit by hand.",
        "name": f"sand-to-sea/{lid}", "says": lay["name"],
        "width": int(e.shape[1]), "height": int(e.shape[0]), "size_m": size, "cell_m": [4 * FINE, 4 * FINE],
        "encoding": "uint16-le", "min_m": round(lo, 3), "max_m": round(hi, 3), "sea_level_m": 0,
        "up_bearing_deg": lay["engine"]["up_bearing_deg"],
        "centre": {"lat": DUNES["lat"], "lon": DUNES["lon"]},
        "centre_says": "the dunes' fix, where the slab's sun is computed; the slab is composed, so it has no one place on the ground",
        "layout": "row 0 is the far edge (-z, facing up_bearing_deg); column 0 is the left edge (-x); samples on the border",
        "far_edge": lay["engine"]["far"], "left_edge": lay["engine"]["left"],
        "from": "the 0.5 m composed ground, low-passed by a tent four fine cells wide and sampled every 2 m (meta.json; the fine relief is in normal.png)",
        "bin_sha256": sha256_bytes(q.tobytes()),
    }
    _atomic_write_bytes(out / "heights.json", _json_bytes(heights))
    masks = np.stack([halve(c["m_sand"]), halve(c["veg"]), halve(c["wet"])], -1)
    Image.fromarray(np.round(np.clip(masks, 0, 1) * 255).astype(np.uint8), "RGB").save(out / "masks.png", optimize=True)
    aux = np.stack([halve(c["road"]), halve(c["built"].astype(np.float32)), halve(c["rock"])], -1)
    Image.fromarray(np.round(np.clip(aux, 0, 1) * 255).astype(np.uint8), "RGB").save(out / "extra.png", optimize=True)
    n = normal_map(h, FINE)
    Image.fromarray(np.round((n * 0.5 + 0.5) * 255).astype(np.uint8), "RGB").save(out / "normal.png", compress_level=9)
    # the canopy's height over the bare earth on the measured cape (0.1 m steps to 25.5 m), for the pines and scrub
    canopy = c.get("canopy")
    if canopy is not None:
        Image.fromarray(np.clip(np.round(canopy / 0.1), 0, 255).astype(np.uint8), "L").save(out / "canopy.png", optimize=True)
    if c.get("fields") is not None:
        Image.fromarray(np.round(np.clip(np.stack([halve(c["fields"][..., k]) for k in range(3)], -1), 0, 1) * 255).astype(np.uint8),
                        "RGB").save(out / "fields.png", optimize=True)
    # which way the ripples lie (layout t: island_sand_to_sea_ripple_dir.py; sand.ts lays his ripples along it)
    ripple = None
    if c.get("rippleDir") is not None:
        from .island_sand_to_sea_ripple_dir import CELL as RIPPLE_CELL, sheet as ripple_sheet
        ripple = ripple_sheet(*c["rippleDir"], FINE, lay["engine"]["far"])
        Image.fromarray(ripple, "RGB").save(out / "ripple-dir.png", optimize=True)
    nz1, nx1 = masks.shape[:2]
    order = "row j is z = j * cell from the front edge (image row 0 is z = 0); column i is x = i * cell; the first and last samples sit on the slab's edges"
    files = {
        "heights": {"file": "heights.bin", "meta": "heights.json", "nx": int(e.shape[1]), "nz": int(e.shape[0]), "cell": 4 * FINE,
                    "dtype": "uint16 little-endian; metres = min_m + value / 65535 * (max_m - min_m)",
                    "order": "the engine's: row 0 is the far edge (" + lay["engine"]["far"] + "), column 0 the left edge (" + lay["engine"]["left"] + "); samples on the border"},
        "masks": {"file": "masks.png", "nx": nx1, "nz": nz1, "cell": CELL, "order": order,
                  "channels": {"R": "loose sand: dunes, sheets, tongues, ramps, the cove's beach", "G": "vegetation density",
                               "B": "wetness: the wadi's braided threads (about 0.6), the wet beach, the sea (1)"}},
        "aux": {"file": "extra.png", "nx": nx1, "nz": nz1, "cell": CELL, "order": order,
                "channels": {"R": "road (the measured stretch)", "G": "building footprints",
                             "B": "the cape's rock: the weight of the measured ground (1 on the cape, 0 about 100 m into the foothills)"}},
        "normal": {"file": "normal.png", "nx": h.shape[1], "nz": h.shape[0], "cell": FINE, "order": order,
                   "encoding": "RGB = (n * 0.5 + 0.5) * 255, n the ground's unit normal in slab axes (x, y up, z); "
                               "in the engine's world it is " + eng["vectorFromSlab"]},
        **({"canopy": {"file": "canopy.png", "nx": h.shape[1], "nz": h.shape[0], "cell": FINE, "order": order,
                       "encoding": "grey 8-bit: metres of canopy over the bare earth = value * 0.1 (to 25.5 m); the 50 cm surface model "
                                   "less the bare-earth model, on the measured cape's land only (0 elsewhere)",
                       "classes": {"trees": "over about 1.5 m", "shrubs": "0.3 to 1.5 m"}, "readBy": "nothing yet (the pines and scrub task)"}}
           if canopy is not None else {}),
        **({"fields": {"file": "fields.png", "nx": nx1, "nz": nz1, "cell": CELL, "order": order,
                       "channels": {"R": "the valley's irrigated terrace fields", "G": "the terrace risers' line (stone walls)",
                                    "B": "the stream's channel"}, "readBy": "nothing yet (the materials task)"}}
           if c.get("fields") is not None else {}),
        **({"rippleDir": {"file": "ripple-dir.png", "nx": int(ripple.shape[1]), "nz": int(ripple.shape[0]), "cell": RIPPLE_CELL, "order": order,
                          "channels": {"R": "the ripples' downwind direction, the engine's world x, as v * 0.5 + 0.5",
                                       "G": "the same, the engine's world z", "B": "how far it is turned from the record (255: 90 degrees or more)"},
                          "says": "the record's wind steered by the dunes: toward the fall line up a windward back, along a lee "
                                  "(pipeline/island_sand_to_sea_ripple_dir.py)", "readBy": "sand.ts (the ripples' turn at each vertex)"}}
           if ripple is not None else {}),
    }
    doc = describe(c, rec, manifest, files, eng)
    _atomic_write_bytes(out / "meta.json", _json_bytes(doc))
    if c.get("roadDoc"):
        _atomic_write_bytes(out / "road.json", json.dumps(c["roadDoc"], separators=(",", ":")).encode())
    if c.get("survey"):
        write_cape_heights(c, h, lay, out, log=log)
    for name in ("heights.bin", "heights.json", "meta.json", "masks.png", "extra.png", "normal.png", "canopy.png", "fields.png", "ripple-dir.png",
                 "cape-heights.bin", "cape-heights.json", "road.json"):
        f = out / name
        if not f.is_file():
            continue
        log(f"{lid}: wrote {f.relative_to(paths.REPO_ROOT) if f.is_relative_to(paths.REPO_ROOT) else f} {f.stat().st_size / 1e6:.2f} MB")
        if f.stat().st_size > 8e6:
            raise IslandError(f"{f} is over 8 MB")
    return doc


# --- previews (offline images to look at; nothing the site reads) ---------------------------


SAND_RGB = np.array([222, 176, 112], np.float32)
BARE_RGB = np.array([172, 150, 122], np.float32)
ROCK_RGB = np.array([160, 152, 142], np.float32)
VEG_RGB = np.array([86, 100, 58], np.float32)
WET_RGB = np.array([128, 108, 86], np.float32)
BED_RGB = np.array([200, 186, 160], np.float32)
VOID = np.array([13, 15, 20], np.float32)


def cast_shadow(h, cell, to_sun, step=1.5):
    """How deep under the sun's edge each cell lies, by marching the ground toward the sun; 0 lit, 1 shadowed."""
    sx, sy, sz = to_sun
    hor = math.hypot(sx, sz)
    tan_el = sy / hor
    ux, uz = sx / hor, sz / hor
    reach = (float(h.max()) - float(h.min())) / tan_el
    top = np.full(h.shape, -1e5, np.float32)
    t = step
    while t < reach:
        m = np.float32([[1, 0, t * ux / cell], [0, 1, t * uz / cell]])
        hs = cv2.warpAffine(h, m, (h.shape[1], h.shape[0]), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP,
                            borderMode=cv2.BORDER_CONSTANT, borderValue=-1e5)
        np.maximum(top, hs - t * tan_el, out=top)
        t += step * (1 if t < 60 else 2)
    return smoothstep(0.0, 0.8, top - h)


def colour(c, h, cell, to_sun, sub):
    """Lit colour of the ground on a grid (sub = fine samples per cell), and the sea drawn over its bed."""
    pick = (lambda a: a[::sub, ::sub])
    sand, veg, wet, rock = pick(c["m_sand"]), pick(c["veg"]), pick(c["wet"]), pick(c["rock"])
    base = BARE_RGB + (ROCK_RGB - BARE_RGB) * rock[..., None]
    base = base + (SAND_RGB - base) * sand[..., None]
    base = base + (VEG_RGB - base) * (veg[..., None] * 0.85)
    land = h > 0
    base = base + (BED_RGB * 0.9 - base) * (pick(c["bed"])[..., None] * 0.8)
    base = base + (WET_RGB - base) * (np.where(land, wet, 0)[..., None] * 0.8)
    road = pick(c["road"])
    base = base + (np.array([70, 70, 74], np.float32) - base) * road[..., None]
    base = np.where((pick(c["built"]) > 0)[..., None], np.array([236, 232, 220], np.float32), base)
    n = normal_map(h, cell)
    lam = np.clip(n[..., 0] * to_sun[0] + n[..., 1] * to_sun[1] + n[..., 2] * to_sun[2], 0, 1)
    sh = cast_shadow(h, cell, to_sun)
    light = 0.36 + 0.2 * n[..., 1] + 0.78 * lam * (1 - sh)
    rgb = base * light[..., None]
    depth = np.clip(-h, 0, 60)
    water = np.stack([18 + 70 * np.exp(-depth / 5), 62 + 110 * np.exp(-depth / 9), 104 + 80 * np.exp(-depth / 16)], -1)
    seabed = BED_RGB * (0.5 + 0.5 * lam)[..., None]
    sea = water * 0.86 + seabed * 0.14 * np.exp(-depth / 4)[..., None]
    return np.where(land[..., None], rgb, sea).astype(np.float32), sh


def label(img, text, xy, colour_=(255, 255, 255), scale=0.6, thick=1):
    cv2.putText(img, text, (int(xy[0]), int(xy[1])), cv2.FONT_HERSHEY_SIMPLEX, scale, (0, 0, 0), thick + 2, cv2.LINE_AA)
    cv2.putText(img, text, (int(xy[0]), int(xy[1])), cv2.FONT_HERSHEY_SIMPLEX, scale, colour_, thick, cv2.LINE_AA)


def preview_plan(c, rec, path, width=2400):
    h = np.ascontiguousarray(c["h"][::2, ::2])
    to_sun = rec["sun"]["dunes"]["toSun"]
    rgb, _ = colour(c, h, CELL, to_sun, 2)
    lay, fr = c["lay"], c["frame"]
    s = width / lay["L"]
    img = cv2.resize(rgb[::-1], (width, int(round(lay["W"] * s))), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
    img = np.clip(img, 0, 255).astype(np.uint8).copy()
    H = img.shape[0]

    def P(x, z):
        return int(round(x * s)), int(round(H - 1 - z * s))

    for wy in c["ways"]["roads"]:
        for q in runs_inside(wy["xz"], c["xc"], lay["L"], lay["W"]):
            cv2.polylines(img, [np.array([P(a, b) for a, b in q[::4]], np.int32)], False, (255, 214, 120), 1, cv2.LINE_AA)
    onward = None if c["lay"].get("compose") == "tinfou" else road_onward(c)
    if onward is not None:
        for a, b in onward[::24]:
            cv2.circle(img, P(a, b), 1, (255, 214, 120), -1, cv2.LINE_AA)
    nodes = {n["id"]: n for n in c["ways"]["nodes"]}
    lh = nodes[LIGHTHOUSE_NODE]
    cv2.circle(img, P(lh["x"], lh["z"]), 9, (255, 60, 60), 2, cv2.LINE_AA)
    label(img, "lighthouse", (P(lh["x"], lh["z"])[0] + 14, P(lh["x"], lh["z"])[1] - 8), (255, 190, 190))
    cv2.circle(img, P(fr.xv, fr.zv), 9, (255, 240, 70), 2, cv2.LINE_AA)
    label(img, "vantage", (P(fr.xv, fr.zv)[0] - 34, P(fr.xv, fr.zv)[1] - 16), (255, 245, 150))
    cv2.line(img, P(c["xc"], 0), P(c["xc"], 26), (255, 255, 255), 1)
    cv2.line(img, P(c["xc"], lay["W"]), P(c["xc"], lay["W"] - 26), (255, 255, 255), 1)
    label(img, "measured ground from here", (P(c["xc"], 0)[0] + 8, H - 12), scale=0.5)
    cv2.line(img, P(40, 30), P(240, 30), (255, 255, 255), 2)
    label(img, "200 m", (P(40, 30)[0], P(40, 30)[1] - 8), scale=0.5)
    nv, sv, wv = slab_vector(0.0), to_sun, rec["wind"]["dunes"]["toward"]
    o = np.array([width - 110, 150])
    for vec, name, col_ in ((nv, "N", (255, 255, 255)), (sv, "sun", (255, 226, 130)), (wv, "wind", (150, 215, 255))):
        d2 = np.array([vec[0], -vec[2]]) / math.hypot(vec[0], vec[2]) * 62
        if name == "wind":
            cv2.arrowedLine(img, tuple(int(v) for v in (o - d2 / 2)), tuple(int(v) for v in (o + d2 / 2)), col_, 2, cv2.LINE_AA, tipLength=0.25)
        else:
            cv2.arrowedLine(img, tuple(int(v) for v in o), tuple(int(v) for v in (o + d2)), col_, 2, cv2.LINE_AA, tipLength=0.2)
        label(img, name, tuple(int(v) for v in (o + d2 * 1.18 - np.array([10, -4]))), col_, scale=0.5)
    label(img, f"layout {c['id']}: {lay['name']}, {lay['L']:.0f} x {lay['W']:.0f} m; sun of {rec['sun']['dunes']['utc']} "
               f"(az {rec['sun']['dunes']['azimuth']:.0f}, el {rec['sun']['dunes']['elevation']:.0f}); x to the right, z up the page",
          (width - 1010, 26), scale=0.5)
    Image.fromarray(img).save(path)


def preview_oblique(c, rec, path, crops, az=55.0, pitch=35.0, ppm=2.0, width=2400, plinth=-70.0):
    """An orthographic view from the front-left, the ground drawn back to front with its cut faces."""
    h = c["h"]
    lay = c["lay"]
    L, W = lay["L"], lay["W"]
    to_sun = rec["sun"]["dunes"]["toSun"]
    rgb, _ = colour(c, h, FINE, to_sun, 1)
    a, p = math.radians(az), math.radians(pitch)
    f, r = (math.cos(a), math.sin(a)), (math.sin(a), -math.cos(a))
    corners = [(0, 0), (L, 0), (0, W), (L, W)]
    s_ = [x * r[0] + z * r[1] for x, z in corners]
    d_ = [x * f[0] + z * f[1] for x, z in corners]
    s0, s1, d0, d1 = min(s_), max(s_), min(d_), max(d_)
    dstep = 0.5
    ns, nd = int((s1 - s0) * ppm) + 1, int((d1 - d0) / dstep) + 1
    S, D = np.meshgrid((s0 + np.arange(ns) / ppm).astype(np.float32), (d0 + np.arange(nd) * dstep).astype(np.float32))
    wx, wz = S * r[0] + D * f[0], S * r[1] + D * f[1]
    mx, mz = (wx / FINE).astype(np.float32), (wz / FINE).astype(np.float32)
    valid = (wx >= 0) & (wx <= L) & (wz >= 0) & (wz <= W)
    hv = cv2.remap(h, mx, mz, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    cv_ = cv2.remap(rgb, mx, mz, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    tv = cv2.remap(c["sand"], mx, mz, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    cp, sp = math.cos(p), math.sin(p)
    top = np.maximum(hv, 0)                                   # the sea's surface over its bed
    up_m = top * cp + D * sp
    hi = float((np.where(valid, up_m, -1e9)).max()) + 12
    lo = float(np.where(valid, plinth * cp + D * sp, 1e9).min()) - 12
    hpx = int((hi - lo) * ppm) + 1
    ys = np.round((hi - up_m) * ppm).astype(np.int32)
    img = np.empty((hpx, ns, 3), np.float32)
    img[:] = VOID
    cols = np.arange(ns)
    prev = np.full(ns, -1, np.int64)
    for k in range(nd - 1, -1, -1):
        v = valid[k]
        if not v.any():
            continue
        y1 = ys[k].astype(np.int64)
        y0 = np.where(prev >= 0, np.minimum(prev + 1, y1), y1)
        n = np.where(v, y1 - y0 + 1, 0)
        for t in range(int(n.max())):
            m = n > t
            img[(y0 + t)[m], cols[m]] = cv_[k][m]
        prev = np.where(v, y1, -1)
    # the cut faces: for every column, the nearest ground, drawn down to the plinth
    near = np.argmax(valid, axis=0)
    has = valid.any(axis=0)
    yy = np.arange(hpx)[:, None]
    dn, hn, tn = D[near, cols], hv[near, cols], tv[near, cols]
    world = ((hi - yy / ppm) - dn[None, :] * sp) / cp           # the height each pixel of the face shows
    face_top = np.maximum(hn, 0)
    on_face = has[None, :] & (world <= face_top[None, :]) & (world >= plinth) & (yy > ys[near, cols][None, :])
    left = wx[near, cols] < 1.0
    lit = np.where(left, 0.50 + 0.5 * max(0.0, -to_sun[0]), 0.50 + 0.5 * max(0.0, -to_sun[2]))
    band = 0.9 + 0.1 * np.sin(world / 3.1 + 0.6 * np.sin(world / 11.0))
    face = (np.array([126, 110, 96], np.float32)[None, None, :] * band[..., None])
    face = np.where((world > (hn - tn)[None, :])[..., None] & (tn > 0.05)[None, :, None], SAND_RGB[None, None, :] * 0.88, face)
    face = face * lit[None, :, None]
    water = (world > hn[None, :]) & (hn < 0)[None, :]
    face = np.where(water[..., None], face * 0.25 + np.array([24, 84, 120], np.float32) * 0.75, face)
    img = np.where(on_face[..., None], face, img)
    full = np.clip(img, 0, 255).astype(np.uint8)
    small = cv2.resize(full, (width, int(round(full.shape[0] * width / full.shape[1]))), interpolation=cv2.INTER_AREA)
    Image.fromarray(small).save(path)

    def to_px(x, z, y):
        return int((x * r[0] + z * r[1] - s0) * ppm), int((hi - (y * cp + (x * f[0] + z * f[1]) * sp)) * ppm)

    for name, (x, z, y), (cw, ch) in crops:
        px, py = to_px(x, z, y)
        x0 = int(np.clip(px - cw // 2, 0, max(0, full.shape[1] - cw)))
        y0 = int(np.clip(py - ch // 2, 0, max(0, full.shape[0] - ch)))
        Image.fromarray(full[y0:y0 + ch, x0:x0 + cw]).save(path.with_name(path.stem.replace("oblique", name) + ".png"))


def preview_profile(c, path, width=2400):
    """Sections along x at true scale: the centre line, and the line through the vantage."""
    h, lay, fr = c["h"], c["lay"], c["frame"]
    L, W = lay["L"], lay["W"]
    s = (width - 80) / L
    rows = [("centre line, z = %.0f" % (W / 2), W / 2), ("through the vantage, z = %.0f" % fr.zv, fr.zv)]
    ph = int(330 * s) + 70
    img = Image.new("RGB", (width, ph * len(rows) + 10), (16, 18, 24))
    dr = ImageDraw.Draw(img)
    for k, (name, z) in enumerate(rows):
        j = int(round(z / FINE))
        y, t = h[j], c["sand"][j]
        base = ph * (k + 1) - 20 - int(60 * s)

        def P(x, yy):
            return 40 + x * s, base - yy * s

        xs = c["xf"]
        dr.polygon([P(0, 0), P(L, 0), P(L, -60), P(0, -60)], fill=(22, 60, 92))
        dr.polygon([P(0, -60)] + [P(a, b) for a, b in zip(xs[::2], y[::2])] + [P(L, -60)], fill=(120, 106, 94))
        top, bot = y, y - t
        dr.polygon([P(a, b) for a, b in zip(xs[::2], top[::2])] + [P(a, b) for a, b in zip(xs[::-2], bot[::-2])], fill=(222, 176, 112))
        dr.line([P(a, b) for a, b in zip(xs[::2], y[::2])], fill=(245, 240, 230), width=1)
        dr.line([P(0, 0), P(L, 0)], fill=(90, 150, 190), width=1)
        for gy in (0, 50, 100, 150, 200):
            dr.line([P(0, gy), P(-12 / s, gy)], fill=(200, 200, 200))
            dr.text((4, P(0, gy)[1] - 6), str(gy), fill=(200, 200, 200))
        for gx in range(0, int(L) + 1, 100):
            dr.line([P(gx, -60), P(gx, -60 - 6 / s)], fill=(200, 200, 200))
            dr.text((P(gx, 0)[0] - 10, base + 62 * s + 2), str(gx), fill=(170, 170, 170))
        dr.line([P(c["xc"], -60), P(c["xc"], 240)], fill=(255, 255, 255))
        dr.text((P(c["xc"], 0)[0] + 4, ph * k + 22), "measured from here", fill=(255, 255, 255))
        dr.text((44, ph * k + 6), f"layout {c['id']}: {name}; true scale, metres", fill=(255, 255, 255))
        if abs(z - fr.zv) < 1:
            lhn = {n["id"]: n for n in c["ways"]["nodes"]}[LIGHTHOUSE_NODE]
            for nm, x in (("vantage", fr.xv), ("lighthouse", lhn["x"])):
                yy = float(sample_h(h, x, z))
                dr.line([P(x, yy), P(x, yy + 26)], fill=(255, 220, 90), width=2)
                dr.text((P(x, yy)[0] - 20, P(x, yy + 26)[1] - 12), nm, fill=(255, 220, 90))
    img.save(path)


def previews(c, rec, out, log=print):
    out.mkdir(parents=True, exist_ok=True)
    lid, lay, fr = c["id"], c["lay"], c["frame"]
    preview_plan(c, rec, out / f"{lid}-plan.png")
    lh = {n["id"]: n for n in c["ways"]["nodes"]}[LIGHTHOUSE_NODE]
    big = max(c["dunes"], key=lambda d: d["H"]) if c["dunes"] else {"x": 200, "z": lay["W"] / 2}
    wd = c["wadi"]
    xm = float(np.interp(lay["W"] * 0.5, c["z1"], wd["x"]))
    crops = [("crop-dunes", (big["x"] + 60, big["z"], 70.0), (1500, 1000)),
             ("crop-cape", ((fr.xv + lh["x"]) / 2 + 20, fr.zv - 60, 150.0), (1500, 1000)),
             ("crop-middle", (xm + 150, lay["W"] * 0.5, 60.0), (1500, 1000)),
             ("crop-cove", ((lay["valley"][0] if "valley" in lay else lay["wash"][-1])[0] + 40,
                            (lay["valley"][0] if "valley" in lay else lay["wash"][-1])[1] + 20, 10.0), (1500, 1000))]
    preview_oblique(c, rec, out / f"{lid}-oblique.png", crops, az=lay["view_az"])
    preview_profile(c, out / f"{lid}-profile.png")
    log(f"{lid}: previews in {out}")


# --- CLI ------------------------------------------------------------------------------------


def soften_back_corner(c, log=print):
    """Layout t: the measured cape's back corner at the cut (a spur 85 to 120 m high between the back bay and an inlet,
    its west face standing 30 to 60 m over the drawn hills beside it) read as a fin from the back (the 166 degree side).
    Over the cut's last 90 m by the back bay, the measured ground is capped by a slope of 25 degrees up from the drawn
    hills' height just west of the cut, so the spur's west end runs down into the hills as a ridge; the cap is eased in
    over 40 m across and fades out toward the front by z = W - 180. Nothing else is touched (his hill is 200 m east)."""
    h, xf, zf, xc, W = c["h"], c["xf"], c["zf"], c["xc"], c["lay"]["W"]
    j0 = int(np.searchsorted(zf, W - 200))
    i_w = int(np.searchsorted(xf, xc - 15))
    i0, i1 = int(np.searchsorted(xf, xc - 30)), int(np.searchsorted(xf, xc + 110))
    sub = h[j0:, i0:i1]
    west = cv2.GaussianBlur(h[j0:, i_w - 10:i_w + 1].mean(axis=1, keepdims=True).astype(np.float32), (0, 0), 6.0)
    X = xf[i0:i1][None, :]
    Z = zf[j0:][:, None]
    cap = np.maximum(west, 0.5) + np.maximum(X - (xc - 15), 0) * math.tan(math.radians(25.0))
    wz = smoothstep(W - 180, W - 120, Z) * (1 - smoothstep(xc + 50, xc + 100, X))
    low = np.minimum(sub, cap)
    new = np.where(sub > 0.3, sub + wz * (low - sub), sub)
    new = np.where(sub > 0.3, np.maximum(new, 0.3), new)
    moved = np.abs(new - sub)
    h[j0:, i0:i1] = cv2.GaussianBlur(new.astype(np.float32), (0, 0), 2.0) * (moved > 0.01) + new * (moved <= 0.01)
    info = {"cells": int((moved > 0.05).sum()), "loweredMax": round(float(moved.max()), 1),
            "zone": f"x {xc - 30:.0f} to {xc + 110:.0f}, z over {W - 200:.0f}", "capSlopeDeg": 25.0}
    log(f"{c['id']}: the back corner softened: {info['cells']} cells lowered, up to {info['loweredMax']} m ({info['zone']})")
    c["backCorner"] = info
    return info


def bake(layouts, out, preview, bench=True, log=print):
    from . import island_sand_to_sea_cape as C
    manifest = load_manifest()
    osm = json.loads((CACHE / manifest["osm"]["file"]).read_text(encoding="utf-8"))
    rec = records()
    print_records(rec, log)
    cape5 = Cape(CACHE / manifest["dem"]["file"], log)
    manifest["dem"]["dequantised_within_m"] = round(cape5.worst, 2)
    survey = None
    if C.available():
        cape = C.Cape50(fallback=cape5, log=log)
        shift, shift_info = C.osm_shift(cape, osm, log=log)
        lh = next(e for e in osm["elements"] if e.get("id") == LIGHTHOUSE_NODE)
        survey = {"shift": shift, "shiftInfo": shift_info, "lighthouse": C.lighthouse_facts(cape, lh["lat"], lh["lon"], log),
                  "sea": cape.sea}
        log(f"cape: the slab's sea level, in the survey's heights: 0.00 m before (the survey read as metres above the sea), "
            f"{cape.sea:.2f} m now (its open water); the measured ground is the survey less {cape.sea:.2f} m")
    else:
        log("cape: the 50 cm sheets are not in the cache; the 5 m model (MDT05) is used")
        cape, shift = cape5, (0.0, 0.0)
    global BED_FRAME
    for lid in layouts:
        BED_FRAME = Frame(LAYOUTS[lid])
        if LAYOUTS[lid].get("compose") == "tinfou":
            from .island_sand_to_sea_tinfou import compose_t
            c = compose_t(cape, osm, rec, lid=lid, shift=shift, log=log)
            if "cut" not in LAYOUTS[lid]:      # (on a cut the back corner is his photograph's left foreground cliff)
                soften_back_corner(c, log=log)
        elif LAYOUTS[lid].get("compose") == "cape":
            from .island_sand_to_sea_alone import compose_cape
            c = compose_cape(cape, osm, rec, lid, shift=shift, log=log)
        else:
            c = compose(lid, cape, osm, rec, bench=bench, shift=shift, log=log)
        c["survey"] = survey
        if survey and LAYOUTS[lid].get("compose") in ("cape", "tinfou"):
            # the road laid out and graded, and the ground cut and filled to it (pipeline/island_sand_to_sea_road.py)
            from .island_sand_to_sea_road import lay_out
            c["roadDoc"] = lay_out(c, log=log)
        doc = write_layout(c, rec, manifest, out, log)
        lh, v = doc["lighthouse"], doc["vantage"]
        log(f"{lid}: {doc['size']['L']:.0f} x {doc['size']['W']:.0f} m; lighthouse x {lh['x']} z {lh['z']} ground {lh['groundY']} m; "
            f"vantage x {v['x']} z {v['z']} ground {v['groundY']} m (summit {v['summit']['groundY']} m at x {v['summit']['x']} z {v['summit']['z']}), "
            f"{v['toLighthouse']['distance']} m from the lighthouse on bearing {v['toLighthouse']['trueBearing']}")
        if preview:
            previews(c, rec, Path(preview), log)
        del c


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m pipeline.island_sand_to_sea", description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("--refresh", action="store_true")
    sub.add_parser("records")
    b = sub.add_parser("bake")
    b.add_argument("--layout", default="all", choices=sorted(LAYOUTS) + ["all"])
    b.add_argument("--out", default=str(OUT), help="the folder that holds one folder per layout")
    b.add_argument("--preview", default=None, help="a folder for the look-at images")
    b.add_argument("--no-bench", action="store_true", help="leave the DEM untouched under the road and buildings")
    args = ap.parse_args(argv)
    try:
        if args.cmd == "fetch":
            fetch(refresh=args.refresh)
        elif args.cmd == "records":
            print_records(records())
        else:
            bake(list(DEFAULT_LAYOUTS) if args.layout == "all" else [args.layout], Path(args.out), args.preview, bench=not args.no_bench)
    except (IslandError, TerrainError) as e:
        print(f"island_sand_to_sea: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""The ground Jack rode at Moosehead Ranch, at survey resolution: the map the Wyoming island's new place is chosen from.

CLI (plan phase: writes nothing under site/ but SOURCES.md, which it does not touch either; see below):

    PIPELINE_MODULE=pipeline.wyoming_survey pipeline/run.sh fetch        network: the raw files (about 10 GB)
    PIPELINE_MODULE=pipeline.wyoming_survey pipeline/run.sh build        offline: mosaics, hillshade, height model
    PIPELINE_MODULE=pipeline.wyoming_survey pipeline/run.sh map          offline: the where-sheet, from poses.json
    PIPELINE_MODULE=pipeline.wyoming_survey pipeline/run.sh candidates -1650,0 -1200,1600,300 ...
                                                                         offline: e,n[,size] boxes three ways

Needs numpy, Pillow, scipy, pyproj, rasterio and laspy with the lazrs backend (pipeline/.venv has them).

The box. East -4,000 to +4,500 m and north -3,500 to +4,000 m of the ranch gate, in the island's frame (east,
north, up at the gate through WGS84 ECEF; record.json `frame`, wyoming_island.Frame). Every product keeps the
grid its source came in (UTM zone 12N on NAD83, EPSG:26912) so nothing is resampled twice; beside each is a small
JSON with the affine that carries its pixels into the gate's frame, fitted against the exact ECEF path over the
box, with its worst error. NAD83 is taken as WGS84 and NAVD88 heights as ellipsoidal, as wyoming_island does.

    pipeline/terrain_cache/source/wyoming-survey/       (gitignored)
    raw/dem/        USGS 3DEP 1 m DEM tiles: WY_GrandTetonNP_D22 first, then WY_North_Converse_2020_D20,
                    then WY_GrandTetonElkRefuge_2014, where the one before has no data
    raw/lpc/        USGS 3DEP lidar point cloud tiles (LAZ), WY_GrandTetonNP_D22 and WY_North_Converse_2020_D20
    raw/naip/       USDA NAIP quarter quads, the latest year Planetary Computer holds for the box (COG)
    raw/nps/        Grand Teton National Park's boundary, NPS Land Resources Division (GeoJSON)
    raw/osm/        OpenStreetMap (ODbL) buildings, roads, rivers and streams in the box, for labels only
    raw/manifest.json   every raw file: url, bytes, sha256, when, and what the source says of itself
    dem-1m.tif, dem-1m-source.tif, hillshade-1m.tif, naip.tif, chm-0.5m.tif (+ dsm-0.5m.tif, density-0.5m.tif)
    each with <name>.enu.json beside it

The height model: the highest lidar return in each 0.5 m cell (noise and withheld points dropped) minus the 1 m
DEM sampled bilinearly at the cell's centre. Cells no return fell in are nodata (-9999).
"""

import argparse
import concurrent.futures as cf
import hashlib
import json
import math
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from . import paths

REPO = paths.REPO_ROOT
OUT = paths.PIPELINE_DIR / "terrain_cache" / "source" / "wyoming-survey"
RAW = OUT / "raw"
MANIFEST = RAW / "manifest.json"
RECORD = REPO / "site" / "src" / "islands" / "wyoming" / "data" / "record.json"
POSES = REPO / "site" / "src" / "islands" / "wyoming" / "data" / "poses.json"
CONTENT = REPO / "content" / "photography" / "content.json"
FRAMES_DIR = REPO / "docs" / "photography-run" / "islands" / "frames"
MAP_JPG = FRAMES_DIR / "wyoming-where-2026-10-08.jpg"
CAND_JPG = FRAMES_DIR / "wyoming-candidates-2026-10-08.jpg"
FONT = "/System/Library/Fonts/Helvetica.ttc"

BOX = {"west": -4000.0, "east": 4500.0, "south": -3500.0, "north": 4000.0}
MARGIN_M = 150.0  # products run this far past the box, so a candidate at the edge still has its neighbours
UTM = "EPSG:26912"
NODATA = -9999.0

TNM = "https://tnmaccess.nationalmap.gov/api/v1/products"
DEM_DATASET = "Digital Elevation Model (DEM) 1 meter"
LPC_DATASET = "Lidar Point Cloud (LPC)"
DEM_PROJECTS = ["WY_GrandTetonNP_D22", "WY_North_Converse_2020_D20", "WY_GrandTetonElkRefuge_2014"]
# D22 stops at the park's edge; WY_North_Converse_2020_D20 (despite its name it flies this side of the valley)
# covers the rest of the box, the cover photograph's hilltop among it. Each cell's height is read from the
# project its DEM cell came from (dem-1m-source.tif), so a return is only ever set against its own ground.
LPC_PROJECTS = ["WY_GrandTetonNP_D22", "WY_North_Converse_2020_D20"]
LPC_MAX_BYTES = 15e9
PC_STAC = "https://planetarycomputer.microsoft.com/api/stac/v1/search"
PC_TOKEN = "https://planetarycomputer.microsoft.com/api/sas/v1/token/naip"
NPS_BOUNDARY = ("https://services1.arcgis.com/fBc8EJBxQRMcHlei/arcgis/rest/services/"
                "NPS_Land_Resources_Division_Boundary_and_Tract_Data_Service/FeatureServer/2/query")
OVERPASS = "https://overpass-api.de/api/interpreter"
UA = {"User-Agent": "jackriddle-personal-site-pipeline/1.0 (wyoming_survey)"}


# ---------------------------------------------------------------- the frame

def frame():
    """The island's frame, its origin read from record.json so the two cannot drift apart."""
    from .wyoming_island import Frame
    o = json.loads(RECORD.read_text())["frame"]["origin"]
    return Frame(o["lat"], o["lon"], o["height_m"])


def box_lonlat(fr, margin=MARGIN_M):
    """(west, south, east, north) in degrees of the box, padded by margin metres."""
    e = np.array([BOX["west"] - margin, BOX["east"] + margin])
    n = np.array([BOX["south"] - margin, BOX["north"] + margin])
    ee, nn = np.meshgrid(np.linspace(*e, 9), np.linspace(*n, 9))
    lat, lon, _ = fr.geodetic(ee.ravel(), nn.ravel(), np.zeros(ee.size))
    return float(lon.min()), float(lat.min()), float(lon.max()), float(lat.max())


def utm_box(fr, margin=MARGIN_M):
    """(xmin, ymin, xmax, ymax) in UTM 12N of the padded box, on whole metres."""
    from pyproj import Transformer
    t = Transformer.from_crs("EPSG:4269", UTM, always_xy=True)
    e = np.linspace(BOX["west"] - margin, BOX["east"] + margin, 41)
    n = np.linspace(BOX["south"] - margin, BOX["north"] + margin, 41)
    ee, nn = np.meshgrid(e, n)
    edge = (ee == e[0]) | (ee == e[-1]) | (nn == n[0]) | (nn == n[-1])
    lat, lon, _ = fr.geodetic(ee[edge], nn[edge], np.zeros(edge.sum()))
    x, y = t.transform(lon, lat)
    return math.floor(x.min()), math.floor(y.min()), math.ceil(x.max()), math.ceil(y.max())


def enu_affine(fr, transform, width, height):
    """The affine from a UTM raster's pixel (col, row; 0,0 the top-left corner) to the gate's east and north,
    fitted on a 41 x 41 lattice over the raster against the exact path (UTM -> NAD83 lat/lon -> ECEF at the
    gate's height -> ENU), with its worst error; and the height terms that finish the job."""
    from pyproj import Transformer
    t = Transformer.from_crs(UTM, "EPSG:4269", always_xy=True)
    c = np.linspace(0, width, 41)
    r = np.linspace(0, height, 41)
    cc, rr = np.meshgrid(c, r)
    x = transform.c + cc * transform.a + rr * transform.b
    y = transform.f + cc * transform.d + rr * transform.e
    lon, lat = t.transform(x.ravel(), y.ravel())
    e, n, _ = fr.enu(np.asarray(lat), np.asarray(lon), np.full(lat.size if hasattr(lat, "size") else len(lat), fr.h0))
    A = np.column_stack([np.ones(cc.size), cc.ravel(), rr.ravel()])
    ce, *_ = np.linalg.lstsq(A, e, rcond=None)
    cn, *_ = np.linalg.lstsq(A, n, rcond=None)
    err = np.hypot(A @ ce - e, A @ cn - n)
    # The same points raised 400 m along their own verticals: east and north move outward by dh * east / r_east.
    e4, n4, _ = fr.enu(np.asarray(lat), np.asarray(lon), np.full(e.size, fr.h0 + 400.0))
    rec = json.loads(RECORD.read_text())["frame"]["level_surface"]
    pe = e + 400.0 * e / rec["r_east_m"]
    pn = n + 400.0 * n / rec["r_north_m"]
    err_h = float(np.hypot(pe - e4, pn - n4).max())
    return {
        "_readme": ("Pixel (col, row) of this raster, 0,0 the top-left corner of the top-left pixel (a pixel's "
                    "centre is col + 0.5, row + 0.5), to the island's frame (record.json `frame`): east = e[0] + "
                    "e[1] * col + e[2] * row, north = n[0] + n[1] * col + n[2] * row, for ground at the gate's "
                    "height. Ground at height h (NAVD88, taken as ellipsoidal) stands further out: east += (h - "
                    "origin_h) * east / r_east_m, north += (h - origin_h) * north / r_north_m (under 0.2 m in the "
                    "box), and up = (h - origin_h) - north^2 / (2 r_north_m) - east^2 / (2 r_east_m). The inverse "
                    "is the 2 x 2 inverse of the same affine."),
        "crs": UTM,
        "geotransform": [transform.c, transform.a, transform.b, transform.f, transform.d, transform.e],
        "width": int(width), "height": int(height),
        "e": [float(v) for v in ce], "n": [float(v) for v in cn],
        "origin_h_m": fr.h0,
        "r_east_m": rec["r_east_m"], "r_north_m": rec["r_north_m"],
        "fit_max_error_m": round(float(err.max()), 4),
        "height_term_max_error_m_at_400m": round(err_h, 4),
        "grid_north_from_true_north_deg": round(math.degrees(math.atan2(ce[2] * -1, cn[2] * -1)), 4),
        "metres_per_pixel_in_frame": [round(float(math.hypot(ce[1], cn[1])), 6), round(float(math.hypot(ce[2], cn[2])), 6)],
    }


def write_enu(path, fr, transform, width, height, extra=None):
    doc = enu_affine(fr, transform, width, height)
    if extra:
        doc.update(extra)
    Path(str(path) + ".enu.json").write_text(json.dumps(doc, indent=1) + "\n")
    return doc


class ToNative:
    """East, north in the frame -> fractional (col, row) of a raster, from its .enu.json."""

    def __init__(self, doc):
        e, n = doc["e"], doc["n"]
        self.o = np.array([e[0], n[0]])
        self.m_inv = np.linalg.inv(np.array([[e[1], e[2]], [n[1], n[2]]]))
        self.doc = doc

    def __call__(self, east, north, h=None):
        east, north = np.asarray(east, float), np.asarray(north, float)
        if h is not None:  # the foot of ground at height h, as the gate's frame sees it, is further out: undo it
            d = (np.asarray(h) - self.doc["origin_h_m"])
            east = east / (1 + d / self.doc["r_east_m"])
            north = north / (1 + d / self.doc["r_north_m"])
        v = np.stack([east - self.o[0], north - self.o[1]])
        c, r = np.tensordot(self.m_inv, v, axes=1)
        return c, r


# ---------------------------------------------------------------- fetch

def _get(url, data=None, headers=None, timeout=120):
    req = urllib.request.Request(url, data=data, headers={**UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def _download(url, dest: Path, known=None, tries=4):
    """Stream url to dest via a .part file renamed only once the server's Content-Length has arrived, so an
    existing dest is complete and is not fetched again. Returns sha256, bytes. (The TNM API's sizeInBytes is
    stale for some tiles, so it is recorded, not enforced.)"""
    if dest.exists():
        h = hashlib.sha256()
        with open(dest, "rb") as f:
            for b in iter(lambda: f.read(1 << 22), b""):
                h.update(b)
        return h.hexdigest(), dest.stat().st_size
    dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_suffix(dest.suffix + ".part")
    for k in range(tries):
        try:
            h = hashlib.sha256()
            n = 0
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=300) as r, open(part, "wb") as f:
                size = r.headers.get("Content-Length")
                for b in iter(lambda: r.read(1 << 22), b""):
                    f.write(b)
                    h.update(b)
                    n += len(b)
            if size is not None and n != int(size):
                raise IOError(f"{dest.name}: {n} bytes, Content-Length {size}")
            part.rename(dest)
            return h.hexdigest(), n
        except Exception as ex:  # noqa: BLE001 - retried, then raised
            if k == tries - 1:
                raise
            print(f"  retry {dest.name}: {ex}", flush=True)
            time.sleep(5 * (k + 1))


def _tnm(dataset, bbox):
    q = urllib.parse.urlencode({"datasets": dataset, "bbox": ",".join(f"{v:.6f}" for v in bbox),
                                "max": 1000, "outputFormat": "JSON"})
    return json.loads(_get(f"{TNM}?{q}"))["items"]


def _intersects(bb, bbox):
    w, s, e, n = bbox
    return bb["minX"] < e and bb["maxX"] > w and bb["minY"] < n and bb["maxY"] > s


def _project_of(url):
    return url.split("/Projects/")[1].split("/")[0] if "/Projects/" in url else ""


def fetch(args):
    fr = frame()
    bbox = box_lonlat(fr)
    print(f"box in degrees (padded {MARGIN_M:.0f} m): {bbox}", flush=True)
    RAW.mkdir(parents=True, exist_ok=True)
    man = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {"files": {}}
    man["box_enu_m"] = BOX
    man["box_lonlat_padded"] = bbox
    jobs = []  # (key, url, dest, size, meta)

    # (a) the 1 m DEM tiles
    for it in _tnm(DEM_DATASET, bbox):
        proj = _project_of(it["downloadURL"])
        if proj in DEM_PROJECTS and _intersects(it["boundingBox"], bbox):
            dest = RAW / "dem" / proj / Path(it["downloadURL"]).name
            jobs.append((f"dem/{proj}/{dest.name}", it["downloadURL"], dest, it.get("sizeInBytes"),
                         {"source": "USGS 3DEP 1 m DEM", "project": proj, "title": it["title"],
                          "publicationDate": it.get("publicationDate"), "lastUpdated": it.get("lastUpdated"),
                          "boundingBox": it["boundingBox"], "licence": "public domain (USGS)"}))

    # (d) the lidar point cloud tiles
    lpc = [it for it in _tnm(LPC_DATASET, bbox)
           if _project_of(it["downloadURL"]) in LPC_PROJECTS and _intersects(it["boundingBox"], bbox)]
    total = sum(it.get("sizeInBytes") or 0 for it in lpc)
    print(f"lidar {LPC_PROJECTS}: {len(lpc)} tiles, {total / 1e9:.2f} GB", flush=True)
    if total > LPC_MAX_BYTES:  # nearest the photographs' spots first, until the budget is spent
        spots = _spots_lonlat(fr)
        def dist(it):
            bb = it["boundingBox"]
            lo, la = (bb["minX"] + bb["maxX"]) / 2, (bb["minY"] + bb["maxY"]) / 2
            return min(math.hypot((lo - s[0]) * 80400, (la - s[1]) * 111100) for s in spots)
        lpc.sort(key=dist)
        keep, run = [], 0
        for it in lpc:
            if run + (it.get("sizeInBytes") or 0) > LPC_MAX_BYTES:
                break
            keep.append(it)
            run += it.get("sizeInBytes") or 0
        lpc = keep
    for it in lpc:
        proj = _project_of(it["downloadURL"])
        dest = RAW / "lpc" / proj / Path(it["downloadURL"]).name
        jobs.append((f"lpc/{proj}/{dest.name}", it["downloadURL"], dest, it.get("sizeInBytes"),
                     {"source": "USGS 3DEP lidar point cloud", "project": proj, "title": it["title"],
                      "publicationDate": it.get("publicationDate"), "boundingBox": it["boundingBox"],
                      "licence": "public domain (USGS)"}))

    # (b) NAIP: the latest year with 0.6 m quarter quads over the box
    feats = json.loads(_get(PC_STAC, data=json.dumps({"collections": ["naip"], "bbox": list(bbox), "limit": 200}).encode(),
                            headers={"Content-Type": "application/json"}))["features"]
    feats = [f for f in feats if f["properties"].get("naip:state") == "wy"]
    year = max(f["properties"]["naip:year"] for f in feats)
    feats = [f for f in feats if f["properties"]["naip:year"] == year]
    token = json.loads(_get(PC_TOKEN))["token"]
    print(f"NAIP {year}: {len(feats)} quarter quads", flush=True)
    for f in feats:
        href = f["assets"]["image"]["href"]
        dest = RAW / "naip" / str(year) / Path(urllib.parse.urlparse(href).path).name
        jobs.append((f"naip/{year}/{dest.name}", href + "?" + token, dest, None,
                     {"source": "USDA FSA NAIP via Microsoft Planetary Computer STAC collection `naip`",
                      "item": f["id"], "href": href, "datetime": f["properties"].get("datetime"),
                      "year": year, "gsd": f["properties"].get("gsd"), "bbox": f.get("bbox"),
                      "licence": "public domain (USDA FSA)"}))

    def run(job):
        key, url, dest, size, meta = job
        sha, n = _download(url, dest, size)
        return key, {**meta, "url": url.split("?")[0], "path": str(dest.relative_to(OUT)), "bytes": n, "sha256": sha,
                     "size_listed": size,
                     "fetched_at": man["files"].get(key, {}).get("fetched_at")
                     or datetime.now(timezone.utc).isoformat(timespec="seconds")}

    with cf.ThreadPoolExecutor(max_workers=args.workers) as ex:
        futs = {ex.submit(run, j): j for j in jobs}
        for i, fut in enumerate(cf.as_completed(futs)):
            try:
                key, rec = fut.result()
            except Exception as exc:  # noqa: BLE001 - one tile's failure is reported, the rest go on
                print(f"  FAILED {futs[fut][0]}: {exc}", flush=True)
                continue
            man["files"][key] = rec
            print(f"  [{i + 1}/{len(jobs)}] {key} {rec['bytes'] / 1e6:.0f} MB", flush=True)
            MANIFEST.write_text(json.dumps(man, indent=1) + "\n")

    # (c) the park's boundary
    q = urllib.parse.urlencode({"where": "UNIT_CODE='GRTE'", "outFields": "*", "outSR": 4326, "f": "geojson"})
    raw = _get(f"{NPS_BOUNDARY}?{q}")
    dest = RAW / "nps" / "grte-boundary.geojson"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(raw)
    props = [f["properties"] for f in json.loads(raw)["features"]]
    man["files"]["nps/grte-boundary.geojson"] = {
        "source": "NPS Land Resources Division, NPS Boundary (TractsNet), layer 2, UNIT_CODE='GRTE'",
        "url": NPS_BOUNDARY, "query": q, "path": str(dest.relative_to(OUT)), "bytes": len(raw),
        "sha256": hashlib.sha256(raw).hexdigest(), "properties": props, "licence": "public domain (NPS)",
        "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}

    # labels: OpenStreetMap
    w, s, e, n = bbox
    oq = (f"[out:json][timeout:120];("
          f"way[building]({s},{w},{n},{e});"
          f"way[highway~\"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|track|path|bridleway|footway)$\"]({s},{w},{n},{e});"
          f"way[waterway~\"^(river|stream|canal|ditch)$\"]({s},{w},{n},{e});"
          f"relation[waterway=river]({s},{w},{n},{e});"
          f"nwr[name~\"Moosehead\",i]({s},{w},{n},{e});"
          f"way[landuse]({s},{w},{n},{e});"
          f");out tags geom;")
    raw = _get(OVERPASS, data=urllib.parse.urlencode({"data": oq}).encode(), timeout=180)
    dest = RAW / "osm" / "overpass.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(raw)
    man["files"]["osm/overpass.json"] = {
        "source": "OpenStreetMap via the Overpass API", "url": OVERPASS, "query": oq,
        "path": str(dest.relative_to(OUT)), "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(),
        "licence": "ODbL 1.0, (c) OpenStreetMap contributors (labels and lines on the sheets only)",
        "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    MANIFEST.write_text(json.dumps(man, indent=1) + "\n")
    tot = sum(v["bytes"] for v in man["files"].values())
    print(f"fetched: {len(man['files'])} files, {tot / 1e9:.2f} GB", flush=True)


def _spots_lonlat(fr):
    poses = json.loads(POSES.read_text())
    pts = [(f["enu"]["east_m"], f["enu"]["north_m"]) for f in poses["frames"]]
    pts += [(p["east_m"], p["north_m"]) for p in poses.get("phone_fixes", [])]
    out = []
    for e, n in pts:
        lat, lon, _ = fr.geodetic(np.array([e]), np.array([n]), np.array([0.0]))
        out.append((float(lon[0]), float(lat[0])))
    return out


# ---------------------------------------------------------------- build

def _files(pattern):
    return sorted(str(p) for p in RAW.glob(pattern) if not p.name.endswith(".part"))


def _warp(srcs, dst, bounds, res, extra=()):
    import subprocess
    xmin, ymin, xmax, ymax = bounds
    cmd = ["gdalwarp", "-q", "-overwrite", "-t_srs", UTM, "-te", str(xmin), str(ymin), str(xmax), str(ymax),
           "-tr", str(res), str(res), "-r", "near", "-multi", "-wo", "NUM_THREADS=ALL_CPUS",
           "-co", "TILED=YES", "-co", "COMPRESS=DEFLATE", "-co", "BIGTIFF=IF_SAFER", *extra, *srcs, str(dst)]
    subprocess.run(cmd, check=True)


def build_dem(fr):
    import rasterio
    bounds = utm_box(fr)
    tmp = OUT / "tmp"
    tmp.mkdir(exist_ok=True)
    layers, used = [], []
    for k, proj in enumerate(DEM_PROJECTS):
        srcs = _files(f"dem/{proj}/*.tif")
        if not srcs:
            continue
        dst = tmp / f"dem-{proj}.tif"
        _warp(srcs, dst, bounds, 1, ["-dstnodata", str(NODATA), "-ot", "Float32"])
        with rasterio.open(dst) as d:
            a = d.read(1)
            transform, crs = d.transform, d.crs
        a[(a == NODATA) | ~np.isfinite(a) | (a < -1000)] = np.nan
        layers.append(a)
        used.append(proj)
        print(f"  {proj}: {np.isfinite(a).mean() * 100:.1f}% of the padded box", flush=True)
    dem = np.full(layers[0].shape, np.nan, np.float32)
    src = np.zeros(layers[0].shape, np.uint8)
    for k, a in enumerate(layers):
        m = np.isnan(dem) & np.isfinite(a)
        dem[m] = a[m]
        src[m] = k + 1
    offsets = {}
    for k in range(1, len(layers)):
        both = np.isfinite(layers[0]) & np.isfinite(layers[k])
        if both.sum() > 1000:
            d = layers[k][both] - layers[0][both]
            offsets[f"{used[k]}_minus_{used[0]}"] = {"median_m": round(float(np.median(d)), 3),
                                                       "p05_m": round(float(np.percentile(d, 5)), 3),
                                                       "p95_m": round(float(np.percentile(d, 95)), 3),
                                                       "cells": int(both.sum())}
    prof = {"driver": "GTiff", "crs": crs, "transform": transform, "width": dem.shape[1], "height": dem.shape[0],
            "tiled": True, "compress": "deflate", "predictor": 3, "blockxsize": 512, "blockysize": 512}
    with rasterio.open(OUT / "dem-1m.tif", "w", count=1, dtype="float32", nodata=NODATA, **prof) as d:
        d.write(np.where(np.isnan(dem), NODATA, dem).astype(np.float32), 1)
    prof["predictor"] = 2
    with rasterio.open(OUT / "dem-1m-source.tif", "w", count=1, dtype="uint8", nodata=0, **prof) as d:
        d.write(src, 1)
    frac = {p: round(float((src == k + 1).mean() * 100), 2) for k, p in enumerate(used)}
    frac["none"] = round(float((src == 0).mean() * 100), 3)
    extra = {"what": "USGS 3DEP 1 m bare-earth DEM, metres NAVD88; the first of the projects that has the cell",
             "priority": used, "source_raster": "dem-1m-source.tif (1 = priority[0], 2 = priority[1], ...; 0 none)",
             "percent_of_padded_box": frac, "overlap_differences": offsets}
    for name in ("dem-1m.tif", "dem-1m-source.tif"):
        write_enu(OUT / name, fr, transform, dem.shape[1], dem.shape[0], extra)
    # the gate on this DEM, against the frame's origin height
    lat, lon = fr.lat0, fr.lon0
    from pyproj import Transformer
    x, y = Transformer.from_crs("EPSG:4269", UTM, always_xy=True).transform(lon, lat)
    c, r = (x - transform.c) / transform.a - 0.5, (y - transform.f) / transform.e - 0.5
    from scipy.ndimage import map_coordinates
    hg = float(map_coordinates(np.nan_to_num(dem, nan=0), [[r], [c]], order=1)[0])
    print(f"  gate on the 1 m DEM: {hg:.2f} m (the frame's origin: {fr.h0:.2f} m)", flush=True)
    print(f"  sources: {frac}; offsets: {offsets}", flush=True)

    # hillshade: the map convention (sun from the north-west, 45 degrees up), and gdaldem's multidirectional
    import subprocess
    for name, opts in (("hillshade-1m.tif", ["-az", "315", "-alt", "45"]),
                       ("hillshade-1m-multi.tif", ["-multidirectional", "-alt", "45"])):
        subprocess.run(["gdaldem", "hillshade", "-q", *opts, "-compute_edges", "-co", "TILED=YES",
                        "-co", "COMPRESS=DEFLATE", str(OUT / "dem-1m.tif"), str(OUT / name)], check=True)
        write_enu(OUT / name, fr, transform, dem.shape[1], dem.shape[0],
                  {"what": f"gdaldem hillshade {' '.join(opts)} of dem-1m.tif (UTM grid north up; 0 is nodata)"})
    meta = {"gate_on_dem_m": round(hg, 3), **extra}
    (OUT / "dem-1m.meta.json").write_text(json.dumps(meta, indent=1) + "\n")
    import shutil
    shutil.rmtree(tmp, ignore_errors=True)


def build_naip(fr):
    import rasterio
    man = json.loads(MANIFEST.read_text())
    recs = [v for k, v in man["files"].items() if k.startswith("naip/")]
    year = max(v["year"] for v in recs)
    srcs = [str(OUT / v["path"]) for v in recs if v["year"] == year]
    x0, y0, x1, y1 = utm_box(fr)
    # the 0.6 m grid: snap the padded box outward to whole multiples of 0.6 m
    x0, y0 = math.floor(x0 / 0.6) * 0.6, math.floor(y0 / 0.6) * 0.6
    x1, y1 = math.ceil(x1 / 0.6) * 0.6, math.ceil(y1 / 0.6) * 0.6
    dst = OUT / "naip.tif"
    _warp(srcs, dst, (round(x0, 1), round(y0, 1), round(x1, 1), round(y1, 1)), 0.6,
          ["-srcnodata", "0 0 0 0", "-dstnodata", "0", "-co", "PHOTOMETRIC=RGB", "-co", "ALPHA=NO"])
    with rasterio.open(dst) as d:
        transform, w, h, native = d.transform, d.width, d.height, [s.res for s in [d]]
    dates = sorted({v["item"].split("_")[-1] for v in recs if v["year"] == year})
    write_enu(dst, fr, transform, w, h,
              {"what": "USDA NAIP, bands 1-4 = red, green, blue, near infrared, 8 bit; 0 is nodata",
               "year": year, "acquisition_dates": dates, "items": [v["item"] for v in recs if v["year"] == year],
               "via": "Microsoft Planetary Computer STAC collection `naip` (COGs, signed with its free SAS token)",
               "resampling": "nearest, onto a 0.6 m grid snapped to multiples of 0.6 m (each source tile's grid is "
                             "kept to within 0.3 m)"})
    print(f"  NAIP {year} {dates}: {w} x {h} px", flush=True)


def _laz_tile(path, x0, y1, W, H, cell):
    """One LAZ tile's highest non-noise return and its return count, on its own block of the global grid."""
    import laspy
    with laspy.open(path, laz_backend=laspy.LazBackend.Lazrs) as f:
        hd = f.header
        c0 = max(0, int(math.floor((hd.mins[0] - x0) / cell)))
        c1 = min(W, int(math.ceil((hd.maxs[0] - x0) / cell)) + 1)
        r0 = max(0, int(math.floor((y1 - hd.maxs[1]) / cell)))
        r1 = min(H, int(math.ceil((y1 - hd.mins[1]) / cell)) + 1)
        if c1 <= c0 or r1 <= r0:
            return None
        w, h = c1 - c0, r1 - r0
        top = np.full(w * h, -np.inf, np.float32)
        cnt = np.zeros(w * h, np.int64)
        gnd = np.zeros(w * h, np.int64)
        classes = np.zeros(256, np.int64)
        crs = hd.parse_crs()
        t_lo, t_hi = math.inf, -math.inf
        for pts in f.chunk_iterator(8_000_000):
            gt = np.asarray(pts.gps_time)
            t_lo, t_hi = min(t_lo, float(gt.min())), max(t_hi, float(gt.max()))
            cls = np.asarray(pts.classification)
            classes += np.bincount(cls, minlength=256)
            keep = (cls != 7) & (cls != 18) & ~np.asarray(pts.withheld, bool)
            x = np.asarray(pts.x)[keep]
            y = np.asarray(pts.y)[keep]
            z = np.asarray(pts.z)[keep].astype(np.float32)
            c = np.floor((x - x0) / cell).astype(np.int64) - c0
            r = np.floor((y1 - y) / cell).astype(np.int64) - r0
            ok = (c >= 0) & (c < w) & (r >= 0) & (r < h)
            idx = r[ok] * w + c[ok]
            np.maximum.at(top, idx, z[ok])
            cnt += np.bincount(idx, minlength=w * h)
            gnd += np.bincount(idx[cls[keep][ok] == 2], minlength=w * h)
    return (r0, c0, h, w, top.reshape(h, w), cnt.reshape(h, w).astype(np.uint16),
            gnd.reshape(h, w).astype(np.uint16), classes, str(crs.name) if crs else None, Path(path).name,
            (t_lo, t_hi))


def _gps_day(t):
    """A LAS 1.4 point's adjusted standard GPS time (GPS seconds minus 1e9) as a UTC date (leap seconds aside)."""
    from datetime import timedelta
    return (datetime(1980, 1, 6, tzinfo=timezone.utc) + timedelta(seconds=t + 1e9)).date().isoformat()


def _upsample2(a):
    """Bilinear from a 1 m grid to the 0.5 m grid sharing its edges (cell centres at -0.25 / +0.25 of the 1 m
    centres); NaN where any contributing post is NaN."""
    def ax(a, axis):
        p = np.concatenate([np.take(a, [0], axis), a, np.take(a, [-1], axis)], axis)  # edge-padded
        n = a.shape[axis]
        lo = np.take(p, np.arange(0, n), axis)       # post k-1
        mid = np.take(p, np.arange(1, n + 1), axis)  # post k
        hi = np.take(p, np.arange(2, n + 2), axis)   # post k+1
        even = 0.25 * lo + 0.75 * mid
        odd = 0.75 * mid + 0.25 * hi
        out = np.stack([even, odd], axis + 1)
        shp = list(a.shape)
        shp[axis] = 2 * n
        return out.reshape(shp)
    return ax(ax(a, 0), 1)


def build_chm(fr, workers):
    import rasterio
    from rasterio.transform import Affine
    with rasterio.open(OUT / "dem-1m.tif") as d:
        dem = d.read(1).astype(np.float32)
        dt = d.transform
    with rasterio.open(OUT / "dem-1m-source.tif") as d:
        dsrc = d.read(1)
    dem[dem == NODATA] = np.nan
    priority = json.loads((OUT / "dem-1m.meta.json").read_text())["priority"]
    cell = 0.5
    x0, y1 = dt.c, dt.f
    H, W = dem.shape[0] * 2, dem.shape[1] * 2
    src = np.repeat(np.repeat(dsrc, 2, 0), 2, 1)  # the DEM project each 0.5 m cell's ground came from
    dsm = np.full((H, W), np.nan, np.float32)
    cnt = np.zeros((H, W), np.uint16)
    gnd = np.zeros((H, W), np.uint16)
    per = {}
    t0 = time.time()
    for proj in LPC_PROJECTS:
        tiles = _files(f"lpc/{proj}/*.laz")
        if not tiles or proj not in priority:
            continue
        mine = src == priority.index(proj) + 1
        top = np.full((H, W), -np.inf, np.float32)
        n_all = np.zeros((H, W), np.uint16)
        n_gnd = np.zeros((H, W), np.uint16)
        classes = np.zeros(256, np.int64)
        crss = set()
        days = set()
        with cf.ProcessPoolExecutor(max_workers=workers) as ex:
            futs = [ex.submit(_laz_tile, t, x0, y1, W, H, cell) for t in tiles]
            for i, fut in enumerate(cf.as_completed(futs)):
                res = fut.result()
                if res is None:
                    continue
                r0, c0, h, w, t, n, g, cl, crs, name, (g0, g1) = res
                days.update(_gps_day(v) for v in (g0, g1))
                np.maximum(top[r0:r0 + h, c0:c0 + w], t, out=top[r0:r0 + h, c0:c0 + w])
                n_all[r0:r0 + h, c0:c0 + w] += n
                n_gnd[r0:r0 + h, c0:c0 + w] += g
                classes += cl
                crss.add(crs)
                print(f"  {proj} [{i + 1}/{len(tiles)}] {name} {time.time() - t0:.0f} s", flush=True)
        top[~np.isfinite(top)] = np.nan
        dsm[mine] = top[mine]
        cnt[mine] = n_all[mine]
        gnd[mine] = n_gnd[mine]
        cov = mine & (n_all > 0)
        per[proj] = {"tiles": len(tiles), "crs": sorted(c for c in crss if c),
                     "flown_days_utc": sorted(days),
                     "cells_used_percent_of_padded_box": round(float(mine.mean() * 100), 2),
                     "of_those_with_a_return_percent": round(float(np.isfinite(top[mine]).mean() * 100), 2),
                     "returns_per_m2": round(float(n_all[cov].mean() / cell ** 2), 2) if cov.any() else None,
                     "ground_returns_per_m2": round(float(n_gnd[cov].mean() / cell ** 2), 2) if cov.any() else None,
                     "classes": {str(k): int(v) for k, v in enumerate(classes) if v}}
        del top, n_all, n_gnd
    ground = _upsample2(dem)
    chm = dsm - ground
    transform = Affine(cell, 0, x0, 0, -cell, y1)
    prof = {"driver": "GTiff", "crs": UTM, "transform": transform, "width": W, "height": H, "tiled": True,
            "compress": "deflate", "blockxsize": 512, "blockysize": 512, "BIGTIFF": "IF_SAFER"}
    with rasterio.open(OUT / "chm-0.5m.tif", "w", count=1, dtype="float32", nodata=NODATA, predictor=3, **prof) as d:
        d.write(np.where(np.isnan(chm), NODATA, chm).astype(np.float32), 1)
    with rasterio.open(OUT / "dsm-0.5m.tif", "w", count=1, dtype="float32", nodata=NODATA, predictor=3, **prof) as d:
        d.write(np.where(np.isnan(dsm), NODATA, dsm).astype(np.float32), 1)
    with rasterio.open(OUT / "density-0.5m.tif", "w", count=2, dtype="uint16", predictor=2, **prof) as d:
        d.write(cnt, 1)
        d.write(gnd, 2)
    stats = {
        "what": ("Height above the bare earth: the highest lidar return in each 0.5 m cell (classes 7 and 18, "
                 "noise, and withheld points dropped) minus dem-1m.tif sampled bilinearly at the cell's centre, "
                 "metres; each cell from the lidar project its DEM cell came from; nodata -9999 where no return "
                 "fell or there is no DEM"),
        "projects": per,
        "cells_with_a_height_percent": round(float(np.isfinite(chm).mean() * 100), 2),
        "density_raster": "density-0.5m.tif: band 1 returns kept per cell, band 2 of them class 2 (ground)",
    }
    for name in ("chm-0.5m.tif", "dsm-0.5m.tif", "density-0.5m.tif"):
        write_enu(OUT / name, fr, transform, W, H, stats)
    print(f"  CHM: {json.dumps(stats)}", flush=True)


def build(args):
    fr = frame()
    only = set(args.only or ["dem", "naip", "chm"])
    if "dem" in only:
        print("DEM", flush=True)
        build_dem(fr)
    if "naip" in only:
        print("NAIP", flush=True)
        build_naip(fr)
    if "chm" in only:
        print("height model", flush=True)
        build_chm(fr, args.workers)


# ---------------------------------------------------------------- drawing: shared

CHM_BINS = [  # (upper bound m, colour, label): height above the bare earth
    (0.15, (38, 38, 38), "< 0.15 m ground"),
    (0.3, (62, 64, 110), "0.15-0.3"),
    (0.7, (49, 104, 142), "0.3-0.7"),
    (1.5, (53, 183, 121), "0.7-1.5 sage"),
    (3.0, (181, 222, 43), "1.5-3 willow, shrub"),
    (8.0, (253, 231, 37), "3-8"),
    (15.0, (251, 155, 6), "8-15 trees"),
    (25.0, (226, 65, 43), "15-25"),
    (1e9, (197, 27, 138), "> 25 m"),
]
CHM_NODATA_RGB = (120, 120, 120)


class Raster:
    """A product and its .enu.json; samples it at the gate's east and north, reading only the window it needs
    (averaged down by `reduce` first, so a coarse picture does not alias)."""

    def __init__(self, name, reduce=1):
        import rasterio
        self.doc = json.loads((OUT / (name + ".enu.json")).read_text())
        self.ds = rasterio.open(OUT / name)
        self.k = reduce
        self.to = ToNative(self.doc)

    def sample(self, east, north, h=None, order=1):
        from rasterio.enums import Resampling
        from rasterio.windows import Window
        from scipy.ndimage import map_coordinates
        c, r = self.to(east, north, h)
        c0 = int(max(0, math.floor(np.nanmin(c)) - 3))
        r0 = int(max(0, math.floor(np.nanmin(r)) - 3))
        c1 = int(min(self.ds.width, math.ceil(np.nanmax(c)) + 3))
        r1 = int(min(self.ds.height, math.ceil(np.nanmax(r)) + 3))
        if c1 <= c0 or r1 <= r0:
            return np.full((self.ds.count, np.size(c)), np.nan)
        win = Window(c0, r0, c1 - c0, r1 - r0)
        ow, oh = max(1, math.ceil((c1 - c0) / self.k)), max(1, math.ceil((r1 - r0) / self.k))
        a = self.ds.read(window=win, out_shape=(self.ds.count, oh, ow), masked=True,
                         resampling=Resampling.average if self.k > 1 else Resampling.nearest)
        a = a.astype(np.float32).filled(np.nan)
        kx, ky = (c1 - c0) / ow, (r1 - r0) / oh
        cc, rr = (c - c0) / kx - 0.5, (r - r0) / ky - 0.5
        out = []
        for band in a:
            nanm = np.isnan(band)
            v = map_coordinates(np.where(nanm, 0, band), [rr, cc], order=order, mode="constant", cval=np.nan)
            if nanm.any():
                bad = map_coordinates(nanm.astype(np.float32), [rr, cc], order=order, mode="constant", cval=1.0)
                v[bad > 0.5] = np.nan
            out.append(v)
        return np.stack(out)


def _font(size, bold=False):
    from PIL import ImageFont
    return ImageFont.truetype(FONT, size, index=1 if bold else 0)


def _text(draw, xy, s, size=26, fill=(255, 255, 255), bold=False, anchor="la", stroke=3):
    draw.text(xy, s, font=_font(size, bold), fill=fill, anchor=anchor, stroke_width=stroke, stroke_fill=(0, 0, 0))


def _times():
    """Each photograph's local time, from content.json (the pipeline's corrected clock)."""
    try:
        photos = json.loads(CONTENT.read_text())["photos"]
    except Exception:  # noqa: BLE001 - labels go without times rather than fail
        return {}
    return {p["id"]: (p.get("time") or {}).get("corrected_local") for p in photos}


def _short_time(iso):
    if not iso:
        return ""
    t = datetime.fromisoformat(iso)
    return f"{t:%b} {t.day} {t:%H:%M}"


def _poses():
    poses = json.loads(POSES.read_text())
    times = _times()
    frames = []
    for f in poses.get("frames", []):
        u = (f.get("position") or {}).get("uncertainty") or {}
        frames.append({"id": f["id"], "slug": f.get("slug", ""), "title": f.get("title", f["id"]),
                       "e": float(f["enu"]["east_m"]), "n": float(f["enu"]["north_m"]),
                       "heading": float(f["heading_deg"]), "hfov": float(f["hfov_deg"]),
                       "cells": u.get("cells_east_north_m_from_gate") or [], "step": float(u.get("grid_step_m") or 0),
                       "time": f.get("local") or times.get(f["id"])})
    fixes = [{"id": p["id"], "title": p.get("title", p["id"]), "e": float(p["east_m"]), "n": float(p["north_m"]),
              "time": p.get("local") or times.get(p["id"])} for p in poses.get("phone_fixes", [])]
    return frames, fixes


def _lines_enu(fr, coords):
    """[[lon, lat], ...] -> (east, north) arrays in the frame (ground at the gate's height: under 0.2 m off)."""
    a = np.asarray(coords, float)
    e, n, _ = fr.enu(a[:, 1], a[:, 0], np.full(len(a), fr.h0))
    return e, n


def _park_rings(fr):
    gj = json.loads((RAW / "nps" / "grte-boundary.geojson").read_text())
    rings = []
    for f in gj["features"]:
        g = f["geometry"]
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        for poly in polys:
            for ring in poly:
                rings.append(_lines_enu(fr, ring))
    return rings


def _inside(rings, e, n):
    """Even-odd point in polygon over all rings."""
    inside = False
    for re_, rn in rings:
        x1, y1 = re_[:-1], rn[:-1]
        x2, y2 = re_[1:], rn[1:]
        cross = ((y1 > n) != (y2 > n)) & (e < (x2 - x1) * (n - y1) / np.where(y2 == y1, 1e-12, y2 - y1) + x1)
        inside ^= bool(cross.sum() % 2)
    return inside


def _osm(fr):
    p = RAW / "osm" / "overpass.json"
    if not p.exists():
        return []
    out = []
    for el in json.loads(p.read_text()).get("elements", []):
        tags = el.get("tags", {})
        geoms = []
        if el["type"] == "way" and el.get("geometry"):
            geoms = [el["geometry"]]
        elif el["type"] == "relation":
            geoms = [m["geometry"] for m in el.get("members", []) if m.get("geometry")]
        for g in geoms:
            e, n = _lines_enu(fr, [[q["lon"], q["lat"]] for q in g])
            out.append({"tags": tags, "e": e, "n": n})
    return out


class View:
    """East/north metres <-> pixels of a north-up picture."""

    def __init__(self, west, north, mpp, w, h, x0=0, y0=0):
        self.west, self.north, self.mpp, self.w, self.h, self.x0, self.y0 = west, north, mpp, w, h, x0, y0

    def px(self, e, n):
        return self.x0 + (np.asarray(e) - self.west) / self.mpp, self.y0 + (self.north - np.asarray(n)) / self.mpp

    def grid(self):
        j, i = np.mgrid[0:self.h, 0:self.w]
        return self.west + (i + 0.5) * self.mpp, self.north - (j + 0.5) * self.mpp


def _wedge(draw, view, e, n, heading, hfov, reach, fill, outline, width=3):
    x, y = view.px(e, n)
    pts = [(float(x), float(y))]
    for a in np.linspace(heading - hfov / 2, heading + hfov / 2, 24):
        r = reach / view.mpp
        pts.append((float(x + r * math.sin(math.radians(a))), float(y - r * math.cos(math.radians(a)))))
    draw.polygon(pts, fill=fill)
    draw.line(pts + [pts[0]], fill=outline, width=width)


def _cells_layer(view, frames, size, rgba):
    """The uncertainty regions as one RGBA layer: a translucent fill and a crisp edge."""
    from PIL import Image, ImageChops, ImageDraw, ImageFilter
    mask = Image.new("L", size, 0)
    md = ImageDraw.Draw(mask)
    for f in frames:
        s = f["step"] / 2
        for ce, cn in f["cells"]:
            x0, y0 = view.px(ce - s, cn + s)
            x1, y1 = view.px(ce + s, cn - s)
            md.rectangle([float(x0), float(y0), float(x1), float(y1)], fill=255)
    edge = ImageChops.subtract(mask, mask.filter(ImageFilter.MinFilter(5)))
    layer = Image.new("RGBA", size, (0, 0, 0, 0))
    layer.paste(Image.new("RGBA", size, rgba[:3] + (rgba[3],)), mask=mask)
    layer.paste(Image.new("RGBA", size, rgba[:3] + (255,)), mask=edge)
    return layer


class Labels:
    """Greedy label placement: the first of a few offsets whose box overlaps nothing placed so far."""

    def __init__(self, draw, w, h):
        self.draw, self.w, self.h, self.boxes = draw, w, h, []

    def place(self, x, y, lines, size=26, fill=(255, 255, 255), gap=14):
        f = _font(size, True)
        f2 = _font(int(size * 0.8))
        ws = [self.draw.textlength(lines[0], font=f)] + [self.draw.textlength(s, font=f2) for s in lines[1:]]
        tw, th = max(ws) + 8, size + (len(lines) - 1) * int(size * 0.95) + 8
        cands = [(gap, -th / 2), (-gap - tw, -th / 2), (gap, -th - gap / 2), (gap, gap / 2),
                 (-gap - tw, -th - gap / 2), (-gap - tw, gap / 2), (-tw / 2, gap * 1.5), (-tw / 2, -th - gap * 1.5),
                 (gap * 3, -th / 2), (-gap * 3 - tw, -th / 2), (gap * 2, gap * 3), (gap * 2, -th - gap * 3)]
        best = None
        for dx, dy in cands:
            b = (x + dx, y + dy, x + dx + tw, y + dy + th)
            if b[0] < 4 or b[1] < 4 or b[2] > self.w - 4 or b[3] > self.h - 4:
                continue
            hit = sum(max(0, min(b[2], o[2]) - max(b[0], o[0])) * max(0, min(b[3], o[3]) - max(b[1], o[1]))
                      for o in self.boxes)
            if best is None or hit < best[0]:
                best = (hit, b)
            if hit == 0:
                break
        if best is None:
            best = (0, (x + gap, y, x + gap + tw, y + th))
        b = best[1]
        self.boxes.append(b)
        yy = b[1] + 2
        _text(self.draw, (b[0] + 4, yy), lines[0], size, fill, bold=True)
        for s in lines[1:]:
            yy += int(size * 0.95) if s is lines[1] else int(size * 0.95)
            _text(self.draw, (b[0] + 4, yy + (size - int(size * 0.8)) * 0.5), s, int(size * 0.8), fill)
        return b


def _scale_bar(draw, view, x, y, metres, ticks, size=22):
    L = metres / view.mpp
    draw.rectangle([x - 6, y - 34, x + L + 70, y + 16], fill=(0, 0, 0, 150))
    draw.line([(x, y), (x + L, y)], fill=(255, 255, 255), width=5)
    for t in ticks:
        tx = x + t / view.mpp
        draw.line([(tx, y - 10), (tx, y + 6)], fill=(255, 255, 255), width=3)
    lab = f"{metres / 1000:g} km" if metres >= 1000 else f"{metres:g} m"
    _text(draw, (x + L + 10, y), lab, size, anchor="lm", stroke=2)


def _north_arrow(draw, x, y, size=70):
    draw.polygon([(x, y - size / 2), (x - size / 4, y + size / 2), (x, y + size / 4), (x + size / 4, y + size / 2)],
                 fill=(255, 255, 255), outline=(0, 0, 0))
    _text(draw, (x, y - size / 2 - 6), "N", 30, bold=True, anchor="ms")


def _fit_jpeg(img, path, max_bytes, q=90, q_min=60):
    import io
    while True:
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=q, optimize=True, progressive=True, subsampling=0 if q >= 88 else 2)
        if buf.tell() <= max_bytes or q <= q_min:
            break
        q -= 4
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(buf.getvalue())
    print(f"wrote {path} ({img.width} x {img.height}, {buf.tell() / 1e6:.2f} MB, quality {q})", flush=True)


# ---------------------------------------------------------------- map

def draw_map(args):
    from PIL import Image, ImageDraw
    fr = frame()
    W = args.width
    mpp = (BOX["east"] - BOX["west"]) / W
    H = int(round((BOX["north"] - BOX["south"]) / mpp))
    top, bottom = 96, 64
    view = View(BOX["west"], BOX["north"], mpp, W, H)
    E, N = view.grid()
    naip_doc = json.loads((OUT / "naip.tif.enu.json").read_text())
    k = max(1, int(round(mpp / abs(naip_doc["metres_per_pixel_in_frame"][0]) * 0.85)))
    naip = Raster("naip.tif", reduce=k)
    rgb = naip.sample(E.ravel(), N.ravel())[:3].reshape(3, H, W)
    hs = Raster("hillshade-1m.tif", reduce=max(1, int(mpp * 0.85))).sample(E.ravel(), N.ravel())[0].reshape(H, W)
    shade = np.nan_to_num(hs / 180.0, nan=1.0)
    a = 0.35
    img = np.clip(np.nan_to_num(rgb, nan=40) * (1 - a + a * shade)[None], 0, 255).astype(np.uint8)
    base = Image.fromarray(np.moveaxis(img, 0, -1), "RGB").convert("RGBA")

    over = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(over)
    # the 1 km lattice of the frame
    for e in range(int(BOX["west"]), int(BOX["east"]) + 1, 1000):
        x, _ = view.px(e, 0)
        d.line([(float(x), 0), (float(x), H)], fill=(255, 255, 255, 70), width=1)
    for n in range(int(BOX["south"]), int(BOX["north"]) + 1, 1000):
        _, y = view.px(0, n)
        d.line([(0, float(y)), (W, float(y))], fill=(255, 255, 255, 70), width=1)
    # roads, rivers, buildings (OpenStreetMap)
    osm = _osm(fr)
    for o in osm:
        t = o["tags"]
        pts = list(zip(*[v.tolist() for v in view.px(o["e"], o["n"])]))
        if len(pts) < 2:
            continue
        if t.get("highway") in ("trunk", "primary", "secondary"):
            d.line(pts, fill=(255, 140, 60, 200), width=4)
        elif t.get("highway") in ("path", "track", "bridleway", "footway"):
            d.line(pts, fill=(255, 255, 255, 110), width=2)
        elif t.get("waterway") == "river":
            d.line(pts, fill=(90, 200, 255, 150), width=3)
        elif t.get("building"):
            d.polygon(pts, fill=(255, 80, 80, 170), outline=(255, 255, 255, 230))
    base = Image.alpha_composite(base, over)

    frames, fixes = _poses()
    base = Image.alpha_composite(base, _cells_layer(view, frames, (W, H), (255, 214, 0, 70)))
    over = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(over)
    # the park's boundary
    rings = _park_rings(fr)
    for re_, rn in rings:
        x, y = view.px(re_, rn)
        if (x.max() < 0) or (x.min() > W) or (y.max() < 0) or (y.min() > H):
            continue
        pts = list(zip(x.tolist(), y.tolist()))
        d.line(pts, fill=(0, 0, 0, 200), width=9)
        d.line(pts, fill=(250, 250, 250, 255), width=4)
    for f in frames:
        _wedge(d, view, f["e"], f["n"], f["heading"], f["hfov"], 650, (255, 255, 255, 45), (255, 255, 255, 220), 3)
    base = Image.alpha_composite(base, over)

    d = ImageDraw.Draw(base)
    labels = Labels(d, W, H)
    for f in frames:
        x, y = (float(v) for v in view.px(f["e"], f["n"]))
        d.ellipse([x - 10, y - 10, x + 10, y + 10], fill=(255, 214, 0), outline=(0, 0, 0), width=3)
    for p in fixes:
        x, y = (float(v) for v in view.px(p["e"], p["n"]))
        d.polygon([(x, y - 14), (x + 14, y), (x, y + 14), (x - 14, y)], fill=(90, 220, 255), outline=(0, 0, 0))
    gx, gy = (float(v) for v in view.px(0, 0))
    d.rectangle([gx - 9, gy - 9, gx + 9, gy + 9], fill=(230, 40, 40), outline=(255, 255, 255), width=3)
    labels.boxes.append((gx - 12, gy - 12, gx + 12, gy + 12))
    for f in frames:
        x, y = (float(v) for v in view.px(f["e"], f["n"]))
        labels.boxes.append((x - 12, y - 12, x + 12, y + 12))
    for p in fixes:
        x, y = (float(v) for v in view.px(p["e"], p["n"]))
        labels.boxes.append((x - 15, y - 15, x + 15, y + 15))
    labels.place(gx, gy, ["ranch gate (0, 0)", "Moosehead Ranch"], 26, (255, 235, 235))
    for f in frames:
        x, y = (float(v) for v in view.px(f["e"], f["n"]))
        labels.place(x, y, [f["title"], f"{_short_time(f['time'])}  ({f['e']:.0f}, {f['n']:.0f})"], 24, (255, 230, 120))
    for p in fixes:
        x, y = (float(v) for v in view.px(p["e"], p["n"]))
        labels.place(x, y, [p["title"] + " (phone GPS)", f"{_short_time(p['time'])}  ({p['e']:.0f}, {p['n']:.0f})"],
                     24, (150, 230, 255))
    # buildings near the gate, the highway, the Snake: one label each where they are
    bl = [o for o in osm if o["tags"].get("building") and math.hypot(o["e"].mean(), o["n"].mean()) < 1500]
    if bl:
        be = np.concatenate([o["e"] for o in bl])
        bn = np.concatenate([o["n"] for o in bl])
        x, y = (float(v) for v in view.px(np.median(be), np.median(bn)))
        labels.place(x, y, [f"ranch buildings ({len(bl)}, OSM)"], 22, (255, 200, 200), gap=40)
    for key, test, name, colour in (
            ("road", lambda t: t.get("highway") in ("trunk", "primary"), None, (255, 190, 140)),
            ("river", lambda t: t.get("waterway") == "river" and "Snake" in t.get("name", ""), "Snake River",
             (160, 225, 255))):
        cand = [o for o in osm if test(o["tags"])]
        best = None
        for o in cand:  # the vertex nearest the box's middle band, inside the picture
            x, y = view.px(o["e"], o["n"])
            ok = (x > 200) & (x < W - 400) & (y > 200) & (y < H - 200)
            if ok.any():
                i = np.flatnonzero(ok)[len(np.flatnonzero(ok)) // 2]
                best = (float(x[i]), float(y[i]), o["tags"])
                break
        if best:
            t = best[2]
            lab = name or " / ".join(v for v in [t.get("ref", "").replace(";", " / "), t.get("name", "")] if v)
            labels.place(best[0], best[1], [lab or "highway"], 24, colour, gap=24)
    # which side of the white line is the park
    for e, n in ((2700.0, -1000.0), (2700.0, -1500.0), (-2600.0, -2300.0), (-1000.0, -2300.0)):
        x, y = (float(v) for v in view.px(e, n))
        if 0 < x < W and 0 < y < H:
            inside = _inside(rings, e, n)
            _text(d, (x, y), "inside the park" if inside else "outside the park", 24, (255, 255, 255), anchor="mm")
    # lattice labels
    for e in range(int(BOX["west"]) + 1000, int(BOX["east"]), 1000):
        x, _ = view.px(e, 0)
        _text(d, (float(x) + 4, 6), f"{e:+d}", 20, (230, 230, 230), stroke=2)
    for n in range(int(BOX["south"]) + 1000, int(BOX["north"]), 1000):
        _, y = view.px(0, n)
        _text(d, (6, float(y) - 4), f"{n:+d}", 20, (230, 230, 230), anchor="ls", stroke=2)
    _scale_bar(d, view, 60, H - 60, 1000, [0, 250, 500, 750, 1000])
    _north_arrow(d, W - 80, 110)
    # legend
    lx, ly = W - 700, H - 250
    d.rectangle([lx, ly, W - 20, H - 20], fill=(0, 0, 0, 170))
    d.ellipse([lx + 20, ly + 22, lx + 40, ly + 42], fill=(255, 214, 0), outline=(0, 0, 0), width=3)
    _text(d, (lx + 56, ly + 32), "a photograph's solved spot; wedge = its heading and width", 20, anchor="lm", stroke=2)
    d.rectangle([lx + 18, ly + 62, lx + 42, ly + 84], fill=(130, 110, 40), outline=(255, 214, 0), width=3)
    _text(d, (lx + 56, ly + 73), "where it could have been taken (the solve's region)", 20, anchor="lm", stroke=2)
    d.polygon([(lx + 30, ly + 100), (lx + 42, ly + 112), (lx + 30, ly + 124), (lx + 18, ly + 112)],
              fill=(90, 220, 255), outline=(0, 0, 0))
    _text(d, (lx + 56, ly + 112), "the phone's own GPS fix", 20, anchor="lm", stroke=2)
    d.line([(lx + 14, ly + 152), (lx + 46, ly + 152)], fill=(250, 250, 250), width=4)
    _text(d, (lx + 56, ly + 152), "Grand Teton National Park boundary (NPS)", 20, anchor="lm", stroke=2)
    d.line([(lx + 14, ly + 190), (lx + 46, ly + 190)], fill=(255, 140, 60), width=4)
    _text(d, (lx + 56, ly + 190), "highway; thin white: paths and tracks; red: buildings (OSM)", 20, anchor="lm",
          stroke=2)

    sheet = Image.new("RGB", (W, H + top + bottom), (18, 18, 18))
    sheet.paste(base.convert("RGB"), (0, top))
    d = ImageDraw.Draw(sheet)
    _text(d, (24, 40), "Where Jack rode: Moosehead Ranch, Grand Teton National Park", 38, bold=True, anchor="lm", stroke=0)
    _text(d, (24, 78), f"East and north in metres from the ranch gate, true north up, {mpp:.2f} m a pixel. "
          f"{len(frames)} solved photographs and {len(fixes)} phone fix(es) from poses.json, drawn "
          f"{datetime.now():%Y-%m-%d %H:%M}.", 22, (200, 200, 200), anchor="lm", stroke=0)
    dates = ", ".join(naip_doc.get("acquisition_dates", []))
    meta = json.loads((OUT / "dem-1m.meta.json").read_text())
    used = [p for p in meta["priority"] if meta["percent_of_padded_box"].get(p, 0) > 0.1]
    _text(d, (24, H + top + 32), f"Imagery: USDA NAIP {naip_doc.get('year')} ({dates}), 0.6 m. Shading: USGS 3DEP 1 m DEM "
          f"({'; then '.join(p.removeprefix('WY_') for p in used)}). Boundary: NPS Land Resources Division. "
          "Roads, paths, river, buildings: OpenStreetMap (ODbL).", 20, (190, 190, 190), anchor="lm", stroke=0)
    _fit_jpeg(sheet, args.out, 1_950_000)


# ---------------------------------------------------------------- candidates

def _chm_rgb(h):
    out = np.empty(h.shape + (3,), np.uint8)
    out[:] = CHM_NODATA_RGB
    lo = -np.inf
    for hi, col, _ in CHM_BINS:
        m = (h >= lo) & (h < hi)
        out[m] = col
        lo = hi
    return out


def candidates(args):
    from PIL import Image, ImageDraw
    fr = frame()
    cents = []
    names = (args.names or "").split("|") if args.names else []
    for i, s in enumerate(args.centres):
        v = [float(x) for x in s.split(",")]
        cents.append((v[0], v[1], v[2] if len(v) > 2 else 400.0, names[i] if i < len(names) else ""))
    P, gut, head = 800, 18, 64
    naip = Raster("naip.tif")
    hs = Raster("hillshade-1m.tif")
    chm = Raster("chm-0.5m.tif")
    dem = Raster("dem-1m.tif")
    dsrc = Raster("dem-1m-source.tif")
    priority = json.loads((OUT / "dem-1m.meta.json").read_text())["priority"]
    naip_doc = naip.doc
    frames, fixes = _poses()
    W = 3 * P + 4 * gut
    title_h, legend_h = 84, 110
    Hs = title_h + len(cents) * (head + P + gut) + legend_h
    sheet = Image.new("RGB", (W, Hs), (18, 18, 18))
    d = ImageDraw.Draw(sheet)
    _text(d, (gut, 44), "Candidate places for the Wyoming island, three ways", 36, bold=True, anchor="lm", stroke=0)
    rep = []
    for k, (ce, cn, size, name) in enumerate(cents):
        mpp = size / P
        y0 = title_h + k * (head + P + gut)
        view = View(ce - size / 2, cn + size / 2, mpp, P, P)
        E, N = view.grid()
        g = dem.sample(E.ravel(), N.ravel())[0]
        h_ground = np.where(np.isfinite(g), g, fr.h0)
        rgb = naip.sample(E.ravel(), N.ravel(), h_ground)[:3].reshape(3, P, P)
        sh = hs.sample(E.ravel(), N.ravel(), h_ground)[0].reshape(P, P)
        ch = chm.sample(E.ravel(), N.ravel(), h_ground, order=0)[0].reshape(P, P)
        panels = [np.moveaxis(np.clip(np.nan_to_num(rgb, nan=40), 0, 255).astype(np.uint8), 0, -1),
                  np.repeat(np.clip(np.nan_to_num(sh, nan=0), 0, 255).astype(np.uint8)[..., None], 3, -1),
                  _chm_rgb(ch)]
        sv = dsrc.sample(E.ravel(), N.ravel(), order=0)[0]
        sv = sv[np.isfinite(sv) & (sv > 0)].astype(int)
        lid = []
        for k_ in (np.bincount(sv).argsort()[::-1] if sv.size else []):
            if k_ > 0 and (sv == k_).mean() > 0.02:
                pj = priority[k_ - 1]
                dd = (chm.doc.get("projects", {}).get(pj) or {}).get("flown_days_utc") or []
                when = ""
                if dd:
                    a_, b_ = datetime.fromisoformat(dd[0]), datetime.fromisoformat(dd[-1])
                    when = (f"{a_:%b %Y}" if (a_.year, a_.month) == (b_.year, b_.month) else
                            f"{a_:%b}-{b_:%b %Y}" if a_.year == b_.year else f"{a_:%b %Y}-{b_:%b %Y}")
                short = pj.removeprefix("WY_").replace("_", " ")
                lid.append(f"{short} (flown {when})" if when else short)
        caps = [f"NAIP {naip_doc.get('year')} ({', '.join(naip_doc.get('acquisition_dates', []))}), 0.6 m",
                "hillshade of the USGS 1 m DEM (sun NW, 45 deg)",
                f"height above bare earth, 0.5 m; lidar {' + '.join(lid)}"]
        label = f"{name + '  ' if name else ''}({ce:.0f}, {cn:.0f}) from the gate, {size:.0f} m square"
        _text(d, (gut, y0 + head / 2), label, 28, (255, 230, 120), bold=True, anchor="lm", stroke=0)
        for j, arr in enumerate(panels):
            x0 = gut + j * (P + gut)
            im = Image.fromarray(arr, "RGB").convert("RGBA")
            ov = Image.new("RGBA", (P, P), (0, 0, 0, 0))
            od = ImageDraw.Draw(ov)
            pv = View(view.west, view.north, mpp, P, P)
            for f in frames:
                _wedge(od, pv, f["e"], f["n"], f["heading"], f["hfov"], size, (255, 255, 255, 25), (255, 255, 255, 160), 2)
            im = Image.alpha_composite(im, ov)
            if j == 0 and any(f["cells"] for f in frames):
                im = Image.alpha_composite(im, _cells_layer(pv, frames, (P, P), (255, 214, 0, 0)))
            pd = ImageDraw.Draw(im)
            for f in frames:
                x, y = (float(v) for v in pv.px(f["e"], f["n"]))
                if -20 < x < P + 20 and -20 < y < P + 20:
                    pd.ellipse([x - 8, y - 8, x + 8, y + 8], fill=(255, 214, 0), outline=(0, 0, 0), width=2)
                    if j == 0:
                        _text(pd, (x + 12, y), f["slug"] or f["title"], 20, (255, 230, 120), anchor="lm", stroke=2)
            for p in fixes:
                x, y = (float(v) for v in pv.px(p["e"], p["n"]))
                if -20 < x < P + 20 and -20 < y < P + 20:
                    pd.polygon([(x, y - 11), (x + 11, y), (x, y + 11), (x - 11, y)], fill=(90, 220, 255), outline=(0, 0, 0))
                    if j == 0:
                        _text(pd, (x + 14, y), "phone fix", 20, (150, 230, 255), anchor="lm", stroke=2)
            cx, cy = P / 2, P / 2
            pd.line([(cx - 14, cy), (cx - 4, cy)], fill=(255, 60, 60), width=3)
            pd.line([(cx + 4, cy), (cx + 14, cy)], fill=(255, 60, 60), width=3)
            pd.line([(cx, cy - 14), (cx, cy - 4)], fill=(255, 60, 60), width=3)
            pd.line([(cx, cy + 4), (cx, cy + 14)], fill=(255, 60, 60), width=3)
            _scale_bar(pd, pv, 24, P - 30, 50, [0, 10, 20, 30, 40, 50], 20)
            _text(pd, (12, 10), caps[j], 20, anchor="la", stroke=2)
            if j == 0:
                _text(pd, (P - 12, 12), "N", 26, bold=True, anchor="ra", stroke=2)
            sheet.paste(im.convert("RGB"), (x0, y0 + head))
        # numbers for the report: the height model within 50 m of the centre
        r = np.hypot(E - ce, N - cn) <= 50
        v = ch[r]
        ok = np.isfinite(v)
        if ok.any():
            q = v[ok]
            rep.append({"centre": [ce, cn], "name": name, "with_height_percent": round(float(ok.mean() * 100), 1),
                        "p50": round(float(np.median(q)), 2), "p90": round(float(np.percentile(q, 90)), 2),
                        "p99": round(float(np.percentile(q, 99)), 2), "max": round(float(q.max()), 2),
                        "bins_percent": {b[2]: round(float(((q >= lo) & (q < b[0])).mean() * 100), 1)
                                         for lo, b in zip([-np.inf] + [b[0] for b in CHM_BINS[:-1]], CHM_BINS)}})
    # legend
    ly = Hs - legend_h + 20
    x = gut
    _text(d, (x, ly + 18), "height above ground:", 22, anchor="lm", stroke=0)
    x += 230
    for hi, col, lab in CHM_BINS + [(None, CHM_NODATA_RGB, "no lidar return")]:
        d.rectangle([x, ly + 6, x + 26, ly + 30], fill=col, outline=(200, 200, 200))
        _text(d, (x + 34, ly + 18), lab, 20, anchor="lm", stroke=0)
        x += 44 + d.textlength(lab, font=_font(20)) + 18
    _text(d, (gut, ly + 62), "Yellow dots and white wedges: the solved photographs from poses.json (wedge = heading and "
          "field of view); yellow outline: the region each could have been taken from; red cross: the box's centre. "
          "True north up.", 20, (190, 190, 190), anchor="lm", stroke=0)
    _fit_jpeg(sheet, args.out, 3_900_000)
    print(json.dumps(rep, indent=1), flush=True)


# ---------------------------------------------------------------- main

def main(argv=None):
    ap = argparse.ArgumentParser(prog="wyoming_survey", description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("fetch")
    p.add_argument("--workers", type=int, default=6)
    p.set_defaults(fn=fetch)
    p = sub.add_parser("build")
    p.add_argument("--workers", type=int, default=8)
    p.add_argument("--only", choices=["dem", "naip", "chm"], action="append")
    p.set_defaults(fn=lambda a: build(a))
    p = sub.add_parser("map")
    p.add_argument("--width", type=int, default=3000)
    p.add_argument("--out", type=Path, default=MAP_JPG)
    p.set_defaults(fn=lambda a: draw_map(a))
    p = sub.add_parser("candidates")
    p.add_argument("centres", nargs="+", help="east,north[,size] in metres from the gate")
    p.add_argument("--names", help="labels for the centres, separated by |")
    p.add_argument("--out", type=Path, default=CAND_JPG)
    p.set_defaults(fn=lambda a: candidates(a))
    args = ap.parse_args(argv)
    args.fn(args)


if __name__ == "__main__":
    main(sys.argv[1:])

#!/usr/bin/env python3
"""The Holy Cities island's neighbours: the national PST LiDAR for Lazio, fetched, cut to the slab and laid on the island's frame.

Source: Ministero dell'Ambiente (MASE), Piano Straordinario di Telerilevamento Ambientale (PST-A), LiDAR Lazio, contract 140,
tile D41901245_0101 (lon 12.45-12.46, lat 41.90-41.91, flown 2 May 2008, "nadirale"), 1 m grids: DTM, first-return DSM and
last-return DSM. CC BY 4.0 (metadata m_amte:299FN3:d53d84c9-75c5-44fb-9d7e-88f4b22db95f). The grids are GeoTIFF, Float32,
EPSG:4326 at 1e-5 degrees (0.83 m east, 1.11 m north), nodata -9999.

    pipeline/.venv/bin/python pipeline/holy_cities_lidar.py fetch     # the download app's own backend, no session needed
    pipeline/.venv/bin/python pipeline/holy_cities_lidar.py cut       # writes terrain_cache/source/holy-cities/lidar-site.npz

FETCH. The app (https://sim.mase.gov.it/portalediaccesso/mappe/#/viewer/new, "Download Banca Dati PST") posts the layer of
its tile index (`pst:qu_lidar_1x1`, from its GeoServer proxy) and a WKT polygon to /core/api/pst-ms/cart, gets a cart id,
polls /core/api/pst-ms/cart/<id>/polling until each layer's file is ready, and links /core/api/pst-ms/download/<polygon
id>/<file id>. A MULTIPOLYGON of the whole tile is refused (POLYGON_ERROR); a POLYGON round the slab is cut to the tile
and the whole tile comes back. Polled every 30 s; three zips of about 4 MB, under source/holy-cities/pst/ (gitignored).

CUT. Every grid is sampled (bilinear) at the island's site coordinates (frame.ts site(): `along` metres down the axis
from the obelisk, east positive; `south` metres south of it), on a 1 m lattice over the slab and 50 m round it:
along -475..175, south -178..178. Heights stay orthometric as delivered; `datum` is the DTM at the paving round the
obelisk (the median of a ring 8 to 14 m from its axis), which is y = 0 in the island's frame. The DSM minus the DTM is
the height of what stands on the ground (`ndsm`). West of about lon 12.4528 (along < about -372) the tile has no data:
NaN there. The cut prints the heights it reads at a few named points as a check against the research notes
(dome 156.2 m, square 19.1 m, Sistine roof 75.8 m by GetFeatureInfo).
"""
import json, math, sys, time, urllib.request, zipfile
from pathlib import Path

import numpy as np
import rasterio
from scipy.ndimage import map_coordinates

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "terrain_cache" / "source" / "holy-cities"
PST = SRC / "pst"
OUT = SRC / "lidar-site.npz"
API = "https://sim.mase.gov.it/core/api/pst-ms"
UA = {"User-Agent": "Mozilla/5.0 (personal non-commercial research)"}

# frame.ts: the obelisk's axis, the axis bearing (plan.json frame.axis_bearing) and the slab
ORIGIN = (41.9022401, 12.4572610)
AXIS_BEARING = 88.34
SLAB = dict(a0=-425.0, a1=125.0, s0=-128.0, s1=128.0)
MARGIN = 50.0
STEP = 1.0

A, E2 = 6378137.0, 0.00669437999014
_s = math.sin(math.radians(ORIGIN[0]))
M_PER_LAT = (A * (1 - E2)) / (1 - E2 * _s * _s) ** 1.5 * math.pi / 180
M_PER_LON = A / math.sqrt(1 - E2 * _s * _s) * math.cos(math.radians(ORIGIN[0])) * math.pi / 180
AX, AZ = math.sin(math.radians(AXIS_BEARING)), -math.cos(math.radians(AXIS_BEARING))


def site_to_lonlat(a, s):
    """frame.ts site() then the frame's x (east), z (south) to longitude and latitude."""
    x = a * AX - s * AZ
    z = a * AZ + s * AX
    return ORIGIN[1] + x / M_PER_LON, ORIGIN[0] - z / M_PER_LAT


def get(url, data=None):
    req = urllib.request.Request(url, data=data, headers={**UA, **({"Content-type": "application/json; charset=UTF-8"} if data else {})})
    return urllib.request.urlopen(req, timeout=120).read()


def fetch():
    a0, a1, s0, s1 = SLAB["a0"] - MARGIN, SLAB["a1"] + MARGIN, SLAB["s0"] - MARGIN, SLAB["s1"] + MARGIN
    corners = [site_to_lonlat(a, s) for a, s in ((a0, s0), (a1, s0), (a1, s1), (a0, s1))]
    lo0, lo1 = min(c[0] for c in corners), max(c[0] for c in corners)
    la0, la1 = min(c[1] for c in corners), max(c[1] for c in corners)
    wkt = f"POLYGON(({lo0:.5f} {la0:.5f}, {lo1:.5f} {la0:.5f}, {lo1:.5f} {la1:.5f}, {lo0:.5f} {la1:.5f}, {lo0:.5f} {la0:.5f}))"
    cart = json.loads(get(f"{API}/cart", json.dumps([{"layer": "pst:qu_lidar_1x1", "polygon": wkt}]).encode()))["cart_id"]
    det = json.loads(get(f"{API}/cart/{cart}"))
    poly = det["polygons"][0]["id"]
    want = {l["name"] for l in det["polygons"][0]["layers"]}
    files, total = {}, {}
    for _ in range(60):
        for e in json.loads(get(f"{API}/cart/{cart}/polling")):
            if e["type"] == "layer-info-update": total[e["layer"]] = e["files_count"]
            elif e["type"] == "layer-file-ready": files.setdefault(e["layer"], {})[e["file_id"]] = e.get("file_extension")
            else: raise SystemExit(f"the app refused: {e}")
        print(time.strftime("%H:%M:%S"), "ready", {k: len(v) for k, v in files.items()}, "of", total, flush=True)
        if all(total.get(l) and len(files.get(l, {})) >= total[l] for l in want): break
        time.sleep(30)
    PST.mkdir(parents=True, exist_ok=True)
    for layer, fs in files.items():
        for fid, ext in fs.items():
            z = PST / f"{layer}_{fid}.{ext or 'zip'}"
            z.write_bytes(get(f"{API}/download/{poly}/{fid}"))
            zipfile.ZipFile(z).extractall(PST / z.stem)
            print("saved", z.name, z.stat().st_size)


def grid(kind):
    """The tile's grid of one kind ('DSMFirst', 'DSMLast', 'DTM') sampled on the site lattice."""
    path = next(PST.glob(f"*/lazio_140_*_{kind}.tiff"))
    with rasterio.open(path) as r:
        z = r.read(1).astype(np.float64)
        z[z == r.nodata] = np.nan
        t = r.transform
    a = np.arange(SLAB["a0"] - MARGIN, SLAB["a1"] + MARGIN + STEP / 2, STEP)
    s = np.arange(SLAB["s0"] - MARGIN, SLAB["s1"] + MARGIN + STEP / 2, STEP)
    S, Aa = np.meshgrid(s, a, indexing="ij")
    lon, lat = site_to_lonlat(Aa, S)
    col = (lon - t.c) / t.a - 0.5
    row = (lat - t.f) / t.e - 0.5
    out = map_coordinates(z, [row, col], order=1, mode="constant", cval=np.nan)
    return a, s, out


def cut():
    a, s, dsm = grid("DSMFirst")
    _, _, last = grid("DSMLast")
    _, _, dtm = grid("DTM")
    S, Aa = np.meshgrid(s, a, indexing="ij")
    r = np.hypot(Aa, S)
    ring = (r > 8) & (r < 14) & np.isfinite(dtm)
    datum = float(np.median(dtm[ring]))
    np.savez_compressed(OUT, a=a, s=s, dsm=dsm.astype(np.float32), last=last.astype(np.float32), dtm=dtm.astype(np.float32), datum=datum)
    print(f"{OUT.relative_to(ROOT.parent)}: {len(s)} x {len(a)} at {STEP} m; datum (paving round the obelisk) {datum:.2f} m")
    print(f"  no data west of along {a[np.isfinite(dsm).any(axis=0)].min():.0f}")

    def at(name, aa, ss):
        i, j = int(round((ss - s[0]) / STEP)), int(round((aa - a[0]) / STEP))
        print(f"  {name:28s} DSM {dsm[i, j]:7.2f}  DTM {dtm[i, j]:7.2f}  above the paving {dsm[i, j] - datum:6.2f}")
    at("the square at the obelisk", 12, 0)
    at("the dome's top (DOME_AXIS)", -322.86, 0)
    at("the Sistine's roof", -235, -84)
    at("the Propilei (north)", 140, -60)


if __name__ == "__main__":
    {"fetch": fetch, "cut": cut}[sys.argv[1] if len(sys.argv) > 1 else "cut"]()

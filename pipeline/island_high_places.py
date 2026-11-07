"""The High places island (the Hallstatt bowl): its ground, town and trees, from open records.

    python -m pipeline.island_high_places fetch [--refresh]
        network: windows of BEV's 1 m airborne-laser terrain and surface models (CC BY 4.0) read by HTTP range
        out of the two 50 km tiles that hold the lake, warped to the island's own flat map (LOCAL_SRS: metres east
        and north of the Evangelical church's tower, true north up), and the bowl's OpenStreetMap ways (ODbL).
        Everything lands in terrain_cache/source/hallstatt-als/ (gitignored) with a manifest.
    python -m pipeline.island_high_places inlay [--cut bowl-village]
        offline: the cut's inlay alone into <cut>/inlay/ (bake_inlay); the cut's own files are left as they are
    python -m pipeline.island_high_places bake [--cut NAME]
        offline: for each cut in CUTS writes site/public/_islands/high-places/<cut>/: heights.bin and heights.json in
        the engine's format (pipeline/island_heights.py), the bed under the lake included, and three rasters on the
        same grid: canopy.png (tree height), cover.png (rock, broadleaf, paved, depth), light.png (the minute the
        sun of 28 April 2025 first reaches each cell). What is drawn and not measured is listed in `stand_ins`.

The island's map. x east, y north, metres, origin 47.5622 N 13.6493 E. Over the 12 km the bowl spans a transverse
Mercator centred here is true to a few centimetres, so the cuts, the footprints and the sun all share one frame.
Heights are BEV's "Gebrauchshöhen Adria" (EPSG:5778); the lake stands near 508 m.
"""

import argparse
import hashlib
import json
import math
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from . import paths

ORIGIN = (47.5622, 13.6493)  # lat, lon
LOCAL_SRS = (f"+proj=tmerc +lat_0={ORIGIN[0]} +lon_0={ORIGIN[1]} +k=1 +x_0=0 +y_0=0 "
             "+ellps=GRS80 +units=m +no_defs")
SOURCE = paths.PIPELINE_DIR / "terrain_cache" / "source" / "hallstatt-als"
USER_AGENT = "jackriddle-site-pipeline/1.0 (personal photography site)"

BEV = {
    "dataset": "ALS DTM / ALS DSM Höhenraster 1 m, Stichtag 15.09.2025 (BEV, Bundesamt für Eich- und Vermessungswesen)",
    "url_template": "https://data.bev.gv.at/download/ALS/{kind}/20250915/ALS_{kind}_CRS3035RES50000mN2700000E{east}.tif",
    "tiles_east": ("4550000", "4600000"),
    "licence": "Creative Commons Attribution 4.0 International",
    "licence_url": "https://creativecommons.org/licenses/by/4.0/legalcode",
    "notice": "© BEV 2025, ALS-DTM and ALS-DSM, a cooperative product of the Austrian federal and state survey offices",
    "catalogue": "https://data.bev.gv.at/geonetwork/srv/metadata/99d7b0cc-7aa8-4217-b56f-667ef52e9c24",
    "surface": "DTM: bare ground; DSM: first return (roofs, treetops). Metres, EPSG:5778; water is flat at its level",
}
# name: (kind, xmin, ymin, xmax, ymax in the island's map, cell in metres, resampling)
WINDOWS = {
    "near-dtm": ("DTM", -1900, -3300, 2100, 1900, 1.0, "bilinear"),
    "near-dsm": ("DSM", -1900, -3300, 2100, 1900, 1.0, "bilinear"),
    "bowl-dtm": ("DTM", -4000, -4200, 5000, 8000, 2.0, "bilinear"),
    "bowl-dsm": ("DSM", -4000, -4200, 5000, 8000, 4.0, "bilinear"),
}
OVERPASS = "https://overpass-api.de/api/interpreter"
OSM_BBOX = (47.5244, 13.5960, 47.6341, 13.7159)  # S, W, N, E: the bowl window
OSM_QUERY = """[out:json][timeout:180];
(
  way["building"]({b});
  relation["building"]({b});
  way["man_made"~"pier|tower|chimney"]({b});
  way["highway"]({b});
  way["railway"]({b});
  way["waterway"]({b});
  way["natural"~"cliff|scree|bare_rock|wood|scrub|water"]({b});
  way["landuse"~"forest|meadow|grass|residential"]({b});
  relation["natural"="water"]({b});
  node["amenity"~"ferry_terminal|place_of_worship"]({b});
  way["amenity"="place_of_worship"]({b});
  node["natural"="peak"]({b});
);
out geom tags;"""


LAKE_LEVEL_M = 507.86  # the flat water of the 1 m terrain model; every island height is metres above this
PUBLIC = paths.REPO_ROOT / "site" / "public" / "_islands" / "high-places"

_A, _F = 6378137.0, 1 / 298.257222101  # GRS80
_E2 = _F * (2 - _F)


class IslandError(Exception):
    pass


def _meridian(phi):
    e2 = _E2
    return _A * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * phi
                 - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * math.sin(2 * phi)
                 + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * math.sin(4 * phi)
                 - (35 * e2 ** 3 / 3072) * math.sin(6 * phi))


def ll_to_xy(lat, lon):
    """Degrees to the island's map (metres east, north of ORIGIN): the same transverse Mercator as LOCAL_SRS."""
    phi, phi0, dl = math.radians(lat), math.radians(ORIGIN[0]), math.radians(lon - ORIGIN[1])
    n = _A / math.sqrt(1 - _E2 * math.sin(phi) ** 2)
    t, c, a = math.tan(phi) ** 2, _E2 / (1 - _E2) * math.cos(phi) ** 2, dl * math.cos(phi)
    x = n * (a + (1 - t + c) * a ** 3 / 6 + (5 - 18 * t + t * t + 72 * c - 58 * _E2 / (1 - _E2)) * a ** 5 / 120)
    y = _meridian(phi) - _meridian(phi0) + n * math.tan(phi) * (a * a / 2 + (5 - t + 9 * c + 4 * c * c) * a ** 4 / 24)
    return x, y


def load_window(name):
    """A fetched window as (heights[row, col] float32 in metres EPSG:5778, x0, y1, cell): the value at [r, c] is the
    ground at x = x0 + (c + 0.5) * cell east, y = y1 - (r + 0.5) * cell north of ORIGIN."""
    import numpy as np
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = None
    _, x0, _, _, y1, cell, _ = WINDOWS[name]
    with Image.open(SOURCE / f"{name}.tif") as im:
        a = np.asarray(im, dtype=np.float32)
    return a, float(x0), float(y1), float(cell)


def load_osm():
    return json.loads((SOURCE / "osm.json").read_text())["elements"]


def _now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _warp(name, refresh, log):
    kind, x0, y0, x1, y1, cell, how = WINDOWS[name]
    out = SOURCE / f"{name}.tif"
    urls = [BEV["url_template"].format(kind=kind, east=e) for e in BEV["tiles_east"]]
    if x1 <= 4000:  # the east tile begins about 4.3 km east of the origin
        urls = urls[:1]
    if out.exists() and not refresh:
        log(f"{name}: cached")
    else:
        tmp = out.with_suffix(".part.tif")
        cmd = ["gdalwarp", "-q", "-overwrite", "-t_srs", LOCAL_SRS, "-te", str(x0), str(y0), str(x1), str(y1),
               "-tr", str(cell), str(cell), "-r", how, "-srcnodata", "-9999", "-dstnodata", "-9999",
               "-ot", "Float32", "-of", "GTiff", "-co", "COMPRESS=DEFLATE", "-co", "PREDICTOR=3", "-co", "ZLEVEL=7",
               "-co", "TILED=YES", "-multi", "-wo", "NUM_THREADS=4", "-wm", "1024",
               "--config", "GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR",
               "--config", "GDAL_HTTP_MULTIRANGE", "YES", "--config", "GDAL_HTTP_MERGE_CONSECUTIVE_RANGES", "YES",
               "--config", "GDAL_HTTP_MAX_RETRY", "5", "--config", "GDAL_HTTP_RETRY_DELAY", "5",
               "--config", "VSI_CACHE", "TRUE", "--config", "GDAL_CACHEMAX", "1024",
               *[f"/vsicurl/{u}" for u in urls], str(tmp)]
        t = time.time()
        log(f"{name}: reading {kind} {x1 - x0:.0f} x {y1 - y0:.0f} m at {cell} m ...")
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0 or not tmp.exists():
            raise IslandError(f"{name}: gdalwarp failed: {r.stderr.strip()[-600:]}")
        tmp.replace(out)
        log(f"{name}: {out.stat().st_size / 1e6:.1f} MB in {time.time() - t:.0f} s")
    return {"file": out.name, "kind": kind, "window_m": [x0, y0, x1, y1], "cell_m": cell, "resampling": how,
            "urls": urls, "bytes": out.stat().st_size, "sha256": _sha(out)}


def _osm(refresh, log):
    out = SOURCE / "osm.json"
    q = OSM_QUERY.format(b=",".join(str(v) for v in OSM_BBOX))
    if out.exists() and not refresh:
        log("osm: cached")
    else:
        body = urllib.parse.urlencode({"data": q}).encode()
        last = None
        for i in range(6):
            try:
                req = urllib.request.Request(OVERPASS, data=body, headers={"User-Agent": USER_AGENT})
                with urllib.request.urlopen(req, timeout=240) as r:
                    data = r.read()
                json.loads(data)
                out.write_bytes(data)
                last = None
                break
            except Exception as e:  # busy, or a rate limit: wait and ask again
                last = e
                log(f"osm: {e}; waiting")
                time.sleep(20 * (i + 1))
        if last is not None:
            raise IslandError(f"osm: {last}")
        log(f"osm: {out.stat().st_size / 1e6:.1f} MB")
    d = json.loads(out.read_text())
    return {"file": out.name, "endpoint": OVERPASS, "query": q, "bbox_swne": OSM_BBOX,
            "osm_base": d.get("osm3s", {}).get("timestamp_osm_base"), "elements": len(d.get("elements", [])),
            "bytes": out.stat().st_size, "sha256": _sha(out),
            "licence": "Open Database License 1.0 (ODbL)", "licence_url": "https://www.openstreetmap.org/copyright",
            "notice": "© OpenStreetMap contributors"}


def fetch(refresh=False, only=None, log=print):
    SOURCE.mkdir(parents=True, exist_ok=True)
    man_path = SOURCE / "manifest.json"
    man = json.loads(man_path.read_text()) if man_path.exists() else {}
    man.update({"origin_lat_lon": ORIGIN, "local_srs": LOCAL_SRS, "bev": {k: v for k, v in BEV.items()}})
    man.setdefault("windows", {})
    for name in WINDOWS:
        if only and name not in only:
            continue
        man["windows"][name] = _warp(name, refresh, log)
        man["fetched_at"] = _now()
        man_path.write_text(json.dumps(man, indent=2, ensure_ascii=False) + "\n")
    if not only or "osm" in only:
        man["osm"] = _osm(refresh, log)
        man["fetched_at"] = _now()
        man_path.write_text(json.dumps(man, indent=2, ensure_ascii=False) + "\n")
    return man


# --- bake ---------------------------------------------------------------------------------

# The cuts Jack picks between. centre: x east, y north of ORIGIN; size: metres across (left to right, seen from
# the near edge) and deep (near edge to far edge); up: the compass bearing the far edge faces; cell: metres per
# height sample; master: which pair of windows it is cut from.
# The village's map extent: north from, to; east from (the far edge, up the wall), to (out on the lake). North -250
# to +330 holds the southernmost house of the old town (-241) and the tripod (55, 250) with 80 m to spare. The far
# edge was pushed up the wall for as long as the islands page's checks held at the opening view (def.ts: the slab
# whole and clear of the words through a full turn at a pull-back of 1.0, the houses across at least 700 CSS px, the
# Evangelical spire at least 25 px, water at most half the slab's top). At 35 degrees, with the lake edge at +250:
# far edge -300 at 1,600 m (spire 27.0 px, houses 777 px), -360 at 1,733 m (spire 24.7: fails), -420 at 1,920 m
# (22.0: fails). With the lake edge pulled in to +200 (the tripod still 145 m from it, the bed 37 m deep there):
# -300 at 1,579 m (27.4), -360 at 1,680 m (25.5, houses 752 px at azimuth 0, water 0.25), -420 at 1,868 m (22.4:
# fails). So -360 and +200: the wall cut in section 370 m above the lake, as high as the slab carries
VILLAGE_EXTENT = (-250.0, 330.0, -360.0, 200.0)
# The bowl-village cut's map extent (north from, to; east from, to) and its inlay's. The frame trace from the tripod
# (5,300 rays over the 1 m surface model, from VANTAGE_VIEW) hits the ground at east -1480 to +551 and north -3299
# to +245, so the morning's bowl (north -3100..700, east -1400..1300) can lose nothing to the south or west (100 m
# off either loses another 0.3 to 0.8% of the frame). The north stays: from the lake's north-east the slab's north
# face stood right beside the town at north +500. So it is trimmed on the lake side only, 300 m (11%): the far shore
# goes, the lake in front of the town stays 900 m wide; 3,800 x 2,400 m. The inlay is VILLAGE_EXTENT moved out to
# the 4 m lattice of the cut's drawn mesh (every second 2 m sample from the cut's south and west edges).
BOWL_VILLAGE = (-3100.0, 700.0, -1400.0, 1000.0)
VILLAGE_INLAY = (-252.0, 332.0, -360.0, 200.0)
# The whole town at 1 m (November 7, WIP; Jack's night review E1-E4: Lahn's school with the ground across its windows,
# Lahn's streets "bland patches of gravel", the top station sunk). From buildings.json's centroids: the three clusters
# of 30 or more houses at 60 m linking (the old town with the shore road and eastern Lahn, 508; western Lahn, 191; the
# row of boathouses on Lahn's shore, 38) and the Rudolfsturm's four, each centroid with 40 m to spare and each OSM
# footprint with 24 m (past INLAY_BLEND), the top station, the skywalk and the summit plan's place with 40 m; out
# (33): the Echerntal's hamlet, the Salzberg's high valley, Hallstatt Nord, single huts. On the 4 m lattice.
# (November 7, his review of the hallstatt-town branch, H1 and H2: north to the cut's own edge, so Hallstatt Nord's road
# and house stand on the survey. West to east -1392 too, for the Echerntal's 16 houses and the Salzberg valley's 8 (M18),
# was tried: +1.5 M triangles at the opening and its frame time 14 to 26% over main's; left on the 2 m ground.)
TOWN_INLAY = (-1420.0, 700.0, -1048.0, 408.0)


def _facing_west(n0, n1, e0, e1):
    """centre and size of a cut whose far edge faces west (up 270) over map north n0..n1 and east e0..e1."""
    return {"centre": ((e0 + e1) / 2, (n0 + n1) / 2), "size": (n1 - n0, e1 - e0), "up": 270.0}


CUTS = {
    # size is (left to right as seen from the near edge, depth toward the far edge); with up 270 the far edge faces
    # west, so size = (north-south, east-west) and the near edge is the lake side
    # the village (the default, October 8, round two): the old town alone, so that on the islands page the slab is
    # whole and below the words at its opening distance and the town is the subject. Map north and east from
    # VILLAGE_EXTENT below: the Marktplatz, both churches, Maria am Berg's terrace, the lakefront row and the tripod
    # with a margin, the wall behind the town cut in section at the far (west) edge, the lake about 150 m out
    "village": {**_facing_west(*VILLAGE_EXTENT), "cell": 1.0, "master": "near",
                "says": "the old town from the lake: the Marktplatz, the two churches, Maria am Berg, the lakefront row to beyond the tripod, the wall behind cut in section"},
    # the wider village (E1, October 8): map north -520..+560 (the old town's south end to beyond the tripod), east
    # -620..+440 (the wall 650 m behind the shore, cut in section at 570 m above the lake, to 400 m out on the lake).
    # On the lab page it holds; on the islands page it cannot clear the words at the page's most (1.6x)
    "village-wide": {"centre": (-90.0, 20.0), "size": (1080.0, 1060.0), "up": 270.0, "cell": 1.0, "master": "near",
                     "says": "the village from the lake: the old town from its south end to beyond the tripod, the wall behind it cut in section 650 m back, the lake to about 400 m out"},
    "town": {"centre": (-100.0, -100.0), "size": (1300.0, 1100.0), "up": 270.0, "cell": 1.0, "master": "near",
             "says": "tight on the town: the lakefront, the two churches, the funicular, the wall above the Rudolfsturm"},
    "bowl": {"centre": (-50.0, -1200.0), "size": (3800.0, 2700.0), "up": 270.0, "cell": 2.0, "master": "near",
             "says": "the town in its bowl: the lake's south basin, the town on its delta, Lahn, and the wall the stack photograph looks at, three kilometres down the shore"},
    # his cap (October 8): the bowl planed off at 760 m above the lake, where the forest gives way to rock and where the
    # stack photograph's top edge meets the wall in the middle of its frame (180 to 206 degrees: 543 to 711 m). The
    # far side was to be pulled in (east -950, north -2450), but traced over the 1 m survey from the tripod the
    # photograph's frame (192.8 +- 20.7 degrees) reaches east -1555 at its right edge (the Hirlatz flank above the
    # Echerntal) and north -3298 at its left (the far wall down the lake): that extent would lose 7.9% of the
    # frame's rays, the bowl's loses 1.1% (beyond the survey's window), so the bowl's extent is kept. The cap planes
    # 1.6% of the frame's rays (its top corners stand 758 to 937 m). Baked into heights.bin; canopy 0 where planed.
    "capped": {"centre": (-50.0, -1200.0), "size": (3800.0, 2700.0), "up": 270.0, "cell": 2.0, "master": "near", "cap_m": 760.0,
               "says": "his cap: the town in its bowl, planed off at 760 m above the lake where the forest meets the rock; the wall the stack photograph looks at kept to the top of its frame"},
    # the bowl with the village inlaid (round three's default, October 8, night: a slightly smaller bowl than that morning's, its village fully detailed). BOWL_VILLAGE above: the
    # morning's bowl less 300 m of the lake's far side, never trimmed where the stack photograph's frame needs it (the
    # wall it looks at down the shore, the Hirlatz flank to the west), with the village's extent (VILLAGE_INLAY)
    # baked again at 1 m (crowns 0.5 m) into inlay/
    "bowl-village": {**_facing_west(*BOWL_VILLAGE), "cell": 2.0, "master": "near",
                     "inlay": {"extent": TOWN_INLAY, "cell": 1.0, "crown": 0.5},
                     "says": "the town in its bowl at the village's detail: the lake's south basin and the road down it, the town on its delta, the wall the stack photograph looks at; the village inside at 1 m"},
    "lake": {"centre": (600.0, 1800.0), "size": (9600.0, 7200.0), "up": 270.0, "cell": 5.0, "master": "bowl",
             "says": "the whole lake from Obertraun to Steeg between the Plassen and the Sarstein"},
}
VANTAGE_LL = (47.56419, 13.65001)  # the tripod photograph's GPS (content.json): the phone's place, not the tripod's
# Where the tripod stood for the stack (good to about 8 m). Two churches fix it. In the stack photograph (30 mm on
# DX, a known field) the east end of Maria am Berg's choir stands at the frame's right edge, 17.4 degrees right of
# the Evangelical tower: that holds only along one arc out on the lake. On that arc, this is where the near
# boathouse falls just outside the frame and the whole foreground is water, as in the photograph: 190 m from the
# tower, 29 m from the phone's GPS fix. Checked on the model with both churches built: the choir comes into the top
# right corner here and is out of frame from every spot tried nearer the phone's fix. (Earlier spots, kept wrong
# for hours: (46, 222), which fitted the tower's size but loses the choir, and two by the bank from the phone's
# photograph of the tripod, taken 22 minutes before.) At 190 m the photograph's tower implies a spire about 48 m
# over the lake; the 1 m survey reads 44. Heading from where the tower sits in the frame (0.85 degrees right of
# centre), pitch from the far waterline. Jack to confirm on the choices page.
VANTAGE_XY = (55.0, 250.0)
VANTAGE_VIEW = {"heading_deg": 192.8, "pitch_deg": 2.3, "fov_v_deg": 26.8, "eye_m": 1.0, "aspect": 5390 / 3390}
CHURCH_XY = (28.8, 46.1)  # the Evangelical church's tower
LAKE_SEED_XY = (600.0, 0.0)  # open water off the town
LAKE_TOL_M = 1.2  # about the level: the survey's water tilts
LAKE_FLAT = 0.004  # metres per metre
BED = {"deep_m": 125.0, "north_m": 50.0, "north_from_y": 2600.0, "north_to_y": 5200.0,
       "slope_min": 0.12, "slope_max": 1.1, "shelf_m": 8.0, "shelf_slope": 0.1}
CANOPY_MIN_M = 1.5
CANOPY_STEP_M = 0.25
DAWN = {"from": "06:00", "minutes": 150, "step": 2}  # CEST, 28 April 2025
ROAD_M = {"primary": 6.5, "secondary": 6, "tertiary": 5.5, "residential": 3.6, "unclassified": 3.4, "service": 2.8,
          "pedestrian": 3, "living_street": 3.4, "track": 2.4, "footway": 1.5, "path": 1.1, "steps": 1.5,
          "cycleway": 2}


def _np():
    import cv2
    import numpy as np
    return np, cv2


def _lake_mask(dtm, x0, y1, cell):
    """The lake, and the plane of its surface. The survey's water is flattened but not level: it climbs about
    7 cm a kilometre toward Steeg. So water is ground with no slope near the lake's level, joined to open water
    off the town, and every height is then taken from the fitted plane of that water."""
    np, cv2 = _np()
    n = max(1, int(round(4.0 / cell)))  # the slope over about 8 m: a metre's ripple in the survey is not a slope
    sm = cv2.blur(dtm, (n, n)) if n > 1 else dtm
    gx = np.zeros_like(dtm)
    gy = np.zeros_like(dtm)
    gx[:, n:-n] = (sm[:, 2 * n:] - sm[:, :-2 * n]) / (2 * n * cell)
    gy[n:-n, :] = (sm[2 * n:, :] - sm[:-2 * n, :]) / (2 * n * cell)
    flat = ((np.hypot(gx, gy) < LAKE_FLAT) & (np.abs(dtm - LAKE_LEVEL_M) < LAKE_TOL_M)).astype(np.uint8)
    flat = cv2.morphologyEx(flat, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    _, lab = cv2.connectedComponents(flat, connectivity=4)
    c, r = int((LAKE_SEED_XY[0] - x0) / cell), int((y1 - LAKE_SEED_XY[1]) / cell)
    if lab[r, c] == 0:
        raise IslandError("the lake's seed is not on flat water")
    g = 2 * n + 1  # the slope test stops short of the shore by its own reach: grow back to the waterline
    water = cv2.dilate((lab == lab[r, c]).astype(np.uint8), np.ones((g, g), np.uint8)) > 0
    k0 = float(np.median(dtm[lab == lab[r, c]][::997]))
    water &= np.abs(dtm - k0) < 0.45
    rr, cc = np.nonzero(water)
    step = max(1, len(rr) // 200000)
    rr, cc = rr[::step], cc[::step]
    xs, ys = x0 + (cc + 0.5) * cell, y1 - (rr + 0.5) * cell
    A = np.stack([np.ones_like(xs), xs, ys], 1)
    k, *_ = np.linalg.lstsq(A, dtm[rr, cc].astype(np.float64), rcond=None)
    X = x0 + (np.arange(dtm.shape[1]) + 0.5) * cell
    Y = y1 - (np.arange(dtm.shape[0]) + 0.5) * cell
    plane = (k[0] + k[1] * X[None, :] + k[2] * Y[:, None]).astype(np.float32)
    return water, plane, [float(v) for v in k]


def _bed(dtm, water, y1, cell):
    """Depth below the lake's level, metres, drawn: no bathymetry of the lake is open. A glacial trough: from each
    shore the bed falls at the slope of the ground above that shore and flattens toward the basin's published depth
    (125 m in the south basin, shallower toward Steeg), with a wading shelf at the edge."""
    np, cv2 = _np()
    w8 = water.astype(np.uint8)
    d = cv2.distanceTransform(w8, cv2.DIST_L2, 5) * cell
    gy, gx = np.gradient(dtm, cell)
    slope = np.hypot(gx, gy)
    land = (~water).astype(np.float32)
    k = max(3, int(round(40 / cell)) | 1)
    num = cv2.blur(np.where(water, 0, slope).astype(np.float32), (k, k))
    den = cv2.blur(land, (k, k))
    near = np.where(den > 1e-3, num / np.maximum(den, 1e-3), 0.3)
    _, lab = cv2.distanceTransformWithLabels(w8, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    lut = np.zeros(int(lab.max()) + 1, dtype=np.float32)
    lut[lab[~water]] = near[~water]
    s0 = np.clip(lut[lab], BED["slope_min"], BED["slope_max"])
    sig = 150 / cell
    s0 = cv2.GaussianBlur(np.where(water, s0, 0).astype(np.float32), (0, 0), sig) / np.maximum(
        cv2.GaussianBlur(water.astype(np.float32), (0, 0), sig), 1e-3)
    rows = y1 - (np.arange(dtm.shape[0], dtype=np.float32) + 0.5) * cell
    t = np.clip((rows - BED["north_from_y"]) / (BED["north_to_y"] - BED["north_from_y"]), 0, 1)
    basin = (BED["deep_m"] + (BED["north_m"] - BED["deep_m"]) * t)[:, None]
    far = np.maximum(d - BED["shelf_m"], 0)
    depth = basin * (1 - np.exp(-s0 * far / basin)) + BED["shelf_slope"] * np.minimum(d, BED["shelf_m"])
    depth = cv2.GaussianBlur(depth.astype(np.float32), (0, 0), max(1.0, 6 / cell))
    return np.where(water, np.maximum(depth, 0.02), 0).astype(np.float32)


def _osm_px(elements, x0, y1, cell):
    """Each way's ring in a master's pixel coordinates, with its tags."""
    np, _ = _np()
    out = []
    for e in elements:
        g = e.get("geometry")
        if e.get("type") != "way" or not g:
            continue
        xy = np.array([ll_to_xy(p["lat"], p["lon"]) for p in g], dtype=np.float64)
        px = np.stack([(xy[:, 0] - x0) / cell, (y1 - xy[:, 1]) / cell], 1)
        out.append((e.get("tags", {}), px, e["id"]))
    return out


def _fbm(shape, cell, scale_m, seed):
    """Smooth value noise, 0..1, three octaves, the coarsest scale_m across."""
    np, cv2 = _np()
    rng = np.random.default_rng(seed)
    acc, amp, tot = np.zeros(shape, np.float32), 1.0, 0.0
    for o in range(3):
        s = scale_m / (2 ** o) / cell
        small = rng.random((int(shape[0] / s) + 3, int(shape[1] / s) + 3)).astype(np.float32)
        acc += amp * cv2.resize(small, (shape[1], shape[0]), interpolation=cv2.INTER_CUBIC)
        tot += amp
        amp *= 0.5
    return np.clip(acc / tot, 0, 1)


def _master(name, osm, log):
    """Everything a cut samples, on one master grid: ground with the drawn bed, canopy, cover, depth."""
    np, cv2 = _np()
    dtm, x0, y1, cell = load_window(f"{name}-dtm")
    dsm, _, _, dcell = load_window(f"{name}-dsm")
    if dsm.shape != dtm.shape:
        dsm = cv2.resize(dsm, (dtm.shape[1], dtm.shape[0]), interpolation=cv2.INTER_LINEAR)
    water, plane, k = _lake_mask(dtm, x0, y1, cell)
    depth = _bed(dtm, water, y1, cell)
    ground = np.where(water, -depth, dtm - plane).astype(np.float32)
    ways = _osm_px(osm, x0, y1, cell)
    built = np.zeros(dtm.shape, np.uint8)
    paved = np.zeros(dtm.shape, np.uint8)
    sub = 4  # rasterise with a quarter-pixel shift for clean edges
    for tags, px, _ in ways:
        pts = np.round(px * (1 << sub)).astype(np.int32)[None]
        if "building" in tags and len(px) >= 4:
            cv2.fillPoly(built, pts, 255, lineType=cv2.LINE_AA, shift=sub)
        elif "highway" in tags and tags.get("tunnel") != "yes":
            wm = ROAD_M.get(tags["highway"], 3.0)
            cv2.polylines(paved, pts, False, 255, max(1, int(round(wm / cell))), lineType=cv2.LINE_AA, shift=sub)
        elif tags.get("railway") in ("rail", "funicular", "narrow_gauge") and tags.get("tunnel") != "yes":
            cv2.polylines(paved, pts, False, 200, max(1, int(round(3.5 / cell))), lineType=cv2.LINE_AA, shift=sub)
    gy, gx = np.gradient(cv2.GaussianBlur(dtm, (0, 0), max(0.8, 2.0 / cell)), cell)
    slope_deg = np.degrees(np.arctan(np.hypot(gx, gy)))
    grow = max(1, int(round(2.5 / cell)))
    near_built = cv2.dilate(built, np.ones((2 * grow + 1, 2 * grow + 1), np.uint8)) > 40
    # a spire's flank is not a tree: nothing grows within 7 m of a church or a tower
    tall = np.zeros(dtm.shape, np.uint8)
    for tags, px, _ in ways:
        if len(px) >= 4 and (tags.get("building") in ("church", "chapel", "cathedral", "tower") or tags.get("man_made") == "tower"
                             or tags.get("amenity") == "place_of_worship"):
            cv2.fillPoly(tall, np.round(px * (1 << sub)).astype(np.int32)[None], 255, shift=sub)
    tg = max(1, int(round(7.0 / cell)))
    near_built |= cv2.dilate(tall, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * tg + 1, 2 * tg + 1))) > 0
    can = dsm - dtm
    can = cv2.medianBlur(can.astype(np.float32), 3)  # wires and birds
    # on a cliff a metre of misregistration reads as a tree: let the steepest ground take only tall, certain canopy
    can = can - np.clip((slope_deg - 55) / 20, 0, 1) * 9.0
    can[water | near_built | (can < CANOPY_MIN_M)] = 0
    can = np.clip(can, 0, 255 * CANOPY_STEP_M)
    has = cv2.GaussianBlur((can > 0).astype(np.float32), (0, 0), max(1.0, 3 / cell))
    rock = np.clip((slope_deg - 37) / 13, 0, 1) * (1 - np.clip(has * 1.6, 0, 1))
    rock[water] = 0
    # broadleaf against conifer is not in the survey: drawn as stands 60 to 200 m across that thin with height
    elev = dtm - plane
    leaf = np.clip(0.72 + 1.5 * (_fbm(dtm.shape, cell, 220.0, 7) - 0.5) - np.clip((elev - 250) / 700, 0, 1) * 0.6, 0, 1)
    # round the houses the ground is yard, gravel and paving, not meadow
    yk = 2 * int(round(4.0 / cell)) + 1
    yard = cv2.GaussianBlur(cv2.dilate(built, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (yk, yk))), (0, 0), max(1.0, 2.0 / cell))
    # on the delta the houses stand wall to wall on paving; up the slope each has its garden
    flat = np.clip(1.25 - slope_deg / 16.0, 0.35, 1.0)
    town = np.maximum(paved.astype(np.float32), yard.astype(np.float32) * flat * (150.0 / 255.0))
    cover = np.stack([rock * 255, leaf * 255, town,
                      np.clip(depth / BED["deep_m"], 0, 1) * 254 + water], -1)
    log(f"{name}: lake {water.mean() * dtm.size * cell * cell / 1e6:.2f} km2 in window, level {k[0]:.3f} m at the church, "
        f"tilt {math.hypot(k[1], k[2]) * 1e5:.1f} cm/km, bed to {depth.max():.0f} m, "
        f"canopy on {(can > 0).mean() * 100:.0f}%, rock on {(rock > 0.5).mean() * 100:.0f}%")
    return {"x0": x0, "y1": y1, "cell": cell, "ground": ground, "canopy": can.astype(np.float32),
            "cover": np.clip(cover, 0, 255).astype(np.float32), "surface": ground + can, "water": water}


def _trees(M, log):
    """Every crown of the near window: a tree top is a cell of the canopy that no cell within a crown's reach
    stands above (the reach grows with the tree). Returns rows of (x east, y north, ground, height, crown radius,
    broadleaf 0..1, seed 0..1): where each tree stands and how tall is the survey's; its kind is drawn."""
    np, cv2 = _np()
    cell = M["cell"]
    can = cv2.GaussianBlur(M["canopy"], (0, 0), 0.7 / cell)
    tops = np.zeros(can.shape, bool)
    for lo, hi, reach in ((2.5, 8, 1.2), (8, 16, 1.7), (16, 26, 2.3), (26, 80, 2.9)):
        k = 2 * int(round(reach / cell)) + 1
        peak = cv2.dilate(can, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
        tops |= (can >= peak - 1e-4) & (can >= lo) & (can < hi)
    rr, cc = np.nonzero(tops)
    h = M["canopy"][rr, cc]
    h = np.maximum(h, can[rr, cc])
    x = M["x0"] + (cc + 0.5) * cell
    y = M["y1"] - (rr + 0.5) * cell
    g = M["ground"][rr, cc]
    leaf = M["cover"][rr, cc, 1] / 255.0
    rng = np.random.default_rng(11)
    seed = rng.random(len(h)).astype(np.float32)
    # a stand is mixed: each tree is one kind, more often the stand's; tall thin crowns lean conifer
    kind = (leaf + (rng.random(len(h)) - 0.5) * 0.9 > 0.5).astype(np.float32)
    rad = np.where(kind > 0.5, 1.5 + 0.16 * h, 1.3 + 0.125 * h) * (0.9 + 0.2 * seed)
    out = np.stack([x, y, g, h, rad, kind, seed], 1).astype("<f4")
    log(f"trees: {len(out)} crowns in the near window, {kind.mean() * 100:.0f}% broadleaved, median {np.median(h):.0f} m")
    return out


CROWN_CELL = {"village": 0.5, "village-wide": 0.5, "town": 0.5, "bowl": 1.5, "capped": 1.5, "bowl-village": 1.5}  # metres per texel of the crown sheets; the whole-lake cut has none


def _crown_sheet(name, M, trees, log, c=None, cell=None, out=None):
    """The forest of a cut as two pictures the canopy is shaded from, finer than its height grid. Every surveyed
    tree is stamped as its crown (a dome for a beech, a cone for a spruce) at its surveyed place and height; where
    crowns overlap the taller wins the ground. crown-normal: the crowns' own facing (xyz * 0.5 + 0.5, y up, row 0 the
    far edge). crown-kind: R beech (255) or spruce (0), G the tree's own shade, B height / 64 m. Canopy that no
    surveyed crown covers (scrub, hedges) keeps the survey's height at about half and the stand's kind."""
    np, cv2 = _np()
    from PIL import Image
    c = c or CUTS[name]
    cell = cell or CROWN_CELL[name]
    W, D = c["size"]
    nx, nz = int(round(W / cell)), int(round(D / cell))
    b = math.radians(c["up"])
    fx, fy, rx, ry = math.sin(b), math.cos(b), math.cos(b), -math.sin(b)
    dx, dy = trees[:, 0] - c["centre"][0], trees[:, 1] - c["centre"][1]
    px = ((dx * rx + dy * ry) + W / 2) / cell - 0.5
    pz = (-(dx * fx + dy * fy) + D / 2) / cell - 0.5
    keep = np.nonzero((px > -24) & (px < nx + 24) & (pz > -24) & (pz < nz + 24))[0]
    px, pz = px[keep].astype(np.float32), pz[keep].astype(np.float32)
    h, rad = trees[keep, 3], trees[keep, 4]
    kind, seed = trees[keep, 5], trees[keep, 6]
    rp = (rad / cell).astype(np.float32)
    R = np.ceil(rp).astype(np.int32)
    ix, iz = np.round(px).astype(np.int64), np.round(pz).astype(np.int64)
    H = np.zeros(nz * nx, np.float32)
    own = np.full(nz * nx, -1, np.int32)

    def stamps():
        for rb in np.unique(R):
            sel = np.nonzero(R == rb)[0]
            for oz in range(-rb, rb + 1):
                for ox in range(-rb, rb + 1):
                    cx, cz = ix[sel] + ox, iz[sel] + oz
                    d = np.hypot(cx - px[sel], cz - pz[sel]) / rp[sel]
                    m = (d < 1) & (cx >= 0) & (cx < nx) & (cz >= 0) & (cz < nz)
                    if not m.any():
                        continue
                    t, dd = sel[m], d[m]
                    dome = 0.38 + 0.62 * np.sqrt(np.maximum(0, 1 - dd * dd))
                    cone = 0.1 + 0.9 * (1 - dd)
                    yield t, cz[m] * nx + cx[m], h[t] * np.where(kind[t] > 0.5, dome, cone)

    for t, idx, hh in stamps():
        np.maximum.at(H, idx, hh.astype(np.float32))
    for t, idx, hh in stamps():
        top = hh >= H[idx] - 1e-3
        own[idx[top]] = t[top]
    H, own = H.reshape(nz, nx), own.reshape(nz, nx)
    xw = ((np.arange(nx) + 0.5) / nx - 0.5) * W
    zw = ((np.arange(nz) + 0.5) / nz - 0.5) * D
    X = c["centre"][0] + xw[None, :] * rx - zw[:, None] * fx
    Y = c["centre"][1] + xw[None, :] * ry - zw[:, None] * fy
    args = (M["cell"], M["x0"], M["y1"], X, Y, cell)
    can = _sample(M["canopy"], *args)
    stand = _sample(np.ascontiguousarray(M["cover"][..., 1]), *args) / 255.0
    if c.get("cap_m") is not None:  # no crown stands on ground the cap planed off
        planed = _sample(M["ground"], *args) > c["cap_m"]
        H[planed] = 0
        can = np.where(planed, 0, can)
    free = own < 0
    H = np.where(free, can * 0.55, H)
    H = np.where((can <= 0.2) & free, 0, H)
    Hs = cv2.GaussianBlur(H, (0, 0), 0.6)
    gz, gx = np.gradient(Hs, cell)
    lim = 2.6  # steeper than this is a crown's rim: clamp, or the rim goes black on one side and white on the other
    gx, gz = np.clip(gx, -lim, lim), np.clip(gz, -lim, lim)
    k = 1 / np.sqrt(gx * gx + 1 + gz * gz)
    nrm = np.stack([-gx * k, k, -gz * k], -1) * 0.5 + 0.5
    kd = np.where(free, (stand > 0.5).astype(np.float32), kind[np.maximum(own, 0)])
    sd = np.where(free, 0.5, seed[np.maximum(own, 0)])
    kk = np.stack([kd, sd, np.clip(Hs / 64.0, 0, 1)], -1)
    out = out or PUBLIC / name
    Image.fromarray(np.clip(np.round(nrm * 255), 0, 255).astype(np.uint8), "RGB").save(out / "crown-normal.webp", quality=92, method=4)
    Image.fromarray(np.clip(np.round(kk * 255), 0, 255).astype(np.uint8), "RGB").save(out / "crown-kind.webp", quality=90, method=4)
    log(f"{name}: crown sheets {nx} x {nz} at {cell} m, {len(keep)} crowns, "
        + ", ".join(f"{f} {(out / f).stat().st_size / 1e6:.2f} MB" for f in ("crown-normal.webp", "crown-kind.webp")))
    return {"cell_m": cell, "width": nx, "height": nz}


def _sun_table():
    """The sun over the lake every DAWN['step'] minutes: (minutes after the start, altitude, azimuth), degrees."""
    from datetime import timedelta
    from .high_places_dawn import CEST, DAY_UTC, sun_at
    hh, mm = (int(v) for v in DAWN["from"].split(":"))
    t0 = DAY_UTC + timedelta(hours=hh, minutes=mm) - CEST
    out = []
    for m in range(0, DAWN["minutes"] + 1, DAWN["step"]):
        alt, az, _ = sun_at(t0 + timedelta(minutes=m), *ORIGIN)
        out.append((m, float(alt), float(az)))
    return out


def _sweep(h, cell, alt, az, edge=None):
    """Shadow height over a north-up grid for a sun in the eastern sky: S[r, c] is the height below which the
    ground at that cell is in shadow. Marches west from the east edge one column at a time, sliding along the
    sun's bearing. edge(c) gives the shadow height entering from outside for column c (three arrays: the values for
    the whole east column, and for rows entering at the top and the bottom), or nothing (open sky)."""
    np, _ = _np()
    rows, cols = h.shape
    ta = math.tan(math.radians(max(alt, -2.0)))
    sx, sy = math.sin(math.radians(az)), math.cos(math.radians(az))  # toward the sun: east, north
    if sx < 0.2:
        raise IslandError("the sweep is for a sun in the east")
    m = sy / sx  # north per metre east along the ray
    drop = cell * math.hypot(1.0, m) * ta
    shift = -m  # rows (south-positive) per column toward the east
    idx = np.arange(rows, dtype=np.float32)
    src = idx + shift
    lo = np.floor(src).astype(np.int64)
    f = (src - lo).astype(np.float32)
    ok = (lo >= 0) & (lo + 1 < rows)
    lo0, lo1 = np.clip(lo, 0, rows - 1), np.clip(lo + 1, 0, rows - 1)
    S = np.full((rows, cols), -1e9, np.float32)
    S[:, -1] = -1e9 if edge is None else edge["east"]
    for c in range(cols - 2, -1, -1):
        prev = np.maximum(h[:, c + 1], S[:, c + 1])
        v = prev[lo0] * (1 - f) + prev[lo1] * f
        if edge is None:
            v[~ok] = -1e9
        else:
            v[~ok] = (edge["top"][c + 1] if shift < 0 else edge["bottom"][c + 1])
        S[:, c] = v - drop
    return S


def _arrival(osm, log):
    """The minute after DAWN['from'] at which the sun first reaches each cell of the bowl's surface (trees and
    roofs included), on the bowl's 4 m grid: the near ridges from the laser survey, the far ones from Copernicus.

    `first`: the horizon is swept over the bare terrain (the survey's terrain model, then Copernicus), and each
    cell's surface (a crown's top, a roof) is lit once it stands above that terrain's shadow. Trees and roofs cast
    no shadow here: at a 10 degree sun a crown a little lower than the one east of it would count as unlit, and the
    forest's own roughness, not the ridges, darkened half the slope behind the town at 07:03, which his photograph
    has lit. A crown's own facing shades it in the material instead (the crown sheets).
    `surface` (light-surface.png, `?light=surface`): the earlier sweep, over the surface model itself."""
    np, cv2 = _np()
    from . import terrain
    dtm, x0, y1, cell = load_window("bowl-dtm")
    dsm, _, _, dcell = load_window("bowl-dsm")
    h = dsm - LAKE_LEVEL_M  # 4 m, the surface
    hc = dcell
    # the bare terrain on the surface's 4 m grid
    ht = cv2.resize(dtm, (dsm.shape[1], dsm.shape[0]), interpolation=cv2.INTER_AREA) - LAKE_LEVEL_M
    # the far field: Copernicus on a 60 m grid, 26 km east and 16 km either side of the bowl
    grid = terrain.read_dem(terrain.DEFAULT_CACHE / "source" / f"{terrain.cop30_tile_name(*ORIGIN)}.tif")
    g = np.asarray(grid.values, dtype=np.float32).reshape(grid.height, grid.width)
    fc = 60.0
    fx0, fy1, fcols, frows = -8000.0, 20000.0, int(34000 / fc), int(36000 / fc)
    xs = fx0 + (np.arange(fcols) + 0.5) * fc
    ys = fy1 - (np.arange(frows) + 0.5) * fc
    lat = ORIGIN[0] + ys / 111194.9
    lon = ORIGIN[1] + xs[None, :] / (111319.5 * np.cos(np.radians(lat))[:, None])
    mapx = ((lon - grid.lon0) / grid.dlon).astype(np.float32)
    mapy = np.repeat(((grid.lat0 - lat) / grid.dlat)[:, None], fcols, 1).astype(np.float32)
    far = cv2.remap(g, mapx, mapy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) - 504.47
    rows, cols = h.shape
    # where the bowl grid's east column and its top and bottom rows sit in the far grid
    ex = np.full(rows, (x0 + cols * hc - fx0) / fc - 0.5, np.float32)
    ey = ((fy1 - (y1 - (np.arange(rows) + 0.5) * hc)) / fc - 0.5).astype(np.float32)
    tx = ((x0 + (np.arange(cols) + 0.5) * hc - fx0) / fc - 0.5).astype(np.float32)
    ty_top = np.full(cols, (fy1 - y1) / fc - 0.5, np.float32)
    ty_bot = np.full(cols, (fy1 - (y1 - rows * hc)) / fc - 0.5, np.float32)
    first = np.full(h.shape, 255, np.uint8)
    first_s = np.full(h.shape, 255, np.uint8)
    table = _sun_table()
    for m, alt, az in table:
        if alt <= -0.6:
            continue
        Sf = _sweep(far, fc, alt, az)
        Sf = np.maximum(Sf, -1e6)
        edge = {"east": cv2.remap(Sf, ex[:, None], ey[:, None], cv2.INTER_LINEAR)[:, 0],
                "top": cv2.remap(Sf, tx[None], ty_top[None], cv2.INTER_LINEAR)[0],
                "bottom": cv2.remap(Sf, tx[None], ty_bot[None], cv2.INTER_LINEAR)[0]}
        v = min(254, int(round(m * 254 / DAWN["minutes"])))
        S = _sweep(ht, hc, alt, az, edge)  # the terrain's shadow
        new = (h >= S - 0.6) & (first == 255)
        first[new] = v
        S = _sweep(h, hc, alt, az, edge)  # the surface's own (the earlier raster)
        new = (h >= S - 0.6) & (first_s == 255)
        first_s[new] = v
    log(f"light: sun reaches {(first < 255).mean() * 100:.0f}% of the bowl by {DAWN['minutes']} min after {DAWN['from']} "
        f"(over the surface's own horizon {(first_s < 255).mean() * 100:.0f}%)")
    return {"x0": x0, "y1": y1, "cell": hc, "first": first, "first_surface": first_s, "table": table}


def _sample(arr, master_cell, mx0, my1, X, Y, out_cell, nearest=False):
    """arr on a master grid, read at map points X east, Y north (2-D arrays)."""
    np, cv2 = _np()
    a = arr
    ratio = out_cell / master_cell
    if ratio > 1.2 and not nearest:
        a = cv2.GaussianBlur(a, (0, 0), 0.45 * ratio)
    mapx = ((X - mx0) / master_cell - 0.5).astype(np.float32)
    mapy = ((my1 - Y) / master_cell - 0.5).astype(np.float32)
    return cv2.remap(a, mapx, mapy, cv2.INTER_NEAREST if nearest else cv2.INTER_LINEAR,
                     borderMode=cv2.BORDER_REPLICATE)


def world_of(cut, x, y):
    """Map metres to the cut's slab frame (the engine's: x right, z toward the near edge, origin at the centre)."""
    c = CUTS[cut]
    b = math.radians(c["up"])
    fx, fy = math.sin(b), math.cos(b)  # toward the far edge
    rx, ry = math.cos(b), -math.sin(b)  # to the right, seen from the near edge
    dx, dy = x - c["centre"][0], y - c["centre"][1]
    return dx * rx + dy * ry, -(dx * fx + dy * fy)


def _corner(c, sx, sz):
    """A corner of a cut in map metres: sx -1 left / +1 right, sz -1 far / +1 near (seen from the near edge)."""
    W, D = c["size"]
    b = math.radians(c["up"])
    fx, fy, rx, ry = math.sin(b), math.cos(b), math.cos(b), -math.sin(b)
    x, z = sx * W / 2, sz * D / 2
    return c["centre"][0] + x * rx - z * fx, c["centre"][1] + x * ry - z * fy


def _grid(name, c, M, light, out, log):
    """A cut's grid of samples from a master: heights.bin and the rasters on it, written into `out`."""
    np, cv2 = _np()
    from PIL import Image
    W, D = c["size"]
    w, hgt = int(round(W / c["cell"])) + 1, int(round(D / c["cell"])) + 1
    xw = (np.arange(w, dtype=np.float64) / (w - 1) - 0.5) * W
    zw = (np.arange(hgt, dtype=np.float64) / (hgt - 1) - 0.5) * D
    b = math.radians(c["up"])
    fx, fy, rx, ry = math.sin(b), math.cos(b), math.cos(b), -math.sin(b)
    X = c["centre"][0] + xw[None, :] * rx - zw[:, None] * fx
    Y = c["centre"][1] + xw[None, :] * ry - zw[:, None] * fy
    args = (M["cell"], M["x0"], M["y1"], X, Y, c["cell"])
    ground = _sample(M["ground"], *args)
    canopy = _sample(M["canopy"], *args)
    cover = np.stack([_sample(np.ascontiguousarray(M["cover"][..., k]), *args) for k in range(4)], -1)
    water = _sample(M["water"].astype(np.float32), *args) > 0.5
    cover[..., 3] = np.where(water, np.maximum(cover[..., 3], 1), 0)
    cap = c.get("cap_m")
    if cap is not None:  # the cap: ground above it planed off, and no canopy stands there
        planed = ground > cap
        ground = np.minimum(ground, cap).astype(np.float32)
        canopy = np.where(planed, 0, canopy).astype(np.float32)
        log(f"{name}: capped at {cap:.0f} m, {planed.mean() * 100:.1f}% of the slab planed")

    def arrival(a):
        f = _sample(a.astype(np.float32), light["cell"], light["x0"], light["y1"], X, Y, c["cell"])
        return cv2.GaussianBlur(f, (0, 0), max(0.8, 6.0 / c["cell"]))
    first = arrival(light["first"])
    first_s = arrival(light["first_surface"])
    out.mkdir(parents=True, exist_ok=True)
    lo, hi = float(ground.min()), float(ground.max())
    q = np.round((ground - lo) / (hi - lo) * 65535).astype("<u2")
    (out / "heights.bin").write_bytes(q.tobytes())
    Image.fromarray(np.clip(np.round(canopy / CANOPY_STEP_M), 0, 255).astype(np.uint8)).save(out / "canopy.png", optimize=True)
    c8 = np.clip(np.round(cover), 0, 255).astype(np.uint8)
    Image.fromarray(np.ascontiguousarray(c8[..., :3]), "RGB").save(out / "cover.png", optimize=True)
    Image.fromarray(np.ascontiguousarray(c8[..., 3])).save(out / "depth.png", optimize=True)
    Image.fromarray(np.clip(np.round(first), 0, 255).astype(np.uint8)).save(out / "light.png", optimize=True)
    Image.fromarray(np.clip(np.round(first_s), 0, 255).astype(np.uint8)).save(out / "light-surface.png", optimize=True)
    return w, hgt, lo, hi, q


def _bake_inlay(name, c, M, light, trees, out, log, folder="inlay"):
    """The cut's inlay at its own detail (cut.ts, Inlay): its own grid in the cut's frame, in out/<folder>/; its
    rectangle on the cut's frame lies on the drawn mesh's lattice (every second 2 m sample, cut.ts MESH_STEP). Also
    writes heights.orig.bin, the survey's own heights, which the fabric bake (island_high_places_fabric.py) carves the
    stair into heights.bin from. Returns the cut's heights.json `inlay` entry."""
    n0, n1, e0, e1 = c["inlay"]["extent"]
    ci = {**_facing_west(n0, n1, e0, e1), "cell": c["inlay"]["cell"]}
    xa, za = world_of(name, *_corner(ci, -1, -1))
    xb, zb = world_of(name, *_corner(ci, 1, 1))
    rect = [round(min(xa, xb), 3), round(min(za, zb), 3), round(max(xa, xb), 3), round(max(za, zb), 3)]
    lat = 2 * c["cell"]
    W, D = c["size"]
    for v, half in ((rect[0], W / 2), (rect[2], W / 2), (rect[1], D / 2), (rect[3], D / 2)):
        if abs(((v + half) / lat) - round((v + half) / lat)) > 1e-6:
            raise IslandError(f"{name}: the inlay's edge {v} is off the drawn mesh's {lat:g} m lattice")
    d = out / folder
    iw, ih, ilo, ihi, iq = _grid(f"{name}/{folder}", ci, M, light, d, log)
    (d / "heights.orig.bin").write_bytes(iq.tobytes())
    icrown = _crown_sheet(name, M, trees, log, c=ci, cell=c["inlay"]["crown"], out=d)
    clat = ORIGIN[0] + ci["centre"][1] / 111194.9
    clon = ORIGIN[1] + ci["centre"][0] / (111319.5 * math.cos(math.radians(clat)))
    (d / "heights.json").write_text(json.dumps({
        "$comment": "Written by pipeline/island_high_places.py; do not edit by hand.",
        "name": f"high-places/{name}/{folder}", "says": "the town at 1 m inside " + name,
        "width": iw, "height": ih, "size_m": list(ci["size"]), "cell_m": [ci["cell"], ci["cell"]], "encoding": "uint16-le",
        "min_m": round(ilo, 3), "max_m": round(ihi, 3), "sea_level_m": 0, "lake_level_m_above_adria": LAKE_LEVEL_M,
        "up_bearing_deg": ci["up"], "centre": {"lat": round(clat, 6), "lon": round(clon, 6)},
        "centre_map_m": list(ci["centre"]), "rect_in_cut": rect, "crown_sheets": icrown,
        "bin_sha256": hashlib.sha256(iq.tobytes()).hexdigest(),
        "layout": "as the cut's own files: row 0 the far edge, column 0 the left edge, samples on the border",
    }, indent=2, ensure_ascii=False) + "\n")
    return {"dir": folder, "rect": rect, "extent_map_m": {"north": [n0, n1], "east": [e0, e1]},
            "width": iw, "height": ih, "size_m": list(ci["size"]), "cell_m": [ci["cell"], ci["cell"]],
            "min_m": round(ilo, 3), "max_m": round(ihi, 3), "crown_sheets": icrown}


def _kept_inlays(out):
    """The village's own inlay (round three to November 6, VILLAGE_INLAY), kept beside the town's in inlay-village/
    for `?inlay=village` (cut.ts loadCut), when it is there."""
    v = out / "inlay-village" / "heights.json"
    return {"inlay_village": {"dir": "inlay-village", "rect": json.loads(v.read_text())["rect_in_cut"]}} if v.exists() else {}


def bake_inlay(name="bowl-village", log=print):
    """The cut's inlay alone, baked again into <cut>/inlay/ at CUTS[name]['inlay']['extent']: the cut's own files
    are left as they are, its heights.json has only its `inlay` entry replaced (and `inlay_village` set beside it,
    _kept_inlays). Then run the ortho and fabric bakes (island_high_places_fabric.py) on the new inlay."""
    c = CUTS[name]
    if not c.get("inlay"):
        raise IslandError(f"{name} has no inlay")
    osm = load_osm()
    M = _master(c["master"], osm, log)
    trees = _trees(M, log)
    light = _arrival(osm, log)
    out = PUBLIC / name
    inlay = _bake_inlay(name, c, M, light, trees, out, log)
    doc = json.loads((out / "heights.json").read_text())
    new = {}
    for k, v in doc.items():
        if k == "inlay_village":
            continue
        new[k] = inlay if k == "inlay" else v
        if k == "inlay":
            new.update(_kept_inlays(out))
    (out / "heights.json").write_text(json.dumps(new, indent=2, ensure_ascii=False) + "\n")
    log(f"{name}: inlay {inlay['width']} x {inlay['height']} over {inlay['rect']}")


def bake(only=None, log=print):
    np, cv2 = _np()
    from PIL import Image
    osm = load_osm()
    masters, light, trees = {}, None, None
    man = json.loads((SOURCE / "manifest.json").read_text())
    for name, c in CUTS.items():
        if only and name not in only:
            continue
        if c["master"] not in masters:
            masters[c["master"]] = _master(c["master"], osm, log)
            if c["master"] == "near":
                t = trees = _trees(masters["near"], log)
                PUBLIC.mkdir(parents=True, exist_ok=True)
                (PUBLIC / "trees.bin").write_bytes(t.tobytes())
                (PUBLIC / "trees.json").write_text(json.dumps({
                    "$comment": "Written by pipeline/island_high_places.py; do not edit by hand.",
                    "count": int(len(t)), "encoding": "float32-le, 7 per tree",
                    "fields": ["x east of the origin, m", "y north of the origin, m", "ground above the lake, m",
                               "height, m", "crown radius, m", "broadleaf (1) or conifer (0)", "seed 0..1"],
                    "origin_lat_lon": ORIGIN,
                    "stand_ins": ["Where each tree stands and its height are the laser survey's (crown tops of the surface model over the terrain model). Its kind and crown width are drawn."],
                }, indent=2) + "\n")
        if light is None:
            light = _arrival(osm, log)
        M = masters[c["master"]]
        W, D = c["size"]
        out = PUBLIC / name
        w, hgt, lo, hi, q = _grid(name, c, M, light, out, log)
        crown = _crown_sheet(name, M, trees, log) if name in CROWN_CELL and trees is not None else None
        inlay = _bake_inlay(name, c, M, light, trees, out, log) if c.get("inlay") and trees is not None else None
        vx, vz = world_of(name, *VANTAGE_XY)
        gx, gz = world_of(name, *ll_to_xy(*VANTAGE_LL))
        cx, cz = world_of(name, *CHURCH_XY)
        clat = ORIGIN[0] + c["centre"][1] / 111194.9
        clon = ORIGIN[1] + c["centre"][0] / (111319.5 * math.cos(math.radians(clat)))
        doc = {
            "$comment": "Written by pipeline/island_high_places.py; do not edit by hand.",
            "name": f"high-places/{name}", "says": c["says"],
            "width": w, "height": hgt, "size_m": [W, D], "cell_m": [c["cell"], c["cell"]], "encoding": "uint16-le",
            "min_m": round(lo, 3), "max_m": round(hi, 3), "sea_level_m": 0, "lake_level_m_above_adria": LAKE_LEVEL_M,
            "up_bearing_deg": c["up"], "centre": {"lat": round(clat, 6), "lon": round(clon, 6)},
            "centre_map_m": list(c["centre"]),
            **({"cap_m": c["cap_m"]} if "cap_m" in c else {}),
            "layout": "row 0 is the far edge (-z, facing up_bearing_deg); column 0 is the left edge (-x); samples on the border",
            "bin_sha256": hashlib.sha256(q.tobytes()).hexdigest(),
            "layers": {
                "canopy.png": f"8-bit, same grid: height of trees over the ground in steps of {CANOPY_STEP_M} m (surface model minus terrain model; roofs, water and anything under {CANOPY_MIN_M} m removed)",
                "cover.png": "RGB, same grid: R bare rock (steep ground with no canopy), G how broadleaved the forest is (drawn), B 255 on a road or path (OSM ways by class), up to 150 within 4 m of a building (yard; less on a slope, where it is garden)",
                "depth.png": "8-bit, same grid: 0 on land, else 1 + 253 * depth / 125 m",
                "crown-normal.webp, crown-kind.webp": "on their own finer grid (crown_sheets): every surveyed tree stamped as its crown; the crowns' facing (xyz * 0.5 + 0.5), and R beech or spruce, G the tree's own shade, B height / 64 m",
                **({"cap_m": "the height cap, metres above the lake: ground above it is planed off to it in heights.bin (the max), canopy and crowns are 0 there"} if "cap_m" in c else {}),
                "light.png": f"8-bit, same grid: when the sun first reaches the surface over the bare terrain's horizon (trees and roofs lit, casting no shadow), value * {DAWN['minutes']} / 254 minutes after {DAWN['from']} CEST on 28 April 2025; 255: not within the span",
                "light-surface.png": "the same, over the surface model's own horizon (trees and roofs shading one another): the earlier raster, ?light=surface",
            },
            "crown_sheets": crown,
            **({"inlay": inlay} if inlay else {}),
            **_kept_inlays(out),
            "sun": {"from": DAWN["from"], "zone": "CEST", "date": "2025-04-28", "step_min": DAWN["step"],
                    "alt_deg": [round(a, 3) for _, a, _ in light["table"]],
                    "az_deg": [round(z, 3) for _, _, z in light["table"]],
                    "engine": "NOAA solar position with refraction (pipeline/high_places_dawn.py)"},
            "places": {"vantage": {"x": round(vx, 2), "z": round(vz, 2), **VANTAGE_VIEW,
                                   "basis": "two churches in the stack photograph: the choir of Maria am Berg at the frame's right edge, 17.4 degrees right of the Evangelical tower, fixes an arc on the lake; on it, where the near boathouse is just out of frame and the foreground is water; 190 m from the tower, 29 m from the phone's GPS; good to about 8 m; Jack to confirm"},
                       "vantage_gps": {"x": round(gx, 2), "z": round(gz, 2), "basis": "the tripod photograph's GPS (the phone, 22 minutes before the stack)"},
                       "church": {"x": round(cx, 2), "z": round(cz, 2)}},
            "sources": [
                {**{k: BEV[k] for k in ("dataset", "licence", "licence_url", "notice", "catalogue", "surface")},
                 "files": [man["windows"][f"{c['master']}-{k}"] for k in ("dtm", "dsm")]},
                {k: man["osm"][k] for k in ("endpoint", "osm_base", "licence", "licence_url", "notice", "sha256")},
                {"dataset": "Copernicus DEM GLO-30 (ridges beyond the bowl, for the light's arrival)",
                 "notice": "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved"},
            ],
            "stand_ins": [
                f"The lake's bed is drawn, not measured: no bathymetry of the Hallstätter See is open. From each shore it falls at the slope of the ground above that shore and flattens toward {BED['deep_m']:.0f} m (the published greatest depth) in the south basin and {BED['north_m']:.0f} m toward Steeg, with a wading shelf {BED['shelf_m']:.0f} m wide at the edge.",
                "Which stands are broadleaved and which conifer is drawn (cover.png, G): the survey gives the height of the canopy, not its kind.",
                "The laser survey is BEV's release of 15 September 2025; the photograph is of 28 April 2025.",
            ],
        }
        (out / "heights.json").write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n")
        sizes = {f.name: f.stat().st_size for f in sorted(out.iterdir())}
        log(f"{name}: {w} x {hgt}, {lo:.1f} to {hi:.1f} m about the lake; " + ", ".join(f"{k} {v / 1e6:.2f} MB" for k, v in sizes.items()))


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = p.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("--refresh", action="store_true")
    f.add_argument("--only", action="append")
    b = sub.add_parser("bake")
    b.add_argument("--cut", action="append")
    i = sub.add_parser("inlay", help="the cut's inlay alone (bake_inlay)")
    i.add_argument("--cut", default="bowl-village")
    a = p.parse_args(argv)
    try:
        say = lambda *m: print("high-places island:", *m, file=sys.stderr, flush=True)  # noqa: E731
        if a.cmd == "fetch":
            fetch(a.refresh, a.only, log=say)
        elif a.cmd == "inlay":
            bake_inlay(a.cut, log=say)
        else:
            bake(a.cut, log=say)
    except IslandError as e:
        print(f"high-places island: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

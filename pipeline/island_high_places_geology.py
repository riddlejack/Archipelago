"""The High places island: what the ground is made of where each cut's faces cut it.

    python -m pipeline.island_high_places_geology fetch [--refresh]
        network: GeoSphere Austria's harmonised geological units of Austria at 1:50,000 (the einheiten_50 map
        service; for the bowl these are GK50 sheet 96 Bad Ischl, Schäffer 1982), its faults at 1:50,000 (INSPIRE
        GE_GeologicFault_50k), and the published N-S section through the town (Profil 8 of the Geologische Karte der
        Dachsteinregion 1:50,000, Mandl et al. 1998, from GeoSphere's digitised sections), all CC BY 4.0. Raw
        downloads land in terrain_cache/source/hallstatt-geology/ (gitignored) with a manifest.
    python -m pipeline.island_high_places_geology bake [--cut NAME]
        offline: for each cut writes site/public/_islands/high-places/<cut>/geology.png, geology-2.png and
        geology.json on the cut's own height grid (row 0 the far edge, column 0 the left edge, samples on the border),
        read by site/src/islands/high-places/cut-faces.ts for the cut faces and the planed tops.

What a sample holds, from the top down:
    the rind (geology-2.png R kind, G thickness): what lies on top, from the survey: forest soil under the forest,
        turf under meadow, scree on open ground at the angle of rest, made ground under the town's streets and yards,
        the bare rock's weathered skin, the lake bed's silt;
    the cover (geology.png R the unit at the surface where it is a loose deposit, B its thickness): talus, fans,
        moraine, rockfall, the lake's fill;
    the rock (geology.png G): the unit under the cover (the map's own where rock crops out, else the nearest rock
        unit the map shows), continuing down; under the Dachstein limestone, the section's Raibl beds and
        Wetterstein dolomite where its base (geology.json `structure`) rises above the slab's base.
    geology-2.png B: metres to the nearest mapped fault.
Thicknesses of soil, scree, talus and fill are not surveyed anywhere here: they are drawn from the survey's slope
and cover by the rules in RIND and COVER, and named as drawn in geology.json `stand_ins`.
"""

import argparse
import hashlib
import json
import math
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone

from . import paths
from .island_high_places import CUTS, LAKE_LEVEL_M, PUBLIC, ll_to_xy

SOURCE = paths.PIPELINE_DIR / "terrain_cache" / "source" / "hallstatt-geology"
USER_AGENT = "jackriddle-site-pipeline/1.0 (personal photography site)"
GIS = "https://gis.geosphere.at/maps/rest/services"
# every cut lies inside this (lon, lat): the whole-lake cut is the largest (map north -3000..6600, east -3000..4200)
BBOX = (13.58, 47.50, 13.73, 47.64)

SOURCES = {
    "units": {
        "dataset": "Geologische Einheiten Österreichs 1:50.000 (harmonised geological units, GeoSciML-Lite GeologicUnitView), GeoSphere Austria; "
                   "for the bowl: Geologische Karte der Republik Österreich 1:50.000, Blatt 96 Bad Ischl (Schäffer, 1982)",
        "service": f"{GIS}/geologie/einheiten_50/MapServer/0",
        "licence": "Creative Commons Attribution 4.0 International", "licence_url": "https://creativecommons.org/licenses/by/4.0/",
        "notice": "© GeoSphere Austria / CC BY 4.0",
    },
    "faults": {
        "dataset": "INSPIRE Geology: GeologicFault 1:50.000 (faults of the GK50 sheets), GeoSphere Austria",
        "service": f"{GIS}/inspire/GE_GeologicFault_50k/MapServer/0",
        "licence": "Creative Commons Attribution 4.0 International", "licence_url": "https://creativecommons.org/licenses/by/4.0/",
        "notice": "© GeoSphere Austria / CC BY 4.0",
    },
    "section": {
        "dataset": "Profil 8 (N-S through the Hallstätter See at Hallstatt to Ramsau) of the Geologische Karte der Dachsteinregion 1:50.000 "
                   "(Mandl, G. W. et al., Geologische Bundesanstalt, 1998), digitised by GeoSphere Austria (geologie/profile, Profillinien, OBJECTID 1066)",
        "url": "https://gis.geosphere.at/portal/sharing/rest/content/items/0ea3beb5d0fb4a38af557aa058c8e59e/data",
        "line_map_m": [[96, -15394], [177, 4720]],
        "licence": "Creative Commons Attribution 4.0 International (GeoSphere Austria's services and portal content)",
        "licence_url": "https://creativecommons.org/licenses/by/4.0/",
        "notice": "© GeoSphere Austria / CC BY 4.0",
        "read_with": "Erläuterungen zu Blatt 96 Bad Ischl (Mandl, van Husen & Lobitzer, GBA 2012): the Dachstein nappe's broad flexures, the "
                     "syncline south of the Weissenbach anticline that holds the Plassen blocks and continues east past Hallstatt",
    },
}

# ---- the units: codes in geology.png, matched from the harmonised set's name, lithology and description -------------
# kind: 'cover' (loose, Quaternary), 'rock', 'lake' (the map's polygon for the lake itself)
UNITS = [
    # code, key, label, kind, match(name, lithology, description)
    (1, "talus", "Hangschutt (slope scree, Holocene)", "cover", lambda n, l, d: n == "Hangablagerung"),
    (2, "fan", "Schwemmkegel, Schuttkegel (debris fans)", "cover", lambda n, l, d: (n == "Bach- und Flussablagerung" and l == "Schutt") or n == "Schwemmkegel"),
    (3, "gravel", "Jüngste Flussablagerungen, Wildbachschutt, terraces (stream gravel)", "cover",
     lambda n, l, d: n in ("Bach- und Flussablagerung", "Terrassensediment") or "Terrasse" in d or "Augenstein" in d),
    (4, "till", "Grundmoräne (ground moraine, Würm)", "cover", lambda n, l, d: n == "Moräne"),
    (5, "moraine", "Seitenmoräne, Endmoräne (lateral and end moraine)", "cover", lambda n, l, d: n == "Seitenmoräne"),
    (6, "rockfall", "Bergsturzmasse, Felssturz, Blöcke (rockfall)", "cover", lambda n, l, d: n == "Gravitative Massenbewegung"),
    (7, "slid", "Zerglittene Masse (slid ground)", "cover", lambda n, l, d: n == "Geologische Einheit unspezifiziert"),
    (8, "delta", "Deltasedimente", "cover", lambda n, l, d: n == "Deltaablagerung"),
    (9, "icemargin", "Eisrandstaukörper (ice-margin deposits)", "cover", lambda n, l, d: n == "Eisrandablagerung"),
    (10, "peat", "Sumpf, anmooriger Boden, Hochmoor (peat)", "cover", lambda n, l, d: n == "Vernässung" or l == "Torf"),
    (11, "lakefill", "the lake's fill under the survey's water (drawn)", "cover", lambda n, l, d: False),
    (20, "dachstein", "Dachsteinkalk, gebankt (Megalodontenfazies; Norian to ?Rhaetian)", "rock", lambda n, l, d: n == "Dachsteinkalk"),
    (21, "hallstatt", "Hallstätter Kalk (Hangendrot-, Hangendgraukalk, Roter Bankkalk)", "rock", lambda n, l, d: n == "Hallstätter Kalk"),
    (22, "haselgebirge", "Haselgebirge (clay breccia with salt, gypsum, anhydrite)", "rock", lambda n, l, d: n == "Haselgebirge"),
    (23, "allgaeu", "Allgäuschichten, calcareous-marly (Fleckenmergel)", "rock", lambda n, l, d: n == "Allgäu-Formation" and l == "Kalkmergel"),
    (24, "allgaeu-siliceous", "Allgäuschichten, mainly siliceous", "rock", lambda n, l, d: n == "Allgäu-Formation"),
    (25, "werfen", "Werfener Schichten (shale, sandstone, conglomerate)", "rock", lambda n, l, d: n == "Werfener Schichten"),
    (26, "zlambach", "Zlambachschichten (limestone, marl and clay)", "rock", lambda n, l, d: n == "Zlambach Schichten"),
    (27, "plassen", "Plassenkalk (Upper Jurassic)", "rock", lambda n, l, d: n == "Plassenkalk"),
    (28, "breccia", "Jurassic breccia, mainly of Dachstein limestone", "rock", lambda n, l, d: l == "Brekzie"),
    (29, "jura-red", "Adneter, Hierlatz and Klaus limestones (red Jurassic)", "rock", lambda n, l, d: n == "Unbenannte Einheit" and l == "Kalkstein (Kalk)"),
    (30, "radiolarite", "Radiolarit, Kieselkalk", "rock", lambda n, l, d: l == "Radiolarit"),
    (31, "reingraben", "Reingrabener Schiefer (Halobia shale)", "rock", lambda n, l, d: n == "Reingrabener Schiefer"),
    (32, "gutenstein", "Gutensteiner Kalk", "rock", lambda n, l, d: n == "Gutenstein-Formation" and l == "Kalkstein (Kalk)"),
    (33, "gutenstein-dol", "Gutensteiner Dolomit", "rock", lambda n, l, d: n == "Gutenstein-Formation"),
    (34, "steinalm", "Steinalmkalk", "rock", lambda n, l, d: n == "Steinalm-Formation"),
    (35, "poetschen", "Pötschenkalk", "rock", lambda n, l, d: n == "Pötschenkalk"),
    (36, "buntdolomit", "Buntdolomit", "rock", lambda n, l, d: n == "Unbenannte Einheit" and l == "Dolomit"),
    (37, "reifling", "Mergel (Reiflinger Niveau)", "rock", lambda n, l, d: n == "Unbenannte Einheit" and l == "Mergel"),
    (38, "gosau", "Gosaukonglomerat", "rock", lambda n, l, d: n == "Kreuzgraben-Formation"),
    (42, "hauptdolomit", "Hauptdolomit, Dachsteindolomit", "rock", lambda n, l, d: n in ("Hauptdolomit", "Dachsteindolomit")),
    (43, "tressenstein", "Tressensteinkalk (Upper Jurassic)", "rock", lambda n, l, d: n == "Tressensteinkalk"),
    (44, "pedata", "Pedataschichten, Pötschendolomit (dark limestone, dolomite, marl)", "rock", lambda n, l, d: n == "Pedata Schichten"),
    (45, "gosau-marl", "Gosaumergel und -sandstein", "rock", lambda n, l, d: n in ("Gosau-Gruppe", "Obere Gosau-Subgruppe")),
    # under the Dachstein limestone, from the section (not at the surface anywhere on the cuts)
    (40, "wetterstein", "Wettersteindolomit (and under the Dachstein limestone, from the section)", "rock", lambda n, l, d: n == "Wettersteindolomit"),
    (41, "raibl", "Raibler Schichten (and the shale and marl between the two, from the section)", "rock", lambda n, l, d: n == "Nordalpine Raibler Schichten"),
    (39, "rock", "other rock of the map", "rock", lambda n, l, d: True),
]
CODE = {key: code for code, key, *_ in UNITS}
KIND = {code: kind for code, _, _, kind, _ in UNITS}

# The lake on the harmonised set is a polygon of 'Geologische Einheit unspezifiziert' described as 'Zerglittene Masse'
# (slid ground), plainly the lake's outline (it is the Hallstätter See from Steeg to Obertraun). Such a polygon is read
# as the lake when more than this share of it lies under the survey's water; the smaller ones are real slid ground.
LAKE_SHARE = 0.5

# ---- the rind (geology-2.png R): what lies on top, from the survey (slope, cover.png, canopy.png, depth.png) -------
RIND = {"skin": 0, "forest": 1, "turf": 2, "scree": 3, "made": 4, "silt": 5}
RIND_STEP_M = 0.02
# ---- the cover's thickness (geology.png B), drawn: (metres per metre from the nearest rock unit, least, most) ------
COVER_STEP_M = 0.5
COVER = {
    "talus": (0.22, 1.5, 30.0),
    "fan": (0.12, 3.0, 35.0),
    "gravel": (0.12, 2.0, 25.0),
    "till": (0.08, 2.0, 18.0),
    "moraine": (0.15, 4.0, 25.0),
    "rockfall": (0.20, 4.0, 40.0),
    "slid": (0.15, 5.0, 60.0),
    "delta": (0.25, 5.0, 80.0),
    "icemargin": (0.15, 5.0, 40.0),
    "peat": (0.05, 1.0, 4.0),
}
FAULT_STEP_M = 0.25
# The structure: the Dachstein limestone's beds lie parallel to its base, read off Profil 8 along the line through the
# town; across that line they dip east toward the lake (GK50 96's strike-and-dip symbols round the town strike N to NNE
# and dip east; their plain symbol is the series' 5-30 degree class and the angle is not legible in the scan: 10 taken)
EAST_DIP_DEG = 10.0
PROFILE_E_M = 140.0  # where the section's line runs, metres east of the origin
RAIBL_M = 30.0  # the Raibl beds' thickness in the section (its thin brown band), metres

# Profil 8 as drawn (pixels of the digitised image, 2558 x 396): the section's ends and its scale, fitted to the 1 m
# survey along the line (the drawn ground matches BEV's within about 10 px from Lahn to 1,500 m on the Hirlatz flank)
PROFILE_PX = {"x_north_end": 290.0, "m_per_px_x": 9.81, "y_sea_level": 289.0, "m_per_px_y": 9.554}


class GeologyError(Exception):
    pass


def _now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _sha(b):
    return hashlib.sha256(b).hexdigest()


def _get(url, params=None, timeout=180):
    if params:
        url = url + "?" + urllib.parse.urlencode(params)
    last = None
    for i in range(5):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read(), url
        except Exception as e:  # a busy service: wait and ask again
            last = e
            time.sleep(10 * (i + 1))
    raise GeologyError(f"{url}: {last}")


def _query(layer_url, bbox):
    """Every feature of an ArcGIS layer intersecting a lon/lat box, as GeoJSON in WGS84 (paged)."""
    feats, offset, urls = [], 0, []
    while True:
        body, url = _get(layer_url + "/query", {
            "geometry": ",".join(str(v) for v in bbox), "geometryType": "esriGeometryEnvelope", "inSR": 4326,
            "spatialRel": "esriSpatialRelIntersects", "outFields": "*", "outSR": 4326, "f": "geojson",
            "resultOffset": offset, "resultRecordCount": 1000, "orderByFields": "OBJECTID"})
        d = json.loads(body)
        if "error" in d:
            raise GeologyError(f"{layer_url}: {d['error']}")
        urls.append(url)
        page = d.get("features", [])
        feats += page
        if len(page) < 1000:
            break
        offset += len(page)
    return {"type": "FeatureCollection", "features": feats}, urls


def fetch(refresh=False, log=print):
    SOURCE.mkdir(parents=True, exist_ok=True)
    man_path = SOURCE / "manifest.json"
    man = json.loads(man_path.read_text()) if man_path.exists() else {}
    for key, layer in (("units", SOURCES["units"]["service"]), ("faults", SOURCES["faults"]["service"])):
        out = SOURCE / f"{key}.geojson"
        if out.exists() and not refresh:
            log(f"{key}: cached")
        else:
            d, urls = _query(layer, BBOX)
            out.write_text(json.dumps(d, ensure_ascii=False))
            man[key] = {**SOURCES[key], "file": out.name, "bbox_lon_lat": BBOX, "features": len(d["features"]),
                        "queries": urls, "fetched_at": _now(), "sha256": _sha(out.read_bytes())}
            log(f"{key}: {len(d['features'])} features")
    out = SOURCE / "profil-8.png"
    if out.exists() and not refresh:
        log("section: cached")
    else:
        body, url = _get(SOURCES["section"]["url"])
        out.write_bytes(body)
        man["section"] = {**SOURCES["section"], "file": out.name, "fetched_at": _now(), "sha256": _sha(body)}
        log(f"section: {len(body) / 1e3:.0f} kB")
    man_path.write_text(json.dumps(man, indent=2, ensure_ascii=False) + "\n")
    return man


# --- bake ------------------------------------------------------------------------------------------------------------

def _np():
    import numpy as np
    from scipy import ndimage
    return np, ndimage


def unit_code(props):
    n, l, d = props.get("geologicUnitName") or "", props.get("representativeLithology") or "", props.get("description") or ""
    for code, _, _, _, match in UNITS:
        if match(n, l, d):
            return code
    return CODE["rock"]


def structure(log):
    """The Dachstein limestone's base along Profil 8, metres above the Adriatic by map north (every 50 m)."""
    np, ndimage = _np()
    from PIL import Image
    im = np.asarray(Image.open(SOURCE / "profil-8.png").convert("RGB")).astype(int)
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    # the Wetterstein dolomite under it is drawn in pink (about 230, 180, 238)
    pink = (r > 200) & (b > 215) & (g > 150) & (g < 205)
    P = PROFILE_PX
    xs, base = [], []
    for x in range(int(P["x_north_end"]), im.shape[1]):
        rows = np.where(pink[:, x])[0]
        if len(rows) < 6:
            continue
        xs.append(x)
        base.append((P["y_sea_level"] - rows.min()) * P["m_per_px_y"])
    xs, base = np.array(xs, float), np.array(base, float)
    # a label or a fault line across a column: take the running median over 15 columns (150 m)
    med = ndimage.median_filter(base, size=15, mode="nearest")
    n_of_x = 4720.0 - (xs - P["x_north_end"]) * P["m_per_px_x"]
    grid = np.arange(-15000.0, 4701.0, 50.0)
    order = np.argsort(n_of_x)
    f = np.interp(grid, n_of_x[order], med[order])
    f = ndimage.gaussian_filter1d(f, 3.0, mode="nearest")  # 150 m: the section's faults become steep flexures
    log(f"structure: Dachstein limestone's base {f.min():.0f} to {f.max():.0f} m asl along the section; at the town {np.interp(0, grid, f):.0f} m")
    return grid, f


def _load_cut_rasters(name, np):
    from PIL import Image
    d = json.loads((PUBLIC / name / "heights.json").read_text())
    src = "bowl" if name == "capped" else name  # the capped cut is the bowl planed: its surface is the bowl's
    s = json.loads((PUBLIC / src / "heights.json").read_text())
    if (s["width"], s["height"]) != (d["width"], d["height"]):
        raise GeologyError(f"{name}: the bowl's grid differs")
    w, h = d["width"], d["height"]
    raw = np.fromfile(PUBLIC / src / "heights.bin", dtype="<u2").reshape(h, w)
    ground = s["min_m"] + raw.astype(np.float64) * (s["max_m"] - s["min_m"]) / 65535
    cover = np.asarray(Image.open(PUBLIC / src / "cover.png").convert("RGB")).astype(np.float64)
    canopy = np.asarray(Image.open(PUBLIC / src / "canopy.png")).astype(np.float64) * 0.25
    depth = np.asarray(Image.open(PUBLIC / src / "depth.png")).astype(np.float64)
    if depth.ndim == 3:
        depth = depth[..., 0]
    depth_m = np.where(depth > 0, (depth - 1) * 125.0 / 253.0, 0.0)
    return d, ground, cover, canopy, depth_m


def _frame(d):
    """map (east, north) <-> the cut's grid (i across, j along, fractional), as cut.ts has it."""
    W, D = d["size_m"]
    w, h = d["width"], d["height"]
    ce, cn = d["centre_map_m"]
    b = math.radians(d["up_bearing_deg"])
    fx, fy, rx, ry = math.sin(b), math.cos(b), math.cos(b), -math.sin(b)

    def to_ij(e, n):
        de, dn = e - ce, n - cn
        x = de * rx + dn * ry
        z = -(de * fx + dn * fy)
        return (x / W + 0.5) * (w - 1), (z / D + 0.5) * (h - 1)

    def to_map(i, j):
        x = (i / (w - 1) - 0.5) * W
        z = (j / (h - 1) - 0.5) * D
        return ce + x * rx - z * fx, cn + x * ry - z * fy

    return to_ij, to_map


def _lake_polygons(units, np, log):
    """Which of the 'unspecified' polygons are the lake: their share under the whole-lake cut's water."""
    from shapely.geometry import shape
    import shapely
    d = json.loads((PUBLIC / "lake" / "heights.json").read_text())
    from PIL import Image
    dep = np.asarray(Image.open(PUBLIC / "lake" / "depth.png"))
    if dep.ndim == 3:
        dep = dep[..., 0]
    to_ij, _ = _frame(d)
    lake = set()
    rng = np.random.default_rng(7)
    for k, f in enumerate(units["features"]):
        if (f["properties"].get("geologicUnitName") or "") != "Geologische Einheit unspezifiziert":
            continue
        g = shapely.transform(shape(f["geometry"]), lambda a: np.array([ll_to_xy(lat, lon) for lon, lat in a]))
        x0, y0, x1, y1 = g.bounds
        pts = np.stack([rng.uniform(x0, x1, 4000), rng.uniform(y0, y1, 4000)], -1)
        inside = shapely.contains_xy(g, pts[:, 0], pts[:, 1])
        pts = pts[inside]
        if not len(pts):
            continue
        i, j = to_ij(pts[:, 0], pts[:, 1])
        ok = (i >= 0) & (i <= d["width"] - 1) & (j >= 0) & (j <= d["height"] - 1)
        if not ok.any():
            continue
        wet = dep[np.round(j[ok]).astype(int), np.round(i[ok]).astype(int)] > 0
        share = wet.mean()
        log(f"  'unspecified' polygon {f['properties'].get('OBJECTID')}: {g.area / 1e6:.2f} km2, {share * 100:.0f}% under the survey's water"
            + (" -> the lake" if share > LAKE_SHARE else " -> slid ground"))
        if share > LAKE_SHARE:
            lake.add(k)
    return lake


def bake_cut(name, units, faults, lake_ids, struct, log):
    np, ndimage = _np()
    from PIL import Image, ImageDraw
    import shapely
    from shapely.geometry import shape
    d, ground, cover, canopy, depth_m = _load_cut_rasters(name, np)
    w, h = d["width"], d["height"]
    cell = d["cell_m"][0]
    to_ij, to_map = _frame(d)
    # a margin round the grid, so a deposit cut by the border knows how far the rock lies outside it
    m = int(math.ceil(300.0 / cell))
    W2, H2 = w + 2 * m, h + 2 * m
    surf = Image.new("L", (W2, H2), 0)
    lakeimg = Image.new("L", (W2, H2), 0)
    ds, dl = ImageDraw.Draw(surf), ImageDraw.Draw(lakeimg)
    # larger polygons first, so the smaller ones inside them (and their holes' contents) are drawn over
    polys = []
    for k, f in enumerate(units["features"]):
        g = shapely.transform(shape(f["geometry"]), lambda a: np.array([ll_to_xy(lat, lon) for lon, lat in a]))
        polys.append((g.area, k, g, f["properties"]))
    polys.sort(key=lambda t: -t[0])
    for _, k, g, props in polys:
        code = unit_code(props)
        for part in (g.geoms if hasattr(g, "geoms") else [g]):
            ring = [tuple(v + m for v in to_ij(e, n)) for e, n in part.exterior.coords]
            if k in lake_ids:
                dl.polygon(ring, fill=255)
                ds.polygon(ring, fill=0)
            else:
                ds.polygon(ring, fill=code)
            for hole in part.interiors:  # (the hole's own unit is its own polygon, drawn after if smaller)
                ds.polygon([tuple(v + m for v in to_ij(e, n)) for e, n in hole.coords], fill=0)
    S = np.asarray(surf).astype(np.int32)
    # the survey's water on the padded grid (the cut's own; outside the cut, the map's lake)
    water = np.asarray(lakeimg) > 0
    wet = depth_m > 0
    water[m:m + h, m:m + w] = wet
    # land the map leaves blank or calls lake: the nearest land unit
    land_code = np.where((S > 0), S, 0)
    if (land_code == 0).any() and (land_code > 0).any():
        _, (ii, jj) = ndimage.distance_transform_edt(land_code == 0, return_indices=True)
        filled = land_code[ii, jj]
    else:
        filled = land_code
    surface = filled.copy()
    is_rock = np.isin(surface, [c for c, k in KIND.items() if k == "rock"])
    # the rock under the cover: the nearest rock unit
    dist_rock_px, (ri, rj) = ndimage.distance_transform_edt(~is_rock, return_indices=True)
    bedrock = surface[ri, rj]
    dist_rock = dist_rock_px * cell
    # under the survey's water: the lake's fill over the rock
    surface = np.where(water, CODE["lakefill"], surface)
    dist_shore = ndimage.distance_transform_edt(water) * cell
    # crop to the cut
    sl = (slice(m, m + h), slice(m, m + w))
    surface, bedrock, dist_rock, dist_shore = surface[sl], bedrock[sl], dist_rock[sl], dist_shore[sl]
    # the cover's thickness (drawn)
    gy, gx = np.gradient(ground, cell)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    T = np.zeros((h, w))
    for key, (k, lo, hi) in COVER.items():
        sel = surface == CODE[key]
        T[sel] = np.clip(k * dist_rock[sel], lo, hi)
    talus = surface == CODE["talus"]
    T[talus & (slope > 40)] = np.minimum(T[talus & (slope > 40)], 4.0)  # steeper than scree rests: a thin skin of it
    fill = surface == CODE["lakefill"]
    T[fill] = np.clip(2.0 + 1.2 * depth_m[fill] + 0.15 * dist_shore[fill], 2.0, 250.0)
    # the rind, from the survey
    rock_flag = cover[..., 0] > 128
    paved = cover[..., 2]
    forest = canopy > 2.0
    ss = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1))  # noqa: E731
    kind = np.full((h, w), RIND["turf"], np.uint8)
    thick = 1.1 + (0.35 - 1.1) * ss(5, 30, slope)
    loose = np.isin(surface, [CODE[k] for k in ("talus", "fan", "gravel", "rockfall")])
    scree = (~forest) & ((slope > 28) | (loose & (slope > 18)))
    kind[scree] = RIND["scree"]
    thick = np.where(scree, 0.6 + 1.4 * ss(28, 36, slope), thick)
    kind[forest] = RIND["forest"]
    thick = np.where(forest, 0.9 + (0.25 - 0.9) * ss(15, 40, slope) + 0.3 * (T > 0), thick)
    rocky = rock_flag & ~forest
    kind[rocky] = RIND["skin"]
    thick = np.where(rocky, 0.1, thick)
    made = paved > 60
    kind[made] = RIND["made"]
    near_shore = ndimage.distance_transform_edt(~wet) * cell < 15  # the quays: fill built out over the shore
    thick = np.where(made, np.where(paved > 200, 1.2, 2.2) + 0.8 * near_shore, thick)
    kind[wet] = RIND["silt"]
    thick = np.where(wet, 0.3, thick)
    # faults: metres to the nearest mapped fault
    fimg = Image.new("L", (w, h), 0)
    df = ImageDraw.Draw(fimg)
    for f in faults["features"]:
        g = f["geometry"]
        lines = g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]
        for line in lines:
            pts = [to_ij(*ll_to_xy(lat, lon)) for lon, lat in line]
            df.line(pts, fill=255, width=1)
    fault = np.asarray(fimg) > 0
    dist_fault = ndimage.distance_transform_edt(~fault) * cell if fault.any() else np.full((h, w), 1e3)
    # write
    out = PUBLIC / name
    g1 = np.stack([surface, bedrock, np.clip(np.round(T / COVER_STEP_M), 0, 255)], -1).astype(np.uint8)
    g2 = np.stack([kind, np.clip(np.round(thick / RIND_STEP_M), 0, 255), np.clip(np.round(dist_fault / FAULT_STEP_M), 0, 255)], -1).astype(np.uint8)
    Image.fromarray(g1, "RGB").save(out / "geology.png", optimize=True)
    Image.fromarray(g2, "RGB").save(out / "geology-2.png", optimize=True)
    # what each face cuts: runs along the border, seen from outside, left to right (the skirt's order)
    faces = []
    W, D = d["size_m"]
    for label, ij, length in (
        ("near (+z)", [(i, h - 1) for i in range(w)], W),
        ("right (+x)", [(w - 1, j) for j in range(h - 1, -1, -1)], D),
        ("far (-z)", [(i, 0) for i in range(w - 1, -1, -1)], W),
        ("left (-x)", [(0, j) for j in range(h)], D),
    ):
        step = length / (len(ij) - 1)
        runs = []
        for k, (i, j) in enumerate(ij):
            key = (int(surface[j, i]), int(bedrock[j, i]))
            if runs and runs[-1]["key"] == key:
                runs[-1]["to_m"] = round(k * step, 1)
                runs[-1]["n"] += 1
                runs[-1]["T"] += T[j, i]
            else:
                runs.append({"key": key, "from_m": round(k * step, 1), "to_m": round(k * step, 1), "n": 1, "T": T[j, i]})
        top = [ground[j, i] for i, j in ij]
        rk = np.array([kind[j, i] for i, j in ij])
        rt = np.array([thick[j, i] for i, j in ij])
        faces.append({
            "face": label, "length_m": length, "top_m_above_lake": [round(float(min(top)), 1), round(float(max(top)), 1)],
            "runs": [{"from_m": r["from_m"], "to_m": r["to_m"],
                      "surface": next(u[1] for u in UNITS if u[0] == r["key"][0]) if r["key"][0] else "none",
                      "rock": next(u[1] for u in UNITS if u[0] == r["key"][1]) if r["key"][1] else "none",
                      "cover_m_mean": round(r["T"] / r["n"], 1)} for r in runs if r["to_m"] - r["from_m"] >= 2 * step or len(runs) == 1],
            "rind": {k: {"share": round(float((rk == v).mean()), 3), "m_mean": round(float(rt[rk == v].mean()), 2) if (rk == v).any() else 0}
                     for k, v in RIND.items() if (rk == v).any()},
            "faults_crossed": int(np.sum(np.diff((np.array([dist_fault[j, i] for i, j in ij]) < cell).astype(int)) == 1)),
        })
    # the structure, for the shader: the Dachstein limestone's base by map north along the section, and the east dip
    grid, f = struct
    e0, n0 = to_map(0, 0)
    used = {int(c) for c in np.unique(np.concatenate([surface.ravel(), bedrock.ravel()]))}
    doc = {
        "$comment": "Written by pipeline/island_high_places_geology.py; do not edit by hand.",
        "cut": name, "width": w, "height": h, "cell_m": cell,
        "layout": "the cut's own height grid (heights.json): row 0 the far edge, column 0 the left edge, samples on the border",
        "layers": {
            "geology.png": f"RGB: R the unit at the surface (codes below; a loose deposit or rock; 11 the lake's fill under the survey's water), "
                           f"G the rock under any cover (the map's own where rock crops out, else the nearest rock unit the map shows), "
                           f"B the cover's thickness in steps of {COVER_STEP_M} m (drawn: COVER in the script)",
            "geology-2.png": f"RGB: R what lies on top (rind: {', '.join(f'{v} {k}' for k, v in RIND.items())}), G its thickness in steps of "
                             f"{RIND_STEP_M} m (drawn from the survey's slope and cover), B metres to the nearest mapped fault in steps of {FAULT_STEP_M} m",
        },
        "units": [{"code": c, "key": k, "label": lab, "kind": kd} for c, k, lab, kd, _ in UNITS if c in used or c in (40, 41)],
        "structure": {
            "says": "the Dachstein limestone's base, metres above the Adriatic, by map north along Profil 8 (its line runs "
                    f"{PROFILE_E_M:.0f} m east of the origin); beds parallel to it; across the line it falls {EAST_DIP_DEG:.0f} degrees to the east. "
                    f"Under it the Raibl beds ({RAIBL_M:.0f} m) and the Wetterstein dolomite.",
            "north_from_m": float(grid[0]), "north_step_m": float(grid[1] - grid[0]),
            "base_m_asl": [round(float(v), 1) for v in f],
            "east_dip_deg": EAST_DIP_DEG, "profile_east_m": PROFILE_E_M, "raibl_m": RAIBL_M,
            "lake_level_m_asl": LAKE_LEVEL_M,
        },
        "faces": faces,
        "sources": [SOURCES["units"], SOURCES["faults"], SOURCES["section"],
                    {"dataset": "the cut's own rasters (heights, cover, canopy, depth): pipeline/island_high_places.py, BEV ALS 1 m (CC BY 4.0), OSM (ODbL)"}],
        "stand_ins": [
            "Where the 1:50,000 map gives the surface, the units are surveyed (to the map's accuracy, about 25 m on the ground); the units at depth are "
            "the surface unit continued down, except the Dachstein limestone's base, which is the published section's (Profil 8) carried along its strike, "
            "and the east dip, which is drawn within the map symbols' class.",
            "The thickness of soil, turf, scree and made ground (the rind) is drawn from the survey's slope and cover, not measured: forest soil 0.25 to "
            "0.9 m (thin rendzina on steep limestone), turf and loam 0.35 to 1.1 m, scree 0.6 to 2 m, made ground 1.2 to 3 m (deepest on the quays).",
            "The thickness of the loose deposits the map shows (talus, fans, moraine, rockfall, slid ground) is drawn: it grows away from the nearest rock "
            "the map shows (COVER in the script).",
            "The lake's fill under the drawn bed is drawn (the bed itself is drawn: no open bathymetry).",
            "The harmonised 1:50,000 set labels the lake's own polygon 'Zerglittene Masse' (slid ground); it is read as the lake.",
        ],
    }
    (out / "geology.json").write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    log(f"{name}: {w} x {h}; units {sorted(used)}; geology.png {(out / 'geology.png').stat().st_size / 1e3:.0f} kB, "
        f"geology-2.png {(out / 'geology-2.png').stat().st_size / 1e3:.0f} kB")
    for fc in faces:
        log(f"  {fc['face']}: " + "; ".join(f"{r['from_m']:.0f}-{r['to_m']:.0f} m {r['surface']}/{r['rock']} (cover {r['cover_m_mean']} m)" for r in fc["runs"]))


def bake(only=None, log=print):
    man = SOURCE / "manifest.json"
    if not man.exists():
        raise GeologyError("nothing fetched: run fetch first")
    units = json.loads((SOURCE / "units.geojson").read_text())
    faults = json.loads((SOURCE / "faults.geojson").read_text())
    np, _ = _np()
    lake_ids = _lake_polygons(units, np, log)
    struct = structure(log)
    for name in CUTS:
        if only and name not in only:
            continue
        if not (PUBLIC / name / "heights.json").exists():
            log(f"{name}: no heights baked; skipped")
            continue
        bake_cut(name, units, faults, lake_ids, struct, log)


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = p.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("--refresh", action="store_true")
    b = sub.add_parser("bake")
    b.add_argument("--cut", action="append")
    a = p.parse_args(argv)
    say = lambda *m: print("high-places geology:", *m, file=sys.stderr, flush=True)  # noqa: E731
    try:
        if a.cmd == "fetch":
            fetch(a.refresh, log=say)
        else:
            bake(a.cut, log=say)
    except GeologyError as e:
        print(f"high-places geology: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

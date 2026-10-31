"""Sand to sea island: the Far de Formentor complex as a plan, for lighthouse.ts.

    pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_lighthouse fetch
        network: the Catastro's INSPIRE building parts round the lighthouse (WFS, GML) into
        pipeline/terrain_cache/source/catastro-formentor/ (gitignored: the raw cadastral data is not redistributed)
    pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_lighthouse bake [--preview DIR]
        offline: writes site/src/islands/sand-to-sea/lighthouse-plan.json

Sources, all read here and nowhere else:
  - PNOA LiDAR, third coverage: the 50 cm terrain model (MDT50CM, bare earth) and surface model (MDS50CM: roofs,
    walls, the tower), sheet 0645-2-2, EPSG:3043, orthometric metres. CC BY 4.0, "MDT50cm/MDS50cm-cob3 2022-2025
    CC-BY 4.0 scne.es". Every height in the plan is read from these two.
  - Dirección General del Catastro, INSPIRE BuildingPart (parcel 07042A00900231): the plan of the keeper's house, the
    tower and the annexes. Its own licence allows use once transformed (this plan is: registered, reduced to
    rectangles and heights); the raw parts stay in the gitignored cache. Its drawing sits about 6.4 m south of where
    the LiDAR sees the buildings, so the whole plan is moved by the shift that best lays its parts on the surface
    model's buildings (searched, printed and written).
  - OpenStreetMap (the island's cache): the road's retaining walls, for the parapets along the road.

The plan's frame is the island's own round the lighthouse: x metres toward bearing 45 (the slab's +x), z metres
toward bearing 135, from OpenStreetMap's lighthouse node 274070169 (where def.ts puts the model's group); y is
metres above the sea. lighthouse.ts turns it into meshes.
"""

import argparse
import json
import math
import re
import sys
from pathlib import Path

import cv2
import numpy as np

from . import paths
from .terrain import _atomic_write_bytes, _json_bytes, _now, metres_per_degree, sha256_bytes

CACHE = paths.PIPELINE_DIR / "terrain_cache" / "island-sand-to-sea"
SOURCE = paths.PIPELINE_DIR / "terrain_cache" / "source" / "catastro-formentor"
OUT = paths.REPO_ROOT / "site" / "src" / "islands" / "sand-to-sea" / "lighthouse-plan.json"
SHEET = "{}50CM-ETRS89-H31-0645-2-2-COB3-V1.tif"
CATASTRO_URL = ("https://ovc.catastro.meh.es/INSPIRE/wfsBU.aspx?service=WFS&version=2.0.0&request=GetFeature"
                "&typeNames=BU:BuildingPart&srsName=EPSG::25831&bbox=518049,4423428,518249,4423628")
ORIGIN = {"osmNode": 274070169, "lat": 39.9613679, "lon": 3.212287}
# Where Jack stood for the lighthouse frame (mallorca-20250406-013): his phone's fix, and the pose solved from the
# frame's light trails on the road (see `solve_vantage`).
FIX = {"lat": 39.9592222, "lon": 3.2093472}
FRAME = {"photo": "mallorca-20250406-013", "focalPx3200": 4228.0, "horizonRow3200": 1059.0, "lampPx3200": (1564.8, 828.8)}
WINDOW = 70.0     # metres round the tower read from the sheets


class PlanError(Exception):
    pass


# --- fetch ------------------------------------------------------------------------------------


def fetch(log=print):
    SOURCE.mkdir(parents=True, exist_ok=True)
    import urllib.request
    req = urllib.request.Request(CATASTRO_URL, headers={"User-Agent": "Mozilla/5.0 (personal site; island bake)"})
    with urllib.request.urlopen(req, timeout=60) as r:
        body = r.read()
    if b"BuildingPart" not in body:
        raise PlanError(f"the Catastro WFS did not return building parts: {body[:200]!r}")
    _atomic_write_bytes(SOURCE / "BuildingPart.gml", body)
    _atomic_write_bytes(SOURCE / "manifest.json", _json_bytes({
        "url": CATASTRO_URL, "sha256": sha256_bytes(body), "bytes": len(body), "fetched_at": _now(),
        "licence": "Dirección General del Catastro: use allowed once transformed; the raw data is not redistributed",
    }))
    log(f"fetch: {len(body)} bytes into {SOURCE}")


def catastro_parts():
    f = SOURCE / "BuildingPart.gml"
    if not f.is_file():
        raise PlanError(f"no {f}; run: python -m pipeline.island_sand_to_sea_lighthouse fetch")
    text = f.read_text(encoding="iso-8859-1")
    parts = {}
    for m in re.finditer(r'gml:id="ES\.SDGC\.BU\.\w+?_(part\d+)".*?</bu-ext2d:BuildingPart>', text, re.S):
        block = m.group(0)
        lists = re.findall(r"<gml:posList[^>]*>([^<]+)</gml:posList>", block)
        floors = re.search(r"numberOfFloorsAboveGround>(\d+)<", block)
        rings = [np.array([float(v) for v in s.split()]).reshape(-1, 2) for s in lists]
        parts[m.group(1)] = {"rings": rings, "floors": int(floors.group(1)) if floors else None}
    if "part2" not in parts:
        raise PlanError("the Catastro file has no part2 (the keeper's house)")
    return parts


# --- rasters and frames -------------------------------------------------------------------------


class Sheets:
    """The two 50 cm sheets, read once over a window round a point; bilinear sampling in EPSG:3043 metres."""

    def __init__(self, e0, n0, r=WINDOW):
        import rasterio
        from rasterio.windows import from_bounds
        self.a = {}
        for k in ("MDT", "MDS"):
            path = CACHE / SHEET.format(k)
            if not path.is_file():
                raise PlanError(f"no {path}: the PNOA 50 cm sheets are downloaded by hand (CNIG's page has a reCAPTCHA)")
            with rasterio.open(path) as s:
                w = from_bounds(e0 - r, n0 - r, e0 + r, n0 + r, s.transform)
                self.a[k] = s.read(1, window=w).astype(np.float32)
                self.tr = s.window_transform(w)
        self.inv = ~self.tr

    def colrow(self, e, n):
        c, r = self.inv * (np.asarray(e, np.float64), np.asarray(n, np.float64))
        return c - 0.5, r - 0.5

    def at(self, k, e, n):
        c, r = self.colrow(e, n)
        a = self.a[k]
        c = np.clip(c, 0, a.shape[1] - 1.001); r = np.clip(r, 0, a.shape[0] - 1.001)
        i, j = np.floor(c).astype(int), np.floor(r).astype(int)
        fx, fy = c - i, r - j
        return a[j, i] * (1 - fx) * (1 - fy) + a[j, i + 1] * fx * (1 - fy) + a[j + 1, i] * (1 - fx) * fy + a[j + 1, i + 1] * fx * fy

    def en(self, col, row):
        e, n = self.tr * (np.asarray(col, np.float64) + 0.5, np.asarray(row, np.float64) + 0.5)
        return e, n


class Local:
    """EPSG:3043 metres to the plan's frame (x bearing 45, z bearing 135, from the OSM node), through the slab's own
    frame: the metres pipeline/island_sand_to_sea.py lays the island's ground in (its Frame: degrees to metres at the
    vantage's latitude, +x on true bearing 45). Copied here, not imported, so this script never waits on that one."""

    VANTAGE_LAT = 39.9592222     # island_sand_to_sea.VANTAGE["lat"]

    def __init__(self):
        import pyproj
        self.to_ll = pyproj.Transformer.from_crs(3043, 4326, always_xy=True)
        self.from_ll = pyproj.Transformer.from_crs(4326, 3043, always_xy=True)
        self.mlon, self.mlat = metres_per_degree(self.VANTAGE_LAT)

    def __call__(self, e, n):
        lon, lat = self.to_ll.transform(np.asarray(e, np.float64), np.asarray(n, np.float64))
        ee = (np.asarray(lon) - ORIGIN["lon"]) * self.mlon
        nn = (np.asarray(lat) - ORIGIN["lat"]) * self.mlat
        b = math.radians(45.0)
        return ee * math.sin(b) + nn * math.cos(b), ee * math.cos(b) - nn * math.sin(b)

    def utm(self, lat, lon):
        return self.from_ll.transform(lon, lat)

    def bearing_offset(self, e, n, bearing_grid):
        """A direction given as a grid bearing at (e, n), as a bearing in the slab's (true) frame."""
        b = math.radians(bearing_grid)
        x0, z0 = self(e, n)
        x1, z1 = self(e + 10 * math.sin(b), n + 10 * math.cos(b))
        return (45.0 + math.degrees(math.atan2(float(z1 - z0), float(x1 - x0)))) % 360


def rect_of(ring):
    """(centre e, n), (along, across) sizes and the grid bearing of the first side, of a ring's least rectangle."""
    o = ring.mean(axis=0)                                   # (float32 would round 4.4 million to half a metre)
    (cx, cy), (w, h), ang = cv2.minAreaRect((ring - o).astype(np.float32))
    pts = cv2.boxPoints(((cx, cy), (w, h), ang))
    cx, cy = cx + o[0], cy + o[1]
    d = pts[1] - pts[0]
    side = math.hypot(*d)
    other = math.hypot(*(pts[2] - pts[1]))
    bearing = math.degrees(math.atan2(d[0], d[1])) % 180
    return (float(cx), float(cy)), (float(side), float(other)), bearing


# --- the plan -------------------------------------------------------------------------------------


def register(parts, sh, log):
    """The shift (dE, dN) that best lays the Catastro's above-ground parts on the surface model's buildings."""
    nd = sh.a["MDS"] - sh.a["MDT"]
    bld = (nd > 2.0).astype(np.float32)

    def mask(dx, dy):
        m = np.zeros(bld.shape, np.uint8)
        for name, p in parts.items():
            if name in ("part3", "part4", "part8"):
                continue
            c, r = sh.colrow(p["rings"][0][:, 0] + dx, p["rings"][0][:, 1] + dy)
            cv2.fillPoly(m, [np.round(np.stack([c + 0.5, r + 0.5], 1) * 16).astype(np.int32)], 1, shift=4)
        return m.astype(bool)

    best = (-1, 0, 0)
    for dx in np.arange(-3, 4.01, 0.25):
        for dy in np.arange(2, 10.01, 0.25):
            s = float(bld[mask(dx, dy)].mean())
            if s > best[0]:
                best = (s, dx, dy)
    s0, bx, by = best
    for dx in np.arange(bx - 0.25, bx + 0.26, 0.05):
        for dy in np.arange(by - 0.25, by + 0.26, 0.05):
            s = float(bld[mask(dx, dy)].mean())
            if s > best[0]:
                best = (s, dx, dy)
    unshifted = float(bld[mask(0, 0)].mean())
    log(f"register: Catastro moved by dE {best[1]:+.2f} m, dN {best[2]:+.2f} m: {best[0]:.1%} of its parts on the "
        f"surface model's buildings (unmoved {unshifted:.1%})")
    return best[1], best[2], best[0], unshifted


def house_and_tower(parts, sh, loc, shift, log):
    dx, dy = shift
    ring = parts["part2"]["rings"][0] + (dx, dy)
    (ce, cn), (a, b), bearing = rect_of(ring)
    half = (a + b) / 4
    # the walls' bearing in the slab's frame, folded to within 45 of the slab's x
    tb = loc.bearing_offset(ce, cn, bearing)
    off = ((tb - 45 + 45) % 90) - 45
    cx, cz = loc(ce, cn)
    T, D = sh.a["MDT"], sh.a["MDS"]

    def square_band(r0, r1, k):
        """Samples of sheet k on the square ring between half-widths r0 and r1 (grid metres from the centre)."""
        br = math.radians(bearing)
        u = np.array([math.sin(br), math.cos(br)]); v = np.array([u[1], -u[0]])
        s = np.arange(-r1, r1 + 0.01, 0.25)
        S, U = np.meshgrid(s, s)
        m = (np.maximum(np.abs(S), np.abs(U)) >= r0) & (np.maximum(np.abs(S), np.abs(U)) <= r1)
        e = ce + S[m] * u[0] + U[m] * v[0]
        n = cn + S[m] * u[1] + U[m] * v[1]
        return sh.at(k, e, n)

    terrace = float(np.median(square_band(half + 0.6, half + 1.8, "MDT")))
    roof = float(np.median(square_band(4.0, half - 1.2, "MDS")))
    parapet = float(np.percentile(square_band(half - 0.7, half, "MDS"), 80))
    cornice = float(np.median(square_band(half + 0.1, half + 0.45, "MDS")))
    log(f"house: {a:.2f} x {b:.2f} m (Catastro), walls on grid bearing {bearing:.1f} ({tb:.1f} true), centre {ce:.2f} "
        f"{cn:.2f}; terrace {terrace:.2f}, cornice top {cornice:.2f}, roof {roof:.2f}, parapet top {parapet:.2f}")

    # the tower: the surface model's top-down rings, round the house's centre (the Catastro's tower is there too)
    e = np.arange(ce - 6, ce + 6.01, 0.25); n = np.arange(cn - 6, cn + 6.01, 0.25)
    E, N = np.meshgrid(e, n)
    r = np.hypot(E - ce, N - cn)
    d = sh.at("MDS", E, N)

    def ring_level(r0, r1, q=50):
        return float(np.percentile(d[(r >= r0) & (r < r1)], q))

    rows, cols = np.mgrid[0:sh.a["MDS"].shape[0], 0:sh.a["MDS"].shape[1]]
    ge, gn = sh.en(cols, rows)
    near = np.hypot(ge - ce, gn - cn) < 3.0
    top = float(sh.a["MDS"][near].max())
    hi = d > 185
    tce, tcn = float(E[hi].mean()), float(N[hi].mean())
    rings = {"r0-0.75": ring_level(0, 0.75, 50), "r0.75-1.25": ring_level(0.75, 1.25), "r1.25-1.75": ring_level(1.25, 1.75),
             "r1.75-2.25": ring_level(1.75, 2.25), "r2.25-2.75": ring_level(2.25, 2.75), "r2.75-3.25": ring_level(2.75, 3.25, 60)}
    log(f"tower: surface-model centroid above 185 m is {tce - ce:+.2f} E {tcn - cn:+.2f} N of the house's centre; top "
        f"{top:.2f}; ring medians {', '.join(f'{k} {v:.2f}' for k, v in rings.items())}")
    for th in (181, 186, 190, 193, 196):
        m = d > th
        log(f"  above {th} m: {m.sum() * 0.0625:.1f} m2, as a disc {2 * math.sqrt(m.sum() * 0.0625 / math.pi):.2f} m across")
    house = {"cx": r2(cx), "cz": r2(cz), "half": r2(half), "bearingOffsetDeg": r2(off), "floor": r2(terrace),
             "corniceTop": r2(cornice), "roof": r2(roof), "parapetTop": r2(parapet),
             "sizeCatastro": [r2(a), r2(b)], "gridBearing": r2(bearing)}
    return house, {"cx": r2(cx), "cz": r2(cz), "top": r2(top), "rings": {k: r2(v) for k, v in rings.items()},
                   "centroidOffsetM": [r2(tce - ce), r2(tcn - cn)]}, (ce, cn, bearing)


def annexes(parts, sh, loc, shift, log):
    dx, dy = shift
    out = []
    T, D = sh.a["MDT"], sh.a["MDS"]
    names = {"part1": "the white kiosk west of the house (OSM's substation)", "part5": "the long annex along the north-east side",
             "part6": "the small block east of the house", "part7": "the low block south-east (OSM's garage)",
             "part9": "the block under the car park's edge, its roof a balustraded terrace over the road's loop"}
    for name in ("part1", "part5", "part6", "part7", "part9"):
        ring = parts[name]["rings"][0] + (dx, dy)
        (ce, cn), (a, b), bearing = rect_of(ring)
        br = math.radians(bearing)
        u = np.array([math.sin(br), math.cos(br)]); v = np.array([u[1], -u[0]])     # along the first side, and across
        sa = np.arange(-a / 2 + 0.5, a / 2 - 0.49, 0.5); sb = np.arange(-b / 2 + 0.5, b / 2 - 0.49, 0.5)
        A_, B_ = np.meshgrid(sa, sb)
        e = ce + A_ * u[0] + B_ * v[0]; n = ce * 0 + cn + A_ * u[1] + B_ * v[1]
        roof = sh.at("MDS", e, n)
        # the ground round it: the lowest and the middle of a ring 0.8 to 2 m out
        ra, rb = np.meshgrid(np.arange(-a / 2 - 2, a / 2 + 2.01, 0.5), np.arange(-b / 2 - 2, b / 2 + 2.01, 0.5))
        outside = (np.abs(ra) > a / 2 + 0.8) | (np.abs(rb) > b / 2 + 0.8)
        g = sh.at("MDT", ce + ra * u[0] + rb * v[0], cn + ra * u[1] + rb * v[1])[outside]
        # a mono-pitch roof: the roof's height across the short side, fitted as a line
        across = np.median(roof, axis=1) if a >= b else np.median(roof, axis=0)
        coord = sb if a >= b else sa
        slope, icpt = np.polyfit(coord, across, 1)
        tb = loc.bearing_offset(ce, cn, bearing if a >= b else (bearing + 90) % 180)
        off = ((tb - 45 + 90) % 180) - 90                       # the long side's bearing less 45, in [-90, 90)
        cx, cz = loc(ce, cn)
        # which way the high side lies, in the plan's frame: the across axis, toward increasing coord
        xa, za = loc(ce + v[0] * (1 if a >= b else 0) + u[0] * (0 if a >= b else 1), cn + v[1] * (1 if a >= b else 0) + u[1] * (0 if a >= b else 1))
        hx, hz = float(xa - cx) * np.sign(slope), float(za - cz) * np.sign(slope)
        long_, short = max(a, b), min(a, b)
        rise = abs(slope) * short
        item = {"name": name, "says": names[name], "cx": r2(cx), "cz": r2(cz), "long": r2(long_), "short": r2(short),
                "longBearingOffsetDeg": r2(off), "groundLow": r2(float(np.percentile(g, 10))), "groundMid": r2(float(np.median(g))),
                "roofMedian": r2(float(np.median(roof))), "roofP90": r2(float(np.percentile(roof, 90))),
                "floors": parts[name]["floors"]}
        if rise > 0.6 and name == "part5":
            item.update({"roof": "mono", "eaves": r2(float(icpt - abs(slope) * short / 2)), "high": r2(float(icpt + abs(slope) * short / 2)),
                         "highToward": [r2(hx), r2(hz)]})
            # along its length the roof steps down where the ground falls: the long profile
            prof = np.median(roof, axis=0) if a >= b else np.median(roof, axis=1)
            along = sa if a >= b else sb
            ax_, az_ = loc(ce + u[0] * (1 if a >= b else 0) + v[0] * (0 if a >= b else 1), cn + u[1] * (1 if a >= b else 0) + v[1] * (0 if a >= b else 1))
            item["longToward"] = [r2(float(ax_ - cx)), r2(float(az_ - cz))]
            item["longProfile"] = [[r2(float(s)), r2(float(h))] for s, h in zip(along[::2], prof[::2])]
        else:
            item.update({"roof": "flat", "top": r2(float(np.percentile(roof, 75)))})
        if name == "part9":
            item["balustrade"] = True
        log(f"annex {name}: {long_:.1f} x {short:.1f} m, roof median {np.median(roof):.2f} (p90 {np.percentile(roof, 90):.2f}), "
            f"cross-slope {slope:+.3f} (rise {rise:.2f} m), ground {np.percentile(g, 10):.2f}..{np.median(g):.2f}")
        out.append(item)
    return out


# Terraces: where the 50 cm terrain stands at or above a contour, round a seed (metres E, N from the house's centre).
# level is the deck (the terrain's median there); cap is what stands on its retaining walls.
TERRACES = [
    {"name": "upper", "says": "the house's terrace and the cafe terrace south-west of it", "seed": (-11, -10), "contour": 172.2, "reach": 30, "cap": "balustrade", "paving": "flags"},
    {"name": "south-east walk", "says": "the walk a storey's half below, south-east and north-east of the house", "seed": (8.9, -9.5), "contour": 170.75, "reach": 30, "cap": "balustrade", "paving": "flags"},
    {"name": "south-east garden", "says": "the gravel terrace between the two south-east walls", "seed": (11.3, -12.1), "contour": 169.75, "reach": 30, "cap": "balustrade", "paving": "gravel"},
    {"name": "car park", "says": "the car park and the lower terrace south and south-west, over the road's loop", "seed": (-8, -26), "contour": 167.5, "reach": 36, "cap": "parapet", "paving": "asphalt"},
]


def terraces(sh, loc, centre, log):
    ce, cn, bearing = centre
    T, D = sh.a["MDT"], sh.a["MDS"]
    H, W = T.shape
    gy, gx = np.gradient(cv2.GaussianBlur(T, (0, 0), 0.7), 0.5)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    cols, rows = np.meshgrid(np.arange(W), np.arange(H))
    E, N = sh.en(cols, rows)
    rr = np.hypot(E - ce, N - cn)
    out = []
    taken = np.zeros(T.shape, bool)
    for spec in TERRACES:
        sc, sr = sh.colrow(ce + spec["seed"][0], cn + spec["seed"][1])
        m = ((T >= spec["contour"]) & (rr < spec["reach"]) & ((slope < 32) | (T > spec["contour"] + 1.2))).astype(np.uint8)
        n_, lab = cv2.connectedComponents(m, connectivity=4)
        k = lab[int(round(sr)), int(round(sc))]
        if k == 0:
            raise PlanError(f"terrace {spec['name']}: its seed is not on ground above {spec['contour']}")
        reg = (lab == k).astype(np.uint8)
        reg = cv2.morphologyEx(reg, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
        reg = cv2.morphologyEx(reg, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        own = reg.astype(bool) & ~taken
        level = float(np.median(T[own & (T < spec["contour"] + 1.5)]))
        taken |= reg.astype(bool)
        cs, _ = cv2.findContours(reg, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        c = max(cs, key=cv2.contourArea)
        c = cv2.approxPolyDP(c, 1.2, True)[:, 0, :].astype(np.float64)     # 0.6 m
        pe, pn = sh.en(c[:, 0] - 0.0, c[:, 1] - 0.0)
        pe, pn = regularise(np.asarray(pe), np.asarray(pn), bearing)
        # anticlockwise seen from above, in E/N
        area = 0.5 * np.sum(pe * np.roll(pn, -1) - np.roll(pe, -1) * pn)
        if area < 0:
            pe, pn = pe[::-1], pn[::-1]
        edges = []
        for i in range(len(pe)):
            e0, n0, e1, n1 = pe[i], pn[i], pe[(i + 1) % len(pe)], pn[(i + 1) % len(pe)]
            L = math.hypot(e1 - e0, n1 - n0)
            t = np.linspace(0.15, 0.85, max(2, int(L / 0.5)))
            de, dn = (e1 - e0) / max(L, 1e-6), (n1 - n0) / max(L, 1e-6)
            oe, on = dn, -de                                  # outward (the polygon runs anticlockwise)
            se, sn = e0 + (e1 - e0) * t, n0 + (n1 - n0) * t
            outside = np.min([sh.at("MDT", se + oe * s, sn + on * s) for s in (0.75, 1.25, 1.75, 2.5)], axis=0)
            foot = float(np.median(outside))
            cap = float(np.percentile(np.max([sh.at("MDS", se + oe * s, sn + on * s) for s in (-0.5, -0.25, 0.0, 0.25)], axis=0), 70))
            edges.append({"foot": r2(foot), "drop": r2(level - foot), "capAbove": r2(cap - level), "len": r2(L)})
        x, z = loc(pe, pn)
        out.append({"name": spec["name"], "says": spec["says"], "level": r2(level), "contour": spec["contour"], "cap": spec["cap"],
                    "paving": spec["paving"], "poly": [[r2(a), r2(b)] for a, b in zip(x, z)], "edges": edges,
                    "areaM2": r2(float(own.sum() * 0.25))})
        walls = [e for e in edges if e["drop"] > 0.5]
        log(f"terrace {spec['name']}: level {level:.2f} ({own.sum() * 0.25:.0f} m2 of its own), {len(pe)} corners, "
            f"{sum(e['len'] for e in walls):.0f} m of wall (drops {min([e['drop'] for e in walls], default=0):.1f} to "
            f"{max([e['drop'] for e in walls], default=0):.1f} m)")
    return out


def regularise(pe, pn, bearing, tol_deg=14.0, merge_m=0.7):
    """A terrace outline traced from the terrain, made rectilinear where it nearly is: an edge within `tol_deg` of the
    house's axes is turned onto the axis through its middle, runs of such edges on one line are merged, and the corners
    are the lines' crossings (the terraces were built square to the house; the contour wobbles by the 50 cm cell)."""
    b = math.radians(bearing)
    u = np.array([math.sin(b), math.cos(b)]); v = np.array([math.cos(b), -math.sin(b)])
    P = np.stack([pe, pn], 1)
    n = len(P)
    lines = []                                   # (point on line, direction, length, snapped axis or -1)
    for i in range(n):
        a, c = P[i], P[(i + 1) % n]
        d = c - a; L = float(np.hypot(*d))
        if L < 1e-6:
            continue
        d = d / L
        ang = math.degrees(math.atan2(d @ v, d @ u)) % 180
        axis = -1
        for k, ref in ((0, 0.0), (1, 90.0), (0, 180.0)):
            if abs(ang - ref) < tol_deg:
                axis = k
        if axis >= 0:
            sd = u if axis == 0 else v
            sd = sd if sd @ d > 0 else -sd
            lines.append([(a + c) / 2, sd, L, axis])
        else:
            lines.append([(a + c) / 2, d, L, -1])
    # merge neighbours on the same axis whose offsets differ by less than merge_m
    merged = True
    while merged and len(lines) > 3:
        merged = False
        for i in range(len(lines)):
            j = (i + 1) % len(lines)
            A, B = lines[i], lines[j]
            if A[3] >= 0 and A[3] == B[3] and A[1] @ B[1] > 0:
                nrm = np.array([-A[1][1], A[1][0]])
                if abs((B[0] - A[0]) @ nrm) < merge_m:
                    w = A[2] + B[2]
                    off = ((A[0] @ nrm) * A[2] + (B[0] @ nrm) * B[2]) / w
                    along = ((A[0] @ A[1]) * A[2] + (B[0] @ A[1]) * B[2]) / w
                    A[0] = nrm * off + A[1] * along
                    A[2] = w
                    lines.pop(j)
                    merged = True
                    break
    out = []
    m = len(lines)
    for i in range(m):
        A, B = lines[i], lines[(i + 1) % m]
        M = np.array([A[1], -B[1]]).T
        if abs(np.linalg.det(M)) < 0.15:                      # nearly parallel: step between them
            nrm = np.array([-A[1][1], A[1][0]])
            out.append(B[0] - B[1] * B[2] / 2 + nrm * 0)    # B's start
            continue
        t = np.linalg.solve(M, B[0] - A[0])
        out.append(A[0] + A[1] * t[0])
    out = np.array(out)
    keep = [0]
    for i in range(1, len(out)):
        if np.hypot(*(out[i] - out[keep[-1]])) > 0.3:
            keep.append(i)
    out = out[keep]
    return out[:, 0], out[:, 1]


ROAD_WALLS = (474019777, 589895844, 589895851)


def stairs(sh, loc, centre, log):
    """OpenStreetMap's steps within 35 m of the house, each from the terrain's level beyond its lower end to beyond its
    upper end (the 50 cm terrain), 2.2 m wide."""
    import pyproj
    t = pyproj.Transformer.from_crs(4326, 3043, always_xy=True)
    osm = json.loads((CACHE / "formentor-osm.json").read_text(encoding="utf-8"))
    out = []
    for e in osm["elements"]:
        if e["type"] != "way" or e.get("tags", {}).get("highway") != "steps":
            continue
        g = np.array([t.transform(p["lon"], p["lat"]) for p in e["geometry"]])
        if np.hypot(g[:, 0] - centre[0], g[:, 1] - centre[1]).min() > 35:
            continue
        a, b = g[0], g[-1]
        d = (b - a) / max(np.hypot(*(b - a)), 1e-6)
        ya = float(sh.at("MDT", a[0] - d[0] * 0.8, a[1] - d[1] * 0.8)); yb = float(sh.at("MDT", b[0] + d[0] * 0.8, b[1] + d[1] * 0.8))
        if abs(yb - ya) < 0.4:
            continue
        (xa, za), (xb, zb) = [tuple(map(float, loc(p[0], p[1]))) for p in (a, b)]
        out.append({"osmWay": e["id"], "from": [r2(xa), r2(za), r2(ya)], "to": [r2(xb), r2(zb), r2(yb)], "width": 2.2,
                    "surface": e["tags"].get("surface")})
        log(f"stairs {e['id']}: {np.hypot(*(b - a)):.1f} m, {ya:.2f} to {yb:.2f}")
    return out


def road_walls(sh, loc, log):
    import pyproj
    t = pyproj.Transformer.from_crs(4326, 3043, always_xy=True)
    osm = json.loads((CACHE / "formentor-osm.json").read_text(encoding="utf-8"))
    out = []
    for e in osm["elements"]:
        if e["type"] != "way" or e["id"] not in ROAD_WALLS:
            continue
        g = np.array([t.transform(p["lon"], p["lat"]) for p in e["geometry"]])
        seg = np.hypot(*np.diff(g, axis=0).T)
        s = np.concatenate([[0], np.cumsum(seg)])
        si = np.arange(0, s[-1] + 0.01, 1.5)
        q = np.stack([np.interp(si, s, g[:, 0]), np.interp(si, s, g[:, 1])], 1)
        inside = (np.abs(q[:, 0] - sh.tr.c - WINDOW) < WINDOW - 3) & (np.abs(q[:, 1] - sh.tr.f + WINDOW) < WINDOW - 3)
        if inside.sum() < 4:
            log(f"road wall {e['id']}: outside the sheets' window, left out")
            continue
        q = q[inside]
        d = np.gradient(q, axis=0)
        d /= np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6)[:, None]
        nrm = np.stack([d[:, 1], -d[:, 0]], 1)                 # right of the way
        a = np.min([sh.at("MDT", q[:, 0] + nrm[:, 0] * k, q[:, 1] + nrm[:, 1] * k) for k in (1.5, 2.5, 3.5)], axis=0)
        b = np.min([sh.at("MDT", q[:, 0] - nrm[:, 0] * k, q[:, 1] - nrm[:, 1] * k) for k in (1.5, 2.5, 3.5)], axis=0)
        ra = np.median([sh.at("MDT", q[:, 0] + nrm[:, 0] * k, q[:, 1] + nrm[:, 1] * k) for k in (1.0, 2.0)], axis=0)
        rb = np.median([sh.at("MDT", q[:, 0] - nrm[:, 0] * k, q[:, 1] - nrm[:, 1] * k) for k in (1.0, 2.0)], axis=0)
        road_right = np.median(ra) > np.median(rb)
        top = np.maximum(ra, rb)
        foot = np.where(road_right, b, a)
        cap = np.max([sh.at("MDS", q[:, 0] + nrm[:, 0] * k, q[:, 1] + nrm[:, 1] * k) for k in (-0.5, 0, 0.5)], axis=0) - top
        x, z = loc(q[:, 0], q[:, 1])
        # the face is on the low side: in the plan's frame, the side away from the road
        out.append({"osmWay": e["id"], "roadOn": "right" if road_right else "left",
                    "pts": [[r2(xx), r2(zz), r2(tt), r2(ff)] for xx, zz, tt, ff in zip(x, z, top, foot)],
                    "parapetAboveMedian": r2(float(np.median(cap)))})
        log(f"road wall {e['id']}: {len(q)} points, the road {np.median(top):.1f} m, the wall {np.median(top - foot):.1f} m high "
            f"(max {np.max(top - foot):.1f}), the surface model {np.median(cap):+.2f} m over the road along it")
    return out


def solve_vantage(sh_unused, loc, log):
    """Jack's pose for the lighthouse frame: the road's light trails in it against the road (OSM) at the 50 cm terrain's
    heights, the sea horizon and the lamp's column fixing the rest. Returns world-independent facts: position (lat, lon,
    eye metres), the bearing and the pitch of the frame's centre."""
    import pyproj
    from PIL import Image
    import rasterio
    from rasterio.windows import from_bounds
    t = pyproj.Transformer.from_crs(4326, 3043, always_xy=True)
    ti = pyproj.Transformer.from_crs(3043, 4326, always_xy=True)
    fe, fn = t.transform(FIX["lon"], FIX["lat"])
    with rasterio.open(CACHE / SHEET.format("MDT")) as s:
        w = from_bounds(fe - 200, fn - 200, fe + 600, fn + 600, s.transform)
        Z = s.read(1, window=w, boundless=True, fill_value=-32767).astype(np.float32); tr = s.window_transform(w)
    inv = ~tr

    def h_at(e, n):
        c, r = inv * (np.asarray(e), np.asarray(n)); c -= 0.5; r -= 0.5
        i, j = np.floor(c).astype(int), np.floor(r).astype(int); fx, fy = c - i, r - j
        return Z[j, i] * (1 - fx) * (1 - fy) + Z[j, i + 1] * fx * (1 - fy) + Z[j + 1, i] * (1 - fx) * fy + Z[j + 1, i + 1] * fx * fy

    im = np.asarray(Image.open(paths.REPO_ROOT / "site" / "public" / "photos" / FRAME["photo"] / "3200.webp").convert("RGB")).astype(np.float32)
    Hh, Ww = im.shape[:2]
    rr, gg, bb = im[..., 0], im[..., 1], im[..., 2]
    trail = (rr > 200) & (gg > 120) & (rr - bb > 40)
    trail[: int(Hh * 0.52)] = False
    cx_, cy_ = np.arange(Ww)[None, :], np.arange(Hh)[:, None]
    trail &= ~((cx_ > 1700) & (cx_ < 2050) & (cy_ < 1250))   # a car's flare by the house
    dist = cv2.distanceTransform((~trail).astype(np.uint8), cv2.DIST_L2, 5)
    osm = json.loads((CACHE / "formentor-osm.json").read_text(encoding="utf-8"))
    pts = []
    for e in osm["elements"]:
        if e["type"] == "way" and e.get("tags", {}).get("highway") in ("tertiary", "unclassified"):
            g = [t.transform(p["lon"], p["lat"]) for p in e["geometry"]]
            for (x0, y0), (x1, y1) in zip(g[:-1], g[1:]):
                k = max(1, int(math.hypot(x1 - x0, y1 - y0) / 2))
                pts += [(x0 + (x1 - x0) * j / k, y0 + (y1 - y0) * j / k) for j in range(k)]
    pts = np.array(pts)
    pts = pts[(np.hypot(pts[:, 0] - fe, pts[:, 1] - fn) < 500) & (pts[:, 0] > fe - 190) & (pts[:, 0] < fe + 590) & (pts[:, 1] > fn - 190) & (pts[:, 1] < fn + 590)]
    ph = h_at(pts[:, 0], pts[:, 1]) + 0.8
    keep = ph > -100                       # only road the sheet covers (its southern edge runs 160 m south of the fix)
    pts, ph = pts[keep], ph[keep]
    F, HOR, (LX, LY) = FRAME["focalPx3200"], FRAME["horizonRow3200"], FRAME["lampPx3200"]
    return {"fix": (fe, fn), "h_at": h_at, "pts": pts, "ph": ph, "dist": dist, "W": Ww, "H": Hh, "F": F, "HOR": HOR, "LX": LX, "LY": LY, "ti": ti}


def resect(V, tower, log):
    F, HOR, LX, LY, Ww, Hh = V["F"], V["HOR"], V["LX"], V["LY"], V["W"], V["H"]
    pts, ph, dist = V["pts"], V["ph"], V["dist"]

    def project(cam):
        E, N, h = cam
        dip = math.sqrt(2 * h / 6371000.0)
        yaw = math.atan2(tower[0] - E, tower[1] - N) - math.atan((LX - Ww / 2) / F)
        pitch = dip - math.atan((HOR - Hh / 2) / F)                       # the axis below level
        fw = (math.sin(yaw), math.cos(yaw)); rt = (math.cos(yaw), -math.sin(yaw))
        dx, dy = pts[:, 0] - E, pts[:, 1] - N
        zf = dx * fw[0] + dy * fw[1]; xr = dx * rt[0] + dy * rt[1]; up = ph - h
        c, s = math.cos(pitch), math.sin(pitch)
        zc = zf * c - up * s; yc = up * c + zf * s
        u = Ww / 2 + F * xr / np.maximum(zc, 1); v = Hh / 2 - F * yc / np.maximum(zc, 1)
        ok = (zc > 1) & (u > 5) & (u < Ww - 5) & (v > Hh * 0.55) & (v < Hh - 5)
        return u, v, ok, yaw, pitch

    def score(cam):
        u, v, ok, *_ = project(cam)
        if ok.sum() < 40:
            return 1e9
        return float(np.mean(np.minimum(dist[v[ok].astype(int), u[ok].astype(int)], 60)))

    fe, fn = V["fix"]
    best = (1e9, None)
    for de in np.arange(-30, 30.1, 1.0):
        for dn in np.arange(-24, 36.1, 1.0):
            g = float(V["h_at"](fe + de, fn + dn))
            for eye in (1.2, 1.5, 1.8):
                sc = score((fe + de, fn + dn, g + eye))
                if sc < best[0]:
                    best = (sc, (fe + de, fn + dn, g + eye), g)
    sc, cam, g = best
    u, v, ok, yaw, pitch = project(cam)
    D = math.hypot(tower[0] - cam[0], tower[1] - cam[1])
    lamp_ang = math.atan((Hh / 2 - LY) / F) - pitch
    lon, lat = V["ti"].transform(cam[0], cam[1])
    log(f"vantage: the road's trails fit to {sc:.1f} px (mean, of {int(ok.sum())} road points); {cam[0] - fe:+.1f} E "
        f"{cam[1] - fn:+.1f} N of the phone's fix, ground {g:.2f}, eye {cam[2]:.2f} m; {D:.1f} m from the tower; the frame "
        f"puts the lamp at {cam[2] + D * math.tan(lamp_ang):.1f} m")
    return {"lat": round(lat, 7), "lon": round(lon, 7), "eye": r2(cam[2]), "ground": r2(g), "fitPx": r2(sc),
            "centreBearingDeg": r2(math.degrees(yaw + math.atan((Ww / 2 - Ww / 2) / F))), "centrePitchDeg": r2(-math.degrees(pitch)),
            "lampFromFrameM": r2(cam[2] + D * math.tan(lamp_ang)), "toTowerM": r2(D), "utm3043": [r2(cam[0]), r2(cam[1])]}


def r2(v):
    return round(float(v), 2)


def bake(preview=None, log=print):
    parts = catastro_parts()
    loc = Local()
    oe, on = loc.utm(ORIGIN["lat"], ORIGIN["lon"])
    c0 = parts["part2"]["rings"][0].mean(axis=0)
    sh = Sheets(c0[0] + 1, c0[1] + 6)
    shift = register(parts, sh, log)
    house, tower, centre = house_and_tower(parts, sh, loc, shift[:2], log)
    ann = annexes(parts, sh, loc, shift[:2], log)
    ter = terraces(sh, loc, centre, log)
    rw = road_walls(sh, loc, log)
    st = stairs(sh, loc, centre, log)
    V = solve_vantage(None, loc, log)
    van = resect(V, (centre[0], centre[1]), log)
    vx, vz = loc(*van["utm3043"])
    van["x"], van["z"] = r2(vx), r2(vz)
    doc = {
        "$comment": "Written by pipeline/island_sand_to_sea_lighthouse.py; do not edit by hand. Read by lighthouse.ts.",
        "frame": "x metres toward bearing 45, z toward bearing 135, from OSM node 274070169 (where def.ts puts the "
                 "lighthouse's group); y metres above the sea (orthometric, as the island's heights)",
        "origin": {**ORIGIN, "utm3043": [r2(oe), r2(on)]},
        "registration": {"catastroShiftM": [r2(shift[0]), r2(shift[1])], "onBuildings": r2(shift[2]), "unmovedOnBuildings": r2(shift[3]),
                         "note": "the Catastro's plan moved as a whole by this much (EPSG:25831 metres E, N) to lie on the LiDAR's buildings"},
        "house": house, "tower": tower, "annexes": ann, "terraces": ter, "roadWalls": rw, "stairs": st, "vantage": van,
        "published": {"focalPlaneM": 210, "towerM": 22, "lit": 1863, "lantern": 1971, "character": "Fl(4) W 20 s"},
        "sources": [
            "PNOA LiDAR third coverage, MDT50CM and MDS50CM sheet 0645-2-2 (CC BY 4.0, MDT50cm/MDS50cm-cob3 2022-2025 scne.es)",
            "Dirección General del Catastro, INSPIRE BuildingPart, parcel 07042A00900231 (transformed; raw data not included)",
            "OpenStreetMap contributors (ODbL): the road's retaining walls 474019777, 589895844, 589895851",
            "Jack's frame mallorca-20250406-013 (the vantage, from its light trails)",
        ],
        "made": _now(),
    }
    _atomic_write_bytes(OUT, _json_bytes(doc))
    log(f"wrote {OUT.relative_to(paths.REPO_ROOT)} ({OUT.stat().st_size / 1e3:.1f} kB)")
    if preview:
        draw_preview(doc, sh, loc, Path(preview), log)
    return doc


def draw_preview(doc, sh, loc, out, log):
    """The plan over the terrain's relief, in the plan's frame (x right, z down), 10 px a metre."""
    out.mkdir(parents=True, exist_ok=True)
    S, R = 10, 50
    xs = np.arange(-R, R, 1 / S); zs = np.arange(-R, R, 1 / S)
    X, Z = np.meshgrid(xs, zs)
    # back to EPSG:3043 by inverting the local frame numerically (it is a rotation and a shift to a few mm here)
    e0, n0 = doc["origin"]["utm3043"]
    ax, az = loc(np.array([e0, e0 + 10, e0]), np.array([n0, n0, n0 + 10]))
    M = np.array([[ax[1] - ax[0], ax[2] - ax[0]], [az[1] - az[0], az[2] - az[0]]]) / 10
    Mi = np.linalg.inv(M)
    E = e0 + Mi[0, 0] * X + Mi[0, 1] * Z; N = n0 + Mi[1, 0] * X + Mi[1, 1] * Z
    T = sh.at("MDT", E, N); D = sh.at("MDS", E, N)
    gz, gx = np.gradient(T, 1 / S)
    hs = np.clip(150 + 90 * (-gx + gz) / np.sqrt(1 + gx * gx + gz * gz), 0, 255).astype(np.uint8)
    img = cv2.cvtColor(hs, cv2.COLOR_GRAY2BGR)
    nd = np.clip((D - T) / 6, 0, 1)
    img[..., 2] = np.clip(img[..., 2] * (1 - nd) + 255 * nd, 0, 255).astype(np.uint8)

    def P(x, z):
        return (int(round((x + R) * S * 16)), int(round((z + R) * S * 16)))

    for t in doc["terraces"]:
        poly = t["poly"]
        for i, e in enumerate(t["edges"]):
            a, b = poly[i], poly[(i + 1) % len(poly)]
            col = (0, 0, 255) if e["drop"] > 0.5 else (0, 200, 0)
            cv2.line(img, P(*a), P(*b), col, 2, cv2.LINE_AA, 4)
        m = np.mean(poly, axis=0)
        cv2.putText(img, f"{t['name']} {t['level']:.2f}", P(*m)[0:1] and (int((m[0] + R) * S) - 40, int((m[1] + R) * S)), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 0), 1, cv2.LINE_AA)
    h = doc["house"]
    a = math.radians(h["bearingOffsetDeg"])
    for s in ((1, 1), (1, -1), (-1, -1), (-1, 1)):
        pass
    corners = [(h["cx"] + h["half"] * (sx * math.cos(a) - sz * math.sin(a)), h["cz"] + h["half"] * (sx * math.sin(a) + sz * math.cos(a)))
               for sx, sz in ((1, 1), (1, -1), (-1, -1), (-1, 1))]
    cv2.polylines(img, [np.array([P(*c) for c in corners], np.int32)], True, (255, 255, 255), 2, cv2.LINE_AA, 4)
    for an in doc["annexes"]:
        a = math.radians(an["longBearingOffsetDeg"])
        L2, S2 = an["long"] / 2, an["short"] / 2
        corners = [(an["cx"] + sx * L2 * math.cos(a) - sz * S2 * math.sin(a), an["cz"] + sx * L2 * math.sin(a) + sz * S2 * math.cos(a))
                   for sx, sz in ((1, 1), (1, -1), (-1, -1), (-1, 1))]
        cv2.polylines(img, [np.array([P(*c) for c in corners], np.int32)], True, (255, 160, 0), 2, cv2.LINE_AA, 4)
    for w in doc["roadWalls"]:
        cv2.polylines(img, [np.array([P(p[0], p[1]) for p in w["pts"]], np.int32)], False, (255, 0, 255), 2, cv2.LINE_AA, 4)
    cv2.circle(img, P(doc["tower"]["cx"], doc["tower"]["cz"]), 4, (0, 255, 255), -1)
    cv2.imwrite(str(out / "lighthouse-plan.jpg"), img, [cv2.IMWRITE_JPEG_QUALITY, 90])
    log(f"preview: {out / 'lighthouse-plan.jpg'}")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m pipeline.island_sand_to_sea_lighthouse", description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("fetch")
    b = sub.add_parser("bake")
    b.add_argument("--preview", default=None)
    args = ap.parse_args(argv)
    try:
        if args.cmd == "fetch":
            fetch()
        else:
            bake(args.preview)
    except PlanError as e:
        print(f"island_sand_to_sea_lighthouse: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

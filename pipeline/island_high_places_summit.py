"""The ground of the place at the top of the Salzbergbahn (High places, summit.ts): its lawns, its paving and its paths
in plan, written as site/src/islands/high-places/summit-plan.ts for summit-ground.ts to draw.

Why (the proxy's walk of November 6, after N60: "the ground round [the top station] and the Rudolfsturm is a blurry
beige smear"). The island's ground there is the survey's rule for steep ground with no canopy (bare rock); the real
place is kept: mown lawns on the knoll and round the lift, asphalt paths, a paved plaza at the skywalk's root, gravel
tracks, stepped paths. None of it is in the survey, and OpenStreetMap has the paths as lines only.

How:
- the lawns and the hard ground are read off basemap.at's orthophoto (bmaporthofoto30cm, zoom 19 tiles, 0.2 m a
  pixel here; the 2024 flight: the old top station's roofs are on it) where the survey's surface model stands within
  1.2 m of its bare earth (no crowns, roofs or bridges over it): a lawn is green, bright and smooth over 1.6 m (the
  scrub and the crowns beside it are as green but rough); the hard ground is pale, grey and unsaturated. Each reading
  is closed and opened (a few pixels), traced, and simplified to 0.5 m. Only the outlines are kept; no photograph is
  drawn. Left out by hand: the smooth crowns the reading took for lawn east of the station and north of the house
  (every reading whose middle is east of -460 m or north of -120 m: the photograph has forest there);
- the paths, steps and tracks are OpenStreetMap's (the cached Overpass extract, ODbL), each with a width measured on
  the photograph (paths 2.2 to 2.6 m, the tracks 2.4 to 3 m, the steps 1.6 m) and its surface as tagged.

    pipeline/.venv/bin/python -m pipeline.island_high_places_summit [--check out.png]

Source: basemap.at, CC BY 4.0, "Datenquelle: basemap.at"; OpenStreetMap contributors, ODbL. Tiles are cached under
pipeline/terrain_cache/hallstatt-ortho/ (gitignored), as island_high_places_ortho.py's.
"""
import argparse
import math
import time
import urllib.request
from pathlib import Path

import cv2
import numpy as np
from pyproj import Transformer

from . import island_high_places as hp
from . import paths

URL = "https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg"
ZOOM = 19
CACHE = paths.PIPELINE_DIR / "terrain_cache" / "hallstatt-ortho"
# the plan's box in the island's map (metres east, north of the origin) and its pixel
E0, E1, N0, N1, RES = -545.0, -415.0, -235.0, -85.0, 0.2
OUT = paths.PIPELINE_DIR.parent / "site" / "src" / "islands" / "high-places" / "summit-plan.ts"
LAKE = 507.86


def _tile(x, y):
    p = CACHE / f"{ZOOM}-{x}-{y}.jpeg"
    if not p.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        req = urllib.request.Request(URL.format(z=ZOOM, x=x, y=y), headers={"User-Agent": hp.USER_AGENT})
        for attempt in range(3):
            try:
                with urllib.request.urlopen(req, timeout=30) as r:
                    p.write_bytes(r.read())
                break
            except Exception as e:  # noqa: BLE001
                if attempt == 2:
                    raise RuntimeError(f"basemap.at tile {x},{y}: {e}") from e
                time.sleep(2)
    im = cv2.imread(str(p), cv2.IMREAD_COLOR)
    if im is None:
        raise RuntimeError(f"basemap.at tile {p.name} unreadable")
    return im


def ortho():
    """The photograph on the plan's grid (BGR float 0..1, row 0 the north edge)."""
    w, h = round((E1 - E0) / RES), round((N1 - N0) / RES)
    ee, nn = np.meshgrid(E0 + (np.arange(w) + 0.5) * RES, N1 - (np.arange(h) + 0.5) * RES)
    lon, lat = Transformer.from_crs(hp.LOCAL_SRS, "EPSG:4326", always_xy=True).transform(ee.ravel(), nn.ravel())
    n = 2 ** ZOOM
    tx = (np.asarray(lon) + 180) / 360 * n
    lr = np.radians(np.asarray(lat))
    ty = (1 - np.log(np.tan(lr) + 1 / np.cos(lr)) / math.pi) / 2 * n
    ax, bx, ay, by = int(tx.min()), int(tx.max()), int(ty.min()), int(ty.max())
    mos = np.zeros(((by - ay + 1) * 256, (bx - ax + 1) * 256, 3), np.uint8)
    for yy in range(ay, by + 1):
        for xx in range(ax, bx + 1):
            mos[(yy - ay) * 256:(yy - ay + 1) * 256, (xx - ax) * 256:(xx - ax + 1) * 256] = _tile(xx, yy)
    mx = ((tx - ax) * 256 - 0.5).reshape(h, w).astype(np.float32)
    my = ((ty - ay) * 256 - 0.5).reshape(h, w).astype(np.float32)
    return cv2.remap(mos, mx, my, cv2.INTER_LINEAR).astype(np.float32) / 255


def canopy(shape):
    """The survey's surface over its bare earth (metres) on the plan's grid."""
    dtm, x0, y1, cell = hp.load_window("near-dtm")
    dsm, *_ = hp.load_window("near-dsm")
    h, w = shape
    cc = ((E0 + (np.arange(w) + 0.5) * RES) - x0) / cell - 0.5
    rr = (y1 - (N1 - (np.arange(h) + 0.5) * RES)) / cell - 0.5
    mx, my = np.meshgrid(cc.astype(np.float32), rr.astype(np.float32))
    return cv2.remap((dsm - dtm).astype(np.float32), mx, my, cv2.INTER_LINEAR)


def _clean(m, close, open_):
    m = m.astype(np.uint8) * 255
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (close, close)))
    return cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (open_, open_)))


def _polys(m, min_area, keep=lambda e, n: True):
    out = []
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    for c in cs:
        if cv2.contourArea(c) * RES * RES < min_area:
            continue
        a = cv2.approxPolyDP(c, 0.5 / RES, True)[:, 0, :]
        p = [(round(E0 + (x + 0.5) * RES, 1), round(N1 - (y + 0.5) * RES, 1)) for x, y in a]
        if keep(sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p)):
            out.append(p)
    return out


def read_ground():
    img = ortho()
    b, g, r = img[..., 0], img[..., 1], img[..., 2]
    exg = (2 * g - r - b) / (r + g + b + 1e-3)
    v = img.max(-1)
    sat = (v - img.min(-1)) / (v + 1e-3)
    open_ = canopy(v.shape) < 1.2
    mu = cv2.blur(v, (9, 9))
    sd = np.sqrt(np.maximum(cv2.blur(v * v, (9, 9)) - mu * mu, 0))
    lawn = _clean((exg > 0.05) & (v > 0.2) & (sd < 0.055) & open_, 11, 9)
    hard = _clean((exg < 0.03) & (v > 0.42) & (sat < 0.3) & open_, 5, 3)
    lawns = _polys(lawn, 30, keep=lambda e, n: e < -460 and n < -120)
    hards = _polys(hard, 6)
    return img, lawns, hards, canopy(v.shape)


def hard_kind(p):
    """The paving at the skywalk's root (OpenStreetMap: paving_stones), the gravel turning place by the huts (pale and
    coarse on the photograph), asphalt elsewhere (OpenStreetMap's paths here are asphalt)."""
    e, n = sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p)
    return "setts" if e > -455 and n > -125 else "gravel" if e < -505 and n > -150 else "asphalt"


def osm_ways(can):
    """The paths, steps and tracks in the box (not the bridges: those are built), with a surface and a width. Where the
    photograph sees the ground the traced hard ground has the path at its true width and place (OpenStreetMap's lines
    stand 1 to 2 m off it), so a path's line is kept only where crowns hide the ground from the photograph (the survey's
    surface over 1.2 m above its bare earth within a metre of it), and 1.5 m on each way into the open; the steps
    whole (summit.ts builds their treads)."""
    def hidden(e, n):
        c, r = int((e - E0) / RES), int((N1 - n) / RES)
        win = can[max(0, r - 5):r + 6, max(0, c - 5):c + 6]
        return win.size > 0 and float(np.median(win)) > 1.2
    def runs(pts):
        dense = []
        for (ea, na), (eb, nb) in zip(pts, pts[1:]):
            k = max(1, int(math.hypot(eb - ea, nb - na) / 0.5))
            dense += [(ea + (eb - ea) * i / k, na + (nb - na) * i / k) for i in range(k)]
        dense.append(pts[-1])
        hid = [hidden(e, n) for e, n in dense]
        grow = [any(hid[max(0, i - 3):i + 4]) for i in range(len(dense))]
        out, cur = [], []
        for p, g in zip(dense, grow):
            if g:
                cur.append(p)
            elif cur:
                out.append(cur); cur = []
        if cur:
            out.append(cur)
        # back to a line every 2 m or so
        return [r[::4] + ([r[-1]] if (len(r) - 1) % 4 else []) for r in out if len(r) >= 3]
    out = []
    for el in hp.load_osm():
        t = el.get("tags", {})
        if el["type"] != "way" or "highway" not in t or t.get("bridge") == "yes":
            continue
        pts = [hp.ll_to_xy(q["lat"], q["lon"]) for q in el.get("geometry", [])]
        if not any(E0 < e < E1 and N0 < n < N1 for e, n in pts):
            continue
        hw, sf = t["highway"], t.get("surface", "")
        if hw == "steps":
            kind, width = "steps", 1.6
        elif sf == "paving_stones":
            kind, width = "setts", 2.6
        elif sf == "pebblestone" or t.get("tracktype") == "grade2":
            kind, width = "gravel", 2.4
        elif hw in ("track", "service"):
            kind, width = "asphalt", 3.0
        else:
            kind, width = "asphalt", 2.4 if hw == "path" else 2.2
        for r in ([pts] if kind == "steps" else runs(pts)):
            out.append((el["id"], kind, width, [(round(e, 2), round(n, 2)) for e, n in r]))
    return out


def write(lawns, hards, ways):
    def ring(p):
        return "[" + ", ".join(f"[{e}, {n}]" for e, n in p) + "]"
    lines = [
        "// Written by pipeline/island_high_places_summit.py (which says how); do not edit by hand.",
        "// The ground of the place at the top of the Salzbergbahn in plan, in the island's map (metres east, north of the",
        "// origin): the lawns and the hard ground read off basemap.at's orthophoto (CC BY 4.0, \"Datenquelle: basemap.at\")",
        "// where the survey stands no crown, roof or bridge over its bare earth; the paths, steps and tracks OpenStreetMap's",
        "// (ODbL, (c) OpenStreetMap contributors), each with its surface as tagged and a width measured on the photograph.",
        f"export const PLAN_BOX = {{ e0: {E0}, e1: {E1}, n0: {N0}, n1: {N1}, res: {RES} }};",
        "export type Ring = [number, number][];",
        "/** mown lawn */",
        "export const LAWNS: Ring[] = [",
        *[f"  {ring(p)}," for p in lawns],
        "];",
        "/** paved, asphalt or gravel: the photograph's pale ground, and its surface */",
        "export const HARD: ['asphalt' | 'gravel' | 'setts', Ring][] = [",
        *[f"  ['{hard_kind(p)}', {ring(p)}]," for p in hards],
        "];",
        "/** OpenStreetMap's ways: [way id, surface, width m, line] */",
        "export const WAYS: [number, 'asphalt' | 'gravel' | 'setts' | 'steps', number, Ring][] = [",
        *[f"  [{i}, '{k}', {w}, {ring(p)}]," for i, k, w, p in ways],
        "];",
        "",
    ]
    OUT.write_text("\n".join(lines))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", default=None, help="a check picture: the photograph with the outlines over it")
    a = ap.parse_args()
    img, lawns, hards, can = read_ground()
    ways = osm_ways(can)
    write(lawns, hards, ways)
    print(f"summit plan: {len(lawns)} lawns, {len(hards)} hard, {len(ways)} ways -> {OUT}")
    if a.check:
        vis = (img * 255).astype(np.uint8)
        px = lambda e, n: (int((e - E0) / RES), int((N1 - n) / RES))  # noqa: E731
        for p in lawns:
            cv2.polylines(vis, [np.array([px(*q) for q in p], np.int32)], True, (0, 255, 0), 1, cv2.LINE_AA)
        for p in hards:
            cv2.polylines(vis, [np.array([px(*q) for q in p], np.int32)], True, (255, 0, 255), 1, cv2.LINE_AA)
        for _, k, w, p in ways:
            c = {"asphalt": (0, 0, 255), "gravel": (0, 200, 255), "setts": (255, 255, 0), "steps": (255, 255, 255)}[k]
            cv2.polylines(vis, [np.array([px(*q) for q in p], np.int32)], False, c, max(1, int(w / RES / 4)), cv2.LINE_AA)
        cv2.imwrite(a.check, vis)

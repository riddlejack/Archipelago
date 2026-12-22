"""The High places island: one style record per house of the old town (the `village` cut), for the house kit.

    python -m pipeline.island_high_places_houses fetch     basemap.at's orthophoto over the cut, zoom 19, into
                                                           terrain_cache/source/basemap-ortho/ (gitignored)
    python -m pipeline.island_high_places_houses bake      reads the tiles, the 1 m surface model, buildings.json/.bin
                                                           and writes site/public/_islands/high-places/houses.json
    python -m pipeline.island_high_places_houses sheet     a contact sheet of the records over the orthophoto (scratch)

What a record holds and where each field comes from, in order of trust:
  geometry   storeys (the fitted eave over the ground, 2.85 m a storey), each wall's length and facing (the fitted
             mesh of pipeline/island_high_places_town.py).
  roof       each roof face's colour and covering, read from basemap.at's orthophoto (about 0.2 m a pixel at zoom
             19, CC BY 4.0, "Datenquelle: basemap.at"), registered to the fitted roof first (the photograph leans:
             a roof stands off its footprint by its height times the aerial camera's angle, so the fitted roof's
             outline is slid over the photograph's edges until they agree). Read as numbers, never pasted on.
             Chimneys and dormers: the 1 m surface model standing over the fitted roof in a small knot (a chimney:
             one to three cells 0.7 m or more over the roof; a dormer: a longer knot, 0.5 to 2.4 m over a slope,
             clear of the ridge). Skylights: a compact patch on a face darker or bluer than the face, with nothing
             standing over the roof there.
  walls      finish (plaster, timber over a plastered ground floor, all timber), colour, shutters, galleries:
             `photographed` where Jack's frames show the house (WALLS_SEEN, each wall read off his photographs
             by name), `referenced` where openly licensed photographs of the street show it (REFERENCED), else
             `rule`: the district rules (DISTRICTS), drawn from his telephoto frame of the hillside
             (hallstatt-feb-20250224-002) and the stack photograph, and named as rule-made.
The lakefront row's 36 houses keep their hand-read styles (site/src/islands/high-places/lakefront-houses.ts);
their records carry the orthophoto's roofs and the survey's chimneys and dormers beside them.
"""

import argparse
import json
import math
import sys
import time
import urllib.request

import numpy as np

from . import paths
from .island_high_places import LAKE_LEVEL_M, ORIGIN, PUBLIC, USER_AGENT, load_window, ll_to_xy

ORTHO = paths.PIPELINE_DIR / "terrain_cache" / "source" / "basemap-ortho"
TILE_URL = "https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg"
ZOOM = 19
UA = USER_AGENT.replace("personal photography site", "personal photography site; pipeline/island_high_places_houses.py")
# the village cut (pipeline/island_high_places.py CUTS["village"]): centre (-80, 40), 580 x 560 m; a margin round it
CUT = (-380.0, 220.0, -250.0, 330.0)  # x0, x1, y0, y1 in the island's map
PX = 0.2  # the mosaic's pixel, metres
STOREY = 2.85

# ---------------------------------------------------------------------------------------------- the map's frame

_A, _F = 6378137.0, 1 / 298.257222101


def xy_to_ll(x, y):
    """The island's map to degrees: ll_to_xy inverted by Newton's method (arrays welcome)."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    lat = ORIGIN[0] + y / 111_200.0
    lon = ORIGIN[1] + x / (111_320.0 * math.cos(math.radians(ORIGIN[0])))
    f = np.vectorize(ll_to_xy)
    for _ in range(4):
        fx, fy = f(lat, lon)
        d = 1e-5
        ax, ay = f(lat + d, lon)
        bx, by = f(lat, lon + d)
        j11, j12, j21, j22 = (ax - fx) / d, (bx - fx) / d, (ay - fy) / d, (by - fy) / d
        det = j11 * j22 - j12 * j21
        ex, ey = x - fx, y - fy
        lat = lat + (j22 * ex - j12 * ey) / det
        lon = lon + (-j21 * ex + j11 * ey) / det
    return lat, lon


def tile_xy(lat, lon, z=ZOOM):
    n = 2 ** z
    x = (np.asarray(lon) + 180.0) / 360.0 * n
    la = np.radians(np.asarray(lat))
    y = (1.0 - np.log(np.tan(la) + 1.0 / np.cos(la)) / math.pi) / 2.0 * n
    return x, y


def _tiles():
    lat, lon = xy_to_ll(np.array([CUT[0], CUT[1], CUT[0], CUT[1]]), np.array([CUT[2], CUT[2], CUT[3], CUT[3]]))
    tx, ty = tile_xy(lat, lon)
    return range(int(tx.min()), int(tx.max()) + 1), range(int(ty.min()), int(ty.max()) + 1)


# ---------------------------------------------------------------------------------------------- fetch

def fetch(log=print):
    xs, ys = _tiles()
    got = 0
    for y in ys:
        for x in xs:
            out = ORTHO / str(ZOOM) / str(y) / f"{x}.jpeg"
            if out.exists() and out.stat().st_size > 0:
                continue
            out.parent.mkdir(parents=True, exist_ok=True)
            req = urllib.request.Request(TILE_URL.format(z=ZOOM, y=y, x=x), headers={"User-Agent": UA})
            for attempt in range(4):
                try:
                    with urllib.request.urlopen(req, timeout=30) as r:
                        out.write_bytes(r.read())
                    break
                except Exception as e:  # noqa: BLE001
                    log(f"tile {y}/{x}: {e}; again")
                    time.sleep(2 + 3 * attempt)
            got += 1
            time.sleep(0.3)  # one request at a time, a third of a second apart
    (ORTHO / "manifest.json").write_text(json.dumps({
        "source": "basemap.at Orthofoto (bmaporthofoto30cm), Web Mercator tiles",
        "url_template": TILE_URL, "zoom": ZOOM, "tiles_x": [xs.start, xs.stop - 1], "tiles_y": [ys.start, ys.stop - 1],
        "licence": "Creative Commons Attribution 4.0 International", "credit": "Datenquelle: basemap.at",
        "fetched": time.strftime("%Y-%m-%d"), "user_agent": UA,
        "use": "read as numbers (each roof face's colour and covering, skylights); never shown as a picture"}, indent=1))
    log(f"orthophoto: {len(xs) * len(ys)} tiles over the cut, {got} fetched now")


def mosaic():
    """The orthophoto resampled onto the island's map, PX metres a pixel, row 0 at the cut's north edge."""
    from PIL import Image
    cache = ORTHO / f"mosaic-village-{PX:.2f}.npy"
    if cache.exists():
        return np.load(cache)
    xs, ys = _tiles()
    big = np.zeros((len(ys) * 256, len(xs) * 256, 3), np.uint8)
    for j, y in enumerate(ys):
        for i, x in enumerate(xs):
            with Image.open(ORTHO / str(ZOOM) / str(y) / f"{x}.jpeg") as im:
                big[j * 256:(j + 1) * 256, i * 256:(i + 1) * 256] = np.asarray(im.convert("RGB"))
    W, H = int(round((CUT[1] - CUT[0]) / PX)), int(round((CUT[3] - CUT[2]) / PX))
    ex = CUT[0] + (np.arange(W) + 0.5) * PX
    ny = CUT[3] - (np.arange(H) + 0.5) * PX
    # the map to tile pixels is smooth: solve it on a coarse lattice and interpolate
    gx, gy = np.meshgrid(ex[::50], ny[::50])
    lat, lon = xy_to_ll(gx, gy)
    tx, ty = tile_xy(lat, lon)
    from scipy.interpolate import RegularGridInterpolator
    fx = RegularGridInterpolator((ny[::50][::-1], ex[::50]), ((tx - xs.start) * 256)[::-1], bounds_error=False, fill_value=None)
    fy = RegularGridInterpolator((ny[::50][::-1], ex[::50]), ((ty - ys.start) * 256)[::-1], bounds_error=False, fill_value=None)
    X, Y = np.meshgrid(ex, ny)
    pts = np.stack([Y.ravel(), X.ravel()], 1)
    px, py = fx(pts).reshape(H, W) - 0.5, fy(pts).reshape(H, W) - 0.5
    import cv2
    out = cv2.remap(big, px.astype(np.float32), py.astype(np.float32), cv2.INTER_LINEAR)
    np.save(cache, out)
    return out


# ---------------------------------------------------------------------------------------------- the fitted town

def load_town():
    """buildings.json and its mesh: per-vertex position (map metres, z over the lake), normal, uv, part; indices."""
    doc = json.loads((PUBLIC / "buildings.json").read_text())
    buf = (PUBLIC / "buildings.bin").read_bytes()
    blk = {b["name"]: b for b in doc["layout"]["blocks"]}

    def arr(name, dtype, items):
        b = blk[name]
        a = np.frombuffer(buf, dtype, b["count"] * items, b["offset"])
        return a.reshape(b["count"], items) if items > 1 else a
    return doc, arr("position", "<f4", 3), arr("normal", "<f4", 3), arr("uv", "<f4", 2), arr("part", "u1", 1), arr("index", "<u4", 1)


def in_cut(b):
    x, y = b["centroid"]
    return CUT[0] + 10 <= x <= CUT[1] - 10 and CUT[2] + 10 <= y <= CUT[3] - 10


def faces_of(b, P, N, PT, I, part=2):
    """A building's triangles of one part grouped into planes: [{normal, tris (k, 3, 3)}]."""
    t = I[b["first_index"]:b["first_index"] + b["index_count"]].reshape(-1, 3)
    t = t[PT[t[:, 0]] == part]
    out = []
    for tri in t:
        n = N[tri[0]].astype(float)
        p = P[tri].astype(float)
        d = float(n @ p[0])
        for f in out:
            if f["normal"] @ n > 0.999 and abs(f["d"] - d) < 0.05:
                f["tris"].append(p)
                break
        else:
            out.append({"normal": n, "d": d, "tris": [p]})
    for f in out:
        f["tris"] = np.array(f["tris"])
    return out


def raster_faces(faces, x0, y1, w, h, cell=PX):
    """Face index (-1 none) and height on a grid of `cell` metres with its top-left corner at map (x0, y1); the highest face wins."""
    fid = np.full((h, w), -1, np.int32)
    zb = np.full((h, w), -np.inf)
    for k, f in enumerate(faces):
        for p in f["tris"]:
            c = (p[:, 0] - x0) / cell - 0.5
            r = (y1 - p[:, 1]) / cell - 0.5
            c0, c1 = max(0, int(math.floor(c.min()))), min(w - 1, int(math.ceil(c.max())))
            r0, r1 = max(0, int(math.floor(r.min()))), min(h - 1, int(math.ceil(r.max())))
            if c1 < c0 or r1 < r0:
                continue
            gc, gr = np.meshgrid(np.arange(c0, c1 + 1), np.arange(r0, r1 + 1))
            d = (c[1] - c[0]) * (r[2] - r[0]) - (c[2] - c[0]) * (r[1] - r[0])
            if abs(d) < 1e-9:
                continue
            l1 = ((gc - c[0]) * (r[2] - r[0]) - (c[2] - c[0]) * (gr - r[0])) / d
            l2 = ((c[1] - c[0]) * (gr - r[0]) - (gc - c[0]) * (r[1] - r[0])) / d
            ins = (l1 >= -1e-6) & (l2 >= -1e-6) & (l1 + l2 <= 1 + 1e-6)
            z = p[0, 2] + l1 * (p[1, 2] - p[0, 2]) + l2 * (p[2, 2] - p[0, 2])
            sub = zb[r0:r1 + 1, c0:c1 + 1]
            win = ins & (z > sub)
            sub[win] = z[win]
            fid[r0:r1 + 1, c0:c1 + 1][win] = k
    return fid, zb


# ---------------------------------------------------------------------------------------------- the roofs

def _gradient(img):
    import cv2
    g = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY).astype(np.float32)
    g = cv2.GaussianBlur(g, (0, 0), 1.0)
    gx, gy = cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)
    return np.hypot(gx, gy)


# metres: the furthest a roof is slid looking for its place in the photograph. Laid over it unshifted, the fitted
# roofs already sit on the photograph's within about a metre (basemap.at's mosaic is close to a true orthophoto
# over the old town), so the search is short and a long slide must pay for itself (LEAN_COST per metre).
REACH = 1.6
LEAN_COST = 0.03


def register(b, faces, G, H):
    """Where the fitted roof lies in the orthophoto: the shift (east, north metres) that lays its outline and its
    ridges over the photograph's edges, and how sure (the peak's normalised correlation)."""
    import cv2
    allp = np.concatenate([f["tris"].reshape(-1, 3) for f in faces])
    m = REACH + 1.0
    x0, x1 = allp[:, 0].min() - m, allp[:, 0].max() + m
    y0, y1 = allp[:, 1].min() - m, allp[:, 1].max() + m
    c0 = int(math.floor((x0 - CUT[0]) / PX))
    r0 = int(math.floor((CUT[3] - y1) / PX))
    w = int(math.ceil((x1 - x0) / PX))
    h = int(math.ceil((y1 - y0) / PX))
    gx0, gy1 = CUT[0] + c0 * PX, CUT[3] - r0 * PX
    fid, _ = raster_faces(faces, gx0, gy1, w, h)
    e = np.zeros_like(fid, np.float32)
    e[:-1, :] += fid[:-1, :] != fid[1:, :]
    e[:, :-1] += fid[:, :-1] != fid[:, 1:]
    e = (e > 0).astype(np.float32)
    s = int(REACH / PX)
    tmpl = e[s:h - s, s:w - s]
    if tmpl.sum() < 20 or r0 < 0 or c0 < 0 or r0 + h > G.shape[0] or c0 + w > G.shape[1]:
        return None
    win = G[r0:r0 + h, c0:c0 + w]
    res = cv2.matchTemplate(win, tmpl, cv2.TM_CCOEFF_NORMED)
    jj, ii = np.mgrid[0:res.shape[0], 0:res.shape[1]]
    paid = res - LEAN_COST * np.hypot(ii - s, jj - s) * PX
    j, i = np.unravel_index(int(np.argmax(paid)), res.shape)
    return {"shift": ((i - s) * PX, -(j - s) * PX), "score": float(res[j, i]), "grid": (gx0, gy1, w, h), "fid": fid,
            "px": (c0 + (i - s), r0 + (j - s))}


def _hsv(rgb):
    import colorsys
    return colorsys.rgb_to_hsv(*(np.asarray(rgb, float) / 255.0))


def to_lin(c):
    c = np.asarray(c, float) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(np.asarray(c, float), 0, 1)
    return np.round(255 * np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)).astype(int)


def hexs(c):
    c = to_srgb(c)
    return "#%02x%02x%02x" % tuple(int(v) for v in c)


def face_geometry(f):
    n = f["normal"]
    p = f["tris"]
    a = 0.5 * np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1).sum()
    pitch = math.degrees(math.acos(min(1.0, abs(n[2]))))
    falls = (math.degrees(math.atan2(n[0], n[1])) + 360) % 360 if pitch > 3 else None  # the bearing it falls toward
    return a, pitch, falls


def read_faces(faces, reg, M):
    """Each face's pixels in the orthophoto (eroded off its edges): their median colour, how much fine texture
    they carry (the high-passed luminance's spread over its level), and small patches that stand apart from the
    face (skylight candidates, in map metres)."""
    import cv2
    fid = reg["fid"]
    c0, r0 = reg["px"]
    gx0, gy1, w, h = reg["grid"]
    out = []
    for k, f in enumerate(faces):
        area, pitch, falls = face_geometry(f)
        mask = (fid == k).astype(np.uint8)
        pix = None
        for e in (3, 2, 1, 0):
            m = cv2.erode(mask, np.ones((2 * e + 1, 2 * e + 1), np.uint8)) if e else mask
            rr, cc = np.nonzero(m)
            if len(rr) >= 25 or e == 0:
                break
        rr2, cc2 = rr + r0, cc + c0
        ok = (rr2 >= 0) & (cc2 >= 0) & (rr2 < M.shape[0]) & (cc2 < M.shape[1])
        rr, cc, rr2, cc2 = rr[ok], cc[ok], rr2[ok], cc2[ok]
        rec = {"area": round(float(area), 1), "pitch": round(pitch, 1), "falls": None if falls is None else round(falls, 1),
               "normal": [round(float(v), 4) for v in f["normal"]], "pixels": int(len(rr))}
        if len(rr) >= 8:
            pix = M[rr2, cc2].astype(float)
            med = np.median(pix, 0)
            lum = pix @ np.array([0.2126, 0.7152, 0.0722])
            # texture: the luminance less its own blur, over the face
            y0, y1_, x0, x1 = rr2.min(), rr2.max() + 1, cc2.min(), cc2.max() + 1
            g = cv2.cvtColor(M[y0:y1_, x0:x1], cv2.COLOR_RGB2GRAY).astype(np.float32)
            hp = g - cv2.GaussianBlur(g, (0, 0), 1.5)
            tex = float(np.std(hp[rr2 - y0, cc2 - x0])) / max(8.0, float(np.median(lum)))
            rec.update({"rgb": [int(round(v)) for v in med], "lum": round(float(np.median(lum)), 1), "texture": round(tex, 3)})
            # patches apart from the face: much darker or much brighter than it, compact, 0.4 to 2 m across
            dev = lum - np.median(lum)
            mad = 1.4826 * np.median(np.abs(dev)) + 4.0
            odd = np.zeros((h, w), np.uint8)
            odd[rr[np.abs(dev) > 3.2 * mad], cc[np.abs(dev) > 3.2 * mad]] = 1
            n, lab, st, cen = cv2.connectedComponentsWithStats(odd, 8)
            spots = []
            for j in range(1, n):
                bw, bh, ar = st[j, 2] * PX, st[j, 3] * PX, st[j, 4] * PX * PX
                if 0.25 <= ar <= 3.5 and max(bw, bh) <= 2.4 and ar / max(1e-6, bw * bh) > 0.45:
                    sel = lab == j
                    sign = float(np.sign(np.mean(dev[sel[rr, cc]])))
                    ex = gx0 + (cen[j, 0] + 0.5) * PX
                    ny = gy1 - (cen[j, 1] + 0.5) * PX
                    spots.append({"at": [round(ex, 2), round(ny, 2)], "size": [round(bw, 2), round(bh, 2)], "dark": sign < 0})
            rec["spots"] = spots
        out.append(rec)
    return out


class Survey:
    """The 1 m surface model (first return) as heights over the lake."""

    def __init__(self):
        self.h, self.x0, self.y1, self.cell = load_window("near-dsm")

    def at(self, x, y):
        c = np.clip(((np.asarray(x) - self.x0) / self.cell).astype(int), 0, self.h.shape[1] - 1)
        r = np.clip(((self.y1 - np.asarray(y)) / self.cell).astype(int), 0, self.h.shape[0] - 1)
        return self.h[r, c].astype(float) - LAKE_LEVEL_M


def knots(b, faces, survey):
    """What stands over the fitted roof in the surface model: chimneys (a knot of one to three 1 m cells at least
    0.7 m over the roof) and dormers (a longer knot 0.45 to 2.6 m over a slope of 22 degrees or more, its top
    under the ridge). Cells at the roof's edge are left out (an eave under a neighbour's, a crown leaning over)."""
    import cv2
    allp = np.concatenate([f["tris"].reshape(-1, 3) for f in faces])
    x0, y1 = math.floor(allp[:, 0].min()) - 1, math.ceil(allp[:, 1].max()) + 1
    w, h = int(math.ceil(allp[:, 0].max()) + 1 - x0), int(y1 - math.floor(allp[:, 1].min()) + 1)
    fid, zb = raster_faces(faces, x0, y1, w, h, cell=1.0)
    inside = (fid >= 0).astype(np.uint8)
    core = cv2.erode(inside, np.ones((3, 3), np.uint8)).astype(bool)
    gx, gy = np.meshgrid(x0 + 0.5 + np.arange(w), y1 - 0.5 - np.arange(h))
    r = np.where(inside > 0, survey.at(gx, gy) - zb, 0.0)
    ridge = float(allp[:, 2].max())
    chim, dorm = [], []
    tree = (r > 3.2) & core
    up = ((r > 0.45) & core & ~tree).astype(np.uint8)
    n, lab, st, cen = cv2.connectedComponentsWithStats(up, 4)
    for j in range(1, n):
        sel = lab == j
        cells = int(st[j, 4])
        top = float(r[sel].max())
        k = int(np.bincount(fid[sel]).argmax())
        _, pitch, falls = face_geometry(faces[k])
        ex, ny = x0 + cen[j, 0] + 0.5, y1 - cen[j, 1] - 0.5
        zr = float(zb[sel].max())
        if cells <= 3 and top >= 0.7 and top < 3.2:
            chim.append({"at": [round(ex, 2), round(ny, 2)], "over": round(top, 2), "roof": round(zr, 2)})
        elif 3 <= cells <= 18 and pitch >= 22 and 0.45 <= np.median(r[sel]) <= 2.6 and zr + top < ridge + 0.3:
            ys, xs = np.nonzero(sel)
            # its width along the eave (across the fall) and its depth up the slope
            fx, fy = math.sin(math.radians(falls)), math.cos(math.radians(falls))
            px_, py_ = xs + x0 + 0.5, y1 - ys - 0.5
            along = px_ * fy - py_ * fx
            up_ = -(px_ * fx + py_ * fy)
            wid, dep = float(along.max() - along.min() + 1), float(up_.max() - up_.min() + 1)
            if wid <= 6.5 and dep <= 6.5:
                dorm.append({"at": [round(ex, 2), round(ny, 2)], "faces": round(falls, 1), "width": round(wid, 1),
                             "depth": round(dep, 1), "over": round(float(np.median(r[sel])), 2), "roof": round(zr, 2)})
    return chim, dorm, float(np.mean(np.abs(r[core & ~tree]))) if (core & ~tree).any() else None


# ---------------------------------------------------------------------------------------------- the walls

def walls_of(b, P, N, PT, I):
    """The building's wall planes (parts 0, 1, 4): the bearing each faces, its length along the ground and its height."""
    out = []
    for part in (0, 1, 4):
        for f in faces_of(b, P, N, PT, I, part):
            n = f["normal"]
            if abs(n[2]) > 0.1:
                continue
            u = np.array([-n[1], n[0]])
            pts = f["tris"].reshape(-1, 3)
            along = pts[:, :2] @ u
            bearing = (math.degrees(math.atan2(n[0], n[1])) + 360) % 360
            for w in out:
                if abs(((w["faces"] - bearing + 540) % 360) - 180) < 2 and abs(w["d"] - float(n[:2] @ pts[0, :2])) < 0.1:
                    w["lo"], w["hi"], w["top"] = min(w["lo"], along.min()), max(w["hi"], along.max()), max(w["top"], pts[:, 2].max())
                    break
            else:
                out.append({"faces": bearing, "d": float(n[:2] @ pts[0, :2]), "lo": float(along.min()), "hi": float(along.max()),
                            "top": float(pts[:, 2].max())})
    return [{"faces": round(w["faces"], 1), "length": round(w["hi"] - w["lo"], 2), "top": round(w["top"], 2)}
            for w in out if w["hi"] - w["lo"] >= 1.0]


# The trinity column on the Marktplatz (the orthophoto), the middle of the `markt` district
MARKT = (3.0, 26.0)


def district(b):
    """Which district's rules a house unseen takes: `markt` (round the Marktplatz), `lakefront` (by the water),
    `hillside` (up the slope behind the Seestrasse, where his telephoto frame of February looks), `town` (the rest)."""
    x, y = b["centroid"]
    if math.hypot(x - MARKT[0], y - MARKT[1]) < 42:
        return "markt"
    if b.get("to_lake", 99) <= 22:
        return "lakefront"
    if b["ground_high"] >= 9.0:
        return "hillside"
    return "town"


# The district rules: shares and palettes for a house nobody photographed (sRGB). Named as rule-made in SOURCES.md.
#   lakefront, town: the stack photograph's lakefront (the palettes of lakefront-houses.ts, read off -001).
#   hillside: Jack's telephoto frame of the hillside above the Seestrasse (hallstatt-feb-20250224-002), counted
#             house by house: about half are timber over a plastered ground floor, a fifth all timber, the rest
#             plaster with a boarded gable; frames white or orange-brown on timber, green or dark shutters only on
#             plaster; a gallery to every other house on its downhill side. Its timber reads #573214 dark to
#             #9b5811 sunlit under his February grade, the plaster #c4c0ad, so the timber is a twelfth of the
#             plaster's light (the stack's palettes keep the same ratio and are used).
#   markt: openly licensed photographs of the Marktplatz (REFERENCED): pastel plaster with white surrounds, brown
#          or green shutters, balconies with flower boxes on the square, half-hipped gables.
DISTRICTS = {
    "lakefront": {"finish": {"plaster": 0.62, "timber-upper": 0.3, "timber": 0.08},
                  "plaster": ["#ece8df", "#e6e1d5", "#e9dfc2", "#e5d3a2", "#e0c489", "#dcb9a5", "#d6dfc8", "#e3e0d6", "#d8d3c6", "#f0ede6"],
                  "shutters": 0.55, "gallery": 0.45, "surround": 0.35},
    "town": {"finish": {"plaster": 0.72, "timber-upper": 0.22, "timber": 0.06},
             "plaster": ["#ece8df", "#e6e1d5", "#e9dfc2", "#e5d3a2", "#e3e0d6", "#d8d3c6", "#f0ede6", "#dcb9a5"],
             "shutters": 0.6, "gallery": 0.35, "surround": 0.3},
    "hillside": {"finish": {"plaster": 0.3, "timber-upper": 0.5, "timber": 0.2},
                 "plaster": ["#efede6", "#ece8df", "#e8e3d6", "#e9dfc2", "#e3e0d6"],
                 "shutters": 0.5, "gallery": 0.5, "surround": 0.1, "frames": ["#ece9e1", "#ece9e1", "#b06a2c", "#3a2c22"]},
    "markt": {"finish": {"plaster": 0.88, "timber-upper": 0.12, "timber": 0.0},
              "plaster": ["#e8dcc0", "#e4aea6", "#eeeae4", "#e3ece6", "#ecca6c", "#9fcdc6", "#f0ede6", "#e5d3a2"],
              "shutters": 0.75, "gallery": 0.6, "surround": 0.7},
}
TIMBER = ["#6b4e38", "#5c4331", "#7a5a40", "#4f3b2c", "#86664a", "#3f3026"]
SHUTTERS = ["#4c6247", "#6a4a36", "#8f958c", "#b9b0a0", "#3f5560", "#7b2f2a"]

# What his photographs show, by house (OpenStreetMap way id). The lakefront row's hand-read styles live in
# lakefront-houses.ts (NAMED and ROW_325, read off the stack photograph -001 with the footprints laid over it by a
# camera fitted to the Evangelical tower); their walls are taken from there, and named here so the record says so.
WALLS_SEEN = {
    166566054: {"from": ["hallstatt-apr-20250428-001", "hallstatt-apr-20250427-003", "hallstatt-feb-20250224-001"],
                "finish": "plaster", "plaster": "#e4b352", "timber": "#5a3f2c", "shutters": None, "surround": True, "gallery": 80, "covering": "tin",
                "says": "the Seehotel Gruener Baum: ochre plaster, pale bands round the windows, dark timber balconies to the lake, the silver-grey tin mansard with its dormers (seen from above in the orthophoto too)"},
    329761896: {"from": ["hallstatt-apr-20250428-001"], "finish": "plaster", "plaster": "#f1eee7", "timber": "#8c8882", "shutters": "#bcb6a8", "surround": False, "gallery": 68, "says": "the white inn north of the church: white plaster, grey-beige shutters, grey weathered galleries, dark bargeboards"},
    329761909: {"from": ["hallstatt-apr-20250428-001"], "finish": "timber-upper", "plaster": "#e9e4d8", "timber": "#94683f", "shutters": None, "surround": False, "gallery": 102, "says": "one footprint, three houses: the yellow-and-white house, the chalet with the bay window, the chalet of the carved galleries"},
    329761910: {"from": ["hallstatt-apr-20250428-001"], "finish": "plaster", "plaster": "#eeebe4", "timber": "#6e4a3c", "shutters": None, "surround": False, "gallery": None, "says": "the house behind the ferry: white plaster, the boarded dormer, the red banners"},
    329761893: {"from": ["hallstatt-apr-20250428-001"], "finish": "timber-upper", "plaster": "#e8e3d8", "timber": "#85593a", "shutters": None, "surround": False, "gallery": 96, "covering": "slate", "says": "the big chalet behind the carved galleries: boards over a plastered ground floor; steep slate gables in the photograph where the fitted roof is flat"},
    329761899: {"from": ["hallstatt-apr-20250428-001"], "finish": "plaster", "plaster": "#eae6de", "timber": "#6f5038", "shutters": "#6a4a36", "surround": False, "gallery": 100, "says": "the tall pale house at the frame's right edge, a balcony under wide eaves"},
    1047514604: {"from": ["hallstatt-apr-20250428-001"], "finish": "timber", "plaster": None, "timber": "#7a5840", "shutters": None, "surround": False, "gallery": None, "says": "the timber veranda and shop row on the quay in front of the inn"},
}
# Openly licensed photographs of the Marktplatz (Wikimedia Commons; looked at, never pasted on). Which footprint is
# which is a judgment: by the order of the fronts round the square, their sunlit faces (the north side faces the
# midday sun) and the orange awning the orthophoto shows on 329761905's south front.
COMMONS = {
    "m2": "File:Marktplatz, Hallstatt, 17.05.2019.jpg (Liberaler Humanist, CC BY-SA 3.0)",
    "m3": "File:Marktplatz Hallstatt Oberoesterreich.jpg (Zeitblick, CC BY-SA 3.0)",
    "m5": "File:Hallstatt Altstadt 09.JPG (Zairon, CC BY-SA 3.0)",
    "m6": "File:Hallstatt Altstadt 10.JPG (Zairon, CC BY-SA 3.0)",
    "m1": "File:Hallstatt Marktplatz 02.jpg (Werner100359, CC BY-SA 4.0)",
    "m4": "File:Hallstatt City Center.jpg (Rizka, CC BY-SA 4.0)",
}
REFERENCED = {
    329761903: {"from": ["m2", "m5", "m6"], "finish": "plaster", "plaster": "#e8dcc0", "shutters": "#7a4a2c", "surround": True,
                "gallery": "square", "covering": "shingle", "roof_note": "two half-hipped gables to the square, light grey wood shingles",
                "says": "the cream house with two gables on the square's north-west corner, brown shutters, a long timber balcony hung with green"},
    329761907: {"from": ["m2", "m5", "m6"], "finish": "plaster", "plaster": "#e4aea6", "shutters": None, "surround": True,
                "gallery": "square", "says": "the narrow rose house with white surrounds and a dark timber balcony, then the white house grown over with vine"},
    329761905: {"from": ["m3", "m5"], "finish": "plaster", "plaster": "#ecca6c", "shutters": "#6a4a36", "surround": True,
                "gallery": "square", "says": "the yellow corner house to the lake street (the Konditorei), brown shutters, flower boxes, striped awnings over the ground floor"},
    976651752: {"from": ["m6", "m4"], "finish": "plaster", "plaster": "#9fcdc6", "shutters": None, "surround": True,
                "gallery": None, "says": "the turquoise house on the square's west side, white frames, red geraniums in boxes, dormers"},
}


def _pick(seq, r):
    return seq[int(r * len(seq)) % len(seq)]


def _rnd(seed, k):
    x = (seed ^ (k * 0x9E3779B9)) & 0xFFFFFFFF
    x = (((x ^ (x >> 16)) * 0x85EBCA6B) & 0xFFFFFFFF)
    x = (((x ^ (x >> 13)) * 0xC2B2AE35) & 0xFFFFFFFF)
    return ((x ^ (x >> 16)) & 0xFFFFFFFF) / 4294967296.0


def wall_record(b, walls, dist):
    """The walls' finish, colour, shutters, frames and galleries: photographed, referenced, or by the district's rule."""
    osm, seed = b["osm"], b["seed"]
    r = lambda k: _rnd(seed, 300 + k)  # noqa: E731
    rule = DISTRICTS[dist]
    small = b["area"] < 32 or (b["eave"] - b["ground"]) < 4.2
    if (small or b.get("part4")) and osm not in WALLS_SEEN:
        t = _pick(TIMBER, r(1))
        return {"finish": "timber", "timber": t, "plaster": None, "shutters": None, "frames": "#d9d4c8", "surround": False,
                "gallery": None, "source": "rule", "district": dist, "says": "a shed or a store: boards all over (the rule for anything under 32 m2 or 4.2 m to the eave)"}
    roll, finish = r(2), "plaster"
    for k, share in rule["finish"].items():
        if roll < share:
            finish = k
            break
        roll -= share
    lake = max(walls, key=lambda w: w["length"] * max(0.0, math.cos(math.radians(w["faces"] - 80))) + 1e-3 * w["length"]) if walls else None
    rec = {
        "finish": finish,
        "plaster": _pick(rule["plaster"], r(3)) if finish != "timber" else None,
        "timber": _pick(TIMBER, r(4)),
        "shutters": _pick(SHUTTERS, r(5)) if finish == "plaster" and r(6) < rule["shutters"] else None,
        "frames": _pick(rule.get("frames", ["#e9e7e0"]), r(7)),
        "surround": finish == "plaster" and r(8) < rule["surround"],
        "gallery": {"faces": lake["faces"]} if lake and r(9) < rule["gallery"] and lake["length"] >= 4.5 else None,
        "source": "rule", "district": dist,
    }
    if osm in WALLS_SEEN:
        s = WALLS_SEEN[osm]
        rec.update({k: s[k] for k in ("finish", "plaster", "timber", "shutters", "surround")})
        rec["gallery"] = None if s["gallery"] is None else {"faces": s["gallery"]}
        rec.update({"source": "photographed", "photographs": s["from"], "says": s["says"], "style": "lakefront-houses.ts NAMED"})
    elif osm in REFERENCED:
        s = REFERENCED[osm]
        rec.update({k: s[k] for k in ("finish", "plaster", "shutters", "surround")})
        sq = max(walls, key=lambda w: w["length"] * max(0.0, math.cos(math.radians(w["faces"] - _bearing_to(b, MARKT))))) if walls else None
        rec["gallery"] = {"faces": sq["faces"]} if s.get("gallery") == "square" and sq else None
        rec.update({"source": "referenced", "references": [COMMONS[k] for k in s["from"]], "says": s["says"]})
        if s.get("roof_note"):
            rec["roof_note"] = s["roof_note"]
    return rec


def _seen_covering(osm):
    return (WALLS_SEEN.get(osm) or REFERENCED.get(osm) or {}).get("covering")


def _bearing_to(b, p):
    x, y = b["centroid"]
    return (math.degrees(math.atan2(p[0] - x, p[1] - y)) + 360) % 360


# ---------------------------------------------------------------------------------------------- the roof's reading

def fit_sun(recs):
    """The orthophoto's sun, from how bright each building's roof faces are against one another: luminance =
    the roof's own (one per building) x (ambient + the sun on the face), fitted over every building with two faces."""
    rows = [(i, np.array(f["normal"]), math.log(max(f["lum"], 4.0))) for i, r in enumerate(recs) for f in r["faces"]
            if "lum" in f and f["pixels"] > 60 and f["area"] > 12 and sum(1 for g in r["faces"] if "lum" in g) >= 2]
    B = np.array([a for a, _, _ in rows])
    Nn = np.array([n for _, n, _ in rows])
    L = np.array([v for *_, v in rows])
    best = None
    for az in range(120, 241, 2):
        for el in range(25, 71, 2):
            s = np.array([math.sin(math.radians(az)) * math.cos(math.radians(el)), math.cos(math.radians(az)) * math.cos(math.radians(el)), math.sin(math.radians(el))])
            for amb in (0.3, 0.45, 0.6, 0.75, 0.9, 1.1, 1.4):
                res = L - np.log(amb + np.maximum(0, Nn @ s))
                off, cnt = np.zeros(B.max() + 1), np.zeros(B.max() + 1)
                np.add.at(off, B, res)
                np.add.at(cnt, B, 1)
                e = res - (off / np.maximum(cnt, 1))[B]
                cost = float(np.mean(np.minimum(e ** 2, 0.25)))
                if best is None or cost < best[0]:
                    best = (cost, az, el, amb)
    _, az, el, amb = best
    s = np.array([math.sin(math.radians(az)) * math.cos(math.radians(el)), math.cos(math.radians(az)) * math.cos(math.radians(el)), math.sin(math.radians(el))])
    return {"azimuth": az, "elevation": el, "ambient": amb, "faces": len(rows), "cost": round(best[0], 4)}, s


# The orthophoto is a summer midday under a high sun, the island a dawn: its roofs are read as their colour
# relative to one another, then scaled to the stack photograph's roofs as lakefront-houses.ts reads them
# (SCALE_TO_STACK: the median ratio of luminance over the seven hand-read roofs that are plain roofs in the
# orthophoto: 0.31; the veranda's and the pale house's are left out, the orthophoto shows awnings and a terrace there).
STACK_ROOFS = {166566054: "#66767e", 329761896: "#3c4449", 329761910: "#353d44", 329761893: "#3d454a", 329761909: "#3f4a50"}


def covering(srgb, tex, pitch):
    """What a roof face is covered with, from its colour and its fine texture in the orthophoto: red or orange
    and saturated, clay tile; smooth, sheet metal in standing seams (`tin`); brown-grey and rough, wood shingles;
    otherwise slate or fibre-cement slates in diamonds (`slate`). Flat: `flat` (sheet or felt)."""
    h, s, v = _hsv(srgb)
    h *= 360
    if pitch < 6:
        return "flat"
    if (h < 32 or h > 340) and s > 0.28 and v > 0.3:
        return "tile"
    if 18 <= h <= 60 and 0.08 <= s <= 0.32 and tex >= 0.05:
        return "shingle"
    # weathered larch shingles go silver: pale, near grey and rough from above (the Marktplatz's roofs in the
    # openly licensed photographs); fibre-cement and slate read darker and bluer
    if v > 0.56 and s < 0.12 and tex >= 0.05:
        return "shingle"
    if tex < 0.036:
        return "tin"
    return "slate"


def bake(log=print):
    M = mosaic()
    G = _gradient(M)
    doc, P, N, UV, PT, I = load_town()
    survey = Survey()
    lakefront = _lakefront_ids()
    recs = []
    for b in doc["buildings"]:
        if not in_cut(b):
            continue
        faces = faces_of(b, P, N, PT, I)
        if not faces:
            continue
        reg = register(b, faces, G, None)
        fr = read_faces(faces, reg, M) if reg else [dict(zip(("area", "pitch", "falls"), face_geometry(f))) for f in faces]
        chim, dorm, noise = knots(b, faces, survey)
        recs.append({"b": b, "faces": fr, "reg": reg, "chim": chim, "dorm": dorm, "noise": noise})
    sun, s = fit_sun(recs)
    up = sun["ambient"] + s[2]
    # each building's roof colour as a flat roof under that sun, then the scale to the stack photograph
    for r in recs:
        acc, wts = [], []
        for f in r["faces"]:
            if "rgb" not in f or f["pixels"] < 30:
                continue
            k = up / (sun["ambient"] + max(0.0, float(np.dot(f["normal"], s))))
            f["flat"] = to_lin(f["rgb"]) * k
            acc.append(f["flat"])
            wts.append(f["area"])
        if acc:
            acc, wts = np.array(acc), np.array(wts)
            o = np.argsort(acc[:, 1])
            cw = np.cumsum(wts[o])
            r["flat"] = acc[o][min(len(o) - 1, int(np.searchsorted(cw, cw[-1] / 2)))]
    lum = np.array([0.2126, 0.7152, 0.0722])
    ratios = []
    for r in recs:
        hx = STACK_ROOFS.get(r["b"]["osm"])
        if hx and "flat" in r:
            t = to_lin([int(hx[1:3], 16), int(hx[3:5], 16), int(hx[5:7], 16)])
            ratios.append(float(t @ lum / (r["flat"] @ lum)))
    scale = float(np.median(ratios)) if ratios else 0.31
    out = []
    counts = {"photographed": 0, "referenced": 0, "rule": 0}
    for r in recs:
        b = r["b"]
        walls = walls_of(b, P, N, PT, I)
        dist = district(b)
        faces_out = []
        for f in r["faces"]:
            fo = {k: f[k] for k in ("area", "pitch", "falls") if k in f}
            if "flat" in f:
                srgb = to_srgb(f["flat"])
                fo["ortho"] = hexs(f["flat"])
                fo["colour"] = hexs(f["flat"] * scale)
                fo["covering"] = covering(srgb, f.get("texture", 0.05), f["pitch"])
                fo["texture"] = f.get("texture")
                # roof windows: dark, compact, 0.3 to 2.2 m2, clear of the survey's knots
                knotted = [k["at"] for k in r["chim"] + r["dorm"]]
                sky = [sp for sp in f.get("spots", []) if sp["dark"] and 0.3 <= sp["size"][0] * sp["size"][1] <= 2.2
                       and f["pitch"] >= 15 and all(math.hypot(sp["at"][0] - q[0], sp["at"][1] - q[1]) > 1.4 for q in knotted)]
                if sky:
                    fo["skylights"] = [{"at": sp["at"], "size": sp["size"]} for sp in sky[:4]]
            faces_out.append(fo)
        main = max((f for f in faces_out if "covering" in f), key=lambda f: f["area"], default=None)
        storeys = max(1, round((b["eave"] - b["ground"] - 0.35) / STOREY))
        wr = wall_record(b, walls, dist)
        counts[wr["source"]] += 1
        rec = {
            "osm": b["osm"], "i": b["i"], "name": b.get("name"), "centroid": b["centroid"], "district": dist,
            "modelled_row": b["osm"] in lakefront,
            "ground": b["ground"], "eave": b["eave"], "ridge": b["ridge"], "storeys": storeys,
            "walls": walls, "wall": wr,
            "roof": {
                "kind": b["roof"], "covering": _seen_covering(b["osm"]) or (main["covering"] if main else None),
                "covering_from": "photograph" if _seen_covering(b["osm"]) else "orthophoto", "colour": main["colour"] if main else None,
                "ortho": hexs(r["flat"]) if "flat" in r else None,
                "registered": None if not r["reg"] else {"shift": [round(v, 2) for v in r["reg"]["shift"]], "score": round(r["reg"]["score"], 3)},
                "faces": faces_out,
                "chimneys": r["chim"], "dormers": r["dorm"],
                "survey_noise": None if r["noise"] is None else round(r["noise"], 2),
            },
        }
        out.append(rec)
    doc_out = {
        "$comment": "Written by pipeline/island_high_places_houses.py; do not edit by hand.",
        "says": "one style record per building of the village cut (the old town), for the house kit",
        "frame": "the island's map: metres east and north of 47.5622 N 13.6493 E, heights over the lake (507.86 m)",
        "fields": {
            "storeys": "the fitted eave over the lowest ground, 2.85 m a storey",
            "walls": "each wall plane of the fitted mesh: the bearing it faces, its length, its top",
            "wall": "finish (plaster | timber-upper | timber), plaster and timber colours (sRGB as photographed in daylight), "
                    "shutters (colour or null), frames, surround (a pale band round the windows), gallery (the wall it runs on), "
                    "source: photographed (his frames; the style itself is lakefront-houses.ts's), referenced (openly licensed "
                    "photographs, named), rule (the district's rule, seeded by the building)",
            "roof.faces": "each fitted roof face: its area, pitch, the bearing it falls toward; `ortho` its colour in the orthophoto "
                          "as a flat roof under the photograph's sun, `colour` that scaled to the stack photograph's roofs, "
                          "`covering` (tin | slate | shingle | tile | flat), `skylights` (map metres, size)",
            "roof.chimneys, roof.dormers": "knots in the 1 m surface model over the fitted roof (map metres; `over` metres above the roof)",
            "roof.registered": "the slide (east, north metres) that laid the fitted roof's edges on the orthophoto's, and the correlation",
        },
        "orthophoto": {"source": "basemap.at Orthofoto, zoom 19 (about 0.2 m), CC BY 4.0", "credit": "Datenquelle: basemap.at",
                       "sun": sun, "scale_to_stack": round(scale, 4), "stack_roofs": STACK_ROOFS},
        "districts": DISTRICTS, "commons": COMMONS,
        "counts": {**counts, "buildings": len(out), "chimneys": sum(len(r["roof"]["chimneys"]) for r in out),
                   "dormers": sum(len(r["roof"]["dormers"]) for r in out),
                   "skylights": sum(len(f.get("skylights", [])) for r in out for f in r["roof"]["faces"]),
                   "coverings": {k: sum(1 for r in out if r["roof"]["covering"] == k) for k in ("tin", "slate", "shingle", "tile", "flat")},
                   "districts": {k: sum(1 for r in out if r["district"] == k) for k in DISTRICTS}},
        "buildings": out,
    }
    (PUBLIC / "houses.json").write_text(json.dumps(doc_out, ensure_ascii=False, separators=(",", ":")) + "\n")
    log(f"houses: {len(out)} records; walls {counts}; sun {sun}; scale to the stack {scale:.3f}")
    log(f"  {doc_out['counts']}")
    return doc_out


def _lakefront_ids():
    """The 36 houses lakefront.ts models (MODELLED in lakefront-houses.ts), read from the source."""
    import re
    src = (paths.REPO_ROOT / "site" / "src" / "islands" / "high-places" / "lakefront-houses.ts").read_text()
    m = re.search(r"MODELLED = new Set<number>\(\[(.*?)\]\)", src, re.S)
    return {int(v) for v in re.findall(r"\d+", m.group(1))} if m else set()


def sheet(out=None):
    """The records drawn over the orthophoto: each roof filled with its colour, chimneys, dormers, skylights."""
    from PIL import Image, ImageDraw
    M = mosaic()
    doc = json.loads((PUBLIC / "houses.json").read_text())
    town, P, N, UV, PT, I = load_town()
    by = {b["osm"]: b for b in town["buildings"]}
    img = Image.fromarray(M).convert("RGB")
    fill = Image.new("RGB", img.size)
    d, df = ImageDraw.Draw(img), ImageDraw.Draw(fill)
    to = lambda x, y: ((x - CUT[0]) / PX, (CUT[3] - y) / PX)  # noqa: E731
    for r in doc["buildings"]:
        faces = faces_of(by[r["osm"]], P, N, PT, I)
        for f, fo in zip(faces, r["roof"]["faces"]):
            c = fo.get("ortho", "#ff00ff")
            for p in f["tris"]:
                df.polygon([to(x, y) for x, y, _ in p], fill=c)
        for c in r["roof"]["chimneys"]:
            X, Y = to(*c["at"])
            d.ellipse((X - 5, Y - 5, X + 5, Y + 5), outline=(255, 230, 0), width=2)
        for c in r["roof"]["dormers"]:
            X, Y = to(*c["at"])
            d.rectangle((X - 8, Y - 8, X + 8, Y + 8), outline=(0, 200, 255), width=2)
    both = Image.new("RGB", (img.width * 2, img.height))
    both.paste(img, (0, 0))
    both.paste(fill, (img.width, 0))
    both.save(out or (ORTHO / "houses-sheet.jpg"), quality=85)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m pipeline.island_high_places_houses")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("fetch")
    sub.add_parser("bake")
    sp = sub.add_parser("sheet")
    sp.add_argument("--out", default=None)
    a = ap.parse_args(argv)
    if a.cmd == "fetch":
        fetch()
    elif a.cmd == "bake":
        bake()
    elif a.cmd == "sheet":
        sheet(a.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())

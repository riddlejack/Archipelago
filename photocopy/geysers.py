"""Geysers and hot springs: where the ground boils, the pale crust that hot water lays round it, and what grows in the water as it cools.

Hot water brings silica up and leaves it as sinter, on which nothing takes root. In the pool itself the water is as clear as water gets, so its depth
makes it blue. Past about 73 degrees nothing that lives on light can stand it; below that come mats of bacteria, yellow first, then orange, then brown,
so a big pool, which cools towards its edge, wears them as rings, and a small hot one only where its water runs off."""

from __future__ import annotations

import math
import re

import cv2
import numpy as np
import shapely
from . import nd as ndimage

from . import geo, surface
from .raster import Grid

FEET = .3048
# what the map leaves unsaid of the few that people travel to: metres at a usual eruption, seconds between two, seconds it lasts
KNOWN = {"old faithful": (43, 5500, 200), "strokkur": (20, 480, 6), "pohutu": (20, 3000, 300), "beehive geyser": (50, 60000, 300), "castle geyser": (24, 50000, 1200),
         "riverside geyser": (23, 22000, 1200), "daisy geyser": (23, 10000, 210), "grand geyser": (50, 25000, 600), "lady knox": (12, 86400, 1200), "el jefe": (6, 130, 60)}
HOT = re.compile(r"\b(hot (spring|pool)|boiling (spring|pool|lake)|prismatic|geyser|geysir|hver)\b", re.I)
SINTER = np.array([.62, .585, .52])  # dry, and grey where it is old
WHITE = np.array([.62, .60, .52])  # under water that is too hot for anything to live in
YELLOW, ORANGE, BROWN = np.array([.60, .42, .07]), np.array([.46, .185, .040]), np.array([.17, .085, .040])
BACK, TAKES = [.013, .105, .205], [.36, .062, .026]  # clean water, and the finest silica in it, which scatters blue
SOFT = (surface.SOIL, surface.GRASS, surface.SCRUB, surface.FIELD, surface.ROCK, surface.SAND, surface.GRAVEL, surface.FOREST)
LAID = surface.SAND  # what sinter is on the ground's map: of the kinds there are, the one that nothing grows on and that no river rolled round (floor.py lays it with plates and chips)


def tags(f) -> dict:
    return dict(f.props.get("source_tags") or [])


def hot(f) -> bool:
    """Whether the map says that this water comes out of the ground hot."""
    t = tags(f)
    return f.props.get("class") in ("hot_spring", "geyser") or t.get("natural") == "hot_spring" or t.get("spring:type") in ("hot", "geyser") or bool(HOT.search(f.name or "")) and f.props.get("subtype") in ("spring", "water", None)


def _figure(text: str) -> float | None:
    """The middle of a figure or of a range of them: '106 - 184 feet', '15-40 m', 'boil - 10 ft', '4-8 min'."""
    n = [float(v) for v in re.findall(r"\d+(?:\.\d+)?", text or "")]
    if not n or len(n) > 2:
        return None
    return sum(n) / len(n) if len(n) == 2 else n[0] * (.5 if re.match(r"\s*boil", text, re.I) else 1)


def height(text: str) -> float | None:
    v = _figure(text)
    return None if v is None else min(v * (FEET if re.search(r"feet|foot|ft|'", text, re.I) else 1), 120)


def every(text: str) -> float | None:
    """Seconds from one eruption to the next, or None where nobody can say."""
    v = _figure(text)
    if v is None:
        return None
    unit = re.search(r"(sec|min|hour|hr|h\b|day|week|month|year|s\b|m\b|d\b)", text, re.I)
    return v * {"s": 1, "m": 60, "h": 3600, "d": 86400, "w": 604800, "y": 3e7}[(unit.group(1)[0].lower() if unit and not unit.group(1).lower().startswith("month") else "y" if unit else "m")]


def find(w) -> None:
    """The vents and the hot pools the map knows, before any water is put in: `springs` in the world's data."""
    vents, pools, seen = [], [], set()
    for scope in ("near", "mid"):
        for f in w.data[scope].get("water", []):
            if f.props["id"] in seen or f.geom.is_empty or not hot(f):
                continue
            seen.add(f.props["id"])
            t, name = tags(f), f.name
            if f.geom.geom_type in ("Polygon", "MultiPolygon"):
                pools += [dict(poly=p, name=name, id=f.props["id"]) for p in getattr(f.geom, "geoms", [f.geom]) if p.area > .5]
            elif f.geom.geom_type == "Point":
                known = next((v for k, v in KNOWN.items() if k in (name or "").lower()), None)
                high, wait = height(t.get("geyser:height") or t.get("height") or ""), every(t.get("geyser:interval") or t.get("interval") or "")
                geyser = f.props.get("class") == "geyser" or t.get("natural") == "geyser" or "geyser" in (name or "").lower() and "group" not in name.lower()
                if known:
                    high, wait = known[0], known[1]
                vents.append(dict(x=f.geom.x, z=f.geom.y, name=name, geyser=geyser, high=high if high is not None else 1.2 if geyser and name else .5 if geyser else 0., wait=wait,
                                  lasts=known[2] if known else None, sure=high is not None))
    # one mapped twice is one
    vents.sort(key=lambda v: (-v["high"], v["name"] is None))
    kept: list[dict] = []
    for v in vents:
        if not any(math.hypot(v["x"] - o["x"], v["z"] - o["z"]) < 2.5 for o in kept):
            kept.append(v)
    if not kept and not pools:
        return
    for v in kept:
        at = shapely.Point(v["x"], v["z"])
        v["pool"] = next((q for q in pools if q["poly"].distance(at) < 1), None)
        if v["pool"] is None and v["high"] >= 8 and (v["wait"] or 1e9) < 1500:  # what goes up every few minutes in a single shot does it out of a basin full of water
            v["pool"] = dict(poly=at.buffer(1.5 + .05 * v["high"]), name=v["name"], id=f"made/{v['x']:.1f}/{v['z']:.1f}", made=True)
            pools.append(v["pool"])
            w.note("the basin of " + (v["name"] or "a geyser"), "invented", "", "the map marks only where it is; how wide its basin is goes by how high it throws")
        v["wide"] = float(np.clip(.25 + .022 * v["high"], .25, 1.6)) if v["geyser"] else .3
        if v["pool"] is not None and v["high"] > 4:
            v["wide"] = max(v["wide"], min(.45 * math.sqrt(v["pool"]["poly"].area / math.pi), .07 * v["high"]))
    w.data["springs"] = dict(vents=kept, pools=pools)
    big = [v for v in kept if v["high"] >= 4]
    w.note("geysers and hot springs", "mapped", "Overture Maps", f"{len(kept)} vents and {len(pools)} hot pools" + (f"; how high they go is as mapped for {sum(v['sure'] for v in kept)}" if any(v["sure"] for v in kept) else ""))
    if big:
        w.note("when geysers go up", "invented", "", "one goes up as the world opens and again every few minutes; the real ones keep people waiting for longer, from minutes to months")


def reach(high: float, area: float) -> float:
    """How far from a vent or a pool its water has killed the grass and laid its crust."""
    return min(4 + 1.6 * math.sqrt(area) + .75 * high, 75)


def _crust(w, r: int, n: int) -> np.ndarray | None:
    """How much of each cell is sinter, 0 to 1, by the nearest spring; its edge goes in and out as the water has run."""
    s, g = w.data.get("springs"), w.grids[r]
    if not s:
        return None
    key = (g.half, g.cx, g.cz, n)
    if key in s.setdefault("crust", {}):
        return s["crust"][key]
    c = 2 * g.half / n
    x, z = (np.arange(n) + .5) * c + g.cx - g.half, (np.arange(n) + .5) * c + g.cz - g.half
    out, rng = np.zeros((n, n), np.float32), np.random.default_rng(11)
    rough = _rough(n, c, rng)
    jobs = [(q["poly"], reach(0, q["poly"].area)) for q in s["pools"]] + [(shapely.Point(v["x"], v["z"]), reach(v["high"], 0) * (1 if v["geyser"] else .7)) for v in s["vents"]]
    for p, far in jobs:
        x0, z0, x1, z1 = p.buffer(far * 1.6).bounds
        i, j = np.flatnonzero((z > z0) & (z < z1)), np.flatnonzero((x > x0) & (x < x1))
        if not len(i) or not len(j):
            continue
        sl = slice(i[0], i[-1] + 1), slice(j[0], j[-1] + 1)
        X, Z = np.meshgrid(x[sl[1]], z[sl[0]])
        shapely.prepare(p)
        d = shapely.distance(p, shapely.points(X, Z)) if p.geom_type == "Point" or len(p.exterior.coords) < 80 else shapely.distance(p.simplify(c / 2), shapely.points(X, Z))
        out[sl] = np.maximum(out[sl], np.clip(1.25 - d / far + .55 * rough[sl], 0, 1))
    sat = (w.data.get("sats") or [None] * 2)[r]
    if sat is not None:  # from above the crust is as pale as sand, and it lies where it lies: all of a pale patch that a spring stands in, and none of a meadow's green
        sat = sat if sat.shape[0] == n else cv2.resize(sat.astype(np.float32), (n, n), interpolation=cv2.INTER_LINEAR)
        seen = sat @ np.array([.3, .6, .1], np.float32) / surface.FULL  # (as a share of the brightest the pictures can tell)
        green = surface.greenness(sat, c) if r else np.repeat(np.repeat(surface.greenness(sat[::2, ::2], 2 * c), 2, 0), 2, 1)
        pale = np.clip((seen - .56) / .28, 0, 1) * (1 - .8 * green)
        patch, many = ndimage.label(pale > .4)
        if many:
            of = np.unique(patch[(out > .5) & (patch > 0)])
            near = np.zeros(many + 1, bool)
            near[of] = True
            out = np.where(near[patch] & (patch > 0) & _within(n, c, g, jobs, 400), np.maximum(out, .55 + .45 * pale), out)
        out = np.where((seen < .365) | (green > .8), np.minimum(out, np.clip(out * 1.6 - .9, 0, 1)), out).astype(np.float32)
    s["crust"][key] = out
    return out


def bare(w, n: int) -> np.ndarray | None:
    """Where the nearest ground, n cells a side, is crust with nothing on it."""
    c = _crust(w, 0, n) if w.data.get("springs") else None
    return None if c is None or not (c > .6).any() else c > .6


def steamed(w, g: Grid) -> np.ndarray:
    """The crust round hot pools and vents, and their very edges. Steam drifts there, and a laser takes that for bushes."""
    s, out = w.data["springs"], np.zeros((g.n, g.n), bool)
    crust = bare(w, g.n)
    x, z = g.cx - g.half + (np.arange(g.n) + .5) * g.cell, g.cz - g.half + (np.arange(g.n) + .5) * g.cell
    round_ = [(q["poly"], .6 * reach(0, q["poly"].area), 3 + .2 * math.sqrt(q["poly"].area / math.pi)) for q in s["pools"]] + [(shapely.Point(v["x"], v["z"]), .9 * reach(v["high"], 0), .8 + v["wide"]) for v in s["vents"]]
    for p, far, edge in round_:
        x0, z0, x1, z1 = p.bounds
        j, i = (slice(*np.searchsorted(v, (a - far, b + far))) for v, a, b in ((x, x0, x1), (z, z0, z1)))
        if i.stop > i.start and j.stop > j.start:
            d = shapely.distance(p.simplify(.5), shapely.points(*np.meshgrid(x[j], z[i])))
            out[i, j] |= (d < edge) | ((d < far) & crust[i, j] if crust is not None else False)
    return out


def _within(n: int, cell: float, g: Grid, jobs: list, far: float) -> np.ndarray:
    """The cells no farther than `far` from any spring."""
    k = max(1, int(8 / cell))  # (coarsely: it only ends what goes on for ever, such as a beach)
    m = -(-n // k)
    x, z = (np.arange(m) + .5) * k * cell + g.cx - g.half, (np.arange(m) + .5) * k * cell + g.cz - g.half
    P = np.array([[p.centroid.x, p.centroid.y] for p, _ in jobs])
    from scipy.spatial import cKDTree
    d, _ = cKDTree(P).query(np.stack(np.meshgrid(x, z), -1))
    return (d < far).repeat(k, 0).repeat(k, 1)[:n, :n]


def _rough(n: int, cell: float, rng) -> np.ndarray:
    """Unevenness from 30 metres down to one, about -1 to 1."""
    a = np.zeros((n, n), np.float32)
    for size, share in ((30, .5), (11, .3), (4, .2), (1.6, .12)):
        k = size / cell / 2.5
        if k > .3:
            m = max(4, int(n / max(k, 1)) + 3)
            a += share * cv2.resize(rng.standard_normal((m, m)).astype(np.float32), (n, n), interpolation=cv2.INTER_CUBIC)
    return np.clip(a, -1.6, 1.6)


def _green(w, r: int, n: int) -> np.ndarray | None:
    """Where the picture from the air shows green, which no crust is."""
    a = w.data.get("aerial")
    if a is None or r:
        return None
    a = a if a.shape[0] == n else ndimage.zoom(a, (n / a.shape[0], n / a.shape[1], 1), order=1, grid_mode=True, mode="nearest")
    a = np.stack([ndimage.gaussian_filter(a[..., b], 2) for b in range(3)], -1)
    return a[..., 1] > 1.04 * a[..., 0]


def crusted(w, r: int, k: np.ndarray) -> np.ndarray:
    """The ground's kinds, with sinter round every spring where grass or wood was guessed."""
    if not w.data.get("springs") or r > 1:
        return k
    c = _crust(w, r, k.shape[0])
    if c is None or not (c > .5).any():
        return k
    m = (c > .5) & np.isin(k, SOFT)
    if (green := _green(w, r, k.shape[0])) is not None:
        m &= ~green | (c > .97)
    k = k.copy()
    k[m] = LAID
    for q in w.data["springs"]["pools"]:  # and its bed is the same crust, under the mats
        if r == 0 and q["poly"].area > 4:
            k[(surface.rasterize([(q["poly"].buffer(1.5), 1)], Grid(w.grids[0].half, k.shape[0], w.grids[0].cx, w.grids[0].cz)) > 0) & (k == surface.BED)] = LAID
    return k


def funnel(w, g: Grid, wet: np.ndarray, deep: np.ndarray) -> np.ndarray:
    """A hot pool is a shelf round a throat: ankle deep where its colours grow, then straight down."""
    s = w.data.get("springs")
    for q in s["pools"] if s else []:
        t, far = _inward(q, g, wet)
        if t is None:
            continue
        sl, t = t
        shelf, most = _shelf(q), float(np.clip(1.1 * far, .6, 16))
        u = np.clip((t - shelf) / (1 - shelf), 0, 1)
        d = .04 + .28 * np.clip(t / shelf, 0, 1) + most * (1 - (1 - u) ** 2.2)
        deep[sl] = np.where(t > 0, d, deep[sl])
    return deep


def level(w) -> None:
    """Each pool with the height its water came to stand at."""
    at = {q["id"]: q.get("level") for q in w.data.get("water") or []}
    for q in (w.data.get("springs") or {}).get("pools", []):
        q["level"] = at.get(q["id"])


def _shelf(q) -> float:
    """What share of the way in is shallow enough for mats: little in a great pool that wells up hot, up to half in a small quiet one."""
    r = math.sqrt(q["poly"].area / math.pi)
    luck = np.random.default_rng(int(abs(q["poly"].centroid.x * 13 + q["poly"].centroid.y * 7) * 10)).random()
    return float(np.interp(r, [1, 6, 25, 60], [.25 + .2 * luck, .2 + .25 * luck, .16 + .06 * luck, .14]))


def _inward(q, g: Grid, wet: np.ndarray):
    """The part of the grid a pool lies in with the way in from its edge there, nought outside and 1 at its midst, and metres to that midst."""
    n = wet.shape[0]
    c = 2 * g.half / n
    x0, z0, x1, z1 = q["poly"].bounds
    i = slice(max(int((z0 - g.cz + g.half) / c) - 3, 0), min(int((z1 - g.cz + g.half) / c) + 4, n))
    j = slice(max(int((x0 - g.cx + g.half) / c) - 3, 0), min(int((x1 - g.cx + g.half) / c) + 4, n))
    if i.stop - i.start < 6 or j.stop - j.start < 6:
        return None, 0.
    X, Z = np.meshgrid((np.arange(j.start, j.stop) + .5) * c + g.cx - g.half, (np.arange(i.start, i.stop) + .5) * c + g.cz - g.half)
    p = q["poly"].buffer(1.5)
    shapely.prepare(p)
    m = shapely.contains_xy(p, X, Z) & wet[i, j]
    if m.sum() < 9:
        return None, 0.
    d = ndimage.distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1] * c - .4 * c * m
    far = float(d.max())
    if far < 2 * c:
        return None, 0.
    d = np.where(m, np.maximum(ndimage.gaussian_filter(d, max(.05 * far / c, .5)), .02), 0)
    return ((i, j), np.clip(d / float(d.max()), 0, 1)), far


def paint(w, r: int, k: np.ndarray, c: np.ndarray) -> np.ndarray:
    """The crust's own colour, the mats where the water runs over it and cools, and the pool's bed under its rings."""
    s = w.data.get("springs")
    if not s or r > 1:
        return c
    g, n = w.grids[r], k.shape[0]
    crust = _crust(w, r, n)
    if crust is None or not crust.any():
        return c
    c, cell, rng = c.copy(), 2 * g.half / n, np.random.default_rng(5 + r)
    rough = _rough(n, cell, rng)
    pictured = r == 0 and w.data.get("aerial") is not None
    lum = np.array([.3, .6, .1], np.float32)
    m = (crust > .5) & (k == LAID)
    if m.any():
        # by satellite the crust is mixed with the grass beside it; near a spring it is the paler the nearer
        own = SINTER * (1 + .16 * rough[m] - .10 * np.clip(rough[m] * 3, 0, 1))[:, None]
        t = np.clip((crust[m] - .5) * 2, 0, 1)[:, None] * (.3 if pictured else .45) + (0 if pictured else .15)
        light = np.clip((c[m] @ lum) / surface.FULL, .6, 1.2)[:, None]
        plain = (c[m] @ lum)[:, None] * np.array([1.03, 1, .93], np.float32)  # (silica is grey; what the picture gives it beyond a little is what grows on it, and that gets its own colour below)
        warm = np.clip((c[m][:, :1] - 1.22 * c[m][:, 2:]) / np.maximum(c[m][:, :1], .02) / .12, 0, 1)
        c[m] = c[m] * (1 - t) + own * light ** .7 * t
        c[m] += (plain - c[m]) * .6 * (1 - warm)
    c = _dyed(s, g, k, c, cell, rough) if pictured else _runoff(w, g, k, c, cell, rough)
    for v in s["vents"] if r == 0 else []:  # a hole in the crust, wet round about
        if v["pool"] is None and g.contains(v["x"], v["z"], 4):
            i, j, far = int((v["z"] - g.cz + g.half) / cell), int((v["x"] - g.cx + g.half) / cell), v["wide"] * 3 + .8
            m = int(far / cell) + 2
            sl = slice(i - m, i + m + 1), slice(j - m, j + m + 1)
            Y, X = np.ogrid[-m:m + 1, -m:m + 1]
            d = (np.hypot(Y, X) * cell * (1 + .3 * rough[sl]))[..., None]
            c[sl] = c[sl] * (.12 + .88 * np.clip((d - .7 * v["wide"]) / (.5 * v["wide"] + cell), 0, 1)) * (.62 + .38 * np.clip(d / far, 0, 1))
    wet = w.data["wet"].get(r)
    if wet is not None:
        both = wet if wet.shape[0] == n else wet.repeat(n // wet.shape[0], 0).repeat(n // wet.shape[0], 1)
        for q in s["pools"]:
            t, far = _inward(q, g, both)
            if t is None:
                continue
            sl, t = t
            e = _shelf(q)
            u = np.clip(t / e + .16 * rough[sl] * (t > 0), 0, 9)[..., None]
            ring = lambda a, b: np.clip((u - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((u - a) / (b - a), 0, 1))
            bed = ORANGE + (YELLOW - ORANGE) * ring(.10, .55)
            bed = bed + (WHITE - bed) * ring(.6, 1.35)
            bed = bed * (1 + .22 * rough[sl])[..., None]
            c[sl] = np.where((t > 0)[..., None], bed, c[sl])
    return c.astype(np.float32)


def _mat(t: np.ndarray) -> np.ndarray:
    """What lives in water that has cooled by so much on its way, 0 to 1: nothing where it scalds, then yellow, orange and at last brown."""
    m = WHITE * .75 + (YELLOW * .85 - WHITE * .75) * np.clip(t / .12, 0, 1)
    m = m + (ORANGE - m) * np.clip((t - .1) / .3, 0, 1)
    return m + (BROWN * 1.3 - m) * np.clip((t - .45) / .45, 0, 1)


def _dyed(s: dict, g: Grid, k, c, cell: float, rough) -> np.ndarray:
    """The picture from the air shows where the mats lie, but its ten-metre colours are half the crust's beside them: a star of orange comes out olive.
    They keep its light and dark and get the colour of what lives there, by how far the water has come."""
    lum, c = np.array([.3, .6, .1], np.float32), c.copy()
    for q in s["pools"]:
        r = math.sqrt(q["poly"].area / math.pi)
        far = 6 + 1.9 * r
        x0, z0, x1, z1 = q["poly"].buffer(far).bounds
        n = k.shape[0]
        i = slice(max(int((z0 - g.cz + g.half) / cell), 0), min(int((z1 - g.cz + g.half) / cell) + 1, n))
        j = slice(max(int((x0 - g.cx + g.half) / cell), 0), min(int((x1 - g.cx + g.half) / cell) + 1, n))
        if r < 2 or i.stop - i.start < 4 or j.stop - j.start < 4:
            continue
        X, Z = np.meshgrid((np.arange(j.start, j.stop) + .5) * cell + g.cx - g.half, (np.arange(i.start, i.stop) + .5) * cell + g.cz - g.half)
        shapely.prepare(q["poly"])
        d = shapely.distance(q["poly"].simplify(cell / 2), shapely.points(X, Z))
        v = c[i, j]
        light = (v @ lum)[..., None]
        dye = np.clip((v[..., 0] - 1.15 * v[..., 2]) / np.maximum(v[..., 0], .02) / .22, 0, 1) * np.clip((far - d) / (.4 * far), 0, 1) * (d > 0) * np.isin(k[i, j], (LAID, surface.GRAVEL, surface.BED))
        if not (dye > .05).any():
            continue
        mat = _mat((np.clip(d / (.9 * r + 5), 0, 1) + .12 * rough[i, j])[..., None])
        usual = float(np.median(light[dye > .3])) if (dye > .3).any() else .3
        a = (dye ** .8 * .82)[..., None]
        c[i, j] = v * (1 - a) + mat * np.clip(light / usual, .35, 1.5) * a
        if r > 6:  # all round a great pool the ledge it stands on is ringed: yellow in the shallows, so that the water over it is green, then orange
            deep = shapely.distance(q["poly"].exterior, shapely.points(X, Z)) * np.where(d > 0, -1, 1) / (.17 * r)
            ring = np.clip((1 - deep) / .5, 0, 1) * np.clip(1 + deep * 2.2 + .5 * rough[i, j], 0, 1) * np.isin(k[i, j], (LAID, surface.GRAVEL, surface.BED))
            a = (ring * .85)[..., None]
            c[i, j] = c[i, j] * (1 - a) + _mat((.3 - .22 * np.clip(deep, -.5, 1) + .1 * rough[i, j])[..., None]) * np.clip(light / max(float(np.median(light[ring > .3])) if (ring > .3).any() else .3, .02), .6, 1.3) * a
    return c


def _runoff(w, g: Grid, k, c, cell: float, rough) -> np.ndarray:
    """Where no picture from the air shows them: the ways the water takes from each spring, down the slope, yellow then orange then brown as it cools."""
    s = w.data["springs"]
    heat = np.zeros(k.shape, np.float32)  # what colour the ground wears, and how strongly
    much = np.zeros(k.shape, np.float32)
    G = ndimage.gaussian_filter(w.ground[0 if g is w.grids[0] else 1], 1.2 / g.cell)
    gz, gx = np.gradient(G, g.cell)
    rng = np.random.default_rng(23)
    for q in [*s["pools"], *(v for v in s["vents"] if v["geyser"] and v["pool"] is None)]:
        p = q.get("poly") or shapely.Point(q["x"], q["z"])
        size = math.sqrt(p.area / math.pi) if q.get("poly") else .3 * math.sqrt(q["high"])
        if size < .4 or not g.contains(p.centroid.x, p.centroid.y, 4):
            continue
        ways, long = int(np.clip(3 + 1.6 * size, 3, 90)), float(np.clip(8 + 1.7 * size, 8, 80))
        for a in rng.uniform(0, 2 * math.pi, ways):
            r0 = p.exterior.interpolate(rng.random(), normalized=True) if q.get("poly") else p
            x, z, dx, dz = r0.x, r0.y, *( (r0.x - p.centroid.x, r0.y - p.centroid.y) if q.get("poly") else (math.cos(a), math.sin(a)))
            h = math.hypot(dx, dz) or 1
            dx, dz, gone, wide = dx / h, dz / h, 0., (.14 + .022 * size) * float(np.exp(rng.normal(0, .6)))
            far = long * rng.uniform(.35, 1)
            while gone < far:
                if not g.contains(x, z, 2):
                    break
                sx, sz = -float(g.sample(gx, np.array([x]), np.array([z]))[0]), -float(g.sample(gz, np.array([x]), np.array([z]))[0])
                turn = rng.normal(0, .13)
                dx, dz = dx + 7 * sx * .3 - dz * turn, dz + 7 * sz * .3 + dx * turn
                h = math.hypot(dx, dz) or 1
                dx, dz = dx / h, dz / h
                x, z, gone = x + dx * cell * 1.2, z + dz * cell * 1.2, gone + cell * 1.2
                b = wide * (1 + 1.6 * gone / long)
                i, j, m = int((z - g.cz + g.half) / cell), int((x - g.cx + g.half) / cell), int(b * 1.6 / cell) + 1
                i0, j0 = max(i - m, 0), max(j - m, 0)
                if i0 >= i + m or j0 >= j + m:
                    continue
                Y, X = np.ogrid[i0:min(i + m + 1, k.shape[0]), j0:min(j + m + 1, k.shape[1])]
                e = np.clip(1.5 - np.hypot(Y - i, X - j) * cell / b, 0, 1) * max(1 - gone / far, 0) ** .5
                part = much[i0:i + m + 1, j0:j + m + 1]
                t = heat[i0:i + m + 1, j0:j + m + 1]
                t[e > part] = min(gone / long, 1)
                np.maximum(part, e, out=part)
    # and where the satellite saw it yellow the mats lie broad, in films a hand deep
    lay = k == LAID
    dye = np.clip((c[..., 0] - 1.42 * c[..., 2]) / np.maximum(c[..., 0], .02) / .22, 0, 1) * lay
    film = np.clip(dye * 1.1 + .55 * rough - .25, 0, 1) * .75 * (dye > .05)
    film = film * np.clip(1.6 - 10 * cv2.resize(np.hypot(gx, gz).astype(np.float32), (k.shape[1], k.shape[0]), interpolation=cv2.INTER_LINEAR), 0, 1)  # (what is orange on a hillside is clay, and no water stands there)
    heat = np.where(film > much, .30 + .25 * rough, heat)
    much = np.maximum(much, film)
    on = (much > 0) & lay
    if not on.any():
        return c
    heat = ndimage.gaussian_filter(heat, 1.2) + .16 * rough
    mat = _mat(heat[on][:, None])
    a = np.clip(ndimage.gaussian_filter(much, .8)[on] * 1.1 + .3 * rough[on], 0, .92)[:, None]
    c[on] = c[on] * (1 - a) + mat * a
    # water that runs a finger deep over the crust builds it up in low steps across the slope, each with a dark wet lip
    n = k.shape[0]
    high = cv2.resize(ndimage.gaussian_filter(w.ground[0 if g is w.grids[0] else 1], .8 / g.cell).astype(np.float32), (n, n), interpolation=cv2.INTER_LINEAR)
    lip = np.abs((high + .035 * rough) / .085 % 1 - .5) * 2
    wet = np.clip(ndimage.gaussian_filter(much, 6 / cell) * 3, 0, 1) * lay
    return c * (1 - .42 * wet * np.clip((.34 - lip) / .3, 0, 1))[..., None]


def struck(w, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    """What would stand in a spring or on its crust: no tree does."""
    hit = np.zeros(len(x), bool)
    s = w.data.get("springs")
    if s:
        at = shapely.points(x, z)
        for q in s["pools"]:
            hit |= shapely.distance(q["poly"], at) < .45 * reach(0, q["poly"].area)
        if s.get("crust"):  # (nor do pale crusts far from any vent, where the satellite sees them)
            g = w.grids[0]
            crust = _crust(w, 0, 2 * g.n)
            on = g.contains(x, z, 1)
            i, j = (((v - c + g.half) / g.half * g.n).astype(int).clip(0, 2 * g.n - 1) for v, c in ((z[on], g.cz), (x[on], g.cx)))
            hit[on] |= crust[i, j] > .85
        for v in s["vents"]:
            hit |= np.hypot(x - v["x"], z - v["z"]) < (.9 if v["high"] > 10 else .45) * reach(v["high"], 0)  # (the laser takes a cloud of steam for a tree)
    return hit


def scald(v: dict) -> float:
    """How far from a vent nobody stands: where its water comes down, and a little more."""
    return 3 + .33 * v["high"] if v["high"] >= 4 and v["geyser"] else .8 + v["wide"]


def scalding(w, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    """Where no one sets foot: on the spots a geyser rains on, and at the very edge of a hot pool."""
    hit, s = np.zeros(np.broadcast(x, z).shape, bool), w.data.get("springs")
    for v in s["vents"] if s else []:
        hit |= np.hypot(x - v["x"], z - v["z"]) < scald(v)
    if s and s["pools"]:
        x, z = np.broadcast_arrays(x, z)
        for q in s["pools"]:
            x0, z0, x1, z1 = q["poly"].bounds
            m = (x > x0 - 1) & (x < x1 + 1) & (z > z0 - 1) & (z < z1 + 1)
            if m.any():
                hit[m] |= shapely.dwithin(q["poly"], shapely.points(x[m], z[m]), 1)
    return hit


MOST = 160


def main(w) -> dict | None:
    """The one that goes up as the world opens: of those that go high and may be waited for, the nearest and the greatest."""
    s = w.data.get("springs")
    big = [v for v in (s or {}).get("vents", []) if v["geyser"] and v["high"] >= 4 and (v["wait"] or 0) < 1.5e5]
    return max(big, key=lambda v: (math.log(v["high"]) - math.hypot(v["x"], v["z"]) / 90 + (v["name"] is not None) + .8 * (v["wait"] is not None)), default=None)


def pack(w) -> dict | None:
    """For the page (viewer/src/springs.ts): each vent as x, y, z, metres high, metres wide, seconds from one eruption to the next, how long it lasts and
    when it starts; each pool as x, y, z, half its length, half its breadth, the way it lies."""
    s = w.data.get("springs")
    if not s:
        return None
    first, vents, pools = main(w), [], []
    order = sorted(s["vents"], key=lambda v: (v is not first, math.hypot(v["x"], v["z"]) / (2 + v["high"])))[:MOST]
    for i, v in enumerate(order):
        rng = np.random.default_rng(int(abs(v["x"] * 31 + v["z"] * 17) * 10))
        y = float(w.height(v["x"], v["z"])[0])
        if v["pool"] is not None and v["pool"].get("level") is not None:
            y = v["pool"]["level"] - geo.drop(v["x"] ** 2 + v["z"] ** 2)
        high, wait, lasts = v["high"], v["wait"], v["lasts"]
        if not v["geyser"]:
            high = 0
        if high >= 4:
            if v is not first and (wait is None or wait > 9e4):
                high = 0  # it hasn't gone up for weeks, and only steams
            lasts = min(lasts or (6 if (wait or 1e9) < 900 else 60 + 2.5 * high), 100)
            wait = float(np.clip((wait or 6000) / 12, 38 if lasts < 15 else 2.6 * lasts, 420))
        elif high:  # the small ones splash away most of the time
            lasts = float(rng.uniform(8, 40))
            wait = lasts * float(rng.uniform(1.3, 3))
        start = -.12 * lasts if v is first and lasts > 15 else -1.3 if v is first else float(rng.uniform(.25, .95) * (wait or 10))
        vents.append([round(float(q), 2) for q in (v["x"], y, v["z"], high, v["wide"], wait or 0, lasts or 0, start)])
    for q in sorted(s["pools"], key=lambda q: q["poly"].centroid.distance(shapely.Point(0, 0)) / (3 + math.sqrt(q["poly"].area)))[:MOST]:
        b = q["poly"].minimum_rotated_rectangle
        if b.geom_type != "Polygon":
            continue
        e = np.asarray(b.exterior.coords)
        u, v = e[1] - e[0], e[2] - e[1]
        if np.hypot(*u) < np.hypot(*v):
            u, v = v, u
        m = b.centroid
        y = q["level"] - geo.drop(m.x**2 + m.y**2) if q.get("level") is not None else float(w.height(m.x, m.y)[0])
        pools.append([round(float(t), 2) for t in (m.x, y, m.y, np.hypot(*u) / 2, np.hypot(*v) / 2, math.atan2(u[1], u[0]))])
    return dict(vents=vents, pools=pools)

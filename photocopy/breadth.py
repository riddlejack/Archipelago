"""How broad a street is, where somebody has seen it. A map gives most streets a line and no breadth, and they get what such a street usually has.

In many towns the map has the kerbs too, each traced from a picture: there the street lies between them, whatever its line says (`kerbed`).

And a map has a line for either way where a street is divided, or where somebody thought it so, and each gets the breadth such a road
usually has. Between them a strip was left over, which was laid with slabs: Chicago's Upper Wacker Drive had fifty feet of pavement down its middle. Where the picture
from the air shows the strip as bare as the road, and the map has nothing there, the halves are as broad as the street is."""
from __future__ import annotations

from dataclasses import replace

import numpy as np
import shapely
from . import nd as ndimage

from . import surface
from .raster import Grid

STEP = 3.0
APART = 40.0  # metres between the two lines, at the most
LEFT = 1.0  # what stays between them: a kerb of concrete, or two lines
LEAST = 2.5  # a strip narrower than this was meant
MOST = 14.4  # four lanes
WALK = 3.2  # room for a pavement before a wall, a brink or a house
CLASSES = ("trunk", "primary", "secondary", "tertiary")


def _points(s, way=None) -> tuple[np.ndarray, np.ndarray]:
    """Points along a street, and the way to the right of whoever drives there."""
    n = max(3, int(s.geom.length / STEP) + 1)
    d = np.linspace(0, s.geom.length, n)
    c, a, b = (shapely.get_coordinates(shapely.line_interpolate_point(s.geom, np.clip(d + o, 0, s.geom.length)))[:, :2] for o in (0, -2, 2))
    t = (b - a) / np.maximum(np.hypot(*(b - a).T), 1e-6)[:, None] * (way or surface.one_way(s))
    return c, np.column_stack([-t[:, 1], t[:, 0]])


def _outside(w, c, o, half: float, houses, tree) -> np.ndarray:
    """How far from its line the street ends on the outer side: where it is thought to, or as much sooner as a brink or a house needs."""
    g, G = w.grids[0], w.ground[0]
    v = np.arange(0, half + WALK + 1.01, .5)
    y = np.stack([g.sample(G, *(c + o * d).T) for d in v], 1)
    step = np.abs(np.concatenate([y[:, 3:] - y[:, :-3], np.zeros((len(y), 3))], 1))  # over a metre and a half
    brink = np.where((step > 1.1).any(1), v[(step > 1.1).argmax(1)] + .75, 1e3)
    out = np.minimum(half, brink - WALK)
    if tree is not None:
        rays = shapely.linestrings(np.stack([c, c + o * (half + WALK)], 1))
        for i, j in tree.query(rays, predicate="intersects").T:
            out[i] = min(out[i], float(shapely.distance(shapely.Point(c[i]), houses[j])) - WALK)
    return ndimage.gaussian_filter1d(ndimage.median_filter(out, 5, mode="nearest"), 2, mode="nearest")


def _bare(w, c, r, d, ha, hb) -> np.ndarray:
    """Whether what lies between the two is of the colour of the road, by places along it."""
    picture = w.data["aerial"]
    g = Grid(w.grids[0].half, picture.shape[0], w.grids[0].cx, w.grids[0].cz)
    picture = np.maximum(picture.astype(np.float32), .01)
    see = lambda p: np.log(np.stack([g.sample(picture[..., k], *p.T) for k in range(3)], -1))
    road = np.median(np.stack([see(c + r * v) for v in (-1.5, -.7, 0, .7, 1.5)] + [see(c + r * (d + v)[:, None]) for v in (-1.5, -.7, 0, .7, 1.5)]), 0)
    road = ndimage.median_filter(road, (9, 1), mode="nearest")
    u = np.linspace(.08, .92, 12)
    strip = np.stack([see(c + r * (ha + (d - ha - hb) * q)[:, None]) for q in u])
    off = strip - road
    light = np.abs(off.mean(-1))
    hue = np.abs(off - off.mean(-1, keepdims=True)).max(-1)
    alike = ((light < .28) & (hue < .07)).mean(0)
    return ndimage.median_filter(alike, 7, mode="nearest") > .7


def _parts(wide: np.ndarray, least: int) -> list[int]:
    """Where a street takes on a lane or loses one: the places between which it is of one breadth, none closer together than `least`."""
    n = len(wide)
    if n < 2 * least:
        return [0, n]
    one, two = np.r_[0, np.cumsum(wide)], np.r_[0, np.cumsum(wide ** 2)]
    cost = lambda i, j: two[j] - two[i] - (one[j] - one[i]) ** 2 / (j - i)
    best, back = np.full(n + 1, np.inf), np.zeros(n + 1, int)
    best[0] = -1.0 * least
    for j in range(least, n + 1):
        i = np.r_[0, np.arange(least, j - least + 1)] if j >= 2 * least else np.array([0])
        v = np.array([best[q] + cost(q, j) for q in i]) + 1.0 * least  # (as much as a yard's difference over its least length)
        best[j], back[j] = v.min(), i[v.argmin()]
    cuts = [n]
    while cuts[-1]:
        cuts.append(int(back[cuts[-1]]))
    return cuts[::-1]


def kerbed(w) -> list[dict]:
    """The streets that have a kerb on the map on either hand: each with its points, how far it lies to the right of its line, and how broad it is."""
    near, g = w.data["near"], w.grids[0]
    lines = [q for f in near.get("infrastructure", []) if f.props.get("class") == "kerb" and f.geom.length > 6 for q in shapely.get_parts(f.geom.boundary if f.geom.geom_type.endswith("Polygon") else f.geom)]
    if not lines:
        return []
    tree, out = shapely.STRtree(lines), []
    box = shapely.box(g.cx - g.half + 20, g.cz - g.half + 20, g.cx + g.half - 20, g.cz + g.half - 20)
    for s in near.get("segment", []):
        if s.geom.geom_type != "LineString" or s.props.get("class") not in surface.CARRIAGE or surface.raised(s) or s.geom.length < 8 or not s.geom.within(box):
            continue
        c, r = _points(s, surface.one_way(s) or 1)
        usual = surface.width_of(s)
        least, most, far = max(2.6, .45 * usual), 2.6 * usual + 2, usual / 2 + 8
        at = [[] for _ in c]
        rays = shapely.linestrings(np.stack([c - r * far, c + r * far], 1))
        for i, j in tree.query(rays, predicate="intersects").T:
            at[i] += [float((p - c[i]) @ r[i]) for p in shapely.get_coordinates(rays[i].intersection(lines[j]))[:, :2]]
        a, b = np.full(len(c), np.nan), np.full(len(c), np.nan)
        for i, v in enumerate(at):
            v = np.unique(np.round(v, 2))
            two = [(max(x, -y, 0), x, y) for x, y in zip(v, v[1:]) if least < y - x < most]  # (the line is a lane's, or was drawn beside the street)
            if two and (q := min(two))[0] < 4:
                a[i], b[i] = q[1:]
        ok = np.isfinite(a)
        if ok.sum() < 3 or ok.mean() < .3:
            continue
        k, step = np.arange(len(c)), s.geom.length / (len(c) - 1)
        near_ = np.abs(k[:, None] - k[ok]).min(1) * step < 25  # (at a crossing there is no kerb)
        a, b = (ndimage.median_filter(np.interp(k, k[ok], v[ok]), 5, mode="nearest") for v in (a, b))
        if not near_.all() and near_.mean() < .6:
            continue
        cuts = _parts(b - a, max(3, round(24 / step)))
        wide = [float(np.quantile((b - a)[i:j], .35)) for i, j in zip(cuts, cuts[1:])]
        if max(np.mean(np.abs((b - a)[i:j] - v) > .25 * v + .5) for i, j, v in zip(cuts, cuts[1:], wide)) > .5:
            continue  # (it is a square, or a mouth of a street)
        out.append(dict(s=s, c=c, inn=r, to=(a + b) / 2, wide=wide, cuts=cuts))
    return out


def find(w) -> list[dict]:
    """The halves that are to be laid anew: each with its points, how far each goes to its right, and how broad it is to be."""
    if w.data.get("aerial") is None:
        return []
    near, g = w.data["near"], w.grids[0]
    box = shapely.box(g.cx - g.half + 30, g.cz - g.half + 30, g.cx + g.half - 30, g.cz + g.half - 30)
    ways = [s for s in near.get("segment", []) if s.geom.geom_type == "LineString"]
    told = lambda s: any(r.get("value") for r in s.props.get("width_rules") or [])
    roads = [s for s in ways if s.props.get("class") in CLASSES and s.name and surface.one_way(s) and not surface.raised(s) and not told(s) and s.geom.length > 12 and s.geom.within(box)]
    if len(roads) < 2:
        return []
    tree = shapely.STRtree([s.geom for s in roads])
    houses = [q for f in near.get("building", []) for q in getattr(f.geom, "geoms", [f.geom]) if q.area > 25 and not f.props.get("is_underground")]
    by = shapely.STRtree(houses) if houses else None
    kept = [f.geom for f in near.get("infrastructure", []) + near.get("land", []) + near.get("land_use", []) + near.get("water", [])
            if f.props.get("subtype") in ("park", "grass", "forest", "shrub", "tree", "horticulture", "water", "pedestrian", "recreation") or f.props.get("class") in ("grass", "flowerbed", "garden", "park", "tree", "tree_row", "platform")]
    kept += [s.geom for s in ways if s.props.get("subtype") == "rail" and not surface.raised(s)] + [s.geom for s in ways if s.props.get("class") in ("footway", "cycleway", "pedestrian", "path") and s.props.get("subclass") != "crosswalk"]
    trees = shapely.STRtree(kept) if kept else None
    out = []
    for s in roads:
        c, r = _points(s)
        half = surface.width_of(s) / 2
        best = None
        for side in (1, -1):  # the other half lies on the left where one drives on the right
            rays = shapely.linestrings(np.stack([c, c + r * side * APART], 1))
            d, hb = np.full(len(c), np.nan), np.zeros(len(c))
            for i, j in tree.query(rays, predicate="intersects").T:
                o = roads[j]
                if o is s or o.name != s.name or o.props["class"] != s.props["class"]:
                    continue
                at = float(shapely.distance(shapely.Point(c[i]), rays[i].intersection(o.geom)))
                k = o.geom.project(shapely.Point(c[i] + r[i] * side * at))
                a, b = (np.asarray(o.geom.interpolate(np.clip(k + e, 0, o.geom.length)).coords[0][:2]) for e in (-1, 1))
                n = (b - a) * surface.one_way(o)
                if np.array([-n[1], n[0]]) @ r[i] < -.8 * np.hypot(*n) and not at > d[i]:
                    d[i], hb[i] = at, surface.width_of(o) / 2
            if best is None or np.isfinite(d).sum() > np.isfinite(best[0]).sum():
                best = d, hb, side
        d, hb, side = best
        ok = np.isfinite(d)
        if ok.mean() < .5:
            continue
        k = np.arange(len(d))
        d, hb = np.interp(k, k[ok], d[ok]), np.interp(k, k[ok], hb[ok])
        gap = d - half - hb
        inn = r * side
        want = ok & (gap > LEAST) & _bare(w, c, inn, d, np.full(len(c), half), hb)
        if trees is not None and want.any():
            strips = shapely.linestrings(np.stack([c + inn * (half + .5), c + inn * (np.maximum(d - hb - .5, half + .6))[:, None]], 1))
            full = np.zeros(len(c), bool)
            for i, j in trees.query(strips, predicate="dwithin", distance=.5).T:
                full[i] |= kept[j].geom_type != "LineString" or kept[j].intersection(shapely.LineString(c).buffer(APART)).length > 0
            # (a path that only crosses is met at one place or two)
            want &= ~(ndimage.median_filter(full.astype(np.uint8), 7, mode="nearest") > 0)
        if want.mean() < .6:
            continue
        out.append(dict(s=s, c=c, inn=inn, d=d, half=half, out=_outside(w, c, -inn, half, houses, by), hb=hb, want=want))
    # what is there for both: from the one's outer edge to the other's
    for q in out:
        other = [o for o in out if o is not q and o["s"].name == q["s"].name]
        far = q["hb"].copy()
        if other:
            line = [shapely.LineString(o["c"]) for o in other]
            for i, p in enumerate(q["c"] + q["inn"] * q["d"][:, None]):
                j = min(range(len(other)), key=lambda j: line[j].distance(shapely.Point(p)))
                if line[j].distance(shapely.Point(p)) < 2:
                    far[i] = other[j]["out"][np.argmin(np.hypot(*(other[j]["c"] - p).T))]
        room = (q["out"] + q["d"] + far - LEFT) / 2
        q["wide"] = float(np.clip(np.quantile(room[q["want"]], .25), 2 * q["half"], max(MOST, 2 * q["half"])))
        q["to"] = q["wide"] / 2 - q["out"]  # how far its line moves inwards
    return out


def lay(w, log=lambda s: None) -> int:
    """Give the halves their breadth and move them to where they lie. What they meet comes along."""
    got = kerbed(w)
    have = {id(q["s"]) for q in got}
    n = len(got)
    got += [q for q in find(w) if id(q["s"]) not in have]
    if not got:
        return 0
    ends: dict[tuple, list] = {}
    key = lambda p: tuple(np.round(p[:2], 1))
    for q in got:
        q["new"] = q["c"] + q["inn"] * ndimage.gaussian_filter1d(q["to"], 2, mode="nearest")[:, None]
        for e in (0, -1):
            ends.setdefault(key(q["c"][e]), []).append(q["new"][e])
    pins = {k: np.mean(v, 0) for k, v in ends.items()}
    ours = {id(q["s"]) for q in got}
    for s in w.data["near"].get("segment", []):
        if s.geom.geom_type == "LineString" and surface.raised(s):  # a deck stays where it is
            for p in (s.geom.coords[0], s.geom.coords[-1]):
                if key(p) in pins:
                    pins[key(p)] = np.asarray(p[:2])
    laid = {}
    for q in got:
        p = q["new"]
        away = np.r_[0, np.cumsum(np.hypot(*np.diff(q["c"], axis=0).T))]
        for e, a in ((0, away), (-1, away[-1] - away)):
            p = p + (pins[key(q["c"][e])] - p[e]) * np.exp(-(a / 14) ** 2)[:, None]
        cuts = q.get("cuts") or [0, len(p)]
        parts = []
        for i, j, wide in zip(cuts, cuts[1:], np.atleast_1d(q["wide"])):
            parts.append(replace(q["s"], geom=shapely.LineString(p[i:j + 1]).simplify(.1), props={**q["s"].props, "between": round(float(wide), 2)}))
        laid[id(q["s"])] = parts
    for s in w.data["near"].get("segment", []):
        if id(s) in ours or s.geom.geom_type != "LineString" or surface.raised(s):
            continue
        a = np.asarray(s.geom.coords)[:, :2]
        if key(a[0]) in pins or key(a[-1]) in pins:
            a = a.copy()
            for e in (0, -1):
                a[e] = pins.get(key(a[e]), a[e])
            if np.hypot(*np.diff(a, axis=0).T).sum() > .5:
                s.geom = shapely.LineString(a)
    w.data["near"]["segment"] = [q for s in w.data["near"]["segment"] for q in laid.get(id(s), [s])]
    long = lambda l: sum(float(np.hypot(*np.diff(q["c"], axis=0).T).sum()) for q in l)
    names = lambda l: ", ".join(sorted({q["s"].name for q in l if q["s"].name})[:6])
    for l, what, how in ((got[:n], "streets between their kerbs", "mapped"), (got[n:], "broad streets in two halves", "measured")):
        if l:
            w.note(what, how, "OpenStreetMap contributors, via Overture Maps" if how == "mapped" else "", f"{long(l):,.0f} m of carriageway as broad as {'the kerbs on the map' if how == 'mapped' else 'the picture from the air'} say: {names(l)}")
            log(f"{what}: {long(l):,.0f} m, {names(l)}")
    return len(got)

"""Steps: the ones the map draws, built, and the climb to a great front that a coarse survey has smoothed away."""

from __future__ import annotations

import math
from dataclasses import replace

import numpy as np
import shapely
from shapely.ops import substring
from . import nd as ndimage
from scipy.spatial import cKDTree

from . import embank, folk, surface
from .ornament import BLANK, IRON

RISER = 0.165
GRAND = {"church", "cathedral", "basilica", "temple", "mosque", "synagogue", "palace", "theatre", "opera", "museum", "library", "government", "courthouse"}


def _coarse(w) -> bool:
    """No laser here, and a survey whose points stand too far apart to see a flight of steps."""
    s = (w.data.get("scans") or [None])[0]
    return s is None or not s.measured.any()


def _lines(w):
    """Mapped flights near by, in the open."""
    from . import marvels
    g, own = w.grids[0], [q.buffer(7) for q in marvels.grounds(w)]  # (which bring their own)
    for f in w.data["near"].get("segment", []):
        if f.props.get("class") != "steps" or f.geom.geom_type != "LineString" or not 0.9 < f.geom.length < 140:
            continue
        if any(v in ("is_tunnel", "is_covered", "is_indoor", "is_under_construction") for r in f.props.get("road_flags") or [] for v in r.get("values") or []):
            continue
        if all(bool(g.contains(x, z, 6)) for x, z in np.asarray(f.geom.coords)[[0, -1], :2]):
            if not any(q.contains(f.geom.centroid) for q in own):
                yield f


def _wide(f) -> tuple[float, bool]:
    """How broad a mapped flight is, and whether the map says so."""
    told = next((r["value"] for r in f.props.get("width_rules") or [] if r.get("value")), None)
    return (float(told), True) if told else (2.0 if f.geom.length < 25 else 2.6, False)


LEAN = .2  # how much the ground beside such steps may rise toward a house, metres in each metre
CURB = .32  # metres of pavement that stay between a kerb and the steps beside it


def beside(w, points: np.ndarray, runs: list, houses: list) -> tuple[np.ndarray, list, object]:
    """Where steps climb along a street they are its pavement: the stones laid right through them left only the edges of the treads above ground, like slabs in the air (Lombard Street).
    There the pavement draws back to its kerb, and what is left of it behind the steps is a yard. Gives the points, those yards with their stone, and the ground the steps have."""
    lines = [] if not len(points) else [i for i, f in enumerate(w.data["near"].get("segment", [])) if f.props.get("class") == "steps"]
    here = {id(f) for f in _lines(w)} if lines else set()
    if not here:
        return points, [], None
    points = points.copy()
    near = w.data["near"]["segment"] = list(w.data["near"]["segment"])
    stands = np.concatenate([np.arange(r[0], r[0] + r[1]) for r in runs])
    stands = stands[points[stands, 5] > .05]
    if not len(stands):
        return points, [], None
    kerb, homes, out, mine = cKDTree(points[stands, :2]), shapely.STRtree(np.asarray(houses, object)) if houses else None, [], []
    for i in lines:
        f = near[i]
        if id(f) not in here:
            continue
        L, (wide, told) = f.geom.length, _wide(f)
        s = np.linspace(0, L, max(3, int(L / .5)))
        at = shapely.get_coordinates(shapely.line_interpolate_point(shapely.LineString(np.asarray(f.geom.coords)[:, :2]), s))
        d = np.gradient(at, axis=0)
        d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]
        k = points[stands[kerb.query(at)[1]]].astype(float)
        off = ((at - k[:, :2]) * k[:, 2:4]).sum(1)  # how far in from the kerb
        along = (np.abs((d * k[:, 2:4]).sum(1)) < .6) & (off > -1) & (off < k[:, 4] + wide / 2) & (np.hypot(*(at - k[:, :2]).T) < np.abs(off) + 1.5)
        along = ndimage.median_filter(along.astype(np.float32), 5, mode="nearest") > .5
        if along.sum() < 5:
            continue
        hit = lambda q, broad: 0 if homes is None else sum(homes.geometries[j].intersection(q.buffer(broad / 2, cap_style="flat")).area for j in homes.query(q.buffer(broad / 2, cap_style="flat")))
        best = None
        for broad in (wide, wide * .8, 1.6, 1.2, 1.0, .9) if not told else (wide,):  # clear of the carriageway, and still out of the houses
            lack = np.where(along, np.clip(CURB + broad / 2 - off, 0, None), 0)
            lack = np.maximum(ndimage.gaussian_filter1d(ndimage.maximum_filter1d(lack, 7), 3), lack)
            if homes is not None:  # (where a house stands so near the kerb that there is no room, the steps squeeze past it)
                rays = shapely.linestrings(np.stack([at, at + k[:, 2:4] * (3 + broad / 2)], 1))
                u, v = homes.query(rays, predicate="intersects")
                room = np.full(len(at), 3.0)
                np.minimum.at(room, u, shapely.distance(shapely.points(at[u]), shapely.intersection(rays[u], homes.geometries[v])) - broad / 2 - .04)
                room = ndimage.minimum_filter1d(np.maximum(room, 0), 3)
                lack = np.minimum(lack, np.minimum(ndimage.gaussian_filter1d(room, 1.5), room))
            short = np.where(along & (off + lack > .55), CURB + broad / 2 - off - lack, 0).max()  # how far they still stand over the kerb where narrower ones would not
            new = at + k[:, 2:4] * lack[:, None]
            line = shapely.LineString(new).simplify(.03)
            if hit(line, broad) < .01 and (best is None or short < best[0] - .02):
                best = short, line, new, broad
                if short < .08:
                    break
        if best is None:
            continue
        _, line, new, broad = best
        near[i] = replace(f, geom=line, props={**f.props, "width_rules": [{"value": broad}], "pavement": True})
        cut = np.r_[0, np.nonzero(np.diff(along))[0] + 1, len(at)]
        mine += [shapely.LineString(new[a:b]).buffer(broad / 2 + .02, cap_style="flat") for a, b in zip(cut, cut[1:]) if along[a] and b - a > 3]
    if not mine:
        return points, [], None
    steps = shapely.union_all(mine)
    shapely.prepare(steps)
    strip = lambda p: shapely.Polygon(np.concatenate([p[:, :2], (p[:, :2] + p[:, 2:4] * p[:, 4:5])[::-1]])).buffer(0)
    for r in runs:
        p = points[r[0]:r[0] + r[1]].astype(float)
        if p[:, 5].max() < .05 or r[1] < 2 or not steps.intersects(was := strip(p)):
            continue
        ray = shapely.linestrings(np.stack([p[:, :2], p[:, :2] + p[:, 2:4] * p[:, 4:5]], 1))
        gap = shapely.distance(shapely.points(p[:, :2]), shapely.intersection(ray, steps))  # nan where none of them stands in the way
        gap = np.where(np.isfinite(gap), np.maximum(gap, .17), p[:, 4])
        points[r[0]:r[0] + r[1], 4] = np.minimum(p[:, 4], gap)
        rest = was.difference(shapely.union_all([strip(points[r[0]:r[0] + r[1]].astype(float)), steps.buffer(.01)])).buffer(-.15, join_style="mitre").buffer(.15, join_style="mitre")
        out += [(q, r[2]) for q in getattr(rest, "geoms", [rest]) if q.geom_type == "Polygon" and q.area > .6]
    return points, out, steps


def _flights(t, n):
    """How far up one is, 0 to 1, at `t` of the way along: n flights with a landing after each."""
    k = np.floor(np.clip(t, 0, 1) * n - 1e-9).clip(0)
    return np.clip((k + np.minimum((t * n - k) / 0.72, 1)) / n, 0, 1)


def _faces(geom, b, e) -> bool:
    """Whether someone who walks on from b along e comes square upon a broad wall."""
    for g in getattr(geom, "geoms", [geom]):
        c = np.asarray(g.simplify(1.5).exterior.coords)[:, :2]
        for p, q in zip(c, c[1:]):
            d = q - p
            L = float(np.hypot(*d))
            if L > 18 and abs(np.dot(d / L, e)) < 0.2 and shapely.LineString([p, q]).intersects(shapely.LineString([b, b + e * 75])):
                return True
    return False


def _before(w, p: np.ndarray) -> float:
    """How broad the flight p is if it climbs square to the middle of a great front: nobody laid a garden path before a cathedral, whatever the map leaves untold (Brussels). 0 if it does not."""
    a, b = p[0], p[-1]
    run = math.dist(a, b)
    if run < 1.2:
        return 0.0
    best = 0.0
    for f in _great(w):
        if f.geom.area < 1500 or f.geom.distance(shapely.Point(b)) > 40:
            continue
        c = np.asarray(f.geom.convex_hull.simplify(2).exterior.coords)[:, :2]
        for q, r in zip(c, c[1:]):
            d, L = r - q, float(np.hypot(*(r - q)))
            if not 16 < L < 80:
                continue
            d = d / L
            n = np.array([-d[1], d[0]])
            for lo, hi in ((a, b), (b, a)):
                e = (hi - lo) / run
                off = float((hi - (q + r) / 2) @ d)  # how far from the middle of that wall
                ahead = float((q - hi) @ n) / (float(e @ n) or 1e-9)
                if abs(e @ d) < .2 and 0 < ahead < 40 and abs(off) < .16 * L:
                    best = max(best, min(.72 * L, 2 * (.48 * L - abs(off))))
    if best:  # between the walls of its terrace
        mid = (a + b) / 2
        e = (b - a) / run
        n = np.array([-e[1], e[0]])
        for q in w.data.get("embanked") or []:
            r = shapely.get_coordinates(shapely.segmentize(shapely.LineString(np.asarray(q[0], float)[:, :2]), .5)) - mid
            u, v = r @ e, r @ n
            if (k := np.abs(u) < run / 2 + 1).any():
                best = min(best, 2 * float(np.abs(v[k]).min()) - .6)
    return best if best > 3 else 0.0


def climb(w) -> None:
    """A church or palace that long steps lead up to stands at their head. Ten or thirty metres between a survey's points
    flatten that, so the ground is lifted: a slope under the steps, a level place before the front, and the building on it."""
    if not _coarse(w):
        return
    big = [f for f in w.data["near"].get("building", []) if f.geom.area > 1000 and (f.props.get("subtype") == "religious" or f.props.get("class") in GRAND)]
    if not big:
        return
    tree = shapely.STRtree([f.geom for f in big])
    level = [f.geom for f in w.data["near"].get("land_use", []) if f.props.get("class") in ("plaza", "pedestrian") and "Polygon" in f.geom.geom_type and f.geom.area > 300]
    done = set()
    for f in sorted(_lines(w), key=lambda f: -f.geom.length):
        p = np.asarray(f.geom.coords)[:, :2]
        run = math.dist(p[0], p[-1])
        if run < 8 or run < 0.9 * f.geom.length:
            continue
        for a, b in ((p[0], p[-1]), (p[-1], p[0])):
            e = (b - a) / run
            hit = tree.query(shapely.LineString([b, b + e * 70]), predicate="intersects")
            hit = [i for i in hit if i not in done and big[i].geom.distance(shapely.Point(a)) > run and _faces(big[i].geom, b, e)]
            if not any(g.distance(shapely.Point(b)) < 5 for g in level):
                hit = []
            if len(hit):
                break
        else:
            continue
        i = min(hit, key=lambda i: big[i].geom.distance(shapely.Point(b)))
        done.add(i)
        n = np.array([-e[1], e[0]])
        c = np.asarray(big[i].geom.convex_hull.exterior.coords)[:, :2] - a
        along, across = c @ e, c @ n
        y = w.height(np.array([a[0], b[0]]), np.array([a[1], b[1]]))
        rise = min(0.14 * run, 6.0) - float(y[1] - y[0])  # broad steps are shallow, and there are landings
        if rise < 0.8:
            continue
        flights = max(1, round(rise / 1.3))
        apron = max(0.0, big[i].geom.distance(shapely.Point(b)) - 2)
        for k, g in enumerate(w.grids[:3]):
            x0, z0 = g.cx - g.half, g.cz - g.half
            X, Z = np.meshgrid(x0 + (np.arange(g.n) + 0.5) * g.cell, z0 + (np.arange(g.n) + 0.5) * g.cell)
            u, v = (X - a[0]) * e[0] + (Z - a[1]) * e[1], (X - a[0]) * n[0] + (Z - a[1]) * n[1]
            up = _flights(u / run, flights) + 0.03 * np.clip(u - run, 0, apron) / rise  # the place before the door drains toward them
            soft = lambda t: (lambda t: t * t * (3 - 2 * t))(np.clip(t, 0, 1))
            side = soft(1 - np.maximum(across.min() - v, v - across.max()) / 30)
            back = soft(1 - (u - along.max()) / 90)
            lift = (rise * up * side * back).astype(np.float32)
            for what in ("ground", "top"):
                A = getattr(w, what)
                if k < len(A) and A[k] is not None:
                    A[k] = A[k] + lift.astype(A[k].dtype)
        w.note("steps to " + (big[i].name or "a great front"), "inferred", "Overture Maps", f"{rise:.1f} m higher than the coarse survey has it, from the length of its steps")


def _great(w) -> list:
    return [f for f in w.data["near"].get("building", []) if f.geom.area > 700 and (f.props.get("subtype") == "religious" or f.props.get("class") in GRAND)]


def doorstep(w) -> None:
    """The ground at the foot of a great building, as level as whoever laid it: a survey leaves lumps and hollows of the building itself
    there. It goes on from what lies a few metres out, where that is nearly flat."""
    big = _great(w)
    if not big:
        return
    g, h = w.grids[0], w.ground[0]
    near = lambda m, d: ndimage.binary_dilation(m, iterations=max(1, round(d / g.cell)))
    inside = surface.rasterize([(f.geom, 1) for f in big], g).astype(bool)
    other = surface.rasterize([(f.geom, 1) for f in w.data["near"].get("building", [])], g).astype(bool)
    wet = surface.rasterize([(f.geom, 1) for f in w.data["near"].get("water", []) if "Polygon" in f.geom.geom_type], g).astype(bool)
    foot = near(inside, 5)
    if not foot.any():
        return
    ok = ~near(other, 3) & ~wet
    s = 3.0 / g.cell
    soft = lambda a, s: ndimage.gaussian_filter(a.astype(np.float32), s)
    n = soft(ok, s)
    out = soft(np.where(ok, h, 0), s) / np.maximum(n, 1e-6)
    rough = np.sqrt(np.maximum(soft(np.where(ok, h * h, 0), s) / np.maximum(n, 1e-6) - out ** 2, 0))  # over about three metres
    t = np.clip((.55 - rough) / .3, 0, 1) * np.clip(n / .02, 0, 1) * (np.abs(h - out) < 2.2)
    t = soft(foot, 1.2 / g.cell) * ndimage.gaussian_filter(t, 1.0 / g.cell)
    now = (h + (out - h) * t).astype(h.dtype)
    if len(w.top or []) and w.top[0] is not None and w.top[0].shape == h.shape:  # what stands there keeps its own height over the sea
        w.top[0] = np.where(near(other, 1), w.top[0], w.top[0] + now - h).astype(w.top[0].dtype)
    w.ground[0] = now


def things(w) -> list[tuple[shapely.Polygon, dict]]:
    """(outline, what is known) of each mapped flight that climbs."""
    out = []
    near = w.data["near"]
    broad = [f.geom for f in near.get("land_use", []) if f.props.get("class") in ("plaza", "pedestrian") and "Polygon" in f.geom.geom_type]
    shut = [f.geom for f in near.get("building", [])]
    shut = shapely.STRtree(shut) if shut else None
    roads = [s.geom.buffer(surface.width_of(s) / 2) for s in near.get("segment", []) if s.props.get("class") in surface.CARRIAGE and not surface.raised(s)]
    roads = shapely.STRtree(roads) if roads else None
    laid = [q for q, _ in w.data.get("laid") or [] if q.is_valid and not q.is_empty]
    laid = shapely.STRtree(laid) if laid else None
    walks = [q if q.is_valid else q.buffer(0) for q in w.data.get("sidewalks") or [] if not q.is_empty]  # (a strip that fans round a corner crosses itself)
    walks = shapely.STRtree(walks) if walks else None
    whole = lambda q: [g for g in getattr(q, "geoms", [q]) if g.geom_type == "LineString"]
    flights = []
    for f in sorted(_lines(w), key=lambda f: f.geom.distance(shapely.Point(0, 0)))[:220]:
        pieces = [f.geom]
        if laid is not None and len(over := laid.query(f.geom, predicate="intersects")):  # steps end where the lane they lead to is paved
            pieces = [q for q in whole(f.geom.difference(shapely.union_all(laid.geometries[over]))) if q.length >= .9]
        if walks is not None and len(over := walks.query(f.geom, predicate="intersects")):  # and at the pavement they come down to; those that climb beside it stay
            rest = [r for q in pieces for r in whole(q.difference(shapely.union_all(walks.geometries[over]))) if r.length >= .9]
            if sum(q.length for q in rest) > .6 * f.geom.length:
                pieces = _unbroken(f.geom, rest)
        flights += [f if q is f.geom else replace(f, geom=q) for q in pieces]
    for f in flights:
        L = f.geom.length
        wide, told = (min(max(surface.width_of(f), 1.6), 3.0), True) if f.props.get("climbs") else _wide(f)
        p = np.asarray(f.geom.coords)[:, :2]
        if not told and L > 8 and math.dist(p[0], p[-1]) > 0.985 * L:  # as broad as the place it leads to
            for g in broad:
                if min(g.distance(shapely.Point(q)) for q in (p[0], p[-1])) < 3 and g.area > 400:
                    d = (p[-1] - p[0]) / math.dist(p[0], p[-1])
                    v = np.asarray(g.convex_hull.exterior.coords)[:, :2] @ np.array([-d[1], d[0]]) - p[0] @ np.array([-d[1], d[0]])
                    wide = max(wide, min(2 * min(-v.min(), v.max(), 45) - 1, 3 * L))
            while wide > 2.6 and any(t is not None and len(t.query(f.geom.buffer(wide / 2, cap_style="flat"), predicate="intersects")) for t in (roads, shut)):
                wide = max(2.6, wide * 0.8)  # but not over a street, nor into a house
            wide = _even(w, p, wide)
        if not told and (more := _before(w, p)) > wide:
            wide = more
            while wide > 2.6 and any(t is not None and len(t.query(f.geom.buffer(wide / 2, cap_style="flat"), predicate="intersects")) for t in (roads, shut)):
                wide = max(2.6, wide * 0.85)
        s = np.linspace(0, L, max(3, int(L / 0.25)))
        at = np.array([f.geom.interpolate(x).coords[0][:2] for x in s])
        d = np.gradient(at, axis=0)
        d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]
        n = np.stack([-d[:, 1], d[:, 0]], 1)
        if shut is not None and wide < 6:
            free = [x for x in (wide, wide * 0.7, 1.2, 0.9) if not len(shut.query(f.geom.buffer(x / 2, cap_style="flat"), predicate="intersects"))]
            if not free:
                continue
            wide = free[0]
        y = np.max([_was(w, *(at + n * wide * o).T) for o in (-0.45, -0.2, 0, 0.2, 0.45)], axis=0)
        if y[-1] < y[0]:
            y, at, n = y[::-1], at[::-1], -n[::-1]
        y = np.maximum.accumulate(ndimage.gaussian_filter1d(y, 1.5))
        if climbs := f.props.get("climbs"):  # (built out before a wall, over ground that lies level: aside.py)
            line, a, b = climbs
            y = np.sort(a + (b - a) * np.array([line.project(shapely.Point(q)) for q in at]) / line.length)
            if not np.allclose(line.project(shapely.Point(at[-1])) > line.project(shapely.Point(at[0])), b > a):
                at, n = at[::-1], -n[::-1]
        elif (y[-1] - y[0]) / L > 1.05 or not f.props.get("pavement") and (y[-1] - y[0] < 0.3 or _walled(w, at, float(y[-1])) or _nowhere(w, at, y)):  # (steps that are a street's pavement go on where it is nearly level)
            continue
        shape = f.geom.buffer(wide / 2, cap_style="flat")
        if shape.geom_type == "Polygon" and shape.area > 0.5:
            low = [_was(w, *(at + n * (wide / 2 + .1) * o).T) for o in (-1, 1)]
            out.append((shapely.Polygon(shape.exterior), dict(run=(at, n, y), wide=wide, low=low, class_="steps", height=None, min_height=0.0, name=f.name, tags={})))
    return out


def _unbroken(line, pieces: list, most: float = 2.0) -> list:
    """The same without the short gaps between them: a pavement that a bend brings up to the side of a flight took three steps out of its middle."""
    if len(pieces) < 2:
        return pieces
    spans = sorted(sorted(line.project(shapely.Point(q.coords[i])) for i in (0, -1)) for q in pieces)
    out = [spans[0]]
    for a, b in spans[1:]:
        if a - out[-1][1] < most:
            out[-1][1] = max(b, out[-1][1])
        else:
            out.append([a, b])
    return [substring(line, a, b) for a, b in out]


def _walled(w, at: np.ndarray, top: float) -> bool:
    """Do these steps end before a wall of rock? The map's line and the survey's cliff lie a few metres apart, and one climbed into the stone: where none of the ways on from the top is open, nobody built a stair."""
    d = at[-1] - at[max(len(at) - 9, 0)]
    a = math.atan2(d[1], d[0]) + np.radians([-100, -65, -35, 0, 35, 65, 100])
    on = [_was(w, at[-1][0] + np.cos(a) * r, at[-1][1] + np.sin(a) * r) for r in (1.8, 3.2)]
    return bool(np.max(on, axis=0).min() - top > 1.9)


def _nowhere(w, at: np.ndarray, y: np.ndarray) -> bool:
    """Do these few steps climb a lump of the survey, or the foot of a cliff that the map's line grazes? Every way on from their top falls back at least half as far within a few paces,
    or it is rock."""
    if y[-1] - y[0] > 4 or (w.data.get("cliff") or {}).get(0) is None:
        return False
    g, face = w.grids[0], np.asarray(w.data["cliff"][0]) > 0
    d = at[-1] - at[max(len(at) - 9, 0)]
    a = math.atan2(d[1], d[0]) + np.radians([-65, -35, 0, 35, 65])
    x, z = (at[-1][k] + np.outer([1, 2, 3, 4, 5], f(a)) for k, f in ((0, np.cos), (1, np.sin)))
    i, j = (np.clip(((q - c + g.half) / g.cell).astype(int), 0, g.n - 1) for q, c in ((z, g.cz), (x, g.cx)))
    rock = face[i, j].any(0)
    falls = _was(w, x.ravel(), z.ravel()).reshape(x.shape).min(0) < y[-1] - .5 * (y[-1] - y[0])
    return bool(rock.any() and (rock | falls).all())


def _even(w, p: np.ndarray, wide: float) -> float:
    """How broad a straight flight can be of which only the middle is known. A flight that fills a slope finds the slope alike all across it.
    A stair down a cliff beside a terrace of 90 m (Quebec's Governors' Walk) is no stair of 90 m: at its sides the ground lies meters off, and its steps hung in the air."""
    at = p[0] + (p[-1] - p[0]) * np.linspace(.05, .95, 9)[:, None]
    d = (p[-1] - p[0]) / max(math.dist(p[0], p[-1]), 1e-6)
    y = _was(w, *at.T)
    while wide > 2.6:
        side = [_was(w, *(at + np.array([-d[1], d[0]]) * wide * o).T) - y for o in (-.45, -.25, .25, .45)]
        if np.abs(side).max() < .6 + .15 * abs(float(y[-1] - y[0])):
            break
        wide = max(2.6, wide * .8)
    return wide


def _was(w, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    """The height of the ground before it was sunk under the steps."""
    low = w.data.get("sunk")
    return w.height(x, z) if low is None else w.height(x, z) + w.grids[0].sample(low, x, z)


UNDER = .15  # metres from where the climb lies on the whole to the ground beneath it


def sink(w) -> None:
    """A tread lies level and the slope under it goes on rising, so behind every step the ground came out over the stone. Once the steps are built it sinks out of sight."""
    g, h = w.grids[0], w.ground[0]
    if (was := w.data.pop("sunk", None)) is not None:
        h = w.ground[0] = (h + was).astype(h.dtype)
    low = np.zeros((g.n, g.n), np.float32)
    x, z = g.centres()
    for shape, t in things(w):
        at, _, y = t["run"]
        broad = shape.buffer(.75 * g.cell)
        x0, z0, x1, z1 = broad.bounds
        (r0, c0), (r1, c1) = ([int(np.clip(np.floor(float(q)), 0, g.n - 1)) for q in g.rc(np.float64(a), np.float64(b))] for a, b in ((x0, z0), (x1 + g.cell, z1 + g.cell)))
        box = np.s_[r0:r1 + 1, c0:c1 + 1]
        X, Z = x[box], z[box]
        in_ = shapely.contains_xy(broad, X, Z)
        if in_.any():
            i = cKDTree(at).query(np.stack([X[in_], Z[in_]], 1))[1]
            low[box][in_] = np.maximum(low[box][in_], np.clip(h[box][in_] - (y[i] - UNDER), 0, .6))
    if low.any():
        w.data["sunk"] = low
    w.ground[0] = (h - low).astype(w.ground[0].dtype)


def treads(w, X: np.ndarray, Z: np.ndarray) -> np.ndarray:
    """The height of the steps at places on them, far down where there are none."""
    out = np.full(X.shape, -1e4, np.float32)
    for shape, t in things(w) if w.data.get("sunk") is not None else ():
        at, _, y = t["run"]
        x0, z0, x1, z1 = shape.bounds
        m = (X >= x0) & (X <= x1) & (Z >= z0) & (Z <= z1)
        m[m] = shapely.contains_xy(shape, X[m], Z[m])
        if m.any():
            out[m] = y[cKDTree(at).query(np.stack([X[m], Z[m]], 1))[1]] + .05
    return out


def _put(M, pts, n, kind, uv=None):
    """A face turned so that it is seen from the side n points to."""
    p = np.array(pts, float)
    if np.dot(np.cross(p[1] - p[0], p[2] - p[0]), n) < 0:
        pts, uv = pts[::-1], uv[::-1] if uv else None
    M.face([tuple(map(float, q)) for q in pts], tuple(map(float, n)), kind, uv)


LAP = .025  # a tread stands out over its riser, which puts a line of shade under every step


def flight(j, M, look, rng):
    """Treads and risers along the line, cheeks down into the ground, and a rail where the climb is long."""
    from .spans import FLAGS
    at, n, y = j.tags["run"]
    half, low = j.tags["wide"] / 2, j.tags.get("low")
    low = [y - 1.2, y - 1.2] if low is None else low
    count = max(2 if y[-1] - y[0] > .2 else 1, round((y[-1] - y[0]) / RISER))
    r = (y[-1] - y[0]) / count
    # each tread begins where the slope under it comes up to the one before: the ground lies below all of them, and nowhere through one
    cut = [0] + [max(1, int(np.searchsorted(y, y[0] + r * (k - 1)))) for k in range(1, count + 1)] + [len(y) - 1]
    along = np.r_[0, np.cumsum(np.hypot(*np.diff(at, axis=0).T))] + (j.seed % 50) * .9
    W = 2 * half
    for k in range(count + 1):
        i, e = cut[k], cut[k + 1]
        top = float(y[0] + r * k) + 0.05
        if k and i < len(at):  # the riser, and the edge of the tread over it
            back = at[max(i - 1, 0)] - at[i]
            back = back / max(np.hypot(*back), 1e-6)
            a, b = at[i] - n[i] * half, at[i] + n[i] * half
            A, B = a + back * LAP, b + back * LAP
            face, down = (back[0], 0, back[1]), top - .05
            foot = top - r - .4 * (k == 1)  # the lowest goes into the ground, which may fall away before it
            _put(M, [(a[0], foot, a[1]), (b[0], foot, b[1]), (b[0], down, b[1]), (a[0], down, a[1])], face, BLANK, [(20, 0), (20 + W, 0), (20 + W, 1), (20, 1)])
            _put(M, [(A[0], down, A[1]), (B[0], down, B[1]), (B[0], top, B[1]), (A[0], top, A[1])], face, FLAGS, [(0, along[i]), (W, along[i]), (W, along[i] + .05), (0, along[i] + .05)])
            _put(M, [(A[0], top, A[1]), (B[0], top, B[1]), (b[0], top, b[1]), (a[0], top, a[1])], (0, 1, 0), FLAGS, [(0, along[i]), (W, along[i]), (W, along[i]), (0, along[i])])
        for i0, i1 in zip(q := sorted({i, *range(i, e, 8), e}), q[1:]):
            a, b, c, d = at[i0] - n[i0] * half, at[i0] + n[i0] * half, at[i1] + n[i1] * half, at[i1] - n[i1] * half
            if k:
                _put(M, [(v[0], top, v[1]) for v in (a, b, c, d)], (0, 1, 0), FLAGS, [(0, along[i0]), (W, along[i0]), (W, along[i1]), (0, along[i1])])
            for s, p, q_, g in ((-1, a, d, low[0]), (1, b, c, low[1])):
                f0, f1 = min(float(g[i0]), top - r) - .15, min(float(g[i1]), top - r) - .15
                _put(M, [(p[0], f0, p[1]), (q_[0], f1, q_[1]), (q_[0], top, q_[1]), (p[0], top, p[1])], (n[i0][0] * s, 0, n[i0][1] * s), BLANK, [(along[i0], 0), (along[i1], 0), (along[i1], 1), (along[i0], 1)])
    if half > 9 and y[-1] - y[0] > 1.5:  # up the middle of a great flight goes a ramp, with a kerb on either side
        w, i0, i1 = min(half * .14, 3.2), cut[1], cut[count]
        for i, e in zip(q := sorted({*range(i0, i1, 10), i1}), q[1:]):
            t = lambda i: float(y[0] + (y[-1] - y[0]) * (along[i] - along[i0]) / max(along[i1] - along[i0], .1)) + .05 + r * .6
            for lo, hi, up in ((-w, w, 0), (-w - .4, -w, .12), (w, w + .4, .12)):
                P = [at[i] + n[i] * lo, at[i] + n[i] * hi, at[e] + n[e] * hi, at[e] + n[e] * lo]
                h = [t(i) + up, t(i) + up, t(e) + up, t(e) + up]
                _put(M, [(p[0], v, p[1]) for p, v in zip(P, h)], (0, 1, 0), FLAGS, [(lo + w + 1, along[i]), (hi + w + 1, along[i]), (hi + w + 1, along[e]), (lo + w + 1, along[e])])
                if up:
                    for s, a, b in ((-1, 0, 3), (1, 1, 2)):
                        _put(M, [(P[a][0], h[a] - .5, P[a][1]), (P[b][0], h[b] - .5, P[b][1]), (P[b][0], h[b], P[b][1]), (P[a][0], h[a], P[a][1])], (n[i][0] * s, 0, n[i][1] * s), BLANK, [(along[i], 0), (along[e], 0), (along[e], 1), (along[i], 1)])
    if y[-1] - y[0] > 1.2 and half < 6:
        m = max(2, round(len(at) * 0.25 / 1.8))
        ii = np.linspace(0, len(at) - 1, m + 1).astype(int)
        side = 1 if rng.random() < 0.5 else -1
        for s in (side,) if half < 1.6 else (-1, 1):
            q = [(at[i] + n[i] * (half - 0.08) * s, float(y[i]) + 0.05) for i in ii]
            for c, h in q:
                M.box(tuple(c), (1, 0), (0.016, 0.016), h - 0.2, h + 0.92, IRON)
            for (c0, h0), (c1, h1) in zip(q, q[1:]):
                t = (c1 - c0) / max(np.hypot(*(c1 - c0)), 1e-6)
                for up in (0.92, 0.5):
                    for o_, nn in (((-t[1] * 0.017, t[0] * 0.017), (-t[1], 0, t[0])), ((t[1] * 0.017, -t[0] * 0.017), (t[1], 0, -t[0]))):
                        _put(M, [(c0[0] + o_[0], h0 + up - 0.018, c0[1] + o_[1]), (c1[0] + o_[0], h1 + up - 0.018, c1[1] + o_[1]), (c1[0] + o_[0], h1 + up + 0.016, c1[1] + o_[1]), (c0[0] + o_[0], h0 + up + 0.016, c0[1] + o_[1])], nn, IRON)
    return float(y[-1]), False, True


def _street(w, room: float) -> list:
    """The streets and the pavements along them, and `room` round about."""
    near, k = w.data["near"], w.data.get("kerbs")
    out = [f.geom.buffer(surface.width_of(f) / 2 + room) for f in near.get("segment", []) if f.props.get("class") in surface.CARRIAGE and f.geom.geom_type == "LineString" and not surface.raised(f)]
    for first, count, *_ in w.data.get("kerb_runs") or [] if k is not None else []:
        q = k[int(first):int(first + count)].astype(float)
        if len(q) > 1 and q[:, 10].max() > .05:
            out += [p.buffer(room) for p in shapely.polygons(np.stack([np.array([a[:2], b[:2], b[:2] + b[2:4] * b[4], a[:2] + a[2:4] * a[4]]) for a, b in zip(q[:-1], q[1:])]))]
    return out


def banks(w, g, reach: float = 4.5, room: float = 0) -> np.ndarray | None:
    """The ground between a public flight of steps and the houses beside it, in a town: somebody's planted bank, however steep the hill is there, and never a bare crag."""
    steps = [f for f in w.data["near"].get("segment", []) if f.props.get("class") == "steps" and f.geom.geom_type == "LineString"]
    if not steps or (w.place or {}).get("cc") not in ("US", "CA", "AU", "NZ") or folk.where(w).town < .55:
        return None
    walked = [(f.geom.buffer(_wide(f)[0] / 2 + .2, cap_style="flat"), 1) for f in steps] + [(q, 1) for q in [*(w.data.get("sidewalks") or []), *_street(w, room)]]
    return (surface.rasterize([(f.geom.buffer(reach), 1) for f in steps], g) > 0) & (surface.rasterize(walked, g) == 0) & (
        surface.rasterize([(f.geom.buffer(6), 1) for f in w.data["near"].get("building", []) if f.geom.area > 40], g) > 0)


def whole(w, on: np.ndarray, g) -> list:
    """The outlines of the pieces of such a bank, for whoever plants it (garden.py)."""
    r, c = np.nonzero(on)
    if not len(r):
        return []
    X, Z = g.centres()
    x, z, a = X[r, c], Z[r, c], g.cell / 2
    q = shapely.union_all(shapely.box(x - a, z - a, x + a, z + a)).buffer(.3).buffer(-.35)
    near = [f.geom.buffer(.1) for f in w.data["near"].get("building", []) if f.geom.intersects(q)]
    q = q.difference(shapely.union_all(near)) if near else q
    return [p.simplify(.1) for p in getattr(q, "geoms", [q]) if p.geom_type == "Polygon" and p.area > 1]


def fronts(w) -> int:
    """Between steps that are a street's pavement and the houses along them the ground lies as high as the steps. A survey smears the step a house stands behind out over its front wall, and that
    lay before the door as a wrinkled sheet of slabs (Lombard Street). Gives how many square metres were cut away."""
    g, h = w.grids[0], w.ground[0]
    if (on := banks(w, g, 7, 1.)) is None:  # (a street that passes the head of the steps keeps its height, and what holds it up)
        return 0
    lines = [f for f in w.data["near"]["segment"] if f.props.get("pavement")]
    if not lines:
        return 0
    inside = [(q, 1) for f in w.data["near"].get("building", []) if not (q := f.geom.buffer(-1.5 * g.cell)).is_empty]
    if inside:  # (as far in as the ground's cells that lie across the wall)
        on &= surface.rasterize(inside, g) == 0
    at = np.concatenate([shapely.get_coordinates(shapely.line_interpolate_point(f.geom, np.arange(0, f.geom.length + .25, .5))) for f in lines])
    X, Z = g.centres()
    r, c = np.nonzero(on)
    d, i = cKDTree(at).query(np.column_stack([X[r, c], Z[r, c]]), distance_upper_bound=7.5)
    r, c, d, i = (v[np.isfinite(d)] for v in (r, c, d, i))
    was, most = h[r, c], w.height(*at[i].T) + .03 + LEAN * d  # (under the nose of every tread, or it lies over their ends in slivers)
    h = w.ground[0] = h.copy()
    before = w.ground[0].copy()
    h[r, c] = np.minimum(was, most)
    embank.eased(w, before)
    return round(float((was > most + .05).sum() * g.cell ** 2))


def planted(w) -> None:
    """No slabs where such a bank is planted."""
    if not w.data.get("squares") or (on := banks(w, w.grids[0])) is None:
        return
    P, tri = w.data["squares"]
    t, k, g = np.asarray(tri).reshape(-1, 3), w.data["classes"][0], w.grids[0]
    mid, f = P[t, :2].mean(1), k.shape[0] / g.n
    r, c = (np.asarray(v) + .5 for v in g.rc(mid[:, 0], mid[:, 1]))
    inside = (r >= 0) & (c >= 0) & (r < g.n) & (c < g.n)
    r, c, out = r[inside], c[inside], np.zeros(len(t), bool)
    out[inside] = on[r.astype(int), c.astype(int)] & np.isin(k[(r * f).astype(int), (c * f).astype(int)], (surface.SCRUB, surface.FIELD))
    w.data["squares"] = P, t[~out].astype(tri.dtype).reshape(-1, *np.shape(tri)[1:])

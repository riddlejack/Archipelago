"""The walls of a Japanese castle's hill and moats (ishigaki): huge fitted stones, laid leaning back against the earth, steep at the top and running out toward the foot.

Japan's open survey has a point every five metres, and a wall twelve metres high is a grassy slope in it, or, where it was steep enough, a natural cliff. But all the ground that such
a castle stands on was cut and faced by its builders: inside its wards (eastern.wards) every steep bank and every edge of a moat is a wall. Where they stand is read off the map's
moats and off the middle of the survey's slopes; the ground is laid level up to them; embank.raise_wall draws them."""
from __future__ import annotations

import numpy as np
import shapely
from . import nd as ndimage

from . import eastern, embank, surface

LEAN = .27  # how far a wall's foot stands out before its brink, for each metre of its height
CURVE = 1.45  # and how that grows downward: 1 would be a plain slope
LEAST, MOST = 1.6, 34.0  # metres that such a wall is high
SMEAR = 9.0  # metres to either side over which so coarse a survey spreads a wall
LONG = 14.0  # metres of a piece


def _level(S: np.ndarray, g, p: np.ndarray, side: np.ndarray, high: bool) -> np.ndarray:
    """The ground beside a line where the smeared slope has run out."""
    reach = np.arange(3.0, SMEAR + 3.1, 1.5)
    h = g.sample(S, p[:, :1] + side[:, :1] * reach, p[:, 1:] + side[:, 1:] * reach)
    y = np.quantile(h, .85 if high else .15, axis=1)
    k = min(121 if high else 61, len(y) | 1)  # (sixty metres: its brink is level, whatever trees and turrets did to the survey)
    return ndimage.gaussian_filter1d(ndimage.median_filter(y, k, mode="nearest"), 20 if high else 8, mode="nearest")


def _runs(c: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """A line as its builders pegged it out, straight from corner to corner; and a point every half metre on it, with the way uphill."""
    ln = shapely.LineString(c).simplify(1.1)
    n = max(4, int(ln.length * 2) + 1)
    p = shapely.get_coordinates(shapely.line_interpolate_point(ln, np.linspace(0, ln.length, n)))
    t = np.gradient(p, axis=0)
    t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
    return np.asarray(ln.coords), np.column_stack([p, t[:, 1], -t[:, 0]])


def lay(w) -> None:
    """Walls round every ward and moat, added to w.data["embanked"], with the ground level before and behind them."""
    if not w.data["near"].get("building") or (ward := eastern.wards(w)) is None or float(np.median(w.data["native"][0])) <= 2:
        return
    g, S = w.grids[0], w.data["survey"].astype(np.float32)
    own = surface.rasterize([(ward, 1)], g) > 0
    rim = int(14 / g.cell)
    own[:rim] = own[-rim:] = own[:, :rim] = own[:, -rim:] = False
    wet = (w.data.get("wet") or {}).get(0)
    wet = np.zeros_like(own) if wet is None else wet
    level = embank._flood(w, g)
    lines = []
    ways = [(f.geom.buffer(surface.width_of(f) / 2 + 2), 1) for f in w.data["near"].get("segment", []) if f.geom.geom_type == "LineString" and not surface.raised(f) and f.props.get("class") not in ("footway", "path", "steps")]
    street = surface.rasterize(ways, g) > 0 if ways else np.zeros_like(own)
    keep = [(f.geom.buffer(5), 1) for f in w.data["near"].get("building", []) if eastern.KEEP.search(f.name or "")]
    if keep:  # it stands on a foot of its own
        own &= surface.rasterize(keep, g) == 0
    if level is not None and wet.any():
        moat = [(f.geom, 1) for f in w.data["near"].get("water", []) if f.props.get("class") == "moat" and f.geom.area > 0]
        pool = wet & (surface.rasterize(moat, g) > 0) if moat else np.zeros_like(wet)
        if pool.any():
            soft = ndimage.gaussian_filter(pool.astype(np.float32), 1.2) > .5
            d = (ndimage.distance_transform_edt(~soft) - ndimage.distance_transform_edt(soft)) * g.cell
            d = (d - np.sign(d) * g.cell / 2).astype(np.float32)
            lines += [(c, True) for c in embank._lines(d, (np.abs(d) < 2.5) & own, g)]
    f = ndimage.gaussian_filter(np.where(wet, level, S) if level is not None else S, 1.5 / g.cell)
    disk = embank._disk(SMEAR / g.cell)
    lo, hi = ndimage.minimum_filter(f, footprint=disk), ndimage.maximum_filter(f, footprint=disk)
    slope = np.hypot(*np.gradient(f, g.cell))
    away = ndimage.distance_transform_edt(~wet) * g.cell > SMEAR if wet.any() else np.ones_like(own)
    step = ndimage.binary_propagation((slope > .62) & (hi - lo > 3) & own & away & ~street, mask=(slope > .4) & (hi - lo > 2.2) & own & away & ~street)
    if step.any():
        mid = np.where(step, (lo + hi) / 2, 0).astype(np.float32)
        k = ndimage.gaussian_filter(step.astype(np.float32), 3 / g.cell)
        mid = np.where(k > 1e-3, ndimage.gaussian_filter(mid, 3 / g.cell) / np.maximum(k, 1e-3), f)
        lines += [(c, False) for c in embank._lines(f - mid, step, g)]
    G, old, out, total = w.ground[0].copy(), w.data.setdefault("embanked", []), [], 0.0
    x, z = g.centres()
    built, touched = [], np.zeros_like(own)
    for c, water in sorted(lines, key=lambda q: -shapely.LineString(q[0]).length):
        c, q = _runs(c)
        p, up = q[:, :2], q[:, 2:]
        top = _level(np.where(wet, -1e4, S) if water else S, g, p, up, True)
        foot = g.sample(level, *(p - up * 3).T) if water else _level(S, g, p, -up, False)
        good = (top - foot > LEAST) & (top - foot < MOST) & (g.sample(own.astype(np.float32), *p.T) > .5) & (g.sample(street.astype(np.float32), *p.T) < .5)
        good = ndimage.binary_opening(ndimage.binary_closing(good, iterations=4), iterations=8)
        lab, n = ndimage.label(good)
        along = np.arange(len(p)) * np.hypot(*(p[1] - p[0]))
        corners = [shapely.LineString(c).project(shapely.Point(v)) for v in c]
        for m in range(1, n + 1):
            e = np.flatnonzero(lab == m)
            a, b = along[e[0]], along[e[-1]]
            if b - a < 9:
                continue
            kept = [a, *(v for v in corners if a + 1 < v < b - 1), b]
            marks = sorted({*kept, *(u for s, t in zip(kept, kept[1:]) if t - s > LONG for u in np.linspace(s, t, int((t - s) / LONG) + 2)[1:-1])})
            line = shapely.LineString(c)
            pts = np.array([line.interpolate(v).coords[0] for v in marks])
            y1, y0 = np.interp(marks, along, top), np.interp(marks, along, foot) - (1.4 if water else 0)
            out.append((pts, y1, y0, bool(water), False))
            built.append(shapely.LineString(pts))
            total += b - a
            strip = surface.rasterize([(shapely.LineString(pts).buffer(SMEAR + 3), 1)], g) > 0
            v, band = embank._signed([pts], g, SMEAR + 3)
            band &= strip & own
            from scipy.spatial import cKDTree
            i = cKDTree(p[e]).query(np.column_stack([x[band], z[band]]))[1]
            v, now = v[band], G[band]
            behind = v > .6
            t = np.clip((np.abs(v) - SMEAR * .6) / (SMEAR * .4 + 3), 0, 1)
            fresh = ~touched[band] | (np.abs(v) < 2)
            if water:  # the moat's bed belongs to the water, and lies under it from the wall's foot on
                bed = np.minimum(now, foot[e][i] - 1.2 - .06 * np.abs(v))
                want = np.where(behind, np.maximum(now, top[e][i] * (1 - t) + now * t), np.where(v > -SMEAR, bed, now))
            else:
                want = np.where(behind, np.maximum(now, top[e][i] * (1 - t) + now * t), np.minimum(now, foot[e][i] * (1 - t) + now * t))
            G[band] = np.where(fresh, want, now)
            touched[band] |= np.abs(v) < SMEAR
    if not out:
        return
    w.ground[0] = G.astype(np.float32)
    all_ = shapely.union_all(built)
    w.data["embanked"] = [q for q in old if shapely.LineString(q[0]).distance(all_) > SMEAR] + out
    w.note("a castle's walls", "inferred", "", f"{total:,.0f} m of fitted stone where the map has a moat's edge and the survey a steep bank inside its wards; so coarse a survey has them as slopes")


def raise_wall(M, ln: np.ndarray, y1: np.ndarray, y0: np.ndarray, before=None, after=None) -> float:
    """One piece of it. `before` and `after` are the next corners of the pieces it joins."""
    from . import ornament as o
    from .buildings import BLANK
    from .spans import FLAGS
    path = np.vstack([*([before] if before is not None else []), ln, *([after] if after is not None else [])])
    m = o.mitre(path)[1 if before is not None else 0:][:len(ln)]
    m = m / np.maximum(np.hypot(*m.T) / 1.5, 1)[:, None]
    high = np.maximum(y1 - y0, .1)
    rows = [0, .12, .28, .48, .72, 1.0] if high.max() > 5 else [0, .4, 1.0]
    run = np.r_[0, np.cumsum(np.hypot(*np.diff(ln, axis=0).T))]
    at = [(ln + m * (.1 + LEAN * high * t ** CURVE)[:, None], y1 - high * t) for t in rows]
    for (A, a), (B, b) in zip(at, at[1:]):
        for i in range(len(ln) - 1):
            o.pane(M, [(B[i][0], b[i], B[i][1]), (B[i + 1][0], b[i + 1], B[i + 1][1]), (A[i + 1][0], a[i + 1], A[i + 1][1]), (A[i][0], a[i], A[i][1])], BLANK)
    U, D = ln - m * 1.3, ln + m * .1
    for i in range(len(ln) - 1):  # the uppermost stones, level with the turf
        q = [(U[i][0], y1[i] + .02, U[i][1]), (U[i + 1][0], y1[i + 1] + .02, U[i + 1][1]), (D[i + 1][0], y1[i + 1], D[i + 1][1]), (D[i][0], y1[i], D[i][1])]
        M.face(q[::-1], (0.0, 1.0, 0.0), FLAGS, [(run[i], 0), (run[i + 1], 0), (run[i + 1], 1.4), (run[i], 1.4)])
    return float(np.max(y1))

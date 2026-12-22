"""Roofs: a small triangulated surface over each footprint, from LiDAR where it flew and from the building's kind elsewhere.

Every roof is a height function on the footprint. A measured one is cleaned into planes first (a roof is flat pieces,
the LiDAR is not); an inferred one is a gable, hip or parapet drawn from tags, size and region. Either way the same
greedy fit then spends triangles only where the surface bends.
"""

from __future__ import annotations

import math

import numpy as np
import shapely
from scipy import ndimage
from scipy.spatial import Delaunay, QhullError


def rings(poly) -> list[np.ndarray]:
    """Outer ring anticlockwise and holes clockwise seen from above (x east, z south), open."""
    p = shapely.geometry.polygon.orient(poly, -1.0)
    return [np.asarray(p.exterior.coords)[:-1, :2]] + [np.asarray(h.coords)[:-1, :2] for h in p.interiors]


def snap_planes(x, z, y, tol=0.22, min_cells=14, tries=60, rng=None):
    """Pull noisy roof heights onto the few planes that explain them. Returns heights and how much of the roof they explain."""
    rng = rng or np.random.default_rng(0)
    out, left = y.copy(), np.ones(len(y), bool)
    P = np.column_stack([x - x.mean(), z - z.mean(), np.ones_like(x)])
    explained = 0
    for _ in range(14):
        idx = np.flatnonzero(left)
        if len(idx) < min_cells:
            break
        best, bn = None, 0
        # seeds are neighbours, so a plane is a local piece of roof and not a slice through three
        for s in rng.choice(idx, size=tries):
            d2 = (x[idx] - x[s]) ** 2 + (z[idx] - z[s]) ** 2
            near = idx[d2 < 9.0]
            if len(near) < 6:
                continue
            try:
                c, *_ = np.linalg.lstsq(P[near], y[near], rcond=None)
            except np.linalg.LinAlgError:
                continue
            if abs(y[near] - P[near] @ c).mean() > 0.35 or math.hypot(c[0], c[1]) > 2.2:
                continue
            ok = np.abs(y[idx] - P[idx] @ c) < tol
            if ok.sum() > bn:
                bn, best = int(ok.sum()), c
        if best is None or bn < min_cells:
            break
        for _ in range(2):
            ok = idx[np.abs(y[idx] - P[idx] @ best) < tol * 1.3]
            best, *_ = np.linalg.lstsq(P[ok], y[ok], rcond=None)
        slope = math.hypot(best[0], best[1])
        if slope < 0.045:  # nearly flat is flat
            best = np.array([0, 0, np.median(y[ok])])
        out[ok] = P[ok] @ best
        left[ok] = False
        explained += len(ok)
    return out, explained / max(len(y), 1)


def fit(poly, sample, tol=0.25, max_pts=90, step=0.75):
    """Triangulate a height function over a polygon.

    `sample(x, z)` gives roof heights. Returns (vertices n x 3, triangles m x 3, walls) where walls is a list of closed
    loops of [x, z, top] going round each ring, so walls and roof share their edge exactly.
    """
    loops = rings(poly)
    minx, minz, maxx, maxz = poly.bounds
    step = max(step, math.sqrt(poly.area / 1500))
    gx, gz = np.meshgrid(np.arange(minx + step / 2, maxx, step), np.arange(minz + step / 2, maxz, step))
    gx, gz = gx.ravel(), gz.ravel()
    shapely.prepare(poly)
    inside = shapely.contains_xy(poly, gx, gz)
    gx, gz = gx[inside], gz[inside]
    gy = sample(gx, gz) if len(gx) else np.zeros(0)

    # boundary candidates: corners always, points between them when the roof edge bends there
    pts, on = [], []
    for r in loops:
        k = []
        for a, b in zip(r, np.roll(r, -1, 0)):
            L = float(np.hypot(*(b - a)))
            m = max(1, int(L / max(step, 0.8)))
            t = np.arange(m) / m
            seg = a + (b - a) * t[:, None]
            h = sample(seg[:, 0], seg[:, 1])
            keep = [0]
            end = sample(b[None, 0], b[None, 1])[0]
            hh = np.append(h, end)
            stack = [(0, m)]
            while stack:
                i, j = stack.pop()
                if j - i < 2:
                    continue
                line = hh[i] + (hh[j] - hh[i]) * (np.arange(i, j + 1) - i) / (j - i)
                e = np.abs(hh[i:j + 1] - line)
                w = int(e.argmax())
                if e[w] > tol:
                    keep.append(i + w)
                    stack += [(i, i + w), (i + w, j)]
            keep = sorted(set(keep))
            k += [(seg[q, 0], seg[q, 1], h[q]) for q in keep]
        on.append((len(pts), len(k)))
        pts += k
    V = np.array(pts, np.float64)
    nb = len(V)

    def tri(V):
        T = Delaunay(V[:, :2], qhull_options="Qbb Qc QJ").simplices
        c = V[T][:, :, :2].mean(1)
        a = V[T]
        area = np.abs((a[:, 1, 0] - a[:, 0, 0]) * (a[:, 2, 1] - a[:, 0, 1]) - (a[:, 2, 0] - a[:, 0, 0]) * (a[:, 1, 1] - a[:, 0, 1])) / 2
        return T[shapely.contains_xy(poly, c[:, 0], c[:, 1]) & (area > 1e-3)]

    T = tri(V)
    free = np.ones(len(gx), bool)
    from matplotlib.tri import Triangulation  # its point-in-triangle lookup is compiled
    while len(V) < max_pts and free.any() and len(T):
        tr = Triangulation(V[:, 0], V[:, 1], T)
        f = tr.get_trifinder()(gx, gz)
        ok = (f >= 0) & free
        if not ok.any():
            break
        a, b, c = V[T[f[ok], 0]], V[T[f[ok], 1]], V[T[f[ok], 2]]
        d = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1])
        u = ((b[:, 1] - c[:, 1]) * (gx[ok] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (gz[ok] - c[:, 1])) / d
        v = ((c[:, 1] - a[:, 1]) * (gx[ok] - c[:, 0]) + (a[:, 0] - c[:, 0]) * (gz[ok] - c[:, 1])) / d
        e = np.abs(gy[ok] - (u * a[:, 2] + v * b[:, 2] + (1 - u - v) * c[:, 2]))
        if e.max() < tol:
            break
        # the worst point of each of the worst triangles, a few at a time
        idx, tid = np.flatnonzero(ok), f[ok]
        new, seen = [], set()
        for q in np.argsort(-e)[:60]:
            if e[q] < tol or len(new) >= 6:
                break
            if tid[q] in seen:
                continue
            seen.add(tid[q])
            new.append(idx[q])
        free[new] = False
        V = np.vstack([V, np.column_stack([gx[new], gz[new], gy[new]])])
        try:
            T = tri(V)
        except QhullError:
            break
    walls = [V[s:s + k] for s, k in on]
    return np.column_stack([V[:, 0], V[:, 2], V[:, 1]]), T, walls


def principal(poly) -> tuple[float, float, float]:
    """Bearing (radians, in x-z), length and width of the footprint's tightest rectangle."""
    r = np.asarray(poly.minimum_rotated_rectangle.exterior.coords) if poly.area > 0 else None
    a, b = r[1] - r[0], r[2] - r[1]
    la, lb = np.hypot(*a), np.hypot(*b)
    return (math.atan2(a[1], a[0]), la, lb) if la >= lb else (math.atan2(b[1], b[0]), lb, la)


def shape_fn(poly, eave: float, kind: str, pitch: float, along: bool = True, ridge: float | None = None):
    """An inferred roof as a height function: eave height plus rise."""
    ang, L, W = principal(poly)
    c = poly.minimum_rotated_rectangle.centroid
    ca, sa = math.cos(ang), math.sin(ang)
    if not along:
        ca, sa, L, W = -sa, ca, W, L
    edge = poly.boundary

    def f(x, z):
        x, z = np.asarray(x, float), np.asarray(z, float)
        u = (x - c.x) * ca + (z - c.y) * sa
        v = -(x - c.x) * sa + (z - c.y) * ca
        if kind == "gabled":
            r = np.maximum(W / 2 - np.abs(v), 0) * pitch
        elif kind in ("hipped", "pyramidal"):
            r = shapely.distance(shapely.points(x, z), edge) * pitch
        elif kind == "skillion":
            r = (v + W / 2) * pitch
        elif kind == "round":
            r = np.sqrt(np.maximum((W / 2) ** 2 - v**2, 0))
        elif kind == "dome":
            R = min(L, W) / 2
            r = np.sqrt(np.maximum(R**2 - u**2 - v**2, 0))
        elif kind == "mansard":
            r = np.minimum(shapely.distance(shapely.points(x, z), edge) * 2.4, 3.0)
        else:
            r = np.zeros_like(x)
        if ridge is not None:
            r = np.minimum(r, ridge)
        return eave + r

    return f

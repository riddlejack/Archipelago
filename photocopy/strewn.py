"""What stood on a square on the day of the survey. A laser's program knows a car or a stall from the ground by its size; a grandstand, the huts of a building
site or a stage it takes for a hill, and people came down from Notre-Dame's square of 2023 over a heap 4 m high."""
from __future__ import annotations

import math

import numpy as np
import shapely
from scipy import ndimage

from . import squares, surface

REACH = 15.0  # metres: half of how broad such a thing may be
HIGHEST = 7.0  # metres: more than that is a bank or a building
LOW, TALL, MOST = .5, 1.2, 1500.0  # metres above the square where it begins, and that it has to reach somewhere; square metres


def _plane(X: np.ndarray, Z: np.ndarray, y: np.ndarray) -> np.ndarray | None:
    """The slope that most of a square agrees on; none for a hillside with a name."""
    A, keep = np.column_stack([X, Z, np.ones_like(X)]), np.ones(len(X), bool)
    for _ in range(8):
        k = np.linalg.lstsq(A[keep], y[keep], rcond=None)[0]
        off = np.abs(A @ k - y)
        keep = off <= max(np.quantile(off, .7), .1)
    return k if math.hypot(k[0], k[1]) < .12 else None


def humps(y: np.ndarray, on: np.ndarray, X: np.ndarray, Z: np.ndarray, stairs: list, walls: np.ndarray, cell: float) -> np.ndarray:
    """Which cells of a square lie on something that stands on it: steep on one side at least, no broader than such things are, not a corner of
    higher ground beside it, and no terrace that `stairs` (the cells of their two ends) go up to or that mapped `walls` hold."""
    out = np.zeros(y.shape, bool)
    if on.sum() < 400 or (k := _plane(X[on], Z[on], y[on])) is None:
        return out
    r = round(REACH / cell)
    v, u = np.mgrid[-r:r + 1, -r:r + 1]
    disk = u * u + v * v <= r * r
    rest = y - (k[0] * X + k[1] * Z + k[2])
    low = ndimage.minimum_filter(np.where(on, rest, np.inf), footprint=disk, mode="constant", cval=np.inf)
    up = np.where(on, rest - ndimage.maximum_filter(np.where(on, low, -np.inf), footprint=disk, mode="constant", cval=-np.inf), 0)
    lab, n = ndimage.label(up > LOW)
    if not n:
        return out
    fall = up - ndimage.minimum_filter(np.where(on, up, np.inf), round(2 / cell) * 2 + 1)
    for i in range(1, n + 1):
        m = lab == i
        rim = m & ~ndimage.binary_erosion(m)
        top, size = up[m].max(), m.sum() * cell**2
        if not 6 <= size <= min(MOST, .3 * on.sum() * cell**2) or not TALL <= top < HIGHEST or (fall[rim] > .8).mean() < .3:
            continue
        near = ndimage.binary_dilation(m, iterations=round(1.5 / cell))
        beyond = near & ~on & np.isfinite(rest)
        if (beyond & (np.abs(rest - np.median(rest[m])) < .35 * top)).sum() > .15 * rim.sum() or (near & walls).sum() * cell > 8:
            continue
        if any(near[a] + near[b] and max(up[a], up[b]) > .6 * top and min(up[a], up[b]) < .3 * top for a, b in stairs):
            continue
        out |= ndimage.binary_propagation(m, mask=(up > .12) & (~(up > LOW) | m))
    return out


def clear(w) -> None:
    from .build import fill
    near, g, h = w.data["near"], w.grids[0], w.ground[0]
    if g.cell > 1.5:
        return
    open_ = [p for k in ("land_use", "land", "infrastructure") for f in near.get(k, []) if f.props.get("class") in squares.OPEN for p in getattr(f.geom, "geoms", [f.geom]) if p.geom_type == "Polygon" and p.area > 1000]
    if not open_:
        return
    houses = surface.rasterize([(f.geom.buffer(1.5), 1) for f in near.get("building", []) if not f.props.get("is_underground") and f.geom.area > 0], g) > 0
    flights = [f.geom for f in near.get("segment", []) if f.props.get("class") == "steps" and f.geom.geom_type == "LineString" and not surface.raised(f) and not any("is_tunnel" in (q.get("values") or ()) for q in f.props.get("road_flags") or [])]
    kept = [(f.geom.buffer(1), 1) for f in near.get("infrastructure", []) if f.props.get("class") in ("retaining_wall", "city_wall")]
    kept = surface.rasterize(kept, g) > 0 if kept else np.zeros(h.shape, bool)
    x, z = g.centres()
    gone, many = np.zeros(h.shape, bool), 0
    for q in open_:
        a, b, c, d = q.bounds
        (r0, r1), (c0, c1) = ((int(np.clip(v, 0, g.n)) for v in e) for e in zip(g.rc(a - 3, b - 3), g.rc(c + 4, d + 4)))
        s = np.s_[r0:r1, c0:c1]
        if min(h[s].shape) < 12:
            continue
        on = shapely.contains_xy(shapely.Polygon(q.exterior), x[s], z[s]) & ~houses[s]  # (with the beds that are cut out of it)
        ends = [tuple((int(np.clip(r - r0, 0, r1 - r0 - 1)), int(np.clip(c - c0, 0, c1 - c0 - 1))) for r, c in (g.rc(*f.coords[e][:2]) for e in (0, -1))) for f in flights if f.distance(q) < 5]
        found = humps(np.where(houses[s], np.nan, h[s]).astype(float), on, x[s] - q.centroid.x, z[s] - q.centroid.y, ends, kept[s], g.cell)
        many += ndimage.label(found)[1]
        gone[s] |= found
    if not many:
        return
    gone = ndimage.binary_dilation(gone, iterations=round(1 / g.cell))
    r, c = np.nonzero(gone)
    s = np.s_[max(r.min() - 40, 0):r.max() + 40, max(c.min() - 40, 0):c.max() + 40]
    h[s] = np.where(gone[s], np.minimum(fill(np.where(gone[s], np.nan, h[s])), h[s] + .1), h[s]).astype(h.dtype)
    if (raw := w.data.get("survey")) is not None:  # else its sides come back as walls that hold up nothing
        raw[gone] = h[gone]
    if fine := w.data.get("close"):
        fine["more"] = fine["more"] * (1 - np.clip(g.sample(gone.astype(np.float32), *fine["grid"].centres()) * 2, 0, 1))
    w.note("what stood on the squares", "inferred", "", f"{many} heaps on open squares, up to {REACH * 2:.0f} m broad, taken off: grandstands, huts and stages that the survey took for ground")

"""A narrow water between houses, a canal or a small river in an old town, is what the town is painted for: Colmar, Annecy, Bruges, the side canals of Venice.

The looks down a street know nothing of it, and those over a town want distance; so whoever typed in Colmar's Petite Venise was put on the boulevard behind it."""

from __future__ import annotations

import math

import numpy as np
import shapely

from . import nd as ndimage

BROAD = 42.0  # metres from bank to bank; beyond that it is a river with a town on it
LONG = np.arange(6, 91, 4.0)  # metres ahead at which a look is asked
MOST = 160  # spots tried


def _spots(w, reach: float, stands) -> np.ndarray:
    """Where one can stand by a narrow water: at its rail, or on a low bridge over it."""
    g, wet = w.grids[0], np.asarray(w.data["wet"][0], bool)
    n = max(1, int(round(6 / g.cell)))
    broad = ndimage.binary_opening(wet, np.ones((int(BROAD / g.cell),) * 2)) if wet.any() else wet  # (what a square of that size fits into)
    lane = wet & ~ndimage.binary_dilation(broad, iterations=n)
    if lane.sum() * g.cell**2 < 300:
        return np.zeros((0, 2))
    off = ndimage.distance_transform_edt(~lane) * g.cell
    X, Z = g.centres()
    q = (off > 1.2) & (off < 4.5) & ~wet & (np.hypot(X, Z) < reach) & (np.maximum(np.abs(X - g.cx), np.abs(Z - g.cz)) < g.half - 95)
    P = np.stack([X[q], Z[q]], 1)
    P = P[np.random.default_rng(4).permutation(len(P))[:6000]]
    P = P[stands(P[:, 0], P[:, 1])] if len(P) else P
    out: list[np.ndarray] = []
    for p in P[np.argsort(np.hypot(*P.T))]:  # one for every eight metres of quay, those nearest to the place asked for first
        if len(out) == MOST:
            break
        if not out or np.min(np.hypot(*(np.array(out) - p).T)) > 8:
            out.append(p)
    return np.array(out).reshape(-1, 2)


def _called(w, x: float, z: float) -> str:
    """What the water is called there."""
    best = (30.0, "")
    for f in w.data["near"].get("water", []):
        if f.name:
            best = min(best, (float(shapely.distance(f.geom, shapely.Point(x, z))), f.name))
    return best[1]


def views(w, reach: float, stands) -> list[tuple]:
    """(worth, x, z, yaw, level, None, name) for the looks along a narrow water with houses on both its sides."""
    if (w.data.get("wet") or {}).get(0) is None or len(w.data["near"].get("building", [])) < 60:
        return []
    P = _spots(w, reach, stands)
    if not len(P):
        return []
    g, wet = w.grids[0], np.asarray(w.data["wet"][0], np.float32)
    over = lambda x, z: w.height(x.ravel(), z.ravel(), "top").reshape(x.shape) - w.height(x.ravel(), z.ravel()).reshape(x.shape)
    shops = np.array([f.geom.coords[0][:2] for f in w.data["near"].get("place", []) if f.geom.geom_type == "Point"]).reshape(-1, 2)
    out = []
    A = np.radians(np.arange(0, 360, 7.5))
    d, r = np.stack([np.sin(A), -np.cos(A)], 1), np.stack([np.cos(A), np.sin(A)], 1)  # ahead, and to the right
    ahead = d[:, None] * LONG[:, None]
    side = np.arange(-.34, .35, .085)  # of the way ahead: some forty degrees
    fan = ahead[:, :, None] + r[:, None, None] * (LONG[:, None] * side)[..., None]
    near = LONG < 60
    for x, z in P:
        clear = over(x + ahead[..., 0], z + ahead[..., 1]) < 2.5
        run = np.where(clear.all(1), LONG[-1], LONG[np.argmin(clear, 1)])
        lap = (g.sample(wet, (x + fan[..., 0]).ravel(), (z + fan[..., 1]).ravel()) > .5).reshape(fan.shape[:3])
        # what of the picture's lower half is water: a metre near the feet stands for more of it than one far off
        share = (lap[:, near].mean(2) / LONG[near]).sum(1) / (1 / LONG[near]).sum()
        lively = min(float(np.sum(np.hypot(*(shops - (x, z)).T) < 45)) / 10, 1) if len(shops) else 0.0  # (the old town's water, and not the suburb's)
        ok = np.flatnonzero((run >= 38) & (share > .22))
        for i in ok:
            q = (LONG > 12) & (LONG <= max(run[i], 40))
            fronts = []
            for s in (1, -1):
                at = ahead[i][q][None] + r[i] * s * np.array([4, 8, 12, 17, 23.0])[:, None, None]
                fronts.append(float((over(x + at[..., 0], z + at[..., 1]).max(0) > 4.5).mean()))
            if min(fronts) < .4:
                continue
            v = 1.8 + .7 * lively + sum(fronts) / 2 + .5 * min(run[i] / 90, 1) + 1.3 * min(share[i] / .5, 1)
            out.append((float(v), float(x), float(z), math.degrees(A[i]), i))
    best = []
    for v, x, z, yaw, _ in sorted(out, reverse=True):  # the best of each stretch of quay
        if all(math.hypot(x - b[1], z - b[2]) > 40 for b in best):
            best.append((v - .45 * math.hypot(x, z) / reach, x, z, yaw, 4.0, None, f"Along {_called(w, x, z) or 'the canal'}"))
        if len(best) == 6:
            break
    return best

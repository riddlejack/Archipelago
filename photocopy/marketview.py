"""Whoever types in the square of an old town wants to stand on it and look at its houses. No other look is after that: from Stockholm's Stortorget one was sent down to
the water, three hundred metres off, and stood with the old town behind one's back."""

from __future__ import annotations

import math

import numpy as np
import shapely

from . import landmarks

KINDS = ("plaza", "pedestrian", "square", "marketplace")
D = np.arange(3.0, 91, 2.0)  # metres ahead at which a look asks for a front
FAN = np.arange(-30, 31, 5.0)  # degrees left and right of the middle of a picture
MOST = 70  # spots tried


def named(w):
    """The square with a name that the place asked for lies on, and what it is called."""
    if (w.place.get("cc") or "") in landmarks.NEW:
        return None
    here, own = shapely.Point(0, 0), []
    for f in w.data["near"].get("land_use", []):
        if f.name and f.props.get("class") in KINDS and 500 < f.geom.area < 30000 and f.geom.distance(here) < 12:
            own.append((f.geom.area, f.geom, f.name))
    return min(own, key=lambda q: q[0])[1:] if own else None


def _fronts(w, x: float, z: float, yaws: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """How far off the first front stands in each direction, and how many degrees high it is."""
    a = np.radians(yaws)[:, None]
    X, Z = x + np.sin(a) * D, z - np.cos(a) * D
    on = w.grids[0].contains(X, Z, 2)
    top, foot = (np.asarray(w.height(X.ravel(), Z.ravel(), *k)).reshape(X.shape) for k in (("top",), ()))
    wall = (top - foot > 5) & on
    first = np.where(wall.any(1), wall.argmax(1), len(D) - 1)
    eye = float(w.height(np.array([x]), np.array([z]))[0]) + 1.7
    up = np.degrees(np.arctan2(top - eye, D))
    high = np.array([r[i:i + 4].max() if ok else 0.0 for r, i, ok in zip(up, first, wall.any(1))])  # (its ridge, a few metres behind its front)
    return D[first], high


def views(w, reach: float, clear) -> list[tuple]:
    """The best look over that square: (how good, x, z, yaw, pitch, how high its fronts stand, name)."""
    if (own := named(w)) is None:
        return []
    square, name = own
    a, b, c, d = square.bounds
    step = max(3.0, math.sqrt(square.area / (3 * MOST)))
    X, Z = (q.ravel() for q in np.meshgrid(np.arange(a + step / 2, c, step), np.arange(b + step / 2, d, step)))
    q = shapely.contains_xy(square.buffer(-1.5), X, Z) & (np.hypot(X, Z) < reach) & w.grids[0].contains(X, Z, 95)
    P = np.stack([X[q], Z[q]], 1)
    P = P[clear(P[:, 0], P[:, 1])] if len(P) else P
    P = P[np.argsort(np.hypot(*P.T))][:: max(1, len(P) // MOST)][:MOST]
    best, round_ = None, np.arange(0, 360, 5.0)
    for x, z in P:
        far, high = _fronts(w, float(x), float(z), round_)
        if (far < 85).mean() < .7:  # houses stand round it, or it is no square of an old town
            continue
        for yaw in np.arange(0, 360, 15.0):
            i = (np.rint((yaw + FAN) / 5).astype(int)) % len(round_)
            f, h = far[i], high[i]
            whole = float(((f > 13) & (f < 75) & (h > 9) & (h < 38)).mean())  # fronts seen from their doors to their gables
            if whole < .6 or f[3:-3].min() < 11:
                continue
            v = 3.9 + whole + .4 * min(float(np.median(f)) / 32, 1) - .5 * float(np.mean(f < 9)) - .3 * math.hypot(x, z) / 60
            if best is None or v > best[0]:
                best = (v, float(x), float(z), float(yaw), float(np.clip(.42 * np.median(h), 3, 13)), float(np.median(h)), name)
    return [best] if best else []

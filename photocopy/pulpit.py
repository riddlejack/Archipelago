"""Where to stand for a place that is an edge: a rock over a fjord, the crest of a wall, the rim of a cliff.

Whoever types in the Pulpit Rock is put on top of it, and from there it is a floor of bare stone: it can't be told from any other. The pictures
people know are taken from beside it, about level with it or a little above, along the edge, so that its top, its face and the drop share the frame."""

from __future__ import annotations

import math

import numpy as np

DROP, RUN = 90.0, 45.0  # metres that the ground falls within so many metres of an edge
NEAR, FAR = 45.0, 420.0  # from the edge to who looks at it
EYE = 1.65


def rim(w, at: tuple[float, float] = (0.0, 0.0), reach: float = 130.0, step: float = 4.0) -> tuple[np.ndarray, np.ndarray, np.ndarray] | None:
    """The points of the edge nearest to a spot, the middle of the world (x, y, z), and the ways down from it: which point, and in which direction it falls away. None where nothing does."""
    t = np.arange(-reach, reach + step, step)
    X, Z = (v.ravel() for v in np.meshgrid(t, t))
    k = np.hypot(X, Z) <= reach
    X, Z = X[k] + at[0], Z[k] + at[1]
    y, mid = w.height(X, Z), float(w.height(*at)[0])
    a = np.radians(np.arange(0, 360, 15))
    fall = np.stack([y - w.height(X + RUN * np.sin(q), Z - RUN * np.cos(q)) for q in a], 1)
    beside = np.stack([y - w.height(X + 8 * np.sin(q), Z - 8 * np.cos(q)) for q in a], 1)
    on = (fall.max(1) > DROP) & (y > mid - 25) & (y < mid + 60)
    on &= np.sort(np.abs(beside), 1)[:, len(a) // 3] < 5  # it stands on something: the top, and not half way down the face
    if on.sum() < 5:
        return None
    first = np.flatnonzero(on)[np.hypot(X[on] - at[0], Z[on] - at[1]).argmin()]
    on &= np.hypot(X - X[first], Z - Z[first]) < 70
    i, j = np.nonzero(fall[on] > DROP)
    return np.column_stack([X[on], y[on], Z[on]]), i, np.column_stack([np.sin(a[j]), -np.cos(a[j])])


def face(w, top: np.ndarray, which: np.ndarray, way: np.ndarray, depths=(8, 20, 38, 62, 95), most: int = 700) -> np.ndarray:
    """Points down the wall under an edge, just outside of it, as far as it is steep."""
    some = np.random.default_rng(3).permutation(len(which))[:most]
    top, way, s = top[which[some]], way[some], np.arange(1.0, RUN + 1)
    x, z = top[:, :1] + way[:, :1] * s, top[:, 2:] + way[:, 1:] * s
    fall = top[:, 1:2] - w.height(x.ravel(), z.ravel()).reshape(x.shape)
    P = []
    for d in depths:
        deep = fall >= d
        i = np.where(deep.any(1), deep.argmax(1), -1)
        ok = (i >= 0) & (s[i] < 8 + 1.1 * d)
        P.append(np.column_stack([x[ok, i[ok]], top[ok, 1] - d + .5, z[ok, i[ok]]]))
    return np.concatenate(P)


def sees(w, eye: np.ndarray, P: np.ndarray, n: int = 48) -> np.ndarray:
    """Which of the points are in sight over the ground and what stands on it."""
    s = np.linspace(.03, .97, n)[:, None]
    x, z = eye[0] + (P[:, 0] - eye[0]) * s, eye[2] + (P[:, 2] - eye[2]) * s
    y = eye[1] + (P[:, 1] - eye[1]) * s
    return (w.height(x.ravel(), z.ravel(), "top").reshape(x.shape) < y + .3).all(0)


def _brinks(w, reach: float) -> list[tuple[float, float]]:
    """Where a great wall ends high ground within reach, at most five spots along it, the nearest first (the visitors' car park at Moher is 300 m from the cliffs)."""
    t = np.arange(-reach, reach + 1, 12.0)
    X, Z = (v.ravel() for v in np.meshgrid(t, t))
    y, mid = w.height(X, Z), float(w.height(0.0, 0.0)[0])
    fall = np.max([y - w.height(X + RUN * math.sin(q), Z - RUN * math.cos(q)) for q in np.radians(np.arange(0, 360, 30))], 0)
    k = np.flatnonzero((fall > DROP) & (np.hypot(X, Z) < reach) & (y > mid - 60) & (y < mid + 90))
    out: list[tuple[float, float]] = []
    for i in k[np.argsort(np.hypot(X[k], Z[k]))]:
        if len(out) < 5 and all(math.hypot(X[i] - a, Z[i] - b) > 120 for a, b in out):
            out.append((float(X[i]), float(Z[i])))
    return out


def views(w, reach: float, free=None) -> list[tuple]:
    """The best spot beside the edge that was asked for, or else beside a cliff near by, as views._found takes them. `free(x, z)` says where one can stand."""
    if got := rim(w):
        return _beside(w, got, free, 3.2)
    some = [r for at in _brinks(w, min(reach, 460)) if (got := rim(w, at, 40)) for r in _beside(w, got, free, 3.2)]
    return [max(some, key=lambda r: r[0] - .3 * math.hypot(r[1], r[2]) / reach)] if some else []


def _beside(w, got: tuple, free, base: float) -> list[tuple]:
    top, which, way = got
    wall = face(w, top, which, way)
    if len(wall) < 12:
        return []
    c = np.average(top, axis=0)
    some = np.random.default_rng(3)
    T, W = some.permutation(top)[:30], some.permutation(wall)[:80]

    def stands(X, Z):
        """Where one can be of these spots, and how high."""
        away = np.min(np.hypot(X[:, None] - top[None, ::3, 0], Z[:, None] - top[None, ::3, 2]), 1)
        y = w.height(X, Z)
        level = y - np.median(top[:, 1])
        steep = np.maximum(np.abs(w.height(X + 2, Z) - w.height(X - 2, Z)), np.abs(w.height(X, Z + 2) - w.height(X, Z - 2))) / 4
        k = (away > NEAR) & (away < FAR) & (level > -14) & (level < 60) & (steep < .6)
        if free is not None:
            k &= free(X, Z)
        return X[k], Z[k], y[k], level[k]

    def worth(x, z, g, up, more=0.0):
        eye = np.array([x, g + EYE + more, z])
        a, b = sees(w, eye, T + [0, .6, 0]), sees(w, eye, W)
        if b.mean() < .12 or a.mean() < .15:  # (it is the wall that one comes for)
            return 0.0, None
        Q = np.concatenate([T[a], W[b]])
        az = np.degrees(np.arctan2(Q[:, 0] - x, -(Q[:, 2] - z)))
        mid = math.degrees(math.atan2(np.sin(np.radians(az)).mean(), np.cos(np.radians(az)).mean()))
        off = (az - mid + 180) % 360 - 180
        lo, hi = np.percentile(off, [6, 94])
        wide = (hi - lo) / 72  # of the breadth of a picture
        good = min(b.mean() / .45, 1) + .5 * min(a.mean() / .6, 1) + .8 * float(np.interp(wide, [.08, .25, .5, .85], [0, 1, 1, .3])) + .4 * float(np.interp(up, [-14, 0, 30, 60], [0, 1, 1, .2]))
        drop = np.degrees(np.arctan2(Q[:, 1] - eye[1], np.hypot(Q[:, 0] - x, Q[:, 2] - z)))
        high, low = np.percentile(drop, [90, 12])
        return good + .8 * float(np.interp((high + low) / 2, [-34, -10], [0, 1])), (mid + (lo + hi) / 2, high, low)  # along the wall and not down it

    t = np.arange(-FAR, FAR + 1, 9.0)
    # from anywhere near a brink the wall shows only to who goes up to it: first the likely corners, as if one were taller, and then each to the step
    rough = sorted(((worth(*q, more=5.0)[0], q[0], q[1]) for q in zip(*stands(*(v.ravel() + d for v, d in zip(np.meshgrid(t, t), c[[0, 2]]))))), reverse=True)[:14]
    best, t = None, np.arange(-8.0, 8.1, 2.0)
    for v, x, z in rough:
        if v > 0:
            for q in zip(*stands(*(v.ravel() + d for v, d in zip(np.meshgrid(t, t), (x, z))))):
                got = worth(*q)
                if got[0] > (best[0] if best else 0):
                    best = got[0], q[0], q[1], got[1]
    if best is None:
        return []
    good, x, z, (yaw, high, low) = best
    great = float(np.interp(np.max(top[which, 1] - w.height(top[which, 0] + RUN * way[:, 0], top[which, 2] + RUN * way[:, 1])), [100, 150], [0, 1.4]))  # one that is as high as Moher's is what the place is known for
    out = way.mean(0)  # the open side has the greater part of what is left of the picture
    yaw += 11 * math.copysign(1, math.sin(math.atan2(out[0], -out[1]) - math.radians(yaw)))
    pitch = max(min((high + low) / 2, high - 6), -18.0)  # (a strip of sky over it)
    return [(base + great + 2.4 * good / 3.5 * (1.25 if np.hypot(top[:, 0], top[:, 2]).min() < 45 else 1), float(x), float(z), yaw % 360, float(pitch), None, "", True)]

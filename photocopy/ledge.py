"""Where to stand for a place that is an edge: a rock over a fjord, the crest of a wall, the rim of a cliff.

Whoever types in the Pulpit Rock is put on top of it, and from there it is a floor of bare stone: it can't be told from any other. The pictures
people know are taken from beside it, about level with it or a little above, along the edge, so that its top, its face and the drop share the frame."""

from __future__ import annotations

import math

import numpy as np

DROP, RUN = 90.0, 45.0  # metres that the ground falls within so many metres of an edge
NEAR, FAR = 45.0, 420.0  # from the edge to who looks at it
EYE = 1.65


def rim(w, reach: float = 130.0, step: float = 4.0) -> tuple[np.ndarray, np.ndarray] | None:
    """The points of the edge at the middle of the world (x, y, z), and which way it falls away at each; None where nothing falls away there."""
    t = np.arange(-reach, reach + step, step)
    X, Z = (v.ravel() for v in np.meshgrid(t, t))
    k = np.hypot(X, Z) <= reach
    X, Z = X[k], Z[k]
    y, mid = w.height(X, Z), float(w.height(0.0, 0.0)[0])
    a = np.radians(np.arange(0, 360, 15))
    fall = np.stack([y - w.height(X + RUN * np.sin(q), Z - RUN * np.cos(q)) for q in a], 1)
    beside = np.stack([y - w.height(X + 8 * np.sin(q), Z - 8 * np.cos(q)) for q in a], 1)
    on = (fall.max(1) > DROP) & (y > mid - 25) & (y < mid + 60)
    on &= np.sort(np.abs(beside), 1)[:, len(a) // 3] < 5  # it stands on something: the top, and not half way down the face
    if on.sum() < 5:
        return None
    m = np.maximum(fall[on] - DROP * .6, 0)
    way = np.column_stack([m @ np.sin(a), -(m @ np.cos(a))])
    return np.column_stack([X[on], y[on], Z[on]]), way / np.maximum(np.hypot(*way.T), 1e-6)[:, None]


def face(w, top: np.ndarray, way: np.ndarray, steps=(3, 6, 10, 15, 21, 28, 36, 45)) -> np.ndarray:
    """Points down the wall under an edge, as far as it is steep."""
    P = []
    for s in steps:
        x, z = top[:, 0] + way[:, 0] * s, top[:, 2] + way[:, 1] * s
        y = w.height(x, z)
        P.append(np.column_stack([x, y + .5, z])[(top[:, 1] - y > .9 * s) & (top[:, 1] - y < 260)])
    return np.concatenate(P)


def sees(w, eye: np.ndarray, P: np.ndarray, n: int = 48) -> np.ndarray:
    """Which of the points are in sight over the ground and what stands on it."""
    s = np.linspace(.03, .97, n)[:, None]
    x, z = eye[0] + (P[:, 0] - eye[0]) * s, eye[2] + (P[:, 2] - eye[2]) * s
    y = eye[1] + (P[:, 1] - eye[1]) * s
    return (w.height(x.ravel(), z.ravel(), "top").reshape(x.shape) < y + .3).all(0)


def views(w, reach: float, free=None) -> list[tuple]:
    """The best spot beside the edge that was asked for, as views._found takes them. `free(x, z)` says where one can stand."""
    got = rim(w)
    if got is None:
        return []
    top, way = got
    wall = face(w, top, way)
    if len(wall) < 12:
        return []
    c = np.average(top, axis=0)
    t = np.arange(-FAR, FAR + 1, 9.0)
    X, Z = (v.ravel() for v in np.meshgrid(t, t))
    away = np.min(np.hypot(X[:, None] - top[None, ::3, 0], Z[:, None] - top[None, ::3, 2]), 1)
    k = (away > NEAR) & (away < FAR)
    X, Z, away = X[k] + c[0], Z[k] + c[2], away[k]
    y = w.height(X, Z)
    level = y - np.median(top[:, 1])
    steep = np.maximum(np.abs(w.height(X + 3, Z) - w.height(X - 3, Z)), np.abs(w.height(X, Z + 3) - w.height(X, Z - 3))) / 6
    ok = (level > -14) & (level < 60) & (steep < .6)
    if free is not None:
        ok &= free(X, Z)
    if not ok.any():
        return []
    X, Z, y, level, away = X[ok], Z[ok], y[ok], level[ok], away[ok]
    some = np.random.default_rng(3).permutation(len(wall))[:90]
    T, W = top[:: max(1, len(top) // 40)], wall[some]
    best = None
    for x, z, g, up, r in zip(X, Z, y, level, away):
        eye = np.array([x, g + EYE, z])
        a, b = sees(w, eye, T + [0, .6, 0]), sees(w, eye, W)
        if b.mean() < .12 or a.mean() < .15:
            continue
        Q = np.concatenate([T[a], W[b]])
        az = np.degrees(np.arctan2(Q[:, 0] - x, -(Q[:, 2] - z)))
        mid = math.degrees(math.atan2(np.sin(np.radians(az)).mean(), np.cos(np.radians(az)).mean()))
        off = (az - mid + 180) % 360 - 180
        lo, hi = np.percentile(off, [6, 94])
        wide = (hi - lo) / 72  # of the breadth of a picture
        good = 1.0 * min(b.mean() / .55, 1) + .5 * min(a.mean() / .6, 1) + .8 * float(np.interp(wide, [.08, .25, .5, .85], [0, 1, 1, .3])) + .4 * float(np.interp(up, [-14, 0, 30, 60], [0, 1, 1, .2]))
        if best is None or good > best[0]:
            drop = np.degrees(np.arctan2(Q[:, 1] - eye[1], np.hypot(Q[:, 0] - x, Q[:, 2] - z)))
            out = way.mean(0)  # and the open side has the greater part of what is left of the picture
            side = math.copysign(1, math.sin(math.radians(math.degrees(math.atan2(out[0], -out[1])) - mid)))
            best = good, x, z, (mid + (lo + hi) / 2 + side * 11) % 360, float(np.percentile(drop, 90)), float(np.percentile(drop, 12))
    if best is None:
        return []
    good, x, z, yaw, high, low = best
    pitch = max(min((high + low) / 2, high - 6), -18.0)  # (a strip of sky over it)
    return [(3.2 + 2.4 * good / 2.7 * (1.25 if np.hypot(top[:, 0], top[:, 2]).min() < 45 else 1), float(x), float(z), yaw, pitch, None, "", True)]

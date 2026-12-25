"""The hour that shows a place best, when nobody asked for one.

A castle in its own shade is a black shape however white its walls are. Once it is known where one stands and which way one looks, the hours of that
day are gone through: how much of what fills the picture has the sun on it, how squarely, and what stands in the sun's way."""

from __future__ import annotations

import math
from datetime import datetime, timedelta

import numpy as np

from . import geo

WIDE, RAYS = 30, 31  # degrees to either side at the most, and looks between them
LOW, HIGH = 22, 40  # degrees: lower and the shadows fill the streets, higher and nothing has a shape


def _filled(w, v: dict) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Points that are seen in a view, which way the ground or the wall turns there, and how much of the picture's height each takes up."""
    wide = min(WIDE, math.degrees(math.atan(1.6 * math.tan(math.radians(v["lens"] / 2)))) + 2) if v.get("lens") else WIDE
    a = np.radians(v["yaw"] + np.linspace(-wide, wide, RAYS))[:, None]
    d = np.geomspace(12, 7000, 80)[None]
    x, z = v["x"] + np.sin(a) * d, v["z"] - np.cos(a) * d
    y = w.height(x.ravel(), z.ravel(), "top").reshape(x.shape)
    up = (y - v["y"]) / d
    before = np.maximum.accumulate(np.column_stack([np.full(RAYS, math.tan(math.radians(v["pitch"] - 24))), up]), 1)[:, :-1]
    much = np.clip(up - before, 0, None)
    if w.data.get("ocean"):  # (nobody comes for the light on the water: it lies there as bright at noon, with the cliff over it black)
        much = np.where(y + geo.drop(x * x + z * z) < .5 - w.origin_elevation, .1 * much, much)
    seen = much > 1e-4
    x, y, z, step = x[seen], y[seen], z[seen], np.clip(np.broadcast_to(d, up.shape)[seen] * .02, 1.5, 60)
    e, s = [(w.height(x + i * step, z + j * step, "top") - w.height(x - i * step, z - j * step, "top")) / (2 * step) for i, j in ((1, 0), (0, 1))]
    n = np.column_stack([-e, np.ones(len(x)), -s])
    return np.column_stack([x, y, z]), n / np.linalg.norm(n, axis=1)[:, None], much[seen]


def _lit(w, p: np.ndarray, n: np.ndarray, much: np.ndarray, alt: float, az: float) -> float:
    """How bright the sun makes it, 0 to 1."""
    a, h = math.radians(az), math.radians(alt)
    on = np.clip(n @ [math.sin(a) * math.cos(h), math.sin(h), -math.cos(a) * math.cos(h)], 0, 1)
    free = np.ones(len(p), bool)
    for d in np.geomspace(8, 9000, 44):
        i = np.flatnonzero(free & (on > 0))
        free[i] = w.height(p[i, 0] + math.sin(a) * d, p[i, 2] - math.cos(a) * d, "top") < p[i, 1] + 1.5 + d * math.tan(h)
    return float((on * free * much).sum() / max(much.sum(), 1e-9))


def hours(w, v: dict) -> list[tuple[float, datetime]]:
    """The hours of the world's day for a view, best first: [(how good, when)]. The one it has is among them."""
    p, n, much = _filled(w, v)
    noon = max((w.when + timedelta(minutes=20 * k) for k in range(-36, 37)), key=lambda t: geo.sun(w.frame.lat, w.frame.lon, t)[0])
    most = geo.sun(w.frame.lat, w.frame.lon, noon)[0]
    out = []
    for t in [w.when, *(noon + timedelta(minutes=30 * k) for k in range(-16, 17))]:
        alt, az = geo.sun(w.frame.lat, w.frame.lon, t)
        if t != w.when and alt < min(LOW, .7 * most):
            continue
        off = abs((az - v["yaw"] + 180) % 360 - 180)  # 0: straight into the sun; 180: it stands behind one, and everything is flat
        good = _lit(w, p, n, much, alt, az) - .2 * float(np.clip((60 - off) / 40, 0, 1)) - .10 * float(np.clip((off - 125) / 45, 0, 1)) - .010 * max(alt - HIGH, 0)
        out.append((good, t))
    return sorted(out, key=lambda q: -q[0])


def dusk(w, cloud) -> datetime | None:
    """Half an hour after that day's sunset, when a city's windows are lit and the sky still has its colours; None under a closed sky."""
    noon = max((w.when + timedelta(minutes=20 * k) for k in range(-36, 37)), key=lambda t: geo.sun(w.frame.lat, w.frame.lon, t)[0])
    for k in range(6, 145):
        t = noon + timedelta(minutes=5 * k)
        if geo.sun(w.frame.lat, w.frame.lon, t)[0] < -6:
            return t if cloud(t) < .7 else None
    return None


def better(w, v: dict, cloud) -> datetime | None:
    """An hour of the same day that shows a view clearly better than the world's own, or None. `cloud(t)` says how much of the sky was covered."""
    H = hours(w, v)
    now = next(g for g, t in H if t == w.when)
    for g, t in H[:6:2]:
        if g < now + .06:
            return None
        if cloud(t) < .6:
            return t
    return None

"""Where to stand: the spots round about with the best view, found by looking out from many of them."""

from __future__ import annotations

import math

import numpy as np

from . import geo, sight

STEP = 3.0  # degrees between rays
WIDE = 66.0  # what one look takes in
EYE = 1.65
COMPASS = "north north-east east south-east south south-west west north-west".split()


def _between(a, b):
    return np.abs((np.asarray(a) - b + 180) % 360 - 180)


def _candidates(w, reach: float) -> np.ndarray:
    """Open, fairly level ground within reach: on the roads and paths, and on a loose grid."""
    rng = np.random.default_rng(5)
    s = reach / 7
    g = np.stack(np.meshgrid(np.arange(-reach, reach + 1, s), np.arange(-reach, reach + 1, s)), -1).reshape(-1, 2)
    P = [np.zeros((1, 2)), g + rng.uniform(-.35, .35, g.shape) * s]
    ways = [f.geom for f in w.data["near"].get("segment", []) if f.props.get("subtype") == "road" and f.geom.length > 15]
    for q in ways:
        P.append(np.array([q.interpolate(d).coords[0][:2] for d in np.arange(7, q.length, 45)]).reshape(-1, 2))
    P = np.concatenate(P)
    P = P[np.hypot(*P.T) < reach]
    x, z = P.T
    y, top = w.height(x, z), w.height(x, z, "top")
    ok = top - y < .5
    for dx, dz in ((3, 0), (-3, 0), (0, 3), (0, -3)):
        ok &= (np.abs(w.height(x + dx, z + dz) - y) < 1.4) & (w.height(x + dx, z + dz, "top") - y < 2.2)
    wet = w.data.get("wet", {}).get(0)
    if wet is not None:
        ok &= w.grids[0].sample(wet.astype(np.float32), x, z) < .01
    P = P[ok]
    if len(P) > 170:  # the nearest ones, and a fair draw of the rest
        near = np.argsort(np.hypot(*P.T))
        P = P[np.concatenate([near[:50], rng.choice(near[50:], 120, replace=False)])]
    return P


def _score(w, x: float, z: float):
    """How much there is to see each way from a spot: (value of a look centred on each ray, water share, horizon, bearings)."""
    eye = np.array([x, float(w.height(x, z)[0]) + EYE, z])
    f = sight.fan(w, eye, 0, 360 - STEP, STEP, far=60000)
    e, seen = f.elev, f.elev > f.best
    sky = f.skyline
    # depth: how far the eye travels, and in how many steps it gets there
    bands = np.array([0, 15, 60, 250, 1000, 4000, 15000, 1e9])
    layers = np.stack([(seen & (f.d >= a) & (f.d < b)).any(1) for a, b in zip(bands[1:-1], bands[2:])], 1).sum(1) / (len(bands) - 2)
    far = np.where(seen, f.d, 0).max(1)
    first = f.d[np.minimum((e > np.maximum(2, sky[:, None] - .5)).argmax(1), len(f.d) - 1)]
    wall = (sky > 9) & (first < 45)  # a house, a hedge or a bank in one's face
    wet = np.zeros(len(e))
    for r in (2, 1, 0):
        m = w.data.get("wet", {}).get(r)
        if m is None:
            continue
        a = np.radians(f.az)[:, None]
        X, Z = x + np.sin(a) * f.d, z - np.cos(a) * f.d
        g = w.grids[r]
        inside = g.contains(X.ravel(), Z.ravel(), g.cell).reshape(X.shape) & seen
        lap = np.zeros(X.shape)
        lap[inside] = g.sample(m.astype(np.float32), X[inside], Z[inside]) > .5
        wet = np.maximum(wet, np.clip((lap * np.maximum(e - f.best, 0)).sum(1) / 5, 0, 1))
    n = int(round(WIDE / STEP)) | 1
    k = np.ones(n) / n
    wrap = lambda v: np.convolve(np.concatenate([v[-(n // 2):], v, v[:n // 2]]), k, "valid")
    relief = np.sqrt(np.maximum(wrap(sky**2) - wrap(sky) ** 2, 0)) * ~wall
    value = 1.1 * wrap(layers) + .5 * wrap(np.log10(np.maximum(far, 10)) / 5) + .9 * np.clip(wrap(relief) / 4, 0, 1) + .8 * np.sqrt(wrap(wet)) - 1.6 * wrap(wall.astype(float))
    value += .25 * np.clip(wrap(np.clip(sky, 0, 20)) / 10, 0, 1)
    return value, wrap(wet), sky, f.az, far


def _name(w, x, z, yaw, water) -> str:
    """What the look is of: a named summit or building in the middle of it, else the water, else only the way it faces."""
    best = None
    for p in (w.data.get("peaks") or []):
        px, pz = (p["x"], p["z"]) if isinstance(p, dict) else (p.x, p.z)
        d = math.hypot(px - x, pz - z)
        off = _between(math.degrees(math.atan2(px - x, -(pz - z))), yaw)
        if off < 20 and d > 200:
            name = p["name"] if isinstance(p, dict) else p.name
            s = off / 20 + d / 30000
            if best is None or s < best[0]:
                best = (s, name)
    way = COMPASS[int(round(yaw / 45)) % 8]
    if best:
        return f"Towards {best[1]}"
    return f"Across the water, {way}" if water > .25 else f"Looking {way}"


def find(w, reach: float = 380, many: int = 5) -> list[dict]:
    """The best places to stand, best first, no two alike."""
    P = _candidates(w, reach)
    rows = []
    sun = geo.sun(w.frame.lat, w.frame.lon, w.when)
    for x, z in P:
        v, wet, sky, az, far = _score(w, x, z)
        v = v - .45 * math.hypot(x, z) / reach - .5 * min(abs(float(w.height(x, z)[0])) / 80, 1)  # still the place that was asked for
        if sun[0] > 0:  # not straight into the sun, unless it is low enough to be the picture
            v = v - (.25 if sun[0] > 12 else 0) * (_between(az, sun[1]) < 25)
        if w.look is not None:
            v = v - .9 * np.clip((_between(az, w.look) - 20) / 60, 0, 1)
        for i in np.argsort(-v)[:3]:
            rows.append((float(v[i]), x, z, float(az[i]), float(wet[i]), float(np.median(sky[_between(az, az[i]) < WIDE / 2])), float(far[i])))
    rows.sort(key=lambda r: -r[0])
    out, names = [], set()
    for v, x, z, yaw, wet, sky, far in rows:
        if any(math.hypot(x - o["x"], z - o["z"]) < 90 and _between(yaw, o["yaw"]) < 80 or math.hypot(x - o["x"], z - o["z"]) < 25 for o in out):
            continue
        name = _name(w, x, z, yaw, wet)
        if name in names:
            continue
        names.add(name)
        out.append(dict(name=name, x=round(float(x), 2), z=round(float(z), 2), y=round(float(w.height(x, z)[0]) + EYE, 2), yaw=round(yaw, 1), pitch=round(float(np.clip(sky * .35 - 1, -7, 9)), 1), score=round(v, 3)))
        if len(out) == many:
            break
    return out

"""A waterfall at the foot of a mountain.

Where a fall with a name lies a mile or so before a peak with one, both are in the picture that everybody takes: one stands below the fall, a stone's throw off, and the
mountain is above it. Kirkjufell is the best known of them. Whoever asks for the mountain is set down there (overlook.py), and looks so that both are whole."""

from __future__ import annotations

import math

import numpy as np

from . import sight
from .raster import Grid

FAR = 2500.0  # metres from the fall to the peak, at most, and no more than so many times as far as the mountain is high
TIMES = 4.6
BACK = 70.0  # metres that one stands from the fall, more or less
APART = 54.0  # degrees between the two, at most: a wide lens has both
EYE = 1.65


def _turn(a, b):
    return (np.asarray(a) - b + 180) % 360 - 180


def spot(g: Grid, h: np.ndarray, top: tuple[float, float], H: float, foot: float, falls: list[tuple[float, float, str]]) -> tuple[float, float, tuple] | None:
    """x, z where one would stand and the fall it is for, on a map of heights over the sea. `falls`: x, z and name of those with a name."""
    best = None
    for x, z, name in falls:
        d = math.hypot(top[0] - x, top[1] - z)
        if not name or not 500 < d < min(FAR, TIMES * (H - foot)):
            continue
        X, Z = x + (x - top[0]) / d * BACK, z + (z - top[1]) / d * BACK
        if not g.contains(X, Z, 200):
            continue
        k = np.linspace(.03, .97, 80)
        eye = float(g.sample(h, np.array([X]), np.array([Z]))[0]) + 12  # (a coarse map has no banks)
        crest = (H - eye) / (d + BACK)
        line = (g.sample(h, X + k * (top[0] - X), Z + k * (top[1] - Z)) - eye) / (k * (d + BACK))
        if crest < math.tan(math.radians(8)) or line[k < .6].max() > .45 * crest:
            continue
        if best is None or crest > best[0]:
            best = crest, X, Z, (x, z, name)
    return best and best[1:]


def views(w, free) -> list[tuple]:
    """The look at both, as views.find takes it: how good, x, z, yaw, pitch, nothing, its name, the lens."""
    m = w.data.get("overlook") or {}
    if not m.get("fall") or w.look is not None and w.look != m.get("bearing"):  # somebody who said where to look means it
        return []
    fx, fz, _ = m["fall"]
    (tx, tz, H) = m["top"]
    H -= w.origin_elevation
    known = [q for q in w.data.get("falls") or [] if math.hypot(q["foot"][0] - fx, q["foot"][2] - fz) < 90]
    if known:
        q = max(known, key=lambda q: q["high"] * (2 if q.get("name") else 1))
        foot, high = np.array(q["foot"], float), float(q["high"])
    else:
        foot, high = np.array([fx, float(w.height(fx, fz)[0]), fz]), 6.0
    P = foot + np.array([[0, t * high, 0] for t in (.1, .5, .95)])
    out = math.degrees(math.atan2(foot[0] - tx, tz - foot[2]))
    some = []
    for back in (22, 30, 40, 52, 66, 84, 105):
        for side in range(-75, 76, 7):
            a = math.radians(out + side)
            x, z = foot[0] + back * math.sin(a), foot[2] - back * math.cos(a)
            if not w.grids[0].contains(x, z, 20) or not bool(np.all(free(np.array([x]), np.array([z])))):
                continue
            y = float(w.height(x, z)[0]) + EYE
            fall, peak = (math.degrees(math.atan2(a - x, z - b)) % 360 for a, b in ((foot[0], foot[2]), (tx, tz)))
            apart = float(_turn(fall, peak))
            if abs(apart) > APART:
                continue
            f = sight.fan(w, np.array([x, y, z]), peak - 40, peak + 40, 1.0, far=6000)
            seen = float(np.mean(f.sees(P, 1.5)))
            up = math.degrees(math.atan2(H - y, math.hypot(tx - x, tz - z)))
            col = np.abs(_turn(f.az, peak)) < 5
            hides = float(f.best[col][:, max(np.searchsorted(f.d, .5 * math.hypot(tx - x, tz - z)) - 1, 0)].mean())
            shows = float(np.clip((up - hides) / max(up, 1), 0, 1))
            if seen < .5 or shows < .4:
                continue
            low = min(math.degrees(math.atan2(foot[1] - y, back)), -2.0)
            tall = math.degrees(math.atan2(foot[1] + high - y, back)) - low
            lens = float(np.clip(max((up - low) / .70, (abs(apart) + 14) / 1.45), 32, 60))
            # beside the mountain rather than under it, and neither a trickle in the distance nor one's whole picture
            v = 1.3 * seen + shows + .7 * min(tall / 9, 1) - .3 * (tall > 24) - .012 * max(abs(apart) - 18, 0) - .02 * max(lens - 46, 0) - .002 * abs(side)
            some.append((v, x, z, (peak + .5 * apart) % 360, (up + low) / 2 + .03 * lens, lens))
    if not some:
        return []
    v, x, z, yaw, pitch, lens = max(some)
    return [(9.0 + .2 * v, x, z, yaw, pitch, None, m["name"], lens)]

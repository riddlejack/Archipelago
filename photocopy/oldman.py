"""The picture of a pillar of rock that stands free, such as the Old Man of Storr.

Whoever types its name is set down at its foot, where it is a wall. People photograph it from a rise some way off, higher than its foot, so that all of it stands there and the land falls
away behind it. (Its shape: summits.py, for a survey from orbit knows nothing of it.)"""

from __future__ import annotations

import math

import numpy as np

from . import sight

NEAR = 160.0  # metres from where one asked: then the pillar is what one asked for
EYE = 1.65


def views(w, free, signs=()) -> list[tuple]:
    """The look at it, as views.find takes it: how good, x, z, yaw, pitch, nothing, its name, the lens. `signs`: x, z of the lookouts that the map knows."""
    known = [q for q in w.data.get("old_men") or [] if math.hypot(q["x"], q["z"]) < NEAR]
    if not known or w.look is not None:
        return []
    q = min(known, key=lambda q: math.hypot(q["x"], q["z"]))
    x0, z0, high, g = q["x"], q["z"], q["high"], w.grids[0]
    foot = float(np.median(w.height(x0 + 2 * q["wide"] * np.cos(np.arange(12)), z0 + 2 * q["wide"] * np.sin(np.arange(12)))))
    P = np.array([[x0, foot + t * high, z0] for t in (.15, .4, .65, .9)])
    at = [(x0 + k * high * math.sin(a), z0 - k * high * math.cos(a), 0.0) for k in (2.2, 3, 4, 5.2, 6.8, 9) for a in np.radians(np.arange(0, 360, 12))]
    at += [(float(x), float(z), .5) for x, z in signs if 1.8 * high < math.hypot(x - x0, z - z0) < 11 * high]
    some = []
    for x, z, sign in at:
        if not g.contains(x, z, 6) or not bool(np.all(free(np.array([x]), np.array([z])))):
            continue
        y, d, yaw = float(w.height(x, z)[0]) + EYE, math.hypot(x0 - x, z0 - z), math.degrees(math.atan2(x0 - x, z - z0)) % 360
        f = sight.fan(w, np.array([x, y, z]), yaw - 34, yaw + 34, 1.0, far=9000)
        seen = float(np.mean(f.sees(P, .8)))
        if seen < .75:
            continue
        up, low = math.degrees(math.atan2(foot + high - y, d)), math.degrees(math.atan2(foot - y, d))
        off = np.abs((f.az - yaw + 180) % 360 - 180)
        beside = f.elev[(off > 4) & (off < 12)][:, f.d > d].max(1)  # what stands behind it: before the sky it is a figure, before a wall it is one more crack
        clear = float(np.clip((up - np.median(beside)) / max(up - low, 1), 0, 1))
        far = float(np.mean(f.skyline_distance() > 1500))  # and the country it looks out over
        above = float(np.clip((y - foot) / high, -1, 1))
        tall = up - low
        v = 1.2 * seen + 1.1 * clear + .5 * far + .5 * above + .6 * min(tall / 9, 1) - .04 * max(tall - 16, 0) + sign
        lens = float(np.clip(tall / .34, 28, 48))
        some.append((v, x, z, yaw, (up + low) / 2 - .02 * lens, lens))
    if not some:
        return []
    v, x, z, yaw, pitch, lens = max(some)
    return [(9.0 + .2 * v, x, z, yaw, pitch, None, q["name"], lens)]
